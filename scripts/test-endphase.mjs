import assert from 'node:assert/strict';
import fs from 'node:fs';
import E from '../js/engine.js';

const window = {};
for (const file of ['game-data.js', 'story-data.js']) {
  new Function('window', fs.readFileSync(new URL('../data/' + file, import.meta.url), 'utf8'))(window);
}
const g = E.buildGraph(window.GAME_DATA, { sea: true, sar: true });
const s = E.newGame(g, { rules: E.makeRules('v31'), players: ['red', 'blue', 'green'] });
s.phase = 'playing'; s.mustChoose = null;
s.current = 'red'; s.first = 'red'; s.last = 'green';
s.players.red.gold = 0; s.players.red.ap = 3;
const c = E.costOf(s, 'red', { type: 'scout', id: g.ids[0] });
assert.equal(c.ap, 1, '侦察仍消耗 1 AP');
assert.equal(c.gold, 0, '侦察金币为 0');
assert.deepEqual(E.endPhaseGain(s, 'red'), { ap: 3, gold: 6 }, '3 AP 折算 6 金');
E.endPhase(s, 'red');
assert.equal(s.players.red.gold, 6, '结束行动获得折算金币');

s.current = 'red';
s.players.red.gold = 0; s.players.red.ap = 4;
assert.equal(E.endPhaseGain(s, 'red').gold, 6, '单次折算上限 6 金');
E.endPhase(s, 'red');
assert.equal(s.players.red.gold, 6, '4 AP 仍只获得 6 金');

s.current = 'red';
s.players.red.gold = 24; s.players.red.ap = 2;
assert.equal(E.endPhaseGain(s, 'red').gold, 1, '折算受金币上限 25 约束');
E.endPhase(s, 'red');
assert.equal(s.players.red.gold, 25, '金币上限不被突破');

s.current = 'red';
s.players.red.gold = 10; s.players.red.ap = 0;
assert.deepEqual(E.endPhaseGain(s, 'red'), { ap: 0, gold: 0 }, '0 AP 不折算');
E.endPhase(s, 'red');
assert.equal(s.players.red.gold, 10, '0 AP 不获得金币');
console.log('End-phase conversion and scout cost tests passed');
