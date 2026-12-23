/** 持续扣分/易手即扣的抗龟缩修正：node scripts/test-story-anti-turtle.mjs */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
globalThis.window = {};
new Function('window', fs.readFileSync(path.join(ROOT, 'data', 'game-data.js'), 'utf8'))(globalThis.window);
new Function('window', fs.readFileSync(path.join(ROOT, 'data', 'story-data.js'), 'utf8'))(globalThis.window);
const D = globalThis.window.GAME_DATA;
const E = require('../js/engine.js');
const sc = E.resolveStoryScenario(D, globalThis.window.STORY_DATA.scenarios.find((x) => x.id === '262'));
const g = E.buildGraph(D, { sea: true, sar: true });
let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; };
function game(variant = 'v1') {
  const rules = E.makeRules('v29m');
  rules.story = true; rules.rounds = 9999; rules.storyVariant = variant;
  return E.newStoryGame(g, { rules, players: ['blue', 'red', 'green'], first: 'blue', story: sc });
}
function supplied(s, p) { return s.g.ids.filter((id) => s.owner[id] === p && s.supplied[id] && !E.isStoryScorched(s, id)).length; }
function start(s, p) { return Object.keys(s.startOwned).filter((id) => s.startOwned[id] === p).length; }

// 1. v1：当前补给领土不少于开局领土时，免除失地流血
{
  const s = game('v1');
  const blueStart = Object.keys(s.startOwned).filter((id) => s.startOwned[id] === 'blue');
  const lost = blueStart.filter((id) => E.storyKeyValue(s, id) === 0).slice(0, 5);
  const gained = s.g.ids.filter((id) => !s.startOwned[id] && E.storyKeyValue(s, id) === 0).slice(0, 5);
  for (let i = 0; i < 5; i++) {
    s.owner[lost[i]] = 'red'; s.supplied[lost[i]] = true;
    s.owner[gained[i]] = 'blue'; s.supplied[gained[i]] = true;
  }
  ok(supplied(s, 'blue') === start(s, 'blue') && start(s, 'blue') === 125, '测试局面：失 5 城、得 5 城，补给领土仍为 125');
  s.epoch.blue = 90; s.round = 2;
  E.storySettle(s);
  ok(s.epoch.blue === 90, '净领土不减少时失地流血为 0');
  ok(!s.log.some((x) => /失地 −/.test(x.text) && /蓝方/.test(x.text)), '净领土豁免时不写入失地扣分日志');
}

// 2. v1：低于开局领土仍然按原属失地流血
{
  const s = game('v1');
  const lost = Object.keys(s.startOwned).find((id) => s.startOwned[id] === 'blue' && E.storyKeyValue(s, id) === 0);
  s.owner[lost] = 'red'; s.supplied[lost] = true;
  s.epoch.blue = 90; s.round = 2;
  E.storySettle(s);
  ok(s.epoch.blue === 89, '补给领土低于开局时仍扣 1 点失地');
}

// 3. v1：新占领的补给重镇抵消 1 点重镇压制
{
  const s = game('v1');
  const lostKey = Object.keys(s.startOwned).find((id) => s.startOwned[id] === 'blue' && E.storyKeyValue(s, id) > 0);
  const newKey = s.g.ids.find((id) => s.startOwned[id] !== 'blue' && E.storyKeyValue(s, id) > 0);
  const keyValue = E.storyKeyValue(s, lostKey);
  s.owner[lostKey] = 'red'; s.supplied[lostKey] = true;
  s.owner[newKey] = 'blue'; s.supplied[newKey] = true;
  s.epoch.blue = 90; s.round = 2;
  E.storySettle(s);
  ok(s.epoch.blue === 90 - Math.max(0, keyValue - 1), '新重镇按每座抵消 1 点原重镇压制');
}

// 4. v1：正常补给领土 ≥ 开局 1.3 倍时，每回合 +2 世祚
{
  const s = game('v1');
  let n = 0;
  for (const id of s.g.ids) {
    if (supplied(s, 'blue') >= 163 || s.owner[id] || E.storyKeyValue(s, id) > 0) continue;
    s.owner[id] = 'blue'; s.supplied[id] = true; n++;
  }
  ok(supplied(s, 'blue') >= 163, '测试局面：蓝方补给领土达到开局 125 的 1.3 倍');
  s.epoch.blue = 80; s.round = 2;
  E.storySettle(s);
  ok(s.epoch.blue === 82, '持续扣分下扩张到 1.3 倍后每回合 +2 世祚');
  ok(s.log.some((x) => /开疆中兴/.test(x.text)), '开疆中兴写入日志');
}

// 5. A：新重镇抵消原重镇压制，且扩张回血可与稳局叠加
{
  const s = game('a');
  const keys = Object.keys(s.startOwned).filter((id) => s.startOwned[id] === 'blue' && E.storyKeyValue(s, id) > 0);
  const newKey = s.g.ids.find((id) => s.startOwned[id] !== 'blue' && E.storyKeyValue(s, id) > 0);
  for (const id of keys.slice(0, 4)) { s.owner[id] = 'red'; s.supplied[id] = true; }
  s.owner[newKey] = 'blue'; s.supplied[newKey] = true;
  s.epoch.blue = 90; s.round = 2;
  E.storySettle(s);
  const exempt = Math.floor(keys.length / (s.rules.storyKeyExemptionEvery ?? 15));
  ok(s.epoch.blue === 90 - Math.max(0, 4 - exempt - 1), '易手即扣下新重镇抵消 1 座原重镇压制');

  const t = game('a');
  for (const id of t.g.ids) {
    if (supplied(t, 'blue') >= 163 || t.owner[id] || E.storyKeyValue(t, id) > 0) continue;
    t.owner[id] = 'blue'; t.supplied[id] = true;
  }
  t.epoch.blue = 78; t.round = 2;
  E.storySettle(t);
  ok(t.epoch.blue === 82, '易手即扣下稳局 +2 与开疆中兴 +2 可叠加（78 → 82）');
}

console.log('Anti-turtle unit tests passed: ' + passed);
