    // ---------- 会话页签右键菜单：归档 / 删除(移入回收站) ----------
    function IconArchiveBox({ size = 16 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
        h('rect', { x: '2.2', y: '3', width: '11.6', height: '2.6', rx: '0.8', stroke: 'currentColor', 'stroke-width': '1.3' }),
        h('path', { d: 'M3.2 5.6h9.6v6.2c0 .8-.6 1.4-1.4 1.4H4.6c-.8 0-1.4-.6-1.4-1.4V5.6Z', stroke: 'currentColor', 'stroke-width': '1.3', 'stroke-linejoin': 'round' }),
        h('path', { d: 'M6.2 8.4h3.6', stroke: 'currentColor', 'stroke-width': '1.3', 'stroke-linecap': 'round' }));
    }
    function IconTrash({ size = 16 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
        h('path', { d: 'M2.6 4h10.8', stroke: 'currentColor', 'stroke-width': '1.3', 'stroke-linecap': 'round' }),
        h('path', { d: 'M6 4V2.9c0-.5.4-.9.9-.9h2.2c.5 0 .9.4.9.9V4', stroke: 'currentColor', 'stroke-width': '1.3', 'stroke-linecap': 'round' }),
        h('path', { d: 'M4.1 4l.55 8.2c.05.9.8 1.6 1.7 1.6h3.3c.9 0 1.65-.7 1.7-1.6L12 4', stroke: 'currentColor', 'stroke-width': '1.3', 'stroke-linejoin': 'round' }),
        h('path', { d: 'M6.6 7v4M9.4 7v4', stroke: 'currentColor', 'stroke-width': '1.3', 'stroke-linecap': 'round' }));
    }
    function showTabToast(message) {
      try {
        const el = document.createElement('div');
        el.className = `${NS}-tab-toast`;
        el.textContent = String(message || '');
        document.body.appendChild(el);
        setTimeout(() => { try { el.remove(); } catch (e) { /* ignore */ } }, 2400);
      } catch (e) { /* ignore */ }
    }
    function showTabConfirm(options) {
      const opts = options || {};
      const layer = document.createElement('div');
      layer.className = `${NS}-archive-layer`;
      const card = document.createElement('div');
      card.className = `${NS}-archive-card`;
      card.setAttribute('role', 'alertdialog');
      card.setAttribute('aria-modal', 'true');
      if (opts.title) card.setAttribute('aria-label', String(opts.title));
      const heading = document.createElement('div');
      heading.className = `${NS}-archive-title`;
      heading.textContent = String(opts.title || '');
      const desc = document.createElement('p');
      desc.className = `${NS}-archive-desc`;
      desc.textContent = String(opts.desc || '');
      const actions = document.createElement('div');
      actions.className = `${NS}-archive-actions`;
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = `${NS}-archive-btn`;
      cancel.textContent = t('tabMenu.cancel');
      const confirm = document.createElement('button');
      confirm.type = 'button';
      confirm.className = `${NS}-archive-btn ${NS}-archive-btn-primary`;
      if (opts.danger) confirm.style.background = 'var(--dsw-alias-state-danger-primary,#e5534b)';
      confirm.textContent = String(opts.confirmText || '');
      actions.appendChild(cancel);
      actions.appendChild(confirm);
      card.appendChild(heading);
      card.appendChild(desc);
      card.appendChild(actions);
      layer.appendChild(card);
      document.body.appendChild(layer);
      let cleanup = null;
      const close = () => { if (cleanup) { try { cleanup(); } catch (e) { /* ignore */ } cleanup = null; } if (layer.parentNode) layer.parentNode.removeChild(layer); };
      const onKey = (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(); } };
      cancel.addEventListener('click', close);
      confirm.addEventListener('click', () => { close(); try { opts.onConfirm && opts.onConfirm(); } catch (e) { /* ignore */ } });
      layer.addEventListener('click', (ev) => { if (ev.target === layer) close(); });
      document.addEventListener('keydown', onKey, true);
      cleanup = () => document.removeEventListener('keydown', onKey, true);
      try { confirm.focus(); } catch (e) { /* ignore */ }
    }
    // 未启用「移入回收站」时，点菜单项 → 打开设置页 Cockpit→会话 分区并高亮该开关。
    const settingsJumpStore = (() => {
      const subs = new Set();
      return {
        cur: null,
        subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
        emit() { for (const fn of Array.from(subs)) { try { fn(); } catch (e) { /* ignore */ } } },
        request(tab, row) { this.cur = { tab: tab, row: row, at: Date.now() }; this.emit(); },
      };
    })();
    function openCockpitSettingsTo(tab, row) {
      settingsJumpStore.request(tab, row);
      const q = (sel) => { try { return document.querySelector(sel); } catch (e) { return null; } };
      const clickEl = (el) => { try { el.click(); return true; } catch (e) { return false; } };
      const findBtn = (pred) => Array.from(document.querySelectorAll('button,[role="menuitem"],a')).find(pred);
      const gotoSection = () => {
        const navLabel = t('settings.nav');
        const nav = findBtn((e) => (e.textContent || '').trim() === navLabel);
        if (nav) clickEl(nav);
        settingsJumpStore.emit();
      };
      if (q(`[class*="${NS}-set"]`)) { gotoSection(); return; }
      const acct = q('button[aria-label="Account menu"]');
      if (acct) clickEl(acct);
      setTimeout(() => {
        const item = findBtn((e) => /^(Settings|设置|Preferences|首选项)$/.test((e.textContent || '').trim()));
        if (item) clickEl(item);
        setTimeout(gotoSection, 420);
      }, 260);
    }
    let __dskTabMenuCloseMirror = null;
    function trashTabSession(sessionId, title) {
      try {
        const body = JSON.stringify({ op: 'trash', sessionId: sessionId, title: title || '' });
        return fetch('/api/session-trash', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: body })
          .then((r) => r.json().catch(() => null))
          .then((res) => {
            const failed = !!(res && (res.ok === false || res.success === false || res.error));
            if (!failed) { try { if (__dskTabMenuCloseMirror) __dskTabMenuCloseMirror(sessionId); } catch (e) { /* ignore */ } }
            else showTabToast(t('tabMenu.failed'));
            return !failed;
          })
          .catch(() => { showTabToast(t('tabMenu.failed')); return false; });
      } catch (e) { showTabToast(t('tabMenu.failed')); return Promise.resolve(false); }
    }
    function registerTabMenuActions(ctx) {
      ctx.inject(['sidebarRight'], (scope) => {
        const sidebarRight = scope && scope.sidebarRight;
        const closeMirrorTabs = (sessionId) => {
          try {
            const list = sidebarRight && typeof sidebarRight.tabsIn === 'function' ? sidebarRight.tabsIn(sessionId) : [];
            for (const tab of (Array.isArray(list) ? list : [])) {
              if (!tab || tab.kind !== MIRROR_KIND) continue;
              try { sidebarRight.closeIn(sessionId, tab.id); } catch (e) { /* ignore */ }
            }
          } catch (e) { /* ignore */ }
        };
        try { __dskTabMenuCloseMirror = closeMirrorTabs; } catch (e) { /* ignore */ }
        const archiveSession = (sessionId) => {
          try {
            const workspaces = readService(ctx, 'workspaces');
            if (workspaces && typeof workspaces.archiveSession === 'function') {
              Promise.resolve(workspaces.archiveSession(sessionId, { stopActivity: true })).catch((e) => { console.warn(LOG, 'archive failed:', e && e.message ? e.message : e); });
            }
          } catch (e) { /* ignore */ }
          // 只归档「被点的那一个会话」：不再在这里批量关闭它的并排 mirror 页签。
          // 关闭动作交给 installMirrorArchive 的 workspaces.list 订阅——它按
          // tab.contentId 精确匹配被归档会话，只关该会话自己的那一列，不会把整组拆散。
        };
        const trashSession = (sessionId, title) => {
          try {
            const body = JSON.stringify({ op: 'trash', sessionId: sessionId, title: title || '' });
            return fetch('/api/session-trash', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: body })
              .then((r) => r.json().catch(() => null))
              .then((res) => {
                const failed = !!(res && (res.ok === false || res.success === false || res.error));
                if (!failed) closeMirrorTabs(sessionId);
                else showTabToast(t('tabMenu.failed'));
                return !failed;
              })
              .catch(() => { showTabToast(t('tabMenu.failed')); return false; });
          } catch (e) { showTabToast(t('tabMenu.failed')); return Promise.resolve(false); }
        };
        const makeItem = (kind) => (props) => {
          const archiveOn = usePref(PREF_KEYS.tabMenuArchive, true);
          const deleteOn = usePref(PREF_KEYS.tabMenuDelete, false);
          // 目标会话：默认是「本右栏所属会话 (owner)」。但如果右键的是「并列列页签」
          // (MIRROR_KIND)，真正要归档/删除的是「这一列里被并排显示的那个会话」，而不是
          // owner 会话——否则会出现「归档会话2的列，却把会话1(主人)归档了、两列一起消失」
          // 的错位（用户 2026-11-17 反馈）。真实会话 id 藏在 tab.contentId 里。
          let sessionId = props && props.sessionId;
          let mirrorSessionId = null;
          try {
            const tab = props && props.tab;
            if (tab && tab.kind === MIRROR_KIND) {
              const parsed = parseMirrorAddress(tab.contentId);
              if (parsed && parsed.sessionId) { mirrorSessionId = parsed.sessionId; sessionId = mirrorSessionId; }
            }
          } catch (e) { /* ignore */ }
          if (!sessionId) return null;
          if (kind === 'archive' && !archiveOn) return null;
          // 删除项始终显示：未启用时点击会跳转到设置页对应开关（见 onClick）。
          let title = '';
          if (mirrorSessionId) {
            try {
              const sess = readService(ctx, 'sessions');
              const list = sess && sess.list && typeof sess.list.getSnapshot === 'function' ? sess.list.getSnapshot() : null;
              const row = list && list.byId ? list.byId[mirrorSessionId] : null;
              if (row) title = String(row.displayTitle || row.title || '').trim();
            } catch (e) { /* ignore */ }
          }
          if (!title) {
            try {
              const snap = props && typeof props.useSession === 'function' ? props.useSession((st) => st) : null;
              if (snap) title = String(snap.displayTitle || snap.title || '').trim();
            } catch (e) { /* ignore */ }
          }
          const dismiss = () => { try { props && props.dismiss && props.dismiss(); } catch (e) { /* ignore */ } };
          if (kind === 'archive') {
            return h('button', {
              type: 'button', role: 'menuitem', className: `${NS}-tabmenu-item ${NS}-is-sep`,
              onClick: () => { dismiss(); showTabConfirm({ title: t('tabMenu.archiveTitle'), desc: t('tabMenu.archiveDesc'), confirmText: t('tabMenu.confirmArchive'), danger: false, onConfirm: () => archiveSession(sessionId) }); },
            }, h(IconArchiveBox, { size: 16 }), h('span', null, t('tabBar.archive')));
          }
          return h('button', {
            type: 'button', role: 'menuitem', className: `${NS}-tabmenu-item is-danger`,
            onClick: () => { dismiss(); if (!deleteOn) { openCockpitSettingsTo('plugins', 'tabMenuDelete'); showTabToast(t('tabMenu.deleteNeedEnable')); return; } showTabConfirm({ title: t('tabMenu.deleteTitle'), desc: t('tabMenu.deleteDesc'), confirmText: t('tabMenu.confirmDelete'), danger: true, onConfirm: () => { trashSession(sessionId, title); } }); },
          }, h(IconTrash, { size: 16 }), h('span', null, t('tabMenu.deleteSession')));
        };
        const disposeArchive = ctx.slots.inject('sidebar.right.tab.menu.item', () =>
          ctx.slots.register({ name: 'sidebar.right.tab.menu.item', id: `${NS}-tab-archive`, order: 600 }, makeItem('archive')));
        ctx.effect(() => disposeArchive, 'dsh-cockpit: tab archive menu item');
        const disposeDelete = ctx.slots.inject('sidebar.right.tab.menu.item', () =>
          ctx.slots.register({ name: 'sidebar.right.tab.menu.item', id: `${NS}-tab-delete`, order: 610 }, makeItem('delete')));
        ctx.effect(() => disposeDelete, 'dsh-cockpit: tab delete menu item');
      });
    }
    let railState = null;
    function railLegacyPresent() {
      if (window[RAIL.legacySentinel]) return true;
      if (document.getElementById(RAIL.legacyBtnId)) return true;
      return document.querySelector(RAIL.legacyCss) !== null;
    }
    // 找一个「当前可见的展开/收起入口」：桌面端收起是整列隐藏，此时可见入口是
    // [data-sidebar-opener]（HeaderLeadingControls，仅列隐藏时挂载、紧挨红绿灯）；
    // 非抽屉/留轨道形态则是侧栏列内的 [data-sidebar-toggle]。优先返回可见元素。
    function railOpenControl() {
      const cands = [
        document.querySelector('[data-sidebar-opener]'),
        document.querySelector('[data-sidebar-toggle]'),
      ];
      for (const el of cands) if (el && el.offsetParent !== null) return el;
      return cands[0] || cands[1] || null;
    }
    function railOfficialToggle() {
      const scope = document.querySelector(RAIL.frameSel);
      if (!scope) return null;
      const opener = scope.querySelector('[data-sidebar-opener]');
      if (opener && opener.offsetParent !== null) return opener;
      for (const b of scope.querySelectorAll('button[aria-label]')) {
        if (b.classList.contains('astb-sidebar-toggle')) continue;
        if (b.offsetParent === null) continue; // 隐藏列里的 toggle 点不到，跳过
        const label = String(b.getAttribute('aria-label') || '');
        if (/打开|展开|open|expand/i.test(label) && !/收起|collapse/i.test(label)) return b;
      }
      return null;
    }
    function railExpandSidebar() {
      const qol = document.querySelector(RAIL.qolSel);
      if (qol) { qol.click(); return true; }
      const tgl = railOfficialToggle();
      if (tgl) { tgl.click(); return true; }
      return false;
    }
    function railEnsureButton() {
      // HMR 后 DOM 里的旧按钮带着旧闭包的监听（hover 会调到已废弃的 railState），
      // 一律拆掉重建，保证监听绑在本实例上。
      const stale = document.getElementById(RAIL.btnId);
      if (stale) {
        try { stale.remove(); } catch (_) { /* ignore */ }
      }
      const btn = document.createElement('button');
      btn.id = RAIL.btnId;
      btn.className = `${NS}-rail-btn`;
      btn.type = 'button';
      btn.title = t('rail.expand');
      btn.setAttribute('aria-label', t('rail.expand'));
      btn.innerHTML = RAIL.iconSvg;
      btn.style.display = 'none';
      btn.addEventListener('click', () => {
        try {
          railExpandSidebar();
        } catch (e) {
          console.warn(LOG, 'rail: expand failed:', e?.message ?? e);
        }
      });
      document.body.appendChild(btn);
      return btn;
    }
    // 主标题栏不在（关掉「标题栏导航」/ 空白态）时，按钮只能当 fixed 浮块。
    // 死坐标会「偏上 + 左宽右窄」：只读宿主会话标题 crumb 的 rect，
    //   · 垂直：按钮中线与 crumb 中线对齐（crumb padding:4px 8px，中线天然重合）
    //   · 水平：left = (文字左缘 - 按钮宽) / 2 → 左留白 == 右留白
    // 不写宿主样式、不改宿主 DOM，只写按钮自己的 style（值变了才写，observer 幂等）。
    function railFreePosition() {
      const crumb = document.querySelector('header[data-window-drag] [class*="crumbCurrent"]');
      const r = crumb && crumb.getBoundingClientRect();
      if (!r || (!r.width && !r.height)) return null;
      const btnW = 20;
      const padLeft = parseFloat(window.getComputedStyle(crumb).paddingLeft) || 8; // 实读 crumb 左内距
      const textLeft = r.left + padLeft;
      return {
        left: Math.max(4, Math.round((textLeft - btnW) / 2)),
        top: Math.max(4, Math.round(r.top + (r.height - btnW) / 2)),
      };
    }
    // 直接把按钮挂进标题栏 flex 流（📁 工作区按钮左边），位置由布局决定，不算坐标、不写宿主样式。
    // React 重渲染可能重建标题栏，故每轮比对父节点；已就位就不写 DOM，避免触发自己的 observer 自激。
    function railMountButton(btn) {
      const host = document.querySelector(RAIL.titlebarSel);
      const parent = host || document.body;
      if (btn.parentElement !== parent) parent.prepend(btn);
      const free = host ? '0' : '1';
      if (btn.dataset.free !== free) btn.dataset.free = free;
      // 只有 free 模式才需要算坐标；流内模式把 inline 坐标清掉，交回 flex 布局。
      const pos = free === '1' ? railFreePosition() : null;
      const l = pos ? `${pos.left}px` : '';
      const t = pos ? `${pos.top}px` : '';
      if (btn.style.left !== l) btn.style.left = l;
      if (btn.style.top !== t) btn.style.top = t;
    }
