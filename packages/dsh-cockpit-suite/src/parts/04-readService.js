    // ---------- readService / 动作 ----------

    function readService(ctx, name) {
      try {
        const svc = ctx?.get?.(name);
        if (svc) return svc;
      } catch {
        // 未注入时 ctx.get 可能抛错，落到属性读
      }
      try {
        return ctx?.[name];
      } catch {
        return undefined;
      }
    }

    function openWorkspace(ctx, workspaceId) {
      const ui = readService(ctx, 'uiWorkspace');
      if (ui && typeof ui.openWorkspace === 'function') {
        return Promise.resolve(ui.openWorkspace(workspaceId)).catch((e) =>
          console.warn(LOG, 'openWorkspace failed:', e?.message ?? e),
        );
      }
      console.warn(LOG, 'uiWorkspace.openWorkspace unavailable');
      return Promise.resolve();
    }

    function openSession(ctx, sessionId) {
      const ui = readService(ctx, 'uiWorkspace');
      if (ui && typeof ui.openSession === 'function') {
        return Promise.resolve(ui.openSession(sessionId)).catch((e) =>
          console.warn(LOG, 'openSession failed:', e?.message ?? e),
        );
      }
      console.warn(LOG, 'uiWorkspace.openSession unavailable');
      return Promise.resolve();
    }

    // 菜单底部操作——「新会话」：在指定工作区新建会话（官方 uiWorkspace.startSession(workspaceId)）
    function startSessionIn(ctx, workspaceId) {
      const ui = readService(ctx, 'uiWorkspace');
      if (ui && typeof ui.startSession === 'function') {
        return Promise.resolve(ui.startSession(workspaceId)).catch((e) =>
          console.warn(LOG, 'startSession failed:', e?.message ?? e),
        );
      }
      console.warn(LOG, 'uiWorkspace.startSession unavailable');
      return Promise.resolve();
    }

    // 取宿主本地化的 "workspace.add" 文案，用来和宿主侧栏「添加工作区」按钮的 aria-label 全等匹配
    function hostWorkspaceAddLabel(ctx) {
      try {
        const locale = readService(ctx, 'locale');
        if (locale && typeof locale.bind === 'function') {
          const lt = locale.bind('workspace');
          const s = typeof lt === 'function' ? lt('workspace.add') : '';
          if (s && s !== 'workspace.add') return s;
        }
      } catch {
        // 宿主 locale 不可用时退回插件自有文案
      }
      return t('workspace.add');
    }

    // 触发宿主官方的「添加工作区」流程：转发侧栏那个「添加工作区」按钮的真实点击。
    // 不能走 uiWorkspace.pickDirectory()：本机 web 的 directoryPicker 是 browse 后端
    // （只有 list/createDirectory，没有 pick()），调用必抛错 → 以前点了静默没反应。
    // 宿主按钮在 rail（收起）模式下也仍渲染进 DOM，程序化 click 可靠；点下去宿主自己
    // 会弹浏览式目录弹窗，选中后创建 Workspace 并开新会话，与官方入口行为一致。
    function triggerHostAddWorkspace(ctx) {
      if (typeof document === 'undefined') return false;
      const label = hostWorkspaceAddLabel(ctx);
      const scope =
        document.querySelector('[data-slot="sidebar.workspaces"]') || document;
      const buttons = scope.querySelectorAll('button[aria-label]');
      for (const btn of buttons) {
        if ((btn.getAttribute('aria-label') || '').trim() === label) {
          try {
            btn.click();
            return true;
          } catch (e) {
            console.warn(LOG, 'addWorkspace click failed:', e?.message ?? e);
          }
        }
      }
      return false;
    }

    // 兜底：派发宿主 workspace.add 的键盘手势（web/linux = Ctrl+Alt+O，macOS = Cmd+Alt+O）。
    // 宿主在 window 上监听 keydown 并按 code+修饰键派发命令；仅在找不到按钮时使用。
    function dispatchAddWorkspaceShortcut(ctx) {
      if (typeof window === 'undefined' || typeof KeyboardEvent === 'undefined') return false;
      let platform = '';
      try {
        const shortcuts = readService(ctx, 'shortcuts');
        if (shortcuts && typeof shortcuts.platform === 'string') platform = shortcuts.platform;
      } catch {
        // ignore
      }
      if (!platform) {
        try {
          platform = /Mac|iPhone|iPad/.test(navigator.platform || '') ? 'macos' : 'other';
        } catch {
          platform = 'other';
        }
      }
      const isMac = platform === 'macos';
      const event = new KeyboardEvent('keydown', {
        bubbles: true,
        cancelable: true,
        code: 'KeyO',
        key: isMac ? 'ø' : 'o',
        ctrlKey: !isMac,
        metaKey: isMac,
        altKey: true,
      });
      window.dispatchEvent(event);
      return true;
    }

    // 菜单底部操作——「添加工作区」：转发宿主官方的添加工作区流程
    async function addWorkspace(ctx) {
      if (triggerHostAddWorkspace(ctx)) return true;
      if (dispatchAddWorkspaceShortcut(ctx)) return true;
      console.warn(LOG, 'addWorkspace: host add-workspace entry not found');
      return null;
    }

