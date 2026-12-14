/**
 * V2.8-Supply 单元测试：node scripts/test-supply-v28.mjs
 */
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
const g = E.buildGraph(D, { sea: true });
const by = Object.fromEntries(D.regions.map((r) => [r.short, r]));
let passed = 0;
function ok(cond, msg) { assert.ok(cond, msg); passed++; }
function game(preset = 'v28s') {
  const s = E.newGame(g, { rules: E.makeRules(preset), players: ['red', 'blue'], first: 'red' });
  s.phase = 'playing'; s.current = 'red'; s.round = 1;
  s.players.red.capital = by['北京'].id; s.players.red.ap = 10; s.players.red.gold = 30;
  s.players.blue.capital = by['广州'].id;
  s.owner[by['北京'].id] = 'red'; s.supplied[by['北京'].id] = true;
  s.owner[by['广州'].id] = 'blue'; s.supplied[by['广州'].id] = true;
  return s;
}

// 1. 正常补给不惩罚
{
  const s = game(); E.recomputeSupply(s);
  const id = by['北京'].id;
  ok(E.supplyInfo(s, id).supplied, '北京应补给正常');
  ok(E.defensePower(s, id, 1).isolatedPenalty === 0, '正常城市无孤立惩罚');
}

// 2. 立即孤立 -1，且保留实际工事等级
{
  const s = game(); const id = by['广州'].id;
  s.owner[id] = 'red'; s.level[id] = 1; E.recomputeSupply(s);
  ok(!s.supplied[id], '广州应孤立');
  const dp = E.defensePower(s, id, 1);
  ok(dp.level === 1, '孤立不应降低实际工事等级');
  ok(dp.isolatedPenalty === 1, '孤立应立即 -1 防御');
}

// 3. 持续一个完整回合额外 -1
{
  const s = game(); const id = by['广州'].id;
  s.owner[id] = 'red'; E.recomputeSupply(s);
  const d0 = E.defensePower(s, id, 0).total;
  s.round = 2; E.recomputeSupply(s);
  ok(E.isPersistentIsolation(s, id), '第二回合应持续孤立');
  const d1 = E.defensePower(s, id, 0).total;
  ok(d1 === d0 - 1, '持续孤立应额外 -1');
}

// 4. 恢复补给清除持续孤立
{
  const s = game(); const id = by['广州'].id;
  s.owner[id] = 'red'; E.recomputeSupply(s); s.round = 2; E.recomputeSupply(s);
  s.supplied[id] = true; delete s.isolatedSince[id];
  ok(!E.isPersistentIsolation(s, id), '恢复后不应持续孤立');
  ok(E.defensePower(s, id, 0).persistentPenalty === 0, '恢复后持续惩罚为0');
}

// 5. 海上替代补给：海口通过湛江获得补给，不应孤立
{
  const s = game();
  const zj = by['湛江'].id, hk = by['海口'].id;
  s.players.red.capital = zj;
  s.owner[zj] = 'red'; s.supplied[zj] = true;
  s.owner[hk] = 'red'; E.recomputeSupply(s);
  ok(s.supplied[hk], '海口应通过海上渡口获得补给');
  ok(!E.supplyInfo(s, hk).isolatedPenalty, '海上补给城市无孤立惩罚');
}

// 6. 孤立目标围攻 +1，工业抵抗仍只对有工事且补给正常的城市生效
{
  const s = game();
  const id = by['保定'].id;
  s.owner[id] = 'blue'; s.supplied[id] = false;
  s.level[id] = 1; s.fac[id].ind = 3;
  s.siege[id] = { by: 'red', round: 0 };
  s.owner[by['北京'].id] = 'red'; s.supplied[by['北京'].id] = true;
  const ap = E.attackPower(s, 'red', id);
  ok(ap.baseSiege === 2, '基础围攻为2');
  ok(ap.supplySiegeBonus === 1, '孤立目标额外+1围攻');
  ok(ap.siegeResisted === 0, '孤立城市不享受工业围攻抵抗');
}

// 7. 正常补给工业要塞仍抵抗1围攻
{
  const s = game();
  const id = by['保定'].id;
  s.owner[id] = 'blue'; s.supplied[id] = true; s.level[id] = 1; s.fac[id].ind = 3;
  s.siege[id] = { by: 'red', round: 0 };
  s.owner[by['北京'].id] = 'red'; s.supplied[by['北京'].id] = true;
  const ap = E.attackPower(s, 'red', id);
  ok(ap.siegeResisted === 1, '正常补给工业要塞抵抗1围攻');
  ok(ap.siege === 1, '2围攻 -1抵抗 = 1');
}

// 8. AI 在自身城市孤立时，会提高相邻扩张价值
{
  const s = game();
  const isolated = by['广州'].id;
  s.owner[isolated] = 'red'; E.recomputeSupply(s);
  const fs = by['佛山'].id;
  s.owner[fs] = 'red'; s.supplied[fs] = true;
  const target = Object.values(by).find((r) => r.nb.includes(isolated) && !s.owner[r.id] && r.nb.some((n) => s.owner[n] === 'red' && s.supplied[n]));
  ok(target, '应找到孤立城市相邻且可由己方补给城市扩张的目标');
  const before = AI.candidates(s, 'red', { noise: 0 }).find((c) => c.a.type === 'expand' && c.a.id === target.id);
  ok(before && before.v > 0, '应生成并加权相邻扩张候选');
}

console.log(`V2.8-Supply unit tests passed: ${passed}`);
