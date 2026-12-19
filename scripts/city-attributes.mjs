/** 统一公式：现实分档（city-tables）+ 地理（地形/邻接）→ 六维属性、城市等级、特殊标签 */
import * as T from './city-tables.mjs';

const clamp = (v, a = 0, b = 5) => Math.max(a, Math.min(b, Math.round(v)));
const has = (arr, x) => arr.includes(x);

export function assignAttributes(regions) {
  const byId = Object.fromEntries(regions.map((r) => [r.id, r]));
  for (const r of regions) {
    const sn = r.short; const prov = r.prov;
    // 经济
    let E = T.ECON[sn];
    if (E === undefined) E = r.provCap ? 3 : (T.ECON_PROVINCE_DEFAULT[prov] ?? 1);
    if (r.direct && E > 1 && !r.provCap && !T.ECON[sn]) E = 1;
    // 人口
    let P = T.POP[sn];
    if (P === undefined) P = T.POP_PROVINCE_DEFAULT[prov] ?? 2;
    if (P === undefined) P = 2;
    // 防御
    let D = { plain: 1, hill: 2, mountain: 3, plateau: 4 }[r.terrain];
    if (has(T.BARRIER_PLUS, sn)) D += 1;
    if (has(T.WATER_BARRIER, sn)) D += 1;
    D = clamp(D);
    // 交通
    let Tr = 1;
    if (r.hub) Tr += 2;
    if (r.provCap) Tr += 1;
    if (has(T.PORTS, sn)) Tr += 1;
    if (has(T.MEGA_RAIL, sn)) Tr += 1;
    if (has(T.DENSE_NET, prov)) Tr += 1;
    if (has(T.SPARSE_NET, prov)) Tr -= 1;
    if (r.terrain === 'mountain' || r.terrain === 'plateau') Tr -= 1;
    if (r.nb.length >= 7) Tr += 1;
    Tr = clamp(Tr);
    if (r.provCap) Tr = Math.max(Tr, 1);
    // 后勤
    let Lg = { plain: 4, hill: 3, mountain: 2, plateau: 1 }[r.terrain];
    if (Tr >= 4) Lg += 1;
    if (r.provCap && r.terrain === 'plateau') Lg += 1; // 河谷中心，条件略好
    if (has(T.SPARSE_NET, prov) && Tr <= 1) Lg -= 1;
    Lg = clamp(Lg);
    // 战略
    let S = (r.provCap ? 3 : 1) + (E >= 4 ? 1 : 0) + (Tr >= 4 ? 1 : 0) + (r.hub ? 1 : 0) + (sn === '北京' ? 1 : 0);
    S = clamp(S);
    r.attr = { E: clamp(E), D, T: Tr, P: clamp(P), S, L: Lg };
  }
  // 城市等级：T4 手工，其余按综合分位数
  const base = regions.filter((r) => r.kind !== 'sansha');
  const score = (r) => r.attr.E * 1.2 + r.attr.T + r.attr.S + r.attr.P * 0.5;
  const sorted = base.slice().sort((a, b) => score(b) - score(a));
  const n = sorted.length;
  sorted.forEach((r, i) => { r.tier = i < n * 0.1 ? 3 : i < n * 0.38 ? 2 : 1; });
  for (const r of regions) { if (r.tier === undefined) r.tier = 1; if (has(T.TIER4, r.short)) r.tier = 4; }
  // 特殊标签：预先配置，受槽位限制；有标签的 T1 提升为 T2
  for (const r of regions) {
    const want = T.TRAIT_PRIORITY.filter((k) => has(T.TRAITS[k], r.short));
    if (want.length && r.tier === 1) r.tier = 2;
    const slots = T.SLOTS[r.tier];
    r.traits = want.slice(0, Math.min(2, slots));
    r.capacity = T.CAPACITY[r.tier];
    r.port = T.PORT_LEVEL[r.short] || 0;
    r.attr.I = T.INDUSTRY[r.short] ?? (T.INDUSTRY_DEFAULT_BY_TIER[r.tier] ?? 0);
    r.res = ['energy', 'steel', 'grain', 'rare'].find((k) => has(T.RESOURCES[k], r.short)) || null;
  }
  // 地图连接度（隐藏属性，仅供展示与 AI 参考）
  for (const r of regions) r.deg = r.nb.length;
  // 战略区域
  const byShort = new Map(regions.map((r) => [r.short, r]));
  const zones = T.ZONES.map((z) => ({ id: z.id, name: z.name, members: z.members.map((m) => byShort.get(m)?.id).filter(Boolean) }));
  const pool = Object.entries(T.CAPITAL_POOL).flatMap(([route, names]) => names.map((nm) => ({ id: byShort.get(nm).id, route })));
  return { zones, pool };
}

export function toCsv(regions) {
  const head = 'id,名称,省份,地形,经济E,防御D,交通T,人口P,战略S,后勤L,工业I,等级,港口,标签,建设容量,邻接数';
  const rows = regions.map((r) => [r.id, r.name, r.prov, r.terrain, r.attr.E, r.attr.D, r.attr.T, r.attr.P, r.attr.S, r.attr.L, r.attr.I, 'T' + r.tier, r.port, r.traits.join('|'), r.capacity, r.deg].join(','));
  return '\ufeff' + [head, ...rows].join('\n');
}
