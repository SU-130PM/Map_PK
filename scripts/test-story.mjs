/** 剧情模式 262：开局、世祚扣减、首都陷落与出局排序。node scripts/test-story.mjs */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
globalThis.window = {};
new Function('window', fs.readFileSync(path.join(ROOT, 'data', 'game-data.js'), 'utf8'))(globalThis.window);
new Function('window', fs.readFileSync(path.join(ROOT, 'data', 'story-data.js'), 'utf8'))(globalThis.window);
const D = globalThis.window.GAME_DATA;
const E = require('../js/engine.js');
const raw = globalThis.window.STORY_DATA.scenarios.find((x) => x.id === '262');
const sc = E.resolveStoryScenario(D, raw);
const g = E.buildGraph(D, { sea: true, sar: true });
let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; };
function game(players = ['blue', 'red', 'green'], side = null, variant = 'v1') {
  const rules = E.makeRules('v29m');
  rules.story = true; rules.rounds = 9999; rules.storyVariant = variant;
  const order = side ? [side, ...players.filter((p) => p !== side)] : players.slice();
  return E.newStoryGame(g, { rules, players: order, first: order[0], story: sc });
}
function nonKey(owner) {
  for (const id of Object.keys(sc.owners)) {
    if (sc.owners[id] !== owner || id === sc.capitals[owner]) continue;
    const r = D.regions.find((x) => x.id === id);
    if (!r.provCap && !r.hub && !r.res) return id;
  }
  return null;
}

// 1. 剧本 262：三分天下，首玩家先手，所有开局领土都连回首都且补给正常
{
  const s = game();
  ok(s.phase === 'playing' && s.current === 'blue', '1P 玩家所选势力先手');
  ok(sc.title === '262', '剧本只叫 262');
  ok(raw.factions.map((f) => f.name).join(',') === '魏,蜀,吴', '262 三方直接叫魏蜀吴');
  for (const name of ['阜新', '胡杨河', '甘南', '阿坝', '本溪', '抚顺', '铁岭', '朝阳']) {
    const id = D.regions.find((r) => r.short === name).id;
    ok(!sc.owners[id], `${name} 保持中立`);
  }
  ok(sc.owners[D.regions.find((r) => r.short === '大同').id] === 'blue', '大同归蓝方');
  ok(s.order.join() === 'blue,red,green', 'AI 对决按剧本顺序');
  ok(Object.keys(sc.owners).length === 279, '262 现代地级市归属数量');
  const factionCount = { blue: 0, red: 0, green: 0 };
  for (const id of Object.keys(sc.owners)) factionCount[sc.owners[id]]++;
  ok(factionCount.blue === 125 && factionCount.red === 45 && factionCount.green === 109, '魏蜀吴现代城镇数量');
  ok(g.ids.length === 391, '完整地图所有地区仍存在');
  const neutralId = g.ids.find((id) => !sc.owners[id]);
  ok(neutralId && s.owner[neutralId] == null, '未列入三国的地区为中立');
  ok(g.ids.length - Object.keys(sc.owners).length === 112, '中立地区数量');
  s.players.blue.gold = 100;
  ok(E.legalTargets(s, 'blue', 'expand').some((id) => !sc.owners[id]), '中立地块可被正常扩张操作');
  s.players.blue.gold = s.rules.goldCap;
  ok(Object.values(s.epoch).every((x) => x === 100), '开局世祚 100');
  for (const p of s.order) {
    const owned = g.ids.filter((id) => s.owner[id] === p);
    ok(owned.length && owned.every((id) => s.supplied[id]), `${p} 初始领土全部补给正常`);
    ok(s.players[p].capital === sc.capitals[p], `${p} 定都正确`);
    ok(s.players[p].gold === s.rules.goldCap, `${p} 开局金币给满`);
  }
  ok(sc.conflicts.length === 0, '现代地级市归属无重复冲突');
  ok(sc.missing.length === 0, '剧本地区名全部可解析');
  const s2 = game(['blue', 'red', 'green'], 'red');
  ok(s2.current === 'red' && s2.order.join() === 'red,blue,green', '玩家选择一方时该方先手');
  const sAI = game(['blue', 'red', 'green']);
  ok(sAI.current === 'blue', 'AI 对决默认剧本首位先手');
  const sSupply = game();
  const cutId = D.regions.find((r) => r.short === '辽阳').id;
  for (const nb of g.nb[cutId]) sSupply.owner[nb] = null;
  E.recomputeSupply(sSupply);
  ok(!sSupply.supplied[cutId], '剧情模式中中立地块同样切断补给');
}

