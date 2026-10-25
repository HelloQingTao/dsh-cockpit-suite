/**
 * dsh-cockpit — Client half（Web UI 半）。
 *
 * 四个 slot 挂点（全部 replaceRisk:none，0.2.1-rc.2 实测）：
 *   1. conversation.header.leading          — 会话标题左侧的「文件夹」图标，下拉切换工作区
 *   2. conversation.session.header.actions  — 会话标题尾部第一个「...」图标，下拉切换会话
 *   3. conversation.input.dock              — 右上角任务胶囊（fixed 定位，session scope 自动注入 useProjection 读 todos 投影）
 *   4. settings.section                     — 设置页：两个功能各自的启停开关
 *
 * 数据与动作：
 *   - 工作区/会话清单：优先官方 client store（ctx.get('workspaces').list /
 *     ctx.get('sessions').list，与侧栏同源：items 顺序=侧栏排序、会话标题与
 *     pinned/运行态一致、retainedBy.mainView 判定当前会话）；store 不可用时
 *     回落 face.map()（host 半 workspaceRegistry/sessionQuery 供数）。
 *   - 切换动作：readService(ctx,'uiWorkspace').openWorkspace(id) / openSession(id)
 *     （idea-bridge client.js:748 已实证的官方调用路径）。
 *   - 开关与胶囊形态记忆走 localStorage（prefs），改动即时生效：组件订阅 prefs，
 *     关闭时 render null，slot 注册保持常驻（零刷新启停）。
 *
 * 关键约束（全部来自冻结契约/踩坑记录）：
 * - 只依赖 factory 的 require('react')，不 require 任何 @deepseek-ai/* 包。
 * - typert spec：同一 invocation 里每个参数的 wire 字段名必须互不相同；字段缺失会让
 *   整条插件在 $mount 时被 validateContribution 判失败（web boot: entry did not activate）。
 * - map 是零参数方法，宿主半的 map() 也不接受位置参数。
 */

