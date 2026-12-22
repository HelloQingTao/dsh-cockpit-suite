/**
 * dsh-cockpit-nav — client 半（可独立安装）
 * 依赖 dsh-cockpit-core 公共运行时（window.__dshCockpitCore / __dshCockpitCoreFace）。
 * 会话底色（预设/整行铺色/激活玻璃/水滴标记）+ 内容对齐 + 标题栏导航开关
 * + 会话并排展示（mirror，右侧 dockkit 列 + 宿主 embedded 会话视图）。
 */
window.__ModuleLoader__.load({
  id: 'dsh-cockpit-nav',
  factory(require) {
    const React = require('react');
    let ReactDOM = null;
    try { ReactDOM = require('react-dom'); } catch (_) { /* optional */ }
    // React 18：createRoot 在 react-dom/client，react-dom 根包可能只有 legacy render。
    // tabBar 用 createRoot 独立挂载，独立装时需从 client 子路径补齐。
    if (ReactDOM && typeof ReactDOM.createRoot !== 'function') {
      try {
        const client = require('react-dom/client');
        if (client && typeof client.createRoot === 'function') {
          ReactDOM = Object.assign({}, ReactDOM, { createRoot: client.createRoot });
        }
      } catch (_) { /* optional */ }
    }

    // core 公共运行时绑定（apply 时轮询：factory 可能早于 core apply）
    let NS = 'dsh-cockpit', LOG = '[dsh-cockpit-nav]', PREF_KEYS = {}, t = (s) => s;
    let h = null, useState = null, useEffect = null;
    // tint 三件（features/11.js）经 portal 把色板挂到 body，闭包另用到
    // useRef/useCallback/useLayoutEffect —— 绑定 core 同名 API（照 theme/head.js:18-20）。
    let useRef = null, useCallback = null, useLayoutEffect = null, portal = null;
    let readBoolPref = null, readPref = null, writePref = null, subscribePref = null;
    let installStyles = null, face = null, usePref = null;
    let Rows = null, Sections = null;
    let setNavMaster = null;
    let store = null, useStoreData = null, useSourceSnapshot = null, mainViewSessionId = null;
    let owningWorkspaceId = null, recentWorkspaceIdOf = null;
    // 独立装 nav：WorkspaceMenu/SessionMenu 用到的 core API + 图标（suite 场景靠闭包补回拿到，独立装需显式绑定）
    let readService = null, openSession = null, openWorkspace = null, addWorkspace = null, startSessionIn = null;
    let viewSessionStore = null, timeLabel = null;
    let IconFolder = null, IconFolderOpen = null, IconChevronDown = null, IconPlus = null;
    let IconUsers = null, IconLock = null, IconActivity = null, IconSliders = null, IconListChecks = null;
    let IconCheck = null;
    const _pendingSubs = [];
    function subPref(fn) { if (typeof subscribePref === 'function') subscribePref(fn); else _pendingSubs.push(fn); }
    const bindCore = (core) => {
      if (!core) return false;
      if (typeof core.h !== 'function' || !core.NS) return false;
      NS = core.NS; PREF_KEYS = core.PREF_KEYS || PREF_KEYS;
      t = core.t || t; h = core.h || h;
      useState = core.useState || useState; useEffect = core.useEffect || useEffect;
      useRef = core.useRef || useRef; useCallback = core.useCallback || useCallback;
      useLayoutEffect = core.useLayoutEffect || useLayoutEffect; portal = core.portal || portal;
      readBoolPref = core.readBoolPref || readBoolPref;
      readPref = core.readPref || readPref; writePref = core.writePref || writePref;
      subscribePref = core.subscribePref || subscribePref;
      installStyles = core.installStyles || installStyles;
      usePref = core.usePref || usePref;
      store = core.store || store; useStoreData = core.useStoreData || useStoreData;
      useSourceSnapshot = core.useSourceSnapshot || useSourceSnapshot;
      // 标题栏工作区下拉的 host 半兜底（official store 拿不到时 store.load(face) 用）。
      // core 暴露 get face()；core 的 state sync 是 async，bindCore 时可能还没就绪，
      // 故这里先取一次，tail.js 抓 sources 时再惰性补一次。
      face = core.face || window.__dshCockpitCoreFace || face;
      mainViewSessionId = core.mainViewSessionId || mainViewSessionId;
      owningWorkspaceId = core.owningWorkspaceId || owningWorkspaceId;
      recentWorkspaceIdOf = core.recentWorkspaceIdOf || recentWorkspaceIdOf;
      Rows = core.Rows || Rows; Sections = core.Sections || Sections;
      setNavMaster = core.setNavMaster || setNavMaster;
      readService = core.readService || readService;
      openSession = core.openSession || openSession; openWorkspace = core.openWorkspace || openWorkspace;
      addWorkspace = core.addWorkspace || addWorkspace; startSessionIn = core.startSessionIn || startSessionIn;
      viewSessionStore = core.viewSessionStore || viewSessionStore;
      timeLabel = core.timeLabel || timeLabel;
      const I = core.Icons || {};
      IconFolder = I.IconFolder || IconFolder; IconFolderOpen = I.IconFolderOpen || IconFolderOpen;
      IconChevronDown = I.IconChevronDown || IconChevronDown; IconPlus = I.IconPlus || IconPlus;
      IconUsers = I.IconUsers || IconUsers; IconLock = I.IconLock || IconLock;
      IconActivity = I.IconActivity || IconActivity; IconSliders = I.IconSliders || IconSliders;
      IconListChecks = I.IconListChecks || IconListChecks;
      IconCheck = I.IconCheck || IconCheck; IconSpinner = I.IconSpinner || IconSpinner;
      if (_pendingSubs.length) { const list = _pendingSubs.splice(0); list.forEach((fn) => { try { subscribePref(fn); } catch (_) {} }); }
      return true;
    };

    // 独立装 nav 时 tint 色板没有 theme 包（refreshTintPanelContrast 定义在 theme/28.js，
    // 不在 core 键表里）→ 本地 no-op，避免 ReferenceError；装 suite 时 theme 在后会覆盖 window 上那份。
    function refreshTintPanelContrast() {}

    // 标签页分组（SessionTabBar）的颜色钩子定义在 theme/28.js（theme 域深耦合），
    // 独立装 nav 时无 theme 包 → 本地 no-op，避免 ReferenceError。
    // SessionTabBar 内调用点全在 try/catch 内；装 suite 时 nav 让位、不安装 tabbar，
    // suite/40.js 用自己的真实钩子，故这些 no-op 只影响独立装场景。
    function scheduleTabbarColors() {}
    function mirrorContrastToTabbar() {}
    function ensureTabbarColorHooks() {}
    function attachTabbarColorObserver() {}
    function refreshNavHistoryContrast() {}
    function refreshNavArrowContrast() {}
    function refreshPopContrast() {}

    // 独立装 nav：core 内部变量/门面在独立 bundle 里拿不到，本地兜底。
    // moduleCtx 在 core 里从未赋值（readService 内部容错）。
    const moduleCtx = null;
    // features/10.js 把 stateSynced 当布尔用（if (!stateSynced) return）。独立装时无 core 分片，
    // 用 let + 收到任意 pref 广播后置 true（core 同步完成会 emitPref），贴近 core 原语义。
    let stateSynced = false;
    // features 里裸用 prefListeners.add/delete：代理到 core.subscribePref，保证写 pref 后 nav 重渲染；
    // add 时顺带把 stateSynced 置 true（首次广播≈同步完成）。
    const prefListeners = {
      add(fn) { stateSynced = true; try { subPref(fn); } catch (_) {} },
      delete(fn) { /* core.subscribePref 返回的 unsub 未保留；无操作数，避免 features 抛错 */ },
      forEach(fn) { /* no-op：core 侧自行广播 */ },
    };

    // —— 内联小函数（不在 core 47 键，从 features/ 摘取原文）——
    // StrokeIcon（features/18.js:138-156，供 02.js 的 IconTint）
    function StrokeIcon({ size = 16, className, children, ...rest }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': true,
        className, ...rest }, children);
    }
    // clampNum（features/27.js:1149-1152，供 04.js）
    function clampNum(v, min, max, fallback) {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
    }
    // readContentAlign（features/25.js:23-26，供 05.js）
    function readContentAlign() {
      return readPref(PREF_KEYS.contentAlign, 'default') === 'left' ? 'left' : 'default';
    }
    // CAPSULE 常量（features/22.js:17-20，供 05.js 的 contentAlignFallbackRules）
    const CAPSULE_PANEL_MAX = 320, CAPSULE_PANEL_GUTTER = 16, CAPSULE_HOST_HANDLE_INSET = 24;
