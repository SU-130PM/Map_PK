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
function game(players = ['blue', 'red', 'green'], side = null) {
  const rules = E.makeRules('v29m');
  rules.story = true; rules.rounds = 9999;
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
  ok(Object.values(s.epoch).every((x) => x === 100), '开局世祚 100');
  for (const p of s.order) {
    const owned = g.ids.filter((id) => s.owner[id] === p);
    ok(owned.length && owned.every((id) => s.supplied[id]), `${p} 初始领土全部补给正常`);
    ok(s.players[p].capital === sc.capitals[p], `${p} 定都正确`);
  }
  ok(sc.conflicts.length === 0, '现代地级市归属无重复冲突');
  ok(sc.missing.length === 0, '剧本地区名全部可解析');
  const s2 = game(['blue', 'red', 'green'], 'red');
  ok(s2.current === 'red' && s2.order.join() === 'red,blue,green', '玩家选择一方时该方先手');
  const sAI = game(['blue', 'red', 'green']);
  ok(sAI.current === 'blue', 'AI 对决默认剧本首位先手');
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
  s.current = 'blue'; s.players.blue.ap = 20; s.players.blue.gold = 100;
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

console.log('Story 262 unit tests passed: ' + passed);





