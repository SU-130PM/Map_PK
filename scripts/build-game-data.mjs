/**
 * 生成游戏数据 data/game-data.js
 * - 输入：data/china-data.js（复制自 China_map_paint 的地级 TopoJSON，边界已拓扑清理）
 * - 邻接：由 TopoJSON 中“共享边界弧段”推导（只有真实线段接壤才算相邻，仅角点相接不算）
 * - 地形 / 省会 / 沿海 / 交通枢纽：由下方“数据表”预先配置（见 scripts/tables.mjs）
 * - 输出已投影（Albers 等积圆锥）的 SVG 路径，浏览器端无需再计算几何
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { assignAttributes, toCsv } from './city-attributes.mjs';
import { TERRAIN_DEFAULT, TERRAIN_OVERRIDE, PROVINCE_CAPITAL, COASTAL, HUBS, SHORT_NAMES, SEA_LINKS } from './tables.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const topojson = require(path.join(ROOT, 'vendor', 'topojson-client.min.js'));
globalThis.window = {};
new Function('window', fs.readFileSync(path.join(ROOT, 'data', 'china-data.js'), 'utf8'))(globalThis.window);
const D = globalThis.window.CHINA_MAP_DATA;

const topo = D.prefecturesTopo;
const objKey = Object.keys(topo.objects)[0];
const obj = topo.objects[objKey];

// ---------- 邻接（真实共享边界） ----------
const nbIdx = topojson.neighbors(obj.geometries);

// ---------- 投影 ----------
const R = Math.PI / 180;
const [phi1, phi2, phi0, lam0] = [25 * R, 47 * R, 0, 105 * R];
const n = (Math.sin(phi1) + Math.sin(phi2)) / 2;
const C = Math.cos(phi1) ** 2 + 2 * n * Math.sin(phi1);
const rho0 = Math.sqrt(C - 2 * n * Math.sin(phi0)) / n;
function albers(lon, lat) {
  const lam = lon * R, phi = lat * R;
  const rho = Math.sqrt(C - 2 * n * Math.sin(phi)) / n;
  const th = n * (lam - lam0);
  return [rho * Math.sin(th), -(rho0 - rho * Math.cos(th))];
}

// 解码 arcs -> 经纬度 -> 投影，并按弧段抽稀（端点保留，保证共享边界一致）
const { scale, translate } = topo.transform;
const raw = topo.arcs.map((arc) => {
  let x = 0, y = 0;
  return arc.map(([dx, dy]) => {
    x += dx; y += dy;
    return albers(x * scale[0] + translate[0], y * scale[1] + translate[1]);
  });
});
// 先求范围以确定像素缩放（排除三沙：纬度极低）
const SANSHA = new Set(obj.geometries.filter((g) => g.properties.name === '三沙市').map((g) => g.properties.code));
let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
// 通过要素重建来求范围
const unscaledTopo = { ...topo, transform: undefined, arcs: raw };
function featureOf(g, t) { return topojson.feature(t, { type: 'GeometryCollection', geometries: [g] }).features[0]; }
for (const g of obj.geometries) {
  if (SANSHA.has(g.properties.code)) continue;
  const f = featureOf(g, unscaledTopo);
  walk(f.geometry.coordinates, ([x, y]) => { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); });
}
const WIDTH = 1000;
const S = WIDTH / (maxX - minX);
const H = Math.ceil((maxY - minY) * S);
const EPS = 0.55;
const arcsPx = raw.map((arc) => {
  const pts = arc.map(([x, y]) => [(x - minX) * S, (y - minY) * S]);
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const l = out[out.length - 1];
    if (Math.hypot(pts[i][0] - l[0], pts[i][1] - l[1]) >= EPS) out.push(pts[i]);
  }
  if (pts.length > 1) out.push(pts[pts.length - 1]);
  return out;
});
const projTopo = { type: 'Topology', objects: topo.objects, arcs: arcsPx };

function walk(a, fn) { if (typeof a[0] === 'number') fn(a); else a.forEach((v) => walk(v, fn)); }
const f1 = (v) => Math.round(v * 10) / 10;
function pathOf(geom) {
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
  let d = '';
  for (const poly of polys) for (const ring of poly) {
    if (ring.length < 3) continue;
    d += 'M' + ring.map((p) => f1(p[0]) + ' ' + f1(p[1])).join('L') + 'Z';
  }
  return d;
}
function ringArea(r) { let a = 0; for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return a / 2; }
function inRing(p, r) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
  }
  return c;
}
function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l = dx * dx + dy * dy;
  let t = l ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}
function labelPoint(geom) {
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
  let best = null, bestA = -1;
  for (const p of polys) { const a = Math.abs(ringArea(p[0])); if (a > bestA) { bestA = a; best = p; } }
  const outer = best[0];
  const xs = outer.map((p) => p[0]), ys = outer.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  let bp = outer[0], bd = -1;
  const N = 18;
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
    const p = [x0 + ((x1 - x0) * i) / N, y0 + ((y1 - y0) * j) / N];
    if (!inRing(p, outer) || best.slice(1).some((h) => inRing(p, h))) continue;
    let d = 1e9;
    for (let k = 0; k < outer.length - 1; k++) d = Math.min(d, segDist(p, outer[k], outer[k + 1]));
    if (d > bd) { bd = d; bp = p; }
  }
  return { x: f1(bp[0]), y: f1(bp[1]), area: Math.round(bestA) };
}

// ---------- 区域属性 ----------
const shortName = (name) => {
  if (SHORT_NAMES[name]) return SHORT_NAMES[name];
  if (/特别行政区$/.test(name)) return name.replace(/特别行政区$/, '');
  if (/(自治县)$/.test(name)) return name.slice(0, 2) + '县';
  if (/林区$/.test(name)) return name.replace(/林区$/, '');
  if (/自治州$/.test(name)) return name.slice(0, 2) + '州';
  if (/(地区|市)$/.test(name)) return name.replace(/(地区|市)$/, '');
  return name; // 盟 等
};
const provinces = new Map();
const regions = obj.geometries.map((g, i) => {
  const p = g.properties;
  const feat = featureOf(g, projTopo);
  const lp = labelPoint(feat.geometry);
  const id = String(p.code);
  const provName = p.provinceName;
  const sn = shortName(p.name);
  const terrain = TERRAIN_OVERRIDE[p.name] ?? TERRAIN_OVERRIDE[sn] ?? TERRAIN_DEFAULT[provName] ?? 'plain';
  const muni = ['北京市', '天津市', '上海市', '重庆市'].includes(provName);
  const sar = ['台湾省', '香港特别行政区', '澳门特别行政区'].includes(provName);
  if (!provinces.has(String(p.provinceCode))) provinces.set(String(p.provinceCode), { id: String(p.provinceCode), name: provName, muni, sar });
  const isProvCap = muni || sar || PROVINCE_CAPITAL[provName] === sn;
  return {
    id, name: p.name, short: sn, pid: String(p.provinceCode), prov: provName,
    terrain, provCap: !!isProvCap,
    coast: COASTAL.has(sn),
    hub: HUBS.has(sn),
    center: p.center, direct: !!p.direct,
    d: pathOf(feat.geometry), lx: lp.x, ly: lp.y, area: lp.area,
    nb: [],
    kind: SANSHA.has(p.code) ? 'sansha' : sar ? 'sar' : 'normal',
  };
});
regions.forEach((r, i) => { r.nb = nbIdx[i].map((j) => regions[j].id).sort(); });
// 岛屿城市：数据中与大陆的接壤只是海域边界，移除陆地邻接（改由海运渡口连接）
for (const nm of ['舟山']) {
  const r = regions.find((x) => x.short === nm);
  for (const id of r.nb) { const o = regions.find((x) => x.id === id); o.nb = o.nb.filter((v) => v !== r.id); }
  r.nb = [];
}
const byShort = new Map(regions.map((r) => [r.short, r]));
const seaLinks = SEA_LINKS.map(([a, b]) => [byShort.get(a)?.id, byShort.get(b)?.id]).filter(([a, b]) => a && b);

// 省界网格线（省与省之间）
const provMesh = (() => {
  const mesh = topojson.mesh(projTopo, obj, (a, b) => a.properties.provinceCode !== b.properties.provinceCode);
  let d = '';
  for (const line of mesh.coordinates) d += 'M' + line.map((p) => f1(p[0]) + ' ' + f1(p[1])).join('L');
  return d;
})();
// 外轮廓（国界/海岸线）
const outline = (() => {
  const mesh = topojson.mesh(projTopo, obj, (a, b) => a === b);
  let d = '';
  for (const line of mesh.coordinates) d += 'M' + line.map((p) => f1(p[0]) + ' ' + f1(p[1])).join('L');
  return d;
})();

const { zones, pool } = assignAttributes(regions);
fs.writeFileSync(path.join(ROOT, 'data', 'city-attributes.csv'), toCsv(regions));
const dist = (f) => regions.filter((r) => r.kind === 'normal').reduce((m, r) => { const k = f(r); m[k] = (m[k] || 0) + 1; return m; }, {});
console.log('tier', dist((r) => 'T' + r.tier), 'E', dist((r) => r.attr.E), 'T', dist((r) => r.attr.T), 'D', dist((r) => r.attr.D), 'L', dist((r) => r.attr.L), 'S', dist((r) => r.attr.S));

// ---------- 校验与统计 ----------
const stats = { regions: regions.length, edges: regions.reduce((s, r) => s + r.nb.length, 0) / 2 };
const isolated = regions.filter((r) => r.nb.length === 0).map((r) => r.name);
const symErr = regions.filter((r) => r.nb.some((id) => !regions.find((x) => x.id === id).nb.includes(r.id)));
console.log(JSON.stringify({ ...stats, isolated, symErr: symErr.length, WIDTH, H }, null, 1));

const out = {
  meta: { generatedAt: new Date().toISOString(), source: D.meta.source, note: '邻接关系由地级边界共享弧段自动推导；地形/省会/沿海/枢纽见 scripts/tables.mjs。仅供游戏演示。' },
  width: WIDTH, height: H,
  provinces: [...provinces.values()],
  regions, seaLinks, provMesh, outline, zones, capitalPool: pool,
};
fs.writeFileSync(path.join(ROOT, 'data', 'game-data.js'), 'window.GAME_DATA=' + JSON.stringify(out) + ';\n');
fs.writeFileSync(path.join(ROOT, 'data', 'adjacency.json'), JSON.stringify(Object.fromEntries(regions.map((r) => [r.id, { name: r.name, province: r.prov, neighbors: r.nb }])), null, 1));
console.log('written', fs.statSync(path.join(ROOT, 'data', 'game-data.js')).size, 'bytes');

