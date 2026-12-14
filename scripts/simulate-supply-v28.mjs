/**
 * V2.8-Supply 对照：
 *   node scripts/simulate-supply-v28.mjs [局数=20] [seed=20261213] [sea=1]
 *
 * A 原始 V2.8 / B 孤立-1 / C 孤立-1+持续 / D 完整补给围攻。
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
const games = +(process.argv[2] || 20);
const seed = +(process.argv[3] || 20261213);
const sea = process.argv[4] !== '0';
const graph = E.buildGraph(D, { sea });

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const STYLES = {
  balanced: {}, econ: { econ: 1.7, tr: 1.2, atk: 0.8 },
  rush: { atk: 1.9, exp: 1.1, econ: 0.7, def: 0.7 }, turtle: { def: 1.8, atk: 0.5, tr: 1.3 },
};
const styleNames = Object.keys(STYLES);
const pool = D.capitalPool;
const rnd = (n) => Math.floor(Math.random() * n);

Math.random = mulberry32(seed);
const scenarios = [];
for (let i = 0; i < games; i++) {
  const first = i % 2 ? 'blue' : 'red';
  let a, b;
  do { a = pool[rnd(pool.length)]; b = pool[rnd(pool.length)]; } while (a.id === b.id || E.distance(graph, a.id, b.id, 2) < 3);
  scenarios.push({ first, red: a.id, blue: b.id, styles: { red: styleNames[rnd(styleNames.length)], blue: styleNames[rnd(styleNames.length)] } });
}

function rules(kind) {
  if (kind === 'A') return E.makeRules('v28');
  const r = E.makeRules('v28s');
  r.isolationKeepsFort = true;
  r.isolatedDefensePenalty = 1;
  if (kind === 'B') { r.persistentIsolation = false; r.isolatedPersistentPenalty = 0; r.supplySiege = false; }
  if (kind === 'C') { r.persistentIsolation = true; r.isolatedPersistentPenalty = 1; r.supplySiege = false; }
  return r;
}
const VARIANTS = [
  { key: 'A', label: 'A 原始 V2.8' }, { key: 'B', label: 'B 孤立-1' },
  { key: 'C', label: 'C 孤立-1+持续' }, { key: 'D', label: 'D 完整补给围攻' },
];

function play(kind, sc) {
  Math.random = mulberry32(seed);
  const s = E.newGame(graph, { rules: rules(kind), first: sc.first });
  for (const p of [sc.first, sc.first === 'red' ? 'blue' : 'red']) if (!E.pickCapital(s, p, sc[p]).ok) return null;
  let guard = 0;
  while (s.phase === 'playing' && guard++ < 6000) {
    const p = s.current;
    if (s.mustChoose === p) { E.chooseCapital(s, p, AI.relocateCapital(s, p)); continue; }
    const a = AI.chooseAction(s, p, STYLES[sc.styles[p]]);
    if (a.type === 'end') E.endPhase(s, p);
    else {
      const r = E.perform(s, p, a);
      if (!r.ok || (r.autoEnd && s.phase === 'playing')) E.endPhase(s, p);
    }
  }
  return s;
}

function blank() {
  return { n: 0, first: 0, second: 0, draws: 0, rounds: 0, attacks: 0, wins: 0, supplyCut: 0, isolatedCaptures: 0, isolationDamage: 0, persistentRounds: 0 };
}
function run(v) {
  const a = blank();
  for (const sc of scenarios) {
    const s = play(v.key, sc); if (!s) continue;
    a.n++; a.rounds += s.round;
    if (s.winner === 'draw') a.draws++; else if (s.winner === s.first) a.first++; else a.second++;
    for (const p of ['red', 'blue']) {
      const st = s.stats[p];
      a.attacks += st.attack; a.wins += st.attackWin;
      a.supplyCut += st.supplyCut || 0;
      a.isolatedCaptures += st.isolatedCaptured || 0;
      a.isolationDamage += st.isolationPenaltyDamage || 0;
      a.persistentRounds += st.persistentIsolationRounds || 0;
    }
  }
  return a;
}
function print(v, a) {
  const n = Math.max(1, a.n);
  console.log(`\n== ${v.label} · ${a.n} 局 ==`);
  console.log(`先手 ${a.first} / 后手 ${a.second} / 平 ${a.draws}  平均回合 ${(a.rounds / n).toFixed(1)}`);
  console.log(`进攻 ${(a.attacks / n).toFixed(2)}/局  成功 ${a.attacks ? (a.wins / a.attacks * 100).toFixed(1) : '—'}%  孤立城市被攻占 ${(a.isolatedCaptures / n).toFixed(2)}/局`);
  console.log(`补给切断 ${(a.supplyCut / n).toFixed(2)} 次/局  孤立惩罚实际生效 ${(a.isolationDamage / n).toFixed(2)}/局  持续孤立 ${(a.persistentRounds / n).toFixed(2)} 城回合/局`);
}
console.log(`V2.8-Supply 对照：${games} 局，seed=${seed}，跨海=${sea ? '开' : '关'}`);
for (const v of VARIANTS) print(v, run(v));
