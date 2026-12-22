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
    function railFlyEmpty(doc) {
      const el = doc.createElement('div');
      el.className = `${NS}-rail-flyout-empty`;
      el.textContent = t('rail.flyout.empty');
      return el;
    }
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
    // 收起态悬浮唤出：mac 桌面版默认关闭（宿主 seat 的展开按钮已够用，不再硬塞第二个入口）；
    // 其它平台沿用旧默认（常开）。用户可在设置里手动打开，绝不强制出现。
    function railFlyoutDefault() {
      return document.documentElement.dataset.platform === 'darwin' ? false : true;
    }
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
    function railFlyClose(state) {
      if (!state) return;
      if (state.flyOpenTimer) { clearTimeout(state.flyOpenTimer); state.flyOpenTimer = 0; }
      if (state.flyCloseTimer) { clearTimeout(state.flyCloseTimer); state.flyCloseTimer = 0; }
      state.flyOpen = false;
      if (state.flyEl && state.flyEl.dataset.on !== '0') state.flyEl.dataset.on = '0';
    }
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
    // 只还原仍是「我们写的 important」的元素（0px 清轨或按比例收窄都算）；宿主已重新接管（非 important）时不动，免得破坏布局。
    function railRestoreGrid(state) {
      for (const [el, original] of state.originals) {
        try {
          const cur = el.style.gridTemplateColumns || '';
          if (el.style.getPropertyPriority('grid-template-columns') === 'important') {
            if (original === '') el.style.removeProperty('grid-template-columns');
            else el.style.setProperty('grid-template-columns', original);
          }
        } catch (e) {
          console.warn(LOG, 'rail: restore failed:', e?.message ?? e);
        }
      }
      state.originals.clear();
    }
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
    function railPatchFrame() {
      if (!railState) return;
      const el = document.querySelector(RAIL.frameSel);
      const btn = railState.btn;
      const legacy = railLegacyPresent();
      const qol = document.querySelector(RAIL.qolSel);
      // 「侧边栏导航」只管悬浮唤出这一条导航入口；「隐藏轨道」「左轨收窄」是独立的外观开关，不受它约束
      // （否则切到标题栏/标签页导航后，左侧栏轨道页签里的开关会整片失效）。
      const master = readBoolPref(PREF_KEYS.railNav, true);
      const zeroOn = readBoolPref(PREF_KEYS.railZero, false);
      const narrowOn = readBoolPref(PREF_KEYS.railNarrow, true);
      const narrowPct = clampNum(readPref(PREF_KEYS.railNarrowPct, 67), 40, 100, 67);
      const railGapPx = clampNum(readPref(PREF_KEYS.railGap, 9), 2, 24, 9);
      const flyOn = master && readBoolPref(PREF_KEYS.railFlyout, railFlyoutDefault());
      const isDarwin = document.documentElement.dataset.platform === 'darwin';
      const hostToggle = railOpenControl();
      // 旧包或 qol 汉堡在场 → 隐藏兜底按钮，避免出现两个展开入口。
      // 「清轨」关闭时兜底按钮也不显示（轨道还在，宿主自带图标可用）。
      // mac 收起态：宿主已提供可见展开入口（[data-sidebar-opener] 或 [data-sidebar-toggle]）时就复用它，不再自建，彻底消除「两个展开入口」。
      const show = !!el && !legacy && !qol && zeroOn && !(isDarwin && !!hostToggle);
      railMountButton(btn);
      // 没有可用的收起态/悬浮入口时把浮层收起来。
      if (!el || legacy || !flyOn) railFlyClose(railState);
      // 既不清轨、也没真正收窄（未开或选了标准 100%）→ 把之前写过的 grid 还原；
      // 清轨关闭时把悬停唤出绑到宿主自带的可见展开入口（opener 优先）；mac 清轨开但复用了宿主入口时也要绑上（此时无自建按钮）。
      if (!zeroOn && (!narrowOn || narrowPct >= 100)) railRestoreGrid(railState);
      railBindHostToggle(railState, !!el && !legacy && flyOn && (!zeroOn || (isDarwin && !!hostToggle)));
      const display = show ? '' : 'none';
      if (btn.style.display !== display) btn.style.display = display;
      const on = show ? '1' : '0';
      if (btn.dataset.on !== on) btn.dataset.on = on;
      // onClass 收起态标记：撤掉工作区按钮的负 margin，避免两个按钮贴一起。
      const root = document.documentElement;
      if (root.classList.contains(RAIL.onClass) !== show) root.classList.toggle(RAIL.onClass, show);
      if (railState.flyOpen) railFlyPosition(railState);
      // 元素上下间距：轨道可见时始终生效（不依赖是否收窄），清轨时撤掉。
      const spacingActive = !zeroOn && !!el && !legacy;
      if (root.classList.contains(RAIL.spacingClass) !== spacingActive) root.classList.toggle(RAIL.spacingClass, spacingActive);
      if (spacingActive) root.style.setProperty('--dsh-cockpit-rail-gap', `${railGapPx}px`);
      // 收窄生效（且不是标准档 100%）→ 挂标记，让 CSS 按 --dsh-cockpit-rail-s 等比缩小控件与图标。
      const narrowActive = narrowOn && !zeroOn && narrowPct < 100 && !!el && !legacy;
      if (root.classList.contains(RAIL.narrowClass) !== narrowActive) root.classList.toggle(RAIL.narrowClass, narrowActive);
      if (legacy || !el) return;
      const cur = el.style.gridTemplateColumns || '';
      const priorityOurs = el.style.getPropertyPriority('grid-template-columns') === 'important';
      // 当前若已是「我们写的 important」，要以改前的原值为基准算宽度，否则 0px/窄值会滚雪球。
      const base = (priorityOurs && railState.originals.has(el)) ? (railState.originals.get(el) || cur) : cur;
      const m = base.match(/^(\S+)\s+([\s\S]+)$/);
      if (!m) return;
      const natural = parseFloat(m[1]);
      // 只在收起态轨道（56px 这类窄值）上动手：展开态三栏里的 280px 首列不碰；0/非数值也跳过。
      if (!Number.isFinite(natural) || natural <= 0 || natural > 120) return;
      let targetPx;
      if (zeroOn) targetPx = 0;
      else if (narrowOn && narrowPct < 100) targetPx = Math.max(24, Math.round((natural * narrowPct) / 100));
      else return;
      // 图标/控件按 目标宽度/宿主 56px 等比缩放，padding 也按同一比例收。
      if (narrowActive) root.style.setProperty('--dsh-cockpit-rail-s', (targetPx / natural).toFixed(4));
      const head = `${targetPx}px `;
      // 已是目标值 → 短路，避免改写自身再触发 MutationObserver 形成死循环。
      if (cur.startsWith(head)) return;
      // 记下改前的值（仅当当前不是我们写的 important 时才记），关闭开关 / 卸载时还原宿主原样。
      if (!priorityOurs && !railState.originals.has(el)) railState.originals.set(el, cur);
      el.style.setProperty('grid-template-columns', head + m[2], 'important');
    }
    function railStop() {
      if (!railState) return;
      const state = railState;
      railState = null;
      try { state.obs.disconnect(); } catch (_) { /* ignore */ }
      // 浮层相关：定时器、文档监听、数据订阅、节点本身都要清干净（DOM 级没有 effect cleanup）。
      if (state.flyOpenTimer) clearTimeout(state.flyOpenTimer);
      if (state.flyCloseTimer) clearTimeout(state.flyCloseTimer);
      if (state.onDocDown) document.removeEventListener('pointerdown', state.onDocDown, true);
      if (state.onKey) document.removeEventListener('keydown', state.onKey);
      for (const un of state.unsubs ?? []) {
        try { if (typeof un === 'function') un(); } catch (_) { /* ignore */ }
      }
      try { if (state.flyEl) state.flyEl.remove(); } catch (_) { /* ignore */ }
      state.flyEl = null;
      try { document.getElementById(RAIL.flyId)?.remove(); } catch (_) { /* ignore */ }
      if (state.onResize) window.removeEventListener('resize', state.onResize);
      try { document.documentElement.classList.remove(RAIL.onClass); } catch (_) { /* ignore */ }
      try { document.documentElement.classList.remove(RAIL.narrowClass); } catch (_) { /* ignore */ }
      try { document.documentElement.classList.remove(RAIL.spacingClass); } catch (_) { /* ignore */ }
      if (state.onDomReady) document.removeEventListener('DOMContentLoaded', state.onDomReady);
      for (const b of state.hostBinds || []) {
        try { b.el.removeEventListener('mouseenter', b.enter); b.el.removeEventListener('mouseleave', b.leave); } catch (_) { /* ignore */ }
      }
      state.hostBinds = [];
      state.hostEl = null;
      railRestoreGrid(state);
      try { state.btn.remove(); } catch (_) { /* ignore */ }
    }
    function railStart(ctx, sources) {
      if (railState) return;
      if (railLegacyPresent()) {
        console.log(LOG, 'rail: legacy dsh-rail-zero active, stand down');
        return;
      }
      const btn = railEnsureButton();
      // 悬浮唤出浮层（按钮每次都是新建的，直接绑）。
      btn.addEventListener('mouseenter', () => railFlyHover(true));
      btn.addEventListener('mouseleave', () => railFlyHover(false));
      // HMR 留下的旧浮层节点同样带旧监听，拆掉让 railFlyEnsure 重建。
      try { document.getElementById(RAIL.flyId)?.remove(); } catch (_) { /* ignore */ }
      const obs = new MutationObserver(() => {
        try {
          railPatchFrame();
        } catch (e) {
          console.warn(LOG, 'rail: patch failed:', e?.message ?? e);
        }
      });
      const onResize = () => {
        try {
          railPatchFrame();
        } catch (e) {
          console.warn(LOG, 'rail: resize failed:', e?.message ?? e);
        }
      };
      // 点浮层外面 / 按 Esc 收起；点按钮与浮层内部不关（按钮自己的 click 是「展开侧栏」）。
      const onDocDown = (e) => {
        const st = railState;
        if (!st || !st.flyOpen) return;
        const target = e.target;
        if (st.btn && st.btn.contains(target)) return;
        if (st.flyEl && st.flyEl.contains(target)) return;
        if (tintPanelNode.current && tintPanelNode.current.contains(target)) return;
        railFlyClose(st);
      };
      const onKey = (e) => {
        const st = railState;
        if (!st || !st.flyOpen) return;
        if (e.key === 'Escape') railFlyClose(st);
      };
      document.addEventListener('pointerdown', onDocDown, true);
      document.addEventListener('keydown', onKey);
      const unsubs = [];
      const refresh = () => {
        if (railState && railState.flyOpen) railFlyRender(railState);
      };
      for (const src of [sources && sources.workspaces, sources && sources.sessions, (() => { try { const u = readService(ctx, 'uiSession'); return u && u.sessionStatus; } catch (_) { return undefined; } })()]) {
        if (src && typeof src.subscribe === 'function') {
          try { unsubs.push(src.subscribe(refresh)); } catch (_) { /* ignore */ }
        }
      }
      try { unsubs.push(store.subscribe(refresh)); } catch (_) { /* ignore */ }
      try { unsubs.push(viewSessionStore.subscribe(refresh)); } catch (_) { /* ignore */ }
      prefListeners.add(refresh);
      unsubs.push(() => prefListeners.delete(refresh));
      const state = { ctx, sources: sources || {}, obs, btn, originals: new Map(), onDomReady: null, onResize, onDocDown, onKey, unsubs, flyEl: null, flyOpen: false, flyOpenTimer: 0, flyCloseTimer: 0, hostEl: null, hostBinds: [] };
      railState = state;
      window.addEventListener('resize', onResize);
      const start = () => {
        if (railState !== state) return; // 启动前已被关掉
        obs.observe(document.body, {
          attributes: true,
          attributeFilter: ['style', 'data-sidebar-collapsed'],
          childList: true,
          subtree: true,
        });
        railPatchFrame();
      };
      if (document.body) start();
      else {
        state.onDomReady = () => { state.onDomReady = null; start(); };
        document.addEventListener('DOMContentLoaded', state.onDomReady, { once: true });
      }
    }
    // 设置页第 7 个开关走 prefs 订阅：关闭即时停，卸载时由 fiber disposer 完整还原。
    function installCollapsedRail(ctx, sources) {
      const sync = () => {
        // 「侧边栏导航」只管悬浮唤出；「隐藏轨道」「左轨收窄」是独立外观开关，切换任何导航方式都要继续生效。
        const master = readBoolPref(PREF_KEYS.railNav, true);
        const narrowOn = readBoolPref(PREF_KEYS.railNarrow, true);
        const zeroOn = readBoolPref(PREF_KEYS.railZero, false);
        const flyOn = master && readBoolPref(PREF_KEYS.railFlyout, railFlyoutDefault());
        const needRail = zeroOn || flyOn;
        if (narrowOn || needRail) {
          railStart(ctx, sources);
          // 开关拨动不会改 DOM，observer 不触发，这里主动补一次，让「关清轨」立即还原宿主 grid。
          if (railState) railPatchFrame();
        } else railStop();
        // 浮层开关关掉 → 立即收起已弹出的浮层（清轨本身不受影响）。
        if (!flyOn) railFlyClose(railState);
      };
      sync();
      prefListeners.add(sync);
      ctx.effect(() => () => {
        prefListeners.delete(sync);
        railStop();
      }, 'dsh-cockpit: collapsed rail');
    }
    function clampNum(v, min, max, fallback) {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
    }
    function basename(path) {
      if (typeof path !== 'string' || path === '') return '';
      const parts = path.split('/');
      return parts[parts.length - 1] || path;
    }
    function findWorkspaceIdOfSession(data, sessionId) {
      if (!data?.ok || typeof sessionId !== 'string' || sessionId === '') return null;
      const hit = (data.workspaces ?? []).find((w) => Array.isArray(w.sessionIds) && w.sessionIds.includes(sessionId));
      return hit ? hit.id : null;
    }
