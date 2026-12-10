/**
 * 山河对弈 · 规则引擎（纯逻辑，无 DOM，可在浏览器与 Node 中运行）
 * 地图颜色只是游戏状态的渲染结果，所有规则判断都在这里。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Engine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const OPP = { red: 'blue', blue: 'red' };
  const PNAME = { red: '红方', blue: '蓝方' };
  const TERRAIN_NAME = { plain: '平原', hill: '丘陵', mountain: '山地', plateau: '高原' };

  // ------------------------------------------------------------------ 规则参数
  const BASE_RULES = {
    rounds: 30, ap: 3, startGold: 5, goldCap: 15,
    baseIncome: 2, territoryIncomeCap: 5, capitalIncome: 2,
    cost: { expand: { ap: 1, gold: 1 }, attack: { ap: 2, gold: 2 }, build: { ap: 1, gold: 2 }, scout: { ap: 1, gold: 1 } },
    maxLevel: 3, capitalLevel: 2,
    baseAtk: 3, baseDef: 3, supportCap: 2, atkSupportCap: 2,
    terrain: { plain: 0, hill: 1, mountain: 2, plateau: 2 },
    provinceRatio: 0.6, provinceGold: 1, provinceScore: 1,
    pointsProvCap: 2, pointsCoast: 1, pointsHub: 2, pointsCapitalCapture: 5, pointsCapitalLoss: 5,
    winTerritoryRatio: 0.6, leadDiff: 25, leadRounds: 3,
    capitalMinDistance: 3,
    siege: false, siegeBonus: 1,
    secondMoverAp: 0, comebackDiff: 0, comebackAp: 1,
    // ---- V2.0 城市特色规则（city=true 时启用）
    city: false, capitalPool: false,
    cityBaseIncome: 3, cityOutputCap: 8, cityIncomeCap: 15, expandLogisticsExtra: 1,
    zoneRatio: 0.6, zonePoints: 1,
    cityCost: { fort: { ap: 1, gold: 3 }, fortress: { ap: 2, gold: 6 }, commerce: { ap: 2, gold: 4 }, transport: { ap: 2, gold: 4 }, develop: { ap: 1, gold: 1 } },
  };
  const PRESETS = {
    v10: { label: 'V1.0 原始规则', desc: '严格按《山河对弈》V1.0 文档执行。', rules: {} },
    v11: { label: 'V1.1 包围修正', desc: '在 V1.0 基础上：进攻方的“支援”最多计 3 个相邻补给地区（防守方仍为 2）。必须包围目标才能突破；防守方靠建设和地形反制。', rules: { atkSupportCap: 3 } },
    v20: { label: 'V2.0 城市特色', desc: '六维属性（经济/防御/交通/人口/战略/后勤）、城市等级 T1~T4、商业/交通/防御设施、特殊标签、发展方向、跨省战略区域。战斗 A=4+交通支援，D=4+天然防御+工事+邻接支援。', rules: { city: true, capitalPool: true, capitalLevel: 1, maxLevel: 2, goldCap: 25, startGold: 6, secondMoverAp: 1, comebackDiff: 12, comebackAp: 1 } },
    v12: { label: 'V1.2 平衡修正', desc: 'V1.1 基础上再加两条：后手方第 1 回合多 1 AP（补偿先手节奏）；总积分落后对手 12 分以上的一方，行动阶段多 1 AP（反制滚雪球）。', rules: { atkSupportCap: 3, secondMoverAp: 1, comebackDiff: 12, comebackAp: 1 } },
  };
  function makeRules(presetKey) {
    const p = PRESETS[presetKey] || PRESETS.v10;
    return Object.assign({}, BASE_RULES, p.rules, { preset: presetKey in PRESETS ? presetKey : 'v10' });
  }

  // ------------------------------------------------------------------ 地图图结构
  /**
   * @param data  window.GAME_DATA
   * @param opts  { sea: 是否开启跨海渡口, sar: 是否纳入港澳台 }
   */
  function buildGraph(data, opts) {
    opts = opts || {};
    const R = {};
    for (const r of data.regions) R[r.id] = r;
    const allowed = (r) => r.kind !== 'sansha' && (opts.sar || r.kind !== 'sar');
    // 陆地邻接
    const land = {}; const sea = {};
    for (const r of data.regions) { land[r.id] = []; sea[r.id] = []; }
    for (const r of data.regions) {
      if (!allowed(r)) continue;
      for (const n of r.nb) if (allowed(R[n])) land[r.id].push(n);
    }
    for (const [a, b] of data.seaLinks) {
      if (!allowed(R[a]) || !allowed(R[b])) continue;
      sea[a].push(b); sea[b].push(a);
    }
    const nb = {};
    for (const r of data.regions) nb[r.id] = opts.sea ? Array.from(new Set(land[r.id].concat(sea[r.id]))) : land[r.id].slice();
    // 主陆地连通块（以北京为起点，仅陆地；首都只能选在这里）
    const start = data.regions.find((r) => r.short === '北京').id;
    const bfs = (adj) => { const seen = new Set([start]); const q = [start]; while (q.length) { const c = q.pop(); for (const n of adj[c]) if (!seen.has(n)) { seen.add(n); q.push(n); } } return seen; };
    const landMain = bfs(land);
    const playableSet = bfs(nb);
    const ids = data.regions.filter((r) => playableSet.has(r.id)).map((r) => r.id);
    const provinces = {};
    for (const p of data.provinces) provinces[p.id] = Object.assign({ ids: [], controllable: false }, p);
    for (const id of ids) provinces[R[id].pid].ids.push(id);
    for (const p of Object.values(provinces)) p.controllable = !p.muni && !p.sar && p.ids.length >= 2;
    return { data, R, ids, idSet: playableSet, nb, landMain, provinces, opts: { sea: !!opts.sea, sar: !!opts.sar }, seaPairs: opts.sea ? data.seaLinks.filter(([a, b]) => playableSet.has(a) && playableSet.has(b)) : [] };
  }

  function distance(g, a, b, limit) {
    if (a === b) return 0;
    let frontier = [a]; const seen = new Set([a]);
    for (let d = 1; d <= limit; d++) {
      const next = [];
      for (const c of frontier) for (const n of g.nb[c]) {
        if (n === b) return d;
        if (!seen.has(n)) { seen.add(n); next.push(n); }
      }
      frontier = next;
    }
    return Infinity;
  }

  // ------------------------------------------------------------------ 状态
  function newPlayer() { return { capital: null, gold: 0, ap: 0, s2: 0, s3: 0, pendingCapital: false, seen: {}, controlled: [], income: 0 }; }

  function newGame(graph, options) {
    options = options || {};
    const rules = options.rules || makeRules('v10');
    const first = options.first || (Math.random() < 0.5 ? 'red' : 'blue');
    const s = {
      g: graph, rules, phase: 'pick', first, second: OPP[first], current: first, pickIdx: 0,
      round: 1, owner: {}, level: {}, supplied: {}, claimed: {}, siege: {}, builtRound: {}, attackedRound: {},
      players: { red: newPlayer(), blue: newPlayer() },
      lead: { who: null, count: 0 }, winner: null, reason: '', log: [], events: [], stats: newStats(),
      mustChoose: null,
    };
    for (const id of graph.ids) { s.owner[id] = null; s.level[id] = 0; s.supplied[id] = false; }
    addLog(s, `对局开始：${PNAME[first]}先手。${PNAME[first]}先选择首都。`);
    return s;
  }
  function newStats() {
    const one = () => ({ expand: 0, attack: 0, attackWin: 0, build: 0, scout: 0, idle: 0 });
    return { red: one(), blue: one() };
  }

  function clone(s) {
    return Object.assign({}, s, {
      owner: Object.assign({}, s.owner), level: Object.assign({}, s.level), supplied: Object.assign({}, s.supplied),
      claimed: Object.assign({}, s.claimed), siege: Object.assign({}, s.siege), builtRound: Object.assign({}, s.builtRound),
      attackedRound: Object.assign({}, s.attackedRound),
      players: { red: clonePlayer(s.players.red), blue: clonePlayer(s.players.blue) },
      lead: Object.assign({}, s.lead), log: [], events: [], stats: newStats(), _noLog: true,
    });
  }
  function clonePlayer(p) { return Object.assign({}, p, { seen: Object.assign({}, p.seen), controlled: p.controlled.slice() }); }

  function addLog(s, text, only) {
    if (s._noLog) return;
    s.log.push({ round: s.round, text, only: only || null });
  }

  // ------------------------------------------------------------------ 查询
  const info = (s, id) => s.g.R[id];
  function ownedIds(s, p) { const out = []; for (const id of s.g.ids) if (s.owner[id] === p) out.push(id); return out; }
  function territory(s, p) { let n = 0; for (const id of s.g.ids) if (s.owner[id] === p) n++; return n; }
  function total(s, p) { return territory(s, p) + s.players[p].s2 + s.players[p].s3; }
  function scoreParts(s, p) { return { s1: territory(s, p), s2: s.players[p].s2, s3: s.players[p].s3, total: total(s, p) }; }

  function recomputeSupply(s) {
    for (const id of s.g.ids) s.supplied[id] = false;
    for (const p of ['red', 'blue']) {
      const cap = s.players[p].capital;
      if (!cap || s.owner[cap] !== p) { // 迁都中：宽限期内视为补给正常
        for (const id of s.g.ids) if (s.owner[id] === p) s.supplied[id] = true;
        continue;
      }
      const q = [cap]; s.supplied[cap] = true;
      while (q.length) {
        const c = q.pop();
        for (const n of s.g.nb[c]) if (s.owner[n] === p && !s.supplied[n]) { s.supplied[n] = true; q.push(n); }
      }
    }
  }

  function supportCount(s, target, player, cap) {
    let n = 0;
    for (const nbId of s.g.nb[target]) if (s.owner[nbId] === player && s.supplied[nbId]) n++;
    return Math.min(n, cap || s.rules.supportCap);
  }
  function terrainBonus(s, id) { return s.rules.terrain[info(s, id).terrain] || 0; }

  /** 玩家 viewer 对 id 的已知防御等级。自己的地区完全已知；敌方地区取决于侦察。 */
  function knownLevel(s, viewer, id) {
    if (!viewer || s.owner[id] === viewer) return { level: s.level[id], exact: true, round: s.round };
    const rec = s.players[viewer].seen[id];
    if (rec) return { level: rec.level, exact: rec.round >= s.round, stale: rec.round < s.round, round: rec.round, known: true };
    const guess = s.players[OPP[viewer]].capital === id ? s.rules.capitalLevel : 0;
    return { level: guess, exact: false, round: null, known: false };
  }

  function defensePower(s, id, level) {
    const o = s.owner[id];
    const sup = o && s.supplied[id] ? supportCount(s, id, o) : 0;
    return { total: s.rules.baseDef + level + terrainBonus(s, id) + sup, level, terrain: terrainBonus(s, id), support: sup };
  }
  function attackPower(s, p, id) {
    const sup = supportCount(s, id, p, s.rules.atkSupportCap);
    const sg = s.siege[id];
    const sb = s.rules.siege && sg && sg.by === p && sg.round < s.round ? s.rules.siegeBonus : 0;
    return { total: s.rules.baseAtk + sup + sb, support: sup, siege: sb };
  }
  /** 对 viewer 可见的战斗预估 */
  function preview(s, p, id, useTrue) {
    const kn = useTrue ? { level: s.level[id], exact: true } : knownLevel(s, p, id);
    const a = attackPower(s, p, id);
    const d = defensePower(s, id, kn.level);
    return { atk: a.total, def: d.total, atkSupport: a.support, siege: a.siege, defSupport: d.support, terrain: d.terrain, level: kn.level, exact: !!kn.exact, win: a.total > d.total };
  }

  // ------------------------------------------------------------------ 首都选择
  function capitalCheck(s, p, id) {
    if (s.phase !== 'pick') return '现在不是选择首都阶段';
    if (s.current !== p) return '还没轮到该玩家';
    if (!s.g.landMain.has(id) || !s.g.idSet.has(id)) return '首都必须是大陆上的可参与地区（不能选孤岛）';
    if (s.owner[id]) return '该地区已被占据';
    const other = s.players[OPP[p]].capital;
    if (other && distance(s.g, id, other, s.rules.capitalMinDistance - 1) < s.rules.capitalMinDistance) return `两个首都之间至少相隔 ${s.rules.capitalMinDistance} 条邻接边`;
    return null;
  }
  function pickCapital(s, p, id) {
    const err = capitalCheck(s, p, id);
    if (err) return { ok: false, msg: err };
    s.owner[id] = p; s.players[p].capital = id; s.level[id] = s.rules.capitalLevel; s.claimed[id] = true;
    addLog(s, `${PNAME[p]}选择 ${info(s, id).short} 为首都。`);
    s.pickIdx++;
    if (s.pickIdx === 1) s.current = s.second;
    else startPlay(s);
    return { ok: true };
  }
  function startPlay(s) {
    s.phase = 'playing';
    for (const p of ['red', 'blue']) s.players[p].gold = s.rules.startGold;
    s.round = 1; s.current = s.first;
    recomputeSupply(s);
    beginPhase(s);
    addLog(s, `第 1 回合开始，${PNAME[s.current]}行动。`);
  }
  function beginPhase(s) {
    const pl = s.players[s.current];
    pl.ap = s.rules.ap;
    if (s.round === 1 && s.current === s.second) pl.ap += s.rules.secondMoverAp;
    if (s.rules.comebackDiff && total(s, OPP[s.current]) - total(s, s.current) >= s.rules.comebackDiff) { pl.ap += s.rules.comebackAp; pl.bonusAp = s.rules.comebackAp; addLog(s, PNAME[s.current] + '落后 ' + (total(s, OPP[s.current]) - total(s, s.current)) + ' 分，本阶段获得追赶行动力 +' + s.rules.comebackAp + ' AP。'); } else pl.bonusAp = 0;
    s.mustChoose = pl.pendingCapital ? s.current : null;
  }

  // ------------------------------------------------------------------ 行动
  function phaseErr(s, p) {
    if (s.phase !== 'playing') return '对局未在进行';
    if (s.current !== p) return '现在不是你的行动阶段';
    if (s.mustChoose === p) return '首都已被攻陷，请先选择新首都';
    return null;
  }
  function hasSuppliedNeighbor(s, id, p) { return s.g.nb[id].some((n) => s.owner[n] === p && s.supplied[n]); }

  /** 返回 null 表示可执行，否则返回原因 */
  function check(s, p, a) {
    const e = phaseErr(s, p);
    if (e) return e;
    const pl = s.players[p];
    const id = a.id;
    const c = s.rules.cost[a.type];
    if (!c) return '未知行动';
    if (!s.g.idSet.has(id)) return '该地区不参与游戏';
    if (pl.ap < c.ap) return `行动力不足（需要 ${c.ap} AP）`;
    if (pl.gold < c.gold) return `金币不足（需要 ${c.gold} 金币）`;
    switch (a.type) {
      case 'expand':
        if (s.owner[id]) return '只能扩张到中立地区';
        if (!hasSuppliedNeighbor(s, id, p)) return '需要与一个“补给正常”的己方地区接壤';
        return null;
      case 'attack':
        if (s.owner[id] !== OPP[p]) return '只能进攻敌方地区';
        if (s.attackedRound[id] === s.round) return '该地区本回合已受到过一次攻击';
        if (!hasSuppliedNeighbor(s, id, p)) return '需要与一个“补给正常”的己方地区接壤';
        return null;
      case 'build':
        if (s.owner[id] !== p) return '只能建设己方地区';
        if (!s.supplied[id]) return '孤立地区不能建设';
        if (s.level[id] >= s.rules.maxLevel) return '防御等级已达上限';
        if (s.builtRound[id] === s.round) return '该地区本回合已建设过';
        return null;
      case 'scout':
        if (s.owner[id] !== OPP[p]) return '只能侦察敌方地区';
        return null;
    }
    return '未知行动';
  }

  function spend(s, p, type) {
    const c = s.rules.cost[type]; const pl = s.players[p];
    pl.ap -= c.ap; pl.gold -= c.gold;
  }
  function award(s, p, id) {
    const r = info(s, id);
    if (s.claimed[id]) return 0;
    let pts = 0; const tags = [];
    if (r.provCap) { pts += s.rules.pointsProvCap; tags.push('省会'); }
    if (r.coast) { pts += s.rules.pointsCoast; tags.push('沿海'); }
    if (r.hub) { pts += s.rules.pointsHub; tags.push('枢纽'); }
    if (!tags.length) return 0;
    s.claimed[id] = true; s.players[p].s3 += pts;
    addLog(s, `${PNAME[p]}首次占领${r.short}（${tags.join('·')}）+${pts} 分。`);
    return pts;
  }

  function perform(s, p, a) {
    const err = check(s, p, a);
    if (err) return { ok: false, msg: err };
    const id = a.id; const r = info(s, id); const st = s.stats[p];
    s.events = [];
    spend(s, p, a.type);
    let res = { ok: true, type: a.type, id };
    if (a.type === 'expand') {
      s.owner[id] = p; s.level[id] = 0;
      st.expand++;
      award(s, p, id);
      recomputeSupply(s);
      addLog(s, `${PNAME[p]}扩张：占领 ${r.short}。`);
      s.events.push({ type: 'expand', id, p });
    } else if (a.type === 'build') {
      s.level[id]++; s.builtRound[id] = s.round; st.build++;
      addLog(s, `${PNAME[p]}建设了 ${r.short}，防御等级 → ${s.level[id]}。`, p);
      s.events.push({ type: 'build', id, p });
    } else if (a.type === 'scout') {
      s.players[p].seen[id] = { level: s.level[id], round: s.round };
      st.scout++;
      addLog(s, `${PNAME[p]}侦察了 ${r.short}：防御等级 ${s.level[id]}，地形 ${TERRAIN_NAME[r.terrain]}。`, p);
      res.level = s.level[id];
    } else if (a.type === 'attack') {
      st.attack++;
      const defender = OPP[p];
      const atk = attackPower(s, p, id);
      const def = defensePower(s, id, s.level[id]);
      s.attackedRound[id] = s.round;
      const win = atk.total > def.total;
      res.battle = { atk: atk.total, def: def.total, atkSupport: atk.support, siege: atk.siege, defSupport: def.support, terrain: def.terrain, level: def.level, win };
      s.players[p].seen[id] = { level: s.level[id], round: s.round };
      const detail = `攻击 ${atk.total}（基础${s.rules.baseAtk}+支援${atk.support}${atk.siege ? '+围攻' + atk.siege : ''}） vs 防御 ${def.total}（基础${s.rules.baseDef}+等级${def.level}+地形${def.terrain}+支援${def.support}）`;
      if (win) {
        st.attackWin++;
        const wasCapital = s.players[defender].capital === id;
        s.owner[id] = p; s.level[id] = Math.max(0, s.level[id] - 1);
        delete s.siege[id];
        s.players[p].seen[id] = { level: s.level[id], round: s.round };
        addLog(s, `${PNAME[p]}进攻 ${r.short} 成功！`);
        addLog(s, detail, p);
        award(s, p, id);
        s.events.push({ type: 'capture', id, p, from: defender });
        if (wasCapital) {
          s.players[p].s3 += s.rules.pointsCapitalCapture;
          s.players[defender].s3 -= s.rules.pointsCapitalLoss;
          s.players[defender].capital = null;
          s.players[defender].pendingCapital = true;
          addLog(s, `${PNAME[p]}攻陷了${PNAME[defender]}首都 ${r.short}！${PNAME[p]} +${s.rules.pointsCapitalCapture} 分，${PNAME[defender]} −${s.rules.pointsCapitalLoss} 分。`);
        }
        recomputeSupply(s);
        if (territory(s, defender) === 0) finish(s, p, `${PNAME[defender]}失去全部领土`);
      } else {
        if (s.rules.siege) s.siege[id] = { by: p, round: s.round };
        addLog(s, `${PNAME[p]}进攻 ${r.short} 失败。`);
        addLog(s, detail, p);
        s.events.push({ type: 'repelled', id, p });
        // 防守方在自己的视角里也能知道对方的攻击力（战斗结果公开）
        addLog(s, `（战报）攻击 ${atk.total} < 防御 ${def.total}，防守成功。`, defender);
      }
    }
    if (s.phase === 'playing' && s.players[p].ap <= 0) res.autoEnd = true;
    return res;
  }

  function chooseCapital(s, p, id) {
    if (s.phase !== 'playing' || s.mustChoose !== p) return { ok: false, msg: '当前不需要选择首都' };
    if (s.owner[id] !== p) return { ok: false, msg: '新首都必须是己方已有领土' };
    s.players[p].capital = id; s.players[p].pendingCapital = false; s.mustChoose = null;
    recomputeSupply(s);
    addLog(s, `${PNAME[p]}迁都 ${info(s, id).short}。`);
    return { ok: true };
  }

  // ------------------------------------------------------------------ 回合
  function endPhase(s, p) {
    if (s.phase !== 'playing' || s.current !== p) return { ok: false, msg: '现在不是你的行动阶段' };
    if (s.mustChoose === p) return { ok: false, msg: '请先选择新首都' };
    if (s.players[p].ap === s.rules.ap) s.stats[p].idle++;
    s.players[p].ap = 0;
    // 围攻标记：持续到发起方“下一次行动阶段”结束
    for (const id of Object.keys(s.siege)) if (s.siege[id].by === p && s.siege[id].round < s.round) delete s.siege[id];
    if (p === s.second) {
      settle(s);
      if (s.phase === 'playing') { s.round++; s.current = s.first; beginPhase(s); addLog(s, `第 ${s.round} 回合开始，${PNAME[s.current]}行动。`); }
    } else {
      s.current = s.second; beginPhase(s);
    }
    return { ok: true };
  }

  function provinceControl(s, p) {
    const out = [];
    for (const pr of Object.values(s.g.provinces)) {
      if (!pr.controllable) continue;
      let n = 0;
      for (const id of pr.ids) if (s.owner[id] === p && s.supplied[id]) n++;
      if (n * 100 >= s.rules.provinceRatio * 100 * pr.ids.length - 1e-9) out.push(pr.id);
    }
    return out;
  }
  function provinceProgress(s, p, pid) {
    const pr = s.g.provinces[pid]; let n = 0;
    for (const id of pr.ids) if (s.owner[id] === p && s.supplied[id]) n++;
    return { own: n, total: pr.ids.length, need: Math.ceil(s.rules.provinceRatio * pr.ids.length - 1e-9) };
  }

  function settle(s) {
    recomputeSupply(s);
    for (const p of ['red', 'blue']) {
      const pl = s.players[p];
      pl.controlled = provinceControl(s, p);
      const terr = territory(s, p);
      const income = s.rules.baseIncome + Math.min(terr, s.rules.territoryIncomeCap) + (pl.capital ? s.rules.capitalIncome : 0) + pl.controlled.length * s.rules.provinceGold;
      pl.income = income;
      pl.gold = Math.min(s.rules.goldCap, pl.gold + income);
      pl.s2 += pl.controlled.length * s.rules.provinceScore;
    }
    addLog(s, `第 ${s.round} 回合结算：红方 +${s.players.red.income} 金币（控制 ${s.players.red.controlled.length} 省），蓝方 +${s.players.blue.income} 金币（控制 ${s.players.blue.controlled.length} 省）。`);
    checkVictory(s);
  }

  function checkVictory(s) {
    const N = s.g.ids.length;
    // 1) 领土比例
    for (const p of ['red', 'blue']) {
      if (territory(s, p) >= s.rules.winTerritoryRatio * N) return finish(s, p, `控制了 ${Math.round(s.rules.winTerritoryRatio * 100)}% 以上的可参与地区`);
    }
    // 2) 积分领先 25 分并连续 3 个完整回合
    const tr = total(s, 'red'), tb = total(s, 'blue');
    const leader = tr - tb >= s.rules.leadDiff ? 'red' : tb - tr >= s.rules.leadDiff ? 'blue' : null;
    if (leader) { s.lead = s.lead.who === leader ? { who: leader, count: s.lead.count + 1 } : { who: leader, count: 1 }; } else s.lead = { who: null, count: 0 };
    if (s.lead.count >= s.rules.leadRounds) return finish(s, leader, `总积分领先 ${s.rules.leadDiff} 分以上并保持 ${s.rules.leadRounds} 个完整回合`);
    // 3) 回合结束
    if (s.round >= s.rules.rounds) {
      const cmp = [
        [tr, tb, '总积分'], [territory(s, 'red'), territory(s, 'blue'), '领土数量'],
        [s.players.red.controlled.length, s.players.blue.controlled.length, '控制省份数'], [s.players.red.gold, s.players.blue.gold, '剩余金币'],
      ];
      for (const [a, b, name] of cmp) {
        if (a !== b) return finish(s, a > b ? 'red' : 'blue', `${s.rules.rounds} 回合结束，${name}领先（${a} : ${b}）`);
      }
      return finish(s, 'draw', `${s.rules.rounds} 回合结束，各项指标完全相同`);
    }
  }
  function finish(s, winner, reason) {
    s.phase = 'over'; s.winner = winner; s.reason = reason;
    addLog(s, winner === 'draw' ? `平局：${reason}。` : `${PNAME[winner]}获胜：${reason}。`);
  }

  // ------------------------------------------------------------------ 枚举（AI / UI 提示用）
  function legalTargets(s, p, type) {
    const out = [];
    for (const id of s.g.ids) if (!check(s, p, { type, id })) out.push(id);
    return out;
  }
  function isFrontier(s, id) {
    const o = s.owner[id];
    return s.g.nb[id].some((n) => s.owner[n] && s.owner[n] !== o);
  }

  return {
    OPP, PNAME, TERRAIN_NAME, BASE_RULES, PRESETS, makeRules, buildGraph, newGame, clone, distance,
    pickCapital, capitalCheck, chooseCapital, check, perform, endPhase, recomputeSupply, settle,
    territory, total, scoreParts, ownedIds, provinceControl, provinceProgress, knownLevel, preview, attackPower, defensePower,
    supportCount, legalTargets, isFrontier, hasSuppliedNeighbor, info,
  };
});

