
    // ============ 设置页：composer 开关（可独立安装时显示） ============
    function pageTitle() {
      return t('settings.sec.composer') + ' · ' + (t('settings.nav') || 'Cockpit');
    }
    function Switch({ checked, onChange, label, disabled }) {
      return h('button', {
        className: `${NS}-switch`, role: 'switch', 'aria-checked': checked, 'aria-label': label,
        disabled: disabled ? 'disabled' : undefined,
        onClick: () => { if (!disabled) onChange(!checked); },
      });
    }
    function ComposerToggleRow({ titleKey, descKey, prefKey, fallback }) {
      const val = usePref(prefKey, fallback);
      return h('div', { className: `${NS}-set-row` },
        h('div', { className: `${NS}-set-row-main` },
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          h('div', { className: `${NS}-set-row-desc` }, t(descKey)),
        ),
        h(Switch, { checked: !!val, onChange: (v) => writePref(prefKey, v), label: t(titleKey) }),
      );
    }
    // capsuleVariant 是枚举（mini/panel），不能用布尔 Switch 写 true，必须显式写字符串
    function CapsuleVariantRow() {
      const val = usePref(PREF_KEYS.capsuleVariant, 'mini');
      const pinned = val === 'panel';
      return h('div', { className: `${NS}-set-row` },
        h('div', { className: `${NS}-set-row-main` },
          h('div', { className: `${NS}-set-row-title` }, t('settings.capsuleAuto.title')),
          h('div', { className: `${NS}-set-row-desc` }, t('settings.capsuleAuto.desc')),
        ),
        h(Switch, {
          checked: pinned,
          onChange: (v) => writePref(PREF_KEYS.capsuleVariant, v ? 'panel' : 'mini'),
          label: t('settings.capsuleAuto.title'),
        }),
      );
    }
    // 设置项数据注册到 core.Sections（suite 聚合页与独立页共用同一份渲染逻辑）。
    // capsuleVariant 是枚举（mini/panel），用行级 renderer 保留原样 DOM；其余用默认 ToggleRow。
    function registerComposerSections() {
      if (!Sections || typeof Sections.register !== 'function') return;
      Sections.register('composer.sec.main', {
        tab: 'composer', pkg: 'composer', order: 1,
        labelKey: 'settings.sec.composer',
        rows: [
          { id: 'set-capsule-toggle', titleKey: 'settings.capsuleToggle.title', descKey: 'settings.capsuleToggle.desc', prefKey: PREF_KEYS.capsuleEnabled, fallback: true },
          { id: 'set-capsule-auto', renderer: CapsuleVariantRow },
          { id: 'set-queue-vault', titleKey: 'queueVault.settings.title', descKey: 'queueVault.settings.desc', prefKey: PREF_KEYS.queueVault, fallback: true },
          { id: 'set-draft-keep', titleKey: 'settings.draftKeep.title', descKey: 'settings.draftKeep.desc', prefKey: PREF_KEYS.draftKeep, fallback: true },
        ],
      });
    }
    function ComposerPage() {
      const sections = Rows && typeof Rows.renderSections === 'function'
        ? Rows.renderSections('composer', Sections, Rows)
        : [];
      return h('div', { className: `${NS}-composer-page`, style: { padding: '16px 20px' } },
        h('div', { className: `${NS}-set-group-title`, style: { fontWeight: 600, marginBottom: 10 } }, pageTitle()),
        sections,
      );
    }

    // ============ 装配：DOM 同步 + 设置页 ============
    let syncStarted = false;
    function startComposerSyncs(ctx) {
      if (syncStarted) return;
      syncStarted = true;
      try { installStyles && installStyles(); } catch (e) { /* ignore */ }
      try { syncModelHide && syncModelHide(); } catch (e) { /* ignore */ }
      try { installQuestionCardTip && installQuestionCardTip(ctx); } catch (e) { console.warn(LOG, 'installQuestionCardTip failed', e); }
      // 图片草稿保留：conversation.input.dock 隐形观察者（照元包 features/40.js:236-254）
      try {
        const disposeDraftKeeper = ctx.slots.inject('conversation.input.dock', () =>
          ctx.slots.register(
            {
              name: 'conversation.input.dock',
              id: `${NS}-draft-keeper`,
              order: 11,
              label: 'Cockpit draft attachment keeper',
              inject: (sessionId) => ({ sessionId }),
            },
            (props) => h(DraftAttachmentKeeper, {
              ctx,
              sessionId: props && props.sessionId,
              useInput: props && props.useInput,
              inputActions: props && props.inputActions,
              input: props && props.input,
            }),
          ),
        );
        ctx.effect(() => disposeDraftKeeper, 'dsh-cockpit-composer: draft keeper slot');
      } catch (e) { console.warn(LOG, 'draft keeper slot failed', e); }
    }

    function register(ctx) {
      // 先注册设置项数据（无条件，装 suite 时也注册，为聚合页共用渲染铺路）。
      registerComposerSections();
      // 聚合包在场就让位（聚合包 features/40.js 已装配全部 composer）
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
          console.info(LOG, '聚合包已提供 composer 装配，跳过独立注册');
          return;
        }
      } catch (e) { /* 独立安装，继续 */ }
      startComposerSyncs(ctx);
      // 设置页
      try {
        const dispose = ctx.slots.inject('settings.section', () =>
          ctx.slots.register(
            { name: 'settings.section', id: 'dsh-cockpit-composer', order: 164, label: () => pageTitle() },
            () => h(ComposerPage),
          ),
        );
        ctx.effect(() => dispose, 'dsh-cockpit-composer: settings slot');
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
          try { ctx.effect(() => () => clearInterval(id), 'dsh-cockpit-composer: wait core'); } catch (e) { /* ignore */ }
        }
      },
    };
  },
});
