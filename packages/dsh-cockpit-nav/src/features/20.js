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
