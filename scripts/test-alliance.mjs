/** 多方联盟、盟主、召集令、借道补给单元测试：node scripts/test-alliance.mjs */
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
const by = Object.fromEntries(D.regions.map((r) => [r.short, r]));
let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; };

function game(players = ['red', 'blue', 'green', 'gold', 'brown']) {
  const s = E.newGame(g, { rules: E.makeRules('v31'), players, first: 'red' });
  while (s.phase === 'pick') {
    const id = AI.pickCapital(s, s.current);
    const r = E.pickCapital(s, s.current, id);
    if (!r.ok) throw new Error(r.msg);
  }
  for (const p of s.order) { s.players[p].ap = 5; s.players[p].gold = 40; }
  return s;
}
function makeBloc(s, leader, members, id = 'b1') {
  s.blocs = [{ id, leader, members: members.slice(), foundedRound: s.round, lastCallRound: null, call: null }];
  s.blocSeq = 1;
}
function makeBorder(s, a, b) {
  const cap = s.players[b].capital;
  const id = g.land[cap].find((n) => n !== cap && !s.owner[n]);
  if (id) { s.owner[id] = a; s.supplied[id] = true; }
  return id;
}

// 1. 联盟上限：16 方封顶 6，7 方为 4，5 方为 3，3 方为 2；建盟 2AP+10，入盟 5 金
{
  const five = game();
  ok(E.blocCap(five) === 3, '5 方联盟上限 3');
  const seven = game(['red', 'blue', 'green', 'gold', 'brown', 'purple', 'cyan']);
  ok(E.blocCap(seven) === 4, '7 方联盟上限 4');
  const sixteen = game(['red', 'blue', 'green', 'gold', 'brown', 'purple', 'cyan', 'pink', 'orange', 'lime', 'teal', 'indigo', 'maroon', 'slate', 'sky', 'olive']);
  ok(E.blocCap(sixteen) === 6, '16 方联盟上限封顶 6');
  const s = game();
  s.players.red.ap = 4; s.players.red.gold = 30; s.players.blue.gold = 20;
  const r = E.perform(s, 'red', { type: 'alliance', to: 'blue' });
  ok(r.ok && r.role === 'found' && s.players.red.ap === 2 && s.players.red.gold === 20, '建盟请求消耗 2AP+10 金');
  ok(s.allianceOffer && s.allianceOffer.by === 'red' && s.allianceOffer.to === 'blue', '产生待回应的入盟请求');
  ok(E.check(s, 'red', { type: 'expand', id: by['北京'].id }) === '结盟请求等待回应', '等待回应期间应阻止行动');
  const a = E.respondAlliance(s, 'blue', true);
  ok(a.accepted && E.isAllied(s, 'red', 'blue') && !s.allianceOffer, '接受后双方进入同一联盟');
  ok(s.players.blue.gold === 15, '加入方支付 5 金入盟费');
  ok(s.blocs.length === 1 && s.blocs[0].leader === 'red' && s.blocs[0].members.length === 2, '盟主为发起者，成员两方');

  s.players.red.ap = 4; s.players.red.gold = 30; s.players.green.gold = 20;
  const inv = E.perform(s, 'red', { type: 'alliance', to: 'green' });
  ok(inv.ok && inv.role === 'invite' && s.players.red.ap === 3, '盟主邀请额外成员消耗 1 AP');
  ok(E.respondAlliance(s, 'green', true).accepted && s.blocs[0].members.length === 3, '接受邀请后联盟增至三方');
  ok(s.players.green.gold === 15, '被邀请方支付 5 金');
  ok(E.allianceRequestInfo(s, 'red', 'gold').error === '联盟人数已达上限', '达到联盟上限后不能再邀请');
}

// 2. 申请加入已有联盟：只能向盟主申请，申请方支付 5 金
{
  const s = game();
  makeBloc(s, 'red', ['red', 'blue']);
  s.players.green.ap = 3; s.players.green.gold = 20;
  s.current = 'green';
  ok(E.requestAlliance(s, 'green', 'blue').ok === false, '只能向盟主申请加入');
  const r = E.perform(s, 'green', { type: 'alliance', to: 'red' });
  ok(r.ok && r.role === 'join' && s.players.green.gold === 15 && s.players.green.ap === 3, '入盟申请支付 5 金，不消耗 AP');
  ok(E.respondAlliance(s, 'red', true).accepted && s.blocs[0].members.length === 3, '盟主接受后申请人入盟');
}

