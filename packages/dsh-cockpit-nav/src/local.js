// @@stmt:0
    // ---------- 侧栏收起清轨（DOM 级，不走 slot） ----------
    // 搬自独立插件 dsh-rail-zero 0.1.0：宿主在 Windows/Linux 收起侧栏后仍留一条
    // 56px 空轨道，这里只把 frame 的 grid-template-columns 首段改成 0px（右列不动）。
    // React 重渲染会重建内联样式，故每次 body 变动都重新应用；0px 短路防自激。
    // 运行时标识一律用 dsh-cockpit 前缀，避免与用户仍装着的旧包撞节点；
    // 检测到旧包在场则整体让位（不建第二个入口、不碰同一列样式）。
    const RAIL = {
      frameSel: '[data-sidebar-collapsed]',
      qolSel: '.astb-sidebar-toggle',
      btnId: `${NS}-rail-btn`,
      legacyBtnId: 'dsh-rail-zero-btn',
      legacySentinel: '__DSH_RAIL_ZERO_ACTIVE__',
      legacyCss: 'style[data-plugin-css="dsh-rail-zero/btn"]',
      onClass: `${NS}-rail-on`,
      narrowClass: `${NS}-rail-narrow`,
      spacingClass: `${NS}-rail-spacing`,
      // 只认「工作区/会话主标题栏」这个专属锚点：会话菜单/运行中动效在右侧工具区也用
      // .dsh-cockpit-titlebar，关掉「标题栏导航」后主容器不渲染、右侧容器还在，若用泛用 class
      // 会把兜底按钮 prepend 到会话标题右侧。用专属 class 时此处回落左上角 fixed 浮块。
      titlebarSel: `.${NS}-titlebar-main`,
      flyId: `${NS}-rail-flyout`,
      flyWidth: 260,
      flyOpenDelay: 120,
      flyCloseDelay: 200,
      // 工作区行图标：与 React 版 IconFolder / IconFolderOpen 同一套 primitives path，
      // 浮层是 DOM 拼的，拿不到 React 组件，只能存成内联字符串。
      folderSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke-width="1" aria-hidden="true"><path d="M1.50439 3.11059C1.50439 2.55831 1.95211 2.1106 2.50439 2.1106H5.43389C5.67773 2.1106 5.91318 2.19969 6.09593 2.36113L7.71649 3.79265C7.89924 3.95409 8.1347 4.04319 8.3785 4.04319H13.4958C14.0481 4.04319 14.4958 4.4909 14.4958 5.04319V12.8894C14.4958 13.4417 14.0481 13.8894 13.4958 13.8894H2.50439C1.95211 13.8894 1.50439 13.4417 1.50439 12.8894V4.04319V3.11059Z" stroke="currentColor"></path></svg>',
      folderOpenSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16" fill="none" aria-hidden="true"><path d="M2.55912 7.93683C2.67584 7.49906 3.0723 7.19446 3.52536 7.19446H13.6491C14.3061 7.19446 14.7846 7.81725 14.6153 8.45209L13.4411 12.856C13.3244 13.2938 12.9279 13.5984 12.4748 13.5984H2.35113C1.69411 13.5984 1.21562 12.9756 1.38489 12.3407L2.55912 7.93683Z" fill="currentColor" opacity="0.16"></path><path d="M13.6491 6.69446C14.6346 6.69453 15.3522 7.62895 15.0983 8.58118L13.9245 12.9845C13.7494 13.6412 13.1539 14.0988 12.4743 14.0988H2.35126C1.36574 14.0988 0.648153 13.1643 0.902044 12.212L2.07587 7.80774C2.25102 7.15128 2.84567 6.69455 3.52509 6.69446H13.6491ZM3.52509 7.69446C3.29865 7.69455 3.10004 7.84674 3.04169 8.06555L1.86786 12.4698C1.78345 12.7872 2.02285 13.0988 2.35126 13.0988H12.4743C12.7007 13.0988 12.8992 12.9463 12.9577 12.7277L14.1325 8.32336C14.2171 8.00598 13.9776 7.69453 13.6491 7.69446H3.52509Z" fill="currentColor"></path><path d="M4.7666 1.90137C5.13227 1.90144 5.48571 2.03525 5.75977 2.27734L7.27246 3.61328C7.36379 3.69382 7.48174 3.73828 7.60352 3.73828H12.3994C13.2276 3.73841 13.8993 4.41005 13.8994 5.23828V6.7168C13.8183 6.70327 13.735 6.69436 13.6494 6.69434H12.8994V5.23828C12.8993 4.96233 12.6754 4.73841 12.3994 4.73828H7.60352C7.23781 4.73828 6.88446 4.60438 6.61035 4.3623L5.09766 3.02637C5.00636 2.94576 4.88838 2.90144 4.7666 2.90137H2.0498C1.77366 2.90137 1.5498 3.12523 1.5498 3.40137V9.78223L0.902344 12.2119C0.648452 13.1642 1.36604 14.0986 2.35156 14.0986H2.0498C1.2214 14.0986 0.549838 13.427 0.549805 12.5986V3.40137C0.549805 2.57294 1.22138 1.90137 2.0498 1.90137H4.7666Z" fill="currentColor"></path></svg>',
      // 宿主官方侧栏展开图标（primitives / panel-left-outline, regular，16px 描边），与左侧栏同款。
      iconSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none" stroke-width="1" aria-hidden="true"><path d="M13.5 1.5H2.5C1.94772 1.5 1.5 1.94772 1.5 2.5V13.5C1.5 14.0523 1.94772 14.5 2.5 14.5H13.5C14.0523 14.5 14.5 14.0523 14.5 13.5V2.5C14.5 1.94772 14.0523 1.5 13.5 1.5Z" stroke="currentColor"></path><path d="M5.5 1.5V14.5" stroke="currentColor"></path></svg>',
    };

