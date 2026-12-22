    // ---------- 会话导航箭头（四期 v6） ----------
    // 需求：把宿主「回到底部」∨ 换成一对贴在输入框上方的小箭头，逐条跳到「我发的消息」；
    // 往上到已加载内容顶部时自动触发宿主的「加载更早」，加载完落到新出现的那条用户消息。
    // 宿主 ∨ 是 React 条件渲染（滚到底自动消失）、类名带 CSS Modules 哈希，硬搬 DOM 会闪、
    // 会丢状态机；所以仍是「隐藏宿主 ∨ + 自绘一对按钮 + 自己实现跳转」。
    // 开关关 / 导航条被宿主隐藏时整组撤销，宿主原生 ∨ 自动恢复（降级）。
    const NAV_ARROWS_STYLE_ID = `${NS}-nav-arrows-style`;
    const NAV_ARROWS_ROOT_ID = `${NS}-nav-arrows-root`;
    const NAV_ARROW_SIZE = 22;
 // 实机反馈：28 仍偏大且顶到右侧栏 → 22，右侧正好留出小间距
    const NAV_ARROW_BASE_SIZE = 28;
 // 改动前按钮尺寸，用来把箭头组右边缘钉回原位置，保持右侧空白不变
    const NAV_ARROW_GAP = 8;
 // 按钮组底部离输入框顶部的距离（贴着输入框）
    const NAV_ARROW_INNER_GAP = 8;
 // 两按钮竖排间距，与静态 CSS 的 gap 一致
    const NAV_TARGET_INSET = 24;
 // 跳转后目标消息距滚动视口顶部留白
    const NAV_LOAD_TIMEOUT_MS = 8000;
 // 自动「加载更早」等待上限，超时静默放弃
    // 宿主类名带 CSS Modules 哈希，只认稳定后缀 / data 属性
    const NAV_USER_ROW_SELECTOR = 'div[class*="_userRow"]';
 // .Sixlwa_userRow：我发的消息行
    const NAV_LOAD_OLDER_SELECTOR = 'div[class*="_older"] > button';
 // .EvIC1a_older：仅 hasMore 时渲染
    const NAV_COMPOSER_SELECTOR = '[data-composer-card]';
    const NAV_COLUMN_SELECTOR = '[data-slot="conversation.chat.flow"]';
 // 正文内容列（稳定 data 属性，无哈希）
    // ↓ 在上、↑ 在下：保留原 ∨ 在上、↑ 追加的相对次序
    const NAV_ARROW_DEFS = [
      {
        dir: 'down',
        labelKey: 'settings.navArrows.nextMine',
        icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>',
      },
      {
        dir: 'up',
        labelKey: 'settings.navArrows.prevMine',
        icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg>',
      },
    ];
    // 自动「加载更早」的挂起状态：与位置观察器分开，关开关 / 降级时必须对称清掉
    let navArrowsLoading = false;
    let navArrowsLoadTimer = null;
    let navArrowsLoadMO = null;
    let navArrowsLoadFirst = null;
    let navArrowsLoadCount = 0;
    // 「加载更早」落点的再钉计时器：宿主会在内容前插后把容器拉回底部（实机两次复现），
    // 我们在 MutationObserver 里立即滚也会被同一拍覆盖，只能稍后按目标行实时位置再钉
    let navArrowsPinTimers = [];
    function readNavArrows() {
      return readBoolPref(PREF_KEYS.navArrows, true); // 默认打开
    }
    function readNavHistory() {
      return readBoolPref(PREF_KEYS.navHistory, true); // 历史消息按钮开关，默认开
    }
    function readNavKeyHistory() {
      return readBoolPref(PREF_KEYS.navKeyHistory, true); // 输入框 ↑/↓ 调历史开关，默认开
    }
    // 历史消息按钮图标（时钟 + 列表线稿，与宿主同款描边风）
    const NAV_HISTORY_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9 9 0 0 0-6.36 2.64L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>';
    // 导航条真的可见才算数：宿主 @container (width<=900px) 会 display:none，
    // 轮次少于 2 条时整个 nav 都不渲染 —— 两种情况下都不能接管宿主 ∨
    function navArrowFrame(contentEl) {
      if (typeof document === 'undefined') return null;
      const nav = (contentEl && typeof contentEl.querySelector === 'function'
        ? contentEl.querySelector(CONTENT_ALIGN_NAV_SELECTOR) : null)
        || document.querySelector(CONTENT_ALIGN_NAV_SELECTOR);
      if (!nav) return null;
      if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
        try { if (window.getComputedStyle(nav).display === 'none') return null; } catch (_) { /* 忽略 */ }
      }
      return nav;
    }
    // 可见的会话容器：主会话 + 每个并排镜像列都可能同时在场，导航箭头必须按容器各挂一套。
    // 注意：收起右侧栏后，镜像列的 [data-conversation-content] 仍留在 DOM 里、只是 visibility:hidden
    // （尺寸还在、offsetParent 也非 null）。若只按尺寸/offsetParent 判定，就会把隐藏镜像列当成活容器：
    // 它的箭头 root 不被摘除，还会因「本列 composer 查不到 → 全局回退」被摆到主会话 composer 上，
    // 与主会话箭头重叠（实机 bug）。所以这里必须连可见性一起判。
    function navElVisible(el) {
      if (!el || typeof el.getBoundingClientRect !== 'function') return false;
      try {
        const r = el.getBoundingClientRect();
        if (!(r.width > 0 && r.height > 0 && el.offsetParent !== null)) return false;
      } catch (_) { return false; }
      if (typeof el.checkVisibility === 'function') {
        try { if (!el.checkVisibility({ checkVisibilityCSS: true })) return false; } catch (_) { /* 忽略 */ }
      }
      if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
        try {
          const cs = window.getComputedStyle(el);
          if (cs && (cs.visibility === 'hidden' || cs.display === 'none')) return false;
        } catch (_) { /* 忽略 */ }
      }
      return true;
    }
    // 同一个 pane 内（主区 / 每个镜像列）正常只会有一份会话容器。切会话的瞬间，React 可能让
    // 「旧的 [data-conversation-content]」还没卸载、新的已经挂上，两份同时 connected —— 若都当
    // 活容器就会各挂一套箭头（同位置双箭头）。这里按 pane 归组，每组只保留「有输入框 + 有消息」
    // 的那一份（同分取靠后者＝较新挂载），主区与各镜像列互不影响，多列并排仍各自有一套。
    function navContainerPaneKey(el) {
      try {
        const pane = el.closest('[data-dockkit-pane],[data-sidebar-right-session]');
        if (pane) return pane;
      } catch (_) { /* 忽略 */ }
      return null; // null = 主区
    }
    function dedupeNavContainers(list) {
      const groups = new Map();
      for (const el of list) {
        const key = navContainerPaneKey(el);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(el);
      }
      if (groups.size === list.length) return list; // 没有同 pane 冲突，原样返回
      const out = [];
      for (const els of groups.values()) {
        if (els.length === 1) { out.push(els[0]); continue; }
        let best = els[els.length - 1];
        let bestScore = -1;
        for (const el of els) {
          let score = 0;
          try { if (navComposerRect(el)) score += 4; } catch (_) { /* 忽略 */ }
          try { if (navHasMessages(el)) score += 2; } catch (_) { /* 忽略 */ }
          if (score >= bestScore) { bestScore = score; best = el; } // 平局取靠后者（较新挂载）
        }
        out.push(best);
      }
      return out;
    }
    function navContainers() {
      if (typeof document === 'undefined') return [];
      const list = Array.prototype.slice.call(document.querySelectorAll(CONTENT_ALIGN_SCOPE))
        .filter(navElVisible);
      return dedupeNavContainers(list);
    }
    // 只认「可见的主会话」容器：DSH 切会话 / 开并排镜像时，文档里可能同时挂多份
    // [data-conversation-content]（隐藏的旧会话、右侧镜像列）。全局 querySelector 只会取第一份，
    // 若它恰好是隐藏的或镜像列，箭头就绑到看不见的消息流上 —— 表现就是「点了没反应」。
    function activeChatContent() {
      if (typeof document === 'undefined') return null;
      const all = Array.prototype.slice.call(document.querySelectorAll(CONTENT_ALIGN_SCOPE));
      if (!all.length) return null;
      const vis = all.filter(navElVisible);
      const pool = vis.length ? vis : all;
      const mirrorAttr = `[data-${NS}-mirror-tab],[data-sidebar-right-session]`;
      const main = pool.find((el) => {
        try { return !el.closest(mirrorAttr); } catch (_) { return true; }
      });
      return main || pool[0];
    }
    function navUserRows(contentEl) {
      const scope = contentEl || document;
      if (!scope || typeof scope.querySelectorAll !== 'function') return [];
      return Array.prototype.slice.call(scope.querySelectorAll(NAV_USER_ROW_SELECTOR));
    }
    // 优先从「真正的滚动容器」里取用户消息行：activeChatContent 失效、取到 document 兜底时，
    // 若直接全文档 querySelectorAll，会把隐藏会话 / 镜像列里的 userRow 也混进来（顺序错乱 → 跳多格）。
    // 滚动容器是宿主亲手挑的可见层，从它子树里取行最稳。
    function navRowsFor(scroller, contentEl) {
      if (scroller && typeof scroller.querySelectorAll === 'function') {
        const list = Array.prototype.slice.call(scroller.querySelectorAll(NAV_USER_ROW_SELECTOR));
        if (list.length) return list;
      }
      return navUserRows(contentEl);
    }
    function navLoadButton(scroller, scope) {
      const fromScroller = scroller && typeof scroller.querySelector === 'function'
        ? scroller.querySelector(NAV_LOAD_OLDER_SELECTOR) : null;
      if (fromScroller) return fromScroller;
      return scope && typeof scope.querySelector === 'function'
        ? scope.querySelector(NAV_LOAD_OLDER_SELECTOR) : null;
    }
    function navScroller(contentEl) {
      const fromContent = contentEl && contentEl.querySelector('[data-conversation-scroll]');
      if (fromContent) return fromContent;
      if (typeof document === 'undefined') return null;
      const all = Array.prototype.slice.call(document.querySelectorAll('[data-conversation-scroll]'));
      if (!all.length) return null;
      // 优先挑真正能滚的那份（内容高度 > 可视高度），避免拿到隐藏会话 / 未挂载的滚动层
      const scrolly = all.find((el) => (Number(el.scrollHeight) || 0) > (Number(el.clientHeight) || 0) + 1);
      return scrolly || all[0];
    }
    // 「当前」= 正文顶线（滚动视口顶 + NAV_TARGET_INSET）所在的那条用户消息。
    // 落点也钉在同一条线上，所以「跳一次 = 走一格」，不会因取「视口中线最近一条」而一次跨多格。
    function navCurrentIndex(rows, scroller) {
      if (!rows.length) return -1;
      let line = 0;
      if (scroller && typeof scroller.getBoundingClientRect === 'function') {
        const b = scroller.getBoundingClientRect();
        const h = Number(b.height) || Number(scroller.clientHeight) || 0;
        line = b.top + (h > 0 ? NAV_TARGET_INSET : 0);
      }
      let current = -1;
      for (let i = 0; i < rows.length; i += 1) {
        const r = typeof rows[i].getBoundingClientRect === 'function' ? rows[i].getBoundingClientRect() : null;
        if (!r) continue;
        if (r.top <= line + 1) current = i; else break;
      }
      return current;
    }
    // 派发宿主认可的「阅读意图」：宿主 ChatViewport 在 READING_INTENTS（wheel / pointerdown /
    // keydown…，不查 isTrusted）上打断跟随——followingTail 时任何程序化 scrollTo 都会在
    // scroll 事件里被 followTail() 吸回底部（实机 trace：↑ 后 5s 位置回到 max）。
    // 我们的箭头按钮挂在 body 上、不在滚动容器内，点击的 pointerdown 不会经过 scroller，
    // 宿主感知不到阅读意图 → 滚动前必须自己补一个 pointerdown（普通 Event 即可，
    // 宿主 pointerdown 分支不查 instanceof / 键值）。
    function navReaderIntent(scroller) {
      if (!scroller || typeof scroller.dispatchEvent !== 'function') return;
      try { scroller.dispatchEvent(new Event('pointerdown', { bubbles: true })); } catch (_) { /* 忽略 */ }
    }
    function navScrollRow(scroller, row, instant) {
      if (!row) return;
      navReaderIntent(scroller);
      // 首选「精确滚到 目标行顶 = 视口顶 + inset」：与 navCurrentIndex 用同一条线，
      // 落点稳定、每次只走一格；不依赖 scrollIntoView 的 block 语义（不同引擎不一）。
      // 目标必须夹取进 [0, max]：最底部那条用户消息的「行顶 - inset」可能超出可滚上限
      // （下方只剩它的回复），不夹取会被浏览器 clamp 成原地不动（实机反馈「↓ 点了没反应」）。
      const b = scroller && typeof scroller.getBoundingClientRect === 'function' ? scroller.getBoundingClientRect() : null;
      const r = typeof row.getBoundingClientRect === 'function' ? row.getBoundingClientRect() : null;
      if (b && r) {
        const max = Math.max(0, (Number(scroller.scrollHeight) || 0) - (Number(scroller.clientHeight) || 0));
        const want = (Number(scroller.scrollTop) || 0) + (r.top - b.top) - NAV_TARGET_INSET;
        const top = Math.min(max, Math.max(0, want));
        try {
          if (typeof scroller.scrollTo === 'function') { scroller.scrollTo({ top, behavior: instant ? 'auto' : 'smooth' }); return; }
          scroller.scrollTop = top; return;
        } catch (_) { /* 退回 scrollIntoView */ }
      }
      if (typeof row.scrollIntoView === 'function') {
        try { row.scrollIntoView({ block: 'start', behavior: instant ? 'auto' : 'smooth' }); } catch (_) { /* 忽略 */ }
      }
    }
    function setNavArrowsBusy(busy) {
      for (const root of navArrowsRoots.values()) {
        if (!root || !root.isConnected) continue;
        if (busy) root.dataset.busy = '1'; else delete root.dataset.busy;
      }
    }
    function cancelNavArrowsPending() {
      navArrowsLoading = false;
      if (navArrowsLoadTimer) { clearTimeout(navArrowsLoadTimer); navArrowsLoadTimer = null; }
      if (navArrowsLoadMO) { navArrowsLoadMO.disconnect(); navArrowsLoadMO = null; }
      navArrowsLoadFirst = null;
      navArrowsLoadCount = 0;
      setNavArrowsBusy(false);
    }
    function clearNavArrowsPins() {
      for (const timer of navArrowsPinTimers) clearTimeout(timer);
      navArrowsPinTimers = [];
    }
    // 「加载更早」的落点保卫：内容前插后宿主会把容器拉回底部，MutationObserver 里
    // 立即滚会被同一拍覆盖（实机：61 → 1494 → 1680=底部）。对策：瞬时落点 + 五次再钉
    // （实机 trace：宿主吸底窗口 ≥600ms，两次再钉都被盖回）——按目标行实时 rect 重算
    // 期望位置，漂了就立刻拉回来；行被 React 重建则放弃。
    function navArrowsPinTarget(scroller, row) {
      clearNavArrowsPins();
      const pin = (delay) => {
        const timer = setTimeout(() => {
          navArrowsPinTimers = navArrowsPinTimers.filter((x) => x !== timer);
          if (!navArrowsOn) return;
          if (!scroller || typeof scroller.getBoundingClientRect !== 'function') return;
          if (!row || typeof row.getBoundingClientRect !== 'function') return;
          const b = scroller.getBoundingClientRect();
          const r = row.isConnected ? row.getBoundingClientRect() : null;
          if (!b || !r || !(Number(r.height) > 0)) return; // 目标行已不在文档里 → 放弃
          const max = Math.max(0, (Number(scroller.scrollHeight) || 0) - (Number(scroller.clientHeight) || 0));
          const want = Math.min(max, Math.max(0, (Number(scroller.scrollTop) || 0) + (r.top - b.top) - NAV_TARGET_INSET));
          const cur = Number(scroller.scrollTop) || 0;
          if (Math.abs(cur - want) > 4) {
            try { scroller.scrollTo({ top: want }); } catch (_) { scroller.scrollTop = want; }
          }
        }, delay);
        navArrowsPinTimers.push(timer);
      };
      pin(150);
      pin(400);
      pin(800);
      pin(1300);
      pin(1900);
    }
    function finishOlderPage(scroller, scope, timedOut) {
      const rows = navRowsFor(scroller, scope);
      const first = navArrowsLoadFirst;
      const count = navArrowsLoadCount;
      cancelNavArrowsPending();
      // 目标 = 新加载块里紧邻原顶部那条，才是连续的「上一个我发的消息」
      let target = null;
      if (first) {
        const at = rows.indexOf(first);
        if (at > 0) target = rows[at - 1];
      }
      if (!target && rows.length > count) target = rows[0]; // 原第一行被 React 重建时降级取最顶
      if (!target && timedOut) return; // 超时且没加载出任何新内容：静默不动
      if (target) {
        // 瞬时落点（smooth 动画的 300ms 窗口正好被宿主回底覆盖）+ 两次再钉保位置
        navScrollRow(scroller, target, true);
        navArrowsPinTarget(scroller, target);
      }
    }
    function requestOlderPage(scroller, scope, rows) {
      const btn = navLoadButton(scroller, scope);
      if (!btn || btn.disabled) return; // 没有更多历史 / 正在加载 → 静默
      navArrowsLoading = true;
      navArrowsLoadFirst = rows[0] || null;
      navArrowsLoadCount = rows.length;
      setNavArrowsBusy(true);
      if (typeof MutationObserver !== 'undefined') {
        navArrowsLoadMO = new MutationObserver(() => {
          if (!navArrowsLoading) return;
          const now = navRowsFor(scroller, scope);
          const first = navArrowsLoadFirst;
          if ((first && now.indexOf(first) > 0) || now.length > navArrowsLoadCount) {
            finishOlderPage(scroller, scope, false);
          }
        });
        try { navArrowsLoadMO.observe(scope, { childList: true, subtree: true }); } catch (_) { /* 忽略 */ }
      }
      navArrowsLoadTimer = setTimeout(() => {
        if (navArrowsLoading) finishOlderPage(scroller, scope, true);
      }, NAV_LOAD_TIMEOUT_MS);
      try { btn.click(); } catch (_) { finishOlderPage(scroller, scope, true); }
    }
    function scrollConversation(dir, contentElArg) {
      if (typeof document === 'undefined') return;
      const contentEl = (contentElArg && contentElArg.isConnected ? contentElArg : null) || activeChatContent();
      const scope = contentEl || document;
      const scroller = navScroller(contentEl);
      const rows = navRowsFor(scroller, contentEl);
      if (!rows.length || navArrowsJumping) return;
      // 用户点了箭头 = 新的滚动指令：立刻撤销上一轮「加载更早」的落点保卫钉，
      // 否则残留的钉会在平滑动画中途把视口拉回老落点（真机 down 被拉回的根因）。
      clearNavArrowsPins();
      const current = navCurrentIndex(rows, scroller);
      const step = dir === 'up' ? -1 : 1;
      // 顶部还没任何行被顶线跨过（current = -1）：向下取第一条，向上则触发加载更早
      const next = current < 0 ? (step > 0 ? 0 : -1) : current + step;
      if (next < 0) {
        // 往上已到已加载内容顶部：自动触发宿主「加载更早」，加载完落到新出现的那条
        if (dir === 'up' && scroller && !navArrowsLoading) requestOlderPage(scroller, scope, rows);
        return;
      }
      if (next >= rows.length) {
        // 往下已到最后一个用户消息：再点一次直达会话最新（底部），把最新的回复看完
        if (dir === 'down' && scroller) {
          navArrowsJumping = true;
          if (navArrowsJumpTimer) clearTimeout(navArrowsJumpTimer);
          navArrowsJumpTimer = setTimeout(() => { navArrowsJumping = false; navArrowsJumpTimer = null; }, 320);
          scroller.scrollTo({ top: Math.max(0, scroller.scrollHeight - scroller.clientHeight), behavior: 'smooth' });
        }
        return;
      }
      navArrowsJumping = true;
      if (navArrowsJumpTimer) clearTimeout(navArrowsJumpTimer);
      navArrowsJumpTimer = setTimeout(() => { navArrowsJumping = false; navArrowsJumpTimer = null; }, 320);
      navScrollRow(scroller, rows[next]);
    }
    // 每个可见会话容器各一套箭头（主会话 + 并排镜像列）；容器消失时随 root 一起摘掉。
    const navArrowsRoots = new Map();
    let navArrowsRootSeq = 0;
    function navArrowsRoot(contentEl) {
      let root = navArrowsRoots.get(contentEl);
      if (root && root.isConnected) return root;
      root = document.createElement('div');
      navArrowsRootSeq += 1;
      root.id = `${NAV_ARROWS_ROOT_ID}-${navArrowsRootSeq}`;
      root.className = `${NS}-nav-arrows`;
      // 先隐藏：容器刚挂载时可能还量不到输入框/正文列坐标，若此刻就 display:flex，
      // 会先在视口左上角闪一下、下一轮 sync 才挪到正确位置。定位成功才点亮。
      root.dataset.on = '0';
      for (const def of NAV_ARROW_DEFS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `${NS}-nav-arrow`;
        btn.dataset.dir = def.dir;
        btn.setAttribute('aria-label', t(def.labelKey));
        btn.title = t(def.labelKey);
        btn.innerHTML = def.icon;
        btn.addEventListener('click', () => scrollConversation(def.dir, contentEl));
        root.appendChild(btn);
      }
      // 历史消息按钮：竖排在两个箭头正下方、同款 22px 圆钮；悬浮/点击弹出「我发过的消息」列表。
      const histBtn = document.createElement('button');
      histBtn.type = 'button';
      histBtn.className = `${NS}-nav-arrow ${NS}-nav-history-btn`;
      histBtn.dataset.role = 'history';
      histBtn.setAttribute('aria-label', t('navHistory.button'));
      histBtn.title = t('navHistory.button');
      histBtn.innerHTML = NAV_HISTORY_ICON;
      histBtn.addEventListener('mouseenter', () => openNavHistory(contentEl, histBtn));
      histBtn.addEventListener('mouseleave', () => scheduleNavHistoryClose());
      histBtn.addEventListener('click', (ev) => {
        try { ev.preventDefault(); ev.stopPropagation(); } catch (_) { /* 忽略 */ }
        if (navHistoryPop && navHistoryPop.dataset.on === '1' && navHistoryRootEl === contentEl) {
          navHistoryPinned = !navHistoryPinned;
          if (!navHistoryPinned) closeNavHistory(true);
        } else {
          navHistoryPinned = true;
          openNavHistory(contentEl, histBtn);
        }
      });
      root.appendChild(histBtn);
      // 挂 body 而非任何会话容器：宿主标题栏是 containment 容器，
      // 其内部的 position:fixed 会以标题栏为包含块，视口坐标全错
      document.body.appendChild(root);
      navArrowsRoots.set(contentEl, root);
      return root;
    }
    function navComposerRect(contentEl) {
      const scope = contentEl || activeChatContent() || (typeof document !== 'undefined' ? document : null);
      let card = scope && scope.querySelector ? scope.querySelector(NAV_COMPOSER_SELECTOR) : null;
      // 全局回退只用于「没指定容器」的主路径。一旦调用方给了明确 contentEl（主会话或某个镜像列），
      // 就绝不能回退到别处的 composer —— 否则隐藏镜像列查不到自己的输入框时，会被摆到主会话
      // 输入框右侧，和主会话箭头重叠（实机 bug）。
      if (!card && !contentEl && typeof document !== 'undefined') {
        card = document.querySelector(NAV_COMPOSER_SELECTOR);
      }
      if (!card || typeof card.getBoundingClientRect !== 'function') return null;
      const r = card.getBoundingClientRect();
      return r && Number(r.width) > 0 ? r : null;
    }
    function navColumnRect(contentEl) {
      const scope = contentEl || activeChatContent() || (typeof document !== 'undefined' ? document : null);
      if (!scope || typeof scope.querySelector !== 'function') return null;
      // 与 navComposerRect 同规则：给了明确 contentEl 就只在它自己的子树里找，绝不跨容器回退。
      let col = scope.querySelector(NAV_COLUMN_SELECTOR) || scope.querySelector('[class*="_column"]');
      if (!col && !contentEl && typeof document !== 'undefined') {
        col = document.querySelector(NAV_COLUMN_SELECTOR) || document.querySelector('[class*="_column"]');
      }
      if (!col || typeof col.getBoundingClientRect !== 'function') return null;
      const r = col.getBoundingClientRect();
      return r && Number(r.width) > 0 ? r : null;
    }
    function positionNavArrows(root, contentEl, allowFallback) {
      if (!root) return false;
      const target = contentEl || activeChatContent();
      const col = navColumnRect(target);
      const cr = navComposerRect(target);
      // 切会话时容器常先以全宽布局出现、输入框后到：此时若拿正文列右边当锚点，
      // 箭头会先出现在最右边再弹回输入框右侧。没拿到输入框就保持隐藏，等重试。
      if (!cr && !allowFallback) {
        root.dataset.on = '0';
        return false;
      }
      // 只按「当前可见的按钮」算组高：箭头可能被关掉只剩历史按钮，或反过来。
      const visibleBtns = Array.prototype.slice.call(root.children).filter(
        (b) => b && b.style && b.style.display !== 'none',
      );
      const btnCount = visibleBtns.length || 1;
      const totalH = btnCount * NAV_ARROW_SIZE
        + (btnCount - 1) * NAV_ARROW_INNER_GAP;
      // 横向：把「箭头组右边缘」钉在改动前的位置（原按钮 28px 时 right = card.right + 28），
      // 按钮缩小后整体右移、右边缘不动，保证输入框到右侧的空白宽度和以前一模一样。
      let leftPx = null;
      if (cr) leftPx = Math.round(cr.right) + (NAV_ARROW_BASE_SIZE - NAV_ARROW_SIZE);
      else if (col) leftPx = Math.round(col.right);
      else {
        const nav = navArrowFrame(target);
        if (nav && typeof nav.getBoundingClientRect === 'function') leftPx = Math.round(nav.getBoundingClientRect().right);
      }
      if (leftPx === null) {
        // 坐标还没就绪：保持隐藏，交给 sync 的短重试补定位，绝不带着默认 left/top 亮相。
        root.dataset.on = '0';
        return false;
      }
      // 纵向：贴输入框上方（组底边离卡片顶 8px）；没有卡片时退回导航条正下方
      let topPx = null;
      if (cr) topPx = Math.round(cr.top - NAV_ARROW_GAP - totalH);
      else {
        const nav = navArrowFrame(target);
        topPx = nav && typeof nav.getBoundingClientRect === 'function'
          ? Math.round(nav.getBoundingClientRect().bottom + NAV_ARROW_GAP) : 4;
      }
      // 是否属于并排镜像列 / dockkit pane。这类 root：①跳过右栏夹取，否则自己的箭头会被
      // 全局右栏（其实正是这个 pane，class 也含 rightbarCol）夹回 pane 左缘＝分叉线，叠到主会话
      // 箭头旁出现「多两个」；②要抬高 z-index，因为 pane 内容层(_tabCell)有 z≈10，会盖住挂在
      // body 上 z-index:9 的浮层，导致镜像列箭头位置对却看不见。
      const targetInMirror = !!(target && typeof target.closest === 'function'
        && target.closest('[data-dockkit-pane],[data-dsh-cockpit-mirror-tab],[data-sidebar-right-session]'));
      let isMirrorRoot = targetInMirror;
      if (typeof document !== 'undefined') {
        const rb = document.querySelector('[class*="rightbarCol"]');
        const rbHostsTarget = !!(rb && target && typeof rb.contains === 'function' && rb.contains(target));
        isMirrorRoot = isMirrorRoot || rbHostsTarget;
        // 只在真的会压到右栏时才往回收（右边缘不超过右栏左边缘），平时不改变原位置
        if (rb && !isMirrorRoot && typeof rb.getBoundingClientRect === 'function') {
          const rbRect = rb.getBoundingClientRect();
          if (rbRect && Number(rbRect.width) > 0) {
            leftPx = Math.min(leftPx, Math.round(rbRect.left) - NAV_ARROW_SIZE);
          }
        }
      }
      // 镜像列 root 抬到 pane 内容层(z≈10)之上、仍低于宿主菜单/弹层(z≈1000+)；主列维持 CSS 的 z-index:9
      const wantZ = isMirrorRoot ? '40' : '';
      if ((root.style.zIndex || '') !== wantZ) root.style.zIndex = wantZ;
      const vw = (typeof window !== 'undefined' && Number(window.innerWidth)) || 9999;
      leftPx = Math.max(4, Math.min(leftPx, vw - NAV_ARROW_SIZE - 4));
      topPx = Math.max(4, topPx);
      const left = `${leftPx}px`;
      const top = `${topPx}px`;
      if (root.style.left !== left) root.style.left = left;
      if (root.style.top !== top) root.style.top = top;
      if (root.dataset.on !== '1') root.dataset.on = '1';
      return true;
    }
    // 只在「开关开」时隐藏宿主 ∨；宿主类名带哈希，只认 _toBottom 后缀。
    // 作用域 [data-conversation-content][data-conversation-region="chat"] 把特异性提到 (0,3,1)，
    // 稳稳压过宿主 .EvIC1a_toBottom 的 (0,1,0)。并排镜像列里宿主的导航条可能被 @container
    // 直接藏掉（连原生 ∨ 一起），所以这里统一按「开关开」而非「导航条可见」判断。
    function navArrowsStyleText(active) {
      if (!active) return '';
      return `${CONTENT_ALIGN_SCOPE} button[class*="_toBottom"]{display:none;}`;
    }
    function navSessionIdFor(el) {
      if (el && typeof el.closest === 'function') {
        const hostPane = el.closest('[data-sidebar-right-session]');
        if (hostPane) {
          const v = hostPane.getAttribute('data-sidebar-right-session');
          if (v) return v;
        }
        const mt = el.closest(`[data-${NS}-mirror-tab]`);
        if (mt) {
          const v = mt.getAttribute(`data-${NS}-mirror-session`);
          if (v) return v;
        }
      }
      const svc = readService(moduleCtx, 'sessions');
      let snap = null;
      try { snap = svc && svc.list && typeof svc.list.getSnapshot === 'function' ? svc.list.getSnapshot() : null; } catch (_) { snap = null; }
      return viewSessionStore.value || mainViewSessionId(snap) || null;
    }
    function navReadUserMessages(sessionId) {
      const svc = readService(moduleCtx, 'sessions');
      if (!svc || typeof svc.binding !== 'function' || !sessionId) return [];
      let binding = null;
      try { binding = svc.binding(sessionId); } catch (_) { binding = null; }
      const es = binding && binding.eventSource;
      if (!es || typeof es.getSnapshot !== 'function') return [];
      let snap = null;
      try { snap = es.getSnapshot(); } catch (_) { return []; }
      const entries = snap && Array.isArray(snap.entries) ? snap.entries : [];
      const out = [];
      for (const e of entries) {
        if (!e || e.type !== 'event' || !e.event) continue;
        const ev = e.event;
        if (ev.type !== 'user/message' || !ev.data) continue;
        // 只保留用户真实输入：跳过记忆注入 / 系统提示 / 运行时上下文 / 技能目录 / 时间戳等合成消息。
        const src = ev.data.source;
        if (src && src.kind && src.kind !== 'user') continue;
        let text = qvContentText(ev.data.content);
        if (!text) {
          const blocks = Array.isArray(ev.data.content) ? ev.data.content : [];
          const hasImage = blocks.some((b) => b && (b.type === 'image' || b.type === 'image_ref' || b.type === 'attachment' || b.type === 'file'));
          if (hasImage) text = t('navHistory.image');
        }
        if (text) out.push(text);
      }
      return out;
    }
    async function navLoadAllHistory(sessionId) {
      const svc = readService(moduleCtx, 'sessions');
      if (!svc || typeof svc.binding !== 'function' || !sessionId) return false;
      let binding = null;
      try { binding = svc.binding(sessionId); } catch (_) { binding = null; }
      const sess = binding && binding.session;
      const es = binding && binding.eventSource;
      if (!sess || typeof sess.loadOlder !== 'function' || !es || typeof es.getSnapshot !== 'function') return false;
      let guard = 0;
      let progressed = false;
      try {
        while (guard++ < 60) {
          const snap = es.getSnapshot();
          if (!snap || !snap.hasMore) break;
          await sess.loadOlder();
          progressed = true;
        }
      } catch (_) { /* 加载失败则退回当前已载入部分 */ }
      return progressed;
    }
    function navNormText(s) {
      return String(s == null ? '' : s).replace(/\u200B/g, '').replace(/\s+/g, '');
    }
    function navComposerEditable(contentEl) {
      const scope = contentEl || activeChatContent() || (typeof document !== 'undefined' ? document : null);
      if (!scope || typeof scope.querySelector !== 'function') return null;
      let card = scope.querySelector(NAV_COMPOSER_SELECTOR);
      if (!card && !contentEl && typeof document !== 'undefined') card = document.querySelector(NAV_COMPOSER_SELECTOR);
      let ed = card ? card.querySelector('[contenteditable="true"]') : null;
      if (!ed && card && card.isContentEditable) ed = card;
      return ed || null;
    }
    function navReplaceComposerText(editable, text, sessionId) {
      const value = text == null ? '' : String(text);
      // 优先用宿主官方 InputActions.setDraft：它直接改输入框「草稿模型」，受控编辑器会正确重渲染，
      // 比 execCommand / textContent 在「多行、替换已有内容」场景可靠得多（实测那两种会 no-op 或 append）。
      // 跨包显式钩子（方案 C）：inputActionsMap 归 search 包，nav 独立安装时从 window 读同一张表。
      const actionMap = (typeof window !== 'undefined' && window.__dshCockpitInputActions) || inputActionsMap;
      const actions = sessionId && actionMap ? actionMap.get(sessionId) : null;
      if (actions && typeof actions.setDraft === 'function') {
        try { actions.setDraft(value); } catch (_) { /* 忽略 */ }
        try { if (editable) editable.focus(); } catch (_) { /* 忽略 */ }
        return;
      }
      // 兜底：没有 InputActions 时（boot 直开、宿主 shell 未就绪）直接写 contenteditable。
      if (!editable) return;
      try { editable.focus(); } catch (_) { /* 忽略 */ }
      let done = false;
      try {
        const sel = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(editable);
        if (sel) { sel.removeAllRanges(); sel.addRange(range); }
        if (value) {
          try { done = document.execCommand('insertText', false, value); } catch (_) { done = false; }
        } else {
          try { document.execCommand('delete'); } catch (_) { /* 忽略 */ }
          done = true;
        }
      } catch (_) { done = false; }
      if (!done) {
        try {
          editable.textContent = value;
          editable.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }));
        } catch (_) { /* 忽略 */ }
      }
      try {
        const sel = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(editable);
        range.collapse(false);
        if (sel) { sel.removeAllRanges(); sel.addRange(range); }
      } catch (_) { /* 忽略 */ }
    }
    let navHistoryPop = null;
    let navHistoryRootEl = null;
    let navHistoryBtn = null;
    let navHistoryCloseTimer = null;
    let navHistoryPinned = false;
    function navEnsureHistoryPop() {
      if (navHistoryPop && navHistoryPop.isConnected) return navHistoryPop;
      const pop = document.createElement('div');
      pop.className = `${NS}-nav-history-pop`;
      pop.setAttribute('role', 'dialog');
      pop.dataset.on = '0';
      pop.addEventListener('mouseenter', () => {
        if (navHistoryCloseTimer) { clearTimeout(navHistoryCloseTimer); navHistoryCloseTimer = null; }
      });
      pop.addEventListener('mouseleave', () => scheduleNavHistoryClose());
      document.body.appendChild(pop);
      navHistoryPop = pop;
      return pop;
    }
    function navRenderHistoryPop(contentEl) {
      const pop = navEnsureHistoryPop();
      const sessionId = navSessionIdFor(contentEl);
      const messages = navReadUserMessages(sessionId);
      pop.textContent = '';
      const head = document.createElement('div');
      head.className = `${NS}-nav-history-head`;
      head.textContent = t('navHistory.title');
      pop.appendChild(head);
      let list = null;
      if (!messages.length) {
        const empty = document.createElement('div');
        empty.className = `${NS}-nav-history-empty`;
        empty.textContent = t('navHistory.empty');
        pop.appendChild(empty);
      } else {
        list = document.createElement('div');
        list.className = `${NS}-nav-history-list`;
        messages.forEach((text) => {
          const row = document.createElement('button');
          row.type = 'button';
          row.className = `${NS}-nav-history-item`;
          row.textContent = text;
          row.title = text;
          row.addEventListener('click', () => {
            navReplaceComposerText(navComposerEditable(contentEl), text, navSessionIdFor(contentEl));
            closeNavHistory(true);
          });
          list.appendChild(row);
        });
        pop.appendChild(list);
      }
      try { if (list) list.scrollTop = list.scrollHeight; } catch (_) { /* 忽略 */ }
      return pop;
    }
    function openNavHistory(contentEl, btn) {
      if (!readNavHistory()) return;
      const sessionId = navSessionIdFor(contentEl);
      const pop = navRenderHistoryPop(contentEl);
      navHistoryRootEl = contentEl;
      navHistoryBtn = btn;
      pop.dataset.on = '1';
      positionNavHistory(btn);
      // 若还有更早历史未载入，后台补齐后重建列表，保证「所有消息」完整。
      const svc = readService(moduleCtx, 'sessions');
      let es = null;
      try { const b = svc && typeof svc.binding === 'function' ? svc.binding(sessionId) : null; es = b && b.eventSource; } catch (_) { es = null; }
      let hasMore = false;
      try { const s = es && typeof es.getSnapshot === 'function' ? es.getSnapshot() : null; hasMore = !!(s && s.hasMore); } catch (_) { hasMore = false; }
      if (hasMore) {
        navLoadAllHistory(sessionId).then((changed) => {
          if (!changed) return;
          if (navHistoryPop !== pop || pop.dataset.on !== '1' || navHistoryRootEl !== contentEl) return;
          navRenderHistoryPop(contentEl);
          positionNavHistory(btn);
        });
      }
    }
    function positionNavHistory(btn) {
      const pop = navHistoryPop;
      if (!pop || !btn) return;
      const r = btn.getBoundingClientRect();
      const vw = (typeof window !== 'undefined' && Number(window.innerWidth)) || 1280;
      const vh = (typeof window !== 'undefined' && Number(window.innerHeight)) || 800;
      const maxH = Math.max(160, Math.min(420, Math.round(r.top) - 24));
      pop.style.maxHeight = `${maxH}px`;
      const pw = pop.offsetWidth || 320;
      const ph = pop.offsetHeight || Math.min(maxH, 240);
      let left = Math.round(r.right - pw);
      let top = Math.round(r.top - 8 - ph);
      if (top < 8) top = Math.round(r.bottom + 8);
      left = Math.max(8, Math.min(left, vw - pw - 8));
      top = Math.max(8, Math.min(top, vh - ph - 8));
      pop.style.left = `${left}px`;
      pop.style.top = `${top}px`;
      try { refreshNavHistoryContrast(pop); } catch (e) { /* ignore */ }
    }
    function scheduleNavHistoryClose() {
      if (navHistoryPinned) return;
      if (navHistoryCloseTimer) clearTimeout(navHistoryCloseTimer);
      navHistoryCloseTimer = setTimeout(() => { navHistoryCloseTimer = null; closeNavHistory(false); }, 220);
    }
    function closeNavHistory(force) {
      if (navHistoryCloseTimer) { clearTimeout(navHistoryCloseTimer); navHistoryCloseTimer = null; }
      if (navHistoryPinned && !force) return;
      navHistoryPinned = false;
      navHistoryRootEl = null;
      navHistoryBtn = null;
      if (navHistoryPop) navHistoryPop.dataset.on = '0';
    }
    function navHistoryOnOutside(ev) {
      if (!navHistoryPop || navHistoryPop.dataset.on !== '1') return;
      const tgt = ev.target;
      if (navHistoryPop.contains(tgt)) return;
      if (tgt && tgt.closest && tgt.closest(`.${NS}-nav-history-btn`)) return;
      closeNavHistory(true);
    }
    // 输入框 ↑/↓ 调历史：只在「输入框为空」或「正在浏览历史」时接管，平时不打断光标/多行编辑。
    // 用「距最新条数」pos 记录位置（pos=0 表示最新一条，越大越旧）：异步补齐更早历史时旧消息只往数组头部加，
    // pos 天然稳定，不会像绝对索引那样被前端插入的历史顶错位。
    let navKeyHist = null;
    function navKeyHistoryOnKeydown(ev) {
      if (!readNavKeyHistory()) return;
      if (ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown') return;
      if (ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
      // 归一化到输入框根 contenteditable（事件 target 可能是里面的 <p>/文本节点）
      let editable = ev.target;
      if (editable && typeof editable.closest === 'function') {
        const root = editable.closest('[contenteditable="true"]');
        if (root) editable = root;
      }
      if (!editable || !editable.isContentEditable) return;
      if (!editable.closest || !editable.closest('[data-composer-card]')) return;
      const contentEl = editable.closest('[data-conversation-content]') || editable;
      const trimmed = navNormText(editable.innerText || editable.textContent || '');
      // 用户中途改过字就退出历史态（当前指向的消息与输入框内容不一致）
      if (navKeyHist) {
        if (navKeyHist.contentEl !== contentEl) navKeyHist = null;
        else {
          const cur = navKeyHist.messages[navKeyHist.messages.length - 1 - navKeyHist.pos];
          if (cur != null && navNormText(cur) !== trimmed) navKeyHist = null;
        }
      }
      if (ev.key === 'ArrowUp') {
        if (!navKeyHist) {
          if (trimmed !== '') return; // 非空：让光标正常上移
          const sid = navSessionIdFor(contentEl);
          const messages = navReadUserMessages(sid);
          if (!messages.length) return;
          navKeyHist = { contentEl, messages, pos: 0, draft: '' };
          ev.preventDefault();
          ev.stopPropagation();
          // 首次 ↑ 显示最新一条
          navReplaceComposerText(editable, messages[messages.length - 1], sid);
          // 后台补齐更早历史：旧消息只往数组头部加，pos 不变；只更新数组并夹紧 pos。
          navLoadAllHistory(sid).then((changed) => {
            if (!changed || !navKeyHist || navKeyHist.contentEl !== contentEl) return;
            const filled = navReadUserMessages(sid);
            if (filled.length > navKeyHist.messages.length) {
              navKeyHist.messages = filled;
              if (navKeyHist.pos > filled.length - 1) navKeyHist.pos = filled.length - 1;
            }
          });
          return;
        }
        // 继续向更旧方向：pos+1，到最旧夹紧
        if (navKeyHist.pos >= navKeyHist.messages.length - 1) {
          ev.preventDefault();
          ev.stopPropagation();
          return;
        }
        navKeyHist.pos += 1;
        ev.preventDefault();
        ev.stopPropagation();
        navReplaceComposerText(editable, navKeyHist.messages[navKeyHist.messages.length - 1 - navKeyHist.pos], navSessionIdFor(contentEl));
        return;
      }
      // ArrowDown：不在历史态就让光标正常下移
      if (!navKeyHist) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (navKeyHist.pos <= 0) {
        // 已到最新，再往下就恢复原始草稿并退出历史态
        const draft = navKeyHist.draft || '';
        navKeyHist = null;
        navReplaceComposerText(editable, draft, navSessionIdFor(contentEl));
        return;
      }
      navKeyHist.pos -= 1;
      navReplaceComposerText(editable, navKeyHist.messages[navKeyHist.messages.length - 1 - navKeyHist.pos], navSessionIdFor(contentEl));
    }
    let navArrowsRO = null;
    let navArrowsCardRO = null;
    const navArrowsCardObserved = new Set();
    let navArrowsMO = null;
    let navArrowsTimer = null;
    let navArrowsOn = false;
    let navArrowsSig = '';
    let navArrowsOnResize = null;
    let navArrowsOnScroll = null;
    let navArrowsRetryTimer = null;
    let navArrowsRetryCount = 0;
    // 平滑滚动进行中的「去抖锁」：动画没结束时再点会按动画中的位置重新算锚点，
    // 结果一次跨两格（实机反馈「现在可能跳多格」）。锁住这一下，保证一次点击严格走一格。
    let navArrowsJumping = false;
    let navArrowsJumpTimer = null;
    // 空白态判定：容器里一条「我发的消息」都没有（新建会话 / 欢迎页）就没什么可跳转的，
    // 导航箭头不该出现。一旦发/收到内容、出现用户行，sig 里 m1 变化会把箭头唤回来。
    function navHasMessages(contentEl) {
      if (!contentEl || typeof contentEl.querySelector !== 'function') return false;
      return !!contentEl.querySelector(NAV_USER_ROW_SELECTOR);
    }
    function navArrowsSigText() {
      if (!readNavArrows() && !readNavHistory()) return 'off';
      // 每个可见会话容器都要探测：主会话 + 并排镜像列各有一套输入框/正文列，
      // 任一容器发生切会话、列宽变化、多行输入时都得重新贴。
      const parts = navContainers().map((el) => {
        const col = navColumnRect(el);
        const cr = navComposerRect(el);
        const k = col ? String(Math.round(col.right)) : 'nocol';
        const c = cr ? `${Math.round(cr.right)}|${Math.round(cr.top)}|${Math.round(cr.height)}` : 'nocard';
        // 把「是否有已发消息」也纳入签名：空白态→有消息时 rect 可能不变，靠 m 翻转触发重算
        const m = navHasMessages(el) ? 'm1' : 'm0';
        return `${k}|${c}|${m}`;
      });
      return parts.length ? `${parts.length}|${parts.join(';')}` : 'off';
    }
    function scheduleNavArrowsSync() {
      if (navArrowsTimer) clearTimeout(navArrowsTimer);
      navArrowsTimer = setTimeout(() => {
        navArrowsTimer = null;
        navArrowsSig = navArrowsSigText();
        syncNavArrows();
      }, CONTENT_ALIGN_DEBOUNCE_MS);
    }
    // 逐帧跟随：右侧栏拖拽会连续改输入框宽度，若只靠 180ms 去抖，箭头会明显滞后。
    // 直接盯住每个会话的输入框卡片，尺寸一帧一变就零延迟重贴（ResizeObserver 在绘制前回调）。
    function navArrowsObserveComposerCards() {
      if (!navArrowsCardRO) return;
      const next = new Set();
      for (const el of navContainers()) {
        const card = el && typeof el.querySelector === 'function' ? el.querySelector(NAV_COMPOSER_SELECTOR) : null;
        if (card) next.add(card);
      }
      for (const card of navArrowsCardObserved) {
        if (!next.has(card) || !card.isConnected) {
          try { navArrowsCardRO.unobserve(card); } catch (_) { /* 忽略 */ }
          navArrowsCardObserved.delete(card);
        }
      }
      for (const card of next) {
        if (navArrowsCardObserved.has(card)) continue;
        try {
          navArrowsCardRO.observe(card);
          navArrowsCardObserved.add(card);
        } catch (_) { /* 忽略 */ }
      }
    }
    function startNavArrowsWatch() {
      if (navArrowsOn || typeof document === 'undefined') return;
      navArrowsOn = true;
      navArrowsSig = navArrowsSigText();
      navArrowsOnResize = () => {
        navArrowsSig = navArrowsSigText();
        syncNavArrows();
        if (navHistoryPop && navHistoryPop.dataset.on === '1' && navHistoryBtn) positionNavHistory(navHistoryBtn);
      };
      navArrowsOnScroll = () => {
        // 滚动只影响纵向位置，逐个容器重贴；root 数量等于可见会话数，代价可忽略
        for (const [contentEl, root] of navArrowsRoots) {
          if (root && root.isConnected && root.dataset.on === '1') positionNavArrows(root, contentEl);
        }
        if (navHistoryPop && navHistoryPop.dataset.on === '1' && navHistoryBtn) positionNavHistory(navHistoryBtn);
      };
      if (typeof ResizeObserver !== 'undefined' && document.documentElement) {
        navArrowsRO = new ResizeObserver(navArrowsOnResize);
        try { navArrowsRO.observe(document.documentElement); } catch (_) { /* 忽略 */ }
        // 拖右侧栏边界时视口不变、窗口 resize 不触发，只有输入框卡片自己在变形；
        // 单独盯卡片并「零延迟」重贴，避免走上面的 180ms 去抖造成箭头滞后。
        navArrowsCardRO = new ResizeObserver(() => {
          for (const [contentEl, root] of navArrowsRoots) {
            if (root && root.isConnected) positionNavArrows(root, contentEl);
          }
          navArrowsSig = navArrowsSigText();
        });
      }
      if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('resize', navArrowsOnResize);
        // 捕获阶段：会话滚动发生在内层 [data-conversation-scroll]，冒泡不到 window
        window.addEventListener('scroll', navArrowsOnScroll, true);
      }
      if (typeof MutationObserver !== 'undefined' && document.body) {
        // 只在「导航条出现/消失/移动」时响应；自己增删 root / 写 left-top 不改变 sig，不会自激。
        // 连 style/class 属性一起看：宿主若用内联 display 切换导航条，childList 是抓不到的。
        navArrowsMO = new MutationObserver(() => {
          const sig = navArrowsSigText();
          if (sig === navArrowsSig) return;
          navArrowsSig = sig;
          scheduleNavArrowsSync();
        });
        navArrowsMO.observe(document.body, {
          childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'],
        });
      }
      // 输入框 ↑/↓ 调历史（捕获阶段，早于宿主/编辑器处理；仅空框或历史浏览态才 preventDefault）
      if (typeof document !== 'undefined' && document.addEventListener) {
        document.addEventListener('keydown', navKeyHistoryOnKeydown, true);
        document.addEventListener('mousedown', navHistoryOnOutside, true);
      }
      navArrowsObserveComposerCards();
    }
    function stopNavArrowsWatch() {
      if (!navArrowsOn) return;
      navArrowsOn = false;
      cancelNavArrowsPending(); // 关开关时不能留着「等加载更早」的挂起状态与计时器
      clearNavArrowsPins(); // 落点保卫钉也随开关一起停；降级态不清（见 syncNavArrows）
      if (navArrowsTimer) { clearTimeout(navArrowsTimer); navArrowsTimer = null; }
      if (navArrowsRetryTimer) { clearTimeout(navArrowsRetryTimer); navArrowsRetryTimer = null; }
      navArrowsRetryCount = 0;
      if (navArrowsRO) { navArrowsRO.disconnect(); navArrowsRO = null; }
      if (navArrowsCardRO) { navArrowsCardRO.disconnect(); navArrowsCardRO = null; }
      navArrowsCardObserved.clear();
      if (navArrowsMO) { navArrowsMO.disconnect(); navArrowsMO = null; }
      // 开关关掉时把每套箭头一起摘掉，宿主原生 ∨ 随样式清空自动恢复
      for (const root of navArrowsRoots.values()) {
        if (root && root.isConnected) root.remove();
      }
      navArrowsRoots.clear();
      if (typeof window !== 'undefined' && window.removeEventListener) {
        if (navArrowsOnResize) window.removeEventListener('resize', navArrowsOnResize);
        if (navArrowsOnScroll) window.removeEventListener('scroll', navArrowsOnScroll, true);
      }
      if (typeof document !== 'undefined' && document.removeEventListener) {
        document.removeEventListener('keydown', navKeyHistoryOnKeydown, true);
        document.removeEventListener('mousedown', navHistoryOnOutside, true);
      }
      navKeyHist = null;
      closeNavHistory(true);
      navArrowsOnResize = null;
      navArrowsOnScroll = null;
    }
    function syncNavArrows() {
      if (typeof document === 'undefined') return;
      const arrowsOn = readNavArrows();
      const historyOn = readNavHistory();
      const keyHistoryOn = readNavKeyHistory();
      // 三个能力任一开启都需要常驻观察器（键盘调历史也要挂 keydown；浮层按各自开关决定挂不挂）
      const enabled = arrowsOn || historyOn || keyHistoryOn;
      // 开关开着就常驻观察器：降级态（导航条被宿主 @container 藏了 / 轮次不足）也要盯着它
      // 什么时候回来，否则用户拉宽窗口后箭头永远不接管，宿主 ∨ 倒是一直在。
      // 只有开关真的关掉才整体停观察器，做到「关掉零注入零监听」。
      if (enabled) { startNavArrowsWatch(); navArrowsObserveComposerCards(); }
      else stopNavArrowsWatch();
      let styleEl = document.getElementById(NAV_ARROWS_STYLE_ID);
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = NAV_ARROWS_STYLE_ID;
        document.head.appendChild(styleEl);
      }
      // 只有箭头开关开时才隐藏宿主原生 ∨；历史按钮不需要接管宿主 ∨
      const css = navArrowsStyleText(arrowsOn);
      if (styleEl.textContent !== css) styleEl.textContent = css;
      if (!enabled) {
        // 降级态只摘按钮、不停观察器；先摘再更新 sig，避免自己的 DOM 变更触发无意义重算。
        // 不清挂起状态（cancelNavArrowsPending）：导航条会随「加载更早」重渲染而瞬时消失，
        // 这里的 cancel 会把落点保卫整条链路（MO + pins）误杀（实机 trace：位置停在
        // 纯宿主补偿位再不动）。挂起状态只随「开关关闭」（stopNavArrowsWatch）清理。
        for (const root of navArrowsRoots.values()) {
          if (root && root.isConnected) root.remove();
        }
        navArrowsRoots.clear();
      } else {
        // 只有箭头或历史按钮需要时才维护浮层 root；仅「键盘调历史」开启时不需要任何浮层。
        const needRoots = arrowsOn || historyOn;
        if (!needRoots) {
          for (const [contentEl, root] of navArrowsRoots) {
            if (root && root.isConnected) root.remove();
            navArrowsRoots.delete(contentEl);
          }
        } else {
        // 逐容器挂载：并排镜像列即使窄到触发宿主 @container 把导航条藏了，也要有自己的箭头，
        // 否则右侧会话永远没有 ↑↓（实机截图反馈的 bug）。
        const containers = navContainers();
        const alive = new Set(containers);
        for (const [contentEl, root] of navArrowsRoots) {
          if (alive.has(contentEl) && contentEl.isConnected) continue;
          if (root && root.isConnected) root.remove();
          navArrowsRoots.delete(contentEl);
        }
        let needRetry = false;
        for (const contentEl of containers) {
          // 没有输入框也没有正文列 = 还没挂载完，等下一轮 sig 变化再挂
          if (!navComposerRect(contentEl) && !navColumnRect(contentEl)) { needRetry = true; continue; }
          // 空白态（新建会话 / 一条消息都没发）不挂箭头：没有可跳转的目标，纯属多余。
          // 已存在的残留 root 一并摘掉，等出现用户行后由 sig 变化重新挂上。
          if (!navHasMessages(contentEl)) {
            const stale = navArrowsRoots.get(contentEl);
            if (stale && stale.isConnected) stale.remove();
            navArrowsRoots.delete(contentEl);
            continue;
          }
          const root = navArrowsRoot(contentEl);
          // 两个按钮各自独立开关：箭头按 arrowsOn、历史按钮按 historyOn，隐藏的按钮用 display:none，
          // 组高在 positionNavArrows 里按可见按钮数重算，保证纵向始终贴着输入框。
          for (const btn of Array.prototype.slice.call(root.children)) {
            if (!btn) continue;
            if (btn.dataset && btn.dataset.role === 'history') btn.style.display = historyOn ? '' : 'none';
            else btn.style.display = arrowsOn ? '' : 'none';
          }
          if (!positionNavArrows(root, contentEl, navArrowsRetryCount >= 8)) needRetry = true;
        }
        if (needRetry && !navArrowsRetryTimer && navArrowsRetryCount < 20) {
          // 切会话那一瞬容器可能还没量出坐标：50ms 后补一次定位，避免箭头永远藏着。
          navArrowsRetryTimer = setTimeout(() => {
            navArrowsRetryTimer = null;
            navArrowsRetryCount += 1;
            syncNavArrows();
          }, 50);
        } else if (!needRetry) {
          navArrowsRetryCount = 0;
        }
        }
      }
      if (navArrowsOn) navArrowsSig = navArrowsSigText();
      // 定位完成后立即按当前壁纸给三枚按钮上/更新图标墨色（首帧即正确，不等 800ms 轮询）。
      try { refreshNavArrowContrast(); } catch (e) { /* ignore */ }
    }
    function mirrorBadgeLabel(count) {
      return t('mirror.badge.title').replace('{n}', String(count));
    }
    function mirrorBadgeH(count) {
      const label = mirrorBadgeLabel(count);
      return h('span', {
        className: `${NS}-row-mirror-badge`,
        title: label,
        'aria-label': label,
        'data-count': String(count),
      },
      h('svg', {
        width: 13, height: 13, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        'stroke-width': 2, 'stroke-linecap': 'round', 'aria-hidden': 'true',
      },
      h('rect', { x: 3, y: 4, width: 7, height: 16, rx: 1.5 }),
      h('rect', { x: 14, y: 4, width: 7, height: 16, rx: 1.5 })),
      h('span', { className: `${NS}-row-mirror-badge-count` }, String(count)));
    }
    function mirrorBadgeDom(doc, count) {
      const label = mirrorBadgeLabel(count);
      const span = doc.createElement('span');
      span.className = `${NS}-row-mirror-badge`;
      span.title = label;
      span.setAttribute('aria-label', label);
      span.setAttribute('data-count', String(count));
      span.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="4" width="7" height="16" rx="1.5"></rect><rect x="14" y="4" width="7" height="16" rx="1.5"></rect></svg>`;
      const c = doc.createElement('span');
      c.className = `${NS}-row-mirror-badge-count`;
      c.textContent = String(count);
      span.appendChild(c);
      return span;
    }
    function mirrorLayoutIndex() {
      const hidden = new Set();
      const counts = new Map();
      // 跨包显式钩子（方案 C）：sidebarRightSvc 归 nav 包（feat/10 注册），本包独立安装时从 window 读。
      const sr = sidebarRightSvc || (typeof window !== 'undefined' ? window.__dshCockpitSidebarRight : null);
      if (!sr) return { hidden, counts };
      let tabs = [];
      try {
        const inv = sr.openTabs;
        tabs = inv && typeof inv.getSnapshot === 'function' ? inv.getSnapshot() : [];
      } catch { return { hidden, counts }; }
      for (const tab of tabs || []) {
        if (!tab || tab.kind !== MIRROR_KIND) continue;
        const parsed = parseMirrorAddress(tab.contentId);
        const mid = parsed && parsed.sessionId;
        if (!mid) continue;
        hidden.add(mid);
        const owner = tab.sessionId;
        if (owner) {
          let set = counts.get(owner);
          if (!set) { set = new Set(); counts.set(owner, set); }
          set.add(mid);
        }
      }
      return { hidden, counts };
    }
    function SidebarMirrorBadge({ sessionId, sidebarRight }) {
      const live = useSourceSnapshot(sidebarRight && sidebarRight.openTabs);
      if (!sessionId || !Array.isArray(live)) return null;
      const seen = new Set();
      for (const tab of live) {
        if (!tab || tab.sessionId !== sessionId || tab.kind !== MIRROR_KIND) continue;
        const parsed = parseMirrorAddress(tab.contentId);
        if (parsed && parsed.sessionId) seen.add(parsed.sessionId);
      }
      if (!seen.size) return null;
      // 主会话本身也计入：徽标 = 1 + 镜像会话数
      return mirrorBadgeH(seen.size + 1);
    }
    function SidebarGroupRunning({ sessionId, sidebarRight, uiSession }) {
      const live = useSourceSnapshot(sidebarRight && sidebarRight.openTabs);
      const statusMap = useSourceSnapshot((() => { try { return uiSession && uiSession.sessionStatus; } catch (_) { return undefined; } })());
      if (!sessionId || !Array.isArray(live)) return null;
      const members = [];
      for (const tab of live) {
        if (!tab || tab.sessionId !== sessionId || tab.kind !== MIRROR_KIND) continue;
        const parsed = parseMirrorAddress(tab.contentId);
        if (parsed && parsed.sessionId) members.push(parsed.sessionId);
      }
      if (!members.length) return null;
      const statusOfId = (id) => (statusMap && typeof statusMap.get === 'function' ? statusMap.get(id) : null);
      const selfSt = statusOfId(sessionId);
      const selfKind = selfSt && selfSt.pendingInteraction && selfSt.pendingInteraction.kind;
      const selfBusy = !!(selfSt && (selfSt.running === true || selfSt.completionUnread === true
        || selfKind === 'approval' || selfKind === 'plan-review' || selfKind === 'question'));
      if (selfBusy) return null; // 宿主已自行渲染自身状态，避免叠加
      const anyRun = members.some((mid) => { const s = statusOfId(mid); return !!(s && s.running === true); });
      if (!anyRun) return null;
      return h('span', { className: `${NS}-row-status` }, h(IconSpinner, { size: 14, className: `${NS}-row-spin` }));
    }
