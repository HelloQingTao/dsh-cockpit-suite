// 本文件由 temp/gen-nav-40.mjs 从 suite/40.js stmt 3-24 物理复制生成。
// SessionTabBar（标签页分组）：新建/加入/重命名/配色/解散/关闭 + 镜像标签。
// 独立装 nav 时提供标签页分组功能；装 suite 时 suite/40.js 仍保留原实现，互不干扰。

    // ======================================================================
    // 会话标签页导航（浏览器式标签条 + Edge 式页签分组）
    // 挂载：纯 DOM 注入到会话列 root（wSkVaW_root）顶部、排在宿主 conversation.header 之前，
    //       不占 slot（与 installCollapsedRail 同构，disposer 交插件 fiber）。
    // 状态：PREF_KEYS.tabBarState（单键 JSON：{items:[tab|group...],activeId}）。
    // ======================================================================
    const TAB_GROUP_COLORS = ['#5b8def', '#e0725b', '#d9a441', '#4fae7a', '#9b6de0', '#d95b9b', '#7d8794'];
    function tabUid() {
      try {
        if (typeof crypto !== 'undefined' && crypto.randomUUID) return 'g' + crypto.randomUUID().slice(0, 8);
      } catch (e) { /* fall through */ }
      return 'g' + Math.random().toString(36).slice(2, 10);
    }
    function readTabState() {
      const raw = readPref(PREF_KEYS.tabBarState, null);
      if (!raw || typeof raw !== 'object' || !Array.isArray(raw.items)) return { items: [], activeId: null };
      const items = [];
      const seen = new Set();
      for (const it of raw.items) {
        if (!it || typeof it !== 'object') continue;
        if (it.type === 'tab') {
          const id = typeof it.id === 'string' ? it.id : '';
          if (!id || seen.has(id)) continue;
          seen.add(id);
          items.push({ type: 'tab', id });
        } else if (it.type === 'group') {
          const gid = typeof it.id === 'string' && it.id ? it.id : tabUid();
          const tabs = Array.isArray(it.tabs) ? it.tabs.filter((s) => typeof s === 'string' && s && !seen.has(s)) : [];
          tabs.forEach((s) => seen.add(s));
          items.push({
            type: 'group',
            id: gid,
            name: typeof it.name === 'string' ? it.name : '',
            color: TAB_GROUP_COLORS.includes(it.color) ? it.color : TAB_GROUP_COLORS[0],
            collapsed: !!it.collapsed,
            tabs,
          });
        }
      }
      const activeId = typeof raw.activeId === 'string' && seen.has(raw.activeId) ? raw.activeId : null;
      return { items, activeId };
    }
    function tabStateHas(state, sid) {
      if (!sid) return false;
      for (const it of state.items) {
        if (it.type === 'tab' && it.id === sid) return true;
        if (it.type === 'group' && it.tabs.includes(sid)) return true;
      }
      return false;
    }
    function tabStateLocate(state, sid) {
      for (let i = 0; i < state.items.length; i++) {
        const it = state.items[i];
        if (it.type === 'tab' && it.id === sid) return { topIndex: i, groupId: null, tabIndex: -1 };
        if (it.type === 'group') {
          const j = it.tabs.indexOf(sid);
          if (j >= 0) return { topIndex: i, groupId: it.id, tabIndex: j };
        }
      }
      return null;
    }
    function tabStateFlat(state) {
      const out = [];
      for (const it of state.items) {
        if (it.type === 'tab') out.push(it.id);
        else it.tabs.forEach((s) => out.push(s));
      }
      return out;
    }
    function tabStateAddSession(state, sid) {
      if (!sid) return state;
      if (tabStateHas(state, sid)) return state.activeId === sid ? state : { ...state, activeId: sid };
      return { items: state.items.concat([{ type: 'tab', id: sid }]), activeId: sid };
    }
    function tabStateRemoveSession(state, sid) {
      const flat = tabStateFlat(state);
      const pos = flat.indexOf(sid);
      const items = [];
      for (const it of state.items) {
        if (it.type === 'tab') {
          if (it.id !== sid) items.push(it);
        } else {
          const tabs = it.tabs.filter((s) => s !== sid);
          if (tabs.length) items.push({ ...it, tabs });
        }
      }
      let activeId = state.activeId;
      if (activeId === sid) {
        const rest = tabStateFlat({ items });
        activeId = rest.length ? rest[Math.min(pos, rest.length - 1)] : null;
      }
      return { items, activeId };
    }

    // 超限自动淘汰（严格守上限，当前激活标签永不关）。
    // 优先关（rank 小先关）：0 长久未使用（本次未点开过且非运行/非待处理）
    //   → 1 已完成/空闲（本次点开过但非运行）→ 2 运行中（ongoing）
    //   → 3 待处理（warning：审批/计划评审/待回答，最不该藏，最后才关）。
    // 同档按 touchedAt 升序（越久没碰越先关；未点开过的 touchedAt=0 最靠前）。
    function tabStateEnforceMax(state, max, statusOf, touched) {
      const flat = tabStateFlat(state);
      if (flat.length <= max) return state;
      const active = state.activeId;
      const cand = flat
        .filter((sid) => sid !== active)
        .map((sid) => {
          const st = statusOf ? statusOf(sid) : 'idle';
          const touchedAt = touched && touched.has(sid) ? touched.get(sid) : 0;
          const rank = st === 'warning' ? 3 : (st === 'ongoing' ? 2 : (touchedAt ? 1 : 0));
          return { sid, rank, touchedAt };
        });
      cand.sort((a, b) => (a.rank - b.rank) || (a.touchedAt - b.touchedAt));
      const need = flat.length - max;
      let next = state;
      for (let i = 0; i < cand.length && i < need; i++) {
        next = tabStateRemoveSession(next, cand[i].sid);
      }
      return next;
    }
    function tabStateMoveToNewGroup(state, sid) {
      const loc = tabStateLocate(state, sid);
      if (!loc) return state;
      const base = tabStateRemoveSession(state, sid);
      const groups = base.items.filter((it) => it.type === 'group');
      const group = {
        type: 'group',
        id: tabUid(),
        name: t('tabBar.groupDefault') + ' ' + (groups.length + 1),
        color: TAB_GROUP_COLORS[Math.floor(Math.random() * TAB_GROUP_COLORS.length)],
        collapsed: false,
        tabs: [sid],
      };
      const items = base.items.slice();
      items.splice(Math.min(loc.topIndex, items.length), 0, group);
      return { items, activeId: state.activeId };
    }
    function tabStateAddToGroup(state, sid, gid) {
      if (!tabStateLocate(state, sid)) return state;
      const base = tabStateRemoveSession(state, sid);
      const items = base.items.map((it) =>
        it.type === 'group' && it.id === gid && !it.tabs.includes(sid)
          ? { ...it, tabs: it.tabs.concat([sid]), collapsed: false }
          : it,
      );
      return { items, activeId: state.activeId };
    }
    function tabStateRemoveFromGroup(state, sid) {
      const loc = tabStateLocate(state, sid);
      if (!loc || !loc.groupId) return state;
      const base = tabStateRemoveSession(state, sid);
      const items = base.items.slice();
      items.splice(loc.topIndex + 1, 0, { type: 'tab', id: sid });
      return { items, activeId: state.activeId };
    }
    function tabStateUpdateGroup(state, gid, patch) {
      return {
        items: state.items.map((it) => (it.type === 'group' && it.id === gid ? { ...it, ...patch } : it)),
        activeId: state.activeId,
      };
    }
    function tabStateUngroup(state, gid) {
      const idx = state.items.findIndex((it) => it.type === 'group' && it.id === gid);
      if (idx < 0) return state;
      const g = state.items[idx];
      const items = state.items.slice();
      items.splice(idx, 1, ...g.tabs.map((s) => ({ type: 'tab', id: s })));
      return { items, activeId: state.activeId };
    }
    function tabStateCloseGroup(state, gid) {
      const g = state.items.find((it) => it.type === 'group' && it.id === gid);
      if (!g) return state;
      const kill = new Set(g.tabs);
      const items = [];
      for (const it of state.items) {
        if (it.type === 'group' && it.id === gid) continue;
        if (it.type === 'tab') {
          if (!kill.has(it.id)) items.push(it);
        } else {
          const tabs = it.tabs.filter((s) => !kill.has(s));
          if (tabs.length) items.push({ ...it, tabs });
        }
      }
      const remain = tabStateFlat({ items });
      let activeId = state.activeId;
      if (!activeId || kill.has(activeId) || !remain.includes(activeId)) activeId = remain[0] || null;
      return { items, activeId };
    }
    function tabStateKeepOnly(state, sid) {
      const loc = tabStateLocate(state, sid);
      if (!loc) return state;
      if (loc.groupId) {
        const items = state.items
          .filter((it) => it.type === 'group' && it.id === loc.groupId)
          .map((it) => ({ ...it, tabs: [sid] }));
        return { items, activeId: sid };
      }
      return { items: [{ type: 'tab', id: sid }], activeId: sid };
    }
    function tabStateCloseRight(state, sid) {
      const flat = tabStateFlat(state);
      const pos = flat.indexOf(sid);
      if (pos < 0) return state;
      const kill = new Set(flat.slice(pos + 1));
      const items = [];
      for (const it of state.items) {
        if (it.type === 'tab') {
          if (!kill.has(it.id)) items.push(it);
        } else {
          const tabs = it.tabs.filter((s) => !kill.has(s));
          if (tabs.length) items.push({ ...it, tabs });
        }
      }
      const remain = tabStateFlat({ items });
      let activeId = state.activeId;
      if (!activeId || kill.has(activeId) || !remain.includes(activeId)) activeId = sid;
      return { items, activeId };
    }

    // 拖拽落点：把 drag(来源) 投放到 drop(目标) 后的新 state。
    // drag: {kind:'tab', id, groupId} | {kind:'group', id}
    // drop: {kind:'tab'|'group', id, groupId, zone:'center'|'edge', edge:'before'|'after'}
    //  - zone==='center' 落在一个 tab 上：与它成组（目标在组内则加入该组；均在顶层则新建组）
    //  - zone==='edge'   落在一个 tab 边缘：插入排序（进目标的容器/分组）
    //  - 落在 group 上：把 tab 加入该组；若拖的是 group 则按顶层成员重排
    function tabStateDrop(state, drag, drop) {
      if (!drag || !drop) return state;
      const s = {
        items: state.items.map((it) => (it.type === 'group' ? { ...it, tabs: it.tabs.slice() } : { ...it })),
        activeId: state.activeId,
      };
      const removeTab = (sid) => {
        for (let i = 0; i < s.items.length; i++) {
          const it = s.items[i];
          if (it.type === 'tab' && it.id === sid) { s.items.splice(i, 1); return; }
          if (it.type === 'group') {
            const j = it.tabs.indexOf(sid);
            if (j >= 0) { it.tabs.splice(j, 1); if (!it.tabs.length) s.items.splice(i, 1); return; }
          }
        }
      };
      const locate = (sid) => tabStateLocate({ items: s.items, activeId: s.activeId }, sid);

      if (drag.kind === 'group') {
        const gi = s.items.findIndex((it) => it.type === 'group' && it.id === drag.id);
        if (gi < 0) return state;
        const g = s.items.splice(gi, 1)[0];
        let at = s.items.length;
        if (drop.kind === 'group') {
          const ti = s.items.findIndex((it) => it.type === 'group' && it.id === drop.id);
          if (ti >= 0) at = drop.edge === 'after' ? ti + 1 : ti;
        } else if (drop.kind === 'tab') {
          const loc = locate(drop.id);
          if (loc) at = drop.edge === 'after' ? loc.topIndex + 1 : loc.topIndex;
        }
        s.items.splice(at, 0, g);
        return s;
      }

      const sid = drag.id;
      if (drop.kind === 'group') {
        const g = s.items.find((it) => it.type === 'group' && it.id === drop.id);
        if (!g || drag.groupId === drop.id) return state;
        removeTab(sid);
        g.tabs.push(sid);
        g.collapsed = false;
        return s;
      }
      if (!drop.id || drop.id === sid) return state;

      if (drop.zone === 'center') {
        const loc = locate(drop.id);
        if (!loc) return state;
        if (loc.groupId) {
          if (drag.groupId === loc.groupId) return state;
          const g = s.items.find((it) => it.type === 'group' && it.id === loc.groupId);
          if (!g) return state;
          removeTab(sid);
          g.tabs.push(sid);
          g.collapsed = false;
          return s;
        }
        // 目标在顶层：两者合成新组
        removeTab(sid);
        const ti = s.items.findIndex((it) => it.type === 'tab' && it.id === drop.id);
        if (ti < 0) return s;
        const groups = s.items.filter((it) => it.type === 'group').length;
        const group = {
          type: 'group',
          id: tabUid(),
          name: t('tabBar.groupDefault') + ' ' + (groups + 1),
          color: TAB_GROUP_COLORS[Math.floor(Math.random() * TAB_GROUP_COLORS.length)],
          collapsed: false,
          tabs: [drop.id, sid],
        };
        s.items.splice(ti, 1, group);
        return s;
      }

      // 边缘：插入排序
      removeTab(sid);
      if (drop.groupId) {
        const g = s.items.find((it) => it.type === 'group' && it.id === drop.groupId);
        if (!g) { s.items.push({ type: 'tab', id: sid }); return s; }
        const j = g.tabs.indexOf(drop.id);
        const at = j < 0 ? g.tabs.length : (drop.edge === 'after' ? j + 1 : j);
        g.tabs.splice(at, 0, sid);
      } else {
        const ti = s.items.findIndex((it) => it.type === 'tab' && it.id === drop.id);
        const at = ti < 0 ? s.items.length : (drop.edge === 'after' ? ti + 1 : ti);
        s.items.splice(at, 0, { type: 'tab', id: sid });
      }
      return s;
    }

    // 标签右键菜单（portal 到 body，fixed 定位）
    function TabMenu({ menu, state, titleOf, onClose, api }) {
      const ref = useRef(null);
      useEffect(() => {
        const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
        const onKey = (e) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('mousedown', onDown, true);
        document.addEventListener('wheel', onClose, { passive: true });
        document.addEventListener('keydown', onKey, true);
        return () => {
          document.removeEventListener('mousedown', onDown, true);
          document.removeEventListener('wheel', onClose);
          document.removeEventListener('keydown', onKey, true);
        };
      }, [onClose]);

      const loc = menu.kind === 'tab' ? tabStateLocate(state, menu.tabId) : null;
      const group = menu.kind === 'group' ? state.items.find((it) => it.type === 'group' && it.id === menu.groupId) : null;
      const groups = state.items.filter((it) => it.type === 'group');
      const [gname, setGname] = useState(group ? group.name : '');
      const [tname, setTname] = useState(menu.kind === 'tab' ? titleOf(menu.tabId) : '');
      useEffect(() => {
        setGname(group ? group.name : '');
        setTname(menu.kind === 'tab' ? titleOf(menu.tabId) : '');
      }, [menu.kind, menu.tabId, menu.groupId]);

      const btn = (key, label, onClick, danger) =>
        h('button', {
          key,
          type: 'button',
          className: `${NS}-tabmenu-item${danger ? ' is-danger' : ''}`,
          onClick: () => { onClick(); onClose(); },
        }, label);

      let children = [];
      if (menu.kind === 'tab') {
        const sid = menu.tabId;
        const flatCount = tabStateFlat(state).length;
        const lastProtected = flatCount <= 1 && (sid === state.activeId || sid === viewSessionStore.value);
        children.push(h('div', { key: 'rename', className: `${NS}-tabmenu-field` },
          h('div', { className: `${NS}-tabmenu-label` }, t('tabBar.rename')),
          h('input', {
            className: `${NS}-tabmenu-input`,
            value: tname,
            autoFocus: true,
            onChange: (e) => setTname(e.target.value),
            onKeyDown: (e) => { if (e.key === 'Enter') { api.rename(sid, tname.trim()); onClose(); } },
          }),
        ));
        if (!lastProtected) children.push(btn('archive', t('tabBar.archive'), () => api.archive(sid)));
        children.push(h('button', {
          key: 'trash',
          type: 'button',
          className: `${NS}-tabmenu-item is-danger`,
          onClick: () => {
            const deleteOn = readBoolPref(PREF_KEYS.tabMenuDelete, false);
            onClose();
            if (!deleteOn) { openCockpitSettingsTo('plugins', 'tabMenuDelete'); showTabToast(t('tabMenu.deleteNeedEnable')); return; }
            showTabConfirm({ title: t('tabMenu.deleteTitle'), desc: t('tabMenu.deleteDesc'), confirmText: t('tabMenu.confirmDelete'), danger: true, onConfirm: () => { trashTabSession(sid, titleOf(sid)); } });
          },
        }, h(IconTrash, { size: 16 }), h('span', null, t('tabMenu.deleteSession'))));
        const closeActions = [];
        if (!lastProtected) closeActions.push(btn('close', t('tabBar.close'), () => api.closeTab(sid)));
        if (flatCount > 1) {
          closeActions.push(btn('others', t('tabBar.closeOthers'), () => api.closeOthers(sid)));
          closeActions.push(btn('right', t('tabBar.closeRight'), () => api.closeRight(sid)));
        }
        if (closeActions.length) {
          children.push(h('div', { key: 'sep0', className: `${NS}-tabmenu-sep` }));
          children.push(...closeActions);
        }
        children.push(h('div', { key: 'sep1', className: `${NS}-tabmenu-sep` }));
        if (!loc || !loc.groupId) {
          children.push(btn('newgroup', t('tabBar.newGroup'), () => api.moveToNewGroup(sid)));
          if (groups.length) {
            children.push(h('div', { key: 'addlabel', className: `${NS}-tabmenu-label` }, t('tabBar.addToGroup')));
            groups.forEach((g) =>
              h('button', {
                key: 'g-' + g.id,
                type: 'button',
                className: `${NS}-tabmenu-item ${NS}-tabmenu-sub`,
                onClick: () => { api.addToGroup(sid, g.id); onClose(); },
              },
                h('span', { className: `${NS}-tabmenu-dot`, style: { background: g.color } }),
                g.name || t('tabBar.groupDefault'),
              ),
            );
          }
        } else {
          children.push(btn('ungroup', t('tabBar.removeFromGroup'), () => api.removeFromGroup(sid)));
        }
      } else if (menu.kind === 'group' && group) {
        children.push(
          h('div', { key: 'rename', className: `${NS}-tabmenu-field` },
            h('div', { className: `${NS}-tabmenu-label` }, t('tabBar.renameGroup')),
            h('input', {
              className: `${NS}-tabmenu-input`,
              value: gname,
              autoFocus: true,
              onChange: (e) => { const v = e.target.value; setGname(v); api.updateGroup(group.id, { name: v }); },
              onKeyDown: (e) => { if (e.key === 'Enter') onClose(); },
            }),
          ),
        );
        children.push(h('div', { key: 'colorlabel', className: `${NS}-tabmenu-label` }, t('tabBar.groupColor')));
        children.push(h('div', { key: 'colors', className: `${NS}-tabmenu-colors` },
          TAB_GROUP_COLORS.map((c) =>
            h('button', {
              key: c,
              type: 'button',
              className: `${NS}-tabmenu-swatch${group.color === c ? ' is-on' : ''}`,
              style: { background: c },
              'aria-label': c,
              onClick: () => api.updateGroup(group.id, { color: c }),
            }),
          ),
        ));
        children.push(h('div', { key: 'sep1', className: `${NS}-tabmenu-sep` }));
        children.push(btn('toggle', group.collapsed ? t('tabBar.expand') : t('tabBar.collapse'), () => api.updateGroup(group.id, { collapsed: !group.collapsed })));
        children.push(btn('ungroup', t('tabBar.ungroup'), () => api.ungroup(group.id)));
        children.push(btn('closegroup', t('tabBar.closeGroup'), () => api.closeGroup(group.id), true));
      }

      return portal(
        h('div', {
          ref,
          className: `${NS}-tabmenu`,
          role: 'menu',
          style: { left: Math.max(4, menu.x) + 'px', top: Math.max(4, menu.y) + 'px' },
        }, children),
        document.body,
      );
    }

    // 并行会话：右栏 pane 里活动 mirror tab → 顶部合并页签的数据源（install 侧写入，组件订阅）
    function createMirrorBarStore() {
      let snap = [];
      const subs = new Set();
      return {
        getSnapshot: () => snap,
        subscribe(fn) { subs.add(fn); return () => { subs.delete(fn); }; },
        set(next) {
          if (JSON.stringify(snap) === JSON.stringify(next)) { snap = next; return; }
          snap = next;
          subs.forEach((fn) => { try { fn(); } catch (e) { /* ignore */ } });
        },
      };
    }
    function SessionTabBar({ ctx, sources, mirrorStore }) {
      const [state, setState] = useState(readTabState);
      const [menu, setMenu] = useState(null);
      const maxTabs = clampNum(usePref(PREF_KEYS.tabBarMax, 30), 1, 100, 30);
      const minTabW = clampNum(usePref(PREF_KEYS.tabBarMinW, 96), 48, 200, 96);
      // 会话底色（2026-11-19）：页签与下拉栏按会话底色铺色，跟随 navigation tints 开关。
      const tabTintMap = usePref(PREF_KEYS.tintMap, {});
      const tabTintOn = usePref(PREF_KEYS.sessionTint, true) && usePref(PREF_KEYS.navTint, true);
      const tabTintCss = (sid) => (tabTintOn ? tintCss(tabTintMap[sid]) : null);
      const [stripW, setStripW] = useState(0);
      const stripRef = useRef(null);
      const touchedRef = useRef(new Map());
      const sessSnap = useSourceSnapshot(sources && sources.sessions);
      const wsSnap = useSourceSnapshot(sources && sources.workspaces);
      const scrollMem = useRef({});
      const stateRef = useRef(state);
      stateRef.current = state;
      // 最后一个页签若正对应当前显示的会话，则不允许删除：避免整条标签条空掉 / 当前视图无页签可依。
      const isLastDisplayedTab = (st, sid) => tabStateFlat(st).length <= 1 && (sid === st.activeId || sid === viewSessionStore.value);
      const dragRef = useRef(null);
      const [dragOver, setDragOver] = useState(null);
      const [allMenu, setAllMenu] = useState(null);
      const allMenuCloseTimer = useRef(null);
      const [tip, setTip] = useState(null);
      const tipTimer = useRef(null);
      const [mirrorTabs, setMirrorTabs] = useState(() => (mirrorStore ? mirrorStore.getSnapshot() : []));
      useEffect(() => {
        if (!mirrorStore) return undefined;
        const sync = () => setMirrorTabs(mirrorStore.getSnapshot());
        sync();
        return mirrorStore.subscribe(sync);
      }, [mirrorStore]);
      // 「全部标签页」下拉：右缘离视口留 GAP，避免贴边、并保证四角圆角完整显示
      useEffect(() => {
        if (!allMenu) return;
        const el = document.querySelector(`.${NS}-tabmenu`);
        if (!el) return;
        const GAP = 8;
        const w = el.getBoundingClientRect().width;
        const anchor = (allMenu.anchorRight != null) ? allMenu.anchorRight : (allMenu.x + 220);
        const nx = Math.max(GAP, Math.round(Math.min(anchor, window.innerWidth - GAP) - w));
        if (Math.abs(nx - allMenu.x) > 0.5) setAllMenu({ ...allMenu, x: nx });
      }, [allMenu]);
      // 「全部标签页」支持悬浮展开：移入展开、移出延时收起；点击=钉住/关闭
      const cancelAllMenuClose = () => {
        if (allMenuCloseTimer.current) { clearTimeout(allMenuCloseTimer.current); allMenuCloseTimer.current = null; }
      };
      const scheduleAllMenuClose = () => {
        cancelAllMenuClose();
        allMenuCloseTimer.current = setTimeout(() => {
          setAllMenu((m) => ((m && m.byHover) ? null : m));
        }, 220);
      };
      const openAllMenuFrom = (el, byHover) => {
        try {
          const r = el.getBoundingClientRect();
          setAllMenu((m) => (m ? m : { x: Math.round(r.right - 220), anchorRight: Math.round(r.right), y: Math.round(r.bottom + 4), byHover: !!byHover }));
        } catch (e) { /* 忽略 */ }
      };
      // 量取标签条可用宽度：窗口/侧栏/并排列变化时重算可容纳的标签数（决定哪些收进下拉）
      useEffect(() => {
        const el = stripRef.current;
        if (!el || typeof ResizeObserver === 'undefined') return undefined;
        const measure = () => { try { setStripW(el.clientWidth || 0); } catch (e) { /* 忽略 */ } };
        measure();
        let ro = null;
        try { ro = new ResizeObserver(measure); ro.observe(el); } catch (e) { ro = null; }
        return () => { try { if (ro) ro.disconnect(); } catch (e) { /* 忽略 */ } };
      }, []);
      const uiSessionSvc = readService(ctx, 'uiSession');
      const statusMap = useSourceSnapshot((() => { try { return uiSessionSvc && uiSessionSvc.sessionStatus; } catch (_) { return undefined; } })());
      const statusOf = (sid) => {
        const st = statusMap && typeof statusMap.get === 'function' ? statusMap.get(sid) : null;
        if (st) {
          const pk = st.pendingInteraction && st.pendingInteraction.kind;
          if (pk === 'approval' || pk === 'plan-review' || pk === 'question') return 'warning';
          if (st.running) return 'ongoing';
          if (st.completionUnread) return 'done';
          return 'idle';
        }
        const row = sessSnap && sessSnap.byId ? sessSnap.byId[sid] : null;
        return row && row.running ? 'ongoing' : 'idle';
      };
      const statusOfRef = useRef(statusOf);
      statusOfRef.current = statusOf;

      const commit = useCallback((updater) => {
        setState((prev) => {
          const next = typeof updater === 'function' ? updater(prev) : updater;
          writePref(PREF_KEYS.tabBarState, next);
          return next;
        });
      }, []);

      // 视图会话变化（含左侧栏点开会话）→ 自动补标签并激活。
      // 独立装兜底：viewSessionStore 只在会话菜单 slot 挂载时写入；若该 slot 未渲染
      // （首次安装 / 空白 hero 态），值会一直是 null → 零页签 → 整条标签栏隐藏 → 一片空白。
      // 这里在官方 store 就绪后用 mainViewSessionId(sessSnap) 兜底写首个页签，保证
      // 「点开标签导航就有当前会话标签」。next!==prev 防重复写循环。
      useEffect(() => {
        const mark = (sid) => { if (sid) touchedRef.current.set(sid, Date.now()); };
        const currentSid = () => {
          if (viewSessionStore.value) return viewSessionStore.value;
          try { return mainViewSessionId(sessSnap); } catch (_) { return null; }
        };
        const addSid = (sid) => {
          if (!sid) return;
          mark(sid);
          setState((prev) => {
            const next = tabStateAddSession(prev, sid);
            if (next !== prev) writePref(PREF_KEYS.tabBarState, next);
            return next;
          });
        };
        // 挂载即补（subscribe 首次回放即调；这里显式再调一次防「发布早于订阅」丢失）
        addSid(currentSid());
        return viewSessionStore.subscribe(() => addSid(currentSid()));
      }, [sessSnap]);

      // 超限自动淘汰：严格守上限（当前激活标签永不关）。
      // 三级优先：长久未使用（本次未点开过且非运行）→ 已完成/空闲（已点开且非运行）→ 运行/待处理（LRU）。
      useEffect(() => {
        setState((prev) => {
          if (tabStateFlat(prev).length <= maxTabs) return prev;
          const next = tabStateEnforceMax(prev, maxTabs, statusOfRef.current, touchedRef.current);
          if (next !== prev) writePref(PREF_KEYS.tabBarState, next);
          return next;
        });
      }, [state, maxTabs]);

      // 与左侧栏同步：左侧栏里被删除 / 归档的会话，不该继续占着页签，
      // 否则「全部标签页」收纳里会残留已经不在左栏的会话（数量对不上）。
      const sawSessionsRef = useRef(false);
      useEffect(() => {
        const byId = sessSnap && sessSnap.byId;
        if (!byId) return;
        const ids = (sessSnap && sessSnap.ids) || [];
        // 会话快照首帧可能还是空的：先等到真的读到会话，之后才允许清理，
        // 以免启动瞬间把用户持久化的页签全部误删。
        if (ids.length) sawSessionsRef.current = true;
        if (!sawSessionsRef.current) return;
        const archived = new Set((wsSnap && wsSnap.archivedSessionIds) || []);
        setState((prev) => {
          const dead = [];
          for (const sid of tabStateFlat(prev)) {
            if (archived.has(sid)) { dead.push(sid); continue; } // 已归档：直接移出页签
            const row = byId[sid];
            if (row && row.origin !== 'subagent') continue; // 正常存在的会话
            // 快照里还没出现、但正是当前激活/查看的会话：可能是刚新建、宿主尚未回填，先别删
            if (!row && (sid === prev.activeId || sid === viewSessionStore.value)) continue;
            dead.push(sid);
          }
          if (!dead.length) return prev;
          let next = prev;
          for (const sid of dead) next = tabStateRemoveSession(next, sid);
          writePref(PREF_KEYS.tabBarState, next);
          return next;
        });
      }, [sessSnap, wsSnap]);

      const titleOf = (sid) => {
        const row = sessSnap && sessSnap.byId ? sessSnap.byId[sid] : null;
        if (!row || row.blank) return t('tabBar.newSession');
        const title = String(row.displayTitle || row.title || '').trim();
        return title || t('tabBar.untitled');
      };

      const currentWsId = () => {
        if (!wsSnap || !wsSnap.items) return null;
        return owningWorkspaceId(wsSnap.items, viewSessionStore.value) ?? recentWorkspaceIdOf(wsSnap.items, sessSnap && sessSnap.byId);
      };

      const scrollEl = () => document.querySelector('[data-conversation-scroll]');
      const rememberScroll = () => {
        const sid = viewSessionStore.value;
        const el = scrollEl();
        if (sid && el) scrollMem.current[sid] = el.scrollTop;
      };
      const restoreScroll = (sid) => {
        const val = scrollMem.current[sid];
        if (typeof val !== 'number') return;
        const tryRestore = (left) => {
          const el = scrollEl();
          if (el) el.scrollTop = val;
          if (left > 0) setTimeout(() => tryRestore(left - 1), 130);
        };
        requestAnimationFrame(() => tryRestore(2));
      };

      const activate = (sid) => {
        if (!sid) return;
        touchedRef.current.set(sid, Date.now());
        rememberScroll();
        commit((prev) => (prev.activeId === sid ? prev : { ...prev, activeId: sid }));
        openSession(ctx, sid);
        restoreScroll(sid);
      };
      const newTab = () => startSessionIn(ctx, currentWsId() || undefined);
      const closeTab = (sid) => {
        const prev = stateRef.current;
        if (isLastDisplayedTab(prev, sid)) return; // 唯一页签且是当前显示会话：不删
        const next = tabStateRemoveSession(prev, sid);
        writePref(PREF_KEYS.tabBarState, next);
        setState(next);
        if (prev.activeId === sid && next.activeId) openSession(ctx, next.activeId);
      };
      const closeOthers = (sid) => {
        const next = tabStateKeepOnly(stateRef.current, sid);
        writePref(PREF_KEYS.tabBarState, next);
        setState(next);
        openSession(ctx, sid);
      };
      const closeRight = (sid) => {
        const next = tabStateCloseRight(stateRef.current, sid);
        writePref(PREF_KEYS.tabBarState, next);
        setState(next);
        if (next.activeId) openSession(ctx, next.activeId);
      };
      const moveToNewGroup = (sid) => commit((prev) => tabStateMoveToNewGroup(prev, sid));
      const addToGroup = (sid, gid) => commit((prev) => tabStateAddToGroup(prev, sid, gid));
      const removeFromGroup = (sid) => commit((prev) => tabStateRemoveFromGroup(prev, sid));
      const updateGroup = (gid, patch) => commit((prev) => tabStateUpdateGroup(prev, gid, patch));
      const ungroup = (gid) => commit((prev) => tabStateUngroup(prev, gid));
      const closeGroup = (gid) => {
        const prev = stateRef.current;
        const _g = prev.items.find((it) => it.type === 'group' && it.id === gid);
        if (_g && tabStateFlat(prev).length <= 1 && _g.tabs.some((s) => s === prev.activeId || s === viewSessionStore.value)) return; // 关组会删掉唯一的当前显示页签：不删
        const next = tabStateCloseGroup(prev, gid);
        writePref(PREF_KEYS.tabBarState, next);
        setState(next);
        if (next.activeId && prev.activeId !== next.activeId) openSession(ctx, next.activeId);
      };

      // 双击标签：收起/恢复左右两侧栏（再次双击恢复）
      const toggleSidebars = () => {
        const layout = readService(ctx, 'layout');
        let leftOpen = false;
        try { const col = document.querySelector('[class*="sidebarCol"]'); leftOpen = !!(col && col.getBoundingClientRect().width > 0); } catch { /* 忽略 */ }
        let rightOpen = false;
        try { rightOpen = !!document.querySelector('[data-sidebar-right-panel]'); } catch { /* 忽略 */ }
        try {
          if (leftOpen || rightOpen) {
            if (leftOpen && layout && typeof layout.toggleSidebar === 'function') layout.toggleSidebar();
            if (rightOpen && layout && typeof layout.closeRightbar === 'function') layout.closeRightbar();
          } else {
            if (layout && typeof layout.toggleSidebar === 'function') layout.toggleSidebar();
            if (layout && typeof layout.openRightbar === 'function') layout.openRightbar();
          }
        } catch (e) { console.warn(LOG, 'tabbar: toggle sidebars failed:', e); }
      };

      // 重命名会话标题（写回宿主）
      const renameSessionTitle = (sid, title) => {
        if (!title) return;
        const sessions = readService(ctx, 'sessions');
        if (!sessions || typeof sessions.using !== 'function') { console.warn(LOG, 'tabbar: sessions.using unavailable'); return; }
        try {
          sessions.using(sid, { source: 'workspaceOperation' }, (ref) => ref.binding.session.rename(title))
            .then((res) => { if (res && res.ok === false) console.warn(LOG, 'tabbar: rename rejected:', res.error && res.error.message); })
            .catch((err) => console.warn(LOG, 'tabbar: rename failed:', err && err.message ? err.message : err));
        } catch (err) { console.warn(LOG, 'tabbar: rename threw:', err); }
      };

      // 归档会话
      const archiveTab = (sid) => {
        const ws = readService(ctx, 'workspaces');
        if (ws && typeof ws.archiveSession === 'function') {
          try { ws.archiveSession(sid).catch((r) => console.warn(LOG, 'tabbar: archive rejected:', r && r.message ? r.message : r)); }
          catch (e) { console.warn(LOG, 'tabbar: archive threw:', e); }
        }
        closeTab(sid);
      };

      // 拖拽落点判定：左/右 25% 视为边缘（排序），中间 50% 视为成组
      const zoneOf = (e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const rel = (e.clientX - r.left) / (r.width || 1);
        return { zone: (rel < 0.25 || rel > 0.75) ? 'edge' : 'center', edge: rel < 0.5 ? 'before' : 'after' };
      };
      const onTabDragStart = (e, sid, groupId) => {
        dragRef.current = { kind: 'tab', id: sid, groupId: groupId || null };
        try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(sid)); } catch { /* 忽略 */ }
      };
      const onTabDragOver = (e, sid) => {
        if (!dragRef.current) return;
        e.preventDefault();
        e.stopPropagation();
        try { e.dataTransfer.dropEffect = 'move'; } catch { /* 忽略 */ }
        const z = zoneOf(e);
        setDragOver({ key: 'tab-' + sid, zone: z.zone, edge: z.edge });
      };
      const onTabDrop = (e, sid, groupId) => {
        if (!dragRef.current) return;
        e.preventDefault();
        e.stopPropagation();
        const z = zoneOf(e);
        const drag = dragRef.current;
        dragRef.current = null;
        setDragOver(null);
        commit((prev) => tabStateDrop(prev, drag, { kind: 'tab', id: sid, groupId: groupId || null, zone: z.zone, edge: z.edge }));
      };
      const onGroupDragStart = (e, gid) => {
        dragRef.current = { kind: 'group', id: gid };
        try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'g:' + gid); } catch { /* 忽略 */ }
      };
      const onGroupDragOver = (e, gid) => {
        if (!dragRef.current) return;
        if (dragRef.current.kind === 'group' && dragRef.current.id === gid) return;
        e.preventDefault();
        e.stopPropagation();
        try { e.dataTransfer.dropEffect = 'move'; } catch { /* 忽略 */ }
        setDragOver({ key: 'group-' + gid, zone: 'center', edge: 'after' });
      };
      const onGroupDrop = (e, gid) => {
        if (!dragRef.current) return;
        e.preventDefault();
        e.stopPropagation();
        const drag = dragRef.current;
        dragRef.current = null;
        setDragOver(null);
        commit((prev) => tabStateDrop(prev, drag, { kind: 'group', id: gid, zone: 'center', edge: 'after' }));
      };
      const onDragEnd = () => { dragRef.current = null; setDragOver(null); };

      const openTabMenu = (e, sid) => {
        e.preventDefault();
        e.stopPropagation();
        hideTip();
        setMenu({
          kind: 'tab',
          tabId: sid,
          x: Math.min(e.clientX, window.innerWidth - 240),
          y: Math.min(e.clientY, window.innerHeight - 280),
        });
      };
      const openGroupMenu = (e, gid) => {
        e.preventDefault();
        e.stopPropagation();
        hideTip();
        setMenu({
          kind: 'group',
          groupId: gid,
          x: Math.min(e.clientX, window.innerWidth - 250),
          y: Math.min(e.clientY, window.innerHeight - 340),
        });
      };

      const showTip = (e, sid) => {
        if (menu) return; // 右键菜单打开时不弹标题提示，避免提示浮层压住菜单
        const r = e.currentTarget.getBoundingClientRect();
        if (tipTimer.current) clearTimeout(tipTimer.current);
        tipTimer.current = setTimeout(() => {
          setTip({ x: Math.max(4, Math.round(r.left)), y: Math.round(r.bottom + 6), text: titleOf(sid) });
        }, 260);
      };
      const hideTip = () => {
        if (tipTimer.current) { clearTimeout(tipTimer.current); tipTimer.current = null; }
        setTip(null);
      };
      const renderTab = (sid, groupColor, groupId) => {
        const active = state.activeId === sid;
        const _st = statusOf(sid);
        const ov = dragOver && dragOver.key === 'tab-' + sid ? dragOver : null;
        const dropStyle = ov
          ? (ov.zone === 'center'
              ? { outline: '2px solid var(--dsw-alias-brand-primary,#5b8cff)', outlineOffset: '-2px' }
              : { boxShadow: (ov.edge === 'before' ? 'inset 3px 0 0 0 ' : 'inset -3px 0 0 0 ') + 'var(--dsw-alias-brand-primary,#5b8cff)' })
          : null;
        const _ttl = titleOf(sid);
        const _tint = tabTintCss(sid);
        const _style = Object.assign({}, dropStyle || null, (_tint && !active) ? { '--dsh-cockpit-tint': _tint } : null);
        return h('div', {
          key: 'tab-' + sid,
          className: `${NS}-tabbar-tab${active ? ' is-active' : ''}${(_tint && !active) ? ` ${NS}-tab-tinted` : ''}`,
          role: 'tab',
          'aria-selected': active ? 'true' : 'false',
          draggable: true,
          style: Object.keys(_style).length ? _style : undefined,
          onClick: () => activate(sid),
          onMouseEnter: (e) => showTip(e, sid),
          onMouseLeave: hideTip,
          onDoubleClick: (e) => { e.preventDefault(); e.stopPropagation(); toggleSidebars(); },
          onAuxClick: (e) => { if (e.button === 1) { e.preventDefault(); closeTab(sid); } },
          onMouseDown: (e) => { if (e.button === 1) e.preventDefault(); },
          onContextMenu: (e) => openTabMenu(e, sid),
          onDragStart: (e) => onTabDragStart(e, sid, groupId),
          onDragOver: (e) => onTabDragOver(e, sid),
          onDrop: (e) => onTabDrop(e, sid, groupId),
          onDragEnd,
        },
          (_st === 'ongoing' ? h(IconSpinner, { size: 11, className: `${NS}-tabbar-tab-spin`, 'aria-hidden': 'true' }) : (_st !== 'idle' ? h('span', { className: `${NS}-tabbar-tab-status is-${_st}`, 'aria-hidden': 'true' }) : null)),
          h('span', { className: `${NS}-tabbar-tab-title` }, _ttl),
          isLastDisplayedTab(state, sid) ? null : h('button', {
            type: 'button',
            className: `${NS}-tabbar-tab-close`,
            'aria-label': t('tabBar.close'),
            onClick: (e) => { e.stopPropagation(); closeTab(sid); },
          }, '×'),
        );
      };

      const renderGroup = (g) => {
        const gov = dragOver && dragOver.key === 'group-' + g.id ? dragOver : null;
        const groupStyle = { '--tb-group': g.color };
        // 组内任意会话运行中 → 分组标签左侧显示旋转指示（收起/展开都可见，收起时尤其重要）
        const grpRunning = (g.tabs || []).some((sid) => statusOf(sid) === 'ongoing');
        if (gov && gov.zone === 'center') { groupStyle.outline = '2px dashed var(--dsw-alias-brand-primary,#5b8cff)'; groupStyle.outlineOffset = '-2px'; }
        return h('div', {
          key: 'group-' + g.id,
          className: `${NS}-tabbar-group${g.collapsed ? ' is-collapsed' : ''}`,
          style: groupStyle,
        },
          h('button', {
            type: 'button',
            className: `${NS}-tabbar-group-label`,
            title: g.name || t('tabBar.groupDefault'),
            draggable: true,
            onContextMenu: (e) => openGroupMenu(e, g.id),
            onClick: () => commit((prev) => tabStateUpdateGroup(prev, g.id, { collapsed: !g.collapsed })),
            onDragStart: (e) => onGroupDragStart(e, g.id),
            onDragOver: (e) => onGroupDragOver(e, g.id),
            onDrop: (e) => onGroupDrop(e, g.id),
            onDragEnd,
          },
            grpRunning ? h(IconSpinner, { size: 10, className: `${NS}-tabbar-group-spin`, 'aria-hidden': 'true' }) : null,
            h('span', { className: `${NS}-tabbar-group-name` }, g.name || t('tabBar.groupDefault')),
          ),
          h('div', { className: `${NS}-tabbar-group-tabs` }, g.tabs.map((sid) => renderTab(sid, g.color, g.id))),
        );
      };

      const getSidebarRightSvc = () => { try { return readService(ctx, 'sidebarRight'); } catch (e) { return null; } };
      const closeMirror = (mt) => {
        const sr = getSidebarRightSvc();
        try { if (sr && typeof sr.closeIn === 'function') sr.closeIn(mt.ownerSessionId, mt.tabId); }
        catch (e) { console.warn(LOG, 'mirror close failed', e); }
      };
      // 点并行列页签：该会话升为主会话，原并排列收起
      const promoteMirror = (mt) => {
        closeMirror(mt);
        try { openSession(ctx, mt.sessionId); } catch (e) { console.warn(LOG, 'mirror promote failed', e); }
      };
      const renderMirrorTab = (mt) => {
        const sid = mt.sessionId;
        const active = state.activeId === sid;
        const _ttl = titleOf(sid);
        return h('div', {
          key: 'mirror-' + mt.tabId,
          className: `${NS}-tabbar-tab ${NS}-tabbar-tab-mirror${active ? ' is-active' : ''}`,
          role: 'tab',
          'aria-selected': active ? 'true' : 'false',
          title: _ttl,
          onClick: () => promoteMirror(mt),
          onAuxClick: (e) => { if (e.button === 1) { e.preventDefault(); closeMirror(mt); } },
          onMouseDown: (e) => { if (e.button === 1) e.preventDefault(); },
        },
          h('span', { className: `${NS}-tabbar-tab-title` }, _ttl),
          h('button', {
            type: 'button',
            className: `${NS}-tabbar-tab-close`,
            'aria-label': t('tabBar.close'),
            onClick: (e) => { e.stopPropagation(); closeMirror(mt); },
          }, '×'),
        );
      };

      // ── 宽度自适应：按最小宽度算能放下的标签，放不下的自动收进右侧「全部标签页」下拉 ──
      const planItems = [];
      for (const it of state.items) {
        if (it.type === 'tab') {
          planItems.push({ node: renderTab(it.id, null, null), min: minTabW, leaves: [it.id] });
        } else {
          const members = it.tabs || [];
          const min = it.collapsed ? 84 : (84 + members.length * minTabW);
          planItems.push({ node: renderGroup(it), min, leaves: members.slice() });
        }
      }
      // 并行会话页签不再进顶部合并页签行：只保留各 pane 自己的页头（下面），避免重复显示
      const mirrorNodes = [];
      const avail = stripW > 0 ? stripW : 100000; // 未量到宽度前先全部显示，量到后再收
      const reserveMirror = 0;
      const availForTabs = Math.max(minTabW, avail - reserveMirror);
      let acc = 0;
      let visIdx = [];
      for (let i = 0; i < planItems.length; i++) {
        if (visIdx.length === 0 || acc + planItems[i].min <= availForTabs - 1) { visIdx.push(i); acc += planItems[i].min; }
        else break;
      }
      // 当前激活标签始终可见：若被挤出可视区，腾出尾部空间把它收回
      const activeId = state.activeId;
      if (activeId && !visIdx.some((i) => planItems[i].leaves.indexOf(activeId) >= 0)) {
        const ai = planItems.findIndex((p) => p.leaves.indexOf(activeId) >= 0);
        if (ai >= 0) {
          let trial = visIdx.slice();
          let trialAcc = acc;
          while (trial.length > 0 && trialAcc + planItems[ai].min > availForTabs - 1) {
            trialAcc -= planItems[trial[trial.length - 1]].min;
            trial.pop();
          }
          visIdx = trial.concat([ai]).sort((a, b) => a - b);
        }
      }
      const visSet = new Set(visIdx);
      const visibleNodes = visIdx.map((i) => planItems[i].node);
      const hiddenLeaves = [];
      for (let i = 0; i < planItems.length; i++) { if (!visSet.has(i)) for (const sid of planItems[i].leaves) hiddenLeaves.push(sid); }
      // 右上角「会话收纳」只收被标签条挤出去、放不下的页签（badge 数量与列表一致）；
      // 没有溢出时连收纳按钮一起隐藏，避免出现一个点开却是空的面板。
      const hasHidden = hiddenLeaves.length > 0;
      useEffect(() => {
        if (!hasHidden) setAllMenu((m) => (m ? null : m));
      }, [hasHidden]);

      // ---- 激活页签「高亮滑行」：滑行块承载当前档位装饰，activeId 变化时平滑滑到新页签 ----
      const gliderRef = useRef(null);
      const glideInited = useRef(false);
      const glideLast = useRef({ left: null, w: null, h: null });
      const placeGlider = useCallback((animate) => {
        const gl = gliderRef.current;
        const strip = stripRef.current;
        if (!gl || !strip) return;
        const act = strip.querySelector(`.${NS}-tabbar-tab[aria-selected="true"]:not(.${NS}-tabbar-tab-mirror)`);
        if (!act) { gl.style.opacity = '0'; if (document.documentElement.getAttribute('data-dsk-glide') === '1') document.documentElement.removeAttribute('data-dsk-glide'); return; }
        document.documentElement.setAttribute('data-dsk-glide', '1');
        gl.style.opacity = '1';
        const left = act.offsetLeft, w = act.offsetWidth, hgt = act.offsetHeight;
        const last = glideLast.current;
        if (!animate && last.left === left && last.w === w && last.h === hgt) return; // 位置没变：不动，避免打断进行中的滑动动画
        glideLast.current = { left, w, h: hgt };
        gl.style.height = hgt + 'px';
        gl.style.width = w + 'px';
        if (animate) { gl.style.transition = ''; gl.style.transform = `translateX(${left}px)`; }
        else { gl.style.transition = 'none'; gl.style.transform = `translateX(${left}px)`; void gl.offsetWidth; gl.style.transition = ''; }
      }, []);
      useLayoutEffect(() => {
        const gl = gliderRef.current, strip = stripRef.current;
        if (!gl || !strip) return;
        if (!glideInited.current) { glideInited.current = true; placeGlider(false); }
        else placeGlider(true);
      }, [state.activeId, placeGlider]);
      useEffect(() => {
        const strip = stripRef.current; if (!strip) return undefined;
        const on = () => placeGlider(false);
        let ro = null;
        try { ro = new ResizeObserver(on); ro.observe(strip); const act = strip.querySelector(`.${NS}-tabbar-tab[aria-selected="true"]`); if (act) ro.observe(act); } catch (e) { ro = null; }
        window.addEventListener('resize', on);
        return () => { window.removeEventListener('resize', on); if (ro) ro.disconnect(); };
      }, [state.activeId, placeGlider]);
      useEffect(() => () => { document.documentElement.removeAttribute('data-dsk-glide'); }, []);

      // 无标签时整条隐藏（空白/hero 态不留一条空带），首次开标签后自动出现
      if (!state.items.length && !mirrorNodes.length && !menu) return null;

      return h('div', { className: `${NS}-tabbar`, role: 'tablist' },
        h('div', { className: `${NS}-tabbar-scroll`, ref: stripRef, style: { [`--${NS}-tab-min-w`]: minTabW + 'px' } },
          h('div', { key: '__glider', ref: gliderRef, className: `${NS}-tabbar-glider ${NS}-tabbar-tab is-active`, 'aria-hidden': 'true' }),
          visibleNodes.concat(mirrorNodes)),
        h('div', { className: `${NS}-tabbar-controls` },
          h('button', {
            type: 'button',
            className: `${NS}-tabbar-new`,
            title: t('tabBar.new'),
            'aria-label': t('tabBar.new'),
            onClick: newTab,
          }, h(IconPlus, { size: 14 })),
          hasHidden ? h('button', {
            type: 'button',
            className: `${NS}-tabbar-all`,
            title: t('tabBar.allTabs'),
            'aria-label': t('tabBar.allTabs'),
            onMouseEnter: (e) => { cancelAllMenuClose(); openAllMenuFrom(e.currentTarget, true); },
            onMouseLeave: () => scheduleAllMenuClose(),
            onClick: (e) => {
              if (allMenu) { setAllMenu(null); return; }
              openAllMenuFrom(e.currentTarget, false);
            },
          }, h(IconChevronDown, { size: 14 }), h('span', { className: `${NS}-tabbar-all-badge` }, hiddenLeaves.length > 99 ? '99+' : String(hiddenLeaves.length))) : null,
        ),
        (allMenu && !allMenu.byHover && hasHidden) ? portal(h('div', { className: `${NS}-tabmenu-backdrop`, onClick: () => setAllMenu(null) }), document.body) : null,
        (allMenu && hasHidden) ? portal(
          h('div', { className: `${NS}-tabmenu`, role: 'menu', style: { left: Math.max(4, allMenu.x) + 'px', top: Math.max(4, allMenu.y) + 'px' }, onMouseEnter: () => cancelAllMenuClose(), onMouseLeave: () => scheduleAllMenuClose() },
            hiddenLeaves.map((sid) => {
              const _st = statusOf(sid);
              const _ind = h('span', { className: `${NS}-tabmenu-item-ind`, 'aria-hidden': 'true' },
                _st === 'ongoing'
                  ? h(IconSpinner, { size: 11, className: `${NS}-tabmenu-item-spin` })
                  : (_st === 'idle' ? null : h('span', { className: `${NS}-tabmenu-item-status is-${_st}` })));
              return h('button', {
                key: 'all-' + sid,
                type: 'button',
                className: `${NS}-tabmenu-item${state.activeId === sid ? ' is-active' : ''}${(state.activeId !== sid && tabTintCss(sid)) ? ` ${NS}-tabmenu-tinted` : ''}`,
                style: (state.activeId !== sid && tabTintCss(sid)) ? { '--dsh-cockpit-tint': tabTintCss(sid) } : undefined,
                onClick: () => { setAllMenu(null); activate(sid); },
              }, _ind, h('span', { className: `${NS}-tabmenu-label` }, titleOf(sid)));
            }),
          ),
          document.body,
        ) : null,
        tip ? portal(h('div', { className: `${NS}-tabbar-tip`, style: { left: Math.max(4, Math.round(tip.x)) + 'px', top: Math.round(tip.y) + 'px' } }, tip.text), document.body) : null,
        menu
          ? h(TabMenu, {
              menu,
              state,
              titleOf,
              onClose: () => setMenu(null),
              api: { closeTab, closeOthers, closeRight, moveToNewGroup, addToGroup, removeFromGroup, updateGroup, ungroup, closeGroup, rename: renameSessionTitle, archive: archiveTab },
            })
          : null,
      );
    }
    function installSessionTabBar(ctx, sources) {
      if (typeof document === 'undefined') return;
      let hostEl = null;
      let root = null;
      let observer = null;
      let pending = false;
      let layoutRO = null;
      let lastLayoutSig = '';
      const mirrorStore = createMirrorBarStore();
      let mirrorUnsubs = [];
      let mirrorsBound = false;

      const getSidebarRightSvc = () => { try { return readService(ctx, 'sidebarRight'); } catch (e) { return null; } };

      // 收集右栏各可见 dock pane 的活动 mirror tab（paneId→sessionId），供顶部合并页签渲染
      const collectMirrorBar = () => {
        try {
          const sr = getSidebarRightSvc();
          if (!sr || typeof sr.screen !== 'function') return [];
          const scr = sr.screen();
          const layout = scr && scr.surface && scr.surface.layout;
          if (!layout || !layout.nodes) return [];
          const mainId = (sr.mounted && typeof sr.mounted.getSnapshot === 'function') ? sr.mounted.getSnapshot() : scr.sessionId;
          let vis = [];
          try { vis = visibleDockPaneIds() || []; } catch (e) { vis = []; }
          const visSet = new Set(vis);
          const out = [];
          for (const pid of Object.keys(layout.nodes)) {
            const node = layout.nodes[pid];
            if (!node || node.kind !== 'pane' || node.host !== 'dock') continue;
            if (visSet.size && !visSet.has(pid)) continue;
            const tid = node.activeTabId;
            if (!tid) continue;
            const tab = layout.tabs && layout.tabs[tid];
            if (!tab || tab.kind !== MIRROR_KIND) continue;
            const parsed = parseMirrorAddress(tab.contentId);
            if (!parsed || !parsed.sessionId) continue;
            out.push({ sessionId: parsed.sessionId, tabId: tid, paneId: pid, ownerSessionId: mainId, title: tab.title });
          }
          return out;
        } catch (e) {
          console.warn(LOG, 'tabbar: collect mirrors failed', e);
          return [];
        }
      };
      const refreshMirrors = () => { try { mirrorStore.set(collectMirrorBar()); } catch (e) { /* ignore */ } };
      // 并排列增删/重排后，需要重跑 ensure 才能把全宽条重新定位（React 子组件的订阅只更新内容，不负责定位）
      const scheduleEnsure = () => {
        if (pending) return;
        pending = true;
        Promise.resolve().then(() => { pending = false; try { if (readBoolPref(PREF_KEYS.tabBar, false)) ensure(); } catch (e) { /* ignore */ } });
      };
      const bindMirrorSubs = () => {
        for (const u of mirrorUnsubs) { try { u(); } catch (e) { /* ignore */ } }
        mirrorUnsubs = [];
        const sr = getSidebarRightSvc();
        if (!sr) return false;
        const on = () => { refreshMirrors(); scheduleEnsure(); };
        try { if (sr.openTabs && typeof sr.openTabs.subscribe === 'function') mirrorUnsubs.push(sr.openTabs.subscribe(on)); } catch (e) { /* ignore */ }
        try { if (sr.mounted && typeof sr.mounted.subscribe === 'function') mirrorUnsubs.push(sr.mounted.subscribe(on)); } catch (e) { /* ignore */ }
        return true;
      };

      const findAnchor = () => {
        const header = document.querySelector('header[data-window-drag]');
        if (!header) return null;
        const headerSlot = header.parentElement;
        const rootEl = headerSlot ? headerSlot.parentElement : null;
        if (!rootEl) return null;
        return { header, headerSlot, rootEl };
      };

      // 是否处于「会话页」：设置/插件等全页路由没有会话内容与输入区，
      // 此时必须隐藏标签条并撤掉压缩类，否则会把那些页面的标题栏压坏。
      const onConversationSurface = () => !!(
        document.querySelector('[data-conversation-content]')
        || document.querySelector('[data-slot="conversation.composer.bar"]')
      );

      const syncSurface = () => {
        const header = document.querySelector('header[data-window-drag]');
        const surface = onConversationSurface();
        const tabOn = readBoolPref(PREF_KEYS.tabBar, false);
        // 单行压平由 HeaderExtras 负责（owner：它掌握标题行内各段的真实宽度做溢出判断），
        // 这里只负责：离开会话页时（设置/插件全页路由）清掉单行类，避免把那些页的标题栏压坏。
        if (header && !surface) {
          header.classList.remove(`${NS}-onerow`, `${NS}-onerow-collapsed`);
          const t = header.querySelector('div[class*="_tabs"]');
          if (t && t.style.marginRight) t.style.marginRight = '';
          if (t && t.style.minWidth) t.style.minWidth = '';
        }
        if (header) header.classList.toggle(`${NS}-tabbar-on`, !!(tabOn && surface));
        if (hostEl) hostEl.style.display = surface ? '' : 'none';
      };

      const ensure = () => {
        const anchor = findAnchor();
        if (!anchor) return false;
        syncSurface();
        if (!mirrorsBound) { if (bindMirrorSubs()) mirrorsBound = true; }
        refreshMirrors();
        if (!hostEl) {
          hostEl = document.createElement('div');
          hostEl.className = `${NS}-tabbar-host`;
          hostEl.setAttribute('data-dsh-cockpit', 'tabbar');
        }
        const center = document.querySelector('[class*="centerCol"]');
        const frame = center ? center.parentElement : null;
        const rbCol = document.querySelector('[data-rightbar-col]');
        // 始终走「全宽首行」布局：标签条用 absolute right:0 通到 frame 右缘，宽度只由 centerCol 左边距决定，
        // 与右栏开合无关；frame 恒带 -unified，右栏 pane 恒有 padding-top 下沉第二行（见样式），
        // 这样开右栏时右栏图标不会先闪到标签行、标签行宽度也不会左右抖（用户 2026-11-15 反馈）。
        const unified = !!frame && onConversationSurface();
        if (unified) {
          // 并行会话：标签条提升为横跨主区+所有并排列的全宽首行
          hostEl.classList.add(`${NS}-tabbar-unified`);
          if (hostEl.parentElement !== frame) frame.appendChild(hostEl);
          const left = Math.round(center.getBoundingClientRect().left - frame.getBoundingClientRect().left);
          hostEl.style.left = left + 'px';
          hostEl.style.right = '0px';
          frame.style.setProperty('--dsk-tabs-h', '25px');
          frame.classList.add(`${NS}-unified`);
        } else {
          hostEl.classList.remove(`${NS}-tabbar-unified`);
          hostEl.style.left = '';
          hostEl.style.right = '';
          if (frame) frame.classList.remove(`${NS}-unified`);
          if (hostEl.parentElement !== anchor.rootEl || hostEl.nextSibling !== anchor.headerSlot) {
            anchor.rootEl.insertBefore(hostEl, anchor.headerSlot);
          }
        }
        if (!root) {
          if (!ReactDOM || typeof ReactDOM.createRoot !== 'function') {
            console.warn(LOG, 'tabbar: ReactDOM.createRoot unavailable');
            return false;
          }
          root = ReactDOM.createRoot(hostEl);
          root.render(h(SessionTabBar, { ctx, sources, mirrorStore }));
        }
        // 标签条确保挂载/重定位后，把侧栏已算好的对比度极性镜像过来（壁纸/主题变化时 applySidebarContrast 也会再调）。
        try { mirrorContrastToTabbar(); } catch (e) { /* ignore */ }
        // 方案B：挂壁纸采样钩子（窗口缩放重算、标签增删重算），并跑一次逐标签上色。
        try { ensureTabbarColorHooks(); attachTabbarColorObserver(hostEl); scheduleTabbarColors(); } catch (e) { /* ignore */ }
        // 盯住主区/右栏尺寸：右侧栏开合、拖宽、左栏收起都会改变 centerCol 宽度或左边距，
        // 这些不触发 window resize，靠 ResizeObserver 及时重跑 ensure() 重定位全宽标签条。
        if (layoutRO) {
          try {
            layoutRO.disconnect();
            if (center) layoutRO.observe(center);
            if (rbCol) layoutRO.observe(rbCol);
            lastLayoutSig = center ? String(Math.round(center.getBoundingClientRect().left)) : '';
          } catch (e) { /* ignore */ }
        }
        return true;
      };

      const teardown = () => {
        const header = document.querySelector('header[data-window-drag]');
        if (header) {
          header.classList.remove(`${NS}-compact`, `${NS}-onerow`, `${NS}-onerow-collapsed`, `${NS}-tabbar-on`);
          const t = header.querySelector('div[class*="_tabs"]');
          if (t && t.style.marginRight) t.style.marginRight = '';
          if (t && t.style.minWidth) t.style.minWidth = '';
        }
        for (const u of mirrorUnsubs) { try { u(); } catch (e) { /* ignore */ } }
        mirrorUnsubs = [];
        mirrorsBound = false;
        if (layoutRO) { try { layoutRO.disconnect(); } catch (e) { /* ignore */ } }
        try {
          document.querySelectorAll('.' + NS + '-unified').forEach((el) => {
            el.classList.remove(NS + '-unified');
            if (el.style) el.style.removeProperty('--dsk-tabs-h');
          });
        } catch (e) { /* ignore */ }
        if (root) {
          try { root.unmount(); } catch (e) { /* already gone */ }
          root = null;
        }
        if (hostEl && hostEl.parentElement) hostEl.parentElement.removeChild(hostEl);
        hostEl = null;
      };

      const applyNow = () => {
        if (readBoolPref(PREF_KEYS.tabBar, false)) ensure();
        else teardown();
      };

      // 窗口尺寸变化（含并排列开关带来的重排）时重算全宽条的左偏移与对齐
      const onResize = () => {
        if (!readBoolPref(PREF_KEYS.tabBar, false)) return;
        if (pending) return;
        pending = true;
        Promise.resolve().then(() => { pending = false; ensure(); });
      };

      // 右侧栏开合/拖宽、左栏收起都不触发 window resize：用 ResizeObserver 盯住主区与右栏。
      // 只有「开合状态或 centerCol 左缘」真的变了才重跑 ensure()，避免拖宽每帧都 refreshMirrors。
      try {
        layoutRO = new ResizeObserver(() => {
          if (!readBoolPref(PREF_KEYS.tabBar, false)) return;
          const c = document.querySelector('[class*="centerCol"]');
          const sig = c ? String(Math.round(c.getBoundingClientRect().left)) : '';
          if (sig === lastLayoutSig) return;
          lastLayoutSig = sig;
          scheduleEnsure();
        });
      } catch (e) { layoutRO = null; }

      applyNow();
      prefListeners.add(applyNow);
      window.addEventListener('resize', onResize);

      const onMut = () => {
        if (!readBoolPref(PREF_KEYS.tabBar, false)) return;
        // 路由切换（会话 ⇄ 设置/插件）只会改 body 子树：每次变更先校正可见性/压缩类，
        // 已挂好时直接返回，不必每帧重挂 React 根。
        syncSurface();
        if (hostEl && hostEl.isConnected && root) return;
        if (pending) return;
        pending = true;
        Promise.resolve().then(() => {
          pending = false;
          if (readBoolPref(PREF_KEYS.tabBar, false)) ensure();
        });
      };
      observer = new MutationObserver(onMut);
      observer.observe(document.body, { childList: true, subtree: true });

      ctx.effect(() => () => {
        prefListeners.delete(applyNow);
        window.removeEventListener('resize', onResize);
        if (observer) observer.disconnect();
        teardown();
      }, 'dsh-cockpit: session tab bar');
    }
