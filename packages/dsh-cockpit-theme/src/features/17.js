    // ---------- 嵌入面板可读性注入（方案② 静态抬档 + 磨砂） ----------
    // billion-context 的「上下文」页用 iframe 嵌入，其 .embed 面文字只跟明暗、不跟主题 token，
    // 叠在会变的毛玻璃 / 壁纸上时说明文案会发灰。这里向同源 iframe 注入一小段 CSS：
    // 说明文字抬到 label-secondary、容器垫低浓度主题磨砂底（color-mix bg-layer-3 32%）。
    // 注意：iframe 是独立文档，backdrop-filter 采样不到父级壁纸（跨文档边界），
    // 故本场景「磨砂」只体现为半透明主题托底、不产生真实模糊——这是浏览器限制，不是 bug。
    // 宿主 --dsw-alias-* token 定义在宿主 body 上、不跨 iframe 继承，所以这里先读取宿主真实值
    // 再以字面量写进 iframe（主题切换时由 sweep 重新读取并覆盖）。
    const BILI_STYLE_ID = 'dsh-cockpit-bili-readability';
    function hostToken(name) {
      try {
        const v = getComputedStyle(document.body).getPropertyValue(name);
        return (v || '').trim();
      } catch { return ''; }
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
      try { doc = iframe.contentDocument; } catch { return; }
      if (!doc || !doc.head || !doc.body) return;
      // 只处理 billion-context 的 embed 面（body.embed），别误伤别的 iframe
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

    // 宿主侧玻璃：直接给 iframe 元素本身铺「方案②气泡玻璃」当整体背景。
    // 依据（实测）：billion-context 的 ?embed=1 页面 html/body 是透明的——洋红底测试里
    // 内容文字直接浮在洋红上、卡片无实底，说明 iframe 内部是透明的。既然透明，
    // 那在【宿主侧】给 iframe 元素设背景色 + backdrop-filter，就等于「整体背景加一层
    // 气泡玻璃」，内容自然浮在玻璃上；跨域不影响（改的是 iframe 元素，不是它的文档），
    // 也就不用开 adminRelay 中继。backdrop-filter 在宿主文档里，能真实采样壁纸做模糊。
    function styleBiliFrameGlass(f, on) {
      // 玻璃铺在 iframe 的【外层容器】上：该容器同时包住顶部的「刷新/打开 Web UI」按钮行，
      // 这样按钮行与 iframe 内容共用同一张卡（否则按钮行是裸在壁纸上的、没有背景）。
      // iframe 自身改成透明，内部内容自然浮在容器玻璃上，整体是一张玻璃卡。
      let wrap = null;
      try {
        const slot = f.closest('[data-slot="conversation.view"]');
        // 0.3.0-rc.1 起 conversation.view 变成 list 槽，每个 entry 外面套了一层
        // <div data-plugin data-slot-item style="display:contents">。这层不生成盒子，
        // 把 background / backdrop-filter / border-radius 铺上去等于没铺（整块透明），
        // 而 iframe 自身又是 transparent，结果就是「没有背景层」。
        // 逐层下钻到第一个真正生成盒子的元素；老版本没有这层包装，循环一次也不进，行为不变。
        let node = slot && slot.firstElementChild;
        for (let i = 0; node && i < 8; i++) {
          let display = '';
          try { display = getComputedStyle(node).display; } catch { display = ''; }
          if (display !== 'contents') break;
          node = node.firstElementChild;
        }
        wrap = node || f.parentElement || null;
      } catch { wrap = f.parentElement || null; }
      const PROPS = ['background', 'backdrop-filter', '-webkit-backdrop-filter', 'border', 'border-radius', 'box-shadow', 'box-sizing'];
      const resetAll = () => {
        for (const p of PROPS) { try { f.style.removeProperty(p); } catch { /* ignore */ } }
        if (wrap && wrap !== f) { for (const p of PROPS) { try { wrap.style.removeProperty(p); } catch { /* ignore */ } } }
        f.__dshCpBiliGlassOn = false;
      };
      if (!on) { resetAll(); return; }
      const dark = hostThemeIsDark();
      const aRaw = Number(readPref(PREF_KEYS.avatarBubbleAlpha, 52));
      const alpha = Math.max(0, Math.min(100, isFinite(aRaw) ? aRaw : 52)) / 100;
      const bRaw = Number(readPref(PREF_KEYS.avatarBubbleBlur, 18));
      const blur = Math.max(0, Math.min(60, isFinite(bRaw) ? bRaw : 18));
      const glassOn = readBoolPref(PREF_KEYS.avatarGlassLeft, true);
      if (!glassOn) { resetAll(); return; }
      const bg = dark ? `rgba(40,42,52,${alpha})` : `rgba(255,255,255,${alpha})`;
      const borderC = dark ? 'rgba(255,255,255,.14)' : 'rgba(255,255,255,.6)';
      const shadow = '0 6px 20px rgba(31,35,48,.10), inset 0 1px 0 ' + (dark ? 'rgba(255,255,255,.06)' : 'rgba(255,255,255,.55)');
      const fx = `blur(${blur}px) saturate(160%)`;
      try {
        const host = (wrap && wrap !== f) ? wrap : f;
        host.style.boxSizing = 'border-box';
        host.style.background = bg;
        host.style.setProperty('backdrop-filter', fx);
        host.style.setProperty('-webkit-backdrop-filter', fx);
        host.style.border = '1px solid ' + borderC;
        host.style.borderRadius = '14px';
        host.style.boxShadow = shadow;
        if (host === wrap) {
          // iframe 透明，让容器玻璃透上来（避免双层底、避免方角压住圆角卡）
          f.style.background = 'transparent';
          f.style.border = '0';
          f.style.borderRadius = '0';
          f.style.boxShadow = 'none';
        }
        f.__dshCpBiliGlassOn = true;
      } catch { /* ignore */ }
    }

    function installEmbedThemeSync(ctx) {
      if (typeof MutationObserver === 'undefined' || !document.body) return;
      let queued = false;
      const sweep = () => {
        queued = false;
        const enabled = readBoolPref(PREF_KEYS.embedThemeSync, true);
        const dark = hostThemeIsDark();
        let frames;
        try { frames = document.querySelectorAll('iframe[src]'); } catch { return; }
        for (const f of frames) {
          try {
            const raw = f.getAttribute('src') || '';
            const isBili = EMBED_THEME_PATTERNS.some((re) => re.test(raw));
            if (!enabled) {
              // 关掉开关时把之前铺在 iframe 上的玻璃清掉
              if (isBili) styleBiliFrameGlass(f, false);
              continue;
            }
            rewriteEmbedTheme(f, dark);
            if (isBili) {
              // 关键：在宿主侧直接给 iframe 元素铺方案②气泡玻璃当整体背景（跨域也生效）。
              styleBiliFrameGlass(f, true);
              // 若同源（开了中继）再顺手把说明文字抬档；跨域时 contentDocument 会静默跳过。
              if (!f.__dshCpBiliLoadBound) {
                f.__dshCpBiliLoadBound = true;
                f.addEventListener('load', schedule);
              }
              injectBiliReadability(f);
            }
          } catch { /* ignore */ }
        }
      };
      const schedule = () => {
        if (queued) return;
        queued = true;
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(sweep);
        else setTimeout(sweep, 0);
      };
      // iframe 插入 / 属性变化：body 子树（childList 抓新增，attributeFilter 抓后补 src）
      const bodyMo = new MutationObserver(schedule);
      bodyMo.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['src', 'data-ds-dark-theme'],
      });
      // 主题属性打在 html 上（body 子树观察不到），单独盯根节点
      const rootMo = new MutationObserver(schedule);
      try {
        rootMo.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ['data-ds-theme-source', 'data-ds-dark-theme'],
        });
      } catch { /* ignore */ }
      // 主题切换后偏好订阅也补一枪；路由（#/session/…）变化也会重建 iframe
      const onNav = () => schedule();
      window.addEventListener('hashchange', onNav);
      window.addEventListener('popstate', onNav);
      prefListeners.add(schedule);
      schedule();
      ctx.effect(() => () => {
        bodyMo.disconnect();
        rootMo.disconnect();
        window.removeEventListener('hashchange', onNav);
        window.removeEventListener('popstate', onNav);
        prefListeners.delete(schedule);
      }, 'dsh-cockpit: embed theme sync');
    }
