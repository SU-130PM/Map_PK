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
import { TERRAIN_DEFAULT, TERRAIN_OVERRIDE, PROVINCE_CAPITAL, COASTAL, HUBS, SHORT_NAMES, SEA_LINKS, SEA_CURVES } from './tables.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const topojson = require(path.join(ROOT, 'vendor', 'topojson-client.min.js'));
globalThis.window = {};
new Function('window', fs.readFileSync(path.join(ROOT, 'data', 'china-data.js'), 'utf8'))(globalThis.window);
const D = globalThis.window.CHINA_MAP_DATA;
const TW_TOPO = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'taiwan-counties.topo.json'), 'utf8'));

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
// 泉州 / 福州：GeoAtlas 原数据中包含金门、马祖岛块，已由台湾省 22 县市中的金门县/连江县单独渲染，此处剔除底层重复岛块
const stripRingsInBox = (dStr, xMin, xMax, yMin, yMax) => dStr.split('Z').filter((seg) => {
  if (!seg) return false;
  const xs = seg.match(/[0-9.]+(?=\s)/g)?.map(Number) || [];
  const ys = seg.match(/(?<=\s)[0-9.]+/g)?.map(Number) || [];
  if (!xs.length || !ys.length) return false;
  return !(Math.min(...xs) >= xMin && Math.max(...xs) <= xMax && Math.min(...ys) >= yMin && Math.max(...ys) <= yMax);
}).map((s) => s + 'Z').join('');
for (const [nm, box] of [['泉州', [820, 827, 678, 684]], ['福州', [848, 854, 633, 643]]]) {
  const r = regions.find((x) => x.short === nm);
  if (r) r.d = stripRingsInBox(r.d, ...box);
}
// 台湾省：用 g0v/twgeojson 的 22 个县市边界替换单一省级单元（桃园按现行区划称桃园市）
const TW_INFO = {
  '台北市': { name: '台北市', short: '台北', terrain: 'hill', coast: false },
  '新北市': { name: '新北市', short: '新北', terrain: 'hill', coast: true },
  '桃園縣': { name: '桃园市', short: '桃园', terrain: 'hill', coast: true },
  '台中市': { name: '台中市', short: '台中', terrain: 'hill', coast: true },
  '台南市': { name: '台南市', short: '台南', terrain: 'plain', coast: true },
  '高雄市': { name: '高雄市', short: '高雄', terrain: 'hill', coast: true },
  '基隆市': { name: '基隆市', short: '基隆', terrain: 'hill', coast: true },
  '新竹市': { name: '新竹市', short: '新竹市', terrain: 'plain', coast: true },
  '嘉義市': { name: '嘉义市', short: '嘉义市', terrain: 'plain', coast: false },
  '新竹縣': { name: '新竹县', short: '新竹县', terrain: 'hill', coast: true },
  '苗栗縣': { name: '苗栗县', short: '苗栗', terrain: 'hill', coast: true },
  '彰化縣': { name: '彰化县', short: '彰化', terrain: 'plain', coast: true },
  '南投縣': { name: '南投县', short: '南投', terrain: 'mountain', coast: false },
  '雲林縣': { name: '云林县', short: '云林', terrain: 'plain', coast: true },
  '嘉義縣': { name: '嘉义县', short: '嘉义县', terrain: 'hill', coast: true },
  '屏東縣': { name: '屏东县', short: '屏东', terrain: 'hill', coast: true },
  '宜蘭縣': { name: '宜兰县', short: '宜兰', terrain: 'plain', coast: true },
  '花蓮縣': { name: '花莲县', short: '花莲', terrain: 'mountain', coast: true },
  '台東縣': { name: '台东县', short: '台东', terrain: 'mountain', coast: true },
  '澎湖縣': { name: '澎湖县', short: '澎湖', terrain: 'plain', coast: true },
  '金門縣': { name: '金门县', short: '金门', terrain: 'plain', coast: true },
  '連江縣': { name: '连江县', short: '连江', terrain: 'hill', coast: true },
};
let twOutlineD = '';
function buildTaiwanRegions(origTwD) {
  const twObj = TW_TOPO.objects.layer1;
  const features = topojson.feature(TW_TOPO, twObj).features;
  const nb = topojson.neighbors(twObj.geometries);
  const ids = features.map((f) => String(f.properties.COUNTYSN));
  const project = (a) => (typeof a[0] === 'number'
    ? (() => { const [x, y] = albers(a[0], a[1]); return [(x - minX) * S, (y - minY) * S]; })()
    : a.map(project));
  // 直接从 DataV GeoAtlas 原台湾省多边形提取钓鱼岛、黄尾屿、赤尾屿真实轮廓，与国界外轮廓 #outline 顶点 100% 严丝合缝
  const diaoyuRings = (origTwD || '').split('Z').filter((seg) => {
    const m = seg.match(/^M([0-9.]+)\s+([0-9.]+)/);
    return m && +m[1] > 915 && +m[2] > 610 && +m[2] < 660;
  }).map((seg) => seg + 'Z');
  const diaoyuD = diaoyuRings.join('');
  // 用 g0v/twgeojson 自身外轮廓替代 GeoAtlas 旧台湾/澎湖/金门/马祖海岸线，彻底消除小岛黑边错位
  const twOuter = topojson.mesh(TW_TOPO, twObj, (a, b) => a === b);
  twOutlineD = twOuter.coordinates.map((line) => 'M' + project(line).map((p) => f1(p[0]) + ' ' + f1(p[1])).join('L')).join('') + diaoyuD;
  return features.map((f, i) => {
    const info = TW_INFO[f.properties.COUNTYNAME];
    if (!info) throw new Error('未知台湾县市：' + f.properties.COUNTYNAME);
    const g = { type: f.geometry.type, coordinates: project(f.geometry.coordinates) };
    const lp = labelPoint(g);
    const reg = {
      id: ids[i], name: info.name, short: info.short, pid: '710000', prov: '台湾省',
      terrain: info.terrain, provCap: info.short === '台北', coast: info.coast, hub: HUBS.has(info.short),
      center: null, direct: false, d: pathOf(g) + (info.short === '宜兰' ? diaoyuD : ''), lx: lp.x, ly: lp.y, area: lp.area,
      nb: nb[i].map((j) => ids[j]).sort(), kind: 'sar',
    };
    if (info.short === '宜兰' && diaoyuRings.length) {
      reg.subLabels = [
        { text: '钓鱼岛', x: 924.3, y: 637.4 },
        { text: '赤尾屿', x: 945.6, y: 628.6 },
      ];
    }
    return reg;
  });
}
const twIdx = regions.findIndex((r) => r.pid === '710000');
if (twIdx < 0) throw new Error('找不到台湾省单元');
const origTwD = regions[twIdx].d;
regions.splice(twIdx, 1, ...buildTaiwanRegions(origTwD));
const byShort = new Map(regions.map((r) => [r.short, r]));
const seaLinks = SEA_LINKS.map(([a, b]) => [byShort.get(a)?.id, byShort.get(b)?.id]).filter(([a, b]) => a && b);
const seaCurves = SEA_CURVES.map(([a, b]) => [byShort.get(a)?.id, byShort.get(b)?.id]).filter(([a, b]) => a && b);

