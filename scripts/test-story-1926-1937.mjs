import assert from 'node:assert/strict';
import fs from 'node:fs';
import E from '../js/engine.js';

const window = {};
for (const file of ['game-data.js', 'story-data.js']) {
  new Function('window', fs.readFileSync(new URL('../data/' + file, import.meta.url), 'utf8'))(window);
}
const d = window.GAME_DATA;
const graph = E.buildGraph(d, { sea: true, sar: true });
const rules = E.makeRules('v31');
rules.story = true; rules.rounds = 9999;
const expectations = [
  ['1926/7', 23, 364, 3, [3, 2, 2]],
  ['1937/7', 16, 385, 2, [4, 8]],
];
for (const [id, factions, owners, blocs, sizes] of expectations) {
  const raw = window.STORY_DATA.scenarios.find((s) => s.id === id);
  assert.ok(raw, id + ' 剧本存在');
  assert.equal(raw.title, id, id + ' 标题为纯数字');
  const sc = E.resolveStoryScenario(d, raw);
  assert.equal(sc.factions.length, factions, id + ' 方数');
  assert.equal(sc.colors.length, factions, id + ' 颜色数');
  assert.deepEqual(sc.missing, [], id + ' 无缺失地区');
  assert.deepEqual(sc.conflicts, [], id + ' 无重叠地区');
  assert.equal(Object.keys(sc.owners).length, owners, id + ' 归属地区数');
  assert.equal(Object.keys(sc.capitals).length, factions, id + ' 首都数');
  assert.equal(sc.blocs.length, blocs, id + ' 初始联盟数');
  assert.deepEqual(sc.blocs.map((b) => b.members.length), sizes, id + ' 联盟人数');
  assert.ok(sc.blocs.every((b) => b.locked), id + ' 初始联盟锁定');
  const s = E.newStoryGame(graph, { rules, players: sc.colors, first: sc.colors[0], story: { ...sc, blocs: sc.blocs } });
  assert.equal(s.order.length, factions, id + ' 对局方数');
  assert.equal(s.blocs.length, blocs, id + ' 对局初始联盟');
  for (const p of s.order) {
    const own = graph.ids.filter((city) => s.owner[city] === p);
    assert.ok(own.every((city) => s.supplied[city]), id + ' 全境补给: ' + p);
  }
}
console.log('Story 1926/7 and 1937/7 unit tests passed');
