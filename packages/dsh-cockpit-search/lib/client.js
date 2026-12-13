/**
 * dsh-cockpit-search — client 半（可独立安装）
 * 依赖 dsh-cockpit-core 暴露的公共运行时（window.__dshCockpitCore / __dshCockpitCoreFace）。
 * 会话内搜索 = 09.js 核心逻辑内联（自绘 DOM，高亮叠加层），nav 家族最小内联，
 * 工作区搜索/引用设置 = 设置页开关（RPC 走 core 的 face.searchContent/searchNames）。
 */
window.__ModuleLoader__.load({
  id: 'dsh-cockpit-search',
  factory(require) {
    const React = require('react');
    let ReactDOM = null;
    try { ReactDOM = require('react-dom'); } catch (_) { /* optional */ }

    // core 公共运行时绑定（apply 时轮询：factory 可能早于 core apply）
    let NS = 'dsh-cockpit', LOG = '[dsh-cockpit-search]', PREF_KEYS = {}, t = (s) => s;
    let h = null, useState = null, useEffect = null, usePref = null;
    let readBoolPref = null, readPref = null, writePref = null, subscribePref = null;
    let viewSessionStore = null, face = null, installStyles = null;
    // 顶层 subPref(fn) 只入队，bindCore 成功后统一 flush（factory 可能早于 core apply）
    const _pendingSubs = [];
    function subPref(fn) { if (typeof subscribePref === 'function') subscribePref(fn); else _pendingSubs.push(fn); }
    const bindCore = (core) => {
      if (!core) return false;
      if (typeof core.h !== 'function' || !core.NS) return false;
      NS = core.NS; LOG = '[dsh-cockpit-search]';
      PREF_KEYS = core.PREF_KEYS || PREF_KEYS;
      t = core.t || t; h = core.h || h;
      useState = core.useState || useState; useEffect = core.useEffect || useEffect;
      usePref = core.usePref || usePref;
      readBoolPref = core.readBoolPref || readBoolPref;
      readPref = core.readPref || readPref; writePref = core.writePref || writePref;
      subscribePref = core.subscribePref || subscribePref;
      viewSessionStore = core.viewSessionStore || viewSessionStore;
      installStyles = core.installStyles || installStyles;
      if (_pendingSubs.length) { const list = _pendingSubs.splice(0); list.forEach((fn) => { try { subscribePref(fn); } catch (_) {} }); }
      return true;
    };

    // nav 家族最小内联（会话内搜索定位用；从 07.js 摘取，不依赖 tint/nav 着色）
    const CONTENT_ALIGN_SCOPE = '[data-conversation-content][data-conversation-region="chat"]';
    const NAV_LOAD_OLDER_SELECTOR = '[data-conversation-load-older],button[data-load-earlier],button[class*="loadMore"]';
    function navElVisible(el) {
      if (!el || typeof el.getBoundingClientRect !== 'function') return false;
      try {
        const r = el.getBoundingClientRect();
        if (!(r.width > 0 && r.height > 0 && el.offsetParent !== null)) return false;
      } catch (_) { return false; }
      if (typeof el.checkVisibility === 'function') {
        try { if (!el.checkVisibility({ checkVisibilityCSS: true })) return false; } catch (_) { /* ignore */ }
      }
      if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
        try { const cs = window.getComputedStyle(el); if (cs && (cs.visibility === 'hidden' || cs.display === 'none')) return false; } catch (_) { /* ignore */ }
      }
      return true;
    }
    function activeChatContent() {
      if (typeof document === 'undefined') return null;
      const all = Array.prototype.slice.call(document.querySelectorAll(CONTENT_ALIGN_SCOPE));
      if (!all.length) return null;
      const vis = all.filter(navElVisible);
      const pool = vis.length ? vis : all;
      const mirrorAttr = `[data-${NS}-mirror-tab],[data-sidebar-right-session]`;
      const main = pool.find((el) => { try { return !el.closest(mirrorAttr); } catch (_) { return true; } });
      return main || pool[0];
    }
    function navLoadButton(scroller, scope) {
      const fromScroller = scroller && typeof scroller.querySelector === 'function' ? scroller.querySelector(NAV_LOAD_OLDER_SELECTOR) : null;
      if (fromScroller) return fromScroller;
      return scope && typeof scope.querySelector === 'function' ? scope.querySelector(NAV_LOAD_OLDER_SELECTOR) : null;
    }
    function navScroller(contentEl) {
      const fromContent = contentEl && contentEl.querySelector('[data-conversation-scroll]');
      if (fromContent) return fromContent;
      if (typeof document === 'undefined') return null;
      const all = Array.prototype.slice.call(document.querySelectorAll('[data-conversation-scroll]'));
      if (!all.length) return null;
      const scrolly = all.find((el) => (Number(el.scrollHeight) || 0) > (Number(el.clientHeight) || 0) + 1);
      return scrolly || all[0];
    }
    function navReaderIntent(scroller) {
      if (!scroller || typeof scroller.dispatchEvent !== 'function') return;
      try { scroller.dispatchEvent(new Event('pointerdown', { bubbles: true })); } catch (_) { /* ignore */ }
    }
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
    subPref((key) => {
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
    // ============ 本包自带描边图标（不依赖 core/nav 的 StrokeIcon，保证独立安装可用） ============
    function StrokeIcon({ size = 16, className, children, ...rest }) {
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': 2,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
          'aria-hidden': true,
          className,
          ...rest,
        },
        children,
      );
    }
    function IconSearch(props) {
      return h(StrokeIcon, props, h('circle', { cx: 11, cy: 11, r: 7 }), h('path', { d: 'm20 20-3.5-3.5' }));
    }
    // ============ 设置页：搜索开关（可独立安装时显示） ============
    function pageTitle() {
      return t('settings.nav') + ' · ' + (t('settings.searchContent.title') || 'Search');
    }
    function Switch({ checked, onChange, label, disabled }) {
      return h('button', {
        className: `${NS}-switch`,
        role: 'switch',
        'aria-checked': checked,
        'aria-label': label,
        disabled: disabled ? 'disabled' : undefined,
        onClick: () => { if (!disabled) onChange(!checked); },
      });
    }
    function SearchToggleRow({ titleKey, descKey, prefKey, fallback }) {
      const val = usePref(prefKey, fallback);
      return h(
        'div',
        { className: `${NS}-set-row` },
        h('div', { className: `${NS}-set-row-main` },
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          h('div', { className: `${NS}-set-row-desc` }, t(descKey)),
        ),
        h(Switch, { checked: !!val, onChange: (v) => writePref(prefKey, v), label: t(titleKey) }),
      );
    }
    function SearchPage() {
      return h(
        'div',
        { className: `${NS}-search-page`, style: { padding: '16px 20px' } },
        h('div', { className: `${NS}-set-group-title`, style: { fontWeight: 600, marginBottom: 10 } }, pageTitle()),
        h(SearchToggleRow, { titleKey: 'settings.convSearch.title', descKey: 'settings.convSearch.desc', prefKey: PREF_KEYS.convSearch, fallback: true }),
        h(SearchToggleRow, { titleKey: 'settings.searchContent.title', descKey: 'settings.searchContent.desc', prefKey: PREF_KEYS.searchContent, fallback: true }),
        h(SearchToggleRow, { titleKey: 'settings.searchNames.title', descKey: 'settings.searchNames.desc', prefKey: PREF_KEYS.searchNames, fallback: true }),
        h(SearchToggleRow, { titleKey: 'settings.quoteSelection.title', descKey: 'settings.quoteSelection.desc', prefKey: PREF_KEYS.quoteSelection, fallback: true }),
      );
    }

    // ============ 装配：会话内搜索 slot + 会话切换订阅 + 设置页 ============
    function registerSlots(ctx) {
      try {
        const dispose = ctx.slots.inject('conversation.session.header.utilities', () =>
          ctx.slots.register(
            { name: 'conversation.session.header.utilities', id: `${NS}-conv-search`, order: -10, label: 'Cockpit conversation search', inject: (sessionId) => ({ sessionId }) },
            (props) => h(ConvSearchButton, { sessionId: props && props.sessionId }),
          ),
        );
        ctx.effect(() => dispose, 'dsh-cockpit-search: conv search slot');
        // 会话切换隔离：订阅 viewSessionStore，切会话时只显示当前会话的面板/高亮
        if (viewSessionStore && typeof viewSessionStore.subscribe === 'function') {
          ctx.effect(
            () => viewSessionStore.subscribe(() => convSyncOnSessionChange()),
            'dsh-cockpit-search: conv search session isolation',
          );
        }
      } catch (e) {
        console.warn(LOG, 'register conv search slot failed:', e && e.message ? e.message : e);
      }
    }

    function register(ctx) {
      // 聚合包在场就让位（聚合包 features/40.js 已注册完整搜索装配）
      try {
        if (ctx && typeof ctx.get === 'function' && ctx.get('cockpitExtensions')) {
          console.info(LOG, '聚合包已提供搜索装配，跳过独立注册');
          return;
        }
      } catch (e) { /* 独立安装，继续 */ }
      // 绑定 core 的 face（单一 mount 源，复用 __dshCockpitCoreFace）
      const bindFace = () => {
        try { const f = window.__dshCockpitCoreFace; if (f) { face = f; return true; } } catch (_) { /* ignore */ }
        return false;
      };
      if (!bindFace()) {
        const t = setInterval(() => { if (bindFace()) clearInterval(t); }, 250);
        setTimeout(() => clearInterval(t), 15000);
      }
      registerSlots(ctx);
      // 设置页
      try {
        const dispose = ctx.slots.inject('settings.section', () =>
          ctx.slots.register(
            { name: 'settings.section', id: 'dsh-cockpit-search', order: 162, label: () => pageTitle() },
            () => h(SearchPage),
          ),
        );
        ctx.effect(() => dispose, 'dsh-cockpit-search: settings slot');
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
          try { ctx.effect(() => () => clearInterval(id), 'dsh-cockpit-search: wait core'); } catch (e) { /* ignore */ }
        }
      },
    };
  },
});
