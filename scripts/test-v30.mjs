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

  // 4) 稀土测试：包头已从钢铁调整为稀土，韶关已补入钢铁
  ok(D.regions.find((r) => r.short === '包头').res === 'rare', '包头应为稀土产地');
  ok(D.regions.find((r) => r.short === '韶关').res === 'steel', '韶关应为钢铁产地');
  const s3 = E.newGame(g, { rules: E.makeRules('v30'), players: ['red', 'blue'], first: 'red' });
  const xa = idOf('西安'), xy = idOf('咸阳'), ya = idOf('延安'), yl = idOf('榆林'), eeds = idOf('鄂尔多斯'), bt = idOf('包头');
  const sl = idOf('商洛'), wn = idOf('渭南');
  E.pickCapital(s3, 'red', xa);
  E.pickCapital(s3, 'blue', sh);
  // 让红方沿包西线连通包头
  s3.owner[xy] = 'red'; s3.owner[ya] = 'red'; s3.owner[yl] = 'red'; s3.owner[eeds] = 'red'; s3.owner[bt] = 'red';
  E.recomputeSupply(s3);
  const r3 = E.resourceInfo(s3, 'red');
  ok(r3.rare === 1, '包西线连通后包头稀土应点亮');
  // 布置一个相邻于红方补给城（西安）的蓝方带工事城市，验证自动破雾
  s3.owner[wn] = 'blue'; s3.level[wn] = 2;
  const kn = E.knownLevel(s3, 'red', wn);
  ok(kn.exact === true && kn.autoReveal === true && kn.level === 2, '稀土点亮后相邻敌城应自动显露防御等级');
  // 验证精准破甲：优先抵消钢铁防御，且每回合限 1 次
  const gd = idOf('韶关');
  s3.owner[gd] = 'blue'; s3.level[gd] = 1;
  s3.players.blue.capital = gd;
  E.recomputeSupply(s3);
  const defWithSteel = E.defensePower(s3, gd, 1);
  ok(defWithSteel.steelDef === 1, '蓝方控制韶关且有工事时应有钢铁防御 +1');
  const rpSteel = E.rarePierceFor(s3, 'red', gd, defWithSteel);
  ok(rpSteel.amt === 1 && rpSteel.from === 'steel', '稀土破甲应优先抵消钢铁防御');
  // 实际进攻一个相邻于西安的蓝方山地城（商洛）
  s3.owner[sl] = 'blue'; s3.level[sl] = 1;
  E.recomputeSupply(s3);
  const pvBefore = E.preview(s3, 'red', sl, false);
  ok(pvBefore.rarePierce === 1, '预览应显示稀土破甲 1');
  s3.players.red.ap = 3; s3.players.red.gold = 20;
  const atkRes = E.perform(s3, 'red', { type: 'attack', id: sl });
  ok(atkRes.ok && atkRes.battle.rarePierce === 1, '进攻执行时应触发并消耗稀土破甲');
  ok(s3.players.red.rarePierceRound === s3.round, '触发后本回合破甲应标记已使用');
  ok(!E.resourceEffects(s3, 'red').rarePierceReady, '本回合再次检查破甲应为未就绪');
  const pvAfter = E.preview(s3, 'red', sl, false);
  ok(pvAfter.rarePierce === 0, '本回合已用完破甲后预览不再显示破甲');
  // 下一回合自动恢复
  s3.round = 2;
  ok(E.resourceEffects(s3, 'red').rarePierceReady, '下一回合破甲应恢复就绪');

  // 5) 多座稀土分级：2 座破甲升至 2 点（可破工事），3 座 2 跳破雾 + 每回合结算 +1 战略分
  const lz = idOf('兰州'), by = idOf('白银'), ww = idOf('武威'), jc = idOf('金昌');
  const pl2 = idOf('平凉'), zw = idOf('中卫'), qy = idOf('庆阳'), ty = idOf('天水');
  // 用包兰线：包头 -> 巴彦淖尔 -> 鄂尔多斯 -> 乌海 -> 石嘴山 -> 银川 -> 吴忠 -> 中卫 -> 白银 -> 兰州 -> 武威 -> 金昌
  for (const nm of ['巴彦淖尔', '乌海', '石嘴山', '银川', '吴忠', '中卫', '白银', '兰州', '武威', '金昌']) {
    s3.owner[idOf(nm)] = 'red';
  }
  E.recomputeSupply(s3);
  const r3b = E.resourceInfo(s3, 'red');
  ok(r3b.rare === 3, '包兰+兰新连通后包头/白银/金昌 3 座稀土应点亮（实际 ' + r3b.rare + '）');
  const re3 = E.resourceEffects(s3, 'red');
  ok(re3.rarePiercePower === 2 && re3.rareRevealRange === 2 && re3.rareScoreBonus === 1, '3 座稀土应为 2 点破甲、2 跳破雾、+1 战略分');
  // 商洛 (sl) 地形防御 + 工事 1 => 2 座以上可一次性破 2 点
  const defSl = E.defensePower(s3, sl, 1);
  const rp2 = E.rarePierceFor(s3, 'red', sl, defSl);
  ok(rp2.amt === 2, '3 座稀土攻击地形+工事城应一次性破甲 2 点（实际 ' + rp2.amt + '）');
  // 验证 2 跳破雾：距离红方补给城 2 跳的蓝方城市应自动显露
  const twoHop = g.ids.find((cid) => !s3.owner[cid] && !g.nb[cid].some((n) => s3.owner[n] === 'red' && s3.supplied[n]) && g.nb[cid].some((n) => g.nb[n].some((n2) => s3.owner[n2] === 'red' && s3.supplied[n2])));
  ok(!!twoHop, '应能找到距离红方 2 跳的测试城');
  s3.owner[twoHop] = 'blue'; s3.level[twoHop] = 2;
  const kn2 = E.knownLevel(s3, 'red', twoHop);
  ok(kn2.exact === true && kn2.autoReveal === true && kn2.level === 2, '3 座稀土应 2 跳自动显露敌城防御等级');
  // 验证 settle() 给予 +1 战略分
  const s3Before = s3.players.red.s3;
  E.settle(s3);
  ok(s3.players.red.s3 >= s3Before + 1, '3 座稀土在回合结算时应给予至少 +1 战略分');

  console.log('V3.0 resource channel unit tests passed: 26');
}

