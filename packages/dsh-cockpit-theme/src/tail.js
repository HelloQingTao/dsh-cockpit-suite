    // ══════════ 设置页（theme 六分节） + 注册（照 dsh-cockpit-nav 结构）══════════
    function pageTitle() {
      return t('theme.title') || t('settings.theme') || '主题';
    }

    function Switch({ checked, onChange, label, disabled }) {
      return h('button', {
        className: `${NS}-switch`,
        role: 'switch',
        'aria-checked': !!checked,
        'aria-label': label,
        disabled: disabled ? 'disabled' : undefined,
        onClick: () => { if (!disabled) onChange(!checked); },
      });
    }

    function ThemeToggleRow({ titleKey, descKey, prefKey, fallback = true, disabled }) {
      const value = usePref(prefKey, fallback);
      return h(
        'div',
        { className: `${NS}-set-row` },
        h('div', null,
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          h('div', { className: `${NS}-set-row-desc` }, t(descKey)),
        ),
        h(Switch, { checked: value, label: t(titleKey), disabled, onChange: (v) => writePref(prefKey, v) }),
      );
    }

    // 分组标题（只做布局，颜色继承宿主主题 token）
    function SectionTitle({ label }) {
      return h('div', {
        className: `${NS}-set-row-title`,
        style: { marginTop: '14px', paddingTop: '6px', fontWeight: '600' },
      }, label);
    }

    // 枚举选择行：所有枚举 pref 显式写字符串枚举值（绝不写布尔 true）
    function ChoiceRow({ titleKey, descKey, value, options, onPick, render }) {
      return h(
        'div',
        { className: `${NS}-set-row` },
        h('div', null,
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          h('div', { className: `${NS}-set-row-desc` }, t(descKey)),
        ),
        h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '8px', justifyContent: 'flex-end' } },
          options.map((o) => (render
            ? render(o, value === o.id, () => onPick(o.id))
            : h('button', {
              key: o.id,
              type: 'button',
              className: `${NS}-theme-card ${NS}-fx-card`,
              'data-active': value === o.id ? '1' : '0',
              title: t(o.labelKey),
              onClick: () => onPick(o.id),
            }, h('span', { className: `${NS}-theme-card-label` }, t(o.labelKey))))),
        ),
      );
    }

    // 主题色卡（features/29.js:145-160 ThemeCard 同款，色值经 CSS 变量派生，深浅自动切换）
    function ThemeCard({ p, active, label, onPick }) {
      return h('button', {
        type: 'button',
        className: `${NS}-theme-card`,
        style: { '--pv-accent-l': p.light, '--pv-accent-d': p.dark, '--card-accent': p.light },
        'data-active': active ? '1' : '0',
        'aria-label': label, title: label,
        onClick: onPick,
      },
        h('span', { className: `${NS}-theme-pv`, 'aria-hidden': 'true' },
          h('span', { className: `${NS}-theme-pv-line ${NS}-theme-pv-title` }),
          h('span', { className: `${NS}-theme-pv-line ${NS}-theme-pv-accent` }),
          h('span', { className: `${NS}-theme-pv-line ${NS}-theme-pv-body` }),
        ),
        h('span', { className: `${NS}-theme-card-label` }, label),
      );
    }

    // 数值步进行（不用裸 input[type=range]，保持宿主设置页控件观感）
    function StepRow({ titleKey, descKey, prefKey, fallback, min, max, step = 1 }) {
      const value = usePref(prefKey, fallback);
      const num = Math.max(min, Math.min(max, Number(value) || fallback));
      const set = (n) => writePref(prefKey, Math.max(min, Math.min(max, n)));
      return h(
        'div',
        { className: `${NS}-set-row` },
        h('div', null,
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          h('div', { className: `${NS}-set-row-desc` }, t(descKey)),
        ),
        h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center' } },
          h('button', { type: 'button', className: `${NS}-theme-card`, title: t('theme.step.minus') || '-', onClick: () => set(num - step) }, '−'),
          h('span', { className: `${NS}-set-row-desc`, style: { minWidth: '3em', textAlign: 'center' } }, String(num)),
          h('button', { type: 'button', className: `${NS}-theme-card`, title: t('theme.step.plus') || '+', onClick: () => set(num + step) }, '+'),
        ),
      );
    }

    // 自定义 hex 输入（normalizeHex 校验后写字符串枚举值）
    function CustomColorRow() {
      const [draft, setDraft] = useState('');
      const apply = () => {
        const hex = normalizeHex(draft);
        if (!hex) return;
        writePref(PREF_KEYS.themeColor, hex);
        applyThemeColorNow();
        setDraft('');
      };
      return h(
        'div',
        { className: `${NS}-set-row` },
        h('div', null,
          h('div', { className: `${NS}-set-row-title` }, t('theme.color.custom')),
          h('div', { className: `${NS}-set-row-desc` }, t('theme.color.custom.hint')),
        ),
        h('div', { style: { display: 'flex', gap: '6px' } },
          h('input', {
            type: 'text',
            value: draft,
            placeholder: '#RRGGBB',
            'aria-label': t('theme.color.custom'),
            onChange: (e) => setDraft(e.target.value),
            onKeyDown: (e) => { if (e.key === 'Enter') apply(); },
            style: { maxWidth: '9em' },
          }),
          h('button', { type: 'button', className: `${NS}-theme-card`, onClick: apply }, t('theme.color.apply')),
        ),
      );
    }

    const pickColor = (id) => {
      writePref(PREF_KEYS.themeColor, id); // 字符串枚举值，不能写 true
      applyThemeColorNow();
    };

    // theme 设置页唯一 Component：suite 同款「10 项二级导航 + 一次一节」（6 取色节 + 4 视觉小节）。
    // 独立安装 theme 页与 suite 聚合 theme tab 共用这一份，行为/外观完全一致。
    // 原样搬 suite/31.js 的 themePanel：二级导航 secPick 存 settingsSec，content 用 ThemeColorPicker(hideToc + activeSection)。
    const THEME_TOC_SECS = [
      { key: 'presets', labelKey: 'tint.presets' },
      { key: 'themePresets', labelKey: 'theme.presets.title' },
      { key: 'bg', labelKey: 'theme.wallpaper.title' },
      { key: 'fx', labelKey: 'theme.fx.title' },
      { key: 'texture', labelKey: 'theme.texture.title', descKey: 'theme.texture.desc' },
      { key: 'glow', labelKey: 'theme.glow.title', descKey: 'theme.glow.desc' },
    ];
    function ThemePanel({ hidden }) {
      const [tocPick, setTocPick] = useState(() => {
        try {
          const saved = readPref(PREF_KEYS.settingsSec, null);
          return saved && typeof saved === 'object' && saved.theme ? saved.theme : 'presets';
        } catch (_) { return 'presets'; }
      });
      const setPick = (key) => {
        setTocPick(key);
        try {
          const cur = readPref(PREF_KEYS.settingsSec, null) || {};
          writePref(PREF_KEYS.settingsSec, { ...(typeof cur === 'object' ? cur : {}), theme: key });
        } catch (_) { /* ignore */ }
      };
      const customs = [
        { key: 'bubbleMsg', labelKey: 'settings.sec.bubbleMsg', node: h(AvatarSection, { key: 'set-avatar-section' }) },
        { key: 'sessionHeader', labelKey: 'settings.sec.sessionHeader', node: h(Rows.ChipMaterialRow, { key: 'set-chip-session-header', titleKey: 'settings.chip.sessionHeader', prefKey: PREF_KEYS.themeHeaderChip }) },
        { key: 'detail', labelKey: 'settings.sec.detail', node: [
          h(Rows.ToggleRow, { key: 'set-prettyscrollbar', titleKey: 'settings.prettyScrollbar.title', descKey: 'settings.prettyScrollbar.desc', prefKey: PREF_KEYS.prettyScrollbar, fallback: true }),
          h(Rows.ToggleRow, { key: 'set-embedtheme', titleKey: 'settings.embedTheme.title', descKey: 'settings.embedTheme.desc', prefKey: PREF_KEYS.embedThemeSync, fallback: true, descClamp: true }),
        ] },
        { key: 'extras', labelKey: 'settings.sec.extras', node: [
          h(Rows.ToggleRow, { key: 'set-extras', titleKey: 'settings.extrasAlways.title', descKey: 'settings.extrasAlways.desc', prefKey: PREF_KEYS.extrasAlways, fallback: true }),
          h(Rows.ToggleRow, { key: 'set-extrasauto', titleKey: 'settings.extrasAuto.title', descKey: 'settings.extrasAuto.desc', prefKey: PREF_KEYS.extrasAuto, fallback: false, child: true }),
        ] },
      ];
      const all = [
        ...THEME_TOC_SECS.map((s) => ({ key: s.key, labelKey: s.labelKey, descKey: s.descKey, node: null })),
        ...customs,
      ];
      const cur = all.find((s) => s.key === tocPick) || all[0];
      const subnav = h('div', { className: `${NS}-set-subnav`, role: 'tablist' }, all.map((s) =>
        h('button', {
          key: s.key, type: 'button', role: 'tab',
          className: `${NS}-set-subbtn`,
          'aria-selected': cur.key === s.key ? 'true' : 'false',
          onClick: () => setPick(s.key),
        }, t(s.labelKey))));
      const content = h('div', { className: `${NS}-set-secwrap` },
        h('section', { className: `${NS}-set-sec` },
          h('div', { className: `${NS}-set-sec-head` },
            h('span', { className: `${NS}-set-sec-title` }, t(cur.labelKey)),
            cur.descKey ? h('span', { className: `${NS}-set-sec-desc` }, t(cur.descKey)) : null),
          h('div', { className: `${NS}-set-sec-body` },
            cur.node ? cur.node : h(ThemeColorPicker, { key: 'set-theme-palette', hideToc: true, activeSection: cur.key }))));
      return h('div', { className: `${NS}-set-panel`, role: 'tabpanel', hidden: hidden ? true : undefined },
        h('div', { className: `${NS}-set-split` }, subnav, content));
    }
    function registerThemeSection() {
      if (!Sections || typeof Sections.register !== 'function') return;
      Sections.register('theme.sec.main', {
        tab: 'theme', pkg: 'theme', order: 1,
        labelKey: 'settings.theme', Component: ThemePanel,
      });
    }
    // 侧栏外观（rail + rightbar 两节）：原样搬 suite/31.js 的 sidepanel 面板，整节 Component 自绘。
    // 视觉控件（RailGlassBackingRows / EffectCard / RIGHTBAR_BACKING_OPTIONS / applySidebarContrast / clampNum）
    // 都在 theme 产物；行组件与预设（ToggleRow/SliderRow/ChipMaterialRow/RAIL_WIDTH_PRESETS/RAIL_GAP_PRESETS）走 core.Rows。
    // 二级导航 pick 存 settingsSec.sidepanel，与 ThemePanel 同款；DOM 与 suite 原 panel() 完全一致。
    function SidepanelPanel({ hidden }) {
      const railNarrowOn = usePref(PREF_KEYS.railNarrow, true);
      const railNarrowPct = clampNum(usePref(PREF_KEYS.railNarrowPct, 67), 40, 100, 67);
      const railGap = clampNum(usePref(PREF_KEYS.railGap, 9), 2, 24, 9);
      const rightbarBacking = usePref(PREF_KEYS.rightbarBacking, 'fullscreen');
      const [pick, setPick] = useState(() => {
        try {
          const saved = readPref(PREF_KEYS.settingsSec, null);
          return saved && typeof saved === 'object' && saved.sidepanel ? saved.sidepanel : 'settings.sec.rail';
        } catch (_) { return 'settings.sec.rail'; }
      });
      const setPickKey = (key) => {
        setPick(key);
        try {
          const cur = readPref(PREF_KEYS.settingsSec, null) || {};
          writePref(PREF_KEYS.settingsSec, { ...(typeof cur === 'object' ? cur : {}), sidepanel: key });
        } catch (_) { /* ignore */ }
      };
      const railNode = [
        h(Rows.ToggleRow, {
          key: 'set-railzero', titleKey: 'settings.railZero.title', descKey: 'settings.railZero.desc',
          prefKey: PREF_KEYS.railZero, fallback: false,
          onToggle: (next) => {
            writePref(PREF_KEYS.railZero, next);
            if (next && readBoolPref(PREF_KEYS.railNarrow, true)) writePref(PREF_KEYS.railNarrow, false);
          },
        }),
        h(Rows.ToggleRow, {
          key: 'set-railflyout', titleKey: 'settings.railFlyout.title', descKey: 'settings.railFlyout.desc',
          prefKey: PREF_KEYS.railFlyout, fallback: document.documentElement.dataset.platform === 'darwin' ? false : true,
        }),
        h(Rows.ToggleRow, {
          key: 'set-railnarrow', titleKey: 'settings.railNarrow.title', descKey: 'settings.railNarrow.desc',
          prefKey: PREF_KEYS.railNarrow, fallback: true,
          onToggle: (next) => {
            writePref(PREF_KEYS.railNarrow, next);
            if (next && readBoolPref(PREF_KEYS.railZero, false)) writePref(PREF_KEYS.railZero, false);
          },
        }),
        h(Rows.SliderRow, {
          key: 'set-railwidth', titleKey: 'settings.railWidth.title', descKey: 'settings.railWidth.desc',
          stops: Rows.RAIL_WIDTH_PRESETS.map((o) => ({ id: o.id, value: o.pct, labelKey: o.labelKey })),
          value: railNarrowPct, defaultValue: 67, child: true, disabled: !railNarrowOn,
          onChange: (val) => writePref(PREF_KEYS.railNarrowPct, val),
        }),
        h(Rows.SliderRow, {
          key: 'set-railgap', titleKey: 'settings.railGap.title', descKey: 'settings.railGap.desc',
          stops: Rows.RAIL_GAP_PRESETS.map((o) => ({ id: o.id, value: o.px, labelKey: o.labelKey })),
          value: railGap, defaultValue: 9, child: true, disabled: !railNarrowOn,
          onChange: (val) => writePref(PREF_KEYS.railGap, val),
        }),
        h(RailGlassBackingRows, { key: 'rail-glass' }),
        h(Rows.ToggleRow, {
          key: 'set-sidebar-edge', titleKey: 'settings.sidebarEdge.title', descKey: 'settings.sidebarEdge.desc',
          prefKey: PREF_KEYS.sidebarEdgeGuard, fallback: true,
          onToggle: (next) => {
            writePref(PREF_KEYS.sidebarEdgeGuard, next);
            try { applySidebarContrast(); } catch (e) { /* ignore */ }
          },
        }),
        h(Rows.ToggleRow, {
          key: 'set-sidebarkeep', titleKey: 'settings.sidebarKeep.title', descKey: 'settings.sidebarKeep.desc',
          prefKey: PREF_KEYS.sidebarKeepCollapsed, fallback: true,
        }),
        h('div', { key: 'chip-rail-label', className: `${NS}-set-row-title`, style: { marginTop: 8 } }, t('settings.chip.section')),
        h(Rows.ChipMaterialRow, { key: 'chip-railnew', titleKey: 'settings.chip.railNew', prefKey: PREF_KEYS.themeRailNewChip }),
        h(Rows.ChipMaterialRow, { key: 'chip-railwork', titleKey: 'settings.chip.railWork', prefKey: PREF_KEYS.themeRailWorkChip }),
        h(Rows.ChipMaterialRow, { key: 'chip-railcollapse', titleKey: 'settings.chip.railCollapse', prefKey: PREF_KEYS.themeRailCollapseChip }),
      ];
      const rightbarNode = [
        h('div', { className: `${NS}-set-row ${NS}-set-row-col` },
          h('div', { style: { minWidth: 0 } },
            h('div', { className: `${NS}-set-row-title` }, t('settings.rightbarBacking.title')),
            h('div', { className: `${NS}-set-row-desc` }, t('settings.rightbarBacking.desc')),
          ),
          h('div', { className: `${NS}-theme-cards ${NS}-fx-cards ${NS}-fx-cards-3`, role: 'group', 'aria-label': t('settings.rightbarBacking.title') },
            RIGHTBAR_BACKING_OPTIONS.map((o) =>
              h(EffectCard, {
                key: o.id, active: rightbarBacking === o.id, label: t(o.labelKey),
                onPick: () => writePref(PREF_KEYS.rightbarBacking, o.id),
              },
                h('span', { className: `${NS}-fx-pv-canvas` },
                  h('span', {
                    style: {
                      display: 'block', width: '100%', height: '100%', borderRadius: 5,
                      border: o.id === 'none' ? '1px dashed rgba(127,127,127,.6)' : '1px solid transparent',
                      background: o.id === 'none'
                        ? 'transparent'
                        : o.id === 'fullscreen'
                          ? 'linear-gradient(to bottom,rgba(255,255,255,.55) 0 58%,rgba(255,255,255,.14) 58% 100%)'
                          : 'rgba(255,255,255,.55)',
                    },
                  })))),
          ),
        ),
        h('div', { key: 'chip-right-label', className: `${NS}-set-row-title`, style: { marginTop: 8 } }, t('settings.chip.section')),
        h(Rows.ChipMaterialRow, { key: 'chip-rightbar', titleKey: 'settings.chip.rightbar', prefKey: PREF_KEYS.themeRightbarChip }),
      ];
      const all = [
        { key: 'settings.sec.rail', labelKey: 'settings.sec.rail', node: railNode },
        { key: 'settings.sec.rightbar', labelKey: 'settings.sec.rightbar', node: rightbarNode },
      ];
      const cur = all.find((s) => s.key === pick) || all[0];
      const subnav = h('div', { className: `${NS}-set-subnav`, role: 'tablist' }, all.map((s) =>
        h('button', {
          key: s.key, type: 'button', role: 'tab', className: `${NS}-set-subbtn`,
          'aria-selected': cur.key === s.key ? 'true' : 'false',
          onClick: () => setPickKey(s.key),
        }, t(s.labelKey))));
      const content = h('div', { className: `${NS}-set-secwrap` },
        h('section', { className: `${NS}-set-sec` },
          h('div', { className: `${NS}-set-sec-head` },
            h('span', { className: `${NS}-set-sec-title` }, t(cur.labelKey))),
          h('div', { className: `${NS}-set-sec-body` }, cur.node)));
      return h('div', { className: `${NS}-set-panel`, role: 'tabpanel', hidden: hidden ? true : undefined },
        h('div', { className: `${NS}-set-split` }, subnav, content));
    }
    function registerSidepanelSection() {
      if (!Sections || typeof Sections.register !== 'function') return;
      Sections.register('sidepanel.sec.main', {
        tab: 'sidepanel', pkg: 'theme', order: 1,
        labelKey: 'settings.sec.rail', Component: SidepanelPanel,
      });
    }
    // composer 输入框外观节：原 suite/31.js「输入框设定」里的视觉项整节自绘，归位到 theme 包。
    // 视觉控件 EffectCard / THEME_COMPOSER_BORDER_OPTIONS / MaterialSelectRow 均在 theme 产物，
    // 行组件 ChipMaterialRow / ToggleRow 走 core.Rows。prefKey/fallback/child/样式与原逐项一致。
    function ComposerVisualSection({ hidden }) {
      const composerBorderNow = usePref(PREF_KEYS.themeComposerBorder, 'dashed');
      return h('section', {
        className: `${NS}-set-sec`,
        'data-sec-key': 'settings.sec.composerVisual',
        'data-sec-label': 'settings.sec.composerVisual',
        hidden: hidden ? true : undefined,
      },
        h('div', { className: `${NS}-set-sec-head` },
          h('span', { className: `${NS}-set-sec-title` }, t('settings.sec.composerVisual'))),
        h('div', { className: `${NS}-set-sec-body` },
          h(Rows.ChipMaterialRow, {
            key: 'set-chip-composer',
            titleKey: 'settings.chip.composer',
            descKey: 'settings.chip.composer.desc',
            prefKey: PREF_KEYS.themeComposerChip,
          }),
          h('div', { key: 'composer-border-label', className: `${NS}-set-row-title`, style: { marginTop: 8 } }, t('settings.sec.composerBorder')),
          h('div', { className: `${NS}-theme-cards ${NS}-fx-cards ${NS}-fx-cards-3` },
            THEME_COMPOSER_BORDER_OPTIONS.map((o) =>
              h(EffectCard, {
                key: o.id, active: composerBorderNow === o.id, label: t(o.labelKey),
                onPick: () => writePref(PREF_KEYS.themeComposerBorder, o.id),
              },
                h('span', { className: `${NS}-fx-pv-canvas` },
                  h('span', { className: `${NS}-cb-sample${o.id !== 'default' ? ` ${NS}-cb-${o.id}` : ''}` })),
              ))),
          h(MaterialSelectRow, {
            key: 'composer-material',
            titleKey: 'composer.material.title',
            descKey: 'composer.material.desc',
            prefKey: PREF_KEYS.themeComposerMaterial,
          }),
          h(Rows.ToggleRow, {
            key: 'composer-material-independent',
            titleKey: 'composer.material.independent.title',
            descKey: 'composer.material.independent.desc',
            prefKey: PREF_KEYS.themeComposerMaterialIndependent,
            fallback: false,
            child: true,
          }),
        ),
      );
    }
    function registerComposerVisualSection() {
      if (!Sections || typeof Sections.register !== 'function') return;
      Sections.register('theme.sec.composerVisual', {
        tab: ['theme', 'enhance'], pkg: 'theme', order: 3,
        labelKey: 'settings.sec.composerVisual', Component: ComposerVisualSection,
      });
    }
    function ThemePage() {
      const sections = Rows && typeof Rows.renderSections === 'function'
        ? Rows.renderSections('theme', Sections, Rows)
        : [];
      const sideSections = Rows && typeof Rows.renderSections === 'function'
        ? Rows.renderSections('sidepanel', Sections, Rows)
        : [];
      return h('div', { className: `${NS}-theme-page` }, sections, sideSections);
    }

    function register(ctx) {
      // 先注册设置项整节数据（无条件，装 suite 时也注册，为聚合页共用渲染铺路）。
      registerThemeSection();
      registerSidepanelSection();
      registerComposerVisualSection();
      // 聚合包在场就让位（features/40.js 已装配完整 theme 设置页与视觉链）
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
          console.info(LOG, '聚合包已提供主题装配，跳过独立注册');
          return;
        }
      } catch (e) { /* 独立安装，继续 */ }
      try {
        installThemeSyncs(ctx);
      } catch (e) {
        console.warn(LOG, 'theme sync start failed:', e && e.message ? e.message : e);
      }
      // 设置页（照 nav：先 inject 等 slot 就绪，再 register）
      try {
        const dispose = ctx.slots.inject('settings.section', () =>
          ctx.slots.register(
            { name: 'settings.section', id: 'dsh-cockpit-theme', order: 159, label: () => pageTitle() },
            () => h(ThemePage),
          ),
        );
        ctx.effect(() => dispose, LOG + ' settings slot');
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
          try { ctx.effect(() => () => clearInterval(id), LOG + ' wait core'); } catch (e) { /* ignore */ }
        }
      },
    };
  },
});
