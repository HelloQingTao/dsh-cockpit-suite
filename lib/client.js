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
 *   - 工作区/会话清单：face.map() → host 半 workspaceRegistry/sessionQuery 供数
 *     （client 侧 workspaces 服务没有 list，必须由 host 半供数，idea-bridge S55 同款）。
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

    /** 当前会话 id 的共享镜像：由 SessionMenu 的 slot props 写入，供 WorkspaceMenu 高亮当前工作区。 */
    const currentSession = { id: null, listeners: new Set() };
    function setCurrentSession(id) {
      if (currentSession.id === id) return;
      currentSession.id = id;
      for (const fn of currentSession.listeners) fn();
    }

    // ---------- 样式（一次性注入） ----------

    const STYLE_TEXT = `
.${NS}-iconbtn{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border:none;background:transparent;border-radius:6px;color:inherit;opacity:.62;cursor:pointer;padding:0;}
.${NS}-iconbtn:hover{opacity:1;background:rgba(128,128,128,.18);}
.${NS}-iconbtn:focus-visible{outline:1px solid rgba(128,160,255,.8);outline-offset:1px;}
.${NS}-pop{position:fixed;z-index:9999;min-width:230px;max-width:340px;background:var(--ck-pop-bg,rgba(30,30,34,.98));color:var(--ck-pop-fg,#e9e9ec);border:1px solid var(--ck-pop-border,rgba(255,255,255,.1));border-radius:12px;box-shadow:0 10px 32px rgba(0,0,0,.28);padding:6px;font-size:12px;line-height:1.4;}
@media (prefers-color-scheme: light){.${NS}-pop{--ck-pop-bg:rgba(252,252,253,.99);--ck-pop-fg:#26262a;--ck-pop-border:rgba(0,0,0,.1);}}
.${NS}-pop-title{padding:6px 10px 4px;font-size:11px;color:var(--ck-pop-muted,#9b9ba3);user-select:none;}
.${NS}-pop-list{max-height:320px;overflow-y:auto;display:flex;flex-direction:column;gap:1px;}
.${NS}-row{display:flex;align-items:center;gap:8px;width:100%;border:none;background:transparent;color:inherit;text-align:left;padding:7px 10px;border-radius:8px;cursor:pointer;font-size:12px;}
.${NS}-row:hover{background:rgba(128,128,128,.16);}
.${NS}-row-main{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.${NS}-row-sub{font-size:11px;color:var(--ck-pop-muted,#9b9ba3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.${NS}-row-text{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px;}
.${NS}-check{flex:none;width:14px;height:14px;color:var(--ck-pop-accent,#5b8cff);}
.${NS}-dot{flex:none;width:7px;height:7px;border-radius:50%;background:var(--color-success,#3fb96a);}
.${NS}-dot-idle{background:rgba(128,128,128,.4);}
.${NS}-empty{padding:14px 10px;text-align:center;color:var(--ck-pop-muted,#9b9ba3);font-size:12px;}
/* 胶囊（fixed 贴视口右上角；挂点 conversation.input.dock 只是挂载处） */
.${NS}-capsule-wrap{position:fixed;top:14px;right:16px;z-index:30;pointer-events:none;}
.${NS}-capsule{pointer-events:auto;display:inline-flex;align-items:center;max-height:34px;border-radius:16px;border:1px solid var(--ck-pop-border,rgba(255,255,255,.1));background:var(--ck-pop-bg,rgba(30,30,34,.98));color:var(--ck-pop-fg,#e9e9ec);box-shadow:0 6px 20px rgba(0,0,0,.22);transition:border-radius .3s,background .3s,box-shadow .3s;}
@media (prefers-color-scheme: light){.${NS}-capsule{--ck-pop-bg:rgba(252,252,253,.99);--ck-pop-fg:#26262a;--ck-pop-border:rgba(0,0,0,.1);}}
.${NS}-capsule-mini{display:inline-flex;align-items:center;gap:6px;padding:0 10px;height:32px;max-width:320px;font-size:12px;cursor:pointer;}
.${NS}-capsule-panel{display:flex;flex-direction:column;width:320px;max-height:min(64dvh,32rem);border-radius:16px;padding:8px;gap:8px;overflow-y:auto;}
.${NS}-capsule-section{border-radius:10px;padding:8px 10px;}
.${NS}-capsule-section:hover{background:rgba(128,128,128,.1);}
.${NS}-capsule-count{font-variant-numeric:tabular-nums;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;color:var(--ck-pop-muted,#9b9ba3);}
.${NS}-capsule-mini-text{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;}
.${NS}-capsule-dot{flex:none;width:7px;height:7px;border-radius:50%;background:var(--ck-pop-muted,#9b9ba3);opacity:.55;}
.${NS}-capsule-dot-live{background:var(--ck-pop-accent,#4f8cff);opacity:1;box-shadow:0 0 0 3px color-mix(in srgb,var(--ck-pop-accent,#4f8cff) 22%,transparent);}
.${NS}-capsule-dot-done{background:var(--ck-pop-ok,#34c77b);opacity:1;}
.${NS}-capsule-head{display:flex;align-items:center;gap:8px;padding:2px 4px 2px 10px;}
.${NS}-capsule-head-title{flex:none;font-size:12px;font-weight:600;color:var(--ck-pop-fg,#e9e9ec);}
.${NS}-capsule-head .${NS}-capsule-count{margin-left:auto;}
.${NS}-capsule-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:1px;}
.${NS}-capsule-item{display:flex;align-items:center;gap:8px;padding:6px 10px;border-radius:10px;font-size:12px;line-height:1.45;}
.${NS}-capsule-item:hover{background:rgba(128,128,128,.12);}
.${NS}-capsule-item-text{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.${NS}-capsule-item-done .${NS}-capsule-item-text{color:var(--ck-pop-muted,#9b9ba3);text-decoration:line-through;text-decoration-color:rgba(128,128,128,.5);}
.${NS}-capsule-chevron{font-size:10px;line-height:1;display:inline-block;}
.${NS}-ctl{position:absolute;top:8px;right:8px;display:flex;gap:2px;}
/* 设置页 */
.${NS}-set{max-width:560px;display:flex;flex-direction:column;gap:4px;}
.${NS}-set h2{font-size:15px;font-weight:600;margin:0 0 2px;}
.${NS}-set .${NS}-set-sub{font-size:12px;color:var(--ck-pop-muted,#9b9ba3);margin:0 0 14px;}
.${NS}-set-row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:12px 14px;border:1px solid var(--ck-pop-border,rgba(128,128,128,.25));border-radius:12px;}
.${NS}-set-row-title{font-size:13px;font-weight:500;}
.${NS}-set-row-desc{font-size:12px;color:var(--ck-pop-muted,#9b9ba3);margin-top:2px;}
.${NS}-switch{flex:none;position:relative;width:36px;height:20px;border-radius:10px;background:rgba(128,128,128,.35);border:none;cursor:pointer;transition:background .18s;padding:0;}
.${NS}-switch[aria-checked="true"]{background:var(--ck-pop-accent,#4f8cff);}
.${NS}-switch::after{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;transition:transform .18s;box-shadow:0 1px 3px rgba(0,0,0,.3);}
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
      return h(
        'svg',
        { width: 15, height: 15, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': true },
        h('path', { d: 'M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z' }),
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
                    h('span', { className: `${NS}-row-text` },
                      h('span', { className: `${NS}-row-main` }, row.main),
                      row.sub ? h('span', { className: `${NS}-row-sub` }, row.sub) : null,
                    ),
                    row.live ? h('span', { className: `${NS}-dot`, title: t('state.live') }) : null,
                    row.current ? h(IconCheck) : null,
                  ),
                ),
              ),
      );
    }

    // ---------- 1. 工作区切换（conversation.header.leading） ----------

    function WorkspaceMenu({ ctx, face }) {
      const navEnabled = usePref(PREF_KEYS.navEnabled, true);
      const pop = usePopover();
      const data = useStoreData();
      const sessionId = useSyncCurrentSession();

      if (!navEnabled) return null;

      const onToggle = () => {
        const next = !pop.open;
        if (next) store.load(face);
        pop.setOpen(next);
      };

      const currentWsId = findWorkspaceIdOfSession(data, sessionId);
      const rows = (data?.workspaces ?? []).map((w) => ({
        key: w.id,
        main: w.title || basename(w.path) || w.id,
        sub: w.path || '',
        current: w.id === currentWsId,
        onSelect: () => openWorkspace(ctx, w.id),
      }));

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

    function SessionMenu({ ctx, face, sessionId }) {
      const navEnabled = usePref(PREF_KEYS.navEnabled, true);
      const pop = usePopover();
      const data = useStoreData();

      useEffect(() => {
        setCurrentSession(typeof sessionId === 'string' ? sessionId : null);
      }, [sessionId]);

      if (!navEnabled) return null;

      const wsId = findWorkspaceIdOfSession(data, sessionId);
      const ws = (data?.workspaces ?? []).find((w) => w.id === wsId);
      const sessionsById = new Map((data?.sessions ?? []).map((s) => [s.id, s]));
      const inWs = new Set(ws?.sessionIds ?? []);

      const rows = (data?.sessions ?? [])
        .filter((s) => s.id && inWs.has(s.id))
        .map((s) => ({
          key: s.id,
          main: s.title || basename(s.cwd) || s.id.slice(0, 8),
          sub: s.cwd || '',
          current: s.id === sessionId,
          live: s.live === true,
          onSelect: () => openSession(ctx, s.id),
        }));

      const onToggle = () => {
        const next = !pop.open;
        if (next) store.load(face);
        pop.setOpen(next);
      };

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

    function Capsule({ useProjection }) {
      const enabled = usePref(PREF_KEYS.capsuleEnabled, true);
      const todos = (typeof useProjection === 'function' ? useProjection('todos') : null) ?? [];
      const [expanded, setExpanded] = useState(() => readPref(PREF_KEYS.capsuleVariant, 'mini') === 'panel');
      if (!enabled || todos.length === 0) return null;
      const done = todos.filter((x) => x.status === 'completed').length;
      const active = todos.find((x) => x.status === 'in_progress');
      const toggle = () => {
        const next = !expanded;
        setExpanded(next);
        writePref(PREF_KEYS.capsuleVariant, next ? 'panel' : 'mini');
      };
      const count = h('span', { className: `${NS}-capsule-count` }, `${done}/${todos.length}`);
      if (!expanded) {
        // mini：进行中任务名 → 完成态 → 计数（ZCode 摘要链优先级，一期取前三环）
        return h(
          'div',
          { className: `${NS}-capsule-wrap` },
          h(
            'aside',
            { className: `${NS}-capsule` },
            h(
              'button',
              { className: `${NS}-capsule-mini`, onClick: toggle, 'aria-label': t('capsule.expand'), title: t('capsule.expand') },
              active ? capsuleDot('in_progress') : capsuleDot(done === todos.length ? 'completed' : 'pending'),
              h('span', { className: `${NS}-capsule-mini-text` },
                active ? active.content : done === todos.length ? t('capsule.allDone') : t('capsule.noActive')),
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

    function useSyncCurrentSession() {
      const [id, setId] = useState(() => currentSession.id);
      useEffect(() => {
        const notify = () => setId(currentSession.id);
        currentSession.listeners.add(notify);
        return () => currentSession.listeners.delete(notify);
      }, []);
      return id;
    }

    function findWorkspaceIdOfSession(data, sessionId) {
      if (!data?.ok || typeof sessionId !== 'string' || sessionId === '') return null;
      const hit = (data.workspaces ?? []).find((w) => Array.isArray(w.sessionIds) && w.sessionIds.includes(sessionId));
      return hit ? hit.id : null;
    }

    // ---------- 装配 ----------

    function registerSlots(ctx, face) {
      // 1. 会话标题左侧：文件夹图标 → 工作区下拉
      ctx.slots.inject('conversation.header.leading', () =>
        ctx.slots.register(
          { name: 'conversation.header.leading', id: `${NS}-workspace-menu` },
          (props) => h(WorkspaceMenu, { ctx, face, ...(props ?? {}) }),
        ),
      );

      // 2. 会话标题尾部第一个：... 图标 → 本工作区会话下拉（order 小值排第一）
      ctx.slots.inject('conversation.session.header.actions', () =>
        ctx.slots.register(
          {
            name: 'conversation.session.header.actions',
            id: `${NS}-session-menu`,
            order: 10,
            // 会话作用域 slot 把自己的 sessionId 交给 inject 工厂（idea-bridge 同款）
            inject: (sessionId) => ({ sessionId }),
          },
          (props) => h(SessionMenu, { ctx, face, sessionId: props && props.sessionId }),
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
      inject: ['slots', 'remote'],
      async apply(ctx) {
        installStyles();
        // 挂载自己的 Remote namespace，然后在内层 ctx.inject 里拿 remote face。
        const disposeRemote = await ctx.remote.$mount(TYPERT_REMOTE);
        ctx.effect(() => () => { void disposeRemote(); }, 'dsh-cockpit remote mount');
        await ctx.inject(['slots', 'remote', `remote.${NS}`], (rctx) => {
          const face = rctx.remote?.[NS];
          registerSlots(rctx, face);
          store.load(face); // 首次拉数据（菜单打开时会再拉）
        });
      },
    };
  },
});