// 2) V2.9 vs V3.0 对照模拟
const games = +(process.argv[2] || 20);
function sim(preset) {
  const agg = { first: 0, second: 0, draw: 0, rounds: 0, margin: 0, att: 0, attWin: 0, resE: 0, resS: 0, resG: 0, resR: 0, rp: 0 };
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
        if (ri.rare) agg.resR++;
        agg.rp += s.stats[p].rarePierce || 0;
      }
    }
  }
  const n = games;
  console.log(`[${preset}] ${n}局 | 先手胜 ${agg.first} 后手胜 ${agg.second} 平 ${agg.draw} | 均回合 ${(agg.rounds / n).toFixed(1)} 分差 ${(agg.margin / n).toFixed(1)} | 进攻/方 ${(agg.att / n / 2).toFixed(1)} (胜率 ${agg.att ? ((agg.attWin / agg.att) * 100).toFixed(0) : 0}%)` + (preset === 'v30' ? ` | 终局点亮率 ⚡${((agg.resE / n / 2) * 100).toFixed(0)}% ⚙${((agg.resS / n / 2) * 100).toFixed(0)}% 🌾${((agg.resG / n / 2) * 100).toFixed(0)}% 💎${((agg.resR / n / 2) * 100).toFixed(0)}% | 破甲 ${(agg.rp / n).toFixed(1)}/局` : ''));
}

if (games > 0) {
  sim('v29m');
  sim('v30');
}