// 2. 失地：非重镇城市被占，按加权比例扣世祚（每回合结算）
{
  const s = game();
  const id = nonKey('red');
  const r = D.regions.find((x) => x.id === id);
  ok(!!r, '存在非重镇红方初始城市');
  s.owner[id] = 'blue';
  s.supplied[id] = true;
  // 预先算出该城权重与红方总权重，核对结算值
  let totalWeight = 0, lostWeight = 0;
  for (const x of g.ids) {
    if (sc.owners[x] !== 'red') continue;
    const dist = E.storyDistance(s, x, sc.capitals.red);
    const w = Math.max(1, 5 - Math.min(4, dist));
    totalWeight += w;
    if (s.owner[x] !== 'red') lostWeight += w;
  }
  const expected = Math.max(1, Math.ceil(30 * lostWeight / totalWeight));
  const before = s.epoch.red;
  E.settle(s);
  ok(s.epoch.red === Math.max(0, before - expected), `失地扣世祚符合比例（${before} - ${expected}）`);
  ok(s.log.some((l) => /失地/.test(l.text)), '结算日志记录失地扣减');
}

// 3. 重镇易手：红方省会/枢纽/资源城被蓝方控制且补给正常，每回合额外扣，且有上限
{
  const s = game();
  const redKeys = Object.keys(sc.owners).filter((id) => {
    if (sc.owners[id] !== 'red' || id === sc.capitals.red) return false;
    const r = D.regions.find((x) => x.id === id);
    return !!(r.provCap || r.hub || r.res);
  });
  ok(redKeys.length >= 2, '红方有非首都重镇');
  for (const id of redKeys.slice(0, 2)) { s.owner[id] = 'blue'; s.supplied[id] = true; }
  const before = s.epoch.red;
  E.storySettle(s);
  ok(s.epoch.red < before, '重镇易手额外扣世祚');
  ok(s.log.some((l) => /重镇/.test(l.text)), '结算日志记录重镇扣减');
}

// 4. 首都每被攻陷一次 −35，迁都后可继续；不会直接结束
{
  const s = game();
  s.current = 'blue'; s.phase = 'playing';
  s.players.blue.ap = 20; s.players.blue.gold = 100;
  s.epoch.red = 36;
  const cap = s.players.red.capital;
  // 把成都的一个邻城临时交给蓝方并视为补给正常
  const nb = g.nb[cap][0];
  s.owner[nb] = 'blue'; s.supplied[nb] = true;
  s.rules.cityAtkBase = 99; s.rules.attackOnce = false; s.supplied[nb] = true;
  const r = E.perform(s, 'blue', { type: 'attack', id: cap });
  ok(r.ok, '红方首都可被攻陷');
  ok(s.epoch.red === 1, '首都陷落 −35（36 → 1）');
  ok(s.players.red.pendingCapital === true, '首都陷落不直接结束，红方需要迁都');
  s.epoch.red = 35;
  s.current = 'blue'; s.round = 2; s.players.blue.ap = 20; s.players.blue.gold = 100;
  s.owner[cap] = 'red'; s.players.red.capital = cap; s.players.red.pendingCapital = false; s.supplied[cap] = true;
  s.owner[nb] = 'blue'; s.supplied[nb] = true;
  s.players.blue.attackedRound = 0; s.attackedRound[cap] = 0;
  const r2 = E.perform(s, 'blue', { type: 'attack', id: cap });
  ok(r2.ok && s.players.red.out && s.epoch.red === 0, '世祚归零直接出局');
  ok(s.order.join() === 'blue,green', '出局后从行动顺序移除');
  ok(!g.ids.some((id) => s.owner[id] === 'red'), '出局方领土恢复中立');
  ok(s.storyOut.includes('red'), '记录出局顺序');
}

