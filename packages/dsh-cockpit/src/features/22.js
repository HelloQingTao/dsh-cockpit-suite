    // ---------- 3. 任务胶囊（conversation.session.header.utilities，session scope 自动注入 useProjection） ----------

    // 胶囊住在会话 header 的右对齐工具区（标题栏第二行右侧）；展开面板贴右缘落在
    // 正文右侧留白，空间够才自动展开，不够收成小胶囊 —— 不遮挡会话正文。

    const STATUS_LABEL_KEY = {
      completed: 'capsule.status.completed',
      in_progress: 'capsule.status.inProgress',
      pending: 'capsule.status.pending',
    };

    
    // 不遮挡的判据不是「窗口够宽」，而是宿主正文列右缘 → 胶囊锚点右缘的真实留白：
    // 留白放得下清单才自动展开，放不下就收成小胶囊。硬编码 760px / 1200px 会漏掉左侧栏，
    // 也算不准宿主可拖动的动态内容宽度（--dsh-chat-content-width），已弃用。
    const CAPSULE_PANEL_MIN = 200;
    const CAPSULE_PANEL_MAX = 320;
    const CAPSULE_PANEL_GUTTER = 16;
    // 宿主右侧宽度手柄 .wSkVaW_widthHandle[data-side=right] 的 left = 正文列右缘 + 24px
    const CAPSULE_HOST_HANDLE_INSET = 24;

    // 量「正文列右缘」：优先用宿主自己画出来的右侧宽度手柄（浏览器已算好真实像素，零假设），
    // 退回用宿主发布的列宽变量推居中列右缘；量不到返回 0 —— 宁可不自动展开，也不猜。
    function capsuleContentRight(contentEl) {
      if (!contentEl || typeof contentEl.getBoundingClientRect !== 'function') return 0;
      const handle = contentEl.querySelector('[data-width-handle="right"]');
      if (handle && typeof handle.getBoundingClientRect === 'function') {
        const left = handle.getBoundingClientRect().left;
        if (left > 0) return left - CAPSULE_HOST_HANDLE_INSET;
      }
      const box = contentEl.getBoundingClientRect();
      if (!(box.right > box.left)) return 0;
      const cs = typeof getComputedStyle === 'function' ? getComputedStyle(contentEl) : null;
      const column = cs ? parseFloat(cs.getPropertyValue('--dsh-conversation-column-width')) : NaN;
      const user = cs ? parseFloat(cs.getPropertyValue('--dsh-chat-user-width')) : NaN;
      const width = Number.isFinite(user) && user > 0
        ? user
        : Number.isFinite(column) && column > 0
          ? Math.max(680, Math.min(column * 0.64, 920))
          : 0;
      return width > 0 ? (box.left + box.right) / 2 + width / 2 : 0;
    }

    function Capsule({ useProjection, sessionId, inputActions }) {
      // 右键引用/划选引用要往本会话输入框插内容：stash session-scope 自动注入的 inputActions。
      useEffect(() => stashInputActions(sessionId, inputActions), [sessionId, inputActions]);
      const enabled = usePref(PREF_KEYS.capsuleEnabled, true);
      const todos = (typeof useProjection === 'function' ? useProjection('todos') : null) ?? [];
      // 展开态按会话隔离：每个 sessionId 一个 key，A 会话点开不会让 B 会话跟着开。
      // 用 usePref 订阅 key，切会话（key 变）会自动重读该会话自己的值，不残留也不串台。
      const variantKey = sessionId ? `${PREF_KEYS.capsuleVariant}.${sessionId}` : PREF_KEYS.capsuleVariant;
      // 折叠态：'panel'（点击固定展开）| 'mini'（收起）。默认 'mini' = 一进来就是小胶囊。
      // 旧会话里残留的 'auto' 值按「未固定」解释 → 收起，无需迁移。
      const variant = usePref(variantKey, 'mini');
      const pinned = variant === 'panel';
      const [hovered, setHovered] = useState(false);
      // 悬浮开合延时：从胶囊移到面板要跨 8px 缝隙，立即 onMouseLeave 会让面板「一碰就消失」。
      // 开：立即展开；关：延时 200ms，期间指针进入面板（onMouseEnter）则取消关闭。
      const hoverTimerRef = useRef(null);
      const openHover = useCallback(() => {
        if (hoverTimerRef.current) { clearTimeout(hoverTimerRef.current); hoverTimerRef.current = null; }
        setHovered(true);
      }, []);
      const closeHover = useCallback(() => {
        if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = setTimeout(() => {
          setHovered(false);
          hoverTimerRef.current = null;
        }, 200);
      }, []);
      useEffect(() => () => { if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current); }, []);
      // 自己 append 到 body 的容器（fixed 浮层）：只用于 portal
      const boxRef = useRef(null);
      const [box, setBox] = useState(null);
      // 面板 id 用 useId：多会话视图并存时不会撞重复 id，aria-controls 指向确定
      const panelId = `${NS}-panel-${useId()}`;
      // 取消自动展开：展开只有两个来源——悬浮临时展开 / 点击固定展开。默认收起。
      const expanded = pinned || hovered;
      // 收起统一入口：Esc 与点击都走这里，保证两种手势都能真的清掉自动展开态。
      const collapse = useCallback(() => {
        setHovered(false);
        writePref(variantKey, 'mini');
      }, [variantKey]);
      // Esc 收起：文档级监听（焦点不在胶囊上时也要能收）；输入区内的 Esc 不拦。
      // 胶囊本身被关掉时不挂监听，免得任意一次 Esc 都去改记忆。
      useEffect(() => {
        if (!enabled || !expanded) return undefined;
        const onKey = (e) => {
          if (e.key !== 'Escape') return;
          const el = e.target;
          if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
          collapse();
        };
        document.addEventListener('keydown', onKey, true);
        return () => {
          document.removeEventListener('keydown', onKey, true);
        };
      }, [enabled, expanded, collapse]);

      // 面板宽度改由 CSS 固定 320px + max-width 兜底（胶囊已是浮层，不再按正文留白 clamp）。

      // ---------- 浮在「右栏开关图标」正下方（右上角）----------
      // 不挂进标题栏：宿主标题栏是 containment 容器，且我们要「悬浮展开不挤压正文」，
      // 所以把胶囊作为 fixed 浮层放到 document.body，右缘对齐右栏开关图标、垂直留 GAP。
      const hostRef = useRef(null); // utilities 槽里的占位，仅用来定位所属 header
      const [placed, setPlaced] = useState(false);
      const CAPSULE_FLOAT_GAP = 18; // 收起胶囊离图标底部的间距（用户要求离顶部留点空）

      const positionBox = useCallback(() => {
        const boxEl = boxRef.current;
        if (!boxEl || typeof window === 'undefined') return;
        const header = hostRef.current?.closest('header[data-window-drag]')
          || document.querySelector('header[data-window-drag]');
        let rightPx = 12;
        let topPx = 72;
        let anchor = null;
        if (header) {
          anchor = [...header.querySelectorAll('button')]
            .find((b) => /right sidebar|右侧栏|右栏/i.test(b.getAttribute('aria-label') || ''))
            || header.querySelector('[data-sidebar-right-expand],[data-sidebar-right-collapse]');
        }
        const ar = anchor && typeof anchor.getBoundingClientRect === 'function'
          ? anchor.getBoundingClientRect() : null;
        if (ar && (ar.width > 0 || ar.height > 0)) {
          rightPx = Math.max(0, Math.round((window.innerWidth || 0) - ar.right));
          topPx = Math.round(ar.bottom + CAPSULE_FLOAT_GAP);
        } else if (header && typeof header.getBoundingClientRect === 'function') {
          // 找不到右栏按钮时的兜底：贴「本窗格 header」右缘、header 下方。
          // 必须用 header 自身右缘换算（window.innerWidth - hr.right），绝不能写死 rightPx=12——
          // 分屏 / 分叉出多个会话窗格时，写死 12 会把胶囊拽到整个窗口最右侧，错误地落进另一个窗格。
          const hr = header.getBoundingClientRect();
          rightPx = Math.max(0, Math.round((window.innerWidth || 0) - hr.right + 12));
          topPx = Math.round(hr.bottom + CAPSULE_FLOAT_GAP);
        }
        boxEl.style.position = 'fixed';
        boxEl.style.top = `${topPx}px`;
        boxEl.style.right = `${rightPx}px`;
        boxEl.style.left = 'auto';
        boxEl.style.bottom = 'auto';
        boxEl.style.margin = '0';
        // 与左侧栏同级（页面级层级），不再用 2147482000 这种极高值：
        // 全屏压暗的模态框（宿主 dialog / 遮罩 z≈200+）必须能像压住左侧栏一样压住胶囊，
        // 否则设置页打开时胶囊会孤零零浮在最上层（用户 2026-11-16 明确要求）。
        boxEl.style.zIndex = '10';
      }, []);

      // 每次渲染保证 box 已挂到 body 并重新定位（渲染不频繁，开销可忽略）
      useEffect(() => {
        if (!hostRef.current) return;
        if (!boxRef.current) {
          boxRef.current = document.createElement('div');
          boxRef.current.className = `${NS}-capsule-box`;
          boxRef.current.setAttribute('data-cockpit-float', '');
        }
        if (boxRef.current.parentElement !== document.body) document.body.appendChild(boxRef.current);
        positionBox();
        setBox((prev) => (prev === boxRef.current ? prev : boxRef.current));
        setPlaced(true);
        // 胶囊挂载/重挂后，把侧栏已算好的对比度极性镜像过来（壁纸/主题变化时 applySidebarContrast 也会再调）。
        try { mirrorContrastToCapsule(); } catch (e) { /* ignore */ }
      });

      // 尺寸/位置变化时重定位：窗口 resize、根元素与 header 尺寸变化（侧栏开合会改 header 宽度）、
      // header 自身属性变动（右栏按钮可能移出/替换）。事件驱动，不做 rAF 轮询。
      useEffect(() => {
        if (!placed) return undefined;
        const onSync = () => positionBox();
        if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('resize', onSync);
        let ro = null;
        const header = hostRef.current?.closest('header[data-window-drag]')
          || document.querySelector('header[data-window-drag]');
        if (typeof ResizeObserver !== 'undefined') {
          ro = new ResizeObserver(onSync);
          try { if (document.documentElement) ro.observe(document.documentElement); } catch (_) { /* 忽略 */ }
          try { if (header) ro.observe(header); } catch (_) { /* 忽略 */ }
        }
        let mo = null;
        if (header && typeof MutationObserver !== 'undefined') {
          mo = new MutationObserver(onSync);
          mo.observe(header, { childList: true, attributes: true, attributeFilter: ['class', 'style'] });
        }
        const t = setTimeout(onSync, 120); // 首帧布局未稳定时补一次
        return () => {
          if (typeof window !== 'undefined' && window.removeEventListener) window.removeEventListener('resize', onSync);
          if (ro) ro.disconnect();
          if (mo) mo.disconnect();
          clearTimeout(t);
        };
      }, [placed, positionBox]);

      // 卸载时清掉我们 append 到 body 的容器
      useEffect(
        () => () => {
          if (boxRef.current) {
            boxRef.current.remove();
            boxRef.current = null;
          }
        },
        [],
      );

      // 空态整壳消失（官方 TodoPanel 同款语义：没有活内容就不占位）
      if (!enabled || todos.length === 0) return null;
      const total = todos.length;
      const done = todos.filter((x) => x.status === 'completed').length;
      const active = todos.find((x) => x.status === 'in_progress');
      const allDone = done === total;
      const togglePin = () => {
        // 点图标 = 在「固定展开」与「收起」间切换。悬浮时 pinned 仍为 false，
        // 所以第一次点击先「固定」（否则鼠标还悬着，一点就收，永远固定不上）。
        if (pinned) { collapse(); return; }
        writePref(variantKey, 'panel');
      };
      const count = h('span', { className: `${NS}-capsule-count` }, `${done}/${total}`);
      const StateIcon = active ? IconSpinner : allDone ? IconCheckCircle : IconListChecks;
      const capsule = h(
        'div',
        {
          className: `${NS}-capsule-anchor`,
          'data-expanded': expanded ? 'true' : undefined,
          onMouseEnter: openHover,
          onMouseLeave: closeHover,
        },
        h(
          'div',
          { className: `${NS}-capsule` },
          h(
            'button',
            {
              type: 'button',
              className: `${NS}-capsule-mini`,
              'data-state': active ? 'active' : allDone ? 'done' : 'idle',
              onClick: togglePin,
              'aria-expanded': expanded,
              'aria-controls': expanded ? panelId : undefined,
            },
            h(
              'span',
              { className: `${NS}-capsule-glyph` },
              h(StateIcon, {
                className: active ? `${NS}-capsule-spinner` : undefined,
                'data-glyph': 'state',
              }),
              h(IconMaximize, { 'data-glyph': 'expand' }),
            ),
            h(
              'span',
              { className: `${NS}-capsule-mini-text` },
              active ? active.content : allDone ? t('capsule.allDone') : t('capsule.noActive'),
            ),
            count,
          ),
        ),
        expanded
          ? h(
              'div',
              {
                id: panelId,
                className: `${NS}-capsule-panel`,
                role: 'group',
                'aria-label': t('capsule.title'),
                onMouseEnter: openHover,
                onMouseLeave: closeHover,
              },
              h(
                'div',
                { className: `${NS}-capsule-head` },
                h(IconListChecks, { className: `${NS}-capsule-head-icon` }),
                h('span', { className: `${NS}-capsule-head-title` }, t('capsule.title')),
                count,
              ),
              h(
                'ul',
                { className: `${NS}-capsule-list`, role: 'list' },
                todos.map((item, index) => {
                  const ItemIcon =
                    item.status === 'completed'
                      ? IconCheckCircle
                      : item.status === 'in_progress'
                        ? IconSpinner
                        : IconCircle;
                  return h(
                    'li',
                    {
                      key: `${item.content}#${index}`,
                      className: `${NS}-capsule-item`,
                      'data-status': item.status,
                    },
                    // listitem 的可访问名在 ARIA 里被禁止用 aria-label，改为视觉隐藏的状态文本
                    h(
                      'span',
                      { className: `${NS}-sr-only` },
                      t(STATUS_LABEL_KEY[item.status] ?? 'capsule.status.pending'),
                    ),
                    h(ItemIcon, {
                      size: 14,
                      className:
                        item.status === 'in_progress'
                          ? `${NS}-capsule-item-icon ${NS}-capsule-spinner`
                          : `${NS}-capsule-item-icon`,
                    }),
                    h('span', { className: `${NS}-capsule-item-text` }, item.content),
                  );
                }),
              ),
            )
          : null,
      );
      // 落位：第二行存在 → portal 过去；否则留在第一行（宿主只挂了一个 View 时）
      if (placed && box) {
        return h(
          'span',
          { ref: hostRef, className: `${NS}-capsule-anchor-host` },
          portal(capsule, box),
        );
      }
      return h(
        'span',
        { ref: hostRef, className: placed ? `${NS}-capsule-inline` : `${NS}-capsule-anchor-host` },
        capsule,
      );
    }