// @@stmt:1
    let railState = null;

// @@stmt:2
    function railLegacyPresent() {
      if (window[RAIL.legacySentinel]) return true;
      if (document.getElementById(RAIL.legacyBtnId)) return true;
      return document.querySelector(RAIL.legacyCss) !== null;
    }

// @@stmt:3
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

// @@stmt:4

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

// @@stmt:5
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

// @@stmt:6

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

// @@stmt:7
    // ---------- 收起态悬浮浮层：工作区 + 会话快切（纯 DOM） ----------
    // 用户需求（2026-11-09）：鼠标悬浮展开按钮 → 贴左缘弹出工作区/会话列表，鼠标可移入点选，
    // 移开 200ms 自动收起；独立的「收起时悬浮唤出」开关控制启停。
    // 按钮是 DOM 级节点（不占 slot），浮层也只能用 DOM 拼；数据与标题栏下拉同源：
    // 官方 client store 快照 + buildSessionRows，点击走 openWorkspace / openSession。
    function railFlyData(state) {
      const src = state.sources || {};
      const wsSnap = src.workspaces && typeof src.workspaces.getSnapshot === 'function' ? src.workspaces.getSnapshot() : null;
      const sessSnap = src.sessions && typeof src.sessions.getSnapshot === 'function' ? src.sessions.getSnapshot() : null;
      // 会话状态 Map<id,{running,pendingInteraction,completionUnread}>：与「会话下拉/标签页」同源，
      // 优先于 sessSnap.running，保证浮层左侧状态标识（运行中旋转圈）实时准确。
      let statuses = null;
      try {
        const uis = readService(state.ctx, 'uiSession');
        statuses = uis && uis.sessionStatus && typeof uis.sessionStatus.getSnapshot === 'function' ? uis.sessionStatus.getSnapshot() : null;
      } catch (_) { /* render 阶段无 inject 上下文，退回 sessSnap.running */ }
      const data = store.data;
      const official = !!(wsSnap && wsSnap.phase === 'ready');
      const currentId = viewSessionStore.value ?? mainViewSessionId(sessSnap);
      let wsItems = [];
      let rows = [];
      let currentWsId = null;
      if (official) {
        const items = wsSnap.items ?? [];
        currentWsId = owningWorkspaceId(items, currentId) ?? recentWorkspaceIdOf(items, sessSnap && sessSnap.byId);
        wsItems = items.map((w) => ({ id: w.workspaceId ?? w.id, main: workspaceTitle(w) }));
        const built = buildSessionRows({ ctx: state.ctx, wsSnap, sessSnap, data, wsId: currentWsId, currentId, official: true, statuses });
        rows = built.rows;
        if (built.wsId) currentWsId = built.wsId;
      } else {
        currentWsId = findWorkspaceIdOfSession(data, currentId) ?? ((data?.workspaces ?? [])[0]?.id ?? null);
        wsItems = (data?.workspaces ?? []).map((w) => ({ id: w.id, main: w.title || basename(w.path) || w.id }));
        const built = buildSessionRows({ ctx: state.ctx, wsSnap: null, sessSnap: null, data, wsId: currentWsId, currentId, official: false, statuses });
        rows = built.rows;
      }
      return { wsItems, rows, currentWsId };
    }

