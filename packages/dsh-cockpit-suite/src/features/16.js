    // ---------- 嵌入面板主题同步（第三方 iframe 面板跟随宿主明暗） ----------
    // 少数三方插件把自带 Web 面板用 iframe 嵌进来，并在 URL 上带 `theme=light|dark`。
    // 它们判明暗常见写法是「采样页面背景色 → 采不到就退 matchMedia(prefers-color-scheme)」，
    // 而 DSH 的 html/body 全透明、web 端 prefers-color-scheme 又跟随操作系统 ——
    // 于是「DSH 浅色 + 系统深色」会被传成 dark，面板整块黑底白字。
    // 这里在宿主侧兜底：读 DSH 真实主题（html[data-ds-theme-source] / body[data-ds-dark-theme]
    // / html 的 color-scheme），把命中 iframe 的 theme 参数改对。只改 iframe 自身 src，
    // 不碰宿主、不改三方样式；开关在设置页「其他」面板。
    const EMBED_THEME_PATTERNS = [/\/__bili\//]; // 新增嵌入面板：往这里加一条 URL 特征即可

    function hostThemeIsDark() {
      try {
        const src = document.documentElement.getAttribute('data-ds-theme-source');
        if (src === 'dark') return true;
        if (src === 'light') return false;
      } catch { /* ignore */ }
      try {
        if (document.body && document.body.hasAttribute('data-ds-dark-theme')) return true;
      } catch { /* ignore */ }
      try {
        const cs = getComputedStyle(document.documentElement).colorScheme || '';
        if (cs.includes('dark')) return true;
        if (cs.includes('light')) return false;
      } catch { /* ignore */ }
      return false;
    }

    function rewriteEmbedTheme(iframe, dark) {
      const raw = iframe.getAttribute('src');
      if (!raw || !EMBED_THEME_PATTERNS.some((re) => re.test(raw))) return false;
      // 三方面板的 .embed 面底色是 transparent，会直接透出宿主背景。
      // 这里不再补额外底色/毛玻璃遮罩，让面板与会话区共用同一层背景。
      const want = dark ? 'dark' : 'light';
      // 手工拼字符串：bili 的 src 是 `…?embed=1&lang=xx&theme=dark#/session/<id>`，
      // 用 new URL 会动到 hash 里的路由，这里只在 ? 查询段替换。
      const hashAt = raw.indexOf('#');
      const head = hashAt === -1 ? raw : raw.slice(0, hashAt);
      const tail = hashAt === -1 ? '' : raw.slice(hashAt);
      const nextHead = /([?&])theme=[^&]*/.test(head)
        ? head.replace(/([?&]theme=)[^&]*/, (m, p) => p + want)
        : head + (head.includes('?') ? '&' : '?') + 'theme=' + want;
      if (nextHead + tail === raw) return false;
      iframe.setAttribute('src', nextHead + tail);
      return true;
    }
