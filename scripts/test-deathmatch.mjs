/** 死斗模式规则测试：node scripts/test-deathmatch.mjs */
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
const by = Object.fromEntries(D.regions.map((r) => [r.short, r]));
const g = E.buildGraph(D, { sea: true });

// 1. 首都必须在不同省份
{
  const s = E.newGame(g, { rules: E.makeRules('v31'), players: ['red', 'blue'], first: 'red' });
  s.phase = 'pick'; s.current = 'red';
  s.rules.deathmatch = true; s.rules.capitalMinDistance = 1;
  assert.ok(E.pickCapital(s, 'red', by['保定'].id).ok);
  s.current = 'blue';
  assert.ok(E.capitalCheck(s, 'blue', by['廊坊'].id), '同省首都应被拒绝');
  assert.equal(E.capitalCheck(s, 'blue', by['北京'].id), null, '不同省首都应可选');
}

// 2. 攻陷首都立即结束
{
  const s = E.newGame(g, { rules: E.makeRules('v31'), players: ['red', 'blue'], first: 'red' });
  s.phase = 'playing'; s.current = 'red'; s.round = 1;
  s.players.red.ap = 10; s.players.red.gold = 50;
  s.players.red.capital = by['北京'].id; s.players.blue.capital = by['廊坊'].id;
  s.owner[by['北京'].id] = 'red'; s.owner[by['廊坊'].id] = 'blue';
  s.supplied[by['北京'].id] = true; s.supplied[by['廊坊'].id] = true;
  s.rules.deathmatch = true; s.rules.cityAtkBase = 99;
  const r = E.perform(s, 'red', { type: 'attack', id: by['廊坊'].id });
  assert.ok(r.ok, '进攻应合法');
  assert.equal(s.phase, 'over', '攻陷首都后应立即结束');
  assert.equal(s.winner, 'red');
}

// 3. 死亡模式下 AI 优先攻击可攻克首都
{
  const s = E.newGame(g, { rules: E.makeRules('v31'), players: ['red', 'blue'], first: 'red' });
  s.phase = 'playing'; s.current = 'red'; s.round = 1;
  s.players.red.ap = 3; s.players.red.gold = 30;
  s.players.red.capital = by['北京'].id; s.players.blue.capital = by['廊坊'].id;
  s.owner[by['北京'].id] = 'red'; s.owner[by['廊坊'].id] = 'blue';
  s.supplied[by['北京'].id] = true; s.supplied[by['廊坊'].id] = true;
  s.rules.deathmatch = true; s.rules.cityAtkBase = 99;
  const a = AI.chooseAction(s, 'red', undefined, 'low', false);
  assert.equal(a.type, 'attack');
  assert.equal(a.id, by['廊坊'].id);
}

console.log('deathmatch unit tests passed');
