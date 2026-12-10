/**
 * 自动对局模拟：node scripts/simulate.mjs [局数] [preset=v10|v11] [sea=0|1]
 * AI 对 AI，交换先后手，输出平衡性统计。
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
globalThis.window = {};
new Function('window', fs.readFileSync(path.join(ROOT, 'data', 'game-data.js'), 'utf8'))(globalThis.window);
const E = require('../js/engine.js');
const AI = require('../js/ai.js');

const games = +(process.argv[2] || 20);
const presets = (process.argv[3] || 'v10,v11').split(',');
const sea = process.argv[4] === '1';

function playOne(graph, preset, first) {
  const s = E.newGame(graph, { rules: E.makeRules(preset), first });
  while (s.phase === 'pick') E.pickCapital(s, s.current, AI.pickCapital(s, s.current));
  let guard = 0;
  while (s.phase === 'playing' && guard++ < 5000) {
    const p = s.current;
    if (s.mustChoose === p) { E.chooseCapital(s, p, AI.relocateCapital(s, p)); continue; }
    const a = AI.chooseAction(s, p);
    if (a.type === 'end') E.endPhase(s, p);
    else { const r = E.perform(s, p, a); if (!r.ok) { E.endPhase(s, p); } else if (r.autoEnd && s.phase === 'playing') E.endPhase(s, p); }
  }
  return s;
}

const graph = E.buildGraph(globalThis.window.GAME_DATA, { sea });
console.log(`可参与地区 ${graph.ids.length}，邻接边 ${Object.values(graph.nb).reduce((a, b) => a + b.length, 0) / 2}`);
for (const preset of presets) {
  const agg = { firstWin: 0, secondWin: 0, draw: 0, reasons: {}, rounds: 0, att: 0, attWin: 0, margin: 0, terr: 0, capCaptured: 0, idle: 0 };
  const t0 = Date.now();
  for (let i = 0; i < games; i++) {
    const first = i % 2 ? 'blue' : 'red';
    const s = playOne(graph, preset, first);
    if (s.winner === 'draw') agg.draw++; else if (s.winner === s.first) agg.firstWin++; else agg.secondWin++;
    const key = s.reason.replace(/[（(].*$/, '').replace(/\d+ 回合结束，/, '回合结束·');
    agg.reasons[key] = (agg.reasons[key] || 0) + 1;
    agg.rounds += s.round;
    for (const p of ['red', 'blue']) { agg.att += s.stats[p].attack; agg.attWin += s.stats[p].attackWin; agg.idle += s.stats[p].idle; }
    agg.margin += Math.abs(E.total(s, 'red') - E.total(s, 'blue'));
    agg.terr += E.territory(s, 'red') + E.territory(s, 'blue');
    agg.capCaptured += ['red', 'blue'].filter((p) => s.players[p].s3 < -2 || s.players[p].pendingCapital || false).length;
  }
  const n = games;
  console.log(`\n== ${E.PRESETS[preset].label}  (${n} 局, ${((Date.now() - t0) / 1000).toFixed(1)}s) ==`);
  console.log(`先手胜 ${agg.firstWin} / 后手胜 ${agg.secondWin} / 平局 ${agg.draw}`);
  console.log('结束方式', agg.reasons);
  console.log(`平均回合 ${(agg.rounds / n).toFixed(1)}  平均分差 ${(agg.margin / n).toFixed(1)}  平均双方总领土 ${(agg.terr / n).toFixed(1)}`);
  console.log(`每局进攻 ${(agg.att / n).toFixed(1)} 次，成功率 ${agg.att ? ((agg.attWin / agg.att) * 100).toFixed(0) : 0}%，每局空过阶段 ${(agg.idle / n).toFixed(1)}`);
}