// @@stmt:8
    function railFlyEmpty(doc) {
      const el = doc.createElement('div');
      el.className = `${NS}-rail-flyout-empty`;
      el.textContent = t('rail.flyout.empty');
      return el;
    }

// @@stmt:9
    function railFlyMark(doc, status) {
      const wrap = doc.createElement('span');
      wrap.className = `${NS}-row-status`;
      if (status === 'ongoing') {
        wrap.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="${NS}-row-spin">${spinInnerHtml()}</svg>`;
        return wrap;
      }
      if (status === 'warning' || status === 'done') {
        const dot = doc.createElement('span');
        dot.className = `${NS}-dot`;
        dot.dataset.state = status;
        wrap.appendChild(dot);
        return wrap;
      }
      // idle：空占位（维持 A 收尾①，镜像下拉 SessionStatusMark——与宿主左栏一致不画月牙，保 16px 对齐）。
      return wrap;
    }

// @@stmt:10
    function railFlyRow(doc, state, row) {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = `${NS}-rail-flyout-row`;
      if (row.current) btn.dataset.current = '1';
      btn.title = row.main || '';
      if (row.icon) {
        const ic = doc.createElement('span');
        ic.className = `${NS}-rail-flyout-ic`;
        ic.innerHTML = row.icon;
        btn.appendChild(ic);
      } else {
        btn.appendChild(railFlyMark(doc, row.status || 'idle'));
      }
      const name = doc.createElement('span');
      name.className = `${NS}-rail-flyout-name`;
      name.textContent = row.main || '';
      btn.appendChild(name);
      if (row.mirrorCount) btn.appendChild(mirrorBadgeDom(doc, row.mirrorCount));
      if (row.time) {
        const time = doc.createElement('span');
        time.className = `${NS}-rail-flyout-time`;
        time.textContent = row.time;
        btn.appendChild(time);
      }
      btn.addEventListener('click', () => {
        try {
          if (typeof row.onSelect === 'function') row.onSelect();
        } catch (e) {
          console.warn(LOG, 'rail: flyout select failed:', e?.message ?? e);
        }
        railFlyClose(state);
      });
      if (row.tintEnabled && row.tint) {
        // 2026-11-19：改回整行铺色——把色值挂到按钮上并加铺色类，由 CSS 铺满整行（行尾水滴仍可悬停取色）。
        const css = tintCss(row.tint);
        if (css) {
          btn.style.setProperty('--dsh-cockpit-tint', css);
          btn.classList.add(`${NS}-rail-flyout-row-tinted`);
        }
      }
      if (row.current && readBoolPref(PREF_KEYS.sessionTint, true) && readBoolPref(PREF_KEYS.tintActiveGlass, true)) {
        btn.classList.add(`${NS}-rail-flyout-row-glass`);
      }
      if (row.tintSessionId && row.tintEnabled) {
        const tintBtn = doc.createElement('span');
        tintBtn.className = `${NS}-rail-flyout-tint`;
        tintBtn.setAttribute('role', 'button');
        tintBtn.setAttribute('aria-label', t('tint.set'));
        tintBtn.title = t('tint.set');
        tintBtn.innerHTML = TINT_ICON_SVG;
        tintBtn.addEventListener('mouseenter', () => scheduleTintHoverOpen(row.tintSessionId, tintBtn));
        tintBtn.addEventListener('mouseleave', scheduleTintHoverClose);
        tintBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          cancelTintHoverTimers();
          tintHoverMode = false;
          openTintPicker(row.tintSessionId, tintBtn);
        });
        btn.appendChild(tintBtn);
      }
      return btn;
    }

// @@stmt:11
    function railFlyRender(state) {
      const el = state.flyEl;
      if (!el) return;
      const doc = el.ownerDocument || document;
      const { wsItems, rows, currentWsId } = railFlyData(state);
      const frag = doc.createDocumentFragment();
      const head = (text, addLabel, onAdd) => {
        const box = doc.createElement('div');
        box.className = `${NS}-rail-flyout-head`;
        const ttl = doc.createElement('span');
        ttl.className = `${NS}-rail-flyout-title`;
        ttl.textContent = text;
        box.appendChild(ttl);
        if (typeof onAdd === 'function') {
          const b = doc.createElement('button');
          b.type = 'button';
          b.className = `${NS}-rail-flyout-add`;
          b.title = addLabel || '';
          b.setAttribute('aria-label', addLabel || '');
          b.innerHTML = `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" stroke-width="1.5" stroke-linecap="round"><path d="M8 3.5v9M3.5 8h9" stroke="currentColor"></path></svg>`;
          b.addEventListener('click', (ev) => {
            try { ev.stopPropagation(); } catch (_) { /* ignore */ }
            try { onAdd(); } catch (e) { console.warn(LOG, 'rail: flyout add failed:', e?.message ?? e); }
            railFlyClose(state);
          });
          box.appendChild(b);
        }
        return box;
      };
      const sep = () => {
        const d = doc.createElement('div');
        d.className = `${NS}-rail-flyout-sep`;
        return d;
      };
      frag.appendChild(head(t('rail.flyout.workspaces'), t('workspace.add'), () => void addWorkspace(state.ctx)));
      for (const w of wsItems) {
        frag.appendChild(railFlyRow(doc, state, {
          main: w.main,
          current: w.id === currentWsId,
          icon: w.id === currentWsId ? RAIL.folderOpenSvg : RAIL.folderSvg,
          onSelect: () => openWorkspace(state.ctx, w.id),
        }));
      }
      if (!wsItems.length) frag.appendChild(railFlyEmpty(doc));
      frag.appendChild(sep());
      frag.appendChild(head(t('rail.flyout.sessions'), t('session.new'), () => void startSessionIn(state.ctx, currentWsId)));
      for (const r of rows) {
        frag.appendChild(railFlyRow(doc, state, { main: r.main, time: r.time, status: r.status, current: r.current, mirrorCount: r.mirrorCount, onSelect: r.onSelect, tint: r.tint, tintSessionId: r.tintSessionId, tintEnabled: r.tintEnabled }));
      }
      if (!rows.length) frag.appendChild(railFlyEmpty(doc));
      el.replaceChildren(frag);
    }

