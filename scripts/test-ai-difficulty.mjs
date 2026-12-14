/** AI 难度冒烟测试：node scripts/test-ai-difficulty.mjs */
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
const s = E.newGame(g, { rules: E.makeRules('v28'), players: ['red', 'blue'], first: 'red' });
s.phase = 'playing'; s.current = 'red';
s.players.red.capital = by['北京'].id; s.players.blue.capital = by['广州'].id;
s.owner[by['北京'].id] = 'red'; s.supplied[by['北京'].id] = true;
s.owner[by['广州'].id] = 'blue'; s.supplied[by['广州'].id] = true;
for (const n of ['天津', '保定', '石家庄']) { const r = by[n]; s.owner[r.id] = 'red'; s.supplied[r.id] = true; }
s.players.red.ap = 3; s.players.red.gold = 30;
const t = Date.now();
const a = AI.chooseAction(s, 'red', undefined, 'medium', false);
const ms = Date.now() - t;
assert.ok(a && a.type !== 'end', '中等难度应返回一个行动');
assert.equal(E.check(s, 'red', a), null, '中等难度返回的行动应合法');
assert.ok(ms < 5000, '中等难度单次行动搜索应在 5 秒内');
console.log(`AI difficulty smoke passed: ${a.type} (${ms} ms)`);
