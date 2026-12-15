/**
 * V2.8 规则单元测试：node scripts/test-v28.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
globalThis.window = {};
new Function('window', fs.readFileSync(path.join(ROOT, 'data/game-data.js'), 'utf8'))(globalThis.window);
const D = globalThis.window.GAME_DATA;
const E = require('../js/engine.js');
const AI = require('../js/ai.js');
const g = E.buildGraph(D, { sea: true });
const by = Object.fromEntries(D.regions.map((r) => [r.short, r]));
let passed = 0;
function ok(cond, msg) { assert.ok(cond, msg); passed++; }

function game(preset = 'v28') {
  const s = E.newGame(g, { rules: E.makeRules(preset), players: ['red', 'blue'], first: 'red' });
  s.phase = 'playing'; s.current = 'red'; s.round = 1;
  s.players.red.capital = '110000'; s.players.red.ap = 10; s.players.red.gold = 30;
  s.players.blue.capital = '440100';
  s.owner['110000'] = 'red'; s.supplied['110000'] = true;
  s.owner['440100'] = 'blue'; s.supplied['440100'] = true;
  return s;
}

// 1. 分层防御：基础 5，不再使用 +4 总上限
{
  const s = game();
  const d0 = E.defensePower(s, '110000', 0);
  ok(d0.total === 4 + d0.terrain, 'V2.8 基础防御应为 4 + 天然');
  ok(s.rules.cityDefenseLayers === true, 'V2.8 应启用分层防御');
  ok(s.rules.v28 !== true, '规则不应依赖伪字段');
}

// 2. 工事 -> 要塞升级，防御提高，且不能继续升级
{
  const s = game();
  const id = '110000';
  s.fac[id].com = 0; s.fac[id].tr = 0; s.level[id] = 0;
  const d0 = E.defensePower(s, id, 0).total;
  let r = E.perform(s, 'red', { type: 'fort', id });
  ok(r.ok, '工事应可建设');
  ok(s.level[id] === 1, '工事后等级为 1');
  s.builtRound[id] = 0;
  const d1 = E.defensePower(s, id, 1).total;
  ok(d1 >= d0 + 1, '工事应提高防御');
  r = E.perform(s, 'red', { type: 'fortress', id });
  ok(r.ok, '工事应可升级要塞');
  ok(s.level[id] === 2, '升级后等级为 2');
  s.builtRound[id] = 0;
  assert.ok(E.check(s, 'red', { type: 'fortress', id }), '要塞满级后不应继续升级');
  passed++;
}

// 3. 战备动员 0AP、4金、+1防御、每回合一次
{
  const s = game();
  const id = '110000';
  s.owner['130600'] = 'blue'; s.supplied['130600'] = true;
  s.players.red.ap = 0; s.players.red.gold = 10; s.players.red.attackedRound = s.round;
  const d0 = E.defensePower(s, id, s.level[id]).total;
  assert.equal(E.check(s, 'red', { type: 'mobilize', id }), null);
  const r = E.perform(s, 'red', { type: 'mobilize', id });
  ok(r.ok, '0AP 应可动员');
  ok(s.players.red.gold === 6, '动员应消耗4金');
  ok(s.players.red.ap === 0, '动员不应消耗AP');
  ok(E.defensePower(s, id, s.level[id]).total === d0 + 1, '动员应+1防御');
  ok(E.check(s, 'red', { type: 'mobilize', id }), '同回合不能重复动员');
}

// 4. 工业围攻抵抗：有工事、补给、I>=3
{
  const s = game();
  const id = '130600';
  s.owner[id] = 'blue'; s.supplied[id] = true;
  s.level[id] = 1; s.fac[id].ind = 0;
  s.siege[id] = { by: 'red', round: 0 };
  s.attackedRound[id] = 0;
  s.owner['110000'] = 'red'; s.supplied['110000'] = true;
  const ap = E.attackPower(s, 'red', id);
  ok(ap.siegeResisted === 1, 'I>=3 且有工事应抵抗1围攻');
  s.level[id] = 0;
  const ap2 = E.attackPower(s, 'red', id);
  ok(ap2.siegeResisted === 0, '无工事不抵抗围攻');
  s.level[id] = 1; s.supplied[id] = false;
  const ap3 = E.attackPower(s, 'red', id);
  ok(ap3.siegeResisted === 0, '孤立不抵抗围攻');
}

// 5. V2.6 不污染：无分层防御、无动员、无升级
{
  const s = game('v26');
  ok(s.rules.cityDefenseLayers === false, 'V2.6 不应启用分层防御');
  ok(s.rules.mobilize === false, 'V2.6 不应启用动员');
  s.level['110000'] = 1; s.fac['110000'].com = 0; s.fac['110000'].tr = 0;
  assert.ok(E.check(s, 'red', { type: 'fortress', id: '110000' }), 'V2.6 工事与要塞仍互斥');
  passed++;
}

// 6. V2.8 经济参数与成本
{
  const s = game();
  ok(s.rules.goldCap === 25, 'V2.8 金币上限25');
  ok(s.rules.cityIncomeCap === 12, 'V2.8 收入上限12');
  ok(E.costOf(s, 'red', { type: 'attack', id: '130600' }).gold === 4, 'V2.8 进攻应4金');
  ok(E.costOf(s, 'red', { type: 'fort', id: '110000' }).gold === 3, 'V2.8 工事4金，北京 I3 折扣后3金');
  ok(E.costOf(s, 'red', { type: 'mobilize', id: '110000' }).ap === 0, '动员0AP');
}

// 7. 容量已满仍可工业化
{
  const s = game();
  const id = '110000';
  s.fac[id].com = 1; s.fac[id].tr = 2; s.level[id] = 0;
  ok(E.capacityUsed(s, id) === 3, '测试城容量应已满');
  assert.equal(E.check(s, 'red', { type: 'industry', id }), null);
  passed++;
}

// 8. AI 在 0AP 时仍能选择合法的战备动员
{
  const s = game();
  s.owner['130600'] = 'blue'; s.supplied['130600'] = true;
  s.players.red.ap = 0; s.players.red.gold = 10; s.players.red.attackedRound = s.round;
  const a = AI.chooseAction(s, 'red', { noise: 0 });
  ok(a && a.type === 'mobilize', 'AI 0AP 应能选择战备动员');
}

// 9. 动员不会重复
{
  const s = game();
  s.owner['130600'] = 'blue'; s.supplied['130600'] = true;
  s.players.red.ap = 0; s.players.red.gold = 10; s.players.red.attackedRound = s.round;
  assert.ok(E.perform(s, 'red', { type: 'mobilize', id: '110000' }).ok);
  assert.ok(E.check(s, 'red', { type: 'mobilize', id: '110000' }));
  passed++;
}

// 10. V2.8 进攻 0AP、每回合一次；V2.6 不受影响
{
  const s = game();
  const id = '130600';
  s.owner[id] = 'blue'; s.supplied[id] = true;
  s.owner['110000'] = 'red'; s.supplied['110000'] = true;
  const c = E.costOf(s, 'red', { type: 'attack', id });
  ok(c.ap === 0, 'V2.8 进攻应 0AP');
  s.players.red.attackedRound = s.round;
  assert.ok(/进攻过一次/.test(E.check(s, 'red', { type: 'attack', id })), '同回合第二次进攻应被拒绝');
  const old = game('v26');
  old.owner[id] = 'blue'; old.supplied[id] = true;
  old.owner['110000'] = 'red'; old.supplied['110000'] = true;
  ok(E.costOf(old, 'red', { type: 'attack', id }).ap === 2, 'V2.6 进攻仍为 2AP');
}

// 11. V2.8 综合版包含补给与铁路扩张
{
  const r = E.makeRules('v28');
  ok(r.isolatedDefensePenalty === 1, 'V2.8 应包含孤立 -1');
  ok(r.isolationKeepsFort === true, 'V2.8 应保留孤立城市工事');
  ok(r.persistentIsolation === true, 'V2.8 应包含持续孤立');
  ok(r.supplySiege === true, 'V2.8 应包含孤立围攻 +1');
  ok(r.railExpand === true && r.railExpandDiscount === 2, 'V2.8 应包含铁路扩张 -2');
  ok(r.marketNetwork === true, 'V2.8 应包含只读市场接入');
}

console.log(`V2.8 unit tests passed: ${passed}`);

