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
    // ---------- 会话导航箭头（四期 v6） ----------
    // 需求：把宿主「回到底部」∨ 换成一对贴在输入框上方的小箭头，逐条跳到「我发的消息」；
    // 往上到已加载内容顶部时自动触发宿主的「加载更早」，加载完落到新出现的那条用户消息。
    // 宿主 ∨ 是 React 条件渲染（滚到底自动消失）、类名带 CSS Modules 哈希，硬搬 DOM 会闪、
    // 会丢状态机；所以仍是「隐藏宿主 ∨ + 自绘一对按钮 + 自己实现跳转」。
    // 开关关 / 导航条被宿主隐藏时整组撤销，宿主原生 ∨ 自动恢复（降级）。
    const NAV_ARROWS_STYLE_ID = `${NS}-nav-arrows-style`;
    const NAV_ARROWS_ROOT_ID = `${NS}-nav-arrows-root`;
    const NAV_ARROW_SIZE = 22;
 // 实机反馈：28 仍偏大且顶到右侧栏 → 22，右侧正好留出小间距
    const NAV_ARROW_BASE_SIZE = 28;
 // 改动前按钮尺寸，用来把箭头组右边缘钉回原位置，保持右侧空白不变
    const NAV_ARROW_GAP = 8;
 // 按钮组底部离输入框顶部的距离（贴着输入框）
    const NAV_ARROW_INNER_GAP = 8;
 // 两按钮竖排间距，与静态 CSS 的 gap 一致
    const NAV_TARGET_INSET = 24;
 // 跳转后目标消息距滚动视口顶部留白
    const NAV_LOAD_TIMEOUT_MS = 8000;
 // 自动「加载更早」等待上限，超时静默放弃
    // 宿主类名带 CSS Modules 哈希，只认稳定后缀 / data 属性
    const NAV_USER_ROW_SELECTOR = 'div[class*="_userRow"]';
 // .Sixlwa_userRow：我发的消息行
    const NAV_LOAD_OLDER_SELECTOR = 'div[class*="_older"] > button';
 // .EvIC1a_older：仅 hasMore 时渲染
    const NAV_COMPOSER_SELECTOR = '[data-composer-card]';
    const NAV_COLUMN_SELECTOR = '[data-slot="conversation.chat.flow"]';
 // 正文内容列（稳定 data 属性，无哈希）
    // ↓ 在上、↑ 在下：保留原 ∨ 在上、↑ 追加的相对次序
    const NAV_ARROW_DEFS = [
      {
        dir: 'down',
        labelKey: 'settings.navArrows.nextMine',
        icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>',
      },
      {
        dir: 'up',
        labelKey: 'settings.navArrows.prevMine',
        icon: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg>',
      },
    ];
    // 自动「加载更早」的挂起状态：与位置观察器分开，关开关 / 降级时必须对称清掉
    let navArrowsLoading = false;
    let navArrowsLoadTimer = null;
    let navArrowsLoadMO = null;
    let navArrowsLoadFirst = null;
    let navArrowsLoadCount = 0;
    // 「加载更早」落点的再钉计时器：宿主会在内容前插后把容器拉回底部（实机两次复现），
    // 我们在 MutationObserver 里立即滚也会被同一拍覆盖，只能稍后按目标行实时位置再钉
    let navArrowsPinTimers = [];
    function readNavArrows() {
      return readBoolPref(PREF_KEYS.navArrows, true); // 默认打开
    }
    function readNavHistory() {
      return readBoolPref(PREF_KEYS.navHistory, true); // 历史消息按钮开关，默认开
    }
    function readNavKeyHistory() {
      return readBoolPref(PREF_KEYS.navKeyHistory, true); // 输入框 ↑/↓ 调历史开关，默认开
    }
    // 历史消息按钮图标（时钟 + 列表线稿，与宿主同款描边风）
    const NAV_HISTORY_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9 9 0 0 0-6.36 2.64L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>';
    // 导航条真的可见才算数：宿主 @container (width<=900px) 会 display:none，
    // 轮次少于 2 条时整个 nav 都不渲染 —— 两种情况下都不能接管宿主 ∨
    function navArrowFrame(contentEl) {
      if (typeof document === 'undefined') return null;
      const nav = (contentEl && typeof contentEl.querySelector === 'function'
        ? contentEl.querySelector(CONTENT_ALIGN_NAV_SELECTOR) : null)
        || document.querySelector(CONTENT_ALIGN_NAV_SELECTOR);
      if (!nav) return null;
      if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
        try { if (window.getComputedStyle(nav).display === 'none') return null; } catch (_) { /* 忽略 */ }
      }
      return nav;
    }
    // 可见的会话容器：主会话 + 每个并排镜像列都可能同时在场，导航箭头必须按容器各挂一套。
    // 注意：收起右侧栏后，镜像列的 [data-conversation-content] 仍留在 DOM 里、只是 visibility:hidden
    // （尺寸还在、offsetParent 也非 null）。若只按尺寸/offsetParent 判定，就会把隐藏镜像列当成活容器：
    // 它的箭头 root 不被摘除，还会因「本列 composer 查不到 → 全局回退」被摆到主会话 composer 上，
    // 与主会话箭头重叠（实机 bug）。所以这里必须连可见性一起判。
    function navElVisible(el) {
      if (!el || typeof el.getBoundingClientRect !== 'function') return false;
      try {
        const r = el.getBoundingClientRect();
        if (!(r.width > 0 && r.height > 0 && el.offsetParent !== null)) return false;
      } catch (_) { return false; }
      if (typeof el.checkVisibility === 'function') {
        try { if (!el.checkVisibility({ checkVisibilityCSS: true })) return false; } catch (_) { /* 忽略 */ }
      }
      if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
        try {
          const cs = window.getComputedStyle(el);
          if (cs && (cs.visibility === 'hidden' || cs.display === 'none')) return false;
        } catch (_) { /* 忽略 */ }
      }
      return true;
    }
    // 同一个 pane 内（主区 / 每个镜像列）正常只会有一份会话容器。切会话的瞬间，React 可能让
    // 「旧的 [data-conversation-content]」还没卸载、新的已经挂上，两份同时 connected —— 若都当
    // 活容器就会各挂一套箭头（同位置双箭头）。这里按 pane 归组，每组只保留「有输入框 + 有消息」
    // 的那一份（同分取靠后者＝较新挂载），主区与各镜像列互不影响，多列并排仍各自有一套。
    function navContainerPaneKey(el) {
      try {
        const pane = el.closest('[data-dockkit-pane],[data-sidebar-right-session]');
        if (pane) return pane;
      } catch (_) { /* 忽略 */ }
      return null; // null = 主区
    }
    function dedupeNavContainers(list) {
      const groups = new Map();
      for (const el of list) {
        const key = navContainerPaneKey(el);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(el);
      }
      if (groups.size === list.length) return list; // 没有同 pane 冲突，原样返回
      const out = [];
      for (const els of groups.values()) {
        if (els.length === 1) { out.push(els[0]); continue; }
        let best = els[els.length - 1];
        let bestScore = -1;
        for (const el of els) {
          let score = 0;
          try { if (navComposerRect(el)) score += 4; } catch (_) { /* 忽略 */ }
          try { if (navHasMessages(el)) score += 2; } catch (_) { /* 忽略 */ }
          if (score >= bestScore) { bestScore = score; best = el; } // 平局取靠后者（较新挂载）
        }
        out.push(best);
      }
      return out;
    }
    function navContainers() {
      if (typeof document === 'undefined') return [];
      const list = Array.prototype.slice.call(document.querySelectorAll(CONTENT_ALIGN_SCOPE))
        .filter(navElVisible);
      return dedupeNavContainers(list);
    }
    // 只认「可见的主会话」容器：DSH 切会话 / 开并排镜像时，文档里可能同时挂多份
    // [data-conversation-content]（隐藏的旧会话、右侧镜像列）。全局 querySelector 只会取第一份，
    // 若它恰好是隐藏的或镜像列，箭头就绑到看不见的消息流上 —— 表现就是「点了没反应」。
    function activeChatContent() {
      if (typeof document === 'undefined') return null;
      const all = Array.prototype.slice.call(document.querySelectorAll(CONTENT_ALIGN_SCOPE));
      if (!all.length) return null;
      const vis = all.filter(navElVisible);
      const pool = vis.length ? vis : all;
      const mirrorAttr = `[data-${NS}-mirror-tab],[data-sidebar-right-session]`;
      const main = pool.find((el) => {
        try { return !el.closest(mirrorAttr); } catch (_) { return true; }
      });
      return main || pool[0];
    }
    function navUserRows(contentEl) {
      const scope = contentEl || document;
      if (!scope || typeof scope.querySelectorAll !== 'function') return [];
      return Array.prototype.slice.call(scope.querySelectorAll(NAV_USER_ROW_SELECTOR));
    }
    // 优先从「真正的滚动容器」里取用户消息行：activeChatContent 失效、取到 document 兜底时，
    // 若直接全文档 querySelectorAll，会把隐藏会话 / 镜像列里的 userRow 也混进来（顺序错乱 → 跳多格）。
    // 滚动容器是宿主亲手挑的可见层，从它子树里取行最稳。
    function navRowsFor(scroller, contentEl) {
      if (scroller && typeof scroller.querySelectorAll === 'function') {
        const list = Array.prototype.slice.call(scroller.querySelectorAll(NAV_USER_ROW_SELECTOR));
        if (list.length) return list;
      }
      return navUserRows(contentEl);
    }
    function navLoadButton(scroller, scope) {
      const fromScroller = scroller && typeof scroller.querySelector === 'function'
        ? scroller.querySelector(NAV_LOAD_OLDER_SELECTOR) : null;
      if (fromScroller) return fromScroller;
      return scope && typeof scope.querySelector === 'function'
        ? scope.querySelector(NAV_LOAD_OLDER_SELECTOR) : null;
    }
    function navScroller(contentEl) {
      const fromContent = contentEl && contentEl.querySelector('[data-conversation-scroll]');
      if (fromContent) return fromContent;
      if (typeof document === 'undefined') return null;
      const all = Array.prototype.slice.call(document.querySelectorAll('[data-conversation-scroll]'));
      if (!all.length) return null;
      // 优先挑真正能滚的那份（内容高度 > 可视高度），避免拿到隐藏会话 / 未挂载的滚动层
      const scrolly = all.find((el) => (Number(el.scrollHeight) || 0) > (Number(el.clientHeight) || 0) + 1);
      return scrolly || all[0];
    }
    // 「当前」= 正文顶线（滚动视口顶 + NAV_TARGET_INSET）所在的那条用户消息。
    // 落点也钉在同一条线上，所以「跳一次 = 走一格」，不会因取「视口中线最近一条」而一次跨多格。
    function navCurrentIndex(rows, scroller) {
      if (!rows.length) return -1;
      let line = 0;
      if (scroller && typeof scroller.getBoundingClientRect === 'function') {
        const b = scroller.getBoundingClientRect();
        const h = Number(b.height) || Number(scroller.clientHeight) || 0;
        line = b.top + (h > 0 ? NAV_TARGET_INSET : 0);
      }
      let current = -1;
      for (let i = 0; i < rows.length; i += 1) {
        const r = typeof rows[i].getBoundingClientRect === 'function' ? rows[i].getBoundingClientRect() : null;
        if (!r) continue;
        if (r.top <= line + 1) current = i; else break;
      }
      return current;
    }
    // 派发宿主认可的「阅读意图」：宿主 ChatViewport 在 READING_INTENTS（wheel / pointerdown /
    // keydown…，不查 isTrusted）上打断跟随——followingTail 时任何程序化 scrollTo 都会在
    // scroll 事件里被 followTail() 吸回底部（实机 trace：↑ 后 5s 位置回到 max）。
    // 我们的箭头按钮挂在 body 上、不在滚动容器内，点击的 pointerdown 不会经过 scroller，
    // 宿主感知不到阅读意图 → 滚动前必须自己补一个 pointerdown（普通 Event 即可，
    // 宿主 pointerdown 分支不查 instanceof / 键值）。
    function navReaderIntent(scroller) {
      if (!scroller || typeof scroller.dispatchEvent !== 'function') return;
      try { scroller.dispatchEvent(new Event('pointerdown', { bubbles: true })); } catch (_) { /* 忽略 */ }
    }
    function navScrollRow(scroller, row, instant) {
      if (!row) return;
      navReaderIntent(scroller);
      // 首选「精确滚到 目标行顶 = 视口顶 + inset」：与 navCurrentIndex 用同一条线，
      // 落点稳定、每次只走一格；不依赖 scrollIntoView 的 block 语义（不同引擎不一）。
      // 目标必须夹取进 [0, max]：最底部那条用户消息的「行顶 - inset」可能超出可滚上限
      // （下方只剩它的回复），不夹取会被浏览器 clamp 成原地不动（实机反馈「↓ 点了没反应」）。
      const b = scroller && typeof scroller.getBoundingClientRect === 'function' ? scroller.getBoundingClientRect() : null;
      const r = typeof row.getBoundingClientRect === 'function' ? row.getBoundingClientRect() : null;
      if (b && r) {
        const max = Math.max(0, (Number(scroller.scrollHeight) || 0) - (Number(scroller.clientHeight) || 0));
        const want = (Number(scroller.scrollTop) || 0) + (r.top - b.top) - NAV_TARGET_INSET;
        const top = Math.min(max, Math.max(0, want));
        try {
          if (typeof scroller.scrollTo === 'function') { scroller.scrollTo({ top, behavior: instant ? 'auto' : 'smooth' }); return; }
          scroller.scrollTop = top; return;
        } catch (_) { /* 退回 scrollIntoView */ }
      }
      if (typeof row.scrollIntoView === 'function') {
        try { row.scrollIntoView({ block: 'start', behavior: instant ? 'auto' : 'smooth' }); } catch (_) { /* 忽略 */ }
      }
    }
    function setNavArrowsBusy(busy) {
      for (const root of navArrowsRoots.values()) {
        if (!root || !root.isConnected) continue;
        if (busy) root.dataset.busy = '1'; else delete root.dataset.busy;
      }
    }
    function cancelNavArrowsPending() {
      navArrowsLoading = false;
      if (navArrowsLoadTimer) { clearTimeout(navArrowsLoadTimer); navArrowsLoadTimer = null; }
      if (navArrowsLoadMO) { navArrowsLoadMO.disconnect(); navArrowsLoadMO = null; }
      navArrowsLoadFirst = null;
      navArrowsLoadCount = 0;
      setNavArrowsBusy(false);
    }
    function clearNavArrowsPins() {
      for (const timer of navArrowsPinTimers) clearTimeout(timer);
      navArrowsPinTimers = [];
    }
    // 「加载更早」的落点保卫：内容前插后宿主会把容器拉回底部，MutationObserver 里
    // 立即滚会被同一拍覆盖（实机：61 → 1494 → 1680=底部）。对策：瞬时落点 + 五次再钉
    // （实机 trace：宿主吸底窗口 ≥600ms，两次再钉都被盖回）——按目标行实时 rect 重算
    // 期望位置，漂了就立刻拉回来；行被 React 重建则放弃。
    function navArrowsPinTarget(scroller, row) {
      clearNavArrowsPins();
      const pin = (delay) => {
        const timer = setTimeout(() => {
          navArrowsPinTimers = navArrowsPinTimers.filter((x) => x !== timer);
          if (!navArrowsOn) return;
          if (!scroller || typeof scroller.getBoundingClientRect !== 'function') return;
          if (!row || typeof row.getBoundingClientRect !== 'function') return;
          const b = scroller.getBoundingClientRect();
          const r = row.isConnected ? row.getBoundingClientRect() : null;
          if (!b || !r || !(Number(r.height) > 0)) return; // 目标行已不在文档里 → 放弃
          const max = Math.max(0, (Number(scroller.scrollHeight) || 0) - (Number(scroller.clientHeight) || 0));
          const want = Math.min(max, Math.max(0, (Number(scroller.scrollTop) || 0) + (r.top - b.top) - NAV_TARGET_INSET));
          const cur = Number(scroller.scrollTop) || 0;
          if (Math.abs(cur - want) > 4) {
            try { scroller.scrollTo({ top: want }); } catch (_) { scroller.scrollTop = want; }
          }
        }, delay);
        navArrowsPinTimers.push(timer);
      };
      pin(150);
      pin(400);
      pin(800);
      pin(1300);
      pin(1900);
    }
    function finishOlderPage(scroller, scope, timedOut) {
      const rows = navRowsFor(scroller, scope);
      const first = navArrowsLoadFirst;
      const count = navArrowsLoadCount;
      cancelNavArrowsPending();
      // 目标 = 新加载块里紧邻原顶部那条，才是连续的「上一个我发的消息」
      let target = null;
      if (first) {
        const at = rows.indexOf(first);
        if (at > 0) target = rows[at - 1];
      }
      if (!target && rows.length > count) target = rows[0]; // 原第一行被 React 重建时降级取最顶
      if (!target && timedOut) return; // 超时且没加载出任何新内容：静默不动
      if (target) {
        // 瞬时落点（smooth 动画的 300ms 窗口正好被宿主回底覆盖）+ 两次再钉保位置
        navScrollRow(scroller, target, true);
        navArrowsPinTarget(scroller, target);
      }
    }
    function requestOlderPage(scroller, scope, rows) {
      const btn = navLoadButton(scroller, scope);
      if (!btn || btn.disabled) return; // 没有更多历史 / 正在加载 → 静默
      navArrowsLoading = true;
      navArrowsLoadFirst = rows[0] || null;
      navArrowsLoadCount = rows.length;
      setNavArrowsBusy(true);
      if (typeof MutationObserver !== 'undefined') {
        navArrowsLoadMO = new MutationObserver(() => {
          if (!navArrowsLoading) return;
          const now = navRowsFor(scroller, scope);
          const first = navArrowsLoadFirst;
          if ((first && now.indexOf(first) > 0) || now.length > navArrowsLoadCount) {
            finishOlderPage(scroller, scope, false);
          }
        });
        try { navArrowsLoadMO.observe(scope, { childList: true, subtree: true }); } catch (_) { /* 忽略 */ }
      }
      navArrowsLoadTimer = setTimeout(() => {
        if (navArrowsLoading) finishOlderPage(scroller, scope, true);
      }, NAV_LOAD_TIMEOUT_MS);
      try { btn.click(); } catch (_) { finishOlderPage(scroller, scope, true); }
    }
    function scrollConversation(dir, contentElArg) {
      if (typeof document === 'undefined') return;
      const contentEl = (contentElArg && contentElArg.isConnected ? contentElArg : null) || activeChatContent();
      const scope = contentEl || document;
      const scroller = navScroller(contentEl);
      const rows = navRowsFor(scroller, contentEl);
      if (!rows.length || navArrowsJumping) return;
      // 用户点了箭头 = 新的滚动指令：立刻撤销上一轮「加载更早」的落点保卫钉，
      // 否则残留的钉会在平滑动画中途把视口拉回老落点（真机 down 被拉回的根因）。
      clearNavArrowsPins();
      const current = navCurrentIndex(rows, scroller);
      const step = dir === 'up' ? -1 : 1;
      // 顶部还没任何行被顶线跨过（current = -1）：向下取第一条，向上则触发加载更早
      const next = current < 0 ? (step > 0 ? 0 : -1) : current + step;
      if (next < 0) {
        // 往上已到已加载内容顶部：自动触发宿主「加载更早」，加载完落到新出现的那条
        if (dir === 'up' && scroller && !navArrowsLoading) requestOlderPage(scroller, scope, rows);
        return;
      }
      if (next >= rows.length) {
        // 往下已到最后一个用户消息：再点一次直达会话最新（底部），把最新的回复看完
        if (dir === 'down' && scroller) {
          navArrowsJumping = true;
          if (navArrowsJumpTimer) clearTimeout(navArrowsJumpTimer);
          navArrowsJumpTimer = setTimeout(() => { navArrowsJumping = false; navArrowsJumpTimer = null; }, 320);
          scroller.scrollTo({ top: Math.max(0, scroller.scrollHeight - scroller.clientHeight), behavior: 'smooth' });
        }
        return;
      }
      navArrowsJumping = true;
      if (navArrowsJumpTimer) clearTimeout(navArrowsJumpTimer);
      navArrowsJumpTimer = setTimeout(() => { navArrowsJumping = false; navArrowsJumpTimer = null; }, 320);
      navScrollRow(scroller, rows[next]);
    }
    // 每个可见会话容器各一套箭头（主会话 + 并排镜像列）；容器消失时随 root 一起摘掉。
    const navArrowsRoots = new Map();
    let navArrowsRootSeq = 0;
    function navArrowsRoot(contentEl) {
      let root = navArrowsRoots.get(contentEl);
      if (root && root.isConnected) return root;
      root = document.createElement('div');
      navArrowsRootSeq += 1;
      root.id = `${NAV_ARROWS_ROOT_ID}-${navArrowsRootSeq}`;
      root.className = `${NS}-nav-arrows`;
      // 先隐藏：容器刚挂载时可能还量不到输入框/正文列坐标，若此刻就 display:flex，
      // 会先在视口左上角闪一下、下一轮 sync 才挪到正确位置。定位成功才点亮。
      root.dataset.on = '0';
      for (const def of NAV_ARROW_DEFS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `${NS}-nav-arrow`;
        btn.dataset.dir = def.dir;
        btn.setAttribute('aria-label', t(def.labelKey));
        btn.title = t(def.labelKey);
        btn.innerHTML = def.icon;
        btn.addEventListener('click', () => scrollConversation(def.dir, contentEl));
        root.appendChild(btn);
      }
      // 历史消息按钮：竖排在两个箭头正下方、同款 22px 圆钮；悬浮/点击弹出「我发过的消息」列表。
      const histBtn = document.createElement('button');
      histBtn.type = 'button';
      histBtn.className = `${NS}-nav-arrow ${NS}-nav-history-btn`;
      histBtn.dataset.role = 'history';
      histBtn.setAttribute('aria-label', t('navHistory.button'));
      histBtn.title = t('navHistory.button');
      histBtn.innerHTML = NAV_HISTORY_ICON;
      histBtn.addEventListener('mouseenter', () => openNavHistory(contentEl, histBtn));
      histBtn.addEventListener('mouseleave', () => scheduleNavHistoryClose());
      histBtn.addEventListener('click', (ev) => {
        try { ev.preventDefault(); ev.stopPropagation(); } catch (_) { /* 忽略 */ }
        if (navHistoryPop && navHistoryPop.dataset.on === '1' && navHistoryRootEl === contentEl) {
          navHistoryPinned = !navHistoryPinned;
          if (!navHistoryPinned) closeNavHistory(true);
        } else {
          navHistoryPinned = true;
          openNavHistory(contentEl, histBtn);
        }
      });
      root.appendChild(histBtn);
      // 挂 body 而非任何会话容器：宿主标题栏是 containment 容器，
      // 其内部的 position:fixed 会以标题栏为包含块，视口坐标全错
      document.body.appendChild(root);
      navArrowsRoots.set(contentEl, root);
      return root;
    }
    function navComposerRect(contentEl) {
      const scope = contentEl || activeChatContent() || (typeof document !== 'undefined' ? document : null);
      let card = scope && scope.querySelector ? scope.querySelector(NAV_COMPOSER_SELECTOR) : null;
      // 全局回退只用于「没指定容器」的主路径。一旦调用方给了明确 contentEl（主会话或某个镜像列），
      // 就绝不能回退到别处的 composer —— 否则隐藏镜像列查不到自己的输入框时，会被摆到主会话
      // 输入框右侧，和主会话箭头重叠（实机 bug）。
      if (!card && !contentEl && typeof document !== 'undefined') {
        card = document.querySelector(NAV_COMPOSER_SELECTOR);
      }
      if (!card || typeof card.getBoundingClientRect !== 'function') return null;
      const r = card.getBoundingClientRect();
      return r && Number(r.width) > 0 ? r : null;
    }
    function navColumnRect(contentEl) {
      const scope = contentEl || activeChatContent() || (typeof document !== 'undefined' ? document : null);
      if (!scope || typeof scope.querySelector !== 'function') return null;
      // 与 navComposerRect 同规则：给了明确 contentEl 就只在它自己的子树里找，绝不跨容器回退。
      let col = scope.querySelector(NAV_COLUMN_SELECTOR) || scope.querySelector('[class*="_column"]');
      if (!col && !contentEl && typeof document !== 'undefined') {
        col = document.querySelector(NAV_COLUMN_SELECTOR) || document.querySelector('[class*="_column"]');
      }
      if (!col || typeof col.getBoundingClientRect !== 'function') return null;
      const r = col.getBoundingClientRect();
      return r && Number(r.width) > 0 ? r : null;
    }
    function positionNavArrows(root, contentEl, allowFallback) {
      if (!root) return false;
      const target = contentEl || activeChatContent();
      const col = navColumnRect(target);
      const cr = navComposerRect(target);
      // 切会话时容器常先以全宽布局出现、输入框后到：此时若拿正文列右边当锚点，
      // 箭头会先出现在最右边再弹回输入框右侧。没拿到输入框就保持隐藏，等重试。
      if (!cr && !allowFallback) {
        root.dataset.on = '0';
        return false;
      }
      // 只按「当前可见的按钮」算组高：箭头可能被关掉只剩历史按钮，或反过来。
      const visibleBtns = Array.prototype.slice.call(root.children).filter(
        (b) => b && b.style && b.style.display !== 'none',
      );
      const btnCount = visibleBtns.length || 1;
      const totalH = btnCount * NAV_ARROW_SIZE
        + (btnCount - 1) * NAV_ARROW_INNER_GAP;
      // 横向：把「箭头组右边缘」钉在改动前的位置（原按钮 28px 时 right = card.right + 28），
      // 按钮缩小后整体右移、右边缘不动，保证输入框到右侧的空白宽度和以前一模一样。
      let leftPx = null;
      if (cr) leftPx = Math.round(cr.right) + (NAV_ARROW_BASE_SIZE - NAV_ARROW_SIZE);
      else if (col) leftPx = Math.round(col.right);
      else {
        const nav = navArrowFrame(target);
        if (nav && typeof nav.getBoundingClientRect === 'function') leftPx = Math.round(nav.getBoundingClientRect().right);
      }
      if (leftPx === null) {
        // 坐标还没就绪：保持隐藏，交给 sync 的短重试补定位，绝不带着默认 left/top 亮相。
        root.dataset.on = '0';
        return false;
      }
      // 纵向：贴输入框上方（组底边离卡片顶 8px）；没有卡片时退回导航条正下方
      let topPx = null;
      if (cr) topPx = Math.round(cr.top - NAV_ARROW_GAP - totalH);
      else {
        const nav = navArrowFrame(target);
        topPx = nav && typeof nav.getBoundingClientRect === 'function'
          ? Math.round(nav.getBoundingClientRect().bottom + NAV_ARROW_GAP) : 4;
      }
      // 是否属于并排镜像列 / dockkit pane。这类 root：①跳过右栏夹取，否则自己的箭头会被
      // 全局右栏（其实正是这个 pane，class 也含 rightbarCol）夹回 pane 左缘＝分叉线，叠到主会话
      // 箭头旁出现「多两个」；②要抬高 z-index，因为 pane 内容层(_tabCell)有 z≈10，会盖住挂在
      // body 上 z-index:9 的浮层，导致镜像列箭头位置对却看不见。
      const targetInMirror = !!(target && typeof target.closest === 'function'
        && target.closest('[data-dockkit-pane],[data-dsh-cockpit-mirror-tab],[data-sidebar-right-session]'));
      let isMirrorRoot = targetInMirror;
      if (typeof document !== 'undefined') {
        const rb = document.querySelector('[class*="rightbarCol"]');
        const rbHostsTarget = !!(rb && target && typeof rb.contains === 'function' && rb.contains(target));
        isMirrorRoot = isMirrorRoot || rbHostsTarget;
        // 只在真的会压到右栏时才往回收（右边缘不超过右栏左边缘），平时不改变原位置
        if (rb && !isMirrorRoot && typeof rb.getBoundingClientRect === 'function') {
          const rbRect = rb.getBoundingClientRect();
          if (rbRect && Number(rbRect.width) > 0) {
            leftPx = Math.min(leftPx, Math.round(rbRect.left) - NAV_ARROW_SIZE);
          }
        }
      }
      // 镜像列 root 抬到 pane 内容层(z≈10)之上、仍低于宿主菜单/弹层(z≈1000+)；主列维持 CSS 的 z-index:9
      const wantZ = isMirrorRoot ? '40' : '';
      if ((root.style.zIndex || '') !== wantZ) root.style.zIndex = wantZ;
      const vw = (typeof window !== 'undefined' && Number(window.innerWidth)) || 9999;
      leftPx = Math.max(4, Math.min(leftPx, vw - NAV_ARROW_SIZE - 4));
      topPx = Math.max(4, topPx);
      const left = `${leftPx}px`;
      const top = `${topPx}px`;
      if (root.style.left !== left) root.style.left = left;
      if (root.style.top !== top) root.style.top = top;
      if (root.dataset.on !== '1') root.dataset.on = '1';
      return true;
    }
    // 只在「开关开」时隐藏宿主 ∨；宿主类名带哈希，只认 _toBottom 后缀。
    // 作用域 [data-conversation-content][data-conversation-region="chat"] 把特异性提到 (0,3,1)，
    // 稳稳压过宿主 .EvIC1a_toBottom 的 (0,1,0)。并排镜像列里宿主的导航条可能被 @container
    // 直接藏掉（连原生 ∨ 一起），所以这里统一按「开关开」而非「导航条可见」判断。
    function navArrowsStyleText(active) {
      if (!active) return '';
      return `${CONTENT_ALIGN_SCOPE} button[class*="_toBottom"]{display:none;}`;
    }
    // ---------- 会话历史消息（按钮弹框 + 输入框 ↑/↓ 调历史） ----------
    // 数据源：直接读会话事件源里所有 user/message 事件（与 QueueVault.readTranscript 同链路），
    // 不受 DOM 虚拟化/分页影响，天然按发送顺序；文本用 qvContentText 把 content blocks 拼成字符串。

    /** 某元素所在会话的 sessionId：右侧宿主会话 / 本插件镜像列各读自己的属性，主区退回当前视图会话。 */
    function navSessionIdFor(el) {
      if (el && typeof el.closest === 'function') {
        const hostPane = el.closest('[data-sidebar-right-session]');
        if (hostPane) {
          const v = hostPane.getAttribute('data-sidebar-right-session');
          if (v) return v;
        }
        const mt = el.closest(`[data-${NS}-mirror-tab]`);
        if (mt) {
          const v = mt.getAttribute(`data-${NS}-mirror-session`);
          if (v) return v;
        }
      }
      const svc = readService(moduleCtx, 'sessions');
      let snap = null;
      try { snap = svc && svc.list && typeof svc.list.getSnapshot === 'function' ? svc.list.getSnapshot() : null; } catch (_) { snap = null; }
      return viewSessionStore.value || mainViewSessionId(snap) || null;
    }
    /** 读本会话「我发过的全部消息」文本，按发送顺序（旧→新）。 */
    function navReadUserMessages(sessionId) {
      const svc = readService(moduleCtx, 'sessions');
      if (!svc || typeof svc.binding !== 'function' || !sessionId) return [];
      let binding = null;
      try { binding = svc.binding(sessionId); } catch (_) { binding = null; }
      const es = binding && binding.eventSource;
      if (!es || typeof es.getSnapshot !== 'function') return [];
      let snap = null;
      try { snap = es.getSnapshot(); } catch (_) { return []; }
      const entries = snap && Array.isArray(snap.entries) ? snap.entries : [];
      const out = [];
      for (const e of entries) {
        if (!e || e.type !== 'event' || !e.event) continue;
        const ev = e.event;
        if (ev.type !== 'user/message' || !ev.data) continue;
        // 只保留用户真实输入：跳过记忆注入 / 系统提示 / 运行时上下文 / 技能目录 / 时间戳等合成消息。
        const src = ev.data.source;
        if (src && src.kind && src.kind !== 'user') continue;
        let text = qvContentText(ev.data.content);
        if (!text) {
          const blocks = Array.isArray(ev.data.content) ? ev.data.content : [];
          const hasImage = blocks.some((b) => b && (b.type === 'image' || b.type === 'image_ref' || b.type === 'attachment' || b.type === 'file'));
          if (hasImage) text = t('navHistory.image');
        }
        if (text) out.push(text);
      }
      return out;
    }
    /** 背景把更早历史页加载进事件窗口，保证「所有消息」完整；返回是否真的加载了新页。 */
    async function navLoadAllHistory(sessionId) {
      const svc = readService(moduleCtx, 'sessions');
      if (!svc || typeof svc.binding !== 'function' || !sessionId) return false;
      let binding = null;
      try { binding = svc.binding(sessionId); } catch (_) { binding = null; }
      const sess = binding && binding.session;
      const es = binding && binding.eventSource;
      if (!sess || typeof sess.loadOlder !== 'function' || !es || typeof es.getSnapshot !== 'function') return false;
      let guard = 0;
      let progressed = false;
      try {
        while (guard++ < 60) {
          const snap = es.getSnapshot();
          if (!snap || !snap.hasMore) break;
          await sess.loadOlder();
          progressed = true;
        }
      } catch (_) { /* 加载失败则退回当前已载入部分 */ }
      return progressed;
    }
    /** 归一化文本用于「用户是否改过」比较：去掉零宽字符与全部空白（输入框回填会丢换行/空格，只比可见字符）。 */
    function navNormText(s) {
      return String(s == null ? '' : s).replace(/\u200B/g, '').replace(/\s+/g, '');
    }
    function navComposerEditable(contentEl) {
      const scope = contentEl || activeChatContent() || (typeof document !== 'undefined' ? document : null);
      if (!scope || typeof scope.querySelector !== 'function') return null;
      let card = scope.querySelector(NAV_COMPOSER_SELECTOR);
      if (!card && !contentEl && typeof document !== 'undefined') card = document.querySelector(NAV_COMPOSER_SELECTOR);
      let ed = card ? card.querySelector('[contenteditable="true"]') : null;
      if (!ed && card && card.isContentEditable) ed = card;
      return ed || null;
    }
    /** 用一段文本「整段替换」输入框内容（保留 React 受控：走 execCommand 或回退 textContent+input 事件）。 */
    function navReplaceComposerText(editable, text, sessionId) {
      const value = text == null ? '' : String(text);
      // 优先用宿主官方 InputActions.setDraft：它直接改输入框「草稿模型」，受控编辑器会正确重渲染，
      // 比 execCommand / textContent 在「多行、替换已有内容」场景可靠得多（实测那两种会 no-op 或 append）。
      // 跨包显式钩子（方案 C）：inputActionsMap 归 search 包，nav 独立安装时从 window 读同一张表。
      const actionMap = (typeof window !== 'undefined' && window.__dshCockpitInputActions) || inputActionsMap;
      const actions = sessionId && actionMap ? actionMap.get(sessionId) : null;
      if (actions && typeof actions.setDraft === 'function') {
        try { actions.setDraft(value); } catch (_) { /* 忽略 */ }
        try { if (editable) editable.focus(); } catch (_) { /* 忽略 */ }
        return;
      }
      // 兜底：没有 InputActions 时（boot 直开、宿主 shell 未就绪）直接写 contenteditable。
      if (!editable) return;
      try { editable.focus(); } catch (_) { /* 忽略 */ }
      let done = false;
      try {
        const sel = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(editable);
        if (sel) { sel.removeAllRanges(); sel.addRange(range); }
        if (value) {
          try { done = document.execCommand('insertText', false, value); } catch (_) { done = false; }
        } else {
          try { document.execCommand('delete'); } catch (_) { /* 忽略 */ }
          done = true;
        }
      } catch (_) { done = false; }
      if (!done) {
        try {
          editable.textContent = value;
          editable.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }));
        } catch (_) { /* 忽略 */ }
      }
      try {
        const sel = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(editable);
        range.collapse(false);
        if (sel) { sel.removeAllRanges(); sel.addRange(range); }
      } catch (_) { /* 忽略 */ }
    }
    let navHistoryPop = null;
    let navHistoryRootEl = null;
    let navHistoryBtn = null;
    let navHistoryCloseTimer = null;
    let navHistoryPinned = false;
    function navEnsureHistoryPop() {
      if (navHistoryPop && navHistoryPop.isConnected) return navHistoryPop;
      const pop = document.createElement('div');
      pop.className = `${NS}-nav-history-pop`;
      pop.setAttribute('role', 'dialog');
      pop.dataset.on = '0';
      pop.addEventListener('mouseenter', () => {
        if (navHistoryCloseTimer) { clearTimeout(navHistoryCloseTimer); navHistoryCloseTimer = null; }
      });
      pop.addEventListener('mouseleave', () => scheduleNavHistoryClose());
      document.body.appendChild(pop);
      navHistoryPop = pop;
      return pop;
    }
    function navRenderHistoryPop(contentEl) {
      const pop = navEnsureHistoryPop();
      const sessionId = navSessionIdFor(contentEl);
      const messages = navReadUserMessages(sessionId);
      pop.textContent = '';
      const head = document.createElement('div');
      head.className = `${NS}-nav-history-head`;
      head.textContent = t('navHistory.title');
      pop.appendChild(head);
      let list = null;
      if (!messages.length) {
        const empty = document.createElement('div');
        empty.className = `${NS}-nav-history-empty`;
        empty.textContent = t('navHistory.empty');
        pop.appendChild(empty);
      } else {
        list = document.createElement('div');
        list.className = `${NS}-nav-history-list`;
        messages.forEach((text) => {
          const row = document.createElement('button');
          row.type = 'button';
          row.className = `${NS}-nav-history-item`;
          row.textContent = text;
          row.title = text;
          row.addEventListener('click', () => {
            navReplaceComposerText(navComposerEditable(contentEl), text, navSessionIdFor(contentEl));
            closeNavHistory(true);
          });
          list.appendChild(row);
        });
        pop.appendChild(list);
      }
      try { if (list) list.scrollTop = list.scrollHeight; } catch (_) { /* 忽略 */ }
      return pop;
    }
    function openNavHistory(contentEl, btn) {
      if (!readNavHistory()) return;
      const sessionId = navSessionIdFor(contentEl);
      const pop = navRenderHistoryPop(contentEl);
      navHistoryRootEl = contentEl;
      navHistoryBtn = btn;
      pop.dataset.on = '1';
      positionNavHistory(btn);
      // 若还有更早历史未载入，后台补齐后重建列表，保证「所有消息」完整。
      const svc = readService(moduleCtx, 'sessions');
      let es = null;
      try { const b = svc && typeof svc.binding === 'function' ? svc.binding(sessionId) : null; es = b && b.eventSource; } catch (_) { es = null; }
      let hasMore = false;
      try { const s = es && typeof es.getSnapshot === 'function' ? es.getSnapshot() : null; hasMore = !!(s && s.hasMore); } catch (_) { hasMore = false; }
      if (hasMore) {
        navLoadAllHistory(sessionId).then((changed) => {
          if (!changed) return;
          if (navHistoryPop !== pop || pop.dataset.on !== '1' || navHistoryRootEl !== contentEl) return;
          navRenderHistoryPop(contentEl);
          positionNavHistory(btn);
        });
      }
    }
    function positionNavHistory(btn) {
      const pop = navHistoryPop;
      if (!pop || !btn) return;
      const r = btn.getBoundingClientRect();
      const vw = (typeof window !== 'undefined' && Number(window.innerWidth)) || 1280;
      const vh = (typeof window !== 'undefined' && Number(window.innerHeight)) || 800;
      const maxH = Math.max(160, Math.min(420, Math.round(r.top) - 24));
      pop.style.maxHeight = `${maxH}px`;
      const pw = pop.offsetWidth || 320;
      const ph = pop.offsetHeight || Math.min(maxH, 240);
      let left = Math.round(r.right - pw);
      let top = Math.round(r.top - 8 - ph);
      if (top < 8) top = Math.round(r.bottom + 8);
      left = Math.max(8, Math.min(left, vw - pw - 8));
      top = Math.max(8, Math.min(top, vh - ph - 8));
      pop.style.left = `${left}px`;
      pop.style.top = `${top}px`;
      try { refreshNavHistoryContrast(pop); } catch (e) { /* ignore */ }
    }
    function scheduleNavHistoryClose() {
      if (navHistoryPinned) return;
      if (navHistoryCloseTimer) clearTimeout(navHistoryCloseTimer);
      navHistoryCloseTimer = setTimeout(() => { navHistoryCloseTimer = null; closeNavHistory(false); }, 220);
    }
    function closeNavHistory(force) {
      if (navHistoryCloseTimer) { clearTimeout(navHistoryCloseTimer); navHistoryCloseTimer = null; }
      if (navHistoryPinned && !force) return;
      navHistoryPinned = false;
      navHistoryRootEl = null;
      navHistoryBtn = null;
      if (navHistoryPop) navHistoryPop.dataset.on = '0';
    }
    function navHistoryOnOutside(ev) {
      if (!navHistoryPop || navHistoryPop.dataset.on !== '1') return;
      const tgt = ev.target;
      if (navHistoryPop.contains(tgt)) return;
      if (tgt && tgt.closest && tgt.closest(`.${NS}-nav-history-btn`)) return;
      closeNavHistory(true);
    }
    // 输入框 ↑/↓ 调历史：只在「输入框为空」或「正在浏览历史」时接管，平时不打断光标/多行编辑。
    // 用「距最新条数」pos 记录位置（pos=0 表示最新一条，越大越旧）：异步补齐更早历史时旧消息只往数组头部加，
    // pos 天然稳定，不会像绝对索引那样被前端插入的历史顶错位。
    let navKeyHist = null;
    function navKeyHistoryOnKeydown(ev) {
      if (!readNavKeyHistory()) return;
      if (ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown') return;
      if (ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
      // 归一化到输入框根 contenteditable（事件 target 可能是里面的 <p>/文本节点）
      let editable = ev.target;
      if (editable && typeof editable.closest === 'function') {
        const root = editable.closest('[contenteditable="true"]');
        if (root) editable = root;
      }
      if (!editable || !editable.isContentEditable) return;
      if (!editable.closest || !editable.closest('[data-composer-card]')) return;
      const contentEl = editable.closest('[data-conversation-content]') || editable;
      const trimmed = navNormText(editable.innerText || editable.textContent || '');
      // 用户中途改过字就退出历史态（当前指向的消息与输入框内容不一致）
      if (navKeyHist) {
        if (navKeyHist.contentEl !== contentEl) navKeyHist = null;
        else {
          const cur = navKeyHist.messages[navKeyHist.messages.length - 1 - navKeyHist.pos];
          if (cur != null && navNormText(cur) !== trimmed) navKeyHist = null;
        }
      }
      if (ev.key === 'ArrowUp') {
        if (!navKeyHist) {
          if (trimmed !== '') return; // 非空：让光标正常上移
          const sid = navSessionIdFor(contentEl);
          const messages = navReadUserMessages(sid);
          if (!messages.length) return;
          navKeyHist = { contentEl, messages, pos: 0, draft: '' };
          ev.preventDefault();
          ev.stopPropagation();
          // 首次 ↑ 显示最新一条
          navReplaceComposerText(editable, messages[messages.length - 1], sid);
          // 后台补齐更早历史：旧消息只往数组头部加，pos 不变；只更新数组并夹紧 pos。
          navLoadAllHistory(sid).then((changed) => {
            if (!changed || !navKeyHist || navKeyHist.contentEl !== contentEl) return;
            const filled = navReadUserMessages(sid);
            if (filled.length > navKeyHist.messages.length) {
              navKeyHist.messages = filled;
              if (navKeyHist.pos > filled.length - 1) navKeyHist.pos = filled.length - 1;
            }
          });
          return;
        }
        // 继续向更旧方向：pos+1，到最旧夹紧
        if (navKeyHist.pos >= navKeyHist.messages.length - 1) {
          ev.preventDefault();
          ev.stopPropagation();
          return;
        }
        navKeyHist.pos += 1;
        ev.preventDefault();
        ev.stopPropagation();
        navReplaceComposerText(editable, navKeyHist.messages[navKeyHist.messages.length - 1 - navKeyHist.pos], navSessionIdFor(contentEl));
        return;
      }
      // ArrowDown：不在历史态就让光标正常下移
      if (!navKeyHist) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (navKeyHist.pos <= 0) {
        // 已到最新，再往下就恢复原始草稿并退出历史态
        const draft = navKeyHist.draft || '';
        navKeyHist = null;
        navReplaceComposerText(editable, draft, navSessionIdFor(contentEl));
        return;
      }
      navKeyHist.pos -= 1;
      navReplaceComposerText(editable, navKeyHist.messages[navKeyHist.messages.length - 1 - navKeyHist.pos], navSessionIdFor(contentEl));
    }
    let navArrowsRO = null;
    let navArrowsCardRO = null;
    const navArrowsCardObserved = new Set();
    let navArrowsMO = null;
    let navArrowsTimer = null;
    let navArrowsOn = false;
    let navArrowsSig = '';
    let navArrowsOnResize = null;
    let navArrowsOnScroll = null;
    let navArrowsRetryTimer = null;
    let navArrowsRetryCount = 0;
    // 平滑滚动进行中的「去抖锁」：动画没结束时再点会按动画中的位置重新算锚点，
    // 结果一次跨两格（实机反馈「现在可能跳多格」）。锁住这一下，保证一次点击严格走一格。
    let navArrowsJumping = false;
    let navArrowsJumpTimer = null;
    // 空白态判定：容器里一条「我发的消息」都没有（新建会话 / 欢迎页）就没什么可跳转的，
    // 导航箭头不该出现。一旦发/收到内容、出现用户行，sig 里 m1 变化会把箭头唤回来。
    function navHasMessages(contentEl) {
      if (!contentEl || typeof contentEl.querySelector !== 'function') return false;
      return !!contentEl.querySelector(NAV_USER_ROW_SELECTOR);
    }
    function navArrowsSigText() {
      if (!readNavArrows() && !readNavHistory()) return 'off';
      // 每个可见会话容器都要探测：主会话 + 并排镜像列各有一套输入框/正文列，
      // 任一容器发生切会话、列宽变化、多行输入时都得重新贴。
      const parts = navContainers().map((el) => {
        const col = navColumnRect(el);
        const cr = navComposerRect(el);
        const k = col ? String(Math.round(col.right)) : 'nocol';
        const c = cr ? `${Math.round(cr.right)}|${Math.round(cr.top)}|${Math.round(cr.height)}` : 'nocard';
        // 把「是否有已发消息」也纳入签名：空白态→有消息时 rect 可能不变，靠 m 翻转触发重算
        const m = navHasMessages(el) ? 'm1' : 'm0';
        return `${k}|${c}|${m}`;
      });
      return parts.length ? `${parts.length}|${parts.join(';')}` : 'off';
    }
    function scheduleNavArrowsSync() {
      if (navArrowsTimer) clearTimeout(navArrowsTimer);
      navArrowsTimer = setTimeout(() => {
        navArrowsTimer = null;
        navArrowsSig = navArrowsSigText();
        syncNavArrows();
      }, CONTENT_ALIGN_DEBOUNCE_MS);
    }
    // 逐帧跟随：右侧栏拖拽会连续改输入框宽度，若只靠 180ms 去抖，箭头会明显滞后。
    // 直接盯住每个会话的输入框卡片，尺寸一帧一变就零延迟重贴（ResizeObserver 在绘制前回调）。
    function navArrowsObserveComposerCards() {
      if (!navArrowsCardRO) return;
      const next = new Set();
      for (const el of navContainers()) {
        const card = el && typeof el.querySelector === 'function' ? el.querySelector(NAV_COMPOSER_SELECTOR) : null;
        if (card) next.add(card);
      }
      for (const card of navArrowsCardObserved) {
        if (!next.has(card) || !card.isConnected) {
          try { navArrowsCardRO.unobserve(card); } catch (_) { /* 忽略 */ }
          navArrowsCardObserved.delete(card);
        }
      }
      for (const card of next) {
        if (navArrowsCardObserved.has(card)) continue;
        try {
          navArrowsCardRO.observe(card);
          navArrowsCardObserved.add(card);
        } catch (_) { /* 忽略 */ }
      }
    }
    function startNavArrowsWatch() {
      if (navArrowsOn || typeof document === 'undefined') return;
      navArrowsOn = true;
      navArrowsSig = navArrowsSigText();
      navArrowsOnResize = () => {
        navArrowsSig = navArrowsSigText();
        syncNavArrows();
        if (navHistoryPop && navHistoryPop.dataset.on === '1' && navHistoryBtn) positionNavHistory(navHistoryBtn);
      };
      navArrowsOnScroll = () => {
        // 滚动只影响纵向位置，逐个容器重贴；root 数量等于可见会话数，代价可忽略
        for (const [contentEl, root] of navArrowsRoots) {
          if (root && root.isConnected && root.dataset.on === '1') positionNavArrows(root, contentEl);
        }
        if (navHistoryPop && navHistoryPop.dataset.on === '1' && navHistoryBtn) positionNavHistory(navHistoryBtn);
      };
      if (typeof ResizeObserver !== 'undefined' && document.documentElement) {
        navArrowsRO = new ResizeObserver(navArrowsOnResize);
        try { navArrowsRO.observe(document.documentElement); } catch (_) { /* 忽略 */ }
        // 拖右侧栏边界时视口不变、窗口 resize 不触发，只有输入框卡片自己在变形；
        // 单独盯卡片并「零延迟」重贴，避免走上面的 180ms 去抖造成箭头滞后。
        navArrowsCardRO = new ResizeObserver(() => {
          for (const [contentEl, root] of navArrowsRoots) {
            if (root && root.isConnected) positionNavArrows(root, contentEl);
          }
          navArrowsSig = navArrowsSigText();
        });
      }
      if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('resize', navArrowsOnResize);
        // 捕获阶段：会话滚动发生在内层 [data-conversation-scroll]，冒泡不到 window
        window.addEventListener('scroll', navArrowsOnScroll, true);
      }
      if (typeof MutationObserver !== 'undefined' && document.body) {
        // 只在「导航条出现/消失/移动」时响应；自己增删 root / 写 left-top 不改变 sig，不会自激。
        // 连 style/class 属性一起看：宿主若用内联 display 切换导航条，childList 是抓不到的。
        navArrowsMO = new MutationObserver(() => {
          const sig = navArrowsSigText();
          if (sig === navArrowsSig) return;
          navArrowsSig = sig;
          scheduleNavArrowsSync();
        });
        navArrowsMO.observe(document.body, {
          childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'],
        });
      }
      // 输入框 ↑/↓ 调历史（捕获阶段，早于宿主/编辑器处理；仅空框或历史浏览态才 preventDefault）
      if (typeof document !== 'undefined' && document.addEventListener) {
        document.addEventListener('keydown', navKeyHistoryOnKeydown, true);
        document.addEventListener('mousedown', navHistoryOnOutside, true);
      }
      navArrowsObserveComposerCards();
    }
    function stopNavArrowsWatch() {
      if (!navArrowsOn) return;
      navArrowsOn = false;
      cancelNavArrowsPending(); // 关开关时不能留着「等加载更早」的挂起状态与计时器
      clearNavArrowsPins(); // 落点保卫钉也随开关一起停；降级态不清（见 syncNavArrows）
      if (navArrowsTimer) { clearTimeout(navArrowsTimer); navArrowsTimer = null; }
      if (navArrowsRetryTimer) { clearTimeout(navArrowsRetryTimer); navArrowsRetryTimer = null; }
      navArrowsRetryCount = 0;
      if (navArrowsRO) { navArrowsRO.disconnect(); navArrowsRO = null; }
      if (navArrowsCardRO) { navArrowsCardRO.disconnect(); navArrowsCardRO = null; }
      navArrowsCardObserved.clear();
      if (navArrowsMO) { navArrowsMO.disconnect(); navArrowsMO = null; }
      // 开关关掉时把每套箭头一起摘掉，宿主原生 ∨ 随样式清空自动恢复
      for (const root of navArrowsRoots.values()) {
        if (root && root.isConnected) root.remove();
      }
      navArrowsRoots.clear();
      if (typeof window !== 'undefined' && window.removeEventListener) {
        if (navArrowsOnResize) window.removeEventListener('resize', navArrowsOnResize);
        if (navArrowsOnScroll) window.removeEventListener('scroll', navArrowsOnScroll, true);
      }
      if (typeof document !== 'undefined' && document.removeEventListener) {
        document.removeEventListener('keydown', navKeyHistoryOnKeydown, true);
        document.removeEventListener('mousedown', navHistoryOnOutside, true);
      }
      navKeyHist = null;
      closeNavHistory(true);
      navArrowsOnResize = null;
      navArrowsOnScroll = null;
    }
    function syncNavArrows() {
      if (typeof document === 'undefined') return;
      const arrowsOn = readNavArrows();
      const historyOn = readNavHistory();
      const keyHistoryOn = readNavKeyHistory();
      // 三个能力任一开启都需要常驻观察器（键盘调历史也要挂 keydown；浮层按各自开关决定挂不挂）
      const enabled = arrowsOn || historyOn || keyHistoryOn;
      // 开关开着就常驻观察器：降级态（导航条被宿主 @container 藏了 / 轮次不足）也要盯着它
      // 什么时候回来，否则用户拉宽窗口后箭头永远不接管，宿主 ∨ 倒是一直在。
      // 只有开关真的关掉才整体停观察器，做到「关掉零注入零监听」。
      if (enabled) { startNavArrowsWatch(); navArrowsObserveComposerCards(); }
      else stopNavArrowsWatch();
      let styleEl = document.getElementById(NAV_ARROWS_STYLE_ID);
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = NAV_ARROWS_STYLE_ID;
        document.head.appendChild(styleEl);
      }
      // 只有箭头开关开时才隐藏宿主原生 ∨；历史按钮不需要接管宿主 ∨
      const css = navArrowsStyleText(arrowsOn);
      if (styleEl.textContent !== css) styleEl.textContent = css;
      if (!enabled) {
        // 降级态只摘按钮、不停观察器；先摘再更新 sig，避免自己的 DOM 变更触发无意义重算。
        // 不清挂起状态（cancelNavArrowsPending）：导航条会随「加载更早」重渲染而瞬时消失，
        // 这里的 cancel 会把落点保卫整条链路（MO + pins）误杀（实机 trace：位置停在
        // 纯宿主补偿位再不动）。挂起状态只随「开关关闭」（stopNavArrowsWatch）清理。
        for (const root of navArrowsRoots.values()) {
          if (root && root.isConnected) root.remove();
        }
        navArrowsRoots.clear();
      } else {
        // 只有箭头或历史按钮需要时才维护浮层 root；仅「键盘调历史」开启时不需要任何浮层。
        const needRoots = arrowsOn || historyOn;
        if (!needRoots) {
          for (const [contentEl, root] of navArrowsRoots) {
            if (root && root.isConnected) root.remove();
            navArrowsRoots.delete(contentEl);
          }
        } else {
        // 逐容器挂载：并排镜像列即使窄到触发宿主 @container 把导航条藏了，也要有自己的箭头，
        // 否则右侧会话永远没有 ↑↓（实机截图反馈的 bug）。
        const containers = navContainers();
        const alive = new Set(containers);
        for (const [contentEl, root] of navArrowsRoots) {
          if (alive.has(contentEl) && contentEl.isConnected) continue;
          if (root && root.isConnected) root.remove();
          navArrowsRoots.delete(contentEl);
        }
        let needRetry = false;
        for (const contentEl of containers) {
          // 没有输入框也没有正文列 = 还没挂载完，等下一轮 sig 变化再挂
          if (!navComposerRect(contentEl) && !navColumnRect(contentEl)) { needRetry = true; continue; }
          // 空白态（新建会话 / 一条消息都没发）不挂箭头：没有可跳转的目标，纯属多余。
          // 已存在的残留 root 一并摘掉，等出现用户行后由 sig 变化重新挂上。
          if (!navHasMessages(contentEl)) {
            const stale = navArrowsRoots.get(contentEl);
            if (stale && stale.isConnected) stale.remove();
            navArrowsRoots.delete(contentEl);
            continue;
          }
          const root = navArrowsRoot(contentEl);
          // 两个按钮各自独立开关：箭头按 arrowsOn、历史按钮按 historyOn，隐藏的按钮用 display:none，
          // 组高在 positionNavArrows 里按可见按钮数重算，保证纵向始终贴着输入框。
          for (const btn of Array.prototype.slice.call(root.children)) {
            if (!btn) continue;
            if (btn.dataset && btn.dataset.role === 'history') btn.style.display = historyOn ? '' : 'none';
            else btn.style.display = arrowsOn ? '' : 'none';
          }
          if (!positionNavArrows(root, contentEl, navArrowsRetryCount >= 8)) needRetry = true;
        }
        if (needRetry && !navArrowsRetryTimer && navArrowsRetryCount < 20) {
          // 切会话那一瞬容器可能还没量出坐标：50ms 后补一次定位，避免箭头永远藏着。
          navArrowsRetryTimer = setTimeout(() => {
            navArrowsRetryTimer = null;
            navArrowsRetryCount += 1;
            syncNavArrows();
          }, 50);
        } else if (!needRetry) {
          navArrowsRetryCount = 0;
        }
        }
      }
      if (navArrowsOn) navArrowsSig = navArrowsSigText();
      // 定位完成后立即按当前壁纸给三枚按钮上/更新图标墨色（首帧即正确，不等 800ms 轮询）。
      try { refreshNavArrowContrast(); } catch (e) { /* ignore */ }
    }
    subPref(syncNavArrows);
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
      // 跨包显式钩子（方案 C）：sidebarRightSvc 归 nav 包（feat/10 注册），本包独立安装时从 window 读。
      const sr = sidebarRightSvc || (typeof window !== 'undefined' ? window.__dshCockpitSidebarRight : null);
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
        // 跨包显式钩子（方案 C）：composer 包要在分叉后开右栏、search 包要在 openInPreview 里拿
        // sidebarRight，但它们各自 factory 里没有本包的这两个变量。统一从这个 window 钩子读，
        // 不再靠「碰巧同作用域」的隐式共享。元包（suite）同一 factory，本地变量照旧生效。
        try {
          window.__dshCockpitMirrorOpener = opener;
          window.__dshCockpitSidebarRight = sidebarRight;
        } catch (_) { /* 非浏览器环境 */ }
        return () => {
          if (mirrorOpener === opener) mirrorOpener = null;
          try {
            if (window.__dshCockpitMirrorOpener === opener) window.__dshCockpitMirrorOpener = null;
            if (window.__dshCockpitSidebarRight === sidebarRight) window.__dshCockpitSidebarRight = null;
          } catch (_) { /* ignore */ }
        };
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
    // 色板是 portal 到 body 的二级浮层：把它登记成「弹层内部」，否则 usePopover 的
    // document 捕获阶段 pointerdown 会把点色板判成外部点击，先把会话菜单关掉。
    const tintPanelNode = { current: null };
    const tintPickerStore = {
      value: null, // { sessionId, rect }
      listeners: new Set(),
      open(v) { this.value = v; for (const fn of this.listeners) fn(); },
      close() { if (!this.value) return; this.value = null; for (const fn of this.listeners) fn(); },
      subscribe(fn) { this.listeners.add(fn); fn(); return () => { this.listeners.delete(fn); }; },
    },
      // 跨包显式钩子（方案 C）：色板 store 与触发点（rail 悬浮水滴 / nav 右键菜单项 / 下拉菜单行内按钮）
      // 可能分属不同包。挂到 window 让任何包都能开/关同一块色板、判同一个浮层节点，
      // 不再各自持有一份互不相通的 tintHoverMode / tintPanelNode。
      // 函数声明会提升，这里引用后面才定义的 schedule*/cancel*/openTintPicker 是安全的（调用时才求值）。
      _tintPickerHookReady = (() => {
        try {
          window.__dshCockpitTintPicker = tintPickerStore;
          window.__dshCockpitTintPanel = tintPanelNode;
          // 组件本体也登记：色板可能由别的包「挂载」（WorkspaceMenu 只当容器），
          // 必须与 store 同源，否则触发点写 A 的 store、B 的组件在等 B 的 store。
          window.__dshCockpitTintPickerComp = TintPicker;
          window.__dshCockpitTintHover = {
            open: (sessionId, el) => scheduleTintHoverOpen(sessionId, el),
            close: () => scheduleTintHoverClose(),
            cancel: () => cancelTintHoverTimers(),
            openNow: (sessionId, el) => { cancelTintHoverTimers(); tintHoverMode = false; openTintPicker(sessionId, el); },
          };
        } catch (_) { /* 非浏览器环境 */ }
      })();
    function openTintPicker(sessionId, anchorEl) {
      let rect = null;
      try {
        if (anchorEl && typeof anchorEl.getBoundingClientRect === 'function') rect = anchorEl.getBoundingClientRect();
      } catch { /* jsdom / 卸载中的节点 */ }
      tintPickerStore.open({ sessionId, rect });
    }
    // 悬停自动出色板（m01213）：短延时防扫过误触；鼠标移入色板保持，移出图标/色板后延时关。
    // tintHoverMode 只标记「由悬停打开」的色板，点开的不自动关（沿用点外部 / Esc 关闭）。
    const TINT_ICON_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/></svg>';
    let tintHoverOpenTimer = 0;
    let tintHoverCloseTimer = 0;
    let tintHoverMode = false;
    function cancelTintHoverTimers() {
      if (tintHoverOpenTimer) { clearTimeout(tintHoverOpenTimer); tintHoverOpenTimer = 0; }
      if (tintHoverCloseTimer) { clearTimeout(tintHoverCloseTimer); tintHoverCloseTimer = 0; }
    }
    function tintHoverKeep() {
      if (tintHoverCloseTimer) { clearTimeout(tintHoverCloseTimer); tintHoverCloseTimer = 0; }
    }
    function scheduleTintHoverOpen(sessionId, anchorEl) {
      tintHoverKeep();
      if (tintPickerStore.value && tintPickerStore.value.sessionId === sessionId) return;
      if (tintHoverOpenTimer) clearTimeout(tintHoverOpenTimer);
      tintHoverOpenTimer = setTimeout(() => {
        tintHoverOpenTimer = 0;
        tintHoverMode = true;
        openTintPicker(sessionId, anchorEl);
      }, 120);
    }
    function scheduleTintHoverClose() {
      if (tintHoverOpenTimer) { clearTimeout(tintHoverOpenTimer); tintHoverOpenTimer = 0; }
      if (!tintHoverMode || !tintPickerStore.value) return;
      if (tintHoverCloseTimer) clearTimeout(tintHoverCloseTimer);
      tintHoverCloseTimer = setTimeout(() => {
        tintHoverCloseTimer = 0;
        tintHoverMode = false;
        tintPickerStore.close();
      }, 200);
    }
    function useTintPicker() {
      const [target, setTarget] = useState(tintPickerStore.value);
      useEffect(() => tintPickerStore.subscribe(() => setTarget(tintPickerStore.value)), []);
      return target;
    }
    function TintSwatch({ color, active, label, onPick, onRemove }) {
      const css = tintCss(color);
      if (!css) return null;
      return h('span', { className: `${NS}-tint-swatch-wrap` },
        h('button', {
          type: 'button', className: `${NS}-tint-swatch`,
          style: { background: css },
          'data-active': active ? '1' : '0',
          'aria-label': label, title: label,
          onClick: onPick,
        }),
        onRemove
          ? h('button', {
              type: 'button', className: `${NS}-tint-swatch-del`,
              'aria-label': t('tint.remove'), title: t('tint.remove'),
              onClick: onRemove,
            }, '×')
          : null,
      );
    }
    function TintPickerBody({ sessionId, onClose }) {
      const map = usePref(PREF_KEYS.tintMap, {});
      const swatches = usePref(PREF_KEYS.tintSwatches, []);
      const current = map && typeof map === 'object' ? map[sessionId] : null;
      const [draft, setDraft] = useState(() => tintHex(current) || '#60a5fa');
      const valid = normalizeHex(draft);
      const presetItems = TINT_PRESETS.map((p) =>
        h(TintSwatch, {
          key: `p-${p.id}`, color: p.id,
          active: current === p.id, label: t(p.labelKey),
          onPick: () => { setSessionTint(sessionId, p.id); onClose(); },
        }),
      );
      const customItems = (Array.isArray(swatches) ? swatches : []).map((hex) =>
        h(TintSwatch, {
          key: `c-${hex}`, color: hex,
          active: normalizeHex(current) === hex, label: hex,
          onPick: () => { setSessionTint(sessionId, hex); onClose(); },
          onRemove: () => removeTintSwatch(hex),
        }),
      );
      return h('div', null,
        h('div', { className: `${NS}-tint-panel-title` }, h(IconTint, { size: 14 }), h('span', null, t('tint.title'))),
        h('div', { className: `${NS}-tint-label` }, t('tint.presets')),
        h('div', { className: `${NS}-tint-grid` }, presetItems),
        customItems.length ? h('div', { className: `${NS}-tint-label` }, t('tint.common')) : null,
        customItems.length ? h('div', { className: `${NS}-tint-grid` }, customItems) : null,
        h('div', { className: `${NS}-tint-label` }, t('tint.custom')),
        h('div', { className: `${NS}-tint-custom-row` },
          h('input', {
            type: 'color', className: `${NS}-tint-color-input`,
            value: valid || '#60a5fa', 'aria-label': t('tint.custom'),
            onChange: (e) => setDraft(e.target.value),
          }),
          h('input', {
            type: 'text', className: `${NS}-tint-hex`, value: draft,
            'aria-label': t('tint.hex'), spellCheck: false,
            onChange: (e) => setDraft(e.target.value),
          }),
          h('span', {
            className: `${NS}-tint-preview`,
            style: valid ? { background: valid } : undefined,
            'aria-label': t('tint.preview'),
          }),
        ),
        h('div', { className: `${NS}-tint-actions` },
          h('button', {
            type: 'button', className: `${NS}-tint-btn`, disabled: !valid,
            onClick: () => { setSessionTint(sessionId, valid); onClose(); },
          }, t('tint.apply')),
          h('button', {
            type: 'button', className: `${NS}-tint-btn`, disabled: !valid,
            onClick: () => { addTintSwatch(valid); setSessionTint(sessionId, valid); onClose(); },
          }, t('tint.setDefault')),
          h('button', {
            type: 'button', className: `${NS}-tint-btn`,
            onClick: () => { setSessionTint(sessionId, null); onClose(); },
          }, t('tint.clear')),
        ),
      );
    }
    /** 全局唯一色板：常驻挂在 WorkspaceMenu（root scope），portal 到 body，自己处理外部点击/Esc。 */
    function TintPicker() {
      const target = useTintPicker();
      const panelRef = useRef(null);
      useEffect(() => {
        if (!target) { tintPanelNode.current = null; return undefined; }
        tintPanelNode.current = panelRef.current;
        const onDown = (e) => {
          if (panelRef.current && panelRef.current.contains(e.target)) return;
          tintPickerStore.close();
        };
        const onKey = (e) => { if (e.key === 'Escape') tintPickerStore.close(); };
        document.addEventListener('pointerdown', onDown, true);
        document.addEventListener('keydown', onKey);
        return () => {
          if (tintPanelNode.current === panelRef.current) tintPanelNode.current = null;
          document.removeEventListener('pointerdown', onDown, true);
          document.removeEventListener('keydown', onKey);
        };
      }, [target]);
      // 色板打开即算一次文案守卫（首帧 + 稍后重试，等壁纸画布就绪），避免首屏一瞬发灰再翻色。
      useEffect(() => {
        if (!target) return undefined;
        let raf = 0; let t1 = 0; let t2 = 0;
        const run = () => { try { refreshTintPanelContrast(panelRef.current); } catch (e) { /* ignore */ } };
        if (typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(run); else setTimeout(run, 16);
        t1 = setTimeout(run, 220);
        t2 = setTimeout(run, 700);
        return () => {
          if (raf && typeof cancelAnimationFrame === 'function') { try { cancelAnimationFrame(raf); } catch (e) { /* ignore */ } }
          clearTimeout(t1); clearTimeout(t2);
        };
      }, [target]);
      if (!target) return null;
      const rect = target.rect || { left: 240, right: 240, top: 120, bottom: 140 };
      const vw = document.documentElement.clientWidth || 1024;
      const vh = document.documentElement.clientHeight || 768;
      const W = 236;
      const H = 280;
      const gap = 10; // 与左侧弹框拉开一点间距（m01953「贴太近了，加一点点间距」）
      // 色板贴在设色入口右侧、与其顶部对齐：鼠标水平平移即可进板选色（m01876），
      // 不再挂在入口下方或翻到上方、逼鼠标纵向拐弯。右侧放不下时翻到入口左侧。
      let left = rect.right + gap;
      if (left + W > vw - 8) left = Math.max(8, rect.left - gap - W);
      let top = Math.max(8, Math.min(rect.top, vh - 8 - H));
      return portal(
        h('div', {
          ref: panelRef, className: `${NS}-tint-panel`,
          style: { left, top }, role: 'dialog', 'aria-label': t('tint.title'),
          onMouseEnter: tintHoverKeep,
          onMouseLeave: scheduleTintHoverClose,
        }, h(TintPickerBody, {
          key: target.sessionId,
          sessionId: target.sessionId,
          onClose: () => tintPickerStore.close(),
        })),
        typeof document !== 'undefined' ? document.body : null,
      );
    }
    /** 官方 list/inline slot（sidebar.session.row.trailing）：原先在时间右侧画一枚彩色水滴标记。
     *  2026-11-19 用户改回「整行铺色」：底色改由 syncSidebarTint 直接铺到宿主行（见 -tinted-row/-glass-row），
     *  静止水滴不再常显（悬停仍可点取色，由 SidebarTintHoverDroplet 负责），故此处返回 null。 */
    function SidebarTintMarker({ sessionId }) {
      usePref(PREF_KEYS.sessionTint, true);
      usePref(PREF_KEYS.tintMap, {});
      return null;
    }
    /** 徽标的可读文案。count 含主会话本身（= 1 + 被并排会话数）。 */

    /** 「双列 + 数量」徽标（React hyperscript 版）：左侧栏行尾、会话下拉行内共用同一枚。 */

    /** 同一枚徽标（原生 DOM 版）：收起态悬浮浮层（纯 DOM 拼）复用。 */

    /** 会话并排索引（按全部已保存布局，与左栏 computeMirroredSessionIds 同源）：
     *  hidden = 被并排出去的子会话 id（菜单/浮层里要藏掉这些行）；
     *  counts = 主会话 id → 其名下被并排的子会话集合（主会话行据此画「双列+数量」徽标）。
     *  数据源 sidebarRight.openTabs 是跨会话的 tab 元数据清单，含未挂载的已保存布局。 */

    /** 官方 list/inline slot（sidebar.session.row.trailing）：这行主会话还在并排展示时，
     *  画一枚「双列」小图标 + 数量。纯展示，不可点；数量 = 主会话自己 + 被并排会话数（按会话去重），
     *  即「当前一共并排展示着几个会话」。 */

    /** 官方 list/inline slot（sidebar.session.row.leading）：主会话行自身空闲、但它名下并排组里
     *  任一会话正在运行 → 行首画一枚转圈，与自身 running 时的宿主指示视觉一致。
     *  自身若已有状态（running / warning / done）则由宿主自己渲染，这里不重复叠加。 */

    /** 官方 list slot（sidebar.workspaces.session.row.action）：鼠标悬停整行时，行操作区
     *  （⋯ + 快捷操作）最右侧再显示同一枚彩色水滴。静止态的水滴在 rowResting 里、悬停时整块
     *  rowResting 会被 rowActions 替换隐藏，所以这里补一枚；点击直接开全局色板设色。 */
    function SidebarTintHoverDroplet({ sessionId }) {
      const enabled = usePref(PREF_KEYS.sessionTint, true);
      const tintMap = usePref(PREF_KEYS.tintMap, {});
      if (!enabled || !sessionId) return null;
      const css = tintCss(tintMap[sessionId]);
      return h('button', {
        type: 'button',
        className: `${NS}-row-tint-marker ${NS}-row-tint-marker-hover`,
        style: css ? { '--dsh-cockpit-tint': css } : undefined,
        title: t('tint.set'),
        'aria-label': t('tint.set'),
        onPointerDown: (e) => e.stopPropagation(),
        onMouseEnter: (e) => scheduleTintHoverOpen(sessionId, e.currentTarget),
        onMouseLeave: scheduleTintHoverClose,
        onClick: (e) => {
          e.stopPropagation();
          cancelTintHoverTimers();
          tintHoverMode = false;
          openTintPicker(sessionId, e.currentTarget);
        },
      }, h(IconTint, { size: 15 }));
    }
    /** 官方 list slot：宿主会话右键菜单里的「设置底色」，先关宿主菜单再开全局色板。 */
    function SidebarTintMenuItem({ sessionId, useMenuOpenState, menuOpenState }) {
      const enabled = usePref(PREF_KEYS.sessionTint, true);
      const tintMap = usePref(PREF_KEYS.tintMap, {});
      const hook = typeof useMenuOpenState === 'function' ? useMenuOpenState
        : typeof menuOpenState === 'function' ? menuOpenState
          : () => [false, () => {}];
      const [, setMenuOpen] = hook();
      if (!enabled || !sessionId) return null;
      const css = tintCss(tintMap[sessionId]);
      return h('button', {
        type: 'button', role: 'menuitem', className: `${NS}-tint-menu-item`,
        style: css ? { '--dsh-cockpit-tint': css } : undefined,
        onMouseEnter: (e) => scheduleTintHoverOpen(sessionId, e.currentTarget),
        onMouseLeave: scheduleTintHoverClose,
        onClick: (e) => {
          cancelTintHoverTimers();
          tintHoverMode = false;
          const rect = e.currentTarget && e.currentTarget.getBoundingClientRect
            ? e.currentTarget.getBoundingClientRect() : null;
          try { setMenuOpen(false); } catch { /* 宿主菜单已关 */ }
          tintPickerStore.open({ sessionId, rect });
        },
      }, h(IconTint, { size: 16 }), h('span', null, t('tint.set')));
    }
    // ---------- 1. 工作区切换（conversation.header.leading） ----------

    // 宿主 workspaceDisplayTitle：默认工作区在 UI 上显示本地化名，不显示 default-workspace
    function workspaceTitle(w) {
      const raw = (w.title && w.title.trim()) || basename(w.path) || '';
      return raw === 'default-workspace' ? t('workspace.default') : raw || t('workspace.default');
    }
    // 统一读取宿主会话状态 Map<id,{running,pendingInteraction,completionUnread}>。
    // 宿主经 slots.provideRoot 把 sessionStatus 暴露成 root hook，slot 组件 props 里就是 useSessionStatus。
    // 用 noop 兜底，保证 hook 调用次数在「拿不到/拿得到」两种情况下都稳定（不在测试环境崩）。
    const noopStatusReader = () => null;
    function useSessionStatusMap(readHook) {
      const read = readHook || noopStatusReader;
      return read((s) => s);
    }
    function WorkspaceMenu({ ctx, face, sources, sessionId, useSessionStatus }) {
      const navEnabled = usePref(PREF_KEYS.navEnabled, true);
      // 悬浮自动展开已随「标题栏导航」常开（独立开关已移除）
      // 订阅色号表/总开关：设色后即时重渲染，重跑 buildSessionRows 拿到新的行内色。
      usePref(PREF_KEYS.tintMap, {});
      usePref(PREF_KEYS.sessionTint, true);
      usePref(PREF_KEYS.navTint, true);
      const hoverOpen = navEnabled;
      const pop = usePopover('left', hoverOpen);
      // 空白态的会话名下拉（宿主不画标题时，标题栏里的会话名就是可操作区域）
      const sessPop = usePopover('left', hoverOpen);
      const data = useStoreData();
      const wsSnap = useSourceSnapshot(sources && sources.workspaces);
      const sessSnap = useSourceSnapshot(sources && sources.sessions);
      const statusMap = useSessionStatusMap(useSessionStatus);
      // 当前视图的会话 id（由会话作用域的 SessionMenu 发布）：leading 槽是 root scope，拿不到 sessionId，
      // 用全局 mainView 猜会和它右边那条宿主会话标题对不上。
      const [viewSessionId, setViewSessionId] = useState(viewSessionStore.value);
      useEffect(() => viewSessionStore.subscribe(() => setViewSessionId(viewSessionStore.value)), []);

      // 跨包（方案 C）：色板（rail 提供）与搜索浮层（search 提供）各自在自己的包里注册到 window，
      // 这里只当「挂载容器」——谁注册就渲染谁，都没注册就渲染 null（单独装本包也不崩）。
      // 用订阅 + 0ms 兜底，兼容「provider 在本包之后 apply」的加载顺序。
      const [provComp, setProvComp] = useState(() => ({
        tint: (typeof window !== 'undefined' && window.__dshCockpitTintPickerComp) || null,
        search: (typeof window !== 'undefined' && window.__dshCockpitSearchOverlayComp) || null,
      }));
      useEffect(() => {
        if (typeof window === 'undefined') return undefined;
        const sync = () => setProvComp({
          tint: window.__dshCockpitTintPickerComp || null,
          search: window.__dshCockpitSearchOverlayComp || null,
        });
        sync();
        const t0 = setTimeout(sync, 0);
        window.addEventListener('dsh-cockpit:providers', sync);
        return () => { clearTimeout(t0); window.removeEventListener('dsh-cockpit:providers', sync); };
      }, []);

      // 关掉标题栏导航也要保留全局色板（左侧栏菜单项仍会打开它）。
      // 搜索浮层不受 nav 开关管（独立开关），早退分支也得挂宿主。
      if (!navEnabled)
        return h('span', null, [
          provComp.tint ? h(provComp.tint, { key: 'tint' }) : null,
          provComp.search ? h(provComp.search, { key: 'search', ctx, face, wsSnap, sessSnap, data }) : null,
        ]);

      const official = wsSnap && wsSnap.phase === 'ready';
      const onToggle = () => {
        if (!official) store.load(face); // 官方 store 不可用才走 host 半
        pop.toggle(); // 悬浮自动展开/点击固定，读 ref 最新状态
      };
      const currentSessionId = viewSessionId ?? mainViewSessionId(sessSnap);
      // 空白态（宿主 headerBlank）不画会话标题，这里补一个会话名，让标题栏始终是「工作区 / 会话」。
      // 命名规则与「切换会话」菜单一致：空白会话=新会话，否则用标题（无标题=未命名）；
      // 完全没有会话（hero/待新建）时也显示「新会话」——与宿主侧栏的「新会话」入口一致。
      const sessionTitle = (() => {
        const row = currentSessionId && sessSnap && sessSnap.byId ? sessSnap.byId[currentSessionId] : null;
        if (!row) return t('session.new');
        if (row.blank) return t('session.new');
        const title = (row.displayTitle || row.title || '').trim();
        return title || t('session.untitled');
      })();
      const currentWsId = official
        ? owningWorkspaceId(wsSnap.items, currentSessionId) ??
          recentWorkspaceIdOf(wsSnap.items, sessSnap && sessSnap.byId)
        : findWorkspaceIdOfSession(data, currentSessionId ?? sessionId);
      // 空白态的会话下拉数据：与 ⌄ 的会话下拉同一套语义（buildSessionRows）
      const sessMenu = buildSessionRows({
        ctx,
        wsSnap,
        sessSnap,
        data,
        wsId: currentWsId,
        currentId: currentSessionId,
        official,
        statuses: statusMap,
      });

      let rows;
      let loading;
      if (official) {
        // 官方 workspaces.list：items 顺序 = 侧栏工作区顺序（用户要求②）；单行+官方文件夹图标对齐侧栏观感
        rows = (wsSnap.items ?? []).map((w) => ({
          key: w.workspaceId,
          icon: w.workspaceId === currentWsId ? IconFolderOpen : IconFolder,
          main: workspaceTitle(w),
          sub: '',
          current: w.workspaceId === currentWsId,
          onSelect: () => openWorkspace(ctx, w.workspaceId),
        }));
        loading = false;
      } else {
        rows = (data?.workspaces ?? []).map((w) => ({
          key: w.id,
          icon: w.id === currentWsId ? IconFolderOpen : IconFolder,
          main: w.title || basename(w.path) || w.id,
          sub: '',
          current: w.id === currentWsId,
          onSelect: () => openWorkspace(ctx, w.id),
        }));
        loading = !data && store.loading;
      }

      // 菜单底部操作项：「添加工作区」→ 原生目录选择器建新工作区并开新会话
      const actions = [
        { key: '__ws_add', icon: IconPlus, main: t('workspace.add'), sub: '', onSelect: () => void addWorkspace(ctx) },
      ];

      // 标题栏上显示的工作区名 = 菜单里当前项的文案（侧栏同一来源）
      const currentRow = rows.find((r) => r.current);
      const wsName = currentRow ? String(currentRow.main || '') : '';

      return h(
        'span',
        { className: `${NS}-titlebar ${NS}-titlebar-main${wsName ? '' : ` ${NS}-no-ws`}` },
        // 工作区：📁 图标 + 名称是一个整体、一个按钮（hover 变手型，弹层锚点就是它）
        wsName
          ? h(
              'button',
              {
                ref: pop.anchorRef,
                className: `${NS}-titlebar-ws`,
                'aria-label': `${wsName} · ${t('menu.workspace.title')}`,
                'aria-haspopup': 'menu',
                'aria-expanded': pop.open,
                onClick: onToggle,
              },
              h(IconFolderOpen, { className: `${NS}-titlebar-ws-icon` }),
              h('span', { className: `${NS}-titlebar-ws-text` }, wsName),
            )
          : h(
              'button',
              {
                ref: pop.anchorRef,
                className: `${NS}-titlebar-icon`,
                'aria-label': t('menu.workspace.title'),
                'aria-haspopup': 'menu',
                'aria-expanded': pop.open,
                onClick: onToggle,
              },
              h(IconFolder),
            ),
        // 宿主有会话标题时：只补一个分隔符（标题由宿主画）
        h('span', { className: `${NS}-titlebar-sep-host`, 'aria-hidden': 'true' }, '/'),
        // 空白态（宿主不画标题）：补「/ 会话名」，会话名可点 → 打开会话下拉
        h(
          'span',
          { className: `${NS}-titlebar-sess-wrap` },
          h('span', { className: `${NS}-titlebar-sep`, 'aria-hidden': 'true' }, '/'),
          h(
            'button',
            {
              ref: sessPop.anchorRef,
              className: `${NS}-titlebar-sess ${NS}-titlebar-sess-btn`,
              'aria-label': `${sessionTitle} · ${t('menu.session.title')}`,
              'aria-haspopup': 'menu',
              'aria-expanded': sessPop.open,
              onClick: () => {
                if (!official) store.load(face);
                sessPop.toggle();
              },
            },
            h('span', { className: `${NS}-titlebar-sess-text` }, sessionTitle),
            // 会话名右侧的下拉图标（与宿主会话标题旁的 ⌄ 同义）：菜单打开时旋转 180°
            h(IconChevronDown, { size: 14, className: `${NS}-titlebar-sess-caret` }),
          ),
        ),
        h(Menu, {
          pop: sessPop,
          title: t('menu.session.title'),
          rows: sessMenu.rows,
          actions: [
            {
              key: '__sess_new',
              icon: IconPlus,
              main: t('session.new'),
              sub: '',
              onSelect: () => void startSessionIn(ctx, null),
            },
          ],
          emptyText: t('menu.empty'),
          loading: sessMenu.loading,
          variant: 'session',
        }),
        h(Menu, {
          pop,
          title: t('menu.workspace.title'),
          rows,
          actions,
          emptyText: t('menu.empty'),
          loading: !data && store.loading,
        }),
        // 色板 / 工作区搜索浮层：由各自提供者包注册到 window，本包只挂载（方案 C）。
        provComp.tint ? h(provComp.tint) : null,
        provComp.search ? h(provComp.search, { ctx, face, wsSnap, sessSnap, data }) : null,
      );
    }
    // ---------- 2. 会话切换（conversation.session.header.actions） ----------
    function SessionMenu({ ctx, face, sessionId, sources, useSessionStatus, inputActions }) {
      const navEnabled = usePref(PREF_KEYS.navEnabled, true);
      // 悬浮自动展开已随「标题栏导航」常开（独立开关已移除）
      // 同 WorkspaceMenu：设色后即时重渲染本会话作用域的会话下拉。
      usePref(PREF_KEYS.tintMap, {});
      usePref(PREF_KEYS.sessionTint, true);
      usePref(PREF_KEYS.navTint, true);
      const hoverOpen = navEnabled;
      // 会话菜单：左缘对齐会话标题开头（标题不够长时自动退回右缘对齐 ⌄）
      const pop = usePopover('right', hoverOpen);
      const data = useStoreData();
      const wsSnap = useSourceSnapshot(sources && sources.workspaces);
      const sessSnap = useSourceSnapshot(sources && sources.sessions);
      const statusMap = useSessionStatusMap(useSessionStatus);
      const official = wsSnap && wsSnap.phase === 'ready';
      // effect 只跑一次，闭包里的值会过期 → 用 ref 读最新值
      const officialRef = useRef(official);
      officialRef.current = official;
      // 把当前视图的会话 id 发布给 root 作用域的 WorkspaceMenu（leading 槽拿不到 sessionId）。
      // 只发布主视图的会话：leading 槽全局只有一个，多视图并存时不能让别的视图覆盖它。
      const isMainView = ((sessSnap && sessSnap.byId && sessSnap.byId[sessionId]?.retainedBy?.mainView) ?? 0) > 0;
      useEffect(() => {
        if (!isMainView) return undefined;
        viewSessionStore.set(sessionId ?? null);
        return () => {
          if (viewSessionStore.value === sessionId) viewSessionStore.set(null);
        };
      }, [sessionId, isMainView]);

      // 右键引用/划选引用要往本会话输入框插内容：session-scope slot 的 props 里
      // 自动带 inputActions（SessionStandardProps），stash 进全局 map 备用。
      useEffect(() => stashInputActions(sessionId, inputActions), [sessionId, inputActions]);

      // 宿主画的会话标题（nav.crumbs 里的当前会话 crumb）是纯文本、不可点：
      // 给它挂标记类（hover 反馈与 ⌄ 一致）+ 补 button 语义与 tabindex（键盘可达），
      // 再用捕获阶段的事件委托把点击/回车转成同一个下拉。
      // 注意：本 effect 必须排在早退之前，否则 hooks 顺序会随开关变化。
      useEffect(() => {
        if (!navEnabled) return undefined;
        const CRUMB = '[class*="crumbCurrent"]';
        const tagged = new Set();
        const ownHeader = () => pop.anchorRef.current?.closest('header[data-window-drag]') || null;
        // 只给「本实例所在 header」里的当前会话 crumb 打标记（多个会话视图并存时互不串）
        const tag = () => {
          const header = ownHeader();
          if (!header) return null;
          for (const el of header.querySelectorAll(CRUMB)) {
            if (!el.classList.contains(`${NS}-crumb`)) el.classList.add(`${NS}-crumb`);
            if (!el.hasAttribute('role')) el.setAttribute('role', 'button');
            if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
            if (!el.hasAttribute('aria-haspopup')) el.setAttribute('aria-haspopup', 'menu');
            tagged.add(el);
          }
          return header;
        };
        const header = tag();
        // crumb 也要登记成弹层的额外锚点：否则 pointerdown 先判成外部点击（关），
        // 随后的 click 再打开 → 闪一下，而且永远关不掉。
        const syncExtra = () => {
          const h = ownHeader();
          pop.extraAnchors.current = h ? [...h.querySelectorAll(CRUMB)] : [];
        };
        syncExtra();
        // React 重渲染会覆盖 className，所以要盯着 class 变化补标记（顺带同步锚点）
        const mo = new MutationObserver(() => {
          tag();
          syncExtra();
        });
        if (header) mo.observe(header, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
        const handleCrumb = (e) => {
          const el = e.target;
          if (!el || typeof el.closest !== 'function') return;
          const crumb = el.closest(CRUMB);
          if (!crumb) return;
          const h = crumb.closest('header[data-window-drag]');
          const anchor = pop.anchorRef.current;
          // 只处理本实例所在 header 里的 crumb（多视图并存时不会弹出别个视图的菜单）
          if (!h || !anchor || !h.contains(anchor)) return;
          e.preventDefault();
          e.stopPropagation();
          if (!officialRef.current) store.load(face);
          pop.toggle(); // 读 ref 最新状态（pointerdown 可能刚把菜单关过）
        };
        const onCrumbClick = (e) => {
          if (e.type !== 'click') return;
          handleCrumb(e);
        };
        const onCrumbKey = (e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          handleCrumb(e);
        };
        document.addEventListener('click', onCrumbClick, true);
        document.addEventListener('keydown', onCrumbKey, true);
        return () => {
          mo.disconnect();
          document.removeEventListener('click', onCrumbClick, true);
          document.removeEventListener('keydown', onCrumbKey, true);
          pop.extraAnchors.current = [];
          // 只清理自己打过的标记，别把别的实例的样式也抹掉
          for (const el of tagged) {
            el.classList.remove(`${NS}-crumb`);
            el.removeAttribute('role');
            el.removeAttribute('tabindex');
            el.removeAttribute('aria-haspopup');
          }
          tagged.clear();
        };
      }, [navEnabled]);

      const onToggle = () => {
        if (!official) store.load(face); // 官方 store 不可用才走 host 半
        pop.toggle(); // 悬浮自动展开/点击固定，读 ref 最新状态
      };

      // 会话列表：与空白态标题栏共用 buildSessionRows（同一套侧栏语义）
      const { rows, loading, wsId: newWsId } = buildSessionRows({
        ctx,
        wsSnap,
        sessSnap,
        data,
        wsId: null,
        currentId: sessionId,
        official,
        statuses: statusMap,
      });

      // 菜单底部操作项：「新会话」在当前工作区新建会话（无工作区则退化为空操作，交官方 startSession 空 target 处理）
      const actions = [
        { key: '__sess_new', icon: IconPlus, main: t('session.new'), sub: '', onSelect: () => void startSessionIn(ctx, newWsId) },
      ];

      // 当前会话是否在运行：官方 store 优先（row.running），否则回落 host 半（row.live）。
      // 「运行中」用与下拉里「进行中」同一个 IconSpinner 动效，显示在会话标题右侧。
      const liveRow = sessionId && sessSnap && sessSnap.byId ? sessSnap.byId[sessionId] : null;
      const fallbackRow =
        !liveRow && sessionId && data && Array.isArray(data.sessions)
          ? data.sessions.find((s) => s && s.id === sessionId)
          : null;
      const running = liveRow ? liveRow.running === true : !!(fallbackRow && fallbackRow.live === true);

      // 关闭「标题栏导航」后仍保留运行中动效（它与导航开关无关）；两者都没有才整体不渲染。
      if (!navEnabled && !running) return null;

      return h(
        'span',
        { className: `${NS}-titlebar` },
        // 会话名右侧的展开图标 ⌄：恒在最左、紧贴宿主标题（继承原「进行中」位置的 -10px 贴紧间距）
        navEnabled
          ? h(
              'button',
              {
                ref: pop.anchorRef,
                className: `${NS}-iconbtn ${NS}-caret`,
                'aria-label': t('menu.session.title'),
                'aria-haspopup': 'menu',
                'aria-expanded': pop.open,
                onClick: onToggle,
              },
              h(IconChevronDown, { size: 16 }),
            )
          : null,
        // 运行中动效：与下拉里「进行中」同一动画。导航开启时排在 ⌄ 右侧、自然紧挨；
        // 导航关闭时无 ⌄ 可依靠，单独占原位置（贴标题，用 -solo 的 -10px 间距）。
        running
          ? h(
              'span',
              {
                className: `${NS}-titlebar-running${navEnabled ? '' : ` ${NS}-titlebar-running-solo`}`,
                role: 'img',
                'aria-label': t('state.live'),
              },
              h(IconSpinner, { size: 14, className: `${NS}-titlebar-spin` }),
            )
          : null,
        navEnabled
          ? h(Menu, {
              pop,
              title: t('menu.session.title'),
              rows,
              actions,
              emptyText: t('menu.empty'),
              loading: !data && store.loading,
              // 会话名可能很长：给一个最小宽度，窄屏也不至于把标题挤没
              variant: 'session',
            })
          : null,
      );
    }
    // ---------- 5. 标题栏次要项收起（智能体团队 / 标准模式） ----------

    // 标题行窄于这个宽度就算「空间不够」：宿主自己在 ≤540px / ≤480px 会用容器查询
    // 把两个标签的文字藏掉，我们在它之前就整个收进一个下拉按钮。
    const EXTRAS_NARROW_PX = 640;
    function HeaderExtras({ ctx }) {
      const alwaysCollapse = usePref(PREF_KEYS.extrasAlways, true);
      const autoCollapse = usePref(PREF_KEYS.extrasAuto, false);
      // 单行开关（原「压缩成一行」）：tabBar 开 + 本开关开 → 标题行与视图行压成一行，
      // ⚙ 条目全部展开平铺；空间不足时自动收进 ⚙ 菜单。
      const tabBarOn = usePref(PREF_KEYS.tabBar, false);
      // 单行展示与「标签页导航」绑定：打开标签页导航即固定单行，不再单独提供开关。
      const compactOn = tabBarOn;
      const [narrow, setNarrow] = useState(false);
      const [overflow, setOverflow] = useState(false);
      // override：null = 跟随开关；'expanded' / 'collapsed' = 用户手动改过一次
      const [override, setOverride] = useState(null);
      // 给几何判定读最新 override（effect 只依赖 compactOn，闭包会拿到旧值）
      const overrideRef = useRef(null);
      overrideRef.current = override;
      const pop = usePopover('left');

      // 「智能体团队」要转发真实点击才能打开宿主面板；宿主面板锚在按钮上，
      // 按钮一旦 display:none（收纳态）面板就会失位 —— 所以点开时先临时展开，
      // 等宿主面板关闭后再把收纳状态还回来（这才是「收纳效果不消失」）。
      const restoreTimer = useRef(null);
      const panelObserver = useRef(null);
      const clearTeamRestore = () => {
        if (restoreTimer.current) {
          clearTimeout(restoreTimer.current);
          restoreTimer.current = null;
        }
        if (panelObserver.current) {
          panelObserver.current.disconnect();
          panelObserver.current = null;
        }
      };
      useEffect(() => () => clearTeamRestore(), []);

      const featureOn = alwaysCollapse || autoCollapse || compactOn;
      const collapsed =
        override === 'expanded'
          ? false
          : override === 'collapsed'
            ? true
            : compactOn
              ? !!overflow
              : alwaysCollapse || (autoCollapse && narrow);

      const headerOf = () => pop.anchorRef.current?.closest('header[data-window-drag]') || null;

      // 空间判定：观察标题行宽度（第一行是 inline-size 容器，宽度即可用空间）
      useEffect(() => {
        if (!featureOn) return undefined;
        const el = headerOf();
        const row = el?.querySelector('div[class*="_titleRow"]') ?? el;
        if (!row || typeof ResizeObserver === 'undefined') return undefined;
        const measure = () => setNarrow(row.clientWidth <= EXTRAS_NARROW_PX);
        measure();
        const ro = new ResizeObserver(measure);
        ro.observe(row);
        return () => ro.disconnect();
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [featureOn]);

      // 单行压平：header 打 .NS-onerow（展开压平）/ .NS-onerow-collapsed（空间不足收回 ⚙ 菜单）。
      // 量「展开所需宽度」= 各段自然宽之和 + 间距 + 内距；可用宽 < 所需宽就收起。
      // 收起后不再重量所需宽（否则 _tabs 被隐藏 → 宽度变小 → 又展开，来回抖），
      // 用 needed 冻结值 + 8px 回滞判断何时恢复展开。
      useEffect(() => {
        if (!compactOn) {
          const el = document.querySelector('header[data-window-drag]');
          if (el) {
            el.classList.remove(`${NS}-onerow`, `${NS}-onerow-collapsed`);
            const t = el.querySelector('div[class*="_tabs"]');
            if (t && t.style.marginRight) t.style.marginRight = '';
            if (t && t.style.minWidth) t.style.minWidth = '';
          }
          setOverflow(false);
          return undefined;
        }
        const headerEl = () => document.querySelector('header[data-window-drag]');
        let el = headerEl();
        if (!el) return undefined;
        // 用真实几何判定：展开时最右侧项的右边缘相对 header 左边缘的偏移，就是「内容所需宽度」。
        // 展开态下若该偏移超过可用宽 → 溢出 → 收起；收起后冻结该值，可用宽恢复到它之上才展开。
        const needed = { v: 0 };
        // 视图标签行宽度自适应：0=待探测 / -1=探测中 / >0=按视图数算出的容量(px)
        let viewCap = 0;
        let viewProbeAt = 0;
        let raf = 0;
        const compute = () => {
          el = headerEl();
          if (!el) return;
          const surfaceOk = !!(
            document.querySelector('[data-conversation-content]')
            || document.querySelector('[data-slot="conversation.composer.bar"]')
          );
          if (!surfaceOk) {
            el.classList.remove(`${NS}-onerow`, `${NS}-onerow-collapsed`);
            setOverflow(false);
            return;
          }
          if (!el.classList.contains(`${NS}-onerow`)) el.classList.add(`${NS}-onerow`);
          const collapsedNow = el.classList.contains(`${NS}-onerow-collapsed`);
          const hr = el.getBoundingClientRect();
          const avail = el.clientWidth;
          if (!collapsedNow) {
            const sel = [
              'div[class*="_headerActions"]',
              'div[class*="_viewTabs"]',
              'span[class*="_viewsMoreAnchor"]',
              'div[class*="_headerUtilities"]',
              'div[class*="_headerCorner"]',
              'div[class*="capsule-box"]',
            ];
            let maxRight = 0;
            for (const s of sel) {
              const p = el.querySelector(s);
              if (!p) continue;
              const r = p.getBoundingClientRect();
              if (r.width > 0) maxRight = Math.max(maxRight, r.right);
            }
            if (maxRight > 0) needed.v = maxRight - hr.left;
          }
          const ov = overrideRef.current;
          const next =
            ov === 'expanded'
              ? false
              : ov === 'collapsed'
                ? true
                : collapsedNow
                  ? avail < needed.v + 4
                  : (needed.v > 0 ? needed.v > avail - 2 : false);
          if (next !== el.classList.contains(`${NS}-onerow-collapsed`)) {
            el.classList.toggle(`${NS}-onerow-collapsed`, next);
          }
          setOverflow(next);
          // 视图标签行宽度：宿主按 floor((标签行 clientWidth - 48) / 120) 决定显示几个视图标签，
          // 写死宽度会把多出来的视图顺位收进「⋯」（旧 CSS min-width:288 只够 2 个，第 3 个就没了）。
          // 改为按实际注册的视图数放开：容量 = 视图数 × 120 + 48；可用宽不够时钳到可用宽，
          // 由宿主自然把放不下的视图收进「⋯」。视图是运行时注册的，所以周期性复探一次。
          try {
            const tabs = el.querySelector('div[class*="_tabs"]');
            if (tabs) {
              if (el.classList.contains(`${NS}-onerow-collapsed`)) {
                if (tabs.style.marginRight) tabs.style.marginRight = '';
                if (tabs.style.minWidth) tabs.style.minWidth = '';
                viewCap = 0;
                viewProbeAt = 0;
              } else {
                // 可用宽 = header 内容宽 - 右侧各段实测宽 - 间距余量（不写死，避免顶出 header）
                let rightW = 0;
                for (const s of [
                  'div[class*="_headerActions"]',
                  'div[class*="_headerUtilities"]',
                  'div[class*="_headerCorner"]',
                  'div[class*="capsule-box"]',
                ]) {
                  const p = el.querySelector(s);
                  if (p) rightW += p.getBoundingClientRect().width;
                }
                const availTabs = Math.max(288, Math.floor(el.clientWidth - rightW - 28));
                const countViews = () => {
                  const box = tabs.querySelector('div[class*="_viewTabs"]') || tabs;
                  return [...box.querySelectorAll('[role="tab"]')]
                    .filter((b) => b.getBoundingClientRect().width > 0).length;
                };
                if (viewCap === 0) {
                  // 探测：先把标签行放到可用宽，让宿主把全部视图标签都渲染出来，下一帧再按真实视图数收窄
                  tabs.style.minWidth = `${availTabs}px`;
                  viewCap = -1;
                  setTimeout(schedule, 60);
                } else if (viewCap === -1) {
                  const n = Math.max(1, countViews());
                  viewCap = n * 120 + 48;
                  viewProbeAt = Date.now();
                  tabs.style.minWidth = `${Math.min(viewCap, availTabs)}px`;
                } else if (Date.now() - viewProbeAt >= 15000) {
                  // 运行中新注册的视图：每 15s 复探一次把容量补上（宽度探测阶段无视觉变化，
                  // 宿主 limit 变大但视图已全显示时不会多渲染任何标签）
                  viewProbeAt = Date.now();
                  viewCap = -1;
                  tabs.style.minWidth = `${availTabs}px`;
                  setTimeout(schedule, 60);
                } else {
                  const want = Math.min(viewCap, availTabs);
                  if (Math.abs((parseFloat(tabs.style.minWidth) || 0) - want) > 1) {
                    tabs.style.minWidth = `${want}px`;
                  }
                }
                // 收掉标签行预留的空白：把多余宽度用负 margin-right 抵掉，让后面的 headerActions
                // （创造模式+⚙+后台任务）紧贴「⋯」而不是被一大段空白顶到很右边。
                const tr = tabs.getBoundingClientRect();
                let contentEnd = 0;
                for (const k of tabs.children) {
                  if (getComputedStyle(k).display === 'none') continue;
                  const kr = k.getBoundingClientRect();
                  if (kr.width > 0) contentEnd = Math.max(contentEnd, kr.right - tr.left);
                }
                const slack = tabs.clientWidth - contentEnd;
                // 不要贴死：给「⋯」后面留出与「标签↔标签」一致的视觉间距（约 32px）。
                // 头部 column-gap 本身已有 8px，再额外补 GAP_AFTER 约 20px，视觉≈32px。
                const GAP_AFTER = 20;
                const pull = slack - GAP_AFTER;
                if (contentEnd > 0 && pull > 0.5) {
                  const v = (-pull) + 'px';
                  if (tabs.style.marginRight !== v) tabs.style.marginRight = v;
                } else if (tabs.style.marginRight) {
                  tabs.style.marginRight = '';
                }
              }
            }
          } catch (_) { /* ignore */ }
        };
        el.classList.add(`${NS}-onerow`);
        const schedule = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; compute(); try { scheduleTabbarColors(); } catch (e) { /* ignore */ } }); };
        schedule();
        const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
        if (ro) ro.observe(el);
        const mo = new MutationObserver(schedule);
        // 侧栏胶囊、预览 tab 等由别的插件异步挂进来，childList/subtree 变化也要重量
        mo.observe(el, { attributes: true, attributeFilter: ['class'], childList: true, subtree: true });
        // 宿主 header 本身宽度常不变（ResizeObserver 不触发），补：窗口 resize + 兜底轮询
        const onResize = () => schedule();
        window.addEventListener('resize', onResize);
        const iv = setInterval(schedule, 800);
        [120, 400, 900, 1600].forEach((t) => setTimeout(schedule, t));
        return () => {
          if (raf) cancelAnimationFrame(raf);
          if (ro) ro.disconnect();
          mo.disconnect();
          window.removeEventListener('resize', onResize);
          clearInterval(iv);
          const cur = headerEl();
          if (cur) {
            cur.classList.remove(`${NS}-onerow`, `${NS}-onerow-collapsed`);
            const t = cur.querySelector('div[class*="_tabs"]');
            if (t && t.style.marginRight) t.style.marginRight = '';
            if (t && t.style.minWidth) t.style.minWidth = '';
          }
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [compactOn, override]);

      // 收起态：给宿主 header 打标记类，由 CSS 隐藏「智能体团队」「标准模式」
      // （这两个控件归宿主 React 管，不能搬动，只能用 CSS 藏）。
      // 宿主重写 className（例如 blank 态切换）会把我们的标记类冲掉 → 盯着 class 变化补回去。
      useEffect(() => {
        const el = headerOf();
        if (!el) return undefined;
        const apply = () => {
          const want = collapsed && featureOn;
          if (el.classList.contains(`${NS}-extras-collapsed`) !== want) {
            el.classList.toggle(`${NS}-extras-collapsed`, want);
          }
          // 会话页 header 去掉底部分隔线：本 effect 本就在每次 header class 变化时跑，
          // 顺手幂等维护标记类即可，不新增 MutationObserver（多 observer 监听同一 header
          // 的 class 会互相触发、与其它 class observer 竞争成微任务死循环，切换导航时卡死浏览器）。
          // HeaderExtras 挂在会话级 slot，只在会话页 mount → 天然排除空白页/设置等全页路由。
          if (!el.classList.contains(`${NS}-hdr`)) el.classList.add(`${NS}-hdr`);
        };
        apply();
        const mo = new MutationObserver(apply);
        mo.observe(el, { attributes: true, attributeFilter: ['class'] });
        return () => {
          mo.disconnect();
          el.classList.remove(`${NS}-extras-collapsed`);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [collapsed, featureOn]);

      // 所有导航模式（标题栏/侧边栏/默认/标签页）的会话页 header 去掉底部分隔线。
      // HeaderExtras 挂在会话级 slot，只在会话页 mount → 天然排除空白页/设置等全页路由。
      // 宿主重写 className（blank 态切换等）会把标记类冲掉 → 盯着 class 变化补回去（同 extras-collapsed 套路）。
      // 不依赖 featureOn/collapsed，任何开关组合都生效；add 幂等不会触发 MutationObserver 死循环。

      if (!featureOn) return null;

      const teamRoot = () => headerOf()?.querySelector('[data-team-action]') || null;
      const teamButton = () => teamRoot()?.querySelector('button') || null;
      const presetLabel = () =>
        headerOf()?.querySelector('div[class*="_headerActions"] span[class*="_label"]') || null;
      const textOf = (el) => (el?.textContent || '').trim();

      // 通用收纳「第二行导航」：直接遍历第二行真实注入的导航节点（[role=tab] 与其中的
      // 按钮/链接），不针对任何具体插件，也不去读宿主私有槽——别的插件往第二行插的
      // 导航会自动出现在菜单里。只列「第二行真实显示的导航」：被宿主收进「⋯ 更多视图」
      // 的隐藏视图不算，避免平白多出未收起时看不到的条目。
      const secondRowViews = () => {
        const scope = headerOf()?.querySelector('div[class*="_tabs"]');
        if (!scope) return [];
        const out = [];
        const seen = new Set();
        for (const b of scope.querySelectorAll('[role="tab"], button, a')) {
          if (b.closest(`.${NS}-extras`)) continue;
          // 跳过宿主自己的「更多视图 ⋯」入口
          if (b.closest('[class*="_viewsMoreAnchor"]') || /_viewsMore/.test(b.className)) continue;
          const label = textOf(b) || b.getAttribute('aria-label') || '';
          if (!label || seen.has(label)) continue;
          seen.add(label);
          out.push({
            label,
            active:
              b.getAttribute('aria-selected') === 'true'
              || /tabActive/.test(b.className)
              || b.getAttribute('aria-current') === 'page',
            el: b,
          });
        }
        return out;
      };
      const activateSecondRowView = (v) => {
        const el = v && v.el;
        if (!el || !el.isConnected) return;
        // 收起态下第二行是 display:none，但 .click() 仍会触发宿主 React 的 onClick
        el.click();
      };

      // 后台任务胶囊是宿主 job-list 插件渲染的（同一个 header.actions 槽，无 data 属性可认，
      // 靠 trigger 类名定位）。收起态我们藏掉它、把入口并进本下拉：
      // 点这一项 → 临时展开（摘掉收纳标记）→ 点它自己的 trigger 打开宿主任务菜单 → 菜单关闭后还原收纳。
      // 不用 :has()（jsdom/旧引擎可能不支持），改为遍历槽内直接子 div、看它的首个子元素是不是 trigger 按钮。
      const jobsRoot = () => {
        const slot = headerOf()?.querySelector('[data-slot="conversation.session.header.actions"]');
        if (!slot) return null;
        for (const child of slot.children) {
          if (child.tagName !== 'DIV') continue;
          const btn = child.firstElementChild;
          // 只认真正的 jobs 胶囊：按钮里带宿主数量标签 [class*="_count"]。
          // 团队胶囊（[data-team-action]）也是 _trigger 按钮，但没有数量标签，借此排除误命中。
          if (
            btn &&
            btn.tagName === 'BUTTON' &&
            /_trigger/.test(btn.className) &&
            btn.querySelector('[class*="_count"]')
          ) return child;
        }
        return null;
      };
      const jobsButton = () => jobsRoot()?.querySelector('button') || null;
      const jobsCountLabel = () => textOf(jobsButton());
      // 宿主数量标签必带数字（"N 个后台任务运行中" / "N background jobs"），
      // 解析不到或 N=0 都当没任务：胶囊只在真有任务时才渲染，这里再兜一层。
      const jobsCount = () => {
        const m = jobsCountLabel().match(/\d+/);
        return m ? Number(m[0]) : 0;
      };
      // 下拉里只给「数量摘要」，不带宿主那句“N 个后台任务运行中”的长句
      const jobsSummary = () => {
        const n = jobsCount();
        if (n <= 0) return '';
        const trigger = jobsButton();
        const live = !!trigger?.querySelector('[class*="_triggerDot"]') || /运行中|running/i.test(jobsCountLabel());
        if (live) return t('extras.jobsLive').replace('{count}', String(n));
        return t('extras.jobsIdle').replace('{count}', String(n));
      };
      const openJobsPanel = () => {
        clearTeamRestore();
        setOverride('expanded');
        setTimeout(() => {
          const btn = jobsButton();
          if (!btn) {
            clearTeamRestore();
            setOverride(null);
            return;
          }
          clickWhenVisible(btn);
          let tries = 0;
          const waitPanel = () => {
            const panel = document.querySelector('[data-menu-material="translucent"]');
            if (panel) {
              const mo = new MutationObserver(() => {
                if (!panel.isConnected) {
                  clearTeamRestore();
                  setOverride(null); // 宿主任务菜单关掉 → 恢复到「收纳」
                }
              });
              mo.observe(document.body, { childList: true });
              panelObserver.current = mo;
              return;
            }
            if (tries++ > 40) {
              clearTeamRestore();
              setOverride(null);
              return;
            }
            restoreTimer.current = setTimeout(waitPanel, 50);
          };
          waitPanel();
        }, 0);
      };

      // 等宿主按钮重新可见（收起态是 display:none）再点：它的面板才会锚在正确位置
      const clickWhenVisible = (el, tries = 0) => {
        if (!el) return;
        if (el.offsetParent === null && tries < 20) {
          setTimeout(() => clickWhenVisible(el, tries + 1), 50);
          return;
        }
        el.click();
      };
      // 点「智能体团队」：临时展开 → 等宿主按钮可见 → 转发真实点击打开面板 →
      // 面板关闭（或始终没出现）后把「收纳」还回来，避免收纳效果永久消失。
      const openTeamPanel = () => {
        clearTeamRestore();
        setOverride('expanded');
        setTimeout(() => {
          const btn = teamButton();
          if (!btn) {
            clearTeamRestore();
            setOverride(null);
            return;
          }
          clickWhenVisible(btn);
          let tries = 0;
          const waitPanel = () => {
            const panel = document.querySelector('[data-team-panel]');
            if (panel) {
              const mo = new MutationObserver(() => {
                if (!panel.isConnected) {
                  clearTeamRestore();
                  setOverride(null); // 面板关掉 → 恢复到「收纳」
                }
              });
              mo.observe(document.body, { childList: true });
              panelObserver.current = mo;
              return;
            }
            // 面板没打开（宿主版本无面板等）：兜底 ~2s 后还回收纳
            if (tries++ > 40) {
              clearTeamRestore();
              setOverride(null);
              return;
            }
            restoreTimer.current = setTimeout(waitPanel, 50);
          };
          waitPanel();
        }, 0);
      };

      const rows = [];
      // 只在「该入口确实被收纳/藏在标题栏外」时才进下拉：
      // 用户 2026-11-19 反馈「创造模式、后台任务已经在左侧显示了，右侧标题栏选项下拉就不要显示了」——
      // 同一入口在标题行和下拉里各出现一次是重复。收纳态（extras-collapsed 把它们 display:none）
      // 时这些元素量不到尺寸，才会补进下拉，保证收起后仍能点开。
      const shownInHeader = (el) => {
        if (!el || !el.isConnected) return false;
        let r; try { r = el.getBoundingClientRect(); } catch (e) { return false; }
        if (r.width < 1 || r.height < 1) return false;
        const cs = getComputedStyle(el);
        return cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0';
      };
      if (teamRoot() && !shownInHeader(teamRoot())) {
        rows.push({
          key: 'team',
          icon: IconUsers,
          iconProps: { size: 16 },
          main: textOf(teamRoot().querySelector('span[class*="_triggerLabel"]')) || t('extras.team'),
          sub: '',
          onSelect: () => openTeamPanel(),
        });
      }
      if (presetLabel() && !shownInHeader(presetLabel())) {
        rows.push({
          key: 'preset',
          icon: IconLock,
          iconProps: { size: 16 },
          main: textOf(presetLabel()) || t('extras.preset'),
          sub: '',
          // 「标准模式」是只读文本，展开宿主控件没有任何作用 → 不再破坏收纳，点击仅关闭菜单
          onSelect: () => {},
        });
      }
      if (jobsRoot() && jobsCount() > 0 && !shownInHeader(jobsRoot())) {
        rows.push({
          key: 'jobs',
          icon: IconActivity,
          iconProps: { size: 16 },
          main: t('extras.jobs'),
          sub: jobsSummary(),
          onSelect: () => openJobsPanel(),
        });
      }

      // 压缩单行时：把第二行真实显示的导航项通用地补进菜单（不针对具体插件）
      if (compactOn && collapsed) {
        const views = secondRowViews();
        if (views.length) {
          rows.push({ key: 'view-sep', divider: true });
          views.forEach((v, i) => {
            rows.push({
              key: 'view-' + i,
              icon: IconListChecks,
              iconProps: { size: 16 },
              main: v.label,
              sub: '',
              current: v.active,
              onSelect: () => { activateSecondRowView(v); pop.setOpen(false); },
            });
          });
        }
      }

      // 摊开时给「收起」入口；手动收起后给「展开」入口，否则没法还原
      const actions = !collapsed
        ? [
            {
              key: 'collapse',
              icon: IconSliders,
              iconProps: { size: 16 },
              main: t('extras.collapse'),
              sub: '',
              onSelect: () => setOverride('collapsed'),
            },
          ]
        : override === 'collapsed'
          ? [
              {
                key: 'expand',
                icon: IconSliders,
                iconProps: { size: 16 },
                main: t('extras.expand'),
                sub: '',
                onSelect: () => setOverride('expanded'),
              },
            ]
          : [];

      return h(
        'span',
        { className: `${NS}-extras` },
        h(
          'button',
          {
            ref: pop.anchorRef,
            type: 'button',
            className: `${NS}-extras-btn`,
            'aria-label': t('extras.more'),
            'aria-haspopup': 'menu',
            'aria-expanded': pop.open,
            onClick: () => pop.setOpen((prev) => !prev),
          },
          h(IconSliders, { size: 16 }),
        ),
        h(Menu, {
          pop,
          title: t('extras.more'),
          rows,
          actions,
          emptyText: t('menu.empty'),
          loading: false,
          variant: 'extras',
        }),
      );
    }
    // ---------- 会话页签右键菜单：归档 / 删除(移入回收站) ----------
    function IconArchiveBox({ size = 16 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
        h('rect', { x: '2.2', y: '3', width: '11.6', height: '2.6', rx: '0.8', stroke: 'currentColor', 'stroke-width': '1.3' }),
        h('path', { d: 'M3.2 5.6h9.6v6.2c0 .8-.6 1.4-1.4 1.4H4.6c-.8 0-1.4-.6-1.4-1.4V5.6Z', stroke: 'currentColor', 'stroke-width': '1.3', 'stroke-linejoin': 'round' }),
        h('path', { d: 'M6.2 8.4h3.6', stroke: 'currentColor', 'stroke-width': '1.3', 'stroke-linecap': 'round' }));
    }
    function IconTrash({ size = 16 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
        h('path', { d: 'M2.6 4h10.8', stroke: 'currentColor', 'stroke-width': '1.3', 'stroke-linecap': 'round' }),
        h('path', { d: 'M6 4V2.9c0-.5.4-.9.9-.9h2.2c.5 0 .9.4.9.9V4', stroke: 'currentColor', 'stroke-width': '1.3', 'stroke-linecap': 'round' }),
        h('path', { d: 'M4.1 4l.55 8.2c.05.9.8 1.6 1.7 1.6h3.3c.9 0 1.65-.7 1.7-1.6L12 4', stroke: 'currentColor', 'stroke-width': '1.3', 'stroke-linejoin': 'round' }),
        h('path', { d: 'M6.6 7v4M9.4 7v4', stroke: 'currentColor', 'stroke-width': '1.3', 'stroke-linecap': 'round' }));
    }
    function showTabToast(message) {
      try {
        const el = document.createElement('div');
        el.className = `${NS}-tab-toast`;
        el.textContent = String(message || '');
        document.body.appendChild(el);
        setTimeout(() => { try { el.remove(); } catch (e) { /* ignore */ } }, 2400);
      } catch (e) { /* ignore */ }
    }
    function showTabConfirm(options) {
      const opts = options || {};
      const layer = document.createElement('div');
      layer.className = `${NS}-archive-layer`;
      const card = document.createElement('div');
      card.className = `${NS}-archive-card`;
      card.setAttribute('role', 'alertdialog');
      card.setAttribute('aria-modal', 'true');
      if (opts.title) card.setAttribute('aria-label', String(opts.title));
      const heading = document.createElement('div');
      heading.className = `${NS}-archive-title`;
      heading.textContent = String(opts.title || '');
      const desc = document.createElement('p');
      desc.className = `${NS}-archive-desc`;
      desc.textContent = String(opts.desc || '');
      const actions = document.createElement('div');
      actions.className = `${NS}-archive-actions`;
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = `${NS}-archive-btn`;
      cancel.textContent = t('tabMenu.cancel');
      const confirm = document.createElement('button');
      confirm.type = 'button';
      confirm.className = `${NS}-archive-btn ${NS}-archive-btn-primary`;
      if (opts.danger) confirm.style.background = 'var(--dsw-alias-state-danger-primary,#e5534b)';
      confirm.textContent = String(opts.confirmText || '');
      actions.appendChild(cancel);
      actions.appendChild(confirm);
      card.appendChild(heading);
      card.appendChild(desc);
      card.appendChild(actions);
      layer.appendChild(card);
      document.body.appendChild(layer);
      let cleanup = null;
      const close = () => { if (cleanup) { try { cleanup(); } catch (e) { /* ignore */ } cleanup = null; } if (layer.parentNode) layer.parentNode.removeChild(layer); };
      const onKey = (ev) => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(); } };
      cancel.addEventListener('click', close);
      confirm.addEventListener('click', () => { close(); try { opts.onConfirm && opts.onConfirm(); } catch (e) { /* ignore */ } });
      layer.addEventListener('click', (ev) => { if (ev.target === layer) close(); });
      document.addEventListener('keydown', onKey, true);
      cleanup = () => document.removeEventListener('keydown', onKey, true);
      try { confirm.focus(); } catch (e) { /* ignore */ }
    }
    // 未启用「移入回收站」时，点菜单项 → 打开设置页 Cockpit→会话 分区并高亮该开关。
    const settingsJumpStore = (() => {
      const subs = new Set();
      return {
        cur: null,
        subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
        emit() { for (const fn of Array.from(subs)) { try { fn(); } catch (e) { /* ignore */ } } },
        request(tab, row) { this.cur = { tab: tab, row: row, at: Date.now() }; this.emit(); },
      };
    })();
    function openCockpitSettingsTo(tab, row) {
      settingsJumpStore.request(tab, row);
      const q = (sel) => { try { return document.querySelector(sel); } catch (e) { return null; } };
      const clickEl = (el) => { try { el.click(); return true; } catch (e) { return false; } };
      const findBtn = (pred) => Array.from(document.querySelectorAll('button,[role="menuitem"],a')).find(pred);
      const gotoSection = () => {
        const navLabel = t('settings.nav');
        const nav = findBtn((e) => (e.textContent || '').trim() === navLabel);
        if (nav) clickEl(nav);
        settingsJumpStore.emit();
      };
      if (q(`[class*="${NS}-set"]`)) { gotoSection(); return; }
      const acct = q('button[aria-label="Account menu"]');
      if (acct) clickEl(acct);
      setTimeout(() => {
        const item = findBtn((e) => /^(Settings|设置|Preferences|首选项)$/.test((e.textContent || '').trim()));
        if (item) clickEl(item);
        setTimeout(gotoSection, 420);
      }, 260);
    }
    let __dskTabMenuCloseMirror = null;
    function trashTabSession(sessionId, title) {
      try {
        const body = JSON.stringify({ op: 'trash', sessionId: sessionId, title: title || '' });
        return fetch('/api/session-trash', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: body })
          .then((r) => r.json().catch(() => null))
          .then((res) => {
            const failed = !!(res && (res.ok === false || res.success === false || res.error));
            if (!failed) { try { if (__dskTabMenuCloseMirror) __dskTabMenuCloseMirror(sessionId); } catch (e) { /* ignore */ } }
            else showTabToast(t('tabMenu.failed'));
            return !failed;
          })
          .catch(() => { showTabToast(t('tabMenu.failed')); return false; });
      } catch (e) { showTabToast(t('tabMenu.failed')); return Promise.resolve(false); }
    }
    function registerTabMenuActions(ctx) {
      ctx.inject(['sidebarRight'], (scope) => {
        const sidebarRight = scope && scope.sidebarRight;
        const closeMirrorTabs = (sessionId) => {
          try {
            const list = sidebarRight && typeof sidebarRight.tabsIn === 'function' ? sidebarRight.tabsIn(sessionId) : [];
            for (const tab of (Array.isArray(list) ? list : [])) {
              if (!tab || tab.kind !== MIRROR_KIND) continue;
              try { sidebarRight.closeIn(sessionId, tab.id); } catch (e) { /* ignore */ }
            }
          } catch (e) { /* ignore */ }
        };
        try { __dskTabMenuCloseMirror = closeMirrorTabs; } catch (e) { /* ignore */ }
        const archiveSession = (sessionId) => {
          try {
            const workspaces = readService(ctx, 'workspaces');
            if (workspaces && typeof workspaces.archiveSession === 'function') {
              Promise.resolve(workspaces.archiveSession(sessionId, { stopActivity: true })).catch((e) => { console.warn(LOG, 'archive failed:', e && e.message ? e.message : e); });
            }
          } catch (e) { /* ignore */ }
          // 只归档「被点的那一个会话」：不再在这里批量关闭它的并排 mirror 页签。
          // 关闭动作交给 installMirrorArchive 的 workspaces.list 订阅——它按
          // tab.contentId 精确匹配被归档会话，只关该会话自己的那一列，不会把整组拆散。
        };
        const trashSession = (sessionId, title) => {
          try {
            const body = JSON.stringify({ op: 'trash', sessionId: sessionId, title: title || '' });
            return fetch('/api/session-trash', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: body })
              .then((r) => r.json().catch(() => null))
              .then((res) => {
                const failed = !!(res && (res.ok === false || res.success === false || res.error));
                if (!failed) closeMirrorTabs(sessionId);
                else showTabToast(t('tabMenu.failed'));
                return !failed;
              })
              .catch(() => { showTabToast(t('tabMenu.failed')); return false; });
          } catch (e) { showTabToast(t('tabMenu.failed')); return Promise.resolve(false); }
        };
        const makeItem = (kind) => (props) => {
          const archiveOn = usePref(PREF_KEYS.tabMenuArchive, true);
          const deleteOn = usePref(PREF_KEYS.tabMenuDelete, false);
          // 目标会话：默认是「本右栏所属会话 (owner)」。但如果右键的是「并列列页签」
          // (MIRROR_KIND)，真正要归档/删除的是「这一列里被并排显示的那个会话」，而不是
          // owner 会话——否则会出现「归档会话2的列，却把会话1(主人)归档了、两列一起消失」
          // 的错位（用户 2026-11-17 反馈）。真实会话 id 藏在 tab.contentId 里。
          let sessionId = props && props.sessionId;
          let mirrorSessionId = null;
          try {
            const tab = props && props.tab;
            if (tab && tab.kind === MIRROR_KIND) {
              const parsed = parseMirrorAddress(tab.contentId);
              if (parsed && parsed.sessionId) { mirrorSessionId = parsed.sessionId; sessionId = mirrorSessionId; }
            }
          } catch (e) { /* ignore */ }
          if (!sessionId) return null;
          if (kind === 'archive' && !archiveOn) return null;
          // 删除项始终显示：未启用时点击会跳转到设置页对应开关（见 onClick）。
          let title = '';
          if (mirrorSessionId) {
            try {
              const sess = readService(ctx, 'sessions');
              const list = sess && sess.list && typeof sess.list.getSnapshot === 'function' ? sess.list.getSnapshot() : null;
              const row = list && list.byId ? list.byId[mirrorSessionId] : null;
              if (row) title = String(row.displayTitle || row.title || '').trim();
            } catch (e) { /* ignore */ }
          }
          if (!title) {
            try {
              const snap = props && typeof props.useSession === 'function' ? props.useSession((st) => st) : null;
              if (snap) title = String(snap.displayTitle || snap.title || '').trim();
            } catch (e) { /* ignore */ }
          }
          const dismiss = () => { try { props && props.dismiss && props.dismiss(); } catch (e) { /* ignore */ } };
          if (kind === 'archive') {
            return h('button', {
              type: 'button', role: 'menuitem', className: `${NS}-tabmenu-item ${NS}-is-sep`,
              onClick: () => { dismiss(); showTabConfirm({ title: t('tabMenu.archiveTitle'), desc: t('tabMenu.archiveDesc'), confirmText: t('tabMenu.confirmArchive'), danger: false, onConfirm: () => archiveSession(sessionId) }); },
            }, h(IconArchiveBox, { size: 16 }), h('span', null, t('tabBar.archive')));
          }
          return h('button', {
            type: 'button', role: 'menuitem', className: `${NS}-tabmenu-item is-danger`,
            onClick: () => { dismiss(); if (!deleteOn) { openCockpitSettingsTo('plugins', 'tabMenuDelete'); showTabToast(t('tabMenu.deleteNeedEnable')); return; } showTabConfirm({ title: t('tabMenu.deleteTitle'), desc: t('tabMenu.deleteDesc'), confirmText: t('tabMenu.confirmDelete'), danger: true, onConfirm: () => { trashSession(sessionId, title); } }); },
          }, h(IconTrash, { size: 16 }), h('span', null, t('tabMenu.deleteSession')));
        };
        const disposeArchive = ctx.slots.inject('sidebar.right.tab.menu.item', () =>
          ctx.slots.register({ name: 'sidebar.right.tab.menu.item', id: `${NS}-tab-archive`, order: 600 }, makeItem('archive')));
        ctx.effect(() => disposeArchive, 'dsh-cockpit: tab archive menu item');
        const disposeDelete = ctx.slots.inject('sidebar.right.tab.menu.item', () =>
          ctx.slots.register({ name: 'sidebar.right.tab.menu.item', id: `${NS}-tab-delete`, order: 610 }, makeItem('delete')));
        ctx.effect(() => disposeDelete, 'dsh-cockpit: tab delete menu item');
      });
    }
