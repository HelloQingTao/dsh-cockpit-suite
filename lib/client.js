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
    const { createElement: h, useState, useEffect, useLayoutEffect, useRef, useId, useCallback } = React;

    const NS = 'dsh-cockpit';
    const SERVICE = 'CockpitService';
    const LOG = `[${NS}]`;

    // 置顶层：任务胶囊是 body 级浮层且用了极高 z-index(2147482000)，会把本插件自己的
    // 菜单类浮层（标签右键菜单 .tabmenu=1300 / 会话下拉·收纳 .pop=1100）压在下面。
    // 统一把所有「菜单/二级弹层」抬到胶囊之上，保证会话标签右键菜单、右上角会话收纳/
    // 全部标签页、会话下拉等弹框永远显示在最顶层，不再被胶囊遮挡。
    const OVERLAY_TOP_Z = 2147483000;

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
        'settings.group.nav': 'Sessions & navigation',
        'settings.group.nav.desc': 'Switching, session identity',
        'settings.group.enhance': 'Session boost',
        'settings.group.enhance.desc': 'Capsule, composer, models, resume, side-by-side, queue',
        'settings.group.search': 'Search & quotes',
        'settings.group.search.desc': 'Content/file search, quote selection',
        'settings.group.theme': 'Appearance',
        'settings.group.theme.desc': 'Colors, texture, wallpaper',
        'settings.group.bubble': 'Bubbles & avatars',
        'settings.group.bubble.desc': 'Avatar, bubble width, glass',
        'settings.group.detail': 'Interface details',
        'settings.group.detail.desc': 'Scrollbar, embedded theme, motion, extras',
        'settings.group.plugins': 'More plugins',
        'settings.group.plugins.desc': 'Other plugins by the author',
        'settings.group.about': 'About',
        'settings.group.about.desc': 'Version, features, GitHub',
        'settings.group.sidepanel': 'Sidebar',
        'settings.group.sidepanel.desc': 'Left and right panel settings',
        'settings.group.session': 'Sessions UI',
        'settings.group.session.desc': 'Message bubbles, session function bar',
        'settings.sec.rightbar': 'Right panel settings',
        'settings.rightbarBacking.title': 'Right panel view backing',
        'settings.rightbarBacking.desc': 'Same frosted backing as the Chat/Context views.',
        'settings.rightbarBacking.none': 'No backing',
        'settings.rightbarBacking.fullscreen': 'Fullscreen only',
        'settings.rightbarBacking.always': 'Always',
        'settings.sec.navMode': 'Navigation mode',
        'settings.sec.rail': 'Left panel settings',
        'settings.sec.tint': 'Session identity',
        'settings.sec.capsule': 'Task capsule',
        'settings.sec.composer': 'Input box',
        'settings.sec.composerBorder': 'Bottom input box',
        'settings.sec.models': 'Models',
        'settings.sec.protect': 'Session protection',
        'settings.sec.mirror': 'Side-by-side',
        'settings.sec.queue': 'Session queue',
        'settings.sec.search': 'Search',
        'settings.sec.quote': 'Quotes',
        'settings.sec.themeMain': 'Colors · texture · wallpaper',
        'settings.sec.bubble': 'Bubbles & avatars',
        'settings.sec.bubbleMsg': 'Message bubbles',
        'settings.sec.sessionHeader': 'Session function bar',
        'settings.chip.section': 'Function button material',
        'settings.chip.railNav': 'Top navigation buttons',
        'settings.chip.railNew': 'New session button',
        'settings.chip.railMenu': 'Top-left menu button',
        'settings.chip.railWork': 'Workspace function buttons',
        'settings.chip.railCollapse': 'Collapse sidebar button',
        'settings.chip.rightbar': 'Top bar buttons',
        'settings.chip.sessionHeader': 'Session header buttons',
        'settings.chip.composer': 'Composer bottom buttons',
        'settings.chip.composer.desc': 'Material of the icon buttons at the bottom of the composer.',
        'settings.sec.detail': 'Interface details',
        'settings.sec.gallery': 'Plugin gallery',
        'settings.sec.gallery.desc': 'Turn a plugin on here; others open their own settings.',
        'settings.plugins.badge': 'Plugin',
        'settings.plugins.builtin': 'Built in',
        'settings.plugins.configure': 'Configure',
        'settings.plugins.extConfig': 'Extension settings',
        'settings.plugins.sample': 'Preview placeholder',
        'settings.plugins.note': 'Takes effect after restarting dsh web.',
        'settings.plugins.name.sessionbin': 'Session bin',
        'settings.plugins.name.webseek': 'WebSeek',
        'about.plugin.sessionbin': 'Adds “Move to trash” to the tab menu; restore any time.',
        'settings.tab.nav': 'Navigation',
        'settings.tab.rail': 'Left rail',
        'settings.tab.capsule': 'Task capsule',
        'settings.tab.other': 'Others',
        'settings.tab.session': 'Sessions',
        'settings.tab.queue': 'Session queue',
        'settings.hideAccount.title': 'Hide DeepSeek Account models',
        'settings.hideAccount.desc': 'Hide the “DeepSeek Account” group (account-login DeepSeek-V4.1-Flash / V4-Pro) from the model picker and the settings Models page.',
        'settings.hideOfficial.title': 'Hide DeepSeek API models',
        'settings.hideOfficial.desc': 'Hide the “DeepSeek” group (API-key DeepSeek-V4.1-Flash / V4-Pro) from the model picker and the settings Models page.',
        'settings.gated.hint': 'Turn on the master switch above first',
        'settings.navToggle.title': 'Title-bar navigation',
        'settings.navToggle.desc': 'Folder icon to switch workspace, “...” icon to switch session, beside the session title.',
        'settings.navHover.title': 'Hover-to-expand navigation',
        'settings.navHover.desc': 'Open the workspace/session dropdown by hovering the title-bar navigation; it closes shortly after the pointer leaves. Clicking still pins it open or shut.',
        'settings.capsuleToggle.title': 'Task capsule',
        'settings.capsuleToggle.desc': 'Task capsule floating at the top-right: collapsed by default; hover to peek, click to pin open / collapse (remembered per session).',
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
        'settings.draftKeep.title': 'Keep image drafts in the composer',
        'settings.draftKeep.desc': 'Images and files you added but haven’t sent stay in the composer when you switch sessions or refresh the page, instead of disappearing and needing a re-upload.',
        'settings.draftRepair.title': 'Repair image drafts after a restart',
        'settings.draftRepair.desc': 'If the app restarts and an unsent image can no longer be uploaded, re-stage it automatically so sending works again instead of saying the image was not uploaded.',
        'settings.navArrows.prevMine': 'Previous message I sent',
        'settings.navArrows.nextMine': 'Next message I sent',
        'settings.railNav.title': 'Sidebar navigation',
        'settings.railNav.desc': 'Navigate through the sidebar: hover the expand control on the collapsed left rail to reveal workspaces and sessions.',
        'settings.railZero.title': 'Hide the rail when the left sidebar is collapsed',
        'settings.railFlyout.title': 'Hover to reveal the sidebar',
        'settings.railFlyout.desc': 'When the sidebar is collapsed, hovering the expand button pops up the workspace and session lists; click to switch, move away to dismiss.',
        'settings.railZero.desc': 'When the left sidebar is collapsed, remove the leftover blank strip and keep an expand control available.',
        'settings.railNarrow.title': 'Narrow the collapsed rail',
        'settings.railNarrow.desc': 'When the sidebar is collapsed, shrink the leftover icon rail so it takes less horizontal space.',
        'settings.railWidth.title': 'Rail width',
        'settings.railWidth.desc': 'Four presets; narrower rails scale their icons down proportionally.',
        'settings.railWidth.xnarrow': 'Extra narrow',
        'settings.railWidth.narrow': 'Narrow',
        'settings.railWidth.medium': 'Medium',
        'settings.railWidth.standard': 'Standard',
        'settings.railGap.title': 'Element spacing',
        'settings.railGap.desc': 'Vertical spacing between icons in the collapsed rail: Extra narrow, Narrow, Medium, Standard.',
        'settings.railGap.xnarrow': 'Extra narrow',
        'settings.railGap.narrow': 'Narrow',
        'settings.railGap.medium': 'Medium',
        'settings.railGap.standard': 'Standard',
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
        'extras.expand': 'Show all items',
        'extras.jobs': 'Background jobs',
        'extras.jobsLive': '{count} running',
        'extras.jobsIdle': '{count} total',
        'tint.settings.title': 'Session tint',
        'tint.settings.desc': 'Give the whole session item a background color so sessions of the same task are easy to spot. Set it by hovering the right side of a session row or right-clicking it.',
        'tint.set': 'Set session tint',
        'tint.nav.title': 'Session colors in menus',
        'tint.nav.desc': 'Show session colors and a color picker in the session dropdown and the collapsed-rail flyout.',
        'tint.glass.title': 'Glass highlight on the active session',
        'tint.glass.desc': 'Highlight the currently open session with a frosted-glass layer. Independent switch.',
        'tint.strength.title': 'Tint strength',
        'tint.strength.desc': 'How strong the session background tint is. Default 16%.',
        'tint.title': 'Session tint',
        'tint.presets': 'Preset colors',
        'tint.common': 'My colors',
        'tint.custom': 'Custom theme color',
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
        'queueVault.settings.desc': 'Keeps a per-conversation snapshot of queued messages; after a restart, click the reminder to view each message (images included) and put back the ones you pick, or put all of them back at once. When the queue is empty it asks first, because the first message starts running immediately.',
        'queueVault.alert': '{n} queued messages can be put back',
        'queueVault.restoring': 'Putting messages back…',
        'queueVault.failed': 'Could not put them back — click to retry',
        'queueVault.confirm.title': 'The queue is empty',
        'queueVault.confirm': 'Putting these messages back starts the first one right away. Continue?',
        'queueVault.confirm.ok': 'Put back anyway',
        'queueVault.confirm.cancel': 'Cancel',
        'queueVault.ignore': 'Ignore',
        'queueVault.panel.title': 'Queued messages',
        'queueVault.panel.restore': 'Put back',
        'queueVault.panel.restoreAll': 'Put all back',
        'queueVault.panel.remove': 'Delete',
        'queueVault.panel.removeConfirm': 'Confirm delete',
        'queueVault.panel.close': 'Close',
        'queueVault.panel.more': 'Show full text',
        'queueVault.panel.less': 'Show less',
        'queueVault.panel.imageFailed': 'Image unavailable',
        'queueVault.panel.image': '1 image',
        'queueVault.panel.images': '{n} images',
        'queueVault.panel.preview': 'View image',
        'queueVault.panel.already': 'Already back in the queue',
        'queueVault.mark.tip': 'This message is protected',
        'queueVault.fork.tip': 'Fork this queued message into a new session',
        'queueVault.fork.gone': 'That item already ran or is no longer queued',
        'queueVault.fork.unavailable': 'Fork is not available here',
        'queueVault.fork.failed': 'Fork failed — nothing was changed',
        'queueVault.fork.dupRisk': 'Forked, but the original queue item could not be removed',
        'queueVault.fork.noTurn': 'This session has no completed reply yet — nothing to fork from',
        'queueVault.forkAutoAside.title': 'Open fork side by side',
        'queueVault.forkAutoAside.desc': 'When you fork a queued message, open the new session as a right-hand column automatically. Off: it only appears in the left list.',
        'settings.nav.queue': 'Session queue',
        'settings.queue.title': 'Session queue',
        'settings.queue.subtitle': 'Protect queued messages and choose what the queue buttons do.',
        'settings.queue.group.protect': 'Queue protection',
        'settings.queue.group.actions': 'Queue actions',
        'settings.queuePullBack.title': 'Pull back to edit',
        'settings.queuePullBack.desc': 'Add a ↺ button on each queued message to pull it back into the input box (text and images) and remove it from the queue, so you can edit and resend.',
        'settings.queueRunNow.title': 'Run now',
        'settings.queueRunNow.desc': 'Add a ▶ button to start a queued message right away when idle (running messages must be steered with ↑).',
        'settings.queueAutoSendOnStop.title': 'Auto-send first on stop',
        'settings.queueAutoSendOnStop.desc': 'When you press stop while the queue still has messages, automatically resume the queue from its first message.',
        'queueVault.pullBack.tip': 'Pull this queued message back to edit',
        'queueVault.pullBack.gone': 'That item already ran or is no longer queued',
        'queueVault.pullBack.none': 'Nothing to pull back',
        'queueVault.pullBack.unavailable': 'Pull-back is not available here',
        'queueVault.pullBack.failed': 'Pull-back failed — nothing was changed',
        'queueVault.pullBack.partial': 'Pulled back, but the original queue item could not be removed',
        'queueVault.pullBack.done': 'Pulled back to the input box',
        'queueVault.runNow.tip': 'Run this queued message now',
        'queueVault.runNow.gone': 'That item already ran or is no longer queued',
        'queueVault.runNow.running': 'Running — use ↑ to steer instead',
        'queueVault.runNow.failed': 'Could not run it — try again',
        'queueVault.runNow.done': 'Started',
        'mirror.settings.instant.title': 'Instant open (no morph)',
        'mirror.settings.instant.desc': 'Skip the column-width animation; the split appears in one frame.',
        'mirror.settings.title': 'Side-by-side sessions',
        'mirror.settings.desc': 'Drag a session row from the left list onto the right side to open that session’s full conversation as a column. Columns share the width evenly by default, and each one resizes, goes fullscreen or closes with native host gestures. The layout is restored after a refresh or restart.',
        'mirror.open': 'Open side by side',
        'mirror.tab': 'Session',
        'mirror.drop.title': 'Drop to open side by side',
        'mirror.drop.hint': 'The session opens as a right-hand column and leaves the left list until you close it.',
        'mirror.unavailable': 'Embedded conversation views are not available to this plugin',
        'mirror.unavailable.hint': 'The host did not expose its conversation renderer, so the side-by-side column cannot draw the message stream. Please report this message; a read-only mirror is the fallback.',
        'mirror.badge.title': '{n} sessions shown side by side',
        'mirror.archive.title': 'Archive session',
        'mirror.archive.desc': 'This is a side-by-side multi-session window: “{title}” has {n} sessions shown beside it. Archiving closes them and returns those sessions to the left list.',
        'mirror.archive.confirm': 'Archive and close',
        'mirror.archive.cancel': 'Cancel',
        'mirror.archive.action': 'Archive session',
        'settings.tab.search': 'Search & quotes',
        'settings.tab.theme': 'Theme',
        'settings.themeToggle.title': 'Custom theme color',
        'theme.fx.title': 'Theme effect',
        'theme.fx.solid': 'Default solid',
        'theme.fx.frosted': 'Frosted glass',
        'theme.fx.liquid': 'Liquid glass',
        'theme.fx.clear': 'Clear material',
        'theme.texture.title': 'Texture',
        'theme.texture.none': 'None',
        'theme.texture.glow': 'Hover glow',
        'theme.texture.grain': 'Grain',
        'theme.texture.paper': 'Paper',
        'theme.texture.sand': 'Fine sand',
        'theme.texture.grid': 'Graph paper',
        'theme.texture.brushed': 'Brushed',
        'theme.texture.dot': 'Dot grid',
        'theme.glow.title': 'Glow',
        'theme.glow.off': 'None',
        'theme.glow.on': 'Hover glow',
        'theme.glow.soft': 'Soft glow',
        'theme.glow.neon': 'Neon ring',
        'theme.glow.inner': 'Inner glow',
        'theme.glow.aurora': 'Aurora',
        'theme.glow.pulse': 'Breathing',
        'theme.texture.desc': 'Adds a surface texture on cards and panels (grain, paper, sand, grid, brushed, dots) — texture only, no color change.',
        'theme.glow.desc': 'Glow ring on cards and panels while hovered (soft, neon, inner, aurora, breathing), colored by the current theme.',
        'theme.composerBorder.title': 'Bottom input box',
        'theme.composerBorder.default': 'Default',
        'theme.composerBorder.dashed': 'Dashed',
        'theme.composerBorder.solid': 'Solid',
        'theme.composerBorder.dotted': 'Dotted',
        'theme.composerBorder.glow': 'Glow',
        'theme.composerBorder.gradient': 'Gradient',
        'theme.composerBorder.double': 'Double',
        'theme.composerBorder.corner': 'Corners',
        'theme.composerChip.title': 'Chat function icons & buttons',
        'theme.composerChip.glass': 'Glass chip',
        'theme.composerChip.clear': 'Follow background',
        'theme.composerChip.off': 'Original',
        'theme.bg.title': 'Background',
        'theme.bg.desc': 'Wallpaper behind the app with frosted surfaces',
        'theme.presets.title': 'Preset themes',
        'theme.colorEnable.title': 'Enable preset colors',
        'theme.colorEnable.desc': 'Turn off to fall back to the default app palette.',
        'theme.presetsEnable.title': 'Enable theme presets',
        'theme.presetsEnable.desc': 'Turn off to hide preset backgrounds; the wallpaper setting is independent.',
        'theme.bg.gradient.title': 'Gradient backgrounds',
        'theme.bg.dot.title': 'Dot-grid backgrounds',
        'theme.bg.dot.dark': 'Dots · Charcoal',
        'theme.bg.dot.light': 'Dots · Mist',
        'theme.bg.dot.tint': 'Dots · Accent',
        'theme.bg.dot.spacing': 'Spacing',
        'theme.bg.dot.opacity': 'Density',
        'theme.wallpaper.title': 'Wallpaper settings',
        'theme.wallpaper.enable': 'Enable wallpaper',
        'theme.wallpaper.desc': 'Static or live wallpaper behind the app with frosted surfaces',
        'theme.bg.static.upload': 'Upload images',
        'theme.bg.dynamic.upload': 'Upload GIF or video',
        'theme.composerMask.title': 'Mask behind composer',
        'theme.composerMask.desc': 'Hide chat content below the input box',
        'theme.bg.preset.aurora': 'Aurora',
        'theme.bg.preset.sunset': 'Sunset',
        'theme.bg.preset.ocean': 'Ocean',
        'theme.bg.preset.forest': 'Forest',
        'theme.bg.preset.midnight': 'Midnight',
        'theme.bg.preset.peach': 'Peach',
        'theme.bg.custom': 'Upload images / video',
        'theme.bg.opacity': 'Visibility',
        'theme.bg.blur': 'Blur',
        'theme.bg.liveHistory': 'Live wallpapers',
        'theme.bg.group.static': 'Static wallpapers',
        'theme.bg.group.dynamic': 'Dynamic wallpapers',
        'theme.bg.static.note': 'Static wallpapers support JPG / PNG / WebP / BMP. Visibility / blur only affect static wallpapers.',
        'theme.bg.dynamic.note': 'Dynamic wallpapers (GIF / animated WebP / APNG / AVIF / MP4) keep the GPU busy - use a static wallpaper on low-end devices.',
        'theme.bg.imageVeil.title': 'Lift static images',
        'theme.bg.imageVeil.desc': 'Brighten static wallpapers in light theme / dim them in dark theme so text stays readable. Off keeps the original colors.',
        'theme.bg.videoVeil.title': 'Veil video / animated wallpapers',
        'theme.bg.videoVeil.desc': 'Overlay a readability veil on video / animated wallpapers. Off plays them as-is (default).',
        'settings.themeToggle.desc': 'Swap the interface accent color for the swatch below, across the whole app; off restores the official color.',
        'theme.bubble.title': 'Theme color for my messages',
        'theme.bubble.desc': 'Fill my sent message bubbles with the theme color.',
        'settings.tab.avatar': 'Avatars',
        'avatar.enable.title': 'Message avatars',
        'avatar.enable.desc': 'Show an avatar beside each message: yours on the right, the whale on the left.',
        'avatar.me.title': 'My avatar',
        'avatar.me.desc': 'Defaults to your account avatar.',
        'avatar.peer.title': 'Assistant avatar',
        'avatar.peer.desc': 'Defaults to the whale logo.',
        'avatar.change': 'Change',
        'avatar.reset': 'Reset',
        'avatar.note': 'Changes apply instantly. Custom avatars stay on this device.',
        'avatar.width.title': 'Max width',
        'avatar.width.desc': 'How wide a message can grow.',
        'avatar.width.wide': 'More content',
        'avatar.width.standard': 'Standard',
        'avatar.glass.title': 'Glass bubble',
        'avatar.glass.desc': 'Tune the frosted glass of both bubbles.',
        'avatar.glass.alpha': 'Transparency',
        'avatar.glass.blur': 'Blur',
        'avatar.glass.left.title': 'Left bubble glass',
        'avatar.glass.left.desc': 'Frosted glass on the assistant bubble.',
        'avatar.glass.right.title': 'My bubble glass',
        'avatar.glass.right.desc': 'Frosted glass on your own messages.',
        'avatar.glass.surfaces.title': 'Glass on all cards',
        'avatar.glass.surfaces.desc': 'Apply the same frosted glass to tool cards, code blocks and other solid surfaces.',
        'theme.color.violet': 'Purple',
        'theme.color.red': 'Red',
        'theme.color.amber': 'Orange',
        'theme.color.pink': 'Pink',
        'theme.color.cyan': 'Cyan',
        'theme.color.official': 'Official blue',
        'theme.color.teal': 'Teal',
        'theme.color.rose': 'Rose',
        'theme.bg.brand.title': 'Brand presets',
        'theme.bg.brand.note': 'A brand preset switches accent and backdrop together. Pick any backdrop below to use your own - the accent stays.',
        'theme.bg.history': 'Uploaded images',
        'theme.bg.useImage': 'Use this image',
        'theme.bg.removeImage': 'Remove image',
        'theme.distro.title': 'Linux distros',
        'theme.distro.ubuntu': 'Ubuntu',
        'theme.distro.arch': 'Arch Linux',
        'theme.distro.debian': 'Debian',
        'theme.distro.fedora': 'Fedora',
        'theme.distro.mint': 'Linux Mint',
        'theme.distro.opensuse': 'openSUSE',
        'theme.distro.manjaro': 'Manjaro',
        'theme.distro.kde': 'KDE Plasma',
        'ar.restart.title': 'Auto-resume after restart',
        'ar.restart.desc': 'After the harness restarts, sessions interrupted within the window are continued automatically.',
        'ar.restart.window.title': 'Recovery window',
        'ar.restart.window.desc': 'Only sessions interrupted within the last N minutes are resumed',
        'ar.restart.limit.title': 'Per-boot limit',
        'ar.restart.limit.desc': 'Max sessions resumed on one startup',
        'ar.memory.note': 'Sessions are resumed automatically based on system load, up to {n}.',
        'ar.rateLimit.title': 'Auto-resume after rate limit',
        'ar.rateLimit.desc': 'When a turn ends in a 429 rate limit, wait and continue automatically.',
        'ar.rateLimit.attempts.title': 'Attempt limit',
        'ar.rateLimit.attempts.desc': 'Max consecutive auto-continues for one session',
        'ar.rateLimit.wait.title': 'Default wait',
        'ar.rateLimit.wait.desc': 'Wait duration when the 429 response carries no retry hint',
        'ar.abnormal.title': 'Auto-resume after abnormal end',
        'ar.abnormal.desc': 'When a turn ends abnormally (not a normal finish or your manual stop), continue automatically.',
        'ar.abnormal.attempts.title': 'Attempt limit',
        'ar.abnormal.attempts.desc': 'Max consecutive auto-continues for one session',
        'ar.abnormal.wait.title': 'Retry delay',
        'ar.abnormal.wait.desc': 'How long to wait before continuing',
        'ar.err': 'Auto-resume settings unavailable',
        'ar.badNum': 'Enter a number between',
        'ar.unit.min': 'min',
        'ar.unit.sec': 'sec',
        'ar.unit.sessions': 'sessions',
        'ar.unit.count': 'times',
        'settings.searchContent.title': 'Workspace content search',
        'settings.searchContent.desc': 'Ctrl+H searches file contents across the whole workspace (Enter opens the hit in the right-hand preview, jumping to the line). Filenames are covered by double-Shift.',
        'settings.searchNames.title': 'Double-Shift filename search',
        'settings.searchNames.desc': 'Double-tap Shift to search files by name; an empty query lists recently modified files first.',
        'settings.quoteSelection.title': 'Selection quote in preview',
        'settings.quoteSelection.desc': 'Selecting text in the file preview shows a floating button that inserts the @file reference plus the quote into the composer.',
        'search.cmd.content': 'Workspace search in files',
        'search.cmd.names': 'Search filenames (double Shift)',
        'search.placeholder.content': 'Search in workspace files…',
        'search.placeholder.names': 'Search files by name… (empty = recent)',
        'search.foot': '↵ open · Esc close',
        'search.empty': 'No matches',
        'search.recent': 'Recently modified',
        'search.truncated': 'Results truncated — refine the query',
        'search.error': 'Search failed: {reason}',
        'search.noSession': 'Open a session first',
        'quote.file': 'Reference file',
        'quote.folder': 'Reference folder',
        'quote.insert': 'Quote text',
        'convSearch.open': 'Search in conversation',
        'convSearch.placeholder': 'Search this conversation…',
        'convSearch.prev': 'Previous match',
        'convSearch.next': 'Next match',
        'convSearch.close': 'Close search',
        'convSearch.empty': 'No match',
        'convSearch.loading': 'Searching…',
        'convSearch.count': '{i}/{n}',
        'settings.convSearch.title': 'Conversation search',
        'settings.convSearch.desc': 'Search icon at the top-right, above the task capsule; highlights matches in yellow and jumps between them.',
        'settings.prettyScrollbar.title': 'Pretty scrollbars',
        'settings.prettyScrollbar.desc': 'Thin, rounded, semi-transparent scrollbars across the whole app.',
        'settings.embedTheme.title': 'Embedded panel theme sync',
        'settings.embedTheme.desc': 'Make third-party embedded panels (e.g. the Context tab) follow this app’s light/dark theme instead of the OS scheme.',
        'settings.tabBar.title': 'Tab navigation',
        'settings.tabBar.desc': 'Browser-style tab strip above the session title. Click a session in the sidebar to open a tab; click a tab to switch. Supports Edge-style tab groups. The header switches to a single row automatically.',
        'settings.tabBarMax.title': 'Tab count limit',
        'settings.tabBarMax.desc': 'Tabs beyond this are auto-closed: long-unused first, then finished, then least-recently-used.',
        'settings.tabBarMax.unit': 'tabs',
        'settings.tabBarMinW.title': 'Min tab width',
        'settings.tabBarMinW.desc': 'Tabs shrink to this width; extra tabs then collapse into the “All tabs” menu.',
        'settings.tabBarMinW.unit': 'px',
        'settings.spin.title': 'Running animation',
        'settings.spin.desc': 'Style of the “running” spinner in the sidebar, title bar, tabs and task capsule.',
        'settings.spin.dual': 'Dual ring',
        'settings.spin.ring': 'Bold ring',
        'settings.spin.halo': 'Halo',
        'settings.spin.orig': 'Original',
        'settings.spin.beads': 'Beads',
        'settings.spin.gap': 'Gap ring',
        'settings.spin.comet': 'Comet',
        'settings.spin.breath': 'Breathing ring',
        'settings.spin.sweep': 'Sweep',
        'settings.spin.pulse': 'Pulse',
        'settings.tabStyle.title': 'Active tab style',
        'settings.tabStyle.desc': 'How the current session tab looks in the tab strip. Changes apply immediately.',
        'settings.tabStyle.sample': 'Page title',
        'settings.tabStyle.glass': 'Glass raised',
        'settings.tabStyle.glassThin': 'Glass · thin line',
        'settings.tabStyle.pill': 'Pill',
        'settings.tabStyle.underline': 'Underline',
        'settings.tabStyle.outline': 'Outline',
        'settings.tabStyle.solid': 'Solid',
        'settings.tabStyle.top': 'Top tag',
        'settings.tabBarCompact.title': 'Single-row header',
        'settings.tabBarCompact.desc': 'Merge the view switcher into the session title row; when space runs short, everything folds back into the “…” button.',
        'tabBar.new': 'New tab',
        'tabBar.allTabs': 'More tabs',
        'tabBar.newSession': 'New session',
        'tabBar.untitled': 'Untitled',
        'tabBar.close': 'Close tab',
        'tabBar.closeOthers': 'Close other tabs',
        'tabBar.closeRight': 'Close tabs to the right',
        'tabBar.newGroup': 'New group from this tab',
        'tabBar.archive': 'Archive session',
        'tabMenu.cancel': 'Cancel',
        'tabMenu.deleteSession': 'Move to trash',
        'tabMenu.archiveTitle': 'Archive session',
        'tabMenu.archiveDesc': 'Archive this session? It moves out of the active list; you can restore it in settings.',
        'tabMenu.deleteTitle': 'Move to trash',
        'tabMenu.deleteDesc': 'Move this session to the trash? You can restore it later from the session trash.',
        'tabMenu.confirmArchive': 'Archive',
        'tabMenu.confirmDelete': 'Move to trash',
        'tabMenu.deleteNeedEnable': 'Turn on the highlighted “Session bin” switch to enable this.',
        'tabMenu.failed': 'Action failed. Please try again.',
        'tabMenu.settings.archive.title': 'Archive in tab menu',
        'tabMenu.settings.archive.desc': 'Show "Archive session" in the right-click menu of a session tab.',
        'tabMenu.settings.delete.title': 'Move to trash in tab menu',
        'tabMenu.settings.delete.desc': 'Show "Move to trash" in the session tab menu. Provided by the @jingmei2/dsh-session-bin plugin.',
        'tabMenu.settings.providerTitle': 'Requires an extra plugin',
        'tabMenu.settings.providerDesc': 'The "Move to trash" action is provided by the third-party plugin @jingmei2/dsh-session-bin. Continue to install and enable it; you can remove it later in Plugin management.',
        'tabMenu.settings.providerConfirm': 'Continue & install',
        'tabMenu.settings.providerInstalled': 'Trash plugin ready.',
        'tabMenu.settings.providerRestart': 'Trash plugin installed. Restart the app to take effect.',
        'tabMenu.settings.providerDisabled': 'Trash plugin disabled.',
        'tabMenu.settings.providerFailed': 'Could not prepare the trash plugin.',
        'tabBar.rename': 'Rename',
        'tabBar.addToGroup': 'Add to group',
        'tabBar.removeFromGroup': 'Remove from group',
        'tabBar.renameGroup': 'Rename group',
        'tabBar.groupColor': 'Group color',
        'tabBar.collapse': 'Collapse group',
        'tabBar.expand': 'Expand group',
        'tabBar.ungroup': 'Ungroup',
        'tabBar.closeGroup': 'Close group',
        'tabBar.groupDefault': 'Group',
        'about.tab': 'About',
        'about.title': 'About Cockpit',
        'about.subtitle': 'One plugin for quicker session switching, task status and multi-session work; every feature has its own switch in Settings.',
        'about.features': 'Features',
        'about.plugins': 'More plugins by the author',
        'about.version': 'Version',
        'about.star': 'Star on GitHub',
        'about.note': 'Questions or ideas? Issues and stars are both welcome.',
        'about.feat.nav': 'Title-bar switching',
        'about.feat.nav.desc': '📁 Click the workspace name, ⌄ click the session name — works even with the sidebar collapsed.',
        'about.feat.capsule': 'Task capsule',
        'about.feat.capsule.desc': 'Hover to expand task status; click to pin it under the title.',
        'about.feat.mirror': 'Side-by-side sessions',
        'about.feat.mirror.desc': 'Drag a session from the left rail to the right to view two side by side.',
        'about.feat.search': 'In-session search',
        'about.feat.search.desc': 'A search icon on the capsule row: full-text matches, highlights, jump one by one.',
        'about.feat.vault': 'Queue vault',
        'about.feat.vault.desc': 'After a restart, use the alert to restore queued messages one by one (images included).',
        'about.feat.resume': 'Auto-resume',
        'about.feat.resume.desc': 'Auto-resume after restarts, rate limits or interruptions, per your settings.',
        'about.plugin.webseek': 'Import a public share link as a real session',
        'about.plugin.keeper': 'Inventory, update, enable/disable and import/export plugins',
        'about.plugin.lightbox': 'Zoom, copy, download and multi-image switching in the image viewer',
        'about.plugin.railist': 'Unified rail for the sidebar panels',
        'about.plugin.railzero': 'Zero the collapsed left sidebar',
        'about.plugin.arranger': 'Drag-to-sort and custom groups for settings sections',
        'about.plugin.fallback': 'Auto-switch to the next model on limits or rate limits',
        'about.plugin.multifolder': 'Secondary folders managed from the + menu, reference with @',
        'about.plugin.globalprompt': 'Global instructions panel for DSH web',
        'about.plugin.powermenu': 'Power button in the settings header to refresh, restart or shut down the service',
      },
      zh: {
        'settings.nav': 'Cockpit',
        'settings.title': 'Cockpit',
        'settings.subtitle': '会话标题旁的工作区/会话快切导航，以及会话标题栏右侧的任务胶囊（悬浮展开、点击固定）。',
        'settings.group.nav': '会话导航',
        'settings.group.nav.desc': '切换方式、会话标识',
        'settings.group.enhance': '会话增强',
        'settings.group.enhance.desc': '胶囊、输入框、模型、保护、并排、队列',
        'settings.group.search': '搜索与引用',
        'settings.group.search.desc': '内容/文件名搜索、划选引用',
        'settings.group.theme': '主题外观',
        'settings.group.theme.desc': '主题色、质感、壁纸',
        'settings.group.bubble': '气泡与头像',
        'settings.group.bubble.desc': '头像、气泡宽度、玻璃质感',
        'settings.group.detail': '界面细节',
        'settings.group.detail.desc': '滚动条、内嵌主题、动效、附加',
        'settings.group.plugins': '增强插件',
        'settings.group.plugins.desc': '本作者的其他插件',
        'settings.group.about': '关于',
        'settings.group.about.desc': '版本、功能速览、GitHub',
        'settings.group.sidepanel': '侧边栏',
        'settings.group.sidepanel.desc': '左侧栏、右侧栏设定',
        'settings.group.session': '会话界面',
        'settings.group.session.desc': '消息气泡、会话功能栏',
        'settings.sec.rightbar': '右侧栏设定',
        'settings.rightbarBacking.title': '右侧栏视图底衬',
        'settings.rightbarBacking.desc': '与「对话/上下文」视图同款磨砂底衬',
        'settings.rightbarBacking.none': '视图无衬底',
        'settings.rightbarBacking.fullscreen': '仅全屏下衬底',
        'settings.rightbarBacking.always': '一直显示衬底',
        'settings.sec.navMode': '导航方式',
        'settings.sec.rail': '左侧栏设定',
        'settings.sec.tint': '会话标识',
        'settings.sec.capsule': '任务胶囊',
        'settings.sec.composer': '输入框设定',
        'settings.sec.composerBorder': '底部输入框',
        'settings.sec.models': '模型设定',
        'settings.sec.protect': '会话保护',
        'settings.sec.mirror': '并列会话',
        'settings.sec.queue': '会话队列',
        'settings.sec.search': '搜索',
        'settings.sec.quote': '引用',
        'settings.sec.themeMain': '配色 · 质感 · 壁纸',
        'settings.sec.bubble': '气泡与头像',
        'settings.sec.bubbleMsg': '消息气泡',
        'settings.sec.sessionHeader': '会话功能栏',
        'settings.chip.section': '功能按钮材质',
        'settings.chip.railNav': '顶部导航按钮',
        'settings.chip.railNew': '新会话按钮',
        'settings.chip.railMenu': '左上角菜单按钮',
        'settings.chip.railWork': '工作区功能按钮',
        'settings.chip.railCollapse': '左侧栏收起菜单按钮',
        'settings.chip.rightbar': '顶部栏按钮',
        'settings.chip.sessionHeader': '会话标题栏按钮',
        'settings.chip.composer': '输入框底部按钮',
        'settings.chip.composer.desc': '输入框底部那排图标按钮的材质。',
        'settings.sec.detail': '界面细节',
        'settings.sec.gallery': '插件画廊',
        'settings.sec.gallery.desc': '在这里直接开关；其余插件点开各自的设置项。',
        'settings.plugins.badge': '增强插件',
        'settings.plugins.builtin': '已内置',
        'settings.plugins.configure': '配置',
        'settings.plugins.extConfig': '扩展配置',
        'settings.plugins.sample': '示例图占位',
        'settings.plugins.note': '装插件后需重启 dsh web 生效。',
        'settings.plugins.name.sessionbin': '会话回收站',
        'settings.plugins.name.webseek': 'WebSeek 联网搜索',
        'about.plugin.sessionbin': '页签右键里加「移入回收站」：把会话丢进回收站，随时可恢复。',
        'settings.tab.nav': '导航',
        'settings.tab.rail': '左侧栏轨道',
        'settings.tab.capsule': '任务胶囊',
        'settings.tab.other': '其他',
        'settings.tab.session': '会话管理',
        'settings.tab.queue': '会话队列',
        'settings.hideAccount.title': '隐藏官方账号模型',
        'settings.hideAccount.desc': '模型选择器与设置页 Models 中隐藏「DeepSeek Account」卡片（官方账号的 DeepSeek-V4.1-Flash / V4-Pro）。',
        'settings.hideOfficial.title': '隐藏 API 模型',
        'settings.hideOfficial.desc': '模型选择器与设置页 Models 中隐藏「DeepSeek」卡片（API key 的 DeepSeek-V4.1-Flash / V4-Pro）。',
        'settings.gated.hint': '请先打开上方对应的总开关',
        'settings.navToggle.title': '标题栏导航',
        'settings.navToggle.desc': '会话名称左侧的文件夹图标切换工作区，尾部“...”图标切换会话。',
        'settings.navHover.title': '标题栏导航悬浮自动展开',
        'settings.navHover.desc': '鼠标悬浮在标题栏导航区域时自动展开对应下拉，移开后延时收起；点击仍可固定展开/收起。',
        'settings.capsuleToggle.title': '任务胶囊',
        'settings.capsuleToggle.desc': '右上角浮动的任务胶囊：默认收起，悬浮临时展开，点击固定展开/收起（该会话记住）。',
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
        'settings.draftKeep.title': '保留输入框图片草稿',
        'settings.draftKeep.desc': '输入框里还没发送的图片和文件，切到别的会话再切回来、或刷新页面后仍然在，不用重新上传。',
        'settings.draftRepair.title': '中断重启后修复图片草稿',
        'settings.draftRepair.desc': '应用中断重启后，没发出的图片若已无法上传，自动重新准备，发送不再提示「图片没有上传」。',
        'settings.navArrows.prevMine': '上一条我发的消息',
        'settings.navArrows.nextMine': '下一条我发的消息',
        'settings.railNav.title': '侧边栏导航',
        'settings.railNav.desc': '从侧边栏导航：侧边栏收起后，鼠标悬浮左侧轨道上的展开入口即可唤出工作区与会话列表。',
        'settings.railZero.title': '收起左侧边栏时隐藏轨道',
        'settings.railFlyout.title': '收起时悬浮唤出工作区/会话',
        'settings.railFlyout.desc': '侧边栏收起时，鼠标悬浮在标题栏的展开按钮上，弹出工作区与会话列表，可直接点选切换；移开自动收起。',
        'settings.railZero.desc': '收起左侧边栏后不再留一条空白轨道，并保留一个展开侧边栏的入口。',
        'settings.railNarrow.title': '收窄收起后的图标轨道',
        'settings.railNarrow.desc': '侧边栏收起后，把左侧那条图标轨道整体收窄，少占一点横向空间。',
        'settings.railWidth.title': '轨道宽度',
        'settings.railWidth.desc': '四档：极窄、窄、中等、标准；越窄图标等比缩小。',
        'settings.railWidth.xnarrow': '极窄',
        'settings.railWidth.narrow': '窄',
        'settings.railWidth.medium': '中等',
        'settings.railWidth.standard': '标准',
        'settings.railGap.title': '元素间距',
        'settings.railGap.desc': '收起轨道里图标之间的上下间距：极窄、窄、中等、标准。',
        'settings.railGap.xnarrow': '极窄',
        'settings.railGap.narrow': '窄',
        'settings.railGap.medium': '中等',
        'settings.railGap.standard': '标准',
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
        'extras.expand': '展开全部项',
        'extras.jobs': '后台任务',
        'extras.jobsLive': '{count} 个运行中',
        'extras.jobsIdle': '{count} 个',
        'tint.settings.title': '会话底色',
        'tint.settings.desc': '给整个会话条目铺上底色，同一个任务的会话一眼就能认出来；悬停会话行右侧或右键即可设置。',
        'tint.set': '设置底色',
        'tint.nav.title': '导航里的会话配色',
        'tint.nav.desc': '在会话下拉和收起态悬浮列表里显示会话底色，并可就地设置。',
        'tint.glass.title': '激活会话玻璃凸显',
        'tint.glass.desc': '当前打开的会话用一层磨砂玻璃凸显。独立开关。',
        'tint.strength.title': '底色浓度',
        'tint.strength.desc': '会话底色的深浅，默认 16%。',
        'tint.title': '会话底色',
        'tint.presets': '预设颜色',
        'tint.common': '常用颜色',
        'tint.custom': '自定义主题色',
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
        'queueVault.settings.desc': '按会话留一份排队快照，重启后点一下提醒可逐条查看（含图片）并选择放回，或一键全部放回。队列为空时会先确认一次，因为第一条放回后立刻开始运行。',
        'queueVault.alert': '{n} 条排队消息可放回',
        'queueVault.restoring': '正在放回队列…',
        'queueVault.failed': '放回失败，点此重试',
        'queueVault.confirm.title': '当前队列为空',
        'queueVault.confirm': '放回后第一条会立即开始运行。要继续吗？',
        'queueVault.confirm.ok': '仍然放回',
        'queueVault.confirm.cancel': '取消',
        'queueVault.ignore': '忽略',
        'queueVault.panel.title': '可放回的排队消息',
        'queueVault.panel.restore': '放回',
        'queueVault.panel.restoreAll': '全部放回',
        'queueVault.panel.remove': '删除',
        'queueVault.panel.removeConfirm': '确认删除',
        'queueVault.panel.close': '关闭',
        'queueVault.panel.more': '展开全文',
        'queueVault.panel.less': '收起',
        'queueVault.panel.imageFailed': '图片已失效',
        'queueVault.panel.image': '1 张图片',
        'queueVault.panel.images': '{n} 张图片',
        'queueVault.panel.preview': '查看图片',
        'queueVault.panel.already': '已在队列中',
        'queueVault.mark.tip': '此消息已被保护',
        'queueVault.fork.tip': '把这条排队消息分叉到新会话去跑',
        'queueVault.fork.gone': '这条已经跑了，或已不在队列里',
        'queueVault.fork.unavailable': '当前环境不支持分叉',
        'queueVault.fork.failed': '分叉失败，未做任何改动',
        'queueVault.fork.dupRisk': '已分叉，但源队列这条没能删掉，请手动确认',
        'queueVault.fork.noTurn': '这条会话还没有已完成的回复，暂无可分叉的切点',
        'queueVault.forkAutoAside.title': '分叉后自动并排',
        'queueVault.forkAutoAside.desc': '把排队消息分叉时，自动把新会话在右侧开成一列；关闭则只出现在左侧列表。',
        'settings.nav.queue': '会话队列',
        'settings.queue.title': '会话队列',
        'settings.queue.subtitle': '保护排队中的消息，并设置队列按钮的行为。',
        'settings.queue.group.protect': '队列保护',
        'settings.queue.group.actions': '队列操作',
        'settings.queuePullBack.title': '取回重编辑',
        'settings.queuePullBack.desc': '在每条排队消息上加一个 ↺ 按钮，一键把内容（文字和图片）取回到输入框并从队列删除，方便改完重发。',
        'settings.queueRunNow.title': '立即运行',
        'settings.queueRunNow.desc': '加一个 ▶ 按钮，空闲时可直接开始跑某条排队消息（运行中请用 ↑ 插话发送）。',
        'settings.queueAutoSendOnStop.title': '停止后自动发第一条',
        'settings.queueAutoSendOnStop.desc': '当会话仍在跑、队列里还有消息时，点停止后自动从队列第一条起接着发出去。',
        'queueVault.pullBack.tip': '取回这条排队消息重新编辑',
        'queueVault.pullBack.gone': '这条已经跑了，或已不在队列里',
        'queueVault.pullBack.none': '没有可取回的内容',
        'queueVault.pullBack.unavailable': '当前环境不支持取回',
        'queueVault.pullBack.failed': '取回失败，未做任何改动',
        'queueVault.pullBack.partial': '已取回，但源队列这条没能删掉，请手动确认',
        'queueVault.pullBack.done': '已取回输入框',
        'queueVault.runNow.tip': '立即运行这条排队消息',
        'queueVault.runNow.gone': '这条已经跑了，或已不在队列里',
        'queueVault.runNow.running': '运行中，请改用 ↑ 插话发送',
        'queueVault.runNow.failed': '发送失败，请重试',
        'queueVault.runNow.done': '已开始运行',
        'mirror.settings.instant.title': '瞬时打开（无变形动画）',
        'mirror.settings.instant.desc': '打开并排时跳过列宽动画，直接显示最终分栏。',
        'mirror.settings.title': '会话并排展示',
        'mirror.settings.desc': '从左侧会话列表里拖动一个会话放到右侧，就能把该会话的完整消息流开成一列。默认与其它列平分宽度，分栏、拖分隔条改宽度、全屏、关闭都是宿主原生手势；刷新或重启后布局会自动恢复。',
        'mirror.open': '并排展示',
        'mirror.tab': '会话',
        'mirror.drop.title': '松手放到这里并排',
        'mirror.drop.hint': '该会话会在右侧开成一列，从左栏隐藏，关闭列后回到左栏。',
        'mirror.unavailable': '宿主未向插件开放内嵌会话视图',
        'mirror.unavailable.hint': '右侧列拿不到宿主的消息渲染器，暂时画不出消息流。请把这句话回报给我，兜底方案是改成只读镜像。',
        'mirror.badge.title': '{n} 个会话并排展示',
        'mirror.archive.title': '归档会话',
        'mirror.archive.desc': '这是一个多会话并列窗口：「{title}」里还有 {n} 个会话正在并排展示，归档后会一起解散，并回到左侧列表。',
        'mirror.archive.confirm': '归档并解散',
        'mirror.archive.cancel': '取消',
        'mirror.archive.action': '归档会话',
        'settings.tab.search': '搜索与引用',
        'settings.tab.theme': '主题',
        'settings.themeToggle.title': '自定义主题色',
        'theme.fx.title': '主题效果',
        'theme.fx.solid': '默认实底',
        'theme.fx.frosted': '毛玻璃',
        'theme.fx.liquid': '液态玻璃',
        'theme.fx.clear': '通透材质',
        'theme.texture.title': '质感',
        'theme.texture.none': '无',
        'theme.texture.glow': '悬浮柔光',
        'theme.texture.grain': '噪点质感',
        'theme.texture.paper': '纸质质感',
        'theme.texture.sand': '细砂质感',
        'theme.texture.grid': '方格纸',
        'theme.texture.brushed': '拉丝金属',
        'theme.texture.dot': '点阵',
        'theme.glow.title': '发光',
        'theme.glow.off': '无',
        'theme.glow.on': '悬浮柔光',
        'theme.glow.soft': '柔光',
        'theme.glow.neon': '霓虹描边',
        'theme.glow.inner': '内发光',
        'theme.glow.aurora': '极光',
        'theme.glow.pulse': '呼吸',
        'theme.texture.desc': '给卡片与面板表面叠一层纹理（噪点、纸质、细砂、方格、拉丝、点阵），只换纹理不改底色。',
        'theme.glow.desc': '鼠标悬浮在卡片/面板上时的光晕描边（柔光、霓虹、内发光、极光、呼吸），颜色跟随当前主题色。',
        'theme.composerBorder.title': '底部输入框',
        'theme.composerBorder.default': '默认',
        'theme.composerBorder.dashed': '虚线框',
        'theme.composerBorder.solid': '实线',
        'theme.composerBorder.dotted': '点线',
        'theme.composerBorder.glow': '发光描边',
        'theme.composerBorder.gradient': '渐变描边',
        'theme.composerBorder.double': '双线',
        'theme.composerBorder.corner': '四角括号',
        'theme.composerChip.title': '会话功能图标及按钮',
        'theme.composerChip.glass': '玻璃芯片',
        'theme.composerChip.clear': '跟随背景',
        'theme.composerChip.off': '保持原样',
        'theme.bg.title': '背景',
        'theme.bg.desc': '界面壁纸，表面自动玻璃化浮在背景上',
        'theme.presets.title': '预设主题',
        'theme.colorEnable.title': '启用预设颜色',
        'theme.colorEnable.desc': '关闭后回到 DSH 默认配色。',
        'theme.presetsEnable.title': '启用预设主题',
        'theme.presetsEnable.desc': '关闭后预设主题底色不生效，不影响壁纸设定。',
        'theme.bg.gradient.title': '渐变背景',
        'theme.bg.dot.title': '点阵背景',
        'theme.bg.dot.dark': '点阵 · 炭黑',
        'theme.bg.dot.light': '点阵 · 雾白',
        'theme.bg.dot.tint': '点阵 · 主题色',
        'theme.bg.dot.spacing': '间距',
        'theme.bg.dot.opacity': '浓淡',
        'theme.wallpaper.title': '壁纸设定',
        'theme.wallpaper.enable': '启用壁纸',
        'theme.wallpaper.desc': '静态或动态壁纸，表面自动玻璃化浮在壁纸上',
        'theme.bg.static.upload': '上传静态图片',
        'theme.bg.dynamic.upload': '上传动态壁纸',
        'theme.composerMask.title': '遮挡输入框下方',
        'theme.composerMask.desc': '输入框边框下方不再透出聊天正文',
        'theme.bg.preset.aurora': '极光',
        'theme.bg.preset.sunset': '日落',
        'theme.bg.preset.ocean': '深海',
        'theme.bg.preset.forest': '森林',
        'theme.bg.preset.midnight': '午夜',
        'theme.bg.preset.peach': '蜜桃',
        'theme.bg.custom': '上传图片 / 视频（可多选）',
        'theme.bg.opacity': '可见度',
        'theme.bg.blur': '模糊',
        'theme.bg.liveHistory': '动态壁纸',
        'theme.bg.group.static': '静态壁纸',
        'theme.bg.group.dynamic': '动态壁纸',
        'theme.bg.static.note': '静态壁纸支持 JPG / PNG / WebP / BMP。可见度 / 模糊仅作用于静态壁纸。',
        'theme.bg.dynamic.note': '动态壁纸（GIF / 动图 WebP / APNG / AVIF / MP4）会持续占用 GPU，配置较低的设备建议改用静态壁纸。',
        'theme.bg.imageVeil.title': '图片提亮',
        'theme.bg.imageVeil.desc': '浅色主题下自动提亮静态壁纸、深色下压暗，保证文字可读；关闭后保持原图。',
        'theme.bg.videoVeil.title': '视频提亮',
        'theme.bg.videoVeil.desc': '给视频 / 动图壁纸叠一层可读性薄纱；关闭即原样播放（默认关）。',
        'settings.themeToggle.desc': '把整个界面的主题色换成下面选的颜色；关闭后恢复官方默认色。',
        'theme.bubble.title': '我的消息用主题色',
        'theme.bubble.desc': '把我发出的消息气泡换成主题色背景。',
        'settings.tab.avatar': '消息头像',
        'avatar.enable.title': '消息头像',
        'avatar.enable.desc': '在每条消息旁显示头像：我在右侧，鲸鱼在左侧。',
        'avatar.me.title': '我的头像',
        'avatar.me.desc': '默认使用你的账号头像。',
        'avatar.peer.title': '对方头像',
        'avatar.peer.desc': '默认使用鲸鱼 logo。',
        'avatar.change': '更换',
        'avatar.reset': '恢复默认',
        'avatar.note': '改动即时生效，自定义头像只存在本机。',
        'avatar.width.title': '最大宽度',
        'avatar.width.desc': '气泡最多能占多宽。',
        'avatar.width.wide': '更多内容',
        'avatar.width.standard': '标准',
        'avatar.glass.title': '玻璃气泡',
        'avatar.glass.desc': '调节双方气泡的磨砂玻璃效果。',
        'avatar.glass.alpha': '透明度',
        'avatar.glass.blur': '模糊',
        'avatar.glass.left.title': '左侧气泡玻璃',
        'avatar.glass.left.desc': '给 AI（左侧）气泡加磨砂玻璃。',
        'avatar.glass.right.title': '我的气泡玻璃',
        'avatar.glass.right.desc': '给我自己发的消息加磨砂玻璃。',
        'avatar.glass.surfaces.title': '所有卡片也套玻璃',
        'avatar.glass.surfaces.desc': '工具卡、代码块等所有实底表面套用同款磨砂玻璃。',
        'theme.color.violet': '紫色',
        'theme.color.red': '红色',
        'theme.color.amber': '橙色',
        'theme.color.pink': '粉色',
        'theme.color.cyan': '青色',
        'theme.color.official': '官方蓝',
        'theme.color.teal': '青绿',
        'theme.color.rose': '玫红',
        'theme.bg.brand.title': '品牌套装',
        'theme.bg.brand.note': '品牌套装会把配色和底色一起切换；在下方另选底色即视为自定义背景（配色保持不变）。',
        'theme.bg.history': '上传的图片',
        'theme.bg.useImage': '使用这张图片',
        'theme.bg.removeImage': '删除图片',
        'theme.distro.title': '经典发行版',
        'theme.distro.ubuntu': 'Ubuntu',
        'theme.distro.arch': 'Arch Linux',
        'theme.distro.debian': 'Debian',
        'theme.distro.fedora': 'Fedora',
        'theme.distro.mint': 'Linux Mint',
        'theme.distro.opensuse': 'openSUSE',
        'theme.distro.manjaro': 'Manjaro',
        'theme.distro.kde': 'KDE Plasma',
        'ar.restart.title': '重启自动继续',
        'ar.restart.desc': '实例重启后，窗口内被中断的会话自动继续执行。',
        'ar.restart.window.title': '恢复范围',
        'ar.restart.window.desc': '只恢复最近 N 分钟内中断的会话',
        'ar.restart.limit.title': '每次启动上限',
        'ar.restart.limit.desc': '单次启动最多恢复的会话数',
        'ar.memory.note': '将根据系统负载自动拉起会话，最多 {n} 个。',
        'ar.rateLimit.title': '限流自动继续',
        'ar.rateLimit.desc': '回合因 429 限流结束时，等待后自动继续。',
        'ar.rateLimit.attempts.title': '次数上限',
        'ar.rateLimit.attempts.desc': '同一会话连续限流后自动继续的最大次数',
        'ar.rateLimit.wait.title': '默认等待时间',
        'ar.rateLimit.wait.desc': '限流响应未带可恢复时间时的等待时长',
        'ar.abnormal.title': '异常中断自动继续',
        'ar.abnormal.desc': '回合非正常结束（不是正常完成、也不是你手动停）时，自动继续。',
        'ar.abnormal.attempts.title': '次数上限',
        'ar.abnormal.attempts.desc': '同一会话连续异常后自动继续的最大次数',
        'ar.abnormal.wait.title': '重试等待',
        'ar.abnormal.wait.desc': '异常结束后等多久再发继续',
        'ar.err': '自动继续设置不可用',
        'ar.badNum': '请输入范围内的数字',
        'ar.unit.min': '分钟',
        'ar.unit.sec': '秒',
        'ar.unit.sessions': '个',
        'ar.unit.count': '次',
        'settings.searchContent.title': '工作区内容搜索',
        'settings.searchContent.desc': 'Ctrl+H 全工作区搜文件内容（回车在右侧预览打开并跳到命中行）。文件名搜索走双击 Shift。',
        'settings.searchNames.title': '双击 Shift 搜文件名',
        'settings.searchNames.desc': '双击 Shift 按文件名搜索；空查询优先列出最近修改的文件。',
        'settings.quoteSelection.title': '预览划选引用',
        'settings.quoteSelection.desc': '在右侧文件预览里划选文字时浮出引用按钮，点击把 @文件引用 + 引用内容插入输入框。',
        'search.cmd.content': '工作区内容搜索',
        'search.cmd.names': '搜索文件名（双击 Shift）',
        'search.placeholder.content': '搜索工作区文件内容…',
        'search.placeholder.names': '按文件名搜索…（留空 = 最近修改）',
        'search.foot': '↵ 打开 · Esc 关闭',
        'search.empty': '没有匹配',
        'search.recent': '最近修改',
        'search.truncated': '结果已截断——试试更精确的搜索词',
        'search.error': '搜索失败：{reason}',
        'search.noSession': '先打开一个会话',
        'quote.file': '引用文件',
        'quote.folder': '引用文件夹',
        'quote.insert': '引用文本',
        'convSearch.open': '在会话内搜索',
        'convSearch.placeholder': '搜索本会话内容…',
        'convSearch.prev': '上一个匹配',
        'convSearch.next': '下一个匹配',
        'convSearch.close': '关闭搜索',
        'convSearch.empty': '无匹配',
        'convSearch.loading': '搜索中…',
        'convSearch.count': '{i}/{n}',
        'settings.convSearch.title': '会话内搜索',
        'settings.convSearch.desc': '右上角任务胶囊上方常驻搜索图标，命中黄色高亮、可逐个跳转。',
        'settings.prettyScrollbar.title': '滚动条美化',
        'settings.prettyScrollbar.desc': '把系统各处的滚动条换成细圆角的半透明样式。',
        'settings.embedTheme.title': '嵌入面板主题同步',
        'settings.embedTheme.desc': '让第三方嵌入面板（如「上下文」页）跟随本应用的明暗主题，而不是跟随操作系统配色。',
        'settings.tabBar.title': '标签页导航',
        'settings.tabBar.desc': '在会话标题上方加一条浏览器式标签条：左侧点开会话即在顶部开一个标签，点标签即可切换会话。支持 Edge 式页签分组。打开后标题栏自动单行展示。',
        'settings.tabBarMax.title': '标签页数量限制',
        'settings.tabBarMax.desc': '超出的标签自动关闭：优先长久未使用 → 已完成 → 最久未激活。',
        'settings.tabBarMax.unit': '个',
        'settings.tabBarMinW.title': '标签页最小宽度',
        'settings.tabBarMinW.desc': '标签缩到此宽度后，多余标签自动收进「全部标签页」下拉。',
        'settings.tabBarMinW.unit': 'px',
        'settings.spin.title': '运行中动效',
        'settings.spin.desc': '侧栏、标题栏、标签页、任务胶囊里「运行中」转圈的样式。',
        'settings.spin.dual': '双色环',
        'settings.spin.ring': '加粗环',
        'settings.spin.halo': '底衬光环',
        'settings.spin.orig': '原始',
        'settings.spin.beads': '点状环',
        'settings.spin.gap': '缺口环',
        'settings.spin.comet': '彗星弧',
        'settings.spin.breath': '呼吸环',
        'settings.spin.sweep': '扫描弧',
        'settings.spin.pulse': '脉冲环',
        'settings.tabStyle.title': '激活页签样式',
        'settings.tabStyle.desc': '标签导航里当前会话页签的外观，切换即时生效。',
        'settings.tabStyle.sample': '页面标题',
        'settings.tabStyle.glass': '玻璃凸起',
        'settings.tabStyle.glassThin': '玻璃·细线',
        'settings.tabStyle.pill': '药丸胶囊',
        'settings.tabStyle.underline': '下划线',
        'settings.tabStyle.outline': '描边',
        'settings.tabStyle.solid': '实心反色',
        'settings.tabStyle.top': '顶部标签',
        'settings.tabBarCompact.title': '标题栏单行展示',
        'settings.tabBarCompact.desc': '把视图切换并进会话标题行，整条标题栏只占一行；空间不足时自动收进「…」按钮。',
        'tabBar.new': '新建标签页',
        'tabBar.allTabs': '更多标签页',
        'tabBar.newSession': '新会话',
        'tabBar.untitled': '未命名',
        'tabBar.close': '关闭标签页',
        'tabBar.closeOthers': '关闭其他标签页',
        'tabBar.closeRight': '关闭右侧标签页',
        'tabBar.newGroup': '将此标签页移入新分组',
        'tabBar.archive': '归档会话',
        'tabMenu.cancel': '取消',
        'tabMenu.deleteSession': '移入回收站',
        'tabMenu.archiveTitle': '归档会话',
        'tabMenu.archiveDesc': '归档该会话？它会从当前列表移出，可在设置中恢复。',
        'tabMenu.deleteTitle': '移入回收站',
        'tabMenu.deleteDesc': '将该会话移入回收站？之后可在会话回收站中恢复。',
        'tabMenu.confirmArchive': '归档',
        'tabMenu.confirmDelete': '移入回收站',
        'tabMenu.deleteNeedEnable': '打开下方高亮的「会话回收站」开关即可启用。',
        'tabMenu.failed': '操作失败，请重试。',
        'tabMenu.settings.archive.title': '页签菜单：归档',
        'tabMenu.settings.archive.desc': '在会话页签的右键菜单里显示「归档会话」。',
        'tabMenu.settings.delete.title': '页签菜单：移入回收站',
        'tabMenu.settings.delete.desc': '在会话页签右键菜单里显示「移入回收站」。该功能由第三方插件 @jingmei2/dsh-session-bin 提供。',
        'tabMenu.settings.providerTitle': '需要额外插件',
        'tabMenu.settings.providerDesc': '「移入回收站」由第三方插件 @jingmei2/dsh-session-bin 提供。继续将安装并启用它；之后你也可在插件管理处手动卸载。',
        'tabMenu.settings.providerConfirm': '继续并安装',
        'tabMenu.settings.providerInstalled': '回收站插件已就绪。',
        'tabMenu.settings.providerRestart': '回收站插件已安装，重启应用后生效。',
        'tabMenu.settings.providerDisabled': '已停用回收站插件。',
        'tabMenu.settings.providerFailed': '回收站插件准备失败。',
        'tabBar.rename': '重命名',
        'tabBar.addToGroup': '加入分组',
        'tabBar.removeFromGroup': '移出分组',
        'tabBar.renameGroup': '重命名分组',
        'tabBar.groupColor': '分组颜色',
        'tabBar.collapse': '折叠分组',
        'tabBar.expand': '展开分组',
        'tabBar.ungroup': '取消分组',
        'tabBar.closeGroup': '关闭分组',
        'tabBar.groupDefault': '分组',
        'about.tab': '关于',
        'about.title': '关于 Cockpit',
        'about.subtitle': '一个插件搞定会话快切、任务状态与多会话协作，各功能都能在设置里单独开关。',
        'about.features': '功能速览',
        'about.plugins': '本作者的其他插件',
        'about.version': '版本',
        'about.star': '去 GitHub 点 Star',
        'about.note': '有问题或想法？欢迎提 Issue 或建议，也欢迎顺手点个 Star 🙌',
        'about.feat.nav': '标题栏快切',
        'about.feat.nav.desc': '📁 点工作区名、⌄ 点会话名即可切换；侧栏收起后照样用。',
        'about.feat.capsule': '任务胶囊',
        'about.feat.capsule.desc': '悬停展开任务状态，点一下固定到标题栏第二行。',
        'about.feat.mirror': '并排会话',
        'about.feat.mirror.desc': '把左侧会话行拖到右侧，开成一列对照看。',
        'about.feat.search': '会话内搜索',
        'about.feat.search.desc': '胶囊行常驻搜索图标，全文匹配、高亮、逐条跳。',
        'about.feat.vault': '队列保险箱',
        'about.feat.vault.desc': '重启后点提醒条，逐条把排队消息放回（含图片）。',
        'about.feat.resume': '自动继续',
        'about.feat.resume.desc': '重启 / 限流 / 异常中断后，按设置自动续跑。',
        'about.plugin.webseek': '把公开分享链接导入成真实会话',
        'about.plugin.keeper': '盘点、批量更新、启停与导出导入插件',
        'about.plugin.lightbox': '图片查看支持缩放、复制、下载与多图切换',
        'about.plugin.railist': '统一整理侧栏面板与排序',
        'about.plugin.railzero': '收起侧栏后彻底清空左轨',
        'about.plugin.arranger': '给设置页分区加拖拽排序与自定义分组',
        'about.plugin.fallback': '模型限额或限流时自动切下一个继续',
        'about.plugin.multifolder': '副工作目录：输入框「+」里管理，@ 直接引用',
        'about.plugin.globalprompt': '全局指令面板',
        'about.plugin.powermenu': '设置页右上角电源按钮，刷新 / 重启 / 关闭服务',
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
        // 与 host 半 lib/index.js searchContent(root, query, caseSensitive, limit) 对名。
        // 参数 codec 与 result 同款（create 返回空对象 → 运行时跳过校验），
        // 必须逐参数给 wire 互异的名字，否则 $mount validateContribution 失败。
        [`${NS}/searchContent`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [
            { name: 'root', source: 'json', codec: jsonCodec(`${NS}#searchContent:root`) },
            { name: 'query', source: 'json', codec: jsonCodec(`${NS}#searchContent:query`) },
            { name: 'caseSensitive', source: 'json', codec: jsonCodec(`${NS}#searchContent:caseSensitive`) },
            { name: 'limit', source: 'json', codec: jsonCodec(`${NS}#searchContent:limit`) },
          ],
          result: { mode: 'strict', typeSymbol: `${NS}#searchContent:result`, create: () => ({}) },
        },
        [`${NS}/searchNames`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [
            { name: 'root', source: 'json', codec: jsonCodec(`${NS}#searchNames:root`) },
            { name: 'query', source: 'json', codec: jsonCodec(`${NS}#searchNames:query`) },
            { name: 'limit', source: 'json', codec: jsonCodec(`${NS}#searchNames:limit`) },
          ],
          result: { mode: 'strict', typeSymbol: `${NS}#searchNames:result`, create: () => ({}) },
        },
        // 与 host 半 lib/index.js getAutoResumeConfig() 对名（零参数）。
        [`${NS}/getAutoResumeConfig`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [],
          result: { mode: 'strict', typeSymbol: `${NS}#getAutoResumeConfig:result`, create: () => ({}) },
        },
        // 与 host 半 saveAutoResumeConfig(patchJson) 对名：patch 用 JSON 字符串传，
        // 参数 wire 名必须与 host 位置参数名一致（patchJson），否则 $mount validateContribution 失败。
        [`${NS}/saveAutoResumeConfig`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [
            { name: 'patchJson', source: 'json', codec: jsonCodec(`${NS}#saveAutoResumeConfig:patchJson`) },
          ],
          result: { mode: 'strict', typeSymbol: `${NS}#saveAutoResumeConfig:result`, create: () => ({}) },
        },
        // 与 host 半 lib/index.js bootInfo()（零参数）对名：client 定时比对 bootId 判断宿主是否重启。
        [`${NS}/bootInfo`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [],
          result: { mode: 'strict', typeSymbol: `${NS}#bootInfo:result`, create: () => ({}) },
        },
        // 与 host 半 lib/index.js getState()（零参数）对名：读本 profile 的全量设置镜像。
        [`${NS}/getState`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [],
          result: { mode: 'strict', typeSymbol: `${NS}#getState:result`, create: () => ({}) },
        },
        // 与 host 半 setState(stateJson) 对名：整体覆盖写（首次迁移用）。
        [`${NS}/setState`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [
            { name: 'stateJson', source: 'json', codec: jsonCodec(`${NS}#setState:stateJson`) },
          ],
          result: { mode: 'strict', typeSymbol: `${NS}#setState:result`, create: () => ({}) },
        },
        // 与 host 半 patchState(patchJson) 对名：增量合并写（日常变更用）。
        [`${NS}/patchState`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [
            { name: 'patchJson', source: 'json', codec: jsonCodec(`${NS}#patchState:patchJson`) },
          ],
          result: { mode: 'strict', typeSymbol: `${NS}#patchState:result`, create: () => ({}) },
        },
        // 媒体文件仓（跨客户端共享）：与 host 半 saveMedia(id, base64) 对名。
        [`${NS}/saveMedia`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [
            { name: 'id', source: 'json', codec: jsonCodec(`${NS}#saveMedia:id`) },
            { name: 'base64', source: 'json', codec: jsonCodec(`${NS}#saveMedia:base64`) },
          ],
          result: { mode: 'strict', typeSymbol: `${NS}#saveMedia:result`, create: () => ({}) },
        },
        // 与 host 半 readMedia(id) 对名：返回 { ok, data: base64 | null }。
        [`${NS}/readMedia`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [
            { name: 'id', source: 'json', codec: jsonCodec(`${NS}#readMedia:id`) },
          ],
          result: { mode: 'strict', typeSymbol: `${NS}#readMedia:result`, create: () => ({}) },
        },
        // 与 host 半 deleteMedia(id) 对名。
        [`${NS}/deleteMedia`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [
            { name: 'id', source: 'json', codec: jsonCodec(`${NS}#deleteMedia:id`) },
          ],
          result: { mode: 'strict', typeSymbol: `${NS}#deleteMedia:result`, create: () => ({}) },
        },
        // 与 host 半 tabMenuProviderStatus()（零参数）对名：查「移入回收站」插件安装/启用状态。
        [`${NS}/tabMenuProviderStatus`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [],
          result: { mode: 'strict', typeSymbol: `${NS}#tabMenuProviderStatus:result`, create: () => ({}) },
        },
        // 与 host 半 tabMenuSetProvider(enable) 对名：安装/启用或停用「移入回收站」插件。
        [`${NS}/tabMenuSetProvider`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [
            { name: 'enable', source: 'json', codec: jsonCodec(`${NS}#tabMenuSetProvider:enable`) },
          ],
          result: { mode: 'strict', typeSymbol: `${NS}#tabMenuSetProvider:result`, create: () => ({}) },
        },
      },
    };

    function buildRemoteDescriptors(excludeEndpoints) {
      return Object.entries(typertSpec.methods)
        .filter(([endpoint]) => !excludeEndpoints || !excludeEndpoints.includes(endpoint))
        .map(([endpoint, definition]) => {
          const sep = endpoint.indexOf('/');
          return {
            ...definition,
            id: `${NS}#${endpoint}`,
            namespace: endpoint.slice(0, sep),
            method: endpoint.slice(sep + 1),
            parameters: definition.parameters.map((p) => ({ ...p, wire: p.wire ?? p.name })),
          };
        });
    }
    const TYPERT_REMOTE = {
      package: NS,
      descriptors: buildRemoteDescriptors(null),
    };
    // 旧宿主（尚未重启、没有 saveMedia/readMedia/deleteMedia）回退用：去掉这三个 descriptor，
    // 否则 $mount validateContribution 会整条失败导致插件不激活。媒体能力降级为“本机 IDB 可用、
    // 不跨客户端”，重启宿主后自动走完整版。
    // 旧宿主（尚未重启、没有 tabMenuProviderStatus/tabMenuSetProvider）回退用：只去掉这两个
    // descriptor，保留媒体能力，避免「只是没重启」把壁纸媒体也一起降级。
    const TYPERT_REMOTE_NO_TABMENU = {
      package: NS,
      descriptors: buildRemoteDescriptors([
        `${NS}/tabMenuProviderStatus`,
        `${NS}/tabMenuSetProvider`,
      ]),
    };
    // 更旧宿主（连 saveMedia/readMedia/deleteMedia 都没有）回退用：再排除媒体三个。
    const TYPERT_REMOTE_BASE = {
      package: NS,
      descriptors: buildRemoteDescriptors([
        `${NS}/saveMedia`,
        `${NS}/readMedia`,
        `${NS}/deleteMedia`,
        `${NS}/tabMenuProviderStatus`,
        `${NS}/tabMenuSetProvider`,
      ]),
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
      railNarrow: `${NS}.railNarrow`,
      railNarrowPct: `${NS}.railNarrowPct`,
      railGap: `${NS}.railGap`,
      spinStyle: `${NS}.spinStyle`,
      themeTabStyle: `${NS}.themeTabStyle`,
      queueVault: `${NS}.queueVault`,
      forkAutoAside: `${NS}.forkAutoAside`,
      queuePullBack: `${NS}.queuePullBack`,
      queueRunNow: `${NS}.queueRunNow`,
      queueAutoSendOnStop: `${NS}.queueAutoSendOnStop`,
      sessionTint: `${NS}.sessionTint`,
      navTint: `${NS}.navTint`,
      tintMap: `${NS}.tintMap`,
      tintSwatches: `${NS}.tintSwatches`,
      tintStrength: `${NS}.tintStrength`,
      tintActiveGlass: `${NS}.tintActiveGlass`,
      contentAlign: `${NS}.contentAlign`,
      navArrows: `${NS}.navArrows`,
      convSearch: `${NS}.convSearch`,
      prettyScrollbar: `${NS}.prettyScrollbar`,
      embedThemeSync: `${NS}.embedThemeSync`,
      draftKeep: `${NS}.draftKeep`,
      draftRepair: `${NS}.draftRepair`,
      mirrorEnabled: `${NS}.mirrorEnabled`,
      mirrorInstant: `${NS}.mirrorInstant`,
      searchContent: `${NS}.searchContent`,
      searchNames: `${NS}.searchNames`,
      quoteSelection: `${NS}.quoteSelection`,
      searchCaseSensitive: `${NS}.searchCaseSensitive`,
      searchLastQuery: `${NS}.searchLastQuery`,
      themeEnabled: `${NS}.themeEnabled`,
      themeColor: `${NS}.themeColor`,
      themeColorEnabled: `${NS}.themeColorEnabled`,
      themeEffect: `${NS}.themeEffect`,
      themeTexture: `${NS}.themeTexture`,
      themeGlow: `${NS}.themeGlow`,
      themeComposerBorder: `${NS}.themeComposerBorder`,
      themeComposerChip: `${NS}.themeComposerChip`,
      // 按钮材质分组（每组独立挑材质，统一取自公共材质库 CHIP_MATERIALS）
      themeHeaderChip: `${NS}.themeHeaderChip`, // 会话功能栏（会话顶部标题栏按钮）
      themeRightbarChip: `${NS}.themeRightbarChip`, // 右侧栏顶部按钮
      themeRailNavChip: `${NS}.themeRailNavChip`, // 左侧栏·顶部导航按钮
      themeRailNewChip: `${NS}.themeRailNewChip`, // 左侧栏·新会话按钮
      themeRailMenuChip: `${NS}.themeRailMenuChip`, // 左侧栏·左上角菜单按钮
      themeRailWorkChip: `${NS}.themeRailWorkChip`, // 左侧栏·工作区功能按钮
      themeRailCollapseChip: `${NS}.themeRailCollapseChip`, // 左侧栏·收起菜单按钮
      // 右侧栏视图底衬：'none' 任何状态都无衬底 / 'fullscreen' 仅全屏下衬底（默认）/ 'always' 右侧栏一直有衬底
      rightbarBacking: `${NS}.rightbarBacking`,
      themeBgEnabled: `${NS}.themeBgEnabled`,
      themePresetsEnabled: `${NS}.themePresetsEnabled`,
      themeBgPreset: `${NS}.themeBgPreset`,
      themeBgImage: `${NS}.themeBgImage`,
      themeBgImages: `${NS}.themeBgImages`,
      themeBgOpacity: `${NS}.themeBgOpacity`,
      themeBgBlur: `${NS}.themeBgBlur`,
      themeBgLiveId: `${NS}.themeBgLiveId`,
      themeBgLiveStatic: `${NS}.themeBgLiveStatic`,
      themeBgLiveMeta: `${NS}.themeBgLiveMeta`,
      // 壁纸「白纱/提亮」独立开关：图片默认开（浅色提亮/深色压纱），视频默认关（原样播放）
      themeBgImageVeil: `${NS}.themeBgImageVeil`,
      themeBgVideoVeil: `${NS}.themeBgVideoVeil`,
      themeDotSpacing: `${NS}.themeDotSpacing`,
      themeDotOpacity: `${NS}.themeDotOpacity`,
      composerMask: `${NS}.composerMask`,
      themeBubbleBg: `${NS}.themeBubbleBg`,
      avatarWechat: `${NS}.avatarWechat`,
      avatarMe: `${NS}.avatarMe`,
      avatarPeer: `${NS}.avatarPeer`,
      avatarMaxWidth: `${NS}.avatarMaxWidth`,
      avatarBubbleAlpha: `${NS}.avatarBubbleAlpha`,
      avatarBubbleBlur: `${NS}.avatarBubbleBlur`,
      avatarGlassLeft: `${NS}.avatarGlassLeft`,
      avatarGlassRight: `${NS}.avatarGlassRight`,
      glassSurfaces: `${NS}.glassSurfaces`,
      themeSeen: `${NS}.themeSeen`,
      settingsTab: `${NS}.settingsTab`,
      settingsSec: `${NS}.settingsSec`,
      hideAccountModels: `${NS}.hideAccountModels`,
      hideOfficialModels: `${NS}.hideOfficialModels`,
      tabBar: `${NS}.tabBar`,
      tabBarMax: `${NS}.tabBarMax`,
      tabBarMinW: `${NS}.tabBarMinW`,
      tabBarState: `${NS}.tabBarState`,
      tabScroll: `${NS}.tabScroll`,
      tabBarCompact: `${NS}.tabBarOneRow`,
      tabMenuArchive: `${NS}.tabMenuArchive`,
      tabMenuDelete: `${NS}.tabMenuDelete`,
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

    // ── 扩展配置协议 ─────────────────────────────────────────────
    // 其他插件可注册一份「扩展配置描述符」，cockpit 在「增强插件」页每个
    // 插件卡右下角渲染「配置」按钮，把开关统一收进来。值统一存在
    // `${NS}.ext.<pluginId>.<key>` 这个 pref 命名空间里，自然获得 localStorage
    // 缓存 + profile state.json 跨设备同步，插件本身也可随时读取。
    const EXT_PREFIX = `${NS}.ext.`;
    const extDescriptors = new Map();
    const extListeners = new Set();
    function extEmit() {
      for (const fn of extListeners) {
        try { fn(); } catch (e) { console.warn(LOG, 'ext listener failed:', e?.message ?? e); }
      }
    }
    const cockpitExtensions = {
      register(descriptor) {
        if (!descriptor || typeof descriptor.id !== 'string' || !Array.isArray(descriptor.items)) {
          throw new Error('cockpitExtensions.register: descriptor needs { id, items }');
        }
        extDescriptors.set(descriptor.id, descriptor);
        extEmit();
        return () => {
          if (extDescriptors.get(descriptor.id) === descriptor) { extDescriptors.delete(descriptor.id); extEmit(); }
        };
      },
      list() {
        return Array.from(extDescriptors.values()).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      },
      subscribe(fn) {
        extListeners.add(fn);
        return () => { extListeners.delete(fn); };
      },
      get(id, key, fallback) {
        const value = readPref(`${EXT_PREFIX}${id}.${key}`, fallback);
        return value === undefined ? fallback : value;
      },
      set(id, key, value) {
        writePref(`${EXT_PREFIX}${id}.${key}`, value);
      },
    };
    prefListeners.add((key) => { if (typeof key === 'string' && key.startsWith(EXT_PREFIX)) extEmit(); });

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

    // ---------- 跨浏览器 / 跨客户端共享（profile 侧 state.json 为唯一权威） ----------
    // 宿主半的 <profileDir>/dsh-cockpit/state.json（镜像在 hostRawState）按 profile 隔离，
    // 是配置的唯一权威源。localStorage 按「浏览器 + origin」隔离、不认 profile：多个 profile
    // 实例共用同一 origin 时，若以它为准就会互相串值（侧栏宽度横跳、背景反复重绘）。
    // 故 localStorage 降级为「本机写缓存」，读取一律以 profile state（hostRawState）为准，
    // startStateSync 完成后 emitPref 把权威值刷到 UI，localStorage 彻底退出读取链路。
    const hostRawState = new Map();
    let stateFace = null;
    let statePushTimer = null;
    const pendingStatePatch = new Map();
    // ---------- localStorage 按 profile 命名空间 ----------
    // 不同 profile 实例可能共用同一 origin（浏览器按 origin 存 localStorage，不认 profile），
    // 若共用裸 key 就会互相串值。这里给所有本插件 localStorage 键加 `@@<profileTag>` 后缀，
    // profileTag 由 profile state.json 的路径推导（profiles/<name> → name，全局 → global）。
    // 启动几毫秒内（startStateSync 尚未拿到 path）tag 为空，此时读写一律空操作：
    // 权威值始终来自 profile state.json（hostRawState），不依赖本地缓存，短暂不写不影响正确性。
    let lsProfileTag = '';
    function lsScopedKey(key) {
      if (!lsProfileTag) return null;
      return `${key}@@${lsProfileTag}`;
    }
    function lsGetItem(key) {
      const k = lsScopedKey(key);
      if (!k) return null;
      try { return localStorage.getItem(k); } catch { return null; }
    }
    function lsSetItem(key, val) {
      const k = lsScopedKey(key);
      if (!k) return;
      try { localStorage.setItem(k, val); } catch { /* 隐私模式/超配额忽略 */ }
    }
    function lsRemoveItem(key) {
      const k = lsScopedKey(key);
      if (!k) return;
      try { localStorage.removeItem(k); } catch { /* ignore */ }
    }
    function profileTagFromPath(p) {
      try {
        const parts = String(p || '').split(/[\\/]+/);
        const i = parts.lastIndexOf('dsh-cockpit');
        if (i >= 2 && parts[i - 2] === 'profiles') {
          return String(parts[i - 1] || '').replace(/[^A-Za-z0-9_-]/g, '') || 'profile';
        }
        return 'global';
      } catch {
        return 'global';
      }
    }
    const PREF_PREFIX = `${NS}.`;
    // typert RPC 成功时可能把返回值包成 { ok, value }，这里统一拆一层（与设置页一致的写法）
    const unwrapRemote = (r) =>
      r && typeof r === 'object' && 'ok' in r && 'value' in r ? r.value : r;

    function readPref(key, fallback) {
      try {
        // 只读 profile 侧 state.json 的镜像（hostRawState）。绝不再读 localStorage：
        // 它按浏览器 + origin 隔离、不认 profile，多个 profile 实例共用同一 origin 时，
        // 读它就会把别的 profile 的值串进来（侧栏宽度横跳、背景反复重绘）。
        // 首屏 hostRawState 尚未同步时短暂用 fallback，startStateSync 完成后 emitPref 重绘为权威值。
        const raw = hostRawState.get(key);
        if (raw === null || raw === undefined) return fallback;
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

    // 三个导航总开关互斥：标题栏导航 / 侧边栏导航 / 标签页导航同一时刻只允许一个生效。
    // 打开其中一个时把另外两个写 false；关掉当前项则全部关闭（回到宿主默认导航）。
    const NAV_MASTER_KEYS = {
      nav: PREF_KEYS.navEnabled,
      rail: PREF_KEYS.railNav,
      tab: PREF_KEYS.tabBar,
    };
    const NAV_MASTER_DEFAULTS = { nav: true, rail: true, tab: false };
    function setNavMaster(kind, next) {
      const selfKey = NAV_MASTER_KEYS[kind];
      if (!selfKey) return;
      if (!next) {
        writePref(selfKey, false);
        return;
      }
      for (const k of Object.keys(NAV_MASTER_KEYS)) {
        if (k === kind) continue;
        const key = NAV_MASTER_KEYS[k];
        if (readBoolPref(key, NAV_MASTER_DEFAULTS[k])) writePref(key, false);
      }
      writePref(selfKey, true);
    }
    // 启动/换机同步后兜底：历史版本可能把多个总开关同时写成 true（旧默认就是标题栏+侧边栏同开），
    // 这里按「标签页（显式开启的 opt-in）> 标题栏导航 > 侧边栏导航」留一个，其余关掉，保证真机只生效一个。
    // 关键：只看 state.json 里【显式存在】的键，绝不拿默认值当「已开启」——
    // 否则空 state（首次启动）会把默认的 nav+rail 误判成同时开启，进而往共享 state.json 写 railNav=false，
    // 任何一个客户端启动都改一次全局导航，正是「导航来回跳」的根因。
    function normalizeNavMasters() {
      const order = ['tab', 'nav', 'rail'];
      const present = order.filter((k) => hostRawState.has(NAV_MASTER_KEYS[k]));
      const on = present.filter((k) => readBoolPref(NAV_MASTER_KEYS[k], NAV_MASTER_DEFAULTS[k]));
      if (on.length <= 1) return;
      for (const kind of on.slice(1)) writePref(NAV_MASTER_KEYS[kind], false);
    }
    // 「隐藏轨道」与「收窄轨道」互斥：历史/旧默认可能两个都为 true（旧版本同时生效）。
    // 兜底只留一个——保留「隐藏轨道」(railZero)，把「收窄」关掉，避免两开关同亮、观感突变成露出轨道。
    // 同样只在两个键都显式存在且都为真时才收敛，空 state 不触发写入。
    function normalizeRailModes() {
      if (
        hostRawState.has(PREF_KEYS.railZero) &&
        hostRawState.has(PREF_KEYS.railNarrow) &&
        readBoolPref(PREF_KEYS.railZero, false) &&
        readBoolPref(PREF_KEYS.railNarrow, true)
      ) {
        writePref(PREF_KEYS.railNarrow, false);
      }
    }

    function writePref(key, value) {
      let raw;
      try {
        raw = JSON.stringify(value);
      } catch {
        raw = null;
      }
      if (raw === undefined) raw = 'null';
      // 值没变就直接返回：不写 localStorage、不推 profile state、不广播。
      // 否则任何一个客户端在启动/重复设置时都会把「相同值」写进同一 profile 的 state.json，
      // 触发同 profile 其它客户端的无谓刷新与设置跳动（导航来回跳的一大诱因）。
      const cur = hostRawState.get(key);
      if (cur !== undefined && cur === raw) {
        try { lsSetItem(key, raw === null ? 'null' : raw); } catch { /* ignore */ }
        return;
      }
      try {
        lsSetItem(key, raw === null ? 'null' : raw);
      } catch {
        // 隐私模式 / 超配额（大图）写不进本地：不致命，profile 侧仍会保存
      }
      if (raw !== null) {
        hostRawState.set(key, raw);
        queueStatePatch(key, raw);
      }
      // 单个监听器出错不能带崩其它监听器（否则设置页开关会连锁失效）
      emitPref(key); // 传变更 key：无关监听器可按 key 过滤，避免每次任意 pref 写入都全量重应用
    }

    /** 广播一个 pref 变更给所有订阅者（监听器自行按 key 过滤）。 */
    function emitPref(key) {
      for (const fn of prefListeners) {
        try {
          fn(key);
        } catch (e) {
          console.warn(LOG, 'pref listener failed:', e?.message ?? e);
        }
      }
    }

    /** 把单个 key 的变更并入待推送批（防抖合并，避免每次点击都写一次磁盘）。 */
    function queueStatePatch(key, raw) {
      if (!stateFace || typeof stateFace.patchState !== 'function') return;
      pendingStatePatch.set(key, raw === undefined ? null : raw);
      if (statePushTimer) return;
      statePushTimer = setTimeout(flushStatePatch, 600);
    }

    function flushStatePatch() {
      statePushTimer = null;
      if (!stateFace || typeof stateFace.patchState !== 'function' || pendingStatePatch.size === 0) return;
      const patch = {};
      for (const [k, v] of pendingStatePatch) patch[k] = v;
      pendingStatePatch.clear();
      try {
        const p = stateFace.patchState(JSON.stringify(patch));
        if (p && typeof p.then === 'function') {
          p.catch((e) => console.warn(LOG, 'state patch failed:', e?.message ?? e));
        }
      } catch (e) {
        console.warn(LOG, 'state patch failed:', e?.message ?? e);
      }
    }

    /**
     * 启动时与 profile 同步：profile 侧 state.json 是配置的唯一权威源。
     * 只读它灌入内存 + 广播让 UI 反映；【绝不】把共享的 localStorage 反向写进 state.json——
     * localStorage 按浏览器 + origin 隔离、不认 profile，反向写入会把别的 profile 的配置
     * 污染进本 profile（侧栏宽度横跳、背景反复重绘的根因之一）。
     * 首次升级 state 为空时用各 pref 自带 fallback 渲染，不做任何整库迁移。
     */
    async function startStateSync(face) {
      stateFace = face;
      if (!face || typeof face.getState !== 'function') return;
      // 窗口重新获得焦点时轻量拉一次（同一 profile 的另一个客户端改过的设置能即时同步过来）
      try {
        if (!window.__dshCockpitStateFocusBound) {
          window.__dshCockpitStateFocusBound = true;
          const onFocus = () => {
            void refreshFromHost(stateFace);
          };
          window.addEventListener('focus', onFocus);
          document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') onFocus();
          });
        }
      } catch {
        /* ignore */
      }
      let res;
      try {
        res = unwrapRemote(await face.getState());
      } catch (e) {
        console.warn(LOG, 'getState failed:', e?.message ?? e);
        return;
      }
      const state = res && res.ok && res.state ? res.state : null;
      // 用 profile state.json 的路径确定 localStorage 命名空间标签（profiles/<name> → name）。
      // 从这里开始，本插件所有 localStorage 读写都带 `@@<tag>` 后缀，不同 profile 不再串值。
      if (res && res.path) lsProfileTag = profileTagFromPath(res.path);
      const hostKeys = state
        ? Object.keys(state).filter((k) => state[k] !== null && state[k] !== undefined)
        : [];

      // 只以 profile state 为准灌入内存并广播；不写 localStorage，也不做反向迁移
      for (const k of hostKeys) hostRawState.set(k, state[k]);
      for (const k of hostKeys) emitPref(k);
      // 收敛一次三个导航总开关：旧数据可能多个为 true（writePref 只写本 profile，安全）。
      normalizeNavMasters();
      normalizeRailModes();
      console.info(LOG, `state synced from profile (${hostKeys.length} keys)`);
    }

    /** 焦点刷新：只从 profile state 拉取差异灌入内存 + 广播，不碰 localStorage。 */
    async function refreshFromHost(face) {
      if (!face || typeof face.getState !== 'function') return;
      // 有尚未推上去的本地改动时先落盘、本次跳过，避免用旧 host 值覆盖本地新值
      if (pendingStatePatch.size > 0) {
        flushStatePatch();
        return;
      }
      let res;
      try {
        res = unwrapRemote(await face.getState());
      } catch {
        return;
      }
      const state = res && res.ok && res.state;
      if (!state) return;
      for (const k of Object.keys(state)) {
        const raw = state[k];
        if (raw === null || raw === undefined) continue;
        if (hostRawState.get(k) === raw) continue;
        hostRawState.set(k, raw);
        emitPref(k);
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
    prefListeners.add(syncTintRows);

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
    prefListeners.add(syncSidebarTint);
    /** 监听宿主侧栏行增删与选中变化，120ms 去抖后重新铺色；挂载点与 installMirrorRowSync 同处。 */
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
    prefListeners.add(syncContentAlign);

    // ---------- 隐藏 DeepSeek 官方账号 / API 模型组（模型选择器过滤） ----------
    // 需求：会话管理两个独立开关（默认关），打开后模型选择器里对应分组整体消失
    // （列表不可选、不可切换），效果等同没那个供应商。仅过滤选择器展示：正在用
    // 该模型的会话不受影响，运行时请求路由不拦。
    // 宿主事实（0.2.2-rc.1 实测）：模型菜单分组是 section[data-menu-group]，模型
    // 条目 span 带 data-provider-id="deepseek-account" / "deepseek-official"
    // （dsh-client-ui-model-selection ModelSelect 渲染）；列表容器类名 _7KE1Ra_groups
    // 为 CSS Modules 哈希，用 [class*=] 稳定后缀匹配（与导航箭头选择器同一约定）。
    // Chromium 支持 :has()，可从条目反选整组；菜单每次开关都重渲染，样式表常驻
    // 即自动生效，无需 MutationObserver。
    const MODEL_HIDE_STYLE_ID = `${NS}-model-hide-style`;
    // 设置页 Models 卡片：dsh-client-ui-settings-models 的卡片 DOM 没有 provider id，
    // 只能靠 displayName 文本识别（.zGbnIq_rowCard 内 span[class*=rowName]，名称是
    // provider 注册时的静态英文名、不走 t()，已核 dsh-llm-deepseek-account:132 与
    // dsh-llm-deepseek-api-key:109）。用 JS 给卡片打 data 标，CSS 按 data 标隐藏。
    const CARD_HIDE_ATTR = `data-${NS}-provider`;
    const PROVIDER_CARD_NAMES = {
      // zh 界面下 Account 卡显示「DeepSeek 账号」（用户实拍），en 显示 "DeepSeek Account"
      'deepseek-account': ['DeepSeek Account', 'DeepSeek 账号'],
      'deepseek-official': ['DeepSeek'],
    };
    function tagSettingsProviderCards() {
      // 卡片是 li.zGbnIq_rowCard（诊断9 实测；不带标签限定防宿主改标签名）
      const cards = document.querySelectorAll('[class*="rowCard"]');
      if (!cards.length) return;
      cards.forEach((card) => {
        const name = ((card.querySelector('span[class*="rowName"]') || {}).textContent || '').trim();
        let tag = '';
        for (const [id, names] of Object.entries(PROVIDER_CARD_NAMES)) {
          if (names.indexOf(name) !== -1) { tag = id; break; }
        }
        if (tag) card.setAttribute(CARD_HIDE_ATTR, tag);
        else if (card.hasAttribute(CARD_HIDE_ATTR)) card.removeAttribute(CARD_HIDE_ATTR);
      });
    }
    // 卡片由 React 渲染（进设置页/切页签才挂载），常驻 MutationObserver + rAF 节流
    // 补打标；扫描只查 [class*=rowCard]，无卡片即刻返回，流式输出期间开销可忽略。
    let cardTagScheduled = false;
    function scheduleTagProviderCards() {
      if (cardTagScheduled) return;
      cardTagScheduled = true;
      requestAnimationFrame(() => {
        cardTagScheduled = false;
        tagSettingsProviderCards();
      });
    }
    let cardTagObserver = null;
    function ensureCardTagObserver() {
      if (cardTagObserver || typeof MutationObserver === 'undefined' || !document.body) return;
      cardTagObserver = new MutationObserver(scheduleTagProviderCards);
      cardTagObserver.observe(document.body, { childList: true, subtree: true });
    }
    function modelHideRuleText() {
      const rules = [];
      if (readBoolPref(PREF_KEYS.hideAccountModels, false)) {
        rules.push('[class*="_7KE1Ra_groups"] section[data-menu-group]:has([data-provider-id="deepseek-account"])');
        rules.push(`[class*="rowCard"][${CARD_HIDE_ATTR}="deepseek-account"]`);
      }
      if (readBoolPref(PREF_KEYS.hideOfficialModels, false)) {
        rules.push('[class*="_7KE1Ra_groups"] section[data-menu-group]:has([data-provider-id="deepseek-official"])');
        rules.push(`[class*="rowCard"][${CARD_HIDE_ATTR}="deepseek-official"]`);
      }
      if (!rules.length) return '';
      return `${rules.map((s) => `${s}{display:none !important}`).join('\n')}\n`;
    }
    function syncModelHide() {
      if (typeof document === 'undefined') return;
      tagSettingsProviderCards();
      ensureCardTagObserver();
      const css = modelHideRuleText();
      let el = document.getElementById(MODEL_HIDE_STYLE_ID);
      if (!css) {
        if (el) el.remove();
        return;
      }
      if (!el) {
        el = document.createElement('style');
        el.id = MODEL_HIDE_STYLE_ID;
        document.head.appendChild(el);
      }
      if (el.textContent !== css) el.textContent = css;
    }
    prefListeners.add(syncModelHide);

    // 运行中动效样式：根元素挂 data-dsk-spin，纯 CSS 据此切换 9 种外观（见 STYLE_TEXT 的 spin 段）。
    // 单一入口：所有插件自绘 spinner 都走 IconSpinner（唯一绘制点），宿主侧栏状态点靠同一属性 CSS 覆盖。
    const SPIN_STYLE_ATTR = 'data-dsk-spin';
    const SPIN_STYLE_KEYS = ['dual', 'ring', 'halo', 'orig', 'beads', 'gap', 'comet', 'breath', 'sweep', 'pulse'];
    const SPIN_STYLE_DEFAULT = 'dual';
    function currentSpinStyle() {
      const v = readPref(PREF_KEYS.spinStyle, SPIN_STYLE_DEFAULT);
      return SPIN_STYLE_KEYS.includes(v) ? v : SPIN_STYLE_DEFAULT;
    }
    function syncSpinStyle() {
      if (typeof document === 'undefined') return;
      try { document.documentElement.setAttribute(SPIN_STYLE_ATTR, currentSpinStyle()); } catch { /* ignore */ }
    }
    prefListeners.add(syncSpinStyle);

    // 激活页签样式（设置项 themeTabStyle）：根元素挂 data-dsk-tab，纯 CSS 切换 7 档外观
    // （玻璃凸起=默认，叠在基础 .is-active 规则上；其余档在 STYLE_TEXT 里覆盖同一套声明，设置页预览卡复用）。
    const TAB_STYLE_ATTR = 'data-dsk-tab';
    const TAB_STYLE_KEYS = ['glass', 'glass-thin', 'pill', 'underline', 'outline', 'solid', 'top'];
    const TAB_STYLE_DEFAULT = 'glass';
    function currentTabStyle() {
      const v = readPref(PREF_KEYS.themeTabStyle, TAB_STYLE_DEFAULT);
      return TAB_STYLE_KEYS.includes(v) ? v : TAB_STYLE_DEFAULT;
    }
    function syncTabStyle() {
      if (typeof document === 'undefined') return;
      try { document.documentElement.setAttribute(TAB_STYLE_ATTR, currentTabStyle()); } catch { /* ignore */ }
    }
    prefListeners.add(syncTabStyle);

    // ---------- 会话导航箭头（四期 v6） ----------
    // 需求：把宿主「回到底部」∨ 换成一对贴在输入框上方的小箭头，逐条跳到「我发的消息」；
    // 往上到已加载内容顶部时自动触发宿主的「加载更早」，加载完落到新出现的那条用户消息。
    // 宿主 ∨ 是 React 条件渲染（滚到底自动消失）、类名带 CSS Modules 哈希，硬搬 DOM 会闪、
    // 会丢状态机；所以仍是「隐藏宿主 ∨ + 自绘一对按钮 + 自己实现跳转」。
    // 开关关 / 导航条被宿主隐藏时整组撤销，宿主原生 ∨ 自动恢复（降级）。
    const NAV_ARROWS_STYLE_ID = `${NS}-nav-arrows-style`;
    const NAV_ARROWS_ROOT_ID = `${NS}-nav-arrows-root`;
    const NAV_ARROW_SIZE = 22; // 实机反馈：28 仍偏大且顶到右侧栏 → 22，右侧正好留出小间距
    const NAV_ARROW_BASE_SIZE = 28; // 改动前按钮尺寸，用来把箭头组右边缘钉回原位置，保持右侧空白不变
    const NAV_ARROW_GAP = 8; // 按钮组底部离输入框顶部的距离（贴着输入框）
    const NAV_ARROW_INNER_GAP = 8; // 两按钮竖排间距，与静态 CSS 的 gap 一致
    const NAV_TARGET_INSET = 24; // 跳转后目标消息距滚动视口顶部留白
    const NAV_LOAD_TIMEOUT_MS = 8000; // 自动「加载更早」等待上限，超时静默放弃
    // 宿主类名带 CSS Modules 哈希，只认稳定后缀 / data 属性
    const NAV_USER_ROW_SELECTOR = 'div[class*="_userRow"]'; // .Sixlwa_userRow：我发的消息行
    const NAV_LOAD_OLDER_SELECTOR = 'div[class*="_older"] > button'; // .EvIC1a_older：仅 hasMore 时渲染
    const NAV_COMPOSER_SELECTOR = '[data-composer-card]';
    const NAV_COLUMN_SELECTOR = '[data-slot="conversation.chat.flow"]'; // 正文内容列（稳定 data 属性，无哈希）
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
      const totalH = NAV_ARROW_DEFS.length * NAV_ARROW_SIZE
        + (NAV_ARROW_DEFS.length - 1) * NAV_ARROW_INNER_GAP;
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
      if (!readNavArrows()) return 'off';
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
      };
      navArrowsOnScroll = () => {
        // 滚动只影响纵向位置，逐个容器重贴；root 数量等于可见会话数，代价可忽略
        for (const [contentEl, root] of navArrowsRoots) {
          if (root && root.isConnected && root.dataset.on === '1') positionNavArrows(root, contentEl);
        }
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
      navArrowsOnResize = null;
      navArrowsOnScroll = null;
    }

    function syncNavArrows() {
      if (typeof document === 'undefined') return;
      const enabled = readNavArrows();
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
      const css = navArrowsStyleText(enabled);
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
      if (navArrowsOn) navArrowsSig = navArrowsSigText();
    }
    prefListeners.add(syncNavArrows);

    // ---------- 7. 会话内搜索（右上角任务胶囊上方入口：全文匹配 + 计数 + 黄色高亮跳转） ----------
    // 只匹配用户/助手可见消息（data-chat-flow-kind = user / assistant-step），不扫工具调用与思考过程。
    // 高亮画在 body 上的叠加层（Range.getClientRects → 固定定位色块），绝不往正文 React DOM 插节点。
    const CONV_SEARCH_STYLE_ID = `${NS}-conv-search-style`;
    const CONV_SEARCH_INSET = 24; // 跳转后命中行距滚动视口顶部留白（与导航箭头一致）
    const CONV_SEARCH_MAX_PAGES = 60; // 后台「加载更早」最多翻多少页，防超长会话无限翻页
    const CONV_SEARCH_MAX_HL = 1500; // 单次最多生成的高亮匹配，防超长会话把页面拖垮

    // 会话内搜索状态按 sessionId 隔离：每个会话一份 state（含自己的面板/高亮层/输入/命中），
    // 切换会话时只显示当前会话那一份，切回时各自的输入与开关状态都还在。
    function convNewState(sessionId) {
      return {
        sessionId,
        open: false,
        query: '',
        matches: [],
        current: -1,
        loading: false,
        panel: null,
        input: null,
        countEl: null,
        hlLayer: null,
        debounce: 0,
        mo2: 0,
        raf: 0,
        mo: null,
        onScroll: null,
        onResize: null,
      };
    }
    const convSearchStates = new Map(); // sessionId -> state
    let convActiveSessionId = null; // 当前搜索面板归属的会话（异步回调据此防串）
    function convIsActive(st) {
      return !convActiveSessionId || st.sessionId === convActiveSessionId;
    }
    function convStateOf(sessionId) {
      const key = sessionId || '__default__';
      let st = convSearchStates.get(key);
      if (!st) { st = convNewState(key); convSearchStates.set(key, st); }
      return st;
    }

    const CONV_SEARCH_ICON_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5"></path></svg>';
    const CONV_SEARCH_UP_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 15 6-6 6 6"></path></svg>';
    const CONV_SEARCH_DOWN_SVG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"></path></svg>';
    const CONV_SEARCH_CLOSE_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"></path></svg>';

    function convSearchStyleText() {
      return `
.${NS}-conv-search-trigger{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border:none;border-radius:var(--dsw-radius-sm,8px);background:transparent;color:var(--dsw-alias-label-secondary,#c9c9cf);cursor:pointer;transition:background .12s ease,color .12s ease;}
.${NS}-conv-search-trigger:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-conv-search{position:fixed;z-index:1300;display:flex;align-items:center;gap:6px;padding:6px 8px 6px 12px;border-radius:var(--dsw-radius-lg,14px);border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.25));box-sizing:border-box;background:var(--dsw-specific-menu,var(--dsw-alias-bg-elevated,rgba(32,32,36,.72)));backdrop-filter:var(--dsw-menu-backdrop-filter,blur(18px));-webkit-backdrop-filter:var(--dsw-menu-backdrop-filter,blur(18px));box-shadow:var(--dsw-elevation-prominent,0 12px 32px rgba(0,0,0,.28));color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-conv-search[hidden]{display:none;}
.${NS}-conv-search-ico{flex:none;opacity:.65;display:inline-flex;}
.${NS}-conv-search-input{flex:1;min-width:0;border:none;outline:none;background:transparent;color:inherit;font-size:13px;line-height:20px;padding:2px 0;}
.${NS}-conv-search-input::placeholder{color:var(--dsw-alias-label-tertiary,#8e8e94);}
.${NS}-conv-search-count{flex:none;min-width:38px;text-align:center;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary,#8e8e94);font-variant-numeric:tabular-nums;}
.${NS}-conv-search-btn{flex:none;display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;padding:0;border:none;border-radius:var(--dsw-radius-sm,7px);background:transparent;color:var(--dsw-alias-label-secondary,#c9c9cf);cursor:pointer;}
.${NS}-conv-search-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-conv-search-btn[disabled]{opacity:.4;cursor:default;}
.${NS}-conv-search-hl{position:fixed;inset:0;z-index:1290;pointer-events:none;}
.${NS}-conv-search-mark{position:fixed;border-radius:3px;background:rgba(255,205,0,.42);box-shadow:0 0 0 1px rgba(255,205,0,.28);pointer-events:none;}
.${NS}-conv-search-mark-active{background:rgba(255,150,0,.6);box-shadow:0 0 0 1px rgba(255,150,0,.9);}
`;
    }

    function ensureConvSearchStyle() {
      if (typeof document === 'undefined') return;
      let el = document.getElementById(CONV_SEARCH_STYLE_ID);
      if (!el) {
        el = document.createElement('style');
        el.id = CONV_SEARCH_STYLE_ID;
        document.head.appendChild(el);
      }
      const css = convSearchStyleText();
      if (el.textContent !== css) el.textContent = css;
    }

    function convSearchEnabled() {
      return readBoolPref(PREF_KEYS.convSearch, true);
    }

    function convSearchContent() {
      const c = typeof activeChatContent === 'function' ? activeChatContent() : null;
      return c || (typeof document !== 'undefined' ? document.querySelector(CONTENT_ALIGN_SCOPE) : null);
    }

    // 只取用户/助手可见消息：user 与 assistant-step 两类 flowItem；排除 tool-call / turn-process / turn-tail。
    function convMessageNodes(contentEl) {
      const scope = contentEl || (typeof document !== 'undefined' ? document : null);
      if (!scope || typeof scope.querySelectorAll !== 'function') return [];
      return Array.prototype.slice.call(scope.querySelectorAll('div[data-chat-flow-kind]'))
        .filter((n) => {
          const kind = n.getAttribute('data-chat-flow-kind');
          if (kind !== 'user' && kind !== 'assistant-step') return false;
          try {
            const r = n.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
          } catch (_) { return false; }
        });
    }

    // 在文本节点里做大小写不敏感子串匹配；跨元素断开的匹配（极少见）不处理。
    function convCollectMatches(query, contentEl) {
      const q = String(query || '').toLowerCase();
      if (!q) return [];
      const nodes = convMessageNodes(contentEl);
      const out = [];
      for (const node of nodes) {
        if (out.length >= CONV_SEARCH_MAX_HL) break;
        let walker;
        try {
          walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, {
            acceptNode(t) {
              if (!t.nodeValue || !t.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
              const p = t.parentElement;
              if (p && p.closest && p.closest(`.${NS}-conv-search`)) return NodeFilter.FILTER_REJECT;
              return NodeFilter.FILTER_ACCEPT;
            },
          });
        } catch (_) { continue; }
        let t;
        while ((t = walker.nextNode())) {
          const text = t.nodeValue;
          const low = text.toLowerCase();
          let from = 0;
          while (out.length < CONV_SEARCH_MAX_HL) {
            const idx = low.indexOf(q, from);
            if (idx < 0) break;
            try {
              const range = document.createRange();
              range.setStart(t, idx);
              range.setEnd(t, idx + q.length);
              if (range.getClientRects().length > 0) {
                const owner = t.parentElement && t.parentElement.closest ? t.parentElement.closest('[data-chat-flow-kind]') : null;
                out.push({ range, node: t, owner });
              }
            } catch (_) { /* 忽略无效 range */ }
            from = idx + Math.max(1, q.length);
          }
        }
      }
      return out;
    }

    function convSearchEnsureHlLayer(st) {
      if (typeof document === 'undefined') return null;
      let layer = st.hlLayer && st.hlLayer.isConnected ? st.hlLayer : null;
      if (!layer) {
        layer = document.createElement('div');
        layer.className = `${NS}-conv-search-hl`;
        layer.setAttribute('data-conv-search-session', st.sessionId);
        document.body.appendChild(layer);
      }
      st.hlLayer = layer;
      return layer;
    }

    // 从 Range 现算屏幕矩形（滚动/尺寸变化后同一 range 的 rect 会变），重画所有高亮块。
    function convPaintHighlights(st) {
      const layer = convSearchEnsureHlLayer(st);
      if (!layer) return;
      layer.textContent = '';
      if (!st.open || !st.matches.length) { layer.style.display = 'none'; return; }
      layer.style.display = 'block';
      let regionRect = null;
      try { const ce = convSearchContent(); if (ce) regionRect = ce.getBoundingClientRect(); } catch (_) { regionRect = null; }
      const vw = (typeof window !== 'undefined' && Number(window.innerWidth)) || 1280;
      const vh = (typeof window !== 'undefined' && Number(window.innerHeight)) || 800;
      const frag = document.createDocumentFragment();
      st.matches.forEach((m, i) => {
        let rects = [];
        try { rects = Array.prototype.slice.call(m.range.getClientRects()); } catch (_) { rects = []; }
        for (const r of rects) {
          if (!(r.width > 0) || !(r.height > 0)) continue;
          // 只画视口内、且在会话正文列内的命中块（离屏/别的区域的命中不铺 fixed 节点，省性能也免误画）
          if (r.bottom < 0 || r.top > vh) continue;
          if (regionRect && (r.right < regionRect.left - 2 || r.left > regionRect.right + 2)) continue;
          if (r.right < 0 || r.left > vw) continue;
          // 命中块中心点若已不在该消息元素内（被折叠/虚拟化隐藏的重复节点常常仍报正尺寸 rect），
          // 说明这段文字此刻并未真正绘制在屏幕上，不画「幽灵高亮」。
          const cx = r.left + r.width / 2;
          const cy = r.top + r.height / 2;
          let topEl = null;
          try { topEl = document.elementFromPoint(cx, cy); } catch (_) { topEl = null; }
          if (m.owner && topEl && !(m.owner === topEl || m.owner.contains(topEl))) continue;
          const d = document.createElement('div');
          d.className = `${NS}-conv-search-mark` + (i === st.current ? ` ${NS}-conv-search-mark-active` : '');
          d.style.left = `${Math.round(r.left)}px`;
          d.style.top = `${Math.round(r.top)}px`;
          d.style.width = `${Math.round(r.width)}px`;
          d.style.height = `${Math.round(r.height)}px`;
          frag.appendChild(d);
        }
      });
      layer.appendChild(frag);
    }

    function convUpdateCount(st) {
      if (!st.countEl) return;
      if (st.loading) { st.countEl.textContent = t('convSearch.loading'); return; }
      if (!st.query) { st.countEl.textContent = ''; return; }
      if (!st.matches.length) { st.countEl.textContent = t('convSearch.empty'); return; }
      st.countEl.textContent = t('convSearch.count')
        .replace('{i}', String(st.current + 1))
        .replace('{n}', String(st.matches.length));
    }

    function convScrollToMatch(st, i, instant) {
      const m = st.matches[i];
      if (!m) return;
      const contentEl = convSearchContent();
      const scroller = typeof navScroller === 'function' ? navScroller(contentEl) : null;
      if (scroller) {
        let rect = null;
        try { rect = m.range.getClientRects()[0] || null; } catch (_) { rect = null; }
        if (rect) {
          if (typeof navReaderIntent === 'function') navReaderIntent(scroller);
          const sc = scroller.getBoundingClientRect();
          const max = Math.max(0, (Number(scroller.scrollHeight) || 0) - (Number(scroller.clientHeight) || 0));
          const want = Math.min(max, Math.max(0, (Number(scroller.scrollTop) || 0) + (rect.top - sc.top) - CONV_SEARCH_INSET));
          try {
            if (typeof scroller.scrollTo === 'function') scroller.scrollTo({ top: want, behavior: instant ? 'auto' : 'smooth' });
            else scroller.scrollTop = want;
          } catch (_) { scroller.scrollTop = want; }
        }
      }
      convPaintHighlights(st);
    }

    function convGoto(st, i) {
      const n = st.matches.length;
      if (!n) return;
      st.current = ((i % n) + n) % n;
      convUpdateCount(st);
      convScrollToMatch(st, st.current, false);
    }

    function convStep(st, dir) {
      if (!st.matches.length) return;
      convGoto(st, st.current + dir);
    }

    // 后台把「加载更早」翻到底，让计数尽量覆盖整段会话（对应方案 A 的「到顶自动加载更早」）。
    async function convLoadAllEarlier() {
      const contentEl = convSearchContent();
      const scroller = typeof navScroller === 'function' ? navScroller(contentEl) : null;
      let guard = 0;
      while (guard < CONV_SEARCH_MAX_PAGES) {
        const btn = typeof navLoadButton === 'function' ? navLoadButton(scroller, contentEl || document) : null;
        if (!btn || btn.disabled) break;
        guard += 1;
        // eslint-disable-next-line no-await-in-loop
        await new Promise((resolve) => {
          let done = false;
          let mo = null;
          const finish = () => {
            if (done) return;
            done = true;
            try { if (mo) mo.disconnect(); } catch (_) { /* 忽略 */ }
            resolve();
          };
          try {
            mo = new MutationObserver(() => setTimeout(finish, 90));
            mo.observe(contentEl || document.body, { childList: true, subtree: true });
          } catch (_) { /* 忽略 */ }
          const timer = setTimeout(finish, 6000);
          try { btn.click(); } catch (_) { clearTimeout(timer); finish(); }
        });
      }
      return guard;
    }

    function convRunQuery(st, query) {
      if (!convIsActive(st)) return; // 切走会话后，旧会话的异步重扫不得用当前可见会话内容
      st.query = String(query || '').trim();
      if (!st.query) {
        st.matches = [];
        st.current = -1;
        convUpdateCount(st);
        convPaintHighlights(st);
        return;
      }
      const contentEl = convSearchContent();
      st.matches = convCollectMatches(st.query, contentEl);
      st.current = st.matches.length ? 0 : -1;
      convUpdateCount(st);
      if (st.current >= 0) convScrollToMatch(st, st.current, true);
      convPaintHighlights(st);
      // 若还有更早历史，后台加载完再补扫，避免只搜到「已加载部分」的计数偏差
      const scroller = typeof navScroller === 'function' ? navScroller(contentEl) : null;
      const btn = typeof navLoadButton === 'function' ? navLoadButton(scroller, contentEl || document) : null;
      if (btn && !btn.disabled && !st.loading) {
        st.loading = true;
        convUpdateCount(st);
        const myQuery = st.query;
        convLoadAllEarlier().then(() => {
          if (!convIsActive(st) || !st.open || st.query !== myQuery) { st.loading = false; return; }
          st.matches = convCollectMatches(st.query, convSearchContent());
          if (st.current < 0 || st.current >= st.matches.length) st.current = st.matches.length ? 0 : -1;
          st.loading = false;
          convUpdateCount(st);
          if (st.current >= 0) convScrollToMatch(st, st.current, true);
          convPaintHighlights(st);
        });
      }
    }

    function convScheduleQuery(st) {
      if (st.debounce) clearTimeout(st.debounce);
      st.debounce = setTimeout(() => {
        st.debounce = 0;
        convRunQuery(st, st.input ? st.input.value : '');
      }, 160);
    }

    function convPositionPanel(st) {
      if (!st.panel) return;
      const vw = (typeof window !== 'undefined' && Number(window.innerWidth)) || 1280;
      const header = document.querySelector('header[data-window-drag]');
      let top = 84;
      let right = 24;
      if (header && typeof header.getBoundingClientRect === 'function') {
        const r = header.getBoundingClientRect();
        top = Math.round(r.bottom + 8);
        right = Math.max(12, Math.round(vw - r.right) + 24);
      }
      st.panel.style.top = `${top}px`;
      st.panel.style.right = `${right}px`;
      st.panel.style.width = `${Math.max(240, Math.min(320, vw - 64))}px`;
    }

    function convBuildPanel(st) {
      const panel = document.createElement('div');
      panel.className = `${NS}-conv-search`;
      panel.setAttribute('role', 'search');
      panel.hidden = true;
      const ico = document.createElement('span');
      ico.className = `${NS}-conv-search-ico`;
      ico.innerHTML = CONV_SEARCH_ICON_SVG;
      const input = document.createElement('input');
      input.className = `${NS}-conv-search-input`;
      input.type = 'text';
      input.setAttribute('autocomplete', 'off');
      input.setAttribute('spellcheck', 'false');
      input.placeholder = t('convSearch.placeholder');
      const count = document.createElement('span');
      count.className = `${NS}-conv-search-count`;
      const mkBtn = (act, svg, label) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `${NS}-conv-search-btn`;
        b.dataset.act = act;
        b.setAttribute('aria-label', label);
        b.title = label;
        b.innerHTML = svg;
        return b;
      };
      const prev = mkBtn('prev', CONV_SEARCH_UP_SVG, t('convSearch.prev'));
      const next = mkBtn('next', CONV_SEARCH_DOWN_SVG, t('convSearch.next'));
      const close = mkBtn('close', CONV_SEARCH_CLOSE_SVG, t('convSearch.close'));
      panel.appendChild(ico);
      panel.appendChild(input);
      panel.appendChild(count);
      panel.appendChild(prev);
      panel.appendChild(next);
      panel.appendChild(close);
      panel.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { e.preventDefault(); convCloseSearch(st); }
        else if (e.key === 'Enter') { e.preventDefault(); convStep(st, e.shiftKey ? -1 : 1); }
      });
      input.addEventListener('input', () => convScheduleQuery(st));
      panel.addEventListener('click', (e) => {
        const b = e.target && e.target.closest ? e.target.closest(`.${NS}-conv-search-btn`) : null;
        if (!b) return;
        const act = b.dataset.act;
        if (act === 'prev') convStep(st, -1);
        else if (act === 'next') convStep(st, 1);
        else if (act === 'close') convCloseSearch(st);
      });
      st.panel = panel;
      st.input = input;
      st.countEl = count;
      document.body.appendChild(panel);
      return panel;
    }

    function convOnScroll(st) {
      if (!convIsActive(st) || !st.open || !st.matches.length) return;
      if (st.raf) return;
      const raf = typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame : (fn) => setTimeout(fn, 16);
      st.raf = raf(() => { st.raf = 0; convPaintHighlights(st); });
    }

    function convOnResize(st) {
      if (!convIsActive(st) || !st.open) return;
      convPositionPanel(st);
      convPaintHighlights(st);
    }

    function convOnMutate(st) {
      if (!convIsActive(st) || !st.open || !st.query) return;
      if (st.mo2) clearTimeout(st.mo2);
      st.mo2 = setTimeout(() => {
        st.mo2 = 0;
        if (!st.open || !st.query) return;
        st.matches = convCollectMatches(st.query, convSearchContent());
        if (st.current >= st.matches.length) st.current = st.matches.length ? st.matches.length - 1 : -1;
        convUpdateCount(st);
        convPaintHighlights(st);
      }, 250);
    }

    function convOpenSearch(sessionId) {
      if (!convSearchEnabled()) return;
      const st = convStateOf(sessionId);
      convActiveSessionId = st.sessionId;
      // 同一时刻只允许一个会话的面板可见：先把别的会话收起
      convSearchStates.forEach((other) => {
        if (other === st) return;
        if (other.panel) other.panel.hidden = true;
        if (other.hlLayer) other.hlLayer.style.display = 'none';
      });
      ensureConvSearchStyle();
      if (!st.panel || !st.panel.isConnected) convBuildPanel(st);
      st.open = true;
      st.panel.hidden = false;
      convPositionPanel(st);
      convSearchEnsureHlLayer(st);
      st.matches = [];
      st.current = -1;
      st.loading = false;
      st.query = '';
      if (st.input) st.input.value = '';
      convUpdateCount(st);
      convPaintHighlights(st);
      if (st.input) {
        try { st.input.focus({ preventScroll: true }); } catch (_) { try { st.input.focus(); } catch (__) { /* 忽略 */ } }
      }
      st.onScroll = () => convOnScroll(st);
      st.onResize = () => convOnResize(st);
      if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('scroll', st.onScroll, true);
        window.addEventListener('resize', st.onResize);
      }
      const ce = convSearchContent();
      if (ce && typeof MutationObserver !== 'undefined') {
        st.mo = new MutationObserver(() => convOnMutate(st));
        try { st.mo.observe(ce, { childList: true, subtree: true }); } catch (_) { /* 忽略 */ }
      }
    }

    function convCloseSearch(st) {
      st.open = false;
      if (convActiveSessionId === st.sessionId) convActiveSessionId = null;
      if (st.debounce) { clearTimeout(st.debounce); st.debounce = 0; }
      if (st.mo2) { clearTimeout(st.mo2); st.mo2 = 0; }
      if (st.panel) st.panel.hidden = true;
      if (st.hlLayer) { st.hlLayer.textContent = ''; st.hlLayer.style.display = 'none'; }
      if (st.mo) { try { st.mo.disconnect(); } catch (_) { /* 忽略 */ } st.mo = null; }
      if (typeof window !== 'undefined' && window.removeEventListener && st.onScroll) {
        window.removeEventListener('scroll', st.onScroll, true);
        window.removeEventListener('resize', st.onResize);
      }
      st.onScroll = null;
      st.onResize = null;
      st.matches = [];
      st.current = -1;
      st.query = '';
      st.loading = false;
    }

    function convToggleSearch(sessionId) {
      const st = convStateOf(sessionId);
      if (st.open) convCloseSearch(st); else convOpenSearch(sessionId);
    }

    // 标题栏右上角（任务胶囊上方）的搜索图标；关闭功能时 render null。
    function ConvSearchButton({ sessionId } = {}) {
      const enabled = usePref(PREF_KEYS.convSearch, true);
      if (!enabled) return null;
      return h(
        'button',
        {
          type: 'button',
          className: `${NS}-conv-search-trigger`,
          'data-convsearch-btn': '1',
          'aria-label': t('convSearch.open'),
          title: t('convSearch.open'),
          onClick: () => convOpenSearch(sessionId),
        },
        h(IconSearch, { size: 16 }),
      );
    }
    // 关闭功能时把已打开的浮层一起收起
    prefListeners.add((key) => {
      if (key && key !== PREF_KEYS.convSearch) return;
      if (!convSearchEnabled()) convSearchStates.forEach((st) => { if (st.open) convCloseSearch(st); });
    });

    // 会话切换隔离：只显示当前会话的搜索面板，其余会话的面板/高亮收起；
    // 切回时按该会话自己保存的 query 重扫当前可见会话内容，输入与开关状态都保留。
    function convSyncOnSessionChange() {
      if (typeof document === 'undefined') return;
      const active = viewSessionStore.value || null;
      convActiveSessionId = active || '__default__';
      convSearchStates.forEach((st) => {
        if (!st.panel) return;
        const show = !!active && st.open && st.sessionId === active;
        st.panel.hidden = !show;
        if (st.hlLayer) st.hlLayer.style.display = show && st.matches.length ? 'block' : 'none';
      });
      const cur = active ? convStateOf(active) : null;
      if (cur && cur.open && cur.panel) {
        convPositionPanel(cur);
        if (cur.query) convRunQuery(cur, cur.query);
        else convPaintHighlights(cur);
      }
    }
    // 会话切换订阅在 registerSlots(ctx, ...) 内注册（那里才有 ctx）；见 conv-search slot 之后。
    // 首屏就把样式注入 head：否则图标在「第一次点开前」是浏览器默认按钮样式（带方框，很丑），
    // 点开时才 ensureConvSearchStyle 才变正常——正是用户反馈的「默认下好丑，点击后正常」。
    ensureConvSearchStyle();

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

    /** 官方 list/inline slot（sidebar.session.row.trailing）：原先在时间右侧画一枚彩色水滴标记。
     *  2026-11-19 用户改回「整行铺色」：底色改由 syncSidebarTint 直接铺到宿主行（见 -tinted-row/-glass-row），
     *  静止水滴不再常显（悬停仍可点取色，由 SidebarTintHoverDroplet 负责），故此处返回 null。 */
    function SidebarTintMarker({ sessionId }) {
      usePref(PREF_KEYS.sessionTint, true);
      usePref(PREF_KEYS.tintMap, {});
      return null;
    }

    /** 徽标的可读文案。count 含主会话本身（= 1 + 被并排会话数）。 */
    function mirrorBadgeLabel(count) {
      return t('mirror.badge.title').replace('{n}', String(count));
    }

    /** 「双列 + 数量」徽标（React hyperscript 版）：左侧栏行尾、会话下拉行内共用同一枚。 */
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

    /** 同一枚徽标（原生 DOM 版）：收起态悬浮浮层（纯 DOM 拼）复用。 */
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

    /** 会话并排索引（按全部已保存布局，与左栏 computeMirroredSessionIds 同源）：
     *  hidden = 被并排出去的子会话 id（菜单/浮层里要藏掉这些行）；
     *  counts = 主会话 id → 其名下被并排的子会话集合（主会话行据此画「双列+数量」徽标）。
     *  数据源 sidebarRight.openTabs 是跨会话的 tab 元数据清单，含未挂载的已保存布局。 */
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

    /** 官方 list/inline slot（sidebar.session.row.trailing）：这行主会话还在并排展示时，
     *  画一枚「双列」小图标 + 数量。纯展示，不可点；数量 = 主会话自己 + 被并排会话数（按会话去重），
     *  即「当前一共并排展示着几个会话」。 */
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

    /** 官方 list/inline slot（sidebar.session.row.leading）：主会话行自身空闲、但它名下并排组里
     *  任一会话正在运行 → 行首画一枚转圈，与自身 running 时的宿主指示视觉一致。
     *  自身若已有状态（running / warning / done）则由宿主自己渲染，这里不重复叠加。 */
    function SidebarGroupRunning({ sessionId, sidebarRight, uiSession }) {
      const live = useSourceSnapshot(sidebarRight && sidebarRight.openTabs);
      const statusMap = useSourceSnapshot(uiSession && uiSession.sessionStatus);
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
      return h('div', { className: `${NS}-mirror-tab`, [`data-${NS}-mirror-tab`]: '' },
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
    // 我们自己写布局时置一个静默窗，期间窗格宽度变化不当作「用户手动拖动」。
    let mirrorApplyingUntil = 0;

    function markMirrorApplying(ms = 700) { mirrorApplyingUntil = Date.now() + ms; }

    // 首帧就藏住「本应收起」的左栏，等复原完再露出，避免刷新时先展开再收起。
    let sidebarBootRelease = null;

    /** 如果记着「左栏收起」，在首帧给 <html> 加一个类把左栏直接隐身 + 关掉过渡，
     *  等复原逻辑跑完再摘掉；返回释放函数。未记「收起」时什么都不做。 */
    function beginSidebarBootGuard() {
      let collapsed = false;
      try { collapsed = readBoolPref(SIDEBAR_COLLAPSED_KEY, false) === true; } catch { collapsed = false; }
      if (!collapsed || typeof document === 'undefined') return () => {};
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
        if (available > 360 && panels && typeof panels.setRightbar === 'function') {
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
      const restore = () => {
        if (restored) return;
        if (readBoolPref(SIDEBAR_COLLAPSED_KEY, false) !== true) { restored = true; releaseBoot(); return; }
        let width = 0;
        try {
          const col = document.querySelector('[class*="sidebarCol"]');
          width = col ? col.getBoundingClientRect().width : 0;
        } catch { /* 忽略 */ }
        if (width > 0) {
          if (layout && typeof layout.toggleSidebar === 'function') {
            try { layout.toggleSidebar(); } catch { /* 忽略 */ }
          }
          restored = true;
          // 复原完成再放掉「首帧隐身」，用户看不到展开的中间态。
          requestAnimationFrame(() => requestAnimationFrame(releaseBoot));
        }
      };
      // 尽快跑（0/40/120/400/900ms）：越早复原，越不会露展开的左栏。
      const restoreTimers = [
        setTimeout(restore, 0),
        setTimeout(restore, 40),
        setTimeout(restore, 120),
        setTimeout(restore, 400),
        setTimeout(() => { restore(); restored = true; releaseBoot(); }, 900),
      ];
      let lastWidth = -1;
      let saveTimer = null;
      let lastApply = 0;
      const measure = () => {
        let col = null;
        try { col = document.querySelector('[class*="sidebarCol"]'); } catch { /* 忽略 */ }
        if (!col) return;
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
          // 启动后 2s 内不写：等「复原」跑完再记，免得把默认展开写成用户的意图。
          if (Date.now() - bootAt < 2000) return;
          writePref(SIDEBAR_COLLAPSED_KEY, width < 60);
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
        clearTimeout(lateTimer);
        clearInterval(pollTimer);
        try { window.removeEventListener('resize', onResize); } catch { /* 忽略 */ }
        if (saveTimer) clearTimeout(saveTimer);
        if (ro) { try { ro.disconnect(); } catch { /* 忽略 */ } }
        releaseBoot();
      };
    }

    /** 找到某个 tab 现在在哪个停靠窗格。 */
    function paneOfTab(layout, tabId) {
      const nodes = layout && layout.nodes;
      if (!nodes) return null;
      for (const id in nodes) {
        const node = nodes[id];
        if (node && node.kind === 'pane' && node.host === 'dock' && node.tabs && node.tabs.indexOf(tabId) >= 0) return id;
      }
      return null;
    }

    /** 把刚开进目标列的 tab 挪到目标列的某一侧（宿主原生 dropTab(zone='left'|'right')
     *  会生成 direction:"before"/"after" 的分栏），也就是「插在那个会话前面/后面」。
     *  宿主布局提交是异步的，所以短轮询等 tab 出现，最多 600ms。 */
    function splitTabAside(sidebarRight, address, targetPaneId, side) {
      const zone = side === 'left' ? 'left' : 'right';
      const deadline = Date.now() + 600;
      const attempt = () => {
        let screen;
        try { screen = sidebarRight.screen ? sidebarRight.screen() : null; } catch { return; }
        const mainId = screen && screen.sessionId;
        const lay = screen && screen.surface && screen.surface.layout;
        if (!mainId || !lay) { retry(); return; }
        const tabs = lay.tabs || {};
        let tabId = null;
        for (const id in tabs) {
          const tab = tabs[id];
          if (tab && tab.kind === MIRROR_KIND && tab.contentId === address) { tabId = id; break; }
        }
        if (!tabId) { retry(); return; }
        // 已经在别的列打开了：不去抢，保持原位置。
        if (paneOfTab(lay, tabId) !== targetPaneId) return;
        if (visibleDockPaneIds().length >= 2) return;
        let actions = null;
        try { actions = sidebarRight.actionsFor ? sidebarRight.actionsFor(mainId) : null; } catch { actions = null; }
        if (!actions || typeof actions.dropTab !== 'function') return;
        // bound actions 保留 (sessionId, ...) 首参：dropTab(d, sessionId, tabId, paneId, zone)
        try { actions.dropTab(mainId, tabId, targetPaneId, zone); } catch { /* 忽略 */ }
      };
      const retry = () => { if (Date.now() < deadline) setTimeout(attempt, 60); };
      attempt();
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
      if (targetPaneId && panes.indexOf(targetPaneId) >= 0) {
        if (docked < 2) {
          // 放得下：先开进目标列的页签，再挪到它的左/右侧 → 新列就插在那个会话前面/后面。
          sidebarRight.openResource(address, { kind: MIRROR_KIND, paneId: targetPaneId, replaceTab: false });
          splitTabAside(sidebarRight, address, targetPaneId, side === 'left' ? 'left' : 'right');
        } else {
          // 已经两列到底：并进「拖到的那一列」的页签（一次显示一个）。
          sidebarRight.openResource(address, { kind: MIRROR_KIND, paneId: targetPaneId, replaceTab: false });
        }
      } else if (docked === 0) {
        // 右栏还是空的：直接开第一列。
        sidebarRight.openResource(address, { kind: MIRROR_KIND, preferNewPane: true, replaceTab: false });
      } else {
        // 丢在空白处但已有列：先开成最后一列的页签，再靠 dropTab 分出一列到它右边。
        const anchor = panes[panes.length - 1];
        sidebarRight.openResource(address, { kind: MIRROR_KIND, paneId: anchor, replaceTab: false });
        splitTabAside(sidebarRight, address, anchor, 'right');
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
        } else if (s.side === 'left') {
          width = Math.round(rect.width / 2);
          left = Math.round(rect.left);
        } else {
          width = Math.round(rect.width / 2);
          left = Math.round(rect.left + rect.width / 2);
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
          return { paneId: pane.getAttribute('data-dockkit-pane') || null, side, rect: r };
        }
        const panes = panesNow();
        if (panes.length >= 1) {
          const rects = panes.map((p) => ({ id: p.getAttribute('data-dockkit-pane') || null, r: p.getBoundingClientRect() }));
          const first = rects[0];
          if (x <= first.r.left) return { paneId: first.id, side: 'left', rect: first.r };
          const last = rects[rects.length - 1];
          if (x >= last.r.right) return { paneId: last.id, side: 'right', rect: last.r };
          for (const item of rects) { if (x < item.r.left) return { paneId: item.id, side: 'left', rect: item.r }; }
          return { paneId: last.id, side: 'right', rect: last.r };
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
/* ===== 会话标签页导航 ===== */
header.${NS}-compact .wSkVaW_crumbs{display:none!important;}
header.${NS}-compact [class*="crumbCurrent"]{display:none!important;}
header.${NS}-tabbar-on .${NS}-titlebar-running{display:none!important;}
header.${NS}-tabbar-on .wSkVaW_crumbs{display:none!important;}
header.${NS}-tabbar-on [class*="crumbCurrent"]{display:none!important;}
/* 单行标题栏里「对话/上下文」那一行去掉底部分隔线，样式对齐右侧栏头部（用户 2026-11-15 需求） */
header.${NS}-onerow{border-bottom:none!important;}
.${NS}-tabbar-host{flex:0 0 auto;width:100%;min-width:0;z-index:3;}
/* 并行会话：全宽合并页签条（跨主区+所有并排列，置顶第一行） */
/* 高度与「非 unified 自然文档流」的标签条严格一致(=25px：min-height24+1px 底边)，
   切换有/无右栏的会话时标签条与下方内容不再上下弹跳(用户 2026-11-15 反馈)。
   2026-11-15 标签条密度收紧：标签高 32→24px、整条 33→25px(用户要求减少空间占用)。 */
.${NS}-tabbar-host.${NS}-tabbar-unified{position:absolute;top:0;z-index:40;width:auto;min-width:0;height:var(--dsk-tabs-h,25px);box-sizing:border-box;border-bottom:1px solid transparent;background:transparent;}
.${NS}-tabbar-host.${NS}-tabbar-unified .${NS}-tabbar{height:var(--dsk-tabs-h,25px);min-height:var(--dsk-tabs-h,25px);}
.${NS}-unified [class*="centerCol"]{padding-top:var(--dsk-tabs-h,25px)!important;box-sizing:border-box;}
.${NS}-unified [data-dockkit-pane]{padding-top:var(--dsk-tabs-h,25px)!important;box-sizing:border-box;}
/* 页签条改透明后：宿主给「第一个停靠列」的 pane 挂的 border-left(.5px solid --dsw-alias-border-l4) 从 y=0 全高画起，会钻进透明页签条顶部 25px 露一小截线。把它清成透明，改用背景线「从页签条下沿(y=25px)开始画到栏底」，下方分隔线照旧、顶端不再有线（单栏/不分栏时此选择器无匹配，零影响）。 */
html:root [data-dockkit-host="dock"][data-dockkit-column="0"] > [data-dockkit-pane]{border-left-color:transparent!important;background-image:linear-gradient(var(--dsw-alias-border-l4,rgba(0,0,0,.16)),var(--dsw-alias-border-l4,rgba(0,0,0,.16)))!important;background-size:1px 100%!important;background-origin:border-box!important;background-clip:border-box!important;background-position:0 var(--dsk-tabs-h,25px)!important;background-repeat:no-repeat!important;}
.${NS}-tabbar-tab.${NS}-tabbar-tab-mirror::before{content:'';position:absolute;left:2px;top:5px;bottom:5px;width:2px;border-radius:2px;background:var(--dsw-alias-brand-primary,#5b8cff);opacity:.5;}
.${NS}-tabbar-tab.${NS}-tabbar-tab-mirror .${NS}-tabbar-tab-ic{background:color-mix(in srgb,var(--dsw-alias-brand-primary,#5b8cff) 20%,transparent);color:var(--dsw-alias-brand-primary,#5b8cff);}
.${NS}-tabbar{display:flex;align-items:stretch;gap:0;padding:0 3px;min-height:24px;box-sizing:border-box;background:transparent;border-bottom:1px solid transparent;}
.${NS}-tabbar-scroll{position:relative;display:flex;align-items:stretch;gap:0;flex:1 1 auto;min-width:0;overflow-x:hidden;overflow-y:hidden;scrollbar-width:thin;}
.${NS}-tabbar-scroll::-webkit-scrollbar{height:4px;}
.${NS}-tabbar-scroll::-webkit-scrollbar-thumb{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.3));border-radius:2px;}
/* 压缩模式：隐藏宿主第二行（视图切换 对话/上下文 + 任务胶囊），标题区只留一行 */
header.${NS}-compact div[class*="_tabs"]{display:none !important;}
header.${NS}-compact{height:auto !important;min-height:0 !important;grid-template-rows:auto !important;padding-top:6px !important;padding-bottom:6px !important;row-gap:0 !important;}
/* ===== 标题栏单行（方案A）：标题行 + 视图切换行压平为同一行 =====
   仅当 tabBar 开 + 会话页 + 单行开关开时，HeaderExtras 给 header 打 .NS-onerow。
   展开态：_titleRow 与 _tabs 都 display:contents，子项按 order 排成（用户 2026-11-14 定）：
   [视图切换 对话/上下文/⋯][⚙收纳框里的功能 创造模式/后台任务…] …… [胶囊][搜索/更多/右栏]。
   即「视图优先」；清单胶囊落在右栏按钮组左侧（不贴⚙）。空间不足：JS 追加
   .NS-onerow-collapsed → 隐藏 _tabs 行，并把次要项收进 ... 菜单。 */
header.${NS}-onerow{display:flex !important;align-items:center !important;flex-wrap:nowrap !important;height:auto !important;min-height:0 !important;grid-template-rows:auto !important;padding-top:6px !important;padding-bottom:6px !important;row-gap:0 !important;column-gap:8px !important;overflow:visible !important;}
header.${NS}-onerow div[class*="headerLeading"]{order:0;flex:0 0 auto;}
header.${NS}-onerow > div:not([class*="headerLeading"]):not(.${NS}-capsule-box){display:contents !important;}
/* 宿主把标题+动作包在 _titleCluster(flex:1) 里，必须一并 contents 化，否则它会撑宽把视图顶到右侧 */
header.${NS}-onerow div[class*="_titleRow"],
header.${NS}-onerow div[class*="_titleCluster"]{display:contents !important;}
/* 视图切换行(_tabs)保留为真实盒子：宿主用 row.clientWidth 换算能显示几个视图
   (floor((clientWidth-48)/120))，display:contents 会让它宽度=0 → 只显示「对话」、
   把「上下文」等挤进 ⋯。宽度由 compute() 按「实际注册视图数 × 120 + 48」动态写入
   inline min-width（视图数是运行时可变的，不能写死）；这里的 288 只是首帧兜底。 */
/* gap 用 27px：宿主 _viewTabs 内部标签间距是 32px，标签两侧各有约 5px 内距，
   故 ⋯ 距上一个标签文字的视觉间距 ≈ gap+5；27+5≈32px，与「对话/上下文」间距一致。
   （min-width 留下的空白由 compute() 里的 marginRight 负值收掉，见 dsh-cockpit-onerow 逻辑） */
header.${NS}-onerow div[class*="_tabs"]{display:flex !important;flex:0 0 auto !important;width:auto !important;min-width:288px;align-items:center;gap:27px;order:1;margin-top:0 !important;padding-left:0 !important;flex-wrap:nowrap !important;}
/* 单行视图行 _tabs 用负 margin-right 收掉 min-width 空白，其物理盒子(z-index:1)会越过自身内容、
   盖住紧随其后的 headerActions 按钮（收纳⚙/搜索/更多/右栏）→ 点击被 tabs 吃掉、点不动。
   只在本插件 onerow 作用域把这些交互按钮抬到 tabs 之上，不动宿主全局选择器。 */
header.${NS}-onerow .${NS}-extras-btn,
header.${NS}-onerow [aria-label="Search in conversation"],
header.${NS}-onerow [aria-label="More actions"],
header.${NS}-onerow [aria-label="Open right sidebar"],
header.${NS}-onerow [aria-label="More conversation views"],
/* 宿主 job-list 的后台任务胶囊也在同一槽、同被 tabs 盒盖住左半 → 一并抬起来 */
header.${NS}-onerow [data-slot="conversation.session.header.actions"] button{position:relative !important;z-index:5 !important;}
header.${NS}-onerow nav[class*="_crumbs"],
header.${NS}-onerow [class*="crumbCurrent"]{display:none !important;}
header.${NS}-onerow div[class*="_viewTabs"]{order:1;flex:0 0 auto;min-width:0;}
header.${NS}-onerow span[class*="_viewsMoreAnchor"],
header.${NS}-onerow span[class*="_viewsMore"]{order:2;flex:0 0 auto;}
header.${NS}-onerow div[class*="_headerActions"]{order:3;flex:0 0 auto;display:flex;align-items:center;gap:6px;min-width:0;}
/* 「收纳（收起这些项）」滑块图标要钉在左侧动作组的最后（后台任务之后），
   宿主/其它插件插进来的后台任务 div 默认 order:0，故给收纳一个更大 order 把它排到末尾。 */
header.${NS}-onerow div[class*="_headerActions"] .${NS}-extras{order:9;}
header.${NS}-onerow div[class*="_headerUtilities"]{order:5;flex:0 0 auto;margin-left:auto;}
header.${NS}-onerow div[class*="_headerCorner"]{order:6;flex:0 0 auto;}
/* 右栏三个图标按钮（会话内搜索 / More actions / 右栏开关）间距统一为 8px：utilities 内 gap 默认即 8px；headerCorner 原生 margin-left:8px 再叠加 header column-gap:8px 会变成 16px，这里把该 margin 归零，让 More↔右栏也变成 8px。:has 限定只在本插件搜索按钮存在时生效。 */
header.${NS}-onerow:has(.${NS}-conv-search-trigger) div[class*="_headerCorner"]{margin-left:0;}
/* 清单胶囊：落在右栏按钮组左侧（order4，紧贴 utilities 之前）。
   无胶囊时由 utilities 的 margin-left:auto 顶开；有胶囊时把 auto 交给胶囊，让胶囊+右栏整体靠右。 */
header.${NS}-onerow div.${NS}-capsule-box{order:4;flex:0 0 auto;margin-left:0 !important;}
header.${NS}-onerow:has(div.${NS}-capsule-box) div[class*="_headerUtilities"]{margin-left:0 !important;}
header.${NS}-onerow:has(div.${NS}-capsule-box) div.${NS}-capsule-box{margin-left:auto !important;}
header.${NS}-onerow.${NS}-onerow-collapsed div[class*="_tabs"]{display:none !important;}
.${NS}-tabmenu-backdrop{position:fixed;inset:0;z-index:${OVERLAY_TOP_Z - 10};background:transparent;}
.${NS}-tabbar-tab{display:inline-flex;align-items:center;gap:3px;flex:0 1 auto;min-width:var(--${NS}-tab-min-w,76px);max-width:148px;height:24px;padding:0 2px 0 5px;box-sizing:border-box;border:none;border-right:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.14));border-radius:0;color:var(--dsw-alias-label-primary,currentColor);cursor:pointer;user-select:none;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:1;position:relative;transition:background .12s ease,color .12s ease;}
.${NS}-tabbar-tab:hover{background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,currentColor 8%,transparent));}
/* 激活页签 = 凸起玻璃（用户 2026-11-18 定 A1）：顶部两角圆角、两侧竖线延伸到底渐隐消失、无底边、底部 mask 融进内容背景，顶部为品牌色向下渐隐的极窄高光（不是硬 1px 线）。
   颜色全走 token：玻璃底/侧线用 label-primary 派生(深浅主题自动翻转)，顶线用 brand-primary。侧线用双层 1px background-image 渐变，不占用 ::before/::after（避免与 mirror 指示条冲突）。 */
.${NS}-tabbar-tab.is-active{background-color:color-mix(in srgb,var(--dsw-alias-label-primary,#fff) 5%,transparent);background-image:linear-gradient(to bottom,var(--dsw-alias-brand-primary,#5b8cff) 0%,color-mix(in srgb,var(--dsw-alias-brand-primary,#5b8cff) 62%,transparent) 1.5px,transparent 7px),linear-gradient(to bottom,color-mix(in srgb,var(--dsw-alias-label-primary,#fff) 45%,transparent) 0%,transparent 75%),linear-gradient(to bottom,color-mix(in srgb,var(--dsw-alias-label-primary,#fff) 45%,transparent) 0%,transparent 75%);background-size:100% 7px,1px 100%,1px 100%;background-position:center top,left top,right top;background-repeat:no-repeat;background-origin:border-box;background-clip:border-box;backdrop-filter:blur(20px) saturate(1.6);-webkit-backdrop-filter:blur(20px) saturate(1.6);border-right-color:transparent;border-radius:9px 9px 0 0;color:var(--dsw-alias-label-primary,currentColor);font-weight:500;-webkit-mask-image:linear-gradient(to bottom,#000 0,#000 86%,transparent 100%);mask-image:linear-gradient(to bottom,#000 0,#000 86%,transparent 100%);}
.${NS}-tabbar-tab-dot{width:7px;height:7px;flex:none;border-radius:50%;background:var(--dsw-alias-state-business-primary,#5b8cff);opacity:.9;}
.${NS}-tabbar-tab-title{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:118px;}
.${NS}-tabbar-tab-ic{width:15px;height:15px;flex:none;display:inline-flex;align-items:center;justify-content:center;border-radius:3px;font-size:10px;font-weight:700;line-height:1;color:var(--tbi,#5b8def);background:color-mix(in srgb,var(--tbi,#5b8def) 16%,transparent);}
.${NS}-tabbar-tab-status{width:7px;height:7px;flex:none;border-radius:50%;margin-right:1px;background:var(--dsw-alias-state-business-primary,#5b8cff);}
.${NS}-tabbar-tab-status.is-warning{background:var(--dsw-alias-state-warning-primary,#e0a020);}
.${NS}-tabbar-tab-status.is-done{background:var(--dsw-alias-state-success-primary,#2fa84f);}
.${NS}-tabbar-tab-spin{flex:none;width:11px;height:11px;margin-right:1px;color:var(--dsw-alias-brand-primary,#5b8cff);animation:${NS}-spin .9s linear infinite;transform-origin:50% 50%;}
.${NS}-tabbar-tab-close{display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;flex:none;padding:0;border:none;background:transparent;border-radius:var(--dsw-radius-sm,6px);color:var(--dsw-alias-label-tertiary,inherit);cursor:pointer;font-size:14px;line-height:1;opacity:0;transition:opacity .12s ease,background .12s ease;}
.${NS}-tabbar-tab-close:hover{background:var(--dsw-alias-interactive-bg-active,color-mix(in srgb,currentColor 16%,transparent));color:var(--dsw-alias-label-primary,currentColor);}
.${NS}-tabbar-tab:hover .${NS}-tabbar-tab-close,.${NS}-tabbar-tab.is-active .${NS}-tabbar-tab-close{opacity:.75;}
.${NS}-tabbar-tab.is-active .${NS}-tabbar-tab-close:hover{opacity:1;}
/* ===== 方案B：壁纸下「逐标签自适应文字 + 激活胶囊品牌轻染」（无壁纸/预设渐变/动图时不启用，保留原生样式） =====
   仅当 host 有 data-tb-wall="1"（有静态壁纸图）时生效；每个标签按自身 x 区间采样壁纸亮度打 data-tb-fg="light|dark"。
   light=暗壁纸→浅字配深晕；dark=亮壁纸→深字配浅晕；一律加反向 text-shadow 光晕兜底高反差过渡区。 */
.${NS}-tabbar-host[data-tb-wall="1"] .${NS}-tabbar-tab[data-tb-fg="light"]{color:#f7f5ef;text-shadow:0 1px 2px rgba(0,0,0,.55),0 0 1px rgba(0,0,0,.45);}
.${NS}-tabbar-host[data-tb-wall="1"] .${NS}-tabbar-tab[data-tb-fg="dark"]{color:#12141a;text-shadow:none;}
/* 标签条本身没有底色、直接压在噪点壁纸上：中灰区(0.1~0.4)黑白字对比都不够、照片噪点还会让文字断断续续。
   给每个标签垫一层很淡的白磨砂（与按钮芯片同一族材质），把底色抬到可控范围后再选墨色，任何壁纸下都清楚。
   用户 2026-11-19 反馈「开多个标签页，标签页标题还是看不清」。 */
.${NS}-tabbar-host[data-tb-wall="1"] .${NS}-tabbar-tab:not([class*="glider"]){background-color:rgba(255,255,255,.26);border-radius:7px;}
.${NS}-tabbar-host[data-tb-wall="1"] .${NS}-tabbar-tab[data-tb-fg="light"] .${NS}-tabbar-tab-close{color:rgba(255,255,255,.8);text-shadow:none;}
.${NS}-tabbar-host[data-tb-wall="1"] .${NS}-tabbar-tab[data-tb-fg="dark"] .${NS}-tabbar-tab-close{color:rgba(20,22,28,.72);text-shadow:none;}
.${NS}-tabbar-host[data-tb-wall="1"] .${NS}-tabbar-tab.is-active{color:#fff;box-shadow:0 1px 3px rgba(0,0,0,.14);font-weight:500;}
.${NS}-tabbar-host[data-tb-wall="1"] .${NS}-tabbar-tab.is-active[data-tb-fg="dark"]{color:#12141a;box-shadow:0 1px 3px rgba(0,0,0,.10);}
/* ＋ / 隐藏页签下拉图标：不铺按钮底、不跟随「会话按钮材质」设置（用户 2026-11-19「加号不要按钮跟随主题，＋号清晰可见就行」）。
   只按壁纸明暗切墨色极性（纯壁纸取值、不加白磨砂 scrim），深噪点区用浅墨、浅色区用深墨，保证任何壁纸下都看得清；
   遵循用户红线：不加 text-shadow / drop-shadow 发光，只用纯色墨。
   浅墨用 #aeb3bb（非纯白）：用户 2026-11-19 反馈纯白 #f7f5ef「太亮了」，四档降亮里选了最灰的第四档。 */
.${NS}-tabbar-host[data-tb-wall="1"] .${NS}-tabbar-new[data-tb-fg="light"],
.${NS}-tabbar-host[data-tb-wall="1"] .${NS}-tabbar-all[data-tb-fg="light"]{color:#aeb3bb;}
.${NS}-tabbar-host[data-tb-wall="1"] .${NS}-tabbar-new[data-tb-fg="dark"],
.${NS}-tabbar-host[data-tb-wall="1"] .${NS}-tabbar-all[data-tb-fg="dark"]{color:#12141a;}
/* ===== 激活页签样式（设置项 themeTabStyle / 根元素 data-dsk-tab）=====
   用户 2026-11-18 选入：玻璃凸起(默认，基础规则即此档) / 玻璃·细线 / 药丸胶囊 / 下划线 / 描边 / 实心反色 / 顶部标签。
   颜色一律 token 派生；深/浅壁纸字色仍由上面 data-tb-fg 极性规则接管，仅「实心反色」恒用 label-on-color。
   设置页预览卡用 [data-tab-preview] 复用同一套声明，不再复制第二份样式。 */
html[data-dsk-tab="glass-thin"] .${NS}-tabbar-host .${NS}-tabbar-tab.is-active,[data-tab-preview="glass-thin"].${NS}-tabbar-tab.is-active{background-image:linear-gradient(to bottom,var(--dsw-alias-brand-primary,#5b8cff) 0%,color-mix(in srgb,var(--dsw-alias-brand-primary,#5b8cff) 70%,transparent) 1px,transparent 4px),linear-gradient(to bottom,color-mix(in srgb,var(--dsw-alias-label-primary,#fff) 40%,transparent) 0%,transparent 70%),linear-gradient(to bottom,color-mix(in srgb,var(--dsw-alias-label-primary,#fff) 40%,transparent) 0%,transparent 70%);background-size:100% 4px,1px 100%,1px 100%;}
html[data-dsk-tab="pill"] .${NS}-tabbar-host .${NS}-tabbar-tab.is-active,[data-tab-preview="pill"].${NS}-tabbar-tab.is-active{background-color:color-mix(in srgb,var(--dsw-alias-label-primary,#fff) 9%,transparent);background-image:none;border-radius:999px;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsw-alias-label-primary,#fff) 16%,transparent),0 1px 4px rgba(0,0,0,.10)!important;backdrop-filter:blur(10px) saturate(1.4);-webkit-backdrop-filter:blur(10px) saturate(1.4);-webkit-mask-image:none;mask-image:none;}
html[data-dsk-tab="underline"] .${NS}-tabbar-host .${NS}-tabbar-tab.is-active,[data-tab-preview="underline"].${NS}-tabbar-tab.is-active{background-color:transparent;background-image:none;border-radius:0;box-shadow:inset 0 -2px 0 0 var(--dsw-alias-brand-primary,#5b8cff)!important;backdrop-filter:none;-webkit-backdrop-filter:none;-webkit-mask-image:none;mask-image:none;}
html[data-dsk-tab="outline"] .${NS}-tabbar-host .${NS}-tabbar-tab.is-active,[data-tab-preview="outline"].${NS}-tabbar-tab.is-active{background-color:color-mix(in srgb,var(--dsw-alias-brand-primary,#5b8cff) 7%,transparent);background-image:none;border-radius:7px;box-shadow:inset 0 0 0 1.5px var(--dsw-alias-brand-primary,#5b8cff)!important;backdrop-filter:none;-webkit-backdrop-filter:none;-webkit-mask-image:none;mask-image:none;}
html[data-dsk-tab="solid"] .${NS}-tabbar-host .${NS}-tabbar-tab.is-active,html[data-dsk-tab="solid"] .${NS}-tabbar-host .${NS}-tabbar-tab.is-active[data-tb-fg],[data-tab-preview="solid"].${NS}-tabbar-tab.is-active{background-color:var(--dsw-alias-brand-primary,#5b8cff);background-image:linear-gradient(180deg,color-mix(in srgb,var(--dsw-alias-brand-primary,#5b8cff) 84%,var(--dsw-alias-label-on-color,#fff)),var(--dsw-alias-brand-primary,#5b8cff));border-radius:7px;box-shadow:0 1px 4px rgba(0,0,0,.18)!important;color:var(--dsw-alias-label-on-color,#fff)!important;text-shadow:none!important;backdrop-filter:none;-webkit-backdrop-filter:none;-webkit-mask-image:none;mask-image:none;}
html[data-dsk-tab="solid"] .${NS}-tabbar-host .${NS}-tabbar-tab.is-active .${NS}-tabbar-tab-close{color:color-mix(in srgb,var(--dsw-alias-label-on-color,#fff) 85%,transparent)!important;text-shadow:none!important;}
html[data-dsk-tab="top"] .${NS}-tabbar-host .${NS}-tabbar-tab.is-active,[data-tab-preview="top"].${NS}-tabbar-tab.is-active{background-image:linear-gradient(to bottom,var(--dsw-alias-brand-primary,#5b8cff) 0%,var(--dsw-alias-brand-primary,#5b8cff) 2.5px,transparent 2.5px),linear-gradient(to bottom,color-mix(in srgb,var(--dsw-alias-label-primary,#fff) 45%,transparent) 0%,transparent 75%),linear-gradient(to bottom,color-mix(in srgb,var(--dsw-alias-label-primary,#fff) 45%,transparent) 0%,transparent 75%);background-size:100% 2.5px,1px 100%,1px 100%;}
    /* 激活高亮滑行：一枚承载当前档位装饰的“滑行块”，切页签时从旧位置滑动到新位置 */
.${NS}-tabbar-glider{position:absolute!important;left:0;top:0;display:block!important;flex:none!important;min-width:0!important;max-width:none!important;padding:0!important;margin:0!important;border:none!important;pointer-events:none!important;z-index:0!important;transition:transform .26s cubic-bezier(.34,1.16,.64,1),width .26s cubic-bezier(.34,1.16,.64,1),height .12s linear;will-change:transform,width;}
html[data-dsk-glide="1"] .${NS}-tabbar-host .${NS}-tabbar-tab.is-active:not(.${NS}-tabbar-glider){background:none!important;box-shadow:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;mask-image:none!important;-webkit-mask-image:none!important;border-radius:0!important;}
.${NS}-tabbar-tip{position:fixed;z-index:1400;max-width:340px;padding:4px 8px;border-radius:6px;background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base,#2b2b2b));color:var(--dsw-alias-label-primary,#ececf0);border:.5px solid var(--dsw-alias-border-l1,rgba(127,127,127,.24));font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:1.4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none;box-shadow:var(--dsw-elevation-prominent,0 4px 16px rgba(0,0,0,.28));}
.${NS}-tabbar-new{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;flex:none;margin-bottom:1px;padding:0;border:none;background:transparent;border-radius:var(--dsw-radius-sm,8px);color:var(--dsw-alias-label-secondary,currentColor);cursor:pointer;}
.${NS}-tabbar-new:hover{background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,currentColor 12%,transparent));color:var(--dsw-alias-label-primary,currentColor);}
.${NS}-tabbar-controls{display:flex;align-items:center;flex:none;gap:1px;padding-left:3px;margin-right:-3px;}
.${NS}-tabbar-all{position:relative;display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;flex:none;padding:0;border:none;background:transparent;border-radius:var(--dsw-radius-sm,8px);color:var(--dsw-alias-label-secondary,currentColor);cursor:pointer;}
.${NS}-tabbar-all:hover{background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,currentColor 12%,transparent));color:var(--dsw-alias-label-primary,currentColor);}
.${NS}-tabbar-all-badge{position:absolute;top:0;right:0;min-width:13px;height:13px;padding:0 3px;box-sizing:border-box;border-radius:7px;background:var(--dsw-alias-brand-primary,#5b8cff);color:#fff;font-size:9px;line-height:13px;font-weight:600;text-align:center;pointer-events:none;}
.${NS}-tabbar-group{position:relative;display:inline-flex;align-items:center;gap:2px;flex:0 0 auto;padding:2px 3px 0px;box-sizing:border-box;border-radius:8px;background:color-mix(in srgb,var(--tb-group,#5b8def) 7%,transparent);}
.${NS}-tabbar-group::before{content:'';position:absolute;left:3px;right:3px;top:0;height:2px;border-radius:2px;background:var(--tb-group,#5b8def);z-index:2;}
.${NS}-tabbar-group-label{display:inline-flex;align-items:center;gap:4px;height:20px;flex:none;padding:0 6px;border:none;background:var(--tb-group,#5b8def);border-radius:6px;color:#fff;cursor:pointer;font-size:var(--dsw-font-xxs-12-font-size,12px);font-weight:600;max-width:150px;}
.${NS}-tabbar-group-label:hover{color:var(--dsw-alias-label-primary,currentColor);}
.${NS}-tabbar-group-dot{width:6px;height:6px;flex:none;border-radius:50%;background:rgba(255,255,255,.92);}
.${NS}-tabbar-group-spin{flex:none;width:10px;height:10px;margin-right:1px;color:rgba(255,255,255,.95);animation:${NS}-spin .9s linear infinite;transform-origin:50% 50%;}
.${NS}-tabbar-group-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.${NS}-tabbar-group-chev{flex:none;opacity:.7;transition:transform .12s ease;}
.${NS}-tabbar-group.is-collapsed .${NS}-tabbar-group-chev{transform:rotate(-90deg);}
.${NS}-tabbar-group.is-collapsed::before{display:none;}
.${NS}-tabbar-group-tabs{display:flex;align-items:flex-end;gap:2px;flex:0 0 auto;min-width:0;overflow:hidden;max-width:1200px;opacity:1;transition:max-width .2s ease,opacity .18s ease;}
.${NS}-tabbar-group.is-collapsed .${NS}-tabbar-group-tabs{max-width:0;opacity:0;}
.${NS}-tabbar-group .${NS}-tabbar-tab{max-width:150px;height:22px;min-width:var(--${NS}-tab-min-w,72px);}
.${NS}-tabmenu{position:fixed;z-index:${OVERLAY_TOP_Z};min-width:196px;max-width:240px;border:0;background-color:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base,#232324));background-image:linear-gradient(var(--dsw-specific-menu,transparent),var(--dsw-specific-menu,transparent));--dsw-elevation-stroke-color:var(--dsw-alias-border-l1);box-shadow:var(--dsw-elevation-prominent,0 6px 20px rgba(0,0,0,.22));color:var(--dsw-alias-label-primary);border-radius:var(--dsw-radius-lg,16px);backdrop-filter:var(--dsw-menu-backdrop-filter,blur(40px) saturate(150%));-webkit-backdrop-filter:var(--dsw-menu-backdrop-filter,blur(40px) saturate(150%));padding:4px;display:flex;flex-direction:column;gap:1px;}
.${NS}-tabmenu-item{display:flex;align-items:center;gap:8px;width:100%;padding:7px 10px;border:none;background:transparent;border-radius:var(--dsw-radius-sm,8px);color:var(--dsw-alias-label-secondary,currentColor);cursor:pointer;font-size:13px;text-align:left;white-space:nowrap;}
.${NS}-tabmenu-item:hover{background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,currentColor 10%,transparent));color:var(--dsw-alias-label-primary,currentColor);}
.${NS}-tabmenu-item.is-danger:hover{color:var(--dsw-alias-state-danger-primary,#e5534b);}

.${NS}-tabmenu-item.${NS}-is-sep{margin-top:4px;border-top:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.16));border-top-left-radius:0;border-top-right-radius:0;}
.${NS}-tab-toast{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:10050;max-width:min(420px,80vw);padding:9px 16px;border-radius:10px;background:var(--dsw-specific-menu,#2a2a2e);color:var(--dsw-alias-label-primary,#ececf0);font-size:13px;line-height:18px;box-shadow:var(--dsw-elevation-prominent,0 8px 24px rgba(0,0,0,.28));border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.16));}
.${NS}-jump-flash{animation:${NS}-jump-pulse 1.1s ease-out 0s 2;border-radius:10px;outline:2px solid var(--dsw-alias-accent-primary,#7c3aed);outline-offset:1px;}
@keyframes ${NS}-jump-pulse{0%{box-shadow:0 0 0 0 rgba(124,58,237,.55)}70%{box-shadow:0 0 0 10px rgba(124,58,237,0)}100%{box-shadow:0 0 0 0 rgba(124,58,237,0)}}
.${NS}-tabmenu-sep{height:1px;margin:4px 6px;background:var(--dsw-alias-border-l1,rgba(127,127,127,.16));}
.${NS}-tabmenu-label{padding:6px 10px 2px;font-size:var(--dsw-font-xxs-12-font-size,12px);color:var(--dsw-alias-label-tertiary,#9b9ba3);}
/* 全部标签页下拉每行左侧状态灯：灰=空闲、橙=待处理、绿=完成未读、蓝转圈=运行中 */
.${NS}-tabmenu-item-ind{flex:none;width:11px;height:11px;display:inline-flex;align-items:center;justify-content:center;}
.${NS}-tabmenu-item-status{width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-label-tertiary,#9b9ba3);opacity:.55;}
.${NS}-tabmenu-item-status.is-warning{background:var(--dsw-alias-state-warning-primary,#e0a020);opacity:1;}
.${NS}-tabmenu-item-status.is-done{background:var(--dsw-alias-state-success-primary,#2fa84f);opacity:1;}
.${NS}-tabmenu-item-spin{width:11px;height:11px;color:var(--dsw-alias-brand-primary,#5b8cff);animation:${NS}-spin .9s linear infinite;transform-origin:50% 50%;}
.${NS}-tabmenu-item .${NS}-tabmenu-label{padding:0;font-size:inherit;color:inherit;}
/* 2026-11-19：页签/下拉栏按会话底色铺色（非激活项；激活项保留自身高亮档） */
.${NS}-tabbar-tab.${NS}-tab-tinted:not(.is-active){background-color:color-mix(in srgb,var(--dsh-cockpit-tint) var(--dsh-cockpit-tint-a,16%),transparent) !important;border-radius:7px;}
.${NS}-tabmenu-item.${NS}-tabmenu-tinted:not(.is-active){background-color:color-mix(in srgb,var(--dsh-cockpit-tint) var(--dsh-cockpit-tint-a,16%),transparent) !important;}
.${NS}-tabmenu-sub{padding-left:12px;}
.${NS}-tabmenu-dot{width:9px;height:9px;flex:none;border-radius:2px;}
.${NS}-tabmenu-field{display:flex;flex-direction:column;gap:2px;}
.${NS}-tabmenu-input{margin:2px 10px 4px;padding:5px 8px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.3));border-radius:var(--dsw-radius-sm,8px);background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.1));color:var(--dsw-alias-label-primary,currentColor);font-size:13px;outline:none;}
.${NS}-tabmenu-input:focus{border-color:var(--dsw-alias-brand-primary,#5b8cff);}
.${NS}-tabmenu-colors{display:flex;gap:6px;padding:2px 10px 6px;flex-wrap:wrap;}
.${NS}-tabmenu-swatch{width:18px;height:18px;padding:0;border:2px solid transparent;border-radius:50%;cursor:pointer;}
.${NS}-tabmenu-swatch.is-on{border-color:var(--dsw-alias-label-primary,currentColor);}
.${NS}-iconbtn{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;flex:none;border:none;background:transparent;border-radius:var(--dsw-radius-sm,8px);color:var(--dsw-alias-label-secondary,currentColor);cursor:pointer;padding:0;}
/* slot 容器 display:contents 透到 headerActions flex 流，order:-1 让 ... 紧跟会话名称、排在官方按钮前 */
[class*="headerActions"] span:has(> .${NS}-iconbtn){order:-1;}
.${NS}-iconbtn:hover{background:var(--dsw-alias-interactive-bg-hover,color-mix(in srgb,currentColor 12%,transparent));color:var(--dsw-alias-label-primary,currentColor);}
.${NS}-iconbtn:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:-2px;}
.${NS}-pop{position:fixed;z-index:${OVERLAY_TOP_Z};min-width:min(260px,calc(100vw - 16px));max-width:min(360px,calc(100vw - 16px));width:max-content;background:var(--dsw-specific-menu,var(--dsw-alias-bg-base,Canvas));backdrop-filter:var(--dsw-menu-backdrop-filter,blur(18px));-webkit-backdrop-filter:var(--dsw-menu-backdrop-filter,blur(18px));--dsw-elevation-stroke-color:var(--dsw-alias-border-l1,rgba(255,255,255,.1));box-shadow:var(--dsw-elevation-prominent,0 10px 32px rgba(0,0,0,.28));border:0;border-radius:var(--dsw-radius-lg,16px);color:var(--dsw-alias-label-secondary,#c9c9cf);padding:4px;font-size:13px;line-height:18px;}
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
/* ===== 运行中动效（设置项 spinStyle 可选；根元素 data-dsk-spin 切换）=====
   dual=双色环(默认) / ring=加粗环 / halo=底衬光环 / orig=原始细环
   外观用 CSS 变量描述一份：全局根属性与设置页预览容器共用同一套变量，避免重复写。 */
.${NS}-spin-track,.${NS}-spin-arc{fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;}
.${NS}-spin-track{opacity:var(--spin-track-opacity,.25);stroke:var(--spin-track-color,currentColor);stroke-width:var(--spin-track-width,2);stroke-dasharray:var(--spin-track-dash,none);}
.${NS}-spin-arc{opacity:var(--spin-arc-opacity,1);stroke:var(--spin-arc-color,currentColor);stroke-width:var(--spin-arc-width,2);filter:var(--spin-arc-filter,none);}
.${NS}-spin-dot{display:var(--spin-dot-display,none);cx:var(--spin-dot-cx,12px);cy:var(--spin-dot-cy,12px);r:var(--spin-dot-r,6px);fill:var(--spin-dot-fill,currentColor);transform-box:fill-box;transform-origin:center;}
[data-spin-preview]{--spin-track-color:currentColor;--spin-track-opacity:.25;--spin-track-width:2;--spin-track-dash:none;--spin-arc-color:currentColor;--spin-arc-width:2;--spin-arc-opacity:1;--spin-arc-filter:none;--spin-dot-display:none;--spin-dot-cx:12px;--spin-dot-cy:12px;--spin-dot-r:6px;--spin-dot-fill:currentColor;}
html[data-dsk-spin="dual"],[data-spin-preview="dual"]{--spin-track-color:currentColor;--spin-track-opacity:1;--spin-track-width:2.4;--spin-arc-color:color-mix(in srgb,currentColor 45%,var(--dsw-alias-label-primary,#0f1115));--spin-arc-width:3;--spin-arc-filter:none;}
html[data-dsk-spin="ring"],[data-spin-preview="ring"]{--spin-track-color:currentColor;--spin-track-opacity:.42;--spin-track-width:3;--spin-arc-color:currentColor;--spin-arc-width:3;--spin-arc-filter:none;}
html[data-dsk-spin="halo"],[data-spin-preview="halo"]{--spin-track-color:currentColor;--spin-track-opacity:.35;--spin-track-width:2.4;--spin-arc-color:currentColor;--spin-arc-width:2.2;--spin-arc-filter:drop-shadow(0 0 3px color-mix(in srgb,currentColor 75%,transparent)) drop-shadow(0 0 8px color-mix(in srgb,currentColor 45%,transparent));}
html[data-dsk-spin="orig"],[data-spin-preview="orig"]{--spin-track-color:currentColor;--spin-track-opacity:.25;--spin-track-width:2;--spin-arc-color:currentColor;--spin-arc-width:2;--spin-arc-filter:none;}
html[data-dsk-spin="beads"],[data-spin-preview="beads"]{--spin-track-color:currentColor;--spin-track-opacity:1;--spin-track-width:3;--spin-track-dash:0 5.2;--spin-arc-opacity:0;}
html[data-dsk-spin="gap"],[data-spin-preview="gap"]{--spin-track-color:currentColor;--spin-track-opacity:1;--spin-track-width:3;--spin-track-dash:44 80;--spin-arc-opacity:0;}
html[data-dsk-spin="comet"],[data-spin-preview="comet"]{--spin-track-color:currentColor;--spin-track-opacity:.16;--spin-track-width:2;--spin-arc-opacity:1;--spin-arc-width:2.6;--spin-dot-display:block;--spin-dot-cx:21px;--spin-dot-cy:12px;--spin-dot-r:2.2px;--spin-dot-fill:currentColor;}
html[data-dsk-spin="breath"],[data-spin-preview="breath"]{--spin-track-color:currentColor;--spin-track-opacity:1;--spin-track-width:2.6;--spin-arc-opacity:0;}
html[data-dsk-spin="sweep"],[data-spin-preview="sweep"]{--spin-track-color:currentColor;--spin-track-opacity:1;--spin-track-width:3;--spin-track-dash:12 80;--spin-arc-opacity:0;}
html[data-dsk-spin="pulse"],[data-spin-preview="pulse"]{--spin-track-color:currentColor;--spin-track-opacity:1;--spin-track-width:2.6;--spin-arc-opacity:0;}
@keyframes ${NS}-spin-breathe{0%,100%{opacity:.28;}50%{opacity:1;}}
@keyframes ${NS}-spin-sweep{0%,100%{stroke-dasharray:6 80;}50%{stroke-dasharray:42 80;}}
html[data-dsk-spin="breath"] .${NS}-spin-track,[data-spin-preview="breath"] .${NS}-spin-track{animation:${NS}-spin-breathe 1.6s ease-in-out infinite;}
html[data-dsk-spin="sweep"] .${NS}-spin-track,[data-spin-preview="sweep"] .${NS}-spin-track{animation:${NS}-spin-sweep 1.8s ease-in-out infinite;}
@keyframes ${NS}-spin-pulse{0%,100%{transform:scale(.68);opacity:.6;}50%{transform:scale(1);opacity:1;}}
html[data-dsk-spin="pulse"] .${NS}-spin-track,[data-spin-preview="pulse"] .${NS}-spin-track{transform-box:fill-box;transform-origin:center;animation:${NS}-spin-pulse 1.4s ease-in-out infinite;}
/* 宿主侧栏会话行状态点（宿主 StateDot spinner）：颜色统一改主题色，dual/halo 用与自绘一致的外观 */
html[data-dsk-spin="dual"] [data-row-key^="session:"] svg[data-state="ongoing"],
html[data-dsk-spin="ring"] [data-row-key^="session:"] svg[data-state="ongoing"],
html[data-dsk-spin="halo"] [data-row-key^="session:"] svg[data-state="ongoing"],
html[data-dsk-spin="orig"] [data-row-key^="session:"] svg[data-state="ongoing"],
html[data-dsk-spin="beads"] [data-row-key^="session:"] svg[data-state="ongoing"],
html[data-dsk-spin="gap"] [data-row-key^="session:"] svg[data-state="ongoing"],
html[data-dsk-spin="comet"] [data-row-key^="session:"] svg[data-state="ongoing"],
html[data-dsk-spin="breath"] [data-row-key^="session:"] svg[data-state="ongoing"],
html[data-dsk-spin="sweep"] [data-row-key^="session:"] svg[data-state="ongoing"],
html[data-dsk-spin="pulse"] [data-row-key^="session:"] svg[data-state="ongoing"]{color:var(--dsw-alias-state-business-primary,#4f8cff);}
html[data-dsk-spin="dual"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(1){stroke:currentColor;opacity:1;stroke-width:2.4;}
html[data-dsk-spin="dual"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(2){stroke:color-mix(in srgb,currentColor 45%,var(--dsw-alias-label-primary,#0f1115));stroke-width:3;}
html[data-dsk-spin="ring"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(1){stroke:currentColor;opacity:.42;stroke-width:3.2;}
html[data-dsk-spin="ring"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(2){stroke:currentColor;stroke-width:3.2;}
html[data-dsk-spin="halo"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(1){stroke:currentColor;opacity:.35;stroke-width:2.4;}
html[data-dsk-spin="halo"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(2){stroke:currentColor;stroke-width:2;filter:drop-shadow(0 0 3px color-mix(in srgb,currentColor 75%,transparent)) drop-shadow(0 0 8px color-mix(in srgb,currentColor 45%,transparent));}
html[data-dsk-spin="beads"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(1){stroke:currentColor;opacity:1;stroke-width:3;stroke-dasharray:0 5.2;}
html[data-dsk-spin="beads"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(2){opacity:0;}
html[data-dsk-spin="gap"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(1){stroke:currentColor;opacity:1;stroke-width:3;stroke-dasharray:44 80;}
html[data-dsk-spin="gap"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(2){opacity:0;}
html[data-dsk-spin="comet"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(1){stroke:currentColor;opacity:.16;}
html[data-dsk-spin="comet"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(2){stroke:currentColor;stroke-width:2.6;}
html[data-dsk-spin="breath"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(1){stroke:currentColor;opacity:1;stroke-width:2.6;animation:${NS}-spin-breathe 1.6s ease-in-out infinite;}
html[data-dsk-spin="breath"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(2){opacity:0;}
html[data-dsk-spin="sweep"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(1){stroke:currentColor;opacity:1;stroke-width:3;animation:${NS}-spin-sweep 1.8s ease-in-out infinite;}
html[data-dsk-spin="sweep"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(2){opacity:0;}
html[data-dsk-spin="pulse"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(1){stroke:currentColor;opacity:1;stroke-width:2.6;transform-box:fill-box;transform-origin:center;animation:${NS}-spin-pulse 1.4s ease-in-out infinite;}
html[data-dsk-spin="pulse"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(2){opacity:0;}
.${NS}-capsule-count{flex:none;background:none;padding:0;font-family:inherit;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:20px;font-weight:400;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-tertiary);}
/* 视觉隐藏：给读屏的状态文案（listitem 不能用 aria-label） */
.${NS}-sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0;}
/* 展开面板：header 行下方的下拉层，宽度随内容自适应（内容短则收窄到贴合），仅设上限 320px；只有列表滚动 */
.${NS}-capsule-panel{position:absolute;top:calc(100% + 8px);right:0;z-index:30;display:flex;flex-direction:column;width:max-content;min-width:140px;max-width:min(320px,calc(100vw - 32px));max-height:min(64vh,32rem);max-height:min(64dvh,32rem);border-radius:var(--dsw-radius-lg,16px);overflow:hidden;backdrop-filter:var(--dsw-menu-backdrop-filter,blur(40px) saturate(150%));-webkit-backdrop-filter:var(--dsw-menu-backdrop-filter,blur(40px) saturate(150%));--dsw-elevation-stroke-color:var(--dsw-alias-border-l1);}
/* 自动展开（留白够）：宽度不再用 100vw 估死值，改由 JS 量「正文列右缘 → 胶囊锚点右缘」后内联注入 */
.${NS}-capsule-head{display:flex;align-items:center;gap:8px;flex:none;height:32px;padding:0 8px;color:inherit;font:var(--dsw-font-xs-13,13px/20px system-ui);}
.${NS}-capsule-head-icon{flex:none;color:var(--dsw-alias-label-tertiary);}
.${NS}-capsule-head-title{flex:none;font-weight:500;color:var(--dsw-alias-label-primary);}
.${NS}-capsule-head .${NS}-capsule-count{margin-left:auto;}
/* 头固定、只有列表滚动 */
.${NS}-capsule-list{list-style:none;margin:0;padding:0 8px 8px;min-height:0;flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:2px;}
.${NS}-capsule-item{box-sizing:border-box;display:flex;align-items:center;gap:8px;min-height:30px;padding:4px 8px;border-radius:var(--dsw-radius-sm,8px);font:var(--dsw-font-xs-13,13px/20px system-ui);}
.${NS}-capsule-item:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.12));}
.${NS}-capsule-item-icon{flex:none;margin-top:0;color:var(--dsw-alias-label-tertiary);}
.${NS}-capsule-item[data-status="in_progress"] .${NS}-capsule-item-icon{color:var(--dsw-alias-state-business-primary,#4f8cff);}
.${NS}-capsule-item[data-status="completed"] .${NS}-capsule-item-icon{color:var(--dsw-alias-state-success-primary);}
.${NS}-capsule-item-text{min-width:0;flex:1;overflow-wrap:anywhere;word-break:break-word;white-space:normal;color:var(--dsw-alias-label-secondary);}
.${NS}-capsule-item[data-status="completed"] .${NS}-capsule-item-text{text-decoration:line-through;text-decoration-color:var(--dsw-alias-border-l2,rgba(128,128,128,.5));}
/* 悬浮安全区：面板展开时用 10px 伪桥补住胶囊与面板之间的 8px 缝隙，指针平移进面板时不触发 mouseleave；再叠加 200ms 关闭延时双保险 */
.${NS}-capsule-anchor[data-expanded="true"]::after{content:"";position:absolute;left:0;right:0;top:100%;height:10px;}
/* 截断项悬浮提示：沿用宿主 tooltip 观感——用主题 surface token（明暗自适配、足够不透明），不玻璃化以免太透影响可读 */
@media (prefers-reduced-motion:reduce){.${NS}-capsule,.${NS}-capsule-glyph>svg,.${NS}-caret>svg,.${NS}-titlebar-sess-caret,.${NS}-tabbar-glider{transition:none;}.${NS}-capsule-spinner,.${NS}-row-spin,.${NS}-titlebar-spin,.${NS}-tabbar-tab-spin,.${NS}-tabbar-group-spin,.${NS}-set-spin-preview,.${NS}-spin-track{animation:none;}}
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
.${NS}-set .${NS}-set-group{margin:16px 0 2px;font-size:var(--dsw-font-xs-13-font-size,13px);font-weight:600;line-height:20px;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-set .${NS}-set-group:first-of-type{margin-top:8px;}
.${NS}-set-row{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;padding:12px 0;border-bottom:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));}
.${NS}-set-row:last-child{border-bottom:none;}
.${NS}-set-row-title{font-size:var(--dsw-font-xs-13-font-size,13px);font-weight:400;line-height:20px;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-set-row-desc{margin-top:2px;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-set-tabs{display:flex;flex-wrap:wrap;gap:2px;margin:14px 0 2px;border-bottom:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));}
.${NS}-set-tab{flex:none;white-space:nowrap;appearance:none;border:none;background:transparent;padding:6px 10px;font-size:var(--dsw-font-xs-13-font-size,13px);line-height:20px;color:var(--dsw-alias-label-secondary,#c9c9cf);cursor:pointer;border-radius:6px 6px 0 0;position:relative;}
.${NS}-set-tab:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.12));}
.${NS}-set-tab[aria-selected="true"]{color:var(--dsw-alias-label-primary,#ececf0);font-weight:500;}
.${NS}-set-tab[aria-selected="true"]::after{content:"";position:absolute;left:8px;right:8px;bottom:-1px;height:2px;border-radius:1px;background:var(--dsw-alias-state-business-primary,#4f8cff);}
.${NS}-set-panel{padding-top:4px;}
.${NS}-set-panel[hidden]{display:none;}
/* 设置页三级布局：一级分组顶部横栏 + 二级小节左侧栏 + 右侧内容（用户 2026-11-18 改：弹框宽度不够） */
.${NS}-set-topbar{display:flex;flex-wrap:wrap;gap:2px;margin-top:12px;padding-bottom:10px;border-bottom:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));}
.${NS}-set-topbtn{appearance:none;border:none;background:transparent;padding:6px 9px;border-radius:8px;cursor:pointer;font:inherit;font-size:var(--dsw-font-xs-13-font-size,13px);line-height:18px;color:var(--dsw-alias-label-secondary,#c9c9cf);white-space:nowrap;flex:0 0 auto;}
.${NS}-set-topbtn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.10));}
.${NS}-set-topbtn[aria-selected="true"]{background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4f8cff) 14%,transparent);color:var(--dsw-alias-label-primary,#ececf0);font-weight:600;}
.${NS}-set-split{display:flex;align-items:flex-start;gap:12px;margin-top:12px;}
.${NS}-set-subnav{flex:none;width:auto;max-width:42%;display:flex;flex-direction:column;gap:1px;padding:2px 8px 2px 0;border-right:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));}
.${NS}-set-subbtn{position:relative;display:block;width:100%;text-align:left;appearance:none;border:none;background:transparent;padding:6px 8px;border-radius:8px;cursor:pointer;font:inherit;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:17px;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-set-subbtn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.10));}
.${NS}-set-subbtn[aria-selected="true"]{background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4f8cff) 12%,transparent);color:var(--dsw-alias-label-primary,#ececf0);font-weight:500;}
.${NS}-set-subbtn[aria-selected="true"]::before{content:"";position:absolute;left:0;top:6px;bottom:6px;width:2px;border-radius:1px;background:var(--dsw-alias-state-business-primary,#4f8cff);}
.${NS}-set-secwrap{flex:1;min-width:0;}
.${NS}-set-plain{flex:1;min-width:0;margin-top:12px;}
.${NS}-set-sec{border:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));border-radius:10px;margin-bottom:12px;overflow:hidden;}
.${NS}-set-sec:last-child{margin-bottom:2px;}
.${NS}-set-sec-head{display:flex;align-items:baseline;gap:8px;padding:9px 12px;border-bottom:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));}
.${NS}-set-sec-title{flex:0 0 auto;white-space:nowrap;font-size:var(--dsw-font-xs-13-font-size,13px);font-weight:600;line-height:20px;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-set-sec-desc{font-size:11px;line-height:16px;color:var(--dsw-alias-label-secondary,#c9c9cf);}
.${NS}-set-sec-body{padding:0 12px;}
.${NS}-set-sec-body .${NS}-set-row:last-child{border-bottom:none;}
@media (max-width:600px){
  .${NS}-set-split{flex-direction:column;gap:10px;}
  .${NS}-set-subnav{width:100%;flex-direction:row;overflow-x:auto;padding:0 0 8px;border-right:none;border-bottom:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));}
  .${NS}-set-subbtn{width:auto;flex:none;white-space:nowrap;}
  .${NS}-set-subbtn[aria-selected="true"]::before{display:none;}
}
/* 增强插件画廊：整宽卡片，名称 + 简介 + 示例图占位；会话回收站那条带开关 */
.${NS}-plugin-gallery{display:flex;flex-direction:column;gap:10px;padding-top:2px;}
.${NS}-plugin-sec{border:none;border-radius:0;overflow:visible;margin-bottom:0;}
.${NS}-plugin-sec-body{padding:0;}
.${NS}-plugin-card{display:flex;flex-direction:column;gap:8px;padding:12px;border:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));border-radius:10px;text-decoration:none;color:inherit;}
.${NS}-plugin-card:hover{border-color:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4f8cff) 40%,transparent);}
.${NS}-plugin-card-head{display:flex;align-items:center;gap:8px;}
.${NS}-plugin-card-name{display:inline-flex;align-items:center;gap:6px;font-size:var(--dsw-font-xs-13-font-size,13px);font-weight:600;line-height:20px;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-plugin-card-spacer{flex:1;}
.${NS}-plugin-dot{width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-label-tertiary,#8e8e94);flex:none;}
.${NS}-plugin-dot[data-on="1"]{background:var(--dsw-alias-state-success-primary,#3ecf8e);box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-state-success-primary,#3ecf8e) 18%,transparent);}
.${NS}-plugin-card-badge{flex:none;font-size:11px;line-height:16px;padding:1px 7px;border-radius:999px;border:.5px solid color-mix(in srgb,var(--dsw-alias-state-business-primary,#4f8cff) 45%,transparent);color:var(--dsw-alias-state-business-primary,#4f8cff);}
.${NS}-plugin-card-desc{font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-label-secondary,#c9c9cf);}
.${NS}-plugin-card-img{height:88px;display:flex;align-items:center;justify-content:center;border:1px dashed var(--dsw-alias-border-l2,rgba(128,128,128,.28));border-radius:8px;font-size:12px;color:var(--dsw-alias-label-tertiary,#8e8e94);}
.${NS}-plugin-card-note{font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary,#8e8e94);}
.${NS}-plugin-card-foot{display:flex;justify-content:flex-end;margin-top:2px;}
.${NS}-plugin-ext-toggle{padding:3px 10px;border:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.28));border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary,#c9c9cf);font-size:12px;line-height:18px;cursor:pointer;transition:background .12s;}
.${NS}-plugin-ext-toggle:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.14));}
.${NS}-plugin-ext{display:flex;flex-direction:column;margin-top:4px;padding-top:4px;border-top:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.28));}
.${NS}-plugin-ext-head{font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary,#8e8e94);margin-bottom:2px;}
.${NS}-ext-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:4px 0;}
.${NS}-ext-row-child{margin-left:12px;padding-left:12px;border-left:2px solid var(--dsw-alias-border-l2,rgba(128,128,128,.28));}
.${NS}-ext-row-off{opacity:.45;}
.${NS}-ext-name{font-size:12.5px;line-height:16px;color:var(--dsw-alias-label-primary,#f2f2f5);}
.${NS}-ext-desc{font-size:11px;line-height:15px;color:var(--dsw-alias-label-secondary,#c9c9cf);margin-top:0;}
.${NS}-set-row-child{padding-left:16px;border-left:2px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));margin-left:2px;}
/* 轨道宽度三档：分段控件（描边 + 轻阴影 + 胶囊激活，不铺大色块） */
.${NS}-set-seg{flex:none;display:inline-flex;align-items:center;gap:2px;padding:2px;border-radius:8px;background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.10));border:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.22));}
.${NS}-set-seg-btn{appearance:none;border:none;background:transparent;padding:2px 10px;border-radius:6px;font:inherit;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary,#c9c9cf);cursor:pointer;white-space:nowrap;transition:background .12s ease,color .12s ease;}
.${NS}-set-seg-btn:hover:not(:disabled){color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-set-seg-btn[aria-pressed="true"]{background:var(--dsw-specific-menu,var(--dsw-alias-bg-base,#fff));color:var(--dsw-alias-label-primary,#ececf0);font-weight:500;box-shadow:0 1px 2px rgba(0,0,0,.14);}
.${NS}-set-seg-btn:disabled{cursor:default;opacity:.45;}
.${NS}-set-seg-off{opacity:.55;}
/* 运行中动效选择器：下方一排可点卡片，每档上方是真实会转的预览（与全局 spinner 共用同一套 CSS 变量） */
.${NS}-set-row-col{flex-direction:column;align-items:stretch;}
.${NS}-set-spin-cards{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;margin-top:12px;}
.${NS}-set-spin-card{display:flex;flex-direction:column;align-items:center;gap:7px;min-width:0;padding:11px 16px;border-radius:10px;border:1px solid color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 13%,transparent);background:color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 6%,transparent);appearance:none;font:inherit;cursor:pointer;transition:border-color .12s ease,background .12s ease,box-shadow .12s ease;}
.${NS}-set-spin-card:hover:not(:disabled){border-color:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4f8cff) 45%,transparent);}
.${NS}-set-spin-card[aria-pressed="true"]{border-color:var(--dsw-alias-state-business-primary,#4f8cff);background:color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 10%,transparent);box-shadow:0 0 0 1px var(--dsw-alias-state-business-primary,#4f8cff),0 2px 8px var(--dsw-alias-shadow-overlay,rgba(0,0,0,.10));}
.${NS}-set-spin-card:disabled{cursor:default;opacity:.5;}
.${NS}-set-spin-preview{display:flex;color:var(--dsw-alias-state-business-primary,#4f8cff);animation:${NS}-spin .9s linear infinite;transform-origin:50% 50%;}
.${NS}-set-spin-card-label{font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-label-secondary,#c9c9cf);}
.${NS}-set-spin-card[aria-pressed="true"] .${NS}-set-spin-card-label{color:var(--dsw-alias-label-primary,#ececf0);font-weight:500;}
/* 激活页签样式选择器：卡片里放一枚真实页签，[data-tab-preview] 与页签本身共用同一套样式声明 */
.${NS}-set-tab-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(116px,1fr));gap:10px;margin-top:12px;}
.${NS}-set-tab-card{display:flex;flex-direction:column;gap:8px;min-width:0;padding:9px 10px 10px;border-radius:10px;border:1px solid color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 13%,transparent);background:color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 5%,transparent);appearance:none;font:inherit;cursor:pointer;transition:border-color .12s ease,background .12s ease,box-shadow .12s ease;}
.${NS}-set-tab-card:hover:not(:disabled){border-color:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4f8cff) 45%,transparent);}
.${NS}-set-tab-card[aria-pressed="true"]{border-color:var(--dsw-alias-state-business-primary,#4f8cff);background:color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 9%,transparent);box-shadow:0 0 0 1px var(--dsw-alias-state-business-primary,#4f8cff),0 2px 8px var(--dsw-alias-shadow-overlay,rgba(0,0,0,.10));}
.${NS}-set-tab-card:disabled{cursor:default;opacity:.45;}
.${NS}-set-tab-preview{display:flex;align-items:flex-end;justify-content:center;height:36px;padding:6px 4px 0;box-sizing:border-box;border-radius:7px;overflow:hidden;background:color-mix(in srgb,var(--dsw-alias-bg-layer-2,#2b2b2b) 60%,transparent);}
.${NS}-set-tab-preview .${NS}-tabbar-tab{pointer-events:none;flex:0 0 auto;width:100%;max-width:140px;min-width:0;height:22px;padding:0 6px;border-right-color:transparent;}
.${NS}-set-tab-preview .${NS}-tabbar-tab .${NS}-tabbar-tab-title{max-width:none;}
.${NS}-set-tab-card-label{font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 78%,transparent);text-align:center;}
.${NS}-set-tab-card[aria-pressed="true"] .${NS}-set-tab-card-label{color:var(--dsw-alias-label-primary,#ececf0);font-weight:500;}
/* 轨道宽度 / 元素间距：滑杆（可拖动，刻度即预设档位） */
.${NS}-set-slider-wrap{flex:none;display:flex;flex-direction:column;gap:6px;width:210px;max-width:48%;}
.${NS}-set-slider-readout{font-size:12px;line-height:18px;color:var(--dsw-alias-label-primary,#ececf0);font-variant-numeric:tabular-nums;}
.${NS}-set-slider{appearance:none;-webkit-appearance:none;width:100%;height:4px;border-radius:2px;background:var(--dsw-alias-border-l2,rgba(128,128,128,.3));outline:none;cursor:pointer;margin:6px 0;}
.${NS}-set-slider::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:14px;height:14px;border-radius:50%;background:var(--dsw-alias-state-business-primary,#4f8cff);border:2px solid var(--dsw-specific-menu,#fff);box-shadow:0 1px 3px rgba(0,0,0,.3);cursor:pointer;}
.${NS}-set-slider::-moz-range-thumb{width:14px;height:14px;border-radius:50%;background:var(--dsw-alias-state-business-primary,#4f8cff);border:2px solid var(--dsw-specific-menu,#fff);box-shadow:0 1px 3px rgba(0,0,0,.3);cursor:pointer;}
.${NS}-set-slider:disabled{opacity:.45;cursor:default;}
.${NS}-set-slider-ticks{display:flex;justify-content:space-between;gap:4px;font-size:11px;line-height:14px;color:var(--dsw-alias-label-tertiary,#8e8e94);}
.${NS}-set-slider-tick{white-space:nowrap;}
.${NS}-set-slider-tick[data-active="1"]{color:var(--dsw-alias-state-business-primary,#4f8cff);font-weight:600;}
/* 自动继续的数字细分行：行结构复用 -set-row，右侧一个小数字输入 */
.${NS}-ar-num{flex:none;width:64px;text-align:right;padding:2px 8px;border-radius:var(--dsw-radius-sm,6px);border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.25));background:transparent;color:inherit;font:inherit;font-size:13px;line-height:20px;}
.${NS}-ar-num:focus{outline:none;border-color:var(--dsw-alias-state-business-primary,#4a7dff);}
.${NS}-ar-unit{flex:none;font-size:12px;color:var(--dsw-alias-label-tertiary,#8e8e94);min-width:2.2em;}
.${NS}-ar-err{padding:8px 0;font-size:12px;color:var(--dsw-alias-state-warning-primary,#e0a33e);}
.${NS}-ar-hint{padding:10px 0 2px;font-size:12px;line-height:1.5;color:var(--dsw-alias-text-secondary,rgba(127,127,127,.9));}
/* 功能说明统一放开关下方小字，最多 2 行（用户 2026-11-10 要求） */
.${NS}-set-row-desc-clamp{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;}
/* 关于页：沿用设置分区的发丝线排版（分组标题 13/600、行名 13/400、说明 12/18 secondary），不自造卡片 */
.${NS}-about{display:flex;flex-direction:column;}
.${NS}-about-hero{padding:8px 0 12px;}
.${NS}-about-hero h3{margin:0;font-size:var(--dsw-font-xs-13-font-size,13px);font-weight:600;line-height:20px;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-about-hero p{margin:4px 0 0;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-label-secondary,#c9c9cf);}
.${NS}-about-h{margin:16px 0 0;font-size:var(--dsw-font-xs-13-font-size,13px);font-weight:600;line-height:20px;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-about-group{display:flex;flex-direction:column;}
.${NS}-about-row{display:flex;align-items:flex-start;gap:16px;padding:10px 0;border-bottom:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));}
.${NS}-about-row:last-child{border-bottom:none;}
.${NS}-about-row-name{flex:none;width:120px;font-size:var(--dsw-font-xs-13-font-size,13px);line-height:20px;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-about-row-desc{flex:1;min-width:0;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-label-secondary,#c9c9cf);}
.${NS}-about-plugin{display:flex;align-items:baseline;gap:10px;padding:10px 0;border-bottom:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));text-decoration:none;color:inherit;}
.${NS}-about-plugin:last-child{border-bottom:none;}
.${NS}-about-plugin:hover .${NS}-about-plugin-name{color:var(--dsw-alias-state-business-primary,#4f8cff);}
.${NS}-about-plugin-name{flex:none;font-size:var(--dsw-font-xs-13-font-size,13px);line-height:20px;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-about-plugin-desc{flex:1;min-width:0;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-label-secondary,#c9c9cf);}
.${NS}-about-plugin-arrow{flex:none;font-size:12px;color:var(--dsw-alias-label-tertiary,#8e8e94);}
.${NS}-about-foot{margin-top:18px;padding-top:12px;border-top:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));}
.${NS}-about-foot-top{display:flex;align-items:center;justify-content:space-between;gap:16px;}
.${NS}-about-ver{font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-label-secondary,#c9c9cf);}
.${NS}-about-gh{font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-state-business-primary,#4f8cff);text-decoration:none;}
.${NS}-about-gh:hover{text-decoration:underline;}
.${NS}-about-btn{display:inline-flex;align-items:center;align-self:flex-start;margin-top:12px;padding:5px 10px;border-radius:var(--dsw-radius-sm,6px);background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.12));font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-label-primary,#ececf0);text-decoration:none;}
.${NS}-about-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.2));}
.${NS}-about-note{margin:10px 0 0;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-label-tertiary,#8e8e94);}
/* iOS 胶囊开关：44×26 白滑钮 + 主题色轨道，回弹曲线收尾（reduced-motion 下退化为普通过渡） */
.${NS}-switch{flex:none;position:relative;width:44px;height:26px;border-radius:13px;background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.35));box-shadow:inset 0 0 0 .5px var(--dsw-alias-border-l2,rgba(128,128,128,.25));border:none;cursor:pointer;transition:background .22s cubic-bezier(.34,1.56,.64,1),box-shadow .22s;padding:0;}
.${NS}-switch[aria-checked="true"]{background:var(--dsw-alias-state-business-primary,#4f8cff);}
.${NS}-switch[disabled]{opacity:.45;cursor:not-allowed;}
.${NS}-switch::after{content:"";position:absolute;top:2px;left:2px;width:22px;height:22px;border-radius:50%;background:#fff;transition:transform .22s cubic-bezier(.34,1.56,.64,1);box-shadow:0 1px 3px rgba(0,0,0,.3),0 0 0 .5px rgba(0,0,0,.04);}
.${NS}-switch[aria-checked="true"]::after{transform:translateX(18px);}
@media (prefers-reduced-motion: reduce){.${NS}-switch,.${NS}-switch::after{transition:none;}}
/* 会话内容对齐：设置页下拉，形态照抄宿主 .uV2eYG_select（透明底 + SVG 箭头 + 13px 字） */
.${NS}-set-select{appearance:none;-webkit-appearance:none;max-width:220px;height:28px;color:var(--dsw-alias-label-secondary);white-space:nowrap;cursor:pointer;background-color:transparent;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12' fill='none'%3E%3Cpath d='M3 4.5L6 7.5L9 4.5' stroke='%2381858C' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");background-position:right 4px center;background-repeat:no-repeat;background-size:12px 12px;border:none;outline:none;padding:0 20px 0 8px;font:inherit;font-size:var(--dsw-font-xs-13-font-size,13px);font-weight:500;line-height:20px;}
.${NS}-set-select:hover{color:var(--dsw-alias-label-primary);}
.${NS}-set-select:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));border-radius:var(--dsw-radius-sm,6px);}
/* 按钮材质选择器：自绘下拉 + 公共材质库浮层（全部 token 派生，不写死色值） */
.${NS}-chip-picker{position:relative;display:inline-flex;flex:0 0 auto;}
.${NS}-chip-trigger{display:inline-flex;align-items:center;gap:9px;min-width:138px;max-width:200px;justify-content:space-between;height:30px;padding:0 10px;border-radius:9px;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.18));background:color-mix(in srgb,var(--dsw-alias-bg-layer-3,#353638) 68%,transparent);color:var(--dsw-alias-label-primary);font:inherit;font-size:var(--dsw-font-xs-13-font-size,13px);cursor:pointer;}
.${NS}-chip-trigger:hover{border-color:color-mix(in srgb,var(--dsw-alias-label-primary) 24%,transparent);}
.${NS}-chip-trigger-label{flex:1 1 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;}
.${NS}-chip-swatch{width:15px;height:15px;border-radius:5px;flex:0 0 auto;background:rgba(255,255,255,.16);border:1px solid rgba(255,255,255,.16);box-shadow:inset 0 1px 0 rgba(255,255,255,.32);}
.${NS}-chip-swatch-clear{background:transparent;border:1px dashed color-mix(in srgb,var(--dsw-alias-label-secondary) 55%,transparent);box-shadow:none;}
.${NS}-chip-swatch-off{background:transparent;border:1px solid color-mix(in srgb,var(--dsw-alias-label-secondary) 45%,transparent);box-shadow:none;}
.${NS}-chip-caret{width:0;height:0;flex:0 0 auto;border-left:4px solid transparent;border-right:4px solid transparent;border-top:5px solid var(--dsw-alias-label-secondary);}
.${NS}-chip-menu{position:fixed;z-index:2000;min-width:196px;max-height:60vh;overflow:auto;padding:6px;border-radius:11px;background:var(--dsw-alias-bg-layer-3,#2b2b32);border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.2));box-shadow:0 18px 44px -16px rgba(0,0,0,.55);}
.${NS}-chip-opt{display:flex;align-items:center;gap:10px;width:100%;padding:8px 9px;border:0;border-radius:8px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:var(--dsw-font-xs-13-font-size,13px);cursor:pointer;text-align:left;}
.${NS}-chip-opt:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 8%,transparent);}
.${NS}-chip-opt.is-on{background:color-mix(in srgb,var(--dsw-alias-brand-primary,#a78bfa) 16%,transparent);}
.${NS}-chip-opt-label{flex:1 1 auto;}
.${NS}-chip-opt-chk{width:13px;height:13px;border-radius:50%;flex:0 0 auto;border:1px solid color-mix(in srgb,var(--dsw-alias-label-secondary) 45%,transparent);}
.${NS}-chip-opt.is-on .${NS}-chip-opt-chk{background:var(--dsw-alias-brand-primary,#a78bfa);border-color:transparent;}
/* 会话导航箭头：挂 document.body 的 fixed 浮层（避开标题栏 containment 让 fixed 以标题栏为包含块）。
   形态照抄宿主 .EvIC1a_toBottom（浮动按钮填充、面板阴影、hover 换底色），尺寸按实机反馈 34→28、
   贴在输入框上方右缘；自动加载更早期间整组 disabled 变淡。 */
.${NS}-nav-arrows{position:fixed;z-index:9;display:none;flex-direction:column;align-items:flex-end;gap:8px;pointer-events:none;}
.${NS}-nav-arrows[data-on="1"]{display:flex;}
.${NS}-nav-arrow{width:22px;height:22px;color:var(--dsw-alias-label-primary);background:var(--dsw-specific-input-major,var(--dsw-alias-button-floating-fill));box-shadow:0 4px 16px 0 rgba(0,0,0,.04),0 0 24px 0 rgba(0,0,0,.04);cursor:pointer;pointer-events:auto;border:0;border-radius:100px;justify-content:center;align-items:center;padding:0;display:flex;}
.${NS}-nav-arrow:focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:2px;}
.${NS}-nav-arrow:hover{background:var(--dsw-alias-button-floating-hover);}
.${NS}-nav-arrows[data-busy="1"] .${NS}-nav-arrow{opacity:.5;}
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
/* 收起态左轨收窄：轨道变窄时不能只改宽度——36px 控件/图标也要等比缩小，否则会贴左或被裁。
   收窄生效（html 挂 dsh-cockpit-rail-narrow）时，--dsh-cockpit-rail-s = 目标宽度 / 宿主 56px，
   railPatchFrame 写入；这里按比例缩 padding、行高、按钮盒，并用 transform 等比缩放 svg。
   标准档（100%）不挂这个类，完全走宿主原生 36px 控件 / 18px 图标。 */
html.${NS}-rail-narrow [data-sidebar-collapsed] [class*="railIn"]{padding-top:calc(18px * var(--dsh-cockpit-rail-s,1))!important;padding-bottom:calc(6px * var(--dsh-cockpit-rail-s,1))!important;padding-left:calc(10px * var(--dsh-cockpit-rail-s,1))!important;padding-right:calc(10px * var(--dsh-cockpit-rail-s,1))!important;}
html.${NS}-rail-narrow [data-sidebar-collapsed] [class*="railIn"] [class*="logoRow"]{height:calc(36px * var(--dsh-cockpit-rail-s,1))!important;}
html.${NS}-rail-narrow [data-sidebar-collapsed] [class*="railIn"] button[class*="iconButton"],
html.${NS}-rail-narrow [data-sidebar-collapsed] [class*="railIn"] button[class*="panelRow"],
html.${NS}-rail-narrow [data-sidebar-collapsed] [class*="railIn"] button[class*="newSession"],
html.${NS}-rail-narrow [data-sidebar-collapsed] [class*="railIn"] button[class*="searchButton"]{width:calc(36px * var(--dsh-cockpit-rail-s,1))!important;height:calc(36px * var(--dsh-cockpit-rail-s,1))!important;min-width:0!important;min-height:0!important;}
/* 搜索按钮的 36px 外层容器也要跟着缩，否则容器仍 36px 会把 24px 按钮顶得偏右、并且溢出轨道。 */
html.${NS}-rail-narrow [data-sidebar-collapsed] [class*="railIn"] div:has(> button[class*="searchButton"]){width:calc(36px * var(--dsh-cockpit-rail-s,1))!important;height:calc(36px * var(--dsh-cockpit-rail-s,1))!important;}
/* 工作区分组标题头宿主默认 36px 高、按钮在其中垂直居中留出 ~5.8px 上下内距；收窄时压到与按钮同高，消掉这段多余竖向留白。 */
html.${NS}-rail-narrow [data-sidebar-collapsed] [class*="railIn"] [data-sidebar-workspace-header]{height:calc(36px * var(--dsh-cockpit-rail-s,1))!important;}
html.${NS}-rail-narrow [data-sidebar-collapsed] [class*="railIn"] [class*="logoRow"] svg,
html.${NS}-rail-narrow [data-sidebar-collapsed] [class*="railIn"] [class*="newSession"] svg,
html.${NS}-rail-narrow [data-sidebar-collapsed] [class*="railIn"] [class*="panelList"] svg,
html.${NS}-rail-narrow [data-sidebar-collapsed] [class*="railIn"] [class*="regionArea"] svg{transform:scale(var(--dsh-cockpit-rail-s,1));transform-origin:center center;}
/* 底部设置/头像不是固定 36px 按钮，用 zoom 整体按同一比例缩，宽度反向补偿以保持占满轨道。 */
html.${NS}-rail-narrow [data-sidebar-collapsed] [class*="railIn"] [class*="settingsArea"],
html.${NS}-rail-narrow [data-sidebar-collapsed] [class*="railIn"] [class*="footerActions"]{zoom:var(--dsh-cockpit-rail-s,1);width:36px!important;height:auto!important;}
/* 元素上下间距三档：统一改 logoRow / New Session / panelList / 工作区分组头 / 搜索 / footArea 的竖向留白。 */
html.${NS}-rail-spacing [data-sidebar-collapsed] [class*="railIn"] [class*="logoRow"]{margin-bottom:var(--dsh-cockpit-rail-gap,12px)!important;}
html.${NS}-rail-spacing [data-sidebar-collapsed] [class*="railIn"] [class*="newSessionRow"]{margin-bottom:var(--dsh-cockpit-rail-gap,12px)!important;}
/* panelList 到下方工作区分组的视觉间距已由 panelList 末尾 hidden moreAnchor 的 gap 提供，这里 margin-bottom 归零，避免与 gap 叠加翻倍。 */
html.${NS}-rail-spacing [data-sidebar-collapsed] [class*="railIn"] [class*="panelList"]{gap:var(--dsh-cockpit-rail-gap,12px)!important;margin-bottom:0!important;}
html.${NS}-rail-spacing [data-sidebar-collapsed] [class*="railIn"] [data-sidebar-workspace-header]{margin-bottom:var(--dsh-cockpit-rail-gap,12px)!important;}
html.${NS}-rail-spacing [data-sidebar-collapsed] [class*="railIn"] div:has(> button[class*="searchButton"]){margin-bottom:var(--dsh-cockpit-rail-gap,12px)!important;}
html.${NS}-rail-spacing [data-sidebar-collapsed] [class*="railIn"] [class*="footArea"]{gap:var(--dsh-cockpit-rail-gap,12px)!important;}
/* 队列保险箱：输入框上方的一条提醒（数据按 sessionId 隔离） */
/* 队列保险箱提醒条：宽度、居中、贴输入框的规则照抄宿主 QueueDock 的 .dock，
   于是它正好落在官方队列条原本占的位置，而不是 composerStack 的左缘。
   表面照抄官方 .panel 的 :before/:after（specific-menu 底 + 半透明描边 + 上方圆角）。 */
.${NS}-qv{box-sizing:border-box;width:calc(100% - var(--dsh-composer-side-clearance,16px) - var(--dsh-composer-side-clearance,16px) - var(--dsh-composer-dock-inset,8px) - var(--dsh-composer-dock-inset,8px));max-width:calc(var(--dsh-composer-card-max-width,952px) - var(--dsh-composer-dock-inset,8px) - var(--dsh-composer-dock-inset,8px));margin:0 auto calc(0px - var(--dsh-composer-stack-gap,6px) - 3px);padding:0 var(--dsh-composer-dock-inset,8px);flex:none;display:flex;align-items:center;gap:6px;position:relative;}
.${NS}-qv-chip{position:relative;isolation:isolate;display:flex;align-items:center;gap:7px;box-sizing:border-box;flex:0 1 auto;min-width:0;max-width:100%;height:30px;border:.5px solid var(--dsw-alias-border-l1,rgba(128,128,128,.28));border-radius:999px;padding:0 12px 0 10px;background:var(--dsw-specific-menu,var(--dsw-alias-bg-layer-2,#fff));color:var(--dsw-alias-label-primary,#ececf0);text-align:left;cursor:pointer;font:var(--dsw-font-xs-13,13px/20px system-ui);box-shadow:var(--dsw-elevation-prominent,0 2px 8px rgba(0,0,0,.08));transition:background .12s ease,color .12s ease;}
.${NS}-qv-chip:before{display:none;}
.${NS}-qv-chip:after{display:none;}
.${NS}-qv-chip:hover{background:rgba(127,127,127,.12);}
.${NS}-qv-chip:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:2px;}
.${NS}-qv-chip:disabled{cursor:default;opacity:.6;}
.${NS}-qv-chip[data-state="error"]{background:color-mix(in srgb,var(--dsw-alias-state-danger-primary,#e5534b) 14%,transparent);color:var(--dsw-alias-state-danger-primary,#e5534b);}
.${NS}-qv-caret{flex:none;font-size:10px;line-height:1;opacity:.75;transform:translateY(-1px);}
.${NS}-qv-glyph{flex:none;display:inline-flex;align-items:center;justify-content:center;width:14px;height:14px;font-size:11px;line-height:1;color:var(--dsw-alias-state-business-primary,var(--dsw-alias-brand-primary,#4c8dff));}
.${NS}-qv-text{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.${NS}-qv[data-open="1"] .${NS}-qv-chip,.${NS}-qv[data-open="1"] .${NS}-qv-ignore{visibility:hidden;}
.${NS}-qv-ignore{flex:none;height:28px;padding:0 8px;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-tertiary,#9b9ba3);font:inherit;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;cursor:pointer;}
.${NS}-qv-ignore:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-qv-ignore:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:1px;}
.${NS}-qv-ignore:disabled{opacity:.45;cursor:not-allowed;}
/* 空队列二次确认层：浮在提醒条上方，照抄宿主菜单底 + 描边 + 阴影 */
.${NS}-qv-confirm{position:absolute;left:0;right:0;bottom:calc(100% + 8px);z-index:40;box-sizing:border-box;display:flex;flex-direction:column;gap:8px;padding:12px 14px;border-radius:var(--dsw-radius-lg,16px);border:.5px solid var(--dsw-alias-border-l1,rgba(128,128,128,.28));background:var(--dsw-specific-menu,var(--dsw-alias-bg-layer-2,#232324));backdrop-filter:var(--dsw-menu-backdrop-filter,none);box-shadow:var(--dsw-elevation-prominent,0 6px 20px rgba(0,0,0,.22));color:var(--dsw-alias-label-primary,#ececf0);font:var(--dsw-font-xs-13,13px/20px system-ui);}
.${NS}-qv-confirm-title{font-weight:600;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-qv-confirm-text{color:var(--dsw-alias-label-secondary,#b6b6be);}
.${NS}-qv-confirm-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:2px;}
.${NS}-qv-confirm-btn{height:28px;padding:0 12px;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-secondary,#b6b6be);font:inherit;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;cursor:pointer;}
.${NS}-qv-confirm-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-qv-confirm-btn:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:1px;}
.${NS}-qv-confirm-btn[data-variant="primary"]{background:color-mix(in srgb,var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,#4c8dff)) 40%,transparent);color:var(--dsw-alias-state-business-primary,var(--dsw-alias-brand-primary,#4c8dff));}
.${NS}-qv-confirm-btn[data-variant="primary"]:hover{background:color-mix(in srgb,var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,#4c8dff)) 54%,transparent);}
.${NS}-qv-mark{display:inline-flex;flex:none;align-items:center;justify-content:center;width:22px;height:22px;margin-right:2px;color:var(--dsw-alias-state-success-primary,#3fae6a);opacity:.9;cursor:default;}
.${NS}-qv-mark svg{display:block;width:14px;height:14px;}
.${NS}-qv-mark:hover{opacity:1;}
.${NS}-qv-fork{display:inline-flex;flex:none;align-items:center;justify-content:center;width:22px;height:22px;margin-right:2px;border:none;background:transparent;border-radius:var(--dsw-radius-sm,6px);color:var(--dsw-alias-label-tertiary,#9b9ba3);opacity:.5;cursor:pointer;padding:0;font:inherit;font-size:14px;line-height:1;transition:opacity .12s ease,color .12s ease;}
.${NS}-qv-fork svg{display:block;width:14px;height:14px;}
.${NS}-qv-fork:hover{opacity:1;color:var(--dsw-alias-state-business-primary,#5b8cff);background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));}
.${NS}-qv-fork:focus-visible{opacity:1;outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:-2px;}
.${NS}-qv-fork[data-busy="1"]{opacity:1;cursor:default;color:var(--dsw-alias-state-business-primary,#5b8cff);}
.${NS}-qv-fork[data-busy="1"] .${NS}-qv-fork-glyph{display:inline-block;animation:dsh-cockpit-qv-spin .8s linear infinite;}
.${NS}-qv-run,.${NS}-qv-pull{display:inline-flex;flex:none;align-items:center;justify-content:center;width:22px;height:22px;margin-right:2px;border:none;background:transparent;border-radius:var(--dsw-radius-sm,6px);color:var(--dsw-alias-label-tertiary,#9b9ba3);opacity:.5;cursor:pointer;padding:0;font:inherit;font-size:13px;line-height:1;transition:opacity .12s ease,color .12s ease;}
.${NS}-qv-run:hover{opacity:1;color:var(--dsw-alias-state-success-primary,#3fae6a);background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));}
.${NS}-qv-pull:hover{opacity:1;color:var(--dsw-alias-state-business-primary,#5b8cff);background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));}
.${NS}-qv-run:focus-visible,.${NS}-qv-pull:focus-visible{opacity:1;outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:-2px;}
@keyframes dsh-cockpit-qv-spin{to{transform:rotate(360deg);}}
.${NS}-qv-flash{position:fixed;z-index:10001;pointer-events:none;padding:6px 10px;border-radius:var(--dsw-radius-sm,6px);background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base,#232324));box-shadow:var(--dsw-elevation-prominent,0 6px 20px rgba(0,0,0,.22));color:var(--dsw-alias-label-primary,#ececf0);font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;max-width:260px;}
.${NS}-qv-flash[data-tone="error"]{color:var(--dsw-alias-state-danger-primary,#e5534b);}
.${NS}-qv-flash[data-tone="warn"]{color:var(--dsw-alias-state-warn-primary,#e0a200);}
.${NS}-qv-tip{position:fixed;z-index:10004;pointer-events:none;white-space:nowrap;padding:5px 9px;border:0;border-radius:var(--dsw-radius-sm,6px);background-color:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base,#232324));box-shadow:var(--dsw-elevation-prominent,0 6px 20px rgba(0,0,0,.22));color:var(--dsw-alias-label-primary,#ececf0);font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;}
/* 队列保险箱「可放回清单」：portal 到 body 的独立浮层，贴在提醒条上方，列表可滚动 */
.${NS}-qv-panel{position:fixed;z-index:10002;box-sizing:border-box;display:flex;flex-direction:column;overflow:hidden;border-radius:var(--dsw-radius-lg,16px);border:.5px solid var(--dsw-alias-border-l1,rgba(128,128,128,.28));background:var(--dsw-specific-menu,var(--dsw-alias-bg-layer-2,#232324));backdrop-filter:var(--dsw-menu-backdrop-filter,none);box-shadow:var(--dsw-elevation-prominent,0 6px 20px rgba(0,0,0,.22));color:var(--dsw-alias-label-primary,#ececf0);font:var(--dsw-font-xs-13,13px/20px system-ui);}
.${NS}-qv-panel-head{flex:none;display:flex;align-items:center;gap:8px;padding:9px 10px 4px 13px;}
.${NS}-qv-panel-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-qv-panel-count{flex:none;min-width:18px;height:18px;padding:0 6px;border-radius:9px;background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.14));color:var(--dsw-alias-label-secondary,#b6b6be);font-size:11px;line-height:18px;text-align:center;font-variant-numeric:tabular-nums;}
.${NS}-qv-panel-close{flex:none;width:24px;height:24px;display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-tertiary,#9b9ba3);font:inherit;font-size:16px;line-height:1;cursor:pointer;padding:0;}
.${NS}-qv-panel-close:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-qv-panel-putall{flex:none;display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;padding:0;border:0;border-radius:var(--dsw-radius-sm,6px);background:color-mix(in srgb,var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,#4c8dff)) 40%,transparent);color:var(--dsw-alias-state-business-primary,var(--dsw-alias-brand-primary,#4c8dff));cursor:pointer;transition:background .12s ease;}
.${NS}-qv-panel-putall .${NS}-qv-icon{width:13px;height:13px;}
.${NS}-qv-panel-putall[data-busy="1"] .${NS}-qv-icon{animation:dsh-cockpit-qv-spin .8s linear infinite;}
.${NS}-qv-panel-putall:hover{background:color-mix(in srgb,var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,#4c8dff)) 54%,transparent);}
.${NS}-qv-panel-putall:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:1px;}
.${NS}-qv-panel-putall:disabled{opacity:.45;cursor:not-allowed;}
.${NS}-qv-panel-close:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:1px;}
.${NS}-qv-panel-list{flex:1;min-height:0;overflow:auto;padding:1px 4px 4px;display:flex;flex-direction:column;gap:1px;}
.${NS}-qv-item{box-sizing:border-box;display:flex;flex-direction:column;gap:4px;padding:2px 4px 2px 8px;border-radius:var(--dsw-radius-md,10px);background:transparent;transition:background .1s ease;}
.${NS}-qv-item:hover{background:rgba(127,127,127,.08);}
.${NS}-qv-item[data-busy="1"]{opacity:.6;}
.${NS}-qv-item[data-busy="1"]:hover{background:transparent;}
.${NS}-qv-item-head{display:flex;align-items:center;gap:6px;min-width:0;min-height:24px;}
.${NS}-qv-item[data-expanded="1"] .${NS}-qv-item-head{align-items:flex-start;}
.${NS}-qv-item-idx{flex:none;width:13px;color:var(--dsw-alias-label-tertiary,#9b9ba3);font-size:11px;line-height:16px;text-align:left;font-variant-numeric:tabular-nums;}
.${NS}-qv-item-body{flex:1;min-width:0;display:flex;flex-direction:column;}
.${NS}-qv-item-text{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--dsw-alias-label-primary,#ececf0);font-size:var(--dsw-font-xs-13-font-size,13px);line-height:18px;}
.${NS}-qv-item-text[data-clamped="0"]{white-space:pre-wrap;word-break:break-word;overflow:visible;}
.${NS}-qv-item-more{flex:none;display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;padding:0;border:0;border-radius:var(--dsw-radius-sm,4px);background:transparent;color:var(--dsw-alias-label-tertiary,#9b9ba3);cursor:pointer;}
.${NS}-qv-item-more:hover{background:rgba(127,127,127,.13);color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-qv-item-more:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:1px;}
.${NS}-qv-item-actions{flex:none;display:flex;align-items:center;gap:0;}
.${NS}-qv-item-imgs{display:flex;flex-wrap:wrap;gap:6px;padding-left:19px;}
.${NS}-qv-thumb-wrap{position:relative;flex:none;display:inline-flex;}
.${NS}-qv-thumb-count{position:absolute;right:-4px;bottom:-4px;min-width:14px;height:14px;padding:0 3px;box-sizing:border-box;border-radius:999px;border:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.25));background:var(--dsw-alias-bg-layer-2,#232324);color:var(--dsw-alias-label-secondary,#b6b6be);font-size:10px;line-height:14px;text-align:center;font-variant-numeric:tabular-nums;}
.${NS}-qv-thumb{flex:none;width:32px;height:32px;box-sizing:border-box;border-radius:var(--dsw-radius-sm,6px);border:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.25));background:var(--dsw-alias-bg-base,#1b1b1d);overflow:hidden;padding:0;cursor:zoom-in;transition:border-color .12s ease;}
.${NS}-qv-thumb img{display:block;width:100%;height:100%;object-fit:cover;}
.${NS}-qv-thumb[data-state="loading"]{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));cursor:default;}
.${NS}-qv-thumb[data-state="failed"]{display:flex;align-items:center;justify-content:center;padding:0;color:var(--dsw-alias-label-tertiary,#9b9ba3);cursor:default;}
.${NS}-qv-thumb-x{width:18px;height:18px;opacity:.75;}
.${NS}-qv-item-btn,.${NS}-qv-panel-btn{flex:none;height:26px;padding:0 10px;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-state-business-primary,var(--dsw-alias-brand-primary,#4c8dff));font:inherit;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;cursor:pointer;transition:background .12s ease;}
.${NS}-qv-item-btn:hover,.${NS}-qv-panel-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-qv-item-btn:focus-visible,.${NS}-qv-panel-btn:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:1px;}
.${NS}-qv-item-btn:disabled,.${NS}-qv-panel-btn:disabled{opacity:.5;cursor:not-allowed;}
.${NS}-qv-item-btn[data-variant="primary"],.${NS}-qv-panel-btn[data-variant="primary"]{background:color-mix(in srgb,var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,#4c8dff)) 40%,transparent);color:var(--dsw-alias-state-business-primary,var(--dsw-alias-brand-primary,#4c8dff));padding:0 12px;}
.${NS}-qv-item-btn[data-variant="primary"]:hover,.${NS}-qv-panel-btn[data-variant="primary"]:hover{background:color-mix(in srgb,var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary,#4c8dff)) 54%,transparent);}
.${NS}-qv-icon{display:block;width:14px;height:14px;flex:none;}
.${NS}-qv-icon-btn{flex:none;display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;padding:0;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-tertiary,#9b9ba3);cursor:pointer;transition:background .12s ease,color .12s ease;}
.${NS}-qv-icon-btn{flex:none;display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;padding:0;border:0;border-radius:var(--dsw-radius-sm,6px);background:transparent;color:var(--dsw-alias-label-tertiary,#9b9ba3);cursor:pointer;transition:background .12s ease,color .12s ease;}
.${NS}-qv-icon-btn:hover{background:rgba(127,127,127,.13);color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-qv-icon-btn:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:1px;}
.${NS}-qv-icon-btn:disabled{opacity:.45;cursor:not-allowed;}
.${NS}-qv-icon-btn[data-variant="danger"]:hover{background:color-mix(in srgb,var(--dsw-alias-state-danger-primary,#e5534b) 12%,transparent);color:var(--dsw-alias-state-danger-primary,#e5534b);}
.${NS}-qv-icon-btn[data-armed="1"],.${NS}-qv-icon-btn[data-armed="1"]:hover{background:color-mix(in srgb,var(--dsw-alias-state-danger-primary,#e5534b) 16%,transparent);color:var(--dsw-alias-state-danger-primary,#e5534b);}
.${NS}-qv-icon{display:block;width:15px;height:15px;}
.${NS}-qv-panel-foot{flex:none;display:flex;align-items:center;gap:8px;padding:7px 12px 7px 14px;border-top:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.18));}
.${NS}-qv-panel-note{flex:1;min-width:0;color:var(--dsw-alias-label-tertiary,#9b9ba3);font-size:11px;line-height:16px;}
.${NS}-qv-panel-note[data-tone="error"]{color:var(--dsw-alias-state-danger-primary,#e5534b);}
/* 空队列确认：在面板底部原位展开（不再浮在提醒条上方） */
.${NS}-qv-confirm-inline{position:static;left:auto;right:auto;bottom:auto;z-index:auto;border:0;border-radius:0;background:transparent;box-shadow:none;padding:0;gap:6px;width:auto;}
/* 图片大图预览 */
.${NS}-qv-preview{position:fixed;inset:0;z-index:10003;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(0,0,0,.72);cursor:zoom-out;}
.${NS}-qv-preview img{max-width:100%;max-height:100%;border-radius:var(--dsw-radius-md,8px);box-shadow:0 12px 48px rgba(0,0,0,.5);}
/* 会话底色（功能 E）：色值只走行内 --dsh-cockpit-tint，静态规则只负责形状 */
.${NS}-row-wrap{position:relative;display:flex;align-items:center;gap:2px;border-radius:var(--dsw-radius-md,8px);}
/* m03255：下拉同步左栏 9edaf4a——伪元素圆角染色块（渐变块行中部左缘必是直线，圆角只能靠伪元素载体） */
.${NS}-row-wrap.${NS}-row-tinted.${NS}-row-tinted-current .${NS}-row{font-weight:600;}
.${NS}-row-wrap > .${NS}-row{flex:1;min-width:0;}
.${NS}-row-tint-btn{flex:none;width:22px;height:26px;display:inline-flex;align-items:center;justify-content:center;border:none;background:transparent;border-radius:var(--dsw-radius-sm,6px);color:var(--dsh-cockpit-tint,var(--dsw-alias-label-primary,#ececf0));cursor:pointer;font-size:14px;line-height:1;padding:0;opacity:.8;transition:opacity .12s ease;}
.${NS}-row-wrap:hover > .${NS}-row-tint-btn,.${NS}-row-wrap:focus-within > .${NS}-row-tint-btn{opacity:1;}
.${NS}-row-tint-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));color:var(--dsh-cockpit-tint,var(--dsw-alias-label-primary,#ececf0));}
.${NS}-row-tint-btn:focus-visible{opacity:1;outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:-2px;}
.${NS}-tint-dot{flex:none;display:inline-block;width:12px;height:12px;border-radius:50%;box-shadow:inset 0 0 0 1px rgba(0,0,0,.14);}
.${NS}-row-tint-marker{flex:none;display:inline-flex;align-items:center;justify-content:center;width:15px;height:15px;margin-left:2px;color:var(--dsh-cockpit-tint,var(--dsw-alias-label-tertiary,#9b9ba3));}
.${NS}-row-tint-marker svg{display:block;width:15px;height:15px;}
.${NS}-row-tint-marker-hover{border:none;background:transparent;padding:0;cursor:pointer;width:20px;height:20px;margin-left:4px;border-radius:var(--dsw-radius-sm,6px);}
.${NS}-row-tint-marker-hover:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));}
/* 左侧会话行「整行铺色」（2026-11-19 用户改回整行底色）：宿主行自带 radius:12px，背景自动裁圆角；浓度走 --dsh-cockpit-tint-a */
[data-row-key^="session:"].${NS}-tinted-row{background:color-mix(in srgb,var(--dsh-cockpit-tint) var(--dsh-cockpit-tint-a,16%),transparent) !important;}
/* 激活会话「磨砂玻璃凸显」（独立开关 → html.${NS}-glass-on）；未设色用中性玻璃，设了色掺本色 */
html.${NS}-glass-on [data-row-key^="session:"].${NS}-glass-row{background:color-mix(in srgb,var(--dsw-alias-bg-layer-3,#ffffff) 32%,transparent) !important;backdrop-filter:blur(16px) saturate(160%);-webkit-backdrop-filter:blur(16px) saturate(160%);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsw-alias-label-primary,#ffffff) 18%,transparent),inset 0 1px 0 0 color-mix(in srgb,#ffffff 34%,transparent),0 1px 2px rgba(0,0,0,.10) !important;}
html.${NS}-glass-on [data-row-key^="session:"].${NS}-glass-row.${NS}-tinted-row{background:color-mix(in srgb,var(--dsh-cockpit-tint) 26%,transparent) !important;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsh-cockpit-tint) 46%,transparent),inset 0 1px 0 0 color-mix(in srgb,#ffffff 30%,transparent),0 1px 2px rgba(0,0,0,.12) !important;}
.${NS}-tint-menu-item{display:flex;align-items:center;gap:8px;width:100%;min-height:34px;padding:6px 8px;border:none;background:transparent;color:var(--dsh-cockpit-tint,var(--dsw-alias-label-primary,#ececf0));font:inherit;font-size:13px;text-align:left;cursor:pointer;border-radius:var(--dsw-radius-md,8px);}
.${NS}-tint-menu-item:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));color:var(--dsh-cockpit-tint,var(--dsw-alias-label-primary,#ececf0));}
.${NS}-tint-panel{position:fixed;z-index:${OVERLAY_TOP_Z + 10};width:236px;background:var(--dsw-specific-menu,var(--dsw-alias-bg-base,Canvas));backdrop-filter:var(--dsw-menu-backdrop-filter,blur(18px));-webkit-backdrop-filter:var(--dsw-menu-backdrop-filter,blur(18px));box-shadow:var(--dsw-elevation-prominent,0 10px 32px rgba(0,0,0,.28));border-radius:var(--dsw-radius-lg,16px);padding:10px;color:var(--dsw-alias-label-secondary,#c9c9cf);font-size:13px;line-height:18px;}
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
.${NS}-theme-palette{display:grid;grid-template-columns:124px minmax(0,1fr);column-gap:14px;padding:2px 0 14px;border-bottom:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));}
.${NS}-theme-palette.${NS}-theme-embedded{display:block;padding:0;border-bottom:none;}
.${NS}-theme-embedded .${NS}-theme-content{display:block;}
.${NS}-theme-embedded .${NS}-theme-sec{border-bottom:none;padding:0;}
/* 主题页两栏：左侧分区目录（等高标签、滚动高亮），右侧内容 */
.${NS}-theme-toc{position:sticky;top:8px;align-self:flex-start;display:flex;flex-direction:column;gap:2px;padding-top:2px;}
.${NS}-theme-toc-item{appearance:none;border:0;background:transparent;text-align:left;cursor:pointer;font:inherit;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:15px;color:var(--dsw-alias-label-secondary,#c9c9cf);padding:4px 8px;border-radius:8px;height:38px;box-sizing:border-box;display:flex;align-items:center;overflow:hidden;transition:background .15s ease,color .15s ease;}
.${NS}-theme-toc-item:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary,#ececf0) 8%,transparent);color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-theme-toc-item-active{color:var(--dsw-alias-label-primary,#ececf0);font-weight:600;background:color-mix(in srgb,var(--dsw-brand-primary,#4c8dff) 14%,transparent);}
.${NS}-theme-content{min-width:0;display:flex;flex-direction:column;}
.${NS}-theme-sec{padding:2px 0 16px;border-bottom:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.14));}
.${NS}-theme-sec:first-child{padding-top:0;}
.${NS}-theme-sec:last-child{border-bottom:none;padding-bottom:2px;}
.${NS}-theme-sec>.${NS}-tint-label{margin:2px 0 0;}
@media (max-width:560px){.${NS}-theme-palette{grid-template-columns:1fr;}.${NS}-theme-toc{position:static;flex-direction:row;flex-wrap:wrap;gap:6px;margin-bottom:8px;padding-top:0;}.${NS}-theme-toc-item{min-height:0;padding:4px 8px;}}
/* 预设色卡片（参考官方主题市场形态）：迷你界面预览 + 下方色名，选中卡描边用该卡自己的 accent 色 */
.${NS}-theme-cards{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;}
/* fx 3 张 / 质感 4 张：auto-fit 满铺整行，卡片不窄不挤 */
.${NS}-fx-cards{grid-template-columns:repeat(auto-fit,minmax(88px,1fr));gap:10px;}
/* 6/8 个选项的区（质感/发光/边框）固定三列：与只有 3 个选项的区同宽，避免出现 5+1 的孤行 */
.${NS}-fx-cards-3{grid-template-columns:repeat(3,minmax(0,1fr));}
.${NS}-distro-cards{grid-template-columns:repeat(4,1fr);gap:10px;}
.${NS}-theme-cards.${NS}-cols-3{grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;}
.${NS}-theme-card{display:flex;flex-direction:column;align-items:center;gap:7px;padding:7px 9px 8px;border:1.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.25));border-radius:var(--dsw-radius-md,12px);background:transparent;cursor:pointer;overflow:hidden;transition:border-color .15s,transform .2s cubic-bezier(.34,1.56,.64,1),box-shadow .2s;}
.${NS}-theme-card:hover{border-color:var(--dsw-alias-label-tertiary,rgba(128,128,128,.45));transform:translateY(-2px);box-shadow:0 6px 16px rgba(0,0,0,.12);}
.${NS}-theme-card[data-active="1"]{border-color:var(--card-accent,var(--dsw-alias-brand-primary,#4c8dff));box-shadow:0 0 0 1px var(--card-accent,var(--dsw-alias-brand-primary,#4c8dff));}
@media (prefers-reduced-motion: reduce){.${NS}-theme-card{transition:border-color .15s;transform:none;box-shadow:none;}}
/* 预览表面统一走「玻璃」而非纯白 bg-layer-1：亮色半透主题下纯白=死白块（用户反馈），
   改 42% bg-layer-3 + blur8 + 发丝描边，深浅自动翻转，贴合面板玻璃质感。 */
.${NS}-theme-pv{box-sizing:border-box;width:100%;height:56px;background:color-mix(in srgb,var(--dsw-alias-bg-layer-3,#ffffff) 42%,transparent);backdrop-filter:blur(8px) saturate(115%);-webkit-backdrop-filter:blur(8px) saturate(115%);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsw-alias-border-l2,rgba(128,128,128,.25)) 45%,transparent);border-radius:8px;display:flex;flex-direction:column;justify-content:center;gap:6px;padding:0 14px;}
.${NS}-theme-pv-line{height:5px;border-radius:2.5px;flex:none;}
.${NS}-theme-pv-title{width:58%;background:var(--dsw-alias-label-primary,#333);}
.${NS}-theme-pv-body{width:80%;background:var(--dsw-alias-label-tertiary,#bbb);}
.${NS}-theme-pv-accent{width:38%;background:var(--pv-accent-l);}
body[data-ds-dark-theme] .${NS}-theme-pv-accent{background:var(--pv-accent-d);}
.${NS}-theme-card-label{font-size:12px;line-height:16px;color:var(--dsw-alias-label-secondary,#888);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;}
/* 效果预览卡（fx / 质感 / 背景预设共用框架）：预览区画真实材质小样 */
.${NS}-fx-pv{box-sizing:border-box;width:100%;height:56px;border-radius:8px;overflow:hidden;display:flex;align-items:center;justify-content:center;position:relative;}
.${NS}-fx-pv-canvas{box-sizing:border-box;width:100%;height:100%;background:color-mix(in srgb,var(--dsw-alias-bg-layer-3,#ffffff) 42%,transparent);backdrop-filter:blur(8px) saturate(115%);-webkit-backdrop-filter:blur(8px) saturate(115%);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsw-alias-border-l2,rgba(128,128,128,.25)) 40%,transparent);display:flex;align-items:center;justify-content:center;position:relative;}
.${NS}-fx-none-line{width:46%;height:5px;border-radius:2.5px;background:var(--dsw-alias-label-tertiary,#bbb);}
.${NS}-fx-solid-block{width:70%;height:52%;border-radius:6px;background:var(--dsw-alias-label-secondary,#888);box-shadow:inset 0 0 0 .5px rgba(0,0,0,.06);}
body[data-ds-dark-theme] .${NS}-fx-solid-block{background:var(--dsw-alias-label-secondary,#bbb);}
/* 输入框边框小样：默认=宿主细描边（内阴影模拟），虚线=主题色虚线 */
.${NS}-cb-sample{box-sizing:border-box;width:64%;height:44%;border-radius:8px;background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:inset 0 0 0 1px rgba(128,128,128,.4);}
.${NS}-cb-sample-dashed{box-shadow:none;border:1.5px dashed var(--dsw-alias-brand-primary,#4c8dff);}
.${NS}-cb-solid{box-shadow:none;border:1.5px solid var(--dsw-alias-brand-primary,#4c8dff);}
.${NS}-cb-dotted{box-shadow:none;border:1.5px dotted var(--dsw-alias-brand-primary,#4c8dff);}
.${NS}-cb-glow{box-shadow:0 0 10px color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 50%,transparent);border:1.5px solid var(--dsw-alias-brand-primary,#4c8dff);}
.${NS}-cb-double{box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 40%,transparent);border:1.5px solid var(--dsw-alias-brand-primary,#4c8dff);outline:1.5px solid color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 35%,transparent);outline-offset:2px;}
.${NS}-cb-gradient{border:1.5px solid transparent;background:linear-gradient(var(--dsw-alias-bg-layer-1,#fff),var(--dsw-alias-bg-layer-1,#fff)) padding-box,linear-gradient(135deg,var(--dsw-alias-brand-primary,#4c8dff),color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 45%,#a05bff)) border-box;}
.${NS}-cb-corner{box-shadow:none;border:none;background-color:var(--dsw-alias-bg-layer-1,#fff);background-image:linear-gradient(var(--dsw-alias-brand-primary,#4c8dff),var(--dsw-alias-brand-primary,#4c8dff)),linear-gradient(var(--dsw-alias-brand-primary,#4c8dff),var(--dsw-alias-brand-primary,#4c8dff)),linear-gradient(var(--dsw-alias-brand-primary,#4c8dff),var(--dsw-alias-brand-primary,#4c8dff)),linear-gradient(var(--dsw-alias-brand-primary,#4c8dff),var(--dsw-alias-brand-primary,#4c8dff)),linear-gradient(var(--dsw-alias-brand-primary,#4c8dff),var(--dsw-alias-brand-primary,#4c8dff)),linear-gradient(var(--dsw-alias-brand-primary,#4c8dff),var(--dsw-alias-brand-primary,#4c8dff)),linear-gradient(var(--dsw-alias-brand-primary,#4c8dff),var(--dsw-alias-brand-primary,#4c8dff)),linear-gradient(var(--dsw-alias-brand-primary,#4c8dff),var(--dsw-alias-brand-primary,#4c8dff));background-size:12px 2px,2px 12px,12px 2px,2px 12px,12px 2px,2px 12px,12px 2px,2px 12px;background-position:top left,top left,top right,top right,bottom left,bottom left,bottom right,bottom right;background-repeat:no-repeat;}
/* 输入框底部按钮材质小样：玻璃芯片=半透明磨砂片+发丝白边；跟随背景=透明；保持原样=实色 */
.${NS}-cc-sample{box-sizing:border-box;width:46%;height:42%;border-radius:999px;background:rgba(255,255,255,.16);backdrop-filter:blur(6px) saturate(160%);-webkit-backdrop-filter:blur(6px) saturate(160%);border:0;box-shadow:inset 0 1px 0 rgba(255,255,255,.28);}
body[data-ds-dark-theme] .${NS}-cc-sample{background:rgba(255,255,255,.10);}
.${NS}-cc-sample-clear{background:transparent;border-color:transparent;box-shadow:none;backdrop-filter:none;-webkit-backdrop-filter:none;}
.${NS}-cc-sample-off{background:var(--dsw-alias-bg-module-platform,#f5f6f7);border:0;box-shadow:none;backdrop-filter:none;-webkit-backdrop-filter:none;}
/* 毛玻璃小样：真 backdrop-filter 糊住卡片彩晕 */
.${NS}-fx-glass{box-sizing:border-box;width:70%;height:52%;border-radius:6px;background:rgba(255,255,255,.42);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);display:flex;align-items:center;padding:0 10px;box-shadow:inset 0 1px 0 rgba(255,255,255,.35);}
body[data-ds-dark-theme] .${NS}-fx-glass{background:rgba(30,30,36,.48);}
.${NS}-fx-glass-line{width:60%;height:4px;border-radius:2px;background:var(--dsw-alias-label-secondary,#888);}
/* 液态玻璃小样：糊得更狠 + 边缘高光双描 */
.${NS}-fx-glass-liquid{backdrop-filter:blur(9px) saturate(1.4);-webkit-backdrop-filter:blur(9px) saturate(1.4);box-shadow:inset 0 1px 0 rgba(255,255,255,.55),inset 0 -1px 0 rgba(0,0,0,.1),0 0 0 .5px rgba(255,255,255,.3);}
/* 质感小样：glow 光圈 / grain、paper 噪点贴图走 inline style（贴图 URL 是 JS 常量） */
.${NS}-tex-grain .${NS}-tex-chip,.${NS}-tex-paper .${NS}-tex-chip,.${NS}-tex-sand .${NS}-tex-chip,.${NS}-tex-grid .${NS}-tex-chip,.${NS}-tex-brushed .${NS}-tex-chip{width:52%;height:44%;border-radius:7px;background:var(--dsw-alias-brand-primary,#4c8dff);}
.${NS}-tex-grid{background-image:repeating-linear-gradient(0deg,rgba(0,0,0,.11) 0 1px,transparent 1px 22px),repeating-linear-gradient(90deg,rgba(0,0,0,.11) 0 1px,transparent 1px 22px);}
body[data-ds-dark-theme] .${NS}-tex-grid{background-image:repeating-linear-gradient(0deg,rgba(255,255,255,.075) 0 1px,transparent 1px 22px),repeating-linear-gradient(90deg,rgba(255,255,255,.075) 0 1px,transparent 1px 22px);}
.${NS}-tex-brushed{background-image:repeating-linear-gradient(45deg,rgba(0,0,0,.07) 0 1px,transparent 1px 4px);}
body[data-ds-dark-theme] .${NS}-tex-brushed{background-image:repeating-linear-gradient(45deg,rgba(255,255,255,.055) 0 1px,transparent 1px 4px);}
/* 发光小样：外发光 / 霓虹环 / 内发光 / 三层极光 / 呼吸动画（芯片色吃 --glow-c=当前主题色） */
.${NS}-glow-soft .${NS}-tex-chip,.${NS}-glow-neon .${NS}-tex-chip,.${NS}-glow-inner .${NS}-tex-chip,.${NS}-glow-aurora .${NS}-tex-chip,.${NS}-glow-pulse .${NS}-tex-chip{width:52%;height:44%;border-radius:7px;background:var(--glow-c,var(--dsw-alias-brand-primary,#4c8dff));}
.${NS}-glow-soft .${NS}-tex-chip{box-shadow:0 0 16px 2px color-mix(in srgb,var(--glow-c) 55%,transparent);}
.${NS}-glow-neon .${NS}-tex-chip{box-shadow:0 0 0 1.5px color-mix(in srgb,var(--glow-c) 85%,transparent),0 0 14px color-mix(in srgb,var(--glow-c) 55%,transparent);}
.${NS}-glow-inner .${NS}-tex-chip{box-shadow:inset 0 0 16px 2px color-mix(in srgb,var(--glow-c) 70%,transparent);}
.${NS}-glow-aurora .${NS}-tex-chip{box-shadow:0 0 0 1px color-mix(in srgb,var(--glow-c) 40%,transparent),0 0 14px color-mix(in srgb,var(--glow-c) 30%,transparent),0 0 26px color-mix(in srgb,var(--glow-c) 22%,transparent);}
.${NS}-glow-pulse .${NS}-tex-chip{animation:${NS}-glow-pv 1.8s ease-in-out infinite;}
@keyframes ${NS}-glow-pv{0%,100%{box-shadow:0 0 10px color-mix(in srgb,var(--glow-c) 18%,transparent);}50%{box-shadow:0 0 22px color-mix(in srgb,var(--glow-c) 45%,transparent);}}
.${NS}-tex-chip{display:block;}
/* 背景预设卡：小样直接铺渐变 */
.${NS}-bg-cards{grid-template-columns:repeat(3,1fr);gap:10px;}.${NS}-distro-cards+.${NS}-bg-cards{margin-top:18px;}
.${NS}-bg-pv{box-sizing:border-box;width:100%;height:56px;border-radius:8px;}
.${NS}-distro-pv{position:relative;overflow:hidden;}
.${NS}-distro-dot{position:absolute;right:6px;bottom:6px;width:12px;height:12px;border-radius:50%;box-shadow:0 0 0 1.5px rgba(255,255,255,.8);}
/* 壁纸说明文字：抬到二级灰 + 低浓度磨砂底兜底（样式规范「描述文案整段」方案②），
   保证任意亮色/花哨壁纸下都可读；表面走 bg-layer-3 token 派生，明暗自动翻转。 */
.${NS}-bg-brand-note{box-sizing:border-box;display:inline-block;max-width:100%;font-size:12px;line-height:17px;color:var(--dsw-alias-label-secondary,#5b6169);margin:2px 0 10px;padding:7px 11px;border-radius:var(--dsw-radius-md,8px);background:color-mix(in srgb,var(--dsw-alias-bg-layer-3,#ffffff) 34%,transparent);border:1px solid color-mix(in srgb,var(--dsw-alias-border-l2,rgba(128,128,128,.25)) 55%,transparent);backdrop-filter:blur(8px) saturate(115%);-webkit-backdrop-filter:blur(8px) saturate(115%);}
.${NS}-bg-group-label{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary,#ececf0);margin:16px 0 6px;}
.${NS}-bg-thumbs{display:grid;grid-template-columns:repeat(auto-fill,minmax(88px,1fr));gap:10px;margin:8px 0 4px;}
.${NS}-bg-thumb{position:relative;width:100%;aspect-ratio:104/70;border-radius:10px;}
.${NS}-bg-thumb-active{box-shadow:0 0 0 2px var(--dsw-alias-brand-primary,#4c8dff);}
.${NS}-bg-thumb-pick{width:100%;height:100%;border:none;padding:0;cursor:pointer;border-radius:10px;background-size:cover;background-position:center;}
.${NS}-bg-thumb-del{position:absolute;top:-5px;right:-5px;width:17px;height:17px;padding:0;border:none;border-radius:50%;background:rgba(0,0,0,.62);color:#fff;font-size:11px;line-height:17px;text-align:center;cursor:pointer;}
.${NS}-bg-thumb-del:hover{background:rgba(0,0,0,.82);}
.${NS}-bg-thumb-badge{position:absolute;right:4px;bottom:2px;min-width:15px;height:15px;padding:0 3px;border-radius:8px;background:rgba(0,0,0,.62);color:#fff;font-size:10px;line-height:15px;text-align:center;pointer-events:none;}
/* 背景区：上传按钮 + 可见度/模糊滑杆 */
.${NS}-bg-custom-row{display:flex;gap:8px;margin:6px 0 2px;}
.${NS}-bg-upload[data-active="1"]{box-shadow:0 0 0 1.5px var(--dsw-alias-brand-primary,#4c8dff);}
.${NS}-bg-slider-row{display:flex;align-items:center;gap:10px;padding:6px 0;}
.${NS}-bg-slider-label{flex:none;width:52px;font-size:12px;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-bg-slider{flex:1;accent-color:var(--dsw-alias-state-business-primary,#4f8cff);height:4px;cursor:pointer;}
.${NS}-bg-slider-val{flex:none;min-width:38px;text-align:right;font-size:12px;color:var(--dsw-alias-label-secondary,#5b6169);font-variant-numeric:tabular-nums;}
/* 自定义主题色行美化（仅主题页作用域，不动队列色板的同名行）：行卡片化底座 */
.${NS}-theme-palette .${NS}-tint-custom-row{gap:8px;box-sizing:border-box;padding:10px 12px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));border-radius:var(--dsw-radius-md,12px);background:color-mix(in srgb,var(--dsw-alias-bg-layer-3,#ffffff) 42%,transparent);backdrop-filter:blur(8px) saturate(115%);-webkit-backdrop-filter:blur(8px) saturate(115%);}
.${NS}-theme-palette .${NS}-tint-color-input{width:32px;height:32px;border-radius:50%;overflow:hidden;box-shadow:0 0 0 1.5px var(--dsw-alias-border-l2,rgba(128,128,128,.25));}
.${NS}-theme-palette .${NS}-tint-color-input::-webkit-color-swatch-wrapper{padding:0;}
.${NS}-theme-palette .${NS}-tint-color-input::-webkit-color-swatch{border:none;border-radius:50%;}
.${NS}-theme-palette .${NS}-tint-hex{height:32px;border-radius:8px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;letter-spacing:.3px;padding:0 10px;background:var(--dsw-alias-bg-layer-1,rgba(128,128,128,.08));transition:border-color .15s;}
.${NS}-theme-palette .${NS}-tint-hex:focus-visible{outline:none;border-color:var(--dsw-alias-brand-primary,#4c8dff);}
.${NS}-theme-palette .${NS}-tint-preview{width:24px;height:24px;border-radius:8px;box-shadow:inset 0 0 0 1px rgba(128,128,128,.3);}
.${NS}-theme-palette .${NS}-tint-btn{height:32px;min-width:76px;border:none;border-radius:8px;background:var(--dsw-alias-brand-primary,#4c8dff);color:#fff;font-weight:500;}
.${NS}-theme-palette .${NS}-tint-btn:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 82%,#fff);}
.${NS}-theme-palette .${NS}-tint-btn:disabled{opacity:.45;cursor:not-allowed;}
.${NS}-tint-icon{flex:none;display:block;}
.${NS}-row-tint-btn svg,.${NS}-tint-menu-item svg,.${NS}-tint-panel-title svg{flex:none;display:block;}
/* 2026-11-11：浮层去掉整行染色块，颜色只由行尾彩色水滴按钮呈现 */
.${NS}-rail-flyout-row{position:relative;}
.${NS}-rail-flyout-row[data-current="1"] .${NS}-rail-flyout-name{font-weight:600;}
.${NS}-rail-flyout-tint{flex:none;display:inline-flex;align-items:center;justify-content:center;width:20px;height:22px;margin-left:2px;border-radius:var(--dsw-radius-sm,6px);color:var(--dsh-cockpit-tint,var(--dsw-alias-label-secondary,#c9c9cf));cursor:pointer;opacity:0;transition:opacity .12s ease;}
.${NS}-rail-flyout-row:hover .${NS}-rail-flyout-tint,.${NS}-rail-flyout-row:focus-within .${NS}-rail-flyout-tint{opacity:.9;}
.${NS}-rail-flyout-tint:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));opacity:1;}
.${NS}-rail-flyout-tint svg{flex:none;display:block;}
/* 2026-11-19：浮层改回整行铺色 + 激活玻璃（浓度/玻璃跟随设置） */
.${NS}-rail-flyout-row-tinted{background:color-mix(in srgb,var(--dsh-cockpit-tint) var(--dsh-cockpit-tint-a,16%),transparent) !important;}
.${NS}-rail-flyout-row-glass{background:color-mix(in srgb,var(--dsw-alias-bg-layer-3,#ffffff) 32%,transparent) !important;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsw-alias-label-primary,#ffffff) 16%,transparent),inset 0 1px 0 0 color-mix(in srgb,#ffffff 30%,transparent);}
.${NS}-rail-flyout-row-glass.${NS}-rail-flyout-row-tinted{background:color-mix(in srgb,var(--dsh-cockpit-tint) 26%,transparent) !important;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsh-cockpit-tint) 44%,transparent),inset 0 1px 0 0 color-mix(in srgb,#ffffff 28%,transparent);}
/* 会话并排展示：拖放区 + 左栏隐藏 + 右侧列容器 + spike 降级提示 */
.${NS}-row-mirror-badge{flex:none;display:inline-flex;align-items:center;gap:2px;margin-left:2px;padding:0 3px;height:15px;border-radius:var(--dsw-radius-xs,4px);background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4f8cff) 12%,transparent);color:var(--dsw-alias-state-business-primary,#4f8cff);}
.${NS}-row-mirror-badge svg{display:block;width:11px;height:11px;}
.${NS}-row-mirror-badge-count{font-size:9px;line-height:11px;font-weight:600;letter-spacing:0;}
.${NS}-archive-layer{position:fixed;inset:0;z-index:10002;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(0,0,0,.34);}
.${NS}-archive-card{box-sizing:border-box;width:min(420px,100%);display:flex;flex-direction:column;gap:8px;padding:20px;border-radius:var(--dsw-radius-lg,16px);border:.5px solid var(--dsw-alias-border-l1,rgba(128,128,128,.28));background:var(--dsw-specific-menu,var(--dsw-alias-bg-layer-2,#232324));backdrop-filter:var(--dsw-menu-backdrop-filter,none);box-shadow:var(--dsw-elevation-prominent,0 6px 20px rgba(0,0,0,.22));color:var(--dsw-alias-label-primary,#ececf0);font:var(--dsw-font-sm-14,14px/22px system-ui);}
.${NS}-archive-title{font-size:15px;line-height:22px;font-weight:600;}
.${NS}-archive-desc{margin:0;color:var(--dsw-alias-label-secondary,#b6b6be);font-size:13px;line-height:20px;}
.${NS}-archive-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:6px;}
.${NS}-archive-btn{appearance:none;height:30px;padding:0 14px;border-radius:var(--dsw-radius-md,10px);border:.5px solid var(--dsw-alias-border-l1,rgba(128,128,128,.28));background:transparent;color:inherit;font:inherit;font-size:13px;cursor:pointer;}
.${NS}-archive-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.14));}
.${NS}-archive-btn-primary{border-color:transparent;background:var(--dsw-alias-state-business-primary,#4f8cff);color:#fff;}
.${NS}-archive-btn-primary:hover{filter:brightness(1.06);background:var(--dsw-alias-state-business-primary,#4f8cff);}
.${NS}-archive-btn:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:2px;}
.${NS}-mirror-hidden{display:none !important;}
.${NS}-drop-backdrop{position:fixed;z-index:79;pointer-events:none;display:none;overflow:hidden;}
.${NS}-drop-dim{position:absolute;background:rgba(15,23,42,.28);}
.${NS}-drop-edge{position:fixed;box-sizing:border-box;border:2px dashed var(--dsw-alias-brand-primary,#4c8dff);border-radius:8px;background:var(--dsw-alias-interactive-bg-hover,rgba(76,141,255,.14));box-shadow:inset 0 0 0 1px rgba(76,141,255,.18);z-index:80;pointer-events:none;display:none;transition:none;}
.${NS}-dragging-disabled, .${NS}-dragging-disabled *{cursor:not-allowed !important;}
.${NS}-drop-edge-disabled{border-color:#f87171;background:rgba(248,113,113,.12);box-shadow:inset 0 0 0 1px rgba(248,113,113,.22);}
.${NS}-drop-edge-disabled::after{content:"会话本身无法重复显示";position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);padding:6px 12px;border-radius:8px;background:rgba(127,29,29,.92);color:#fff;font-size:12px;line-height:1;white-space:nowrap;letter-spacing:.02em;}
html.${NS}-sidebar-booting [class*="sidebarCol"]{visibility:hidden!important;}
html.${NS}-sidebar-booting [class*="sidebarCol"],html.${NS}-sidebar-booting [class*="frame"]{transition:none!important;}
html.${NS}-mirror-instant [class*="frame"]{transition:none!important;}
html.${NS}-mirror-instant [data-sidebar-right-open],html.${NS}-mirror-instant [data-sidebar-right-opening],html.${NS}-mirror-instant [data-dockkit-divider],html.${NS}-mirror-instant [data-dockkit-host=dock]{transition:none!important;}
.${NS}-mirror-tab{display:flex;flex-direction:column;height:100%;min-height:0;overflow:hidden;}
.${NS}-mirror-tab > *{flex:1 1 auto;min-height:0;}
.${NS}-mirror-fallback{display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:8px;height:100%;min-height:0;padding:24px;box-sizing:border-box;color:var(--dsw-alias-label-secondary,#c9c9cf);font:inherit;font-size:13px;line-height:1.6;}
.${NS}-mirror-fallback-title{color:var(--dsw-alias-label-primary,#ececf0);font-size:14px;font-weight:600;}
.${NS}-mirror-fallback-hint{max-width:46ch;}
.${NS}-mirror-fallback-code{max-width:100%;overflow:auto;padding:6px 8px;border-radius:var(--dsw-radius-sm,6px);background:var(--dsw-alias-bg-layer-2,#333);font-size:11px;opacity:.8;}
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
      // 会话状态 Map<id,{running,pendingInteraction,completionUnread}>：与「会话下拉/标签页」同源，
      // 优先于 sessSnap.running，保证浮层左侧状态标识（运行中旋转圈）实时准确。
      const uis = readService(state.ctx, 'uiSession');
      const statuses = uis && uis.sessionStatus && typeof uis.sessionStatus.getSnapshot === 'function' ? uis.sessionStatus.getSnapshot() : null;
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


    /** 浮层行左侧状态标识：与「会话下拉」完全一致 ——
     *  运行中→旋转圈；等待/完成未读→圆点；其他→琥珀月牙。 */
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
      const zeroOn = readBoolPref(PREF_KEYS.railZero, false);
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

    // 只还原仍是「我们写的 important」的元素（0px 清轨或按比例收窄都算）；宿主已重新接管（非 important）时不动，免得破坏布局。
    function railRestoreGrid(state) {
      for (const [el, original] of state.originals) {
        try {
          const cur = el.style.gridTemplateColumns || '';
          if (el.style.getPropertyPriority('grid-template-columns') === 'important') {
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
      // 「侧边栏导航」只管悬浮唤出这一条导航入口；「隐藏轨道」「左轨收窄」是独立的外观开关，不受它约束
      // （否则切到标题栏/标签页导航后，左侧栏轨道页签里的开关会整片失效）。
      const master = readBoolPref(PREF_KEYS.railNav, true);
      const zeroOn = readBoolPref(PREF_KEYS.railZero, false);
      const narrowOn = readBoolPref(PREF_KEYS.railNarrow, true);
      const narrowPct = clampNum(readPref(PREF_KEYS.railNarrowPct, 67), 40, 100, 67);
      const railGapPx = clampNum(readPref(PREF_KEYS.railGap, 9), 2, 24, 9);
      const flyOn = master && readBoolPref(PREF_KEYS.railFlyout, true);
      // 旧包或 qol 汉堡在场 → 隐藏兜底按钮，避免出现两个展开入口。
      // 「清轨」关闭时兜底按钮也不显示（轨道还在，宿主自带图标可用）。
      const show = !!el && !legacy && !qol && zeroOn;
      railMountButton(btn);
      // 没有可用的收起态/悬浮入口时把浮层收起来。
      if (!el || legacy || !flyOn) railFlyClose(railState);
      // 既不清轨、也没真正收窄（未开或选了标准 100%）→ 把之前写过的 grid 还原；
      // 清轨关闭时把悬停唤出绑到宿主自带收起图标。
      if (!zeroOn && (!narrowOn || narrowPct >= 100)) railRestoreGrid(railState);
      railBindHostToggle(railState, !zeroOn && flyOn && !!el && !legacy);
      const display = show ? '' : 'none';
      if (btn.style.display !== display) btn.style.display = display;
      const on = show ? '1' : '0';
      if (btn.dataset.on !== on) btn.dataset.on = on;
      // onClass 收起态标记：撤掉工作区按钮的负 margin，避免两个按钮贴一起。
      const root = document.documentElement;
      if (root.classList.contains(RAIL.onClass) !== show) root.classList.toggle(RAIL.onClass, show);
      if (railState.flyOpen) railFlyPosition(railState);
      // 元素上下间距：轨道可见时始终生效（不依赖是否收窄），清轨时撤掉。
      const spacingActive = !zeroOn && !!el && !legacy;
      if (root.classList.contains(RAIL.spacingClass) !== spacingActive) root.classList.toggle(RAIL.spacingClass, spacingActive);
      if (spacingActive) root.style.setProperty('--dsh-cockpit-rail-gap', `${railGapPx}px`);
      // 收窄生效（且不是标准档 100%）→ 挂标记，让 CSS 按 --dsh-cockpit-rail-s 等比缩小控件与图标。
      const narrowActive = narrowOn && !zeroOn && narrowPct < 100 && !!el && !legacy;
      if (root.classList.contains(RAIL.narrowClass) !== narrowActive) root.classList.toggle(RAIL.narrowClass, narrowActive);
      if (legacy || !el) return;
      const cur = el.style.gridTemplateColumns || '';
      const priorityOurs = el.style.getPropertyPriority('grid-template-columns') === 'important';
      // 当前若已是「我们写的 important」，要以改前的原值为基准算宽度，否则 0px/窄值会滚雪球。
      const base = (priorityOurs && railState.originals.has(el)) ? (railState.originals.get(el) || cur) : cur;
      const m = base.match(/^(\S+)\s+([\s\S]+)$/);
      if (!m) return;
      const natural = parseFloat(m[1]);
      // 只在收起态轨道（56px 这类窄值）上动手：展开态三栏里的 280px 首列不碰；0/非数值也跳过。
      if (!Number.isFinite(natural) || natural <= 0 || natural > 120) return;
      let targetPx;
      if (zeroOn) targetPx = 0;
      else if (narrowOn && narrowPct < 100) targetPx = Math.max(24, Math.round((natural * narrowPct) / 100));
      else return;
      // 图标/控件按 目标宽度/宿主 56px 等比缩放，padding 也按同一比例收。
      if (narrowActive) root.style.setProperty('--dsh-cockpit-rail-s', (targetPx / natural).toFixed(4));
      const head = `${targetPx}px `;
      // 已是目标值 → 短路，避免改写自身再触发 MutationObserver 形成死循环。
      if (cur.startsWith(head)) return;
      // 记下改前的值（仅当当前不是我们写的 important 时才记），关闭开关 / 卸载时还原宿主原样。
      if (!priorityOurs && !railState.originals.has(el)) railState.originals.set(el, cur);
      el.style.setProperty('grid-template-columns', head + m[2], 'important');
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
      try { document.documentElement.classList.remove(RAIL.narrowClass); } catch (_) { /* ignore */ }
      try { document.documentElement.classList.remove(RAIL.spacingClass); } catch (_) { /* ignore */ }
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
      for (const src of [sources && sources.workspaces, sources && sources.sessions, (() => { const u = readService(ctx, 'uiSession'); return u && u.sessionStatus; })()]) {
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
        // 「侧边栏导航」只管悬浮唤出；「隐藏轨道」「左轨收窄」是独立外观开关，切换任何导航方式都要继续生效。
        const master = readBoolPref(PREF_KEYS.railNav, true);
        const narrowOn = readBoolPref(PREF_KEYS.railNarrow, true);
        const zeroOn = readBoolPref(PREF_KEYS.railZero, false);
        const flyOn = master && readBoolPref(PREF_KEYS.railFlyout, true);
        const needRail = zeroOn || flyOn;
        if (narrowOn || needRail) {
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

    // ---------- 嵌入面板主题同步（第三方 iframe 面板跟随宿主明暗） ----------
    // 少数三方插件把自带 Web 面板用 iframe 嵌进来，并在 URL 上带 `theme=light|dark`。
    // 它们判明暗常见写法是「采样页面背景色 → 采不到就退 matchMedia(prefers-color-scheme)」，
    // 而 DSH 的 html/body 全透明、web 端 prefers-color-scheme 又跟随操作系统 ——
    // 于是「DSH 浅色 + 系统深色」会被传成 dark，面板整块黑底白字。
    // 这里在宿主侧兜底：读 DSH 真实主题（html[data-ds-theme-source] / body[data-ds-dark-theme]
    // / html 的 color-scheme），把命中 iframe 的 theme 参数改对。只改 iframe 自身 src，
    // 不碰宿主、不改三方样式；开关在设置页「其他」面板。
    const EMBED_THEME_PATTERNS = [/\/__bili\//]; // 新增嵌入面板：往这里加一条 URL 特征即可

    function hostThemeIsDark() {
      try {
        const src = document.documentElement.getAttribute('data-ds-theme-source');
        if (src === 'dark') return true;
        if (src === 'light') return false;
      } catch { /* ignore */ }
      try {
        if (document.body && document.body.hasAttribute('data-ds-dark-theme')) return true;
      } catch { /* ignore */ }
      try {
        const cs = getComputedStyle(document.documentElement).colorScheme || '';
        if (cs.includes('dark')) return true;
        if (cs.includes('light')) return false;
      } catch { /* ignore */ }
      return false;
    }

    function rewriteEmbedTheme(iframe, dark) {
      const raw = iframe.getAttribute('src');
      if (!raw || !EMBED_THEME_PATTERNS.some((re) => re.test(raw))) return false;
      // 三方面板的 .embed 面底色是 transparent，会直接透出宿主背景。
      // 这里不再补额外底色/毛玻璃遮罩，让面板与会话区共用同一层背景。
      const want = dark ? 'dark' : 'light';
      // 手工拼字符串：bili 的 src 是 `…?embed=1&lang=xx&theme=dark#/session/<id>`，
      // 用 new URL 会动到 hash 里的路由，这里只在 ? 查询段替换。
      const hashAt = raw.indexOf('#');
      const head = hashAt === -1 ? raw : raw.slice(0, hashAt);
      const tail = hashAt === -1 ? '' : raw.slice(hashAt);
      const nextHead = /([?&])theme=[^&]*/.test(head)
        ? head.replace(/([?&]theme=)[^&]*/, (m, p) => p + want)
        : head + (head.includes('?') ? '&' : '?') + 'theme=' + want;
      if (nextHead + tail === raw) return false;
      iframe.setAttribute('src', nextHead + tail);
      return true;
    }

    // ---------- 嵌入面板可读性注入（方案② 静态抬档 + 磨砂） ----------
    // billion-context 的「上下文」页用 iframe 嵌入，其 .embed 面文字只跟明暗、不跟主题 token，
    // 叠在会变的毛玻璃 / 壁纸上时说明文案会发灰。这里向同源 iframe 注入一小段 CSS：
    // 说明文字抬到 label-secondary、容器垫低浓度主题磨砂底（color-mix bg-layer-3 32%）。
    // 注意：iframe 是独立文档，backdrop-filter 采样不到父级壁纸（跨文档边界），
    // 故本场景「磨砂」只体现为半透明主题托底、不产生真实模糊——这是浏览器限制，不是 bug。
    // 宿主 --dsw-alias-* token 定义在宿主 body 上、不跨 iframe 继承，所以这里先读取宿主真实值
    // 再以字面量写进 iframe（主题切换时由 sweep 重新读取并覆盖）。
    const BILI_STYLE_ID = 'dsh-cockpit-bili-readability';
    function hostToken(name) {
      try {
        const v = getComputedStyle(document.body).getPropertyValue(name);
        return (v || '').trim();
      } catch { return ''; }
    }
    function buildBiliReadabilityCss() {
      const dark = hostThemeIsDark();
      const lp = hostToken('--dsw-alias-label-primary');
      const ls = hostToken('--dsw-alias-label-secondary');
      const lt = hostToken('--dsw-alias-label-tertiary');
      const b3 = hostToken('--dsw-alias-bg-layer-3');
      const brand = hostToken('--dsw-alias-brand-primary');
      if (!ls && !b3) return '';
      const sec = ls || 'currentColor';
      const ter = lt || sec;
      // 气泡玻璃：与 dsh-cockpit 的会话气泡 / 插件运维列表同一套 mBg / mBorder / mShadow。
      // 默认白 52%（读 avatarBubbleAlpha）或深色 rgba(40,42,52,52%)；关掉气泡玻璃时回实色。
      const aRaw = Number(readPref(PREF_KEYS.avatarBubbleAlpha, 52));
      const alpha = Math.max(0, Math.min(100, isFinite(aRaw) ? aRaw : 52)) / 100;
      const glassOn = readBoolPref(PREF_KEYS.avatarGlassLeft, true);
      const panel = glassOn
        ? (dark ? `rgba(40,42,52,${alpha})` : `rgba(255,255,255,${alpha})`)
        : (b3 || (dark ? '#353638' : '#ffffff'));
      const panelSoft = glassOn
        ? (dark ? `rgba(40,42,52,${Math.max(0, alpha - 0.08)})` : `rgba(255,255,255,${Math.max(0, alpha - 0.08)})`)
        : panel;
      const borderC = dark ? 'rgba(255,255,255,.14)' : 'rgba(255,255,255,.6)';
      const shadow = '0 6px 20px rgba(31,35,48,.10), inset 0 1px 0 ' + (dark ? 'rgba(255,255,255,.06)' : 'rgba(255,255,255,.55)');
      return [
        '/* dsh-cockpit: 嵌入面板主题适配（方案② 气泡玻璃） */',
        // 关键 1：把 canvas 底色去掉并重置 color-scheme，让 iframe 透出宿主主题背景 / 壁纸
        //         （bili 原本把 canvas 锁在 github 白/黑，跟宿主主题和壁纸都不融合）。
        ':root{ color-scheme: normal !important; }',
        'html, body{ background: transparent !important; }',
        // 关键 2：文字与表面全部改从宿主主题 token 派生（不再用 bili 自带 github 调色板）
        ':root{',
        lp ? `  --text: ${lp} !important;` : '',
        `  --text-muted: ${sec} !important;`,
        `  --text-faint: ${ter} !important;`,
        `  --border: ${borderC} !important;`,
        `  --border-soft: ${dark ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.06)'} !important;`,
        `  --bg-elev: ${panel} !important;`,
        `  --bg-muted: ${panelSoft} !important;`,
        brand ? `  --accent: ${brand} !important;` : '',
        '}',
        // 关键 3：卡片 / 统计块 / 折叠块统一套「同名气泡玻璃」：半透明底 + 圆角 14 + 描边 + 轻阴影
        'body.embed .card, body.embed .stat, body.embed details.seam-ev, body.embed .banner{',
        `  background: ${panel} !important;`,
        `  border: 1px solid ${borderC} !important;`,
        '  border-radius: 14px !important;',
        `  box-shadow: ${shadow} !important;`,
        '  overflow: hidden;',
        '}',
      ].filter(Boolean).join('\n');
    }
    function injectBiliReadability(iframe) {
      let doc;
      try { doc = iframe.contentDocument; } catch { return; }
      if (!doc || !doc.head || !doc.body) return;
      // 只处理 billion-context 的 embed 面（body.embed），别误伤别的 iframe
      if (!doc.body.classList || !doc.body.classList.contains('embed')) return;
      const css = buildBiliReadabilityCss();
      if (!css) return;
      let st = doc.getElementById(BILI_STYLE_ID);
      if (!st) {
        st = doc.createElement('style');
        st.id = BILI_STYLE_ID;
        doc.head.appendChild(st);
      }
      if (st.textContent !== css) st.textContent = css;
    }

    // 宿主侧玻璃：直接给 iframe 元素本身铺「方案②气泡玻璃」当整体背景。
    // 依据（实测）：billion-context 的 ?embed=1 页面 html/body 是透明的——洋红底测试里
    // 内容文字直接浮在洋红上、卡片无实底，说明 iframe 内部是透明的。既然透明，
    // 那在【宿主侧】给 iframe 元素设背景色 + backdrop-filter，就等于「整体背景加一层
    // 气泡玻璃」，内容自然浮在玻璃上；跨域不影响（改的是 iframe 元素，不是它的文档），
    // 也就不用开 adminRelay 中继。backdrop-filter 在宿主文档里，能真实采样壁纸做模糊。
    function styleBiliFrameGlass(f, on) {
      // 玻璃铺在 iframe 的【外层容器】上：该容器同时包住顶部的「刷新/打开 Web UI」按钮行，
      // 这样按钮行与 iframe 内容共用同一张卡（否则按钮行是裸在壁纸上的、没有背景）。
      // iframe 自身改成透明，内部内容自然浮在容器玻璃上，整体是一张玻璃卡。
      let wrap = null;
      try {
        const slot = f.closest('[data-slot="conversation.view"]');
        wrap = (slot && slot.firstElementChild) || f.parentElement || null;
      } catch { wrap = f.parentElement || null; }
      const PROPS = ['background', 'backdrop-filter', '-webkit-backdrop-filter', 'border', 'border-radius', 'box-shadow', 'box-sizing'];
      const resetAll = () => {
        for (const p of PROPS) { try { f.style.removeProperty(p); } catch { /* ignore */ } }
        if (wrap && wrap !== f) { for (const p of PROPS) { try { wrap.style.removeProperty(p); } catch { /* ignore */ } } }
        f.__dshCpBiliGlassOn = false;
      };
      if (!on) { resetAll(); return; }
      const dark = hostThemeIsDark();
      const aRaw = Number(readPref(PREF_KEYS.avatarBubbleAlpha, 52));
      const alpha = Math.max(0, Math.min(100, isFinite(aRaw) ? aRaw : 52)) / 100;
      const bRaw = Number(readPref(PREF_KEYS.avatarBubbleBlur, 18));
      const blur = Math.max(0, Math.min(60, isFinite(bRaw) ? bRaw : 18));
      const glassOn = readBoolPref(PREF_KEYS.avatarGlassLeft, true);
      if (!glassOn) { resetAll(); return; }
      const bg = dark ? `rgba(40,42,52,${alpha})` : `rgba(255,255,255,${alpha})`;
      const borderC = dark ? 'rgba(255,255,255,.14)' : 'rgba(255,255,255,.6)';
      const shadow = '0 6px 20px rgba(31,35,48,.10), inset 0 1px 0 ' + (dark ? 'rgba(255,255,255,.06)' : 'rgba(255,255,255,.55)');
      const fx = `blur(${blur}px) saturate(160%)`;
      try {
        const host = (wrap && wrap !== f) ? wrap : f;
        host.style.boxSizing = 'border-box';
        host.style.background = bg;
        host.style.setProperty('backdrop-filter', fx);
        host.style.setProperty('-webkit-backdrop-filter', fx);
        host.style.border = '1px solid ' + borderC;
        host.style.borderRadius = '14px';
        host.style.boxShadow = shadow;
        if (host === wrap) {
          // iframe 透明，让容器玻璃透上来（避免双层底、避免方角压住圆角卡）
          f.style.background = 'transparent';
          f.style.border = '0';
          f.style.borderRadius = '0';
          f.style.boxShadow = 'none';
        }
        f.__dshCpBiliGlassOn = true;
      } catch { /* ignore */ }
    }

    function installEmbedThemeSync(ctx) {
      if (typeof MutationObserver === 'undefined' || !document.body) return;
      let queued = false;
      const sweep = () => {
        queued = false;
        const enabled = readBoolPref(PREF_KEYS.embedThemeSync, true);
        const dark = hostThemeIsDark();
        let frames;
        try { frames = document.querySelectorAll('iframe[src]'); } catch { return; }
        for (const f of frames) {
          try {
            const raw = f.getAttribute('src') || '';
            const isBili = EMBED_THEME_PATTERNS.some((re) => re.test(raw));
            if (!enabled) {
              // 关掉开关时把之前铺在 iframe 上的玻璃清掉
              if (isBili) styleBiliFrameGlass(f, false);
              continue;
            }
            rewriteEmbedTheme(f, dark);
            if (isBili) {
              // 关键：在宿主侧直接给 iframe 元素铺方案②气泡玻璃当整体背景（跨域也生效）。
              styleBiliFrameGlass(f, true);
              // 若同源（开了中继）再顺手把说明文字抬档；跨域时 contentDocument 会静默跳过。
              if (!f.__dshCpBiliLoadBound) {
                f.__dshCpBiliLoadBound = true;
                f.addEventListener('load', schedule);
              }
              injectBiliReadability(f);
            }
          } catch { /* ignore */ }
        }
      };
      const schedule = () => {
        if (queued) return;
        queued = true;
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(sweep);
        else setTimeout(sweep, 0);
      };
      // iframe 插入 / 属性变化：body 子树（childList 抓新增，attributeFilter 抓后补 src）
      const bodyMo = new MutationObserver(schedule);
      bodyMo.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['src', 'data-ds-dark-theme'],
      });
      // 主题属性打在 html 上（body 子树观察不到），单独盯根节点
      const rootMo = new MutationObserver(schedule);
      try {
        rootMo.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ['data-ds-theme-source', 'data-ds-dark-theme'],
        });
      } catch { /* ignore */ }
      // 主题切换后偏好订阅也补一枪；路由（#/session/…）变化也会重建 iframe
      const onNav = () => schedule();
      window.addEventListener('hashchange', onNav);
      window.addEventListener('popstate', onNav);
      prefListeners.add(schedule);
      schedule();
      ctx.effect(() => () => {
        bodyMo.disconnect();
        rootMo.disconnect();
        window.removeEventListener('hashchange', onNav);
        window.removeEventListener('popstate', onNav);
        prefListeners.delete(schedule);
      }, 'dsh-cockpit: embed theme sync');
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

    function IconQuoteFile() {
      // 右键菜单「引用文件」：文档折角轮廓 + 居中 @（16×16 描边，宿主菜单图标同族）
      return h(
        'svg',
        {
          width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', xmlns: 'http://www.w3.org/2000/svg', 'aria-hidden': true,
          stroke: 'currentColor', 'stroke-width': 1.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
        },
        h('path', { d: 'M4.2 1.6h4.9L13 5.4v7.7a1.5 1.5 0 0 1-1.5 1.5H4.2A1.5 1.5 0 0 1 2.7 13.1V3.1A1.5 1.5 0 0 1 4.2 1.6Z' }),
        h('path', { d: 'M9.1 1.7v3.7H13' }),
        h('circle', { cx: 7.85, cy: 9.15, r: 1.15 }),
        h('path', { d: 'M10.35 10.5v-1.35a2.5 2.5 0 1 0-2.5 2.5' }),
      );
    }

    function IconQuoteFolder() {
      // 右键菜单「引用文件夹」：文件夹轮廓 + 居中 @（与 IconQuoteFile 成对）
      return h(
        'svg',
        {
          width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', xmlns: 'http://www.w3.org/2000/svg', 'aria-hidden': true,
          stroke: 'currentColor', 'stroke-width': 1.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
        },
        h('path', { d: 'M1.7 4.6a1.4 1.4 0 0 1 1.4-1.4h3.1l1.5 1.7h5.7a1.4 1.4 0 0 1 1.4 1.4v6.3a1.4 1.4 0 0 1-1.4 1.4H3.1a1.4 1.4 0 0 1-1.4-1.4Z' }),
        h('circle', { cx: 8, cy: 9.6, r: 1 }),
        h('path', { d: 'M10.1 10.8V9.6a2.1 2.1 0 1 0-2.1 2.1' }),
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

    // 运行中动画唯一绘制点：track 底环 + arc 亮弧 + 实心点 dot（默认隐藏，供「实心呼吸点」用）。
    // 具体外观由根元素 <html data-dsk-spin=...> 决定（双色环/加粗环/底衬光环/实心点/原始），
    // 类名供 CSS 命中，颜色一律 currentColor → 主题 token，深浅主题自动跟随。
    function spinParts() {
      return [
        { tag: 'circle', attrs: { cx: 12, cy: 12, r: 9, className: `${NS}-spin-track` } },
        { tag: 'path', attrs: { d: 'M21 12a9 9 0 0 0-9-9', className: `${NS}-spin-arc` } },
        { tag: 'circle', attrs: { cx: 12, cy: 12, r: 6, fill: 'currentColor', stroke: 'none', className: `${NS}-spin-dot` } },
      ];
    }
    // 供 DOM 拼字符串场景（railFlyMark 等）复用同一份结构，避免手写重复。
    function spinInnerHtml() {
      return spinParts()
        .map((p) => `<${p.tag} ${Object.entries(p.attrs)
          .map(([k, v]) => (k === 'className' ? `class="${v}"` : `${k}="${v}"`))
          .join(' ')}></${p.tag}>`)
        .join('');
    }
    function IconSpinner(props) {
      return h(StrokeIcon, props, ...spinParts().map((p) => h(p.tag, p.attrs)));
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
      // 搜索浮层不受 nav 开关管（独立开关），早退分支也得挂宿主。
      if (!navEnabled)
        return h('span', null, [
          h(TintPicker, { key: 'tint' }),
          h(SearchOverlayHost, { key: 'search', ctx, face, wsSnap, sessSnap, data }),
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
        h(TintPicker),
        // 工作区搜索 + 引用浮层宿主（Ctrl+H 内容搜索 / 双击 Shift 文件名搜索）
        h(SearchOverlayHost, { ctx, face, wsSnap, sessSnap, data }),
      );
    }

    // ---------- 2. 会话切换（conversation.session.header.actions） ----------

    function SessionMenu({ ctx, face, sessionId, sources, useSessionStatus, inputActions }) {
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

    function Capsule({ useProjection, sessionId, inputActions }) {
      // 右键引用/划选引用要往本会话输入框插内容：stash session-scope 自动注入的 inputActions。
      useEffect(() => stashInputActions(sessionId, inputActions), [sessionId, inputActions]);
      const enabled = usePref(PREF_KEYS.capsuleEnabled, true);
      const todos = (typeof useProjection === 'function' ? useProjection('todos') : null) ?? [];
      // 展开态按会话隔离：每个 sessionId 一个 key，A 会话点开不会让 B 会话跟着开。
      // 用 usePref 订阅 key，切会话（key 变）会自动重读该会话自己的值，不残留也不串台。
      const variantKey = sessionId ? `${PREF_KEYS.capsuleVariant}.${sessionId}` : PREF_KEYS.capsuleVariant;
      // 折叠态：'panel'（点击固定展开）| 'mini'（收起）。默认 'mini' = 一进来就是小胶囊。
      // 旧会话里残留的 'auto' 值按「未固定」解释 → 收起，无需迁移。
      const variant = usePref(variantKey, 'mini');
      const pinned = variant === 'panel';
      const [hovered, setHovered] = useState(false);
      // 悬浮开合延时：从胶囊移到面板要跨 8px 缝隙，立即 onMouseLeave 会让面板「一碰就消失」。
      // 开：立即展开；关：延时 200ms，期间指针进入面板（onMouseEnter）则取消关闭。
      const hoverTimerRef = useRef(null);
      const openHover = useCallback(() => {
        if (hoverTimerRef.current) { clearTimeout(hoverTimerRef.current); hoverTimerRef.current = null; }
        setHovered(true);
      }, []);
      const closeHover = useCallback(() => {
        if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = setTimeout(() => {
          setHovered(false);
          hoverTimerRef.current = null;
        }, 200);
      }, []);
      useEffect(() => () => { if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current); }, []);
      // 自己 append 到 body 的容器（fixed 浮层）：只用于 portal
      const boxRef = useRef(null);
      const [box, setBox] = useState(null);
      // 面板 id 用 useId：多会话视图并存时不会撞重复 id，aria-controls 指向确定
      const panelId = `${NS}-panel-${useId()}`;
      // 取消自动展开：展开只有两个来源——悬浮临时展开 / 点击固定展开。默认收起。
      const expanded = pinned || hovered;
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

      // 面板宽度改由 CSS 固定 320px + max-width 兜底（胶囊已是浮层，不再按正文留白 clamp）。

      // ---------- 浮在「右栏开关图标」正下方（右上角）----------
      // 不挂进标题栏：宿主标题栏是 containment 容器，且我们要「悬浮展开不挤压正文」，
      // 所以把胶囊作为 fixed 浮层放到 document.body，右缘对齐右栏开关图标、垂直留 GAP。
      const hostRef = useRef(null); // utilities 槽里的占位，仅用来定位所属 header
      const [placed, setPlaced] = useState(false);
      const CAPSULE_FLOAT_GAP = 18; // 收起胶囊离图标底部的间距（用户要求离顶部留点空）

      const positionBox = useCallback(() => {
        const boxEl = boxRef.current;
        if (!boxEl || typeof window === 'undefined') return;
        const header = hostRef.current?.closest('header[data-window-drag]')
          || document.querySelector('header[data-window-drag]');
        let rightPx = 12;
        let topPx = 72;
        let anchor = null;
        if (header) {
          anchor = [...header.querySelectorAll('button')]
            .find((b) => /right sidebar|右侧栏|右栏/i.test(b.getAttribute('aria-label') || ''))
            || header.querySelector('[data-sidebar-right-expand],[data-sidebar-right-collapse]');
        }
        const ar = anchor && typeof anchor.getBoundingClientRect === 'function'
          ? anchor.getBoundingClientRect() : null;
        if (ar && (ar.width > 0 || ar.height > 0)) {
          rightPx = Math.max(0, Math.round((window.innerWidth || 0) - ar.right));
          topPx = Math.round(ar.bottom + CAPSULE_FLOAT_GAP);
        } else if (header && typeof header.getBoundingClientRect === 'function') {
          // 找不到右栏按钮时的兜底：贴「本窗格 header」右缘、header 下方。
          // 必须用 header 自身右缘换算（window.innerWidth - hr.right），绝不能写死 rightPx=12——
          // 分屏 / 分叉出多个会话窗格时，写死 12 会把胶囊拽到整个窗口最右侧，错误地落进另一个窗格。
          const hr = header.getBoundingClientRect();
          rightPx = Math.max(0, Math.round((window.innerWidth || 0) - hr.right + 12));
          topPx = Math.round(hr.bottom + CAPSULE_FLOAT_GAP);
        }
        boxEl.style.position = 'fixed';
        boxEl.style.top = `${topPx}px`;
        boxEl.style.right = `${rightPx}px`;
        boxEl.style.left = 'auto';
        boxEl.style.bottom = 'auto';
        boxEl.style.margin = '0';
        // 与左侧栏同级（页面级层级），不再用 2147482000 这种极高值：
        // 全屏压暗的模态框（宿主 dialog / 遮罩 z≈200+）必须能像压住左侧栏一样压住胶囊，
        // 否则设置页打开时胶囊会孤零零浮在最上层（用户 2026-11-16 明确要求）。
        boxEl.style.zIndex = '10';
      }, []);

      // 每次渲染保证 box 已挂到 body 并重新定位（渲染不频繁，开销可忽略）
      useEffect(() => {
        if (!hostRef.current) return;
        if (!boxRef.current) {
          boxRef.current = document.createElement('div');
          boxRef.current.className = `${NS}-capsule-box`;
          boxRef.current.setAttribute('data-cockpit-float', '');
        }
        if (boxRef.current.parentElement !== document.body) document.body.appendChild(boxRef.current);
        positionBox();
        setBox((prev) => (prev === boxRef.current ? prev : boxRef.current));
        setPlaced(true);
        // 胶囊挂载/重挂后，把侧栏已算好的对比度极性镜像过来（壁纸/主题变化时 applySidebarContrast 也会再调）。
        try { mirrorContrastToCapsule(); } catch (e) { /* ignore */ }
      });

      // 尺寸/位置变化时重定位：窗口 resize、根元素与 header 尺寸变化（侧栏开合会改 header 宽度）、
      // header 自身属性变动（右栏按钮可能移出/替换）。事件驱动，不做 rAF 轮询。
      useEffect(() => {
        if (!placed) return undefined;
        const onSync = () => positionBox();
        if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('resize', onSync);
        let ro = null;
        const header = hostRef.current?.closest('header[data-window-drag]')
          || document.querySelector('header[data-window-drag]');
        if (typeof ResizeObserver !== 'undefined') {
          ro = new ResizeObserver(onSync);
          try { if (document.documentElement) ro.observe(document.documentElement); } catch (_) { /* 忽略 */ }
          try { if (header) ro.observe(header); } catch (_) { /* 忽略 */ }
        }
        let mo = null;
        if (header && typeof MutationObserver !== 'undefined') {
          mo = new MutationObserver(onSync);
          mo.observe(header, { childList: true, attributes: true, attributeFilter: ['class', 'style'] });
        }
        const t = setTimeout(onSync, 120); // 首帧布局未稳定时补一次
        return () => {
          if (typeof window !== 'undefined' && window.removeEventListener) window.removeEventListener('resize', onSync);
          if (ro) ro.disconnect();
          if (mo) mo.disconnect();
          clearTimeout(t);
        };
      }, [placed, positionBox]);

      // 卸载时清掉我们 append 到 body 的容器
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
        // 点图标 = 在「固定展开」与「收起」间切换。悬浮时 pinned 仍为 false，
        // 所以第一次点击先「固定」（否则鼠标还悬着，一点就收，永远固定不上）。
        if (pinned) { collapse(); return; }
        writePref(variantKey, 'panel');
      };
      const count = h('span', { className: `${NS}-capsule-count` }, `${done}/${total}`);
      const StateIcon = active ? IconSpinner : allDone ? IconCheckCircle : IconListChecks;
      const capsule = h(
        'div',
        {
          className: `${NS}-capsule-anchor`,
          'data-expanded': expanded ? 'true' : undefined,
          onMouseEnter: openHover,
          onMouseLeave: closeHover,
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
                className: `${NS}-capsule-panel`,
                role: 'group',
                'aria-label': t('capsule.title'),
                onMouseEnter: openHover,
                onMouseLeave: closeHover,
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
        const key = queueVaultKey(sessionId);
        // 先读本机缓存（按 profile 命名空间）；没有再回退到 profile 权威镜像 hostRawState。
        // 回退保证「localStorage 换命名空间/换设备/首次同步前」时，队列保险箱里的排队消息不丢失。
        let raw = lsGetItem(key);
        if (!raw) raw = hostRawState.get(key) ?? null;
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
      const key = queueVaultKey(sessionId);
      let raw = null;
      if (vault && Array.isArray(vault.items) && vault.items.length > 0) {
        try { raw = JSON.stringify(vault); } catch { raw = null; }
      }
      try {
        if (raw === null) lsRemoveItem(key);
        else lsSetItem(key, raw);
      } catch {
        // 隐私模式 / 配额满：写不进本地也不致命，下面仍会同步到 profile
      }
      // 关键：同步回写 profile（host state.json）。宿主每次加载都会把 state.json
      // 里的快照整体回填到 localStorage（startStateSync），如果这里只写 localStorage
      // 不回写 host，重启后 host 里的旧快照就会把「已删除」的条目又覆盖回来（复活 bug）。
      if (raw === null) {
        hostRawState.delete(key);
        queueStatePatch(key, null); // null → 宿主删掉该键
      } else {
        hostRawState.set(key, raw);
        queueStatePatch(key, raw);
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

    /** ContentBlock[] → 纯文本（只取 text 块，图片等其余块忽略），用于与已发送历史比对。 */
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

    /** 快照条目是否在本轮投影里出现过（出现过 = 已被消费/手动删除，可安全移除）。 */
    function seenHasItem(seen, it) {
      if (!it || typeof it !== 'object') return false;
      if (it.id && seen.ids.has(it.id)) return true;
      if (it.rpcId && seen.ids.has(it.rpcId)) return true;
      return seen.keys.has(queueFingerprint(it));
    }

    /** 读当前落盘快照条目（写回逻辑里不能用闭包 state，可能滞后一拍）。 */
    function readVaultItems(sessionId) {
      const prev = readVault(sessionId);
      return prev && Array.isArray(prev.items) ? prev.items.filter(Boolean) : [];
    }

    // 清单里的图片缩略图：只有在用户展开清单时才按需读回字节（session.readAttachment），
    // 转成 data URL 缓存一份，避免反复读盘；读不回字节（旧快照/附件已被清理）显示失效占位。
    const qvImageCache = new Map();

    function qvImageRef(a) {
      const mediaType = QV_IMAGE_TYPES.has(a.mediaType) ? a.mediaType : 'image/png';
      return {
        attachmentId: a.attachmentId,
        mediaType,
        bytes: Number(a.bytes) || 0,
        width: Number(a.width) || 0,
        height: Number(a.height) || 0,
        ...(a.name ? { name: a.name } : {}),
        ...(a.originalDimensions ? { originalDimensions: a.originalDimensions } : {}),
      };
    }

    function QvThumb({ image, readImage, onPreview }) {
      const key = image && image.attachmentId ? image.attachmentId : '';
      const cached = key ? qvImageCache.get(key) : null;
      const [src, setSrc] = useState(() => (cached && cached.url) || null);
      const [failed, setFailed] = useState(() => !!(cached && cached.failed));
      useEffect(() => {
        if (!key || src || failed) return undefined;
        const hit = qvImageCache.get(key);
        if (hit) {
          if (hit.url) setSrc(hit.url);
          else setFailed(true);
          return undefined;
        }
        let alive = true;
        (async () => {
          let url = null;
          try {
            const ref = qvImageRef(image);
            if (ref.bytes && ref.width && ref.height && typeof readImage === 'function') {
              const res = await readImage(ref);
              const data = res && res.ok && res.value && res.value.data;
              if (data && data.length) url = `data:${ref.mediaType};base64,${bytesToBase64(data)}`;
            }
          } catch (_) { url = null; }
          if (!alive) return;
          if (url) {
            if (qvImageCache.size > 80) qvImageCache.clear();
            qvImageCache.set(key, { url });
            setSrc(url);
          } else {
            qvImageCache.set(key, { failed: true });
            setFailed(true);
          }
        })();
        return () => { alive = false; };
      }, [key]);

      if (src) {
        return h('button', {
          type: 'button',
          className: `${NS}-qv-thumb`,
          'data-state': 'ready',
          title: t('queueVault.panel.preview'),
          'aria-label': t('queueVault.panel.preview'),
          onClick: () => { if (typeof onPreview === 'function') onPreview(src); },
        }, h('img', { src, alt: (image && image.name) || '', loading: 'lazy' }));
      }
      if (failed) {
        return h('span', {
          className: `${NS}-qv-thumb`,
          'data-state': 'failed',
          title: t('queueVault.panel.imageFailed'),
          'aria-label': t('queueVault.panel.imageFailed'),
        }, h('svg', { className: `${NS}-qv-thumb-x`, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true' },
          h('rect', { x: 3.5, y: 5.5, width: 17, height: 13, rx: 2, stroke: 'currentColor', strokeWidth: 1.4 }),
          h('path', { d: 'M4 17.2 9 12l3.2 3.2M14.5 9.2h.01', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }),
          h('path', { d: 'm5 19.5 14-15', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' })));
      }
      return h('span', { className: `${NS}-qv-thumb`, 'data-state': 'loading', 'aria-hidden': 'true' });
    }

    /** 清单里的一条：序号 + 完整文本（长文折叠/展开）+ 图片缩略图 + 单条「放回」。 */
    // 图标按钮的悬浮标签：自绘 tooltip 挂 body（原生 title 要等 1~2 秒，且会被浮层裁切）
    let qvBtnTipEl = null;
    const hideQvBtnTip = () => { if (qvBtnTipEl && qvBtnTipEl.parentNode) qvBtnTipEl.parentNode.removeChild(qvBtnTipEl); qvBtnTipEl = null; };
    const showQvBtnTip = (anchorEl, text) => {
      if (typeof document === 'undefined' || !anchorEl || !text) return;
      hideQvBtnTip();
      const el = document.createElement('div');
      el.className = `${NS}-qv-tip`;
      el.setAttribute('role', 'tooltip');
      el.textContent = text;
      document.body.appendChild(el);
      try {
        const r = anchorEl.getBoundingClientRect();
        const w = el.offsetWidth;
        const hgt = el.offsetHeight;
        const maxLeft = (window.innerWidth || 1024) - w - 8;
        const left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, maxLeft));
        let top = r.top - hgt - 6;
        if (top < 8) top = r.bottom + 6;
        el.style.left = `${left}px`;
        el.style.top = `${top}px`;
      } catch (_) { /* 定位失败也照样显示 */ }
      qvBtnTipEl = el;
    };
    const qvIcon = (kind) => (kind === 'restore'
      ? h('svg', { className: `${NS}-qv-icon`, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
        h('path', { d: 'M6.4 3.2 3.1 6.5l3.3 3.3', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }),
        h('path', { d: 'M3.1 6.5h6.2a3.4 3.4 0 0 1 3.4 3.4v1.3', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }))
      : h('svg', { className: `${NS}-qv-icon`, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
        h('path', { d: 'M2.8 4.4h10.4', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' }),
        h('path', { d: 'M6.3 4.4V3.2h3.4v1.2', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }),
        h('path', { d: 'M4.3 4.4l.6 8a1 1 0 0 0 1 .9h4.2a1 1 0 0 0 1-.9l.6-8', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }),
        h('path', { d: 'M6.7 7.3v3.1M9.3 7.3v3.1', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' })));
    const qvChevron = (up) => h('svg', { className: `${NS}-qv-icon`, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
      h('path', { d: up ? 'M4.2 9.8 8 6l3.8 3.8' : 'M4.2 6.2 8 10l3.8-3.8', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }));

    /** 找到提醒条对应的输入框卡片：并排多会话时按「水平中心落在卡片内 + 上下距离最近」就近匹配，
     *  列表浮层据此贴近该输入框上边缘（而不是贴提醒条本身）。 */
    function qvComposerCardFor(chipRect) {
      if (typeof document === 'undefined') return null;
      let cards = [];
      try { cards = Array.from(document.querySelectorAll('[data-composer-card]')); } catch (_) { return null; }
      if (!cards.length) return null;
      const cx = chipRect.left + chipRect.width / 2;
      let best = null;
      let bestScore = Infinity;
      for (const c of cards) {
        const cr = c.getBoundingClientRect();
        if (!cr.width || !cr.height) continue;
        const spans = cx >= cr.left - 2 && cx <= cr.right + 2;
        const score = Math.abs(cr.top - chipRect.bottom) + (spans ? 0 : 2000);
        if (score < bestScore) { bestScore = score; best = c; }
      }
      return best;
    }

    function QueueVaultItem({ item, index, readImage, expanded, onToggle, onRestore, onRemove, removeArmed, onPreview, busy, disabled }) {
      const text = item && typeof item.text === 'string' ? item.text : '';
      const images = item && Array.isArray(item.images) ? item.images : [];
      const long = text.length > 60 || (text.match(/\n/g) || []).length >= 1;
      const restoreLabel = busy ? t('queueVault.restoring') : t('queueVault.panel.restore');
      const removeLabel = removeArmed ? t('queueVault.panel.removeConfirm') : t('queueVault.panel.remove');
      const moreLabel = t(expanded ? 'queueVault.panel.less' : 'queueVault.panel.more');
      const iconBtn = (kind, label, handlers) => h('button', Object.assign({
        type: 'button',
        className: `${NS}-qv-icon-btn`,
        disabled,
        'aria-label': label,
        onMouseEnter: (e) => showQvBtnTip(e.currentTarget, label),
        onMouseLeave: hideQvBtnTip,
        onFocus: (e) => showQvBtnTip(e.currentTarget, label),
        onBlur: hideQvBtnTip,
      }, handlers), qvIcon(kind));
      return h('div', {
        className: `${NS}-qv-item`,
        'data-busy': busy ? '1' : '0',
        'data-expanded': expanded ? '1' : '0',
      },
        h('div', { className: `${NS}-qv-item-head` },
          h('span', { className: `${NS}-qv-item-idx` }, String(index + 1)),
          images.length
            ? h('span', { className: `${NS}-qv-thumb-wrap` },
              h(QvThumb, { image: images[0], readImage, onPreview }),
              images.length > 1
                ? h('span', { className: `${NS}-qv-thumb-count` }, String(images.length))
                : null)
            : null,
          h('div', { className: `${NS}-qv-item-body` },
            h('div', {
              className: `${NS}-qv-item-text`,
              'data-clamped': !expanded && long ? '1' : '0',
            }, text || ''),
          ),
          long
            ? h('button', {
              type: 'button',
              className: `${NS}-qv-item-more`,
              'aria-label': moreLabel,
              'aria-expanded': expanded ? 'true' : 'false',
              onMouseEnter: (e) => showQvBtnTip(e.currentTarget, moreLabel),
              onMouseLeave: hideQvBtnTip,
              onClick: onToggle,
            }, qvChevron(expanded))
            : null,
          h('div', { className: `${NS}-qv-item-actions` },
            iconBtn('restore', restoreLabel, { 'data-variant': 'restore', 'data-busy': busy ? '1' : undefined, onClick: onRestore }),
            iconBtn('remove', removeLabel, {
              'data-variant': 'danger',
              'data-armed': removeArmed ? '1' : undefined,
              onClick: (e) => {
                onRemove();
                // 第一次点只是「待确认」：顺手把「确认删除」提示弹出来，用户才知道要再点一次
                if (!removeArmed) showQvBtnTip(e.currentTarget, t('queueVault.panel.removeConfirm'));
              },
            }),
          ),
        ),
        expanded && images.length > 1
          ? h('div', { className: `${NS}-qv-item-imgs` },
            images.slice(1).map((a, i) => h(QvThumb, {
              key: (a && a.attachmentId) || `img-${i + 1}`,
              image: a,
              readImage,
              onPreview,
            })))
          : null,
      );
    }

    function QueueVault({ useProjection, sessionId, submitQueue, readImage, refreshProjections, sessionService, sourceFace, readTranscript, getConversation, getInputActions }) {
      const enabled = usePref(PREF_KEYS.queueVault, true);
      const inbox = typeof useProjection === 'function' ? useProjection('inbox') : null;
      const rows = inbox && Array.isArray(inbox['next-turn']) ? inbox['next-turn'] : [];
      const [vault, setVault] = useState(() => readVault(sessionId));
      // 琥珀提醒必须连续稳定 600ms 才亮：删除/消费时投影先变、快照 250ms 后才跟上，
      // 中间 pending 会短暂 >0，不能让它闪出一块白底黄字。
      const [alertVisible, setAlertVisible] = useState(false);
      const [busy, setBusy] = useState(false);
      const [error, setError] = useState(false);
      // 队列为空时的二次确认：放回后第一条会立即开跑，先让用户点头。
      // null / {kind:'all'} / {kind:'one', id}
      const [confirmAction, setConfirmAction] = useState(null);
      // 清单浮层：chip 点开才渲染，贴在提醒条上方（portal 到 body，避免被输入区裁切）
      const [panelOpen, setPanelOpen] = useState(false);
      const [panelStyle, setPanelStyle] = useState(null);
      // 长文本逐条展开（存 id，列表变动后不串行）
      const [expanded, setExpanded] = useState(() => new Set());
      // 单条放回时正在放的那条（用于按钮转圈），全部放回时为 '__all__'
      const [busyId, setBusyId] = useState(null);
      // 图片大图预览（data URL）
      const [preview, setPreview] = useState(null);
      // 单条删除的两段式确认（存待确认的 item.id，2.6s 后自动复原）
      const [removeArm, setRemoveArm] = useState(null);
      const chipRef = useRef(null);
      const panelRef = useRef(null);
      // 本组件生命周期内是否见过非空投影：用来区分「本地把队列消费完了」和
      // 「重启后 cold session 投影还没加载」——后者绝不能把保险箱清空。
      const sawRows = useRef(false);
      // 本轮见过的每条 live 消息（id/rpcId/指纹）：区分「曾出现、后被消费/手动删除」
      // 和「重启丢失、从未出现」。只有前者才允许离开快照；后者必须一直保留，
      // 直到用户点忽略（×）或放回成功——发新消息入队绝不能把丢失条目冲掉。
      const seenRef = useRef({ ids: new Set(), keys: new Set() });
      const lastWrite = useRef('');
      // 放回流程里要读「最新」投影，不能闭包捕获渲染时的旧 rows
      const rowsRef = useRef(rows);
      rowsRef.current = rows;
      const busyRef = useRef(false);
      // 分叉用到的能力/最新值：走 ref 取，effect 里永远拿到最新，不受闭包滞后影响
      const sessionServiceRef = useRef(sessionService);
      sessionServiceRef.current = sessionService;
      const readImageRef = useRef(readImage);
      readImageRef.current = readImage;
      const sourceFaceRef = useRef(sourceFace);
      sourceFaceRef.current = sourceFace;

      // 轻提示挂 body，2.6s 自动消失；用于分叉失败/已消费等一次性反馈（成功不打扰）
      const flashTip = (anchor, text, tone) => {
        if (typeof document === 'undefined' || !anchor) return;
        const el = document.createElement('div');
        el.className = `${NS}-qv-flash`;
        if (tone) el.setAttribute('data-tone', tone);
        el.textContent = text;
        document.body.appendChild(el);
        try {
          const r = anchor.getBoundingClientRect();
          const w = el.offsetWidth;
          const hgt = el.offsetHeight;
          const maxLeft = (window.innerWidth || 1024) - w - 8;
          const left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, maxLeft));
          let top = r.top - hgt - 8;
          if (top < 8) top = r.bottom + 8;
          el.style.left = `${left}px`;
          el.style.top = `${top}px`;
        } catch (_) { /* 定位失败也不影响提示出现 */ }
        setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 2600);
      };

      // 当前会话这一轮是否正在跑（读宿主快照）。提前定义，供 stop 触发/立即运行/放回按钮复用。
      const isRunningNow = () => {
        try {
          const svc = sessionService && sessionService();
          const binding = svc && typeof svc.binding === 'function' ? svc.binding(sessionId) : null;
          const snap = binding && binding.session && typeof binding.session.getSnapshot === 'function'
            ? binding.session.getSnapshot()
            : null;
          return !!(snap && snap.running);
        } catch (_) { return false; }
      };

      // ---- 会话队列：取回重编辑 / 立即运行 / 停止后自动发第一条（A/B/C）----
      const pullBackOn = usePref(PREF_KEYS.queuePullBack, true);
      const runNowOn = usePref(PREF_KEYS.queueRunNow, true);
      const autoSendOnStop = usePref(PREF_KEYS.queueAutoSendOnStop, true);
      const submitQueueRef = useRef(submitQueue);
      submitQueueRef.current = submitQueue;
      const getConversationRef = useRef(getConversation);
      getConversationRef.current = getConversation;
      const getInputActionsRef = useRef(getInputActions);
      getInputActionsRef.current = getInputActions;
      const prevRunningRef = useRef(false);
      const autoStopTimerRef = useRef(0);

      const insertTextFallback = (text) => {
        if (!text || typeof document === 'undefined') return false;
        try {
          const el = document.querySelector('[contenteditable="true"]');
          if (!el) return false;
          try { el.focus(); } catch (_) {}
          try { if (document.execCommand('insertText', false, text)) return true; } catch (_) {}
          el.textContent = `${el.textContent || ''}${text}`;
          el.dispatchEvent(new InputEvent('input', { bubbles: true }));
          return true;
        } catch (_) { return false; }
      };

      const freshRowsNow = () => {
        const svc = typeof sessionServiceRef.current === 'function' ? sessionServiceRef.current() : null;
        const binding = svc && typeof svc.binding === 'function' ? svc.binding(sessionId) : null;
        const s = binding && binding.session;
        try {
          const p = s && s.projections;
          const faceProj = p && typeof p.faceOf === 'function' ? p.faceOf('inbox') : null;
          const snap = faceProj && typeof faceProj.getSnapshot === 'function' ? faceProj.getSnapshot() : null;
          if (snap && Array.isArray(snap['next-turn'])) return snap['next-turn'];
        } catch (_) {}
        return null;
      };

      // 读出指定下标的消息内容（先读、再删、再按序重发）——删会 retire 附件，必须前后有序
      const performResume = async (indices, rowsSnapshot) => {
        const base = Array.isArray(rowsSnapshot) ? rowsSnapshot : (freshRowsNow() || rowsRef.current || []);
        if (!base.length) return { ok: false, reason: 'empty' };
        const order = Array.from(new Set((indices || []).filter((i) => Number.isInteger(i) && i >= 0 && i < base.length)));
        if (!order.length) return { ok: false, reason: 'empty' };
        const contents = [];
        for (const i of order) {
          try { contents.push({ content: await queueContentOf(vaultItemOf(base[i], i), readImageRef.current) }); }
          catch (_) { contents.push({ content: null }); }
        }
        const src = typeof sourceFaceRef.current === 'function' ? sourceFaceRef.current() : null;
        if (src && typeof src.updateQueue === 'function') {
          for (const row of base) {
            if (!row || !row.id) continue;
            try { await src.updateQueue(row.id, { kind: 'remove' }); } catch (_) {}
          }
        }
        let sent = 0;
        let failed = 0;
        for (const c of contents) {
          if (!c.content || !c.content.length) { failed += 1; continue; }
          try {
            const res = await submitQueueRef.current(c.content, 'queue');
            if (res && res.ok === false) throw new Error('rejected');
            sent += 1;
          } catch (_) { failed += 1; }
        }
        return { ok: sent > 0, sent, failed };
      };

      const autoResumeIfStopped = () => {
        if (!autoSendOnStop) return;
        if (isRunningNow()) return;
        clearTimeout(autoStopTimerRef.current);
        autoStopTimerRef.current = setTimeout(async () => {
          try {
            if (isRunningNow()) return;
            const rowsNow = freshRowsNow() || rowsRef.current || [];
            if (!rowsNow.length) return;
            await performResume(rowsNow.map((_, i) => i), rowsNow);
          } catch (_) {}
        }, 500);
      };
      const autoResumeRef = useRef(autoResumeIfStopped);
      autoResumeRef.current = autoResumeIfStopped;

      const pullIntoComposer = async (item) => {
        const conv = typeof getConversationRef.current === 'function' ? getConversationRef.current() : null;
        const actions = typeof getInputActionsRef.current === 'function' ? getInputActionsRef.current() : null;
        const content = await queueContentOf(item, readImageRef.current);
        const text = (item && item.text ? item.text : '').trim();
        const files = [];
        for (const blk of content) {
          if (!blk || blk.type !== 'image' || !blk.data) continue;
          try {
            const bin = atob(blk.data);
            const bytes = new Uint8Array(bin.length);
            for (let k = 0; k < bin.length; k += 1) bytes[k] = bin.charCodeAt(k);
            files.push(new File([bytes], blk.name || `image-${files.length + 1}.png`, { type: blk.mediaType || 'image/png' }));
          } catch (_) {}
        }
        let added = 0;
        if (files.length && conv && typeof conv.createDrafts === 'function' && actions && typeof actions.addAttachments === 'function') {
          try {
            const descs = conv.createDrafts(sessionId, files, false) || [];
            const ids = descs.map((d) => d && d.id).filter(Boolean);
            if (ids.length) { actions.addAttachments(ids); added = ids.length; }
          } catch (_) {}
        }
        if (text) {
          let ok = false;
          if (actions && typeof actions.insertText === 'function') {
            try {
              const span = typeof actions.captureInsertion === 'function' ? actions.captureInsertion() : undefined;
              actions.insertText(text, span);
              ok = true;
            } catch (_) { ok = false; }
          }
          if (!ok) insertTextFallback(text);
        }
        return { hadText: !!text, images: added };
      };

      // 跟踪本会话运行状态：只在 true→false（真正停止）时触发「停止后自动发第一条」
      useEffect(() => {
        if (!sessionId || typeof sessionService !== 'function') return undefined;
        const svc = sessionService();
        const binding = svc && typeof svc.binding === 'function' ? svc.binding(sessionId) : null;
        const session = binding && binding.session;
        if (!session || typeof session.getSnapshot !== 'function') return undefined;
        const read = () => { try { const s = session.getSnapshot(); return !!(s && s.running); } catch (_) { return false; } };
        prevRunningRef.current = read();
        const check = () => {
          const now = read();
          const was = prevRunningRef.current;
          if (now === was) return;
          prevRunningRef.current = now;
          if (was && !now && autoResumeRef.current) autoResumeRef.current();
        };
        let unsub = null;
        try { if (typeof session.subscribe === 'function') unsub = session.subscribe(check); } catch (_) {}
        const iv = setInterval(check, 600);
        return () => { if (typeof unsub === 'function') { try { unsub(); } catch (_) {} } clearInterval(iv); };
      }, [sessionId]);

      // 给队列行注入 ↺ 取回 / ▶ 立即运行 两个按钮（与 ⑂ 分叉、🛡 盾牌 同款插件式注入）
      useEffect(() => {
        const pullAttr = `data-${NS}-qv-pull`;
        const runAttr = `data-${NS}-qv-run`;
        const liveCount = rows.length;
        const clearExtras = () => {
          if (typeof document === 'undefined') return;
          for (const sel of [`[${pullAttr}]`, `[${runAttr}]`]) {
            for (const node of Array.from(document.querySelectorAll(sel))) {
              if (node.parentNode) node.parentNode.removeChild(node);
            }
          }
        };
        if (!sessionId || liveCount === 0 || (!pullBackOn && !runNowOn) || typeof document === 'undefined') {
          clearExtras();
          return undefined;
        }
        const rowIndexAt = (li, list) => {
          let idx = -1;
          let n = 0;
          for (const child of Array.from(list.children)) {
            if (!(child instanceof HTMLElement) || child.hasAttribute('data-submission-echo')) continue;
            if (child === li) { idx = n; break; }
            n += 1;
          }
          return idx;
        };
        const runPull = async (li) => {
          const list = li.parentElement;
          if (!list) return;
          const idx = rowIndexAt(li, list);
          const row = idx >= 0 ? (rowsRef.current || [])[idx] : null;
          if (!row) { flashTip(li, t('queueVault.pullBack.gone'), 'warn'); return; }
          const item = vaultItemOf(row, idx);
          if (!(item && ((item.text && item.text.trim()) || (item.images && item.images.length)))) {
            flashTip(li, t('queueVault.pullBack.none'), 'warn');
            return;
          }
          const actions = typeof getInputActionsRef.current === 'function' ? getInputActionsRef.current() : null;
          const conv = typeof getConversationRef.current === 'function' ? getConversationRef.current() : null;
          if ((!actions || typeof actions.insertText !== 'function') && !conv) {
            flashTip(li, t('queueVault.pullBack.unavailable'), 'error');
            return;
          }
          try {
            await pullIntoComposer(item);
            const src = typeof sourceFaceRef.current === 'function' ? sourceFaceRef.current() : null;
            let removed = true;
            if (src && typeof src.updateQueue === 'function') {
              const res = await src.updateQueue(row.id, { kind: 'remove' });
              if (res && res.ok === false) {
                const code = res.error && res.error.code;
                if (code !== 'session/queue-item-not-found') removed = false;
              }
            } else {
              removed = false;
            }
            flashTip(li, t(removed ? 'queueVault.pullBack.done' : 'queueVault.pullBack.partial'), removed ? null : 'warn');
          } catch (err) {
            console.warn(LOG, 'queue pull-back failed:', String((err && err.message) || err || ''));
            flashTip(li, t('queueVault.pullBack.failed'), 'error');
          }
        };
        const runNowClick = async (li) => {
          if (isRunningNow()) { flashTip(li, t('queueVault.runNow.running'), 'warn'); return; }
          const list = li.parentElement;
          if (!list) return;
          const idx = rowIndexAt(li, list);
          const base = (rowsRef.current || []).slice();
          const row = idx >= 0 ? base[idx] : null;
          if (!row) { flashTip(li, t('queueVault.runNow.gone'), 'warn'); return; }
          const order = [idx];
          for (let i = 0; i < base.length; i += 1) if (i !== idx) order.push(i);
          try {
            const res = await performResume(order, base);
            flashTip(li, t(res && res.ok ? 'queueVault.runNow.done' : 'queueVault.runNow.failed'), res && res.ok ? null : 'error');
          } catch (err) {
            console.warn(LOG, 'queue run-now failed:', String((err && err.message) || err || ''));
            flashTip(li, t('queueVault.runNow.failed'), 'error');
          }
        };
        const makeBtn = (attr, cls, tipKey, glyph, onClick) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `${NS}-${cls}`;
          btn.setAttribute(attr, '');
          const tip = t(tipKey);
          btn.setAttribute('title', tip);
          btn.setAttribute('aria-label', tip);
          btn.innerHTML = `<span class="${NS}-${cls}-glyph" aria-hidden="true">${glyph}</span>`;
          btn.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); void onClick(); });
          return btn;
        };
        const sync = () => {
          const docks = document.querySelectorAll('[data-queue-dock]');
          for (const dock of Array.from(docks)) {
            const list = dock.querySelector('ul');
            if (!list) continue;
            let seen = 0;
            for (const li of Array.from(list.children)) {
              if (!(li instanceof HTMLElement) || li.hasAttribute('data-submission-echo')) continue;
              if (seen >= liveCount) break;
              seen += 1;
              const actions = li.lastElementChild;
              if (!actions || actions.tagName !== 'DIV') continue;
              const buttons = actions.querySelectorAll('button');
              if (buttons.length < 3) continue;
              if (runNowOn && !actions.querySelector(`[${runAttr}]`)) {
                actions.insertBefore(makeBtn(runAttr, 'qv-run', 'queueVault.runNow.tip', '▶', () => runNowClick(li)), actions.firstChild);
              }
              if (pullBackOn && !actions.querySelector(`[${pullAttr}]`)) {
                actions.insertBefore(makeBtn(pullAttr, 'qv-pull', 'queueVault.pullBack.tip', '⟲', () => runPull(li)), actions.firstChild);
              }
            }
          }
        };
        let frame = 0;
        const schedule = () => { if (frame) return; frame = requestAnimationFrame(() => { frame = 0; sync(); }); };
        sync();
        const obs = new MutationObserver(schedule);
        obs.observe(document.body, { childList: true, subtree: true });
        return () => { obs.disconnect(); if (frame) cancelAnimationFrame(frame); clearExtras(); };
      }, [sessionId, rows.length, pullBackOn, runNowOn]);

      useEffect(() => {
        // 切会话：重读该会话自己的快照，收起提醒，不残留上一个会话的状态
        setVault(readVault(sessionId));
        setAlertVisible(false);
        setBusy(false);
        setError(false);
        busyRef.current = false;
        sawRows.current = false;
        seenRef.current = { ids: new Set(), keys: new Set() };
        lastWrite.current = '';
        setConfirmAction(null);
        setPanelOpen(false);
        setPanelStyle(null);
        setExpanded(new Set());
        setBusyId(null);
        setPreview(null);
        setRemoveArm(null);
      }, [sessionId]);

      // 删除是两段式：点一下进入「确认删除」，4s 内没再点就自动复原，防误删。
      useEffect(() => {
        if (!removeArm) return undefined;
        const timer = setTimeout(() => { setRemoveArm(null); hideQvBtnTip(); }, 4000);
        return () => clearTimeout(timer);
      }, [removeArm]);

      // 自绘 tooltip 挂 body，只靠图标 onMouseLeave 收；一旦图标随面板一起卸载
      // （删到空 / 点外部 / Esc / 关清单），mouseleave 不再触发，提示就会僵在屏幕上。
      // 这里兜底：任意 pointerdown / 滚动 / 缩放 / 组件卸载都收掉它。
      useEffect(() => {
        if (typeof document === 'undefined') return undefined;
        const hide = () => hideQvBtnTip();
        document.addEventListener('pointerdown', hide, true);
        window.addEventListener('scroll', hide, true);
        window.addEventListener('resize', hide);
        return () => {
          document.removeEventListener('pointerdown', hide, true);
          window.removeEventListener('scroll', hide, true);
          window.removeEventListener('resize', hide);
          hide();
        };
      }, []);
      // 面板关闭 / 提醒消失时也收掉（覆盖 Esc、放回成功后面板异步消失等无 pointerdown 的路径）。
      // 同时复位待确认态：否则关清单再打开时 removeArm 还留着，第一下就会直接删掉（比要两下更危险）。
      useEffect(() => {
        if (!panelOpen) setRemoveArm(null);
        if (!panelOpen || !alertVisible) hideQvBtnTip();
      }, [panelOpen, alertVisible]);

      // 清单打开时：按提醒条位置摆放（贴上方、右缘钳进视口），窗口变化时重算。
      useEffect(() => {
        if (!panelOpen) return undefined;
        const place = () => {
          const el = chipRef.current;
          if (!el || typeof window === 'undefined') return;
          const r = el.getBoundingClientRect();
          const vw = (typeof document !== 'undefined' && document.documentElement.clientWidth)
            || window.innerWidth || 1024;
          // 宽度取输入框（提醒条所在 dock 行）宽度的 60%
          const hostEl = el.parentElement || el;
          const hostRect = hostEl.getBoundingClientRect();
          const hostW = Math.round(hostRect.width) || Math.round(r.width) || 480;
          const width = Math.max(260, Math.min(Math.round(hostW * 0.6), vw - 16));
          // 左缘对齐输入框卡片左缘（dock 行比卡片再内缩 8px）
          const left = Math.max(8, Math.min(hostRect.left - 8, vw - width - 8));
          // 原地展开：底边压到「输入框卡片」上边缘上方 6px（此前贴的是提醒条，离输入框还隔着一整行），
          // 展开时药丸隐藏，避免两个框同时出现。
          const composerEl = qvComposerCardFor(r);
          const anchorTop = composerEl ? composerEl.getBoundingClientRect().top : r.top;
          const gap = 6;
          const bottom = Math.max(8, (window.innerHeight || 768) - anchorTop + gap);
          const maxHeight = Math.max(160, anchorTop - gap - 8);
          setPanelStyle({ left, bottom, width, maxHeight });
        };
        place();
        window.addEventListener('resize', place);
        window.addEventListener('scroll', place, true);
        return () => {
          window.removeEventListener('resize', place);
          window.removeEventListener('scroll', place, true);
        };
      }, [panelOpen]);

      // 点面板/提醒条以外关闭；Esc 先收确认、再收清单、最后收大图。
      useEffect(() => {
        if (!panelOpen) return undefined;
        const onDown = (e) => {
          const p = panelRef.current;
          const c = chipRef.current;
          if (p && p.contains(e.target)) return;
          if (c && c.contains(e.target)) return; // 提醒条自己负责开合
          setPanelOpen(false);
          setConfirmAction(null);
        };
        document.addEventListener('pointerdown', onDown, true);
        return () => document.removeEventListener('pointerdown', onDown, true);
      }, [panelOpen]);

      useEffect(() => {
        if (!panelOpen && !preview) return undefined;
        const onKey = (e) => {
          if (!e || e.key !== 'Escape') return;
          if (preview) { setPreview(null); return; }
          if (confirmAction) { setConfirmAction(null); return; }
          setPanelOpen(false);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
      }, [panelOpen, preview, confirmAction]);

      useEffect(() => {
        if (!enabled || !sessionId) return undefined;
        const hasRows = rows.length > 0;
        if (hasRows) {
          // 「见过」要同步记账，不等 250ms：消息可能在写回定时器到期前就被
          // 删掉/消费掉，那时 cleanup 会取消定时器，漏记会把已删消息当
          // 「从未出现」永久留在快照里造成误报。
          const live = liveIndex(rows);
          for (const id of live.ids) seenRef.current.ids.add(id);
          for (const key of live.keys) seenRef.current.keys.add(key);
          sawRows.current = true;
        }
        const timer = setTimeout(() => {
          if (hasRows) {
            const items = rows.map(vaultItemOf).filter(Boolean);
            // 合并写回，绝不整体覆盖：旧快照里「从未在本轮出现过」的条目
            // （重启丢失的保护消息）必须留着，发新消息入队不能把它冲掉。
            const nowKeys = new Set(items.map(queueFingerprint));
            const carried = readVaultItems(sessionId).filter((it) =>
              !nowKeys.has(queueFingerprint(it)) && !seenHasItem(seenRef.current, it));
            const next = { v: QUEUE_VAULT_VERSION, items: [...items, ...carried] };
            const serialized = JSON.stringify(next);
            // 内容指纹没变就不 setState，避免 projection 引用抖动引发写回循环
            if (serialized !== lastWrite.current) {
              lastWrite.current = serialized;
              writeVault(sessionId, next);
              setVault(next);
            }
          } else if (sawRows.current) {
            // 队列被消费空/手动清空：只移除「曾出现过」的条目；重启丢失且从未
            // 出现过的继续留在快照里，琥珀提醒不消失，用户随时可放回。
            const kept = readVaultItems(sessionId)
              .filter((it) => !seenHasItem(seenRef.current, it));
            if (kept.length) {
              const next = { v: QUEUE_VAULT_VERSION, items: kept };
              const serialized = JSON.stringify(next);
              if (serialized !== lastWrite.current) {
                lastWrite.current = serialized;
                writeVault(sessionId, next);
                setVault(next);
              }
            } else {
              // 本地确实把队列消费空了 → 保险箱同步清空，避免下次误报
              writeVault(sessionId, null);
              setVault(null);
              sawRows.current = false;
              lastWrite.current = '';
            }
          }
        }, 250);
        return () => clearTimeout(timer);
      }, [enabled, sessionId, rows]);

      // 重启/刷新边界核对：快照里「投影里没有」的条目，如果该会话已发送的用户消息
      // 历史里已有同文本记录，说明它其实早已发出（只是重启那一刻恰好被消费/投递），
      // 从快照里划掉，避免重启后误报「可放回」。真实丢失（从未发出）历史里没有对应
      // 记录，继续保留、提醒照旧。判定只针对「投影里缺」的条目，动不到仍在队列里的。
      useEffect(() => {
        if (!enabled || !sessionId) return undefined;
        let cancelled = false;
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const norm = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
        // 直接读宿主 inbox 投影的最新快照，不依赖渲染时的旧 rows 闭包
        const freshRows = () => {
          try {
            const svc = sessionService && sessionService();
            const binding = svc && typeof svc.binding === 'function' ? svc.binding(sessionId) : null;
            const inbox = binding && binding.session && binding.session.projections
              ? binding.session.projections.faceOf('inbox').getSnapshot()
              : null;
            return inbox && Array.isArray(inbox['next-turn']) ? inbox['next-turn'] : [];
          } catch (_) {
            return [];
          }
        };
        const run = async () => {
          // 冷启动时投影/事件历史都要等宿主回流，轮询几次拿到发送历史再核对
          for (let i = 0; i < 10 && !cancelled; i++) {
            let texts = [];
            try { texts = typeof readTranscript === 'function' ? readTranscript() : []; } catch (_) { texts = []; }
            const sent = new Set(texts.map(norm).filter(Boolean));
            if (sent.size) {
              const cur = readVaultItems(sessionId);
              if (cur.length) {
                const lost = missingItems(cur, freshRows());
                const hit = lost.filter((it) => sent.has(norm(it.text)));
                if (hit.length) {
                  const drop = new Set(hit.map((it) => it.id));
                  const rest = readVaultItems(sessionId).filter((it) => !drop.has(it.id));
                  const next = rest.length ? { v: QUEUE_VAULT_VERSION, items: rest } : null;
                  writeVault(sessionId, next);
                  lastWrite.current = JSON.stringify(next || {});
                  setVault(next);
                }
              }
              return; // 已拿到发送历史并核对完毕
            }
            await sleep(250);
          }
        };
        run();
        return () => { cancelled = true; };
      }, [enabled, sessionId]);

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

      // 队列行「⑂ 分叉」：把某条排队消息另开一条新会话去跑（官方 fork 快照隔离，
      // 切点=最近一个已完成 turn，天然不含进行中的半截），并从源队列删掉该条防双跑。
      // DOM 注入方式与上面的保护盾一致：宿主 QueueDock 没有开放行级 slot，只能往每条
      // 消息的 .actions 里插按钮。
      useEffect(() => {
        const forkAttr = `data-${NS}-qv-fork`;
        const liveCount = rows.length;
        const clearForks = () => {
          if (typeof document === 'undefined') return;
          for (const node of Array.from(document.querySelectorAll(`[${forkAttr}]`))) {
            if (node.parentNode) node.parentNode.removeChild(node);
          }
        };
        if (!sessionId || liveCount === 0 || typeof document === 'undefined') {
          clearForks();
          return undefined;
        }
        const tip = t('queueVault.fork.tip');

        const runFork = async (li, btn) => {
          if (btn.getAttribute('data-busy') === '1') return;
          const list = li.parentElement;
          if (!list) return;
          // 点击时重新按 DOM 顺序算行号，避免队列增删后闭包里的旧下标错位
          let idx = -1;
          let n = 0;
          for (const child of Array.from(list.children)) {
            if (!(child instanceof HTMLElement) || child.hasAttribute('data-submission-echo')) continue;
            if (child === li) { idx = n; break; }
            n += 1;
          }
          const row = idx >= 0 ? (rowsRef.current || [])[idx] : null;
          if (!row) { flashTip(btn, t('queueVault.fork.gone'), 'warn'); return; }
          const svc = typeof sessionServiceRef.current === 'function' ? sessionServiceRef.current() : null;
          if (!svc || typeof svc.fork !== 'function' || typeof svc.using !== 'function') {
            flashTip(btn, t('queueVault.fork.unavailable'), 'error');
            return;
          }
          btn.setAttribute('data-busy', '1');
          btn.setAttribute('aria-busy', 'true');
          try {
            const item = vaultItemOf(row, idx);
            // 先读内容（含图片字节）：源条删除后附件会被 retire，之后就再也读不回字节
            const content = await queueContentOf(item, readImageRef.current);
            // 官方 fork；atSeq 省略 = 最近一个已完成 turn 的结尾（不用「切运行中」）
            const childId = await svc.fork({ sessionId, increaseTitle: true });
            if (!childId) throw new Error('fork returned no session id');
            console.info(LOG, 'queue fork -> child', childId);
            // 把这条排队内容投到子会话（queue 模式：追加在当前轮之后，空闲则直接开跑）
            await svc.using(childId, { source: 'dsh-cockpit-queue-fork' }, async (ref) => {
              const child = ref && ref.binding && ref.binding.session;
              if (!child || typeof child.prompt !== 'function') throw new Error('child session unavailable');
              // 官方 fork 快照是把源会话前缀事件原样重放，其中也包括「排队消息」的 inbox 事件，
              // 于是子会话会继承源队列里同一批待跑消息（含正在跑那一轮的输入），直接开跑就串了。
              // 这里把子会话继承来的队列清空，只投我们这一条。
              const readInbox = () => {
                try {
                  const p = child.projections;
                  if (!p) return undefined;
                  if (typeof p.get === 'function') return p.get('inbox');
                  if (typeof p.values === 'function') return p.values().inbox;
                } catch (_) { return undefined; }
                return undefined;
              };
              let inbox = readInbox();
              for (let i = 0; i < 20 && !inbox; i++) { await new Promise((r) => setTimeout(r, 100)); inbox = readInbox(); }
              if (inbox) {
                for (const target of ['next-turn', 'next-step']) {
                  const queued = Array.isArray(inbox[target]) ? inbox[target] : [];
                  for (const q of queued) {
                    if (!q || !q.id) continue;
                    try { await child.updateQueue(q.id, { kind: 'remove' }); } catch (_) { /* ignore */ }
                  }
                }
              }
              const res = await child.prompt(content, 'queue');
              if (res && res.ok === false) throw new Error('child prompt rejected');
            });
            // 从源队列删掉这条，避免源会话再跑一遍
            let removed = true;
            try {
              const src = typeof sourceFaceRef.current === 'function' ? sourceFaceRef.current() : null;
              if (src && typeof src.updateQueue === 'function') {
                const res = await src.updateQueue(row.id, { kind: 'remove' });
                if (res && res.ok === false) {
                  const code = res.error && res.error.code;
                  if (code !== 'session/queue-item-not-found') removed = false;
                }
              } else {
                removed = false;
              }
            } catch (_) { removed = false; }
            if (readBoolPref(PREF_KEYS.forkAutoAside, true) && typeof mirrorOpener === 'function') {
              try { mirrorOpener(childId); } catch (_) { /* 右栏不可用不影响分叉本身 */ }
            }
            if (!removed) flashTip(btn, t('queueVault.fork.dupRisk'), 'warn');
          } catch (err) {
            const msg = String((err && err.message) || err || '');
            console.warn(LOG, 'queue fork failed:', msg);
            const noTurn = /fork-unavailable|no completed turn/i.test(msg);
            flashTip(btn, t(noTurn ? 'queueVault.fork.noTurn' : 'queueVault.fork.failed'), 'error');
          } finally {
            btn.removeAttribute('data-busy');
            btn.removeAttribute('aria-busy');
          }
        };

        const sync = () => {
          const docks = document.querySelectorAll('[data-queue-dock]');
          for (const dock of Array.from(docks)) {
            const list = dock.querySelector('ul');
            if (!list) continue;
            let seen = 0;
            for (const li of Array.from(list.children)) {
              // data-submission-echo 是本地乐观项，还没进 Host 队列
              if (!(li instanceof HTMLElement) || li.hasAttribute('data-submission-echo')) continue;
              if (seen >= liveCount) break;
              seen += 1;
              const actions = li.lastElementChild;
              if (!actions || actions.tagName !== 'DIV') continue;
              const buttons = actions.querySelectorAll('button');
              if (buttons.length < 3) continue; // 编辑态只有 保存/取消，别插
              if (actions.querySelector(`[${forkAttr}]`)) continue;
              const btn = document.createElement('button');
              btn.type = 'button';
              btn.className = `${NS}-qv-fork`;
              btn.setAttribute(forkAttr, '');
              btn.setAttribute('title', tip);
              btn.setAttribute('aria-label', tip);
              btn.innerHTML = `<span class="${NS}-qv-fork-glyph" aria-hidden="true">⑂</span>`;
              btn.addEventListener('click', (ev) => {
                ev.preventDefault();
                ev.stopPropagation();
                void runFork(li, btn);
              });
              actions.insertBefore(btn, actions.firstChild);
            }
          }
        };
        let frame = 0;
        const schedule = () => {
          if (frame) return;
          frame = requestAnimationFrame(() => { frame = 0; sync(); });
        };
        sync();
        const obs = new MutationObserver(schedule);
        obs.observe(document.body, { childList: true, subtree: true });
        return () => {
          obs.disconnect();
          if (frame) cancelAnimationFrame(frame);
          clearForks();
        };
      }, [sessionId, rows.length]);

      const items = vault && Array.isArray(vault.items) ? vault.items : [];
      // id / rpcId / 内容指纹三选一命中就认为「这条已经在队列里了」，避免误报
      const pending = missingItems(items, rows);
      const alert = pending.length > 0;
      // 异步放回流程里必须读「最新」快照/清单，不能用渲染时的旧闭包
      const itemsRef = useRef(items);
      itemsRef.current = items;

      // 删除/消费队列时投影先变、快照要 250ms 才跟上，那段窗口里 pending 会短暂 >0。
      // 只有连续稳定 600ms 都仍有未显示消息（真·重启 cold session）才亮琥珀提醒，
      // 这样正常删除绝不会闪出一块白底黄字。
      useEffect(() => {
        if (!enabled || !alert) {
          setAlertVisible(false);
          setError(false); // 提醒收起时顺手清掉上一轮的失败态，别带到下一次
          setPanelOpen(false); // 没东西可放就收起清单/确认
          setConfirmAction(null);
          return undefined;
        }
        const timer = setTimeout(() => setAlertVisible(true), 600);
        return () => clearTimeout(timer);
      }, [enabled, alert]);

      // 平时零打扰：队列正常时不渲染提醒条，保护状态改由队列行内的盾牌图标表达；
      // 只有重启后「快照里有、投影里没有」才亮琥珀条，点开是「可放回清单」：
      // 逐条查看完整内容（含图片）后单选放回，或一键全部放回；队列为空时先确认一次。
      if (!enabled || !alertVisible) return null;

      const pruneVault = (done) => {
        const rest = readVaultItems(sessionId).filter((x) => !done.has(x.id));
        const next = rest.length ? { v: QUEUE_VAULT_VERSION, items: rest } : null;
        writeVault(sessionId, next);
        lastWrite.current = JSON.stringify(next || {});
        setVault(next);
      };

      /** 单条删除：两段式确认后，本地快照移除 + 同步删服务端队列那条（根治「删了又冒出来」）。 */
      const removeOne = (it) => {
        if (!it) return;
        if (removeArm !== it.id) { setRemoveArm(it.id); return; }
        setRemoveArm(null);
        hideQvBtnTip();
        // 1) 本地快照立即移除，不阻塞、不等网络。
        pruneVault(new Set([it.id]));
        // 2) 同步删服务端 pending 队列里这条（按 message.id 精确定位）。
        //    宿主 updateQueue(remove) 会 agent.inbox.remove 并落一条 outcome=canceled 的
        //    agent/inbox/spliced 事件，auto-resume 重放时据此判定「已取消」不再补回。
        //    服务端本就不在队列(not-found)或其它异常都不影响本地删除结果，吞掉即可。
        try {
          const face = typeof sourceFaceRef.current === 'function' ? sourceFaceRef.current() : null;
          if (face && typeof face.updateQueue === 'function') {
            Promise.resolve(face.updateQueue(it.id, { kind: 'remove' })).catch(() => {});
          }
        } catch (_) { /* 无 face / session 不可用：本地已删，忽略 */ }
      };

      /** 真·放回若干条：先复核投影（服务端队列还在就只清快照、绝不重放），再逐条重新入队。 */
      const putBack = async (targets) => {
        if (busyRef.current) return;
        const list = (Array.isArray(targets) ? targets : []).filter(Boolean);
        if (!list.length) return;
        busyRef.current = true;
        setBusy(true);
        setError(false);
        setConfirmAction(null);
        setBusyId(list.length === 1 ? list[0].id : '__all__');
        try {
          // 保险：先让宿主把 projection 重新拉一遍，再等它回流一小会儿。
          // 若服务端队列其实还在、只是 UI 没加载出来，就不重放（重放会产生重复消息）。
          if (typeof refreshProjections === 'function') {
            try { await refreshProjections(sessionId); } catch (_) { /* 只读刷新，失败继续 */ }
            for (let i = 0; i < 6; i += 1) {
              if (!list.some((it) => missingItems([it], rowsRef.current).length > 0)) break;
              await new Promise((resolve) => setTimeout(resolve, 150));
            }
          }
          if (typeof submitQueue !== 'function') throw new Error('queue submitter unavailable');
          const done = new Set();
          for (const it of list) {
            // 投影里已经有了（只是 QueueDock 没画出来）→ 只从快照划掉，绝不重放
            if (missingItems([it], rowsRef.current).length === 0) {
              done.add(it.id);
              pruneVault(done);
              continue;
            }
            // 放回 = 真·重新入队（含图片），图片随消息一起回去，不降级成占位文字
            const content = await queueContentOf(it, readImageRef.current);
            const result = await submitQueue(content, 'queue');
            if (result && result.ok === false) throw new Error('submit rejected');
            // 重放会生成新 attachmentId，内容指纹对不上旧快照；
            // 成功一条立刻从快照划掉，避免下一轮又误报「未显示」或重复放回
            done.add(it.id);
            pruneVault(done);
          }
          lastWrite.current = '';
        } catch (_) {
          // 失败保留未放回的项，面板还开着，点「放回」即可重试；已成功的已从快照移除
          setError(true);
        } finally {
          busyRef.current = false;
          setBusy(false);
          setBusyId(null);
        }
      };

      const queueEmptyNow = () => (rowsRef.current || []).length === 0;

      const askAll = () => {
        if (busyRef.current) return;
        const list = missingItems(itemsRef.current, rowsRef.current);
        if (!list.length) return;
        // 只有「队列空 + 本轮已空闲」时，放回的第一条才会立刻开跑，才需要二次确认；
        // 队列空但会话正在跑 → 直接放回、入队等本轮结束，不弹确认。
        if (queueEmptyNow() && !isRunningNow()) { setConfirmAction({ kind: 'all' }); return; }
        void putBack(list);
      };

      const askOne = (it) => {
        if (busyRef.current || !it) return;
        if (queueEmptyNow() && !isRunningNow()) { setConfirmAction({ kind: 'one', id: it.id }); return; }
        void putBack([it]);
      };

      const runConfirm = () => {
        const act = confirmAction;
        if (!act) return;
        const list = missingItems(itemsRef.current, rowsRef.current);
        if (act.kind === 'all') { void putBack(list); return; }
        const one = list.find((x) => x.id === act.id);
        if (one) void putBack([one]);
        else {
          setConfirmAction(null);
          flashTip(chipRef.current, t('queueVault.panel.already'), 'warn');
        }
      };

      const toggleExpanded = (id) => {
        setExpanded((prev) => {
          const next = new Set(prev);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          return next;
        });
      };

      const closePanel = () => {
        setPanelOpen(false);
        setConfirmAction(null);
      };

      const onChipClick = () => {
        if (busyRef.current) return;
        setConfirmAction(null);
        setPanelOpen((open) => !open);
      };

      const ignore = () => {
        // 误报时丢掉这份快照，别再提醒；不影响服务端队列
        writeVault(sessionId, null);
        setVault(null);
        setError(false);
        setConfirmAction(null);
        setPanelOpen(false);
        setPreview(null);
        lastWrite.current = '';
      };

      const label = busy
        ? t('queueVault.restoring')
        : error
          ? t('queueVault.failed')
          : t('queueVault.alert').replace('{n}', String(pending.length));

      const confirmBlock = confirmAction
        ? h(
          'div',
          {
            className: `${NS}-qv-confirm ${NS}-qv-confirm-inline`,
            role: 'dialog',
            'aria-label': t('queueVault.confirm.title'),
          },
          h('div', { className: `${NS}-qv-confirm-title` }, t('queueVault.confirm.title')),
          h('div', { className: `${NS}-qv-confirm-text` }, t('queueVault.confirm')),
          h(
            'div',
            { className: `${NS}-qv-confirm-actions` },
            h(
              'button',
              {
                type: 'button',
                className: `${NS}-qv-confirm-btn`,
                'data-variant': 'ghost',
                onClick: () => setConfirmAction(null),
              },
              t('queueVault.confirm.cancel'),
            ),
            h(
              'button',
              {
                type: 'button',
                className: `${NS}-qv-confirm-btn`,
                'data-variant': 'primary',
                onClick: runConfirm,
              },
              t('queueVault.confirm.ok'),
            ),
          ),
        )
        : null;

      const panelNode = panelOpen && panelStyle
        ? portal(
          h(
            'div',
            {
              className: `${NS}-qv-panel`,
              ref: panelRef,
              role: 'dialog',
              'aria-label': t('queueVault.panel.title'),
              style: panelStyle,
            },
            h(
              'div',
              { className: `${NS}-qv-panel-head` },
              h('span', { className: `${NS}-qv-panel-title` }, t('queueVault.panel.title')),
              !confirmAction && pending.length > 0
                ? h('button', {
                  type: 'button',
                  className: `${NS}-qv-panel-putall`,
                  disabled: busy,
                  'data-busy': busy ? '1' : undefined,
                  'aria-label': t('queueVault.panel.restoreAll'),
                  onMouseEnter: (e) => showQvBtnTip(e.currentTarget, busy ? t('queueVault.restoring') : t('queueVault.panel.restoreAll')),
                  onMouseLeave: hideQvBtnTip,
                  onFocus: (e) => showQvBtnTip(e.currentTarget, busy ? t('queueVault.restoring') : t('queueVault.panel.restoreAll')),
                  onBlur: hideQvBtnTip,
                  onClick: askAll,
                }, qvIcon('restore'))
                : null,
              h('span', { className: `${NS}-qv-panel-count` }, String(pending.length)),
              h(
                'button',
                {
                  type: 'button',
                  className: `${NS}-qv-panel-close`,
                  title: t('queueVault.panel.close'),
                  'aria-label': t('queueVault.panel.close'),
                  onClick: closePanel,
                },
                '×',
              ),
            ),
            h(
              'div',
              { className: `${NS}-qv-panel-list` },
              pending.map((it, i) => h(QueueVaultItem, {
                key: it.id,
                item: it,
                index: i,
                readImage,
                expanded: expanded.has(it.id),
                onToggle: () => toggleExpanded(it.id),
                onRestore: () => askOne(it),
                onRemove: () => removeOne(it),
                removeArmed: removeArm === it.id,
                onPreview: setPreview,
                busy: busyId === it.id || busyId === '__all__',
                disabled: busy,
              })),
            ),
            confirmBlock || (error
              ? h(
                'div',
                { className: `${NS}-qv-panel-foot` },
                h(
                  'span',
                  { className: `${NS}-qv-panel-note`, 'data-tone': 'error' },
                  t('queueVault.failed'),
                ),
              )
              : null),
          ),
          typeof document !== 'undefined' ? document.body : null,
        )
        : null;

      const previewNode = preview
        ? portal(
          h(
            'div',
            {
              className: `${NS}-qv-preview`,
              role: 'dialog',
              'aria-label': t('queueVault.panel.preview'),
              onClick: () => setPreview(null),
            },
            h('img', { src: preview, alt: '' }),
          ),
          typeof document !== 'undefined' ? document.body : null,
        )
        : null;

      return h(
        'div',
        { className: `${NS}-qv`, 'data-open': panelOpen ? '1' : '0' },
        panelNode,
        previewNode,
        h(
          'button',
          {
            className: `${NS}-qv-chip`,
            ref: chipRef,
            'data-state': error ? 'error' : 'alert',
            'aria-expanded': panelOpen ? 'true' : 'false',
            'aria-haspopup': 'dialog',
            disabled: busy,
            onClick: onChipClick,
          },
          h('span', { className: `${NS}-qv-glyph` }, busy ? '⟳' : error ? '!' : '•'),
          h('span', { className: `${NS}-qv-text` }, label),
          h('span', { className: `${NS}-qv-caret`, 'aria-hidden': 'true' }, panelOpen ? '⌄' : '⌃'),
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

    /** 「从材质库选一种」的按钮材质行：右侧自绘下拉，点开列出公共材质库（玻璃芯片/跟随背景/保持原样）。 */
    function ChipMaterialRow({ titleKey, descKey, prefKey, child }) {
      const value = usePref(prefKey, 'glass');
      const [open, setOpen] = useState(false);
      const [pos, setPos] = useState(null);
      const trigRef = useRef(null);
      const menuRef = useRef(null);
      const cur = CHIP_MATERIALS[value] || CHIP_MATERIALS.glass;
      const swatch = (id) => h('span', {
        className: `${NS}-chip-swatch${id === 'clear' ? ` ${NS}-chip-swatch-clear` : id === 'off' ? ` ${NS}-chip-swatch-off` : ''}`,
        'aria-hidden': 'true',
      });
      // 弹层挂 body + position:fixed：设置面板是 overflow:hidden 的滚动容器，
      // 绝对定位的下拉会被裁掉（下排的甚至整块看不见）。fixed 到 body 才能出框。
      const place = useCallback(() => {
        const el = trigRef.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        const menuW = Math.max(196, Math.round(r.width));
        const mh = menuRef.current ? menuRef.current.offsetHeight : 132;
        const vw = window.innerWidth || 1200;
        const vh = window.innerHeight || 800;
        let left = Math.round(r.right - menuW);
        left = Math.max(8, Math.min(left, vw - menuW - 8));
        let top = Math.round(r.bottom + 6);
        if (top + mh > vh - 8) {
          const above = Math.round(r.top - mh - 6);
          top = above >= 8 ? above : Math.max(8, vh - mh - 8);
        }
        setPos({ left, top, width: menuW });
      }, []);
      useLayoutEffect(() => { if (open) place(); }, [open, place]);
      useEffect(() => {
        if (!open) return undefined;
        const onDown = (e) => {
          const tg = e.target;
          if (menuRef.current && menuRef.current.contains(tg)) return;
          if (trigRef.current && trigRef.current.contains(tg)) return;
          setOpen(false);
        };
        const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); try { trigRef.current && trigRef.current.focus(); } catch (_) {} } };
        const onScroll = (e) => {
          if (menuRef.current && menuRef.current.contains(e.target)) return;
          place();
        };
        document.addEventListener('mousedown', onDown, true);
        document.addEventListener('keydown', onKey, true);
        window.addEventListener('scroll', onScroll, true);
        window.addEventListener('resize', onScroll);
        return () => {
          document.removeEventListener('mousedown', onDown, true);
          document.removeEventListener('keydown', onKey, true);
          window.removeEventListener('scroll', onScroll, true);
          window.removeEventListener('resize', onScroll);
        };
      }, [open, place]);
      const menu = open ? portal(
        h('div', {
          ref: menuRef, className: `${NS}-chip-menu`, role: 'listbox', 'aria-label': t(titleKey),
          style: {
            position: 'fixed', right: 'auto', bottom: 'auto',
            left: (pos ? pos.left : 0) + 'px', top: (pos ? pos.top : -9999) + 'px',
            width: (pos ? pos.width : 196) + 'px', zIndex: 2000,
          },
        },
          THEME_COMPOSER_CHIP_OPTIONS.map((o) =>
            h('button', {
              key: o.id, type: 'button', role: 'option',
              'aria-selected': o.id === value ? 'true' : 'false',
              className: `${NS}-chip-opt${o.id === value ? ' is-on' : ''}`,
              onClick: () => { writePref(prefKey, o.id); setOpen(false); },
            },
              swatch(o.id),
              h('span', { className: `${NS}-chip-opt-label` }, t(o.labelKey)),
              h('span', { className: `${NS}-chip-opt-chk`, 'aria-hidden': 'true' }),
            )),
        ), document.body) : null;
      return h('div', { className: `${NS}-set-row${child ? ` ${NS}-set-row-child` : ''}` },
        h('div', { style: { minWidth: 0 } },
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          descKey ? h('div', { className: `${NS}-set-row-desc` }, t(descKey)) : null,
        ),
        h('div', { className: `${NS}-chip-picker` },
          h('button', {
            type: 'button', ref: trigRef, className: `${NS}-chip-trigger`,
            'aria-haspopup': 'listbox', 'aria-expanded': open ? 'true' : 'false',
            'aria-label': t(titleKey), title: t(cur.labelKey),
            onClick: () => setOpen((o) => !o),
          },
            swatch(value),
            h('span', { className: `${NS}-chip-trigger-label` }, t(cur.labelKey)),
            h('span', { className: `${NS}-chip-caret`, 'aria-hidden': 'true' }),
          ),
          menu,
        ),
      );
    }

    // 轨道宽度三档：窄 / 中等 / 标准。底层仍存「占宿主默认轨道宽度的百分比」（复用 railNarrowPct），
    // 运行时不用改；读取时按最接近的一档显示。
    const RAIL_WIDTH_PRESETS = [
      { id: 'xnarrow', pct: 50, labelKey: 'settings.railWidth.xnarrow' },
      { id: 'narrow', pct: 67, labelKey: 'settings.railWidth.narrow' },
      { id: 'medium', pct: 83, labelKey: 'settings.railWidth.medium' },
      { id: 'standard', pct: 100, labelKey: 'settings.railWidth.standard' },
    ];
    function railWidthPreset(pct) {
      let best = RAIL_WIDTH_PRESETS[0];
      let bestDiff = Infinity;
      for (const p of RAIL_WIDTH_PRESETS) {
        const d = Math.abs(p.pct - pct);
        if (d < bestDiff) { bestDiff = d; best = p; }
      }
      return best;
    }
    // 元素上下间距四档：极窄 / 窄 / 中等 / 标准（直接存像素值，默认 9=中等）。
    const RAIL_GAP_PRESETS = [
      { id: 'xnarrow', px: 4, labelKey: 'settings.railGap.xnarrow' },
      { id: 'narrow', px: 6, labelKey: 'settings.railGap.narrow' },
      { id: 'medium', px: 9, labelKey: 'settings.railGap.medium' },
      { id: 'standard', px: 12, labelKey: 'settings.railGap.standard' },
    ];
    function railGapPreset(px) {
      let best = RAIL_GAP_PRESETS[0];
      let bestDiff = Infinity;
      for (const p of RAIL_GAP_PRESETS) {
        const d = Math.abs(p.px - px);
        if (d < bestDiff) { bestDiff = d; best = p; }
      }
      return best;
    }
    // 激活页签 7 档：与根元素 data-dsk-tab 一一对应（用户 2026-11-18 选入 1/2/4/5/6/7，并给玻璃凸起加一档细线版），默认玻璃凸起。
    // 排列顺序：顶部颜色条一族（玻璃·细线→玻璃凸起→顶部标签）按条粗细由细到粗挨在一起，其余顺排。
    const TAB_STYLE_OPTIONS = [
      { id: 'glass-thin', labelKey: 'settings.tabStyle.glassThin' },
      { id: 'glass', labelKey: 'settings.tabStyle.glass' },
      { id: 'top', labelKey: 'settings.tabStyle.top' },
      { id: 'pill', labelKey: 'settings.tabStyle.pill' },
      { id: 'underline', labelKey: 'settings.tabStyle.underline' },
      { id: 'outline', labelKey: 'settings.tabStyle.outline' },
      { id: 'solid', labelKey: 'settings.tabStyle.solid' },
    ];

    // 运行中动效 10 档：与根元素 data-dsk-spin 取值一一对应，默认双色环。
    const SPIN_STYLE_OPTIONS = [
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

    /** 分段选择行：右侧一组胶囊按钮（描边 + 轻阴影表达选中，不铺大色块）。 */
    function SegmentedRow({ titleKey, descKey, value, options, onChange, disabled, child }) {
      return h(
        'div',
        { className: child ? `${NS}-set-row ${NS}-set-row-child` : `${NS}-set-row` },
        h('div', { style: { minWidth: 0 } },
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          h('div', { className: `${NS}-set-row-desc` }, t(descKey)),
        ),
        h(
          'div',
          { className: disabled ? `${NS}-set-seg ${NS}-set-seg-off` : `${NS}-set-seg`, role: 'group', 'aria-label': t(titleKey) },
          options.map((opt) =>
            h(
              'button',
              {
                key: opt.id,
                type: 'button',
                className: `${NS}-set-seg-btn`,
                'aria-pressed': value === opt.id ? 'true' : 'false',
                disabled: disabled || undefined,
                onClick: () => { if (!disabled) onChange(opt.id); },
              },
              t(opt.labelKey),
            ),
          ),
        ),
      );
    }

    // 运行中动效选择：一排预览卡片，每档上方是真实旋转的 spinner（data-spin-preview 复用同一套样式变量）。
    function SpinStyleRow({ titleKey, descKey, value, options, onChange, disabled }) {
      return h(
        'div',
        { className: `${NS}-set-row ${NS}-set-row-col` },
        h(
          'div',
          { style: { minWidth: 0 } },
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          h('div', { className: `${NS}-set-row-desc` }, t(descKey)),
        ),
        h(
          'div',
          { className: `${NS}-set-spin-cards`, role: 'group', 'aria-label': t(titleKey) },
          options.map((opt) =>
            h(
              'button',
              {
                key: opt.id,
                type: 'button',
                className: `${NS}-set-spin-card`,
                'aria-pressed': value === opt.id ? 'true' : 'false',
                disabled: disabled || undefined,
                onClick: () => { if (!disabled) onChange(opt.id); },
              },
              h('span', { className: `${NS}-set-spin-preview`, 'data-spin-preview': opt.id },
                h(IconSpinner, { size: 30 })),
              h('span', { className: `${NS}-set-spin-card-label` }, t(opt.labelKey)),
            ),
          ),
        ),
      );
    }

    // 激活页签样式选择：一排预览卡，每档里是真实页签（[data-tab-preview] 复用页签自身的 CSS 声明，不是另画一套）。
    function TabStyleCards({ titleKey, descKey, value, options, onChange, disabled, child }) {
      return h(
        'div',
        { className: `${NS}-set-row ${NS}-set-row-col${child ? ` ${NS}-set-row-child` : ''}` },
        h(
          'div',
          { style: { minWidth: 0 } },
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          h('div', { className: `${NS}-set-row-desc` }, t(descKey)),
        ),
        h(
          'div',
          { className: `${NS}-set-tab-cards`, role: 'group', 'aria-label': t(titleKey) },
          options.map((opt) =>
            h(
              'button',
              {
                key: opt.id,
                type: 'button',
                className: `${NS}-set-tab-card`,
                'aria-pressed': value === opt.id ? 'true' : 'false',
                disabled: disabled || undefined,
                onClick: () => { if (!disabled) onChange(opt.id); },
              },
              h('span', { className: `${NS}-set-tab-preview` },
                h('span', { className: `${NS}-tabbar-tab is-active`, 'data-tab-preview': opt.id },
                  h('span', { className: `${NS}-tabbar-tab-title` }, t('settings.tabStyle.sample')))),
              h('span', { className: `${NS}-set-tab-card-label` }, t(opt.labelKey)),
            ),
          ),
        ),
      );
    }

    // 滑杆行：右侧一个可拖动的 range，刻度即预设档位（stops 按 value 升序）。
    // 内部按「最接近的档位下标」定位滑块，拖动时吸附到对应档位，存储值 = 该档 value。
    function SliderRow({ titleKey, descKey, stops, value, onChange, disabled, child }) {
      let idx = 0;
      let best = Infinity;
      for (let i = 0; i < stops.length; i++) {
        const d = Math.abs(stops[i].value - value);
        if (d < best) { best = d; idx = i; }
      }
      const cur = stops[idx] || stops[0];
      return h(
        'div',
        { className: child ? `${NS}-set-row ${NS}-set-row-child` : `${NS}-set-row` },
        h('div', { style: { minWidth: 0 } },
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          h('div', { className: `${NS}-set-row-desc` }, t(descKey)),
        ),
        h('div', { className: disabled ? `${NS}-set-slider-wrap ${NS}-set-seg-off}` : `${NS}-set-slider-wrap` },
          h('div', { className: `${NS}-set-slider-readout` }, t(cur.labelKey)),
          h('input', {
            type: 'range',
            className: `${NS}-set-slider`,
            min: 0,
            max: stops.length - 1,
            step: 1,
            value: idx,
            disabled: disabled || undefined,
            'aria-label': t(titleKey),
            onInput: (e) => {
              const i = Math.max(0, Math.min(stops.length - 1, Math.round(Number(e.target.value))));
              const s = stops[i];
              if (s && !disabled && s.value !== value) onChange(s.value);
            },
          }),
          h('div', { className: `${NS}-set-slider-ticks` },
            stops.map((s, i) =>
              h('span', { key: s.id, className: `${NS}-set-slider-tick`, 'data-active': i === idx ? '1' : undefined }, t(s.labelKey)),
            ),
          ),
        ),
      );
    }

    // ---------- 自动继续（重启自动继续 + 限流自动继续 + 异常中断自动继续） ----------
    // 配置存宿主（face.getAutoResumeConfig / saveAutoResumeConfig，JSON patch 深合并），
    // 不走 localStorage：扫描与限流监听跑在宿主进程里，配置必须与宿主半同源。

    /** 数字细分行：本地 state 输入，失焦/回车 clamp 后提交（避免每敲一位就发一次 RPC）。 */
    function ArNumRow({ titleKey, descKey, value, min, max, unitKey, onCommit, disabled }) {
      const [text, setText] = useState(String(value));
      const [bad, setBad] = useState(false);
      useEffect(() => setText(String(value)), [value]);
      const commit = () => {
        const n = Number(text);
        if (!Number.isFinite(n) || text.trim() === '') {
          setBad(true);
          setText(String(value));
          return;
        }
        const clamped = Math.min(max, Math.max(min, Math.round(n)));
        if (clamped !== value) onCommit(clamped);
        setText(String(clamped));
        setBad(false);
      };
      return h(
        'div',
        { className: `${NS}-set-row ${NS}-set-row-child` },
        h('div', null,
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          h('div', { className: `${NS}-set-row-desc` }, bad ? `${t('ar.badNum')} ${min}–${max}` : t(descKey)),
        ),
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, flex: 'none' } },
          h('input', {
            className: `${NS}-ar-num`,
            type: 'number',
            inputMode: 'numeric',
            min,
            max,
            disabled,
            value: text,
            'aria-label': t(titleKey),
            onChange: (e) => { setText(e.target.value); setBad(false); },
            onBlur: commit,
            onKeyDown: (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } },
          }),
          h('span', { className: `${NS}-ar-unit` }, t(unitKey)),
        ),
      );
    }

    /** 总开关行：结构与 ToggleRow 一致，但值走宿主配置（save patch），不走 usePref。 */
    function ArSwitchRow({ titleKey, descKey, checked, onToggle, descClamp }) {
      return h(
        'div',
        { className: `${NS}-set-row` },
        h('div', null,
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          h('div', { className: descClamp ? `${NS}-set-row-desc ${NS}-set-row-desc-clamp` : `${NS}-set-row-desc` }, t(descKey)),
        ),
        h(Switch, { checked, label: t(titleKey), onChange: onToggle }),
      );
    }

    /**
     * 自动继续设置区块：三个总开关 + 数字细分行。细分行只在对应总开关打开时显示。
     * 配置读写都经宿主 RPC。两条硬要求（用户拍板）：
     * 1) UI 固定显示——配置读到之前/读失败也照常渲染开关（先用默认值占位），
     *    失败只降级成区块底部一条提示，绝不把整块替换成一行错误；
     * 2) 配置丢失可自愈——宿主本次启动若因文件缺失补了默认模板（rebuilt=true），
     *    用本机 localStorage 里上次的 UI 设置回灌 save，重建用户的配置。
     * 注意 gateway 的 RPC 返回被包了一层 {ok, value}，业务结果在 value 里，
     * 必须先拆包再判 ok/config（历史 bug：未拆包导致永远显示 unavailable）。
     */
    const AR_CONF_KEY = `${NS}:autoResumeConfig`;
    function AutoResumeSection({ face }) {
      const AR_DEFAULT = {
        restart: { enabled: false, windowMs: 900000, limit: 8 },
        rateLimit: { enabled: false, waitMs: 900000, maxAttempts: 3 },
        abnormal: { enabled: false, waitMs: 5000, maxAttempts: 3 },
      };
      const [conf, setConf] = useState(AR_DEFAULT);
      const [note, setNote] = useState('');
      // 恢复上限（宿主 RPC 带回来）：设置页那行说明里的「最多 N 个」跟着它走。
      const unwrap = (r) => (r && typeof r === 'object' && 'ok' in r && 'value' in r ? r.value : r);
      const readLocal = () => {
        try { const raw = lsGetItem(AR_CONF_KEY); return raw ? JSON.parse(raw) : null; } catch { return null; }
      };
      const writeLocal = (c) => { try { lsSetItem(AR_CONF_KEY, JSON.stringify(c)); } catch { /* 隐私模式忽略 */ } };
      const reasonOf = (r, fallback) => String((r && (r.reason || (r.error && r.error.message))) || fallback);
      useEffect(() => {
        let alive = true;
        (async () => {
          const local = readLocal();
          try {
            const raw = await face?.getAutoResumeConfig?.();
            if (!alive) return;
            if (raw === undefined) { setNote(t('ar.err')); return; } // RPC 缺失：保留默认值继续显示
            const res = unwrap(raw);
            if (!res || !res.ok || !res.config) { setNote(reasonOf(res, 'unavailable')); return; }
            setConf(res.config);
            setNote('');
            // 宿主自动重建过配置 → 用本机上次的 UI 设置回灌，避免被默认值覆盖
            if (res.rebuilt === true && local && typeof local === 'object') {
              const saved = unwrap(await face?.saveAutoResumeConfig?.(JSON.stringify(local)));
              if (alive && saved && saved.ok && saved.config) { setConf(saved.config); writeLocal(saved.config); setNote(''); }
              else if (alive) { writeLocal(res.config); }
            } else {
              writeLocal(res.config);
            }
          } catch (e) {
            if (alive) setNote(e?.message ?? String(e));
          }
        })();
        return () => { alive = false; };
      }, [face]);
      const save = async (patch) => {
        try {
          const res = unwrap(await face?.saveAutoResumeConfig?.(JSON.stringify(patch)));
          if (res && res.ok && res.config) { setConf(res.config); writeLocal(res.config); setNote(''); }
          else setNote(reasonOf(res, 'save failed'));
        } catch (e) {
          setNote(e?.message ?? String(e));
        }
      };
      const restart = conf.restart ?? {};
      const rate = conf.rateLimit ?? {};
      const abnormal = conf.abnormal ?? {};
      const rows = [
        h(ArSwitchRow, {
          key: 'ar-restart',
          titleKey: 'ar.restart.title',
          descKey: 'ar.restart.desc',
          checked: restart.enabled === true,
          onToggle: (next) => save({ restart: { enabled: next } }),
        }),
        ...(restart.enabled === true
          ? [
              h(ArNumRow, {
                key: 'ar-restart-window',
                titleKey: 'ar.restart.window.title',
                descKey: 'ar.restart.window.desc',
                value: Math.round((restart.windowMs ?? 900000) / 60000),
                min: 1,
                max: 10080,
                unitKey: 'ar.unit.min',
                onCommit: (n) => save({ restart: { windowMs: n * 60000 } }),
              }),
              h(ArNumRow, {
                key: 'ar-restart-limit',
                titleKey: 'ar.restart.limit.title',
                descKey: 'ar.restart.limit.desc',
                value: restart.limit ?? 8,
                min: 1,
                max: 32,
                unitKey: 'ar.unit.sessions',
                onCommit: (n) => save({ restart: { limit: n } }),
              }),
            ]
          : []),
        h(ArSwitchRow, {
          key: 'ar-rate',
          titleKey: 'ar.rateLimit.title',
          descKey: 'ar.rateLimit.desc',
          checked: rate.enabled === true,
          onToggle: (next) => save({ rateLimit: { enabled: next } }),
        }),
        ...(rate.enabled === true
          ? [
              h(ArNumRow, {
                key: 'ar-rate-attempts',
                titleKey: 'ar.rateLimit.attempts.title',
                descKey: 'ar.rateLimit.attempts.desc',
                value: rate.maxAttempts ?? 3,
                min: 1,
                max: 20,
                unitKey: 'ar.unit.count',
                onCommit: (n) => save({ rateLimit: { maxAttempts: n } }),
              }),
              h(ArNumRow, {
                key: 'ar-rate-wait',
                titleKey: 'ar.rateLimit.wait.title',
                descKey: 'ar.rateLimit.wait.desc',
                value: Math.round((rate.waitMs ?? 900000) / 60000),
                min: 1,
                max: 60,
                unitKey: 'ar.unit.min',
                onCommit: (n) => save({ rateLimit: { waitMs: n * 60000 } }),
              }),
            ]
          : []),
        h(ArSwitchRow, {
          key: 'ar-abnormal',
          titleKey: 'ar.abnormal.title',
          descKey: 'ar.abnormal.desc',
          checked: abnormal.enabled === true,
          onToggle: (next) => save({ abnormal: { enabled: next } }),
        }),
        ...(abnormal.enabled === true
          ? [
              h(ArNumRow, {
                key: 'ar-abnormal-attempts',
                titleKey: 'ar.abnormal.attempts.title',
                descKey: 'ar.abnormal.attempts.desc',
                value: abnormal.maxAttempts ?? 3,
                min: 1,
                max: 20,
                unitKey: 'ar.unit.count',
                onCommit: (n) => save({ abnormal: { maxAttempts: n } }),
              }),
              h(ArNumRow, {
                key: 'ar-abnormal-wait',
                titleKey: 'ar.abnormal.wait.title',
                descKey: 'ar.abnormal.wait.desc',
                value: Math.round((abnormal.waitMs ?? 5000) / 1000),
                min: 1,
                max: 600,
                unitKey: 'ar.unit.sec',
                onCommit: (n) => save({ abnormal: { waitMs: n * 1000 } }),
              }),
            ]
          : []),
      ];
      const memoryNote = t('ar.memory.note').replace('{n}', String(restart?.limit ?? AR_DEFAULT.restart.limit));
      rows.push(h('div', { key: 'ar-memory-note', className: `${NS}-ar-hint` }, memoryNote));
      if (note) {
        rows.push(h('div', { key: 'ar-note', className: `${NS}-ar-err` }, `${t('ar.err')}: ${note}`));
      }
      return rows;
    }

    function ToggleRow({ titleKey, descKey, prefKey, fallback, disabledBy, child, descClamp, onToggle }) {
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
          onChange: (next) => { if (onToggle) onToggle(next); else writePref(prefKey, next); },
        }),
      );
    }

    // 页签菜单「移入回收站」开关：打开前先确认（该功能由第三方插件提供），
    // 确认后经宿主半 RPC 安装/启用插件；关闭则停用插件（不卸载）。
    // 仅渲染开关本体（胶囊），卡片外壳 / 简介 / 示例图由「增强插件」画廊负责。
    function SessionBinSwitch({ face }) {
      const value = usePref(PREF_KEYS.tabMenuDelete, false);
      const notify = (key) => { try { showTabToast(t(key)); } catch (e) { /* ignore */ } };
      const setProvider = (enable) => {
        let p;
        try {
          p = face && typeof face.tabMenuSetProvider === 'function' ? face.tabMenuSetProvider(enable) : Promise.resolve({ ok: false });
        } catch (e) { p = Promise.resolve({ ok: false }); }
        return Promise.resolve(p).then((r) => unwrapRemote(r) || {}).catch(() => ({}));
      };
      const getStatus = () => {
        try {
          if (!face || typeof face.tabMenuProviderStatus !== 'function') return Promise.resolve({});
          return Promise.resolve(face.tabMenuProviderStatus()).then((r) => unwrapRemote(r) || {}).catch(() => ({}));
        } catch (e) { return Promise.resolve({}); }
      };
      const onChange = (next) => {
        if (!next) {
          writePref(PREF_KEYS.tabMenuDelete, false);
          setProvider(false).then((r) => notify(r && r.ok === false ? 'tabMenu.settings.providerFailed' : 'tabMenu.settings.providerDisabled'));
          return;
        }
        if (!face || typeof face.tabMenuSetProvider !== 'function') {
          // 宿主还没重启：RPC 未就位，先不改开关，提示重启后再打开。
          notify('tabMenu.settings.providerRestart');
          return;
        }
        getStatus().then((st) => {
          if (st && st.installed) {
            // 已经装了：直接启用，不弹框
            if (st.enabled) { writePref(PREF_KEYS.tabMenuDelete, true); return; }
            setProvider(true).then((r) => {
              if (!r || r.ok !== true) { notify('tabMenu.settings.providerFailed'); return; }
              writePref(PREF_KEYS.tabMenuDelete, true);
              if (r.application === 'restart-required') notify('tabMenu.settings.providerRestart');
              else notify('tabMenu.settings.providerInstalled');
            });
            return;
          }
          // 没安装：弹框确认后再安装
          showTabConfirm({
            title: t('tabMenu.settings.providerTitle'),
            desc: t('tabMenu.settings.providerDesc'),
            confirmText: t('tabMenu.settings.providerConfirm'),
            danger: false,
            onConfirm: () => {
              setProvider(true).then((r) => {
                if (!r || r.ok !== true) { notify('tabMenu.settings.providerFailed'); return; }
                writePref(PREF_KEYS.tabMenuDelete, true);
                if (r.application === 'restart-required') notify('tabMenu.settings.providerRestart');
                else notify('tabMenu.settings.providerInstalled');
              });
            },
          });
        });
      };
      return h(Switch, { checked: value, label: t('tabMenu.settings.delete.title'), onChange });
    }

    // ---------- 主题色（走宿主官方 ThemeRuntime.overrideTokens 第三方层） ----------
    // 0.2.2-rc.1 实测：overrideTokens(source, tokens) 的 token 值经 ui-layout presenter
    // 逐条 body.style.setProperty，任意 token 名都接受；覆盖 --dsw-static-deepseek-* 静态
    // 色阶后，所有引用点（link / info 按钮 / 气泡 / 侧栏高亮 / deep-diving，含
    // color-mix(var(...)) 派生）自动级联，无需逐别名枚举。light/dark 双值由 presenter
    // 按 colorScheme 挑选，深浅色切换自动重投影。
    const THEME_PRESETS = [
      // 色环顺序排列（相同色系相邻）：紫 → 官方蓝 → 青 → 青绿 → 橙 → 红 → 玫红 → 粉
      { id: 'violet',   light: '#7c3aed', dark: '#a78bfa', labelKey: 'theme.color.violet' },
      { id: 'official', light: '#4176e6', dark: '#7aaaff', labelKey: 'theme.color.official' },
      { id: 'cyan',     light: '#06b6d4', dark: '#22d3ee', labelKey: 'theme.color.cyan' },
      { id: 'teal',     light: '#14b8a6', dark: '#2dd4bf', labelKey: 'theme.color.teal' },
      { id: 'amber',    light: '#f59e0b', dark: '#f7ad31', labelKey: 'theme.color.amber' },
      { id: 'red',      light: '#ef4444', dark: '#f25a5a', labelKey: 'theme.color.red' },
      { id: 'rose',     light: '#f43f5e', dark: '#fb7185', labelKey: 'theme.color.rose' },
      { id: 'pink',     light: '#ec4899', dark: '#f472b6', labelKey: 'theme.color.pink' },
      // ── 经典 Linux 发行版套餐：accent 之外还带标志性底色（bg），点击时与主题色联动切换。
      //    bg.light/dark 是壁纸层 background 值（多层品牌色晕 + 氛围底色），随深浅色自动切换。
      { id: 'ubuntu',   light: '#e95420', dark: '#f07b54', labelKey: 'theme.distro.ubuntu', distro: true,
        bg: { light: 'radial-gradient(1100px 700px at 12% 8%,rgba(233,84,32,.16),transparent 60%),radial-gradient(1000px 700px at 88% 88%,rgba(119,41,83,.13),transparent 62%),#faf6f3',
              dark: 'radial-gradient(1100px 700px at 12% 8%,rgba(233,84,32,.22),transparent 60%),radial-gradient(1000px 700px at 88% 88%,rgba(119,41,83,.35),transparent 62%),#1d0d15' } },
      { id: 'arch',     light: '#1793d1', dark: '#4db2e3', labelKey: 'theme.distro.arch', distro: true,
        bg: { light: 'radial-gradient(1100px 700px at 12% 8%,rgba(23,147,209,.15),transparent 60%),radial-gradient(1000px 700px at 88% 88%,rgba(23,147,209,.09),transparent 62%),#f4f8fb',
              dark: 'radial-gradient(1100px 700px at 12% 8%,rgba(23,147,209,.25),transparent 60%),radial-gradient(1000px 700px at 88% 88%,rgba(23,147,209,.12),transparent 62%),#0c1621' } },
      { id: 'debian',   light: '#d70a53', dark: '#e83977', labelKey: 'theme.distro.debian', distro: true,
        bg: { light: 'radial-gradient(1100px 700px at 12% 8%,rgba(215,10,83,.12),transparent 60%),radial-gradient(1000px 700px at 88% 88%,rgba(215,10,83,.07),transparent 62%),#fbf4f7',
              dark: 'radial-gradient(1100px 700px at 12% 8%,rgba(215,10,83,.22),transparent 60%),radial-gradient(1000px 700px at 88% 88%,rgba(215,10,83,.10),transparent 62%),#1c0b13' } },
      { id: 'fedora',   light: '#51a2da', dark: '#79b8e7', labelKey: 'theme.distro.fedora', distro: true,
        bg: { light: 'radial-gradient(1100px 700px at 12% 8%,rgba(81,162,218,.14),transparent 60%),radial-gradient(1000px 700px at 88% 88%,rgba(81,162,218,.08),transparent 62%),#f3f8fc',
              dark: 'radial-gradient(1100px 700px at 12% 8%,rgba(81,162,218,.22),transparent 60%),radial-gradient(1000px 700px at 88% 88%,rgba(81,162,218,.11),transparent 62%),#0d1a26' } },
      { id: 'mint',     light: '#87cf3e', dark: '#a6de6f', labelKey: 'theme.distro.mint', distro: true,
        bg: { light: 'radial-gradient(1100px 700px at 12% 8%,rgba(135,207,62,.14),transparent 60%),radial-gradient(1000px 700px at 88% 88%,rgba(135,207,62,.08),transparent 62%),#f6faf0',
              dark: 'radial-gradient(1100px 700px at 12% 8%,rgba(135,207,62,.20),transparent 60%),radial-gradient(1000px 700px at 88% 88%,rgba(135,207,62,.10),transparent 62%),#101d0d' } },
      { id: 'opensuse', light: '#73ba25', dark: '#8fcb4e', labelKey: 'theme.distro.opensuse', distro: true,
        bg: { light: 'radial-gradient(1100px 700px at 12% 8%,rgba(115,186,37,.14),transparent 60%),radial-gradient(1000px 700px at 88% 88%,rgba(115,186,37,.08),transparent 62%),#f7faf1',
              dark: 'radial-gradient(1100px 700px at 12% 8%,rgba(115,186,37,.20),transparent 60%),radial-gradient(1000px 700px at 88% 88%,rgba(115,186,37,.10),transparent 62%),#131f09' } },
      { id: 'manjaro',  light: '#35bf5c', dark: '#63d484', labelKey: 'theme.distro.manjaro', distro: true,
        bg: { light: 'radial-gradient(1100px 700px at 12% 8%,rgba(53,191,92,.13),transparent 60%),radial-gradient(1000px 700px at 88% 88%,rgba(53,191,92,.08),transparent 62%),#f2faf5',
              dark: 'radial-gradient(1100px 700px at 12% 8%,rgba(53,191,92,.20),transparent 60%),radial-gradient(1000px 700px at 88% 88%,rgba(53,191,92,.10),transparent 62%),#0c1e13' } },
      { id: 'kde',      light: '#3daee9', dark: '#6fc2f0', labelKey: 'theme.distro.kde', distro: true,
        bg: { light: 'radial-gradient(1100px 700px at 12% 8%,rgba(61,174,233,.14),transparent 60%),radial-gradient(1000px 700px at 88% 88%,rgba(61,174,233,.08),transparent 62%),#f2f8fc',
              dark: 'radial-gradient(1100px 700px at 12% 8%,rgba(61,174,233,.22),transparent 60%),radial-gradient(1000px 700px at 88% 88%,rgba(61,174,233,.11),transparent 62%),#0c1722' } },
    ];
    // 官方默认的 --dsw-alias-link 计算值（light=deepseek-500，dark=deepseek-400）。
    // 首次安装用它判断用户是否还停在官方主题色上。
    const THEME_OFFICIAL_LINKS = ['#4176e6', '#7aaaff'];

    /** 预设 id 或自定义 #RRGGBB → {light, dark} 双色；脏值 → null。 */
    function themeColorsFor(value) {
      if (!value) return null;
      if (typeof value === 'string' && value.startsWith('#')) {
        const hex = normalizeHex(value);
        return hex ? { light: hex, dark: hex } : null; // 自定义色深浅同值：所见即所得
      }
      const hit = THEME_PRESETS.find((p) => p.id === value);
      return hit ? { light: hit.light, dark: hit.dark } : null;
    }

    function themePresetHex(value) {
      const colors = themeColorsFor(value);
      return colors ? colors.light : null;
    }

    const themeMix = (c, pct, base) => `color-mix(in srgb, ${c} ${pct}%, ${base})`;
    const themeMixT = (c, pct) => `color-mix(in srgb, ${c} ${pct}%, transparent)`;

    /** 主题色 → overrideTokens 的 token 表。键必须是 {light, dark} 成对（官方运行时校验），
     *  裸字符串会抛教学错误。静态色阶值给同值（官方浅/深两份样式表里 deepseek 系本来就同值）。 */
    function themeTokensFor(value) {
      const colors = themeColorsFor(value);
      if (!colors) return null;
      const { light: L, dark: D } = colors;
      return {
        // 蓝色阶整体重定向：link / info 按钮 / business 状态 / 气泡 / 侧栏高亮 / deep-diving
        // （含 label-deep-diving 的 color-mix(var(--dsw-static-deepseek-500)…) 派生）全部级联
        '--dsw-static-deepseek-500': { light: L, dark: L },
        '--dsw-static-deepseek-400': { light: D, dark: D },
        '--dsw-static-deepseek-450': { light: D, dark: D },
        '--dsw-static-deepseek-600': { light: themeMix(L, 62, '#16244a'), dark: themeMix(L, 62, '#16244a') },
        '--dsw-static-deepseek-100': { light: themeMix(L, 16, '#ffffff'), dark: themeMix(L, 16, '#ffffff') },
        '--dsw-static-deepseek-200': { light: themeMix(L, 28, '#ffffff'), dark: themeMix(L, 28, '#ffffff') },
        '--dsw-static-deepseek-50': { light: themeMix(L, 8, '#ffffff'), dark: themeMix(L, 8, '#ffffff') },
        '--dsw-static-deepseek-800': { light: themeMix(L, 30, '#283142'), dark: themeMix(L, 30, '#283142') },
        '--dsw-static-deepseek-900': { light: themeMix(L, 20, '#141a26'), dark: themeMix(L, 20, '#141a26') },
        // 别名层兜底：这三处的蓝是写死 hex / 直接引 blue 系，不走 deepseek 静态变量
        '--dsw-alias-bg-document-selection': { light: themeMixT(L, 40), dark: themeMixT(D, 40) },
        '--dsw-alias-onboarding-accent': { light: L, dark: L },
        '--dsw-alias-brand-primary-new-colorprimary-new-color': { light: L, dark: D },
        // 官方「accent 色」层（dsh web Settings→Theme，默认 violet）也在 overrideTokens 里把这批
        // alias 写成具体色值（body inline 实测：business-primary=#a78bfa 等 11 条），压住了官方 CSS
        // 的 var(--dsw-static-deepseek-*) 级联——必须同名覆盖成 var() 引用我们的静态阶，主色才全量联动。
        '--dsw-alias-brand-primary': { light: 'var(--dsw-static-deepseek-500)', dark: 'var(--dsw-static-deepseek-400)' },
        '--dsw-alias-button-primary-fill': { light: 'var(--dsw-static-deepseek-500)', dark: 'var(--dsw-static-deepseek-400)' },
        '--dsw-alias-button-primary-dimmed': { light: 'var(--dsw-static-deepseek-500)', dark: 'var(--dsw-static-deepseek-400)' },
        '--dsw-alias-state-business-primary': { light: 'var(--dsw-static-deepseek-500)', dark: 'var(--dsw-static-deepseek-400)' },
        '--dsw-alias-state-business-tertiary': { light: 'var(--dsw-static-deepseek-100)', dark: 'var(--dsw-static-deepseek-800)' },
        '--dsw-alias-brand-primary-soft': { light: themeMixT('var(--dsw-static-deepseek-500)', 12), dark: themeMixT('var(--dsw-static-deepseek-400)', 12) },
        '--dsw-alias-interactive-bg-hover': { light: themeMixT('var(--dsw-static-deepseek-500)', 10), dark: themeMixT('var(--dsw-static-deepseek-400)', 15) },
        '--dsw-alias-interactive-bg-active': { light: themeMixT('var(--dsw-static-deepseek-500)', 16), dark: themeMixT('var(--dsw-static-deepseek-400)', 24) },
        '--dsw-alias-markdown-tag': { light: themeMixT('var(--dsw-static-deepseek-500)', 18), dark: themeMixT('var(--dsw-static-deepseek-400)', 18) },
        '--dsw-specific-bubble-highlight': { light: themeMixT('var(--dsw-static-deepseek-500)', 16), dark: themeMixT('var(--dsw-static-deepseek-400)', 16) },
        '--dsw-focus-ring-color': { light: 'var(--dsw-static-deepseek-400)', dark: 'var(--dsw-static-deepseek-400)' },
      };
    }

    const THEME_SOURCE = NS;
    const themeState = { service: null, disposer: null };
    /* accent 系 alias 走自持 style 元素 + !important：官方 accent 层（dsh web Settings→Theme）
     * 把这批 alias 写成 body inline 具体色值（inline 普通声明特异性高于任何 author normal 规则，
     * var() 覆盖被它压住），而 stylesheet 的 !important 声明压过 inline 普通声明——这是唯一
     * 确定性赢法，不依赖 ThemeRuntime 的层合并顺序。static 阶照旧走 overrideTokens（已验证生效）。 */
    const THEME_ALIAS_OVERRIDE_KEYS = new Set([
      '--dsw-alias-brand-primary',
      '--dsw-alias-button-primary-fill',
      '--dsw-alias-button-primary-dimmed',
      '--dsw-alias-state-business-primary',
      '--dsw-alias-state-business-tertiary',
      '--dsw-alias-brand-primary-soft',
      '--dsw-alias-interactive-bg-hover',
      '--dsw-alias-interactive-bg-active',
      '--dsw-alias-markdown-tag',
      '--dsw-specific-bubble-highlight',
      '--dsw-focus-ring-color',
    ]);
    const THEME_OVERRIDE_STYLE_ID = NS + '-theme-overrides';

    /** 由 token 表生成 alias 的 !important 覆盖 CSS（light/dark 成对；static 阶引用自身跟随色板） */
    function themeOverrideCss(tokens) {
      const light = [], dark = [];
      for (const [name, modes] of Object.entries(tokens)) {
        if (!THEME_ALIAS_OVERRIDE_KEYS.has(name)) continue;
        light.push(`${name}: ${modes.light} !important;`);
        dark.push(`${name}: ${modes.dark} !important;`);
      }
      if (!light.length) return '';
      return `body{${light.join('')}}body[data-ds-dark-theme]{${dark.join('')}}`;
    }

    /** 写入/移除自持 !important 覆盖层（幂等：内容不变不重写；空 CSS 移除） */
    function applyThemeOverrideStyle(css) {
      let el = document.getElementById(THEME_OVERRIDE_STYLE_ID);
      if (!css) { if (el) el.remove(); return; }
      if (!el) {
        el = document.createElement('style');
        el.id = THEME_OVERRIDE_STYLE_ID;
        document.head.append(el);
      }
      if (el.textContent !== css) el.textContent = css;
    }

    /* ===== 主题效果（毛玻璃 / 液态玻璃） =====
     * GPU 约束：backdrop-filter 只挂在「不滚动的静态 surface」上（侧栏/会话头/右栏/输入卡/弹窗/菜单），
     * 聊天滚动区绝不挂（滚动重算 blur 是 GPU 大户）；blur 半径固定、无 animation/transition 参与 filter、
     * 不加 will-change —— 静止时合成层缓存，不逐帧重算。
     * 覆盖面用宿主稳定锚点 [data-slot] / [data-composer-card] / radix 弹层属性，不碰编译 hash 类名。 */
    const THEME_FX_STYLE_ID = `${NS}-theme-fx`;
    // 每条选择器加 html:root 前缀（特异性 0,2,1）：压过 dream-skin 性能模式层
    // `html[data-dsh-dream-skin-performance] *{backdrop-filter:none!important}`（0,2,0），
    // 否则毛玻璃/液态玻璃在其开启时整体失效。
    const THEME_SURFACE_SELS = [
      '[data-slot="sidebar"]',
      '[data-slot="conversation.session.header"]',
      '[data-slot="rightbar"]',
      '[data-composer-card]',
      '[role="dialog"]',
      '[data-radix-popper-content-wrapper] > *',
    ].map((s) => `html:root ${s}`);
    const THEME_FX_SURFACES = THEME_SURFACE_SELS.join(',');
    // 插件自有表面（任务胶囊 / 各色自绘浮层）：宿主 fx 层的选择器够不到它们，
    // 它们又都用 --dsw-alias-bg-layer-2(≈86% 不透明) 或 --dsw-specific-menu 实色底、且无背景模糊，
    // 结果「胶囊 / 自绘弹层」在任何玻璃模式下都看不到玻璃。此列表把它们一并纳入玻璃层。
    const THEME_PLUGIN_GLASS_LIST = [
      `.${NS}-capsule`, `.${NS}-capsule-panel`,
      `.${NS}-pop`, `.${NS}-tint-panel`, `.${NS}-rail-flyout`,
      `.${NS}-conv-search`, `.${NS}-search-panel`, `.${NS}-archive-card`,
      `.${NS}-qv-panel`, `.${NS}-qv-confirm`, `.${NS}-qv-chip`,
      `.${NS}-tabmenu`,
      // 外部插件自绘表面（dsh-plugin-keeper 的更新提示卡 / 搜索框）：纳入后与设置弹框、任务胶囊
      // 用同一套效果层+质感层（主题开玻璃时才玻璃，关掉自动变实底），插件自身不再硬写玻璃
      '.dpk-updtip', '.dpk-searchinput',
    ];
    const THEME_PLUGIN_GLASS_SELS = THEME_PLUGIN_GLASS_LIST.map((s) => `html:root ${s}`).join(',');
    // 玻璃模式下，胶囊/面板基础层那层 --dsw-specific-menu 暗膜（实测解析为 rgba(48,49,54,.64)）
    // 会盖在效果层的半透明底+backdrop-blur 之上，把毛玻璃/液态玻璃的差异几乎完全吃掉。
    // 这里只在玻璃模式（frosted/liquid）下把胶囊/面板的 background-image 清掉，让真实玻璃底透出来；
    // 质感层（grain/paper）的 background-image 是独立 style 层、后 append 且特异性相同，会正常覆盖回来，不受影响。
    // 只针对胶囊/面板这两个「用户盯着看」的小表面，不碰其它自绘浮层，避免误删它们自身的设计渐变。
    const THEME_CAPSULE_GLASS_FILM_CSS = `html:root .${NS}-capsule,html:root .${NS}-capsule-panel{background-image:none!important;}`;
    // ── 固定层兼容：容器表面的玻璃模糊改由 ::before 承担 ──────────────────────
    // 侧栏面板 / 输入卡这类「容器」内部会挂三方插件的 position:fixed 弹层（如能力面板 skp-popover、
    // 快捷消息 skp-composer-pop）。按 CSS 规范，给容器本身加 backdrop-filter 会让它成为内部 fixed 元素
    // 的「包含块」，弹层就不再相对视口定位，而是相对容器盒子 → 跑到侧栏左缘 / 视口顶部。
    // 故：容器本身不再加 backdrop-filter，模糊交给它的 ::before 伪元素（伪元素不是元素祖先，
    // 不影响内部 fixed 定位）；半透明底色仍留在容器上，观感不变。
    // 注：display:contents 的 [data-slot] 外壳无盒子、不构成包含块，无需处理；只处理真实盒子。
    const THEME_CONTAINER_SIDEBAR_SEL = 'html:root [data-slot="sidebar"]>div:first-child';
    const THEME_CONTAINER_COMPOSER_SEL = 'html:root [data-composer-card]';
    /** scope: 'both'(默认) | 'sidebar' | 'composer' */
    function themeContainerGlassCss(blur, webkit, scope) {
      const els = scope === 'sidebar'
        ? [THEME_CONTAINER_SIDEBAR_SEL]
        : scope === 'composer'
          ? [THEME_CONTAINER_COMPOSER_SEL]
          : [THEME_CONTAINER_SIDEBAR_SEL, THEME_CONTAINER_COMPOSER_SEL];
      const befores = els.map((s) => `${s}::before`).join(',');
      return `${els.join(',')}{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;position:relative!important;}`
        + `${befores}{content:""!important;position:absolute!important;inset:0!important;pointer-events:none!important;border-radius:inherit!important;z-index:-1!important;`
        + `backdrop-filter:${blur}!important;-webkit-backdrop-filter:${webkit}!important;}`;
    }
    // 弹窗类浮层（dialog / radix popper）是叶子层，不会成为内部 fixed 弹层的祖先，仍直接加 backdrop-filter。
    const THEME_FX_POPUP = ['[role="dialog"]', '[data-radix-popper-content-wrapper] > *']
      .map((s) => `html:root ${s}`).join(',');
    // 「临时浮层」集合（宿主 dialog / radix 弹出层 + 插件自绘浮层，排除常驻的任务胶囊）。
    // 打开瞬间 backdrop-filter 栅格化还没完成时，浏览器会先画半透明底、再补模糊，
    // 表现为「先透出背景字、再糊上」。给它们提前合成层（will-change）可让首帧就带模糊；
    // 液态档还额外去掉 url() 折射滤镜（SVG displacement 逐帧重栅格化很贵，小浮层上几乎看不出），
    // 大面板（侧栏/输入卡）仍保留折射质感。
    const THEME_POPUP_SELS = [
      '[role="dialog"]',
      '[data-radix-popper-content-wrapper] > *',
      ...THEME_PLUGIN_GLASS_LIST.slice(1),
    ].map((s) => `html:root ${s}`).join(',');
    // 输入框光标：玻璃卡片上宿主默认的紫色（business-primary）1px 光标太细、易与壁纸/主题色融为一体；
    // 改为跟随正文色（深色主题白、浅色主题近黑），在两种玻璃卡上都最清晰。
    const THEME_CARET_CSS = 'html:root [data-composer-card] [contenteditable="true"],html:root [data-composer-card] textarea{caret-color:var(--dsw-alias-label-primary,currentColor)!important;}';
    // 液态玻璃的真折射：静态 SVG displacement filter（feTurbulence + feDisplacementMap），
    // 一次性栅格化、无动画循环，GPU 占用与普通 blur 同级。backdrop-filter 链里接
    // url(#id)（Chromium 支持）；-webkit- 前缀链不带 url（Safari 不认整条会丢弃）。
    const THEME_LIQUID_SVG_ID = `${NS}-liquid-refraction-svg`;
    const THEME_LIQUID_FILTER_ID = `${NS}-liquid-refraction`;
    function ensureLiquidRefractionSvg() {
      if (typeof document === 'undefined') return;
      if (document.getElementById(THEME_LIQUID_SVG_ID)) return;
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.id = THEME_LIQUID_SVG_ID;
      svg.setAttribute('width', '0');
      svg.setAttribute('height', '0');
      svg.setAttribute('aria-hidden', 'true');
      svg.style.position = 'absolute';
      const filter = document.createElementNS('http://www.w3.org/2000/svg', 'filter');
      filter.id = THEME_LIQUID_FILTER_ID;
      filter.setAttribute('x', '0');
      filter.setAttribute('y', '0');
      filter.setAttribute('width', '100%');
      filter.setAttribute('height', '100%');
      const turb = document.createElementNS('http://www.w3.org/2000/svg', 'feTurbulence');
      turb.setAttribute('type', 'fractalNoise');
      turb.setAttribute('baseFrequency', '0.012 0.009');
      turb.setAttribute('numOctaves', '2');
      turb.setAttribute('seed', '7');
      turb.setAttribute('result', 'n');
      const disp = document.createElementNS('http://www.w3.org/2000/svg', 'feDisplacementMap');
      disp.setAttribute('in', 'SourceGraphic');
      disp.setAttribute('in2', 'n');
      disp.setAttribute('scale', '14');
      disp.setAttribute('xChannelSelector', 'R');
      disp.setAttribute('yChannelSelector', 'G');
      filter.append(turb, disp);
      svg.append(filter);
      document.documentElement.append(svg);
    }
    function removeLiquidRefractionSvg() {
      if (typeof document === 'undefined') return;
      document.getElementById(THEME_LIQUID_SVG_ID)?.remove();
    }
    // 各效果自身的「基准」玻璃不透明度（可见度滑杆=30 时即此默认观感）
    const THEME_FX_BASE_MIX = { frosted: 72, liquid: 55 };
    // 轮廓描边：容器表面（侧栏/会话头/右栏/输入卡）在玻璃模式下补一条「跟随明暗极性」的 1px 描边。
    // 旧实现用 box-shadow:inset…!important 覆盖，把宿主输入卡原本用来分界的「0.5px 描边+双层柔光」整个吃掉，
    // 于是两种玻璃下输入框都没了边（液态那条 outline 还是白色半透明，在浅底上等于隐形）。
    // 改法：不再覆盖 box-shadow（保留宿主原有分界阴影），另用独立 outline 补轮廓，浅主题深描边、深主题白描边。
    const THEME_OUTLINE_RAW = [
      '[data-slot="sidebar"]',
      '[data-slot="conversation.session.header"]',
      '[data-slot="rightbar"]',
      '[data-composer-card]',
    ];
    function themeOutlineCss() {
      // 输入框切到任意「自定义边框」时，把 [data-composer-card] 从玻璃实线轮廓里摘掉，让自定义描边优先，
      // 其余表面（侧栏/会话头/右栏）照旧补实线轮廓。
      const customComposer = readPref(PREF_KEYS.themeComposerBorder, 'default') !== 'default';
      const raw = customComposer ? THEME_OUTLINE_RAW.filter((s) => s !== '[data-composer-card]') : THEME_OUTLINE_RAW;
      const sels = raw.map((s) => `html:root ${s}`).join(',');
      const dark = raw.map((s) => `html:root body[data-ds-dark-theme] ${s}`).join(',');
      return `${sels}{outline:1px solid rgba(0,0,0,.16)!important;outline-offset:-1px!important;}`
        + `${dark}{outline-color:rgba(255,255,255,.24)!important;}`;
    }
    /** 玻璃面板不透明度固定取各效果基准色（磨砂 72% / 液态 55%）。
     *  注：「可见度」滑杆只调壁纸本体浓淡，不再影响面板玻璃（见 applyThemeBackgroundNow）。 */
    function themeFxCss(fx) {
      const base = THEME_FX_BASE_MIX[fx];
      if (base == null) return null;
      const mix = base;
      // 关键：只用 background-color 长写，绝不再用 background 简写——
      // 否则会把质感层（grain/paper）的 background-image 一并重置掉，这正是「效果与质感互斥」的根因。
      // 现在效果层只写 background-color、质感层只写 background-image，两者属性正交，谁后 append 都不冲突。
      const surfaceBg = `background-color:color-mix(in srgb,var(--dsw-alias-bg-base,#16161a) ${mix}%,transparent)!important;`;
      if (fx === 'liquid') {
        return `${THEME_FX_SURFACES}{${surfaceBg}}`
          + themeOutlineCss()
          + `${THEME_PLUGIN_GLASS_SELS}{${surfaceBg}backdrop-filter:blur(22px) saturate(1.5)!important;-webkit-backdrop-filter:blur(22px) saturate(1.5)!important;}`
          + THEME_CAPSULE_GLASS_FILM_CSS
          // 弹窗类浮层（叶子层）仍直接加折射模糊；容器（侧栏/输入卡）模糊改由 ::before 承担，
          // 避免破坏内部 fixed 弹层定位。浮层提前合成层，避免打开瞬间「先透背景字」。
          + `${THEME_FX_POPUP}{backdrop-filter:blur(22px) saturate(1.5) url(#${THEME_LIQUID_FILTER_ID})!important;-webkit-backdrop-filter:blur(22px) saturate(1.5)!important;}`
          + themeContainerGlassCss(`blur(22px) saturate(1.5) url(#${THEME_LIQUID_FILTER_ID})`, 'blur(22px) saturate(1.5)')
          + `${THEME_POPUP_SELS}{will-change:backdrop-filter!important;}`
          + THEME_CARET_CSS + themeMaskCss(fx);
      }
      return `${THEME_FX_SURFACES}{${surfaceBg}}`
        + themeOutlineCss()
        + `${THEME_PLUGIN_GLASS_SELS}{${surfaceBg}backdrop-filter:blur(14px) saturate(1.15)!important;-webkit-backdrop-filter:blur(14px) saturate(1.15)!important;}`
        + THEME_CAPSULE_GLASS_FILM_CSS
        // 弹窗类浮层（叶子层）直接加模糊；容器（侧栏/输入卡）模糊改由 ::before 承担，避免破坏内部 fixed 弹层定位
        + `${THEME_FX_POPUP}{backdrop-filter:blur(14px) saturate(1.15)!important;-webkit-backdrop-filter:blur(14px) saturate(1.15)!important;}`
        + themeContainerGlassCss('blur(14px) saturate(1.15)', 'blur(14px) saturate(1.15)')
        // 浮层提前合成层，首帧即带模糊
        + `${THEME_POPUP_SELS}{will-change:backdrop-filter!important;}`
        + THEME_CARET_CSS + themeMaskCss(fx);
    };
    // 输入框 / 底部指示器「局部对比度守卫」：壁纸模式下，浅色消息块滚到输入框后面时，
    // 半透明玻璃会让输入占位文字与状态栏文字（浅色字压白底）完全看不清。这里照搬侧栏那套
    // 反色思路——让输入卡与状态托盘始终保持「主题明暗」的实底（暗主题深卡浅字、浅主题浅卡深字），
    // 用不透明实色 base 兜底对比，再留一点玻璃感；正文怎么滚到后面都不影响这两处可读性。
    /** 主题效果读取（统一口径）：历史值 'none' 已拆成 solid/clear，其它脏值回落到 solid，
     *  避免 host 回填的旧值落在四档之外导致表现错乱。 */
    function readThemeFx() {
      const v = readPref(PREF_KEYS.themeEffect, 'clear');
      if (v === 'solid' || v === 'frosted' || v === 'liquid' || v === 'clear') return v;
      return 'clear';
    }

    function themeMaskCss(fx) {
      if (!isBackgroundVisible()) return '';
      // 指示器跟随当前「材质」：与输入卡用同一套 surfaceBg + 同 blur/折射（磨砂72%/blur14；
      // 液态55%/blur22+refraction；fx=none 时 30%/blur10），切换材质时指示器随之变化。
      const isSolid = fx === 'solid';
      const bx = THEME_FX_BASE_MIX[fx];
      const mix = isSolid ? 100 : (bx != null ? bx : 30);
      const blur = isSolid ? 0 : (fx === 'liquid' ? 22 : (bx != null ? 14 : 10));
      const sat = fx === 'liquid' ? 1.5 : 1.15;
      const url = fx === 'liquid' ? ` url(#${THEME_LIQUID_FILTER_ID})` : '';
      const glassBg = `background:color-mix(in srgb,var(--dsw-alias-bg-base,#16161a) ${mix}%,transparent)!important;`;
      const glassBf = `-webkit-backdrop-filter:blur(${blur}px) saturate(${sat})!important;backdrop-filter:blur(${blur}px) saturate(${sat})${url}!important;`;
      return `html:root [data-composer-dock]{background:transparent!important;position:relative!important;isolation:isolate!important;`
          + `margin:0!important;box-sizing:border-box!important;height:26px!important;padding:6px 14px 0!important;align-items:center!important;}`
        + `html:root [data-composer-dock]::before{content:""!important;position:absolute!important;left:0!important;right:0!important;top:6px!important;bottom:0!important;border-radius:999px!important;`
          + `${glassBg}${glassBf}z-index:-1!important;}`
        // 浅底反色兜底：背后是浅色消息块时文字转深色，玻璃再透也能读
        + `html:root [data-composer-dock][data-cx-onlight],html:root [data-composer-dock][data-cx-onlight] *{color:#15171b!important;}`
        + `html:root [data-composer-card][data-cx-onlight],html:root [data-composer-card][data-cx-onlight] *{color:#15171b!important;}`
        // 方案A：底部指示器「保留玻璃底 + 自适应墨色 + 反向光晕」——复用页签导航的两套墨色（白墨/深墨），
        // 命中整个 dock 子树（指标 pill + 上下文占用环形等），深/浅墨按「含玻璃的合成底色」自动翻转。
        + `html:root [data-composer-dock][data-cx-fg="light"],html:root [data-composer-dock][data-cx-fg="light"] *{color:#f7f5ef!important;text-shadow:0 1px 2px rgba(0,0,0,.55),0 0 1px rgba(0,0,0,.45)!important;}`
        + `html:root [data-composer-dock][data-cx-fg="dark"],html:root [data-composer-dock][data-cx-fg="dark"] *{color:#12141a!important;text-shadow:0 1px 2px rgba(255,255,255,.85),0 0 1px rgba(255,255,255,.6)!important;}`
        // 输入框占位文案 [data-composer-placeholder] 同款：按输入卡玻璃(含 alpha)合成底色选墨（按用户要求不加字发光）
        + `html:root [data-composer-card][data-cx-ph="dark"] [data-composer-placeholder]{color:#12141a!important;text-shadow:none!important;}`
        + `html:root [data-composer-card][data-cx-ph="light"] [data-composer-placeholder]{color:#f7f5ef!important;text-shadow:none!important;}`;
    }
    const THEME_FX_OPTIONS = [
      { id: 'solid', labelKey: 'theme.fx.solid' },
      { id: 'frosted', labelKey: 'theme.fx.frosted' },
      { id: 'liquid', labelKey: 'theme.fx.liquid' },
      { id: 'clear', labelKey: 'theme.fx.clear' },
    ];
    function applyThemeEffectStyle(css) {
      // 液态玻璃依赖 DOM 里的 displacement filter：生效时注入、其余态移除
      if (css && css.includes(`url(#${THEME_LIQUID_FILTER_ID})`)) ensureLiquidRefractionSvg();
      else removeLiquidRefractionSvg();
      let el = document.getElementById(THEME_FX_STYLE_ID);
      if (!css) { if (el) el.remove(); return; }
      if (!el) {
        el = document.createElement('style');
        el.id = THEME_FX_STYLE_ID;
        document.head.append(el);
      }
      if (el.textContent !== css) el.textContent = css;
    }
    /** 毛玻璃/液态玻璃层：跟主题总开关走（关=移除），effect=none 也移除。
     *  只响应主题相关 key 的 pref 写入（无关写入跳过，见 applyThemeColorNow 同款过滤）。 */
    function applyThemeEffectNow(changedKey) {
      if (changedKey && changedKey !== PREF_KEYS.themeEnabled && changedKey !== PREF_KEYS.themeEffect
        && changedKey !== PREF_KEYS.themeBgEnabled && changedKey !== PREF_KEYS.composerMask
        && changedKey !== PREF_KEYS.themeComposerBorder) return;
      const fx = readThemeFx();
      applyThemeEffectStyle(themeFxCss(fx));
    }

    /* ===== 质感层（噪点 / 纸质）+ 发光层（悬浮柔光，独立叠加） =====
     * 独立于玻璃层的叠加效果，同样走自持 style 层；全部静态声明，无动画循环。
     * glow 用 hover 一次性 box-shadow（可叠加）；grain/paper 用 SVG feTurbulence 静态噪点贴图。 */
    const THEME_TEXTURE_STYLE_ID = `${NS}-theme-texture`;
    // 噪点贴图：feTurbulence 的原始输出是 RGBA 彩噪，直接贴在深色底上会出现
    // 亮白噪点横带（composer 异常）。feColorMatrix 把它压成单色噪点——
    // 浅色面用黑噪（RGB=0、alpha=噪声×.10），深色面用白噪（RGB=1、alpha=噪声×.06），
    // alpha 压得很低是为了「只带质感、不拉暗/拉亮背景」——旧值 .35/.16 会把整个表面
    // 整体压灰（预览小样比「无/方格纸」暗 30+ 灰阶），故按实测均值回落到与 grid/dot 一致。
    // 不用 ::after（伪元素方案需要 position:relative，会覆盖宿主
    // 浮层的 fixed/absolute 定位，曾炸出大灰块 + 页面级滚动条）、不盖内容、不加层级。
    const grainSvg = (r, g, b, a) => `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix type='matrix' values='0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} 0 0 0 ${a} 0'/%3E%3C/filter%3E%3Crect width='140' height='140' filter='url(%23n)'/%3E%3C/svg%3E")`;
    const THEME_GRAIN_URL_RAW = grainSvg('0', '0', '0', '0.10');
    const THEME_GRAIN_URL_LIGHT = grainSvg('1', '1', '1', '0.16');
    const grainBg = (u) => `${u}!important;background-size:140px 140px;`;
    const THEME_GRAIN_BG = grainBg(THEME_GRAIN_URL_RAW);
    // 细砂质感贴图：比噪点更细更密（baseFrequency 1.25 / 贴图 90px），浅色黑噪、深色白噪，
    // 同样只叠 background-image，不动背景色与定位。
    const sandSvg = (r, g, b, a) => `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='90' height='90'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='1.25' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix type='matrix' values='0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} 0 0 0 ${a} 0'/%3E%3C/filter%3E%3Crect width='90' height='90' filter='url(%23n)'/%3E%3C/svg%3E")`;
    const THEME_SAND_URL_RAW = sandSvg('0', '0', '0', '0.07');
    const THEME_SAND_URL_LIGHT = sandSvg('1', '1', '1', '0.09');
    // 深色变体选择器：surface 每条都带 html:root 前缀，换成 body[data-ds-dark-theme] 中段
    const THEME_DARK_FX_SURFACES = THEME_SURFACE_SELS
      .map((s) => `html:root body[data-ds-dark-theme] ${s.replace(/^html:root /, '')}`)
      .join(',');
    // ── 质感层覆盖面 = 宿主表面 + 插件自绘表面（任务胶囊 / 各色浮层） ──────────────
    // 效果层早已用 THEME_PLUGIN_GLASS_SELS 把插件自绘表面并进来，质感层历史上只挑宿主表面，
    // 导致「任务胶囊选质感没反应」，且以后新增的质感永远轮不到胶囊与自绘浮层。
    // 这里把插件自绘表面并入质感层的选择器（浅色 + 深色两套）：
    // 以后往 THEME_TEXTURE_CSS 新增任何质感，只要用 THEME_TEXTURE_SURFACES / THEME_DARK_TEXTURE_SURFACES，
    // 就自动覆盖胶囊与全部自绘表面，无需再单独给胶囊写样式。
    const THEME_TEXTURE_SEL_LIST = [...THEME_SURFACE_SELS, ...THEME_PLUGIN_GLASS_LIST.map((s) => `html:root ${s}`)];
    const THEME_TEXTURE_SURFACES = THEME_TEXTURE_SEL_LIST.join(',');
    const THEME_DARK_TEXTURE_SURFACES = THEME_DARK_FX_SURFACES + ','
      + THEME_PLUGIN_GLASS_LIST.map((s) => `html:root body[data-ds-dark-theme] ${s}`).join(',');
    const THEME_TEXTURE_CSS = {
      // 噪点质感：浅色黑噪 / 深色白噪，只叠贴图不动背景色、不动定位
      grain: `${THEME_TEXTURE_SURFACES}{background-image:${THEME_GRAIN_BG}}`
        + `${THEME_DARK_TEXTURE_SURFACES}{background-image:${grainBg(THEME_GRAIN_URL_LIGHT)}}`,
      // 纸质质感：用「半透明纸色渐变 + 淡噪点」叠在玻璃之上，只动 background-image、不再动 background-color 实色底。
      // 旧实现用实色 background-color 把玻璃半透明底整个盖死 → 就是「纸质质感把毛玻璃/液态玻璃吃掉」的现象。
      // 现在纸色以半透明叠层形式（浅 .22 / 深 .10）+ 噪点一起走 background-image，与效果层的 background-color 正交共存。
      paper: `${THEME_TEXTURE_SURFACES}{background-image:linear-gradient(rgba(246,241,231,.22),rgba(246,241,231,.22)),${THEME_GRAIN_URL_RAW}!important;background-size:auto,140px 140px!important;}`
        + `${THEME_DARK_TEXTURE_SURFACES}{background-image:linear-gradient(rgba(246,241,231,.10),rgba(246,241,231,.10)),${THEME_GRAIN_URL_LIGHT}!important;background-size:auto,140px 140px!important;}`,
      // 细砂质感：比噪点更细更密的雾面砂纸；只换贴图（90px）+ 更淡的透明度。
      sand: `${THEME_TEXTURE_SURFACES}{background-image:${THEME_SAND_URL_RAW}!important;background-size:90px 90px!important;}`
        + `${THEME_DARK_TEXTURE_SURFACES}{background-image:${THEME_SAND_URL_LIGHT}!important;background-size:90px 90px!important;}`,
      // 方格纸：正交细网格（22px），浅色黑线 / 深色白线。
      grid: `${THEME_TEXTURE_SURFACES}{background-image:repeating-linear-gradient(0deg,rgba(0,0,0,.11) 0 1px,transparent 1px 22px),repeating-linear-gradient(90deg,rgba(0,0,0,.11) 0 1px,transparent 1px 22px)!important;background-size:auto!important;}`
        + `${THEME_DARK_TEXTURE_SURFACES}{background-image:repeating-linear-gradient(0deg,rgba(255,255,255,.075) 0 1px,transparent 1px 22px),repeating-linear-gradient(90deg,rgba(255,255,255,.075) 0 1px,transparent 1px 22px)!important;background-size:auto!important;}`,
      // 拉丝金属：45° 细条纹（4px），浅深两套线色。
      brushed: `${THEME_TEXTURE_SURFACES}{background-image:repeating-linear-gradient(45deg,rgba(0,0,0,.07) 0 1px,transparent 1px 4px)!important;background-size:auto!important;}`
        + `${THEME_DARK_TEXTURE_SURFACES}{background-image:repeating-linear-gradient(45deg,rgba(255,255,255,.055) 0 1px,transparent 1px 4px)!important;background-size:auto!important;}`,
    };
    // 发光层（独立于质感、可叠加）：每种都只写 hover 时的 box-shadow，颜色全部从主题 token 派生。
    // soft=大范围低强度柔光；neon=亮描边+聚拢光；inner=卡内内发光；aurora=三层同色光晕；
    // pulse=柔光基础上做明暗呼吸（仅 hover 时跑动画，reduced-motion 下退化为静态柔光）。
    const THEME_GLOW_HOVER = THEME_TEXTURE_SEL_LIST.map((s) => `${s}:hover`).join(',');
    const THEME_GLOW_SOFT = `${THEME_TEXTURE_SURFACES}{transition:box-shadow .25s ease;}`
      + `${THEME_GLOW_HOVER}{box-shadow:0 0 26px color-mix(in srgb,var(--dsw-static-deepseek-500,#4176e6) 30%,transparent);}`;
    const THEME_GLOW_CSS = {
      soft: THEME_GLOW_SOFT,
      neon: `${THEME_TEXTURE_SURFACES}{transition:box-shadow .25s ease;}`
        + `${THEME_GLOW_HOVER}{box-shadow:0 0 0 1.5px color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 88%,transparent),0 0 18px color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 55%,transparent);}`,
      inner: `${THEME_TEXTURE_SURFACES}{transition:box-shadow .25s ease;}`
        + `${THEME_GLOW_HOVER}{box-shadow:inset 0 0 24px color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 55%,transparent);}`,
      aurora: `${THEME_TEXTURE_SURFACES}{transition:box-shadow .25s ease;}`
        + `${THEME_GLOW_HOVER}{box-shadow:0 0 0 1px color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 40%,transparent),0 0 22px color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 30%,transparent),0 0 46px color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 22%,transparent);}`,
      pulse: `@keyframes ${NS}-glow-pulse{0%,100%{box-shadow:0 0 16px color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 18%,transparent);}50%{box-shadow:0 0 34px color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 45%,transparent);}}`
        + `${THEME_TEXTURE_SURFACES}{transition:none;}`
        + `${THEME_GLOW_HOVER}{animation:${NS}-glow-pulse 1.8s ease-in-out infinite;}`
        + `@media (prefers-reduced-motion: reduce){${THEME_GLOW_HOVER}{animation:none;box-shadow:0 0 26px color-mix(in srgb,var(--dsw-alias-brand-primary,#4c8dff) 30%,transparent);}}`,
    };
    const THEME_TEXTURE_OPTIONS = [
      { id: 'none', labelKey: 'theme.texture.none' },
      { id: 'grain', labelKey: 'theme.texture.grain' },
      { id: 'paper', labelKey: 'theme.texture.paper' },
      { id: 'sand', labelKey: 'theme.texture.sand' },
      { id: 'grid', labelKey: 'theme.texture.grid' },
      { id: 'brushed', labelKey: 'theme.texture.brushed' },
      { id: 'dot', labelKey: 'theme.texture.dot' },
    ];
    // 「发光」从质感层面拆出来：独立、可与任意质感叠加的单选项（无 + 5 种光效），复用 EffectCard 卡片呈现。
    const THEME_GLOW_OPTIONS = [
      { id: 'off', labelKey: 'theme.glow.off' },
      { id: 'soft', labelKey: 'theme.glow.soft' },
      { id: 'neon', labelKey: 'theme.glow.neon' },
      { id: 'inner', labelKey: 'theme.glow.inner' },
      { id: 'aurora', labelKey: 'theme.glow.aurora' },
      { id: 'pulse', labelKey: 'theme.glow.pulse' },
    ];
    /** 读发光模式：兼容历史值——旧 boolean true / 'glow' 都当柔光，false/空 = 关。 */
    function readGlowMode() {
      const v = readPref(PREF_KEYS.themeGlow, 'off');
      if (v === true || v === 'glow') return 'soft';
      if (!v || v === false) return 'off';
      return String(v);
    }
    function applyThemeTextureStyle(css) {
      let el = document.getElementById(THEME_TEXTURE_STYLE_ID);
      if (!css) { if (el) el.remove(); return; }
      if (!el) {
        el = document.createElement('style');
        el.id = THEME_TEXTURE_STYLE_ID;
        document.head.append(el);
      }
      if (el.textContent !== css) el.textContent = css;
    }
    function applyThemeTextureNow(changedKey) {
      if (changedKey && changedKey !== PREF_KEYS.themeEnabled && changedKey !== PREF_KEYS.themeTexture && changedKey !== PREF_KEYS.themeGlow
        && changedKey !== PREF_KEYS.themeDotSpacing && changedKey !== PREF_KEYS.themeDotOpacity) return;
      // 质感(无/噪点/纸质/细砂/方格/拉丝/点阵) 与 发光(无+5种) 分成两层合成进同一个 style：
      // 质感只管 background-image，发光只管 hover box-shadow，两者正交可叠加。
      // 兼容旧值：早期「悬浮柔光」是质感里的单选项 themeTexture==='glow' → 按「发光柔光 + 质感无」解释。
      let tex = readPref(PREF_KEYS.themeTexture, 'none');
      if (tex === 'glow') tex = 'none';
      const surfaceCss = tex === 'dot'
        ? buildDotTextureCss()
        : (tex !== 'none' && THEME_TEXTURE_CSS[tex]) ? THEME_TEXTURE_CSS[tex] : '';
      const glow = readGlowMode();
      const glowCss = (glow !== 'off' && THEME_GLOW_CSS[glow]) ? THEME_GLOW_CSS[glow] : '';
      applyThemeTextureStyle((surfaceCss + glowCss) || null);
    }

    /* ===== 输入框边框样式（默认 / 虚线框） =====
     * 只作用主输入卡 [data-composer-card]：默认=宿主原生细描边（不注入任何层）；
     * 虚线框=在卡片上用 outline 叠一圈 1.5px 虚线（跟随主题色，圆角自动贴合、不影响布局），
     * 同时让玻璃层的实线轮廓对该卡让位（见 themeOutlineCss）。 */
    const THEME_COMPOSER_BORDER_STYLE_ID = `${NS}-theme-composer-border`;
    const THEME_CB_CARD = 'html:root [data-composer-card]';
    const THEME_CB_BRAND = 'var(--dsw-alias-brand-primary,#4c8dff)';
    // 每种边框只作用主输入卡：outline 不占布局、自动跟圆角（实线/虚线/点线/发光/双线）；
    // 渐变描边与四角括号需要造型，用 ::after 绘制（玻璃层的模糊已占用 ::before，互不冲突）。
    const THEME_COMPOSER_BORDER_CSS = {
      dashed: `${THEME_CB_CARD}{outline:1.5px dashed ${THEME_CB_BRAND}!important;outline-offset:-1px!important;}`,
      solid: `${THEME_CB_CARD}{outline:1.5px solid ${THEME_CB_BRAND}!important;outline-offset:-1px!important;}`,
      dotted: `${THEME_CB_CARD}{outline:1.5px dotted ${THEME_CB_BRAND}!important;outline-offset:-1px!important;}`,
      glow: `${THEME_CB_CARD}{outline:1.5px solid ${THEME_CB_BRAND}!important;outline-offset:-1px!important;box-shadow:0 0 0 1px color-mix(in srgb,${THEME_CB_BRAND} 35%,transparent),0 0 16px color-mix(in srgb,${THEME_CB_BRAND} 45%,transparent)!important;}`,
      double: `${THEME_CB_CARD}{outline:1.5px solid ${THEME_CB_BRAND}!important;outline-offset:3px!important;box-shadow:inset 0 0 0 1px color-mix(in srgb,${THEME_CB_BRAND} 40%,transparent)!important;}`,
      gradient: `${THEME_CB_CARD}{position:relative!important;}`
        + `${THEME_CB_CARD}::after{content:""!important;position:absolute!important;inset:0!important;border-radius:inherit!important;padding:1.5px!important;`
        + `background:linear-gradient(135deg,${THEME_CB_BRAND},color-mix(in srgb,${THEME_CB_BRAND} 45%,#a05bff))!important;`
        + `-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0)!important;-webkit-mask-composite:xor!important;`
        + `mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0)!important;mask-composite:exclude!important;`
        + `pointer-events:none!important;z-index:1!important;}`,
      corner: `${THEME_CB_CARD}{position:relative!important;}`
        + `${THEME_CB_CARD}::after{content:""!important;position:absolute!important;inset:2px!important;border-radius:6px!important;pointer-events:none!important;z-index:1!important;`
        + `background-image:linear-gradient(${THEME_CB_BRAND},${THEME_CB_BRAND}),linear-gradient(${THEME_CB_BRAND},${THEME_CB_BRAND}),linear-gradient(${THEME_CB_BRAND},${THEME_CB_BRAND}),linear-gradient(${THEME_CB_BRAND},${THEME_CB_BRAND}),linear-gradient(${THEME_CB_BRAND},${THEME_CB_BRAND}),linear-gradient(${THEME_CB_BRAND},${THEME_CB_BRAND}),linear-gradient(${THEME_CB_BRAND},${THEME_CB_BRAND}),linear-gradient(${THEME_CB_BRAND},${THEME_CB_BRAND})!important;`
        + `background-size:16px 2px,2px 16px,16px 2px,2px 16px,16px 2px,2px 16px,16px 2px,2px 16px!important;`
        + `background-position:top left,top left,top right,top right,bottom left,bottom left,bottom right,bottom right!important;background-repeat:no-repeat!important;}`,
    };
    const THEME_COMPOSER_BORDER_OPTIONS = [
      { id: 'default', labelKey: 'theme.composerBorder.default' },
      { id: 'dashed', labelKey: 'theme.composerBorder.dashed' },
      { id: 'solid', labelKey: 'theme.composerBorder.solid' },
      { id: 'dotted', labelKey: 'theme.composerBorder.dotted' },
      { id: 'glow', labelKey: 'theme.composerBorder.glow' },
      { id: 'gradient', labelKey: 'theme.composerBorder.gradient' },
      { id: 'double', labelKey: 'theme.composerBorder.double' },
      { id: 'corner', labelKey: 'theme.composerBorder.corner' },
    ];
    function applyThemeComposerBorderStyle(css) {
      let el = document.getElementById(THEME_COMPOSER_BORDER_STYLE_ID);
      if (!css) { if (el) el.remove(); return; }
      if (!el) {
        el = document.createElement('style');
        el.id = THEME_COMPOSER_BORDER_STYLE_ID;
        document.head.append(el);
      }
      if (el.textContent !== css) el.textContent = css;
    }
    function applyThemeComposerBorderNow(changedKey) {
      if (changedKey && changedKey !== PREF_KEYS.themeEnabled && changedKey !== PREF_KEYS.themeComposerBorder) return;
      const mode = readPref(PREF_KEYS.themeComposerBorder, 'default');
      applyThemeComposerBorderStyle(THEME_COMPOSER_BORDER_CSS[mode] || null);
    }

    /* ===== 会话功能图标及按钮材质（玻璃芯片 / 跟随背景 / 保持原样） =====
     * 作用：主输入卡底部自带实色底的小控件（能力面板三图标胶囊 .skp-composer-tools、
     * 我们的托盘触发 .dct-trigger、故障转移徽标 .fq-badge），以及浮在输入框上方的
     * 会话导航箭头 .dsh-cockpit-nav-arrow。全部用稳定类前缀命中，不碰宿主全局。 */
    const THEME_COMPOSER_CHIP_STYLE_ID = `${NS}-theme-composer-chip`;
    const THEME_COMPOSER_CHIP_SEL = 'html:root [data-composer-card] .skp-composer-tools,html:root [data-composer-card] .dct-trigger,html:root [data-composer-card] .fq-badge,html:root [data-composer-card] [class*="_add"]';
    // 顶部 header 那一行按钮（视图切换 Trajectory/Context、右上 搜索/更多/右栏、
    // 侧栏 新会话/收起、Header options、更多视图）跟输入卡图标共用同一套材质适配。
    // 全部用稳定 aria / 自有类命中，模糊类只在 cockpit 容器下匹配，不碰宿主全局选择器。
    // ⚠️ 不能按 aria-label 文本命中：宿主会跟随界面语言翻译 aria-label
    // （Search in conversation → 在会话内搜索、More actions → 更多操作…），
    // 英文选择器在中文界面全部落空 → 用户 2026-11-19 报「界面上根本没效果」的真因。
    // 改成自有类名 + 结构槽位 + 语义类片段，语言无关。
    const THEME_COMPOSER_CHIP_HEADER_SEL = [
      '.dsh-cockpit-extras-btn', // 标题栏选项（收纳）
      '[data-slot="conversation.session.header.utilities"] button', // 会话内搜索
      '[data-slot="conversation.session.header.corner"] button', // 右侧边栏
      'header button[class*="headerMenu"]', // 更多操作
      'header button[class*="ghost"]', // 兜底：更多会话视图等图标按钮
      '[class*="viewTabs"] button:not([class*="tabActive"])', // 轨迹/上下文
      '[data-slot="sidebar"] button[class*="newSession"]',
      '[data-slot="sidebar"] button[class*="toggle"]',
      '[data-slot="rightbar.session"] [class*="tabHostHeader"] button', // 右侧栏展开后它自己的顶部图标：分栏/全屏/收起右侧边栏
      '[data-slot="rightbar.session"] button[class*="_tool"]', // 右侧栏文件预览工具条：打开方式/自动刷新/重新读取文件/显示文件树
      // 注：页签条右上角「＋ / 隐藏页签下拉」不并入本材质体系（用户 2026-11-19 改口「加号不要按钮跟随主题，
      // 清晰可见就行」）——它们只做图标墨色极性适配，不铺芯片底，见 .tabbar-new/.tabbar-all 的 data-tb-fg 规则。
    ].join(',');
    // 玻璃芯片作用范围里去掉「收纳」⚙ 按钮：用户 2026-11-19 定「标题栏收纳的加过度了，
    // 之前那种（无底色）就可以了」——它只保留图标抬档，不铺玻璃底，避免在噪点壁纸上变成一块灰方块。
    const THEME_COMPOSER_CHIP_HEADER_GLASS_SEL = [
      '.dsh-cockpit-extras-btn', // 标题栏选项（收纳）：用户 2026-11-19 明确「是按钮，需要按钮样式」
      '[data-slot="conversation.session.header.utilities"] button',
      '[data-slot="conversation.session.header.corner"] button',
      'header button[class*="headerMenu"]',
      'header button[class*="ghost"]:not([class*="viewsMore"])', // 排除「更多会话视图 …」：用户定「不是按钮，不要按钮样式」
      '[data-slot="sidebar"] button[class*="newSession"]',
      '[data-slot="sidebar"] button[class*="toggle"]',
      '[data-slot="rightbar.session"] [class*="tabHostHeader"] button', // 右侧栏顶部 分栏/全屏/收起
      '[data-slot="rightbar.session"] button[class*="_tool"]', // 右侧栏文件预览工具条按钮
    ].join(',');
    // 导航箭头是挂 body 的浮层，不在 [data-composer-card] 内，单独并进同一个材质目标，
    // 这样它和输入卡内的图标芯片共用同一段 CSS、逐档自动跟随（玻璃芯片/跟随背景/保持原样），不写死。
    const THEME_COMPOSER_CHIP_TARGET = `${THEME_COMPOSER_CHIP_SEL},.dsh-cockpit-nav-arrow,${THEME_COMPOSER_CHIP_HEADER_GLASS_SEL}`;
    // 图标/文案抬档（对比度）：header 按钮原生吃 label-secondary（浅色 #61666b），亮壁纸下融进背景看不清。
    // 统一抬到 label-primary —— 用主题 token 不写死色值，深浅主题自动翻转；
    // svg/use/path 一起抬（viewsMore 的 svg 被宿主单独写死灰）；Creator mode 的 label 是
    // headerActions 下的 span（非 button），单独补。激活态视图带 tabActive 已被上面 :not() 排除，保留品牌紫。
    // 抬档分两层：无壁纸(或动图/渐变)时静态抬到 label-primary；有静态壁纸时走逐按钮采样
    // （data-hdr-fg=light → 暗壁纸区浅字+深晕 / dark → 亮壁纸区深字+浅晕），跟 tabbar 同款极性翻转。
    // 否则用户暗色噪点壁纸下黑图标会融进背景看不见（2026-11-19 真机实测）。:is() 把属性分支作用到整组选择器。
    // 后台任务胶囊是宿主 job-list 插件渲染的（同一 header.actions 槽，按钮类名带哈希、无 data 属性），
    // 它的文字色被宿主写死成灰 rgb(129,133,140)，噪点壁纸下彻底看不清（用户 2026-11-19 投诉）。
    // 用槽位 + 首层 div + _trigger 结构命中，不用宿主哈希类名。
    const THEME_COMPOSER_CHIP_HDR_CAPSULE_SEL = '[data-slot="conversation.session.header.actions"] > div > button[class*="_trigger"]';
    const THEME_COMPOSER_CHIP_HEADER_LIFT_SEL = `${THEME_COMPOSER_CHIP_HEADER_SEL},${THEME_COMPOSER_CHIP_HDR_CAPSULE_SEL},[class*="headerActions"] [class*="label"]`;
    const THEME_COMPOSER_CHIP_HEADER_LIFT_CSS =
      `${THEME_COMPOSER_CHIP_HEADER_LIFT_SEL}{color:var(--dsw-alias-label-primary)!important;}`
      // 胶囊里图标/计数各自带色，强制跟随父级算出来的墨色
      + `${THEME_COMPOSER_CHIP_HDR_CAPSULE_SEL} *{color:inherit!important;}`
      + `:is(${THEME_COMPOSER_CHIP_HEADER_LIFT_SEL})[data-hdr-fg="light"]{color:#f7f5ef!important;}`
      + `:is(${THEME_COMPOSER_CHIP_HEADER_LIFT_SEL})[data-hdr-fg="light"] *{color:inherit!important;}`
      + `:is(${THEME_COMPOSER_CHIP_HEADER_LIFT_SEL})[data-hdr-fg="dark"]{color:#12141a!important;}`
      + `${THEME_COMPOSER_CHIP_HEADER_LIFT_SEL} svg,${THEME_COMPOSER_CHIP_HEADER_LIFT_SEL} svg use,${THEME_COMPOSER_CHIP_HEADER_LIFT_SEL} path{color:var(--dsw-alias-label-primary)!important;}`
      // SVG 线条图标 text-shadow 无效，改用 drop-shadow 描一圈反色轮廓：白墨加黑晕、黑墨加白晕，
      // 保证细线条在噪点壁纸的亮斑/暗斑上都不断线（右上搜索/更多/右栏就是纯 svg，用户投诉重灾区）。
      + `:is(${THEME_COMPOSER_CHIP_HEADER_LIFT_SEL})[data-hdr-fg="light"] svg,:is(${THEME_COMPOSER_CHIP_HEADER_LIFT_SEL})[data-hdr-fg="light"] svg use,:is(${THEME_COMPOSER_CHIP_HEADER_LIFT_SEL})[data-hdr-fg="light"] path{color:#f7f5ef!important;stroke:#f7f5ef!important;}`
      + `:is(${THEME_COMPOSER_CHIP_HEADER_LIFT_SEL})[data-hdr-fg="dark"] svg,:is(${THEME_COMPOSER_CHIP_HEADER_LIFT_SEL})[data-hdr-fg="dark"] svg use,:is(${THEME_COMPOSER_CHIP_HEADER_LIFT_SEL})[data-hdr-fg="dark"] path{color:#12141a!important;stroke:#12141a!important;}`;
    // 只改「材质」不改按钮/图标尺寸：玻璃芯片与跟随背景原本强制把 svg 拉成 19px，
    // 比原生（+ 为 14px、能力面板/托盘图标 16px）更大，和「保持原样」放一起明显不齐。
    // 现在两个模式都只写背景/模糊/描边，图标尺寸和间距全部继承宿主原生值，三种模式图标一样大。
    // 末尾拼抬档 CSS：glass/clear 两档都要抬档，「保持原样」(off) 则整段移除、完全还原。
    // ===== 公共按钮材质库 + 分组应用（唯一来源，所有按钮组共用） =====
    // 材质只描述「质感配方」，作用范围由 CHIP_GROUPS 里的 selector 决定：
    // 同一个材质 id 可以套到任意一组按钮上；新增材质只改这里，不复制 CSS。
    const CHIP_MATERIALS = {
      glass: { id: 'glass', labelKey: 'theme.composerChip.glass' },
      clear: { id: 'clear', labelKey: 'theme.composerChip.clear' },
      off: { id: 'off', labelKey: 'theme.composerChip.off' },
    };
    const THEME_COMPOSER_CHIP_MATERIAL_IDS = Object.keys(CHIP_MATERIALS);
    const THEME_COMPOSER_CHIP_OPTIONS = THEME_COMPOSER_CHIP_MATERIAL_IDS.map((id) => ({ id, labelKey: CHIP_MATERIALS[id].labelKey }));
    /** 把一种材质套到指定选择器上；off 返回空串（不注入 = 完全保持原样）。 */
    function chipCssFor(selector, id) {
      if (!selector || id === 'off') return '';
      if (id === 'clear') {
        return `${selector}{background:transparent!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;border:1px solid transparent!important;box-shadow:none!important;}`;
      }
      return `${selector}{background:rgba(255,255,255,.16)!important;backdrop-filter:blur(26px) saturate(160%)!important;-webkit-backdrop-filter:blur(26px) saturate(160%)!important;border:0 solid transparent!important;box-shadow:inset 0 1px 0 rgba(255,255,255,.28)!important;}`;
    }
    // 会话功能栏（会话顶部标题栏）：搜索/更多/右栏/轨迹上下文/收纳/任务胶囊，全部语言无关选择器。
    const SESSION_HEADER_CHIP_SEL = [
      '.dsh-cockpit-extras-btn',
      '[data-slot="conversation.session.header.utilities"] button',
      '[data-slot="conversation.session.header.corner"] button',
      'header button[class*="headerMenu"]',
      'header button[class*="ghost"]:not([class*="viewsMore"])',
      '[class*="viewTabs"] button:not([class*="tabActive"])',
      '[data-slot="conversation.session.header.actions"] > div > button[class*="_trigger"]',
    ].join(',');
    // 右侧栏顶部：新标签页 / 分栏 / 全屏 / 收起 / 页签关闭 / 文件工具条。
    const RIGHTBAR_CHIP_SEL = [
      '[data-slot="rightbar.session"] [class*="tabHostHeader"] button',
      '[data-slot="rightbar.session"] button[class*="_tool"]',
      '[data-slot="rightbar.session"] button[class*="_addTab"]',
      '[data-slot="rightbar.session"] button[class*="_iconButton"]',
      '[data-slot="rightbar.session"] button[class*="_tabClose"]',
      'button[class*="_addTab"]',
      'button[class*="_tabClose"]',
    ].join(',');
    // 左侧栏 5 组（用户 2026-11-20 点名，各自独立材质）
    const RAIL_NAV_CHIP_SEL = '.dsh-cockpit-titlebar-ws,.dsh-cockpit-titlebar-sess-btn';
    const RAIL_NEW_CHIP_SEL = '[data-slot="sidebar"] button[class*="newSession"]';
    const RAIL_MENU_CHIP_SEL = '[data-slot="sidebar"] button[class*="_brand"]';
    const RAIL_WORK_CHIP_SEL = '[data-slot="sidebar"] button[class*="_panelRow"],[data-slot="sidebar"] button[class*="_searchButton"],[data-slot="sidebar"] button[class*="_headerActions"] button,[data-slot="sidebar"] button[class*="_iconButton"][class*="_wide"],[data-slot="sidebar"] .dsh-webseek-btn';
    const RAIL_COLLAPSE_CHIP_SEL = '[data-slot="sidebar"] button[class*="toggle"]';
    const RAIL_INK_SEL = [RAIL_NAV_CHIP_SEL, RAIL_NEW_CHIP_SEL, RAIL_MENU_CHIP_SEL, RAIL_WORK_CHIP_SEL, RAIL_COLLAPSE_CHIP_SEL, RIGHTBAR_CHIP_SEL].join(',');
    const CHIP_GROUPS = [
      { key: 'composer', prefKey: PREF_KEYS.themeComposerChip, selector: `${THEME_COMPOSER_CHIP_SEL},.dsh-cockpit-nav-arrow` },
      { key: 'header', prefKey: PREF_KEYS.themeHeaderChip, selector: SESSION_HEADER_CHIP_SEL },
      { key: 'rightbar', prefKey: PREF_KEYS.themeRightbarChip, selector: RIGHTBAR_CHIP_SEL },
      { key: 'railNav', prefKey: PREF_KEYS.themeRailNavChip, selector: RAIL_NAV_CHIP_SEL },
      { key: 'railNew', prefKey: PREF_KEYS.themeRailNewChip, selector: RAIL_NEW_CHIP_SEL },
      { key: 'railMenu', prefKey: PREF_KEYS.themeRailMenuChip, selector: RAIL_MENU_CHIP_SEL },
      { key: 'railWork', prefKey: PREF_KEYS.themeRailWorkChip, selector: RAIL_WORK_CHIP_SEL },
      { key: 'railCollapse', prefKey: PREF_KEYS.themeRailCollapseChip, selector: RAIL_COLLAPSE_CHIP_SEL },
    ];
    // 右侧栏视图底衬三档（设置页「侧边栏设定 › 右侧栏设定」）
    const RIGHTBAR_BACKING_OPTIONS = [
      { id: 'none', labelKey: 'settings.rightbarBacking.none' },
      { id: 'fullscreen', labelKey: 'settings.rightbarBacking.fullscreen' },
      { id: 'always', labelKey: 'settings.rightbarBacking.always' },
    ];
    function applyThemeComposerChipStyle(css) {
      let el = document.getElementById(THEME_COMPOSER_CHIP_STYLE_ID);
      if (!css) { if (el) el.remove(); return; }
      if (!el) { el = document.createElement('style'); el.id = THEME_COMPOSER_CHIP_STYLE_ID; document.head.append(el); }
      if (el.textContent !== css) el.textContent = css;
    }
    function applyThemeComposerChipNow(changedKey) {
      const keys = CHIP_GROUPS.map((g) => g.prefKey);
      if (changedKey && changedKey !== PREF_KEYS.themeEnabled && !keys.includes(changedKey)) return;
      let css = '';
      for (const g of CHIP_GROUPS) css += chipCssFor(g.selector, readPref(g.prefKey, 'glass'));
      const headerOn = readPref(PREF_KEYS.themeHeaderChip, 'glass') !== 'off';
      const railOn = [PREF_KEYS.themeRailNavChip, PREF_KEYS.themeRailNewChip, PREF_KEYS.themeRailMenuChip,
        PREF_KEYS.themeRailWorkChip, PREF_KEYS.themeRailCollapseChip, PREF_KEYS.themeRightbarChip]
        .some((k) => readPref(k, 'glass') !== 'off');
      if (headerOn) css += THEME_COMPOSER_CHIP_HEADER_LIFT_CSS;
      if (railOn) css += `${RAIL_INK_SEL}{color:var(--dsw-alias-label-primary)!important;}`
        + `${RAIL_INK_SEL} svg,${RAIL_INK_SEL} svg use,${RAIL_INK_SEL} path{color:inherit!important;stroke:currentColor!important;}`;
      applyThemeComposerChipStyle(css || null);
    }

    /* ===== 全图背景层（壁纸 + 表面玻璃化） =====
     * 背景画在 body 之下的 fixed 负 z 层；body 透明化后主区直接透出背景，
     * 侧栏/输入框/弹窗走玻璃化（表面=实底色按「可见度」调和半透明）。
     * fx=none 时玻璃层顺带管 backdrop-filter；fx 已开时 blur 交给 fx 层（更强），这里不写。
     * 渐变预设只含半透明彩晕层，底色走 var(--dsw-alias-bg-base) → 深浅模式自动适配。 */
    const THEME_BG_LAYER_ID = `${NS}-bg-layer`;
    const THEME_BG_STYLE_ID = `${NS}-theme-bg`;
    const THEME_BG_PRESETS = [
      { id: 'aurora', labelKey: 'theme.bg.preset.aurora', css: 'radial-gradient(120% 90% at 18% 8%,rgba(56,189,248,.5),transparent 58%),radial-gradient(110% 95% at 85% 12%,rgba(167,139,250,.55),transparent 55%),radial-gradient(130% 110% at 50% 96%,rgba(16,185,129,.45),transparent 60%)' },
      { id: 'sunset', labelKey: 'theme.bg.preset.sunset', css: 'radial-gradient(120% 90% at 15% 88%,rgba(251,113,133,.52),transparent 55%),radial-gradient(110% 100% at 82% 12%,rgba(251,191,36,.45),transparent 55%),radial-gradient(120% 90% at 50% 0%,rgba(244,114,182,.42),transparent 60%)' },
      { id: 'ocean', labelKey: 'theme.bg.preset.ocean', css: 'radial-gradient(130% 100% at 80% 10%,rgba(59,130,246,.48),transparent 55%),radial-gradient(120% 90% at 12% 90%,rgba(14,165,233,.45),transparent 60%),radial-gradient(100% 80% at 50% 45%,rgba(45,212,191,.3),transparent 60%)' },
      { id: 'forest', labelKey: 'theme.bg.preset.forest', css: 'radial-gradient(130% 100% at 20% 12%,rgba(52,211,153,.42),transparent 55%),radial-gradient(120% 90% at 85% 85%,rgba(20,184,166,.4),transparent 60%),radial-gradient(100% 90% at 55% 50%,rgba(132,204,22,.28),transparent 55%),radial-gradient(120% 95% at 6% 100%,rgba(45,212,191,.4),transparent 62%)' },
      { id: 'midnight', labelKey: 'theme.bg.preset.midnight', css: 'radial-gradient(120% 90% at 25% 10%,rgba(129,140,248,.5),transparent 55%),radial-gradient(110% 100% at 85% 90%,rgba(217,70,239,.36),transparent 55%),radial-gradient(120% 95% at 6% 100%,rgba(129,140,248,.42),transparent 62%)' },
      { id: 'peach', labelKey: 'theme.bg.preset.peach', css: 'radial-gradient(120% 90% at 15% 10%,rgba(253,186,116,.48),transparent 55%),radial-gradient(110% 100% at 85% 85%,rgba(244,114,182,.42),transparent 55%),radial-gradient(120% 95% at 6% 100%,rgba(251,146,120,.42),transparent 62%)' },
    ];
    // ── 点阵背景预设（整页点阵层）：三种底色，点色/浓淡随主题与滑杆自适应 ──────────
    // 说明：这是「整页背景」层（z-index:-1、铺满视图），与「质感」里作用在卡片表面的点阵是两套，
    //       但共用同一组间距/浓淡（themeDotSpacing / themeDotOpacity）。
    const THEME_DOT_PRESETS = [
      { id: 'dots-dark', labelKey: 'theme.bg.dot.dark', mode: 'dark' },
      { id: 'dots-light', labelKey: 'theme.bg.dot.light', mode: 'light' },
      { id: 'dots-tint', labelKey: 'theme.bg.dot.tint', mode: 'tint' },
    ];
    const DOT_BRAND = 'var(--dsw-alias-brand-primary,#4c8dff)';
    /** 整页点阵背景：返回底色 + 点阵 background-image（点阵背景预设专用）。 */
    function buildDotBackground(mode) {
      const spacing = clampNum(readPref(PREF_KEYS.themeDotSpacing, 22), 8, 48, 22);
      const a = clampNum(readPref(PREF_KEYS.themeDotOpacity, 10), 3, 40, 10) / 100;
      let base; let dotColor; let grad;
      if (mode === 'light') {
        base = '#f2f2f5';
        dotColor = `rgba(0,0,0,${Math.min(0.9, a * 1.6).toFixed(3)})`;
        grad = 'radial-gradient(120% 90% at 18% 8%,rgba(0,0,0,.04),transparent 60%)';
      } else if (mode === 'tint') {
        base = `color-mix(in srgb,${DOT_BRAND} 12%,var(--dsw-alias-bg-base,#16161a))`;
        dotColor = `color-mix(in srgb,${DOT_BRAND} ${Math.round(Math.min(0.95, a * 5.5) * 100)}%,transparent)`;
        grad = `radial-gradient(120% 90% at 18% 8%,color-mix(in srgb,${DOT_BRAND} 12%,transparent),transparent 62%)`;
      } else {
        base = '#17171b';
        dotColor = `rgba(255,255,255,${a.toFixed(3)})`;
        grad = 'radial-gradient(120% 90% at 18% 8%,rgba(255,255,255,.035),transparent 60%)';
      }
      return { base, image: `${grad},radial-gradient(circle,${dotColor} 1.05px,transparent 1.5px)`, size: `auto,${spacing}px ${spacing}px` };
    }
    /** 质感层「点阵」CSS：浅色面黑点 / 深色面白点，间距与浓淡同整页点阵共用。 */
    function buildDotTextureCss() {
      const spacing = clampNum(readPref(PREF_KEYS.themeDotSpacing, 22), 8, 48, 22);
      const a = clampNum(readPref(PREF_KEYS.themeDotOpacity, 10), 3, 40, 10) / 100;
      const sz = `${spacing}px ${spacing}px`;
      const lightDots = `radial-gradient(circle,rgba(0,0,0,${Math.min(0.9, a * 1.6).toFixed(3)}) 1px,transparent 1.45px)`;
      const darkDots = `radial-gradient(circle,rgba(255,255,255,${Math.min(0.9, a * 1.15).toFixed(3)}) 1px,transparent 1.45px)`;
      return `${THEME_TEXTURE_SURFACES}{background-image:${lightDots}!important;background-size:${sz}!important;}`
        + `${THEME_DARK_TEXTURE_SURFACES}{background-image:${darkDots}!important;background-size:${sz}!important;}`;
    }
    /** 设置页点阵小样内联样式（静态预览）。 */
    function dotSwatchStyle(mode) {
      const b = buildDotBackground(mode);
      return { backgroundColor: b.base, backgroundImage: b.image, backgroundSize: b.size };
    }
    /** 本机图片 → 压缩 dataURL（最长边 1920 + JPEG 0.85，localStorage 才装得下）。 */
    function compressImageFile(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('read failed'));
        reader.onload = () => {
          const img = new Image();
          img.onerror = () => reject(new Error('decode failed'));
          img.onload = () => {
            try {
              const max = 1600;
              const scale = Math.min(1, max / Math.max(img.width, img.height));
              const canvas = document.createElement('canvas');
              canvas.width = Math.max(1, Math.round(img.width * scale));
              canvas.height = Math.max(1, Math.round(img.height * scale));
              canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
              resolve(canvas.toDataURL('image/jpeg', 0.82));
            } catch (e) { reject(e); }
          };
          img.src = reader.result;
        };
        reader.readAsDataURL(file);
      });
    }
    function clampNum(v, min, max, fallback) {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
    }
    /* ===== 壁纸上传历史（IndexedDB 持久化，最多 BG_IMAGE_MAX 张，新的在前） =====
     * localStorage 单源配额约 5MB，1600px JPEG 每张数百 KB，塞十几张就会 QuotaExceeded：
     * 旧实现写不进就悄悄丢最旧的 → 表现成「上传新图后原有图片被清空」。要支持 20 张必须
     * 把历史挪到 IndexedDB（按域几百 MB 级）；localStorage 只留「当前壁纸」一张，因为
     * applyThemeBackgroundNow 是同步读取的，不能被异步 IO 打断。旧版历史（themeBgImages）
     * 首次加载时迁移进 IDB 并清掉，顺带腾出配额。 */
    const BG_IMAGE_MAX = 20;
    const BG_DB_NAME = `${NS}-bg-images`;
    const BG_DB_STORE = 'history';
    const BG_DB_KEY = 'list';
    let bgDbPromise = null;
    function bgDb() {
      if (bgDbPromise) return bgDbPromise;
      bgDbPromise = new Promise((resolve, reject) => {
        try {
          if (typeof indexedDB === 'undefined') { reject(new Error('no indexedDB')); return; }
          const req = indexedDB.open(BG_DB_NAME, 1);
          req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(BG_DB_STORE)) db.createObjectStore(BG_DB_STORE);
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        } catch (e) { reject(e); }
      });
      return bgDbPromise;
    }
    function bgIdbGet(key) {
      return bgDb().then((db) => new Promise((resolve, reject) => {
        const tx = db.transaction(BG_DB_STORE, 'readonly');
        const g = tx.objectStore(BG_DB_STORE).get(key);
        g.onsuccess = () => resolve(g.result || null);
        g.onerror = () => reject(g.error);
      }));
    }
    function bgIdbPut(key, val) {
      return bgDb().then((db) => new Promise((resolve, reject) => {
        const tx = db.transaction(BG_DB_STORE, 'readwrite');
        tx.objectStore(BG_DB_STORE).put(val, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      }));
    }
    // 内存缓存 + 订阅：value=null 表示尚未从 IDB 读回；组件 subscribe 拿最新列表。
    const bgHistoryStore = {
      value: null,
      listeners: new Set(),
      loadPromise: null,
      load() {
        if (this.value !== null) return Promise.resolve(this.value);
        if (this.loadPromise) return this.loadPromise;
        this.loadPromise = (async () => {
          let arr = null;
          try { arr = await bgIdbGet(BG_DB_KEY); } catch { arr = null; }
          if (!Array.isArray(arr)) arr = [];
          arr = arr.filter(Boolean).slice(0, BG_IMAGE_MAX);
          if (!arr.length) {
            // 迁移旧 localStorage 历史（只迁一次）
            const legacy = readPref(PREF_KEYS.themeBgImages, []);
            if (Array.isArray(legacy) && legacy.length) {
              arr = legacy.filter(Boolean).slice(0, BG_IMAGE_MAX);
              try { await bgIdbPut(BG_DB_KEY, arr); } catch { /* ignore */ }
            }
          }
          // 迁移后清掉旧 localStorage 键（腾配额，且避免重复读取）
          try { lsRemoveItem(PREF_KEYS.themeBgImages); } catch { /* ignore */ }
          this.value = arr;
          this.emit();
          return arr;
        })();
        return this.loadPromise;
      },
      get() { return Array.isArray(this.value) ? this.value : []; },
      async set(list) {
        const arr = (Array.isArray(list) ? list : []).filter(Boolean).slice(0, BG_IMAGE_MAX);
        this.value = arr;
        this.emit();
        try { await bgIdbPut(BG_DB_KEY, arr); } catch (e) { console.warn(LOG, 'bg history persist failed:', e?.message ?? e); }
        return arr;
      },
      emit() {
        for (const fn of this.listeners) {
          try { fn(); } catch (e) { console.warn(LOG, 'bg history listener failed:', e?.message ?? e); }
        }
      },
      subscribe(fn) {
        this.listeners.add(fn);
        fn();
        return () => { this.listeners.delete(fn); };
      },
    };
    function useBgHistory() {
      const [list, setList] = useState(() => bgHistoryStore.get().slice());
      useEffect(() => {
        let alive = true;
        const unsub = bgHistoryStore.subscribe(() => { if (alive) setList(bgHistoryStore.get().slice()); });
        bgHistoryStore.load();
        return () => { alive = false; unsub(); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);
      return list;
    }
    /* ===== 动态壁纸（动图 + MP4 视频）=====
     * 动图（GIF/动图WebP/APNG/动图AVIF）直接当 CSS background-image 播放（浏览器原生逐帧，零 JS）；
     * MP4 走 <video> 子层（muted/loop/playsinline/autoplay）。原始字节存 IndexedDB Blob，播放用
     * blob: ObjectURL —— 绝不放 localStorage（动图/视频动辄 5–30MB，localStorage 只有 ~5MB）。
     * 内存只缓存 ObjectURL（id→url），跨刷新时按需从 IDB 的 Blob 重新生成（见 ensureLiveUrl）。
     * GPU 取舍：动图/视频天然持续解码，这里只做「不可见暂停 + 失焦降帧 + 可选冻结首帧」，
     * 绝不 rAF 逐帧重算；动态壁纸一律跳过 CSS filter:blur（每帧重滤镜极耗 GPU）。 */
    const LIVE_MAX = 12;
    const LIVE_DB_NAME = `${NS}-bg-live`;
    const LIVE_DB_STORE = 'items';
    const LIVE_DB_KEY = 'list';
    let liveDbPromise = null;
    function liveDb() {
      if (liveDbPromise) return liveDbPromise;
      liveDbPromise = new Promise((resolve, reject) => {
        try {
          if (typeof indexedDB === 'undefined') { reject(new Error('no indexedDB')); return; }
          const req = indexedDB.open(LIVE_DB_NAME, 1);
          req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(LIVE_DB_STORE)) db.createObjectStore(LIVE_DB_STORE);
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        } catch (e) { reject(e); }
      });
      return liveDbPromise;
    }
    function liveIdbGet(key) {
      return liveDb().then((db) => new Promise((resolve, reject) => {
        const tx = db.transaction(LIVE_DB_STORE, 'readonly');
        const g = tx.objectStore(LIVE_DB_STORE).get(key);
        g.onsuccess = () => resolve(g.result || null);
        g.onerror = () => reject(g.error);
      }));
    }
    function liveIdbPut(key, val) {
      return liveDb().then((db) => new Promise((resolve, reject) => {
        const tx = db.transaction(LIVE_DB_STORE, 'readwrite');
        tx.objectStore(LIVE_DB_STORE).put(val, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      }));
    }
    function liveIdbDelete(key) {
      return liveDb().then((db) => new Promise((resolve, reject) => {
        const tx = db.transaction(LIVE_DB_STORE, 'readwrite');
        tx.objectStore(LIVE_DB_STORE).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      }));
    }
    // 元数据列表（{id,kind,mime,thumb,size}）内存缓存 + 订阅。
    // 跨客户端：列表镜像到 pref `themeBgLiveMeta`（随 profile state.json 同步），
    // 本机 IndexedDB 只当缓存；文件本体走宿主媒体仓（lib/index.js saveMedia/readMedia）。
    function readLiveMetaPref() {
      const raw = readPref(PREF_KEYS.themeBgLiveMeta, null);
      return Array.isArray(raw) ? raw.filter((x) => x && x.id).slice(0, LIVE_MAX) : null;
    }
    const liveStore = {
      value: null,
      listeners: new Set(),
      loadPromise: null,
      load() {
        if (this.value !== null) return Promise.resolve(this.value);
        if (this.loadPromise) return this.loadPromise;
        this.loadPromise = (async () => {
          let arr = readLiveMetaPref();
          if (!arr) {
            try { const idb = await liveIdbGet(LIVE_DB_KEY); if (Array.isArray(idb)) arr = idb.filter((x) => x && x.id).slice(0, LIVE_MAX); } catch { arr = null; }
          }
          if (!arr) arr = [];
          this.value = arr;
          this.emit();
          try { await liveIdbPut(LIVE_DB_KEY, arr); } catch { /* ignore */ }
          try { applyThemeBackgroundNow(); } catch { /* ignore */ }
          return arr;
        })();
        return this.loadPromise;
      },
      get() {
        if (!Array.isArray(this.value)) {
          const p = readLiveMetaPref();
          if (p) this.value = p;
        }
        return Array.isArray(this.value) ? this.value : [];
      },
      async set(list) {
        const arr = (Array.isArray(list) ? list : []).filter((x) => x && x.id).slice(0, LIVE_MAX);
        this.value = arr;
        try { writePref(PREF_KEYS.themeBgLiveMeta, arr); } catch (e) { console.warn(LOG, 'live meta persist failed:', e?.message ?? e); }
        this.emit();
        try { await liveIdbPut(LIVE_DB_KEY, arr); } catch (e) { console.warn(LOG, 'live history persist failed:', e?.message ?? e); }
        return arr;
      },
      // 宿主同步来的 pref 变更 → 覆盖内存 + 重绘（换浏览器/另一客户端改了动态壁纸时用）
      reloadFromPref() {
        const arr = readLiveMetaPref();
        if (!arr) return;
        this.value = arr;
        this.emit();
        try { liveIdbPut(LIVE_DB_KEY, arr); } catch { /* ignore */ }
        try { applyThemeBackgroundNow(); } catch { /* ignore */ }
      },
      emit() {
        for (const fn of this.listeners) { try { fn(); } catch (e) { console.warn(LOG, 'live listener failed:', e?.message ?? e); } }
      },
      subscribe(fn) {
        this.listeners.add(fn);
        fn();
        return () => { this.listeners.delete(fn); };
      },
    };
    // ---------- 宿主媒体仓远程调用（跨客户端共享文件本体） ----------
    function blobToBase64(blob) {
      return new Promise((resolve, reject) => {
        try {
          const fr = new FileReader();
          fr.onload = () => { const s = String(fr.result || ''); const i = s.indexOf(','); resolve(i >= 0 ? s.slice(i + 1) : ''); };
          fr.onerror = () => reject(fr.error);
          fr.readAsDataURL(blob);
        } catch (e) { reject(e); }
      });
    }
    async function remoteSaveMedia(id, blob) {
      const face = stateFace;
      if (!face || typeof face.saveMedia !== 'function') return false;
      try {
        const b64 = await blobToBase64(blob);
        const res = unwrapRemote(await face.saveMedia(id, b64));
        return !!(res && res.ok);
      } catch (e) { console.warn(LOG, 'saveMedia failed:', e?.message ?? e); return false; }
    }
    async function remoteReadMedia(id) {
      const face = stateFace;
      if (!face || typeof face.readMedia !== 'function') return null;
      try {
        const res = unwrapRemote(await face.readMedia(id));
        const b64 = res && res.ok ? res.data : null;
        if (!b64) return null;
        const bin = atob(b64);
        const len = bin.length;
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
        const meta = getLiveMeta(id);
        return new Blob([bytes], { type: (meta && meta.mime) || 'application/octet-stream' });
      } catch (e) { console.warn(LOG, 'readMedia failed:', e?.message ?? e); return null; }
    }
    async function remoteDeleteMedia(id) {
      const face = stateFace;
      if (!face || typeof face.deleteMedia !== 'function') return;
      try { await face.deleteMedia(id); } catch (e) { console.warn(LOG, 'deleteMedia failed:', e?.message ?? e); }
    }
    const liveUrlCache = new Map();   // id -> objectURL（会话内有效）
    const pendingLiveUrl = new Set(); // 正在从 IDB 取 blob 的 id，防重复
    let liveRuntime = { id: '', kind: '', videoEl: null, fadeEl: null, url: '' };
    function getLiveMeta(id) { return liveStore.get().find((m) => m && m.id === id) || null; }
    // 拿 objectURL；本机缓存 → 本机 IDB → 宿主媒体仓（跨客户端）三级回退，拿到后重跑 apply。
    function ensureLiveUrl(id) {
      if (!id) return '';
      const c = liveUrlCache.get(id);
      if (c) return c;
      if (!pendingLiveUrl.has(id)) {
        pendingLiveUrl.add(id);
        (async () => {
          let blob = null;
          try { blob = await liveIdbGet('blob:' + id); } catch { blob = null; }
          if (!blob) {
            blob = await remoteReadMedia(id);
            if (blob) { try { await liveIdbPut('blob:' + id, blob); } catch { /* ignore */ } }
          }
          pendingLiveUrl.delete(id);
          if (blob) {
            const u = URL.createObjectURL(blob);
            liveUrlCache.set(id, u);
            try { applyThemeBackgroundNow(); } catch { /* ignore */ }
          }
        })();
      }
      return '';
    }
    function liveAnimSrc(id, meta) {
      const u = ensureLiveUrl(id);
      return u || (meta && meta.thumb) || '';
    }
    // 字节层动画检测：命中返回 true 则保留原始字节（Blob）播放；否则按静态图压缩。
    // 误判成「动图」也不致命：静态 gif/webp 当背景照样能显示（只是不播放）。
    function hasAscii(bytes, str) {
      const n = str.length;
      const code = new Uint8Array(n);
      for (let i = 0; i < n; i++) code[i] = str.charCodeAt(i);
      const end = bytes.length - n;
      for (let i = 0; i <= end; i++) {
        let ok = true;
        for (let j = 0; j < n; j++) { if (bytes[i + j] !== code[j]) { ok = false; break; } }
        if (ok) return true;
      }
      return false;
    }
    function sniffAnimated(bytes, type) {
      try {
        if (type === 'image/gif') {
          let count = 0;
          for (let i = 0; i < bytes.length; i++) { if (bytes[i] === 0x2c) { count++; if (count >= 2) return true; } }
          return false;
        }
        if (type === 'image/png' || type === 'image/apng') return hasAscii(bytes, 'acTL');
        if (type === 'image/webp') return hasAscii(bytes, 'ANIM') && hasAscii(bytes, 'WEBP');
        if (type === 'image/avif') return hasAscii(bytes, 'avis') || hasAscii(bytes, 'msf1');
      } catch { /* ignore */ }
      return false;
    }
    // 判断上传文件：动图/视频 → live；其余图片 → 走原有静态压缩。
    async function classifyWallpaperFile(file) {
      const type = (file && file.type ? file.type : '').toLowerCase();
      if (type.startsWith('video/')) return { kind: 'live', live: 'video' };
      if (/^image\/(gif|webp|avif|png|apng)$/.test(type)) {
        try {
          const bytes = new Uint8Array(await file.arrayBuffer());
          if (sniffAnimated(bytes, type)) return { kind: 'live', live: 'anim', bytes };
        } catch { /* ignore */ }
      }
      return { kind: 'image' };
    }
    // 上传筛选：只接受受支持的壁纸类型（视频仅 MP4；图片 JPG/PNG/WebP/GIF/APNG/AVIF/BMP）。
    function isSupportedWallpaperFile(file) {
      const type = (file && file.type ? file.type : '').toLowerCase();
      const name = (file && file.name ? file.name : '').toLowerCase();
      const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1) : '';
      if (type === 'video/mp4' || ext === 'mp4') return true;
      if (/^image\/(jpeg|jpg|png|webp|gif|avif|apng|bmp)$/.test(type)) return true;
      return ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'apng', 'bmp'].includes(ext);
    }
    // 动图/静态图 → 首帧缩略图（dataURL，持久存元数据，用作缩略墙与冻结兜底）。
    function imageThumb(url) {
      return new Promise((resolve) => {
        try {
          const img = new Image();
          img.onload = () => {
            try {
              const max = 360;
              const iw = img.width || 1, ih = img.height || 1;
              const scale = Math.min(1, max / Math.max(iw, ih));
              const w = Math.max(1, Math.round(iw * scale)), h = Math.max(1, Math.round(ih * scale));
              const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
              cv.getContext('2d').drawImage(img, 0, 0, w, h);
              resolve(cv.toDataURL('image/jpeg', 0.82));
            } catch { resolve(''); }
          };
          img.onerror = () => resolve('');
          img.src = url;
        } catch { resolve(''); }
      });
    }
    // MP4 → 首帧缩略图（dataURL）。
    function videoThumb(url) {
      return new Promise((resolve) => {
        try {
          const v = document.createElement('video');
          v.muted = true; v.playsInline = true; v.preload = 'auto';
          let done = false;
          const finish = (val) => { if (done) return; done = true; try { v.removeAttribute('src'); if (v.load) v.load(); } catch { /* ignore */ } resolve(val); };
          const draw = () => {
            try {
              const vw = v.videoWidth, vh = v.videoHeight;
              if (!vw || !vh) return finish('');
              const max = 360; const scale = Math.min(1, max / Math.max(vw, vh));
              const w = Math.max(1, Math.round(vw * scale)), h = Math.max(1, Math.round(vh * scale));
              const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
              cv.getContext('2d').drawImage(v, 0, 0, w, h);
              finish(cv.toDataURL('image/jpeg', 0.82));
            } catch { finish(''); }
          };
          v.addEventListener('loadeddata', () => { try { v.currentTime = 0.01; } catch { draw(); } });
          v.addEventListener('seeked', draw, { once: true });
          v.addEventListener('error', () => finish(''), { once: true });
          setTimeout(() => { if (!done) draw(); }, 2500);
          v.src = url;
          try { v.load(); } catch { /* ignore */ }
        } catch { resolve(''); }
      });
    }
    // 存一条动态壁纸（Blob 进 IDB + 元数据进 list），返回 id。
    async function addLiveWallpaper(file, cls) {
      try {
        const kind = cls.live === 'video' ? 'video' : 'anim';
        const mime = (file && file.type) || (kind === 'video' ? 'video/mp4' : 'application/octet-stream');
        const parts = cls.bytes ? [cls.bytes] : [await file.arrayBuffer()];
        const blob = new Blob(parts, { type: mime });
        const id = 'lw_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
        const objectUrl = URL.createObjectURL(blob);
        let thumb = '';
        try { thumb = kind === 'video' ? await videoThumb(objectUrl) : await imageThumb(objectUrl); } catch { thumb = ''; }
        await liveIdbPut('blob:' + id, blob);
        await remoteSaveMedia(id, blob); // 同步到宿主媒体仓，跨客户端可用
        const prev = liveStore.get().slice();
        const next = [{ id, kind, mime, thumb, size: blob.size }].concat(prev).slice(0, LIVE_MAX);
        liveUrlCache.set(id, objectUrl);
        await liveStore.set(next);
        // 清理被挤出上限的旧 blob / ObjectURL（本机 + 宿主媒体仓）
        for (const d of prev.slice(LIVE_MAX - 1)) {
          if (!d || !d.id || d.id === id) continue;
          try { await liveIdbDelete('blob:' + d.id); } catch { /* ignore */ }
          try { await remoteDeleteMedia(d.id); } catch { /* ignore */ }
          const u = liveUrlCache.get(d.id);
          if (u) { try { URL.revokeObjectURL(u); } catch { /* ignore */ } liveUrlCache.delete(d.id); }
        }
        return id;
      } catch (e) { console.warn(LOG, 'add live wallpaper failed:', e?.message ?? e); return ''; }
    }
    function removeLiveDom() {
      const rt = liveRuntime || {};
      if (rt.videoEl) {
        try { rt.videoEl.pause(); } catch { /* ignore */ }
        try { rt.videoEl.removeAttribute('src'); if (rt.videoEl.load) rt.videoEl.load(); } catch { /* ignore */ }
        try { rt.videoEl.remove(); } catch { /* ignore */ }
      }
      if (rt.fadeEl) { try { rt.fadeEl.remove(); } catch { /* ignore */ } }
      liveRuntime = { id: '', kind: '', videoEl: null, fadeEl: null, url: '' };
    }
    // 采样视频首帧平均亮度（只采一次，不逐帧）。
    function sampleVideoLuma(video) {
      return new Promise((resolve) => {
        let done = false;
        const finish = (v) => { if (done) return; done = true; resolve(v); };
        const run = () => {
          try {
            const vw = video.videoWidth, vh = video.videoHeight;
            if (!vw || !vh) return finish(null);
            const s = 24;
            const cv = document.createElement('canvas'); cv.width = s; cv.height = s;
            const cx = cv.getContext('2d', { willReadFrequently: true });
            cx.drawImage(video, 0, 0, s, s);
            const d = cx.getImageData(0, 0, s, s).data;
            let sum = 0;
            for (let i = 0; i < d.length; i += 4) sum += srgbLuma(d[i], d[i + 1], d[i + 2]);
            finish(sum / (s * s));
          } catch { finish(null); }
        };
        if (video.readyState >= 2) run();
        else { video.addEventListener('loadeddata', run, { once: true }); setTimeout(() => { if (!done) run(); }, 1500); }
      });
    }
    function renderLiveAnim(liveId, meta) {
      removeLiveDom();
      liveRuntime = { id: liveId, kind: 'anim', videoEl: null, fadeEl: null, url: '' };
      const layer = document.getElementById(THEME_BG_LAYER_ID);
      if (layer) {
        const src = liveAnimSrc(liveId, meta);
        if (src) {
          layer.style.backgroundImage = `url("${src}")`;
          layer.style.backgroundSize = 'cover';
          layer.style.backgroundPosition = 'center';
        }
      }
      bgVeilContext = { type: 'anim', token: liveId, luma: null };
      paintBgVeil();
      const thumb = meta && meta.thumb;
      if (thumb) {
        sampleImageLuma(thumb).then((luma) => {
          if (bgVeilContext && bgVeilContext.type === 'anim' && bgVeilContext.token === liveId) { bgVeilContext.luma = luma; paintBgVeil(); }
        });
      }
    }
    function renderLiveVideo(liveId, meta, bgFade) {
      const layer = document.getElementById(THEME_BG_LAYER_ID);
      if (!layer) return;
      ensureLiveVisibilityBind();
      const url = ensureLiveUrl(liveId);
      const reuse = liveRuntime && liveRuntime.kind === 'video' && liveRuntime.id === liveId
        && liveRuntime.videoEl && liveRuntime.videoEl.parentNode === layer
        && (liveRuntime.videoEl.dataset.src || '') === (url || '');
      if (reuse) {
        if (liveRuntime.fadeEl) liveRuntime.fadeEl.style.background = bgFade;
        if (!bgVeilContext || bgVeilContext.type !== 'video' || bgVeilContext.token !== liveId) {
          bgVeilContext = { type: 'video', token: liveId, luma: null };
          sampleVideoLuma(liveRuntime.videoEl).then((l) => {
            if (bgVeilContext && bgVeilContext.type === 'video' && bgVeilContext.token === liveId) { bgVeilContext.luma = l; paintBgVeil(); }
          });
        }
        // 复用已有 <video> 时也要按当前「视频提亮」开关重算纱层（切换开关即时生效）
        paintBgVeil();
        if (document.hidden) { try { liveRuntime.videoEl.pause(); } catch { /* ignore */ } }
        else { try { const p = liveRuntime.videoEl.play(); if (p && p.catch) p.catch(() => {}); } catch { /* ignore */ } }
        return;
      }
      removeLiveDom();
      if (!url) {
        // 冻结首帧兜底：把缩略图铺到壁纸层
        if (meta && meta.thumb) { layer.style.backgroundImage = `url("${meta.thumb}")`; layer.style.backgroundSize = 'cover'; layer.style.backgroundPosition = 'center'; }
        bgVeilContext = { type: 'video', token: liveId, luma: null };
        paintBgVeil();
        if (meta && meta.thumb) {
          sampleImageLuma(meta.thumb).then((l) => {
            if (bgVeilContext && bgVeilContext.type === 'video' && bgVeilContext.token === liveId) { bgVeilContext.luma = l; paintBgVeil(); }
          });
        }
        liveRuntime = { id: liveId, kind: 'video', videoEl: null, fadeEl: null, url: '' };
        return;
      }
      const video = document.createElement('video');
      video.muted = true; video.loop = true; video.autoplay = true; video.playsInline = true;
      video.setAttribute('muted', ''); video.setAttribute('playsinline', ''); video.setAttribute('webkit-playsinline', '');
      video.dataset.src = url;
      video.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none;';
      const fade = document.createElement('div');
      fade.style.cssText = `position:absolute;inset:0;pointer-events:none;background:${bgFade};`;
      video.src = url;
      layer.appendChild(video);
      layer.appendChild(fade);
      liveRuntime = { id: liveId, kind: 'video', videoEl: video, fadeEl: fade, url };
      const tryPlay = () => { try { const p = video.play(); if (p && p.catch) p.catch(() => {}); } catch { /* ignore */ } };
      tryPlay();
      video.addEventListener('loadeddata', tryPlay, { once: true });
      if (document.hidden) { try { video.pause(); } catch { /* ignore */ } }
      bgVeilContext = { type: 'video', token: liveId, luma: null };
      paintBgVeil();
      sampleVideoLuma(video).then((l) => {
        if (bgVeilContext && bgVeilContext.type === 'video' && bgVeilContext.token === liveId) { bgVeilContext.luma = l; paintBgVeil(); }
      });
    }
    function applyLiveBackdrop(liveId, bgFade) {
      const meta = getLiveMeta(liveId);
      if (!meta) { liveStore.load(); bgVeilContext = null; paintBgVeil(); return; }
      if (meta.kind === 'video') renderLiveVideo(liveId, meta, bgFade);
      else renderLiveAnim(liveId, meta);
    }
    // 动图不可见时切到首帧缩略图（省 GPU），可见时切回动图 ObjectURL。
    function refreshLiveAnimFrame(hidden) {
      const rt = liveRuntime || {};
      if (!rt.id || rt.kind !== 'anim') return;
      const layer = document.getElementById(THEME_BG_LAYER_ID);
      if (!layer) return;
      const meta = getLiveMeta(rt.id);
      const url = hidden ? '' : ensureLiveUrl(rt.id);
      const src = url || (meta && meta.thumb) || '';
      if (!src) return;
      layer.style.backgroundImage = `url("${src}")`;
      layer.style.backgroundSize = 'cover';
      layer.style.backgroundPosition = 'center';
    }
    let liveVisBound = false;
    function onLiveVisibilityChange() {
      const hidden = document.hidden;
      const rt = liveRuntime || {};
      if (rt.videoEl) {
        if (hidden) { try { rt.videoEl.pause(); } catch { /* ignore */ } }
        else { try { const p = rt.videoEl.play(); if (p && p.catch) p.catch(() => {}); } catch { /* ignore */ } }
      } else if (rt.kind === 'anim') refreshLiveAnimFrame(hidden);
    }
    function onLiveWindowFocus(focused) {
      const rt = liveRuntime || {};
      if (rt.videoEl) { try { rt.videoEl.playbackRate = focused ? 1 : 0.5; } catch { /* ignore */ } }
    }
    function ensureLiveVisibilityBind() {
      if (liveVisBound || typeof document === 'undefined') return;
      liveVisBound = true;
      try { document.addEventListener('visibilitychange', onLiveVisibilityChange); } catch { /* ignore */ }
      try { window.addEventListener('focus', () => onLiveWindowFocus(true)); } catch { /* ignore */ }
      try { window.addEventListener('blur', () => onLiveWindowFocus(false)); } catch { /* ignore */ }
    }
    function useLiveHistory() {
      const [list, setList] = useState(() => liveStore.get().slice());
      useEffect(() => {
        let alive = true;
        const unsub = liveStore.subscribe(() => { if (alive) setList(liveStore.get().slice()); });
        liveStore.load();
        return () => { alive = false; unsub(); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);
      return list;
    }
    /* ===== 壁纸亮度自适应「加纱」（方案 C） =====
     * 全图壁纸下正文区没有衬底：深壁纸压深字、亮壁纸压浅字都会糊成一片。
     * 采样壁纸平均亮度 → 在壁纸层之上叠一层白纱（浅色主题）/黑纱（深色主题），
     * 把有效亮度钳进安全带，壁纸纹理与配色保留、灰字一起兜住。
     * 纱层是独立 fixed 负 z 元素，落在壁纸层之上、正文之下；深浅切换由
     * MutationObserver 监听 body[data-ds-dark-theme] 重算加纱量（无需零 JS 兜底）。 */
    const THEME_BG_VEIL_ID = `${NS}-bg-veil`;
    // sRGB 感知亮度（0~1），够用来判「背景偏亮/偏暗」。
    const srgbLuma = (r, g, b) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    function hexLuma(hex) {
      const m = /^#?([0-9a-fA-F]{6})$/.exec(String(hex || '').trim());
      if (!m) return null;
      const n = parseInt(m[1], 16);
      return srgbLuma((n >> 16) & 255, (n >> 8) & 255, n & 255);
    }
    // distro 的 bg 字符串以「…,#rrggbb」结尾：取最后一个 hex 当氛围底色算亮度。
    function lastHexLuma(str) {
      const arr = String(str || '').match(/#[0-9a-fA-F]{6}\b/g);
      return arr && arr.length ? hexLuma(arr[arr.length - 1]) : null;
    }
    // 上传图 → 24×24 缩略 canvas 取平均亮度；失败给 null（不遮）。
    function sampleImageLuma(dataUrl) {
      return new Promise((resolve) => {
        try {
          const img = new Image();
          img.onload = () => {
            try {
              const s = 24;
              const cv = document.createElement('canvas');
              cv.width = s; cv.height = s;
              const cx = cv.getContext('2d', { willReadFrequently: true });
              cx.drawImage(img, 0, 0, s, s);
              const d = cx.getImageData(0, 0, s, s).data;
              let sum = 0;
              for (let i = 0; i < d.length; i += 4) sum += srgbLuma(d[i], d[i + 1], d[i + 2]);
              resolve(sum / (s * s));
            } catch (e) { resolve(null); }
          };
          img.onerror = () => resolve(null);
          img.src = dataUrl;
        } catch (e) { resolve(null); }
      });
    }
    // 当前壁纸亮度上下文：{type:'image',token,luma} / {type:'distro',lumaLight,lumaDark} / {type:'preset'}
    let bgVeilContext = null;
    function paintBgVeil() {
      const veil = document.getElementById(THEME_BG_VEIL_ID);
      if (!veil) return;
      const ctx = bgVeilContext;
      const dark = !!(document.body && document.body.hasAttribute('data-ds-dark-theme'));
      let luma = null;
      if (ctx && (ctx.type === 'image' || ctx.type === 'anim' || ctx.type === 'video')) luma = ctx.luma;
      else if (ctx && ctx.type === 'distro') luma = dark ? ctx.lumaDark : ctx.lumaLight;
      // 白纱/提亮独立开关：图片默认开（浅色提亮、深色压纱），视频默认关（原样播放）。
      const imageVeil = readBoolPref(PREF_KEYS.themeBgImageVeil, true);
      const liveVeil = readBoolPref(PREF_KEYS.themeBgVideoVeil, false);
      if (ctx && ctx.type === 'image') {
        // 关掉提亮：浅色深色都不铺纱，直接原图
        if (!imageVeil) { veil.style.backgroundColor = 'transparent'; return; }
        // 上传图在浅色主题下不铺纱：改用壁纸本身提亮（applyImageBackdrop），避免底部露白板
        if (!dark) { veil.style.backgroundColor = 'transparent'; return; }
      }
      if (ctx && (ctx.type === 'anim' || ctx.type === 'video')) {
        // 关掉视频薄纱：视频/动图原样播放，不加白纱也不加黑纱
        if (!liveVeil) { veil.style.backgroundColor = 'transparent'; return; }
      }
      if (luma == null || !Number.isFinite(luma)) { veil.style.backgroundColor = 'transparent'; return; }
      // 浅色主题正文是深字，背景要够亮（目标 ≥ LMIN）；深色主题正文浅字，背景要够暗（目标 ≤ LMAX）。
      const LMIN = 0.62;
      const LMAX = 0.22;
      const CAP = 0.72;
      let alpha = 0;
      if (dark) {
        if (luma > LMAX) alpha = Math.min(CAP, (luma - LMAX) / Math.max(luma, 0.0001));
      } else {
        if (luma < LMIN) alpha = Math.min(CAP, (LMIN - luma) / Math.max(1 - luma, 0.0001));
      }
      veil.style.backgroundColor = dark
        ? `rgba(10,10,12,${alpha.toFixed(3)})`
        : `rgba(255,255,255,${alpha.toFixed(3)})`;
    }
    // 浅色主题「壁纸提亮保纹理」：对上传图做 gamma 色调映射（暗部提亮多、亮部提亮少），
    // 让壁纸整体够亮以便深字阅读，同时保住原有暖色纹理，不铺平白纱。
    // 缓存最近一次的提亮结果，theme 切换/参数调整时避免重复重算。
    let bgLiftCache = { token: '', gamma: 0, url: '', pending: '' };
    const BG_LIFT_TARGET = 0.60; // 浅色下壁纸平均亮度目标
    function buildGammaImage(dataUrl, gamma) {
      return new Promise((resolve) => {
        try {
          const img = new Image();
          img.onload = () => {
            try {
              const max = 1400;
              const scale = Math.min(1, max / Math.max(img.width || 1, img.height || 1));
              const w = Math.max(1, Math.round((img.width || 1) * scale));
              const h = Math.max(1, Math.round((img.height || 1) * scale));
              const cv = document.createElement('canvas');
              cv.width = w; cv.height = h;
              const cx = cv.getContext('2d', { willReadFrequently: true });
              cx.drawImage(img, 0, 0, w, h);
              const id = cx.getImageData(0, 0, w, h);
              const d = id.data;
              const inv = 1 / gamma;
              const lut = new Uint8Array(256);
              for (let i = 0; i < 256; i++) lut[i] = Math.round(255 * Math.pow(i / 255, inv));
              for (let i = 0; i < d.length; i += 4) {
                d[i] = lut[d[i]]; d[i + 1] = lut[d[i + 1]]; d[i + 2] = lut[d[i + 2]];
              }
              cx.putImageData(id, 0, 0);
              resolve(cv.toDataURL('image/jpeg', 0.9));
            } catch (e) { resolve(null); }
          };
          img.onerror = () => resolve(null);
          img.src = dataUrl;
        } catch (e) { resolve(null); }
      });
    }
    // 「可见度」渐变叠层：值越大底色越透明（壁纸越清晰），越小底色越浓。壁纸层与预置渐变共用。
    function bgFadeLayer() {
      const v = clampNum(readPref(PREF_KEYS.themeBgOpacity, 80), 20, 100, 80);
      const c = `color-mix(in srgb,var(--dsw-alias-bg-base,#16161a) ${100 - v}%,transparent)`;
      return `linear-gradient(${c},${c})`;
    }
    // 统一设置壁纸层背景图并叠加可见度渐变（applyImageBackdrop 各分支都用它，避免漏掉渐叠层）。
    function setLayerBgImage(url) {
      const layer = document.getElementById(THEME_BG_LAYER_ID);
      if (!layer) return;
      layer.style.backgroundImage = url ? `${bgFadeLayer()},url("${url}")` : '';
      try { scheduleTabbarColors(); } catch (e) { /* ignore */ }
    }
    // 依据当前主题与壁纸亮度，设置壁纸层背景图（浅色=提亮版原图 / 深色=原图）与纱层（深色叠黑纱）。
    function applyImageBackdrop() {
      const ctx = bgVeilContext;
      if (!ctx || ctx.type !== 'image') { paintBgVeil(); return; }
      const layer = document.getElementById(THEME_BG_LAYER_ID);
      const veil = document.getElementById(THEME_BG_VEIL_ID);
      const dark = !!(document.body && document.body.hasAttribute('data-ds-dark-theme'));
      const token = ctx.token;
      if (dark) {
        // 深色主题：用户认可的原黑纱方案，壁纸用原图，纱量交给 paintBgVeil
        setLayerBgImage(token);
        paintBgVeil();
        return;
      }
      // 浅色主题：不铺纱，改用提亮后的壁纸
      if (veil) veil.style.backgroundColor = 'transparent';
      // 关闭「图片提亮」：浅色直出原图，不做 gamma 提亮
      if (!readBoolPref(PREF_KEYS.themeBgImageVeil, true)) { setLayerBgImage(token); return; }
      const luma = ctx.luma;
      if (luma == null || !Number.isFinite(luma)) return; // 采样回来后会再次调用
      let gamma = 1;
      if (luma > 0.0001 && luma < BG_LIFT_TARGET) {
        gamma = clampNum(Math.log(luma) / Math.log(BG_LIFT_TARGET), 1, 4.6);
      }
      if (gamma <= 1.02) {
        setLayerBgImage(token);
        return;
      }
      if (bgLiftCache.token === token && Math.abs(bgLiftCache.gamma - gamma) < 0.02 && bgLiftCache.url) {
        setLayerBgImage(bgLiftCache.url);
        return;
      }
      const pendKey = token + '|' + gamma.toFixed(2);
      if (bgLiftCache.pending === pendKey) return; // 正在生成，避免重复
      bgLiftCache.pending = pendKey;
      buildGammaImage(token, gamma).then((url) => {
        if (bgLiftCache.pending === pendKey) bgLiftCache.pending = '';
        if (!url) return;
        bgLiftCache = { token, gamma, url, pending: '' };
        if (bgVeilContext && bgVeilContext.type === 'image' && bgVeilContext.token === token
          && !(document.body && document.body.hasAttribute('data-ds-dark-theme'))) {
          const l2 = document.getElementById(THEME_BG_LAYER_ID);
          setLayerBgImage(url);
        }
      });
    }
    let bgVeilObserver = null;
    function ensureBgVeilObserver() {
      if (bgVeilObserver || typeof MutationObserver === 'undefined' || !document.body) return;
      bgVeilObserver = new MutationObserver(() => {
        // 主题深浅切换：bg-base 的原值随主题变（浅 #fff / 深 #151517），必须整层重跑，
        // 才能用「当前主题」的不透明底色重建玻璃 token 网；否则沿用旧主题的字面量会翻车。
        applyThemeBackgroundNow();
      });
      try { bgVeilObserver.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] }); } catch (e) { /* 忽略 */ }
    }
    function ensureBgVeilEl(layer) {
      let veil = document.getElementById(THEME_BG_VEIL_ID);
      if (!veil) {
        veil = document.createElement('div');
        veil.id = THEME_BG_VEIL_ID;
        veil.setAttribute('aria-hidden', 'true');
        veil.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;z-index:-1;pointer-events:none;background-color:transparent;transition:background-color .2s ease;';
      }
      if (!veil.parentNode) {
        // 紧随壁纸层之后插入 → 同 z-index 下后绘制，盖在壁纸层之上、正文之下
        if (layer && layer.parentNode) layer.insertAdjacentElement('afterend', veil);
        else document.body.appendChild(veil);
      }
      return veil;
    }

    // 「可见度」语义升级迁移：旧版默认 30（=面板不透明度），新版=壁纸浓淡默认 80。
    // 旧值偏低会让壁纸显得很淡，首次升级把 <60 的旧值抬到 80；已迁移则尊重用户后续设置。
    function migrateThemeBgVisibility() {
      try {
        const flag = `${NS}.themeBgOpacity.v2`;
        if (lsGetItem(flag) === '1') return;
        const raw = lsGetItem(PREF_KEYS.themeBgOpacity);
        const n = Number(raw);
        if (raw == null || !Number.isFinite(n) || n < 60) {
          lsSetItem(PREF_KEYS.themeBgOpacity, '80');
        }
        lsSetItem(flag, '1');
      } catch { /* ignore */ }
    }

    // 「质感/发光」拆分迁移：早期「悬浮柔光」是质感里的一个单选项（themeTexture==='glow'）。
    // 拆成「质感(无/噪点/纸质)」+「发光独立开关(themeGlow)」后，把旧值一次性迁移：
    // themeTexture==='glow' → themeGlow=true + themeTexture='none'，避免用户设置凭空丢失。
    function migrateThemeGlowSplit() {
      try {
        const flag = `${NS}.themeGlowSplit.v1`;
        if (lsGetItem(flag) === '1') return;
        if (readPref(PREF_KEYS.themeTexture, 'none') === 'glow') {
          writePref(PREF_KEYS.themeTexture, 'none');
          writePref(PREF_KEYS.themeGlow, 'soft');
        }
        lsSetItem(flag, '1');
      } catch { /* ignore */ }
    }

    // 「默认实底」迁移：早期主题效果只有 none/frosted/liquid。现在把「无」拆成
    // 「默认实底(solid)」和「通透材质(clear)」两端。旧的 'none'（30% 轻玻璃）其实更接近
    // 透明一端，故一次性迁移 none → clear，保留用户原本观感；从未设置过（无 key）则走新默认 solid。
    function migrateThemeFxSplit() {
      try {
        const flag = `${NS}.themeFxSplit.v1`;
        if (lsGetItem(flag) === '1') return;
        if (lsGetItem(PREF_KEYS.themeEffect) === 'none') {
          writePref(PREF_KEYS.themeEffect, 'clear');
        }
        lsSetItem(flag, '1');
      } catch { /* ignore */ }
    }

    // 读取「不透明主题底色」（bg-base 的官方原值：浅 #fff / 深 #151517）。
    // 关键点：bg-base 定义在 body 上（html 为空）；本插件随后会把 body 的 bg-base 改成半透明玻璃，
    // 所以读取时要临时禁用本插件 styleEl，才能拿到未被覆盖的官方底色。
    function readBaseOpaque() {
      const el = document.getElementById(THEME_BG_STYLE_ID);
      const was = el ? el.disabled : false;
      if (el) el.disabled = true;
      let v = '';
      try { v = getComputedStyle(document.body).getPropertyValue('--dsw-alias-bg-base').trim(); } catch { /* ignore */ }
      if (el) el.disabled = was;
      if (!/^#[0-9a-fA-F]{3,8}$/.test(v) && !/^rgb/.test(v)) {
        v = document.body && document.body.hasAttribute('data-ds-dark-theme') ? '#151517' : '#ffffff';
      }
      return v;
    }

    /* ===== 侧栏本地对比度守卫（方案 D：一次性 GPU，无逐帧 rAF） =====
     * 侧栏压在壁纸暗角时，全局加纱救不了局部的糊。这里只在壁纸/主题/可见度/resize 变更时
     * 用 32×32 离屏 canvas 采样「侧栏宽度」这一条竖带的平均亮度，缓存成一次判定：
     *   - 暗角 → 深色卡片 + 浅色字（并把侧栏底色压深、加背模糊）；
     *   - 亮角 → 浅色卡片 + 深色字；
     * 保底不透明度按「需要多实才能拉开对比」动态算（越一侧偏越透，越接近中间越实），
     * 兼顾玻璃感与可读性。滚动/输入/hover 完全不重算（壁纸层 fixed 不随滚动）。 */
    function sampleImageRegionLuma(dataUrl, frac) {
      return new Promise((resolve) => {
        try {
          const img = new Image();
          img.onload = () => {
            try {
              const s = 32;
              const cv = document.createElement('canvas');
              cv.width = s; cv.height = s;
              const cx = cv.getContext('2d', { willReadFrequently: true });
              cx.drawImage(img, 0, 0, s, s);
              const d = cx.getImageData(0, 0, s, s).data;
              const cols = Math.max(1, Math.min(s, Math.round(s * frac)));
              let rs = 0, rn = 0, os = 0;
              for (let y = 0; y < s; y++) {
                for (let x = 0; x < s; x++) {
                  const i = (y * s + x) * 4;
                  const L = srgbLuma(d[i], d[i + 1], d[i + 2]);
                  os += L;
                  if (x < cols) { rs += L; rn++; }
                }
              }
              resolve({ region: rs / Math.max(rn, 1), overall: os / (s * s) });
            } catch (e) { resolve(null); }
          };
          img.onerror = () => resolve(null);
          img.src = dataUrl;
        } catch (e) { resolve(null); }
      });
    }
    let sidebarContrastToken = 0;
    let sidebarContrastRAF = 0;
    let sidebarContrastResizeBound = false;
    const SIDEBAR_CONTRAST_VARS = ['--dsw-alias-label-primary', '--dsw-alias-label-primary-inverted',
      '--dsw-alias-label-secondary',
      '--dsw-alias-label-tertiary', '--dsw-alias-label-quaternary', '--dsw-alias-label-dimmed',
      '--dsw-alias-bg-layer-1', '--dsw-alias-bg-layer-2',
      '--dsw-alias-bg-overlay', '--cx-side-alpha', '--cx-side-base'];

    // ── 通用对比度守卫（用户 2026-11-16 拍板：抽成通用实现，写进主题适配技能） ──
    // 把「采样 → 判极性 → 覆写 label token（+ 可选表面层）」收成一份实现，
    // 左侧栏、任务胶囊、以及以后任何自绘表面都调它，保证同款技术、同款色值，
    // 不会再出现「某块浮层只吃静态 token、搭在花/亮壁纸上就发灰」的孤立样式。
    const CONTRAST_LABEL_TOKENS = {
      // primary-inverted 必须跟 primary 成对翻转：宿主品牌 wordmark 的 HARNESS 字母用的是
      // --dsw-alias-label-primary-inverted（底色则吃 currentColor=label-primary）。只覆写 primary
      // 不改 inverted，浅色主题下就会出现「白底白字」（HARNESS 徽标看不见）。
      dark: { primary: '#f5f3ef', inverted: '#353638', secondary: 'rgba(245,243,239,.90)', tertiary: 'rgba(245,243,239,.74)', quaternary: 'rgba(245,243,239,.62)', dimmed: 'rgba(245,243,239,.55)' },
      light: { primary: '#0f1115', inverted: '#ffffff', secondary: '#40464d', tertiary: '#5f656c', quaternary: '#737981', dimmed: '#838990' },
    };
    const CONTRAST_SURFACE_TOKENS = {
      dark: { layer1: 'color-mix(in srgb,#fff 6%,transparent)', layer2: 'color-mix(in srgb,#fff 8%,transparent)', overlay: 'color-mix(in srgb,#fff 10%,transparent)' },
      light: { layer1: 'color-mix(in srgb,#fff 60%,transparent)', layer2: 'color-mix(in srgb,#fff 70%,transparent)', overlay: 'color-mix(in srgb,#fff 80%,transparent)' },
    };
    function applyContrastTokens(el, darkCard, alpha, opts) {
      if (!el) return;
      const key = darkCard ? 'dark' : 'light';
      const labels = CONTRAST_LABEL_TOKENS[key];
      el.setAttribute('data-cx-side', key);
      el.style.setProperty('--cx-side-alpha', String(Number((Number.isFinite(alpha) ? alpha : 0.18).toFixed(3))));
      el.style.setProperty('--cx-side-base', darkCard ? '#0b0b0d' : '#f7f6f4');
      for (const k of ['primary', 'secondary', 'tertiary', 'quaternary', 'dimmed']) {
        el.style.setProperty(`--dsw-alias-label-${k}`, labels[k]);
      }
      // 同步翻转 inverted，保持「底色/前景」这对 token 的一致性（否则宿主品牌徽标会白底白字）。
      el.style.setProperty('--dsw-alias-label-primary-inverted', labels.inverted);
      // 表面层（bg-layer-*）只给「自带实底、需要整块压暗/提亮」的容器用；
      // 胶囊这类表面本身已由主题 token 自适应，覆写 bg-layer-2 会把玻璃底改坏，故默认不碰。
      if (opts && opts.surface) {
        const s = CONTRAST_SURFACE_TOKENS[key];
        el.style.setProperty('--dsw-alias-bg-layer-1', s.layer1);
        el.style.setProperty('--dsw-alias-bg-layer-2', s.layer2);
        el.style.setProperty('--dsw-alias-bg-overlay', s.overlay);
      }
    }
    function clearContrastTokens(el) {
      if (!el) return;
      el.removeAttribute('data-cx-side');
      for (const p of SIDEBAR_CONTRAST_VARS) { try { el.style.removeProperty(p); } catch (e) { /* ignore */ } }
    }
    let lastContrastState = null;
    // 把侧栏算出的极性/纱量镜像给任务胶囊：同一张壁纸、同一主题，同款技术。
    // 胶囊没常驻（无任务 / 被关）时安全跳过；capsule-box 是胶囊的固定浮层容器，变量会继承给胶囊与面板。
    function mirrorContrastToCapsule() {
      if (typeof document === 'undefined') return;
      const box = document.querySelector(`.${NS}-capsule-box`);
      if (!box) return;
      if (!lastContrastState) { clearContrastTokens(box); return; }
      applyContrastTokens(box, lastContrastState.darkCard, lastContrastState.alpha, { surface: false });
    }
    // 把同一份极性/纱量镜像给「会话标签条」：非激活标签已由 secondary 提到 primary，
    // 在任意壁纸（亮壁纸→深字、暗壁纸→浅字）下都保持可读；不铺任何底色（surface:false），
    // 仍保持标签条透明、不给宿主背景再叠一层。host 未挂载（单会话无标签条）时安全跳过。
    function mirrorContrastToTabbar() {
      if (typeof document === 'undefined') return;
      const host = document.querySelector(`.${NS}-tabbar-host`);
      if (!host) return;
      if (!lastContrastState) { clearContrastTokens(host); return; }
      applyContrastTokens(host, lastContrastState.darkCard, lastContrastState.alpha, { surface: false });
    }
    // ===== 会话标签条 · 方案B：逐标签采样壁纸局部亮度 → 自适应深浅字 + 光晕；激活胶囊品牌轻染 =====
    // 只在「有静态壁纸图」时启用（host 上打 data-tb-wall="1"）；无壁纸/预设渐变/动图时回落到原生 label token。
    // 采样源＝壁纸层当前真正绘制的背景图 URL（浅色主题是 bgLift 提亮版、深色是原图），按背景 background-size:cover 反向映射到图坐标。
    let tabColorTimer = 0;
    let tabWallCanvas = null; // { url, ready, cv, cw, ch, imgNatW, imgNatH }
    const tabWallImgCache = new Map();
    function scheduleTabbarColors() {
      if (typeof document === 'undefined') return;
      if (tabColorTimer) return;
      tabColorTimer = setTimeout(() => {
        tabColorTimer = 0;
        try { refreshTabbarColors(); } catch (e) { /* ignore */ }
        try { refreshHeaderColors(); } catch (e) { /* ignore */ }
      }, 60);
    }
    // header 一行按钮（右上/视图行/Creator mode label）逐按钮采样其背后壁纸亮度 → data-hdr-fg 极性：
    // 暗壁纸区=light→图标翻白+深晕，亮壁纸区=dark→图标翻黑+浅晕。跟 tabbar 同款工具链/同款判据，
    // 任意壁纸都能看清；无静态壁纸(渐变/动图/关闭)时清掉标记，回落到静态 label-primary token 兜底。
    function refreshHeaderColors() {
      if (typeof document === 'undefined') return;
      const btns = document.querySelectorAll(THEME_COMPOSER_CHIP_HEADER_LIFT_SEL);
      const url = lastBgImageUrl();
      if (!url) { btns.forEach((b) => b.removeAttribute('data-hdr-fg')); return; }
      const layer = document.getElementById(THEME_BG_LAYER_ID);
      const cvObj = getTabWallCanvas(url);
      if (!layer || !cvObj) { btns.forEach((b) => b.removeAttribute('data-hdr-fg')); return; }
      const lr = layer.getBoundingClientRect();
      if (!lr.width || !lr.height) return;
      const scale = Math.max(lr.width / cvObj.imgNatW, lr.height / cvObj.imgNatH);
      const offX = (lr.width - cvObj.imgNatW * scale) / 2;
      const offY = (lr.height - cvObj.imgNatH * scale) / 2;
      // 判据：谁的对比度更高就用谁（WCAG 同款算法），中灰区让白墨带 15% 偏好——
      // 噪点壁纸里黑细线特别容易被暗斑吞掉，宁可用白墨+黑晕在灰底上也比黑墨清楚。
      // 旧版用固定亮度阈值 0.45（>0.45 才黑墨），中灰噪点(0.22~0.44)全被判成暗底→白墨压灰底，
      // 用户 2026-11-19 报「右上搜索/更多仍然看不见」就是这个 bug。
      const HDR_LIGHT_L = 0.910; // 白墨 #f7f5ef
      const HDR_DARK_L = 0.0061; // 黑墨 #12141a
      btns.forEach((b) => {
        let br; try { br = b.getBoundingClientRect(); } catch (e) { return; }
        if (!br.width) return;
        const st = tabRegionColor(cvObj,
          (br.left - lr.left - offX) / scale, (br.top - lr.top - offY) / scale,
          (br.right - lr.left - offX) / scale, (br.bottom - lr.top - offY) / scale);
        if (!st) { b.removeAttribute('data-hdr-fg'); return; }
        // 判极性必须按「图标真正压着的底」算，而不是裸壁纸——中间还隔着两层半透明面：
        // ①header 自己的底（bg-base 提亮/压暗一档）②按钮自己的玻璃芯片（白 16% + blur + saturate）。
        // 只采壁纸会把浅灰芯片当暗底 → 白墨压在提亮后的芯片上，还是看不见
        // （用户 2026-11-19 二次投诉「右上搜索/更多仍然看不见」的真因，真机逐点比对确认）。
        const parseRgba = (css) => {
          const s = String(css || '');
          // color(srgb 1 1 1 / .25) 这种写法 r/g/b 是 0~1 浮点，普通 rgb()/rgba() 是 0~255
          const m = s.match(/[\d.]+/g);
          if (!m || m.length < 3) return null;
          const isFloatFmt = /^color\(/i.test(s);
          const k = isFloatFmt ? 255 : 1;
          const a = m.length >= 4 ? parseFloat(m[3]) : 1;
          return [+m[0] * k, +m[1] * k, +m[2] * k, a];
        };
        const dropOver = (rgba, base) => (rgba && rgba[3] > 0.01)
          ? [rgba[0] * rgba[3] + base[0] * (1 - rgba[3]), rgba[1] * rgba[3] + base[1] * (1 - rgba[3]), rgba[2] * rgba[3] + base[2] * (1 - rgba[3])]
          : base;
        let bg = [st.r, st.g, st.b];
        let isGlass = false; try { isGlass = b.matches(THEME_COMPOSER_CHIP_HEADER_GLASS_SEL); } catch (e) { /* ignore */ }
        // 裸壁纸+header 底 的亮度：用来判断芯片要不要「加强」（暗壁纸上 16% 白芯片=隐身）
        let wallL = relLuminance(bg[0], bg[1], bg[2]);
        try {
          const hdrEl = b.closest('header');
          if (hdrEl) bg = dropOver(parseRgba(getComputedStyle(hdrEl).backgroundColor), bg);
        } catch (e) { /* ignore */ }
        wallL = relLuminance(bg[0], bg[1], bg[2]);
        try {
          const own = parseRgba(getComputedStyle(b).backgroundColor);
          const chipAlpha = own ? own[3] : 0;
          if (isGlass && chipAlpha > 0.05) {
            // 统一用与输入框底部按钮同款的 16% 白玻璃芯片（不再按壁纸亮度升到 .55 强白，
            // 用户 2026-11-19 明确「顶部按钮要和底部完全一样」，强档会显得过亮）。
            b.removeAttribute('data-hdr-chip');
            bg = dropOver([255, 255, 255, 0.16], bg);
          } else {
            b.removeAttribute('data-hdr-chip');
            bg = dropOver(own, bg);
          }
        } catch (e) { /* ignore */ }
        let bgL = relLuminance(bg[0], bg[1], bg[2]);
        // 统一按「图标真正压着的合成底色」算对比度：黑墨/白墨谁对比度高用谁，中灰区给白墨 15% 偏好
        // （噪点壁纸里黑细线容易被暗斑吞掉，白墨+黑晕在灰底上更稳）。
        // 注意：绝不能按「有没有玻璃芯片」写死墨色——芯片只有 16% 白，压在深色壁纸上仍是深灰，
        // 浅色主题写死黑墨会在深壁纸区变成「黑图标压深灰芯片」再次看不见（用户 2026-11-19 报「没效果」）。
        const cWhite = (HDR_LIGHT_L + 0.05) / (bgL + 0.05);
        const cDark = (bgL + 0.05) / (HDR_DARK_L + 0.05);
        const dark = cDark > cWhite * 1.15;
        b.setAttribute('data-hdr-fg', dark ? 'dark' : 'light');
      });
    }
    function lastBgImageUrl() {
      const layer = document.getElementById(THEME_BG_LAYER_ID);
      if (!layer) return '';
      const bi = layer.style.backgroundImage || '';
      let url = '';
      try {
        const re = /url\((['"]?)([^'")]+)\1\)/g; let m;
        while ((m = re.exec(bi))) url = m[2];
      } catch (e) { /* ignore */ }
      return url;
    }
    function buildTabWallCanvas(url, img) {
      if (tabWallCanvas && tabWallCanvas.url === url && tabWallCanvas.ready) return tabWallCanvas;
      const nw = img.naturalWidth || img.width; const nh = img.naturalHeight || img.height;
      if (!nw || !nh) return null;
      const max = 1000; const s = Math.min(1, max / Math.max(nw, nh));
      const cw = Math.max(1, Math.round(nw * s)); const ch = Math.max(1, Math.round(nh * s));
      const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
      const cx = cv.getContext('2d', { willReadFrequently: true });
      if (!cx) return null;
      cx.drawImage(img, 0, 0, cw, ch);
      tabWallCanvas = { url, ready: true, cv, cw, ch, imgNatW: nw, imgNatH: nh };
      return tabWallCanvas;
    }
    function getTabWallCanvas(url) {
      if (!url) return null;
      if (tabWallCanvas && tabWallCanvas.url === url && tabWallCanvas.ready) return tabWallCanvas;
      let img = tabWallImgCache.get(url);
      if (!img) {
        img = new Image();
        img.onload = () => { try { buildTabWallCanvas(url, img); } catch (e) { /* ignore */ } scheduleTabbarColors(); };
        img.onerror = () => { /* ignore */ };
        try { img.src = url; } catch (e) { return null; }
        tabWallImgCache.set(url, img);
        return null;
      }
      if (!img.complete || !img.naturalWidth) return null;
      try { return buildTabWallCanvas(url, img); } catch (e) { return null; }
    }
    function tabRegionColor(cvObj, ix0, iy0, ix1, iy1) {
      const { cv, cw, ch, imgNatW, imgNatH } = cvObj;
      const kx = cw / imgNatW; const ky = ch / imgNatH;
      let x0 = Math.floor(ix0 * kx); let x1 = Math.ceil(ix1 * kx);
      let y0 = Math.floor(iy0 * ky); let y1 = Math.ceil(iy1 * ky);
      x0 = Math.max(0, Math.min(cw - 1, x0)); x1 = Math.max(x0 + 1, Math.min(cw, x1));
      y0 = Math.max(0, Math.min(ch - 1, y0)); y1 = Math.max(y0 + 1, Math.min(ch, y1));
      let d;
      try { d = cv.getContext('2d', { willReadFrequently: true }).getImageData(x0, y0, x1 - x0, y1 - y0).data; }
      catch (e) { return null; }
      let sr = 0, sg = 0, sb = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 26) continue;
        sr += d[i]; sg += d[i + 1]; sb += d[i + 2];
        n++;
      }
      if (!n) return null;
      return { r: sr / n, g: sg / n, b: sb / n };
    }
    function relLuminance(r, g, b) {
      const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    }
    // CSS 里两套文字墨色的相对亮度（#f7f5ef≈0.910 / #12141a≈0.0061），用于挑对比度更高的那一种
    const TB_LIGHT_L = 0.910;
    const TB_DARK_L = 0.0061;
    function refreshTabbarColors() {
      if (typeof document === 'undefined') return;
      const host = document.querySelector(`.${NS}-tabbar-host`);
      if (!host) return;
      const url = lastBgImageUrl();
      const tabs = host.querySelectorAll(`.${NS}-tabbar-tab`);
      // ＋ / 隐藏页签下拉：只做图标墨色极性（无底色，scrim=0），不跟随「会话按钮材质」设置
      const ctrls = host.querySelectorAll(`.${NS}-tabbar-new,.${NS}-tabbar-all`);
      const clearAll = () => { tabs.forEach((t) => t.removeAttribute('data-tb-fg')); ctrls.forEach((t) => t.removeAttribute('data-tb-fg')); };
      if (!url) {
        host.removeAttribute('data-tb-wall');
        clearAll();
        return;
      }
      host.setAttribute('data-tb-wall', '1');
      const layer = document.getElementById(THEME_BG_LAYER_ID);
      const cvObj = getTabWallCanvas(url);
      if (!layer || !cvObj) { clearAll(); return; }
      const lr = layer.getBoundingClientRect();
      if (!lr.width || !lr.height) return;
      const scale = Math.max(lr.width / cvObj.imgNatW, lr.height / cvObj.imgNatH);
      const drawnW = cvObj.imgNatW * scale; const drawnH = cvObj.imgNatH * scale;
      const offX = (lr.width - drawnW) / 2; const offY = (lr.height - drawnH) / 2;
      // scrim：标签垫了 26% 白磨砂要按合成底算；控制按钮无底色 → scrim=0 按纯壁纸算
      const paint = (el, scrim) => {
        let tr; try { tr = el.getBoundingClientRect(); } catch (e) { return; }
        if (!tr.width) return;
        const ix0 = (tr.left - lr.left - offX) / scale;
        const iy0 = (tr.top - lr.top - offY) / scale;
        const ix1 = (tr.right - lr.left - offX) / scale;
        const iy1 = (tr.bottom - lr.top - offY) / scale;
        const st = tabRegionColor(cvObj, ix0, iy0, ix1, iy1);
        if (!st) { el.removeAttribute('data-tb-fg'); return; }
        const bgL = relLuminance(st.r, st.g, st.b);
        const effL = bgL * (1 - scrim) + scrim;
        const cWhite = (TB_LIGHT_L + 0.05) / (effL + 0.05);
        const cDark = (effL + 0.05) / (TB_DARK_L + 0.05);
        el.setAttribute('data-tb-fg', cDark > cWhite ? 'dark' : 'light');
      };
      tabs.forEach((t) => paint(t, 0.26));
      ctrls.forEach((t) => paint(t, 0));
    }
    let tabColorWinBound = false;
    function ensureTabbarColorHooks() {
      if (typeof window === 'undefined' || tabColorWinBound) return;
      tabColorWinBound = true;
      try { window.addEventListener('resize', () => scheduleTabbarColors(), { passive: true }); } catch (e) { /* ignore */ }
    }
    function attachTabbarColorObserver(host) {
      if (!host || host.__dskTabColorMO || typeof MutationObserver === 'undefined') return;
      try {
        const mo = new MutationObserver(() => scheduleTabbarColors());
        mo.observe(host, { childList: true, subtree: true });
        host.__dskTabColorMO = mo;
      } catch (e) { /* ignore */ }
    }
    function clearSidebarContrast() {
      const sb = typeof document !== 'undefined' ? document.querySelector('[data-slot="sidebar"]') : null;
      if (sb) clearContrastTokens(sb);
      lastContrastState = null;
      mirrorContrastToCapsule();
      try { mirrorContrastToTabbar(); } catch (e) { /* ignore */ }
      try { scheduleAnalysisPanels(); } catch (e) { /* ignore */ }
    }
    // ── 分析过程（思考/推理块 + 工具调用/状态行）整段连续磨砂面板 + 侧栏同款文字对比度 ──
    // 目的：把每一轮 assistant 的「分析轨迹」（连续的 thinking 块 + 工具调用/状态行）当成一整段，
    // 在列容器里按 union rect 绝对定位一块连续磨砂面板（不是每个小块各打一块补丁），
    // 并复用侧栏对比度守卫的 label token 把这段里的次级灰文字提亮/压深。
    // 稳定锚点：用 [data-slot="conversation.chat.node"] 拿消息节点（其父元素即 flowItem），
    // 靠 data-message-bubble / class*=markdown|userRow|bubble 判定「消息」，其余视为分析轨迹。不硬编码哈希类。
    const ANALYSIS_PANEL_CLASS = `${NS}-apanel`;
    const ANALYSIS_PANEL_COL = `${NS}-apanel-col`;
    // 用户拍板（2026-11-18）：思考/分析过程恢复 DSH 原生样式 —— 不再铺磨砂衬底、不再强制覆盖文字颜色。
    const ANALYSIS_READABILITY_ENABLED = false;
    let analysisPanelRAF = 0;
    let analysisPanelObserver = null;
    function isAnalysisMessageNode(node) {
      return !!(node && node.querySelector('[data-message-bubble],[class*="markdown"],[class*="userRow"],[class*="bubble"]'));
    }
    function renderAnalysisPanels() {
      if (typeof document === 'undefined') return;
      document.querySelectorAll(`.${ANALYSIS_PANEL_CLASS}`).forEach((n) => n.remove());
      if (!ANALYSIS_READABILITY_ENABLED) return;
      const on = isBackgroundVisible();
      const nodes = [...document.querySelectorAll('[data-slot="conversation.chat.node"]')];
      const items = [];
      for (const node of nodes) {
        const fi = node.parentElement;
        if (!fi) continue;
        const h = fi.getBoundingClientRect().height;
        items.push({ fi, analysis: h > 2 && !isAnalysisMessageNode(node) });
      }
      if (!on) { return; }
      // 分组：连续 analysis 节点算一段，遇到消息节点断开
      const runs = [];
      let cur = null;
      for (const it of items) {
        if (it.analysis) { if (!cur) { cur = []; runs.push(cur); } cur.push(it); }
        else { cur = null; }
      }
      for (const run of runs) {
        const first = run[0].fi;
        // 找共同定位祖先（第一个 position!=static 的祖先，通常是列容器）
        let cont = first.parentElement;
        while (cont && cont !== document.body && getComputedStyle(cont).position === 'static') cont = cont.parentElement;
        if (!cont || cont === document.body) cont = first.parentElement;
        if (!cont) continue;
        cont.classList.add(ANALYSIS_PANEL_COL);
        const cr = cont.getBoundingClientRect();
        let top = Infinity, bottom = -Infinity, left = Infinity, right = -Infinity;
        for (const it of run) {
          const r = it.fi.getBoundingClientRect();
          if (!(r.height > 0)) continue;
          if (r.top < top) top = r.top;
          if (r.bottom > bottom) bottom = r.bottom;
          if (r.left < left) left = r.left;
          if (r.right > right) right = r.right;
        }
        if (!(bottom > top)) continue;
        const p = document.createElement('div');
        p.className = ANALYSIS_PANEL_CLASS;
        p.style.left = (left - cr.left - 12) + 'px';
        p.style.top = (top - cr.top - 10) + 'px';
        p.style.width = (right - left + 24) + 'px';
        p.style.height = (bottom - top + 20) + 'px';
        cont.appendChild(p);
      }
    }
    function scheduleAnalysisPanels() {
      if (analysisPanelRAF) return;
      analysisPanelRAF = requestAnimationFrame(() => { analysisPanelRAF = 0; try { renderAnalysisPanels(); } catch (e) { /* ignore */ } });
    }
    function ensureAnalysisPanelObserver() {
      if (analysisPanelObserver || typeof document === 'undefined') return;
      analysisPanelObserver = new MutationObserver((muts) => {
        let relevant = false;
        for (const m of muts) {
          for (const n of m.addedNodes) {
            if (n.nodeType === 1 && !(n.classList && n.classList.contains(ANALYSIS_PANEL_CLASS))) { relevant = true; break; }
          }
          if (relevant) break;
        }
        if (relevant) scheduleAnalysisPanels();
      });
      try { analysisPanelObserver.observe(document.body, { childList: true, subtree: true }); } catch (e) { /* ignore */ }
    }
    function ensureSidebarContrastResize() {
      if (sidebarContrastResizeBound || typeof window === 'undefined') return;
      sidebarContrastResizeBound = true;
      let t = 0;
      window.addEventListener('resize', () => {
        clearTimeout(t);
        t = setTimeout(() => { try { applySidebarContrast(); } catch (e) { /* ignore */ } }, 200);
      });
    }
    function computeSidebarBaseLuma(baseHex, darkTheme) {
      let l = lastHexLuma(baseHex);
      if (l == null) {
        const m = String(baseHex).match(/rgba?\(([^)]+)\)/);
        if (m) { const p = m[1].split(',').map(Number); l = srgbLuma(p[0], p[1], p[2]); }
      }
      return Number.isFinite(l) ? l : (darkTheme ? 0.08 : 1);
    }
    function applySidebarContrast() {
      if (typeof document === 'undefined') return;
      const on = isBackgroundVisible();
      const sb = document.querySelector('[data-slot="sidebar"]');
      if (!on) { clearSidebarContrast(); return; }
      if (!sb) {
        if (!sidebarContrastRAF) {
          sidebarContrastRAF = requestAnimationFrame(() => { sidebarContrastRAF = 0; try { applySidebarContrast(); } catch (e) { /* ignore */ } });
        }
        return;
      }
      const darkTheme = !!(document.body && document.body.hasAttribute('data-ds-dark-theme'));
      const base = readBaseOpaque();
      const baseLuma = computeSidebarBaseLuma(base, darkTheme);
      const v = clampNum(readPref(PREF_KEYS.themeBgOpacity, 80), 20, 100, 80);
      const aFade = (100 - v) / 100; // 可见度越低，底色越浓（越亮）
      const applyLuma = (Lregion) => {
        const L = Number.isFinite(Lregion) ? Math.max(0, Math.min(1, Lregion)) : 0.5;
        // 目标是「全屏壁纸感」：面板底色尽量贴近壁纸本身，只加极薄的一层纱保住文字对比度，
        // 靠加深/提亮的文字色去兜底，而不是把面板压成明显独立的深/浅色块。
        // 极性跟随壁纸明暗（暗壁纸=深卡浅字，亮壁纸=浅卡深字），纱量平滑、上限很低。
        const darkCard = L < 0.4;
        let alpha;
        if (darkCard) {
          alpha = 0.12 + Math.max(0, L - 0.34) * 0.5;
        } else {
          alpha = 0.12 + Math.max(0, 0.64 - L) * 0.5;
        }
        alpha = Number.isFinite(alpha) ? Math.max(0.1, Math.min(0.42, alpha)) : 0.18;
        // 侧栏：需要整块压暗/提亮 → surface:true；同一份极性/纱量再镜像给胶囊（同款技术）。
        applyContrastTokens(sb, darkCard, alpha, { surface: true });
        lastContrastState = { darkCard, alpha };
        mirrorContrastToCapsule();
        try { mirrorContrastToTabbar(); } catch (e) { /* ignore */ }
        try { document.documentElement.style.setProperty('--cx-an-strong', darkCard ? '#f5f3ef' : '#20242b'); } catch (e) { /* ignore */ }
        try { scheduleAnalysisPanels(); } catch (e) { /* ignore */ }
      };
      const bgPref = readPref(PREF_KEYS.themeBgPreset, 'aurora');
      const distroHit = typeof bgPref === 'string' && bgPref.startsWith('distro:')
        ? THEME_PRESETS.find((p) => p.id === bgPref.slice(7) && p.bg) : null;
      const preset = distroHit ? null : THEME_BG_PRESETS.find((p) => p.id === bgPref);
      const image = preset || distroHit ? '' : readPref(PREF_KEYS.themeBgImage, '');
      // 与 paintBgVeil 同步的亮度安全带：dark 要够暗(≤LMAX)、light 要够亮(≥LMIN)。
      const LMIN = 0.62, LMAX = 0.22, VCAP = 0.72;
      const veilDark = (L, overall) => {
        if (overall > LMAX) {
          const a = Math.min(VCAP, (overall - LMAX) / Math.max(overall, 0.0001));
          return a * 0.04 + (1 - a) * L;
        }
        return L;
      };
      const veilLight = (L, overall) => {
        if (overall < LMIN) {
          const a = Math.min(VCAP, (LMIN - overall) / Math.max(1 - overall, 0.0001));
          return a * 1 + (1 - a) * L;
        }
        return L;
      };
      if (image) {
        let frac = 0.2;
        try {
          const col = sb.querySelector('div');
          const r = col ? col.getBoundingClientRect() : null;
          if (r && r.width > 0 && window.innerWidth > 0) {
            frac = Math.min(0.45, Math.max(0.10, r.right / window.innerWidth));
          }
        } catch (e) { /* ignore */ }
        const myToken = ++sidebarContrastToken;
        sampleImageRegionLuma(image, frac).then((res) => {
          if (myToken !== sidebarContrastToken) return;
          if (!res || !Number.isFinite(res.region)) { clearSidebarContrast(); return; }
          let L1 = res.region;
          if (darkTheme) {
            // 深色主题：壁纸走原图 + 黑纱（纱量按整体亮度），区域亮度要按纱复合
            L1 = veilDark(L1, res.overall);
          } else if (res.overall > 0.0001 && res.overall < BG_LIFT_TARGET) {
            // 浅色主题：壁纸走 gamma 提亮，区域亮度同比提亮
            const g = clampNum(Math.log(res.overall) / Math.log(BG_LIFT_TARGET), 1, 4.6);
            if (g > 1.02) L1 = Math.pow(Math.max(L1, 0), 1 / g);
          }
          applyLuma(aFade * baseLuma + (1 - aFade) * L1);
        });
      } else if (distroHit) {
        // 发行版底色：区域亮度≈底色，再按 paintBgVeil 的安全带复合纱量
        let l = lastHexLuma(darkTheme ? distroHit.bg.dark : distroHit.bg.light);
        if (!Number.isFinite(l)) l = baseLuma;
        l = darkTheme ? veilDark(l, l) : veilLight(l, l);
        applyLuma(aFade * baseLuma + (1 - aFade) * l);
      } else {
        // 渐变预设：无纱，半透明彩色叠加在主题底色上，区域亮度≈主题底色
        applyLuma(aFade * baseLuma + (1 - aFade) * baseLuma);
      }
    }

    /** 解析 getComputedStyle 颜色（兼容 rgba() 与 Chrome 的 color(srgb r g b / a)） */
    function parseCssColorToRgba(c) {
      if (!c) return null;
      let m = /rgba?\(([^)]+)\)/.exec(c);
      if (m) {
        const a = m[1].split(',').map((s) => parseFloat(s));
        if (a.length >= 3) return { r: a[0], g: a[1], b: a[2], a: a.length >= 4 ? a[3] : 1 };
      }
      m = /color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)/.exec(c);
      if (m) return { r: +m[1] * 255, g: +m[2] * 255, b: +m[3] * 255, a: m[4] != null ? +m[4] : 1 };
      return null;
    }

    /**
     * 输入框卡与底部指示器的可读性守卫。
     * - 底部指示器：方案A 自适应墨色（保留玻璃底）——采「玻璃半透白 × alpha + 壁纸 × (1-alpha)」的
     *   合成底色，在白墨/深墨里取对比更高者打 data-cx-fg，配反向光晕；玻璃提亮后仍能选对墨色，
     *   换深/暗壁纸会自动翻浅墨。取样复用页签导航那套 canvas 采样，兼容 canvas/background-image 壁纸。
     * - 输入卡：[data-composer-card] 仍走原「浅底反色兜底」(data-cx-onlight)。
     */
    let composerDockRAF = 0;
    let composerDockTrackingBound = false;
    function updateComposerContrast() {
      if (typeof document === 'undefined') return;
      const on = isBackgroundVisible();
      // ---- 底部指示器：自适应墨色（保留玻璃底）----
      const dock = document.querySelector('[data-composer-dock]');
      if (dock) {
        let applied = false;
        if (on) {
          const url = lastBgImageUrl();
          const layer = document.getElementById(THEME_BG_LAYER_ID);
          const cvObj = url ? getTabWallCanvas(url) : null;
          const r = dock.getBoundingClientRect();
          if (url && layer && cvObj && r.width >= 10 && r.height >= 4) {
            const lr = layer.getBoundingClientRect();
            if (lr.width && lr.height) {
              const scale = Math.max(lr.width / cvObj.imgNatW, lr.height / cvObj.imgNatH);
              const offX = (lr.width - cvObj.imgNatW * scale) / 2;
              const offY = (lr.height - cvObj.imgNatH * scale) / 2;
              const ix0 = (r.left - lr.left - offX) / scale;
              const iy0 = (r.top - lr.top - offY) / scale;
              const ix1 = (r.right - lr.left - offX) / scale;
              const iy1 = (r.bottom - lr.top - offY) / scale;
              const st = tabRegionColor(cvObj, ix0, iy0, ix1, iy1);
              if (st) {
                const glass = parseCssColorToRgba(getComputedStyle(dock, '::before').backgroundColor) || { r: 255, g: 255, b: 255, a: 0 };
                const comp = {
                  r: glass.r * glass.a + st.r * (1 - glass.a),
                  g: glass.g * glass.a + st.g * (1 - glass.a),
                  b: glass.b * glass.a + st.b * (1 - glass.a),
                };
                const bgL = relLuminance(comp.r, comp.g, comp.b);
                const cWhite = (TB_LIGHT_L + 0.05) / (bgL + 0.05);
                const cDark = (bgL + 0.05) / (TB_DARK_L + 0.05);
                dock.setAttribute('data-cx-fg', cDark > cWhite ? 'dark' : 'light');
                dock.removeAttribute('data-cx-onlight');
                applied = true;
              }
            }
          }
        }
        if (!applied) { dock.removeAttribute('data-cx-fg'); dock.removeAttribute('data-cx-onlight'); }
      }
      // ---- 输入卡占位文案：自适应墨色（同款，采输入卡玻璃自身 alpha 合成底色）----
      const cardEl = document.querySelector('[data-composer-card]');
      if (cardEl) {
        let phApplied = false;
        if (on) {
          const url = lastBgImageUrl();
          const layer = document.getElementById(THEME_BG_LAYER_ID);
          const cvObj = url ? getTabWallCanvas(url) : null;
          const ph = cardEl.querySelector('[data-composer-placeholder]');
          const sampleEl = ph || cardEl;
          const r = sampleEl.getBoundingClientRect();
          if (url && layer && cvObj && r.width >= 10 && r.height >= 4) {
            const lr = layer.getBoundingClientRect();
            if (lr.width && lr.height) {
              const scale = Math.max(lr.width / cvObj.imgNatW, lr.height / cvObj.imgNatH);
              const offX = (lr.width - cvObj.imgNatW * scale) / 2;
              const offY = (lr.height - cvObj.imgNatH * scale) / 2;
              const st = tabRegionColor(cvObj,
                (r.left - lr.left - offX) / scale, (r.top - lr.top - offY) / scale,
                (r.right - lr.left - offX) / scale, (r.bottom - lr.top - offY) / scale);
              if (st) {
                const glass = parseCssColorToRgba(getComputedStyle(cardEl).backgroundColor) || { r: 255, g: 255, b: 255, a: 0 };
                const comp = {
                  r: glass.r * glass.a + st.r * (1 - glass.a),
                  g: glass.g * glass.a + st.g * (1 - glass.a),
                  b: glass.b * glass.a + st.b * (1 - glass.a),
                };
                const bgL = relLuminance(comp.r, comp.g, comp.b);
                const cWhite = (TB_LIGHT_L + 0.05) / (bgL + 0.05);
                const cDark = (bgL + 0.05) / (TB_DARK_L + 0.05);
                cardEl.setAttribute('data-cx-ph', cDark > cWhite ? 'dark' : 'light');
                phApplied = true;
              }
            }
          }
        }
        if (!phApplied) cardEl.removeAttribute('data-cx-ph');
      }
      // ---- 输入卡：原浅底反色兜底 ----
      const cards = [document.querySelector('[data-composer-card]')].filter(Boolean);
      for (const el of cards) {
        if (!on) { el.removeAttribute('data-cx-onlight'); continue; }
        const r = el.getBoundingClientRect();
        if (r.width < 10 || r.height < 4) continue;
        const ys = r.top + r.height * 0.5;
        const xs = [r.left + 24, (r.left + r.right) / 2, r.right - 24];
        let lumSum = 0, wSum = 0;
        for (const x of xs) {
          let hit;
          try { hit = document.elementsFromPoint(x, ys); } catch (e) { continue; }
          for (const e of hit) {
            if (e.closest && e.closest('[class*="composerSeat"]')) continue; // 跳过输入框自身
            const bg = getComputedStyle(e).backgroundColor || '';
            const m = bg.match(/[\d.]+/g);
            if (!m || m.length < 3) continue;
            const a = m.length >= 4 ? parseFloat(m[3]) : 1;
            if (!(a >= 0.15)) continue;
            lumSum += (0.299 * +m[0] + 0.587 * +m[1] + 0.114 * +m[2]) / 255 * a; wSum += a;
            break;
          }
        }
        const lum = wSum ? lumSum / wSum : 0;
        if (lum > 0.6) el.setAttribute('data-cx-onlight', ''); else el.removeAttribute('data-cx-onlight');
      }
    }
    function ensureComposerDockTracking() {
      if (typeof window === 'undefined') return;
      if (!composerDockTrackingBound) {
        composerDockTrackingBound = true;
        const schedule = () => {
          if (composerDockRAF) return;
          composerDockRAF = requestAnimationFrame(() => { composerDockRAF = 0; try { updateComposerContrast(); } catch (e) { /* ignore */ } });
        };
        window.addEventListener('scroll', schedule, true);
        window.addEventListener('resize', schedule);
        window.setInterval(schedule, 800);
      }
      try { updateComposerContrast(); } catch (e) { /* ignore */ }
    }

    // 「预设主题」与「壁纸设定」两个开关各管各的：选中预设主题时看 presets 开关，
    // 自定义壁纸时看壁纸开关，互不联动。
    function isBackgroundVisible() {
      const preset = String(readPref(PREF_KEYS.themeBgPreset, 'aurora'));
      const isPreset = preset.startsWith('distro:')
        || THEME_BG_PRESETS.some((p) => p.id === preset)
        || THEME_DOT_PRESETS.some((p) => p.id === preset);
      return isPreset ? readBoolPref(PREF_KEYS.themePresetsEnabled, false) : readBoolPref(PREF_KEYS.themeBgEnabled, false);
    }

    function applyThemeBackgroundNow(changedKey) {
      if (changedKey && changedKey !== PREF_KEYS.themeEnabled && changedKey !== PREF_KEYS.themeEffect
        && changedKey !== PREF_KEYS.themeBgEnabled && changedKey !== PREF_KEYS.themePresetsEnabled && changedKey !== PREF_KEYS.themeBgPreset
        && changedKey !== PREF_KEYS.themeBgImage && changedKey !== PREF_KEYS.themeBgOpacity
        && changedKey !== PREF_KEYS.themeBgBlur && changedKey !== PREF_KEYS.themeBgLiveId
        && changedKey !== PREF_KEYS.themeBgLiveMeta
        && changedKey !== PREF_KEYS.themeBgImageVeil
        && changedKey !== PREF_KEYS.themeBgVideoVeil
        && changedKey !== PREF_KEYS.rightbarBacking
        && changedKey !== PREF_KEYS.themeDotSpacing && changedKey !== PREF_KEYS.themeDotOpacity
        && changedKey !== PREF_KEYS.composerMask
        && changedKey !== PREF_KEYS.glassSurfaces
        && changedKey !== PREF_KEYS.avatarBubbleAlpha
        && changedKey !== PREF_KEYS.avatarBubbleBlur) return;
      const on = isBackgroundVisible();
      let layer = document.getElementById(THEME_BG_LAYER_ID);
      let styleEl = document.getElementById(THEME_BG_STYLE_ID);
      if (!on) {
        try { removeLiveDom(); } catch (e) { /* ignore */ }
        if (layer) layer.remove();
        if (styleEl) styleEl.remove();
        const veil = document.getElementById(THEME_BG_VEIL_ID);
        if (veil) veil.remove();
        bgVeilContext = null;
        try { applySidebarContrast(); } catch (e) { /* ignore */ }
        try { scheduleTabbarColors(); } catch (e) { /* ignore */ }
        return;
      }
      if (!layer) {
        layer = document.createElement('div');
        layer.id = THEME_BG_LAYER_ID;
        layer.setAttribute('aria-hidden', 'true');
        document.body.prepend(layer);
      }
      ensureBgVeilObserver();
      ensureBgVeilEl(layer);
      const baseOpaque = readBaseOpaque();
      const bgPref = readPref(PREF_KEYS.themeBgPreset, 'aurora');
      // 发行版套餐底色：'distro:<id>' → 查 THEME_PRESETS 的 bg 声明；底色随深浅切换走 style 规则
      const distroHit = typeof bgPref === 'string' && bgPref.startsWith('distro:')
        ? THEME_PRESETS.find((p) => p.id === bgPref.slice(7) && p.bg) : null;
      const preset = distroHit ? null : THEME_BG_PRESETS.find((p) => p.id === bgPref);
      const dotHit = (!distroHit && !preset) ? THEME_DOT_PRESETS.find((p) => p.id === bgPref) : null;
      const image = preset || distroHit || dotHit ? '' : readPref(PREF_KEYS.themeBgImage, '');
      // 动态壁纸（动图 / MP4）：仅在无预置/无发行版/无静态图时生效，优先级最低
      const liveId = (preset || distroHit || dotHit || image) ? '' : readPref(PREF_KEYS.themeBgLiveId, '');
      // 浅色主题若已有提亮缓存，背景直接上提亮版，避免先铺原图再闪一下
      const darkThemeNow = !!(document.body && document.body.hasAttribute('data-ds-dark-theme'));
      const imageVeilNow = readBoolPref(PREF_KEYS.themeBgImageVeil, true);
      const imgUrl = (image && !darkThemeNow && imageVeilNow && bgLiftCache.token === image && bgLiftCache.url) ? bgLiftCache.url : image;
      // 可见度（themeBgOpacity，20-100，默认 80）：控制壁纸本体浓淡——
      // 值越大壁纸越清晰醒目、越小越淡入底色（与相邻「模糊」为一组，都作用于背景）。
      // 用一层「同底色半透明渐变」叠在背景图之上实现，不改图层 opacity（避免透出白底）。
      const bgFade = bgFadeLayer();
      // inset 负值外扩 40px：filter:blur 的边缘不吃掉画面四周
      let bgDecl = `position:fixed;left:-40px;top:-40px;right:-40px;bottom:-40px;z-index:-1;pointer-events:none;`;
      if (distroHit) {
        // 发行版底色不放 inline（inline 锁死后深浅切换无法跟随），交给下方 style 规则
        bgDecl += `background-color:transparent;filter:blur(${clampNum(readPref(PREF_KEYS.themeBgBlur, 10), 0, 30, 10)}px);`;
      } else {
        if (dotHit) {
          // 点阵背景：固定底色 + 点阵贴图，跳过 bgFade 与 filter:blur（模糊会把点糊掉）
          const dotCss = buildDotBackground(dotHit.mode);
          bgDecl += `background-color:${dotCss.base};background-image:${dotCss.image};background-size:${dotCss.size};`;
        } else {
          bgDecl += `background-color:${baseOpaque};`;
          if (preset) {
            bgDecl += `background-image:${bgFade},${preset.css};`;
          } else if (image) {
            bgDecl += `background-image:${bgFade},url("${imgUrl}");background-size:cover;background-position:center;`;
          } else if (liveId) {
            // 动图直接铺背景图（浏览器原生逐帧播放）；视频由 renderLiveVideo 建 <video> 子层。
            const liveMeta = getLiveMeta(liveId);
            if (!liveMeta || liveMeta.kind !== 'video') {
              const liveSrc = liveAnimSrc(liveId, liveMeta);
              if (liveSrc) bgDecl += `background-image:url("${liveSrc}");background-size:cover;background-position:center;`;
            }
          }
          // 动态壁纸一律跳过 filter:blur（逐帧重滤镜极耗 GPU）
          if (!liveId) bgDecl += `filter:blur(${clampNum(readPref(PREF_KEYS.themeBgBlur, 10), 0, 30, 10)}px);`;
        }
      }
      if (layer.style.cssText !== bgDecl) layer.style.cssText = bgDecl;
      // 壁纸平均亮度 → 加纱量（方案 C）：随来源（上传图/distro 底色/渐变预设）设置上下文
      if (!liveId) removeLiveDom();
      if (distroHit) {
        bgVeilContext = { type: 'distro', lumaLight: lastHexLuma(distroHit.bg.light), lumaDark: lastHexLuma(distroHit.bg.dark) };
        paintBgVeil();
      } else if (preset) {
        bgVeilContext = { type: 'preset' };
        paintBgVeil();
      } else if (image) {
        if (!bgVeilContext || bgVeilContext.type !== 'image' || bgVeilContext.token !== image) {
          bgVeilContext = { type: 'image', token: image, luma: null };
          applyImageBackdrop(); // 先按当前主题铺原图/清纱，采样回来再提亮
          const token = image;
          sampleImageLuma(image).then((luma) => {
            if (bgVeilContext && bgVeilContext.type === 'image' && bgVeilContext.token === token) {
              bgVeilContext.luma = luma;
              applyImageBackdrop();
            }
          });
        } else {
          applyImageBackdrop();
        }
      } else if (liveId) {
        applyLiveBackdrop(liveId, 'transparent');
      } else {
        bgVeilContext = null;
        paintBgVeil();
      }
      // body 透明化：官方 body 底色压在 bg 层之上会挡住背景；html 一并透明兜 canvas
      let css = 'html,body{background-color:transparent!important;}';
      // 官方大容器各自画了不透明白底（frame/sidebarCol/bottomRow/会话 root/tab host），
      // 会整块挡住 z-index:-1 的壁纸层——用 data-slot 稳定锚点（+语义类名后缀）逐个透明化。
      // hash 类不硬编码：sidebarCol/bottomRow/tabHost 等是 css-modules 的语义段，跨版本相对稳定；
      // "tabHost" 用 i 标志兼容 emptyTabHost/_tabHost 两种命名，右栏并行会话布局即 _tabHost_ 系。
      css += 'html:root [data-slot="root"]>div,html:root [data-slot="sidebar"]>div,html:root [data-slot="sidebar"] [data-slot="sidebar.panellist"]>div,html:root [data-slot="main.conversation"]>div,html:root [data-slot="rightbar"]>div,html:root [data-slot="rightbar"] [data-slot="rightbar.session"]>div,html:root [data-slot="conversation.composer"]>div,html:root [data-slot="conversation.input.dock"]>div,html:root [class*="sidebarCol"],html:root [class*="bottomRow"],html:root [class*="tabHost" i],html:root [class*="_tabLayout_"],html:root [class*="_tabCell_"]{background-color:transparent!important;}';
      // 右栏并行会话的引导入口卡也画白底，一并放透明（卡片描边保留）
      css += 'html:root [data-slot="sidebar.right.tab.guide.entry"]>*{background-color:transparent!important;}';
      // 右栏视图底衬（设置项「右侧栏视图底衬」，用户 2026-11-19 指定三档）：
      //   none        任何状态都无衬底（保持透明）
      //   fullscreen  仅全屏下衬底（默认；修全屏面板透明、会话内容直透的 bug）
      //   always      右侧栏一直显示衬底
      // 衬底取「轨迹/上下文」视图同款：浅 .5 白 / 深 rgba(40,42,52,.5) + blur10。
      const rbBacking = readPref(PREF_KEYS.rightbarBacking, 'fullscreen');
      if (rbBacking === 'fullscreen' || rbBacking === 'always') {
        const rbAttr = rbBacking === 'always' ? '[data-sidebar-right-panel]' : '[data-sidebar-right-panel="fullscreen"]';
        css += `html:root ${rbAttr} [class*="tabHost" i]{background-color:rgba(255,255,255,.5)!important;backdrop-filter:blur(10px) saturate(160%)!important;-webkit-backdrop-filter:blur(10px) saturate(160%)!important;}`;
        css += `html:root body[data-ds-dark-theme] ${rbAttr} [class*="tabHost" i]{background-color:rgba(40,42,52,.5)!important;}`;
      }
      // 其余「自带实心底」的宿主面（新会话按钮 / 右栏文件树 / 终端 / 变更工具条 / 引导入口卡）
      // 统一铺成与面板一致的半透明玻璃色，壁纸才能真正透出来。
      const glassBg = 'color-mix(in srgb,var(--dsw-alias-bg-base,#16161a) 30%,transparent)';
      css += `html:root button[class*="newSession"],html:root [class*="navigator"][class*="wholePage"],html:root [class*="navigator"] [class*="file"],html:root [class*="checkout"],html:root button[class*="entry"],html:root [class*="fileRow"],html:root [class*="treeRow"]{background-color:${glassBg}!important;}`;
       // 文件预览面包屑点文件夹图标弹出的浮层树（[class*="push"] 变体）：与右栏 wholePage 树同为宿主
       // FileNavigator，但容器+搜索框仍是宿主原生 90% 不透明白卡 → 只把材质统一成同一玻璃色，
       // 保留浮层自身的圆角/阴影以便和预览正文区分（方案 B，用户已确认）。
       css += `html:root [class*="navigator"][class*="push"],html:root [class*="navigator"][class*="push"] [class*="searchField"]{background-color:${glassBg}!important;}`;
      // 终端：xterm 的 .xterm / viewport / screen / rows … 每一层都会命中 [class*="xterm"]，
      // 若层层铺玻璃会叠加成 ≈实白（旧 bug）。改为只在最外层 .xterm 铺一层玻璃，其余各层一律透明；
      // xterm 的直接父容器（插件哈希类 ._UE8Aa_screen，用 :has 避免硬编码 hash）也透明，避免边缘留白头。
      css += 'html:root .xterm,html:root .xterm-viewport,html:root .xterm-scrollable-element,html:root .xterm-screen,html:root .xterm-rows,html:root .xterm-helpers,html:root .xterm-selection,html:root .xterm-decoration-container{background-color:transparent!important;}';
      css += 'html:root :has(>.xterm){background-color:transparent!important;}';
      css += `html:root .xterm{background-color:${glassBg}!important;}`;
      // 新会话按钮内部的文字容器会继承同一背景色，叠成多层近似实心 → 子元素一律透明
      css += 'html:root button[class*="newSession"] *{background-color:transparent!important;}';
      // 深色主题下这些按钮铺 30% 深色底，压在深色壁纸上像一块黑块 → 换成淡淡的白色玻璃
      css += 'html:root body[data-ds-dark-theme] button[class*="newSession"],html:root body[data-ds-dark-theme] button[class*="entry"]{background-color:color-mix(in srgb,#fff 8%,transparent)!important;}';
      // 文件预览（宿主 sidebar-documentpreview）里两处「自带实白底」的宿主面：
      //   ① 代码块语言顶栏 bannerWrap 铺 var(--dsw-alias-bg-base)≈84% 白 → 顶部一条白带；
      //   ② 「加载更多」按钮铺 var(--dsw-alias-bg-layer-2)≈90% 白 → 底部一块白砖。
      // 都换成与其它宿主面一致的 30% 玻璃，壁纸才能真正透出来。
      // 用稳定锚点 data-document-preview / data-code-block-banner / data-textpreview-more，不碰哈希类。
      css += `html:root [data-document-preview] *:has(> [data-code-block-banner]){background-color:${glassBg}!important;}`;
      css += `html:root [data-document-preview] [data-textpreview-more]{background-color:${glassBg}!important;}`;
      // 思考块展开后的 sticky 表头：用户明确要求「去掉白色气泡、恢复默认样式」。
      // 这里是唯一一处给它去装饰（透明底 + 无描边/圆角/阴影/模糊），彻底不再有气泡或衬底。
      // 用 !important + html:root 覆盖宿主原生的 background:var(--dsw-alias-bg-base)
      // （壁纸主题下该 token 被改成≈84% 白，不显式透明就会留一条白带）。
      css += 'html:root [data-expanded] [data-disclosure-header]{background:transparent!important;border:none!important;border-radius:0!important;box-shadow:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;}';
      // 分析过程（思考/推理块 + 工具调用行）在壁纸玻璃主题下是 13px 次级灰、且无底衬，直接压在壁纸视频上几乎看不清。
      // 用户要求：不要把每个小块各自打一块模糊补丁（一块一块），而要「折叠/展开整段分析轨迹」铺一整块连续磨砂底衬。
      // 做法：JS 按「连续的非消息节点（thinking + 工具调用/状态行）」分组，按 union rect 在列容器里绝对定位一块面板；
      // 文字对比度复用侧栏守卫的 label token（见 renderAnalysisPanels）。
      if (ANALYSIS_READABILITY_ENABLED) {
        css += `html:root .${NS}-apanel-col{isolation:isolate;}`;
        css += `html:root .${NS}-apanel{position:absolute;z-index:-1;pointer-events:none;border-radius:16px;background:color-mix(in srgb,${baseOpaque} 26%,transparent)!important;-webkit-backdrop-filter:blur(13px) saturate(1.06);backdrop-filter:blur(13px) saturate(1.06);}`;
      }
      // 分析轨迹里的文字提亮：思考/推理块 + 工具调用行原本是 13px 次级灰（≈#61666b），压在磨砂上仍发灰。
      // 用 --cx-an-strong（极性由侧栏守卫按壁纸明暗写死在 <html> 上：浅壁纸→深字、暗壁纸→浅字）强制覆盖，
      // 纯 CSS + !important，避免逐节点写 inline style 被 React 重渲染抹掉。
      if (ANALYSIS_READABILITY_ENABLED) {
        css += 'html:root [data-variant="think"],html:root [data-variant="think"] *,'
          + 'html:root [data-variant="reasoning"],html:root [data-variant="reasoning"] *,'
          + 'html:root [class*="callRow"],html:root [class*="callRow"] *{'
          + 'color:var(--cx-an-strong,#20242b)!important;}';
      }
      // 「所有实底表面统一玻璃化」总开关（默认开）：工具卡/代码块/文件卡等宿主原本铺实色近白
      // rgb(249,250,251)，在壁纸玻璃主题里就是一块块突兀白砖、完全不透壁纸。这里统一改成与聊天气泡
      // 完全同款的玻璃（同 alpha / blur / 白 .6 描边 / 顶部高光 / 圆角 14），卡内表头/横幅/代码体透明，
      // 只留一层玻璃，壁纸透出来且文字可读。选择器全部走稳定属性或语义类后缀，不硬编码 css-modules hash。
      // 气泡玻璃参数：轨迹视图与「8 类实底表面」共用（跟随用户气泡设置的 alpha / blur）
      const sgARaw = Number(readPref(PREF_KEYS.avatarBubbleAlpha, 52));
      const sgAlpha = Math.max(0, Math.min(100, isFinite(sgARaw) ? sgARaw : 52)) / 100;
      const sgBRaw = Number(readPref(PREF_KEYS.avatarBubbleBlur, 18));
      const sgBlur = Math.max(0, Math.min(60, isFinite(sgBRaw) ? sgBRaw : 18));
      const sgBg = 'rgba(255,255,255,' + sgAlpha + ')';
      const sgFx = '-webkit-backdrop-filter:blur(' + sgBlur + 'px) saturate(160%);backdrop-filter:blur(' + sgBlur + 'px) saturate(160%);';
      const sgShadow = 'box-shadow:0 6px 20px rgba(31,35,48,.10),inset 0 1px 0 rgba(255,255,255,.55);';
      // ── 轨迹（Trajectory）视图：与「上下文」同款气泡玻璃 ──
      // 注意：它**不**跟「玻璃表面」总开关走。那个开关管的是工具卡/代码块等 8 类实底表面；
      // 轨迹是视图级表面，和上下文面板一样，只要主题引擎在就始终玻璃，否则用户关掉卡片玻璃后
      // 轨迹会退化成一大块实白板（2026-11-18 用户实测反馈）。
      // 宿主轨迹视图整块铺 var(--dsw-alias-bg-layer-*)≈90% 实白（外框/工具栏/绘图/表格/搜索各一层），
      // 在壁纸主题下就是一大块白板、与上下文页的磨砂玻璃割裂。这里把外框做成同款玻璃
      // （同 alpha / blur / 白 .6 描边 / 圆角 14 / 顶部高光 + 柔和投影），内部自带底色的表面一律透明，
      // 只留最外一层玻璃；模糊放在 ::before 上，避免元素本身成为内部 position:fixed 后代的包含块。
      // 用稳定锚点 [data-slot="conversation.view"] + 语义类后缀，不硬编码 css-modules hash。
      const TRAJ_SEL = '[data-slot="conversation.view"] > [data-conversation-composer-overlay]';
      const TRAJ_ROOT = 'html:root ' + TRAJ_SEL;
      const TRAJ_INNER = ['[class*="_plot"]', '[class*="_split"]', '[class*="_table"]',
        '[class*="_historyLoadButton"]', '[class*="_search"]', '[class$="_root"]']
        .map((s) => TRAJ_ROOT + ' ' + s).join(',');
      css += TRAJ_ROOT + '{position:relative;isolation:isolate;background:transparent!important;'
        + 'border:1px solid rgba(255,255,255,.6)!important;border-radius:14px!important;' + sgShadow + '}'
        + TRAJ_ROOT + '::before{content:"";position:absolute;inset:0;z-index:-1;border-radius:14px;'
        + 'background:' + sgBg + ';' + sgFx + 'pointer-events:none;}'
        + TRAJ_INNER + '{background-color:transparent!important;}';
      // 深色主题：深色玻璃。选择器必须用不含 html:root 前缀的 TRAJ_SEL，
      // 否则会拼出 `html:root body[...] html:root [...]` 这种非法选择器导致整条规则失效。
      css += 'html:root body[data-ds-dark-theme] ' + TRAJ_SEL + '{'
        + 'border-color:rgba(255,255,255,.14)!important;'
        + 'box-shadow:0 6px 20px rgba(0,0,0,.4),inset 0 1px 0 rgba(255,255,255,.08)!important;}'
        + 'html:root body[data-ds-dark-theme] ' + TRAJ_SEL + '::before{'
        + 'background:rgba(40,42,52,' + sgAlpha + ')!important;}';
      // 「所有实底表面统一玻璃化」总开关（默认开）：工具卡/代码块/文件卡等宿主原本铺实色近白
      // rgb(249,250,251)，在壁纸玻璃主题里就是一块块突兀白砖、完全不透壁纸。这里统一改成与聊天气泡
      // 完全同款的玻璃（同 alpha / blur / 白 .6 描边 / 顶部高光 / 圆角 14），卡内表头/横幅/代码体透明，
      // 只留一层玻璃，壁纸透出来且文字可读。选择器全部走稳定属性或语义类后缀，不硬编码 css-modules hash。
      if (readBoolPref(PREF_KEYS.glassSurfaces, true)) {
        const SG_SURF = [
          '[data-changed-files]',
          '[data-slot="tool.call.toolview"] [class*="diffBody"]',
          '[class*="readBody"]',
          '[class*="ioCard"]',
          '[data-inspect]',
          '[data-code-wrap]',
          '[data-context-injection-body]',
          '[class*="image_13jw0"]'
        ];
        css += SG_SURF.map((s) => 'html:root ' + s).join(',')
          + '{background:' + sgBg + '!important;border:1px solid rgba(255,255,255,.6)!important;border-radius:14px!important;'
          + sgShadow + sgFx + '}';
        // 卡内实白表头 / 语言横幅 / 代码体一律透明，保证整张卡是同一块玻璃
        css += SG_SURF.map((s) => 'html:root ' + s + ' [class*="header"]').join(',') + ','
          + SG_SURF.map((s) => 'html:root ' + s + ' [class*="banner"]').join(',') + ','
          + SG_SURF.map((s) => 'html:root ' + s + ' [class*="plain_"]').join(',')
          + '{background:transparent!important;}';
        // 深色主题：深色半透明玻璃 + 弱高光，同样透出壁纸
        css += SG_SURF.map((s) => 'html:root body[data-ds-dark-theme] ' + s).join(',')
          + '{background:rgba(40,42,52,' + sgAlpha + ')!important;border-color:rgba(255,255,255,.12)!important;'
          + 'box-shadow:0 6px 20px rgba(0,0,0,.4),inset 0 1px 0 rgba(255,255,255,.08)!important;}';
      }
        // （思考展开表头原来的「气泡同款玻璃」已删除：统一由上方 applyThemeBackgroundNow 里那条
        //   透明化规则接管，用户要的就是去掉白色气泡，不再铺任何衬底。）
      // 页面级顶栏用 ::before 画实心底（插件页/统计页等），清成透明
      css += 'html:root [class*="pageBar"]::before{background-color:transparent!important;}';
      // 输入框内部滚动区/工具行自带不透明底色（纸质质感下尤其明显），
      // 会与 0.3 透明的卡片外壳割裂 → 一并透明，让整张卡片是同一块玻璃。
      css += 'html:root [data-slot="conversation.composer"] [class*="_scroll"],html:root [data-slot="conversation.composer"] [class*="_row"],html:root [data-slot="conversation.composer"] [contenteditable="true"]{background-color:transparent!important;}';
      // 侧栏与主区都透出同一张壁纸时容易「融为一体」，补一条和输入框同款的分割线
      css += 'html:root [data-slot="sidebar"]{border-right:1px solid rgba(0,0,0,.14)!important;}'
        + 'html:root body[data-ds-dark-theme] [data-slot="sidebar"]{border-right-color:rgba(255,255,255,.14)!important;}';
      // 输入框底部那张「渐隐到实色」的坐垫：默认改成渐隐到半透明，壁纸不被截断。
      css += 'html:root [class*="composerSeat"]{background-image:none!important;}';
      // 「遮挡输入框下方」开启时，在输入框下方空隙铺一层与输入卡同材质的玻璃（fx=none 时也由本层负责）
      css += themeMaskCss(readThemeFx());
      // 输入框光标跟随正文色（玻璃卡片上更醒目），背景层也带一份，保证 fx=none 时也生效
      css += THEME_CARET_CSS;
      // 侧栏底部淡出遮罩官方渐变到实色 #f9fafb → 头像上方一条白带；随壁纸改半透明淡出
      css += 'html:root [data-slot="sidebar"] [class$="_fade"]{background-image:none!important;}';
      // 发行版套餐底色：浅/深两份规则，body[data-ds-dark-theme] 切换零 JS（dark 规则特异性更高）
      if (distroHit) {
        css += `html:root #${THEME_BG_LAYER_ID}{background:${distroHit.bg.light}!important;}`
          + `html:root body[data-ds-dark-theme] #${THEME_BG_LAYER_ID}{background:${distroHit.bg.dark}!important;}`;
      }
      // fx=clear（通透材质）时玻璃化由本层管（可见度调和 + 轻模糊）；fx 开启时 fx 层的玻璃已覆盖
      if (readThemeFx() === 'clear') {
        const mix = 30; // 面板玻璃不透明度固定，与「可见度」解耦（可见度只调壁纸浓淡）
        css += `${THEME_FX_SURFACES}{background:color-mix(in srgb,var(--dsw-alias-bg-base,#16161a) ${mix}%,transparent)!important;}`;
        // 容器（侧栏/输入卡）模糊改由 ::before 承担，避免破坏内部 fixed 弹层定位；弹窗类叶子层直接加
        css += themeContainerGlassCss('blur(10px)', 'blur(10px)');
        css += `${THEME_FX_POPUP}{backdrop-filter:blur(10px)!important;-webkit-backdrop-filter:blur(10px)!important;}`;
        // 插件自有表面（胶囊/自绘浮层）同样铺玻璃，避免只在宿主表面有玻璃、插件面还是实底
        css += `${THEME_PLUGIN_GLASS_SELS}{background:color-mix(in srgb,var(--dsw-alias-bg-base,#16161a) ${mix}%,transparent)!important;backdrop-filter:blur(10px)!important;-webkit-backdrop-filter:blur(10px)!important;}`;
        // fx=clear 时也不再给思考表头补背景模糊：用户要求彻底去掉气泡/衬底（见上方统一透明化那条）
      }
      // ── 三方插件通用自动适配 ──────────────────────────────────────────────
      // 绝大多数三方插件（webseek / annotate / config-manager / composer-tray / railist /
      // rail-zero …）的界面底色都派生自宿主这几个「表面 token」（bg-layer-1/2、bg-overlay），
      // 它们自己并不硬编码颜色。把宿主表面 token 统一改成「主题底色 + 高透明度」的玻璃色，
      // 任何基于这些 token 画背景的插件就会自动跟着壁纸透出来，无需逐个插件单独适配；
      // 只改表面色 token、不碰文字/图标/边框 token，保证文字对比度不受影响。
      // 透明度分深浅：浅色 底84%/卡片90%/浮层94%（保可读）；深色 底50%/卡片58%/浮层78%（更透玻璃）。
      // 关键增强：把 bg-base 本身也换成半透明玻璃——很多插件（如 dsh-annotate 的 .dsa-col）
      // 直接拿 bg-base 当面板底色，只改 layer-1/2/overlay 救不到它们；改 bg-base 才能一次性
      // 把所有「用宿主底色画整块面板」的插件带成玻璃。底色一律用当前主题的不透明原值 baseOpaque
      // 派生（不用 var(bg-base)，否则会自引用、且深浅切换会串色）。
      // 深色主题：玻璃更透（用户反馈 84% 在深色壁纸上像多盖一层黑，而侧栏仅 ~25%）；
      // 浅色主题维持高不透明，保证深色字在亮壁纸上的对比度。浅色选择器加 :not([data-ds-dark-theme])
      // 避免深浅切换瞬间用错底色闪白；切换由 bgVeilObserver 重跑本函数按当前主题重算。
      const _fxNow = readThemeFx();
      const _dkNow = document.body.hasAttribute('data-ds-dark-theme');
      if (_fxNow === 'solid') {
        // 「默认实底」：把表面 token 全部锁回宿主不透明原值 baseOpaque，撤掉所有玻璃模糊/半透明。
        // 注意：真实侧栏/主区表面是走 token（--dsw-alias-bg-base / --dsw-specific-sidebar-fill 等）
        // 派生的，宿主 [data-slot="sidebar"] 只是 0 尺寸占位 → 必须改 token 才能真正变实底。
        const _tokSelS = _dkNow ? 'html:root body[data-ds-dark-theme]' : 'html:root body:not([data-ds-dark-theme])';
        css += _tokSelS + '{'
          + `--dsw-alias-bg-base:${baseOpaque}!important;`
          + `--dsw-alias-bg-layer-1:${baseOpaque}!important;`
          + `--dsw-alias-bg-layer-2:${baseOpaque}!important;`
          + `--dsw-alias-bg-overlay:${baseOpaque}!important;`
          + `--dsw-specific-sidebar-fill:${baseOpaque}!important;}`;
        css += `${THEME_FX_SURFACES}{background:${baseOpaque}!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;}`
          + `${THEME_PLUGIN_GLASS_SELS}{background:${baseOpaque}!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;}`
          + `${THEME_FX_POPUP}{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;}`;
        // 宿主真实侧栏是 CSS Modules 哈希类（如 hHd-Xa_root），自身底色带 ~24% alpha、不跟 token 走，
        // 只锁 token 仍会透出壁纸 → 按本文件既有惯例用语义段 [class*="sidebarCol"] 直接铺不透明底。
        css += `html:root [class*="sidebarCol"]{background-color:${baseOpaque}!important;}`
          + `html:root .${NS}-tabbar,html:root .${NS}-tabbar-host{background-color:${baseOpaque}!important;}`;
      } else {
      const _dk = _dkNow;
      const _baseA = _dk ? 50 : 84;
      const _layerA = _dk ? 58 : 90;
      const _overlayA = _dk ? 78 : 94;
      const _tokSel = _dk ? 'html:root body[data-ds-dark-theme]' : 'html:root body:not([data-ds-dark-theme])';
      css += _tokSel + '{'
        + `--dsw-alias-bg-base:color-mix(in srgb,${baseOpaque} ${_baseA}%,transparent)!important;`
        + `--dsw-alias-bg-layer-1:color-mix(in srgb,${baseOpaque} ${_layerA}%,transparent)!important;`
        + `--dsw-alias-bg-layer-2:color-mix(in srgb,${baseOpaque} ${_layerA}%,transparent)!important;`
        + `--dsw-alias-bg-overlay:color-mix(in srgb,${baseOpaque} ${_overlayA}%,transparent)!important;`
        + '--dsw-specific-sidebar-fill:transparent!important;}';
      }
      // ── 三方浮层可读性守卫 ────────────────────────────────────────────────
      // 能力面板的输入区弹层（.skp-composer-pop）自挂 role="dialog"：一方面会被 THEME_FX_SURFACES 的
      // 30% 玻璃底覆盖（30% × bg-base 50% ≈ 15% 不透明），另一方面它的正文色是 label-dimmed
      // （深色主题 #43454a 暗灰）——半透明深底 + 暗灰小字压在亮壁纸上几乎不可读。
      // 这里给它铺一版与原生菜单同源的实色玻璃底、并把正文提升到 label-secondary，兼顾壁纸观感与小字清晰。
      css += 'html:root [role="dialog"].skp-composer-pop{'
        + 'background:var(--dsw-specific-menu,rgba(40,42,48,.72))!important;'
        + 'backdrop-filter:blur(18px) saturate(1.3)!important;'
        + '-webkit-backdrop-filter:blur(18px) saturate(1.3)!important;'
        + 'border-color:var(--dsw-alias-border-l1,rgba(127,127,127,.16))!important;'
        + 'box-shadow:var(--dsw-elevation-prominent,0 10px 32px rgba(0,0,0,.28))!important;}'
        + 'html:root [role="dialog"].skp-composer-pop .skp-composer-empty,'
        + 'html:root [role="dialog"].skp-composer-pop .skp-composer-empty code,'
        + 'html:root [role="dialog"].skp-composer-pop .skp-composer-search::placeholder{'
        + 'color:var(--dsw-alias-label-secondary,#cfd3d6)!important;}';
      // ── 能力面板（能力中心 → 能力面板）大弹框 ─────────────────────────────
      // 它的根 section.skp-panel 底色派生自 --skp-surface = --dsw-alias-bg-layer-1，而这个 token
      // 在该插件 portal 的主题上下文里解析成近透明（浅色主题实测 #fff 6%）→ 整个页面的壁纸/hero
      // 文字从面板底下透出来，正文糊成一片。给它铺与原生菜单/输入弹层同源的玻璃底（--dsw-specific-menu，
      // 自带主题自适配），并加背景模糊，兼顾壁纸观感与正文可读。内层 .skp-modal 同理（同 --skp-surface）。
      // ⑤⑥ 修复：backdrop-filter 若加在 .skp-popover/.skp-panel/.skp-modal 元素本身，会让它成为内部
      // position:fixed 后代的包含块——MCP「添加服务器」弹框的 fixed 遮罩被收进面板、stdio 传输下拉
      // .skp-dd-pop 被 .skp-modal{overflow:auto} 裁掉 → 下拉点了没反应。按主题容器一贯写法，把玻璃模糊
      // 挪到 ::before 伪元素（元素本身只留 position/isolation），既保留玻璃观感又不制造包含块。
      css += 'html:root .skp-popover,html:root section.skp-panel,html:root .skp-modal{'
        + 'background:transparent!important;'
        + 'backdrop-filter:none!important;-webkit-backdrop-filter:none!important;}'
        + 'html:root .skp-popover{isolation:isolate;}'
        + 'html:root section.skp-panel{position:relative;isolation:isolate;}'
        + 'html:root .skp-modal{position:relative;isolation:isolate;}'
        + 'html:root .skp-popover::before,html:root section.skp-panel::before,html:root .skp-modal::before{'
        + 'content:"";position:absolute;inset:0;z-index:-1;border-radius:inherit;'
        + 'background:var(--dsw-specific-menu,rgba(40,42,48,.72));'
        + 'backdrop-filter:blur(20px) saturate(1.3);-webkit-backdrop-filter:blur(20px) saturate(1.3);'
        + 'pointer-events:none;}'
        // ① 滚动条：插件给 .skp-list/.skp-detail/.skp-modal/.skp-dd-pop 写死了 scrollbar-width:thin +
        // scrollbar-color，禁用了宿主统一的 ::-webkit-scrollbar 美化 → 变成常驻灰细条、不跟主题。
        // 只命中插件自身类，把这两项交还 auto，让宿主 pretty 滚动条接管（默认隐藏、滚动浮现）。
        + 'html:root .skp-list,html:root .skp-detail,html:root .skp-modal,html:root .skp-dd-pop,html:root .skp-composer-body,html:root .skp-import-list{'
        + 'scrollbar-width:auto!important;scrollbar-color:auto!important;}'
        // ③ 间距压缩：只命中插件自身类，压扁列表行内边距/行距，省高度。
        + 'html:root .skp-panel .skp-row{gap:2px!important;padding:6px 12px!important;}'
        + 'html:root .skp-panel .skp-list{padding:6px!important;}'
        + 'html:root .skp-panel .skp-list li+li{margin-top:0!important;}';
      // ── 消息底部操作条对比度守卫：壁纸模式下 muted 灰(#81858c)叠在彩色壁纸上对比太低看不清 → 向 label-primary 提深/提亮 ──
      // 注意：span 必须排除 [role="tooltip"] 及其后代。宿主气泡结构为
      //   span[role="tooltip"](bg=--dsw-alias-tooltip-bg, color=--dsw-alias-tooltip-label) > span.label
      // 且整棵气泡就挂在 [class*="_actions"] 里；若笼统命中 span 会把气泡底/字一起染成 label-primary，
      // 变成深字压深底看不清。排除后气泡完全沿用宿主自己的 tooltip 两个 token，天然跟随任意明暗/自定义主题。
      css += 'html:root [data-slot="conversation.chat.node"] [class*="_actions"],'
        + 'html:root [data-slot="conversation.chat.node"] [class*="_actions"] button,'
        + 'html:root [data-slot="conversation.chat.node"] [class*="_actions"] [role="button"],'
        + 'html:root [data-slot="conversation.chat.node"] [class*="_actions"] span:not([role="tooltip"]):not([role="tooltip"] *){'
        + 'color:color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 72%,transparent)!important;}'
        + 'html:root body[data-ds-dark-theme] [data-slot="conversation.chat.node"] [class*="_actions"],'
        + 'html:root body[data-ds-dark-theme] [data-slot="conversation.chat.node"] [class*="_actions"] button,'
        + 'html:root body[data-ds-dark-theme] [data-slot="conversation.chat.node"] [class*="_actions"] [role="button"],'
        + 'html:root body[data-ds-dark-theme] [data-slot="conversation.chat.node"] [class*="_actions"] span:not([role="tooltip"]):not([role="tooltip"] *){'
        + 'color:color-mix(in srgb,var(--dsw-alias-label-primary,#f9fafb) 82%,transparent)!important;}';
      // ── 侧栏本地对比度守卫（方案 D）：深/浅卡片切换 + 动态保底不透明度 + 兜底文字描边 ──
      // 选择器带 [data-cx-side] 一级属性，特异性高于上面的「>div 透明化」，确保底色能压回去。
      // 注意：这里不再给侧栏本体加 backdrop-filter（否则会让侧栏成为内部 fixed 弹层的包含块）——
      // 侧栏玻璃模糊统一由 themeContainerGlassCss 的 ::before 承担。
      css += 'html:root [data-slot="sidebar"][data-cx-side]>div:first-child{'
        + 'background:color-mix(in srgb,var(--cx-side-base,#0b0b0d) calc(var(--cx-side-alpha,0.2) * 100%),transparent)!important;}';
      css += 'html:root [data-slot="sidebar"][data-cx-side="dark"]>div:first-child{color-scheme:dark;'
        + 'text-shadow:0 1px 2px rgba(0,0,0,.5),0 0 1px rgba(0,0,0,.45);}';
      css += 'html:root [data-slot="sidebar"][data-cx-side="light"]>div:first-child{'
        + 'text-shadow:none;}';
      // 「工作区」类分区小标题：深卡用高亮浅字、浅卡用纯黑、都去发光，解决小字发灰看不清
      css += 'html:root [data-slot="sidebar"][data-cx-side="light"] [class*="_sectionLabel"]{'
        + 'color:#0a0a0b!important;text-shadow:none!important;opacity:1!important;}';
      css += 'html:root [data-slot="sidebar"][data-cx-side="dark"] [class*="_sectionLabel"]{'
        + 'color:rgba(245,243,239,.92)!important;text-shadow:none!important;opacity:1!important;}';
      // 底部「展开其余 N 个会话」按钮：小字+浅灰太虚，浅卡压深、深卡提亮并加一点字重
      css += 'html:root [data-slot="sidebar"][data-cx-side="light"] [class*="sessionOverflowButton"]{'
        + 'color:#2f343a!important;font-weight:500!important;text-shadow:none!important;}';
      css += 'html:root [data-slot="sidebar"][data-cx-side="dark"] [class*="sessionOverflowButton"]{'
        + 'color:rgba(245,243,239,.9)!important;font-weight:500!important;text-shadow:none!important;}';
      // 深色侧栏里新会话/入口按钮原本铺 30% 白玻璃 → 压在深底上会成灰块、浅字发糊，改淡白
      css += 'html:root [data-slot="sidebar"][data-cx-side="dark"] button[class*="newSession"],'
        + 'html:root [data-slot="sidebar"][data-cx-side="dark"] button[class*="entry"]{'
        + 'background-color:color-mix(in srgb,#fff 12%,transparent)!important;}';
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = THEME_BG_STYLE_ID;
        document.head.append(styleEl);
      }
      if (styleEl.textContent !== css) styleEl.textContent = css;
      ensureSidebarContrastResize();
      try { applySidebarContrast(); } catch (e) { /* ignore */ }
      try { ensureComposerDockTracking(); } catch (e) { /* ignore */ }
      try { ensureAnalysisPanelObserver(); } catch (e) { /* ignore */ }
      try { scheduleAnalysisPanels(); } catch (e) { /* ignore */ }
    }
    function removeThemeBackground() {
      document.getElementById(THEME_BG_LAYER_ID)?.remove();
      document.getElementById(THEME_BG_STYLE_ID)?.remove();
      document.getElementById(THEME_BG_VEIL_ID)?.remove();
      if (bgVeilObserver) { try { bgVeilObserver.disconnect(); } catch (e) { /* 忽略 */ } bgVeilObserver = null; }
      try { removeLiveDom(); } catch (e) { /* ignore */ }
      bgVeilContext = null;
      try { clearSidebarContrast(); } catch (e) { /* ignore */ }
      try { document.querySelectorAll(`.${ANALYSIS_PANEL_CLASS}`).forEach((n) => n.remove()); } catch (e) { /* ignore */ }
      try { scheduleAnalysisPanels(); } catch (e) { /* ignore */ }
    }

    /** 按当前 pref 应用/撤销主题色层：先撤旧层再叠新层；关闭或脏值时只撤不放。
     *  static 阶走 overrideTokens；accent 系 alias 走自持 !important 覆盖层（官方 accent
     *  层把它们写死在 body inline，普通 var() 覆盖会被压住，见 THEME_ALIAS_OVERRIDE_KEYS 注）。 */
    function applyThemeColorNow(changedKey) {
      const service = themeState.service;
      if (!service || typeof service.overrideTokens !== 'function') return;
      // 无 key（初始应用/外部调用）或主题相关 key 才重应用；无关 pref 写入跳过
      if (changedKey && changedKey !== PREF_KEYS.themeEnabled && changedKey !== PREF_KEYS.themeColor
        && changedKey !== PREF_KEYS.themeColorEnabled) return;
      if (!readBoolPref(PREF_KEYS.themeColorEnabled, true)) {
        if (themeState.disposer) {
          try { themeState.disposer(); } catch { /* no-op */ }
          themeState.disposer = null;
        }
        applyThemeOverrideStyle(null);
        return;
      }
      if (themeState.disposer) {
        try { themeState.disposer(); } catch { /* 官方层已不在时 no-op */ }
        themeState.disposer = null;
      }
      const tokens = themeTokensFor(readPref(PREF_KEYS.themeColor, 'violet'));
      if (!tokens) { applyThemeOverrideStyle(null); return; }
      try {
        themeState.disposer = service.overrideTokens(THEME_SOURCE, tokens);
      } catch (e) {
        console.warn(LOG, 'theme override failed:', e?.message ?? e);
      }
      // alias 的 !important 覆盖层与 overrideTokens 并行：开→写，关→remove
      applyThemeOverrideStyle(themeOverrideCss(tokens));
    }

    /* ===== 我的消息用主题色背景（独立开关，默认开） =====
     * 我发出的消息气泡（data-message-bubble）底色换成主题主色；文字用官方
     * 「主色上文字」token —— 浅色模式白字压深色、深色模式深字压浅色，两边都清晰，
     * 与宿主主按钮同款配色，不另造对比度算法。开关与主题色总开关解耦，可单独关掉。 */
    const THEME_BUBBLE_STYLE_ID = `${NS}-theme-bubble`;
    function themeBubbleCss() {
      return '[data-message-bubble]{background:var(--dsw-alias-button-primary-fill)!important;'
        + 'color:var(--dsw-alias-label-primary-foreground)!important;}'
        // 气泡里若有「引用回复」块（markdown blockquote，颜色默认取 business-primary=主题色，
        // 与气泡底色同色会看不见），统一改成气泡前景色 + 下划线，做成超链接那种可辨识的样子。
        + '[data-message-bubble] [class*="_quote_"]{color:var(--dsw-alias-label-primary-foreground)!important;}'
        + '[data-message-bubble] [class*="_quote_"] [class*="_source_"]{text-decoration:underline;text-underline-offset:2px;text-decoration-thickness:1px;}';
    }
    function applyThemeBubbleStyle(css) {
      let el = document.getElementById(THEME_BUBBLE_STYLE_ID);
      if (!css) { if (el) el.remove(); return; }
      if (!el) {
        el = document.createElement('style');
        el.id = THEME_BUBBLE_STYLE_ID;
        document.head.append(el);
      }
      if (el.textContent !== css) el.textContent = css;
    }
    function applyThemeBubbleNow(changedKey) {
      if (changedKey && changedKey !== PREF_KEYS.themeEnabled && changedKey !== PREF_KEYS.themeBubbleBg) return;
      applyThemeBubbleStyle(readBoolPref(PREF_KEYS.themeBubbleBg, true) ? themeBubbleCss() : null);
    }

    /* ===== 微信式消息头像（方案B：圆形头像 + 双方气泡 + 小尾巴） =====
     * 给我发出的消息和助手正文各挂一个圆形头像（我在右、鲸鱼在左）。
     * 只给「可见且非空」的助手 markdown 打标记，避免空块/工具块冒头像；
     * 用 MutationObserver 跟随流式新消息补标记。头像走 CSS 伪元素，可自定义。 */
    const WECHAT_AVATAR_STYLE_ID = `${NS}-wechat-avatar`;
    const WECHAT_MD_CLS = `${NS}-md-bubble`;
    const WECHAT_USER_CLS = `${NS}-user-bubble`;
    const WECHAT_USER_STACK_CLS = `${NS}-user-stack`;
    // 官方鲸鱼 logo（去 class、填深色）→ base64 data URI，作默认对方头像
    const WHALE_SVG_DATAURI = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIzNCIgaGVpZ2h0PSIyNS4wMTU1NDQwNDE0NTA3NzciIHZpZXdCb3g9IjAgMCAyMy4xNiAxNy4wNCIgZmlsbD0ibm9uZSIgYXJpYS1oaWRkZW49InRydWUiPjxwYXRoIGQ9Ik0yMi45MTY4IDEuNDMwMThDMjIuNjcxMyAxLjMxMDE4IDIyLjU2NTggMS41MzkxOCAyMi40MjIzIDEuNjU1MTlDMjIuMzczMyAxLjY5MjY5IDIyLjMzMTggMS43NDE2OSAyMi4yOTAzIDEuNzg2NjlDMjEuOTMxNyAyLjE2OTcgMjEuNTEyNyAyLjQyMTIxIDIwLjk2NTcgMi4zOTEyMUMyMC4xNjU3IDIuMzQ2MjEgMTkuNDgyNyAyLjU5NzcxIDE4Ljg3ODcgMy4yMDk3M0MxOC43NTAyIDIuNDU1MjEgMTguMzIzNiAyLjAwNDcgMTcuNjc0NiAxLjcxNTY5QzE3LjMzNTEgMS41NjU2OCAxNi45OTE2IDEuNDE1MTggMTYuNzUzNiAxLjA4ODY3QzE2LjU4NzYgMC44NTYxNjMgMTYuNTQyMSAwLjU5NzE1NSAxNi40NTkxIDAuMzQxNjQ3QzE2LjQwNjEgMC4xODc2NDMgMTYuMzUzNiAwLjAzMDEzODIgMTYuMTc2MSAwLjAwMzYzNzM5QzE1Ljk4MzYgLTAuMDI2MzYzNSAxNS45MDgxIDAuMTM1MTQxIDE1LjgzMjYgMC4yNzAxNDVDMTUuNTMwNiAwLjgyMjE2MiAxNS40MTM2IDEuNDMwMTggMTUuNDI1MSAyLjA0NjJDMTUuNDUxNiAzLjQzMTc0IDE2LjAzNjYgNC41MzUyNyAxNy4xOTkxIDUuMzIwM0MxNy4zMzExIDUuNDEwMyAxNy4zNjUxIDUuNTAwMyAxNy4zMjM2IDUuNjMxODFDMTcuMjQ0MSA1LjkwMjMxIDE3LjE1MDEgNi4xNjQ4MiAxNy4wNjcxIDYuNDM1MzNDMTcuMDE0MSA2LjYwNzg0IDE2LjkzNTEgNi42NDU4NCAxNi43NTAxIDYuNTcwMzNDMTYuMTEyMSA2LjMwMzgzIDE1LjU2MTEgNS45MDkzMSAxNS4wNzQgNS40MzI4QzE0LjI0NzUgNC42MzMyOCAxMy41IDMuNzUwNzUgMTIuNTY4IDMuMDU5NzNDMTIuMzQ5IDIuODk4MjIgMTIuMTMgMi43NDgyMiAxMS45MDM0IDIuNjA1MjJDMTAuOTUyNCAxLjY4MTY5IDEyLjAyOCAwLjkyMzE2NSAxMi4yNzcgMC44MzMxNjJDMTIuNTM3NSAwLjczOTE1OSAxMi4zNjc1IDAuNDE2MTUgMTEuNTI1OSAwLjQyMDE1QzEwLjY4NDQgMC40MjM2NSA5LjkxNDM5IDAuNzA1NjU4IDguOTMyODYgMS4wODExN0M4Ljc4OTM1IDEuMTM3NjcgOC42MzgzNSAxLjE3ODY3IDguNDgzODQgMS4yMTI2N0M3LjU5MzMyIDEuMDQzNjcgNi42NjgyOSAxLjAwNjE3IDUuNzAyMjYgMS4xMTUxN0MzLjg4MzIxIDEuMzE3NjggMi40MzAxNiAyLjE3NzcgMS4zNjIxMyAzLjY0NTc1QzAuMDc5MDkyOCA1LjQxMDMgLTAuMjIyOTE2IDcuNDE1MzYgMC4xNDY1OTUgOS41MDY0MkMwLjUzNTEwNiAxMS43MTA1IDEuNjYwMTQgMTMuNTM1IDMuMzg4NjkgMTQuOTYxNkM1LjE4MTI1IDE2LjQ0MDYgNy4yNDU4MSAxNy4xNjU3IDkuNjAxMzggMTcuMDI2NkMxMS4wMzE5IDE2Ljk0NDEgMTIuNjI0NSAxNi43NTI2IDE0LjQyMSAxNS4yMzIxQzE0Ljg3NCAxNS40NTc2IDE1LjM0OTYgMTUuNTQ3NiAxNi4xMzgxIDE1LjYxNTFDMTYuNzQ1NiAxNS42NzE2IDE3LjMzMDYgMTUuNTg1MSAxNy43ODM2IDE1LjQ5MTFDMTguNDkzMSAxNS4zNDExIDE4LjQ0NDEgMTQuNjg0MSAxOC4xODc2IDE0LjU2MzZDMTYuMTA4MSAxMy41OTUgMTYuNTY0NiAxMy45ODkxIDE2LjE0OTYgMTMuNjdDMTcuMjA2MSAxMi40MiAxOC44MjAyIDEwLjE5NzkgMTkuMzE4MiA3LjE3MjM1QzE5LjM2NzIgNi44MzgzNCAxOS40Mjk3IDYuMzY3ODMgMTkuNDIyMiA2LjA5NzMyQzE5LjQxODIgNS45MzIzMSAxOS40NTYyIDUuODY4MzEgMTkuNjQ0NyA1Ljg0OTMxQzIwLjE2NTcgNS43ODkzMSAyMC42NzEyIDUuNjQ2ODEgMjEuMTM1NyA1LjM5MTNDMjIuNDgzMyA0LjY1NTI4IDIzLjAyNjggMy40NDYyNCAyMy4xNTQ4IDEuOTk3MkMyMy4xNzM4IDEuNzc1NjkgMjMuMTUwOCAxLjU0NjY4IDIyLjkxNjggMS40MzAxOFpNMTEuMTc0OSAxNC40NzM2QzkuMTU5MzYgMTIuODg5IDguMTgxODQgMTIuMzY3NSA3Ljc3ODMyIDEyLjM5QzcuNDAwODEgMTIuNDEyNSA3LjQ2ODgxIDEyLjg0NDUgNy41NTE4MiAxMy4xMjZDNy42Mzg4MiAxMy40MDQgNy43NTE4MiAxMy41OTU1IDcuOTEwMzMgMTMuODM5NkM4LjAxOTgzIDE0LjAwMTEgOC4wOTUzMyAxNC4yNDExIDcuODAwODMgMTQuNDIxNkM3LjE1MTgxIDE0LjgyMzEgNi4wMjMyNyAxNC4yODY2IDUuOTcwMjcgMTQuMjYwMUM0LjY1NjczIDEzLjQ4NjUgMy41NTg3IDEyLjQ2NTUgMi43ODQ2NyAxMS4wNjlDMi4wMzcxNSA5LjcyNDkzIDEuNjAzMTQgOC4yODI4OSAxLjUzMTY0IDYuNzQzODRDMS41MTI2NCA2LjM3MjMzIDEuNjIyMTQgNi4yNDA4MiAxLjk5MjE1IDYuMTczMzJDMi40NzkxNiA2LjA4MzMyIDIuOTgxMTggNi4wNjQzMiAzLjQ2NzY5IDYuMTM1ODJDNS41MjQ3NiA2LjQzNjMzIDcuMjc1ODEgNy4zNTU4NiA4Ljc0Mzg1IDguODEyOUM5LjU4MTg4IDkuNjQyNDMgMTAuMjE1OSAxMC42MzQgMTAuODY4OSAxMS42MDI1QzExLjU2MzQgMTIuNjMxIDEyLjMxMDUgMTMuNjExIDEzLjI2MiAxNC40MTQ2QzEzLjU5OCAxNC42OTYxIDEzLjg2NiAxNC45MTAxIDE0LjEyMjUgMTUuMDY4MUMxMy4zNDkgMTUuMTU0NiAxMi4wNTggMTUuMTczMSAxMS4xNzQ5IDE0LjQ3NDZMMTEuMTc0OSAxNC40NzM2Wk0xMi4xNDEgOC4yNTk4OEMxMi4xNDEgOC4wOTQ4OCAxMi4yNzMgNy45NjMzOCAxMi40MzkgNy45NjMzOEMxMi40NzY1IDcuOTYzMzggMTIuNTEwNSA3Ljk3MDg4IDEyLjU0MSA3Ljk4MTg4QzEyLjU4MjUgNy45OTY4OCAxMi42MjA1IDguMDE5MzggMTIuNjUwNSA4LjA1MzM4QzEyLjcwMzUgOC4xMDU4OCAxMi43MzM1IDguMTgwODggMTIuNzMzNSA4LjI1OTg4QzEyLjczMzUgOC40MjQ4OSAxMi42MDE1IDguNTU2MzkgMTIuNDM1NSA4LjU1NjM5QzEyLjI2OTUgOC41NTYzOSAxMi4xNDEgOC40MjQ4OSAxMi4xNDEgOC4yNTk4OFpNMTUuMTQxNSA5Ljc5ODkzQzE0Ljk0OSA5Ljg3NzkzIDE0Ljc1NjUgOS45NDU0NCAxNC41NzE1IDkuOTUyOTRDMTQuMjg0NSA5Ljk2Nzk0IDEzLjk3MTUgOS44NTE0MyAxMy44MDE1IDkuNzA4OTNDMTMuNTM3NSA5LjQ4NzQyIDEzLjM0ODUgOS4zNjM0MiAxMy4yNjk1IDguOTc2OTFDMTMuMjM1NSA4LjgxMTkgMTMuMjU0NSA4LjU1NjM5IDEzLjI4NDUgOC40MDk4OUMxMy4zNTI1IDguMDk0MzggMTMuMjc3IDcuODkxODcgMTMuMDU0NSA3LjcwNzg3QzEyLjg3MzUgNy41NTc4NiAxMi42NDMgNy41MTYzNiAxMi4zOSA3LjUxNjM2QzEyLjI5NTUgNy41MTYzNiAxMi4yMDkgNy40NzQ4NiAxMi4xNDQ1IDcuNDQxMzZDMTIuMDM5IDcuMzg4ODYgMTEuOTUxOSA3LjI1NzM1IDEyLjAzNSA3LjA5NTg1QzEyLjA2MTUgNy4wNDMzNSAxMi4xOSA2LjkxNTg0IDEyLjIyIDYuODkzMzRDMTIuNTYzNSA2LjY5Nzg0IDEyLjk1OTUgNi43NjE4NCAxMy4zMjYgNi45MDgzNEMxMy42NjU1IDcuMDQ3MzUgMTMuOTIyNSA3LjMwMjM2IDE0LjI5MiA3LjY2Mjg3QzE0LjY2OTUgOC4wOTgzOCAxNC43Mzc1IDguMjE4MzggMTQuOTUyNSA4LjU0NTM5QzE1LjEyMjUgOC44MDA5IDE1LjI3NyA5LjA2MzQxIDE1LjM4MzEgOS4zNjM5MkMxNS40NDcxIDkuNTUxNDIgMTUuMzY0MSA5LjcwNDkzIDE1LjE0MTUgOS43OTg5M1oiIGZpbGw9IiMxMTEzMTgiPjwvcGF0aD48L3N2Zz4=';
    function accountAvatarSrc() {
      try {
        const img = document.querySelector('img[src*="/user-avatar/"]');
        return (img && img.src) || '';
      } catch { return ''; }
    }
    function wechatAvatarCss(meSrc, peerSrc) {
      const me = meSrc ? 'url("' + meSrc + '")' : 'none';
      const peer = 'url("' + (peerSrc || WHALE_SVG_DATAURI) + '")';
      // 玻璃气泡的透明度(0-100%)与模糊(px)可从设置调节；默认即目前效果（52% / 18px）。
      const aRaw = Number(readPref(PREF_KEYS.avatarBubbleAlpha, 52));
      const alpha = Math.max(0, Math.min(100, isFinite(aRaw) ? aRaw : 52)) / 100;
      const bRaw = Number(readPref(PREF_KEYS.avatarBubbleBlur, 18));
      const blur = Math.max(0, Math.min(60, isFinite(bRaw) ? bRaw : 18));
      const tailA = Math.min(1, alpha + 0.1);
      // 我方（右侧）气泡也做玻璃质感：主题色半透明 + 背景模糊。透明度沿用同一滑杆，
      // 但保底更实一点（+20，60~95%），确保白字在浅背景上仍清晰可读。
      const themeBubbleOn = readBoolPref(PREF_KEYS.themeBubbleBg, true);
      const uaPct = Math.max(60, Math.min(95, Math.round(alpha * 100) + 20));
      // 左右气泡的玻璃质感各自独立开关（默认都开）；关闭后回落到实色气泡。
      const glassLeft = readBoolPref(PREF_KEYS.avatarGlassLeft, true);
      const glassRight = readBoolPref(PREF_KEYS.avatarGlassRight, true);
      // 助手气泡按开关在「玻璃」与「实色（宿主默认气泡色）」之间切换。
      const mdBg = glassLeft ? ('rgba(255,255,255,' + alpha + ')') : 'var(--dsw-specific-bubble,#f0f0f5)';
      const mdFx = glassLeft ? ('-webkit-backdrop-filter:blur(' + blur + 'px) saturate(160%);backdrop-filter:blur(' + blur + 'px) saturate(160%);') : '';
      const mdBorder = glassLeft ? 'border:1px solid rgba(255,255,255,.6);' : 'border:1px solid transparent;';
      const mdShadow = glassLeft ? 'box-shadow:0 6px 20px rgba(31,35,48,.10),inset 0 1px 0 rgba(255,255,255,.55);' : '';
      const mdTail = glassLeft ? ('rgba(255,255,255,' + tailA + ')') : 'var(--dsw-specific-bubble,#f0f0f5)';
      // 头像放在「消息列内部」的 46px 侧槽里（我方右侧、助手左侧），
      // 不越出滚动容器，避免窄窗口被裁切；头像 30px，留 16px 间隙不压气泡。
      return ''
        // 统一给「消息列」左右各留 46px 侧槽：所有内容行（正文气泡、工具行、文件卡、系统提示、回显卡…）
        // 都收进同一条内侧轨道，头像画在侧槽里。这样任何一块都不会再「单独伸到最左/最右」。
        + '.EvIC1a_column{box-sizing:border-box;padding-left:46px;padding-right:46px;}'
        // 只把「presented 文件卡」这类会占满整列的非气泡块收进气泡最大宽度；工具行/思考块等保持原宽。
        // 用后缀选择器避开哈希前缀。
        + '.EvIC1a_column [class$="_presented"]{max-width:var(--dsh-cockpit-bubble-max,78%);box-sizing:border-box;min-width:0;}'
        // 「呈现文件卡」(presented 文件卡) 也跟随气泡主题做成玻璃质感：宿主默认是实色近白 rgb(250,250,250)，
        // 摆在玻璃气泡旁很突兀。用稳定 data 属性定位（不受 CSS Module 哈希变化影响），套用助手气泡同款玻璃背景/模糊/描边/高光。
        + (glassLeft ? (
          '[data-presented-files-row] [data-presented-file]{'
          + 'background:' + mdBg + ';'
          + mdFx
          + 'border:1px solid rgba(255,255,255,.6);'
          + mdShadow
          + 'border-radius:14px;}'
          // 文件图标底座在玻璃上略微收淡，避免一块死白
          + '[data-presented-files-row] [data-presented-file] [class*="fileIcon"]{background:rgba(255,255,255,.35);border-color:rgba(255,255,255,.5);}'
          // 深色主题：深色半透明玻璃 + 弱高光，透出身后的壁纸
          + 'body[data-ds-dark-theme] [data-presented-files-row] [data-presented-file]{background:rgba(40,42,52,' + alpha + ');border-color:rgba(255,255,255,.12);'
          + 'box-shadow:0 6px 20px rgba(0,0,0,.4),inset 0 1px 0 rgba(255,255,255,.08);}'
          + 'body[data-ds-dark-theme] [data-presented-files-row] [data-presented-file] [class*="fileIcon"]{background:rgba(255,255,255,.06);border-color:rgba(255,255,255,.1);}'
        ) : '')
        + '.' + WECHAT_USER_STACK_CLS + '{margin-right:0;max-width:var(--dsh-cockpit-bubble-max,78%);display:flex;flex-direction:column;align-items:flex-end;min-width:0;}'
        + '.' + WECHAT_USER_STACK_CLS + ' img{max-width:100%;height:auto;display:block;}'
        + '.' + WECHAT_USER_CLS + '{position:relative;box-sizing:border-box;max-width:var(--dsh-cockpit-bubble-max,78%);overflow-wrap:anywhere;word-break:break-word;}'
        + '.' + WECHAT_USER_CLS + '::before{content:"";position:absolute;right:-46px;top:2px;width:30px;height:30px;'
        + 'border-radius:50%;background-color:#e7e7ee;background-image:' + me + ';background-size:cover;'
        + 'background-position:center;background-repeat:no-repeat;box-shadow:0 1px 3px rgba(0,0,0,.16);z-index:2;}'
        + '.' + WECHAT_USER_CLS + '::after{content:"";position:absolute;right:-6px;top:11px;width:0;height:0;'
        + 'border-top:5px solid transparent;border-bottom:5px solid transparent;'
        + 'border-left:6px solid var(--dsw-alias-button-primary-fill,#7c3aed);}'
        // 我方气泡玻璃质感（仅当「我的消息用主题色」开启时）：主题色半透明 + 背景模糊 + 顶部高光边。
        // 用 [data-message-bubble].类名 提高特异性压过 themeBubbleCss 的实色 !important。
        + (themeBubbleOn && glassRight ? (
          '[data-message-bubble].' + WECHAT_USER_CLS + '{'
          + 'background:var(--dsw-alias-button-primary-fill,#7c3aed);'
          + 'background:color-mix(in srgb, var(--dsw-alias-button-primary-fill,#7c3aed) ' + uaPct + '%, transparent)!important;'
          + '-webkit-backdrop-filter:blur(' + blur + 'px) saturate(160%);backdrop-filter:blur(' + blur + 'px) saturate(160%);'
          + 'border:1px solid rgba(255,255,255,.35);'
          + 'box-shadow:0 6px 20px rgba(31,35,48,.12),inset 0 1px 0 rgba(255,255,255,.3);'
          + 'text-shadow:0 1px 2px rgba(0,0,0,.28);}'
          + '[data-message-bubble].' + WECHAT_USER_CLS + '::after{border-left-color:color-mix(in srgb, var(--dsw-alias-button-primary-fill,#7c3aed) ' + uaPct + '%, transparent);}'
          + 'body[data-ds-dark-theme] [data-message-bubble].' + WECHAT_USER_CLS + '{text-shadow:none;}'
        ) : '')
        // 助手（左侧）气泡：玻璃质感——半透明 + 背景模糊，透出身后的壁纸/主题底色，融入背景。
        // 关闭「左侧气泡玻璃」开关时回落到宿主默认实色气泡（var(--dsw-specific-bubble)）。
        + '.' + WECHAT_MD_CLS + '{position:relative;margin-left:0;'
        + 'background:' + mdBg + ';'
        + mdFx
        + mdBorder
        + mdShadow
        + 'padding:10px 14px;border-radius:14px;box-sizing:border-box;width:fit-content;max-width:var(--dsh-cockpit-bubble-max,78%);overflow-wrap:anywhere;word-break:break-word;}'
        + '.' + WECHAT_MD_CLS + ' img{max-width:100%;height:auto;}'
        // genui（dsh-ui 围栏）卡片不能吃 fit-content：卡片内部是 flex+min-width:0 链，
        // fit-content 会退化成 min-content（中文按单字折行 → 卡片塌成一条竖缝，只剩一字宽）。
        // 含 genui 围栏的气泡改成按气泡最大宽度铺开（auto + max-width 上限），卡片即恢复正常宽度。
        + '.' + WECHAT_MD_CLS + ':has(.genui-dom-fence){width:auto;}'
        // 表格收进气泡：宿主的 _tableScroll 表格是 width:max-content，≥4 列时（md-table-wide）在窄气泡里会
        // 横向撑爆，滚动条也伸到气泡外。这里把滚动容器钉成气泡内容宽、超宽在气泡内部横向滚动。
        // 注意 padding-bottom 必须钉 0：宿主默认给了 padding-bottom:var(--dsh-scrollbar-width)（预留滚动条占位）、
        // 且 :hover 时改 0；我们让滚动条常显（overflow-x:auto），若保留默认 padding 会造成「悬停瞬间少 10px、文字上下跳」。
        + '.' + WECHAT_MD_CLS + ' :where([class*="tableScroll"]){'
        + 'width:100% !important;max-width:100% !important;min-width:0;box-sizing:border-box;'
        + 'margin-left:0 !important;margin-right:0 !important;padding-left:0 !important;padding-bottom:0 !important;overflow-x:auto !important;}'
        + '.' + WECHAT_MD_CLS + ' :where([class*="tableScroll"]) table{max-width:none;}'
        + '.' + WECHAT_MD_CLS + '::before{content:"";position:absolute;left:-46px;top:2px;width:30px;height:30px;'
        + 'border-radius:50%;background-color:#fff;background-image:' + peer + ';background-size:20px 20px;'
        + 'background-position:center;background-repeat:no-repeat;box-shadow:0 1px 3px rgba(0,0,0,.16);z-index:2;}'
        + '.' + WECHAT_MD_CLS + '::after{content:"";position:absolute;left:-6px;top:11px;width:0;height:0;'
        + 'border-top:5px solid transparent;border-bottom:5px solid transparent;'
        + 'border-right:6px solid ' + mdTail + ';}'
        // 深色主题下的玻璃气泡：深色半透明，同样透出背后壁纸（仅玻璃开启时）
        + (glassLeft ? ('body[data-ds-dark-theme] .' + WECHAT_MD_CLS + '{background:rgba(40,42,52,' + alpha + ');border-color:rgba(255,255,255,.12);'
          + 'box-shadow:0 6px 20px rgba(0,0,0,.4),inset 0 1px 0 rgba(255,255,255,.08);}'
          + 'body[data-ds-dark-theme] .' + WECHAT_MD_CLS + '::after{border-right-color:rgba(40,42,52,' + tailA + ');}') : '')
        // 「提问回显卡」（AskUserQuestion 问答记录）默认靠右+用户气泡皮，观感像飞出去；改成靠左、当普通块。
        + '[data-question-reply]{align-items:flex-start !important;}'
        + '[data-question-reply]>div:first-child{margin-left:0;max-width:var(--dsh-cockpit-bubble-max,78%) !important;}'
        // 「提问回显卡」的外层气泡也套用与助手气泡一致的玻璃气泡皮（只改容器外观，不动内部问答排版）。
        // 结构稳定：row[data-question-reply] > bubbleWidth > bubble，用属性选择器+结构定位，跨版本更稳。
        + '[data-question-reply] > div:first-child > div:first-child{background:' + mdBg + ';' + mdFx + mdBorder + mdShadow + 'border-radius:14px;}'
        + (glassLeft ? ('body[data-ds-dark-theme] [data-question-reply] > div:first-child > div:first-child{background:rgba(40,42,52,' + alpha + ');border-color:rgba(255,255,255,.12);'
          + 'box-shadow:0 6px 20px rgba(0,0,0,.4),inset 0 1px 0 rgba(255,255,255,.08);}') : '')
        // 「提问卡」（dsh 自带 AskUserQuestion 交互卡，容器带稳定的 data-question-key 属性）也跟随助手气泡的玻璃质感。
        // 只从本插件注入的样式表命中，不修改该插件源码；用属性选择器而非哈希类名，跨版本更稳。
        + '[data-question-key] > section{background:' + mdBg + ';' + mdFx + mdBorder + mdShadow + 'border-radius:14px;}'
        + (glassLeft ? ('body[data-ds-dark-theme] [data-question-key] > section{background:rgba(40,42,52,' + alpha + ');border-color:rgba(255,255,255,.12);'
          + 'box-shadow:0 6px 20px rgba(0,0,0,.4),inset 0 1px 0 rgba(255,255,255,.08);}') : '');
    }
    function applyWechatAvatarStyle(css) {
      let el = document.getElementById(WECHAT_AVATAR_STYLE_ID);
      if (!css) { if (el) el.remove(); return; }
      if (!el) { el = document.createElement('style'); el.id = WECHAT_AVATAR_STYLE_ID; document.head.append(el); }
      if (el.textContent !== css) el.textContent = css;
    }
    // 会话正文 markdown 的根类名由前端 CSS Modules 构建哈希生成（旧版 _markdown_rve47_5 → 新版 _markdown_13jw0_5），
    // 每次 DSH 前端重建哈希都会变，写死类名会随升级失效（导致助手左侧气泡不生效）。
    // 改为「哈希无关 + 兼容新旧版本」判定：
    //   1) 类名形如 _markdown_<hash>_<n>（MarkdownText 模块导出的 markdown 根类，新旧版本 hash 不同但前缀稳定）；
    //   2) 排除文件类型图标：它同时带同模块的 _icon_<hash>_<n> 类（如 _markdown_1wejo_28 是 .md 图标，不是正文），
    //      正文 markdown 根不会带 _icon_ 类。不依赖父级 _body 包裹，老版本结构也能命中。
    const WECHAT_MD_RE = /(?:^|\s)_markdown_[a-z0-9]+_\d+(?:\s|$)/;
    const WECHAT_FILE_ICON_RE = /(?:^|\s)_icon_[a-z0-9]+_\d+(?:\s|$)/;
    function isConversationMarkdown(el) {
      if (!el || el.nodeType !== 1) return false;
      const cls = el.className;
      if (typeof cls !== 'string' || !WECHAT_MD_RE.test(cls)) return false;
      if (WECHAT_FILE_ICON_RE.test(cls)) return false; // 文件类型图标（同带 _icon_ 类），非会话正文
      return true;
    }
    // 嵌套 markdown：插件在自己的围栏里再渲染一段 MarkdownText（如 dsh-markdown-fence），
    // 它的根节点也是 _markdown_<hash> 类，会被误当成「独立一条消息」再套一层气泡，
    // 导致「气泡里还有气泡 + 双头像 + 内层 padding 造成宽度缩进」。这类嵌套根不再单独上气泡。
    function isNestedConversationMarkdown(el) {
      try {
        const parent = el && el.parentElement;
        const outer = parent && parent.closest('[class*="_markdown_"]');
        return !!(outer && outer !== el && isConversationMarkdown(outer));
      } catch { return false; }
    }
    function markWechatTargets() {
      try {
        document.querySelectorAll('[class*="_markdown_"]').forEach((md) => {
          if (!isConversationMarkdown(md)) return;
          // 仅处理会话消息区里的 markdown：文件预览/侧栏等其他面板也用同一 markdown 组件，
          // 不加这个门禁会被误套成气泡卡片（右侧栏显示 md 变成卡片就是这个原因）。
          const inMsg = md.closest('[data-slot="conversation.chat.node"]');
          // 思考/推理块（[data-variant="think"]）不套气泡、不带头像：保持铺满会话宽度的原始样式。
          const inThink = md.closest('[data-variant="think"],[data-variant="reasoning"]');
          const on = !!inMsg && !inThink && !isNestedConversationMarkdown(md) && md.getClientRects().length > 0 && (md.innerText || '').trim().length > 0;
          md.classList.toggle(WECHAT_MD_CLS, on);
        });
        document.querySelectorAll('[data-message-bubble]').forEach((b) => {
          if (!b.closest('[data-slot="conversation.chat.node"]')) return;
          b.classList.add(WECHAT_USER_CLS);
          const stack = b.closest('[class*="userStack"]');
          if (stack) stack.classList.add(WECHAT_USER_STACK_CLS);
        });
      } catch { /* DOM 未就绪时忽略 */ }
    }
    let wechatObserver = null;
    let wechatObservedRoot = null;
    let wechatRaf = 0;
    let wechatResizeBound = false;
    function updateWechatBubbleMax() {
      try {
        const pct = readPref(PREF_KEYS.avatarMaxWidth, 'wide') === 'standard' ? 65 : 78;
        // 取「可见」消息列里最宽的一条，并扣掉两侧 46px 内边距，得到真正可用的内容宽度；
        // 避免命中隐藏列/旧列导致比例失真，也保证会话打开/缩放后即时重算。
        let areaW = 0;
        document.querySelectorAll('.EvIC1a_column').forEach((n) => {
          if (!n.getClientRects().length) return;
          const w = n.getBoundingClientRect().width;
          if (w <= 0) return;
          const cs = getComputedStyle(n);
          const pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
          const cw = w - pad;
          if (cw > areaW) areaW = cw;
        });
        if (!areaW) { const ur = document.querySelector('.Sixlwa_userRow'); areaW = ur ? ur.getBoundingClientRect().width : 742; }
        const maxPx = Math.max(160, Math.round((areaW || 742) * pct / 100));
        document.documentElement.style.setProperty('--dsh-cockpit-bubble-max', maxPx + 'px');
      } catch { /* noop */ }
    }
    function onWechatResize() { updateWechatBubbleMax(); }
    function startWechatObserver() {
      if (typeof MutationObserver === 'undefined') return;
      // 观察整页 body：宿主切换主题/会话时可能重建 .EvIC1a_root，若只盯旧节点，
      // 重建后的新消息就打不上气泡标记（表现为「切换主题后气泡效果丢失」）。
      const root = document.body;
      if (wechatObserver && wechatObservedRoot === root) return;
      if (wechatObserver) { try { wechatObserver.disconnect(); } catch { /* noop */ } wechatObserver = null; }
      // 关键：消息插入时，先在 MutationObserver 的微任务里「同步」给新节点打气泡标记
      // （微任务在本次绘制之前执行，所以消息一出现就已经是气泡，不会先原样再闪一下）；
      // 再用 rAF 做一次完整扫描（处理空块/思考块边界）并重算宽度，成本分摊到每帧。
      const markAdded = (node) => {
        if (!node || node.nodeType !== 1) return;
        const mds = [];
        if (node.matches && isConversationMarkdown(node)) mds.push(node);
        if (node.querySelectorAll) node.querySelectorAll('[class*="_markdown_"]').forEach((x) => { if (isConversationMarkdown(x)) mds.push(x); });
        mds.forEach((md) => {
          if (!md.closest('[data-slot="conversation.chat.node"]')) return; // 非会话区（文件预览等）不套气泡
          if (md.closest('[data-variant="think"],[data-variant="reasoning"]')) return;
          if (isNestedConversationMarkdown(md)) return; // 嵌套 markdown 不再套第二层气泡
          if ((md.textContent || '').trim()) md.classList.add(WECHAT_MD_CLS); // 空的先不加，避免空气泡
        });
        const bs = [];
        if (node.matches && node.matches('[data-message-bubble]')) bs.push(node);
        if (node.querySelectorAll) node.querySelectorAll('[data-message-bubble]').forEach((x) => bs.push(x));
        bs.forEach((b) => { if (!b.closest('[data-slot="conversation.chat.node"]')) return; b.classList.add(WECHAT_USER_CLS); const st = b.closest('[class*="userStack"]'); if (st) st.classList.add(WECHAT_USER_STACK_CLS); });
      };
      wechatObserver = new MutationObserver((muts) => {
        try { muts.forEach((mu) => mu.addedNodes.forEach(markAdded)); } catch { /* noop */ }
        if (wechatRaf) return;
        if (typeof requestAnimationFrame !== 'function') { markWechatTargets(); updateWechatBubbleMax(); return; }
        wechatRaf = requestAnimationFrame(() => {
          wechatRaf = 0;
          markWechatTargets();
          updateWechatBubbleMax();
        });
      });
      wechatObserver.observe(root, { childList: true, subtree: true, characterData: true });
      wechatObservedRoot = root;
      if (!wechatResizeBound) { try { window.addEventListener('resize', onWechatResize); wechatResizeBound = true; } catch { /* noop */ } }
    }
    function stopWechatObserver() {
      if (wechatObserver) { wechatObserver.disconnect(); wechatObserver = null; }
      wechatObservedRoot = null;
      if (wechatRaf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(wechatRaf);
      wechatRaf = 0;
      if (wechatResizeBound) { try { window.removeEventListener('resize', onWechatResize); } catch { /* noop */ } wechatResizeBound = false; }
    }
    function clearWechatTargets() {
      try {
        document.querySelectorAll('.' + WECHAT_MD_CLS).forEach((el) => el.classList.remove(WECHAT_MD_CLS));
        document.querySelectorAll('.' + WECHAT_USER_CLS).forEach((el) => el.classList.remove(WECHAT_USER_CLS));
        document.querySelectorAll('.' + WECHAT_USER_STACK_CLS).forEach((el) => el.classList.remove(WECHAT_USER_STACK_CLS));
      } catch { /* noop */ }
    }
    function applyWechatAvatarsNow(changedKey) {
      if (changedKey && changedKey !== PREF_KEYS.avatarWechat && changedKey !== PREF_KEYS.avatarMe && changedKey !== PREF_KEYS.avatarPeer && changedKey !== PREF_KEYS.avatarMaxWidth && changedKey !== PREF_KEYS.avatarBubbleAlpha && changedKey !== PREF_KEYS.avatarBubbleBlur && changedKey !== PREF_KEYS.avatarGlassLeft && changedKey !== PREF_KEYS.avatarGlassRight && changedKey !== PREF_KEYS.themeBubbleBg && changedKey !== PREF_KEYS.themeColor && changedKey !== PREF_KEYS.themeEnabled) return;
      const on = readBoolPref(PREF_KEYS.avatarWechat, true);
      if (!on) { stopWechatObserver(); applyWechatAvatarStyle(null); clearWechatTargets(); return; }
      const mePref = readPref(PREF_KEYS.avatarMe, '');
      const me = mePref || accountAvatarSrc();
      const peer = readPref(PREF_KEYS.avatarPeer, '') || WHALE_SVG_DATAURI;
      updateWechatBubbleMax();
      applyWechatAvatarStyle(wechatAvatarCss(me, peer));
      markWechatTargets();
      startWechatObserver();
      if (!mePref && !me) { setTimeout(() => { try { applyWechatAvatarsNow(); } catch { /* noop */ } }, 1500); }
    }

    // ---------- 全局滚动条美化（独立于微信头像，系统所有滚动容器生效） ----------
    // 宿主在 dsh-client-ui-theme 里已经用 --dsh-scrollbar-* 变量驱动全局 ::-webkit-scrollbar，
    // 这里不重画滚动条，只把这些变量覆盖成「细 10px、圆角、半透明、浅/深色各一套」，
    // 宿主自己的规则就会把所有滚动容器一起接管。带 !important + 通配后代，是为了压过
    // 代码块 / input 菜单等组件的局部变量声明，做到真正的「全系统」统一。
    //
    // 默认隐藏、滚动时再出现：滑块颜色默认给 transparent（只保留 10px 轨道占位，避免内容跳动），
    // 用一个全局捕获阶段的 scroll 监听把 `${NS}-scroll-active` 临时挂到正在滚动的容器上，
    // 该容器（及其后代）的滑块变量随之变回半透明色，停手 ~0.9s 后自动摘掉类，回到隐藏态。
    const PRETTY_SCROLLBAR_STYLE_ID = `${NS}-pretty-scrollbar`;
    const PRETTY_SCROLL_ACTIVE = `${NS}-scroll-active`;
    const PRETTY_SCROLL_HIDE_MS = 900;
    let prettyScrollBound = false;
    const prettyScrollTimers = typeof WeakMap === 'function' ? new WeakMap() : null;
    function prettyScrollbarCss() {
      const A = '.' + PRETTY_SCROLL_ACTIVE;
      return ''
        // 1) 默认（浅色）：细 10px 圆角，但滑块全透明 = 视觉隐藏
        + 'html,html body,html body *{'
        + '--dsh-scrollbar-width:10px !important;'
        + '--dsh-scrollbar-thumb-border:3px !important;'
        + '--dsh-scrollbar-track-margin:0px !important;'
        + '--dsh-scrollbar-thumb:transparent !important;'
        + '--dsh-scrollbar-thumb-hover:transparent !important;'
        + '}'
        // 2) 默认（深色）
        + 'html body[data-ds-dark-theme],html body[data-ds-dark-theme] *{'
        + '--dsh-scrollbar-thumb:transparent !important;'
        + '--dsh-scrollbar-thumb-hover:transparent !important;'
        + '}'
        // 3) 滚动中（浅色）：滑块浮现
        + 'html body ' + A + ',html body ' + A + ' *{'
        + '--dsh-scrollbar-thumb:rgba(120,120,135,.32) !important;'
        + '--dsh-scrollbar-thumb-hover:rgba(120,120,135,.6) !important;'
        + '}'
        // 文档级滚动时类挂在 <html>/<body> 上，这里单独兜住
        + 'html' + A + ',html' + A + ' *,body' + A + ',body' + A + ' *{'
        + '--dsh-scrollbar-thumb:rgba(120,120,135,.32) !important;'
        + '--dsh-scrollbar-thumb-hover:rgba(120,120,135,.6) !important;'
        + '}'
        // 4) 滚动中（深色），放在最后、特异性最高，压过上面的浅色
        + 'html body[data-ds-dark-theme] ' + A + ',html body[data-ds-dark-theme] ' + A + ' *{'
        + '--dsh-scrollbar-thumb:rgba(220,220,235,.26) !important;'
        + '--dsh-scrollbar-thumb-hover:rgba(220,220,235,.5) !important;'
        + '}'
        // 5) 横轴（x）滑块始终可见：变量方案分不了横竖，这里直接给 :horizontal 伪元素上色，
        //    压过上面的 transparent 默认值。纵向仍走「滚动才浮现」。
        + 'html::-webkit-scrollbar-thumb:horizontal,html body::-webkit-scrollbar-thumb:horizontal,html body *::-webkit-scrollbar-thumb:horizontal{'
        + 'background-color:rgba(120,120,135,.32) !important;'
        + '}'
        + 'html::-webkit-scrollbar-thumb:horizontal:hover,html body::-webkit-scrollbar-thumb:horizontal:hover,html body *::-webkit-scrollbar-thumb:horizontal:hover{'
        + 'background-color:rgba(120,120,135,.6) !important;'
        + '}'
        + 'html body[data-ds-dark-theme]::-webkit-scrollbar-thumb:horizontal,html body[data-ds-dark-theme] *::-webkit-scrollbar-thumb:horizontal{'
        + 'background-color:rgba(220,220,235,.26) !important;'
        + '}'
        + 'html body[data-ds-dark-theme]::-webkit-scrollbar-thumb:horizontal:hover,html body[data-ds-dark-theme] *::-webkit-scrollbar-thumb:horizontal:hover{'
        + 'background-color:rgba(220,220,235,.5) !important;'
        + '}'
        // 6) 三方弹层（能力面板等）不要画死滚动条，交还宿主统一 y 轴（兜底，独立于壁纸主题是否开启）
        + 'html:root .skp-list,html:root .skp-detail,html:root .skp-modal,html:root .skp-dd-pop,html:root .skp-composer-body,html:root .skp-import-list{scrollbar-width:auto !important;scrollbar-color:auto !important;}';
    }
    function prettyScrollElement(target) {
      if (!target) return null;
      if (target.nodeType === 9) return target.scrollingElement || target.documentElement || null;
      return target.nodeType === 1 ? target : null;
    }
    function showPrettyScrolling(target) {
      if (typeof document === 'undefined') return;
      const el = prettyScrollElement(target);
      if (!el) return;
      try { el.classList.add(PRETTY_SCROLL_ACTIVE); } catch { return; }
      if (!prettyScrollTimers) return;
      const prev = prettyScrollTimers.get(el);
      if (prev) { try { clearTimeout(prev); } catch { /* noop */ } }
      const timer = setTimeout(() => {
        prettyScrollTimers.delete(el);
        try { el.classList.remove(PRETTY_SCROLL_ACTIVE); } catch { /* noop */ }
      }, PRETTY_SCROLL_HIDE_MS);
      prettyScrollTimers.set(el, timer);
    }
    function onPrettyScroll(e) {
      // 文档级滚动时 target 是 document，给 <html> 和 <body> 都挂上，覆盖不同滚动实现
      if (e.target === document) {
        try { document.documentElement?.classList.add(PRETTY_SCROLL_ACTIVE); } catch { /* noop */ }
        try { document.body?.classList.add(PRETTY_SCROLL_ACTIVE); } catch { /* noop */ }
        showPrettyScrolling(document.documentElement);
      } else {
        showPrettyScrolling(e.target);
      }
    }
    function bindPrettyScroll() {
      if (prettyScrollBound || typeof document === 'undefined') return;
      try {
        document.addEventListener('scroll', onPrettyScroll, { capture: true, passive: true });
        prettyScrollBound = true;
      } catch { /* noop */ }
    }
    function unbindPrettyScroll() {
      if (prettyScrollBound) {
        try { document.removeEventListener('scroll', onPrettyScroll, { capture: true }); } catch { /* noop */ }
        prettyScrollBound = false;
      }
      try {
        document.querySelectorAll('.' + PRETTY_SCROLL_ACTIVE).forEach((n) => {
          try { n.classList.remove(PRETTY_SCROLL_ACTIVE); } catch { /* noop */ }
        });
      } catch { /* noop */ }
    }
    function syncPrettyScrollbar() {
      if (typeof document === 'undefined') return;
      let el = document.getElementById(PRETTY_SCROLLBAR_STYLE_ID);
      if (!readBoolPref(PREF_KEYS.prettyScrollbar, true)) {
        if (el) el.remove();
        unbindPrettyScroll();
        return;
      }
      if (!el) {
        el = document.createElement('style');
        el.id = PRETTY_SCROLLBAR_STYLE_ID;
        document.head.appendChild(el);
      }
      const css = prettyScrollbarCss();
      if (el.textContent !== css) el.textContent = css;
      bindPrettyScroll();
    }
    prefListeners.add(syncPrettyScrollbar);

    /** 主题默认值：总开关已移除，装好即用第一个主题色（紫）。
     *  只在从未选过颜色时写一次，之后完全尊重用户选择（换过色就不再覆盖）。 */
    let themeDefaultRan = false;
    function detectThemeOnce() {
      if (themeDefaultRan || typeof document === 'undefined') return;
      themeDefaultRan = true;
      try {
        if (!lsGetItem(PREF_KEYS.themeColor)) {
          lsSetItem(PREF_KEYS.themeColor, JSON.stringify('violet'));
        }
      } catch { /* 隐私模式：本轮由 readPref 的 fallback 提供默认值 */ }
    }

    /** 主题预设卡片：迷你界面预览（surface 底 + 标题/accent/正文三线）+ 下方色名。
     *  accent 线颜色用 CSS 变量成对注入（--pv-accent-l/d），深浅切换由
     *  body[data-ds-dark-theme] 选择器自动接管，无需 JS 监听 colorScheme。 */
    function ThemeCard({ p, active, label, onPick }) {
      return h('button', {
        type: 'button', className: `${NS}-theme-card`,
        style: { '--pv-accent-l': p.light, '--pv-accent-d': p.dark, '--card-accent': p.light },
        'data-active': active ? '1' : '0',
        'aria-label': label, title: label,
        onClick: onPick,
      },
        h('span', { className: `${NS}-theme-pv`, 'aria-hidden': 'true' },
          h('span', { className: `${NS}-theme-pv-line ${NS}-theme-pv-title` }),
          h('span', { className: `${NS}-theme-pv-line ${NS}-theme-pv-accent` }),
          h('span', { className: `${NS}-theme-pv-line ${NS}-theme-pv-body` }),
        ),
        h('span', { className: `${NS}-theme-card-label` }, label),
      );
    }

    /** 效果预览卡：卡内画真实材质小样（毛玻璃=真 backdrop-filter 糊彩晕、噪点=真贴图），
     *  选中 accent 描边。预览内容由 children 提供（fx/texture/背景预设共用框架）。 */
    function EffectCard({ active, label, onPick, children }) {
      return h('button', {
        type: 'button', className: `${NS}-theme-card ${NS}-fx-card`,
        'data-active': active ? '1' : '0',
        'aria-label': label, title: label,
        onClick: onPick,
      },
        h('span', { className: `${NS}-fx-pv`, 'aria-hidden': 'true' }, children),
        h('span', { className: `${NS}-theme-card-label` }, label),
      );
    }

    /** 设置页「主题」页签里的调色板。开关关闭时不渲染。 */
    function ThemeColorPicker({ hideToc = false, activeSection } = {}) {
      const enabled = true; // 总开关已移除：装好即启用（默认第一个主题色）
      const value = usePref(PREF_KEYS.themeColor, 'violet');
      const fxRaw = usePref(PREF_KEYS.themeEffect, 'clear');
      const fx = (fxRaw === 'solid' || fxRaw === 'frosted' || fxRaw === 'liquid' || fxRaw === 'clear')
        ? fxRaw : 'clear';
      const texture = usePref(PREF_KEYS.themeTexture, 'none');
      const glowPref = usePref(PREF_KEYS.themeGlow, 'off');
      // 兼容历史 boolean / 'glow'：统一成 soft 字符串模式
      const glowMode = glowPref === true || glowPref === 'glow' ? 'soft' : (!glowPref || glowPref === false ? 'off' : String(glowPref));
      const composerChip = usePref(PREF_KEYS.themeComposerChip, 'glass');
      const bgEnabled = usePref(PREF_KEYS.themeBgEnabled, false) && enabled;
      // 壁纸开关与预设主题开关互斥：开一边自动关另一边
      const enableBg = () => { writePref(PREF_KEYS.themeBgEnabled, true); writePref(PREF_KEYS.themePresetsEnabled, false); };
      const enablePresets = () => { writePref(PREF_KEYS.themePresetsEnabled, true); writePref(PREF_KEYS.themeBgEnabled, false); };
      const bgPreset = usePref(PREF_KEYS.themeBgPreset, 'aurora');
      const bgImage = usePref(PREF_KEYS.themeBgImage, '');
      // 历史列表存 IndexedDB（支持 20 张），经订阅缓存拿到；get() 已截断到上限
      const bgImages = useBgHistory();
      const liveImages = useLiveHistory();
      const liveId = usePref(PREF_KEYS.themeBgLiveId, '');
      const bgOpacity = usePref(PREF_KEYS.themeBgOpacity, 80);
      const bgBlur = usePref(PREF_KEYS.themeBgBlur, 10);
      const bgImageVeil = usePref(PREF_KEYS.themeBgImageVeil, true);
      const bgVideoVeil = usePref(PREF_KEYS.themeBgVideoVeil, false);
      const dotSpacing = usePref(PREF_KEYS.themeDotSpacing, 22);
      const dotOpacity = usePref(PREF_KEYS.themeDotOpacity, 10);
      const [draft, setDraft] = useState(() => themePresetHex(value) || '#7c3aed');
      // 点预设后 hex 输入框/预览块要跟着走：value 命中预设就同步 draft，
      // 否则预设已生效但自定义行仍钉在旧色上，看起来像「没切换」。
      // 自定义色（themePresetHex → null）不动 draft，避免打断正在输入的 hex。
      useEffect(() => {
        const hex = themePresetHex(value);
        if (hex) setDraft(hex);
      }, [value]);
      const valid = normalizeHex(draft);
      const accent = valid || themePresetHex(value) || '#4c8dff';
      // 效果卡预览彩晕：吃当前主题色，卡片里就能看到「毛玻璃糊住我的主题色」
      const fxHalo = { background: `radial-gradient(120% 130% at 18% 12%,color-mix(in srgb,${accent} 62%,transparent),transparent 62%),radial-gradient(110% 120% at 85% 90%,color-mix(in srgb,${accent} 38%,transparent),transparent 60%),var(--dsw-alias-bg-layer-1,#fff)` };
      // 缩略图分两组：静态壁纸在前，动态壁纸（动图+视频）在后。
      const liveVideos = (Array.isArray(liveImages) ? liveImages : []).filter((m) => m && m.kind === 'video');
      const liveAnims = (Array.isArray(liveImages) ? liveImages : []).filter((m) => m && m.kind !== 'video');
      const staticWall = Array.isArray(bgImages) ? bgImages : [];
      const renderStaticThumb = (src, i) => h('div', {
        key: 'st' + i,
        className: `${NS}-bg-thumb${bgPreset === 'custom' && bgImage === src ? ` ${NS}-bg-thumb-active` : ''}`,
      },
        h('button', {
          type: 'button', className: `${NS}-bg-thumb-pick`,
          title: t('theme.bg.useImage'), 'aria-label': `${t('theme.bg.useImage')} ${i + 1}`,
          style: { backgroundImage: `url("${src}")` },
          onClick: () => {
            writePref(PREF_KEYS.themeBgImage, src);
            writePref(PREF_KEYS.themeBgLiveId, '');
            writePref(PREF_KEYS.themeBgPreset, 'custom');
            enableBg();
          },
        }),
        h('button', {
          type: 'button', className: `${NS}-bg-thumb-del`,
          title: t('theme.bg.removeImage'), 'aria-label': `${t('theme.bg.removeImage')} ${i + 1}`,
          onClick: async () => {
            const next = (Array.isArray(bgImages) ? bgImages : []).filter((x) => x !== src);
            await bgHistoryStore.set(next);
            if (readPref(PREF_KEYS.themeBgImage, '') === src) {
              writePref(PREF_KEYS.themeBgImage, '');
              if (readPref(PREF_KEYS.themeBgPreset, 'aurora') === 'custom') writePref(PREF_KEYS.themeBgPreset, 'aurora');
            }
          },
        }, '\u00d7'),
      );
      const renderLiveThumb = (item, i) => h('div', {
        key: item.id,
        className: `${NS}-bg-thumb${bgPreset === 'custom' && liveId === item.id ? ` ${NS}-bg-thumb-active` : ''}`,
      },
        h('button', {
          type: 'button', className: `${NS}-bg-thumb-pick`,
          title: t('theme.bg.useImage'), 'aria-label': `${t('theme.bg.liveHistory')} ${i + 1}`,
          style: { backgroundImage: `url("${item.thumb}")` },
          onClick: () => {
            writePref(PREF_KEYS.themeBgImage, '');
            writePref(PREF_KEYS.themeBgLiveId, item.id);
            writePref(PREF_KEYS.themeBgPreset, 'custom');
            enableBg();
          },
        }),
        h('span', { className: `${NS}-bg-thumb-badge`, 'aria-hidden': 'true' }, '\u25b6'),
        h('button', {
          type: 'button', className: `${NS}-bg-thumb-del`,
          title: t('theme.bg.removeImage'), 'aria-label': `${t('theme.bg.removeImage')} ${i + 1}`,
          onClick: async () => {
            const next = liveStore.get().filter((m) => m && m.id !== item.id);
            await liveStore.set(next);
            try { await liveIdbDelete('blob:' + item.id); } catch { /* ignore */ }
            try { await remoteDeleteMedia(item.id); } catch { /* ignore */ }
            const u = liveUrlCache.get(item.id);
            if (u) { try { URL.revokeObjectURL(u); } catch { /* ignore */ } liveUrlCache.delete(item.id); }
            if (readPref(PREF_KEYS.themeBgLiveId, '') === item.id) {
              writePref(PREF_KEYS.themeBgLiveId, '');
              if (readPref(PREF_KEYS.themeBgPreset, 'aurora') === 'custom') writePref(PREF_KEYS.themeBgPreset, 'aurora');
            }
          },
        }, '\u00d7'),
      );
      const staticWallItems = staticWall.map((src, i) => renderStaticThumb(src, i));
      const dynamicItems = []
        .concat(liveAnims.map((item, i) => renderLiveThumb(item, i)))
        .concat(liveVideos.map((item, i) => renderLiveThumb(item, i)));
      // 主题页两栏：左侧分区目录（等高标签，点击切换），右侧只显示所选分区（不可滚动切换）
      const [activeSec, setActiveSec] = useState('presets');
      const secMeta = [];
      const themeSec = (key, labelKey, body) => {
        secMeta.push({ key, labelKey });
        return h('div', { key, className: `${NS}-theme-sec`, 'data-sec': key }, body);
      };
      // 壁纸上传：onlyKind='image' 只收静态图，'live' 只收动图/视频
      const runBgUpload = async (e, onlyKind) => {
        const files = Array.from((e.target.files) || []);
        e.target.value = '';
        if (!files.length) return;
        await bgHistoryStore.load();
        await liveStore.load();
        let history = bgHistoryStore.get().slice();
        let lastKind = null; // 'image' | 'live'
        let lastData = '';
        let lastLiveId = '';
        for (const file of files) {
          if (!isSupportedWallpaperFile(file)) continue;
          try {
            const cls = await classifyWallpaperFile(file);
            if (onlyKind && cls.kind !== onlyKind) continue;
            if (cls.kind === 'live') {
              const id = await addLiveWallpaper(file, cls);
              if (!id) continue;
              lastKind = 'live'; lastLiveId = id; lastData = '';
            } else {
              const data = await compressImageFile(file);
              if (!data) continue;
              lastKind = 'image'; lastData = data;
              history = [data].concat(history.filter((x) => x && x !== data));
            }
          } catch { /* 单张解码失败：跳过 */ }
        }
        if (lastKind === 'image' && lastData) {
          await bgHistoryStore.set(history);
          writePref(PREF_KEYS.themeBgImage, lastData);
          writePref(PREF_KEYS.themeBgLiveId, '');
        } else if (lastKind === 'live' && lastLiveId) {
          await bgHistoryStore.set(history);
          writePref(PREF_KEYS.themeBgImage, '');
          writePref(PREF_KEYS.themeBgLiveId, lastLiveId);
        } else {
          return;
        }
        writePref(PREF_KEYS.themeBgPreset, 'custom');
        enableBg();
      };
      const secEls = [
        themeSec('presets', 'tint.presets', [
          h(ToggleRow, {
            key: 'set-theme-color-enable',
            titleKey: 'theme.colorEnable.title',
            descKey: 'theme.colorEnable.desc',
            prefKey: PREF_KEYS.themeColorEnabled,
            fallback: true,
          }),
          h('div', { key: 'presets', className: `${NS}-theme-cards` },
            THEME_PRESETS.filter((p) => !p.distro).map((p) =>
              h(ThemeCard, {
                key: p.id, p,
                active: value === p.id, label: t(p.labelKey),
                onPick: () => {
                  writePref(PREF_KEYS.themeColor, p.id);
                  // 从发行版套餐切回普通色时，把发行版底色一并换回默认渐变，避免「橙壁纸配紫 accent」
                  if (typeof bgPreset === 'string' && bgPreset.startsWith('distro:')) {
                    writePref(PREF_KEYS.themeBgPreset, 'aurora');
                  }
                },
              })),
          ),
          h('div', { key: 'custom-label', className: `${NS}-tint-label` }, t('tint.custom')),
          h('div', { key: 'custom', className: `${NS}-tint-custom-row` },
            h('input', {
              type: 'color', className: `${NS}-tint-color-input`,
              value: valid || '#7c3aed', 'aria-label': t('tint.custom'),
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
            h('button', {
              type: 'button', className: `${NS}-tint-btn`, disabled: !valid,
              onClick: () => { writePref(PREF_KEYS.themeColor, valid); },
            }, t('tint.apply')),
          ),
        ]),
        themeSec('themePresets', 'theme.presets.title', [
          h(ToggleRow, {
            key: 'set-theme-presets-enable',
            titleKey: 'theme.presetsEnable.title',
            descKey: 'theme.presetsEnable.desc',
            prefKey: PREF_KEYS.themePresetsEnabled,
            fallback: false,
            onToggle: (next) => { writePref(PREF_KEYS.themePresetsEnabled, next); if (next) writePref(PREF_KEYS.themeBgEnabled, false); },
          }),
          h('div', { key: 'tp-brand-label', className: `${NS}-tint-label` }, t('theme.bg.brand.title')),
          h('div', { key: 'tp-brand-cards', className: `${NS}-theme-cards ${NS}-cols-3`, role: 'group', 'aria-label': t('theme.bg.brand.title') },
            THEME_PRESETS.filter((p) => p.distro).map((p) =>
              h(EffectCard, {
                key: p.id,
                active: bgPreset === `distro:${p.id}`,
                label: t(p.labelKey),
                onPick: () => {
                  writePref(PREF_KEYS.themeColor, p.id);
                  writePref(PREF_KEYS.themeBgPreset, `distro:${p.id}`);
                  enablePresets();
                },
              },
                h('span', { className: `${NS}-bg-pv ${NS}-distro-pv`, style: { background: p.bg.light } },
                  h('span', { className: `${NS}-distro-dot`, style: { background: p.light } }))),
            ),
          ),
          h('div', { key: 'tp-grad-label', className: `${NS}-tint-label` }, t('theme.bg.gradient.title')),
          h('div', { key: 'tp-grad-cards', className: `${NS}-theme-cards ${NS}-cols-3`, role: 'group', 'aria-label': t('theme.bg.gradient.title') },
            THEME_BG_PRESETS.map((p) =>
              h(EffectCard, {
                key: p.id, active: bgPreset === p.id, label: t(p.labelKey),
                onPick: () => { writePref(PREF_KEYS.themeBgPreset, p.id); enablePresets(); },
              },
                h('span', { className: `${NS}-bg-pv`, style: { background: `${p.css},var(--dsw-alias-bg-base,#16161a)` } }),
              ),
            ),
          ),
          h('div', { key: 'tp-dot-label', className: `${NS}-tint-label` }, t('theme.bg.dot.title')),
          h('div', { key: 'tp-dot-cards', className: `${NS}-theme-cards ${NS}-cols-3`, role: 'group', 'aria-label': t('theme.bg.dot.title') },
            THEME_DOT_PRESETS.map((p) =>
              h(EffectCard, {
                key: p.id, active: bgPreset === p.id, label: t(p.labelKey),
                onPick: () => { writePref(PREF_KEYS.themeBgPreset, p.id); enablePresets(); },
              },
                h('span', { className: `${NS}-bg-pv`, style: dotSwatchStyle(p.mode) }),
              ),
            ),
          ),
          h('div', { key: 'dot-spacing', className: `${NS}-bg-slider-row` },
            h('span', { className: `${NS}-bg-slider-label` }, t('theme.bg.dot.spacing')),
            h('input', {
              type: 'range', className: `${NS}-bg-slider`, min: 8, max: 48, step: 1,
              value: dotSpacing, 'aria-label': t('theme.bg.dot.spacing'),
              onChange: (e) => writePref(PREF_KEYS.themeDotSpacing, Number(e.target.value)),
            }),
            h('span', { className: `${NS}-bg-slider-val` }, `${dotSpacing}px`),
          ),
          h('div', { key: 'dot-opacity', className: `${NS}-bg-slider-row` },
            h('span', { className: `${NS}-bg-slider-label` }, t('theme.bg.dot.opacity')),
            h('input', {
              type: 'range', className: `${NS}-bg-slider`, min: 3, max: 40, step: 1,
              value: dotOpacity, 'aria-label': t('theme.bg.dot.opacity'),
              onChange: (e) => writePref(PREF_KEYS.themeDotOpacity, Number(e.target.value)),
            }),
            h('span', { className: `${NS}-bg-slider-val` }, `${dotOpacity}%`),
          ),
        ]),
        themeSec('fx', 'theme.fx.title', [
          h('div', { className: `${NS}-theme-cards ${NS}-fx-cards` },
            THEME_FX_OPTIONS.map((o) =>
              h(EffectCard, {
                key: o.id, active: fx === o.id, label: t(o.labelKey),
                onPick: () => writePref(PREF_KEYS.themeEffect, o.id),
              },
                o.id === 'solid'
                  ? h('span', { className: `${NS}-fx-pv-canvas` }, h('span', { className: `${NS}-fx-solid-block` }))
                  : o.id === 'clear'
                    ? h('span', { className: `${NS}-fx-pv-canvas` }, h('span', { className: `${NS}-fx-none-line` }))
                    : h('span', { className: `${NS}-fx-pv-canvas`, style: fxHalo },
                      h('span', { className: `${NS}-fx-glass${o.id === 'liquid' ? ` ${NS}-fx-glass-liquid` : ''}` },
                        h('span', { className: `${NS}-fx-glass-line` }))),
              )),
          ),
        ]),
        themeSec('texture', 'theme.texture.title', [
          h('div', { className: `${NS}-theme-cards ${NS}-fx-cards ${NS}-fx-cards-3` },
            THEME_TEXTURE_OPTIONS.map((o) =>
              h(EffectCard, {
                key: o.id, active: texture === o.id, label: t(o.labelKey),
                onPick: () => writePref(PREF_KEYS.themeTexture, o.id),
              },
                h('span', {
                  className: `${NS}-fx-pv-canvas${o.id !== 'none' ? ` ${NS}-tex-${o.id}` : ''}`,
                  style: o.id === 'grain'
                    ? { backgroundImage: THEME_GRAIN_URL_RAW, backgroundSize: '140px 140px' }
                    : o.id === 'paper'
                      ? { backgroundImage: `linear-gradient(rgba(246,241,231,.22),rgba(246,241,231,.22)),${THEME_GRAIN_URL_RAW}`, backgroundSize: 'auto,140px 140px' }
                      : o.id === 'sand'
                        ? { backgroundImage: THEME_SAND_URL_RAW, backgroundSize: '90px 90px' }
                        : o.id === 'dot'
                          ? { backgroundImage: 'radial-gradient(circle,rgba(0,0,0,.35) 1px,transparent 1.45px)', backgroundSize: `${dotSpacing}px ${dotSpacing}px` }
                          : undefined,
                },
                  o.id === 'none' ? h('span', { className: `${NS}-fx-none-line` }) : h('span', { className: `${NS}-tex-chip` })),
              )),
          ),
        ]),
        themeSec('glow', 'theme.glow.title', [
          h('div', { className: `${NS}-theme-cards ${NS}-fx-cards ${NS}-fx-cards-3` },
            THEME_GLOW_OPTIONS.map((o) =>
              h(EffectCard, {
                key: o.id, active: glowMode === o.id, label: t(o.labelKey),
                onPick: () => writePref(PREF_KEYS.themeGlow, o.id),
              },
                h('span', {
                  className: `${NS}-fx-pv-canvas${o.id !== 'off' ? ` ${NS}-glow-${o.id}` : ''}`,
                  style: { '--glow-c': accent },
                },
                  o.id !== 'off'
                    ? h('span', { className: `${NS}-tex-chip` })
                    : h('span', { className: `${NS}-fx-none-line` })),
              )),
          ),
        ]),
        themeSec('chip', 'theme.composerChip.title', [
          h('div', { className: `${NS}-theme-cards ${NS}-fx-cards` },
            THEME_COMPOSER_CHIP_OPTIONS.map((o) =>
              h(EffectCard, {
                key: o.id, active: composerChip === o.id, label: t(o.labelKey),
                onPick: () => writePref(PREF_KEYS.themeComposerChip, o.id),
              },
                h('span', { className: `${NS}-fx-pv-canvas` },
                  h('span', { className: `${NS}-cc-sample${o.id === 'clear' ? ` ${NS}-cc-sample-clear` : o.id === 'off' ? ` ${NS}-cc-sample-off` : ''}` })),
              )),
          ),
        ]),
        themeSec('bg', 'theme.wallpaper.title', [
          h('div', { key: 'bg-switch', className: `${NS}-set-row` },
            h('div', null,
              h('div', { className: `${NS}-set-row-title` }, t('theme.wallpaper.enable')),
              h('div', { className: `${NS}-set-row-desc` }, t('theme.wallpaper.desc')),
            ),
            h(Switch, {
              checked: bgEnabled,
              label: t('theme.wallpaper.enable'),
              onChange: (v) => { writePref(PREF_KEYS.themeBgEnabled, v); if (v) writePref(PREF_KEYS.themePresetsEnabled, false); },
            }),
          ),
          [
            h('div', { key: 'bg-st-label', className: `${NS}-bg-group-label` }, t('theme.bg.group.static')),
            h('div', { key: 'bg-st-note', className: `${NS}-bg-brand-note` }, t('theme.bg.static.note')),
            h('div', { key: 'bg-st-upload', className: `${NS}-bg-custom-row` },
              h('button', {
                type: 'button', className: `${NS}-tint-btn ${NS}-bg-upload`,
                onClick: () => {
                  const input = document.getElementById(`${NS}-bg-file-static`);
                  if (input) { input.value = ''; input.click(); }
                },
              }, t('theme.bg.static.upload')),
              h('input', {
                type: 'file', id: `${NS}-bg-file-static`, accept: 'image/jpeg,image/png,image/webp,image/bmp', multiple: true,
                style: { display: 'none' },
                onChange: (e) => runBgUpload(e, 'image'),
              }),
            ),
            ...(staticWallItems.length
              ? [h('div', { key: 'bg-st-thumbs', className: `${NS}-bg-thumbs`, role: 'group', 'aria-label': t('theme.bg.group.static') }, staticWallItems)]
              : []),
            h('div', { key: 'bg-st-veil', className: `${NS}-set-row` },
              h('div', null,
                h('div', { className: `${NS}-set-row-title` }, t('theme.bg.imageVeil.title')),
                h('div', { className: `${NS}-set-row-desc` }, t('theme.bg.imageVeil.desc')),
              ),
              h(Switch, {
                checked: bgImageVeil,
                label: t('theme.bg.imageVeil.title'),
                onChange: (v) => writePref(PREF_KEYS.themeBgImageVeil, v),
              }),
            ),
            h('div', { key: 'bg-opacity', className: `${NS}-bg-slider-row` },
              h('span', { className: `${NS}-bg-slider-label` }, t('theme.bg.opacity')),
              h('input', {
                type: 'range', className: `${NS}-bg-slider`, min: 20, max: 100, step: 1,
                value: bgOpacity, 'aria-label': t('theme.bg.opacity'),
                onChange: (e) => writePref(PREF_KEYS.themeBgOpacity, Number(e.target.value)),
              }),
              h('span', { className: `${NS}-bg-slider-val` }, `${bgOpacity}%`),
            ),
            h('div', { key: 'bg-blur', className: `${NS}-bg-slider-row` },
              h('span', { className: `${NS}-bg-slider-label` }, t('theme.bg.blur')),
              h('input', {
                type: 'range', className: `${NS}-bg-slider`, min: 0, max: 30, step: 1,
                value: bgBlur, 'aria-label': t('theme.bg.blur'),
                onChange: (e) => writePref(PREF_KEYS.themeBgBlur, Number(e.target.value)),
              }),
              h('span', { className: `${NS}-bg-slider-val` }, `${bgBlur}px`),
            ),
            h('div', { key: 'bg-dy-label', className: `${NS}-bg-group-label` }, t('theme.bg.group.dynamic')),
            h('div', { key: 'bg-dy-note', className: `${NS}-bg-brand-note` }, t('theme.bg.dynamic.note')),
            h('div', { key: 'bg-dy-upload', className: `${NS}-bg-custom-row` },
              h('button', {
                type: 'button', className: `${NS}-tint-btn ${NS}-bg-upload`,
                onClick: () => {
                  const input = document.getElementById(`${NS}-bg-file-live`);
                  if (input) { input.value = ''; input.click(); }
                },
              }, t('theme.bg.dynamic.upload')),
              h('input', {
                type: 'file', id: `${NS}-bg-file-live`, accept: 'image/gif,image/avif,image/apng,image/webp,video/mp4', multiple: true,
                style: { display: 'none' },
                onChange: (e) => runBgUpload(e, 'live'),
              }),
            ),
            ...(dynamicItems.length
              ? [h('div', { key: 'bg-dy-thumbs', className: `${NS}-bg-thumbs`, role: 'group', 'aria-label': t('theme.bg.group.dynamic') }, dynamicItems)]
              : []),
            h('div', { key: 'bg-dy-veil', className: `${NS}-set-row` },
              h('div', null,
                h('div', { className: `${NS}-set-row-title` }, t('theme.bg.videoVeil.title')),
                h('div', { className: `${NS}-set-row-desc` }, t('theme.bg.videoVeil.desc')),
              ),
              h(Switch, {
                checked: bgVideoVeil,
                label: t('theme.bg.videoVeil.title'),
                onChange: (v) => writePref(PREF_KEYS.themeBgVideoVeil, v),
              }),
            ),
          ],
        ]),
      ];
      const curSec = activeSection || activeSec;
      return h('div', { className: `${NS}-theme-palette${hideToc ? ` ${NS}-theme-embedded` : ''}` },
        hideToc ? null : h('div', { className: `${NS}-theme-toc`, role: 'tablist' }, secMeta.map((s) =>
          h('button', {
            key: s.key, type: 'button', 'data-toc': s.key, role: 'tab',
            className: `${NS}-theme-toc-item${activeSec === s.key ? ` ${NS}-theme-toc-item-active` : ''}`,
            'aria-selected': activeSec === s.key ? 'true' : 'false',
            onClick: () => setActiveSec(s.key),
          }, t(s.labelKey)))),
        h('div', { className: `${NS}-theme-content` }, secEls.filter((el) => el.key === curSec)),
      );
    }

    /** 头像上传：把图片居中裁成正方形并缩到 size，返回 dataURL（PNG）。 */
    function resizeAvatarToDataUrl(file, size) {
      return new Promise((resolve) => {
        try {
          const reader = new FileReader();
          reader.onload = () => {
            const img = new Image();
            img.onload = () => {
              try {
                const s = Math.min(img.width || size, img.height || size);
                const cv = document.createElement('canvas');
                cv.width = size; cv.height = size;
                const cx = cv.getContext('2d');
                cx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
                resolve(cv.toDataURL('image/png'));
              } catch { resolve(''); }
            };
            img.onerror = () => resolve('');
            img.src = String(reader.result || '');
          };
          reader.onerror = () => resolve('');
          reader.readAsDataURL(file);
        } catch { resolve(''); }
      });
    }

    const AVATAR_PV_STYLE = { width: '38px', height: '38px', borderRadius: '50%', flex: '0 0 38px', backgroundColor: '#e7e7ee', backgroundPosition: 'center', backgroundRepeat: 'no-repeat', backgroundSize: 'cover', boxShadow: '0 1px 3px rgba(0,0,0,.16)' };
    const AVATAR_BTN_STYLE = { fontSize: '12px', padding: '5px 10px', borderRadius: '8px', border: '1px solid var(--dsw-alias-border-1,rgba(120,120,120,.35))', background: 'transparent', color: 'inherit', cursor: 'pointer', lineHeight: '1.2' };

    function AvatarRow({ titleKey, descKey, prefKey, isPeer }) {
      const custom = usePref(prefKey, '');
      const inputRef = useRef(null);
      const src = custom || (isPeer ? WHALE_SVG_DATAURI : accountAvatarSrc());
      const pvStyle = Object.assign({}, AVATAR_PV_STYLE, {
        backgroundImage: src ? 'url("' + src + '")' : 'none',
        backgroundSize: isPeer ? '22px 22px' : 'cover',
        backgroundColor: isPeer ? '#ffffff' : '#e7e7ee',
      });
      const onFile = (e) => {
        const f = e.target.files && e.target.files[0];
        if (f) resizeAvatarToDataUrl(f, 128).then((u) => { if (u) writePref(prefKey, u); });
        e.target.value = '';
      };
      return h('div', { className: `${NS}-set-row` },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', minWidth: '0' } },
          h('span', { style: pvStyle, 'aria-hidden': 'true' }),
          h('div', { style: { minWidth: '0' } },
            h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
            h('div', { className: `${NS}-set-row-desc` }, t(descKey)),
          ),
        ),
        h('div', { style: { display: 'flex', gap: '8px', flexShrink: '0' } },
          h('input', { ref: inputRef, type: 'file', accept: 'image/*', style: { display: 'none' }, onChange: onFile }),
          h('button', { type: 'button', style: AVATAR_BTN_STYLE, onClick: () => { if (inputRef.current) inputRef.current.click(); } }, t('avatar.change')),
          custom ? h('button', { type: 'button', style: AVATAR_BTN_STYLE, onClick: () => writePref(prefKey, '') }, t('avatar.reset')) : null,
        ),
      );
    }

    function WidthRow() {
      const cur = usePref(PREF_KEYS.avatarMaxWidth, 'wide');
      const opt = (val, labelKey) => h('button', {
        type: 'button',
        onClick: () => writePref(PREF_KEYS.avatarMaxWidth, val),
        style: Object.assign({}, AVATAR_BTN_STYLE, cur === val ? {
          borderColor: 'var(--dsw-alias-button-primary-fill,#7c3aed)',
          color: 'var(--dsw-alias-button-primary-fill,#7c3aed)',
          background: 'rgba(124,58,237,.08)',
        } : {}),
      }, t(labelKey));
      return h('div', { className: `${NS}-set-row` },
        h('div', { style: { minWidth: '0' } },
          h('div', { className: `${NS}-set-row-title` }, t('avatar.width.title')),
          h('div', { className: `${NS}-set-row-desc` }, t('avatar.width.desc')),
        ),
        h('div', { style: { display: 'flex', gap: '8px', flexShrink: '0' } },
          opt('wide', 'avatar.width.wide'),
          opt('standard', 'avatar.width.standard'),
        ),
      );
    }

    /** 玻璃气泡：左右各自独立的开/关 + 透明度 / 模糊 两个滑杆（默认即当前效果 52% / 18px）。 */
    function GlassRows() {
      const alpha = usePref(PREF_KEYS.avatarBubbleAlpha, 52);
      const blur = usePref(PREF_KEYS.avatarBubbleBlur, 18);
      const glassL = usePref(PREF_KEYS.avatarGlassLeft, true);
      const glassR = usePref(PREF_KEYS.avatarGlassRight, true);
      return h('div', { className: `${NS}-glass-group` },
        h('div', { className: `${NS}-set-row`, style: { flexDirection: 'column', alignItems: 'stretch', gap: '2px' } },
          h('div', { style: { minWidth: '0' } },
            h('div', { className: `${NS}-set-row-title` }, t('avatar.glass.title')),
            h('div', { className: `${NS}-set-row-desc` }, t('avatar.glass.desc')),
          ),
        ),
        h(ToggleRow, {
          key: 'avatar-glass-left',
          titleKey: 'avatar.glass.left.title',
          descKey: 'avatar.glass.left.desc',
          prefKey: PREF_KEYS.avatarGlassLeft,
          fallback: true,
          descClamp: true,
        }),
        h(ToggleRow, {
          key: 'avatar-glass-right',
          titleKey: 'avatar.glass.right.title',
          descKey: 'avatar.glass.right.desc',
          prefKey: PREF_KEYS.avatarGlassRight,
          fallback: true,
          descClamp: true,
        }),
        h(ToggleRow, {
          key: 'glass-surfaces',
          titleKey: 'avatar.glass.surfaces.title',
          descKey: 'avatar.glass.surfaces.desc',
          prefKey: PREF_KEYS.glassSurfaces,
          fallback: true,
          descClamp: true,
        }),
        (glassL || glassR) ? h('div', { style: { padding: '2px 0 4px' } },
          h('div', { className: `${NS}-bg-slider-row` },
            h('span', { className: `${NS}-bg-slider-label`, style: { width: '84px' } }, t('avatar.glass.alpha')),
            h('input', {
              type: 'range', className: `${NS}-bg-slider`, min: 15, max: 90, step: 1,
              value: alpha, 'aria-label': t('avatar.glass.alpha'),
              onChange: (e) => writePref(PREF_KEYS.avatarBubbleAlpha, Number(e.target.value)),
            }),
            h('span', { className: `${NS}-bg-slider-val` }, `${alpha}%`),
          ),
          h('div', { className: `${NS}-bg-slider-row` },
            h('span', { className: `${NS}-bg-slider-label`, style: { width: '84px' } }, t('avatar.glass.blur')),
            h('input', {
              type: 'range', className: `${NS}-bg-slider`, min: 0, max: 40, step: 1,
              value: blur, 'aria-label': t('avatar.glass.blur'),
              onChange: (e) => writePref(PREF_KEYS.avatarBubbleBlur, Number(e.target.value)),
            }),
            h('span', { className: `${NS}-bg-slider-val` }, `${blur}px`),
          ),
        ) : null,
      );
    }

    function AvatarSection() {
      const enabled = usePref(PREF_KEYS.avatarWechat, true);
      return h('div', { className: `${NS}-avatar-section` },
        h(ToggleRow, {
          key: 'set-avatar-enable',
          titleKey: 'avatar.enable.title',
          descKey: 'avatar.enable.desc',
          prefKey: PREF_KEYS.avatarWechat,
          fallback: true,
          descClamp: true,
        }),
        enabled ? h(AvatarRow, { key: 'avatar-me', titleKey: 'avatar.me.title', descKey: 'avatar.me.desc', prefKey: PREF_KEYS.avatarMe, isPeer: false }) : null,
        enabled ? h(AvatarRow, { key: 'avatar-peer', titleKey: 'avatar.peer.title', descKey: 'avatar.peer.desc', prefKey: PREF_KEYS.avatarPeer, isPeer: true }) : null,
        enabled ? h(WidthRow, { key: 'avatar-width' }) : null,
        h(ToggleRow, {
          key: 'set-theme-bubble',
          titleKey: 'theme.bubble.title',
          descKey: 'theme.bubble.desc',
          prefKey: PREF_KEYS.themeBubbleBg,
          fallback: true,
          descClamp: true,
        }),
        enabled ? h(GlassRows, { key: 'avatar-glass' }) : null,
        h('div', { className: `${NS}-set-row-desc`, style: { marginTop: '10px' } }, t('avatar.note')),
      );
    }

    // ---------- 关于页 ----------
    // 仓库地址待定：底部 GitHub / Star 先统一指向作者主页，补上仓库地址时只改这一处。
    // 其他插件的链接是真实仓库，由主页 URL 拼出；清单静态写死，随发版更新，不依赖网络。
    const ABOUT_GITHUB_URL = 'https://github.com/HelloQingTao';
    const ABOUT_FEATURES = [
      ['about.feat.nav', 'about.feat.nav.desc'],
      ['about.feat.capsule', 'about.feat.capsule.desc'],
      ['about.feat.mirror', 'about.feat.mirror.desc'],
      ['about.feat.search', 'about.feat.search.desc'],
      ['about.feat.vault', 'about.feat.vault.desc'],
      ['about.feat.resume', 'about.feat.resume.desc'],
    ];
    const ABOUT_PLUGINS = [
      { repo: 'dsh-webseek', descKey: 'about.plugin.webseek' },
      { repo: 'dsh-plugin-keeper', descKey: 'about.plugin.keeper' },
      { repo: 'dsh-railist', descKey: 'about.plugin.railist' },
      { repo: 'dsh-rail-zero', descKey: 'about.plugin.railzero' },
      { repo: 'dsh-settings-arranger', descKey: 'about.plugin.arranger' },
      { repo: 'dsh-model-fallback-queue', descKey: 'about.plugin.fallback' },
      { repo: 'dsh-multi-folder', descKey: 'about.plugin.multifolder' },
      { repo: 'dsh-global-prompt', descKey: 'about.plugin.globalprompt' },
      { repo: 'dsh-power-menu', descKey: 'about.plugin.powermenu' },
    ];

    function AboutPanel({ face }) {
      // 版本只有一个来源：host 半 package.json，经 bootInfo() 暴露；不写死、不读 npm latest。
      const [version, setVersion] = useState('');
      useEffect(() => {
        if (!face || typeof face.bootInfo !== 'function') return undefined;
        let alive = true;
        Promise.resolve()
          .then(() => face.bootInfo())
          .then((res) => {
            const inner = res && typeof res === 'object' && 'ok' in res && 'value' in res ? res.value : res;
            if (alive && inner && typeof inner.version === 'string') setVersion(inner.version);
          })
          .catch(() => { /* 宿主未就绪，下次进入设置页会再取 */ });
        return () => { alive = false; };
      }, [face]);

      const extLink = (href, className, children, key) =>
        h('a', { key, className, href, target: '_blank', rel: 'noopener noreferrer' }, children);

      return h(
        'div',
        { className: `${NS}-about` },
        h(
          'div',
          { className: `${NS}-about-hero` },
          h('h3', null, t('about.title')),
          h('p', null, t('about.subtitle')),
        ),
        h('h4', { className: `${NS}-about-h` }, t('about.features')),
        h(
          'div',
          { className: `${NS}-about-group` },
          ABOUT_FEATURES.map(([titleKey, descKey]) =>
            h(
              'div',
              { key: titleKey, className: `${NS}-about-row` },
              h('div', { className: `${NS}-about-row-name` }, t(titleKey)),
              h('div', { className: `${NS}-about-row-desc` }, t(descKey)),
            ),
          ),
        ),
        h(
          'div',
          { className: `${NS}-about-foot` },
          h(
            'div',
            { className: `${NS}-about-foot-top` },
            h('span', { className: `${NS}-about-ver` }, version ? `${t('about.version')} ${version}` : t('about.version')),
            extLink(ABOUT_GITHUB_URL, `${NS}-about-gh`, `${ABOUT_GITHUB_URL.replace(/^https:\/\//, '')} ↗`),
          ),
          extLink(ABOUT_GITHUB_URL, `${NS}-about-btn`, `⭐ ${t('about.star')} ↗`),
          h('p', { className: `${NS}-about-note` }, t('about.note')),
        ),
      );
    }

    // ---------- 增强插件画廊 ----------
    // 「本作者的其他插件」清单：会话回收站（带开关，走 SessionBinSwitch）置顶，
    // 其余按自然顺序；已启用（会话回收站）时也置顶。示例图先占位，补图只改这一处。
    const PLUGIN_GALLERY = [
      { repo: 'dsh-session-bin', nameKey: 'settings.plugins.name.sessionbin', descKey: 'about.plugin.sessionbin', featured: true, toggle: true },
      { repo: 'dsh-image-lightbox-plus', name: 'Image Lightbox+', descKey: 'about.plugin.lightbox', builtin: true },
      { repo: 'dsh-power-menu', name: 'Power Menu', descKey: 'about.plugin.powermenu' },
      { repo: 'dsh-webseek', nameKey: 'settings.plugins.name.webseek', descKey: 'about.plugin.webseek' },
      { repo: 'dsh-plugin-keeper', name: 'Keeper', descKey: 'about.plugin.keeper' },
      { repo: 'dsh-railist', name: 'Railist', descKey: 'about.plugin.railist' },
      { repo: 'dsh-model-fallback-queue', name: 'Model Fallback', descKey: 'about.plugin.fallback' },
      { repo: 'dsh-multi-folder', name: 'Multifolder', descKey: 'about.plugin.multifolder' },
      { repo: 'dsh-rail-zero', name: 'Rail Zero', descKey: 'about.plugin.railzero' },
      { repo: 'dsh-settings-arranger', name: 'Settings Arranger', descKey: 'about.plugin.arranger' },
      { repo: 'dsh-global-prompt', name: 'Global Prompt', descKey: 'about.plugin.globalprompt' },
    ];

    // ── 扩展配置 UI ─────────────────────────────────────────────
    // 订阅扩展描述符变化，让「配置」入口在插件晚于 cockpit 注册时也能出现。
    function useExtension(repo) {
      const [, setVersion] = useState(0);
      useEffect(() => cockpitExtensions.subscribe(() => setVersion((v) => v + 1)), []);
      return cockpitExtensions.list().find((descriptor) => descriptor.id === repo);
    }

    function pickExtText(text) {
      if (!text || typeof text !== 'object') return String(text ?? '');
      const lang = (document.documentElement.lang || navigator.language || '').toLowerCase();
      return lang.startsWith('zh') ? (text.zh ?? text.en ?? '') : (text.en ?? text.zh ?? '');
    }

    // 一个扩展开关行：父开关关闭时子项缩进并置灰。
    function ExtensionRow({ descriptor, item }) {
      const read = () => {
        const value = cockpitExtensions.get(descriptor.id, item.key, item.default);
        return typeof value === 'boolean' ? value : !!item.default;
      };
      const [checked, setChecked] = useState(read);
      useEffect(() => cockpitExtensions.subscribe(() => setChecked(read())), [descriptor.id, item.key]);
      const parentOn = item.parent ? !!cockpitExtensions.get(descriptor.id, item.parent, true) : true;
      const disabled = item.parent !== undefined && !parentOn;
      return h(
        'div',
        { className: `${NS}-ext-row${item.parent !== undefined ? ` ${NS}-ext-row-child` : ''}${disabled ? ` ${NS}-ext-row-off` : ''}` },
        h(
          'div',
          { className: `${NS}-ext-copy` },
          h('div', { className: `${NS}-ext-name` }, pickExtText(item.title)),
          h('div', { className: `${NS}-ext-desc` }, pickExtText(item.description)),
        ),
        h(Switch, {
          checked,
          label: pickExtText(item.title),
          disabled,
          onChange: (next) => { cockpitExtensions.set(descriptor.id, item.key, next); setChecked(next); },
        }),
      );
    }

    // 单个插件的内容卡：名称(+启用点) + 增强插件徽章 + 开关 / 简介 / 示例图占位 / 备注
    function PluginCardBody({ item, face }) {
      const sessionBinOn = usePref(PREF_KEYS.tabMenuDelete, false);
      const extension = useExtension(item.repo);
      const body = [
        h(
          'div',
          { key: 'head', className: `${NS}-plugin-card-head` },
          h(
            'span',
            { className: `${NS}-plugin-card-name` },
            item.toggle ? h('span', { className: `${NS}-plugin-dot`, 'data-on': sessionBinOn ? '1' : undefined, 'aria-hidden': 'true' }) : null,
            item.nameKey ? t(item.nameKey) : item.name,
          ),
          item.featured ? h('span', { className: `${NS}-plugin-card-badge` }, t('settings.plugins.badge')) : null,
          item.builtin ? h('span', { className: `${NS}-plugin-card-badge` }, t('settings.plugins.builtin')) : null,
          h('span', { className: `${NS}-plugin-card-spacer` }),
          item.toggle ? h(SessionBinSwitch, { key: 'bin-switch', face }) : null,
        ),
        h('div', { key: 'desc', className: `${NS}-plugin-card-desc` }, t(item.descKey)),
      ];
      if (extension) {
        body.push(
          h('div', { key: 'ext', className: `${NS}-plugin-ext` },
            extension.items.map((extItem) => h(ExtensionRow, { key: extItem.key, descriptor: extension, item: extItem })),
          ),
        );
      }
      body.push(h('div', { key: 'img', className: `${NS}-plugin-card-img` }, t('settings.plugins.sample')));
      if (item.toggle) body.push(h('div', { key: 'note', className: `${NS}-plugin-card-note` }, t('settings.plugins.note')));
      if (item.toggle) {
        return h('div', { key: item.repo, className: `${NS}-plugin-card`, 'data-cockpit-jump': 'tabMenuDelete' }, body);
      }
      if (item.builtin) {
        return h('div', { key: item.repo, className: `${NS}-plugin-card`, 'data-cockpit-builtin': '1' }, body);
      }
      return h(
        'a',
        {
          key: item.repo,
          className: `${NS}-plugin-card`,
          href: `${ABOUT_GITHUB_URL}/${item.repo}`,
          target: '_blank',
          rel: 'noopener noreferrer',
        },
        body,
      );
    }

    function queueSettingsChildren() {
      // Cockpit 设置页「会话增强 → 2.6 会话队列」分区的内容：队列持久化 / 取回重编辑 / 立即运行 /
      // 停止后自动发第一条 / 分叉并排，都收拢到这里。
      return [
        h(ToggleRow, {
          key: 'set-queuevault',
          titleKey: 'queueVault.settings.title',
          descKey: 'queueVault.settings.desc',
          descClamp: true,
          prefKey: PREF_KEYS.queueVault,
          fallback: true,
        }),
        h(ToggleRow, {
          key: 'set-queue-pullback',
          titleKey: 'settings.queuePullBack.title',
          descKey: 'settings.queuePullBack.desc',
          descClamp: true,
          prefKey: PREF_KEYS.queuePullBack,
          fallback: true,
        }),
        h(ToggleRow, {
          key: 'set-queue-runnow',
          titleKey: 'settings.queueRunNow.title',
          descKey: 'settings.queueRunNow.desc',
          descClamp: true,
          prefKey: PREF_KEYS.queueRunNow,
          fallback: true,
        }),
        h(ToggleRow, {
          key: 'set-queue-autostop',
          titleKey: 'settings.queueAutoSendOnStop.title',
          descKey: 'settings.queueAutoSendOnStop.desc',
          descClamp: true,
          prefKey: PREF_KEYS.queueAutoSendOnStop,
          fallback: true,
        }),
        h(ToggleRow, {
          key: 'set-fork-aside',
          titleKey: 'queueVault.forkAutoAside.title',
          descKey: 'queueVault.forkAutoAside.desc',
          descClamp: true,
          prefKey: PREF_KEYS.forkAutoAside,
          fallback: true,
        }),
      ];
    }

    function SettingsPage({ ctx, face }) {
      // 一级分组（左栏竖排）+ 二级内容卡片；所有面板都挂载、只切显隐，设置项状态不丢。
      // 上次停留的分组记住（旧的单页签值映射到新分组，非法/过期回 nav）。
      const TAB_KEYS = ['theme', 'sidepanel', 'nav', 'session', 'enhance', 'search', 'plugins', 'about'];
      const LEGACY_TAB = { rail: 'nav', capsule: 'enhance', other: 'enhance', queue: 'enhance', avatar: 'session', bubble: 'session', detail: 'session' };
      const [tab, setTabRaw] = useState(() => {
        const saved = String(readPref(PREF_KEYS.settingsTab, 'nav'));
        return TAB_KEYS.includes(saved) ? saved : (LEGACY_TAB[saved] || 'nav');
      });
      const setTab = (key) => { const k = TAB_KEYS.includes(key) ? key : (LEGACY_TAB[key] || 'nav'); setTabRaw(k); writePref(PREF_KEYS.settingsTab, k); };
      // 页签菜单「移入回收站」未启用时点击 → 打开设置并定位/高亮本开关（现在在「增强插件」分组）。
      const [jumpTick, setJumpTick] = useState(0);
      useEffect(() => settingsJumpStore.subscribe(() => setJumpTick((n) => n + 1)), []);
      useEffect(() => {
        const j = settingsJumpStore.cur;
        if (!j || Date.now() - j.at > 8000) return undefined;
        if (j.tab) setTab(j.tab);
        const row = j.row;
        settingsJumpStore.cur = null;
        if (!row) return undefined;
        const timer = setTimeout(() => {
          try {
            const el = document.querySelector(`[data-cockpit-jump="${row}"]`);
            if (el) {
              el.scrollIntoView({ block: 'center', behavior: 'smooth' });
              el.classList.add(`${NS}-jump-flash`);
              setTimeout(() => { try { el.classList.remove(`${NS}-jump-flash`); } catch (e) { /* ignore */ } }, 2600);
            }
          } catch (e) { /* ignore */ }
        }, 60);
        return () => clearTimeout(timer);
      }, [jumpTick]);
      const tabBarOn = usePref(PREF_KEYS.tabBar, false);
      const rightbarBacking = usePref(PREF_KEYS.rightbarBacking, 'fullscreen');
      const tabBarMax = clampNum(usePref(PREF_KEYS.tabBarMax, 30), 1, 100, 30);
      const tabBarMinW = clampNum(usePref(PREF_KEYS.tabBarMinW, 96), 48, 200, 96);
      const spinStyle = usePref(PREF_KEYS.spinStyle, 'dual');
      const tabStyle = usePref(PREF_KEYS.themeTabStyle, TAB_STYLE_DEFAULT);
      const railNarrowOn = usePref(PREF_KEYS.railNarrow, true);
      const railNarrowPct = clampNum(usePref(PREF_KEYS.railNarrowPct, 67), 40, 100, 67);
      const railGap = clampNum(usePref(PREF_KEYS.railGap, 9), 2, 24, 9);
      const composerBorderNow = usePref(PREF_KEYS.themeComposerBorder, 'default');
      const tintStrengthVal = clampNum(usePref(PREF_KEYS.tintStrength, 16), 6, 40, 16);
      const sessionTintOn = usePref(PREF_KEYS.sessionTint, true);
      // 二级小节选择状态（分组 -> 小节 key）；切分组时各自独立记忆，且落盘持久化，下次进入自动回到上次所在二级
      const [secPick, setSecPick] = useState(() => {
        const saved = readPref(PREF_KEYS.settingsSec, null);
        return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
      });
      useEffect(() => {
        try { writePref(PREF_KEYS.settingsSec, secPick); } catch (e) { /* ignore */ }
      }, [secPick]);
      // 一级分组：顶部横栏按钮（只放标题，宽度自适应，避免弹框宽度不够）
      const navBtn = (key, titleKey) =>
        h(
          'button',
          {
            type: 'button',
            role: 'tab',
            className: `${NS}-set-topbtn`,
            'aria-selected': tab === key ? 'true' : 'false',
            onClick: () => setTab(key),
          },
          t(titleKey),
        );
      // 二级小节卡片：标题（可带副说明）+ 内容；挂 data-sec-key / data-sec-label 供 panel 生成左栏
      const sec = (titleKey, children, descKey) =>
        h(
          'section',
          { className: `${NS}-set-sec`, 'data-sec-key': titleKey, 'data-sec-label': titleKey },
          h(
            'div',
            { className: `${NS}-set-sec-head` },
            h('span', { className: `${NS}-set-sec-title` }, t(titleKey)),
            descKey ? h('span', { className: `${NS}-set-sec-desc` }, t(descKey)) : null,
          ),
          h('div', { className: `${NS}-set-sec-body` }, children),
        );
      // 增强插件：每个插件一个小节，左侧标签=插件名，右侧=该插件配置/信息（无小节标题头）
      const psec = (p) =>
        h(
          'section',
          { className: `${NS}-set-sec ${NS}-plugin-sec`, 'data-sec-key': p.repo, 'data-sec-label': p.nameKey || p.name },
          h('div', { className: `${NS}-set-sec-body ${NS}-plugin-sec-body` }, h(PluginCardBody, { item: p, face })),
        );
      // 主题外观：把 ThemeColorPicker 内部 8 个分节直接提为二级（左栏），右侧只渲染选中的那一节
      const THEME_SECS = [
        { key: 'presets', labelKey: 'tint.presets' },
        { key: 'themePresets', labelKey: 'theme.presets.title' },
        { key: 'bg', labelKey: 'theme.wallpaper.title' },
        { key: 'fx', labelKey: 'theme.fx.title' },
        { key: 'texture', labelKey: 'theme.texture.title', descKey: 'theme.texture.desc' },
        { key: 'glow', labelKey: 'theme.glow.title', descKey: 'theme.glow.desc' },
      ];
      const themePanel = () => {
        const pick = secPick.theme;
        const active = THEME_SECS.some((s) => s.key === pick) ? pick : 'presets';
        const activeLabel = (THEME_SECS.find((s) => s.key === active) || THEME_SECS[0]).labelKey;
        const activeDesc = (THEME_SECS.find((s) => s.key === active) || {}).descKey;
        const subnav = h('div', { className: `${NS}-set-subnav`, role: 'tablist' }, THEME_SECS.map((s) =>
          h('button', {
            key: s.key, type: 'button', role: 'tab',
            className: `${NS}-set-subbtn`,
            'aria-selected': active === s.key ? 'true' : 'false',
            onClick: () => setSecPick((prev) => ({ ...prev, theme: s.key })),
          }, t(s.labelKey))));
        const content = h('div', { className: `${NS}-set-secwrap` },
          h('section', { className: `${NS}-set-sec` },
            h('div', { className: `${NS}-set-sec-head` },
              h('span', { className: `${NS}-set-sec-title` }, t(activeLabel)),
              activeDesc ? h('span', { className: `${NS}-set-sec-desc` }, t(activeDesc)) : null),
            h('div', { className: `${NS}-set-sec-body` },
              h(ThemeColorPicker, { key: 'set-theme-palette', hideToc: true, activeSection: active }))));
        return h('div', { className: `${NS}-set-panel`, role: 'tabpanel', hidden: tab !== 'theme' ? true : undefined },
          h('div', { className: `${NS}-set-split` }, subnav, content));
      };
      // 一级分组面板：左侧二级小节竖栏 + 右侧选中小节内容（全部挂载、只切显隐）
      const panel = (key, children) => {
        const arr = (Array.isArray(children) ? children : [children]).filter(Boolean);
        const secs = arr.filter((c) => c && c.props && c.props['data-sec-key']);
        let body;
        if (secs.length > 0) {
          const pick = secPick[key];
          const activeKey = secs.some((c) => c.props['data-sec-key'] === pick) ? pick : secs[0].props['data-sec-key'];
          const subnav = h(
            'div',
            { className: `${NS}-set-subnav`, role: 'tablist' },
            secs.map((c) =>
              h(
                'button',
                {
                  key: c.props['data-sec-key'],
                  type: 'button',
                  role: 'tab',
                  className: `${NS}-set-subbtn`,
                  'aria-selected': c.props['data-sec-key'] === activeKey ? 'true' : 'false',
                  onClick: () => setSecPick((prev) => ({ ...prev, [key]: c.props['data-sec-key'] })),
                },
                t(c.props['data-sec-label'] || c.props['data-sec-key']),
              ),
            ),
          );
          const content = h(
            'div',
            { className: `${NS}-set-secwrap` },
            secs.map((c) =>
              React.cloneElement(c, {
                key: c.props['data-sec-key'],
                hidden: c.props['data-sec-key'] !== activeKey ? true : undefined,
              }),
            ),
          );
          body = h('div', { className: `${NS}-set-split` }, subnav, content);
        } else {
          body = h('div', { className: `${NS}-set-plain` }, arr);
        }
        return h('div', { className: `${NS}-set-panel`, role: 'tabpanel', hidden: tab !== key ? true : undefined }, body);
      };

      return h(
        'div',
        { className: `${NS}-set` },
        h('h2', null, t('settings.title')),
        h('p', { className: `${NS}-set-sub` }, t('settings.subtitle')),
        h(
          'div',
          { className: `${NS}-set-topbar`, role: 'tablist' },
          navBtn('theme', 'settings.group.theme'),
          navBtn('sidepanel', 'settings.group.sidepanel'),
          navBtn('nav', 'settings.group.nav'),
          navBtn('session', 'settings.group.session'),
          navBtn('enhance', 'settings.group.enhance'),
          navBtn('search', 'settings.group.search'),
          navBtn('plugins', 'settings.group.plugins'),
          navBtn('about', 'settings.group.about'),
        ),
        h(
          'div',
          { className: `${NS}-set-body` },
            panel('nav', [
              sec('settings.sec.navMode', [
                h(ToggleRow, {
                  key: 'set-nav',
                  titleKey: 'settings.navToggle.title',
                  descKey: 'settings.navToggle.desc',
                  prefKey: PREF_KEYS.navEnabled,
                  fallback: true,
                  onToggle: (next) => setNavMaster('nav', next),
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
                  onToggle: (next) => setNavMaster('rail', next),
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
                  key: 'set-tabbar',
                  titleKey: 'settings.tabBar.title',
                  descKey: 'settings.tabBar.desc',
                  prefKey: PREF_KEYS.tabBar,
                  fallback: false,
                  onToggle: (next) => setNavMaster('tab', next),
                }),
                h(ArNumRow, {
                  key: 'set-tabbar-max',
                  titleKey: 'settings.tabBarMax.title',
                  descKey: 'settings.tabBarMax.desc',
                  value: tabBarMax,
                  min: 1,
                  max: 100,
                  unitKey: 'settings.tabBarMax.unit',
                  onCommit: (v) => writePref(PREF_KEYS.tabBarMax, v),
                  disabled: !tabBarOn,
                  child: true,
                }),
                h(ArNumRow, {
                  key: 'set-tabbar-minw',
                  titleKey: 'settings.tabBarMinW.title',
                  descKey: 'settings.tabBarMinW.desc',
                  value: tabBarMinW,
                  min: 48,
                  max: 200,
                  unitKey: 'settings.tabBarMinW.unit',
                  onCommit: (v) => writePref(PREF_KEYS.tabBarMinW, v),
                  disabled: !tabBarOn,
                  child: true,
                }),
                h(TabStyleCards, {
                  key: 'set-tabstyle',
                  titleKey: 'settings.tabStyle.title',
                  descKey: 'settings.tabStyle.desc',
                  value: TAB_STYLE_KEYS.includes(tabStyle) ? tabStyle : TAB_STYLE_DEFAULT,
                  options: TAB_STYLE_OPTIONS,
                  onChange: (v) => writePref(PREF_KEYS.themeTabStyle, v),
                  disabled: !tabBarOn,
                  child: true,
                }),
              ]),
              sec('settings.sec.tint', [
                h(ToggleRow, {
                  key: 'set-tint',
                  titleKey: 'tint.settings.title',
                  descKey: 'tint.settings.desc',
                  prefKey: PREF_KEYS.sessionTint,
                  fallback: true,
                }),
                h(SliderRow, {
                  key: 'set-tintstrength',
                  titleKey: 'tint.strength.title',
                  descKey: 'tint.strength.desc',
                  stops: [8, 12, 16, 20, 24, 28, 32].map((v) => ({ id: 'a' + v, value: v, labelKey: v + '%' })),
                  value: tintStrengthVal,
                  child: true,
                  disabled: !sessionTintOn,
                  onChange: (val) => writePref(PREF_KEYS.tintStrength, val),
                }),
                h(ToggleRow, {
                  key: 'set-tintglass',
                  titleKey: 'tint.glass.title',
                  descKey: 'tint.glass.desc',
                  prefKey: PREF_KEYS.tintActiveGlass,
                  fallback: true,
                  disabledBy: PREF_KEYS.sessionTint,
                }),
                h(ToggleRow, {
                  key: 'set-navtint',
                  titleKey: 'tint.nav.title',
                  descKey: 'tint.nav.desc',
                  prefKey: PREF_KEYS.navTint,
                  fallback: true,
                }),
                h(SpinStyleRow, {
                  key: 'set-spinstyle',
                  titleKey: 'settings.spin.title',
                  descKey: 'settings.spin.desc',
                  value: SPIN_STYLE_OPTIONS.some((o) => o.id === spinStyle) ? spinStyle : 'dual',
                  options: SPIN_STYLE_OPTIONS,
                  onChange: (v) => writePref(PREF_KEYS.spinStyle, v),
                }),
              ]),
            ]),
            panel('sidepanel', [
              sec('settings.sec.rail', [
                h(ToggleRow, {
                  key: 'set-railzero',
                  titleKey: 'settings.railZero.title',
                  descKey: 'settings.railZero.desc',
                  prefKey: PREF_KEYS.railZero,
                  fallback: false,
                  onToggle: (next) => {
                    // 与「收窄轨道」互斥：打开清轨就关掉收窄。
                    writePref(PREF_KEYS.railZero, next);
                    if (next && readBoolPref(PREF_KEYS.railNarrow, true)) writePref(PREF_KEYS.railNarrow, false);
                  },
                }),
                h(ToggleRow, {
                  key: 'set-railnarrow',
                  titleKey: 'settings.railNarrow.title',
                  descKey: 'settings.railNarrow.desc',
                  prefKey: PREF_KEYS.railNarrow,
                  fallback: true,
                  onToggle: (next) => {
                    // 与「隐藏轨道」互斥：打开收窄就关掉清轨。
                    writePref(PREF_KEYS.railNarrow, next);
                    if (next && readBoolPref(PREF_KEYS.railZero, false)) writePref(PREF_KEYS.railZero, false);
                  },
                }),
                h(SliderRow, {
                  key: 'set-railwidth',
                  titleKey: 'settings.railWidth.title',
                  descKey: 'settings.railWidth.desc',
                  stops: RAIL_WIDTH_PRESETS.map((o) => ({ id: o.id, value: o.pct, labelKey: o.labelKey })),
                  value: railNarrowPct,
                  child: true,
                  disabled: !railNarrowOn,
                  onChange: (val) => writePref(PREF_KEYS.railNarrowPct, val),
                }),
                h(SliderRow, {
                  key: 'set-railgap',
                  titleKey: 'settings.railGap.title',
                  descKey: 'settings.railGap.desc',
                  stops: RAIL_GAP_PRESETS.map((o) => ({ id: o.id, value: o.px, labelKey: o.labelKey })),
                  value: railGap,
                  child: true,
                  disabled: !railNarrowOn,
                  onChange: (val) => writePref(PREF_KEYS.railGap, val),
                }),
                h('div', { key: 'chip-rail-label', className: `${NS}-set-row-title`, style: { marginTop: 8 } }, t('settings.chip.section')),
                h(ChipMaterialRow, { key: 'chip-railnav', titleKey: 'settings.chip.railNav', prefKey: PREF_KEYS.themeRailNavChip }),
                h(ChipMaterialRow, { key: 'chip-railnew', titleKey: 'settings.chip.railNew', prefKey: PREF_KEYS.themeRailNewChip }),
                h(ChipMaterialRow, { key: 'chip-railmenu', titleKey: 'settings.chip.railMenu', prefKey: PREF_KEYS.themeRailMenuChip }),
                h(ChipMaterialRow, { key: 'chip-railwork', titleKey: 'settings.chip.railWork', prefKey: PREF_KEYS.themeRailWorkChip }),
                h(ChipMaterialRow, { key: 'chip-railcollapse', titleKey: 'settings.chip.railCollapse', prefKey: PREF_KEYS.themeRailCollapseChip }),
              ]),
              sec('settings.sec.rightbar', [
                h('div', { className: `${NS}-set-row ${NS}-set-row-col` },
                  h('div', { style: { minWidth: 0 } },
                    h('div', { className: `${NS}-set-row-title` }, t('settings.rightbarBacking.title')),
                    h('div', { className: `${NS}-set-row-desc` }, t('settings.rightbarBacking.desc')),
                  ),
                  h('div', { className: `${NS}-theme-cards ${NS}-fx-cards ${NS}-fx-cards-3`, role: 'group', 'aria-label': t('settings.rightbarBacking.title') },
                    RIGHTBAR_BACKING_OPTIONS.map((o) =>
                      h(EffectCard, {
                        key: o.id, active: rightbarBacking === o.id, label: t(o.labelKey),
                        onPick: () => writePref(PREF_KEYS.rightbarBacking, o.id),
                      },
                        h('span', { className: `${NS}-fx-pv-canvas` },
                          h('span', {
                            style: {
                              display: 'block', width: '100%', height: '100%', borderRadius: 5,
                              border: o.id === 'none' ? '1px dashed rgba(127,127,127,.6)' : '1px solid transparent',
                              background: o.id === 'none'
                                ? 'transparent'
                                : o.id === 'fullscreen'
                                  ? 'linear-gradient(to bottom,rgba(255,255,255,.55) 0 58%,rgba(255,255,255,.14) 58% 100%)'
                                  : 'rgba(255,255,255,.55)',
                            },
                          })),
                      )),
                  ),
                ),
                h('div', { key: 'chip-right-label', className: `${NS}-set-row-title`, style: { marginTop: 8 } }, t('settings.chip.section')),
                h(ChipMaterialRow, { key: 'chip-rightbar', titleKey: 'settings.chip.rightbar', prefKey: PREF_KEYS.themeRightbarChip }),
              ]),
            ]),
            panel('enhance', [
              sec('settings.sec.capsule', [
                h(ToggleRow, {
                  key: 'set-caps',
                  titleKey: 'settings.capsuleToggle.title',
                  descKey: 'settings.capsuleToggle.desc',
                  prefKey: PREF_KEYS.capsuleEnabled,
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
              sec('settings.sec.composer', [
                h(ChipMaterialRow, {
                  key: 'set-chip-composer',
                  titleKey: 'settings.chip.composer',
                  descKey: 'settings.chip.composer.desc',
                  prefKey: PREF_KEYS.themeComposerChip,
                }),
                h(ToggleRow, {
                  key: 'set-navarrows',
                  titleKey: 'settings.navArrows.title',
                  descKey: 'settings.navArrows.desc',
                  prefKey: PREF_KEYS.navArrows,
                  fallback: true,
                }),
                h(SelectRow, {
                  key: 'set-contentalign',
                  titleKey: 'settings.contentAlign.title',
                  descKey: 'settings.contentAlign.desc',
                }),
                h(ToggleRow, {
                  key: 'set-draftkeep',
                  titleKey: 'settings.draftKeep.title',
                  descKey: 'settings.draftKeep.desc',
                  prefKey: PREF_KEYS.draftKeep,
                  fallback: true,
                  descClamp: true,
                }),
                h(ToggleRow, {
                  key: 'set-draftrepair',
                  titleKey: 'settings.draftRepair.title',
                  descKey: 'settings.draftRepair.desc',
                  prefKey: PREF_KEYS.draftRepair,
                  fallback: true,
                  descClamp: true,
                }),
              ]),
              sec('settings.sec.models', [
                h(ToggleRow, {
                  key: 'set-hide-account-models',
                  titleKey: 'settings.hideAccount.title',
                  descKey: 'settings.hideAccount.desc',
                  descClamp: true,
                  prefKey: PREF_KEYS.hideAccountModels,
                  fallback: false,
                }),
                h(ToggleRow, {
                  key: 'set-hide-official-models',
                  titleKey: 'settings.hideOfficial.title',
                  descKey: 'settings.hideOfficial.desc',
                  descClamp: true,
                  prefKey: PREF_KEYS.hideOfficialModels,
                  fallback: false,
                }),
              ]),
              sec('settings.sec.protect', [
                h(AutoResumeSection, { key: 'ar-section', face }),
              ]),
              sec('settings.sec.mirror', [
                h(ToggleRow, {
                  key: 'set-mirror',
                  titleKey: 'mirror.settings.title',
                  descKey: 'mirror.settings.desc',
                  descClamp: true,
                  prefKey: PREF_KEYS.mirrorEnabled,
                  fallback: true,
                }),
                h(ToggleRow, {
                  key: 'set-mirror-instant',
                  titleKey: 'mirror.settings.instant.title',
                  descKey: 'mirror.settings.instant.desc',
                  descClamp: true,
                  prefKey: PREF_KEYS.mirrorInstant,
                  fallback: true,
                  disabledBy: PREF_KEYS.mirrorEnabled,
                  child: true,
                }),
              ]),
              sec('settings.sec.queue', queueSettingsChildren()),
            ]),
            panel('search', [
              sec('settings.sec.search', [
                h(ToggleRow, {
                  key: 'set-search-content',
                  titleKey: 'settings.searchContent.title',
                  descKey: 'settings.searchContent.desc',
                  descClamp: true,
                  prefKey: PREF_KEYS.searchContent,
                  fallback: true,
                }),
                h(ToggleRow, {
                  key: 'set-search-names',
                  titleKey: 'settings.searchNames.title',
                  descKey: 'settings.searchNames.desc',
                  descClamp: true,
                  prefKey: PREF_KEYS.searchNames,
                  fallback: true,
                }),
                h(ToggleRow, {
                  key: 'set-conv-search',
                  titleKey: 'settings.convSearch.title',
                  descKey: 'settings.convSearch.desc',
                  descClamp: true,
                  prefKey: PREF_KEYS.convSearch,
                  fallback: true,
                }),
              ]),
              sec('settings.sec.quote', [
                h(ToggleRow, {
                  key: 'set-quote-selection',
                  titleKey: 'settings.quoteSelection.title',
                  descKey: 'settings.quoteSelection.desc',
                  descClamp: true,
                  prefKey: PREF_KEYS.quoteSelection,
                  fallback: true,
                }),
              ]),
            ]),
            themePanel(),
            panel('session', [
              sec('settings.sec.bubbleMsg', [
                h(AvatarSection, { key: 'set-avatar-section' }),
              ]),
              sec('settings.sec.sessionHeader', [
                h(ChipMaterialRow, {
                  key: 'set-chip-session-header',
                  titleKey: 'settings.chip.sessionHeader',
                  prefKey: PREF_KEYS.themeHeaderChip,
                }),
                h(ToggleRow, {
                  key: 'set-embedtheme',
                  titleKey: 'settings.embedTheme.title',
                  descKey: 'settings.embedTheme.desc',
                  prefKey: PREF_KEYS.embedThemeSync,
                  fallback: true,
                  descClamp: true,
                }),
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
              ]),
              sec('settings.sec.composerBorder', [
                h('div', { className: `${NS}-theme-cards ${NS}-fx-cards ${NS}-fx-cards-3` },
                  THEME_COMPOSER_BORDER_OPTIONS.map((o) =>
                    h(EffectCard, {
                      key: o.id, active: composerBorderNow === o.id, label: t(o.labelKey),
                      onPick: () => writePref(PREF_KEYS.themeComposerBorder, o.id),
                    },
                      h('span', { className: `${NS}-fx-pv-canvas` },
                        h('span', { className: `${NS}-cb-sample${o.id !== 'default' ? ` ${NS}-cb-${o.id}` : ''}` })),
                    )),
                ),
              ]),
              sec('settings.sec.detail', [
                h(ToggleRow, {
                  key: 'set-prettyscrollbar',
                  titleKey: 'settings.prettyScrollbar.title',
                  descKey: 'settings.prettyScrollbar.desc',
                  prefKey: PREF_KEYS.prettyScrollbar,
                  fallback: true,
                }),
              ]),
            ]),
            panel('plugins', PLUGIN_GALLERY.map((p) => psec(p))),
            panel('about', [
              h(AboutPanel, { key: 'set-about', face }),
            ]),
          ),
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

    // ---------- 6. 工作区搜索 + 引用（IDEA 式） ----------
    // 四个能力：① Ctrl+H 内容搜索浮层 ② 双击 Shift 文件名搜索浮层
    // ③ 文件/文件夹右键「引用文件」→ 输入框 ④ 预览划选 → 浮出引用按钮 → 输入框。
    // 前两个走 host 半 RPC（lib/index.js searchContent/searchNames + lib/search.js）。

    /** 浮层开合状态（root 作用域）：{mode:'content'|'names', seq}；seq 递增驱动重挂载拿全新 state。 */
    const searchOverlayStore = {
      seq: 0,
      state: null, // null | {mode, seq}
      listeners: new Set(),
      notify() {
        for (const fn of this.listeners) {
          try {
            fn();
          } catch (e) {
            console.warn(LOG, 'searchOverlay listener failed:', e?.message ?? e);
          }
        }
      },
      openMode(mode) {
        this.seq += 1;
        this.state = { mode, seq: this.seq };
        this.notify();
      },
      close() {
        if (!this.state) return;
        this.state = null;
        this.notify();
      },
      subscribe(fn) {
        this.listeners.add(fn);
        fn(); // 立即回放当前值（viewSessionStore 同款约定）
        return () => {
          this.listeners.delete(fn);
        };
      },
    };

    /** sessionId → InputActions：session-scope slot 组件（SessionMenu/Capsule）stash 进来，
     *  右键引用与划选引用共用。拿不到时插入失败并只 warn（不崩）。 */
    const inputActionsMap = new Map();

    function stashInputActions(sessionId, inputActions) {
      if (!sessionId || !inputActions || typeof inputActions.insertText !== 'function') return undefined;
      inputActionsMap.set(sessionId, inputActions);
      return () => {
        if (inputActionsMap.get(sessionId) === inputActions) inputActionsMap.delete(sessionId);
      };
    }

    /** 引用文本：含空格的路径用 @"path" 语法（dsh-client-ui-reference 的 fileReferenceRule 识别），
     *  文件夹补尾斜杠。 */
    function referenceTextFor(path, isFolder) {
      let p = String(path ?? '');
      if (!p) return '';
      if (isFolder && !p.endsWith('/')) p += '/';
      return /\s/.test(p) ? `@"${p}"` : `@${p}`;
    }

    /** 把 @引用 + 可选引用块插入指定会话的输入框。quoteText 走官方 QuoteNode（insertQuote）。 */
    function insertReferenceQuote(sessionId, refText, quoteText) {
      if (!sessionId) {
        console.warn(LOG, 'reference insert: no session');
        return false;
      }
      const actions = inputActionsMap.get(sessionId);
      const usable =
        actions &&
        typeof actions.insertText === 'function' &&
        typeof actions.captureInsertion === 'function' &&
        typeof actions.insertQuote === 'function';
      if (!usable) {
        // boot 直开的会话视图宿主 inputHub shell 未就绪，session-scope slot props 不带
        // inputActions（adopted 视图才有）→ 兜底直接往可见 composer 插纯文本，
        // 引用块用 '> ' 前缀模拟（官方 QuoteNode 芯片只有 actions 路径能出）。
        const ed = document.querySelector('[data-conversation-region="composer"] [contenteditable="true"]');
        if (!ed) {
          console.warn(LOG, 'reference insert: inputActions unavailable for', sessionId);
          return false;
        }
        try {
          ed.focus();
          // 显式把光标放到编辑器末尾再插（headless/无既有选区时 focus() 不保证有 caret）
          const sel = window.getSelection();
          const range = document.createRange();
          range.selectNodeContents(ed);
          range.collapse(false);
          sel.removeAllRanges();
          sel.addRange(range);
          const lines = [];
          if (typeof refText === 'string' && refText) lines.push(refText);
          if (typeof quoteText === 'string' && quoteText.trim() !== '') {
            lines.push(...quoteText.split('\n').map((l) => (l ? `> ${l}` : '>')));
          }
          const text = `${lines.join('\n')}\n`;
          if (!lines.length) return true;
          if (!document.execCommand('insertText', false, text)) {
            // React 受控 contenteditable 上 execCommand 可能静默失败：直接改 DOM + 派发
            // input 事件让宿主 onInput 收割当前文本（contenteditable 无受控 value，不回滚）。
            ed.textContent += text;
            ed.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
          }
          return true;
        } catch (e) {
          console.warn(LOG, 'reference insert (fallback) failed:', e?.message ?? e);
          return false;
        }
      }
      try {
        if (typeof refText === 'string' && refText) {
          const span = actions.captureInsertion();
          actions.insertText(refText + '\n', span);
        }
        if (typeof quoteText === 'string' && quoteText.trim() !== '') {
          actions.insertQuote(quoteText);
        }
        return true;
      } catch (e) {
        console.warn(LOG, 'reference insert failed:', e?.message ?? e);
        return false;
      }
    }

    /** 会话 → 搜索根目录：官方 workspaces.list 的 path（权威）→ host 半 face.map 回落数据。 */
    function resolveSearchRoot(wsSnap, sessSnap, data, sessionId) {
      if (wsSnap && wsSnap.phase === 'ready') {
        const wsId =
          owningWorkspaceId(wsSnap.items, sessionId) ?? recentWorkspaceIdOf(wsSnap.items, sessSnap && sessSnap.byId);
        const hit = (wsSnap.items ?? []).find((w) => w.workspaceId === wsId);
        if (hit && typeof hit.path === 'string' && hit.path) return hit.path;
      }
      if (data && data.ok) {
        const wsId2 = findWorkspaceIdOfSession(data, sessionId);
        const hit2 = (data.workspaces ?? []).find((w) => w.id === wsId2);
        if (hit2 && typeof hit2.path === 'string' && hit2.path) return hit2.path;
        const srow = (data.sessions ?? []).find((s) => s && s.id === sessionId);
        if (srow && typeof srow.cwd === 'string' && srow.cwd) return srow.cwd;
      }
      return null;
    }

    /** 文件地址（dsh-client-ui-sidebar-files fileAddressFor 同款）：逐段 encodeURIComponent、':' 保留。 */
    function encodeAddressSegment(s) {
      return encodeURIComponent(s).replace(/%3A/gi, ':');
    }

    function fileAddressFor(sessionId, path) {
      const segs = String(path)
        .split('/')
        .filter(Boolean)
        .map(encodeAddressSegment)
        .join('/');
      return `dsh-resource://file/session/${sessionId}/${segs}`;
    }

    /** 右侧预览打开文件；line 为 1-based 命中行（WorkspaceFileParams.line 官方支持滚动到位）。 */
    function openInPreview(ctx, sessionId, path, line) {
      try {
        const sb = readService(ctx, 'sidebarRight') || sidebarRightSvc;
        if (!sb || typeof sb.openResource !== 'function') {
          console.warn(LOG, 'sidebarRight unavailable — cannot open preview');
          return false;
        }
        const address = fileAddressFor(sessionId, path);
        sb.openResource(address, line ? { params: { line } } : undefined);
        return true;
      } catch (e) {
        console.warn(LOG, 'open preview failed:', e?.message ?? e);
        return false;
      }
    }

    /** 当前预览的文件路径：sidebarRight.tabsIn(sessionId) 里找 file 地址反解（划选引用要带 @路径）。 */
    function currentPreviewPath(ctx, sessionId) {
      try {
        const sb = readService(ctx, 'sidebarRight') || sidebarRightSvc;
        if (sb && typeof sb.tabsIn === 'function') {
          const tabs = sb.tabsIn(sessionId) ?? [];
          const prefix = `dsh-resource://file/session/${sessionId}/`;
          for (const tab of tabs) {
            // TabRecord 的资源地址在 contentId（mirror 同款），address 字段不存在
            const address = tab && (typeof tab.contentId === 'string' ? tab.contentId : tab.address);
            if (typeof address === 'string' && address.startsWith(prefix)) {
              const raw = address.slice(prefix.length);
              return raw
                .split('/')
                .filter(Boolean)
                .map((s) => {
                  try {
                    return decodeURIComponent(s);
                  } catch {
                    return s;
                  }
                })
                .join('/');
            }
          }
        }
      } catch (e) {
        console.warn(LOG, 'current preview path failed:', e?.message ?? e);
      }
      return null;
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

    function IconSearch(props) {
      return h(StrokeIcon, props, h('circle', { cx: 11, cy: 11, r: 7 }), h('path', { d: 'm20 20-3.5-3.5' }));
    }

    /** 浮层宿主：订阅开合状态，打开时把 SearchOverlay portal 到 body。 */
    function SearchOverlayHost({ ctx, face, wsSnap, sessSnap, data }) {
      const [state, setState] = useState(() => searchOverlayStore.state);
      useEffect(() => searchOverlayStore.subscribe(() => setState(searchOverlayStore.state)), []);
      if (!state) return null;
      return portal(
        h(SearchOverlay, {
          key: state.seq, // 每次打开重挂载：query/结果/选中项全部归零
          ctx,
          face,
          mode: state.mode,
          wsSnap,
          sessSnap,
          data,
          onClose: () => searchOverlayStore.close(),
        }),
        document.body,
      );
    }

    function SearchOverlay({ ctx, face, mode, wsSnap, sessSnap, data, onClose }) {
      const [viewSessionId, setViewSessionId] = useState(viewSessionStore.value);
      useEffect(() => viewSessionStore.subscribe(() => setViewSessionId(viewSessionStore.value)), []);
      const sessionId = viewSessionId;
      const root = resolveSearchRoot(wsSnap, sessSnap, data, sessionId);
      const isContent = mode === 'content';
      // 内容搜索预填上次查询（IDEA 同款）；文件名搜索从空开始（空查询 = 最近修改文件）
      const [query, setQuery] = useState(() => {
        if (!isContent) return '';
        const last = readPref(PREF_KEYS.searchLastQuery, '');
        return typeof last === 'string' ? last : '';
      });
      const [caseSensitive, setCaseSensitive] = useState(() => readBoolPref(PREF_KEYS.searchCaseSensitive, false));
      const [loading, setLoading] = useState(false);
      const [err, setErr] = useState(null);
      const [results, setResults] = useState([]);
      const [truncated, setTruncated] = useState(false);
      const [selected, setSelected] = useState(0);
      const inputRef = useRef(null);
      const fetchSeq = useRef(0);

      // 预填时全选，直接输入即可覆盖
      useEffect(() => {
        const el = inputRef.current;
        if (el && isContent && query) {
          try {
            el.focus();
            el.select();
          } catch {
            // focus 失败就算了
          }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);

      // 防抖 200ms 查询；过期响应丢弃（fetchSeq 守卫）
      useEffect(() => {
        fetchSeq.current += 1;
        const mySeq = fetchSeq.current;
        if (isContent && typeof query === 'string' && query !== readPref(PREF_KEYS.searchLastQuery, '')) {
          writePref(PREF_KEYS.searchLastQuery, query);
        }
        const timer = setTimeout(async () => {
          try {
            if (!root) {
              setResults([]);
              setTruncated(false);
              setErr(null);
              setLoading(false);
              return;
            }
            if (isContent && query.trim() === '') {
              setResults([]);
              setTruncated(false);
              setErr(null);
              setLoading(false);
              return;
            }
            const fn = isContent
              ? face && typeof face.searchContent === 'function'
                ? face.searchContent
                : null
              : face && typeof face.searchNames === 'function'
                ? face.searchNames
                : null;
            if (!fn) throw new Error('RPC unavailable');
            const res = isContent
              ? await fn(root, query, caseSensitive, 50)
              : await fn(root, query, 50);
            if (fetchSeq.current !== mySeq) return; // 过期
            const inner = res && typeof res === 'object' && 'ok' in res && 'value' in res ? res.value : res;
            if (inner && inner.ok) {
              const rows = (inner.results ?? []).map((r, i) =>
                isContent
                  ? { key: `${r.path}:${r.line}:${i}`, path: r.path, line: r.line, text: r.text }
                  : { key: `${r}:${i}`, path: r, line: null, text: null },
              );
              setResults(rows);
              setTruncated(inner.truncated === true);
              setErr(null);
            } else {
              setResults([]);
              setTruncated(false);
              setErr(inner && inner.reason ? String(inner.reason) : 'unknown');
            }
          } catch (e) {
            if (fetchSeq.current !== mySeq) return;
            setResults([]);
            setTruncated(false);
            setErr(e?.message ?? String(e));
          } finally {
            if (fetchSeq.current === mySeq) setLoading(false);
          }
        }, 200);
        return () => clearTimeout(timer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [query, caseSensitive, root, sessionId, isContent]);

      const clamped = Math.min(selected, Math.max(0, results.length - 1));
      const openItem = (item) => {
        if (!item || !sessionId || typeof item.path !== 'string' || item.path === '') return;
        // 搜索结果路径相对 root；若 host 返回绝对路径则剥掉 root 前缀
        let rel = item.path;
        if (root && rel.startsWith(`${root}/`)) rel = rel.slice(root.length + 1);
        if (openInPreview(ctx, sessionId, rel, isContent ? item.line : null)) onClose();
      };
      const onInputKeyDown = (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          onClose();
          return;
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setSelected((s) => Math.min(s + 1, Math.max(0, results.length - 1)));
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          setSelected((s) => Math.max(s - 1, 0));
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          openItem(results[clamped]);
        }
      };

      const hintRows = [];
      if (!root) hintRows.push(h('div', { key: 'no-session', className: `${NS}-search-hint` }, t('search.noSession')));
      else if (loading && results.length === 0) hintRows.push(h('div', { key: 'loading', className: `${NS}-search-hint` }, t('menu.loading')));
      else if (err) hintRows.push(h('div', { key: 'err', className: `${NS}-search-hint` }, t('search.error').replace('{reason}', err)));
      else if (results.length === 0 && (!isContent || query.trim() !== ''))
        hintRows.push(h('div', { key: 'empty', className: `${NS}-search-hint` }, t('search.empty')));

      return portal(
        h(
          'div',
          {
            className: `${NS}-search-scrim`,
            onPointerDown: (e) => {
              if (e.target === e.currentTarget) onClose();
            },
            onKeyDown: (e) => {
              if (e.key === 'Escape') onClose();
            },
          },
          h(
            'div',
            {
              className: `${NS}-search-panel`,
              role: 'dialog',
              'aria-label': t(isContent ? 'search.cmd.content' : 'search.cmd.names'),
              onPointerDown: (e) => e.stopPropagation(),
            },
            h(
              'div',
              { className: `${NS}-search-head` },
              h(IconSearch, { size: 16, className: `${NS}-search-glass` }),
              h('input', {
                ref: inputRef,
                className: `${NS}-search-input`,
                autoFocus: true,
                value: query,
                placeholder: t(isContent ? 'search.placeholder.content' : 'search.placeholder.names'),
                onChange: (e) => {
                  setQuery(e.target.value);
                  setSelected(0);
                },
                onKeyDown: onInputKeyDown,
                spellCheck: false,
              }),
              isContent
                ? h(
                    'button',
                    {
                      type: 'button',
                      className: `${NS}-search-aa`,
                      'aria-pressed': caseSensitive ? 'true' : 'false',
                      title: 'Aa',
                      onClick: () => {
                        setCaseSensitive((v) => {
                          writePref(PREF_KEYS.searchCaseSensitive, !v);
                          return !v;
                        });
                        setSelected(0);
                      },
                    },
                    'Aa',
                  )
                : null,
              h('kbd', { className: `${NS}-search-esc` }, 'Esc'),
            ),
            h('div', { className: `${NS}-search-list`, role: 'listbox' }, [
              ...hintRows,
              ...results.map((item, i) =>
                h(
                  'div',
                  {
                    key: item.key,
                    role: 'option',
                    'aria-selected': i === clamped ? 'true' : 'false',
                    className: `${NS}-search-item${i === clamped ? ` ${NS}-search-item-sel` : ''}`,
                    onMouseEnter: () => setSelected(i),
                    onClick: () => openItem(item),
                  },
                  h('div', { className: `${NS}-search-item-path` }, item.path + (item.line ? `:${item.line}` : '')),
                  item.text ? h('div', { className: `${NS}-search-item-text` }, item.text) : null,
                ),
              ),
            ]),
            h('div', { className: `${NS}-search-foot` }, [
              h('span', { key: 'foot' }, t('search.foot')),
              truncated
                ? h('span', { key: 'trunc', className: `${NS}-search-truncated` }, t('search.truncated'))
                : null,
            ]),
          ),
        ),
        document.body,
      );
    }

    // ----- 快捷键：Ctrl+H（官方命令注册，进快捷键设置页可改键） + 双击 Shift（fixed 手势） -----

    function setupSearchShortcuts(ctx) {
      const shortcuts = readService(ctx, 'shortcuts');
      if (!shortcuts || typeof shortcuts.register !== 'function') {
        console.warn(LOG, 'shortcuts service unavailable — Ctrl+H / 双击 Shift 不可用');
        return;
      }
      // Ctrl+Shift+F（IDEA Find in Files 的真正默认键）。Ctrl+H 被宿主 shortcuts
      // 服务列为保留键（linux/windows 下 primary+KeyH 一律抛 Reserved shortcut），
      // 注册不了；web:linux 的合法键白名单又只有 /、Ctrl+,、Ctrl+Shift+. 三个，
      // 干脆不预置，用户可在快捷键设置页手动绑定（手动绑定不受 reserved 限制）。
      const contentDefaults = {
        // web 端 KeyF 的 primary+shift / primary+alt 都被官方 session.fork 占用；
        // web:linux 更严：合法键白名单只有 Slash/Comma/Period 三个组合，其中 Slash
        // 被 shortcuts.open（Ctrl+/）占死，Comma/Period 无占用 → 用 Ctrl+Shift+,
        // （用户可在快捷键设置页改绑任意键，手动绑定不受 reserved 限制）。
        // desktop 端无冲突，维持 IDEA 原味 Ctrl/Cmd+Shift+F。
        'web:linux': { code: 'Comma', modifiers: ['primary', 'shift'] },
        'web:windows': { code: 'KeyP', modifiers: ['primary', 'shift'] },
        'web:macos': { code: 'KeyP', modifiers: ['primary', 'shift'] },
        'desktop:linux': { code: 'KeyF', modifiers: ['primary', 'shift'] },
        'desktop:windows': { code: 'KeyF', modifiers: ['primary', 'shift'] },
        'desktop:macos': { code: 'KeyF', modifiers: ['primary', 'shift'] },
      };
      try {
        const dispose = shortcuts.register({
          id: `${NS}.search.content`,
          label: () => t('search.cmd.content'),
          aliases: [],
          defaults: contentDefaults,
          // web:linux 默认键是 Ctrl+/：regions 必须排除 editable，否则在输入框里
          // 打 "/" 会被劫持成开浮层（Ctrl+Shift+F/P 不受此限，但 regions 是命令级）。
          regions: ['page'],
          modals: [],
          resolve: () => {
            if (!readBoolPref(PREF_KEYS.searchContent, true)) return { status: 'pass' };
            return { status: 'handled', run: () => searchOverlayStore.openMode('content') };
          },
        });
        ctx.effect(() => dispose, 'dsh-cockpit: content search shortcut');
      } catch (e) {
        console.warn(LOG, 'register content search shortcut failed:', e?.message ?? e);
      }

      // 双击 Shift：顺序按键走普通命令注册匹配不上，用 observeFixedInput 本地检测。
      // 判据：两次 ShiftDown、无其它修饰键、非 repeat、间隔 ≤350ms；第二次 consume()。
      // （不再 registerFixed：合法 code 表只收 Key*/Digit*/F 键，ShiftLeft 直接抛
      //  Unsupported shortcut code；fixed 挂不上只影响设置页展示，检测不受影响。）
      let lastShiftAt = 0;
      const isShiftOnly = (g) =>
        (g.code === 'ShiftLeft' || g.code === 'ShiftRight') && !g.control && !g.alt && !g.meta;
      try {
        const disposeListen = shortcuts.observeFixedInput((input) => {
          if (input.type !== 'keydown') {
            lastShiftAt = 0; // reset：焦点切换/输入法 → 序列作废
            return;
          }
          const g = input.gesture;
          if (!isShiftOnly(g) || g.repeat || g.composing || g.defaultPrevented) {
            lastShiftAt = 0;
            return;
          }
          const now = Date.now();
          if (lastShiftAt && now - lastShiftAt <= 350) {
            lastShiftAt = 0;
            if (!readBoolPref(PREF_KEYS.searchNames, true)) return;
            input.consume();
            searchOverlayStore.openMode('names');
          } else {
            lastShiftAt = now;
          }
        });
        ctx.effect(() => disposeListen, 'dsh-cockpit: double-shift detector');
      } catch (e) {
        console.warn(LOG, 'observe fixed input failed:', e?.message ?? e);
      }
    }

    // ----- 右键菜单：文件树行「引用文件 / 引用文件夹」→ 输入框 -----

    function setupContextMenus(ctx) {
      const menus = readService(ctx, 'contextMenus');
      if (!menus || typeof menus.register !== 'function') {
        console.warn(LOG, 'contextMenus service unavailable — 右键引用不可用');
        return;
      }
      // 菜单项图标：contextMenu.icon 是 root-scope keyed slot（官方 workspace 菜单同款机制），
      // action.icon 只带 key，keyed slot 里登记 key → 图标组件的映射。
      try {
        const disposeIcons = ctx.slots.inject('contextMenu.icon', function* () {
          yield ctx.slots.register({ name: 'contextMenu.icon', key: `${NS}-quote-file` }, IconQuoteFile);
          yield ctx.slots.register({ name: 'contextMenu.icon', key: `${NS}-quote-folder` }, IconQuoteFolder);
        });
        ctx.effect(() => disposeIcons, 'dsh-cockpit: quote menu icons');
      } catch (e) {
        console.warn(LOG, 'quote menu icons failed:', e?.message ?? e);
      }
      try {
        const disposeFile = menus.register({
          id: `${NS}-quote-file`,
          target: 'file',
          order: 500,
          resolve: (target) => {
            const path = target && target.path;
            if (typeof path !== 'string' || path === '') return [];
            return [
              {
                id: `${NS}-quote-file-insert`,
                label: t('quote.file'),
                icon: { key: `${NS}-quote-file` },
                run: () => {
                  insertReferenceQuote(target.sessionId, referenceTextFor(path, false), null);
                },
              },
            ];
          },
        });
        ctx.effect(() => disposeFile, 'dsh-cockpit: file reference menu');
      } catch (e) {
        console.warn(LOG, 'file reference menu failed:', e?.message ?? e);
      }
      try {
        const disposeDir = menus.register({
          id: `${NS}-quote-folder`,
          target: 'directory',
          order: 500,
          resolve: (target) => {
            const path = target && target.path;
            if (typeof path !== 'string' || path === '') return [];
            return [
              {
                id: `${NS}-quote-folder-insert`,
                label: t('quote.folder'),
                icon: { key: `${NS}-quote-folder` },
                run: () => {
                  insertReferenceQuote(target.sessionId, referenceTextFor(path, true), null);
                },
              },
            ];
          },
        });
        ctx.effect(() => disposeDir, 'dsh-cockpit: folder reference menu');
      } catch (e) {
        console.warn(LOG, 'folder reference menu failed:', e?.message ?? e);
      }
    }

    // ----- 预览划选 → 浮出「引用」按钮 → 输入框（官方 text-interaction 只覆盖会话区，预览要自绘） -----

    const SELECTION_PREVIEW_SELECTOR = '[data-document-preview]';

    /**
     * 选区浮层可用区域：从锚点节点向上累加所有 overflow 裁剪祖先 ∩ 视口。
     * 预览正文其实滚在 .dhJKeW_body（overflow:auto）里，而 [data-document-preview] 是外层
     * frame，只往上抓到 frame 还不够，所以从 host 一路往上找真正会裁切的容器。
     */
    function selectionVisibleBounds(host) {
      const view = (host && host.ownerDocument && host.ownerDocument.defaultView) || (typeof window !== 'undefined' ? window : null);
      if (!view) return null;
      const vw = view.innerWidth || 1200;
      const vh = view.innerHeight || 800;
      const bounds = { left: 0, top: 0, right: vw, bottom: vh };
      for (let node = host; node && node.nodeType === 1; node = node.parentElement) {
        const style = view.getComputedStyle(node);
        const r = node.getBoundingClientRect();
        if (/(auto|scroll|hidden|clip)/.test(style.overflowX)) {
          bounds.left = Math.max(bounds.left, r.left);
          bounds.right = Math.min(bounds.right, r.right);
        }
        if (/(auto|scroll|hidden|clip)/.test(style.overflowY)) {
          bounds.top = Math.max(bounds.top, r.top);
          bounds.bottom = Math.min(bounds.bottom, r.bottom);
        }
      }
      if (bounds.right - bounds.left < 8 || bounds.bottom - bounds.top < 8) return null;
      return bounds;
    }

    /**
     * 取选区各行矩形里「第一个和可见区域相交」的那一行当锚点，而不是整段 union 矩形。
     * 用户选中的多行里只要有一长行横向溢出，union 的宽度就会被撑到视口外，中心点也随之飞
     * 出可视区，按钮就飘到别处去了——这正是「右侧划选引用位置不对」的根因。
     */
    function firstVisibleSelectionRect(range, bounds) {
      let rects = [];
      try {
        rects = typeof range.getClientRects === 'function' ? [...range.getClientRects()] : [];
      } catch {
        rects = [];
      }
      if (!rects.length) {
        const b = range.getBoundingClientRect();
        rects = b ? [b] : [];
      }
      for (const r of rects) {
        if (!r || (!r.width && !r.height)) continue;
        if (r.right > bounds.left && r.left < bounds.right && r.bottom > bounds.top && r.top < bounds.bottom) {
          return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
        }
      }
      return null;
    }

    function setupSelectionQuote(ctx, sources) {
      if (typeof document === 'undefined') return;
      const BTN_ID = `${NS}-selection-quote-btn`;
      if (document.getElementById(BTN_ID)) return; // 热更新重入：已挂过
      const btn = document.createElement('button');
      btn.id = BTN_ID;
      btn.type = 'button';
      btn.className = `${NS}-selection-quote`;
      btn.textContent = t('quote.insert');
      btn.hidden = true;
      document.body.appendChild(btn);
      let timer = 0;
      let selInfo = null; // {text, rect}
      const hide = () => {
        btn.hidden = true;
        selInfo = null;
      };
      const onSelectionChange = () => {
        if (timer) clearTimeout(timer);
        hide();
        timer = setTimeout(() => {
          timer = 0;
          if (!readBoolPref(PREF_KEYS.quoteSelection, true)) return;
          const sel = document.getSelection ? document.getSelection() : null;
          if (!sel || sel.isCollapsed || sel.rangeCount === 0) return;
          const text = String(sel.toString() || '');
          if (!text.trim()) return;
          const anchor = sel.anchorNode;
          const host = anchor && anchor.nodeType === 1 ? anchor : anchor && anchor.parentElement;
          if (!host || typeof host.closest !== 'function') return;
          if (!host.closest(SELECTION_PREVIEW_SELECTOR)) return; // 只管文件预览，会话区归官方
          const range = sel.getRangeAt(0);
          const bounds = selectionVisibleBounds(host);
          if (!bounds) return;
          const anchorRect = firstVisibleSelectionRect(range, bounds);
          if (!anchorRect) return;
          selInfo = { text };
          // 先显示再量尺寸，用可见段中心精确落位（不再靠 transform 的 -50% 居中，
          // 那套在超长行撑大 union 时会把按钮顶到视口边缘）。
          btn.hidden = false;
          btn.style.visibility = 'hidden';
          const bw = btn.offsetWidth || 0;
          const bh = btn.offsetHeight || 0;
          const gap = 6;
          const anchorCenter = (Math.max(anchorRect.left, bounds.left) + Math.min(anchorRect.right, bounds.right)) / 2;
          let left = anchorCenter - bw / 2;
          let top = anchorRect.top - gap - bh; // 优先放选区上方
          if (top < bounds.top) top = anchorRect.bottom + gap; // 上方放不下就放下方
          left = Math.max(bounds.left, Math.min(left, bounds.right - bw));
          top = Math.max(bounds.top, Math.min(top, bounds.bottom - bh));
          btn.style.left = `${Math.round(left)}px`;
          btn.style.top = `${Math.round(top)}px`;
          btn.style.visibility = 'visible';
        }, 150);
      };
      // pointerdown preventDefault：点按钮不清掉选区
      btn.addEventListener('pointerdown', (e) => e.preventDefault());
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const info = selInfo;
        hide();
        if (!info) return;
        // 主路径 viewSessionStore（SessionMenu 按 official store 的 mainView 发布），
        // boot 直开的会话视图 retainedBy.mainView 可能不置位 → 兜底读宿主 conversation 节点上的会话 id
        let sessionId = viewSessionStore.value
          ?? document.querySelector('[data-conversation-session]')?.getAttribute('data-conversation-session')
          ?? null;
        if (!sessionId) {
          console.warn(LOG, 'selection quote: no active session');
          return;
        }
        let path = currentPreviewPath(ctx, sessionId);
        // 宿主文件树开的预览 tab 存的是工作区相对路径 → 补全成绝对路径，与右键引用行为一致
        if (path && !path.startsWith('/')) {
          const wsSnap = sources.workspaces && typeof sources.workspaces.getSnapshot === 'function' ? sources.workspaces.getSnapshot() : null;
          const sessSnap = sources.sessions && typeof sources.sessions.getSnapshot === 'function' ? sources.sessions.getSnapshot() : null;
          const root = resolveSearchRoot(wsSnap, sessSnap, store.data, sessionId);
          if (root) path = `${root.replace(/\/+$/, '')}/${path}`;
        }
        insertReferenceQuote(
          sessionId,
          path ? referenceTextFor(path, false) : null,
          info.text,
        );
        try {
          document.getSelection().removeAllRanges();
        } catch {
          // 清不掉就算了
        }
      });
      document.addEventListener('selectionchange', onSelectionChange, true);
      ctx.effect(
        () => () => {
          if (timer) clearTimeout(timer);
          document.removeEventListener('selectionchange', onSelectionChange, true);
          btn.remove();
        },
        'dsh-cockpit: selection quote',
      );
    }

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

    // ---------- 图片草稿跨会话保留 / 重启修复（conversation.input.dock 隐形观察者） ----------
    // 背景：宿主把输入框附件（浏览器 File 对象）挂在 ConversationController.draftAttachments，
    // 切走会话时该会话的输入 shell 被销毁并把附件 release 掉，而草稿只持久化文本（DraftSnapshot
    // 不含 attachments）→ 切回来图片就没了（Bug①）。另外宿主重启后 staged receipt 全失效
    // （FILE_NOT_STAGED），浏览器却还揣着旧的 receipt → 发送报「图片没有上传」（Bug②）。
    // 修法：在会话作用域挂一个渲染 null 的观察者，记下未发送的图片 File，切回时用
    // conversation.createDrafts 重建并 addAttachments；再把图片的 upload 记录丢掉，
    // 让发送改走「图片无 upload → 内联 base64」分支（不需要 receipt），彻底绕开重启失效。
    const EMPTY_IDS = [];
    const draftFileVault = new Map();  // sessionId -> File[]（切走时暂存，切回重建）
    const keeperRebinders = new Set(); // 已挂载 keeper 的重绑定回调，boot 变更时统一触发

    // 刷新页面会丢掉内存里的附件对象（上传 receipt 也只活在页面/宿主内存里）。
    // 为了让「输入框里的图片/文件」也能跨刷新存活，按会话把它们持久化到 IndexedDB，
    // 刷新后重新构造成 File 再 createDrafts(uploadImages=false) 补回输入框。
    const DRAFT_DB_NAME = `${NS}-draft-files`;
    const DRAFT_DB_STORE = 'files';
    let draftDbPromise = null;
    function draftDb() {
      if (draftDbPromise) return draftDbPromise;
      draftDbPromise = new Promise((resolve, reject) => {
        try {
          if (typeof indexedDB === 'undefined') { reject(new Error('no indexedDB')); return; }
          const req = indexedDB.open(DRAFT_DB_NAME, 1);
          req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(DRAFT_DB_STORE)) db.createObjectStore(DRAFT_DB_STORE);
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        } catch (e) { reject(e); }
      });
      return draftDbPromise;
    }
    function idbGet(sessionId) {
      return draftDb().then((db) => new Promise((resolve, reject) => {
        const tx = db.transaction(DRAFT_DB_STORE, 'readonly');
        const g = tx.objectStore(DRAFT_DB_STORE).get(sessionId);
        g.onsuccess = () => resolve(g.result || null);
        g.onerror = () => reject(g.error);
      }));
    }
    function idbPut(sessionId, files) {
      return draftDb().then((db) => new Promise((resolve, reject) => {
        const tx = db.transaction(DRAFT_DB_STORE, 'readwrite');
        tx.objectStore(DRAFT_DB_STORE).put(files, sessionId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      }));
    }
    function idbDel(sessionId) {
      return draftDb().then((db) => new Promise((resolve, reject) => {
        const tx = db.transaction(DRAFT_DB_STORE, 'readwrite');
        tx.objectStore(DRAFT_DB_STORE).delete(sessionId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      }));
    }

    function getConversation(ctx) {
      return readService(ctx, 'conversation');
    }

    function filesOf(conv, ids) {
      const out = [];
      if (!conv || !conv.draftAttachments || !Array.isArray(ids)) return out;
      for (const id of ids) {
        const a = conv.draftAttachments.get(id);
        if (a && a.file) out.push(a.file);
      }
      return out;
    }

    // 宿主重启后：图片丢弃失效的 upload 记录（改走内联 base64），文件重新上传拿新 receipt。
    function repairRestartedDrafts(ctx, sessionId, ids) {
      const conv = getConversation(ctx);
      if (!conv || !Array.isArray(ids) || ids.length === 0) return;
      for (const id of ids) {
        try {
          const a = conv.draftAttachments && conv.draftAttachments.get(id);
          if (!a) continue;
          if (a.kind === 'image') {
            if (typeof conv.dropUpload === 'function') conv.dropUpload(id);
          } else if (typeof conv.rebindDraftFiles === 'function') {
            conv.rebindDraftFiles(sessionId, [id], true);
          }
        } catch (e) {
          console.warn(LOG, 'repair draft failed:', e?.message ?? e);
        }
      }
    }

    // 外层只做「有没有拿到标准注入」的判断，避免缺 prop 时抛错带崩整个输入区。
    function DraftAttachmentKeeper({ ctx, useInput, inputActions, sessionId, input: inputProp }) {
      if (typeof useInput !== 'function' || !inputActions || sessionId === undefined) return null;
      return h(DraftAttachmentKeeperInner, { ctx, useInput, inputActions, sessionId, inputProp });
    }

    function DraftAttachmentKeeperInner({ ctx, useInput, inputActions, sessionId, inputProp }) {
      const keep = usePref(PREF_KEYS.draftKeep, true);
      const repair = usePref(PREF_KEYS.draftRepair, true);
      const snap = useInput((s) => s) || inputProp || null;
      const ids = snap && Array.isArray(snap.attachmentIds) ? snap.attachmentIds : EMPTY_IDS;
      const idsKey = ids.join('|');
      const lastFilesRef = useRef(EMPTY_IDS);
      const keepRef = useRef(keep);
      keepRef.current = keep;
      const idsRef = useRef(ids);
      idsRef.current = ids;
      const readyRef = useRef(false); // 初次恢复完成前不写库，避免把待恢复的记录清掉

      // 记录当前未发送的附件 File（卸载兜底 + 写库用）
      useEffect(() => {
        if (!keep) return;
        lastFilesRef.current = filesOf(getConversation(ctx), ids);
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [idsKey, keep]);

      // 挂载 / 切会话 / 刷新后：输入框暂无附件时，从内存暂存或 IndexedDB 恢复并重建。
      // 用 uploadImages=false —— 图片不走 upload、发送时内联 base64，不需要 receipt，
      // 也避免上传失败的图片把 sendSession 卡死；非图片附件则会重新上传。
      useEffect(() => {
        readyRef.current = false;
        if (!keep) { readyRef.current = true; return undefined; }
        let cancelled = false;
        (async () => {
          try {
            const curIds = idsRef.current;
            if (curIds && curIds.length) return; // 已有附件，无需恢复
            let files = draftFileVault.get(sessionId);
            if (!files || files.length === 0) {
              try { files = await idbGet(sessionId); } catch (e) { files = null; }
            }
            draftFileVault.delete(sessionId);
            if (cancelled || !files || files.length === 0) return;
            const conv = getConversation(ctx);
            if (!conv || typeof conv.createDrafts !== 'function') return;
            const descs = conv.createDrafts(sessionId, files, false) || [];
            const newIds = descs.map((d) => d && d.id).filter(Boolean);
            if (newIds.length) {
              lastFilesRef.current = files;
              inputActions.addAttachments(newIds);
            }
          } catch (e) {
            console.warn(LOG, 'restore draft files failed:', e?.message ?? e);
          } finally {
            if (!cancelled) readyRef.current = true;
          }
        })();
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [sessionId, keep]);

      // 附件变化时持久化到 IndexedDB（清空则删除记录），供刷新后恢复。
      useEffect(() => {
        if (!keep || !readyRef.current) return;
        const files = filesOf(getConversation(ctx), ids);
        (async () => {
          try {
            if (files.length) await idbPut(sessionId, files);
            else await idbDel(sessionId);
          } catch (e) {
            console.warn(LOG, 'persist draft files failed:', e?.message ?? e);
          }
        })();
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [idsKey, keep, sessionId]);

      // 卸载（切走会话）：把未发送的图片暂存下来，等切回重建。
      useEffect(() => () => {
        try {
          if (!keepRef.current) return;
          // 优先用渲染期缓存（File 对象不受 revoke 影响）；若还没跑过记录副作用，
          // 再趁宿主尚未 release 时直接从 draftAttachments 兜底捞一次。
          let files = lastFilesRef.current || [];
          if (files.length === 0) files = filesOf(getConversation(ctx), idsRef.current);
          if (files.length) draftFileVault.set(sessionId, files);
          else draftFileVault.delete(sessionId);
        } catch (e) {
          console.warn(LOG, 'stash image drafts failed:', e?.message ?? e);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [sessionId]);

      // 注册重绑定回调：宿主重启后由 watcher 调，把当前图片改回内联发送。
      useEffect(() => {
        if (!repair) return undefined;
        const fn = () => repairRestartedDrafts(ctx, sessionId, idsRef.current);
        keeperRebinders.add(fn);
        return () => { keeperRebinders.delete(fn); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [repair, sessionId]);

      return null;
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
          (props) => {
            return h(SessionMenu, {
              ctx,
              face,
              sources,
              sessionId: props && props.sessionId,
              useSessionStatus: props && props.useSessionStatus,
              inputActions: props && props.inputActions,
            });
          },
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
          () => h(HeaderExtras, { ctx }),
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
          (props) => {
            return h(Capsule, {
              useProjection: props && props.useProjection,
              sessionId: props && props.sessionId,
              inputActions: props && props.inputActions,
            });
          },
        ),
      );
      ctx.effect(() => disposeCapsuleSlot, 'dsh-cockpit: capsule slot');

      // 3c. 会话内搜索图标——常驻右上角工具区（任务胶囊所在行），位于胶囊上方/同组。
      //     点击打开玻璃搜索条：全会话匹配 + 计数 + 黄色高亮 + 逐个跳转。
      const disposeConvSearchSlot = ctx.slots.inject('conversation.session.header.utilities', () =>
        ctx.slots.register(
          {
            name: 'conversation.session.header.utilities',
            id: `${NS}-conv-search`,
            order: -10,
            label: 'Cockpit conversation search',
            inject: (sessionId) => ({ sessionId }),
          },
          (props) => h(ConvSearchButton, { sessionId: props && props.sessionId }),
        ),
      );
      ctx.effect(() => disposeConvSearchSlot, 'dsh-cockpit: conv search slot');
      // 会话切换隔离：订阅 viewSessionStore，切会话时只显示当前会话搜索面板/高亮，
      // 切回按各自 query 重扫。helper 区无 ctx，故订阅放在这里由本插件 fiber 持有。
      ctx.effect(
        () => viewSessionStore.subscribe(() => convSyncOnSessionChange()),
        'dsh-cockpit: conv search session isolation',
      );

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
      //     把 prompt / readAttachment / refreshProjections 三个能力传给组件；
      //     恢复 = 一键真·重新入队（含图片）；队列为空时组件内先弹确认再放回。
      //     拿不到 binding 时能力为空，组件显示「放回失败，点此重试」而不崩。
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
                // 队列行「⑂ 分叉」用：sessions 服务（fork/using）与源会话取用函数
                sessionService: sessions,
                sourceFace: face,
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
                // 读取该会话「已发出的用户消息文本」（eventSource 里的 user/message 事件），
                // 供重启后核对「可放回」条目是否其实早已发送，避免误报。
                readTranscript: () => {
                  const svc = sessions();
                  const binding = svc && typeof svc.binding === 'function' ? svc.binding(sessionId) : null;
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
                    const text = qvContentText(ev.data.content);
                    if (text) out.push(text);
                  }
                  return out;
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
            sessionService: props && props.sessionService,
            readTranscript: props && props.readTranscript,
            sourceFace: props && props.sourceFace,
            getConversation: () => getConversation(ctx),
            getInputActions: () => (props && props.inputActions) || inputActionsMap.get(props && props.sessionId),
          }),
        ),
      );
      ctx.effect(() => disposeQueueVaultSlot, 'dsh-cockpit: queue vault slot');

      // 3c2. 图片草稿 keeper：conversation.input.dock 再挂一个渲染 null 的观察者（不同 id 即可并存）。
      //      拿标准注入的 useInput（实时 attachmentIds）+ inputActions，用于切会话保留图片 /
      //      宿主重启后修复图片草稿。两个开关默认开，关掉即退回宿主原生（图片切走照旧丢失/重启失效）。
      const disposeDraftKeeper = ctx.slots.inject('conversation.input.dock', () =>
        ctx.slots.register(
          {
            name: 'conversation.input.dock',
            id: `${NS}-draft-keeper`,
            order: 11,
            label: 'Cockpit draft attachment keeper',
            inject: (sessionId) => ({ sessionId }),
          },
          (props) => h(DraftAttachmentKeeper, {
            ctx,
            sessionId: props && props.sessionId,
            useInput: props && props.useInput,
            inputActions: props && props.inputActions,
            input: props && props.input,
          }),
        ),
      );
      ctx.effect(() => disposeDraftKeeper, 'dsh-cockpit: draft attachment keeper slot');

      // 3c3. 宿主重启探测：定时 + 回到前台时比对 bootId，变化即把当前会话的图片草稿改回内联发送。
      //      不依赖 WebSocket 重连事件（宿主未必提供），用轻量本地 RPC 轮询兜底，3s 一次足够在手感上无感。
      let lastBootId = null;
      const checkBoot = () => {
        if (!readBoolPref(PREF_KEYS.draftRepair, true)) return;
        if (!face || typeof face.bootInfo !== 'function') return;
        Promise.resolve()
          .then(() => face.bootInfo())
          .then((res) => {
            const inner = res && typeof res === 'object' && 'ok' in res && 'value' in res ? res.value : res;
            const id = inner && inner.bootId;
            if (!id) return;
            if (lastBootId && lastBootId !== id) {
              for (const fn of keeperRebinders) {
                try { fn(); } catch (e) { console.warn(LOG, 'reboot repair failed:', e?.message ?? e); }
              }
            }
            lastBootId = id;
          })
          .catch(() => { /* 宿主未就绪/连接断开，忽略，下次再试 */ });
      };
      const bootTimer = setInterval(checkBoot, 3000);
      const onForeground = () => {
        try { if (typeof document === 'undefined' || document.visibilityState === 'visible') checkBoot(); } catch (e) { /* ignore */ }
      };
      try { if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onForeground); } catch (e) { /* ignore */ }
      try { if (typeof window !== 'undefined') window.addEventListener('focus', onForeground); } catch (e) { /* ignore */ }
      checkBoot();
      ctx.effect(() => () => {
        clearInterval(bootTimer);
        try { if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onForeground); } catch (e) { /* ignore */ }
        try { if (typeof window !== 'undefined') window.removeEventListener('focus', onForeground); } catch (e) { /* ignore */ }
      }, 'dsh-cockpit: host restart watcher');

      // 3d. 会话底色：左侧栏「时间右侧彩色水滴标记」(trailing slot) + 会话菜单「设置底色」（带图标）。
      //     宿主版本若没有这两个 slot 不能带崩整个 apply —— 单独 try/catch，其余功能照常可用。
      try {
        const disposeTintDot = ctx.slots.inject('sidebar.session.row.trailing', () =>
          ctx.slots.register(
            { name: 'sidebar.session.row.trailing', id: `${NS}-tint-marker`, order: 50 },
            (props) => h(SidebarTintMarker, { sessionId: props && props.sessionId }),
          ),
        );
        ctx.effect(() => disposeTintDot, 'dsh-cockpit: sidebar tint marker slot');
      } catch (e) {
        console.warn(LOG, 'sidebar tint marker slot unavailable:', e?.message ?? e);
      }
      try {
        const disposeTintHover = ctx.slots.inject('sidebar.workspaces.session.row.action', () =>
          ctx.slots.register(
            { name: 'sidebar.workspaces.session.row.action', id: `${NS}-tint-hover-droplet`, order: 900 },
            (props) => h(SidebarTintHoverDroplet, { sessionId: props && props.sessionId }),
          ),
        );
        ctx.effect(() => disposeTintHover, 'dsh-cockpit: sidebar tint hover droplet slot');
      } catch (e) {
        console.warn(LOG, 'sidebar tint hover droplet slot unavailable:', e?.message ?? e);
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
      // 3d2. 左侧会话行「整行铺色 + 激活玻璃」：宿主行 DOM 同步，常驻（不依赖并排功能）。
      ctx.effect(() => installSidebarTintSync(), 'dsh-cockpit: sidebar tint rows sync');

      // 3e. 会话并排展示的入口是「从左栏拖会话行到右侧」，不提供 ⋯ 菜单入口
      //     （用户明确要求不要菜单备选）。拖放与左栏隐藏联动都在 registerSessionMirror
      //     里装配，等宿主 reflect 服务就绪后生效。

      // 4. 设置页
      const disposeSettingsSlot = ctx.slots.inject('settings.section', () =>
        ctx.slots.register(
          { name: 'settings.section', id: NS, order: 150, label: () => t('settings.nav') },
          () => h(SettingsPage, { ctx, face }),
        ),
      );
      ctx.effect(() => disposeSettingsSlot, 'dsh-cockpit: settings slot');

      // 5. 并排展示的 resource / tab 注册要等宿主 reflect 服务就绪。
      //    ctx.inject 不 await：服务晚注册也会被 Cordis notify 唤醒；万一某个服务
      //    不存在，只影响本功能，其余 slot 与设置页照常可用（刷新即生效，无需重启）。
      try {
        ctx.inject(['resources', 'sidebarRightTabs', 'sidebarRight', 'layout'], (scope) => {
          registerSessionMirror(scope, ctx);
        });
      } catch (e) {
        console.warn(LOG, 'side-by-side registration unavailable:', e?.message ?? e);
      }

      // 5b. 会话页签右键菜单：归档 / 删除（移入回收站）
      try {
        registerTabMenuActions(ctx);
      } catch (e) {
        console.warn(LOG, 'tab menu actions unavailable:', e?.message ?? e);
      }

      // 6. 工作区搜索 + 引用（IDEA 式）：快捷键/双 Shift、右键引用、预览划选引用。
      //    三条各自独立 try/catch：一个服务缺失只影响自己，不拖累其余 slot。
      try {
        ensureSearchStyle();
      } catch (e) {
        console.warn(LOG, 'search style failed:', e?.message ?? e);
      }
      try {
        setupSearchShortcuts(ctx);
      } catch (e) {
        console.warn(LOG, 'search shortcuts failed:', e?.message ?? e);
      }
      try {
        setupContextMenus(ctx);
      } catch (e) {
        console.warn(LOG, 'reference menus failed:', e?.message ?? e);
      }
      try {
        setupSelectionQuote(ctx, sources);
      } catch (e) {
        console.warn(LOG, 'selection quote failed:', e?.message ?? e);
      }

      // 7. 主题色：首次安装检测 + 官方 ThemeRuntime.overrideTokens 第三方层。
      //    服务晚到也不怕（ctx.inject 会被 Cordis notify 唤醒）；服务缺失只影响本功能。
      try {
        detectThemeOnce();
        prefListeners.add(applyThemeColorNow);
        prefListeners.add(applyThemeEffectNow);
        prefListeners.add(applyThemeTextureNow);
        prefListeners.add(applyThemeComposerBorderNow);
        prefListeners.add(applyThemeComposerChipNow);
        // 动态壁纸元数据列表由宿主同步过来时，先刷新内存再重绘（跨客户端换壁纸即时生效）
        prefListeners.add((key) => { if (!key || key === PREF_KEYS.themeBgLiveMeta) { try { liveStore.reloadFromPref(); } catch (e) { /* ignore */ } } });
        prefListeners.add(applyThemeBackgroundNow);
        prefListeners.add(applyThemeBubbleNow);
        prefListeners.add(applyWechatAvatarsNow);
        ctx.inject(['theme'], (scope) => {
          themeState.service = scope.theme;
          migrateThemeGlowSplit(); // 「质感/发光」拆分一次性迁移（旧 themeTexture='glow' → themeGlow=true + 质感无）
          migrateThemeFxSplit(); // 「主题效果」拆分一次性迁移（旧 'none' → 'clear'，保留原观感）
          applyThemeColorNow();
          applyThemeEffectNow(); // 启动即应用毛玻璃/液态玻璃层（reload 后也要恢复）
          applyThemeTextureNow(); // 质感层（柔光/噪点/纸质）同上
          applyThemeComposerBorderNow(); // 输入框边框样式（默认/虚线框）
          applyThemeComposerChipNow(); // 输入框底部按钮材质（玻璃芯片/跟随背景/保持原样）
          migrateThemeBgVisibility(); // 「可见度」语义升级：旧值<60 抬到 80（一次性）
          applyThemeBackgroundNow(); // 全图背景层同上（依赖 fx 状态决定玻璃归属）
          applyThemeBubbleNow(); // 我的消息气泡主题底色（独立开关）
          applyWechatAvatarsNow(); // 微信式消息头像
        });
        ctx.effect(() => () => {
          prefListeners.delete(applyThemeColorNow);
          prefListeners.delete(applyThemeEffectNow);
          prefListeners.delete(applyThemeTextureNow);
          prefListeners.delete(applyThemeComposerBorderNow);
          prefListeners.delete(applyThemeComposerChipNow);
          prefListeners.delete(applyThemeBackgroundNow);
          prefListeners.delete(applyThemeBubbleNow);
          if (themeState.disposer) {
            try { themeState.disposer(); } catch { /* already gone */ }
            themeState.disposer = null;
          }
          themeState.service = null;
          applyThemeEffectStyle(null); // 插件卸载时连 fx 层（含折射 SVG）一起撤
          applyThemeTextureStyle(null);
          applyThemeComposerBorderStyle(null);
          removeThemeBackground();
          applyThemeBubbleStyle(null);
          prefListeners.delete(applyWechatAvatarsNow);
          applyWechatAvatarStyle(null);
          stopWechatObserver();
          clearWechatTargets();
        }, 'dsh-cockpit: theme color cleanup');
      } catch (e) {
        console.warn(LOG, 'theme color setup failed:', e?.message ?? e);
      }
    }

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
      const statusMap = useSourceSnapshot(uiSessionSvc && uiSessionSvc.sessionStatus);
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

      // 视图会话变化（含左侧栏点开会话）→ 自动补标签并激活
      useEffect(() => {
        const mark = (sid) => { if (sid) touchedRef.current.set(sid, Date.now()); };
        mark(viewSessionStore.value);
        return viewSessionStore.subscribe(() => {
          const sid = viewSessionStore.value;
          if (!sid) return;
          mark(sid);
          setState((prev) => {
            const next = tabStateAddSession(prev, sid);
            if (next !== prev) writePref(PREF_KEYS.tabBarState, next);
            return next;
          });
        });
      }, []);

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
      prefListeners.add(applyNow);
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
        // 暴露扩展配置服务，供其他插件注册自己的设置描述符。
        try {
          if (typeof ctx.provide === 'function') ctx.provide('cockpitExtensions', cockpitExtensions);
        } catch (e) {
          console.warn(LOG, 'cannot provide cockpitExtensions:', e?.message ?? e);
        }
        syncTintRows();
        syncContentAlign();
        syncNavArrows();
        syncPrettyScrollbar();
        syncModelHide();
        syncSpinStyle();
        syncTabStyle();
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
        // 若上次记着「左栏收起」，在首帧就把左栏隐身，等复原逻辑跑完再露出，
        // 避免刷新时先展开再收起的那一下闪动（原生单会话不会这样）。
        try {
          sidebarBootRelease = beginSidebarBootGuard();
        } catch (e) {
          console.warn(LOG, 'sidebar boot guard failed:', e?.message ?? e);
        }
        // 侧栏收起清轨是纯 DOM 功能，不依赖 slot/remote：先挂上，
        // disposer 交给本插件 fiber，插件卸载时完整还原宿主样式。
        try {
          installCollapsedRail(ctx, sources);
        } catch (e) {
          console.warn(LOG, 'rail: setup failed:', e?.message ?? e);
        }
        // 会话标签页导航：同为纯 DOM 注入能力（不占 slot），设置页「导航」开关控制。
        try {
          installSessionTabBar(ctx, sources);
        } catch (e) {
          console.warn(LOG, 'tabbar: setup failed:', e?.message ?? e);
        }
        // 嵌入面板主题同步：纯 DOM 能力，修「第三方 iframe 面板不跟宿主题」的坑。
        try {
          installEmbedThemeSync(ctx);
        } catch (e) {
          console.warn(LOG, 'embed theme sync: setup failed:', e?.message ?? e);
        }
        // 挂载自己的 Remote namespace，然后在内层 ctx.inject 里拿 remote face。
        // 宿主旧版本（未重启）缺少媒体 RPC 时，完整版 $mount 会 validateContribution 失败，
        // 回退到不含媒体方法的 BASE 版，保证插件其余功能照常激活；重启宿主后走完整版。
        let disposeRemote = null;
        try {
          disposeRemote = await ctx.remote.$mount(TYPERT_REMOTE);
        } catch (e) {
          try {
            disposeRemote = await ctx.remote.$mount(TYPERT_REMOTE_NO_TABMENU);
            console.warn(LOG, 'remote mounted without tab-menu RPC (host needs restart for trash-plugin toggle):', e?.message ?? e);
          } catch (e2) {
            console.warn(LOG, 'remote full mount failed, fallback to base (host needs restart?):', e2?.message ?? e2);
            disposeRemote = await ctx.remote.$mount(TYPERT_REMOTE_BASE);
          }
        }
        ctx.effect(() => () => { void disposeRemote(); }, 'dsh-cockpit remote mount');
        await ctx.inject(['slots', 'remote', `remote.${NS}`, 'uiConversation'], (rctx) => {
          const face = rctx.remote?.[NS];
          registerSlots(rctx, face, sources);
          if (!sources.sessions || !sources.workspaces) store.load(face); // 官方 store 缺失才首次拉数
          // 跨浏览器/客户端状态同步：profile 侧 state.json 为准，本地缓存辅助。
          // 注意：绝不能在 startStateSync 之前跑 normalize*——那时 hostRawState 还是空的，
          // 会拿默认值误判「多个导航总开关同开」并往共享 state.json 写值（导航来回跳根因）。
          // 收敛放到 startStateSync 内部、拿到 profile 权威值之后再跑。
          try {
            void startStateSync(face);
          } catch (e) {
            console.warn(LOG, 'state sync setup failed:', e?.message ?? e);
          }
        });
      },
    };
  },
});
