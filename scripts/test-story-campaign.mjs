import assert from 'node:assert/strict';
import fs from 'node:fs';
import E from '../js/engine.js';
import AI from '../js/ai.js';

const window = {};
for (const file of ['game-data.js', 'story-data.js']) {
  new Function('window', fs.readFileSync(new URL('../data/' + file, import.meta.url), 'utf8'))(window);
}
const data = window.GAME_DATA;
const graph = E.buildGraph(data, { sea: true, sar: true });
const id = Object.fromEntries(data.regions.map(r => [r.short, r.id]));
const scenarios = window.STORY_DATA.scenarios.filter(r => r.campaign);
function game(name, first, variant = 'v1') {
  const story = E.resolveStoryScenario(data, scenarios.find(r => r.id === name));
  assert.deepEqual(story.missing, []);
  assert.deepEqual(story.conflicts, []);
  const rules = { ...E.makeRules('v31'), story: true, storyVariant: variant };
  return E.newStoryGame(graph, { rules, story, players: story.colors, first: first || story.colors[0] });
}
function advance(s, round) {
  while (s.round < round) {
    const p = s.current;
    if (s.mustChoose) assert.ok(E.chooseCapital(s, p, AI.relocateCapital(s, p)).ok);
    if (s.pendingEvent) assert.ok(E.resolveStoryEvent(s,s.current,AI.eventChoice(s,"medium")).ok);
    assert.ok(E.endPhase(s, p).ok);
  }
}
for (const variant of ['a', 'v1']) {
  const siege = game('1926/7', 'gold', variant);
  assert.ok(siege.supplied[id.西安] && siege.level[id.西安] >= 1);
  advance(siege, 4);
  assert.equal(siege.supplied[id.西安], false);
  assert.equal(E.isolationRounds(siege, id.西安), 1);
  const relieved = E.clone(siege);
  for (const name of ['咸阳','铜川']) relieved.owner[id[name]] = 'gold';
  E.recomputeSupply(relieved);
  assert.ok(relieved.supplied[id.西安]);
  assert.ok(!siege.supplied[id.西安]);
  const captured = E.clone(game('1926/7'));
  captured.owner[id.西安] = 'purple';
  E.recomputeSupply(captured);
  captured.owner[id.西安] = 'gold';
  E.recomputeSupply(captured);
  assert.equal(captured.supplied[id.西安], false);
  const civil = game('1948/9', 'red', variant);
  assert.equal(civil.owner[id.长春], 'brown');
  assert.equal(civil.owner[id.济南], 'blue');
  assert.equal(civil.players.brown.capital, id.沈阳);
  assert.ok(E.isAllied(civil, 'brown', 'blue'));
  assert.ok(E.cityIncome(civil, 'blue').income <= 12);
  advance(civil, 3);
  for (const name of ['长春','济南']) assert.ok(!civil.supplied[id[name]]);
  advance(civil, 5);
  assert.ok(!civil.supplied[id.太原]);
  advance(civil, 6);
  assert.equal(civil.goalResults.brown, '达成');
  assert.equal(E.preview(civil, 'red', id.长春).campaignAtk, 0);
  civil.owner[id.晋中] = 'lime';
  E.recomputeSupply(civil);
  assert.ok(civil.supplied[id.太原]);
}
const crossing = game('1949/4', 'cyan');
assert.equal(crossing.players.blue.capital, id.南京);
for (const name of ['安阳','新乡','榆林','大同']) assert.equal(crossing.owner[id[name]], 'blue');
assert.ok(!E.breakAlliance(crossing, 'cyan').ok);
advance(crossing, 5);
assert.ok(E.perform(crossing, 'cyan', {type:'breakAlliance'}).ok);
assert.ok(!E.isAllied(crossing, 'cyan', 'blue'));
const early = game('200/3');
assert.ok(E.cityIncome(early, 'teal').adjustment < 0);
assert.ok(E.cityIncome(early, 'gold').adjustment > 0);
assert.ok(E.opinion(early, 'blue', 'gold') <= -60);
assert.equal(game('619/4').players.maroon.capital, id.山南);
assert.equal(game('1363').players.maroon.capital, id.山南);
const allies = game('1937/7', 'coral');
assert.ok(E.legalTargets(allies, 'coral', 'attack').length);
const raid = game('1940/8', 'pink');
const target = id.临沂;
assert.equal(E.resistanceAt(raid, target), 'pink');
assert.equal(E.campaignRate(raid, target), 0);
assert.equal(E.preview(raid, 'pink', target).campaignAtk, 1);
assert.ok(!E.hasSuppliedNeighbor(raid, target, 'pink'));
raid.players.pink.prep = 3;
assert.ok(E.perform(raid, 'pink', {type:'attack', id:target}).ok);
assert.equal(raid.owner[target], 'pink');
assert.ok(raid.supplied[target]);
assert.equal(E.resistanceAt(raid, target), null);
advance(raid, 3);
assert.ok(!raid.supplied[target]);
console.log('Campaign rules passed');

if (process.argv.includes('--play')) {
  for (const raw of scenarios) {
    const s = game(raw.id);
    let actions = 0;
    while (s.phase === 'playing' && s.round <= 2) {
      const p = s.current;
      if (s.mustChoose) assert.ok(E.chooseCapital(s, p, AI.relocateCapital(s, p)).ok);
      for (let i = 0; i < 20; i++) {
        let a = AI.diploTarget(s,p);
        if (!a) {
          const to = AI.allianceTarget(s,p);
          a = to ? { type:'alliance', to } : AI.chooseLow(s, p, { noise: 0 });
        }
        if (a.type === 'end') break;
        const result = E.perform(s, p, a);
        assert.ok(result.ok, raw.id + ' ' + result.msg);
        if (s.diploOffer) {
          const {to} = s.diploOffer;
          assert.ok(E.respondDiplo(s,to,AI.acceptDiplo(s,to)).ok);
        }
        if (s.allianceOffer) {
          const {by,to} = s.allianceOffer;
          assert.ok(E.respondAlliance(s,to,AI.acceptAlliance(s,to,by)).ok);
        }
        actions++;
        if (result.autoEnd || s.phase !== 'playing' || s.current !== p) break;
      }
      if (s.phase === 'playing' && s.current === p) assert.ok(E.endPhase(s, p).ok);
    }
    console.log(raw.id, actions, 'AI actions');
  }
}
