/* 山河对弈 · 界面与流程控制。规则全部在 Engine 中，这里只负责渲染与输入。 */
(function () {
  'use strict';
  const E = window.Engine, AIx = window.AI, D = window.GAME_DATA;
  const $ = (s) => document.querySelector(s);
  const NS = 'http://www.w3.org/2000/svg';
  const PN = E.PNAME;

  let G = null, graph = null, cfg = null, ctrl = { red: 'human', blue: 'human' };
  let sel = null, aiTimer = null, showSpecial = false, showTargets = false, showBlocView = false, showTheaterView = false, theaterPanelOpen = true, spectatorOver = false, showAllPlayers = false;
  const playerCardOpen = {};
  let logMineOnly = false;
  const AI_SPEED_KEY = 'china_pk_ai_speed';
  const AI_SPEEDS = ['1x', '3x', 'max'];
  const AI_SPEED_LABEL = { '1x': 'AI 1×', '3x': 'AI 3×', 'max': '⚡ 极速' };
  let aiSpeed = (() => { try { const v = localStorage.getItem(AI_SPEED_KEY); return AI_SPEEDS.includes(v) ? v : '1x'; } catch { return '1x'; } })();
  let aiPaused = false;
  let aiLastRenderAt = 0;
  let aiWorker = null, aiPending = null, aiRequestId = 0, aiWorkerBroken = false;
  const online = {
    ws: null, code: null, token: null, you: null, host: false,
    deadline: null, room: null, active: false, intentionalClose: false,
    reconnectTimer: null, pingTimer: null, rtt: null, status: '', saved: null, graphKey: '',
  };
  const ALL_PLAYERS = ['red', 'blue', 'green', 'gold', 'brown', 'purple', 'cyan', 'pink', 'orange', 'lime', 'teal', 'indigo', 'maroon', 'slate', 'sky', 'olive', 'coral', 'amber', 'magenta', 'violet', 'navy', 'mint', 'rose', 'sand', 'jade', 'cobalt', 'plum', 'aqua', 'bronze', 'salmon', 'lavender', 'emerald', 'charcoal', 'ivory', 'cerulean', 'rust'];
  const MODE_COUNT = { pve2: 2, eve2: 2, pvp3: 3, pve3: 3, 'pvp3-2h': 3, eve3: 3, pve4: 4, eve4: 4, pve5: 5, eve5: 5, pve6: 6, eve6: 6, pve7: 7, eve7: 7, pve8: 8, eve8: 8, pve9: 9, eve9: 9, pve10: 10, eve10: 10, pve11: 11, eve11: 11, pve12: 12, eve12: 12, pve13: 13, eve13: 13, pve14: 14, eve14: 14, pve15: 15, eve15: 15, pve16: 16, eve16: 16, pve36: 36, eve36: 36 };
  const modePlayers = (mode) => ALL_PLAYERS.slice(0, MODE_COUNT[mode] || 2);
  const isEveMode = (mode) => mode === 'eve' || /^eve(?:[2-9]|1[0-6]|36)$/.test(mode || '');
  const isAiMode = (mode) => mode === 'pve-red' || mode === 'pvp3-2h' || /^pve(?:[2-9]|1[0-6]|36)$/.test(mode || '') || isEveMode(mode);
  const isStoryMatch = (mt) => mt === 'story';
  const storyVariantOf = (score) => score === 'a' ? 'a' : 'v1';
  /** 1P VS 2P / 3P / 在线模式：信息全公开 */
  const openInfo = () => !!cfg && (cfg.mode === 'pvp-open' || cfg.mode === 'pvp3' || cfg.mode === 'pvp3-2h' || cfg.mode === 'online');
  let view = { k: 1, x: 0, y: 0 };
  const els = {}; const marks = {};

  const svg = $('#map'), vp = $('#viewport');
  svg.setAttribute('viewBox', `0 0 ${D.width} ${D.height}`);

  // ------------------------------------------------------------------ 构建静态地图
  function buildMap() {
    const layer = $('#regLayer'), mk = $('#markLayer');
    for (const r of D.regions) {
      if (r.kind === 'sansha') {
        const p = document.createElementNS(NS, 'path');
        p.setAttribute('d', r.d); p.dataset.id = r.id; p.setAttribute('class', 'reg');
        layer.appendChild(p); els[r.id] = p;
        const g = document.createElementNS(NS, 'g');
        const nm = text('nm', '三沙', r.lx, r.ly - 0.2);
        nm.dataset.tier = 1;
        const cap = text('cmk', '', r.lx, r.ly);
        const lv = text('lv', '', r.lx, r.ly + 5.5);
        g.append(nm, cap, lv); mk.appendChild(g);
        marks[r.id] = { nm, cap, lv };
        continue;
      }
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', r.d); p.dataset.id = r.id; p.setAttribute('class', 'reg');
      layer.appendChild(p); els[r.id] = p;
      const g = document.createElementNS(NS, 'g');
      const nm = text('nm', r.short, r.lx, r.ly - 0.2);
      nm.dataset.tier = r.area >= 1500 ? 1 : r.area >= 500 ? 2 : r.area >= 140 ? 3 : 4;
      const cap = text('cmk', '', r.lx, r.ly);
      const lv = text('lv', '', r.lx, r.ly + 5.5);
      g.append(nm, cap, lv);
      let subs = null;
      if (r.subLabels && r.subLabels.length) {
        subs = r.subLabels.map((sl) => {
          const st = text('nm', sl.text, sl.x, sl.y);
          st.style.display = 'none';
          g.appendChild(st);
          return st;
        });
      }
      mk.appendChild(g);
      marks[r.id] = { nm, cap, lv, subs };
    }
    $('#provMesh').setAttribute('d', D.provMesh);
    $('#outline').setAttribute('d', D.outline);
    labelK = null;
    applyView();
  }
  function text(cls, t, x, y) {
    const e = document.createElementNS(NS, 'text');
    e.setAttribute('class', cls); e.setAttribute('x', x); e.setAttribute('y', y); e.textContent = t; return e;
  }

  // ------------------------------------------------------------------ 视图（缩放 / 平移）
  let labelK = null, labelRaf = 0, lastLabelTier = null, lastLvShow = null, lastFontK = null, fontTimer = 0;
  let viewRaf = 0, interactTimer = 0;
  const mapWrapEl = $('#mapWrap');
  function markInteracting() {
    if (mapWrapEl) mapWrapEl.classList.add('interacting');
    if (interactTimer) clearTimeout(interactTimer);
    interactTimer = setTimeout(() => {
      interactTimer = 0;
      if (!drag && !pinch && mapWrapEl) mapWrapEl.classList.remove('interacting');
    }, 140);
  }
  function commitView() {
    viewRaf = 0;
    vp.setAttribute('transform', `translate(${view.x} ${view.y}) scale(${view.k})`);
    positionRadialMenu();
    if (window.GameTutorial) window.GameTutorial.schedulePosition();
    if (labelK === view.k) return;
    if (!labelRaf) {
      labelRaf = requestAnimationFrame(() => {
        labelRaf = 0;
        if (labelK !== view.k) updateLabelVisibility(false);
      });
    }
  }
  function applyView(immediate) {
    if (immediate) {
      if (viewRaf) { cancelAnimationFrame(viewRaf); viewRaf = 0; }
      commitView();
      return;
    }
    if (!viewRaf) viewRaf = requestAnimationFrame(commitView);
  }
  function updateLabelVisibility(forceFont) {
    labelK = view.k;
    const k = view.k;
    const maxTier = k < 1.5 ? 1 : k < 2.4 ? 2 : k < 4 ? 3 : 4;
    const lvShow = k >= 1.25;
    const tierChanged = maxTier !== lastLabelTier;
    const lvChanged = lvShow !== lastLvShow;
    const fontChanged = forceFont || lastFontK === null || Math.abs(k - lastFontK) / lastFontK >= 0.1;
    if (!tierChanged && !lvChanged && !fontChanged) {
      if (!fontTimer) fontTimer = setTimeout(() => { fontTimer = 0; updateLabelVisibility(true); }, 110);
      return;
    }
    if (fontChanged && fontTimer) { clearTimeout(fontTimer); fontTimer = 0; }
    const fsz = fontChanged ? (8.5 / k).toFixed(2) + 'px' : null;
    const ssz = fontChanged ? (7.2 / k).toFixed(2) + 'px' : null;
    const csz = fontChanged ? (11 / k).toFixed(2) + 'px' : null;
    const lsz = fontChanged ? (7 / k < 1.6 ? 1.6 : 7 / k).toFixed(2) + 'px' : null;
    for (const id in marks) {
      const m = marks[id];
      if (tierChanged) {
        const on = (+m.nm.dataset.tier <= maxTier || m.nm.dataset.cap === '1');
        m.nm.classList.toggle('show', on);
        m.nm.style.display = on ? 'block' : 'none';
      }
      if (lvChanged) {
        m.lv.style.display = lvShow || m.lv.dataset.big ? 'block' : 'none';
        if (m.subs) {
          const subOn = lvShow && (!G || (graph && graph.idSet.has(id)));
          for (const st of m.subs) { st.classList.toggle('show', subOn); st.style.display = subOn ? 'block' : 'none'; }
        }
      }
      if (fontChanged) {
        m.nm.style.fontSize = fsz;
        m.cap.style.fontSize = csz;
        m.lv.style.fontSize = lsz;
        if (m.subs) for (const st of m.subs) st.style.fontSize = ssz;
      }
    }
    if (tierChanged) lastLabelTier = maxTier;
    if (lvChanged) lastLvShow = lvShow;
    if (fontChanged) lastFontK = k;
    const sm = els['460300'];
    if (sm) sm.style.display = k > 1.05 ? '' : 'none';
  }
  function toSvg(cx, cy) { const pt = svg.createSVGPoint(); pt.x = cx; pt.y = cy; const m = svg.getScreenCTM().inverse(); const q = pt.matrixTransform(m); return { x: q.x, y: q.y }; }
  function zoomAt(factor, cx, cy) {
    markInteracting();
    const nk = Math.max(0.9, Math.min(14, view.k * factor)); factor = nk / view.k;
    const p = toSvg(cx, cy);
    view.x = p.x - (p.x - view.x) * factor; view.y = p.y - (p.y - view.y) * factor; view.k = nk;
    applyView(false);
  }
  svg.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.deltaY < 0 ? 1.18 : 1 / 1.18, e.clientX, e.clientY); }, { passive: false });
  let drag = null;
  const activePointers = new Map();
  let pinch = null;
  function startPinch() {
    if (activePointers.size < 2) return;
    const pts = [...activePointers.values()];
    const a = pts[0], b = pts[1];
    const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
    const p = toSvg(cx, cy);
    pinch = {
      dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      px: p.x, py: p.y, x: view.x, y: view.y, k: view.k
    };
    drag = null;
    svg.classList.add('dragging');
    markInteracting();
    hideTip();
    closeRadialMenu();
  }
  function finishPinch(keepPointer) {
    pinch = null;
    if (keepPointer && activePointers.size === 1) {
      const [id, p] = activePointers.entries().next().value;
      const ctm = svg.getScreenCTM();
      drag = { x: p.x, y: p.y, vx: view.x, vy: view.y, sx: ctm ? 1 / ctm.a : 1, sy: ctm ? 1 / ctm.d : 1, moved: true, id, target: null };
    } else {
      drag = null;
      svg.classList.remove('dragging');
      if (mapWrapEl) mapWrapEl.classList.remove('interacting');
    }
  }
  svg.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePointers.size === 1) {
      const ctm = svg.getScreenCTM();
      drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, sx: ctm ? 1 / ctm.a : 1, sy: ctm ? 1 / ctm.d : 1, moved: false, id: e.pointerId, target: e.target };
    } else if (activePointers.size === 2) {
      startPinch();
    } else {
      drag = null;
    }
  });
  window.addEventListener('pointermove', (e) => {
    if (activePointers.has(e.pointerId)) activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && activePointers.size >= 2) {
      const pts = [...activePointers.values()];
      const a = pts[0], b = pts[1];
      const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const nk = Math.max(0.9, Math.min(14, pinch.k * (dist / pinch.dist)));
      const factor = nk / pinch.k;
      const p = toSvg(cx, cy);
      view.k = nk;
      view.x = p.x - (pinch.px - pinch.x) * factor;
      view.y = p.y - (pinch.py - pinch.y) * factor;
      markInteracting();
      applyView(false);
      return;
    }
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) > 5) { drag.moved = true; svg.classList.add('dragging'); markInteracting(); hideTip(); closeRadialMenu(); }
    if (drag.moved) {
      view.x = drag.vx + dx * drag.sx;
      view.y = drag.vy + dy * drag.sy;
      applyView(false);
    }
  });
  function endPointer(e, cancelled) {
    if (!activePointers.has(e.pointerId)) return;
    activePointers.delete(e.pointerId);
    if (pinch) {
      if (activePointers.size >= 2) {
        startPinch();
        return;
      }
      finishPinch(activePointers.size === 1);
      return;
    }
    if (!drag || drag.id !== e.pointerId) return;
    const d = drag; drag = null; svg.classList.remove('dragging');
    if (mapWrapEl) mapWrapEl.classList.remove('interacting');
    if (d.moved || cancelled) return;
    let t = document.elementFromPoint(e.clientX, e.clientY);
    if (!(t && t.dataset && t.dataset.id && t.closest('#regLayer, #sanshaInset'))) t = d.target;
    if (t && t.dataset && t.dataset.id && t.closest('#regLayer, #sanshaInset')) selectRegion(t.dataset.id);
    else if (t && t.closest('#map')) selectRegion(null);
  }
  window.addEventListener('pointerup', (e) => endPointer(e, false));
  window.addEventListener('pointercancel', (e) => endPointer(e, true));
  $('#zIn').onclick = () => { const r = svg.getBoundingClientRect(); zoomAt(1.4, r.left + r.width / 2, r.top + r.height / 2); };
  $('#zOut').onclick = () => { const r = svg.getBoundingClientRect(); zoomAt(1 / 1.4, r.left + r.width / 2, r.top + r.height / 2); };
  $('#zReset').onclick = () => { view = { k: 1, x: 0, y: 0 }; applyView(true); };

  // 悬停提示
  let tipCache = { id: null, ver: -1, wrapLeft: 0, wrapTop: 0, wrapW: 0 };
  svg.addEventListener('mousemove', (e) => {
    if (drag && drag.moved) return;
    const t = e.target;
    if (!t.dataset || !t.dataset.id || !t.closest('#regLayer, #sanshaInset')) return hideTip();
    showTip(t.dataset.id, e);
  });
  svg.addEventListener('mouseleave', hideTip);
  function hideTip() { $('#tip').classList.add('hidden'); tipCache.id = null; }
  function showTip(id, e) {
    const tip = $('#tip');
    const ver = G ? (G._ver || 0) : -1;
    if (tipCache.id === id && tipCache.ver === ver && !tip.classList.contains('hidden')) {
      tip.style.left = Math.min(e.clientX - tipCache.wrapLeft + 14, tipCache.wrapW - 200) + 'px';
      tip.style.top = (e.clientY - tipCache.wrapTop + 14) + 'px';
      return;
    }
    const r = RMAP[id];
    const wrap = $('#mapWrap').getBoundingClientRect();
    tipCache = { id, ver, wrapLeft: wrap.left, wrapTop: wrap.top, wrapW: wrap.width };
    let h = `<b>${r.name}</b> <span class="hint">${r.prov}</span><br>`;
    if (!graph.idSet.has(id)) h += '<span class="hint">不参与本局（岛屿/未开放）</span>';
    else {
      h += `${E.TERRAIN_NAME[r.terrain]} · ${ownerLabel(id)}`;
      if (G.rules.story && E.isStoryScorched(G, id)) h += ' · 临时不可用';
      const lv = levelText(id); if (lv) h += ` · 防御等级 ${lv}`;
      if (G.rules.marketLink) {
        const roles = [];
        if (G.rules.resources && r.res) roles.push(E.RES_ICON[r.res] + E.RES_NAME[r.res] + '产地');
        if (E.effI(G, id) >= 3) roles.push('工业供给');
        if (r.traits.includes('commercial') || (G.fac[id] && G.fac[id].com)) roles.push('商业市场');
        if (r.port === 1) roles.push('枢纽港');
        else if (r.port === 2) roles.push('区域港');
        if (roles.length) h += `<br><span class="hint">${roles.join(' · ')}</span>`;
      }
      const owner = G.owner[id];
      const mine = owner && ctrl[owner] === 'human' && (!online.active || owner === online.you);
      if (mine) {
        const dp = E.defensePower(G, id, G.level[id]);
        let atk = 0, target = null;
        for (const n of G.g.nb[id]) {
          if (!G.owner[n] || G.owner[n] === owner) continue;
          if (!E.hasSuppliedNeighbor(G, n, owner)) continue;
          const ap = E.attackPower(G, owner, n);
          if (ap.total > atk) { atk = ap.total; target = n; }
        }
        h += `<div class="tip-stat"><span>防御分</span><b>${dp.total}</b></div>`;
        h += `<div class="tip-stat"><span>进攻分</span><b>${target ? atk : '—'}</b><small>${target ? '对 ' + RMAP[target].short : '无相邻敌城'}</small></div>`;
      }
    }
    tip.innerHTML = h; tip.classList.remove('hidden');
    tip.style.left = Math.min(e.clientX - wrap.left + 14, wrap.width - 200) + 'px';
    tip.style.top = (e.clientY - wrap.top + 14) + 'px';
  }

  // ------------------------------------------------------------------ 视角 / 信息可见性
  function viewer() {
    if (!G) return null;
    if (G.phase === 'over' || isEveMode(cfg.mode) || openInfo()) return null;
    if (G.rules.story) return cfg.aiOnly ? null : (cfg.playerSide || G.first);
    return 'red';
  }
  const humanTurn = () => G && (G.phase === 'pick' || G.phase === 'playing') && ctrl[G.current] === 'human' && (!online.active || G.current === online.you);
  function ownerLabel(id) { const o = G && G.owner[id]; return o ? onlineLabel(o) + (G.players[o].capital === id ? '首都' : '') : '中立'; }
  /** 返回用于显示的防御等级文本：自己=精确；敌方=侦察所得；未知返回 '?' */
  function levelInfo(id) {
    if (!G || !G.owner[id]) return null;
    const v = viewer();
    if (!v || G.owner[id] === v) return { n: G.level[id], known: true, stale: false };
    const k = E.knownLevel(G, v, id);
    return k.known ? { n: k.level, known: true, stale: k.stale } : { n: null, known: false };
  }
  function levelText(id) { const l = levelInfo(id); if (!l) return ''; return l.known ? l.n + (l.stale ? '（旧情报）' : '') : '未知'; }

  // ------------------------------------------------------------------ 渲染
  function render() {
    renderMap(); renderTop(); renderPlayers(); renderAllianceBoard(); renderEpochBoard(); renderDiplomacy(); renderTheaterPanel(); renderRegionPanel(); renderRadialMenu(); renderLog(); renderBanner(); syncAllianceModal(); syncSurrenderModal(); syncSurrenderButton();
    if (window.GameTutorial) window.GameTutorial.sync();
  }
  const RMAP = {}; for (const r of D.regions) RMAP[r.id] = r;
  const ZONE_COLORS = ['#f2c14e', '#4ea3ff', '#7bd389', '#ff8a5c', '#c792ea', '#4dd0e1', '#ff6b9d', '#a3e635', '#f59e0b', '#93c5fd', '#fb7185', '#34d399'];
  const ZONES_OF = {};
  for (const z of (D.zones || [])) for (const id of z.members) (ZONES_OF[id] || (ZONES_OF[id] = [])).push(z);
  function renderZones() {
    const layer = $('#zoneLayer');
    if (!layer) return;
    if (!showSpecial || !G || !graph || G.rules.story) { layer.innerHTML = ''; return; }
    let h = '';
    (G.g.data.zones || []).forEach((z, i) => {
      const ids = z.members.filter((id) => graph.idSet.has(id) && RMAP[id]);
      if (!ids.length) return;
      const color = ZONE_COLORS[i % ZONE_COLORS.length];
      const d = ids.map((id) => RMAP[id].d).join(' ');
      h += `<path class="zone-fill" d="${d}" fill="${color}" stroke="${color}"/>`;
    });
    layer.innerHTML = h;
  }
  const CODEX = D.regions;
  const codexState = { q: '', tier: 'all', trait: 'all', res: 'all', sort: 'tier' };
  function blocDisplayColor(p) {
    if (!G || !p) return p;
    const b = E.findBloc(G, p);
    if (b) return b.leader;
    const suz = E.vassalOf(G, p);
    if (suz) {
      const sb = E.findBloc(G, suz);
      return sb ? sb.leader : suz;
    }
    return p;
  }
  const THEATER_NUM = ['壹', '贰', '叁', '肆', '伍'];
  let REGION_ARCS = null;
  function ensureRegionArcs() {
    if (REGION_ARCS) return REGION_ARCS;
    const edgeOwner = new Map();
    const regRings = {};
    for (const r of D.regions) {
      const rings = [];
      for (const part of r.d.split('Z')) {
        const s = part.trim();
        if (!s) continue;
        const pts = s.replace(/^M/, '').split('L').map((pt) => pt.trim()).filter(Boolean);
        if (pts.length < 2) continue;
        rings.push(pts);
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i], b = pts[(i + 1) % pts.length];
          if (a === b) continue;
          const k = a < b ? a + '|' + b : b + '|' + a;
          const cur = edgeOwner.get(k);
          if (!cur) edgeOwner.set(k, [r.id]);
          else if (cur.length === 1 && cur[0] !== r.id) cur.push(r.id);
        }
      }
      regRings[r.id] = rings;
    }
    REGION_ARCS = {};
    for (const r of D.regions) {
      const arcs = [];
      for (const pts of regRings[r.id]) {
        let curNb, curPts = null;
        const flush = () => {
          if (curPts && curPts.length >= 2) arcs.push({ nb: curNb, d: 'M' + curPts.join('L') });
          curPts = null;
        };
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i], b = pts[(i + 1) % pts.length];
          if (a === b) continue;
          const k = a < b ? a + '|' + b : b + '|' + a;
          const own = edgeOwner.get(k);
          const nb = (own && own.length === 2) ? (own[0] === r.id ? own[1] : own[0]) : null;
          if (curPts && nb === curNb) curPts.push(b);
          else { flush(); curNb = nb; curPts = [a, b]; }
        }
        flush();
      }
      REGION_ARCS[r.id] = arcs;
    }
    return REGION_ARCS;
  }
  function perimeterPath(ids) {
    const arcsMap = ensureRegionArcs();
    const set = new Set(ids);
    let d = '';
    for (let i = 0; i < ids.length; i++) {
      const arcs = arcsMap[ids[i]];
      if (!arcs) continue;
      for (let j = 0; j < arcs.length; j++) {
        const a = arcs[j];
        if (!a.nb || !set.has(a.nb)) d += a.d;
      }
    }
    return d;
  }
  let lastTheaterKey = '', lastTheaterG = null;
  function renderTheaterOverlay() {
    const layer = $('#theaterLayer');
    if (!layer) return;
    if (!showTheaterView || !G || !graph || !G.rules.theaters) {
      if (lastTheaterKey !== '') { layer.innerHTML = ''; lastTheaterKey = ''; lastTheaterG = null; }
      return;
    }
    const v = viewer();
    const key = `${G._ver || 0}:${v || 'all'}:${G.round}`;
    if (G === lastTheaterG && key === lastTheaterKey) return;
    lastTheaterG = G;
    lastTheaterKey = key;
    const sides = v && G.order.includes(v) ? [v] : G.order.slice();
    let defs = '', groups = '', clipIdx = 0;
    for (const p of sides) {
      const list = E.playerTheaters(G, p);
      if (list.length) {
        const asgn = E.theaterAssignments(G, p);
        list.forEach((t) => {
          const ids = (asgn.members[t.id] || []).filter((id) => graph.idSet.has(id) && RMAP[id]);
          if (!ids.length) return;
          const unionD = ids.map((id) => RMAP[id].d).join(' ');
          const perimD = perimeterPath(ids);
          const cid = 'thc-' + (clipIdx++);
          defs += `<clipPath id="${cid}"><path d="${unionD}"/></clipPath>`;
          groups += `<g clip-path="url(#${cid})"><path class="th-zone" d="${unionD}"/><path class="th-edge-in" d="${perimD}"/><path class="th-edge-out" d="${perimD}"/></g>`;
        });
      }
      const paras = (G.theaterParalysis && G.theaterParalysis[p] || []).filter((r) => r && r.until >= G.round);
      const paraIds = [];
      for (const rec of paras) for (const cid of (rec.cities || [])) if (G.owner[cid] === p && RMAP[cid]) paraIds.push(cid);
      if (paraIds.length) {
        const unionD = paraIds.map((id) => RMAP[id].d).join(' ');
        const perimD = perimeterPath(paraIds);
        groups += `<path class="th-para-fill" d="${unionD}"/><path class="th-para-edge" d="${perimD}"/>`;
      }
    }
    layer.innerHTML = (defs ? `<defs>${defs}</defs>` : '') + groups;
  }
  function renderMap() {
    const v = viewer();
    for (const id in els) {
      const r = RMAP[id]; const el = els[id];
      let c = 'reg';
      if (!G) c += ' n-' + r.terrain;
      else if (!graph || !graph.idSet.has(id)) c += ' off';
      else if (G.rules.story && E.isStoryScorched(G, id)) c += ' off';
      else if (G.owner[id]) {
        const iso = !G.supplied[id] && (G.phase === 'playing' || G.phase === 'over');
        const colorKey = showBlocView ? blocDisplayColor(G.owner[id]) : G.owner[id];
        c += ' o-' + colorKey + (iso ? ' iso' : '');
        if (iso && E.isPersistentIsolation(G, id)) c += ' persistent-iso';
      }
      else c += ' n-' + r.terrain;
      if (G && G.rules.story && G.startOwned && G.startOwned[id] && E.storyKeyValue(G, id) > 0) c += ' story-key';
      const nextClass = c + (el.classList.contains('flash-capture') ? ' flash-capture' : '') + (el.classList.contains('flash-repel') ? ' flash-repel' : '');
      if (el._fullClass !== nextClass) { el._fullClass = nextClass; el.setAttribute('class', nextClass); }
      const m = marks[id];
      if (!m) continue;
      let capTxt = '', lvTxt = '';
      if (G && graph.idSet.has(id)) {
        const o = G.owner[id];
        if (o && G.players[o].capital === id) capTxt = '★';
        const li = levelInfo(id);
        if (li) { lvTxt = li.known ? (li.n > 0 ? '●'.repeat(li.n) : '') : ''; m.lv.classList.toggle('stale', !!li.stale); m.lv.dataset.big = li.known && li.n > 0 ? '1' : ''; }
        if (!li) m.lv.dataset.big = '';
        if (G.rules.city) { const f = G.fac[id]; const fx = (f.com ? '商' : '') + (f.tr ? '交' + 'I'.repeat(f.tr) : ''); if (fx) { lvTxt += (lvTxt ? ' ' : '') + fx; m.lv.dataset.big = '1'; } }
      } else m.lv.dataset.big = '';
      const mk = [];
      if (capTxt) mk.push('<tspan class="mk-cap">★</tspan>');
      if (G && G.rules.theaters && G.owner[id]) {
        const ths = E.playerTheaters(G, G.owner[id]);
        const tidx = ths.findIndex((t) => t.hq === id);
        if (tidx >= 0) {
          const hqTh = ths[tidx];
          const num = THEATER_NUM[tidx] || String(tidx + 1);
          const pi = E.THEATER_POSTURE[hqTh.posture]?.icon || '';
          mk.push(`<tspan class="mk-hq">${num}${pi}</tspan>`);
        }
      }
      if (r.provCap) mk.push('<tspan class="mk-prov">◎</tspan>');
      if (r.hub) mk.push('<tspan class="mk-hub">○</tspan>');
      if ((!G || G.rules.ports) && r.port) mk.push(`<tspan class="mk-port${r.port}">⚓\uFE0E</tspan>`);
      if (r.coast) mk.push('<tspan class="mk-coast">≈</tspan>');
      if (G && G.rules.resources && r.res) mk.push(`<tspan class="mk-res-${r.res}">${E.RES_ICON[r.res]}</tspan>`);
      if (G && G.rules.story && E.isStoryScorched(G, id)) mk.push('<tspan class="mk-scorch">💀</tspan>');
      if (G && E.resistanceAt(G, id)) mk.push('<tspan>游</tspan>');
      if ((ZONES_OF[id] || []).length) mk.push('<tspan class="mk-zone">※</tspan>');
      const html = mk.join('') + (mk.length ? ' ' : '') + r.short;
      if (m.nm._html !== html) { m.nm._html = html; m.nm.innerHTML = html; }
      const capFlag = capTxt ? '1' : '';
      if (m.nm.dataset.cap !== capFlag) m.nm.dataset.cap = capFlag;
      if (m.lv.textContent !== lvTxt) m.lv.textContent = lvTxt;
      const fill = G && G.owner[id] ? '#fff' : '#1a2430';
      if (m.nm._fill !== fill) { m.nm._fill = fill; m.nm.style.fill = fill; }
    }
    // 未知敌方等级显示 ？
    const card = $('#sanshaInset');
    if (card) {
      const sid = '460300';
      const active = !!(G && graph && graph.idSet.has(sid));
      card.classList.toggle('off', !active);
      card.classList.toggle('active', sel === sid);
      const o = G && G.owner[sid];
      const cap = !!(o && G.players[o].capital === sid);
      for (const pl of ALL_PLAYERS) card.classList.toggle('o-' + pl, o === pl);
      card.classList.toggle('capital', cap);
      const ownerEl = $('#sanshaOwner');
      if (ownerEl) { ownerEl.textContent = o ? onlineNick(o) + (cap ? ' ★' : '') : '中立'; ownerEl.className = 'sansha-owner' + (o ? ' ' + o : ''); }
    }
    renderZones();
    renderRail();
    renderHighlights();
    renderTheaterOverlay();
    updateLabelVisibility();
  }
  function buildRailCurves(g) {
    if (g._railCurves) return g._railCurves;
    // 按线路分组，国铁干线优先，避免共用区段重复绘制
    const byLine = new Map();
    for (const seg of (g.railSegments || [])) {
      if (!RMAP[seg.from] || !RMAP[seg.to]) continue;
      if (!byLine.has(seg.railwayId)) byLine.set(seg.railwayId, { category: seg.category, segs: [] });
      byLine.get(seg.railwayId).segs.push(seg);
    }
    const lines = [...byLine.values()].sort((a, b) => (a.category === 'national' ? 0 : 1) - (b.category === 'national' ? 0 : 1));
    const curves = [];
    const seenEdge = new Set();
    const fmt = (v) => v.toFixed(1);
    const ALPHA = 0.16;

    for (const line of lines) {
      // 拆成首尾相接的连续链
      const chains = [];
      let cur = [];
      for (const seg of line.segs) {
        if (cur.length && cur[cur.length - 1].to !== seg.from) { chains.push(cur); cur = []; }
        cur.push(seg);
      }
      if (cur.length) chains.push(cur);

      for (const chain of chains) {
        const pts = [RMAP[chain[0].from], ...chain.map((s) => RMAP[s.to])].map((r) => [r.lx, r.ly]);
        const m = chain.length;
        // 计算每个内部顶点的单位平滑切线，急转弯自动收敛，避免鼓包或过冲
        const tang = new Array(pts.length).fill(null);
        const damp = new Array(pts.length).fill(1);
        for (let i = 1; i < pts.length - 1; i++) {
          const dx1 = pts[i][0] - pts[i - 1][0], dy1 = pts[i][1] - pts[i - 1][1];
          const dx2 = pts[i + 1][0] - pts[i][0], dy2 = pts[i + 1][1] - pts[i][1];
          const d1 = Math.hypot(dx1, dy1), d2 = Math.hypot(dx2, dy2);
          if (d1 < 1e-4 || d2 < 1e-4) continue;
          const u1x = dx1 / d1, u1y = dy1 / d1, u2x = dx2 / d2, u2y = dy2 / d2;
          const dot = u1x * u2x + u1y * u2y;
          const sx = u1x + u2x, sy = u1y + u2y;
          const sl = Math.hypot(sx, sy);
          if (sl > 0.35 && dot > -0.25) {
            tang[i] = [sx / sl, sy / sl];
            damp[i] = Math.max(0.25, (dot + 0.35) / 1.35);
          }
        }
        const built = [];
        for (let k = 0; k < m; k++) {
          const seg = chain[k];
          const ek = seg.from < seg.to ? seg.from + '-' + seg.to : seg.to + '-' + seg.from;
          if (seenEdge.has(ek)) { built.push(null); continue; }
          seenEdge.add(ek);
          const [x0, y0] = pts[k], [x1, y1] = pts[k + 1];
          const L = Math.hypot(x1 - x0, y1 - y0);
          let c1x, c1y, c2x, c2y;
          if (tang[k]) { const a = ALPHA * damp[k]; c1x = x0 + tang[k][0] * L * a; c1y = y0 + tang[k][1] * L * a; }
          if (tang[k + 1]) { const a = ALPHA * damp[k + 1]; c2x = x1 - tang[k + 1][0] * L * a; c2y = y1 - tang[k + 1][1] * L * a; }
          if (c1x === undefined && c2x !== undefined) { c1x = x0 + (c2x - x0) * 0.32; c1y = y0 + (c2y - y0) * 0.32; }
          if (c2x === undefined && c1x !== undefined) { c2x = x1 + (c1x - x1) * 0.32; c2y = y1 + (c1y - y1) * 0.32; }
          if (c1x === undefined) { c1x = x0 + (x1 - x0) / 3; c1y = y0 + (y1 - y0) / 3; c2x = x0 + (x1 - x0) * 2 / 3; c2y = y0 + (y1 - y0) * 2 / 3; }
          built.push({
            seg,
            start: `M${fmt(x0)} ${fmt(y0)}`,
            cmd: `C${fmt(c1x)} ${fmt(c1y)} ${fmt(c2x)} ${fmt(c2y)} ${fmt(x1)} ${fmt(y1)}`,
          });
        }
        curves.push(built);
      }
    }
    g._railCurves = curves;
    return curves;
  }
  function renderRail() {
    const layer = $('#railLayer'); layer.textContent = '';
    if (!G || !graph || !G.rules.rail) return;
    const curves = buildRailCurves(graph);
    const addPath = (d, cls) => {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d);
      p.setAttribute('class', cls);
      layer.appendChild(p);
    };
    const emitRun = (run) => {
      if (!run || !run.d) return;
      if (run.down) {
        addPath(run.d, `rail-down-bg ${run.cat}`);
        addPath(run.d, `rail-down-fg ${run.cat}`);
      } else {
        if (run.own) addPath(run.d, `rail-glow ${run.cat}${run.own}`);
        addPath(run.d, `rail-base ${run.cat}${run.own}`);
        addPath(run.d, `rail-dash ${run.cat}${run.own}`);
      }
    };
    for (const chain of curves) {
      let run = null;
      for (const item of chain) {
        if (!item) { emitRun(run); run = null; continue; }
        const seg = item.seg;
        const oa = G.owner[seg.from], ob = G.owner[seg.to];
        const own = oa && oa === ob ? ' rail-' + oa : '';
        const down = E.railDamaged(G, seg.from, seg.to);
        const key = `${seg.category}|${own}|${down ? 1 : 0}`;
        if (run && run.key === key) {
          run.d += ' ' + item.cmd;
        } else {
          emitRun(run);
          run = { key, cat: seg.category, own, down, d: item.start + ' ' + item.cmd };
        }
      }
      emitRun(run);
    }
    for (const seg of Object.values(G.customRails || {})) {
      const a = RMAP[seg.from], b = RMAP[seg.to];
      if (!a || !b) continue;
      const d = `M ${a.lx} ${a.ly} L ${b.lx} ${b.ly}`;
      const oa = G.owner[seg.from], ob = G.owner[seg.to];
      const own = oa && oa === ob ? ' rail-' + oa : '';
      const down = E.railDamaged(G, seg.from, seg.to);
      emitRun({ d, cat: 'custom', own, down });
    }
  }
  function renderHighlights() {
    const hl = $('#hlLayer'); hl.textContent = '';
    if (!G) return;
    const add = (id, cls) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', RMAP[id].d); p.setAttribute('class', 'hl ' + cls); hl.appendChild(p); };
    if (humanTurn() && G.phase === 'playing' && G.mustChoose !== G.current) {
      const p = G.current;
      // 战线高亮：显示当前可扩张中立目标与可进攻敌方目标
      if (showTargets) {
        for (const id of E.legalTargets(G, p, 'expand')) add(id, 'exp');
        for (const id of E.legalTargets(G, p, 'attack')) {
          const pv = E.preview(G, p, id, openInfo());
          add(id, pv.win ? 'atk-win' : 'atk');
        }
      }
      // 选中地区的邻接
      if (sel) {
        for (const n of graph.nb[sel]) add(n, 'nbr');
      }
    }
    if (humanTurn() && G.phase === 'playing' && G.mustChoose === G.current) for (const id of E.ownedIds(G, G.current)) add(id, 'cap');
    if (G.phase === 'pick' && G.rules.capitalPool && G.g.data.capitalPool) for (const c of G.g.data.capitalPool) if (!G.owner[c.id]) add(c.id, 'cap');
    if (sel && graph.idSet.has(sel)) add(sel, 'sel');
    // 海运渡口与真实海上航线轨迹（外海航路点平滑连线，不画夸张半圆、不穿陆地）
    const sl = $('#seaLayer'); sl.textContent = '';
    const smoothSeaPath = (pts, alpha = 0.24) => {
      const f = (v) => v.toFixed(1);
      if (pts.length < 2) return '';
      if (pts.length === 2) return `M${f(pts[0][0])} ${f(pts[0][1])} L${f(pts[1][0])} ${f(pts[1][1])}`;
      const tang = new Array(pts.length).fill(null);
      for (let i = 1; i < pts.length - 1; i++) {
        const dx1 = pts[i][0] - pts[i - 1][0], dy1 = pts[i][1] - pts[i - 1][1];
        const dx2 = pts[i + 1][0] - pts[i][0], dy2 = pts[i + 1][1] - pts[i][1];
        const d1 = Math.hypot(dx1, dy1), d2 = Math.hypot(dx2, dy2);
        if (d1 < 1e-4 || d2 < 1e-4) continue;
        const sx = dx1 / d1 + dx2 / d2, sy = dy1 / d1 + dy2 / d2;
        const slen = Math.hypot(sx, sy);
        if (slen > 0.25) tang[i] = [sx / slen, sy / slen];
      }
      let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
      for (let k = 0; k < pts.length - 1; k++) {
        const [x0, y0] = pts[k], [x1, y1] = pts[k + 1];
        const L = Math.hypot(x1 - x0, y1 - y0);
        let c1x, c1y, c2x, c2y;
        if (tang[k]) { c1x = x0 + tang[k][0] * L * alpha; c1y = y0 + tang[k][1] * L * alpha; }
        if (tang[k + 1]) { c2x = x1 - tang[k + 1][0] * L * alpha; c2y = y1 - tang[k + 1][1] * L * alpha; }
        if (c1x === undefined && c2x !== undefined) { c1x = x0 + (c2x - x0) * 0.35; c1y = y0 + (c2y - y0) * 0.35; }
        if (c2x === undefined && c1x !== undefined) { c2x = x1 + (c1x - x1) * 0.35; c2y = y1 + (c1y - y1) * 0.35; }
        if (c1x === undefined) { c1x = x0 + (x1 - x0) / 3; c1y = y0 + (y1 - y0) / 3; c2x = x0 + (x1 - x0) * 2 / 3; c2y = y0 + (y1 - y0) * 2 / 3; }
        d += ` C${f(c1x)} ${f(c1y)} ${f(c2x)} ${f(c2y)} ${f(x1)} ${f(y1)}`;
      }
      return d;
    };
    // 现实海上航线外海航路点（按 [起点简称, 终点简称, 途经外海点数组] 定义，方向自动匹配）
    const SEA_ROUTES = [
      ['大连', '天津', [[828, 344], [798, 346]]],
      ['大连', '烟台', [[832, 349]]],
      ['大连', '威海', [[845, 348]]],
      ['大连', '连云港', [[866, 344], [875, 379], [852, 419]]],
      ['青岛', '连云港', [[829, 421]]],
      ['青岛', '上海', [[846, 420], [870, 466], [879, 502]]],
      ['上海', '宁波', [[876, 534]]],
      ['上海', '舟山', [[875, 528]]],
      ['宁波', '舟山', [[875, 545]]],
      ['湛江', '海口', [[666, 784]]],
      ['北海', '海口', [[644, 784]]],
      ['深圳', '珠海', [[731, 742]]],
      ['福州', '基隆', [[862, 646]]],
      ['泉州', '台中', [[845, 671]]],
      ['高雄', '澎湖', [[865, 701]]],
      ['厦门', '澎湖', [[836, 687]]],
      ['大连', '基隆', [[868, 344], [886, 384], [902, 466], [906, 540], [898, 608]]],
      ['上海', '大连', [[884, 514], [874, 466], [860, 418], [875, 378], [860, 344]]],
      ['上海', '基隆', [[888, 554], [886, 606], [886, 642]]],
      ['上海', '广州', [[888, 554], [876, 606], [852, 654], [830, 694], [794, 730], [744, 750]]],
      ['基隆', '厦门', [[862, 646], [840, 678]]],
      ['厦门', '汕头', [[820, 704], [796, 722]]],
      ['汕头', '广州', [[786, 738], [744, 750]]],
      ['广州', '海口', [[744, 750], [708, 776], [676, 788]]],
      ['葫芦岛', '天津', [[808, 336], [792, 344]]],
      ['天津', '青岛', [[808, 344], [848, 346], [875, 378], [855, 418]]],
      ['基隆', '澎湖', [[872, 668], [860, 686]]],
    ];
    const seaRouteMap = new Map();
    for (const [s1, s2, wps] of SEA_ROUTES) {
      seaRouteMap.set(s1 + '|' + s2, wps);
      seaRouteMap.set(s2 + '|' + s1, wps.slice().reverse());
    }
    const drawnSea = new Set();
    for (const [a, b] of graph.seaPairs) {
      if (RMAP[a].kind === 'sansha' || RMAP[b].kind === 'sansha') continue;
      drawnSea.add(a < b ? a + '|' + b : b + '|' + a);
      const ra = RMAP[a], rb = RMAP[b];
      const wps = seaRouteMap.get(ra.short + '|' + rb.short);
      const pts = wps ? [[ra.lx, ra.ly], ...wps, [rb.lx, rb.ly]] : [[ra.lx, ra.ly], [rb.lx, rb.ly]];
      const pEl = document.createElementNS(NS, 'path');
      pEl.setAttribute('d', smoothSeaPath(pts));
      pEl.setAttribute('class', 'sea-arc');
      sl.appendChild(pEl);
    }
    // 剧情剧本专属补给线（例如 1937/7 的 大连—基隆）
    if (G && G.rules && G.rules.story && G.storySupplyExtra) {
      for (const a of Object.keys(G.storySupplyExtra)) {
        const ra = RMAP[a]; if (!ra) continue;
        for (const b of G.storySupplyExtra[a]) {
          const rb = RMAP[b]; if (!rb) continue;
          const k = a < b ? a + '|' + b : b + '|' + a;
          if (drawnSea.has(k)) continue;
          drawnSea.add(k);
          const wps = seaRouteMap.get(ra.short + '|' + rb.short);
          const pts = wps ? [[ra.lx, ra.ly], ...wps, [rb.lx, rb.ly]] : [[ra.lx, ra.ly], [rb.lx, rb.ly]];
          const pEl = document.createElementNS(NS, 'path');
          pEl.setAttribute('d', smoothSeaPath(pts));
          pEl.setAttribute('class', 'sea-arc');
          sl.appendChild(pEl);
        }
      }
    }
    // V2.9/V3.0 枢纽港沿海主航道（沿中国真实外海主航道顺序串接，不穿陆地、不画大圆弧）
    const COASTAL_LANE = [
      [798, 346], // 渤海湾
      [834, 345], // 渤海海峡
      [875, 378], // 成山头外海
      [855, 418], // 黄海北
      [874, 466], // 黄海南
      [884, 514], // 长江口外
      [888, 554], // 舟山外海
      [876, 606], // 东海
      [852, 654], // 台湾海峡北
      [830, 694], // 台湾海峡南
      [794, 730], // 粤东外海
      [744, 750], // 珠江口外
    ];
    const nearestLaneIdx = (x, y) => {
      let bi = 0, bd = 1e9;
      COASTAL_LANE.forEach((pt, i) => { const d = Math.hypot(pt[0] - x, pt[1] - y); if (d < bd) { bd = d; bi = i; } });
      return bi;
    };
    if (G.rules.marketLink && G.rules.ports) {
      for (const p of G.order) {
        const hubs = graph.ids.filter((id) => G.owner[id] === p && G.supplied[id] && RMAP[id].port === 1).sort((a, b) => RMAP[a].ly - RMAP[b].ly);
        for (let i = 0; i < hubs.length - 1; i++) {
          const a = RMAP[hubs[i]], b = RMAP[hubs[i + 1]];
          const ia = nearestLaneIdx(a.lx, a.ly), ib = nearestLaneIdx(b.lx, b.ly);
          const mid = [];
          const step = ia <= ib ? 1 : -1;
          for (let idx = ia; idx !== ib + step; idx += step) mid.push(COASTAL_LANE[idx]);
          const pts = [[a.lx, a.ly], ...mid, [b.lx, b.ly]];
          const arc = document.createElementNS(NS, 'path');
          arc.setAttribute('d', smoothSeaPath(pts, 0.25));
          arc.setAttribute('class', `sea-hub ${p}`);
          sl.appendChild(arc);
        }
      }
    }
  }

  function hasAnyAi() { return !!(G && !online.active && Object.values(ctrl).includes('ai')); }
  function aiDelay(kind) {
    if (aiSpeed === 'max') return kind === 'pick' ? 16 : 0;
    if (aiSpeed === '3x') return kind === 'pick' ? 180 : kind === 'end' ? 180 : 140;
    return kind === 'pick' ? 700 : kind === 'end' ? 650 : 520;
  }
  function syncAiControls() {
    const show = hasAnyAi() && G.phase !== 'over';
    const bs = $('#btnAiSpeed'), bp = $('#btnAiPause');
    if (bs) {
      bs.classList.toggle('hidden', !show);
      bs.textContent = AI_SPEED_LABEL[aiSpeed] || 'AI 1×';
      bs.classList.toggle('on', aiSpeed !== '1x');
    }
    if (bp) {
      bp.classList.toggle('hidden', !show);
      bp.textContent = aiPaused ? '▶ 继续' : '⏸ 暂停';
      bp.classList.toggle('paused', aiPaused);
    }
  }
  function renderTop() {
    syncAiControls();
    if (!G) { $('#roundBox').innerHTML = '<span class="hint">未开局</span>'; $('#turnBox').textContent = '点击「新对局」或「联机」开始'; return; }
    const btnSp = $('#btnSpecial'); if (btnSp) btnSp.classList.toggle('hidden', !!G.rules.story);
    $('#roundBox').innerHTML = G.phase === 'pick' ? '<b>选择首都</b>' : G.rules.story ? `剧情 · 回合 <b>${G.round}</b>${G.rules.storyRoundLimit ? ` / ${G.rules.storyRoundLimit}` : ''}` : `${G.rules.frenzy ? '狂热 · ' : ''}回合 <b>${Math.min(G.round, G.rules.rounds)}</b> / ${G.rules.rounds}`;
    const tb = $('#turnBox');
    if (G.phase === 'over') { tb.className = 'turnbox'; tb.textContent = '对局结束'; return; }
    tb.className = 'turnbox ' + G.current;
    const role = G.current === G.first ? '先手' : (G.order.length > 2 ? (G.current === G.last ? '末位' : `第${G.order.indexOf(G.current) + 1}位`) : '后手');
    const who = G.rules.story && online.active && ctrl[G.current] === 'human'
      ? `${onlineNick(G.current)}（${onlineFactionName(G.current)}）`
      : onlineNick(G.current);
    tb.textContent = `${who}${`（${role}）`}${ctrl[G.current] === 'ai' ? ' · AI' : ''}`;
  }
  function pips(n, total, bonusFrom) {
    let h = '<span class="pips">';
    for (let i = 0; i < total; i++) h += `<i class="pip ${i < n ? 'on' : ''} ${i >= bonusFrom ? 'bonus' : ''}"></i>`;
    return h + '</span>';
  }
  function renderPlayers() {
    const box = $('#players'); if (!G) { box.innerHTML = ''; return; }
    const collapse = G.order.length >= 4;
    const keep = new Set([G.current]);
    const hv = viewer();
    if (hv && G.order.includes(hv)) keep.add(hv);
    const primary = collapse ? G.order.filter((p) => keep.has(p)) : G.order;
    const rest = collapse ? G.order.filter((p) => !keep.has(p)) : [];
    const buildCard = (p) => {
      const pl = G.players[p], sc = E.scoreParts(G, p);
      const cap = pl.capital ? RMAP[pl.capital].short : '—';
      const active = G.phase !== 'over' && G.current === p;
      const apTotal = Math.max(G.rules.ap, pl.ap);
      const role = G.first === p ? '先手' : (G.order.length > 2 ? (G.last === p ? '末位' : `第${G.order.indexOf(p) + 1}位`) : '后手');
      const goal = G.campaign?.goals[p];
      const notes = [];
      if (goal) {
        const target = RMAP[goal.id].short + (goal.second ? '、' + RMAP[goal.second].short : '') + (goal.count ? '并控制至少' + goal.count + '城' : '');
        notes.push('第' + goal.round + '回合末控制' + target + ' · ' + ((G.goalResults[p] || '世祚恢复8、整军+1，均受上限限制') + (G.goalResults[p] === '未达成' ? '' : ' · ' + E.rewardText(G,p))));
      }
      if (G.round <= G.campaign?.offensive[p]) notes.push('攻势 +1 至第' + G.campaign.offensive[p] + '回合');
      if (G.round <= G.campaign?.austerity[p]) notes.push('财政紧缩至第' + G.campaign.austerity[p] + '回合，收入65%，上限12金');
      if (G.foreign?.events['due|'+p]) notes.push('待入库军费 ' + G.foreign.events['due|'+p] + ' 金');
      if (G.foreign?.events['switch|'+p]) notes.push('绥远已脱离原阵营');
      else if (G.campaign?.exitAfter[p]) notes.push('第' + G.campaign.exitAfter[p] + '回合起可主动退盟');
      const ci = G.rules.city && G.phase !== 'pick' ? E.cityIncome(G, p) : null;
      const ml = G.rules.marketLink && G.phase !== 'pick' ? E.marketLinkInfo(G, p) : null;
      const ri = G.rules.resources && G.phase !== 'pick' ? E.resourceInfo(G, p) : null;
      const re = ri ? E.resourceEffects(G, p) : null;
      const resHtml = ri ? `<div class="row res-row">${[
        ['energy', `产销配对上限 +${re.energyPairBonus}，工业化 −${re.energyIndustryDiscount} 金`],
        ['steel', `带工事/要塞城市防守 +${re.steelDefense}，工事/要塞/抢修 −${re.steelBuildDiscount} 金`],
        ['grain', `扩张涨价步长 ${re.grainExpandScale}${re.grainShield ? '，断补给首回合免孤立惩罚' : ''}`],
        ['rare', re.rare ? `破雾 ${re.rareRevealRange} 跳，破甲 ${re.rarePiercePower} 点${!G.rules.story && re.rareScoreBonus ? '，每回合 +1 战略分' : ''}（${re.rarePierceReady ? '破甲就绪' : '本回合已用'}）` : `1 座破雾 1 跳+破甲 1 点（钢铁/地形）；2 座破甲 2 点（可破屏障/工事）；3 座+扩为 2 跳破雾${G.rules.story ? '' : '且每回合 +1 战略分'}`],
      ].map(([k, desc]) => {
        const cnt = ri[k];
        const names = ri.active[k].map((id) => RMAP[id].short).join('、');
        const tip = cnt ? `已点亮（${names}）：${desc}` : `未点亮（需占领${E.RES_NAME[k]}产地并通过铁水通道连回首都）：${desc}`;
        return `<span class="res-pill ${k}${cnt ? ' on' : ''}" title="${tip}">${E.RES_ICON[k]} ${E.RES_NAME[k]}${cnt ? '×' + cnt : ''}</span>`;
      }).join('')}</div>` : '';
      const factionTag = online.active && ctrl[p] === 'human' ? `${onlineFactionName(p)} · ` : '';
      const keyCnt = G.rules.story ? graph.ids.filter((id) => G.owner[id] === p && E.storyKeyValue(G, id) > 0).length : 0;
      return `<div class="pcard ${p} ${active ? 'active' : ''}" data-ptoggle="${p}" title="点击切换为缩略"><i class="dot"></i>
        <div class="hd"><b>${onlineLabel(p)}</b><span class="tag">${factionTag}${role}${ctrl[p] === 'ai' ? ' · AI' : ''}</span><span class="big" title="${G.rules.story ? '世祚' : '总分 = 领土 + 区域 + 战略'}">${G.rules.story ? (G.epoch ? (G.epoch[p] ?? 0) : 0) : sc.total}</span></div>
        ${G.rules.story
          ? `<div class="row"><span>领土 <b>${sc.s1}</b></span><span>重镇 <b>${keyCnt}</b></span><span>首都 <b>${cap}</b></span></div>
        <div class="row"><span>金币 <b>${pl.gold}</b>/${G.rules.goldCap}</span>${pl.prep ? `<span style="color:var(--gold)" title="整军备战：攻城时攻击 +${pl.prep}，攻克后消耗">战备 <b>+${pl.prep}/${G.rules.prepareMax ?? 3}</b></span>` : ''}</div>`
          : `<div class="row"><span>领土 <b>${sc.s1}</b></span><span>区域分 <b>${sc.s2}</b></span><span>战略分 <b>${sc.s3}</b></span></div>
        <div class="row"><span>金币 <b>${pl.gold}</b>/${G.rules.goldCap}</span><span>首都 <b>${cap}</b></span><span>省域 <b>${E.provinceControl(G, p).length}</b></span>${pl.prep ? `<span style="color:var(--gold)" title="整军备战：攻城时攻击 +${pl.prep}，攻克后消耗">战备 <b>+${pl.prep}/${G.rules.prepareMax ?? 3}</b></span>` : ''}</div>`}
        ${active && G.phase === 'playing' ? `<div class="row"><span>行动力 ${pips(pl.ap, apTotal, G.rules.ap)}</span></div>` : ''}
        ${notes.map(n => `<div class="row"><span>${n}</span></div>`).join('')}
        ${ci ? `<div class="row"><span>每回合收入 <b>+${ci.income}</b>${ci.adjustment ? `（战局调整 ${ci.adjustment > 0 ? "+" : ""}${ci.adjustment}）` : ""}（城市产出 ${ci.output}/${G.rules.cityOutputCap}${ci.marketGold ? ` + 产销 ${ci.marketGold}` : ''}）</span>${G.rules.story ? '' : `<span>战略区域 <b>${(pl.zones || []).length}</b></span>`}</div>` : ''}
        ${ml ? `<div class="row"><span>产销配对 <b>${ml.pairs}/${ml.pairCap || G.rules.marketPairCap}</b>（工 ${ml.indTotal} × 商 ${ml.mktTotal}${ml.seaUsed ? ' · 铁水联运' : ''}）</span>${!G.rules.story && ml.score ? `<span>产销 <b>+${ml.score}分</b></span>` : ''}${ml.mobilizedReady ? `<span style="color:var(--ok)">动员可用（-1 AP）</span>` : ''}</div>` : ''}
        ${resHtml}</div>`;
    };
    const isCardOpen = (p) => (p in playerCardOpen ? playerCardOpen[p] : keep.has(p));
    const renderOne = (p) => {
      if (isCardOpen(p)) return buildCard(p);
      const pl = G.players[p], sc = E.scoreParts(G, p);
      const active = G.phase !== 'over' && G.current === p;
      const scoreVal = G.rules.story ? (G.epoch ? (G.epoch[p] ?? 0) : 0) : sc.total;
      return `<div class="pcard-mini ${p}${active ? ' active' : ''}" data-ptoggle="${p}" title="点击展开详情"><i class="dot"></i><b>${onlineLabel(p)}</b><span class="pm-sub">${sc.s1}城 · ${pl.gold}金</span><span class="pm-sc">${scoreVal}</span></div>`;
    };
    let h = primary.map(renderOne).join('');
    if (rest.length) {
      h += `<button type="button" id="btnPlayersToggle" class="players-toggle">${showAllPlayers ? `收起其余 ${rest.length} 方 ▲` : `展开其余 ${rest.length} 方 ▼`}</button>`;
      if (showAllPlayers) {
        h += `<div class="players-more">` + rest.map(renderOne).join('') + `</div>`;
      }
    }
    box.innerHTML = h;
    box.querySelectorAll('[data-ptoggle]').forEach((el) => {
      el.onclick = () => {
        const p = el.dataset.ptoggle;
        playerCardOpen[p] = !isCardOpen(p);
        renderPlayers();
      };
    });
    const bt = $('#btnPlayersToggle');
    if (bt) bt.onclick = () => { showAllPlayers = !showAllPlayers; renderPlayers(); };
    const L = G.lead;
    $('#leadMeter').innerHTML = G.politics
      ? '共赢集团消灭独立对手即可同胜。战时联盟战后解散。' + (G.rules.storyRoundLimit ? '限时按综合得分结算。' : '')
      : G.rules.story
      ? (G.rules.storyVariant === 'a'
        ? '胜利条件：让其他势力世祚归零；多方最后存活者胜。易手即扣：失地/收复一次性结算，首都 −25，重镇每回合最多 −2。'
        : `胜利条件：让其他势力世祚归零；多方最后存活者胜。首都陷落 −${G.rules.storyCapitalLoss ?? 35} 世祚，失地与重镇每回合结算。`)
      : `胜利条件：占领 ≥60% 地区，或领先 ${G.rules.leadDiff} 分并保持 ${G.rules.leadRounds} 个完整回合${L.who ? ` ｜ <b style="color:var(--gold)">${onlineLabel(L.who)}已领先 ${L.count}/${G.rules.leadRounds}</b>` : ''}`;
  }

  function allyTierInfo(a, b) {
    if (!G || !G.foreign) return { name: '联军', cls: 'joint', tip: '联军：允许借道补给与联合出兵' };
    const m = Math.min(E.opinion(G, a, b), E.opinion(G, b, a));
    const vg = E.victoryGroup && E.victoryGroup(G, a);
    if (vg && vg.members.includes(b)) {
      return { name: '联军', cls: 'joint', tip: `共赢联军（双方最低好感 ${m}）：同集团免远征过路费、借道上限 12 城、补给互通、共享围攻与包围` };
    }
    if (E.joint(G, a, b)) return { name: '联军', cls: 'joint', tip: `联军（双方最低好感 ${m} ≥ 41）：可借道联合出兵（共享围攻），穿过 1~2 盟城免费，3~5 城 +4 金` };
    if (E.passage(G, a, b)) return { name: '通援', cls: 'pass', tip: `通援（双方最低好感 ${m}，16~40）：允许借道补给，暂不可联合出兵` };
    return { name: '虚盟', cls: 'weak', tip: `虚盟（双方最低好感 ${m} ≤ 15）：仅互不侵犯，不共享补给与出兵` };
  }
  function vassalTierInfo(v, z) {
    const b = E.bond(G, v) || '直属';
    const pct = Math.round((E.taxRate ? E.taxRate(G, v) : (G.rules.vassalTaxRate ?? 0.2)) * 100);
    const cap = G.rules.vassalTaxCap ?? 4;
    const cost = G.rules.vassalIndependenceCost ?? 10;
    const hint = E.independenceHint ? E.independenceHint(G, v) : '领土达到宗主60%或宗主世祚低于40时可独立';
    const opTxt = G.foreign ? `，对宗主好感 ${E.opinion(G, v, z) > 0 ? '+' : ''}${E.opinion(G, v, z)}` : '';
    const cls = b === '自治' ? 'v-auto' : b === '松散' ? 'v-loose' : 'v-direct';
    const perk = b === '直属'
      ? `可借道宗主补给，全城防御 +${G.rules.vassalDefenseBonus ?? 1}，受攻时宗主获 2 回合反击 +2 攻`
      : b === '松散'
        ? `全城防御 +${G.rules.vassalDefenseBonus ?? 1}，受攻时宗主获 ${G.rules.vassalProtectRounds ?? 5} 回合反击 +${G.rules.vassalProtectBonus ?? 1} 攻`
        : `无防御加成，受攻时宗主获 3 回合反击 +${G.rules.vassalProtectBonus ?? 1} 攻`;
    const tip = `${b}附庸（宗主 ${onlineLabel(z)}${opTxt}）：每回合上贡 ${pct}%（上限 ${cap} 金）；${perk}；${hint}（独立费 ${cost} 金）`;
    return { name: `${b}附庸`, cls, tip };
  }
  function renderAllianceBoard() {
    const box = $('#allianceBoard');
    if (!box) return;
    const totalPlayers = G && G.players ? Object.keys(G.players).length : 0;
    if (!G || G.phase === 'pick' || totalPlayers < 3) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    const blocs = G.blocs || [];
    const offer = G.allianceOffer;
    const diploOffer = G.diploOffer;
    let h = '<h5>外交</h5><h5 class="ally-hd-bloc">🛡 联盟</h5>';
    if (!blocs.length) h += '<div class="hint">暂无联盟</div>';
    for (const b of blocs) {
      const call = b.call;
      let callText = '';
      if (call) {
        if (G.round < call.fromRound) callText = `召集令下一回合：${RMAP[call.target].short}`;
        else if (G.round <= call.throughRound) callText = `召集令：${RMAP[call.target].short}${call.mode === 'attack' ? '（强攻 +1）' : '（协饷 −2 金）'}`;
      }
      const bcap = E.blocCap(G);
      const pg = G.politics?.groups?.find((g) => b.members.includes(g.leader) && !G.politics.ended?.[g.leader]);
      let btxt, bCls = '', bTip = '自由联盟：可随时付违约金退出，最终仍由单方获胜';
      if (b.locked) {
        if (pg?.victoryMode === 'shared') {
          btxt = `${b.members.length}方·共赢`;
          bCls = ' bloc-mode shared';
          bTip = '共赢集团（锁定）：开局成员不可退盟、共享最终胜利；免远征过路费、同集团借道上限 12 城、补给互通，队友阵亡由最强存活队友接管领土';
        } else if (pg?.victoryMode === 'transition') {
          btxt = `${b.members.length}方·重组`;
          bCls = ' bloc-mode trans';
          bTip = `战时同盟（锁定）：外敌覆灭后自动解散并转入战后重组阶段${pg.postwarTruce ? `（停战 ${pg.postwarTruce} 回合）` : ''}`;
        } else {
          btxt = `${b.members.length}方·战时`;
          bCls = ' bloc-mode dissolve';
          bTip = `战时同盟（锁定）：外敌覆灭后自动解散、各自争霸${pg?.postwarTruce ? `（停战 ${pg.postwarTruce} 回合）` : ''}`;
        }
      } else {
        btxt = b.members.length > bcap ? `${b.members.length}方（上限${bcap}）` : `${b.members.length}/${bcap}`;
      }
      h += `<div class="ally-group bloc">`;
      h += `<div class="ally-row"><span class="pact-tag bloc">盟主</span><i class="ally-dot ${b.leader}"></i><span>${onlineLabel(b.leader)}</span><span class="ally-status${bCls}" title="${escapeHtml(bTip)}">${btxt}</span></div>`;
      if (callText) h += `<div class="ally-row ally-call"><span></span><span class="ally-status">${callText}</span></div>`;
      for (const m of b.members) {
        if (m === b.leader) continue;
        const ref = G.current && b.members.includes(G.current) && G.current !== m ? G.current : b.leader;
        const t = G.foreign ? allyTierInfo(ref, m) : null;
        h += `<div class="ally-row"><span class="ally-sub">·</span><i class="ally-dot ${m}"></i><span>${onlineLabel(m)}</span>${t ? `<span class="ally-status ally-tier ${t.cls}" title="${escapeHtml(t.tip)}">${t.name}</span>` : '<span class="ally-status">成员</span>'}</div>`;
      }
      h += `</div>`;
    }
    const vassals = G.vassalOf || {};
    const suzerains = G.order.filter((z) => Object.values(vassals).includes(z));
    if (suzerains.length) {
      h += '<h5 class="ally-hd-vassal">👑 宗藩</h5>';
      for (const z of suzerains) {
        const list = G.order.filter((v) => vassals[v] === z);
        h += `<div class="ally-group vassal">`;
        const vcap = E.vassalCap(G);
        const vtxt = list.length > vcap ? `附庸 ${list.length}方` : `附庸 ${list.length}/${vcap}`;
        h += `<div class="ally-row"><span class="pact-tag vassal">宗主</span><i class="ally-dot ${z}"></i><span>${onlineLabel(z)}</span><span class="ally-status">${vtxt}</span></div>`;
        for (const v of list) {
          const vt = vassalTierInfo(v, z);
          h += `<div class="ally-row"><span class="ally-sub">↳</span><i class="ally-dot ${v}"></i><span>${onlineLabel(v)}</span><span class="ally-status ally-tier ${vt.cls}" title="${escapeHtml(vt.tip)}">${vt.name}</span></div>`;
        }
        h += `</div>`;
      }
    }
    const pacts = (G.pacts || []).filter((x) => x.until >= G.round);
    const peace = pacts.filter((x) => x.type === 'peace');
    const marriage = pacts.filter((x) => x.type === 'marriage');
    if (peace.length) {
      h += '<h5 class="ally-hd-peace">🕊 停战</h5>';
      for (const x of peace) h += `<div class="ally-row ally-pact peace"><span class="pact-tag peace">停战</span><i class="ally-dot ${x.a}"></i><span>${onlineLabel(x.a)}</span><span class="ally-arrow">↔</span><i class="ally-dot ${x.b}"></i><span>${onlineLabel(x.b)}</span><span class="ally-status">剩${Math.max(1, x.until - G.round)}回合</span></div>`;
    }
    if (marriage.length) {
      h += '<h5 class="ally-hd-marriage">💍 和亲</h5>';
      for (const x of marriage) h += `<div class="ally-row ally-pact marriage"><span class="pact-tag marriage">和亲</span><i class="ally-dot ${x.a}"></i><span>${onlineLabel(x.a)}</span><span class="ally-arrow">↔</span><i class="ally-dot ${x.b}"></i><span>${onlineLabel(x.b)}</span><span class="ally-status">剩${Math.max(1, x.until - G.round)}回合${x.res ? ' · 共享' + E.RES_NAME[x.res] : ''}</span></div>`;
    }
    if (offer || diploOffer) {
      h += '<h5>待回应</h5>';
      if (diploOffer) {
        const kind = diploOffer.kind === 'vassal' ? '称臣' : diploOffer.kind === 'peace' ? '割地求和' : '和亲';
        h += `<div class="ally-row"><span>…</span><i class="ally-dot ${diploOffer.to}"></i><span>${onlineLabel(diploOffer.by)} → ${onlineLabel(diploOffer.to)}</span><span class="ally-status">${kind} · 待回应</span></div>`;
      }
      if (offer) {
        h += `<div class="ally-row"><span>…</span><i class="ally-dot ${offer.to}"></i><span>${onlineLabel(offer.by)} → ${onlineLabel(offer.to)}</span><span class="ally-status">结盟 · 待回应</span></div>`;
      }
    }
    box.innerHTML = h;
  }
  function storyDominance() {
    if (!G || !G.rules || !G.rules.story || !G.storyDominantWho) return null;
    const need = G.rules.storyDominanceRounds ?? 2;
    const streak = G.storyDominantStreak || 0;
    if (streak < need) return null;
    return { who: G.storyDominantWho, streak, need, loss: E.storyDominanceLoss(G), max: G.rules.storyDominanceLossMax ?? 5 };
  }
  function renderBanner() {
    const b = $('#banner');
    if (!G) return b.classList.add('hidden');
    const dom = storyDominance();
    const domText = dom ? `天命所归：${onlineLabel(dom.who)}（连续 ${dom.streak} 回合，当前每回合 −${dom.loss}，最高 −${dom.max}）· 所有落后方不能稳局` : '';
    if (online.active && G.phase !== 'over' && G.current !== online.you) {
      const wait = `等待 ${onlineNick(G.current)} ${G.phase === 'pick' ? '选择首都' : G.mustChoose === G.current ? '选择新首都' : '行动'}…`;
      b.textContent = domText ? `${domText} ｜ ${wait}` : wait;
      b.classList.remove('hidden');
      return;
    }
    let t = '';
    if (G.phase === 'pick') t = `${onlineNick(G.current)}请点击地图选择首都（${G.rules.capitalPool ? '只能从黄色虚线标出的候选城市中选；' : ''}各首都之间至少相隔 ${G.rules.capitalMinDistance} 条邻接边；未参与本局的岛屿不可选）`;
    else if (G.phase === 'playing' && G.mustChoose) {
      const initial = !!(G.players[G.mustChoose] && G.players[G.mustChoose].initialCapital);
      t = initial ? `${onlineNick(G.mustChoose)}请选择首都` : `${onlineNick(G.mustChoose)}首都已失守，请在己方领土中选择新首都`;
    }
    if (t && ctrl[G.current] === 'ai') t = `${onlineNick(G.current)}（AI）正在思考…`;
    if (domText) t = t ? `${domText} ｜ ${t}` : domText;
    b.textContent = t; b.classList.toggle('hidden', !t);
  }

  function renderTheaterPanel() {
    const box = $('#theaterPanel');
    const btnTv = $('#btnTheaterView');
    if (btnTv) btnTv.classList.toggle('hidden', !(G && G.rules.theaters));
    if (!box) return;
    if (!G || !G.rules.theaters || G.phase !== 'playing') {
      box.classList.add('hidden'); box.innerHTML = ''; return;
    }
    const p = viewer() || G.current;
    if (!p || !G.order.includes(p)) { box.classList.add('hidden'); return; }
    const list = E.playerTheaters(G, p);
    const cap = E.theaterCap(G, p);
    const asgn = E.theaterAssignments(G, p);
    const inc = E.theaterIncomeDelta(G, p);
    const canAct = humanTurn() && G.current === p && !G.mustChoose && !G.surrender && !G.allianceOffer && !G.diploOffer;
    const paras = (G.theaterParalysis && G.theaterParalysis[p] || []).filter((r) => r && r.until >= G.round && r.cities && r.cities.length);
    const netTxt = inc.net > 0 ? `+${inc.net}金/回` : inc.net < 0 ? `${inc.net}金/回` : '收支平衡';
    let h = `<div class="th-head" id="thToggleHead" title="点击折叠/展开战区指挥"><h4>🎖 战区指挥</h4><span class="th-cap">编制 ${list.length}/${cap} · ${netTxt} ${theaterPanelOpen ? '▴' : '▾'}</span></div>`;
    if (theaterPanelOpen) {
      if (!list.length) {
        h += `<div class="hint">尚未设立战区。点选己方首都/省会/枢纽，通过圆盘 <b>「🎖 设战区」</b> 建立战区司令部（1 AP + 6 金）；领土扩至 15/35/60/90 城可陆续解锁至多 5 个战区。</div>`;
      } else {
        const holdMax = G.rules.theaterSupplyRounds ?? 3;
        const cdMax = G.rules.theaterPostureCooldown ?? 2;
        for (let i = 0; i < list.length; i++) {
          const t = list[i];
          const mems = asgn.members[t.id] || [];
          const cut = t.supplyCutRound != null;
          const leftSup = cut ? Math.max(0, holdMax - (G.round - t.supplyCutRound)) : holdMax;
          const pInfo = E.THEATER_POSTURE[t.posture] || E.THEATER_POSTURE.logistics;
          const cdLeft = t.postureRound != null ? Math.max(0, cdMax - (G.round - t.postureRound)) : 0;
          h += `<div class="th-item${cut ? ' hq-cut' : ''}">
            <div class="th-row"><button type="button" class="th-hq-btn" data-th-hq="${t.hq}">🎖 ${THEATER_NUM[i] || (i + 1)} · ${escapeHtml(t.name)}</button><span class="th-cap">${pInfo.icon} ${pInfo.name} · ${mems.length} 城</span></div>
            <div class="th-sub">${escapeHtml(pInfo.desc)}</div>
            ${cut ? `<div class="th-warn">⚠ 司令部已与首都断连 · 次级补给还可维持 ${leftSup} 回合</div>` : ''}
            ${cdLeft > 0 ? `<div class="th-sub">态势切换冷却：剩 ${cdLeft} 回合</div>` : ''}
            <div class="th-postures">${['offense', 'defense', 'logistics', 'mobile'].map((k) => {
              const pk = E.THEATER_POSTURE[k];
              const isOn = t.posture === k;
              const err = canAct && !isOn ? E.check(G, p, { type: 'setTheaterPosture', id: t.hq, posture: k }) : null;
              const dis = isOn || !canAct || !!err;
              return `<button type="button" class="th-pbtn${isOn ? ' on' : ''}" data-th-set="${t.hq}" data-th-posture="${k}" ${dis ? 'disabled' : ''} title="${escapeHtml(err || (pk.name + '态势（0 AP · ' + (G.rules.theaterPostureCost ?? 3) + ' 金）：' + pk.desc))}">${pk.icon}${pk.name}</button>`;
            }).join('')}</div>
          </div>`;
        }
        const totalOwn = E.territory(G, p);
        const covered = Object.keys(asgn.byCity).length;
        const uncovered = Math.max(0, totalOwn - covered);
        if (uncovered > 0) {
          const rad = G.rules.theaterRadius ?? 6;
          h += `<div class="th-sub" style="margin-top:4px">另有 ${uncovered} 城超出指挥半径（陆/海 ${Math.floor(rad / 2)} 格 · 完好铁路 ${rad} 格），归为战区外，无加成也无代价。</div>`;
        }
      }
      for (const rec of paras) {
        h += `<div class="th-para-box">⚡ 「${escapeHtml(rec.theaterName || (rec.hqName + '战区'))}」司令部被斩首，原辖区 ${rec.cities.length} 城指挥瘫痪（剩 ${Math.max(1, rec.until - G.round + 1)} 回合：战区加成失效、交通支援 −1）。</div>`;
      }
    }
    box.innerHTML = h;
    box.classList.toggle('collapsed', !theaterPanelOpen);
    box.classList.remove('hidden');
    const hd = $('#thToggleHead');
    if (hd) hd.onclick = () => { theaterPanelOpen = !theaterPanelOpen; renderTheaterPanel(); };
    box.querySelectorAll('[data-th-hq]').forEach((b) => { b.onclick = () => selectRegion(b.dataset.thHq); });
    box.querySelectorAll('[data-th-set]').forEach((b) => {
      b.onclick = () => humanAct('setTheaterPosture', b.dataset.thSet, null, null, b.dataset.thPosture);
    });
  }

  function chip(c, t) { return `<span class="chip ${c}">${t}</span>`; }
  function renderRegionPanel() {
    const box = $('#regionPanel'); const endRow = $('#endRow');
    endRow.innerHTML = '';
    if (!G) { box.innerHTML = '<h4>区域</h4><div class="hint">点击顶栏「新对局」开始单机，或「联机」创建/加入邀请房间。</div>'; return; }
    if (G.phase === 'playing' && humanTurn() && !G.mustChoose && !G.surrender && !G.allianceOffer) {
      const rallyBtn = G.rules.frenzyRally ? (() => {
        const rc = E.costOf(G, G.current, { type: 'rally' });
        const okR = E.canRally(G, G.current);
        return `<button id="btnRally" class="ghost" ${okR ? '' : 'disabled'} title="狂热模式：每回合限 1 次，花 ${G.rules.frenzyRallyBase} 金币征调 +1 AP">征调 +1 AP · ${rc.gold} 金${rc.used ? '（已征调）' : ''}</button>`;
      })() : '';
      const prepBtn = (() => {
        const pc = E.costOf(G, G.current, { type: 'prepare' });
        const okP = E.canPrepare(G, G.current);
        return `<button id="btnPrepare" class="ghost" ${okP ? '' : 'disabled'} title="整军备战：消耗 ${pc.ap} AP + ${pc.gold} 金币，攒 +1 战备攻势（上限 +${pc.max}），攻城时生效、攻克后消耗">整军 +1 攻（${pc.stack}/${pc.max}）· ${pc.ap}A ${pc.gold}金</button>`;
      })();
      const endGain = G ? E.endPhaseGain(G, G.current) : { ap: 0, gold: 0 };
      const endText = endGain.ap > 0
        ? (endGain.gold > 0 ? `结束行动（余 ${endGain.ap} AP，屯田 +${endGain.gold} 金）` : `结束行动（余 ${endGain.ap} AP，金币已达上限）`)
        : '结束行动';
      endRow.innerHTML = rallyBtn + prepBtn + `<button id="btnEnd" class="${G.players[G.current].ap > 0 ? '' : 'primary'}">${endText}</button>`;
      $('#btnEnd').onclick = () => humanEnd();
      const br = $('#btnRally'); if (br) br.onclick = () => humanRally();
      const bp = $('#btnPrepare'); if (bp) bp.onclick = () => humanPrepare();
    }
    if (!sel) { box.innerHTML = '<h4>区域</h4><div class="hint">点选地图上的城市查看详情，通过城市周围的圆形按钮操作。</div>'; return; }
    const r = RMAP[sel]; const ok = graph.idSet.has(sel);
    let h = `<div class="rp-title">${r.name}<small>${r.prov}</small></div>`;
    if (!ok) { box.innerHTML = h + '<div class="hint">该地区不参与本局（海岛 / 港澳台 / 未开放跨海）。</div>'; return; }
    const o = G.owner[sel];
    const scorched = G.rules.story && E.isStoryScorched(G, sel);
    h += chip('t-' + r.terrain, E.TERRAIN_NAME[r.terrain] + (G.rules.city ? '' : ' 防+' + G.rules.terrain[r.terrain]));
    if (G.rules.city) h += chip('', 'T' + r.tier + ' 城市') + r.traits.map((t) => chip('sp', E.TRAIT_NAME[t])).join('');
    h += o ? chip(o, onlineLabel(o) + (G.players[o].capital === sel ? ' 首都' : '')) : chip('', scorched ? '临时不可用' : '中立');
    if (o && !G.supplied[sel]) h += chip('', E.isPersistentIsolation(G, sel) ? '持续孤立' : '孤立');
    if (scorched) {
      const left = Math.max(0, (G.storyScorch[sel]?.until || 0) - G.round);
      h += chip('scorch', `💀 焦土（剩 ${left} 回合后归还）`);
    } else if (G.rules.story && o && E.isStoryDynamicCoreOf(G, o, sel) && (!G.startOwned || G.startOwned[sel] !== o)) {
      h += chip('sp', '核心（动态）');
    }
    const spx = [];
    if (G.rules.story) {
      if (E.storyKeyValue(G, sel) > 0) spx.push('重镇');
    } else if (G.rules.city && G.rules.pointsByS) {
      const sp = Math.max(0, r.attr.S - G.rules.pointsBySBase);
      if (sp) spx.push('战略 +' + sp);
    } else {
      if (r.provCap) spx.push('省会 +' + G.rules.pointsProvCap); if (r.coast) spx.push('沿海 +' + G.rules.pointsCoast); if (r.hub) spx.push('枢纽 +' + G.rules.pointsHub);
    }
    h += spx.map((x) => chip('sp ' + (!G.rules.story && G.claimed[sel] ? 'claimed' : ''), x)).join('');
    if (G.rules.city) h += cityBlock(sel);
    h += '<div class="rp-kv">';
    const li = levelInfo(sel);
    if (o) h += `<span>防御等级</span><span>${li && li.known ? li.n + ' / ' + G.rules.maxLevel + (li.stale ? '（旧情报，可能已变化）' : '') : '未知（需要侦察）'}</span>`;
    if (!G.rules.story) {
      const pr = graph.provinces[r.pid];
      if (pr.controllable) {
        const v = viewer() || (G.current);
        const me = E.provinceProgress(G, v, r.pid);
        const others = G.order.filter((p) => p !== v).map((p) => `${onlineLabel(p)} ${E.provinceProgress(G, p, r.pid).own}`).join(' · ');
        h += `<span>省域</span><span>${r.prov}：${onlineLabel(v)} ${me.own}/${me.total}（需 ${me.need}） · ${others}</span>`;
      } else h += `<span>省域</span><span>${r.prov}（直辖市/特区，无省域奖励）</span>`;
    }
    h += `<span>相邻</span><span>${graph.nb[sel].length} 个地区</span></div>`;

    // 相邻地区
    h += '<div class="nbrs">' + graph.nb[sel].map((n) => `<span class="n ${G.owner[n] || ''}" data-n="${n}">${RMAP[n].short}</span>`).join('') + '</div>';
    box.innerHTML = '<h4>区域</h4>' + h;
    box.querySelectorAll('.n').forEach((el) => (el.onclick = () => selectRegion(el.dataset.n)));
  }
  const BAR = (n) => '<span class="bar">' + '■'.repeat(n) + '<i>' + '■'.repeat(5 - n) + '</i></span>';
  function cityBlock(id) {
    const r = RMAP[id], a = r.attr, f = G.fac[id], o = G.owner[id];
    const vis = !viewer() || !o || o === viewer();
    const ind = f.ind || 0, iEff = Math.min(5, (a.I || 0) + ind), iCap = E.industryCap(G, id);
    const attrs = [['经济', 'E'], ['防御', 'D'], ['交通', 'T'], ['人口', 'P'], ['战略', 'S'], ['后勤', 'L']];
    if (G.rules.industry) attrs.push(['工业', 'I']);
    let h = '<div class="attrs">' + attrs.map(([n, k]) => `<span>${n}</span>${BAR(k === 'I' ? iEff : a[k])}`).join('') + '</div>';
    h += `<div class="rp-kv"><span>天然防御</span><span>+${E.naturalDef(G, id)}（由防御属性 ${E.effD(G, id)} 换算，上限 +2）</span>`;
    if (E.hasTrait(G, id, 'barrier')) h += `<span>天然屏障</span><span>${G.supplied[id] ? '+1 防御（补给正常）' : '孤立：失效'}</span>`;
    if (r.hub) h += `<span>交通枢纽</span><span>自身支援 +1；邻接己方地区支援光环 +1</span>`;
    if (r.coast) h += `<span>沿海</span><span>仅地理标记，无额外结算</span>`;
    if (G.rules.ports && r.port) h += `<span>港口</span><span>${r.port === 1 ? '枢纽港 · 海运支援 +2' : '区域港口 · 海运支援 +1'}（仅跨海战斗）</span>`;
    if (G.rules.resources && r.res) {
      const ri = o ? E.resourceInfo(G, o) : null;
      const lit = ri && ri.connected.has(id);
      h += `<span>战略资源</span><span>${E.RES_ICON[r.res]} ${E.RES_NAME[r.res]}产地${o ? (lit ? '（已通过铁水通道连回首都，生效中）' : '（未接入首都铁水通道，暂未点亮）') : '（占领并经铁水通道连回首都即可点亮）'}</span>`;
    }
    if (G.rules.rail) {
      const lines = (G.g.railways || []).filter((x) => x.cities.includes(id));
      if (lines.length) h += `<span>铁路</span><span>${lines.map((x) => x.name).join('、')}</span>`;
      h += `<span>铁路站点</span><span>${f.tr ? (f.tr >= 2 ? '区域交通枢纽（2 级）' : '铁路站点（1 级）') : (E.isRailStation(G, id) ? '天然铁路枢纽（视为 1 级站点）' : '未建设（交通设施可接入铁路）')}</span>`;
      if (G.rules.railDamage) {
        const down = E.railDownAt(G, id);
        if (down.length) {
          const repairable = G.rules.railRepair && o ? E.railRepairableAt(G, id, o).length : 0;
          h += `<span>铁路战损</span><span>${down.length} 段中断${G.rules.railRepair ? `（可抢修 ${repairable} 段）` : ''}</span>`;
        }
      }
      if (G.rules.railNetwork && o) {
        const center = E.railNetworkCenter(G, id);
        const net = center === id ? '本城是工业中心，站点已接入网络；工事/要塞/交通建设折扣 -1（与工业取最高）' : center ? `接入 ${RMAP[center].short} 工业中心；工事/要塞/交通建设折扣 -1（与工业取最高）` : (E.isRailStation(G, id) ? '未连接到己方工业中心（需 I≥3 的铁路站点）' : '需先建铁路站点');
        h += `<span>铁路工业网络</span><span>${net}</span>`;
      }
      if (G.rules.marketNetwork && o && (ctrl[o] === 'human') && (!online.active || o === online.you)) {
        const ma = E.marketAccess(G, id);
        if (ma) h += `<span>市场接入</span><span>${ma === 'market' ? '已接入商业市场' : '未接入商业市场'}</span>`;
        if (G.rules.marketLink) {
          const ml = E.marketLinkInfo(G, o);
          const inNet = ml.linkedIds.has(id);
          const roles = [];
          if (E.isMarketHubNode(G, id) && E.effI(G, id) >= 3) roles.push('工业供给');
          if (E.isMarketHubNode(G, id) && E.isMarketNode(G, id)) roles.push('商业市场');
          if (RMAP[id].port === 1) roles.push('枢纽港海运互通');
          h += `<span>产销网络</span><span>${inNet ? `已接入产销网（全网 ${ml.pairs}/${G.rules.marketPairCap} 组${ml.seaUsed ? '，含海运' : ''}）` : '未形成产销配对'}${roles.length ? ' · ' + roles.join(' / ') : ''}</span>`;
        }
      }
    }
    if (G.rules.mobilize && G.mobilized && G.mobilized[id] && G.mobilized[id].round === G.round) {
      h += `<span>战备动员</span><span>${onlineLabel(G.mobilized[id].player)} 本回合 +1 防御</span>`;
    }
    if (G.rules.theaters && o && (!viewer() || o === viewer())) {
      const para = E.isCityParalyzed(G, o, id);
      const th = E.theaterOfCity(G, o, id);
      if (para) {
        h += `<span>战区指挥</span><span style="color:#fca5a5">⚡ 指挥瘫痪（剩 ${Math.max(1, para.until - G.round + 1)} 回合，交通支援 −1）</span>`;
      } else if (th) {
        const pi = E.THEATER_POSTURE[th.posture];
        const isHq = th.hq === id;
        const cutTxt = isHq && th.supplyCutRound != null ? ` · 断连次级补给剩 ${Math.max(0, (G.rules.theaterSupplyRounds ?? 3) - (G.round - th.supplyCutRound))} 回合` : '';
        h += `<span>所属战区</span><span>${isHq ? '🎖 司令部 · ' : ''}${escapeHtml(th.name)}（${pi.icon} ${pi.name}${cutTxt}）</span>`;
      } else if (E.playerTheaters(G, o).length) {
        const rad = G.rules.theaterRadius ?? 6;
        h += `<span>所属战区</span><span style="color:var(--muted)">战区外（超出指挥半径：陆 ${Math.floor(rad / 2)} 格 / 铁路 ${rad} 格）</span>`;
      }
    }
    if (G.rules.industry) h += `<span>工业 I</span><span>${iEff}（基础 ${a.I} + 工业化 ${ind}）${iEff >= 3 ? '；军事/交通设施建设 -' + (iEff >= 5 ? 2 : 1) + ' 金' : ''}</span>`;
    if (G.rules.industry) h += `<span>工业化</span><span>${ind} / ${iCap}（不占普通建设容量，每级 2AP + ${(G.rules.industryBaseCost || 5) + ind}金）</span>`;
    if (G.rules.industryLoot && o) {
      const ls = E.industryLootReady(G, id);
      if (ls) h += `<span>战时缴获</span><span>${ls.ready ? `可触发（攻占 +${G.rules.industryLootGold} 金，扣敌最多 ${G.rules.industryLootSteal} 金，工业化 −1）` : `冷却中（还剩 ${ls.cooldownLeft} 回合）`}</span>`;
    }
    if (vis) {
      const dp = E.defensePower(G, id, G.level[id]);
      h += G.rules.cityDefenseLayers
        ? `<span>当前防御力</span><span>${dp.total}（基础 ${G.rules.cityDefBase} + 天然 ${dp.terrain}${dp.barrier ? ' + 屏障 ' + dp.barrier : ''} + 工事 ${dp.level}${dp.steelDef ? ' + ⚙钢铁 ' + dp.steelDef : ''} + 支援 ${dp.support}${dp.mobilized ? ' + 动员 ' + dp.mobilized : ''}${dp.isolatedPenalty ? ' - 补给中断 ' + dp.isolatedPenalty : ''}${dp.persistentPenalty ? ' - 持续孤立 ' + dp.persistentPenalty : ''}${dp.latePenalty ? ' - 长期孤立 ' + dp.latePenalty : ''}）</span>`
        : `<span>当前防御力</span><span>${dp.total}（天然 ${dp.terrain}${dp.barrier ? ' + 屏障 ' + dp.barrier : ''} + 工事 ${dp.level} + 支援 ${dp.support}${dp.isolatedPenalty ? ' - 补给中断 ' + dp.isolatedPenalty : ''}${dp.persistentPenalty ? ' - 持续孤立 ' + dp.persistentPenalty : ''}${dp.latePenalty ? ' - 长期孤立 ' + dp.latePenalty : ''}，加成上限 +${G.rules.cityDefBonusCap}）</span>`;
      if (o) {
        const si = E.supplyInfo(G, id);
        const collapseLeft = G.players[o].capital !== id && G.rules.isolationCollapseRounds ? Math.max(0, G.rules.isolationCollapseRounds - si.rounds) : null;
        const status = si.supplied ? '补给正常' : `${si.rounds >= 5 ? '长期孤立' : si.persistent ? '持续孤立' : '补给中断'}（第 ${si.rounds} 回合${collapseLeft !== null ? `，距失去控制 ${collapseLeft} 回合` : ''}）`;
        h += `<span>补给状态</span><span>${status}${si.seaNeighbor ? '；有己方海运邻接' : ''}</span>`;
        if (G.reserveUntil?.[id]) h += '<span>守城储备</span><span>' + (G.round <= G.reserveUntil[id] ? '可维持至第' + G.reserveUntil[id] + '回合末' : '已耗尽，依赖外援') + '</span>';
        if (G.outposts?.[id]) h += '<span>远征据点</span><span>自带补给至第' + G.outposts[id].until + '回合末</span>';
        const guerrilla = E.resistanceAt(G, id);
        if (guerrilla) h += '<span>敌后根据地</span><span>' + onlineLabel(guerrilla) + '可直接进攻，攻击 +1，守方交通支援能力 −1</span>';
        if (G.foreign?.forts[id] === o) h += '<span>守军奖励</span><span>防御 +1</span>';
        const rate = E.campaignRate(G, id);
        if (rate !== 100) h += '<span>地区经济权重</span><span>' + rate + '%（按已补给领地平均调整收入）</span>';
        if (si.isolatedPenalty || si.persistentPenalty || si.latePenalty) h += `<span>孤立惩罚</span><span>${si.isolatedPenalty ? '防御 -' + si.isolatedPenalty : ''}${si.persistentPenalty ? '；持续 -' + si.persistentPenalty : ''}${si.latePenalty ? '；长期 -' + si.latePenalty : ''}</span>`;
      }
    }
    h += `<span>基础产出</span><span>${G.rules.economyCap ? Math.min(2, Math.floor((E.effE(G, id) + 1) / 2)) : Math.floor((E.effE(G, id) + 1) / 2)} 金币/回合${f.com ? ' + 商业设施' : ''}</span>`;
    if (o) h += `<span>支援能力</span><span>${E.supAbility(G, id)} / 2${G.supplied[id] ? '' : '（孤立，失效）'}</span>`;
    h += `<span>建设容量</span><span>${vis ? E.capacityUsed(G, id) : '?'} / ${r.capacity}（商业 ${f.com}，交通 ${f.tr}，防御 ${vis && o ? G.level[id] : '?'}）</span>`;
    h += `<span>发展方向</span><span>${f.dir ? E.DIR_NAME[f.dir] : '未选择'}</span>`;
    h += `<span>连接度</span><span>${r.deg} 个相邻地区</span>`;
    if (!G.rules.story) {
      const zs = (G.g.data.zones || []).filter((z) => z.members.includes(id));
      if (zs.length) h += `<span>战略区域</span><span>${zs.map((z) => z.name).join('、')}</span>`;
    }
    return h + '</div>';
  }
  const DEV_TIP = { econ: '产出等级 E+1，商业设施减 1 金', transport: '支援能力 +1，交通设施减 1 金', defense: '天然防御属性 +1，防御设施减 1 金', balanced: '商业、交通设施各减 1 金' };
  const ACT_NAME = { expand: '扩张', attack: '进攻', build: '建设', scout: '侦察', commerce: '商业设施', transport: '交通设施', fort: '防御工事', fortress: '要塞', develop: '发展方向', industry: '工业化', repair: '抢修铁路', mobilize: '战备动员' };
  function radialAction(type, p, id) {
    const c = E.costOf(G, p, { type, id }); const err = E.check(G, p, { type, id });
    const indSave = c.industrySave || 0;
    const railSave = c.railSave || 0;
    const saveText = (railSave > indSave ? `；铁路工业网络降低 ${railSave} 金` : indSave ? `；工业 I 降低 ${indSave} 金` : '') + (c.steelSave ? `；⚙钢铁降低 ${c.steelSave} 金` : '') + (c.marketMob ? '；产销动员 -1 AP（本回合 1 次）' : '');
    let d = '', cls = '', disabled = !!err;
    if (err) { d = err; cls = 'bad'; }
    else if (type === 'expand') {
      if (c.railExpand) d = `沿铁路扩张：当前金币 -${c.railExpand}（随己方连续铁路网增长，最高 -4；最低 1 金），AP 不变；需区段完好。`;
      else if (c.expansionSave) d = `跨海扩张：金币 -${c.expansionSave}。`;
      cls = 'good';
    }
    else if (type === 'commerce') { d = `该地区每回合 +${1 + (RMAP[id].attr.P >= 4 ? 1 : 0)} 金币（高人口额外 +1，受城市产出上限约束）` + (G.rules.marketLink ? '；有铁路站点时成为商业市场节点，可与工业中心自动产销配对。' : ''); cls = 'good'; }
    else if (type === 'industry') {
      const ind = G.fac[id].ind || 0, eff = Math.min(5, (RMAP[id].attr.I || 0) + ind);
      d = `基础工业 I ${RMAP[id].attr.I}，当前 ${eff}；工业化 ${ind} → ${ind + 1}（上限 ${E.industryCap(G, id)}），不占普通建设容量${c.energySave ? `；⚡能源降低 ${c.energySave} 金` : ''}。`;
      cls = 'good';
    }
    else if (type === 'repair') {
      const n = E.railRepairableAt(G, id, p).length;
      d = n ? `修复经过 ${RMAP[id].short} 的 ${n} 段中断铁路，恢复铁路支援；不占普通建设容量${c.marketMob ? '；产销动员 -1 AP' : ''}。` : '没有两端都由己方控制且补给正常的可抢修区段。';
      cls = n ? 'good' : 'bad';
    }
    else if (type === 'mobilize') {
      const mob = G.mobilized[id];
      d = mob && mob.player === p && mob.round === G.round ? '本回合已动员，不能再叠加。' : '0 AP · 4 金。仅限与敌方陆路相邻的己方前线城市，本回合防御 +1，不能叠加。';
      cls = mob && mob.player === p && mob.round === G.round ? 'bad' : 'good';
    }
    else if (type === 'transport') {
      const naturalStation = !G.fac[id].tr && E.isRailStation(G, id);
      d = G.rules.rail ? (naturalStation ? `天然枢纽已接入铁路；建设交通设施继续提升支援能力 ${E.supAbility(G, id)} → 最高 2，并形成区域交通光环${saveText}` : `建设铁路站点/区域枢纽，支援能力 ${E.supAbility(G, id)} → 最高 2；站点接入铁路网络${saveText}`) : `交通等级 +1，支援能力 ${E.supAbility(G, id)} → 最高 2${saveText}`;
      cls = 'good';
    }
    else if (type === 'fort' || type === 'fortress') {
      const lvl = type === 'fort' ? 1 : 2;
      const d0 = E.defensePower(G, id, G.level[id]).total, d1 = E.defensePower(G, id, lvl).total;
      d = `${type === 'fort' ? '防御工事' : '要塞'}：当前防御 ${d0} → 建设后 ${d1}，占用 ${lvl} 容量，${type === 'fort' ? '与要塞互斥' : '与工事互斥'}${saveText}`;
      if (d1 <= d0) { d += '（无收益）'; cls = 'bad'; disabled = true; } else cls = 'good';
    }
    else if (type === 'expand') { d = '占领该中立地区，防御等级 0' + (G.rules.city && G.rules.expandScale ? `（金币成本随领土增长：基础 1 + 领土/${G.rules.expandScale}）` : ''); cls = 'good'; }
    else if (type === 'build') { d = `防御等级 ${G.level[id]} → ${G.level[id] + 1}`; cls = 'good'; }
    else if (type === 'scout') { d = '查看其防御等级（地形已公开）'; cls = 'good'; }
    else if (type === 'attack') {
      const pv = E.preview(G, p, id, openInfo());
      const ls = E.industryLootReady(G, id);
      const lootHint = ls ? (ls.ready ? `｜攻占可缴获 +${G.rules.industryLootGold} 金（扣敌最多 ${G.rules.industryLootSteal} 金）` : `｜缴获冷却中（剩 ${ls.cooldownLeft} 回合）`) : '';
      d = (G.rules.city ? `攻击 ${pv.atk}（基础 ${G.rules.cityAtkBase} + 交通支援 ${pv.atkSupport}${pv.atkRail ? '（含铁路 ' + pv.atkRail + '）' : ''}${pv.atkNaval ? '（含海运 ' + pv.atkNaval + '）' : ''}${pv.surround ? '+包围' + pv.surround : ''}${pv.siege ? '+围攻' + pv.siege : ''}${pv.campaignAtk ? '+战局' + pv.campaignAtk : ''}${pv.theaterAtk ? '+战区' + pv.theaterAtk : ''}${pv.atkPrep ? '+整军' + pv.atkPrep : ''}） vs 防御 ${pv.def}（基础 ${G.rules.cityDefBase} + 天然 ${pv.terrain}${pv.barrier ? ' + 屏障 ' + pv.barrier : ''} + 工事 ${pv.level}${pv.steelDef ? ' + ⚙钢铁 ' + pv.steelDef : ''} + 支援 ${pv.defSupport}${pv.defRail ? '（含铁路 ' + pv.defRail + '）' : ''}${pv.defNaval ? '（含海运 ' + pv.defNaval + '）' : ''}${pv.theaterDef ? (pv.theaterDef > 0 ? ' + 战区固守 ' + pv.theaterDef : ' - 战区薄防 ' + (-pv.theaterDef)) : ''}${pv.paralyzedDef ? '（指挥瘫痪）' : ''}${pv.rarePierce ? ' - 💎稀土破甲 ' + pv.rarePierce + '（' + (pv.rarePierceParts && pv.rarePierceParts.length ? pv.rarePierceParts.join('、') : (pv.rarePierceFrom === 'steel' ? '钢铁' : '地形')) + '）' : ''}${G.rules.cityDefBonusCap < 6 ? '，加成上限 +' + G.rules.cityDefBonusCap : ''}）${pv.autoReveal ? '（💎稀土透视）' : pv.exact ? '' : '（估算）'} → ${pv.win ? '预计成功' : '预计失败'}` : `攻击 ${pv.atk}（支援 ${pv.atkSupport}${pv.siege ? '+围攻' : ''}${pv.campaignAtk ? '+战局' + pv.campaignAtk : ''}${pv.atkPrep ? '+整军' + pv.atkPrep : ''}） vs 防御 ${pv.def}${pv.exact ? '' : '（估算，等级按已知情报）'} → ${pv.win ? '预计成功' : '预计失败'}`) + lootHint;
      if (c.theaterAtkSave) d += '｜主攻战区军费 −1 金';
      if (E.resistanceAt(G, id) === p) d += '｜敌后游击队接应';
      else if (G.foreign && E.march(G,p,id) > 0) d += '｜借道 ' + E.march(G,p,id) + ' 座盟城' + (c.expedition ? ' · 远征 +4 金' : '');
      else if (!E.hasSuppliedNeighbor(G, id, p)) d += '｜借盟军前线出击';
      if (c.fleet) d += '｜郑氏水师 −' + c.fleet + ' 金';
      if (pv.campaignDef) d += '｜守军奖励 +1 防御';
      if (E.isAllied(G, p, G.owner[id])) d += `｜进攻联盟成员会自动退出联盟，并额外扣除 ${G.rules.betrayalCost ?? 10} 金`;
      if (c.railAtkSave) d += `｜长铁路网后勤 −${c.railAtkSave} 金`;
      if (c.callSave) d += `｜召集令协饷 −${c.callSave} 金`;
      else if (pv.atkCall) d += `｜召集令强攻 +${pv.atkCall} 攻击`;
      cls = pv.win ? 'good' : '';
    }
    return {type,icon:RADIAL_ICON[type],short:RADIAL_SHORT[type] || ACT_NAME[type],cost:actionCost(c),cls,disabled,detail:d};
  }
  const RADIAL_ICON = { pick: '★', relocate: '★', expand: '⚑', attack: '⚔', scout: '👁', build: '🛡', commerce: '💰', transport: '🚆', fort: '🛡', fortress: '🏰', industry: '🏭', repair: '🔧', mobilize: '⚡' };
  const RADIAL_SHORT = { pick: '定都', relocate: '迁都', expand: '扩张', attack: '进攻', scout: '侦察', build: '建设', commerce: '商业', transport: '交通设施', fort: '工事', fortress: '要塞', industry: '工业', repair: '抢修', mobilize: '动员' };
  let radialCenter = null, radialCloseTimer = 0;
  function closeRadialMenu(immediate) {
    const box = $('#radialMenu');
    if (!box) return;
    if (radialCloseTimer) { clearTimeout(radialCloseTimer); radialCloseTimer = 0; }
    if (immediate || box.classList.contains('hidden') || !box.children.length) {
      box.classList.remove('closing'); box.classList.add('hidden'); box.innerHTML = ''; return;
    }
    box.classList.add('closing');
    radialCloseTimer = setTimeout(() => {
      radialCloseTimer = 0;
      box.classList.remove('closing'); box.classList.add('hidden'); box.innerHTML = '';
    }, 150);
  }
  function getRegionScreenCenter(id) {
    const r = RMAP[id];
    if (!r || !vp || !svg) return null;
    const ctm = vp.getScreenCTM();
    if (!ctm) return null;
    const pt = svg.createSVGPoint();
    pt.x = r.lx; pt.y = r.ly;
    const sp = pt.matrixTransform(ctm);
    const wrap = $('#mapWrap').getBoundingClientRect();
    return { x: sp.x - wrap.left, y: sp.y - wrap.top, w: wrap.width, h: wrap.height };
  }
  function positionRadialMenu() {
    const box = $('#radialMenu');
    if (!box || box.classList.contains('hidden') || !sel) return;
    const c = getRegionScreenCenter(sel);
    if (!c) return;
    const panel = box.querySelector('.radial-choices');
    if (panel) {
      panel.style.left = Math.max(8,Math.min(c.w-panel.offsetWidth-8,c.x-panel.offsetWidth/2))+'px';
      panel.style.top = Math.max(8,Math.min(c.h-panel.offsetHeight-8,c.y-panel.offsetHeight/2))+'px';
      return;
    }
    const btns = box.querySelectorAll('.radial-btn');
    const n = btns.length;
    const compact = c.w < 520;
    const base = compact ? (n === 2 ? 46 : n <= 4 ? 54 : 62) : (n === 2 ? 56 : n <= 4 ? 68 : 78);
    const radius = n <= 1 ? 0 : Math.max(base, Math.ceil(31 / Math.sin(Math.PI / n)));
    const pad = compact ? 34 : 42;
    const bottomPad = Math.max(pad, Math.min(compact ? 52 : 72, c.h-2*radius-pad));
    const cx = Math.max(pad + radius, Math.min(c.w - pad - radius, c.x));
    const cy = Math.max(pad + radius, Math.min(c.h - bottomPad - radius, c.y));
    radialCenter = { x: cx, y: cy, w: c.w, h: c.h, radius };
    const ring = box.querySelector('.radial-ring');
    if (ring) { ring.style.left = c.x + 'px'; ring.style.top = c.y + 'px'; }
    btns.forEach((b, i) => {
      const ang = n === 1 ? -Math.PI / 2 : (n === 2 ? (i === 0 ? Math.PI : 0) : (-Math.PI / 2 + (Math.PI * 2 * i) / n));
      const bx = cx + Math.cos(ang) * radius;
      const by = n === 1 ? Math.max(pad, Math.min(c.h-bottomPad,c.y - 52)) : cy + Math.sin(ang) * radius;
      b.style.left = bx + 'px';
      b.style.top = by + 'px';
    });
  }
  function actionCost(c) {
    return [c.ap && c.ap+'A', c.gold && c.gold+'金'].filter(Boolean).join('·') || '免费';
  }
  function choiceItem(type,icon,short,detail,choices) {
    const p = G.current;
    for (const choice of choices) choice.err = E.check(G,p,choice.action);
    const disabled = choices.every(x=>x.err);
    return {type,icon,short,choices,disabled,cls:disabled?'bad':'choice',
      cost:actionCost(E.costOf(G,p,choices[0].action)), detail:disabled ? choices[0].err : detail};
  }
  function showRadialChoices(item,p,id) {
    const box = $('#radialMenu');
    box.innerHTML = `<div class="radial-choices">
      <header><button type="button" class="ghost" data-back>‹ 返回</button><b>${RMAP[id].short} · ${item.short}</b></header>
      <p>${escapeHtml(item.detail)} · ${item.cost.replace('A',' AP')}</p>
      ${item.choices.map((x,i)=>`<button type="button" class="ghost" data-choice="${i}" ${x.err?'disabled':''}>
        ${x.label}${x.err || x.detail ? '<small>'+escapeHtml(x.err || x.detail)+'</small>' : ''}</button>`).join('')}
    </div>`;
    positionRadialMenu();
    if (window.GameTutorial) window.GameTutorial.schedulePosition();
    box.querySelector('[data-back]').onclick = renderRadialMenu;
    box.querySelectorAll('[data-choice]').forEach(btn => {
      btn.onclick = () => {
        if (sel !== id || G.current !== p || !humanTurn()) return;
        const a = item.choices[btn.dataset.choice].action;
        const err = E.check(G,p,a);
        if (err) { toast(err,'warn'); return renderRadialMenu(); }
        renderRadialMenu();
        if (a.type === 'peace') humanDiploRequest('peace',a.to,id);
        else if (a.type === 'blocCall') humanBlocCall(id,a.mode);
        else humanAct(a.type,id,a.dir,a.to,a.posture);
      };
    });
  }
  function renderRadialMenu() {
    const box = $('#radialMenu');
    if (!box) return;
    if (!G || !sel || !graph || !graph.idSet.has(sel) || !humanTurn() || G.phase === 'over' || G.surrender || G.allianceOffer || G.diploOffer) {
      return closeRadialMenu();
    }
    const p = G.current;
    const o = G.owner[sel];
    let items = [];
    if (G.phase === 'pick') {
      const err = E.capitalCheck(G, p, sel);
      items.push({ type: 'pick', icon: '★', short: '定都', cost: '免费', cls: err ? 'bad' : 'good', disabled: !!err, detail: err || `设为${onlineLabel(p)}首都（初始防御 ${G.rules.capitalLevel}，每回合 +${G.rules.capitalIncome} 金）` });
    } else if (G.mustChoose === p) {
      const can = o === p;
      const initial = !!(G.players[p] && G.players[p].initialCapital);
      items.push({ type: 'relocate', icon: '★', short: initial ? '定都' : '迁都', cost: '免费', cls: can ? 'good' : 'bad', disabled: !can, detail: can ? '点击将此城设为首都（免费）' : '必须选择己方地区' });
    } else {
      const types = !o ? ['expand'] : o === p ? (G.rules.city ? ['commerce', 'transport', 'fort', 'fortress'] : ['build']) : (openInfo() ? ['attack'] : ['attack', 'scout']);
      if (G.rules.industry && o === p) types.push('industry');
      if (G.rules.railRepair && o === p) types.push('repair');
      if (G.rules.mobilize && o === p) types.push('mobilize');
      for (const type of types) items.push(radialAction(type,p,sel));
      const r = RMAP[sel];
      if (o === p && G.rules.city && !G.fac[sel].dir) {
        const choices = Object.entries(E.DIR_NAME).map(([dir,label]) => ({
          action:{type:'develop',id:sel,dir}, label, detail:DEV_TIP[dir]
        }));
        items.push(choiceItem('develop','↗','发展','选择发展方向，每城仅一次',choices));
      }
      if (o === p && G.rules.rail && G.rules.city) {
        const targets = E.buildRailTargets(G, p, sel);
        if (targets.length) {
          const built = E.customRailCount(G, p);
          const cap = G.rules.customRailCap ?? 6;
          const choices = targets.map((nb) => {
            const c = E.costOf(G, p, { type: 'buildRail', id: sel, to: nb });
            return {
              action: { type: 'buildRail', id: sel, to: nb },
              label: `连至 ${RMAP[nb].short}（${c.gold}金）`,
              detail: c.rough ? '山地/高原线路 · 2 AP ' + c.gold + ' 金' : '平原/丘陵线路 · 2 AP ' + c.gold + ' 金'
            };
          });
          items.push(choiceItem('buildRail', '🛤', '修铁路', `连接相邻己方城市（已建 ${built}/${cap} 段）`, choices));
        }
      }
      if (o === p && G.rules.theaters) {
        const curTh = E.theaterByHq(G, p, sel);
        if (curTh) {
          const choices = ['offense', 'defense', 'logistics', 'mobile'].map((pk) => ({
            action: { type: 'setTheaterPosture', id: sel, posture: pk },
            label: `${E.THEATER_POSTURE[pk].icon} 切换为「${E.THEATER_POSTURE[pk].name}」态势`,
            detail: E.THEATER_POSTURE[pk].desc
          }));
          choices.push({ action: { type: 'disbandTheater', id: sel }, label: '✕ 撤销战区司令部', detail: '免费撤销以便异地重设（重设仍需 1 AP + 6 金）' });
          items.push(choiceItem('theaterCmd', '🎖', '战区指挥', `${curTh.name}（当前：${E.THEATER_POSTURE[curTh.posture].icon}${E.THEATER_POSTURE[curTh.posture].name}）`, choices));
        } else {
          const errT = E.check(G, p, { type: 'buildTheater', id: sel });
          const cT = E.costOf(G, p, { type: 'buildTheater', id: sel });
          items.push({
            type: 'buildTheater', icon: '🎖', short: '设战区', cost: actionCost(cT),
            cls: errT ? 'bad' : 'choice', disabled: !!errT,
            detail: errT || `在此城设立「${r.short}战区」司令部（默认后勤态势，自动吸附周边己方城，自带 3 回合次级补给源；编制 ${E.playerTheaters(G, p).length}/${E.theaterCap(G, p)}）`
          });
        }
      }
      if (o === p && G.order.length >= 3) {
        const choices = [...new Set(graph.land[sel].map(n => G.owner[n]))]
          .filter(to => to && to !== p && !E.diploRequestInfo(G,p,'peace',to,sel).error)
          .map(to => ({action:{type:'peace',to,id:sel}, label:'向 '+onlineLabel(to)+' 求和'}));
        if (choices.length) items.push(choiceItem('peace','⚑','割地求和',
          '对方接受后割让'+r.short+'，停战 '+G.rules.peaceTruceRounds+' 回合',choices));
      }
      if (o && o !== p && E.commandGroup(G,p)?.leader === p) {
        const choices = ['attack','gold'].map(mode => ({
          action:{type:'blocCall',id:sel,mode}, label:mode === 'attack' ? '强攻' : '协饷',
          detail:mode === 'attack' ? '成员进攻此城时攻击 +1' : '成员进攻此城时少花 2 金'
        }));
        items.push(choiceItem('blocCall','⚐','召集令','立即生效，持续至下一回合结束',choices));
      }
    }
    if (!items.length) return closeRadialMenu();
    if (radialCloseTimer) { clearTimeout(radialCloseTimer); radialCloseTimer = 0; }
    box.classList.remove('closing', 'hidden');
    box.innerHTML = `<div class="radial-ring"></div>` +
      items.map((it, i) => `<button type="button" class="radial-btn ${it.cls}" style="--i:${i}" data-ract="${it.type}" ${it.disabled ? 'disabled' : ''} data-detail="${escapeHtml(it.detail)}" data-label="${escapeHtml(it.short)}"><span class="ri">${it.icon}</span><span class="rn">${it.short}</span><span class="rc">${it.cost}</span></button>`).join('') +
      `<div id="radialTip" class="radial-tip hidden"></div>`;
    positionRadialMenu();
    const tipEl = $('#radialTip');
    box.querySelectorAll('.radial-btn').forEach((b) => {
      b.onclick = (e) => {
        e.stopPropagation();
        const t = b.dataset.ract;
        const item = items.find(x=>x.type === t);
        if (item.choices) return showRadialChoices(item,p,sel);
        if (t === 'pick') humanPick(sel);
        else if (t === 'relocate') humanRelocate(sel);
        else humanAct(t, sel);
      };
      b.onmouseenter = () => {
        if (!tipEl || !radialCenter) return;
        tipEl.innerHTML = `<b>${escapeHtml(b.dataset.label)}</b><br>${escapeHtml(b.dataset.detail)}`;
        tipEl.classList.remove('hidden');
        const tx = Math.max(12, Math.min(radialCenter.w - 300, radialCenter.x - 100));
        const ty = radialCenter.y + radialCenter.radius + 36 > radialCenter.h - 70
          ? Math.max(12, radialCenter.y - radialCenter.radius - 82)
          : radialCenter.y + radialCenter.radius + 34;
        tipEl.style.left = tx + 'px';
        tipEl.style.top = ty + 'px';
      };
      b.onmouseleave = () => { if (tipEl) tipEl.classList.add('hidden'); };
    });
    if (window.GameTutorial) window.GameTutorial.schedulePosition();
  }
  function renderLog() {
    const box = $('#log'); if (!G) { box.innerHTML = ''; return; }
    const v = viewer();
    const focus = v || G.order.find((p) => ctrl[p] === 'human') || G.current;
    const focusNames = focus ? Array.from(new Set([E.PNAME[focus], onlineLabel(focus), onlineNick(focus), onlineFactionName(focus)].filter(Boolean))) : [];
    const btnMine = $('#btnLogMine');
    if (btnMine) btnMine.classList.toggle('on', logMineOnly);
    let h = '';
    const sliceLen = logMineOnly ? 450 : 100;
    const start = Math.max(0, G.log.length - sliceLen);
    const items = [];
    for (let i = start; i < G.log.length; i++) {
      const e = G.log[i];
      if (e.only && v && e.only !== v) continue;
      if (logMineOnly && focus) {
        const rel = e.only === focus || focusNames.some((nm) => e.text.includes(nm)) || /^对局开始|^剧本 |获胜|平局/.test(e.text);
        if (!rel) continue;
      }
      items.push(e);
    }
    const shown = items.length > 100 ? items.slice(-100) : items;
    for (const e of shown) {
      let cls = e.only ? 'pv' : /^第 \d+ 回合/.test(e.text) ? 'sys' : '';
      if (/战时缴获|攻陷了.*首都|获胜/.test(e.text)) cls = 'loot';
      else if (/进攻 .* 成功/.test(e.text)) cls = 'win';
      else if (/进攻 .* 失败|中断/.test(e.text)) cls = 'fail';
      h += `<div class="${cls}"><span class="rd">R${e.round}</span>${escapeHtml(onlineLogText(e.text))}</div>`;
    }
    if (!h && logMineOnly) h = '<div class="hint">暂无与我方相关的战报</div>';
    box.innerHTML = h; box.scrollTop = box.scrollHeight;
  }

  // ------------------------------------------------------------------ 提示
  function toast() { /* 左下角提示已移除，信息统一看右下角战报 */ }
  function flash(id, cls) {
    const el = els[id]; if (!el) return;
    el.classList.add(cls); setTimeout(() => { el.classList.remove(cls); }, 1900);
  }

  // ------------------------------------------------------------------ 玩家输入
  function selectRegion(id) { hideTip(); sel = (id && sel === id) ? null : id; render(); }

  function humanPick(id) {
    if (!humanTurn()) return;
    if (online.active) return onlineSend({ type: 'pick', id });
    const r = E.pickCapital(G, G.current, id);
    if (!r.ok) return toast(r.msg, 'warn');
    sel = null; saveLocalGame(); render(); tick();
  }
  function humanRelocate(id) {
    if (!humanTurn()) return;
    if (online.active) return onlineSend({ type: 'relocate', id });
    const initial = !!(G.players[G.current] && G.players[G.current].initialCapital);
    const r = E.chooseCapital(G, G.current, id);
    if (!r.ok) return toast(r.msg, 'warn');
    toast((initial ? '已定都 ' : '已迁都 ') + RMAP[id].short, 'good'); saveLocalGame(); render(); tick();
  }
  function humanRally() {
    if (!humanTurn()) return;
    if (online.active) return onlineSend({ type: 'action', action: { type: 'rally' } });
    const r = E.perform(G, G.current, { type: 'rally' });
    if (!r.ok) return toast(r.msg, 'warn');
    toast(`征调成功：花 ${r.gold} 金币 → +1 AP`, 'good');
    saveLocalGame(); render();
  }
  function humanPrepare() {
    if (!humanTurn()) return;
    if (online.active) return onlineSend({ type: 'action', action: { type: 'prepare' } });
    const r = E.perform(G, G.current, { type: 'prepare' });
    if (!r.ok) return toast(r.msg, 'warn');
    toast(`整军备战：战备攻势 +${r.prep}/${G.rules.prepareMax ?? 3}（攻克后消耗）`, 'good');
    if (r.autoEnd) { const e = E.endPhase(G, G.current); if (!e.ok) toast(e.msg, 'warn'); }
    saveLocalGame(); render(); tick();
  }
  function humanAct(type, id, dir, to, posture) {
    if (!humanTurn()) return;
    if (online.active) return onlineSend({ type: 'action', action: { type, id, dir, to, posture } });
    const p = G.current;
    const r = E.perform(G, p, { type, id, dir, to, posture });
    if (!r.ok) return toast(r.msg, 'warn');
    reportResult(p, r);
    saveLocalGame();
    render();
    if (G.phase === 'over') return showGameOver();
    if (r.autoEnd) setTimeout(() => humanEnd(true), 900);
  }
  function reportResult(p, r) {
    if (r.type === 'rally') { toast(`${PN[p]}花 ${r.gold} 金币征调 +1 AP`, ''); return; }
    if (r.type === 'prepare') { toast(`${PN[p]}整军备战：战备攻势 +${r.prep}`, ''); return; }
    if (r.type === 'expand') flash(r.id, 'flash-capture');
    if (r.type === 'attack') flash(r.id, r.battle && r.battle.win ? 'flash-capture' : 'flash-repel');
  }
  function pendingLocalSurrenderVoter() {
    const req = G && G.surrender;
    if (!req) return null;
    return G.order.find((p) => p !== req.by && ctrl[p] === 'human' && !Object.prototype.hasOwnProperty.call(req.votes, p)) || null;
  }
  function humanSurrender() {
    if (!G || G.phase !== 'playing' || G.surrender || G.allianceOffer || G.diploOffer || !humanTurn()) return;
    if (online.active) return onlineSend({ type: 'surrender' });
    const r = E.requestSurrender(G, G.current);
    if (!r.ok) return;
    for (const q of [...G.order]) {
      if (G.surrender && q !== G.current && ctrl[q] === 'ai') E.voteSurrender(G, q, true);
    }
    render();
    if (G.phase === 'over') showGameOver();
    tick();
  }
  function humanSurrenderVote(accept) {
    if (!G || !G.surrender) return;
    if (online.active) { onlineSend({ type: 'surrender_vote', accept: !!accept }); return; }
    const voter = pendingLocalSurrenderVoter();
    if (!voter) return;
    const r = E.voteSurrender(G, voter, accept);
    if (!r.ok) return;
    render();
    if (G.phase === 'over') showGameOver();
    tick();
  }
  function humanSurrenderCancel() {
    if (!G || !G.surrender) return;
    if (online.active) { onlineSend({ type: 'surrender_cancel' }); return; }
    E.cancelSurrender(G, G.surrender.by);
    render();
  }
  function syncSurrenderModal() {
    const modal = $('#surrenderModal');
    if (!modal) return;
    if (!G || G.phase !== 'playing' || !G.surrender) { modal.classList.add('hidden'); return; }
    const req = G.surrender;
    const me = online.active ? online.you : null;
    const voter = online.active
      ? (me !== req.by && G.order.includes(me) && !Object.prototype.hasOwnProperty.call(req.votes, me) ? me : null)
      : pendingLocalSurrenderVoter();
    const canCancel = online.active ? me === req.by : req.by === G.current;
    $('#surrenderText').textContent = online.active
      ? (me === req.by ? '你是发起者，等待其他玩家确认。' : voter ? `${onlineLabel(req.by)} 请求投降，请确认是否接受。` : '已投票，等待其他玩家确认。')
      : (voter ? `请 ${onlineLabel(voter)} 确认是否接受 ${onlineLabel(req.by)} 的投降。` : '等待其他玩家确认。');
    $('#surrenderVotes').innerHTML = G.order.filter((p) => p !== req.by).map((p) => {
      const known = Object.prototype.hasOwnProperty.call(req.votes, p);
      const cls = !known ? 'vote-wait' : req.votes[p] ? 'vote-yes' : 'vote-no';
      return `<div class="vote-row"><span>${onlineLabel(p)}</span><span class="${cls}">${!known ? '等待确认' : req.votes[p] ? '已接受' : '已拒绝'}</span></div>`;
    }).join('');
    $('#btnSurrenderAccept').classList.toggle('hidden', !voter);
    $('#btnSurrenderReject').classList.toggle('hidden', !voter);
    $('#btnSurrenderCancel').classList.toggle('hidden', !canCancel);
    modal.classList.remove('hidden');
  }
  function syncSurrenderButton() {
    const btn = $('#btnSurrender');
    if (!btn) return;
    const can = !!(G && G.phase === 'playing' && humanTurn() && !G.surrender && !G.allianceOffer && !G.mustChoose);
    btn.disabled = !can;
    btn.title = can ? '发起投降表决；其他玩家确认后退出并清除领土（最后两方结算时保留终局色块供查看）'
      : G && G.surrender ? '投降表决进行中'
        : G && (G.allianceOffer || G.diploOffer) ? '外交请求等待回应'
        : G && G.mustChoose ? '请先选择首都'
          : '只有在你的行动阶段才能发起投降';
  }
  function resolveAiAllianceTarget() {
    if (!G || online.active || !G.allianceOffer) return;
    const to = G.allianceOffer.to;
    if (ctrl[to] !== 'ai') return;
    const accept = AIx.acceptAlliance ? AIx.acceptAlliance(G, to, G.allianceOffer.by) : true;
    E.respondAlliance(G, to, accept);
  }
  function humanAllianceRequest(to) {
    if (!G || G.phase !== 'playing' || G.surrender || G.allianceOffer || G.diploOffer || !humanTurn()) return;
    if (online.active) { onlineSend({ type: 'alliance_request', to }); return; }
    const r = E.perform(G, G.current, { type: 'alliance', to });
    if (!r.ok) return toast(r.msg, 'warn');
    resolveAiAllianceTarget();
    saveLocalGame();
    render();
    tick();
  }
  function humanAllianceRespond(accept) {
    if (!G || (!G.allianceOffer && !G.diploOffer)) return;
    if (G.diploOffer) {
      if (online.active) { onlineSend({ type: 'diplo_response', accept: !!accept }); return; }
      const target = G.diploOffer.to;
      if (ctrl[target] !== 'human') return;
      const r = E.respondDiplo(G, target, accept);
      if (!r.ok) return;
      saveLocalGame(); render(); tick();
      return;
    }
    if (online.active) { onlineSend({ type: 'alliance_response', accept: !!accept }); return; }
    const target = G.allianceOffer.to;
    if (ctrl[target] !== 'human') return;
    const r = E.respondAlliance(G, target, accept);
    if (!r.ok) return;
    saveLocalGame();
    render();
    tick();
  }
  function humanBreakAlliance() {
    if (!G || G.phase !== 'playing' || !humanTurn()) return;
    if (online.active) { onlineSend({ type: 'alliance_break' }); return; }
    const r = E.perform(G, G.current, { type: 'breakAlliance' });
    if (!r.ok) return;
    saveLocalGame();
    render();
    tick();
  }
  function humanTransferLeader(to) {
    if (!G || G.phase !== 'playing' || !humanTurn() || !to) return;
    if (online.active) { onlineSend({ type: 'action', action: { type: 'blocLeader', to } }); return; }
    const r = E.perform(G, G.current, { type: 'blocLeader', to });
    if (!r.ok) return toast(r.msg, 'warn');
    saveLocalGame();
    render();
    tick();
  }
  function humanBlocCall(id, mode) {
    if (!G || G.phase !== 'playing' || !humanTurn() || !id) return;
    if (online.active) { onlineSend({ type: 'action', action: { type: 'blocCall', id, mode } }); return; }
    const r = E.perform(G, G.current, { type: 'blocCall', id, mode });
    if (!r.ok) return toast(r.msg, 'warn');
    saveLocalGame();
    render();
    tick();
  }
  function humanCancelAlliance() {
    if (!G) return;
    if (G.diploOffer) {
      if (online.active) { onlineSend({ type: 'diplo_cancel' }); return; }
      E.cancelDiplo(G, G.diploOffer.by);
      render();
      return;
    }
    if (!G.allianceOffer) return;
    if (online.active) { onlineSend({ type: 'alliance_cancel' }); return; }
    E.cancelAlliance(G, G.allianceOffer.by);
    render();
  }
  function humanDiploRequest(kind, to, id, res) {
    if (!G || G.phase !== 'playing' || !humanTurn() || !to) return;
    if (online.active) { onlineSend({ type: 'action', action: { type: kind, to, id, res } }); return; }
    const r = E.perform(G, G.current, { type: kind, to, id, res });
    if (!r.ok) return toast(r.msg, 'warn');
    resolveAiDiploTarget();
    saveLocalGame();
    render();
    tick();
  }
  function resolveAiDiploTarget() {
    if (!G || online.active || !G.diploOffer) return;
    const to = G.diploOffer.to;
    if (ctrl[to] !== 'ai') return;
    const accept = AIx.acceptDiplo ? AIx.acceptDiplo(G, to) : true;
    E.respondDiplo(G, to, accept);
  }
  function humanBreakVassal() {
    if (!G || G.phase !== 'playing' || !humanTurn()) return;
    if (online.active) { onlineSend({ type: 'action', action: { type: 'breakVassal' } }); return; }
    const r = E.perform(G, G.current, { type: 'breakVassal' });
    if (!r.ok) return toast(r.msg, 'warn');
    saveLocalGame();
    render();
    tick();
  }
  function humanBreakMarriage() {
    if (!G || G.phase !== 'playing' || !humanTurn()) return;
    if (online.active) { onlineSend({ type: 'action', action: { type: 'breakMarriage' } }); return; }
    const r = E.perform(G, G.current, { type: 'breakMarriage' });
    if (!r.ok) return toast(r.msg, 'warn');
    saveLocalGame();
    render();
    tick();
  }
  function syncAllianceModal() {
    const modal = $('#allianceModal');
    if (!modal) return;
    if (!G || G.phase !== 'playing' || G.surrender || (!G.allianceOffer && !G.diploOffer)) { modal.classList.add('hidden'); return; }
    const req = G.diploOffer || G.allianceOffer;
    const isTarget = online.active ? online.you === req.to : ctrl[req.to] === 'human';
    if (!isTarget) { modal.classList.add('hidden'); return; }
    let text;
    let title;
    if (G.diploOffer) {
      const kind = G.diploOffer.kind;
      if (kind === 'vassal') {
        title = '称臣请求';
        text = `${onlineLabel(req.by)} 请求向你称臣，成为你的附庸。`;
      } else if (kind === 'peace') {
        title = '割地求和';
        text = `${onlineLabel(req.by)} 请求割让${RMAP[req.city].short}求和，换取 ${G.rules.peaceTruceRounds ?? 5} 回合停战。`;
      } else {
        title = '和亲请求';
        text = `${onlineLabel(req.by)} 请求与你和亲，双方 ${G.rules.marriageRounds ?? 8} 回合互不侵犯并每回合 +${G.rules.marriageIncome ?? 2} 金；共享${E.RES_NAME[req.res || 'energy']}资源。`;
      }
    } else {
      const role = req.role || 'found';
      const join = E.allianceJoinCost(G);
      title = role === 'invite' ? '联盟邀请' : role === 'join' ? '入盟申请' : '结盟请求';
      text = role === 'invite'
        ? `${onlineLabel(req.by)} 邀请你加入联盟，接受需支付 ${join.gold} 金。`
        : role === 'join'
          ? `${onlineLabel(req.by)} 申请加入你的联盟，是否接受？`
          : `${onlineLabel(req.by)} 请求与你结盟，接受需支付 ${join.gold} 金。`;
    }
    const titleEl = $('#allianceTitle');
    if (titleEl) titleEl.textContent = title;
    $('#allianceText').textContent = text;
    modal.classList.remove('hidden');
  }
  // 外交对象独立于城市选择。旁观和等待回合时只读。
  let dipFocus = null;
  const dipCard = $('#dipCard');
  function dipSide() {
    const local = online.active ? online.you : humanTurn() ? G.current : viewer();
    return G.order.includes(local) ? local : G.current;
  }
  function closeDipCard() {
    dipFocus = null;
    dipCard.classList.add('hidden');
    dipCard.innerHTML = '';
    $('#epochBoard [aria-expanded="true"]')?.setAttribute('aria-expanded','false');
    if ($('#dipTarget')) $('#dipTarget').value = '';
    if (window.GameTutorial) window.GameTutorial.schedulePosition();
  }
  function positionDipCard() {
    if (!dipFocus) return;
    const row = $('#epochBoard [aria-expanded="true"]');
    const board = $('#epochBoard').getBoundingClientRect();
    const fromMap = dipFocus.map && row && board.width && board.right + dipCard.offsetWidth + 20 < innerWidth;
    const anchor = dipFocus.map ? row : $('#dipTarget');
    if (!anchor) return;
    const r = anchor.getBoundingClientRect();
    const left = fromMap ? board.right + 10 : r.left - dipCard.offsetWidth - 16;
    const limit = innerHeight - dipCard.offsetHeight - 10;
    dipCard.style.left = Math.max(10,Math.min(innerWidth-dipCard.offsetWidth-10,left))+'px';
    dipCard.style.top = Math.max(10,Math.min(limit,r.top-12))+'px';
  }
  function chooseDipTarget(to,map) {
    if ((map && dipFocus?.to === to) || !to) return closeDipCard();
    closeDipCard();
    dipFocus = {p:dipSide(),to,map};
    renderDiplomacy();
    dipCard.scrollTop = 0;
    if (window.GameTutorial) window.GameTutorial.sync();
  }
  document.addEventListener('pointerdown',e => {
    if (dipFocus && !e.target.closest('#dipCard,#epochBoard,#dipTarget')) closeDipCard();
  },true);
  window.addEventListener('resize',positionDipCard);
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(positionDipCard).observe(dipCard);
  $('#epochBoard').addEventListener('scroll',positionDipCard);
  $('#sideScroll').addEventListener('scroll',positionDipCard);
  $('#epochBoard').addEventListener('click',e => {
    const row = e.target.closest('[data-epoch]');
    if (row && !row.disabled) chooseDipTarget(row.dataset.epoch,true);
  });

  function dipRelations(p,to) {
    const bloc = E.findBloc(G,to), suz = E.vassalOf(G,to);
    const group = E.victoryGroup(G,to);
    const links = [];
    if (group) links.push(group.name + (group.members.includes(p) ? ' · 共同胜利' : ''));
    if (bloc) links.push(bloc.leader === to ? '盟主 · ' + bloc.members.length + ' 方' : '盟主 ' + onlineLabel(bloc.leader));
    let allyTag = null;
    if (E.isAllied(G,p,to)) {
      const t = allyTierInfo(p, to);
      allyTag = { text: t.name, tip: t.tip, cls: 'ally-tier ' + t.cls };
    }
    const followers = G.order.filter(o => E.vassalOf(G,o) === to);
    if (followers.length) links.push('附庸 '+followers.length+' 方');
    let vassalTag = null;
    if (suz) {
      const vt = vassalTierInfo(to, suz);
      vassalTag = { text: suz === p ? `我方${vt.name}` : `${vt.name} · 宗主 ${onlineLabel(suz)}`, tip: vt.tip, cls: 'ally-tier ' + vt.cls };
    }
    if (E.vassalOf(G,p) === to) {
      const vt = vassalTierInfo(p, to);
      vassalTag = { text: `我方宗主（${vt.name}）`, tip: vt.tip, cls: 'ally-tier ' + vt.cls };
    }
    if (E.areLockedRivals(G,p,to)) links.push('对立阵营');
    const pact = E.activePact(G,p,to);
    if (pact) links.push((pact.type === 'peace' ? '停战' : '和亲' + (pact.res ? ' · 共享'+E.RES_NAME[pact.res] : '')) + '至第 '+pact.until+' 回合末');
    if (E.blockedPartner(G,p,to)) links.push('敌意过深，暂不可结盟、称臣或和亲');
    if (!links.length && !allyTag && !vassalTag) links.push('双方暂无盟约');
    const relation = (a,b,label) => {
      const n = E.opinion(G,a,b);
      return `<div><span>${label}</span><b class="${n < -15 ? 'cold' : n > 15 ? 'warm' : ''}">${E.attitude(n)} ${n > 0 ? '+' : ''}${n}</b></div>`;
    };
    const tagHtml = (allyTag ? `<span class="${allyTag.cls}" title="${escapeHtml(allyTag.tip)}">${allyTag.text}</span>` : '')
      + (vassalTag ? `<span class="${vassalTag.cls}" title="${escapeHtml(vassalTag.tip)}">${vassalTag.text}</span>` : '')
      + links.map(t=>'<span>'+t+'</span>').join('');
    return '<div class="dip-tags">' + tagHtml + '</div>' +
      (G.foreign ? '<div class="attitudes">'+relation(p,to,'我方对其')+relation(to,p,'对方对我')+'</div>' : '');
  }

  function showDipCard(p,to) {
    const bloc = E.findBloc(G,p), allied = E.isAllied(G,p,to);
    const target = G.players[to], cap = RMAP[target.capital];
    const readOnly = !humanTurn() || G.current !== p || G.surrender || G.allianceOffer || G.diploOffer;
    const resource = $('#marriageRes')?.value || 'energy';
    const previous = $('#peaceCity')?.value;
    let h = `<header><button type="button" aria-label="关闭外交" class="ghost" id="closeDip">×</button>
      <small>${onlineLabel(p)}　/　外交</small><h3 id="dipName">${onlineLabel(to)}</h3>
      <div>首都 ${cap?.short || '待定'}　领土 ${E.territory(G,to)}${G.epoch ? '　世祚 '+G.epoch[to] : ''}</div></header>`;
    h += dipRelations(p,to);
    const peers = E.findBloc(G,to)?.members.filter(o => o !== to) || [];
    const subjects = G.order.filter(o => E.vassalOf(G,o) === to);
    const treaties = (G.pacts || []).filter(x => x.until >= G.round && [x.a,x.b].includes(to) && ![x.a,x.b].includes(p));
    const ties = [];
    if (peers.length) ties.push('盟友 · '+peers.map(onlineLabel).join('、'));
    if (subjects.length) ties.push('附庸 · '+subjects.map(onlineLabel).join('、'));
    for (const x of treaties) ties.push((x.type === 'peace' ? '停战' : '和亲')+' · '+onlineLabel(x.a===to ? x.b : x.a)+' 至第 '+x.until+' 回合');
    if (ties.length) h += '<details><summary>查看对方的外交关系</summary>'+ties.join('<br>')+'</details>';
    const button = (type,label,help='',id) => {
      const a = {type,to,id,res:type === 'marriage' ? resource : undefined};
      const err = E.check(G,p,a), c = E.costOf(G,p,a);
      const price = [c?.ap && c.ap+' AP',c?.gold && c.gold+' 金'].filter(Boolean).join(' + ');
      return `<button class="ghost dip-action" data-treaty="${type}" ${err ? 'disabled' : ''}>
        <span>${label}<b>${price}</b></span>${err || help ? '<small>'+escapeHtml(err || help)+'</small>' : ''}</button>`;
    };
    if (readOnly) h += '<p class="dip-note">当前仅可查看关系</p>';
    else {
      if (G.foreign) h += '<div class="dip-pair">'+button('envoy','遣使','对方好感 +8')+button('aid','援助','对方好感 +12')+'</div>';
      if (allied && bloc.leader === p) h += button('blocLeader','让位给'+onlineLabel(to));
      if (E.vassalOf(G,p) === to) h += button('breakVassal','叛离独立');
      if (!allied && !E.vassalOf(G,p) && !E.vassalOf(G,to)) {
        const info = E.allianceRequestInfo(G,p,to);
        if (!bloc || bloc.leader === p && !E.findBloc(G,to)) {
          h += button('alliance',bloc ? '邀请入盟' : E.findBloc(G,to) ? '申请入盟' : '建立联盟',
            info.role === 'join' ? '加入对方所在联盟' : '互不攻击，盟主可发召集令');
        }
        if (!bloc) h += button('vassal','向对方称臣','受其保护，每回合缴纳贡赋');
        if (!G.storyMeta?.noMarriage && !E.activePact(G,p,to,'marriage')) {
          const can = !E.diploRequestInfo(G,p,'marriage',to,null).error;
          h += '<div class="dip-deal">'+button('marriage','和亲',G.rules.marriageRounds+' 回合互不侵犯，双方每回合 +'+G.rules.marriageIncome+' 金');
          if (can) h += '<label>共享资源<select id="marriageRes">'+Object.keys(E.RES_NAME).map(r =>
            '<option value="'+r+'" '+(r===resource?'selected':'')+'>'+E.RES_ICON[r]+E.RES_NAME[r]+'</option>').join('')+'</select></label>';
          h += '</div>';
        }
        const cities = E.ownedIds(G,p).filter(id => !E.diploRequestInfo(G,p,'peace',to,id).error);
        if (cities.length) {
          h += '<div class="dip-deal"><label>割让边城<select id="peaceCity"><option value="">请选择城市</option>'+
            cities.map(id=>'<option value="'+id+'" '+(id===previous?'selected':'')+'>'+RMAP[id].short+'</option>').join('')+
            '</select></label><div id="peaceRequest"></div></div>';
        }
      }
      if (E.activePact(G,p,to,'marriage')) h += button('breakMarriage','解除和亲',G.rules.story ? '损失 '+G.rules.marriageBreakEpoch+' 世祚' : '');
      if (!h.includes('data-treaty=')) h += '<p class="dip-note">当前没有可发起的双边行动</p>';
    }
    if (G.foreign) h += '<details><summary>关系与借道规则</summary>每回合可遣使或援助一次。盟友双方好感达到 16 可借道补给，达到 41 可沿连续补给陆路出击。穿过 1–2 座盟城免费，3–5 座加收 4 金。任一方好感 ≤ −60 或仇恨 ≥ 8 时无法结盟、称臣或和亲。</details>';
    mountDipCard(to,h);
    const city = $('#peaceCity');
    if (city) {
      city.onchange = () => {
        $('#peaceRequest').innerHTML = city.value ? button('peace','割让'+RMAP[city.value].short+'求和','停战 '+G.rules.peaceTruceRounds+' 回合',city.value) : '';
        positionDipCard();
      };
      city.onchange();
    }
    dipCard.onclick = e => {
      if (e.target.closest('#closeDip')) return closeDipCard();
      const btn = e.target.closest('[data-treaty]');
      if (!btn || btn.disabled || !humanTurn() || G.current !== p) return;
      const type = btn.dataset.treaty;
      if (type === 'alliance') return humanAllianceRequest(to);
      if (type === 'blocLeader') return humanTransferLeader(to);
      if (type === 'breakVassal') return humanBreakVassal();
      if (type === 'breakMarriage') return humanBreakMarriage();
      if (type === 'envoy' || type === 'aid') return sendAudience(type,to);
      humanDiploRequest(type,to,type === 'peace' ? city.value : null,type === 'marriage' ? $('#marriageRes')?.value : undefined);
    };
    positionDipCard();
  }
  function sendAudience(type,to) {
    if (!humanTurn()) return;
    const action = {type,to};
    if (online.active) return onlineSend({type:'action',action});
    const result = E.perform(G,G.current,action);
    if (!result.ok) return toast(result.msg,'warn');
    saveLocalGame();
    render();
    tick();
  }
  function mountDipCard(to,h) {
    const dot = $('#epochBoard [data-epoch="'+to+'"] .edot');
    dipCard.style.setProperty('--dip-color', dot ? getComputedStyle(dot).backgroundColor : 'var(--gold)');
    dipCard.innerHTML = h;
    dipCard.classList.remove('hidden');
  }
  function renderDiplomacy() {
    const box = $('#diplomacy');
    if (!G || G.phase !== 'playing' || G.order.length < 3) {
      closeDipCard();
      box.classList.add('hidden');
      box.innerHTML = '';
      return;
    }
    const p = dipSide(), bloc = E.findBloc(G,p), suz = E.vassalOf(G,p);
    if (dipFocus && (dipFocus.p !== p || !G.order.includes(dipFocus.to))) closeDipCard();
    const story = G.rules.story;
    const request = G.diploOffer || G.allianceOffer;
    box.classList.toggle('hidden',story);
    if (story) box.innerHTML = '';
    if (dipFocus) {
      $('#epochBoard [data-epoch="'+dipFocus.to+'"]')?.setAttribute('aria-expanded','true');
      if (dipFocus.to !== p) showDipCard(p,dipFocus.to);
    }
    if (story && dipFocus?.to !== p) return;
    let h = story ? '<header><button type="button" aria-label="关闭外交" class="ghost" id="closeDip">×</button><small>本方外交</small><h3 id="dipName">'+onlineLabel(p)+'</h3></header>' :
      '<h4>外交 / 联盟</h4><select id="dipTarget" aria-label="选择外交势力"><option value="">选择外交势力…</option>'+
      G.order.filter(o=>o!==p).map(o=>'<option value="'+o+'" '+(dipFocus?.to===o?'selected':'')+'>'+onlineLabel(o)+'</option>').join('')+'</select>';
    if (story && !bloc && !suz) h += '<div class="dip-note">当前独立，尚未结盟。点击其他势力可发起外交。</div>';
    if (request) {
      const kind = {vassal:'称臣',peace:'割地求和',marriage:'和亲'}[request.kind] || '结盟';
      h += '<div class="dip-note">'+onlineLabel(request.by)+' 向 '+onlineLabel(request.to)+' 请求'+kind+'，等待回应。</div>';
      if (humanTurn() && request.by === p) h += '<button id="btnAllianceCancel" class="ghost">取消请求（不退款）</button>';
    }
    if (bloc) {
      h += '<div class="dip-note">盟主 '+onlineLabel(bloc.leader)+' · '+bloc.members.length+' 方同盟</div>';
      if (humanTurn() && !request) {
        const err = E.check(G,p,{type:'breakAlliance'});
        h += '<div class="dip-row"><button id="btnBreakAlliance" class="ghost" '+(err?'disabled':'')+'>退出联盟 · '+G.rules.betrayalCost+' 金</button></div>';
        if (err) h += '<div class="dip-note">'+escapeHtml(err)+'</div>';
      }
    }
    if (suz) {
      h += '<div class="dip-note">'+E.bond(G,p)+'附庸 · 宗主 '+onlineLabel(suz)+' · 贡赋 '+Math.round(E.taxRate(G,p)*100)+'%<br>'+E.independenceHint(G,p)+'</div>';
      if (humanTurn() && !request) {
        const err = E.check(G,p,{type:'breakVassal'});
        h += '<div class="dip-row"><button id="btnBreakVassal" class="ghost" '+(err?'disabled':'')+'>叛离独立 · '+G.rules.vassalIndependenceCost+' 金</button></div>';
      }
    }
    const call = E.activeBlocCall(G,p);
    if (call) h += '<div class="dip-note">召集令 · '+RMAP[call.target].short+(call.mode==='attack'?' 攻击 +1':' 军费 −2 金')+'，至第 '+call.throughRound+' 回合末</div>';
    else if (E.commandGroup(G,p)?.leader === p) h += '<div class="dip-note">选中地图上的敌城可发布召集令。</div>';
    if (story) {
      mountDipCard(p,h);
      positionDipCard();
      dipCard.onclick = null;
      $('#closeDip').onclick = closeDipCard;
    } else {
      box.innerHTML = h;
      $('#dipTarget').onchange = e => chooseDipTarget(e.target.value,false);
    }
    if ($('#btnAllianceCancel')) $('#btnAllianceCancel').onclick = humanCancelAlliance;
    if ($('#btnBreakAlliance')) $('#btnBreakAlliance').onclick = humanBreakAlliance;
    if ($('#btnBreakVassal')) $('#btnBreakVassal').onclick = humanBreakVassal;
  }
  function campaignBoard(final = false) {
    const pol = G.politics;
    if (!pol) return '';
    const parts = [];
    for (const g of pol.groups) {
      if (g.victoryMode === 'shared') {
        parts.push('<b>' + escapeHtml(g.name) + ' · 共赢</b> ' + g.members.map(p => onlineLabel(p)).join('、'));
      } else if (pol.ended[g.leader]) {
        const end = pol.ended[g.leader] + g.postwarTruce;
        parts.push(escapeHtml(g.name) + '已解散' + (end >= G.round ? '，停战至第' + end + '回合末' : ''));
      } else parts.push(escapeHtml(g.name) + ' · 战时同盟，战后停战' + g.postwarTruce + '回合');
    }
    if (G.rules.storyRoundLimit) {
      parts.push('<b>限时排名</b>　平均世祚40% · 领土30% · 重镇20% · 目标10%');
      parts.push(E.campaignStandings(G).map((r,i) =>
        '<div>#' + (i+1) + ' ' + (r.name ? escapeHtml(r.name) : onlineLabel(r.p)) + '　' + r.score.toFixed(2) + ' 分</div>').join(''));
    }
    const rows = Object.entries(pol.merit).sort((a,b) => b[1].points-a[1].points).map(([p,m]) => {
      const status = G.winners?.includes(p) ? '获胜' : G.recognized?.includes(p) ? '追认胜利' :
        pol.surrendered[p] ? '投降' : !G.order.includes(p) ? '出局' : final ? G.winner === 'draw' ? '平局' : '落败' : '在战';
      const honors = [];
      if (m.capitals) honors.push('克都');
      if (m.relief) honors.push('解围');
      if (m.calls) honors.push('应召');
      if (m.aid) honors.push('输饷');
      if (m.goals) honors.push('达标');
      const detail = '省会 ' + m.provinces + ' · 应召 ' + m.calls + ' · 解围 ' + m.relief +
        ' · 援助 +' + m.aid + ' · 目标 +' + m.goals*10 + ' · 失地失都 −' + m.losses;
      return '<tr><td><details><summary>' + onlineLabel(p) + '</summary>' + detail + '</details><small>' +
        honors.join(' · ') + '</small></td><td>' + m.cities + '</td><td>' + m.capitals +
        '</td><td><b>' + m.points + '</b></td><td>' + status + '</td></tr>';
    }).join('');
    parts.push('<b>个人战功</b>　点势力名查看明细');
    parts.push('<table class="go-table"><tr><th>势力</th><th>攻城</th><th>克都</th><th>战功</th><th>状态</th></tr>' + rows + '</table>');
    parts.push('首克敌城 +3，省会再 +3，首都再 +10，召集目标再 +5。为友军恢复补给每城 +5，阶段目标 +10，援助 +1～3（累计最多6）。首失原属城 −3，失都再 −10。');
    const body = '<div class="campaign-result">' + parts.join('<br>') + '</div>';
    return body;
  }
  $('#btnMerit').onclick = () => {
    $('#meritBody').innerHTML = campaignBoard(G.phase === 'over');
    $('#meritDialog').showModal();
  };
  function renderEpochBoard() {
    $('#btnMerit').classList.toggle('hidden', !G?.politics);
    if ($('#meritDialog').open) {
      if (!G?.politics || G.phase === 'over') $('#meritDialog').close();
      else $('#meritBody').innerHTML = campaignBoard();
    }
    const box = $('#epochBoard');
    if (!box) return;
    if (!G || !G.rules.story) { box.classList.add('hidden'); box.innerHTML = ''; return; }
    box.classList.remove('hidden');
    const interactive = G.phase === 'playing' && G.order.length >= 3;
    let h = interactive ? '<h5>世祚　·　点选外交</h5>' : '<h5>世祚</h5>';
    for (const p of Object.keys(G.players)) {
      const ep = Math.max(0, Math.min(100, G.epoch ? (G.epoch[p] ?? 0) : 0));
      const out = !!(G.players[p] && G.players[p].out);
      const enabled = interactive && !out;
      h += `<button type="button" data-epoch="${p}" ${enabled ? 'aria-controls="dipCard" aria-expanded="' + (dipFocus?.to === p) + '"' : 'disabled'} title="${onlineLabel(p)}" class="epoch-row ${p}${interactive && ctrl[p] === 'human' && p === dipSide() ? ' own-side' : ''}${out ? ' out' : ''}"><i class="edot"></i><span class="epoch-name">${onlineLabel(p)}</span><span class="epoch-track"><span class="epoch-fill" style="width:${ep}%"></span></span><span class="epoch-value">${G.epoch ? (G.epoch[p] ?? 0) : 0}</span></button>`;
    }
    const dom = storyDominance();
    if (dom) {
      h += `<div class="dominance-badge"><b>✦ 天命所归</b><span class="dominance-who">${onlineLabel(dom.who)}</span><small>连续 ${dom.streak} 回合主导 · 所有落后方每回合 −${dom.loss}（最高 −${dom.max}）且不能稳局</small></div>`;
    }
    const initialPlayers = Object.keys(G.players).length;
    const finalDuel = !G.rules.storyRoundLimit && G.order.length === 2
      && (initialPlayers >= 3 || G.round >= (G.rules.storyFinalDuelTwoStartRound ?? 50));
    const duelPending = !G.rules.storyRoundLimit && G.order.length === 2 && initialPlayers === 2 && !finalDuel;
    const lateExhaust = !G.rules.storyRoundLimit && G.order.length >= 3
      && G.round >= (G.rules.storyLateExhaustFrom ?? 50);
    h += '<div class="hint" style="margin-top:6px">金边＝原属重镇</div>'
      + (finalDuel ? '<div class="hint" style="margin-top:4px">终局消耗：双方每回合 −1 世祚，稳局回血失效。</div>'
        : duelPending ? `<div class="hint" style="margin-top:4px">纯双人对局：第 ${G.rules.storyFinalDuelTwoStartRound ?? 50} 回合起进入终局消耗。</div>`
          : lateExhaust ? `<div class="hint" style="margin-top:4px">天下疲敝：第 ${G.rules.storyLateExhaustFrom ?? 50} 回合起各方每回合 −1 世祚，稳局回血失效。</div>` : '');
    box.innerHTML = h;
  }
  function humanEnd(auto) {
    if (!G || G.phase !== 'playing' || !humanTurn()) return;
    if (G.surrender || G.allianceOffer || G.diploOffer) return;
    if (online.active) { onlineSend({ type: 'end' }); return; }
    const p = G.current;
    if (G.mustChoose) return;
    finishPhase(p);
  }
  /** 结束 p 的行动阶段，推进到下一方 / AI */
  function finishPhase(p) {
    if (online.active) return;
    const prevRound = G.round;
    E.endPhase(G, p);
    if (G.phase === 'over') { aiLastRenderAt = performance.now(); render(); return showGameOver(); }
    sel = null;
    if (G.round !== prevRound) toast(`第 ${prevRound} 回合结算完成`, '');
    const nextIsAi = ctrl[G.current] === 'ai';
    const fastSkip = aiSpeed === 'max' && !aiPaused && nextIsAi && !G.allianceOffer && !G.diploOffer && !G.surrender;
    if (!fastSkip || G.round !== prevRound) saveLocalGame();
    const now = performance.now();
    if (!fastSkip || now - aiLastRenderAt >= 45) {
      aiLastRenderAt = now;
      render();
    }
    tick();
    if (openInfo() && G.phase === 'playing') toast(`轮到${PN[G.current]}行动`, '');
  }

  // ------------------------------------------------------------------ AI 流程
  function tick() {
    clearTimeout(aiTimer);
    if (!G || online.active || aiPaused) return;
    if (G.phase !== 'pick' && G.phase !== 'playing') return;
    if (G.surrender || G.allianceOffer || G.diploOffer) return;
    const p = G.current;
    if (ctrl[p] !== 'ai') return;
    aiTimer = setTimeout(aiStep, aiDelay(G.phase === 'pick' ? 'pick' : 'step'));
  }
  function aiRenderOrThrottle() {
    const now = performance.now();
    if (aiSpeed !== 'max' || aiPaused || ctrl[G.current] !== 'ai' || G.allianceOffer || G.diploOffer || G.surrender || now - aiLastRenderAt >= 45) {
      aiLastRenderAt = now;
      render();
    }
  }
  function aiStep() {
    if (!G || aiPaused) return;
    const p = G.current;
    if (ctrl[p] !== 'ai') return;
    if (G.phase === 'pick') {
      const id = AIx.pickCapital(G, p);
      E.pickCapital(G, p, id); toast(`${PN[p]}（AI）选择首都 ${RMAP[id].short}`, ''); aiRenderOrThrottle(); return tick();
    }
    if (G.phase !== 'playing') return;
    if (G.mustChoose === p) { const id = AIx.relocateCapital(G, p); E.chooseCapital(G, p, id); aiRenderOrThrottle(); return tick(); }
    if (!G.allianceOffer && !G.diploOffer && !G.surrender && AIx.diploTarget) {
      const d = AIx.diploTarget(G, p, cfg.aiDifficulty);
      if (d) {
        const r = E.perform(G, p, d);
        if (r.ok) {
          resolveAiDiploTarget();
          aiRenderOrThrottle();
          if (G.phase === 'over') { render(); return showGameOver(); }
          if (G.diploOffer) { render(); return; }
          return tick();
        }
      }
    }
    if (!G.allianceOffer && !G.surrender && AIx.allianceTarget) {
      const to = AIx.allianceTarget(G, p);
      if (to) {
        const r = E.perform(G, p, { type: 'alliance', to });
        if (r.ok) {
          resolveAiAllianceTarget();
          aiRenderOrThrottle();
          if (G.phase === 'over') { render(); return showGameOver(); }
          if (G.allianceOffer) { render(); return; }
          return tick();
        }
      }
    }
    if (cfg.aiDifficulty === 'high' && !online.active && !aiWorkerBroken && typeof Worker !== 'undefined') {
      startHighAi(p, openInfo() || isEveMode(cfg.mode));
      return;
    }
    const a = AIx.chooseAction(G, p, undefined, cfg.aiDifficulty || 'low', openInfo() || isEveMode(cfg.mode));
    processAiAction(p, a);
  }
  function processAiAction(p, a) {
    if (!G || G.current !== p) return;
    if (!a || a.type === 'end') { finishPhase(p); return; }
    const r = E.perform(G, p, a);
    if (!r.ok) { finishPhase(p); return; }
    if (isEveMode(cfg.mode) || viewerSeesAction(p, a)) reportResult(p, r);
    if (G.phase === 'over') { render(); return showGameOver(); }
    aiRenderOrThrottle();
    if (r.autoEnd) {
      if (aiPaused) return;
      const d = aiDelay('end');
      if (d <= 0) { finishPhase(p); return; }
      aiTimer = setTimeout(() => finishPhase(p), d);
      return;
    }
    tick();
  }
  function viewerSeesAction(p, a) { const v = viewer(); return !v || v === p || a.type === 'expand' || a.type === 'attack'; }
  function cancelAiPending() {
    aiRequestId++;
    const had = aiPending;
    aiPending = null;
    if (had && aiWorker) { try { aiWorker.terminate(); } catch {} aiWorker = null; }
  }
  function getAiWorker() {
    if (aiWorkerBroken || typeof Worker === 'undefined') return null;
    if (!aiWorker) {
      try {
        aiWorker = new Worker('js/ai-worker.js');
        aiWorker.onmessage = onAiWorkerMessage;
        aiWorker.onerror = onAiWorkerError;
      } catch (err) {
        aiWorker = null; aiWorkerBroken = true;
        return null;
      }
    }
    return aiWorker;
  }
  function onAiWorkerMessage(ev) {
    const m = ev.data || {};
    if (!aiPending || m.id !== aiPending.id || m.id !== aiRequestId) return;
    const pending = aiPending;
    aiPending = null;
    if (!G || G !== pending.game || G.current !== pending.p) return;
    if (m.error) {
      aiWorkerBroken = true;
      if (aiWorker) { try { aiWorker.terminate(); } catch {} aiWorker = null; }
      processAiAction(pending.p, AIx.chooseAction(G, pending.p, undefined, 'high', pending.openInfo));
      return;
    }
    processAiAction(pending.p, m.action || { type: 'end' });
  }
  function onAiWorkerError() {
    aiWorkerBroken = true;
    const pending = aiPending;
    aiPending = null;
    if (aiWorker) { try { aiWorker.terminate(); } catch {} aiWorker = null; }
    if (pending && pending.id === aiRequestId && G && G === pending.game && G.current === pending.p) {
      processAiAction(pending.p, AIx.chooseAction(G, pending.p, undefined, 'high', pending.openInfo));
    }
  }
  function startHighAi(p, open) {
    if (aiPending) return;
    const worker = getAiWorker();
    if (!worker) {
      processAiAction(p, AIx.chooseAction(G, p, undefined, 'high', open));
      return;
    }
    const id = ++aiRequestId;
    const game = G;
    aiPending = { id, game, p, openInfo: open };
    try {
      const state = Object.assign({}, G);
      delete state.g; delete state._cache;
      state.log = []; state.events = [];
      worker.postMessage({ id, state, options: { sea: !!(G.g.opts && G.g.opts.sea), sar: !!(G.g.opts && G.g.opts.sar) }, p, openInfo: open });
    } catch (err) {
      aiPending = null;
      processAiAction(p, AIx.chooseAction(G, p, undefined, 'high', open));
    }
  }

  // ------------------------------------------------------------------ 结束
  function showGameOver() {
    cancelAiPending();
    clearLocalGame();
    const sm = $('#surrenderModal'); if (sm) sm.classList.add('hidden');
    const am = $('#allianceModal'); if (am) am.classList.add('hidden');
    const w = G.winner;
    $('#goTitle').innerHTML = w === 'draw' ? '平局' : `<span class="win-${w}">${onlineLabel(w)}获胜</span>`;
    if (G.winningGroup) $('#goTitle').textContent = G.winningGroup + '共同获胜';
    if (G.rules.story && G.politics) {
      $('#goBody').innerHTML = '<p>' + escapeHtml(onlineLogText(G.reason)) + '</p>' + campaignBoard(true);
      $('#gameover').classList.remove('hidden');
      render();
      return;
    }
    if (G.rules.story) {
      const order = E.storyRanking(G);
      for (const p of Object.keys(G.players)) if (!order.includes(p)) order.push(p);
      const rows = order.map((p, i) => {
        const pl = G.players[p];
        return `<tr><td><b>#${i + 1}</b></td><td class="win-${p}">${onlineLabel(p)}${pl.out ? '（出局）' : ''}</td><td><b>${G.epoch ? (G.epoch[p] ?? 0) : 0}</b></td><td>${E.territory(G, p)}</td></tr>`;
      }).join('');
      $('#goBody').innerHTML = `<p class="hint">${escapeHtml(onlineLogText(G.reason))}</p><table class="go-table"><tr><th>排名</th><th>阵营</th><th>世祚</th><th>领土</th></tr>${rows}</table>`;
      $('#gameover').classList.remove('hidden');
      render();
      return;
    }
    const ranked = Object.keys(G.players).map((p) => ({
      p,
      s: E.scoreParts(G, p),
      prov: (G.players[p].controlled || []).length,
      gold: G.players[p].gold || 0,
      out: !!G.players[p].out,
    })).sort((a, b) => (a.out - b.out)
      || (b.s.total - a.s.total)
      || (b.s.s1 - a.s.s1)
      || (b.prov - a.prov)
      || (b.gold - a.gold));
    let lastKey = '', rank = 0;
    const rows = ranked.map((x, i) => {
      const key = `${x.out}|${x.s.total}|${x.s.s1}|${x.prov}|${x.gold}`;
      if (key !== lastKey) { rank = i + 1; lastKey = key; }
      const name = onlineLabel(x.p) + (x.out ? '（出局）' : '');
      return `<tr><td><b>#${rank}</b></td><td class="win-${x.p}">${name}</td><td>${x.s.s1}</td><td>${x.s.s2}</td><td>${x.s.s3}</td><td><b>${x.s.total}</b></td><td>${x.gold}</td></tr>`;
    }).join('');
    $('#goBody').innerHTML = `<p class="hint">${escapeHtml(onlineLogText(G.reason))}</p><table class="go-table"><tr><th>排名</th><th>阵营</th><th>领土</th><th>区域</th><th>战略</th><th>总分</th><th>金币</th></tr>${rows}</table>`;
    $('#gameover').classList.remove('hidden');
    render();
  }
  $('#btnLook').onclick = () => $('#gameover').classList.add('hidden');
  $('#btnAgain').onclick = () => { $('#gameover').classList.add('hidden'); openSetup(); };

  // ------------------------------------------------------------------ 城市图鉴
  function openCodex() { $('#codexModal').classList.remove('hidden'); renderCodex(); }
  function closeCodex() { $('#codexModal').classList.add('hidden'); }
  function renderCodex() {
    const q = codexState.q;
    let list = CODEX.filter((r) => {
      if (codexState.tier !== 'all' && r.tier !== +codexState.tier) return false;
      if (codexState.trait === 'none' && r.traits.length) return false;
      if (codexState.trait !== 'all' && codexState.trait !== 'none' && !r.traits.includes(codexState.trait)) return false;
      if (codexState.res === 'any' && !r.res) return false;
      if (codexState.res !== 'all' && codexState.res !== 'any' && r.res !== codexState.res) return false;
      if (q && !(r.name + r.short + r.prov).toLowerCase().includes(q)) return false;
      return true;
    });
    const sort = codexState.sort;
    list = list.slice().sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name, 'zh');
      if (sort === 'tier') { if (b.tier !== a.tier) return b.tier - a.tier; if (b.attr.E !== a.attr.E) return b.attr.E - a.attr.E; return a.name.localeCompare(b.name, 'zh'); }
      const d = b.attr[sort] - a.attr[sort];
      if (d) return d;
      if (b.tier !== a.tier) return b.tier - a.tier;
      return a.name.localeCompare(b.name, 'zh');
    });
    const cell = (v) => `<td class="${v === 5 ? 'hi' : ''}">${v}</td>`;
    let rows = '';
    for (const r of list) {
      const playable = !!G && !!graph && graph.idSet.has(r.id);
      const dim = !!G && !playable;
      const tcls = r.tier === 4 ? 't4' : r.tier === 3 ? 't3' : '';
      const tags = r.traits.length ? r.traits.map((t) => `<span class="chip sp">${E.TRAIT_NAME[t] || t}</span>`).join('') : '<span class="hint">—</span>';
      const port = r.port === 1 ? '枢纽' : r.port === 2 ? '区域' : '—';
      const resTxt = r.res ? `${E.RES_ICON[r.res]}${E.RES_NAME[r.res]}` : '—';
      rows += `<tr data-id="${r.id}" class="${dim ? 'dim' : ''}"><td>${r.name}</td><td>${r.prov}</td><td class="${tcls}">T${r.tier}</td>`
        + cell(r.attr.E) + cell(r.attr.D) + cell(r.attr.T) + cell(r.attr.P) + cell(r.attr.S) + cell(r.attr.L)
        + cell(r.attr.I) + `<td class="${r.port ? 'hi' : ''}">${port}</td><td class="${r.res ? 'hi' : ''}">${resTxt}</td><td>${tags}</td><td>${r.capacity}</td><td>${r.deg}</td></tr>`;
    }
    $('#codexBody').innerHTML = rows || '<tr><td colspan="15" class="hint" style="padding:24px">没有匹配的城市</td></tr>';
    $('#codexCount').textContent = `${list.length} / ${CODEX.length} 座`;
  }
  $('#btnCodex').onclick = openCodex;
  $('#btnCodexClose').onclick = closeCodex;
  $('#codexSearch').oninput = (e) => { codexState.q = e.target.value.trim().toLowerCase(); renderCodex(); };
  $('#codexTier').onchange = (e) => { codexState.tier = e.target.value; renderCodex(); };
  $('#codexTrait').onchange = (e) => { codexState.trait = e.target.value; renderCodex(); };
  $('#codexSort').onchange = (e) => { codexState.sort = e.target.value; renderCodex(); };
  $('#codexBody').onclick = (e) => {
    const tr = e.target.closest('tr[data-id]'); if (!tr) return;
    if (!G || !graph) return;
    if (!graph.idSet.has(tr.dataset.id)) return toast('该地区不参与本局（岛屿 / 未开放）', 'warn');
    closeCodex(); selectRegion(tr.dataset.id);
  };

  // ------------------------------------------------------------------ 本地自动存档 / 恢复
  const SAVE_KEY = 'shanyu.local.save.v1';
  let saveTimer = 0;
  function saveLocalGameNow() {
    if (!G || !cfg || online.active || isEveMode(cfg.mode) || G.phase === 'over') return;
    try {
      const snap = Object.assign({}, G);
      delete snap.g; delete snap._cache;
      snap.log = Array.isArray(G.log) ? G.log.slice(-200) : [];
      localStorage.setItem(SAVE_KEY, JSON.stringify({ cfg, ctrl, snap, savedAt: Date.now() }));
    } catch {}
  }
  function saveLocalGame() {
    if (!G || !cfg || online.active || isEveMode(cfg.mode)) return;
    if (G.phase === 'over') { clearLocalGame(); return; }
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { saveTimer = 0; saveLocalGameNow(); }, 600);
  }
  function flushLocalSave() {
    if (!saveTimer) return;
    clearTimeout(saveTimer); saveTimer = 0;
    saveLocalGameNow();
  }
  function loadLocalSave() {
    try { return JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch { return null; }
  }
  function clearLocalGame() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = 0; }
    try { localStorage.removeItem(SAVE_KEY); } catch {}
  }
  window.addEventListener('pagehide', flushLocalSave);
  function refreshResumeButton() {
    const btn = $('#btnResume'); if (!btn) return;
    const sv = loadLocalSave();
    if (sv && sv.snap && sv.cfg && sv.snap.phase !== 'over' && E.PRESETS[sv.cfg.preset]) {
      const lb = E.PRESETS[sv.cfg.preset].label;
      btn.textContent = `继续上次对局（R${sv.snap.round} · ${lb}）`;
      btn.classList.remove('hidden');
    } else btn.classList.add('hidden');
  }
  function resumeLocalGame() {
    const sv = loadLocalSave();
    if (!sv || !sv.snap || !sv.cfg) return toast('没有可恢复的存档', 'warn');
    if (window.GameTutorial) window.GameTutorial.stop();
    clearTimeout(aiTimer);
    cancelAiPending();
    cfg = sv.cfg; ctrl = sv.ctrl;
    graph = E.buildGraph(D, { sea: cfg.sea, sar: cfg.sar });
    G = sv.snap; G.g = graph; G._cache = {};
    sel = null;
    $('#setup').classList.add('hidden'); $('#gameover').classList.add('hidden');
    view = { k: 1, x: 0, y: 0 }; applyView();
    render(); tick();
    toast(`已恢复第 ${G.round} 回合对局`, 'good');
  }

  // ------------------------------------------------------------------ 设置 / 开始
  const STORY_SCENARIOS = (window.STORY_DATA && window.STORY_DATA.scenarios) || [];
  const STORY_CACHE = {};
  function storyData(id) {
    const sc = STORY_SCENARIOS.find((x) => x.id === id) || STORY_SCENARIOS[0];
    if (!sc) return null;
    if (!STORY_CACHE[sc.id]) STORY_CACHE[sc.id] = E.resolveStoryScenario(D, sc);
    return STORY_CACHE[sc.id];
  }
  function storyDescription(sc) {
    const c = sc.campaign;
    if (!c) return sc.description || '';
    const notes = [sc.description];
    for (const b of sc.blocs || []) {
      if (b.victoryMode === 'shared') notes.push(b.name + '开局成员共同胜利，后加入者单独结算。');
      if (b.postwarTruce) notes.push(b.name + '在' + (b.postwarEvent ? '日方集团覆灭后重组' : b.enemy ? '解放军覆灭后解散' : '外敌消失后解散') + '，停战' + b.postwarTruce + '回合。');
    }
    const name = p => sc.factions.find(f => f.color === p)?.name;
    if (c.relief) notes.push('唐与回纥保持同盟时，回纥收复长安或洛阳，或出兵攻燕后两回合内唐军收复，每城可获唐廷最多8金。');
    if (c.autonomous?.length) notes.push('自治附庸第3回合起可独立，贡赋5%。');
    if (c.loose?.length) notes.push('松散附庸最迟第5回合可独立，贡赋10%。');
    if (c.era) notes.push('按时代调整各地区经济权重。');
    const reserves = Object.entries(c.reserves).map(([id, n]) => RMAP[id].short + n + '回合');
    if (reserves.length) notes.push('守城储备为' + reserves.join('、') + '，耗尽前需打通补给。');
    for (const [p, n] of Object.entries(c.offensive)) notes.push(name(p) + '前' + n + '回合攻击+1。');
    for (const [p, n] of Object.entries(c.austerity)) notes.push(name(p) + '前' + n + '回合财政紧缩。');
    if (Object.keys(c.resistance).length) notes.push('地图上“游”表示敌后根据地，游击队可在当地发起进攻。');
    if (Object.keys(c.goals).length) notes.push('有阶段目标的势力为' + Object.keys(c.goals).map(name).join('、') + '，详情见势力卡。');
    return notes.join(' ');
  }
  function storyModeLabel(n, aiOnly) {
    return (aiOnly ? Array(n).fill('AI') : ['1P'].concat(Array(n - 1).fill('AI'))).join('VS');
  }
  function fillStoryScenarios() {
    const sel = $('#optStoryScenario');
    if (!sel) return;
    sel.innerHTML = STORY_SCENARIOS.map((sc) => `<option value="${sc.id}">${sc.title || sc.name || sc.id}</option>`).join('');
    if (STORY_SCENARIOS.length) sel.value = STORY_SCENARIOS[0].id;
  }
  function updateStorySideSelect(sc) {
    const sel = $('#optStorySide');
    if (!sel || !sc) return;
    const old = sel.value;
    const sameScenario = sel.dataset.scenario === sc.id;
    const total = Object.keys(sc.owners || {}).length;
    const counts = {};
    for (const color of Object.values(sc.owners || {})) counts[color] = (counts[color] || 0) + 1;
    const diffLabel = (color) => {
      const share = total ? (counts[color] || 0) / total : 0;
      if (share >= 0.4) return '简单/推荐';
      if (share >= 0.2) return '标准';
      return '挑战';
    };
    sel.innerHTML = sc.factions.map((f) => `<option value="${f.color}">${f.name}（${diffLabel(f.color)}）</option>`).join('');
    sel.dataset.scenario = sc.id;
    sel.value = sameScenario && sc.factions.some((f) => f.color === old) ? old : (sc.colors[0] || '');
  }
  function humanOptionsFor(total) {
    if (total === 2) return [['1', '1 人（人机）'], ['2', '2 人（同屏双人）'], ['0', '0 人（全 AI 观战）']];
    if (total === 3) return [['1', '1 人（1P vs 2AI）'], ['2', '2 人（双人 + 1AI）'], ['3', '3 人（三人同屏）'], ['0', '0 人（全 AI 观战）']];
    return [['1', `1 人（1P vs ${total - 1}AI）`], ['0', `0 人（${total}AI 观战）`]];
  }
  function computeStdMode(total, humans) {
    if (total === 2) return humans === 2 ? 'pvp-open' : humans === 0 ? 'eve' : 'pve-red';
    if (total === 3) return humans === 3 ? 'pvp3' : humans === 2 ? 'pvp3-2h' : humans === 0 ? 'eve3' : 'pve3';
    return (humans === 0 ? 'eve' : 'pve') + total;
  }
  function syncStdHumanOptions() {
    const total = +$('#optTotalPlayers').value || 2;
    const hSel = $('#optHumanCount');
    const prev = hSel.value || '1';
    const opts = humanOptionsFor(total);
    hSel.innerHTML = opts.map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
    hSel.value = opts.some(([v]) => v === prev) ? prev : opts[0][0];
    $('#optMode').value = computeStdMode(total, +hSel.value);
  }
  function setRoundOptions(story) {
    const sel = $('#optRounds');
    const cur = sel.value;
    const opts = story
      ? [['30', '30 回合'], ['50', '50 回合'], ['0', '无回合限制']]
      : [['30', '30 回合'], ['50', '50 回合']];
    sel.innerHTML = opts.map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
    sel.value = (story && cur === '0') || cur === '50' || cur === '30' ? cur : '30';
  }
  function syncSetupStory() {
    const story = isStoryMatch($('#optMatchType').value);
    if (story) {
      const sc = storyData($('#optStoryScenario').value);
      if (!sc) return;
      $('#storyScenarioWrap').classList.remove('hidden');
      $('#storyScoreWrap').classList.remove('hidden');
      $('#stdModeRow').classList.add('hidden');
      $('#storyModeRow').classList.remove('hidden');
      $('#roundsWrap').classList.remove('hidden');
      $('#firstWrap').classList.add('hidden');
      $('#optRounds').disabled = false;
      setRoundOptions(true);
      $('#btnStart').textContent = '开始 · 进入剧本';
      $('#storyDesc').textContent = storyDescription(sc);
      const pm = $('#optStoryPlayMode').value === 'eve' ? 'eve' : 'pve';
      $('#optMode').value = pm + sc.colors.length;
      updateStorySideSelect(sc);
    } else {
      $('#stdModeRow').classList.remove('hidden');
      $('#storyModeRow').classList.add('hidden');
      syncStdHumanOptions();
      $('#storyScenarioWrap').classList.add('hidden');
      $('#storyScoreWrap').classList.add('hidden');
      $('#storySideWrap').classList.add('hidden');
      $('#roundsWrap').classList.remove('hidden');
      $('#firstWrap').classList.remove('hidden');
      $('#optRounds').disabled = false;
      setRoundOptions(false);
      $('#btnStart').textContent = '开始 · 选择首都';
      if (sc0()) $('#storyDesc').textContent = '';
    }
  }
  function sc0() { return STORY_SCENARIOS[0] || null; }
  function openSetup() {
    if (online.active || online.code) leaveOnline(true);
    $('#surrenderModal').classList.add('hidden');
    $('#allianceModal').classList.add('hidden');
    refreshResumeButton();
    syncSetupStory();
    updateModeHint();
    $('#setup').classList.remove('hidden');
  }
  function activePresetKey() {
    const leg = $('#optPresetLegacy');
    return (leg && leg.value) ? leg.value : $('#optPreset').value;
  }
  function fillPresets() {
    const sel = $('#optPreset'); sel.innerHTML = '';
    const leg = $('#optPresetLegacy'); if (leg) leg.innerHTML = '';
    const mainKeys = ['v40', 'v31', 'v10'].filter((k) => E.PRESETS[k]);
    const legacyKeys = ['v30', 'v29m', 'v28', 'v21', 'v20', 'v12', 'v11'].filter((k) => E.PRESETS[k]);
    for (const k of mainKeys) {
      const o = document.createElement('option');
      o.value = k;
      o.textContent = k === 'v40' ? 'V4.0 战区指挥（默认）' : k === 'v31' ? 'V3.1 资源产销（无战区）' : 'V1.0 经典精简';
      sel.appendChild(o);
    }
    if (leg) {
      const none = document.createElement('option');
      none.value = ''; none.textContent = '（使用上方主规则版本）';
      leg.appendChild(none);
      for (const k of legacyKeys) {
        const o = document.createElement('option');
        o.value = k; o.textContent = E.PRESETS[k].label;
        leg.appendChild(o);
      }
      leg.value = '';
    }
    sel.value = mainKeys.includes('v40') ? 'v40' : mainKeys[0];
    const upd = () => { const k = activePresetKey(); $('#presetDesc').textContent = (E.PRESETS[k] || E.PRESETS.v40 || E.PRESETS.v31).desc; };
    sel.onchange = () => { if (leg) leg.value = ''; upd(); };
    if (leg) leg.onchange = upd;
    upd();
  }
  const MODE_DESC = {
    'pve-red': '你执红方，对阵 AI。可选先手/后手；敌方防御等级默认隐藏，需要侦察。',
    'pvp-open': '1P VS 2P 同屏对战：双方信息全公开，防御等级直接可见，侦察行动不可用。',
    'pvp3': '三人同屏混战：红、蓝、绿三方轮流行动，信息全公开，侦察不可用。',
    'pve3': '你执红方，对抗蓝、绿两个 AI；敌方防御等级隐藏，需要侦察。',
    'pvp3-2h': '红、蓝两名玩家与绿方 AI 进行三方混战；信息全公开，侦察不可用。',
    'eve3': '红、蓝、绿三个 AI 自动混战，适合观战或平衡测试。',
    'pve4': '你执红方，对抗蓝、绿、黄三个 AI（第 4 方 #EBC14E）；敌方防御等级隐藏，需要侦察。',
    'eve4': '红、蓝、绿、黄四个 AI 自动混战，适合观战或平衡测试。',
    'pve5': '你执红方，对抗蓝、绿、黄、棕四个 AI（第 5 方 #96562D）；敌方防御等级隐藏，需要侦察。',
    'eve5': '红、蓝、绿、黄、棕五个 AI 自动混战，适合观战或平衡测试。',
    'pve6': '你执红方，对抗蓝、绿、黄、棕、紫五个 AI（第 6 方 #dc00ff）；敌方防御等级隐藏，需要侦察。',
    'eve6': '红、蓝、绿、黄、棕、紫六个 AI 自动混战，适合观战或平衡测试。',
    'pve7': '你执红方，对抗蓝、绿、黄、棕、紫、青六个 AI（第 7 方 #00ffe9）；敌方防御等级隐藏，需要侦察。',
    'eve7': '红、蓝、绿、黄、棕、紫、青七个 AI 自动混战，适合观战或平衡测试。',
    'pve8': '你执红方，对抗蓝、绿、黄、棕、紫、青、粉七个 AI（第 8 方 #ffc4eb）；敌方防御等级隐藏，需要侦察。',
    'eve8': '红、蓝、绿、黄、棕、紫、青、粉八个 AI 自动混战，适合观战或平衡测试。',
    'pve9': '你执红方，对抗蓝、绿、黄、棕、紫、青、粉、橙八个 AI（第 9 方 #ff8c42）；敌方防御等级隐藏，需要侦察。',
    'eve9': '红、蓝、绿、黄、棕、紫、青、粉、橙九个 AI 自动混战，适合观战或平衡测试。',
    'pve10': '你执红方，对抗蓝、绿、黄、棕、紫、青、粉、橙、黄绿九个 AI（第 10 方 #a6e22e）；敌方防御等级隐藏，需要侦察。',
    'eve10': '红、蓝、绿、黄、棕、紫、青、粉、橙、黄绿十个 AI 自动混战，适合观战或平衡测试。',
    'pve11': '你执红方，对抗其余十个 AI（第 11 方深青 #0f766e）；敌方防御等级隐藏，需要侦察。',
    'eve11': '十一个 AI 自动混战，适合观战或平衡测试。',
    'pve12': '你执红方，对抗其余十一个 AI（第 12 方靛蓝 #3831b2）；敌方防御等级隐藏，需要侦察。',
    'eve12': '十二个 AI 自动混战，适合观战或平衡测试。',
    'pve13': '你执红方，对抗其余十二个 AI（第 13 方栗红 #881337）；敌方防御等级隐藏，需要侦察。',
    'eve13': '十三个 AI 自动混战，适合观战或平衡测试。',
    'pve14': '你执红方，对抗其余十三个 AI（第 14 方钢灰 #64748b）；敌方防御等级隐藏，需要侦察。',
    'eve14': '十四个 AI 自动混战，适合观战或平衡测试。',
    'pve15': '你执红方，对抗其余十四个 AI（第 15 方冰蓝 #90d5f4）；敌方防御等级隐藏，需要侦察。',
    'eve15': '十五个 AI 自动混战，适合观战或平衡测试。',
    'pve16': '你执红方，对抗其余十五个 AI（第 16 方橄榄 #477502）；敌方防御等级隐藏，需要侦察。',
    'eve16': '十六个 AI 自动混战，适合观战或平衡测试。',
    'pve36': '你执红方，对抗其余三十五个 AI（第 36 方铁锈 #B45309）；敌方防御等级隐藏，需要侦察。',
    'eve36': '三十六个 AI 自动混战，适合观战或大规模平衡测试。',
    'eve': '两位 AI 自动对战，双方信息全公开，适合观战或测试。',
  };
  function updateDifficultyHint() {
    const hint = $('#aiDifficultyHint');
    if (!hint) return;
    hint.classList.remove('hidden');
    hint.textContent = {
      low: '按眼前收益行动，国库充足时援助盟友。',
      medium: '推演本回合的连续行动。历史剧本中会救援队友、争取阶段目标，共赢剧本会比较限时排名。',
      high: '模拟后续回合，更重视集团分差和救援，在有战后重组的剧本中提前布局。思考较慢，本地优先使用后台线程。'
    }[$('#optAiDifficulty').value];
  }
  function updateMatchHint() {
    const mt = $('#optMatchType').value;
    const frenzy = mt === 'frenzy';
    if (isStoryMatch(mt)) {
      const sc = storyData($('#optStoryScenario').value);
      const variantA = $('#optStoryScore').value === 'a';
      $('#matchDesc').textContent = variantA
        ? '剧情：易手即扣——失地/收复只在易手时结算一次，开局领土按距原首都越近扣得越多；首都被攻陷 −25 且攻方 +10，每回合重镇最多 −2，稳局可回 2（最高 80）；新占领的补给重镇可抵消 1 座原属重镇压制；正常补给领土达到开局 1.3 倍时每回合 +2（终局/疲敝除外）。回合可选 30/50/无限制；第一回合每方限进攻一次，第二回合起可多次进攻。'
        : '剧情：持续扣分——每回合按开局失地的比例和重镇持续扣世祚，首都每次陷落 −35；但当前正常补给领土不少于开局领土时，免除每回合失地流血；新占领的补给重镇每座可抵消 1 点重镇压制；正常补给领土达到开局 1.3 倍时每回合 +2（终局/疲敝除外）。回合可选 30/50/无限制；第一回合每方限进攻一次，第二回合起可多次进攻。';
      $('#storyScoreHint').textContent = variantA
        ? '易手即扣：失地/收复一次结算，无每回合失地流血；首都被攻陷 −25/攻方 +10；重镇轻压制，新占领的补给重镇可抵消 1 座原属重镇压制；稳局 +2（最高 80）；正常补给领土 ≥ 开局 1.3 倍时每回合再 +2（终局/疲敝除外）。'
        : '持续扣分：按原规则每回合结算失地比例与重镇压制；首都每次 −35；当前正常补给领土 ≥ 开局领土时免除失地流血；新占领的补给重镇每座抵消 1 点重镇压制；正常补给领土 ≥ 开局 1.3 倍时每回合 +2（终局/疲敝除外）。';
      $('#roundsWrap').classList.remove('hidden');
      $('#roundsHint').textContent = sc?.blocs?.some(b => b.victoryMode) ? '限时按集团或独立势力计分，平均世祚40%、领土30%、重镇20%、目标10%。无限制时消灭独立对手获胜。' : '回合耗尽时，剩余世祚最高者获胜并排名；选择无回合限制则只打到世祚归零/最后存活。';
      $('#firstWrap').classList.add('hidden');
      $('#storyScenarioWrap').classList.remove('hidden');
      if (sc) $('#storyDesc').textContent = storyDescription(sc);
      return;
    }
    $('#matchDesc').textContent = frenzy
      ? '狂热：每回合基础 4 AP，后手首回合 +1 AP；取消金币上限与收入上限，囤积超过 25 金的部分每回合损耗 25%；每回合可花 8 金征调 +1 AP（每回合限 1 次）；产销配对放宽到 6 组（第 4 组起每组只给 +1 金）；区域分、围攻等防滚雪球上限保留。'
      : '标准：按所选回合上限结算，60% 领土或领先 25 分保持 3 回合可提前获胜。';
    $('#roundsHint').textContent = '只影响回合上限；60% 领土、领先 25 分保持 3 回合仍会提前结束。';
    $('#roundsWrap').classList.remove('hidden');
    $('#firstWrap').classList.remove('hidden');
    $('#optRounds').disabled = false;
  }
  function updateModeHint() {
    const story = isStoryMatch($('#optMatchType').value);
    const mode = $('#optMode').value;
    const sc = story ? storyData($('#optStoryScenario').value) : null;
    const aiOnly = /^eve/.test(mode);
    if (story) {
      $('#modeDesc').textContent = sc
        ? (aiOnly ? `剧本 ${sc.name}：全部势力由 AI 自动行动。` : `剧本 ${sc.name}：你选择一方操作并先手，其他势力由 AI 操作。`)
        : '';
      $('#storySideWrap').classList.toggle('hidden', aiOnly);
      $('#aiDifficultyWrap').classList.remove('hidden');
      updateDifficultyHint();
      updateMatchHint();
      return;
    }
    $('#modeDesc').textContent = MODE_DESC[mode] || '';
    $('#storySideWrap').classList.add('hidden');
    updateMatchHint();
    const players = modePlayers(mode);
    const aiMode = isAiMode(mode);
    $('#aiDifficultyWrap').classList.toggle('hidden', !aiMode);
    updateDifficultyHint();
    const first = $('#optFirst');
    for (const o of first.options) {
      if (o.value === 'random') continue;
      const allow = players.includes(o.value);
      o.hidden = !allow;
      o.disabled = !allow;
    }
    if (first.value !== 'random' && !players.includes(first.value)) first.value = 'random';
  }
  function startGame() {
    if (window.GameTutorial) window.GameTutorial.stop();
    closeDipCard();
    clearTimeout(aiTimer);
    cancelAiPending();
    aiPaused = false;
    aiLastRenderAt = 0;
    cfg = { mode: $('#optMode').value, matchType: $('#optMatchType').value, preset: activePresetKey(), rounds: +$('#optRounds').value, first: $('#optFirst').value, sea: $('#optSea').checked, sar: $('#optSar').checked, aiDifficulty: $('#optAiDifficulty').value };
    if (isStoryMatch(cfg.matchType)) {
      const sc = storyData($('#optStoryScenario').value);
      if (!sc) return;
      const aiOnly = /^eve/.test(cfg.mode);
      const side = aiOnly ? null : ($('#optStorySide').value || sc.colors[0]);
      const first = aiOnly ? sc.colors[0] : side;
      const players = aiOnly ? sc.colors.slice() : [side].concat(sc.colors.filter((x) => x !== side));
      ctrl = {};
      for (const p of players) ctrl[p] = aiOnly ? 'ai' : (p === side ? 'human' : 'ai');
      graph = E.buildGraph(D, { sea: cfg.sea, sar: cfg.sar });
      const rules = E.makeRules(cfg.preset);
      rules.story = true;
      rules.storyVariant = storyVariantOf($('#optStoryScore').value);
      rules.rounds = cfg.rounds > 0 ? cfg.rounds : 9999;
      rules.storyRoundLimit = cfg.rounds > 0 ? cfg.rounds : 0;
      G = E.newStoryGame(graph, { rules, players, first, story: sc });
      cfg.aiOnly = aiOnly; cfg.playerSide = side; cfg.first = first; cfg.storyId = sc.id; cfg.storyVariant = rules.storyVariant;
      sel = null;
      $('#setup').classList.add('hidden'); $('#gameover').classList.add('hidden');
      view = { k: 1, x: 0, y: 0 }; applyView();
      render(); tick();
      toast(`剧本 ${sc.name}｜世祚归零者出局`, '');
      return;
    }
    const players = modePlayers(cfg.mode);
    ctrl = {};
    for (const pl of players) ctrl[pl] = 'ai';
    if (cfg.mode === 'pvp-open' || cfg.mode === 'pvp3') for (const pl of players) ctrl[pl] = 'human';
    else if (cfg.mode === 'pvp3-2h') { ctrl.red = 'human'; ctrl.blue = 'human'; }
    else if (cfg.mode === 'pve-red' || /^pve\d+$/.test(cfg.mode)) ctrl.red = 'human';
    graph = E.buildGraph(D, { sea: cfg.sea, sar: cfg.sar });
    const rules = E.makeRules(cfg.preset);
    if (cfg.matchType === 'frenzy') Object.assign(rules, E.FRENZY_RULES);
    rules.rounds = cfg.rounds;
    G = E.newGame(graph, { rules, players, first: cfg.first === 'random' ? undefined : cfg.first });
    sel = null;
    $('#setup').classList.add('hidden'); $('#gameover').classList.add('hidden');
    view = { k: 1, x: 0, y: 0 }; applyView();
    render(); tick();
    toast(`${E.PRESETS[cfg.preset].label}｜可参与地区 ${graph.ids.length} 个`, '');
  }
  // ------------------------------------------------------------------ 远程联机
  const ONLINE_KEY = 'shanyu.online.v1';
  const ONLINE_NICK = 'shanyu.online.nick';
  function loadOnlineSession() {
    try { return JSON.parse(localStorage.getItem(ONLINE_KEY) || 'null'); } catch { return null; }
  }
  function saveOnlineSession() {
    try { localStorage.setItem(ONLINE_KEY, JSON.stringify({ code: online.code, token: online.token })); } catch {}
  }
  function clearOnlineSession() { try { localStorage.removeItem(ONLINE_KEY); } catch {} }
  function onlineUrl() {
    const h = location.hostname;
    if (location.protocol === 'file:' || h === '127.0.0.1' || h === 'localhost') return 'ws://127.0.0.1:8787/ws';
    return 'wss://game.map-pk.asia/ws';
  }
  function onlineMsg(text, cls) {
    const el = $('#onlineMsg'); if (el) { el.textContent = text || ''; el.className = 'hint' + (cls ? ' ' + cls : ''); }
    if (text) toast(text, cls === 'bad' ? 'bad' : cls === 'good' ? 'good' : '');
  }
  function ensureOnline(cb) {
    online.intentionalClose = false;
    if (online.ws && online.ws.readyState === 1) { if (cb) cb(); return; }
    if (online.ws && online.ws.readyState === 0) { if (cb) online._onopen = cb; return; }
    online._onopen = cb || null;
    const ws = new WebSocket(onlineUrl());
    online.ws = ws;
    ws.onopen = () => {
      const fn = online._onopen; online._onopen = null;
      if (fn) fn();
      else if (online.code && online.token) ws.send(JSON.stringify({ type: 'resume', code: online.code, token: online.token }));
      clearInterval(online.pingTimer);
      online.pingTimer = setInterval(() => {
        if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'ping', t: Date.now() }));
      }, 5000);
    };
    ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.type === 'pong') {
        if (m.t) { online.rtt = Math.max(0, Date.now() - m.t); updateOnlineBar(); }
        return;
      }
      handleOnlineMessage(m);
    };
    ws.onclose = () => {
      if (online.ws !== ws) return;
      online.ws = null;
      clearInterval(online.pingTimer); online.pingTimer = null;
      if (online.intentionalClose) return;
      if (!online.code && !online.token) return;
      onlineMsg('连接断开，正在重连…', 'warn');
      clearTimeout(online.reconnectTimer);
      online.reconnectTimer = setTimeout(() => {
        onlineConnectSilent();
      }, 1800);
    };
    ws.onerror = () => {
      onlineMsg('无法连接联机服务器，请检查网络、代理或域名解析', 'bad');
    };
  }
  function onlineConnectSilent() {
    online._onopen = null;
    ensureOnline(() => {
      if (online.code && online.token) onlineSend({ type: 'resume', code: online.code, token: online.token });
    });
  }
  function onlineSend(msg) {
    if (online.ws && online.ws.readyState === 1) { online.ws.send(JSON.stringify(msg)); return; }
    ensureOnline(() => onlineSend(msg));
  }
  function handleOnlineMessage(m) {
    if (!m || typeof m !== 'object') return;
    if (m.type === 'session') {
      online.code = m.code; online.token = m.token; online.you = m.you;
      saveOnlineSession();
      return;
    }
    if (m.type === 'room') {
      online.room = m; online.code = m.code; online.you = m.you; online.host = !!m.host;
      renderOnlineRoom();
      return;
    }
    if (m.type === 'snapshot') {
      online.code = m.code; online.you = m.you; online.host = !!m.host;
      online.room = { ...(online.room || {}), code: m.code, host: m.host, started: true, players: m.players, options: m.options };
      applyOnlineSnapshot(m);
      return;
    }
    if (m.type === 'left') { resetOnlineState(); openSetup(); return; }
    if (m.type === 'error') {
      const fatal = /房间已不存在|重连凭证无效|房间不存在/.test(m.message || '');
      onlineMsg(m.message || '联机错误', 'bad');
      if (fatal) { clearOnlineSession(); online.code = null; online.token = null; online.active = false; }
      return;
    }
  }
  function applyOnlineSnapshot(m) {
    const first = !online.active;
    cancelAiPending();
    cfg = {
      mode: 'online', preset: m.options.preset, rounds: m.options.rounds,
      sea: !!m.options.sea, sar: !!m.options.sar,
      matchType: m.options.matchType || 'standard',
      storyId: m.options.story || null,
      storyVariant: m.options.storyVariant || null,
    };
    const gk = `${cfg.sea ? 1 : 0}|${cfg.sar ? 1 : 0}`;
    if (!graph || online.graphKey !== gk) graph = E.buildGraph(D, { sea: cfg.sea, sar: cfg.sar });
    online.graphKey = gk;
    G = Object.assign({}, m.state, { g: graph });
    const humans = new Set((m.players || []).map((p) => p.color));
    ctrl = {};
    for (const p of (G.order || [])) ctrl[p] = humans.has(p) ? 'human' : 'ai';
    online.active = true;
    online.deadline = m.deadline || null;
    online.you = m.you;
    online.host = !!m.host;
    saveOnlineSession();
    if (first) { sel = null; view = { k: 1, x: 0, y: 0 }; applyView(); }
    $('#setup').classList.add('hidden');
    $('#onlineModal').classList.add('hidden');
    $('#gameover').classList.add('hidden');
    renderOnlineSoon();
  }
  let onlineRaf = 0;
  function renderOnlineSoon() {
    if (onlineRaf) return;
    onlineRaf = requestAnimationFrame(() => {
      onlineRaf = 0;
      render();
      updateOnlineBar();
      if (G && G.phase === 'over') showGameOver();
    });
  }
  function renderOnlineRoom() {
    const room = online.room;
    if (!room) return;
    $('#onlineHome').classList.add('hidden');
    $('#onlineRoom').classList.remove('hidden');
    $('#onlineCodeShow').textContent = room.code || '—';
    const list = $('#onlinePlayerList');
    const ps = room.players || [];
    const story = room.options && room.options.matchType === 'story';
    const sc = story ? storyData(room.options.story) : null;
    const factionName = (c) => {
      if (sc && sc.factions) {
        const f = sc.factions.find((x) => x.color === c);
        if (f) return f.name;
      }
      return c === 'red' ? '红' : c === 'blue' ? '蓝' : c === 'green' ? '绿' : c;
    };
    list.innerHTML = ps.map((p) => `<div class="online-player ${p.color}"><i class="dot"></i><b>${escapeHtml(p.nick)}</b><span class="tag">${p.host ? '房主 · ' : ''}${escapeHtml(factionName(p.color))}${p.ready ? ' · 已准备' : ' · 未准备'}${p.connected === false ? ' · 离线' : ''}</span></div>`).join('');
    if (story && sc) {
      $('#onlineStoryInfo').textContent = `剧本 ${sc.title || sc.name || sc.id}｜人类 ${ps.length}/${room.maxPlayers}｜其余 ${Math.max(0, sc.colors.length - ps.length)} 方由 AI 控制`;
    } else {
      $('#onlineStoryInfo').textContent = '';
    }
    const me = ps.find((p) => p.color === online.you);
    const seatWrap = $('#onlineSeatWrap');
    const seat = $('#onlineSeat');
    if (seatWrap && seat) {
      if (story && sc && me && !room.started) {
        seatWrap.classList.remove('hidden');
        const used = new Set(ps.filter((p) => p.color !== me.color).map((p) => p.color));
        seat.innerHTML = sc.colors.filter((c) => !used.has(c)).map((c) => `<option value="${c}">${escapeHtml(factionName(c))}</option>`).join('');
        seat.value = me.color;
      } else {
        seatWrap.classList.add('hidden');
      }
    }
    const allReady = ps.length === room.maxPlayers && ps.every((p) => p.ready);
    $('#onlineRoomStatus').textContent = room.started ? '对局已开始' : `等待玩家 ${ps.length}/${room.maxPlayers}${allReady ? ' · 可以开始' : ' · 全部准备后房主开始'}`;
    $('#btnOnlineReady').textContent = me && me.ready ? '取消准备' : '准备';
    $('#btnOnlineStart').style.display = online.host ? '' : 'none';
    $('#btnOnlineStart').disabled = !allReady;
    $('#onlineMsg').textContent = '';
  }
  function escapeHtml(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  /** 联机时优先显示玩家进入房间时填写的昵称；本地模式仍用红/蓝/绿方。 */
  function onlineFactionName(color, room) {
    const r = room || online.room;
    const opt = r && r.options;
    if (opt && opt.matchType === 'story') {
      const sc = storyData(opt.story);
      const f = sc && sc.factions && sc.factions.find((x) => x.color === color);
      if (f) return f.name;
    }
    const factions = G && G.rules && G.rules.story && G.storyMeta && G.storyMeta.factions;
    const f = factions && factions.find((x) => x.color === color);
    if (f) return f.name;
    return PN[color] || color;
  }
  function onlineNick(p) {
    if (!online.active) {
      const factions = G && G.rules && G.rules.story && G.storyMeta && G.storyMeta.factions;
      const f = factions && factions.find((x) => x.color === p);
      return (f && f.name) || PN[p];
    }
    const row = (online.room && online.room.players || []).find((x) => x.color === p);
    if (row) return row.nick;
    const factions = G && G.rules && G.rules.story && G.storyMeta && G.storyMeta.factions;
    const f = factions && factions.find((x) => x.color === p);
    return (f && f.name) || PN[p];
  }
  function onlineLabel(p) {
    if (online.active) return escapeHtml(onlineNick(p));
    const factions = G && G.rules && G.rules.story && G.storyMeta && G.storyMeta.factions;
    const f = factions && factions.find((x) => x.color === p);
    return (f && f.name) || PN[p];
  }
  function onlineLogText(text) {
    const factors = online.active
      ? Object.keys(PN).map((c) => [PN[c], onlineNick(c)])
      : ((G && G.rules && G.rules.story && G.storyMeta && G.storyMeta.factions) || []).map((f) => [PN[f.color], f.name]);
    if (!factors.length) return text;
    const names = Object.fromEntries(factors.filter(([label]) => label));
    const keys = Object.keys(names).sort((a, b) => b.length - a.length);
    if (!keys.length) return text;
    return String(text).replace(new RegExp(keys.join('|'), 'g'), (m) => names[m] || m);
  }
  function fillOnlinePresets() {
    const sel = $('#onlinePreset'); if (!sel) return;
    const keys = ['v31', 'v30', 'v29m', 'v28', 'v21', 'v20'].filter((k) => E.PRESETS[k]);
    sel.innerHTML = keys.map((k) => `<option value="${k}"${k === 'v31' ? ' selected' : ''}>${E.PRESETS[k].label}</option>`).join('');
  }
  function fillOnlineStory() {
    const sel = $('#onlineStoryScenario'); if (!sel) return;
    sel.innerHTML = STORY_SCENARIOS.map((sc) => `<option value="${sc.id}">${sc.title || sc.name || sc.id}</option>`).join('');
    if (STORY_SCENARIOS.length) sel.value = STORY_SCENARIOS[0].id;
  }
  function syncOnlineSetup() {
    const story = $('#onlineMatchType')?.value === 'story';
    $('#onlineAiDifficulty').closest('label').classList.toggle('hidden', !story);
    $('#onlineStoryScenarioWrap')?.classList.toggle('hidden', !story);
    $('#onlineStoryScoreWrap')?.classList.toggle('hidden', !story);
    const players = $('#onlinePlayers');
    if (!players) return;
    let maxHumans = 3;
    if (story) {
      const sc = storyData($('#onlineStoryScenario')?.value);
      if (sc) maxHumans = Math.min(3, sc.colors.length);
    }
    for (const o of players.options) o.disabled = +o.value > maxHumans;
    if (+players.value > maxHumans) players.value = String(maxHumans);
  }
  function showOnlineHome() {
    $('#onlineHome').classList.remove('hidden');
    $('#onlineRoom').classList.add('hidden');
    $('#onlineMsg').textContent = '';
  }
  function openOnline() {
    $('#onlineModal').classList.remove('hidden');
    fillOnlinePresets();
    fillOnlineStory();
    syncOnlineSetup();
    try { $('#onlineNick').value = localStorage.getItem(ONLINE_NICK) || ''; } catch {}
    if (online.code && online.token) {
      showOnlineHome();
      onlineMsg('正在恢复上次房间…', '');
      ensureOnline(() => onlineSend({ type: 'resume', code: online.code, token: online.token }));
    } else {
      const saved = loadOnlineSession();
      if (saved && saved.code && saved.token) {
        online.code = saved.code; online.token = saved.token;
        showOnlineHome();
        onlineMsg('正在恢复上次房间…', '');
        ensureOnline(() => onlineSend({ type: 'resume', code: online.code, token: online.token }));
      } else showOnlineHome();
    }
  }
  function leaveOnline(silent) {
    if (!silent && online.ws && online.ws.readyState === 1) {
      try { online.ws.send(JSON.stringify({ type: 'leave' })); } catch {}
    }
    resetOnlineState();
    if (!silent) openSetup();
  }
  function resetOnlineState() {
    online.intentionalClose = true;
    clearTimeout(online.reconnectTimer);
    clearInterval(online.pingTimer); online.pingTimer = null;
    online.rtt = null;
    try { if (online.ws) online.ws.close(); } catch {}
    online.ws = null; online.code = null; online.token = null; online.you = null;
    online.host = false; online.deadline = null; online.room = null; online.active = false;
    clearOnlineSession();
    $('#onlineBar').classList.add('hidden');
    $('#onlineRoom').classList.add('hidden');
    $('#onlineHome').classList.remove('hidden');
    $('#surrenderModal').classList.add('hidden');
    $('#allianceModal').classList.add('hidden');
  }
  function updateOnlineBar() {
    const bar = $('#onlineBar');
    if (!bar) return;
    if (!online.active) { bar.classList.add('hidden'); return; }
    bar.classList.remove('hidden');
    $('#onlineBarCode').textContent = online.code || '—';
    $('#onlineBarYou').textContent = online.you ? `你：${onlineNick(online.you)}（${onlineFactionName(online.you)}）` : '';
    $('#onlineBarPing').textContent = online.rtt == null ? '网络 —' : `网络 ${online.rtt}ms`;
    let t = '';
    if (online.deadline && G && G.phase !== 'over') {
      const s = Math.max(0, Math.ceil((online.deadline - Date.now()) / 1000));
      t = `⏱ ${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    }
    $('#onlineBarTimer').textContent = t;
  }
  $('#btnOnline').onclick = openOnline;
  $('#btnOnlineClose').onclick = () => $('#onlineModal').classList.add('hidden');
  $('#btnCreateOnline').onclick = () => {
    const nick = $('#onlineNick').value.trim();
    if (!nick) return onlineMsg('请填写昵称', 'bad');
    const matchType = $('#onlineMatchType').value;
    try { localStorage.setItem(ONLINE_NICK, nick); } catch {}
    onlineSend({
      type: 'create', nick, aiDifficulty: $('#onlineAiDifficulty').value, maxPlayers: +$('#onlinePlayers').value, matchType,
      preset: $('#onlinePreset').value, rounds: +$('#onlineRounds').value,
      story: matchType === 'story' ? $('#onlineStoryScenario').value : undefined,
      storyVariant: matchType === 'story' ? $('#onlineStoryScore').value : undefined,
      sea: $('#onlineSea').checked, sar: $('#onlineSar').checked,
    });
    onlineMsg('创建房间中…', '');
  };
  $('#btnJoinOnline').onclick = () => {
    const nick = $('#onlineNick').value.trim();
    const code = $('#onlineCode').value.trim().toUpperCase();
    if (!nick) return onlineMsg('请填写昵称', 'bad');
    if (code.length !== 6) return onlineMsg('请输入 6 位房间码', 'bad');
    try { localStorage.setItem(ONLINE_NICK, nick); } catch {}
    onlineSend({ type: 'join', nick, code });
    onlineMsg('加入房间中…', '');
  };
  $('#onlineCode').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#btnJoinOnline').click(); });
  $('#onlineMatchType').addEventListener('change', syncOnlineSetup);
  $('#onlineStoryScenario').addEventListener('change', syncOnlineSetup);
  $('#onlineSeat').addEventListener('change', (e) => onlineSend({ type: 'seat', color: e.target.value }));
  $('#btnOnlineReady').onclick = () => onlineSend({ type: 'ready' });
  $('#btnOnlineStart').onclick = () => onlineSend({ type: 'start' });
  $('#btnOnlineLeave').onclick = () => leaveOnline(false);
  $('#btnCopyCode').onclick = async () => {
    try { await navigator.clipboard.writeText(online.code || ''); toast('房间码已复制', 'good'); } catch { toast('复制失败，请手动选择', 'warn'); }
  };
  setInterval(updateOnlineBar, 1000);
  $('#btnStart').onclick = startGame;
  $('#btnSurrender').onclick = () => humanSurrender();
  $('#btnSurrenderAccept').onclick = () => humanSurrenderVote(true);
  $('#btnSurrenderReject').onclick = () => humanSurrenderVote(false);
  $('#btnSurrenderCancel').onclick = () => humanSurrenderCancel();
  $('#btnAllianceAccept').onclick = () => humanAllianceRespond(true);
  $('#btnAllianceReject').onclick = () => humanAllianceRespond(false);
  $('#btnResume').onclick = resumeLocalGame;
  $('#btnNew').onclick = openSetup;
  $('#codexRes').onchange = (e) => { codexState.res = e.target.value; renderCodex(); };
  $('#btnTargets').onclick = () => {
    showTargets = !showTargets;
    $('#btnTargets').style.opacity = showTargets ? 1 : .5;
    renderHighlights();
  };
  $('#btnSetupRules').onclick = () => openRules();


  function openTutorialModal() {
    $('#tutorialModal')?.classList.remove('hidden');
  }
  if (window.GameTutorial) {
    window.GameTutorial.init({
      E, D,
      getGame: () => G,
      getSel: () => sel,
      getScreenCenter: getRegionScreenCenter,
      rerender: () => render(),
      launchPreset: (kind, builder) => {
        if (online.active || online.code) leaveOnline(true);
        closeDipCard();
        clearTimeout(aiTimer);
        cancelAiPending();
        aiPaused = false;
        aiLastRenderAt = 0;
        const built = builder(kind, D, E, storyData);
        graph = built.graph;
        G = built.G;
        ctrl = built.ctrl;
        cfg = built.cfg;
        sel = null;
        $('#setup').classList.add('hidden');
        $('#gameover').classList.add('hidden');
        $('#tutorialModal')?.classList.add('hidden');
        $('#rulesModal')?.classList.add('hidden');
        view = { k: 1, x: 0, y: 0 };
        applyView();
        render();
        tick();
      }
    });
  }
  const btnSetupTut = $('#btnSetupTutorial'), btnTutClose = $('#btnTutorialClose');
  if (btnSetupTut) btnSetupTut.onclick = openTutorialModal;
  if (btnTutClose) btnTutClose.onclick = () => $('#tutorialModal')?.classList.add('hidden');
  document.querySelectorAll('[data-tut]').forEach((btn) => {
    btn.onclick = () => { if (window.GameTutorial) window.GameTutorial.start(btn.dataset.tut); };
  });

  $('#btnRules').onclick = () => openRules();
  $('#btnRulesClose').onclick = () => $('#rulesModal').classList.add('hidden');
  $('#sanshaInset').onclick = () => {
    if (!G || !graph) return;
    if (!graph.idSet.has('460300')) return toast('三沙需要先开启「跨海渡口」', 'warn');
    selectRegion('460300');
  };
  $('#btnSpecial').onclick = () => { showSpecial = !showSpecial; $('#btnSpecial').style.opacity = showSpecial ? 1 : .5; renderZones(); updateLabelVisibility(); };
  $('#btnBlocView').onclick = () => { showBlocView = !showBlocView; if (showBlocView) showTheaterView = false; $('#btnBlocView').style.opacity = showBlocView ? 1 : .5; if ($('#btnTheaterView')) $('#btnTheaterView').style.opacity = showTheaterView ? 1 : .5; renderMap(); };
  if ($('#btnTheaterView')) $('#btnTheaterView').onclick = () => { showTheaterView = !showTheaterView; if (showTheaterView) showBlocView = false; $('#btnTheaterView').style.opacity = showTheaterView ? 1 : .5; $('#btnBlocView').style.opacity = showBlocView ? 1 : .5; renderMap(); };
  // 移动端小屏面板与左上角浮层折叠控制
  const btnMobPanel = $('#btnMobilePanel');
  if (btnMobPanel) {
    btnMobPanel.onclick = () => {
      const collapsed = document.body.classList.toggle('mobile-panel-collapsed');
      btnMobPanel.textContent = collapsed ? '展开面板' : '收起面板';
      setTimeout(() => { applyView(); positionRadialMenu(); }, 60);
    };
  }
  const btnHud = $('#btnHudToggle');
  if (btnHud) {
    const tl = $('#mapTopleft');
    btnHud.onclick = () => {
      const open = tl.classList.toggle('hud-open');
      btnHud.textContent = open ? '外交/世祚 ▴' : '外交/世祚 ▾';
    };
  }
  const logHead = document.querySelector('#side .logcard h4');
  if (logHead) {
    logHead.onclick = () => {
      if (window.innerWidth > 768) return;
      const lc = logHead.closest('.logcard');
      if (lc) lc.classList.toggle('log-expanded');
    };
  }
  window.addEventListener('resize', () => { positionRadialMenu(); });
  window.addEventListener('keydown', (e) => {
    if ($('#radialMenu .radial-choices') && !dipFocus && e.key === 'Escape') { renderRadialMenu(); return; }
    if (dipFocus && e.key === 'Escape') { closeDipCard(); return; }
    if (dipFocus && dipCard.contains(e.target)) return;
    if (e.target.closest?.('[data-epoch]')) {
      if (e.key === 'Tab' && !e.shiftKey && dipFocus) { e.preventDefault(); $('#closeDip')?.focus(); }
      return;
    }
    if (e.key === 'Escape') { selectRegion(null); $('#rulesModal').classList.add('hidden'); $('#codexModal').classList.add('hidden'); $('#tutorialModal')?.classList.add('hidden'); return; }
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (!$('#setup').classList.contains('hidden') || !$('#rulesModal').classList.contains('hidden') || !$('#codexModal').classList.contains('hidden') || !$('#onlineModal').classList.contains('hidden')) return;
    if (e.key === 'Tab') { e.preventDefault(); $('#btnTargets').click(); return; }
    if (e.key === '0') { $('#zReset').click(); return; }
    if (!humanTurn() || !G || G.phase !== 'playing' || G.mustChoose) return;
    const k = e.key.toLowerCase();
    if (k === 'e' && sel && !G.owner[sel]) humanAct('expand', sel);
    else if (k === 'a' && sel && G.owner[sel] && G.owner[sel] !== G.current) humanAct('attack', sel);
    else if (k === 'f' && sel && G.owner[sel] === G.current) humanAct(G.rules.city ? 'fort' : 'build', sel);
    else if (e.key === ' ' && G.players[G.current].ap <= 0) { e.preventDefault(); humanEnd(false); }
  });

  function openRules() {
    $('#rulesBody').innerHTML = `
    <div class="rules-lead"><b>山河对弈 · V3.1 完整规则</b><span>2～36 方混战 · 27 个历史剧本 · 联机 2/3 人 · 无骰子</span></div>

    <h3>1. 玩法与胜负</h3>
    <ul>
      <li><b>标准模式</b>：总分 = <b>领土分 + 区域分 + 战略分</b>。占据 ≥60% 可参与地区、总分领先 25 分并保持 3 回合、或回合上限（30/50）结束总分最高即胜（同分依次比领土、省域、金币）。保留防滚雪球上限（金币上限 25、收入上限 12）。</li>
      <li><b>狂热模式</b>：基础 <b>4 AP</b>（后手首回合 +1 AP），取消金币与收入硬上限，改为<b>囤积税</b>（超过 25 金部分每回合损耗 25%）；新增<b>征调</b>（每回合限 1 次，8 金换 +1 AP）；产销配对放宽至 6 组（第 4 组起 +1 金/组），城市产出上限放宽至 12。</li>
      <li><b>剧情模式（世祚）</b>：按历史版图开局，以<b>世祚（初始 100）</b>决胜，归零即出局；不再计算标准模式的区域分、战略分、现代省域与战略区域（详见第 6 节）。</li>
      <li><b>投降表决</b>：行动方可发起投降；双人需对方同意，多人由其余各方投票（赞成多于反对即通过）。投降方出局并清空领土（残局最后两方保留终局色块）。</li>
    </ul>

    <h3>2. 回合行动与费用（默认 V3.1）</h3>
    <p>各方轮流行动，标准每回合 <b>3 AP</b>（不结转）。每座城市每回合最多执行 1 次建设/工业化/抢修类行动；建设容量 T1/T2/T3/T4 = 1/2/3/3（占用 = 商业 1 + 交通等级 + 防御等级；工业化、抢修与动员不占普通容量）。</p>
    <table class="rules-actions">
      <tr><th>行动</th><th>消耗</th><th>说明</th></tr>
      <tr><td>扩张</td><td>1 AP + 金币</td><td>占领相邻中立城；费用 = 1 + ⌊领土/12⌋（有🌾粮仓放缓至 /14～16），后勤 L≤1 时 +1；沿完好铁路扩张减免 2～4 金，港口跨海减免 1 金。</td></tr>
      <tr><td>进攻</td><td>0 AP + 4 金</td><td>攻击相邻（或借道/游击可达）敌城；标准模式每方每回合限 1 次，剧情模式第 2 回合起可连攻；同一城每回合最多受攻 1 次。</td></tr>
      <tr><td>整军备战</td><td>2 AP + 6 金</td><td>积攒 <b>+1 战备攻势</b>（上限 +3）；攻城时生效，<b>仅攻克城池后消耗</b>，进攻受挫挂围攻不消耗。</td></tr>
      <tr><td>战备动员</td><td>0 AP + 4 金</td><td>每回合限 1 次，指定一座与敌陆路相邻的己方补给城，本回合防御 <b>+1</b>。</td></tr>
      <tr><td>工事 / 要塞</td><td>1A 4金 / 2A 8金</td><td>防御等级 1（工事）或直接建/升级为等级 2（要塞）；有效工业 I≥3 减 1 金（I=5 减 2 金），⚙钢铁与铁路工业网另享折扣。</td></tr>
      <tr><td>商业设施</td><td>2 AP + 6 金</td><td>该城产出 +1（人口 P≥4 再 +1），并作为产销网商业市场节点；每城限 1 个。</td></tr>
      <tr><td>交通设施</td><td>2 AP + 5 金</td><td>支援能力 +1（上限 2 级）；铁路沿线建 1 级即为铁路站点（天然枢纽自带 1 级）。</td></tr>
      <tr><td>工业化</td><td>2 AP + 6+ 金</td><td>提升工业 I（上限 T1=1、T2=2、T3/T4=3）；I≥3 享建设折扣、产销配对与抵抗 1 点围攻；⚡能源可减 2～3 金。</td></tr>
      <tr><td>抢修铁路</td><td>1 AP + 3 金</td><td>修复两端均归己方且补给正常的战损铁路；产销配对 ≥2 组时每回合享 1 次建设/抢修 −1 AP。</td></tr>
      <tr><td>修建铁路</td><td>2 AP + 8/10 金</td><td>在两座己方补给陆路邻城间自建铁路（山地/高原 10 金，每方上限 6 段，须从既有铁路或首都支线延伸）；享受全部干线支援、资源连通、产销网与战损抢修规则。</td></tr>
      <tr><td>发展方向</td><td>1 AP + 2 金</td><td>每城永久一次：经济（E+1/商业−1金）、交通（支援+1/交通−1金）、防御（D+1/工事要塞−1金）、综合（商交各−1金）。</td></tr>
      <tr><td>侦察</td><td>1 AP + 0 金</td><td>查看敌城防御等级（含隐藏工事）；同屏 PvP 与 AI 观战信息全公开，无需侦察。</td></tr>
      <tr><td>结束行动</td><td>0</td><td>剩余 AP 自动屯田：每 1 AP +2 金（单次最多 +6 金，受金币上限约束）。</td></tr>
    </table>

    <h3>3. 战斗、围攻与破防（V3.1 分层攻防）</h3>
    <p><b>进攻必须严格大于防御（攻 &gt; 防）才算攻克，平局守方胜。</b></p>
    <ul>
      <li><b>攻击力</b> = 基础 <b>4</b> + 交通/海运/铁路支援（合计 ≤3）+ 包围（相邻补给城 ≥3 加 1，≥5 加 2）+ 围攻（+2/+3/+4）+ 整军备战（≤+3）+ 战局/召集令/宗主保护加成。</li>
      <li><b>防御力</b> = 基础 <b>4</b> + 天然地形（平原 0 / 丘陵 1 / 山地·高原 2）+ 天然屏障（+1）+ 工事/要塞 + ⚙钢铁防（+1）+ 邻接支援（≤2）+ 动员（+1）+ 附庸守城加成 − 孤立惩罚 − 💎稀土破甲。</li>
      <li><b>围攻叠层与联军共享</b>：进攻受挫会挂围攻，下回合继续攻同一城依次获得 <b>+2 / +3 / +4</b> 围攻加成（孤立目标额外 +1，受上限 4 约束；有工事且 I≥3 的补给城可抵抗 1 点）。<b>联军盟友与宗藩伙伴共享并可接力叠加围攻层数</b>。</li>
      <li><b>铁路干线强援与后勤</b>：完好铁路连通首都且工业 I≥3 的铁路干线可提供最高 <b>+2</b> 进攻铁路支援（仍计入支援上限 3）；己方完好铁路区段 ≥8 段时，所有进攻费用 <b>−1 金</b>（最低 1 金）。</li>
      <li><b>战果与战损</b>：攻克后守方工事 −1、经过该城的铁路区段战损中断；若目标为有效工业 I≥3 城市，触发<b>战时缴获</b>（+3 金，扣敌最多 2 金，工业 −1，单城冷却 5 回合）。</li>
    </ul>

    <h3>4. 补给、产销网络与战略资源</h3>
    <ul>
      <li><b>补给与孤立</b>：通过己方领土/渡口（或通援盟友、和亲方、直属附庸宗主）连通首都即补给正常；否则<b>孤立</b>（无产出/无支援/不能建设出兵，工事保留）。孤立第 1/2～4/5～9 回合防御分别 <b>−1 / −2 / −3</b>，连续第 10 回合结算后失控变中立（首都永久豁免）。</li>
      <li><b>港口与海运</b>：⚓枢纽港（海运支援 +2）之间自动<b>枢纽港海运互通</b>；⚓区域港支援 +1。跨海 13 条 + 港澳台 9 条渡口支持跨海补给与进军。</li>
      <li><b>铁水产销网</b>：同一完好铁路/海运连通网内，工业中心（I≥3 站点/港口）与商业市场（商业中心/商业设施）自动配对（标准上限 3 组），每组 <b>+2 金</b>；≥2 组每回合获 1 次建设/抢修 −1 AP（标准模式另 +1 战略分）。</li>
      <li><b>四大控制型资源（共 36 处，需铁水连通首都点亮）</b>：
        <br>⚡<b>能源</b>：产销上限 +1～+2，工业化 −2～−3 金；
        <br>⚙<b>钢铁</b>：有工事/要塞城防守 +1，工事/要塞/抢修 −1～−2 金；
        <br>🌾<b>粮仓</b>：扩张涨价放缓（/14～16），断补给首回合免孤立惩罚；
        <br>💎<b>稀土</b>：1 座 1 跳破雾 + 破甲 1 点（钢铁/地形），2 座破甲 2 点（扩至屏障/工事），3 座+扩为 2 跳破雾（标准模式另 +1 战略分）。</li>
    </ul>

    <h3>4.5 战区指挥系统（V4.0 新增）</h3>
    <ul>
      <li><b>战区编制与指挥半径</b>：随领土规模陆续解锁 <b>1～5 个战区</b>（1 / 15 / 35 / 60 / 90 城）。可在己方补给正常的首都/省会/枢纽/核心城花 <b>1 AP + 6 金</b> 设立「战区司令部」（间隔 ≥2 跳）。每个司令部拥有<b>有限指挥半径（权重上限 6）</b>：普通陆路/海运每步计 2（最多覆盖 <b>3 格</b>），完好己方铁路每步计 1（沿铁路可投射 <b>6 格</b>）；超出半径或断连飞地归为「战区外」（无加成也无代价），修建或破袭铁路会实时改变战区覆盖范围。顶栏「战区视图」可一键查看各战区边界与盲区。</li>
      <li><b>次级补给源 &amp; 斩首指挥瘫痪</b>：战区司令部与首都断连后，可作为临时次级补给源为本战区相连城市额外维持 <b>3 回合</b> 补给；但一旦敌军攻陷司令部，原辖区立刻陷入 <b>2 回合「指挥瘫痪」</b>（战区加成失效、交通支援 −1）。</li>
      <li><b>四种战区态势</b>（切换 <b>0 AP + 3 金</b>，单战区冷却 2 回合；可在右侧「战区指挥」卡一键切换）：
        <br>· <b>⚔ 主攻（全军限 1 个）</b>：辖区出击攻 +1、军费 −1 金；代价：辖区防御 −1、维护 2 金/回合；
        <br>· <b>🛡 固守</b>：辖区补给城防御 +1、额外抵消 1 点围攻；代价：辖区禁止发起主动进攻；
        <br>· <b>🚆 后勤</b>：辖区建设/工业化/修铁路 −1 金，≥3 补给城每回合盈余 +2 金；代价：辖区防御 −1；
        <br>· <b>⚡ 机动</b>：邻接中立城扩张 −1 金、辖区抢修铁路 0 AP、进攻孤立敌城 +1 攻；代价：维护 1 金/回合。</li>
    </ul>

    <h3>5. 外交系统（三人及以上）</h3>
    <ul>
      <li><b>双向好感度（−100 ～ +100）</b>：全模式统一按双向好感运作（宿敌 ≤−76、敌视 ≤−41、戒备 ≤−16、中立 −15～15、友善 16～40、亲密 41～75、信赖 ≥76）。进攻、夺城、背盟会降好感；历史战局中每回合可遣使（1 AP + 3 金）增好感，或向盟友/宗藩输饷援助（1 AP + 6 金）。</li>
      <li><b>多方联盟与三档权限</b>：建盟 2 AP + 10 金、入盟 5 金、邀请 1 AP，退盟/背盟 10 金；人数上限 min(6, max(2, ceil(存活方/2)))。盟主每 5 回合可发召集令（1 AP + 5 金，持续至下回合末，选强攻 +1 或协饷 −2 金）。有双向外交的剧本按双方最低好感分为三档：
        <br>· <b>虚盟（&lt;16）</b>：仅互不攻击；
        <br>· <b>通援（16～40）</b>：开放补给借道；
        <br>· <b>联军（≥41）</b>：开放补给借道 + 跨盟友领土出击（上限 5 城，超过 2 城 +4 金远征费）+ 联军包围与共享围攻。</li>
      <li><b>预设锁定联盟（左上角徽标区分）</b>：
        <br>· <b>共赢（金色）</b>：开局成员不可退盟、共享最终胜利；<b>免 +4 金远征费、借道上限 12 城、同集团补给互通，队友阵亡时残留城池由最强存活队友接管</b>；
        <br>· <b>重组（青色）</b>：战时锁定，外敌覆灭后自动解散并转入战后重组与停战期；
        <br>· <b>战时（灰蓝）</b>：战时锁定，外敌覆灭后自动解散各自争霸。</li>
      <li><b>宗藩附庸（三档）</b>：称臣消耗 1 AP，宗主上限 min(3, floor(存活方/2))。三档差异：
        <br>· <b>直属附庸</b>：贡赋 20%（上限 4 金），借宗主补给，守城 +1 防，遭第三方进攻时宗主 2 回合内对其 +2 攻；领土达宗主 60% 或宗主世祚 &lt;40 时可花 10 金独立；
        <br>· <b>松散附庸</b>：贡赋 10%，守城 +1 防，宗主 5 回合内 +1 攻；第 5 回合起或宗主世祚 &lt;75/迁都时可独立；
        <br>· <b>自治附庸</b>：贡赋 5%，无守城加成，宗主 3 回合内 +1 攻；第 3 回合起即可自主独立。</li>
      <li><b>割地求和 &amp; 和亲</b>：割让非首都边境城（1 AP）换 5 回合停战（冷却 5 回合）；和亲（1 AP + 5 金，近代剧本禁用）8 回合互不侵犯、双方每回合 +2 金并共享 1 种战略资源，破约标准扣 10 金 / 剧情扣 5 世祚。</li>
    </ul>

    <h3>6. 剧情模式（世祚）与历史战局</h3>
    <ul>
      <li><b>核心规则</b>：全方开局世祚 100，归零出局。剧情模式<b>不计标准积分</b>（隐藏区域分/战略分/现代省域/战略区域，关闭按总分触发的追赶 AP）。收入上限 99、城市产出上限 12、金币上限 40；AP 按“补给城数 / 开局有归属总数”追加（≥20% +1，≥40% +2）。第 1 回合限进攻 1 次，第 2 回合起可连续进攻，新占城当回合不可作跳板。</li>
      <li><b>策略一 · 持续扣分</b>：每回合按原属失地距离加权流血（最多 −30，补给领土 ≥ 开局则免除）；首都陷落 −35；原属重镇失守每回合扣分（省会 −2 / 枢纽资源 −3，上限 −6，每 15 座豁免 1 座，新占重镇可 1:1 抵消）；补给领土 ≥ 开局 1.3 倍触发<b>开疆中兴</b>（每回合 +2）。</li>
      <li><b>策略二 · 易手即扣</b>：原属城/重镇易手一次性扣分（普通 1～3、重镇 5，反复易手递减）；首都陷落 −25 / 攻方 +10；无净失城且无压制可<b>稳局 +2</b>（上限 80）；连占 3 回合成为动态核心；非首都易手 3 次触发 5 回合<b>焦土</b>（期满归还最后占领方）；三人及以上局连续 6 回合主导全图 65% 且 1.8 倍于次席触发<b>天命所归</b>（落后方每回合 −1 至 −5）。</li>
      <li><b>终局消耗 &amp; 天下疲敝</b>：无回合限制时，残局只剩两方（纯双人从第 50 回合起）进入终局消耗；三方及以上到第 50 回合进入天下疲敝：存活方每回合 −1 世祚、稳局与中兴失效、停止新结自由联盟，且<b>第 50 / 60 / 70 回合起进攻方额外获得 +1 / +2 / +3 久战破城攻势</b>，防止铁桶死局。</li>
      <li><b>历史战局机制</b>：全部 20 个古代剧本均启用<b>时代经济权重</b>（上古/唐宋/明清不同地区产出权重）与历史双向好感；部分剧本含<b>前期攻势（+1 攻）</b>、<b>财政节流</b>、<b>守城储备</b>、<b>敌后游击根据地（地图“游”标）</b>与<b>阶段目标</b>（可在右侧势力卡查看，达成回世祚 +8、整军 +1 与专属奖励）。</li>
      <li><b>全部 27 个剧本</b>：-280、-206、200、262、327、383、384/6、386/12、395/12、409、449、572、619/4、639/12、756、943、1111、1208、1363、1644/9、1920/7、1926/7、1937/7、1940/8、1948/9、1949/4、2026。</li>
    </ul>

    <h3>7. 地图、界面与操作提示</h3>
    <ul>
      <li><b>全图规模</b>：共 391 个地级行政区（默认 347，开跨海 367，开港澳台 371，全开 391）；三沙在右下角卡片点选。顶栏「城市图鉴」可查全部城市属性。</li>
      <li><b>实用工具</b>：顶栏提供<b>AI 速度（1× / 3× / ⚡极速）</b>与<b>⏸ 暂停/▶ 继续</b>（不影响 AI 思考质量）、<b>战线高亮</b>、<b>阵营视图</b>；右下角战报支持<b>「只看我相关」</b>过滤。</li>
      <li><b>规则版本</b>：默认采用 <b>V3.1 完整规则</b>；喜欢极简对局可在开局选 <b>V1.0 经典精简</b>（无六维城市/铁路/资源，纯基础 3 vs 3）；V1.1～V3.0 等历代过渡版本收纳在「更多历史规则版本（高级）」折叠栏中。</li>
    </ul>
    <p class="rules-note">快捷键：<b>Tab</b> 切换战线高亮 · <b>E</b> 扩张 · <b>A</b> 进攻 · <b>F</b> 修工事 · <b>0</b> 回到全国 · <b>Esc</b> 关闭面板/取消选中 · <b>空格</b>（AP 为 0 时）结束行动。</p>`;
    $('#rulesModal').classList.remove('hidden');
  }

  // ------------------------------------------------------------------ 侧栏高度拖拽
  function setupSideSplitter() {
    const side = $('#side');
    const split = $('#sideSplitter');
    const log = side && side.querySelector('.logcard');
    if (!side || !split || !log) return;
    const KEY = 'shanyu.sideLogHeight';
    const MIN_LOG = 120;
    const MIN_SCROLL = 80;
    let drag = null;
    const bounds = () => {
      const cs = getComputedStyle(side);
      const inner = side.clientHeight - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0);
      const gaps = (parseFloat(cs.rowGap) || 0) * 2;
      return [MIN_LOG, Math.max(MIN_LOG, inner - gaps - split.offsetHeight - MIN_SCROLL)];
    };
    const apply = (height, persist) => {
      const [lo, hi] = bounds();
      const h = Math.round(Math.max(lo, Math.min(hi, height)));
      side.style.setProperty('--log-h', `${h}px`);
      if (persist) { try { localStorage.setItem(KEY, String(h)); } catch {} }
    };
    let saved = null;
    try { saved = parseFloat(localStorage.getItem(KEY)); } catch {}
    apply(Number.isFinite(saved) && saved > 0 ? saved : (log.getBoundingClientRect().height || 260), false);
    const moveDrag = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      apply(drag.h - (e.clientY - drag.y), false);
    };
    const endDrag = (e) => {
      if (!drag || (e && e.pointerId !== drag.id)) return;
      const id = drag.id;
      drag = null;
      document.body.classList.remove('side-resizing');
      window.removeEventListener('pointermove', moveDrag);
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
      if (split.hasPointerCapture && split.hasPointerCapture(id)) split.releasePointerCapture(id);
      apply(log.getBoundingClientRect().height, true);
    };
    split.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      drag = { id: e.pointerId, y: e.clientY, h: log.getBoundingClientRect().height };
      try { split.setPointerCapture(e.pointerId); } catch {}
      document.body.classList.add('side-resizing');
      window.addEventListener('pointermove', moveDrag);
      window.addEventListener('pointerup', endDrag);
      window.addEventListener('pointercancel', endDrag);
    });
    split.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      apply(log.getBoundingClientRect().height + (e.key === 'ArrowUp' ? 20 : -20), true);
    });
    window.addEventListener('resize', () => apply(log.getBoundingClientRect().height, false));
  }

  // ------------------------------------------------------------------ 初始化
  try {
    buildMap(); fillPresets(); fillStoryScenarios(); syncSetupStory();
    $('#optTotalPlayers').onchange = () => { syncStdHumanOptions(); updateModeHint(); };
    $('#optHumanCount').onchange = () => { $('#optMode').value = computeStdMode(+$('#optTotalPlayers').value || 2, +$('#optHumanCount').value); updateModeHint(); };
    $('#optStoryPlayMode').onchange = () => { syncSetupStory(); updateModeHint(); };
    const btnLogMine = $('#btnLogMine');
    if (btnLogMine) btnLogMine.onclick = (e) => { e.stopPropagation(); logMineOnly = !logMineOnly; renderLog(); };
    const btnAiSpeed = $('#btnAiSpeed');
    if (btnAiSpeed) btnAiSpeed.onclick = () => {
      const idx = AI_SPEEDS.indexOf(aiSpeed);
      aiSpeed = AI_SPEEDS[(idx + 1) % AI_SPEEDS.length];
      try { localStorage.setItem(AI_SPEED_KEY, aiSpeed); } catch {}
      syncAiControls();
      if (!aiPaused) tick();
    };
    const btnAiPause = $('#btnAiPause');
    if (btnAiPause) btnAiPause.onclick = () => {
      aiPaused = !aiPaused;
      if (aiPaused) { clearTimeout(aiTimer); cancelAiPending(); syncAiControls(); render(); }
      else { syncAiControls(); tick(); }
    };
    $('#optMatchType').onchange = () => { syncSetupStory(); updateModeHint(); }; $('#optStoryScenario').onchange = () => { syncSetupStory(); updateModeHint(); }; $('#optStoryScore').onchange = updateMatchHint; $('#optAiDifficulty').onchange = updateDifficultyHint; updateModeHint(); setupSideSplitter(); $('#btnSpecial').style.opacity = showSpecial ? 1 : .5; $('#btnTargets').style.opacity = showTargets ? 1 : .5; $('#btnBlocView').style.opacity = showBlocView ? 1 : .5; if ($('#btnTheaterView')) $('#btnTheaterView').style.opacity = showTheaterView ? 1 : .5; refreshResumeButton(); render();
  } catch (err) {
    console.error('初始化地图失败', err);
  }
  window.__game = { get G() { return G; }, E };
})();











