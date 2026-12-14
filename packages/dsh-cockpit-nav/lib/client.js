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
