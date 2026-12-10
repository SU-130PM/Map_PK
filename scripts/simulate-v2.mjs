/**
 * V2.0 城市特色规则的平衡性模拟：
 *   node scripts/simulate-v2.mjs [局数=300] [preset=v20] [sea=0|1]
 * 每局随机从“竞技首都池”给双方各分配一个首都、随机分配 AI 风格（均衡/经济/进攻/防守），
 * 并轮换先后手，统计首都胜率、路线胜率、风格胜率、战斗与经济指标。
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

const games = +(process.argv[2] || 300);
const preset = process.argv[3] || 'v20';
const sea = process.argv[4] === '1';
const STYLES = {
  balanced: {},
  econ: { econ: 1.7, tr: 1.2, atk: 0.8 },
  rush: { atk: 1.9, exp: 1.1, econ: 0.7, def: 0.7 },
  turtle: { def: 1.8, atk: 0.5, tr: 1.3 },
};
const styleNames = Object.keys(STYLES);
const graph = E.buildGraph(D, { sea });
const R = Object.fromEntries(D.regions.map((r) => [r.id, r]));
const pool = D.capitalPool;
const routeName = { east: '东部经济', central: '中部交通', west: '西部防御' };
const rnd = (n) => Math.floor(Math.random() * n);

const rulesOverride = JSON.parse(process.env.RULES || '{}');
const mk = () => Object.assign(E.makeRules(preset), rulesOverride);
function play(first, ca, cb, sa, sb) {
  const s = E.newGame(graph, { rules: mk(), first });
  const caps = { red: ca, blue: cb };
  // 先手先选
  for (const p of [first, E.OPP[first]]) { const r = E.pickCapital(s, p, caps[p]); if (!r.ok) return null; }
  const style = { red: sa, blue: sb };
  let guard = 0;
  while (s.phase === 'playing' && guard++ < 6000) {
    const p = s.current;
    if (s.mustChoose === p) { E.chooseCapital(s, p, AI.relocateCapital(s, p)); continue; }
    const a = AI.chooseAction(s, p, STYLES[style[p]]);
    if (a.type === 'end') E.endPhase(s, p);
    else { const r = E.perform(s, p, a); if (!r.ok) E.endPhase(s, p); else if (r.autoEnd && s.phase === 'playing') E.endPhase(s, p); }
  }
  return s;
}

const byCap = {}, byRoute = {}, byStyle = {}, agg = { firstWin: 0, secondWin: 0, draw: 0, rounds: 0, att: 0, attWin: 0, reasons: {}, margin: 0, income: 0, builds: 0, expands: 0, n: 0, terr: 0, scoreS2: 0, scoreS3: 0 };
const bump = (m, k, w) => { const o = (m[k] = m[k] || { g: 0, w: 0 }); o.g++; o.w += w; };
const t0 = Date.now();
for (let i = 0; i < games; i++) {
  const first = i % 2 ? 'blue' : 'red';
  let a, b; do { a = pool[rnd(pool.length)]; b = pool[rnd(pool.length)]; } while (a.id === b.id || E.distance(graph, a.id, b.id, 2) < 3);
  const sa = styleNames[rnd(4)], sb = styleNames[rnd(4)];
  const s = play(first, a.id, b.id, sa, sb);
  if (!s) { i--; continue; }
  const res = { red: a, blue: b }; // 红方用 a，蓝方用 b
  const caps = { red: a, blue: b }; const sty = { red: sa, blue: sb };
  for (const p of ['red', 'blue']) {
    const w = s.winner === 'draw' ? 0.5 : s.winner === p ? 1 : 0;
    bump(byCap, R[caps[p].id].short, w); bump(byRoute, routeName[caps[p].route], w); bump(byStyle, sty[p], w);
    agg.income += s.players[p].income || 0; agg.builds += s.stats[p].build; agg.expands += s.stats[p].expand; agg.att += s.stats[p].attack; agg.attWin += s.stats[p].attackWin;
    agg.scoreS2 += s.players[p].s2; agg.scoreS3 += s.players[p].s3; agg.terr += E.territory(s, p);
  }
  if (s.winner === 'draw') agg.draw++; else if (s.winner === s.first) agg.firstWin++; else agg.secondWin++;
  const key = s.reason.replace(/[（(].*$/, '').replace(/\d+ 回合结束，/, '回合结束·');
  agg.reasons[key] = (agg.reasons[key] || 0) + 1; agg.rounds += s.round; agg.margin += Math.abs(E.total(s, 'red') - E.total(s, 'blue')); agg.n++;
}
const pct = (o) => ((o.w / o.g) * 100).toFixed(1) + '% (' + o.g + ')';
const n = agg.n;
console.log(`\n== ${E.PRESETS[preset].label}  ${n} 局  ${((Date.now() - t0) / 1000).toFixed(0)}s  可参与 ${graph.ids.length} ==`);
console.log(`先手胜 ${agg.firstWin} / 后手胜 ${agg.secondWin} / 平 ${agg.draw}    结束方式`, agg.reasons);
console.log(`平均回合 ${(agg.rounds / n).toFixed(1)}  平均分差 ${(agg.margin / n).toFixed(1)}  每方平均领土 ${(agg.terr / n / 2).toFixed(1)}  区域分 ${(agg.scoreS2 / n / 2).toFixed(1)}  战略分 ${(agg.scoreS3 / n / 2).toFixed(1)}`);
console.log(`每方每局：扩张 ${(agg.expands / n / 2).toFixed(1)}  建设 ${(agg.builds / n / 2).toFixed(1)}  进攻 ${(agg.att / n / 2).toFixed(2)}（成功率 ${agg.att ? ((agg.attWin / agg.att) * 100).toFixed(0) : 0}%）  终局收入 ${(agg.income / n / 2).toFixed(1)}`);
console.log('按首都胜率：', Object.fromEntries(Object.entries(byCap).map(([k, v]) => [k, pct(v)])));
console.log('按路线胜率：', Object.fromEntries(Object.entries(byRoute).map(([k, v]) => [k, pct(v)])));
console.log('按 AI 风格胜率：', Object.fromEntries(Object.entries(byStyle).map(([k, v]) => [k, pct(v)])));