window.__ModuleLoader__.load({
  id: 'dsh-cockpit',
  factory(require) {
    const React = require('react');
    const { createElement: h, useState, useEffect, useRef, useCallback } = React;

    const NS = 'dsh-cockpit';
    const SERVICE = 'CockpitService';
    const LOG = `[${NS}]`;

    // ---------- i18n（zh/en 双语文案表） ----------

    const STRINGS = {
      en: {
        'settings.nav': 'Cockpit',
        'settings.title': 'Cockpit',
        'settings.subtitle': 'Quick workspace/session switching beside the session title, plus the task capsule.',
        'settings.navToggle.title': 'Title-bar navigation',
        'settings.navToggle.desc': 'Folder icon to switch workspace, “...” icon to switch session, beside the session title.',
        'settings.capsuleToggle.title': 'Task capsule',
        'settings.capsuleToggle.desc': 'Top-right floating capsule showing plan progress while tasks run.',
        'capsule.title': 'Plan',
        'capsule.expand': 'Expand task capsule',
        'capsule.collapse': 'Collapse task capsule',
        'capsule.allDone': 'All tasks done',
        'capsule.noActive': 'Tasks waiting',
        'menu.workspace.title': 'Switch workspace',
        'menu.session.title': 'Switch session',
        'menu.empty': 'Nothing here yet',
        'menu.loading': 'Loading…',
        'state.live': 'live',
        'state.current': 'Current',
        'session.new': 'New session',
        'session.untitled': 'Untitled',
        'workspace.default': 'Default workspace',
      },
      zh: {
        'settings.nav': 'Cockpit',
        'settings.title': 'Cockpit',
        'settings.subtitle': '会话标题旁的工作区/会话快切导航，以及任务进行中的右上角胶囊。',
        'settings.navToggle.title': '标题栏导航',
        'settings.navToggle.desc': '会话名称左侧的文件夹图标切换工作区，尾部“...”图标切换会话。',
        'settings.capsuleToggle.title': '任务胶囊',
        'settings.capsuleToggle.desc': '任务进行中在右上角显示 todo 进度胶囊。',
        'capsule.title': '任务清单',
        'capsule.expand': '展开任务胶囊',
        'capsule.collapse': '收起任务胶囊',
        'capsule.allDone': '全部完成',
        'capsule.noActive': '任务待开始',
        'menu.workspace.title': '切换工作区',
        'menu.session.title': '切换会话',
        'menu.empty': '这里还没有内容',
        'menu.loading': '加载中…',
        'state.live': '进行中',
        'state.current': '当前',
        'session.new': '新会话',
        'session.untitled': '未命名',
        'workspace.default': '默认工作区',
      },
    };

    function t(key) {
      const lang =
        typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('zh') ? 'zh' : 'en';
      return STRINGS[lang][key] ?? STRINGS.en[key] ?? key;
    }

    // ---------- Typert Remote 契约（与宿主半 CockpitService 对名） ----------

    const jsonCodec = (sym) => ({ mode: 'strict', typeSymbol: sym, create: () => ({}) });

    const typertSpec = {
      package: NS,
      methods: {
        [`${NS}/map`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [],
          result: { mode: 'strict', typeSymbol: `${NS}#map:result`, create: () => ({}) },
        },
      },
    };

    const TYPERT_REMOTE = {
      package: NS,
      descriptors: Object.entries(typertSpec.methods).map(([endpoint, definition]) => {
        const sep = endpoint.indexOf('/');
        return {
          ...definition,
          id: `${NS}#${endpoint}`,
          namespace: endpoint.slice(0, sep),
          method: endpoint.slice(sep + 1),
          parameters: definition.parameters.map((p) => ({ ...p, wire: p.wire ?? p.name })),
        };
      }),
    };

    // ---------- readService / 动作 ----------

    function readService(ctx, name) {
      try {
        const svc = ctx?.get?.(name);
        if (svc) return svc;
      } catch {
        // 未注入时 ctx.get 可能抛错，落到属性读
      }
      try {
        return ctx?.[name];
      } catch {
        return undefined;
      }
    }

    function openWorkspace(ctx, workspaceId) {
      const ui = readService(ctx, 'uiWorkspace');
      if (ui && typeof ui.openWorkspace === 'function') {
        return Promise.resolve(ui.openWorkspace(workspaceId)).catch((e) =>
          console.warn(LOG, 'openWorkspace failed:', e?.message ?? e),
        );
      }
      console.warn(LOG, 'uiWorkspace.openWorkspace unavailable');
      return Promise.resolve();
    }

    function openSession(ctx, sessionId) {
      const ui = readService(ctx, 'uiWorkspace');
      if (ui && typeof ui.openSession === 'function') {
        return Promise.resolve(ui.openSession(sessionId)).catch((e) =>
          console.warn(LOG, 'openSession failed:', e?.message ?? e),
        );
      }
      console.warn(LOG, 'uiWorkspace.openSession unavailable');
      return Promise.resolve();
    }

    // ---------- prefs（localStorage + 订阅，即时生效） ----------

    const PREF_KEYS = {
      navEnabled: `${NS}.navEnabled`,
      capsuleEnabled: `${NS}.capsuleEnabled`,
      capsuleVariant: `${NS}.capsuleVariant`,
    };

    const prefListeners = new Set();

    function readPref(key, fallback) {
      try {
        const raw = localStorage.getItem(key);
        if (raw === null) return fallback;
        return JSON.parse(raw);
      } catch {
        return fallback;
      }
    }

    function writePref(key, value) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch {
        // 隐私模式等场景写不进就算了，本次会话内仍生效
      }
      for (const fn of prefListeners) fn();
    }

    function usePref(key, fallback) {
      const [value, setValue] = useState(() => readPref(key, fallback));
      useEffect(() => {
        const notify = () => setValue(readPref(key, fallback));
        prefListeners.add(notify);
        notify();
        return () => prefListeners.delete(notify);
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [key]);
      return value;
    }

    // ---------- 数据 store（face.map() 供数） ----------

    const store = {
      data: null,
      loading: false,
      listeners: new Set(),
      subscribe(fn) {
        store.listeners.add(fn);
        return () => store.listeners.delete(fn);
      },
      notify() {
        for (const fn of store.listeners) fn();
      },
      async load(face) {
        if (store.loading) return;
        if (!face || typeof face.map !== 'function') {
          console.warn(LOG, 'face unavailable:', typeof face, face && Object.keys(face).slice(0, 8));
          return;
        }
        store.loading = true;
        store.notify();
        try {
          const res = await face.map();
          const inner = res && typeof res === 'object' && 'ok' in res && 'value' in res ? res.value : res;
          if (!inner || inner.ok !== true) console.warn(LOG, 'map() returned not-ok:', inner?.reason);
          store.data = inner && inner.ok ? inner : { ok: false, workspaces: [], sessions: null, reason: inner?.reason };
        } catch (e) {
          console.warn(LOG, 'map failed:', e?.message ?? e);
          store.data = { ok: false, workspaces: [], sessions: null, reason: e?.message ?? String(e) };
        } finally {
          store.loading = false;
          store.notify();
        }
      },
    };

    function useStoreData() {
      const [data, setData] = useState(() => store.data);
      useEffect(() => store.subscribe(() => setData(store.data)), []);
      return data;
    }

    /** 订阅官方 client store（getSnapshot/subscribe 形态，如 sessions.list / workspaces.list）。 */
    function useSourceSnapshot(source) {
      const [snap, setSnap] = useState(() =>
        source && typeof source.getSnapshot === 'function' ? source.getSnapshot() : null,
      );
      useEffect(() => {
        if (!source || typeof source.getSnapshot !== 'function') return undefined;
        setSnap(source.getSnapshot());
        if (typeof source.subscribe !== 'function') return undefined;
        return source.subscribe(() => setSnap(source.getSnapshot()));
      }, [source]);
      return snap;
    }

    /** 官方同款（dsh-client-ui-conversation client.js:867/974）：主视图正显示的会话 = retainedBy.mainView > 0。 */
    function mainViewSessionId(snap) {
      const byId = snap && typeof snap === 'object' ? snap.byId : null;
      if (!byId) return null;
      for (const row of Object.values(byId)) {
        if (row && (row.retainedBy?.mainView ?? 0) > 0) return row.id;
      }
      return null;
    }

    /** 会话 id → 所属工作区 id（workspace item 字段 workspaceId，face.map 回落结构是 id）。 */
    function owningWorkspaceId(items, sessionId) {
      if (!sessionId) return null;
      const hit = (items ?? []).find((w) => Array.isArray(w.sessionIds) && w.sessionIds.includes(sessionId));
      return hit ? hit.workspaceId ?? hit.id : null;
    }

    /** 官方同款（dsh-client-ui-workspace client.js:1694 recentWorkspace）：blank/未知会话归属最近使用的工作区。 */
    function recentWorkspaceIdOf(items, byId) {
      let best = null;
      let bestAt = -Infinity;
      for (const w of items ?? []) {
        let at = Date.parse(w.createdAt) || 0;
        for (const id of w.sessionIds ?? []) {
          const row = byId?.[id];
          const u = row?.updatedAt ? Date.parse(row.updatedAt) : NaN;
          if (!Number.isNaN(u) && u > at) at = u;
        }
        if (at > bestAt) {
          bestAt = at;
          best = w.workspaceId ?? w.id ?? null;
        }
      }
      return best;
    }

    // ---------- 样式（一次性注入） ----------

    const STYLE_TEXT = `
.${NS}-iconbtn{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border:none;background:transparent;border-radius:var(--dsw-radius-sm,6px);color:var(--dsw-alias-label-tertiary,#9b9ba3);cursor:pointer;padding:0;}
/* slot 容器 display:contents 透到 headerActions flex 流，order:-1 让 ... 紧跟会话名称、排在官方按钮前 */
[class*="headerActions"] span:has(> .${NS}-iconbtn){order:-1;}
.${NS}-iconbtn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));color:var(--dsw-alias-label-secondary,#c9c9cf);}
.${NS}-iconbtn:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:-2px;}
.${NS}-pop{position:fixed;z-index:1100;min-width:260px;max-width:360px;background:linear-gradient(rgba(26,24,30,.94),rgba(26,24,30,.94)),var(--dsw-specific-menu,rgba(30,30,34,.98));backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);--dsw-elevation-stroke-color:var(--dsw-alias-border-l1,rgba(255,255,255,.1));box-shadow:var(--dsw-elevation-prominent,0 10px 32px rgba(0,0,0,.28)),0 0 0 .5px rgba(255,255,255,.14);border:0;border-radius:16px;color:var(--dsw-alias-label-secondary,#c9c9cf);padding:4px;font-size:13px;line-height:18px;}
.${NS}-pop-title{padding:6px 10px 4px;font-size:var(--dsw-font-xxs-12,12px);color:var(--dsw-alias-label-tertiary,#9b9ba3);user-select:none;}
.${NS}-pop-list{max-height:352px;overflow-y:auto;display:flex;flex-direction:column;gap:1px;padding:0 2px;}
.${NS}-row{display:flex;align-items:center;gap:6px;width:100%;min-height:34px;border:none;background:transparent;color:var(--dsw-alias-label-secondary,#c9c9cf);text-align:left;padding:6px 8px;border-radius:var(--dsw-radius-md,8px);cursor:pointer;font-size:13px;font-family:inherit;}
.${NS}-row:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-row:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:-2px;}
.${NS}-row-main{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary,#ececf0);font-size:13px;line-height:18px;}
.${NS}-row-sub{font-size:var(--dsw-font-xxs-12,12px);color:var(--dsw-alias-label-tertiary,#9b9ba3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.${NS}-row-text{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px;}
.${NS}-check{flex:none;width:14px;height:14px;color:var(--dsw-alias-state-business-primary,#5b8cff);}
.${NS}-dot{flex:none;width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-state-success-primary,#3fb96a);}
.${NS}-dot-idle{background:var(--dsw-alias-label-tertiary,#9b9ba3);opacity:.5;}
.${NS}-empty{padding:14px 10px;text-align:center;color:var(--dsw-alias-label-tertiary,#9b9ba3);font-size:var(--dsw-font-xxs-12,12px);}
/* 胶囊（fixed 贴视口右上角；top 由 qol 页签栏探测动态写入 --ck-top） */
.${NS}-capsule-wrap{position:fixed;top:var(--ck-top,14px);right:16px;z-index:30;pointer-events:none;}
.${NS}-capsule{pointer-events:auto;display:inline-flex;align-items:center;max-height:34px;border-radius:var(--dsw-radius-lg,12px);border:.5px solid var(--dsw-alias-border-l1,rgba(255,255,255,.08));background:linear-gradient(rgba(26,24,30,.94),rgba(26,24,30,.94)),var(--dsw-specific-menu,rgba(30,30,34,.98));backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);--dsw-elevation-stroke-color:var(--dsw-alias-border-l1,rgba(255,255,255,.1));box-shadow:var(--dsw-elevation-prominent,0 6px 20px rgba(0,0,0,.22));color:var(--dsw-alias-label-secondary,#c9c9cf);transition:border-radius .3s,background .3s,box-shadow .3s;}
.${NS}-capsule-mini{display:inline-flex;align-items:center;gap:8px;padding:0 12px;height:32px;max-width:320px;font-size:var(--dsw-font-xxs-12,12px);font-weight:500;cursor:pointer;}
.${NS}-capsule-panel{display:flex;flex-direction:column;width:320px;max-height:min(64dvh,32rem);border-radius:var(--dsw-radius-lg,12px);padding:12px;gap:8px;overflow-y:auto;}
.${NS}-capsule-section{border-radius:var(--dsw-radius-md,8px);padding:4px;}
.${NS}-capsule-count{font-variant-numeric:tabular-nums;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:var(--dsw-font-xxs-12,12px);color:var(--dsw-alias-label-secondary,#c9c9cf);background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.14));border-radius:999px;padding:1px 7px;}
.${NS}-capsule-mini-text{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:var(--dsw-font-xxs-12,12px);font-weight:500;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-capsule-dot{flex:none;width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-label-tertiary,#9b9ba3);opacity:.55;}
.${NS}-capsule-dot-live{background:var(--dsw-alias-state-business-primary,#4f8cff);opacity:1;box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-state-business-primary,#4f8cff) 22%,transparent);}
.${NS}-capsule-dot-done{background:var(--dsw-alias-state-success-primary,#34c77b);opacity:1;}
.${NS}-capsule-head{display:flex;align-items:center;gap:8px;padding:0 4px 0 6px;min-height:28px;}
.${NS}-capsule-head-title{flex:none;font-size:var(--dsw-font-xxs-12,12px);font-weight:600;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-capsule-head .${NS}-capsule-count{margin-left:auto;background:transparent;padding:0;}
.${NS}-capsule-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:1px;}
.${NS}-capsule-item{display:flex;align-items:center;gap:8px;padding:5px 6px;border-radius:var(--dsw-radius-md,8px);font-size:var(--dsw-font-xxs-12,12px);line-height:20px;min-height:28px;}
.${NS}-capsule-item:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.12));}
.${NS}-capsule-item-text{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary,#c9c9cf);}
.${NS}-capsule-item-done .${NS}-capsule-item-text{color:var(--dsw-alias-label-tertiary,#9b9ba3);text-decoration:line-through;text-decoration-color:var(--dsw-alias-border-l2,rgba(128,128,128,.5));}
.${NS}-capsule-chevron{font-size:10px;line-height:1;display:inline-block;}
.${NS}-ctl{position:absolute;top:8px;right:8px;display:flex;gap:2px;}
/* 设置页 */
.${NS}-set{max-width:560px;display:flex;flex-direction:column;gap:4px;}
.${NS}-set h2{font-size:15px;font-weight:600;margin:0 0 2px;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-set .${NS}-set-sub{font-size:var(--dsw-font-xxs-12,12px);color:var(--dsw-alias-label-tertiary,#9b9ba3);margin:0 0 14px;}
.${NS}-set-row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:12px 14px;border:.5px solid var(--dsw-alias-border-l1,rgba(128,128,128,.25));border-radius:var(--dsw-radius-lg,12px);}
.${NS}-set-row-title{font-size:13px;font-weight:500;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-set-row-desc{font-size:var(--dsw-font-xxs-12,12px);color:var(--dsw-alias-label-tertiary,#9b9ba3);margin-top:2px;}
.${NS}-switch{flex:none;position:relative;width:36px;height:20px;border-radius:10px;background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.35));border:none;cursor:pointer;transition:background .18s;padding:0;}
.${NS}-switch[aria-checked="true"]{background:var(--dsw-alias-state-business-primary,#4f8cff);}
.${NS}-switch::after{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:var(--dsw-alias-bg-base,#fff);transition:transform .18s;box-shadow:0 1px 3px rgba(0,0,0,.3);}
.${NS}-switch[aria-checked="true"]::after{transform:translateX(16px);}
`;

    function installStyles() {
      if (typeof document === 'undefined') return;
      if (document.getElementById(`${NS}-styles`)) return;
      const el = document.createElement('style');
      el.id = `${NS}-styles`;
      el.textContent = STYLE_TEXT;
      document.head.appendChild(el);
    }

    // ---------- 图标（16px inline SVG） ----------

    function IconFolder() {
      // 官方侧栏工作区文件夹图标（16×16 stroke-width 1，与左侧栏完全一致）
      return h(
        'svg',
        { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', xmlns: 'http://www.w3.org/2000/svg', 'aria-hidden': true, 'stroke-width': 1 },
        h('path', { d: 'M1.50439 3.11059C1.50439 2.55831 1.95211 2.1106 2.50439 2.1106H5.43389C5.67773 2.1106 5.91318 2.19969 6.09593 2.36113L7.71649 3.79265C7.89924 3.95409 8.1347 4.04319 8.3785 4.04319H13.4958C14.0481 4.04319 14.4958 4.4909 14.4958 5.04319V12.8894C14.4958 13.4417 14.0481 13.8894 13.4958 13.8894H2.50439C1.95211 13.8894 1.50439 13.4417 1.50439 12.8894V4.04319V3.11059Z', stroke: 'currentColor' }),
      );
    }

    function IconDots() {
      return h(
        'svg',
        { width: 15, height: 15, viewBox: '0 0 24 24', fill: 'currentColor', 'aria-hidden': true },
        h('circle', { cx: 5, cy: 12, r: 1.8 }),
        h('circle', { cx: 12, cy: 12, r: 1.8 }),
        h('circle', { cx: 19, cy: 12, r: 1.8 }),
      );
    }

    function IconCheck() {
      return h(
        'svg',
        { className: `${NS}-check`, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': true },
        h('path', { d: 'M20 6 9 17l-5-5' }),
      );
    }

    // ---------- 弹层基件（fixed 定位，不受 header overflow 裁剪） ----------

    function usePopover() {
      const [open, setOpen] = useState(false);
      const anchorRef = useRef(null);
      const popRef = useRef(null);

      useEffect(() => {
        if (!open) return;
        const onDown = (e) => {
          const a = anchorRef.current;
          const p = popRef.current;
          if (a && a.contains(e.target)) return; // 点图标本身交给 toggle
          if (p && p.contains(e.target)) return; // 点菜单内部不关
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

      const popStyle = {};
      if (open && anchorRef.current) {
        const rect = anchorRef.current.getBoundingClientRect();
        popStyle.top = rect.bottom + 6;
        popStyle.left = Math.min(rect.left, (window.innerWidth || 1024) - 250);
      }

      return { open, setOpen, anchorRef, popRef, popStyle };
    }

    /**
     * @param {object} p
     * @param {string} p.title 菜单标题
     * @param {Array} p.rows {key, main, sub, current, live, onSelect}
     */
    function Menu({ pop, title, rows, emptyText, loading }) {
      if (!pop.open) return null;
      return h(
        'div',
        { className: `${NS}-pop`, style: pop.popStyle, ref: pop.popRef, role: 'menu' },
        h('div', { className: `${NS}-pop-title` }, title),
        loading
          ? h('div', { className: `${NS}-empty` }, t('menu.loading'))
          : rows.length === 0
            ? h('div', { className: `${NS}-empty` }, emptyText)
            : h(
                'div',
                { className: `${NS}-pop-list` },
                rows.map((row) =>
                  h(
                    'button',
                    {
                      key: row.key,
                      className: `${NS}-row`,
                      role: 'menuitem',
                      onClick: () => {
                        pop.setOpen(false);
                        row.onSelect();
                      },
                    },
                    row.icon ? h(row.icon) : null,
                    h('span', { className: `${NS}-row-text` },
                      h('span', { className: `${NS}-row-main` }, row.main),
                      row.sub ? h('span', { className: `${NS}-row-sub` }, row.sub) : null,
                    ),
                    row.live && !row.current ? h('span', { className: `${NS}-dot`, title: t('state.live') }) : null,
                    row.current ? h(IconCheck) : null,
                  ),
                ),
              ),
      );
    }

    // ---------- 1. 工作区切换（conversation.header.leading） ----------

    function WorkspaceMenu({ ctx, face, sources, sessionId }) {
      const navEnabled = usePref(PREF_KEYS.navEnabled, true);
      const pop = usePopover();
      const data = useStoreData();
      const wsSnap = useSourceSnapshot(sources && sources.workspaces);
      const sessSnap = useSourceSnapshot(sources && sources.sessions);

      if (!navEnabled) return null;

      const onToggle = () => {
        const next = !pop.open;
        if (next && !(wsSnap && wsSnap.phase === 'ready')) store.load(face); // 官方 store 不可用才走 host 半
        pop.setOpen(next);
      };

      const official = wsSnap && wsSnap.phase === 'ready';
      const currentSessionId = mainViewSessionId(sessSnap);
      const currentWsId = official
        ? owningWorkspaceId(wsSnap.items, currentSessionId) ??
          recentWorkspaceIdOf(wsSnap.items, sessSnap && sessSnap.byId)
        : findWorkspaceIdOfSession(data, currentSessionId ?? sessionId);

      let rows;
      let loading;
      if (official) {
        // 官方 workspaces.list：items 顺序 = 侧栏工作区顺序（用户要求②）；单行+官方文件夹图标对齐侧栏观感
        rows = (wsSnap.items ?? []).map((w) => ({
          key: w.workspaceId,
          icon: IconFolder,
          main: (w.title && w.title.trim()) || basename(w.path) || t('workspace.default'),
          sub: '',
          current: w.workspaceId === currentWsId,
          onSelect: () => openWorkspace(ctx, w.workspaceId),
        }));
        loading = false;
      } else {
        rows = (data?.workspaces ?? []).map((w) => ({
          key: w.id,
          icon: IconFolder,
          main: w.title || basename(w.path) || w.id,
          sub: '',
          current: w.id === currentWsId,
          onSelect: () => openWorkspace(ctx, w.id),
        }));
        loading = !data && store.loading;
      }

      return h(
        'span',
        { style: { display: 'inline-flex' } },
        h(
          'button',
          {
            ref: pop.anchorRef,
            className: `${NS}-iconbtn`,
            'aria-label': t('menu.workspace.title'),
            'aria-haspopup': 'menu',
            'aria-expanded': pop.open,
            title: t('menu.workspace.title'),
            onClick: onToggle,
          },
          h(IconFolder),
        ),
        h(Menu, {
          pop,
          title: t('menu.workspace.title'),
          rows,
          emptyText: t('menu.empty'),
          loading: !data && store.loading,
        }),
      );
    }

    // ---------- 2. 会话切换（conversation.session.header.actions） ----------

    function SessionMenu({ ctx, face, sessionId, sources }) {
      const navEnabled = usePref(PREF_KEYS.navEnabled, true);
      const pop = usePopover();
      const data = useStoreData();
      const wsSnap = useSourceSnapshot(sources && sources.workspaces);
      const sessSnap = useSourceSnapshot(sources && sources.sessions);

      if (!navEnabled) return null;

      const official = wsSnap && wsSnap.phase === 'ready';

      const onToggle = () => {
        const next = !pop.open;
        if (next && !official) store.load(face); // 官方 store 不可用才走 host 半
        pop.setOpen(next);
      };

      let rows;
      let loading;
      if (official && sessionId) {
        // 官方 store：复刻侧栏 groupByWorkspace/sectionMembers 语义——
        // 组员=workspace.sessionIds 原序（caller-ordered），过滤=subagent 隐藏+非当前 blank 隐藏+归档隐藏，
        // 分区序=blank 占位最前→pinned→其余保持原序；不属于任何工作区的会话走「未分组」按最近活动排
        const items = wsSnap.items ?? [];
        const byId = (sessSnap && sessSnap.byId) || {};
        const ids = (sessSnap && sessSnap.ids) || [];
        const pinned = new Set(wsSnap.pinnedSessionIds ?? []);
        const archived = new Set(wsSnap.archivedSessionIds ?? []);
        const visible = (s) => {
          if (!s || s.origin === 'subagent') return false;
          if (s.blank && s.id !== sessionId) return false;
          return !archived.has(s.id);
        };
        const ws = items.find((w) => Array.isArray(w.sessionIds) && w.sessionIds.includes(sessionId));
        let members;
        if (ws) {
          members = (ws.sessionIds ?? []).map((id) => byId[id]).filter(visible);
        } else {
          const accounted = new Set();
          for (const w of items) for (const id of (w.sessionIds ?? [])) accounted.add(id);
          members = ids.map((id) => byId[id])
            .filter((s) => s && !accounted.has(s.id) && visible(s))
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
        rows = members.map((s) => ({
          key: s.id,
          main: s.blank ? t('session.new') : (s.title && s.title.trim()) || t('session.untitled'),
          sub: '',
          current: s.id === sessionId,
          live: s.running === true,
          onSelect: () => openSession(ctx, s.id),
        }));
        loading = false;
      } else {
        // 回落：host 半 face.map()（结构 {workspaces:[{id,title,path,sessionIds}],sessions:[...]}）
        const wsId = findWorkspaceIdOfSession(data, sessionId);
        const ws = (data?.workspaces ?? []).find((w) => w.id === wsId);
        const inWs = new Set(ws?.sessionIds ?? []);
        rows = (data?.sessions ?? [])
          .filter((s) => s.id && inWs.has(s.id))
          .map((s) => ({
            key: s.id,
            main: s.title || basename(s.cwd) || s.id.slice(0, 8),
            sub: s.cwd || '',
            current: s.id === sessionId,
            live: s.live === true,
            onSelect: () => openSession(ctx, s.id),
          }));
        loading = !data && store.loading;
      }

      return h(
        'span',
        { style: { display: 'inline-flex' } },
        h(
          'button',
          {
            ref: pop.anchorRef,
            className: `${NS}-iconbtn`,
            'aria-label': t('menu.session.title'),
            'aria-haspopup': 'menu',
            'aria-expanded': pop.open,
            title: t('menu.session.title'),
            onClick: onToggle,
          },
          h(IconDots),
        ),
        h(Menu, {
          pop,
          title: t('menu.session.title'),
          rows,
          emptyText: t('menu.empty'),
          loading: !data && store.loading,
        }),
      );
    }

    // ---------- 3. 任务胶囊（conversation.input.dock，session scope 自动注入 useProjection） ----------

    function capsuleDot(status) {
      return h('span', {
        className: `${NS}-capsule-dot${status === 'completed' ? ` ${NS}-capsule-dot-done` : status === 'in_progress' ? ` ${NS}-capsule-dot-live` : ''}`,
        'aria-hidden': true,
      });
    }

    // qol 标题栏页签栏自适应：探测 .qol-tabbar-host 底部，把胶囊 top 写进 --ck-top（rAF 节流）
    function useQolTop() {
      useEffect(() => {
        const root = document.documentElement;
        let ro = null;
        const apply = () => {
          const host = document.querySelector('.qol-tabbar-host');
          if (host) {
            const bottom = host.getBoundingClientRect().bottom;
            root.style.setProperty('--ck-top', `${Math.round(bottom + 10)}px`);
            if (!ro) {
              ro = new ResizeObserver(apply);
              ro.observe(host);
            }
          } else {
            root.style.setProperty('--ck-top', '14px');
          }
        };
        let scheduled = false;
        const schedule = () => {
          if (scheduled) return;
          scheduled = true;
          requestAnimationFrame(() => {
            scheduled = false;
            apply();
          });
        };
        apply();
        const mo = new MutationObserver(schedule);
        mo.observe(document.body, { childList: true, subtree: true });
        return () => {
          if (ro) ro.disconnect();
          mo.disconnect();
          root.style.removeProperty('--ck-top');
        };
      }, []);
    }

    function Capsule({ useProjection }) {
      const enabled = usePref(PREF_KEYS.capsuleEnabled, true);
      useQolTop();
      const todos = (typeof useProjection === 'function' ? useProjection('todos') : null) ?? [];
      const [expanded, setExpanded] = useState(() => readPref(PREF_KEYS.capsuleVariant, 'mini') === 'panel');
      if (!enabled) return null; // 常显（用户要求④）：todos=0 也渲染 mini（「任务待开始」）
      const done = todos.filter((x) => x.status === 'completed').length;
      const active = todos.find((x) => x.status === 'in_progress');
      const toggle = () => {
        const next = !expanded;
        setExpanded(next);
        writePref(PREF_KEYS.capsuleVariant, next ? 'panel' : 'mini');
      };
      const count = todos.length > 0 ? h('span', { className: `${NS}-capsule-count` }, `${done}/${todos.length}`) : null;
      if (!expanded) {
        // mini：进行中任务名 → 完成态/待开始 → 计数（ZCode 摘要链优先级，一期取前三环）
        return h(
          'div',
          { className: `${NS}-capsule-wrap` },
          h(
            'aside',
            { className: `${NS}-capsule` },
            h(
              'button',
              { className: `${NS}-capsule-mini`, onClick: toggle, 'aria-label': t('capsule.expand'), title: t('capsule.expand') },
              active
                ? capsuleDot('in_progress')
                : capsuleDot(todos.length > 0 && done === todos.length ? 'completed' : 'pending'),
              h(
                'span',
                { className: `${NS}-capsule-mini-text` },
                active
                  ? active.content
                  : todos.length > 0 && done === todos.length
                    ? t('capsule.allDone')
                    : t('capsule.noActive'),
              ),
              count,
            ),
          ),
        );
      }
      // panel：任务清单（ZCode Plan 分区对齐：三态点 + 内容 + 计数 + 收起钮）
      return h(
        'div',
        { className: `${NS}-capsule-wrap` },
        h(
          'aside',
          { className: `${NS}-capsule ${NS}-capsule-panel` },
          h(
            'div',
            { className: `${NS}-capsule-head` },
            h('span', { className: `${NS}-capsule-head-title` }, t('capsule.title')),
            count,
            h(
              'button',
              { className: `${NS}-iconbtn`, onClick: toggle, 'aria-label': t('capsule.collapse') },
              h('span', { className: `${NS}-capsule-chevron`, 'aria-hidden': true }, '▾'),
            ),
          ),
          h(
            'ul',
            { className: `${NS}-capsule-list` },
            todos.map((item) =>
              h(
                'li',
                { key: item.content, className: `${NS}-capsule-item` },
                capsuleDot(item.status),
                h('span', {
                  className: `${NS}-capsule-item-text${item.status === 'completed' ? ` ${NS}-capsule-item-done` : ''}`,
                }, item.content),
              ),
            ),
          ),
        ),
      );
    }

    // ---------- 4. 设置页（settings.section） ----------

    function Switch({ checked, onChange, label }) {
      return h('button', {
        className: `${NS}-switch`,
        role: 'switch',
        'aria-checked': checked,
        'aria-label': label,
        onClick: () => onChange(!checked),
      });
    }

    function ToggleRow({ titleKey, descKey, prefKey, fallback }) {
      const [value, setValue] = useState(() => readPref(prefKey, fallback));
      useEffect(() => {
        const notify = () => setValue(readPref(prefKey, fallback));
        prefListeners.add(notify);
        notify();
        return () => prefListeners.delete(notify);
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [prefKey]);
      return h(
        'div',
        { className: `${NS}-set-row` },
        h(
          'div',
          null,
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          h('div', { className: `${NS}-set-row-desc` }, t(descKey)),
        ),
        h(Switch, {
          checked: value,
          label: t(titleKey),
          onChange: (next) => writePref(prefKey, next),
        }),
      );
    }

    function SettingsPage() {
      return h(
        'div',
        { className: `${NS}-set` },
        h('h2', null, t('settings.title')),
        h('p', { className: `${NS}-set-sub` }, t('settings.subtitle')),
        h(ToggleRow, {
          titleKey: 'settings.navToggle.title',
          descKey: 'settings.navToggle.desc',
          prefKey: PREF_KEYS.navEnabled,
          fallback: true,
        }),
        h(ToggleRow, {
          titleKey: 'settings.capsuleToggle.title',
          descKey: 'settings.capsuleToggle.desc',
          prefKey: PREF_KEYS.capsuleEnabled,
          fallback: true,
        }),
      );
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
    }

    // ---------- 装配 ----------

    function registerSlots(ctx, face, sources) {
      // 1. 会话标题左侧：文件夹图标 → 工作区下拉
      ctx.slots.inject('conversation.header.leading', () =>
        ctx.slots.register(
          { name: 'conversation.header.leading', id: `${NS}-workspace-menu` },
          (props) => h(WorkspaceMenu, { ctx, face, sources, ...(props ?? {}) }),
        ),
      );

      // 2. 会话标题尾部第一个：... 图标 → 本工作区会话下拉（order 小值排第一）
      ctx.slots.inject('conversation.session.header.actions', () =>
        ctx.slots.register(
          {
            name: 'conversation.session.header.actions',
            id: `${NS}-session-menu`,
            order: -1,
            // 会话作用域 slot 把自己的 sessionId 交给 inject 工厂（idea-bridge 同款）
            inject: (sessionId) => ({ sessionId }),
          },
          (props) => h(SessionMenu, { ctx, face, sources, sessionId: props && props.sessionId }),
        ),
      );

      // 3. 右上角任务胶囊——挂 session scope 的输入框 dock（官方 todo 细条同款挂点），
      //    自动注入 useProjection（keyedHooks.projection → projections.faceOf(key)），
      //    组件内部用 fixed 定位贴右上角，不受 dock 流式布局影响。
      ctx.slots.inject('conversation.input.dock', () =>
        ctx.slots.register(
          { name: 'conversation.input.dock', id: `${NS}-capsule`, order: 20, label: 'Cockpit capsule' },
          (props) => h(Capsule, { useProjection: props && props.useProjection }),
        ),
      );

      // 4. 设置页
      ctx.slots.inject('settings.section', () =>
        ctx.slots.register(
          { name: 'settings.section', id: NS, order: 150, label: () => t('settings.nav') },
          () => h(SettingsPage, { ctx }),
        ),
      );
    }

    return {
      // 顶层 inject 是 entry 的激活门槛：只能列 boot 时已存在的基础服务。
      // 把 `remote.<ns>` 写进来会永远 pending（$mount 在 apply 里才跑，服务
      // 尚不存在——"waiting for service: remote.dsh-cockpit" 死锁）；
      // 完全不写顶层 inject 则 client bundle 拼装会跳过本插件（实测）。
      // 正确姿势 = idea-bridge 同款：顶层只列基础服务，apply 内 $mount 后
      // 再用内层 ctx.inject 拿 `remote.<ns>` face。
      inject: ['slots', 'sessions', 'workspaces', 'remote'],
      async apply(ctx) {
        installStyles();
        // 挂载自己的 Remote namespace，然后在内层 ctx.inject 里拿 remote face。
        const disposeRemote = await ctx.remote.$mount(TYPERT_REMOTE);
        ctx.effect(() => () => { void disposeRemote(); }, 'dsh-cockpit remote mount');
        // 官方 client store（sessions.list / workspaces.list）：排序、标题、
        // pinned/运行态与官方侧栏同源；拿不到再回落 host 半 face.map()。
        const sources = {};
        const grab = (name) => {
          try {
            const svc = ctx.get ? ctx.get(name) : ctx[name];
            if (svc && svc.list && typeof svc.list.getSnapshot === 'function') sources[name] = svc.list;
          } catch {
            // 未注入就跳过，回落 host 半
          }
        };
        grab('sessions');
        grab('workspaces');
        await ctx.inject(['slots', 'remote', `remote.${NS}`], (rctx) => {
          const face = rctx.remote?.[NS];
          registerSlots(rctx, face, sources);
          if (!sources.sessions || !sources.workspaces) store.load(face); // 官方 store 缺失才首次拉数
        });
      },
    };
  },
});