// @@stmt:12
    function railFlyEnsure(state) {
      let el = document.getElementById(RAIL.flyId);
      if (el) {
        state.flyEl = el;
        return el;
      }
      el = document.createElement('div');
      el.id = RAIL.flyId;
      el.className = `${NS}-rail-flyout`;
      el.dataset.on = '0';
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-label', t('rail.flyout.workspaces'));
      // 移进浮层算「仍在安全区」：清掉收起定时器，鼠标可以顺畅点选。
      el.addEventListener('mouseenter', () => railFlyHover(true));
      el.addEventListener('mouseleave', () => railFlyHover(false));
      document.body.appendChild(el);
      state.flyEl = el;
      return el;
    }

// @@stmt:13
    function railFlyPosition(state) {
      const el = state.flyEl;
      // 清轨开启时锚点是我们自己的兜底按钮；清轨关闭时锚点是宿主自带的收起图标。
      const anchor = state.hostEl || state.btn;
      if (!el || !anchor) return;
      const r = anchor.getBoundingClientRect();
      const vw = document.documentElement.clientWidth || window.innerWidth || 1024;
      const vh = document.documentElement.clientHeight || window.innerHeight || 768;
      const hostBound = !!state.hostEl && !readBoolPref(PREF_KEYS.railZero, false);
      // 锚若是桌面端收起态的「左侧栏」图标（opener，紧挨红绿灯）：用户要求下拉左边缘与图标左边缘对齐。
      const anchorIsOpener = !!(anchor.matches && anchor.matches('[data-sidebar-opener]'));
      let railW = 0;
      if (hostBound && !anchorIsOpener) {
        const frame = document.querySelector(RAIL.frameSel);
        if (frame) {
          let cols = '';
          try { cols = getComputedStyle(frame).gridTemplateColumns || ''; } catch (_) { cols = ''; }
          if (!cols) cols = frame.style.gridTemplateColumns || '';
          const first = parseFloat(cols.trim().split(/\s+/)[0]);
          if (isFinite(first) && first > 0) railW = first;
        }
      }
      let minLeft, left, width;
      if (anchorIsOpener) {
        // 与图标左边缘对齐：left 直接取 opener 的 rect.left（clamp 到 8，宽度够就贴齐）。
        minLeft = 8;
        width = Math.min(RAIL.flyWidth, Math.max(200, vw - minLeft - 16));
        left = Math.max(minLeft, Math.round(r.left || minLeft));
        left = Math.min(left, Math.max(minLeft, vw - 8 - width));
      } else {
        // 绑宿主列内 toggle 时，浮层让出整条左侧栏宽度，别盖住栏里的图标（不然点不到）。
        minLeft = hostBound ? Math.max(railW + 8, Math.round((r.right || 0) + 6)) : 8;
        width = Math.min(RAIL.flyWidth, Math.max(200, vw - minLeft - 16));
        left = Math.max(minLeft, Math.min(Math.round(r.left || minLeft), vw - 8 - width));
      }
      const top = Math.max(8, Math.round((r.bottom || 40) + 6));
      const widthPx = `${width}px`;
      const leftPx = `${left}px`;
      const topPx = `${top}px`;
      const maxPx = `${Math.min(520, Math.max(180, vh - top - 12))}px`;
      // 只在值变化时写：改 style 会触发我们自己的 MutationObserver（幂等，但别白跑）。
      if (el.style.width !== widthPx) el.style.width = widthPx;
      if (el.style.left !== leftPx) el.style.left = leftPx;
      if (el.style.top !== topPx) el.style.top = topPx;
      if (el.style.maxHeight !== maxPx) el.style.maxHeight = maxPx;
    }

