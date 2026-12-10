/**
 * V2.0 攻防样本诊断：node scripts/combat-diag.mjs [局数=40]
 * 在每个行动阶段开始前，枚举所有“有补给相邻己方地区”的敌方目标，记录真实攻防值，
 * 统计当前可攻下、需要围攻、以及即使围攻也打不下的比例。
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
globalThis.window = {};
new Function('window', fs.readFileSync(path.join(ROOT, 'data', 'game-data.js'), 'utf8'))(globalThis.window);
const D = globalThis.window.GAME_DATA;
const E = require('../js/engine.js');
const AI = require('../js/ai.js');
const games = +(process.argv[2] || 40);
const graph = E.buildGraph(D, {});
const rules = E.makeRules('v20');

const dist = (o, k) => { o[k] = (o[k] || 0) + 1; };
const dDist = {}, aDist = {}, marginDist = {};
let samples = 0, winNow = 0, winAfterSiege = 0, stillHard = 0;
let phases = 0, noWinPhases = 0, hardTargets = 0;
let actualAtt = 0, actualWin = 0;
const hardExamples = [];

for (let gi = 0; gi < games; gi++) {
  const s = E.newGame(graph, { rules: E.makeRules('v20'), first: gi % 2 ? 'blue' : 'red' });
  let guard = 0;
  while (s.phase === 'pick' && guard++ < 10) {
    const p = s.current;
    const id = AI.pickCapital(s, p);
    if (!id || !E.pickCapital(s, p, id).ok) break;
  }
  guard = 0;
  while (s.phase === 'playing' && guard++ < 6000) {
    const p = s.current;
    if (s.mustChoose === p) { E.chooseCapital(s, p, AI.relocateCapital(s, p)); continue; }
    // 采样：当前阶段所有敌方前线目标
    let bestMargin = -99;
    let phaseWin = 0;
    for (const id of s.g.ids) {
      if (s.owner[id] !== E.OPP[p]) continue;
      if (!E.hasSuppliedNeighbor(s, id, p)) continue;
      const a = E.attackPower(s, p, id);
      const d = E.defensePower(s, id, s.level[id]);
      const siegeReady = s.siege[id] && s.siege[id].by === p && s.siege[id].round < s.round;
      const atk = a.total;
      const def = d.total;
      const margin = atk - def;
      samples++;
      dist(aDist, atk); dist(dDist, def); dist(marginDist, Math.max(-4, Math.min(4, margin)));
      if (margin > 0) { winNow++; phaseWin++; }
      const afterSiege = atk + (siegeReady ? 0 : (rules.siegeBonus || 0));
      if (afterSiege > def) winAfterSiege++;
      if (atk > def) bestMargin = Math.max(bestMargin, margin);
      if (def >= 7) { hardTargets++; if (atk <= def && afterSiege <= def && hardExamples.length < 12) hardExamples.push({ city: E.info(s, id).short, atk, def, natural: d.terrain, fort: d.level, sup: d.support }); }
      if (afterSiege <= def) stillHard++;
    }
    phases++;
    if (!phaseWin) noWinPhases++;
    const act = AI.chooseAction(s, p);
    if (act.type === 'attack') {
      const r = E.perform(s, p, act);
      if (r.ok) { actualAtt++; if (r.battle && r.battle.win) actualWin++; }
      else E.endPhase(s, p);
    } else if (act.type === 'end') E.endPhase(s, p);
    else {
      const r = E.perform(s, p, act);
      if (!r.ok) E.endPhase(s, p);
      else if (r.autoEnd && s.phase === 'playing') E.endPhase(s, p);
    }
  }
}
const pct = (n, d) => (d ? (n / d * 100).toFixed(1) : '0') + '%';
const fmt = (o) => Object.fromEntries(Object.entries(o).sort((a, b) => +a[0] - +b[0]).map(([k, v]) => [k, pct(v, samples)]));
console.log(`样本 ${samples} 个前线目标，来自 ${phases} 个行动阶段，${games} 局`);
console.log('当前可攻下:', pct(winNow, samples), ' 围攻后下一回合能攻下:', pct(winAfterSiege, samples), ' 即使围攻也打不下:', pct(stillHard, samples));
console.log('无任何可攻目标的阶段:', pct(noWinPhases, phases));
console.log('实际发起进攻:', actualAtt, ' 成功:', actualWin, ' 成功率:', pct(actualWin, actualAtt));
console.log('防御值分布:', fmt(dDist));
console.log('攻击值分布:', fmt(aDist));
console.log('攻防差分布(-4为<=-4, 4为>=4):', fmt(marginDist));
console.log('D>=7 的目标:', hardTargets, ' 即使围攻也打不下的样本:', stillHard);
console.log('硬目标示例:', hardExamples);
