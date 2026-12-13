// @@stmt:0
    function normalizeHex(raw) {
      if (typeof raw !== 'string') return null;
      let s = raw.trim().toLowerCase();
      if (s[0] !== '#') s = '#' + s;
      if (/^#[0-9a-f]{3}$/.test(s)) s = '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
      return HEX_RE.test(s) ? s : null;
    }
// @@stmt:1
    const themePresetHex = (value) => {
      const colors = themeColorsFor(value);
      return colors ? colors.light : null;
    };
// @@stmt:2
    let _applyingThemeColor = false;
// @@stmt:3
    let _lastThemeColorSig = null;
// @@stmt:4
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
// @@stmt:5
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
// @@stmt:6
    function readGlowMode() {
      const v = readPref(PREF_KEYS.themeGlow, 'off');
      if (v === true || v === 'glow' || v === 'soft') return 'soft';
      if (typeof v === 'string' && THEME_GLOW_OPTIONS.some((o) => o.id === v)) return v;
      return 'off';
    }
// @@stmt:7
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
// @@stmt:8
    const EMBED_SYNC_KEY = PREF_KEYS.embedThemeSync || (NS + '.embedThemeSync');
// @@stmt:9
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
// @@stmt:10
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
// @@stmt:11
    function hostToken(name) {
      try { return (getComputedStyle(document.body).getPropertyValue(name) || '').trim(); }
      catch (_) { return ''; }
    }
// @@stmt:12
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
// @@stmt:13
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
// @@stmt:14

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
// @@stmt:15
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
