/**
 * dsh-cockpit-search — client 半（可独立安装）
 * 依赖 dsh-cockpit-core 暴露的公共运行时（window.__dshCockpitCore / __dshCockpitCoreFace）。
 * 会话内搜索 = 09.js 核心逻辑内联（自绘 DOM，高亮叠加层），nav 家族最小内联，
 * 工作区搜索/引用设置 = 设置页开关（RPC 走 core 的 face.searchContent/searchNames）。
 */
window.__ModuleLoader__.load({
  id: 'dsh-cockpit-search',
  factory(require) {
    const React = require('react');
    let ReactDOM = null;
    try { ReactDOM = require('react-dom'); } catch (_) { /* optional */ }

    // core 公共运行时绑定（apply 时轮询：factory 可能早于 core apply）
    let NS = 'dsh-cockpit', LOG = '[dsh-cockpit-search]', PREF_KEYS = {}, t = (s) => s;
    let h = null, useState = null, useEffect = null, usePref = null;
    let readBoolPref = null, readPref = null, writePref = null, subscribePref = null;
    let viewSessionStore = null, face = null, installStyles = null;
    let Rows = null, Sections = null;
    // 顶层 subPref(fn) 只入队，bindCore 成功后统一 flush（factory 可能早于 core apply）
    const _pendingSubs = [];
    function subPref(fn) { if (typeof subscribePref === 'function') subscribePref(fn); else _pendingSubs.push(fn); }
    const bindCore = (core) => {
      if (!core) return false;
      if (typeof core.h !== 'function' || !core.NS) return false;
      NS = core.NS; LOG = '[dsh-cockpit-search]';
      PREF_KEYS = core.PREF_KEYS || PREF_KEYS;
      t = core.t || t; h = core.h || h;
      useState = core.useState || useState; useEffect = core.useEffect || useEffect;
      usePref = core.usePref || usePref;
      readBoolPref = core.readBoolPref || readBoolPref;
      readPref = core.readPref || readPref; writePref = core.writePref || writePref;
      subscribePref = core.subscribePref || subscribePref;
      viewSessionStore = core.viewSessionStore || viewSessionStore;
      installStyles = core.installStyles || installStyles;
      Rows = core.Rows || Rows;
      Sections = core.Sections || Sections;
      if (_pendingSubs.length) { const list = _pendingSubs.splice(0); list.forEach((fn) => { try { subscribePref(fn); } catch (_) {} }); }
      return true;
    };

    // nav 家族最小内联（会话内搜索定位用；从 07.js 摘取，不依赖 tint/nav 着色）
    const CONTENT_ALIGN_SCOPE = '[data-conversation-content][data-conversation-region="chat"]';
    const NAV_LOAD_OLDER_SELECTOR = '[data-conversation-load-older],button[data-load-earlier],button[class*="loadMore"]';
    function navElVisible(el) {
      if (!el || typeof el.getBoundingClientRect !== 'function') return false;
      try {
        const r = el.getBoundingClientRect();
        if (!(r.width > 0 && r.height > 0 && el.offsetParent !== null)) return false;
      } catch (_) { return false; }
      if (typeof el.checkVisibility === 'function') {
        try { if (!el.checkVisibility({ checkVisibilityCSS: true })) return false; } catch (_) { /* ignore */ }
      }
      if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
        try { const cs = window.getComputedStyle(el); if (cs && (cs.visibility === 'hidden' || cs.display === 'none')) return false; } catch (_) { /* ignore */ }
      }
      return true;
    }
    function activeChatContent() {
      if (typeof document === 'undefined') return null;
      const all = Array.prototype.slice.call(document.querySelectorAll(CONTENT_ALIGN_SCOPE));
      if (!all.length) return null;
      const vis = all.filter(navElVisible);
      const pool = vis.length ? vis : all;
      const mirrorAttr = `[data-${NS}-mirror-tab],[data-sidebar-right-session]`;
      const main = pool.find((el) => { try { return !el.closest(mirrorAttr); } catch (_) { return true; } });
      return main || pool[0];
    }
    function navLoadButton(scroller, scope) {
      const fromScroller = scroller && typeof scroller.querySelector === 'function' ? scroller.querySelector(NAV_LOAD_OLDER_SELECTOR) : null;
      if (fromScroller) return fromScroller;
      return scope && typeof scope.querySelector === 'function' ? scope.querySelector(NAV_LOAD_OLDER_SELECTOR) : null;
    }
    function navScroller(contentEl) {
      const fromContent = contentEl && contentEl.querySelector('[data-conversation-scroll]');
      if (fromContent) return fromContent;
      if (typeof document === 'undefined') return null;
      const all = Array.prototype.slice.call(document.querySelectorAll('[data-conversation-scroll]'));
      if (!all.length) return null;
      const scrolly = all.find((el) => (Number(el.scrollHeight) || 0) > (Number(el.clientHeight) || 0) + 1);
      return scrolly || all[0];
    }
    function navReaderIntent(scroller) {
      if (!scroller || typeof scroller.dispatchEvent !== 'function') return;
      try { scroller.dispatchEvent(new Event('pointerdown', { bubbles: true })); } catch (_) { /* ignore */ }
    }
