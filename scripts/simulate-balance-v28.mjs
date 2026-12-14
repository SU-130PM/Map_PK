/**
 * V2.8 分阶段对照：
 *   node scripts/simulate-balance-v28.mjs [局数=50] [seed=20261213] [sea=1]
 *
 * V2.6 基线 / V2.8-A 防御 / V2.8-B 防御+工业 / V2.8-C 完整。
 * 同一场景与同一随机种子；每局统计金币、AP、防御、工业与动员。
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

const games = +(process.argv[2] || 50);
const seed = +(process.argv[3] || 20261213);
const sea = process.argv[4] !== '0';
const graph = E.buildGraph(D, { sea });
const R = Object.fromEntries(D.regions.map((r) => [r.id, r]));

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const OLD_CITY_COST = {
  attack: { ap: 2, gold: 3 }, fort: { ap: 1, gold: 3 }, fortress: { ap: 2, gold: 7 },
  commerce: { ap: 2, gold: 5 }, transport: { ap: 2, gold: 4 }, develop: { ap: 1, gold: 2 },
};
function rules28(kind) {
  const r = E.makeRules('v28');
  if (kind !== 'C') {
    r.cityCost = JSON.parse(JSON.stringify(OLD_CITY_COST));
    r.industryBaseCost = 5;
    r.railRepairCost = { ap: 1, gold: 2 };
    r.cityIncomeCap = 15;
    r.goldCap = 25;
  }
  if (kind === 'A') { r.industrySiege = false; r.mobilize = false; }
  if (kind === 'B') { r.mobilize = false; }
  return r;
}
const VARIANTS = [
  { key: 'v26', label: 'V2.6 基线', make: () => E.makeRules('v26') },
  { key: 'v28a', label: 'V2.8-A 防御', make: () => rules28('A') },
  { key: 'v28b', label: 'V2.8-B 防御+工业', make: () => rules28('B') },
  { key: 'v28c', label: 'V2.8-C 完整', make: () => rules28('C') },
];

const STYLES = {
  balanced: {},
  econ: { econ: 1.7, tr: 1.2, atk: 0.8 },
  rush: { atk: 1.9, exp: 1.1, econ: 0.7, def: 0.7 },
  turtle: { def: 1.8, atk: 0.5, tr: 1.3 },
};
const styleNames = Object.keys(STYLES);
const pool = D.capitalPool;
const rnd = (n) => Math.floor(Math.random() * n);

Math.random = mulberry32(seed);
const scenarios = [];
for (let i = 0; i < games; i++) {
  const first = i % 2 ? 'blue' : 'red';
  let a, b;
  do { a = pool[rnd(pool.length)]; b = pool[rnd(pool.length)]; }
  while (a.id === b.id || E.distance(graph, a.id, b.id, 2) < 3);
  scenarios.push({
    first, red: a.id, blue: b.id,
    styles: { red: styleNames[rnd(styleNames.length)], blue: styleNames[rnd(styleNames.length)] },
  });
}

function play(variant, sc) {
  Math.random = mulberry32(seed);
  const s = E.newGame(graph, { rules: variant.make(), first: sc.first });
  for (const p of [sc.first, sc.first === 'red' ? 'blue' : 'red']) {
    if (!E.pickCapital(s, p, sc[p]).ok) return null;
  }
  const turns = { gold: [], ap: [], capHits: 0 };
  const origEnd = E.endPhase;
  E.endPhase = (state, p) => {
    const pl = state.players[p];
    turns.gold.push(pl.gold); turns.ap.push(pl.ap);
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
  } finally { E.endPhase = origEnd; }
  return { s, turns };
}

function blank() {
  return {
    n: 0, firstWin: 0, secondWin: 0, draw: 0, rounds: 0,
    actions: 0, attack: 0, attackWin: 0, industry: 0, build: 0,
    goldEnd: 0, goldTurn: 0, apTurn: 0, capHits: 0, turns: 0,
    industryCost: 0, industryDiscountSaved: 0, industrySiegeResisted: 0,
    threshold3: 0, threshold5: 0, mobilize: 0,
    railBattles: 0, railDecisive: 0, railDamage: 0, railRepair: 0,
    fortCaptured: 0, fortressCaptured: 0, fortAtEnd: 0, fortressAtEnd: 0,
  };
}

function run(variant) {
  const agg = blank();
  for (const sc of scenarios) {
    const out = play(variant, sc); if (!out) continue;
    const { s, turns } = out; agg.n++; agg.rounds += s.round;
    if (s.winner === 'draw') agg.draw++;
    else if (s.winner === s.first) agg.firstWin++;
    else agg.secondWin++;
    for (const p of ['red', 'blue']) {
      const st = s.stats[p], pl = s.players[p];
      agg.actions += st.expand + st.attack + st.build + st.scout + st.industry;
      agg.attack += st.attack; agg.attackWin += st.attackWin;
      agg.industry += st.industry; agg.build += st.build;
      agg.industryCost += st.industryCost || 0;
      agg.industryDiscountSaved += st.industryDiscountSaved || 0;
      agg.industrySiegeResisted += st.industrySiegeResisted || 0;
      agg.threshold3 += st.industryThreshold3 || 0;
      agg.threshold5 += st.industryThreshold5 || 0;
      agg.mobilize += st.mobilize || 0;
      agg.railBattles += st.rail || 0; agg.railDecisive += st.railDecisive || 0;
      agg.railDamage += st.railDamage || 0; agg.railRepair += st.railRepair || 0;
      agg.goldEnd += pl.gold;
      for (const id of s.g.ids) if (s.owner[id] === p) {
        if (s.level[id] === 1) agg.fortAtEnd++;
        if (s.level[id] >= 2) agg.fortressAtEnd++;
      }
    }
    agg.goldTurn += turns.gold.reduce((a, b) => a + b, 0);
    agg.apTurn += turns.ap.reduce((a, b) => a + b, 0);
    agg.capHits += turns.capHits;
    agg.turns += turns.gold.length;
  }
  return agg;
}

function pct(x) { return (x * 100).toFixed(1) + '%'; }
function print(v, a) {
  const n = Math.max(1, a.n), t = Math.max(1, a.turns), per = (x) => (x / n / 2).toFixed(2);
  console.log(`\n== ${v.label} · ${a.n} 局 ==`);
  console.log(`先手 ${a.firstWin} / 后手 ${a.secondWin} / 平 ${a.draw}  平均回合 ${(a.rounds / n).toFixed(1)}`);
  console.log(`每方每局：进攻 ${per(a.attack)}（成功 ${a.attack ? pct(a.attackWin / a.attack) : '—'}）  建设 ${per(a.build)}  工业化 ${per(a.industry)}  总行动 ${per(a.actions)}`);
  console.log(`金币：回合结束均 ${(a.goldTurn / t).toFixed(1)}  终局均 ${(a.goldEnd / n / 2).toFixed(1)}  达上限 ${(a.capHits / t * 100).toFixed(1)}%`);
  console.log(`AP：回合结束剩余均 ${(a.apTurn / t).toFixed(2)}  战备动员 ${per(a.mobilize)} 次/方`);
  console.log(`工业：投入 ${per(a.industryCost)} 金  折扣节省 ${per(a.industryDiscountSaved)} 金  围攻抵抗 ${per(a.industrySiegeResisted)} 次  I3 ${per(a.threshold3)}  I5 ${per(a.threshold5)}`);
  console.log(`铁路：参战 ${per(a.railBattles)}  决胜 ${per(a.railDecisive)}  战损 ${per(a.railDamage)}  抢修 ${per(a.railRepair)}`);
  console.log(`终局工事 ${per(a.fortAtEnd)}  要塞 ${per(a.fortressAtEnd)}`);
}

console.log(`V2.8 分阶段对照：${games} 局，seed=${seed}，跨海=${sea ? '开' : '关'}`);
for (const v of VARIANTS) print(v, run(v));
