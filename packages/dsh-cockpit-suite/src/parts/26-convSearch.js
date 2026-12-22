    // ---------- 7. 会话内搜索（右上角任务胶囊上方入口：全文匹配 + 计数 + 黄色高亮跳转） ----------
    // 只匹配用户/助手可见消息（data-chat-flow-kind = user / assistant-step），不扫工具调用与思考过程。
    // 高亮画在 body 上的叠加层（Range.getClientRects → 固定定位色块），绝不往正文 React DOM 插节点。
    const CONV_SEARCH_STYLE_ID = `${NS}-conv-search-style`;
    const CONV_SEARCH_INSET = 24;
 // 跳转后命中行距滚动视口顶部留白（与导航箭头一致）
    const CONV_SEARCH_MAX_PAGES = 60;
 // 后台「加载更早」最多翻多少页，防超长会话无限翻页
    const CONV_SEARCH_MAX_HL = 1500;
 // 单次最多生成的高亮匹配，防超长会话把页面拖垮

    // 会话内搜索状态按 sessionId 隔离：每个会话一份 state（含自己的面板/高亮层/输入/命中），
    // 切换会话时只显示当前会话那一份，切回时各自的输入与开关状态都还在。
    function convNewState(sessionId) {
      return {
        sessionId,
        open: false,
        query: '',
        matches: [],
        current: -1,
        loading: false,
        panel: null,
        input: null,
        countEl: null,
        hlLayer: null,
        debounce: 0,
        mo2: 0,
        raf: 0,
        mo: null,
        ro: null,
        onScroll: null,
        onResize: null,
      };
    }
    const convSearchStates = new Map();
 // sessionId -> state
    let convActiveSessionId = null;
 // 当前搜索面板归属的会话（异步回调据此防串）
    function convIsActive(st) {
      return !convActiveSessionId || st.sessionId === convActiveSessionId;
    }
    function convStateOf(sessionId) {
      const key = sessionId || '__default__';
      let st = convSearchStates.get(key);
      if (!st) { st = convNewState(key); convSearchStates.set(key, st); }
      return st;
    }
    const CONV_SEARCH_ICON_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5"></path></svg>';
    const CONV_SEARCH_UP_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 15 6-6 6 6"></path></svg>';
    const CONV_SEARCH_DOWN_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"></path></svg>';
    const CONV_SEARCH_CLOSE_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"></path></svg>';
    function convSearchStyleText() {
      return `
.${NS}-conv-search-trigger{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:none;border-radius:var(--dsw-radius-sm,8px);background:transparent;color:var(--dsw-alias-label-secondary,#c9c9cf);cursor:pointer;transition:background .12s ease,color .12s ease;}
.${NS}-conv-search-trigger:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-conv-search{position:fixed;z-index:1300;display:flex;align-items:center;gap:6px;padding:6px 8px 6px 12px;border-radius:var(--dsw-radius-lg,14px);border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.25));box-sizing:border-box;background:var(--dsw-specific-menu,var(--dsw-alias-bg-elevated,rgba(32,32,36,.72)));backdrop-filter:var(--dsw-menu-backdrop-filter,blur(18px));-webkit-backdrop-filter:var(--dsw-menu-backdrop-filter,blur(18px));box-shadow:var(--dsw-elevation-prominent,0 12px 32px rgba(0,0,0,.28));color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-conv-search[hidden]{display:none;}
.${NS}-conv-search-ico{flex:none;opacity:.65;display:inline-flex;}
.${NS}-conv-search-input{flex:1;min-width:0;border:none;outline:none;background:transparent;color:inherit;font-size:13px;line-height:20px;padding:2px 0;}
.${NS}-conv-search-input::placeholder{color:var(--dsw-alias-label-tertiary,#8e8e94);}
.${NS}-conv-search-count{flex:none;min-width:38px;text-align:center;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary,#8e8e94);font-variant-numeric:tabular-nums;}
.${NS}-conv-search-btn{flex:none;display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;padding:0;border:none;border-radius:var(--dsw-radius-sm,7px);background:transparent;color:var(--dsw-alias-label-secondary,#c9c9cf);cursor:pointer;}
.${NS}-conv-search-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-conv-search-btn[disabled]{opacity:.4;cursor:default;}
.${NS}-conv-search-hl{position:fixed;inset:0;z-index:1290;pointer-events:none;}
.${NS}-conv-search-mark{position:fixed;border-radius:3px;background:rgba(255,205,0,.42);box-shadow:0 0 0 1px rgba(255,205,0,.28);pointer-events:none;}
.${NS}-conv-search-mark-active{background:rgba(255,150,0,.6);box-shadow:0 0 0 1px rgba(255,150,0,.9);}
`;
    }
    function ensureConvSearchStyle() {
      if (typeof document === 'undefined') return;
      let el = document.getElementById(CONV_SEARCH_STYLE_ID);
      if (!el) {
        el = document.createElement('style');
        el.id = CONV_SEARCH_STYLE_ID;
        document.head.appendChild(el);
      }
      const css = convSearchStyleText();
      if (el.textContent !== css) el.textContent = css;
    }
    function convSearchEnabled() {
      return readBoolPref(PREF_KEYS.convSearch, true);
    }
    function convSearchContent() {
      const c = typeof activeChatContent === 'function' ? activeChatContent() : null;
      return c || (typeof document !== 'undefined' ? document.querySelector(CONTENT_ALIGN_SCOPE) : null);
    }
    // 只取用户/助手可见消息：user 与 assistant-step 两类 flowItem；排除 tool-call / turn-process / turn-tail。
    function convMessageNodes(contentEl) {
      const scope = contentEl || (typeof document !== 'undefined' ? document : null);
      if (!scope || typeof scope.querySelectorAll !== 'function') return [];
      return Array.prototype.slice.call(scope.querySelectorAll('div[data-chat-flow-kind]'))
        .filter((n) => {
          const kind = n.getAttribute('data-chat-flow-kind');
          if (kind !== 'user' && kind !== 'assistant-step') return false;
          try {
            const r = n.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
          } catch (_) { return false; }
        });
    }
    // 在文本节点里做大小写不敏感子串匹配；跨元素断开的匹配（极少见）不处理。
    function convCollectMatches(query, contentEl) {
      const q = String(query || '').toLowerCase();
      if (!q) return [];
      const nodes = convMessageNodes(contentEl);
      const out = [];
      for (const node of nodes) {
        if (out.length >= CONV_SEARCH_MAX_HL) break;
        let walker;
        try {
          walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, {
            acceptNode(t) {
              if (!t.nodeValue || !t.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
              const p = t.parentElement;
              if (p && p.closest && p.closest(`.${NS}-conv-search`)) return NodeFilter.FILTER_REJECT;
              return NodeFilter.FILTER_ACCEPT;
            },
          });
        } catch (_) { continue; }
        let t;
        while ((t = walker.nextNode())) {
          const text = t.nodeValue;
          const low = text.toLowerCase();
          let from = 0;
          while (out.length < CONV_SEARCH_MAX_HL) {
            const idx = low.indexOf(q, from);
            if (idx < 0) break;
            try {
              const range = document.createRange();
              range.setStart(t, idx);
              range.setEnd(t, idx + q.length);
              if (range.getClientRects().length > 0) {
                const owner = t.parentElement && t.parentElement.closest ? t.parentElement.closest('[data-chat-flow-kind]') : null;
                out.push({ range, node: t, owner });
              }
            } catch (_) { /* 忽略无效 range */ }
            from = idx + Math.max(1, q.length);
          }
        }
      }
      return out;
    }
    function convSearchEnsureHlLayer(st) {
      if (typeof document === 'undefined') return null;
      let layer = st.hlLayer && st.hlLayer.isConnected ? st.hlLayer : null;
      if (!layer) {
        layer = document.createElement('div');
        layer.className = `${NS}-conv-search-hl`;
        layer.setAttribute('data-conv-search-session', st.sessionId);
        document.body.appendChild(layer);
      }
      st.hlLayer = layer;
      return layer;
    }
    // 从 Range 现算屏幕矩形（滚动/尺寸变化后同一 range 的 rect 会变），重画所有高亮块。
    function convPaintHighlights(st) {
      const layer = convSearchEnsureHlLayer(st);
      if (!layer) return;
      layer.textContent = '';
      if (!st.open || !st.matches.length) { layer.style.display = 'none'; return; }
      layer.style.display = 'block';
      let regionRect = null;
      try { const ce = convSearchContent(); if (ce) regionRect = ce.getBoundingClientRect(); } catch (_) { regionRect = null; }
      const vw = (typeof window !== 'undefined' && Number(window.innerWidth)) || 1280;
      const vh = (typeof window !== 'undefined' && Number(window.innerHeight)) || 800;
      const frag = document.createDocumentFragment();
      st.matches.forEach((m, i) => {
        let rects = [];
        try { rects = Array.prototype.slice.call(m.range.getClientRects()); } catch (_) { rects = []; }
        for (const r of rects) {
          if (!(r.width > 0) || !(r.height > 0)) continue;
          // 只画视口内、且在会话正文列内的命中块（离屏/别的区域的命中不铺 fixed 节点，省性能也免误画）
          if (r.bottom < 0 || r.top > vh) continue;
          if (regionRect && (r.right < regionRect.left - 2 || r.left > regionRect.right + 2)) continue;
          if (r.right < 0 || r.left > vw) continue;
          // 命中块中心点若已不在该消息元素内（被折叠/虚拟化隐藏的重复节点常常仍报正尺寸 rect），
          // 说明这段文字此刻并未真正绘制在屏幕上，不画「幽灵高亮」。
          const cx = r.left + r.width / 2;
          const cy = r.top + r.height / 2;
          let topEl = null;
          try { topEl = document.elementFromPoint(cx, cy); } catch (_) { topEl = null; }
          if (m.owner && topEl && !(m.owner === topEl || m.owner.contains(topEl))) continue;
          const d = document.createElement('div');
          d.className = `${NS}-conv-search-mark` + (i === st.current ? ` ${NS}-conv-search-mark-active` : '');
          d.style.left = `${Math.round(r.left)}px`;
          d.style.top = `${Math.round(r.top)}px`;
          d.style.width = `${Math.round(r.width)}px`;
          d.style.height = `${Math.round(r.height)}px`;
          frag.appendChild(d);
        }
      });
      layer.appendChild(frag);
    }
    function convUpdateCount(st) {
      if (!st.countEl) return;
      if (st.loading) { st.countEl.textContent = t('convSearch.loading'); return; }
      if (!st.query) { st.countEl.textContent = ''; return; }
      if (!st.matches.length) { st.countEl.textContent = t('convSearch.empty'); return; }
      st.countEl.textContent = t('convSearch.count')
        .replace('{i}', String(st.current + 1))
        .replace('{n}', String(st.matches.length));
    }
    function convScrollToMatch(st, i, instant) {
      const m = st.matches[i];
      if (!m) return;
      const contentEl = convSearchContent();
      const scroller = typeof navScroller === 'function' ? navScroller(contentEl) : null;
      if (scroller) {
        let rect = null;
        try { rect = m.range.getClientRects()[0] || null; } catch (_) { rect = null; }
        if (rect) {
          if (typeof navReaderIntent === 'function') navReaderIntent(scroller);
          const sc = scroller.getBoundingClientRect();
          const max = Math.max(0, (Number(scroller.scrollHeight) || 0) - (Number(scroller.clientHeight) || 0));
          const want = Math.min(max, Math.max(0, (Number(scroller.scrollTop) || 0) + (rect.top - sc.top) - CONV_SEARCH_INSET));
          try {
            if (typeof scroller.scrollTo === 'function') scroller.scrollTo({ top: want, behavior: instant ? 'auto' : 'smooth' });
            else scroller.scrollTop = want;
          } catch (_) { scroller.scrollTop = want; }
        }
      }
      convPaintHighlights(st);
    }
    function convGoto(st, i) {
      const n = st.matches.length;
      if (!n) return;
      st.current = ((i % n) + n) % n;
      convUpdateCount(st);
      convScrollToMatch(st, st.current, false);
    }
    function convStep(st, dir) {
      if (!st.matches.length) return;
      convGoto(st, st.current + dir);
    }
    // 后台把「加载更早」翻到底，让计数尽量覆盖整段会话（对应方案 A 的「到顶自动加载更早」）。
    async function convLoadAllEarlier() {
      const contentEl = convSearchContent();
      const scroller = typeof navScroller === 'function' ? navScroller(contentEl) : null;
      let guard = 0;
      while (guard < CONV_SEARCH_MAX_PAGES) {
        const btn = typeof navLoadButton === 'function' ? navLoadButton(scroller, contentEl || document) : null;
        if (!btn || btn.disabled) break;
        guard += 1;
        // eslint-disable-next-line no-await-in-loop
        await new Promise((resolve) => {
          let done = false;
          let mo = null;
          const finish = () => {
            if (done) return;
            done = true;
            try { if (mo) mo.disconnect(); } catch (_) { /* 忽略 */ }
            resolve();
          };
          try {
            mo = new MutationObserver(() => setTimeout(finish, 90));
            mo.observe(contentEl || document.body, { childList: true, subtree: true });
          } catch (_) { /* 忽略 */ }
          const timer = setTimeout(finish, 6000);
          try { btn.click(); } catch (_) { clearTimeout(timer); finish(); }
        });
      }
      return guard;
    }
    function convRunQuery(st, query) {
      if (!convIsActive(st)) return; // 切走会话后，旧会话的异步重扫不得用当前可见会话内容
      st.query = String(query || '').trim();
      if (!st.query) {
        st.matches = [];
        st.current = -1;
        convUpdateCount(st);
        convPaintHighlights(st);
        return;
      }
      const contentEl = convSearchContent();
      st.matches = convCollectMatches(st.query, contentEl);
      st.current = st.matches.length ? 0 : -1;
      convUpdateCount(st);
      if (st.current >= 0) convScrollToMatch(st, st.current, true);
      convPaintHighlights(st);
      // 若还有更早历史，后台加载完再补扫，避免只搜到「已加载部分」的计数偏差
      const scroller = typeof navScroller === 'function' ? navScroller(contentEl) : null;
      const btn = typeof navLoadButton === 'function' ? navLoadButton(scroller, contentEl || document) : null;
      if (btn && !btn.disabled && !st.loading) {
        st.loading = true;
        convUpdateCount(st);
        const myQuery = st.query;
        convLoadAllEarlier().then(() => {
          if (!convIsActive(st) || !st.open || st.query !== myQuery) { st.loading = false; return; }
          st.matches = convCollectMatches(st.query, convSearchContent());
          if (st.current < 0 || st.current >= st.matches.length) st.current = st.matches.length ? 0 : -1;
          st.loading = false;
          convUpdateCount(st);
          if (st.current >= 0) convScrollToMatch(st, st.current, true);
          convPaintHighlights(st);
        });
      }
    }
    function convScheduleQuery(st) {
      if (st.debounce) clearTimeout(st.debounce);
      st.debounce = setTimeout(() => {
        st.debounce = 0;
        convRunQuery(st, st.input ? st.input.value : '');
      }, 160);
    }
    function convPositionPanel(st) {
      if (!st.panel) return;
      const vw = (typeof window !== 'undefined' && Number(window.innerWidth)) || 1280;
      const header = document.querySelector('header[data-window-drag]');
      let top = 84;
      if (header && typeof header.getBoundingClientRect === 'function') {
        top = Math.round(header.getBoundingClientRect().bottom + 8);
      }
      // 水平锚点改用「当前可见会话正文列」的右边界，而不是整窗 header：
      // 展开/收起右侧栏时正文列会变窄、窗口尺寸却不变，若按整窗 header 算，
      // 搜索条会钉死在整窗右上角、压到右侧栏上；按正文列算才能跟着会话走。
      // activeChatContent() 已排除镜像列/隐藏列，返回的就是主会话列。
      let right = null;
      const contentEl = convSearchContent();
      if (contentEl && typeof contentEl.getBoundingClientRect === 'function') {
        const cr = contentEl.getBoundingClientRect();
        if (cr.width > 0) right = Math.max(12, Math.round(vw - cr.right) + 12);
      }
      if (right == null) {
        // 兜底：正文列暂时取不到时退回原整窗 header 算法
        if (header && typeof header.getBoundingClientRect === 'function') {
          right = Math.max(12, Math.round(vw - header.getBoundingClientRect().right) + 24);
        } else {
          right = 24;
        }
      }
      st.panel.style.top = `${top}px`;
      st.panel.style.right = `${right}px`;
      st.panel.style.width = `${Math.max(240, Math.min(320, vw - 64))}px`;
    }
    function convBuildPanel(st) {
      const panel = document.createElement('div');
      panel.className = `${NS}-conv-search`;
      panel.setAttribute('role', 'search');
      panel.hidden = true;
      const ico = document.createElement('span');
      ico.className = `${NS}-conv-search-ico`;
      ico.innerHTML = CONV_SEARCH_ICON_SVG;
      const input = document.createElement('input');
      input.className = `${NS}-conv-search-input`;
      input.type = 'text';
      input.setAttribute('autocomplete', 'off');
      input.setAttribute('spellcheck', 'false');
      input.placeholder = t('convSearch.placeholder');
      const count = document.createElement('span');
      count.className = `${NS}-conv-search-count`;
      const mkBtn = (act, svg, label) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `${NS}-conv-search-btn`;
        b.dataset.act = act;
        b.setAttribute('aria-label', label);
        b.title = label;
        b.innerHTML = svg;
        return b;
      };
      const prev = mkBtn('prev', CONV_SEARCH_UP_SVG, t('convSearch.prev'));
      const next = mkBtn('next', CONV_SEARCH_DOWN_SVG, t('convSearch.next'));
      const close = mkBtn('close', CONV_SEARCH_CLOSE_SVG, t('convSearch.close'));
      panel.appendChild(ico);
      panel.appendChild(input);
      panel.appendChild(count);
      panel.appendChild(prev);
      panel.appendChild(next);
      panel.appendChild(close);
      panel.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { e.preventDefault(); convCloseSearch(st); }
        else if (e.key === 'Enter') { e.preventDefault(); convStep(st, e.shiftKey ? -1 : 1); }
      });
      input.addEventListener('input', () => convScheduleQuery(st));
      panel.addEventListener('click', (e) => {
        const b = e.target && e.target.closest ? e.target.closest(`.${NS}-conv-search-btn`) : null;
        if (!b) return;
        const act = b.dataset.act;
        if (act === 'prev') convStep(st, -1);
        else if (act === 'next') convStep(st, 1);
        else if (act === 'close') convCloseSearch(st);
      });
      st.panel = panel;
      st.input = input;
      st.countEl = count;
      document.body.appendChild(panel);
      return panel;
    }
    function convOnScroll(st) {
      if (!convIsActive(st) || !st.open || !st.matches.length) return;
      if (st.raf) return;
      const raf = typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame : (fn) => setTimeout(fn, 16);
      st.raf = raf(() => { st.raf = 0; convPaintHighlights(st); });
    }
    function convOnResize(st) {
      if (!convIsActive(st) || !st.open) return;
      convPositionPanel(st);
      convPaintHighlights(st);
    }
    function convOnMutate(st) {
      if (!convIsActive(st) || !st.open || !st.query) return;
      if (st.mo2) clearTimeout(st.mo2);
      st.mo2 = setTimeout(() => {
        st.mo2 = 0;
        if (!st.open || !st.query) return;
        st.matches = convCollectMatches(st.query, convSearchContent());
        if (st.current >= st.matches.length) st.current = st.matches.length ? st.matches.length - 1 : -1;
        convUpdateCount(st);
        convPaintHighlights(st);
      }, 250);
    }
    function convOpenSearch(sessionId) {
      if (!convSearchEnabled()) return;
      const st = convStateOf(sessionId);
      convActiveSessionId = st.sessionId;
      // 同一时刻只允许一个会话的面板可见：先把别的会话收起
      convSearchStates.forEach((other) => {
        if (other === st) return;
        if (other.panel) other.panel.hidden = true;
        if (other.hlLayer) other.hlLayer.style.display = 'none';
      });
      ensureConvSearchStyle();
      if (!st.panel || !st.panel.isConnected) convBuildPanel(st);
      st.open = true;
      st.panel.hidden = false;
      convPositionPanel(st);
      convSearchEnsureHlLayer(st);
      st.matches = [];
      st.current = -1;
      st.loading = false;
      st.query = '';
      if (st.input) st.input.value = '';
      convUpdateCount(st);
      convPaintHighlights(st);
      if (st.input) {
        try { st.input.focus({ preventScroll: true }); } catch (_) { try { st.input.focus(); } catch (__) { /* 忽略 */ } }
      }
      st.onScroll = () => convOnScroll(st);
      st.onResize = () => convOnResize(st);
      if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('scroll', st.onScroll, true);
        window.addEventListener('resize', st.onResize);
      }
      const ce = convSearchContent();
      if (ce && typeof MutationObserver !== 'undefined') {
        st.mo = new MutationObserver(() => convOnMutate(st));
        try { st.mo.observe(ce, { childList: true, subtree: true }); } catch (_) { /* 忽略 */ }
      }
      // 正文列尺寸变化（展开/收起右侧栏等布局变化，不会触发 window.resize）→ 重新贴位 + 重画高亮
      if (ce && typeof ResizeObserver !== 'undefined') {
        st.ro = new ResizeObserver(() => { if (convIsActive(st) && st.open) { convPositionPanel(st); convPaintHighlights(st); } });
        try { st.ro.observe(ce); } catch (_) { st.ro = null; }
      }
    }
    function convCloseSearch(st) {
      st.open = false;
      if (convActiveSessionId === st.sessionId) convActiveSessionId = null;
      if (st.debounce) { clearTimeout(st.debounce); st.debounce = 0; }
      if (st.mo2) { clearTimeout(st.mo2); st.mo2 = 0; }
      if (st.panel) st.panel.hidden = true;
      if (st.hlLayer) { st.hlLayer.textContent = ''; st.hlLayer.style.display = 'none'; }
      if (st.mo) { try { st.mo.disconnect(); } catch (_) { /* 忽略 */ } st.mo = null; }
      if (st.ro) { try { st.ro.disconnect(); } catch (_) { /* 忽略 */ } st.ro = null; }
      if (typeof window !== 'undefined' && window.removeEventListener && st.onScroll) {
        window.removeEventListener('scroll', st.onScroll, true);
        window.removeEventListener('resize', st.onResize);
      }
      st.onScroll = null;
      st.onResize = null;
      st.matches = [];
      st.current = -1;
      st.query = '';
      st.loading = false;
    }
    // 标题栏右上角（任务胶囊上方）的搜索图标；关闭功能时 render null。
    function ConvSearchButton({ sessionId } = {}) {
      const enabled = usePref(PREF_KEYS.convSearch, true);
      if (!enabled) return null;
      return h(
        'button',
        {
          type: 'button',
          className: `${NS}-conv-search-trigger`,
          'data-convsearch-btn': '1',
          'aria-label': t('convSearch.open'),
          title: t('convSearch.open'),
          onClick: () => convOpenSearch(sessionId),
        },
        h(IconSearch, { size: 16 }),
      );
    }
    // 会话切换隔离：只显示当前会话的搜索面板，其余会话的面板/高亮收起；
    // 切回时按该会话自己保存的 query 重扫当前可见会话内容，输入与开关状态都保留。
    function convSyncOnSessionChange() {
      if (typeof document === 'undefined') return;
      const active = viewSessionStore.value || null;
      convActiveSessionId = active || '__default__';
      convSearchStates.forEach((st) => {
        if (!st.panel) return;
        const show = !!active && st.open && st.sessionId === active;
        st.panel.hidden = !show;
        if (st.hlLayer) st.hlLayer.style.display = show && st.matches.length ? 'block' : 'none';
      });
      const cur = active ? convStateOf(active) : null;
      if (cur && cur.open && cur.panel) {
        convPositionPanel(cur);
        if (cur.query) convRunQuery(cur, cur.query);
        else convPaintHighlights(cur);
      }
    }
    function usePopover(align = 'left', hoverEnabled = false) {
      const [open, setOpen] = useState(false);
      const anchorRef = useRef(null);
      const popRef = useRef(null);
      // 额外触发器（如 📁 图标、宿主会话标题）：它们与主锚点共享同一个弹层，
      // 必须一起登记，否则 pointerdown 会把它们判成「外部点击」先关再开（闪烁）。
      const extraAnchors = useRef([]);

      // ---------- 悬浮自动展开（标题栏导航专用；开关关掉即完全不启用） ----------
      // 状态全放 ref：SessionMenu 的 crumb 委托只在 [navEnabled] 跑一次、捕获的是旧 pop，
      // 只有「只读 ref」的 stable 函数才不会因陈旧闭包出错。
      const openRef = useRef(false);
      const hoverRef = useRef({ openTimer: 0, closeTimer: 0, pinned: false, enabled: false });
      // 「安全区」= 用于判断鼠标移出后该不该关（含色板浮层）：撑着不关即可。
      const inSafeZoneRef = useRef(() => false);
      inSafeZoneRef.current = (node) => {
        if (!node || typeof node !== 'object' || !node.nodeType) return false;
        if (anchorRef.current && anchorRef.current.contains(node)) return true;
        if (popRef.current && popRef.current.contains(node)) return true;
        // 色板浮层同理：色板可能由别的包（rail/nav）提供，统一从 window 钩子读浮层节点。
        const tintPanelEl = (typeof window !== 'undefined' && window.__dshCockpitTintPanel)
          ? window.__dshCockpitTintPanel.current : null;
        if (tintPanelEl && tintPanelEl.contains(node)) return true;
        return extraAnchors.current.some((el) => el && el.contains(node));
      };
      // 「悬停开区」= 只认真正的触发器（锚点/额外触发器/菜单本体），**不含色板浮层**。
      // 色板是 portal 到 body 的独立浮层，随便滑进去绝不能算「在悬停触发器上」——
      // 否则鼠标一进色板（尤其从右键菜单点开的色板），工作区/会话下拉会一起自动弹出。
      const inHoverOpenRef = useRef(() => false);
      inHoverOpenRef.current = (node) => {
        if (!node || typeof node !== 'object' || !node.nodeType) return false;
        if (anchorRef.current && anchorRef.current.contains(node)) return true;
        if (popRef.current && popRef.current.contains(node)) return true;
        return extraAnchors.current.some((el) => el && el.contains(node));
      };
      const clearHoverTimers = () => {
        const s = hoverRef.current;
        if (s.openTimer) { clearTimeout(s.openTimer); s.openTimer = 0; }
        if (s.closeTimer) { clearTimeout(s.closeTimer); s.closeTimer = 0; }
      };
      // toggle 用 ref 包一层：给只跑一次的 crumb 委托调用，永远读到最新状态。
      // 语义：hover 临时展开 → 点击=固定（不误关）；未开 → 点击=固定打开；固定中再点=关。
      const toggleRef = useRef(() => {});
      toggleRef.current = () => {
        const s = hoverRef.current;
        clearHoverTimers();
        if (openRef.current) {
          if (s.pinned) {
            s.pinned = false;
            openRef.current = false;
            setOpen(false);
          } else {
            s.pinned = true; // 悬浮刚自动打开的菜单不因这一下点击被关掉
          }
        } else {
          s.pinned = true;
          openRef.current = true;
          setOpen(true);
        }
      };

      useEffect(() => {
        if (!open) return;
        const onDown = (e) => {
          const a = anchorRef.current;
          const p = popRef.current;
          if (a && a.contains(e.target)) return; // 点主锚点交给 toggle
          if (extraAnchors.current.some((el) => el && el.contains(e.target))) return; // 点其它触发器同理
          if (p && p.contains(e.target)) return; // 点菜单内部不关
          // 色板浮层同理（跨包：从 window 钩子读浮层节点）
          const tintPanelEl2 = (typeof window !== 'undefined' && window.__dshCockpitTintPanel)
            ? window.__dshCockpitTintPanel.current : null;
          if (tintPanelEl2 && tintPanelEl2.contains(e.target)) return;
          setOpen(false);
        };
        const onKey = (e) => {
          if (e.key === 'Escape') setOpen(false);
        };
        document.addEventListener('pointerdown', onDown, true);
        document.addEventListener('keydown', onKey);
        return () => {
          document.removeEventListener('pointerdown', onDown, true);
          document.removeEventListener('keydown', onKey);
        };
      }, [open]);

      // open 变化时同步镜像：定时器回调和 document 委托都要读「当前」开合状态。
      useEffect(() => { openRef.current = open; }, [open]);

      // 任意途径关闭（Esc / 点别处 / 选中菜单项）→ 复位 pinned + 清定时器。
      useEffect(() => {
        if (open) return;
        const s = hoverRef.current;
        s.pinned = false;
        clearHoverTimers();
      }, [open]);

      // document 捕获阶段委托 mouseover/mouseout：把「主锚点 + 额外锚点（宿主 crumb）
      // + 浮层本体」算作同一安全区。浮层 portal 到 body、与按钮隔 6px，逐元素
      // onMouseEnter/Leave 跨不过缝隙；委托 + 120/200ms 延时能顺畅移进菜单点选。
      useEffect(() => {
        const s = hoverRef.current;
        s.enabled = hoverEnabled;
        if (!hoverEnabled) {
          clearHoverTimers();
          // 关掉开关 = 回到纯点击：临时展开的收起，手动固定的不动
          if (openRef.current && !s.pinned) {
            openRef.current = false;
            setOpen(false);
          }
          return undefined;
        }
        const keepSafe = () => {
          if (s.closeTimer) { clearTimeout(s.closeTimer); s.closeTimer = 0; }
        };
        const enterSafe = () => {
          if (!s.enabled) return;
          keepSafe();
          if (!openRef.current && !s.pinned && !s.openTimer) {
            s.openTimer = setTimeout(() => {
              s.openTimer = 0;
              if (s.enabled && !openRef.current && !s.pinned) {
                openRef.current = true;
                setOpen(true);
              }
            }, 120);
          }
        };
        const leaveSafe = () => {
          if (s.openTimer) { clearTimeout(s.openTimer); s.openTimer = 0; }
          if (openRef.current && !s.pinned && !s.closeTimer) {
            s.closeTimer = setTimeout(() => {
              s.closeTimer = 0;
              if (openRef.current && !s.pinned) {
                openRef.current = false;
                setOpen(false);
              }
            }, 200);
          }
        };
        const onOver = (e) => {
          if (inHoverOpenRef.current(e.target)) { enterSafe(); return; }
          // 滑进色板浮层：只「取消待关闭」把菜单撑住，绝不据此新开菜单。
          const tintPanelEl3 = (typeof window !== 'undefined' && window.__dshCockpitTintPanel)
            ? window.__dshCockpitTintPanel.current : null;
          if (s.enabled && tintPanelEl3 && tintPanelEl3.contains(e.target)) keepSafe();
        };
        const onOut = (e) => {
          if (!inSafeZoneRef.current(e.target)) return;
          if (inSafeZoneRef.current(e.relatedTarget)) return; // 安全区内部移动不算离开
          leaveSafe();
        };
        document.addEventListener('mouseover', onOver, true);
        document.addEventListener('mouseout', onOut, true);
        return () => {
          document.removeEventListener('mouseover', onOver, true);
          document.removeEventListener('mouseout', onOut, true);
          clearHoverTimers();
        };
      }, [hoverEnabled]);

      const popStyle = {};
      if (open && anchorRef.current) {
        const rect = anchorRef.current.getBoundingClientRect();
        popStyle.top = rect.bottom + 6;
        // 用 clientWidth（不含经典滚动条占位），与 rect 的布局坐标同一套
        const vw = document.documentElement.clientWidth || window.innerWidth || 1024;
        const minW = Math.min(260, vw - 16);
        const maxW = Math.min(360, vw - 16);
        if (align === 'right') {
          // 会话菜单：优先「左缘对齐会话标题开头」，标题不够长时退回「右缘对齐图标」
          const header = anchorRef.current?.closest('header[data-window-drag]');
          const crumb = header?.querySelector('[class*="crumbCurrent"]');
          const titleLeft = crumb?.getBoundingClientRect().left ?? null;
          if (titleLeft != null && titleLeft + maxW <= rect.right) {
            popStyle.left = Math.max(8, titleLeft);
          } else if (rect.right - minW >= 8) {
            popStyle.right = Math.max(8, vw - rect.right);
          } else {
            popStyle.left = Math.max(8, Math.min(rect.left, vw - 8 - minW));
          }
        } else {
          // 左对齐向右展开，并钳住右缘（窄视口时不越界）。
          // +8：我们的按钮是 8px 左内距 + 负 margin，弹层要跟图标左缘对齐而不是按钮盒子左缘。
          popStyle.left = Math.max(8, Math.min(rect.left + 8, vw - 8 - minW));
        }
      }

      return { open, setOpen, anchorRef, popRef, popStyle, extraAnchors, toggle: (...a) => toggleRef.current(...a) };
    }
    /**
     * @param {object} p
     * @param {string} p.title 菜单标题
     * @param {Array} p.rows {key, main, sub, current, live, onSelect}
     */
    /**
     * @param {object} p
     * @param {object} p.pop usePopover() 的结果
     * @param {string} p.title 菜单标题
     * @param {Array} p.rows 列表项 {key, main, sub, current, live, onSelect}
     * @param {Array} p.actions 底部操作项（列表为空时也保留；没有列表项就不画分隔线）
     * @param {string} p.emptyText 列表为空时的文案
     * @param {boolean} p.loading 加载中
     * @param {string} p.variant 尺寸变体（session / extras），决定最小宽度
     */
    // 会话下拉每行最左的状态标识，规则与宿主左栏 StateDot 对齐：
    // 等待审批/计划评审/待回答→黄点；运行中→旋转动画；完成未读→绿点；空闲→不画图标，仅留等宽占位
    function SessionStatusMark({ state }) {
      if (state === 'ongoing') {
        return h('span', { className: `${NS}-row-status` }, h(IconSpinner, { size: 14, className: `${NS}-row-spin` }));
      }
      if (state === 'warning' || state === 'done') {
        return h('span', { className: `${NS}-row-status` }, h('span', { className: `${NS}-dot`, 'data-state': state }));
      }
      // idle：与宿主左栏一致不画状态图标（宿主 showStatus = state !== 'idle'），
      // 只返回等宽空占位保持行首对齐；status 仍保留 'idle' 这个 truthy 值，避免误触发 Menu 尾部指示分支
      return h('span', { className: `${NS}-row-status` });
    }
    function Menu({ pop, title, rows, actions, emptyText, loading, variant }) {
      // 文案守卫：下拉是玻璃浮层，打开后按真实背衬选墨（data-cx-pop）；同时挂进全局 800ms/scroll 调度兜底。
      useLayoutEffect(() => {
        if (!pop.open) return undefined;
        const el = pop.popRef && pop.popRef.current;
        if (!el) return undefined;
        try { refreshPopContrast(el); } catch (e) { /* ignore */ }
        let raf = 0;
        if (typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(() => { try { refreshPopContrast(el); } catch (e) { /* ignore */ } });
        return () => { if (raf) cancelAnimationFrame(raf); };
      });
      if (!pop.open) return null;
      const renderRow = (row) => {
        if (row.divider) {
          return h('div', { key: row.key, className: `${NS}-row-divider`, role: 'separator' });
        }
        // 会话底色：色值走行内 CSS 变量（动态色不能进 STYLE_TEXT）。
        // 工作区行与底部操作项没有 tintSessionId → 不染色、不出现「⋯」。
        const tint = row.tintEnabled ? tintCss(row.tint) : null;
        // m03255：下拉同步左栏 9edaf4a 定稿形态——::before 伪元素圆角染色块，
        // 所有行（含当前会话）两侧铺满到边、圆角；当前会话仅加粗，不再停到时间前。
        const cls = `${NS}-row-wrap${row.current ? ` ${NS}-row-current` : ''}${tint ? ` ${NS}-row-tinted${row.current ? ` ${NS}-row-tinted-current` : ''}` : ''}`;
        return h(
          'div',
          {
            key: row.key,
            className: cls,
            style: tint ? { '--dsh-cockpit-tint': tint } : undefined,
          },
          h(
            'button',
            {
              className: `${NS}-row`,
              role: 'menuitem',
              onClick: () => {
                pop.setOpen(false);
                row.onSelect();
              },
            },
            row.status
              ? h(SessionStatusMark, { state: row.status })
              : row.icon
                ? h(row.icon, row.iconProps)
                : null,
            h('span', { className: `${NS}-row-text` },
              h('span', { className: `${NS}-row-main` }, row.main),
              row.sub ? h('span', { className: `${NS}-row-sub` }, row.sub) : null,
            ),
            // 主会话行：并排列数徽标（与左侧栏同款「双列+数量」）
            row.mirrorCount ? mirrorBadgeH(row.mirrorCount) : null,
            row.time ? h('span', { className: `${NS}-row-time` }, row.time) : null,
            // 进行中：旋转 loading 圆圈（会话行已在最左统一表示状态，这里不再重复）
            !row.status && row.live && !row.current
              ? h(IconSpinner, { size: 14, className: `${NS}-row-spin` })
              : null,
            !row.status && row.current ? h(IconCheck) : null,
          ),
          row.tintSessionId && row.tintEnabled
            ? h(
                'button',
                {
                  type: 'button',
                  className: `${NS}-row-tint-btn`,
                  'aria-label': t('tint.set'),
                  title: t('tint.set'),
                  // 色板交互统一走 window 钩子（方案 C：色板实现属 rail/nav，本菜单可能独立安装）
                  onMouseEnter: (e) => { try { window.__dshCockpitTintHover?.open(row.tintSessionId, e.currentTarget); } catch (_) { /* 无色板 */ } },
                  onMouseLeave: () => { try { window.__dshCockpitTintHover?.close(); } catch (_) { /* 无色板 */ } },
                  onClick: (e) => {
                    try { window.__dshCockpitTintHover?.openNow(row.tintSessionId, e.currentTarget); } catch (_) { /* 无色板 */ }
                    e.preventDefault();
                    e.stopPropagation();
                  },
                },
                h(IconTint, { size: 14 }),
              )
            : null,
        );
      };
      const actionRows = actions ?? [];
      // 浮层挂到 body：宿主标题栏是 containment 容器，内部 fixed 定位的包含块会被它劫持
      return portal(
        h(
          'div',
          {
            className: variant ? `${NS}-pop ${NS}-pop-${variant}` : `${NS}-pop`,
            style: pop.popStyle,
            ref: pop.popRef,
            role: 'menu',
          },
          h('div', { className: `${NS}-pop-title` }, title),
          loading
            ? h('div', { className: `${NS}-empty` }, t('menu.loading'))
            : h(
                'div',
                { className: `${NS}-pop-list` },
                rows.length === 0 && actionRows.length === 0
                  ? h('div', { className: `${NS}-empty` }, emptyText)
                  : null,
                rows.map(renderRow),
                // 底部操作项：有列表项才加分隔线（避免空列表时留一条悬空线）
                rows.length > 0 && actionRows.length > 0
                  ? h('div', { key: '__div', className: `${NS}-row-divider`, role: 'separator' })
                  : null,
                actionRows.map(renderRow),
              ),
        ),
        typeof document !== 'undefined' ? document.body : null,
      );
    }
    function buildSessionRows({ ctx, wsSnap, sessSnap, data, wsId, currentId, official, statuses }) {
      let rows = [];
      const now = Date.now();
      // 会话底色：读一次色号表/总开关；组件订阅 prefs，写入后本函数重跑、行内 inline 色即时刷新。
      const tintEnabled = readBoolPref(PREF_KEYS.sessionTint, true) && readBoolPref(PREF_KEYS.navTint, true);
      const tintMap = readTintMap();
      // 会话并排：子会话行藏掉、只在主会话行显示「双列+数量」徽标（与左侧栏同一套语义）。
      const mirrorIdx = mirrorLayoutIndex();
      // 并排组聚合运行态：主会话行在「自身 idle、但并排组内任一会话运行中」时也显示转圈。
      const runningOfSession = (id) => {
        if (!id) return false;
        if (statuses && typeof statuses.get === 'function') {
          const st = statuses.get(id);
          if (st) return st.running === true;
        }
        if (sessSnap && sessSnap.byId && sessSnap.byId[id]) return sessSnap.byId[id].running === true;
        if (data && Array.isArray(data.sessions)) {
          const s = data.sessions.find((x) => x && x.id === id);
          if (s) return s.live === true;
        }
        return false;
      };
      const groupHasRunning = (ownerId) => {
        const members = mirrorIdx.counts.get(ownerId);
        if (!members || !members.size) return false;
        if (runningOfSession(ownerId)) return true;
        for (const mid of members) if (runningOfSession(mid)) return true;
        return false;
      };
      // 每行最左状态：等待审批/计划评审/待回答→warning；运行中→ongoing；完成未读→done；其余→idle。
      // 优先级与宿主 sessionStatuses 一致（pending > running > completed > idle）。
      const stateOf = (st, running) => {
        const kind = st && st.pendingInteraction && st.pendingInteraction.kind;
        if (kind === 'approval' || kind === 'plan-review' || kind === 'question') return 'warning';
        if (running) return 'ongoing';
        if (st && st.completionUnread === true) return 'done';
        return 'idle';
      };
      let loading = false;
      let targetWsId = wsId ?? null;
      // 官方分支需要「当前会话」或「目标工作区」二者之一，否则回落 host 半（与原逻辑一致）
      if (official && (currentId || targetWsId)) {
        const items = wsSnap.items ?? [];
        const byId = (sessSnap && sessSnap.byId) || {};
        const ids = (sessSnap && sessSnap.ids) || [];
        const pinned = new Set(wsSnap.pinnedSessionIds ?? []);
        const archived = new Set(wsSnap.archivedSessionIds ?? []);
        const visible = (s) => {
          if (!s || s.origin === 'subagent') return false;
          if (s.blank && s.id !== currentId) return false;
          return !archived.has(s.id);
        };
        const ws =
          (targetWsId && items.find((w) => (w.workspaceId ?? w.id) === targetWsId)) ||
          (currentId && items.find((w) => Array.isArray(w.sessionIds) && w.sessionIds.includes(currentId)));
        if (ws) targetWsId = ws.workspaceId ?? ws.id;
        let members;
        // 被并排出去的子会话行不显示（当前正待着的会话除外），只留主会话 + 徽标。
        const keepMember = (s) => !(s && mirrorIdx.hidden.has(s.id) && s.id !== currentId);
        if (ws) {
          members = (ws.sessionIds ?? []).map((id) => byId[id]).filter(visible).filter(keepMember);
        } else {
          const accounted = new Set();
          for (const w of items) for (const id of (w.sessionIds ?? [])) accounted.add(id);
          members = ids.map((id) => byId[id])
            .filter((s) => s && !accounted.has(s.id) && visible(s) && keepMember(s))
            .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
        }
        const placeholders = [];
        const leading = [];
        const rest = [];
        for (const s of members) {
          if (s.blank) placeholders.push(s);
          else if (pinned.has(s.id)) leading.push(s);
          else rest.push(s);
        }
        // 侧栏实测顺序=最近活动倒序（新→旧），分区：blank 占位最前→pinned→普通，各段内按 recency
        const byRecency = (a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0);
        leading.sort(byRecency);
        rest.sort(byRecency);
        members = [...placeholders, ...leading, ...rest];
        rows = members.map((s) => {
          const st = statuses && statuses.get ? statuses.get(s.id) : null;
          const running = st ? st.running === true : s.running === true;
          const ownState = stateOf(st, running);
          // 并排组内有任一会话运行中 → 行首转圈（自身 warning 优先保留黄点）。
          const status = ownState !== 'warning' && groupHasRunning(s.id) ? 'ongoing' : ownState;
          return {
            key: s.id,
            main: s.blank ? t('session.new') : (s.displayTitle || s.title || '').trim() || t('session.untitled'),
            sub: '',
            current: s.id === currentId,
            live: running,
            status,
            time: timeLabel(s.updatedAt, now),
            // 主会话若名下还有被并排的子会话：画徽标（数量含主会话自身）。
            mirrorCount: mirrorIdx.counts.has(s.id) ? mirrorIdx.counts.get(s.id).size + 1 : 0,
            onSelect: () => openSession(ctx, s.id),
            tintSessionId: s.id,
            tint: tintEnabled ? (tintMap[s.id] || null) : null,
            tintEnabled,
          };
        });
      } else {
        // 回落：host 半 face.map()（结构 {workspaces:[{id,title,path,sessionIds}],sessions:[...]}）
        const fallbackWsId = targetWsId ?? findWorkspaceIdOfSession(data, currentId);
        targetWsId = fallbackWsId ?? null;
        const ws = (data?.workspaces ?? []).find((w) => w.id === fallbackWsId);
        const inWs = new Set(ws?.sessionIds ?? []);
        rows = (data?.sessions ?? [])
          .filter((s) => s.id && inWs.has(s.id) && !(mirrorIdx.hidden.has(s.id) && s.id !== currentId))
          .map((s) => ({
            key: s.id,
            main: s.title || basename(s.cwd) || s.id.slice(0, 8),
            sub: s.cwd || '',
            current: s.id === currentId,
            live: s.live === true,
            status: groupHasRunning(s.id) ? 'ongoing' : stateOf(null, s.live === true),
            time: timeLabel(s.updatedAt, now),
            mirrorCount: mirrorIdx.counts.has(s.id) ? mirrorIdx.counts.get(s.id).size + 1 : 0,
            onSelect: () => openSession(ctx, s.id),
            tintSessionId: s.id,
            tint: tintEnabled ? (tintMap[s.id] || null) : null,
            tintEnabled,
          }));
        loading = !data && store.loading;
      }
      return { rows, loading, wsId: targetWsId };
    }
    const searchOverlayStore = {
      seq: 0,
      state: null, // null | {mode, seq}
      listeners: new Set(),
      notify() {
        for (const fn of this.listeners) {
          try {
            fn();
          } catch (e) {
            console.warn(LOG, 'searchOverlay listener failed:', e?.message ?? e);
          }
        }
      },
      openMode(mode) {
        this.seq += 1;
        this.state = { mode, seq: this.seq };
        this.notify();
      },
      close() {
        if (!this.state) return;
        this.state = null;
        this.notify();
      },
      subscribe(fn) {
        this.listeners.add(fn);
        fn(); // 立即回放当前值（viewSessionStore 同款约定）
        return () => {
          this.listeners.delete(fn);
        };
      },
    };
    const inputActionsMap = new Map(),
      // 跨包显式钩子（方案 C）：nav 包的 navReplaceComposerText 要读这个表，
      // 但它归 search 包，各包 factory 不共享作用域 —— 统一挂到 window。
      _inputActionsHookReady = (() => { try { window.__dshCockpitInputActions = inputActionsMap; } catch (_) { /* 非浏览器环境 */ } })();
    function stashInputActions(sessionId, inputActions) {
      if (!sessionId || !inputActions || typeof inputActions.insertText !== 'function') return undefined;
      inputActionsMap.set(sessionId, inputActions);
      return () => {
        if (inputActionsMap.get(sessionId) === inputActions) inputActionsMap.delete(sessionId);
      };
    }
    function referenceTextFor(path, isFolder) {
      let p = String(path ?? '');
      if (!p) return '';
      if (isFolder && !p.endsWith('/')) p += '/';
      return /\s/.test(p) ? `@"${p}"` : `@${p}`;
    }
    function insertReferenceQuote(sessionId, refText, quoteText) {
      if (!sessionId) {
        console.warn(LOG, 'reference insert: no session');
        return false;
      }
      const actions = inputActionsMap.get(sessionId);
      const usable =
        actions &&
        typeof actions.insertText === 'function' &&
        typeof actions.captureInsertion === 'function' &&
        typeof actions.insertQuote === 'function';
      if (!usable) {
        // boot 直开的会话视图宿主 inputHub shell 未就绪，session-scope slot props 不带
        // inputActions（adopted 视图才有）→ 兜底直接往可见 composer 插纯文本，
        // 引用块用 '> ' 前缀模拟（官方 QuoteNode 芯片只有 actions 路径能出）。
        const ed = document.querySelector('[data-conversation-region="composer"] [contenteditable="true"]');
        if (!ed) {
          console.warn(LOG, 'reference insert: inputActions unavailable for', sessionId);
          return false;
        }
        try {
          ed.focus();
          // 显式把光标放到编辑器末尾再插（headless/无既有选区时 focus() 不保证有 caret）
          const sel = window.getSelection();
          const range = document.createRange();
          range.selectNodeContents(ed);
          range.collapse(false);
          sel.removeAllRanges();
          sel.addRange(range);
          const lines = [];
          if (typeof refText === 'string' && refText) lines.push(refText);
          if (typeof quoteText === 'string' && quoteText.trim() !== '') {
            lines.push(...quoteText.split('\n').map((l) => (l ? `> ${l}` : '>')));
          }
          const text = `${lines.join('\n')}\n`;
          if (!lines.length) return true;
          if (!document.execCommand('insertText', false, text)) {
            // React 受控 contenteditable 上 execCommand 可能静默失败：直接改 DOM + 派发
            // input 事件让宿主 onInput 收割当前文本（contenteditable 无受控 value，不回滚）。
            ed.textContent += text;
            ed.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
          }
          return true;
        } catch (e) {
          console.warn(LOG, 'reference insert (fallback) failed:', e?.message ?? e);
          return false;
        }
      }
      try {
        if (typeof refText === 'string' && refText) {
          const span = actions.captureInsertion();
          actions.insertText(refText + '\n', span);
        }
        if (typeof quoteText === 'string' && quoteText.trim() !== '') {
          actions.insertQuote(quoteText);
        }
        return true;
      } catch (e) {
        console.warn(LOG, 'reference insert failed:', e?.message ?? e);
        return false;
      }
    }
    function resolveSearchRoot(wsSnap, sessSnap, data, sessionId) {
      if (wsSnap && wsSnap.phase === 'ready') {
        const wsId =
          owningWorkspaceId(wsSnap.items, sessionId) ?? recentWorkspaceIdOf(wsSnap.items, sessSnap && sessSnap.byId);
        const hit = (wsSnap.items ?? []).find((w) => w.workspaceId === wsId);
        if (hit && typeof hit.path === 'string' && hit.path) return hit.path;
      }
      if (data && data.ok) {
        const wsId2 = findWorkspaceIdOfSession(data, sessionId);
        const hit2 = (data.workspaces ?? []).find((w) => w.id === wsId2);
        if (hit2 && typeof hit2.path === 'string' && hit2.path) return hit2.path;
        const srow = (data.sessions ?? []).find((s) => s && s.id === sessionId);
        if (srow && typeof srow.cwd === 'string' && srow.cwd) return srow.cwd;
      }
      return null;
    }
    function encodeAddressSegment(s) {
      return encodeURIComponent(s).replace(/%3A/gi, ':');
    }
    function fileAddressFor(sessionId, path) {
      const segs = String(path)
        .split('/')
        .filter(Boolean)
        .map(encodeAddressSegment)
        .join('/');
      return `dsh-resource://file/session/${sessionId}/${segs}`;
    }
    function openInPreview(ctx, sessionId, path, line) {
      try {
        // 跨包显式钩子（方案 C）：sidebarRightSvc 归 nav 包（feat/10 注册），本包独立安装时从 window 读。
        const sb = readService(ctx, 'sidebarRight') || sidebarRightSvc
          || (typeof window !== 'undefined' ? window.__dshCockpitSidebarRight : null);
        if (!sb || typeof sb.openResource !== 'function') {
          console.warn(LOG, 'sidebarRight unavailable — cannot open preview');
          return false;
        }
        const address = fileAddressFor(sessionId, path);
        sb.openResource(address, line ? { params: { line } } : undefined);
        return true;
      } catch (e) {
        console.warn(LOG, 'open preview failed:', e?.message ?? e);
        return false;
      }
    }
    function currentPreviewPath(ctx, sessionId) {
      try {
        const sb = readService(ctx, 'sidebarRight') || sidebarRightSvc
          || (typeof window !== 'undefined' ? window.__dshCockpitSidebarRight : null);
        if (sb && typeof sb.tabsIn === 'function') {
          const tabs = sb.tabsIn(sessionId) ?? [];
          const prefix = `dsh-resource://file/session/${sessionId}/`;
          for (const tab of tabs) {
            // TabRecord 的资源地址在 contentId（mirror 同款），address 字段不存在
            const address = tab && (typeof tab.contentId === 'string' ? tab.contentId : tab.address);
            if (typeof address === 'string' && address.startsWith(prefix)) {
              const raw = address.slice(prefix.length);
              return raw
                .split('/')
                .filter(Boolean)
                .map((s) => {
                  try {
                    return decodeURIComponent(s);
                  } catch {
                    return s;
                  }
                })
                .join('/');
            }
          }
        }
      } catch (e) {
        console.warn(LOG, 'current preview path failed:', e?.message ?? e);
      }
      return null;
    }
    function setupSearchShortcuts(ctx) {
      const shortcuts = readService(ctx, 'shortcuts');
      if (!shortcuts || typeof shortcuts.register !== 'function') {
        console.warn(LOG, 'shortcuts service unavailable — Ctrl+H / 双击 Shift 不可用');
        return;
      }
      // Ctrl+Shift+F（IDEA Find in Files 的真正默认键）。Ctrl+H 被宿主 shortcuts
      // 服务列为保留键（linux/windows 下 primary+KeyH 一律抛 Reserved shortcut），
      // 注册不了；web:linux 的合法键白名单又只有 /、Ctrl+,、Ctrl+Shift+. 三个，
      // 干脆不预置，用户可在快捷键设置页手动绑定（手动绑定不受 reserved 限制）。
      const contentDefaults = {
        // web 端 KeyF 的 primary+shift / primary+alt 都被官方 session.fork 占用；
        // web:linux 更严：合法键白名单只有 Slash/Comma/Period 三个组合，其中 Slash
        // 被 shortcuts.open（Ctrl+/）占死，Comma/Period 无占用 → 用 Ctrl+Shift+,
        // （用户可在快捷键设置页改绑任意键，手动绑定不受 reserved 限制）。
        // desktop 端无冲突，维持 IDEA 原味 Ctrl/Cmd+Shift+F。
        'web:linux': { code: 'Comma', modifiers: ['primary', 'shift'] },
        'web:windows': { code: 'KeyP', modifiers: ['primary', 'shift'] },
        'web:macos': { code: 'KeyP', modifiers: ['primary', 'shift'] },
        'desktop:linux': { code: 'KeyF', modifiers: ['primary', 'shift'] },
        'desktop:windows': { code: 'KeyF', modifiers: ['primary', 'shift'] },
        'desktop:macos': { code: 'KeyF', modifiers: ['primary', 'shift'] },
      };
      try {
        const dispose = shortcuts.register({
          id: `${NS}.search.content`,
          label: () => t('search.cmd.content'),
          aliases: [],
          defaults: contentDefaults,
          // web:linux 默认键是 Ctrl+/：regions 必须排除 editable，否则在输入框里
          // 打 "/" 会被劫持成开浮层（Ctrl+Shift+F/P 不受此限，但 regions 是命令级）。
          regions: ['page'],
          modals: [],
          resolve: () => {
            if (!readBoolPref(PREF_KEYS.searchContent, true)) return { status: 'pass' };
            return { status: 'handled', run: () => searchOverlayStore.openMode('content') };
          },
        });
        ctx.effect(() => dispose, 'dsh-cockpit: content search shortcut');
      } catch (e) {
        console.warn(LOG, 'register content search shortcut failed:', e?.message ?? e);
      }

      // 双击 Shift：顺序按键走普通命令注册匹配不上，用 observeFixedInput 本地检测。
      // 判据：两次 ShiftDown、无其它修饰键、非 repeat、间隔 ≤350ms；第二次 consume()。
      // （不再 registerFixed：合法 code 表只收 Key*/Digit*/F 键，ShiftLeft 直接抛
      //  Unsupported shortcut code；fixed 挂不上只影响设置页展示，检测不受影响。）
      let lastShiftAt = 0;
      const isShiftOnly = (g) =>
        (g.code === 'ShiftLeft' || g.code === 'ShiftRight') && !g.control && !g.alt && !g.meta;
      try {
        const disposeListen = shortcuts.observeFixedInput((input) => {
          if (input.type !== 'keydown') {
            lastShiftAt = 0; // reset：焦点切换/输入法 → 序列作废
            return;
          }
          const g = input.gesture;
          if (!isShiftOnly(g) || g.repeat || g.composing || g.defaultPrevented) {
            lastShiftAt = 0;
            return;
          }
          const now = Date.now();
          if (lastShiftAt && now - lastShiftAt <= 350) {
            lastShiftAt = 0;
            if (!readBoolPref(PREF_KEYS.searchNames, true)) return;
            input.consume();
            searchOverlayStore.openMode('names');
          } else {
            lastShiftAt = now;
          }
        });
        ctx.effect(() => disposeListen, 'dsh-cockpit: double-shift detector');
      } catch (e) {
        console.warn(LOG, 'observe fixed input failed:', e?.message ?? e);
      }
    }
    function setupContextMenus(ctx) {
      const menus = readService(ctx, 'contextMenus');
      if (!menus || typeof menus.register !== 'function') {
        console.warn(LOG, 'contextMenus service unavailable — 右键引用不可用');
        return;
      }
      // 菜单项图标：contextMenu.icon 是 root-scope keyed slot（官方 workspace 菜单同款机制），
      // action.icon 只带 key，keyed slot 里登记 key → 图标组件的映射。
      try {
        const disposeIcons = ctx.slots.inject('contextMenu.icon', function* () {
          yield ctx.slots.register({ name: 'contextMenu.icon', key: `${NS}-quote-file` }, IconQuoteFile);
          yield ctx.slots.register({ name: 'contextMenu.icon', key: `${NS}-quote-folder` }, IconQuoteFolder);
        });
        ctx.effect(() => disposeIcons, 'dsh-cockpit: quote menu icons');
      } catch (e) {
        console.warn(LOG, 'quote menu icons failed:', e?.message ?? e);
      }
      try {
        const disposeFile = menus.register({
          id: `${NS}-quote-file`,
          target: 'file',
          order: 500,
          resolve: (target) => {
            const path = target && target.path;
            if (typeof path !== 'string' || path === '') return [];
            return [
              {
                id: `${NS}-quote-file-insert`,
                label: t('quote.file'),
                icon: { key: `${NS}-quote-file` },
                run: () => {
                  insertReferenceQuote(target.sessionId, referenceTextFor(path, false), null);
                },
              },
            ];
          },
        });
        ctx.effect(() => disposeFile, 'dsh-cockpit: file reference menu');
      } catch (e) {
        console.warn(LOG, 'file reference menu failed:', e?.message ?? e);
      }
      try {
        const disposeDir = menus.register({
          id: `${NS}-quote-folder`,
          target: 'directory',
          order: 500,
          resolve: (target) => {
            const path = target && target.path;
            if (typeof path !== 'string' || path === '') return [];
            return [
              {
                id: `${NS}-quote-folder-insert`,
                label: t('quote.folder'),
                icon: { key: `${NS}-quote-folder` },
                run: () => {
                  insertReferenceQuote(target.sessionId, referenceTextFor(path, true), null);
                },
              },
            ];
          },
        });
        ctx.effect(() => disposeDir, 'dsh-cockpit: folder reference menu');
      } catch (e) {
        console.warn(LOG, 'folder reference menu failed:', e?.message ?? e);
      }
    }
