/**
 * AI 难度胜率对照：
 *   node scripts/benchmark-ai-difficulty.mjs [pairs=4] [seed=20261213] [matchup=low-medium] [preset=v26] [sea=1]
 *
 * 每个配对场景固定首都并打 4 局：
 *   A 用首都1先手 / A 用首都1后手 / A 用首都2先手 / A 用首都2后手
 * 同一难度在 4 局中拿到两个首都、先后手各一次，避免地图和先手偏差。
 * 难度只通过逐玩家参数传入；对局使用公开信息、固定风格和种子。
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
globalThis.window = {};
new Function('window', fs.readFileSync(path.join(ROOT, 'data', 'game-data.js'), 'utf8'))(globalThis.window);
const D = globalThis.window.GAME_DATA;
const E = require('../js/engine.js');
const AI = require('../js/ai.js');

const pairs = +(process.argv[2] || 4);
const seed = +(process.argv[3] || 20261213);
const matchupArg = process.argv[4] || 'low-medium';
const preset = process.argv[5] || 'v26';
const sea = process.argv[6] !== '0';
const graph = E.buildGraph(D, { sea });
const pool = D.capitalPool;
const MATCHUPS = { 'low-medium': ['low', 'medium'], 'medium-high': ['medium', 'high'], 'low-high': ['low', 'high'], all: null };
if (!MATCHUPS[matchupArg] && matchupArg !== 'all') throw new Error(`未知 matchup：${matchupArg}`);

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const capRng = mulberry32(seed);
const scenarios = [];
for (let i = 0; i < pairs; i++) {
  let c1, c2;
  do {
    c1 = pool[Math.floor(capRng() * pool.length)];
    c2 = pool[Math.floor(capRng() * pool.length)];
  } while (c1.id === c2.id || E.distance(graph, c1.id, c2.id, 2) < 3);
  scenarios.push({ c1: c1.id, c2: c2.id });
}

function tally() {
  return {
    games: 0, aWins: 0, bWins: 0, draws: 0,
    aFirstWins: 0, bFirstWins: 0, aFirstGames: 0, bFirstGames: 0,
    rounds: 0, scoreDiff: 0, totalMs: 0,
    moves: { low: 0, medium: 0, high: 0 }, ms: { low: 0, medium: 0, high: 0 },
    invalid: 0,
  };
}

function playGame(aDiff, bDiff, sc, capMode, aFirst, gameSeed) {
  Math.random = mulberry32(gameSeed);
  const rules = E.makeRules(preset);
  const seatA = capMode === 0 ? 'red' : 'blue';
  const seatB = capMode === 0 ? 'blue' : 'red';
  const capBySeat = capMode === 0 ? { red: sc.c1, blue: sc.c2 } : { red: sc.c2, blue: sc.c1 };
  const first = aFirst ? seatA : seatB;
  const s = E.newGame(graph, { rules, first });
  for (const p of [first, first === 'red' ? 'blue' : 'red']) {
    if (!E.pickCapital(s, p, capBySeat[p]).ok) return null;
  }
  const diff = { [seatA]: aDiff, [seatB]: bDiff };
  const style = { noise: 0.1 };
  let guard = 0;
  while (s.phase === 'playing' && guard++ < 7000) {
    const p = s.current;
    if (s.mustChoose === p) {
      const id = AI.relocateCapital(s, p);
      if (!id || !E.chooseCapital(s, p, id).ok) break;
      continue;
    }
    const t0 = Date.now();
    const a = AI.chooseAction(s, p, style, diff[p], true);
    const dt = Date.now() - t0;
    const dtDiff = diff[p];
    if (dtDiff) { argMs[dtDiff] += dt; argMoves[dtDiff]++; }
    if (!a || a.type === 'end') { E.endPhase(s, p); continue; }
    const r = E.perform(s, p, a);
    if (!r.ok) { E.endPhase(s, p); continue; }
    if (r.autoEnd && s.phase === 'playing') E.endPhase(s, p);
  }
  const winner = s.winner === 'draw' ? 'draw' : s.winner === seatA ? 'A' : s.winner === seatB ? 'B' : 'draw';
  return {
    winner, rounds: s.round, diff: E.total(s, seatA) - E.total(s, seatB),
    aFirst, capMode, diffA: aDiff, diffB: bDiff,
  };
}

// 用于从 playGame 内累计单步耗时（按实际难度归类）
let argMs = { low: 0, medium: 0, high: 0 };
let argMoves = { low: 0, medium: 0, high: 0 };

function runMatchup(aDiff, bDiff) {
  const acc = tally();
  for (let i = 0; i < scenarios.length; i++) {
    const sc = scenarios[i];
    const variants = [[0, true], [0, false], [1, true], [1, false]];
    for (const [capMode, aFirst] of variants) {
      const t0 = Date.now();
      const gameSeed = seed + i * 1000 + capMode * 100 + (aFirst ? 1 : 2);
      const out = playGame(aDiff, bDiff, sc, capMode, aFirst, gameSeed);
      if (!out) { acc.invalid++; continue; }
      acc.games++; acc.rounds += out.rounds; acc.scoreDiff += out.diff; acc.totalMs += Date.now() - t0;
      if (out.winner === 'A') acc.aWins++;
      else if (out.winner === 'B') acc.bWins++;
      else acc.draws++;
      if (out.aFirst) { acc.aFirstGames++; if (out.winner === 'A') acc.aFirstWins++; }
      else { acc.bFirstGames++; if (out.winner === 'B') acc.bFirstWins++; }
      process.stdout.write('.');
    }
    process.stdout.write(` ${i + 1}/${scenarios.length}`);
    console.log();
  }
  acc.moves = Object.assign({}, argMoves);
  acc.ms = Object.assign({}, argMs);
  argMs = { low: 0, medium: 0, high: 0 };
  argMoves = { low: 0, medium: 0, high: 0 };
  return acc;
}

function wilson(x, n) {
  if (!n) return '—';
  const z = 1.96, p = x / n, den = 1 + z * z / n;
  const center = (p + z * z / (2 * n)) / den;
  const half = z * Math.sqrt((p * (1 - p) + z * z / (4 * n)) / n) / den;
  const lo = (Math.max(0, center - half) * 100).toFixed(1);
  const hi = (Math.min(1, center + half) * 100).toFixed(1);
  return `${(p * 100).toFixed(1)}% (95% CI ${lo}–${hi}%)`;
}

function printResult(label, aDiff, bDiff, a) {
  const games = Math.max(1, a.games);
  console.log(`\n== ${label} · A=${aDiff} / B=${bDiff} · ${a.games} 局（4 局/配对）==`);
  console.log(`A 胜 ${a.aWins} / B 胜 ${a.bWins} / 平 ${a.draws}  A 胜率 ${wilson(a.aWins, a.games)}  B 胜率 ${wilson(a.bWins, a.games)}`);
  console.log(`先手胜率 A先 ${wilson(a.aFirstWins, a.aFirstGames)}  B先 ${wilson(a.bFirstWins, a.bFirstGames)}`);
  console.log(`平均回合 ${(a.rounds / games).toFixed(1)}  平均分差( A − B ) ${(a.scoreDiff / games).toFixed(1)}  平均耗时 ${(a.totalMs / games / 1000).toFixed(1)}s/局`);
  for (const d of [aDiff, bDiff]) {
    if (a.moves[d]) console.log(`${d}：${a.moves[d]} 次决策，平均 ${(a.ms[d] / a.moves[d]).toFixed(0)} ms/步`);
  }
  if (a.invalid) console.log(`无效局 ${a.invalid}`);
}

console.log(`AI 难度对照：pairs=${pairs}（每配对 4 局），seed=${seed}，preset=${preset}，sea=${sea ? 1 : 0}`);
if (matchupArg === 'all' || matchupArg === 'medium-high' || matchupArg === 'low-high') {
  console.log('提示：高难度很慢，建议先用 1~3 个配对做烟雾测试。');
}
const list = matchupArg === 'all' ? [['low', 'medium'], ['medium', 'high'], ['low', 'high']] : [MATCHUPS[matchupArg]];
for (const [x, y] of list) {
  const a = runMatchup(x, y);
  printResult(`${x} vs ${y}`, x, y, a);
}
