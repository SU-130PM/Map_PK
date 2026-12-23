import assert from 'node:assert/strict';
import fs from 'node:fs';
import E from '../js/engine.js';

const window = {};
for (const file of ['game-data.js', 'story-data.js']) {
  new Function('window', fs.readFileSync(new URL('../data/' + file, import.meta.url), 'utf8'))(window);
}
const d = window.GAME_DATA;
const graph = E.buildGraph(d, { sea: true, sar: true });
const byName = Object.fromEntries(d.regions.map(r => [r.short, r.id]));
const rules = { ...E.makeRules('v31'), story: true };
const snapshots = [
  ['639/12', 13, { 哈密: '唐', 吐鲁番: '麴氏高昌', 巴州: '焉耆', 阿克苏: '龟兹', 喀什: '疏勒', 和田: '于阗', 塔城: '西突厥北庭', 伊犁: '西突厥南庭', 阿里: '象雄', 海南州: '吐谷浑', 辽阳: '高句丽' }],
  ['669', 2, { 哈密: '唐', 吐鲁番: '唐', 阿克苏: '唐', 和田: '唐', 辽阳: '唐', 西宁: '唐', 阿里: '吐蕃', 海南州: '吐蕃' }]
];
for (const [id, count, cities] of snapshots) {
  const raw = window.STORY_DATA.scenarios.find(s => s.id === id);
  const sc = E.resolveStoryScenario(d, raw);
  assert.deepEqual(sc.missing, []);
  assert.deepEqual(sc.conflicts, []);
  assert.equal(sc.factions.length, count);
  const tang = sc.owners[byName['西安']];
  for (const city of ['金门', '连江', '楚雄', '玉溪', '红河', '文山']) {
    assert.equal(sc.owners[byName[city]], tang, id + ' ' + city);
  }
  assert.equal(sc.owners[byName['大理']], id === '669' ? tang : undefined);
  for (const [city, name] of Object.entries(cities)) {
    assert.equal(sc.owners[byName[city]], sc.factions.find(f => f.name === name).color, id + ' ' + city);
  }
  for (const p of sc.colors) {
    const owned = graph.ids.filter(city => sc.owners[city] === p);
    const players = [p, ...sc.colors.filter(other => other !== p)];
    for (const capital of sc.noCapitalFactions.includes(p) ? owned : [sc.capitals[p]]) {
      const s = E.newStoryGame(graph, { rules, players, first: p, story: sc });
      if (sc.noCapitalFactions.includes(p)) {
        assert.equal(s.mustChoose, p);
        assert.ok(E.chooseCapital(s, p, capital).ok);
      }
      assert.equal(s.players[p].capital, capital);
      assert.ok(owned.every(city => s.supplied[city]), id + ' ' + p);
    }
  }
  console.log('Story ' + id + ' passed');
}
