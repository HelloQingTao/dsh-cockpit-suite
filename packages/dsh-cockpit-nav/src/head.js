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
      mainViewSessionId = core.mainViewSessionId || mainViewSessionId;
      owningWorkspaceId = core.owningWorkspaceId || owningWorkspaceId;
      recentWorkspaceIdOf = core.recentWorkspaceIdOf || recentWorkspaceIdOf;
      Rows = core.Rows || Rows; Sections = core.Sections || Sections;
      setNavMaster = core.setNavMaster || setNavMaster;
      if (_pendingSubs.length) { const list = _pendingSubs.splice(0); list.forEach((fn) => { try { subscribePref(fn); } catch (_) {} }); }
      return true;
    };

    // 独立装 nav 时 tint 色板没有 theme 包（refreshTintPanelContrast 定义在 theme/28.js，
    // 不在 core 键表里）→ 本地 no-op，避免 ReferenceError；装 suite 时 theme 在后会覆盖 window 上那份。
    function refreshTintPanelContrast() {}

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
