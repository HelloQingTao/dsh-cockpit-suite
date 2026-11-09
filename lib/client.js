/**
 * dsh-cockpit — Client half（Web UI 半）。
 *
 * 五个 slot 挂点（全部 replaceRisk:none，0.2.1-rc.4 实测）：
 *   1. conversation.header.leading           — 标题栏左侧组合「📁 工作区名 /」：工作区名下拉切换工作区
 *   2. conversation.session.header.actions   — 会话名右侧的「⌄」：下拉切换会话（宿主画的会话标题本身也可点）
 *                                              ＋ 标题栏次要项收起按钮（「智能体团队 / 标准模式」→ 竖向下拉）
 *   3. conversation.session.header.utilities — 任务胶囊的挂载位（本体 portal 到第二行，这里只留隐藏占位）
 *   4. settings.section                      — 设置页：功能启停 + 三个显示开关
 *
 * 浮层一律 portal 到 body：宿主标题栏第一行是 container-type:inline-size 容器，
 * layout containment 会让它成为内部 position:fixed 的包含块 —— 视口坐标全错（偏移/宽度失真）。
 *
 * 另有一处「顶替」：conversation.input.dock 的 id 'todo'（官方 TodoDock）——
 * 复用 shipped id 即占据该格（list 槽按 id 去重；同 id 同 priority 会抛错，
 * 必须用更低的 priority 抢占，宿主提示 register at a different priority to shadow it），
 * 开关关闭时注销条目把该格还给官方。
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
 * - 另有一处 DOM 级副作用（侧栏收起清轨）：不占 slot，设置页第 7 个开关启停，
 *   关闭/卸载时还原宿主 grid 内联样式；检测到独立 dsh-rail-zero 在场则整体让位。
 */

