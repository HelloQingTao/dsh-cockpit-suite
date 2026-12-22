    // ----- 右栏「打开的文档页签」右键 → 引用文件（复用宿主 sidebar.right.tab.menu.item 槽） -----
    // 文档页签是宿主 sidebar-documentpreview 渲染的，页签内容是 file 资源地址
    // dsh-resource://file/session/<sid>/<相对路径>，从 tab.contentId 反解即可。
    // 只对 file 资源页签生效；会话/并排页签（contentId 非 file 地址）返回 null 不显示。
    function registerDocumentTabQuoteMenu(ctx) {
      const FILE_PREFIX = 'dsh-resource://file/session/';
      const parseFileTab = (props) => {
        const tab = props && props.tab;
        const contentId = tab && (typeof tab.contentId === 'string' ? tab.contentId : (typeof tab.address === 'string' ? tab.address : ''));
        if (typeof contentId !== 'string' || !contentId.startsWith(FILE_PREFIX)) return null;
        const rest = contentId.slice(FILE_PREFIX.length);
        const slash = rest.indexOf('/');
        if (slash <= 0) return null;
        const addrSid = rest.slice(0, slash);
        const relPath = rest.slice(slash + 1).split('/').filter(Boolean)
          .map((s) => { try { return decodeURIComponent(s); } catch { return s; } }).join('/');
        if (!relPath) return null;
        return { addrSid, relPath };
      };
      const makeItem = (props) => {
        const parsed = parseFileTab(props);
        if (!parsed) return null;
        const dismiss = () => { try { props && typeof props.dismiss === 'function' && props.dismiss(); } catch (e) { /* ignore */ } };
        return h('button', {
          type: 'button',
          role: 'menuitem',
          className: `${NS}-tabmenu-item`,
          onClick: () => {
            dismiss();
            try {
              const sessionId = (props && props.sessionId) || parsed.addrSid;
              let abs = parsed.relPath;
              if (!abs.startsWith('/')) {
                let wsSnap = null, sessSnap = null;
                try { const w = readService(ctx, 'workspaces'); wsSnap = w && w.list && typeof w.list.getSnapshot === 'function' ? w.list.getSnapshot() : null; } catch (e) { /* ignore */ }
                try { const s = readService(ctx, 'sessions'); sessSnap = s && s.list && typeof s.list.getSnapshot === 'function' ? s.list.getSnapshot() : null; } catch (e) { /* ignore */ }
                const root = resolveSearchRoot(wsSnap, sessSnap, null, sessionId) || resolveSearchRoot(wsSnap, sessSnap, null, parsed.addrSid);
                if (root) abs = `${String(root).replace(/\/+$/, '')}/${parsed.relPath}`;
              }
              insertReferenceQuote(sessionId, referenceTextFor(abs, false), null);
            } catch (e) { console.warn(LOG, 'doc tab quote failed:', e?.message ?? e); }
          },
        }, h(IconQuoteFile), h('span', null, t('quote.file')));
      };
      try {
        const dispose = ctx.slots.inject('sidebar.right.tab.menu.item', () =>
          ctx.slots.register({ name: 'sidebar.right.tab.menu.item', id: `${NS}-tab-quote-file`, order: 590 }, makeItem));
        ctx.effect(() => dispose, 'dsh-cockpit: doc tab quote menu item');
      } catch (e) {
        console.warn(LOG, 'doc tab quote menu failed:', e?.message ?? e);
      }
    }
    const SELECTION_PREVIEW_SELECTOR = '[data-document-preview]';
    function selectionVisibleBounds(host) {
      const view = (host && host.ownerDocument && host.ownerDocument.defaultView) || (typeof window !== 'undefined' ? window : null);
      if (!view) return null;
      const vw = view.innerWidth || 1200;
      const vh = view.innerHeight || 800;
      const bounds = { left: 0, top: 0, right: vw, bottom: vh };
      for (let node = host; node && node.nodeType === 1; node = node.parentElement) {
        const style = view.getComputedStyle(node);
        const r = node.getBoundingClientRect();
        if (/(auto|scroll|hidden|clip)/.test(style.overflowX)) {
          bounds.left = Math.max(bounds.left, r.left);
          bounds.right = Math.min(bounds.right, r.right);
        }
        if (/(auto|scroll|hidden|clip)/.test(style.overflowY)) {
          bounds.top = Math.max(bounds.top, r.top);
          bounds.bottom = Math.min(bounds.bottom, r.bottom);
        }
      }
      if (bounds.right - bounds.left < 8 || bounds.bottom - bounds.top < 8) return null;
      return bounds;
    }
    function firstVisibleSelectionRect(range, bounds) {
      let rects = [];
      try {
        rects = typeof range.getClientRects === 'function' ? [...range.getClientRects()] : [];
      } catch {
        rects = [];
      }
      if (!rects.length) {
        const b = range.getBoundingClientRect();
        rects = b ? [b] : [];
      }
      for (const r of rects) {
        if (!r || (!r.width && !r.height)) continue;
        if (r.right > bounds.left && r.left < bounds.right && r.bottom > bounds.top && r.top < bounds.bottom) {
          return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
        }
      }
      return null;
    }
    function setupSelectionQuote(ctx, sources) {
      if (typeof document === 'undefined') return;
      const BTN_ID = `${NS}-selection-quote-btn`;
      if (document.getElementById(BTN_ID)) return; // 热更新重入：已挂过
      const btn = document.createElement('button');
      btn.id = BTN_ID;
      btn.type = 'button';
      btn.className = `${NS}-selection-quote`;
      btn.textContent = t('quote.insert');
      btn.hidden = true;
      document.body.appendChild(btn);
      let timer = 0;
      let selInfo = null; // {text, rect}
      const hide = () => {
        btn.hidden = true;
        selInfo = null;
      };
      const onSelectionChange = () => {
        if (timer) clearTimeout(timer);
        hide();
        timer = setTimeout(() => {
          timer = 0;
          if (!readBoolPref(PREF_KEYS.quoteSelection, true)) return;
          const sel = document.getSelection ? document.getSelection() : null;
          if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
          const text = String(sel.toString() || '');
          if (!text.trim()) return;
          const anchor = sel.anchorNode;
          const host = anchor && anchor.nodeType === 1 ? anchor : anchor && anchor.parentElement;
          if (!host || typeof host.closest !== 'function') return;
          if (!host.closest(SELECTION_PREVIEW_SELECTOR)) return; // 只管文件预览，会话区归官方
          const range = sel.getRangeAt(0);
          const bounds = selectionVisibleBounds(host);
          if (!bounds) return;
          const anchorRect = firstVisibleSelectionRect(range, bounds);
          if (!anchorRect) return;
          selInfo = { text };
          // 先显示再量尺寸，用可见段中心精确落位（不再靠 transform 的 -50% 居中，
          // 那套在超长行撑大 union 时会把按钮顶到视口边缘）。
          btn.hidden = false;
          btn.style.visibility = 'hidden';
          const bw = btn.offsetWidth || 0;
          const bh = btn.offsetHeight || 0;
          const gap = 6;
          const anchorCenter = (Math.max(anchorRect.left, bounds.left) + Math.min(anchorRect.right, bounds.right)) / 2;
          let left = anchorCenter - bw / 2;
          let top = anchorRect.top - gap - bh; // 优先放选区上方
          if (top < bounds.top) top = anchorRect.bottom + gap; // 上方放不下就放下方
          left = Math.max(bounds.left, Math.min(left, bounds.right - bw));
          top = Math.max(bounds.top, Math.min(top, bounds.bottom - bh));
          btn.style.left = `${Math.round(left)}px`;
          btn.style.top = `${Math.round(top)}px`;
          btn.style.visibility = 'visible';
        }, 150);
      };
      // pointerdown preventDefault：点按钮不清掉选区
      btn.addEventListener('pointerdown', (e) => e.preventDefault());
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const info = selInfo;
        hide();
        if (!info) return;
        // 主路径 viewSessionStore（SessionMenu 按 official store 的 mainView 发布），
        // boot 直开的会话视图 retainedBy.mainView 可能不置位 → 兜底读宿主 conversation 节点上的会话 id
        let sessionId = viewSessionStore.value
          ?? document.querySelector('[data-conversation-session]')?.getAttribute('data-conversation-session')
          ?? null;
        if (!sessionId) {
          console.warn(LOG, 'selection quote: no active session');
          return;
        }
        let path = currentPreviewPath(ctx, sessionId);
        // 宿主文件树开的预览 tab 存的是工作区相对路径 → 补全成绝对路径，与右键引用行为一致
        if (path && !path.startsWith('/')) {
          const wsSnap = sources.workspaces && typeof sources.workspaces.getSnapshot === 'function' ? sources.workspaces.getSnapshot() : null;
          const sessSnap = sources.sessions && typeof sources.sessions.getSnapshot === 'function' ? sources.sessions.getSnapshot() : null;
          const root = resolveSearchRoot(wsSnap, sessSnap, store.data, sessionId);
          if (root) path = `${root.replace(/\/+$/, '')}/${path}`;
        }
        insertReferenceQuote(
          sessionId,
          path ? referenceTextFor(path, false) : null,
          info.text,
        );
        try {
          document.getSelection().removeAllRanges();
        } catch {
          // 清不掉就算了
        }
      });
      document.addEventListener('selectionchange', onSelectionChange, true);
      ctx.effect(
        () => () => {
          if (timer) clearTimeout(timer);
          document.removeEventListener('selectionchange', onSelectionChange, true);
          btn.remove();
        },
        'dsh-cockpit: selection quote',
      );
    }
    const SEARCH_STYLE_ID = `${NS}-search-style`;
    let searchStyleEl = null;
    const SEARCH_STYLE_TEXT = `
.${NS}-search-scrim{position:fixed;inset:0;z-index:1200;display:flex;justify-content:center;align-items:flex-start;padding:12vh 24px 24px;background:rgba(0,0,0,.35);backdrop-filter:blur(2px);}
.${NS}-search-panel{display:flex;flex-direction:column;width:min(720px,100%);max-height:min(64vh,560px);border-radius:var(--dsw-radius-lg,16px);border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.25));background:var(--dsw-specific-menu,var(--dsw-alias-bg-base,Canvas));backdrop-filter:var(--dsw-menu-backdrop-filter,blur(18px));-webkit-backdrop-filter:var(--dsw-menu-backdrop-filter,blur(18px));--dsw-elevation-stroke-color:var(--dsw-alias-border-l1,rgba(255,255,255,.1));box-shadow:var(--dsw-elevation-prominent,0 12px 32px rgba(0,0,0,.28));color:var(--dsw-alias-label-primary,#ececf0);overflow:hidden;}
.${NS}-search-head{display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.25));}
.${NS}-search-glass{flex:none;opacity:.7;}
.${NS}-search-input{flex:1;min-width:0;border:none;outline:none;background:transparent;color:inherit;font-size:14px;line-height:20px;padding:2px 0;}
.${NS}-search-input::placeholder{color:var(--dsw-alias-label-tertiary,#8e8e94);}
.${NS}-search-aa{flex:none;height:24px;min-width:32px;padding:0 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.25));background:transparent;color:var(--dsw-alias-label-secondary,#c9c9cf);font-size:12px;line-height:22px;cursor:pointer;}
.${NS}-search-aa[aria-pressed="true"]{background:var(--dsw-alias-state-business-primary,#4a7dff);border-color:transparent;color:#fff;}
.${NS}-search-esc{flex:none;padding:1px 6px;border-radius:var(--dsw-radius-sm,6px);border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.25));color:var(--dsw-alias-label-tertiary,#8e8e94);font-size:11px;line-height:16px;}
.${NS}-search-list{flex:1;min-height:0;overflow:auto;padding:6px;}
.${NS}-search-item{display:flex;flex-direction:column;gap:2px;padding:6px 10px;border-radius:var(--dsw-radius-md,10px);cursor:pointer;}
.${NS}-search-item-sel{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));}
.${NS}-search-item-path{font-size:13px;line-height:18px;color:var(--dsw-alias-label-primary,#ececf0);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.${NS}-search-item-text{font-size:12px;line-height:17px;color:var(--dsw-alias-label-secondary,#c9c9cf);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.${NS}-search-hint{padding:16px 14px;font-size:13px;color:var(--dsw-alias-label-tertiary,#8e8e94);}
.${NS}-search-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 14px;border-top:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.25));font-size:11px;color:var(--dsw-alias-label-tertiary,#8e8e94);}
.${NS}-search-truncated{color:var(--dsw-alias-state-warning-primary,#e0a33e);}
.${NS}-selection-quote{position:fixed;z-index:10001;padding:5px 12px;border:none;border-radius:999px;background:var(--dsw-alias-state-business-primary,#4a7dff);color:#fff;font-size:12px;line-height:18px;cursor:pointer;box-shadow:var(--dsw-elevation-prominent,0 6px 20px rgba(0,0,0,.28));}
.${NS}-selection-quote:hover{filter:brightness(1.1);}
`;
    function ensureSearchStyle() {
      if (typeof document === 'undefined') return;
      if (searchStyleEl && searchStyleEl.isConnected) return;
      let el = document.getElementById(SEARCH_STYLE_ID);
      if (!el) {
        el = document.createElement('style');
        el.id = SEARCH_STYLE_ID;
        el.textContent = SEARCH_STYLE_TEXT;
        document.head.appendChild(el);
      } else if (el.textContent !== SEARCH_STYLE_TEXT) {
        el.textContent = SEARCH_STYLE_TEXT;
      }
      searchStyleEl = el;
    }
