    // ----- 预览划选 → 浮出「引用」按钮 → 输入框（官方 text-interaction 只覆盖会话区，预览要自绘） -----

    const SELECTION_PREVIEW_SELECTOR = '[data-document-preview]';

    /**
     * 选区浮层可用区域：从锚点节点向上累加所有 overflow 裁剪祖先 ∩ 视口。
     * 预览正文其实滚在 .dhJKeW_body（overflow:auto）里，而 [data-document-preview] 是外层
     * frame，只往上抓到 frame 还不够，所以从 host 一路往上找真正会裁切的容器。
     */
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

    /**
     * 取选区各行矩形里「第一个和可见区域相交」的那一行当锚点，而不是整段 union 矩形。
     * 用户选中的多行里只要有一长行横向溢出，union 的宽度就会被撑到视口外，中心点也随之飞
     * 出可视区，按钮就飘到别处去了——这正是「右侧划选引用位置不对」的根因。
     */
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
