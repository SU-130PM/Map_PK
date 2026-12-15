/**
 * V2.9 产销网络单元测试 + V2.8 vs V2.9 对照模拟：
 *   node scripts/test-v29m.mjs [局数=40]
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
  const s = E.newGame(g, { rules: E.makeRules('v29m'), players: ['red', 'blue'], first: 'red' });
  const bj = idOf('北京'), lf = idOf('廊坊'), tj = idOf('天津'), sh = idOf('上海'), nj = idOf('南京');
  E.pickCapital(s, 'red', bj);
  E.pickCapital(s, 'blue', sh);
  // 只有北京（I>=3 且有天然枢纽站点，但非天然商业中心）：工 1 商 0 => 配对 0
  let ml = E.marketLinkInfo(s, 'red');
  ok(ml.pairs === 0 && ml.gold === 0 && ml.score === 0, '仅工业无商业不应配对');

  // 给红方接通北京站、廊坊、天津站（天津建商业设施）
  s.fac[bj].tr = 1;
  s.owner[lf] = 'red'; s.owner[tj] = 'red'; s.fac[tj].tr = 1; s.fac[tj].com = 1;
  E.recomputeSupply(s);
  ml = E.marketLinkInfo(s, 'red');
  ok(ml.pairs === 1 && ml.gold === 2 && ml.score === 1, '京津连通后应形成 1 组配对 (+2金 +1分)');
  ok(!ml.mobilizedReady, '1 组配对不应触发动员');

  // 切断北京-廊坊 与 北京-天津 铁路 => 配对归零
  s.railDown[E.railKey(bj, lf)] = true;
  s.railDown[E.railKey(bj, tj)] = true;
  ml = E.marketLinkInfo(s, 'red');
  ok(ml.pairs === 0 && ml.gold === 0, '铁路中断后产销配对必须立即失效');

  // 恢复铁路，并在北京建商业 + 廊坊工业化到 3 + 沧州建站建商业 => 4 座不同站点形成 2 组配对 => 动员可用
  delete s.railDown[E.railKey(bj, lf)];
  delete s.railDown[E.railKey(bj, tj)];
  const cz = idOf('沧州');
  s.owner[cz] = 'red'; s.fac[cz].tr = 1; s.fac[cz].com = 1;
  s.fac[bj].com = 1;
  s.fac[lf].tr = 1;
  s.fac[lf].ind = 3;
  E.recomputeSupply(s);
  ml = E.marketLinkInfo(s, 'red');
  ok(ml.pairs === 2 && ml.gold === 4 && ml.mobilizedReady, '2 组配对应解锁产销动员');

  // 验证工事在产销网内减 1 AP（1 -> 0）
  const cFort = E.costOf(s, 'red', { type: 'fort', id: lf });
  ok(cFort.ap === 0 && cFort.marketMob === true, '产销动员应把工事 AP 从 1 降到 0');

  // 执行工事后，本回合动员次数消耗，再次查询不再减 AP
  s.players.red.gold = 20;
  const res = E.perform(s, 'red', { type: 'fort', id: lf });
  ok(res.ok, '动员建工事应成功');
  const cFort2 = E.costOf(s, 'red', { type: 'fort', id: tj });
  ok(cFort2.ap === 1 && !cFort2.marketMob, '每回合只能触发 1 次产销动员');

  // 铁水联运测试：蓝方拥有上海(枢纽港+商业中心)和天津(枢纽港+I>=3)，无陆路/铁路相连，通过枢纽港海运互通形成配对
  const s2 = E.newGame(g, { rules: E.makeRules('v29m'), players: ['red', 'blue'], first: 'red' });
  const gz = idOf('广州'), dl = idOf('大连'), cd = idOf('成都');
  E.pickCapital(s2, 'red', cd);
  E.pickCapital(s2, 'blue', dl);
  // 蓝方占大连(枢纽港 I>=3) + 广州(枢纽港+商业中心)，隔着大半个中国但都是补给正常枢纽港（通过渡口/虚拟补给模拟）
  s2.owner[gz] = 'blue'; s2.supplied[gz] = true; s2.supplied[dl] = true;
  const mlSea = E.marketLinkInfo(s2, 'blue');
  ok(mlSea.pairs === 1 && mlSea.seaUsed === true && mlSea.gold === 2, '大连港(工)与广州港(商)应通过枢纽港海运互通形成 1 组铁水联运配对');

  // 广州孤立（断补给）=> 海运产销配对立即失效
  E.recomputeSupply(s2);
  const mlCut = E.marketLinkInfo(s2, 'blue');
  ok(mlCut.pairs === 0 && mlCut.seaUsed === false, '枢纽港断补给后海运产销配对必须立即失效');

  // 工业中心战时缴获 + 5 回合冷却测试
  const s3 = E.newGame(g, { rules: E.makeRules('v29m'), players: ['red', 'blue'], first: 'red' });
  const zz = idOf('郑州'), kf = idOf('开封'), xa = idOf('西安'), xx = idOf('新乡'), xc = idOf('许昌');
  E.pickCapital(s3, 'red', kf);
  E.pickCapital(s3, 'blue', xa);
  // 蓝方占郑州（I>=3 且推进 1 级工业化，0 防御工事），红方三面包围确保攻下
  s3.owner[zz] = 'blue'; s3.owner[xx] = 'red'; s3.owner[xc] = 'red';
  s3.fac[zz].ind = 1;
  s3.players.red.gold = 10; s3.players.blue.gold = 8;
  E.recomputeSupply(s3);
  s3.supplied[zz] = true;
  const atk1 = E.perform(s3, 'red', { type: 'attack', id: zz });
  ok(atk1.ok && atk1.battle.win && atk1.loot && atk1.loot.gain === 3 && atk1.loot.steal === 2 && atk1.loot.indLost === 1, '攻占敌方工业中心应触发缴获 +3 金、扣敌 2 金、工业化 -1');
  ok(s3.players.red.gold === 9 && s3.players.blue.gold === 6 && s3.fac[zz].ind === 0, '金币结算与工业化受损应精确一致（10 - 4 + 3 = 9, 8 - 2 = 6）');
  ok(E.industryLootReady(s3, zz).ready === false && E.industryLootReady(s3, zz).cooldownLeft === 5, '缴获后应进入 5 回合冷却');

  // 4 回合后（round 5）仍在冷却中；5 回合后（round 6）冷却结束可再次缴获
  s3.round = 5;
  ok(E.industryLootReady(s3, zz).ready === false && E.industryLootReady(s3, zz).cooldownLeft === 1, '第 5 回合仍应剩 1 回合冷却');
  s3.round = 6;
  ok(E.industryLootReady(s3, zz).ready === true && E.industryLootReady(s3, zz).cooldownLeft === 0, '5 回合后冷却应结束');

  console.log('V2.9 marketLink + sea + wartime loot unit tests passed: 14');
}

// 2) V2.8 vs V2.9 对照模拟
const games = +(process.argv[2] || 30);
function sim(preset) {
  const agg = { first: 0, second: 0, draw: 0, rounds: 0, margin: 0, att: 0, attWin: 0, com: 0, pairs: 0, mob: 0, income: 0 };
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
      agg.com += s.stats[p].commerceBuilt; agg.pairs += s.stats[p].marketPairRounds / Math.max(1, s.round);
      agg.mob += s.stats[p].marketMobUsed; agg.income += s.players[p].incomeTotal / Math.max(1, s.round);
    }
  }
  const n = games;
  console.log(`[${preset}] ${n}局 | 先手胜 ${agg.first} 后手胜 ${agg.second} 平 ${agg.draw} | 平均回合 ${(agg.rounds / n).toFixed(1)} 分差 ${(agg.margin / n).toFixed(1)} | 进攻/方 ${(agg.att / n / 2).toFixed(1)} (胜率 ${agg.att ? ((agg.attWin / agg.att) * 100).toFixed(0) : 0}%) | 商业设施/方 ${(agg.com / n / 2).toFixed(2)} | 均配对 ${(agg.pairs / n / 2).toFixed(2)} | 动员/方 ${(agg.mob / n / 2).toFixed(1)} | 均收入 ${(agg.income / n / 2).toFixed(1)}`);
}

sim('v28');
sim('v29m');
