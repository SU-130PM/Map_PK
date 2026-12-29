/* global window, document */
/**
 * 《山河对弈》交互式新手教程控制器（标准 / 狂热 / 剧情 三段递进 + 动态脉冲光标引导）
 */
(function () {
  'use strict';

  let B = null; // UI bridge
  let active = null; // { kind, stepIdx, ctx }
  let rafId = 0;

  const $ = (s) => document.querySelector(s);

  function byShortMap(D) {
    const m = {};
    for (const r of D.regions) m[r.short] = r.id;
    return m;
  }

  /** 构建三种教学预设对局 */
  function createTutorialPreset(kind, D, E, storyScenarioGetter) {
    const idOf = byShortMap(D);
    const graph = E.buildGraph(D, { sea: true, sar: true });

    if (kind === 'standard') {
      const rules = E.makeRules('v31');
      rules.rounds = 30;
      const G = E.newGame(graph, { rules, players: ['red', 'blue'], first: 'red' });
      G.tutorialMode = 'standard';
      return {
        G, graph,
        ctrl: { red: 'human', blue: 'ai' },
        cfg: { mode: 'pve-red', matchType: 'turn', preset: 'v31', rounds: 30, first: 'red', sea: true, sar: true, aiDifficulty: 'tutorial' },
        focusCity: idOf['郑州']
      };
    }

    if (kind === 'frenzy') {
      const rules = Object.assign(E.makeRules('v31'), E.FRENZY_RULES);
      rules.rounds = 30;
      const G = E.newGame(graph, { rules, players: ['red', 'blue'], first: 'red' });
      G.tutorialMode = 'frenzy';
      const redCap = idOf['武汉'], blueCap = idOf['郑州'];
      E.pickCapital(G, 'red', redCap);
      E.pickCapital(G, 'blue', blueCap);
      const redCities = ['武汉', '黄石', '鄂州', '孝感', '咸宁', '岳阳', '长沙', '荆州'];
      const blueCities = ['郑州', '许昌', '漯河', '驻马店', '信阳', '南阳'];
      for (const nm of redCities) if (idOf[nm]) G.owner[idOf[nm]] = 'red';
      for (const nm of blueCities) if (idOf[nm]) G.owner[idOf[nm]] = 'blue';
      // 成型产销网：武汉 & 黄石 I=3 + 铁路站点；长沙 & 岳阳 商业设施 + 站点（京广+武九连通 2 组配对，直接激活产销动员）
      G.fac[idOf['武汉']].ind = 3; G.fac[idOf['武汉']].tr = 1;
      G.fac[idOf['黄石']].ind = 3; G.fac[idOf['黄石']].tr = 1;
      G.fac[idOf['长沙']].com = 1; G.fac[idOf['长沙']].tr = 1;
      G.fac[idOf['岳阳']].com = 1; G.fac[idOf['岳阳']].tr = 1;
      G.fac[idOf['咸宁']].tr = 1; G.fac[idOf['孝感']].tr = 1;
      G.level[idOf['信阳']] = 0;
      G.round = 6;
      G.current = 'red';
      G.players.red.ap = rules.ap;
      G.players.red.gold = 38;
      G.players.blue.gold = 12;
      E.recomputeSupply(G);
      G.log.push({ round: 6, text: '【教学盘面】第 6 回合狂热中期：我方坐拥两湖产销网与 38 金币，准备爆发推进！' });
      return {
        G, graph,
        ctrl: { red: 'human', blue: 'ai' },
        cfg: { mode: 'pve-red', matchType: 'frenzy', preset: 'v31', rounds: 30, first: 'red', sea: true, sar: true, aiDifficulty: 'tutorial' },
        focusCity: idOf['武汉']
      };
    }

    // kind === 'story'（基于 262 三国剧本，执蜀汉 red）
    const sc = storyScenarioGetter('262');
    const rules = E.makeRules('v31');
    rules.story = true;
    rules.storyVariant = 'a';
    rules.rounds = 30;
    rules.storyRoundLimit = 30;
    const players = ['red', 'blue', 'green'];
    const G = E.newStoryGame(graph, { rules, players, first: 'red', story: sc });
    G.tutorialMode = 'story';
    G.players.red.gold = 34;
    if (idOf['天水'] && G.owner[idOf['天水']] === 'blue') G.level[idOf['天水']] = 0;
    if (idOf['宝鸡'] && G.owner[idOf['宝鸡']] === 'blue') G.level[idOf['宝鸡']] = 0;
    return {
      G, graph,
      ctrl: { red: 'human', blue: 'ai', green: 'ai' },
      cfg: { mode: 'pve3', matchType: 'story', preset: 'v31', rounds: 30, first: 'red', playerSide: 'red', storyId: '262', storyVariant: 'a', sea: true, sar: true, aiDifficulty: 'tutorial' },
      focusCity: idOf['成都']
    };
  }

  /** 为标准模式第 2 回合自动布置一个紧贴玩家前线的陪练“细脖子”靶子 */
  function ensureStandardSparringFront(G, D, E) {
    if (G._tutFrontReady) return;
    G._tutFrontReady = true;
    const cap = G.players.red.capital;
    if (!cap) return;
    // 找一座与红方已补给城相邻的中立或蓝方平原/丘陵城作为“咽喉城”，以及它背后一座城作为“待断供孤城”
    let neck = null, tail = null;
    const redOwned = E.ownedIds(G, 'red').filter((x) => G.supplied[x]);
    for (const rId of redOwned) {
      for (const cand of G.g.land[rId]) {
        if (G.owner[cand] === 'red' || G.players.blue.capital === cand) continue;
        const info = E.info(G, cand);
        if (info.terrain === 'mountain' || info.terrain === 'plateau') continue;
        const further = G.g.land[cand].find((f) => f !== rId && G.owner[f] !== 'red' && !G.g.land[f].some((z) => G.owner[z] === 'red'));
        if (further) { neck = cand; tail = further; break; }
      }
      if (neck) break;
    }
    if (!neck) return;
    G.owner[neck] = 'blue'; G.level[neck] = 0;
    if (tail) { G.owner[tail] = 'blue'; G.level[tail] = 0; }
    // 用一条简单蓝方连线连回蓝都，使打掉 neck 后 tail 立即陷入孤立！
    const bCap = G.players.blue.capital;
    if (bCap && bCap !== neck && bCap !== tail) {
      // BFS 找一条不经过 tail 和红方领土的短路径把 neck 连回 bCap
      const prev = { [bCap]: null }, q = [bCap];
      while (q.length) {
        const cur = q.shift();
        if (cur === neck) break;
        for (const n of G.g.land[cur]) {
          if (n in prev || n === tail || G.owner[n] === 'red') continue;
          prev[n] = cur; q.push(n);
        }
      }
      let cur = prev[neck];
      let guard = 0;
      while (cur && cur !== bCap && guard++ < 6) {
        G.owner[cur] = 'blue';
        cur = prev[cur];
      }
    }
    G.players.red.gold = Math.max(G.players.red.gold, 14);
    E.recomputeSupply(G);
    G._tutNeckCity = neck;
    G._tutTailCity = tail;
  }

  function buildSteps(kind) {
    if (kind === 'standard') {
      return [
        {
          title: '1/6 · 选定首都（补给与资源的源头）',
          body: '欢迎来到<b>标准模式</b>！首都是你全军的补给源头（自带 1 级防御与基础收入），所有城市和战略资源都必须连回首都才有效。<br>👉 请在地图上点击推荐枢纽 <b>郑州</b>（或任意心仪城市），再点圆盘上的 <b>「★ 定都」</b>。',
          target: (G, sel, D, E) => {
            const zz = byShortMap(D)['郑州'];
            if (sel && !G.owner[sel] && !E.capitalCheck(G, 'red', sel)) return { dom: '[data-ract="pick"]', city: sel };
            return { city: zz };
          },
          done: (G) => !!G.players.red?.capital
        },
        {
          title: '2/6 · 扩张领土与铁路减费',
          body: '定都完成后（蓝方陪练也选好了首都），每回合你有 <b>3 AP</b>。占领相邻中立城市消耗 <b>1 AP + 金币</b>；若沿着<b>完好铁路</b>从站点/枢纽向外扩张，还能减免 2～4 金！<br>👉 点击首都旁高亮的<b>中立邻城</b>，再点 <b>「⚑ 扩张」</b> 占下 2 座城池。',
          onEnter: (G) => { G.players.red.gold = Math.max(G.players.red.gold, 16); },
          target: (G, sel, D, E) => {
            if (sel && !G.owner[sel] && E.hasSuppliedNeighbor(G, sel, 'red')) return { dom: '[data-ract="expand"]', city: sel };
            const exps = E.legalTargets(G, 'red', 'expand');
            const railExp = exps.find((id) => E.railExpandSource && E.railExpandSource(G, 'red', id));
            return { city: railExp || exps[0] };
          },
          done: (G, D, E) => E.territory(G, 'red') >= 3
        },
        {
          title: '3/6 · 城市建设、产销与自建铁路',
          body: '点选<b>己方补给正常的城市</b>可进行建设：<b>交通设施</b>提供铁路站点与战斗支援，<b>工业化（I≥3）</b>配对<b>商业城</b>每组 +2 金，铁水连回首都可点亮 <b>⚡⚙🌾💎 四大资源</b>，还能点 <b>「🛤 修铁路」</b> 自建支线！<br>👉 点选一座你的城市，尝试任意一次<b>建设 / 发展 / 修铁路</b>（也可点右上「跳过此步」）。',
          onEnter: (G) => {
            G._tutBuildBase = G.stats.red?.build || 0;
            G.players.red.ap = Math.max(G.players.red.ap, 3);
            G.players.red.gold = Math.max(G.players.red.gold, 14);
          },
          target: (G, sel) => {
            if (sel && G.owner[sel] === 'red') {
              return {
                dom: '.radial-choices [data-choice]:not([disabled]), [data-ract="transport"], [data-ract="develop"], [data-ract="commerce"], [data-ract="fort"], [data-ract="industry"], [data-ract="buildRail"]',
                city: sel
              };
            }
            return { city: G.players.red.capital };
          },
          done: (G) => (G.stats.red?.build || 0) > (G._tutBuildBase ?? 0)
        },
        {
          title: '4/6 · 余力屯田与结束回合',
          body: '用不完的 AP 不会浪费：点击右侧 <b>「结束行动」</b> 时，每剩余 1 AP 会自动折算 <b>+2 金屯田</b>。<br>👉 点击右侧的 <b>「结束行动」</b> 进入下一回合实战攻防！',
          onEnter: (G) => { G._tutEndRound = G.round; },
          target: () => ({ dom: '#btnEnd' }),
          done: (G) => G.round > (G._tutEndRound ?? 1) && G.current === 'red'
        },
        {
          title: '5/6 · 核心战术：零 AP 进攻与断敌补给',
          body: '注意看前线蓝方伸过来的突出部！V3.1 中<b>进攻消耗 0 AP + 4 金</b>（要求 <b>攻击 &gt; 防御</b>）。与其硬啃后方坚城，不如一刀斩断咽喉城——后方敌城一旦断连就会变成<b>红斜线孤立</b>（无收入、无支援、持续掉防，10 回合自动变中立）！<br>👉 点击光标指向的<b>蓝方前线城</b>，点 <b>「⚔ 进攻」</b>！',
          onEnter: (G, D, E) => {
            G._tutAtkBase = G.stats.red?.attack || 0;
            ensureStandardSparringFront(G, D, E);
          },
          target: (G, sel, D, E) => {
            const legal = E.legalTargets(G, 'red', 'attack');
            const neck = G._tutNeckCity && legal.includes(G._tutNeckCity) ? G._tutNeckCity : legal[0];
            if (sel && G.owner[sel] === 'blue' && legal.includes(sel)) return { dom: '[data-ract="attack"]', city: sel };
            return { city: neck };
          },
          done: (G) => (G.stats.red?.attack || 0) > (G._tutAtkBase ?? 0)
        },
        {
          title: '6/6 · 围攻叠层与取胜之道（教学完成！）',
          body: '干得漂亮！再记住最后一条破城秘诀：若遇到一次打不穿的要塞，进攻受挫会挂上<b>【围攻】</b>，下回合继续打会依次叠到 <b>+2 / +3 / +4 攻击</b>（也可先点右侧<b>「整军 +1 攻」</b>蓄力）！<br>右侧上方会实时显示本局胜利条件（占领 <b>60% 地区</b>、<b>领先 25 分保持 3 回合</b>或<b>终局最高分</b>）。现在点击下方「完成教学」，自由打赢这局吧！',
          target: () => ({ dom: '#leadMeter' }),
          done: () => false
        }
      ];
    }

    if (kind === 'frenzy') {
      return [
        {
          title: '1/4 · 狂热法则：4 AP 与「囤积税」警报',
          body: '欢迎来到<b>狂热模式</b>（已直接为你载入第 6 回合成型盘面）！这里每回合基础 <b>4 AP</b>，且<b>取消了 25 金币和 12 收入的硬上限</b>。<br>⚠️ 但请注意右侧你的金币（<b>38 金</b>）：<b>超过 25 金的部分每回合结算会损耗 25%（囤积税）</b>！狂热的铁律就是：以战养战，把钱花光！点击「下一步」立刻把余钱转化成爆发力。',
          target: () => ({ dom: '#players .pcard.active' }),
          done: () => false
        },
        {
          title: '2/4 · 狂热神技：金币征调（+1 AP）',
          body: '钱多花不完？点击右侧的 <b>「征调 +1 AP（8金）」</b>（每回合限 1 次），立刻把超额金币变成第 5 点行动力，既能规避囤积税，又能打出恐怖的单回合连招！<br>👉 请点击右侧 <b>「征调 +1 AP」</b> 按钮。',
          onEnter: (G) => { G.players.red.gold = Math.max(G.players.red.gold, 30); },
          target: () => ({ dom: '#btnRally' }),
          done: (G) => G.players.red?.rallyRound === G.round
        },
        {
          title: '3/4 · 产销动员（−1 AP）与大规模基建',
          body: '狂热模式下产销配对上限放宽至 <b>6 组</b>。你当前已有 ≥2 组铁水产销配对，激活了绿色的 <b>「动员可用（−1 AP）」</b>：本回合在产销网城市内第 1 次建设或抢修少花 1 AP！<br>👉 点击 <b>武汉</b> 或周边己方城市，执行任意一次<b>建设 / 工业化 / 修铁路</b>。',
          onEnter: (G) => {
            G._tutBuildBase = G.stats.red?.build || 0;
            G.players.red.ap = Math.max(G.players.red.ap, 3);
          },
          target: (G, sel, D) => {
            const wh = byShortMap(D)['武汉'];
            if (sel && G.owner[sel] === 'red') {
              return {
                dom: '.radial-choices [data-choice]:not([disabled]), [data-ract="fort"], [data-ract="commerce"], [data-ract="transport"], [data-ract="industry"], [data-ract="develop"], [data-ract="buildRail"]',
                city: sel
              };
            }
            return { city: wh };
          },
          done: (G) => (G.stats.red?.build || 0) > (G._tutBuildBase ?? 0)
        },
        {
          title: '4/4 · 零 AP 闪电推进（教学完成！）',
          body: '现在你手里依然有充沛的 AP 和钢铁加成！北面的蓝方前线城 <b>信阳</b> 防守空虚。<br>👉 点击 <b>信阳</b> → 点 <b>「⚔ 进攻」</b> 一举拿下它，然后用剩余 AP 尽情向中原扩张吧！',
          onEnter: (G) => {
            G._tutAtkBase = G.stats.red?.attack || 0;
            G.players.red.gold = Math.max(G.players.red.gold, 10);
          },
          target: (G, sel, D, E) => {
            const xy = byShortMap(D)['信阳'];
            const legal = E.legalTargets(G, 'red', 'attack');
            const tgt = (xy && legal.includes(xy)) ? xy : legal[0];
            if (sel && G.owner[sel] === 'blue' && legal.includes(sel)) return { dom: '[data-ract="attack"]', city: sel };
            return { city: tgt };
          },
          done: (G) => (G.stats.red?.attack || 0) > (G._tutAtkBase ?? 0)
        }
      ];
    }

    // story (262 三国 · 执蜀汉)
    return [
      {
        title: '1/5 · 世祚兴衰与金边重镇',
        body: '欢迎来到<b>剧情模式</b>（262 三国 · 你执<b>蜀汉</b>）！剧情模式不计现代省域/区域分，唯一生命线是左上角的<b>【世祚（初始 100，归零即灭国）】</b>。<br>地图上带<b>金色描边</b>的是你的原属重镇，失守重镇或首都（−25/35）会大扣世祚；反之领土扩至开局 1.3 倍可触发<b>【开疆中兴】</b>每回合回血！点击「下一步」体验历史外交。',
        target: () => ({ dom: '#epochBoard' }),
        done: () => false
      },
      {
        title: '2/5 · 点选世祚榜，唤出外交专使',
        body: '多方历史局绝不能闭门造车。左上角世祚榜同时也是<b>快捷外交入口</b>——蜀与东吴初始双向好感为<b>友善（+35）</b>，与曹魏则是<b>宿敌（−70）</b>。<br>👉 请直接点击左上角世祚榜中的 <b>「吴」</b>，打开对吴外交卡！',
        target: () => ({ dom: '#epochBoard [data-epoch="green"]' }),
        done: () => !!$('#epochBoard [data-epoch="green"][aria-expanded="true"]')
      },
      {
        title: '3/5 · 三档联盟（虚盟 / 通援 / 联军）与遣使',
        body: '联盟按双方最低好感自动分三档：<b>虚盟</b>（仅停火）→ <b>通援</b>（≥16 借道补给）→ <b>联军</b>（≥41 借道出兵 + 联军包围 + <b>共享围攻叠层</b>）！小势力也可<b>称臣</b>成为直属/松散/自治附庸。<br>👉 在弹出的对吴外交卡中点击 <b>「建立联盟」</b> 或 <b>「遣使」</b>（教学局东吴必定欣然应允）！',
        target: () => {
          if (!$('#epochBoard [data-epoch="green"][aria-expanded="true"]')) return { dom: '#epochBoard [data-epoch="green"]' };
          return { dom: '#dipCard [data-treaty="alliance"], #dipCard [data-treaty="envoy"], #dipCard' };
        },
        done: (G, D, E) => E.isAllied(G, 'red', 'green') || G.foreign?.visits?.red === G.round
      },
      {
        title: '4/5 · 破关利器：整军备战',
        body: '东线稳固后即可专心北伐！面对曹魏关隘，先点右侧 <b>「整军 +1 攻（2A 6金）」</b> 积攒战备（上限 +3）——记住：<b>整军只有在真正攻克敌城后才会消耗</b>，挂围攻受挫绝不白吞！<br>👉 请点击右侧的 <b>「整军 +1 攻」</b> 按钮。',
        onEnter: (G) => {
          const closeBtn = $('#closeDip'); if (closeBtn) closeBtn.click();
          G.players.red.ap = Math.max(G.players.red.ap, 2);
          G.players.red.gold = Math.max(G.players.red.gold, 15);
        },
        target: () => ({ dom: '#btnPrepare' }),
        done: (G) => (G.players.red?.prep || 0) >= 1
      },
      {
        title: '5/5 · 挥师北伐与连续进攻（教学完成！）',
        body: '战备就绪！剧情模式从<b>第 2 回合起取消每回合限攻 1 次的限制</b>，钱够就能多路连击；右侧展开你的势力卡还能查看本方<b>阶段目标</b>（蜀第 8 回合守住成都可回世祚 +8、整军 +1），特定历史节点还会弹出<b>历史抉择事件</b>！<br>👉 点击陇右前线的魏城 <b>天水</b> → 点 <b>「⚔ 进攻」</b> 打响北伐第一战吧！',
        onEnter: (G) => {
          G._tutAtkBase = G.stats.red?.attack || 0;
          G.players.red.gold = Math.max(G.players.red.gold, 12);
        },
        target: (G, sel, D, E) => {
          const ts = byShortMap(D)['天水'];
          const legal = E.legalTargets(G, 'red', 'attack').filter((id) => G.owner[id] === 'blue');
          const direct = legal.filter((id) => G.g.land[id].some((n) => G.owner[n] === 'red'));
          const tgt = (ts && direct.includes(ts)) ? ts : (direct[0] || legal[0]);
          if (sel && G.owner[sel] === 'blue' && legal.includes(sel)) return { dom: '[data-ract="attack"]', city: sel };
          return { city: tgt };
        },
        done: (G) => (G.stats.red?.attack || 0) > (G._tutAtkBase ?? 0)
      }
    ];
  }

  function ensureOverlayDom() {
    if ($('#tutCard')) return;
    const spot = document.createElement('div');
    spot.id = 'tutSpot';
    spot.className = 'tut-spot hidden';
    spot.innerHTML = '<div class="tut-ring"></div><div class="tut-hand">👆</div>';
    document.body.appendChild(spot);

    const card = document.createElement('div');
    card.id = 'tutCard';
    card.className = 'tut-card hidden';
    card.innerHTML = `
      <div class="tut-head">
        <span id="tutBadge" class="tut-badge">🎓 新手引导</span>
        <div class="tut-head-btns">
          <button type="button" id="btnTutPrev" class="ghost small">‹ 上一步</button>
          <button type="button" id="btnTutNext" class="ghost small">跳过此步 ›</button>
          <button type="button" id="btnTutExit" class="ghost small" title="关闭引导并继续当前对局">✕ 退出</button>
        </div>
      </div>
      <h4 id="tutTitle"></h4>
      <div id="tutBody" class="tut-body"></div>
      <div class="tut-foot">
        <span id="tutDots" class="tut-dots"></span>
        <button type="button" id="btnTutPrimary" class="primary small hidden">下一步 ›</button>
      </div>`;
    document.body.appendChild(card);

    $('#btnTutPrev').onclick = () => stepTo(active ? active.stepIdx - 1 : 0);
    $('#btnTutNext').onclick = () => stepTo(active ? active.stepIdx + 1 : 0);
    $('#btnTutPrimary').onclick = () => {
      if (!active) return;
      if (active.stepIdx >= active.steps.length - 1) stop();
      else stepTo(active.stepIdx + 1);
    };
    $('#btnTutExit').onclick = () => stop();

    window.addEventListener('resize', schedulePosition);
    window.addEventListener('scroll', schedulePosition, true);
  }

  function start(kind) {
    if (!B) return;
    ensureOverlayDom();
    const steps = buildSteps(kind);
    active = { kind, steps, stepIdx: 0 };
    B.launchPreset(kind, createTutorialPreset);
    enterCurrentStep();
  }

  function stop() {
    active = null;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    const s = $('#tutSpot'), c = $('#tutCard');
    if (s) s.classList.add('hidden');
    if (c) c.classList.add('hidden');
  }

  function stepTo(idx) {
    if (!active) return;
    if (idx < 0) idx = 0;
    if (idx >= active.steps.length) { stop(); return; }
    active.stepIdx = idx;
    enterCurrentStep();
  }

  function enterCurrentStep() {
    if (!active || !B) return;
    const G = B.getGame();
    const step = active.steps[active.stepIdx];
    if (step.onEnter && G) {
      step.onEnter(G, B.D, B.E);
      if (B.rerender) B.rerender();
    }
    renderCard();
    schedulePosition();
  }

  function renderCard() {
    ensureOverlayDom();
    const card = $('#tutCard');
    if (!active) { card.classList.add('hidden'); return; }
    const step = active.steps[active.stepIdx];
    const modeName = active.kind === 'frenzy' ? '⚡ 狂热模式教程' : active.kind === 'story' ? '📜 剧情模式教程' : '🎓 标准模式教程';
    $('#tutBadge').textContent = modeName;
    $('#tutTitle').textContent = step.title;
    $('#tutBody').innerHTML = step.body;
    $('#btnTutPrev').disabled = active.stepIdx === 0;
    const isLast = active.stepIdx === active.steps.length - 1;
    const manualStep = step.done.toString().includes('false');
    $('#btnTutNext').classList.toggle('hidden', isLast || manualStep);
    const prim = $('#btnTutPrimary');
    if (isLast || manualStep) {
      prim.classList.remove('hidden');
      prim.textContent = isLast ? '完成教学 · 自由实战' : '明白，下一步 ›';
    } else {
      prim.classList.add('hidden');
    }
    $('#tutDots').innerHTML = active.steps.map((_, i) => `<i class="${i === active.stepIdx ? 'on' : i < active.stepIdx ? 'done' : ''}"></i>`).join('');
    card.classList.remove('hidden');
  }

  function positionSpotlight() {
    const spot = $('#tutSpot');
    if (!spot) return;
    if (!active || !B) { spot.classList.add('hidden'); return; }
    const G = B.getGame();
    if (!G || G.phase === 'over') { spot.classList.add('hidden'); return; }
    const step = active.steps[active.stepIdx];
    const tgt = step.target ? step.target(G, B.getSel(), B.D, B.E) : null;
    if (!tgt) { spot.classList.add('hidden'); return; }

    let rect = null;
    if (tgt.dom) {
      const list = Array.from(document.querySelectorAll(tgt.dom)).filter((el) => {
        if (!el || el.closest('.hidden')) return false;
        const cs = window.getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      });
      const el = list.find((x) => !x.disabled) || list[0] || null;
      if (el) {
        const r = el.getBoundingClientRect();
        rect = { x: r.left + r.width / 2, y: r.top + r.height / 2, w: Math.max(44, r.width + 14), h: Math.max(44, r.height + 14), round: r.width < 90 && r.height < 90 };
      }
    }
    if (!rect && tgt.city) {
      const pt = B.getScreenCenter(tgt.city);
      const wrap = $('#mapWrap');
      if (pt && wrap) {
        const wr = wrap.getBoundingClientRect();
        rect = { x: wr.left + pt.x, y: wr.top + pt.y, w: 58, h: 58, round: true };
      }
    }
    if (!rect) { spot.classList.add('hidden'); return; }
    spot.style.left = rect.x + 'px';
    spot.style.top = rect.y + 'px';
    spot.style.width = rect.w + 'px';
    spot.style.height = rect.h + 'px';
    spot.classList.toggle('box', !rect.round);
    spot.classList.remove('hidden');
  }

  function schedulePosition() {
    if (!active) return;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(() => { rafId = 0; positionSpotlight(); });
  }

  /** 每次 UI render 后调用：检查当前步骤是否已由玩家动作完成，并刷新光标坐标 */
  function sync() {
    if (!active || !B || active._syncing) return;
    const G = B.getGame();
    if (!G) return;
    if (G.phase === 'over') { stop(); return; }
    const step = active.steps[active.stepIdx];
    if (step && step.done && step.done(G, B.D, B.E)) {
      if (active.stepIdx < active.steps.length - 1) {
        active.stepIdx++;
        const next = active.steps[active.stepIdx];
        let mutated = false;
        if (next.onEnter) {
          next.onEnter(G, B.D, B.E);
          mutated = true;
        }
        renderCard();
        if (mutated && B.rerender) {
          active._syncing = true;
          try { B.rerender(); } finally { if (active) active._syncing = false; }
        }
      } else {
        stop();
        return;
      }
    }
    schedulePosition();
  }

  function init(bridge) {
    B = bridge;
  }

  window.GameTutorial = { init, start, stop, sync, schedulePosition, isActive: () => !!active };
})();
