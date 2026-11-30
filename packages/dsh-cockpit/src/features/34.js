    // ---------- 会话页签右键菜单：归档 / 删除(移入回收站) ----------
    function IconArchiveBox({ size = 16 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
        h('rect', { x: '2.2', y: '3', width: '11.6', height: '2.6', rx: '0.8', stroke: 'currentColor', 'stroke-width': '1.3' }),
        h('path', { d: 'M3.2 5.6h9.6v6.2c0 .8-.6 1.4-1.4 1.4H4.6c-.8 0-1.4-.6-1.4-1.4V5.6Z', stroke: 'currentColor', 'stroke-width': '1.3', 'stroke-linejoin': 'round' }),
        h('path', { d: 'M6.2 8.4h3.6', stroke: 'currentColor', 'stroke-width': '1.3', 'stroke-linecap': 'round' }));
    }

    function IconTrash({ size = 16 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
        h('path', { d: 'M2.6 4h10.8', stroke: 'currentColor', 'stroke-width': '1.3', 'stroke-linecap': 'round' }),
        h('path', { d: 'M6 4V2.9c0-.5.4-.9.9-.9h2.2c.5 0 .9.4.9.9V4', stroke: 'currentColor', 'stroke-width': '1.3', 'stroke-linecap': 'round' }),
        h('path', { d: 'M4.1 4l.55 8.2c.05.9.8 1.6 1.7 1.6h3.3c.9 0 1.65-.7 1.7-1.6L12 4', stroke: 'currentColor', 'stroke-width': '1.3', 'stroke-linejoin': 'round' }),
        h('path', { d: 'M6.6 7v4M9.4 7v4', stroke: 'currentColor', 'stroke-width': '1.3', 'stroke-linecap': 'round' }));
    }

    function showTabToast(message) {
      try {
        const el = document.createElement('div');
        el.className = `${NS}-tab-toast`;
        el.textContent = String(message || '');
        document.body.appendChild(el);
        setTimeout(() => { try { el.remove(); } catch (e) { /* ignore */ } }, 2400);
      } catch (e) { /* ignore */ }
    }

    function showTabConfirm(options) {
      const opts = options || {};
      const layer = document.createElement('div');
      layer.className = `${NS}-archive-layer`;
      const card = document.createElement('div');
      card.className = `${NS}-archive-card`;
      card.setAttribute('role', 'alertdialog');
      card.setAttribute('aria-modal', 'true');
      if (opts.title) card.setAttribute('aria-label', String(opts.title));
      const heading = document.createElement('div');
      heading.className = `${NS}-archive-title`;
      heading.textContent = String(opts.title || '');
      const desc = document.createElement('p');
      desc.className = `${NS}-archive-desc`;
      desc.textContent = String(opts.desc || '');
      const actions = document.createElement('div');
      actions.className = `${NS}-archive-actions`;
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = `${NS}-archive-btn`;
      cancel.textContent = t('tabMenu.cancel');
      const confirm = document.createElement('button');
      confirm.type = 'button';
      confirm.className = `${NS}-archive-btn ${NS}-archive-btn-primary`;
      if (opts.danger) confirm.style.background = 'var(--dsw-alias-state-danger-primary,#e5534b)';
      confirm.textContent = String(opts.confirmText || '');
      actions.appendChild(cancel);
      actions.appendChild(confirm);
      card.appendChild(heading);
      card.appendChild(desc);
      card.appendChild(actions);
      layer.appendChild(card);
      document.body.appendChild(layer);
      let cleanup = null;
      const close = () => { if (cleanup) { try { cleanup(); } catch (e) { /* ignore */ } cleanup = null; } if (layer.parentNode) layer.parentNode.removeChild(layer); };
      const onKey = (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(); } };
      cancel.addEventListener('click', close);
      confirm.addEventListener('click', () => { close(); try { opts.onConfirm && opts.onConfirm(); } catch (e) { /* ignore */ } });
      layer.addEventListener('click', (ev) => { if (ev.target === layer) close(); });
      document.addEventListener('keydown', onKey, true);
      cleanup = () => document.removeEventListener('keydown', onKey, true);
      try { confirm.focus(); } catch (e) { /* ignore */ }
    }

    // 未启用「移入回收站」时，点菜单项 → 打开设置页 Cockpit→会话 分区并高亮该开关。
    const settingsJumpStore = (() => {
      const subs = new Set();
      return {
        cur: null,
        subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
        emit() { for (const fn of Array.from(subs)) { try { fn(); } catch (e) { /* ignore */ } } },
        request(tab, row) { this.cur = { tab: tab, row: row, at: Date.now() }; this.emit(); },
      };
    })();
    function openCockpitSettingsTo(tab, row) {
      settingsJumpStore.request(tab, row);
      const q = (sel) => { try { return document.querySelector(sel); } catch (e) { return null; } };
      const clickEl = (el) => { try { el.click(); return true; } catch (e) { return false; } };
      const findBtn = (pred) => Array.from(document.querySelectorAll('button,[role="menuitem"],a')).find(pred);
      const gotoSection = () => {
        const navLabel = t('settings.nav');
        const nav = findBtn((e) => (e.textContent || '').trim() === navLabel);
        if (nav) clickEl(nav);
        settingsJumpStore.emit();
      };
      if (q(`[class*="${NS}-set"]`)) { gotoSection(); return; }
      const acct = q('button[aria-label="Account menu"]');
      if (acct) clickEl(acct);
      setTimeout(() => {
        const item = findBtn((e) => /^(Settings|设置|Preferences|首选项)$/.test((e.textContent || '').trim()));
        if (item) clickEl(item);
        setTimeout(gotoSection, 420);
      }, 260);
    }

    let __dskTabMenuCloseMirror = null;
    function trashTabSession(sessionId, title) {
      try {
        const body = JSON.stringify({ op: 'trash', sessionId: sessionId, title: title || '' });
        return fetch('/api/session-trash', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: body })
          .then((r) => r.json().catch(() => null))
          .then((res) => {
            const failed = !!(res && (res.ok === false || res.success === false || res.error));
            if (!failed) { try { if (__dskTabMenuCloseMirror) __dskTabMenuCloseMirror(sessionId); } catch (e) { /* ignore */ } }
            else showTabToast(t('tabMenu.failed'));
            return !failed;
          })
          .catch(() => { showTabToast(t('tabMenu.failed')); return false; });
      } catch (e) { showTabToast(t('tabMenu.failed')); return Promise.resolve(false); }
    }

    function registerTabMenuActions(ctx) {
      ctx.inject(['sidebarRight'], (scope) => {
        const sidebarRight = scope && scope.sidebarRight;
        const closeMirrorTabs = (sessionId) => {
          try {
            const list = sidebarRight && typeof sidebarRight.tabsIn === 'function' ? sidebarRight.tabsIn(sessionId) : [];
            for (const tab of (Array.isArray(list) ? list : [])) {
              if (!tab || tab.kind !== MIRROR_KIND) continue;
              try { sidebarRight.closeIn(sessionId, tab.id); } catch (e) { /* ignore */ }
            }
          } catch (e) { /* ignore */ }
        };
        try { __dskTabMenuCloseMirror = closeMirrorTabs; } catch (e) { /* ignore */ }
        const archiveSession = (sessionId) => {
          try {
            const workspaces = readService(ctx, 'workspaces');
            if (workspaces && typeof workspaces.archiveSession === 'function') {
              Promise.resolve(workspaces.archiveSession(sessionId, { stopActivity: true })).catch((e) => { console.warn(LOG, 'archive failed:', e && e.message ? e.message : e); });
            }
          } catch (e) { /* ignore */ }
          // 只归档「被点的那一个会话」：不再在这里批量关闭它的并排 mirror 页签。
          // 关闭动作交给 installMirrorArchive 的 workspaces.list 订阅——它按
          // tab.contentId 精确匹配被归档会话，只关该会话自己的那一列，不会把整组拆散。
        };
        const trashSession = (sessionId, title) => {
          try {
            const body = JSON.stringify({ op: 'trash', sessionId: sessionId, title: title || '' });
            return fetch('/api/session-trash', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: body })
              .then((r) => r.json().catch(() => null))
              .then((res) => {
                const failed = !!(res && (res.ok === false || res.success === false || res.error));
                if (!failed) closeMirrorTabs(sessionId);
                else showTabToast(t('tabMenu.failed'));
                return !failed;
              })
              .catch(() => { showTabToast(t('tabMenu.failed')); return false; });
          } catch (e) { showTabToast(t('tabMenu.failed')); return Promise.resolve(false); }
        };
        const makeItem = (kind) => (props) => {
          const archiveOn = usePref(PREF_KEYS.tabMenuArchive, true);
          const deleteOn = usePref(PREF_KEYS.tabMenuDelete, false);
          // 目标会话：默认是「本右栏所属会话 (owner)」。但如果右键的是「并列列页签」
          // (MIRROR_KIND)，真正要归档/删除的是「这一列里被并排显示的那个会话」，而不是
          // owner 会话——否则会出现「归档会话2的列，却把会话1(主人)归档了、两列一起消失」
          // 的错位（用户 2026-11-17 反馈）。真实会话 id 藏在 tab.contentId 里。
          let sessionId = props && props.sessionId;
          let mirrorSessionId = null;
          try {
            const tab = props && props.tab;
            if (tab && tab.kind === MIRROR_KIND) {
              const parsed = parseMirrorAddress(tab.contentId);
              if (parsed && parsed.sessionId) { mirrorSessionId = parsed.sessionId; sessionId = mirrorSessionId; }
            }
          } catch (e) { /* ignore */ }
          if (!sessionId) return null;
          if (kind === 'archive' && !archiveOn) return null;
          // 删除项始终显示：未启用时点击会跳转到设置页对应开关（见 onClick）。
          let title = '';
          if (mirrorSessionId) {
            try {
              const sess = readService(ctx, 'sessions');
              const list = sess && sess.list && typeof sess.list.getSnapshot === 'function' ? sess.list.getSnapshot() : null;
              const row = list && list.byId ? list.byId[mirrorSessionId] : null;
              if (row) title = String(row.displayTitle || row.title || '').trim();
            } catch (e) { /* ignore */ }
          }
          if (!title) {
            try {
              const snap = props && typeof props.useSession === 'function' ? props.useSession((st) => st) : null;
              if (snap) title = String(snap.displayTitle || snap.title || '').trim();
            } catch (e) { /* ignore */ }
          }
          const dismiss = () => { try { props && props.dismiss && props.dismiss(); } catch (e) { /* ignore */ } };
          if (kind === 'archive') {
            return h('button', {
              type: 'button', role: 'menuitem', className: `${NS}-tabmenu-item ${NS}-is-sep`,
              onClick: () => { dismiss(); showTabConfirm({ title: t('tabMenu.archiveTitle'), desc: t('tabMenu.archiveDesc'), confirmText: t('tabMenu.confirmArchive'), danger: false, onConfirm: () => archiveSession(sessionId) }); },
            }, h(IconArchiveBox, { size: 16 }), h('span', null, t('tabBar.archive')));
          }
          return h('button', {
            type: 'button', role: 'menuitem', className: `${NS}-tabmenu-item is-danger`,
            onClick: () => { dismiss(); if (!deleteOn) { openCockpitSettingsTo('plugins', 'tabMenuDelete'); showTabToast(t('tabMenu.deleteNeedEnable')); return; } showTabConfirm({ title: t('tabMenu.deleteTitle'), desc: t('tabMenu.deleteDesc'), confirmText: t('tabMenu.confirmDelete'), danger: true, onConfirm: () => { trashSession(sessionId, title); } }); },
          }, h(IconTrash, { size: 16 }), h('span', null, t('tabMenu.deleteSession')));
        };
        const disposeArchive = ctx.slots.inject('sidebar.right.tab.menu.item', () =>
          ctx.slots.register({ name: 'sidebar.right.tab.menu.item', id: `${NS}-tab-archive`, order: 600 }, makeItem('archive')));
        ctx.effect(() => disposeArchive, 'dsh-cockpit: tab archive menu item');
        const disposeDelete = ctx.slots.inject('sidebar.right.tab.menu.item', () =>
          ctx.slots.register({ name: 'sidebar.right.tab.menu.item', id: `${NS}-tab-delete`, order: 610 }, makeItem('delete')));
        ctx.effect(() => disposeDelete, 'dsh-cockpit: tab delete menu item');
      });
    }

    function IconSearch(props) {
      return h(StrokeIcon, props, h('circle', { cx: 11, cy: 11, r: 7 }), h('path', { d: 'm20 20-3.5-3.5' }));
    }

    /** 浮层宿主：订阅开合状态，打开时把 SearchOverlay portal 到 body。 */
    function SearchOverlayHost({ ctx, face, wsSnap, sessSnap, data }) {
      const [state, setState] = useState(() => searchOverlayStore.state);
      useEffect(() => searchOverlayStore.subscribe(() => setState(searchOverlayStore.state)), []);
      if (!state) return null;
      return portal(
        h(SearchOverlay, {
          key: state.seq, // 每次打开重挂载：query/结果/选中项全部归零
          ctx,
          face,
          mode: state.mode,
          wsSnap,
          sessSnap,
          data,
          onClose: () => searchOverlayStore.close(),
        }),
        document.body,
      );
    }

    function SearchOverlay({ ctx, face, mode, wsSnap, sessSnap, data, onClose }) {
      const [viewSessionId, setViewSessionId] = useState(viewSessionStore.value);
      useEffect(() => viewSessionStore.subscribe(() => setViewSessionId(viewSessionStore.value)), []);
      const sessionId = viewSessionId;
      const root = resolveSearchRoot(wsSnap, sessSnap, data, sessionId);
      const isContent = mode === 'content';
      // 内容搜索预填上次查询（IDEA 同款）；文件名搜索从空开始（空查询 = 最近修改文件）
      const [query, setQuery] = useState(() => {
        if (!isContent) return '';
        const last = readPref(PREF_KEYS.searchLastQuery, '');
        return typeof last === 'string' ? last : '';
      });
      const [caseSensitive, setCaseSensitive] = useState(() => readBoolPref(PREF_KEYS.searchCaseSensitive, false));
      const [loading, setLoading] = useState(false);
      const [err, setErr] = useState(null);
      const [results, setResults] = useState([]);
      const [truncated, setTruncated] = useState(false);
      const [selected, setSelected] = useState(0);
      const inputRef = useRef(null);
      const fetchSeq = useRef(0);

      // 预填时全选，直接输入即可覆盖
      useEffect(() => {
        const el = inputRef.current;
        if (el && isContent && query) {
          try {
            el.focus();
            el.select();
          } catch {
            // focus 失败就算了
          }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);

      // 防抖 200ms 查询；过期响应丢弃（fetchSeq 守卫）
      useEffect(() => {
        fetchSeq.current += 1;
        const mySeq = fetchSeq.current;
        if (isContent && typeof query === 'string' && query !== readPref(PREF_KEYS.searchLastQuery, '')) {
          writePref(PREF_KEYS.searchLastQuery, query);
        }
        const timer = setTimeout(async () => {
          try {
            if (!root) {
              setResults([]);
              setTruncated(false);
              setErr(null);
              setLoading(false);
              return;
            }
            if (isContent && query.trim() === '') {
              setResults([]);
              setTruncated(false);
              setErr(null);
              setLoading(false);
              return;
            }
            const fn = isContent
              ? face && typeof face.searchContent === 'function'
                ? face.searchContent
                : null
              : face && typeof face.searchNames === 'function'
                ? face.searchNames
                : null;
            if (!fn) throw new Error('RPC unavailable');
            const res = isContent
              ? await fn(root, query, caseSensitive, 50)
              : await fn(root, query, 50);
            if (fetchSeq.current !== mySeq) return; // 过期
            const inner = res && typeof res === 'object' && 'ok' in res && 'value' in res ? res.value : res;
            if (inner && inner.ok) {
              const rows = (inner.results ?? []).map((r, i) =>
                isContent
                  ? { key: `${r.path}:${r.line}:${i}`, path: r.path, line: r.line, text: r.text }
                  : { key: `${r}:${i}`, path: r, line: null, text: null },
              );
              setResults(rows);
              setTruncated(inner.truncated === true);
              setErr(null);
            } else {
              setResults([]);
              setTruncated(false);
              setErr(inner && inner.reason ? String(inner.reason) : 'unknown');
            }
          } catch (e) {
            if (fetchSeq.current !== mySeq) return;
            setResults([]);
            setTruncated(false);
            setErr(e?.message ?? String(e));
          } finally {
            if (fetchSeq.current === mySeq) setLoading(false);
          }
        }, 200);
        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [query, caseSensitive, root, sessionId, isContent]);

      const clamped = Math.min(selected, Math.max(0, results.length - 1));
      const openItem = (item) => {
        if (!item || !sessionId || typeof item.path !== 'string' || item.path === '') return;
        // 搜索结果路径相对 root；若 host 返回绝对路径则剥掉 root 前缀
        let rel = item.path;
        if (root && rel.startsWith(`${root}/`)) rel = rel.slice(root.length + 1);
        if (openInPreview(ctx, sessionId, rel, isContent ? item.line : null)) onClose();
      };
      const onInputKeyDown = (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
          return;
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setSelected((s) => Math.min(s + 1, Math.max(0, results.length - 1)));
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          setSelected((s) => Math.max(s - 1, 0));
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          openItem(results[clamped]);
        }
      };

      const hintRows = [];
      if (!root) hintRows.push(h('div', { key: 'no-session', className: `${NS}-search-hint` }, t('search.noSession')));
      else if (loading && results.length === 0) hintRows.push(h('div', { key: 'loading', className: `${NS}-search-hint` }, t('menu.loading')));
      else if (err) hintRows.push(h('div', { key: 'err', className: `${NS}-search-hint` }, t('search.error').replace('{reason}', err)));
      else if (results.length === 0 && (!isContent || query.trim() !== ''))
        hintRows.push(h('div', { key: 'empty', className: `${NS}-search-hint` }, t('search.empty')));

      return portal(
        h(
          'div',
          {
            className: `${NS}-search-scrim`,
            onPointerDown: (e) => {
              if (e.target === e.currentTarget) onClose();
            },
            onKeyDown: (e) => {
              if (e.key === 'Escape') onClose();
            },
          },
          h(
            'div',
            {
              className: `${NS}-search-panel`,
              role: 'dialog',
              'aria-label': t(isContent ? 'search.cmd.content' : 'search.cmd.names'),
              onPointerDown: (e) => e.stopPropagation(),
            },
            h(
              'div',
              { className: `${NS}-search-head` },
              h(IconSearch, { size: 16, className: `${NS}-search-glass` }),
              h('input', {
                ref: inputRef,
                className: `${NS}-search-input`,
                autoFocus: true,
                value: query,
                placeholder: t(isContent ? 'search.placeholder.content' : 'search.placeholder.names'),
                onChange: (e) => {
                  setQuery(e.target.value);
                  setSelected(0);
                },
                onKeyDown: onInputKeyDown,
                spellCheck: false,
              }),
              isContent
                ? h(
                    'button',
                    {
                      type: 'button',
                      className: `${NS}-search-aa`,
                      'aria-pressed': caseSensitive ? 'true' : 'false',
                      title: 'Aa',
                      onClick: () => {
                        setCaseSensitive((v) => {
                          writePref(PREF_KEYS.searchCaseSensitive, !v);
                          return !v;
                        });
                        setSelected(0);
                      },
                    },
                    'Aa',
                  )
                : null,
              h('kbd', { className: `${NS}-search-esc` }, 'Esc'),
            ),
            h('div', { className: `${NS}-search-list`, role: 'listbox' }, [
              ...hintRows,
              ...results.map((item, i) =>
                h(
                  'div',
                  {
                    key: item.key,
                    role: 'option',
                    'aria-selected': i === clamped ? 'true' : 'false',
                    className: `${NS}-search-item${i === clamped ? ` ${NS}-search-item-sel` : ''}`,
                    onMouseEnter: () => setSelected(i),
                    onClick: () => openItem(item),
                  },
                  h('div', { className: `${NS}-search-item-path` }, item.path + (item.line ? `:${item.line}` : '')),
                  item.text ? h('div', { className: `${NS}-search-item-text` }, item.text) : null,
                ),
              ),
            ]),
            h('div', { className: `${NS}-search-foot` }, [
              h('span', { key: 'foot' }, t('search.foot')),
              truncated
                ? h('span', { key: 'trunc', className: `${NS}-search-truncated` }, t('search.truncated'))
                : null,
            ]),
          ),
        ),
        document.body,
      );
    }