// @@stmt:14

    // 收起态悬浮唤出：mac 桌面版默认关闭（宿主 seat 的展开按钮已够用，不再硬塞第二个入口）；
    // 其它平台沿用旧默认（常开）。用户可在设置里手动打开，绝不强制出现。
    function railFlyoutDefault() {
      return document.documentElement.dataset.platform === 'darwin' ? false : true;
    }

// @@stmt:15
    function railFlyOpen(state) {
      if (!state || railState !== state) return;
      if (!readBoolPref(PREF_KEYS.railNav, true)) return;
      // 悬浮唤出是独立开关；mac 默认关（见 railFlyoutDefault）。
      if (!readBoolPref(PREF_KEYS.railFlyout, railFlyoutDefault())) return;
      const zeroOn = readBoolPref(PREF_KEYS.railZero, false);
      if (zeroOn) {
        // 清轨开启：兜底按钮可见、或已把唤出绑到宿主收起图标时，才允许悬停唤出。
        const btn = state.btn;
        if ((!btn || btn.style.display === 'none') && !state.hostEl) return;
      } else if (!state.hostEl) {
        // 清轨关闭：必须已经绑定到宿主自带的收起图标。
        return;
      }
      const el = railFlyEnsure(state);
      state.flyOpen = true;
      railFlyRender(state);
      railFlyPosition(state);
      if (el.dataset.on !== '1') el.dataset.on = '1';
      try { refreshFlyoutContrast(el); } catch (e) { /* ignore */ }
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => { try { refreshFlyoutContrast(el); } catch (e) { /* ignore */ } });
    }

// @@stmt:16
    function railFlyClose(state) {
      if (!state) return;
      if (state.flyOpenTimer) { clearTimeout(state.flyOpenTimer); state.flyOpenTimer = 0; }
      if (state.flyCloseTimer) { clearTimeout(state.flyCloseTimer); state.flyCloseTimer = 0; }
      state.flyOpen = false;
      if (state.flyEl && state.flyEl.dataset.on !== '0') state.flyEl.dataset.on = '0';
    }

