/**
 * 简单启发式 AI。只使用该玩家“已知”的信息（敌方防御等级需侦察），不作弊。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'));
  else root.AI = factory(root.Engine);
})(typeof self !== 'undefined' ? self : this, function (E) {
  'use strict';
  const rivals = (s, p) => s.order.filter((x) => x !== p);

  function pickCapital(s, p) {
    const cands = [];
    for (const id of s.g.ids) {
      if (E.capitalCheck(s, p, id)) continue;
      const r = E.info(s, id);
      const deg = s.g.nb[id].length;
      let sc = deg + (r.terrain === 'plain' ? 0 : r.terrain === 'hill' ? 0.8 : -1.5) + (r.provCap ? 1 : 0) + (r.hub ? 0.8 : 0) + Math.random() * 3;
      if (s.rules.city) sc += r.attr.E * 0.55 + r.attr.T * 0.4 + r.attr.S * 0.45 + (r.tier - 1) * 0.5 + r.traits.length * 0.2 + (r.attr.L <= 1 ? -0.3 : 0);
      cands.push([sc, id]);
    }
    cands.sort((a, b) => b[0] - a[0]);
    return cands.length ? cands[0][1] : null;
  }

  function relocateCapital(s, p) {
    let best = null, bs = -1e9;
    for (const id of E.ownedIds(s, p)) {
      let size = 0; const seen = new Set([id]); const q = [id];
      while (q.length) { const c = q.pop(); size++; for (const n of s.g.nb[c]) if (s.owner[n] === p && !seen.has(n)) { seen.add(n); q.push(n); } }
      const enemyAdj = s.g.nb[id].filter((n) => s.owner[n] && s.owner[n] !== p).length;
      const r = E.info(s, id);
      const sc = size - enemyAdj * 3 + s.level[id] * 2 + ({ plain: 0, hill: 1, mountain: 2, plateau: 2 }[r.terrain]) * 1.5;
      if (sc > bs) { bs = sc; best = id; }
    }
    return best;
  }

  function specialPts(s, id) {
    const r = E.info(s, id);
    if (s.claimed[id]) return 0;
    if (s.rules.pointsByS) return Math.max(0, r.attr.S - s.rules.pointsBySBase);
    return (r.provCap ? s.rules.pointsProvCap : 0) + (r.coast ? s.rules.pointsCoast : 0) + (r.hub ? s.rules.pointsHub : 0);
  }
  function roundsLeft(s) { return s.rules.rounds - s.round + 1; }

  // 一个地区若被敌方进攻，最坏情况下能否被打下（敌方对自己已知）
  function enemyThreat(s, p, id, level) {
    let best = { can: false, margin: -9 };
    for (const e of rivals(s, p)) {
      if (!E.hasSuppliedNeighbor(s, id, e)) continue;
      const atk = E.attackPower(s, e, id).total;
      const def = E.defensePower(s, id, level === undefined ? s.level[id] : level).total;
      const t = { can: atk > def, margin: atk - def };
      if (t.margin > best.margin) best = t;
    }
    return best;
  }

  function provinceValue(s, p, id, gain) {
    const pid = E.info(s, id).pid; const pr = s.g.provinces[pid];
    if (!pr.controllable) return 0;
    const me = E.provinceProgress(s, p, pid);
    let enOwn = 0; for (const o of rivals(s, p)) enOwn = Math.max(enOwn, E.provinceProgress(s, o, pid).own);
    const after = me.own + gain;
    let v = 0;
    if (me.own < me.need && after >= me.need) v += 2.2 * Math.min(roundsLeft(s), 8) / 4; // 达成控制
    else if (me.own < me.need) v += 0.35 * (after / me.need);
    if (gain < 0) return 0;
    if (enOwn >= me.need - 1 && enOwn < me.need) v += 0.3;
    return v;
  }

  function cutValue(s, victim, id) {
    if (s.owner[id] !== victim) return 0;
    const cap = s.players[victim].capital;
    if (!cap) return 0;
    if (cap === id) return 3;
    const seen = new Set([cap]); const q = [cap];
    while (q.length) { const c = q.pop(); for (const n of s.g.nb[c]) if (s.owner[n] === victim && n !== id && !seen.has(n)) { seen.add(n); q.push(n); } }
    let lost = 0;
    for (const x of E.ownedIds(s, victim)) if (x !== id && !seen.has(x)) lost++;
    return lost;
  }

  function candidates(s, p, st) {
    st = Object.assign({ econ: 1, atk: 1, def: 1, tr: 1, exp: 1 }, st || {});
    const out = [];
    const pl = s.players[p];
    const last = roundsLeft(s) <= 1;
    const isolatedOwn = E.ownedIds(s, p).filter((id) => !s.supplied[id]);
    const nearIsolated = (id) => isolatedOwn.some((x) => s.g.land[id].includes(x) || s.g.sea[id].includes(x));
    // 扩张
    for (const id of E.legalTargets(s, p, 'expand')) {
      const r = E.info(s, id);
      let v = 1.0 + specialPts(s, id) * 0.95 + provinceValue(s, p, id, 1);
      // 潜力：周围中立邻居
      const open = s.g.nb[id].filter((n) => !s.owner[n]).length;
      v += Math.min(open, 4) * 0.08;
      const enNb = s.g.nb[id].filter((n) => s.owner[n] && s.owner[n] !== p);
      if (enNb.length) {
        v += 0.25; // 压迫前线
        const sup = Math.min(2, s.g.nb[id].filter((n) => s.owner[n] === p && s.supplied[n]).length + 0); // 己方支援
        const def = s.owner[id] ? E.defensePower(s, id, s.level[id]).total : (s.rules.city ? 4 : s.rules.baseDef + s.rules.terrain[r.terrain] + sup);
        const eatk = Math.max(0, ...rivals(s, p).map((o) => (E.hasSuppliedNeighbor(s, id, o) ? E.attackPower(s, o, id).total : 0)));
        if (eatk > def) v -= 0.9;
      }
      if (last) v += 0.2;
      if (s.rules.city) {
        const hor = Math.min(roundsLeft(s), 14);
        v += Math.floor((E.effE(s, id) + 1) / 2) * hor * 0.07 * st.econ + (r.tier - 1) * 0.25 + r.traits.length * 0.2 + (r.attr.T >= 4 ? 0.3 : 0) + (s.rules.pointsByS ? Math.max(0, r.attr.S - s.rules.pointsBySBase) * 0.45 : 0);
        v -= (E.logisticsOf(s, id, p) <= 1 ? 0.35 : 0);
        const naval = Math.max(0, ...rivals(s, p).map((o) => E.cityTSupport(s, id, o)));
        if (enNb.length && naval > E.naturalDef(s, id)) v -= 0.6;
      }
      v *= st.exp;
      if (s.rules.railExpand && E.railExpandSource(s, p, id)) v += 0.30;
      if (nearIsolated(id)) v += 0.60;
      out.push({ a: { type: 'expand', id }, cost: 1, v });
    }
    // 进攻
    for (const id of E.legalTargets(s, p, 'attack')) {
      const pv = E.preview(s, p, id);
      const r = E.info(s, id);
      const kn = E.knownLevel(s, p, id);
      if (!pv.win) continue;
      const o = s.owner[id];
      let v = 2.8 + specialPts(s, id) * 0.95 + provinceValue(s, p, id, 1) + (s.players[o].capital === id ? 2 * s.rules.pointsCapitalCapture * 0.5 + 1 : 0);
      v += cutValue(s, o, id) * 0.7;
      v += (E.provinceProgress(s, o, r.pid).own >= E.provinceProgress(s, o, r.pid).need && s.g.provinces[r.pid].controllable) ? 1.5 : 0;
      if (!kn.known) v *= 0.55; else if (kn.stale) v *= 0.8;
      if (!s.supplied[id]) v += 0.80 + (E.isPersistentIsolation(s, id) ? 0.40 : 0);
      if (nearIsolated(id)) v += 0.35;
      out.push({ a: { type: 'attack', id }, cost: s.rules.attackFree ? 1 : 2, v: (v - 0.3) * st.atk });
    }
    // 建设
    for (const id of E.legalTargets(s, p, 'build')) {
      const th = enemyThreat(s, p, id);
      let v = 0.05;
      const isCap = pl.capital === id;
      if (th.can) {
        const afterThreat = enemyThreat(s, p, id, s.level[id] + 1);
        const loss = 2 + specialPts(s, id) + (isCap ? 12 : 0) + cutValue(s, p, id) * 0.5;
        v += afterThreat.can ? loss * 0.15 : loss * 0.8;
      } else if (th.margin >= -1 && th.margin > -9) v += 0.25 + (isCap ? 0.5 : 0);
      if (isCap && E.isFrontier(s, id)) v += 0.2;
      out.push({ a: { type: 'build', id }, cost: 1, v });
    }
    // V2.8 工业：容量已满也能投资；重点是 I3/I5 门槛、防御韧性与剩余回合
    if (s.rules.industry) {
      for (const id of E.ownedIds(s, p)) {
        if (E.check(s, p, { type: 'industry', id })) continue;
        const r = E.info(s, id);
        const cur = E.effI(s, id);
        const next = Math.min(5, cur + 1);
        const fort = s.level[id] > 0;
        const front = E.isFrontier(s, id);
        const proj = s.stats[p].industry || 0;
        const rem = Math.min(12, roundsLeft(s));
        let v = 0.30;
        if (next >= 3) v += 1.0;
        if (next >= 5) v += 0.8;
        if (fort && front) v += 0.35;
        else if (fort) v += 0.15;
        if (front) v += 0.15;
        if (s.rules.railNetwork && E.railNetworkCenter(s, id)) v += 0.10;
        v += rem * 0.02;
        v *= Math.max(0.35, 1 - proj * 0.10);
        out.push({ a: { type: 'industry', id }, cost: 2, v });
      }
    }
    // 城市特色规则：经济 / 交通 / 防御设施与发展方向
    if (s.rules.city) {
      const hor = Math.min(roundsLeft(s), 14);
      for (const id of E.ownedIds(s, p)) {
        if (!s.supplied[id]) continue;
        const r = E.info(s, id);
        const front = E.isFrontier(s, id);
        if (!E.check(s, p, { type: 'commerce', id }) && hor > 3) out.push({ a: { type: 'commerce', id }, cost: 2, v: (1 + (r.attr.P >= 4 ? 1 : 0)) * hor * 0.1 * st.econ - 0.2 });
        if (!E.check(s, p, { type: 'transport', id })) {
          const nbOwn = s.g.land[id].filter((n) => s.owner[n] === p).length;
          const cur = E.supAbility(s, id);
          const hasRail = s.rules.rail && (s.g.rail[id] || []).length > 0;
          const naturalStation = s.rules.rail && E.isRailStation(s, id);
          if (cur < 2 || hasRail) {
            const nearFront = s.g.land[id].some((n) => s.owner[n] === p && E.isFrontier(s, n));
            let v = (0.42 + (front ? 0.75 : 0) + (nearFront ? 0.45 : 0) + nbOwn * 0.08 + (cur === 0 ? 0.15 : 0)) * st.tr;
            if (cur >= 2) v *= 0.65; // 只为铁路站点价值
            if (hasRail) v += 0.35 + (nearFront ? 0.20 : 0);
            if (naturalStation && cur >= 2) v *= 0.55; // 天然站已接入，升级只买区域光环
            out.push({ a: { type: 'transport', id }, cost: 2, v: v + (hor > 8 ? 0.05 : 0) });
          }
        }
        if (s.rules.railRepair) {
          const down = E.railRepairableAt(s, id, p);
          if (down.length && !E.check(s, p, { type: 'repair', id })) {
            let v = 0.95 + (front ? 0.25 : 0) + (s.fac[id].tr ? 0.2 : 0) + Math.min(3, down.length) * 0.08;
            out.push({ a: { type: 'repair', id }, cost: 1, v });
          }
        }
        if (s.rules.mobilize && !E.check(s, p, { type: 'mobilize', id })) {
          const threat = enemyThreat(s, p, id);
          let v = threat.can ? 2.0 + (s.level[id] > 0 ? 0.5 : 0) + (E.effI(s, id) >= 3 ? 0.3 : 0) : 0.25;
          v += (front ? 0.2 : 0);
          out.push({ a: { type: 'mobilize', id }, cost: 1, v });
        }
        for (const t of ['fort', 'fortress']) {
          if (E.check(s, p, { type: t, id })) continue;
          const lv = t === 'fort' ? 1 : 2;
          const th = enemyThreat(s, p, id);
          const th2 = enemyThreat(s, p, id, lv);
          const isCap = pl.capital === id;
          let v = 0.05;
          if (th.can) { const loss = 2 + specialPts(s, id) + (isCap ? 12 : 0) + cutValue(s, p, id) * 0.5; v += th2.can ? loss * 0.1 : loss * 0.7; }
          else if (th.margin >= -1 && th.margin > -9) v += 0.25 + (isCap ? 0.4 : 0);
          if (t === 'fortress' && s.level[id] === 1) v += 0.30;
          out.push({ a: { type: t, id }, cost: t === 'fort' ? 1 : 2, v: v * st.def });
        }
        if (!E.check(s, p, { type: 'develop', id })) {
          const dir = r.attr.E >= 3 ? 'econ' : front ? 'defense' : r.attr.T >= 3 ? 'transport' : 'balanced';
          out.push({ a: { type: 'develop', id, dir }, cost: 1, v: 0.3 + (r.attr.E >= 3 ? 0.4 : 0) + (front && dir === 'defense' ? 0.3 : 0) });
        }
      }
    }
    // 侦察：对紧邻前线、若已知则可进攻的目标
    for (const id of s.g.ids) {
      if (!s.owner[id] || s.owner[id] === p) continue;
      if (!E.hasSuppliedNeighbor(s, id, p)) continue;
      if (E.check(s, p, { type: 'scout', id })) continue;
      const kn = E.knownLevel(s, p, id);
      if (kn.known && !kn.stale) continue;
      const pv = E.preview(s, p, id);
      // 只有当“如果等级比预期低”就能攻下时才有侦察价值
      const base = pv.atk - (pv.def - pv.level); // 若等级为 0 的防御
      if (base > 0 && pv.atk > (pv.def - pv.level)) {
        const o = s.owner[id];
        let v = 0.55 + specialPts(s, id) * 0.2 + (s.players[o].capital === id ? 0.8 : 0);
        out.push({ a: { type: 'scout', id }, cost: 1, v });
      }
    }
    return out;
  }

  function chooseLow(s, p, style) {
    const pl = s.players[p];
    const cs = candidates(s, p, style);
    let best = null, bs = 0.3;
    for (const c of cs) {
      const real = E.costOf(s, p, c.a);
      if (real && (pl.ap < real.ap || pl.gold < real.gold)) continue;
      // 金币储备：保留一点钱用于下回合
      const score = c.v / (c.cost || 0.5) * (1 + ((style && style.noise !== undefined ? style.noise : 0.1) * (Math.random() * 2 - 1)));
      if (score > bs) { bs = score; best = c.a; }
    }
    return best || { type: 'end' };
  }

  /** 只对搜索克隆做信息遮罩：未知的敌方工事按已知情报/默认估计处理。 */
  function searchState(s, p, openInfo) {
    const c = E.clone(s);
    if (openInfo) return c;
    for (const id of c.g.ids) {
      const o = c.owner[id];
      if (!o || o === p) continue;
      const kn = E.knownLevel(s, p, id);
      c.level[id] = kn.level;
      if (c.fac[id]) c.fac[id].ind = 0;
    }
    return c;
  }

  function evaluate(s, p) {
    if (s.phase === 'over') return s.winner === p ? 1e7 : -1e7;
    let enemyBest = 0;
    for (const o of rivals(s, p)) enemyBest = Math.max(enemyBest, E.total(s, o));
    const pl = s.players[p];
    let v = (E.total(s, p) - enemyBest) * 10;
    v += pl.gold * 0.15 + pl.ap * 2;
    v += (E.cityIncome(s, p).income || 0) * 0.7;
    let supplied = 0;
    for (const id of s.g.ids) if (s.owner[id] === p && s.supplied[id]) supplied++;
    v += supplied * 0.7;
    v += E.provinceControl(s, p).length * 1.5;
    if (!pl.capital) v -= 18;
    else {
      for (const o of rivals(s, p)) {
        if (!E.hasSuppliedNeighbor(s, pl.capital, o)) continue;
        const atk = E.attackPower(s, o, pl.capital).total;
        const def = E.defensePower(s, pl.capital, s.level[pl.capital]).total;
        if (atk > def) v -= 16 + (atk - def) * 2;
      }
    }
    return v;
  }

  function ranked(s, p, style, limit) {
    const pl = s.players[p];
    const row = [];
    for (const c of candidates(s, p, style)) {
      const real = E.costOf(s, p, c.a);
      if (!real || pl.ap < real.ap || pl.gold < real.gold) continue;
      row.push({ c, score: c.v / (c.cost || 0.5) });
    }
    row.sort((a, b) => b.score - a.score);
    return row.slice(0, limit).map((x) => x.c);
  }

  /** 只模拟对手一个完整行动阶段，使用低难度 AI，作为搜索后的回应估计。 */
  function opponentReply(state, p, style) {
    const q = state;
    if (q.phase !== 'playing') return q;
    if (q.current === p) E.endPhase(q, p);
    let guard = 0;
    while (q.phase === 'playing' && q.current !== p && guard++ < 12) {
      const o = q.current;
      if (q.mustChoose === o) {
        const id = relocateCapital(q, o);
        if (!id || !E.chooseCapital(q, o, id).ok) break;
        continue;
      }
      const a = chooseLow(q, o, style);
      if (a.type === 'end') { E.endPhase(q, o); continue; }
      const r = E.perform(q, o, a);
      if (!r.ok || r.autoEnd) E.endPhase(q, o);
    }
    return q;
  }

  /**
   * 中等难度：
   * - 在一个行动阶段内做束搜索，搜索 2~4 个行动的连招
   * - 对前几名终局再模拟对手一个行动阶段
   * - 隐藏信息模式使用已知敌方等级，避免搜索泄露未侦察工事
   */
  function planTurn(s, p, style, openInfo) {
    const started = Date.now();
    const root = searchState(s, p, openInfo);
    let beam = [{ state: root, first: null }];
    const terminals = [];
    const WIDTH = 5, TOP = 6, MAX_DEPTH = 5;
    for (let depth = 0; depth < MAX_DEPTH; depth++) {
      const next = [];
      for (const node of beam) {
        if (node.state.phase !== 'playing' || node.state.current !== p || node.state.mustChoose === p) { terminals.push(node); continue; }
        if (Date.now() - started > 1200) { terminals.push(node); continue; }
        const cs = ranked(node.state, p, style, TOP);
        if (!cs.length) { terminals.push(node); continue; }
        for (const c of cs) {
          const q = E.clone(node.state);
          const r = E.perform(q, p, c.a);
          if (!r.ok) continue;
          const nn = { state: q, first: node.first || c.a };
          if (r.autoEnd || q.phase !== 'playing' || q.current !== p || q.players[p].ap <= 0 || q.mustChoose === p) terminals.push(nn);
          else next.push(nn);
        }
      }
      if (!next.length) break;
      next.sort((a, b) => evaluate(b.state, p) - evaluate(a.state, p));
      beam = next.slice(0, WIDTH);
      if (Date.now() - started > 1200) break;
    }
    for (const node of beam) if (!terminals.includes(node)) terminals.push(node);
    if (!terminals.length) return null;
    const top = terminals.sort((a, b) => evaluate(b.state, p) - evaluate(a.state, p)).slice(0, 4);
    let best = null, bestScore = -Infinity;
    for (const node of top) {
      if (!node.first) continue;
      const after = opponentReply(E.clone(node.state), p, style);
      const score = evaluate(after, p) + evaluate(node.state, p) * 0.15;
      if (score > bestScore) { bestScore = score; best = node.first; }
    }
    return best;
  }

  /** 从状态开始，用低难度策略 rollout 到有限回合/动作数。 */
  function rolloutValue(s, p, style, startRound, deadline) {
    const q = s;
    let guard = 0;
    while (q.phase === 'playing' && guard++ < 36 && q.round - startRound <= 2 && Date.now() < deadline) {
      const cur = q.current;
      if (q.mustChoose === cur) {
        const id = relocateCapital(q, cur);
        if (!id || !E.chooseCapital(q, cur, id).ok) break;
        continue;
      }
      const a = chooseLow(q, cur, style);
      if (a.type === 'end') { E.endPhase(q, cur); continue; }
      const r = E.perform(q, cur, a);
      if (!r.ok || r.autoEnd) E.endPhase(q, cur);
    }
    return evaluate(q, p);
  }

  /**
   * 难度高：在当前行动阶段内构建 UCT 树，叶节点用低难度策略 rollout。
   * 与旧版根节点 UCT 不同，会继续展开“我方后续行动”，搜索完整回合连招。
   */
  function mctsChoose(s, p, style, openInfo) {
    const rootState = searchState(s, p, openInfo);
    if (rootState.phase !== 'playing' || rootState.current !== p || rootState.mustChoose === p) return null;
    const started = Date.now();
    const deadline = started + 1600;
    const startRound = rootState.round;
    const root = { state: rootState, parent: null, children: [], untried: null, visits: 0, value: 0, terminal: false, turnEnded: false };
    function terminalNode(node) {
      return node.terminal || node.state.phase !== 'playing' || node.state.current !== p || node.state.mustChoose === p;
    }
    function ensureNode(node) {
      if (node.untried !== null || terminalNode(node)) { node.terminal = node.terminal || terminalNode(node); return; }
      const actions = ranked(node.state, p, style, 6);
      node.untried = actions.slice();
      if (!actions.length) node.terminal = true;
    }
    for (let iter = 0; iter < 80 && Date.now() < deadline; iter++) {
      let node = root;
      while (true) {
        ensureNode(node);
        if (terminalNode(node)) break;
        if (node.untried && node.untried.length) {
          const c = node.untried.shift();
          const q = E.clone(node.state);
          const r = E.perform(q, p, c.a);
          if (!r.ok) continue;
          const child = { state: q, parent: node, children: [], untried: null, visits: 0, value: 0, terminal: false, turnEnded: !!r.autoEnd, action: c.a };
          child.terminal = child.turnEnded || q.phase !== 'playing' || q.current !== p || q.mustChoose === p;
          node.children.push(child);
          node = child;
          break;
        }
        if (!node.children.length) { node.terminal = true; break; }
        let best = null, bestUcb = -Infinity;
        for (const ch of node.children) {
          const n = Math.max(1, ch.visits);
          const ucb = ch.value / n + 35 * Math.sqrt(Math.log(node.visits + 1) / n);
          if (ucb > bestUcb) { bestUcb = ucb; best = ch; }
        }
        if (!best) break;
        node = best;
      }
      const q = E.clone(node.state);
      if (node.turnEnded && q.phase === 'playing' && q.current === p) E.endPhase(q, p);
      let val = rolloutValue(q, p, style, startRound, deadline);
      if (!Number.isFinite(val)) val = 0;
      val = Math.max(-5000, Math.min(5000, val));
      let back = node;
      while (back) { back.visits++; back.value += val; back = back.parent; }
    }
    if (!root.children.length) return null;
    let best = null;
    for (const ch of root.children) {
      if (!best || ch.visits > best.visits || (ch.visits === best.visits && ch.value > best.value)) best = ch;
    }
    return best ? best.action : null;
  }

  function chooseAction(s, p, style, difficulty, openInfo) {
    if (difficulty === 'high') {
      try {
        const a = mctsChoose(s, p, style, !!openInfo);
        if (a) return a;
      } catch (err) {
        if (typeof console !== 'undefined') console.warn('高难度 MCTS 失败，回退中难度', err);
      }
    }
    if (difficulty === 'medium' || difficulty === 'high') {
      try {
        const a = planTurn(s, p, style, !!openInfo);
        if (a) return a;
      } catch (err) {
        if (typeof console !== 'undefined') console.warn('中等难度搜索失败，回退低难度', err);
      }
    }
    return chooseLow(s, p, style);
  }

  return { pickCapital, relocateCapital, chooseAction, chooseLow, candidates, planTurn, mctsChoose };
});

