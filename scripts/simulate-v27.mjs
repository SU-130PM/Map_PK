/**
 * V2.6/V2.7 同种子统计：
 *   node scripts/simulate-v27.mjs [局数=200] [seed=20261213] [sea=1]
 *
 * 重点不是胜率，而是：
 * - 金币是否持续溢出
 * - 回合结束剩余 AP 是否长期为 0
 * - 铁路工业折扣、市场接入是否真实发生
 * - V2.6 与 V2.7（只读）是否产生规则外差异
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

const games = +(process.argv[2] || 200);
const seed = +(process.argv[3] || 20261213);
const sea = process.argv[4] !== '0';
const graph = E.buildGraph(D, { sea });
const R = Object.fromEntries(D.regions.map((r) => [r.id, r]));
const short = Object.fromEntries(D.regions.map((r) => [r.id, r.short]));

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
Math.random = mulberry32(seed);

const STYLES = {
  balanced: {},
  econ: { econ: 1.7, tr: 1.2, atk: 0.8 },
  rush: { atk: 1.9, exp: 1.1, econ: 0.7, def: 0.7 },
  turtle: { def: 1.8, atk: 0.5, tr: 1.3 },
};
const styleNames = Object.keys(STYLES);
const rnd = (n) => Math.floor(Math.random() * n);
const pool = D.capitalPool;

const variants = [
  { key: 'v21', label: 'V2.1 回退基线', make: () => E.makeRules('v21') },
  { key: 'v26', label: 'V2.6 默认铁路网络', make: () => E.makeRules('v26') },
  { key: 'v27', label: 'V2.7 只读市场网络', make: () => E.makeRules('v27') },
];

const scenarios = [];
for (let i = 0; i < games; i++) {
  const first = i % 2 ? 'blue' : 'red';
  let a, b;
  do { a = pool[rnd(pool.length)]; b = pool[rnd(pool.length)]; }
  while (a.id === b.id || E.distance(graph, a.id, b.id, 2) < 3);
  scenarios.push({
    first,
    red: a.id,
    blue: b.id,
    styles: { red: styleNames[rnd(styleNames.length)], blue: styleNames[rnd(styleNames.length)] },
  });
}

function play(variant, sc) {
  const rules = variant.make();
  const s = E.newGame(graph, { rules, first: sc.first });
  for (const p of [sc.first, sc.first === 'red' ? 'blue' : 'red']) {
    if (!E.pickCapital(s, p, sc[p]).ok) return null;
  }
  const turns = { gold: [], ap: [], capHits: 0 };
  const origEnd = E.endPhase;
  E.endPhase = (state, p) => {
    const pl = state.players[p];
    turns.gold.push(pl.gold);
    turns.ap.push(pl.ap);
    if (pl.gold >= state.rules.goldCap) turns.capHits++;
    return origEnd(state, p);
  };
  let guard = 0;
  try {
    while (s.phase === 'playing' && guard++ < 6000) {
      const p = s.current;
      if (s.mustChoose === p) { E.chooseCapital(s, p, AI.relocateCapital(s, p)); continue; }
      const a = AI.chooseAction(s, p, STYLES[sc.styles[p]]);
      if (a.type === 'end') E.endPhase(s, p);
      else {
        const r = E.perform(s, p, a);
        if (!r.ok) E.endPhase(s, p);
        else if (r.autoEnd && s.phase === 'playing') E.endPhase(s, p);
      }
    }
  } finally {
    E.endPhase = origEnd;
  }
  return { s, turns };
}

function blank() {
  return {
    n: 0, firstWin: 0, secondWin: 0, draw: 0, rounds: 0,
    actions: 0, expand: 0, attack: 0, build: 0, industry: 0,
    goldEnd: 0, goldTurn: 0, apTurn: 0, capHits: 0, turns: 0,
    railBattles: 0, railDecisive: 0, railDamage: 0, railRepair: 0,
    railDiscount: 0, marketCities: 0, stations: 0,
  };
}

function run(variant) {
  Math.random = mulberry32(seed);
  const agg = blank();
  for (const sc of scenarios) {
    const out = play(variant, sc);
    if (!out) continue;
    const { s, turns } = out;
    agg.n++; agg.rounds += s.round;
    if (s.winner === 'draw') agg.draw++;
    else if (s.winner === s.first) agg.firstWin++;
    else agg.secondWin++;
    for (const p of ['red', 'blue']) {
      const st = s.stats[p], pl = s.players[p];
      agg.actions += st.expand + st.attack + st.build + st.scout + st.industry;
      agg.expand += st.expand; agg.attack += st.attack; agg.build += st.build; agg.industry += st.industry;
      agg.railBattles += st.rail || 0;
      agg.railDecisive += st.railDecisive || 0;
      agg.railDamage += st.railDamage || 0;
      agg.railRepair += st.railRepair || 0;
      agg.railDiscount += st.railDiscount || 0;
      agg.goldEnd += pl.gold;
      agg.stations += Object.keys(s.fac).filter((id) => s.owner[id] === p && s.fac[id].tr).length;
      for (const id of s.g.ids) if (s.owner[id] === p && E.marketAccess(s, id) === 'market') agg.marketCities++;
    }
    agg.goldTurn += turns.gold.reduce((a, b) => a + b, 0);
    agg.apTurn += turns.ap.reduce((a, b) => a + b, 0);
    agg.capHits += turns.capHits;
    agg.turns += turns.gold.length;
  }
  return agg;
}

function pct(x) { return (x * 100).toFixed(1) + '%'; }
function print(label, a) {
  const n = Math.max(1, a.n), turns = Math.max(1, a.turns), per = (x) => (x / n / 2).toFixed(2);
  console.log(`\n== ${label} · ${a.n} 局 ==`);
  console.log(`先手 ${a.firstWin} / 后手 ${a.secondWin} / 平 ${a.draw}  平均回合 ${(a.rounds / n).toFixed(1)}`);
  console.log(`每方每局：扩张 ${per(a.expand)}  进攻 ${per(a.attack)}  建设 ${per(a.build)}  工业 ${per(a.industry)}  总行动 ${per(a.actions)}`);
  console.log(`金币：回合结束均 ${(a.goldTurn / turns).toFixed(1)}  终局均 ${(a.goldEnd / n / 2).toFixed(1)}  达上限 ${(a.capHits / turns * 100).toFixed(1)}%`);
  console.log(`行动点：回合结束剩余均 ${(a.apTurn / turns).toFixed(2)}`);
  console.log(`铁路：参战 ${per(a.railBattles)}  决胜 ${per(a.railDecisive)}  战损 ${per(a.railDamage)}  抢修 ${per(a.railRepair)}  工业折扣 ${per(a.railDiscount)}  站点 ${per(a.stations)}`);
  console.log(`市场接入工业城 ${per(a.marketCities)} 个/方`);
}

console.log(`V2.6/V2.7 同种子统计：${games} 局，seed=${seed}，跨海=${sea ? '开' : '关'}`);
const results = variants.map((v) => ({ v, a: run(v) }));
for (const { v, a } of results) print(v.label, a);
console.log('\n== 相对 V2.1 差值 ==');
const base = results[0].a;
for (const { v, a } of results.slice(1)) {
  const n = Math.max(1, base.n);
  console.log(`${v.label}: 先手胜率差 ${pct((a.firstWin - base.firstWin) / n)}  平均回合差 ${(a.rounds / Math.max(1, a.n) - base.rounds / n).toFixed(1)}  终局金币差 ${(a.goldEnd / Math.max(1, a.n) / 2 - base.goldEnd / n / 2).toFixed(1)}`);
}