// 5. 两方剧本：对手世祚归零即结束并产生胜者
{
  const s = game(['red', 'blue']);
  s.epoch.blue = 1;
  s.players.blue.out = false;
  // 直接制造一次失地/重镇扣减：把蓝方所有初始城交给红方，确保归零
  for (const id of g.ids) if (sc.owners[id] === 'blue') { s.owner[id] = 'red'; s.supplied[id] = true; }
  E.settle(s);
  ok(s.players.blue.out && s.epoch.blue === 0, '蓝方世祚归零');
  ok(s.phase === 'over' && s.winner === 'red', '两方模式最后存活者获胜');
}

// 6. 唯一胜利条件：即使蓝方控制超过 60% 地区，世祚未归零也不提前结束
{
  const s = game();
  const keep = new Set([sc.capitals.red, sc.capitals.green]);
  for (const id of g.ids) if (!keep.has(id)) s.owner[id] = 'blue';
  for (const id of keep) s.owner[id] = sc.owners[id];
  const blueCount = g.ids.filter((id) => s.owner[id] === 'blue').length;
  ok(blueCount > g.ids.length * 0.6, '测试局面蓝方超过 60% 领土');
  E.settle(s);
  ok(s.phase === 'playing', '剧情模式不受 60% 领土胜利条件影响');
  ok(s.epoch.red > 0 && s.epoch.green > 0, '红绿在世祚未归零时仍在场');
}

// 7. 回合耗尽：剩余世祚最高者胜，并按结果排名；无限制时不因回合数结束
{
  const s = game();
  s.rules.rounds = 30; s.rules.storyRoundLimit = 30; s.round = 30;
  s.epoch = { blue: 60, red: 75, green: 20 };
  E.settle(s);
  ok(s.phase === 'over' && s.winner === 'red', '30 回合耗尽由剩余世祚最高者获胜');
  ok(E.storyRanking(s).join() === 'red,blue,green', '回合结束按剩余世祚排名');
  const s2 = game();
  s2.rules.rounds = 9999; s2.rules.storyRoundLimit = 0; s2.round = 30;
  s2.epoch = { blue: 60, red: 75, green: 20 };
  E.settle(s2);
  ok(s2.phase === 'playing', '无回合限制时不会在回合数耗尽后结束');
}

// 8. 排序：最后存活者在前，出局越晚排名越靠前
{
  const s = game();
  s.epoch.green = 0; s.storyOut.push('green'); s.players.green.out = true; s.order = ['blue', 'red'];
  s.epoch.red = 0; s.storyOut.push('red'); s.players.red.out = true; s.order = ['blue'];
  const rank = E.storyRanking(s);
  ok(rank.join() === 'blue,red,green', '按留存顺序排序');
}

// 9. A 版：易手一次性扣/回、无失地流血、重镇轻压制、稳局回血、首付 −25/+10
{
  const s = game(['blue', 'red', 'green'], null, 'a');
  ok(s.rules.storyVariant === 'a', 'A 版标记正确');
  for (const id of sc.frontForts) ok(s.level[id] >= 1, 'A 版边塞预设 1 级工事');
  ok(s.level[sc.frontForts[0]] >= 1, 'A 版边塞有工事');

  // 易手：非重镇普通城按距离一次性扣；收复按同值回血
  const s2 = game(['blue', 'red', 'green'], null, 'a');
  const id = nonKey('red');
  const nb = g.nb[id][0];
  s2.current = 'blue'; s2.players.blue.ap = 20; s2.players.blue.gold = 100;
  s2.owner[nb] = 'blue'; s2.supplied[nb] = true;
  s2.owner[id] = 'red'; s2.supplied[id] = true;
  s2.rules.cityAtkBase = 99; s2.rules.attackOnce = false; s2.attackedRound[id] = 0;
  const dist = E.storyDistance(s2, id, s2.startCapitals.red);
  const val = Math.max(1, 4 - Math.min(3, dist));
  const r = E.perform(s2, 'blue', { type: 'attack', id });
  ok(r.ok && s2.epoch.red === 100 - val, 'A 普通城失守一次性扣分');
  ok(s2.storyLossRound.red === s2.round, 'A 记录本回合发生失地');
  s2.current = 'red'; s2.players.red.ap = 20; s2.players.red.gold = 100; s2.round = 2;
  s2.owner[nb] = 'red'; s2.supplied[nb] = true;
  s2.players.red.attackedRound = 0; s2.attackedRound[id] = 0;
  const r2 = E.perform(s2, 'red', { type: 'attack', id });
  ok(r2.ok && s2.epoch.red === 100, 'A 收复原属城按同值回血');
}

