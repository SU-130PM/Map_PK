/** 长期断供中立测试：node scripts/test-isolation-collapse.mjs */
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
const by = Object.fromEntries(D.regions.map((r) => [r.short, r]));
const g = E.buildGraph(D, { sea: true });
let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; };

function setup() {
  const s = E.newGame(g, { rules: E.makeRules('v29m'), players: ['red', 'blue'], first: 'red' });
  s.phase = 'playing'; s.current = 'red'; s.round = 1;
  s.players.red.capital = by['北京'].id;
  s.players.blue.capital = by['上海'].id;
  s.owner[by['北京'].id] = 'red'; s.owner[by['上海'].id] = 'blue';
  s.owner[by['广州'].id] = 'red'; // 远离北京的孤立城
  s.level[by['广州'].id] = 1;
  s.fac[by['广州'].id].com = 1; s.fac[by['广州'].id].tr = 1; s.fac[by['广州'].id].ind = 2;
  s.claimed[by['广州'].id] = true;
  E.recomputeSupply(s);
  return s;
}

{
  const s = setup(); const id = by['广州'].id;
  ok(E.isolationRounds(s, id) === 1, '断供当回合应记为第 1 回合');
  ok(E.defensePower(s, id, 1).isolatedPenalty === 1 && E.defensePower(s, id, 1).persistentPenalty === 0, '第 1 回合防御 -1');
  s.round = 2; E.recomputeSupply(s);
  ok(E.isolationRounds(s, id) === 2 && E.defensePower(s, id, 1).persistentPenalty === 1, '第 2 回合进入持续孤立 -2');
  s.round = 5; E.recomputeSupply(s);
  const d5 = E.defensePower(s, id, 1);
  ok(d5.latePenalty === 1, '第 5 回合进入长期孤立');
  ok(d5.isolatedPenalty + d5.persistentPenalty + d5.latePenalty === 3, '最高孤立惩罚合计 -3');
  s.round = 9; E.recomputeSupply(s);
  ok(E.isolationRounds(s, id) === 9 && s.owner[id] === 'red', '第 9 回合仍归原主');
  s.round = 10; E.recomputeSupply(s);
  s.players.red.gold = 10; s.players.blue.gold = 10;
  E.settle(s);
  ok(s.owner[id] === null, '第 10 回合结算后应变为中立');
  ok(s.level[id] === 0 && !s.fac[id].com && !s.fac[id].tr && !s.fac[id].ind, '中立时工事/设施/工业应清空');
  ok(s.claimed[id] === true, '已占领记录不应因中立而重置');
  console.log('Isolation collapse unit tests passed: ' + passed);
}
