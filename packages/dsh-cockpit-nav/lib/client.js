/**
 * dsh-cockpit-nav — client 半（可独立安装）
 * 依赖 dsh-cockpit-core 公共运行时（window.__dshCockpitCore / __dshCockpitCoreFace）。
 * 会话底色（预设/整行铺色/激活玻璃/水滴标记）+ 内容对齐 + 标题栏导航开关。
 * 并排展示（mirror，1296 行）深嵌宿主机制，留 core，不在此包。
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
    let readBoolPref = null, readPref = null, writePref = null, subscribePref = null;
    let installStyles = null, face = null, usePref = null;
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
      if (_pendingSubs.length) { const list = _pendingSubs.splice(0); list.forEach((fn) => { try { subscribePref(fn); } catch (_) {} }); }
      return true;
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
    // ---------- 会话底色（功能 E：整个会话 item 铺底色，不改列表结构、不碰宿主会话对象） ----------
    // 8 个预设全部取自宿主真实存在的 --dsw-static-*-400 色阶（0.2.2-rc.1 实测）；
    // hex 只用于 input[type=color] 初值/预览，绝不写进 STYLE_TEXT —— installStyles() 每次
    // apply 会用整段 STYLE_TEXT 覆盖 <style>，动态色写进去会被冲掉，只能行内 inline style。
    const TINT_PRESETS = [
      { id: 'red',            css: 'var(--dsw-static-red-400)',            hex: '#f25a5a', labelKey: 'tint.color.red' },
      { id: 'amber',          css: 'var(--dsw-static-amber-400)',          hex: '#f7ad31', labelKey: 'tint.color.amber' },
      { id: 'green',          css: 'var(--dsw-static-green-400)',          hex: '#4ed17e', labelKey: 'tint.color.green' },
      { id: 'blue',           css: 'var(--dsw-static-blue-400)',           hex: '#60a5fa', labelKey: 'tint.color.blue' },
      { id: 'violet',         css: 'var(--dsw-static-violet-400)',         hex: '#a78bfa', labelKey: 'tint.color.violet' },
      { id: 'deepseek',       css: 'var(--dsw-static-deepseek-400)',       hex: '#7aaaff', labelKey: 'tint.color.indigo' },
      { id: 'neutral-bluish', css: 'var(--dsw-static-neutral-bluish-400)', hex: '#adb2b8', labelKey: 'tint.color.slate' },
      { id: 'neutral',        css: 'var(--dsw-static-neutral-400)',        hex: '#a2a4a6', labelKey: 'tint.color.gray' },
    ];
    const HEX_RE = /^#[0-9a-fA-F]{6}$/;
    function normalizeHex(value) {
      if (typeof value !== 'string') return null;
      let v = value.trim().toLowerCase();
      if (!v.startsWith('#')) v = `#${v}`;
      if (/^#[0-9a-f]{3}$/.test(v)) v = `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`;
      return HEX_RE.test(v) ? v : null;
    }
    function tintCss(value) {
      if (!value) return null;
      if (typeof value === 'string' && value.startsWith('#')) return normalizeHex(value);
      const hit = TINT_PRESETS.find((p) => p.id === value);
      return hit ? hit.css : null;
    }
    function tintHex(value) {
      if (!value) return null;
      if (typeof value === 'string' && value.startsWith('#')) return normalizeHex(value);
      const hit = TINT_PRESETS.find((p) => p.id === value);
      return hit ? hit.hex : null;
    }
    function readTintMap() {
      const raw = readPref(PREF_KEYS.tintMap, {});
      return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    }
    function setSessionTint(sessionId, value) {
      if (!sessionId) return;
      const next = { ...readTintMap() };
      if (value) next[sessionId] = value;
      else delete next[sessionId];
      writePref(PREF_KEYS.tintMap, next);
    }
    function readTintSwatches() {
      const raw = readPref(PREF_KEYS.tintSwatches, []);
      if (!Array.isArray(raw)) return [];
      return raw.map(normalizeHex).filter(Boolean).slice(0, 24);
    }
    function addTintSwatch(hex) {
      const v = normalizeHex(hex);
      if (!v) return;
      const list = readTintSwatches();
      if (!list.includes(v)) writePref(PREF_KEYS.tintSwatches, [...list, v]);
    }
    function removeTintSwatch(hex) {
      const v = normalizeHex(hex);
      if (!v) return;
      writePref(PREF_KEYS.tintSwatches, readTintSwatches().filter((x) => x !== v));
    }
    // ---------- 「设置底色」图标（lucide Droplet 同形描边，颜色交给 currentColor） ----------
    function IconTint({ size = 16 }) {
      return h(
        StrokeIcon,
        { size, className: `${NS}-tint-icon` },
        h('path', { d: 'M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z' }),
      );
    }
    // ---------- 左侧栏「右侧彩色水滴标记」（2026-11-11 修订：去掉整行底色） ----------
    // 用户实机反馈：整行铺底色太丑，改成截图同款「时间右侧一枚彩色水滴」（lucide Droplet 同形）。
    // 该标记由 sidebar.session.row.trailing slot 渲染（宿主在 rowResting 内、时间之后注入，
    // 不写任何行背景），色值仍只走行内 --dsh-cockpit-tint。
    // 旧的「按 data-row-key 生成 ::before 整行铺底」动态 <style> 已废弃——这里只负责在切色/关开关时
    // 清掉历史遗留的 <style> 元素，保证老用户升级后不再残留底色。
    const TINT_ROWS_STYLE_ID = `${NS}-tint-rows`;
    function syncTintRows() {
      if (typeof document === 'undefined') return;
      const el = document.getElementById(TINT_ROWS_STYLE_ID);
      if (el && el.parentNode) el.parentNode.removeChild(el);
    }
    // 色号表 / 总开关任何一次 writePref 都即时刷新（清残留 + 触发水滴重渲染）。
    subPref(syncTintRows);
    // ---------- 左侧会话行「整行铺色 + 激活玻璃」（2026-11-19 用户改回整行底色） ----------
    // 宿主会话行由宿主渲染、不归我们管，用 DOM 同步把 sessionId → 底色铺到 [data-row-key^="session:"]。
    // 强度与「激活玻璃」独立开关跟随设置；行元素自带 border-radius:12px，背景自动裁成圆角。
    const TINTED_ROW_CLS = `${NS}-tinted-row`;
    const GLASS_ROW_CLS = `${NS}-glass-row`;
    const GLASS_ON_CLS = `${NS}-glass-on`;
    function readTintStrength() {
      return clampNum(readPref(PREF_KEYS.tintStrength, 16), 6, 40, 16);
    }
    function syncSidebarTint() {
      if (typeof document === 'undefined') return;
      const enabled = readBoolPref(PREF_KEYS.sessionTint, true);
      const glass = enabled && readBoolPref(PREF_KEYS.tintActiveGlass, true);
      const strength = readTintStrength();
      const map = readTintMap();
      const root = document.documentElement;
      try {
        root.style.setProperty('--dsh-cockpit-tint-a', strength + '%');
        root.classList.toggle(GLASS_ON_CLS, glass);
      } catch (e) { /* ignore */ }
      const rows = document.querySelectorAll('[data-row-key^="session:"]');
      for (const row of rows) {
        const key = row.getAttribute('data-row-key') || '';
        const sid = key.slice('session:'.length);
        const css = enabled ? tintCss(map[sid]) : null;
        if (css) {
          if (!row.classList.contains(TINTED_ROW_CLS)) row.classList.add(TINTED_ROW_CLS);
          row.style.setProperty('--dsh-cockpit-tint', css);
        } else {
          if (row.classList.contains(TINTED_ROW_CLS)) row.classList.remove(TINTED_ROW_CLS);
          row.style.removeProperty('--dsh-cockpit-tint');
        }
        const active = row.getAttribute('aria-selected') === 'true';
        const wantGlass = !!glass && active;
        if (row.classList.contains(GLASS_ROW_CLS) !== wantGlass) row.classList.toggle(GLASS_ROW_CLS, wantGlass);
      }
    }
    // 设置变更（色号/总开关/浓度/玻璃）即时重铺。
    subPref(syncSidebarTint);
    function installSidebarTintSync() {
      if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return () => {};
      let timer = null;
      const schedule = () => {
        if (timer) return;
        timer = setTimeout(() => { timer = null; syncSidebarTint(); }, 120);
      };
      const obs = new MutationObserver(schedule);
      try {
        obs.observe(document.body, {
          childList: true, subtree: true,
          attributes: true, attributeFilter: ['aria-selected', 'data-row-key'],
        });
      } catch (e) { /* ignore */ }
      syncSidebarTint();
      return () => {
        try { obs.disconnect(); } catch (e) { /* ignore */ }
        if (timer) { clearTimeout(timer); timer = null; }
      };
    }
    // ---------- 会话内容对齐（功能 F：默认 / 左对齐） ----------
    // 用户 2026-11-10 拍板 v4：下拉仍只有「默认 / 左对齐」两项。
    //  · 默认：宿主原生居中，零注入、零监听、零副作用
    //  · 左对齐：消息列与输入框一起贴左，右侧宽度按「胶囊开合」自动调整 ——
    //    胶囊没展开 → 铺满到右侧安全边距；胶囊张开了 → 退到面板左缘外留出展示空间
    // 只在 left 时插一条独立 <style>，切回默认即清空。
    //
    // 宿主 0.2.2-rc.1 实测 CSS（dsh-client-ui-chat / -conversation）：
    //  - 正文列 .EvIC1a_column{max-width:var(--dsh-chat-content-width);width:100%;margin:0 auto}
    //  - 输入框 / todo / goal 同样是 margin:0 auto 或 align-self:center，且全都挂在
    //    [data-conversation-scroll] 里（body 的 children 只有 scrollBody + WidthControls）
    //  - 给 scrollBody 加 padding-right 收窄「可用宽度」，所有 auto 居中自然变成贴左；
    //    scrollBody 的父 body 尺寸不变，所以 JS 写在 body.parentElement 上的
    //    --dsh-conversation-column-width 不会递归变化（不能去缩 body 自身宽度，
    //    那会让 cw = clamp(680, 0.64W, 920) 收敛到 680）
    //  - 覆盖 --dsh-chat-content-width 才能真的把列拉宽；它同时驱动
    //    --dsh-composer-card-max-width，输入框自动跟着同宽
    //  - 宽度手柄是 body 的绝对定位子元素，50% 仍按整个 body 算，必须单独改 left/right；
    //    capsuleContentRight() 取的正是右手柄 rect.left - 24，绝不能 display:none
    const CONTENT_ALIGN_STYLE_ID = `${NS}-content-align`;
    const CONTENT_ALIGN_SCOPE = '[data-conversation-content][data-conversation-region="chat"]';
    const CONTENT_ALIGN_SIDE_INSET = 32;
 // 宿主 .EvIC1a_scroll 左右内距，列左缘 = 32
    const CONTENT_ALIGN_SCROLL_GUTTER = CONTENT_ALIGN_SIDE_INSET * 2;
 // 64：列容器左右内距合计
    const CONTENT_ALIGN_NAV_BAND = 40;
 // 宿主轮次导航条 .eGxaPq_frame 占会话区右侧 12–40px
    const CONTENT_ALIGN_NAV_BREATH = 16;
 // 呼吸间距：模糊间距按小幅增量取，实机目测后再微调
    const CONTENT_ALIGN_RIGHT_SAFE = CONTENT_ALIGN_NAV_BAND + CONTENT_ALIGN_NAV_BREATH;
 // 56：胶囊未展开时让出的右侧专用带
    const CONTENT_ALIGN_NAV_SELECTOR = 'nav[class*="_frame"]';
 // 宿主 CSS Modules 类名带哈希，只认稳定后缀
    // 实机反馈修订（2026-11-11）：宿主 [data-conversation-scroll] .eGxaPq_slot{position:sticky}
    // 让 slot 宽度随我们注入的 padding-right 一起变窄，frame 的 right 因此跟着左移。
    // 推导（相对 scrollBody 左缘）：frame 左缘 = scrollW - pad - 12 - 28 = targetCw + 24，
    // 而列右缘 = 32 + targetCw = targetCw + 32 —— 两者恒差 8px（列压进导航条），
    // 所以光加大右缘留白永远不奏效，留白加多少、导航条就跟着左移多少。
    // 改法：把宿主 right 抵消并右移一截，让 frame 左缘退到 targetCw + 48，
    // 于是列右缘与导航条之间正好 16px 呼吸，frame 右边也只剩 12px、贴回窗口右缘。
    const CONTENT_ALIGN_NAV_HOST_RIGHT = 12;
 // 宿主 .eGxaPq_frame 的 right 原值
    const CONTENT_ALIGN_NAV_SHIFT = 24;
 // 右移量（也是呼吸的旋钮），实机目测后再微调
    const CONTENT_ALIGN_MIN_COLUMN = 320;
 // 窗口太窄就回退，不把列算成负数
    const CONTENT_ALIGN_DEBOUNCE_MS = 180;
 // hover 一闪而过的胶囊不触发收窄

    // 每个并排/主会话容器都有一份独立宽度：全局 querySelector 只量得到第一份，
    // 拿主会话的宽度去套镜像列必然错位，所以按容器逐个测量、逐条出规则。
    const CONTENT_ALIGN_ATTR = 'data-dsh-cockpit-align';
    let contentAlignSeq = 0;
    const contentAlignIds = new WeakMap();
    function contentAlignTargets() {
      if (typeof document === 'undefined') return [];
      return Array.prototype.slice.call(document.querySelectorAll(CONTENT_ALIGN_SCOPE));
    }
    function contentAlignSelector(contentEl) {
      let id = contentAlignIds.get(contentEl);
      if (!id) {
        contentAlignSeq += 1;
        id = String(contentAlignSeq);
        contentAlignIds.set(contentEl, id);
      }
      if (contentEl.getAttribute(CONTENT_ALIGN_ATTR) !== id) {
        contentEl.setAttribute(CONTENT_ALIGN_ATTR, id);
      }
      return `${CONTENT_ALIGN_SCOPE}[${CONTENT_ALIGN_ATTR}="${id}"]`;
    }
    function contentAlignClearAttrs() {
      if (typeof document === 'undefined') return;
      const marked = document.querySelectorAll(`[${CONTENT_ALIGN_ATTR}]`);
      for (const el of marked) el.removeAttribute(CONTENT_ALIGN_ATTR);
    }
    // 量真实布局：body 宽用于算右缘/列宽，scrollBody 宽用于算 padding-right。
    // scrollBody 是 width:auto 的块，clientWidth 只受 border-box 与滚动条影响、
    // 不随我们注入的 padding-right 变化，所以不会自激。
    function contentAlignMetricsFor(contentEl) {
      if (!contentEl) return null;
      const rectW = contentEl.getBoundingClientRect ? contentEl.getBoundingClientRect().width : 0;
      const bodyW = Number(contentEl.clientWidth) || rectW;
      const scrollEl = contentEl.querySelector('[data-conversation-scroll]');
      const scrollRectW = scrollEl && scrollEl.getBoundingClientRect
        ? scrollEl.getBoundingClientRect().width : 0;
      const scrollW = scrollEl ? (Number(scrollEl.clientWidth) || scrollRectW || bodyW) : bodyW;
      if (!(bodyW > 0) || !(scrollW > 0)) return null;
      return { bodyW, scrollW };
    }
    // 胶囊「占住了右侧空间」= 只有「固定展开」(pinned, data-pinned) 的面板才算。
    // 用户 2026-11-14 要求：悬浮临时展开时，下方正文列宽度不要动；只有固定显示才让列表占位收窄。
    // 悬浮/hover/自动展开都不写记忆、指针移出即恢复，若它们也触发收窄，会看到正文左右来回跳。
    // 预留宽度按面板最大值 + 间隙固定算，不量面板 rect.left —— 面板宽度本身由右手柄位置推出来，量它会形成反馈环。
    // 2026-11-15 改版：胶囊已改为「右上角纯浮层、不挤压正文」，面板展开/固定都不再占正文宽度 → 恒定 false。
    function contentAlignPanelOpen() {
      return false;
    }
    function contentAlignFallbackRules(sel) {
      const rightHandleLeft = CONTENT_ALIGN_SIDE_INSET + CAPSULE_HOST_HANDLE_INSET;
      return [
        `${sel} [data-conversation-scroll]{padding-right:max(0px,calc(100% - var(--dsh-chat-content-width) - ${CONTENT_ALIGN_SCROLL_GUTTER}px));}`,
        `${sel} [data-width-handle="right"]{left:calc(var(--dsh-chat-content-width) + ${rightHandleLeft}px);}`,
        `${sel} [data-width-handle="left"]{right:auto;left:0;}`,
      ].join('\n');
    }
    function contentAlignRulesFor(contentEl) {
      const sel = contentAlignSelector(contentEl);
      const m = contentAlignMetricsFor(contentEl);
      if (!m) return contentAlignFallbackRules(sel);
      // 胶囊未展开时右缘让出 56px 专用带（40 导航条带 + 16 呼吸），
      // 不再把内容右缘推进导航条里贴死；胶囊展开时 336px 预留本就远超导航带。
      const reserve = contentAlignPanelOpen()
        ? (CAPSULE_PANEL_MAX + CAPSULE_PANEL_GUTTER)
        : CONTENT_ALIGN_RIGHT_SAFE;
      // 列左缘 32px；右缘 = bodyW - reserve
      const targetCw = Math.round(m.bodyW - reserve - CONTENT_ALIGN_SIDE_INSET);
      if (!(targetCw >= CONTENT_ALIGN_MIN_COLUMN)) return contentAlignFallbackRules(sel);
      // scrollBody 内容区 = 列容器宽(targetCw + 64)，扣掉宿主自己的左右内距
      const pad = Math.max(0, Math.round(m.scrollW - CONTENT_ALIGN_SCROLL_GUTTER - targetCw));
      // 右手柄 = 列左缘(32) + 列宽 + 24；胶囊减回 24 后正好得到「列右缘」，
      // 于是它算出的 gap 恰好等于预留宽度，自动展开成 320px 面板，自洽
      const handleLeft = CONTENT_ALIGN_SIDE_INSET + targetCw + CAPSULE_HOST_HANDLE_INSET;
      // 宿主 @container (width<=900px){.eGxaPq_frame{display:none}} 是硬阈值：会话区一窄
      // 就把轮次导航条整个藏了。左对齐档由我们控制右缘留白（56px 专用带），内容列还
      // 读得下（≥320px）就用更高特异性把 display 顶回来；默认档与回退分支都不注入这条
      // —— 默认居中时列最小 680px 会盖住导航，宿主阈值在那里是防盖字的保护，不能动。
      // 宿主 nav 未显式声明 display，block 即原值。
      // 同一条里再把 frame 往右推：宿主 right:12px 是相对 sticky slot 的，而 slot 被我们的
      // padding-right 收窄了，frame 实际比预期左移；不推回去就会「内容贴着导航 + 右侧空一块」。
      return [
        `${sel}{--dsh-chat-content-width:${targetCw}px;}`,
        `${sel} [data-conversation-scroll]{padding-right:${pad}px;}`,
        `${sel} [data-width-handle="right"]{left:${handleLeft}px;}`,
        `${sel} [data-width-handle="left"]{right:auto;left:0;}`,
        `${sel} ${CONTENT_ALIGN_NAV_SELECTOR}{display:block;right:${CONTENT_ALIGN_NAV_HOST_RIGHT - CONTENT_ALIGN_NAV_SHIFT}px;}`,
      ].join('\n');
    }
    function contentAlignRuleText() {
      if (readContentAlign() !== 'left') return '';
      return contentAlignTargets().map(contentAlignRulesFor).join('\n');
    }
    function contentAlignRuleText() {
      if (readContentAlign() !== 'left') { contentAlignClearAttrs(); return ''; }
      return contentAlignTargets().map(contentAlignRulesFor).join('\n');
    }
    let alignWatchRO = null;
    let alignWatchMO = null;
    let alignWatchTimer = null;
    let alignWatchOn = false;
    let alignWatchSig = '';
    let alignWatchImmediate = null;
    // 每个会话容器一份宽度观察器（主会话 + 每个并排镜像列）
    let alignScopeROs = [];
    let alignScopeEls = [];
    function contentAlignTargetsChanged(els) {
      return els.length !== alignScopeEls.length
        || els.some((el, i) => el !== alignScopeEls[i]);
    }
    function contentAlignSig() {
      const els = contentAlignTargets();
      const parts = els.map((el) => {
        const m = contentAlignMetricsFor(el);
        return `${m ? Math.round(m.bodyW) : 0}|${m ? Math.round(m.scrollW) : 0}`;
      });
      return `${parts.join(';')}|${contentAlignPanelOpen() ? 1 : 0}`;
    }
    // 会话区容器（[data-conversation-content]）自身的宽度变化必须「即时」同步，不能走 180ms 防抖。
    // 收起/展开左侧栏时，宿主给 .frame 加 [data-animating]，对 grid-template-columns 做 300ms 过渡
    // （--ds-transition-duration-slow），会话区宽度逐帧变化。旧实现只监听了 documentElement / window.resize
    // ——两者在侧栏收放时都不触发（视口尺寸不变）——只能等 MutationObserver 那条 180ms 防抖，
    // 于是整个过渡期间列宽仍是旧值（表现：先退回居中），防抖到点才重算并「跳」到贴左。
    // 这里直接观察会话区容器：它的宽度由宿主的 grid 决定，不随我们注入的 padding / 列宽变化，
    // 观察它不会自激；回调里同步重算，随宿主过渡逐帧跟随，彻底消除跳动。
    function bindContentAlignScope() {
      if (typeof document === 'undefined' || typeof ResizeObserver === 'undefined') return;
      const els = contentAlignTargets();
      if (!contentAlignTargetsChanged(els)) return;
      for (const ro of alignScopeROs) { try { ro.disconnect(); } catch (_) { /* 忽略 */ } }
      alignScopeROs = [];
      alignScopeEls = els;
      for (const el of els) {
        const ro = new ResizeObserver(() => { syncContentAlign(); });
        try { ro.observe(el); } catch (_) { /* 忽略 */ }
        alignScopeROs.push(ro);
      }
    }
    function scheduleContentAlignSync() {
      if (alignWatchTimer) clearTimeout(alignWatchTimer);
      alignWatchTimer = setTimeout(() => {
        alignWatchTimer = null;
        syncContentAlign();
      }, CONTENT_ALIGN_DEBOUNCE_MS);
    }
    function startContentAlignWatch() {
      if (alignWatchOn || typeof document === 'undefined') return;
      alignWatchOn = true;
      alignWatchSig = contentAlignSig();
      alignWatchImmediate = () => {
        alignWatchSig = contentAlignSig();
        syncContentAlign();
      };
      if (typeof ResizeObserver !== 'undefined' && document.documentElement) {
        alignWatchRO = new ResizeObserver(alignWatchImmediate);
        try { alignWatchRO.observe(document.documentElement); } catch (_) { /* 忽略 */ }
      }
      if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('resize', alignWatchImmediate);
      }
      if (typeof MutationObserver !== 'undefined' && document.body) {
        // 只关心「胶囊开合 / 胶囊固定态切换 / 会话容器出现或被替换 / 窗口宽度变化」，别的 DOM 抖动直接忽略。
        // 会话容器（换会话时 React 会重建）一变就立即重绑宽度观察器，别等防抖。
        // attributes + attributeFilter(data-pinned)：固定/取消固定时面板节点可能复用（属性变化而非增删），
        // 必须单独观察这一个属性，否则 pinned 切换收不到信号、正文列不会收窄/恢复。
        alignWatchMO = new MutationObserver(() => {
          const els = contentAlignTargets();
          if (contentAlignTargetsChanged(els)) bindContentAlignScope();
          const sig = contentAlignSig();
          if (sig === alignWatchSig) return;
          alignWatchSig = sig;
          scheduleContentAlignSync();
        });
        alignWatchMO.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-pinned'] });
      }
    }
    function stopContentAlignWatch() {
      if (!alignWatchOn) return;
      alignWatchOn = false;
      if (alignWatchTimer) { clearTimeout(alignWatchTimer); alignWatchTimer = null; }
      if (alignWatchRO) { alignWatchRO.disconnect(); alignWatchRO = null; }
      if (alignWatchMO) { alignWatchMO.disconnect(); alignWatchMO = null; }
      for (const ro of alignScopeROs) { try { ro.disconnect(); } catch (_) { /* 忽略 */ } }
      alignScopeROs = [];
      alignScopeEls = [];
      if (typeof window !== 'undefined' && window.removeEventListener && alignWatchImmediate) {
        window.removeEventListener('resize', alignWatchImmediate);
      }
      alignWatchImmediate = null;
    }
    function syncContentAlign() {
      if (typeof document === 'undefined') return;
      if (readContentAlign() === 'left') {
        startContentAlignWatch();
        bindContentAlignScope();
      } else {
        stopContentAlignWatch();
        for (const ro of alignScopeROs) { try { ro.disconnect(); } catch (_) { /* 忽略 */ } }
        alignScopeROs = [];
        alignScopeEls = [];
      }
      let el = document.getElementById(CONTENT_ALIGN_STYLE_ID);
      if (!el) {
        el = document.createElement('style');
        el.id = CONTENT_ALIGN_STYLE_ID;
        document.head.appendChild(el);
      }
      const css = contentAlignRuleText();
      if (el.textContent !== css) el.textContent = css;
    }
    subPref(syncContentAlign);
    // ---------- 会话并排展示（右侧 dockkit 列 + 宿主 embedded 会话视图） ----------
    // 原理：宿主 dsh-client-ui-subagent 的「侧栏聊天」就是「在右侧栏渲染另一个会话的完整
    // 消息流」的官方实现——注册一种 tab 类型，body 用
    // renderFactorySlot('conversation.content', {variant:'embedded'}) 实例化官方会话内容工厂，
    // 再由 SessionProvider 把 retain 到的会话引用注入 session scope。cockpit 照抄这套契约，
    // 把「子智能体会话」泛化成「任意会话」；分栏 / 拖分隔条改宽度 / 全屏 / 关闭 / 浮动
    // 全部复用宿主 dockkit，不自绘布局、不读 host 事件、不改 index.js。
    const MIRROR_ID = `${NS}-session-mirror`;
    const MIRROR_KIND = 'cockpit-session-mirror';
    const MIRROR_SCHEME = 'cockpit-mirror';
    const MIRROR_ADDRESS = `dsh-resource://${MIRROR_SCHEME}/session/`;
    const MIRROR_SLOT = `${NS}.mirror.conversation`;
    function mirrorAddress(sessionId) {
      return `${MIRROR_ADDRESS}${encodeURIComponent(sessionId)}`;
    }
    function parseMirrorAddress(value) {
      let url;
      try {
        url = new URL(value);
      } catch {
        return null;
      }
      if (url.protocol !== 'dsh-resource:' || url.hostname.toLowerCase() !== MIRROR_SCHEME) return null;
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts.length !== 2 || parts[0] !== 'session') return null;
      try {
        const sessionId = decodeURIComponent(parts[1]);
        return sessionId ? { sessionId } : null;
      } catch {
        return null;
      }
    }
    /** factory slot 不可用时（第三方插件拿不到 renderFactorySlot）给一个可读的降级提示，
     *  这就是本次「最小 spike」的观测点：刷新后右侧列若显示这段文案，说明要退兜底 A′。 */
    function MirrorFallback({ reason }) {
      return h('div', { className: `${NS}-mirror-fallback` },
        h('div', { className: `${NS}-mirror-fallback-title` }, t('mirror.unavailable')),
        h('div', { className: `${NS}-mirror-fallback-hint` }, t('mirror.unavailable.hint')),
        reason ? h('code', { className: `${NS}-mirror-fallback-code` }, String(reason)) : null,
      );
    }
    /** 装配阶段填入：把某个会话开到右侧列。菜单项只持有这个函数的闭包，
     *  不直接碰宿主服务（服务可能比菜单项晚就绪）。 */
    let mirrorOpener = null;
    let mirrorRowSyncTick = null;
    /** 装配阶段填入：root ctx 直接 ctx.get 拿不到的 sidebarRight（会话作用域服务），
     *  由 registerSessionMirror 在 inject scope 里发布，供划选引用/搜索跳转复用。 */
    let sidebarRightSvc = null;
    function mirrorResourceProvider(sessions) {
      return {
        protocol: MIRROR_SCHEME,
        async *open(resourceAddress, { signal }) {
          const address = parseMirrorAddress(resourceAddress);
          if (!address) throw new Error(`${LOG}: invalid mirror address "${resourceAddress}"`);
          if (signal && signal.aborted) return;
          // retain 的 target 只能是字符串 SessionId 或 SubagentAddress 对象；
          // 普通会话一律传字符串，不能包成 {sessionId}。
          const reference = sessions.retain(address.sessionId, {
            source: 'cockpitMirror',
            signal,
          });
          try {
            yield { ok: true, value: { address, reference } };
            await new Promise((resolve) => {
              if (!signal || signal.aborted) return resolve();
              signal.addEventListener('abort', resolve, { once: true });
            });
          } finally {
            reference.release();
          }
        },
      };
    }
    /** embedded 会话只显示 Chat 视图（不显示 Plan / Diff 等其它 target view）。 */
    function FixedChatView(props) {
      return h(React.Fragment, null,
        props.renderSlot('conversation.session', { view: 'chat' }));
    }
    // 稳定的引用：每次渲染都新建 slots / params 对象，会被 factory 当成「新注册」，
    // 导致内嵌会话反复重挂 → 输入框焦点丢失、右侧窗口闪烁。提到模块级复用。
    const MIRROR_CONTENT_PROPS = { variant: 'embedded', phase: 'active', hero: false };
    const MIRROR_VIEW_SLOTS = { views: FixedChatView };
    /** 官方 conversation.content factory 的一个实例。phase 固定 active：
     *  从侧栏选中的都是已有消息的会话，不需要 hero/blank 壳。 */
    function MirrorConversationPanel({ renderFactorySlot }) {
      if (typeof renderFactorySlot !== 'function') {
        return h(MirrorFallback, { reason: 'renderFactorySlot unavailable' });
      }
      let node;
      try {
        node = renderFactorySlot('conversation.content',
          MIRROR_CONTENT_PROPS,
          { slots: MIRROR_VIEW_SLOTS });
      } catch (e) {
        console.warn(LOG, 'embedded conversation factory failed:', e?.message ?? e);
        return h(MirrorFallback, { reason: e?.message ?? e });
      }
      if (node == null) {
        // factory 没被解析到（第三方插件不可见 / slot 名对不上）——spike 观测点
        return h(MirrorFallback, { reason: 'conversation.content factory returned nothing' });
      }
      return node;
    }
    /** tab body：用 resource 提供的会话引用包住 session scope，再渲染内嵌会话。 */
    function MirrorTab(props) {
      const { useResource, useTabInfo, SessionProvider, renderSlot } = props;
      if (typeof useTabInfo !== 'function' || typeof useResource !== 'function') {
        return h(MirrorFallback, { reason: 'useTabInfo / useResource unavailable' });
      }
      const info = useTabInfo();
      const tab = info && info.tab;
      const resource = useResource(tab && tab.contentId);
      const value = resource && resource.value;
      if (value === void 0 || value === null || typeof SessionProvider !== 'function') return null;
      return h('div', {
        className: `${NS}-mirror-tab`,
        [`data-${NS}-mirror-tab`]: '',
        [`data-${NS}-mirror-session`]: (value && value.address && value.address.sessionId) || '',
      },
        h(SessionProvider, { session: value.reference },
          typeof renderSlot === 'function' ? renderSlot(MIRROR_SLOT, {}) : null));
    }
    function currentMainSessionId(sidebarRight) {
      try {
        const mounted = sidebarRight && sidebarRight.mounted;
        return mounted && typeof mounted.getSnapshot === 'function' ? mounted.getSnapshot() : undefined;
      } catch { return undefined; }
    }
    // ---- 列宽：手动优先 + 结构变化重排 ----
    const MIRROR_WIDTHS_KEY = `${NS}.mirrorWidths`;
    const SIDEBAR_COLLAPSED_KEY = `${NS}.sidebarCollapsed`;
    // 同步可视提示：权威值要等 profile 同步完才拿得到，首帧判断不了会先渲染成展开再收起。
    // 这里把「上次是否收起」同步存一份到 localStorage（只作首帧隐身的可视提示，不替代权威值），
    // 让 beginSidebarBootGuard 在 paint 前就能决定是否先藏住左栏 → 收起用户刷新后直接是收起态，无展开闪烁。
    const SIDEBAR_COLLAPSED_HINT_KEY = `${NS}.sidebarCollapsedHint`;
    // 我们自己写布局时置一个静默窗，期间窗格宽度变化不当作「用户手动拖动」。
    let mirrorApplyingUntil = 0;
    function markMirrorApplying(ms = 700) { mirrorApplyingUntil = Date.now() + ms; }
    // 首帧就藏住「本应收起」的左栏，等复原完再露出，避免刷新时先展开再收起。
    let sidebarBootRelease = null;
    /** 如果记着「左栏收起」，在首帧给 <html> 加一个类把左栏直接隐身 + 关掉过渡，
     *  等复原逻辑跑完再摘掉；返回释放函数。未记「收起」时什么都不做。 */
    function beginSidebarBootGuard() {
      if (typeof document === 'undefined') return () => {};
      let collapsed = false;
      // ① 优先用同步可视提示（localStorage）——它在上次收/展时即刻写入，paint 前就能读到。
      try { if (localStorage.getItem(SIDEBAR_COLLAPSED_HINT_KEY) === 'true') collapsed = true; } catch { /* 忽略 */ }
      // ② 若权威值已经同步到（少见的晚挂载场景），以权威值为准覆盖提示。
      try {
        const v = readBoolPref(SIDEBAR_COLLAPSED_KEY, null);
        if (v === true || v === false) collapsed = v === true;
      } catch { /* 忽略 */ }
      // ③ 「刷新后保留收起状态」总开关关掉时，不做任何首帧隐身，完全按宿主默认。
      try { if (readBoolPref(PREF_KEYS.sidebarKeepCollapsed, true) === false) collapsed = false; } catch { /* 忽略 */ }
      if (!collapsed) return () => {};
      const cls = `${NS}-sidebar-booting`;
      try { document.documentElement.classList.add(cls); } catch { return () => {}; }
      const release = () => {
        try { document.documentElement.classList.remove(cls); } catch { /* 忽略 */ }
      };
      // 兜底：万一复原逻辑没跑到（服务缺失等），2.5s 后也把左栏放出来，绝不永久隐身。
      const safety = setTimeout(release, 2500);
      return () => { clearTimeout(safety); release(); };
    }
    /** 打开并排会话时，「瞬时打开」开启则临时关掉宿主 frame 的列宽过渡，
     *  让最终分栏一帧到位、不再有「变形」过程；~800ms 后自动摘除，不影响其它过渡。
     *  设置项：并列会话 → 瞬时打开（默认开）。 */
    let mirrorInstantTimer = null;
    function beginMirrorInstantGuard() {
      let on = true;
      try { on = readBoolPref(PREF_KEYS.mirrorInstant, true) === true; } catch { on = true; }
      if (!on || typeof document === 'undefined') return;
      const cls = `${NS}-mirror-instant`;
      try { document.documentElement.classList.add(cls); } catch { return; }
      if (mirrorInstantTimer) clearTimeout(mirrorInstantTimer);
      mirrorInstantTimer = setTimeout(() => {
        mirrorInstantTimer = null;
        try { document.documentElement.classList.remove(cls); } catch { /* 忽略 */ }
      }, 800);
    }
    /** 停靠窗格，按视觉顺序（左→右）返回 paneId。 */
    /** 真正在视口里、看得见的停靠窗格。
     *  右栏收起时宿主仍会在 DOM 里留一份 pane（画在视口外），若把它当投放目标，
     *  预览框会画到屏幕外、drop 也会落进看不见的列——必须先按视口过滤。 */
    function visibleDockPaneEls() {
      try {
        const vw = (typeof window !== 'undefined' && window.innerWidth) || 1200;
        const vh = (typeof window !== 'undefined' && window.innerHeight) || 800;
        return Array.from(document.querySelectorAll('[data-dockkit-pane]')).filter((n) => {
          if (n.closest('[hidden]')) return false;
          const r = n.getBoundingClientRect();
          return r.width > 40 && r.height > 40 && r.right > 1 && r.left < vw - 1 && r.bottom > 1 && r.top < vh - 1;
        });
      } catch { return []; }
    }
    function visibleDockPaneIds() {
      return visibleDockPaneEls().map((n) => n.getAttribute('data-dockkit-pane')).filter(Boolean);
    }
    function dockPanesInOrder(layout) {
      const panes = [];
      const nodes = layout && layout.nodes;
      if (!nodes) return panes;
      const walk = (id) => {
        const node = nodes[id];
        if (!node) return;
        if (node.children && node.children.length) { for (const child of node.children) walk(child); return; }
        if (node.kind === 'pane' && node.host === 'dock') panes.push(id);
      };
      walk(layout.rootId);
      return panes;
    }
    /** 这个窗格当前显示的是哪个 mirror 会话（不是 mirror 页签返回 null）。 */
    function paneMirrorSession(layout, paneId) {
      const node = layout && layout.nodes && layout.nodes[paneId];
      const tabs = layout && layout.tabs;
      if (!node || !tabs) return null;
      // 优先活动页签；活动页签还没落到 tabs 里（刚开列的竞态）时，退而扫这个窗格的所有页签。
      const order = [];
      if (node.activeTabId != null) order.push(node.activeTabId);
      for (const id of (node.tabs || [])) if (order.indexOf(id) < 0) order.push(id);
      for (const tabId of order) {
        const tab = tabs[tabId];
        if (!tab || tab.kind !== MIRROR_KIND) continue;
        const parsed = parseMirrorAddress(tab.contentId);
        if (parsed) return parsed.sessionId;
      }
      return null;
    }
    function mirrorSessionsInLayout(layout) {
      const ids = new Set();
      const tabs = layout && layout.tabs;
      if (!tabs) return ids;
      for (const id in tabs) {
        const tab = tabs[id];
        if (!tab || tab.kind !== MIRROR_KIND) continue;
        const parsed = parseMirrorAddress(tab.contentId);
        if (parsed) ids.add(parsed.sessionId);
      }
      return ids;
    }
    function readMirrorWidths() {
      const value = readPref(MIRROR_WIDTHS_KEY, null);
      return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    }
    function savedMirrorRatios(mainId) {
      const entry = mainId ? readMirrorWidths()[mainId] : null;
      return entry && typeof entry === 'object' && !Array.isArray(entry) ? entry : {};
    }
    function writeMirrorRatios(mainId, ratios) {
      if (!mainId) return;
      const table = readMirrorWidths();
      if (Object.keys(ratios).length === 0) delete table[mainId];
      else table[mainId] = ratios;
      writePref(MIRROR_WIDTHS_KEY, table);
    }
    /** 每列该占多少：手动拖过的列保持原比例，其余列平分剩下的空间；
     *  如果旧列都手动过、剩下的不够给新列一个均分位，就按比例把它们挤小。 */
    function targetMirrorRatios(panes, sessions, saved) {
      const count = panes.length;
      if (count === 0) return { ratios: [], scaled: false };
      const fair = 1 / count;
      const manual = panes.map((_, index) => {
        const sessionId = sessions[index];
        const ratio = sessionId && saved ? saved[sessionId] : undefined;
        return typeof ratio === 'number' && Number.isFinite(ratio) && ratio > 0.02 ? ratio : null;
      });
      const manualSum = manual.reduce((sum, ratio) => sum + (ratio || 0), 0);
      const missing = manual.filter((ratio) => ratio === null).length;
      if (missing === 0) {
        if (manualSum <= 0) return { ratios: panes.map(() => fair), scaled: false };
        return { ratios: manual.map((ratio) => ratio / manualSum), scaled: false };
      }
      // 有手动宽度的列保持原宽，新加的列只吃剩下的空间（而不是硬抢一半）。
      const remaining = 1 - manualSum;
      const minEach = 0.08; // 每列至少留 8%，避免手动列把新列挤成 0。
      if (remaining >= missing * minEach) {
        return {
          ratios: manual.map((ratio) => (ratio === null ? remaining / missing : ratio)),
          scaled: false,
        };
      }
      // 手动列加起来太满，才按比例把它们压一压，给新列留最小宽度。
      const targetManual = Math.max(minEach, 1 - missing * minEach);
      const shrink = manualSum > 0 ? targetManual / manualSum : 1;
      return {
        ratios: manual.map((ratio) => (ratio === null ? minEach : ratio * shrink)),
        scaled: manualSum > 0,
      };
    }
    /** 把右侧各列宽度落定：
     *  ① 内部各分栏按目标比例分配（手动过的列按记录，其余平分）；
     *  ② 结构变化时把整条右栏宽度重设成「主区 + 右栏」按列数均分，让主区与每个右列等宽。
     *  equalizeBar=false 表示只调列内比例、不动整条右栏宽度（双击恢复默认时用）。 */
    function applyMirrorWidths(layout, sidebarRight, opts = {}) {
      if (!sidebarRight) return;
      let screen;
      try { screen = sidebarRight.screen ? sidebarRight.screen() : null; } catch { screen = null; }
      const mainId = screen && screen.sessionId;
      const lay = screen && screen.surface && screen.surface.layout;
      const nodes = lay && lay.nodes;
      if (!nodes || !mainId) return;
      const panes = dockPanesInOrder(lay);
      if (panes.length === 0) return;
      const sessions = panes.map((id) => paneMirrorSession(lay, id));

      // 关掉的列要清掉它存的比例：以「布局里还剩哪些 mirror 页签」为准，
      // 不用 active tab 判断，免得页签切一下就误删其它列的记忆。
      const present = mirrorSessionsInLayout(lay);
      const saved = savedMirrorRatios(mainId);
      let pruned = null;
      for (const key of Object.keys(saved)) {
        if (!present.has(key)) {
          pruned = pruned || { ...saved };
          delete pruned[key];
        }
      }
      if (pruned) writeMirrorRatios(mainId, pruned);

      const effective = pruned || saved;
      const { ratios } = targetMirrorRatios(panes, sessions, effective);
      const ratioOf = new Map();
      panes.forEach((id, index) => ratioOf.set(id, ratios[index]));
      const subtreeRatio = (id) => {
        const node = nodes[id];
        if (node && node.children && node.children.length) {
          return node.children.reduce((sum, child) => sum + subtreeRatio(child), 0);
        }
        return ratioOf.get(id) || 0;
      };
      const changes = [];
      for (const id in nodes) {
        const node = nodes[id];
        if (!node || !node.children || node.children.length < 2 || !node.sizes) continue;
        const values = node.children.map(subtreeRatio);
        const sum = values.reduce((a, b) => a + b, 0);
        if (sum <= 0) continue;
        const sizes = values.map((value) => value / sum);
        const same = sizes.length === node.sizes.length
          && sizes.every((value, index) => Math.abs(value - node.sizes[index]) < 1e-3);
        if (!same) changes.push([id, sizes]);
      }
      let actions = null;
      try { actions = sidebarRight.actionsFor ? sidebarRight.actionsFor(mainId) : null; } catch { actions = null; }
      if (changes.length && actions && typeof actions.resizeSplit === 'function') {
        markMirrorApplying();
        for (const [splitId, sizes] of changes) {
          try { actions.resizeSplit(mainId, splitId, sizes); } catch { /* 单个分栏失败不影响其它 */ }
        }
      }
      if (opts.equalizeBar === false) return;

      try {
        const centerEl = document.querySelector('[class*="centerCol"]');
        const rbEl = document.querySelector('[class*="rightbarCol"]');
        const centerW = centerEl ? centerEl.getBoundingClientRect().width : 0;
        const rbW = rbEl ? rbEl.getBoundingClientRect().width : 0;
        const available = centerW + rbW;
        const panels = layout && layout.panels;
        // 单列（方案 A 的标签条模式）不抢宽度：保留宿主右栏当前宽度，只有多列才等分。
        if (panes.length >= 2 && available > 360 && panels && typeof panels.setRightbar === 'function') {
          const totalCols = panes.length + 1;
          const target = Math.round((available / totalCols) * panes.length);
          // 只有真的需要改右栏总宽才动，否则聊天流式渲染每 120ms 触发一次会把「记录手动宽度」的静默窗无限续期。
          if (Math.abs(rbW - target) > 2) {
            markMirrorApplying();
            panels.setRightbar(target);
          }
        }
      } catch { /* 量不到就保持宿主默认宽度 */ }
    }
    /** 常驻看守列宽：
     *  · 用户拖过分隔条 → 窗格宽度稳定后把「每列占右栏的比例」记下来；
     *  · 双击分隔条 → 清掉这一片的记录，恢复均分（IDE 惯例，不占页签空间）；
     *  · 左栏收起/展开 → 可用宽度变了，重算等分。
     *  返回清理函数。 */
    function installMirrorWidthGuard(layout, sidebarRight) {
      let timer = null;
      let observed = new Set();
      const ro = typeof ResizeObserver === 'function'
        ? new ResizeObserver(() => schedule(220))
        : null;
      const schedule = (delay) => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(run, delay);
      };
      const paneElements = () => {
        const list = [];
        try {
          for (const el of document.querySelectorAll('[data-dockkit-pane]')) list.push(el);
        } catch { /* 忽略 */ }
        return list;
      };
      const observe = () => {
        if (!ro) return;
        const next = new Set(paneElements());
        let same = next.size === observed.size;
        if (same) for (const el of next) if (!observed.has(el)) { same = false; break; }
        if (same) return;
        for (const el of observed) if (!next.has(el)) ro.unobserve(el);
        for (const el of next) if (!observed.has(el)) ro.observe(el);
        observed = next;
      };
      const run = () => {
        timer = null;
        observe();
        // 我们自己在摆宽度期间先别记，等窗口过去再补一次测量（否则会被永久跳过）。
        if (Date.now() < mirrorApplyingUntil) { schedule(mirrorApplyingUntil - Date.now() + 120); return; }
        let screen;
        try { screen = sidebarRight.screen ? sidebarRight.screen() : null; } catch { return; }
        const mainId = screen && screen.sessionId;
        const lay = screen && screen.surface && screen.surface.layout;
        if (!lay || !mainId) return;
        const panes = dockPanesInOrder(lay);
        // 只统计「镜像会话列」，其余列（宿主自带页签等）不参与比例，免得把宽度算花。
        const entries = [];
        for (const paneId of panes) {
          const sessionId = paneMirrorSession(lay, paneId);
          if (!sessionId) continue;
          let el = null;
          try { el = document.querySelector(`[data-dockkit-pane="${String(paneId).replace(/"/g, '\\"')}"]`); } catch { el = null; }
          const width = el ? el.getBoundingClientRect().width : 0;
          if (width > 0) entries.push({ sessionId, width });
        }
        if (entries.length < 2) return;
        const total = entries.reduce((sum, entry) => sum + entry.width, 0);
        if (total < 60) return;
        const saved = savedMirrorRatios(mainId);
        const measured = {};
        let changed = false;
        for (const entry of entries) {
          const ratio = entry.width / total;
          measured[entry.sessionId] = Math.round(ratio * 1000) / 1000;
          const before = saved[entry.sessionId];
          if (typeof before !== 'number' || Math.abs(before - ratio) > 0.02) changed = true;
        }
        // 只有「首次见过」或「真的被拖动了」才落盘，避免聊天流式渲染频繁写 localStorage。
        if (changed) writeMirrorRatios(mainId, { ...saved, ...measured });
      };
      const onDblClick = (event) => {
        const target = event && event.target;
        const divider = target && typeof target.closest === 'function'
          ? target.closest('[data-dockkit-divider]') : null;
        if (!divider) return;
        const key = divider.getAttribute('data-dockkit-divider') || '';
        const splitId = key.split(':')[0];
        if (!splitId) return;
        event.preventDefault();
        let screen;
        try { screen = sidebarRight.screen ? sidebarRight.screen() : null; } catch { return; }
        const mainId = screen && screen.sessionId;
        const lay = screen && screen.surface && screen.surface.layout;
        if (!mainId || !lay) return;
        const node = lay.nodes && lay.nodes[splitId];
        const covered = new Set();
        const collect = (id) => {
          const child = lay.nodes[id];
          if (!child) return;
          if (child.children && child.children.length) { child.children.forEach(collect); return; }
          const sessionId = paneMirrorSession(lay, id);
          if (sessionId) covered.add(sessionId);
        };
        if (node && node.children) node.children.forEach(collect);
        const saved = savedMirrorRatios(mainId);
        for (const sessionId of covered) delete saved[sessionId];
        writeMirrorRatios(mainId, saved);
        applyMirrorWidths(layout, sidebarRight, { equalizeBar: false });
      };
      document.addEventListener('dblclick', onDblClick, true);
      schedule(300);
      // 兜底轮询：分栏增删/宿主重渲染时 ResizeObserver 不一定报，隔 1.5s 量一次最稳。
      const poll = setInterval(run, 1500);
      return () => {
        document.removeEventListener('dblclick', onDblClick, true);
        if (timer) clearTimeout(timer);
        clearInterval(poll);
        if (ro) { try { ro.disconnect(); } catch { /* 忽略 */ } }
      };
    }
    /** 左栏收放：宿主完全不持久化（layout 包零 localStorage），刷新必展开。
     *  这里记「用户意图」并在启动时复原一次；同时左栏宽度一变就重算右列等分。 */
    function installSidebarMemory(layout, sidebarRight) {
      const bootAt = Date.now();
      let restored = false;
      const releaseBoot = () => {
        if (sidebarBootRelease) { try { sidebarBootRelease(); } catch { /* 忽略 */ } sidebarBootRelease = null; }
      };
      const currentSidebarWidth = () => {
        try {
          const col = document.querySelector('[class*="sidebarCol"]');
          return col ? col.getBoundingClientRect().width : 0;
        } catch { return 0; }
      };
      const doCollapseSidebar = () => {
        if (layout && typeof layout.toggleSidebar === 'function') {
          try { layout.toggleSidebar(); return true; } catch { /* 落到按钮兜底 */ }
        }
        const btn = document.querySelector('[data-slot="sidebar"] button[class*="toggle"]');
        if (btn) { try { btn.click(); return true; } catch { /* 忽略 */ } }
        return false;
      };
      const restore = () => {
        if (restored) return;
        // 关键修复①：必须等 profile 权威值同步完再判，否则首屏 hostRawState 为空 →
        // readBoolPref 回落 false → 误判「不收起」并永久放弃（原 bug 的真因）。
        if (!stateSynced) return;
        // 「刷新后保留收起状态」开关（默认开）：关掉就完全按宿主默认，不恢复。
        let keep = true;
        try { keep = readBoolPref(PREF_KEYS.sidebarKeepCollapsed, true) === true; } catch { keep = true; }
        const want = keep && readBoolPref(SIDEBAR_COLLAPSED_KEY, false) === true;
        if (!want) { restored = true; releaseBoot(); return; }
        const width = currentSidebarWidth();
        const bootHidden = (() => { try { return document.documentElement.classList.contains(`${NS}-sidebar-booting`); } catch (e) { return false; } })();
        if (width <= 0 && !bootHidden) return; // 左栏还没挂载：保持 restored=false，靠轮询/定时器再试
        restored = true;        // 先标记，避免 toggle 触发重排后又跑一次把栏重新展开
        // bootHidden 时宽度被首帧隐身 CSS 强制成 0，不能据此判断「已收起」，按已知意图收起左栏。
        if (width > 60 || bootHidden) doCollapseSidebar();
        // 复原完成再放掉「首帧隐身」，用户看不到展开的中间态。
        requestAnimationFrame(() => requestAnimationFrame(releaseBoot));
      };
      // 尽早尝试（sync 可能很快）；stateSynced 未就绪时 restore 直接返回，靠 emitPref 触发真正生效。
      const restoreTimers = [0, 40, 120, 400, 900, 1600, 2600].map((t) => setTimeout(restore, t));
      // 权威值同步完成时 emitPref 会广播 → 立刻再判一次（真正生效点）。
      const onPrefForRestore = (k) => { if (!k || k === SIDEBAR_COLLAPSED_KEY || k === PREF_KEYS.sidebarKeepCollapsed) restore(); };
      subPref(onPrefForRestore);
      // 兜底：即使同步一直没来（服务缺失等），5s 后也放行，绝不让首帧隐身永久卡住。
      const restoreSafety = setTimeout(() => { if (!restored) { restored = true; releaseBoot(); } }, 5000);
      let lastWidth = -1;
      let saveTimer = null;
      let lastApply = 0;
      const measure = () => {
        let col = null;
        try { col = document.querySelector('[class*="sidebarCol"]'); } catch { /* 忽略 */ }
        if (!col) return;
        if (!restored) restore(); // 若首屏因未同步/未挂载没复原成，靠 400ms 轮询补一次
        const width = Math.round(col.getBoundingClientRect().width);
        if (width === lastWidth) return;
        lastWidth = width;
        // 收/展左栏后可用宽度变了：重算一次等分（节流，避免拖左栏边框时每帧重排）。
        if (Date.now() - lastApply > 90) {
          lastApply = Date.now();
          try { applyMirrorWidths(layout, sidebarRight, { equalizeBar: true }); } catch { /* 忽略 */ }
        }
        if (saveTimer) clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
          saveTimer = null;
          // 关键修复②：复原决策没做完前不落盘，否则会把「默认展开」写成 false，覆盖用户「收起」的意图。
          if (!restored) return;
          if (Date.now() - bootAt < 2000) return;
          // 「刷新保留收起状态」关掉时不再记忆，保持宿主默认行为。
          let keep = true;
          try { keep = readBoolPref(PREF_KEYS.sidebarKeepCollapsed, true) === true; } catch { keep = true; }
          if (!keep) return;
          writePref(SIDEBAR_COLLAPSED_KEY, width < 60);
          // 同步可视提示：即刻持久化「是否收起」，供下次刷新首帧 beginSidebarBootGuard 判隐身，避免展开闪烁。
          try { localStorage.setItem(SIDEBAR_COLLAPSED_HINT_KEY, width < 60 ? 'true' : 'false'); } catch { /* 忽略 */ }
        }, 280);
      };
      const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
      const watch = () => {
        try {
          const col = document.querySelector('[class*="sidebarCol"]');
          if (ro && col) ro.observe(col);
        } catch { /* 忽略 */ }
      };
      watch();
      const lateTimer = setTimeout(watch, 900);
      // React 可能把 sidebarCol 节点整个换掉（收/展时重渲染），ResizeObserver 会跟着失效，
      // 所以再挂一个低频轮询兜底：宽度一变就重算等分。
      const pollTimer = setInterval(measure, 400);
      const onResize = () => { lastWidth = -1; measure(); };
      try { window.addEventListener('resize', onResize); } catch { /* 忽略 */ }
      return () => {
        for (const id of restoreTimers) clearTimeout(id);
        clearTimeout(restoreSafety);
        try { prefListeners.delete(onPrefForRestore); } catch { /* 忽略 */ }
        clearTimeout(lateTimer);
        clearInterval(pollTimer);
        try { window.removeEventListener('resize', onResize); } catch { /* 忽略 */ }
        if (saveTimer) clearTimeout(saveTimer);
        if (ro) { try { ro.disconnect(); } catch { /* 忽略 */ } }
        releaseBoot();
      };
    }
    function openMirrorSession(layout, sidebarRight, sessionId, targetPaneId, side) {
      if (!sessionId) return;
      // 主会话不能被拖走：否则它自己从列表消失、右侧又显示同一个会话。
      if (sessionId === currentMainSessionId(sidebarRight)) return;
      // 「瞬时打开」：先关掉宿主列宽过渡，最终布局一帧到位。
      beginMirrorInstantGuard();
      let lay = null;
      try {
        const screen = sidebarRight.screen ? sidebarRight.screen() : null;
        lay = screen && screen.surface && screen.surface.layout;
      } catch { lay = null; }
      // 只认视口里看得见的列：右栏收起时宿主留下的离屏 pane 不能当目标。
      const panes = visibleDockPaneIds();
      const docked = panes.length;
      const address = mirrorAddress(sessionId);
      // 方案 A：拖进右栏一律「并入该列的标签条」，不再新建整列（一次显示一个）。
      // 右栏整体收起时，用 destination:'sidebar' 让宿主把列展开并落到默认 docked pane。
      let barHidden = false;
      try {
        const rb = document.querySelector('[class*="rightbarCol"]');
        barHidden = !rb || rb.getBoundingClientRect().width <= 4;
      } catch { barHidden = false; }
      if (barHidden) {
        sidebarRight.openResource(address, { kind: MIRROR_KIND, destination: 'sidebar' });
      } else if (docked === 0) {
        // 右栏还是空的：直接开第一列。
        sidebarRight.openResource(address, { kind: MIRROR_KIND, preferNewPane: true });
      } else {
        // 落在已有列上 → 并进那一列；丢在空白处 → 并进最后一列。
        const pane = (targetPaneId && panes.indexOf(targetPaneId) >= 0) ? targetPaneId : panes[panes.length - 1];
        sidebarRight.openResource(address, { kind: MIRROR_KIND, paneId: pane });
      }
      // 布局提交是异步的，分两次触发等宽重排：快的一次先摆好，慢的一次兜住动画结束。
      const rerun = () => {
        try { applyMirrorWidths(layout, sidebarRight, { equalizeBar: true }); } catch { /* 忽略 */ }
      };
      setTimeout(rerun, 60);
      setTimeout(rerun, 260);
      if (typeof mirrorRowSyncTick === 'function') mirrorRowSyncTick();
    }
    /** 被拖走的会话：以「所有已保存布局里的 mirror tab」为准算隐藏集（全局，不看当前主会话）。
     *  sidebarRight.openTabs 是跨会话的 tab 元数据清单，含尚未挂载的已保存布局；
     *  所以刷新 / 切到别的主会话 / 右栏整体收起时，隐藏态都按布局本身成立。 */
    function computeMirroredSessionIds(sidebarRight) {
      const ids = new Set();
      if (!sidebarRight) return ids;
      const main = currentMainSessionId(sidebarRight);
      let tabs = [];
      try {
        const inv = sidebarRight.openTabs;
        tabs = inv && typeof inv.getSnapshot === 'function' ? inv.getSnapshot() : [];
      } catch { return ids; }
      for (const tab of tabs || []) {
        if (!tab || tab.kind !== MIRROR_KIND) continue;
        const parsed = parseMirrorAddress(tab.contentId);
        // 当前主会话自己的行不隐藏（否则用户会看不到自己正待着的会话）；
        // 它若是别的主会话的并排页签，左栏照样按「被并排」隐藏。
        if (parsed && parsed.sessionId && parsed.sessionId !== main) ids.add(parsed.sessionId);
      }
      return ids;
    }
    function applyMirroredRowHiding(ids) {
      const cls = `${NS}-mirror-hidden`;
      let rows;
      try { rows = document.querySelectorAll('[data-row-key^="session:"]'); } catch { return; }
      for (const row of rows) {
        const key = row.getAttribute('data-row-key') || '';
        const id = key.slice('session:'.length);
        if (id && ids.has(id)) row.classList.add(cls);
        else row.classList.remove(cls);
      }
    }
    /** 常驻同步：DOM 变动 / 会话切换 / 布局提交都会重算左栏隐藏集。返回清理函数。 */
    function installMirrorRowSync(layout, sidebarRight) {
      let scheduled = false;
      let timer = null;
      let lastPaneCount = -1;
      const run = () => {
        scheduled = false;
        timer = null;
        try { applyMirroredRowHiding(computeMirroredSessionIds(sidebarRight)); } catch { /* 忽略 */ }
        // 开/关列导致右列数量变化时，重新均分所有右列宽度。
        try {
          const surface = sidebarRight.mountedSurface && sidebarRight.mountedSurface();
          const nodes = surface && surface.layout && surface.layout.nodes;
          let pc = 0;
          if (nodes) for (const id in nodes) { const n = nodes[id]; if (n && n.kind === 'pane' && n.host === 'dock') pc += 1; }
          if (pc !== lastPaneCount) {
            lastPaneCount = pc;
            if (pc >= 1) applyMirrorWidths(layout, sidebarRight, { equalizeBar: true });
          }
        } catch { /* 忽略 */ }
      };
      const schedule = () => {
        if (scheduled) return;
        scheduled = true;
        // 120ms 去抖：聊天流式渲染会频繁改 DOM，没必要每帧重算，合并成一批即可。
        timer = setTimeout(run, 120);
      };
      mirrorRowSyncTick = schedule;
      let observer = null;
      try {
        observer = new MutationObserver(schedule);
        observer.observe(document.body, {
          childList: true, subtree: true,
          attributes: true,
          attributeFilter: ['data-row-key', 'hidden', 'data-sidebar-right-panel', 'data-dockkit-tab'],
        });
      } catch { /* 没有 MutationObserver 就靠订阅与手动触发 */ }
      let offMounted = null;
      try {
        const mounted = sidebarRight && sidebarRight.mounted;
        if (mounted && typeof mounted.subscribe === 'function') {
          const off = mounted.subscribe(schedule);
          if (typeof off === 'function') offMounted = off;
        }
      } catch { /* 忽略 */ }
      // 隐藏集的主数据源是全局 tab 清单（不是当前挂载会话）：别的主会话里加/删并排页签、
      // 刷新恢复已保存布局、归档清空布局，都会让这份清单变化，必须跟着重算。
      let offTabs = null;
      try {
        const inv = sidebarRight && sidebarRight.openTabs;
        if (inv && typeof inv.subscribe === 'function') {
          const off = inv.subscribe(schedule);
          if (typeof off === 'function') offTabs = off;
        }
      } catch { /* 忽略 */ }
      run();
      return () => {
        mirrorRowSyncTick = null;
        try { if (timer) clearTimeout(timer); } catch { /* 忽略 */ }
        try { observer && observer.disconnect(); } catch { /* 忽略 */ }
        try { offMounted && offMounted(); } catch { /* 忽略 */ }
        try { offTabs && offTabs(); } catch { /* 忽略 */ }
        try { applyMirroredRowHiding(new Set()); } catch { /* 忽略 */ }
      };
    }
    /** 归档前的并排会话二次确认（2026-11-17 收窄：只认宿主会话行的行内归档按钮）。
     *  右键菜单项与命令面板项各自持有被操作会话的真实 sessionId，不在这里接管——
     *  否则只能用 lastRowSid 猜目标，会把归档错位到上一个点过的会话。只在「该行会话
     *  确实挂着并排会话」时接管行内按钮；普通会话原样交给宿主（它自己的 running-work
     *  确认、归档 toast 全部保留）。确认后先关掉该主会话 layout 里的 mirror tab
     *  （其它会话自动回左栏），再触发宿主原本的归档链路。 */
    function installArchiveConfirm(ctx, sidebarRight, sessions) {
      if (typeof document === 'undefined' || !sidebarRight) return;
      const locale = readService(ctx, 'locale');
      const labelOf = (key) => {
        try {
          if (locale && typeof locale.bind === 'function') {
            const lt = locale.bind('workspace');
            const s = typeof lt === 'function' ? lt(key) : '';
            if (s && s !== key) return String(s);
          }
        } catch { /* 宿主 locale 不可用，退回插件自有文案 */ }
        return t('mirror.archive.action');
      };
      const mirrorTabsOf = (sessionId) => {
        try {
          const list = sidebarRight.tabsIn(sessionId);
          return (Array.isArray(list) ? list : []).filter((tab) => tab && tab.kind === MIRROR_KIND);
        } catch { return []; }
      };
      const sidOfRow = (row) => {
        if (!row) return null;
        const key = String(row.getAttribute('data-row-key') || '');
        return key.indexOf('session:') === 0 ? key.slice('session:'.length) : null;
      };
      const rowFor = (sessionId) => {
        const rows = document.querySelectorAll('[data-row-key^="session:"]');
        for (const row of rows) {
          if (row.getAttribute('data-row-key') === `session:${sessionId}`) return row;
        }
        return null;
      };

      let bypass = false;
      let layer = null;
      let layerCleanup = null;

      const closeDialog = () => {
        if (layerCleanup) { try { layerCleanup(); } catch { /* 忽略 */ } layerCleanup = null; }
        if (layer && layer.parentNode) layer.parentNode.removeChild(layer);
        layer = null;
      };

      const openDialog = (sessionId, count, onConfirm) => {
        closeDialog();
        const snap = sessions && sessions.list && sessions.list.getSnapshot ? sessions.list.getSnapshot() : null;
        const title = (snap && snap.byId && snap.byId[sessionId] && snap.byId[sessionId].displayTitle) || sessionId;
        layer = document.createElement('div');
        layer.className = `${NS}-archive-layer`;
        const card = document.createElement('div');
        card.className = `${NS}-archive-card`;
        card.setAttribute('role', 'alertdialog');
        card.setAttribute('aria-modal', 'true');
        card.setAttribute('aria-label', t('mirror.archive.title'));
        const heading = document.createElement('div');
        heading.className = `${NS}-archive-title`;
        heading.textContent = t('mirror.archive.title');
        const desc = document.createElement('p');
        desc.className = `${NS}-archive-desc`;
        desc.textContent = t('mirror.archive.desc')
          .replace('{title}', String(title))
          .replace('{n}', String(count));
        const actions = document.createElement('div');
        actions.className = `${NS}-archive-actions`;
        const cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.className = `${NS}-archive-btn`;
        cancel.textContent = t('mirror.archive.cancel');
        const confirm = document.createElement('button');
        confirm.type = 'button';
        confirm.className = `${NS}-archive-btn ${NS}-archive-btn-primary`;
        confirm.textContent = t('mirror.archive.confirm');
        actions.appendChild(cancel);
        actions.appendChild(confirm);
        card.appendChild(heading);
        card.appendChild(desc);
        card.appendChild(actions);
        layer.appendChild(card);
        document.body.appendChild(layer);

        const onKey = (ev) => {
          if (ev.key === 'Escape') {
            ev.preventDefault();
            ev.stopPropagation();
            closeDialog();
          }
        };
        const onLayerClick = (ev) => {
          if (ev.target === layer) closeDialog();
        };
        cancel.addEventListener('click', closeDialog);
        confirm.addEventListener('click', () => {
          closeDialog();
          onConfirm();
        });
        layer.addEventListener('click', onLayerClick);
        document.addEventListener('keydown', onKey, true);
        layerCleanup = () => document.removeEventListener('keydown', onKey, true);
        try { confirm.focus(); } catch { /* 忽略 */ }
      };

      const archiveViaHost = (sessionId, label) => {
        // 回到宿主原本的链路：优先点真正存在的那颗行内按钮，宿主自己的 running-work
        // 确认与 toast 都保留；按钮找不到（行未渲染）才直接调 low-level API 兜底。
        bypass = true;
        try {
          const row = rowFor(sessionId);
          const buttons = row ? row.querySelectorAll('button[aria-label]') : [];
          let btn = null;
          for (const b of buttons) {
            const acc = String(b.getAttribute('aria-label') || '');
            if (acc === label) { btn = b; break; }
          }
          if (btn && !btn.disabled) { btn.click(); return; }
          const workspaces = readService(ctx, 'workspaces');
          if (workspaces && typeof workspaces.archiveSession === 'function') {
            workspaces.archiveSession(sessionId).catch((reason) => {
              console.warn(LOG, 'archive rejected:', reason && reason.message ? reason.message : reason);
            });
          }
        } finally {
          bypass = false;
        }
      };

      const onClick = (ev) => {
        if (bypass) return;
        const target = ev && ev.target;
        if (!target || typeof target.closest !== 'function') return;
        // 方案A（2026-11-17）：只接管宿主会话行的行内归档按钮。右键菜单项(role=menuitem)
        // 与命令面板项(role=option)各自持有被操作会话的真实 sessionId，一律不拦——被
        // stopImmediatePropagation 掐断后只能用 lastRowSid 猜，会把归档错位到别的会话。
        if (target.closest('[role="menuitem"], [role="option"], [role="listbox"]')) return;
        const row = target.closest('[data-row-key^="session:"]');
        if (!row) return;
        const hit = target.closest('button');
        if (!hit || !row.contains(hit)) return;
        if (hit.disabled || hit.getAttribute('aria-disabled') === 'true') return;
        const label = labelOf('menu.archiveSession');
        if (!label) return;
        const text = String(hit.getAttribute('aria-label') || hit.textContent || '').trim();
        if (!text.includes(label)) return;
        const sid = sidOfRow(row);
        if (!sid) return;
        const mirrors = mirrorTabsOf(sid);
        if (!mirrors.length) return; // 不是并排主会话：完全交给宿主原生流程
        ev.preventDefault();
        ev.stopPropagation();
        if (typeof ev.stopImmediatePropagation === 'function') ev.stopImmediatePropagation();
        openDialog(sid, mirrors.length, () => {
          for (const tab of mirrors) {
            try { sidebarRight.closeIn(sid, tab.id); } catch { /* 忽略 */ } // mirrorTabsOf 来自 sidebarRight.tabsIn()，返回的是 TabRecord（id 字段为 .id，非 .tabId）
          }
          archiveViaHost(sid, label);
        });
      };
      document.addEventListener('click', onClick, true);

      // 兜底：命令面板/快捷键等拦不到的入口归档成功后，把它在各布局里的并排页签一起关掉，
      // 避免已归档会话还占着右侧一列。
      let offArchive = null;
      let archivedPrev = null;
      const workspaces = readService(ctx, 'workspaces');
      try {
        const store = workspaces && workspaces.list;
        if (store && typeof store.subscribe === 'function' && typeof store.getSnapshot === 'function') {
          archivedPrev = new Set((store.getSnapshot() || {}).archivedSessionIds || []);
          const off = store.subscribe(() => {
            const snap = store.getSnapshot() || {};
            const next = new Set(snap.archivedSessionIds || []);
            for (const id of next) {
              if (archivedPrev && archivedPrev.has(id)) continue;
              let tabs = [];
              try { tabs = sidebarRight.openTabs.getSnapshot() || []; } catch { tabs = []; }
              for (const tab of tabs) {
                if (!tab || tab.kind !== MIRROR_KIND) continue;
                const parsed = parseMirrorAddress(tab.contentId);
                if (!parsed || parsed.sessionId !== id) continue;
                try { sidebarRight.closeIn(tab.sessionId, tab.tabId); } catch { /* 忽略 */ }
              }
            }
            archivedPrev = next;
          });
          if (typeof off === 'function') offArchive = off;
        }
      } catch { /* 宿主 list 形态不符时只失去兜底 */ }

      return () => {
        document.removeEventListener('click', onClick, true);
        try { offArchive && offArchive(); } catch { /* 忽略 */ }
        closeDialog();
      };
    }
    /** 拖放：拖动左栏会话行时，按指针落在目标列的「左半/右半」在那一侧画一条竖线；
     *  松手就按这条线插列（左半=插在这个会话前面，右半=插在后面）。
     *  已经两列到底时不再分列，直接并进指针所在列的页签。 */
    function installMirrorDrag(layout, sidebarRight) {
      if (typeof document === 'undefined') return () => {};
      // 变灰层只铺在「会话区域」里、并且挖掉虚线框那块：用 4 条遮罩条围住预览框。
      const backdrop = document.createElement('div');
      backdrop.className = `${NS}-drop-backdrop`;
      backdrop.setAttribute('aria-hidden', 'true');
      const dims = ['top', 'bottom', 'left', 'right'].map((k) => {
        const d = document.createElement('div');
        d.className = `${NS}-drop-dim`;
        d.setAttribute('data-side', k);
        backdrop.appendChild(d);
        return d;
      });
      document.body.appendChild(backdrop);

      const edge = document.createElement('div');
      edge.className = `${NS}-drop-edge`;
      edge.setAttribute('aria-hidden', 'true');
      document.body.appendChild(edge);

      let dragId = null;   // 正在拖的会话 id
      let dragMain = false; // 正在拖的是否「主会话」（主会话不能拖到右侧，只显示禁用态）
      let spec = null;     // 当前预览 { paneId, side, rect }

      const panesNow = () => visibleDockPaneEls();
      // 左栏右缘：指针还没越过它（还在左栏里）时一律不管，交给宿主自己的会话排序拖拽。
      const sidebarEdge = () => {
        try {
          const col = document.querySelector('[class*="sidebarCol"]');
          const r = col ? col.getBoundingClientRect().right : 0;
          if (r > 0) return r;
        } catch { /* 忽略 */ }
        let right = 0;
        try {
          for (const row of document.querySelectorAll('[data-row-key^="session:"]')) {
            const r = row.getBoundingClientRect().right;
            if (r > right) right = r;
          }
        } catch { /* 忽略 */ }
        return right;
      };
      // 预览块：落在某列左半 → 只在该列左半画虚线框；右半 → 右半；
      // 还没有任何列 → 在主区右侧预告「一整列」的位置。
      const showEdge = (s, disabled) => {
        const rect = s.rect;
        let left;
        let width;
        if (s.full) {
          // 首次拖（还没有任何列）：按「当前会话实际宽度的一半」预告新列占右半边。
          width = Math.max(160, Math.round(rect.width / 2));
          left = Math.round(rect.left + rect.width / 2);
        } else {
          // 方案 A：拖进右栏就是并入该列的标签条（一次显示一个），预览整列高亮。
          width = Math.round(rect.width);
          left = Math.round(rect.left);
        }
        edge.style.top = Math.max(0, Math.round(rect.top)) + 'px';
        edge.style.height = Math.max(0, Math.round(rect.height)) + 'px';
        edge.style.left = left + 'px';
        edge.style.width = Math.max(0, width) + 'px';
        const isDisabled = disabled === true;
        edge.classList.toggle(`${NS}-drop-edge-disabled`, isDisabled);
        try { document.body.classList.toggle(`${NS}-dragging-disabled`, isDisabled); } catch { /* 忽略 */ }
        edge.style.display = 'block';
        // 会话区域：优先正文容器，退右列/主区；只在这块里蒙灰。
        let area = null;
        try {
          area = document.querySelector('[data-conversation-content]')
            || document.querySelector('[class*="rightbarCol"]')
            || document.querySelector('[class*="centerCol"]');
        } catch { area = null; }
        const a = area ? area.getBoundingClientRect() : { left: 0, top: 0, width: (window.innerWidth || 1200), height: (window.innerHeight || 800) };
        const ax = Math.max(0, Math.round(a.left));
        const ay = Math.max(0, Math.round(a.top));
        const aw = Math.max(0, Math.round(a.width));
        const ah = Math.max(0, Math.round(a.height));
        backdrop.style.left = ax + 'px';
        backdrop.style.top = ay + 'px';
        backdrop.style.width = aw + 'px';
        backdrop.style.height = ah + 'px';
        // 预览框相对会话区域的位置与大小（钳进区域）
        const bx = Math.max(0, left - ax);
        const by = Math.max(0, Math.max(0, Math.round(rect.top)) - ay);
        const bw = Math.max(0, Math.min(width, aw - bx));
        const bh = Math.max(0, Math.min(Math.max(0, Math.round(rect.height)), ah - by));
        const [dTop, dBottom, dLeft, dRight] = dims;
        const setBox = (el, l, t, w, h) => {
          el.style.left = Math.max(0, l) + 'px';
          el.style.top = Math.max(0, t) + 'px';
          el.style.width = Math.max(0, w) + 'px';
          el.style.height = Math.max(0, h) + 'px';
        };
        setBox(dTop, 0, 0, aw, by);
        setBox(dBottom, 0, by + bh, aw, ah - (by + bh));
        setBox(dLeft, 0, by, bx, bh);
        setBox(dRight, bx + bw, by, aw - (bx + bw), bh);
        backdrop.style.display = 'block';
      };
      const hideEdge = () => { edge.style.display = 'none'; backdrop.style.display = 'none'; edge.classList.remove(`${NS}-drop-edge-disabled`); try { document.body.classList.remove(`${NS}-dragging-disabled`); } catch { /* 忽略 */ } spec = null; };

      // 指针决定「插到哪一列的哪一侧」：
      //  · 在某一列上 → 按该列中线分左/右半（左半=插它前面，右半=插它后面）；
      //  · 在主区（第一个列左边）或列间缝 → 就近插到相邻列的对应侧；
      //  · 还没有任何列 → 预告在最右侧开一整列。
      const resolve = (x, y) => {
        let el = null;
        try { el = typeof document.elementFromPoint === 'function' ? document.elementFromPoint(x, y) : null; } catch { el = null; }
        const pane = el && typeof el.closest === 'function' ? el.closest('[data-dockkit-pane]') : null;
        if (pane && !pane.closest('[hidden]')) {
          const r = pane.getBoundingClientRect();
          const side = x < r.left + r.width / 2 ? 'left' : 'right';
          return { paneId: pane.getAttribute('data-dockkit-pane') || null, side, rect: r, tab: true };
        }
        const panes = panesNow();
        if (panes.length >= 1) {
          const rects = panes.map((p) => ({ id: p.getAttribute('data-dockkit-pane') || null, r: p.getBoundingClientRect() }));
          const first = rects[0];
          if (x <= first.r.left) return { paneId: first.id, side: 'left', rect: first.r, tab: true };
          const last = rects[rects.length - 1];
          if (x >= last.r.right) return { paneId: last.id, side: 'right', rect: last.r, tab: true };
          for (const item of rects) { if (x < item.r.left) return { paneId: item.id, side: 'left', rect: item.r, tab: true }; }
          return { paneId: last.id, side: 'right', rect: last.r, tab: true };
        }
        let anchor = null;
        try {
          const rb = document.querySelector('[class*="rightbarCol"]');
          const rbRect = rb ? rb.getBoundingClientRect() : null;
          anchor = (rbRect && rbRect.width > 4) ? rb : document.querySelector('[data-conversation-content]');
        } catch { anchor = null; }
        const r = anchor ? anchor.getBoundingClientRect() : { top: 56, height: (window.innerHeight || 600) - 56, left: 0, right: (window.innerWidth || 1200) * 0.6, width: (window.innerWidth || 1200) * 0.4 };
        return { paneId: null, side: 'right', rect: r, full: true };
      };

      const rowIdOf = (e) => {
        const target = e && e.target;
        const row = target && typeof target.closest === 'function' ? target.closest('[data-row-key^="session:"]') : null;
        if (!row) return null;
        const key = row.getAttribute('data-row-key') || '';
        const id = key.slice('session:'.length);
        return id || null;
      };

      const onDragStart = (e) => {
        let enabled = true;
        try { enabled = readBoolPref(PREF_KEYS.mirrorEnabled, true); } catch { /* 默认开 */ }
        if (!enabled) return;
        const id = rowIdOf(e);
        if (!id) return;
        // 主会话不能拖走：进入「禁用」拖放态（拖到右侧只显示禁用效果，松手无效）。
        if (id === currentMainSessionId(sidebarRight)) { dragMain = true; dragId = null; return; }
        dragMain = false;
        dragId = id;
      };
      const onDragOver = (e) => {
        // 拖主会话：越过左栏后显示禁用效果，且不接管（不 preventDefault → 光标显示禁止）。
        if (dragMain) {
          if (e.clientX <= sidebarEdge() + 1) { hideEdge(); return; }
          let nextD = null;
          try { nextD = resolve(e.clientX, e.clientY); } catch { nextD = null; }
          if (!nextD) { hideEdge(); return; }
          spec = nextD;
          showEdge(nextD, true);
          try { e.dataTransfer.dropEffect = 'none'; } catch { /* 忽略 */ }
          return;
        }
        if (!dragId) return;
        // 还在左栏里拖（可能在排序）：不接管，让宿主自己处理。
        if (e.clientX <= sidebarEdge() + 1) { hideEdge(); return; }
        let next = null;
        try { next = resolve(e.clientX, e.clientY); } catch { next = null; }
        if (!next) { hideEdge(); return; }
        spec = next;
        showEdge(next);
        e.preventDefault();
        try { e.dataTransfer.dropEffect = 'move'; } catch { /* 忽略 */ }
      };
      const onDrop = (e) => {
        if (dragMain) { dragMain = false; hideEdge(); return; }
        if (!dragId) return;
        // 没有「越过左栏、进入右侧」的预览：松手位置仍在左栏 = 宿主排序，别抢。
        if (!spec) { dragId = null; hideEdge(); return; }
        const pending = dragId;
        const at = spec;
        dragId = null;
        hideEdge();
        e.preventDefault();
        e.stopPropagation();
        let id = pending;
        try {
          const dt = e.dataTransfer && e.dataTransfer.getData('text/plain');
          if (dt) id = dt.replace(/^session:/, '');
        } catch { /* 忽略 */ }
        if (!id) return;
        try { openMirrorSession(layout, sidebarRight, id, at.paneId, at.side); } catch (err) {
          console.warn(LOG, 'side-by-side drop failed:', err?.message ?? err);
        }
      };
      const onDragEnd = () => { dragId = null; dragMain = false; hideEdge(); };

      document.addEventListener('dragstart', onDragStart, true);
      document.addEventListener('dragover', onDragOver, true);
      document.addEventListener('drop', onDrop, true);
      document.addEventListener('dragend', onDragEnd, true);

      return () => {
        document.removeEventListener('dragstart', onDragStart, true);
        document.removeEventListener('dragover', onDragOver, true);
        document.removeEventListener('drop', onDrop, true);
        document.removeEventListener('dragend', onDragEnd, true);
        try { edge.remove(); } catch { /* 忽略 */ }
        try { backdrop.remove(); } catch { /* 忽略 */ }
      };
    }
    /** 四步注册，逐字对齐 dsh-client-ui-subagent 的 registerSidebarChat：
     *  ① resource provider ② tab 类型 ③ tab body（声明 children 才拿得到
     *  SessionProvider / renderSlot）④ 内嵌会话 body。 */
    function registerSessionMirror(scope, rootCtx) {
      const sessions = readService(scope, 'sessions') || readService(rootCtx, 'sessions');
      const slots = readService(scope, 'slots') || readService(rootCtx, 'slots');
      const resources = readService(scope, 'resources');
      const tabs = readService(scope, 'sidebarRightTabs');
      const sidebarRight = readService(scope, 'sidebarRight');
      const layout = readService(scope, 'layout') || readService(rootCtx, 'layout');
      if (!sessions || !slots || !resources || !tabs || !sidebarRight) {
        console.warn(LOG, 'side-by-side sessions unavailable: host services missing');
        return;
      }

      // 每一步单独隔离：某一步在旧宿主版本上失败，只丢这一步，不影响其它注册。
      const safeEffect = (label, fn) => {
        try {
          scope.effect(fn, label);
        } catch (e) {
          console.warn(LOG, `${label} failed:`, e?.message ?? e);
        }
      };

      const opener = (sessionId) => openMirrorSession(layout, sidebarRight, sessionId);
      safeEffect('dsh-cockpit: side-by-side opener', () => {
        mirrorOpener = opener;
        sidebarRightSvc = sidebarRight;
        return () => { if (mirrorOpener === opener) mirrorOpener = null; };
      });
      safeEffect('dsh-cockpit: side-by-side drag', () => installMirrorDrag(layout, sidebarRight));
      // 静止态挂在 row.trailing（和时间并排），悬停态 rowResting 被隐藏、切换成 rowActions，
      // 所以再挂一份到 row.action，保证鼠标移上去时图标不会闪没。
      const mirrorBadgeView = (props) => h(SidebarMirrorBadge, { sessionId: props && props.sessionId, sidebarRight });
      safeEffect('dsh-cockpit: side-by-side row badge', () => slots.inject('sidebar.session.row.trailing', () => slots.register(
        { name: 'sidebar.session.row.trailing', id: `${NS}-mirror-badge`, order: 55 },
        mirrorBadgeView,
      )));
      safeEffect('dsh-cockpit: side-by-side row badge (hover)', () => slots.inject('sidebar.workspaces.session.row.action', () => slots.register(
        { name: 'sidebar.workspaces.session.row.action', id: `${NS}-mirror-badge-hover`, order: 50 },
        mirrorBadgeView,
      )));
      // 并排组聚合运行态：主会话行自身空闲、组内有成员在跑时，行首（leading 槽）显示转圈。
      const groupRunningView = (props) => h(SidebarGroupRunning, {
        sessionId: props && props.sessionId,
        sidebarRight,
        uiSession: readService(scope, 'uiSession') || readService(rootCtx, 'uiSession'),
      });
      safeEffect('dsh-cockpit: side-by-side group running indicator', () => slots.inject('sidebar.session.row.leading', () => slots.register(
        { name: 'sidebar.session.row.leading', id: `${NS}-mirror-group-running`, order: 40 },
        groupRunningView,
      )));
      safeEffect('dsh-cockpit: side-by-side archive confirm', () => installArchiveConfirm(rootCtx, sidebarRight, sessions));
      safeEffect('dsh-cockpit: side-by-side row sync', () => installMirrorRowSync(layout, sidebarRight));
      safeEffect('dsh-cockpit: side-by-side widths', () => installMirrorWidthGuard(layout, sidebarRight));
      safeEffect('dsh-cockpit: side-by-side sidebar memory', () => installSidebarMemory(layout, sidebarRight));
      safeEffect('dsh-cockpit: side-by-side resources',
        () => resources.register(mirrorResourceProvider(sessions)));
      safeEffect('dsh-cockpit: side-by-side tab type', () => tabs.register({
        id: MIRROR_ID,
        kind: MIRROR_KIND,
        patterns: [`${MIRROR_ADDRESS}**`],
        priority: 'extension',
        keepMounted: true,
        canOpen: (address) => parseMirrorAddress(address) !== null,
        title: (address) => {
          const id = parseMirrorAddress(address)?.sessionId;
          if (!id) return t('mirror.tab');
          try {
            return sessions.list.getSnapshot().byId[id]?.displayTitle ?? id;
          } catch { return id; }
        },
      }));
      safeEffect('dsh-cockpit: side-by-side tab body',
        () => slots.inject('sidebar.right.pane.tab', () => slots.register({
          name: 'sidebar.right.pane.tab',
          key: MIRROR_ID,
          children: { [MIRROR_SLOT]: { kind: 'single', scope: 'session' } },
        }, MirrorTab)));
      safeEffect('dsh-cockpit: side-by-side conversation',
        () => slots.inject(MIRROR_SLOT, () => slots.register(
          { name: MIRROR_SLOT }, MirrorConversationPanel)));
    }
    function mirrorBadgeLabel(count) {
      return t('mirror.badge.title').replace('{n}', String(count));
    }
    function mirrorBadgeH(count) {
      const label = mirrorBadgeLabel(count);
      return h('span', {
        className: `${NS}-row-mirror-badge`,
        title: label,
        'aria-label': label,
        'data-count': String(count),
      },
      h('svg', {
        width: 13, height: 13, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        'stroke-width': 2, 'stroke-linecap': 'round', 'aria-hidden': 'true',
      },
      h('rect', { x: 3, y: 4, width: 7, height: 16, rx: 1.5 }),
      h('rect', { x: 14, y: 4, width: 7, height: 16, rx: 1.5 })),
      h('span', { className: `${NS}-row-mirror-badge-count` }, String(count)));
    }
    function mirrorBadgeDom(doc, count) {
      const label = mirrorBadgeLabel(count);
      const span = doc.createElement('span');
      span.className = `${NS}-row-mirror-badge`;
      span.title = label;
      span.setAttribute('aria-label', label);
      span.setAttribute('data-count', String(count));
      span.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="4" width="7" height="16" rx="1.5"></rect><rect x="14" y="4" width="7" height="16" rx="1.5"></rect></svg>`;
      const c = doc.createElement('span');
      c.className = `${NS}-row-mirror-badge-count`;
      c.textContent = String(count);
      span.appendChild(c);
      return span;
    }
    function mirrorLayoutIndex() {
      const hidden = new Set();
      const counts = new Map();
      const sr = sidebarRightSvc;
      if (!sr) return { hidden, counts };
      let tabs = [];
      try {
        const inv = sr.openTabs;
        tabs = inv && typeof inv.getSnapshot === 'function' ? inv.getSnapshot() : [];
      } catch { return { hidden, counts }; }
      for (const tab of tabs || []) {
        if (!tab || tab.kind !== MIRROR_KIND) continue;
        const parsed = parseMirrorAddress(tab.contentId);
        const mid = parsed && parsed.sessionId;
        if (!mid) continue;
        hidden.add(mid);
        const owner = tab.sessionId;
        if (owner) {
          let set = counts.get(owner);
          if (!set) { set = new Set(); counts.set(owner, set); }
          set.add(mid);
        }
      }
      return { hidden, counts };
    }
    function SidebarMirrorBadge({ sessionId, sidebarRight }) {
      const live = useSourceSnapshot(sidebarRight && sidebarRight.openTabs);
      if (!sessionId || !Array.isArray(live)) return null;
      const seen = new Set();
      for (const tab of live) {
        if (!tab || tab.sessionId !== sessionId || tab.kind !== MIRROR_KIND) continue;
        const parsed = parseMirrorAddress(tab.contentId);
        if (parsed && parsed.sessionId) seen.add(parsed.sessionId);
      }
      if (!seen.size) return null;
      // 主会话本身也计入：徽标 = 1 + 镜像会话数
      return mirrorBadgeH(seen.size + 1);
    }
    function SidebarGroupRunning({ sessionId, sidebarRight, uiSession }) {
      const live = useSourceSnapshot(sidebarRight && sidebarRight.openTabs);
      const statusMap = useSourceSnapshot((() => { try { return uiSession && uiSession.sessionStatus; } catch (_) { return undefined; } })());
      if (!sessionId || !Array.isArray(live)) return null;
      const members = [];
      for (const tab of live) {
        if (!tab || tab.sessionId !== sessionId || tab.kind !== MIRROR_KIND) continue;
        const parsed = parseMirrorAddress(tab.contentId);
        if (parsed && parsed.sessionId) members.push(parsed.sessionId);
      }
      if (!members.length) return null;
      const statusOfId = (id) => (statusMap && typeof statusMap.get === 'function' ? statusMap.get(id) : null);
      const selfSt = statusOfId(sessionId);
      const selfKind = selfSt && selfSt.pendingInteraction && selfSt.pendingInteraction.kind;
      const selfBusy = !!(selfSt && (selfSt.running === true || selfSt.completionUnread === true
        || selfKind === 'approval' || selfKind === 'plan-review' || selfKind === 'question'));
      if (selfBusy) return null; // 宿主已自行渲染自身状态，避免叠加
      const anyRun = members.some((mid) => { const s = statusOfId(mid); return !!(s && s.running === true); });
      if (!anyRun) return null;
      return h('span', { className: `${NS}-row-status` }, h(IconSpinner, { size: 14, className: `${NS}-row-spin` }));
    }
    // ============ 设置页：导航开关（可独立安装时显示） ============
    function pageTitle() {
      return t('settings.nav') + ' · ' + (t('settings.navToggle.title') || 'Navigation');
    }
    function Switch({ checked, onChange, label, disabled }) {
      return h('button', {
        className: `${NS}-switch`, role: 'switch', 'aria-checked': checked, 'aria-label': label,
        disabled: disabled ? 'disabled' : undefined,
        onClick: () => { if (!disabled) onChange(!checked); },
      });
    }
    function NavToggleRow({ titleKey, descKey, prefKey, fallback }) {
      const val = usePref(prefKey, fallback);
      return h('div', { className: `${NS}-set-row` },
        h('div', { className: `${NS}-set-row-main` },
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          h('div', { className: `${NS}-set-row-desc` }, t(descKey)),
        ),
        h(Switch, { checked: !!val, onChange: (v) => writePref(prefKey, v), label: t(titleKey) }),
      );
    }
    // contentAlign 是枚举（default/left），不能用布尔 Switch，否则写入 true 后 readContentAlign 读不到
    function ContentAlignRow() {
      const val = usePref(PREF_KEYS.contentAlign, 'default');
      const isLeft = val === 'left';
      return h('div', { className: `${NS}-set-row` },
        h('div', { className: `${NS}-set-row-main` },
          h('div', { className: `${NS}-set-row-title` }, t('settings.contentAlign.title')),
          h('div', { className: `${NS}-set-row-desc` }, t('settings.contentAlign.desc')),
        ),
        h(Switch, { checked: isLeft, onChange: (v) => writePref(PREF_KEYS.contentAlign, v ? 'left' : 'default'), label: t('settings.contentAlign.title') }),
      );
    }

    // ============ 运行中动效（独立装 nav 时自绘 spinner） ============
    // 外观 CSS（10 档 + 预览卡）在 core 基础 STYLE_TEXT 里，独立装 nav 会随 core 依赖一起注入；
    // 这里只补三件事：根元素 data-dsk-spin 开关、设置行、把自绘 spinner 插进左侧会话行。
    const SPIN_ATTR = 'data-dsk-spin';
    const SPIN_KEYS = ['dual', 'ring', 'halo', 'orig', 'beads', 'gap', 'comet', 'breath', 'sweep', 'pulse'];
    const SPIN_DEFAULT = 'dual';
    const SPIN_OPTIONS = [
      { id: 'dual', labelKey: 'settings.spin.dual' },
      { id: 'ring', labelKey: 'settings.spin.ring' },
      { id: 'halo', labelKey: 'settings.spin.halo' },
      { id: 'orig', labelKey: 'settings.spin.orig' },
      { id: 'beads', labelKey: 'settings.spin.beads' },
      { id: 'gap', labelKey: 'settings.spin.gap' },
      { id: 'comet', labelKey: 'settings.spin.comet' },
      { id: 'breath', labelKey: 'settings.spin.breath' },
      { id: 'sweep', labelKey: 'settings.spin.sweep' },
      { id: 'pulse', labelKey: 'settings.spin.pulse' },
    ];
    function currentSpinStyle() {
      const v = readPref(PREF_KEYS.spinStyle, SPIN_DEFAULT);
      return SPIN_KEYS.includes(v) ? v : SPIN_DEFAULT;
    }
    function syncSpinStyle() {
      if (typeof document === 'undefined') return;
      try { document.documentElement.setAttribute(SPIN_ATTR, currentSpinStyle()); } catch (e) { /* ignore */ }
    }

    // 宿主侧栏「进行中」状态点是 span 结构（不是 svg），改不了它的形状；
    // 独立装 nav 时在同一个图标位插入自绘 svg，并把宿主那个 span 藏掉。
    const SPIN_HOST_ATTR = 'data-dsh-cockpit-spin-host';
    const LIVE_SPIN_CLS = `${NS}-nav-live-spin`;
    const LIVE_SPIN_STYLE_ID = `${NS}-nav-live-spin`;
    function ensureLiveSpinStyle() {
      if (typeof document === 'undefined' || !document.head) return;
      let el = document.getElementById(LIVE_SPIN_STYLE_ID);
      if (!el) {
        el = document.createElement('style');
        el.id = LIVE_SPIN_STYLE_ID;
        document.head.appendChild(el);
      }
      const css = `[${SPIN_HOST_ATTR}="1"]{display:none!important}`;
      if (el.textContent !== css) el.textContent = css;
    }
    function spinParts() {
      return [
        { tag: 'circle', attrs: { cx: 12, cy: 12, r: 9, className: `${NS}-spin-track` } },
        { tag: 'path', attrs: { d: 'M21 12a9 9 0 0 0-9-9', className: `${NS}-spin-arc` } },
        { tag: 'circle', attrs: { cx: 12, cy: 12, r: 6, fill: 'currentColor', stroke: 'none', className: `${NS}-spin-dot` } },
      ];
    }
    function IconSpinner(props) {
      return h(StrokeIcon, props, ...spinParts().map((p) => h(p.tag, p.attrs)));
    }
    function spinInnerHtml() {
      return spinParts()
        .map((p) => `<${p.tag} ${Object.entries(p.attrs)
          .map(([k, v]) => (k === 'className' ? `class="${v}"` : `${k}="${v}"`))
          .join(' ')}></${p.tag}>`)
        .join('');
    }
    function syncSessionSpinners() {
      if (typeof document === 'undefined') return;
      const rows = document.querySelectorAll('[data-row-key^="session:"]');
      for (const row of rows) {
        const host = row.querySelector('[data-state="ongoing"]');
        const live = row.querySelector(`.${LIVE_SPIN_CLS}`);
        if (!host) {
          if (live) live.remove();
          continue;
        }
        if (!live) {
          const el = document.createElement('span');
          el.className = `${NS}-row-status ${LIVE_SPIN_CLS}`;
          el.setAttribute('aria-hidden', 'true');
          el.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="${NS}-row-spin">${spinInnerHtml()}</svg>`;
          if (host.parentNode) host.parentNode.insertBefore(el, host);
        }
        if (host.getAttribute(SPIN_HOST_ATTR) !== '1') host.setAttribute(SPIN_HOST_ATTR, '1');
      }
    }
    function installSessionSpinnerSync() {
      if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return () => {};
      let timer = null;
      const schedule = () => {
        if (timer) return;
        timer = setTimeout(() => { timer = null; syncSessionSpinners(); }, 120);
      };
      const obs = new MutationObserver(schedule);
      try {
        obs.observe(document.body, {
          childList: true, subtree: true,
          attributes: true, attributeFilter: ['data-state', 'data-row-key'],
        });
      } catch (e) { /* ignore */ }
      syncSessionSpinners();
      return () => {
        try { obs.disconnect(); } catch (e) { /* ignore */ }
        if (timer) { clearTimeout(timer); timer = null; }
      };
    }

    // 运行中动效选择：一排预览卡片（data-spin-preview 复用 core 里同一套样式变量）
    function SpinStyleRow() {
      const raw = usePref(PREF_KEYS.spinStyle, SPIN_DEFAULT);
      const value = SPIN_KEYS.includes(raw) ? raw : SPIN_DEFAULT;
      return h('div', { className: `${NS}-set-row ${NS}-set-row-col` },
        h('div', { style: { minWidth: 0 } },
          h('div', { className: `${NS}-set-row-title` }, t('settings.spin.title')),
          h('div', { className: `${NS}-set-row-desc` }, t('settings.spin.desc')),
        ),
        h('div', { className: `${NS}-set-spin-cards`, role: 'group', 'aria-label': t('settings.spin.title') },
          SPIN_OPTIONS.map((opt) =>
            h('button', {
              key: opt.id, type: 'button',
              className: `${NS}-set-spin-card`,
              'aria-pressed': value === opt.id ? 'true' : 'false',
              onClick: () => writePref(PREF_KEYS.spinStyle, opt.id),
            },
              h('span', { className: `${NS}-set-spin-preview`, 'data-spin-preview': opt.id },
                h(IconSpinner, { size: 30 })),
              h('span', { className: `${NS}-set-spin-card-label` }, t(opt.labelKey)),
            ),
          ),
        ),
      );
    }

    // 激活页签样式：外观 CSS 也在 core 基础样式里；页签栏渲染器目前仍在 suite，
    // 独立装 nav 时没有可套的页签栏，所以这里只同步根属性（页签栏并入 nav 后自动生效）。
    const TAB_ATTR = 'data-dsk-tab';
    const TAB_KEYS = ['glass', 'glass-thin', 'pill', 'underline', 'outline', 'solid', 'top'];
    const TAB_DEFAULT = 'glass';
    function currentTabStyle() {
      const v = readPref(PREF_KEYS.themeTabStyle, TAB_DEFAULT);
      return TAB_KEYS.includes(v) ? v : TAB_DEFAULT;
    }
    function syncTabStyle() {
      if (typeof document === 'undefined') return;
      try { document.documentElement.setAttribute(TAB_ATTR, currentTabStyle()); } catch (e) { /* ignore */ }
    }
    function NavPage() {
      return h('div', { className: `${NS}-nav-page`, style: { padding: '16px 20px' } },
        h('div', { className: `${NS}-set-group-title`, style: { fontWeight: 600, marginBottom: 10 } }, pageTitle()),
        h(NavToggleRow, { titleKey: 'settings.navToggle.title', descKey: 'settings.navToggle.desc', prefKey: PREF_KEYS.navEnabled, fallback: true }),
        h(NavToggleRow, { titleKey: 'settings.navHover.title', descKey: 'settings.navHover.desc', prefKey: PREF_KEYS.navHover, fallback: true }),
        h(NavToggleRow, { titleKey: 'settings.navArrows.title', descKey: 'settings.navArrows.desc', prefKey: PREF_KEYS.navArrows, fallback: false }),
        h(NavToggleRow, { titleKey: 'settings.navHistory.title', descKey: 'settings.navHistory.desc', prefKey: PREF_KEYS.navHistory, fallback: false }),
        h(ContentAlignRow),
        h(SpinStyleRow),
      );
    }

    // ============ 装配：启动底色/对齐 DOM 同步 + 设置页 ============
    let syncStarted = false;
    function startNavSyncs(ctx) {
      if (syncStarted) return;
      syncStarted = true;
      try { installStyles && installStyles(); } catch (e) { /* ignore */ }
      try { installSidebarTintSync && installSidebarTintSync(); } catch (e) { console.warn(LOG, 'installSidebarTintSync failed', e); }
      try { syncTintRows && syncTintRows(); } catch (e) { /* ignore */ }
      try { syncContentAlign && syncContentAlign(); } catch (e) { /* ignore */ }
      try { syncSpinStyle && syncSpinStyle(); } catch (e) { /* ignore */ }
      try { syncTabStyle && syncTabStyle(); } catch (e) { /* ignore */ }
      try { ensureLiveSpinStyle && ensureLiveSpinStyle(); } catch (e) { /* ignore */ }
      try { installSessionSpinnerSync && installSessionSpinnerSync(); } catch (e) { /* ignore */ }
      // 切档即时重挂根属性（外观由 CSS 变量切，不需要重建 DOM）
      try { subPref(() => { try { syncSpinStyle(); } catch (_) {} }); } catch (e) { /* ignore */ }
      // 会话切换/数据变更时再同步一次（face + viewSessionStore 可用时）
      try {
        const core = window.__dshCockpitCore;
        if (core && core.viewSessionStore && typeof core.viewSessionStore.subscribe === 'function') {
          ctx.effect(() => core.viewSessionStore.subscribe(() => {
            try { syncTintRows && syncTintRows(); syncContentAlign && syncContentAlign(); } catch (_) {}
          }), 'dsh-cockpit-nav: session sync');
        }
      } catch (e) { /* ignore */ }
    }

    function register(ctx) {
      // 聚合包在场就让位（聚合包 features/40.js 已装配全部 nav）
      try {
        if (ctx && typeof ctx.get === 'function' && ctx.get('cockpitExtensions')) {
          console.info(LOG, '聚合包已提供导航装配，跳过独立注册');
          return;
        }
      } catch (e) { /* 独立安装，继续 */ }
      startNavSyncs(ctx);
      // 设置页
      try {
        const dispose = ctx.slots.inject('settings.section', () =>
          ctx.slots.register(
            { name: 'settings.section', id: 'dsh-cockpit-nav', order: 163, label: () => pageTitle() },
            () => h(NavPage),
          ),
        );
        ctx.effect(() => dispose, 'dsh-cockpit-nav: settings slot');
      } catch (e) {
        console.warn(LOG, 'register settings.section failed:', e && e.message ? e.message : e);
      }
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        let started = false;
        const tryStart = () => {
          if (started) return true;
          const core = window.__dshCockpitCore;
          if (!core || typeof core.h !== 'function' || !core.NS) return false;
          bindCore(core);
          started = true;
          try { register(ctx); } catch (e) { console.warn(LOG, 'start failed:', e && e.message ? e.message : e); }
          return true;
        };
        if (!tryStart()) {
          let n = 0;
          const id = setInterval(() => { if (tryStart() || ++n > 60) clearInterval(id); }, 250);
          try { ctx.effect(() => () => clearInterval(id), 'dsh-cockpit-nav: wait core'); } catch (e) { /* ignore */ }
        }
      },
    };
  },
});
