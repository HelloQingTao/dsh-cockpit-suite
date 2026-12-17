window.__ModuleLoader__.load({
  id: 'dsh-cockpit-rail',
  factory(require) {
    // factory 可能早于 core 的 apply（bundle 顺序不保证），顶层不抓 window.__dshCockpitCore，
    // 改为 apply 时轮询绑定；所有依赖 core 的值都在函数执行时读闭包变量。
    let NS, LOG, t, h, useState, useEffect, PREF_KEYS, readPref, readBoolPref, writePref, readService,
      openSession, openWorkspace, addWorkspace, startSessionIn, viewSessionStore,
      timeLabel, relativeTime, subscribePref;
    let RAIL = null;
    function bindCore(core) {
      ({
        NS, LOG, PREF_KEYS, t, h, useState, useEffect, readPref, readBoolPref, writePref, readService,
        openSession, openWorkspace, addWorkspace, startSessionIn, viewSessionStore,
        timeLabel, relativeTime, subscribePref,
      } = core || {});
      RAIL = {
        frameSel: '[data-sidebar-collapsed]',
        qolSel: '.astb-sidebar-toggle',
        btnId: `${NS}-rail-btn`,
        legacyBtnId: 'dsh-rail-zero-btn',
        legacySentinel: '__DSH_RAIL_ZERO_ACTIVE__',
        legacyCss: 'style[data-plugin-css="dsh-rail-zero/btn"]',
        onClass: `${NS}-rail-on`,
        narrowClass: `${NS}-rail-narrow`,
        spacingClass: `${NS}-rail-spacing`,
        titlebarSel: `.${NS}-titlebar-main`,
        flyId: `${NS}-rail-flyout`,
        flyWidth: 260,
        flyOpenDelay: 120,
        flyCloseDelay: 200,
        folderSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke-width="1" aria-hidden="true"><path d="M1.5 3.1C1.5 2.56 1.95 2.11 2.5 2.11H5.43c.25 0 .48.09.66.25L7.72 3.79c.18.16.42.25.66.25h5.11c.55 0 1 .45 1 1v7.79c0 .55-.45 1-1 1H2.5c-.55 0-1-.45-1-1V3.11Z" stroke="currentColor"></path></svg>',
        folderOpenSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16" fill="none" aria-hidden="true"><path d="M2.56 7.94c.12-.44.51-.74.97-.74h9.12c.66 0 1.14.62.97 1.25l-1.17 4.4c-.12.44-.51.74-.97.74H2.35c-.66 0-1.14-.62-.97-1.25l1.18-4.4Z" fill="currentColor" opacity="0.16"></path><path d="M2.56 7.94c.12-.44.51-.74.97-.74h9.12c.66 0 1.14.62.97 1.25l-1.17 4.4c-.12.44-.51.74-.97.74H2.35c-.66 0-1.14-.62-.97-1.25l1.18-4.4Z" stroke="currentColor" stroke-width="1"></path></svg>',
        iconSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none" stroke-width="1" aria-hidden="true"><path d="M13.5 1.5h-11c-.55 0-1 .45-1 1v11c0 .55.45 1 1 1h11c.55 0 1-.45 1-1v-11c0-.55-.45-1-1-1Z" stroke="currentColor"></path><path d="M5.5 1.5v13" stroke="currentColor"></path></svg>',
      };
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
    // ---------- 1. 工作区切换（conversation.header.leading） ----------

    // 宿主 workspaceDisplayTitle：默认工作区在 UI 上显示本地化名，不显示 default-workspace
    function workspaceTitle(w) {
      const raw = (w.title && w.title.trim()) || basename(w.path) || '';
      return raw === 'default-workspace' ? t('workspace.default') : raw || t('workspace.default');
    }
    function findWorkspaceIdOfSession(data, sessionId) {
      if (!data || !data.ok || typeof sessionId !== 'string' || sessionId === '') return null;
      const hit = (data.workspaces ?? []).find((w) => Array.isArray(w.sessionIds) && w.sessionIds.includes(sessionId));
      return hit ? hit.id : null;
    }
    let railState = null;
    function railLegacyPresent() {
      if (window[RAIL.legacySentinel]) return true;
      if (document.getElementById(RAIL.legacyBtnId)) return true;
      return document.querySelector(RAIL.legacyCss) !== null;
    }
    function railOfficialToggle() {
      const scope = document.querySelector(RAIL.frameSel);
      if (!scope) return null;
      for (const b of scope.querySelectorAll('button[aria-label]')) {
        if (b.classList.contains('astb-sidebar-toggle')) continue;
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
    function railMountButton(btn) {
      const host = document.querySelector(RAIL.titlebarSel);
      const parent = host || document.body;
      if (btn.parentElement !== parent) parent.prepend(btn);
      const free = host ? '0' : '1';
      if (btn.dataset.free !== free) btn.dataset.free = free;
      const pos = free === '1' ? railFreePosition() : null;
      const l = pos ? `${pos.left}px` : '';
      const tt = pos ? `${pos.top}px` : '';
      if (btn.style.left !== l) btn.style.left = l;
      if (btn.style.top !== tt) btn.style.top = tt;
    }
    // ---------- 够用版浮层数据（只用 core 公开 API + 官方 store 快照） ----------
    function railSources(ctx) {
      const sources = {};
      for (const name of ['sessions', 'workspaces']) {
        try {
          const svc = ctx.get ? ctx.get(name) : ctx[name];
          if (svc && svc.list && typeof svc.list.getSnapshot === 'function') sources[name] = svc.list;
        } catch (_) { /* ignore */ }
      }
      return sources;
    }
    function railFlyData(state) {
      const src = state.sources || {};
      const wsSnap = src.workspaces && typeof src.workspaces.getSnapshot === 'function' ? src.workspaces.getSnapshot() : null;
      const sessSnap = src.sessions && typeof src.sessions.getSnapshot === 'function' ? src.sessions.getSnapshot() : null;
      const currentId = viewSessionStore && viewSessionStore.value;
      let wsItems = [];
      let rows = [];
      let currentWsId = null;
      const items = (wsSnap && wsSnap.items) || [];
      const byId = (sessSnap && sessSnap.byId) || {};
      if (currentId) {
        const ws = items.find((w) => Array.isArray(w.sessionIds) && w.sessionIds.includes(currentId));
        if (ws) currentWsId = ws.workspaceId ?? ws.id;
      }
      if (!currentWsId && items.length) currentWsId = items[0].workspaceId ?? items[0].id;
      wsItems = items.map((w) => ({ id: w.workspaceId ?? w.id, main: workspaceTitle(w) }));
      const ws = items.find((w) => (w.workspaceId ?? w.id) === currentWsId);
      const ids = (ws && ws.sessionIds) || (sessSnap && sessSnap.ids) || [];
      const now = Date.now();
      rows = ids.map((id) => byId[id]).filter((s) => s && s.origin !== 'subagent' && (!s.blank || s.id === currentId))
        .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
        .map((s) => {
          let status = 'idle';
          try {
            const uis = readService(state.ctx, 'uiSession');
            const st = uis && uis.sessionStatus && typeof uis.sessionStatus.get === 'function' ? uis.sessionStatus.get(s.id) : null;
            const running = st ? st.running === true : s.running === true;
            const kind = st && st.pendingInteraction && st.pendingInteraction.kind;
            if (kind === 'approval' || kind === 'plan-review' || kind === 'question') status = 'warning';
            else if (running) status = 'ongoing';
            else if (st && st.completionUnread === true) status = 'done';
          } catch (_) { /* ignore */ }
          return {
            key: s.id,
            main: (s.displayTitle || s.title || '').trim() || t('session.untitled'),
            current: s.id === currentId,
            status,
            time: timeLabel ? timeLabel(s.updatedAt, now) : (relativeTime ? relativeTime(s.updatedAt) : ''),
            onSelect: () => openSession(state.ctx, s.id),
          };
        });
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
        wrap.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" class="${NS}-row-spin" aria-hidden="true"><path d="M21 12a9 9 0 1 1-6.22-8.56"></path></svg>`;
      } else if (status === 'warning' || status === 'done') {
        const dot = doc.createElement('span');
        dot.className = `${NS}-dot`;
        dot.dataset.state = status;
        wrap.appendChild(dot);
      }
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
      if (row.time) {
        const tm = doc.createElement('span');
        tm.className = `${NS}-rail-flyout-time`;
        tm.textContent = row.time;
        btn.appendChild(tm);
      }
      btn.addEventListener('click', () => {
        try { if (typeof row.onSelect === 'function') row.onSelect(); }
        catch (e) { console.warn(LOG, 'rail: flyout select failed:', e?.message ?? e); }
        railFlyClose(state);
      });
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
          b.innerHTML = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" stroke-width="1.5" stroke-linecap="round"><path d="M8 3.5v9M3.5 8h9" stroke="currentColor"></path></svg>';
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
        frag.appendChild(railFlyRow(doc, state, { main: r.main, time: r.time, status: r.status, current: r.current, onSelect: r.onSelect }));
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
      const anchor = state.hostEl || state.btn;
      if (!el || !anchor) return;
      const r = anchor.getBoundingClientRect();
      const vw = document.documentElement.clientWidth || window.innerWidth || 1024;
      const vh = document.documentElement.clientHeight || window.innerHeight || 768;
      const hostBound = !!state.hostEl && !readBoolPref(PREF_KEYS.railZero, false);
      let railW = 0;
      if (hostBound) {
        const frame = document.querySelector(RAIL.frameSel);
        if (frame) {
          let cols = '';
          try { cols = getComputedStyle(frame).gridTemplateColumns || ''; } catch (_) { cols = ''; }
          if (!cols) cols = frame.style.gridTemplateColumns || '';
          const first = parseFloat(cols.trim().split(/\s+/)[0]);
          if (isFinite(first) && first > 0) railW = first;
        }
      }
      const minLeft = hostBound ? Math.max(railW + 8, Math.round((r.right || 0) + 6)) : 8;
      const width = Math.min(RAIL.flyWidth, Math.max(200, vw - minLeft - 16));
      const left = Math.max(minLeft, Math.min(Math.round(r.left || minLeft), vw - 8 - width));
      const top = Math.max(8, Math.round((r.bottom || 40) + 6));
      const widthPx = `${width}px`;
      const leftPx = `${left}px`;
      const topPx = `${top}px`;
      const maxPx = `${Math.min(520, Math.max(180, vh - top - 12))}px`;
      if (el.style.width !== widthPx) el.style.width = widthPx;
      if (el.style.left !== leftPx) el.style.left = leftPx;
      if (el.style.top !== topPx) el.style.top = topPx;
      if (el.style.maxHeight !== maxPx) el.style.maxHeight = maxPx;
    }
    function railFlyOpen(state) {
      if (!state || railState !== state) return;
      if (!readBoolPref(PREF_KEYS.railNav, true)) return;
      const zeroOn = readBoolPref(PREF_KEYS.railZero, false);
      if (zeroOn) {
        const btn = state.btn;
        if (!btn || btn.style.display === 'none') return;
      } else if (!state.hostEl) return;
      const el = railFlyEnsure(state);
      state.flyOpen = true;
      railFlyRender(state);
      railFlyPosition(state);
      if (el.dataset.on !== '1') el.dataset.on = '1';
    }
    function railFlyClose(state) {
      if (!state) return;
      if (state.flyOpenTimer) { clearTimeout(state.flyOpenTimer); state.flyOpenTimer = 0; }
      if (state.flyCloseTimer) { clearTimeout(state.flyCloseTimer); state.flyCloseTimer = 0; }
      state.flyOpen = false;
      if (state.flyEl && state.flyEl.dataset.on !== '0') state.flyEl.dataset.on = '0';
    }
    function railFlyHover(inside) {
      const state = railState;
      if (!state) return;
      if (!readBoolPref(PREF_KEYS.railNav, true)) { railFlyClose(state); return; }
      if (inside) {
        if (state.flyCloseTimer) { clearTimeout(state.flyCloseTimer); state.flyCloseTimer = 0; }
        if (!state.flyOpen && !state.flyOpenTimer) {
          state.flyOpenTimer = setTimeout(() => { state.flyOpenTimer = 0; railFlyOpen(state); }, RAIL.flyOpenDelay);
        }
        return;
      }
      if (state.flyOpenTimer) { clearTimeout(state.flyOpenTimer); state.flyOpenTimer = 0; }
      if (state.flyOpen && !state.flyCloseTimer) {
        state.flyCloseTimer = setTimeout(() => { state.flyCloseTimer = 0; railFlyClose(state); }, RAIL.flyCloseDelay);
      }
    }
    function railRestoreGrid(state) {
      for (const [el, original] of state.originals) {
        try {
          if (el.style.getPropertyPriority('grid-template-columns') === 'important') {
            if (original === '') el.style.removeProperty('grid-template-columns');
            else el.style.setProperty('grid-template-columns', original);
          }
        } catch (e) { console.warn(LOG, 'rail: restore failed:', e?.message ?? e); }
      }
      state.originals.clear();
    }
    function railBindHostToggle(state, want) {
      const host = want ? document.querySelector('[data-sidebar-toggle]') : null;
      state.hostBinds = state.hostBinds || [];
      for (let i = state.hostBinds.length - 1; i >= 0; i -= 1) {
        const b = state.hostBinds[i];
        if (b.el !== host) {
          try { b.el.removeEventListener('mouseenter', b.enter); b.el.removeEventListener('mouseleave', b.leave); } catch (_) { /* ignore */ }
          state.hostBinds.splice(i, 1);
        }
      }
      if (!host) { state.hostEl = null; return; }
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
      const master = readBoolPref(PREF_KEYS.railNav, true);
      const zeroOn = readBoolPref(PREF_KEYS.railZero, false);
      const narrowOn = readBoolPref(PREF_KEYS.railNarrow, true);
      const narrowPct = clampNum(readPref(PREF_KEYS.railNarrowPct, 67), 40, 100, 67);
      const railGapPx = clampNum(readPref(PREF_KEYS.railGap, 9), 2, 24, 9);
      const flyOn = master;
      const show = !!el && !legacy && !qol && zeroOn;
      railMountButton(btn);
      if (!el || legacy || !flyOn) railFlyClose(railState);
      if (!zeroOn && (!narrowOn || narrowPct >= 100)) railRestoreGrid(railState);
      railBindHostToggle(railState, !zeroOn && flyOn && !!el && !legacy);
      const display = show ? '' : 'none';
      if (btn.style.display !== display) btn.style.display = display;
      const on = show ? '1' : '0';
      if (btn.dataset.on !== on) btn.dataset.on = on;
      const root = document.documentElement;
      if (root.classList.contains(RAIL.onClass) !== show) root.classList.toggle(RAIL.onClass, show);
      if (railState.flyOpen) railFlyPosition(railState);
      const spacingActive = !zeroOn && !!el && !legacy;
      if (root.classList.contains(RAIL.spacingClass) !== spacingActive) root.classList.toggle(RAIL.spacingClass, spacingActive);
      if (spacingActive) root.style.setProperty('--dsh-cockpit-rail-gap', `${railGapPx}px`);
      const narrowActive = narrowOn && !zeroOn && narrowPct < 100 && !!el && !legacy;
      if (root.classList.contains(RAIL.narrowClass) !== narrowActive) root.classList.toggle(RAIL.narrowClass, narrowActive);
      if (legacy || !el) return;
      const cur = el.style.gridTemplateColumns || '';
      const priorityOurs = el.style.getPropertyPriority('grid-template-columns') === 'important';
      const base = (priorityOurs && railState.originals.has(el)) ? (railState.originals.get(el) || cur) : cur;
      const m = base.match(/^(\S+)\s+([\s\S]+)$/);
      if (!m) return;
      const natural = parseFloat(m[1]);
      if (!Number.isFinite(natural) || natural <= 0 || natural > 120) return;
      let targetPx;
      if (zeroOn) targetPx = 0;
      else if (narrowOn && narrowPct < 100) targetPx = Math.max(24, Math.round((natural * narrowPct) / 100));
      else return;
      if (narrowActive) root.style.setProperty('--dsh-cockpit-rail-s', (targetPx / natural).toFixed(4));
      const head = `${targetPx}px `;
      if (cur.startsWith(head)) return;
      if (!priorityOurs && !railState.originals.has(el)) railState.originals.set(el, cur);
      el.style.setProperty('grid-template-columns', head + m[2], 'important');
    }
    function railStop() {
      if (!railState) return;
      const state = railState;
      railState = null;
      try { state.obs.disconnect(); } catch (_) { /* ignore */ }
      if (state.flyOpenTimer) clearTimeout(state.flyOpenTimer);
      if (state.flyCloseTimer) clearTimeout(state.flyCloseTimer);
      if (state.onDocDown) document.removeEventListener('pointerdown', state.onDocDown, true);
      if (state.onKey) document.removeEventListener('keydown', state.onKey);
      for (const un of state.unsubs ?? []) { try { if (typeof un === 'function') un(); } catch (_) { /* ignore */ } }
      try { if (state.flyEl) state.flyEl.remove(); } catch (_) { /* ignore */ }
      state.flyEl = null;
      try { document.getElementById(RAIL.flyId)?.remove(); } catch (_) { /* ignore */ }
      if (state.onResize) window.removeEventListener('resize', state.onResize);
      for (const cls of [RAIL.onClass, RAIL.narrowClass, RAIL.spacingClass]) {
        try { document.documentElement.classList.remove(cls); } catch (_) { /* ignore */ }
      }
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
      if (railLegacyPresent()) { console.log(LOG, 'rail: legacy dsh-rail-zero active, stand down'); return; }
      const btn = railEnsureButton();
      btn.addEventListener('mouseenter', () => railFlyHover(true));
      btn.addEventListener('mouseleave', () => railFlyHover(false));
      try { document.getElementById(RAIL.flyId)?.remove(); } catch (_) { /* ignore */ }
      const obs = new MutationObserver(() => {
        try { railPatchFrame(); } catch (e) { console.warn(LOG, 'rail: patch failed:', e?.message ?? e); }
      });
      const onResize = () => {
        try { railPatchFrame(); } catch (e) { console.warn(LOG, 'rail: resize failed:', e?.message ?? e); }
      };
      const onDocDown = (e) => {
        const st = railState;
        if (!st || !st.flyOpen) return;
        const target = e.target;
        if (st.btn && st.btn.contains(target)) return;
        if (st.flyEl && st.flyEl.contains(target)) return;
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
      const refresh = () => { if (railState && railState.flyOpen) railFlyRender(railState); };
      for (const src of [sources && sources.workspaces, sources && sources.sessions, (() => { try { const u = readService(ctx, 'uiSession'); return u && u.sessionStatus; } catch (_) { return undefined; } })()]) {
        if (src && typeof src.subscribe === 'function') {
          try { unsubs.push(src.subscribe(refresh)); } catch (_) { /* ignore */ }
        }
      }
      try { unsubs.push(viewSessionStore.subscribe(refresh)); } catch (_) { /* ignore */ }
      if (typeof subscribePref === 'function') unsubs.push(subscribePref(refresh));
      const state = { ctx, sources: sources || {}, obs, btn, originals: new Map(), onDomReady: null, onResize, onDocDown, onKey, unsubs, flyEl: null, flyOpen: false, flyOpenTimer: 0, flyCloseTimer: 0, hostEl: null, hostBinds: [] };
      railState = state;
      window.addEventListener('resize', onResize);
      const start = () => {
        if (railState !== state) return;
        obs.observe(document.body, { attributes: true, attributeFilter: ['style', 'data-sidebar-collapsed'], childList: true, subtree: true });
        railPatchFrame();
      };
      if (document.body) start();
      else {
        state.onDomReady = () => { state.onDomReady = null; start(); };
        document.addEventListener('DOMContentLoaded', state.onDomReady, { once: true });
      }
    }
    function installCollapsedRail(ctx) {
      const sources = railSources(ctx);
      const sync = () => {
        const master = readBoolPref(PREF_KEYS.railNav, true);
        const narrowOn = readBoolPref(PREF_KEYS.railNarrow, true);
        const zeroOn = readBoolPref(PREF_KEYS.railZero, false);
        const flyOn = master;
        const needRail = zeroOn || flyOn;
        if ((narrowOn && !zeroOn) || needRail) {
          railStart(ctx, sources);
          if (railState) railPatchFrame();
        } else railStop();
      };
      sync();
      if (typeof subscribePref === 'function') subscribePref(sync);
      try { ctx.effect(() => () => railStop(), 'dsh-cockpit-rail: collapsed rail'); } catch (_) { /* ignore */ }
    }
    // ---------- 设置页 section（rail 三个开关 + 宽度/间距，纯自绘） ----------
    function Switch({ checked, onChange, label }) {
      return h('button', {
        className: `${NS}-switch`,
        role: 'switch',
        'aria-checked': checked,
        'aria-label': label,
        onClick: () => onChange(!checked),
      });
    }
    function ToggleRow({ key, titleKey, descKey, prefKey, fallback, onToggle }) {
      const [on, setOn] = typeof useState === 'function'
        ? useState(readBoolPref(prefKey, fallback))
        : [readBoolPref(prefKey, fallback), () => {}];
      // 互斥开关（railZero↔railNarrow）写入对方 pref 后，双方 UI 都要跟着刷新。
      // writePref 会 emitPref(key)，这里订阅并按 key 过滤，避免任意 pref 写入都重绘。
      if (typeof useEffect === 'function' && typeof subscribePref === 'function') {
        useEffect(() => subscribePref((changedKey) => {
          if (changedKey && changedKey !== prefKey) return;
          const next = readBoolPref(prefKey, fallback);
          setOn((prev) => (prev === next ? prev : next));
        }), [prefKey]);
      }
      return h('div', { className: `${NS}-set-row`, key },
        h('div', { className: `${NS}-set-row-main` },
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          h('div', { className: `${NS}-set-row-desc` }, t(descKey)),
        ),
        h(Switch, {
          checked: on,
          label: t(titleKey),
          onChange: (next) => {
            setOn(next);
            if (typeof onToggle === 'function') onToggle(next);
            else writePref(prefKey, next);
          },
        }),
      );
    }
    const pageTitle = () => {
      try { return String(navigator.language || '').toLowerCase().startsWith('zh') ? '侧栏导航' : 'Rail'; }
      catch (_) { return 'Rail'; }
    };
    function RailPage() {
      return h('div', { className: `${NS}-rail-page`, style: { padding: '16px 20px' } },
        h('div', { className: `${NS}-set-group-title`, style: { fontWeight: 600, marginBottom: 10 } }, pageTitle()),
        h(ToggleRow, {
          key: 'rail-nav', titleKey: 'settings.railNav.title', descKey: 'settings.railNav.desc',
          prefKey: PREF_KEYS.railNav, fallback: true,
        }),
        h(ToggleRow, {
          key: 'rail-zero', titleKey: 'settings.railZero.title', descKey: 'settings.railZero.desc',
          prefKey: PREF_KEYS.railZero, fallback: false,
          onToggle: (next) => {
            writePref(PREF_KEYS.railZero, next);
            if (next && readBoolPref(PREF_KEYS.railNarrow, true)) writePref(PREF_KEYS.railNarrow, false);
          },
        }),
        h(ToggleRow, {
          key: 'rail-narrow', titleKey: 'settings.railNarrow.title', descKey: 'settings.railNarrow.desc',
          prefKey: PREF_KEYS.railNarrow, fallback: true,
          onToggle: (next) => {
            writePref(PREF_KEYS.railNarrow, next);
            if (next && readBoolPref(PREF_KEYS.railZero, false)) writePref(PREF_KEYS.railZero, false);
          },
        }),
      );
    }
    function register(ctx) {
      // 聚合包在场（dsh-cockpit 元包已装）→ 清轨/浮层/设置页都由元包提供，本包让位，避免重复挂载。
      try { if (ctx && typeof ctx.get === 'function' && ctx.get('cockpitExtensions')) return; }
      catch (_) { /* 独立安装，继续 */ }
      try {
        installCollapsedRail(ctx);
      } catch (e) {
        console.warn('[dsh-cockpit-rail] setup failed:', e && e.message ? e.message : e);
      }
      try {
        const dispose = ctx.slots.inject('settings.section', () =>
          ctx.slots.register(
            { name: 'settings.section', id: 'dsh-cockpit-rail', order: 161, label: () => pageTitle() },
            () => h(RailPage),
          ),
        );
        ctx.effect(() => dispose, 'dsh-cockpit-rail: settings slot');
      } catch (e) {
        console.warn('[dsh-cockpit-rail] register settings.section failed:', e && e.message ? e.message : e);
      }
    }
    return {
      inject: ['slots'],
      apply(ctx) {
        let started = false;
        const tryStart = () => {
          if (started) return true;
          const core = window.__dshCockpitCore;
          if (!core || typeof core.h !== 'function' || !core.NS || typeof core.readBoolPref !== 'function') return false;
          bindCore(core);
          started = true;
          try { register(ctx); }
          catch (e) { console.warn('[dsh-cockpit-rail] start failed:', e && e.message ? e.message : e); }
          return true;
        };
        if (!tryStart()) {
          let n = 0;
          const id = setInterval(() => { if (tryStart() || ++n > 60) clearInterval(id); }, 250);
          try { ctx.effect(() => () => clearInterval(id), 'dsh-cockpit-rail: wait cockpitCore'); }
          catch (_) { /* ignore */ }
        }
      },
    };  },
});