// 本文件由 temp/gen-nav-40.mjs 从 suite/40.js stmt 3-24 物理复制生成。
// SessionTabBar（标签页分组）：新建/加入/重命名/配色/解散/关闭 + 镜像标签。
// 独立装 nav 时提供标签页分组功能；装 suite 时 suite/40.js 仍保留原实现，互不干扰。

    // ======================================================================
    // 会话标签页导航（浏览器式标签条 + Edge 式页签分组）
    // 挂载：纯 DOM 注入到会话列 root（wSkVaW_root）顶部、排在宿主 conversation.header 之前，
    //       不占 slot（与 installCollapsedRail 同构，disposer 交插件 fiber）。
    // 状态：PREF_KEYS.tabBarState（单键 JSON：{items:[tab|group...],activeId}）。
    // ======================================================================
    const TAB_GROUP_COLORS = ['#5b8def', '#e0725b', '#d9a441', '#4fae7a', '#9b6de0', '#d95b9b', '#7d8794'];
    function tabUid() {
      try {
        if (typeof crypto !== 'undefined' && crypto.randomUUID) return 'g' + crypto.randomUUID().slice(0, 8);
      } catch (e) { /* fall through */ }
      return 'g' + Math.random().toString(36).slice(2, 10);
    }
    function readTabState() {
      const raw = readPref(PREF_KEYS.tabBarState, null);
      if (!raw || typeof raw !== 'object' || !Array.isArray(raw.items)) return { items: [], activeId: null };
      const items = [];
      const seen = new Set();
      for (const it of raw.items) {
        if (!it || typeof it !== 'object') continue;
        if (it.type === 'tab') {
          const id = typeof it.id === 'string' ? it.id : '';
          if (!id || seen.has(id)) continue;
          seen.add(id);
          items.push({ type: 'tab', id });
        } else if (it.type === 'group') {
          const gid = typeof it.id === 'string' && it.id ? it.id : tabUid();
          const tabs = Array.isArray(it.tabs) ? it.tabs.filter((s) => typeof s === 'string' && s && !seen.has(s)) : [];
          tabs.forEach((s) => seen.add(s));
          items.push({
            type: 'group',
            id: gid,
            name: typeof it.name === 'string' ? it.name : '',
            color: TAB_GROUP_COLORS.includes(it.color) ? it.color : TAB_GROUP_COLORS[0],
            collapsed: !!it.collapsed,
            tabs,
          });
        }
      }
      const activeId = typeof raw.activeId === 'string' && seen.has(raw.activeId) ? raw.activeId : null;
      return { items, activeId };
    }
    function tabStateHas(state, sid) {
      if (!sid) return false;
      for (const it of state.items) {
        if (it.type === 'tab' && it.id === sid) return true;
        if (it.type === 'group' && it.tabs.includes(sid)) return true;
      }
      return false;
    }
    function tabStateLocate(state, sid) {
      for (let i = 0; i < state.items.length; i++) {
        const it = state.items[i];
        if (it.type === 'tab' && it.id === sid) return { topIndex: i, groupId: null, tabIndex: -1 };
        if (it.type === 'group') {
          const j = it.tabs.indexOf(sid);
          if (j >= 0) return { topIndex: i, groupId: it.id, tabIndex: j };
        }
      }
      return null;
    }
    function tabStateFlat(state) {
      const out = [];
      for (const it of state.items) {
        if (it.type === 'tab') out.push(it.id);
        else it.tabs.forEach((s) => out.push(s));
      }
      return out;
    }
    function tabStateAddSession(state, sid) {
      if (!sid) return state;
      if (tabStateHas(state, sid)) return state.activeId === sid ? state : { ...state, activeId: sid };
      return { items: state.items.concat([{ type: 'tab', id: sid }]), activeId: sid };
    }
    function tabStateRemoveSession(state, sid) {
      const flat = tabStateFlat(state);
      const pos = flat.indexOf(sid);
      const items = [];
      for (const it of state.items) {
        if (it.type === 'tab') {
          if (it.id !== sid) items.push(it);
        } else {
          const tabs = it.tabs.filter((s) => s !== sid);
          if (tabs.length) items.push({ ...it, tabs });
        }
      }
      let activeId = state.activeId;
      if (activeId === sid) {
        const rest = tabStateFlat({ items });
        activeId = rest.length ? rest[Math.min(pos, rest.length - 1)] : null;
      }
      return { items, activeId };
    }
    // 超限自动淘汰（严格守上限，当前激活标签永不关）。
    // 优先关（rank 小先关）：0 长久未使用（本次未点开过且非运行/非待处理）
    //   → 1 已完成/空闲（本次点开过但非运行）→ 2 运行中（ongoing）
    //   → 3 待处理（warning：审批/计划评审/待回答，最不该藏，最后才关）。
    // 同档按 touchedAt 升序（越久没碰越先关；未点开过的 touchedAt=0 最靠前）。
    function tabStateEnforceMax(state, max, statusOf, touched) {
      const flat = tabStateFlat(state);
      if (flat.length <= max) return state;
      const active = state.activeId;
      const cand = flat
        .filter((sid) => sid !== active)
        .map((sid) => {
          const st = statusOf ? statusOf(sid) : 'idle';
          const touchedAt = touched && touched.has(sid) ? touched.get(sid) : 0;
          const rank = st === 'warning' ? 3 : (st === 'ongoing' ? 2 : (touchedAt ? 1 : 0));
          return { sid, rank, touchedAt };
        });
      cand.sort((a, b) => (a.rank - b.rank) || (a.touchedAt - b.touchedAt));
      const need = flat.length - max;
      let next = state;
      for (let i = 0; i < cand.length && i < need; i++) {
        next = tabStateRemoveSession(next, cand[i].sid);
      }
      return next;
    }
    function tabStateMoveToNewGroup(state, sid) {
      const loc = tabStateLocate(state, sid);
      if (!loc) return state;
      const base = tabStateRemoveSession(state, sid);
      const groups = base.items.filter((it) => it.type === 'group');
      const group = {
        type: 'group',
        id: tabUid(),
        name: t('tabBar.groupDefault') + ' ' + (groups.length + 1),
        color: TAB_GROUP_COLORS[Math.floor(Math.random() * TAB_GROUP_COLORS.length)],
        collapsed: false,
        tabs: [sid],
      };
      const items = base.items.slice();
      items.splice(Math.min(loc.topIndex, items.length), 0, group);
      return { items, activeId: state.activeId };
    }
    function tabStateAddToGroup(state, sid, gid) {
      if (!tabStateLocate(state, sid)) return state;
      const base = tabStateRemoveSession(state, sid);
      const items = base.items.map((it) =>
        it.type === 'group' && it.id === gid && !it.tabs.includes(sid)
          ? { ...it, tabs: it.tabs.concat([sid]), collapsed: false }
          : it,
      );
      return { items, activeId: state.activeId };
    }
    function tabStateRemoveFromGroup(state, sid) {
      const loc = tabStateLocate(state, sid);
      if (!loc || !loc.groupId) return state;
      const base = tabStateRemoveSession(state, sid);
      const items = base.items.slice();
      items.splice(loc.topIndex + 1, 0, { type: 'tab', id: sid });
      return { items, activeId: state.activeId };
    }
    function tabStateUpdateGroup(state, gid, patch) {
      return {
        items: state.items.map((it) => (it.type === 'group' && it.id === gid ? { ...it, ...patch } : it)),
        activeId: state.activeId,
      };
    }
    function tabStateUngroup(state, gid) {
      const idx = state.items.findIndex((it) => it.type === 'group' && it.id === gid);
      if (idx < 0) return state;
      const g = state.items[idx];
      const items = state.items.slice();
      items.splice(idx, 1, ...g.tabs.map((s) => ({ type: 'tab', id: s })));
      return { items, activeId: state.activeId };
    }
    function tabStateCloseGroup(state, gid) {
      const g = state.items.find((it) => it.type === 'group' && it.id === gid);
      if (!g) return state;
      const kill = new Set(g.tabs);
      const items = [];
      for (const it of state.items) {
        if (it.type === 'group' && it.id === gid) continue;
        if (it.type === 'tab') {
          if (!kill.has(it.id)) items.push(it);
        } else {
          const tabs = it.tabs.filter((s) => !kill.has(s));
          if (tabs.length) items.push({ ...it, tabs });
        }
      }
      const remain = tabStateFlat({ items });
      let activeId = state.activeId;
      if (!activeId || kill.has(activeId) || !remain.includes(activeId)) activeId = remain[0] || null;
      return { items, activeId };
    }
    function tabStateKeepOnly(state, sid) {
      const loc = tabStateLocate(state, sid);
      if (!loc) return state;
      if (loc.groupId) {
        const items = state.items
          .filter((it) => it.type === 'group' && it.id === loc.groupId)
          .map((it) => ({ ...it, tabs: [sid] }));
        return { items, activeId: sid };
      }
      return { items: [{ type: 'tab', id: sid }], activeId: sid };
    }
    function tabStateCloseRight(state, sid) {
      const flat = tabStateFlat(state);
      const pos = flat.indexOf(sid);
      if (pos < 0) return state;
      const kill = new Set(flat.slice(pos + 1));
      const items = [];
      for (const it of state.items) {
        if (it.type === 'tab') {
          if (!kill.has(it.id)) items.push(it);
        } else {
          const tabs = it.tabs.filter((s) => !kill.has(s));
          if (tabs.length) items.push({ ...it, tabs });
        }
      }
      const remain = tabStateFlat({ items });
      let activeId = state.activeId;
      if (!activeId || kill.has(activeId) || !remain.includes(activeId)) activeId = sid;
      return { items, activeId };
    }
    // 拖拽落点：把 drag(来源) 投放到 drop(目标) 后的新 state。
    // drag: {kind:'tab', id, groupId} | {kind:'group', id}
    // drop: {kind:'tab'|'group', id, groupId, zone:'center'|'edge', edge:'before'|'after'}
    //  - zone==='center' 落在一个 tab 上：与它成组（目标在组内则加入该组；均在顶层则新建组）
    //  - zone==='edge'   落在一个 tab 边缘：插入排序（进目标的容器/分组）
    //  - 落在 group 上：把 tab 加入该组；若拖的是 group 则按顶层成员重排
    function tabStateDrop(state, drag, drop) {
      if (!drag || !drop) return state;
      const s = {
        items: state.items.map((it) => (it.type === 'group' ? { ...it, tabs: it.tabs.slice() } : { ...it })),
        activeId: state.activeId,
      };
      const removeTab = (sid) => {
        for (let i = 0; i < s.items.length; i++) {
          const it = s.items[i];
          if (it.type === 'tab' && it.id === sid) { s.items.splice(i, 1); return; }
          if (it.type === 'group') {
            const j = it.tabs.indexOf(sid);
            if (j >= 0) { it.tabs.splice(j, 1); if (!it.tabs.length) s.items.splice(i, 1); return; }
          }
        }
      };
      const locate = (sid) => tabStateLocate({ items: s.items, activeId: s.activeId }, sid);

      if (drag.kind === 'group') {
        const gi = s.items.findIndex((it) => it.type === 'group' && it.id === drag.id);
        if (gi < 0) return state;
        const g = s.items.splice(gi, 1)[0];
        let at = s.items.length;
        if (drop.kind === 'group') {
          const ti = s.items.findIndex((it) => it.type === 'group' && it.id === drop.id);
          if (ti >= 0) at = drop.edge === 'after' ? ti + 1 : ti;
        } else if (drop.kind === 'tab') {
          const loc = locate(drop.id);
          if (loc) at = drop.edge === 'after' ? loc.topIndex + 1 : loc.topIndex;
        }
        s.items.splice(at, 0, g);
        return s;
      }

      const sid = drag.id;
      if (drop.kind === 'group') {
        const g = s.items.find((it) => it.type === 'group' && it.id === drop.id);
        if (!g || drag.groupId === drop.id) return state;
        removeTab(sid);
        g.tabs.push(sid);
        g.collapsed = false;
        return s;
      }
      if (!drop.id || drop.id === sid) return state;

      if (drop.zone === 'center') {
        const loc = locate(drop.id);
        if (!loc) return state;
        if (loc.groupId) {
          if (drag.groupId === loc.groupId) return state;
          const g = s.items.find((it) => it.type === 'group' && it.id === loc.groupId);
          if (!g) return state;
          removeTab(sid);
          g.tabs.push(sid);
          g.collapsed = false;
          return s;
        }
        // 目标在顶层：两者合成新组
        removeTab(sid);
        const ti = s.items.findIndex((it) => it.type === 'tab' && it.id === drop.id);
        if (ti < 0) return s;
        const groups = s.items.filter((it) => it.type === 'group').length;
        const group = {
          type: 'group',
          id: tabUid(),
          name: t('tabBar.groupDefault') + ' ' + (groups + 1),
          color: TAB_GROUP_COLORS[Math.floor(Math.random() * TAB_GROUP_COLORS.length)],
          collapsed: false,
          tabs: [drop.id, sid],
        };
        s.items.splice(ti, 1, group);
        return s;
      }

      // 边缘：插入排序
      removeTab(sid);
      if (drop.groupId) {
        const g = s.items.find((it) => it.type === 'group' && it.id === drop.groupId);
        if (!g) { s.items.push({ type: 'tab', id: sid }); return s; }
        const j = g.tabs.indexOf(drop.id);
        const at = j < 0 ? g.tabs.length : (drop.edge === 'after' ? j + 1 : j);
        g.tabs.splice(at, 0, sid);
      } else {
        const ti = s.items.findIndex((it) => it.type === 'tab' && it.id === drop.id);
        const at = ti < 0 ? s.items.length : (drop.edge === 'after' ? ti + 1 : ti);
        s.items.splice(at, 0, { type: 'tab', id: sid });
      }
      return s;
    }
    // 标签右键菜单（portal 到 body，fixed 定位）
    function TabMenu({ menu, state, titleOf, onClose, api }) {
      const ref = useRef(null);
      useEffect(() => {
        const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
        const onKey = (e) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('mousedown', onDown, true);
        document.addEventListener('wheel', onClose, { passive: true });
        document.addEventListener('keydown', onKey, true);
        return () => {
          document.removeEventListener('mousedown', onDown, true);
          document.removeEventListener('wheel', onClose);
          document.removeEventListener('keydown', onKey, true);
        };
      }, [onClose]);

      const loc = menu.kind === 'tab' ? tabStateLocate(state, menu.tabId) : null;
      const group = menu.kind === 'group' ? state.items.find((it) => it.type === 'group' && it.id === menu.groupId) : null;
      const groups = state.items.filter((it) => it.type === 'group');
      const [gname, setGname] = useState(group ? group.name : '');
      const [tname, setTname] = useState(menu.kind === 'tab' ? titleOf(menu.tabId) : '');
      useEffect(() => {
        setGname(group ? group.name : '');
        setTname(menu.kind === 'tab' ? titleOf(menu.tabId) : '');
      }, [menu.kind, menu.tabId, menu.groupId]);

      const btn = (key, label, onClick, danger) =>
        h('button', {
          key,
          type: 'button',
          className: `${NS}-tabmenu-item${danger ? ' is-danger' : ''}`,
          onClick: () => { onClick(); onClose(); },
        }, label);

      let children = [];
      if (menu.kind === 'tab') {
        const sid = menu.tabId;
        const flatCount = tabStateFlat(state).length;
        const lastProtected = flatCount <= 1 && (sid === state.activeId || sid === viewSessionStore.value);
        children.push(h('div', { key: 'rename', className: `${NS}-tabmenu-field` },
          h('div', { className: `${NS}-tabmenu-label` }, t('tabBar.rename')),
          h('input', {
            className: `${NS}-tabmenu-input`,
            value: tname,
            autoFocus: true,
            onChange: (e) => setTname(e.target.value),
            onKeyDown: (e) => { if (e.key === 'Enter') { api.rename(sid, tname.trim()); onClose(); } },
          }),
        ));
        if (!lastProtected) children.push(btn('archive', t('tabBar.archive'), () => api.archive(sid)));
        children.push(h('button', {
          key: 'trash',
          type: 'button',
          className: `${NS}-tabmenu-item is-danger`,
          onClick: () => {
            const deleteOn = readBoolPref(PREF_KEYS.tabMenuDelete, false);
            onClose();
            if (!deleteOn) { openCockpitSettingsTo('plugins', 'tabMenuDelete'); showTabToast(t('tabMenu.deleteNeedEnable')); return; }
            showTabConfirm({ title: t('tabMenu.deleteTitle'), desc: t('tabMenu.deleteDesc'), confirmText: t('tabMenu.confirmDelete'), danger: true, onConfirm: () => { trashTabSession(sid, titleOf(sid)); } });
          },
        }, h(IconTrash, { size: 16 }), h('span', null, t('tabMenu.deleteSession'))));
        const closeActions = [];
        if (!lastProtected) closeActions.push(btn('close', t('tabBar.close'), () => api.closeTab(sid)));
        if (flatCount > 1) {
          closeActions.push(btn('others', t('tabBar.closeOthers'), () => api.closeOthers(sid)));
          closeActions.push(btn('right', t('tabBar.closeRight'), () => api.closeRight(sid)));
        }
        if (closeActions.length) {
          children.push(h('div', { key: 'sep0', className: `${NS}-tabmenu-sep` }));
          children.push(...closeActions);
        }
        children.push(h('div', { key: 'sep1', className: `${NS}-tabmenu-sep` }));
        if (!loc || !loc.groupId) {
          children.push(btn('newgroup', t('tabBar.newGroup'), () => api.moveToNewGroup(sid)));
          if (groups.length) {
            children.push(h('div', { key: 'addlabel', className: `${NS}-tabmenu-label` }, t('tabBar.addToGroup')));
            groups.forEach((g) =>
              h('button', {
                key: 'g-' + g.id,
                type: 'button',
                className: `${NS}-tabmenu-item ${NS}-tabmenu-sub`,
                onClick: () => { api.addToGroup(sid, g.id); onClose(); },
              },
                h('span', { className: `${NS}-tabmenu-dot`, style: { background: g.color } }),
                g.name || t('tabBar.groupDefault'),
              ),
            );
          }
        } else {
          children.push(btn('ungroup', t('tabBar.removeFromGroup'), () => api.removeFromGroup(sid)));
        }
      } else if (menu.kind === 'group' && group) {
        children.push(
          h('div', { key: 'rename', className: `${NS}-tabmenu-field` },
            h('div', { className: `${NS}-tabmenu-label` }, t('tabBar.renameGroup')),
            h('input', {
              className: `${NS}-tabmenu-input`,
              value: gname,
              autoFocus: true,
              onChange: (e) => { const v = e.target.value; setGname(v); api.updateGroup(group.id, { name: v }); },
              onKeyDown: (e) => { if (e.key === 'Enter') onClose(); },
            }),
          ),
        );
        children.push(h('div', { key: 'colorlabel', className: `${NS}-tabmenu-label` }, t('tabBar.groupColor')));
        children.push(h('div', { key: 'colors', className: `${NS}-tabmenu-colors` },
          TAB_GROUP_COLORS.map((c) =>
            h('button', {
              key: c,
              type: 'button',
              className: `${NS}-tabmenu-swatch${group.color === c ? ' is-on' : ''}`,
              style: { background: c },
              'aria-label': c,
              onClick: () => api.updateGroup(group.id, { color: c }),
            }),
          ),
        ));
        children.push(h('div', { key: 'sep1', className: `${NS}-tabmenu-sep` }));
        children.push(btn('toggle', group.collapsed ? t('tabBar.expand') : t('tabBar.collapse'), () => api.updateGroup(group.id, { collapsed: !group.collapsed })));
        children.push(btn('ungroup', t('tabBar.ungroup'), () => api.ungroup(group.id)));
        children.push(btn('closegroup', t('tabBar.closeGroup'), () => api.closeGroup(group.id), true));
      }

      return portal(
        h('div', {
          ref,
          className: `${NS}-tabmenu`,
          role: 'menu',
          style: { left: Math.max(4, menu.x) + 'px', top: Math.max(4, menu.y) + 'px' },
        }, children),
        document.body,
      );
    }
    // 并行会话：右栏 pane 里活动 mirror tab → 顶部合并页签的数据源（install 侧写入，组件订阅）
    function createMirrorBarStore() {
      let snap = [];
      const subs = new Set();
      return {
        getSnapshot: () => snap,
        subscribe(fn) { subs.add(fn); return () => { subs.delete(fn); }; },
        set(next) {
          if (JSON.stringify(snap) === JSON.stringify(next)) { snap = next; return; }
          snap = next;
          subs.forEach((fn) => { try { fn(); } catch (e) { /* ignore */ } });
        },
      };
    }
    function SessionTabBar({ ctx, sources, mirrorStore }) {
      const [state, setState] = useState(readTabState);
      const [menu, setMenu] = useState(null);
      const maxTabs = clampNum(usePref(PREF_KEYS.tabBarMax, 30), 1, 100, 30);
      const minTabW = clampNum(usePref(PREF_KEYS.tabBarMinW, 96), 48, 200, 96);
      // 会话底色（2026-11-19）：页签与下拉栏按会话底色铺色，跟随 navigation tints 开关。
      const tabTintMap = usePref(PREF_KEYS.tintMap, {});
      const tabTintOn = usePref(PREF_KEYS.sessionTint, true) && usePref(PREF_KEYS.navTint, true);
      const tabTintCss = (sid) => (tabTintOn ? tintCss(tabTintMap[sid]) : null);
      const [stripW, setStripW] = useState(0);
      const stripRef = useRef(null);
      const touchedRef = useRef(new Map());
      const sessSnap = useSourceSnapshot(sources && sources.sessions);
      const wsSnap = useSourceSnapshot(sources && sources.workspaces);
      const scrollMem = useRef({});
      const stateRef = useRef(state);
      stateRef.current = state;
      // 最后一个页签若正对应当前显示的会话，则不允许删除：避免整条标签条空掉 / 当前视图无页签可依。
      const isLastDisplayedTab = (st, sid) => tabStateFlat(st).length <= 1 && (sid === st.activeId || sid === viewSessionStore.value);
      const dragRef = useRef(null);
      const [dragOver, setDragOver] = useState(null);
      const [allMenu, setAllMenu] = useState(null);
      const allMenuCloseTimer = useRef(null);
      const [tip, setTip] = useState(null);
      const tipTimer = useRef(null);
      const [mirrorTabs, setMirrorTabs] = useState(() => (mirrorStore ? mirrorStore.getSnapshot() : []));
      useEffect(() => {
        if (!mirrorStore) return undefined;
        const sync = () => setMirrorTabs(mirrorStore.getSnapshot());
        sync();
        return mirrorStore.subscribe(sync);
      }, [mirrorStore]);
      // 「全部标签页」下拉：右缘离视口留 GAP，避免贴边、并保证四角圆角完整显示
      useEffect(() => {
        if (!allMenu) return;
        const el = document.querySelector(`.${NS}-tabmenu`);
        if (!el) return;
        const GAP = 8;
        const w = el.getBoundingClientRect().width;
        const anchor = (allMenu.anchorRight != null) ? allMenu.anchorRight : (allMenu.x + 220);
        const nx = Math.max(GAP, Math.round(Math.min(anchor, window.innerWidth - GAP) - w));
        if (Math.abs(nx - allMenu.x) > 0.5) setAllMenu({ ...allMenu, x: nx });
      }, [allMenu]);
      // 「全部标签页」支持悬浮展开：移入展开、移出延时收起；点击=钉住/关闭
      const cancelAllMenuClose = () => {
        if (allMenuCloseTimer.current) { clearTimeout(allMenuCloseTimer.current); allMenuCloseTimer.current = null; }
      };
      const scheduleAllMenuClose = () => {
        cancelAllMenuClose();
        allMenuCloseTimer.current = setTimeout(() => {
          setAllMenu((m) => ((m && m.byHover) ? null : m));
        }, 220);
      };
      const openAllMenuFrom = (el, byHover) => {
        try {
          const r = el.getBoundingClientRect();
          setAllMenu((m) => (m ? m : { x: Math.round(r.right - 220), anchorRight: Math.round(r.right), y: Math.round(r.bottom + 4), byHover: !!byHover }));
        } catch (e) { /* 忽略 */ }
      };
      // 量取标签条可用宽度：窗口/侧栏/并排列变化时重算可容纳的标签数（决定哪些收进下拉）
      useEffect(() => {
        const el = stripRef.current;
        if (!el || typeof ResizeObserver === 'undefined') return undefined;
        const measure = () => { try { setStripW(el.clientWidth || 0); } catch (e) { /* 忽略 */ } };
        measure();
        let ro = null;
        try { ro = new ResizeObserver(measure); ro.observe(el); } catch (e) { ro = null; }
        return () => { try { if (ro) ro.disconnect(); } catch (e) { /* 忽略 */ } };
      }, []);
      const uiSessionSvc = readService(ctx, 'uiSession');
      const statusMap = useSourceSnapshot((() => { try { return uiSessionSvc && uiSessionSvc.sessionStatus; } catch (_) { return undefined; } })());
      const statusOf = (sid) => {
        const st = statusMap && typeof statusMap.get === 'function' ? statusMap.get(sid) : null;
        if (st) {
          const pk = st.pendingInteraction && st.pendingInteraction.kind;
          if (pk === 'approval' || pk === 'plan-review' || pk === 'question') return 'warning';
          if (st.running) return 'ongoing';
          if (st.completionUnread) return 'done';
          return 'idle';
        }
        const row = sessSnap && sessSnap.byId ? sessSnap.byId[sid] : null;
        return row && row.running ? 'ongoing' : 'idle';
      };
      const statusOfRef = useRef(statusOf);
      statusOfRef.current = statusOf;

      const commit = useCallback((updater) => {
        setState((prev) => {
          const next = typeof updater === 'function' ? updater(prev) : updater;
          writePref(PREF_KEYS.tabBarState, next);
          return next;
        });
      }, []);

      // 视图会话变化（含左侧栏点开会话）→ 自动补标签并激活。
      // 独立装兜底：viewSessionStore 只在会话菜单 slot 挂载时写入；若该 slot 未渲染
      // （首次安装 / 空白 hero 态），值会一直是 null → 零页签 → 整条标签栏隐藏 → 一片空白。
      // 这里在官方 store 就绪后用 mainViewSessionId(sessSnap) 兜底写首个页签，保证
      // 「点开标签导航就有当前会话标签」。next!==prev 防重复写循环。
      useEffect(() => {
        const mark = (sid) => { if (sid) touchedRef.current.set(sid, Date.now()); };
        const currentSid = () => {
          if (viewSessionStore.value) return viewSessionStore.value;
          try { return mainViewSessionId(sessSnap); } catch (_) { return null; }
        };
        const addSid = (sid) => {
          if (!sid) return;
          mark(sid);
          setState((prev) => {
            const next = tabStateAddSession(prev, sid);
            if (next !== prev) writePref(PREF_KEYS.tabBarState, next);
            return next;
          });
        };
        // 挂载即补（subscribe 首次回放即调；这里显式再调一次防「发布早于订阅」丢失）
        addSid(currentSid());
        return viewSessionStore.subscribe(() => addSid(currentSid()));
      }, [sessSnap]);

      // 超限自动淘汰：严格守上限（当前激活标签永不关）。
      // 三级优先：长久未使用（本次未点开过且非运行）→ 已完成/空闲（已点开且非运行）→ 运行/待处理（LRU）。
      useEffect(() => {
        setState((prev) => {
          if (tabStateFlat(prev).length <= maxTabs) return prev;
          const next = tabStateEnforceMax(prev, maxTabs, statusOfRef.current, touchedRef.current);
          if (next !== prev) writePref(PREF_KEYS.tabBarState, next);
          return next;
        });
      }, [state, maxTabs]);

      // 与左侧栏同步：左侧栏里被删除 / 归档的会话，不该继续占着页签，
      // 否则「全部标签页」收纳里会残留已经不在左栏的会话（数量对不上）。
      const sawSessionsRef = useRef(false);
      useEffect(() => {
        const byId = sessSnap && sessSnap.byId;
        if (!byId) return;
        const ids = (sessSnap && sessSnap.ids) || [];
        // 会话快照首帧可能还是空的：先等到真的读到会话，之后才允许清理，
        // 以免启动瞬间把用户持久化的页签全部误删。
        if (ids.length) sawSessionsRef.current = true;
        if (!sawSessionsRef.current) return;
        const archived = new Set((wsSnap && wsSnap.archivedSessionIds) || []);
        setState((prev) => {
          const dead = [];
          for (const sid of tabStateFlat(prev)) {
            if (archived.has(sid)) { dead.push(sid); continue; } // 已归档：直接移出页签
            const row = byId[sid];
            if (row && row.origin !== 'subagent') continue; // 正常存在的会话
            // 快照里还没出现、但正是当前激活/查看的会话：可能是刚新建、宿主尚未回填，先别删
            if (!row && (sid === prev.activeId || sid === viewSessionStore.value)) continue;
            dead.push(sid);
          }
          if (!dead.length) return prev;
          let next = prev;
          for (const sid of dead) next = tabStateRemoveSession(next, sid);
          writePref(PREF_KEYS.tabBarState, next);
          return next;
        });
      }, [sessSnap, wsSnap]);

      const titleOf = (sid) => {
        const row = sessSnap && sessSnap.byId ? sessSnap.byId[sid] : null;
        if (!row || row.blank) return t('tabBar.newSession');
        const title = String(row.displayTitle || row.title || '').trim();
        return title || t('tabBar.untitled');
      };

      const currentWsId = () => {
        if (!wsSnap || !wsSnap.items) return null;
        return owningWorkspaceId(wsSnap.items, viewSessionStore.value) ?? recentWorkspaceIdOf(wsSnap.items, sessSnap && sessSnap.byId);
      };

      const scrollEl = () => document.querySelector('[data-conversation-scroll]');
      const rememberScroll = () => {
        const sid = viewSessionStore.value;
        const el = scrollEl();
        if (sid && el) scrollMem.current[sid] = el.scrollTop;
      };
      const restoreScroll = (sid) => {
        const val = scrollMem.current[sid];
        if (typeof val !== 'number') return;
        const tryRestore = (left) => {
          const el = scrollEl();
          if (el) el.scrollTop = val;
          if (left > 0) setTimeout(() => tryRestore(left - 1), 130);
        };
        requestAnimationFrame(() => tryRestore(2));
      };

      const activate = (sid) => {
        if (!sid) return;
        touchedRef.current.set(sid, Date.now());
        rememberScroll();
        commit((prev) => (prev.activeId === sid ? prev : { ...prev, activeId: sid }));
        openSession(ctx, sid);
        restoreScroll(sid);
      };
      const newTab = () => startSessionIn(ctx, currentWsId() || undefined);
      const closeTab = (sid) => {
        const prev = stateRef.current;
        if (isLastDisplayedTab(prev, sid)) return; // 唯一页签且是当前显示会话：不删
        const next = tabStateRemoveSession(prev, sid);
        writePref(PREF_KEYS.tabBarState, next);
        setState(next);
        if (prev.activeId === sid && next.activeId) openSession(ctx, next.activeId);
      };
      const closeOthers = (sid) => {
        const next = tabStateKeepOnly(stateRef.current, sid);
        writePref(PREF_KEYS.tabBarState, next);
        setState(next);
        openSession(ctx, sid);
      };
      const closeRight = (sid) => {
        const next = tabStateCloseRight(stateRef.current, sid);
        writePref(PREF_KEYS.tabBarState, next);
        setState(next);
        if (next.activeId) openSession(ctx, next.activeId);
      };
      const moveToNewGroup = (sid) => commit((prev) => tabStateMoveToNewGroup(prev, sid));
      const addToGroup = (sid, gid) => commit((prev) => tabStateAddToGroup(prev, sid, gid));
      const removeFromGroup = (sid) => commit((prev) => tabStateRemoveFromGroup(prev, sid));
      const updateGroup = (gid, patch) => commit((prev) => tabStateUpdateGroup(prev, gid, patch));
      const ungroup = (gid) => commit((prev) => tabStateUngroup(prev, gid));
      const closeGroup = (gid) => {
        const prev = stateRef.current;
        const _g = prev.items.find((it) => it.type === 'group' && it.id === gid);
        if (_g && tabStateFlat(prev).length <= 1 && _g.tabs.some((s) => s === prev.activeId || s === viewSessionStore.value)) return; // 关组会删掉唯一的当前显示页签：不删
        const next = tabStateCloseGroup(prev, gid);
        writePref(PREF_KEYS.tabBarState, next);
        setState(next);
        if (next.activeId && prev.activeId !== next.activeId) openSession(ctx, next.activeId);
      };

      // 双击标签：收起/恢复左右两侧栏（再次双击恢复）
      const toggleSidebars = () => {
        const layout = readService(ctx, 'layout');
        let leftOpen = false;
        try { const col = document.querySelector('[class*="sidebarCol"]'); leftOpen = !!(col && col.getBoundingClientRect().width > 0); } catch { /* 忽略 */ }
        let rightOpen = false;
        try { rightOpen = !!document.querySelector('[data-sidebar-right-panel]'); } catch { /* 忽略 */ }
        try {
          if (leftOpen || rightOpen) {
            if (leftOpen && layout && typeof layout.toggleSidebar === 'function') layout.toggleSidebar();
            if (rightOpen && layout && typeof layout.closeRightbar === 'function') layout.closeRightbar();
          } else {
            if (layout && typeof layout.toggleSidebar === 'function') layout.toggleSidebar();
            if (layout && typeof layout.openRightbar === 'function') layout.openRightbar();
          }
        } catch (e) { console.warn(LOG, 'tabbar: toggle sidebars failed:', e); }
      };

      // 重命名会话标题（写回宿主）
      const renameSessionTitle = (sid, title) => {
        if (!title) return;
        const sessions = readService(ctx, 'sessions');
        if (!sessions || typeof sessions.using !== 'function') { console.warn(LOG, 'tabbar: sessions.using unavailable'); return; }
        try {
          sessions.using(sid, { source: 'workspaceOperation' }, (ref) => ref.binding.session.rename(title))
            .then((res) => { if (res && res.ok === false) console.warn(LOG, 'tabbar: rename rejected:', res.error && res.error.message); })
            .catch((err) => console.warn(LOG, 'tabbar: rename failed:', err && err.message ? err.message : err));
        } catch (err) { console.warn(LOG, 'tabbar: rename threw:', err); }
      };

      // 归档会话
      const archiveTab = (sid) => {
        const ws = readService(ctx, 'workspaces');
        if (ws && typeof ws.archiveSession === 'function') {
          try { ws.archiveSession(sid).catch((r) => console.warn(LOG, 'tabbar: archive rejected:', r && r.message ? r.message : r)); }
          catch (e) { console.warn(LOG, 'tabbar: archive threw:', e); }
        }
        closeTab(sid);
      };

      // 拖拽落点判定：左/右 25% 视为边缘（排序），中间 50% 视为成组
      const zoneOf = (e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const rel = (e.clientX - r.left) / (r.width || 1);
        return { zone: (rel < 0.25 || rel > 0.75) ? 'edge' : 'center', edge: rel < 0.5 ? 'before' : 'after' };
      };
      const onTabDragStart = (e, sid, groupId) => {
        dragRef.current = { kind: 'tab', id: sid, groupId: groupId || null };
        try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(sid)); } catch { /* 忽略 */ }
      };
      const onTabDragOver = (e, sid) => {
        if (!dragRef.current) return;
        e.preventDefault();
        e.stopPropagation();
        try { e.dataTransfer.dropEffect = 'move'; } catch { /* 忽略 */ }
        const z = zoneOf(e);
        setDragOver({ key: 'tab-' + sid, zone: z.zone, edge: z.edge });
      };
      const onTabDrop = (e, sid, groupId) => {
        if (!dragRef.current) return;
        e.preventDefault();
        e.stopPropagation();
        const z = zoneOf(e);
        const drag = dragRef.current;
        dragRef.current = null;
        setDragOver(null);
        commit((prev) => tabStateDrop(prev, drag, { kind: 'tab', id: sid, groupId: groupId || null, zone: z.zone, edge: z.edge }));
      };
      const onGroupDragStart = (e, gid) => {
        dragRef.current = { kind: 'group', id: gid };
        try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'g:' + gid); } catch { /* 忽略 */ }
      };
      const onGroupDragOver = (e, gid) => {
        if (!dragRef.current) return;
        if (dragRef.current.kind === 'group' && dragRef.current.id === gid) return;
        e.preventDefault();
        e.stopPropagation();
        try { e.dataTransfer.dropEffect = 'move'; } catch { /* 忽略 */ }
        setDragOver({ key: 'group-' + gid, zone: 'center', edge: 'after' });
      };
      const onGroupDrop = (e, gid) => {
        if (!dragRef.current) return;
        e.preventDefault();
        e.stopPropagation();
        const drag = dragRef.current;
        dragRef.current = null;
        setDragOver(null);
        commit((prev) => tabStateDrop(prev, drag, { kind: 'group', id: gid, zone: 'center', edge: 'after' }));
      };
      const onDragEnd = () => { dragRef.current = null; setDragOver(null); };

      const openTabMenu = (e, sid) => {
        e.preventDefault();
        e.stopPropagation();
        hideTip();
        setMenu({
          kind: 'tab',
          tabId: sid,
          x: Math.min(e.clientX, window.innerWidth - 240),
          y: Math.min(e.clientY, window.innerHeight - 280),
        });
      };
      const openGroupMenu = (e, gid) => {
        e.preventDefault();
        e.stopPropagation();
        hideTip();
        setMenu({
          kind: 'group',
          groupId: gid,
          x: Math.min(e.clientX, window.innerWidth - 250),
          y: Math.min(e.clientY, window.innerHeight - 340),
        });
      };

      const showTip = (e, sid) => {
        if (menu) return; // 右键菜单打开时不弹标题提示，避免提示浮层压住菜单
        const r = e.currentTarget.getBoundingClientRect();
        if (tipTimer.current) clearTimeout(tipTimer.current);
        tipTimer.current = setTimeout(() => {
          setTip({ x: Math.max(4, Math.round(r.left)), y: Math.round(r.bottom + 6), text: titleOf(sid) });
        }, 260);
      };
      const hideTip = () => {
        if (tipTimer.current) { clearTimeout(tipTimer.current); tipTimer.current = null; }
        setTip(null);
      };
      const renderTab = (sid, groupColor, groupId) => {
        const active = state.activeId === sid;
        const _st = statusOf(sid);
        const ov = dragOver && dragOver.key === 'tab-' + sid ? dragOver : null;
        const dropStyle = ov
          ? (ov.zone === 'center'
              ? { outline: '2px solid var(--dsw-alias-brand-primary,#5b8cff)', outlineOffset: '-2px' }
              : { boxShadow: (ov.edge === 'before' ? 'inset 3px 0 0 0 ' : 'inset -3px 0 0 0 ') + 'var(--dsw-alias-brand-primary,#5b8cff)' })
          : null;
        const _ttl = titleOf(sid);
        const _tint = tabTintCss(sid);
        const _style = Object.assign({}, dropStyle || null, (_tint && !active) ? { '--dsh-cockpit-tint': _tint } : null);
        return h('div', {
          key: 'tab-' + sid,
          className: `${NS}-tabbar-tab${active ? ' is-active' : ''}${(_tint && !active) ? ` ${NS}-tab-tinted` : ''}`,
          role: 'tab',
          'aria-selected': active ? 'true' : 'false',
          draggable: true,
          style: Object.keys(_style).length ? _style : undefined,
          onClick: () => activate(sid),
          onMouseEnter: (e) => showTip(e, sid),
          onMouseLeave: hideTip,
          onDoubleClick: (e) => { e.preventDefault(); e.stopPropagation(); toggleSidebars(); },
          onAuxClick: (e) => { if (e.button === 1) { e.preventDefault(); closeTab(sid); } },
          onMouseDown: (e) => { if (e.button === 1) e.preventDefault(); },
          onContextMenu: (e) => openTabMenu(e, sid),
          onDragStart: (e) => onTabDragStart(e, sid, groupId),
          onDragOver: (e) => onTabDragOver(e, sid),
          onDrop: (e) => onTabDrop(e, sid, groupId),
          onDragEnd,
        },
          (_st === 'ongoing' ? h(IconSpinner, { size: 11, className: `${NS}-tabbar-tab-spin`, 'aria-hidden': 'true' }) : (_st !== 'idle' ? h('span', { className: `${NS}-tabbar-tab-status is-${_st}`, 'aria-hidden': 'true' }) : null)),
          h('span', { className: `${NS}-tabbar-tab-title` }, _ttl),
          isLastDisplayedTab(state, sid) ? null : h('button', {
            type: 'button',
            className: `${NS}-tabbar-tab-close`,
            'aria-label': t('tabBar.close'),
            onClick: (e) => { e.stopPropagation(); closeTab(sid); },
          }, '×'),
        );
      };

      const renderGroup = (g) => {
        const gov = dragOver && dragOver.key === 'group-' + g.id ? dragOver : null;
        const groupStyle = { '--tb-group': g.color };
        // 组内任意会话运行中 → 分组标签左侧显示旋转指示（收起/展开都可见，收起时尤其重要）
        const grpRunning = (g.tabs || []).some((sid) => statusOf(sid) === 'ongoing');
        if (gov && gov.zone === 'center') { groupStyle.outline = '2px dashed var(--dsw-alias-brand-primary,#5b8cff)'; groupStyle.outlineOffset = '-2px'; }
        return h('div', {
          key: 'group-' + g.id,
          className: `${NS}-tabbar-group${g.collapsed ? ' is-collapsed' : ''}`,
          style: groupStyle,
        },
          h('button', {
            type: 'button',
            className: `${NS}-tabbar-group-label`,
            title: g.name || t('tabBar.groupDefault'),
            draggable: true,
            onContextMenu: (e) => openGroupMenu(e, g.id),
            onClick: () => commit((prev) => tabStateUpdateGroup(prev, g.id, { collapsed: !g.collapsed })),
            onDragStart: (e) => onGroupDragStart(e, g.id),
            onDragOver: (e) => onGroupDragOver(e, g.id),
            onDrop: (e) => onGroupDrop(e, g.id),
            onDragEnd,
          },
            grpRunning ? h(IconSpinner, { size: 10, className: `${NS}-tabbar-group-spin`, 'aria-hidden': 'true' }) : null,
            h('span', { className: `${NS}-tabbar-group-name` }, g.name || t('tabBar.groupDefault')),
          ),
          h('div', { className: `${NS}-tabbar-group-tabs` }, g.tabs.map((sid) => renderTab(sid, g.color, g.id))),
        );
      };

      const getSidebarRightSvc = () => { try { return readService(ctx, 'sidebarRight'); } catch (e) { return null; } };
      const closeMirror = (mt) => {
        const sr = getSidebarRightSvc();
        try { if (sr && typeof sr.closeIn === 'function') sr.closeIn(mt.ownerSessionId, mt.tabId); }
        catch (e) { console.warn(LOG, 'mirror close failed', e); }
      };
      // 点并行列页签：该会话升为主会话，原并排列收起
      const promoteMirror = (mt) => {
        closeMirror(mt);
        try { openSession(ctx, mt.sessionId); } catch (e) { console.warn(LOG, 'mirror promote failed', e); }
      };
      const renderMirrorTab = (mt) => {
        const sid = mt.sessionId;
        const active = state.activeId === sid;
        const _ttl = titleOf(sid);
        return h('div', {
          key: 'mirror-' + mt.tabId,
          className: `${NS}-tabbar-tab ${NS}-tabbar-tab-mirror${active ? ' is-active' : ''}`,
          role: 'tab',
          'aria-selected': active ? 'true' : 'false',
          title: _ttl,
          onClick: () => promoteMirror(mt),
          onAuxClick: (e) => { if (e.button === 1) { e.preventDefault(); closeMirror(mt); } },
          onMouseDown: (e) => { if (e.button === 1) e.preventDefault(); },
        },
          h('span', { className: `${NS}-tabbar-tab-title` }, _ttl),
          h('button', {
            type: 'button',
            className: `${NS}-tabbar-tab-close`,
            'aria-label': t('tabBar.close'),
            onClick: (e) => { e.stopPropagation(); closeMirror(mt); },
          }, '×'),
        );
      };

      // ── 宽度自适应：按最小宽度算能放下的标签，放不下的自动收进右侧「全部标签页」下拉 ──
      const planItems = [];
      for (const it of state.items) {
        if (it.type === 'tab') {
          planItems.push({ node: renderTab(it.id, null, null), min: minTabW, leaves: [it.id] });
        } else {
          const members = it.tabs || [];
          const min = it.collapsed ? 84 : (84 + members.length * minTabW);
          planItems.push({ node: renderGroup(it), min, leaves: members.slice() });
        }
      }
      // 并行会话页签不再进顶部合并页签行：只保留各 pane 自己的页头（下面），避免重复显示
      const mirrorNodes = [];
      const avail = stripW > 0 ? stripW : 100000; // 未量到宽度前先全部显示，量到后再收
      const reserveMirror = 0;
      const availForTabs = Math.max(minTabW, avail - reserveMirror);
      let acc = 0;
      let visIdx = [];
      for (let i = 0; i < planItems.length; i++) {
        if (visIdx.length === 0 || acc + planItems[i].min <= availForTabs - 1) { visIdx.push(i); acc += planItems[i].min; }
        else break;
      }
      // 当前激活标签始终可见：若被挤出可视区，腾出尾部空间把它收回
      const activeId = state.activeId;
      if (activeId && !visIdx.some((i) => planItems[i].leaves.indexOf(activeId) >= 0)) {
        const ai = planItems.findIndex((p) => p.leaves.indexOf(activeId) >= 0);
        if (ai >= 0) {
          let trial = visIdx.slice();
          let trialAcc = acc;
          while (trial.length > 0 && trialAcc + planItems[ai].min > availForTabs - 1) {
            trialAcc -= planItems[trial[trial.length - 1]].min;
            trial.pop();
          }
          visIdx = trial.concat([ai]).sort((a, b) => a - b);
        }
      }
      const visSet = new Set(visIdx);
      const visibleNodes = visIdx.map((i) => planItems[i].node);
      const hiddenLeaves = [];
      for (let i = 0; i < planItems.length; i++) { if (!visSet.has(i)) for (const sid of planItems[i].leaves) hiddenLeaves.push(sid); }
      // 右上角「会话收纳」只收被标签条挤出去、放不下的页签（badge 数量与列表一致）；
      // 没有溢出时连收纳按钮一起隐藏，避免出现一个点开却是空的面板。
      const hasHidden = hiddenLeaves.length > 0;
      useEffect(() => {
        if (!hasHidden) setAllMenu((m) => (m ? null : m));
      }, [hasHidden]);

      // ---- 激活页签「高亮滑行」：滑行块承载当前档位装饰，activeId 变化时平滑滑到新页签 ----
      const gliderRef = useRef(null);
      const glideInited = useRef(false);
      const glideLast = useRef({ left: null, w: null, h: null });
      const placeGlider = useCallback((animate) => {
        const gl = gliderRef.current;
        const strip = stripRef.current;
        if (!gl || !strip) return;
        const act = strip.querySelector(`.${NS}-tabbar-tab[aria-selected="true"]:not(.${NS}-tabbar-tab-mirror)`);
        if (!act) { gl.style.opacity = '0'; if (document.documentElement.getAttribute('data-dsk-glide') === '1') document.documentElement.removeAttribute('data-dsk-glide'); return; }
        document.documentElement.setAttribute('data-dsk-glide', '1');
        gl.style.opacity = '1';
        const left = act.offsetLeft, w = act.offsetWidth, hgt = act.offsetHeight;
        const last = glideLast.current;
        if (!animate && last.left === left && last.w === w && last.h === hgt) return; // 位置没变：不动，避免打断进行中的滑动动画
        glideLast.current = { left, w, h: hgt };
        gl.style.height = hgt + 'px';
        gl.style.width = w + 'px';
        if (animate) { gl.style.transition = ''; gl.style.transform = `translateX(${left}px)`; }
        else { gl.style.transition = 'none'; gl.style.transform = `translateX(${left}px)`; void gl.offsetWidth; gl.style.transition = ''; }
      }, []);
      useLayoutEffect(() => {
        const gl = gliderRef.current, strip = stripRef.current;
        if (!gl || !strip) return;
        if (!glideInited.current) { glideInited.current = true; placeGlider(false); }
        else placeGlider(true);
      }, [state.activeId, placeGlider]);
      useEffect(() => {
        const strip = stripRef.current; if (!strip) return undefined;
        const on = () => placeGlider(false);
        let ro = null;
        try { ro = new ResizeObserver(on); ro.observe(strip); const act = strip.querySelector(`.${NS}-tabbar-tab[aria-selected="true"]`); if (act) ro.observe(act); } catch (e) { ro = null; }
        window.addEventListener('resize', on);
        return () => { window.removeEventListener('resize', on); if (ro) ro.disconnect(); };
      }, [state.activeId, placeGlider]);
      useEffect(() => () => { document.documentElement.removeAttribute('data-dsk-glide'); }, []);

      // 无标签时整条隐藏（空白/hero 态不留一条空带），首次开标签后自动出现
      if (!state.items.length && !mirrorNodes.length && !menu) return null;

      return h('div', { className: `${NS}-tabbar`, role: 'tablist' },
        h('div', { className: `${NS}-tabbar-scroll`, ref: stripRef, style: { [`--${NS}-tab-min-w`]: minTabW + 'px' } },
          h('div', { key: '__glider', ref: gliderRef, className: `${NS}-tabbar-glider ${NS}-tabbar-tab is-active`, 'aria-hidden': 'true' }),
          visibleNodes.concat(mirrorNodes)),
        h('div', { className: `${NS}-tabbar-controls` },
          h('button', {
            type: 'button',
            className: `${NS}-tabbar-new`,
            title: t('tabBar.new'),
            'aria-label': t('tabBar.new'),
            onClick: newTab,
          }, h(IconPlus, { size: 14 })),
          hasHidden ? h('button', {
            type: 'button',
            className: `${NS}-tabbar-all`,
            title: t('tabBar.allTabs'),
            'aria-label': t('tabBar.allTabs'),
            onMouseEnter: (e) => { cancelAllMenuClose(); openAllMenuFrom(e.currentTarget, true); },
            onMouseLeave: () => scheduleAllMenuClose(),
            onClick: (e) => {
              if (allMenu) { setAllMenu(null); return; }
              openAllMenuFrom(e.currentTarget, false);
            },
          }, h(IconChevronDown, { size: 14 }), h('span', { className: `${NS}-tabbar-all-badge` }, hiddenLeaves.length > 99 ? '99+' : String(hiddenLeaves.length))) : null,
        ),
        (allMenu && !allMenu.byHover && hasHidden) ? portal(h('div', { className: `${NS}-tabmenu-backdrop`, onClick: () => setAllMenu(null) }), document.body) : null,
        (allMenu && hasHidden) ? portal(
          h('div', { className: `${NS}-tabmenu`, role: 'menu', style: { left: Math.max(4, allMenu.x) + 'px', top: Math.max(4, allMenu.y) + 'px' }, onMouseEnter: () => cancelAllMenuClose(), onMouseLeave: () => scheduleAllMenuClose() },
            hiddenLeaves.map((sid) => {
              const _st = statusOf(sid);
              const _ind = h('span', { className: `${NS}-tabmenu-item-ind`, 'aria-hidden': 'true' },
                _st === 'ongoing'
                  ? h(IconSpinner, { size: 11, className: `${NS}-tabmenu-item-spin` })
                  : (_st === 'idle' ? null : h('span', { className: `${NS}-tabmenu-item-status is-${_st}` })));
              return h('button', {
                key: 'all-' + sid,
                type: 'button',
                className: `${NS}-tabmenu-item${state.activeId === sid ? ' is-active' : ''}${(state.activeId !== sid && tabTintCss(sid)) ? ` ${NS}-tabmenu-tinted` : ''}`,
                style: (state.activeId !== sid && tabTintCss(sid)) ? { '--dsh-cockpit-tint': tabTintCss(sid) } : undefined,
                onClick: () => { setAllMenu(null); activate(sid); },
              }, _ind, h('span', { className: `${NS}-tabmenu-label` }, titleOf(sid)));
            }),
          ),
          document.body,
        ) : null,
        tip ? portal(h('div', { className: `${NS}-tabbar-tip`, style: { left: Math.max(4, Math.round(tip.x)) + 'px', top: Math.round(tip.y) + 'px' } }, tip.text), document.body) : null,
        menu
          ? h(TabMenu, {
              menu,
              state,
              titleOf,
              onClose: () => setMenu(null),
              api: { closeTab, closeOthers, closeRight, moveToNewGroup, addToGroup, removeFromGroup, updateGroup, ungroup, closeGroup, rename: renameSessionTitle, archive: archiveTab },
            })
          : null,
      );
    }
    function installSessionTabBar(ctx, sources) {
      if (typeof document === 'undefined') return;
      let hostEl = null;
      let root = null;
      let observer = null;
      let pending = false;
      let layoutRO = null;
      let lastLayoutSig = '';
      const mirrorStore = createMirrorBarStore();
      let mirrorUnsubs = [];
      let mirrorsBound = false;

      const getSidebarRightSvc = () => { try { return readService(ctx, 'sidebarRight'); } catch (e) { return null; } };

      // 收集右栏各可见 dock pane 的活动 mirror tab（paneId→sessionId），供顶部合并页签渲染
      const collectMirrorBar = () => {
        try {
          const sr = getSidebarRightSvc();
          if (!sr || typeof sr.screen !== 'function') return [];
          const scr = sr.screen();
          const layout = scr && scr.surface && scr.surface.layout;
          if (!layout || !layout.nodes) return [];
          const mainId = (sr.mounted && typeof sr.mounted.getSnapshot === 'function') ? sr.mounted.getSnapshot() : scr.sessionId;
          let vis = [];
          try { vis = visibleDockPaneIds() || []; } catch (e) { vis = []; }
          const visSet = new Set(vis);
          const out = [];
          for (const pid of Object.keys(layout.nodes)) {
            const node = layout.nodes[pid];
            if (!node || node.kind !== 'pane' || node.host !== 'dock') continue;
            if (visSet.size && !visSet.has(pid)) continue;
            const tid = node.activeTabId;
            if (!tid) continue;
            const tab = layout.tabs && layout.tabs[tid];
            if (!tab || tab.kind !== MIRROR_KIND) continue;
            const parsed = parseMirrorAddress(tab.contentId);
            if (!parsed || !parsed.sessionId) continue;
            out.push({ sessionId: parsed.sessionId, tabId: tid, paneId: pid, ownerSessionId: mainId, title: tab.title });
          }
          return out;
        } catch (e) {
          console.warn(LOG, 'tabbar: collect mirrors failed', e);
          return [];
        }
      };
      const refreshMirrors = () => { try { mirrorStore.set(collectMirrorBar()); } catch (e) { /* ignore */ } };
      // 并排列增删/重排后，需要重跑 ensure 才能把全宽条重新定位（React 子组件的订阅只更新内容，不负责定位）
      const scheduleEnsure = () => {
        if (pending) return;
        pending = true;
        Promise.resolve().then(() => { pending = false; try { if (readBoolPref(PREF_KEYS.tabBar, false)) ensure(); } catch (e) { /* ignore */ } });
      };
      const bindMirrorSubs = () => {
        for (const u of mirrorUnsubs) { try { u(); } catch (e) { /* ignore */ } }
        mirrorUnsubs = [];
        const sr = getSidebarRightSvc();
        if (!sr) return false;
        const on = () => { refreshMirrors(); scheduleEnsure(); };
        try { if (sr.openTabs && typeof sr.openTabs.subscribe === 'function') mirrorUnsubs.push(sr.openTabs.subscribe(on)); } catch (e) { /* ignore */ }
        try { if (sr.mounted && typeof sr.mounted.subscribe === 'function') mirrorUnsubs.push(sr.mounted.subscribe(on)); } catch (e) { /* ignore */ }
        return true;
      };

      const findAnchor = () => {
        const header = document.querySelector('header[data-window-drag]');
        if (!header) return null;
        const headerSlot = header.parentElement;
        const rootEl = headerSlot ? headerSlot.parentElement : null;
        if (!rootEl) return null;
        return { header, headerSlot, rootEl };
      };

      // 是否处于「会话页」：设置/插件等全页路由没有会话内容与输入区，
      // 此时必须隐藏标签条并撤掉压缩类，否则会把那些页面的标题栏压坏。
      const onConversationSurface = () => !!(
        document.querySelector('[data-conversation-content]')
        || document.querySelector('[data-slot="conversation.composer.bar"]')
      );

      const syncSurface = () => {
        const header = document.querySelector('header[data-window-drag]');
        const surface = onConversationSurface();
        const tabOn = readBoolPref(PREF_KEYS.tabBar, false);
        // 单行压平由 HeaderExtras 负责（owner：它掌握标题行内各段的真实宽度做溢出判断），
        // 这里只负责：离开会话页时（设置/插件全页路由）清掉单行类，避免把那些页的标题栏压坏。
        if (header && !surface) {
          header.classList.remove(`${NS}-onerow`, `${NS}-onerow-collapsed`);
          const t = header.querySelector('div[class*="_tabs"]');
          if (t && t.style.marginRight) t.style.marginRight = '';
          if (t && t.style.minWidth) t.style.minWidth = '';
        }
        if (header) header.classList.toggle(`${NS}-tabbar-on`, !!(tabOn && surface));
        if (hostEl) hostEl.style.display = surface ? '' : 'none';
      };

      const ensure = () => {
        const anchor = findAnchor();
        if (!anchor) return false;
        syncSurface();
        if (!mirrorsBound) { if (bindMirrorSubs()) mirrorsBound = true; }
        refreshMirrors();
        if (!hostEl) {
          hostEl = document.createElement('div');
          hostEl.className = `${NS}-tabbar-host`;
          hostEl.setAttribute('data-dsh-cockpit', 'tabbar');
        }
        const center = document.querySelector('[class*="centerCol"]');
        const frame = center ? center.parentElement : null;
        const rbCol = document.querySelector('[data-rightbar-col]');
        // 始终走「全宽首行」布局：标签条用 absolute right:0 通到 frame 右缘，宽度只由 centerCol 左边距决定，
        // 与右栏开合无关；frame 恒带 -unified，右栏 pane 恒有 padding-top 下沉第二行（见样式），
        // 这样开右栏时右栏图标不会先闪到标签行、标签行宽度也不会左右抖（用户 2026-11-15 反馈）。
        const unified = !!frame && onConversationSurface();
        if (unified) {
          // 并行会话：标签条提升为横跨主区+所有并排列的全宽首行
          hostEl.classList.add(`${NS}-tabbar-unified`);
          if (hostEl.parentElement !== frame) frame.appendChild(hostEl);
          const left = Math.round(center.getBoundingClientRect().left - frame.getBoundingClientRect().left);
          hostEl.style.left = left + 'px';
          hostEl.style.right = '0px';
          frame.style.setProperty('--dsk-tabs-h', '25px');
          frame.classList.add(`${NS}-unified`);
        } else {
          hostEl.classList.remove(`${NS}-tabbar-unified`);
          hostEl.style.left = '';
          hostEl.style.right = '';
          if (frame) frame.classList.remove(`${NS}-unified`);
          if (hostEl.parentElement !== anchor.rootEl || hostEl.nextSibling !== anchor.headerSlot) {
            anchor.rootEl.insertBefore(hostEl, anchor.headerSlot);
          }
        }
        if (!root) {
          if (!ReactDOM || typeof ReactDOM.createRoot !== 'function') {
            console.warn(LOG, 'tabbar: ReactDOM.createRoot unavailable');
            return false;
          }
          root = ReactDOM.createRoot(hostEl);
          root.render(h(SessionTabBar, { ctx, sources, mirrorStore }));
        }
        // 标签条确保挂载/重定位后，把侧栏已算好的对比度极性镜像过来（壁纸/主题变化时 applySidebarContrast 也会再调）。
        try { mirrorContrastToTabbar(); } catch (e) { /* ignore */ }
        // 方案B：挂壁纸采样钩子（窗口缩放重算、标签增删重算），并跑一次逐标签上色。
        try { ensureTabbarColorHooks(); attachTabbarColorObserver(hostEl); scheduleTabbarColors(); } catch (e) { /* ignore */ }
        // 盯住主区/右栏尺寸：右侧栏开合、拖宽、左栏收起都会改变 centerCol 宽度或左边距，
        // 这些不触发 window resize，靠 ResizeObserver 及时重跑 ensure() 重定位全宽标签条。
        if (layoutRO) {
          try {
            layoutRO.disconnect();
            if (center) layoutRO.observe(center);
            if (rbCol) layoutRO.observe(rbCol);
            lastLayoutSig = center ? String(Math.round(center.getBoundingClientRect().left)) : '';
          } catch (e) { /* ignore */ }
        }
        return true;
      };

      const teardown = () => {
        const header = document.querySelector('header[data-window-drag]');
        if (header) {
          header.classList.remove(`${NS}-compact`, `${NS}-onerow`, `${NS}-onerow-collapsed`, `${NS}-tabbar-on`);
          const t = header.querySelector('div[class*="_tabs"]');
          if (t && t.style.marginRight) t.style.marginRight = '';
          if (t && t.style.minWidth) t.style.minWidth = '';
        }
        for (const u of mirrorUnsubs) { try { u(); } catch (e) { /* ignore */ } }
        mirrorUnsubs = [];
        mirrorsBound = false;
        if (layoutRO) { try { layoutRO.disconnect(); } catch (e) { /* ignore */ } }
        try {
          document.querySelectorAll('.' + NS + '-unified').forEach((el) => {
            el.classList.remove(NS + '-unified');
            if (el.style) el.style.removeProperty('--dsk-tabs-h');
          });
        } catch (e) { /* ignore */ }
        if (root) {
          try { root.unmount(); } catch (e) { /* already gone */ }
          root = null;
        }
        if (hostEl && hostEl.parentElement) hostEl.parentElement.removeChild(hostEl);
        hostEl = null;
      };

      const applyNow = () => {
        if (readBoolPref(PREF_KEYS.tabBar, false)) ensure();
        else teardown();
      };

      // 窗口尺寸变化（含并排列开关带来的重排）时重算全宽条的左偏移与对齐
      const onResize = () => {
        if (!readBoolPref(PREF_KEYS.tabBar, false)) return;
        if (pending) return;
        pending = true;
        Promise.resolve().then(() => { pending = false; ensure(); });
      };

      // 右侧栏开合/拖宽、左栏收起都不触发 window resize：用 ResizeObserver 盯住主区与右栏。
      // 只有「开合状态或 centerCol 左缘」真的变了才重跑 ensure()，避免拖宽每帧都 refreshMirrors。
      try {
        layoutRO = new ResizeObserver(() => {
          if (!readBoolPref(PREF_KEYS.tabBar, false)) return;
          const c = document.querySelector('[class*="centerCol"]');
          const sig = c ? String(Math.round(c.getBoundingClientRect().left)) : '';
          if (sig === lastLayoutSig) return;
          lastLayoutSig = sig;
          scheduleEnsure();
        });
      } catch (e) { layoutRO = null; }

      applyNow();
      subPref(applyNow);
      window.addEventListener('resize', onResize);

      const onMut = () => {
        if (!readBoolPref(PREF_KEYS.tabBar, false)) return;
        // 路由切换（会话 ⇄ 设置/插件）只会改 body 子树：每次变更先校正可见性/压缩类，
        // 已挂好时直接返回，不必每帧重挂 React 根。
        syncSurface();
        if (hostEl && hostEl.isConnected && root) return;
        if (pending) return;
        pending = true;
        Promise.resolve().then(() => {
          pending = false;
          if (readBoolPref(PREF_KEYS.tabBar, false)) ensure();
        });
      };
      observer = new MutationObserver(onMut);
      observer.observe(document.body, { childList: true, subtree: true });

      ctx.effect(() => () => {
        prefListeners.delete(applyNow);
        window.removeEventListener('resize', onResize);
        if (observer) observer.disconnect();
        teardown();
      }, 'dsh-cockpit: session tab bar');
    }
    function usePopover(align = 'left', hoverEnabled = false) {
      const [open, setOpen] = useState(false);
      const anchorRef = useRef(null);
      const popRef = useRef(null);
      // 额外触发器（如 📁 图标、宿主会话标题）：它们与主锚点共享同一个弹层，
      // 必须一起登记，否则 pointerdown 会把它们判成「外部点击」先关再开（闪烁）。
      const extraAnchors = useRef([]);

      // ---------- 悬浮自动展开（标题栏导航专用；开关关掉即完全不启用） ----------
      // 状态全放 ref：SessionMenu 的 crumb 委托只在 [navEnabled] 跑一次、捕获的是旧 pop，
      // 只有「只读 ref」的 stable 函数才不会因陈旧闭包出错。
      const openRef = useRef(false);
      const hoverRef = useRef({ openTimer: 0, closeTimer: 0, pinned: false, enabled: false });
      // 「安全区」= 用于判断鼠标移出后该不该关（含色板浮层）：撑着不关即可。
      const inSafeZoneRef = useRef(() => false);
      inSafeZoneRef.current = (node) => {
        if (!node || typeof node !== 'object' || !node.nodeType) return false;
        if (anchorRef.current && anchorRef.current.contains(node)) return true;
        if (popRef.current && popRef.current.contains(node)) return true;
        // 色板浮层同理：色板可能由别的包（rail/nav）提供，统一从 window 钩子读浮层节点。
        const tintPanelEl = (typeof window !== 'undefined' && window.__dshCockpitTintPanel)
          ? window.__dshCockpitTintPanel.current : null;
        if (tintPanelEl && tintPanelEl.contains(node)) return true;
        return extraAnchors.current.some((el) => el && el.contains(node));
      };
      // 「悬停开区」= 只认真正的触发器（锚点/额外触发器/菜单本体），**不含色板浮层**。
      // 色板是 portal 到 body 的独立浮层，随便滑进去绝不能算「在悬停触发器上」——
      // 否则鼠标一进色板（尤其从右键菜单点开的色板），工作区/会话下拉会一起自动弹出。
      const inHoverOpenRef = useRef(() => false);
      inHoverOpenRef.current = (node) => {
        if (!node || typeof node !== 'object' || !node.nodeType) return false;
        if (anchorRef.current && anchorRef.current.contains(node)) return true;
        if (popRef.current && popRef.current.contains(node)) return true;
        return extraAnchors.current.some((el) => el && el.contains(node));
      };
      const clearHoverTimers = () => {
        const s = hoverRef.current;
        if (s.openTimer) { clearTimeout(s.openTimer); s.openTimer = 0; }
        if (s.closeTimer) { clearTimeout(s.closeTimer); s.closeTimer = 0; }
      };
      // toggle 用 ref 包一层：给只跑一次的 crumb 委托调用，永远读到最新状态。
      // 语义：hover 临时展开 → 点击=固定（不误关）；未开 → 点击=固定打开；固定中再点=关。
      const toggleRef = useRef(() => {});
      toggleRef.current = () => {
        const s = hoverRef.current;
        clearHoverTimers();
        if (openRef.current) {
          if (s.pinned) {
            s.pinned = false;
            openRef.current = false;
            setOpen(false);
          } else {
            s.pinned = true; // 悬浮刚自动打开的菜单不因这一下点击被关掉
          }
        } else {
          s.pinned = true;
          openRef.current = true;
          setOpen(true);
        }
      };

      useEffect(() => {
        if (!open) return;
        const onDown = (e) => {
          const a = anchorRef.current;
          const p = popRef.current;
          if (a && a.contains(e.target)) return; // 点主锚点交给 toggle
          if (extraAnchors.current.some((el) => el && el.contains(e.target))) return; // 点其它触发器同理
          if (p && p.contains(e.target)) return; // 点菜单内部不关
          // 色板浮层同理（跨包：从 window 钩子读浮层节点）
          const tintPanelEl2 = (typeof window !== 'undefined' && window.__dshCockpitTintPanel)
            ? window.__dshCockpitTintPanel.current : null;
          if (tintPanelEl2 && tintPanelEl2.contains(e.target)) return;
          setOpen(false);
        };
        const onKey = (e) => {
          if (e.key === 'Escape') setOpen(false);
        };
        document.addEventListener('pointerdown', onDown, true);
        document.addEventListener('keydown', onKey);
        return () => {
          document.removeEventListener('pointerdown', onDown, true);
          document.removeEventListener('keydown', onKey);
        };
      }, [open]);

      // open 变化时同步镜像：定时器回调和 document 委托都要读「当前」开合状态。
      useEffect(() => { openRef.current = open; }, [open]);

      // 任意途径关闭（Esc / 点别处 / 选中菜单项）→ 复位 pinned + 清定时器。
      useEffect(() => {
        if (open) return;
        const s = hoverRef.current;
        s.pinned = false;
        clearHoverTimers();
      }, [open]);

      // document 捕获阶段委托 mouseover/mouseout：把「主锚点 + 额外锚点（宿主 crumb）
      // + 浮层本体」算作同一安全区。浮层 portal 到 body、与按钮隔 6px，逐元素
      // onMouseEnter/Leave 跨不过缝隙；委托 + 120/200ms 延时能顺畅移进菜单点选。
      useEffect(() => {
        const s = hoverRef.current;
        s.enabled = hoverEnabled;
        if (!hoverEnabled) {
          clearHoverTimers();
          // 关掉开关 = 回到纯点击：临时展开的收起，手动固定的不动
          if (openRef.current && !s.pinned) {
            openRef.current = false;
            setOpen(false);
          }
          return undefined;
        }
        const keepSafe = () => {
          if (s.closeTimer) { clearTimeout(s.closeTimer); s.closeTimer = 0; }
        };
        const enterSafe = () => {
          if (!s.enabled) return;
          keepSafe();
          if (!openRef.current && !s.pinned && !s.openTimer) {
            s.openTimer = setTimeout(() => {
              s.openTimer = 0;
              if (s.enabled && !openRef.current && !s.pinned) {
                openRef.current = true;
                setOpen(true);
              }
            }, 120);
          }
        };
        const leaveSafe = () => {
          if (s.openTimer) { clearTimeout(s.openTimer); s.openTimer = 0; }
          if (openRef.current && !s.pinned && !s.closeTimer) {
            s.closeTimer = setTimeout(() => {
              s.closeTimer = 0;
              if (openRef.current && !s.pinned) {
                openRef.current = false;
                setOpen(false);
              }
            }, 200);
          }
        };
        const onOver = (e) => {
          if (inHoverOpenRef.current(e.target)) { enterSafe(); return; }
          // 滑进色板浮层：只「取消待关闭」把菜单撑住，绝不据此新开菜单。
          const tintPanelEl3 = (typeof window !== 'undefined' && window.__dshCockpitTintPanel)
            ? window.__dshCockpitTintPanel.current : null;
          if (s.enabled && tintPanelEl3 && tintPanelEl3.contains(e.target)) keepSafe();
        };
        const onOut = (e) => {
          if (!inSafeZoneRef.current(e.target)) return;
          if (inSafeZoneRef.current(e.relatedTarget)) return; // 安全区内部移动不算离开
          leaveSafe();
        };
        document.addEventListener('mouseover', onOver, true);
        document.addEventListener('mouseout', onOut, true);
        return () => {
          document.removeEventListener('mouseover', onOver, true);
          document.removeEventListener('mouseout', onOut, true);
          clearHoverTimers();
        };
      }, [hoverEnabled]);

      const popStyle = {};
      if (open && anchorRef.current) {
        const rect = anchorRef.current.getBoundingClientRect();
        popStyle.top = rect.bottom + 6;
        // 用 clientWidth（不含经典滚动条占位），与 rect 的布局坐标同一套
        const vw = document.documentElement.clientWidth || window.innerWidth || 1024;
        const minW = Math.min(260, vw - 16);
        const maxW = Math.min(360, vw - 16);
        if (align === 'right') {
          // 会话菜单：优先「左缘对齐会话标题开头」，标题不够长时退回「右缘对齐图标」
          const header = anchorRef.current?.closest('header[data-window-drag]');
          const crumb = header?.querySelector('[class*="crumbCurrent"]');
          const titleLeft = crumb?.getBoundingClientRect().left ?? null;
          if (titleLeft != null && titleLeft + maxW <= rect.right) {
            popStyle.left = Math.max(8, titleLeft);
          } else if (rect.right - minW >= 8) {
            popStyle.right = Math.max(8, vw - rect.right);
          } else {
            popStyle.left = Math.max(8, Math.min(rect.left, vw - 8 - minW));
          }
        } else {
          // 左对齐向右展开，并钳住右缘（窄视口时不越界）。
          // +8：我们的按钮是 8px 左内距 + 负 margin，弹层要跟图标左缘对齐而不是按钮盒子左缘。
          popStyle.left = Math.max(8, Math.min(rect.left + 8, vw - 8 - minW));
        }
      }

      return { open, setOpen, anchorRef, popRef, popStyle, extraAnchors, toggle: (...a) => toggleRef.current(...a) };
    }
    function Menu({ pop, title, rows, actions, emptyText, loading, variant }) {
      // 文案守卫：下拉是玻璃浮层，打开后按真实背衬选墨（data-cx-pop）；同时挂进全局 800ms/scroll 调度兜底。
      useLayoutEffect(() => {
        if (!pop.open) return undefined;
        const el = pop.popRef && pop.popRef.current;
        if (!el) return undefined;
        try { refreshPopContrast(el); } catch (e) { /* ignore */ }
        let raf = 0;
        if (typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(() => { try { refreshPopContrast(el); } catch (e) { /* ignore */ } });
        return () => { if (raf) cancelAnimationFrame(raf); };
      });
      if (!pop.open) return null;
      const renderRow = (row) => {
        if (row.divider) {
          return h('div', { key: row.key, className: `${NS}-row-divider`, role: 'separator' });
        }
        // 会话底色：色值走行内 CSS 变量（动态色不能进 STYLE_TEXT）。
        // 工作区行与底部操作项没有 tintSessionId → 不染色、不出现「⋯」。
        const tint = row.tintEnabled ? tintCss(row.tint) : null;
        // m03255：下拉同步左栏 9edaf4a 定稿形态——::before 伪元素圆角染色块，
        // 所有行（含当前会话）两侧铺满到边、圆角；当前会话仅加粗，不再停到时间前。
        const cls = `${NS}-row-wrap${row.current ? ` ${NS}-row-current` : ''}${tint ? ` ${NS}-row-tinted${row.current ? ` ${NS}-row-tinted-current` : ''}` : ''}`;
        return h(
          'div',
          {
            key: row.key,
            className: cls,
            style: tint ? { '--dsh-cockpit-tint': tint } : undefined,
          },
          h(
            'button',
            {
              className: `${NS}-row`,
              role: 'menuitem',
              onClick: () => {
                pop.setOpen(false);
                row.onSelect();
              },
            },
            row.status
              ? h(SessionStatusMark, { state: row.status })
              : row.icon
                ? h(row.icon, row.iconProps)
                : null,
            h('span', { className: `${NS}-row-text` },
              h('span', { className: `${NS}-row-main` }, row.main),
              row.sub ? h('span', { className: `${NS}-row-sub` }, row.sub) : null,
            ),
            // 主会话行：并排列数徽标（与左侧栏同款「双列+数量」）
            row.mirrorCount ? mirrorBadgeH(row.mirrorCount) : null,
            row.time ? h('span', { className: `${NS}-row-time` }, row.time) : null,
            // 进行中：旋转 loading 圆圈（会话行已在最左统一表示状态，这里不再重复）
            !row.status && row.live && !row.current
              ? h(IconSpinner, { size: 14, className: `${NS}-row-spin` })
              : null,
            !row.status && row.current ? h(IconCheck) : null,
          ),
          row.tintSessionId && row.tintEnabled
            ? h(
                'button',
                {
                  type: 'button',
                  className: `${NS}-row-tint-btn`,
                  'aria-label': t('tint.set'),
                  title: t('tint.set'),
                  // 色板交互统一走 window 钩子（方案 C：色板实现属 rail/nav，本菜单可能独立安装）
                  onMouseEnter: (e) => { try { window.__dshCockpitTintHover?.open(row.tintSessionId, e.currentTarget); } catch (_) { /* 无色板 */ } },
                  onMouseLeave: () => { try { window.__dshCockpitTintHover?.close(); } catch (_) { /* 无色板 */ } },
                  onClick: (e) => {
                    try { window.__dshCockpitTintHover?.openNow(row.tintSessionId, e.currentTarget); } catch (_) { /* 无色板 */ }
                    e.preventDefault();
                    e.stopPropagation();
                  },
                },
                h(IconTint, { size: 14 }),
              )
            : null,
        );
      };
      const actionRows = actions ?? [];
      // 浮层挂到 body：宿主标题栏是 containment 容器，内部 fixed 定位的包含块会被它劫持
      return portal(
        h(
          'div',
          {
            className: variant ? `${NS}-pop ${NS}-pop-${variant}` : `${NS}-pop`,
            style: pop.popStyle,
            ref: pop.popRef,
            role: 'menu',
          },
          h('div', { className: `${NS}-pop-title` }, title),
          loading
            ? h('div', { className: `${NS}-empty` }, t('menu.loading'))
            : h(
                'div',
                { className: `${NS}-pop-list` },
                rows.length === 0 && actionRows.length === 0
                  ? h('div', { className: `${NS}-empty` }, emptyText)
                  : null,
                rows.map(renderRow),
                // 底部操作项：有列表项才加分隔线（避免空列表时留一条悬空线）
                rows.length > 0 && actionRows.length > 0
                  ? h('div', { key: '__div', className: `${NS}-row-divider`, role: 'separator' })
                  : null,
                actionRows.map(renderRow),
              ),
        ),
        typeof document !== 'undefined' ? document.body : null,
      );
    }
    /**
     * @param {object} p
     * @param {string} p.title 菜单标题
     * @param {Array} p.rows {key, main, sub, current, live, onSelect}
     */
    /**
     * @param {object} p
     * @param {object} p.pop usePopover() 的结果
     * @param {string} p.title 菜单标题
     * @param {Array} p.rows 列表项 {key, main, sub, current, live, onSelect}
     * @param {Array} p.actions 底部操作项（列表为空时也保留；没有列表项就不画分隔线）
     * @param {string} p.emptyText 列表为空时的文案
     * @param {boolean} p.loading 加载中
     * @param {string} p.variant 尺寸变体（session / extras），决定最小宽度
     */
    // 会话下拉每行最左的状态标识，规则与宿主左栏 StateDot 对齐：
    // 等待审批/计划评审/待回答→黄点；运行中→旋转动画；完成未读→绿点；空闲→不画图标，仅留等宽占位
    function SessionStatusMark({ state }) {
      if (state === 'ongoing') {
        return h('span', { className: `${NS}-row-status` }, h(IconSpinner, { size: 14, className: `${NS}-row-spin` }));
      }
      if (state === 'warning' || state === 'done') {
        return h('span', { className: `${NS}-row-status` }, h('span', { className: `${NS}-dot`, 'data-state': state }));
      }
      // idle：与宿主左栏一致不画状态图标（宿主 showStatus = state !== 'idle'），
      // 只返回等宽空占位保持行首对齐；status 仍保留 'idle' 这个 truthy 值，避免误触发 Menu 尾部指示分支
      return h('span', { className: `${NS}-row-status` });
    }
    function buildSessionRows({ ctx, wsSnap, sessSnap, data, wsId, currentId, official, statuses }) {
      let rows = [];
      const now = Date.now();
      // 会话底色：读一次色号表/总开关；组件订阅 prefs，写入后本函数重跑、行内 inline 色即时刷新。
      const tintEnabled = readBoolPref(PREF_KEYS.sessionTint, true) && readBoolPref(PREF_KEYS.navTint, true);
      const tintMap = readTintMap();
      // 会话并排：子会话行藏掉、只在主会话行显示「双列+数量」徽标（与左侧栏同一套语义）。
      const mirrorIdx = mirrorLayoutIndex();
      // 并排组聚合运行态：主会话行在「自身 idle、但并排组内任一会话运行中」时也显示转圈。
      const runningOfSession = (id) => {
        if (!id) return false;
        if (statuses && typeof statuses.get === 'function') {
          const st = statuses.get(id);
          if (st) return st.running === true;
        }
        if (sessSnap && sessSnap.byId && sessSnap.byId[id]) return sessSnap.byId[id].running === true;
        if (data && Array.isArray(data.sessions)) {
          const s = data.sessions.find((x) => x && x.id === id);
          if (s) return s.live === true;
        }
        return false;
      };
      const groupHasRunning = (ownerId) => {
        const members = mirrorIdx.counts.get(ownerId);
        if (!members || !members.size) return false;
        if (runningOfSession(ownerId)) return true;
        for (const mid of members) if (runningOfSession(mid)) return true;
        return false;
      };
      // 每行最左状态：等待审批/计划评审/待回答→warning；运行中→ongoing；完成未读→done；其余→idle。
      // 优先级与宿主 sessionStatuses 一致（pending > running > completed > idle）。
      const stateOf = (st, running) => {
        const kind = st && st.pendingInteraction && st.pendingInteraction.kind;
        if (kind === 'approval' || kind === 'plan-review' || kind === 'question') return 'warning';
        if (running) return 'ongoing';
        if (st && st.completionUnread === true) return 'done';
        return 'idle';
      };
      let loading = false;
      let targetWsId = wsId ?? null;
      // 官方分支需要「当前会话」或「目标工作区」二者之一，否则回落 host 半（与原逻辑一致）
      if (official && (currentId || targetWsId)) {
        const items = wsSnap.items ?? [];
        const byId = (sessSnap && sessSnap.byId) || {};
        const ids = (sessSnap && sessSnap.ids) || [];
        const pinned = new Set(wsSnap.pinnedSessionIds ?? []);
        const archived = new Set(wsSnap.archivedSessionIds ?? []);
        const visible = (s) => {
          if (!s || s.origin === 'subagent') return false;
          if (s.blank && s.id !== currentId) return false;
          return !archived.has(s.id);
        };
        const ws =
          (targetWsId && items.find((w) => (w.workspaceId ?? w.id) === targetWsId)) ||
          (currentId && items.find((w) => Array.isArray(w.sessionIds) && w.sessionIds.includes(currentId)));
        if (ws) targetWsId = ws.workspaceId ?? ws.id;
        let members;
        // 被并排出去的子会话行不显示（当前正待着的会话除外），只留主会话 + 徽标。
        const keepMember = (s) => !(s && mirrorIdx.hidden.has(s.id) && s.id !== currentId);
        if (ws) {
          members = (ws.sessionIds ?? []).map((id) => byId[id]).filter(visible).filter(keepMember);
        } else {
          const accounted = new Set();
          for (const w of items) for (const id of (w.sessionIds ?? [])) accounted.add(id);
          members = ids.map((id) => byId[id])
            .filter((s) => s && !accounted.has(s.id) && visible(s) && keepMember(s))
            .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
        }
        const placeholders = [];
        const leading = [];
        const rest = [];
        for (const s of members) {
          if (s.blank) placeholders.push(s);
          else if (pinned.has(s.id)) leading.push(s);
          else rest.push(s);
        }
        // 侧栏实测顺序=最近活动倒序（新→旧），分区：blank 占位最前→pinned→普通，各段内按 recency
        const byRecency = (a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0);
        leading.sort(byRecency);
        rest.sort(byRecency);
        members = [...placeholders, ...leading, ...rest];
        rows = members.map((s) => {
          const st = statuses && statuses.get ? statuses.get(s.id) : null;
          const running = st ? st.running === true : s.running === true;
          const ownState = stateOf(st, running);
          // 并排组内有任一会话运行中 → 行首转圈（自身 warning 优先保留黄点）。
          const status = ownState !== 'warning' && groupHasRunning(s.id) ? 'ongoing' : ownState;
          return {
            key: s.id,
            main: s.blank ? t('session.new') : (s.displayTitle || s.title || '').trim() || t('session.untitled'),
            sub: '',
            current: s.id === currentId,
            live: running,
            status,
            time: timeLabel(s.updatedAt, now),
            // 主会话若名下还有被并排的子会话：画徽标（数量含主会话自身）。
            mirrorCount: mirrorIdx.counts.has(s.id) ? mirrorIdx.counts.get(s.id).size + 1 : 0,
            onSelect: () => openSession(ctx, s.id),
            tintSessionId: s.id,
            tint: tintEnabled ? (tintMap[s.id] || null) : null,
            tintEnabled,
          };
        });
      } else {
        // 回落：host 半 face.map()（结构 {workspaces:[{id,title,path,sessionIds}],sessions:[...]}）
        const fallbackWsId = targetWsId ?? findWorkspaceIdOfSession(data, currentId);
        targetWsId = fallbackWsId ?? null;
        const ws = (data?.workspaces ?? []).find((w) => w.id === fallbackWsId);
        const inWs = new Set(ws?.sessionIds ?? []);
        rows = (data?.sessions ?? [])
          .filter((s) => s.id && inWs.has(s.id) && !(mirrorIdx.hidden.has(s.id) && s.id !== currentId))
          .map((s) => ({
            key: s.id,
            main: s.title || basename(s.cwd) || s.id.slice(0, 8),
            sub: s.cwd || '',
            current: s.id === currentId,
            live: s.live === true,
            status: groupHasRunning(s.id) ? 'ongoing' : stateOf(null, s.live === true),
            time: timeLabel(s.updatedAt, now),
            mirrorCount: mirrorIdx.counts.has(s.id) ? mirrorIdx.counts.get(s.id).size + 1 : 0,
            onSelect: () => openSession(ctx, s.id),
            tintSessionId: s.id,
            tint: tintEnabled ? (tintMap[s.id] || null) : null,
            tintEnabled,
          }));
        loading = !data && store.loading;
      }
      return { rows, loading, wsId: targetWsId };
    }
    function qvContentText(content) {
      if (typeof content === 'string') return content;
      if (!Array.isArray(content)) return '';
      let out = '';
      for (const b of content) {
        if (!b) continue;
        if (typeof b === 'string') { out += b; continue; }
        if (b.type === 'text' && typeof b.text === 'string') out += b.text;
      }
      return out;
    }
    const inputActionsMap = new Map(),
      // 跨包显式钩子（方案 C）：nav 包的 navReplaceComposerText 要读这个表，
      // 但它归 search 包，各包 factory 不共享作用域 —— 统一挂到 window。
      _inputActionsHookReady = (() => { try { window.__dshCockpitInputActions = inputActionsMap; } catch (_) { /* 非浏览器环境 */ } })();
    function stashInputActions(sessionId, inputActions) {
      if (!sessionId || !inputActions || typeof inputActions.insertText !== 'function') return undefined;
      inputActionsMap.set(sessionId, inputActions);
      return () => {
        if (inputActionsMap.get(sessionId) === inputActions) inputActionsMap.delete(sessionId);
      };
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
    // ---------- 侧栏收起清轨（DOM 级，不走 slot） ----------
    // 搬自独立插件 dsh-rail-zero 0.1.0：宿主在 Windows/Linux 收起侧栏后仍留一条
    // 56px 空轨道，这里只把 frame 的 grid-template-columns 首段改成 0px（右列不动）。
    // React 重渲染会重建内联样式，故每次 body 变动都重新应用；0px 短路防自激。
    // 运行时标识一律用 dsh-cockpit 前缀，避免与用户仍装着的旧包撞节点；
    // 检测到旧包在场则整体让位（不建第二个入口、不碰同一列样式）。
    const RAIL = {
      frameSel: '[data-sidebar-collapsed]',
      qolSel: '.astb-sidebar-toggle',
      btnId: `${NS}-rail-btn`,
      legacyBtnId: 'dsh-rail-zero-btn',
      legacySentinel: '__DSH_RAIL_ZERO_ACTIVE__',
      legacyCss: 'style[data-plugin-css="dsh-rail-zero/btn"]',
      onClass: `${NS}-rail-on`,
      narrowClass: `${NS}-rail-narrow`,
      spacingClass: `${NS}-rail-spacing`,
      // 只认「工作区/会话主标题栏」这个专属锚点：会话菜单/运行中动效在右侧工具区也用
      // .dsh-cockpit-titlebar，关掉「标题栏导航」后主容器不渲染、右侧容器还在，若用泛用 class
      // 会把兜底按钮 prepend 到会话标题右侧。用专属 class 时此处回落左上角 fixed 浮块。
      titlebarSel: `.${NS}-titlebar-main`,
      flyId: `${NS}-rail-flyout`,
      flyWidth: 260,
      flyOpenDelay: 120,
      flyCloseDelay: 200,
      // 工作区行图标：与 React 版 IconFolder / IconFolderOpen 同一套 primitives path，
      // 浮层是 DOM 拼的，拿不到 React 组件，只能存成内联字符串。
      folderSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke-width="1" aria-hidden="true"><path d="M1.50439 3.11059C1.50439 2.55831 1.95211 2.1106 2.50439 2.1106H5.43389C5.67773 2.1106 5.91318 2.19969 6.09593 2.36113L7.71649 3.79265C7.89924 3.95409 8.1347 4.04319 8.3785 4.04319H13.4958C14.0481 4.04319 14.4958 4.4909 14.4958 5.04319V12.8894C14.4958 13.4417 14.0481 13.8894 13.4958 13.8894H2.50439C1.95211 13.8894 1.50439 13.4417 1.50439 12.8894V4.04319V3.11059Z" stroke="currentColor"></path></svg>',
      folderOpenSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16" fill="none" aria-hidden="true"><path d="M2.55912 7.93683C2.67584 7.49906 3.0723 7.19446 3.52536 7.19446H13.6491C14.3061 7.19446 14.7846 7.81725 14.6153 8.45209L13.4411 12.856C13.3244 13.2938 12.9279 13.5984 12.4748 13.5984H2.35113C1.69411 13.5984 1.21562 12.9756 1.38489 12.3407L2.55912 7.93683Z" fill="currentColor" opacity="0.16"></path><path d="M13.6491 6.69446C14.6346 6.69453 15.3522 7.62895 15.0983 8.58118L13.9245 12.9845C13.7494 13.6412 13.1539 14.0988 12.4743 14.0988H2.35126C1.36574 14.0988 0.648153 13.1643 0.902044 12.212L2.07587 7.80774C2.25102 7.15128 2.84567 6.69455 3.52509 6.69446H13.6491ZM3.52509 7.69446C3.29865 7.69455 3.10004 7.84674 3.04169 8.06555L1.86786 12.4698C1.78345 12.7872 2.02285 13.0988 2.35126 13.0988H12.4743C12.7007 13.0988 12.8992 12.9463 12.9577 12.7277L14.1325 8.32336C14.2171 8.00598 13.9776 7.69453 13.6491 7.69446H3.52509Z" fill="currentColor"></path><path d="M4.7666 1.90137C5.13227 1.90144 5.48571 2.03525 5.75977 2.27734L7.27246 3.61328C7.36379 3.69382 7.48174 3.73828 7.60352 3.73828H12.3994C13.2276 3.73841 13.8993 4.41005 13.8994 5.23828V6.7168C13.8183 6.70327 13.735 6.69436 13.6494 6.69434H12.8994V5.23828C12.8993 4.96233 12.6754 4.73841 12.3994 4.73828H7.60352C7.23781 4.73828 6.88446 4.60438 6.61035 4.3623L5.09766 3.02637C5.00636 2.94576 4.88838 2.90144 4.7666 2.90137H2.0498C1.77366 2.90137 1.5498 3.12523 1.5498 3.40137V9.78223L0.902344 12.2119C0.648452 13.1642 1.36604 14.0986 2.35156 14.0986H2.0498C1.2214 14.0986 0.549838 13.427 0.549805 12.5986V3.40137C0.549805 2.57294 1.22138 1.90137 2.0498 1.90137H4.7666Z" fill="currentColor"></path></svg>',
      // 宿主官方侧栏展开图标（primitives / panel-left-outline, regular，16px 描边），与左侧栏同款。
      iconSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none" stroke-width="1" aria-hidden="true"><path d="M13.5 1.5H2.5C1.94772 1.5 1.5 1.94772 1.5 2.5V13.5C1.5 14.0523 1.94772 14.5 2.5 14.5H13.5C14.0523 14.5 14.5 14.0523 14.5 13.5V2.5C14.5 1.94772 14.0523 1.5 13.5 1.5Z" stroke="currentColor"></path><path d="M5.5 1.5V14.5" stroke="currentColor"></path></svg>',
    };
    let railState = null;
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
    // nav 独立装时 theme 的 refreshFlyoutContrast 不在场；浮层调用点有 try/catch，这里给 no-op 兜底。
    function refreshFlyoutContrast() {}
    // nav 专用收起态悬浮浮层启动器：只负责 hover 唤出与浮层生命周期，
    // 不碰轨道外观（清轨/收窄仍由 rail 包负责），两包可独立安装互不干扰。
    function installNavFlyout(ctx, sources) {
      if (railState) return;
      if (railLegacyPresent()) {
        console.log(LOG, 'nav: legacy dsh-rail-zero active, stand down');
        return;
      }
      const state = {
        ctx,
        sources: sources || {},
        btn: null,
        originals: new Map(),
        onDomReady: null,
        onResize: null,
        onDocDown: null,
        onKey: null,
        unsubs: [],
        flyEl: null,
        flyOpen: false,
        flyOpenTimer: 0,
        flyCloseTimer: 0,
        hostEl: null,
        hostBinds: [],
      };
      railState = state;
      const refresh = () => {
        if (railState === state && state.flyOpen) railFlyRender(state);
      };
      const sync = () => {
        if (railState !== state) return;
        const master = readBoolPref(PREF_KEYS.railNav, true);
        const flyOn = master && readBoolPref(PREF_KEYS.railFlyout, railFlyoutDefault());
        const el = document.querySelector(RAIL.frameSel);
        const legacy = railLegacyPresent();
        if (!flyOn || !el || legacy) {
          railFlyClose(state);
          railBindHostToggle(state, false);
          return;
        }
        railBindHostToggle(state, true);
        if (state.flyOpen) railFlyPosition(state);
      };
      const onDocDown = (e) => {
        const st = railState;
        if (!st || !st.flyOpen) return;
        const target = e.target;
        if (st.flyEl && st.flyEl.contains(target)) return;
        if (tintPanelNode && tintPanelNode.current && tintPanelNode.current.contains(target)) return;
        railFlyClose(st);
      };
      const onKey = (e) => {
        const st = railState;
        if (!st || !st.flyOpen) return;
        if (e.key === 'Escape') railFlyClose(st);
      };
      document.addEventListener('pointerdown', onDocDown, true);
      document.addEventListener('keydown', onKey);
      for (const src of [sources && sources.workspaces, sources && sources.sessions, (() => { try { const u = readService(ctx, 'uiSession'); return u && u.sessionStatus; } catch (_) { return undefined; } })()]) {
        if (src && typeof src.subscribe === 'function') {
          try { state.unsubs.push(src.subscribe(refresh)); } catch (_) { /* ignore */ }
        }
      }
      try { state.unsubs.push(store.subscribe(refresh)); } catch (_) { /* ignore */ }
      try { state.unsubs.push(viewSessionStore.subscribe(refresh)); } catch (_) { /* ignore */ }
      const unsubPref = typeof subscribePref === 'function' ? subscribePref(sync) : (subPref(sync), null);
      const start = () => {
        if (railState !== state) return;
        sync();
      };
      if (document.body) start();
      else {
        state.onDomReady = () => { state.onDomReady = null; start(); };
        document.addEventListener('DOMContentLoaded', state.onDomReady, { once: true });
      }
      // 侧栏展开入口由 React 异步渲染：installNavFlyout 首次执行时该节点可能尚未挂载，
      // railOpenControl() 返回 null → hostEl 绑不上；之后 pref 不变就不再 sync，
      // 浮层便永远唤不出。观察 DOM，节点就绪或被 React 重建时幂等重绑（有 guard 防自激）。
      let hostObserver = null;
      try {
        hostObserver = new MutationObserver(() => {
          if (railState !== state) return;
          if (state.hostEl && state.hostEl.isConnected && state.hostEl === railOpenControl()) return;
          sync();
        });
        hostObserver.observe(document.documentElement, { childList: true, subtree: true });
      } catch (_) { /* ignore */ }
      ctx.effect(() => () => {
        if (railState === state) railState = null;
        try { if (hostObserver) hostObserver.disconnect(); } catch (_) { /* ignore */ }
        if (state.flyOpenTimer) clearTimeout(state.flyOpenTimer);
        if (state.flyCloseTimer) clearTimeout(state.flyCloseTimer);
        document.removeEventListener('pointerdown', onDocDown, true);
        document.removeEventListener('keydown', onKey);
        if (state.onDomReady) document.removeEventListener('DOMContentLoaded', state.onDomReady);
        for (const un of state.unsubs) {
          try { if (typeof un === 'function') un(); } catch (_) { /* ignore */ }
        }
        try { if (typeof unsubPref === 'function') unsubPref(); } catch (_) { /* ignore */ }
        for (const b of state.hostBinds || []) {
          try { b.el.removeEventListener('mouseenter', b.enter); b.el.removeEventListener('mouseleave', b.leave); } catch (_) { /* ignore */ }
        }
        state.hostBinds = [];
        state.hostEl = null;
        railFlyClose(state);
        try { if (state.flyEl) state.flyEl.remove(); } catch (_) { /* ignore */ }
        try { document.getElementById(RAIL.flyId)?.remove(); } catch (_) { /* ignore */ }
        state.flyEl = null;
      }, 'dsh-cockpit-nav: collapsed rail flyout');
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
    // 设置项注册到 core.Sections（suite 聚合页与独立页共用同一份渲染逻辑）。
    // nav tab 的 16 项按原始 3 个 sec 拆成 3 个 Section，每项走 core.Rows 组件原样渲染，
    // 保证「装 suite 行为字节级不变 / 独立装原样展示」。动态状态（tabBarOn/tintStrengthVal 等）
    // 在 Component 内用 usePref 读取，不依赖 suite SettingsPage 的局部 state。
    function NavModeSection({ hidden, 'data-sec-key': secKey }) {
      const tabBarOn = usePref(PREF_KEYS.tabBar, false);
      const tabBarMax = clampNum(usePref(PREF_KEYS.tabBarMax, 30), 1, 100, 30);
      const tabBarMinW = clampNum(usePref(PREF_KEYS.tabBarMinW, 96), 48, 200, 96);
      const tabStyle = usePref(PREF_KEYS.themeTabStyle, 'glass');
      const tabStyleVal = Rows.TAB_STYLE_OPTIONS.some((o) => o.id === tabStyle) ? tabStyle : 'glass';
      return h(Rows.Section, { labelKey: secKey, hidden },
        h(Rows.ToggleRow, {
          titleKey: 'settings.navToggle.title', descKey: 'settings.navToggle.desc',
          prefKey: PREF_KEYS.navEnabled, fallback: true, onToggle: (next) => setNavMaster('nav', next),
        }),
        h(Rows.ToggleRow, {
          titleKey: 'settings.railNav.title', descKey: 'settings.railNav.desc',
          prefKey: PREF_KEYS.railNav, fallback: false, onToggle: (next) => setNavMaster('rail', next),
        }),
        h(Rows.ToggleRow, {
          key: 'set-railflyout', titleKey: 'settings.railFlyout.title', descKey: 'settings.railFlyout.desc',
          prefKey: PREF_KEYS.railFlyout, fallback: document.documentElement.dataset.platform === 'darwin' ? false : true,
        }),
        h(Rows.ToggleRow, {
          titleKey: 'settings.tabBar.title', descKey: 'settings.tabBar.desc',
          prefKey: PREF_KEYS.tabBar, fallback: false, onToggle: (next) => setNavMaster('tab', next),
        }),
        h(Rows.ArNumRow, {
          titleKey: 'settings.tabBarMax.title', descKey: 'settings.tabBarMax.desc',
          value: tabBarMax, min: 1, max: 100, unitKey: 'settings.tabBarMax.unit',
          onCommit: (v) => writePref(PREF_KEYS.tabBarMax, v), disabled: !tabBarOn, child: true,
        }),
        h(Rows.ArNumRow, {
          titleKey: 'settings.tabBarMinW.title', descKey: 'settings.tabBarMinW.desc',
          value: tabBarMinW, min: 48, max: 200, unitKey: 'settings.tabBarMinW.unit',
          onCommit: (v) => writePref(PREF_KEYS.tabBarMinW, v), disabled: !tabBarOn, child: true,
        }),
        h(Rows.TabStyleCards, {
          titleKey: 'settings.tabStyle.title', descKey: 'settings.tabStyle.desc',
          value: tabStyleVal, options: Rows.TAB_STYLE_OPTIONS,
          onChange: (v) => writePref(PREF_KEYS.themeTabStyle, v), disabled: !tabBarOn, child: true,
        }),
      );
    }
    function NavTintSection({ hidden, 'data-sec-key': secKey }) {
      const sessionTintOn = usePref(PREF_KEYS.sessionTint, true);
      const tintStrengthVal = clampNum(usePref(PREF_KEYS.tintStrength, 16), 6, 40, 16);
      const spinStyle = usePref(PREF_KEYS.spinStyle, 'dual');
      const spinStyleVal = Rows.SPIN_STYLE_OPTIONS.some((o) => o.id === spinStyle) ? spinStyle : 'dual';
      return h(Rows.Section, { labelKey: secKey, hidden },
        h(Rows.ToggleRow, {
          titleKey: 'tint.settings.title', descKey: 'tint.settings.desc',
          prefKey: PREF_KEYS.sessionTint, fallback: true,
        }),
        h(Rows.SliderRow, {
          titleKey: 'tint.strength.title', descKey: 'tint.strength.desc',
          stops: [8, 12, 16, 20, 24, 28, 32].map((v) => ({ id: 'a' + v, value: v, labelKey: v + '%' })),
          value: tintStrengthVal, defaultValue: 16, child: true, disabled: !sessionTintOn,
          onChange: (val) => writePref(PREF_KEYS.tintStrength, val),
        }),
        h(Rows.ToggleRow, {
          titleKey: 'tint.glass.title', descKey: 'tint.glass.desc',
          prefKey: PREF_KEYS.tintActiveGlass, fallback: true, disabledBy: PREF_KEYS.sessionTint,
        }),
        h(Rows.ToggleRow, {
          titleKey: 'tint.nav.title', descKey: 'tint.nav.desc',
          prefKey: PREF_KEYS.navTint, fallback: true,
        }),
        h(Rows.SpinStyleRow, {
          titleKey: 'settings.spin.title', descKey: 'settings.spin.desc',
          value: spinStyleVal, options: Rows.SPIN_STYLE_OPTIONS,
          onChange: (v) => writePref(PREF_KEYS.spinStyle, v),
        }),
      );
    }
    function NavArrowsSection({ hidden, 'data-sec-key': secKey }) {
      return h(Rows.Section, { labelKey: secKey, hidden },
        h(Rows.ToggleRow, {
          titleKey: 'settings.navArrows.title', descKey: 'settings.navArrows.desc',
          prefKey: PREF_KEYS.navArrows, fallback: true,
        }),
        h(Rows.ChipMaterialRow, {
          titleKey: 'settings.chip.navArrow', descKey: 'settings.chip.navArrow.desc',
          prefKey: PREF_KEYS.themeNavArrowChip, child: true,
        }),
        h(Rows.ToggleRow, {
          titleKey: 'settings.navHistory.title', descKey: 'settings.navHistory.desc',
          prefKey: PREF_KEYS.navHistory, fallback: true, descClamp: true,
        }),
        h(Rows.ToggleRow, {
          titleKey: 'settings.navKeyHistory.title', descKey: 'settings.navKeyHistory.desc',
          prefKey: PREF_KEYS.navKeyHistory, fallback: true, descClamp: true,
        }),
        h(Rows.SelectRow, {
          titleKey: 'settings.contentAlign.title', descKey: 'settings.contentAlign.desc',
        }),
      );
    }
    function registerNavSections() {
      if (!Sections || typeof Sections.register !== 'function') return;
      Sections.register('nav.sec.mode', {
        tab: 'nav', pkg: 'nav', order: 1, labelKey: 'settings.sec.navMode', Component: NavModeSection,
      });
      Sections.register('nav.sec.tint', {
        tab: 'nav', pkg: 'nav', order: 2, labelKey: 'settings.sec.tint', Component: NavTintSection,
      });
      Sections.register('nav.sec.arrows', {
        tab: 'nav', pkg: 'nav', order: 3, labelKey: 'settings.sec.navArrows', Component: NavArrowsSection,
      });
      // 镜像分身节：原 suite/31.js enhance 硬编码节归位到 nav 包。
      // 行 prefKey/fallback/descClamp/disabledBy/child 与原逐项一致；独立页 tab 与 enhance 共用。
      Sections.register('nav.sec.mirror', {
        tab: ['nav', 'enhance'], pkg: 'nav', order: 6, labelKey: 'settings.sec.mirror',
        rows: [
          { id: 'set-mirror', titleKey: 'mirror.settings.title', descKey: 'mirror.settings.desc', descClamp: true, prefKey: PREF_KEYS.mirrorEnabled, fallback: true },
          { id: 'set-mirror-instant', titleKey: 'mirror.settings.instant.title', descKey: 'mirror.settings.instant.desc', descClamp: true, prefKey: PREF_KEYS.mirrorInstant, fallback: true, disabledBy: PREF_KEYS.mirrorEnabled, child: true },
        ],
      });
    }
    function NavPage() {
      const sections = Rows && typeof Rows.renderSections === 'function'
        ? Rows.renderSections('nav', Sections, Rows)
        : [];
      return h('div', { className: `${NS}-nav-page`, style: { padding: '16px 20px' } },
        h('div', { className: `${NS}-set-group-title`, style: { fontWeight: 600, marginBottom: 10 } }, pageTitle()),
        sections,
      );
    }

    // 子包认领 head slot：优先用 core 的幂等 API（globalThis Set 去重），
    // 旧 core 无此 API 时退回直接调 thunk（过渡态兼容）。
    function claimSlot(ctx, id, registerThunk, owner) {
      try {
        const core = window.__dshCockpitCore;
        if (core && typeof core.claimHeadSlot === 'function') {
          return core.claimHeadSlot(ctx, id, registerThunk, owner);
        }
      } catch (_) { /* ignore */ }
      try { registerThunk(); return true; }
      catch (e) { console.warn(LOG, 'claimSlot fallback failed:', id, e && e.message ? e.message : e); return false; }
    }

    // 跨包 provider 注册（方案 C）：WorkspaceMenu / 下拉菜单从 window 读 TintPicker。
    // 独立装 nav 时由这里提供；装 suite 时 suite/tail.js:6 仍会注册它自己的那份
    // （同一组件名、同值覆盖幂等），且 suite 后求值 → 最终指向 suite 的闭包，行为不变。
    try {
      if (typeof window !== 'undefined') {
        if (typeof TintPicker === 'function') window.__dshCockpitTintPickerComp = TintPicker;
        window.dispatchEvent(new Event('dsh-cockpit:providers'));
      }
    } catch (e) { console.warn(LOG, 'tint provider register failed', e); }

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

    // 独立安装时的 3 个 head slot（照 suite/features/40.js registerSlots 前 3 项）。
    // 装 suite 时由 40.js 统一注册，这里让位不调用；本轮调用点仍在让位检查之后。
    // 依赖符号：ctx/face/sources/sessionId/useSessionStatus/inputActions 均在 factory 作用域可用。
    // 标题栏工作区名要拿到数据：照 suite/40.js:2091-2101 抓官方 sessions/workspaces list，
    // 拿不到再回落 host 半 face.map()（store.load(face)）。sources 空对象会让工作区名渲染不出来。
    function registerNavHeadSlots(ctx) {
      const sources = {};
      const grab = (name) => {
        try {
          const svc = ctx.get ? ctx.get(name) : ctx[name];
          if (svc && svc.list && typeof svc.list.getSnapshot === 'function') sources[name] = svc.list;
        } catch (_) { /* 未注入跳过 */ }
      };
      grab('sessions');
      grab('workspaces');
      // 官方 store 拿不到才首次拉 host 半（照 suite/40.js:2182）。face 惰性补：
      // bindCore 时 core 的 state sync 可能尚未挂好，这里再取一次最新值。
      if (!sources.sessions || !sources.workspaces) {
        try {
          const core = window.__dshCockpitCore;
          face = (core && core.face) || window.__dshCockpitCoreFace || face;
          if (face) store.load(face);
        } catch (_) { /* ignore */ }
      }
      // 1. 会话标题左侧：文件夹图标 → 工作区下拉
      try {
        claimSlot(ctx, `${NS}-workspace-menu`, () => {
          const dispose = ctx.slots.inject('conversation.header.leading', () =>
            ctx.slots.register(
              { name: 'conversation.header.leading', id: `${NS}-workspace-menu` },
              (props) => h(WorkspaceMenu, { ctx, face, sources, ...(props ?? {}) }),
            ),
          );
          ctx.effect(() => dispose, 'dsh-cockpit-nav: workspace menu slot');
        }, 'nav');
      } catch (e) { console.warn(LOG, 'workspace menu slot failed', e); }
      // 2. 会话标题尾部第一个：... 图标 → 本工作区会话下拉
      try {
        claimSlot(ctx, `${NS}-session-menu`, () => {
          const dispose = ctx.slots.inject('conversation.session.header.actions', () =>
            ctx.slots.register(
              {
                name: 'conversation.session.header.actions',
                id: `${NS}-session-menu`,
                order: -1,
                inject: (sessionId) => ({ sessionId }),
              },
              (props) => h(SessionMenu, {
                ctx,
                face,
                sources,
                sessionId: props && props.sessionId,
                useSessionStatus: props && props.useSessionStatus,
                inputActions: props && props.inputActions,
              }),
            ),
          );
          ctx.effect(() => dispose, 'dsh-cockpit-nav: session menu slot');
        }, 'nav');
      } catch (e) { console.warn(LOG, 'session menu slot failed', e); }
      // 2b. 标题栏次要项收起：「智能体团队 / 标准模式」→ 竖向下拉按钮
      try {
        claimSlot(ctx, `${NS}-header-extras`, () => {
          const dispose = ctx.slots.inject('conversation.session.header.actions', () =>
            ctx.slots.register(
              {
                name: 'conversation.session.header.actions',
                id: `${NS}-header-extras`,
                order: 0,
                label: 'Cockpit header extras',
              },
              () => h(HeaderExtras, { ctx }),
            ),
          );
          ctx.effect(() => dispose, 'dsh-cockpit-nav: header extras slot');
        }, 'nav');
      } catch (e) { console.warn(LOG, 'header extras slot failed', e); }
      // 3. 会话底色：会话标题右侧水滴标记（照 suite/features/40.js:341-376）
      // 装 suite 时由 40.js 注册；此处 claimSlot + 让位检查确保不重复。
      try {
        claimSlot(ctx, `${NS}-tint-marker`, () => {
          const dispose = ctx.slots.inject('sidebar.session.row.trailing', () =>
            ctx.slots.register(
              { name: 'sidebar.session.row.trailing', id: `${NS}-tint-marker`, order: 50 },
              (props) => h(SidebarTintMarker, { sessionId: props && props.sessionId }),
            ),
          );
          ctx.effect(() => dispose, 'dsh-cockpit-nav: sidebar tint marker slot');
        }, 'nav');
      } catch (e) { console.warn(LOG, 'sidebar tint marker slot failed', e); }
      // 4. 悬停水滴（侧栏工作区会话行操作区）
      try {
        claimSlot(ctx, `${NS}-tint-hover-droplet`, () => {
          const dispose = ctx.slots.inject('sidebar.workspaces.session.row.action', () =>
            ctx.slots.register(
              { name: 'sidebar.workspaces.session.row.action', id: `${NS}-tint-hover-droplet`, order: 900 },
              (props) => h(SidebarTintHoverDroplet, { sessionId: props && props.sessionId }),
            ),
          );
          ctx.effect(() => dispose, 'dsh-cockpit-nav: sidebar tint hover droplet slot');
        }, 'nav');
      } catch (e) { console.warn(LOG, 'sidebar tint hover droplet slot failed', e); }
      // 5. 侧栏会话右键菜单「设置底色」
      try {
        claimSlot(ctx, `${NS}-tint-set`, () => {
          const dispose = ctx.slots.inject('sidebar.workspaces.session.menu.item', () =>
            ctx.slots.register(
              { name: 'sidebar.workspaces.session.menu.item', id: `${NS}-tint-set`, order: 500 },
              (props) => h(SidebarTintMenuItem, {
                sessionId: props && props.sessionId,
                useMenuOpenState: props && props.useMenuOpenState,
                menuOpenState: props && props.menuOpenState,
              }),
            ),
          );
          ctx.effect(() => dispose, 'dsh-cockpit-nav: sidebar tint menu item slot');
        }, 'nav');
      } catch (e) { console.warn(LOG, 'sidebar tint menu item slot failed', e); }
    }

    function register(ctx) {
      // 先注册设置项数据（无条件，装 suite 时也注册，为聚合页共用渲染铺路）。
      registerNavSections();
      // 聚合包在场就让位（聚合包 features/40.js 已装配全部 nav）
      // 判据优先读 boot payload：__DSH_BOOT__.entries 在客户端启动时就列全已安装插件，
      // 与 bundle 加载顺序无关（子包 apply 常早于 suite 的 bundle 求值，只读全局标志会漏判）。
      const suiteInstalled = () => {
        try {
          const l = window.__DSH_BOOT__ && window.__DSH_BOOT__.entries;
          if (Array.isArray(l) && l.some((e) => e === 'dsh-cockpit-suite' || (e && e.id === 'dsh-cockpit-suite'))) return true;
        } catch (_) { /* ignore */ }
        return !!window.__dshCockpitSuitePresent;
      };
      try {
        // 只用 boot entries / suitePresent 判聚合包在场。core 也提供 cockpitExtensions service，
        // 用它当判据会在「独立装 core+nav」时误判 suite 在场，导致跳过全部导航 slot 注册。
        if (suiteInstalled()) {
          console.info(LOG, '聚合包已提供导航装配，跳过独立注册');
          return;
        }
      } catch (e) { /* 独立安装，继续 */ }
      startNavSyncs(ctx);
      registerNavHeadSlots(ctx);
      // 收起态悬浮浮层（工作区/会话快切）：从 rail 物理搬入 nav，独立装 nav 时生效。
      try {
        const flySources = {};
        const grabFly = (name) => {
          try {
            const svc = ctx.get ? ctx.get(name) : ctx[name];
            if (svc && svc.list && typeof svc.list.getSnapshot === 'function') flySources[name] = svc.list;
          } catch (_) { /* 未注入跳过 */ }
        };
        grabFly('sessions');
        grabFly('workspaces');
        installNavFlyout(ctx, flySources);
      } catch (e) {
        console.warn(LOG, 'flyout: setup failed:', e && e.message ? e.message : e);
      }
      // 标签页分组（SessionTabBar）：独立装 nav 时也要可用。sources 用 {} 空对象
      // （如 40.js:2091），组件内 useSourceSnapshot(undefined) 走 store 兜底。
      // installSessionTabBar 是纯 DOM 注入（不占 slot），颜色钩子调用点全在 try/catch 内。
      try {
        const tabSources = {};
        const grabTab = (name) => {
          try {
            const svc = ctx.get ? ctx.get(name) : ctx[name];
            if (svc && svc.list && typeof svc.list.getSnapshot === 'function') tabSources[name] = svc.list;
          } catch (_) { /* 未注入跳过 */ }
        };
        grabTab('sessions');
        grabTab('workspaces');
        installSessionTabBar(ctx, tabSources);
      } catch (e) {
        console.warn(LOG, 'tabbar: setup failed:', e && e.message ? e.message : e);
      }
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
