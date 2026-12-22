
    // ============ 设置页：导航开关（可独立安装时显示） ============
    function pageTitle() {
      return t('settings.nav') + ' · ' + (t('settings.navToggle.title') || 'Navigation');
    }
    function Switch({ checked, onChange, label, disabled }) {
      return h('button', {
        className: `${NS}-switch`, role: 'switch', 'aria-checked': checked, 'aria-label': label,
        disabled: disabled ? 'disabled' : undefined,
        onClick: () => { if (!disabled) onChange(!checked); },
      });
    }
    function NavToggleRow({ titleKey, descKey, prefKey, fallback }) {
      const val = usePref(prefKey, fallback);
      return h('div', { className: `${NS}-set-row` },
        h('div', { className: `${NS}-set-row-main` },
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          h('div', { className: `${NS}-set-row-desc` }, t(descKey)),
        ),
        h(Switch, { checked: !!val, onChange: (v) => writePref(prefKey, v), label: t(titleKey) }),
      );
    }
    // contentAlign 是枚举（default/left），不能用布尔 Switch，否则写入 true 后 readContentAlign 读不到
    function ContentAlignRow() {
      const val = usePref(PREF_KEYS.contentAlign, 'default');
      const isLeft = val === 'left';
      return h('div', { className: `${NS}-set-row` },
        h('div', { className: `${NS}-set-row-main` },
          h('div', { className: `${NS}-set-row-title` }, t('settings.contentAlign.title')),
          h('div', { className: `${NS}-set-row-desc` }, t('settings.contentAlign.desc')),
        ),
        h(Switch, { checked: isLeft, onChange: (v) => writePref(PREF_KEYS.contentAlign, v ? 'left' : 'default'), label: t('settings.contentAlign.title') }),
      );
    }

    // ============ 运行中动效（独立装 nav 时自绘 spinner） ============
    // 外观 CSS（10 档 + 预览卡）在 core 基础 STYLE_TEXT 里，独立装 nav 会随 core 依赖一起注入；
    // 这里只补三件事：根元素 data-dsk-spin 开关、设置行、把自绘 spinner 插进左侧会话行。
    const SPIN_ATTR = 'data-dsk-spin';
    const SPIN_KEYS = ['dual', 'ring', 'halo', 'orig', 'beads', 'gap', 'comet', 'breath', 'sweep', 'pulse'];
    const SPIN_DEFAULT = 'dual';
    const SPIN_OPTIONS = [
      { id: 'dual', labelKey: 'settings.spin.dual' },
      { id: 'ring', labelKey: 'settings.spin.ring' },
      { id: 'halo', labelKey: 'settings.spin.halo' },
      { id: 'orig', labelKey: 'settings.spin.orig' },
      { id: 'beads', labelKey: 'settings.spin.beads' },
      { id: 'gap', labelKey: 'settings.spin.gap' },
      { id: 'comet', labelKey: 'settings.spin.comet' },
      { id: 'breath', labelKey: 'settings.spin.breath' },
      { id: 'sweep', labelKey: 'settings.spin.sweep' },
      { id: 'pulse', labelKey: 'settings.spin.pulse' },
    ];
    function currentSpinStyle() {
      const v = readPref(PREF_KEYS.spinStyle, SPIN_DEFAULT);
      return SPIN_KEYS.includes(v) ? v : SPIN_DEFAULT;
    }
    function syncSpinStyle() {
      if (typeof document === 'undefined') return;
      try { document.documentElement.setAttribute(SPIN_ATTR, currentSpinStyle()); } catch (e) { /* ignore */ }
    }

    // 宿主侧栏「进行中」状态点是 span 结构（不是 svg），改不了它的形状；
    // 独立装 nav 时在同一个图标位插入自绘 svg，并把宿主那个 span 藏掉。
    const SPIN_HOST_ATTR = 'data-dsh-cockpit-spin-host';
    const LIVE_SPIN_CLS = `${NS}-nav-live-spin`;
    const LIVE_SPIN_STYLE_ID = `${NS}-nav-live-spin`;
    function ensureLiveSpinStyle() {
      if (typeof document === 'undefined' || !document.head) return;
      let el = document.getElementById(LIVE_SPIN_STYLE_ID);
      if (!el) {
        el = document.createElement('style');
        el.id = LIVE_SPIN_STYLE_ID;
        document.head.appendChild(el);
      }
      const css = `[${SPIN_HOST_ATTR}="1"]{display:none!important}`;
      if (el.textContent !== css) el.textContent = css;
    }
    function spinParts() {
      return [
        { tag: 'circle', attrs: { cx: 12, cy: 12, r: 9, className: `${NS}-spin-track` } },
        { tag: 'path', attrs: { d: 'M21 12a9 9 0 0 0-9-9', className: `${NS}-spin-arc` } },
        { tag: 'circle', attrs: { cx: 12, cy: 12, r: 6, fill: 'currentColor', stroke: 'none', className: `${NS}-spin-dot` } },
      ];
    }
    function IconSpinner(props) {
      return h(StrokeIcon, props, ...spinParts().map((p) => h(p.tag, p.attrs)));
    }
    function spinInnerHtml() {
      return spinParts()
        .map((p) => `<${p.tag} ${Object.entries(p.attrs)
          .map(([k, v]) => (k === 'className' ? `class="${v}"` : `${k}="${v}"`))
          .join(' ')}></${p.tag}>`)
        .join('');
    }
    function syncSessionSpinners() {
      if (typeof document === 'undefined') return;
      const rows = document.querySelectorAll('[data-row-key^="session:"]');
      for (const row of rows) {
        const host = row.querySelector('[data-state="ongoing"]');
        const live = row.querySelector(`.${LIVE_SPIN_CLS}`);
        if (!host) {
          if (live) live.remove();
          continue;
        }
        if (!live) {
          const el = document.createElement('span');
          el.className = `${NS}-row-status ${LIVE_SPIN_CLS}`;
          el.setAttribute('aria-hidden', 'true');
          el.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="${NS}-row-spin">${spinInnerHtml()}</svg>`;
          if (host.parentNode) host.parentNode.insertBefore(el, host);
        }
        if (host.getAttribute(SPIN_HOST_ATTR) !== '1') host.setAttribute(SPIN_HOST_ATTR, '1');
      }
    }
    function installSessionSpinnerSync() {
      if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return () => {};
      let timer = null;
      const schedule = () => {
        if (timer) return;
        timer = setTimeout(() => { timer = null; syncSessionSpinners(); }, 120);
      };
      const obs = new MutationObserver(schedule);
      try {
        obs.observe(document.body, {
          childList: true, subtree: true,
          attributes: true, attributeFilter: ['data-state', 'data-row-key'],
        });
      } catch (e) { /* ignore */ }
      syncSessionSpinners();
      return () => {
        try { obs.disconnect(); } catch (e) { /* ignore */ }
        if (timer) { clearTimeout(timer); timer = null; }
      };
    }

    // 运行中动效选择：一排预览卡片（data-spin-preview 复用 core 里同一套样式变量）
    function SpinStyleRow() {
      const raw = usePref(PREF_KEYS.spinStyle, SPIN_DEFAULT);
      const value = SPIN_KEYS.includes(raw) ? raw : SPIN_DEFAULT;
      return h('div', { className: `${NS}-set-row ${NS}-set-row-col` },
        h('div', { style: { minWidth: 0 } },
          h('div', { className: `${NS}-set-row-title` }, t('settings.spin.title')),
          h('div', { className: `${NS}-set-row-desc` }, t('settings.spin.desc')),
        ),
        h('div', { className: `${NS}-set-spin-cards`, role: 'group', 'aria-label': t('settings.spin.title') },
          SPIN_OPTIONS.map((opt) =>
            h('button', {
              key: opt.id, type: 'button',
              className: `${NS}-set-spin-card`,
              'aria-pressed': value === opt.id ? 'true' : 'false',
              onClick: () => writePref(PREF_KEYS.spinStyle, opt.id),
            },
              h('span', { className: `${NS}-set-spin-preview`, 'data-spin-preview': opt.id },
                h(IconSpinner, { size: 30 })),
              h('span', { className: `${NS}-set-spin-card-label` }, t(opt.labelKey)),
            ),
          ),
        ),
      );
    }

    // 激活页签样式：外观 CSS 也在 core 基础样式里；页签栏渲染器目前仍在 suite，
    // 独立装 nav 时没有可套的页签栏，所以这里只同步根属性（页签栏并入 nav 后自动生效）。
    const TAB_ATTR = 'data-dsk-tab';
    const TAB_KEYS = ['glass', 'glass-thin', 'pill', 'underline', 'outline', 'solid', 'top'];
    const TAB_DEFAULT = 'glass';
    function currentTabStyle() {
      const v = readPref(PREF_KEYS.themeTabStyle, TAB_DEFAULT);
      return TAB_KEYS.includes(v) ? v : TAB_DEFAULT;
    }
    function syncTabStyle() {
      if (typeof document === 'undefined') return;
      try { document.documentElement.setAttribute(TAB_ATTR, currentTabStyle()); } catch (e) { /* ignore */ }
    }
    // 设置项注册到 core.Sections（suite 聚合页与独立页共用同一份渲染逻辑）。
    // nav tab 的 16 项按原始 3 个 sec 拆成 3 个 Section，每项走 core.Rows 组件原样渲染，
    // 保证「装 suite 行为字节级不变 / 独立装原样展示」。动态状态（tabBarOn/tintStrengthVal 等）
    // 在 Component 内用 usePref 读取，不依赖 suite SettingsPage 的局部 state。
    function NavModeSection({ hidden, 'data-sec-key': secKey }) {
      const tabBarOn = usePref(PREF_KEYS.tabBar, false);
      const tabBarMax = clampNum(usePref(PREF_KEYS.tabBarMax, 30), 1, 100, 30);
      const tabBarMinW = clampNum(usePref(PREF_KEYS.tabBarMinW, 96), 48, 200, 96);
      const tabStyle = usePref(PREF_KEYS.themeTabStyle, 'glass');
      const tabStyleVal = Rows.TAB_STYLE_OPTIONS.some((o) => o.id === tabStyle) ? tabStyle : 'glass';
      return h(Rows.Section, { labelKey: secKey, hidden },
        h(Rows.ToggleRow, {
          titleKey: 'settings.navToggle.title', descKey: 'settings.navToggle.desc',
          prefKey: PREF_KEYS.navEnabled, fallback: true, onToggle: (next) => setNavMaster('nav', next),
        }),
        h(Rows.ToggleRow, {
          titleKey: 'settings.railNav.title', descKey: 'settings.railNav.desc',
          prefKey: PREF_KEYS.railNav, fallback: false, onToggle: (next) => setNavMaster('rail', next),
        }),
        h(Rows.ToggleRow, {
          key: 'set-railflyout', titleKey: 'settings.railFlyout.title', descKey: 'settings.railFlyout.desc',
          prefKey: PREF_KEYS.railFlyout, fallback: document.documentElement.dataset.platform === 'darwin' ? false : true,
        }),
        h(Rows.ToggleRow, {
          titleKey: 'settings.tabBar.title', descKey: 'settings.tabBar.desc',
          prefKey: PREF_KEYS.tabBar, fallback: false, onToggle: (next) => setNavMaster('tab', next),
        }),
        h(Rows.ArNumRow, {
          titleKey: 'settings.tabBarMax.title', descKey: 'settings.tabBarMax.desc',
          value: tabBarMax, min: 1, max: 100, unitKey: 'settings.tabBarMax.unit',
          onCommit: (v) => writePref(PREF_KEYS.tabBarMax, v), disabled: !tabBarOn, child: true,
        }),
        h(Rows.ArNumRow, {
          titleKey: 'settings.tabBarMinW.title', descKey: 'settings.tabBarMinW.desc',
          value: tabBarMinW, min: 48, max: 200, unitKey: 'settings.tabBarMinW.unit',
          onCommit: (v) => writePref(PREF_KEYS.tabBarMinW, v), disabled: !tabBarOn, child: true,
        }),
        h(Rows.TabStyleCards, {
          titleKey: 'settings.tabStyle.title', descKey: 'settings.tabStyle.desc',
          value: tabStyleVal, options: Rows.TAB_STYLE_OPTIONS,
          onChange: (v) => writePref(PREF_KEYS.themeTabStyle, v), disabled: !tabBarOn, child: true,
        }),
      );
    }
    function NavTintSection({ hidden, 'data-sec-key': secKey }) {
      const sessionTintOn = usePref(PREF_KEYS.sessionTint, true);
      const tintStrengthVal = clampNum(usePref(PREF_KEYS.tintStrength, 16), 6, 40, 16);
      const spinStyle = usePref(PREF_KEYS.spinStyle, 'dual');
      const spinStyleVal = Rows.SPIN_STYLE_OPTIONS.some((o) => o.id === spinStyle) ? spinStyle : 'dual';
      return h(Rows.Section, { labelKey: secKey, hidden },
        h(Rows.ToggleRow, {
          titleKey: 'tint.settings.title', descKey: 'tint.settings.desc',
          prefKey: PREF_KEYS.sessionTint, fallback: true,
        }),
        h(Rows.SliderRow, {
          titleKey: 'tint.strength.title', descKey: 'tint.strength.desc',
          stops: [8, 12, 16, 20, 24, 28, 32].map((v) => ({ id: 'a' + v, value: v, labelKey: v + '%' })),
          value: tintStrengthVal, defaultValue: 16, child: true, disabled: !sessionTintOn,
          onChange: (val) => writePref(PREF_KEYS.tintStrength, val),
        }),
        h(Rows.ToggleRow, {
          titleKey: 'tint.glass.title', descKey: 'tint.glass.desc',
          prefKey: PREF_KEYS.tintActiveGlass, fallback: true, disabledBy: PREF_KEYS.sessionTint,
        }),
        h(Rows.ToggleRow, {
          titleKey: 'tint.nav.title', descKey: 'tint.nav.desc',
          prefKey: PREF_KEYS.navTint, fallback: true,
        }),
        h(Rows.SpinStyleRow, {
          titleKey: 'settings.spin.title', descKey: 'settings.spin.desc',
          value: spinStyleVal, options: Rows.SPIN_STYLE_OPTIONS,
          onChange: (v) => writePref(PREF_KEYS.spinStyle, v),
        }),
      );
    }
    function NavArrowsSection({ hidden, 'data-sec-key': secKey }) {
      return h(Rows.Section, { labelKey: secKey, hidden },
        h(Rows.ToggleRow, {
          titleKey: 'settings.navArrows.title', descKey: 'settings.navArrows.desc',
          prefKey: PREF_KEYS.navArrows, fallback: true,
        }),
        h(Rows.ChipMaterialRow, {
          titleKey: 'settings.chip.navArrow', descKey: 'settings.chip.navArrow.desc',
          prefKey: PREF_KEYS.themeNavArrowChip, child: true,
        }),
        h(Rows.ToggleRow, {
          titleKey: 'settings.navHistory.title', descKey: 'settings.navHistory.desc',
          prefKey: PREF_KEYS.navHistory, fallback: true, descClamp: true,
        }),
        h(Rows.ToggleRow, {
          titleKey: 'settings.navKeyHistory.title', descKey: 'settings.navKeyHistory.desc',
          prefKey: PREF_KEYS.navKeyHistory, fallback: true, descClamp: true,
        }),
        h(Rows.SelectRow, {
          titleKey: 'settings.contentAlign.title', descKey: 'settings.contentAlign.desc',
        }),
      );
    }
    function registerNavSections() {
      if (!Sections || typeof Sections.register !== 'function') return;
      Sections.register('nav.sec.mode', {
        tab: 'nav', pkg: 'nav', order: 1, labelKey: 'settings.sec.navMode', Component: NavModeSection,
      });
      Sections.register('nav.sec.tint', {
        tab: 'nav', pkg: 'nav', order: 2, labelKey: 'settings.sec.tint', Component: NavTintSection,
      });
      Sections.register('nav.sec.arrows', {
        tab: 'nav', pkg: 'nav', order: 3, labelKey: 'settings.sec.navArrows', Component: NavArrowsSection,
      });
      // 镜像分身节：原 suite/31.js enhance 硬编码节归位到 nav 包。
      // 行 prefKey/fallback/descClamp/disabledBy/child 与原逐项一致；独立页 tab 与 enhance 共用。
      Sections.register('nav.sec.mirror', {
        tab: ['nav', 'enhance'], pkg: 'nav', order: 6, labelKey: 'settings.sec.mirror',
        rows: [
          { id: 'set-mirror', titleKey: 'mirror.settings.title', descKey: 'mirror.settings.desc', descClamp: true, prefKey: PREF_KEYS.mirrorEnabled, fallback: true },
          { id: 'set-mirror-instant', titleKey: 'mirror.settings.instant.title', descKey: 'mirror.settings.instant.desc', descClamp: true, prefKey: PREF_KEYS.mirrorInstant, fallback: true, disabledBy: PREF_KEYS.mirrorEnabled, child: true },
        ],
      });
    }
    function NavPage() {
      const sections = Rows && typeof Rows.renderSections === 'function'
        ? Rows.renderSections('nav', Sections, Rows)
        : [];
      return h('div', { className: `${NS}-nav-page`, style: { padding: '16px 20px' } },
        h('div', { className: `${NS}-set-group-title`, style: { fontWeight: 600, marginBottom: 10 } }, pageTitle()),
        sections,
      );
    }

    // 子包认领 head slot：优先用 core 的幂等 API（globalThis Set 去重），
    // 旧 core 无此 API 时退回直接调 thunk（过渡态兼容）。
    function claimSlot(ctx, id, registerThunk, owner) {
      try {
        const core = window.__dshCockpitCore;
        if (core && typeof core.claimHeadSlot === 'function') {
          return core.claimHeadSlot(ctx, id, registerThunk, owner);
        }
      } catch (_) { /* ignore */ }
      try { registerThunk(); return true; }
      catch (e) { console.warn(LOG, 'claimSlot fallback failed:', id, e && e.message ? e.message : e); return false; }
    }

    // 跨包 provider 注册（方案 C）：WorkspaceMenu / 下拉菜单从 window 读 TintPicker。
    // 独立装 nav 时由这里提供；装 suite 时 suite/tail.js:6 仍会注册它自己的那份
    // （同一组件名、同值覆盖幂等），且 suite 后求值 → 最终指向 suite 的闭包，行为不变。
    try {
      if (typeof window !== 'undefined') {
        if (typeof TintPicker === 'function') window.__dshCockpitTintPickerComp = TintPicker;
        window.dispatchEvent(new Event('dsh-cockpit:providers'));
      }
    } catch (e) { console.warn(LOG, 'tint provider register failed', e); }

    // ============ 装配：启动底色/对齐 DOM 同步 + 设置页 ============
    let syncStarted = false;
    function startNavSyncs(ctx) {
      if (syncStarted) return;
      syncStarted = true;
      try { installStyles && installStyles(); } catch (e) { /* ignore */ }
      try { installSidebarTintSync && installSidebarTintSync(); } catch (e) { console.warn(LOG, 'installSidebarTintSync failed', e); }
      try { syncTintRows && syncTintRows(); } catch (e) { /* ignore */ }
      try { syncContentAlign && syncContentAlign(); } catch (e) { /* ignore */ }
      try { syncSpinStyle && syncSpinStyle(); } catch (e) { /* ignore */ }
      try { syncTabStyle && syncTabStyle(); } catch (e) { /* ignore */ }
      try { ensureLiveSpinStyle && ensureLiveSpinStyle(); } catch (e) { /* ignore */ }
      try { installSessionSpinnerSync && installSessionSpinnerSync(); } catch (e) { /* ignore */ }
      // 切档即时重挂根属性（外观由 CSS 变量切，不需要重建 DOM）
      try { subPref(() => { try { syncSpinStyle(); } catch (_) {} }); } catch (e) { /* ignore */ }
      // 会话切换/数据变更时再同步一次（face + viewSessionStore 可用时）
      try {
        const core = window.__dshCockpitCore;
        if (core && core.viewSessionStore && typeof core.viewSessionStore.subscribe === 'function') {
          ctx.effect(() => core.viewSessionStore.subscribe(() => {
            try { syncTintRows && syncTintRows(); syncContentAlign && syncContentAlign(); } catch (_) {}
          }), 'dsh-cockpit-nav: session sync');
        }
      } catch (e) { /* ignore */ }
    }

    // 独立安装时的 3 个 head slot（照 suite/features/40.js registerSlots 前 3 项）。
    // 装 suite 时由 40.js 统一注册，这里让位不调用；本轮调用点仍在让位检查之后。
    // 依赖符号：ctx/face/sources/sessionId/useSessionStatus/inputActions 均在 factory 作用域可用。
    // 标题栏工作区名要拿到数据：照 suite/40.js:2091-2101 抓官方 sessions/workspaces list，
    // 拿不到再回落 host 半 face.map()（store.load(face)）。sources 空对象会让工作区名渲染不出来。
    function registerNavHeadSlots(ctx) {
      const sources = {};
      const grab = (name) => {
        try {
          const svc = ctx.get ? ctx.get(name) : ctx[name];
          if (svc && svc.list && typeof svc.list.getSnapshot === 'function') sources[name] = svc.list;
        } catch (_) { /* 未注入跳过 */ }
      };
      grab('sessions');
      grab('workspaces');
      // 官方 store 拿不到才首次拉 host 半（照 suite/40.js:2182）。face 惰性补：
      // bindCore 时 core 的 state sync 可能尚未挂好，这里再取一次最新值。
      if (!sources.sessions || !sources.workspaces) {
        try {
          const core = window.__dshCockpitCore;
          face = (core && core.face) || window.__dshCockpitCoreFace || face;
          if (face) store.load(face);
        } catch (_) { /* ignore */ }
      }
      // 1. 会话标题左侧：文件夹图标 → 工作区下拉
      try {
        claimSlot(ctx, `${NS}-workspace-menu`, () => {
          const dispose = ctx.slots.inject('conversation.header.leading', () =>
            ctx.slots.register(
              { name: 'conversation.header.leading', id: `${NS}-workspace-menu` },
              (props) => h(WorkspaceMenu, { ctx, face, sources, ...(props ?? {}) }),
            ),
          );
          ctx.effect(() => dispose, 'dsh-cockpit-nav: workspace menu slot');
        }, 'nav');
      } catch (e) { console.warn(LOG, 'workspace menu slot failed', e); }
      // 2. 会话标题尾部第一个：... 图标 → 本工作区会话下拉
      try {
        claimSlot(ctx, `${NS}-session-menu`, () => {
          const dispose = ctx.slots.inject('conversation.session.header.actions', () =>
            ctx.slots.register(
              {
                name: 'conversation.session.header.actions',
                id: `${NS}-session-menu`,
                order: -1,
                inject: (sessionId) => ({ sessionId }),
              },
              (props) => h(SessionMenu, {
                ctx,
                face,
                sources,
                sessionId: props && props.sessionId,
                useSessionStatus: props && props.useSessionStatus,
                inputActions: props && props.inputActions,
              }),
            ),
          );
          ctx.effect(() => dispose, 'dsh-cockpit-nav: session menu slot');
        }, 'nav');
      } catch (e) { console.warn(LOG, 'session menu slot failed', e); }
      // 2b. 标题栏次要项收起：「智能体团队 / 标准模式」→ 竖向下拉按钮
      try {
        claimSlot(ctx, `${NS}-header-extras`, () => {
          const dispose = ctx.slots.inject('conversation.session.header.actions', () =>
            ctx.slots.register(
              {
                name: 'conversation.session.header.actions',
                id: `${NS}-header-extras`,
                order: 0,
                label: 'Cockpit header extras',
              },
              () => h(HeaderExtras, { ctx }),
            ),
          );
          ctx.effect(() => dispose, 'dsh-cockpit-nav: header extras slot');
        }, 'nav');
      } catch (e) { console.warn(LOG, 'header extras slot failed', e); }
      // 3. 会话底色：会话标题右侧水滴标记（照 suite/features/40.js:341-376）
      // 装 suite 时由 40.js 注册；此处 claimSlot + 让位检查确保不重复。
      try {
        claimSlot(ctx, `${NS}-tint-marker`, () => {
          const dispose = ctx.slots.inject('sidebar.session.row.trailing', () =>
            ctx.slots.register(
              { name: 'sidebar.session.row.trailing', id: `${NS}-tint-marker`, order: 50 },
              (props) => h(SidebarTintMarker, { sessionId: props && props.sessionId }),
            ),
          );
          ctx.effect(() => dispose, 'dsh-cockpit-nav: sidebar tint marker slot');
        }, 'nav');
      } catch (e) { console.warn(LOG, 'sidebar tint marker slot failed', e); }
      // 4. 悬停水滴（侧栏工作区会话行操作区）
      try {
        claimSlot(ctx, `${NS}-tint-hover-droplet`, () => {
          const dispose = ctx.slots.inject('sidebar.workspaces.session.row.action', () =>
            ctx.slots.register(
              { name: 'sidebar.workspaces.session.row.action', id: `${NS}-tint-hover-droplet`, order: 900 },
              (props) => h(SidebarTintHoverDroplet, { sessionId: props && props.sessionId }),
            ),
          );
          ctx.effect(() => dispose, 'dsh-cockpit-nav: sidebar tint hover droplet slot');
        }, 'nav');
      } catch (e) { console.warn(LOG, 'sidebar tint hover droplet slot failed', e); }
      // 5. 侧栏会话右键菜单「设置底色」
      try {
        claimSlot(ctx, `${NS}-tint-set`, () => {
          const dispose = ctx.slots.inject('sidebar.workspaces.session.menu.item', () =>
            ctx.slots.register(
              { name: 'sidebar.workspaces.session.menu.item', id: `${NS}-tint-set`, order: 500 },
              (props) => h(SidebarTintMenuItem, {
                sessionId: props && props.sessionId,
                useMenuOpenState: props && props.useMenuOpenState,
                menuOpenState: props && props.menuOpenState,
              }),
            ),
          );
          ctx.effect(() => dispose, 'dsh-cockpit-nav: sidebar tint menu item slot');
        }, 'nav');
      } catch (e) { console.warn(LOG, 'sidebar tint menu item slot failed', e); }
    }

    function register(ctx) {
      // 先注册设置项数据（无条件，装 suite 时也注册，为聚合页共用渲染铺路）。
      registerNavSections();
      // 聚合包在场就让位（聚合包 features/40.js 已装配全部 nav）
      // 判据优先读 boot payload：__DSH_BOOT__.entries 在客户端启动时就列全已安装插件，
      // 与 bundle 加载顺序无关（子包 apply 常早于 suite 的 bundle 求值，只读全局标志会漏判）。
      const suiteInstalled = () => {
        try {
          const l = window.__DSH_BOOT__ && window.__DSH_BOOT__.entries;
          if (Array.isArray(l) && l.some((e) => e === 'dsh-cockpit-suite' || (e && e.id === 'dsh-cockpit-suite'))) return true;
        } catch (_) { /* ignore */ }
        return !!window.__dshCockpitSuitePresent;
      };
      try {
        // 只用 boot entries / suitePresent 判聚合包在场。core 也提供 cockpitExtensions service，
        // 用它当判据会在「独立装 core+nav」时误判 suite 在场，导致跳过全部导航 slot 注册。
        if (suiteInstalled()) {
          console.info(LOG, '聚合包已提供导航装配，跳过独立注册');
          return;
        }
      } catch (e) { /* 独立安装，继续 */ }
      startNavSyncs(ctx);
      registerNavHeadSlots(ctx);
      // 收起态悬浮浮层（工作区/会话快切）：从 rail 物理搬入 nav，独立装 nav 时生效。
      try {
        const flySources = {};
        const grabFly = (name) => {
          try {
            const svc = ctx.get ? ctx.get(name) : ctx[name];
            if (svc && svc.list && typeof svc.list.getSnapshot === 'function') flySources[name] = svc.list;
          } catch (_) { /* 未注入跳过 */ }
        };
        grabFly('sessions');
        grabFly('workspaces');
        installNavFlyout(ctx, flySources);
      } catch (e) {
        console.warn(LOG, 'flyout: setup failed:', e && e.message ? e.message : e);
      }
      // 标签页分组（SessionTabBar）：独立装 nav 时也要可用。sources 用 {} 空对象
      // （如 40.js:2091），组件内 useSourceSnapshot(undefined) 走 store 兜底。
      // installSessionTabBar 是纯 DOM 注入（不占 slot），颜色钩子调用点全在 try/catch 内。
      try {
        const tabSources = {};
        const grabTab = (name) => {
          try {
            const svc = ctx.get ? ctx.get(name) : ctx[name];
            if (svc && svc.list && typeof svc.list.getSnapshot === 'function') tabSources[name] = svc.list;
          } catch (_) { /* 未注入跳过 */ }
        };
        grabTab('sessions');
        grabTab('workspaces');
        installSessionTabBar(ctx, tabSources);
      } catch (e) {
        console.warn(LOG, 'tabbar: setup failed:', e && e.message ? e.message : e);
      }
      // 设置页
      try {
        const dispose = ctx.slots.inject('settings.section', () =>
          ctx.slots.register(
            { name: 'settings.section', id: 'dsh-cockpit-nav', order: 163, label: () => pageTitle() },
            () => h(NavPage),
          ),
        );
        ctx.effect(() => dispose, 'dsh-cockpit-nav: settings slot');
      } catch (e) {
        console.warn(LOG, 'register settings.section failed:', e && e.message ? e.message : e);
      }
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        let started = false;
        const tryStart = () => {
          if (started) return true;
          const core = window.__dshCockpitCore;
          if (!core || typeof core.h !== 'function' || !core.NS) return false;
          bindCore(core);
          started = true;
          try { register(ctx); } catch (e) { console.warn(LOG, 'start failed:', e && e.message ? e.message : e); }
          return true;
        };
        if (!tryStart()) {
          let n = 0;
          const id = setInterval(() => { if (tryStart() || ++n > 60) clearInterval(id); }, 250);
          try { ctx.effect(() => () => clearInterval(id), 'dsh-cockpit-nav: wait core'); } catch (e) { /* ignore */ }
        }
      },
    };
  },
});
