    // ---------- 会话并排展示（右侧 dockkit 列 + 宿主 embedded 会话视图） ----------
    // 原理：宿主 dsh-client-ui-subagent 的「侧栏聊天」就是「在右侧栏渲染另一个会话的完整
    // 消息流」的官方实现——注册一种 tab 类型，body 用
    // renderFactorySlot('conversation.content', {variant:'embedded'}) 实例化官方会话内容工厂，
    // 再由 SessionProvider 把 retain 到的会话引用注入 session scope。cockpit 照抄这套契约，
    // 把「子智能体会话」泛化成「任意会话」；分栏 / 拖分隔条改宽度 / 全屏 / 关闭 / 浮动
    // 全部复用宿主 dockkit，不自绘布局、不读 host 事件、不改 index.js。
    const MIRROR_ID = `${NS}-session-mirror`;
    const MIRROR_KIND = 'cockpit-session-mirror';
    const MIRROR_SCHEME = 'cockpit-mirror';
    const MIRROR_ADDRESS = `dsh-resource://${MIRROR_SCHEME}/session/`;
    const MIRROR_SLOT = `${NS}.mirror.conversation`;

    function mirrorAddress(sessionId) {
      return `${MIRROR_ADDRESS}${encodeURIComponent(sessionId)}`;
    }

    function parseMirrorAddress(value) {
      let url;
      try {
        url = new URL(value);
      } catch {
        return null;
      }
      if (url.protocol !== 'dsh-resource:' || url.hostname.toLowerCase() !== MIRROR_SCHEME) return null;
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts.length !== 2 || parts[0] !== 'session') return null;
      try {
        const sessionId = decodeURIComponent(parts[1]);
        return sessionId ? { sessionId } : null;
      } catch {
        return null;
      }
    }

    /** factory slot 不可用时（第三方插件拿不到 renderFactorySlot）给一个可读的降级提示，
     *  这就是本次「最小 spike」的观测点：刷新后右侧列若显示这段文案，说明要退兜底 A′。 */
    function MirrorFallback({ reason }) {
      return h('div', { className: `${NS}-mirror-fallback` },
        h('div', { className: `${NS}-mirror-fallback-title` }, t('mirror.unavailable')),
        h('div', { className: `${NS}-mirror-fallback-hint` }, t('mirror.unavailable.hint')),
        reason ? h('code', { className: `${NS}-mirror-fallback-code` }, String(reason)) : null,
      );
    }

    /** 装配阶段填入：把某个会话开到右侧列。菜单项只持有这个函数的闭包，
     *  不直接碰宿主服务（服务可能比菜单项晚就绪）。 */
    let mirrorOpener = null;
    let mirrorRowSyncTick = null;
    /** 装配阶段填入：root ctx 直接 ctx.get 拿不到的 sidebarRight（会话作用域服务），
     *  由 registerSessionMirror 在 inject scope 里发布，供划选引用/搜索跳转复用。 */
    let sidebarRightSvc = null;

    function mirrorResourceProvider(sessions) {
      return {
        protocol: MIRROR_SCHEME,
        async *open(resourceAddress, { signal }) {
          const address = parseMirrorAddress(resourceAddress);
          if (!address) throw new Error(`${LOG}: invalid mirror address "${resourceAddress}"`);
          if (signal && signal.aborted) return;
          // retain 的 target 只能是字符串 SessionId 或 SubagentAddress 对象；
          // 普通会话一律传字符串，不能包成 {sessionId}。
          const reference = sessions.retain(address.sessionId, {
            source: 'cockpitMirror',
            signal,
          });
          try {
            yield { ok: true, value: { address, reference } };
            await new Promise((resolve) => {
              if (!signal || signal.aborted) return resolve();
              signal.addEventListener('abort', resolve, { once: true });
            });
          } finally {
            reference.release();
          }
        },
      };
    }

    /** embedded 会话只显示 Chat 视图（不显示 Plan / Diff 等其它 target view）。 */
    function FixedChatView(props) {
      return h(React.Fragment, null,
        props.renderSlot('conversation.session', { view: 'chat' }));
    }

    // 稳定的引用：每次渲染都新建 slots / params 对象，会被 factory 当成「新注册」，
    // 导致内嵌会话反复重挂 → 输入框焦点丢失、右侧窗口闪烁。提到模块级复用。
    const MIRROR_CONTENT_PROPS = { variant: 'embedded', phase: 'active', hero: false };
    const MIRROR_VIEW_SLOTS = { views: FixedChatView };

    /** 官方 conversation.content factory 的一个实例。phase 固定 active：
     *  从侧栏选中的都是已有消息的会话，不需要 hero/blank 壳。 */
    function MirrorConversationPanel({ renderFactorySlot }) {
      if (typeof renderFactorySlot !== 'function') {
        return h(MirrorFallback, { reason: 'renderFactorySlot unavailable' });
      }
      let node;
      try {
        node = renderFactorySlot('conversation.content',
          MIRROR_CONTENT_PROPS,
          { slots: MIRROR_VIEW_SLOTS });
      } catch (e) {
        console.warn(LOG, 'embedded conversation factory failed:', e?.message ?? e);
        return h(MirrorFallback, { reason: e?.message ?? e });
      }
      if (node == null) {
        // factory 没被解析到（第三方插件不可见 / slot 名对不上）——spike 观测点
        return h(MirrorFallback, { reason: 'conversation.content factory returned nothing' });
      }
      return node;
    }

    /** tab body：用 resource 提供的会话引用包住 session scope，再渲染内嵌会话。 */
    function MirrorTab(props) {
      const { useResource, useTabInfo, SessionProvider, renderSlot } = props;
      if (typeof useTabInfo !== 'function' || typeof useResource !== 'function') {
        return h(MirrorFallback, { reason: 'useTabInfo / useResource unavailable' });
      }
      const info = useTabInfo();
      const tab = info && info.tab;
      const resource = useResource(tab && tab.contentId);
      const value = resource && resource.value;
      if (value === void 0 || value === null || typeof SessionProvider !== 'function') return null;
      return h('div', {
        className: `${NS}-mirror-tab`,
        [`data-${NS}-mirror-tab`]: '',
        [`data-${NS}-mirror-session`]: (value && value.address && value.address.sessionId) || '',
      },
        h(SessionProvider, { session: value.reference },
          typeof renderSlot === 'function' ? renderSlot(MIRROR_SLOT, {}) : null));
    }

    function currentMainSessionId(sidebarRight) {
      try {
        const mounted = sidebarRight && sidebarRight.mounted;
        return mounted && typeof mounted.getSnapshot === 'function' ? mounted.getSnapshot() : undefined;
      } catch { return undefined; }
    }

    // ---- 列宽：手动优先 + 结构变化重排 ----
    const MIRROR_WIDTHS_KEY = `${NS}.mirrorWidths`;
    const SIDEBAR_COLLAPSED_KEY = `${NS}.sidebarCollapsed`;
    // 同步可视提示：权威值要等 profile 同步完才拿得到，首帧判断不了会先渲染成展开再收起。
    // 这里把「上次是否收起」同步存一份到 localStorage（只作首帧隐身的可视提示，不替代权威值），
    // 让 beginSidebarBootGuard 在 paint 前就能决定是否先藏住左栏 → 收起用户刷新后直接是收起态，无展开闪烁。
    const SIDEBAR_COLLAPSED_HINT_KEY = `${NS}.sidebarCollapsedHint`;
    // 我们自己写布局时置一个静默窗，期间窗格宽度变化不当作「用户手动拖动」。
    let mirrorApplyingUntil = 0;

    function markMirrorApplying(ms = 700) { mirrorApplyingUntil = Date.now() + ms; }

    // 首帧就藏住「本应收起」的左栏，等复原完再露出，避免刷新时先展开再收起。
    let sidebarBootRelease = null;

    /** 如果记着「左栏收起」，在首帧给 <html> 加一个类把左栏直接隐身 + 关掉过渡，
     *  等复原逻辑跑完再摘掉；返回释放函数。未记「收起」时什么都不做。 */
    function beginSidebarBootGuard() {
      if (typeof document === 'undefined') return () => {};
      let collapsed = false;
      // ① 优先用同步可视提示（localStorage）——它在上次收/展时即刻写入，paint 前就能读到。
      try { if (localStorage.getItem(SIDEBAR_COLLAPSED_HINT_KEY) === 'true') collapsed = true; } catch { /* 忽略 */ }
      // ② 若权威值已经同步到（少见的晚挂载场景），以权威值为准覆盖提示。
      try {
        const v = readBoolPref(SIDEBAR_COLLAPSED_KEY, null);
        if (v === true || v === false) collapsed = v === true;
      } catch { /* 忽略 */ }
      // ③ 「刷新后保留收起状态」总开关关掉时，不做任何首帧隐身，完全按宿主默认。
      try { if (readBoolPref(PREF_KEYS.sidebarKeepCollapsed, true) === false) collapsed = false; } catch { /* 忽略 */ }
      if (!collapsed) return () => {};
      const cls = `${NS}-sidebar-booting`;
      try { document.documentElement.classList.add(cls); } catch { return () => {}; }
      const release = () => {
        try { document.documentElement.classList.remove(cls); } catch { /* 忽略 */ }
      };
      // 兜底：万一复原逻辑没跑到（服务缺失等），2.5s 后也把左栏放出来，绝不永久隐身。
      const safety = setTimeout(release, 2500);
      return () => { clearTimeout(safety); release(); };
    }

    /** 打开并排会话时，「瞬时打开」开启则临时关掉宿主 frame 的列宽过渡，
     *  让最终分栏一帧到位、不再有「变形」过程；~800ms 后自动摘除，不影响其它过渡。
     *  设置项：并列会话 → 瞬时打开（默认开）。 */
    let mirrorInstantTimer = null;
    function beginMirrorInstantGuard() {
      let on = true;
      try { on = readBoolPref(PREF_KEYS.mirrorInstant, true) === true; } catch { on = true; }
      if (!on || typeof document === 'undefined') return;
      const cls = `${NS}-mirror-instant`;
      try { document.documentElement.classList.add(cls); } catch { return; }
      if (mirrorInstantTimer) clearTimeout(mirrorInstantTimer);
      mirrorInstantTimer = setTimeout(() => {
        mirrorInstantTimer = null;
        try { document.documentElement.classList.remove(cls); } catch { /* 忽略 */ }
      }, 800);
    }

    /** 停靠窗格，按视觉顺序（左→右）返回 paneId。 */
    /** 真正在视口里、看得见的停靠窗格。
     *  右栏收起时宿主仍会在 DOM 里留一份 pane（画在视口外），若把它当投放目标，
     *  预览框会画到屏幕外、drop 也会落进看不见的列——必须先按视口过滤。 */
    function visibleDockPaneEls() {
      try {
        const vw = (typeof window !== 'undefined' && window.innerWidth) || 1200;
        const vh = (typeof window !== 'undefined' && window.innerHeight) || 800;
        return Array.from(document.querySelectorAll('[data-dockkit-pane]')).filter((n) => {
          if (n.closest('[hidden]')) return false;
          const r = n.getBoundingClientRect();
          return r.width > 40 && r.height > 40 && r.right > 1 && r.left < vw - 1 && r.bottom > 1 && r.top < vh - 1;
        });
      } catch { return []; }
    }

    function visibleDockPaneIds() {
      return visibleDockPaneEls().map((n) => n.getAttribute('data-dockkit-pane')).filter(Boolean);
    }

    function dockPanesInOrder(layout) {
      const panes = [];
      const nodes = layout && layout.nodes;
      if (!nodes) return panes;
      const walk = (id) => {
        const node = nodes[id];
        if (!node) return;
        if (node.children && node.children.length) { for (const child of node.children) walk(child); return; }
        if (node.kind === 'pane' && node.host === 'dock') panes.push(id);
      };
      walk(layout.rootId);
      return panes;
    }

    /** 这个窗格当前显示的是哪个 mirror 会话（不是 mirror 页签返回 null）。 */
    function paneMirrorSession(layout, paneId) {
      const node = layout && layout.nodes && layout.nodes[paneId];
      const tabs = layout && layout.tabs;
      if (!node || !tabs) return null;
      // 优先活动页签；活动页签还没落到 tabs 里（刚开列的竞态）时，退而扫这个窗格的所有页签。
      const order = [];
      if (node.activeTabId != null) order.push(node.activeTabId);
      for (const id of (node.tabs || [])) if (order.indexOf(id) < 0) order.push(id);
      for (const tabId of order) {
        const tab = tabs[tabId];
        if (!tab || tab.kind !== MIRROR_KIND) continue;
        const parsed = parseMirrorAddress(tab.contentId);
        if (parsed) return parsed.sessionId;
      }
      return null;
    }

    function mirrorSessionsInLayout(layout) {
      const ids = new Set();
      const tabs = layout && layout.tabs;
      if (!tabs) return ids;
      for (const id in tabs) {
        const tab = tabs[id];
        if (!tab || tab.kind !== MIRROR_KIND) continue;
        const parsed = parseMirrorAddress(tab.contentId);
        if (parsed) ids.add(parsed.sessionId);
      }
      return ids;
    }

    function readMirrorWidths() {
      const value = readPref(MIRROR_WIDTHS_KEY, null);
      return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    }

    function savedMirrorRatios(mainId) {
      const entry = mainId ? readMirrorWidths()[mainId] : null;
      return entry && typeof entry === 'object' && !Array.isArray(entry) ? entry : {};
    }

    function writeMirrorRatios(mainId, ratios) {
      if (!mainId) return;
      const table = readMirrorWidths();
      if (Object.keys(ratios).length === 0) delete table[mainId];
      else table[mainId] = ratios;
      writePref(MIRROR_WIDTHS_KEY, table);
    }

    /** 每列该占多少：手动拖过的列保持原比例，其余列平分剩下的空间；
     *  如果旧列都手动过、剩下的不够给新列一个均分位，就按比例把它们挤小。 */
    function targetMirrorRatios(panes, sessions, saved) {
      const count = panes.length;
      if (count === 0) return { ratios: [], scaled: false };
      const fair = 1 / count;
      const manual = panes.map((_, index) => {
        const sessionId = sessions[index];
        const ratio = sessionId && saved ? saved[sessionId] : undefined;
        return typeof ratio === 'number' && Number.isFinite(ratio) && ratio > 0.02 ? ratio : null;
      });
      const manualSum = manual.reduce((sum, ratio) => sum + (ratio || 0), 0);
      const missing = manual.filter((ratio) => ratio === null).length;
      if (missing === 0) {
        if (manualSum <= 0) return { ratios: panes.map(() => fair), scaled: false };
        return { ratios: manual.map((ratio) => ratio / manualSum), scaled: false };
      }
      // 有手动宽度的列保持原宽，新加的列只吃剩下的空间（而不是硬抢一半）。
      const remaining = 1 - manualSum;
      const minEach = 0.08; // 每列至少留 8%，避免手动列把新列挤成 0。
      if (remaining >= missing * minEach) {
        return {
          ratios: manual.map((ratio) => (ratio === null ? remaining / missing : ratio)),
          scaled: false,
        };
      }
      // 手动列加起来太满，才按比例把它们压一压，给新列留最小宽度。
      const targetManual = Math.max(minEach, 1 - missing * minEach);
      const shrink = manualSum > 0 ? targetManual / manualSum : 1;
      return {
        ratios: manual.map((ratio) => (ratio === null ? minEach : ratio * shrink)),
        scaled: manualSum > 0,
      };
    }

    /** 把右侧各列宽度落定：
     *  ① 内部各分栏按目标比例分配（手动过的列按记录，其余平分）；
     *  ② 结构变化时把整条右栏宽度重设成「主区 + 右栏」按列数均分，让主区与每个右列等宽。
     *  equalizeBar=false 表示只调列内比例、不动整条右栏宽度（双击恢复默认时用）。 */
    function applyMirrorWidths(layout, sidebarRight, opts = {}) {
      if (!sidebarRight) return;
      let screen;
      try { screen = sidebarRight.screen ? sidebarRight.screen() : null; } catch { screen = null; }
      const mainId = screen && screen.sessionId;
      const lay = screen && screen.surface && screen.surface.layout;
      const nodes = lay && lay.nodes;
      if (!nodes || !mainId) return;
      const panes = dockPanesInOrder(lay);
      if (panes.length === 0) return;
      const sessions = panes.map((id) => paneMirrorSession(lay, id));

      // 关掉的列要清掉它存的比例：以「布局里还剩哪些 mirror 页签」为准，
      // 不用 active tab 判断，免得页签切一下就误删其它列的记忆。
      const present = mirrorSessionsInLayout(lay);
      const saved = savedMirrorRatios(mainId);
      let pruned = null;
      for (const key of Object.keys(saved)) {
        if (!present.has(key)) {
          pruned = pruned || { ...saved };
          delete pruned[key];
        }
      }
      if (pruned) writeMirrorRatios(mainId, pruned);

      const effective = pruned || saved;
      const { ratios } = targetMirrorRatios(panes, sessions, effective);
      const ratioOf = new Map();
      panes.forEach((id, index) => ratioOf.set(id, ratios[index]));
      const subtreeRatio = (id) => {
        const node = nodes[id];
        if (node && node.children && node.children.length) {
          return node.children.reduce((sum, child) => sum + subtreeRatio(child), 0);
        }
        return ratioOf.get(id) || 0;
      };
      const changes = [];
      for (const id in nodes) {
        const node = nodes[id];
        if (!node || !node.children || node.children.length < 2 || !node.sizes) continue;
        const values = node.children.map(subtreeRatio);
        const sum = values.reduce((a, b) => a + b, 0);
        if (sum <= 0) continue;
        const sizes = values.map((value) => value / sum);
        const same = sizes.length === node.sizes.length
          && sizes.every((value, index) => Math.abs(value - node.sizes[index]) < 1e-3);
        if (!same) changes.push([id, sizes]);
      }
      let actions = null;
      try { actions = sidebarRight.actionsFor ? sidebarRight.actionsFor(mainId) : null; } catch { actions = null; }
      if (changes.length && actions && typeof actions.resizeSplit === 'function') {
        markMirrorApplying();
        for (const [splitId, sizes] of changes) {
          try { actions.resizeSplit(mainId, splitId, sizes); } catch { /* 单个分栏失败不影响其它 */ }
        }
      }
      if (opts.equalizeBar === false) return;

      try {
        const centerEl = document.querySelector('[class*="centerCol"]');
        const rbEl = document.querySelector('[class*="rightbarCol"]');
        const centerW = centerEl ? centerEl.getBoundingClientRect().width : 0;
        const rbW = rbEl ? rbEl.getBoundingClientRect().width : 0;
        const available = centerW + rbW;
        const panels = layout && layout.panels;
        if (available > 360 && panels && typeof panels.setRightbar === 'function') {
          const totalCols = panes.length + 1;
          const target = Math.round((available / totalCols) * panes.length);
          // 只有真的需要改右栏总宽才动，否则聊天流式渲染每 120ms 触发一次会把「记录手动宽度」的静默窗无限续期。
          if (Math.abs(rbW - target) > 2) {
            markMirrorApplying();
            panels.setRightbar(target);
          }
        }
      } catch { /* 量不到就保持宿主默认宽度 */ }
    }

    /** 常驻看守列宽：
     *  · 用户拖过分隔条 → 窗格宽度稳定后把「每列占右栏的比例」记下来；
     *  · 双击分隔条 → 清掉这一片的记录，恢复均分（IDE 惯例，不占页签空间）；
     *  · 左栏收起/展开 → 可用宽度变了，重算等分。
     *  返回清理函数。 */
    function installMirrorWidthGuard(layout, sidebarRight) {
      let timer = null;
      let observed = new Set();
      const ro = typeof ResizeObserver === 'function'
        ? new ResizeObserver(() => schedule(220))
        : null;
      const schedule = (delay) => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(run, delay);
      };
      const paneElements = () => {
        const list = [];
        try {
          for (const el of document.querySelectorAll('[data-dockkit-pane]')) list.push(el);
        } catch { /* 忽略 */ }
        return list;
      };
      const observe = () => {
        if (!ro) return;
        const next = new Set(paneElements());
        let same = next.size === observed.size;
        if (same) for (const el of next) if (!observed.has(el)) { same = false; break; }
        if (same) return;
        for (const el of observed) if (!next.has(el)) ro.unobserve(el);
        for (const el of next) if (!observed.has(el)) ro.observe(el);
        observed = next;
      };
      const run = () => {
        timer = null;
        observe();
        // 我们自己在摆宽度期间先别记，等窗口过去再补一次测量（否则会被永久跳过）。
        if (Date.now() < mirrorApplyingUntil) { schedule(mirrorApplyingUntil - Date.now() + 120); return; }
        let screen;
        try { screen = sidebarRight.screen ? sidebarRight.screen() : null; } catch { return; }
        const mainId = screen && screen.sessionId;
        const lay = screen && screen.surface && screen.surface.layout;
        if (!lay || !mainId) return;
        const panes = dockPanesInOrder(lay);
        // 只统计「镜像会话列」，其余列（宿主自带页签等）不参与比例，免得把宽度算花。
        const entries = [];
        for (const paneId of panes) {
          const sessionId = paneMirrorSession(lay, paneId);
          if (!sessionId) continue;
          let el = null;
          try { el = document.querySelector(`[data-dockkit-pane="${String(paneId).replace(/"/g, '\\"')}"]`); } catch { el = null; }
          const width = el ? el.getBoundingClientRect().width : 0;
          if (width > 0) entries.push({ sessionId, width });
        }
        if (entries.length < 2) return;
        const total = entries.reduce((sum, entry) => sum + entry.width, 0);
        if (total < 60) return;
        const saved = savedMirrorRatios(mainId);
        const measured = {};
        let changed = false;
        for (const entry of entries) {
          const ratio = entry.width / total;
          measured[entry.sessionId] = Math.round(ratio * 1000) / 1000;
          const before = saved[entry.sessionId];
          if (typeof before !== 'number' || Math.abs(before - ratio) > 0.02) changed = true;
        }
        // 只有「首次见过」或「真的被拖动了」才落盘，避免聊天流式渲染频繁写 localStorage。
        if (changed) writeMirrorRatios(mainId, { ...saved, ...measured });
      };
      const onDblClick = (event) => {
        const target = event && event.target;
        const divider = target && typeof target.closest === 'function'
          ? target.closest('[data-dockkit-divider]') : null;
        if (!divider) return;
        const key = divider.getAttribute('data-dockkit-divider') || '';
        const splitId = key.split(':')[0];
        if (!splitId) return;
        event.preventDefault();
        let screen;
        try { screen = sidebarRight.screen ? sidebarRight.screen() : null; } catch { return; }
        const mainId = screen && screen.sessionId;
        const lay = screen && screen.surface && screen.surface.layout;
        if (!mainId || !lay) return;
        const node = lay.nodes && lay.nodes[splitId];
        const covered = new Set();
        const collect = (id) => {
          const child = lay.nodes[id];
          if (!child) return;
          if (child.children && child.children.length) { child.children.forEach(collect); return; }
          const sessionId = paneMirrorSession(lay, id);
          if (sessionId) covered.add(sessionId);
        };
        if (node && node.children) node.children.forEach(collect);
        const saved = savedMirrorRatios(mainId);
        for (const sessionId of covered) delete saved[sessionId];
        writeMirrorRatios(mainId, saved);
        applyMirrorWidths(layout, sidebarRight, { equalizeBar: false });
      };
      document.addEventListener('dblclick', onDblClick, true);
      schedule(300);
      // 兜底轮询：分栏增删/宿主重渲染时 ResizeObserver 不一定报，隔 1.5s 量一次最稳。
      const poll = setInterval(run, 1500);
      return () => {
        document.removeEventListener('dblclick', onDblClick, true);
        if (timer) clearTimeout(timer);
        clearInterval(poll);
        if (ro) { try { ro.disconnect(); } catch { /* 忽略 */ } }
      };
    }

    /** 左栏收放：宿主完全不持久化（layout 包零 localStorage），刷新必展开。
     *  这里记「用户意图」并在启动时复原一次；同时左栏宽度一变就重算右列等分。 */
    function installSidebarMemory(layout, sidebarRight) {
      const bootAt = Date.now();
      let restored = false;
      const releaseBoot = () => {
        if (sidebarBootRelease) { try { sidebarBootRelease(); } catch { /* 忽略 */ } sidebarBootRelease = null; }
      };
      const currentSidebarWidth = () => {
        try {
          const col = document.querySelector('[class*="sidebarCol"]');
          return col ? col.getBoundingClientRect().width : 0;
        } catch { return 0; }
      };
      const doCollapseSidebar = () => {
        if (layout && typeof layout.toggleSidebar === 'function') {
          try { layout.toggleSidebar(); return true; } catch { /* 落到按钮兜底 */ }
        }
        const btn = document.querySelector('[data-slot="sidebar"] button[class*="toggle"]');
        if (btn) { try { btn.click(); return true; } catch { /* 忽略 */ } }
        return false;
      };
      const restore = () => {
        if (restored) return;
        // 关键修复①：必须等 profile 权威值同步完再判，否则首屏 hostRawState 为空 →
        // readBoolPref 回落 false → 误判「不收起」并永久放弃（原 bug 的真因）。
        if (!stateSynced) return;
        // 「刷新后保留收起状态」开关（默认开）：关掉就完全按宿主默认，不恢复。
        let keep = true;
        try { keep = readBoolPref(PREF_KEYS.sidebarKeepCollapsed, true) === true; } catch { keep = true; }
        const want = keep && readBoolPref(SIDEBAR_COLLAPSED_KEY, false) === true;
        if (!want) { restored = true; releaseBoot(); return; }
        const width = currentSidebarWidth();
        const bootHidden = (() => { try { return document.documentElement.classList.contains(`${NS}-sidebar-booting`); } catch (e) { return false; } })();
        if (width <= 0 && !bootHidden) return; // 左栏还没挂载：保持 restored=false，靠轮询/定时器再试
        restored = true;        // 先标记，避免 toggle 触发重排后又跑一次把栏重新展开
        // bootHidden 时宽度被首帧隐身 CSS 强制成 0，不能据此判断「已收起」，按已知意图收起左栏。
        if (width > 60 || bootHidden) doCollapseSidebar();
        // 复原完成再放掉「首帧隐身」，用户看不到展开的中间态。
        requestAnimationFrame(() => requestAnimationFrame(releaseBoot));
      };
      // 尽早尝试（sync 可能很快）；stateSynced 未就绪时 restore 直接返回，靠 emitPref 触发真正生效。
      const restoreTimers = [0, 40, 120, 400, 900, 1600, 2600].map((t) => setTimeout(restore, t));
      // 权威值同步完成时 emitPref 会广播 → 立刻再判一次（真正生效点）。
      const onPrefForRestore = (k) => { if (!k || k === SIDEBAR_COLLAPSED_KEY || k === PREF_KEYS.sidebarKeepCollapsed) restore(); };
      prefListeners.add(onPrefForRestore);
      // 兜底：即使同步一直没来（服务缺失等），5s 后也放行，绝不让首帧隐身永久卡住。
      const restoreSafety = setTimeout(() => { if (!restored) { restored = true; releaseBoot(); } }, 5000);
      let lastWidth = -1;
      let saveTimer = null;
      let lastApply = 0;
      const measure = () => {
        let col = null;
        try { col = document.querySelector('[class*="sidebarCol"]'); } catch { /* 忽略 */ }
        if (!col) return;
        if (!restored) restore(); // 若首屏因未同步/未挂载没复原成，靠 400ms 轮询补一次
        const width = Math.round(col.getBoundingClientRect().width);
        if (width === lastWidth) return;
        lastWidth = width;
        // 收/展左栏后可用宽度变了：重算一次等分（节流，避免拖左栏边框时每帧重排）。
        if (Date.now() - lastApply > 90) {
          lastApply = Date.now();
          try { applyMirrorWidths(layout, sidebarRight, { equalizeBar: true }); } catch { /* 忽略 */ }
        }
        if (saveTimer) clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
          saveTimer = null;
          // 关键修复②：复原决策没做完前不落盘，否则会把「默认展开」写成 false，覆盖用户「收起」的意图。
          if (!restored) return;
          if (Date.now() - bootAt < 2000) return;
          // 「刷新保留收起状态」关掉时不再记忆，保持宿主默认行为。
          let keep = true;
          try { keep = readBoolPref(PREF_KEYS.sidebarKeepCollapsed, true) === true; } catch { keep = true; }
          if (!keep) return;
          writePref(SIDEBAR_COLLAPSED_KEY, width < 60);
          // 同步可视提示：即刻持久化「是否收起」，供下次刷新首帧 beginSidebarBootGuard 判隐身，避免展开闪烁。
          try { localStorage.setItem(SIDEBAR_COLLAPSED_HINT_KEY, width < 60 ? 'true' : 'false'); } catch { /* 忽略 */ }
        }, 280);
      };
      const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
      const watch = () => {
        try {
          const col = document.querySelector('[class*="sidebarCol"]');
          if (ro && col) ro.observe(col);
        } catch { /* 忽略 */ }
      };
      watch();
      const lateTimer = setTimeout(watch, 900);
      // React 可能把 sidebarCol 节点整个换掉（收/展时重渲染），ResizeObserver 会跟着失效，
      // 所以再挂一个低频轮询兜底：宽度一变就重算等分。
      const pollTimer = setInterval(measure, 400);
      const onResize = () => { lastWidth = -1; measure(); };
      try { window.addEventListener('resize', onResize); } catch { /* 忽略 */ }
      return () => {
        for (const id of restoreTimers) clearTimeout(id);
        clearTimeout(restoreSafety);
        try { prefListeners.delete(onPrefForRestore); } catch { /* 忽略 */ }
        clearTimeout(lateTimer);
        clearInterval(pollTimer);
        try { window.removeEventListener('resize', onResize); } catch { /* 忽略 */ }
        if (saveTimer) clearTimeout(saveTimer);
        if (ro) { try { ro.disconnect(); } catch { /* 忽略 */ } }
        releaseBoot();
      };
    }

    /** 找到某个 tab 现在在哪个停靠窗格。 */
    function paneOfTab(layout, tabId) {
      const nodes = layout && layout.nodes;
      if (!nodes) return null;
      for (const id in nodes) {
        const node = nodes[id];
        if (node && node.kind === 'pane' && node.host === 'dock' && node.tabs && node.tabs.indexOf(tabId) >= 0) return id;
      }
      return null;
    }

    /** 把刚开进目标列的 tab 挪到目标列的某一侧（宿主原生 dropTab(zone='left'|'right')
     *  会生成 direction:"before"/"after" 的分栏），也就是「插在那个会话前面/后面」。
     *  宿主布局提交是异步的，所以短轮询等 tab 出现，最多 600ms。 */
    function splitTabAside(sidebarRight, address, targetPaneId, side) {
      const zone = side === 'left' ? 'left' : 'right';
      const deadline = Date.now() + 600;
      const attempt = () => {
        let screen;
        try { screen = sidebarRight.screen ? sidebarRight.screen() : null; } catch { return; }
        const mainId = screen && screen.sessionId;
        const lay = screen && screen.surface && screen.surface.layout;
        if (!mainId || !lay) { retry(); return; }
        const tabs = lay.tabs || {};
        let tabId = null;
        for (const id in tabs) {
          const tab = tabs[id];
          if (tab && tab.kind === MIRROR_KIND && tab.contentId === address) { tabId = id; break; }
        }
        if (!tabId) { retry(); return; }
        // 已经在别的列打开了：不去抢，保持原位置。
        if (paneOfTab(lay, tabId) !== targetPaneId) return;
        if (visibleDockPaneIds().length >= 2) return;
        let actions = null;
        try { actions = sidebarRight.actionsFor ? sidebarRight.actionsFor(mainId) : null; } catch { actions = null; }
        if (!actions || typeof actions.dropTab !== 'function') return;
        // bound actions 保留 (sessionId, ...) 首参：dropTab(d, sessionId, tabId, paneId, zone)
        try { actions.dropTab(mainId, tabId, targetPaneId, zone); } catch { /* 忽略 */ }
      };
      const retry = () => { if (Date.now() < deadline) setTimeout(attempt, 60); };
      attempt();
    }

    function openMirrorSession(layout, sidebarRight, sessionId, targetPaneId, side) {
      if (!sessionId) return;
      // 主会话不能被拖走：否则它自己从列表消失、右侧又显示同一个会话。
      if (sessionId === currentMainSessionId(sidebarRight)) return;
      // 「瞬时打开」：先关掉宿主列宽过渡，最终布局一帧到位。
      beginMirrorInstantGuard();
      let lay = null;
      try {
        const screen = sidebarRight.screen ? sidebarRight.screen() : null;
        lay = screen && screen.surface && screen.surface.layout;
      } catch { lay = null; }
      // 只认视口里看得见的列：右栏收起时宿主留下的离屏 pane 不能当目标。
      const panes = visibleDockPaneIds();
      const docked = panes.length;
      const address = mirrorAddress(sessionId);
      if (targetPaneId && panes.indexOf(targetPaneId) >= 0) {
        if (docked < 2) {
          // 放得下：先开进目标列的页签，再挪到它的左/右侧 → 新列就插在那个会话前面/后面。
          sidebarRight.openResource(address, { kind: MIRROR_KIND, paneId: targetPaneId, replaceTab: false });
          splitTabAside(sidebarRight, address, targetPaneId, side === 'left' ? 'left' : 'right');
        } else {
          // 已经两列到底：并进「拖到的那一列」的页签（一次显示一个）。
          sidebarRight.openResource(address, { kind: MIRROR_KIND, paneId: targetPaneId, replaceTab: false });
        }
      } else if (docked === 0) {
        // 右栏还是空的：直接开第一列。
        sidebarRight.openResource(address, { kind: MIRROR_KIND, preferNewPane: true, replaceTab: false });
      } else {
        // 丢在空白处但已有列：先开成最后一列的页签，再靠 dropTab 分出一列到它右边。
        const anchor = panes[panes.length - 1];
        sidebarRight.openResource(address, { kind: MIRROR_KIND, paneId: anchor, replaceTab: false });
        splitTabAside(sidebarRight, address, anchor, 'right');
      }
      // 布局提交是异步的，分两次触发等宽重排：快的一次先摆好，慢的一次兜住动画结束。
      const rerun = () => {
        try { applyMirrorWidths(layout, sidebarRight, { equalizeBar: true }); } catch { /* 忽略 */ }
      };
      setTimeout(rerun, 60);
      setTimeout(rerun, 260);
      if (typeof mirrorRowSyncTick === 'function') mirrorRowSyncTick();
    }

    /** 被拖走的会话：以「所有已保存布局里的 mirror tab」为准算隐藏集（全局，不看当前主会话）。
     *  sidebarRight.openTabs 是跨会话的 tab 元数据清单，含尚未挂载的已保存布局；
     *  所以刷新 / 切到别的主会话 / 右栏整体收起时，隐藏态都按布局本身成立。 */
    function computeMirroredSessionIds(sidebarRight) {
      const ids = new Set();
      if (!sidebarRight) return ids;
      const main = currentMainSessionId(sidebarRight);
      let tabs = [];
      try {
        const inv = sidebarRight.openTabs;
        tabs = inv && typeof inv.getSnapshot === 'function' ? inv.getSnapshot() : [];
      } catch { return ids; }
      for (const tab of tabs || []) {
        if (!tab || tab.kind !== MIRROR_KIND) continue;
        const parsed = parseMirrorAddress(tab.contentId);
        // 当前主会话自己的行不隐藏（否则用户会看不到自己正待着的会话）；
        // 它若是别的主会话的并排页签，左栏照样按「被并排」隐藏。
        if (parsed && parsed.sessionId && parsed.sessionId !== main) ids.add(parsed.sessionId);
      }
      return ids;
    }

    function applyMirroredRowHiding(ids) {
      const cls = `${NS}-mirror-hidden`;
      let rows;
      try { rows = document.querySelectorAll('[data-row-key^="session:"]'); } catch { return; }
      for (const row of rows) {
        const key = row.getAttribute('data-row-key') || '';
        const id = key.slice('session:'.length);
        if (id && ids.has(id)) row.classList.add(cls);
        else row.classList.remove(cls);
      }
    }

    /** 常驻同步：DOM 变动 / 会话切换 / 布局提交都会重算左栏隐藏集。返回清理函数。 */
    function installMirrorRowSync(layout, sidebarRight) {
      let scheduled = false;
      let timer = null;
      let lastPaneCount = -1;
      const run = () => {
        scheduled = false;
        timer = null;
        try { applyMirroredRowHiding(computeMirroredSessionIds(sidebarRight)); } catch { /* 忽略 */ }
        // 开/关列导致右列数量变化时，重新均分所有右列宽度。
        try {
          const surface = sidebarRight.mountedSurface && sidebarRight.mountedSurface();
          const nodes = surface && surface.layout && surface.layout.nodes;
          let pc = 0;
          if (nodes) for (const id in nodes) { const n = nodes[id]; if (n && n.kind === 'pane' && n.host === 'dock') pc += 1; }
          if (pc !== lastPaneCount) {
            lastPaneCount = pc;
            if (pc >= 1) applyMirrorWidths(layout, sidebarRight, { equalizeBar: true });
          }
        } catch { /* 忽略 */ }
      };
      const schedule = () => {
        if (scheduled) return;
        scheduled = true;
        // 120ms 去抖：聊天流式渲染会频繁改 DOM，没必要每帧重算，合并成一批即可。
        timer = setTimeout(run, 120);
      };
      mirrorRowSyncTick = schedule;
      let observer = null;
      try {
        observer = new MutationObserver(schedule);
        observer.observe(document.body, {
          childList: true, subtree: true,
          attributes: true,
          attributeFilter: ['data-row-key', 'hidden', 'data-sidebar-right-panel', 'data-dockkit-tab'],
        });
      } catch { /* 没有 MutationObserver 就靠订阅与手动触发 */ }
      let offMounted = null;
      try {
        const mounted = sidebarRight && sidebarRight.mounted;
        if (mounted && typeof mounted.subscribe === 'function') {
          const off = mounted.subscribe(schedule);
          if (typeof off === 'function') offMounted = off;
        }
      } catch { /* 忽略 */ }
      // 隐藏集的主数据源是全局 tab 清单（不是当前挂载会话）：别的主会话里加/删并排页签、
      // 刷新恢复已保存布局、归档清空布局，都会让这份清单变化，必须跟着重算。
      let offTabs = null;
      try {
        const inv = sidebarRight && sidebarRight.openTabs;
        if (inv && typeof inv.subscribe === 'function') {
          const off = inv.subscribe(schedule);
          if (typeof off === 'function') offTabs = off;
        }
      } catch { /* 忽略 */ }
      run();
      return () => {
        mirrorRowSyncTick = null;
        try { if (timer) clearTimeout(timer); } catch { /* 忽略 */ }
        try { observer && observer.disconnect(); } catch { /* 忽略 */ }
        try { offMounted && offMounted(); } catch { /* 忽略 */ }
        try { offTabs && offTabs(); } catch { /* 忽略 */ }
        try { applyMirroredRowHiding(new Set()); } catch { /* 忽略 */ }
      };
    }

    /** 归档前的并排会话二次确认（2026-11-17 收窄：只认宿主会话行的行内归档按钮）。
     *  右键菜单项与命令面板项各自持有被操作会话的真实 sessionId，不在这里接管——
     *  否则只能用 lastRowSid 猜目标，会把归档错位到上一个点过的会话。只在「该行会话
     *  确实挂着并排会话」时接管行内按钮；普通会话原样交给宿主（它自己的 running-work
     *  确认、归档 toast 全部保留）。确认后先关掉该主会话 layout 里的 mirror tab
     *  （其它会话自动回左栏），再触发宿主原本的归档链路。 */
    function installArchiveConfirm(ctx, sidebarRight, sessions) {
      if (typeof document === 'undefined' || !sidebarRight) return;
      const locale = readService(ctx, 'locale');
      const labelOf = (key) => {
        try {
          if (locale && typeof locale.bind === 'function') {
            const lt = locale.bind('workspace');
            const s = typeof lt === 'function' ? lt(key) : '';
            if (s && s !== key) return String(s);
          }
        } catch { /* 宿主 locale 不可用，退回插件自有文案 */ }
        return t('mirror.archive.action');
      };
      const mirrorTabsOf = (sessionId) => {
        try {
          const list = sidebarRight.tabsIn(sessionId);
          return (Array.isArray(list) ? list : []).filter((tab) => tab && tab.kind === MIRROR_KIND);
        } catch { return []; }
      };
      const sidOfRow = (row) => {
        if (!row) return null;
        const key = String(row.getAttribute('data-row-key') || '');
        return key.indexOf('session:') === 0 ? key.slice('session:'.length) : null;
      };
      const rowFor = (sessionId) => {
        const rows = document.querySelectorAll('[data-row-key^="session:"]');
        for (const row of rows) {
          if (row.getAttribute('data-row-key') === `session:${sessionId}`) return row;
        }
        return null;
      };

      let bypass = false;
      let layer = null;
      let layerCleanup = null;

      const closeDialog = () => {
        if (layerCleanup) { try { layerCleanup(); } catch { /* 忽略 */ } layerCleanup = null; }
        if (layer && layer.parentNode) layer.parentNode.removeChild(layer);
        layer = null;
      };

      const openDialog = (sessionId, count, onConfirm) => {
        closeDialog();
        const snap = sessions && sessions.list && sessions.list.getSnapshot ? sessions.list.getSnapshot() : null;
        const title = (snap && snap.byId && snap.byId[sessionId] && snap.byId[sessionId].displayTitle) || sessionId;
        layer = document.createElement('div');
        layer.className = `${NS}-archive-layer`;
        const card = document.createElement('div');
        card.className = `${NS}-archive-card`;
        card.setAttribute('role', 'alertdialog');
        card.setAttribute('aria-modal', 'true');
        card.setAttribute('aria-label', t('mirror.archive.title'));
        const heading = document.createElement('div');
        heading.className = `${NS}-archive-title`;
        heading.textContent = t('mirror.archive.title');
        const desc = document.createElement('p');
        desc.className = `${NS}-archive-desc`;
        desc.textContent = t('mirror.archive.desc')
          .replace('{title}', String(title))
          .replace('{n}', String(count));
        const actions = document.createElement('div');
        actions.className = `${NS}-archive-actions`;
        const cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.className = `${NS}-archive-btn`;
        cancel.textContent = t('mirror.archive.cancel');
        const confirm = document.createElement('button');
        confirm.type = 'button';
        confirm.className = `${NS}-archive-btn ${NS}-archive-btn-primary`;
        confirm.textContent = t('mirror.archive.confirm');
        actions.appendChild(cancel);
        actions.appendChild(confirm);
        card.appendChild(heading);
        card.appendChild(desc);
        card.appendChild(actions);
        layer.appendChild(card);
        document.body.appendChild(layer);

        const onKey = (ev) => {
          if (ev.key === 'Escape') {
            ev.preventDefault();
            ev.stopPropagation();
            closeDialog();
          }
        };
        const onLayerClick = (ev) => {
          if (ev.target === layer) closeDialog();
        };
        cancel.addEventListener('click', closeDialog);
        confirm.addEventListener('click', () => {
          closeDialog();
          onConfirm();
        });
        layer.addEventListener('click', onLayerClick);
        document.addEventListener('keydown', onKey, true);
        layerCleanup = () => document.removeEventListener('keydown', onKey, true);
        try { confirm.focus(); } catch { /* 忽略 */ }
      };

      const archiveViaHost = (sessionId, label) => {
        // 回到宿主原本的链路：优先点真正存在的那颗行内按钮，宿主自己的 running-work
        // 确认与 toast 都保留；按钮找不到（行未渲染）才直接调 low-level API 兜底。
        bypass = true;
        try {
          const row = rowFor(sessionId);
          const buttons = row ? row.querySelectorAll('button[aria-label]') : [];
          let btn = null;
          for (const b of buttons) {
            const acc = String(b.getAttribute('aria-label') || '');
            if (acc === label) { btn = b; break; }
          }
          if (btn && !btn.disabled) { btn.click(); return; }
          const workspaces = readService(ctx, 'workspaces');
          if (workspaces && typeof workspaces.archiveSession === 'function') {
            workspaces.archiveSession(sessionId).catch((reason) => {
              console.warn(LOG, 'archive rejected:', reason && reason.message ? reason.message : reason);
            });
          }
        } finally {
          bypass = false;
        }
      };

      const onClick = (ev) => {
        if (bypass) return;
        const target = ev && ev.target;
        if (!target || typeof target.closest !== 'function') return;
        // 方案A（2026-11-17）：只接管宿主会话行的行内归档按钮。右键菜单项(role=menuitem)
        // 与命令面板项(role=option)各自持有被操作会话的真实 sessionId，一律不拦——被
        // stopImmediatePropagation 掐断后只能用 lastRowSid 猜，会把归档错位到别的会话。
        if (target.closest('[role="menuitem"], [role="option"], [role="listbox"]')) return;
        const row = target.closest('[data-row-key^="session:"]');
        if (!row) return;
        const hit = target.closest('button');
        if (!hit || !row.contains(hit)) return;
        if (hit.disabled || hit.getAttribute('aria-disabled') === 'true') return;
        const label = labelOf('menu.archiveSession');
        if (!label) return;
        const text = String(hit.getAttribute('aria-label') || hit.textContent || '').trim();
        if (!text.includes(label)) return;
        const sid = sidOfRow(row);
        if (!sid) return;
        const mirrors = mirrorTabsOf(sid);
        if (!mirrors.length) return; // 不是并排主会话：完全交给宿主原生流程
        ev.preventDefault();
        ev.stopPropagation();
        if (typeof ev.stopImmediatePropagation === 'function') ev.stopImmediatePropagation();
        openDialog(sid, mirrors.length, () => {
          for (const tab of mirrors) {
            try { sidebarRight.closeIn(sid, tab.id); } catch { /* 忽略 */ } // mirrorTabsOf 来自 sidebarRight.tabsIn()，返回的是 TabRecord（id 字段为 .id，非 .tabId）
          }
          archiveViaHost(sid, label);
        });
      };
      document.addEventListener('click', onClick, true);

      // 兜底：命令面板/快捷键等拦不到的入口归档成功后，把它在各布局里的并排页签一起关掉，
      // 避免已归档会话还占着右侧一列。
      let offArchive = null;
      let archivedPrev = null;
      const workspaces = readService(ctx, 'workspaces');
      try {
        const store = workspaces && workspaces.list;
        if (store && typeof store.subscribe === 'function' && typeof store.getSnapshot === 'function') {
          archivedPrev = new Set((store.getSnapshot() || {}).archivedSessionIds || []);
          const off = store.subscribe(() => {
            const snap = store.getSnapshot() || {};
            const next = new Set(snap.archivedSessionIds || []);
            for (const id of next) {
              if (archivedPrev && archivedPrev.has(id)) continue;
              let tabs = [];
              try { tabs = sidebarRight.openTabs.getSnapshot() || []; } catch { tabs = []; }
              for (const tab of tabs) {
                if (!tab || tab.kind !== MIRROR_KIND) continue;
                const parsed = parseMirrorAddress(tab.contentId);
                if (!parsed || parsed.sessionId !== id) continue;
                try { sidebarRight.closeIn(tab.sessionId, tab.tabId); } catch { /* 忽略 */ }
              }
            }
            archivedPrev = next;
          });
          if (typeof off === 'function') offArchive = off;
        }
      } catch { /* 宿主 list 形态不符时只失去兜底 */ }

      return () => {
        document.removeEventListener('click', onClick, true);
        try { offArchive && offArchive(); } catch { /* 忽略 */ }
        closeDialog();
      };
    }

    /** 拖放：拖动左栏会话行时，按指针落在目标列的「左半/右半」在那一侧画一条竖线；
     *  松手就按这条线插列（左半=插在这个会话前面，右半=插在后面）。
     *  已经两列到底时不再分列，直接并进指针所在列的页签。 */
    function installMirrorDrag(layout, sidebarRight) {
      if (typeof document === 'undefined') return () => {};
      // 变灰层只铺在「会话区域」里、并且挖掉虚线框那块：用 4 条遮罩条围住预览框。
      const backdrop = document.createElement('div');
      backdrop.className = `${NS}-drop-backdrop`;
      backdrop.setAttribute('aria-hidden', 'true');
      const dims = ['top', 'bottom', 'left', 'right'].map((k) => {
        const d = document.createElement('div');
        d.className = `${NS}-drop-dim`;
        d.setAttribute('data-side', k);
        backdrop.appendChild(d);
        return d;
      });
      document.body.appendChild(backdrop);

      const edge = document.createElement('div');
      edge.className = `${NS}-drop-edge`;
      edge.setAttribute('aria-hidden', 'true');
      document.body.appendChild(edge);

      let dragId = null;   // 正在拖的会话 id
      let dragMain = false; // 正在拖的是否「主会话」（主会话不能拖到右侧，只显示禁用态）
      let spec = null;     // 当前预览 { paneId, side, rect }

      const panesNow = () => visibleDockPaneEls();
      // 左栏右缘：指针还没越过它（还在左栏里）时一律不管，交给宿主自己的会话排序拖拽。
      const sidebarEdge = () => {
        try {
          const col = document.querySelector('[class*="sidebarCol"]');
          const r = col ? col.getBoundingClientRect().right : 0;
          if (r > 0) return r;
        } catch { /* 忽略 */ }
        let right = 0;
        try {
          for (const row of document.querySelectorAll('[data-row-key^="session:"]')) {
            const r = row.getBoundingClientRect().right;
            if (r > right) right = r;
          }
        } catch { /* 忽略 */ }
        return right;
      };
      // 预览块：落在某列左半 → 只在该列左半画虚线框；右半 → 右半；
      // 还没有任何列 → 在主区右侧预告「一整列」的位置。
      const showEdge = (s, disabled) => {
        const rect = s.rect;
        let left;
        let width;
        if (s.full) {
          // 首次拖（还没有任何列）：按「当前会话实际宽度的一半」预告新列占右半边。
          width = Math.max(160, Math.round(rect.width / 2));
          left = Math.round(rect.left + rect.width / 2);
        } else if (s.side === 'left') {
          width = Math.round(rect.width / 2);
          left = Math.round(rect.left);
        } else {
          width = Math.round(rect.width / 2);
          left = Math.round(rect.left + rect.width / 2);
        }
        edge.style.top = Math.max(0, Math.round(rect.top)) + 'px';
        edge.style.height = Math.max(0, Math.round(rect.height)) + 'px';
        edge.style.left = left + 'px';
        edge.style.width = Math.max(0, width) + 'px';
        const isDisabled = disabled === true;
        edge.classList.toggle(`${NS}-drop-edge-disabled`, isDisabled);
        try { document.body.classList.toggle(`${NS}-dragging-disabled`, isDisabled); } catch { /* 忽略 */ }
        edge.style.display = 'block';
        // 会话区域：优先正文容器，退右列/主区；只在这块里蒙灰。
        let area = null;
        try {
          area = document.querySelector('[data-conversation-content]')
            || document.querySelector('[class*="rightbarCol"]')
            || document.querySelector('[class*="centerCol"]');
        } catch { area = null; }
        const a = area ? area.getBoundingClientRect() : { left: 0, top: 0, width: (window.innerWidth || 1200), height: (window.innerHeight || 800) };
        const ax = Math.max(0, Math.round(a.left));
        const ay = Math.max(0, Math.round(a.top));
        const aw = Math.max(0, Math.round(a.width));
        const ah = Math.max(0, Math.round(a.height));
        backdrop.style.left = ax + 'px';
        backdrop.style.top = ay + 'px';
        backdrop.style.width = aw + 'px';
        backdrop.style.height = ah + 'px';
        // 预览框相对会话区域的位置与大小（钳进区域）
        const bx = Math.max(0, left - ax);
        const by = Math.max(0, Math.max(0, Math.round(rect.top)) - ay);
        const bw = Math.max(0, Math.min(width, aw - bx));
        const bh = Math.max(0, Math.min(Math.max(0, Math.round(rect.height)), ah - by));
        const [dTop, dBottom, dLeft, dRight] = dims;
        const setBox = (el, l, t, w, h) => {
          el.style.left = Math.max(0, l) + 'px';
          el.style.top = Math.max(0, t) + 'px';
          el.style.width = Math.max(0, w) + 'px';
          el.style.height = Math.max(0, h) + 'px';
        };
        setBox(dTop, 0, 0, aw, by);
        setBox(dBottom, 0, by + bh, aw, ah - (by + bh));
        setBox(dLeft, 0, by, bx, bh);
        setBox(dRight, bx + bw, by, aw - (bx + bw), bh);
        backdrop.style.display = 'block';
      };
      const hideEdge = () => { edge.style.display = 'none'; backdrop.style.display = 'none'; edge.classList.remove(`${NS}-drop-edge-disabled`); try { document.body.classList.remove(`${NS}-dragging-disabled`); } catch { /* 忽略 */ } spec = null; };

      // 指针决定「插到哪一列的哪一侧」：
      //  · 在某一列上 → 按该列中线分左/右半（左半=插它前面，右半=插它后面）；
      //  · 在主区（第一个列左边）或列间缝 → 就近插到相邻列的对应侧；
      //  · 还没有任何列 → 预告在最右侧开一整列。
      const resolve = (x, y) => {
        let el = null;
        try { el = typeof document.elementFromPoint === 'function' ? document.elementFromPoint(x, y) : null; } catch { el = null; }
        const pane = el && typeof el.closest === 'function' ? el.closest('[data-dockkit-pane]') : null;
        if (pane && !pane.closest('[hidden]')) {
          const r = pane.getBoundingClientRect();
          const side = x < r.left + r.width / 2 ? 'left' : 'right';
          return { paneId: pane.getAttribute('data-dockkit-pane') || null, side, rect: r };
        }
        const panes = panesNow();
        if (panes.length >= 1) {
          const rects = panes.map((p) => ({ id: p.getAttribute('data-dockkit-pane') || null, r: p.getBoundingClientRect() }));
          const first = rects[0];
          if (x <= first.r.left) return { paneId: first.id, side: 'left', rect: first.r };
          const last = rects[rects.length - 1];
          if (x >= last.r.right) return { paneId: last.id, side: 'right', rect: last.r };
          for (const item of rects) { if (x < item.r.left) return { paneId: item.id, side: 'left', rect: item.r }; }
          return { paneId: last.id, side: 'right', rect: last.r };
        }
        let anchor = null;
        try {
          const rb = document.querySelector('[class*="rightbarCol"]');
          const rbRect = rb ? rb.getBoundingClientRect() : null;
          anchor = (rbRect && rbRect.width > 4) ? rb : document.querySelector('[data-conversation-content]');
        } catch { anchor = null; }
        const r = anchor ? anchor.getBoundingClientRect() : { top: 56, height: (window.innerHeight || 600) - 56, left: 0, right: (window.innerWidth || 1200) * 0.6, width: (window.innerWidth || 1200) * 0.4 };
        return { paneId: null, side: 'right', rect: r, full: true };
      };

      const rowIdOf = (e) => {
        const target = e && e.target;
        const row = target && typeof target.closest === 'function' ? target.closest('[data-row-key^="session:"]') : null;
        if (!row) return null;
        const key = row.getAttribute('data-row-key') || '';
        const id = key.slice('session:'.length);
        return id || null;
      };

      const onDragStart = (e) => {
        let enabled = true;
        try { enabled = readBoolPref(PREF_KEYS.mirrorEnabled, true); } catch { /* 默认开 */ }
        if (!enabled) return;
        const id = rowIdOf(e);
        if (!id) return;
        // 主会话不能拖走：进入「禁用」拖放态（拖到右侧只显示禁用效果，松手无效）。
        if (id === currentMainSessionId(sidebarRight)) { dragMain = true; dragId = null; return; }
        dragMain = false;
        dragId = id;
      };
      const onDragOver = (e) => {
        // 拖主会话：越过左栏后显示禁用效果，且不接管（不 preventDefault → 光标显示禁止）。
        if (dragMain) {
          if (e.clientX <= sidebarEdge() + 1) { hideEdge(); return; }
          let nextD = null;
          try { nextD = resolve(e.clientX, e.clientY); } catch { nextD = null; }
          if (!nextD) { hideEdge(); return; }
          spec = nextD;
          showEdge(nextD, true);
          try { e.dataTransfer.dropEffect = 'none'; } catch { /* 忽略 */ }
          return;
        }
        if (!dragId) return;
        // 还在左栏里拖（可能在排序）：不接管，让宿主自己处理。
        if (e.clientX <= sidebarEdge() + 1) { hideEdge(); return; }
        let next = null;
        try { next = resolve(e.clientX, e.clientY); } catch { next = null; }
        if (!next) { hideEdge(); return; }
        spec = next;
        showEdge(next);
        e.preventDefault();
        try { e.dataTransfer.dropEffect = 'move'; } catch { /* 忽略 */ }
      };
      const onDrop = (e) => {
        if (dragMain) { dragMain = false; hideEdge(); return; }
        if (!dragId) return;
        // 没有「越过左栏、进入右侧」的预览：松手位置仍在左栏 = 宿主排序，别抢。
        if (!spec) { dragId = null; hideEdge(); return; }
        const pending = dragId;
        const at = spec;
        dragId = null;
        hideEdge();
        e.preventDefault();
        e.stopPropagation();
        let id = pending;
        try {
          const dt = e.dataTransfer && e.dataTransfer.getData('text/plain');
          if (dt) id = dt.replace(/^session:/, '');
        } catch { /* 忽略 */ }
        if (!id) return;
        try { openMirrorSession(layout, sidebarRight, id, at.paneId, at.side); } catch (err) {
          console.warn(LOG, 'side-by-side drop failed:', err?.message ?? err);
        }
      };
      const onDragEnd = () => { dragId = null; dragMain = false; hideEdge(); };

      document.addEventListener('dragstart', onDragStart, true);
      document.addEventListener('dragover', onDragOver, true);
      document.addEventListener('drop', onDrop, true);
      document.addEventListener('dragend', onDragEnd, true);

      return () => {
        document.removeEventListener('dragstart', onDragStart, true);
        document.removeEventListener('dragover', onDragOver, true);
        document.removeEventListener('drop', onDrop, true);
        document.removeEventListener('dragend', onDragEnd, true);
        try { edge.remove(); } catch { /* 忽略 */ }
        try { backdrop.remove(); } catch { /* 忽略 */ }
      };
    }

    /** 四步注册，逐字对齐 dsh-client-ui-subagent 的 registerSidebarChat：
     *  ① resource provider ② tab 类型 ③ tab body（声明 children 才拿得到
     *  SessionProvider / renderSlot）④ 内嵌会话 body。 */
    function registerSessionMirror(scope, rootCtx) {
      const sessions = readService(scope, 'sessions') || readService(rootCtx, 'sessions');
      const slots = readService(scope, 'slots') || readService(rootCtx, 'slots');
      const resources = readService(scope, 'resources');
      const tabs = readService(scope, 'sidebarRightTabs');
      const sidebarRight = readService(scope, 'sidebarRight');
      const layout = readService(scope, 'layout') || readService(rootCtx, 'layout');
      if (!sessions || !slots || !resources || !tabs || !sidebarRight) {
        console.warn(LOG, 'side-by-side sessions unavailable: host services missing');
        return;
      }

      // 每一步单独隔离：某一步在旧宿主版本上失败，只丢这一步，不影响其它注册。
      const safeEffect = (label, fn) => {
        try {
          scope.effect(fn, label);
        } catch (e) {
          console.warn(LOG, `${label} failed:`, e?.message ?? e);
        }
      };

      const opener = (sessionId) => openMirrorSession(layout, sidebarRight, sessionId);
      safeEffect('dsh-cockpit: side-by-side opener', () => {
        mirrorOpener = opener;
        sidebarRightSvc = sidebarRight;
        return () => { if (mirrorOpener === opener) mirrorOpener = null; };
      });
      safeEffect('dsh-cockpit: side-by-side drag', () => installMirrorDrag(layout, sidebarRight));
      // 静止态挂在 row.trailing（和时间并排），悬停态 rowResting 被隐藏、切换成 rowActions，
      // 所以再挂一份到 row.action，保证鼠标移上去时图标不会闪没。
      const mirrorBadgeView = (props) => h(SidebarMirrorBadge, { sessionId: props && props.sessionId, sidebarRight });
      safeEffect('dsh-cockpit: side-by-side row badge', () => slots.inject('sidebar.session.row.trailing', () => slots.register(
        { name: 'sidebar.session.row.trailing', id: `${NS}-mirror-badge`, order: 55 },
        mirrorBadgeView,
      )));
      safeEffect('dsh-cockpit: side-by-side row badge (hover)', () => slots.inject('sidebar.workspaces.session.row.action', () => slots.register(
        { name: 'sidebar.workspaces.session.row.action', id: `${NS}-mirror-badge-hover`, order: 50 },
        mirrorBadgeView,
      )));
      // 并排组聚合运行态：主会话行自身空闲、组内有成员在跑时，行首（leading 槽）显示转圈。
      const groupRunningView = (props) => h(SidebarGroupRunning, {
        sessionId: props && props.sessionId,
        sidebarRight,
        uiSession: readService(scope, 'uiSession') || readService(rootCtx, 'uiSession'),
      });
      safeEffect('dsh-cockpit: side-by-side group running indicator', () => slots.inject('sidebar.session.row.leading', () => slots.register(
        { name: 'sidebar.session.row.leading', id: `${NS}-mirror-group-running`, order: 40 },
        groupRunningView,
      )));
      safeEffect('dsh-cockpit: side-by-side archive confirm', () => installArchiveConfirm(rootCtx, sidebarRight, sessions));
      safeEffect('dsh-cockpit: side-by-side row sync', () => installMirrorRowSync(layout, sidebarRight));
      safeEffect('dsh-cockpit: side-by-side widths', () => installMirrorWidthGuard(layout, sidebarRight));
      safeEffect('dsh-cockpit: side-by-side sidebar memory', () => installSidebarMemory(layout, sidebarRight));
      safeEffect('dsh-cockpit: side-by-side resources',
        () => resources.register(mirrorResourceProvider(sessions)));
      safeEffect('dsh-cockpit: side-by-side tab type', () => tabs.register({
        id: MIRROR_ID,
        kind: MIRROR_KIND,
        patterns: [`${MIRROR_ADDRESS}**`],
        priority: 'extension',
        keepMounted: true,
        canOpen: (address) => parseMirrorAddress(address) !== null,
        title: (address) => {
          const id = parseMirrorAddress(address)?.sessionId;
          if (!id) return t('mirror.tab');
          try {
            return sessions.list.getSnapshot().byId[id]?.displayTitle ?? id;
          } catch { return id; }
        },
      }));
      safeEffect('dsh-cockpit: side-by-side tab body',
        () => slots.inject('sidebar.right.pane.tab', () => slots.register({
          name: 'sidebar.right.pane.tab',
          key: MIRROR_ID,
          children: { [MIRROR_SLOT]: { kind: 'single', scope: 'session' } },
        }, MirrorTab)));
      safeEffect('dsh-cockpit: side-by-side conversation',
        () => slots.inject(MIRROR_SLOT, () => slots.register(
          { name: MIRROR_SLOT }, MirrorConversationPanel)));
    }
