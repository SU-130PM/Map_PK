/**
 * 首都候选单挑测试：固定对手（默认合肥），逐城对局，输出候选城胜率。
 *   node scripts/capital-test.mjs [局数=30] [对手=合肥]
 * 规则由 RULES 环境变量覆盖；不启用 capitalPool 限制。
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
const games = +(process.argv[2] || 30);
const benchName = process.argv[3] || '合肥';
const rulesOverride = JSON.parse(process.env.RULES || '{}');
const graph = E.buildGraph(D, {});
const byShort = Object.fromEntries(D.regions.map((r) => [r.short, r.id]));
const names = ['北京', '上海', '广州', '深圳', '武汉', '成都', '西安', '昆明', '重庆', '济南', '合肥', '福州', '石家庄', '太原', '南昌', '徐州', '南京', '杭州', '郑州', '长沙', '洛阳', '宜昌', '襄阳', '贵阳', '兰州'];
const bench = byShort[benchName];

function play(a, b, first) {
  const rules = Object.assign(E.makeRules('v20'), rulesOverride, { capitalPool: false });
  const s = E.newGame(graph, { rules, first });
  const caps = { red: a, blue: b };
  for (const p of [first, E.OPP[first]]) if (!E.pickCapital(s, p, caps[p]).ok) return null;
  let guard = 0;
  while (s.phase === 'playing' && guard++ < 6000) {
    const p = s.current;
    if (s.mustChoose === p) { E.chooseCapital(s, p, AI.relocateCapital(s, p)); continue; }
    const act = AI.chooseAction(s, p, { noise: 0 });
    if (act.type === 'end') E.endPhase(s, p);
    else { const r = E.perform(s, p, act); if (!r.ok) E.endPhase(s, p); else if (r.autoEnd && s.phase === 'playing') E.endPhase(s, p); }
  }
  return s;
}

for (const nm of names) {
  if (nm === benchName) continue;
  const cand = byShort[nm];
  if (!cand) continue;
  let w = 0, n = 0;
  for (let i = 0; i < games; i++) {
    const first = i % 2 ? 'blue' : 'red';
    const s = play(cand, bench, first);
    if (!s) continue;
    n++;
    if (s.winner === 'draw') w += 0.5;
    else if (s.winner === 'red') w += 1;
  }
  console.log(`${nm}: ${n ? (w / n * 100).toFixed(1) : '—'}% (${n})`);
}
