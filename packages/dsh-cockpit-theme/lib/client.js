/**
 * dsh-cockpit-theme — client 半（可独立安装，主题整包）
 * 依赖 dsh-cockpit-core 公共运行时（window.__dshCockpitCore / __dshCockpitCoreFace）。
 * 主题色/套餐预设/效果/质感/发光/壁纸 + 嵌入面板主题同步。
 * 对比度守卫留 core；材质库 chip 归 composer；search 样式归 search；并排镜像留 core。
 */
window.__ModuleLoader__.load({
  id: 'dsh-cockpit-theme',
  factory(require) {
    const React = require('react');
    let ReactDOM = null;
    try { ReactDOM = require('react-dom'); } catch (_) { /* optional */ }

    // core 公共运行时绑定（apply 时轮询：factory 可能早于 core apply）
    // 注意：factory 顶层这些 API 全是 null —— 只能收集，不能调用。
    let NS = 'dsh-cockpit', LOG = '[dsh-cockpit-theme]', PREF_KEYS = {}, t = (s) => s;
    let h = null, useState = null, useEffect = null;
    let readBoolPref = null, readPref = null, writePref = null, subscribePref = null;
    let installStyles = null, usePref = null, lsGetItem = null, lsSetItem = null;
    // 延迟订阅队列：顶层 subPref(fn) 只收集，bindCore 后再 flush（照 dsh-cockpit-nav）
    const _pendingSubs = [];
    function subPref(fn) { if (typeof subscribePref === 'function') subscribePref(fn); else _pendingSubs.push(fn); }
    const bindCore = (core) => {
      if (!core) return false;
      if (typeof core.h !== 'function' || !core.NS) return false;
      NS = core.NS; PREF_KEYS = core.PREF_KEYS || PREF_KEYS;
      // 兜底文案：core 里没有的本包自造 key（t 缺失会回显原始 key）
      // 语种判定与 core/01.js 的 t 保持一致：navigator.language 是否 zh
      const _baseT = core.t || t;
      const _zh = typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('zh');
      const _pick = (pair) => _zh ? pair[0] : pair[1];
      const LOCAL_STRINGS = {
        'theme.title': ['驾驶舱 · 主题外观', 'Cockpit · Appearance'],
        'settings.theme': ['驾驶舱 · 主题外观', 'Cockpit · Appearance'],
        'theme.color.custom': ['自定义颜色', 'Custom color'],
        'theme.color.custom.hint': ['输入十六进制色值（如 #7c5cff）', 'Enter a hex color (e.g. #7c5cff)'],
        'theme.color.apply': ['应用', 'Apply'],
        'theme.step.minus': ['减小', 'Decrease'],
        'theme.step.plus': ['增大', 'Increase'],
        'theme.color.enabled': ['启用主题色', 'Theme color'],
        'theme.color.enabled.hint': ['用主题色覆盖宿主的强调色 token', 'Override the host accent tokens with a theme color'],
        'theme.color.title': ['预设颜色', 'Preset colors'],
        'theme.color.hint': ['挑一个强调色，应用到全局', 'Pick an accent color applied globally'],
        'theme.presets.enabled': ['启用预设套餐', 'Preset themes'],
        'theme.presets.enabled.hint': ['一键套用发行版配色', 'Apply a distro color scheme in one click'],
        'theme.presets.hint': ['预设的主题配色组合', 'Predefined theme color combinations'],
        'theme.presets.distro': ['发行版预设', 'Distro presets'],
        'theme.presets.distro.hint': ['仿 Linux 发行版配色', 'Linux distro-inspired palettes'],
        'theme.dot.spacing': ['点阵间距', 'Dot spacing'],
        'theme.dot.spacing.hint': ['调整点阵背景的疏密', 'Adjust the density of the dot background'],
        'theme.fx.mode': ['主题效果', 'Theme effect'],
        'theme.fx.hint': ['选择界面材质效果', 'Choose the interface material effect'],
        'theme.fx.border': ['输入框边框', 'Composer border'],
        'theme.fx.border.hint': ['调整输入框的边框样式', 'Adjust the composer input border style'],
        'theme.glow.mode': ['发光效果', 'Glow effect'],
        'theme.glow.hint': ['为强调元素添加发光', 'Add a glow to accent elements'],
        'theme.texture.mode': ['界面质感', 'Texture'],
        'theme.texture.hint': ['为界面叠加一层质感', 'Overlay a subtle texture on the interface'],
        'theme.wallpaper.enabled': ['启用壁纸', 'Wallpaper'],
        'theme.wallpaper.hint': ['为界面设置背景壁纸', 'Set a background wallpaper'],
        'theme.wallpaper.preset': ['壁纸预设', 'Wallpaper preset'],
        'theme.wallpaper.preset.hint': ['选择内置壁纸', 'Pick a built-in wallpaper'],
        'theme.wallpaper.opacity': ['壁纸不透明度', 'Wallpaper opacity'],
        'theme.wallpaper.opacity.hint': ['调整壁纸的显示强度', 'Adjust how strongly the wallpaper shows'],
        'theme.wallpaper.blur': ['壁纸模糊', 'Wallpaper blur'],
        'theme.wallpaper.blur.hint': ['给壁纸加模糊以凸显文字', 'Blur the wallpaper to keep text readable'],
      };
      t = (key, vars) => {
        if (LOCAL_STRINGS[key]) return _pick(LOCAL_STRINGS[key]);
        return _baseT(key, vars);
      };
      h = core.h || h;
      useState = core.useState || useState; useEffect = core.useEffect || useEffect;
      readBoolPref = core.readBoolPref || readBoolPref;
      readPref = core.readPref || readPref; writePref = core.writePref || writePref;
      subscribePref = core.subscribePref || subscribePref;
      installStyles = core.installStyles || installStyles;
      usePref = core.usePref || usePref;
      lsGetItem = core.lsGetItem || lsGetItem; lsSetItem = core.lsSetItem || lsSetItem;
      if (_pendingSubs.length) {
        const list = _pendingSubs.splice(0);
        list.forEach((fn) => { try { subscribePref(fn); } catch (_) {} });
      }
      return true;
    };
    const HEX_RE = /^#[0-9a-fA-F]{6}$/;
    function normalizeHex(raw) {
      if (typeof raw !== 'string') return null;
      let s = raw.trim().toLowerCase();
      if (s[0] !== '#') s = '#' + s;
      if (/^#[0-9a-f]{3}$/.test(s)) s = '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
      return HEX_RE.test(s) ? s : null;
    }
    // ---------- 主题色（走宿主官方 ThemeRuntime.overrideTokens 第三方层） ----------
    // 0.2.2-rc.1 实测：overrideTokens(source, tokens) 的 token 值经 ui-layout presenter
    // 逐条 body.style.setProperty，任意 token 名都接受；覆盖 --dsw-static-deepseek-* 静态
    // 色阶后，所有引用点（link / info 按钮 / 气泡 / 侧栏高亮 / deep-diving，含
    // color-mix(var(...)) 派生）自动级联，无需逐别名枚举。light/dark 双值由 presenter
    // 按 colorScheme 挑选，深浅色切换自动重投影。
    const THEME_PRESETS = [
      // 色环顺序排列（相同色系相邻）：紫 → 官方蓝 → 青 → 青绿 → 橙 → 红 → 玫红 → 粉
      { id: 'violet',   light: '#7c3aed', dark: '#a78bfa', labelKey: 'theme.color.violet' },
      { id: 'official', light: '#4176e6', dark: '#7aaaff', labelKey: 'theme.color.official' },
      { id: 'cyan',     light: '#06b6d4', dark: '#22d3ee', labelKey: 'theme.color.cyan' },
      { id: 'teal',     light: '#14b8a6', dark: '#2dd4bf', labelKey: 'theme.color.teal' },
      { id: 'amber',    light: '#f59e0b', dark: '#f7ad31', labelKey: 'theme.color.amber' },
      { id: 'red',      light: '#ef4444', dark: '#f25a5a', labelKey: 'theme.color.red' },
      { id: 'rose',     light: '#f43f5e', dark: '#fb7185', labelKey: 'theme.color.rose' },
      { id: 'pink',     light: '#ec4899', dark: '#f472b6', labelKey: 'theme.color.pink' },
      // ── 经典 Linux 发行版套餐：accent 之外还带标志性底色（bg），点击时与主题色联动切换。
      //    bg.light/dark 是壁纸层 background 值（多层品牌色晕 + 氛围底色），随深浅色自动切换。
      { id: 'ubuntu',   light: '#e95420', dark: '#f07b54', labelKey: 'theme.distro.ubuntu', distro: true,
        bg: { light: 'radial-gradient(1100px 700px at 12% 8%,rgba(233,84,32,.16),transparent 60%),radial-gradient(1000px 700px at 88% 88%,rgba(119,41,83,.13),transparent 62%),#faf6f3',
              dark: 'radial-gradient(1100px 700px at 12% 8%,rgba(233,84,32,.22),transparent 60%),radial-gradient(1000px 700px at 88% 88%,rgba(119,41,83,.35),transparent 62%),#1d0d15' } },
      { id: 'arch',     light: '#1793d1', dark: '#4db2e3', labelKey: 'theme.distro.arch', distro: true,
        bg: { light: 'radial-gradient(1100px 700px at 12% 8%,rgba(23,147,209,.15),transparent 60%),radial-gradient(1000px 700px at 88% 88%,rgba(23,147,209,.09),transparent 62%),#f4f8fb',
              dark: 'radial-gradient(1100px 700px at 12% 8%,rgba(23,147,209,.25),transparent 60%),radial-gradient(1000px 700px at 88% 88%,rgba(23,147,209,.12),transparent 62%),#0c1621' } },
      { id: 'debian',   light: '#d70a53', dark: '#e83977', labelKey: 'theme.distro.debian', distro: true,
        bg: { light: 'radial-gradient(1100px 700px at 12% 8%,rgba(215,10,83,.12),transparent 60%),radial-gradient(1000px 700px at 88% 88%,rgba(215,10,83,.07),transparent 62%),#fbf4f7',
              dark: 'radial-gradient(1100px 700px at 12% 8%,rgba(215,10,83,.22),transparent 60%),radial-gradient(1000px 700px at 88% 88%,rgba(215,10,83,.10),transparent 62%),#1c0b13' } },
      { id: 'fedora',   light: '#51a2da', dark: '#79b8e7', labelKey: 'theme.distro.fedora', distro: true,
        bg: { light: 'radial-gradient(1100px 700px at 12% 8%,rgba(81,162,218,.14),transparent 60%),radial-gradient(1000px 700px at 88% 88%,rgba(81,162,218,.08),transparent 62%),#f3f8fc',
              dark: 'radial-gradient(1100px 700px at 12% 8%,rgba(81,162,218,.22),transparent 60%),radial-gradient(1000px 700px at 88% 88%,rgba(81,162,218,.11),transparent 62%),#0d1a26' } },
      { id: 'mint',     light: '#87cf3e', dark: '#a6de6f', labelKey: 'theme.distro.mint', distro: true,
        bg: { light: 'radial-gradient(1100px 700px at 12% 8%,rgba(135,207,62,.14),transparent 60%),radial-gradient(1000px 700px at 88% 88%,rgba(135,207,62,.08),transparent 62%),#f6faf0',
              dark: 'radial-gradient(1100px 700px at 12% 8%,rgba(135,207,62,.20),transparent 60%),radial-gradient(1000px 700px at 88% 88%,rgba(135,207,62,.10),transparent 62%),#101d0d' } },
      { id: 'opensuse', light: '#73ba25', dark: '#8fcb4e', labelKey: 'theme.distro.opensuse', distro: true,
        bg: { light: 'radial-gradient(1100px 700px at 12% 8%,rgba(115,186,37,.14),transparent 60%),radial-gradient(1000px 700px at 88% 88%,rgba(115,186,37,.08),transparent 62%),#f7faf1',
              dark: 'radial-gradient(1100px 700px at 12% 8%,rgba(115,186,37,.20),transparent 60%),radial-gradient(1000px 700px at 88% 88%,rgba(115,186,37,.10),transparent 62%),#131f09' } },
      { id: 'manjaro',  light: '#35bf5c', dark: '#63d484', labelKey: 'theme.distro.manjaro', distro: true,
        bg: { light: 'radial-gradient(1100px 700px at 12% 8%,rgba(53,191,92,.13),transparent 60%),radial-gradient(1000px 700px at 88% 88%,rgba(53,191,92,.08),transparent 62%),#f2faf5',
              dark: 'radial-gradient(1100px 700px at 12% 8%,rgba(53,191,92,.20),transparent 60%),radial-gradient(1000px 700px at 88% 88%,rgba(53,191,92,.10),transparent 62%),#0c1e13' } },
      { id: 'kde',      light: '#3daee9', dark: '#6fc2f0', labelKey: 'theme.distro.kde', distro: true,
        bg: { light: 'radial-gradient(1100px 700px at 12% 8%,rgba(61,174,233,.14),transparent 60%),radial-gradient(1000px 700px at 88% 88%,rgba(61,174,233,.08),transparent 62%),#f2f8fc',
              dark: 'radial-gradient(1100px 700px at 12% 8%,rgba(61,174,233,.22),transparent 60%),radial-gradient(1000px 700px at 88% 88%,rgba(61,174,233,.11),transparent 62%),#0c1722' } },
    ];
    function themeColorsFor(value) {
      if (!value) return null;
      if (typeof value === 'string' && value.startsWith('#')) {
        const hex = normalizeHex(value);
        return hex ? { light: hex, dark: hex } : null; // 自定义色深浅同值：所见即所得
      }
      const hit = THEME_PRESETS.find((p) => p.id === value);
      return hit ? { light: hit.light, dark: hit.dark } : null;
    }
    const themePresetHex = (value) => {
      const colors = themeColorsFor(value);
      return colors ? colors.light : null;
    };
    const themeMix = (c, pct, base) => `color-mix(in srgb, ${c} ${pct}%, ${base})`;
    const themeMixT = (c, pct) => `color-mix(in srgb, ${c} ${pct}%, transparent)`;
    function themeTokensFor(value) {
      const colors = themeColorsFor(value);
      if (!colors) return null;
      const { light: L, dark: D } = colors;
      return {
        // 蓝色阶整体重定向：link / info 按钮 / business 状态 / 气泡 / 侧栏高亮 / deep-diving
        // （含 label-deep-diving 的 color-mix(var(--dsw-static-deepseek-500)…) 派生）全部级联
        '--dsw-static-deepseek-500': { light: L, dark: L },
        '--dsw-static-deepseek-400': { light: D, dark: D },
        '--dsw-static-deepseek-450': { light: D, dark: D },
        '--dsw-static-deepseek-600': { light: themeMix(L, 62, '#16244a'), dark: themeMix(L, 62, '#16244a') },
        '--dsw-static-deepseek-100': { light: themeMix(L, 16, '#ffffff'), dark: themeMix(L, 16, '#ffffff') },
        '--dsw-static-deepseek-200': { light: themeMix(L, 28, '#ffffff'), dark: themeMix(L, 28, '#ffffff') },
        '--dsw-static-deepseek-50': { light: themeMix(L, 8, '#ffffff'), dark: themeMix(L, 8, '#ffffff') },
        '--dsw-static-deepseek-800': { light: themeMix(L, 30, '#283142'), dark: themeMix(L, 30, '#283142') },
        '--dsw-static-deepseek-900': { light: themeMix(L, 20, '#141a26'), dark: themeMix(L, 20, '#141a26') },
        // 别名层兜底：这三处的蓝是写死 hex / 直接引 blue 系，不走 deepseek 静态变量
        '--dsw-alias-bg-document-selection': { light: themeMixT(L, 40), dark: themeMixT(D, 40) },
        '--dsw-alias-onboarding-accent': { light: L, dark: L },
        '--dsw-alias-brand-primary-new-colorprimary-new-color': { light: L, dark: D },
        // 官方「accent 色」层（dsh web Settings→Theme，默认 violet）也在 overrideTokens 里把这批
        // alias 写成具体色值（body inline 实测：business-primary=#a78bfa 等 11 条），压住了官方 CSS
        // 的 var(--dsw-static-deepseek-*) 级联——必须同名覆盖成 var() 引用我们的静态阶，主色才全量联动。
        '--dsw-alias-brand-primary': { light: 'var(--dsw-static-deepseek-500)', dark: 'var(--dsw-static-deepseek-400)' },
        '--dsw-alias-button-primary-fill': { light: 'var(--dsw-static-deepseek-500)', dark: 'var(--dsw-static-deepseek-400)' },
        '--dsw-alias-button-primary-dimmed': { light: 'var(--dsw-static-deepseek-500)', dark: 'var(--dsw-static-deepseek-400)' },
        '--dsw-alias-state-business-primary': { light: 'var(--dsw-static-deepseek-500)', dark: 'var(--dsw-static-deepseek-400)' },
        '--dsw-alias-state-business-tertiary': { light: 'var(--dsw-static-deepseek-100)', dark: 'var(--dsw-static-deepseek-800)' },
        '--dsw-alias-brand-primary-soft': { light: themeMixT('var(--dsw-static-deepseek-500)', 12), dark: themeMixT('var(--dsw-static-deepseek-400)', 12) },
        '--dsw-alias-interactive-bg-hover': { light: themeMixT('var(--dsw-static-deepseek-500)', 10), dark: themeMixT('var(--dsw-static-deepseek-400)', 15) },
        '--dsw-alias-interactive-bg-active': { light: themeMixT('var(--dsw-static-deepseek-500)', 16), dark: themeMixT('var(--dsw-static-deepseek-400)', 24) },
        '--dsw-alias-markdown-tag': { light: themeMixT('var(--dsw-static-deepseek-500)', 18), dark: themeMixT('var(--dsw-static-deepseek-400)', 18) },
        '--dsw-specific-bubble-highlight': { light: themeMixT('var(--dsw-static-deepseek-500)', 16), dark: themeMixT('var(--dsw-static-deepseek-400)', 16) },
        '--dsw-focus-ring-color': { light: 'var(--dsw-static-deepseek-400)', dark: 'var(--dsw-static-deepseek-400)' },
      };
    }
    const THEME_SOURCE = NS;
    const themeState = { service: null, disposer: null };
    const THEME_ALIAS_OVERRIDE_KEYS = new Set([
      '--dsw-alias-brand-primary',
      '--dsw-alias-button-primary-fill',
      '--dsw-alias-button-primary-dimmed',
      '--dsw-alias-state-business-primary',
      '--dsw-alias-state-business-tertiary',
      '--dsw-alias-brand-primary-soft',
      '--dsw-alias-interactive-bg-hover',
      '--dsw-alias-interactive-bg-active',
      '--dsw-alias-markdown-tag',
      '--dsw-specific-bubble-highlight',
      '--dsw-focus-ring-color',
    ]);
    const THEME_OVERRIDE_STYLE_ID = NS + '-theme-overrides';
    function themeOverrideCss(tokens) {
      const light = [], dark = [];
      for (const [name, modes] of Object.entries(tokens)) {
        if (!THEME_ALIAS_OVERRIDE_KEYS.has(name)) continue;
        light.push(`${name}: ${modes.light} !important;`);
        dark.push(`${name}: ${modes.dark} !important;`);
      }
      if (!light.length) return '';
      return `body{${light.join('')}}body[data-ds-dark-theme]{${dark.join('')}}`;
    }
    function applyThemeOverrideStyle(css) {
      let el = document.getElementById(THEME_OVERRIDE_STYLE_ID);
      if (!css) { if (el) el.remove(); return; }
      if (!el) {
        el = document.createElement('style');
        el.id = THEME_OVERRIDE_STYLE_ID;
        document.head.append(el);
      }
      if (el.textContent !== css) el.textContent = css;
    }
    let _applyingThemeColor = false;
    let _lastThemeColorSig = null;
    function applyThemeColorNow(changedKey) {
      if (changedKey && changedKey !== PREF_KEYS.themeEnabled && changedKey !== PREF_KEYS.themeColor
        && changedKey !== PREF_KEYS.themeColorEnabled) return;
      // 值缓存去重：disposer()/overrideTokens() 内部会 publish pref，
      // 订阅回调同步再进本函数；若配置未变直接返回，切断 emit→apply 循环。
      const sig = (typeof readPref === 'function')
        ? String(readBoolPref(PREF_KEYS.themeColorEnabled, true)) + '|' + String(readPref(PREF_KEYS.themeColor, 'violet'))
        : '';
      if (sig && sig === _lastThemeColorSig) return;
      _lastThemeColorSig = sig;
      if (_applyingThemeColor) return;
      _applyingThemeColor = true;
      try {
      return _applyThemeColorNowInner(changedKey);
      } finally { _applyingThemeColor = false; }
    }
    function _applyThemeColorNowInner(changedKey) {
      if (themeState.disposer) {
        try { themeState.disposer(); } catch (_) {}
        themeState.disposer = null;
      }
      if (typeof readBoolPref !== 'function' || !readBoolPref(PREF_KEYS.themeColorEnabled, true)) {
        applyThemeOverrideStyle(null);
        return;
      }
      const tokens = themeTokensFor(readPref(PREF_KEYS.themeColor, 'violet'));
      if (!tokens) { applyThemeOverrideStyle(null); return; }
      // 独立安装降级：service 缺失时跳过 overrideTokens，但仍写 alias 覆盖层
      const service = themeState.service;
      if (service && typeof service.overrideTokens === 'function') {
        try { themeState.disposer = service.overrideTokens(THEME_SOURCE, tokens); }
        catch (err) { console.warn(LOG, 'overrideTokens failed:', err && err.message); }
      }
      applyThemeOverrideStyle(themeOverrideCss(tokens));
    }
    const THEME_FX_OPTIONS = [
      { id: 'solid', labelKey: 'theme.fx.solid' },
      { id: 'frosted', labelKey: 'theme.fx.frosted' },
      { id: 'liquid', labelKey: 'theme.fx.liquid' },
      { id: 'clear', labelKey: 'theme.fx.clear' },
    ];
    const THEME_TEXTURE_OPTIONS = [
      { id: 'none', labelKey: 'theme.texture.none' },
      { id: 'grain', labelKey: 'theme.texture.grain' },
      { id: 'paper', labelKey: 'theme.texture.paper' },
      { id: 'sand', labelKey: 'theme.texture.sand' },
      { id: 'grid', labelKey: 'theme.texture.grid' },
      { id: 'brushed', labelKey: 'theme.texture.brushed' },
      { id: 'dot', labelKey: 'theme.texture.dot' },
    ];
    // 「发光」从质感层面拆出来：独立、可与任意质感叠加的单选项（无 + 5 种光效），复用 EffectCard 卡片呈现。
    const THEME_GLOW_OPTIONS = [
      { id: 'off', labelKey: 'theme.glow.off' },
      { id: 'soft', labelKey: 'theme.glow.soft' },
      { id: 'neon', labelKey: 'theme.glow.neon' },
      { id: 'inner', labelKey: 'theme.glow.inner' },
      { id: 'aurora', labelKey: 'theme.glow.aurora' },
      { id: 'pulse', labelKey: 'theme.glow.pulse' },
    ];
    function readGlowMode() {
      const v = readPref(PREF_KEYS.themeGlow, 'off');
      if (v === true || v === 'glow' || v === 'soft') return 'soft';
      if (typeof v === 'string' && THEME_GLOW_OPTIONS.some((o) => o.id === v)) return v;
      return 'off';
    }
    const THEME_COMPOSER_BORDER_OPTIONS = [
      { id: 'default', labelKey: 'theme.composerBorder.default' },
      { id: 'dashed', labelKey: 'theme.composerBorder.dashed' },
      { id: 'solid', labelKey: 'theme.composerBorder.solid' },
      { id: 'dotted', labelKey: 'theme.composerBorder.dotted' },
      { id: 'glow', labelKey: 'theme.composerBorder.glow' },
      { id: 'gradient', labelKey: 'theme.composerBorder.gradient' },
      { id: 'double', labelKey: 'theme.composerBorder.double' },
      { id: 'corner', labelKey: 'theme.composerBorder.corner' },
    ];
    const THEME_BG_PRESETS = [
      { id: 'aurora', labelKey: 'theme.bg.preset.aurora' },
      { id: 'sunset', labelKey: 'theme.bg.preset.sunset' },
      { id: 'ocean', labelKey: 'theme.bg.preset.ocean' },
      { id: 'forest', labelKey: 'theme.bg.preset.forest' },
      { id: 'midnight', labelKey: 'theme.bg.preset.midnight' },
      { id: 'peach', labelKey: 'theme.bg.preset.peach' },
      { id: 'dots-dark', labelKey: 'theme.bg.dot.dark' },
      { id: 'dots-light', labelKey: 'theme.bg.dot.light' },
      { id: 'dots-tint', labelKey: 'theme.bg.dot.tint' },
    ];
    // ---------- 嵌入面板主题同步（第三方 iframe 面板跟随宿主明暗） ----------
    // 少数三方插件把自带 Web 面板用 iframe 嵌进来，并在 URL 上带 `theme=light|dark`。
    // 它们判明暗常见写法是「采样页面背景色 → 采不到就退 matchMedia(prefers-color-scheme)」，
    // 而 DSH 的 html/body 全透明、web 端 prefers-color-scheme 又跟随操作系统 ——
    // 于是「DSH 浅色 + 系统深色」会被传成 dark，面板整块黑底白字。
    // 这里在宿主侧兜底：读 DSH 真实主题（html[data-ds-theme-source] / body[data-ds-dark-theme]
    // / html 的 color-scheme），把命中 iframe 的 theme 参数改对。只改 iframe 自身 src，
    // 不碰宿主、不改三方样式；开关在设置页「其他」面板。
    const EMBED_THEME_PATTERNS = [/\/__bili\//];
    // ---------- 嵌入面板可读性注入（方案② 静态抬档 + 磨砂） ----------
    // billion-context 的「上下文」页用 iframe 嵌入，其 .embed 面文字只跟明暗、不跟主题 token，
    // 叠在会变的毛玻璃 / 壁纸上时说明文案会发灰。这里向同源 iframe 注入一小段 CSS：
    // 说明文字抬到 label-secondary、容器垫低浓度主题磨砂底（color-mix bg-layer-3 32%）。
    // 注意：iframe 是独立文档，backdrop-filter 采样不到父级壁纸（跨文档边界），
    // 故本场景「磨砂」只体现为半透明主题托底、不产生真实模糊——这是浏览器限制，不是 bug。
    // 宿主 --dsw-alias-* token 定义在宿主 body 上、不跨 iframe 继承，所以这里先读取宿主真实值
    // 再以字面量写进 iframe（主题切换时由 sweep 重新读取并覆盖）。
    const BILI_STYLE_ID = 'dsh-cockpit-bili-readability';
    const EMBED_SYNC_KEY = PREF_KEYS.embedThemeSync || (NS + '.embedThemeSync');
    function hostThemeIsDark() {
      try {
        const src = document.documentElement.getAttribute('data-ds-theme-source');
        if (src === 'dark') return true;
        if (src === 'light') return false;
      } catch (_) {}
      try {
        if (document.body && document.body.hasAttribute('data-ds-dark-theme')) return true;
      } catch (_) {}
      try {
        const cs = getComputedStyle(document.documentElement).colorScheme || '';
        if (cs.includes('dark')) return true;
        if (cs.includes('light')) return false;
      } catch (_) {}
      return false;
    }
    function rewriteEmbedTheme(iframe, dark) {
      const raw = iframe.getAttribute('src');
      if (!raw || !EMBED_THEME_PATTERNS.some((re) => re.test(raw))) return false;
      const want = dark ? 'dark' : 'light';
      // bili 的 src 是 `…?embed=1&theme=dark#/session/<id>`，只替换 ? 查询段，不动 hash 路由
      const hashAt = raw.indexOf('#');
      const head = hashAt === -1 ? raw : raw.slice(0, hashAt);
      const tail = hashAt === -1 ? '' : raw.slice(hashAt);
      const nextHead = /([?&])theme=[^&]*/.test(head)
        ? head.replace(/([?&]theme=)[^&]*/, (_m, p) => p + want)
        : head + (head.includes('?') ? '&' : '?') + 'theme=' + want;
      if (nextHead + tail === raw) return false;
      iframe.setAttribute('src', nextHead + tail);
      return true;
    }
    function hostToken(name) {
      try { return (getComputedStyle(document.body).getPropertyValue(name) || '').trim(); }
      catch (_) { return ''; }
    }
    function buildBiliReadabilityCss() {
      const dark = hostThemeIsDark();
      const lp = hostToken('--dsw-alias-label-primary');
      const ls = hostToken('--dsw-alias-label-secondary');
      const lt = hostToken('--dsw-alias-label-tertiary');
      const b3 = hostToken('--dsw-alias-bg-layer-3');
      const brand = hostToken('--dsw-alias-brand-primary');
      if (!ls && !b3) return '';
      const sec = ls || 'currentColor';
      const ter = lt || sec;
      // 气泡玻璃：与 dsh-cockpit 的会话气泡 / 插件运维列表同一套 mBg / mBorder / mShadow。
      // 默认白 52%（读 avatarBubbleAlpha）或深色 rgba(40,42,52,52%)；关掉气泡玻璃时回实色。
      const aRaw = Number(readPref(PREF_KEYS.avatarBubbleAlpha, 52));
      const alpha = Math.max(0, Math.min(100, isFinite(aRaw) ? aRaw : 52)) / 100;
      const glassOn = readBoolPref(PREF_KEYS.avatarGlassLeft, true);
      const panel = glassOn
        ? (dark ? `rgba(40,42,52,${alpha})` : `rgba(255,255,255,${alpha})`)
        : (b3 || (dark ? '#353638' : '#ffffff'));
      const panelSoft = glassOn
        ? (dark ? `rgba(40,42,52,${Math.max(0, alpha - 0.08)})` : `rgba(255,255,255,${Math.max(0, alpha - 0.08)})`)
        : panel;
      const borderC = dark ? 'rgba(255,255,255,.14)' : 'rgba(255,255,255,.6)';
      const shadow = '0 6px 20px rgba(31,35,48,.10), inset 0 1px 0 ' + (dark ? 'rgba(255,255,255,.06)' : 'rgba(255,255,255,.55)');
      return [
        '/* dsh-cockpit: 嵌入面板主题适配（方案② 气泡玻璃） */',
        // 关键 1：把 canvas 底色去掉并重置 color-scheme，让 iframe 透出宿主主题背景 / 壁纸
        //         （bili 原本把 canvas 锁在 github 白/黑，跟宿主主题和壁纸都不融合）。
        ':root{ color-scheme: normal !important; }',
        'html, body{ background: transparent !important; }',
        // 关键 2：文字与表面全部改从宿主主题 token 派生（不再用 bili 自带 github 调色板）
        ':root{',
        lp ? `  --text: ${lp} !important;` : '',
        `  --text-muted: ${sec} !important;`,
        `  --text-faint: ${ter} !important;`,
        `  --border: ${borderC} !important;`,
        `  --border-soft: ${dark ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.06)'} !important;`,
        `  --bg-elev: ${panel} !important;`,
        `  --bg-muted: ${panelSoft} !important;`,
        brand ? `  --accent: ${brand} !important;` : '',
        '}',
        // 关键 3：卡片 / 统计块 / 折叠块统一套「同名气泡玻璃」：半透明底 + 圆角 14 + 描边 + 轻阴影
        'body.embed .card, body.embed .stat, body.embed details.seam-ev, body.embed .banner{',
        `  background: ${panel} !important;`,
        `  border: 1px solid ${borderC} !important;`,
        '  border-radius: 14px !important;',
        `  box-shadow: ${shadow} !important;`,
        '  overflow: hidden;',
        '}',
      ].filter(Boolean).join('\n');
    }
    function injectBiliReadability(iframe) {
      let doc;
      try { doc = iframe.contentDocument; } catch (_) { return; }
      if (!doc || !doc.head || !doc.body) return;
      if (!doc.body.classList || !doc.body.classList.contains('embed')) return;
      const css = buildBiliReadabilityCss();
      if (!css) return;
      let st = doc.getElementById(BILI_STYLE_ID);
      if (!st) {
        st = doc.createElement('style');
        st.id = BILI_STYLE_ID;
        doc.head.appendChild(st);
      }
      if (st.textContent !== css) st.textContent = css;
    }
    function installEmbedThemeSync(ctx) {
      if (typeof MutationObserver === 'undefined' || !document.body) return;
      let queued = false;
      const schedule = () => {
        if (queued) return;
        queued = true;
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(sweep);
        else setTimeout(sweep, 0);
      };
      const sweep = () => {
        queued = false;
        const enabled = readBoolPref(PREF_KEYS.embedThemeSync || EMBED_SYNC_KEY, true);
        const dark = hostThemeIsDark();
        let frames;
        try { frames = document.querySelectorAll('iframe[src]'); } catch (_) { return; }
        for (const f of frames) {
          try {
            const raw = f.getAttribute('src') || '';
            const isBili = EMBED_THEME_PATTERNS.some((re) => re.test(raw));
            if (!enabled) continue;
            rewriteEmbedTheme(f, dark);
            if (isBili) {
              if (!f.__dshCpThemeLoadBound) {
                f.__dshCpThemeLoadBound = true;
                f.addEventListener('load', schedule);
              }
              injectBiliReadability(f);
            }
          } catch (_) {}
        }
      };
      const bodyMo = new MutationObserver(schedule);
      bodyMo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'data-ds-dark-theme'] });
      const rootMo = new MutationObserver(schedule);
      try {
        rootMo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-ds-theme-source', 'data-ds-dark-theme'] });
      } catch (_) {}
      const onNav = () => schedule();
      window.addEventListener('hashchange', onNav);
      window.addEventListener('popstate', onNav);
      subPref(schedule); // 原分片用全局偏好订阅：改走 core 延迟订阅队列
      schedule();
      ctx.effect(() => () => {
        bodyMo.disconnect();
        rootMo.disconnect();
        window.removeEventListener('hashchange', onNav);
        window.removeEventListener('popstate', onNav);
      }, LOG + ' embed theme sync');
    }
    // ── 首次安装探测 + 主题同步注册（features/29.js:129-140 + 40.js:408-479 精简）──────
    function detectThemeOnce() {
      try {
        const KEY = PREF_KEYS.themeSeen || (NS + '.themeSeen');
        if (lsGetItem && !lsGetItem(KEY)) {
          if (lsSetItem) lsSetItem(KEY, '1');
          if (writePref) writePref(PREF_KEYS.themeColor, 'violet'); // 枚举值，不能写 true
        }
      } catch (_) {}
    }
    function installThemeSyncs(ctx) {
      detectThemeOnce();
      // 不订阅 applyThemeColorNow 到 pref emit：writePref(主题色) 已在设置页显式调用
      // applyThemeColorNow（_tail.js pickColor/customApply），而 overrideTokens/disposer 内部
      // 还会 publish pref，同步订阅会形成 emit→apply→publish→emit 死循环。深浅色由下方
      // MutationObserver 单独处理即可。
      // 跟 core 拿 theme service；缺失时 applyThemeColorNow 走 alias 自持降级
      try {
        ctx.inject(['theme'], (scope) => {
          themeState.service = (scope && scope.theme) || null;
          applyThemeColorNow();
        });
      } catch (err) {
        console.warn(LOG, 'inject theme failed:', err && err.message);
      }
      // 深浅色切换重投影（alias 覆盖层本身按 body[data-ds-dark-theme] 自动切换，这里补刷新）
      try {
        if (typeof MutationObserver !== 'undefined' && document.documentElement) {
          const mo = new MutationObserver(() => applyThemeColorNow());
          mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-ds-theme-source', 'data-ds-dark-theme'] });
          ctx.effect(() => () => mo.disconnect(), LOG + ' appearance');
        }
      } catch (_) {}
      installEmbedThemeSync(ctx);
      applyThemeColorNow();
    }    // ══════════ 设置页（theme 六分节） + 注册（照 dsh-cockpit-nav 结构）══════════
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

    function ThemePage() {
      const color = usePref(PREF_KEYS.themeColor, 'violet');
      const effect = usePref(PREF_KEYS.themeEffect, 'frosted');
      const texture = usePref(PREF_KEYS.themeTexture, 'none');
      const glow = readGlowMode();
      const composerBorder = usePref(PREF_KEYS.themeComposerBorder, 'default');
      const bgPreset = usePref(PREF_KEYS.themeBgPreset, '');

      return h('div', { className: `${NS}-theme-page` },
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

    function register(ctx) {
      // 聚合包在场就让位（features/40.js 已装配完整 theme 设置页与视觉链）
      try {
        if (ctx && typeof ctx.get === 'function' && ctx.get('cockpitExtensions')) {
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
