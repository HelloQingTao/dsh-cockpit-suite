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
