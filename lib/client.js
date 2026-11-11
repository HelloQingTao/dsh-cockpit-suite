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
 * - 会话底色（功能 E）：PREF_KEYS.tintMap 存 sessionId→色号/hex，行内 CSS 变量染色；
 *   动态色绝不写进 STYLE_TEXT；两个官方 sidebar.* 行级 slot 供左侧栏色点/设色菜单。
 */

window.__ModuleLoader__.load({
  id: 'dsh-cockpit',
  factory(require) {
    const React = require('react');
    const { createElement: h, useState, useEffect, useRef, useId, useCallback } = React;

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
        'settings.tab.nav': 'Navigation',
        'settings.tab.capsule': 'Task capsule',
        'settings.tab.other': 'Others',
        'settings.tab.session': 'Sessions',
        'settings.gated.hint': 'Turn on “Title-bar navigation” first',
        'settings.navToggle.title': 'Title-bar navigation',
        'settings.navToggle.desc': 'Folder icon to switch workspace, “...” icon to switch session, beside the session title.',
        'settings.navHover.title': 'Hover-to-expand navigation',
        'settings.navHover.desc': 'Open the workspace/session dropdown by hovering the title-bar navigation; it closes shortly after the pointer leaves. Clicking still pins it open or shut.',
        'settings.capsuleToggle.title': 'Task capsule',
        'settings.capsuleToggle.desc': 'Capsule in the session header: hover to peek, click the icon to toggle open / collapsed (stays collapsed until you open it again).',
        'settings.capsuleAuto.title': 'Auto-expand / shrink task capsule',
        'settings.capsuleAuto.desc': 'Expand the list into the free space on the right when there is room (without covering the conversation); collapse it to a small capsule when space is tight.',
        'settings.hideTodoToggle.title': 'Hide official task list',
        'settings.hideTodoToggle.desc': 'Hide the official todo strip above the composer (only while the capsule is on).',
        'settings.extrasAlways.title': 'Always collapse header extras',
        'settings.extrasAlways.desc': 'Collapse “Agent team / Agent preset” in the session header into one dropdown button.',
        'settings.extrasAuto.title': 'Collapse when space is tight',
        'settings.extrasAuto.desc': 'Collapse them automatically once the session title row gets narrow.',
        'settings.contentAlign.title': 'Conversation alignment',
        'settings.contentAlign.desc': 'Centered by default. “Left” pins the message column and composer to the left and fills the right side, stepping aside by one capsule width when the todo capsule opens.',
        'settings.contentAlign.opt.default': 'Default',
        'settings.contentAlign.opt.left': 'Left',
        'settings.navArrows.title': 'Message jump arrows',
        'settings.navArrows.desc': 'Two arrows above the composer jump to the previous / next message you sent; ↑ automatically loads earlier history when you reach the top. Off restores the host default.',
        'settings.navArrows.prevMine': 'Previous message I sent',
        'settings.navArrows.nextMine': 'Next message I sent',
        'settings.railNav.title': 'Sidebar navigation',
        'settings.railNav.desc': 'When the sidebar is collapsed, keep an expand control at the far left of the session header to reveal workspaces and sessions.',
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
        'tint.settings.title': 'Session tint',
        'tint.settings.desc': 'Give the whole session item a background color so sessions of the same task are easy to spot. Set it from the color icon on a session row.',
        'tint.set': 'Set session tint',
        'tint.nav.title': 'Session colors in menus',
        'tint.nav.desc': 'Show session colors and a color picker in the session dropdown and the collapsed-rail flyout.',
        'tint.title': 'Session tint',
        'tint.presets': 'Preset colors',
        'tint.common': 'My colors',
        'tint.custom': 'Custom color',
        'tint.hex': 'Hex value',
        'tint.preview': 'Preview',
        'tint.apply': 'Apply',
        'tint.setDefault': 'Save to my colors',
        'tint.remove': 'Remove color',
        'tint.clear': 'Clear tint',
        'tint.color.red': 'Red',
        'tint.color.amber': 'Orange',
        'tint.color.green': 'Green',
        'tint.color.blue': 'Blue',
        'tint.color.violet': 'Purple',
        'tint.color.indigo': 'Indigo',
        'tint.color.slate': 'Slate',
        'tint.color.gray': 'Gray',
        'queueVault.settings.title': 'Queue persistence',
        'queueVault.settings.desc': 'Keeps a per-conversation snapshot of queued messages; after a restart, one click restores them into the input box (empty queue) or back into the queue. Images become placeholders to re-attach by hand.',
        'queueVault.alert': '{n} queued messages not visible — click to put them back',
        'queueVault.alert.draft': '{n} queued messages not visible — click to restore to the input box',
        'queueVault.restoring': 'Putting messages back…',
        'queueVault.restoring.draft': 'Restoring to the input box…',
        'queueVault.failed': 'Could not put them back — click to retry',
        'queueVault.failed.draft': 'Could not restore — click to retry',
        'queueVault.imagePlaceholder': '[Image: {name} — drag it back into the input box]',
        'queueVault.ignore': 'Ignore',
        'queueVault.mark.tip': 'This message is protected',
        'mirror.settings.title': 'Side-by-side sessions',
        'mirror.settings.desc': 'Pick “Open side by side” in a session row’s “...” menu to show that session’s full conversation in a right-hand column. Split, drag-to-resize, fullscreen and close are all native host gestures.',
        'mirror.open': 'Open side by side',
        'mirror.tab': 'Session',
        'mirror.unavailable': 'Embedded conversation views are not available to this plugin',
        'mirror.unavailable.hint': 'The host did not expose its conversation renderer, so the side-by-side column cannot draw the message stream. Please report this message; a read-only mirror is the fallback.',
      },
      zh: {
        'settings.nav': 'Cockpit',
        'settings.title': 'Cockpit',
        'settings.subtitle': '会话标题旁的工作区/会话快切导航，以及会话标题栏右侧的任务胶囊（悬浮展开、点击固定）。',
        'settings.tab.nav': '导航',
        'settings.tab.capsule': '任务胶囊',
        'settings.tab.other': '其他',
        'settings.tab.session': '会话管理',
        'settings.gated.hint': '先打开「标题栏导航」',
        'settings.navToggle.title': '标题栏导航',
        'settings.navToggle.desc': '会话名称左侧的文件夹图标切换工作区，尾部“...”图标切换会话。',
        'settings.navHover.title': '标题栏导航悬浮自动展开',
        'settings.navHover.desc': '鼠标悬浮在标题栏导航区域时自动展开对应下拉，移开后延时收起；点击仍可固定展开/收起。',
        'settings.capsuleToggle.title': '任务胶囊',
        'settings.capsuleToggle.desc': '会话标题栏右侧的胶囊：悬浮临时展开，点击图标在展开/收起间切换（收起后保持收起，该会话记住）。',
        'settings.capsuleAuto.title': '任务胶囊自动收缩',
        'settings.capsuleAuto.desc': '右侧空间够时自动把清单展开到留白区（不遮挡会话），空间不足时收成小胶囊。',
        'settings.hideTodoToggle.title': '隐藏官方任务清单',
        'settings.hideTodoToggle.desc': '隐藏输入框上方的官方 todo 条（仅在任务胶囊开启时生效）。',
        'settings.extrasAlways.title': '始终收起标题栏次要项',
        'settings.extrasAlways.desc': '把会话标题栏里的「智能体团队 / 标准模式」收成一个竖向下拉按钮。',
        'settings.extrasAuto.title': '空间不足时自动收起',
        'settings.extrasAuto.desc': '会话标题行太窄时，自动把它们收成下拉按钮。',
        'settings.contentAlign.title': '会话内容对齐',
        'settings.contentAlign.desc': '默认居中；选「左对齐」后消息列和输入框一起贴左，右侧自动铺满；胶囊展开时留出它的展示空间。',
        'settings.contentAlign.opt.default': '默认',
        'settings.contentAlign.opt.left': '左对齐',
        'settings.navArrows.title': '会话导航箭头',
        'settings.navArrows.desc': '输入框上方一对箭头，逐条跳到我发的消息；往上到头时自动加载更早的会话。关闭后恢复宿主原样。',
        'settings.navArrows.prevMine': '上一条我发的消息',
        'settings.navArrows.nextMine': '下一条我发的消息',
        'settings.railNav.title': '侧边栏导航',
        'settings.railNav.desc': '侧边栏收起时，在会话标题栏最左侧保留一个展开入口，用来唤出工作区与会话列表；下面两项属于它。',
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
        'tint.settings.title': '会话底色',
        'tint.settings.desc': '给整个会话条目铺上底色，同一个任务的会话一眼就能认出来；点会话行右侧的颜色图标设置。',
        'tint.set': '设置底色',
        'tint.nav.title': '导航里的会话配色',
        'tint.nav.desc': '在会话下拉和收起态悬浮列表里显示会话底色，并可就地设置。',
        'tint.title': '会话底色',
        'tint.presets': '预设颜色',
        'tint.common': '常用颜色',
        'tint.custom': '自定义颜色',
        'tint.hex': '色值',
        'tint.preview': '预览',
        'tint.apply': '应用',
        'tint.setDefault': '设为常用色',
        'tint.remove': '移除该颜色',
        'tint.clear': '清除底色',
        'tint.color.red': '红',
        'tint.color.amber': '橙',
        'tint.color.green': '绿',
        'tint.color.blue': '蓝',
        'tint.color.violet': '紫',
        'tint.color.indigo': '靛',
        'tint.color.slate': '蓝灰',
        'tint.color.gray': '灰',
        'queueVault.settings.title': '队列持久化',
        'queueVault.settings.desc': '按会话留一份排队快照，重启后点一下提醒即可恢复：队列空时放进输入框、队列非空时放回队列；图片以占位提示标出，需手动拖回。',
        'queueVault.alert': '发现 {n} 条排队消息未显示，点此放回队列',
        'queueVault.alert.draft': '发现 {n} 条排队消息未显示，点此恢复到输入框',
        'queueVault.restoring': '正在放回队列…',
        'queueVault.restoring.draft': '正在恢复到输入框…',
        'queueVault.failed': '放回失败，点此重试',
        'queueVault.failed.draft': '恢复失败，点此重试',
        'queueVault.imagePlaceholder': '［图片：{name}，请手动拖回输入框］',
        'queueVault.ignore': '忽略',
        'queueVault.mark.tip': '此消息已被保护',
        'mirror.settings.title': '会话并排展示',
        'mirror.settings.desc': '在会话行右侧 ⋯ 菜单里点「并排展示」，把该会话的完整消息流开到右侧列；分栏、拖分隔条改宽度、全屏、关闭都是宿主原生手势。',
        'mirror.open': '并排展示',
        'mirror.tab': '会话',
        'mirror.unavailable': '宿主未向插件开放内嵌会话视图',
        'mirror.unavailable.hint': '右侧列拿不到宿主的消息渲染器，暂时画不出消息流。请把这句话回报给我，兜底方案是改成只读镜像。',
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
      railNav: `${NS}.railNav`,
      railZero: `${NS}.railZero`,
      railFlyout: `${NS}.railFlyout`,
      queueVault: `${NS}.queueVault`,
      sessionTint: `${NS}.sessionTint`,
      navTint: `${NS}.navTint`,
      tintMap: `${NS}.tintMap`,
      tintSwatches: `${NS}.tintSwatches`,
      contentAlign: `${NS}.contentAlign`,
      navArrows: `${NS}.navArrows`,
      mirrorEnabled: `${NS}.mirrorEnabled`,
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
    /** 色号表里的值 → CSS 颜色：预设 id → 宿主色阶变量；自定义 #RRGGBB → 原样；脏值 → null。 */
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
    /** 只写 sessionId → 色号/hex 映射，key 用 id 绝不用标题（重命名/多会话同名都不串）。 */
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

    // ---------- 左侧栏「整个 item 铺底色」（2026-11-10 实机反馈修订） ----------
    // 宿主会话行带稳定属性 data-row-key="session:<id>"（0.2.2-rc.1 实测
    // dsh-client-ui-workspace/lib/client.js:2560）。用一张独立 <style> 按 id 生成规则，
    // 不碰宿主 React 节点、不进 STYLE_TEXT（installStyles 每次 apply 整段覆盖会冲掉动态规则）。
    // 用 background-image 而非 background-color：宿主 hover / selected / menuOpen 只改
    // background-color，两者不冲突，当前会话与悬浮行的紫底不会被吃掉。
    // 只在内容变化时写 textContent，避免 MutationObserver 自激。
    const TINT_ROWS_STYLE_ID = `${NS}-tint-rows`;
    function tintRowRuleText() {
      if (!readBoolPref(PREF_KEYS.sessionTint, true)) return '';
      const map = readTintMap();
      const rules = [];
      for (const id of Object.keys(map)) {
        if (typeof id !== 'string' || !id) continue;
        const css = tintCss(map[id]);
        if (!css) continue;
        const paint = `color-mix(in srgb,${css} 28%,transparent)`;
        const key = `[data-row-key=${JSON.stringify(`session:${id}`)}]`;
        // m02910：紫色起点右移到「会话标题开始的前面一点」+ 紫色块左缘圆角。
        // 截图像素取证（2x）：紫从 x=96/2=48px CSS 起直角覆盖标题区，notch 17px 灰带+图标区
        // 全在紫块之外——图标区不染被用户两次否掉（876febc 丑、m02910 直角丑），
        // 根因是渐变块左缘在行中部必然是直线，行 border-radius 裁不到。
        // 方案：改用 ::before 伪元素染色块——left = 图标区之后（行内边距 + leading slot 16px
        // + gap 6px，宿主常量 --dsh-sidebar-row-padding:12px / --dsh-sidebar-paint-inset:3px，
        // 见 dsh-client-ui-sidebar/lib/client.js:116 与 workspace 包 .YDXeBa_sessionRow/
        // .YDXeBa_slot/.YDXeBa_title margin），四角 border-radius var(--dsw-radius-md,8px)，
        // 左缘自然圆角、右缘与行右端对齐；伪元素在行文本之下，文字照常可读。
        // m03135 实机澄清：左边从头铺满（left:0，不再避开图标区——多次左移试验后用户拍板回整行），
        // 右边按现在的效果（选中行停到时间前 44px、其余铺满右侧）；四角圆角不变。
        // m03052 实机：紫块变成「标题胶囊」——右缘停在时间（分钟数）之前，时间不被紫底覆盖。
        // 截图像素观测（2x）：行右缘 CSS 285.5、时间文字左缘 CSS 241 → 时间列+行右 padding
        // 占 44.5px，取 44px；宿主 .YDXeBa_time{flex:none;font-size:10px} + 行 padding:0 8px
        // （workspace 包 css$1）。四角圆角不变，时间落在紫块外的侧栏底上。
        const end = '44px';
        // m03100 收敛：胶囊形态只给选中的行；未选中行铺满到行右缘，圆角不变。
        rules.push(`${key}{position:relative}`);
        // 未选中行：铺满右侧（right:0），左缘与圆角统一。
        rules.push(`${key}::before{content:'';position:absolute;top:0;bottom:0;left:0;right:0;background:${paint};border-radius:var(--dsw-radius-md,8px);pointer-events:none}`);
        // 选中行（m03100）：仅选中的做标题胶囊——右缘停在时间前，时间不被紫底覆盖，额外加粗。
        rules.push(`${key}[aria-selected="true"]::before{right:${end};font-weight:600}`);
      }
      return rules.join('\n');
    }
    function syncTintRows() {
      if (typeof document === 'undefined') return;
      let el = document.getElementById(TINT_ROWS_STYLE_ID);
      if (!el) {
        el = document.createElement('style');
        el.id = TINT_ROWS_STYLE_ID;
        document.head.appendChild(el);
      }
      const css = tintRowRuleText();
      if (el.textContent !== css) el.textContent = css;
    }
    // 色号表 / 总开关任何一次 writePref 都即时刷新整行底色（一处改，下拉与侧栏同时变）。
    prefListeners.add(syncTintRows);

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
    const CONTENT_ALIGN_SIDE_INSET = 32; // 宿主 .EvIC1a_scroll 左右内距，列左缘 = 32
    const CONTENT_ALIGN_SCROLL_GUTTER = CONTENT_ALIGN_SIDE_INSET * 2; // 64：列容器左右内距合计
    const CONTENT_ALIGN_NAV_BAND = 40; // 宿主轮次导航条 .eGxaPq_frame 占会话区右侧 12–40px
    const CONTENT_ALIGN_NAV_BREATH = 16; // 呼吸间距：模糊间距按小幅增量取，实机目测后再微调
    const CONTENT_ALIGN_RIGHT_SAFE = CONTENT_ALIGN_NAV_BAND + CONTENT_ALIGN_NAV_BREATH; // 56：胶囊未展开时让出的右侧专用带
    const CONTENT_ALIGN_NAV_SELECTOR = 'nav[class*="_frame"]'; // 宿主 CSS Modules 类名带哈希，只认稳定后缀
    // 实机反馈修订（2026-11-11）：宿主 [data-conversation-scroll] .eGxaPq_slot{position:sticky}
    // 让 slot 宽度随我们注入的 padding-right 一起变窄，frame 的 right 因此跟着左移。
    // 推导（相对 scrollBody 左缘）：frame 左缘 = scrollW - pad - 12 - 28 = targetCw + 24，
    // 而列右缘 = 32 + targetCw = targetCw + 32 —— 两者恒差 8px（列压进导航条），
    // 所以光加大右缘留白永远不奏效，留白加多少、导航条就跟着左移多少。
    // 改法：把宿主 right 抵消并右移一截，让 frame 左缘退到 targetCw + 48，
    // 于是列右缘与导航条之间正好 16px 呼吸，frame 右边也只剩 12px、贴回窗口右缘。
    const CONTENT_ALIGN_NAV_HOST_RIGHT = 12; // 宿主 .eGxaPq_frame 的 right 原值
    const CONTENT_ALIGN_NAV_SHIFT = 24; // 右移量（也是呼吸的旋钮），实机目测后再微调
    const CONTENT_ALIGN_MIN_COLUMN = 320; // 窗口太窄就回退，不把列算成负数
    const CONTENT_ALIGN_DEBOUNCE_MS = 180; // hover 一闪而过的胶囊不触发收窄

    // 量真实布局：body 宽用于算右缘/列宽，scrollBody 宽用于算 padding-right。
    // scrollBody 是 width:auto 的块，clientWidth 只受 border-box 与滚动条影响、
    // 不随我们注入的 padding-right 变化，所以不会自激。
    function contentAlignMetrics() {
      if (typeof document === 'undefined') return null;
      const contentEl = document.querySelector(CONTENT_ALIGN_SCOPE);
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

    // 胶囊「张开了」= 展开面板真的在 DOM 里。预留宽度按面板最大值 + 间隙固定算，
    // 不量面板 rect.left —— 面板宽度本身由右手柄位置推出来，量它会形成反馈环。
    function contentAlignPanelOpen() {
      return typeof document !== 'undefined'
        && !!document.querySelector(`.${NS}-capsule-panel`);
    }

    // 量不到布局（插件先于会话 UI 挂载 / jsdom / 极窄窗口）时回退 v2：
    // 宽度不变、只把内容列贴左，保证左对齐至少生效且不会算出负列宽。
    function contentAlignFallbackRules() {
      const rightHandleLeft = CONTENT_ALIGN_SIDE_INSET + CAPSULE_HOST_HANDLE_INSET;
      return [
        `${CONTENT_ALIGN_SCOPE} [data-conversation-scroll]{padding-right:max(0px,calc(100% - var(--dsh-chat-content-width) - ${CONTENT_ALIGN_SCROLL_GUTTER}px));}`,
        `${CONTENT_ALIGN_SCOPE} [data-width-handle="right"]{left:calc(var(--dsh-chat-content-width) + ${rightHandleLeft}px);}`,
        `${CONTENT_ALIGN_SCOPE} [data-width-handle="left"]{right:auto;left:0;}`,
      ].join('\n');
    }

    function contentAlignRuleText() {
      if (readContentAlign() !== 'left') return '';
      const m = contentAlignMetrics();
      if (!m) return contentAlignFallbackRules();
      // 胶囊未展开时右缘让出 56px 专用带（40 导航条带 + 16 呼吸），
      // 不再把内容右缘推进导航条里贴死；胶囊展开时 336px 预留本就远超导航带。
      const reserve = contentAlignPanelOpen()
        ? (CAPSULE_PANEL_MAX + CAPSULE_PANEL_GUTTER)
        : CONTENT_ALIGN_RIGHT_SAFE;
      // 列左缘 32px；右缘 = bodyW - reserve
      const targetCw = Math.round(m.bodyW - reserve - CONTENT_ALIGN_SIDE_INSET);
      if (!(targetCw >= CONTENT_ALIGN_MIN_COLUMN)) return contentAlignFallbackRules();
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
        `${CONTENT_ALIGN_SCOPE}{--dsh-chat-content-width:${targetCw}px;}`,
        `${CONTENT_ALIGN_SCOPE} [data-conversation-scroll]{padding-right:${pad}px;}`,
        `${CONTENT_ALIGN_SCOPE} [data-width-handle="right"]{left:${handleLeft}px;}`,
        `${CONTENT_ALIGN_SCOPE} [data-width-handle="left"]{right:auto;left:0;}`,
        `${CONTENT_ALIGN_SCOPE} ${CONTENT_ALIGN_NAV_SELECTOR}{display:block;right:${CONTENT_ALIGN_NAV_HOST_RIGHT - CONTENT_ALIGN_NAV_SHIFT}px;}`,
      ].join('\n');
    }

    let alignWatchRO = null;
    let alignWatchMO = null;
    let alignWatchTimer = null;
    let alignWatchOn = false;
    let alignWatchSig = '';
    let alignWatchImmediate = null;

    function contentAlignSig() {
      const m = contentAlignMetrics();
      return `${m ? Math.round(m.bodyW) : 0}|${m ? Math.round(m.scrollW) : 0}|${contentAlignPanelOpen() ? 1 : 0}`;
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
        // 只关心「胶囊开合 / 会话容器出现 / 窗口宽度变化」，别的 DOM 抖动直接忽略
        alignWatchMO = new MutationObserver(() => {
          const sig = contentAlignSig();
          if (sig === alignWatchSig) return;
          alignWatchSig = sig;
          scheduleContentAlignSync();
        });
        alignWatchMO.observe(document.body, { childList: true, subtree: true });
      }
    }

    function stopContentAlignWatch() {
      if (!alignWatchOn) return;
      alignWatchOn = false;
      if (alignWatchTimer) { clearTimeout(alignWatchTimer); alignWatchTimer = null; }
      if (alignWatchRO) { alignWatchRO.disconnect(); alignWatchRO = null; }
      if (alignWatchMO) { alignWatchMO.disconnect(); alignWatchMO = null; }
      if (typeof window !== 'undefined' && window.removeEventListener && alignWatchImmediate) {
        window.removeEventListener('resize', alignWatchImmediate);
      }
      alignWatchImmediate = null;
    }

    function syncContentAlign() {
      if (typeof document === 'undefined') return;
      if (readContentAlign() === 'left') startContentAlignWatch();
      else stopContentAlignWatch();
      let el = document.getElementById(CONTENT_ALIGN_STYLE_ID);
      if (!el) {
        el = document.createElement('style');
        el.id = CONTENT_ALIGN_STYLE_ID;
        document.head.appendChild(el);
      }
      const css = contentAlignRuleText();
      if (el.textContent !== css) el.textContent = css;
    }
    prefListeners.add(syncContentAlign);

    // ---------- 会话导航箭头（四期 v6） ----------
    // 需求：把宿主「回到底部」∨ 换成一对贴在输入框上方的小箭头，逐条跳到「我发的消息」；
    // 往上到已加载内容顶部时自动触发宿主的「加载更早」，加载完落到新出现的那条用户消息。
    // 宿主 ∨ 是 React 条件渲染（滚到底自动消失）、类名带 CSS Modules 哈希，硬搬 DOM 会闪、
    // 会丢状态机；所以仍是「隐藏宿主 ∨ + 自绘一对按钮 + 自己实现跳转」。
    // 开关关 / 导航条被宿主隐藏时整组撤销，宿主原生 ∨ 自动恢复（降级）。
    const NAV_ARROWS_STYLE_ID = `${NS}-nav-arrows-style`;
    const NAV_ARROWS_ROOT_ID = `${NS}-nav-arrows-root`;
    const NAV_ARROW_SIZE = 28; // 实机反馈「偏大」：34 → 28
    const NAV_ARROW_GAP = 8; // 按钮组底部离输入框顶部的距离（贴着输入框）
    const NAV_ARROW_INNER_GAP = 8; // 两按钮竖排间距，与静态 CSS 的 gap 一致
    const NAV_TARGET_INSET = 24; // 跳转后目标消息距滚动视口顶部留白
    const NAV_LOAD_TIMEOUT_MS = 8000; // 自动「加载更早」等待上限，超时静默放弃
    // 宿主类名带 CSS Modules 哈希，只认稳定后缀 / data 属性
    const NAV_USER_ROW_SELECTOR = 'div[class*="_userRow"]'; // .Sixlwa_userRow：我发的消息行
    const NAV_LOAD_OLDER_SELECTOR = 'div[class*="_older"] > button'; // .EvIC1a_older：仅 hasMore 时渲染
    const NAV_COMPOSER_SELECTOR = '[data-composer-card]';
    // ↓ 在上、↑ 在下：保留原 ∨ 在上、↑ 追加的相对次序
    const NAV_ARROW_DEFS = [
      {
        dir: 'down',
        labelKey: 'settings.navArrows.nextMine',
        icon: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>',
      },
      {
        dir: 'up',
        labelKey: 'settings.navArrows.prevMine',
        icon: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg>',
      },
    ];
    // 自动「加载更早」的挂起状态：与位置观察器分开，关开关 / 降级时必须对称清掉
    let navArrowsLoading = false;
    let navArrowsLoadTimer = null;
    let navArrowsLoadMO = null;
    let navArrowsLoadFirst = null;
    let navArrowsLoadCount = 0;

    function readNavArrows() {
      return readBoolPref(PREF_KEYS.navArrows, true); // 默认打开
    }

    // 导航条真的可见才算数：宿主 @container (width<=900px) 会 display:none，
    // 轮次少于 2 条时整个 nav 都不渲染 —— 两种情况下都不能接管宿主 ∨
    function navArrowFrame() {
      if (typeof document === 'undefined') return null;
      const nav = document.querySelector(CONTENT_ALIGN_NAV_SELECTOR);
      if (!nav) return null;
      if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
        try { if (window.getComputedStyle(nav).display === 'none') return null; } catch (_) { /* 忽略 */ }
      }
      return nav;
    }

    function navUserRows(contentEl) {
      const scope = contentEl || document;
      if (!scope || typeof scope.querySelectorAll !== 'function') return [];
      return Array.prototype.slice.call(scope.querySelectorAll(NAV_USER_ROW_SELECTOR));
    }

    function navScroller(contentEl) {
      return (contentEl && contentEl.querySelector('[data-conversation-scroll]'))
        || document.querySelector('[data-conversation-scroll]');
    }

    // 「当前」锚点 = 滚动视口中线附近最靠近的用户消息；往上 / 下各取相邻一条
    function navAnchorIndex(rows, scroller) {
      if (!rows.length) return -1;
      let mid = 0;
      if (scroller && typeof scroller.getBoundingClientRect === 'function') {
        const b = scroller.getBoundingClientRect();
        mid = b.top + (Number(b.height) || Number(scroller.clientHeight) || 0) / 2;
      }
      let best = 0;
      let bestDist = Infinity;
      for (let i = 0; i < rows.length; i += 1) {
        const r = typeof rows[i].getBoundingClientRect === 'function' ? rows[i].getBoundingClientRect() : null;
        if (!r) continue;
        const d = Math.abs((r.top + r.bottom) / 2 - mid);
        if (d < bestDist) { bestDist = d; best = i; }
      }
      return best;
    }

    function navScrollRow(scroller, row) {
      if (!scroller || !row) return;
      const b = typeof scroller.getBoundingClientRect === 'function' ? scroller.getBoundingClientRect() : null;
      const r = typeof row.getBoundingClientRect === 'function' ? row.getBoundingClientRect() : null;
      if (!b || !r) {
        try { if (typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'start' }); } catch (_) { /* 忽略 */ }
        return;
      }
      const top = (Number(scroller.scrollTop) || 0) + (r.top - b.top) - NAV_TARGET_INSET;
      try {
        if (typeof scroller.scrollTo === 'function') { scroller.scrollTo({ top, behavior: 'smooth' }); return; }
      } catch (_) { /* 老环境回落直接写 scrollTop */ }
      try { scroller.scrollTop = top; } catch (_) { /* 忽略 */ }
    }

    function setNavArrowsBusy(busy) {
      const root = document.getElementById(NAV_ARROWS_ROOT_ID);
      if (!root) return;
      for (const b of root.querySelectorAll('button')) b.disabled = !!busy;
    }

    function cancelNavArrowsPending() {
      navArrowsLoading = false;
      if (navArrowsLoadTimer) { clearTimeout(navArrowsLoadTimer); navArrowsLoadTimer = null; }
      if (navArrowsLoadMO) { navArrowsLoadMO.disconnect(); navArrowsLoadMO = null; }
      navArrowsLoadFirst = null;
      navArrowsLoadCount = 0;
      setNavArrowsBusy(false);
    }

    function finishOlderPage(scroller, scope, timedOut) {
      const rows = navUserRows(scope);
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
      if (target) navScrollRow(scroller, target);
    }

    function requestOlderPage(scroller, scope, rows) {
      const btn = scope.querySelector(NAV_LOAD_OLDER_SELECTOR);
      if (!btn || btn.disabled) return; // 没有更多历史 / 正在加载 → 静默
      navArrowsLoading = true;
      navArrowsLoadFirst = rows[0] || null;
      navArrowsLoadCount = rows.length;
      setNavArrowsBusy(true);
      if (typeof MutationObserver !== 'undefined') {
        navArrowsLoadMO = new MutationObserver(() => {
          if (!navArrowsLoading) return;
          const now = navUserRows(scope);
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

    function scrollConversation(dir) {
      if (typeof document === 'undefined' || navArrowsLoading) return;
      const contentEl = document.querySelector(CONTENT_ALIGN_SCOPE);
      const scroller = navScroller(contentEl);
      if (!scroller) return;
      const rows = navUserRows(contentEl || document);
      const idx = navAnchorIndex(rows, scroller);
      const target = rows[idx + (dir === 'up' ? -1 : 1)];
      if (target) { navScrollRow(scroller, target); return; }
      // 往上已到已加载内容顶部：自动触发宿主「加载更早」，加载完落到新出现的那条
      if (dir === 'up') requestOlderPage(scroller, contentEl || document, rows);
    }

    function navArrowsRoot() {
      let root = document.getElementById(NAV_ARROWS_ROOT_ID);
      if (root) return root;
      root = document.createElement('div');
      root.id = NAV_ARROWS_ROOT_ID;
      root.className = `${NS}-nav-arrows`;
      root.dataset.on = '1';
      for (const def of NAV_ARROW_DEFS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `${NS}-nav-arrow`;
        btn.dataset.dir = def.dir;
        btn.setAttribute('aria-label', t(def.labelKey));
        btn.title = t(def.labelKey);
        btn.innerHTML = def.icon;
        btn.addEventListener('click', () => scrollConversation(def.dir));
        root.appendChild(btn);
      }
      // 挂 body 而非任何会话容器：宿主标题栏是 containment 容器，
      // 其内部的 position:fixed 会以标题栏为包含块，视口坐标全错
      document.body.appendChild(root);
      return root;
    }

    function navComposerRect(contentEl) {
      const card = (contentEl && contentEl.querySelector(NAV_COMPOSER_SELECTOR))
        || document.querySelector(NAV_COMPOSER_SELECTOR);
      if (!card || typeof card.getBoundingClientRect !== 'function') return null;
      const r = card.getBoundingClientRect();
      return r && Number(r.width) > 0 ? r : null;
    }

    function positionNavArrows(root) {
      const contentEl = document.querySelector(CONTENT_ALIGN_SCOPE);
      const cr = navComposerRect(contentEl);
      if (cr) {
        const totalH = NAV_ARROW_DEFS.length * NAV_ARROW_SIZE
          + (NAV_ARROW_DEFS.length - 1) * NAV_ARROW_INNER_GAP;
        // getBoundingClientRect 是视口坐标，root 用 position:fixed，正好一一对应
        const left = `${Math.max(0, Math.round(cr.right - NAV_ARROW_SIZE))}px`;
        const top = `${Math.max(0, Math.round(cr.top - NAV_ARROW_GAP - totalH))}px`;
        if (root.style.left !== left) root.style.left = left;
        if (root.style.top !== top) root.style.top = top;
        return;
      }
      // 降级：composer overlay / 输入框尚未渲染时，退回导航条正下方定位
      const nav = navArrowFrame();
      if (!nav || typeof nav.getBoundingClientRect !== 'function') return;
      const r = nav.getBoundingClientRect();
      const left = `${Math.max(0, Math.round(r.right - NAV_ARROW_SIZE))}px`;
      const top = `${Math.max(0, Math.round(r.bottom + NAV_ARROW_GAP))}px`;
      if (root.style.left !== left) root.style.left = left;
      if (root.style.top !== top) root.style.top = top;
    }

    // 只在「开关开 + 导航条可见」时隐藏宿主 ∨；宿主类名带哈希，只认 _toBottom 后缀。
    // 作用域 [data-conversation-content][data-conversation-region="chat"] 把特异性提到 (0,3,1)，
    // 稳稳压过宿主 .EvIC1a_toBottom 的 (0,1,0)。
    function navArrowsStyleText(active) {
      if (!active) return '';
      return `${CONTENT_ALIGN_SCOPE} button[class*="_toBottom"]{display:none;}`;
    }

    let navArrowsRO = null;
    let navArrowsMO = null;
    let navArrowsTimer = null;
    let navArrowsOn = false;
    let navArrowsSig = '';
    let navArrowsOnResize = null;
    let navArrowsOnScroll = null;

    function navArrowsSigText() {
      const nav = navArrowFrame();
      if (!nav) return 'off';
      const r = typeof nav.getBoundingClientRect === 'function' ? nav.getBoundingClientRect() : null;
      // 输入框位置也进 sig：多行输入 / 附件让卡片变高时，箭头要跟着重新贴上去
      const cr = navComposerRect(document.querySelector(CONTENT_ALIGN_SCOPE));
      const c = cr
        ? `${Math.round(cr.right)}|${Math.round(cr.top)}|${Math.round(cr.height)}`
        : 'nocard';
      return r ? `on|${Math.round(r.right)}|${Math.round(r.bottom)}|${c}` : `on|${c}`;
    }

    function scheduleNavArrowsSync() {
      if (navArrowsTimer) clearTimeout(navArrowsTimer);
      navArrowsTimer = setTimeout(() => {
        navArrowsTimer = null;
        navArrowsSig = navArrowsSigText();
        syncNavArrows();
      }, CONTENT_ALIGN_DEBOUNCE_MS);
    }

    function startNavArrowsWatch() {
      if (navArrowsOn || typeof document === 'undefined') return;
      navArrowsOn = true;
      navArrowsSig = navArrowsSigText();
      navArrowsOnResize = () => {
        navArrowsSig = navArrowsSigText();
        syncNavArrows();
      };
      navArrowsOnScroll = () => {
        const root = document.getElementById(NAV_ARROWS_ROOT_ID);
        if (root && root.dataset.on === '1') positionNavArrows(root);
      };
      if (typeof ResizeObserver !== 'undefined' && document.documentElement) {
        navArrowsRO = new ResizeObserver(navArrowsOnResize);
        try { navArrowsRO.observe(document.documentElement); } catch (_) { /* 忽略 */ }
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
    }

    function stopNavArrowsWatch() {
      if (!navArrowsOn) return;
      navArrowsOn = false;
      cancelNavArrowsPending(); // 关开关时不能留着「等加载更早」的挂起状态与计时器
      if (navArrowsTimer) { clearTimeout(navArrowsTimer); navArrowsTimer = null; }
      if (navArrowsRO) { navArrowsRO.disconnect(); navArrowsRO = null; }
      if (navArrowsMO) { navArrowsMO.disconnect(); navArrowsMO = null; }
      if (typeof window !== 'undefined' && window.removeEventListener) {
        if (navArrowsOnResize) window.removeEventListener('resize', navArrowsOnResize);
        if (navArrowsOnScroll) window.removeEventListener('scroll', navArrowsOnScroll, true);
      }
      navArrowsOnResize = null;
      navArrowsOnScroll = null;
    }

    function syncNavArrows() {
      if (typeof document === 'undefined') return;
      const enabled = readNavArrows();
      const active = enabled && !!navArrowFrame();
      // 开关开着就常驻观察器：降级态（导航条被宿主 @container 藏了 / 轮次不足）也要盯着它
      // 什么时候回来，否则用户拉宽窗口后箭头永远不接管，宿主 ∨ 倒是一直在。
      // 只有开关真的关掉才整体停观察器，做到「关掉零注入零监听」。
      if (enabled) startNavArrowsWatch();
      else stopNavArrowsWatch();
      let styleEl = document.getElementById(NAV_ARROWS_STYLE_ID);
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = NAV_ARROWS_STYLE_ID;
        document.head.appendChild(styleEl);
      }
      const css = navArrowsStyleText(active);
      if (styleEl.textContent !== css) styleEl.textContent = css;
      if (active) {
        const root = navArrowsRoot();
        if (root.dataset.on !== '1') root.dataset.on = '1';
        positionNavArrows(root);
      } else {
        // 降级态只摘按钮、不停观察器；先摘再更新 sig，避免自己的 DOM 变更触发无意义重算
        cancelNavArrowsPending();
        const root = document.getElementById(NAV_ARROWS_ROOT_ID);
        if (root) root.remove();
      }
      if (navArrowsOn) navArrowsSig = navArrowsSigText();
    }
    prefListeners.add(syncNavArrows);

    // 色板是 portal 到 body 的二级浮层：把它登记成「弹层内部」，否则 usePopover 的
    // document 捕获阶段 pointerdown 会把点色板判成外部点击，先把会话菜单关掉。
    const tintPanelNode = { current: null };
    const tintPickerStore = {
      value: null, // { sessionId, rect }
      listeners: new Set(),
      open(v) { this.value = v; for (const fn of this.listeners) fn(); },
      close() { if (!this.value) return; this.value = null; for (const fn of this.listeners) fn(); },
      subscribe(fn) { this.listeners.add(fn); fn(); return () => { this.listeners.delete(fn); }; },
    };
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

    /** 官方 list/inline slot：现在只用来在宿主挂载会话行时刷新一次整行底色规则，
     *  不再画行首色点 —— 用户实机反馈要「整个 item 铺紫底，而不是前面的紫色点」，
     *  整行铺底由 syncTintRows() 的动态 <style> 按 data-row-key 负责。 */
    function SidebarTintDot() {
      useEffect(() => { syncTintRows(); });
      return null;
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
.${NS}-row-time{flex:none;color:var(--dsw-alias-label-tertiary,#9b9ba3);font-size:10px;line-height:16px;white-space:nowrap;margin-inline-start:auto;}
.${NS}-dot{position:relative;display:inline-block;width:10px;height:10px;border-radius:50%;color:var(--dsw-alias-state-idle-primary,#8a8a93);}
.${NS}-dot::after{content:'';position:absolute;inset:20%;border-radius:50%;background:currentColor;}
.${NS}-dot[data-state="done"]{color:var(--dsw-alias-state-success-primary,#37b26b);}
.${NS}-dot[data-state="warning"]{color:var(--dsw-alias-state-warn-primary,#e0a200);}
.${NS}-empty{padding:14px 10px;text-align:center;color:var(--dsw-alias-label-tertiary,#9b9ba3);font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;}
/* 胶囊：挂在会话 header 第二行（对话/轨迹/上下文 那一行）右侧；展开面板向下绝对定位，宽度按宿主正文列右缘实测收进留白，不压会话文字 */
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
/* 展开面板：header 行下方的下拉层，默认宽 320、只有列表滚动；真实宽度由 JS 实测留白后内联覆盖 */
.${NS}-capsule-panel{position:absolute;top:calc(100% + 8px);right:0;z-index:30;display:flex;flex-direction:column;width:320px;max-width:calc(100vw - 32px);max-height:min(64vh,32rem);max-height:min(64dvh,32rem);border-radius:var(--dsw-radius-lg,16px);overflow:hidden;backdrop-filter:var(--dsw-menu-backdrop-filter,blur(40px) saturate(150%));-webkit-backdrop-filter:var(--dsw-menu-backdrop-filter,blur(40px) saturate(150%));--dsw-elevation-stroke-color:var(--dsw-alias-border-l1);}
/* 自动展开（留白够）：宽度不再用 100vw 估死值，改由 JS 量「正文列右缘 → 胶囊锚点右缘」后内联注入 */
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
.${NS}-set-tabs{display:flex;gap:2px;margin:14px 0 2px;border-bottom:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));}
.${NS}-set-tab{appearance:none;border:none;background:transparent;padding:6px 10px;font-size:var(--dsw-font-xs-13-font-size,13px);line-height:20px;color:var(--dsw-alias-label-secondary,#c9c9cf);cursor:pointer;border-radius:6px 6px 0 0;position:relative;}
.${NS}-set-tab:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.12));}
.${NS}-set-tab[aria-selected="true"]{color:var(--dsw-alias-label-primary,#ececf0);font-weight:500;}
.${NS}-set-tab[aria-selected="true"]::after{content:"";position:absolute;left:8px;right:8px;bottom:-1px;height:2px;border-radius:1px;background:var(--dsw-alias-state-business-primary,#4f8cff);}
.${NS}-set-panel{padding-top:4px;}
.${NS}-set-panel[hidden]{display:none;}
.${NS}-set-row-child{padding-left:16px;border-left:2px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));margin-left:2px;}
/* 功能说明统一放开关下方小字，最多 2 行（用户 2026-11-10 要求） */
.${NS}-set-row-desc-clamp{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;}
.${NS}-switch{flex:none;position:relative;width:36px;height:20px;border-radius:10px;background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.35));box-shadow:inset 0 0 0 .5px var(--dsw-alias-border-l2,rgba(128,128,128,.25));border:none;cursor:pointer;transition:background .18s,box-shadow .18s;padding:0;}
.${NS}-switch[aria-checked="true"]{background:var(--dsw-alias-state-business-primary,#4f8cff);}
.${NS}-switch[disabled]{opacity:.45;cursor:not-allowed;}
.${NS}-switch::after{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:var(--dsw-alias-bg-base,#fff);transition:transform .18s;box-shadow:0 1px 3px rgba(0,0,0,.3);}
.${NS}-switch[aria-checked="true"]::after{transform:translateX(16px);}
/* 会话内容对齐：设置页下拉，形态照抄宿主 .uV2eYG_select（透明底 + SVG 箭头 + 13px 字） */
.${NS}-set-select{appearance:none;-webkit-appearance:none;max-width:220px;height:28px;color:var(--dsw-alias-label-secondary);white-space:nowrap;cursor:pointer;background-color:transparent;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12' fill='none'%3E%3Cpath d='M3 4.5L6 7.5L9 4.5' stroke='%2381858C' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");background-position:right 4px center;background-repeat:no-repeat;background-size:12px 12px;border:none;outline:none;padding:0 20px 0 8px;font:inherit;font-size:var(--dsw-font-xs-13-font-size,13px);font-weight:500;line-height:20px;}
.${NS}-set-select:hover{color:var(--dsw-alias-label-primary);}
.${NS}-set-select:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));border-radius:var(--dsw-radius-sm,6px);}
/* 会话导航箭头：挂 document.body 的 fixed 浮层（避开标题栏 containment 让 fixed 以标题栏为包含块）。
   形态照抄宿主 .EvIC1a_toBottom（浮动按钮填充、面板阴影、hover 换底色），尺寸按实机反馈 34→28、
   贴在输入框上方右缘；自动加载更早期间整组 disabled 变淡。 */
.${NS}-nav-arrows{position:fixed;z-index:9;display:none;flex-direction:column;align-items:flex-end;gap:8px;pointer-events:none;}
.${NS}-nav-arrows[data-on="1"]{display:flex;}
.${NS}-nav-arrow{width:28px;height:28px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-button-floating-fill);box-shadow:var(--dsw-elevation-panel);cursor:pointer;pointer-events:auto;border:0;border-radius:100px;justify-content:center;align-items:center;padding:0;display:flex;}
.${NS}-nav-arrow:hover{background:var(--dsw-alias-button-floating-hover);}
.${NS}-nav-arrow:disabled{opacity:.5;cursor:default;}
.${NS}-nav-arrow svg{display:block;pointer-events:none;}
/* 侧栏收起清轨：兜底展开按钮直接作为 📁 工作区按钮的兄弟节点插进标题栏 flex 流。
   位置交给布局（align-items:center + gap:6px），不写 fixed 坐标、不算 rect —— 既不会与 📁 重叠，
   也不会因写宿主样式触发自己的 MutationObserver 自激。qol / 旧包在场时隐藏。 */
.${NS}-rail-btn{flex:none;display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-tertiary,currentColor);cursor:pointer;padding:0;line-height:1;}
/* 用户要求：图标整体旋转 180°，方框里的竖线朝右（暗示向右侧展开）。 */
.${NS}-rail-btn svg{width:16px;height:16px;display:block;transform:rotate(180deg);}
.${NS}-rail-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-label-secondary,currentColor);}
.${NS}-rail-btn:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:2px;}
/* 标题栏不存在时（空白态 / 关掉标题栏导航）才退回 fixed 浮块，保证仍有展开入口。
   浮块坐标不写死：railFreePosition() 读宿主会话标题的 rect，让按钮垂直与标题中线对齐、
   水平左右留白相等；crumb 不在（空白态）时才用这里 8px 的兜底值。 */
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
.${NS}-rail-flyout{position:fixed;z-index:1090;display:none;flex-direction:column;width:260px;max-height:min(70vh,520px);padding:6px;overflow:auto;border-radius:12px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.25));background:var(--dsw-specific-menu,var(--dsw-alias-bg-base,Canvas));backdrop-filter:var(--dsw-menu-backdrop-filter,blur(18px));-webkit-backdrop-filter:var(--dsw-menu-backdrop-filter,blur(18px));color:var(--dsw-alias-label-primary,CanvasText);box-shadow:var(--dsw-elevation-prominent,0 12px 32px rgba(0,0,0,.28));}
.${NS}-rail-flyout[data-on="1"]{display:flex;}
.${NS}-rail-flyout-head{display:flex;align-items:center;gap:6px;margin:6px 8px 4px;}
.${NS}-rail-flyout-title{flex:1;min-width:0;margin:0;font-size:11px;line-height:1.4;color:var(--dsw-alias-label-tertiary,currentColor);}
.${NS}-rail-flyout-add{flex:none;display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;margin:-2px -4px -2px 0;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-tertiary,currentColor);cursor:pointer;padding:0;}
.${NS}-rail-flyout-add:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.16));color:var(--dsw-alias-label-primary,currentColor);}
.${NS}-rail-flyout-add svg{width:14px;height:14px;display:block;}
.${NS}-rail-flyout-row{display:flex;align-items:center;gap:8px;width:100%;padding:6px 8px;border:0;border-radius:8px;background:transparent;color:inherit;font:inherit;font-size:13px;line-height:1.35;text-align:left;cursor:pointer;}
.${NS}-rail-flyout-row:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));}
.${NS}-rail-flyout-row[data-current="1"]{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));font-weight:600;}
.${NS}-rail-flyout-ic{flex:none;display:inline-flex;width:16px;height:16px;color:var(--dsw-alias-label-tertiary,currentColor);}
.${NS}-rail-flyout-ic svg{width:16px;height:16px;display:block;}
.${NS}-rail-flyout-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary,currentColor);}
.${NS}-rail-flyout-time{flex:none;font-size:11px;color:var(--dsw-alias-label-tertiary,currentColor);}
.${NS}-rail-flyout-sep{height:1px;margin:4px 8px;background:var(--dsw-alias-border-l2,rgba(127,127,127,.25));}
.${NS}-rail-flyout-empty{padding:4px 8px 8px;font-size:12px;color:var(--dsw-alias-label-tertiary,currentColor);}
/* 队列保险箱：输入框上方的一条提醒（数据按 sessionId 隔离） */
/* 队列保险箱提醒条：宽度、居中、贴输入框的规则照抄宿主 QueueDock 的 .dock，
   于是它正好落在官方队列条原本占的位置，而不是 composerStack 的左缘。
   表面照抄官方 .panel 的 :before/:after（specific-menu 底 + 半透明描边 + 上方圆角）。 */
