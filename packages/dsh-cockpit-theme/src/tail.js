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

    // theme 六节是异构复合控件（SectionTitle/ChoiceRow/ThemeCard/StepRow/CustomColorRow），
    // 依赖子包闭包里的 pickColor/normalizeHex/applyThemeColorNow/readGlowMode 等，无法拆成 rows 数据。
    // 整节作为 Component 注册：renderSections 检测到 s.Component 时整节交给它渲染（跳过 Section 外壳），
    // 保留独立安装原样外观；闭包在 theme 作用域，t/usePref/writePref 都是 theme 绑定的。
    function ThemePageBody() {
      const color = usePref(PREF_KEYS.themeColor, 'violet');
      const effect = usePref(PREF_KEYS.themeEffect, 'frosted');
      const texture = usePref(PREF_KEYS.themeTexture, 'none');
      const glow = readGlowMode();
      const composerBorder = usePref(PREF_KEYS.themeComposerBorder, 'default');
      const bgPreset = usePref(PREF_KEYS.themeBgPreset, '');

      return h('div', null,
        // ── 1. presets：主色 ─────────────────────────────────────────────
        h(SectionTitle, { label: t('tint.presets') || t('theme.presets.title') || '主题色' }),
        h(ThemeToggleRow, { titleKey: 'theme.color.enabled', descKey: 'theme.color.enabled.hint', prefKey: PREF_KEYS.themeColorEnabled, fallback: true }),
        h(ChoiceRow, {
          titleKey: 'theme.color.title', descKey: 'theme.color.hint', value: color, options: THEME_PRESETS.filter((p) => !p.distro), onPick: pickColor,
          render: (p, active, onPick) => h(ThemeCard, { p, active, label: t(p.labelKey), onPick }),
        }),
        h(CustomColorRow),

        // ── 2. themePresets：发行版套餐 ──────────────────────────────────
        h(SectionTitle, { label: t('theme.presets.title') || '预设套餐' }),
        h(ThemeToggleRow, { titleKey: 'theme.presets.enabled', descKey: 'theme.presets.hint', prefKey: PREF_KEYS.themePresetsEnabled, fallback: false }),
        h(ChoiceRow, {
          titleKey: 'theme.presets.distro', descKey: 'theme.presets.distro.hint', value: color,
          options: THEME_PRESETS.filter((p) => p.distro),
          onPick: (id) => {
            pickColor(id);
            writePref(PREF_KEYS.themePresetsEnabled, true);
          },
          render: (p, active, onPick) => h(ThemeCard, { p, active, label: t(p.labelKey), onPick }),
        }),
        h(StepRow, { titleKey: 'theme.dot.spacing', descKey: 'theme.dot.spacing.hint', prefKey: PREF_KEYS.themeDotSpacing, fallback: 22, min: 8, max: 48, step: 2 }),

        // ── 3. fx：主题效果 ──────────────────────────────────────────────
        h(SectionTitle, { label: t('theme.fx.title') || '主题效果' }),
        h(ChoiceRow, { titleKey: 'theme.fx.mode', descKey: 'theme.fx.hint', value: effect, options: THEME_FX_OPTIONS, onPick: (id) => writePref(PREF_KEYS.themeEffect, id) }),
        h(ChoiceRow, {
          titleKey: 'theme.fx.border', descKey: 'theme.fx.border.hint',
          value: composerBorder, options: THEME_COMPOSER_BORDER_OPTIONS,
          onPick: (id) => writePref(PREF_KEYS.themeComposerBorder, id),
        }),

        // ── 4. texture：质感 ─────────────────────────────────────────────
        h(SectionTitle, { label: t('theme.texture.title') || '质感' }),
        h(ChoiceRow, { titleKey: 'theme.texture.mode', descKey: 'theme.texture.hint', value: texture, options: THEME_TEXTURE_OPTIONS, onPick: (id) => writePref(PREF_KEYS.themeTexture, id) }),

        // ── 5. glow：发光 ────────────────────────────────────────────────
        h(SectionTitle, { label: t('theme.glow.title') || '发光' }),
        h(ChoiceRow, { titleKey: 'theme.glow.mode', descKey: 'theme.glow.hint', value: glow, options: THEME_GLOW_OPTIONS, onPick: (id) => writePref(PREF_KEYS.themeGlow, id) }),

        // ── 6. bg：壁纸 ──────────────────────────────────────────────────
        h(SectionTitle, { label: t('theme.wallpaper.title') || '壁纸' }),
        h(ThemeToggleRow, { titleKey: 'theme.wallpaper.enabled', descKey: 'theme.wallpaper.hint', prefKey: PREF_KEYS.themeBgEnabled, fallback: false }),
        h(ChoiceRow, { titleKey: 'theme.wallpaper.preset', descKey: 'theme.wallpaper.preset.hint', value: bgPreset, options: THEME_BG_PRESETS, onPick: (id) => writePref(PREF_KEYS.themeBgPreset, id) }),
        h(StepRow, { titleKey: 'theme.wallpaper.opacity', descKey: 'theme.wallpaper.opacity.hint', prefKey: PREF_KEYS.themeBgOpacity, fallback: 70, min: 0, max: 100, step: 5 }),
        h(StepRow, { titleKey: 'theme.wallpaper.blur', descKey: 'theme.wallpaper.blur.hint', prefKey: PREF_KEYS.themeBgBlur, fallback: 0, min: 0, max: 30, step: 2 }),
      );
    }

    // 设置项整节注册到 core.Sections：整节 Component 交给子包闭包渲染，保留原样六节外观。
    function registerThemeSections() {
      if (!Sections || typeof Sections.register !== 'function') return;
      Sections.register('theme.sec.main', {
        tab: 'theme', pkg: 'theme', order: 1,
        labelKey: 'settings.theme',
        Component: ThemePageBody,
      });
    }
    function ThemePage() {
      const sections = Rows && typeof Rows.renderSections === 'function'
        ? Rows.renderSections('theme', Sections, Rows)
        : [];
      return h('div', { className: `${NS}-theme-page` }, sections);
    }

    function register(ctx) {
      // 先注册设置项整节数据（无条件，装 suite 时也注册，为聚合页共用渲染铺路）。
      registerThemeSections();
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
