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

// 4. 和亲：8 回合互不侵犯，双方每回合 +2 金，可共享资源；不再要求接壤
{
  const s = game();
  ok(!E.diploRequestInfo(s, 'red', 'marriage', 'blue', null).error, '不接壤的双方也可以和亲');
  s.current = 'red'; s.players.red.gold = 50;
  const beforeGold = s.players.red.gold;
  ok(E.perform(s, 'red', { type: 'marriage', to: 'blue', res: 'energy' }).ok, '发起和亲并指定共享资源');
  ok(s.players.red.gold === beforeGold - 5, '和亲成本为 5 金');
  ok(E.respondDiplo(s, 'blue', true).accepted, '接受和亲');
  ok(E.activePact(s, 'red', 'blue', 'marriage')?.until === s.round + 8, '和亲持续 8 回合');
  ok(E.activePact(s, 'red', 'blue', 'marriage')?.res === 'energy', '和亲记录共享资源');
  s.players.red.gold = 0; s.players.blue.gold = 0; E.settle(s);
  ok(s.players.red.gold === Math.min(s.rules.goldCap, s.players.red.income + 2), '和亲双方每回合各 +2 金');
  ok(E.diploRequestInfo(s, 'red', 'marriage', 'blue', null).error !== undefined, '双方已和亲时不能重复');
  s.current = 'red';
  ok(E.check(s, 'red', { type: 'attack', id: s.players.blue.capital }) === '停战或和亲期间不能进攻', '和亲期间不能互攻');
  s.players.red.gold = 50;
  ok(E.perform(s, 'red', { type: 'breakMarriage' }).ok && !E.activePact(s, 'red', 'blue', 'marriage'), '可主动破约');
  ok(s.players.red.gold === 40, '标准模式破约消耗 10 金');
}

// 4b. 和亲可与联盟并存（对象必须在联盟外），同联盟后自动结束
{
  const s = game(['red', 'blue', 'green', 'gold']);
  s.blocs = [{ id: 'b1', leader: 'red', members: ['red', 'blue'], foundedRound: s.round, lastCallRound: null, call: null }];
  s.current = 'red'; s.players.red.gold = 50;
  ok(E.diploRequestInfo(s, 'red', 'marriage', 'blue', null).error !== undefined, '不能和同一联盟成员和亲');
  ok(!E.diploRequestInfo(s, 'red', 'marriage', 'green', null).error, '联盟成员可以和联盟外对象和亲');
  ok(E.perform(s, 'red', { type: 'marriage', to: 'green', res: 'energy' }).ok, '联盟成员发起对外和亲');
  ok(E.respondDiplo(s, 'green', true).accepted, '外盟对象接受和亲');
  s.blocs[0].members.push('green');
  E.enforceAllianceEligibility(s);
  ok(!E.activePact(s, 'red', 'green', 'marriage'), '加入同一联盟后和亲自动结束');
}

// 4c. 和亲的 1 种战略资源可以与联盟叠加生效
{
  const s = game();
  const r = D.regions.find((x) => x.res);
  s.players.blue.capital = r.id; s.owner[r.id] = 'blue'; s.supplied[r.id] = true; s._cache = {};
  const before = E.resourceEffects(s, 'red')[r.res];
  s.pacts = [{ type: 'marriage', a: 'red', b: 'blue', until: s.round + 8, res: r.res }];
  s._cache = {};
  ok(E.resourceEffects(s, 'red')[r.res] === before + 1, '和亲可从配偶的 1 种活跃战略资源获得 +1 效果');
  ok(E.resourceEffects(s, 'red').marriageBonus.type === r.res, '资源加成记录共享类型');
}

// 4d. 和亲补给借道：己方城市隔着配偶城市也能连回首都
{
  let path = null;
  for (const a of g.ids) {
    for (const b of g.land[a]) {
      for (const c of g.land[b]) {
        if (c !== a && !g.land[a].includes(c)) { path = [a, b, c]; break; }
      }
      if (path) break;
    }
    if (path) break;
  }
  if (path) {
    const s = game();
    for (const id of s.g.ids) { s.owner[id] = null; s.supplied[id] = false; }
    s.owner[path[0]] = 'blue'; s.owner[path[1]] = 'red'; s.owner[path[2]] = 'blue';
    s.players.blue.capital = path[0]; s.players.red.capital = path[1];
    E.recomputeSupply(s);
    ok(!s.supplied[path[2]], '没有和亲时，隔敌城的己方城断补给');
    s.pacts = [{ type: 'marriage', a: 'blue', b: 'red', until: s.round + 8, res: 'energy' }];
    E.recomputeSupply(s);
    ok(s.supplied[path[2]], '和亲后补给可借道配偶领土');
  }
}

