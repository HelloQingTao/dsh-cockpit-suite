    // ---------- 全局滚动条美化（独立于微信头像，系统所有滚动容器生效） ----------
    // 宿主在 dsh-client-ui-theme 里已经用 --dsh-scrollbar-* 变量驱动全局 ::-webkit-scrollbar，
    // 这里不重画滚动条，只把这些变量覆盖成「细 10px、圆角、半透明、浅/深色各一套」，
    // 宿主自己的规则就会把所有滚动容器一起接管。带 !important + 通配后代，是为了压过
    // 代码块 / input 菜单等组件的局部变量声明，做到真正的「全系统」统一。
    //
    // 默认隐藏、滚动时再出现：滑块颜色默认给 transparent（只保留 10px 轨道占位，避免内容跳动），
    // 用一个全局捕获阶段的 scroll 监听把 `${NS}-scroll-active` 临时挂到正在滚动的容器上，
    // 该容器（及其后代）的滑块变量随之变回半透明色，停手 ~0.9s 后自动摘掉类，回到隐藏态。
    const PRETTY_SCROLLBAR_STYLE_ID = `${NS}-pretty-scrollbar`;
    const PRETTY_SCROLL_ACTIVE = `${NS}-scroll-active`;
    const PRETTY_SCROLL_HIDE_MS = 900;
    let prettyScrollBound = false;
    const prettyScrollTimers = typeof WeakMap === 'function' ? new WeakMap() : null;
    function prettyScrollbarCss() {
      const A = '.' + PRETTY_SCROLL_ACTIVE;
      return ''
        // 1) 默认（浅色）：细 10px 圆角，但滑块全透明 = 视觉隐藏
        + 'html,html body,html body *{'
        + '--dsh-scrollbar-width:10px !important;'
        + '--dsh-scrollbar-thumb-border:3px !important;'
        + '--dsh-scrollbar-track-margin:0px !important;'
        + '--dsh-scrollbar-thumb:transparent !important;'
        + '--dsh-scrollbar-thumb-hover:transparent !important;'
        + '}'
        // 2) 默认（深色）
        + 'html body[data-ds-dark-theme],html body[data-ds-dark-theme] *{'
        + '--dsh-scrollbar-thumb:transparent !important;'
        + '--dsh-scrollbar-thumb-hover:transparent !important;'
        + '}'
        // 3) 滚动中（浅色）：滑块浮现
        + 'html body ' + A + ',html body ' + A + ' *{'
        + '--dsh-scrollbar-thumb:rgba(120,120,135,.32) !important;'
        + '--dsh-scrollbar-thumb-hover:rgba(120,120,135,.6) !important;'
        + '}'
        // 文档级滚动时类挂在 <html>/<body> 上，这里单独兜住
        + 'html' + A + ',html' + A + ' *,body' + A + ',body' + A + ' *{'
        + '--dsh-scrollbar-thumb:rgba(120,120,135,.32) !important;'
        + '--dsh-scrollbar-thumb-hover:rgba(120,120,135,.6) !important;'
        + '}'
        // 4) 滚动中（深色），放在最后、特异性最高，压过上面的浅色
        + 'html body[data-ds-dark-theme] ' + A + ',html body[data-ds-dark-theme] ' + A + ' *{'
        + '--dsh-scrollbar-thumb:rgba(220,220,235,.26) !important;'
        + '--dsh-scrollbar-thumb-hover:rgba(220,220,235,.5) !important;'
        + '}'
        // 5) 横轴（x）滑块始终可见：变量方案分不了横竖，这里直接给 :horizontal 伪元素上色，
        //    压过上面的 transparent 默认值。纵向仍走「滚动才浮现」。
        + 'html::-webkit-scrollbar-thumb:horizontal,html body::-webkit-scrollbar-thumb:horizontal,html body *::-webkit-scrollbar-thumb:horizontal{'
        + 'background-color:rgba(120,120,135,.32) !important;'
        + '}'
        + 'html::-webkit-scrollbar-thumb:horizontal:hover,html body::-webkit-scrollbar-thumb:horizontal:hover,html body *::-webkit-scrollbar-thumb:horizontal:hover{'
        + 'background-color:rgba(120,120,135,.6) !important;'
        + '}'
        + 'html body[data-ds-dark-theme]::-webkit-scrollbar-thumb:horizontal,html body[data-ds-dark-theme] *::-webkit-scrollbar-thumb:horizontal{'
        + 'background-color:rgba(220,220,235,.26) !important;'
        + '}'
        + 'html body[data-ds-dark-theme]::-webkit-scrollbar-thumb:horizontal:hover,html body[data-ds-dark-theme] *::-webkit-scrollbar-thumb:horizontal:hover{'
        + 'background-color:rgba(220,220,235,.5) !important;'
        + '}'
        // 6) 三方弹层（能力面板等）不要画死滚动条，交还宿主统一 y 轴（兜底，独立于壁纸主题是否开启）
        + 'html:root .skp-list,html:root .skp-detail,html:root .skp-modal,html:root .skp-dd-pop,html:root .skp-composer-body,html:root .skp-import-list{scrollbar-width:auto !important;scrollbar-color:auto !important;}';
    }
    function prettyScrollElement(target) {
      if (!target) return null;
      if (target.nodeType === 9) return target.scrollingElement || target.documentElement || null;
      return target.nodeType === 1 ? target : null;
    }
    function showPrettyScrolling(target) {
      if (typeof document === 'undefined') return;
      const el = prettyScrollElement(target);
      if (!el) return;
      try { el.classList.add(PRETTY_SCROLL_ACTIVE); } catch { return; }
      if (!prettyScrollTimers) return;
      const prev = prettyScrollTimers.get(el);
      if (prev) { try { clearTimeout(prev); } catch { /* noop */ } }
      const timer = setTimeout(() => {
        prettyScrollTimers.delete(el);
        try { el.classList.remove(PRETTY_SCROLL_ACTIVE); } catch { /* noop */ }
      }, PRETTY_SCROLL_HIDE_MS);
      prettyScrollTimers.set(el, timer);
    }
    function onPrettyScroll(e) {
      // 文档级滚动时 target 是 document，给 <html> 和 <body> 都挂上，覆盖不同滚动实现
      if (e.target === document) {
        try { document.documentElement?.classList.add(PRETTY_SCROLL_ACTIVE); } catch { /* noop */ }
        try { document.body?.classList.add(PRETTY_SCROLL_ACTIVE); } catch { /* noop */ }
        showPrettyScrolling(document.documentElement);
      } else {
        showPrettyScrolling(e.target);
      }
    }
    function bindPrettyScroll() {
      if (prettyScrollBound || typeof document === 'undefined') return;
      try {
        document.addEventListener('scroll', onPrettyScroll, { capture: true, passive: true });
        prettyScrollBound = true;
      } catch { /* noop */ }
    }
    function unbindPrettyScroll() {
      if (prettyScrollBound) {
        try { document.removeEventListener('scroll', onPrettyScroll, { capture: true }); } catch { /* noop */ }
        prettyScrollBound = false;
      }
      try {
        document.querySelectorAll('.' + PRETTY_SCROLL_ACTIVE).forEach((n) => {
          try { n.classList.remove(PRETTY_SCROLL_ACTIVE); } catch { /* noop */ }
        });
      } catch { /* noop */ }
    }
    function syncPrettyScrollbar() {
      if (typeof document === 'undefined') return;
      let el = document.getElementById(PRETTY_SCROLLBAR_STYLE_ID);
      if (!readBoolPref(PREF_KEYS.prettyScrollbar, true)) {
        if (el) el.remove();
        unbindPrettyScroll();
        return;
      }
      if (!el) {
        el = document.createElement('style');
        el.id = PRETTY_SCROLLBAR_STYLE_ID;
        document.head.appendChild(el);
      }
      const css = prettyScrollbarCss();
      if (el.textContent !== css) el.textContent = css;
      bindPrettyScroll();
    }
    let themeDefaultRan = false;
    function detectThemeOnce() {
      if (themeDefaultRan || typeof document === 'undefined') return;
      themeDefaultRan = true;
      try {
        if (!lsGetItem(PREF_KEYS.themeColor)) {
          lsSetItem(PREF_KEYS.themeColor, JSON.stringify('violet'));
        }
      } catch { /* 隐私模式：本轮由 readPref 的 fallback 提供默认值 */ }
    }
