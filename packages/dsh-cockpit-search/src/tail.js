
    // ============ 设置页：搜索开关（可独立安装时显示） ============
    function pageTitle() {
      return t('settings.nav') + ' · ' + (t('settings.searchContent.title') || 'Search');
    }
    function Switch({ checked, onChange, label, disabled }) {
      return h('button', {
        className: `${NS}-switch`,
        role: 'switch',
        'aria-checked': checked,
        'aria-label': label,
        disabled: disabled ? 'disabled' : undefined,
        onClick: () => { if (!disabled) onChange(!checked); },
      });
    }
    function SearchToggleRow({ titleKey, descKey, prefKey, fallback }) {
      const val = usePref(prefKey, fallback);
      return h(
        'div',
        { className: `${NS}-set-row` },
        h('div', { className: `${NS}-set-row-main` },
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          h('div', { className: `${NS}-set-row-desc` }, t(descKey)),
        ),
        h(Switch, { checked: !!val, onChange: (v) => writePref(prefKey, v), label: t(titleKey) }),
      );
    }
    function SearchPage() {
      return h(
        'div',
        { className: `${NS}-search-page`, style: { padding: '16px 20px' } },
        h('div', { className: `${NS}-set-group-title`, style: { fontWeight: 600, marginBottom: 10 } }, pageTitle()),
        h(SearchToggleRow, { titleKey: 'settings.convSearch.title', descKey: 'settings.convSearch.desc', prefKey: PREF_KEYS.convSearch, fallback: true }),
        h(SearchToggleRow, { titleKey: 'settings.searchContent.title', descKey: 'settings.searchContent.desc', prefKey: PREF_KEYS.searchContent, fallback: true }),
        h(SearchToggleRow, { titleKey: 'settings.searchNames.title', descKey: 'settings.searchNames.desc', prefKey: PREF_KEYS.searchNames, fallback: true }),
        h(SearchToggleRow, { titleKey: 'settings.quoteSelection.title', descKey: 'settings.quoteSelection.desc', prefKey: PREF_KEYS.quoteSelection, fallback: true }),
      );
    }

    // ============ 装配：会话内搜索 slot + 会话切换订阅 + 设置页 ============
    function registerSlots(ctx) {
      try {
        const dispose = ctx.slots.inject('conversation.session.header.utilities', () =>
          ctx.slots.register(
            { name: 'conversation.session.header.utilities', id: `${NS}-conv-search`, order: -10, label: 'Cockpit conversation search', inject: (sessionId) => ({ sessionId }) },
            (props) => h(ConvSearchButton, { sessionId: props && props.sessionId }),
          ),
        );
        ctx.effect(() => dispose, 'dsh-cockpit-search: conv search slot');
        // 会话切换隔离：订阅 viewSessionStore，切会话时只显示当前会话的面板/高亮
        if (viewSessionStore && typeof viewSessionStore.subscribe === 'function') {
          ctx.effect(
            () => viewSessionStore.subscribe(() => convSyncOnSessionChange()),
            'dsh-cockpit-search: conv search session isolation',
          );
        }
      } catch (e) {
        console.warn(LOG, 'register conv search slot failed:', e && e.message ? e.message : e);
      }
    }

    function register(ctx) {
      // 聚合包在场就让位（聚合包 features/40.js 已注册完整搜索装配）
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
          console.info(LOG, '聚合包已提供搜索装配，跳过独立注册');
          return;
        }
      } catch (e) { /* 独立安装，继续 */ }
      // 绑定 core 的 face（单一 mount 源，复用 __dshCockpitCoreFace）
      const bindFace = () => {
        try { const f = window.__dshCockpitCoreFace; if (f) { face = f; return true; } } catch (_) { /* ignore */ }
        return false;
      };
      if (!bindFace()) {
        const t = setInterval(() => { if (bindFace()) clearInterval(t); }, 250);
        setTimeout(() => clearInterval(t), 15000);
      }
      registerSlots(ctx);
      // 设置页
      try {
        const dispose = ctx.slots.inject('settings.section', () =>
          ctx.slots.register(
            { name: 'settings.section', id: 'dsh-cockpit-search', order: 162, label: () => pageTitle() },
            () => h(SearchPage),
          ),
        );
        ctx.effect(() => dispose, 'dsh-cockpit-search: settings slot');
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
          try { ctx.effect(() => () => clearInterval(id), 'dsh-cockpit-search: wait core'); } catch (e) { /* ignore */ }
        }
      },
    };
  },
});