window.__ModuleLoader__.load({
  id: 'dsh-cockpit',
  factory(require) {
    const React = require('react');
    const { createElement: h, useState, useEffect, useRef, useId } = React;

    const NS = 'dsh-cockpit';
    const SERVICE = 'CockpitService';
    const LOG = `[${NS}]`;

    // react-dom 只用于把浮层挂到 body：
    //   宿主标题栏第一行是 container-type:inline-size 容器，layout containment 会让它
    //   成为内部 position:fixed 的包含块 —— 视口坐标全部算错（弹层偏移、宽度失真），
    //   所以浮层一律 portal 到 body（宿主自己的「更多」菜单也是这么做的）。
    let ReactDOM = null;
    try {
      ReactDOM = require('react-dom');
    } catch (e) {
      console.warn(LOG, 'react-dom unavailable — 浮层留在原地渲染:', e?.message ?? e);
    }

    // ---------- i18n（zh/en 双语文案表） ----------

    const STRINGS = {
      en: {
        'settings.nav': 'Cockpit',
        'settings.title': 'Cockpit',
        'settings.subtitle': 'Quick workspace/session switching beside the session title, plus a task capsule in the session header (hover to expand, click to pin).',
        'settings.navToggle.title': 'Title-bar navigation',
        'settings.navToggle.desc': 'Folder icon to switch workspace, “...” icon to switch session, beside the session title.',
        'settings.navHover.title': 'Hover-to-expand navigation',
        'settings.navHover.desc': 'Open the workspace/session dropdown by hovering the title-bar navigation; it closes shortly after the pointer leaves. Clicking still pins it open or shut.',
        'settings.capsuleToggle.title': 'Task capsule',
        'settings.capsuleToggle.desc': 'Capsule in the session header: hover to expand, click to keep it open.',
        'settings.capsuleAuto.title': 'Auto-expand / shrink task capsule',
        'settings.capsuleAuto.desc': 'Expand the list into the free space on the right when there is room (without covering the conversation); collapse it to a small capsule when space is tight.',
        'settings.hideTodoToggle.title': 'Hide official task list',
        'settings.hideTodoToggle.desc': 'Hide the official todo strip above the composer (only while the capsule is on).',
        'settings.extrasAlways.title': 'Always collapse header extras',
        'settings.extrasAlways.desc': 'Collapse “Agent team / Agent preset” in the session header into one dropdown button.',
        'settings.extrasAuto.title': 'Collapse when space is tight',
        'settings.extrasAuto.desc': 'Collapse them automatically once the session title row gets narrow.',
        'settings.railZero.title': 'Clear the empty rail',
        'settings.railFlyout.title': 'Hover to reveal the sidebar',
        'settings.railFlyout.desc': 'When the sidebar is collapsed, hovering the expand button pops up the workspace and session lists; click to switch, move away to dismiss.',
        'settings.railZero.desc': 'Remove the leftover blank strip when the sidebar is collapsed, and keep an expand control available.',
        'rail.expand': 'Expand sidebar',
        'rail.flyout.workspaces': 'Workspaces',
        'rail.flyout.sessions': 'Sessions',
        'rail.flyout.empty': 'Nothing here yet',
        'capsule.title': 'Plan',
        'capsule.expand': 'Expand task capsule',
        'capsule.pin': 'Keep expanded',
        'capsule.unpin': 'Unpin (hover to expand)',
        'capsule.allDone': 'All tasks done',
        'capsule.noActive': 'To do',
        'capsule.status.completed': 'Completed',
        'capsule.status.inProgress': 'In progress',
        'capsule.status.pending': 'To do',
        'menu.workspace.title': 'Switch workspace',
        'menu.session.title': 'Switch session',
        'menu.empty': 'Nothing here yet',
        'menu.loading': 'Loading…',
        'state.live': 'live',
        'session.new': 'New session',
        'session.untitled': 'Untitled',
        'workspace.default': 'Default workspace',
        'workspace.add': 'Add workspace',
        'time.now': 'now',
        'time.minutes': '{n}min',
        'time.hours': '{n}h',
        'time.days': '{n}d',
        'time.months': '{n}mo',
        'time.years': '{n}y',
        'extras.more': 'Header options',
        'extras.team': 'Agent team',
        'extras.preset': 'Agent preset',
        'extras.collapse': 'Collapse these items',
        'extras.jobs': 'Background jobs',
        'extras.jobsLive': '{count} running',
        'extras.jobsIdle': '{count} total',
      },
      zh: {
        'settings.nav': 'Cockpit',
        'settings.title': 'Cockpit',
        'settings.subtitle': '会话标题旁的工作区/会话快切导航，以及会话标题栏右侧的任务胶囊（悬浮展开、点击固定）。',
        'settings.navToggle.title': '标题栏导航',
        'settings.navToggle.desc': '会话名称左侧的文件夹图标切换工作区，尾部“...”图标切换会话。',
        'settings.navHover.title': '标题栏导航悬浮自动展开',
        'settings.navHover.desc': '鼠标悬浮在标题栏导航区域时自动展开对应下拉，移开后延时收起；点击仍可固定展开/收起。',
        'settings.capsuleToggle.title': '任务胶囊',
        'settings.capsuleToggle.desc': '会话标题栏右侧的胶囊：悬浮展开，点击可固定展开。',
        'settings.capsuleAuto.title': '任务胶囊自动收缩',
        'settings.capsuleAuto.desc': '右侧空间够时自动把清单展开到留白区（不遮挡会话），空间不足时收成小胶囊。',
        'settings.hideTodoToggle.title': '隐藏官方任务清单',
        'settings.hideTodoToggle.desc': '隐藏输入框上方的官方 todo 条（仅在任务胶囊开启时生效）。',
        'settings.extrasAlways.title': '始终收起标题栏次要项',
        'settings.extrasAlways.desc': '把会话标题栏里的「智能体团队 / 标准模式」收成一个竖向下拉按钮。',
        'settings.extrasAuto.title': '空间不足时自动收起',
        'settings.extrasAuto.desc': '会话标题行太窄时，自动把它们收成下拉按钮。',
        'settings.railZero.title': '收起侧边栏时不留空轨道',
        'settings.railFlyout.title': '收起时悬浮唤出工作区/会话',
        'settings.railFlyout.desc': '侧边栏收起时，鼠标悬浮在标题栏的展开按钮上，弹出工作区与会话列表，可直接点选切换；移开自动收起。',
        'settings.railZero.desc': '侧边栏收起后左侧不再留一条空白，并保留一个展开侧边栏的入口。',
        'rail.expand': '展开侧边栏',
        'rail.flyout.workspaces': '工作区',
        'rail.flyout.sessions': '会话',
        'rail.flyout.empty': '暂无内容',
        'capsule.title': '任务清单',
        'capsule.expand': '展开任务胶囊',
        'capsule.pin': '固定展开',
        'capsule.unpin': '取消固定（悬浮展开）',
        'capsule.allDone': '全部完成',
        'capsule.noActive': '待办',
        'capsule.status.completed': '已完成',
        'capsule.status.inProgress': '进行中',
        'capsule.status.pending': '待开始',
        'menu.workspace.title': '切换工作区',
        'menu.session.title': '切换会话',
        'menu.empty': '这里还没有内容',
        'menu.loading': '加载中…',
        'state.live': '进行中',
        'session.new': '新会话',
        'session.untitled': '未命名',
        'workspace.default': '默认工作区',
        'workspace.add': '添加工作区',
        'time.now': '刚刚',
        'time.minutes': '{n}分钟',
        'time.hours': '{n}小时',
        'time.days': '{n}天',
        'time.months': '{n}个月',
        'time.years': '{n}年',
        'extras.more': '标题栏选项',
        'extras.team': '智能体团队',
        'extras.preset': '标准模式',
        'extras.collapse': '收起这些项',
        'extras.jobs': '后台任务',
        'extras.jobsLive': '{count} 个运行中',
        'extras.jobsIdle': '{count} 个',
      },
    };

    function t(key) {
      const lang =
        typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('zh') ? 'zh' : 'en';
      return STRINGS[lang][key] ?? STRINGS.en[key] ?? key;
    }

    // ---------- 会话下拉右侧的相对时间（对齐宿主侧栏行内 timeLabel，不带「前」） ----------
    // 分档与宿主 primitives.relativeTime 一致：<1min→now / <1h→minutes / <1d→hours /
    // <30d→days / <365d→months / else→years，n 取 Math.floor。
    function relativeTime(updatedAt, now) {
      const s = Math.max(0, now - updatedAt);
      if (s < 6e4) return { unit: 'now', n: 0 };
      if (s < 36e5) return { unit: 'minutes', n: Math.floor(s / 6e4) };
      if (s < 864e5) return { unit: 'hours', n: Math.floor(s / 36e5) };
      if (s < 30 * 864e5) return { unit: 'days', n: Math.floor(s / 864e5) };
      if (s < 365 * 864e5) return { unit: 'months', n: Math.floor(s / (30 * 864e5)) };
      return { unit: 'years', n: Math.floor(s / (365 * 864e5)) };
    }
    function timeLabel(updatedAt, now) {
      if (!Number.isFinite(updatedAt) || updatedAt <= 0) return '';
      const { unit, n } = relativeTime(updatedAt, now);
      return unit === 'now' ? t('time.now') : t('time.' + unit).replace('{n}', String(n));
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

    // 菜单底部操作——「新会话」：在指定工作区新建会话（官方 uiWorkspace.startSession(workspaceId)）
    function startSessionIn(ctx, workspaceId) {
      const ui = readService(ctx, 'uiWorkspace');
      if (ui && typeof ui.startSession === 'function') {
        return Promise.resolve(ui.startSession(workspaceId)).catch((e) =>
          console.warn(LOG, 'startSession failed:', e?.message ?? e),
        );
      }
      console.warn(LOG, 'uiWorkspace.startSession unavailable');
      return Promise.resolve();
    }

    // 取宿主本地化的 "workspace.add" 文案，用来和宿主侧栏「添加工作区」按钮的 aria-label 全等匹配
    function hostWorkspaceAddLabel(ctx) {
      try {
        const locale = readService(ctx, 'locale');
        if (locale && typeof locale.bind === 'function') {
          const lt = locale.bind('workspace');
          const s = typeof lt === 'function' ? lt('workspace.add') : '';
          if (s && s !== 'workspace.add') return s;
        }
      } catch {
        // 宿主 locale 不可用时退回插件自有文案
      }
      return t('workspace.add');
    }

    // 触发宿主官方的「添加工作区」流程：转发侧栏那个「添加工作区」按钮的真实点击。
    // 不能走 uiWorkspace.pickDirectory()：本机 web 的 directoryPicker 是 browse 后端
    // （只有 list/createDirectory，没有 pick()），调用必抛错 → 以前点了静默没反应。
    // 宿主按钮在 rail（收起）模式下也仍渲染进 DOM，程序化 click 可靠；点下去宿主自己
    // 会弹浏览式目录弹窗，选中后创建 Workspace 并开新会话，与官方入口行为一致。
    function triggerHostAddWorkspace(ctx) {
      if (typeof document === 'undefined') return false;
      const label = hostWorkspaceAddLabel(ctx);
      const scope =
        document.querySelector('[data-slot="sidebar.workspaces"]') || document;
      const buttons = scope.querySelectorAll('button[aria-label]');
      for (const btn of buttons) {
        if ((btn.getAttribute('aria-label') || '').trim() === label) {
          try {
            btn.click();
            return true;
          } catch (e) {
            console.warn(LOG, 'addWorkspace click failed:', e?.message ?? e);
          }
        }
      }
      return false;
    }

    // 兜底：派发宿主 workspace.add 的键盘手势（web/linux = Ctrl+Alt+O，macOS = Cmd+Alt+O）。
    // 宿主在 window 上监听 keydown 并按 code+修饰键派发命令；仅在找不到按钮时使用。
    function dispatchAddWorkspaceShortcut(ctx) {
      if (typeof window === 'undefined' || typeof KeyboardEvent === 'undefined') return false;
      let platform = '';
      try {
        const shortcuts = readService(ctx, 'shortcuts');
        if (shortcuts && typeof shortcuts.platform === 'string') platform = shortcuts.platform;
      } catch {
        // ignore
      }
      if (!platform) {
        try {
          platform = /Mac|iPhone|iPad/.test(navigator.platform || '') ? 'macos' : 'other';
        } catch {
          platform = 'other';
        }
      }
      const isMac = platform === 'macos';
      const event = new KeyboardEvent('keydown', {
        bubbles: true,
        cancelable: true,
        code: 'KeyO',
        key: isMac ? 'ø' : 'o',
        ctrlKey: !isMac,
        metaKey: isMac,
        altKey: true,
      });
      window.dispatchEvent(event);
      return true;
    }

    // 菜单底部操作——「添加工作区」：转发宿主官方的添加工作区流程
    async function addWorkspace(ctx) {
      if (triggerHostAddWorkspace(ctx)) return true;
      if (dispatchAddWorkspaceShortcut(ctx)) return true;
      console.warn(LOG, 'addWorkspace: host add-workspace entry not found');
      return null;
    }

    // ---------- prefs（localStorage + 订阅，即时生效） ----------

    const PREF_KEYS = {
      navEnabled: `${NS}.navEnabled`,
      navHover: `${NS}.navHover`,
      capsuleEnabled: `${NS}.capsuleEnabled`,
      capsuleVariant: `${NS}.capsuleVariant`,
      capsuleAuto: `${NS}.capsuleAuto`,
      hideOfficialTodo: `${NS}.hideOfficialTodo`,
      extrasAlways: `${NS}.extrasAlways`,
      extrasAuto: `${NS}.extrasAuto`,
      railZero: `${NS}.railZero`,
      railFlyout: `${NS}.railFlyout`,
    };

    /** 把子树挂到 body（浮层专用）。宿主标题栏是 containment 容器，
     *  其内部的 position:fixed 会以标题栏为包含块 —— 视口坐标全错。
     *  react-dom 缺失时退化为原地渲染（位置会偏，功能不丢）。 */
    function portal(children, container) {
      if (ReactDOM && container && typeof ReactDOM.createPortal === 'function') {
        return ReactDOM.createPortal(children, container);
      }
      return children;
    }

    const prefListeners = new Set();

    // 当前视图的会话 id：会话作用域的 SessionMenu 写入，root 作用域的 WorkspaceMenu 读取。
    // leading 槽拿不到 sessionId，用全局 mainView 猜会和它右边的宿主会话标题对不上。
    const viewSessionStore = {
      value: null,
      listeners: new Set(),
      set(v) {
        if (this.value === v) return;
        this.value = v;
        for (const fn of this.listeners) fn();
      },
      subscribe(fn) {
        this.listeners.add(fn);
        fn(); // 立即回放当前值，避免「发布早于订阅」这一次更新被丢掉
        return () => {
          this.listeners.delete(fn);
        };
      },
    };

    function readPref(key, fallback) {
      try {
        const raw = localStorage.getItem(key);
        if (raw === null) return fallback;
        return JSON.parse(raw);
      } catch {
        return fallback;
      }
    }

    // 布尔型 pref 兜底：localStorage 被写成非布尔时不能让 aria-checked 之类拿到脏值
    function readBoolPref(key, fallback) {
      const value = readPref(key, fallback);
      return typeof value === 'boolean' ? value : fallback;
    }

    function writePref(key, value) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch {
        // 隐私模式等场景写不进就算了，本次会话内仍生效
      }
      for (const fn of prefListeners) {
        // 单个监听器出错不能带崩其它监听器（否则设置页开关会连锁失效）
        try {
          fn();
        } catch (e) {
          console.warn(LOG, 'pref listener failed:', e?.message ?? e);
        }
      }
    }

    function usePref(key, fallback) {
      // 布尔型走 readBoolPref 兜底，避免 localStorage 脏值
      const read = () => (typeof fallback === 'boolean' ? readBoolPref(key, fallback) : readPref(key, fallback));
      const [value, setValue] = useState(() => read());
      useEffect(() => {
        const notify = () => setValue(read());
        prefListeners.add(notify);
        notify();
        return () => {
          prefListeners.delete(notify);
        };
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
.${NS}-iconbtn{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;flex:none;border:none;background:transparent;border-radius:var(--dsw-radius-sm,8px);color:var(--dsw-alias-label-secondary,currentColor);cursor:pointer;padding:0;}
/* slot 容器 display:contents 透到 headerActions flex 流，order:-1 让 ... 紧跟会话名称、排在官方按钮前 */
[class*="headerActions"] span:has(> .${NS}-iconbtn){order:-1;}
.${NS}-iconbtn:hover{background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,currentColor 12%,transparent));color:var(--dsw-alias-label-primary,currentColor);}
.${NS}-iconbtn:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:-2px;}
.${NS}-pop{position:fixed;z-index:1100;min-width:min(260px,calc(100vw - 16px));max-width:min(360px,calc(100vw - 16px));width:max-content;background:var(--dsw-specific-menu,var(--dsw-alias-bg-base,Canvas));backdrop-filter:var(--dsw-menu-backdrop-filter,blur(18px));-webkit-backdrop-filter:var(--dsw-menu-backdrop-filter,blur(18px));--dsw-elevation-stroke-color:var(--dsw-alias-border-l1,rgba(255,255,255,.1));box-shadow:var(--dsw-elevation-prominent,0 10px 32px rgba(0,0,0,.28));border:0;border-radius:var(--dsw-radius-lg,16px);color:var(--dsw-alias-label-secondary,#c9c9cf);padding:4px;font-size:13px;line-height:18px;}
.${NS}-pop-title{padding:6px 10px 4px;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-label-tertiary,#9b9ba3);user-select:none;}
/* 尺寸变体：会话列表的标题可能很长 → 给更大的最小宽度（窄视口自动收敛） */
.${NS}-pop-session{min-width:min(320px,calc(100vw - 16px));}
.${NS}-pop-extras{min-width:min(220px,calc(100vw - 16px));}
.${NS}-pop-list{max-height:352px;overflow-y:auto;display:flex;flex-direction:column;gap:1px;padding:0 2px;}
.${NS}-row{display:flex;align-items:center;gap:6px;width:100%;min-height:34px;border:none;background:transparent;color:var(--dsw-alias-label-secondary,#c9c9cf);text-align:left;padding:6px 8px;border-radius:var(--dsw-radius-md,8px);cursor:pointer;font-size:13px;font-family:inherit;}
.${NS}-row:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-row:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:-2px;}
.${NS}-row-main{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary,#ececf0);font-size:13px;line-height:18px;}
.${NS}-row-sub{font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-label-tertiary,#9b9ba3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.${NS}-row-text{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px;}
.${NS}-row-divider{height:1px;margin:5px 6px;background:var(--dsw-alias-border-l2,rgba(128,128,128,.2));}
.${NS}-check{flex:none;width:14px;height:14px;color:var(--dsw-alias-state-business-primary,#5b8cff);}
.${NS}-dot{flex:none;width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-state-success-primary,#3fb96a);}
/* 进行中：旋转 loading 圆圈（同任务胶囊的进行中动画），颜色走品牌色 token */
.${NS}-row-spin{flex:none;width:14px;height:14px;color:var(--dsw-alias-state-business-primary,#4f8cff);animation:${NS}-spin .9s linear infinite;transform-origin:50% 50%;}
.${NS}-row-status{flex:none;width:16px;height:16px;display:inline-flex;align-items:center;justify-content:center;color:var(--dsw-alias-label-tertiary,#9b9ba3);}
.${NS}-row-session-icon{flex:none;color:var(--dsw-alias-label-tertiary,#9b9ba3);}
.${NS}-row-moon{flex:none;color:var(--dsw-alias-state-warn-primary,#e0a200);}
.${NS}-row-time{flex:none;color:var(--dsw-alias-label-tertiary,#9b9ba3);font-size:10px;line-height:16px;white-space:nowrap;margin-inline-start:auto;}
.${NS}-dot{position:relative;display:inline-block;width:10px;height:10px;border-radius:50%;color:var(--dsw-alias-state-idle-primary,#8a8a93);}
.${NS}-dot::after{content:'';position:absolute;inset:20%;border-radius:50%;background:currentColor;}
.${NS}-dot[data-state="done"]{color:var(--dsw-alias-state-success-primary,#37b26b);}
.${NS}-dot[data-state="warning"]{color:var(--dsw-alias-state-warn-primary,#e0a200);}
.${NS}-empty{padding:14px 10px;text-align:center;color:var(--dsw-alias-label-tertiary,#9b9ba3);font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;}
/* 胶囊：挂在会话 header 第二行（对话/轨迹/上下文 那一行）右侧；展开面板向下绝对定位盖住正文 */
.${NS}-capsule-anchor{position:relative;display:inline-flex;align-items:center;flex:none;-webkit-app-region:no-drag;}
/* 第二行没有可用槽位：胶囊自建容器挂到宿主的 tabs 行（自己 append 的普通 div，React 只管内容） */
.${NS}-capsule-box{display:inline-flex;align-items:center;flex:none;margin-left:auto;align-self:center;order:999;}
/* 第一行（utilities 槽）只留一个隐藏占位：胶囊本体已 portal 走 */
.${NS}-capsule-anchor-host{display:none;}
/* 没有第二行时（宿主只挂了一个 View）退回第一行原位渲染 */
.${NS}-capsule-inline{display:inline-flex;}
/* 胶囊搬走后第一行的工具区只剩占位 → 整格隐藏，别留 20px 空隙 */
div[class*="_headerUtilities"]:has(> .${NS}-capsule-anchor-host:only-child){display:none;}
/* 壳与面板共用表面：官方浮层 token（menu 色 tint + elevation 描边/投影）；底色用 bg-layer-2 兜住 alpha——
   dream-skin performance 模式会 !important 关掉 backdrop-filter，纯半透明会透出正文 */
.${NS}-capsule,.${NS}-capsule-panel{border:0;background-color:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base,#232324));background-image:linear-gradient(var(--dsw-specific-menu,transparent),var(--dsw-specific-menu,transparent));--dsw-elevation-stroke-color:var(--dsw-alias-border-l2);box-shadow:var(--dsw-elevation-prominent,0 6px 20px rgba(0,0,0,.22));color:var(--dsw-alias-label-primary);}
/* 磨砂只给 320px 的展开面板：常驻的 220×30 chip 不需要每帧做背景回读 */
.${NS}-capsule{display:inline-flex;align-items:center;height:30px;max-width:min(220px,calc(100vw - 32px));border-radius:var(--dsw-radius-lg,16px);overflow:hidden;transition:background-color .2s,box-shadow .2s;}
/* 裸 <button> 必须重置 UA 样式：否则 Chromium 深色模式用 ButtonFace(rgb(107,107,107)) 盖住壳 */
.${NS}-capsule-mini{display:inline-flex;align-items:center;gap:6px;min-width:0;max-width:100%;height:100%;padding:0 10px 0 8px;margin:0;border:0;border-radius:inherit;background:transparent;color:inherit;font:var(--dsw-font-xs-13,13px/20px system-ui);text-align:left;white-space:nowrap;cursor:pointer;}
.${NS}-capsule-mini:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,.08));}
.${NS}-capsule-mini:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:-2px;}
.${NS}-capsule-mini-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary);}
/* 16px 图标槽：状态图标（进行中=旋转圆圈）；hover/focus 淡入「展开」图标（ZCode morph） */
.${NS}-capsule-glyph{position:relative;flex:none;width:16px;height:16px;color:var(--dsw-alias-label-tertiary);}
.${NS}-capsule-glyph>svg{position:absolute;inset:0;transition:opacity .15s;}
.${NS}-capsule-glyph>svg[data-glyph="expand"]{opacity:0;}
.${NS}-capsule-mini[data-state="active"] .${NS}-capsule-glyph{color:var(--dsw-alias-state-business-primary,#4f8cff);}
.${NS}-capsule-mini[data-state="done"] .${NS}-capsule-glyph{color:var(--dsw-alias-state-success-primary);}
.${NS}-capsule-mini:hover .${NS}-capsule-glyph>svg[data-glyph="state"],.${NS}-capsule-mini:focus-visible .${NS}-capsule-glyph>svg[data-glyph="state"]{opacity:0;}
.${NS}-capsule-mini:hover .${NS}-capsule-glyph>svg[data-glyph="expand"],.${NS}-capsule-mini:focus-visible .${NS}-capsule-glyph>svg[data-glyph="expand"]{opacity:1;}
/* loading 圆圈：currentColor → 品牌色 token，浅/深主题自动跟随；reduced-motion 下停转只留静态环 */
.${NS}-capsule-spinner{animation:${NS}-spin .9s linear infinite;transform-origin:50% 50%;}
@keyframes ${NS}-spin{to{transform:rotate(360deg);}}
.${NS}-capsule-count{flex:none;background:none;padding:0;font-family:inherit;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:20px;font-weight:400;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-tertiary);}
/* 视觉隐藏：给读屏的状态文案（listitem 不能用 aria-label） */
.${NS}-sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0;}
/* 展开面板：header 行下方的下拉层，宽 320、只有列表滚动 */
.${NS}-capsule-panel{position:absolute;top:calc(100% + 8px);right:0;z-index:30;display:flex;flex-direction:column;width:320px;max-width:calc(100vw - 32px);max-height:min(64vh,32rem);max-height:min(64dvh,32rem);border-radius:var(--dsw-radius-lg,16px);overflow:hidden;backdrop-filter:var(--dsw-menu-backdrop-filter,blur(40px) saturate(150%));-webkit-backdrop-filter:var(--dsw-menu-backdrop-filter,blur(40px) saturate(150%));--dsw-elevation-stroke-color:var(--dsw-alias-border-l1);}
/* 自动展开（空间够）：面板宽度收进正文右侧留白，不越过正文列压到会话文字 */
.${NS}-capsule-panel.${NS}-capsule-panel-roomy{width:min(320px,max(200px,calc((100vw - 760px)/2 - 16px)));}
.${NS}-capsule-head{display:flex;align-items:center;gap:8px;flex:none;height:32px;padding:0 8px;color:inherit;font:var(--dsw-font-xs-13,13px/20px system-ui);}
.${NS}-capsule-head-icon{flex:none;color:var(--dsw-alias-label-tertiary);}
.${NS}-capsule-head-title{flex:none;font-weight:500;color:var(--dsw-alias-label-primary);}
.${NS}-capsule-head .${NS}-capsule-count{margin-left:auto;}
/* 头固定、只有列表滚动 */
.${NS}-capsule-list{list-style:none;margin:0;padding:0 8px 8px;min-height:0;flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:2px;}
.${NS}-capsule-item{display:flex;align-items:flex-start;gap:8px;min-height:32px;padding:6px 8px;border-radius:var(--dsw-radius-sm,8px);font:var(--dsw-font-xs-13,13px/20px system-ui);}
.${NS}-capsule-item:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.12));}
.${NS}-capsule-item-icon{flex:none;margin-top:3px;color:var(--dsw-alias-label-tertiary);}
.${NS}-capsule-item[data-status="in_progress"] .${NS}-capsule-item-icon{color:var(--dsw-alias-state-business-primary,#4f8cff);}
.${NS}-capsule-item[data-status="completed"] .${NS}-capsule-item-icon{color:var(--dsw-alias-state-success-primary);}
.${NS}-capsule-item-text{min-width:0;flex:1;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow-wrap:anywhere;color:var(--dsw-alias-label-secondary);}
.${NS}-capsule-item[data-status="completed"] .${NS}-capsule-item-text{text-decoration:line-through;text-decoration-color:var(--dsw-alias-border-l2,rgba(128,128,128,.5));}
@media (prefers-reduced-motion:reduce){.${NS}-capsule,.${NS}-capsule-glyph>svg,.${NS}-caret>svg,.${NS}-titlebar-sess-caret{transition:none;}.${NS}-capsule-spinner,.${NS}-row-spin,.${NS}-titlebar-spin{animation:none;}}
/* 标题栏组合：📁 工作区名 /（会话名由宿主画，我们只补触发器与分隔符） */
.${NS}-titlebar{display:inline-flex;align-items:center;gap:6px;min-width:0;}
.${NS}-titlebar-icon{display:inline-flex;align-items:center;justify-content:center;flex:none;width:24px;height:24px;border:0;border-radius:var(--dsw-radius-sm,8px);background:transparent;color:var(--dsw-alias-label-tertiary,#9b9ba3);cursor:pointer;padding:0;}
.${NS}-titlebar-icon:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));color:var(--dsw-alias-label-secondary,#c9c9cf);}
.${NS}-titlebar-icon:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:-2px;}
/* 工作区：📁 + 名称是一个整体、一个按钮（照宿主可点标题的观感：transparent、radius-md、hover 用主题 token） */
.${NS}-titlebar-ws{display:inline-flex;align-items:center;gap:6px;min-width:0;max-width:min(280px,34vw);border:0;border-radius:var(--dsw-radius-md,12px);background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer;padding:4px 8px;margin:0 -8px;font:inherit;font-size:var(--dsw-font-s-14-font-size,14px);line-height:20px;text-align:left;}
.${NS}-titlebar-ws:hover{background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,currentColor 12%,transparent));}
.${NS}-titlebar-ws:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:-2px;}
.${NS}-titlebar-ws-icon{flex:none;color:var(--dsw-alias-label-tertiary,currentColor);}
.${NS}-titlebar-ws-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
/* 宿主有会话标题时：只补分隔符（标题由宿主画）。
   左右间距对齐（2026-11-08 修正）：宿主侧标题前有 titleCluster padding-left:4px + crumb padding-left:8px ≈12px，
   而左侧工作区按钮 padding-right:8px 被自身 margin:0 -8px 抵消，只剩 flex gap 6px → 原始「左小右大」。
   故把 margin-right 从旧的 4px 收成 -1px、并加 margin-left 1px，两侧都落到 ~7px。 */
.${NS}-titlebar-sep-host{display:none;color:var(--dsw-alias-label-caption,currentColor);font-size:var(--dsw-font-s-14-font-size,14px);line-height:20px;margin:0 -1px 0 1px;}
header:has([class*="crumbCurrent"]) .${NS}-titlebar-sep-host{display:inline;}
/* 空白态（宿主不画标题）：补「/ 会话名」，保持「工作区 / 会话」完整 */
.${NS}-titlebar-sess-wrap{display:none;align-items:center;gap:4px;min-width:0;}
header:not(:has([class*="crumbCurrent"])) .${NS}-titlebar-sess-wrap{display:inline-flex;}
.${NS}-titlebar-sep{color:var(--dsw-alias-label-caption,currentColor);font-size:var(--dsw-font-s-14-font-size,14px);line-height:20px;}
.${NS}-titlebar-sess{min-width:0;max-width:min(220px,32vw);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary);font-size:var(--dsw-font-s-14-font-size,14px);line-height:20px;padding:4px 8px;margin:0 -8px;border-radius:var(--dsw-radius-md,12px);}
/* 空白态的会话名是按钮（可点 → 打开会话下拉）；名字右侧补下拉图标，点它同样开会话菜单 */
.${NS}-titlebar-sess-btn{display:inline-flex;align-items:center;gap:4px;border:0;background:transparent;cursor:pointer;text-align:left;font-family:inherit;}
.${NS}-titlebar-sess-text{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
/* 下拉图标：菜单打开时旋转 180°（⌄ → ⌃），带缓动 */
.${NS}-titlebar-sess-caret{flex:none;color:var(--dsw-alias-label-secondary,currentColor);transition:transform .2s cubic-bezier(.2,.8,.2,1),color .15s ease;}
.${NS}-titlebar-sess-btn:hover .${NS}-titlebar-sess-caret{color:var(--dsw-alias-label-primary,currentColor);}
.${NS}-titlebar-sess-btn[aria-expanded="true"] .${NS}-titlebar-sess-caret{transform:rotate(180deg);}
.${NS}-titlebar-sess-btn:hover{background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,currentColor 12%,transparent));}
.${NS}-titlebar-sess-btn:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:-2px;}
/* 会话名右侧的展开图标：完全照抄官方小图标按钮（ghost button）——
   28×28、radius-sm、transparent、hover 走 --dsw-alias-interactive-bg-hover（主题自适应，不要写死色值）；
   margin-left 负值把图标往会话标题拉近一点（⌄ 恒在最左紧贴标题；28px 按钮图标居中、左右各~6px 死区，
   叠加宿主 crumb padding-right:8px + titleCluster gap:10px，实测需 -20px 才能把箭头墨迹拉到离标题约 8px） */
.${NS}-caret{width:28px;height:28px;flex:none;border-radius:var(--dsw-radius-sm,8px);color:var(--dsw-alias-label-secondary,currentColor);margin-left:-20px;}
/* 箭头本身：菜单打开时旋转 180°（⌄ → ⌃），带缓动 */
.${NS}-caret>svg{transition:transform .2s cubic-bezier(.2,.8,.2,1);transform-origin:50% 50%;}
.${NS}-caret[aria-expanded="true"]>svg{transform:rotate(180deg);}
/* 悬停态去掉箭头上的底色/阴影，只保留颜色加深作为可点反馈 */
.${NS}-caret:hover{background:transparent;box-shadow:none;color:var(--dsw-alias-label-primary,currentColor);}
/* 会话标题右侧的「运行中」动效：与下拉里「进行中」同一个旋转 loading 圆圈（品牌主题色）。
   位置：排版上恒在 ⌄ 箭头右侧，自然紧挨（不叠负 margin）。 */
.${NS}-titlebar-running{display:inline-flex;align-items:center;justify-content:center;flex:none;width:16px;height:16px;margin:0;color:var(--dsw-alias-state-business-primary,#4f8cff);}
/* 导航关闭（无 ⌄）时，运行中动效单独占原位置，贴紧标题 */
.${NS}-titlebar-running-solo{margin-left:-10px;}
.${NS}-titlebar-spin{flex:none;width:14px;height:14px;color:inherit;animation:${NS}-spin .9s linear infinite;transform-origin:50% 50%;}
/* 宿主会话标题：官方 .crumbCurrent 是 cursor:default，我们只把它改成可点并补 hover 背景
   （官方 hover 规则是 button.crumb:hover，标题是 span，拿不到） */
header [class*="crumbCurrent"].${NS}-crumb{cursor:pointer;}
header [class*="crumbCurrent"].${NS}-crumb:hover{background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,currentColor 12%,transparent));}
header [class*="crumbCurrent"].${NS}-crumb:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:-2px;}
/* 没有工作区名时（无工作区）：不显示分隔符与我们的会话名，避免出现悬空的「/」 */
.${NS}-no-ws .${NS}-titlebar-sep-host,.${NS}-no-ws .${NS}-titlebar-sess-wrap{display:none;}
/* 标题栏次要项收起：宿主第一行的「智能体团队」「标准模式」在收起态隐藏，
   只留我们的小下拉按钮（功能不丢：下拉里仍能打开团队面板 / 查看预设） */
.${NS}-extras{display:inline-flex;align-items:center;flex:none;-webkit-app-region:no-drag;}
.${NS}-extras-btn{width:28px;height:28px;flex:none;display:inline-flex;align-items:center;justify-content:center;border:none;border-radius:var(--dsw-radius-sm,8px);background:transparent;color:var(--dsw-alias-label-secondary,currentColor);cursor:pointer;padding:0;}
.${NS}-extras-btn:hover{background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,currentColor 12%,transparent));color:var(--dsw-alias-label-primary,currentColor);}
.${NS}-extras-btn:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:-2px;}
header.${NS}-extras-collapsed div[class*="_headerActions"] [data-team-action],
header.${NS}-extras-collapsed div[class*="_headerActions"] span[class*="_label"]{display:none;}
/* 后台任务胶囊（宿主 job-list 插件挂在同一个 header.actions 槽）由本插件接管：
   运行中/历史数量移入「标题栏选项」下拉，收起态把宿主原始胶囊藏掉，避免标题行出现两套入口。
   本槽内只有 jobs 的根是 <div>（SessionMenu/HeaderExtras 都是 <span>），故按 div>button 精准命中。 */
header.${NS}-extras-collapsed [data-slot="conversation.session.header.actions"] > div:has(> button[class*="_trigger"]){display:none;}
/* 设置页：排版尺度对齐官方设置区（section 标题 13/600、条目标题 13/400、说明 12/18 secondary、
   发丝分隔线而不是卡片边框）——官方参照：settings-subagent .heading/.toggleRow、
   settings-general DeveloperToolsRow .title/.description、settings-theme .group */
.${NS}-set{display:flex;flex-direction:column;}
.${NS}-set h2{margin:0 0 4px;font-size:var(--dsw-font-xs-13-font-size,13px);font-weight:600;line-height:20px;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-set .${NS}-set-sub{margin:0 0 4px;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-label-secondary,#c9c9cf);}
.${NS}-set-row{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:12px 0;border-bottom:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));}
.${NS}-set-row:last-child{border-bottom:none;}
.${NS}-set-row-title{font-size:var(--dsw-font-xs-13-font-size,13px);font-weight:400;line-height:20px;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-set-row-desc{margin-top:2px;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-label-secondary,#c9c9cf);}
.${NS}-switch{flex:none;position:relative;width:36px;height:20px;border-radius:10px;background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.35));box-shadow:inset 0 0 0 .5px var(--dsw-alias-border-l2,rgba(128,128,128,.25));border:none;cursor:pointer;transition:background .18s,box-shadow .18s;padding:0;}
.${NS}-switch[aria-checked="true"]{background:var(--dsw-alias-state-business-primary,#4f8cff);}
.${NS}-switch::after{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:var(--dsw-alias-bg-base,#fff);transition:transform .18s;box-shadow:0 1px 3px rgba(0,0,0,.3);}
.${NS}-switch[aria-checked="true"]::after{transform:translateX(16px);}
/* 侧栏收起清轨：兜底展开按钮直接作为 📁 工作区按钮的兄弟节点插进标题栏 flex 流。
   位置交给布局（align-items:center + gap:6px），不写 fixed 坐标、不算 rect —— 既不会与 📁 重叠，
   也不会因写宿主样式触发自己的 MutationObserver 自激。qol / 旧包在场时隐藏。 */
.${NS}-rail-btn{flex:none;display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-tertiary,currentColor);cursor:pointer;padding:0;line-height:1;}
/* 用户要求：图标整体旋转 180°，方框里的竖线朝右（暗示向右侧展开）。 */
.${NS}-rail-btn svg{width:16px;height:16px;display:block;transform:rotate(180deg);}
.${NS}-rail-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-label-secondary,currentColor);}
.${NS}-rail-btn:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:2px;}
/* 标题栏不存在时（空白态 / 关掉标题栏导航）才退回左上角 fixed 浮块，保证仍有展开入口。 */
.${NS}-rail-btn[data-free="1"]{position:fixed;left:8px;top:8px;z-index:80;}
/* 工作区按钮原本 margin-left:-8px 抵消自身 padding；前面多了按钮时撤掉，免得两个按钮贴一起。 */
html.${NS}-rail-on .${NS}-titlebar-ws{margin-left:0;}
/* 收起态整组左移：宿主 crumb padding:4px 8px + titleCluster gap:10px ≈18px，
   再叠加上面撤掉的 8px 负 margin ≈26px 空白。按截图实测（DPR=2）逐轮收敛：
   竖线→内容原本 53 设备像素；左移 20px 后剩 13（6.5 CSS px），但按钮↔📁 有 24，
   两侧不对称；回调到 14px 后左侧 ≈25 设备像素，与右侧 24 对称（各 ≈12 CSS px）。
   负 margin 加在第一个 flex item 上带动整组，不改按钮与 📁 的相对间距；
   data-free=1 的 fixed 浮块不适用。 */
html.${NS}-rail-on .${NS}-rail-btn[data-free="0"]{margin-left:-14px;}
/* 收起态悬浮浮层：悬浮展开按钮时贴左缘弹出「工作区 / 会话」列表，鼠标可移入点选。
   纯 DOM 节点（按钮本身不占 slot），portal 到 body，position:fixed 由 railFlyPosition() 定位。 */
.${NS}-rail-flyout{position:fixed;z-index:1090;display:none;flex-direction:column;width:260px;max-height:min(70vh,520px);padding:6px;overflow:auto;border-radius:12px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.25));background:var(--dsw-alias-bg-base,#fff);color:var(--dsw-alias-text-primary,#333);box-shadow:0 12px 32px rgba(0,0,0,.18);}
.${NS}-rail-flyout[data-on="1"]{display:flex;}
.${NS}-rail-flyout-title{margin:6px 8px 4px;font-size:11px;line-height:1.4;color:var(--dsw-alias-label-tertiary,currentColor);}
.${NS}-rail-flyout-row{display:flex;align-items:center;gap:8px;width:100%;padding:6px 8px;border:0;border-radius:8px;background:transparent;color:inherit;font:inherit;font-size:13px;line-height:1.35;text-align:left;cursor:pointer;}
.${NS}-rail-flyout-row:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));}
.${NS}-rail-flyout-row[data-current="1"]{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));font-weight:600;}
.${NS}-rail-flyout-ic{flex:none;display:inline-flex;width:16px;height:16px;color:var(--dsw-alias-label-tertiary,currentColor);}
.${NS}-rail-flyout-ic svg{width:16px;height:16px;display:block;}
.${NS}-rail-flyout-dot{flex:none;width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-label-tertiary,currentColor);opacity:.35;}
.${NS}-rail-flyout-dot[data-status="ongoing"]{background:var(--dsw-alias-state-business-primary,#4f8cff);opacity:1;}
.${NS}-rail-flyout-dot[data-status="warning"]{background:var(--dsw-alias-state-warning-primary,#e0a010);opacity:1;}
.${NS}-rail-flyout-dot[data-status="done"]{background:var(--dsw-alias-state-success-primary,#31a05f);opacity:1;}
.${NS}-rail-flyout-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.${NS}-rail-flyout-time{flex:none;font-size:11px;color:var(--dsw-alias-label-tertiary,currentColor);}
.${NS}-rail-flyout-sep{height:1px;margin:4px 8px;background:var(--dsw-alias-border-l2,rgba(127,127,127,.25));}
.${NS}-rail-flyout-empty{padding:4px 8px 8px;font-size:12px;color:var(--dsw-alias-label-tertiary,currentColor);}
`;

    function installStyles() {
      if (typeof document === 'undefined') return;
      let el = document.getElementById(`${NS}-styles`);
      if (!el) {
        el = document.createElement('style');
        el.id = `${NS}-styles`;
        document.head.appendChild(el);
      }
      // client-hmr 只热换 JS 模块，旧的 <style> 会残留首次加载时的 CSS。
      // 每次 apply 都用最新 STYLE_TEXT 刷新，否则新增的 CSS 规则（月牙/时间列等）永远不生效。
      if (el.textContent !== STYLE_TEXT) el.textContent = STYLE_TEXT;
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
      titlebarSel: `.${NS}-titlebar`,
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

    let railState = null; // { ctx, sources, obs, btn, originals, onDomReady, onResize, onDocDown, onKey, unsubs, flyEl, flyOpen, flyOpenTimer, flyCloseTimer }

    function railLegacyPresent() {
      if (window[RAIL.legacySentinel]) return true;
      if (document.getElementById(RAIL.legacyBtnId)) return true;
      return document.querySelector(RAIL.legacyCss) !== null;
    }

    function railOfficialToggle() {
      const scope = document.querySelector(RAIL.frameSel);
      if (!scope) return null;
      for (const b of scope.querySelectorAll('button[aria-label]')) {
        if (b.classList.contains('astb-sidebar-toggle')) continue;
        const label = String(b.getAttribute('aria-label') || '');
        if (/打开|展开|open|expand/i.test(label) && !/收起|collapse/i.test(label)) return b;
      }
      return null;
    }

    function railExpandSidebar() {
      const qol = document.querySelector(RAIL.qolSel);
      if (qol) { qol.click(); return true; }
      const tgl = railOfficialToggle();
      if (tgl) { tgl.click(); return true; }
      return false;
    }

    function railEnsureButton() {
      // HMR 后 DOM 里的旧按钮带着旧闭包的监听（hover 会调到已废弃的 railState），
      // 一律拆掉重建，保证监听绑在本实例上。
      const stale = document.getElementById(RAIL.btnId);
      if (stale) {
        try { stale.remove(); } catch (_) { /* ignore */ }
      }
      const btn = document.createElement('button');
      btn.id = RAIL.btnId;
      btn.className = `${NS}-rail-btn`;
      btn.type = 'button';
      btn.title = t('rail.expand');
      btn.setAttribute('aria-label', t('rail.expand'));
      btn.innerHTML = RAIL.iconSvg;
      btn.style.display = 'none';
      btn.addEventListener('click', () => {
        try {
          railExpandSidebar();
        } catch (e) {
          console.warn(LOG, 'rail: expand failed:', e?.message ?? e);
        }
      });
      document.body.appendChild(btn);
      return btn;
    }

    // 直接把按钮挂进标题栏 flex 流（📁 工作区按钮左边），位置由布局决定，不算坐标、不写宿主样式。
    // React 重渲染可能重建标题栏，故每轮比对父节点；已就位就不写 DOM，避免触发自己的 observer 自激。
    function railMountButton(btn) {
      const host = document.querySelector(RAIL.titlebarSel);
      const parent = host || document.body;
      if (btn.parentElement !== parent) parent.prepend(btn);
      const free = host ? '0' : '1';
      if (btn.dataset.free !== free) btn.dataset.free = free;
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
        const built = buildSessionRows({ ctx: state.ctx, wsSnap, sessSnap, data, wsId: currentWsId, currentId, official: true, statuses: null });
        rows = built.rows;
        if (built.wsId) currentWsId = built.wsId;
      } else {
        currentWsId = findWorkspaceIdOfSession(data, currentId) ?? ((data?.workspaces ?? [])[0]?.id ?? null);
        wsItems = (data?.workspaces ?? []).map((w) => ({ id: w.id, main: w.title || basename(w.path) || w.id }));
        const built = buildSessionRows({ ctx: state.ctx, wsSnap: null, sessSnap: null, data, wsId: currentWsId, currentId, official: false, statuses: null });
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
        const dot = doc.createElement('span');
        dot.className = `${NS}-rail-flyout-dot`;
        dot.dataset.status = row.status || 'idle';
        btn.appendChild(dot);
      }
      const name = doc.createElement('span');
      name.className = `${NS}-rail-flyout-name`;
      name.textContent = row.main || '';
      btn.appendChild(name);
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
      return btn;
    }

    function railFlyRender(state) {
      const el = state.flyEl;
      if (!el) return;
      const doc = el.ownerDocument || document;
      const { wsItems, rows, currentWsId } = railFlyData(state);
      const frag = doc.createDocumentFragment();
      const head = (text) => {
        const h4 = doc.createElement('div');
        h4.className = `${NS}-rail-flyout-title`;
        h4.textContent = text;
        return h4;
      };
      const sep = () => {
        const d = doc.createElement('div');
        d.className = `${NS}-rail-flyout-sep`;
        return d;
      };
      frag.appendChild(head(t('rail.flyout.workspaces')));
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
      frag.appendChild(head(t('rail.flyout.sessions')));
      for (const r of rows) {
        frag.appendChild(railFlyRow(doc, state, { main: r.main, time: r.time, status: r.status, current: r.current, onSelect: r.onSelect }));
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
      const btn = state.btn;
      if (!el || !btn) return;
      const r = btn.getBoundingClientRect();
      const vw = document.documentElement.clientWidth || window.innerWidth || 1024;
      const vh = document.documentElement.clientHeight || window.innerHeight || 768;
      const width = Math.min(RAIL.flyWidth, Math.max(200, vw - 16));
      // 收起态按钮贴左缘 → 浮层也贴左缘；rect 全 0（jsdom / 未布局）时退回静态位置。
      const left = Math.max(8, Math.min(Math.round(r.left || 8), vw - 8 - width));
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

    function railFlyOpen(state) {
      if (!state || railState !== state) return;
      if (!readBoolPref(PREF_KEYS.railFlyout, true)) return;
      const btn = state.btn;
      if (!btn || btn.style.display === 'none') return;
      const el = railFlyEnsure(state);
      state.flyOpen = true;
      railFlyRender(state);
      railFlyPosition(state);
      if (el.dataset.on !== '1') el.dataset.on = '1';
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
      if (!readBoolPref(PREF_KEYS.railFlyout, true)) {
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
      if (state.flyOpen && !state.flyCloseTimer) {
        state.flyCloseTimer = setTimeout(() => {
          state.flyCloseTimer = 0;
          railFlyClose(state);
        }, RAIL.flyCloseDelay);
      }
    }

    function railPatchFrame() {
      if (!railState) return;
      const el = document.querySelector(RAIL.frameSel);
      const btn = railState.btn;
      const legacy = railLegacyPresent();
      const qol = document.querySelector(RAIL.qolSel);
      // 旧包或 qol 汉堡在场 → 隐藏兜底按钮，避免出现两个展开入口。
      const show = !!el && !legacy && !qol;
      railMountButton(btn);
      // 展开态 / qol / 旧包在场时不显示按钮，浮层也一并收起。
      if (!show) railFlyClose(railState);
      const display = show ? '' : 'none';
      if (btn.style.display !== display) btn.style.display = display;
      const on = show ? '1' : '0';
      if (btn.dataset.on !== on) btn.dataset.on = on;
      // onClass 收起态标记：撤掉工作区按钮的负 margin，避免两个按钮贴一起。
      const root = document.documentElement;
      if (root.classList.contains(RAIL.onClass) !== show) root.classList.toggle(RAIL.onClass, show);
      if (show && railState.flyOpen) railFlyPosition(railState);
      if (legacy || !el) return;
      const cur = el.style.gridTemplateColumns || '';
      const m = cur.match(/^(\S+)\s+([\s\S]+)$/);
      if (!m || m[1] === '0px') return;
      // 记下改前的值，关闭开关/卸载时用来还原宿主原样。
      if (!railState.originals.has(el)) railState.originals.set(el, cur);
      el.style.setProperty('grid-template-columns', '0px ' + m[2], 'important');
    }

    function railStop() {
      if (!railState) return;
      const state = railState;
      railState = null;
      try { state.obs.disconnect(); } catch (_) { /* ignore */ }
      // 浮层相关：定时器、文档监听、数据订阅、节点本身都要清干净（DOM 级没有 effect cleanup）。
      if (state.flyOpenTimer) clearTimeout(state.flyOpenTimer);
      if (state.flyCloseTimer) clearTimeout(state.flyCloseTimer);
      if (state.onDocDown) document.removeEventListener('pointerdown', state.onDocDown, true);
      if (state.onKey) document.removeEventListener('keydown', state.onKey);
      for (const un of state.unsubs ?? []) {
        try { if (typeof un === 'function') un(); } catch (_) { /* ignore */ }
      }
      try { if (state.flyEl) state.flyEl.remove(); } catch (_) { /* ignore */ }
      state.flyEl = null;
      try { document.getElementById(RAIL.flyId)?.remove(); } catch (_) { /* ignore */ }
      if (state.onResize) window.removeEventListener('resize', state.onResize);
      try { document.documentElement.classList.remove(RAIL.onClass); } catch (_) { /* ignore */ }
      if (state.onDomReady) document.removeEventListener('DOMContentLoaded', state.onDomReady);
      // 只还原仍是「我们写的 important 0px」的元素；宿主已重新接管时强行覆盖反而会破坏布局。
      for (const [el, original] of state.originals) {
        try {
          const cur = el.style.gridTemplateColumns || '';
          if (el.style.getPropertyPriority('grid-template-columns') === 'important' && /^0px\s/.test(cur)) {
            if (original === '') el.style.removeProperty('grid-template-columns');
            else el.style.setProperty('grid-template-columns', original);
          }
        } catch (e) {
          console.warn(LOG, 'rail: restore failed:', e?.message ?? e);
        }
      }
      state.originals.clear();
      try { state.btn.remove(); } catch (_) { /* ignore */ }
    }

    function railStart(ctx, sources) {
      if (railState) return;
      if (railLegacyPresent()) {
        console.log(LOG, 'rail: legacy dsh-rail-zero active, stand down');
        return;
      }
      const btn = railEnsureButton();
      // 悬浮唤出浮层（按钮每次都是新建的，直接绑）。
      btn.addEventListener('mouseenter', () => railFlyHover(true));
      btn.addEventListener('mouseleave', () => railFlyHover(false));
      // HMR 留下的旧浮层节点同样带旧监听，拆掉让 railFlyEnsure 重建。
      try { document.getElementById(RAIL.flyId)?.remove(); } catch (_) { /* ignore */ }
      const obs = new MutationObserver(() => {
        try {
          railPatchFrame();
        } catch (e) {
          console.warn(LOG, 'rail: patch failed:', e?.message ?? e);
        }
      });
      const onResize = () => {
        try {
          railPatchFrame();
        } catch (e) {
          console.warn(LOG, 'rail: resize failed:', e?.message ?? e);
        }
      };
      // 点浮层外面 / 按 Esc 收起；点按钮与浮层内部不关（按钮自己的 click 是「展开侧栏」）。
      const onDocDown = (e) => {
        const st = railState;
        if (!st || !st.flyOpen) return;
        const target = e.target;
        if (st.btn && st.btn.contains(target)) return;
        if (st.flyEl && st.flyEl.contains(target)) return;
        railFlyClose(st);
      };
      const onKey = (e) => {
        const st = railState;
        if (!st || !st.flyOpen) return;
        if (e.key === 'Escape') railFlyClose(st);
      };
      document.addEventListener('pointerdown', onDocDown, true);
      document.addEventListener('keydown', onKey);
      const unsubs = [];
      const refresh = () => {
        if (railState && railState.flyOpen) railFlyRender(railState);
      };
      for (const src of [sources && sources.workspaces, sources && sources.sessions]) {
        if (src && typeof src.subscribe === 'function') {
          try { unsubs.push(src.subscribe(refresh)); } catch (_) { /* ignore */ }
        }
      }
      try { unsubs.push(store.subscribe(refresh)); } catch (_) { /* ignore */ }
      try { unsubs.push(viewSessionStore.subscribe(refresh)); } catch (_) { /* ignore */ }
      const state = { ctx, sources: sources || {}, obs, btn, originals: new Map(), onDomReady: null, onResize, onDocDown, onKey, unsubs, flyEl: null, flyOpen: false, flyOpenTimer: 0, flyCloseTimer: 0 };
      railState = state;
      window.addEventListener('resize', onResize);
      const start = () => {
        if (railState !== state) return; // 启动前已被关掉
        obs.observe(document.body, {
          attributes: true,
          attributeFilter: ['style', 'data-sidebar-collapsed'],
          childList: true,
          subtree: true,
        });
        railPatchFrame();
      };
      if (document.body) start();
      else {
        state.onDomReady = () => { state.onDomReady = null; start(); };
        document.addEventListener('DOMContentLoaded', state.onDomReady, { once: true });
      }
    }

    // 设置页第 7 个开关走 prefs 订阅：关闭即时停，卸载时由 fiber disposer 完整还原。
    function installCollapsedRail(ctx, sources) {
      const sync = () => {
        if (readBoolPref(PREF_KEYS.railZero, true)) railStart(ctx, sources);
        else railStop();
        // 浮层开关关掉 → 立即收起已弹出的浮层（清轨本身不受影响）。
        if (!readBoolPref(PREF_KEYS.railFlyout, true)) railFlyClose(railState);
      };
      sync();
      prefListeners.add(sync);
      ctx.effect(() => () => {
        prefListeners.delete(sync);
        railStop();
      }, 'dsh-cockpit: collapsed rail');
    }

    // ---------- 图标（16px inline SVG） ----------

    function IconFolder({ className }) {
      // 官方侧栏工作区文件夹图标（16×16 stroke-width 1，与左侧栏完全一致）
      return h(
        'svg',
        { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', xmlns: 'http://www.w3.org/2000/svg', 'aria-hidden': true, 'stroke-width': 1, className },
        h('path', { d: 'M1.50439 3.11059C1.50439 2.55831 1.95211 2.1106 2.50439 2.1106H5.43389C5.67773 2.1106 5.91318 2.19969 6.09593 2.36113L7.71649 3.79265C7.89924 3.95409 8.1347 4.04319 8.3785 4.04319H13.4958C14.0481 4.04319 14.4958 4.4909 14.4958 5.04319V12.8894C14.4958 13.4417 14.0481 13.8894 13.4958 13.8894H2.50439C1.95211 13.8894 1.50439 13.4417 1.50439 12.8894V4.04319V3.11059Z', stroke: 'currentColor' }),
      );
    }

    function IconFolderOpen({ className }) {
      // 官方侧栏「打开的文件夹」图标（16×16，与 IconFolder 同一套 primitives 资源）：
      // 宿主侧栏 row.expanded 时用它；前盖 16% 填充 + 轮廓，形成开盖观感。
      return h(
        'svg',
        { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', xmlns: 'http://www.w3.org/2000/svg', 'aria-hidden': true, className },
        h('path', { d: 'M2.55912 7.93683C2.67584 7.49906 3.0723 7.19446 3.52536 7.19446H13.6491C14.3061 7.19446 14.7846 7.81725 14.6153 8.45209L13.4411 12.856C13.3244 13.2938 12.9279 13.5984 12.4748 13.5984H2.35113C1.69411 13.5984 1.21562 12.9756 1.38489 12.3407L2.55912 7.93683Z', fill: 'currentColor', opacity: 0.16 }),
        h('path', { d: 'M13.6491 6.69446C14.6346 6.69453 15.3522 7.62895 15.0983 8.58118L13.9245 12.9845C13.7494 13.6412 13.1539 14.0988 12.4743 14.0988H2.35126C1.36574 14.0988 0.648153 13.1643 0.902044 12.212L2.07587 7.80774C2.25102 7.15128 2.84567 6.69455 3.52509 6.69446H13.6491ZM3.52509 7.69446C3.29865 7.69455 3.10004 7.84674 3.04169 8.06555L1.86786 12.4698C1.78345 12.7872 2.02285 13.0988 2.35126 13.0988H12.4743C12.7007 13.0988 12.8992 12.9463 12.9577 12.7277L14.1325 8.32336C14.2171 8.00598 13.9776 7.69453 13.6491 7.69446H3.52509Z', fill: 'currentColor' }),
        h('path', { d: 'M4.7666 1.90137C5.13227 1.90144 5.48571 2.03525 5.75977 2.27734L7.27246 3.61328C7.36379 3.69382 7.48174 3.73828 7.60352 3.73828H12.3994C13.2276 3.73841 13.8993 4.41005 13.8994 5.23828V6.7168C13.8183 6.70327 13.735 6.69436 13.6494 6.69434H12.8994V5.23828C12.8993 4.96233 12.6754 4.73841 12.3994 4.73828H7.60352C7.23781 4.73828 6.88446 4.60438 6.61035 4.3623L5.09766 3.02637C5.00636 2.94576 4.88838 2.90144 4.7666 2.90137H2.0498C1.77366 2.90137 1.5498 3.12523 1.5498 3.40137V9.78223L0.902344 12.2119C0.648452 13.1642 1.36604 14.0986 2.35156 14.0986H2.0498C1.2214 14.0986 0.549838 13.427 0.549805 12.5986V3.40137C0.549805 2.57294 1.22138 1.90137 2.0498 1.90137H4.7666Z', fill: 'currentColor' }),
      );
    }

    function IconChevronDown({ size = 14, className }) {
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': 2,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
          'aria-hidden': true,
          className,
        },
        h('path', { d: 'm6 9 6 6 6-6' }),
      );
    }

    function IconCheck() {
      return h(
        'svg',
        { className: `${NS}-check`, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': true },
        h('path', { d: 'M20 6 9 17l-5-5' }),
      );
    }

    function IconPlus() {
      // 16×16 加号，与 IconFolder 同风格（currentColor stroke）
      return h(
        'svg',
        { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', xmlns: 'http://www.w3.org/2000/svg', 'aria-hidden': true, 'stroke-width': 1.5, 'stroke-linecap': 'round' },
        h('path', { d: 'M8 3.5v9M3.5 8h9', stroke: 'currentColor' }),
      );
    }

    // 标题栏次要项用的图标（lucide 同形描边，currentColor）
    function IconUsers(props) {
      return h(
        StrokeIcon,
        props,
        h('path', { d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2' }),
        h('circle', { cx: 9, cy: 7, r: 4 }),
        h('path', { d: 'M22 21v-2a4 4 0 0 0-3-3.87' }),
        h('path', { d: 'M16 3.13a4 4 0 0 1 0 7.75' }),
      );
    }

    function IconLock(props) {
      return h(
        StrokeIcon,
        props,
        h('rect', { x: 3, y: 11, width: 18, height: 11, rx: 2 }),
        h('path', { d: 'M7 11V7a5 5 0 0 1 10 0v4' }),
      );
    }

    // 后台任务：活动脉冲图标（lucide activity 同形）
    function IconActivity(props) {
      return h(
        StrokeIcon,
        props,
        h('path', { d: 'M22 12h-4l-3 9L9 3l-3 9H2' }),
      );
    }

    // 会话图标：聊天气泡（lucide message-square 同形），空闲会话的统一标识
    function IconMessage(props) {
      return h(
        StrokeIcon,
        props,
        h('path', { d: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z' }),
      );
    }

    // 空闲会话：琥珀色实心月牙（与左侧栏 idle 会话的视觉一致）。
    // 全库抠不到左栏那枚月牙的官方 SVG（来自外部皮肤注入），故用 mask 自绘：
    // 白色大圆减去右上的黑色小圆 → 缺口朝右上的月牙，颜色交给 currentColor/CSS。
    function IconMoon({ size = 14, className }) {
      const uid = useId().replace(/:/g, '');
      const maskId = `${NS}-moon-${uid}`;
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 16 16', xmlns: 'http://www.w3.org/2000/svg', 'aria-hidden': true, className },
        h('mask', { id: maskId },
          h('rect', { x: 0, y: 0, width: 16, height: 16, fill: 'black' }),
          h('circle', { cx: 8, cy: 8, r: 7, fill: 'white' }),
          h('circle', { cx: 12.2, cy: 4.6, r: 6.4, fill: 'black' }),
        ),
        h('rect', { x: 0, y: 0, width: 16, height: 16, fill: 'currentColor', mask: `url(#${maskId})` }),
      );
    }

    // 「竖向下拉」触发器：竖向滑杆（与会话的 ⌄ 区分开）
    function IconSliders(props) {      return h(
        StrokeIcon,
        props,
        h('path', { d: 'M4 21v-7' }),
        h('path', { d: 'M4 10V3' }),
        h('path', { d: 'M12 21v-9' }),
        h('path', { d: 'M12 8V3' }),
        h('path', { d: 'M20 21v-5' }),
        h('path', { d: 'M20 12V3' }),
        h('path', { d: 'M1 14h6' }),
        h('path', { d: 'M9 8h6' }),
        h('path', { d: 'M17 16h6' }),
      );
    }

    // 胶囊用的 lucide 同形描边图标（currentColor，颜色交给 CSS token）
    function StrokeIcon({ size = 16, className, children, ...rest }) {
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': 2,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
          'aria-hidden': true,
          className,
          ...rest,
        },
        children,
      );
    }

    function IconListChecks(props) {
      return h(
        StrokeIcon,
        props,
        h('path', { d: 'm3 17 2 2 4-4' }),
        h('path', { d: 'm3 7 2 2 4-4' }),
        h('path', { d: 'M13 6h8' }),
        h('path', { d: 'M13 12h8' }),
        h('path', { d: 'M13 18h8' }),
      );
    }

    // loading 圆圈：底环 25% 透明 + 一段圆弧，旋转由 CSS 驱动（颜色随 currentColor → 主题色）
    function IconSpinner(props) {
      return h(
        StrokeIcon,
        props,
        h('circle', { cx: 12, cy: 12, r: 9, opacity: 0.25 }),
        h('path', { d: 'M21 12a9 9 0 0 0-9-9' }),
      );
    }

    function IconCircle(props) {
      return h(StrokeIcon, props, h('circle', { cx: 12, cy: 12, r: 9 }));
    }

    function IconCheckCircle(props) {
      return h(
        StrokeIcon,
        props,
        h('circle', { cx: 12, cy: 12, r: 9 }),
        h('path', { d: 'm8.5 12.5 2.5 2.5 4.5-5' }),
      );
    }

    function IconMaximize(props) {
      return h(
        StrokeIcon,
        props,
        h('path', { d: 'M8 3H5a2 2 0 0 0-2 2v3' }),
        h('path', { d: 'M21 8V5a2 2 0 0 0-2-2h-3' }),
        h('path', { d: 'M3 16v3a2 2 0 0 0 2 2h3' }),
        h('path', { d: 'M16 21h3a2 2 0 0 0 2-2v-3' }),
      );
    }

    // ---------- 弹层基件（fixed 定位，不受 header overflow 裁剪） ----------

    /**
     * @param {'left'|'right'} align 弹层对齐方式：left = 左缘对齐触发器（默认），
     *   right = 会话菜单：优先左缘对齐会话标题开头，标题不够长时右缘对齐触发器
     */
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
      const inSafeZoneRef = useRef(() => false);
      inSafeZoneRef.current = (node) => {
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
        const enterSafe = () => {
          if (!s.enabled) return;
          if (s.closeTimer) { clearTimeout(s.closeTimer); s.closeTimer = 0; }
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
          if (inSafeZoneRef.current(e.target)) enterSafe();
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
    // 会话下拉每行最左的状态标识：
    // 空闲→琥珀实心月牙（与左侧栏一致）；等待审批/计划评审/待回答→黄点；运行中→旋转动画；完成未读→绿点
    function SessionStatusMark({ state }) {
      if (state === 'ongoing') {
        return h('span', { className: `${NS}-row-status` }, h(IconSpinner, { size: 14, className: `${NS}-row-spin` }));
      }
      if (state === 'warning' || state === 'done') {
        return h('span', { className: `${NS}-row-status` }, h('span', { className: `${NS}-dot`, 'data-state': state }));
      }
      return h('span', { className: `${NS}-row-status` }, h(IconMoon, { size: 14, className: `${NS}-row-moon` }));
    }

    function Menu({ pop, title, rows, actions, emptyText, loading, variant }) {
      if (!pop.open) return null;
      const renderRow = (row) =>
        row.divider
          ? h('div', { key: row.key, className: `${NS}-row-divider`, role: 'separator' })
          : h(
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
              row.status
                ? h(SessionStatusMark, { state: row.status })
                : row.icon
                  ? h(row.icon, row.iconProps)
                  : null,
              h('span', { className: `${NS}-row-text` },
                h('span', { className: `${NS}-row-main` }, row.main),
                row.sub ? h('span', { className: `${NS}-row-sub` }, row.sub) : null,
              ),
              row.time ? h('span', { className: `${NS}-row-time` }, row.time) : null,
              // 进行中：旋转 loading 圆圈（会话行已在最左统一表示状态，这里不再重复）
              !row.status && row.live && !row.current
                ? h(IconSpinner, { size: 14, className: `${NS}-row-spin` })
                : null,
              !row.status && row.current ? h(IconCheck) : null,
            );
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
     * 会话下拉的数据源：官方 store 优先（复刻侧栏 groupByWorkspace/sectionMembers 语义），
     * 否则回落 host 半 face.map()。
     * 会话作用域（⌄）与空白态标题栏（leading 槽里的会话名）共用这一份逻辑，避免两套语义。
     * @returns {{rows: Array, loading: boolean, wsId: string|null}}
     */
    function buildSessionRows({ ctx, wsSnap, sessSnap, data, wsId, currentId, official, statuses }) {
      let rows = [];
      const now = Date.now();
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
        rows = members.map((s) => {
          const st = statuses && statuses.get ? statuses.get(s.id) : null;
          const running = st ? st.running === true : s.running === true;
          return {
            key: s.id,
            main: s.blank ? t('session.new') : (s.displayTitle || s.title || '').trim() || t('session.untitled'),
            sub: '',
            current: s.id === currentId,
            live: running,
            status: stateOf(st, running),
            time: timeLabel(s.updatedAt, now),
            onSelect: () => openSession(ctx, s.id),
          };
        });
      } else {
        // 回落：host 半 face.map()（结构 {workspaces:[{id,title,path,sessionIds}],sessions:[...]}）
        const fallbackWsId = targetWsId ?? findWorkspaceIdOfSession(data, currentId);
        targetWsId = fallbackWsId ?? null;
        const ws = (data?.workspaces ?? []).find((w) => w.id === fallbackWsId);
        const inWs = new Set(ws?.sessionIds ?? []);
        rows = (data?.sessions ?? [])
          .filter((s) => s.id && inWs.has(s.id))
          .map((s) => ({
            key: s.id,
            main: s.title || basename(s.cwd) || s.id.slice(0, 8),
            sub: s.cwd || '',
            current: s.id === currentId,
            live: s.live === true,
            status: stateOf(null, s.live === true),
            time: timeLabel(s.updatedAt, now),
            onSelect: () => openSession(ctx, s.id),
          }));
        loading = !data && store.loading;
      }
      return { rows, loading, wsId: targetWsId };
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
      const navHover = usePref(PREF_KEYS.navHover, true);
      const hoverOpen = navEnabled && navHover;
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

      if (!navEnabled) return null;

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
        { className: `${NS}-titlebar${wsName ? '' : ` ${NS}-no-ws`}` },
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
      );
    }

    // ---------- 2. 会话切换（conversation.session.header.actions） ----------

    function SessionMenu({ ctx, face, sessionId, sources, useSessionStatus }) {
      const navEnabled = usePref(PREF_KEYS.navEnabled, true);
      const navHover = usePref(PREF_KEYS.navHover, true);
      const hoverOpen = navEnabled && navHover;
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

    // ---------- 3. 任务胶囊（conversation.session.header.utilities，session scope 自动注入 useProjection） ----------

    // 胶囊住在会话 header 的右对齐工具区（标题栏第二行右侧）；展开面板贴右缘落在
    // 正文右侧留白，空间够才自动展开，不够收成小胶囊 —— 不遮挡会话正文。

    const STATUS_LABEL_KEY = {
      completed: 'capsule.status.completed',
      in_progress: 'capsule.status.inProgress',
      pending: 'capsule.status.pending',
    };

    
    // 空间够（右侧留白放得下清单）才自动展开；不够就收成小胶囊，从根上不遮挡会话正文。
    // 阈值按「正文列约 760px 居中 + 两侧留白」估，窄屏一律折叠；面板宽度另由 roomy CSS 收进留白。
    const CAPSULE_ROOMY_PX = 1200;

    function Capsule({ useProjection, sessionId }) {
      const enabled = usePref(PREF_KEYS.capsuleEnabled, true);
      const todos = (typeof useProjection === 'function' ? useProjection('todos') : null) ?? [];
      // 展开态按会话隔离：每个 sessionId 一个 key，A 会话点开不会让 B 会话跟着开。
      // 用 usePref 订阅 key，切会话（key 变）会自动重读该会话自己的值，不残留也不串台。
      const variantKey = sessionId ? `${PREF_KEYS.capsuleVariant}.${sessionId}` : PREF_KEYS.capsuleVariant;
      const pinned = usePref(variantKey, 'mini') === 'panel';
      const capsuleAuto = usePref(PREF_KEYS.capsuleAuto, true);
      const [hovered, setHovered] = useState(false);
      const [roomy, setRoomy] = useState(false);
      // 面板 id 用 useId：多会话视图并存时不会撞重复 id，aria-controls 指向确定
      const panelId = `${NS}-panel-${useId()}`;
      // auto 开：空间够自动展开（落在留白不遮挡）；空间不够时不自动展开，但点击 mini /
      // hover 仍可主动展开查看 —— pinned 始终有效，会话隔离就靠这个按会话分 key 的记忆。
      // auto 关：docked=false，回到纯手动（pinned || hovered）。
      const docked = capsuleAuto && roomy;
      const expanded = pinned || hovered || docked;
      // Esc 收起：文档级监听（焦点不在胶囊上时也要能收）；输入区内的 Esc 不拦。
      // 胶囊本身被关掉时不挂监听，免得任意一次 Esc 都去改记忆。
      useEffect(() => {
        if (!enabled || !expanded) return undefined;
        const onKey = (e) => {
          if (e.key !== 'Escape') return;
          const el = e.target;
          if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
          setHovered(false);
          writePref(variantKey, 'mini');
        };
        document.addEventListener('keydown', onKey, true);
        return () => {
          document.removeEventListener('keydown', onKey, true);
        };
      }, [enabled, expanded, variantKey]);

      // 量会话区可用宽度：够宽 → 自动展开落在留白；不够 → 收成小胶囊不遮挡。
      // window.innerWidth + resize/ResizeObserver 双保险（jsdom 里靠 resize 事件驱动）。
      useEffect(() => {
        const measure = () => {
          const w = (typeof window !== 'undefined' && window.innerWidth) || 0;
          setRoomy(w >= CAPSULE_ROOMY_PX);
        };
        measure();
        let ro = null;
        if (typeof ResizeObserver !== 'undefined' && typeof document !== 'undefined' && document.documentElement) {
          ro = new ResizeObserver(measure);
          ro.observe(document.documentElement);
        }
        if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('resize', measure);
        return () => {
          if (typeof window !== 'undefined' && window.removeEventListener) window.removeEventListener('resize', measure);
          if (ro) ro.disconnect();
        };
      }, []);

      // ---------- 落到第二行（对话/轨迹/上下文 那一行） ----------
      // 宿主第二行没有可用槽位（tabs 由宿主按 View 名册直接画，契约里只有
      // conversation.session.header.views.actions 这个「更多」菜单行槽），
      // 所以只能：自己在 tabs 行 append 一个普通 div 当容器，把胶囊 portal 进去。
      // 容器是我们自己 append 的普通节点，React 只管它的内容 —— 不会被宿主的
      // 协调过程误删（React 只认自己 fiber 里的子节点）。
      const hostRef = useRef(null); // 第一行（utilities 槽）里的占位，用来定位所属 header
      const boxRef = useRef(null); // 自己创建的容器（tabs 行里）
      const syncRef = useRef(() => {});
      const [box, setBox] = useState(null);
      const [placed, setPlaced] = useState(false);

      // 每次渲染同步一次落位（渲染不频繁，开销可忽略）
      useEffect(() => {
        const host = hostRef.current;
        if (!host) return;
        const header = host.closest('header[data-window-drag]');
        if (!header) {
          setPlaced(true);
          return;
        }
        const findRow = () => {
          // div.viewTabs[data-conversation-tabs] 的父节点就是第二行
          const tabs = header.querySelector('[data-conversation-tabs]');
          const row = tabs?.parentElement ?? header.querySelector('div[class*="_tabs"]');
          return row && row !== host.parentElement ? row : null;
        };
        syncRef.current = () => {
          const row = findRow();
          if (!row) {
            // 没有第二行（宿主只挂了一个 View）：胶囊留在第一行
            if (boxRef.current) {
              boxRef.current.remove();
              boxRef.current = null;
            }
            setBox(null);
            setPlaced(true);
            return;
          }
          if (!boxRef.current) {
            boxRef.current = document.createElement('div');
            boxRef.current.className = `${NS}-capsule-box`;
          }
          if (boxRef.current.parentElement !== row) row.appendChild(boxRef.current);
          setBox((prev) => (prev === boxRef.current ? prev : boxRef.current));
          setPlaced(true);
        };
        syncRef.current();
      });

      // 宿主重画 tabs 行（视图增减）时旧容器会被丢弃 → 观察 DOM 重新挂载
      useEffect(() => {
        const header = hostRef.current?.closest('header[data-window-drag]');
        if (!header) return undefined;
        const mo = new MutationObserver(() => syncRef.current());
        mo.observe(header, { childList: true, subtree: true });
        return () => mo.disconnect();
      }, [placed]);

      // 卸载时清掉我们 append 到宿主 DOM 里的容器
      useEffect(
        () => () => {
          if (boxRef.current) {
            boxRef.current.remove();
            boxRef.current = null;
          }
        },
        [],
      );

      // 空态整壳消失（官方 TodoPanel 同款语义：没有活内容就不占位）
      if (!enabled || todos.length === 0) return null;
      const total = todos.length;
      const done = todos.filter((x) => x.status === 'completed').length;
      const active = todos.find((x) => x.status === 'in_progress');
      const allDone = done === total;
      const togglePin = () => {
        const next = !pinned;
        // 取消固定时立刻收起；指针仍停在 chip 上的话，靠下一次 mouseleave 复位
        if (!next) setHovered(false);
        writePref(variantKey, next ? 'panel' : 'mini');
      };
      const count = h('span', { className: `${NS}-capsule-count` }, `${done}/${total}`);
      const StateIcon = active ? IconSpinner : allDone ? IconCheckCircle : IconListChecks;
      const capsule = h(
        'div',
        {
          className: `${NS}-capsule-anchor`,
          onMouseEnter: () => setHovered(true),
          onMouseLeave: () => setHovered(false),
        },
        h(
          'div',
          { className: `${NS}-capsule` },
          h(
            'button',
            {
              type: 'button',
              className: `${NS}-capsule-mini`,
              'data-state': active ? 'active' : allDone ? 'done' : 'idle',
              onClick: togglePin,
              'aria-expanded': expanded,
              'aria-controls': expanded ? panelId : undefined,
            },
            h(
              'span',
              { className: `${NS}-capsule-glyph` },
              h(StateIcon, {
                className: active ? `${NS}-capsule-spinner` : undefined,
                'data-glyph': 'state',
              }),
              h(IconMaximize, { 'data-glyph': 'expand' }),
            ),
            h(
              'span',
              { className: `${NS}-capsule-mini-text` },
              active ? active.content : allDone ? t('capsule.allDone') : t('capsule.noActive'),
            ),
            count,
          ),
        ),
        expanded
          ? h(
              'div',
              {
                id: panelId,
                className: roomy ? `${NS}-capsule-panel ${NS}-capsule-panel-roomy` : `${NS}-capsule-panel`,
                role: 'group',
                'aria-label': t('capsule.title'),
              },
              h(
                'div',
                { className: `${NS}-capsule-head` },
                h(IconListChecks, { className: `${NS}-capsule-head-icon` }),
                h('span', { className: `${NS}-capsule-head-title` }, t('capsule.title')),
                count,
              ),
              h(
                'ul',
                { className: `${NS}-capsule-list`, role: 'list' },
                todos.map((item, index) => {
                  const ItemIcon =
                    item.status === 'completed'
                      ? IconCheckCircle
                      : item.status === 'in_progress'
                        ? IconSpinner
                        : IconCircle;
                  return h(
                    'li',
                    {
                      key: `${item.content}#${index}`,
                      className: `${NS}-capsule-item`,
                      'data-status': item.status,
                    },
                    // listitem 的可访问名在 ARIA 里被禁止用 aria-label，改为视觉隐藏的状态文本
                    h(
                      'span',
                      { className: `${NS}-sr-only` },
                      t(STATUS_LABEL_KEY[item.status] ?? 'capsule.status.pending'),
                    ),
                    h(ItemIcon, {
                      size: 14,
                      className:
                        item.status === 'in_progress'
                          ? `${NS}-capsule-item-icon ${NS}-capsule-spinner`
                          : `${NS}-capsule-item-icon`,
                    }),
                    h('span', { className: `${NS}-capsule-item-text` }, item.content),
                  );
                }),
              ),
            )
          : null,
      );
      // 落位：第二行存在 → portal 过去；否则留在第一行（宿主只挂了一个 View 时）
      if (placed && box) {
        return h(
          'span',
          { ref: hostRef, className: `${NS}-capsule-anchor-host` },
          portal(capsule, box),
        );
      }
      return h(
        'span',
        { ref: hostRef, className: placed ? `${NS}-capsule-inline` : `${NS}-capsule-anchor-host` },
        capsule,
      );
    }

    // ---------- 5. 标题栏次要项收起（智能体团队 / 标准模式） ----------

    // 标题行窄于这个宽度就算「空间不够」：宿主自己在 ≤540px / ≤480px 会用容器查询
    // 把两个标签的文字藏掉，我们在它之前就整个收进一个下拉按钮。
    const EXTRAS_NARROW_PX = 640;

    function HeaderExtras() {
      const alwaysCollapse = usePref(PREF_KEYS.extrasAlways, true);
      const autoCollapse = usePref(PREF_KEYS.extrasAuto, false);
      const [narrow, setNarrow] = useState(false);
      // override：null = 跟随开关；'expanded' / 'collapsed' = 用户手动改过一次
      const [override, setOverride] = useState(null);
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

      const featureOn = alwaysCollapse || autoCollapse;
      const collapsed =
        override === 'expanded'
          ? false
          : override === 'collapsed'
            ? true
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

      if (!featureOn) return null;

      const teamRoot = () => headerOf()?.querySelector('[data-team-action]') || null;
      const teamButton = () => teamRoot()?.querySelector('button') || null;
      const presetLabel = () =>
        headerOf()?.querySelector('div[class*="_headerActions"] span[class*="_label"]') || null;
      const textOf = (el) => (el?.textContent || '').trim();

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
      if (teamRoot()) {
        rows.push({
          key: 'team',
          icon: IconUsers,
          iconProps: { size: 16 },
          main: textOf(teamRoot().querySelector('span[class*="_triggerLabel"]')) || t('extras.team'),
          sub: '',
          onSelect: () => openTeamPanel(),
        });
      }
      if (presetLabel()) {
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
      if (jobsRoot() && jobsCount() > 0) {
        rows.push({
          key: 'jobs',
          icon: IconActivity,
          iconProps: { size: 16 },
          main: t('extras.jobs'),
          sub: jobsSummary(),
          onSelect: () => openJobsPanel(),
        });
      }

      // 已经摊开时，给一个「收起」的回收入口
      const actions = collapsed
        ? []
        : [
            {
              key: 'collapse',
              icon: IconSliders,
              iconProps: { size: 16 },
              main: t('extras.collapse'),
              sub: '',
              onSelect: () => setOverride('collapsed'),
            },
          ];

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
      // 走 usePref：fallback 是布尔时会用 readBoolPref 归一，脏值不会出现
      // 「开关显示关、运行时却按默认值生效」的自相矛盾
      const value = usePref(prefKey, fallback);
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
          titleKey: 'settings.navHover.title',
          descKey: 'settings.navHover.desc',
          prefKey: PREF_KEYS.navHover,
          fallback: true,
        }),
        h(ToggleRow, {
          titleKey: 'settings.capsuleToggle.title',
          descKey: 'settings.capsuleToggle.desc',
          prefKey: PREF_KEYS.capsuleEnabled,
          fallback: true,
        }),
        h(ToggleRow, {
          titleKey: 'settings.capsuleAuto.title',
          descKey: 'settings.capsuleAuto.desc',
          prefKey: PREF_KEYS.capsuleAuto,
          fallback: true,
        }),
        h(ToggleRow, {
          titleKey: 'settings.hideTodoToggle.title',
          descKey: 'settings.hideTodoToggle.desc',
          prefKey: PREF_KEYS.hideOfficialTodo,
          fallback: true,
        }),
        h(ToggleRow, {
          titleKey: 'settings.extrasAlways.title',
          descKey: 'settings.extrasAlways.desc',
          prefKey: PREF_KEYS.extrasAlways,
          fallback: true,
        }),
        h(ToggleRow, {
          titleKey: 'settings.extrasAuto.title',
          descKey: 'settings.extrasAuto.desc',
          prefKey: PREF_KEYS.extrasAuto,
          fallback: false,
        }),
        h(ToggleRow, {
          titleKey: 'settings.railZero.title',
          descKey: 'settings.railZero.desc',
          prefKey: PREF_KEYS.railZero,
          fallback: true,
        }),
        h(ToggleRow, {
          titleKey: 'settings.railFlyout.title',
          descKey: 'settings.railFlyout.desc',
          prefKey: PREF_KEYS.railFlyout,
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
      //    所有 inject 的 disposer 都交给本插件 fiber（ctx.effect），
      //    否则条目生命周期挂在 slots 服务上，插件重载会撞 already has an entry。
      const disposeWorkspaceSlot = ctx.slots.inject('conversation.header.leading', () =>
        ctx.slots.register(
          { name: 'conversation.header.leading', id: `${NS}-workspace-menu` },
          (props) => h(WorkspaceMenu, { ctx, face, sources, ...(props ?? {}) }),
        ),
      );
      ctx.effect(() => disposeWorkspaceSlot, 'dsh-cockpit: workspace menu slot');

      // 2. 会话标题尾部第一个：... 图标 → 本工作区会话下拉（order 小值排第一）
      const disposeSessionSlot = ctx.slots.inject('conversation.session.header.actions', () =>
        ctx.slots.register(
          {
            name: 'conversation.session.header.actions',
            id: `${NS}-session-menu`,
            order: -1,
            // 会话作用域 slot 把自己的 sessionId 交给 inject 工厂（idea-bridge 同款）
            inject: (sessionId) => ({ sessionId }),
          },
          (props) => h(SessionMenu, { ctx, face, sources, sessionId: props && props.sessionId, useSessionStatus: props && props.useSessionStatus }),
        ),
      );
      ctx.effect(() => disposeSessionSlot, 'dsh-cockpit: session menu slot');

      // 2b. 标题栏次要项收起：「智能体团队 / 标准模式」→ 一个竖向下拉按钮
      const disposeExtrasSlot = ctx.slots.inject('conversation.session.header.actions', () =>
        ctx.slots.register(
          {
            name: 'conversation.session.header.actions',
            id: `${NS}-header-extras`,
            order: 0,
            label: 'Cockpit header extras',
          },
          () => h(HeaderExtras),
        ),
      );
      ctx.effect(() => disposeExtrasSlot, 'dsh-cockpit: header extras slot');

      // 3. 任务胶囊——挂会话 header 的右对齐工具区（标题栏第二行右侧），
      //    session scope 自动注入 useProjection（keyedHooks.projection → projections.faceOf(key)），
      //    组件内部用绝对定位向下拉出面板盖住正文。
      //    inject 的 disposer 必须由本插件 fiber 持有：slots.register 的生命周期挂在 slots
      //    服务自己的 ctx 上，插件卸载不会自动回收，重复注册会抛 already has an entry。
      const disposeCapsuleSlot = ctx.slots.inject('conversation.session.header.utilities', () =>
        ctx.slots.register(
          {
            name: 'conversation.session.header.utilities',
            id: `${NS}-capsule`,
            order: -20,
            label: 'Cockpit capsule',
            // 会话作用域把 sessionId 交给组件：展开态按会话隔离
            inject: (sessionId) => ({ sessionId }),
          },
          (props) => h(Capsule, { useProjection: props && props.useProjection, sessionId: props && props.sessionId }),
        ),
      );
      ctx.effect(() => disposeCapsuleSlot, 'dsh-cockpit: capsule slot');

      // 3b. 顶掉官方 TodoDock（会话下方那条 todo 清单）：宿主槽位目录写明
      //     「复用 shipped id 即占据该格并替换它」；但 list 槽禁止同 id 同 priority 重复注册
      //     （会抛 already has an entry with id），必须用更低的 priority 抢占该格
      //     （宿主提示：register at a different priority to shadow it, lowest renders）。
      //     开关关闭（或胶囊本身被关掉）时注销本条目，把该格还给官方 ——
      //     否则会组合出「任务清单彻底没有入口」的死角。
      const disposeTodoSlot = ctx.slots.inject('conversation.input.dock', () => {
        let disposeEntry = null;
        const sync = () => {
          try {
            const want =
              readBoolPref(PREF_KEYS.hideOfficialTodo, true) && readBoolPref(PREF_KEYS.capsuleEnabled, true);
            if (want && !disposeEntry) {
              disposeEntry = ctx.slots.register(
                { name: 'conversation.input.dock', id: 'todo', priority: -1, label: 'Cockpit (hide official todo)' },
                () => null,
              );
            } else if (!want && disposeEntry) {
              disposeEntry();
              disposeEntry = null;
            }
          } catch (e) {
            // 注册失败（例如已有第三方也用 priority -1 占了 todo 格）不能把异常甩进
            // pref 通知链，否则设置页其它开关会连锁失效。
            console.warn(LOG, 'hide official todo failed:', e?.message ?? e);
          }
        };
        sync();
        prefListeners.add(sync);
        return () => {
          prefListeners.delete(sync);
          if (disposeEntry) disposeEntry();
        };
      });
      ctx.effect(() => disposeTodoSlot, 'dsh-cockpit: hide official todo slot');

      // 4. 设置页
      const disposeSettingsSlot = ctx.slots.inject('settings.section', () =>
        ctx.slots.register(
          { name: 'settings.section', id: NS, order: 150, label: () => t('settings.nav') },
          () => h(SettingsPage, { ctx }),
        ),
      );
      ctx.effect(() => disposeSettingsSlot, 'dsh-cockpit: settings slot');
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
        // 官方 client store（sessions.list / workspaces.list）：排序、标题、
        // pinned/运行态与官方侧栏同源；拿不到再回落 host 半 face.map()。
        // 必须早于清轨构造：收起态悬浮浮层要用它取工作区/会话列表。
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
        // 侧栏收起清轨是纯 DOM 功能，不依赖 slot/remote：先挂上，
        // disposer 交给本插件 fiber，插件卸载时完整还原宿主样式。
        try {
          installCollapsedRail(ctx, sources);
        } catch (e) {
          console.warn(LOG, 'rail: setup failed:', e?.message ?? e);
        }
        // 挂载自己的 Remote namespace，然后在内层 ctx.inject 里拿 remote face。
        const disposeRemote = await ctx.remote.$mount(TYPERT_REMOTE);
        ctx.effect(() => () => { void disposeRemote(); }, 'dsh-cockpit remote mount');
        await ctx.inject(['slots', 'remote', `remote.${NS}`], (rctx) => {
          const face = rctx.remote?.[NS];
          registerSlots(rctx, face, sources);
          if (!sources.sessions || !sources.workspaces) store.load(face); // 官方 store 缺失才首次拉数
        });
      },
    };
  },
});
