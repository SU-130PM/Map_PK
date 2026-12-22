/** 投降表决单元测试：node scripts/test-surrender.mjs */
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

function game(players = ['red', 'blue']) {
  const s = E.newGame(g, { rules: E.makeRules('v29m'), players, first: 'red' });
  while (s.phase === 'pick') {
    const id = AI.pickCapital(s, s.current);
    const r = E.pickCapital(s, s.current, id);
    if (!r.ok) throw new Error(r.msg);
  }
  return s;
}

// 1. 双人：对方接受，直接结束；最后两方地图色块保留供查看
{
  const s = game();
  const red = s.players.red.capital;
  s.level[red] = 1; s.fac[red].tr = 1;
  ok(E.requestSurrender(s, 'red').ok, '当前行动方可以发起投降');
  ok(E.check(s, 'red', { type: 'expand', id: by['北京'].id }) !== null, '表决期间应阻止行动');
  const r = E.voteSurrender(s, 'blue', true);
  ok(r.passed && s.phase === 'over', '双人模式对方接受后直接结束');
  ok(s.winner === 'blue' && s.players.red.out, '投降方出局，对方获胜');
  ok(s.owner[red] === 'red' && s.level[red] === 1 && s.fac[red].tr === 1, '最后两方保留投降方地图色块与设施供查看');
}

// 2. 双人：拒绝则表决失败
{
  const s = game();
  const cap = s.players.red.capital;
  E.requestSurrender(s, 'red');
  const r = E.voteSurrender(s, 'blue', false);
  ok(r.resolved && !r.passed && s.phase === 'playing' && !s.surrender, '双人拒绝后表决结束、对局继续');
  ok(s.owner[cap] === 'red', '被拒绝后领土不变');
}

// 3. 三人：接受多于拒绝才通过；平票失败；通过后其他人继续
{
  const s = game(['red', 'blue', 'green']);
  E.requestSurrender(s, 'red');
  E.voteSurrender(s, 'blue', true);
  const tie = E.voteSurrender(s, 'green', false);
  ok(tie.resolved && !tie.passed && s.phase === 'playing' && !s.surrender, '一人接受一人拒绝时平票失败');
  E.requestSurrender(s, 'red');
  E.voteSurrender(s, 'blue', true);
  const pass = E.voteSurrender(s, 'green', true);
  ok(pass.passed && s.phase === 'playing' && s.order.length === 2, '三人多数接受后投降方退出、对局继续');
  ok(!s.order.includes('red') && s.players.red.out, '投降方被移除');
  ok(s.owner[s.players.blue.capital] === 'blue' && s.owner[s.players.green.capital] === 'green', '其余玩家领土保留');
  ok(s.current === 'blue', '当前行动方投降后轮到下一位');
  const blueCap = s.players.blue.capital;
  const blueLevel = s.level[blueCap];
  ok(E.requestSurrender(s, 'blue').ok, '三人局减员后当前方可再次投降');
  const final = E.voteSurrender(s, 'green', true);
  ok(final.passed && s.phase === 'over' && s.winner === 'green', '最后两方投降后直接结束');
  ok(s.owner[blueCap] === 'blue' && s.owner[s.players.green.capital] === 'green' && s.level[blueCap] === blueLevel, '最后两方保留双方终局色块');
}

// 4. 非当前行动方不能发起，发起者不能投票
{
  const s = game(['red', 'blue']);
  ok(!E.requestSurrender(s, 'blue').ok, '非当前行动方不能发起投降');
  E.requestSurrender(s, 'red');
  ok(!E.voteSurrender(s, 'red', true).ok, '发起者不能投票');
  ok(E.cancelSurrender(s, 'red').ok && !s.surrender, '发起者可以取消表决');
}

// 5. 最后两方：世祚归零也保留终局色块
{
  const sc = E.resolveStoryScenario(D, { id: 't', name: 't', factions: [
    { color: 'red', name: '红', capital: '西安', regions: ['西安', '成都'] },
    { color: 'blue', name: '蓝', capital: '北京', regions: ['北京', '天津'] }
  ] });
  const rules = E.makeRules('v31'); rules.story = true; rules.rounds = 9999;
  const s = E.newStoryGame(g, { rules, players: ['red', 'blue'], first: 'red', story: sc });
  const redCap = s.players.red.capital;
  s.epoch.red = 0;
  E.storySettle(s);
  ok(s.phase === 'over' && s.players.red.out && s.winner === 'blue', '双人剧情世祚归零直接结束');
  ok(s.owner[redCap] === 'red', '剧情最后两方保留终局色块');
}

console.log('Surrender unit tests passed: ' + passed);