// 4e. 加入联盟后仍可对外和亲
{
  const s = game(['red', 'blue', 'green']);
  s.blocs = [{ id: 'b1', leader: 'red', members: ['red', 'blue'], foundedRound: s.round, lastCallRound: null, call: null }];
  s.players.red.gold = 50; s.players.red.ap = 5;
  const frontier = g.land[s.players.red.capital].find(id => !s.owner[id]);
  s.owner[frontier] = 'green';
  s.players.red.s2 = 10;
  s.players.green.s2 = 10;
  s.rules.cityAtkBase = 0;
  s.round = 3;
  const t = AI.diploTarget(s, 'red');
  ok(!t, '只有唯一接壤对手时，AI 不会主动和亲');
  s.current = 'red';
  ok(!E.diploRequestInfo(s, 'red', 'marriage', 'green', null).error, '联盟成员仍可手动对外发起和亲');
  ok(E.perform(s, 'red', { type: 'marriage', to: 'green', res: 'energy' }).ok, '联盟内发起对外和亲请求');
  ok(E.respondDiplo(s, 'green', true).accepted, '对外和亲请求可被接受');
  s.opinion = { 'green|red': -50 };
  ok(!AI.acceptDiplo(s, 'green'), '低好感使 AI 拒绝和亲');
}

// 4e. 宗藩/联盟残局自动解除
{
  const s = game(['red', 'blue', 'green']);
  s.vassalOf = { red: 'blue' };
  s.current = 'green';
  E.requestSurrender(s, 'green');
  E.voteSurrender(s, 'red', true);
  E.voteSurrender(s, 'blue', true);
  ok(s.order.join() === 'red,blue' && !E.vassalOf(s, 'red'), '只剩宗主和附庸时附庸自动独立');
}

// 6. 称臣保留第三方条约，条约对象本人仍不能成为宗主。
for (const type of ['peace', 'marriage']) {
  const s = game();
  s.pacts.push({ type, a: 'red', b: 'green', until: s.round + 2, res: 'energy' });
  ok(!!E.diploRequestInfo(s, 'red', 'vassal', 'green').error, '条约对象当前不能成为宗主');
  ok(E.perform(s, 'red', { type: 'vassal', to: 'blue' }).ok, '可向第三方称臣');
  ok(E.respondDiplo(s, 'blue', true).accepted && E.vassalOf(s, 'red') === 'blue', '第三方接受后建立宗藩');
  ok(!!E.activePact(s, 'red', 'green', type), '原条约继续有效');
}

// 7. AI 根据优势、割地价值及仇恨决定是否停战。
{
  const s = game();
  const city = g.ids.find(id => {
    const r = E.info(s, id);
    return !s.owner[id] && !r.provCap && !r.hub && !r.res && g.land[id].some(n => !s.owner[n]);
  });
  const border = g.land[city].find(n => !s.owner[n]);
  s.owner[city] = 'red';
  s.owner[border] = 'blue';
  s.players.blue.s2 = 100;
  ok(E.perform(s, 'red', { type: 'peace', to: 'blue', id: city }).ok, '对占优 AI 提出低价值割地');
  ok(!AI.acceptDiplo(s, 'blue'), '占优 AI 拒绝低价值割地');
  s.players.blue.s2 = 0;
  s.players.red.s2 = 100;
  ok(AI.acceptDiplo(s, 'blue'), '局势转弱后 AI 接受同一份提案');
  s.opinion = { 'blue|red': -100 };
  ok(!AI.acceptDiplo(s, 'blue'), '极低好感可以改变停战决定');
}

// 8. AI 会向强邻称臣，也会接受合理请求。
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

// 9. 和亲按实际资源获益排序。
{
  const s = game();
  s.round = 3;
  const byShort = Object.fromEntries(D.regions.map((r) => [r.short, r.id]));
  const greenBorder = byShort['呼和浩特'];
  const rare = byShort['包头'];
  const redBorder = byShort['朔州'];
  const redCapital = byShort['西安'];
  const blueBorder = byShort['忻州'];
  const blueCapital = byShort['石家庄'];
  for (const id of g.ids) s.owner[id] = null;
  s.players.red.capital = redCapital; s.owner[redCapital] = 'red'; s.owner[redBorder] = 'red';
  s.players.blue.capital = blueCapital; s.owner[blueCapital] = 'blue'; s.owner[blueBorder] = 'blue';
  s.players.green.capital = rare; s.owner[greenBorder] = 'green'; s.owner[rare] = 'green';
  s.players.red.s2 = 14; s.players.green.s2 = 10; s.players.blue.s2 = 8;
  E.recomputeSupply(s);
  const offer = AI.diploTarget(s, 'red');
  ok(offer?.type === 'marriage' && offer.to === 'green' && offer.res === 'rare', 'AI 优先选择能提供稀土的对象');
}

console.log('Diplomacy unit tests passed: ' + passed);