// ---------- 铁路：现实干线 -> 地图上的相邻区段 ----------
const railwayDefs = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'railways.json'), 'utf8'));
const railSegments = [];
const railways = railwayDefs.map((line) => {
  const ids = line.cities.map((name) => {
    const r = byShort.get(name);
    if (!r) throw new Error(`铁路 ${line.name} 找不到城市：${name}`);
    return r.id;
  });
  for (let i = 0; i < ids.length - 1; i++) {
    const a = regions.find((r) => r.id === ids[i]);
    const b = regions.find((r) => r.id === ids[i + 1]);
    if (!a.nb.includes(b.id)) throw new Error(`铁路 ${line.name} 区段不邻接：${a.short} -> ${b.short}`);
    railSegments.push({
      id: `${line.id}_${String(i + 1).padStart(3, '0')}`,
      railwayId: line.id,
      from: a.id,
      to: b.id,
      capacity: line.capacity,
      category: line.category,
    });
  }
  return Object.assign({}, line, { cities: ids });
});
fs.writeFileSync(path.join(ROOT, 'data', 'railway-segments.json'), JSON.stringify(railSegments, null, 2) + '\n');

// 省界网格线（省与省之间）
const provMesh = (() => {
  const mesh = topojson.mesh(projTopo, obj, (a, b) => a.properties.provinceCode !== b.properties.provinceCode);
  let d = '';
  for (const line of mesh.coordinates) d += 'M' + line.map((p) => f1(p[0]) + ' ' + f1(p[1])).join('L');
  return d;
})();
// 外轮廓（国界/海岸线）：排除 GeoAtlas 旧台湾省及金门/马祖重复孤岛，改由 twgeojson 外轮廓 + 钓鱼岛轮廓无缝拼接
const outline = (() => {
  const mesh = topojson.mesh(projTopo, obj, (a, b) => a === b && String(a.properties.provinceCode) !== '710000');
  const inDupIslet = (line) => {
    if (!line.length) return false;
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const [x, y] of line) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const isKinmen = x0 >= 818 && x1 <= 828 && y0 >= 677 && y1 <= 685;
    const isMatsu = x0 >= 847 && x1 <= 854 && y0 >= 632 && y1 <= 644;
    return isKinmen || isMatsu;
  };
  let d = '';
  for (const line of mesh.coordinates) {
    if (inDupIslet(line)) continue;
    d += 'M' + line.map((p) => f1(p[0]) + ' ' + f1(p[1])).join('L');
  }
  return d + twOutlineD;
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
  meta: { generatedAt: new Date().toISOString(), source: D.meta.source, note: '邻接关系由地级边界共享弧段自动推导；地形/省会/沿海/枢纽见 scripts/tables.mjs；台湾省为 22 个县市（边界来自 g0v/twgeojson 的简化 TopoJSON）。仅供游戏演示。' },
  width: WIDTH, height: H,
  provinces: [...provinces.values()],
  regions, seaLinks, seaCurves, provMesh, outline, zones, capitalPool: pool,
  railways, railSegments,
};
fs.writeFileSync(path.join(ROOT, 'data', 'game-data.js'), 'window.GAME_DATA=' + JSON.stringify(out) + ';\n');
fs.writeFileSync(path.join(ROOT, 'data', 'adjacency.json'), JSON.stringify(Object.fromEntries(regions.map((r) => [r.id, { name: r.name, province: r.prov, neighbors: r.nb }])), null, 1));
console.log('written', fs.statSync(path.join(ROOT, 'data', 'game-data.js')).size, 'bytes');