// @@stmt:17

    // 悬浮开合：进入按钮/浮层 → 120ms 后展开；离开 → 200ms 后收起。
    // 延时是为了鼠标从按钮跨到浮层（两者之间有一条视觉缝隙）时不闪烁。
    function railFlyHover(inside) {
      const state = railState;
      if (!state) return;
      if (!readBoolPref(PREF_KEYS.railNav, true) || !readBoolPref(PREF_KEYS.railFlyout, railFlyoutDefault())) {
        railFlyClose(state);
        return;
      }
      if (inside) {
        if (state.flyCloseTimer) { clearTimeout(state.flyCloseTimer); state.flyCloseTimer = 0; }
        if (!state.flyOpen && !state.flyOpenTimer) {
          state.flyOpenTimer = setTimeout(() => {
            state.flyOpenTimer = 0;
            railFlyOpen(state);
          }, RAIL.flyOpenDelay);
        }
        return;
      }
      if (state.flyOpenTimer) { clearTimeout(state.flyOpenTimer); state.flyOpenTimer = 0; }
      if (tintPanelNode.current) return; // 色板浮层开着：冻结收起，让鼠标能跨过去设色
      if (state.flyOpen && !state.flyCloseTimer) {
        state.flyCloseTimer = setTimeout(() => {
          state.flyCloseTimer = 0;
          railFlyClose(state);
        }, RAIL.flyCloseDelay);
      }
    }

// @@stmt:18

    // 清轨关闭时，把悬停唤出绑到宿主自带的「展开」入口。
    // 桌面端收起＝整列隐藏，此时可见入口是 [data-sidebar-opener]（HeaderLeadingControls）；
    // 列内的 [data-sidebar-toggle] 在被隐藏的列里、hover 不触发。故优先用 railOpenControl()。
    // React 可能重建该节点，所以每轮按需解绑/重绑（幂等，不重复挂监听）。
    function railBindHostToggle(state, want) {
      const host = want ? railOpenControl() : null;
      state.hostBinds = state.hostBinds || [];
      for (let i = state.hostBinds.length - 1; i >= 0; i -= 1) {
        const b = state.hostBinds[i];
        if (b.el !== host) {
          try { b.el.removeEventListener('mouseenter', b.enter); b.el.removeEventListener('mouseleave', b.leave); } catch (_) { /* ignore */ }
          state.hostBinds.splice(i, 1);
        }
      }
      if (!host) {
        state.hostEl = null;
        return;
      }
      state.hostEl = host;
      if (!state.hostBinds.some((b) => b.el === host)) {
        const enter = () => railFlyHover(true);
        const leave = () => railFlyHover(false);
        host.addEventListener('mouseenter', enter);
        host.addEventListener('mouseleave', leave);
        state.hostBinds.push({ el: host, enter, leave });
      }
    }

// @@stmt:19
    // nav 独立装时 theme 的 refreshFlyoutContrast 不在场；浮层调用点有 try/catch，这里给 no-op 兜底。
    function refreshFlyoutContrast() {}

