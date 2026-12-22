    // ===== 桌面收起态顶栏「左侧栏(opener) + 新会话」两枚图标守卫 =====
    // 用户要求：这两枚图标直接跟随「标题颜色」同一套守卫（取 crumb 的 data-hdr-fg，回落全局壁纸极性），
    // 而不是逐按钮采样。用 JS 打 data-dsk-hdr 标记 + data-hdr-fg 极性，配 ensureLeadingGuardStyle 的静态 CSS。
    let leadingGuardStyleEl = null;
    function ensureLeadingGuardStyle() {
      if (typeof document === 'undefined') return;
      if (leadingGuardStyleEl && leadingGuardStyleEl.isConnected) return;
      const css = ''
        + `[data-dsk-hdr][data-hdr-fg="light"],[data-dsk-hdr][data-hdr-fg="light"] *{color:#f7f5ef!important;text-shadow:0 1px 2px rgba(0,0,0,.55),0 0 1px rgba(0,0,0,.45)!important;}`
        + `[data-dsk-hdr][data-hdr-fg="light"] svg,[data-dsk-hdr][data-hdr-fg="light"] svg *,[data-dsk-hdr][data-hdr-fg="light"] path{color:#f7f5ef!important;stroke:#f7f5ef!important;fill:#f7f5ef!important;filter:drop-shadow(0 1px 1.6px rgba(0,0,0,.6))!important;}`
        + `[data-dsk-hdr][data-hdr-fg="dark"],[data-dsk-hdr][data-hdr-fg="dark"] *{color:#12141a!important;text-shadow:none!important;}`
        + `[data-dsk-hdr][data-hdr-fg="dark"] svg,[data-dsk-hdr][data-hdr-fg="dark"] svg *,[data-dsk-hdr][data-hdr-fg="dark"] path{color:#12141a!important;stroke:#12141a!important;fill:#12141a!important;filter:none!important;}`
        // 下拉（rail flyout）里的文件夹图标：原来恒吃 label-tertiary 灰，跟 flyout 文字一起翻墨。
        + `html:root [data-cx-fly="light"] .${NS}-rail-flyout-ic{color:#f7f5ef!important;}`
        + `html:root [data-cx-fly="dark"] .${NS}-rail-flyout-ic{color:#12141a!important;}`;
      try {
        const st = document.createElement('style');
        st.id = `${NS}-hdr-leading-guard`;
        st.textContent = css;
        (document.head || document.documentElement).appendChild(st);
        leadingGuardStyleEl = st;
      } catch (e) { leadingGuardStyleEl = null; }
    }
    // 找「左侧栏 opener + 新会话」这一排按钮：从 opener 向上找第一个含 2~3 个按钮的祖先（controls 行），
    // 超过 3 个按钮说明已爬到 header，停止、只处理 opener，避免误标整行 header。Tooltip 可能包一层，故逐级向上。
    function leadingHeaderButtons() {
      const opener = document.querySelector('[data-sidebar-opener]');
      if (!opener || opener.offsetParent === null) return [];
      let p = opener.parentElement;
      for (let i = 0; p && i < 4; i++) {
        const bs = Array.prototype.slice.call(p.querySelectorAll('button'));
        if (bs.length >= 2 && bs.length <= 3) return bs;
        if (bs.length > 3) break;
        p = p.parentElement;
      }
      return [opener];
    }
    function refreshLeadingHeaderContrast() {
      if (typeof document === 'undefined') return;
      const btns = leadingHeaderButtons();
      if (!btns.length) return;
      ensureLeadingGuardStyle();
      const on = isBackgroundVisible();
      let ink = null;
      if (on) {
        try { const c = document.querySelector(THEME_COMPOSER_CHIP_CRUMB_SEL); if (c) { const v = c.getAttribute('data-hdr-fg'); if (v === 'light' || v === 'dark') ink = v; } } catch (e) { /* ignore */ }
        if (!ink) {
          try {
            const g = computeGlobalHeaderInk() || programmaticBgInk() || videoInk();
            if (g === 'light' || g === 'dark') ink = g;
          } catch (e) { /* ignore */ }
        }
      }
      btns.forEach((b) => { try { b.setAttribute('data-dsk-hdr', '1'); if (ink) b.setAttribute('data-hdr-fg', ink); else b.removeAttribute('data-hdr-fg'); } catch (e) { /* ignore */ } });
    }
    function refreshHeroContrast() {
      if (typeof document === 'undefined') return;
      const composer = document.querySelector('[data-slot="conversation.composer"]');
      const hero = composer ? composer.querySelector('[class*="composerHero"]') : null;
      // 清理已失效（宿主重渲染/离开新会话）的旧标记
      document.querySelectorAll('[data-cx-hero]').forEach((e) => { if (!hero || !hero.contains(e)) e.removeAttribute('data-cx-hero'); });
      if (!hero) return;
      const on = isBackgroundVisible();
      const mark = (el, ink) => { if (!el) return; if (ink) el.setAttribute('data-cx-hero', ink); else el.removeAttribute('data-cx-hero'); };
      // 取墨极性统一跟随「全局壁纸极性」（与标题栏 crumb / 侧栏 / 搜索同一套），保证整屏文案同色。
      // 历史坑（用户 2026-12-02 报「其他人白的，hero 黑的」）：原按逐元素局部亮度采样，hero 标题恰好压在
      // 壁纸较亮的橙黄斑块上 → 判成浅底选深墨，与周围白字截然不同；改为跟全局极性后即与其它区域统一。
      // 全局极性算不出（canvas 未就绪 / 视频壁纸）时，回落到逐元素局部采样兜底。
      let gink = null;
      if (on) { try { gink = computeGlobalHeaderInk() || null; } catch (e) { gink = null; } }
      const pick = (el) => (on ? (gink || sampleWallBehindEl(el)) : null);
      // ① 标题（排除预览徽标 span）
      const titleGroup = hero.querySelector('[class*="titleGroup"]');
      if (titleGroup) {
        Array.from(titleGroup.querySelectorAll(':scope > span'))
          .filter((s) => !/previewBadge/.test(s.className || ''))
          .forEach((s) => mark(s, pick(s)));
      }
      // ② 工作区选择按钮（文件夹图标 + 工作区名）
      const wsBtn = hero.querySelector('[class*="heroWorkspaceRow"] button') || hero.querySelector('[class*="workspaceLabel"]');
      mark(wsBtn, pick(wsBtn));
      // ③ 创造模式 seat（Creator mode 标签 + 箭头）
      const creatorBtn = hero.querySelector('[data-slot="conversation.hero.agentPreset"] button') || hero.querySelector('[class*="seatLabel"]');
      mark(creatorBtn, pick(creatorBtn));
      // ④ hero logo（鲸鱼 svg）：此前漏标，浅色主题 + 深色壁纸这种反色组合下 logo 深墨压深底会隐形。
      //    其 path fill=currentColor，标记父容器（fishHitbox）后随 [data-cx-hero] 的 color 一起翻白/翻黑。
      const heroLogo = hero.querySelector('[class*="fishHitbox"]') || hero.querySelector('[class*="headline"]');
      mark(heroLogo, pick(heroLogo));
    }
    let composerDockRAF = 0;
    let composerDockTrackingBound = false;
    function updateComposerContrast() {
      if (typeof document === 'undefined') return;
      const on = isBackgroundVisible();
      // ---- 底部指示器：自适应墨色（保留玻璃底）----
      const dock = document.querySelector('[data-composer-dock]');
      if (dock) {
        let applied = false;
        if (on) {
          const url = lastBgImageUrl();
          const layer = document.getElementById(THEME_BG_LAYER_ID);
          const cvObj = url ? getTabWallCanvas(url) : null;
          const r = dock.getBoundingClientRect();
          if (!url) {
            const vink = programmaticBgInk() || videoInk();
            if (vink) { dock.setAttribute('data-cx-fg', vink); dock.removeAttribute('data-cx-onlight'); applied = true; }
          }
          if (url && layer && cvObj && r.width >= 10 && r.height >= 4) {
            const lr = layer.getBoundingClientRect();
            if (lr.width && lr.height) {
              const scale = Math.max(lr.width / cvObj.imgNatW, lr.height / cvObj.imgNatH);
              const offX = (lr.width - cvObj.imgNatW * scale) / 2;
              const offY = (lr.height - cvObj.imgNatH * scale) / 2;
              const ix0 = (r.left - lr.left - offX) / scale;
              const iy0 = (r.top - lr.top - offY) / scale;
              const ix1 = (r.right - lr.left - offX) / scale;
              const iy1 = (r.bottom - lr.top - offY) / scale;
              const st = tabRegionColor(cvObj, ix0, iy0, ix1, iy1);
              if (st) {
                const glass = parseCssColorToRgba(getComputedStyle(dock, '::before').backgroundColor) || { r: 255, g: 255, b: 255, a: 0 };
                const comp = {
                  r: glass.r * glass.a + st.r * (1 - glass.a),
                  g: glass.g * glass.a + st.g * (1 - glass.a),
                  b: glass.b * glass.a + st.b * (1 - glass.a),
                };
                const bgL = relLuminance(comp.r, comp.g, comp.b);
                const cWhite = (TB_LIGHT_L + 0.05) / (bgL + 0.05);
                const cDark = (bgL + 0.05) / (TB_DARK_L + 0.05);
                dock.setAttribute('data-cx-fg', cDark > cWhite ? 'dark' : 'light');
                dock.removeAttribute('data-cx-onlight');
                applied = true;
              }
            }
          }
        }
        if (!applied) { dock.removeAttribute('data-cx-fg'); dock.removeAttribute('data-cx-onlight'); }
      }
      // ---- 输入卡占位文案：自适应墨色（同款，采输入卡玻璃自身 alpha 合成底色）----
      const cardEl = document.querySelector('[data-composer-card]');
      if (cardEl) {
        let phApplied = false;
        if (on) {
          const url = lastBgImageUrl();
          const layer = document.getElementById(THEME_BG_LAYER_ID);
          const cvObj = url ? getTabWallCanvas(url) : null;
          const ph = cardEl.querySelector('[data-composer-placeholder]');
          const sampleEl = ph || cardEl;
          const r = sampleEl.getBoundingClientRect();
          if (!url) {
            const vink = programmaticBgInk() || videoInk();
            if (vink) { cardEl.setAttribute('data-cx-ph', vink); cardEl.setAttribute('data-cx-text', vink); phApplied = true; }
          }
          if (url && layer && cvObj && r.width >= 10 && r.height >= 4) {
            const lr = layer.getBoundingClientRect();
            if (lr.width && lr.height) {
              const scale = Math.max(lr.width / cvObj.imgNatW, lr.height / cvObj.imgNatH);
              const offX = (lr.width - cvObj.imgNatW * scale) / 2;
              const offY = (lr.height - cvObj.imgNatH * scale) / 2;
              const st = tabRegionColor(cvObj,
                (r.left - lr.left - offX) / scale, (r.top - lr.top - offY) / scale,
                (r.right - lr.left - offX) / scale, (r.bottom - lr.top - offY) / scale);
              if (st) {
                const glass = parseCssColorToRgba(getComputedStyle(cardEl).backgroundColor) || { r: 255, g: 255, b: 255, a: 0 };
                const comp = {
                  r: glass.r * glass.a + st.r * (1 - glass.a),
                  g: glass.g * glass.a + st.g * (1 - glass.a),
                  b: glass.b * glass.a + st.b * (1 - glass.a),
                };
                const bgL = relLuminance(comp.r, comp.g, comp.b);
                const cWhite = (TB_LIGHT_L + 0.05) / (bgL + 0.05);
                const cDark = (bgL + 0.05) / (TB_DARK_L + 0.05);
                const ink = cDark > cWhite ? 'dark' : 'light';
                cardEl.setAttribute('data-cx-ph', ink);
                // 正文字（实际输入区）与占位符共用同一判定，补上原来只守卫占位符的缺口
                cardEl.setAttribute('data-cx-text', ink);
                phApplied = true;
              }
            }
          }
        }
        if (!phApplied) { cardEl.removeAttribute('data-cx-ph'); cardEl.removeAttribute('data-cx-text'); }
      }
      // ---- 输入卡：原浅底反色兜底 ----
      const cards = [document.querySelector('[data-composer-card]')].filter(Boolean);
      for (const el of cards) {
        if (!on) { el.removeAttribute('data-cx-onlight'); continue; }
        const r = el.getBoundingClientRect();
        if (r.width < 10 || r.height < 4) continue;
        const ys = r.top + r.height * 0.5;
        const xs = [r.left + 24, (r.left + r.right) / 2, r.right - 24];
        let lumSum = 0, wSum = 0;
        for (const x of xs) {
          let hit;
          try { hit = document.elementsFromPoint(x, ys); } catch (e) { continue; }
          for (const e of hit) {
            if (e.closest && e.closest('[class*="composerSeat"]')) continue; // 跳过输入框自身
            const bg = getComputedStyle(e).backgroundColor || '';
            const m = bg.match(/[\d.]+/g);
            if (!m || m.length < 3) continue;
            const a = m.length >= 4 ? parseFloat(m[3]) : 1;
            if (!(a >= 0.15)) continue;
            lumSum += (0.299 * +m[0] + 0.587 * +m[1] + 0.114 * +m[2]) / 255 * a; wSum += a;
            break;
          }
        }
        const lum = wSum ? lumSum / wSum : 0;
        if (lum > 0.6) el.setAttribute('data-cx-onlight', ''); else el.removeAttribute('data-cx-onlight');
      }
      // 新会话 hero（标题/工作区/创造模式）文案守卫：跟输入框同一轮调度刷新（scroll/resize + 800ms 轮询）。
      try { refreshHeroContrast(); } catch (e) { /* ignore */ }
      // 标题栏「工作区名 + icon」+ 两个导航下拉文案守卫：同轮调度刷新（壁纸变化/滚动时保持正确墨色）。
      try { refreshTitlebarContrast(); } catch (e) { /* ignore */ }
      try { refreshLeadingHeaderContrast(); } catch (e) { /* ignore */ }
      try { document.querySelectorAll(`.${NS}-pop`).forEach((p) => refreshPopContrast(p)); } catch (e) { /* ignore */ }
      // 会话底色色板：同轮调度刷新（壁纸变化/滚动/800ms 轮询时保持正确墨色，色板开着也不发灰）。
      try { refreshTintPanelContrast(); } catch (e) { /* ignore */ }
      // 会话导航箭头/历史按钮图标文案守卫：同轮调度刷新（壁纸/滚动变化时保持正确墨色）。
      try { refreshNavArrowContrast(); } catch (e) { /* ignore */ }
      // 历史消息弹框文案守卫：开着时同轮刷新（壁纸变化/滚动时保持正确墨色）。
      try { refreshNavHistoryContrast(); } catch (e) { /* ignore */ }
      // 右侧轮次导航（消息树）细线守卫：同轮刷新（壁纸/滚动变化时保持细线可见）。
      try { refreshTurnOutlineContrast(); } catch (e) { /* ignore */ }
    }
    function ensureComposerDockTracking() {
      if (typeof window === 'undefined') return;
      if (!composerDockTrackingBound) {
        composerDockTrackingBound = true;
        const schedule = () => {
          if (composerDockRAF) return;
          composerDockRAF = requestAnimationFrame(() => { composerDockRAF = 0; try { updateComposerContrast(); } catch (e) { /* ignore */ } });
        };
        window.addEventListener('scroll', schedule, true);
        window.addEventListener('resize', schedule);
        window.setInterval(schedule, 800);
      }
      try { updateComposerContrast(); } catch (e) { /* ignore */ }
    }
    // 「预设主题」与「壁纸设定」两个开关各管各的：选中预设主题时看 presets 开关，
    // 自定义壁纸时看壁纸开关，互不联动。
    function isBackgroundVisible() {
      const preset = String(readPref(PREF_KEYS.themeBgPreset, 'aurora'));
      const isPreset = preset.startsWith('distro:')
        || THEME_BG_PRESETS.some((p) => p.id === preset)
        || THEME_DOT_PRESETS.some((p) => p.id === preset)
        || THEME_PIXEL_PRESETS.some((p) => p.id === preset);
      return isPreset ? readBoolPref(PREF_KEYS.themePresetsEnabled, false) : readBoolPref(PREF_KEYS.themeBgEnabled, false);
    }
    function applyThemeBackgroundNow(changedKey) {
      if (changedKey && changedKey !== PREF_KEYS.themeEnabled && changedKey !== PREF_KEYS.themeEffect
        && changedKey !== PREF_KEYS.themeBgEnabled && changedKey !== PREF_KEYS.themePresetsEnabled && changedKey !== PREF_KEYS.themeBgPreset
        && changedKey !== PREF_KEYS.themeBgImage && changedKey !== PREF_KEYS.themeBgOpacity
        && changedKey !== PREF_KEYS.themeBgBlur && changedKey !== PREF_KEYS.themeBgLiveId
        && changedKey !== PREF_KEYS.themeBgLiveMeta
        && changedKey !== PREF_KEYS.themeBgImageVeil
        && changedKey !== PREF_KEYS.themeBgVideoVeil
        && changedKey !== PREF_KEYS.rightbarBacking
        && changedKey !== PREF_KEYS.themeDotSpacing && changedKey !== PREF_KEYS.themeDotOpacity
        && changedKey !== PREF_KEYS.composerMask
        && changedKey !== PREF_KEYS.glassSurfaces
        && changedKey !== PREF_KEYS.avatarBubbleAlpha
        && changedKey !== PREF_KEYS.avatarBubbleBlur
        && changedKey !== PREF_KEYS.sidebarEdgeGuard) return;
      const on = isBackgroundVisible();
      let layer = document.getElementById(THEME_BG_LAYER_ID);
      let styleEl = document.getElementById(THEME_BG_STYLE_ID);
      if (!on) {
        try { removeLiveDom(); } catch (e) { /* ignore */ }
        if (layer) layer.remove();
        if (styleEl) styleEl.remove();
        const veil = document.getElementById(THEME_BG_VEIL_ID);
        if (veil) veil.remove();
        bgVeilContext = null;
        try { applySidebarContrast(); } catch (e) { /* ignore */ }
        try { applyRightbarContrast(); } catch (e) { /* ignore */ }
        try { applyPluginPanelContrast(); } catch (e) { /* ignore */ }
        try { scheduleTabbarColors(); } catch (e) { /* ignore */ }
        return;
      }
      if (!layer) {
        layer = document.createElement('div');
        layer.id = THEME_BG_LAYER_ID;
        layer.setAttribute('aria-hidden', 'true');
        document.body.prepend(layer);
      }
      ensureBgVeilObserver();
      ensureBgVeilEl(layer);
      const baseOpaque = readBaseOpaque();
      const bgPref = readPref(PREF_KEYS.themeBgPreset, 'aurora');
      // 发行版套餐底色：'distro:<id>' → 查 THEME_PRESETS 的 bg 声明；底色随深浅切换走 style 规则
      const distroHit = typeof bgPref === 'string' && bgPref.startsWith('distro:')
        ? THEME_PRESETS.find((p) => p.id === bgPref.slice(7) && p.bg) : null;
      const preset = distroHit ? null : THEME_BG_PRESETS.find((p) => p.id === bgPref);
      const dotHit = (!distroHit && !preset) ? THEME_DOT_PRESETS.find((p) => p.id === bgPref) : null;
      const pixelHit = (!distroHit && !preset && !dotHit) ? THEME_PIXEL_PRESETS.find((p) => p.id === bgPref) : null;
      const image = preset || distroHit || dotHit || pixelHit ? '' : readPref(PREF_KEYS.themeBgImage, '');
      // 动态壁纸（动图 / MP4）：仅在无预置/无发行版/无静态图时生效，优先级最低
      const liveId = (preset || distroHit || dotHit || pixelHit || image) ? '' : readPref(PREF_KEYS.themeBgLiveId, '');
      // 浅色主题若已有提亮缓存，背景直接上提亮版，避免先铺原图再闪一下
      const darkThemeNow = !!(document.body && document.body.hasAttribute('data-ds-dark-theme'));
      const imageVeilNow = readBoolPref(PREF_KEYS.themeBgImageVeil, true);
      const imgUrl = (image && !darkThemeNow && imageVeilNow && bgLiftCache.token === image && bgLiftCache.url) ? bgLiftCache.url : image;
      // 可见度（themeBgOpacity，20-100，默认 80）：控制壁纸本体浓淡——
      // 值越大壁纸越清晰醒目、越小越淡入底色（与相邻「模糊」为一组，都作用于背景）。
      // 用一层「同底色半透明渐变」叠在背景图之上实现，不改图层 opacity（避免透出白底）。
      const bgFade = bgFadeLayer();
      // inset 负值外扩 40px：filter:blur 的边缘不吃掉画面四周
      let bgDecl = `position:fixed;left:-40px;top:-40px;right:-40px;bottom:-40px;z-index:-1;pointer-events:none;`;
      if (distroHit) {
        // 发行版底色不放 inline（inline 锁死后深浅切换无法跟随），交给下方 style 规则
        bgDecl += `background-color:transparent;filter:blur(${clampNum(readPref(PREF_KEYS.themeBgBlur, 10), 0, 30, 10)}px);`;
      } else {
        if (dotHit) {
          // 点阵背景：固定底色 + 点阵贴图，跳过 bgFade 与 filter:blur（模糊会把点糊掉）
          const dotCss = buildDotBackground(dotHit.mode);
          bgDecl += `background-color:${dotCss.base};background-image:${dotCss.image};background-size:${dotCss.size};left:0;top:0;right:0;bottom:0;`;
        } else if (pixelHit) {
          // 像素风格：像素底图（image-rendering:pixelated 放大小图）+ 可选细网格，跳过 bgFade 与 blur（会糊掉像素）
          const pxSrc = darkThemeNow ? pixelHit.src : (pixelHit.srcLight || pixelHit.src);
          const pxCss = buildPixelBackground(pxSrc, readBoolPref(PREF_KEYS.themePixelGrid, true), darkThemeNow ? '#0a0f12' : '#eef4f2');
          // 像素层不模糊，不能用 -40px 外扩（那是给 filter:blur 留边的），否则整图相对视口偏 40px
          bgDecl += `background-color:${pxCss.base};background-image:${pxCss.image};background-size:${pxCss.size};background-position:${pxCss.position};image-rendering:pixelated;left:0;top:0;right:0;bottom:0;`;
        } else {
          bgDecl += `background-color:${baseOpaque};`;
          if (preset) {
            bgDecl += `background-image:${bgFade},${preset.css};`;
          } else if (image) {
            bgDecl += `background-image:${bgFade},url("${imgUrl}");background-size:cover;background-position:center;`;
          } else if (liveId) {
            // 动图直接铺背景图（浏览器原生逐帧播放）；视频由 renderLiveVideo 建 <video> 子层。
            const liveMeta = getLiveMeta(liveId);
            if (!liveMeta || liveMeta.kind !== 'video') {
              const liveSrc = liveAnimSrc(liveId, liveMeta);
              if (liveSrc) bgDecl += `background-image:url("${liveSrc}");background-size:cover;background-position:center;`;
            }
          }
          // 动态壁纸一律跳过 filter:blur（逐帧重滤镜极耗 GPU）
          if (!liveId) bgDecl += `filter:blur(${clampNum(readPref(PREF_KEYS.themeBgBlur, 10), 0, 30, 10)}px);`;
        }
      }
      if (layer.style.cssText !== bgDecl) layer.style.cssText = bgDecl;
      // 壁纸平均亮度 → 加纱量（方案 C）：随来源（上传图/distro 底色/渐变预设）设置上下文
      if (!liveId) removeLiveDom();
      if (distroHit) {
        bgVeilContext = { type: 'distro', lumaLight: lastHexLuma(distroHit.bg.light), lumaDark: lastHexLuma(distroHit.bg.dark) };
        paintBgVeil();
      } else if (preset) {
        bgVeilContext = { type: 'preset' };
        paintBgVeil();
      } else if (image) {
        if (!bgVeilContext || bgVeilContext.type !== 'image' || bgVeilContext.token !== image) {
          bgVeilContext = { type: 'image', token: image, luma: null };
          applyImageBackdrop(); // 先按当前主题铺原图/清纱，采样回来再提亮
          const token = image;
          sampleImageLuma(image).then((luma) => {
            if (bgVeilContext && bgVeilContext.type === 'image' && bgVeilContext.token === token) {
              bgVeilContext.luma = luma;
              applyImageBackdrop();
            }
          });
        } else {
          applyImageBackdrop();
        }
      } else if (liveId) {
        applyLiveBackdrop(liveId, 'transparent');
      } else {
        bgVeilContext = null;
        paintBgVeil();
      }
      // body 透明化：官方 body 底色压在 bg 层之上会挡住背景；html 一并透明兜 canvas
      let css = 'html,body{background-color:transparent!important;}';
      // 官方大容器各自画了不透明白底（frame/sidebarCol/bottomRow/会话 root/tab host），
      // 会整块挡住 z-index:-1 的壁纸层——用 data-slot 稳定锚点（+语义类名后缀）逐个透明化。
      // hash 类不硬编码：sidebarCol/bottomRow/tabHost 等是 css-modules 的语义段，跨版本相对稳定；
      // "tabHost" 用 i 标志兼容 emptyTabHost/_tabHost 两种命名，右栏并行会话布局即 _tabHost_ 系。
      // 中间会话区 / 右侧栏的实底有两个真实来源（2026-12-11 从宿主 asar 逐层抽出来的）：
      //  1) 会话骨架根 ConversationRoot 的 .root → 宿主 ConversationRoot.module.css 里
      //     `.root{background:var(--dsw-alias-bg-base)}`（渲染成 [class*="_root"]，如 .kiGsTW_root）；
      //  2) darwin 下 `[data-platform=darwin] .centerCol/.rightbarCol{background:var(--dsw-alias-bg-base)}`；
      //  3) 输入区座 .composerSeat{background:linear-gradient(180deg, transparent, var(--dsw-alias-bg-base) 36px)}
      //     —— 输入框上方 36px 起是实底 bg-base，不清它，会话区底部那一条永远是白的。
      // 关键：这个 .root 并不是 [data-slot="main.conversation"] 的「直接子节点」（中间隔着 slot 包装层），
      // 只写 `>` 选不中 → 会话区照样白。这里用 :has([data-conversation-scroll]) 精确定位「真正承载
      // 滚动区的那个 _root」，既命中又不会误伤会话内部其它也叫 *_root 的卡片。只清底色、不加玻璃/模糊，
      // 壁纸的「可见度/模糊」才能原样生效。（整段只在壁纸/主题背景开启时注入，不影响默认无壁纸外观。）
      css += 'html:root [class*="centerCol"],html:root [class*="rightbarCol"],html:root [class*="composerSeat"],html:root [data-slot="main.conversation"],html:root [data-slot="main.conversation"]>[class*="_root"],html:root [data-slot="main.conversation"] [class*="_root"]:has([data-conversation-scroll]),html:root [data-slot="rightbar"]>[class*="_root"],html:root [data-slot="rightbar"] [class*="_root"]:has([data-conversation-scroll]){background-color:transparent!important;background:transparent!important;}';
      css += 'html:root [data-slot="root"]>div,html:root [data-slot="sidebar"]>div,html:root [data-slot="sidebar"] [data-slot="sidebar.panellist"]>div,html:root [data-slot="main.conversation"]>div,html:root [data-slot="rightbar"]>div,html:root [data-slot="rightbar"] [data-slot="rightbar.session"]>div,html:root [data-slot="conversation.composer"]>div,html:root [data-slot="conversation.input.dock"]>div,html:root [class*="sidebarCol"],html:root [class*="bottomRow"],html:root [class*="tabHost" i],html:root [class*="tabLayout" i],html:root [class*="tabCell" i]{background-color:transparent!important;}';
      // 右栏并行会话的引导入口卡也画白底，一并放透明（卡片描边保留）
      css += 'html:root [data-slot="sidebar.right.tab.guide.entry"]>*{background-color:transparent!important;}';
      // 右栏视图底衬（设置项「右侧栏视图底衬」，用户 2026-11-19 指定三档）：
      //   none        任何状态都无衬底（保持透明）
      //   fullscreen  仅全屏下衬底（默认；修全屏面板透明、会话内容直透的 bug）
      //   always      右侧栏一直显示衬底
      // 衬底取「轨迹/上下文」视图同款：浅 .5 白 / 深 rgba(40,42,52,.5) + blur10。
      const rbBacking = readPref(PREF_KEYS.rightbarBacking, 'fullscreen');
      if (rbBacking === 'fullscreen' || rbBacking === 'always') {
        const rbAttr = rbBacking === 'always' ? '[data-sidebar-right-panel]' : '[data-sidebar-right-panel="fullscreen"]';
        // 只给「容器」铺一层（_tabHost_ / _emptyTabHost_）。绝不能用 [class*="tabHost" i]——它是子串匹配，
        // 会连 _tabHost_ 里的 tabHostHeader / tabHostBody 两个子层一起命中，.5 白叠 .5 白 ≈75% 白，
        // 就是「右栏全屏底色太白」的根因（2026-12-12 排查）。子层靠上面的 transparent!important 清成透明即可。
        // 跨版本容器层判定：旧版 `_tabHost_` / `_emptyTabHost_`，新版 `<hash>_tabHost` / `<hash>_emptyTabHost`。
        // 用 [class*="tabHost" i] 覆盖两种格式，再用 :not 排掉 tabHostHeader / tabHostBody 两个子层
        // （否则 .5 白叠 .5 白 ≈75% 白，即 2026-12-12 修过的「右栏全屏太白」）。
        const TABHOST_SEL = '[class*="tabHost" i]:not([class*="tabHostHeader" i]):not([class*="tabHostBody" i])';
        css += `html:root ${rbAttr} ${TABHOST_SEL}{background-color:rgba(255,255,255,.5)!important;backdrop-filter:blur(10px) saturate(160%)!important;-webkit-backdrop-filter:blur(10px) saturate(160%)!important;}`;
        css += `html:root body[data-ds-dark-theme] ${rbAttr} ${TABHOST_SEL}{background-color:rgba(40,42,52,.5)!important;}`;
      }
      // 右栏文案守卫（applyRightbarContrast 打 data-cx-rb）：深壁纸上把右栏文字翻浅，
      // 并把代码块换成深色玻璃 + 浅色 shiki 色板（保留语法高亮，不把整块刷白）。
      css += 'html:root [data-cx-rb="dark"] .md-code-block{background-color:rgba(26,28,34,.55)!important;border-color:rgba(255,255,255,.10)!important;backdrop-filter:blur(18px) saturate(1.4)!important;-webkit-backdrop-filter:blur(18px) saturate(1.4)!important;}';
      css += 'html:root [data-cx-rb="dark"] pre.shiki.css-variables{background-color:transparent!important;--shiki-foreground:#e6edf3;--shiki-token-comment:#8b949e;--shiki-token-keyword:#ff7b72;--shiki-token-string:#a5d6ff;--shiki-token-string-expression:#7ee787;--shiki-token-function:#d2a8ff;--shiki-token-constant:#79c0ff;--shiki-token-parameter:#ffa657;--shiki-token-punctuation:#c9d1d9;--shiki-token-link:#58a6ff;}';
      // 行内代码（反引号包裹的 <code>，如 `desktop`/`fs.watch`）宿主底色是 --dsw-alias-markdown-inline-code
      // = --dsw-static-neutral-50 = rgb(250,250,250) 近白；深壁纸守卫又把 label-primary 翻成 #f5f3ef 近白，
      // 于是行内代码「近白字 + 近白底」= 一片白色块、文字消失（用户 2026-11-22 报的右栏 md 白块）。
      // 只给行内 code 换淡玻璃深底 + 浅字；用 :not(pre)>code 排除围栏代码块里的 <code>（已由上面 .md-code-block/pre.shiki 规则接管）。
      css += 'html:root [data-cx-rb="dark"] :not(pre)>code{background-color:rgba(255,255,255,.13)!important;border-color:rgba(255,255,255,.20)!important;color:#f5f3ef!important;}';
      // 右栏工具栏/图标按钮的玻璃 chip 自带 backdrop-filter(26px)，紧贴会滚动重绘的代码层时，
      // Chromium 合成容易在 chip 边缘出现「半截闪色」。深壁纸守卫下改成同色度实色 chip：
      // 观感几乎不变，但不再有滚动时的合成抖动。
      css += 'html:root [data-cx-rb="dark"] button[class*="tool"],html:root [data-cx-rb="dark"] button[class*="iconButton"],html:root [data-cx-rb="dark"] button[class*="_addTab"],html:root [data-cx-rb="dark"] button[class*="_tabClose"]{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;background-color:rgba(255,255,255,.14)!important;}';
      // forge「变更请求 · 本地视图」卡片（宿主 LocalChangesCard，锚点 data-forge-local）自带浅底
      // var(--dsw-alias-bg-layer-1)（浅主题≈近白）；右栏深壁纸守卫把 label-* 翻浅后，卡片就成了
      // 「白字压浅底」一片看不清（用户 2026-12-12 报：左侧红框按钮开的右栏里 1 个文件 看不见）。
      // 与代码块同款深玻璃底 + 浅色描边，文字自然可读；+N/-N 用 state-success/error 色不受影响。
      // 用 data-forge-local 稳定锚点，不碰 css-modules 哈希类 _1C7SgG_local。
      css += 'html:root [data-cx-rb="dark"] [data-forge-local]{background-color:rgba(26,28,34,.55)!important;border-color:rgba(255,255,255,.10)!important;border-radius:12px!important;backdrop-filter:blur(18px) saturate(1.4)!important;-webkit-backdrop-filter:blur(18px) saturate(1.4)!important;}';
      // 其余「自带实心底」的宿主面（新会话按钮 / 右栏文件树 / 终端 / 变更工具条 / 引导入口卡）
      // 统一铺成与面板一致的半透明玻璃色，壁纸才能真正透出来。
      const glassBg = 'color-mix(in srgb,var(--dsw-alias-bg-base,#16161a) 30%,transparent)';
      css += `html:root button[class*="newSession"],html:root [class*="navigator"][class*="wholePage"],html:root [class*="navigator"] [class*="file"],html:root [class*="checkout"],html:root button[class*="entry"],html:root [class*="fileRow"],html:root [class*="treeRow"]{background-color:${glassBg}!important;}`;
       // 文件预览面包屑点文件夹图标弹出的浮层树（[class*="push"] 变体）：与右栏 wholePage 树同为宿主
       // FileNavigator，但容器+搜索框仍是宿主原生 90% 不透明白卡 → 只把材质统一成同一玻璃色，
       // 保留浮层自身的圆角/阴影以便和预览正文区分（方案 B，用户已确认）。
       css += `html:root [class*="navigator"][class*="push"],html:root [class*="navigator"][class*="push"] [class*="searchField"]{background-color:${glassBg}!important;}`;
      // 终端：xterm 的 .xterm / viewport / screen / rows … 每一层都会命中 [class*="xterm"]，
      // 若层层铺玻璃会叠加成 ≈实白（旧 bug）。改为只在最外层 .xterm 铺一层玻璃，其余各层一律透明；
      // xterm 的直接父容器（插件哈希类 ._UE8Aa_screen，用 :has 避免硬编码 hash）也透明，避免边缘留白头。
      css += 'html:root .xterm,html:root .xterm-viewport,html:root .xterm-scrollable-element,html:root .xterm-screen,html:root .xterm-rows,html:root .xterm-helpers,html:root .xterm-selection,html:root .xterm-decoration-container{background-color:transparent!important;}';
      css += 'html:root :has(>.xterm){background-color:transparent!important;}';
      css += `html:root .xterm{background-color:${glassBg}!important;}`;
      // 新会话按钮内部的文字容器会继承同一背景色，叠成多层近似实心 → 子元素一律透明
      css += 'html:root button[class*="newSession"] *{background-color:transparent!important;}';
      // 深色主题下这些按钮铺 30% 深色底，压在深色壁纸上像一块黑块 → 换成淡淡的白色玻璃
      css += 'html:root body[data-ds-dark-theme] button[class*="newSession"],html:root body[data-ds-dark-theme] button[class*="entry"]{background-color:color-mix(in srgb,#fff 8%,transparent)!important;}';
      // 文件预览（宿主 sidebar-documentpreview）里两处「自带实白底」的宿主面：
      //   ① 代码块语言顶栏 bannerWrap 铺 var(--dsw-alias-bg-base)≈84% 白 → 顶部一条白带；
      //   ② 「加载更多」按钮铺 var(--dsw-alias-bg-layer-2)≈90% 白 → 底部一块白砖。
      // 都换成与其它宿主面一致的 30% 玻璃，壁纸才能真正透出来。
      // 用稳定锚点 data-document-preview / data-code-block-banner / data-textpreview-more，不碰哈希类。
      css += `html:root [data-document-preview] *:has(> [data-code-block-banner]){background-color:${glassBg}!important;}`;
      css += `html:root [data-document-preview] [data-textpreview-more]{background-color:${glassBg}!important;}`;
      // 思考块展开后的 sticky 表头：用户明确要求「去掉白色气泡、恢复默认样式」。
      // 这里是唯一一处给它去装饰（透明底 + 无描边/圆角/阴影/模糊），彻底不再有气泡或衬底。
      // 用 !important + html:root 覆盖宿主原生的 background:var(--dsw-alias-bg-base)
      // （壁纸主题下该 token 被改成≈84% 白，不显式透明就会留一条白带）。
      css += 'html:root [data-expanded] [data-disclosure-header]{background:transparent!important;border:none!important;border-radius:0!important;box-shadow:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;}';
      // 分析过程（思考/推理块 + 工具调用行）在壁纸玻璃主题下是 13px 次级灰、且无底衬，直接压在壁纸视频上几乎看不清。
      // 用户要求：不要把每个小块各自打一块模糊补丁（一块一块），而要「折叠/展开整段分析轨迹」铺一整块连续磨砂底衬。
      // 做法：JS 按「连续的非消息节点（thinking + 工具调用/状态行）」分组，按 union rect 在列容器里绝对定位一块面板；
      // 文字对比度复用侧栏守卫的 label token（见 renderAnalysisPanels）。
      if (ANALYSIS_READABILITY_ENABLED) {
        css += `html:root .${NS}-apanel-col{isolation:isolate;}`;
        css += `html:root .${NS}-apanel{position:absolute;z-index:-1;pointer-events:none;border-radius:16px;background:color-mix(in srgb,${baseOpaque} 26%,transparent)!important;-webkit-backdrop-filter:blur(13px) saturate(1.06);backdrop-filter:blur(13px) saturate(1.06);}`;
      }
      // 分析轨迹里的文字提亮：思考/推理块 + 工具调用行原本是 13px 次级灰（≈#61666b），压在磨砂上仍发灰。
      // 用 --cx-an-strong（极性由侧栏守卫按壁纸明暗写死在 <html> 上：浅壁纸→深字、暗壁纸→浅字）强制覆盖，
      // 纯 CSS + !important，避免逐节点写 inline style 被 React 重渲染抹掉。
      if (ANALYSIS_READABILITY_ENABLED) {
        css += 'html:root [data-variant="think"],html:root [data-variant="think"] *,'
          + 'html:root [data-variant="reasoning"],html:root [data-variant="reasoning"] *,'
          + 'html:root [class*="callRow"],html:root [class*="callRow"] *{'
          + 'color:var(--cx-an-strong,#20242b)!important;}';
      }
      // 「所有实底表面统一玻璃化」总开关（默认开）：工具卡/代码块/文件卡等宿主原本铺实色近白
      // rgb(249,250,251)，在壁纸玻璃主题里就是一块块突兀白砖、完全不透壁纸。这里统一改成与聊天气泡
      // 完全同款的玻璃（同 alpha / blur / 白 .6 描边 / 顶部高光 / 圆角 14），卡内表头/横幅/代码体透明，
      // 只留一层玻璃，壁纸透出来且文字可读。选择器全部走稳定属性或语义类后缀，不硬编码 css-modules hash。
      // 气泡玻璃参数：轨迹视图与「8 类实底表面」共用（跟随用户气泡设置的 alpha / blur）
      const sgARaw = Number(readPref(PREF_KEYS.avatarBubbleAlpha, 52));
      const sgAlpha = Math.max(0, Math.min(100, isFinite(sgARaw) ? sgARaw : 52)) / 100;
      const sgBRaw = Number(readPref(PREF_KEYS.avatarBubbleBlur, 18));
      const sgBlur = Math.max(0, Math.min(60, isFinite(sgBRaw) ? sgBRaw : 18));
      const sgBg = 'rgba(255,255,255,' + sgAlpha + ')';
      const sgFx = '-webkit-backdrop-filter:blur(' + sgBlur + 'px) saturate(160%);backdrop-filter:blur(' + sgBlur + 'px) saturate(160%);';
      const sgShadow = 'box-shadow:0 6px 20px rgba(31,35,48,.10),inset 0 1px 0 rgba(255,255,255,.55);';
      // ── 轨迹（Trajectory）视图：与「上下文」同款气泡玻璃 ──
      // 注意：它**不**跟「玻璃表面」总开关走。那个开关管的是工具卡/代码块等 8 类实底表面；
      // 轨迹是视图级表面，和上下文面板一样，只要主题引擎在就始终玻璃，否则用户关掉卡片玻璃后
      // 轨迹会退化成一大块实白板（2026-11-18 用户实测反馈）。
      // 宿主轨迹视图整块铺 var(--dsw-alias-bg-layer-*)≈90% 实白（外框/工具栏/绘图/表格/搜索各一层），
      // 在壁纸主题下就是一大块白板、与上下文页的磨砂玻璃割裂。这里把外框做成同款玻璃
      // （同 alpha / blur / 白 .6 描边 / 圆角 14 / 顶部高光 + 柔和投影），内部自带底色的表面一律透明，
      // 只留最外一层玻璃；模糊放在 ::before 上，避免元素本身成为内部 position:fixed 后代的包含块。
      // 用稳定锚点 [data-slot="conversation.view"] + 语义类后缀，不硬编码 css-modules hash。
      // 0.3.0-rc.1 起 conversation.view 是 list 槽，槽与 overlay 之间多了一层
      // <div data-plugin data-slot-item style="display:contents"> 包装，`>` 直接子选择器必失配
      // （轨迹页玻璃整块失效、退回白板）。改用后代选择器：overlay 属性全局唯一，不会误命中，
      // 且老版本没有包装层时同样成立。
      const TRAJ_SEL = '[data-slot="conversation.view"] [data-conversation-composer-overlay]';
      const TRAJ_ROOT = 'html:root ' + TRAJ_SEL;
      const TRAJ_INNER = ['[class*="_plot"]', '[class*="_split"]', '[class*="_table"]',
        '[class*="_historyLoadButton"]', '[class*="_search"]', '[class$="_root"]']
        .map((s) => TRAJ_ROOT + ' ' + s).join(',');
      css += TRAJ_ROOT + '{position:relative;isolation:isolate;background:transparent!important;'
        + 'border:1px solid rgba(255,255,255,.6)!important;border-radius:14px!important;' + sgShadow + '}'
        + TRAJ_ROOT + '::before{content:"";position:absolute;inset:0;z-index:-1;border-radius:14px;'
        + 'background:' + sgBg + ';' + sgFx + 'pointer-events:none;}'
        + TRAJ_INNER + '{background-color:transparent!important;}';
      // 深色主题：深色玻璃。选择器必须用不含 html:root 前缀的 TRAJ_SEL，
      // 否则会拼出 `html:root body[...] html:root [...]` 这种非法选择器导致整条规则失效。
      css += 'html:root body[data-ds-dark-theme] ' + TRAJ_SEL + '{'
        + 'border-color:rgba(255,255,255,.14)!important;'
        + 'box-shadow:0 6px 20px rgba(0,0,0,.4),inset 0 1px 0 rgba(255,255,255,.08)!important;}'
        + 'html:root body[data-ds-dark-theme] ' + TRAJ_SEL + '::before{'
        + 'background:rgba(40,42,52,' + sgAlpha + ')!important;}';
      // 「所有实底表面统一玻璃化」总开关（默认开）：工具卡/代码块/文件卡等宿主原本铺实色近白
      // rgb(249,250,251)，在壁纸玻璃主题里就是一块块突兀白砖、完全不透壁纸。这里统一改成与聊天气泡
      // 完全同款的玻璃（同 alpha / blur / 白 .6 描边 / 顶部高光 / 圆角 14），卡内表头/横幅/代码体透明，
      // 只留一层玻璃，壁纸透出来且文字可读。选择器全部走稳定属性或语义类后缀，不硬编码 css-modules hash。
      if (readBoolPref(PREF_KEYS.glassSurfaces, true)) {
        const SG_SURF = [
          '[data-changed-files]',
          '[data-slot="tool.call.toolview"] [class*="diffBody"]',
          '[class*="readBody"]',
          '[class*="ioCard"]',
          '[data-inspect]',
          '[data-code-wrap]',
          '[data-context-injection-body]',
          'img[class*="image" i]:not([class*="imageAlt" i])'
        ];
        // ⚠️ 玻璃效果必须跟随全局设置（用户 2026-11-22 明确）：这组表面只能用全局气泡玻璃 sgBg/sgAlpha，
        //    禁止在这里单独改不透明度。只允许改**文字效果**：卡内次级灰 label-tertiary(rgb(129,133,140))
        //    在 30% 玻璃+花壁纸上偏淡，就地抬到更深的 label-secondary（仍属文字色，不动玻璃）。
        css += SG_SURF.map((s) => 'html:root ' + s).join(',')
          + '{background:' + sgBg + '!important;border:1px solid rgba(255,255,255,.6)!important;border-radius:14px!important;'
          + sgShadow + sgFx + '}';
        // 卡内 label-tertiary（文件路径 / diff 行号 / 「显示全部」等次级灰 rgb(129,133,140)）在 30% 玻璃+花壁纸上偏淡，
        // 就地抬到最深 label-primary（纯文字色，不动玻璃），保证看得清。
        css += SG_SURF.map((s) => 'html:root ' + s).join(',')
          + '{--dsw-alias-label-tertiary:var(--dsw-alias-label-primary);}';
        // 卡内实白表头 / 语言横幅 / 代码体一律透明，保证整张卡是同一块玻璃
        css += SG_SURF.map((s) => 'html:root ' + s + ' [class*="header"]').join(',') + ','
          + SG_SURF.map((s) => 'html:root ' + s + ' [class*="banner"]').join(',') + ','
          + SG_SURF.map((s) => 'html:root ' + s + ' pre[class*="plain" i]').join(',')
          + '{background:transparent!important;}';
        // 深色主题：深色半透明玻璃 + 弱高光，同样透出壁纸
        css += SG_SURF.map((s) => 'html:root body[data-ds-dark-theme] ' + s).join(',')
          + '{background:rgba(40,42,52,' + sgAlpha + ')!important;border-color:rgba(255,255,255,.12)!important;'
          + 'box-shadow:0 6px 20px rgba(0,0,0,.4),inset 0 1px 0 rgba(255,255,255,.08)!important;}';
      }
        // （思考展开表头原来的「气泡同款玻璃」已删除：统一由上方 applyThemeBackgroundNow 里那条
        //   透明化规则接管，用户要的就是去掉白色气泡，不再铺任何衬底。）
      // 页面级顶栏用 ::before 画实心底（插件页/统计页等），清成透明
      css += 'html:root [class*="pageBar"]::before{background-color:transparent!important;}';
      // 输入框内部滚动区/工具行自带不透明底色（纸质质感下尤其明显），
      // 会与 0.3 透明的卡片外壳割裂 → 一并透明，让整张卡片是同一块玻璃。
      css += 'html:root [data-slot="conversation.composer"] [class*="_scroll"],html:root [data-slot="conversation.composer"] [class*="_row"],html:root [data-slot="conversation.composer"] [contenteditable="true"]{background-color:transparent!important;}';
      // 侧栏与主区都透出同一张壁纸时容易「融为一体」，补一条分割线。
      // 关键修复（用户 2026-11-22「这条线在当前主题下看不清」）：旧规则把线画在 **0 尺寸**的
      // [data-slot="sidebar"] 占位层上、且用固定 rgba(0,0,0,.14)/rgba(255,255,255,.14)——既没落到真正
      // 可见的 [class*="sidebarCol"]（宿主 pI_x6G_sidebarCol 的 1px border-right 才是用户看到的那条线），
      // 颜色也不随壁纸明暗翻转，压在暗/花壁纸上就发灰看不见。改为画在 sidebarCol 上，线色走对比度守卫
      // 算出的 --cx-side-line（深卡=浅墨、浅卡=深墨，由 applySidebarColEdge 按壁纸局部极性写入，与文字同一套守卫）；
      // 守卫未运行时回落到「随主题成对翻转的 label 强墨」，保证无壁纸/实底各种主题下都清晰可见。
      // 【修复 2026-12-11】收起态（[data-sidebar-collapsed] 挂在宿主 frame 上）侧栏整条滑出只剩展开按钮，
      // 此时不该再给 sidebarCol 画这条边（否则收起后窗口最左边缘仍残留一条亮线）。用 :not(:has()) 门控，
      // 展开/正常态照旧绘制，收起态整条规则不生效。
      if (readBoolPref(PREF_KEYS.sidebarEdgeGuard, true)) {
        css += 'html:root:not(:has([data-sidebar-collapsed])) [class*="sidebarCol"]{border-right:1px solid var(--cx-side-line,color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 26%,transparent))!important;}';
      }
      // 输入框底部那张「渐隐到实色」的坐垫：默认改成渐隐到半透明，壁纸不被截断。
      css += 'html:root [class*="composerSeat"]{background-image:none!important;}';
      // 「遮挡输入框下方」开启时，在输入框下方空隙铺一层与输入卡同材质的玻璃（fx=none 时也由本层负责）
      css += themeMaskCss(readThemeFx());
      // 输入框光标跟随正文色（玻璃卡片上更醒目），背景层也带一份，保证 fx=none 时也生效
      css += THEME_CARET_CSS;
      // 侧栏底部淡出遮罩官方渐变到实色 #f9fafb → 头像上方一条白带；随壁纸改半透明淡出
      css += 'html:root [data-slot="sidebar"] [class$="_fade"]{background-image:none!important;}';
      // 发行版套餐底色：浅/深两份规则，body[data-ds-dark-theme] 切换零 JS（dark 规则特异性更高）
      if (distroHit) {
        css += `html:root #${THEME_BG_LAYER_ID}{background:${distroHit.bg.light}!important;}`
          + `html:root body[data-ds-dark-theme] #${THEME_BG_LAYER_ID}{background:${distroHit.bg.dark}!important;}`;
      }
      // fx=clear（通透材质）时玻璃化由本层管（可见度调和 + 轻模糊）；fx 开启时 fx 层的玻璃已覆盖
      if (readThemeFx() === 'clear') {
        const mix = 30; // 面板玻璃不透明度固定，与「可见度」解耦（可见度只调壁纸浓淡）
        css += `${THEME_FX_SURFACES}{background-color:color-mix(in srgb,var(--dsw-alias-bg-base,#16161a) ${mix}%,transparent)!important;}`;
        // 容器（侧栏/输入卡）模糊改由 ::before 承担，避免破坏内部 fixed 弹层定位；弹窗类叶子层直接加
        css += themeContainerGlassCss('blur(10px)', 'blur(10px)');
        css += `${THEME_FX_POPUP}{backdrop-filter:blur(10px)!important;-webkit-backdrop-filter:blur(10px)!important;}`;
        // 插件自有表面（胶囊/自绘浮层）同样铺玻璃，避免只在宿主表面有玻璃、插件面还是实底
        css += `${THEME_PLUGIN_GLASS_SELS}{background-color:color-mix(in srgb,var(--dsw-alias-bg-base,#16161a) ${mix}%,transparent)!important;backdrop-filter:blur(10px)!important;-webkit-backdrop-filter:blur(10px)!important;}`;
        // fx=clear 时也不再给思考表头补背景模糊：用户要求彻底去掉气泡/衬底（见上方统一透明化那条）
      }
      // ── 三方插件通用自动适配 ──────────────────────────────────────────────
      // 绝大多数三方插件（webseek / annotate / config-manager / composer-tray / railist /
      // rail-zero …）的界面底色都派生自宿主这几个「表面 token」（bg-layer-1/2、bg-overlay），
      // 它们自己并不硬编码颜色。把宿主表面 token 统一改成「主题底色 + 高透明度」的玻璃色，
      // 任何基于这些 token 画背景的插件就会自动跟着壁纸透出来，无需逐个插件单独适配；
      // 只改表面色 token、不碰文字/图标/边框 token，保证文字对比度不受影响。
      // 透明度分深浅：浅色 底84%/卡片90%/浮层94%（保可读）；深色 底50%/卡片58%/浮层78%（更透玻璃）。
      // 关键增强：把 bg-base 本身也换成半透明玻璃——很多插件（如 dsh-annotate 的 .dsa-col）
      // 直接拿 bg-base 当面板底色，只改 layer-1/2/overlay 救不到它们；改 bg-base 才能一次性
      // 把所有「用宿主底色画整块面板」的插件带成玻璃。底色一律用当前主题的不透明原值 baseOpaque
      // 派生（不用 var(bg-base)，否则会自引用、且深浅切换会串色）。
      // 深色主题：玻璃更透（用户反馈 84% 在深色壁纸上像多盖一层黑，而侧栏仅 ~25%）；
      // 浅色主题维持高不透明，保证深色字在亮壁纸上的对比度。浅色选择器加 :not([data-ds-dark-theme])
      // 避免深浅切换瞬间用错底色闪白；切换由 bgVeilObserver 重跑本函数按当前主题重算。
      const _fxNow = readThemeFx();
      const _dkNow = document.body.hasAttribute('data-ds-dark-theme');
      if (_fxNow === 'solid') {
        // 「默认实底」：把表面 token 全部锁回宿主不透明原值 baseOpaque，撤掉所有玻璃模糊/半透明。
        // 注意：真实侧栏/主区表面是走 token（--dsw-alias-bg-base / --dsw-specific-sidebar-fill 等）
        // 派生的，宿主 [data-slot="sidebar"] 只是 0 尺寸占位 → 必须改 token 才能真正变实底。
        const _tokSelS = _dkNow ? 'html:root body[data-ds-dark-theme]' : 'html:root body:not([data-ds-dark-theme])';
        css += _tokSelS + '{'
          + `--dsw-alias-bg-base:${baseOpaque}!important;`
          + `--dsw-alias-bg-layer-1:${baseOpaque}!important;`
          + `--dsw-alias-bg-layer-2:${baseOpaque}!important;`
          + `--dsw-alias-bg-overlay:${baseOpaque}!important;`
          + `--dsw-specific-sidebar-fill:${baseOpaque}!important;}`;
        css += `${THEME_FX_SURFACES}{background-color:${baseOpaque}!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;}`
          + `${THEME_PLUGIN_GLASS_SELS}{background-color:${baseOpaque}!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;}`
          + `${THEME_FX_POPUP}{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;}`;
        // 宿主真实侧栏是 CSS Modules 哈希类（如 hHd-Xa_root），自身底色带 ~24% alpha、不跟 token 走，
        // 只锁 token 仍会透出壁纸 → 按本文件既有惯例用语义段 [class*="sidebarCol"] 直接铺不透明底。
        css += `html:root [class*="sidebarCol"]{background-color:${baseOpaque}!important;}`
          + `html:root .${NS}-tabbar,html:root .${NS}-tabbar-host{background-color:${baseOpaque}!important;}`;
      } else {
      const _dk = _dkNow;
      const _baseA = _dk ? 50 : 84;
      const _layerA = _dk ? 58 : 90;
      const _overlayA = _dk ? 78 : 94;
      const _tokSel = _dk ? 'html:root body[data-ds-dark-theme]' : 'html:root body:not([data-ds-dark-theme])';
      css += _tokSel + '{'
        + `--dsw-alias-bg-base:color-mix(in srgb,${baseOpaque} ${_baseA}%,transparent)!important;`
        + `--dsw-alias-bg-layer-1:color-mix(in srgb,${baseOpaque} ${_layerA}%,transparent)!important;`
        + `--dsw-alias-bg-layer-2:color-mix(in srgb,${baseOpaque} ${_layerA}%,transparent)!important;`
        + `--dsw-alias-bg-overlay:color-mix(in srgb,${baseOpaque} ${_overlayA}%,transparent)!important;`
        + '--dsw-specific-sidebar-fill:transparent!important;}';
        // 宿主侧栏滚动区底部有一条 24px 的渐隐（linear-gradient → sidebar-fill）。玻璃模式下
        // sidebar-fill 被我们改成 transparent，它却在某些宿主版本里仍取到不透明底色，结果在
        // 头像正上方留一条浅灰色横条。玻璃模式不需要它，直接去掉；实底模式保留（与实底同色）。
        css += 'html:root [class*="scrollFade"]{background:none!important;}';
      }
      // ── 三方浮层可读性守卫 ────────────────────────────────────────────────
      // 能力面板的输入区弹层（.skp-composer-pop）自挂 role="dialog"：一方面会被 THEME_FX_SURFACES 的
      // 30% 玻璃底覆盖（30% × bg-base 50% ≈ 15% 不透明），另一方面它的正文色是 label-dimmed
      // （深色主题 #43454a 暗灰）——半透明深底 + 暗灰小字压在亮壁纸上几乎不可读。
      // 这里给它铺一版与原生菜单同源的实色玻璃底、并把正文提升到 label-secondary，兼顾壁纸观感与小字清晰。
      css += 'html:root [role="dialog"].skp-composer-pop{'
        + 'background:var(--dsw-specific-menu,rgba(40,42,48,.72))!important;'
        + 'backdrop-filter:blur(18px) saturate(1.3)!important;'
        + '-webkit-backdrop-filter:blur(18px) saturate(1.3)!important;'
        + 'border-color:var(--dsw-alias-border-l1,rgba(127,127,127,.16))!important;'
        + 'box-shadow:var(--dsw-elevation-prominent,0 10px 32px rgba(0,0,0,.28))!important;}'
        + 'html:root [role="dialog"].skp-composer-pop .skp-composer-empty,'
        + 'html:root [role="dialog"].skp-composer-pop .skp-composer-empty code,'
        + 'html:root [role="dialog"].skp-composer-pop .skp-composer-search::placeholder{'
        + 'color:var(--dsw-alias-label-secondary,#cfd3d6)!important;}';
      // ── 能力面板（能力中心 → 能力面板）大弹框 ─────────────────────────────
      // 它的根 section.skp-panel 底色派生自 --skp-surface = --dsw-alias-bg-layer-1，而这个 token
      // 在该插件 portal 的主题上下文里解析成近透明（浅色主题实测 #fff 6%）→ 整个页面的壁纸/hero
      // 文字从面板底下透出来，正文糊成一片。给它铺与原生菜单/输入弹层同源的玻璃底（--dsw-specific-menu，
      // 自带主题自适配），并加背景模糊，兼顾壁纸观感与正文可读。内层 .skp-modal 同理（同 --skp-surface）。
      // ⑤⑥ 修复：backdrop-filter 若加在 .skp-popover/.skp-panel/.skp-modal 元素本身，会让它成为内部
      // position:fixed 后代的包含块——MCP「添加服务器」弹框的 fixed 遮罩被收进面板、stdio 传输下拉
      // .skp-dd-pop 被 .skp-modal{overflow:auto} 裁掉 → 下拉点了没反应。按主题容器一贯写法，把玻璃模糊
      // 挪到 ::before 伪元素（元素本身只留 position/isolation），既保留玻璃观感又不制造包含块。
      css += 'html:root .skp-popover,html:root section.skp-panel,html:root .skp-modal{'
        + 'background:transparent!important;'
        + 'backdrop-filter:none!important;-webkit-backdrop-filter:none!important;}'
        + 'html:root .skp-popover{isolation:isolate;}'
        + 'html:root section.skp-panel{position:relative;isolation:isolate;}'
        + 'html:root .skp-modal{position:relative;isolation:isolate;}'
        + 'html:root .skp-popover::before,html:root section.skp-panel::before,html:root .skp-modal::before{'
        + 'content:"";position:absolute;inset:0;z-index:-1;border-radius:inherit;'
        + 'background:var(--dsw-specific-menu,rgba(40,42,48,.72));'
        + 'backdrop-filter:blur(20px) saturate(1.3);-webkit-backdrop-filter:blur(20px) saturate(1.3);'
        + 'pointer-events:none;}'
        // ① 滚动条：插件给 .skp-list/.skp-detail/.skp-modal/.skp-dd-pop 写死了 scrollbar-width:thin +
        // scrollbar-color，禁用了宿主统一的 ::-webkit-scrollbar 美化 → 变成常驻灰细条、不跟主题。
        // 只命中插件自身类，把这两项交还 auto，让宿主 pretty 滚动条接管（默认隐藏、滚动浮现）。
        + 'html:root .skp-list,html:root .skp-detail,html:root .skp-modal,html:root .skp-dd-pop,html:root .skp-composer-body,html:root .skp-import-list{'
        + 'scrollbar-width:auto!important;scrollbar-color:auto!important;}'
        // ③ 间距压缩：只命中插件自身类，压扁列表行内边距/行距，省高度。
        + 'html:root .skp-panel .skp-row{gap:2px!important;padding:6px 12px!important;}'
        + 'html:root .skp-panel .skp-list{padding:6px!important;}'
        + 'html:root .skp-panel .skp-list li+li{margin-top:0!important;}';
      // ── 消息底部操作条对比度守卫：壁纸模式下 muted 灰(#81858c)叠在彩色壁纸上对比太低看不清 → 向 label-primary 提深/提亮 ──
      // 注意：span 必须排除 [role="tooltip"] 及其后代。宿主气泡结构为
      //   span[role="tooltip"](bg=--dsw-alias-tooltip-bg, color=--dsw-alias-tooltip-label) > span.label
      // 且整棵气泡就挂在 [class*="_actions"] 里；若笼统命中 span 会把气泡底/字一起染成 label-primary，
      // 变成深字压深底看不清。排除后气泡完全沿用宿主自己的 tooltip 两个 token，天然跟随任意明暗/自定义主题。
      css += 'html:root [data-slot="conversation.chat.node"] [class*="_actions"],'
        + 'html:root [data-slot="conversation.chat.node"] [class*="_actions"] button,'
        + 'html:root [data-slot="conversation.chat.node"] [class*="_actions"] [role="button"],'
        + 'html:root [data-slot="conversation.chat.node"] [class*="_actions"] span:not([role="tooltip"]):not([role="tooltip"] *){'
        + 'color:color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 72%,transparent)!important;}'
        + 'html:root body[data-ds-dark-theme] [data-slot="conversation.chat.node"] [class*="_actions"],'
        + 'html:root body[data-ds-dark-theme] [data-slot="conversation.chat.node"] [class*="_actions"] button,'
        + 'html:root body[data-ds-dark-theme] [data-slot="conversation.chat.node"] [class*="_actions"] [role="button"],'
        + 'html:root body[data-ds-dark-theme] [data-slot="conversation.chat.node"] [class*="_actions"] span:not([role="tooltip"]):not([role="tooltip"] *){'
        + 'color:color-mix(in srgb,var(--dsw-alias-label-primary,#f9fafb) 82%,transparent)!important;}';
      // ── 侧栏本地对比度守卫（方案 D）：深/浅卡片切换 + 动态保底不透明度 + 兜底文字描边 ──
      // 选择器带 [data-cx-side] 一级属性，特异性高于上面的「>div 透明化」，确保底色能压回去。
      // 注意：这里不再给侧栏本体加 backdrop-filter（否则会让侧栏成为内部 fixed 弹层的包含块）——
      // 侧栏玻璃模糊统一由 themeContainerGlassCss 的 ::before 承担。
      css += 'html:root [data-slot="sidebar"][data-cx-side]>div:first-child{'
        + 'background-color:color-mix(in srgb,var(--cx-side-base,#0b0b0d) calc(var(--cx-side-alpha,0.2) * 100%),transparent)!important;}';
      css += 'html:root [data-slot="sidebar"][data-cx-side="dark"]>div:first-child{color-scheme:dark;'
        + 'text-shadow:0 1px 2px rgba(0,0,0,.5),0 0 1px rgba(0,0,0,.45);}';
      css += 'html:root [data-slot="sidebar"][data-cx-side="light"]>div:first-child{'
        + 'text-shadow:none;}';
      // 「工作区」类分区小标题：深卡用高亮浅字、浅卡用纯黑、都去发光，解决小字发灰看不清
      css += 'html:root [data-slot="sidebar"][data-cx-side="light"] [class*="_sectionLabel"]{'
        + 'color:#0a0a0b!important;text-shadow:none!important;opacity:1!important;}';
      css += 'html:root [data-slot="sidebar"][data-cx-side="dark"] [class*="_sectionLabel"]{'
        + 'color:rgba(245,243,239,.92)!important;text-shadow:none!important;opacity:1!important;}';
      // 底部「展开其余 N 个会话」按钮：小字+浅灰太虚，浅卡压深、深卡提亮并加一点字重
      css += 'html:root [data-slot="sidebar"][data-cx-side="light"] [class*="sessionOverflowButton"]{'
        + 'color:#2f343a!important;font-weight:500!important;text-shadow:none!important;}';
      css += 'html:root [data-slot="sidebar"][data-cx-side="dark"] [class*="sessionOverflowButton"]{'
        + 'color:rgba(245,243,239,.9)!important;font-weight:500!important;text-shadow:none!important;}';
      // 深色侧栏里新会话/入口按钮原本铺 30% 白玻璃 → 压在深底上会成灰块、浅字发糊，改淡白
      css += 'html:root [data-slot="sidebar"][data-cx-side="dark"] button[class*="newSession"],'
        + 'html:root [data-slot="sidebar"][data-cx-side="dark"] button[class*="entry"]{'
        + 'background-color:color-mix(in srgb,#fff 12%,transparent)!important;}';
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = THEME_BG_STYLE_ID;
        document.head.append(styleEl);
      }
      if (styleEl.textContent !== css) styleEl.textContent = css;
      ensureSidebarContrastResize();
      try { applySidebarContrast(); } catch (e) { /* ignore */ }
      try { applyRightbarContrast(); } catch (e) { /* ignore */ }
      try { applyPluginPanelContrast(); } catch (e) { /* ignore */ }
      try { ensureRightbarContrastObserver(); } catch (e) { /* ignore */ }
      try { ensureComposerDockTracking(); } catch (e) { /* ignore */ }
      try { ensureAnalysisPanelObserver(); } catch (e) { /* ignore */ }
      try { scheduleAnalysisPanels(); } catch (e) { /* ignore */ }
    }
    function removeThemeBackground() {
      document.getElementById(THEME_BG_LAYER_ID)?.remove();
      document.getElementById(THEME_BG_STYLE_ID)?.remove();
      document.getElementById(THEME_BG_VEIL_ID)?.remove();
      if (bgVeilObserver) { try { bgVeilObserver.disconnect(); } catch (e) { /* 忽略 */ } bgVeilObserver = null; }
      try { removeLiveDom(); } catch (e) { /* ignore */ }
      bgVeilContext = null;
      try { clearSidebarContrast(); } catch (e) { /* ignore */ }
      try { clearRightbarContrast(); } catch (e) { /* ignore */ }
      try { clearPluginPanelContrast(); } catch (e) { /* ignore */ }
      try { document.querySelectorAll(`.${ANALYSIS_PANEL_CLASS}`).forEach((n) => n.remove()); } catch (e) { /* ignore */ }
      try { scheduleAnalysisPanels(); } catch (e) { /* ignore */ }
    }
    function applyThemeColorNow(changedKey) {
      const service = themeState.service;
      if (!service || typeof service.overrideTokens !== 'function') return;
      // 无 key（初始应用/外部调用）或主题相关 key 才重应用；无关 pref 写入跳过
      if (changedKey && changedKey !== PREF_KEYS.themeEnabled && changedKey !== PREF_KEYS.themeColor
        && changedKey !== PREF_KEYS.themeColorEnabled) return;
      if (!readBoolPref(PREF_KEYS.themeColorEnabled, true)) {
        if (themeState.disposer) {
          try { themeState.disposer(); } catch { /* no-op */ }
          themeState.disposer = null;
        }
        applyThemeOverrideStyle(null);
        return;
      }
      if (themeState.disposer) {
        try { themeState.disposer(); } catch { /* 官方层已不在时 no-op */ }
        themeState.disposer = null;
      }
      const tokens = themeTokensFor(readPref(PREF_KEYS.themeColor, 'violet'));
      if (!tokens) { applyThemeOverrideStyle(null); return; }
      try {
        themeState.disposer = service.overrideTokens(THEME_SOURCE, tokens);
      } catch (e) {
        console.warn(LOG, 'theme override failed:', e?.message ?? e);
      }
      // alias 的 !important 覆盖层与 overrideTokens 并行：开→写，关→remove
      applyThemeOverrideStyle(themeOverrideCss(tokens));
    }
    const THEME_BUBBLE_STYLE_ID = `${NS}-theme-bubble`;
    function themeBubbleCss() {
      return '[data-message-bubble]{background:var(--dsw-alias-button-primary-fill)!important;'
        + 'color:var(--dsw-alias-label-primary-foreground)!important;}'
        // 气泡里若有「引用回复」块（markdown blockquote，颜色默认取 business-primary=主题色，
        // 与气泡底色同色会看不见），统一改成气泡前景色 + 下划线，做成超链接那种可辨识的样子。
        // 稳定钩子：QuotePreview 根恒带 data-quote-preview，引用原文 span 恒带 data-quote-preview-text，
        // 不依赖会随构建变形的 _quote_ / _source_ 类名（0.3.0-rc.1 起类名格式已变），旧类名保留兜底。
        + '[data-message-bubble] [data-quote-preview],[data-message-bubble] [class*="_quote_"]{color:var(--dsw-alias-label-primary-foreground)!important;}'
        + '[data-message-bubble] [data-quote-preview] [data-quote-preview-text],[data-message-bubble] [class*="_quote_"] [class*="_source_"]{text-decoration:underline;text-underline-offset:2px;text-decoration-thickness:1px;}'
        // 「引用文件 chip」：发送后的消息里是宿主 <button data-ref-chip="file" class="_refChip_.. _fileMention_..">，
        // 文字色取 business-primary=主题色，落在同色气泡底上完全隐形。改成气泡前景色 + 下划线。
        // 用稳定钩子 data-ref-chip（不依赖会变的前端构建 hash 类名）同时兜底 _refChip_/_fileMention_。
        + '[data-message-bubble] [data-ref-chip],[data-message-bubble] [class*="refChip" i],[data-message-bubble] [class*="fileMention" i]{color:var(--dsw-alias-label-primary-foreground)!important;}'
        + '[data-message-bubble] [data-ref-chip],[data-message-bubble] [class*="refChip" i]{text-decoration:underline;text-underline-offset:2px;text-decoration-thickness:1px;}';
    }
    function applyThemeBubbleStyle(css) {
      let el = document.getElementById(THEME_BUBBLE_STYLE_ID);
      if (!css) { if (el) el.remove(); return; }
      if (!el) {
        el = document.createElement('style');
        el.id = THEME_BUBBLE_STYLE_ID;
        document.head.append(el);
      }
      if (el.textContent !== css) el.textContent = css;
    }
    function applyThemeBubbleNow(changedKey) {
      if (changedKey && changedKey !== PREF_KEYS.themeEnabled && changedKey !== PREF_KEYS.themeBubbleBg) return;
      applyThemeBubbleStyle(readBoolPref(PREF_KEYS.themeBubbleBg, true) ? themeBubbleCss() : null);
    }
    const WECHAT_AVATAR_STYLE_ID = `${NS}-wechat-avatar`;
    const WECHAT_MD_CLS = `${NS}-md-bubble`;
    const WECHAT_USER_CLS = `${NS}-user-bubble`;
    const WECHAT_USER_STACK_CLS = `${NS}-user-stack`;
    // 官方鲸鱼 logo（去 class、填深色）→ base64 data URI，作默认对方头像
    const WHALE_SVG_DATAURI = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIzNCIgaGVpZ2h0PSIyNS4wMTU1NDQwNDE0NTA3NzciIHZpZXdCb3g9IjAgMCAyMy4xNiAxNy4wNCIgZmlsbD0ibm9uZSIgYXJpYS1oaWRkZW49InRydWUiPjxwYXRoIGQ9Ik0yMi45MTY4IDEuNDMwMThDMjIuNjcxMyAxLjMxMDE4IDIyLjU2NTggMS41MzkxOCAyMi40MjIzIDEuNjU1MTlDMjIuMzczMyAxLjY5MjY5IDIyLjMzMTggMS43NDE2OSAyMi4yOTAzIDEuNzg2NjlDMjEuOTMxNyAyLjE2OTcgMjEuNTEyNyAyLjQyMTIxIDIwLjk2NTcgMi4zOTEyMUMyMC4xNjU3IDIuMzQ2MjEgMTkuNDgyNyAyLjU5NzcxIDE4Ljg3ODcgMy4yMDk3M0MxOC43NTAyIDIuNDU1MjEgMTguMzIzNiAyLjAwNDcgMTcuNjc0NiAxLjcxNTY5QzE3LjMzNTEgMS41NjU2OCAxNi45OTE2IDEuNDE1MTggMTYuNzUzNiAxLjA4ODY3QzE2LjU4NzYgMC44NTYxNjMgMTYuNTQyMSAwLjU5NzE1NSAxNi40NTkxIDAuMzQxNjQ3QzE2LjQwNjEgMC4xODc2NDMgMTYuMzUzNiAwLjAzMDEzODIgMTYuMTc2MSAwLjAwMzYzNzM5QzE1Ljk4MzYgLTAuMDI2MzYzNSAxNS45MDgxIDAuMTM1MTQxIDE1LjgzMjYgMC4yNzAxNDVDMTUuNTMwNiAwLjgyMjE2MiAxNS40MTM2IDEuNDMwMTggMTUuNDI1MSAyLjA0NjJDMTUuNDUxNiAzLjQzMTc0IDE2LjAzNjYgNC41MzUyNyAxNy4xOTkxIDUuMzIwM0MxNy4zMzExIDUuNDEwMyAxNy4zNjUxIDUuNTAwMyAxNy4zMjM2IDUuNjMxODFDMTcuMjQ0MSA1LjkwMjMxIDE3LjE1MDEgNi4xNjQ4MiAxNy4wNjcxIDYuNDM1MzNDMTcuMDE0MSA2LjYwNzg0IDE2LjkzNTEgNi42NDU4NCAxNi43NTAxIDYuNTcwMzNDMTYuMTEyMSA2LjMwMzgzIDE1LjU2MTEgNS45MDkzMSAxNS4wNzQgNS40MzI4QzE0LjI0NzUgNC42MzMyOCAxMy41IDMuNzUwNzUgMTIuNTY4IDMuMDU5NzNDMTIuMzQ5IDIuODk4MjIgMTIuMTMgMi43NDgyMiAxMS45MDM0IDIuNjA1MjJDMTAuOTUyNCAxLjY4MTY5IDEyLjAyOCAwLjkyMzE2NSAxMi4yNzcgMC44MzMxNjJDMTIuNTM3NSAwLjczOTE1OSAxMi4zNjc1IDAuNDE2MTUgMTEuNTI1OSAwLjQyMDE1QzEwLjY4NDQgMC40MjM2NSA5LjkxNDM5IDAuNzA1NjU4IDguOTMyODYgMS4wODExN0M4Ljc4OTM1IDEuMTM3NjcgOC42MzgzNSAxLjE3ODY3IDguNDgzODQgMS4yMTI2N0M3LjU5MzMyIDEuMDQzNjcgNi42NjgyOSAxLjAwNjE3IDUuNzAyMjYgMS4xMTUxN0MzLjg4MzIxIDEuMzE3NjggMi40MzAxNiAyLjE3NzcgMS4zNjIxMyAzLjY0NTc1QzAuMDc5MDkyOCA1LjQxMDMgLTAuMjIyOTE2IDcuNDE1MzYgMC4xNDY1OTUgOS41MDY0MkMwLjUzNTEwNiAxMS43MTA1IDEuNjYwMTQgMTMuNTM1IDMuMzg4NjkgMTQuOTYxNkM1LjE4MTI1IDE2LjQ0MDYgNy4yNDU4MSAxNy4xNjU3IDkuNjAxMzggMTcuMDI2NkMxMS4wMzE5IDE2Ljk0NDEgMTIuNjI0NSAxNi43NTI2IDE0LjQyMSAxNS4yMzIxQzE0Ljg3NCAxNS40NTc2IDE1LjM0OTYgMTUuNTQ3NiAxNi4xMzgxIDE1LjYxNTFDMTYuNzQ1NiAxNS42NzE2IDE3LjMzMDYgMTUuNTg1MSAxNy43ODM2IDE1LjQ5MTFDMTguNDkzMSAxNS4zNDExIDE4LjQ0NDEgMTQuNjg0MSAxOC4xODc2IDE0LjU2MzZDMTYuMTA4MSAxMy41OTUgMTYuNTY0NiAxMy45ODkxIDE2LjE0OTYgMTMuNjdDMTcuMjA2MSAxMi40MiAxOC44MjAyIDEwLjE5NzkgMTkuMzE4MiA3LjE3MjM1QzE5LjM2NzIgNi44MzgzNCAxOS40Mjk3IDYuMzY3ODMgMTkuNDIyMiA2LjA5NzMyQzE5LjQxODIgNS45MzIzMSAxOS40NTYyIDUuODY4MzEgMTkuNjQ0NyA1Ljg0OTMxQzIwLjE2NTcgNS43ODkzMSAyMC42NzEyIDUuNjQ2ODEgMjEuMTM1NyA1LjM5MTNDMjIuNDgzMyA0LjY1NTI4IDIzLjAyNjggMy40NDYyNCAyMy4xNTQ4IDEuOTk3MkMyMy4xNzM4IDEuNzc1NjkgMjMuMTUwOCAxLjU0NjY4IDIyLjkxNjggMS40MzAxOFpNMTEuMTc0OSAxNC40NzM2QzkuMTU5MzYgMTIuODg5IDguMTgxODQgMTIuMzY3NSA3Ljc3ODMyIDEyLjM5QzcuNDAwODEgMTIuNDEyNSA3LjQ2ODgxIDEyLjg0NDUgNy41NTE4MiAxMy4xMjZDNy42Mzg4MiAxMy40MDQgNy43NTE4MiAxMy41OTU1IDcuOTEwMzMgMTMuODM5NkM4LjAxOTgzIDE0LjAwMTEgOC4wOTUzMyAxNC4yNDExIDcuODAwODMgMTQuNDIxNkM3LjE1MTgxIDE0LjgyMzEgNi4wMjMyNyAxNC4yODY2IDUuOTcwMjcgMTQuMjYwMUM0LjY1NjczIDEzLjQ4NjUgMy41NTg3IDEyLjQ2NTUgMi43ODQ2NyAxMS4wNjlDMi4wMzcxNSA5LjcyNDkzIDEuNjAzMTQgOC4yODI4OSAxLjUzMTY0IDYuNzQzODRDMS41MTI2NCA2LjM3MjMzIDEuNjIyMTQgNi4yNDA4MiAxLjk5MjE1IDYuMTczMzJDMi40NzkxNiA2LjA4MzMyIDIuOTgxMTggNi4wNjQzMiAzLjQ2NzY5IDYuMTM1ODJDNS41MjQ3NiA2LjQzNjMzIDcuMjc1ODEgNy4zNTU4NiA4Ljc0Mzg1IDguODEyOUM5LjU4MTg4IDkuNjQyNDMgMTAuMjE1OSAxMC42MzQgMTAuODY4OSAxMS42MDI1QzExLjU2MzQgMTIuNjMxIDEyLjMxMDUgMTMuNjExIDEzLjI2MiAxNC40MTQ2QzEzLjU5OCAxNC42OTYxIDEzLjg2NiAxNC45MTAxIDE0LjEyMjUgMTUuMDY4MUMxMy4zNDkgMTUuMTU0NiAxMi4wNTggMTUuMTczMSAxMS4xNzQ5IDE0LjQ3NDZMMTEuMTc0OSAxNC40NzM2Wk0xMi4xNDEgOC4yNTk4OEMxMi4xNDEgOC4wOTQ4OCAxMi4yNzMgNy45NjMzOCAxMi40MzkgNy45NjMzOEMxMi40NzY1IDcuOTYzMzggMTIuNTEwNSA3Ljk3MDg4IDEyLjU0MSA3Ljk4MTg4QzEyLjU4MjUgNy45OTY4OCAxMi42MjA1IDguMDE5MzggMTIuNjUwNSA4LjA1MzM4QzEyLjcwMzUgOC4xMDU4OCAxMi43MzM1IDguMTgwODggMTIuNzMzNSA4LjI1OTg4QzEyLjczMzUgOC40MjQ4OSAxMi42MDE1IDguNTU2MzkgMTIuNDM1NSA4LjU1NjM5QzEyLjI2OTUgOC41NTYzOSAxMi4xNDEgOC40MjQ4OSAxMi4xNDEgOC4yNTk4OFpNMTUuMTQxNSA5Ljc5ODkzQzE0Ljk0OSA5Ljg3NzkzIDE0Ljc1NjUgOS45NDU0NCAxNC41NzE1IDkuOTUyOTRDMTQuMjg0NSA5Ljk2Nzk0IDEzLjk3MTUgOS44NTE0MyAxMy44MDE1IDkuNzA4OTNDMTMuNTM3NSA5LjQ4NzQyIDEzLjM0ODUgOS4zNjM0MiAxMy4yNjk1IDguOTc2OTFDMTMuMjM1NSA4LjgxMTkgMTMuMjU0NSA4LjU1NjM5IDEzLjI4NDUgOC40MDk4OUMxMy4zNTI1IDguMDk0MzggMTMuMjc3IDcuODkxODcgMTMuMDU0NSA3LjcwNzg3QzEyLjg3MzUgNy41NTc4NiAxMi42NDMgNy41MTYzNiAxMi4zOSA3LjUxNjM2QzEyLjI5NTUgNy41MTYzNiAxMi4yMDkgNy40NzQ4NiAxMi4xNDQ1IDcuNDQxMzZDMTIuMDM5IDcuMzg4ODYgMTEuOTUxOSA3LjI1NzM1IDEyLjAzNSA3LjA5NTg1QzEyLjA2MTUgNy4wNDMzNSAxMi4xOSA2LjkxNTg0IDEyLjIyIDYuODkzMzRDMTIuNTYzNSA2LjY5Nzg0IDEyLjk1OTUgNi43NjE4NCAxMy4zMjYgNi45MDgzNEMxMy42NjU1IDcuMDQ3MzUgMTMuOTIyNSA3LjMwMjM2IDE0LjI5MiA3LjY2Mjg3QzE0LjY2OTUgOC4wOTgzOCAxNC43Mzc1IDguMjE4MzggMTQuOTUyNSA4LjU0NTM5QzE1LjEyMjUgOC44MDA5IDE1LjI3NyA5LjA2MzQxIDE1LjM4MzEgOS4zNjM5MkMxNS40NDcxIDkuNTUxNDIgMTUuMzY0MSA5LjcwNDkzIDE1LjE0MTUgOS43OTg5M1oiIGZpbGw9IiMxMTEzMTgiPjwvcGF0aD48L3N2Zz4=';
    function accountAvatarSrc() {
      try {
        const img = document.querySelector('img[src*="/user-avatar/"]');
        return (img && img.src) || '';
      } catch { return ''; }
    }
    function wechatAvatarCss(meSrc, peerSrc) {
      const me = meSrc ? 'url("' + meSrc + '")' : 'none';
      const peer = 'url("' + (peerSrc || WHALE_SVG_DATAURI) + '")';
      // 玻璃气泡的透明度(0-100%)与模糊(px)可从设置调节；默认即目前效果（52% / 18px）。
      const aRaw = Number(readPref(PREF_KEYS.avatarBubbleAlpha, 52));
      const alpha = Math.max(0, Math.min(100, isFinite(aRaw) ? aRaw : 52)) / 100;
      const bRaw = Number(readPref(PREF_KEYS.avatarBubbleBlur, 18));
      const blur = Math.max(0, Math.min(60, isFinite(bRaw) ? bRaw : 18));
      const tailA = Math.min(1, alpha + 0.1);
      // 我方（右侧）气泡也做玻璃质感：主题色半透明 + 背景模糊。透明度沿用同一滑杆，
      // 但保底更实一点（+20，60~95%），确保白字在浅背景上仍清晰可读。
      const themeBubbleOn = readBoolPref(PREF_KEYS.themeBubbleBg, true);
      const uaPct = Math.max(60, Math.min(95, Math.round(alpha * 100) + 20));
      // 左右气泡的玻璃质感各自独立开关（默认都开）；关闭后回落到实色气泡。
      const glassLeft = readBoolPref(PREF_KEYS.avatarGlassLeft, true);
      const glassRight = readBoolPref(PREF_KEYS.avatarGlassRight, false);
      // 助手气泡按开关在「玻璃」与「实色（宿主默认气泡色）」之间切换。
      const mdBg = glassLeft ? ('rgba(255,255,255,' + alpha + ')') : 'var(--dsw-specific-bubble,#f0f0f5)';
      const mdFx = glassLeft ? ('-webkit-backdrop-filter:blur(' + blur + 'px) saturate(160%);backdrop-filter:blur(' + blur + 'px) saturate(160%);') : '';
      const mdBorder = glassLeft ? 'border:1px solid rgba(255,255,255,.6);' : 'border:1px solid transparent;';
      const mdShadow = glassLeft ? 'box-shadow:0 6px 20px rgba(31,35,48,.10),inset 0 1px 0 rgba(255,255,255,.55);' : '';
      const mdTail = glassLeft ? ('rgba(255,255,255,' + tailA + ')') : 'var(--dsw-specific-bubble,#f0f0f5)';
      // ⚠️ 玻璃效果必须跟随全局设置（用户 2026-11-22 明确）：提问卡/回显卡的背景就用全局气泡玻璃 mdBg，
      //    不在这里单独抬高不透明度；可读性只靠**文字色**处理（见下方规则）。
      // 头像放在「消息列内部」的 46px 侧槽里（我方右侧、助手左侧），
      // 不越出滚动容器，避免窄窗口被裁切；头像 30px，留 16px 间隙不压气泡。
      return ''
        // 统一给「消息列」左右各留 46px 侧槽：所有内容行（正文气泡、工具行、文件卡、系统提示、回显卡…）
        // 都收进同一条内侧轨道，头像画在侧槽里。这样任何一块都不会再「单独伸到最左/最右」。
        // 【修复 2026-12-11】原用宿主 CSS Modules 砍出来的旧哈希 `.EvIC1a_column`，该哈希在当前宿主
        // 版本已失效（实测正文列是 `tnXGgG_column` 并带稳定空属性 `data-chat-flow`）→ 分组内距永远没生效，
        // 气泡贴到列边、头像（right:-46px 伪元素）被 overflow:clip 裁掉 = 「两侧气泡被遮挡」。
        // 改用稳定 data 属性 `[data-chat-flow]`（宿主正文列的 data 标记，不吃哈希变化）。
        + '[data-chat-flow]{box-sizing:border-box;padding-left:46px;padding-right:46px;}'
        // 只把「presented 文件卡」这类会占满整列的非气泡块收进气泡最大宽度；工具行/思考块等保持原宽。
        // 用后缀选择器避开哈希前缀。
        + '[data-chat-flow] [class$="_presented"]{max-width:var(--dsh-cockpit-bubble-max,78%);box-sizing:border-box;min-width:0;}'
        // 「呈现文件卡」(presented 文件卡) 也跟随气泡主题做成玻璃质感：宿主默认是实色近白 rgb(250,250,250)，
        // 摆在玻璃气泡旁很突兀。用稳定 data 属性定位（不受 CSS Module 哈希变化影响），套用助手气泡同款玻璃背景/模糊/描边/高光。
        + (glassLeft ? (
          '[data-presented-files-row] [data-presented-file]{'
          + 'background:' + mdBg + ';'
          + mdFx
          + 'border:1px solid rgba(255,255,255,.6);'
          + mdShadow
          + 'border-radius:14px;}'
          // 文件图标底座在玻璃上略微收淡，避免一块死白
          + '[data-presented-files-row] [data-presented-file] [class*="fileIcon"]{background:rgba(255,255,255,.35);border-color:rgba(255,255,255,.5);}'
          // 深色主题：深色半透明玻璃 + 弱高光，透出身后的壁纸
          + 'body[data-ds-dark-theme] [data-presented-files-row] [data-presented-file]{background:rgba(40,42,52,' + alpha + ');border-color:rgba(255,255,255,.12);'
          + 'box-shadow:0 6px 20px rgba(0,0,0,.4),inset 0 1px 0 rgba(255,255,255,.08);}'
          + 'body[data-ds-dark-theme] [data-presented-files-row] [data-presented-file] [class*="fileIcon"]{background:rgba(255,255,255,.06);border-color:rgba(255,255,255,.1);}'
        ) : '')
        + '.' + WECHAT_USER_STACK_CLS + '{margin-right:0;max-width:var(--dsh-cockpit-bubble-max,78%);display:flex;flex-direction:column;align-items:flex-end;min-width:0;}'
        + '.' + WECHAT_USER_STACK_CLS + ' img{max-width:100%;height:auto;display:block;}'
        // width:fit-content：气泡按内容收缩，短消息不留右侧大空白（与助手气泡同款策略）。
        // 注意保留 max-width 上限；flex 列里 fit-content 收缩正常，不会塌成 min-content（正文是块级 markdown 流）。
        + '.' + WECHAT_USER_CLS + '{position:relative;box-sizing:border-box;width:fit-content;max-width:var(--dsh-cockpit-bubble-max,78%);overflow-wrap:anywhere;word-break:break-word;}'
        // 「引用预览 chip」（宿主 _quote_，data-quote-preview）自带 max-width:min(80%, 300px)，
        // 其中 80% 是百分比。百分比 max-width 在 width:fit-content 的内在尺寸(intrinsic)计算里会被当作
        // “无约束”参与 max-content，于是引用 chip 的 max-content 被撑到整段引用原文宽（本例约 750px），
        // 气泡 fit-content 因此永远顶到 78% 上限、右侧留下一大块空白（含引用+短回复的消息必现）。
        // 改成纯长度：跟着 --dsh-cockpit-bubble-max 自适应——宽屏截到 300px，窄屏按「气泡宽-140px」收缩不溢出；
        // 长度值能参与内在尺寸计算，气泡即可真正按内容收缩。
        + '.' + WECHAT_USER_CLS + ' [data-quote-preview],' + '.' + WECHAT_USER_CLS + ' [class*="_quote_"]{max-width:min(300px, calc(var(--dsh-cockpit-bubble-max, 764px) - 140px));}'
        + '.' + WECHAT_USER_CLS + '::before{content:"";position:absolute;right:-46px;top:2px;width:30px;height:30px;'
        + 'border-radius:50%;background-color:#e7e7ee;background-image:' + me + ';background-size:cover;'
        + 'background-position:center;background-repeat:no-repeat;box-shadow:0 1px 3px rgba(0,0,0,.16);z-index:2;}'
        + '.' + WECHAT_USER_CLS + '::after{content:"";position:absolute;right:-6px;top:11px;width:0;height:0;'
        + 'border-top:5px solid transparent;border-bottom:5px solid transparent;'
        + 'border-left:6px solid var(--dsw-alias-button-primary-fill,#7c3aed);}'
        // 我方气泡玻璃质感（仅当「我的消息用主题色」开启时）：主题色半透明 + 背景模糊 + 顶部高光边。
        // 用 [data-message-bubble].类名 提高特异性压过 themeBubbleCss 的实色 !important。
        + (themeBubbleOn && glassRight ? (
          '[data-message-bubble].' + WECHAT_USER_CLS + '{'
          + 'background:var(--dsw-alias-button-primary-fill,#7c3aed);'
          + 'background:color-mix(in srgb, var(--dsw-alias-button-primary-fill,#7c3aed) ' + uaPct + '%, transparent)!important;'
          + '-webkit-backdrop-filter:blur(' + blur + 'px) saturate(160%);backdrop-filter:blur(' + blur + 'px) saturate(160%);'
          + 'border:1px solid rgba(255,255,255,.35);'
          + 'box-shadow:0 6px 20px rgba(31,35,48,.12),inset 0 1px 0 rgba(255,255,255,.3);'
          + 'text-shadow:0 1px 2px rgba(0,0,0,.28);}'
          + '[data-message-bubble].' + WECHAT_USER_CLS + '::after{border-left-color:color-mix(in srgb, var(--dsw-alias-button-primary-fill,#7c3aed) ' + uaPct + '%, transparent);}'
          + 'body[data-ds-dark-theme] [data-message-bubble].' + WECHAT_USER_CLS + '{text-shadow:none;}'
        ) : '')
        // 助手（左侧）气泡：玻璃质感——半透明 + 背景模糊，透出身后的壁纸/主题底色，融入背景。
        // 关闭「左侧气泡玻璃」开关时回落到宿主默认实色气泡（var(--dsw-specific-bubble)）。
        + '.' + WECHAT_MD_CLS + '{position:relative;margin-left:0;'
        + 'background:' + mdBg + ';'
        + mdFx
        + mdBorder
        + mdShadow
        + 'padding:10px 14px;border-radius:14px;box-sizing:border-box;width:fit-content;max-width:var(--dsh-cockpit-bubble-max,78%);overflow-wrap:anywhere;word-break:break-word;}'
        + '.' + WECHAT_MD_CLS + ' img{max-width:100%;height:auto;}'
        // genui（dsh-ui 围栏）卡片不能吃 fit-content：卡片内部是 flex+min-width:0 链，
        // fit-content 会退化成 min-content（中文按单字折行 → 卡片塌成一条竖缝，只剩一字宽）。
        // 含 genui 围栏的气泡改成按气泡最大宽度铺开（auto + max-width 上限），卡片即恢复正常宽度。
        + '.' + WECHAT_MD_CLS + ':has(.genui-dom-fence){width:auto;}'
        // 表格收进气泡：宿主的 _tableScroll 表格是 width:max-content，≥4 列时（md-table-wide）在窄气泡里会
        // 横向撑爆，滚动条也伸到气泡外。这里把滚动容器钉成气泡内容宽、超宽在气泡内部横向滚动。
        // 注意 padding-bottom 必须钉 0：宿主默认给了 padding-bottom:var(--dsh-scrollbar-width)（预留滚动条占位）、
        // 且 :hover 时改 0；我们让滚动条常显（overflow-x:auto），若保留默认 padding 会造成「悬停瞬间少 10px、文字上下跳」。
        + '.' + WECHAT_MD_CLS + ' :where([class*="tableScroll"]){'
        + 'width:100% !important;max-width:100% !important;min-width:0;box-sizing:border-box;'
        + 'margin-left:0 !important;margin-right:0 !important;padding-left:0 !important;padding-bottom:0 !important;overflow-x:auto !important;}'
        + '.' + WECHAT_MD_CLS + ' :where([class*="tableScroll"]) table{max-width:none;}'
        + '.' + WECHAT_MD_CLS + '::before{content:"";position:absolute;left:-46px;top:2px;width:30px;height:30px;'
        + 'border-radius:50%;background-color:#fff;background-image:' + peer + ';background-size:20px 20px;'
        + 'background-position:center;background-repeat:no-repeat;box-shadow:0 1px 3px rgba(0,0,0,.16);z-index:2;}'
        + '.' + WECHAT_MD_CLS + '::after{content:"";position:absolute;left:-6px;top:11px;width:0;height:0;'
        + 'border-top:5px solid transparent;border-bottom:5px solid transparent;'
        + 'border-right:6px solid ' + mdTail + ';}'
        // 深色主题下的玻璃气泡：深色半透明，同样透出背后壁纸（仅玻璃开启时）
        + (glassLeft ? ('body[data-ds-dark-theme] .' + WECHAT_MD_CLS + '{background:rgba(40,42,52,' + alpha + ');border-color:rgba(255,255,255,.12);'
          + 'box-shadow:0 6px 20px rgba(0,0,0,.4),inset 0 1px 0 rgba(255,255,255,.08);}'
          + 'body[data-ds-dark-theme] .' + WECHAT_MD_CLS + '::after{border-right-color:rgba(40,42,52,' + tailA + ');}') : '')
        // 「提问回显卡」（AskUserQuestion 问答记录）默认靠右+用户气泡皮，观感像飞出去；改成靠左、当普通块。
        + '[data-question-reply]{align-items:flex-start !important;}'
        + '[data-question-reply]>div:first-child{margin-left:0;max-width:var(--dsh-cockpit-bubble-max,78%) !important;}'
        // 「提问回显卡」的外层气泡也套用与助手气泡一致的玻璃气泡皮（只改容器外观，不动内部问答排版）。
        // 结构稳定：row[data-question-reply] > bubbleWidth > bubble，用属性选择器+结构定位，跨版本更稳。
        + '[data-question-reply] > div:first-child > div:first-child{background:' + mdBg + ';' + mdFx + mdBorder + mdShadow + 'border-radius:14px;}'
        + (glassLeft ? ('body[data-ds-dark-theme] [data-question-reply] > div:first-child > div:first-child{background:rgba(40,42,52,' + alpha + ');border-color:rgba(255,255,255,.12);'
          + 'box-shadow:0 6px 20px rgba(0,0,0,.4),inset 0 1px 0 rgba(255,255,255,.08);}') : '')
        // 「提问卡」（dsh 自带 AskUserQuestion 交互卡，容器带稳定的 data-question-key 属性）也跟随助手气泡的玻璃质感。
        // 只从本插件注入的样式表命中，不修改该插件源码；用属性选择器而非哈希类名，跨版本更稳。
        + '[data-question-key] > section{background:' + mdBg + ';' + mdFx + mdBorder + mdShadow + 'border-radius:14px;}'
        + (glassLeft ? ('body[data-ds-dark-theme] [data-question-key] > section{background:rgba(40,42,52,' + alpha + ');border-color:rgba(255,255,255,.12);'
          + 'box-shadow:0 6px 20px rgba(0,0,0,.4),inset 0 1px 0 rgba(255,255,255,.08);}') : '');
    }
    function applyWechatAvatarStyle(css) {
      let el = document.getElementById(WECHAT_AVATAR_STYLE_ID);
      if (!css) { if (el) el.remove(); return; }
      if (!el) { el = document.createElement('style'); el.id = WECHAT_AVATAR_STYLE_ID; document.head.append(el); }
      if (el.textContent !== css) el.textContent = css;
    }
    // 会话正文 markdown 的根类名由前端 CSS Modules 构建哈希生成。0.2.x 是 `_markdown_<hash>_<n>`
    // （如 _markdown_13jw0_5），0.3.0-rc.1 起改成 `<hash>_<name>`（如 _8_ESW_markdown，hash 段可含 - 和 _）。
    // 每次 DSH 前端重建哈希都会变，写死类名会随升级失效（0.3.0-rc.1 就是这套判定全挂 → 助手左侧气泡不生效）。
    // 改为「按 class token 逐个匹配 + 两种格式都认」：
    //   1) 正文根 = 旧 `_markdown_<hash>_<n>` 或新 `<hash>_markdown`（token 级精确匹配，不用子串，
    //      否则 `_markdown_xxx` 这类前缀匹配不到新格式）；
    //   2) 排除文件类型图标：它同时带同模块的 icon 类（旧 `_icon_<hash>_<n>` / 新 `<hash>_icon`，
    //      如 .md 图标 = nPIxmG_icon + nPIxmG_markdown），正文 markdown 根不会带 icon 类。
    // 用 token 级而非 [class$=] 后缀匹配：新版类名常是 `hFJyKa_tabHost hFJyKa_pane` 这种多类名，
    // 目标类不一定在末位，[class$=] 会漏。
    const WECHAT_MD_TOKEN_RE = /^(?:_markdown_[a-z0-9]+_\d+|[A-Za-z0-9_-]*_markdown)$/;
    const WECHAT_FILE_ICON_TOKEN_RE = /^(?:_icon_[a-z0-9]+_\d+|[A-Za-z0-9_-]*_icon)$/;
    function hasClassToken(el, re) {
      const cls = el && el.className;
      if (typeof cls !== 'string') return false;
      const tokens = cls.split(/\s+/);
      for (let i = 0; i < tokens.length; i++) if (tokens[i] && re.test(tokens[i])) return true;
      return false;
    }
    function isConversationMarkdown(el) {
      if (!el || el.nodeType !== 1) return false;
      if (!hasClassToken(el, WECHAT_MD_TOKEN_RE)) return false;
      if (hasClassToken(el, WECHAT_FILE_ICON_TOKEN_RE)) return false; // 文件类型图标，非会话正文
      return true;
    }
    // 嵌套 markdown：插件在自己的围栏里再渲染一段 MarkdownText（如 dsh-markdown-fence），
    // 它的根节点也是 _markdown_<hash> 类，会被误当成「独立一条消息」再套一层气泡，
    // 导致「气泡里还有气泡 + 双头像 + 内层 padding 造成宽度缩进」。这类嵌套根不再单独上气泡。
    function isNestedConversationMarkdown(el) {
      try {
        const parent = el && el.parentElement;
        const outer = parent && parent.closest('[class*="markdown" i]');
        return !!(outer && outer !== el && isConversationMarkdown(outer));
      } catch { return false; }
    }
    function markWechatTargets() {
      try {
        document.querySelectorAll('[class*="markdown" i]').forEach((md) => {
          if (!isConversationMarkdown(md)) return;
          // 仅处理会话消息区里的 markdown：文件预览/侧栏等其他面板也用同一 markdown 组件，
          // 不加这个门禁会被误套成气泡卡片（右侧栏显示 md 变成卡片就是这个原因）。
          const inMsg = md.closest('[data-slot="conversation.chat.node"]');
          // 思考/推理块（[data-variant="think"]）不套气泡、不带头像：保持铺满会话宽度的原始样式。
          const inThink = md.closest('[data-variant="think"],[data-variant="reasoning"]');
          const on = !!inMsg && !inThink && !isNestedConversationMarkdown(md) && md.getClientRects().length > 0 && (md.innerText || '').trim().length > 0;
          md.classList.toggle(WECHAT_MD_CLS, on);
        });
        document.querySelectorAll('[data-message-bubble]').forEach((b) => {
          if (!b.closest('[data-slot="conversation.chat.node"]')) return;
          b.classList.add(WECHAT_USER_CLS);
          const stack = b.closest('[class*="userStack"]');
          if (stack) stack.classList.add(WECHAT_USER_STACK_CLS);
        });
      } catch { /* DOM 未就绪时忽略 */ }
    }
    let wechatObserver = null;
    let wechatObservedRoot = null;
    let wechatRaf = 0;
    let wechatResizeBound = false;
    function updateWechatBubbleMax() {
      try {
        const pct = readPref(PREF_KEYS.avatarMaxWidth, 'wide') === 'standard' ? 65 : 78;
        // 取「可见」消息列里最宽的一条，并扣掉两侧 46px 内边距，得到真正可用的内容宽度；
        // 避免命中隐藏列/旧列导致比例失真，也保证会话打开/缩放后即时重算。
        let areaW = 0;
        // 【修复 2026-12-11】原 `.EvIC1a_column` 哈希失效 → 量不到列宽 areaW=0 → 一路回退写死 742，
        // 气泡宽度就永远卡在 742、不随窗口变化（用户「我设了百分比，超宽时宽度不自动加」）。
        // 改用 `[data-chat-flow]` 实时量正文列宽，扣除自身左右内距后乘百分比（wide=78 / standard=65）。
        document.querySelectorAll('[data-chat-flow]').forEach((n) => {
          if (!n.getClientRects().length) return;
          const w = n.getBoundingClientRect().width;
          if (w <= 0) return;
          const cs = getComputedStyle(n);
          const pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
          const cw = w - pad;
          if (cw > areaW) areaW = cw;
        });
        if (!areaW) { const ur = document.querySelector('[class*="_userRow"]'); areaW = ur ? ur.getBoundingClientRect().width : 742; }
        const maxPx = Math.max(160, Math.round((areaW || 742) * pct / 100));
        document.documentElement.style.setProperty('--dsh-cockpit-bubble-max', maxPx + 'px');
      } catch { /* noop */ }
    }
    function onWechatResize() { updateWechatBubbleMax(); }
    function startWechatObserver() {
      if (typeof MutationObserver === 'undefined') return;
      // 观察整页 body：宿主切换主题/会话时可能重建正文列（[data-chat-flow] 所在根），若只盯旧节点，
      // 重建后的新消息就打不上气泡标记（表现为「切换主题后气泡效果丢失」）。
      const root = document.body;
      if (wechatObserver && wechatObservedRoot === root) return;
      if (wechatObserver) { try { wechatObserver.disconnect(); } catch { /* noop */ } wechatObserver = null; }
      // 关键：消息插入时，先在 MutationObserver 的微任务里「同步」给新节点打气泡标记
      // （微任务在本次绘制之前执行，所以消息一出现就已经是气泡，不会先原样再闪一下）；
      // 再用 rAF 做一次完整扫描（处理空块/思考块边界）并重算宽度，成本分摊到每帧。
      const markAdded = (node) => {
        if (!node || node.nodeType !== 1) return;
        const mds = [];
        if (node.matches && isConversationMarkdown(node)) mds.push(node);
        if (node.querySelectorAll) node.querySelectorAll('[class*="markdown" i]').forEach((x) => { if (isConversationMarkdown(x)) mds.push(x); });
        mds.forEach((md) => {
          if (!md.closest('[data-slot="conversation.chat.node"]')) return; // 非会话区（文件预览等）不套气泡
          if (md.closest('[data-variant="think"],[data-variant="reasoning"]')) return;
          if (isNestedConversationMarkdown(md)) return; // 嵌套 markdown 不再套第二层气泡
          if ((md.textContent || '').trim()) md.classList.add(WECHAT_MD_CLS); // 空的先不加，避免空气泡
        });
        const bs = [];
        if (node.matches && node.matches('[data-message-bubble]')) bs.push(node);
        if (node.querySelectorAll) node.querySelectorAll('[data-message-bubble]').forEach((x) => bs.push(x));
        bs.forEach((b) => { if (!b.closest('[data-slot="conversation.chat.node"]')) return; b.classList.add(WECHAT_USER_CLS); const st = b.closest('[class*="userStack"]'); if (st) st.classList.add(WECHAT_USER_STACK_CLS); });
      };
      wechatObserver = new MutationObserver((muts) => {
        try { muts.forEach((mu) => mu.addedNodes.forEach(markAdded)); } catch { /* noop */ }
        if (wechatRaf) return;
        if (typeof requestAnimationFrame !== 'function') { markWechatTargets(); updateWechatBubbleMax(); return; }
        wechatRaf = requestAnimationFrame(() => {
          wechatRaf = 0;
          markWechatTargets();
          updateWechatBubbleMax();
        });
      });
      wechatObserver.observe(root, { childList: true, subtree: true, characterData: true });
      wechatObservedRoot = root;
      if (!wechatResizeBound) { try { window.addEventListener('resize', onWechatResize); wechatResizeBound = true; } catch { /* noop */ } }
    }
    function stopWechatObserver() {
      if (wechatObserver) { wechatObserver.disconnect(); wechatObserver = null; }
      wechatObservedRoot = null;
      if (wechatRaf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(wechatRaf);
      wechatRaf = 0;
      if (wechatResizeBound) { try { window.removeEventListener('resize', onWechatResize); } catch { /* noop */ } wechatResizeBound = false; }
    }
    function clearWechatTargets() {
      try {
        document.querySelectorAll('.' + WECHAT_MD_CLS).forEach((el) => el.classList.remove(WECHAT_MD_CLS));
        document.querySelectorAll('.' + WECHAT_USER_CLS).forEach((el) => el.classList.remove(WECHAT_USER_CLS));
        document.querySelectorAll('.' + WECHAT_USER_STACK_CLS).forEach((el) => el.classList.remove(WECHAT_USER_STACK_CLS));
      } catch { /* noop */ }
    }
    function applyWechatAvatarsNow(changedKey) {
      if (changedKey && changedKey !== PREF_KEYS.avatarWechat && changedKey !== PREF_KEYS.avatarMe && changedKey !== PREF_KEYS.avatarPeer && changedKey !== PREF_KEYS.avatarMaxWidth && changedKey !== PREF_KEYS.avatarBubbleAlpha && changedKey !== PREF_KEYS.avatarBubbleBlur && changedKey !== PREF_KEYS.avatarGlassLeft && changedKey !== PREF_KEYS.avatarGlassRight && changedKey !== PREF_KEYS.themeBubbleBg && changedKey !== PREF_KEYS.themeColor && changedKey !== PREF_KEYS.themeEnabled) return;
      const on = readBoolPref(PREF_KEYS.avatarWechat, true);
      if (!on) { stopWechatObserver(); applyWechatAvatarStyle(null); clearWechatTargets(); return; }
      const mePref = readPref(PREF_KEYS.avatarMe, '');
      const me = mePref || accountAvatarSrc();
      const peer = readPref(PREF_KEYS.avatarPeer, '') || WHALE_SVG_DATAURI;
      updateWechatBubbleMax();
      applyWechatAvatarStyle(wechatAvatarCss(me, peer));
      markWechatTargets();
      startWechatObserver();
      if (!mePref && !me) { setTimeout(() => { try { applyWechatAvatarsNow(); } catch { /* noop */ } }, 1500); }
    }