.${NS}-qv{box-sizing:border-box;width:calc(100% - var(--dsh-composer-side-clearance,16px) - var(--dsh-composer-side-clearance,16px) - var(--dsh-composer-dock-inset,8px) - var(--dsh-composer-dock-inset,8px));max-width:calc(var(--dsh-composer-card-max-width,952px) - var(--dsh-composer-dock-inset,8px) - var(--dsh-composer-dock-inset,8px));margin:0 auto calc(0px - var(--dsh-composer-stack-gap,6px) - 3px);padding:0 var(--dsh-composer-dock-inset,8px);flex:none;display:flex;align-items:center;gap:6px;}
.${NS}-qv-chip{position:relative;isolation:isolate;display:flex;align-items:center;gap:10px;box-sizing:border-box;flex:1;min-width:0;height:36px;border:0;border-radius:var(--dsw-radius-lg,16px) var(--dsw-radius-lg,16px) 0 0;padding:4px 12px;background:transparent;color:var(--dsw-alias-state-warn-primary,#e0a200);text-align:left;cursor:pointer;font:var(--dsw-font-xs-13,13px/20px system-ui);}
.${NS}-qv-chip:before{content:"";position:absolute;inset:0;z-index:-1;border-radius:inherit;background:var(--dsw-specific-menu,var(--dsw-alias-bg-layer-2,#232324));backdrop-filter:var(--dsw-menu-backdrop-filter,none);pointer-events:none;}
.${NS}-qv-chip:after{content:"";position:absolute;inset:0;z-index:-1;border:.5px solid var(--dsw-alias-border-l1,rgba(128,128,128,.28));border-bottom:none;border-radius:inherit;pointer-events:none;}
.${NS}-qv-chip:hover{color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-qv-chip:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:2px;}
.${NS}-qv-chip:disabled{cursor:default;opacity:.8;}
.${NS}-qv-glyph{flex:none;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;}
.${NS}-qv-text{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.${NS}-qv-ignore{flex:none;height:28px;padding:0 8px;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-tertiary,#9b9ba3);font:inherit;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;cursor:pointer;}
.${NS}-qv-ignore:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-qv-ignore:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:1px;}
.${NS}-qv-ignore:disabled{opacity:.45;cursor:not-allowed;}
.${NS}-qv-mark{display:inline-flex;flex:none;align-items:center;justify-content:center;width:22px;height:22px;margin-right:2px;color:var(--dsw-alias-state-success-primary,#3fae6a);opacity:.9;cursor:default;}
.${NS}-qv-mark svg{display:block;width:14px;height:14px;}
.${NS}-qv-mark:hover{opacity:1;}
.${NS}-qv-tip{position:fixed;z-index:10000;pointer-events:none;white-space:nowrap;padding:5px 9px;border:0;border-radius:var(--dsw-radius-sm,6px);background-color:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base,#232324));box-shadow:var(--dsw-elevation-prominent,0 6px 20px rgba(0,0,0,.22));color:var(--dsw-alias-label-primary,#ececf0);font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;}
/* 会话底色（功能 E）：色值只走行内 --dsh-cockpit-tint，静态规则只负责形状 */
.${NS}-row-wrap{position:relative;display:flex;align-items:center;gap:2px;border-radius:var(--dsw-radius-md,8px);}
/* m03255：下拉同步左栏 9edaf4a——伪元素圆角染色块（渐变块行中部左缘必是直线，圆角只能靠伪元素载体） */
.${NS}-row-wrap.${NS}-row-tinted{position:relative;}
.${NS}-row-wrap.${NS}-row-tinted::before{content:'';position:absolute;top:0;bottom:0;left:0;right:0;background:color-mix(in srgb,var(--dsh-cockpit-tint) 28%,transparent);border-radius:var(--dsw-radius-md,8px);pointer-events:none;}
.${NS}-row-wrap.${NS}-row-tinted > .${NS}-row,.${NS}-row-wrap.${NS}-row-tinted > .${NS}-row-tint-btn{position:relative;z-index:1;}
.${NS}-row-wrap.${NS}-row-tinted.${NS}-row-tinted-current::before{right:44px;}
.${NS}-row-wrap.${NS}-row-tinted.${NS}-row-tinted-current .${NS}-row{font-weight:600;}
.${NS}-row-wrap > .${NS}-row{flex:1;min-width:0;}
.${NS}-row-tint-btn{flex:none;width:22px;height:26px;display:inline-flex;align-items:center;justify-content:center;border:none;background:transparent;border-radius:var(--dsw-radius-sm,6px);color:var(--dsh-cockpit-tint,var(--dsw-alias-label-primary,#ececf0));cursor:pointer;font-size:14px;line-height:1;padding:0;opacity:.8;transition:opacity .12s ease;}
.${NS}-row-wrap:hover > .${NS}-row-tint-btn,.${NS}-row-wrap:focus-within > .${NS}-row-tint-btn{opacity:1;}
.${NS}-row-tint-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));color:var(--dsh-cockpit-tint,var(--dsw-alias-label-primary,#ececf0));}
.${NS}-row-tint-btn:focus-visible{opacity:1;outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:-2px;}
.${NS}-tint-dot{flex:none;display:inline-block;width:12px;height:12px;border-radius:50%;box-shadow:inset 0 0 0 1px rgba(0,0,0,.14);}
.${NS}-tint-menu-item{display:flex;align-items:center;gap:8px;width:100%;min-height:34px;padding:6px 8px;border:none;background:transparent;color:var(--dsh-cockpit-tint,var(--dsw-alias-label-primary,#ececf0));font:inherit;font-size:13px;text-align:left;cursor:pointer;border-radius:var(--dsw-radius-md,8px);}
.${NS}-tint-menu-item:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));color:var(--dsh-cockpit-tint,var(--dsw-alias-label-primary,#ececf0));}
.${NS}-tint-panel{position:fixed;z-index:1300;width:236px;background:var(--dsw-specific-menu,var(--dsw-alias-bg-base,Canvas));backdrop-filter:var(--dsw-menu-backdrop-filter,blur(18px));-webkit-backdrop-filter:var(--dsw-menu-backdrop-filter,blur(18px));box-shadow:var(--dsw-elevation-prominent,0 10px 32px rgba(0,0,0,.28));border-radius:var(--dsw-radius-lg,16px);padding:10px;color:var(--dsw-alias-label-secondary,#c9c9cf);font-size:13px;line-height:18px;}
.${NS}-tint-panel-title{display:flex;align-items:center;gap:6px;font-size:var(--dsw-font-xxs-12-font-size,12px);color:var(--dsw-alias-label-tertiary,#9b9ba3);padding:2px 2px 6px;}
.${NS}-tint-label{font-size:var(--dsw-font-xxs-12-font-size,12px);color:var(--dsw-alias-label-tertiary,#9b9ba3);margin:8px 2px 4px;}
.${NS}-tint-grid{display:grid;grid-template-columns:repeat(6,1fr);gap:6px;}
.${NS}-tint-swatch-wrap{position:relative;display:inline-flex;}
.${NS}-tint-swatch{width:26px;height:26px;border-radius:50%;border:2px solid transparent;cursor:pointer;padding:0;box-shadow:inset 0 0 0 1px rgba(0,0,0,.12);}
.${NS}-tint-swatch[data-active="1"]{border-color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-tint-swatch:hover{transform:scale(1.08);}
.${NS}-tint-swatch-del{position:absolute;top:-6px;right:-6px;width:14px;height:14px;border:none;border-radius:50%;background:var(--dsw-alias-bg-layer-2,#333);color:var(--dsw-alias-label-primary,#ececf0);font-size:10px;line-height:14px;text-align:center;padding:0;cursor:pointer;}
.${NS}-tint-custom-row{display:flex;align-items:center;gap:6px;}
.${NS}-tint-color-input{width:30px;height:26px;flex:none;border:none;background:transparent;padding:0;cursor:pointer;}
.${NS}-tint-hex{flex:1;min-width:0;height:26px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-primary,#ececf0);font:inherit;font-size:12px;padding:0 6px;}
.${NS}-tint-preview{width:18px;height:18px;flex:none;border-radius:4px;background:transparent;box-shadow:inset 0 0 0 1px rgba(128,128,128,.3);}
.${NS}-tint-actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px;}
.${NS}-tint-btn{flex:1 1 auto;min-width:64px;height:26px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-primary,#ececf0);font:inherit;font-size:12px;cursor:pointer;padding:0 6px;}
.${NS}-tint-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));}
.${NS}-tint-btn:disabled{opacity:.45;cursor:not-allowed;}
.${NS}-tint-icon{flex:none;display:block;}
.${NS}-row-tint-btn svg,.${NS}-tint-menu-item svg,.${NS}-tint-panel-title svg{flex:none;display:block;}
/* m03255：浮层染色块（伪元素不可用 → tintbg span 垫底） */
.${NS}-rail-flyout-row{position:relative;}
.${NS}-tintbg{position:absolute;top:0;bottom:0;left:0;background:color-mix(in srgb,var(--dsh-cockpit-tint) 28%,transparent);border-radius:var(--dsw-radius-md,8px);pointer-events:none;}
.${NS}-rail-flyout-row[data-current="1"] .${NS}-tintbg{right:44px;}
.${NS}-rail-flyout-row[data-current="1"] .${NS}-rail-flyout-name{font-weight:600;}
.${NS}-rail-flyout-row > *:not(.${NS}-tintbg){position:relative;z-index:1;}
.${NS}-rail-flyout-tint{flex:none;display:inline-flex;align-items:center;justify-content:center;width:20px;height:22px;margin-left:2px;border-radius:var(--dsw-radius-sm,6px);color:var(--dsh-cockpit-tint,var(--dsw-alias-label-secondary,#c9c9cf));cursor:pointer;opacity:.85;}
.${NS}-rail-flyout-tint:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));opacity:1;}
.${NS}-rail-flyout-tint svg{flex:none;display:block;}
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

    // 主标题栏不在（关掉「标题栏导航」/ 空白态）时，按钮只能当 fixed 浮块。
    // 死坐标会「偏上 + 左宽右窄」：只读宿主会话标题 crumb 的 rect，
    //   · 垂直：按钮中线与 crumb 中线对齐（crumb padding:4px 8px，中线天然重合）
    //   · 水平：left = (文字左缘 - 按钮宽) / 2 → 左留白 == 右留白
    // 不写宿主样式、不改宿主 DOM，只写按钮自己的 style（值变了才写，observer 幂等）。
    function railFreePosition() {
      const crumb = document.querySelector('header[data-window-drag] [class*="crumbCurrent"]');
      const r = crumb && crumb.getBoundingClientRect();
      if (!r || (!r.width && !r.height)) return null;
      const btnW = 20;
      const padLeft = parseFloat(window.getComputedStyle(crumb).paddingLeft) || 8; // 实读 crumb 左内距
      const textLeft = r.left + padLeft;
      return {
        left: Math.max(4, Math.round((textLeft - btnW) / 2)),
        top: Math.max(4, Math.round(r.top + (r.height - btnW) / 2)),
      };
    }

    // 直接把按钮挂进标题栏 flex 流（📁 工作区按钮左边），位置由布局决定，不算坐标、不写宿主样式。
    // React 重渲染可能重建标题栏，故每轮比对父节点；已就位就不写 DOM，避免触发自己的 observer 自激。
    function railMountButton(btn) {
      const host = document.querySelector(RAIL.titlebarSel);
      const parent = host || document.body;
      if (btn.parentElement !== parent) parent.prepend(btn);
      const free = host ? '0' : '1';
      if (btn.dataset.free !== free) btn.dataset.free = free;
      // 只有 free 模式才需要算坐标；流内模式把 inline 坐标清掉，交回 flex 布局。
      const pos = free === '1' ? railFreePosition() : null;
      const l = pos ? `${pos.left}px` : '';
      const t = pos ? `${pos.top}px` : '';
      if (btn.style.left !== l) btn.style.left = l;
      if (btn.style.top !== t) btn.style.top = t;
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


    /** 浮层行左侧状态标识：与「会话下拉」完全一致 ——
     *  运行中→旋转圈；等待/完成未读→圆点；其他→琥珀月牙。 */
    function railFlyMark(doc, status) {
      const wrap = doc.createElement('span');
      wrap.className = `${NS}-row-status`;
      if (status === 'ongoing') {
        wrap.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="${NS}-row-spin"><circle cx="12" cy="12" r="9" opacity="0.25"></circle><path d="M21 12a9 9 0 0 0-9-9"></path></svg>`;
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
        const css = tintCss(row.tint);
        if (css) {
          // m03255：浮层同步左栏 9edaf4a——纯 DOM 拿不到伪元素，改用 tintbg 底色 span
          // （absolute inset:0、四角圆角、垫底）；选中行（row.current）right:44px 停到时间前 + 名称加粗。
          const bg = doc.createElement('span');
          bg.className = `${NS}-tintbg`;
          if (row.current) {
            bg.style.right = '44px';
          }
          btn.style.setProperty('--dsh-cockpit-tint', css);
          btn.insertBefore(bg, btn.firstChild);
        }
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
        frag.appendChild(railFlyRow(doc, state, { main: r.main, time: r.time, status: r.status, current: r.current, onSelect: r.onSelect, tint: r.tint, tintSessionId: r.tintSessionId, tintEnabled: r.tintEnabled }));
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
      const hostBound = !!state.hostEl && !readBoolPref(PREF_KEYS.railZero, true);
      // 绑宿主自带图标时，浮层要让出整条左侧栏的宽度，别盖住栏里的图标（不然点不到）。
      let railW = 0;
      if (hostBound) {
        const frame = document.querySelector(RAIL.frameSel);
        if (frame) {
          let cols = '';
          try { cols = getComputedStyle(frame).gridTemplateColumns || ''; } catch (_) { cols = ''; }
          if (!cols) cols = frame.style.gridTemplateColumns || '';
          const first = parseFloat(cols.trim().split(/\s+/)[0]);
          if (isFinite(first) && first > 0) railW = first;
        }
      }
      const minLeft = hostBound ? Math.max(railW + 8, Math.round((r.right || 0) + 6)) : 8;
      const width = Math.min(RAIL.flyWidth, Math.max(200, vw - minLeft - 16));
      // 清轨开启时按钮贴左缘 → 浮层也贴左缘；rect 全 0（jsdom / 未布局）时退回静态位置。
      const left = Math.max(minLeft, Math.min(Math.round(r.left || minLeft), vw - 8 - width));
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
      if (!readBoolPref(PREF_KEYS.railNav, true)) return;
      if (!readBoolPref(PREF_KEYS.railFlyout, true)) return;
      const zeroOn = readBoolPref(PREF_KEYS.railZero, true);
      if (zeroOn) {
        // 清轨开启：只有兜底按钮可见时才能悬停唤出。
        const btn = state.btn;
        if (!btn || btn.style.display === 'none') return;
      } else if (!state.hostEl) {
        // 清轨关闭：必须已经绑定到宿主自带的收起图标。
        return;
      }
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
      if (!readBoolPref(PREF_KEYS.railNav, true) || !readBoolPref(PREF_KEYS.railFlyout, true)) {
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

    // 只还原仍是「我们写的 important 0px」的元素；宿主已重新接管时强行覆盖反而会破坏布局。
    function railRestoreGrid(state) {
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
    }

    // 清轨关闭时，把悬停唤出绑到宿主自带的收起图标（button[data-sidebar-toggle]）。
    // React 可能重建该节点，所以每轮按需解绑/重绑（幂等，不重复挂监听）。
    function railBindHostToggle(state, want) {
      const host = want ? document.querySelector('[data-sidebar-toggle]') : null;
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

    function railPatchFrame() {
      if (!railState) return;
      const el = document.querySelector(RAIL.frameSel);
      const btn = railState.btn;
      const legacy = railLegacyPresent();
      const qol = document.querySelector(RAIL.qolSel);
      const zeroOn = readBoolPref(PREF_KEYS.railZero, true);
      const flyOn = readBoolPref(PREF_KEYS.railFlyout, true);
      // 旧包或 qol 汉堡在场 → 隐藏兜底按钮，避免出现两个展开入口。
      // 「清轨」关闭时兜底按钮也不显示（轨道还在，宿主自带图标可用）。
      const show = !!el && !legacy && !qol && zeroOn;
      railMountButton(btn);
      // 没有可用的收起态/悬浮入口时把浮层收起来。
      if (!el || legacy || !flyOn) railFlyClose(railState);
      // 清轨关闭 → 把之前写过的 grid 还原；同时把悬停唤出绑到宿主自带收起图标。
      if (!zeroOn) railRestoreGrid(railState);
      railBindHostToggle(railState, !zeroOn && flyOn && !!el && !legacy);
      const display = show ? '' : 'none';
      if (btn.style.display !== display) btn.style.display = display;
      const on = show ? '1' : '0';
      if (btn.dataset.on !== on) btn.dataset.on = on;
      // onClass 收起态标记：撤掉工作区按钮的负 margin，避免两个按钮贴一起。
      const root = document.documentElement;
      if (root.classList.contains(RAIL.onClass) !== show) root.classList.toggle(RAIL.onClass, show);
      if (railState.flyOpen) railFlyPosition(railState);
      if (legacy || !el || !zeroOn) return;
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
      for (const b of state.hostBinds || []) {
        try { b.el.removeEventListener('mouseenter', b.enter); b.el.removeEventListener('mouseleave', b.leave); } catch (_) { /* ignore */ }
      }
      state.hostBinds = [];
      state.hostEl = null;
      railRestoreGrid(state);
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
        if (tintPanelNode.current && tintPanelNode.current.contains(target)) return;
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
      prefListeners.add(refresh);
      unsubs.push(() => prefListeners.delete(refresh));
      const state = { ctx, sources: sources || {}, obs, btn, originals: new Map(), onDomReady: null, onResize, onDocDown, onKey, unsubs, flyEl: null, flyOpen: false, flyOpenTimer: 0, flyCloseTimer: 0, hostEl: null, hostBinds: [] };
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
        // 主开关「侧边栏导航」关闭时整套收起态能力（清轨 + 按钮 + 浮层）一律停用
        const master = readBoolPref(PREF_KEYS.railNav, true);
        const needRail = readBoolPref(PREF_KEYS.railZero, true) || readBoolPref(PREF_KEYS.railFlyout, true);
        if (master && needRail) {
          railStart(ctx, sources);
          // 开关拨动不会改 DOM，observer 不触发，这里主动补一次，让「关清轨」立即还原宿主 grid。
          if (railState) railPatchFrame();
        } else railStop();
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
        if (tintPanelNode.current && tintPanelNode.current.contains(node)) return true; // 色板浮层同理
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
          if (tintPanelNode.current && tintPanelNode.current.contains(e.target)) return; // 色板浮层同理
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

    function Menu({ pop, title, rows, actions, emptyText, loading, variant }) {
      if (!pop.open) return null;
      const renderRow = (row) => {
        if (row.divider) {
          return h('div', { key: row.key, className: `${NS}-row-divider`, role: 'separator' });
        }
        // 会话底色：色值走行内 CSS 变量（动态色不能进 STYLE_TEXT）。
        // 工作区行与底部操作项没有 tintSessionId → 不染色、不出现「⋯」。
        const tint = row.tintEnabled ? tintCss(row.tint) : null;
        // m03255：下拉同步左栏 9edaf4a 定稿形态——::before 伪元素圆角染色块，
        // 选中行（row.current）right:44px 停到时间前 + 加粗（标题胶囊），其余行铺满右侧。
        const cls = `${NS}-row-wrap${tint ? ` ${NS}-row-tinted${row.current ? ` ${NS}-row-tinted-current` : ''}` : ''}`;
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
                  onMouseEnter: (e) => scheduleTintHoverOpen(row.tintSessionId, e.currentTarget),
                  onMouseLeave: scheduleTintHoverClose,
                  onClick: (e) => {
                    cancelTintHoverTimers();
                    tintHoverMode = false;
                    e.preventDefault();
                    e.stopPropagation();
                    openTintPicker(row.tintSessionId, e.currentTarget);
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
     * 会话下拉的数据源：官方 store 优先（复刻侧栏 groupByWorkspace/sectionMembers 语义），
     * 否则回落 host 半 face.map()。
     * 会话作用域（⌄）与空白态标题栏（leading 槽里的会话名）共用这一份逻辑，避免两套语义。
     * @returns {{rows: Array, loading: boolean, wsId: string|null}}
     */
    function buildSessionRows({ ctx, wsSnap, sessSnap, data, wsId, currentId, official, statuses }) {
      let rows = [];
      const now = Date.now();
      // 会话底色：读一次色号表/总开关；组件订阅 prefs，写入后本函数重跑、行内 inline 色即时刷新。
      const tintEnabled = readBoolPref(PREF_KEYS.sessionTint, true) && readBoolPref(PREF_KEYS.navTint, true);
      const tintMap = readTintMap();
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
            tintSessionId: s.id,
            tint: tintEnabled ? (tintMap[s.id] || null) : null,
            tintEnabled,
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
      // 订阅色号表/总开关：设色后即时重渲染，重跑 buildSessionRows 拿到新的行内色。
      usePref(PREF_KEYS.tintMap, {});
      usePref(PREF_KEYS.sessionTint, true);
      usePref(PREF_KEYS.navTint, true);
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

      // 关掉标题栏导航也要保留全局色板（左侧栏菜单项仍会打开它）。
      if (!navEnabled) return h(TintPicker);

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
        h(TintPicker),
      );
    }

    // ---------- 2. 会话切换（conversation.session.header.actions） ----------

    function SessionMenu({ ctx, face, sessionId, sources, useSessionStatus }) {
      const navEnabled = usePref(PREF_KEYS.navEnabled, true);
      const navHover = usePref(PREF_KEYS.navHover, true);
      // 同 WorkspaceMenu：设色后即时重渲染本会话作用域的会话下拉。
      usePref(PREF_KEYS.tintMap, {});
      usePref(PREF_KEYS.sessionTint, true);
      usePref(PREF_KEYS.navTint, true);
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

    
    // 不遮挡的判据不是「窗口够宽」，而是宿主正文列右缘 → 胶囊锚点右缘的真实留白：
    // 留白放得下清单才自动展开，放不下就收成小胶囊。硬编码 760px / 1200px 会漏掉左侧栏，
    // 也算不准宿主可拖动的动态内容宽度（--dsh-chat-content-width），已弃用。
    const CAPSULE_PANEL_MIN = 200;
    const CAPSULE_PANEL_MAX = 320;
    const CAPSULE_PANEL_GUTTER = 16;
    // 宿主右侧宽度手柄 .wSkVaW_widthHandle[data-side=right] 的 left = 正文列右缘 + 24px
    const CAPSULE_HOST_HANDLE_INSET = 24;

    // 量「正文列右缘」：优先用宿主自己画出来的右侧宽度手柄（浏览器已算好真实像素，零假设），
    // 退回用宿主发布的列宽变量推居中列右缘；量不到返回 0 —— 宁可不自动展开，也不猜。
    function capsuleContentRight(contentEl) {
      if (!contentEl || typeof contentEl.getBoundingClientRect !== 'function') return 0;
      const handle = contentEl.querySelector('[data-width-handle="right"]');
      if (handle && typeof handle.getBoundingClientRect === 'function') {
        const left = handle.getBoundingClientRect().left;
        if (left > 0) return left - CAPSULE_HOST_HANDLE_INSET;
      }
      const box = contentEl.getBoundingClientRect();
      if (!(box.right > box.left)) return 0;
      const cs = typeof getComputedStyle === 'function' ? getComputedStyle(contentEl) : null;
      const column = cs ? parseFloat(cs.getPropertyValue('--dsh-conversation-column-width')) : NaN;
      const user = cs ? parseFloat(cs.getPropertyValue('--dsh-chat-user-width')) : NaN;
      const width = Number.isFinite(user) && user > 0
        ? user
        : Number.isFinite(column) && column > 0
          ? Math.max(680, Math.min(column * 0.64, 920))
          : 0;
      return width > 0 ? (box.left + box.right) / 2 + width / 2 : 0;
    }

    function Capsule({ useProjection, sessionId }) {
      const enabled = usePref(PREF_KEYS.capsuleEnabled, true);
      const todos = (typeof useProjection === 'function' ? useProjection('todos') : null) ?? [];
      // 展开态按会话隔离：每个 sessionId 一个 key，A 会话点开不会让 B 会话跟着开。
      // 用 usePref 订阅 key，切会话（key 变）会自动重读该会话自己的值，不残留也不串台。
      const variantKey = sessionId ? `${PREF_KEYS.capsuleVariant}.${sessionId}` : PREF_KEYS.capsuleVariant;
      // 三态：'auto'（默认，跟随自动展开 / hover）| 'panel'（显式展开）| 'mini'（显式收起，
      // 压过自动展开与 hover）。旧版只写 'mini'/'panel'，按显式态解释，向后兼容。
      const variant = usePref(variantKey, 'auto');
      const pinned = variant === 'panel';
      const capsuleAuto = usePref(PREF_KEYS.capsuleAuto, true);
      const [hovered, setHovered] = useState(false);
      const [roomy, setRoomy] = useState(false);
      const [panelWidth, setPanelWidth] = useState(CAPSULE_PANEL_MAX);
      // 自己 append 到第二行的容器：既用于 portal，也用于量锚点右缘（见下方 measure）
      const boxRef = useRef(null);
      const [box, setBox] = useState(null);
      // 面板 id 用 useId：多会话视图并存时不会撞重复 id，aria-controls 指向确定
      const panelId = `${NS}-panel-${useId()}`;
      // 用户显式收起优先级最高：旧版 expanded = pinned || hovered || docked 是无条件 OR，
      // 点图标 / Esc 都改不动 docked，所以「点了收不起」。这里让 mini 压过一切。
      const docked = capsuleAuto && roomy;
      const expanded = variant === 'mini' ? false : pinned || docked || hovered;
      // 收起统一入口：Esc 与点击都走这里，保证两种手势都能真的清掉自动展开态。
      const collapse = useCallback(() => {
        setHovered(false);
        writePref(variantKey, 'mini');
      }, [variantKey]);
      // Esc 收起：文档级监听（焦点不在胶囊上时也要能收）；输入区内的 Esc 不拦。
      // 胶囊本身被关掉时不挂监听，免得任意一次 Esc 都去改记忆。
      useEffect(() => {
        if (!enabled || !expanded) return undefined;
        const onKey = (e) => {
          if (e.key !== 'Escape') return;
          const el = e.target;
          if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
          collapse();
        };
        document.addEventListener('keydown', onKey, true);
        return () => {
          document.removeEventListener('keydown', onKey, true);
        };
      }, [enabled, expanded, collapse]);

      // 真实几何：量「宿主正文列右缘 → 胶囊锚点右缘」的留白，面板宽度按留白 clamp。
      // 量不到（jsdom / 非会话视图）就保守不自动展开；resize / RO / 宿主改宽度变量都会重测。
      useEffect(() => {
        const measure = () => {
          if (typeof window === 'undefined' || typeof document === 'undefined') return;
          const contentEl = document.querySelector('[data-conversation-content]');
          const contentRight = capsuleContentRight(contentEl);
          const anchorEl = boxRef.current;
          const anchorRight = anchorEl && typeof anchorEl.getBoundingClientRect === 'function'
            ? anchorEl.getBoundingClientRect().right
            : 0;
          const rightEdge = anchorRight || contentRight || (window.innerWidth || 0);
          const gap = contentRight > 0 ? rightEdge - contentRight - CAPSULE_PANEL_GUTTER : 0;
          setPanelWidth(Math.max(CAPSULE_PANEL_MIN, Math.min(CAPSULE_PANEL_MAX, Math.floor(gap))));
          setRoomy(gap >= CAPSULE_PANEL_MIN);
        };
        measure();
        let ro = null;
        let mo = null;
        if (typeof ResizeObserver !== 'undefined' && typeof document !== 'undefined' && document.documentElement) {
          ro = new ResizeObserver(measure);
          ro.observe(document.documentElement);
        }
        // 宿主拖动宽度手柄只改内联 CSS 变量、元素尺寸不变 → RO 不会触发，补一个 style 观察
        const contentEl = typeof document !== 'undefined' ? document.querySelector('[data-conversation-content]') : null;
        const widthHost = contentEl ? (contentEl.parentElement || contentEl) : null;
        if (widthHost && typeof MutationObserver !== 'undefined') {
          mo = new MutationObserver(measure);
          mo.observe(widthHost, { attributes: true, attributeFilter: ['style'] });
        }
        if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('resize', measure);
        return () => {
          if (typeof window !== 'undefined' && window.removeEventListener) window.removeEventListener('resize', measure);
          if (ro) ro.disconnect();
          if (mo) mo.disconnect();
        };
      }, [box]);

      // ---------- 落到第二行（对话/轨迹/上下文 那一行） ----------
      // 宿主第二行没有可用槽位（tabs 由宿主按 View 名册直接画，契约里只有
      // conversation.session.header.views.actions 这个「更多」菜单行槽），
      // 所以只能：自己在 tabs 行 append 一个普通 div 当容器，把胶囊 portal 进去。
      // 容器是我们自己 append 的普通节点，React 只管它的内容 —— 不会被宿主的
      // 协调过程误删（React 只认自己 fiber 里的子节点）。
      const hostRef = useRef(null); // 第一行（utilities 槽）里的占位，用来定位所属 header
      const syncRef = useRef(() => {});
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
        // 按「当前视觉状态」取反，而不是按 pinned 取反：自动展开时 pinned=false，
        // 旧写法第一次点击只会变成「固定展开」，画面毫无变化，用户以为点不动。
        if (expanded) {
          collapse(); // 写 'mini'：显式收起压过 docked 与 hover，点了就真的收起
          return;
        }
        // 够宽（自动展开可用）时回到默认 auto；空间不够 / 关了自动开关才显式固定展开。
        writePref(variantKey, docked ? 'auto' : 'panel');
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
                style: { width: `${panelWidth}px` },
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

    // ---------- 3c. 队列保险箱（conversation.input.dock，按 sessionId 隔离） ----------

    // 排队消息（含图片 attachment 引用）本来就随 agent/inbox/spliced 落进会话日志，
    // 图片字节也按 sha256 存在 $DSH_HOME/attachments/v1/objects/；重启后「队列全没了」
    // 多数是 cold session 的 inbox 投影没加载、QueueDock 不渲染，而不是数据被删。
    // 方案 A'（用户 2026-11-10 拍板）：把投影队列镜像到 localStorage，重启后提醒条
    // 直接把「投影里看不到的那些」经 session.prompt(content,'queue') 真放回队列，
    // 图片走 session.readAttachment 读回字节转 base64 一并提交，官方 QueueDock 随即显示。
    // 保险：点击时先 refreshProjections 再核对一次投影，服务端队列若还在就只恢复显示、
    // 绝不重放；成功后把已放回条目从快照移除（重放会生成新 attachmentId，内容指纹
    // 对不上会误报）。会话隔离：快照 key 拼 sessionId，切会话重读，绝不共用全局 key。
    // 图片引用必须存完整 ImageAttachmentRef（bytes/width/height 必填），否则
    // session/attachment 校验不过读不回字节；旧快照缺字段时降级为只放回文本。

    const QUEUE_VAULT_VERSION = 1;

    function queueVaultKey(sessionId) {
      return `${PREF_KEYS.queueVault}.${sessionId}`;
    }

    /** projection 的一条排队消息 → 可 JSON 化的最小快照（只存引用，不存图片字节）。 */
    function vaultItemOf(row, index) {
      if (!row || typeof row !== 'object') return null;
      const content = Array.isArray(row.content) ? row.content : [];
      const texts = [];
      const images = [];
      for (const part of content) {
        if (!part || typeof part !== 'object') continue;
        if (part.type === 'text' && typeof part.text === 'string') {
          texts.push(part.text);
        } else if (part.type === 'image') {
          const a = part.attachment ?? part;
          if (a && typeof a.attachmentId === 'string') {
            // 存完整的 ImageAttachmentRef：session/attachment 要校验 bytes/width/height，
            // 少一个字段读图就会被判 ATTACHMENT_CORRUPT（dsh-attachment-local readImageFile）。
            // projection 里 part.attachment 本来就是完整引用，原样留着即可。
            images.push({
              attachmentId: a.attachmentId,
              mediaType: QV_IMAGE_TYPES.has(a.mediaType) ? a.mediaType : 'image/png',
              bytes: Number(a.bytes) || 0,
              width: Number(a.width) || 0,
              height: Number(a.height) || 0,
              ...(a.name ? { name: a.name } : {}),
              ...(a.originalDimensions ? { originalDimensions: a.originalDimensions } : {}),
            });
          }
        }
      }
      const text = texts.join('\n');
      const id = typeof row.id === 'string' && row.id ? row.id : `idx-${index}-${text.slice(0, 24)}`;
      const source = row.source && typeof row.source === 'object' ? row.source : null;
      return {
        id,
        rpcId: typeof row.rpcId === 'string'
          ? row.rpcId
          : (source && typeof source.rpcId === 'string' ? source.rpcId : null),
        text,
        images,
      };
    }

    function readVault(sessionId) {
      if (!sessionId) return null;
      try {
        const raw = localStorage.getItem(queueVaultKey(sessionId));
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || parsed.v !== QUEUE_VAULT_VERSION || !Array.isArray(parsed.items)) return null;
        return parsed;
      } catch {
        return null;
      }
    }

    function writeVault(sessionId, vault) {
      if (!sessionId) return;
      try {
        const key = queueVaultKey(sessionId);
        if (!vault || !vault.items || vault.items.length === 0) localStorage.removeItem(key);
        else localStorage.setItem(key, JSON.stringify(vault));
      } catch {
        // 隐私模式 / 配额满：写不进也不能影响队列本身
      }
    }

    /** Uint8Array → base64，分块避免 String.fromCharCode 参数过多爆栈（照抄宿主 bytesToBase64）。 */
    function bytesToBase64(data) {
      let binary = '';
      const chunk = 32768;
      for (let offset = 0; offset < data.length; offset += chunk) {
        binary += String.fromCharCode(...data.subarray(offset, offset + chunk));
      }
      return btoa(binary);
    }

    const QV_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

    /**
     * 快照条目 → 输入框草稿的纯文本：文本 + 每张图一行占位提示。
     * 宿主的 setDraft 只收纯文本、没有可靠的图片写入口，所以图片降级为一行
     * 「请手动拖回」提示，让用户自己把图补回输入框（方案 A）。
     */
    function draftTextOf(item, imageHint) {
      const lines = [];
      if (item.text && item.text.trim()) lines.push(item.text.trim());
      for (const a of item.images || []) {
        const name = a.name || a.attachmentId || '?';
        lines.push(imageHint.replace('{name}', name));
      }
      return lines.join('\n');
    }

    /** 快照条目 → session/prompt 的 content：文本 + 读回字节的图片。 */
    async function queueContentOf(item, readImage) {
      const content = [];
      if (item.text && item.text.trim()) content.push({ type: 'text', text: item.text });
      for (const a of item.images || []) {
        if (typeof readImage !== 'function') continue;
        const mediaType = QV_IMAGE_TYPES.has(a.mediaType) ? a.mediaType : 'image/png';
        // session/attachment 的 schema 要求完整引用（bytes/width/height 必填）
        const ref = {
          attachmentId: a.attachmentId,
          mediaType,
          bytes: Number(a.bytes) || 0,
          width: Number(a.width) || 0,
          height: Number(a.height) || 0,
          ...(a.name ? { name: a.name } : {}),
          ...(a.originalDimensions ? { originalDimensions: a.originalDimensions } : {}),
        };
        // 旧快照只存了 attachmentId/mediaType/name，读不回字节就只放回文本，
        // 别让一张图把整批消息卡死
        if (!ref.bytes || !ref.width || !ref.height) continue;
        try {
          const result = await readImage(ref);
          if (!result || !result.ok || !result.value || !result.value.data) continue;
          content.push({
            type: 'image',
            mediaType,
            data: bytesToBase64(result.value.data),
            ...(ref.name ? { name: ref.name } : {}),
          });
        } catch (_) {
          // 单张图读不回不影响其余消息
        }
      }
      if (!content.length) content.push({ type: 'text', text: item.text || '(image)' });
      return content;
    }

    function queueFingerprint(item) {
      return `${item.text}::${(item.images || []).map((a) => a.attachmentId).join(',')}`;
    }

    /** 当前投影里已存在的 id / rpcId / 内容指纹，用来判断快照里哪些真的丢了。 */
    function liveIndex(rows) {
      const ids = new Set();
      const keys = new Set();
      for (const row of rows) {
        if (row && typeof row.id === 'string') ids.add(row.id);
        const topRpc = row && typeof row.rpcId === 'string' ? row.rpcId : null;
        if (topRpc) ids.add(topRpc);
        const srcRpc = row && row.source && typeof row.source.rpcId === 'string' ? row.source.rpcId : null;
        if (srcRpc) ids.add(srcRpc);
        const live = vaultItemOf(row, 0);
        if (live) keys.add(queueFingerprint(live));
      }
      return { ids, keys };
    }

    // id / rpcId / 内容指纹三选一命中就认为「这条已经在队列里了」，
    // 避免 Host 重启后重新生成 id 造成误报
    function missingItems(items, rows) {
      const { ids, keys } = liveIndex(rows);
      return items.filter((it) =>
        !ids.has(it.id)
        && !(it.rpcId && ids.has(it.rpcId))
        && !keys.has(queueFingerprint(it)));
    }

    function QueueVault({ useProjection, sessionId, submitQueue, readImage, refreshProjections, writeDraft }) {
      const enabled = usePref(PREF_KEYS.queueVault, true);
      const inbox = typeof useProjection === 'function' ? useProjection('inbox') : null;
      const rows = inbox && Array.isArray(inbox['next-turn']) ? inbox['next-turn'] : [];
      const [vault, setVault] = useState(() => readVault(sessionId));
      // 琥珀提醒必须连续稳定 600ms 才亮：删除/消费时投影先变、快照 250ms 后才跟上，
      // 中间 pending 会短暂 >0，不能让它闪出一块白底黄字。
      const [alertVisible, setAlertVisible] = useState(false);
      const [busy, setBusy] = useState(false);
      const [error, setError] = useState(false);
      // 本组件生命周期内是否见过非空投影：用来区分「本地把队列消费完了」和
      // 「重启后 cold session 投影还没加载」——后者绝不能把保险箱清空。
      const sawRows = useRef(false);
      const lastWrite = useRef('');
      // 放回流程里要读「最新」投影，不能闭包捕获渲染时的旧 rows
      const rowsRef = useRef(rows);
      rowsRef.current = rows;
      const busyRef = useRef(false);

      useEffect(() => {
        // 切会话：重读该会话自己的快照，收起提醒，不残留上一个会话的状态
        setVault(readVault(sessionId));
        setAlertVisible(false);
        setBusy(false);
        setError(false);
        busyRef.current = false;
        sawRows.current = false;
        lastWrite.current = '';
      }, [sessionId]);

      useEffect(() => {
        if (!enabled || !sessionId) return undefined;
        const hasRows = rows.length > 0;
        if (hasRows) sawRows.current = true;
        const timer = setTimeout(() => {
          if (hasRows) {
            const items = rows.map(vaultItemOf).filter(Boolean);
            const next = { v: QUEUE_VAULT_VERSION, items };
            const serialized = JSON.stringify(next);
            // 内容指纹没变就不 setState，避免 projection 引用抖动引发写回循环
            if (serialized !== lastWrite.current) {
              lastWrite.current = serialized;
              writeVault(sessionId, next);
              setVault(next);
            }
          } else if (sawRows.current) {
            // 本地确实把队列消费空了 → 保险箱同步清空，避免下次误报
            writeVault(sessionId, null);
            setVault(null);
            sawRows.current = false;
            lastWrite.current = '';
          }
        }, 250);
        return () => clearTimeout(timer);
      }, [enabled, sessionId, rows]);

      // 保护标记不常驻左侧：把盾牌插到官方队列每条消息「编辑」按钮的左边，
      // 悬浮提示该条已被保护。副作用绑定当前会话组件实例，切会话 / 关开关 /
      // 队列清空 / 卸载时清干净，绝不给别的会话留残留标记。
      useEffect(() => {
        const markAttr = `data-${NS}-qv-mark`;
        let tipEl = null;
        const hideTip = () => {
          if (tipEl && tipEl.parentNode) tipEl.parentNode.removeChild(tipEl);
          tipEl = null;
        };
        const clearMarks = () => {
          hideTip();
          if (typeof document === 'undefined') return;
          for (const node of Array.from(document.querySelectorAll(`[${markAttr}]`))) {
            if (node.parentNode) node.parentNode.removeChild(node);
          }
        };
        const liveCount = rows.length;
        if (!enabled || !sessionId || liveCount === 0 || typeof document === 'undefined') {
          clearMarks();
          return undefined;
        }
        const tip = t('queueVault.mark.tip');
        // 自绘 tooltip 挂 body，hover 立即出现（原生 title 要等 1~2 秒）；不受队列行 overflow 裁切。
        const showTip = (mark) => {
          hideTip();
          const el = document.createElement('div');
          el.className = `${NS}-qv-tip`;
          el.setAttribute('role', 'tooltip');
          el.textContent = tip;
          document.body.appendChild(el);
          const r = mark.getBoundingClientRect();
          const w = el.offsetWidth;
          const hgt = el.offsetHeight;
          const maxLeft = (window.innerWidth || 1024) - w - 8;
          let left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, maxLeft));
          let top = r.top - hgt - 8;
          if (top < 8) top = r.bottom + 8;
          el.style.left = `${left}px`;
          el.style.top = `${top}px`;
          tipEl = el;
        };
        const shield =
          '<svg viewBox="0 0 14 14" fill="none" aria-hidden="true">'
          + '<path d="M7 1.2 11.8 3v3.7c0 3-2 5-4.8 6.1-2.8-1.1-4.8-3.1-4.8-6.1V3L7 1.2Z" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/>'
          + '<path d="m4.9 6.8 1.5 1.5 2.7-2.7" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>'
          + '</svg>';
        const sync = () => {
          const docks = document.querySelectorAll('[data-queue-dock]');
          for (const dock of Array.from(docks)) {
            const list = dock.querySelector('ul');
            if (!list) continue;
            let seen = 0;
            for (const li of Array.from(list.children)) {
              // data-submission-echo 是本地乐观项，还没进 Host 队列/保险箱
              if (!(li instanceof HTMLElement) || li.hasAttribute('data-submission-echo')) continue;
              if (seen >= liveCount) break;
              seen += 1;
              // QueueDock 的 .actions 永远是 li 的最后一个子元素
              const actions = li.lastElementChild;
              if (!actions || actions.tagName !== 'DIV') continue;
              const buttons = actions.querySelectorAll('button');
              if (buttons.length < 3) continue; // 编辑态只有 保存/取消，别插
              if (actions.querySelector(`[${markAttr}]`)) continue;
              const mark = document.createElement('span');
              mark.className = `${NS}-qv-mark`;
              mark.setAttribute(markAttr, '');
              mark.setAttribute('data-tip', tip);
              mark.setAttribute('aria-label', tip);
              mark.setAttribute('role', 'img');
              mark.innerHTML = shield;
              mark.addEventListener('mouseenter', () => showTip(mark));
              mark.addEventListener('mouseleave', hideTip);
              actions.insertBefore(mark, buttons[0]);
            }
          }
        };
        let frame = 0;
        const schedule = () => {
          if (frame) return;
          frame = requestAnimationFrame(() => {
            frame = 0;
            sync();
          });
        };
        sync();
        const obs = new MutationObserver(schedule);
        obs.observe(document.body, { childList: true, subtree: true });
        return () => {
          obs.disconnect();
          if (frame) cancelAnimationFrame(frame);
          clearMarks();
        };
      }, [enabled, sessionId, rows.length]);

      const items = vault && Array.isArray(vault.items) ? vault.items : [];
      // id / rpcId / 内容指纹三选一命中就认为「这条已经在队列里了」，避免误报
      const pending = missingItems(items, rows);
      const alert = pending.length > 0;

      // 删除/消费队列时投影先变、快照要 250ms 才跟上，那段窗口里 pending 会短暂 >0。
      // 只有连续稳定 600ms 都仍有未显示消息（真·重启 cold session）才亮琥珀提醒，
      // 这样正常删除绝不会闪出一块白底黄字。
      useEffect(() => {
        if (!enabled || !alert) {
          setAlertVisible(false);
          setError(false); // 提醒收起时顺手清掉上一轮的失败态，别带到下一次
          return undefined;
        }
        const timer = setTimeout(() => setAlertVisible(true), 600);
        return () => clearTimeout(timer);
      }, [enabled, alert]);

      // 平时零打扰：队列正常时不渲染提醒条，保护状态改由队列行内的盾牌图标表达；
      // 只有重启后「快照里有、投影里没有」才亮琥珀条，点一下按当前队列是否为空分流：
      // 空 → 恢复到输入框草稿（可继续编辑），非空 → 把消息（含图片）放回队列。
      if (!enabled || !alertVisible) return null;

      const restore = async () => {
        if (busyRef.current) return;
        busyRef.current = true;
        setBusy(true);
        setError(false);
        try {
          // 保险：点击后先让宿主把 projection 重新拉一遍，再等它回流一小会儿。
          // 若服务端队列其实还在、只是 UI 没加载出来，pending 会归零 → 只恢复显示、
          // 绝不重放（重放会产生重复消息）；只有确实「投影里没有」才走真·重新入队。
          if (typeof refreshProjections === 'function') {
            try { await refreshProjections(sessionId); } catch (_) { /* 只读刷新，失败继续 */ }
            for (let i = 0; i < 6; i += 1) {
              if (missingItems(items, rowsRef.current).length === 0) break;
              await new Promise((resolve) => setTimeout(resolve, 150));
            }
          }
          const current = missingItems(items, rowsRef.current);
          if (!current.length) return; // 服务端队列还在，投影自己会显示，快照留给写回逻辑消化

          // 点击瞬间「当前队列是否为空」决定去向：空 → 恢复到输入框草稿；非空 → 真·重新入队。
          // 队列空且 agent 空闲时，prompt(...,'queue') 的第一条会立即开跑 = 一点恢复就
          // 自动发出去了；改写输入框草稿正好堵住这个坑，用户可继续编辑、自己决定何时发。
          const queueEmpty = (rowsRef.current || []).length === 0;
          if (queueEmpty) {
            if (typeof writeDraft !== 'function') throw new Error('draft writer unavailable');
            const hint = t('queueVault.imagePlaceholder');
            // 多条按原队列顺序拼成一段纯文本；图片降级成「请手动拖回」占位行（方案 A）
            const text = current
              .map((it) => draftTextOf(it, hint))
              .filter((s) => s && s.trim())
              .join('\n\n')
              .trim();
            if (!text) throw new Error('nothing to restore');
            // writeDraft 内部走官方 setDraft（Lexical）：追加到已有草稿后、回读校验，
            // 失败会抛错 → 本批快照不削，下次可重试，绝不退回入队误发。
            await writeDraft(text);
            const done = new Set(current);
            const rest = items.filter((it) => !done.has(it));
            const next = { v: QUEUE_VAULT_VERSION, items: rest };
            writeVault(sessionId, rest.length ? next : null);
            setVault(rest.length ? next : null);
          } else {
            if (typeof submitQueue !== 'function') throw new Error('queue submitter unavailable');
            // 逐条 await 保持原顺序（FIFO）：入队只有 session.prompt(content,'queue') 一条路，
            // 队列非空时新消息排在现有队列之后，不会立即开跑。
            for (let i = 0; i < current.length; i += 1) {
              const content = await queueContentOf(current[i], readImage);
              const result = await submitQueue(content, 'queue');
              if (result && result.ok === false) throw new Error('submit rejected');
              // 重放会生成新 attachmentId，内容指纹对不上旧快照；
              // 成功一条就从快照里划掉一条，避免下一轮又误报「未显示」
              const rest = current.slice(i + 1);
              const next = { v: QUEUE_VAULT_VERSION, items: rest };
              writeVault(sessionId, rest.length ? next : null);
              setVault(rest.length ? next : null);
            }
          }
          lastWrite.current = '';
        } catch (_) {
          // 失败保留未放回的项，点一下即可重试；已成功的已从快照移除
          setError(true);
        } finally {
          busyRef.current = false;
          setBusy(false);
        }
      };

      const ignore = () => {
        // 误报时丢掉这份快照，别再提醒；不影响服务端队列
        writeVault(sessionId, null);
        setVault(null);
        setError(false);
        lastWrite.current = '';
      };

      // 文案随分流切换：渲染期队列是否为空决定「恢复到输入框」还是「放回队列」。
      // 分流判定在 restore() 内用点击当下刷新后的 rowsRef.current，这里只管展示。
      const queueEmpty = rows.length === 0;
      const label = busy
        ? (queueEmpty ? t('queueVault.restoring.draft') : t('queueVault.restoring'))
        : error
          ? (queueEmpty ? t('queueVault.failed.draft') : t('queueVault.failed'))
          : (queueEmpty ? t('queueVault.alert.draft') : t('queueVault.alert'))
            .replace('{n}', String(pending.length));

      return h(
        'div',
        { className: `${NS}-qv` },
        h(
          'button',
          {
            className: `${NS}-qv-chip`,
            'data-state': error ? 'error' : 'alert',
            disabled: busy,
            onClick: restore,
          },
          h('span', { className: `${NS}-qv-glyph` }, busy ? '⟳' : error ? '!' : '⚠'),
          h('span', { className: `${NS}-qv-text` }, label),
        ),
        h(
          'button',
          {
            className: `${NS}-qv-ignore`,
            disabled: busy,
            title: t('queueVault.ignore'),
            'aria-label': t('queueVault.ignore'),
            onClick: ignore,
          },
          '×',
        ),
      );
    }

    // ---------- 4. 设置页（settings.section） ----------

    function Switch({ checked, onChange, label, disabled }) {
      return h('button', {
        className: `${NS}-switch`,
        role: 'switch',
        'aria-checked': checked,
        'aria-label': label,
        disabled: disabled ? 'disabled' : undefined,
        title: disabled ? t('settings.gated.hint') : undefined,
        onClick: () => {
          if (!disabled) onChange(!checked);
        },
      });
    }

    // 会话内容对齐：用户 2026-11-10 拍板「默认，左对齐」用下拉选，不用布尔开关。
    const CONTENT_ALIGN_OPTIONS = [
      { value: 'default', labelKey: 'settings.contentAlign.opt.default' },
      { value: 'left', labelKey: 'settings.contentAlign.opt.left' },
    ];

    function readContentAlign() {
      // 只认 'left'；脏值 / 旧值一律回落 'default'，不让奇怪的值把布局带偏
      return readPref(PREF_KEYS.contentAlign, 'default') === 'left' ? 'left' : 'default';
    }

    function SelectRow({ titleKey, descKey }) {
      // 走 usePref：设置页改值后 prefListeners 会回放，下拉与运行时样式同步
      const value = usePref(PREF_KEYS.contentAlign, 'default') === 'left' ? 'left' : 'default';
      return h(
        'div',
        { className: `${NS}-set-row` },
        h(
          'div',
          null,
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          h('div', { className: `${NS}-set-row-desc` }, t(descKey)),
        ),
        h(
          'select',
          {
            className: `${NS}-set-select`,
            'aria-label': t(titleKey),
            value,
            onChange: (e) => writePref(PREF_KEYS.contentAlign, e.target.value === 'left' ? 'left' : 'default'),
          },
          CONTENT_ALIGN_OPTIONS.map((opt) =>
            h('option', { key: opt.value, value: opt.value }, t(opt.labelKey)),
          ),
        ),
      );
    }

    function ToggleRow({ titleKey, descKey, prefKey, fallback, disabledBy, child, descClamp }) {
      // 走 usePref：fallback 是布尔时会用 readBoolPref 归一，脏值不会出现
      // 「开关显示关、运行时却按默认值生效」的自相矛盾
      const value = usePref(prefKey, fallback);
      // 依赖某个上层开关（如「悬浮自动展开」依赖「标题栏导航」）：上层关着时本行不可操作
      const gate = usePref(disabledBy || prefKey, true);
      const disabled = !!disabledBy && gate === false;
      return h(
        'div',
        { className: child ? `${NS}-set-row ${NS}-set-row-child` : `${NS}-set-row` },
        h(
          'div',
          null,
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          h('div', { className: descClamp ? `${NS}-set-row-desc ${NS}-set-row-desc-clamp` : `${NS}-set-row-desc` }, t(descKey)),
        ),
        h(Switch, {
          checked: value,
          label: t(titleKey),
          disabled,
          // 两个导航主开关互不限制、可同时打开；每个开关只写自己的 pref
          onChange: (next) => writePref(prefKey, next),
        }),
      );
    }

    function SettingsPage() {
      // 分页签：导航 / 任务胶囊 / 其他 / 会话管理。四个面板都挂载、只切显隐，
      // 保证设置项状态不丢、自检也能一次数到全部开关。
      const [tab, setTab] = useState('nav');
      const tabBtn = (key, labelKey) =>
        h(
          'button',
          {
            type: 'button',
            role: 'tab',
            className: `${NS}-set-tab`,
            'aria-selected': tab === key ? 'true' : 'false',
            onClick: () => setTab(key),
          },
          t(labelKey),
        );
      const panel = (key, children) =>
        h(
          'div',
          { className: `${NS}-set-panel`, role: 'tabpanel', hidden: tab !== key ? true : undefined },
          children,
        );
      return h(
        'div',
        { className: `${NS}-set` },
        h('h2', null, t('settings.title')),
        h('p', { className: `${NS}-set-sub` }, t('settings.subtitle')),
        h(
          'div',
          { className: `${NS}-set-tabs`, role: 'tablist' },
          tabBtn('nav', 'settings.tab.nav'),
          tabBtn('capsule', 'settings.tab.capsule'),
          tabBtn('other', 'settings.tab.other'),
          tabBtn('session', 'settings.tab.session'),
        ),
        panel('nav', [
          h(ToggleRow, {
            key: 'set-nav',
            titleKey: 'settings.navToggle.title',
            descKey: 'settings.navToggle.desc',
            prefKey: PREF_KEYS.navEnabled,
            fallback: true,
          }),
          h(ToggleRow, {
            key: 'set-navhover',
            titleKey: 'settings.navHover.title',
            descKey: 'settings.navHover.desc',
            prefKey: PREF_KEYS.navHover,
            fallback: true,
            disabledBy: PREF_KEYS.navEnabled,
            child: true,
          }),
          h(ToggleRow, {
            key: 'set-railnav',
            titleKey: 'settings.railNav.title',
            descKey: 'settings.railNav.desc',
            prefKey: PREF_KEYS.railNav,
            fallback: true,
          }),
          h(ToggleRow, {
            key: 'set-railzero',
            titleKey: 'settings.railZero.title',
            descKey: 'settings.railZero.desc',
            prefKey: PREF_KEYS.railZero,
            fallback: true,
            disabledBy: PREF_KEYS.railNav,
            child: true,
          }),
          h(ToggleRow, {
            key: 'set-railflyout',
            titleKey: 'settings.railFlyout.title',
            descKey: 'settings.railFlyout.desc',
            prefKey: PREF_KEYS.railFlyout,
            fallback: true,
            disabledBy: PREF_KEYS.railNav,
            child: true,
          }),
          h(ToggleRow, {
            key: 'set-navtint',
            titleKey: 'tint.nav.title',
            descKey: 'tint.nav.desc',
            prefKey: PREF_KEYS.navTint,
            fallback: true,
          }),
        ]),
        panel('capsule', [
          h(ToggleRow, {
            key: 'set-caps',
            titleKey: 'settings.capsuleToggle.title',
            descKey: 'settings.capsuleToggle.desc',
            prefKey: PREF_KEYS.capsuleEnabled,
            fallback: true,
          }),
          h(ToggleRow, {
            key: 'set-capsauto',
            titleKey: 'settings.capsuleAuto.title',
            descKey: 'settings.capsuleAuto.desc',
            prefKey: PREF_KEYS.capsuleAuto,
            fallback: true,
          }),
          h(ToggleRow, {
            key: 'set-hidetodo',
            titleKey: 'settings.hideTodoToggle.title',
            descKey: 'settings.hideTodoToggle.desc',
            prefKey: PREF_KEYS.hideOfficialTodo,
            fallback: true,
          }),
        ]),
        panel('other', [
          h(ToggleRow, {
            key: 'set-extras',
            titleKey: 'settings.extrasAlways.title',
            descKey: 'settings.extrasAlways.desc',
            prefKey: PREF_KEYS.extrasAlways,
            fallback: true,
          }),
          h(ToggleRow, {
            key: 'set-extrasauto',
            titleKey: 'settings.extrasAuto.title',
            descKey: 'settings.extrasAuto.desc',
            prefKey: PREF_KEYS.extrasAuto,
            fallback: false,
          }),
          h(SelectRow, {
            key: 'set-contentalign',
            titleKey: 'settings.contentAlign.title',
            descKey: 'settings.contentAlign.desc',
          }),
          h(ToggleRow, {
            key: 'set-navarrows',
            titleKey: 'settings.navArrows.title',
            descKey: 'settings.navArrows.desc',
            prefKey: PREF_KEYS.navArrows,
            fallback: true,
          }),
        ]),
        panel('session', [
          h(ToggleRow, {
            key: 'set-tint',
            titleKey: 'tint.settings.title',
            descKey: 'tint.settings.desc',
            prefKey: PREF_KEYS.sessionTint,
            fallback: true,
          }),
          h(ToggleRow, {
            key: 'set-queuevault',
            titleKey: 'queueVault.settings.title',
            descKey: 'queueVault.settings.desc',
            descClamp: true,
            prefKey: PREF_KEYS.queueVault,
            fallback: true,
          }),
        ]),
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
      //    组件内部用绝对定位向下拉出面板，宽度按宿主正文列右缘实测收进留白，不压会话文字。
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

      // 3c. 队列保险箱：conversation.input.dock 是 list 槽，按 id 去重，
      //     再注册一个不同 id 的条目即可与 'todo' 顶替项、官方 'queue' 并存。
      //     inject 按 sessionId 拿到该会话的 ISession（sessions.binding(id).session），
      //     把 prompt / readAttachment / refreshProjections / 写输入框草稿 四个能力传给组件；
      //     「写草稿」走 conversation.input.for(actx).setDraft（Lexical 官方入口），
      //     队列空时用它把消息恢复到输入框，绝不退回入队误发；
      //     拿不到 binding / composer 时能力为空，组件显示「恢复失败，点此重试」而不崩。
      const disposeQueueVaultSlot = ctx.slots.inject('conversation.input.dock', () =>
        ctx.slots.register(
          {
            name: 'conversation.input.dock',
            id: `${NS}-queue-vault`,
            order: 10,
            label: 'Cockpit queue vault',
            inject: (sessionId) => {
              const sessions = () => readService(ctx, 'sessions');
              const face = () => {
                const svc = sessions();
                const binding = svc && typeof svc.binding === 'function' ? svc.binding(sessionId) : null;
                return binding && binding.session ? binding.session : null;
              };
              return {
                sessionId,
                // 真·重新入队：session.prompt(content, 'queue') → 服务端 agent.followup → inbox next-turn
                submitQueue: (content, mode) => {
                  const s = face();
                  if (!s || typeof s.prompt !== 'function') throw new Error('session unavailable');
                  return s.prompt(content, mode);
                },
                // 带图消息先把 durable 附件读回 Uint8Array，再转 base64 塞进 content
                readImage: (attachment) => {
                  const s = face();
                  if (!s || typeof s.readAttachment !== 'function') throw new Error('session unavailable');
                  return s.readAttachment(attachment);
                },
                // 放回前的保险：让宿主重拉一次投影，确认队列是不是真的丢了
                refreshProjections: (id) => {
                  const svc = sessions();
                  return svc && typeof svc.refreshProjections === 'function'
                    ? svc.refreshProjections(id || sessionId)
                    : Promise.resolve();
                },
                // 队列空时把消息恢复成输入框草稿（纯文本；图片由组件侧降级成占位行）。
                // 唯一正确入口是官方 setDraft（内部走 Lexical editor.update）：
                // DOM 直写 / localStorage 直写 / 自造事件在 Lexical 上必败。
                // 拿法参照 dsh-idea-bridge 已实战的 resolveComposerInput：
                // sessions.scope(sessionId) 取 actx → conversation.input.for(actx) 取 input。
                writeDraft: (text) => {
                  const svc = sessions();
                  const actx = svc && typeof svc.scope === 'function' ? svc.scope(sessionId) : null;
                  if (!actx) throw new Error('session scope unavailable');
                  const conversation = readService(ctx, 'conversation');
                  const forSession = conversation && conversation.input && conversation.input.for;
                  if (typeof forSession !== 'function') throw new Error('conversation service unavailable');
                  const input = forSession.call(conversation.input, actx);
                  if (!input || typeof input.setDraft !== 'function') throw new Error('composer input unavailable');
                  const readDraft = () => {
                    const snap = input.state && typeof input.state.getSnapshot === 'function'
                      ? input.state.getSnapshot() : null;
                    return snap && typeof snap.draft === 'string' ? snap.draft : '';
                  };
                  // 追加不覆盖：用户可能已经打了一半的字
                  const existing = readDraft().replace(/\s+$/, '');
                  input.setDraft(existing === '' ? text : `${existing}\n\n${text}`);
                  // 回读校验：没真正落地就当失败，保留快照下次重试
                  if (!readDraft().includes(text)) throw new Error('draft write did not land');
                  return true;
                },
              };
            },
          },
          (props) => h(QueueVault, {
            useProjection: props && props.useProjection,
            sessionId: props && props.sessionId,
            submitQueue: props && props.submitQueue,
            readImage: props && props.readImage,
            refreshProjections: props && props.refreshProjections,
            writeDraft: props && props.writeDraft,
          }),
        ),
      );
      ctx.effect(() => disposeQueueVaultSlot, 'dsh-cockpit: queue vault slot');

      // 3d. 会话底色：左侧栏整行铺底（leading slot 只负责刷新规则）+ 会话菜单「设置底色」（带图标）。
      //     宿主版本若没有这两个 slot 不能带崩整个 apply —— 单独 try/catch，其余功能照常可用。
      try {
        const disposeTintDot = ctx.slots.inject('sidebar.session.row.leading', () =>
          ctx.slots.register(
            { name: 'sidebar.session.row.leading', id: `${NS}-tint-dot`, order: 50 },
            (props) => h(SidebarTintDot, { sessionId: props && props.sessionId }),
          ),
        );
        ctx.effect(() => disposeTintDot, 'dsh-cockpit: sidebar tint dot slot');
      } catch (e) {
        console.warn(LOG, 'sidebar tint dot slot unavailable:', e?.message ?? e);
      }
      try {
        const disposeTintMenuItem = ctx.slots.inject('sidebar.workspaces.session.menu.item', () =>
          ctx.slots.register(
            { name: 'sidebar.workspaces.session.menu.item', id: `${NS}-tint-set`, order: 500 },
            (props) => h(SidebarTintMenuItem, {
              sessionId: props && props.sessionId,
              useMenuOpenState: props && props.useMenuOpenState,
              menuOpenState: props && props.menuOpenState,
            }),
          ),
        );
        ctx.effect(() => disposeTintMenuItem, 'dsh-cockpit: sidebar tint menu item slot');
      } catch (e) {
        console.warn(LOG, 'sidebar tint menu item slot unavailable:', e?.message ?? e);
      }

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
        syncTintRows();
        syncContentAlign();
        syncNavArrows();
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
