    // ---------- 7. 会话内搜索（右上角任务胶囊上方入口：全文匹配 + 计数 + 黄色高亮跳转） ----------
    // 只匹配用户/助手可见消息（data-chat-flow-kind = user / assistant-step），不扫工具调用与思考过程。
    // 高亮画在 body 上的叠加层（Range.getClientRects → 固定定位色块），绝不往正文 React DOM 插节点。
    const CONV_SEARCH_STYLE_ID = `${NS}-conv-search-style`;
    const CONV_SEARCH_INSET = 24; // 跳转后命中行距滚动视口顶部留白（与导航箭头一致）
    const CONV_SEARCH_MAX_PAGES = 60; // 后台「加载更早」最多翻多少页，防超长会话无限翻页
    const CONV_SEARCH_MAX_HL = 1500; // 单次最多生成的高亮匹配，防超长会话把页面拖垮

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
    const convSearchStates = new Map(); // sessionId -> state
    let convActiveSessionId = null; // 当前搜索面板归属的会话（异步回调据此防串）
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

    function convToggleSearch(sessionId) {
      const st = convStateOf(sessionId);
      if (st.open) convCloseSearch(st); else convOpenSearch(sessionId);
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
    // 关闭功能时把已打开的浮层一起收起
    prefListeners.add((key) => {
      if (key && key !== PREF_KEYS.convSearch) return;
      if (!convSearchEnabled()) convSearchStates.forEach((st) => { if (st.open) convCloseSearch(st); });
    });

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
    // 会话切换订阅在 registerSlots(ctx, ...) 内注册（那里才有 ctx）；见 conv-search slot 之后。
    // 首屏就把样式注入 head：否则图标在「第一次点开前」是浏览器默认按钮样式（带方框，很丑），
    // 点开时才 ensureConvSearchStyle 才变正常——正是用户反馈的「默认下好丑，点击后正常」。
    ensureConvSearchStyle();

    // 色板是 portal 到 body 的二级浮层：把它登记成「弹层内部」，否则 usePopover 的
    // document 捕获阶段 pointerdown 会把点色板判成外部点击，先把会话菜单关掉。
    const tintPanelNode = { current: null };
    const tintPickerStore = {
      value: null, // { sessionId, rect }
      listeners: new Set(),
      open(v) { this.value = v; for (const fn of this.listeners) fn(); },
      close() { if (!this.value) return; this.value = null; for (const fn of this.listeners) fn(); },
      subscribe(fn) { this.listeners.add(fn); fn(); return () => { this.listeners.delete(fn); }; },
    },
      // 跨包显式钩子（方案 C）：色板 store 与触发点（rail 悬浮水滴 / nav 右键菜单项 / 下拉菜单行内按钮）
      // 可能分属不同包。挂到 window 让任何包都能开/关同一块色板、判同一个浮层节点，
      // 不再各自持有一份互不相通的 tintHoverMode / tintPanelNode。
      // 函数声明会提升，这里引用后面才定义的 schedule*/cancel*/openTintPicker 是安全的（调用时才求值）。
      _tintPickerHookReady = (() => {
        try {
          window.__dshCockpitTintPicker = tintPickerStore;
          window.__dshCockpitTintPanel = tintPanelNode;
          // 组件本体也登记：色板可能由别的包「挂载」（WorkspaceMenu 只当容器），
          // 必须与 store 同源，否则触发点写 A 的 store、B 的组件在等 B 的 store。
          window.__dshCockpitTintPickerComp = TintPicker;
          window.__dshCockpitTintHover = {
            open: (sessionId, el) => scheduleTintHoverOpen(sessionId, el),
            close: () => scheduleTintHoverClose(),
            cancel: () => cancelTintHoverTimers(),
            openNow: (sessionId, el) => { cancelTintHoverTimers(); tintHoverMode = false; openTintPicker(sessionId, el); },
          };
        } catch (_) { /* 非浏览器环境 */ }
      })();
    function openTintPicker(sessionId, anchorEl) {
      let rect = null;
      try {
        if (anchorEl && typeof anchorEl.getBoundingClientRect === 'function') rect = anchorEl.getBoundingClientRect();
      } catch { /* jsdom / 卸载中的节点 */ }
      tintPickerStore.open({ sessionId, rect });
    }
    // 悬停自动出色板（m01213）：短延时防扫过误触；鼠标移入色板保持，移出图标/色板后延时关。
    // tintHoverMode 只标记「由悬停打开」的色板，点开的不自动关（沿用点外部 / Esc 关闭）。
    const TINT_ICON_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/></svg>';
    let tintHoverOpenTimer = 0;
    let tintHoverCloseTimer = 0;
    let tintHoverMode = false;
    function cancelTintHoverTimers() {
      if (tintHoverOpenTimer) { clearTimeout(tintHoverOpenTimer); tintHoverOpenTimer = 0; }
      if (tintHoverCloseTimer) { clearTimeout(tintHoverCloseTimer); tintHoverCloseTimer = 0; }
    }
    function tintHoverKeep() {
      if (tintHoverCloseTimer) { clearTimeout(tintHoverCloseTimer); tintHoverCloseTimer = 0; }
    }
    function scheduleTintHoverOpen(sessionId, anchorEl) {
      tintHoverKeep();
      if (tintPickerStore.value && tintPickerStore.value.sessionId === sessionId) return;
      if (tintHoverOpenTimer) clearTimeout(tintHoverOpenTimer);
      tintHoverOpenTimer = setTimeout(() => {
        tintHoverOpenTimer = 0;
        tintHoverMode = true;
        openTintPicker(sessionId, anchorEl);
      }, 120);
    }
    function scheduleTintHoverClose() {
      if (tintHoverOpenTimer) { clearTimeout(tintHoverOpenTimer); tintHoverOpenTimer = 0; }
      if (!tintHoverMode || !tintPickerStore.value) return;
      if (tintHoverCloseTimer) clearTimeout(tintHoverCloseTimer);
      tintHoverCloseTimer = setTimeout(() => {
        tintHoverCloseTimer = 0;
        tintHoverMode = false;
        tintPickerStore.close();
      }, 200);
    }
    function useTintPicker() {
      const [target, setTarget] = useState(tintPickerStore.value);
      useEffect(() => tintPickerStore.subscribe(() => setTarget(tintPickerStore.value)), []);
      return target;
    }

    function TintSwatch({ color, active, label, onPick, onRemove }) {
      const css = tintCss(color);
      if (!css) return null;
      return h('span', { className: `${NS}-tint-swatch-wrap` },
        h('button', {
          type: 'button', className: `${NS}-tint-swatch`,
          style: { background: css },
          'data-active': active ? '1' : '0',
          'aria-label': label, title: label,
          onClick: onPick,
        }),
        onRemove
          ? h('button', {
              type: 'button', className: `${NS}-tint-swatch-del`,
              'aria-label': t('tint.remove'), title: t('tint.remove'),
              onClick: onRemove,
            }, '×')
          : null,
      );
    }

    function TintPickerBody({ sessionId, onClose }) {
      const map = usePref(PREF_KEYS.tintMap, {});
      const swatches = usePref(PREF_KEYS.tintSwatches, []);
      const current = map && typeof map === 'object' ? map[sessionId] : null;
      const [draft, setDraft] = useState(() => tintHex(current) || '#60a5fa');
      const valid = normalizeHex(draft);
      const presetItems = TINT_PRESETS.map((p) =>
        h(TintSwatch, {
          key: `p-${p.id}`, color: p.id,
          active: current === p.id, label: t(p.labelKey),
          onPick: () => { setSessionTint(sessionId, p.id); onClose(); },
        }),
      );
      const customItems = (Array.isArray(swatches) ? swatches : []).map((hex) =>
        h(TintSwatch, {
          key: `c-${hex}`, color: hex,
          active: normalizeHex(current) === hex, label: hex,
          onPick: () => { setSessionTint(sessionId, hex); onClose(); },
          onRemove: () => removeTintSwatch(hex),
        }),
      );
      return h('div', null,
        h('div', { className: `${NS}-tint-panel-title` }, h(IconTint, { size: 14 }), h('span', null, t('tint.title'))),
        h('div', { className: `${NS}-tint-label` }, t('tint.presets')),
        h('div', { className: `${NS}-tint-grid` }, presetItems),
        customItems.length ? h('div', { className: `${NS}-tint-label` }, t('tint.common')) : null,
        customItems.length ? h('div', { className: `${NS}-tint-grid` }, customItems) : null,
        h('div', { className: `${NS}-tint-label` }, t('tint.custom')),
        h('div', { className: `${NS}-tint-custom-row` },
          h('input', {
            type: 'color', className: `${NS}-tint-color-input`,
            value: valid || '#60a5fa', 'aria-label': t('tint.custom'),
            onChange: (e) => setDraft(e.target.value),
          }),
          h('input', {
            type: 'text', className: `${NS}-tint-hex`, value: draft,
            'aria-label': t('tint.hex'), spellCheck: false,
            onChange: (e) => setDraft(e.target.value),
          }),
          h('span', {
            className: `${NS}-tint-preview`,
            style: valid ? { background: valid } : undefined,
            'aria-label': t('tint.preview'),
          }),
        ),
        h('div', { className: `${NS}-tint-actions` },
          h('button', {
            type: 'button', className: `${NS}-tint-btn`, disabled: !valid,
            onClick: () => { setSessionTint(sessionId, valid); onClose(); },
          }, t('tint.apply')),
          h('button', {
            type: 'button', className: `${NS}-tint-btn`, disabled: !valid,
            onClick: () => { addTintSwatch(valid); setSessionTint(sessionId, valid); onClose(); },
          }, t('tint.setDefault')),
          h('button', {
            type: 'button', className: `${NS}-tint-btn`,
            onClick: () => { setSessionTint(sessionId, null); onClose(); },
          }, t('tint.clear')),
        ),
      );
    }

    /** 全局唯一色板：常驻挂在 WorkspaceMenu（root scope），portal 到 body，自己处理外部点击/Esc。 */
    function TintPicker() {
      const target = useTintPicker();
      const panelRef = useRef(null);
      useEffect(() => {
        if (!target) { tintPanelNode.current = null; return undefined; }
        tintPanelNode.current = panelRef.current;
        const onDown = (e) => {
          if (panelRef.current && panelRef.current.contains(e.target)) return;
          tintPickerStore.close();
        };
        const onKey = (e) => { if (e.key === 'Escape') tintPickerStore.close(); };
        document.addEventListener('pointerdown', onDown, true);
        document.addEventListener('keydown', onKey);
        return () => {
          if (tintPanelNode.current === panelRef.current) tintPanelNode.current = null;
          document.removeEventListener('pointerdown', onDown, true);
          document.removeEventListener('keydown', onKey);
        };
      }, [target]);
      // 色板打开即算一次文案守卫（首帧 + 稍后重试，等壁纸画布就绪），避免首屏一瞬发灰再翻色。
      useEffect(() => {
        if (!target) return undefined;
        let raf = 0; let t1 = 0; let t2 = 0;
        const run = () => { try { refreshTintPanelContrast(panelRef.current); } catch (e) { /* ignore */ } };
        if (typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(run); else setTimeout(run, 16);
        t1 = setTimeout(run, 220);
        t2 = setTimeout(run, 700);
        return () => {
          if (raf && typeof cancelAnimationFrame === 'function') { try { cancelAnimationFrame(raf); } catch (e) { /* ignore */ } }
          clearTimeout(t1); clearTimeout(t2);
        };
      }, [target]);
      if (!target) return null;
      const rect = target.rect || { left: 240, right: 240, top: 120, bottom: 140 };
      const vw = document.documentElement.clientWidth || 1024;
      const vh = document.documentElement.clientHeight || 768;
      const W = 236;
      const H = 280;
      const gap = 10; // 与左侧弹框拉开一点间距（m01953「贴太近了，加一点点间距」）
      // 色板贴在设色入口右侧、与其顶部对齐：鼠标水平平移即可进板选色（m01876），
      // 不再挂在入口下方或翻到上方、逼鼠标纵向拐弯。右侧放不下时翻到入口左侧。
      let left = rect.right + gap;
      if (left + W > vw - 8) left = Math.max(8, rect.left - gap - W);
      let top = Math.max(8, Math.min(rect.top, vh - 8 - H));
      return portal(
        h('div', {
          ref: panelRef, className: `${NS}-tint-panel`,
          style: { left, top }, role: 'dialog', 'aria-label': t('tint.title'),
          onMouseEnter: tintHoverKeep,
          onMouseLeave: scheduleTintHoverClose,
        }, h(TintPickerBody, {
          key: target.sessionId,
          sessionId: target.sessionId,
          onClose: () => tintPickerStore.close(),
        })),
        typeof document !== 'undefined' ? document.body : null,
      );
    }

    /** 官方 list/inline slot（sidebar.session.row.trailing）：原先在时间右侧画一枚彩色水滴标记。
     *  2026-11-19 用户改回「整行铺色」：底色改由 syncSidebarTint 直接铺到宿主行（见 -tinted-row/-glass-row），
     *  静止水滴不再常显（悬停仍可点取色，由 SidebarTintHoverDroplet 负责），故此处返回 null。 */
    function SidebarTintMarker({ sessionId }) {
      usePref(PREF_KEYS.sessionTint, true);
      usePref(PREF_KEYS.tintMap, {});
      return null;
    }

    /** 徽标的可读文案。count 含主会话本身（= 1 + 被并排会话数）。 */
    function mirrorBadgeLabel(count) {
      return t('mirror.badge.title').replace('{n}', String(count));
    }

    /** 「双列 + 数量」徽标（React hyperscript 版）：左侧栏行尾、会话下拉行内共用同一枚。 */
    function mirrorBadgeH(count) {
      const label = mirrorBadgeLabel(count);
      return h('span', {
        className: `${NS}-row-mirror-badge`,
        title: label,
        'aria-label': label,
        'data-count': String(count),
      },
      h('svg', {
        width: 13, height: 13, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        'stroke-width': 2, 'stroke-linecap': 'round', 'aria-hidden': 'true',
      },
      h('rect', { x: 3, y: 4, width: 7, height: 16, rx: 1.5 }),
      h('rect', { x: 14, y: 4, width: 7, height: 16, rx: 1.5 })),
      h('span', { className: `${NS}-row-mirror-badge-count` }, String(count)));
    }

    /** 同一枚徽标（原生 DOM 版）：收起态悬浮浮层（纯 DOM 拼）复用。 */
    function mirrorBadgeDom(doc, count) {
      const label = mirrorBadgeLabel(count);
      const span = doc.createElement('span');
      span.className = `${NS}-row-mirror-badge`;
      span.title = label;
      span.setAttribute('aria-label', label);
      span.setAttribute('data-count', String(count));
      span.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="4" width="7" height="16" rx="1.5"></rect><rect x="14" y="4" width="7" height="16" rx="1.5"></rect></svg>`;
      const c = doc.createElement('span');
      c.className = `${NS}-row-mirror-badge-count`;
      c.textContent = String(count);
      span.appendChild(c);
      return span;
    }

    /** 会话并排索引（按全部已保存布局，与左栏 computeMirroredSessionIds 同源）：
     *  hidden = 被并排出去的子会话 id（菜单/浮层里要藏掉这些行）；
     *  counts = 主会话 id → 其名下被并排的子会话集合（主会话行据此画「双列+数量」徽标）。
     *  数据源 sidebarRight.openTabs 是跨会话的 tab 元数据清单，含未挂载的已保存布局。 */
    function mirrorLayoutIndex() {
      const hidden = new Set();
      const counts = new Map();
      // 跨包显式钩子（方案 C）：sidebarRightSvc 归 nav 包（feat/10 注册），本包独立安装时从 window 读。
      const sr = sidebarRightSvc || (typeof window !== 'undefined' ? window.__dshCockpitSidebarRight : null);
      if (!sr) return { hidden, counts };
      let tabs = [];
      try {
        const inv = sr.openTabs;
        tabs = inv && typeof inv.getSnapshot === 'function' ? inv.getSnapshot() : [];
      } catch { return { hidden, counts }; }
      for (const tab of tabs || []) {
        if (!tab || tab.kind !== MIRROR_KIND) continue;
        const parsed = parseMirrorAddress(tab.contentId);
        const mid = parsed && parsed.sessionId;
        if (!mid) continue;
        hidden.add(mid);
        const owner = tab.sessionId;
        if (owner) {
          let set = counts.get(owner);
          if (!set) { set = new Set(); counts.set(owner, set); }
          set.add(mid);
        }
      }
      return { hidden, counts };
    }

    /** 官方 list/inline slot（sidebar.session.row.trailing）：这行主会话还在并排展示时，
     *  画一枚「双列」小图标 + 数量。纯展示，不可点；数量 = 主会话自己 + 被并排会话数（按会话去重），
     *  即「当前一共并排展示着几个会话」。 */
    function SidebarMirrorBadge({ sessionId, sidebarRight }) {
      const live = useSourceSnapshot(sidebarRight && sidebarRight.openTabs);
      if (!sessionId || !Array.isArray(live)) return null;
      const seen = new Set();
      for (const tab of live) {
        if (!tab || tab.sessionId !== sessionId || tab.kind !== MIRROR_KIND) continue;
        const parsed = parseMirrorAddress(tab.contentId);
        if (parsed && parsed.sessionId) seen.add(parsed.sessionId);
      }
      if (!seen.size) return null;
      // 主会话本身也计入：徽标 = 1 + 镜像会话数
      return mirrorBadgeH(seen.size + 1);
    }

    /** 官方 list/inline slot（sidebar.session.row.leading）：主会话行自身空闲、但它名下并排组里
     *  任一会话正在运行 → 行首画一枚转圈，与自身 running 时的宿主指示视觉一致。
     *  自身若已有状态（running / warning / done）则由宿主自己渲染，这里不重复叠加。 */
    function SidebarGroupRunning({ sessionId, sidebarRight, uiSession }) {
      const live = useSourceSnapshot(sidebarRight && sidebarRight.openTabs);
      const statusMap = useSourceSnapshot((() => { try { return uiSession && uiSession.sessionStatus; } catch (_) { return undefined; } })());
      if (!sessionId || !Array.isArray(live)) return null;
      const members = [];
      for (const tab of live) {
        if (!tab || tab.sessionId !== sessionId || tab.kind !== MIRROR_KIND) continue;
        const parsed = parseMirrorAddress(tab.contentId);
        if (parsed && parsed.sessionId) members.push(parsed.sessionId);
      }
      if (!members.length) return null;
      const statusOfId = (id) => (statusMap && typeof statusMap.get === 'function' ? statusMap.get(id) : null);
      const selfSt = statusOfId(sessionId);
      const selfKind = selfSt && selfSt.pendingInteraction && selfSt.pendingInteraction.kind;
      const selfBusy = !!(selfSt && (selfSt.running === true || selfSt.completionUnread === true
        || selfKind === 'approval' || selfKind === 'plan-review' || selfKind === 'question'));
      if (selfBusy) return null; // 宿主已自行渲染自身状态，避免叠加
      const anyRun = members.some((mid) => { const s = statusOfId(mid); return !!(s && s.running === true); });
      if (!anyRun) return null;
      return h('span', { className: `${NS}-row-status` }, h(IconSpinner, { size: 14, className: `${NS}-row-spin` }));
    }

    /** 官方 list slot（sidebar.workspaces.session.row.action）：鼠标悬停整行时，行操作区
     *  （⋯ + 快捷操作）最右侧再显示同一枚彩色水滴。静止态的水滴在 rowResting 里、悬停时整块
     *  rowResting 会被 rowActions 替换隐藏，所以这里补一枚；点击直接开全局色板设色。 */
    function SidebarTintHoverDroplet({ sessionId }) {
      const enabled = usePref(PREF_KEYS.sessionTint, true);
      const tintMap = usePref(PREF_KEYS.tintMap, {});
      if (!enabled || !sessionId) return null;
      const css = tintCss(tintMap[sessionId]);
      return h('button', {
        type: 'button',
        className: `${NS}-row-tint-marker ${NS}-row-tint-marker-hover`,
        style: css ? { '--dsh-cockpit-tint': css } : undefined,
        title: t('tint.set'),
        'aria-label': t('tint.set'),
        onPointerDown: (e) => e.stopPropagation(),
        onMouseEnter: (e) => scheduleTintHoverOpen(sessionId, e.currentTarget),
        onMouseLeave: scheduleTintHoverClose,
        onClick: (e) => {
          e.stopPropagation();
          cancelTintHoverTimers();
          tintHoverMode = false;
          openTintPicker(sessionId, e.currentTarget);
        },
      }, h(IconTint, { size: 15 }));
    }

    /** 官方 list slot：宿主会话右键菜单里的「设置底色」，先关宿主菜单再开全局色板。 */
    function SidebarTintMenuItem({ sessionId, useMenuOpenState, menuOpenState }) {
      const enabled = usePref(PREF_KEYS.sessionTint, true);
      const tintMap = usePref(PREF_KEYS.tintMap, {});
      const hook = typeof useMenuOpenState === 'function' ? useMenuOpenState
        : typeof menuOpenState === 'function' ? menuOpenState
          : () => [false, () => {}];
      const [, setMenuOpen] = hook();
      if (!enabled || !sessionId) return null;
      const css = tintCss(tintMap[sessionId]);
      return h('button', {
        type: 'button', role: 'menuitem', className: `${NS}-tint-menu-item`,
        style: css ? { '--dsh-cockpit-tint': css } : undefined,
        onMouseEnter: (e) => scheduleTintHoverOpen(sessionId, e.currentTarget),
        onMouseLeave: scheduleTintHoverClose,
        onClick: (e) => {
          cancelTintHoverTimers();
          tintHoverMode = false;
          const rect = e.currentTarget && e.currentTarget.getBoundingClientRect
            ? e.currentTarget.getBoundingClientRect() : null;
          try { setMenuOpen(false); } catch { /* 宿主菜单已关 */ }
          tintPickerStore.open({ sessionId, rect });
        },
      }, h(IconTint, { size: 16 }), h('span', null, t('tint.set')));
    }
