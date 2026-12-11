/* 山河对弈 · 界面与流程控制。规则全部在 Engine 中，这里只负责渲染与输入。 */
(function () {
  'use strict';
  const E = window.Engine, AIx = window.AI, D = window.GAME_DATA;
  const $ = (s) => document.querySelector(s);
  const NS = 'http://www.w3.org/2000/svg';
  const PN = E.PNAME;

  let G = null, graph = null, cfg = null, ctrl = { red: 'human', blue: 'human' };
  let sel = null, aiTimer = null, showSpecial = false, spectatorOver = false;
  /** 1P VS 2P 模式：双方信息全公开（防御等级、战报、侦察不可用） */
  const openInfo = () => !!cfg && cfg.mode === 'pvp-open';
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
      g.append(nm, cap, lv); mk.appendChild(g);
      marks[r.id] = { nm, cap, lv };
    }
    $('#provMesh').setAttribute('d', D.provMesh);
    $('#outline').setAttribute('d', D.outline);
    applyView();
  }
  function text(cls, t, x, y) {
    const e = document.createElementNS(NS, 'text');
    e.setAttribute('class', cls); e.setAttribute('x', x); e.setAttribute('y', y); e.textContent = t; return e;
  }

  // ------------------------------------------------------------------ 视图（缩放 / 平移）
  function applyView() {
    vp.setAttribute('transform', `translate(${view.x} ${view.y}) scale(${view.k})`);
    updateLabelVisibility();
  }
  function updateLabelVisibility() {
    const k = view.k; const maxTier = k < 1.5 ? 1 : k < 2.4 ? 2 : k < 4 ? 3 : 4;
    const fsz = (8.5 / k).toFixed(2), fsm = (7.5 / k).toFixed(2);
    for (const id in marks) {
      const m = marks[id];
      const on = (+m.nm.dataset.tier <= maxTier || m.nm.dataset.cap === '1') && (!G || true);
      m.nm.classList.toggle('show', on);
      m.nm.style.fontSize = fsz + 'px'; m.nm.style.display = on ? 'block' : 'none';
      m.cap.style.fontSize = (11 / k).toFixed(2) + 'px';
      m.lv.style.fontSize = (7 / k < 1.6 ? 1.6 : 7 / k).toFixed(2) + 'px';
      m.lv.style.display = k >= 1.25 || m.lv.dataset.big ? 'block' : 'none';
    }
    const sm = els['460300'];
    if (sm) sm.style.display = k > 1.05 ? '' : 'none';
  }
  function toSvg(cx, cy) { const pt = svg.createSVGPoint(); pt.x = cx; pt.y = cy; const m = svg.getScreenCTM().inverse(); const q = pt.matrixTransform(m); return { x: q.x, y: q.y }; }
  function zoomAt(factor, cx, cy) {
    const nk = Math.max(0.9, Math.min(14, view.k * factor)); factor = nk / view.k;
    const p = toSvg(cx, cy);
    view.x = p.x - (p.x - view.x) * factor; view.y = p.y - (p.y - view.y) * factor; view.k = nk;
    applyView();
  }
  svg.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.deltaY < 0 ? 1.18 : 1 / 1.18, e.clientX, e.clientY); }, { passive: false });
  let drag = null;
  svg.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false, id: e.pointerId }; });
  window.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) > 5) { drag.moved = true; svg.classList.add('dragging'); hideTip(); }
    if (drag.moved) {
      const a = toSvg(drag.x, drag.y), b = toSvg(e.clientX, e.clientY);
      view.x = drag.vx + (b.x - a.x); view.y = drag.vy + (b.y - a.y); applyView();
    }
  });
  window.addEventListener('pointerup', (e) => {
    if (!drag) return;
    const d = drag; drag = null; svg.classList.remove('dragging');
    if (!d.moved) { const t = document.elementFromPoint(e.clientX, e.clientY); if (t && t.dataset && t.dataset.id && t.closest('#regLayer, #sanshaInset')) selectRegion(t.dataset.id); else if (t && t.closest('#map')) selectRegion(null); }
  });
  $('#zIn').onclick = () => { const r = svg.getBoundingClientRect(); zoomAt(1.4, r.left + r.width / 2, r.top + r.height / 2); };
  $('#zOut').onclick = () => { const r = svg.getBoundingClientRect(); zoomAt(1 / 1.4, r.left + r.width / 2, r.top + r.height / 2); };
  $('#zReset').onclick = () => { view = { k: 1, x: 0, y: 0 }; applyView(); };

  // 悬停提示
  svg.addEventListener('mousemove', (e) => {
    if (drag && drag.moved) return;
    const t = e.target;
    if (!t.dataset || !t.dataset.id || !t.closest('#regLayer, #sanshaInset')) return hideTip();
    showTip(t.dataset.id, e);
  });
  svg.addEventListener('mouseleave', hideTip);
  function hideTip() { $('#tip').classList.add('hidden'); }
  function showTip(id, e) {
    const r = RMAP[id]; const tip = $('#tip');
    const wrap = $('#mapWrap').getBoundingClientRect();
    let h = `<b>${r.name}</b> <span class="hint">${r.prov}</span><br>`;
    if (!graph.idSet.has(id)) h += '<span class="hint">不参与本局（岛屿/未开放）</span>';
    else {
      h += `${E.TERRAIN_NAME[r.terrain]} · ${ownerLabel(id)}`;
      const lv = levelText(id); if (lv) h += ` · 防御 ${lv}`;
    }
    tip.innerHTML = h; tip.classList.remove('hidden');
    tip.style.left = Math.min(e.clientX - wrap.left + 14, wrap.width - 200) + 'px';
    tip.style.top = (e.clientY - wrap.top + 14) + 'px';
  }

  // ------------------------------------------------------------------ 视角 / 信息可见性
  function viewer() {
    if (!G) return null;
    if (G.phase === 'over' || cfg.mode === 'eve' || openInfo()) return null;
    return 'red';
  }
  const humanTurn = () => G && (G.phase === 'pick' || G.phase === 'playing') && ctrl[G.current] === 'human';
  function ownerLabel(id) { const o = G && G.owner[id]; return o ? PN[o] + (G.players[o].capital === id ? '首都' : '') : '中立'; }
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
    renderMap(); renderTop(); renderPlayers(); renderRegionPanel(); renderLog(); renderBanner();
  }
  const RMAP = {}; for (const r of D.regions) RMAP[r.id] = r;
  const ZONE_COLORS = ['#f2c14e', '#4ea3ff', '#7bd389', '#ff8a5c', '#c792ea', '#4dd0e1', '#ff6b9d', '#a3e635', '#f59e0b', '#93c5fd', '#fb7185', '#34d399'];
  const ZONES_OF = {};
  for (const z of (D.zones || [])) for (const id of z.members) (ZONES_OF[id] || (ZONES_OF[id] = [])).push(z);
  function renderZones() {
    const layer = $('#zoneLayer');
    if (!layer) return;
    if (!showSpecial || !G || !graph) { layer.innerHTML = ''; return; }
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
  const codexState = { q: '', tier: 'all', trait: 'all', sort: 'tier' };
  function renderMap() {
    const v = viewer();
    for (const id in els) {
      const r = RMAP[id]; const el = els[id];
      let c = 'reg';
      if (!G || !graph.idSet.has(id)) c += ' off';
      else if (G.owner[id]) c += ' o-' + G.owner[id] + (G.supplied[id] || G.phase !== 'playing' ? '' : ' iso');
      else c += ' n-' + r.terrain;
      el.setAttribute('class', c + (el.classList.contains('flash-capture') ? ' flash-capture' : '') + (el.classList.contains('flash-repel') ? ' flash-repel' : ''));
      const m = marks[id];
      if (!m) continue;
      let capTxt = '', lvTxt = '';
      if (G && graph.idSet.has(id)) {
        const o = G.owner[id];
        if (o && G.players[o].capital === id) capTxt = '★';
        const li = levelInfo(id);
        if (li) { lvTxt = li.known ? (li.n > 0 ? '●'.repeat(li.n) : '') : ''; m.lv.classList.toggle('stale', !!li.stale); m.lv.dataset.big = li.known && li.n > 0 ? '1' : ''; }
        if (!li) m.lv.dataset.big = '';
        if (G.rules.city) { const f = G.fac[id]; const fx = (f.com ? '商' : '') + (f.tr ? '交'.repeat(f.tr) : ''); if (fx) { lvTxt += (lvTxt ? ' ' : '') + fx; m.lv.dataset.big = '1'; } }
      } else m.lv.dataset.big = '';
      const mk = [];
      if (capTxt) mk.push('<tspan class="mk-cap">★</tspan>');
      if (r.provCap) mk.push('<tspan class="mk-prov">◎</tspan>');
      if (r.hub) mk.push('<tspan class="mk-hub">○</tspan>');
      if (r.port) mk.push(`<tspan class="mk-port${r.port}">⚓\uFE0E</tspan>`);
      if (r.coast) mk.push('<tspan class="mk-coast">≈</tspan>');
      if ((ZONES_OF[id] || []).length) mk.push('<tspan class="mk-zone">※</tspan>');
      m.cap.textContent = ''; m.nm.innerHTML = mk.join('') + (mk.length ? ' ' : '') + r.short; m.nm.dataset.cap = capTxt ? '1' : ''; m.lv.textContent = lvTxt;
      m.nm.style.fill = G && G.owner[id] ? '#fff' : '#1a2430';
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
      card.classList.toggle('o-red', o === 'red'); card.classList.toggle('o-blue', o === 'blue');
      card.classList.toggle('capital', cap);
      const ownerEl = $('#sanshaOwner');
      if (ownerEl) { ownerEl.textContent = o ? PN[o] + (cap ? ' ★' : '') : '中立'; ownerEl.className = 'sansha-owner' + (o ? ' ' + o : ''); }
    }
    renderZones();
    renderHighlights();
    updateLabelVisibility();
  }
  function buildSeaMask() {
    if (SEA_MASK) return SEA_MASK;
    const S = 4, W = Math.ceil(1000 / S), H = Math.ceil(842 / S);
    const cv = document.createElement('canvas'); cv.width = 1000; cv.height = 842;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff';
    for (const r of D.regions) {
      if (r.kind === 'sansha') continue;
      try { ctx.fill(new Path2D(r.d)); } catch (e) { /* ignore */ }
    }
    const data = ctx.getImageData(0, 0, 1000, 842).data;
    const land = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const px = Math.min(999, x * S + 2), py = Math.min(841, y * S + 2);
      if (data[(py * 1000 + px) * 4 + 3] > 8) land[y * W + x] = 1;
    }
    const blocked = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!land[y * W + x]) continue;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && nx < W && ny >= 0 && ny < H) blocked[ny * W + nx] = 1;
      }
    }
    SEA_MASK = { S, W, H, blocked };
    return SEA_MASK;
  }
  function seaCellAt(m, x, y) {
    const cx = Math.max(0, Math.min(m.W - 1, Math.floor(x / m.S)));
    const cy = Math.max(0, Math.min(m.H - 1, Math.floor(y / m.S)));
    if (!m.blocked[cy * m.W + cx]) return { x: cx, y: cy };
    let best = null, bestD = Infinity;
    for (let r = 1; r < 80 && !best; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || nx >= m.W || ny < 0 || ny >= m.H) continue;
        if (m.blocked[ny * m.W + nx]) continue;
        const d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = { x: nx, y: ny }; }
      }
    }
    return best;
  }
  function seaCellToward(m, x1, y1, x2, y2) {
    for (let i = 0; i <= 200; i++) {
      const t = i / 200;
      const c = seaCellAt(m, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t);
      if (c && t > 0.02) return c;
    }
    return seaCellAt(m, x1, y1) || seaCellAt(m, x2, y2);
  }
  function rdp(pts, eps) {
    if (pts.length < 3) return pts;
    const first = pts[0], last = pts[pts.length - 1];
    let maxD = -1, idx = -1;
    const dx = last.x - first.x, dy = last.y - first.y, len = Math.hypot(dx, dy) || 1;
    for (let i = 1; i < pts.length - 1; i++) {
      const d = Math.abs(dy * pts[i].x - dx * pts[i].y + last.x * first.y - last.y * first.x) / len;
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > eps && idx > 0) {
      return rdp(pts.slice(0, idx + 1), eps).slice(0, -1).concat(rdp(pts.slice(idx), eps));
    }
    return [first, last];
  }
  function smoothPath(pts) {
    let p = pts;
    for (let pass = 0; pass < 2; pass++) {
      if (p.length < 3) break;
      const q = [p[0]];
      for (let i = 0; i < p.length - 1; i++) {
        const a = p[i], b = p[i + 1];
        q.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
        q.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
      }
      q.push(p[p.length - 1]);
      p = q;
    }
    return p;
  }
  function buildSeaRoute(a, b) {
    const m = buildSeaMask();
    if (!m) return null;
    const ra = RMAP[a], rb = RMAP[b];
    const start = seaCellToward(m, ra.lx, ra.ly, rb.lx, rb.ly);
    const end = seaCellToward(m, rb.lx, rb.ly, ra.lx, ra.ly);
    if (!start || !end) return null;
    const N = m.W * m.H, s = start.y * m.W + start.x, e = end.y * m.W + end.x;
    if (s === e) return [{ x: (start.x + .5) * m.S, y: (start.y + .5) * m.S }];
    const parent = new Int32Array(N); parent.fill(-2);
    const q = new Int32Array(N); let head = 0, tail = 0;
    parent[s] = -1; q[tail++] = s;
    const DX = [1, -1, 0, 0, 1, 1, -1, -1], DY = [0, 0, 1, -1, 1, -1, 1, -1];
    let found = false;
    while (head < tail) {
      const cur = q[head++];
      if (cur === e) { found = true; break; }
      const x = cur % m.W, y = (cur / m.W) | 0;
      for (let k = 0; k < 8; k++) {
        const nx = x + DX[k], ny = y + DY[k];
        if (nx < 0 || nx >= m.W || ny < 0 || ny >= m.H) continue;
        const ni = ny * m.W + nx;
        if (m.blocked[ni] || parent[ni] !== -2) continue;
        if (k >= 4) {
          if (m.blocked[y * m.W + nx] || m.blocked[ny * m.W + x]) continue;
        }
        parent[ni] = cur; q[tail++] = ni;
      }
    }
    if (!found) return null;
    const cells = [];
    for (let cur = e; cur !== -1; cur = parent[cur]) cells.push(cur);
    cells.reverse();
    let pts = cells.map((ci) => ({ x: ((ci % m.W) + .5) * m.S, y: (((ci / m.W) | 0) + .5) * m.S }));
    if (pts.length > 140) pts = pts.filter((_, i) => i % Math.ceil(pts.length / 140) === 0);
    pts = rdp(pts, 5);
    pts = smoothPath(pts);
    return pts;
  }
  function seaRoute(a, b) {
    const key = a < b ? a + '|' + b : b + '|' + a;
    if (!SEA_ROUTES.has(key)) {
      let pts = null;
      try { pts = buildSeaRoute(a, b); } catch (e) { pts = null; }
      SEA_ROUTES.set(key, pts);
    }
    return SEA_ROUTES.get(key);
  }
  function coastPoint(id, other) {
    const r = RMAP[id], o = RMAP[other], el = els[id];
    const cx = r.lx, cy = r.ly, tx = o.lx, ty = o.ly;
    if (!el || !el.isPointInFill) return { x: cx, y: cy };
    const svg = $('#map'), dx = tx - cx, dy = ty - cy, len = Math.hypot(dx, dy) || 1;
    let last = { x: cx, y: cy };
    for (let i = 0; i <= 80; i++) {
      const t = i / 80, pt = svg.createSVGPoint();
      pt.x = cx + dx * t; pt.y = cy + dy * t;
      let inside = false;
      try { inside = el.isPointInFill(pt); } catch (e) { return { x: cx, y: cy }; }
      if (!inside) return { x: last.x + dx / len * 4, y: last.y + dy / len * 4 };
      last = { x: pt.x, y: pt.y };
    }
    return last;
  }
  function renderHighlights() {
    const hl = $('#hlLayer'); hl.textContent = '';
    if (!G) return;
    const add = (id, cls) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', RMAP[id].d); p.setAttribute('class', 'hl ' + cls); hl.appendChild(p); };
    if (humanTurn() && G.phase === 'playing' && G.mustChoose !== G.current) {
      // 选中地区的邻接
      if (sel) {
        const p = G.current;
        for (const n of graph.nb[sel]) add(n, 'nbr');
      }
    }
    if (humanTurn() && G.phase === 'playing' && G.mustChoose === G.current) for (const id of E.ownedIds(G, G.current)) add(id, 'cap');
    if (G.phase === 'pick' && G.rules.capitalPool && G.g.data.capitalPool) for (const c of G.g.data.capitalPool) if (!G.owner[c.id]) add(c.id, 'cap');
    if (sel && graph.idSet.has(sel)) add(sel, 'sel');
    // 海运渡口
    const sl = $('#seaLayer'); sl.textContent = '';
    for (const [a, b] of graph.seaPairs) {
      if (RMAP[a].kind === 'sansha' || RMAP[b].kind === 'sansha') continue;
      const pa = coastPoint(a, b), pb = coastPoint(b, a);
      const x1 = pa.x, y1 = pa.y, x2 = pb.x, y2 = pb.y;
      if (Math.hypot(x2 - x1, y2 - y1) < 2) continue;
      const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      const bend = Math.min(48, len * 0.30);
      let cx = mx + nx * bend, cy = my + ny * bend;
      const ox = mx - nx * bend, oy = my - ny * bend;
      if (ox + oy > cx + cy) { cx = ox; cy = oy; }
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', `M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`);
      p.setAttribute('class', 'sea-route');
      p.dataset.pair = RMAP[a].short + '-' + RMAP[b].short;
      sl.appendChild(p);
    }
  }

  function renderTop() {
    if (!G) return;
    $('#roundBox').innerHTML = G.phase === 'pick' ? '<b>选择首都</b>' : `回合 <b>${Math.min(G.round, G.rules.rounds)}</b> / ${G.rules.rounds}`;
    const tb = $('#turnBox');
    if (G.phase === 'over') { tb.className = 'turnbox'; tb.textContent = '对局结束'; return; }
    tb.className = 'turnbox ' + G.current;
    tb.textContent = `${PN[G.current]}${G.current === G.first ? '（先手）' : '（后手）'}${ctrl[G.current] === 'ai' ? ' · AI' : ''}`;
  }
  function pips(n, total, bonusFrom) {
    let h = '<span class="pips">';
    for (let i = 0; i < total; i++) h += `<i class="pip ${i < n ? 'on' : ''} ${i >= bonusFrom ? 'bonus' : ''}"></i>`;
    return h + '</span>';
  }
  function renderPlayers() {
    const box = $('#players'); if (!G) { box.innerHTML = ''; return; }
    let h = '';
    for (const p of ['red', 'blue']) {
      const pl = G.players[p], sc = E.scoreParts(G, p);
      const cap = pl.capital ? RMAP[pl.capital].short : '—';
      const active = G.phase !== 'over' && G.current === p;
      const apTotal = Math.max(G.rules.ap, pl.ap);
      h += `<div class="pcard ${p} ${active ? 'active' : ''}"><i class="dot"></i>
        <div class="hd"><b>${PN[p]}</b><span class="tag">${ctrl[p] === 'ai' ? 'AI' : '玩家'} · ${G.first === p ? '先手' : '后手'}</span><span class="big" title="总分 = 领土 + 区域 + 战略">${sc.total}</span></div>
        <div class="row"><span>领土 <b>${sc.s1}</b></span><span>区域分 <b>${sc.s2}</b></span><span>战略分 <b>${sc.s3}</b></span></div>
        <div class="row"><span>金币 <b>${pl.gold}</b>/${G.rules.goldCap}</span><span>首都 <b>${cap}</b></span><span>省域 <b>${E.provinceControl(G, p).length}</b></span></div>
        ${active && G.phase === 'playing' ? `<div class="row"><span>行动力 ${pips(pl.ap, apTotal, G.rules.ap)}</span></div>` : ''}
        ${G.rules.city && G.phase !== 'pick' ? `<div class="row"><span>每回合收入 <b>+${E.cityIncome(G, p).income}</b>（城市产出 ${E.cityIncome(G, p).output}/${G.rules.cityOutputCap}）</span><span>战略区域 <b>${(pl.zones || []).length}</b></span></div>` : ''}</div>`;
    }
    box.innerHTML = h;
    const L = G.lead;
    $('#leadMeter').innerHTML = `胜利条件：占领 ≥60% 地区，或领先 ${G.rules.leadDiff} 分并保持 ${G.rules.leadRounds} 个完整回合${L.who ? ` ｜ <b style="color:var(--gold)">${PN[L.who]}已领先 ${L.count}/${G.rules.leadRounds}</b>` : ''}`;
  }

  function renderBanner() {
    const b = $('#banner');
    if (!G) return b.classList.add('hidden');
    let t = '';
    if (G.phase === 'pick') t = `${PN[G.current]}请点击地图选择首都（${G.rules.capitalPool ? '只能从黄色虚线标出的候选城市中选；' : ''}两个首都至少相隔 ${G.rules.capitalMinDistance} 条邻接边；未参与本局的岛屿不可选）`;
    else if (G.phase === 'playing' && G.mustChoose) t = `${PN[G.mustChoose]}首都已失守，请在己方领土中选择新首都`;
    if (t && ctrl[G.current] === 'ai') t = `${PN[G.current]}（AI）正在思考…`;
    b.textContent = t; b.classList.toggle('hidden', !t);
  }

  function chip(c, t) { return `<span class="chip ${c}">${t}</span>`; }
  function renderRegionPanel() {
    const box = $('#regionPanel'); const endRow = $('#endRow');
    endRow.innerHTML = '';
    if (!G) { box.innerHTML = '<h4>区域</h4><div class="hint">开始新对局后，点击地图上的任一地区查看详情并行动。</div>'; return; }
    if (G.phase === 'playing' && humanTurn() && !G.mustChoose) {
      endRow.innerHTML = `<button id="btnEnd" class="${G.players[G.current].ap > 0 ? '' : 'primary'}">${G.players[G.current].ap > 0 ? `结束行动（休整，剩 ${G.players[G.current].ap} AP 作废）` : '结束行动'}</button>`;
      $('#btnEnd').onclick = () => humanEnd();
    }
    if (!sel) { box.innerHTML = '<h4>区域</h4><div class="hint">点击地图选择一个地区。地图颜色只是状态的显示；所有操作都在这里确认。</div>'; return; }
    const r = RMAP[sel]; const ok = graph.idSet.has(sel);
    let h = `<div class="rp-title">${r.name}<small>${r.prov}</small></div>`;
    if (!ok) { box.innerHTML = h + '<div class="hint">该地区不参与本局（海岛 / 港澳台 / 未开放跨海）。</div>'; return; }
    const o = G.owner[sel];
    h += chip('t-' + r.terrain, E.TERRAIN_NAME[r.terrain] + (G.rules.city ? '' : ' 防+' + G.rules.terrain[r.terrain]));
    if (G.rules.city) h += chip('', 'T' + r.tier + ' 城市') + r.traits.map((t) => chip('sp', E.TRAIT_NAME[t])).join('');
    h += o ? chip(o, PN[o] + (G.players[o].capital === sel ? ' 首都' : '')) : chip('', '中立');
    if (o && !G.supplied[sel]) h += chip('', '孤立');
    const spx = [];
    if (G.rules.city && G.rules.pointsByS) {
      const sp = Math.max(0, r.attr.S - G.rules.pointsBySBase);
      if (sp) spx.push('战略 +' + sp);
    } else {
      if (r.provCap) spx.push('省会 +' + G.rules.pointsProvCap); if (r.coast) spx.push('沿海 +' + G.rules.pointsCoast); if (r.hub) spx.push('枢纽 +' + G.rules.pointsHub);
    }
    h += spx.map((x) => chip('sp ' + (G.claimed[sel] ? 'claimed' : ''), x)).join('');
    if (G.rules.city) h += cityBlock(sel);
    h += '<div class="rp-kv">';
    const li = levelInfo(sel);
    if (o) h += `<span>防御等级</span><span>${li && li.known ? li.n + ' / ' + G.rules.maxLevel + (li.stale ? '（旧情报，可能已变化）' : '') : '未知（需要侦察）'}</span>`;
    const pr = graph.provinces[r.pid];
    if (pr.controllable) {
      const v = viewer() || (G.current);
      const me = E.provinceProgress(G, v, r.pid), en = E.provinceProgress(G, E.OPP[v], r.pid);
      h += `<span>省域</span><span>${r.prov}：${PN[v]} ${me.own}/${me.total}（需 ${me.need}） · ${PN[E.OPP[v]]} ${en.own}</span>`;
    } else h += `<span>省域</span><span>${r.prov}（直辖市/特区，无省域奖励）</span>`;
    h += `<span>相邻</span><span>${graph.nb[sel].length} 个地区</span></div>`;

    // 行动按钮
    const p = G.current;
    if (G.phase === 'pick') {
      if (humanTurn()) {
        const err = E.capitalCheck(G, p, sel);
        h += `<div class="acts"><button class="act ${err ? '' : 'good'}" id="btnPick" ${err ? 'disabled' : ''}><span class="t">设为${PN[p]}首都</span><span class="d">${err || `首都初始防御 ${G.rules.capitalLevel}，每回合 +${G.rules.capitalIncome} 金币。注意地形与周围邻居数。`}</span></button></div>`;
      }
    } else if (G.phase === 'playing' && humanTurn()) {
      if (G.mustChoose === p) {
        const can = o === p;
        h += `<div class="acts"><button class="act ${can ? 'good' : ''}" id="btnMove" ${can ? '' : 'disabled'}><span class="t">迁都至此</span><span class="d">${can ? '免费。新首都保留该地区当前防御等级。' : '必须选择己方地区'}</span></button></div>`;
      } else {
        h += '<div class="acts">';
        const types = !o ? ['expand'] : o === p ? (G.rules.city ? ['commerce', 'transport', 'fort', 'fortress'] : ['build']) : (openInfo() ? ['attack'] : ['attack', 'scout']);
        for (const t of types) h += actButton(t, p, sel);
        if (G.rules.city && o === p) h += devButtons(p, sel);
        h += '</div>';
      }
    }
    // 相邻地区
    h += '<div class="nbrs">' + graph.nb[sel].map((n) => `<span class="n ${G.owner[n] || ''}" data-n="${n}">${RMAP[n].short}</span>`).join('') + '</div>';
    box.innerHTML = '<h4>区域</h4>' + h;
    box.querySelectorAll('.n').forEach((el) => (el.onclick = () => selectRegion(el.dataset.n)));
    const bp = $('#btnPick'); if (bp) bp.onclick = () => humanPick(sel);
    const bm = $('#btnMove'); if (bm) bm.onclick = () => humanRelocate(sel);
    box.querySelectorAll('[data-act]').forEach((b) => (b.onclick = () => humanAct(b.dataset.act, sel, b.dataset.dir)));
  }
  const BAR = (n) => '<span class="bar">' + '■'.repeat(n) + '<i>' + '■'.repeat(5 - n) + '</i></span>';
  function cityBlock(id) {
    const r = RMAP[id], a = r.attr, f = G.fac[id], o = G.owner[id];
    const vis = !viewer() || !o || o === viewer();
    let h = '<div class="attrs">' + [['经济', 'E'], ['防御', 'D'], ['交通', 'T'], ['人口', 'P'], ['战略', 'S'], ['后勤', 'L']].map(([n, k]) => `<span>${n}</span>${BAR(a[k])}`).join('') + '</div>';
    h += `<div class="rp-kv"><span>天然防御</span><span>+${E.naturalDef(G, id)}（由防御属性 ${E.effD(G, id)} 换算，上限 +2）</span>`;
    if (E.hasTrait(G, id, 'barrier')) h += `<span>天然屏障</span><span>${G.supplied[id] ? '+1 防御（补给正常）' : '孤立：失效'}</span>`;
    if (r.hub) h += `<span>交通枢纽</span><span>自身支援 +1；邻接己方地区支援光环 +1</span>`;
    if (r.coast) h += `<span>沿海</span><span>V2.0 仅地理标记，无额外结算</span>`;
    if (r.port) h += `<span>港口</span><span>${r.port === 1 ? '枢纽港 · 海运支援 +2' : '区域港口 · 海运支援 +1'}（仅跨海战斗）</span>`;
    if (vis) { const dp = E.defensePower(G, id, G.level[id]); h += `<span>当前防御力</span><span>${dp.total}（天然 ${dp.terrain}${dp.barrier ? ' + 屏障 ' + dp.barrier : ''} + 工事 ${dp.level} + 支援 ${dp.support}，加成上限 +${G.rules.cityDefBonusCap}）</span>`; }
    h += `<span>基础产出</span><span>${Math.floor((E.effE(G, id) + 1) / 2)} 金币/回合${f.com ? ' + 商业设施' : ''}</span>`;
    if (o) h += `<span>支援能力</span><span>${E.supAbility(G, id)} / 2${G.supplied[id] ? '' : '（孤立，失效）'}</span>`;
    h += `<span>建设容量</span><span>${vis ? E.capacityUsed(G, id) : '?'} / ${r.capacity}（商业 ${f.com}，交通 ${f.tr}，防御 ${vis && o ? G.level[id] : '?'}）</span>`;
    h += `<span>发展方向</span><span>${f.dir ? E.DIR_NAME[f.dir] : '未选择'}</span>`;
    h += `<span>连接度</span><span>${r.deg} 个相邻地区</span>`;
    const zs = (G.g.data.zones || []).filter((z) => z.members.includes(id));
    if (zs.length) h += `<span>战略区域</span><span>${zs.map((z) => z.name).join('、')}</span>`;
    return h + '</div>';
  }
  const DEV_TIP = { econ: '产出等级 E+1，商业设施减 1 金', transport: '支援能力 +1，交通设施减 1 金', defense: '天然防御属性 +1，防御设施减 1 金', balanced: '商业、交通设施各减 1 金' };
  function devButtons(p, id) {
    const f = G.fac[id]; if (f.dir) return '';
    const c = E.costOf(G, p, { type: 'develop', id }); const err = E.check(G, p, { type: 'develop', id });
    return `<div class="hint" style="margin-top:8px">选择发展方向（每地区仅一次，${c.ap} AP · ${c.gold} 金币）${err ? '：' + err : ''}</div><div class="devs">` + Object.keys(E.DIR_NAME).map((d) => `<button data-act="develop" data-dir="${d}" title="${DEV_TIP[d]}" ${err ? 'disabled' : ''}>${E.DIR_NAME[d]}</button>`).join('') + '</div>';
  }
  const ACT_NAME = { expand: '扩张', attack: '进攻', build: '建设', scout: '侦察', commerce: '商业设施', transport: '交通设施', fort: '防御工事', fortress: '要塞', develop: '发展方向' };
  function actButton(type, p, id) {
    const c = E.costOf(G, p, { type, id }); const err = E.check(G, p, { type, id });
    let d = '', cls = '', disabled = !!err;
    if (err) { d = err; cls = 'bad'; }
    else if (type === 'commerce') { d = `该地区每回合 +${1 + (RMAP[id].attr.P >= 4 ? 1 : 0)} 金币（高人口额外 +1，受城市产出上限约束）`; cls = 'good'; }
    else if (type === 'transport') { d = `交通等级 +1，支援能力 ${E.supAbility(G, id)} → 最高 2`; cls = 'good'; }
    else if (type === 'fort' || type === 'fortress') {
      const lvl = type === 'fort' ? 1 : 2;
      const d0 = E.defensePower(G, id, G.level[id]).total, d1 = E.defensePower(G, id, lvl).total;
      d = `${type === 'fort' ? '防御工事' : '要塞'}：当前防御 ${d0} → 建设后 ${d1}，占用 ${lvl} 容量，${type === 'fort' ? '与要塞互斥' : '与工事互斥'}`;
      if (d1 <= d0) { d += '（无收益）'; cls = 'bad'; disabled = true; } else cls = 'good';
    }
    else if (type === 'expand') { d = '占领该中立地区，防御等级 0' + (G.rules.city && G.rules.expandScale ? `（金币成本随领土增长：基础 1 + 领土/${G.rules.expandScale}）` : ''); cls = 'good'; }
    else if (type === 'build') { d = `防御等级 ${G.level[id]} → ${G.level[id] + 1}`; cls = 'good'; }
    else if (type === 'scout') { d = '查看其防御等级（地形已公开）'; cls = 'good'; }
    else if (type === 'attack') {
      const pv = E.preview(G, p, id, openInfo());
      d = G.rules.city ? `攻击 ${pv.atk}（基础 ${G.rules.cityAtkBase} + 交通支援 ${pv.atkSupport}${pv.atkNaval ? '（含海运 ' + pv.atkNaval + '）' : ''}${pv.surround ? '+包围' + pv.surround : ''}${pv.siege ? '+围攻' + pv.siege : ''}） vs 防御 ${pv.def}（基础 ${G.rules.cityDefBase} + 天然 ${pv.terrain}${pv.barrier ? ' + 屏障 ' + pv.barrier : ''} + 工事 ${pv.level} + 支援 ${pv.defSupport}${pv.defNaval ? '（含海运 ' + pv.defNaval + '）' : ''}${G.rules.cityDefBonusCap < 6 ? '，加成上限 +' + G.rules.cityDefBonusCap : ''}）${pv.exact ? '' : '（估算）'} → ${pv.win ? '预计成功' : '预计失败'}` : `攻击 ${pv.atk}（支援 ${pv.atkSupport}${pv.siege ? '+围攻' : ''}） vs 防御 ${pv.def}${pv.exact ? '' : '（估算，等级按已知情报）'} → ${pv.win ? '预计成功' : '预计失败'}`;
      cls = pv.win ? 'good' : '';
    }
    return `<button class="act ${cls}" data-act="${type}" ${disabled ? 'disabled' : ''}><span class="t"><span>${ACT_NAME[type]}</span><span class="c">${c.ap} AP · ${c.gold} 金币</span></span><span class="d">${d}</span></button>`;
  }
  function renderLog() {
    const box = $('#log'); if (!G) { box.innerHTML = ''; return; }
    const v = viewer();
    let h = '';
    for (const e of G.log) {
      if (e.only && v && e.only !== v) continue;
      const cls = e.only ? 'pv' : /^第 \d+ 回合/.test(e.text) ? 'sys' : '';
      h += `<div class="${cls}"><span class="rd">R${e.round}</span>${e.text}</div>`;
    }
    const stick = box.scrollTop + box.clientHeight >= box.scrollHeight - 30;
    box.innerHTML = h; box.scrollTop = box.scrollHeight;
  }

  // ------------------------------------------------------------------ 提示
  function toast(text, cls, ms) {
    const t = document.createElement('div'); t.className = 'toast ' + (cls || ''); t.textContent = text;
    $('#toasts').appendChild(t);
    while ($('#toasts').children.length > 4) $('#toasts').firstChild.remove();
    setTimeout(() => t.remove(), ms || 4200);
  }
  function flash(id, cls) {
    const el = els[id]; if (!el) return;
    el.classList.add(cls); setTimeout(() => { el.classList.remove(cls); }, 1900);
  }

  // ------------------------------------------------------------------ 玩家输入
  function selectRegion(id) { sel = id; render(); }

  function humanPick(id) {
    if (!humanTurn()) return;
    const r = E.pickCapital(G, G.current, id);
    if (!r.ok) return toast(r.msg, 'warn');
    sel = null; render(); tick();
  }
  function humanRelocate(id) {
    const r = E.chooseCapital(G, G.current, id);
    if (!r.ok) return toast(r.msg, 'warn');
    toast('已迁都 ' + RMAP[id].short, 'good'); render(); tick();
  }
  function humanAct(type, id, dir) {
    if (!humanTurn()) return;
    const p = G.current;
    const r = E.perform(G, p, { type, id, dir });
    if (!r.ok) return toast(r.msg, 'warn');
    reportResult(p, r);
    render();
    if (G.phase === 'over') return showGameOver();
    if (r.autoEnd) setTimeout(() => humanEnd(true), 900);
  }
  function reportResult(p, r) {
    const nm = RMAP[r.id].short;
    if (r.type === 'expand') { flash(r.id, 'flash-capture'); toast(`${PN[p]}占领 ${nm}`, 'good'); }
    if (r.type === 'build') toast(`${nm} 防御等级 ${G.level[r.id]}`, 'good');
    if (['commerce', 'transport', 'fort', 'fortress'].includes(r.type)) toast(`${nm}：${ACT_NAME[r.type]}建成`, 'good');
    if (r.type === 'develop') toast(`${nm} 发展方向：${E.DIR_NAME[G.fac[r.id].dir]}`, 'good');
    if (r.type === 'scout') toast(`${nm} 防御等级 ${r.level}`, '');
    if (r.type === 'attack') {
      const b = r.battle;
      flash(r.id, b.win ? 'flash-capture' : 'flash-repel');
      toast(`${PN[p]}进攻 ${nm}：攻 ${b.atk} vs 防 ${b.def} → ${b.win ? '成功！' : '失败'}`, b.win ? 'good' : 'bad', 5200);
    }
  }
  function humanEnd(auto) {
    if (!G || G.phase !== 'playing' || !humanTurn()) return;
    const p = G.current;
    if (G.mustChoose) return;
    finishPhase(p);
  }
  /** 结束 p 的行动阶段，推进到下一方 / AI */
  function finishPhase(p) {
    const prevRound = G.round;
    E.endPhase(G, p);
    if (G.phase === 'over') { render(); return showGameOver(); }
    sel = null;
    if (G.round !== prevRound) toast(`第 ${prevRound} 回合结算完成`, '');
    render(); tick();
    if (openInfo() && G.phase === 'playing') toast(`轮到${PN[G.current]}行动`, '');
  }

  // ------------------------------------------------------------------ AI 流程
  function tick() {
    clearTimeout(aiTimer);
    if (!G) return;
    if (G.phase !== 'pick' && G.phase !== 'playing') return;
    const p = G.current;
    if (ctrl[p] !== 'ai') return;
    aiTimer = setTimeout(aiStep, G.phase === 'pick' ? 700 : 520);
  }
  function aiStep() {
    if (!G) return;
    const p = G.current;
    if (ctrl[p] !== 'ai') return;
    if (G.phase === 'pick') {
      const id = AIx.pickCapital(G, p);
      E.pickCapital(G, p, id); toast(`${PN[p]}（AI）选择首都 ${RMAP[id].short}`, ''); render(); return tick();
    }
    if (G.phase !== 'playing') return;
    if (G.mustChoose === p) { const id = AIx.relocateCapital(G, p); E.chooseCapital(G, p, id); render(); return tick(); }
    const a = AIx.chooseAction(G, p);
    if (a.type === 'end') { finishPhase(p); return; }
    const r = E.perform(G, p, a);
    if (!r.ok) { finishPhase(p); return; }
    if (cfg.mode === 'eve' || viewerSeesAction(p, a)) reportResult(p, r);
    render();
    if (G.phase === 'over') return showGameOver();
    if (r.autoEnd) { aiTimer = setTimeout(() => finishPhase(p), 650); return; }
    tick();
  }
  function viewerSeesAction(p, a) { const v = viewer(); return !v || v === p || a.type === 'expand' || a.type === 'attack'; }

  // ------------------------------------------------------------------ 结束
  function showGameOver() {
    const w = G.winner;
    $('#goTitle').innerHTML = w === 'draw' ? '平局' : `<span class="win-${w}">${PN[w]}获胜</span>`;
    const rows = ['red', 'blue'].map((p) => { const s = E.scoreParts(G, p); return `<tr><td class="win-${p}">${PN[p]}</td><td>${s.s1}</td><td>${s.s2}</td><td>${s.s3}</td><td><b>${s.total}</b></td><td>${G.players[p].gold}</td></tr>`; }).join('');
    $('#goBody').innerHTML = `<p class="hint">${G.reason}</p><table class="go-table"><tr><th></th><th>领土</th><th>区域</th><th>战略</th><th>总分</th><th>金币</th></tr>${rows}</table>`;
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
      rows += `<tr data-id="${r.id}" class="${dim ? 'dim' : ''}"><td>${r.name}</td><td>${r.prov}</td><td class="${tcls}">T${r.tier}</td>`
        + cell(r.attr.E) + cell(r.attr.D) + cell(r.attr.T) + cell(r.attr.P) + cell(r.attr.S) + cell(r.attr.L)
        + `<td>${tags}</td><td>${r.capacity}</td><td>${r.deg}</td></tr>`;
    }
    $('#codexBody').innerHTML = rows || '<tr><td colspan="12" class="hint" style="padding:24px">没有匹配的城市</td></tr>';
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

  // ------------------------------------------------------------------ 设置 / 开始
  function openSetup() { $('#setup').classList.remove('hidden'); }
  function fillPresets() {
    const sel = $('#optPreset'); sel.innerHTML = '';
    for (const k of ['v20', 'v12', 'v10', 'v11']) { const o = document.createElement('option'); o.value = k; o.textContent = E.PRESETS[k].label + (k === 'v20' ? '（推荐）' : ''); sel.appendChild(o); }
    const upd = () => ($('#presetDesc').textContent = E.PRESETS[sel.value].desc);
    sel.onchange = upd; upd();
  }
  const MODE_DESC = {
    'pve-red': '你执红方，对阵 AI。可选先手/后手；敌方防御等级默认隐藏，需要侦察。',
    'pvp-open': '1P VS 2P 同屏对战：双方信息全公开，防御等级直接可见，侦察行动不可用。',
    'eve': '两位 AI 自动对战，双方信息全公开，适合观战或测试。',
  };
  function updateModeHint() { $('#modeDesc').textContent = MODE_DESC[$('#optMode').value] || ''; }
  function startGame() {
    clearTimeout(aiTimer);
    cfg = { mode: $('#optMode').value, preset: $('#optPreset').value, first: $('#optFirst').value, sea: $('#optSea').checked, sar: $('#optSar').checked };
    ctrl = cfg.mode === 'pvp-open' ? { red: 'human', blue: 'human' } : cfg.mode === 'eve' ? { red: 'ai', blue: 'ai' } : { red: 'human', blue: 'ai' };
    graph = E.buildGraph(D, { sea: cfg.sea, sar: cfg.sar });
    G = E.newGame(graph, { rules: E.makeRules(cfg.preset), first: cfg.first === 'random' ? undefined : cfg.first });
    sel = null;
    $('#setup').classList.add('hidden'); $('#gameover').classList.add('hidden');
    $('#toasts').textContent = '';
    view = { k: 1, x: 0, y: 0 }; applyView();
    render(); tick();
    toast(`${E.PRESETS[cfg.preset].label}｜可参与地区 ${graph.ids.length} 个`, '');
  }
  $('#btnStart').onclick = startGame;
  $('#btnNew').onclick = openSetup;
  $('#btnSetupRules').onclick = () => openRules();
  $('#btnRules').onclick = () => openRules();
  $('#btnRulesClose').onclick = () => $('#rulesModal').classList.add('hidden');
  $('#sanshaInset').onclick = () => {
    if (!G || !graph) return;
    if (!graph.idSet.has('460300')) return toast('三沙需要先开启「跨海渡口」', 'warn');
    selectRegion('460300');
  };
  $('#btnSpecial').onclick = () => { showSpecial = !showSpecial; $('#btnSpecial').style.opacity = showSpecial ? 1 : .5; renderZones(); updateLabelVisibility(); };
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') { selectRegion(null); $('#rulesModal').classList.add('hidden'); $('#codexModal').classList.add('hidden'); } });

  function openRules() {
    $('#rulesBody').innerHTML = `
    <div class="rules-lead"><b>V2.0 城市特色 · 默认规则</b><span>2 人对战 · 30 回合 · 无骰子</span></div>
    <h3>1. 目标与胜利</h3>
    <p>总分 = <b>领土分 + 区域分 + 战略分</b>。满足任一条件即胜：</p>
    <ul>
      <li>占据 ≥60% 的<b>可参与地区</b>；</li>
      <li>总分领先 25 分并保持 3 个完整回合；</li>
      <li>30 回合结束总分更高。</li>
    </ul>
    <p>同分依次比较：总积分 → 领土数 → 控制省份数 → 剩余金币。对方失去全部领土也会直接结束。</p>

    <h3>2. 开局</h3>
    <ul>
      <li><b>模式</b>：人机对战（你执红，可选先手/后手，敌方防御等级隐藏）；1P VS 2P（同屏双人，双方信息全公开，不可侦察）；AI 观战。</li>
      <li><b>首都</b>：任意可参与地区；两个首都至少相隔 3 条邻接边。勾选港澳台后台湾 22 县市与港澳可选；海南、舟山、三沙需开跨海渡口；三沙用右下角卡片选择，可作首都，先扩张三亚。</li>
      <li><b>渡口</b>：跨海 10 条（湛江–海口、宁波–舟山、上海–舟山、大连–烟台、上海–宁波、威海–大连、天津–大连、北海–海口、深圳–珠海、三亚–三沙）；港澳台 9 条（深圳–香港、福州–基隆、泉州–台中、高雄–澎湖、福州–连江、厦门–金门、香港–澳门、厦门–澎湖、泉州–金门）自动接入。</li>
    </ul>

    <h3>3. 回合与行动</h3>
    <p>双方轮流行动，每个行动阶段 <b>3 AP</b>。V2.0 后手第一回合 +1 AP；总分落后 12 分以上的一方 +1 AP。AP 不保留到下回合。</p>
    <table class="rules-actions">
      <tr><th>行动</th><th>消耗</th><th>说明</th></tr>
      <tr><td>扩张</td><td>1 AP + 金币</td><td>占领与己方补给正常地区相邻的中立地区；金币 = 1 + ⌊己方领土/8⌋，目标的后勤 L（含相邻高交通/枢纽 +1）≤1 时再 +1。</td></tr>
      <tr><td>进攻</td><td>2 AP + 3 金币</td><td>攻击相邻敌方地区；攻击 &gt; 防御才夺取。</td></tr>
      <tr><td>商业设施</td><td>2 AP + 5 金币</td><td>该地区产出 +1（人口 P≥4 再 +1）；每地区 1 个。</td></tr>
      <tr><td>交通设施</td><td>2 AP + 4 金币</td><td>该地区支援能力 +1，最多 2 级。</td></tr>
      <tr><td>防御工事</td><td>1 AP + 3 金币</td><td>防御等级 1；与要塞互斥。</td></tr>
      <tr><td>要塞</td><td>2 AP + 7 金币</td><td>防御等级 2；与工事互斥。</td></tr>
      <tr><td>发展方向</td><td>1 AP + 2 金币</td><td>四选一，永久，每地区一次；详见第 8 节。</td></tr>
      <tr><td>侦察</td><td>1 AP + 1 金币</td><td>查看敌方防御等级；PvP 与 AI 观战不需要。</td></tr>
      <tr><td>结束行动</td><td>0</td><td>剩余 AP 作废。</td></tr>
    </table>
    <p>建设每地区每回合最多 1 次；建设容量：T1/T2/T3/T4 = 1/2/3/3，占用 = 商业 1 + 交通等级 + 防御等级。发展方向不受此限，但每地区只能选一次。</p>
    <p>发展方向折扣：经济 → 商业 −1 金；交通 → 交通 −1 金；防御 → 工事/要塞 −1 金；综合 → 商业与交通各 −1 金。</p>

    <h3>4. 战斗</h3>
    <p><b>攻击 = 5 + 交通支援（≤3）+ 围攻（+2）</b><br><b>防御 = 4 + min(4, 天然防御 + 屏障 + 工事/要塞 + 邻接支援)</b></p>
    <ul>
      <li><b>天然防御</b> = ⌊D/2⌋，最多 2；屏障补给正常时 +1（孤立失效）；工事 1 / 要塞 2；防守方邻接支援最多 2。</li>
      <li><b>交通支援</b> = min(3, 基础支援 + 最强交通加成)；基础支援 = min(2, ⌊目标相邻己方补给地区数 / 2⌋)；最强交通加成 = 这些地区中最高的支援能力。单个地区支援能力 = min(2, T 基础 + 交通设施 + 交通发展方向 + 交通枢纽 + 枢纽光环)；T0~1 = 0，T2~3 = 1，T4~5 = 2。</li>
      <li><b>必须攻击 &gt; 防御</b>；平局算防守成功。同一地区每回合最多被进攻一次。</li>
      <li><b>围攻</b>：进攻失败会挂围攻；同一进攻方下一回合再打同一目标 +2，只有这一次机会；不打则失效。</li>
      <li>攻下后守方防御等级 −1；攻方获得该地区。失败只损失 AP 与金币。</li>
    </ul>

    <h3>5. 补给与首都</h3>
    <ul>
      <li>己方地区通过己方地区/渡口与首都连通 = 补给正常；否则<b>孤立</b>。</li>
      <li>孤立：无产出、无支援、不能建设/扩张/进攻、不计省域与战略区域；防御时工事效果 −1。</li>
      <li>首都初始防御等级 1，每回合 +2 金币；被攻陷：攻方 +5 分、守方 −5 分，守方迁都。</li>
      <li>切断补给线是核心战术：能让高防御地区失去支援和工事效果。</li>
    </ul>

    <h3>6. 经济</h3>
    <p>每回合收入 = 3 + min(8, 所有补给正常地区城市产出之和) + 首都 2 + 省域金币 + 商业中心 2×数量；收入上限 15，金币上限 25。</p>
    <ul>
      <li>城市产出 = ⌊(E+1)/2⌋ + 商业设施（+1，若 P≥4 再 +1）。</li>
      <li>控制一个省（≥60% 地区补给正常）每回合 +1 金币；商业中心标签每地区 +2 金币。</li>
    </ul>

    <h3>7. 港口与海运</h3>
    <ul>
      <li>港口分两级：<b>⚓ 枢纽港</b>（上海、宁波、深圳、广州、青岛、天津、大连、香港、高雄）海运支援 +2；<b>⚓ 区域港口</b>（厦门、福州、烟台、威海、营口、秦皇岛、湛江、连云港、唐山、北海、防城港、泉州、苏州、南通、日照、基隆、台中、花莲、舟山、海口、三亚、澳门、三沙）海运支援 +1；普通沿海城市 0。</li>
      <li>海运支援只在目标与己方港口通过海上渡口相连时生效，港口必须补给正常；每场战斗海运支援最多 2，并与陆路支援合计受攻击 ≤3 / 防守 ≤2 的限制。</li>
      <li>从区域港口或枢纽港发起跨海扩张：金币 −1（最低 1）；控制枢纽港时，每回合第一次跨海行动返还 1 金币。不减少 AP。</li>
      <li>港口分级是玩法抽象，不代表现实官方港口等级；沿海只表示地理位置，不等同于港口。</li>
    </ul>

    <h3>8. 城市六维与建设</h3>
    <ul>
      <li><b>E 经济</b>：产出；<b>D 防御</b>：天然防御/工事；<b>T 交通</b>：支援；<b>P 人口</b>：商业设施额外产出；<b>S 战略</b>：首占战略分；<b>L 后勤</b>：扩张费用。</li>
      <li>等级 T1/T2/T3/T4，建设容量 1/2/3/3。标签：商业中心（+2 金币）、交通枢纽（+1 支援，周围己方地区支援光环 +1）、政治中心（每 2 回合 +1 战略分，每局上限 8）、区域中心（每个有它的控制省 +1 区域分）、天然屏障（补给正常时防御 +1，孤立失效）。</li>
      <li>发展方向每地区一次：经济（E+1，商业 −1 金）、交通（支援 +1，交通 −1 金）、防御（D+1，工事/要塞 −1 金）、综合（商业/交通各 −1 金）。</li>
      <li>商业设施每地区 1 个；交通设施最多 2 级；工事/要塞互斥；防御等级上限 2。</li>
    </ul>

    <h3>9. 计分</h3>
    <table>
      <tr><th>分数</th><th>来源</th><th>节奏/上限</th></tr>
      <tr><td>领土分</td><td>每占 1 个地区 +1</td><td>即时；含孤立地区</td></tr>
      <tr><td>区域分</td><td>省域 + 区域中心 + 战略区域</td><td>每回合结算；合计上限 4，省域最多 3 省，战略区合计最多 1</td></tr>
      <tr><td>战略分</td><td>首次占领 S≥3 得 S−2；政治中心</td><td>首占每方每回合最多 1；政治中心每局最多 8</td></tr>
    </table>
    <ul>
      <li><b>省域</b>：控制一个省（≥60% 地区补给正常）每回合 +1 区域分；每回合最多计 3 个省。</li>
      <li><b>区域中心</b>：每个被控制、且其中有己方补给正常的区域中心城市的省，再 +1 区域分。</li>
      <li><b>战略区域</b>：控制 ≥60% 成员且补给正常 → +1 区域分；所有战略区合计每回合最多 +1。</li>
      <li><b>区域分总上限</b>：每回合最多 +4；区域中心的额外分也计入这个上限。</li>
      <li><b>首占 S</b>：S≥3 时得 S−2；S1~2 不得分；每方每回合最多结算 1 分。</li>
      <li><b>政治中心</b>：每 2 回合，每个己方补给正常的政治中心 +1 战略分，每局最多 8 分。</li>
      <li>攻陷首都：攻方 +5 战略分，守方 −5。</li>
      <li>已累计的分数不会因丢地扣回；丢省/区域中心/战略区只影响以后每回合的增量（首都失守 −5 除外）。</li>
    </ul>

    <h3>10. 战略区域（12 个）</h3>
    <p>长三角、珠三角、京津冀、辽中南、长江中游、成渝、中原、关中平原、滇中、河西走廊、北疆、南疆。</p>
    <p>每个战略区域控制 ≥60% 成员且补给正常，每回合 +1 区域分；所有战略区域合计每回合最多 +1，且不给金币。</p>

    <h3>11. 地图与特殊地区</h3>
    <ul>
      <li>共 391 个地级行政区；默认可参与 347，开跨海渡口 367，纳入港澳台 371，两者都开 391。</li>
      <li>台湾 22 县市；香港、澳门；三沙为南海前哨，需跨海渡口，全国视图用右下角卡片选择，放大南海可见实际岛礁；三沙可作首都。</li>
      <li>1P VS 2P：双方信息全公开、防御等级直接可见、战报公开、不可侦察；人机模式敌方防御等级隐藏，需要侦察。</li>
      <li>顶栏「城市图鉴」可查全部 391 座城市的六维、T 级、标签、容量与所在地图区域。</li>
    </ul>

    <h3>12. 版本差异</h3>
    <p><b>V2.0（推荐）</b>：以上全部城市规则，A=5、D=4、防御加成上限 +4、围攻 +2。<b>V1.0</b>：A=3+支援，D=3+防御等级+地形+支援，无六维城市。<b>V1.1</b>：进攻方支援最多 3。<b>V1.2</b>：在 V1.1 上，后手首回合 +1 AP、落后 12 分以上 +1 AP。</p>
    <p class="rules-note">以上数值以当前默认的 V2.0 为准；若开局选择 V1.x，战斗与城市部分按旧版执行。</p>`;
    $('#rulesModal').classList.remove('hidden');
  }

  // ------------------------------------------------------------------ 初始化
  openSetup();
  try {
    buildMap(); fillPresets(); $('#optMode').onchange = updateModeHint; updateModeHint(); $('#btnSpecial').style.opacity = showSpecial ? 1 : .5; render();
  } catch (err) {
    console.error('初始化地图失败', err);
  }
  window.__game = { get G() { return G; }, E };
})();
