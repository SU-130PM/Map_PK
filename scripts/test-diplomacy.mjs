/** 称臣、割地停战、和亲单元测试：node scripts/test-diplomacy.mjs */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
globalThis.window = {};
new Function('window', fs.readFileSync(path.join(ROOT, 'data', 'game-data.js'), 'utf8'))(globalThis.window);
const D = globalThis.window.GAME_DATA;
const E = require('../js/engine.js');
const AI = require('../js/ai.js');
const g = E.buildGraph(D, { sea: true, sar: true });
let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; };
function game(players = ['red', 'blue', 'green']) {
  const s = E.newGame(g, { rules: E.makeRules('v31'), players, first: 'red' });
  while (s.phase === 'pick') E.pickCapital(s, s.current, AI.pickCapital(s, s.current));
  for (const p of s.order) { s.players[p].ap = 5; s.players[p].gold = 50; }
  return s;
}
function makeBorder(s, a, b) {
  const cap = s.players[b].capital;
  const id = g.land[cap].find((n) => n !== cap && !s.owner[n]);
  if (id) { s.owner[id] = a; s.supplied[id] = true; }
  return id;
}

// 1. 称臣：附庸防御 +1、宗主不攻击附庸、附庸不攻击宗主、附庸不能入盟
{
  const s = game();
  s.current = 'red';
  ok(E.perform(s, 'red', { type: 'vassal', to: 'blue' }).ok, '发起称臣');
  ok(s.diploOffer?.kind === 'vassal', '产生称臣请求');
  ok(E.respondDiplo(s, 'blue', true).accepted && E.vassalOf(s, 'red') === 'blue', '宗主接受后成为附庸');
  const redCap = s.players.red.capital, blueCap = s.players.blue.capital;
  ok(E.defensePower(s, redCap, 0).vassalDef === 1, '附庸城市防御 +1');
  s.current = 'blue';
  ok(E.check(s, 'blue', { type: 'attack', id: redCap }) === '不能进攻自己的附庸', '宗主不能进攻附庸');
  s.current = 'red';
  ok(E.check(s, 'red', { type: 'attack', id: blueCap }) === '附庸不能进攻宗主', '附庸不能进攻宗主');
  ok(E.allianceRequestInfo(s, 'red', 'green').error === '附庸不能加入联盟', '附庸不能加入联盟');
}

// 2. 贡赋从收入扣除，上限 4 金
{
  const s = game();
  s.vassalOf = { red: 'blue' };
  s.players.red.gold = 0; s.players.blue.gold = 0;
  E.settle(s);
  const tax = Math.min(4, Math.floor(s.players.red.income * 0.2));
  ok(s.players.blue.gold === Math.min(s.rules.goldCap, s.players.blue.income + tax), '宗主获得附庸 20% 收入贡赋（上限 4）');
  ok(s.players.red.gold === Math.min(s.rules.goldCap, s.players.red.income - tax), '附庸扣除对应贡赋');
  s.vassalOf = { red: 'blue' };
  s.epoch = { red: 100, blue: 30, green: 100 }; s.players.red.gold = 50; s.current = 'red';
  const br = E.perform(s, 'red', { type: 'breakVassal' });
  ok(br.ok && !E.vassalOf(s, 'red') && s.players.red.gold === 40, '宗主世祚低于 40 时支付 10 金可独立');
}

// 3. 割地求和：只割非首都边境城，5 回合停战
{
  const s = game();
  const redCap = s.players.red.capital;
  let pair = null;
  for (const a of g.ids) {
    if (a === redCap || s.owner[a]) continue;
    for (const b of g.land[a]) {
      if (s.owner[b]) continue;
      pair = { a, b }; break;
    }
    if (pair) break;
  }
  if (!pair) throw new Error('找不到割地测试邻接');
  s.owner[pair.a] = 'red'; s.owner[pair.b] = 'blue';
  s.current = 'red'; s.players.red.ap = 5; s.players.red.gold = 50;
  ok(E.diploRequestInfo(s, 'red', 'peace', 'blue', redCap).error === '首都不能割让', '首都不能割让');
  ok(E.perform(s, 'red', { type: 'peace', to: 'blue', id: pair.a }).ok, '发起割地求和');
  ok(E.respondDiplo(s, 'blue', true).accepted && s.owner[pair.a] === 'blue', '接受后城市转移');
  ok(E.activePact(s, 'red', 'blue', 'peace')?.until === s.round + 5, '形成 5 回合停战');
  ok(E.check(s, 'red', { type: 'attack', id: pair.b }) === '停战或和亲期间不能进攻', '停战期间不能互攻');
  ok(E.diploRequestInfo(s, 'red', 'peace', 'blue', pair.a).error !== undefined, '停战/冷却期间不能再次割地');
}

// 4. 和亲：8 回合互不侵犯，双方每回合 +1 金，不能重复
{
  const s = game();
  ok(E.diploRequestInfo(s, 'red', 'marriage', 'blue', null).error === '和亲只能与接壤势力进行', '完全不接壤的双方不能和亲换停战');
  makeBorder(s, 'blue', 'red');
  s.current = 'red'; s.players.red.gold = 50;
  ok(E.perform(s, 'red', { type: 'marriage', to: 'blue' }).ok, '接壤势力和亲');
  ok(E.respondDiplo(s, 'blue', true).accepted, '接受和亲');
  ok(E.activePact(s, 'red', 'blue', 'marriage')?.until === s.round + 8, '和亲持续 8 回合');
  s.players.red.gold = 0; s.players.blue.gold = 0; E.settle(s);
  ok(s.players.red.gold === Math.min(s.rules.goldCap, s.players.red.income + 1), '和亲双方每回合各 +1 金');
  ok(E.diploRequestInfo(s, 'red', 'marriage', 'blue', null).error !== undefined, '双方已和亲时不能重复');
  s.current = 'red';
  ok(E.check(s, 'red', { type: 'attack', id: s.players.blue.capital }) === '停战或和亲期间不能进攻', '和亲期间不能互攻');
}

// 5. 宗藩/联盟残局自动解除
{
  const s = game(['red', 'blue', 'green']);
  s.vassalOf = { red: 'blue' };
  s.current = 'green';
  E.requestSurrender(s, 'green');
  E.voteSurrender(s, 'red', true);
  E.voteSurrender(s, 'blue', true);
  ok(s.order.join() === 'red,blue' && !E.vassalOf(s, 'red'), '只剩宗主和附庸时附庸自动独立');
}

// 6. AI 会向强邻称臣，也会接受合理请求
{
  const s = game(['red', 'blue', 'green']);
  s.players.blue.s2 = 100;
  const target = AI.diploTarget(s, 'red');
  ok(target && target.type === 'vassal' && target.to === 'blue', '弱 AI 会主动向强邻称臣');
  s.current = 'red'; s.players.red.ap = 5; s.players.red.gold = 50;
  E.perform(s, 'red', { type: 'vassal', to: 'blue' });
  ok(AI.acceptDiplo(s, 'blue'), 'AI 宗主会接受称臣');
  E.respondDiplo(s, 'blue', true);
  s.vassalOf = { red: 'blue' };
  ok(E.diploRequestInfo(s, 'green', 'vassal', 'blue', null).error === '对方附庸数量已达上限', '三人局宗主最多一个附庸，避免一家独吞后瞬间残局');
}

console.log('Diplomacy unit tests passed: ' + passed);
