import assert from 'node:assert/strict';
import fs from 'node:fs';
import E from '../js/engine.js';

const window = {};
for (const file of ['game-data.js', 'story-data.js']) {
  new Function('window', fs.readFileSync(new URL('../data/' + file, import.meta.url), 'utf8'))(window);
}
const d = window.GAME_DATA;
const scenario = window.STORY_DATA.scenarios.find((s) => s.id === '1920/7');
assert.ok(scenario, '1920/7 剧本存在');
assert.equal(scenario.factions.length, 36, '36 方');
assert.equal(scenario.turnOrder.length, 36, '36 个回合顺序');
assert.equal(new Set(scenario.factions.map((f) => f.color)).size, 36, '36 个颜色');
const sc = E.resolveStoryScenario(d, scenario);
assert.equal(sc.colors.length, 36, '解析后 36 色');
assert.equal(sc.factions.length, 36, '解析后 36 方');
assert.deepEqual(sc.missing, [], '无缺失地区');
assert.deepEqual(sc.conflicts, [], '无重叠地区');
assert.equal(Object.keys(sc.capitals).length, 36, '36 个首都');
assert.equal(Object.keys(sc.owners).length, 367, '367 个归属地区');
assert.equal(sc.supplyLinks.length, 4, '4 条特殊补给线');
assert.equal(sc.colors[0], 'red', '直系先手');
assert.equal(sc.colors[35], 'rust', '第 36 色为铁锈');

const graph = E.buildGraph(d, { sea: true, sar: true });
const rules = E.makeRules('v31');
rules.story = true; rules.rounds = 9999;
const s = E.newStoryGame(graph, { rules, players: sc.colors, first: 'red', story: { ...sc } });
assert.equal(s.order.length, 36, '对局 36 方');
assert.equal(Object.keys(s.players).length, 36, '36 个玩家状态');
assert.equal(s.current, 'red', '直系先手');
for (const p of s.order) {
  const own = graph.ids.filter((id) => s.owner[id] === p);
  assert.ok(own.every((id) => s.supplied[id]), '全境补给: ' + p);
  assert.ok(E.PNAME[p], '颜色有中文名: ' + p);
}
assert.ok(E.PNAME.coral === '珊瑚方' && E.PNAME.rust === '铁锈方' && E.PNAME.violet === '紫罗兰方', '新颜色名称');
console.log('Story 1920/7 (36 colors, 36 factions) unit tests passed');
