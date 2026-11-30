    // ══════════ theme 内联逻辑（features/01, 27, 28, 16, 17, 29.js 提取，够用版）══════════
    // normalizeHex（features/01.js:16-23）——自定义主题色校验/归一化
    const HEX_RE = /^#[0-9a-fA-F]{6}$/;
    function normalizeHex(raw) {
      if (typeof raw !== 'string') return null;
      let s = raw.trim().toLowerCase();
      if (s[0] !== '#') s = '#' + s;
      if (/^#[0-9a-f]{3}$/.test(s)) s = '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
      return HEX_RE.test(s) ? s : null;
    }

    // ── 主题色常量（features/27.js:7-66）────────────────────────────────────────────
    const THEME_PRESETS = [
      // 色环顺序：紫 → 官方蓝 → 青 → 青绿 → 橙 → 红 → 玫红 → 粉
      { id: 'violet',   light: '#7c3aed', dark: '#a78bfa', labelKey: 'theme.color.violet' },
      { id: 'official', light: '#4176e6', dark: '#7aaaff', labelKey: 'theme.color.official' },
      { id: 'cyan',     light: '#06b6d4', dark: '#22d3ee', labelKey: 'theme.color.cyan' },
      { id: 'teal',     light: '#14b8a6', dark: '#2dd4bf', labelKey: 'theme.color.teal' },
      { id: 'amber',    light: '#f59e0b', dark: '#f7ad31', labelKey: 'theme.color.amber' },
      { id: 'red',      light: '#ef4444', dark: '#f25a5a', labelKey: 'theme.color.red' },
      { id: 'rose',     light: '#f43f5e', dark: '#fb7185', labelKey: 'theme.color.rose' },
      { id: 'pink',     light: '#ec4899', dark: '#f472b6', labelKey: 'theme.color.pink' },
      // 经典 Linux 发行版套餐：accent 之外还带标志性底色（bg），与主题色联动切换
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
        return hex ? { light: hex, dark: hex } : null;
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

    /** 主题色 → overrideTokens token 表。键必须 {light,dark} 成对（官方运行时校验）。 */
    function themeTokensFor(value) {
      const colors = themeColorsFor(value);
      if (!colors) return null;
      const { light: L, dark: D } = colors;
      return {
        '--dsw-static-deepseek-500': { light: L, dark: L },
        '--dsw-static-deepseek-400': { light: D, dark: D },
        '--dsw-static-deepseek-450': { light: D, dark: D },
        '--dsw-static-deepseek-600': { light: themeMix(L, 62, '#16244a'), dark: themeMix(L, 62, '#16244a') },
        '--dsw-static-deepseek-100': { light: themeMix(L, 16, '#ffffff'), dark: themeMix(L, 16, '#ffffff') },
        '--dsw-static-deepseek-200': { light: themeMix(L, 28, '#ffffff'), dark: themeMix(L, 28, '#ffffff') },
        '--dsw-static-deepseek-50': { light: themeMix(L, 8, '#ffffff'), dark: themeMix(L, 8, '#ffffff') },
        '--dsw-static-deepseek-800': { light: themeMix(L, 30, '#283142'), dark: themeMix(L, 30, '#283142') },
        '--dsw-static-deepseek-900': { light: themeMix(L, 20, '#141a26'), dark: themeMix(L, 20, '#141a26') },
        '--dsw-alias-bg-document-selection': { light: themeMixT(L, 40), dark: themeMixT(D, 40) },
        '--dsw-alias-onboarding-accent': { light: L, dark: L },
        '--dsw-alias-brand-primary-new-colorprimary-new-color': { light: L, dark: D },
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

    // ── 主题色应用链（features/27.js:106-149 + 28.js:2380-2410，精简降级版）───────────
    const THEME_SOURCE = NS;
    const themeState = { service: null, disposer: null };
    const THEME_ALIAS_OVERRIDE_KEYS = new Set([
      '--dsw-alias-brand-primary', '--dsw-alias-button-primary-fill',
      '--dsw-alias-button-primary-dimmed', '--dsw-alias-state-business-primary',
      '--dsw-alias-state-business-tertiary', '--dsw-alias-brand-primary-soft',
      '--dsw-alias-interactive-bg-hover', '--dsw-alias-interactive-bg-active',
      '--dsw-alias-markdown-tag', '--dsw-specific-bubble-highlight',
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

    // ── 六分节选项常量（features/27.js:634-753, 1045-1052，精简）────────────────────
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
    // 输入框描边是枚举 pref（不能当布尔写 true）——features/27.js:814-823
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

    // ── 嵌入面板主题同步（features/16.js 全量 + 17.js 精简，旧订阅 API→subPref）──
    const EMBED_THEME_PATTERNS = [/\/__bili\//];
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
      // 气泡玻璃：与会话气泡同一套 mBg / mBorder / mShadow，颜色从宿主主题 token 派生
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
        '/* dsh-cockpit-theme: 嵌入面板主题适配 */',
        ':root{ color-scheme: normal !important; }',
        'html, body{ background: transparent !important; }',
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
    }
