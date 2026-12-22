    // ---------- 文内 [图片N] 位置标记（conversation.input.dock 隐形观察者） ----------
    // 需求：发一段文案、在文中插入图片时，让文字与图片保持插入顺序。宿主原生把图片整体作为附件
    // 排在消息最前面（sendSession: content = [...uploaded, ...text]），无法真内联；故用纯文本标记
    // [图片N]：粘贴/拖入图片时在光标处插入标记，编号=该图在图片序列中的序号；删掉一张图，自动
    // 删除其标记并把后面的标记顺延重编号。图片仍保留在输入框上方缩略图栏。
    function imageMarkerWord() {
      let w = '';
      try { w = t('settings.imageMarkers.marker') || ''; } catch (e) { w = ''; }
      if (!w || w === 'settings.imageMarkers.marker') w = '图片{n}';
      return w.replace('{n}', '');
    }
    function imageMarkerText(n) {
      let tpl = '';
      try { tpl = t('settings.imageMarkers.marker') || ''; } catch (e) { tpl = ''; }
      if (!tpl || tpl === 'settings.imageMarkers.marker') tpl = '图片{n}';
      return '[' + tpl.replace('{n}', String(n)) + ']';
    }
    function imageMarkerRe() {
      const esc = imageMarkerWord().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp('\\[' + esc + '(\\d+)\\]', 'g');
    }
    function ImageMarkerObserver({ ctx, useInput, inputActions, sessionId, input: inputProp }) {
      if (typeof useInput !== 'function' || !inputActions || sessionId === undefined) return null;
      return h(ImageMarkerObserverInner, { ctx, useInput, inputActions, sessionId, inputProp });
    }
    function ImageMarkerObserverInner({ ctx, useInput, inputActions, sessionId, inputProp }) {
      const enabled = usePref(PREF_KEYS.imageMarkers, true);
      const snap = useInput((s) => s) || inputProp || null;
      const ids = snap && Array.isArray(snap.attachmentIds) ? snap.attachmentIds : EMPTY_IDS;
      const idsKey = ids.join('|');
      const prevImagesRef = useRef(null);

      useEffect(() => {
        const cv = getConversation(ctx);
        const images = [];
        if (cv && cv.draftAttachments && Array.isArray(ids)) {
          for (const id of ids) {
            const a = cv.draftAttachments.get(id);
            if (a && a.kind === 'image') images.push(id);
          }
        }
        if (!enabled) { prevImagesRef.current = null; return; }
        const prev = prevImagesRef.current;
        if (prev === null) {
          // 首次观察（挂载/刚开启）：建立基线，并清掉可能遗留的「恢复」抑制 id
          for (const id of images) suppressedMarkerIds.delete(id);
          prevImagesRef.current = images.slice();
          return;
        }
        const prevSet = new Set(prev);
        const nextSet = new Set(images);
        const added = images.filter((id) => !prevSet.has(id));
        const removed = prev.filter((id) => !nextSet.has(id));
        const realAdded = added.filter((id) => !suppressedMarkerIds.has(id));
        for (const id of added) suppressedMarkerIds.delete(id);
        prevImagesRef.current = images.slice();
        if (realAdded.length === 0 && removed.length === 0) return;

        try {
          if (realAdded.length > 0) {
            // 新增图片（正常为尾部追加）：在光标处依次插入 [图片N]
            for (const id of realAdded) {
              const n = images.indexOf(id) + 1;
              if (n <= 0) continue;
              const span = inputActions.captureInsertion();
              inputActions.insertText(imageMarkerText(n), span);
            }
          } else {
            // 删除图片：删除对应标记，并把其后的标记顺延重编号
            const mapping = prev.map((id) => (nextSet.has(id) ? images.indexOf(id) + 1 : null));
            const draft = snap && typeof snap.draft === 'string' ? snap.draft : '';
            if (!draft) return;
            const occs = snap && Array.isArray(snap.occurrences) ? snap.occurrences : [];
            const clipToDetect = (clipOff) => {
              let d = clipOff;
              for (const o of occs) {
                if (o && o.offset + o.length <= clipOff) d -= (String(o.clipboardText || '').length - 1);
              }
              return d;
            };
            const edits = [];
            const re = imageMarkerRe();
            let m;
            while ((m = re.exec(draft)) !== null) {
              const oldNum = parseInt(m[1], 10);
              if (!Number.isFinite(oldNum)) continue;
              const newNum = mapping[oldNum - 1];
              if (newNum === null || newNum === undefined) {
                edits.push({ clipStart: m.index, clipEnd: m.index + m[0].length, text: '' });
              } else if (newNum !== oldNum) {
                edits.push({ clipStart: m.index, clipEnd: m.index + m[0].length, text: imageMarkerText(newNum) });
              }
            }
            edits.sort((a, b) => b.clipStart - a.clipStart);
            for (const e of edits) {
              const ds = clipToDetect(e.clipStart);
              const span = { start: ds, end: ds + (e.clipEnd - e.clipStart), draftRev: inputActions.captureInsertion().draftRev };
              inputActions.insertText(e.text, span);
            }
          }
        } catch (err) {
          console.warn(LOG, 'image marker update failed:', err && err.message ? err.message : err);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [idsKey, enabled, sessionId]);

      return null;
    }
    // 页签菜单「移入回收站」开关：打开前先确认（该功能由第三方插件提供），
    // 确认后经宿主半 RPC 安装/启用插件；关闭则停用插件（不卸载）。
    // 仅渲染开关本体（胶囊），卡片外壳 / 简介 / 示例图由「增强插件」画廊负责。
    function SessionBinSwitch({ face }) {
      const value = usePref(PREF_KEYS.tabMenuDelete, false);
      const notify = (key) => { try { showTabToast(t(key)); } catch (e) { /* ignore */ } };
      const setProvider = (enable) => {
        let p;
        try {
          p = face && typeof face.tabMenuSetProvider === 'function' ? face.tabMenuSetProvider(enable) : Promise.resolve({ ok: false });
        } catch (e) { p = Promise.resolve({ ok: false }); }
        return Promise.resolve(p).then((r) => unwrapRemote(r) || {}).catch(() => ({}));
      };
      const getStatus = () => {
        try {
          if (!face || typeof face.tabMenuProviderStatus !== 'function') return Promise.resolve({});
          return Promise.resolve(face.tabMenuProviderStatus()).then((r) => unwrapRemote(r) || {}).catch(() => ({}));
        } catch (e) { return Promise.resolve({}); }
      };
      const onChange = (next) => {
        if (!next) {
          // 停用同样要二次确认：误点会让页签右键的「移入回收站」当场消失。
          showTabConfirm({
            title: t('settings.plugins.disableTitle'),
            desc: t('settings.plugins.disableDesc'),
            confirmText: t('settings.plugins.disableConfirm'),
            danger: false,
            onConfirm: () => {
              writePref(PREF_KEYS.tabMenuDelete, false);
              setProvider(false).then((r) => notify(r && r.ok === false ? 'tabMenu.settings.providerFailed' : 'tabMenu.settings.providerDisabled'));
            },
          });
          return;
        }
        if (!face || typeof face.tabMenuSetProvider !== 'function') {
          // 宿主还没重启：RPC 未就位，先不改开关，提示重启后再打开。
          notify('tabMenu.settings.providerRestart');
          return;
        }
        getStatus().then((st) => {
          if (st && st.installed) {
            // 已经装了：直接启用，不弹框
            if (st.enabled) { writePref(PREF_KEYS.tabMenuDelete, true); return; }
            setProvider(true).then((r) => {
              if (!r || r.ok !== true) { notify('tabMenu.settings.providerFailed'); return; }
              writePref(PREF_KEYS.tabMenuDelete, true);
              if (r.application === 'restart-required') notify('tabMenu.settings.providerRestart');
              else notify('tabMenu.settings.providerInstalled');
            });
            return;
          }
          // 没安装：弹框确认后再安装
          showTabConfirm({
            title: t('tabMenu.settings.providerTitle'),
            desc: t('tabMenu.settings.providerDesc'),
            confirmText: t('tabMenu.settings.providerConfirm'),
            danger: false,
            onConfirm: () => {
              setProvider(true).then((r) => {
                if (!r || r.ok !== true) { notify('tabMenu.settings.providerFailed'); return; }
                writePref(PREF_KEYS.tabMenuDelete, true);
                if (r.application === 'restart-required') notify('tabMenu.settings.providerRestart');
                else notify('tabMenu.settings.providerInstalled');
              });
            },
          });
        });
      };
      return h(Switch, { checked: value, label: t('tabMenu.settings.delete.title'), onChange });
    }
    /** 色号表里的值 → CSS 颜色：预设 id → 宿主色阶变量；自定义 #RRGGBB → 原样；脏值 → null。 */

    /** 只写 sessionId → 色号/hex 映射，key 用 id 绝不用标题（重命名/多会话同名都不串）。 */
    /** 监听宿主侧栏行增删与选中变化，120ms 去抖后重新铺色；挂载点与 installMirrorRowSync 同处。 */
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
