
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
    // 设置项数据注册到 core.Sections（suite 聚合页与独立页共用同一份渲染逻辑）。
    // contentAlign 是枚举（default/left，写字符串）、spinStyle 是 10 档预览卡——用行级 renderer
    // 函数引用保留独立页原样 DOM；4 个布尔行走 core.Rows.ToggleRow（usePref + writePref，与原 NavToggleRow 等价）。
    function registerNavSections() {
      if (!Sections || typeof Sections.register !== 'function') return;
      Sections.register('nav.sec.main', {
        tab: 'nav', pkg: 'nav', order: 1,
        labelKey: 'settings.nav',
        rows: [
          { id: 'set-nav-enabled', titleKey: 'settings.navToggle.title', descKey: 'settings.navToggle.desc', prefKey: PREF_KEYS.navEnabled, fallback: true },
          { id: 'set-nav-hover', titleKey: 'settings.navHover.title', descKey: 'settings.navHover.desc', prefKey: PREF_KEYS.navHover, fallback: true },
          { id: 'set-nav-arrows', titleKey: 'settings.navArrows.title', descKey: 'settings.navArrows.desc', prefKey: PREF_KEYS.navArrows, fallback: false },
          { id: 'set-nav-history', titleKey: 'settings.navHistory.title', descKey: 'settings.navHistory.desc', prefKey: PREF_KEYS.navHistory, fallback: false },
          { id: 'set-content-align', renderer: ContentAlignRow },
          { id: 'set-spin-style', renderer: SpinStyleRow },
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
        if (suiteInstalled() || (ctx && typeof ctx.get === 'function' && ctx.get('cockpitExtensions'))) {
          console.info(LOG, '聚合包已提供导航装配，跳过独立注册');
          return;
        }
      } catch (e) { /* 独立安装，继续 */ }
      startNavSyncs(ctx);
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
