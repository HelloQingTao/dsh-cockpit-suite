window.__ModuleLoader__.load({
  id: 'dsh-cockpit-rail',
  factory(require) {
    // factory 可能早于 core 的 apply（bundle 顺序不保证），顶层不抓 window.__dshCockpitCore，
    // 改为 apply 时轮询绑定；所有依赖 core 的值都在函数执行时读闭包变量。
    let NS, LOG, t, h, useState, useEffect, PREF_KEYS, readPref, readBoolPref, writePref, readService,
      openSession, openWorkspace, addWorkspace, startSessionIn, viewSessionStore,
      timeLabel, relativeTime, subscribePref, Rows, Sections;
    // railState 声明提前：railStart(local stmt18) 引用它，原本认领在 rail/14.js#0 排在 local 之后 → TDZ。
    // 独立装时 local 块在分片前拼接，必须在此先声明。
    let railState = null;
    // 分片代码（railFlyEnsure 等）用 subPref()；独立装无 suite 闭包补回，需本地代理到 subscribePref。
    const _pendingRailSubs = [];
    function subPref(fn) { if (typeof subscribePref === 'function') subscribePref(fn); else _pendingRailSubs.push(fn); }
    let RAIL = null;
    function bindCore(core) {
      ({
        NS, LOG, PREF_KEYS, t, h, useState, useEffect, readPref, readBoolPref, writePref, readService,
        openSession, openWorkspace, addWorkspace, startSessionIn, viewSessionStore,
        timeLabel, relativeTime, subscribePref, Rows, Sections,
      } = core || {});
      if (typeof subscribePref === 'function' && _pendingRailSubs.length) {
        const list = _pendingRailSubs.splice(0); list.forEach((fn) => { try { subscribePref(fn); } catch (_) {} });
      }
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
    function findWorkspaceIdOfSession(data, sessionId) {
      if (!data || !data.ok || typeof sessionId !== 'string' || sessionId === '') return null;
      const hit = (data.workspaces ?? []).find((w) => Array.isArray(w.sessionIds) && w.sessionIds.includes(sessionId));
      return hit ? hit.id : null;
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
    function railPatchFrame() {
      if (!railState) return;
      const el = document.querySelector(RAIL.frameSel);
      const btn = railState.btn;
      const legacy = railLegacyPresent();
      const qol = document.querySelector(RAIL.qolSel);
      const zeroOn = readBoolPref(PREF_KEYS.railZero, false);
      const narrowOn = readBoolPref(PREF_KEYS.railNarrow, true);
      const narrowPct = clampNum(readPref(PREF_KEYS.railNarrowPct, 67), 40, 100, 67);
      const railGapPx = clampNum(readPref(PREF_KEYS.railGap, 9), 2, 24, 9);
      const show = !!el && !legacy && !qol && zeroOn;
      railMountButton(btn);
      if (!zeroOn && (!narrowOn || narrowPct >= 100)) railRestoreGrid(railState);
      const display = show ? '' : 'none';
      if (btn.style.display !== display) btn.style.display = display;
      const on = show ? '1' : '0';
      if (btn.dataset.on !== on) btn.dataset.on = on;
      const root = document.documentElement;
      if (root.classList.contains(RAIL.onClass) !== show) root.classList.toggle(RAIL.onClass, show);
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
      if (state.onResize) window.removeEventListener('resize', state.onResize);
      for (const cls of [RAIL.onClass, RAIL.narrowClass, RAIL.spacingClass]) {
        try { document.documentElement.classList.remove(cls); } catch (_) { /* ignore */ }
      }
      if (state.onDomReady) document.removeEventListener('DOMContentLoaded', state.onDomReady);
      railRestoreGrid(state);
      try { state.btn.remove(); } catch (_) { /* ignore */ }
    }
    function railStart(ctx, sources) {
      if (railState) return;
      if (railLegacyPresent()) { console.log(LOG, 'rail: legacy dsh-rail-zero active, stand down'); return; }
      const btn = railEnsureButton();
      const obs = new MutationObserver(() => {
        try { railPatchFrame(); } catch (e) { console.warn(LOG, 'rail: patch failed:', e?.message ?? e); }
      });
      const onResize = () => {
        try { railPatchFrame(); } catch (e) { console.warn(LOG, 'rail: resize failed:', e?.message ?? e); }
      };
      const state = { ctx, obs, btn, originals: new Map(), onDomReady: null, onResize };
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
        const narrowOn = readBoolPref(PREF_KEYS.railNarrow, true);
        const zeroOn = readBoolPref(PREF_KEYS.railZero, false);
        if (narrowOn || zeroOn) {
          railStart(ctx, sources);
          if (railState) railPatchFrame();
        } else railStop();
      };
      sync();
      if (typeof subscribePref === 'function') subscribePref(sync);
      try { ctx.effect(() => () => railStop(), 'dsh-cockpit-rail: collapsed rail'); } catch (_) { /* ignore */ }
    }
    const pageTitle = () => {
      try { return String(navigator.language || '').toLowerCase().startsWith('zh') ? '侧栏导航' : 'Rail'; }
      catch (_) { return 'Rail'; }
    };
    // 设置项数据注册到 core.Sections（suite 聚合页与独立页共用同一份渲染逻辑）。
    // 互斥开关（railZero↔railNarrow）用 core.Rows.ToggleRow 的 onToggle：core 版 usePref 订阅 + writePref emitPref，
    // 写对方 pref 后双方 UI 自动刷新，无需本地 useEffect/subscribePref 手动同步。
    function registerRailSections() {
      if (!Sections || typeof Sections.register !== 'function') return;
      Sections.register('rail.sec.nav', {
        tab: 'rail', pkg: 'rail', order: 1,
        labelKey: 'settings.sec.rail',
        rows: [
          { id: 'set-rail-nav', titleKey: 'settings.railNav.title', descKey: 'settings.railNav.desc', prefKey: PREF_KEYS.railNav, fallback: true },
          {
            id: 'set-rail-zero', titleKey: 'settings.railZero.title', descKey: 'settings.railZero.desc', prefKey: PREF_KEYS.railZero, fallback: false,
            onToggle: (next) => {
              writePref(PREF_KEYS.railZero, next);
              if (next && readBoolPref(PREF_KEYS.railNarrow, true)) writePref(PREF_KEYS.railNarrow, false);
            },
          },
          {
            id: 'set-rail-narrow', titleKey: 'settings.railNarrow.title', descKey: 'settings.railNarrow.desc', prefKey: PREF_KEYS.railNarrow, fallback: true,
            onToggle: (next) => {
              writePref(PREF_KEYS.railNarrow, next);
              if (next && readBoolPref(PREF_KEYS.railZero, false)) writePref(PREF_KEYS.railZero, false);
            },
          },
        ],
      });
    }
    function RailPage() {
      const sections = Rows && typeof Rows.renderSections === 'function'
        ? Rows.renderSections('rail', Sections, Rows)
        : [];
      return h('div', { className: `${NS}-rail-page`, style: { padding: '16px 20px' } },
        h('div', { className: `${NS}-set-group-title`, style: { fontWeight: 600, marginBottom: 10 } }, pageTitle()),
        sections,
      );
    }
    function register(ctx) {
      // 先注册设置项数据（无条件，装 suite 时也注册，为聚合页共用渲染铺路）。
      registerRailSections();
      // 聚合包在场（dsh-cockpit 元包已装）→ 清轨/浮层/设置页都由元包提供，本包让位，避免重复挂载。
      // 判据优先读 boot payload：__DSH_BOOT__.entries 在客户端启动时就列全已安装插件，
      // 与 bundle 加载顺序无关（子包 apply 常早于 suite 的 bundle 求值，只读全局标志会漏判）。
      const suiteInstalled = () => {
        try {
          const l = window.__DSH_BOOT__ && window.__DSH_BOOT__.entries;
          if (Array.isArray(l) && l.some((e) => e === 'dsh-cockpit-suite' || (e && e.id === 'dsh-cockpit-suite'))) return true;
        } catch (_) { /* ignore */ }
        return !!window.__dshCockpitSuitePresent;
      };
      try { if (suiteInstalled()) return; }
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
    };
 // { ctx, sources, obs, btn, originals, onDomReady, onResize, onDocDown, onKey, unsubs, flyEl, flyOpen, flyOpenTimer, flyCloseTimer }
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
    // ---------- 1. 工作区切换（conversation.header.leading） ----------

    // 宿主 workspaceDisplayTitle：默认工作区在 UI 上显示本地化名，不显示 default-workspace
    function workspaceTitle(w) {
      const raw = (w.title && w.title.trim()) || basename(w.path) || '';
      return raw === 'default-workspace' ? t('workspace.default') : raw || t('workspace.default');
    }
    function clampNum(v, min, max, fallback) {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
    }
    // ---------- 小工具 ----------
    function basename(path) {
      if (typeof path !== 'string' || path === '') return '';
      const parts = path.split('/');
      return parts[parts.length - 1] || path;
    }
    function findWorkspaceIdOfSession(data, sessionId) {
      if (!data?.ok || typeof sessionId !== 'string' || sessionId === '') return null;
      const hit = (data.workspaces ?? []).find((w) => Array.isArray(w.sessionIds) && w.sessionIds.includes(sessionId));
      return hit ? hit.id : null;
    }  },
});
