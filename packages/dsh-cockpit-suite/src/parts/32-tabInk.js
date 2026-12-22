    // ===== 会话标签条 · 方案B：逐标签采样壁纸局部亮度 → 自适应深浅字 + 光晕；激活胶囊品牌轻染 =====
    // 只在「有静态壁纸图」时启用（host 上打 data-tb-wall="1"）；无壁纸/预设渐变/动图时回落到原生 label token。
    // 采样源＝壁纸层当前真正绘制的背景图 URL（浅色主题是 bgLift 提亮版、深色是原图），按背景 background-size:cover 反向映射到图坐标。
    let tabColorTimer = 0;
    let tabWallCanvas = null;
 // { url, ready, cv, cw, ch, imgNatW, imgNatH }
    const tabWallImgCache = new Map();
    function scheduleTabbarColors() {
      if (typeof document === 'undefined') return;
      if (tabColorTimer) return;
      tabColorTimer = setTimeout(() => {
        tabColorTimer = 0;
        try { refreshTabbarColors(); } catch (e) { /* ignore */ }
        try { refreshHeaderColors(); } catch (e) { /* ignore */ }
      }, 60);
    }
    // header 一行按钮（右上/视图行/Creator mode label）逐按钮采样其背后壁纸亮度 → data-hdr-fg 极性：
    // 暗壁纸区=light→图标翻白+深晕，亮壁纸区=dark→图标翻黑+浅晕。跟 tabbar 同款工具链/同款判据，
    // 任意壁纸都能看清；无静态壁纸(渐变/动图/关闭)时清掉标记，回落到静态 label-primary token 兜底。
    function refreshHeaderColors() {
      if (typeof document === 'undefined') return;
      const btns = document.querySelectorAll(THEME_COMPOSER_CHIP_HEADER_LIFT_SEL);
      const url = lastBgImageUrl();
      if (!url) {
        const vink = programmaticBgInk() || videoInk();
        if (vink) btns.forEach((b) => b.setAttribute('data-hdr-fg', vink));
        else btns.forEach((b) => b.removeAttribute('data-hdr-fg'));
        return;
      }
      const layer = document.getElementById(THEME_BG_LAYER_ID);
      const cvObj = getTabWallCanvas(url);
      if (!layer || !cvObj) { btns.forEach((b) => b.removeAttribute('data-hdr-fg')); return; }
      const lr = layer.getBoundingClientRect();
      if (!lr.width || !lr.height) return;
      const scale = Math.max(lr.width / cvObj.imgNatW, lr.height / cvObj.imgNatH);
      const offX = (lr.width - cvObj.imgNatW * scale) / 2;
      const offY = (lr.height - cvObj.imgNatH * scale) / 2;
      // 全局壁纸亮度：整幅偏暗就统一用白墨。噪点/大面积暗底时，逐按钮平均会被局部亮斑带偏
      // →个别元素(如会话标题)误判深墨压回深壁纸上（用户 2026-11-22 报"标题/页签又看不清"的根因）。
      // 仅当整幅明显偏亮才走逐点 WCAG 二选一。
      let globalL = 0;
      try { const g = tabRegionColor(cvObj, 0, 0, cvObj.imgNatW, cvObj.imgNatH); if (g) globalL = relLuminance(g.r, g.g, g.b); } catch (e) { /* ignore */ }
      const forceWhite = globalL > 0.02 && globalL < 0.40;
      // 判据：谁的对比度更高就用谁（WCAG 同款算法），中灰区让白墨带 15% 偏好——
      // 噪点壁纸里黑细线特别容易被暗斑吞掉，宁可用白墨+黑晕在灰底上也比黑墨清楚。
      // 旧版用固定亮度阈值 0.45（>0.45 才黑墨），中灰噪点(0.22~0.44)全被判成暗底→白墨压灰底，
      // 用户 2026-11-19 报「右上搜索/更多仍然看不见」就是这个 bug。
      const HDR_LIGHT_L = 0.910; // 白墨 #f7f5ef
      const HDR_DARK_L = 0.0061; // 黑墨 #12141a
      btns.forEach((b) => {
        let br; try { br = b.getBoundingClientRect(); } catch (e) { return; }
        if (!br.width) return;
        const st = tabRegionColor(cvObj,
          (br.left - lr.left - offX) / scale, (br.top - lr.top - offY) / scale,
          (br.right - lr.left - offX) / scale, (br.bottom - lr.top - offY) / scale);
        if (!st) { b.removeAttribute('data-hdr-fg'); return; }
        // 判极性必须按「图标真正压着的底」算，而不是裸壁纸——中间还隔着两层半透明面：
        // ①header 自己的底（bg-base 提亮/压暗一档）②按钮自己的玻璃芯片（白 16% + blur + saturate）。
        // 只采壁纸会把浅灰芯片当暗底 → 白墨压在提亮后的芯片上，还是看不见
        // （用户 2026-11-19 二次投诉「右上搜索/更多仍然看不见」的真因，真机逐点比对确认）。
        const parseRgba = (css) => {
          const s = String(css || '');
          // color(srgb 1 1 1 / .25) 这种写法 r/g/b 是 0~1 浮点，普通 rgb()/rgba() 是 0~255
          const m = s.match(/[\d.]+/g);
          if (!m || m.length < 3) return null;
          const isFloatFmt = /^color\(/i.test(s);
          const k = isFloatFmt ? 255 : 1;
          const a = m.length >= 4 ? parseFloat(m[3]) : 1;
          return [+m[0] * k, +m[1] * k, +m[2] * k, a];
        };
        const dropOver = (rgba, base) => (rgba && rgba[3] > 0.01)
          ? [rgba[0] * rgba[3] + base[0] * (1 - rgba[3]), rgba[1] * rgba[3] + base[1] * (1 - rgba[3]), rgba[2] * rgba[3] + base[2] * (1 - rgba[3])]
          : base;
        let bg = [st.r, st.g, st.b];
        let isGlass = false; try { isGlass = b.matches(THEME_COMPOSER_CHIP_HEADER_GLASS_SEL); } catch (e) { /* ignore */ }
        // 裸壁纸+header 底 的亮度：用来判断芯片要不要「加强」（暗壁纸上 16% 白芯片=隐身）
        // 极性按「裸壁纸」判：header 自己那层半透明白玻璃（约 25% 白）是 cockpit 铺的装饰，
        // 若并进采样会把暗壁纸抬成"中亮"→误判深墨，而实际观感仍以壁纸为主
        // （用户 2026-11-22 报顶部标题/页签在深壁纸上又看不清）。故不再把 header 底色并入。
        let wallL = relLuminance(bg[0], bg[1], bg[2]);
        try {
          const own = parseRgba(getComputedStyle(b).backgroundColor);
          const chipAlpha = own ? own[3] : 0;
          if (isGlass && chipAlpha > 0.05) {
            // 统一用与输入框底部按钮同款的 16% 白玻璃芯片（不再按壁纸亮度升到 .55 强白，
            // 用户 2026-11-19 明确「顶部按钮要和底部完全一样」，强档会显得过亮）。
            b.removeAttribute('data-hdr-chip');
            bg = dropOver([255, 255, 255, 0.16], bg);
          } else {
            b.removeAttribute('data-hdr-chip');
            bg = dropOver(own, bg);
          }
        } catch (e) { /* ignore */ }
        let bgL = relLuminance(bg[0], bg[1], bg[2]);
        // 统一按「图标真正压着的合成底色」算对比度：黑墨/白墨谁对比度高用谁，中灰区给白墨 15% 偏好
        // （噪点壁纸里黑细线容易被暗斑吞掉，白墨+黑晕在灰底上更稳）。
        // 注意：绝不能按「有没有玻璃芯片」写死墨色——芯片只有 16% 白，压在深色壁纸上仍是深灰，
        // 浅色主题写死黑墨会在深壁纸区变成「黑图标压深灰芯片」再次看不见（用户 2026-11-19 报「没效果」）。
        const cWhite = (HDR_LIGHT_L + 0.05) / (bgL + 0.05);
        const cDark = (bgL + 0.05) / (HDR_DARK_L + 0.05);
        const dark = forceWhite ? false : (cDark > cWhite * 1.15);
        // 右栏「视图底衬」生效时，按钮实际压在衬底（浅 .5 白 / 深 .5 暗）上，而不是裸壁纸——
        // 继续按裸壁纸判极性会给白墨，压在近白衬底上就隐形（用户 2026-12-12 报按钮看不见）。
        // 对衬底起作用的面板内按钮强制按衬底极性上墨：浅衬底→深墨，深衬底→浅墨。
        try {
          const rp = b.closest('[data-sidebar-right-panel]');
          if (rp) {
            const rMode = rp.getAttribute('data-sidebar-right-panel') || '';
            const rBacking = readPref(PREF_KEYS.rightbarBacking, 'fullscreen');
            if (rBacking === 'always' || (rBacking === 'fullscreen' && rMode === 'fullscreen')) {
              const darkBacking = !!(typeof document !== 'undefined' && document.body && document.body.hasAttribute('data-ds-dark-theme'));
              b.setAttribute('data-hdr-fg', darkBacking ? 'light' : 'dark');
              return;
            }
          }
        } catch (e) { /* ignore */ }
        b.setAttribute('data-hdr-fg', dark ? 'dark' : 'light');
      });
    }
    function lastBgImageUrl() {
      const layer = document.getElementById(THEME_BG_LAYER_ID);
      if (!layer) return '';
      const bi = layer.style.backgroundImage || '';
      let url = '';
      try {
        const re = /url\((['"]?)([^'")]+)\1\)/g; let m;
        while ((m = re.exec(bi))) url = m[2];
      } catch (e) { /* ignore */ }
      return url;
    }
    function buildTabWallCanvas(url, img) {
      if (tabWallCanvas && tabWallCanvas.url === url && tabWallCanvas.ready) return tabWallCanvas;
      const nw = img.naturalWidth || img.width; const nh = img.naturalHeight || img.height;
      if (!nw || !nh) return null;
      const max = 1000; const s = Math.min(1, max / Math.max(nw, nh));
      const cw = Math.max(1, Math.round(nw * s)); const ch = Math.max(1, Math.round(nh * s));
      const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
      const cx = cv.getContext('2d', { willReadFrequently: true });
      if (!cx) return null;
      cx.drawImage(img, 0, 0, cw, ch);
      tabWallCanvas = { url, ready: true, cv, cw, ch, imgNatW: nw, imgNatH: nh };
      return tabWallCanvas;
    }
    function getTabWallCanvas(url) {
      if (!url) return null;
      if (tabWallCanvas && tabWallCanvas.url === url && tabWallCanvas.ready) return tabWallCanvas;
      let img = tabWallImgCache.get(url);
      if (!img) {
        img = new Image();
        img.onload = () => { try { buildTabWallCanvas(url, img); } catch (e) { /* ignore */ } scheduleTabbarColors(); };
        img.onerror = () => { /* ignore */ };
        try { img.src = url; } catch (e) { return null; }
        tabWallImgCache.set(url, img);
        return null;
      }
      if (!img.complete || !img.naturalWidth) return null;
      try { return buildTabWallCanvas(url, img); } catch (e) { return null; }
    }
    function tabRegionColor(cvObj, ix0, iy0, ix1, iy1) {
      const { cv, cw, ch, imgNatW, imgNatH } = cvObj;
      const kx = cw / imgNatW; const ky = ch / imgNatH;
      let x0 = Math.floor(ix0 * kx); let x1 = Math.ceil(ix1 * kx);
      let y0 = Math.floor(iy0 * ky); let y1 = Math.ceil(iy1 * ky);
      x0 = Math.max(0, Math.min(cw - 1, x0)); x1 = Math.max(x0 + 1, Math.min(cw, x1));
      y0 = Math.max(0, Math.min(ch - 1, y0)); y1 = Math.max(y0 + 1, Math.min(ch, y1));
      let d;
      try { d = cv.getContext('2d', { willReadFrequently: true }).getImageData(x0, y0, x1 - x0, y1 - y0).data; }
      catch (e) { return null; }
      let sr = 0, sg = 0, sb = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 26) continue;
        sr += d[i]; sg += d[i + 1]; sb += d[i + 2];
        n++;
      }
      if (!n) return null;
      return { r: sr / n, g: sg / n, b: sb / n };
    }
    function relLuminance(r, g, b) {
      const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    }
    // CSS 里两套文字墨色的相对亮度（#f7f5ef≈0.910 / #12141a≈0.0061），用于挑对比度更高的那一种
    const TB_LIGHT_L = 0.910;
    const TB_DARK_L = 0.0061;
    // 视频/动图壁纸没有静态图 URL（lastBgImageUrl 为空），逐点采样会整体退化。
    // 直接从 <video> 当前帧做同步亮度采样，让 header/tabbar/hero/rightbar 的守卫在视频壁纸下也生效。
    function liveBgVideoEl() {
      const layer = document.getElementById(THEME_BG_LAYER_ID);
      const v = layer ? layer.querySelector('video') : null;
      return (v && v.readyState >= 2 && v.videoWidth) ? v : null;
    }
    function programmaticBgInk() {
      try {
        if (!isBackgroundVisible()) return null;
        const bgPref = String(readPref(PREF_KEYS.themeBgPreset, 'aurora'));
        if (!THEME_DOT_PRESETS.some((p) => p.id === bgPref)) return null;
        if (bgPref === 'dots-dark') return 'light';
        if (bgPref === 'dots-light') return 'dark';
        // dots-tint：底色随主题（浅主题=浅底→深墨，深主题=深底→白墨）
        const darkTheme = !!(document.body && document.body.hasAttribute('data-ds-dark-theme'));
        return darkTheme ? 'light' : 'dark';
      } catch (e) { return null; }
    }
    function videoInk() {
      const v = liveBgVideoEl();
      if (!v) return null;
      try {
        const s = 24;
        const cv = document.createElement('canvas'); cv.width = s; cv.height = s;
        const cx = cv.getContext('2d', { willReadFrequently: true });
        if (!cx) return null;
        cx.drawImage(v, 0, 0, s, s);
        const d = cx.getImageData(0, 0, s, s).data;
        let sum = 0;
        for (let i = 0; i < d.length; i += 4) sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
        const avg = sum / (s * s);
        const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
        const bgL = lin(avg);
        const cWhite = (0.910 + 0.05) / (bgL + 0.05);
        const cDark = (bgL + 0.05) / (0.0061 + 0.05);
        return cDark > cWhite ? 'dark' : 'light';
      } catch (e) { return null; }
    }
    function refreshTabbarColors() {
      if (typeof document === 'undefined') return;
      const host = document.querySelector(`.${NS}-tabbar-host`);
      if (!host) return;
      const url = lastBgImageUrl();
      const tabs = host.querySelectorAll(`.${NS}-tabbar-tab`);
      // ＋ / 隐藏页签下拉：只做图标墨色极性（无底色，scrim=0），不跟随「会话按钮材质」设置
      const ctrls = host.querySelectorAll(`.${NS}-tabbar-new,.${NS}-tabbar-all`);
      const clearAll = () => { tabs.forEach((t) => t.removeAttribute('data-tb-fg')); ctrls.forEach((t) => t.removeAttribute('data-tb-fg')); };
      if (!url) {
        const vink = programmaticBgInk() || videoInk();
        if (vink) {
          host.setAttribute('data-tb-wall', '1');
          tabs.forEach((t) => t.setAttribute('data-tb-fg', vink));
          ctrls.forEach((t) => t.setAttribute('data-tb-fg', vink));
        } else {
          host.removeAttribute('data-tb-wall');
          clearAll();
        }
        return;
      }
      host.setAttribute('data-tb-wall', '1');
      // 统一跟随全局壁纸极性（与 hero / 标题栏 / 下拉菜单一致）：整条标签条同一个墨色，
      // 不再逐标签按局部亮度采样——否则激活标签被「亮胶囊 + 26% 白磨砂」抬高亮度误判成深墨，
      // 用户 2026-12-02 报「激活的那个文案颜色没加守卫」即此。全局算不出时再逐标签兜底。
      let gink = null;
      try { gink = computeGlobalHeaderInk() || null; } catch (e) { gink = null; }
      if (gink) {
        tabs.forEach((t) => t.setAttribute('data-tb-fg', gink));
        ctrls.forEach((t) => t.setAttribute('data-tb-fg', gink));
        return;
      }
      const layer = document.getElementById(THEME_BG_LAYER_ID);
      const cvObj = getTabWallCanvas(url);
      if (!layer || !cvObj) { clearAll(); return; }
      const lr = layer.getBoundingClientRect();
      if (!lr.width || !lr.height) return;
      const scale = Math.max(lr.width / cvObj.imgNatW, lr.height / cvObj.imgNatH);
      const drawnW = cvObj.imgNatW * scale; const drawnH = cvObj.imgNatH * scale;
      const offX = (lr.width - drawnW) / 2; const offY = (lr.height - drawnH) / 2;
      // scrim：标签垫了 26% 白磨砂要按合成底算；控制按钮无底色 → scrim=0 按纯壁纸算
      const paint = (el, scrim) => {
        let tr; try { tr = el.getBoundingClientRect(); } catch (e) { return; }
        if (!tr.width) return;
        const ix0 = (tr.left - lr.left - offX) / scale;
        const iy0 = (tr.top - lr.top - offY) / scale;
        const ix1 = (tr.right - lr.left - offX) / scale;
        const iy1 = (tr.bottom - lr.top - offY) / scale;
        const st = tabRegionColor(cvObj, ix0, iy0, ix1, iy1);
        if (!st) { el.removeAttribute('data-tb-fg'); return; }
        const bgL = relLuminance(st.r, st.g, st.b);
        const effL = bgL * (1 - scrim) + scrim;
        const cWhite = (TB_LIGHT_L + 0.05) / (effL + 0.05);
        const cDark = (effL + 0.05) / (TB_DARK_L + 0.05);
        el.setAttribute('data-tb-fg', cDark > cWhite ? 'dark' : 'light');
      };
      tabs.forEach((t) => paint(t, 0.26));
      ctrls.forEach((t) => paint(t, 0));
    }
    let tabColorWinBound = false;
    function ensureTabbarColorHooks() {
      if (typeof window === 'undefined' || tabColorWinBound) return;
      tabColorWinBound = true;
      try { window.addEventListener('resize', () => scheduleTabbarColors(), { passive: true }); } catch (e) { /* ignore */ }
    }
    function attachTabbarColorObserver(host) {
      if (!host || host.__dskTabColorMO || typeof MutationObserver === 'undefined') return;
      try {
        const mo = new MutationObserver(() => scheduleTabbarColors());
        mo.observe(host, { childList: true, subtree: true });
        host.__dskTabColorMO = mo;
      } catch (e) { /* ignore */ }
    }
    // ── header 对比度守卫的常驻钩子（方案A：与标签条解耦）──
    // 历史坑（2026-11-22 用户报「右上角图标还是黑的」）：refreshHeaderColors 原本只由
    // scheduleTabbarColors 调度，而调度只寄生在「会话标签条」的 resize/观察器/800ms 轮询里。
    // 用户关掉 tabBar(默认) 时那套 hook 根本不安装；壁纸应用那一刻会话头还没挂载、没有按钮，
    // 之后打开会话再无机制重算 → 按钮缺 data-hdr-fg → 回落静态 label-primary（浅色主题=深墨），
    // 黑图标压在深色玻璃芯片上。这里把它解耦成独立常驻钩子：
    // 窗口 resize + 会话头 DOM 观察（弱签名 250ms 防抖）+ 启动重试，完全不依赖 tabBar。
    let headerColorHooksInstalled = false;
    let headerColorMO = null;
    let headerColorRaf = 0;
    let headerFastRaf = 0;
    let headerSigTimer = 0;
    let lastHeaderSig = '';
    let headerColorWinBound = null;
    const headerColorRetries = [];
    function headerBtnsMissingFg() {
      let btns;
      try { btns = document.querySelectorAll(THEME_COMPOSER_CHIP_HEADER_LIFT_SEL); } catch (e) { return { n: 0, missing: 0 }; }
      let missing = 0;
      btns.forEach((b) => { if (!b.hasAttribute('data-hdr-fg')) missing += 1; });
      return { n: btns.length, missing };
    }
    // 弱签名：会话头容器身份 + 目标按钮数 + 未上色数 + 壁纸 URL 长度。
    // 任一变（切会话换头、头部重新挂载出无标记的新按钮、壁纸切换）才触发重算；
    // 上色完成（missing=0）后签名稳定 → 不会在正文流式刷新时反复空跑。
    function computeHeaderSig() {
      if (typeof document === 'undefined') return '';
      let url = '';
      try { const layer = document.getElementById(THEME_BG_LAYER_ID); url = layer ? (layer.style.backgroundImage || '') : ''; } catch (e) { /* ignore */ }
      const { n, missing } = headerBtnsMissingFg();
      let hdrId = '';
      try {
        const hdr = document.querySelector('header[data-window-drag]');
        if (hdr) { if (!hdr.__dskHdrId) hdr.__dskHdrId = 'h' + Math.random().toString(36).slice(2); hdrId = hdr.__dskHdrId; }
      } catch (e) { /* ignore */ }
      return `${hdrId}|${n}|${missing}|${url.length}`;
    }
    function kickHeaderColors() {
      if (headerColorRaf) return;
      const run = () => { headerColorRaf = 0; try { scheduleTabbarColors(); } catch (e) { /* ignore */ } };
      try { headerColorRaf = requestAnimationFrame(run); } catch (e) { headerColorRaf = 0; setTimeout(run, 16); }
    }
    function scheduleHeaderSigCheck() {
      if (headerSigTimer) return;
      headerSigTimer = setTimeout(() => {
        headerSigTimer = 0;
        const sig = computeHeaderSig();
        if (sig !== lastHeaderSig) { lastHeaderSig = sig; kickHeaderColors(); }
      }, 250);
    }
    function installHeaderColorHooks(ctx) {
      if (typeof window === 'undefined' || typeof document === 'undefined' || headerColorHooksInstalled) return;
      headerColorHooksInstalled = true;
      const onResize = () => { lastHeaderSig = computeHeaderSig(); kickHeaderColors(); };
      try { window.addEventListener('resize', onResize, { passive: true }); headerColorWinBound = onResize; } catch (e) { /* ignore */ }
      // 启动重试：壁纸层与会话头的挂载顺序不确定，多补几次确保首屏就上色（含画布异步解码完成）
      [200, 600, 1200, 2000].forEach((t) => {
        headerColorRetries.push(setTimeout(() => { lastHeaderSig = computeHeaderSig(); kickHeaderColors(); }, t));
      });
      // 会话头 DOM 观察：切会话/头部重挂时按钮会换成新节点（无 data-hdr-fg），签名一变就重算
      if (typeof MutationObserver !== 'undefined' && document.body) {
        try {
          headerColorMO = new MutationObserver((muts) => {
            scheduleHeaderSigCheck();
            // 是否有「结构化新增」（切会话/头部重挂会换出新的元素节点；纯文本流式只用文本节点，不触发这里）
            let structural = false;
            for (let i = 0; i < muts.length && !structural; i++) {
              const an = muts[i].addedNodes;
              if (an) { for (let j = 0; j < an.length; j++) { if (an[j] && an[j].nodeType === 1) { structural = true; break; } } }
            }
            if (!structural) return;
            // 便宜的预判：只有「标题栏缺 data-cx-tb」或「crumb 缺 data-hdr-fg」（= 新头部还没上色）才做实活，
            // 避免正文流式每加一个元素就全量重算。
            let needs = false;
            try {
              const bars = document.querySelectorAll(`.${NS}-titlebar`);
              for (let i = 0; i < bars.length; i++) { if (!bars[i].getAttribute('data-cx-tb')) { needs = true; break; } }
              if (!needs) { const c = document.querySelector(THEME_COMPOSER_CHIP_CRUMB_SEL); if (c && !c.getAttribute('data-hdr-fg')) needs = true; }
              // 桌面收起态：opener 出现/未打标记时也要触发重算，否则标题已上色就提前 return、icon 永远不补色。
              if (!needs) { try { const op = document.querySelector('[data-sidebar-opener]'); if (op && !op.hasAttribute('data-dsk-hdr')) needs = true; } catch (e) { /* ignore */ } }
            } catch (e) { needs = false; }
            if (!needs) return;
            // ① 同步（微任务里、本帧绘制前）先按「全局壁纸极性」给新挂的头部元素补上墨色：
            //    新节点默认吃静态 label-primary(浅主题=深墨)，若等异步再上色就会被首帧画出深墨 →
            //    用户看到的「先黑后白」闪烁。壁纸未变时这个全局极性与上次完全一致，先补上就不闪。
            try {
              const g = computeGlobalHeaderInk();
              if (g === 'light' || g === 'dark') {
                document.querySelectorAll(THEME_COMPOSER_CHIP_HEADER_LIFT_SEL).forEach((b) => { if (!b.hasAttribute('data-hdr-fg')) b.setAttribute('data-hdr-fg', g); });
                document.querySelectorAll(`.${NS}-titlebar`).forEach((b) => { b.setAttribute('data-cx-tb', g); });
              }
            } catch (e) { /* ignore */ }
            // ② 下一帧(rAF，已布局、逐元素采样尺寸有效)再做精确重算，修正个别亮/暗区域差异。
            if (headerFastRaf) return;
            const run = () => {
              headerFastRaf = 0;
              try { refreshHeaderColors(); } catch (e) { /* ignore */ }
              try { refreshTitlebarContrast(); } catch (e) { /* ignore */ }
              try { refreshLeadingHeaderContrast(); } catch (e) { /* ignore */ }
            };
            try { headerFastRaf = requestAnimationFrame(run); } catch (e) { headerFastRaf = 0; setTimeout(run, 16); }
          });
          headerColorMO.observe(document.body, { childList: true, subtree: true });
        } catch (e) { headerColorMO = null; }
      }
      if (ctx && typeof ctx.effect === 'function') {
        ctx.effect(() => () => {
          try { if (headerColorWinBound) window.removeEventListener('resize', headerColorWinBound); } catch (e) { /* ignore */ }
          headerColorWinBound = null;
          if (headerColorMO) { try { headerColorMO.disconnect(); } catch (e) { /* ignore */ } headerColorMO = null; }
          headerColorRetries.forEach((id) => clearTimeout(id)); headerColorRetries.length = 0;
          if (headerSigTimer) { clearTimeout(headerSigTimer); headerSigTimer = 0; }
          if (headerColorRaf) { try { cancelAnimationFrame(headerColorRaf); } catch (e) { /* ignore */ } headerColorRaf = 0; }
          if (headerFastRaf) { try { cancelAnimationFrame(headerFastRaf); } catch (e) { /* ignore */ } headerFastRaf = 0; }
          headerColorHooksInstalled = false;
        }, 'dsh-cockpit: header color guard');
      }
    }
    function clearSidebarContrast() {
      const sb = typeof document !== 'undefined' ? document.querySelector('[data-slot="sidebar"]') : null;
      if (sb) clearContrastTokens(sb);
      if (lastSidebarColEl) { clearContrastTokens(lastSidebarColEl); lastSidebarColEl = null; }
      try { clearSidebarColEdge(); } catch (e) { /* ignore */ }
      lastContrastState = null;
      mirrorContrastToCapsule();
      try { mirrorContrastToTabbar(); } catch (e) { /* ignore */ }
      try { scheduleAnalysisPanels(); } catch (e) { /* ignore */ }
    }
    // ── 分析过程（思考/推理块 + 工具调用/状态行）整段连续磨砂面板 + 侧栏同款文字对比度 ──
    // 目的：把每一轮 assistant 的「分析轨迹」（连续的 thinking 块 + 工具调用/状态行）当成一整段，
    // 在列容器里按 union rect 绝对定位一块连续磨砂面板（不是每个小块各打一块补丁），
    // 并复用侧栏对比度守卫的 label token 把这段里的次级灰文字提亮/压深。
    // 稳定锚点：用 [data-slot="conversation.chat.node"] 拿消息节点（其父元素即 flowItem），
    // 靠 data-message-bubble / class*=markdown|userRow|bubble 判定「消息」，其余视为分析轨迹。不硬编码哈希类。
    const ANALYSIS_PANEL_CLASS = `${NS}-apanel`;
    const ANALYSIS_PANEL_COL = `${NS}-apanel-col`;
    // 用户拍板（2026-11-18）：思考/分析过程恢复 DSH 原生样式 —— 不再铺磨砂衬底、不再强制覆盖文字颜色。
    const ANALYSIS_READABILITY_ENABLED = false;
    let analysisPanelRAF = 0;
    let analysisPanelObserver = null;
    function isAnalysisMessageNode(node) {
      return !!(node && node.querySelector('[data-message-bubble],[class*="markdown"],[class*="userRow"],[class*="bubble"]'));
    }
    function renderAnalysisPanels() {
      if (typeof document === 'undefined') return;
      document.querySelectorAll(`.${ANALYSIS_PANEL_CLASS}`).forEach((n) => n.remove());
      if (!ANALYSIS_READABILITY_ENABLED) return;
      const on = isBackgroundVisible();
      const nodes = [...document.querySelectorAll('[data-slot="conversation.chat.node"]')];
      const items = [];
      for (const node of nodes) {
        const fi = node.parentElement;
        if (!fi) continue;
        const h = fi.getBoundingClientRect().height;
        items.push({ fi, analysis: h > 2 && !isAnalysisMessageNode(node) });
      }
      if (!on) { return; }
      // 分组：连续 analysis 节点算一段，遇到消息节点断开
      const runs = [];
      let cur = null;
      for (const it of items) {
        if (it.analysis) { if (!cur) { cur = []; runs.push(cur); } cur.push(it); }
        else { cur = null; }
      }
      for (const run of runs) {
        const first = run[0].fi;
        // 找共同定位祖先（第一个 position!=static 的祖先，通常是列容器）
        let cont = first.parentElement;
        while (cont && cont !== document.body && getComputedStyle(cont).position === 'static') cont = cont.parentElement;
        if (!cont || cont === document.body) cont = first.parentElement;
        if (!cont) continue;
        cont.classList.add(ANALYSIS_PANEL_COL);
        const cr = cont.getBoundingClientRect();
        let top = Infinity, bottom = -Infinity, left = Infinity, right = -Infinity;
        for (const it of run) {
          const r = it.fi.getBoundingClientRect();
          if (!(r.height > 0)) continue;
          if (r.top < top) top = r.top;
          if (r.bottom > bottom) bottom = r.bottom;
          if (r.left < left) left = r.left;
          if (r.right > right) right = r.right;
        }
        if (!(bottom > top)) continue;
        const p = document.createElement('div');
        p.className = ANALYSIS_PANEL_CLASS;
        p.style.left = (left - cr.left - 12) + 'px';
        p.style.top = (top - cr.top - 10) + 'px';
        p.style.width = (right - left + 24) + 'px';
        p.style.height = (bottom - top + 20) + 'px';
        cont.appendChild(p);
      }
    }
    function scheduleAnalysisPanels() {
      if (analysisPanelRAF) return;
      analysisPanelRAF = requestAnimationFrame(() => { analysisPanelRAF = 0; try { renderAnalysisPanels(); } catch (e) { /* ignore */ } });
    }
    function ensureAnalysisPanelObserver() {
      if (analysisPanelObserver || typeof document === 'undefined') return;
      analysisPanelObserver = new MutationObserver((muts) => {
        let relevant = false;
        for (const m of muts) {
          for (const n of m.addedNodes) {
            if (n.nodeType === 1 && !(n.classList && n.classList.contains(ANALYSIS_PANEL_CLASS))) { relevant = true; break; }
          }
          if (relevant) break;
        }
        if (relevant) scheduleAnalysisPanels();
      });
      try { analysisPanelObserver.observe(document.body, { childList: true, subtree: true }); } catch (e) { /* ignore */ }
    }
    function ensureSidebarContrastResize() {
      if (sidebarContrastResizeBound || typeof window === 'undefined') return;
      sidebarContrastResizeBound = true;
      let t = 0;
      window.addEventListener('resize', () => {
        clearTimeout(t);
        t = setTimeout(() => { try { applySidebarContrast(); } catch (e) { /* ignore */ } try { applyRightbarContrast(); } catch (e) { /* ignore */ } try { applyPluginPanelContrast(); } catch (e) { /* ignore */ } }, 200);
      });
    }
    function computeSidebarBaseLuma(baseHex, darkTheme) {
      let l = lastHexLuma(baseHex);
      if (l == null) {
        const m = String(baseHex).match(/rgba?\(([^)]+)\)/);
        if (m) { const p = m[1].split(',').map(Number); l = srgbLuma(p[0], p[1], p[2]); }
      }
      return Number.isFinite(l) ? l : (darkTheme ? 0.08 : 1);
    }
    // 侧栏右边那条分割线：与侧栏文字共用同一份「壁纸局部极性」守卫。
    // 深卡（暗壁纸）用浅墨、浅卡（亮壁纸）用深墨；用强墨不用中间灰，保证 1px 细线在各种主题下都看得见。
    const SIDEBAR_EDGE_DARK = 'rgba(245,243,239,.42)';
    const SIDEBAR_EDGE_LIGHT = 'rgba(24,27,32,.42)';
    function applySidebarColEdge(sb, darkCard) {
      // 写在 :root 上让 sidebarCol 继承：即便 React 重渲染替换了 sidebarCol 节点，
      // 变量仍从 html 继承下来，不会退回兜底色导致暗壁纸下发灰（同 chat 主题守卫的写法）。
      if (typeof document === 'undefined' || !document.documentElement) return;
      // 独立开关关闭：不接管分割线，移除守卫变量 → 回到宿主原样细线
      if (!readBoolPref(PREF_KEYS.sidebarEdgeGuard, true)) {
        try { document.documentElement.style.removeProperty('--cx-side-line'); } catch (e) { /* ignore */ }
        return;
      }
      try { document.documentElement.style.setProperty('--cx-side-line', darkCard ? SIDEBAR_EDGE_DARK : SIDEBAR_EDGE_LIGHT); } catch (e) { /* ignore */ }
    }
    function clearSidebarColEdge() {
      if (typeof document === 'undefined' || !document.documentElement) return;
      try { document.documentElement.style.removeProperty('--cx-side-line'); } catch (e) { /* ignore */ }
    }
    function applySidebarContrast() {
      if (typeof document === 'undefined') return;
      const on = isBackgroundVisible();
      const sb = document.querySelector('[data-slot="sidebar"]');
      if (!on) { clearSidebarContrast(); return; }
      if (!sb) {
        if (!sidebarContrastRAF) {
          sidebarContrastRAF = requestAnimationFrame(() => { sidebarContrastRAF = 0; try { applySidebarContrast(); } catch (e) { /* ignore */ } });
        }
        return;
      }
      const darkTheme = !!(document.body && document.body.hasAttribute('data-ds-dark-theme'));
      const base = readBaseOpaque();
      const baseLuma = computeSidebarBaseLuma(base, darkTheme);
      const v = clampNum(readPref(PREF_KEYS.themeBgOpacity, 80), 20, 100, 80);
      const aFade = (100 - v) / 100; // 可见度越低，底色越浓（越亮）
      const applyLuma = (Lregion) => {
        const L = Number.isFinite(Lregion) ? Math.max(0, Math.min(1, Lregion)) : 0.5;
        // 目标是「全屏壁纸感」：面板底色尽量贴近壁纸本身，只加极薄的一层纱保住文字对比度，
        // 靠加深/提亮的文字色去兜底，而不是把面板压成明显独立的深/浅色块。
        // 极性跟随壁纸明暗（暗壁纸=深卡浅字，亮壁纸=浅卡深字），纱量平滑、上限很低。
        const darkCard = L < 0.4;
        let alpha;
        if (darkCard) {
          alpha = 0.12 + Math.max(0, L - 0.34) * 0.5;
        } else {
          alpha = 0.12 + Math.max(0, 0.64 - L) * 0.5;
        }
        alpha = Number.isFinite(alpha) ? Math.max(0.1, Math.min(0.42, alpha)) : 0.18;
        // 侧栏：需要整块压暗/提亮 → surface:true；同一份极性/纱量再镜像给胶囊（同款技术）。
        applyContrastTokens(sb, darkCard, alpha, { surface: true });
        // [data-slot="sidebar"] 是 display:contents 的占位层、其父级才是真正渲染的侧栏列
        // （pI_x6G_sidebarCol）；变量只向下继承，不会上溢到父列，故父列及列内直挂元素（品牌/标题）
        // 必须同款贴一份 token，否则壁纸下仍是宿主默认深墨。
        const colEl = (sb.parentElement && /sidebarCol/.test(String(sb.parentElement.className || ''))) ? sb.parentElement : null;
        if (colEl) { applyContrastTokens(colEl, darkCard, alpha, { surface: true }); lastSidebarColEl = colEl; }
        // 同一份极性再给「侧栏右边分割线」：深卡浅线 / 浅卡深线，随壁纸明暗翻转。
        try { applySidebarColEdge(sb, darkCard); } catch (e) { /* ignore */ }
        lastContrastState = { darkCard, alpha };
        mirrorContrastToCapsule();
        try { mirrorContrastToTabbar(); } catch (e) { /* ignore */ }
        try { document.documentElement.style.setProperty('--cx-an-strong', darkCard ? '#f5f3ef' : '#20242b'); } catch (e) { /* ignore */ }
        try { scheduleAnalysisPanels(); } catch (e) { /* ignore */ }
      };
      const bgPref = readPref(PREF_KEYS.themeBgPreset, 'aurora');
      const distroHit = typeof bgPref === 'string' && bgPref.startsWith('distro:')
        ? THEME_PRESETS.find((p) => p.id === bgPref.slice(7) && p.bg) : null;
      const preset = distroHit ? null : THEME_BG_PRESETS.find((p) => p.id === bgPref);
      const pixelHit = (!distroHit && !preset) ? THEME_PIXEL_PRESETS.find((p) => p.id === bgPref) : null;
      const image = preset || distroHit || pixelHit ? '' : readPref(PREF_KEYS.themeBgImage, '');
      // 与 paintBgVeil 同步的亮度安全带：dark 要够暗(≤LMAX)、light 要够亮(≥LMIN)。
      const LMIN = 0.62, LMAX = 0.22, VCAP = 0.72;
      const veilDark = (L, overall) => {
        if (overall > LMAX) {
          const a = Math.min(VCAP, (overall - LMAX) / Math.max(overall, 0.0001));
          return a * 0.04 + (1 - a) * L;
        }
        return L;
      };
      const veilLight = (L, overall) => {
        if (overall < LMIN) {
          const a = Math.min(VCAP, (LMIN - overall) / Math.max(1 - overall, 0.0001));
          return a * 1 + (1 - a) * L;
        }
        return L;
      };
      if (image) {
        let frac = 0.2;
        try {
          const col = sb.querySelector('div');
          const r = col ? col.getBoundingClientRect() : null;
          if (r && r.width > 0 && window.innerWidth > 0) {
            frac = Math.min(0.45, Math.max(0.10, r.right / window.innerWidth));
          }
        } catch (e) { /* ignore */ }
        const myToken = ++sidebarContrastToken;
        sampleImageRegionLuma(image, frac).then((res) => {
          if (myToken !== sidebarContrastToken) return;
          if (!res || !Number.isFinite(res.region)) { clearSidebarContrast(); return; }
          let L1 = res.region;
          // 关键：只有「图片提亮/压纱」开关开启时，实际绘制的才是提亮版/纱复合版壁纸。
          // 关闭时 applyImageBackdrop 直接 setLayerBgImage(原图)、paintBgVeil 铺透明纱——即屏幕上就是原图。
          // 此时绝不能再套 gamma 提亮 / 黑纱，否则会把暗壁纸误判成亮底、给深墨文字，压在深壁纸上糊掉。
          //（用户 2026-11-22 反馈「玻璃底调0后侧栏文字全黑」的根因就是这个开关没被判断。）
          const imageVeilOn = (() => { try { return readBoolPref(PREF_KEYS.themeBgImageVeil, true) === true; } catch (e) { return true; } })();
          if (imageVeilOn) {
            if (darkTheme) {
              // 深色主题：壁纸走原图 + 黑纱（纱量按整体亮度），区域亮度要按纱复合
              L1 = veilDark(L1, res.overall);
            } else if (res.overall > 0.0001 && res.overall < BG_LIFT_TARGET) {
              // 浅色主题：壁纸走 gamma 提亮，区域亮度同比提亮
              const g = clampNum(Math.log(res.overall) / Math.log(BG_LIFT_TARGET), 1, 4.6);
              if (g > 1.02) L1 = Math.pow(Math.max(L1, 0), 1 / g);
            }
          }
          applyLuma(aFade * baseLuma + (1 - aFade) * L1);
        });
      } else if (distroHit) {
        // 发行版底色：区域亮度≈底色，再按 paintBgVeil 的安全带复合纱量
        let l = lastHexLuma(darkTheme ? distroHit.bg.dark : distroHit.bg.light);
        if (!Number.isFinite(l)) l = baseLuma;
        l = darkTheme ? veilDark(l, l) : veilLight(l, l);
        applyLuma(aFade * baseLuma + (1 - aFade) * l);
      } else {
        // 视频/动图壁纸：没有静态图 URL，按 <video> 当前帧取极性（否则会退回主题底色、深墨压深视频）
        const vink = programmaticBgInk() || videoInk();
        if (vink) { applyLuma(vink === 'light' ? 0.05 : 0.95); return; }
        // 渐变预设：无纱，半透明彩色叠加在主题底色上，区域亮度≈主题底色
        applyLuma(aFade * baseLuma + (1 - aFade) * baseLuma);
      }
    }
    // ── 右侧栏（better-sidebar / 宿主右栏）文案守卫 ──
    // push 模式下右栏是透明的，浅色主题的深墨（文件树名 / 页签 / 代码正文）直接压在深壁纸上就糊掉。
    // 与左侧栏同一份「采样 → 判极性」技术：深壁纸→label token 翻浅 + 代码块换深色玻璃 + 浅色 shiki
    // 色板（保留语法高亮，不把整块刷白）；亮壁纸→翻深（深色主题压亮壁纸同样成立）。
    // 已铺衬底（rightbarBacking 命中当前模式）时跳过，交给衬底保可读性，避免「浅字压白底」。
    const RIGHTBAR_CONTRAST_VARS = ['--dsw-alias-label-primary', '--dsw-alias-label-primary-inverted',
      '--dsw-alias-label-secondary', '--dsw-alias-label-tertiary',
      '--dsw-alias-label-quaternary', '--dsw-alias-label-dimmed'];
    let rightbarContrastToken = 0;
    let rightbarContrastSig = '';
    let rightbarContrastTimer = 0;
    let rightbarContrastRetry = 0;
    let rightbarContrastObserver = null;
    function clearRightbarContrast(el) {
      if (typeof document === 'undefined') return;
      const panel = el || document.querySelector('[data-sidebar-right-panel]');
      if (!panel) return;
      panel.removeAttribute('data-cx-rb');
      for (const p of RIGHTBAR_CONTRAST_VARS) { try { panel.style.removeProperty(p); } catch (e) { /* ignore */ } }
    }
    // 右栏内按钮的墨色有两道来源：逐按钮 data-hdr-fg + 面板 label token。文件树来回点会重挂节点，
    // 新节点的 data-hdr-fg 要等下一次 refreshHeaderColors 才贴上；若期间采样空窗它会整批摘标，
    // 两层同时失效就退回浅色主题深墨（用户看到的「按钮变黑、刷新才好」）。这里在守卫重算时统一补标：
    // 按底色饱和度区分品牌色按钮（激活页签紫底等，sat>24）跳过，其余按壁纸极性贴 light/dark。
    function stampRightbarHeaderInk(panel, darkWall) {
      if (!panel) return;
      let btns;
      try { btns = panel.querySelectorAll('button'); } catch (e) { return; }
      for (const b of btns) {
        let sat = 0;
        try {
          const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/.exec(getComputedStyle(b).backgroundColor || '');
          if (m) sat = Math.max(+m[1], +m[2], +m[3]) - Math.min(+m[1], +m[2], +m[3]);
        } catch (e) { /* ignore */ }
        if (sat > 24) { b.removeAttribute('data-hdr-fg'); continue; }
        b.setAttribute('data-hdr-fg', darkWall ? 'light' : 'dark');
      }
    }
    // 采样暂时失败（画布未就绪 / 壁纸还没解出来）时：已有上一轮极性就保留并稍后重试，
    // 只有从没算出过才清掉，避免右栏在切换瞬间闪回深墨。
    function keepRightbarContrast(panel) {
      if (panel && panel.hasAttribute('data-cx-rb')) {
        if (!rightbarContrastRetry) {
          rightbarContrastRetry = setTimeout(() => {
            rightbarContrastRetry = 0;
            try { applyRightbarContrast(); } catch (e) { /* ignore */ }
          }, 600);
        }
        return;
      }
      clearRightbarContrast(panel);
    }
    function applyRightbarContrast() {
      if (typeof document === 'undefined') return;
      const panel = document.querySelector('[data-sidebar-right-panel]');
      if (!panel) return;
      if (!isBackgroundVisible()) { clearRightbarContrast(panel); return; }
      const r = panel.getBoundingClientRect();
      if (!(r.width > 60 && r.height > 60)) { clearRightbarContrast(panel); return; }
      // 面板自己已经有衬底 → 用静态 token 即可
      const mode = panel.getAttribute('data-sidebar-right-panel') || '';
      const backing = readPref(PREF_KEYS.rightbarBacking, 'fullscreen');
      if (backing === 'always' || (backing === 'fullscreen' && mode === 'fullscreen')) {
        clearRightbarContrast(panel);
        // 衬底生效：面板文案交给衬底即可；但按钮墨色必须按衬底极性补一道，
        // 否则 refreshHeaderColors 采裸壁纸给的白墨会残留在衬底上→按钮隐形（2026-12-12）。
        const backingDark = !!(typeof document !== 'undefined' && document.body && document.body.hasAttribute('data-ds-dark-theme'));
        stampRightbarHeaderInk(panel, backingDark);
        return;
      }
      // 采「实际绘制的那张壁纸」（提亮缓存版/原图），避免再套一层假提亮把暗壁纸误判成亮底。
      const url = lastBgImageUrl() || readPref(PREF_KEYS.themeBgImage, '');
      if (!url) {
        const vink = programmaticBgInk() || videoInk();
        if (vink) {
          const darkWall = vink === 'light';
          const labels = darkWall ? CONTRAST_LABEL_TOKENS.dark : CONTRAST_LABEL_TOKENS.light;
          panel.setAttribute('data-cx-rb', darkWall ? 'dark' : 'light');
          for (const k of ['primary', 'secondary', 'tertiary', 'quaternary', 'dimmed']) {
            panel.style.setProperty(`--dsw-alias-label-${k}`, labels[k]);
          }
          panel.style.setProperty('--dsw-alias-label-primary-inverted', labels.inverted);
          stampRightbarHeaderInk(panel, darkWall);
          return;
        }
        keepRightbarContrast(panel);
        return;
      }
      const vw = Math.max(1, window.innerWidth || 1);
      const x0 = Math.max(0, Math.min(1, r.left / vw));
      const x1 = Math.max(x0 + 0.02, Math.min(1, r.right / vw));
      const sig = `${Math.round(r.width)}x${Math.round(r.height)}|${Math.round(x0 * 100)}-${Math.round(x1 * 100)}|${url.length}|${url.slice(-24)}`;
      if (sig === rightbarContrastSig && panel.hasAttribute('data-cx-rb')) {
        stampRightbarHeaderInk(panel, panel.getAttribute('data-cx-rb') === 'dark');
        return;
      }
      const myToken = ++rightbarContrastToken;
      sampleImageBandLuma(url, x0, x1).then((res) => {
        if (myToken !== rightbarContrastToken) return;
        if (!res || !Number.isFinite(res.region)) { keepRightbarContrast(panel); return; }
        rightbarContrastSig = sig;
        const darkWall = res.region < 0.4;
        const labels = darkWall ? CONTRAST_LABEL_TOKENS.dark : CONTRAST_LABEL_TOKENS.light;
        panel.setAttribute('data-cx-rb', darkWall ? 'dark' : 'light');
        for (const k of ['primary', 'secondary', 'tertiary', 'quaternary', 'dimmed']) {
          panel.style.setProperty(`--dsw-alias-label-${k}`, labels[k]);
        }
        panel.style.setProperty('--dsw-alias-label-primary-inverted', labels.inverted);
        stampRightbarHeaderInk(panel, darkWall);
      });
    }
    function scheduleRightbarContrast() {
      if (rightbarContrastTimer) return;
      rightbarContrastTimer = setTimeout(() => {
        rightbarContrastTimer = 0;
        try { applyRightbarContrast(); } catch (e) { /* ignore */ }
      }, 180);
    }
    function ensureRightbarContrastObserver() {
      if (rightbarContrastObserver || typeof MutationObserver === 'undefined') return;
      rightbarContrastObserver = new MutationObserver(() => {
        if (document.querySelector('[data-sidebar-right-panel]')) scheduleRightbarContrast();
        if (document.querySelector('[data-plugin-panel="true"]')) schedulePluginPanelContrast();
      });
      try {
        rightbarContrastObserver.observe(document.body, {
          childList: true, subtree: true, attributes: true,
          attributeFilter: ['data-sidebar-right-panel', 'aria-hidden', 'data-plugin-panel'],
        });
      } catch (e) { /* ignore */ }
    }
    // ── 插件页（plugin-manager tabPanel，如「插件运维」）文案守卫 ──
    // 浅色主题 + 深壁纸时，插件页正文/ghost 按钮/包描述是深墨直压深底 → 糊掉。
    // 与左右栏同一份「采样 → 判极性」技术：只给稳定锚 section[data-plugin-panel="true"] 打 data-cx-pp 极性，
    // 具体 .dpk-* 表面样式由各插件自己的样式表（[data-plugin-panel][data-cx-pp] …）消费，主题引擎不写死插件类名。
    let pluginPanelContrastToken = 0;
    let pluginPanelContrastSig = '';
    let pluginPanelContrastTimer = 0;
    function clearPluginPanelContrast(el) {
      if (typeof document === 'undefined') return;
      const panel = el || document.querySelector('[data-plugin-panel="true"]');
      if (!panel) return;
      panel.removeAttribute('data-cx-pp');
    }
    function applyPluginPanelContrast() {
      if (typeof document === 'undefined') return;
      const panel = document.querySelector('[data-plugin-panel="true"]');
      if (!panel) return;
      if (!isBackgroundVisible()) { clearPluginPanelContrast(panel); return; }
      const r = panel.getBoundingClientRect();
      if (!(r.width > 60 && r.height > 60)) { clearPluginPanelContrast(panel); return; }
      // 采「实际绘制的那张壁纸」，与左右栏一致，避免假提亮把暗壁纸误判成亮底。
      const url = lastBgImageUrl() || readPref(PREF_KEYS.themeBgImage, '');
      if (!url) {
        const vink = programmaticBgInk() || videoInk();
        if (vink) { panel.setAttribute('data-cx-pp', vink === 'light' ? 'dark' : 'light'); return; }
        clearPluginPanelContrast(panel); return;
      }
      const vw = Math.max(1, window.innerWidth || 1);
      const x0 = Math.max(0, Math.min(1, r.left / vw));
      const x1 = Math.max(x0 + 0.02, Math.min(1, r.right / vw));
      const sig = `${Math.round(r.width)}x${Math.round(r.height)}|${Math.round(x0 * 100)}-${Math.round(x1 * 100)}|${url.length}|${url.slice(-24)}`;
      if (sig === pluginPanelContrastSig && panel.hasAttribute('data-cx-pp')) return;
      const myToken = ++pluginPanelContrastToken;
      sampleImageBandLuma(url, x0, x1).then((res) => {
        if (myToken !== pluginPanelContrastToken) return;
        if (!res || !Number.isFinite(res.region)) { clearPluginPanelContrast(panel); return; }
        pluginPanelContrastSig = sig;
        panel.setAttribute('data-cx-pp', res.region < 0.4 ? 'dark' : 'light');
      });
    }
    function schedulePluginPanelContrast() {
      if (pluginPanelContrastTimer) return;
      pluginPanelContrastTimer = setTimeout(() => {
        pluginPanelContrastTimer = 0;
        try { applyPluginPanelContrast(); } catch (e) { /* ignore */ }
      }, 180);
    }
    function parseCssColorToRgba(c) {
      if (!c) return null;
      let m = /rgba?\(([^)]+)\)/.exec(c);
      if (m) {
        const a = m[1].split(',').map((s) => parseFloat(s));
        if (a.length >= 3) return { r: a[0], g: a[1], b: a[2], a: a.length >= 4 ? a[3] : 1 };
      }
      m = /color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)/.exec(c);
      if (m) return { r: +m[1] * 255, g: +m[2] * 255, b: +m[3] * 255, a: m[4] != null ? +m[4] : 1 };
      return null;
    }
    function sampleWallBehindEl(el, opt) {
      try {
        if (!el) return null;
        const url = lastBgImageUrl();
        if (!url) { const pink = programmaticBgInk(); return pink || videoInk(); }
        const layer = document.getElementById(THEME_BG_LAYER_ID);
        const cvObj = getTabWallCanvas(url);
        if (!layer || !cvObj) return null;
        const r = el.getBoundingClientRect();
        if (!(r.width >= 4 && r.height >= 4)) return null;
        const lr = layer.getBoundingClientRect();
        if (!lr.width || !lr.height) return null;
        const scale = Math.max(lr.width / cvObj.imgNatW, lr.height / cvObj.imgNatH);
        const offX = (lr.width - cvObj.imgNatW * scale) / 2;
        const offY = (lr.height - cvObj.imgNatH * scale) / 2;
        const st = tabRegionColor(cvObj,
          (r.left - lr.left - offX) / scale, (r.top - lr.top - offY) / scale,
          (r.right - lr.left - offX) / scale, (r.bottom - lr.top - offY) / scale);
        if (!st) return null;
        let comp = { r: st.r, g: st.g, b: st.b };
        if (opt && opt.glassEl) {
          const g = parseCssColorToRgba(getComputedStyle(opt.glassEl).backgroundColor) || { r: 255, g: 255, b: 255, a: 0 };
          if (g.a > 0.01) {
            comp = {
              r: g.r * g.a + comp.r * (1 - g.a),
              g: g.g * g.a + comp.g * (1 - g.a),
              b: g.b * g.a + comp.b * (1 - g.a),
            };
          }
        }
        const L = relLuminance(comp.r, comp.g, comp.b);
        const cWhite = (TB_LIGHT_L + 0.05) / (L + 0.05);
        const cDark = (L + 0.05) / (TB_DARK_L + 0.05);
        return cDark > cWhite ? 'dark' : 'light';
      } catch (e) { return null; }
    }
    function backdropInkBehindEl(el) {
      try {
        const r = el.getBoundingClientRect();
        if (r.width < 4 || r.height < 4) return null;
        const pts = [
          [r.left + r.width * 0.5, r.top + r.height * 0.32],
          [r.left + r.width * 0.35, r.top + r.height * 0.62],
          [r.left + r.width * 0.7, r.top + r.height * 0.6],
        ];
        let rs = 0, gs = 0, bs = 0, cnt = 0;
        for (const [x, y] of pts) {
          let hit = []; try { hit = document.elementsFromPoint(x, y); } catch (e) { continue; }
          const layers = [];
          for (const e of hit) {
            if (e === el || el.contains(e)) continue;
            const c = parseCssColorToRgba(getComputedStyle(e).backgroundColor);
            if (c && c.a > 0.01) layers.push(c);
          }
          if (!layers.length) continue;
          // 自底向上做 alpha 合成（base 先给白，遇到底层实色会被覆盖）
          let base = { r: 255, g: 255, b: 255 };
          for (let i = layers.length - 1; i >= 0; i--) {
            const c = layers[i];
            base = { r: c.r * c.a + base.r * (1 - c.a), g: c.g * c.a + base.g * (1 - c.a), b: c.b * c.a + base.b * (1 - c.a) };
          }
          rs += base.r; gs += base.g; bs += base.b; cnt++;
        }
        const bd = cnt ? { r: rs / cnt, g: gs / cnt, b: bs / cnt } : { r: 255, g: 255, b: 255 };
        // 再把菜单自身的玻璃底合成到底色上
        const g = parseCssColorToRgba(getComputedStyle(el).backgroundColor) || { r: 255, g: 255, b: 255, a: 0 };
        const comp = { r: g.r * g.a + bd.r * (1 - g.a), g: g.g * g.a + bd.g * (1 - g.a), b: g.b * g.a + bd.b * (1 - g.a) };
        const L = relLuminance(comp.r, comp.g, comp.b);
        const cW = (TB_LIGHT_L + 0.05) / (L + 0.05);
        const cD = (L + 0.05) / (TB_DARK_L + 0.05);
        return cD > cW ? 'dark' : 'light';
      } catch (e) { return null; }
    }
    function refreshFlyoutContrast(flyEl) {
      if (typeof document === 'undefined') return;
      const f = flyEl || document.querySelector(`.${NS}-rail-flyout`);
      if (!f || !f.isConnected) return;
      if (!isBackgroundVisible()) { f.removeAttribute('data-cx-fly'); return; }
      // 同 refreshPopContrast：body 级玻璃浮层压在壁纸层上，优先采壁纸像素 + 自身玻璃 alpha，避免误判成浅底。
      let ink = null;
      try { ink = sampleWallBehindEl(f, { glassEl: f }); } catch (e) { ink = null; }
      if (!ink) { try { ink = backdropInkBehindEl(f); } catch (e) { ink = null; } }
      if (ink) f.setAttribute('data-cx-fly', ink); else f.removeAttribute('data-cx-fly');
    }
    function refreshPopContrast(popEl) {
      if (typeof document === 'undefined') return;
      const el = popEl || null;
      if (!el || !el.isConnected) return;
      if (!isBackgroundVisible()) { el.removeAttribute('data-cx-pop'); return; }
      // 优先按「壁纸局部像素 + 浮层自身玻璃 alpha」合成选墨：标题栏下拉是 body 级浮层，直接压在壁纸层上，
      // 而壁纸是用 background-image 画的（background-color 透明），backdropInkBehindEl 逐层合成时会把底下
      // 透出来的浅色主题面当成背衬 → 误判成浅底选深墨，黑字压在深壁纸上不辨。改用壁纸采样修正。
      let ink = null;
      try { ink = sampleWallBehindEl(el, { glassEl: el }); } catch (e) { ink = null; }
      if (!ink) { try { ink = backdropInkBehindEl(el); } catch (e) { ink = null; } }
      if (ink) el.setAttribute('data-cx-pop', ink); else el.removeAttribute('data-cx-pop');
    }
    function refreshTintPanelContrast(panelEl) {
      if (typeof document === 'undefined') return;
      const el = panelEl || document.querySelector(`.${NS}-tint-panel`);
      if (!el || !el.isConnected) return;
      if (!isBackgroundVisible() || !lastBgImageUrl()) { el.removeAttribute('data-cx-tint'); return; }
      let ink = null;
      try { ink = sampleWallBehindEl(el, { glassEl: el }); } catch (e) { ink = null; }
      if (!ink) { try { ink = backdropInkBehindEl(el); } catch (e) { ink = null; } }
      if (ink) el.setAttribute('data-cx-tint', ink); else el.removeAttribute('data-cx-tint');
    }
    function refreshNavArrowContrast() {
      if (typeof document === 'undefined') return;
      // 跨包（方案 C）：箭头容器归 nav 包。本包独立安装时本地 Map 为空，
      // 改按渲染出来的 class 查 DOM（容器由 navArrowsRoot 创建，class 固定）。
      const roots = navArrowsRoots.size
        ? Array.from(navArrowsRoots.values())
        : Array.prototype.slice.call(document.querySelectorAll(`.${NS}-nav-arrows`));
      for (const root of roots) {
        if (!root || !root.isConnected) continue;
        if (root.dataset.on !== '1' || !isBackgroundVisible()) { root.removeAttribute('data-cx-nav'); continue; }
        let btn = null;
        for (const b of Array.prototype.slice.call(root.children)) {
          if (b && b.nodeType === 1 && getComputedStyle(b).display !== 'none') { btn = b; break; }
        }
        if (!btn) btn = root.firstElementChild;
        let ink = null;
        try { ink = sampleWallBehindEl(btn || root, { glassEl: btn || root }); } catch (e) { ink = null; }
        if (!ink) { try { ink = backdropInkBehindEl(btn || root); } catch (e) { ink = null; } }
        if (ink) root.setAttribute('data-cx-nav', ink); else root.removeAttribute('data-cx-nav');
      }
    }
    function refreshNavHistoryContrast(popEl) {
      if (typeof document === 'undefined') return;
      // 跨包（方案 C）：历史浮层归 nav 包，独立安装时本地变量为空 → 按 class 查 DOM。
      const el = popEl || navHistoryPop || document.querySelector(`.${NS}-nav-history-pop`);
      if (!el || !el.isConnected || el.dataset.on !== '1') return;
      if (!isBackgroundVisible()) { el.removeAttribute('data-cx-nhist'); return; }
      let ink = null;
      try { ink = sampleWallBehindEl(el, { glassEl: el }); } catch (e) { ink = null; }
      if (!ink) { try { ink = backdropInkBehindEl(el); } catch (e) { ink = null; } }
      if (ink) el.setAttribute('data-cx-nhist', ink); else el.removeAttribute('data-cx-nhist');
    }
    function refreshTurnOutlineContrast() {
      if (typeof document === 'undefined') return;
      var nav = null;
      var navs = document.querySelectorAll('nav');
      for (var i = 0; i < navs.length; i++) {
        if (navs[i].querySelector('[class*="_marks"]')) { nav = navs[i]; break; }
      }
      if (!nav) return;
      var r = nav.getBoundingClientRect();
      if (r.width < 1 || r.height < 1 || !isBackgroundVisible()) { nav.removeAttribute('data-cx-turnrail'); return; }
      var ink = null;
      try { ink = sampleWallBehindEl(nav); } catch (e) { ink = null; }
      if (!ink) { try { ink = backdropInkBehindEl(nav); } catch (e) { ink = null; } }
      if (ink) nav.setAttribute('data-cx-turnrail', ink); else nav.removeAttribute('data-cx-turnrail');
    }
    function computeGlobalHeaderInk() {
      if (typeof document === 'undefined') return undefined;
      if (!isBackgroundVisible()) return null;
      const url = lastBgImageUrl();
      if (!url) { const pink = programmaticBgInk(); return pink || videoInk(); }
      const cvObj = getTabWallCanvas(url);
      if (!cvObj) return undefined;
      let g = null; try { g = tabRegionColor(cvObj, 0, 0, cvObj.imgNatW, cvObj.imgNatH); } catch (e) { g = null; }
      if (!g) return undefined;
      const L = relLuminance(g.r, g.g, g.b);
      const HDR_LIGHT_L = 0.910; const HDR_DARK_L = 0.0061;
      const forceWhite = L > 0.02 && L < 0.40;
      const cWhite = (HDR_LIGHT_L + 0.05) / (L + 0.05);
      const cDark = (L + 0.05) / (HDR_DARK_L + 0.05);
      const dark = forceWhite ? false : (cDark > cWhite * 1.15);
      return dark ? 'dark' : 'light';
    }
    function refreshTitlebarContrast() {
      if (typeof document === 'undefined') return;
      const bars = document.querySelectorAll(`.${NS}-titlebar`);
      if (!bars.length) return;
      const on = isBackgroundVisible();
      let ink = null;
      if (on) {
        let crumbInk = null;
        try { const c = document.querySelector(THEME_COMPOSER_CHIP_CRUMB_SEL); if (c) crumbInk = c.getAttribute('data-hdr-fg'); } catch (e) { crumbInk = null; }
        if (crumbInk === 'light' || crumbInk === 'dark') ink = crumbInk;
        // 兜底：宿主没有原生 crumb（或 crumb 尚未打 data-hdr-fg）时，直接取全局壁纸极性，
        // 避免标题栏回落 label-primary（浅色主题=深墨）压在深壁纸上看不清（用户 2026-12-03 报）。
        if (!ink) {
          try {
            const g = computeGlobalHeaderInk() || programmaticBgInk() || videoInk();
            if (g === 'light' || g === 'dark') ink = g;
          } catch (e) { /* ignore */ }
        }
      }
      const app = (node) => { if (!node) return; if (ink) node.setAttribute('data-cx-tb', ink); else node.removeAttribute('data-cx-tb'); };
      bars.forEach(app);
    }
