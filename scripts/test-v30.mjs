/**
 * V3.0 战略资源与铁水通道单元测试 + V2.9 vs V3.0 对照模拟：
 *   node scripts/test-v30.mjs [局数=20]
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

// 1) 单元测试
{
  const s = E.newGame(g, { rules: E.makeRules('v30'), players: ['red', 'blue'], first: 'red' });
  const bj = idOf('北京'), zjk = idOf('张家口'), dt = idOf('大同'), ts = idOf('唐山'), tj = idOf('天津'), sh = idOf('上海'), nj = idOf('南京'), zz = idOf('郑州'), ny = idOf('南阳');
  E.pickCapital(s, 'red', bj);
  E.pickCapital(s, 'blue', sh);

  // 未占领资源前全部为 0
  let ri = E.resourceInfo(s, 'red');
  ok(ri.energy === 0 && ri.steel === 0 && ri.grain === 0, '初始无资源');

  // 1) 能源测试：京-张-大铁路连通大同（能源）
  const baseIndCost = E.costOf(s, 'red', { type: 'industry', id: bj }).gold;
  s.owner[zjk] = 'red'; s.owner[dt] = 'red';
  E.recomputeSupply(s);
  ri = E.resourceInfo(s, 'red');
  ok(ri.energy === 1 && ri.connected.has(dt), '京张大铁路连通后大同能源应点亮');
  const energyIndCost = E.costOf(s, 'red', { type: 'industry', id: bj }).gold;
  ok(energyIndCost === baseIndCost - 2, '能源点亮后工业化应 -2 金');
  ok(E.marketLinkInfo(s, 'red').pairCap === 4, '能源点亮后产销配对上限应从 3 提升到 4');

  // 切断北京-张家口铁路 => 尽管陆路补给仍通，但铁水干线中断 => 大同能源熄灭！
  s.railDown[E.railKey(bj, zjk)] = true;
  ri = E.resourceInfo(s, 'red');
  ok(ri.energy === 0 && ri.offline.energy.includes(dt), '切断铁路干线后大同能源必须熄灭');
  delete s.railDown[E.railKey(bj, zjk)];

  // 2) 钢铁测试：京-津-唐连通唐山（钢铁）
  s.owner[tj] = 'red'; s.owner[ts] = 'red';
  E.recomputeSupply(s);
  ri = E.resourceInfo(s, 'red');
  ok(ri.steel === 1, '京津唐连通后唐山钢铁应点亮');
  const fortCost = E.costOf(s, 'red', { type: 'fort', id: bj }).gold;
  // 北京 I=3 工业折扣 -1；钢铁 1 座只提供防守 +1，不提供建设折扣 => 4 - 1 = 3
  ok(fortCost === 3, '钢铁 1 座不应有建设折扣（期望 3，实际 ' + fortCost + '）');
  // 己方带工事的补给正常城市防守时 +1 钢铁防线加成；0 级工事不加
  const def0 = E.defensePower(s, tj, 0);
  ok(def0.steelDef === 0, '0 级工事不触发钢铁防线加成');
  const def1 = E.defensePower(s, tj, 1);
  ok(def1.steelDef === 1 && def1.total === def0.total + 2, '带工事的己方城市应触发钢铁防线 +1 防御（工事 +1 + 钢铁 +1）');

  // 3) 粮仓测试：成都（粮仓）作为首都相邻/自身，断补给首回合免孤立惩罚
  const s2 = E.newGame(g, { rules: E.makeRules('v30'), players: ['red', 'blue'], first: 'red' });
  const cd = idOf('成都'), cq = idOf('重庆'), gy = idOf('贵阳');
  E.pickCapital(s2, 'red', cd);
  E.pickCapital(s2, 'blue', bj);
  s2.owner[gy] = 'red'; // 孤立的贵阳
  E.recomputeSupply(s2);
  // 首回合孤立（非持续孤立）+ 有成都粮仓 => isolatedPenalty = 0
  const dp1 = E.defensePower(s2, gy, 0);
  ok(dp1.isolated === true && dp1.persistent === false && dp1.isolatedPenalty === 0, '有粮仓时首回合孤立应免孤立防御惩罚');
  // 下一回合变成持续孤立 => 惩罚生效
  s2.round = 2;
  const dp2 = E.defensePower(s2, gy, 0);
  ok(dp2.persistent === true && dp2.isolatedPenalty === 1 && dp2.persistentPenalty === 1, '持续孤立时粮仓不再免除惩罚');

  console.log('V3.0 resource channel unit tests passed: 10');
}

// 2) V2.9 vs V3.0 对照模拟
const games = +(process.argv[2] || 20);
function sim(preset) {
  const agg = { first: 0, second: 0, draw: 0, rounds: 0, margin: 0, att: 0, attWin: 0, resE: 0, resS: 0, resG: 0 };
  for (let i = 0; i < games; i++) {
    const first = i % 2 ? 'blue' : 'red';
    const s = E.newGame(g, { rules: E.makeRules(preset), players: ['red', 'blue'], first });
    while (s.phase === 'pick') E.pickCapital(s, s.current, AI.pickCapital(s, s.current));
    let guard = 0;
    while (s.phase === 'playing' && guard++ < 5000) {
      const p = s.current;
      if (s.mustChoose === p) { E.chooseCapital(s, p, AI.relocateCapital(s, p)); continue; }
      const a = AI.chooseAction(s, p);
      if (a.type === 'end') E.endPhase(s, p);
      else { const r = E.perform(s, p, a); if (!r.ok) E.endPhase(s, p); else if (r.autoEnd && s.phase === 'playing') E.endPhase(s, p); }
    }
    if (s.winner === 'draw') agg.draw++; else if (s.winner === s.first) agg.first++; else agg.second++;
    agg.rounds += s.round;
    agg.margin += Math.abs(E.total(s, 'red') - E.total(s, 'blue'));
    for (const p of ['red', 'blue']) {
      agg.att += s.stats[p].attack; agg.attWin += s.stats[p].attackWin;
      if (s.rules.resources) {
        const ri = E.resourceInfo(s, p);
        if (ri.energy) agg.resE++;
        if (ri.steel) agg.resS++;
        if (ri.grain) agg.resG++;
      }
    }
  }
  const n = games;
  console.log(`[${preset}] ${n}局 | 先手胜 ${agg.first} 后手胜 ${agg.second} 平 ${agg.draw} | 均回合 ${(agg.rounds / n).toFixed(1)} 分差 ${(agg.margin / n).toFixed(1)} | 进攻/方 ${(agg.att / n / 2).toFixed(1)} (胜率 ${agg.att ? ((agg.attWin / agg.att) * 100).toFixed(0) : 0}%)` + (preset === 'v30' ? ` | 终局点亮率 ⚡${((agg.resE / n / 2) * 100).toFixed(0)}% ⚙${((agg.resS / n / 2) * 100).toFixed(0)}% 🌾${((agg.resG / n / 2) * 100).toFixed(0)}%` : ''));
}

if (games > 0) {
  sim('v29m');
  sim('v30');
}
