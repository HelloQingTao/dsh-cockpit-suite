    // ---------- 会话导航箭头（四期 v6） ----------
    // 需求：把宿主「回到底部」∨ 换成一对贴在输入框上方的小箭头，逐条跳到「我发的消息」；
    // 往上到已加载内容顶部时自动触发宿主的「加载更早」，加载完落到新出现的那条用户消息。
    // 宿主 ∨ 是 React 条件渲染（滚到底自动消失）、类名带 CSS Modules 哈希，硬搬 DOM 会闪、
    // 会丢状态机；所以仍是「隐藏宿主 ∨ + 自绘一对按钮 + 自己实现跳转」。
    // 开关关 / 导航条被宿主隐藏时整组撤销，宿主原生 ∨ 自动恢复（降级）。
    const NAV_ARROWS_STYLE_ID = `${NS}-nav-arrows-style`;
    const NAV_ARROWS_ROOT_ID = `${NS}-nav-arrows-root`;
    const NAV_ARROW_SIZE = 22; // 实机反馈：28 仍偏大且顶到右侧栏 → 22，右侧正好留出小间距
    const NAV_ARROW_BASE_SIZE = 28; // 改动前按钮尺寸，用来把箭头组右边缘钉回原位置，保持右侧空白不变
    const NAV_ARROW_GAP = 8; // 按钮组底部离输入框顶部的距离（贴着输入框）
    const NAV_ARROW_INNER_GAP = 8; // 两按钮竖排间距，与静态 CSS 的 gap 一致
    const NAV_TARGET_INSET = 24; // 跳转后目标消息距滚动视口顶部留白
    const NAV_LOAD_TIMEOUT_MS = 8000; // 自动「加载更早」等待上限，超时静默放弃
    // 宿主类名带 CSS Modules 哈希，只认稳定后缀 / data 属性
    const NAV_USER_ROW_SELECTOR = 'div[class*="_userRow"]'; // .Sixlwa_userRow：我发的消息行
    const NAV_LOAD_OLDER_SELECTOR = 'div[class*="_older"] > button'; // .EvIC1a_older：仅 hasMore 时渲染
    const NAV_COMPOSER_SELECTOR = '[data-composer-card]';
    const NAV_COLUMN_SELECTOR = '[data-slot="conversation.chat.flow"]'; // 正文内容列（稳定 data 属性，无哈希）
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
