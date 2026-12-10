/* 山河对弈 · 界面与流程控制。规则全部在 Engine 中，这里只负责渲染与输入。 */
(function () {
  'use strict';
  const E = window.Engine, AIx = window.AI, D = window.GAME_DATA;
  const $ = (s) => document.querySelector(s);
  const NS = 'http://www.w3.org/2000/svg';
  const PN = E.PNAME;

  let G = null, graph = null, cfg = null, ctrl = { red: 'human', blue: 'human' };
  let sel = null, aiTimer = null, showSpecial = true, spectatorOver = false;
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
        const s = 0.1, tx = 910 - r.lx * s, ty = 710 - r.ly * s;
        p.setAttribute('d', r.d);
        p.setAttribute('transform', `translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${s})`);
        p.dataset.id = r.id; p.setAttribute('class', 'reg sansha-map'); p.style.display = 'none';
        layer.appendChild(p); els[r.id] = p;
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
      const sp = text('spm', '', r.lx, r.ly - 5.5);
      g.append(nm, cap, lv, sp); mk.appendChild(g);
      marks[r.id] = { nm, cap, lv, sp };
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
      m.sp.style.fontSize = (6.5 / k).toFixed(2) + 'px';
      m.lv.style.display = k >= 1.25 || m.lv.dataset.big ? 'block' : 'none';
      m.sp.style.display = showSpecial && k >= 1.7 ? 'block' : 'none';
    }
    const sm = els['460300'];
    if (sm) sm.style.display = k > 1.05 ? '' : 'none';
    const sc = $('#sanshaInset');
    if (sc) sc.style.display = k > 1.05 ? 'none' : '';
    const lbl = $('#sanshaMapLabel');
    if (lbl) { lbl.style.display = k > 1.05 ? 'block' : 'none'; lbl.style.fontSize = (8.5 / k).toFixed(2) + 'px'; }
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
    return cfg.mode === 'pve-red' ? 'red' : 'blue';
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
  const CODEX = D.regions;
  const codexState = { q: '', tier: 'all', trait: 'all', sort: 'tier' };
  function renderMap() {
    const v = viewer();
    for (const id in els) {
      const r = RMAP[id]; const el = els[id];
      let c = 'reg' + (r.kind === 'sansha' ? ' sansha-map' : '');
      if (!G || !graph.idSet.has(id)) c += ' off';
      else if (G.owner[id]) c += ' o-' + G.owner[id] + (G.supplied[id] || G.phase !== 'playing' ? '' : ' iso');
      else c += ' n-' + r.terrain;
      if (r.kind === 'sansha' && id === sel) c += ' sel';
      el.setAttribute('class', c + (el.classList.contains('flash-capture') ? ' flash-capture' : '') + (el.classList.contains('flash-repel') ? ' flash-repel' : ''));
      const m = marks[id];
      if (!m) continue;
      let capTxt = '', lvTxt = '', spTxt = '';
      if (G && graph.idSet.has(id)) {
        const o = G.owner[id];
        if (o && G.players[o].capital === id) capTxt = '★';
        const li = levelInfo(id);
        if (li) { lvTxt = li.known ? (li.n > 0 ? '●'.repeat(li.n) : '') : ''; m.lv.classList.toggle('stale', !!li.stale); m.lv.dataset.big = li.known && li.n > 0 ? '1' : ''; }
        if (G.phase !== 'pick' || true) {
          if (!G.claimed[id]) spTxt = (r.provCap ? '◆' : '') + (r.coast ? '≈' : '') + (r.hub ? '⬡' : '');
        }
        if (!li) m.lv.dataset.big = '';
        if (G.rules.city) { const f = G.fac[id]; const fx = (f.com ? '商' : '') + (f.tr ? '交'.repeat(f.tr) : ''); if (fx) { lvTxt += (lvTxt ? ' ' : '') + fx; m.lv.dataset.big = '1'; } }
      } else m.lv.dataset.big = '';
      m.cap.textContent = ''; m.nm.textContent = (capTxt ? '★' : '') + r.short; m.nm.dataset.cap = capTxt ? '1' : ''; m.lv.textContent = lvTxt; m.sp.textContent = spTxt;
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
    renderHighlights();
    updateLabelVisibility();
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
      const ln = document.createElementNS(NS, 'line');
      ln.setAttribute('x1', RMAP[a].lx); ln.setAttribute('y1', RMAP[a].ly); ln.setAttribute('x2', RMAP[b].lx); ln.setAttribute('y2', RMAP[b].ly); sl.appendChild(ln);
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
    let d = '', cls = '';
    if (err) { d = err; cls = 'bad'; }
    else if (type === 'commerce') { d = `该地区每回合 +${1 + (RMAP[id].attr.P >= 4 ? 1 : 0)} 金币（高人口额外 +1，受城市产出上限约束）`; cls = 'good'; }
    else if (type === 'transport') { d = `交通等级 +1，支援能力 ${E.supAbility(G, id)} → 最高 2`; cls = 'good'; }
    else if (type === 'fort') { d = '防御工事：防御 +1，占用 1 容量，与要塞互斥'; cls = 'good'; }
    else if (type === 'fortress') { d = '要塞：防御 +2，占用 2 容量，与工事互斥'; cls = 'good'; }
    else if (type === 'expand') { d = '占领该中立地区，防御等级 0' + (G.rules.city && G.rules.expandScale ? `（金币成本随领土增长：基础 1 + 领土/${G.rules.expandScale}）` : ''); cls = 'good'; }
    else if (type === 'build') { d = `防御等级 ${G.level[id]} → ${G.level[id] + 1}`; cls = 'good'; }
    else if (type === 'scout') { d = '查看其防御等级（地形已公开）'; cls = 'good'; }
    else if (type === 'attack') {
      const pv = E.preview(G, p, id, openInfo());
      d = G.rules.city ? `攻击 ${pv.atk}（基础 ${G.rules.cityAtkBase} + 交通支援 ${pv.atkSupport}${pv.surround ? '+包围' + pv.surround : ''}${pv.siege ? '+围攻' + pv.siege : ''}） vs 防御 ${pv.def}（基础 ${G.rules.cityDefBase} + 天然 ${pv.terrain} + 工事 ${pv.level} + 支援 ${pv.defSupport}${G.rules.cityDefBonusCap < 6 ? '，加成上限 +' + G.rules.cityDefBonusCap : ''}）${pv.exact ? '' : '（估算）'} → ${pv.win ? '预计成功' : '预计失败'}` : `攻击 ${pv.atk}（支援 ${pv.atkSupport}${pv.siege ? '+围攻' : ''}） vs 防御 ${pv.def}${pv.exact ? '' : '（估算，等级按已知情报）'} → ${pv.win ? '预计成功' : '预计失败'}`;
      cls = pv.win ? 'good' : '';
    }
    return `<button class="act ${cls}" data-act="${type}" ${err ? 'disabled' : ''}><span class="t"><span>${ACT_NAME[type]}</span><span class="c">${c.ap} AP · ${c.gold} 金币</span></span><span class="d">${d}</span></button>`;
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
    'pve-red': '你执红方，对阵 AI。敌方防御等级默认隐藏，需要侦察。',
    'pve-blue': '你执蓝方，对阵 AI。敌方防御等级默认隐藏，需要侦察。',
    'pvp-open': '1P VS 2P 同屏对战：双方信息全公开，防御等级直接可见，侦察行动不可用。',
    'eve': '两位 AI 自动对战，双方信息全公开，适合观战或测试。',
  };
  function updateModeHint() { $('#modeDesc').textContent = MODE_DESC[$('#optMode').value] || ''; }
  function startGame() {
    clearTimeout(aiTimer);
    cfg = { mode: $('#optMode').value, preset: $('#optPreset').value, first: $('#optFirst').value, sea: $('#optSea').checked, sar: $('#optSar').checked };
    ctrl = cfg.mode === 'pvp-open' ? { red: 'human', blue: 'human' } : cfg.mode === 'eve' ? { red: 'ai', blue: 'ai' } : cfg.mode === 'pve-red' ? { red: 'human', blue: 'ai' } : { red: 'ai', blue: 'human' };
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
  $('#btnSpecial').onclick = () => { showSpecial = !showSpecial; $('#btnSpecial').style.opacity = showSpecial ? 1 : .5; updateLabelVisibility(); };
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') { selectRegion(null); $('#rulesModal').classList.add('hidden'); $('#codexModal').classList.add('hidden'); } });

  function openRules() {
    const R = E.BASE_RULES;
    $('#rulesBody').innerHTML = `
    <h3>目标</h3><p>用 30 个回合占据更多中国地级行政区，积分高者胜。积分 = <b>领土数</b> + <b>每回合控制省份数</b> + <b>战略点奖励</b>。</p>
    <h3>模式</h3><p>人机对战（执红/执蓝，敌方防御等级需侦察）、<b>1P VS 2P</b>（同一设备双人对战，双方信息全公开：所有防御等级直接可见、战报公开、侦察不可用）、AI 观战。</p>
    <h3>每回合（先手、后手各有 3 AP，V1.2 后手首回合 +1）</h3>
    <table><tr><th>行动</th><th>消耗</th><th>作用</th></tr>
      <tr><td>扩张</td><td>1 AP + 1 金币</td><td>占领与你<b>补给正常</b>的地区相邻的中立地区</td></tr>
      <tr><td>进攻</td><td>2 AP + 2 金币</td><td>攻击相邻敌方地区，攻击 &gt; 防御则夺取（平局防守胜）</td></tr>
      <tr><td>建设</td><td>1 AP + 2 金币</td><td>己方地区防御等级 +1（最高 3）</td></tr>
      <tr><td>侦察</td><td>1 AP + 1 金币</td><td>查看敌方地区的防御等级（敌方等级默认隐藏！）</td></tr>
      <tr><td>结束行动</td><td>0</td><td>未用完的 AP 作废</td></tr></table>
    <h3>战斗（无骰子）</h3>
    <ul><li>攻击力 = 3 + 支援（与目标接壤的己方<b>补给正常</b>地区，每个 +1）</li>
    <li>防御力 = 3 + 防御等级 + 地形（平原 0 / 丘陵 +1 / 山地、高原 +2）+ 支援（最多 2）</li>
    <li>胜利：夺取地区，其防御等级 −1。失败：仅损失 AP 与金币。同一地区每回合最多被攻击一次。</li></ul>
    <h3>首都与补给</h3>
    <ul><li>己方地区必须通过己方地区与首都连通，否则变成<b>孤立（斜纹）</b>：不能作为扩张/进攻起点、不提供支援、不能建设、不计入省域。<b>切断补给线是核心战术。</b></li>
    <li>首都初始防御 2，每回合 +2 金币；被攻陷：攻方 +5 分，守方 −5 分，守方迁都。</li></ul>
    <h3>省域与战略点</h3>
    <ul><li>补给正常地区占某省 ≥60% → 控制该省：每回合 +1 金币、+1 分（直辖市、特区除外）。</li>
    <li>首次占领 <b>省会 +2</b>、<b>沿海 +1</b>、<b>交通枢纽 +2</b>（一次性，可叠加，地图上以 ◆ ⚓ ⬡ 标记）。</li></ul>
    <h3>收入与结算</h3>
    <p>每回合结算：收入 = 2 + min(领土数, 5) + 首都 2 + 省域 1×省数，金币上限 15。</p>
    <h3>胜利</h3>
    <p>① 占据 60% 地区 ② 总分领先 25 分并连续 3 个完整回合 ③ 30 回合后积分高者（平分比领土 → 省域 → 金币）。</p>
    <h3>V2.0 城市特色规则（选择该版本时生效）</h3>
    <ul><li>每个地区有六维属性（经济/防御/交通/人口/战略/后勤，0~5）、城市等级 T1~T4（决定建设容量 1/2/3/3）、最多 2 个预配置标签。</li>
    <li>收入 = 3 + min(8, 补给正常地区的城市产出之和) + 首都 2 + 省域/商业中心奖励，上限 15；金币上限 25。地区产出 = ⌊(E+1)/2⌋（+商业设施）。</li>
    <li>战斗：攻击 = 5 + 交通支援（相邻己方补给地区支援能力和，≤2）+ 围攻（同一地区上次进攻失败后 +2）；防御 = 4 + 天然防御（⌊D/2⌋≤2）+ 防御设施（工事 +1 / 要塞 +2）+ 邻接支援（≤2），防御加成合计最多 +4。</li>
    <li>孤立地区：无产出、无支援、不能建设，防御设施效果 -1。</li>
    <li>战略分：首次占领 S≥3 的地区得 S-2 分（每回合最多 1 分）；政治中心每 2 回合 +1（每局最多 8 分）。省域控制每回合最多计 3 省，战略区域最多计 1 个。</li>
    <li>每个地区可一次性选择发展方向（经济/交通/防御/综合），获得属性加成与建设折扣。</li>
    <li>跨省战略区域（长三角/珠三角/京津冀/长江中游/成渝/中原/关中/滇中/河西）：补给正常地区 ≥60% 每回合 +1 区域分（不给金币）。</li>
    <li>渡口：海南、舟山、三沙、大连–烟台需开「跨海渡口」；三沙经三亚–三沙进入（可作首都，先扩张三亚）；勾选「纳入港澳台」后港澳台自动接入海峡渡口（福州–基隆、泉州–台中、高雄–澎湖、福州–连江、厦门–金门）。</li>
    <li>首都可从任意可参与地区中选择（勾选「纳入港澳台」后，台湾 22 县市与港澳也可选；海南/舟山需再开「跨海渡口」）；两个首都至少相隔 3 条邻接边。扩张金币成本随领土增长；后勤 L≤1 的地区扩张额外 +1 金币。</li></ul>
    <h3>版本</h3>
    <p><b>V1.0</b> 即原始规则。模拟对战发现它先手几乎必胜且进攻很难成功，所以提供两个修正版：<b>V1.1</b> 进攻方支援最多算 3；<b>V1.2</b> 再加“后手首回合 +1 AP”与“落后 12 分以上 +1 AP”。详见 README。</p>`;
    $('#rulesModal').classList.remove('hidden');
  }

  // ------------------------------------------------------------------ 初始化
  buildMap(); fillPresets(); $('#optMode').onchange = updateModeHint; updateModeHint(); render();
  openSetup();
  window.__game = { get G() { return G; }, E };
})();