// 3. 退出联盟、盟主继任；攻击盟友自动退出
{
  const s = game();
  makeBloc(s, 'red', ['red', 'blue', 'green']);
  s.current = 'red'; s.players.red.gold = 30;
  const br = E.perform(s, 'red', { type: 'breakAlliance' });
  ok(br.ok && !E.isAllied(s, 'red', 'blue') && s.players.red.gold === 20, '退出联盟支付 10 金');
  ok(s.blocs[0].leader === 'blue' && s.blocs[0].members.join() === 'blue,green', '盟主退出后由剩余成员继任');

  const lt = game();
  makeBloc(lt, 'red', ['red', 'blue']);
  lt.current = 'red';
  const tr = E.perform(lt, 'red', { type: 'blocLeader', to: 'blue' });
  ok(tr.ok && lt.blocs[0].leader === 'blue' && lt.blocs[0].call === null, '盟主可以让位给同联盟成员');

  const a = game(['red', 'blue', 'green']);
  makeBloc(a, 'red', ['red', 'blue']);
  const cap = a.players.red.capital;
  const target = g.land[cap].find((n) => n !== cap && a.owner[n] !== 'red');
  if (!target) throw new Error('没有可用于测试攻击盟友的邻城');
  a.owner[cap] = 'red'; a.supplied[cap] = true;
  a.owner[target] = 'blue'; a.level[target] = 0; a.supplied[target] = true;
  a.players.red.capital = cap; a.players.blue.capital = a.players.blue.capital || g.ids.find((id) => id !== cap);
  a.current = 'red'; a.players.red.ap = 10; a.players.red.gold = 100;
  a.rules.cityAtkBase = 99; a.rules.attackOnce = false;
  a.attackedRound[target] = 0;
  const atk = E.perform(a, 'red', { type: 'attack', id: target });
  ok(atk.ok && !E.isAllied(a, 'red', 'blue'), '攻击盟友先自动退出联盟');
  const opBefore = E.opinion(a, 'blue', 'red');
  ok(opBefore <= -70 && E.opinion(a, 'red', 'blue') < 0, '背盟加攻占大幅降低好感');
  const copy = E.clone(a);
  E.settle(copy);
  ok(E.opinion(copy, 'blue', 'red') === opBefore + 2 && E.opinion(a, 'blue', 'red') === opBefore, '好感每轮缓和，模拟结算独立');
}

// 4. 剩余存活方全部同属一个联盟：自动解散
{
  const s = game(['red', 'blue', 'green']);
  makeBloc(s, 'red', ['red', 'blue']);
  s.current = 'green';
  E.requestSurrender(s, 'green');
  E.voteSurrender(s, 'red', true);
  const out = E.voteSurrender(s, 'blue', true);
  ok(out.resolved && out.passed && s.order.join() === 'red,blue', '第三方退出后只剩两方');
  ok(s.blocs.length === 0 && !E.isAllied(s, 'red', 'blue'), '所有存活方同属一个联盟时自动解散');
  ok(!E.requestAlliance(s, 'red', 'blue').ok, '只剩两方时不能重新结盟');
}

// 5. 召集令在发布轮和下一轮生效，强攻 +1 或协饷 −2 金。
{
  const s = game();
  makeBloc(s, 'red', ['red', 'blue', 'green']);
  const cap = s.players.red.capital;
  const target = g.land[cap].find((n) => n !== cap && s.owner[n] !== 'red');
  if (!target) throw new Error('没有可召集的邻城');
  s.owner[target] = 'gold'; s.level[target] = 0;
  s.players.red.ap = 5; s.players.red.gold = 30; s.current = 'red';
  const r = E.perform(s, 'red', { type: 'blocCall', id: target, mode: 'attack' });
  ok(r.ok && s.players.red.ap === 4 && s.players.red.gold === 25, '召集令消耗 1AP+5 金');
  ok(s.blocs[0].lastCallRound === 1 && s.blocs[0].call.target === target, '记录召集令与冷却起始回合');
  ok(E.attackPower(s, 'red', target).callAtk === 1, '盟主发布后立即获得强攻加成');
  ok(E.attackPower(s, 'blue', target).callAtk === 1, '本轮盟友也有强攻加成');
  s.round = 2;
  ok(E.activeBlocCall(s, 'red', target)?.mode === 'attack', '下一回合召集令生效');
  ok(E.attackPower(s, 'red', target).callAtk === 1, '强攻召集令 +1 攻击');
  s.round = 3;
  ok(!E.activeBlocCall(s, 'red', target), '召集令在第二轮结束后失效');
  ok(E.check(s, 'red', { type: 'blocCall', id: target, mode: 'gold' }) === '召集令冷却中', '五回合内不能再次召集');
  s.round = 6;
  s.players.red.ap = 5; s.players.red.gold = 30;
  const gcall = E.perform(s, 'red', { type: 'blocCall', id: target, mode: 'gold' });
  ok(gcall.ok && gcall.mode === 'gold', '冷却结束后可发出协饷召集令');
  s.round = 7;
  const gc = E.costOf(s, 'red', { type: 'attack', id: target });
  ok(gc.callSave === 2 && E.activeBlocCall(s, 'red', target).mode === 'gold', '协饷召集令降低 2 金');
}