{
  // A 版不再每回合失地流血；重镇压制按上限 3；稳局 +2 最高 80
  const s = game(['blue', 'red', 'green'], null, 'a');
  const id = nonKey('red');
  s.owner[id] = 'blue'; s.supplied[id] = true; s.epoch.red = 70; s.storyLossRound.red = s.round;
  s.storyRoundChanges = { round: s.round, lost: { red: 1 }, gained: {} };
  E.storySettle(s);
  ok(s.epoch.red === 70, 'A 版无每回合失地流血');
  const s2 = game(['blue', 'red', 'green'], null, 'a');
  const keys = Object.keys(sc.owners).filter((x) => {
    if (sc.owners[x] !== 'red' || x === sc.capitals.red) return false;
    const r = D.regions.find((z) => z.id === x);
    return !!(r.provCap || r.hub || r.res);
  });
  for (const x of keys.slice(0, 2)) { s2.owner[x] = 'blue'; s2.supplied[x] = true; }
  s2.epoch.red = 100; s2.storyLossRound.red = s2.round;
  E.storySettle(s2);
  ok(s2.epoch.red === 98, 'A 版重镇每回合只压 2');
  const s3 = game(['blue', 'red', 'green'], null, 'a');
  s3.epoch.red = 79; s3.storyLossRound = {};
  E.storySettle(s3);
  ok(s3.epoch.red === 80, 'A 版稳局回血最高 80');
}

{
  // A 版首都被陷：防守方 −25，攻方 +10，首次送 2 回合迁都稳局
  const s = game(['blue', 'red', 'green'], null, 'a');
  s.current = 'blue'; s.players.blue.ap = 20; s.players.blue.gold = 100;
  s.epoch.blue = 80; s.epoch.red = 50;
  const cap = s.players.red.capital;
  const nb = g.nb[cap][0];
  s.owner[nb] = 'blue'; s.supplied[nb] = true;
  s.rules.cityAtkBase = 99; s.rules.attackOnce = false; s.attackedRound[cap] = 0;
  const r = E.perform(s, 'blue', { type: 'attack', id: cap });
  ok(r.ok && s.epoch.red === 25, 'A 首都陷落扣 25');
  ok(s.epoch.blue === 90, 'A 攻陷首都攻方 +10');
  ok(s.storyCapitalFallen.red && s.storyKeyImmunity.red === s.round + 2, 'A 首次失都获得 2 回合稳局');
  ok(s.players.red.pendingCapital, 'A 首都陷落后仍可迁都');
}

// 9b. 剧情战时经济：收入/金币/产出上限高于标准模式
{
  const s = game();
  ok(s.rules.cityIncomeCap === 99, '剧情收入上限放开到 99（类似狂热收入）');
  ok(s.rules.cityOutputCap === 12, '剧情单城产出上限提高到 12');
  ok(s.rules.goldCap === 40, '剧情金币上限仍为 40');
  const std = E.makeRules('v31');
  ok(std.cityIncomeCap === 12 && std.cityOutputCap === 6 && std.goldCap === 25, '标准模式经济上限不变');
}

// 9c. 新占领城市本回合不能作为进攻跳板
{
  const s = game(['blue', 'red', 'green'], null, 'a');
  const x = D.regions.find((r) => r.short === '达州');
  const y = D.regions.find((r) => r.short === '南充');
  const a = D.regions.find((r) => r.short === '安康');
  ok(x && y && a && g.nb[x.id].includes(a.id) && g.nb[x.id].includes(y.id), '测试链 安康—达州—南充');
  s.round = 2; s.current = 'blue'; s.phase = 'playing';
  s.players.blue.ap = 20; s.players.blue.gold = 100;
  s.owner[x.id] = 'red'; s.owner[y.id] = 'red'; s.owner[a.id] = 'blue';
  s.supplied[a.id] = true; s.rules.cityAtkBase = 99; s.rules.attackOnce = false;
  const r = E.perform(s, 'blue', { type: 'attack', id: x.id });
  ok(r.ok && s.owner[x.id] === 'blue', '先攻下达州');
  ok(s.storyFreshCapture[x.id] === s.round, '记录本回合新占城市');
  const blocked = E.check(s, 'blue', { type: 'attack', id: y.id });
  ok(blocked && /新占领的城市.*进攻跳板/.test(blocked), '新占领城市不能当回合继续进攻');
  s.round = 3; s.attackedRound[y.id] = 0; s.players.blue.attackedRound = 0;
  const allowed = E.check(s, 'blue', { type: 'attack', id: y.id });
  ok(allowed === null, '下一回合恢复作为进攻跳板');
}

