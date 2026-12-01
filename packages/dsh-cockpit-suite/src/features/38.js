    // ----- 浮层/按钮样式（独立 <style>，不进 STYLE_TEXT：installStyles 每次整段覆盖） -----

    const SEARCH_STYLE_ID = `${NS}-search-style`;
    let searchStyleEl = null;
    const SEARCH_STYLE_TEXT = `
.${NS}-search-scrim{position:fixed;inset:0;z-index:1200;display:flex;justify-content:center;align-items:flex-start;padding:12vh 24px 24px;background:rgba(0,0,0,.35);backdrop-filter:blur(2px);}
.${NS}-search-panel{display:flex;flex-direction:column;width:min(720px,100%);max-height:min(64vh,560px);border-radius:var(--dsw-radius-lg,16px);border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.25));background:var(--dsw-specific-menu,var(--dsw-alias-bg-base,Canvas));backdrop-filter:var(--dsw-menu-backdrop-filter,blur(18px));-webkit-backdrop-filter:var(--dsw-menu-backdrop-filter,blur(18px));--dsw-elevation-stroke-color:var(--dsw-alias-border-l1,rgba(255,255,255,.1));box-shadow:var(--dsw-elevation-prominent,0 12px 32px rgba(0,0,0,.28));color:var(--dsw-alias-label-primary,#ececf0);overflow:hidden;}
.${NS}-search-head{display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.25));}
.${NS}-search-glass{flex:none;opacity:.7;}
.${NS}-search-input{flex:1;min-width:0;border:none;outline:none;background:transparent;color:inherit;font-size:14px;line-height:20px;padding:2px 0;}
.${NS}-search-input::placeholder{color:var(--dsw-alias-label-tertiary,#8e8e94);}
.${NS}-search-aa{flex:none;height:24px;min-width:32px;padding:0 8px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.25));background:transparent;color:var(--dsw-alias-label-secondary,#c9c9cf);font-size:12px;line-height:22px;cursor:pointer;}
.${NS}-search-aa[aria-pressed="true"]{background:var(--dsw-alias-state-business-primary,#4a7dff);border-color:transparent;color:#fff;}
.${NS}-search-esc{flex:none;padding:1px 6px;border-radius:var(--dsw-radius-sm,6px);border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.25));color:var(--dsw-alias-label-tertiary,#8e8e94);font-size:11px;line-height:16px;}
.${NS}-search-list{flex:1;min-height:0;overflow:auto;padding:6px;}
.${NS}-search-item{display:flex;flex-direction:column;gap:2px;padding:6px 10px;border-radius:var(--dsw-radius-md,10px);cursor:pointer;}
.${NS}-search-item-sel{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));}
.${NS}-search-item-path{font-size:13px;line-height:18px;color:var(--dsw-alias-label-primary,#ececf0);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.${NS}-search-item-text{font-size:12px;line-height:17px;color:var(--dsw-alias-label-secondary,#c9c9cf);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.${NS}-search-hint{padding:16px 14px;font-size:13px;color:var(--dsw-alias-label-tertiary,#8e8e94);}
.${NS}-search-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 14px;border-top:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.25));font-size:11px;color:var(--dsw-alias-label-tertiary,#8e8e94);}
.${NS}-search-truncated{color:var(--dsw-alias-state-warning-primary,#e0a33e);}
.${NS}-selection-quote{position:fixed;z-index:10001;padding:5px 12px;border:none;border-radius:999px;background:var(--dsw-alias-state-business-primary,#4a7dff);color:#fff;font-size:12px;line-height:18px;cursor:pointer;box-shadow:var(--dsw-elevation-prominent,0 6px 20px rgba(0,0,0,.28));}
.${NS}-selection-quote:hover{filter:brightness(1.1);}
`;
    function ensureSearchStyle() {
      if (typeof document === 'undefined') return;
      if (searchStyleEl && searchStyleEl.isConnected) return;
      let el = document.getElementById(SEARCH_STYLE_ID);
      if (!el) {
        el = document.createElement('style');
        el.id = SEARCH_STYLE_ID;
        el.textContent = SEARCH_STYLE_TEXT;
        document.head.appendChild(el);
      } else if (el.textContent !== SEARCH_STYLE_TEXT) {
        el.textContent = SEARCH_STYLE_TEXT;
      }
      searchStyleEl = el;
    }
