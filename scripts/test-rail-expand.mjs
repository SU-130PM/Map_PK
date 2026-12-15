/** V2.9 铁路扩张测试：node scripts/test-rail-expand.mjs */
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
const g = E.buildGraph(D, { sea: true });
const by = Object.fromEntries(D.regions.map((r) => [r.short, r]));
const s = E.newGame(g, { rules: E.makeRules('v29'), players: ['red', 'blue'], first: 'red' });
s.phase = 'playing'; s.current = 'red';
const bj = by['北京'].id, lf = by['廊坊'].id;
s.players.red.capital = bj; s.players.red.ap = 5; s.players.red.gold = 50;
s.owner[bj] = 'red'; s.supplied[bj] = true; s.fac[bj].tr = 1;
s.owner[by['广州'].id] = 'blue'; s.supplied[by['广州'].id] = true;

const a = { type: 'expand', id: lf };
const base = E.costOf(s, 'red', a);
assert.equal(base.railExpand, 2, '沿铁路扩张应有至少 -2');
assert.equal(E.railExpandSource(s, 'red', lf), bj, '应识别北京为出发站点');

// 没有铁路站点资格时不应触发
s.fac[bj].tr = 0;
assert.equal(E.railExpandSource(s, 'red', lf), null, '北京无站点时不应触发');
assert.equal(E.costOf(s, 'red', a).railExpand, 0, '无站点不应有铁路扩张折扣');
s.fac[bj].tr = 1;

// 出发地孤立时不应触发
s.supplied[bj] = false;
assert.equal(E.railExpandSource(s, 'red', lf), null, '孤立出发地不应触发');
assert.equal(E.costOf(s, 'red', a).railExpand, 0, '孤立不应有折扣');
s.supplied[bj] = true;

// 铁路区段损坏时不触发
E.damageRailAt(s, bj);
assert.equal(E.railExpandSource(s, 'red', lf), null, '损坏区段不应触发');
assert.equal(E.costOf(s, 'red', a).railExpand, 0, '损坏区段不应有折扣');

// 铁路网长度提高到 6+ 段后，优惠应从 2 提升到 3；上限 4
{
  const s2 = E.newGame(g, { rules: E.makeRules('v29m'), players: ['red', 'blue'], first: 'red' });
  s2.phase = 'playing'; s2.current = 'red';
  const chain = ['北京', '保定', '石家庄', '邢台', '邯郸', '安阳', '新乡', '郑州'];
  for (const n of chain) { const id = by[n].id; s2.owner[id] = 'red'; s2.supplied[id] = true; }
  s2.players.red.capital = bj;
  s2.fac[by['郑州'].id].tr = 1;
  const target = by['许昌'].id;
  const c = E.costOf(s2, 'red', { type: 'expand', id: target });
  assert.ok(c.railExpand >= 3, '连续铁路网增长后折扣应提高');
  assert.ok(c.railExpand <= 4, '铁路折扣不应超过 -4');
  assert.equal(E.makeRules('v29m').expandScale, 12, '当前扩张增长分母应为 12');
}

// V2.8 综合版已包含铁路扩张；旧版本不启用
const merged = E.newGame(g, { rules: E.makeRules('v28'), players: ['red', 'blue'], first: 'red' });
merged.phase = 'playing'; merged.current = 'red';
merged.players.red.capital = bj; merged.owner[bj] = 'red'; merged.supplied[bj] = true; merged.fac[bj].tr = 1;
assert.equal(E.costOf(merged, 'red', a).railExpand, 2, 'V2.8 综合版应启用铁路扩张');
const old = E.newGame(g, { rules: E.makeRules('v27'), players: ['red', 'blue'], first: 'red' });
old.phase = 'playing'; old.current = 'red';
old.players.red.capital = bj; old.owner[bj] = 'red'; old.supplied[bj] = true; old.fac[bj].tr = 1;
assert.equal(E.costOf(old, 'red', a).railExpand, 0, 'V2.7 不应启用铁路扩张');

console.log('V2.9 rail expansion tests passed');