// 9d. 同城多次易手：世祚按递减凸函数衰减，首次失守/收复仍按全额
{
  const s = game(['blue', 'red', 'green'], null, 'a');
  const id = D.regions.find((r) => r.short === '重庆').id;
  const nb = D.regions.find((r) => r.short === '十堰').id;
  s.round = 2; s.current = 'blue'; s.players.blue.ap = 20; s.players.blue.gold = 100;
  s.owner[nb] = 'blue'; s.supplied[nb] = true; s.rules.cityAtkBase = 99; s.rules.attackOnce = false;
  s.attackedRound[id] = 0;
  ok(E.perform(s, 'blue', { type: 'attack', id }).ok && s.epoch.red === 95, '重镇首次失守 −5');
  s.round = 3; s.current = 'red'; s.players.red.ap = 20; s.players.red.gold = 100;
  s.owner[nb] = 'red'; s.supplied[nb] = true; s.players.red.attackedRound = 0; s.attackedRound[id] = 0;
  ok(E.perform(s, 'red', { type: 'attack', id }).ok && s.epoch.red === 100, '首次收复回满 5');
  s.round = 4; s.current = 'blue'; s.owner[nb] = 'blue'; s.supplied[nb] = true;
  s.players.blue.attackedRound = 0; s.attackedRound[id] = 0;
  ok(E.perform(s, 'blue', { type: 'attack', id }).ok && s.epoch.red === 96, '同一重镇第二次失守衰减为 −4');
  s.round = 5; s.current = 'red'; s.owner[nb] = 'red'; s.supplied[nb] = true;
  s.players.red.attackedRound = 0; s.attackedRound[id] = 0;
  ok(E.perform(s, 'red', { type: 'attack', id }).ok && s.epoch.red === 100, '第二次收复同样为 +4');
  const factors = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((k) => E.storyFlipFactor(s, k));
  ok(factors[0] === 1 && factors[8] === 0, '凸衰减首项 1、第 8 次后归零');
  ok(factors.every((v, i) => i === 0 || v < factors[i - 1]), '衰减系数严格递减');
  ok(factors[0] - factors[1] > factors[2] - factors[3], '衰减为凸函数：前段下降快、后段趋缓，直至归零');
}

// 9e. 三人以上无回合限制：第 50 回合起进入天下疲敝
{
  const s = game();
  s.round = 49; s.epoch = { blue: 70, red: 70, green: 70 };
  E.storySettle(s);
  ok(!s.storyLateExhaust && s.epoch.blue === 70, '第 49 回合尚未疲敝');
  s.round = 50; s.epoch = { blue: 70, red: 70, green: 70 };
  E.storySettle(s);
  ok(s.storyLateExhaust, '第 50 回合进入天下疲敝');
  ok(s.epoch.blue === 69 && s.epoch.red === 69 && s.epoch.green === 69, '天下疲敝每方每回合 −1');
  const a = game(['blue', 'red', 'green'], null, 'a');
  a.round = 50; a.epoch = { blue: 70, red: 70, green: 70 };
  E.storySettle(a);
  ok(a.storyLateExhaust && a.epoch.blue === 69, 'A 版天下疲敝同样生效且不回血');
}

// 10. 剧情模式关闭每回合一次进攻限制；标准模式不变
{
  const s = game();
  ok(s.rules.attackOnce === false, '剧情模式关闭 attackOnce');
  const targets = E.legalTargets(s, 'blue', 'attack');
  ok(targets.length > 1, '剧情模式开局有多个进攻目标');
  const r = E.perform(s, 'blue', { type: 'attack', id: targets[0] });
  ok(r.ok, '剧情模式可以执行进攻');
  ok(E.legalTargets(s, 'blue', 'attack').length === 0, '剧情第一回合每方只能进攻一次');
  s.round = 2;
  ok(E.legalTargets(s, 'blue', 'attack').length > 0, '剧情第二回合起可多次进攻');
  const std = E.newGame(g, { rules: E.makeRules('v29m'), players: ['red', 'blue'] });
  ok(std.rules.attackOnce === true, '标准模式仍保留每回合一次进攻');
}