// @@stmt:20

    // nav 专用收起态悬浮浮层启动器：只负责 hover 唤出与浮层生命周期，
    // 不碰轨道外观（清轨/收窄仍由 rail 包负责），两包可独立安装互不干扰。
    function installNavFlyout(ctx, sources) {
      if (railState) return;
      if (railLegacyPresent()) {
        console.log(LOG, 'nav: legacy dsh-rail-zero active, stand down');
        return;
      }
      const state = {
        ctx,
        sources: sources || {},
        btn: null,
        originals: new Map(),
        onDomReady: null,
        onResize: null,
        onDocDown: null,
        onKey: null,
        unsubs: [],
        flyEl: null,
        flyOpen: false,
        flyOpenTimer: 0,
        flyCloseTimer: 0,
        hostEl: null,
        hostBinds: [],
      };
      railState = state;
      const refresh = () => {
        if (railState === state && state.flyOpen) railFlyRender(state);
      };
      const sync = () => {
        if (railState !== state) return;
        const master = readBoolPref(PREF_KEYS.railNav, true);
        const flyOn = master && readBoolPref(PREF_KEYS.railFlyout, railFlyoutDefault());
        const el = document.querySelector(RAIL.frameSel);
        const legacy = railLegacyPresent();
        if (!flyOn || !el || legacy) {
          railFlyClose(state);
          railBindHostToggle(state, false);
          return;
        }
        railBindHostToggle(state, true);
        if (state.flyOpen) railFlyPosition(state);
      };
      const onDocDown = (e) => {
        const st = railState;
        if (!st || !st.flyOpen) return;
        const target = e.target;
        if (st.flyEl && st.flyEl.contains(target)) return;
        if (tintPanelNode && tintPanelNode.current && tintPanelNode.current.contains(target)) return;
        railFlyClose(st);
      };
      const onKey = (e) => {
        const st = railState;
        if (!st || !st.flyOpen) return;
        if (e.key === 'Escape') railFlyClose(st);
      };
      document.addEventListener('pointerdown', onDocDown, true);
      document.addEventListener('keydown', onKey);
      for (const src of [sources && sources.workspaces, sources && sources.sessions, (() => { try { const u = readService(ctx, 'uiSession'); return u && u.sessionStatus; } catch (_) { return undefined; } })()]) {
        if (src && typeof src.subscribe === 'function') {
          try { state.unsubs.push(src.subscribe(refresh)); } catch (_) { /* ignore */ }
        }
      }
      try { state.unsubs.push(store.subscribe(refresh)); } catch (_) { /* ignore */ }
      try { state.unsubs.push(viewSessionStore.subscribe(refresh)); } catch (_) { /* ignore */ }
      const unsubPref = typeof subscribePref === 'function' ? subscribePref(sync) : (subPref(sync), null);
      const start = () => {
        if (railState !== state) return;
        sync();
      };
      if (document.body) start();
      else {
        state.onDomReady = () => { state.onDomReady = null; start(); };
        document.addEventListener('DOMContentLoaded', state.onDomReady, { once: true });
      }
      // 侧栏展开入口由 React 异步渲染：installNavFlyout 首次执行时该节点可能尚未挂载，
      // railOpenControl() 返回 null → hostEl 绑不上；之后 pref 不变就不再 sync，
      // 浮层便永远唤不出。观察 DOM，节点就绪或被 React 重建时幂等重绑（有 guard 防自激）。
      let hostObserver = null;
      try {
        hostObserver = new MutationObserver(() => {
          if (railState !== state) return;
          if (state.hostEl && state.hostEl.isConnected && state.hostEl === railOpenControl()) return;
          sync();
        });
        hostObserver.observe(document.documentElement, { childList: true, subtree: true });
      } catch (_) { /* ignore */ }
      ctx.effect(() => () => {
        if (railState === state) railState = null;
        try { if (hostObserver) hostObserver.disconnect(); } catch (_) { /* ignore */ }
        if (state.flyOpenTimer) clearTimeout(state.flyOpenTimer);
        if (state.flyCloseTimer) clearTimeout(state.flyCloseTimer);
        document.removeEventListener('pointerdown', onDocDown, true);
        document.removeEventListener('keydown', onKey);
        if (state.onDomReady) document.removeEventListener('DOMContentLoaded', state.onDomReady);
        for (const un of state.unsubs) {
          try { if (typeof un === 'function') un(); } catch (_) { /* ignore */ }
        }
        try { if (typeof unsubPref === 'function') unsubPref(); } catch (_) { /* ignore */ }
        for (const b of state.hostBinds || []) {
          try { b.el.removeEventListener('mouseenter', b.enter); b.el.removeEventListener('mouseleave', b.leave); } catch (_) { /* ignore */ }
        }
        state.hostBinds = [];
        state.hostEl = null;
        railFlyClose(state);
        try { if (state.flyEl) state.flyEl.remove(); } catch (_) { /* ignore */ }
        try { document.getElementById(RAIL.flyId)?.remove(); } catch (_) { /* ignore */ }
        state.flyEl = null;
      }, 'dsh-cockpit-nav: collapsed rail flyout');
    }
