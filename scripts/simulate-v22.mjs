/**
 * V2.2 工业原型对照模拟：
 *   node scripts/simulate-v22.mjs [每版本局数=200] [sea=0|1]
 *
 * 同一批开局脚本分别跑 V2.1 与 V2.2，比较：
 * - 先后手 / 结束方式 / 回合数
 * - 行动数、建设数、工业化项目数
 * - 经济转化效率 R_e = 有效行动 / (累计收入 + 起始金币)
 * - 胜者/败者的 E/I/T/L 终局均值
 * - 首都所在战略区域胜率
 *
 * 注意：V2.2 同时包含“工业折扣”和“高 E 产出封顶 2”，
 * 因此结果不能单独归因于工业；后续需拆开关闭 economy 项再测。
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
const sea = process.argv[3] === '1';
const graph = E.buildGraph(D, { sea });
const R = Object.fromEntries(D.regions.map((r) => [r.id, r]));
const byShort = Object.fromEntries(D.regions.map((r) => [r.short, r.id]));
const STYLES = {
  balanced: {},
  econ: { econ: 1.7, tr: 1.2, atk: 0.8 },
  rush: { atk: 1.9, exp: 1.1, econ: 0.7, def: 0.7 },
  turtle: { def: 1.8, atk: 0.5, tr: 1.3 },
};
const styleNames = Object.keys(STYLES);
const rnd = (n) => Math.floor(Math.random() * n);
const pool = D.capitalPool;
const VARIANTS = [
  { key: 'v21', label: 'V2.1 基线', make: () => E.makeRules('v21') },
  { key: 'industry', label: '仅工业（折扣+工业化）', make: () => { const r = E.makeRules('v21'); r.industry = true; return r; } },
  { key: 'economy', label: '仅经济产出封顶', make: () => { const r = E.makeRules('v21'); r.economyCap = true; return r; } },
  { key: 'both', label: 'V2.2 工业 + 经济封顶', make: () => E.makeRules('v22') },
  { key: 'v23', label: 'V2.3 铁路预览', make: () => E.makeRules('v23') },
  { key: 'v24', label: 'V2.4 铁路抢修预览', make: () => E.makeRules('v24') },
  { key: 'v26', label: 'V2.6 铁路网络预览', make: () => E.makeRules('v26') },
  { key: 'v27', label: 'V2.7 市场网络预览', make: () => E.makeRules('v27') },
];

function zoneOf(id) {
  const zs = (D.zones || []).filter((z) => z.members.includes(id));
  return zs.length ? zs.map((z) => z.name).join('/') : '其他';
}
function weightedAttrs(s, p) {
  const out = { E: 0, I: 0, T: 0, L: 0, n: 0 };
  for (const id of s.g.ids) {
    if (s.owner[id] !== p) continue;
    const r = R[id], f = s.fac[id], a = r.attr;
    out.E += a.E; out.I += Math.min(5, a.I + (f.ind || 0)); out.T += a.T; out.L += a.L; out.n++;
  }
  const n = Math.max(1, out.n);
  return { E: out.E / n, I: out.I / n, T: out.T / n, L: out.L / n };
}
function play(variant, sc) {
  const rules = variant.make();
  const s = E.newGame(graph, { rules, first: sc.first });
  for (const p of [sc.first, sc.first === 'red' ? 'blue' : 'red']) {
    if (!E.pickCapital(s, p, sc[p]).ok) return null;
  }
  let guard = 0;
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
  return s;
}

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

function blank() {
  return {
    n: 0, firstWin: 0, secondWin: 0, draw: 0, rounds: 0,
    expand: 0, attack: 0, attackWin: 0, build: 0, industry: 0, scout: 0,
    incomeTotal: 0, actions: 0, railBattles: 0, railDecisive: 0, stations: 0, railGames: 0,
    railDamage: 0, railRepair: 0, railDiscount: 0, marketCities: 0,
    indSum: 0, indCities: 0, gamesWithIndustry: 0,
    winAttrs: { E: 0, I: 0, T: 0, L: 0, n: 0 },
    loseAttrs: { E: 0, I: 0, T: 0, L: 0, n: 0 },
    reasons: {}, zones: {},
  };
}
function addAttr(dst, a) { for (const k of ['E', 'I', 'T', 'L']) dst[k] += a[k]; dst.n++; }

function runVariant(variant) {
  const agg = blank();
  for (const sc of scenarios) {
    const s = play(variant, sc);
    if (!s) continue;
    agg.n++;
    agg.rounds += s.round;
    if (s.winner === 'draw') agg.draw++;
    else if (s.winner === s.first) agg.firstWin++;
    else agg.secondWin++;
    agg.reasons[s.reason.replace(/[（(].*$/, '').replace(/\d+ 回合结束，/, '回合结束·')] =
      (agg.reasons[s.reason.replace(/[（(].*$/, '').replace(/\d+ 回合结束，/, '回合结束·')] || 0) + 1;

    for (const p of ['red', 'blue']) {
      const st = s.stats[p];
      agg.expand += st.expand; agg.attack += st.attack; agg.attackWin += st.attackWin;
      agg.build += st.build; agg.industry += st.industry; agg.scout += st.scout;
      agg.actions += st.expand + st.attack + st.build + st.scout;
      agg.incomeTotal += s.players[p].incomeTotal || 0;
      agg.railBattles += st.rail || 0;
      agg.railDecisive += st.railDecisive || 0;
      agg.railDamage += st.railDamage || 0;
      agg.railRepair += st.railRepair || 0;
      agg.railDiscount += st.railDiscount || 0;
      for (const id of s.g.ids) if (s.owner[id] === p && E.marketAccess(s, id) === 'market') agg.marketCities++;
      for (const id of s.g.ids) if (s.owner[id] === p) agg.stations += (s.fac[id].tr || 0);
      const attrs = weightedAttrs(s, p);
      const w = s.winner === 'draw' ? 0.5 : s.winner === p ? 1 : 0;
      if (w >= 0.5) addAttr(agg.winAttrs, attrs); else addAttr(agg.loseAttrs, attrs);
      const cap = R[s.players[p].capital];
      if (cap) {
        const z = zoneOf(cap.id);
        const o = (agg.zones[z] = agg.zones[z] || { n: 0, w: 0 });
        o.n++; o.w += w;
      }
    }
    if ((s.stats.red.rail || 0) + (s.stats.blue.rail || 0) > 0) agg.railGames++;
    let any = false, sum = 0, cities = 0;
    for (const id of s.g.ids) {
      const f = s.fac[id];
      if (f && f.ind > 0) { any = true; sum += f.ind; cities++; }
    }
    if (any) agg.gamesWithIndustry++;
    agg.indSum += sum; agg.indCities += cities;
  }
  return agg;
}

function pct(x) { return (x * 100).toFixed(1) + '%'; }
function statsLabel(variant, agg) {
  const n = Math.max(1, agg.n);
  const avg = (v) => (v / n).toFixed(1);
  const per = (v) => (v / n / 2).toFixed(2);
  const attr = (o) => o.n ? `E${(o.E / o.n).toFixed(2)} I${(o.I / o.n).toFixed(2)} T${(o.T / o.n).toFixed(2)} L${(o.L / o.n).toFixed(2)}` : '—';
  const re = agg.actions / Math.max(1, agg.incomeTotal + 6 * agg.n * 2);
  console.log(`\n== ${variant.label} · ${agg.n} 局 ==`);
  console.log(`先手 ${agg.firstWin} / 后手 ${agg.secondWin} / 平 ${agg.draw}  平均回合 ${(agg.rounds / n).toFixed(1)}`);
  console.log(`每方每局：扩张 ${per(agg.expand)}  建设 ${per(agg.build)}  工业化 ${per(agg.industry)}  进攻 ${per(agg.attack)}（成功 ${agg.attack ? pct(agg.attackWin / agg.attack) : '—'}）`);
  console.log(`铁路：参战 ${per(agg.railBattles)} 次/方  站点 ${per(agg.stations)} 个/方  对局 ${agg.railGames}/${agg.n}`);
  console.log(`铁路决胜 ${per(agg.railDecisive)} 次/方  战损 ${per(agg.railDamage)} 段/方  抢修 ${per(agg.railRepair)} 段/方`);
  console.log(`铁路工业折扣生效 ${per(agg.railDiscount)} 次/方`);
  console.log(`市场接入工业城 ${per(agg.marketCities)} 个/方`);
  console.log(`经济转化 R_e ≈ ${re.toFixed(2)}（行动/累计收入）  终局工业项目 ${agg.indSum}  有工业城市 ${agg.indCities}  出现工业的对局 ${agg.gamesWithIndustry}/${agg.n}`);
  console.log(`胜者属性 ${attr(agg.winAttrs)}   败者属性 ${attr(agg.loseAttrs)}`);
  console.log('结束方式', agg.reasons);
  console.log('首都区域胜率', Object.fromEntries(Object.entries(agg.zones).map(([k, v]) => [k, `${pct(v.w / v.n)} (${v.n})`])));
}

console.log(`V2.2 分项对照：${games} 局/版本，跨海=${sea ? '开' : '关'}`);
const results = VARIANTS.map((v) => ({ v, agg: runVariant(v) }));
for (const { v, agg } of results) statsLabel(v, agg);
const base = results[0].agg;
const delta = (a, b) => (a - b);
console.log('\n== 差值（相对 V2.1 基线）==');
for (const { v, agg } of results.slice(1)) {
  const n = Math.max(1, agg.n);
  console.log(`\n${v.label}`);
  console.log(`先手胜率 ${pct(delta(agg.firstWin, base.firstWin) / Math.max(1, base.n))}  平均回合 ${delta(agg.rounds / n, base.rounds / Math.max(1, base.n)).toFixed(1)}`);
  console.log(`每方工业化 ${delta(agg.industry / n / 2, base.industry / Math.max(1, base.n) / 2).toFixed(2)}  进攻 ${delta(agg.attack / n / 2, base.attack / Math.max(1, base.n) / 2).toFixed(2)}  建设 ${delta(agg.build / n / 2, base.build / Math.max(1, base.n) / 2).toFixed(2)}`);
  console.log(`胜者 I ${delta(agg.winAttrs.I / Math.max(1, agg.winAttrs.n), base.winAttrs.I / Math.max(1, base.winAttrs.n)).toFixed(2)}  败者 I ${delta(agg.loseAttrs.I / Math.max(1, agg.loseAttrs.n), base.loseAttrs.I / Math.max(1, base.loseAttrs.n)).toFixed(2)}`);
}
