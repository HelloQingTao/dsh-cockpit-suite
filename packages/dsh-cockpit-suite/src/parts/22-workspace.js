    // ---------- 1. 工作区切换（conversation.header.leading） ----------

    // 宿主 workspaceDisplayTitle：默认工作区在 UI 上显示本地化名，不显示 default-workspace
    function workspaceTitle(w) {
      const raw = (w.title && w.title.trim()) || basename(w.path) || '';
      return raw === 'default-workspace' ? t('workspace.default') : raw || t('workspace.default');
    }
    // 统一读取宿主会话状态 Map<id,{running,pendingInteraction,completionUnread}>。
    // 宿主经 slots.provideRoot 把 sessionStatus 暴露成 root hook，slot 组件 props 里就是 useSessionStatus。
    // 用 noop 兜底，保证 hook 调用次数在「拿不到/拿得到」两种情况下都稳定（不在测试环境崩）。
    const noopStatusReader = () => null;
    function useSessionStatusMap(readHook) {
      const read = readHook || noopStatusReader;
      return read((s) => s);
    }
    function WorkspaceMenu({ ctx, face, sources, sessionId, useSessionStatus }) {
      const navEnabled = usePref(PREF_KEYS.navEnabled, true);
      // 悬浮自动展开已随「标题栏导航」常开（独立开关已移除）
      // 订阅色号表/总开关：设色后即时重渲染，重跑 buildSessionRows 拿到新的行内色。
      usePref(PREF_KEYS.tintMap, {});
      usePref(PREF_KEYS.sessionTint, true);
      usePref(PREF_KEYS.navTint, true);
      const hoverOpen = navEnabled;
      const pop = usePopover('left', hoverOpen);
      // 空白态的会话名下拉（宿主不画标题时，标题栏里的会话名就是可操作区域）
      const sessPop = usePopover('left', hoverOpen);
      const data = useStoreData();
      const wsSnap = useSourceSnapshot(sources && sources.workspaces);
      const sessSnap = useSourceSnapshot(sources && sources.sessions);
      const statusMap = useSessionStatusMap(useSessionStatus);
      // 当前视图的会话 id（由会话作用域的 SessionMenu 发布）：leading 槽是 root scope，拿不到 sessionId，
      // 用全局 mainView 猜会和它右边那条宿主会话标题对不上。
      const [viewSessionId, setViewSessionId] = useState(viewSessionStore.value);
      useEffect(() => viewSessionStore.subscribe(() => setViewSessionId(viewSessionStore.value)), []);

      // 跨包（方案 C）：色板（rail 提供）与搜索浮层（search 提供）各自在自己的包里注册到 window，
      // 这里只当「挂载容器」——谁注册就渲染谁，都没注册就渲染 null（单独装本包也不崩）。
      // 用订阅 + 0ms 兜底，兼容「provider 在本包之后 apply」的加载顺序。
      const [provComp, setProvComp] = useState(() => ({
        tint: (typeof window !== 'undefined' && window.__dshCockpitTintPickerComp) || null,
        search: (typeof window !== 'undefined' && window.__dshCockpitSearchOverlayComp) || null,
      }));
      useEffect(() => {
        if (typeof window === 'undefined') return undefined;
        const sync = () => setProvComp({
          tint: window.__dshCockpitTintPickerComp || null,
          search: window.__dshCockpitSearchOverlayComp || null,
        });
        sync();
        const t0 = setTimeout(sync, 0);
        window.addEventListener('dsh-cockpit:providers', sync);
        return () => { clearTimeout(t0); window.removeEventListener('dsh-cockpit:providers', sync); };
      }, []);

      // 关掉标题栏导航也要保留全局色板（左侧栏菜单项仍会打开它）。
      // 搜索浮层不受 nav 开关管（独立开关），早退分支也得挂宿主。
      if (!navEnabled)
        return h('span', null, [
          provComp.tint ? h(provComp.tint, { key: 'tint' }) : null,
          provComp.search ? h(provComp.search, { key: 'search', ctx, face, wsSnap, sessSnap, data }) : null,
        ]);

      const official = wsSnap && wsSnap.phase === 'ready';
      const onToggle = () => {
        if (!official) store.load(face); // 官方 store 不可用才走 host 半
        pop.toggle(); // 悬浮自动展开/点击固定，读 ref 最新状态
      };
      const currentSessionId = viewSessionId ?? mainViewSessionId(sessSnap);
      // 空白态（宿主 headerBlank）不画会话标题，这里补一个会话名，让标题栏始终是「工作区 / 会话」。
      // 命名规则与「切换会话」菜单一致：空白会话=新会话，否则用标题（无标题=未命名）；
      // 完全没有会话（hero/待新建）时也显示「新会话」——与宿主侧栏的「新会话」入口一致。
      const sessionTitle = (() => {
        const row = currentSessionId && sessSnap && sessSnap.byId ? sessSnap.byId[currentSessionId] : null;
        if (!row) return t('session.new');
        if (row.blank) return t('session.new');
        const title = (row.displayTitle || row.title || '').trim();
        return title || t('session.untitled');
      })();
      const currentWsId = official
        ? owningWorkspaceId(wsSnap.items, currentSessionId) ??
          recentWorkspaceIdOf(wsSnap.items, sessSnap && sessSnap.byId)
        : findWorkspaceIdOfSession(data, currentSessionId ?? sessionId);
      // 空白态的会话下拉数据：与 ⌄ 的会话下拉同一套语义（buildSessionRows）
      const sessMenu = buildSessionRows({
        ctx,
        wsSnap,
        sessSnap,
        data,
        wsId: currentWsId,
        currentId: currentSessionId,
        official,
        statuses: statusMap,
      });

      let rows;
      let loading;
      if (official) {
        // 官方 workspaces.list：items 顺序 = 侧栏工作区顺序（用户要求②）；单行+官方文件夹图标对齐侧栏观感
        rows = (wsSnap.items ?? []).map((w) => ({
          key: w.workspaceId,
          icon: w.workspaceId === currentWsId ? IconFolderOpen : IconFolder,
          main: workspaceTitle(w),
          sub: '',
          current: w.workspaceId === currentWsId,
          onSelect: () => openWorkspace(ctx, w.workspaceId),
        }));
        loading = false;
      } else {
        rows = (data?.workspaces ?? []).map((w) => ({
          key: w.id,
          icon: w.id === currentWsId ? IconFolderOpen : IconFolder,
          main: w.title || basename(w.path) || w.id,
          sub: '',
          current: w.id === currentWsId,
          onSelect: () => openWorkspace(ctx, w.id),
        }));
        loading = !data && store.loading;
      }

      // 菜单底部操作项：「添加工作区」→ 原生目录选择器建新工作区并开新会话
      const actions = [
        { key: '__ws_add', icon: IconPlus, main: t('workspace.add'), sub: '', onSelect: () => void addWorkspace(ctx) },
      ];

      // 标题栏上显示的工作区名 = 菜单里当前项的文案（侧栏同一来源）
      const currentRow = rows.find((r) => r.current);
      const wsName = currentRow ? String(currentRow.main || '') : '';

      return h(
        'span',
        { className: `${NS}-titlebar ${NS}-titlebar-main${wsName ? '' : ` ${NS}-no-ws`}` },
        // 工作区：📁 图标 + 名称是一个整体、一个按钮（hover 变手型，弹层锚点就是它）
        wsName
          ? h(
              'button',
              {
                ref: pop.anchorRef,
                className: `${NS}-titlebar-ws`,
                'aria-label': `${wsName} · ${t('menu.workspace.title')}`,
                'aria-haspopup': 'menu',
                'aria-expanded': pop.open,
                onClick: onToggle,
              },
              h(IconFolderOpen, { className: `${NS}-titlebar-ws-icon` }),
              h('span', { className: `${NS}-titlebar-ws-text` }, wsName),
            )
          : h(
              'button',
              {
                ref: pop.anchorRef,
                className: `${NS}-titlebar-icon`,
                'aria-label': t('menu.workspace.title'),
                'aria-haspopup': 'menu',
                'aria-expanded': pop.open,
                onClick: onToggle,
              },
              h(IconFolder),
            ),
        // 宿主有会话标题时：只补一个分隔符（标题由宿主画）
        h('span', { className: `${NS}-titlebar-sep-host`, 'aria-hidden': 'true' }, '/'),
        // 空白态（宿主不画标题）：补「/ 会话名」，会话名可点 → 打开会话下拉
        h(
          'span',
          { className: `${NS}-titlebar-sess-wrap` },
          h('span', { className: `${NS}-titlebar-sep`, 'aria-hidden': 'true' }, '/'),
          h(
            'button',
            {
              ref: sessPop.anchorRef,
              className: `${NS}-titlebar-sess ${NS}-titlebar-sess-btn`,
              'aria-label': `${sessionTitle} · ${t('menu.session.title')}`,
              'aria-haspopup': 'menu',
              'aria-expanded': sessPop.open,
              onClick: () => {
                if (!official) store.load(face);
                sessPop.toggle();
              },
            },
            h('span', { className: `${NS}-titlebar-sess-text` }, sessionTitle),
            // 会话名右侧的下拉图标（与宿主会话标题旁的 ⌄ 同义）：菜单打开时旋转 180°
            h(IconChevronDown, { size: 14, className: `${NS}-titlebar-sess-caret` }),
          ),
        ),
        h(Menu, {
          pop: sessPop,
          title: t('menu.session.title'),
          rows: sessMenu.rows,
          actions: [
            {
              key: '__sess_new',
              icon: IconPlus,
              main: t('session.new'),
              sub: '',
              onSelect: () => void startSessionIn(ctx, null),
            },
          ],
          emptyText: t('menu.empty'),
          loading: sessMenu.loading,
          variant: 'session',
        }),
        h(Menu, {
          pop,
          title: t('menu.workspace.title'),
          rows,
          actions,
          emptyText: t('menu.empty'),
          loading: !data && store.loading,
        }),
        // 色板 / 工作区搜索浮层：由各自提供者包注册到 window，本包只挂载（方案 C）。
        provComp.tint ? h(provComp.tint) : null,
        provComp.search ? h(provComp.search, { ctx, face, wsSnap, sessSnap, data }) : null,
      );
    }
    function SessionMenu({ ctx, face, sessionId, sources, useSessionStatus, inputActions }) {
      const navEnabled = usePref(PREF_KEYS.navEnabled, true);
      // 悬浮自动展开已随「标题栏导航」常开（独立开关已移除）
      // 同 WorkspaceMenu：设色后即时重渲染本会话作用域的会话下拉。
      usePref(PREF_KEYS.tintMap, {});
      usePref(PREF_KEYS.sessionTint, true);
      usePref(PREF_KEYS.navTint, true);
      const hoverOpen = navEnabled;
      // 会话菜单：左缘对齐会话标题开头（标题不够长时自动退回右缘对齐 ⌄）
      const pop = usePopover('right', hoverOpen);
      const data = useStoreData();
      const wsSnap = useSourceSnapshot(sources && sources.workspaces);
      const sessSnap = useSourceSnapshot(sources && sources.sessions);
      const statusMap = useSessionStatusMap(useSessionStatus);
      const official = wsSnap && wsSnap.phase === 'ready';
      // effect 只跑一次，闭包里的值会过期 → 用 ref 读最新值
      const officialRef = useRef(official);
      officialRef.current = official;
      // 把当前视图的会话 id 发布给 root 作用域的 WorkspaceMenu（leading 槽拿不到 sessionId）。
      // 只发布主视图的会话：leading 槽全局只有一个，多视图并存时不能让别的视图覆盖它。
      const isMainView = ((sessSnap && sessSnap.byId && sessSnap.byId[sessionId]?.retainedBy?.mainView) ?? 0) > 0;
      useEffect(() => {
        if (!isMainView) return undefined;
        viewSessionStore.set(sessionId ?? null);
        return () => {
          if (viewSessionStore.value === sessionId) viewSessionStore.set(null);
        };
      }, [sessionId, isMainView]);

      // 右键引用/划选引用要往本会话输入框插内容：session-scope slot 的 props 里
      // 自动带 inputActions（SessionStandardProps），stash 进全局 map 备用。
      useEffect(() => stashInputActions(sessionId, inputActions), [sessionId, inputActions]);

      // 宿主画的会话标题（nav.crumbs 里的当前会话 crumb）是纯文本、不可点：
      // 给它挂标记类（hover 反馈与 ⌄ 一致）+ 补 button 语义与 tabindex（键盘可达），
      // 再用捕获阶段的事件委托把点击/回车转成同一个下拉。
      // 注意：本 effect 必须排在早退之前，否则 hooks 顺序会随开关变化。
      useEffect(() => {
        if (!navEnabled) return undefined;
        const CRUMB = '[class*="crumbCurrent"]';
        const tagged = new Set();
        const ownHeader = () => pop.anchorRef.current?.closest('header[data-window-drag]') || null;
        // 只给「本实例所在 header」里的当前会话 crumb 打标记（多个会话视图并存时互不串）
        const tag = () => {
          const header = ownHeader();
          if (!header) return null;
          for (const el of header.querySelectorAll(CRUMB)) {
            if (!el.classList.contains(`${NS}-crumb`)) el.classList.add(`${NS}-crumb`);
            if (!el.hasAttribute('role')) el.setAttribute('role', 'button');
            if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
            if (!el.hasAttribute('aria-haspopup')) el.setAttribute('aria-haspopup', 'menu');
            tagged.add(el);
          }
          return header;
        };
        const header = tag();
        // crumb 也要登记成弹层的额外锚点：否则 pointerdown 先判成外部点击（关），
        // 随后的 click 再打开 → 闪一下，而且永远关不掉。
        const syncExtra = () => {
          const h = ownHeader();
          pop.extraAnchors.current = h ? [...h.querySelectorAll(CRUMB)] : [];
        };
        syncExtra();
        // React 重渲染会覆盖 className，所以要盯着 class 变化补标记（顺带同步锚点）
        const mo = new MutationObserver(() => {
          tag();
          syncExtra();
        });
        if (header) mo.observe(header, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
        const handleCrumb = (e) => {
          const el = e.target;
          if (!el || typeof el.closest !== 'function') return;
          const crumb = el.closest(CRUMB);
          if (!crumb) return;
          const h = crumb.closest('header[data-window-drag]');
          const anchor = pop.anchorRef.current;
          // 只处理本实例所在 header 里的 crumb（多视图并存时不会弹出别个视图的菜单）
          if (!h || !anchor || !h.contains(anchor)) return;
          e.preventDefault();
          e.stopPropagation();
          if (!officialRef.current) store.load(face);
          pop.toggle(); // 读 ref 最新状态（pointerdown 可能刚把菜单关过）
        };
        const onCrumbClick = (e) => {
          if (e.type !== 'click') return;
          handleCrumb(e);
        };
        const onCrumbKey = (e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          handleCrumb(e);
        };
        document.addEventListener('click', onCrumbClick, true);
        document.addEventListener('keydown', onCrumbKey, true);
        return () => {
          mo.disconnect();
          document.removeEventListener('click', onCrumbClick, true);
          document.removeEventListener('keydown', onCrumbKey, true);
          pop.extraAnchors.current = [];
          // 只清理自己打过的标记，别把别的实例的样式也抹掉
          for (const el of tagged) {
            el.classList.remove(`${NS}-crumb`);
            el.removeAttribute('role');
            el.removeAttribute('tabindex');
            el.removeAttribute('aria-haspopup');
          }
          tagged.clear();
        };
      }, [navEnabled]);

      const onToggle = () => {
        if (!official) store.load(face); // 官方 store 不可用才走 host 半
        pop.toggle(); // 悬浮自动展开/点击固定，读 ref 最新状态
      };

      // 会话列表：与空白态标题栏共用 buildSessionRows（同一套侧栏语义）
      const { rows, loading, wsId: newWsId } = buildSessionRows({
        ctx,
        wsSnap,
        sessSnap,
        data,
        wsId: null,
        currentId: sessionId,
        official,
        statuses: statusMap,
      });

      // 菜单底部操作项：「新会话」在当前工作区新建会话（无工作区则退化为空操作，交官方 startSession 空 target 处理）
      const actions = [
        { key: '__sess_new', icon: IconPlus, main: t('session.new'), sub: '', onSelect: () => void startSessionIn(ctx, newWsId) },
      ];

      // 当前会话是否在运行：官方 store 优先（row.running），否则回落 host 半（row.live）。
      // 「运行中」用与下拉里「进行中」同一个 IconSpinner 动效，显示在会话标题右侧。
      const liveRow = sessionId && sessSnap && sessSnap.byId ? sessSnap.byId[sessionId] : null;
      const fallbackRow =
        !liveRow && sessionId && data && Array.isArray(data.sessions)
          ? data.sessions.find((s) => s && s.id === sessionId)
          : null;
      const running = liveRow ? liveRow.running === true : !!(fallbackRow && fallbackRow.live === true);

      // 关闭「标题栏导航」后仍保留运行中动效（它与导航开关无关）；两者都没有才整体不渲染。
      if (!navEnabled && !running) return null;

      return h(
        'span',
        { className: `${NS}-titlebar` },
        // 会话名右侧的展开图标 ⌄：恒在最左、紧贴宿主标题（继承原「进行中」位置的 -10px 贴紧间距）
        navEnabled
          ? h(
              'button',
              {
                ref: pop.anchorRef,
                className: `${NS}-iconbtn ${NS}-caret`,
                'aria-label': t('menu.session.title'),
                'aria-haspopup': 'menu',
                'aria-expanded': pop.open,
                onClick: onToggle,
              },
              h(IconChevronDown, { size: 16 }),
            )
          : null,
        // 运行中动效：与下拉里「进行中」同一动画。导航开启时排在 ⌄ 右侧、自然紧挨；
        // 导航关闭时无 ⌄ 可依靠，单独占原位置（贴标题，用 -solo 的 -10px 间距）。
        running
          ? h(
              'span',
              {
                className: `${NS}-titlebar-running${navEnabled ? '' : ` ${NS}-titlebar-running-solo`}`,
                role: 'img',
                'aria-label': t('state.live'),
              },
              h(IconSpinner, { size: 14, className: `${NS}-titlebar-spin` }),
            )
          : null,
        navEnabled
          ? h(Menu, {
              pop,
              title: t('menu.session.title'),
              rows,
              actions,
              emptyText: t('menu.empty'),
              loading: !data && store.loading,
              // 会话名可能很长：给一个最小宽度，窄屏也不至于把标题挤没
              variant: 'session',
            })
          : null,
      );
    }