// 11. 三人及以上开局减员到两方：无回合限制进入终局消耗；纯双人开局不触发
{
  const s = game();
  s.order = ['blue', 'red']; s.players.green.out = true; s.storyOut.push('green');
  s.epoch.blue = 10; s.epoch.red = 10;
  E.storySettle(s);
  ok(s.storyFinalDuel === true, '多人开局减员到两方进入终局');
  ok(s.epoch.blue === 9 && s.epoch.red === 9, '终局消耗每回合双方 −1');
  s.epoch.red = 1; s.epoch.blue = 10;
  E.storySettle(s);
  ok(s.players.red.out && s.phase === 'over' && s.winner === 'blue', '终局消耗先耗尽者出局');
  const s2 = game(['blue', 'red'], null, 'v1');
  s2.epoch.blue = 10; s2.epoch.red = 10;
  E.storySettle(s2);
  ok(s2.storyFinalDuel !== true && s2.epoch.blue === 10 && s2.epoch.red === 10, '纯双人开局不会自动掉分');
  s2.round = 49; E.storySettle(s2);
  ok(s2.storyFinalDuel !== true && s2.epoch.blue === 10, '纯双人第 49 回合仍未进入终局');
  s2.round = 50; s2.epoch.blue = 10; s2.epoch.red = 10; E.storySettle(s2);
  ok(s2.storyFinalDuel === true && s2.epoch.blue === 9 && s2.epoch.red === 9, '纯双人第 50 回合起进入终局');
}

