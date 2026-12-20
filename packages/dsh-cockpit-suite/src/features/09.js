    // 会话切换订阅在 registerSlots(ctx, ...) 内注册（那里才有 ctx）；见 conv-search slot 之后。
    // 首屏就把样式注入 head：否则图标在「第一次点开前」是浏览器默认按钮样式（带方框，很丑），
    // 点开时才 ensureConvSearchStyle 才变正常——正是用户反馈的「默认下好丑，点击后正常」。
    ensureConvSearchStyle();

    // 色板是 portal 到 body 的二级浮层：把它登记成「弹层内部」，否则 usePopover 的
    // document 捕获阶段 pointerdown 会把点色板判成外部点击，先把会话菜单关掉。
    const tintPanelNode = { current: null };

    const tintPickerStore = {
      value: null, // { sessionId, rect }
      listeners: new Set(),
      open(v) { this.value = v; for (const fn of this.listeners) fn(); },
      close() { if (!this.value) return; this.value = null; for (const fn of this.listeners) fn(); },
      subscribe(fn) { this.listeners.add(fn); fn(); return () => { this.listeners.delete(fn); }; },
    },
      // 跨包显式钩子（方案 C）：色板 store 与触发点（rail 悬浮水滴 / nav 右键菜单项 / 下拉菜单行内按钮）
      // 可能分属不同包。挂到 window 让任何包都能开/关同一块色板、判同一个浮层节点，
      // 不再各自持有一份互不相通的 tintHoverMode / tintPanelNode。
      // 函数声明会提升，这里引用后面才定义的 schedule*/cancel*/openTintPicker 是安全的（调用时才求值）。
      _tintPickerHookReady = (() => {
        try {
          window.__dshCockpitTintPicker = tintPickerStore;
          window.__dshCockpitTintPanel = tintPanelNode;
          // 组件本体也登记：色板可能由别的包「挂载」（WorkspaceMenu 只当容器），
          // 必须与 store 同源，否则触发点写 A 的 store、B 的组件在等 B 的 store。
          window.__dshCockpitTintPickerComp = TintPicker;
          window.__dshCockpitTintHover = {
            open: (sessionId, el) => scheduleTintHoverOpen(sessionId, el),
            close: () => scheduleTintHoverClose(),
            cancel: () => cancelTintHoverTimers(),
            openNow: (sessionId, el) => { cancelTintHoverTimers(); tintHoverMode = false; openTintPicker(sessionId, el); },
          };
        } catch (_) { /* 非浏览器环境 */ }
      })();

    function openTintPicker(sessionId, anchorEl) {
      let rect = null;
      try {
        if (anchorEl && typeof anchorEl.getBoundingClientRect === 'function') rect = anchorEl.getBoundingClientRect();
      } catch { /* jsdom / 卸载中的节点 */ }
      tintPickerStore.open({ sessionId, rect });
    }

    // 悬停自动出色板（m01213）：短延时防扫过误触；鼠标移入色板保持，移出图标/色板后延时关。
    // tintHoverMode 只标记「由悬停打开」的色板，点开的不自动关（沿用点外部 / Esc 关闭）。
    const TINT_ICON_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/></svg>';

    let tintHoverOpenTimer = 0;

    let tintHoverCloseTimer = 0;

    let tintHoverMode = false;

    function cancelTintHoverTimers() {
      if (tintHoverOpenTimer) { clearTimeout(tintHoverOpenTimer); tintHoverOpenTimer = 0; }
      if (tintHoverCloseTimer) { clearTimeout(tintHoverCloseTimer); tintHoverCloseTimer = 0; }
    }

    function tintHoverKeep() {
      if (tintHoverCloseTimer) { clearTimeout(tintHoverCloseTimer); tintHoverCloseTimer = 0; }
    }

    function scheduleTintHoverOpen(sessionId, anchorEl) {
      tintHoverKeep();
      if (tintPickerStore.value && tintPickerStore.value.sessionId === sessionId) return;
      if (tintHoverOpenTimer) clearTimeout(tintHoverOpenTimer);
      tintHoverOpenTimer = setTimeout(() => {
        tintHoverOpenTimer = 0;
        tintHoverMode = true;
        openTintPicker(sessionId, anchorEl);
      }, 120);
    }

    function scheduleTintHoverClose() {
      if (tintHoverOpenTimer) { clearTimeout(tintHoverOpenTimer); tintHoverOpenTimer = 0; }
      if (!tintHoverMode || !tintPickerStore.value) return;
      if (tintHoverCloseTimer) clearTimeout(tintHoverCloseTimer);
      tintHoverCloseTimer = setTimeout(() => {
        tintHoverCloseTimer = 0;
        tintHoverMode = false;
        tintPickerStore.close();
      }, 200);
    }

    function useTintPicker() {
      const [target, setTarget] = useState(tintPickerStore.value);
      useEffect(() => tintPickerStore.subscribe(() => setTarget(tintPickerStore.value)), []);
      return target;
    }

    function TintSwatch({ color, active, label, onPick, onRemove }) {
      const css = tintCss(color);
      if (!css) return null;
      return h('span', { className: `${NS}-tint-swatch-wrap` },
        h('button', {
          type: 'button', className: `${NS}-tint-swatch`,
          style: { background: css },
          'data-active': active ? '1' : '0',
          'aria-label': label, title: label,
          onClick: onPick,
        }),
        onRemove
          ? h('button', {
              type: 'button', className: `${NS}-tint-swatch-del`,
              'aria-label': t('tint.remove'), title: t('tint.remove'),
              onClick: onRemove,
            }, '×')
          : null,
      );
    }

    function TintPickerBody({ sessionId, onClose }) {
      const map = usePref(PREF_KEYS.tintMap, {});
      const swatches = usePref(PREF_KEYS.tintSwatches, []);
      const current = map && typeof map === 'object' ? map[sessionId] : null;
      const [draft, setDraft] = useState(() => tintHex(current) || '#60a5fa');
      const valid = normalizeHex(draft);
      const presetItems = TINT_PRESETS.map((p) =>
        h(TintSwatch, {
          key: `p-${p.id}`, color: p.id,
          active: current === p.id, label: t(p.labelKey),
          onPick: () => { setSessionTint(sessionId, p.id); onClose(); },
        }),
      );
      const customItems = (Array.isArray(swatches) ? swatches : []).map((hex) =>
        h(TintSwatch, {
          key: `c-${hex}`, color: hex,
          active: normalizeHex(current) === hex, label: hex,
          onPick: () => { setSessionTint(sessionId, hex); onClose(); },
          onRemove: () => removeTintSwatch(hex),
        }),
      );
      return h('div', null,
        h('div', { className: `${NS}-tint-panel-title` }, h(IconTint, { size: 14 }), h('span', null, t('tint.title'))),
        h('div', { className: `${NS}-tint-label` }, t('tint.presets')),
        h('div', { className: `${NS}-tint-grid` }, presetItems),
        customItems.length ? h('div', { className: `${NS}-tint-label` }, t('tint.common')) : null,
        customItems.length ? h('div', { className: `${NS}-tint-grid` }, customItems) : null,
        h('div', { className: `${NS}-tint-label` }, t('tint.custom')),
        h('div', { className: `${NS}-tint-custom-row` },
          h('input', {
            type: 'color', className: `${NS}-tint-color-input`,
            value: valid || '#60a5fa', 'aria-label': t('tint.custom'),
            onChange: (e) => setDraft(e.target.value),
          }),
          h('input', {
            type: 'text', className: `${NS}-tint-hex`, value: draft,
            'aria-label': t('tint.hex'), spellCheck: false,
            onChange: (e) => setDraft(e.target.value),
          }),
          h('span', {
            className: `${NS}-tint-preview`,
            style: valid ? { background: valid } : undefined,
            'aria-label': t('tint.preview'),
          }),
        ),
        h('div', { className: `${NS}-tint-actions` },
          h('button', {
            type: 'button', className: `${NS}-tint-btn`, disabled: !valid,
            onClick: () => { setSessionTint(sessionId, valid); onClose(); },
          }, t('tint.apply')),
          h('button', {
            type: 'button', className: `${NS}-tint-btn`, disabled: !valid,
            onClick: () => { addTintSwatch(valid); setSessionTint(sessionId, valid); onClose(); },
          }, t('tint.setDefault')),
          h('button', {
            type: 'button', className: `${NS}-tint-btn`,
            onClick: () => { setSessionTint(sessionId, null); onClose(); },
          }, t('tint.clear')),
        ),
      );
    }

    /** 全局唯一色板：常驻挂在 WorkspaceMenu（root scope），portal 到 body，自己处理外部点击/Esc。 */

    function TintPicker() {
      const target = useTintPicker();
      const panelRef = useRef(null);
      useEffect(() => {
        if (!target) { tintPanelNode.current = null; return undefined; }
        tintPanelNode.current = panelRef.current;
        const onDown = (e) => {
          if (panelRef.current && panelRef.current.contains(e.target)) return;
          tintPickerStore.close();
        };
        const onKey = (e) => { if (e.key === 'Escape') tintPickerStore.close(); };
        document.addEventListener('pointerdown', onDown, true);
        document.addEventListener('keydown', onKey);
        return () => {
          if (tintPanelNode.current === panelRef.current) tintPanelNode.current = null;
          document.removeEventListener('pointerdown', onDown, true);
          document.removeEventListener('keydown', onKey);
        };
      }, [target]);
      // 色板打开即算一次文案守卫（首帧 + 稍后重试，等壁纸画布就绪），避免首屏一瞬发灰再翻色。
      useEffect(() => {
        if (!target) return undefined;
        let raf = 0; let t1 = 0; let t2 = 0;
        const run = () => { try { refreshTintPanelContrast(panelRef.current); } catch (e) { /* ignore */ } };
        if (typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(run); else setTimeout(run, 16);
        t1 = setTimeout(run, 220);
        t2 = setTimeout(run, 700);
        return () => {
          if (raf && typeof cancelAnimationFrame === 'function') { try { cancelAnimationFrame(raf); } catch (e) { /* ignore */ } }
          clearTimeout(t1); clearTimeout(t2);
        };
      }, [target]);
      if (!target) return null;
      const rect = target.rect || { left: 240, right: 240, top: 120, bottom: 140 };
      const vw = document.documentElement.clientWidth || 1024;
      const vh = document.documentElement.clientHeight || 768;
      const W = 236;
      const H = 280;
      const gap = 10; // 与左侧弹框拉开一点间距（m01953「贴太近了，加一点点间距」）
      // 色板贴在设色入口右侧、与其顶部对齐：鼠标水平平移即可进板选色（m01876），
      // 不再挂在入口下方或翻到上方、逼鼠标纵向拐弯。右侧放不下时翻到入口左侧。
      let left = rect.right + gap;
      if (left + W > vw - 8) left = Math.max(8, rect.left - gap - W);
      let top = Math.max(8, Math.min(rect.top, vh - 8 - H));
      return portal(
        h('div', {
          ref: panelRef, className: `${NS}-tint-panel`,
          style: { left, top }, role: 'dialog', 'aria-label': t('tint.title'),
          onMouseEnter: tintHoverKeep,
          onMouseLeave: scheduleTintHoverClose,
        }, h(TintPickerBody, {
          key: target.sessionId,
          sessionId: target.sessionId,
          onClose: () => tintPickerStore.close(),
        })),
        typeof document !== 'undefined' ? document.body : null,
      );
    }

    /** 官方 list/inline slot（sidebar.session.row.trailing）：原先在时间右侧画一枚彩色水滴标记。
     *  2026-11-19 用户改回「整行铺色」：底色改由 syncSidebarTint 直接铺到宿主行（见 -tinted-row/-glass-row），
     *  静止水滴不再常显（悬停仍可点取色，由 SidebarTintHoverDroplet 负责），故此处返回 null。 */

    function SidebarTintMarker({ sessionId }) {
      usePref(PREF_KEYS.sessionTint, true);
      usePref(PREF_KEYS.tintMap, {});
      return null;
    }

    /** 徽标的可读文案。count 含主会话本身（= 1 + 被并排会话数）。 */

    /** 「双列 + 数量」徽标（React hyperscript 版）：左侧栏行尾、会话下拉行内共用同一枚。 */

    /** 同一枚徽标（原生 DOM 版）：收起态悬浮浮层（纯 DOM 拼）复用。 */

    /** 会话并排索引（按全部已保存布局，与左栏 computeMirroredSessionIds 同源）：
     *  hidden = 被并排出去的子会话 id（菜单/浮层里要藏掉这些行）；
     *  counts = 主会话 id → 其名下被并排的子会话集合（主会话行据此画「双列+数量」徽标）。
     *  数据源 sidebarRight.openTabs 是跨会话的 tab 元数据清单，含未挂载的已保存布局。 */

    /** 官方 list/inline slot（sidebar.session.row.trailing）：这行主会话还在并排展示时，
     *  画一枚「双列」小图标 + 数量。纯展示，不可点；数量 = 主会话自己 + 被并排会话数（按会话去重），
     *  即「当前一共并排展示着几个会话」。 */

    /** 官方 list/inline slot（sidebar.session.row.leading）：主会话行自身空闲、但它名下并排组里
     *  任一会话正在运行 → 行首画一枚转圈，与自身 running 时的宿主指示视觉一致。
     *  自身若已有状态（running / warning / done）则由宿主自己渲染，这里不重复叠加。 */

    /** 官方 list slot（sidebar.workspaces.session.row.action）：鼠标悬停整行时，行操作区
     *  （⋯ + 快捷操作）最右侧再显示同一枚彩色水滴。静止态的水滴在 rowResting 里、悬停时整块
     *  rowResting 会被 rowActions 替换隐藏，所以这里补一枚；点击直接开全局色板设色。 */

    function SidebarTintHoverDroplet({ sessionId }) {
      const enabled = usePref(PREF_KEYS.sessionTint, true);
      const tintMap = usePref(PREF_KEYS.tintMap, {});
      if (!enabled || !sessionId) return null;
      const css = tintCss(tintMap[sessionId]);
      return h('button', {
        type: 'button',
        className: `${NS}-row-tint-marker ${NS}-row-tint-marker-hover`,
        style: css ? { '--dsh-cockpit-tint': css } : undefined,
        title: t('tint.set'),
        'aria-label': t('tint.set'),
        onPointerDown: (e) => e.stopPropagation(),
        onMouseEnter: (e) => scheduleTintHoverOpen(sessionId, e.currentTarget),
        onMouseLeave: scheduleTintHoverClose,
        onClick: (e) => {
          e.stopPropagation();
          cancelTintHoverTimers();
          tintHoverMode = false;
          openTintPicker(sessionId, e.currentTarget);
        },
      }, h(IconTint, { size: 15 }));
    }

    /** 官方 list slot：宿主会话右键菜单里的「设置底色」，先关宿主菜单再开全局色板。 */

    function SidebarTintMenuItem({ sessionId, useMenuOpenState, menuOpenState }) {
      const enabled = usePref(PREF_KEYS.sessionTint, true);
      const tintMap = usePref(PREF_KEYS.tintMap, {});
      const hook = typeof useMenuOpenState === 'function' ? useMenuOpenState
        : typeof menuOpenState === 'function' ? menuOpenState
          : () => [false, () => {}];
      const [, setMenuOpen] = hook();
      if (!enabled || !sessionId) return null;
      const css = tintCss(tintMap[sessionId]);
      return h('button', {
        type: 'button', role: 'menuitem', className: `${NS}-tint-menu-item`,
        style: css ? { '--dsh-cockpit-tint': css } : undefined,
        onMouseEnter: (e) => scheduleTintHoverOpen(sessionId, e.currentTarget),
        onMouseLeave: scheduleTintHoverClose,
        onClick: (e) => {
          cancelTintHoverTimers();
          tintHoverMode = false;
          const rect = e.currentTarget && e.currentTarget.getBoundingClientRect
            ? e.currentTarget.getBoundingClientRect() : null;
          try { setMenuOpen(false); } catch { /* 宿主菜单已关 */ }
          tintPickerStore.open({ sessionId, rect });
        },
      }, h(IconTint, { size: 16 }), h('span', null, t('tint.set')));
    }
