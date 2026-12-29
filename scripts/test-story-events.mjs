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
function advance(s,stop) {
  for(let i=0;i<220 && !stop(s);i++){
    if(s.mustChoose) assert.ok(E.chooseCapital(s,s.current,AI.relocateCapital(s,s.current)).ok);
    assert.ok(E.endPhase(s,s.current).ok);
  }
  assert.ok(stop(s));
}
for(const raw of scenarios.filter(x=>x.campaign.events)){
  const event=raw.campaign.events[0], p=event.for, s=game(raw.id,p);
  advance(s,x=>x.pendingEvent);
  assert.equal(s.pendingEvent.id,event.id);
  assert.equal(E.endPhase(s,p).ok,false);
  assert.equal(E.resolveStoryEvent(s,p,'0').ok,false);
  for(const level of ['low','medium','high']){
    const q=E.clone(s);
    assert.ok(E.resolveStoryEvent(q,p,AI.eventChoice(q,level)).ok);
    assert.ok(!q.pendingEvent && s.pendingEvent);
    assert.notEqual(q.campaign.offensive,s.campaign.offensive);
  }
  for(const i of [0,1]){
    const q=E.clone(s);
    assert.ok(E.resolveStoryEvent(q,p,i).ok);
    assert.equal(E.resolveStoryEvent(q,p,i).ok,false);
    if(raw.id==='383' && !i) assert.equal(q.campaign.offensive.red,8);
    if(raw.id==='1948/9' && !i) {
      assert.equal(q.campaign.austerity.blue,8);
      advance(q,x=>x.pendingEvent);
      assert.equal(q.pendingEvent.id,'currency_crisis');
      assert.ok(E.resolveStoryEvent(q,p,0).ok);
      assert.equal(q.campaign.austerity.blue,0);
    }
    if(raw.id==='1644/9' && !i) assert.ok(E.activePact(q,p,'red','peace'));
    if((raw.id==='383'||raw.id==='200/3')&&!i || raw.id==='1208'&&i) {
      advance(q,x=>x.storyHistory.length===2);
      assert.ok(['qin_loss','raid_loss','song_buffer'].includes(q.storyHistory[1].id));
    }
  }
  if(raw.id==='200/3'){
    s.players[p].gold=1;
    assert.equal(E.resolveStoryEvent(s,p,0).ok,false);
    assert.equal(s.players[p].gold,1);
    assert.equal(AI.eventChoice(s,'high'),1);
  }
}
console.log('Six historical decisions and follow-up events passed');
