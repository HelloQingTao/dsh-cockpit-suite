    // ----- 右键菜单：文件树行「引用文件 / 引用文件夹」→ 输入框 -----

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
