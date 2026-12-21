/**
 * dsh-cockpit-composer — client 半（可独立安装）
 * 依赖 dsh-cockpit-core 公共运行时（window.__dshCockpitCore / __dshCockpitCoreFace）。
 * 任务胶囊开关 / 队列保险箱开关 / 图片草稿保留 / 提问卡选项说明 tip / 模型组隐藏。
 * 归属纠偏：输入框边框材质、骑车小人、并排镜像、nav 着色不属本包，不做。
 */
window.__ModuleLoader__.load({
  id: 'dsh-cockpit-composer',
  factory(require) {
    const React = require('react');
    let ReactDOM = null;
    try { ReactDOM = require('react-dom'); } catch (_) { /* optional */ }

    // core 公共运行时绑定（apply 时轮询：factory 可能早于 core apply）
    let NS = 'dsh-cockpit', LOG = '[dsh-cockpit-composer]', PREF_KEYS = {}, t = (s) => s;
    let h = null, useState = null, useEffect = null, useRef = null, useCallback = null;
    let usePref = null, readPref = null, readBoolPref = null, writePref = null, subscribePref = null;
    let installStyles = null, portal = null, readService = null, face = null, unwrapRemote = null;
    let Rows = null, Sections = null;
    // factory 顶层不能碰 core API（此时 subscribePref/readPref/usePref 全是 null）：
    // 顶层 subPref(fn) 只入队，bindCore 成功后统一 flush。
    const _pendingSubs = [];
    function subPref(fn) { if (typeof subscribePref === 'function') subscribePref(fn); else _pendingSubs.push(fn); }
    const bindCore = (core) => {
      if (!core) return false;
      if (typeof core.h !== 'function' || !core.NS) return false;
      NS = core.NS; PREF_KEYS = core.PREF_KEYS || PREF_KEYS;
      t = core.t || t; h = core.h || h;
      useState = core.useState || useState; useEffect = core.useEffect || useEffect;
      useRef = core.useRef || useRef; useCallback = core.useCallback || useCallback;
      usePref = core.usePref || usePref;
      readPref = core.readPref || readPref; readBoolPref = core.readBoolPref || readBoolPref;
      writePref = core.writePref || writePref; subscribePref = core.subscribePref || subscribePref;
      installStyles = core.installStyles || installStyles;
      portal = core.portal || portal; readService = core.readService || readService;
      unwrapRemote = core.unwrapRemote || unwrapRemote;
      Rows = core.Rows || Rows; Sections = core.Sections || Sections;
      if (_pendingSubs.length) {
        const list = _pendingSubs.splice(0);
        list.forEach((fn) => { try { subscribePref(fn); } catch (_) {} });
      }
      return true;
    };

    // 远端 face（含 reorderQueue/bootInfo 等 RPC）：core.face 是 getter，延迟到调用时读取，
    // 避免 bindCore 时 remote mount 尚未完成拿到 null；拿不到就走 canReorder=false 降级。
    function remoteFace() {
      try {
        const cc = window.__dshCockpitCore;
        return (cc && cc.face) || face || window.__dshCockpitCoreFace || null;
      } catch (_) { return null; }
    }

    // —— 内联小函数（不在 core 47 键，从 features/ 摘取原文）——
    // stashInputActions（features/33.js:41-49，供 22.js 任务胶囊插内容）
    const inputActionsMap = new Map();
    function stashInputActions(sessionId, inputActions) {
      if (!sessionId || !inputActions || typeof inputActions.insertText !== 'function') return undefined;
      inputActionsMap.set(sessionId, inputActions);
      return () => {
        if (inputActionsMap.get(sessionId) === inputActions) inputActionsMap.delete(sessionId);
      };
    }
    // 胶囊描边图标（features/18.js:138-213，currentColor 随主题）
    function StrokeIcon({ size = 16, className, children, ...rest }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round',
        'stroke-linejoin': 'round', 'aria-hidden': true, className, ...rest }, children);
    }
    function IconListChecks(props) {
      return h(StrokeIcon, props,
        h('path', { d: 'm3 17 2 2 4-4' }),
        h('path', { d: 'm3 7 2 2 4-4' }),
        h('path', { d: 'M13 6h8' }),
        h('path', { d: 'M13 12h8' }),
        h('path', { d: 'M13 18h8' }),
      );
    }
    function spinParts() {
      return [
        { tag: 'circle', attrs: { cx: 12, cy: 12, r: 9, className: `${NS}-spin-track` } },
        { tag: 'path', attrs: { d: 'M21 12a9 9 0 0 0-9-9', className: `${NS}-spin-arc` } },
        { tag: 'circle', attrs: { cx: 12, cy: 12, r: 6, fill: 'currentColor', stroke: 'none', className: `${NS}-spin-dot` } },
      ];
    }
    function IconSpinner(props) { return h(StrokeIcon, props, ...spinParts().map((p) => h(p.tag, p.attrs))); }
    function IconCircle(props) { return h(StrokeIcon, props, h('circle', { cx: 12, cy: 12, r: 9 })); }
    function IconCheckCircle(props) {
      return h(StrokeIcon, props, h('circle', { cx: 12, cy: 12, r: 9 }), h('path', { d: 'm8.5 12.5 2.5 2.5 4.5-5' }));
    }
    function IconMaximize(props) {
      return h(StrokeIcon, props,
        h('path', { d: 'M8 3H5a2 2 0 0 0-2 2v3' }),
        h('path', { d: 'M21 8V5a2 2 0 0 0-2-2h-3' }),
        h('path', { d: 'M3 16v3a2 2 0 0 0 2 2h3' }),
        h('path', { d: 'M16 21h3a2 2 0 0 0 2-2v-3' }),
      );
    }
