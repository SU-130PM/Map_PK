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
const checks = [
  ['-206', 21, 249, 0, 6, false],
  ['200/3', 15, 284, 0, 0, false],
  ['619/4', 20, 266, 0, 2, false],
  ['756', 7, 364, 1, 0, false],
  ['1363', 11, 366, 0, 3, false],
  ['1644/9', 11, 367, 0, 4, false],
  ['1948/9', 12, 386, 2, 4, true],
  ['1949/4', 10, 386, 2, 4, true],
  ['1940/8', 13, 386, 2, 4, true],
];
for (const [id, factions, owners, blocs, vassals, noMarriage] of checks) {
  const raw = window.STORY_DATA.scenarios.find((s) => s.id === id);
  assert.ok(raw, id + ' 剧本存在');
  assert.equal(raw.title, id, id + ' 标题为纯数字');
  const sc = E.resolveStoryScenario(d, raw);
  assert.equal(sc.factions.length, factions, id + ' 方数');
  assert.equal(sc.colors.length, factions, id + ' 颜色数');
  assert.equal(Object.keys(sc.owners).length, owners, id + ' 归属地区数');
  assert.deepEqual(sc.missing, [], id + ' 无缺失地区');
  assert.deepEqual(sc.conflicts, [], id + ' 无重叠地区');
  assert.equal(sc.blocs.length, blocs, id + ' 初始联盟数');
  assert.equal(sc.vassals.length, vassals, id + ' 初始宗藩数');
  assert.equal(sc.noMarriage, noMarriage, id + ' 和亲开关');
  const s = E.newStoryGame(graph, { rules, players: sc.colors, first: sc.colors[0], story: { ...sc } });
  assert.equal(s.order.length, factions, id + ' 对局方数');
  assert.equal(s.blocs.length, blocs, id + ' 对局联盟');
  assert.equal(Object.keys(s.vassalOf).length, vassals, id + ' 对局宗藩');
  for (const p of s.order) {
    const own = graph.ids.filter((city) => s.owner[city] === p);
    assert.ok(own.every((city) => s.supplied[city]), id + ' 全境补给: ' + p);
  }
}
console.log('Additional historical scenarios (-206/200/619/4/756/1363/1644/9/1940/8/1948/9/1949/4) tests passed');
