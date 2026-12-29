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
const ids = Object.fromEntries(data.regions.map(r => [r.short,r.id]));
const scenarios = window.STORY_DATA.scenarios.filter(r => r.campaign);
function game(id,p,variant='v1') {
  const story = E.resolveStoryScenario(data,scenarios.find(r => r.id === id));
  assert.deepEqual(story.missing,[]);
  const rules = {...E.makeRules('v31'),story:true,storyVariant:variant};
  const s = E.newStoryGame(graph,{rules,story,players:story.colors,first:p || story.colors[0]});
  if (s.mustChoose) assert.ok(E.chooseCapital(s,s.current,AI.relocateCapital(s,s.current)).ok);
  return s;
}
function surrender(s,p) {
  s.current=p;
  assert.ok(E.requestSurrender(s,p).ok);
  for (const o of s.order.filter(x=>x!==p)) assert.ok(E.voteSurrender(s,o,true).ok);
}
for (const id of ['1948/9','1949/4']) {
  const s=game(id);
  const group=E.victoryGroup(s,'red');
  assert.ok(group);
  const copy=E.clone(s);
  copy.politics.merit.red.points++;
  assert.equal(s.politics.merit.red.points,0);
  assert.equal(E.breakAlliance(s,'red').ok,false);
  for (const p of group.members.slice(0,-1)) surrender(s,p);
  assert.ok(E.findBloc(s,'blue'));
  const last=group.members.at(-1);
  s.last='blue';
  surrender(s,last);
  assert.equal(s.phase,'playing');
  assert.equal(E.findBloc(s,'blue'),null);
  const g=s.politics.groups.find(x=>x.leader==='blue');
  const o=g.rival || g.members[1];
  assert.equal(E.activePact(s,'blue',o).until,s.round+g.postwarTruce);
  if (g.rival) {
    assert.ok(E.opinion(s,'blue',o)<0);
    assert.equal(Object.keys(s.vassalOf).length,0);
  }
  s.round+=g.postwarTruce+1;
  assert.ok(!E.activePact(s,'blue',o));
  E.storySettle(s);
  assert.ok(!E.activePact(s,'blue',o));
}
for(const id of ['1920/7','1926/7','1948/9','1949/4']){
  const s=game(id);
  const g=s.politics.groups.find(b=>b.victoryMode==='shared');
  for(const p of s.order.slice()) if(!g.members.includes(p)) surrender(s,p);
  assert.equal(s.phase,'over');
  assert.deepEqual(s.winners,g.members);
  assert.equal(s.winningGroup,g.name);
}
for (const id of ['1937/7','1940/8']) {
  const s=game(id);
  assert.equal(E.victoryGroup(s,'red'),undefined);
  const jp=s.politics.groups.find(g=>g.leader==='red');
  assert.equal(jp.victoryMode,'dissolve');
  assert.equal(jp.enemy,'blue');
  assert.equal(jp.postwarTruce,1);
}
{
  const s=game('1948/9','red');
  s.players.pink.gold=0;
  assert.ok(E.perform(s,'red',{type:'aid',to:'pink'}).ok);
  assert.equal(s.politics.merit.red.aid,3);
  const copy=E.clone(s);
  surrender(copy,'red');
  for(const p of copy.order.slice()) if(!['pink','orange'].includes(p)) surrender(copy,p);
  assert.deepEqual(copy.recognized,[]);
  s.epoch.red=0;
  s.rules.storyVariant='v1';
  for (const id of graph.ids) if (s.owner[id]==='red') s.owner[id]=null;
  E.storySettle(s);
  assert.ok(!s.order.includes('red'));
  assert.equal(E.campaignStandings(s).find(r=>r.name).epoch,(s.epoch.pink+s.epoch.orange)/3);
  for(const p of s.order.slice()) if(!['pink','orange'].includes(p)) surrender(s,p);
  assert.deepEqual(s.recognized,['red']);
}
{
  const s=game('1949/4');
  s.round=s.rules.storyRoundLimit=30;
  E.settle(s);
  assert.equal(s.phase,'over');
  assert.equal(s.winner,E.campaignStandings(s)[0].p);
}
{
  const s=game('1948/9','red');
  const id='110000', enemy=s.owner[id];
  s.players[enemy].capital=id;
  s.siege[id]={by:'red',round:1,stacks:3};
  s.round=2;
  s.players.red.prep=3;
  E.findBloc(s,'red').call={target:id,fromRound:1,throughRound:2};
  assert.ok(E.perform(s,'red',{type:'attack',id}).battle.win);
  assert.equal(s.politics.merit.red.points,21);
  assert.equal(s.politics.merit[enemy].points,-13);
}
{
  const s=game('1949/4');
  const b=E.findBloc(s,'red');
  E.findBloc(s,'blue').members=E.findBloc(s,'blue').members.filter(p=>p!=='cyan');
  b.members.push('cyan');
  for (const p of s.order.slice()) if (!['red','orange','cyan'].includes(p)) surrender(s,p);
  assert.equal(s.phase,'playing');
  assert.ok(!E.isAllied(s,'red','cyan'));
  assert.ok(E.isAllied(s,'red','orange'));
  surrender(s,'cyan');
  assert.deepEqual(s.winners,['red','orange']);
}
assert.ok(!game('756').politics);
console.log('Campaign victory and postwar settlement passed');
