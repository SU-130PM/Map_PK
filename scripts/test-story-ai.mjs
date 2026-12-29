import fs from 'node:fs';
import assert from 'node:assert/strict';
import E from '../js/engine.js';
import AI from '../js/ai.js';

const window = {};
for (const file of ['game-data.js', 'story-data.js']) {
  new Function('window', fs.readFileSync(new URL('../data/' + file, import.meta.url), 'utf8'))(window);
}
const data = window.GAME_DATA;
const graph = E.buildGraph(data, {sea:true, sar:true});

const scenarios = window.STORY_DATA.scenarios.filter(r => r.campaign);
function game(id,p,variant='v1') {
  const story = E.resolveStoryScenario(data,scenarios.find(r => r.id === id));
  assert.deepEqual(story.missing,[]);
  const rules = {...E.makeRules('v31'),story:true,storyVariant:variant};
  const s = E.newStoryGame(graph,{rules,story,players:story.colors,first:p || story.colors[0]});
  if (s.mustChoose) assert.ok(E.chooseCapital(s,s.current,AI.relocateCapital(s,s.current)).ok);
  return s;
}
// 同一局面只改变难度，确认外交选择和目标评分都受影响。
{
  const s=game('1948/9','red');
  s.players.red.gold=10;
  s.players.pink.gold=4;
  s.epoch.pink=20;
  const help={type:'aid',to:'pink'};
  assert.equal(AI.diploTarget(s,'red','low'),null);
  assert.deepEqual(AI.diploTarget(s,'red','medium'),help);
  s.players.red.gold=8;
  assert.equal(AI.diploTarget(s,'red','medium'),null);
  assert.deepEqual(AI.diploTarget(s,'red','high'),help);
  s.epoch.red=15;
  assert.notDeepEqual(AI.diploTarget(s,'red','high'),help);
}
{
  const s=game('1940/8','blue');
  const jp = s.politics.groups.find(g => g.leader === 'red');
  for (const p of jp.members) s.epoch[p]=20;
  const medium=AI.diploTarget(s,'blue','medium');
  const high=AI.diploTarget(s,'blue','high');
  assert.equal(medium.to,'pink');
  assert.equal(high.type,'envoy');
  assert.notEqual(high.to,'pink');
  assert.equal(E.check(s,'blue',high),null);
  assert.notEqual(AI.blocCallTarget(s,'blue','medium').id,AI.blocCallTarget(s,'blue','high').id);
}
{
  const s=game('1948/9','red');
  s.rules.storyRoundLimit=s.rules.rounds=30;
  const rating = difficulty => AI.candidates(s,'red',{difficulty}).find(x=>x.a.type==='attack' && x.a.id==='210100').v;
  const early=rating('high');
  s.round=30;
  assert.ok(rating('high')>early);
  assert.ok(rating('medium')>rating('low'));
  const before=JSON.stringify(s.politics);
  for(const difficulty of ['medium','high']) {
    const action=AI.chooseAction(s,'red',{budgetMs:150},difficulty,false);
    assert.ok(action && (action.type==='end'|| !E.check(s,'red',action)));
  }
  assert.equal(JSON.stringify(s.politics),before);
}
{
  const s=game('1948/9','red');
  for (const p of ['pink','orange']) {
    s.players[p].gold=3;
    s.players[p].prep=3;
  }
  assert.equal(AI.blocCallTarget(s,'red','low').mode,'attack');
  for (const difficulty of ['medium','high']) {
    const a=AI.blocCallTarget(s,'red',difficulty);
    assert.equal(a.mode,'gold');
    assert.equal(E.check(s,'red',a),null);
  }
}
console.log('Campaign AI difficulty passed');
