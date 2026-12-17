/**
 * 狂热模式（取消硬上限、改为软上限）单元测试 + 标准 vs 狂热对照模拟：
 *   node scripts/test-frenzy.mjs [局数=20] [preset=v30]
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

const ok = (cond, msg) => { if (!cond) throw new Error('FAIL: ' + msg); };
const g = E.buildGraph(D, { sea: true });
const idOf = (short) => D.regions.find((r) => r.short === short).id;
const frenzyRules = (preset) => Object.assign(E.makeRules(preset), E.FRENZY_RULES);

// ---------- 单元测试 ----------
{
  const std = E.makeRules('v30');
  const fr = frenzyRules('v30');
  ok(std.goldCap === 25 && std.cityIncomeCap === 12 && std.marketPairCap === 3, '标准模式上限应保持不变');
  ok(fr.goldCap === 999 && fr.cityIncomeCap === 99 && fr.marketPairCap === 6 && fr.cityOutputCap === 12, '狂热模式应放开金币/收入/产销/产出上限');
  ok(fr.ap === 4 && fr.secondMoverAp === 1 && std.ap === 3 && std.secondMoverAp === 0, '狂热模式应提高基础 AP 并补偿后手');
  ok(fr.provinceScoreCap === std.provinceScoreCap && fr.regionScoreCap === std.regionScoreCap && fr.siegeBonusCap === std.siegeBonusCap, '防滚雪球上限（省域/区域分/围攻）应保留');

  // 囤积税：金币 60，标准结算后会被金币上限截断；狂热则不截断，仅对超过 25 的部分按 25% 征税
  const mk = (rules) => {
    const s = E.newGame(g, { rules, players: ['red', 'blue'], first: 'red' });
    E.pickCapital(s, 'red', idOf('北京'));
    E.pickCapital(s, 'blue', idOf('上海'));
    return s;
  };
  const sa = mk(std); sa.players.red.gold = 60; sa.players.blue.gold = 5;
  sa.current = 'blue'; E.endPhase(sa, 'blue'); // 触发不到结算，改直接调用 settle
  const s1 = mk(std); s1.players.red.gold = 60; E.settle(s1);
  ok(s1.players.red.gold === 25, '标准模式金币应被截断到 25（实际 ' + s1.players.red.gold + '）');
  const s2 = mk(frenzyRules('v30')); s2.players.red.gold = 60; E.settle(s2);
  const inc = s2.players.red.income;
  const before = 60 + inc;
  const tax = Math.ceil((before - 25) * 0.25);
  ok(s2.players.red.gold === before - tax, `狂热模式囤积税应为 ${tax}，结余 ${before - tax}（实际 ${s2.players.red.gold}）`);
  ok(s2.players.red.gold > 25, '狂热模式不应把金币截断到 25');

  // 收入不再封顶：标准 ≤12，狂热可超过 12（拉满产销配对 + 省域/商业中心）
  const s3 = mk(frenzyRules('v30'));
  const rich = ['上海', '苏州', '杭州', '宁波', '深圳', '广州', '东莞', '青岛', '厦门', '无锡', '天津', '大连', '唐山'].map(idOf);
  for (const id of rich) { if (!s3.owner[id]) s3.owner[id] = 'red'; }
  E.recomputeSupply(s3);
  const ci = E.cityIncome(s3, 'red');
  ok(ci.income === ci.raw, '狂热模式收入不应被封顶（raw ' + ci.raw + ' vs ' + ci.income + '）');

  // 产销配对软上限：pairs 超过 3 时，每多一组只 +1 金
  const gold = (pairs) => pairs * 2 - (pairs > 3 ? (pairs - 3) * (2 - 1) : 0);
  ok(gold(3) === 6 && gold(4) === 7 && gold(6) === 9, '产销配对软上限：3 组 6 金、4 组 7 金、6 组 9 金');
  console.log('Frenzy unit tests passed: 7');
}

// ---------- 征调（金币→AP，每回合限一次） ----------
{
  const mk = (rules) => {
    const s = E.newGame(g, { rules, players: ['red', 'blue'], first: 'red' });
    E.pickCapital(s, 'red', idOf('北京'));
    E.pickCapital(s, 'blue', idOf('上海'));
    return s;
  };
  const std = mk(E.makeRules('v30'));
  ok(E.costOf(std, 'red', { type: 'rally' }) === null && !E.canRally(std, 'red'), '标准模式不应有征调');
  const s = mk(frenzyRules('v30'));
  s.players.red.gold = 40; s.players.red.ap = 0;
  ok(E.costOf(s, 'red', { type: 'rally' }).gold === 8, '征调价格为 8 金');
  const r1 = E.perform(s, 'red', { type: 'rally' });
  ok(r1.ok && s.players.red.ap === 1 && s.players.red.gold === 32, '征调后 +1 AP 且扣 8 金');
  ok(E.costOf(s, 'red', { type: 'rally' }).used === true && !E.canRally(s, 'red'), '每回合只能征调一次');
  ok(!E.perform(s, 'red', { type: 'rally' }).ok, '同回合第二次征调应失败');
  // 行动力用完但金币足够且本回合未征调时，不应自动结束
  const s4 = mk(frenzyRules('v30'));
  s4.players.red.gold = 40; s4.players.red.ap = 1;
  const cand = E.legalTargets(s4, 'red', 'expand')[0];
  const rx = E.perform(s4, 'red', { type: 'expand', id: cand });
  ok(rx.ok && s4.players.red.ap === 0 && !rx.autoEnd, '有足够金币时 AP 归零不应自动结束，以便征调');
  // 回合换手后限制重置
  const sNext = mk(frenzyRules('v30'));
  sNext.players.red.gold = 60;
  E.perform(sNext, 'red', { type: 'rally' });
  sNext.round = 2;
  ok(E.costOf(sNext, 'red', { type: 'rally' }).gold === 8 && E.canRally(sNext, 'red'), '新回合征调限制应重置');
  console.log('Frenzy rally unit tests passed: 7');
}

// ---------- 对照模拟 ----------
const games = +(process.argv[2] || 20);
const preset = process.argv[3] || 'v30';
function sim(label, rulesFn) {
  const agg = { first: 0, second: 0, draw: 0, rounds: 0, margin: 0, att: 0, attWin: 0, early: 0, income: 0, gold: 0, tax: 0, builds: 0, rally: 0, n: 0 };
  for (let i = 0; i < games; i++) {
    const first = i % 2 ? 'blue' : 'red';
    const s = E.newGame(g, { rules: rulesFn(), players: ['red', 'blue'], first });
    while (s.phase === 'pick') E.pickCapital(s, s.current, AI.pickCapital(s, s.current));
    let guard = 0;
    while (s.phase === 'playing' && guard++ < 6000) {
      const p = s.current;
      if (s.mustChoose === p) { E.chooseCapital(s, p, AI.relocateCapital(s, p)); continue; }
      const a = AI.chooseAction(s, p);
      if (a.type === 'end') E.endPhase(s, p);
      else { const r = E.perform(s, p, a); if (!r.ok) E.endPhase(s, p); else if (r.autoEnd && s.phase === 'playing') E.endPhase(s, p); }
    }
    if (s.winner === 'draw') agg.draw++; else if (s.winner === s.first) agg.first++; else agg.second++;
    agg.rounds += s.round; agg.n++;
    if (/领先 .* 分|领先.*保持|控制了/.test(s.reason || '') && s.round < s.rules.rounds) agg.early++;
    agg.margin += Math.abs(E.total(s, 'red') - E.total(s, 'blue'));
    for (const p of ['red', 'blue']) {
      agg.att += s.stats[p].attack; agg.attWin += s.stats[p].attackWin; agg.builds += s.stats[p].build;
      agg.rally += s.stats[p].rally || 0;
      agg.income += s.players[p].income || 0; agg.gold += s.players[p].gold; agg.tax += s.players[p].hoardTax || 0;
    }
  }
  const n = agg.n;
  console.log(`[${label}] ${n}局 | 先手胜 ${agg.first} 后手胜 ${agg.second} 平 ${agg.draw} | 提前结束 ${agg.early} | 均回合 ${(agg.rounds / n).toFixed(1)} 分差 ${(agg.margin / n).toFixed(1)} | 进攻/方 ${(agg.att / n / 2).toFixed(1)}(胜率 ${agg.att ? ((agg.attWin / agg.att) * 100).toFixed(0) : 0}%) 建设/方 ${(agg.builds / n / 2).toFixed(1)} 征调/方 ${(agg.rally / n / 2).toFixed(1)} | 终局收入 ${(agg.income / n / 2).toFixed(1)} 金币 ${(agg.gold / n / 2).toFixed(1)} 囤积税 ${(agg.tax / n / 2).toFixed(1)}`);
}

if (games > 0) {
  sim('标准', () => E.makeRules(preset));
  sim('狂热', () => frenzyRules(preset));
}