// 6. 借道补给：盟友领土可作为补给通道，但盟友城市不算己方攻击来源
{
  const s = game(['red', 'blue', 'gold']);
  let path = null;
  for (const a of g.ids) {
    if (!g.land[a]) continue;
    for (const b of g.land[a]) {
      if (s.owner[b]) continue;
      for (const c of g.land[b]) {
        if (c === a || s.owner[c] || g.land[a].includes(c)) continue;
        path = { a, b, c }; break;
      }
      if (path) break;
    }
    if (path) break;
  }
  if (!path) throw new Error('找不到三方测试路径');
  s.owner[path.a] = 'red'; s.owner[path.b] = 'blue'; s.owner[path.c] = 'red';
  s.players.red.capital = path.a; s.players.blue.capital = path.b;
  s.blocs = [];
  E.recomputeSupply(s);
  ok(!s.supplied[path.c], '无联盟时，不能借道盟友补给');
  makeBloc(s, 'red', ['red', 'blue']);
  E.recomputeSupply(s);
  ok(s.supplied[path.c], '有联盟时，己方地区可借道盟友领土获得补给');
  ok(s.owner[path.b] === 'blue', '借道不会把盟友城市变成己方领土');
  const copy = E.clone(s);
  copy.blocs[0].members.push('gold');
  ok(!s.blocs[0].members.includes('gold'), '克隆状态时联盟成员为独立副本');
}

// 7. AI：拒绝帮助领先者；落后 AI 寻找伙伴；盟主可邀请未结盟者
{
  const s3 = game(['red', 'blue', 'green']);
  s3.players.red.s3 = 50;
  makeBorder(s3, 'blue', 'red');
  ok(!AI.acceptAlliance(s3, 'blue', 'red'), 'AI 不接受领先者的结盟请求');
  s3.players.green.s3 = 100;
  ok(!AI.acceptAlliance(s3, 'green', 'blue'), '第一势力不会接受别人邀请加入联盟');
  const noBorder = game(['red', 'blue', 'green']);
  noBorder.players.green.s3 = 100;
  ok(!AI.acceptAlliance(noBorder, 'blue', 'red'), '没有共同边界的 AI 不会接受结盟');
  s3.players.blue.s3 = 80;
  ok(!AI.acceptAlliance(s3, 'blue', 'red'), '明显更强的 AI 不会加入更弱的联盟（除非邻国压境）');
  const t = AI.allianceTarget(s3, 'red');
  ok(t && t !== 'green' && t !== 'red', '落后的 AI 会寻找相邻的非领先者结盟');
  ok(AI.allianceTarget(s3, 'green') === null, '领先的 AI 不会主动发起结盟');
  const s5 = game();
  makeBloc(s5, 'red', ['red', 'blue']);
  makeBorder(s5, 'green', 'red');
  s5.players.gold.s2 = 100;
  s5.players.red.ap = 5; s5.players.red.gold = 30;
  const invite = AI.allianceTarget(s5, 'red');
  ok(invite && !E.findBloc(s5, invite), '盟主 AI 会邀请未结盟势力');

  const s6 = game();
  makeBloc(s6, 'red', ['red', 'blue', 'green']);
  const cap6 = s6.players.red.capital;
  const target6 = g.land[cap6].find((n) => n !== cap6 && s6.owner[n] !== 'red');
  if (target6) {
    s6.owner[target6] = 'gold'; s6.level[target6] = 0;
    s6.players.red.ap = 5; s6.players.red.gold = 30; s6.current = 'red';
    const call = AI.blocCallTarget(s6, 'red');
    ok(call && call.type === 'blocCall' && call.id === target6, '盟主 AI 会选择召集令目标');
  }
}

console.log('Alliance unit tests passed: ' + passed);