// 12. 剧情 A 版新增 4 项规则：有条件稳局 + 重镇上限 3 + 大势压制 + 动态核心 + 焦土 5 回合恢复中立
{
  // (a) 重镇压制上限 3 + 受重镇压制时禁止稳局 +2
  const s = game(['blue', 'red', 'green'], null, 'a');
  const redKeys = Object.keys(sc.owners).filter((id) => {
    if (sc.owners[id] !== 'red' || id === sc.capitals.red) return false;
    const r = D.regions.find((x) => x.id === id);
    return !!(r.provCap || r.hub || r.res);
  });
  ok(redKeys.length >= 4, '红方有足够非首都重镇测试上限 3');
  for (const id of redKeys.slice(0, 4)) { s.owner[id] = 'blue'; s.supplied[id] = true; }
  s.epoch.red = 70; s.storyLossRound.red = 0; s.round = 2;
  E.storySettle(s);
  ok(s.epoch.red === 67, '重镇压制上限为 3 且禁止稳局 +2（期望 67，实际 ' + s.epoch.red + '）');

  // (b) 天命所归：三人及以上、全图 65% 且 1.8 倍、连续 6 回合；扣分从 −1 起每 4 回合加深
  {
    const d = game(['blue', 'red', 'green'], null, 'a');
    ok(d.rules.storyDominanceShare === 0.65 && d.rules.storyDominanceRounds === 6, '天命所归默认门槛为全图 65%、连续 6 回合');
    d.storyDominantStreak = 6; ok(E.storyDominanceLoss(d) === 1, '连续 6 回合天命所归扣 −1');
    d.storyDominantStreak = 9; ok(E.storyDominanceLoss(d) === 1, '连续 9 回合仍扣 −1');
    d.storyDominantStreak = 10; ok(E.storyDominanceLoss(d) === 2, '连续 10 回合天命所归扣 −2');
    d.storyDominantStreak = 14; ok(E.storyDominanceLoss(d) === 3, '连续 14 回合天命所归扣 −3');
    d.storyDominantStreak = 18; ok(E.storyDominanceLoss(d) === 4, '连续 18 回合天命所归扣 −4');
    d.storyDominantStreak = 22; ok(E.storyDominanceLoss(d) === 5, '连续 22 回合才封顶 −5');

    const below = game(['blue', 'red', 'green'], null, 'a');
    const belowN = Math.ceil(below.g.ids.length * 0.64);
    for (let i = 0; i < below.g.ids.length; i++) {
      below.owner[below.g.ids[i]] = i < belowN ? 'blue' : (i % 2 ? 'red' : 'green');
      below.supplied[below.g.ids[i]] = true;
    }
    below.round = 2;
    E.storySettle(below);
    ok(below.storyDominantWho === null, '仅达到全图 64% 时不能触发天命所归');

    const d6 = game(['blue', 'red', 'green'], null, 'a');
    const d6N = Math.ceil(d6.g.ids.length * 0.65);
    for (let i = 0; i < d6.g.ids.length; i++) {
      d6.owner[d6.g.ids[i]] = i < d6N ? 'blue' : (i % 2 ? 'red' : 'green');
      d6.supplied[d6.g.ids[i]] = true;
    }
    d6.epoch.blue = 100; d6.epoch.red = 70; d6.epoch.green = 70;
    for (let r = 2; r <= 7; r++) { d6.round = r; E.storySettle(d6); }
    ok(d6.storyDominantWho === 'blue' && d6.storyDominantStreak === 6, '连续 6 回合达到全图 65% 且 1.8 倍才触发天命所归');
    ok(d6.log.some((x) => /天命所归/.test(x.text)), '触发天命所归后写入日志');

    const two = game(['blue', 'red'], null, 'a');
    for (const id of two.g.ids) { two.owner[id] = 'blue'; two.supplied[id] = true; }
    two.round = 2;
    for (let r = 2; r <= 7; r++) { two.round = r; E.storySettle(two); }
    ok(two.storyDominantWho === null, '双人对局不触发天命所归');
  }

  // (c) 动态核心：中立地连续占领并正常补给满 3 回合成为核心；失守后扣世祚并重置
  const c = game(['blue', 'red', 'green'], null, 'a');
  const testNeutral = g.ids.find((id) => !sc.owners[id] && g.nb[id].some((n) => sc.owners[n] === 'blue'));
  ok(!!testNeutral, '存在相邻蓝方的中立地');
  c.owner[testNeutral] = 'blue'; c.supplied[testNeutral] = true; c.round = 2;
  E.storySettle(c);
  ok(!E.isStoryDynamicCoreOf(c, 'blue', testNeutral), '连续 1 回合尚未成为动态核心');
  c.round = 3; E.storySettle(c);
  ok(!E.isStoryDynamicCoreOf(c, 'blue', testNeutral), '连续 2 回合尚未成为动态核心');
  c.round = 4; E.storySettle(c);
  ok(E.isStoryDynamicCoreOf(c, 'blue', testNeutral), '连续 3 回合成为动态核心');

  // (d) 焦土化：同一非首都城易手 3 次进入焦土（不产金币），5 回合后恢复中立
  const f = game(['blue', 'red', 'green'], null, 'a');
  const fid = D.regions.find((r) => r.short === '重庆').id;
  const fnb = D.regions.find((r) => r.short === '十堰').id;
  f.rules.cityAtkBase = 99; f.rules.attackOnce = false;
  f.round = 2; f.current = 'blue'; f.players.blue.ap = 20; f.players.blue.gold = 100; f.owner[fnb] = 'blue'; f.supplied[fnb] = true; f.attackedRound[fid] = 0;
  ok(E.perform(f, 'blue', { type: 'attack', id: fid }).ok, '第 1 次易手');
  f.round = 3; f.current = 'red'; f.players.red.ap = 20; f.players.red.gold = 100; f.owner[fnb] = 'red'; f.supplied[fnb] = true; f.players.red.attackedRound = 0; f.attackedRound[fid] = 0;
  ok(E.perform(f, 'red', { type: 'attack', id: fid }).ok, '第 1 次收复');
  f.round = 4; f.current = 'blue'; f.owner[fnb] = 'blue'; f.supplied[fnb] = true; f.players.blue.attackedRound = 0; f.attackedRound[fid] = 0;
  ok(E.perform(f, 'blue', { type: 'attack', id: fid }).ok, '第 2 次易手');
  f.round = 5; f.current = 'red'; f.owner[fnb] = 'red'; f.supplied[fnb] = true; f.players.red.attackedRound = 0; f.attackedRound[fid] = 0;
  ok(E.perform(f, 'red', { type: 'attack', id: fid }).ok, '第 2 次收复');
  f.round = 6; f.current = 'blue'; f.owner[fnb] = 'blue'; f.supplied[fnb] = true; f.players.blue.attackedRound = 0; f.attackedRound[fid] = 0;
  ok(E.perform(f, 'blue', { type: 'attack', id: fid }).ok, '第 3 次易手触发焦土');
  ok(E.isStoryScorched(f, fid), '易手 3 次后进入焦土状态');
  ok(f.owner[fid] == null && f.storyScorch[fid].owner === 'blue', '焦土期间临时不可用并记录最后占领方');
  ok(E.cityOutput(f, fid) === 0, '焦土期间不产生金币');
  const scorchCheck = E.check(f, 'blue', { type: 'expand', id: fid });
  ok(scorchCheck && /焦土地区暂时不可用/.test(scorchCheck), '焦土期间不能被扩张');
  f.round = 10; E.storySettle(f);
  ok(E.isStoryScorched(f, fid) && f.owner[fid] == null, '焦土第 4 回合仍未归还');
  f.round = 11; E.storySettle(f);
  ok(!E.isStoryScorched(f, fid) && f.owner[fid] === 'blue', '焦土满 5 回合后归还给最后占领方');
}

