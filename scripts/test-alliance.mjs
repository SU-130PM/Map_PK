/** 结盟与背盟单元测试：node scripts/test-alliance.mjs */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
globalThis.window = {};
new Function('window', fs.readFileSync(path.join(ROOT, 'data', 'game-data.js'), 'utf8'))(globalThis.window);
const D = globalThis.window.GAME_DATA;
const E = require('../js/engine.js');
const AI = require('../js/ai.js');
const g = E.buildGraph(D, { sea: true, sar: true });
const by = Object.fromEntries(D.regions.map((r) => [r.short, r]));
let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; };

function game(players = ['red', 'blue', 'green']) {
  const s = E.newGame(g, { rules: E.makeRules('v29m'), players, first: 'red' });
  while (s.phase === 'pick') {
    const id = AI.pickCapital(s, s.current);
    const r = E.pickCapital(s, s.current, id);
    if (!r.ok) throw new Error(r.msg);
  }
  return s;
}

// 1. 发起消耗 2AP + 10 金，接受后建立同盟
{
  const s = game();
  s.players.red.ap = 3; s.players.red.gold = 30;
  const r = E.perform(s, 'red', { type: 'alliance', to: 'blue' });
  ok(r.ok && s.players.red.ap === 1 && s.players.red.gold === 20, '结盟请求消耗 2AP + 10 金');
  ok(s.allianceOffer && s.allianceOffer.by === 'red' && s.allianceOffer.to === 'blue', '应产生待回应的结盟请求');
  ok(E.check(s, 'red', { type: 'expand', id: by['北京'].id }) === '结盟请求等待回应', '等待回应期间应阻止行动');
  const a = E.respondAlliance(s, 'blue', true);
  ok(a.accepted && E.isAllied(s, 'red', 'blue') && !s.allianceOffer, '接受后双方结盟');
  ok(!E.requestAlliance(s, 'red', 'green').ok, '已有盟友时不能再次发起结盟');
}

// 2. 拒绝不结盟；背盟消耗 10 金
{
  const s = game();
  s.players.red.ap = 3; s.players.red.gold = 40;
  E.perform(s, 'red', { type: 'alliance', to: 'blue' });
  E.respondAlliance(s, 'blue', false);
  ok(!E.isAllied(s, 'red', 'blue'), '拒绝后不建立同盟');
  s.players.red.gold = 40; s.players.red.ap = 3;
  E.perform(s, 'red', { type: 'alliance', to: 'blue' });
  E.respondAlliance(s, 'blue', true);
  const before = s.players.red.gold;
  const br = E.perform(s, 'red', { type: 'breakAlliance' });
  ok(br.ok && !E.isAllied(s, 'red', 'blue'), '主动背盟解除同盟');
  ok(s.players.red.gold === before - 10, '背盟扣除 10 金');
}

// 3. 攻击盟友自动背盟；与攻击费用一起结算
{
  const s = game();
  s.players.red.ap = 10; s.players.red.gold = 100;
  s.alliances.red = 'blue'; s.alliances.blue = 'red';
  s.players.red.capital = by['北京'].id;
  s.owner[by['北京'].id] = 'red'; s.supplied[by['北京'].id] = true;
  s.owner[by['廊坊'].id] = 'blue'; s.supplied[by['廊坊'].id] = true;
  s.players.blue.capital = by['上海'].id;
  s.rules.cityAtkBase = 99; s.rules.attackOnce = false;
  const gold = s.players.red.gold;
  const r = E.perform(s, 'red', { type: 'attack', id: by['廊坊'].id });
  ok(r.ok && !E.isAllied(s, 'red', 'blue'), '攻击盟友会先自动背盟');
  ok(s.players.red.gold <= gold - 10, '自动背盟扣除 10 金');
}

// 4b. 第三方退出后只剩两方：现存同盟自动解除
{
  const s = game();
  s.alliances.red = 'blue'; s.alliances.blue = 'red';
  s.current = 'green';
  ok(E.requestSurrender(s, 'green').ok, '第三方可发起投降');
  E.voteSurrender(s, 'red', true);
  const out = E.voteSurrender(s, 'blue', true);
  ok(out.resolved && out.passed && s.order.join() === 'red,blue', '投降后只剩两方');
  ok(!E.isAllied(s, 'red', 'blue'), '只剩两方时现存同盟自动解除');
  ok(!E.requestAlliance(s, 'red', 'blue').ok, '只剩两方时不能重新结盟');
}

// 4. 双人局不能结盟；AI 不接受领先者的请求
{
  const s = E.newGame(g, { rules: E.makeRules('v29m'), players: ['red', 'blue'], first: 'red' });
  while (s.phase === 'pick') E.pickCapital(s, s.current, AI.pickCapital(s, s.current));
  s.players.red.ap = 3; s.players.red.gold = 40;
  ok(!E.requestAlliance(s, 'red', 'blue').ok, '双人局不能结盟');
  const s3 = game();
  s3.players.red.s3 = 50; // 红方明显领先
  ok(!AI.acceptAlliance(s3, 'blue', 'red'), 'AI 不接受领先者的结盟请求');
  s3.players.red.ap = 3; s3.players.red.gold = 30; s3.players.green.s3 = 100;
  const t = AI.allianceTarget(s3, 'red');
  ok(t && t !== 'green' && t !== 'red', '落后的 AI 会寻找非领先者结盟');
  ok(AI.allianceTarget(s3, 'green') === null, '领先的 AI 不会主动发起结盟');
}

console.log('Alliance unit tests passed: ' + passed);
