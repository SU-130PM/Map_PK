/**
 * 简单启发式 AI。只使用该玩家“已知”的信息（敌方防御等级需侦察），不作弊。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'));
  else root.AI = factory(root.Engine);
})(typeof self !== 'undefined' ? self : this, function (E) {
  'use strict';
  const rivals = (s, p) => {
    const team = E.victoryGroup(s,p);
    return s.order.filter(x => x !== p && !team?.members.includes(x));
  };
  const power = (s, p) => (s.rules.story ? (s.epoch?.[p] ?? 0) : E.total(s, p));
  const diploPower = (s, p) => (s.rules.story ? ((s.epoch?.[p] ?? 0) + E.territory(s, p) * 0.5) : E.total(s, p));

  /** AI 只结“有共同边界”的邻国关系；远交在现行规则里既不能借道补给，也不会自动参战。 */
  function sharesBorder(s, a, b) {
    if (!a || !b || a === b) return false;
    for (const id of s.g.ids) {
      if (s.owner[id] !== a) continue;
      for (const nb of s.g.land[id]) if (s.owner[nb] === b) return true;
    }
    return false;
  }
  /** 目标方当前最危险的陆上邻国实力。 */
  function borderThreat(s, p) {
    let best = 0;
    for (const id of s.g.ids) {
      if (s.owner[id] !== p) continue;
      for (const nb of s.g.land[id]) {
        const o = s.owner[nb];
        if (o && o !== p) best = Math.max(best, diploPower(s, o));
      }
    }
    return best;
  }
  function globalLeader(s) {
    const ranks = s.order.map((p) => ({ p, v: diploPower(s, p) })).sort((a, b) => b.v - a.v);
    if (ranks.length < 2 || ranks[0].v <= ranks[1].v + 1e-9) return null;
    return ranks[0].p;
  }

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
    if (s.rules.story) return 0;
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
    if (s.rules.story) return 0;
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

  // 难度只影响决策。战场情报仍以行动方的侦察结果为准。
  function strategy(s,p,difficulty) {
    if (!s.campaign || !['medium','high'].includes(difficulty)) return null;
    const high = difficulty === 'high', team = E.victoryGroup(s,p);
    const friends = team?.members || [p];
    const war = s.politics?.groups.find(g => g.victoryMode !== 'shared' &&
      g.members.includes(p) && !s.politics.ended[g.leader] && E.findBloc(s,p)?.id === g.blocId);
    const enemy = war?.enemy && s.politics.groups.find(g => g.leader === war.enemy);
    const remnants = enemy?.members.filter(x => s.order.includes(x));
    const transition = high && remnants?.length && (remnants.length === 1 ||
      remnants.every(x => s.epoch[x] <= 30 || E.territory(s,x) <= 2));
    const role = transition && (p === war.leader ? 'central' : p === war.rival ? 'base' : 'regional');
    const rows = s.rules.storyRoundLimit ? E.campaignStandings(s) : [];
    const own = rows.find(r => r.members.includes(p));
    const closest = rows.find(r => r !== own);
    const margin = own && closest ? own.score-closest.score : 0;
    const urgency = own ? Math.min(1, (high ? 8 : 4)/Math.max(1,roundsLeft(s))) : 0;
    return { high, friends, war, transition, role, closest, margin, urgency };
  }

  function crisis(s,p) {
    const pl = s.players[p], cap = pl.capital;
    if (!cap || pl.pendingCapital) return 3;
    const threatened = s.g.nb[cap].some(n => {
      const o = s.owner[n];
      return o && o !== p && !E.isAllied(s,p,o) && !E.activePact(s,p,o) &&
        !E.victoryGroup(s,p)?.members.includes(o) && E.vassalOf(s,o) !== p && E.vassalOf(s,p) !== o;
    });
    return (s.epoch[p] <= 25 ? 2 : s.epoch[p] <= 45 ? 1 : 0) + Number(threatened);
  }

  // 邻接断供友城只能说明有救援机会，搜索时再按实际恢复的补给计分。
  function cooperation(s,p,id,plan) {
    let bonus = 0;
    for (const n of s.g.nb[id]) {
      const o = s.owner[n];
      if (!o || o === p || !E.isAllied(s,p,o)) continue;
      const core = plan.friends.includes(o);
      const weight = core ? 1 : plan.transition ? 0.15 : 0.5;
      if (s.players[o].capital === n || !s.supplied[n]) {
        bonus += weight * (2 + crisis(s,o)) * (plan.high ? 1.6 : 1);
      }
    }
    return Math.min(bonus,12);
  }

  const distCache = new WeakMap();
  function distToCity(s, targetId) {
    if (!targetId) return null;
    let byGraph = distCache.get(s.g);
    if (!byGraph) { byGraph = new Map(); distCache.set(s.g, byGraph); }
    let dist = byGraph.get(targetId);
    if (dist) return dist;
    dist = { [targetId]: 0 };
    const q = [targetId];
    for (let i = 0; i < q.length; i++) {
      const cur = q[i], d = dist[cur] + 1;
      for (const n of (s.g.nb[cur] || [])) {
        if (dist[n] === undefined) { dist[n] = d; q.push(n); }
      }
    }
    byGraph.set(targetId, dist);
    return dist;
  }
  function goalApproach(s, p) {
    const goal = s.campaign?.goals?.[p];
    if (!goal || s.round > goal.round || !goal.second || s.owner[goal.second] === p) return null;
    const dist = distToCity(s, goal.second);
    let minD = Infinity;
    for (const id of s.g.ids) {
      if (s.owner[id] === p && dist[id] !== undefined && dist[id] < minD) minD = dist[id];
    }
    return minD < Infinity ? { goal, dist, minD, rem: goal.round - s.round } : null;
  }

  function objective(s,p,id,plan) {
    const o = s.owner[id], r = E.info(s,id);
    const key = E.storyKeyValue(s,id) > 0;
    let value = cooperation(s,p,id,plan);
    if (plan.closest?.members.includes(o)) value += plan.urgency * (key ? 5 : 2);
    if (key) value += plan.urgency * (plan.margin < 0 ? 4 : 2);
    const goal = s.campaign.goals[p];
    if (goal && goal.round >= s.round && goal.round-s.round <= 2 &&
        (goal.id === id || goal.second === id || E.territory(s,p) < goal.count)) value += plan.high ? 5 : 3;
    if (plan.role) {
      const adjacent = s.g.nb[id].filter(n => s.owner[n] === p).length;
      if (plan.role === 'central') value += r.hub || r.provCap ? 4 : 0;
      if (plan.role === 'base') value += (E.resistanceAt(s,id) === p || adjacent >= 2) ? 4 : 0;
      if (plan.role === 'regional') value += adjacent >= 2 || s.startOwned[id] === p ? 3 : -1;
    }
    if (plan.high && s.politics && o && s.startOwned[id] && !plan.friends.includes(s.startOwned[id])) {
      const leader = E.victoryGroup(s,p)?.leader || p;
      if (!s.politics.seen[leader+'|'+id]) value += r.provCap ? 0.8 : 0.4;
    }
    return value;
  }

  function strategicSupport(s,p,plan) {
    const me = s.players[p];
    if (me.ap < 1 || s.foreign.visits[p] === s.round) return null;
    let best = null, score = -Infinity;
    for (const o of s.order) {
      if (o === p || E.check(s,p,{type:'aid',to:o})) continue;
      const core = plan.friends.includes(o), risk = crisis(s,o);
      const emergency = risk >= 2;
      if (s.players[o].gold > (emergency ? 9 : 6) || E.opinion(s,p,o) < (core ? 0 : 30)) continue;
      if (plan.transition && !core && !emergency) continue;
      const cost = E.costOf(s,p,{type:'aid',to:o}).gold;
      const reserve = crisis(s,p) >= 2 ? 8 : emergency && core ? (plan.high ? 2 : 4) : core ? 6 : 8;
      if (me.gold-cost < reserve || (me.ap === 1 && !emergency)) continue;
      const value = risk*5 + (core ? 7 : 0) - s.players[o].gold*0.4 + E.opinion(s,p,o)/50;
      if (value > score) { best = {type:'aid',to:o}; score = value; }
    }
    return best;
  }

  function candidates(s, p, st) {
    const plan = strategy(s,p,st?.difficulty);
    st = Object.assign({ econ: 1, atk: 1, def: 1, tr: 1, exp: 1 }, st || {});
    const out = [];
    const pl = s.players[p];
    const last = roundsLeft(s) <= 1;
    const story = !!s.rules.story;
    const gApp = story ? goalApproach(s, p) : null;
    const offUntil = s.campaign?.offensive?.[p] || 0;
    const offRem = offUntil >= s.round ? (offUntil - s.round + 1) : 0;
    const inAusterity = (s.campaign?.austerity?.[p] || 0) >= s.round;
    const startOwned = s.startOwned || {};
    const isolatedOwn = E.ownedIds(s, p).filter((id) => !s.supplied[id]);
    const nearIsolated = (id) => isolatedOwn.some((x) => s.g.land[id].includes(x) || s.g.sea[id].includes(x));
    // 扩张
    for (const id of E.legalTargets(s, p, 'expand')) {
      const r = E.info(s, id);
      let v = 1.0 + specialPts(s, id) * 0.95 + provinceValue(s, p, id, 1);
      if (plan) v += objective(s,p,id,plan);
      // 潜力：周围中立邻居
      const open = s.g.nb[id].filter((n) => !s.owner[n]).length;
      v += Math.min(open, 4) * 0.08;
      const enNb = s.g.nb[id].filter((n) => s.owner[n] && s.owner[n] !== p);
      if (enNb.length) {
        // 主动向敌方前线推进，并优先凑多面包围（形成包围加成）
        const helpSurround = enNb.some((eId) => s.g.land[eId].some((n) => n !== id && s.owner[n] === p && s.supplied[n]));
        v += 0.55 + (helpSurround ? 0.45 : 0);
        const sup = Math.min(2, s.g.nb[id].filter((n) => s.owner[n] === p && s.supplied[n]).length + 0); // 己方支援
        const def = s.owner[id] ? E.defensePower(s, id, s.level[id]).total : (s.rules.city ? 4 : s.rules.baseDef + s.rules.terrain[r.terrain] + sup);
        const eatk = Math.max(0, ...rivals(s, p).map((o) => (E.hasSuppliedNeighbor(s, id, o) ? E.attackPower(s, o, id).total : 0)));
        if (eatk > def) v -= 0.45;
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
      if (s.rules.resources) {
        const ri = E.resourceInfo(s, p);
        if (r.res) {
          const cnt = ri[r.res] || 0;
          if (r.res === 'rare') v += cnt === 0 ? 2.4 : cnt === 1 ? 1.65 : cnt === 2 ? 1.15 : 0.3;
          else v += cnt === 0 ? 1.55 : cnt === 1 ? 0.65 : cnt === 2 ? 0.4 : 0.15;
        } else {
          // 通道牵引：向未占领的资源产地推进（尤其稀土走廊）
          let pull = 0;
          for (const n of (s.g.nb[id] || [])) {
            const nr = E.info(s, n);
            if (!nr.res || s.owner[n] === p) continue;
            const ncnt = ri[nr.res] || 0;
            const onRail = (s.g.rail[id] || []).includes(n) ? 1.25 : 1.0;
            if (nr.res === 'rare' && ncnt < 3) pull = Math.max(pull, (ncnt === 0 ? 0.9 : 0.55) * onRail);
            else if (ncnt === 0) pull = Math.max(pull, 0.45 * onRail);
          }
          v += pull;
        }
      }
      if (nearIsolated(id)) v += 0.60;
      if (gApp && gApp.dist[id] !== undefined && gApp.dist[id] < gApp.minD) {
        v += Math.max(0.7, 2.0 - gApp.dist[id] * 0.22) * (gApp.rem <= 3 ? 1.35 : 1);
      }
      out.push({ a: { type: 'expand', id }, cost: 1, v });
    }
    // 狂热模式：金币征调（每回合 1 次，8 金换 +1 AP），作为高金币储备的出口
    if (E.canRally(s, p)) {
      const rc = E.costOf(s, p, { type: 'rally' });
      const reserve = rc.gold + 4;
      if (pl.ap <= 1 && pl.gold >= reserve) {
        out.push({ a: { type: 'rally' }, cost: 0.5, v: pl.ap === 0 ? 1.6 : 0.9 });
      }
    }
    // 进攻（含 V2.9/V3.0 断链打击 + 主动挂围攻佯攻 + 围攻叠层）
    const myRi = s.rules.resources ? E.resourceInfo(s, p) : null;
    const hasLockedRival = s.order.some((x) => x !== p && E.areLockedRivals(s, p, x));
    const maxPrep = s.rules.prepareMax ?? 3;
    const curPrep = pl.prep || 0;
    let hasWinAttack = false, hasHardTarget = false;
    for (const id of E.legalTargets(s, p, 'attack')) {
      const pv = E.preview(s, p, id);
      const r = E.info(s, id);
      const kn = E.knownLevel(s, p, id);
      const o = s.owner[id];
      const lockedRival = E.areLockedRivals(s, p, o);
      const opinion = E.opinion(s,p,o);
      if (s.foreign && E.isAllied(s,p,o) && opinion > -41) continue;
      const stance = -opinion / 23 - (E.march(s,p,id) > 2 ? 0.8 : 0);
      const onBlocCall = !!E.activeBlocCall(s, p, id);
      const oMl = s.rules.marketLink ? E.marketLinkInfo(s, o) : null;
      const oRi = s.rules.resources ? E.resourceInfo(s, o) : null;
      const isEnemyCap = s.players[o].capital === id;
      const breaksNet = !!(oMl && oMl.linkedIds.has(id) && ((s.g.rail[id] || []).length > 0 || r.port === 1));
      const breaksRes = !!(oRi && oRi.connected.has(id));
      const loot = E.industryLootReady(s, id);
      const lootReady = !!(loot && loot.ready);
      const breaksProv = !story && E.provinceProgress(s, o, r.pid).own >= E.provinceProgress(s, o, r.pid).need && s.g.provinces[r.pid].controllable;
      const cut = cutValue(s, o, id);

      if (!pv.win) {
        const maxAddPrep = E.canPrepare ? Math.max(0, maxPrep - curPrep) : 0;
        const sg = s.siege[id];
        const curStacks = sg && E.sameSiegeCamp(s, p, sg.by) && sg.round < s.round ? Math.max(1, sg.stacks || 1) : 0;
        const resist = s.rules.industrySiege && s.supplied[id] && s.level[id] > 0 && E.effI(s, id) >= 3 ? 1 : 0;
        const cap = s.rules.siegeBonusCap || 4;
        const curRaw = curStacks ? Math.min(cap, (s.rules.siegeBonus || 2) + (curStacks - 1)) : 0;
        const nextRaw = curStacks < 3 ? Math.min(cap, (s.rules.siegeBonus || 2) + curStacks) : curRaw;
        const nextGain = Math.max(0, (nextRaw - resist) - Math.max(0, curRaw - resist));
        const maxGain = Math.max(0, (Math.min(cap, (s.rules.siegeBonus || 2) + 2) - resist) - Math.max(0, curRaw - resist));
        if (pv.atk + maxAddPrep + (s.rules.siege ? maxGain : 0) > pv.def) hasHardTarget = true;
        // 主动挂围攻/叠层：进攻失败不再吞掉整军，允许带整军或联军接力叠围攻凿穿高防要塞
        if (s.rules.siege && roundsLeft(s) > 1) {
          const atkCost = E.costOf(s, p, { type: 'attack', id });
          const canBreakSoon = (nextGain > 0 || (curStacks > 0 && maxAddPrep > 0)) && (pv.atk + maxGain + maxAddPrep > pv.def);
          const apReady = s.rules.attackFree
            ? (pl.ap > 0 || !s.rules.mobilize || pl.mobilizedRound === s.round)
            : pl.ap >= atkCost.ap;
          if ((curStacks < 3 || maxAddPrep > 0) && canBreakSoon && pl.gold >= atkCost.gold + 1 && apReady) {
            let sv = 1.45 + (curPrep * 0.25) + (curStacks * 0.35) + (isEnemyCap ? 2.6 : 0) + (breaksRes ? 0.9 : 0) + (breaksNet ? 0.75 : 0) + (lootReady ? 0.75 : 0) + (breaksProv ? 0.8 : 0) + cut * 0.35 + (r.res && myRi && myRi[r.res] === 0 ? 0.7 : 0) + (lockedRival ? 0.9 : 0) + (onBlocCall ? 0.8 : 0);
            sv += stance * 0.6;
            if (gApp && gApp.dist[id] !== undefined && gApp.dist[id] < gApp.minD) sv += 0.7;
            if (offRem > 0) sv += 0.35;
            if (s.storyLateExhaust || s.storyFinalDuel) sv += 0.6;
            if (!kn.known) sv *= 0.72;
            out.push({ a: { type: 'attack', id }, cost: s.rules.attackFree ? 0.7 : Math.max(1, atkCost.ap), v: sv * st.atk });
          }
        }
        continue;
      }
      hasWinAttack = true;

      let v = 3.6 + specialPts(s, id) * 1.0 + provinceValue(s, p, id, 1) + (isEnemyCap ? 2 * s.rules.pointsCapitalCapture * 0.5 + 1.5 : 0);
      if (story) {
        const goal = s.campaign?.goals[p];
        if (goal && s.round <= goal.round && (goal.id === id || goal.second === id)) v += 3;
        if (gApp && gApp.dist[id] > 0 && gApp.dist[id] < gApp.minD) {
          v += Math.max(0.95, 2.6 - gApp.dist[id] * 0.24) * (gApp.rem <= 3 ? 1.4 : 1);
        }
        if (offRem > 0) v += offRem <= 2 ? 1.15 : 0.7;
        if (E.resistanceAt(s, id) === p) v += 1;
        const orig = startOwned[id];
        if (orig === p) v += 2.2;
        if (orig === o) {
          const r0 = E.info(s, id);
          v += 0.9;
          if (s.startCapitals && s.startCapitals[o] === id) v += 1.4;
          if (r0.provCap || r0.hub || r0.res) v += 0.65;
        }
        if (isEnemyCap) v += 3.0;
      }
      v += cut * 0.85;
      if (breaksProv) v += 1.7;
      if (breaksNet) v += 1.1;
      if (breaksRes) v += 1.25;
      if (!kn.known) v *= 0.65; else if (kn.stale) v *= 0.85;
      if (!s.supplied[id]) v += 0.90 + (E.isPersistentIsolation(s, id) ? 0.45 : 0);
      if (nearIsolated(id)) v += 0.40;
      if (lootReady) v += 1.05 + Math.min(2, s.players[o].gold) * 0.3;
      if (s.rules.resources && r.res && myRi) {
        const cnt = myRi[r.res] || 0;
        if (r.res === 'rare') v += cnt === 0 ? 2.2 : cnt === 1 ? 1.45 : cnt === 2 ? 0.95 : 0.3;
        else v += cnt === 0 ? 1.45 : cnt === 1 ? 0.6 : 0.35;
      }
      if (pv.rarePierce) v += 0.35 * pv.rarePierce;
      v += stance;
      if (lockedRival) v += 2.2;
      else if (hasLockedRival) v -= 1.0;
      if (plan) v += objective(s,p,id,plan);
      if (onBlocCall) v += 1.6 + E.opinion(s,p,E.commandGroup(s,p)?.leader)/50;
      out.push({ a: { type: 'attack', id }, cost: s.rules.attackFree ? 0.6 : 2, v: (v - 0.2) * st.atk });
    }
    // 整军备战：把富余 AP 与金币攒成下次进攻的破防爆发（尤其帮助小势力打破僵局）
    if (E.canPrepare && E.canPrepare(s, p) && roundsLeft(s) > 1) {
      const pc = E.costOf(s, p, { type: 'prepare' });
      let pvPrep = 0;
      if (hasHardTarget && !hasWinAttack) pvPrep = 2.0 + (curPrep > 0 ? 0.35 : 0);
      else if (hasHardTarget) pvPrep = 1.05;
      else if (!hasWinAttack && pl.gold >= pc.gold + 4) pvPrep = 0.85;
      if (pvPrep > 0) out.push({ a: { type: 'prepare' }, cost: pc.ap || 2, v: pvPrep * st.atk });
    }
    // 建设
    for (const id of E.legalTargets(s, p, 'build')) {
      const th = enemyThreat(s, p, id);
      let v = 0.05;
      const isCap = pl.capital === id;
      if (story && startOwned[id] === p) v += enemyThreat(s, p, id).can ? 1.0 : 0.35;
      if (story && isCap) v += 0.8;
      if (plan && th.can && (isCap || E.storyKeyValue(s,id))) v += 2*plan.urgency + (plan.transition ? 2 : 0);
      const goal = s.campaign?.goals[p];
      if (goal && s.round <= goal.round && (goal.id === id || goal.second === id)) v += 1.5;
      if (inAusterity && th.can && (isCap || E.storyKeyValue(s, id) > 0)) v += 0.55;
      if (story && startOwned[id] === p) {
        const r0 = E.info(s, id);
        if (r0.provCap || r0.hub || r0.res) v += 0.4;
      }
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
        if (offRem > 0) v *= 0.80;
        if (inAusterity && pl.gold < 14) v *= 0.72;
        out.push({ a: { type: 'industry', id }, cost: 2, v });
      }
    }
    // 城市特色规则：经济 / 交通 / 防御设施与发展方向
    if (s.rules.city) {
      const hor = Math.min(roundsLeft(s), 14);
      const ml = s.rules.marketLink ? E.marketLinkInfo(s, p) : null;
      for (const id of E.ownedIds(s, p)) {
        if (!s.supplied[id]) continue;
        const r = E.info(s, id);
        const front = E.isFrontier(s, id);
        if (!E.check(s, p, { type: 'commerce', id }) && hor > 3) {
          let v = (1 + (r.attr.P >= 4 ? 1 : 0)) * hor * 0.1 * st.econ - 0.2;
          if (ml && ml.pairs < (s.rules.marketPairCap || 3) && E.isMarketHubNode(s, id) && !E.isMarketNode(s, id) && (E.railNetworkCenter(s, id) || r.port === 1)) {
            if (ml.mktTotal <= ml.indTotal) v += ml.pairs === 0 ? 1.8 : ml.pairs === 1 ? 1.5 : 0.9;
          }
          if (offRem > 0) v *= 0.72;
          if (inAusterity && pl.gold < 14) v *= 0.68;
          out.push({ a: { type: 'commerce', id }, cost: 2, v });
        }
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
            if (ml && ml.pairs < (s.rules.marketPairCap || 3) && hasRail && !naturalStation && (E.effI(s, id) >= 3 || E.isMarketNode(s, id))) {
              v += 0.95;
            }
            const tc = E.costOf(s, p, { type: 'transport', id });
            out.push({ a: { type: 'transport', id }, cost: Math.max(0.6, tc.ap), v: v + (hor > 8 ? 0.05 : 0) });
          }
        }
        if (s.rules.railRepair) {
          const down = E.railRepairableAt(s, id, p);
          if (down.length && !E.check(s, p, { type: 'repair', id })) {
            let v = 0.95 + (front ? 0.25 : 0) + (s.fac[id].tr ? 0.2 : 0) + Math.min(3, down.length) * 0.08;
            if (ml && ml.pairs < (s.rules.marketPairCap || 3)) v += 0.35;
            const rc = E.costOf(s, p, { type: 'repair', id });
            out.push({ a: { type: 'repair', id }, cost: Math.max(0.5, rc.ap), v });
          }
        }
        if (s.rules.mobilize && !E.check(s, p, { type: 'mobilize', id })) {
          const threat = enemyThreat(s, p, id);
          const keyAsset = (myRi && myRi.connected.has(id) ? 0.8 : 0) + (ml && ml.linkedIds.has(id) ? 0.5 : 0) + (E.industryLootReady(s, id)?.ready ? 0.7 : 0);
          let v = threat.can ? 2.0 + (s.level[id] > 0 ? 0.5 : 0) + (E.effI(s, id) >= 3 ? 0.3 : 0) + keyAsset : 0.25;
          if (pl.capital === id) v += 0.3;
          v += (front ? 0.2 : 0);
          out.push({ a: { type: 'mobilize', id }, cost: 1, v });
        }
        for (const t of ['fort', 'fortress']) {
          if (E.check(s, p, { type: t, id })) continue;
          const lv = t === 'fort' ? 1 : 2;
          const th = enemyThreat(s, p, id);
          const th2 = enemyThreat(s, p, id, lv);
          const isCap = pl.capital === id;
          const isHq = !!(s.rules.theaters && E.theaterByHq && E.theaterByHq(s, p, id));
          const assetLoss = (myRi && myRi.connected.has(id) ? 3.5 : 0) + (ml && ml.linkedIds.has(id) ? 2.0 : 0) + (E.industryLootReady(s, id)?.ready ? 2.5 : 0) + (r.port === 1 ? 1.5 : 0) + (isHq ? 4.5 : 0);
          let v = 0.05;
          if (th.can) { const loss = 2 + specialPts(s, id) + (isCap ? 12 : 0) + cutValue(s, p, id) * 0.5 + assetLoss; v += th2.can ? loss * 0.1 : loss * 0.7; }
          else if (th.margin >= -1 && th.margin > -9) v += 0.25 + (isCap ? 0.4 : 0) + assetLoss * 0.15;
          if (t === 'fortress' && s.level[id] === 1) v += 0.30;
          const fc = E.costOf(s, p, { type: t, id });
          out.push({ a: { type: t, id }, cost: Math.max(0.5, fc.ap), v: v * st.def });
        }
        if (!E.check(s, p, { type: 'develop', id })) {
          const dir = r.attr.E >= 3 ? 'econ' : front ? 'defense' : r.attr.T >= 3 ? 'transport' : 'balanced';
          out.push({ a: { type: 'develop', id, dir }, cost: 1, v: 0.3 + (r.attr.E >= 3 ? 0.4 : 0) + (front && dir === 'defense' ? 0.3 : 0) });
        }
      }
      // 自建铁路：目标导向精选 1 条最高价值支线（点亮资源 / 促成产销 / 接入前线干线）
      if (s.rules.rail && E.customRailCount && E.customRailCount(s, p) < (s.rules.customRailCap ?? 6) && pl.ap >= 2 && pl.gold >= 8 && roundsLeft(s) > 4) {
        let bestRail = null, bestRailV = 0;
        const seenPair = new Set();
        for (const id of E.ownedIds(s, p)) {
          if (!s.supplied[id] || s.builtRound[id] === s.round) continue;
          const targets = E.buildRailTargets(s, p, id);
          for (const nb of targets) {
            const pk = E.railKey(id, nb);
            if (seenPair.has(pk)) continue;
            seenPair.add(pk);
            const act = { type: 'buildRail', id, to: nb };
            if (E.check(s, p, act)) continue;
            const c = E.costOf(s, p, act);
            if (!c || pl.gold < c.gold) continue;
            const r1 = E.info(s, id), r2 = E.info(s, nb);
            const n1 = E.railNeighbors(s, id).length > 0 || pl.capital === id;
            const n2 = E.railNeighbors(s, nb).length > 0 || pl.capital === nb;
            let rv = 0;
            if (myRi) {
              const off1 = r1.res && myRi.offline[r1.res]?.includes(id);
              const off2 = r2.res && myRi.offline[r2.res]?.includes(nb);
              if ((off1 && (myRi.connected.has(nb) || n2)) || (off2 && (myRi.connected.has(id) || n1))) rv += 2.9;
            }
            if (ml && ml.pairs < (ml.pairCap || s.rules.marketPairCap || 3)) {
              const isoInd1 = E.effI(s, id) >= 3 && !ml.linkedIds.has(id);
              const isoInd2 = E.effI(s, nb) >= 3 && !ml.linkedIds.has(nb);
              const isoMkt1 = E.isMarketNode(s, id) && !ml.linkedIds.has(id);
              const isoMkt2 = E.isMarketNode(s, nb) && !ml.linkedIds.has(nb);
              if (((isoInd1 || isoMkt1) && n2) || ((isoInd2 || isoMkt2) && n1)) rv += 2.0;
            }
            const f1 = E.isFrontier(s, id) && E.railNeighbors(s, id).length === 0;
            const f2 = E.isFrontier(s, nb) && E.railNeighbors(s, nb).length === 0;
            if ((f1 && n2) || (f2 && n1)) rv += 1.35;
            if (c.rough) rv -= 0.35;
            if (offRem > 0) rv *= 0.75;
            if (inAusterity && pl.gold < 16) rv *= 0.65;
            if (rv > bestRailV) { bestRailV = rv; bestRail = act; }
          }
        }
        if (bestRail && bestRailV >= 1.3) out.push({ a: bestRail, cost: 2, v: bestRailV });
      }
      // V4.0 战区指挥：在合适枢纽设立战区司令部 & 随战线变化动态切换战区态势
      if (s.rules.theaters && E.playerTheaters && E.theaterCap && roundsLeft(s) > 3) {
        const myTheaters = E.playerTheaters(s, p);
        const thCap = E.theaterCap(s, p);
        const hasOffense = myTheaters.some((t) => t.posture === 'offense');
        if (myTheaters.length < thCap && pl.ap >= 1 && pl.gold >= 9 && (E.territory(s, p) >= 4 || myTheaters.length === 0)) {
          const curAsgn = E.theaterAssignments(s, p);
          let bestHq = null, bestHqV = 0, bestPosture = 'logistics';
          for (const id of E.ownedIds(s, p)) {
            if (!s.supplied[id] || E.check(s, p, { type: 'buildTheater', id })) continue;
            const r = E.info(s, id);
            const threat = enemyThreat(s, p, id);
            let hv = (r.hub ? 1.0 : 0) + (r.provCap ? 0.8 : 0) + (pl.capital === id ? 0.6 : 0) + (E.railNeighbors(s, id).length > 0 ? 0.5 : 0);
            if (myTheaters.length > 0 && !curAsgn.byCity[id]) hv += 1.3; // 优先覆盖当前战区盲区
            const adjEnemy = s.g.nb[id].some((n) => s.owner[n] && s.owner[n] !== p && !E.isAllied(s, p, s.owner[n]));
            const adjNeutral = s.g.nb[id].filter((n) => !s.owner[n]).length;
            if (threat.can) hv -= 1.8; // 避免把司令部摆在立刻会被斩首的炮口
            else if (adjEnemy) hv += 0.3;
            let minD = 9;
            for (const t of myTheaters) minD = Math.min(minD, E.distance(s.g, id, t.hq, 6));
            if (myTheaters.length > 0) hv += Math.min(1.2, (minD - 1) * 0.45);
            if (hv > bestHqV) {
              bestHqV = hv; bestHq = id;
              bestPosture = (!hasOffense && (adjEnemy || s.g.nb[id].some((n) => s.owner[n] === p && E.isFrontier(s, n)))) ? 'offense' : (adjNeutral >= 2 ? 'mobile' : 'logistics');
            }
          }
          if (bestHq && bestHqV >= 1.1) {
            out.push({ a: { type: 'buildTheater', id: bestHq, posture: bestPosture }, cost: 1, v: 1.5 + Math.min(1.2, bestHqV * 0.4) });
          }
        }
        if (myTheaters.length && pl.gold >= 7) {
          const asgn = E.theaterAssignments(s, p);
          let bestOffenseId = null, bestOffenseScore = 0;
          const statsMap = {};
          for (const t of myTheaters) {
            const mem = asgn.members[t.id] || [];
            let enemyFront = 0, neutralFront = 0, underPressure = 0;
            for (const cid of mem) {
              if (!s.supplied[cid]) continue;
              if (s.g.nb[cid].some((n) => s.owner[n] && s.owner[n] !== p && !E.isAllied(s, p, s.owner[n]) && !E.activePact(s, p, s.owner[n]))) {
                enemyFront++;
                if (enemyThreat(s, p, cid).can) underPressure++;
              }
              if (s.g.nb[cid].some((n) => !s.owner[n])) neutralFront++;
            }
            statsMap[t.id] = { enemyFront, neutralFront, underPressure, size: mem.length };
            const offScore = enemyFront * 1.4 - underPressure * 0.5;
            if (enemyFront > 0 && offScore > bestOffenseScore) { bestOffenseScore = offScore; bestOffenseId = t.id; }
          }
          for (const t of myTheaters) {
            const sm = statsMap[t.id];
            let want = t.posture;
            if (sm.enemyFront === 0) want = sm.neutralFront >= 2 ? 'mobile' : 'logistics';
            else if (t.id === bestOffenseId && !inAusterity) want = 'offense';
            else if (sm.underPressure >= 2 || (s.rules.story && (s.epoch?.[p] ?? 100) < 68)) want = 'defense';
            else want = sm.neutralFront >= 2 ? 'mobile' : 'defense';
            if (want !== t.posture && !E.check(s, p, { type: 'setTheaterPosture', id: t.hq, posture: want })) {
              const urgency = (t.posture === 'defense' && want === 'offense') || (t.posture === 'offense' && sm.enemyFront === 0) ? 2.1 : 1.35;
              out.push({ a: { type: 'setTheaterPosture', id: t.hq, posture: want }, cost: 0.4, v: urgency });
            }
          }
        }
      }
    }
    // 侦察：对紧邻前线、若已知则可进攻的真正敌方目标（不侦察盟友/宗藩/停战方）
    for (const id of s.g.ids) {
      const o = s.owner[id];
      if (!o || o === p) continue;
      if (E.isAllied(s, p, o) || E.activePact(s, p, o) || E.vassalOf(s, p) === o || E.vassalOf(s, o) === p) continue;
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
    // 外交：联盟召集令
    const call = blocCallTarget(s, p, st.difficulty, plan);
    if (call) {
      const callRival = call.id && s.owner[call.id] && E.areLockedRivals(s, p, s.owner[call.id]);
      out.push({ a: call, cost: Math.max(0.5, (E.blocCallCost ? E.blocCallCost(s).ap : 1)), v: (callRival ? 1.8 : 0.8) + (plan ? 2 + cooperation(s,p,call.id,plan) : 0) });
    }
    // 外交：联盟后的主动退出选项（含被盟友完全包死无敌可打、或天下疲敝期自由联盟破局）
    if (E.isAllied(s, p) && s.players[p].gold >= (s.rules.betrayalCost ?? 10)) {
      const b = E.findBloc(s, p);
      if (!b || !b.locked || !E.hasBlocExternal(s, b)) {
        const hostile = b?.members.some(o => o !== p && E.opinion(s,p,o) <= -41);
        const noFront = !E.legalTargets(s, p, 'expand').length &&
          !E.legalTargets(s, p, 'attack').some((id) => !E.isAllied(s, p, s.owner[id]));
        const boxedOut = s.round >= 14 && noFront && pl.gold >= Math.max(18, (s.rules.betrayalCost ?? 10) + 6);
        const exhaustBreak = !!s.storyLateExhaust && (noFront || (!hasWinAttack && !hasHardTarget && pl.gold >= 20));
        if (!E.check(s,p,{type:'breakAlliance'})) {
          out.push({ a: { type: 'breakAlliance' }, cost: 0.6, v: (hostile || boxedOut || exhaustBreak) ? 2.6 : 0.1 });
        }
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

  function evaluate(s, p, difficulty) {
    if (s.phase === 'over' && s.winner === 'draw') return 0;
    if (s.phase !== 'over' && !s.order.includes(p)) return -1e6;
    if (s.phase === 'over') return (s.winners?.includes(p) || s.recognized?.includes(p) || s.winner === p) ? 1e7 : -1e7;
    const story = !!s.rules.story;
    let enemyBest = 0;
    for (const o of rivals(s, p)) enemyBest = Math.max(enemyBest, story ? (s.epoch?.[o] ?? 100) : E.total(s, o));
    const team = E.victoryGroup(s,p);
    const pl = s.players[p];
    let v = story ? (((s.epoch?.[p] ?? 100) - enemyBest) * 35) : ((E.total(s, p) - enemyBest) * 10);
    if (team) {
      const mean = team.members.reduce((n,x) => n+(s.epoch[x] || 0),0)/team.members.length;
      v += (mean-s.epoch[p])*17.5;
    }
    const plan = strategy(s,p,difficulty);
    if (plan) {
      if (plan.urgency) {
        // 逼近截止回合时，用与最强对手的真实分差逐步替换单方世祚差。
        const weight = (plan.high ? 0.55 : 0.3) + plan.urgency * (plan.high ? 0.45 : 0.6);
        v = v*(1-weight) + plan.margin*55*weight;
      }
      for (const o of plan.friends) {
        if (!s.order.includes(o)) continue;
        if (o !== p) {
          v -= crisis(s,o)*(plan.high ? 10 : 5);
          for (const id of s.g.ids) if (s.owner[id] === o && !s.supplied[id]) v -= plan.high ? 6 : 3;
        }
        const goal = s.campaign.goals[o];
        if (goal && goal.round >= s.round && goal.round-s.round <= 2) {
          for (const id of [goal.id,goal.second]) if (id && s.owner[id] === o) v += 12;
          if (E.territory(s,o) >= goal.count) v += 5;
        }
      }
      if (plan.high && s.politics) v += s.politics.merit[p].points*0.3;
      if (plan.role) {
        v += Math.min(pl.gold,8)*0.7 + (pl.prep || 0)*2;
        for (const id of s.g.ids) if (s.owner[id] === p && s.supplied[id]) {
          const r = E.info(s,id);
          if (plan.role === 'central' ? r.hub || r.provCap :
              plan.role === 'base' ? E.resistanceAt(s,id) === p : s.startOwned[id] === p) v += 3;
        }
      }
      if (E.activeBlocCall(s,p)) v += 4;
    }
    if (story && s.campaign?.goals?.[p]) {
      const g = s.campaign.goals[p];
      if (s.round <= g.round && g.second) {
        if (s.owner[g.second] === p) v += 16;
        else {
          const ga = goalApproach(s, p);
          if (ga) v += Math.max(0, 12 - ga.minD) * (ga.rem <= 3 ? 5.5 : 4.0);
        }
      }
    }
    v += pl.gold * 0.15 + pl.ap * 2 + (pl.prep || 0) * 1.4;
    v += (E.cityIncome(s, p).income || 0) * 0.7;
    let supplied = 0;
    for (const id of s.g.ids) if (s.owner[id] === p && s.supplied[id]) supplied++;
    v += supplied * 0.7;
    if (!story) v += E.provinceControl(s, p).length * 1.5;
    if (!pl.capital) v -= story ? 30 : 18;
    else {
      for (const o of rivals(s, p)) {
        if (!E.hasSuppliedNeighbor(s, pl.capital, o)) continue;
        const atk = E.attackPower(s, o, pl.capital).total;
        const def = E.defensePower(s, pl.capital, s.level[pl.capital]).total;
        if (atk > def) v -= (story ? 28 : 16) + (atk - def) * 2;
      }
    }
    // V2.9 产销网络评估
    if (s.rules.marketLink) {
      const myMl = E.marketLinkInfo(s, p);
      let enemyPairs = 0;
      for (const o of rivals(s, p)) enemyPairs = Math.max(enemyPairs, E.marketLinkInfo(s, o).pairs);
      v += (myMl.pairs - enemyPairs) * 3.8 + (myMl.mobilizedReady ? 1.0 : 0);
    }
    // V3.0 战略资源点亮评估（按档位计分，稀土 1/2/3+ 座有明确梯度）
    if (s.rules.resources) {
      const resScore = (ri) => {
        const e = ri.energy || 0, st = ri.steel || 0, gr = ri.grain || 0, ra = ri.rare || 0;
        return (e >= 3 ? 6.5 : e === 2 ? 5.5 : e === 1 ? 4.0 : 0)
          + (st >= 3 ? 6.5 : st === 2 ? 5.5 : st === 1 ? 4.0 : 0)
          + (gr >= 3 ? 6.0 : gr === 2 ? 5.0 : gr === 1 ? 3.8 : 0)
          + (ra >= 3 ? 9.5 : ra === 2 ? 7.5 : ra === 1 ? 4.5 : 0);
      };
      const myRi = E.resourceInfo(s, p);
      let enemyBest = 0;
      for (const o of rivals(s, p)) enemyBest = Math.max(enemyBest, resScore(E.resourceInfo(s, o)));
      v += resScore(myRi) - enemyBest;
    }
    // 围攻态势评估：中/高难度搜索能识别“本回合挂围攻 → 下回合破防”的价值
    if (s.rules.siege && s.siege) {
      for (const sid in s.siege) {
        const sg = s.siege[sid];
        if (!sg || !E.sameSiegeCamp(s, p, sg.by) || !s.owner[sid] || s.owner[sid] === p || E.isAllied(s, p, s.owner[sid])) continue;
        const o = s.owner[sid];
        v += (s.players[o].capital === sid ? 5.5 : 2.6) + (E.info(s, sid).res ? 1.4 : 0) + (E.effI(s, sid) >= 3 ? 1.0 : 0);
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
    // 候选多样性保护：避免搜索前 limit 槽全被同类扩张占满，确保最强进攻/建设/商业/抢修至少有探索席位
    const picked = [];
    const seen = new Set();
    const take = (item) => {
      const k = item.c.a.type + ':' + (item.c.a.id || '');
      if (seen.has(k)) return;
      seen.add(k); picked.push(item.c);
    };
    for (const item of row) {
      if (picked.length >= Math.max(1, limit - 2)) break;
      take(item);
    }
    for (const group of [['attack'], ['fort', 'fortress', 'mobilize', 'repair'], ['commerce', 'transport', 'industry']]) {
      if (picked.length >= limit) break;
      const top = row.find((x) => group.includes(x.c.a.type) && !seen.has(x.c.a.type + ':' + (x.c.a.id || '')));
      if (top && top.score > 0.35) take(top);
    }
    for (const item of row) {
      if (picked.length >= limit) break;
      take(item);
    }
    return picked;
  }

  /** 只模拟对手一个完整行动阶段，使用低难度 AI，作为搜索后的回应估计。 */
  function opponentReply(state, p, style, deadline) {
    const q = state;
    if (q.phase !== 'playing') return q;
    if (q.current === p) E.endPhase(q, p);
    let guard = 0;
    while (q.phase === 'playing' && q.current !== p && guard++ < 12 && Date.now() < deadline) {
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
    style = {...style, difficulty:style?.difficulty || 'medium'};
    const scores = new WeakMap();
    const scoreOf = state => {
      if (!scores.has(state)) scores.set(state,evaluate(state,p,style.difficulty));
      return scores.get(state);
    };
    const started = Date.now();
    const budget = style.budgetMs || 1200;
    const root = searchState(s, p, openInfo);
    let beam = [{ state: root, first: null }];
    const terminals = [];
    const WIDTH = 5, TOP = 6, MAX_DEPTH = 5;
    for (let depth = 0; depth < MAX_DEPTH; depth++) {
      const next = [];
      for (const node of beam) {
        if (node.state.phase !== 'playing' || node.state.current !== p || node.state.mustChoose === p) { terminals.push(node); continue; }
        if (Date.now() - started > budget * 0.75) { terminals.push(node); continue; }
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
      next.sort((a, b) => scoreOf(b.state) - scoreOf(a.state));
      beam = next.slice(0, WIDTH);
      if (Date.now() - started > 1200) break;
    }
    for (const node of beam) if (!terminals.includes(node)) terminals.push(node);
    if (!terminals.length) return null;
    const top = terminals.sort((a, b) => scoreOf(b.state) - scoreOf(a.state)).slice(0, 4);
    const replyTime = Math.max(0, (started + budget - Date.now()) / top.length);
    let best = null, bestScore = -Infinity;
    for (const node of top) {
      if (!node.first) continue;
      const after = replyTime < 30 ? node.state : opponentReply(E.clone(node.state), p, style, Date.now()+replyTime);
      const score = scoreOf(after) + scoreOf(node.state) * 0.15;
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
    return evaluate(q, p, style.difficulty);
  }

  /**
   * 难度高：在当前行动阶段内构建 UCT 树，叶节点用低难度策略 rollout。
   * 与旧版根节点 UCT 不同，会继续展开“我方后续行动”，搜索完整回合连招。
   */
  function mctsChoose(s, p, style, openInfo) {
    style = {...style,difficulty:'high'};
    const rootState = searchState(s, p, openInfo);
    if (rootState.phase !== 'playing' || rootState.current !== p || rootState.mustChoose === p) return null;
    const started = Date.now();
    const deadline = started + (style.budgetMs || 1600);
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
      // 给根节点的其他候选留出推演时间，避免大剧本只试到第一步。
      const slice = Math.max(5, Math.floor((style.budgetMs || 1600)/12));
      let val = rolloutValue(q, p, style, startRound, Math.min(deadline, Date.now()+slice));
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

  function chooseTutorial(s, p) {
    const pl = s.players[p];
    if (!pl || pl.ap < s.rules.ap) return { type: 'end' };
    const exps = E.legalTargets(s, p, 'expand');
    if (exps.length && E.territory(s, p) < 7) {
      const c = E.costOf(s, p, { type: 'expand', id: exps[0] });
      if (c && pl.ap >= c.ap && pl.gold >= c.gold) return { type: 'expand', id: exps[0] };
    }
    for (const id of E.ownedIds(s, p)) {
      if (!s.supplied[id] || E.isFrontier(s, id)) continue;
      if (s.rules.city && !E.check(s, p, { type: 'develop', id })) {
        return { type: 'develop', id, dir: 'econ' };
      }
    }
    return { type: 'end' };
  }

  function chooseAction(s, p, style, difficulty, openInfo) {
    if (difficulty === 'tutorial' || s.tutorialMode) return chooseTutorial(s, p);
    style = {...style,difficulty};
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

  /** AI 盟主选择召集令目标：优先与最多成员接壤的敌城。 */
  function blocCallTarget(s, p, difficulty, plan = strategy(s,p,difficulty)) {
    if (s.phase !== 'playing' || s.surrender || s.allianceOffer) return null;
    const bloc = E.commandGroup(s, p);
    if (!bloc || bloc.leader !== p) return null;
    if (E.activeBlocCall(s, p)) return null;
    if (bloc.lastCallRound != null && s.round - bloc.lastCallRound < (s.rules.blocCallInterval ?? 5)) return null;
    const cost = E.blocCallCost(s);
    const pl = s.players[p];
    if (pl.ap < cost.ap || pl.gold < cost.gold) return null;
    let best = null, bestV = 0;
    for (const id of s.g.ids) {
      const owner = s.owner[id];
      if (!owner || owner === p || E.isAllied(s, p, owner)) continue;
      if (!bloc.members.some((m) => s.g.nb[id].some((n) => s.owner[n] === m))) continue;
      const a = { type: 'blocCall', id, mode: 'attack' };
      if (E.check(s, p, a)) continue;
      const adj = bloc.members.reduce((n, m) => n + s.g.nb[id].filter((x) => s.owner[x] === m).length, 0);
      const def = E.defensePower(s, id, E.knownLevel(s,p,id).level).total;
      let v = adj * 0.5 + (s.players[owner].capital === id ? 0.5 : 0) + Math.max(0, 8 - def) * 0.12 + (E.areLockedRivals(s, p, owner) ? 1.5 : 0);
      if (plan) {
        const front = bloc.members.filter(m => s.g.nb[id].some(n => s.owner[n] === m && s.supplied[n]));
        const needsGold = front.some(m => s.players[m].gold <= 5 && E.attackPower(s,m,id).total > def);
        const needsAttack = front.some(m => E.attackPower(s,m,id).total === def);
        if (needsGold && !needsAttack) a.mode = 'gold';
        v += objective(s,p,id,plan) + (needsAttack || needsGold ? 2 : 0) + front.length;
      }
      if (v > bestV) { bestV = v; best = a; }
    }
    return best;
  }

  function isBitterRival(s, a, b) {
    return E.mutual(s, a, b) <= -35;
  }
  function hasBitterInBloc(s, p, bloc) {
    return !!(bloc && bloc.members.some((m) => isBitterRival(s, p, m)));
  }

  /** AI 发起/参与联盟：盟主邀请未结盟者，未结盟者可申请加入现有联盟或与同阵营结盟。 */
  function partnerValue(s,p,o) {
    return diploPower(s,o) + E.opinion(s,p,o) * 0.65 + E.opinion(s,o,p) * 0.35;
  }
  function allianceTarget(s, p) {
    if (s.tutorialMode) return null;
    if (s.phase !== 'playing' || s.order.length < 3 || s.surrender || s.allianceOffer) return null;
    const pl = s.players[p];
    if (pl.allianceRound === s.round) return null;
    const top = globalLeader(s);
    const myBloc = E.findBloc(s, p);
    const switchTo = s.campaign?.switchSide?.[p];
    if (!myBloc && switchTo && s.foreign?.events['switch|'+p] && s.order.includes(switchTo)) {
      const leader = E.findBloc(s,switchTo)?.leader;
      if (leader && !E.check(s,p,{type:'alliance',to:leader})) return leader;
    }
    if (s.storyLateExhaust) return null;
    if (myBloc) {
      if (myBloc.leader !== p || top === p || myBloc.members.length >= E.blocCap(s)) return null;
      const candidates = s.order
        .filter((o) => o !== p && o !== top && !E.findBloc(s, o) && sharesBorder(s, p, o) && !hasBitterInBloc(s, o, myBloc))
        .map((o) => ({ o, v: partnerValue(s,p,o) }))
        .sort((a, b) => b.v - a.v);
      for (const x of candidates) {
        const info = E.allianceRequestInfo(s, p, x.o);
        if (info.error || !info.cost || pl.ap < info.cost.ap || pl.gold < info.cost.gold) continue;
        return x.o;
      }
      return null;
    }
    const totals = s.order.map((o) => ({ o, v: diploPower(s, o) })).sort((a, b) => b.v - a.v);
    const leader = totals[0]; const me = totals.find((x) => x.o === p);
    if (!leader || !me || me.v >= leader.v) return null;
    // 优先申请加入现有联盟（避免所有人都另起山头）；只考虑有共同边界且不含世仇的联盟。
    const blocs = E.ensureBlocs(s).slice()
      .filter((b) => b.leader !== p && b.leader !== leader.o && b.members.length < E.blocCap(s) && sharesBorder(s, p, b.leader) && !hasBitterInBloc(s, p, b))
      .sort((a, b) => partnerValue(s,p,b.leader) - partnerValue(s,p,a.leader));
    for (const b of blocs) {
      const info = E.allianceRequestInfo(s, p, b.leader);
      if (info.error || !info.cost || pl.ap < info.cost.ap || pl.gold < info.cost.gold) continue;
      return b.leader;
    }
    // 没有可加入的联盟时，找一个有共同边界且非世仇的非领先者共同建盟。
    const candidates = s.order
      .filter((o) => o !== p && o !== leader.o && !E.findBloc(s, o) && sharesBorder(s, p, o) && !isBitterRival(s, p, o))
      .map((o) => ({ o, v: partnerValue(s,p,o) }))
      .sort((a, b) => b.v - a.v);
    for (const x of candidates) {
      const info = E.allianceRequestInfo(s, p, x.o);
      if (info.error || !info.cost || pl.ap < info.cost.ap || pl.gold < info.cost.gold) continue;
      return x.o;
    }
    return null;
  }

  /** AI 是否接受入盟/称臣/割地/和亲请求。 */
  function acceptAlliance(s, p, from) {
    if (!s.players[p] || !s.players[from] || p === from || s.order.length < 3) return false;
    if (s.tutorialMode) return true;
    if (isBitterRival(s, p, from)) return false;
    if (hasBitterInBloc(s, p, E.findBloc(s, from)) || hasBitterInBloc(s, from, E.findBloc(s, p))) return false;
    if (E.opinion(s, p, from) <= -35) return false;
    const offer = s.allianceOffer;
    const role = offer && offer.to === p ? (offer.role || 'found') : 'found';
    const mine = E.findBloc(s, p), theirs = E.findBloc(s, from);
    const top = globalLeader(s);
    // 第一势力不会加入别人的联盟，也不接受别人加入自己；避免“谁发起都秒组联合政府”。
    const realigning = s.foreign?.events['switch|'+from] && s.campaign.switchSide[from] === p;
    if (!realigning && s.storyLateExhaust) return false;
    if (!realigning && (p === top || from === top)) return false;
    // 现行联盟没有自动参战义务，远距离成员既不能借道补给，也不能替你挡刀。
    if (!sharesBorder(s, p, from)) return false;
    const myPower = diploPower(s, p);
    const theirPower = diploPower(s, from);
    if (role === 'join') {
      if (!mine || mine.leader !== p || theirs || mine.members.length >= E.blocCap(s)) return false;
      if (theirPower > myPower * (1.35 + E.opinion(s,p,from)/300)) return false;
      return true;
    }
    if (mine) return false;
    if (role === 'invite') {
      if (!theirs || theirs.leader !== from || theirs.members.length >= E.blocCap(s)) return false;
    } else if (theirs) return false;
    const join = E.allianceJoinCost(s);
    if (s.players[p].gold < join.gold) return false;
    // 自己明显更强、又没有邻国压境时，不加入一个更弱联盟当搬运工。
    if (myPower > theirPower * (1.35 + E.opinion(s,p,from)/300) && borderThreat(s, p) <= myPower * 0.95) return false;
    return true;
  }

  function acceptDiplo(s, p) {
    const offer = s.diploOffer;
    if (!offer || offer.to !== p || p === offer.by) return false;
    if (s.tutorialMode) return true;
    if (offer.kind === 'vassal') {
      if (E.vassalOf(s, p) || E.findBloc(s, offer.by) || E.vassalOf(s, offer.by)) return false;
      const count = Object.values(s.vassalOf || {}).filter((z) => z === p).length;
      if (count >= E.vassalCap(s)) return false;
      return !E.blockedPartner(s,p,offer.by) && diploPower(s, p) + E.opinion(s,p,offer.by)/4 >= diploPower(s, offer.by);
    }
    if (offer.kind === 'peace') return wantsPeace(s, p, offer.by, offer.city);
    if (offer.kind === 'marriage') return marriageValue(s, p, offer.by, offer.res || 'energy') >= 3.2;
    return false;
  }

  function otherFrontThreat(s, p, excluded) {
    return s.order.reduce((max, o) => {
      if (o === p || o === excluded || E.isAllied(s, p, o) || E.activePact(s, p, o) || !sharesBorder(s, p, o)) return max;
      if (E.vassalOf(s, p) === o || E.vassalOf(s, o) === p) return max;
      return Math.max(max, diploPower(s, o));
    }, 0);
  }

  function capitalInReach(s, p, to) {
    const id = s.players[to].capital;
    if (!id || s.owner[id] !== to || !E.hasAttackSource(s, id, p)) return false;
    const attack = { type: 'attack', id };
    return s.players[p].gold >= E.costOf(s, p, attack).gold && E.preview(s, p, id).win;
  }

  function cessionValue(s, city) {
    const r = E.info(s, city);
    return 1 + Number(!!r.provCap) + Number(!!r.hub) + Number(!!r.res);
  }

  function wantsPeace(s, p, from, city) {
    if (!city || s.owner[city] !== from) return false;
    const mine = Math.max(1, diploPower(s, p));
    const theirs = Math.max(1, diploPower(s, from));
    const thirdFront = otherFrontThreat(s, p, from);
    const value = cessionValue(s, city);
    if (capitalInReach(s, p, from) && thirdFront < mine && value < 4) return false;
    if (mine >= theirs * 2 && thirdFront < mine && value < 3) return false;
    const pressure = Math.min(3, thirdFront / mine * 2 + Math.max(0, theirs / mine - 1));
    return value + pressure + E.opinion(s, p, from) / 25 >= 2;
  }

  function marriageValue(s, p, to, resource) {
    if ((s.storyMeta && s.storyMeta.noMarriage) || E.areLockedRivals(s, p, to)) return -Infinity;
    const mine = Math.max(1, diploPower(s, p));
    const theirs = Math.max(1, diploPower(s, to));
    const op = E.opinion(s, p, to);
    const border = sharesBorder(s, p, to);
    if (op <= -40 || capitalInReach(s, p, to)) return -Infinity;
    const otherThreat = otherFrontThreat(s, p, to);
    // 没有其他方向威胁时，不为了和平而把唯一接壤的对手和亲冻住。
    if (border && otherThreat < mine * 0.55) return -Infinity;
    let value = (s.rules.marriageIncome ?? 2) * 0.4;
    if (border) {
      value += Math.min(2.4, theirs / mine * 1.5);
      if (mine >= theirs * 1.6 && otherThreat < mine) value -= 3;
    }
    if (s.rules.marriageResourceShare) {
      const stock = E.resourceInfo(s, p)[resource];
      const partnerStock = E.resourceInfo(s, to)[resource];
      if (partnerStock > 0) value += stock === 0 ? 2.6 : stock < 3 ? 0.8 : 0;
      else if (stock > 0) value += 0.6;
    }
    return value + op / 32;
  }

  /** AI 主动称臣、和亲或割地；入盟后仍可和联盟外势力和亲。 */
  function diploTarget(s, p, difficulty) {
    if (difficulty === 'tutorial' || s.tutorialMode) return null;
    if (s.phase !== 'playing' || s.order.length < 3 || s.surrender || s.allianceOffer || s.diploOffer) return null;
    const pl = s.players[p];
    const suz = E.vassalOf(s, p);
    const target = s.campaign?.switchSide?.[p];
    if (target && s.order.includes(target) && E.findBloc(s,target) && pl.gold >= 15 &&
        E.opinion(s,p,target) >= 0 && !E.check(s,p,{type:'breakAlliance'})) {
      const patron = E.findBloc(s,p).leader;
      if (E.opinion(s,p,patron) <= E.opinion(s,p,target) || s.epoch[patron] < 65) return {type:'breakAlliance'};
    }
    const plan = strategy(s,p,difficulty);
    if (plan && s.foreign) {
      const support = strategicSupport(s,p,plan);
      if (support) return support;
      if (plan.transition && pl.ap >= 2 && pl.gold >= 9 && s.foreign.visits[p] !== s.round) {
        const ally = plan.war.members.find(o => o !== p && o !== plan.war.leader && o !== plan.war.rival &&
          s.order.includes(o) && sharesBorder(s,p,o) && E.mutual(s,p,o) < 65 && !E.check(s,p,{type:'envoy',to:o}));
        if (ally) return {type:'envoy',to:ally};
      }
    }
    if (s.foreign && pl.ap >= 2 && pl.gold >= 14 && s.foreign.visits[p] !== s.round) {
      const needy = s.order.filter(o => o !== p && s.players[o].gold <= 6 && E.opinion(s,p,o) >= 30 &&
        !E.check(s,p,{type:'aid',to:o})).sort((a,b) => {
          const team = E.victoryGroup(s,p);
          return (team ? Number(team.members.includes(b))-Number(team.members.includes(a)) : 0)
            || E.opinion(s,p,b)-E.opinion(s,p,a);
        });
      if (!plan && needy.length) return {type:'aid',to:needy[0]};
      const ally = !plan?.transition && E.findBloc(s,p)?.members.find(o => o !== p && E.mutual(s,p,o) < 41 &&
        E.opinion(s,p,o) >= 0 && sharesBorder(s,p,o) && !E.check(s,p,{type:'envoy',to:o}));
      if (ally) return {type:'envoy',to:ally};
    }
    if (suz) {
      if (!E.check(s, p, { type: 'breakVassal' })) {
        const myPower = diploPower(s, p), suzPower = Math.max(1, diploPower(s, suz));
        const suzEpoch = s.epoch ? (s.epoch[suz] ?? 100) : 100;
        const thirdThreat = otherFrontThreat(s, p, suz);
        const suzDying = !!s.rules.story && suzEpoch < 25;
        const strongEnough = myPower >= suzPower * 0.75 && thirdThreat < myPower * 1.15;
        const status = E.bond(s,p);
        if (status === '自治' && (suzEpoch < 65 || (E.opinion(s,p,suz) < 40 && !E.legalTargets(s,p,'attack').length && !E.legalTargets(s,p,'expand').length))) return { type:'breakVassal' };
        if (status === '松散' && (suzEpoch < 75 || E.opinion(s,p,suz) < 0 || s.players[suz].pendingCapital)) return {type:'breakVassal'};
        if (suzDying || (strongEnough && status === '直属')) return { type: 'breakVassal' };
      }
      return null;
    }
    if (pl.diploRound === s.round) return null;
    const others = s.order.filter((o) => o !== p && !E.vassalOf(s, o));
    if (!others.length) return null;
    const affordable = (kind, to, city, resource) => {
      const { cost, error } = E.diploRequestInfo(s, p, kind, to, city, resource);
      return !error && pl.ap >= cost.ap && pl.gold >= cost.gold;
    };
    const myPower = diploPower(s, p);
    const strongest = others.filter(o => affordable('vassal', o))
      .sort((a, b) => diploPower(s, b) - diploPower(s, a))[0];
    if (strongest && myPower < diploPower(s, strongest) * 0.45) {
      return { type: 'vassal', to: strongest };
    }
    if (s.round >= 3) {
      let best = null, bestValue = -Infinity;
      for (const city of s.g.ids) {
        if (s.owner[city] !== p || s.players[p].capital === city) continue;
        for (const to of new Set(s.g.land[city].map(nb => s.owner[nb]))) {
          if (!to || to === p || myPower >= diploPower(s, to) * 0.7) continue;
          if (!affordable('peace', to, city) || !wantsPeace(s, to, p, city)) continue;
          const value = diploPower(s, to) / Math.max(1, myPower) - cessionValue(s, city) - Math.min(4, cutValue(s, p, city));
          if (value > bestValue) { bestValue = value; best = { type: 'peace', to, id: city }; }
        }
      }
      if (best) return best;
    }
    if (s.round < 3 || (s.storyMeta && s.storyMeta.noMarriage)) return null;
    let best = null, bestValue = -Infinity;
    for (const to of others) {
      if (!affordable('marriage', to)) continue;
      for (const res of ['rare', 'energy', 'steel', 'grain']) {
        const value = marriageValue(s, p, to, res);
        const partner = marriageValue(s, to, p, res);
        if (value < 3.2 || partner < 3.2) continue;
        const mutual = value + partner * 0.25;
        if (mutual > bestValue) { bestValue = mutual; best = { type: 'marriage', to, res }; }
      }
    }
    return best;
  }

  return { pickCapital, relocateCapital, chooseAction, chooseLow, candidates, planTurn, mctsChoose, allianceTarget, acceptAlliance, blocCallTarget, diploTarget, acceptDiplo };
});