// 13. 剧情体量规则：AP 按开局归属占比、重镇豁免、净失核心城稳局
{
  const s = game(['blue', 'red', 'green'], null, 'a');
  ok(E.storyApBonus(s, 'blue') === 2, '魏按 45% 体量获得 +2 AP');
  ok(E.storyApBonus(s, 'green') === 1, '吴按 39% 体量获得 +1 AP');
  ok(E.storyApBonus(s, 'red') === 0, '蜀按 16% 体量没有 AP 红利');
  ok(s.players.blue.ap === s.rules.ap + 2, '开局先手魏实际 AP 已加红利');
  const w = game(['blue', 'red', 'green'], null, 'a');
  const wKeys = Object.keys(sc.owners).filter((id) => {
    if (sc.owners[id] !== 'blue' || id === sc.capitals.blue) return false;
    const r = D.regions.find((x) => x.id === id);
    return !!(r.provCap || r.hub || r.res);
  });
  for (const id of wKeys.slice(0, 2)) { w.owner[id] = 'red'; w.supplied[id] = true; }
  w.epoch.blue = 70;
  E.storySettle(w);
  ok(w.epoch.blue === 72, '魏 31 座重镇豁免 2 座，失 2 座仍不压制且稳局 +2');
  const r = game(['blue', 'red', 'green'], null, 'a');
  const rKeys = Object.keys(sc.owners).filter((id) => {
    if (sc.owners[id] !== 'red' || id === sc.capitals.red) return false;
    const rr = D.regions.find((x) => x.id === id);
    return !!(rr.provCap || rr.hub || rr.res);
  });
  for (const id of rKeys.slice(0, 2)) { r.owner[id] = 'blue'; r.supplied[id] = true; }
  r.epoch.red = 70;
  E.storySettle(r);
  ok(r.epoch.red === 68, '蜀 7 座重镇无豁免，失 2 座压制 2 且不能稳局');
  const n = game(['blue', 'red', 'green'], null, 'a');
  n.epoch.red = 70; n.storyRoundChanges = { round: n.round, lost: { red: 1 }, gained: { red: 1 } };
  E.storySettle(n);
  ok(n.epoch.red === 72, '同回合失一城又收一城，净失 0 可稳局');
  const n2 = game(['blue', 'red', 'green'], null, 'a');
  n2.epoch.red = 70; n2.storyRoundChanges = { round: n2.round, lost: { red: 1 }, gained: {} };
  E.storySettle(n2);
  ok(n2.epoch.red === 70, '净失原属/核心城时不能稳局');
}

// 6. 剧情和亲破约：不是扣金，而是 −5 世祚
{
  const s = game(['blue', 'red', 'green'], null, 'a');
  s.current = 'blue'; s.players.blue.ap = 5; s.players.blue.gold = 50;
  ok(E.perform(s, 'blue', { type: 'marriage', to: 'red', res: 'energy' }).ok, '剧情可发起和亲');
  ok(E.respondDiplo(s, 'red', true).accepted, '剧情可接受和亲');
  const before = s.epoch.blue;
  ok(E.perform(s, 'blue', { type: 'breakMarriage' }).ok, '剧情可破约');
  ok(s.epoch.blue === before - 5, '剧情破约 −5 世祚');
}

console.log('Story 262 unit tests passed: ' + passed);





