    // ---------- 6. 工作区搜索 + 引用（IDEA 式） ----------
    // 四个能力：① Ctrl+H 内容搜索浮层 ② 双击 Shift 文件名搜索浮层
    // ③ 文件/文件夹右键「引用文件」→ 输入框 ④ 预览划选 → 浮出引用按钮 → 输入框。
    // 前两个走 host 半 RPC（lib/index.js searchContent/searchNames + lib/search.js）。

    /** 浮层开合状态（root 作用域）：{mode:'content'|'names', seq}；seq 递增驱动重挂载拿全新 state。 */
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

    /** sessionId → InputActions：session-scope slot 组件（SessionMenu/Capsule）stash 进来，
     *  右键引用与划选引用共用。拿不到时插入失败并只 warn（不崩）。 */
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

    /** 引用文本：含空格的路径用 @"path" 语法（dsh-client-ui-reference 的 fileReferenceRule 识别），
     *  文件夹补尾斜杠。 */
    function referenceTextFor(path, isFolder) {
      let p = String(path ?? '');
      if (!p) return '';
      if (isFolder && !p.endsWith('/')) p += '/';
      return /\s/.test(p) ? `@"${p}"` : `@${p}`;
    }

    /** 把 @引用 + 可选引用块插入指定会话的输入框。quoteText 走官方 QuoteNode（insertQuote）。 */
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

    /** 会话 → 搜索根目录：官方 workspaces.list 的 path（权威）→ host 半 face.map 回落数据。 */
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

    /** 文件地址（dsh-client-ui-sidebar-files fileAddressFor 同款）：逐段 encodeURIComponent、':' 保留。 */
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

    /** 右侧预览打开文件；line 为 1-based 命中行（WorkspaceFileParams.line 官方支持滚动到位）。 */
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

    /** 当前预览的文件路径：sidebarRight.tabsIn(sessionId) 里找 file 地址反解（划选引用要带 @路径）。 */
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
