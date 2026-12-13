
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
    function NavPage() {
      return h('div', { className: `${NS}-nav-page`, style: { padding: '16px 20px' } },
        h('div', { className: `${NS}-set-group-title`, style: { fontWeight: 600, marginBottom: 10 } }, pageTitle()),
        h(NavToggleRow, { titleKey: 'settings.navToggle.title', descKey: 'settings.navToggle.desc', prefKey: PREF_KEYS.navEnabled, fallback: true }),
        h(NavToggleRow, { titleKey: 'settings.navHover.title', descKey: 'settings.navHover.desc', prefKey: PREF_KEYS.navHover, fallback: true }),
        h(NavToggleRow, { titleKey: 'settings.navArrows.title', descKey: 'settings.navArrows.desc', prefKey: PREF_KEYS.navArrows, fallback: false }),
        h(NavToggleRow, { titleKey: 'settings.navHistory.title', descKey: 'settings.navHistory.desc', prefKey: PREF_KEYS.navHistory, fallback: false }),
        h(ContentAlignRow),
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
      // 聚合包在场就让位（聚合包 features/40.js 已装配全部 nav）
      try {
        if (ctx && typeof ctx.get === 'function' && ctx.get('cockpitExtensions')) {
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
