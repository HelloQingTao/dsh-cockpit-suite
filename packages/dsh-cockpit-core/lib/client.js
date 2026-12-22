window.__ModuleLoader__.load({
  id: 'dsh-cockpit-core',
  factory(require) {
    const React = require('react');
    const { createElement: h, useState, useEffect, useLayoutEffect, useRef, useId, useCallback } = React;

    const NS = 'dsh-cockpit';
    const SERVICE = 'CockpitService';
    const LOG = `[${NS}]`;

    // 模块级保存 host ctx：navArrows / 历史消息等纯 DOM 能力在 factory 作用域里，
    // 拿不到 apply(ctx) 注入的服务；在 apply 里赋值后即可 readService(moduleCtx,'sessions') 读会话事件源。
    let moduleCtx = null;

    // 队列行注入按钮统一按此顺序排（左→右）：盾 → 分叉 → 播放 → 取回 → 宿主原生按钮。
    // 这三个按钮各由独立 useEffect 注入，不能各插 actions.firstChild（顺序会随 effect
    // 执行/重跑次序乱跳）；改为按目标顺序找「排在自己后面且已存在的注入按钮」作锚点，
    // 没有则插到第一个宿主原生按钮前 —— 任意插入次序都收敛成同一顺序。
    const QV_BTN_ORDER = ['mark', 'fork', 'run', 'pull'];
    const insertQvAction = (actions, btn, myKey) => {
      const myIdx = QV_BTN_ORDER.indexOf(myKey);
      let anchor = null;
      for (let i = myIdx + 1; i < QV_BTN_ORDER.length && !anchor; i += 1) {
        anchor = actions.querySelector(`[data-${NS}-qv-${QV_BTN_ORDER[i]}]`);
      }
      if (!anchor) {
        anchor = Array.from(actions.querySelectorAll('button')).find(
          (b) => !QV_BTN_ORDER.some((k) => b.hasAttribute(`data-${NS}-qv-${k}`))) || null;
      }
      actions.insertBefore(btn, anchor);
    };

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
        'save.button': 'Save',
        'save.dirty': 'Unsaved changes',
        'save.saved': 'All changes saved',
        'save.menu.title': 'Save appearance settings',
        'save.onlyCurrent': 'Save to current [{mode}] only',
        'save.onlyCurrent.sub': 'Applies when system appearance is {mode}',
        'save.both': 'Save to both configurations',
        'save.both.sub': 'Apply these appearance settings to light and dark',
        'save.mode.dark': 'Dark',
        'save.mode.light': 'Light',
        'settings.group.nav': 'Sessions & navigation',
        'settings.group.nav.desc': 'Switching, session identity, jump arrows',
        'settings.group.enhance': 'Session boost',
        'settings.group.enhance.desc': 'Capsule, composer, models, resume, side-by-side, queue',
        'settings.group.search': 'Search & quotes',
        'settings.group.search.desc': 'Content/file search, quote selection',
        'settings.group.theme': 'Appearance',
        'settings.group.theme.desc': 'Colors, texture, wallpaper, bubbles, interface details',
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
        'settings.sec.navArrows': 'Jump arrows & history',
        'settings.sec.extras': 'Header extras',
        'settings.sec.rail': 'Left panel settings',
        'settings.sec.tint': 'Session identity',
        'settings.sec.capsule': 'Task capsule',
        'settings.sec.composer': 'Input box',
        'settings.sec.composerVisual': 'Composer appearance',
        'settings.sec.composerBorder': 'Bottom input box',
        'settings.sec.composerIndicator': 'Composer indicator',
        'settings.sec.composerIndicator.desc': 'Animated rider in the composer dock',
        'settings.bikerider.show': 'Show bike rider',
        'settings.bikerider.character': 'Character',
        'settings.bikerider.motion': 'Motion',
        'settings.bikerider.position': 'Position',
        'settings.bikerider.position.dock': 'Dock',
        'settings.bikerider.position.above': 'Above input',
        'settings.bikerider.unavailable': 'The bike-rider plugin is not loaded',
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
        'settings.chip.railNew': 'New session button',
        'settings.chip.railWork': 'Workspace function buttons',
        'settings.chip.railCollapse': 'Menu buttons (sidebar collapsed)',
        'settings.chip.rightbar': 'Top bar buttons',
        'settings.chip.sessionHeader': 'Session header buttons',
        'settings.chip.composer': 'Composer bottom buttons',
        'settings.chip.composer.desc': 'Material of the icon buttons at the bottom of the composer.',
        'settings.chip.navArrow': 'Message jump arrows material',
        'settings.chip.navArrow.desc': 'Material of the pair of jump-to-message arrows above the composer.',
        'settings.sec.detail': 'Interface details',
        'settings.sec.gallery': 'Plugin gallery',
        'settings.sec.gallery.desc': 'Turn a plugin on here; others open their own settings.',
        'settings.plugins.badge': 'Plugin',
        'settings.plugins.builtin': 'Built in',
        'settings.plugins.configure': 'Configure',
        'settings.plugins.extConfig': 'Extension settings',
        'settings.plugins.sample': 'Preview placeholder',
        'settings.plugins.note': 'Takes effect after restarting dsh web.',
        'settings.plugins.readme': 'README',
        'settings.plugins.readmeFull': 'View full README ↗',
        'settings.plugins.repo': 'GitHub ↗',
        'settings.plugins.badgeSoon': 'Coming soon',
        'settings.plugins.notInstalled': 'Not installed',
        'settings.plugins.toggleFailed': 'Could not change this plugin. Restart dsh web and try again.',
        'settings.plugins.install': 'Install',
        'settings.plugins.installing': 'Installing…',
        'settings.plugins.installTitle': 'Install this plugin?',
        'settings.plugins.installDesc': 'Adds it to this profile and enables it. Takes effect after restarting dsh web; you can remove it from the plugin manager later.',
        'settings.plugins.installConfirm': 'Install',
        'settings.plugins.installOk': 'Installed. Restart dsh web to activate it.',
        'settings.plugins.installAlready': 'Already installed — restart dsh web to activate it.',
        'settings.plugins.installIncompatible': 'This plugin does not support this DSH version.',
        'settings.plugins.installFailed': 'Install failed: {reason}',
        'settings.plugins.disableTitle': 'Disable this plugin?',
        'settings.plugins.disableDesc': 'It will stop working right away, but stays installed — you can switch it back on any time.',
        'settings.plugins.disableConfirm': 'Disable',
        'settings.plugins.disableOk': 'Disabled.',
        'settings.plugins.name.sessionbin': 'Session bin',
        'settings.plugins.name.webseek': 'WebSeek',
        'settings.plugins.name.markdownfence': 'Markdown Fence',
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
        'settings.imageMarkers.title': 'Image position markers',
        'settings.imageMarkers.desc': 'Paste or drag in an image and a [Image N] marker is inserted at the cursor, so your text and images keep their insertion order; deleting one image renumbers the rest automatically.',
        'settings.imageMarkers.marker': 'Image {n}',
        'settings.navArrows.prevMine': 'Previous message I sent',
        'settings.navArrows.nextMine': 'Next message I sent',
        'settings.navHistory.title': 'Message history button',
        'settings.navHistory.desc': 'Adds a button below the two jump arrows. Hover or click it to list every message you sent in this session (oldest first); click one to drop it back into the composer.',
        'settings.navKeyHistory.title': '↑/↓ in the composer to recall history',
        'settings.navKeyHistory.desc': 'When the composer is empty (or you are already browsing history), ↑ recalls your previous message into the composer and ↓ steps forward again. Normal typing and multi-line caret movement are untouched.',
        'navHistory.button': 'Message history',
        'navHistory.title': 'Messages you sent',
        'navHistory.empty': 'No messages sent yet',
        'navHistory.image': '[Image message]',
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
        'settings.railGlass.title': 'Left sidebar glass backing',
        'settings.railGlass.desc': 'Only the left sidebar gets a frosted glass backing, to soften the wallpaper and keep text readable. Does not affect the center conversation area. On by default.',
        'settings.railGlass.material.title': 'Glass material',
        'settings.railGlass.material.desc': 'Same material library as bubbles and the input box.',
        'settings.railGlass.independent.title': 'Ignore global texture',
        'settings.railGlass.independent.desc': 'When on, the sidebar shows only this glass material and no longer gets the global texture (dots, paper, grain). On by default.',
        'settings.railGlass.tune': 'Substrate intensity and blur',
        'settings.railGlass.reset': 'Reset',
        'settings.railGlass.alpha': 'Substrate intensity',
        'settings.railGlass.blur': 'Blur',
        'settings.sidebarEdge.title': 'Right edge auto keep visible',
        'settings.sidebarEdge.desc': 'Keep the divider at the right edge of the left sidebar clearly visible on any wallpaper or theme. On by default; turn off to use the host default line.',
        'settings.sidebarKeep.title': 'Remember collapsed sidebar after refresh',
        'settings.sidebarKeep.desc': 'Restore whether the left sidebar was collapsed or expanded after a page refresh; turn off to always start expanded.',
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
        'queueVault.drag.tip': 'Drag to reorder',
        'queueVault.drag.failed': 'Reorder failed — nothing was changed',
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
        'theme.fx.grid': 'Grid press glass',
        'theme.fx.flow': 'Ripple frost glass',
        'theme.material.follow': 'Follow system material',
        'theme.material.grid': 'Prism grid',
        'theme.material.flow': 'Texture flow',
        'theme.material.followDesc': 'Follows the global theme effect',
        'theme.material.gridDesc': 'Fine prism relief emboss',
        'theme.material.flowDesc': 'Natural flowing texture',
        'bubble.material.title': 'Material',
        'bubble.material.desc': 'Glass material of the bubble background only.',
        'composer.material.title': 'Material',
        'composer.material.desc': 'Glass material of the composer background only.',
        'composer.material.independent.title': 'Ignore global texture',
        'composer.material.independent.desc': 'When on, the composer shows only this material and no longer gets the global texture. Off by default.',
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
        'theme.bg.pixel.title': 'Pixel style',
        'theme.bg.pixel.pines': 'Pines in Mist',
        'theme.bg.pixel.starfall': 'Indigo Starfall',
        'theme.bg.pixel.ridges': 'Violet Ridges',
        'theme.bg.pixel.dunes': 'Amber Dunes',
        'theme.bg.pixel.fireflies': 'Tundra Fireflies',
        'theme.bg.pixel.tide': 'Deep Tide',
        'theme.bg.pixel.grid': 'Pixel grid',
        'theme.bg.pixel.gridDesc': 'Overlay a fine grid on the pixel wallpaper.',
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
        'about.version': 'Version',
        'about.star': 'Star on GitHub',
        'about.issue': 'Open an issue',
        'about.note': 'Questions or ideas? Issues and stars are both welcome.',
        'about.feat.nav': 'Title-bar switching',
        'about.feat.nav.desc': '📁 Click the workspace name, ⌄ click the session name — works even with the sidebar collapsed.',
        'about.feat.capsule': 'Task capsule',
        'about.feat.capsule.desc': 'Hover to expand task status; click to pin it below the title bar.',
        'about.feat.mirror': 'Side-by-side sessions',
        'about.feat.mirror.desc': 'Drag a session from the left rail to the right to view several sessions side by side.',
        'about.feat.search': 'In-session search',
        'about.feat.search.desc': 'Search icon at the top-right of the title bar: full-text matches, highlights, jump one by one.',
        'about.feat.vault': 'Queue vault',
        'about.feat.vault.desc': 'After a restart, click the alert to review queued messages and restore them selectively or all at once (images included).',
        'about.feat.resume': 'Auto-resume',
        'about.feat.resume.desc': 'Auto-resume after a restart, a 429 rate limit, or a turn that ended abnormally (not a normal finish or your manual stop).',
        'about.plugin.webseek': 'Import a public share link as a real session',
        'about.plugin.keeper': 'Inventory, update, enable/disable and import/export plugins',
        'about.plugin.lightbox': 'Zoom, copy, download and multi-image switching in the image viewer',
        'about.plugin.markdownfence': 'Render fenced Markdown blocks into rich styled content',
        'about.plugin.railist': 'Unified rail for the sidebar panels',
        'about.plugin.railzero': 'Zero the collapsed left sidebar',
        'about.plugin.arranger': 'Drag-to-sort and custom groups for settings sections',
        'about.plugin.fallback': 'Auto-switch to the next model on limits or rate limits',
        'about.plugin.multifolder': 'Secondary folders managed from the + menu, reference with @',
        'about.plugin.globalprompt': 'Global instructions panel for DSH web',
        'about.plugin.powermenu': 'Power button in the settings header to refresh, restart or shut down the service',
        'about.plugin.bikerider': 'An animated bike rider in the composer that reacts to the session state',
      },
      zh: {
        'settings.nav': 'Cockpit',
        'settings.title': 'Cockpit',
        'settings.subtitle': '会话标题旁的工作区/会话快切导航，以及会话标题栏右侧的任务胶囊（悬浮展开、点击固定）。',
        'save.button': '保存',
        'save.dirty': '有未保存的改动',
        'save.saved': '已全部保存',
        'save.menu.title': '保存外观设置',
        'save.onlyCurrent': '仅保存到当前【{mode}】配置',
        'save.onlyCurrent.sub': '系统外观为{mode}时自动套用',
        'save.both': '保存到两个配置',
        'save.both.sub': '这套外观在浅色和深色下都生效',
        'save.mode.dark': '深色',
        'save.mode.light': '浅色',
        'settings.group.nav': '会话导航',
        'settings.group.nav.desc': '切换方式、会话标识、跳转箭头',
        'settings.group.enhance': '会话增强',
        'settings.group.enhance.desc': '胶囊、输入框、模型、保护、并排、队列',
        'settings.group.search': '搜索与引用',
        'settings.group.search.desc': '内容/文件名搜索、划选引用',
        'settings.group.theme': '主题外观',
        'settings.group.theme.desc': '主题色、质感、壁纸、气泡、界面细节',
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
        'settings.sec.navArrows': '跳转箭头与历史',
        'settings.sec.extras': '标题栏附加项',
        'settings.sec.rail': '左侧栏设定',
        'settings.sec.tint': '会话标识',
        'settings.sec.capsule': '任务胶囊',
        'settings.sec.composer': '输入框设定',
        'settings.sec.composerVisual': '输入框外观',
        'settings.sec.composerBorder': '底部输入框',
        'settings.sec.composerIndicator': '会话指示器',
        'settings.sec.composerIndicator.desc': '输入框下方指示器里的骑行动画',
        'settings.bikerider.show': '显示骑车小人',
        'settings.bikerider.character': '角色',
        'settings.bikerider.motion': '动效',
        'settings.bikerider.position': '位置',
        'settings.bikerider.position.dock': '底部指示器',
        'settings.bikerider.position.above': '输入框上方',
        'settings.bikerider.unavailable': '骑车小人插件未加载',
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
        'settings.chip.railNew': '新会话按钮',
        'settings.chip.railWork': '工作区功能按钮',
        'settings.chip.railCollapse': '侧边栏收起后菜单按钮',
        'settings.chip.rightbar': '顶部栏按钮',
        'settings.chip.sessionHeader': '会话标题栏按钮',
        'settings.chip.composer': '输入框底部按钮',
        'settings.chip.composer.desc': '输入框底部那排图标按钮的材质。',
        'settings.chip.navArrow': '导航箭头按钮',
        'settings.chip.navArrow.desc': '输入框上方那对跳转消息箭头按钮的材质。',
        'settings.sec.detail': '界面细节',
        'settings.sec.gallery': '插件画廊',
        'settings.sec.gallery.desc': '在这里直接开关；其余插件点开各自的设置项。',
        'settings.plugins.badge': '增强插件',
        'settings.plugins.builtin': '已内置',
        'settings.plugins.configure': '配置',
        'settings.plugins.extConfig': '扩展配置',
        'settings.plugins.sample': '示例图占位',
        'settings.plugins.note': '装插件后需重启 dsh web 生效。',
        'settings.plugins.readme': 'README',
        'settings.plugins.readmeFull': '查看完整 README ↗',
        'settings.plugins.repo': 'GitHub ↗',
        'settings.plugins.badgeSoon': '即将发布',
        'settings.plugins.notInstalled': '未安装',
        'settings.plugins.toggleFailed': '切换失败：请重启 dsh web 后再试。',
        'settings.plugins.install': '安装',
        'settings.plugins.installing': '安装中…',
        'settings.plugins.installTitle': '安装这个插件？',
        'settings.plugins.installDesc': '会把它加进当前 profile 并启用，装完需重启 dsh web 生效；之后可在插件管理处卸载。',
        'settings.plugins.installConfirm': '安装',
        'settings.plugins.installOk': '已安装，重启 dsh web 后生效。',
        'settings.plugins.installAlready': '已安装，重启 dsh web 后生效。',
        'settings.plugins.installIncompatible': '该插件不支持当前 DSH 版本。',
        'settings.plugins.installFailed': '安装失败：{reason}',
        'settings.plugins.disableTitle': '停用这个插件？',
        'settings.plugins.disableDesc': '停用后功能会立即失效，但不会卸载；随时可以再打开。',
        'settings.plugins.disableConfirm': '停用',
        'settings.plugins.disableOk': '已停用。',
        'settings.plugins.name.sessionbin': '会话回收站',
        'settings.plugins.name.webseek': 'WebSeek 联网搜索',
        'settings.plugins.name.markdownfence': 'Markdown 增强',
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
        'settings.imageMarkers.title': '图片位置标记',
        'settings.imageMarkers.desc': '粘贴或拖入图片时，在光标处插入 [图片N] 标记，文字和图片保持插入顺序；删掉一张图片，后面的标记自动重编号。',
        'settings.imageMarkers.marker': '图片{n}',
        'settings.navArrows.prevMine': '上一条我发的消息',
        'settings.navArrows.nextMine': '下一条我发的消息',
        'settings.navHistory.title': '历史消息按钮',
        'settings.navHistory.desc': '在两个箭头下方加一个按钮，悬浮或点击列出本会话我发过的所有消息（按发送顺序，最新在最下），点一条即可放回输入框。',
        'settings.navKeyHistory.title': '输入框 ↑/↓ 调出历史',
        'settings.navKeyHistory.desc': '输入框为空（或正在浏览历史）时，按 ↑ 把上一条我发的消息调进输入框、按 ↓ 往前走；平时打字和多行移动光标不受影响。',
        'navHistory.button': '历史消息',
        'navHistory.title': '我发过的消息',
        'navHistory.empty': '还没有发过消息',
        'navHistory.image': '[图片消息]',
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
        'settings.railGlass.title': '左侧栏玻璃衬底',
        'settings.railGlass.desc': '只给左侧栏铺一层磨砂玻璃衬底，柔化壁纸、让文字更清楚；不影响中间会话区。默认打开。',
        'settings.railGlass.material.title': '玻璃材质',
        'settings.railGlass.material.desc': '与气泡、输入框同一套公共材质库。',
        'settings.railGlass.independent.title': '不跟随全局质感',
        'settings.railGlass.independent.desc': '打开后左侧栏只显示这里的玻璃材质，不再叠加全局质感（网点/纸纹等）；默认打开。',
        'settings.railGlass.tune': '衬底浓度与模糊',
        'settings.railGlass.reset': '恢复默认',
        'settings.railGlass.alpha': '衬底浓度',
        'settings.railGlass.blur': '模糊',
        'settings.sidebarEdge.title': '右侧边自动保持可见',
        'settings.sidebarEdge.desc': '让左侧栏右缘的分割线在任何壁纸/主题下都清晰可见；默认打开，关闭则回到宿主原样细线。',
        'settings.sidebarKeep.title': '刷新后保留侧栏收起状态',
        'settings.sidebarKeep.desc': '记住上次收起/展开左栏的状态，刷新后自动恢复；关闭则每次刷新都按默认展开。',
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
        'queueVault.drag.tip': '拖动调整队列顺序',
        'queueVault.drag.failed': '重排失败，未做任何改动',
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
        'theme.fx.grid': '四棱小格子',
        'theme.fx.flow': '流纹微凸',
        'theme.material.follow': '跟随系统材质',
        'theme.material.grid': '四棱折射',
        'theme.material.flow': '肌理流纹',
        'theme.material.followDesc': '随全局主题效果自动变化',
        'theme.material.gridDesc': '细密四棱折射压花',
        'theme.material.flowDesc': '自然肌理流动纹路',
        'bubble.material.title': '材质',
        'bubble.material.desc': '气泡背景的玻璃材质，只作用于气泡。',
        'composer.material.title': '材质',
        'composer.material.desc': '输入框背景的玻璃材质，只作用于输入框。',
        'composer.material.independent.title': '不跟随全局质感',
        'composer.material.independent.desc': '打开后输入框只显示这里的材质，不再叠加全局质感；默认关闭。',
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
        'theme.bg.pixel.title': '像素风格',
        'theme.bg.pixel.pines': '松影青雾',
        'theme.bg.pixel.starfall': '靛蓝星瀑',
        'theme.bg.pixel.ridges': '暮紫层峦',
        'theme.bg.pixel.dunes': '琥珀沙丘',
        'theme.bg.pixel.fireflies': '苔原萤火',
        'theme.bg.pixel.tide': '深潮微光',
        'theme.bg.pixel.grid': '像素网格',
        'theme.bg.pixel.gridDesc': '在像素壁纸上叠一层细网格。',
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
        'about.version': '版本',
        'about.star': '去 GitHub 点 Star',
        'about.issue': '提 Issue',
        'about.note': '有问题或想法？欢迎提 Issue 或建议，也欢迎顺手点个 Star 🙌',
        'about.feat.nav': '标题栏快切',
        'about.feat.nav.desc': '📁 点工作区名、⌄ 点会话名即可切换；侧栏收起后照样用。',
        'about.feat.capsule': '任务胶囊',
        'about.feat.capsule.desc': '悬停展开任务状态，点一下固定到标题下方。',
        'about.feat.mirror': '并排会话',
        'about.feat.mirror.desc': '把左侧会话行拖到右侧，最多多个会话左右并排对照。',
        'about.feat.search': '会话内搜索',
        'about.feat.search.desc': '标题栏右上角的搜索图标，全文匹配、高亮、逐条跳。',
        'about.feat.vault': '队列保险箱',
        'about.feat.vault.desc': '重启后点提醒，逐条查看、挑着放回，或一键全部放回（含图片）。',
        'about.feat.resume': '自动继续',
        'about.feat.resume.desc': '重启 / 429 限流 / 回合非正常结束（不是正常完成、也不是你手动停）时，按设置自动继续。',
        'about.plugin.webseek': '把公开分享链接导入成真实会话',
        'about.plugin.keeper': '盘点、批量更新、启停与导出导入插件',
        'about.plugin.lightbox': '图片查看支持缩放、复制、下载与多图切换',
        'about.plugin.markdownfence': '把对话里的 Markdown 围栏渲染成富样式内容',
        'about.plugin.railist': '统一整理侧栏面板与排序',
        'about.plugin.railzero': '收起侧栏后彻底清空左轨',
        'about.plugin.arranger': '给设置页分区加拖拽排序与自定义分组',
        'about.plugin.fallback': '模型限额或限流时自动切下一个继续',
        'about.plugin.multifolder': '副工作目录：输入框「+」里管理，@ 直接引用',
        'about.plugin.globalprompt': '全局指令面板',
        'about.plugin.powermenu': '设置页右上角电源按钮，刷新 / 重启 / 关闭服务',
        'about.plugin.bikerider': '输入框里骑车的小人，随会话状态动起来',
      },
    };

    function t(key, vars) {
      const lang =
        typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('zh') ? 'zh' : 'en';
      let s = STRINGS[lang][key] ?? STRINGS.en[key] ?? key;
      if (vars) {
        for (const k of Object.keys(vars)) s = String(s).split(`{${k}}`).join(String(vars[k]));
      }
      return s;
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
        // 与 host 半 galleryStatus()（零参数）对名：查询画廊里各包在本 profile 的安装/启用状态。
        [`${NS}/galleryStatus`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [],
          result: { mode: 'strict', typeSymbol: `${NS}#galleryStatus:result`, create: () => ({}) },
        },
        // 与 host 半 gallerySetEnabled(name, enable) 对名：按包名装/启/停画廊条目。
        [`${NS}/gallerySetEnabled`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [
            { name: 'name', source: 'json', codec: jsonCodec(`${NS}#gallerySetEnabled:name`) },
            { name: 'enable', source: 'json', codec: jsonCodec(`${NS}#gallerySetEnabled:enable`) },
          ],
          result: { mode: 'strict', typeSymbol: `${NS}#gallerySetEnabled:result`, create: () => ({}) },
        },
        // 与 host 半 reorderQueue(sessionId, orderJson) 对名：按给定 id 顺序重排队列（next-turn）。
        [`${NS}/reorderQueue`]: {
          service: SERVICE,
          invocation: { kind: 'direct' },
          parameters: [
            { name: 'sessionId', source: 'json', codec: jsonCodec(`${NS}#reorderQueue:sessionId`) },
            { name: 'orderJson', source: 'json', codec: jsonCodec(`${NS}#reorderQueue:orderJson`) },
          ],
          result: { mode: 'strict', typeSymbol: `${NS}#reorderQueue:result`, create: () => ({}) },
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
    // 旧宿主回退链：新增 RPC 未重启的宿主没有它，直接全量 $mount
    // 会 validateContribution 失败 → 整条插件不激活。故按「缺失能力」逐级剔除：
    //   NO_GALLERY            仅缺画廊装/启/停 RPC（插件是新的、宿主还没重启）
    //   NO_GALLERY_NO_REORDER 再缺重排 RPC
    //   NO_GALLERY_MIN        再缺「移入回收站」页签菜单 RPC 与壁纸媒体三 RPC（最旧宿主）
    // 任一降级只是对应能力缺席，其余功能照常；重启宿主后自动回到完整版。
    const TYPERT_REMOTE_NO_GALLERY = {
      package: NS,
      descriptors: buildRemoteDescriptors([
        `${NS}/galleryStatus`,
        `${NS}/gallerySetEnabled`,
      ]),
    };
    const TYPERT_REMOTE_NO_GALLERY_NO_REORDER = {
      package: NS,
      descriptors: buildRemoteDescriptors([
        `${NS}/galleryStatus`,
        `${NS}/gallerySetEnabled`,
        `${NS}/reorderQueue`,
      ]),
    };
    const TYPERT_REMOTE_NO_GALLERY_MIN = {
      package: NS,
      descriptors: buildRemoteDescriptors([
        `${NS}/galleryStatus`,
        `${NS}/gallerySetEnabled`,
        `${NS}/reorderQueue`,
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
      sidebarKeepCollapsed: `${NS}.sidebarKeepCollapsed`,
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
      navHistory: `${NS}.navHistory`,
      navKeyHistory: `${NS}.navKeyHistory`,
      convSearch: `${NS}.convSearch`,
      prettyScrollbar: `${NS}.prettyScrollbar`,
      embedThemeSync: `${NS}.embedThemeSync`,
      draftKeep: `${NS}.draftKeep`,
      draftRepair: `${NS}.draftRepair`,
      imageMarkers: `${NS}.imageMarkers`,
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
      themeBubbleMaterial: `${NS}.themeBubbleMaterial`, // 气泡材质：follow/grid/flow（只作用于气泡）
      themeComposerMaterial: `${NS}.themeComposerMaterial`, // 输入框材质：follow/grid/flow（只作用于输入框）
      // 输入框材质独立：默认开 → 输入卡从全局质感名单剔除，只显示自己的材质（不复刻「材质被质感盖掉」）
      themeComposerMaterialIndependent: `${NS}.themeComposerMaterialIndependent`,
      // 左侧栏玻璃衬底：默认开；不透明度/模糊可调；材质取自公共库（follow/grid/flow）
      railGlassBacking: `${NS}.railGlassBacking`,
      railGlassAlpha: `${NS}.railGlassAlpha`,
      railGlassBlur: `${NS}.railGlassBlur`,
      railGlassMaterial: `${NS}.railGlassMaterial`,
      // 左侧栏材质独立：默认开 → 该表面从全局质感名单剔除，只显示自己的玻璃材质
      railGlassIndependent: `${NS}.railGlassIndependent`,
      // 侧栏右缘分割线「自动保持可见」独立开关：默认开；关闭则回到宿主原样细线（不接管）
      sidebarEdgeGuard: `${NS}.sidebarEdgeGuard`,
      themeComposerChip: `${NS}.themeComposerChip`,
      // 按钮材质分组（每组独立挑材质，统一取自公共材质库 CHIP_MATERIALS）
      themeHeaderChip: `${NS}.themeHeaderChip`, // 会话功能栏（会话顶部标题栏按钮）
      themeRightbarChip: `${NS}.themeRightbarChip`, // 右侧栏顶部按钮
      themeRailNewChip: `${NS}.themeRailNewChip`, // 左侧栏·新会话按钮
      themeRailWorkChip: `${NS}.themeRailWorkChip`, // 左侧栏·工作区功能按钮
      themeRailCollapseChip: `${NS}.themeRailCollapseChip`, // 左侧栏·收起后菜单按钮（含收起态工作区按钮）
      themeNavArrowChip: `${NS}.themeNavArrowChip`, // 会话导航箭头（输入框上方那对 ↑↓ 跳转按钮）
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
      themePixelGrid: `${NS}.themePixelGrid`,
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
    // 是否已从 profile 权威 state 同步完成：侧栏「复原收起」必须等它为 true 再判，
    // 否则首屏 hostRawState 为空、readBoolPref 回落 false，会把「收起」误判成「展开」（原 bug）。
    let stateSynced = false;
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

    // ============ 深浅分档：外观草稿层（设置页编辑即时预览，Save 才落盘） ============
    // 浅色配置用原键 K；深色配置用镜像键 K + '.dark'（不存在则回退读浅色键 → 老配置零迁移）。
    // 仅「外观类」pref 参与：按钮材质 / 预设颜色·主题 / 壁纸·预设壁纸 / 效果·质感·发光 /
    //   点阵 / 输入框边框 / 右栏背景 / 气泡底色 / 标签样式 / composerMask。
    // 功能键（导航/轨道/胶囊/会话搜索/引用/队列/头像…）不在此列，天然不分档、不受草稿影响。
    // 图库数据类（themeBgImages / themeBgLiveMeta / themeBgLiveStatic）共用，不分档。
    const DARK_SUFFIX = '.dark';
    const APPEARANCE_KEYS = new Set([
      PREF_KEYS.themeColor, PREF_KEYS.themeColorEnabled, PREF_KEYS.themeEffect,
      PREF_KEYS.themeTexture, PREF_KEYS.themeGlow, PREF_KEYS.themeComposerBorder,
      PREF_KEYS.themeComposerChip, PREF_KEYS.themeHeaderChip, PREF_KEYS.themeRightbarChip,
      PREF_KEYS.themeRailNewChip, PREF_KEYS.themeRailWorkChip, PREF_KEYS.themeRailCollapseChip,
      PREF_KEYS.themeNavArrowChip,
      PREF_KEYS.rightbarBacking, PREF_KEYS.themeBgEnabled, PREF_KEYS.themePresetsEnabled,
      PREF_KEYS.themeBgPreset, PREF_KEYS.themeBgImage, PREF_KEYS.themeBgOpacity,
      PREF_KEYS.themeBgBlur, PREF_KEYS.themeBgLiveId, PREF_KEYS.themeBgImageVeil,
      PREF_KEYS.themeBgVideoVeil, PREF_KEYS.themeDotSpacing, PREF_KEYS.themeDotOpacity,
      PREF_KEYS.composerMask, PREF_KEYS.themeBubbleBg, PREF_KEYS.themeTabStyle,
    ]);
    const draftMap = new Map(); // 当前编辑档的草稿：K -> value（未落盘）
    let draftSessionActive = false; // 设置页打开期间为 true；关闭时回滚草稿
    let draftDirty = false;
    let currentDark = null; // null = 未初始化；深浅 observer 切换时刷新
    const draftListeners = new Set();
    function effectiveDark() {
      if (currentDark === null) currentDark = hostThemeIsDark();
      return currentDark;
    }
    function emitDraft() {
      for (const fn of draftListeners) { try { fn(); } catch (e) { /* ignore */ } }
    }
    function draftSubscribe(fn) {
      draftListeners.add(fn);
      try { fn(); } catch (e) { /* ignore */ }
      return () => draftListeners.delete(fn);
    }
    function beginDraftSession() {
      draftSessionActive = true;
      draftMap.clear();
      draftDirty = false;
      emitDraft();
    }
    function endDraftSession(rollback) {
      const had = draftMap.size > 0;
      draftSessionActive = false;
      draftMap.clear();
      draftDirty = false;
      emitDraft();
      if (rollback && had) emitPref(); // 关闭未保存 → 回到落盘值
    }
    // 草稿期写外观键：只进内存、即时预览，不落盘
    function setDraftValue(key, value) {
      let raw;
      try { raw = JSON.stringify(value); } catch { raw = null; }
      if (raw === undefined) raw = 'null';
      let readKey = key;
      if (effectiveDark() && hostRawState.has(key + DARK_SUFFIX)) readKey = key + DARK_SUFFIX;
      const committed = hostRawState.get(readKey);
      // 改回当前生效值 → 视为无改动
      if (committed === raw || (committed == null && raw === 'null')) draftMap.delete(key);
      else draftMap.set(key, value);
      draftDirty = draftMap.size > 0;
      emitPref(key); // 即时预览：各 apply 按 key 重绘，readPref 命中草稿
      emitDraft(); // Save 按钮刷新
    }
    // Save：把草稿按 mode 落盘（'current' 仅当前档 / 'both' 两个档）
    function saveDraft(mode) {
      if (!draftSessionActive || draftMap.size === 0) return;
      const dark = effectiveDark();
      for (const [key, value] of draftMap) {
        const targets = mode === 'both' ? [key, key + DARK_SUFFIX] : [dark ? key + DARK_SUFFIX : key];
        for (const t of targets) commitPrefQuiet(t, value);
      }
      draftMap.clear();
      draftDirty = false;
      emitDraft();
      emitPref(); // 无 key → 各 apply 全量重绘，读新落盘值
    }
    // 深浅切换：丢弃未保存草稿（属于旧档）+ 全量重绘读新档值
    function onAppearanceModeChange() {
      const dark = hostThemeIsDark();
      if (dark === currentDark) return;
      currentDark = dark;
      if (draftSessionActive && draftMap.size > 0) {
        draftMap.clear();
        draftDirty = false;
      }
      emitDraft();
      emitPref();
    }

    function readPref(key, fallback) {
      try {
        // 草稿优先（设置页编辑中的外观值，即时预览）
        if (draftSessionActive && draftMap.has(key)) return draftMap.get(key);
        // 深色档：外观键优先读镜像键（不存在则回退浅色键）
        let readKey = key;
        if (APPEARANCE_KEYS.has(key) && effectiveDark() && hostRawState.has(key + DARK_SUFFIX)) {
          readKey = key + DARK_SUFFIX;
        }
        // 只读 profile 侧 state.json 的镜像（hostRawState）。绝不再读 localStorage：
        // 它按浏览器 + origin 隔离、不认 profile，多个 profile 实例共用同一 origin 时，
        // 读它就会把别的 profile 的值串进来（侧栏宽度横跳、背景反复重绘）。
        // 首屏 hostRawState 尚未同步时短暂用 fallback，startStateSync 完成后 emitPref 重绘为权威值。
        const raw = hostRawState.get(readKey);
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
    // 首次安装（空 state）默认只开标题栏导航：rail/tab 默认关，三导航互斥只生效一个。
    // 只影响没有存档值的新用户；已存档（用过/改过设置）的用户值由 normalizeNavMasters
    // 的 present-only 策略保留，绝不覆盖。
    const NAV_MASTER_DEFAULTS = { nav: true, rail: false, tab: false };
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

    /** 真正落盘单个 pref（不广播）。Save 批量写入时用它，写完后统一 emitPref() 一次性重绘。 */
    function commitPrefQuiet(key, value) {
      let raw;
      try {
        raw = JSON.stringify(value);
      } catch {
        raw = null;
      }
      if (raw === undefined) raw = 'null';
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
    }

    function writePref(key, value) {
      // 深浅分档：设置页打开期间，外观键写入内存草稿（即时预览），不落盘；Save 时才落盘。
      // 功能键不受影响，仍立即落盘（导航/轨道等需要马上生效，也不该被 Save 卷入）。
      if (draftSessionActive && APPEARANCE_KEYS.has(key)) {
        setDraftValue(key, value);
        return;
      }
      commitPrefQuiet(key, value);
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
      // 权威值已就绪：置位后再广播，侧栏复原逻辑在 emitPref 回调里就能读到正确的收起态。
      stateSynced = true;
      for (const k of hostKeys) emitPref(k);
      // 收敛一次三个导航总开关：旧数据可能多个为 true（writePref 只写本 profile，安全）。
      normalizeNavMasters();
      normalizeRailModes();
      normalizeBubbleMaterial();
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

    // core API 导出表（由 temp/analysis/make-registry-2b.mjs 生成）
    const cockpitIcons = {
    IconFolder,
    IconFolderOpen,
    IconChevronDown,
    IconCheck,
    IconPlus,
    IconQuoteFile,
    IconQuoteFolder,
    IconUsers,
    IconLock,
    IconActivity,
    IconSliders,
    StrokeIcon,
    IconListChecks,
    spinParts,
    spinInnerHtml,
    IconSpinner,
    IconCircle,
    IconCheckCircle,
    IconMaximize,
    };
/**
 * dsh-cockpit-core — 子包注册表 + 跨包门面
 * 由 core/build.mjs 内联进 core factory；子包通过 ctx.inject(['cockpitCore']) 获取。
 * 全局状态用 core 单实例保证：宿主不按 name 去重，双 core 会撞 service 名。
 */
    // 全局单例：core 插件实例与 suite 内联的 core 分片是两个独立 factory 作用域，
    // 注册表若不共享，子包注册与 suite 聚合页读取会指向不同 Map（section 永远读不到）。
    const _cockpitSections = globalThis.__dshCockpitSections || (globalThis.__dshCockpitSections = new Map());
    const _cockpitStringsByPkg = globalThis.__dshCockpitStrings || (globalThis.__dshCockpitStrings = new Map());
    const _sectionListeners = globalThis.__dshCockpitSectionListeners || (globalThis.__dshCockpitSectionListeners = new Set());

    const cockpitSections = {
      register(id, meta) {
        if (!id || !meta || typeof meta !== 'object') return false;
        const prev = _cockpitSections.get(String(id));
        _cockpitSections.set(String(id), { id: String(id), ...meta });
        // 新注册或内容变化时通知订阅者（suite 设置页据此刷新）；安装顺序可能晚于设置页首次挂载。
        if (!prev || prev.pkg !== meta.pkg || prev.Component !== meta.Component || prev.order !== meta.order) {
          for (const fn of [..._sectionListeners]) {
            try { fn(); } catch (e) { /* 单个订阅者异常不影响其它 */ }
          }
        }
        return true;
      },
      list() {
        return [..._cockpitSections.values()].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      },
      byTab(tab) {
        // tab 可为单字符串或数组：子包 section 同时挂到独立页 tab 与 suite 的 'enhance' 聚合 tab。
        return this.list().filter((s) => Array.isArray(s.tab) ? s.tab.includes(tab) : s.tab === tab);
      },
      get(id) {
        return _cockpitSections.get(String(id)) || null;
      },
      subscribe(fn) {
        if (typeof fn !== 'function') return () => {};
        _sectionListeners.add(fn);
        return () => _sectionListeners.delete(fn);
      },
    };

    const cockpitStrings = {
      register(pkg, dict) {
        if (!pkg || !dict || typeof dict !== 'object') return false;
        _cockpitStringsByPkg.set(String(pkg), dict);
        return true;
      },
      lookup(key) {
        for (const dict of _cockpitStringsByPkg.values()) {
          if (Object.prototype.hasOwnProperty.call(dict, key)) return dict[key];
        }
        return null;
      },
    };

    // 跨包钩子门面：slot 对象，批次6 把裸 window 钩子收敛到这里
    const cockpitHooks = {
      tint: {},
      searchOverlay: {},
      inputActions: {},
      sidebarRight: {},
      mirrorOpener: {},
    };

    const cockpitRegistry = {
      Sections: cockpitSections,
      Strings: cockpitStrings,
      hooks: cockpitHooks,
      face: null,
      suitePresent: false,
    };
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

    // 二级分组卡片（原 suite/31.js 的 sec()，原样搬运保证 DOM 字节级一致）。
    // 子包注册的 Section 组件与 suite 聚合页共用同一渲染，确保两种场景外观完全相同。
    function Section({ labelKey, descKey, children, hidden }) {
      return h(
        'section',
        { className: `${NS}-set-sec`, 'data-sec-key': labelKey, 'data-sec-label': labelKey, hidden: hidden ? true : undefined },
        h(
          'div',
          { className: `${NS}-set-sec-head` },
          h('span', { className: `${NS}-set-sec-title` }, t(labelKey)),
          descKey ? h('span', { className: `${NS}-set-sec-desc` }, t(descKey)) : null,
        ),
        h('div', { className: `${NS}-set-sec-body` }, children),
      );
    }

    // 从 core.Sections 注册表渲染某个 tab 的二级分组卡片数组（返回元素数组，交给 panel/独立页展开）。
    // suite 聚合页与子包独立页共用这一份渲染逻辑，保证「装 suite 行为不变 / 独立装原样展示」。
    // Rows 显式传参：suite 内联的 core 分片与子包各自绑定自己的作用域，DOM 同源但闭包不同。
    function renderSections(tab, Sections, Rows) {
      const R = Rows || cockpitRows;
      const store = Sections;
      const list = store && typeof store.byTab === 'function' ? store.byTab(tab) : [];
      return list.map((s) => {
        // 整节自绘兜底：meta.Component 是子包作用域的组件函数（闭包带子包的 t/usePref/pickColor 等），
        // 整节交给它渲染，跳过 Section 外壳与 rows。供异构控件节（theme）与 RPC 动态区块（autoresume）保留独立安装原样外观。
        if (typeof s.Component === 'function') {
          return h(s.Component, { key: s.id, 'data-sec-key': s.labelKey, 'data-sec-label': s.labelKey, ...(s.props || {}) });
        }
        return h(
          R.Section,
          { key: s.id, labelKey: s.labelKey, descKey: s.descKey, 'data-sec-key': s.labelKey, 'data-sec-label': s.labelKey },
          (s.rows || []).map((r, i) => {
            // 行级组件路由：renderer 可为函数引用（子包 wrapper / core 受控组件）或 core.Rows 上的组件名字符串；
            // 缺省 ToggleRow。renderer 仅作路由指令，不透传给组件。
            let Comp = R.ToggleRow;
            if (typeof r.renderer === 'function') Comp = r.renderer;
            else if (typeof r.renderer === 'string' && R[r.renderer]) Comp = R[r.renderer];
            const { renderer, ...props } = r;
            return h(Comp, { key: r.id || i, ...props });
          }),
        );
      });
    }

    // 通用开关行：标题 + 描述 + 右侧 Switch。子包设置项复用（原 autoresume/26.js 定义，
    // 经闭包补回供 suite 使用；提取到 core 后两处共用一份，避免漂移）。
    function ToggleRow({ titleKey, descKey, prefKey, fallback, disabledBy, child, descClamp, onToggle }) {
      const value = usePref(prefKey, fallback);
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
          onChange: (next) => { if (onToggle) onToggle(next); else writePref(prefKey, next); },
        }),
      );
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

    /** 材质库下拉（气泡 / 输入框共用）：自绘触发按钮 + 图库缩略图下拉，
     *  选项＝跟随系统材质（默认）/ 四棱折射 / 肌理流纹；只写 background-image 纹理，不动底色/模糊。 */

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
    function SliderRow({ titleKey, descKey, stops, value, onChange, disabled, child, defaultValue }) {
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
          defaultValue !== undefined ? h('div', { className: `${NS}-slider-reset-row` },
            h('button', { type: 'button', className: `${NS}-glass-reset`, disabled: disabled || undefined, onClick: () => onChange(defaultValue) }, t('settings.railGlass.reset')),
          ) : null,
        ),
      );
    }

    /** 通用「恢复默认」小按钮（右对齐），供各调整滑杆组复用。 */
    function ResetBtn({ onClick, disabled, child }) {
      return h('div', { className: `${NS}-slider-reset-row`, style: child ? { paddingLeft: 20 } : undefined },
        h('button', { type: 'button', className: `${NS}-glass-reset`, disabled: disabled || undefined, onClick }, t('settings.railGlass.reset')),
      );
    }

    // ===== 公共按钮材质库（跨 nav/rail/theme 共用，下沉 core）=====
    const CHIP_MATERIALS = {
      glass: { id: 'glass', labelKey: 'theme.composerChip.glass' },
      clear: { id: 'clear', labelKey: 'theme.composerChip.clear' },
      off: { id: 'off', labelKey: 'theme.composerChip.off' },
    };
    const THEME_COMPOSER_CHIP_MATERIAL_IDS = Object.keys(CHIP_MATERIALS);
    const THEME_COMPOSER_CHIP_OPTIONS = THEME_COMPOSER_CHIP_MATERIAL_IDS.map((id) => ({ id, labelKey: CHIP_MATERIALS[id].labelKey }));

    /** 玻璃芯片材质选择行：跨 nav/rail/theme 共用。下拉 fixed 到 body 避免被滚动容器裁切。 */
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

    /** 数字细分行：本地 state 输入，失焦/回车 clamp 后提交（原 autoresume/26.js:6，nav 数字项共用）。 */
    function ArNumRow({ titleKey, descKey, value, min, max, unitKey, onCommit, disabled, child }) {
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
        { className: child ? `${NS}-set-row ${NS}-set-row-child` : `${NS}-set-row` },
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

    // core API 导出表（由 temp/analysis/make-registry-2b.mjs 生成）
    const cockpitRows = {
    Switch,
    Section,
    renderSections,
    CONTENT_ALIGN_OPTIONS,
    readContentAlign,
    SelectRow,
    RAIL_WIDTH_PRESETS,
    railWidthPreset,
    RAIL_GAP_PRESETS,
    railGapPreset,
    TAB_STYLE_OPTIONS,
    SPIN_STYLE_OPTIONS,
    SegmentedRow,
    SpinStyleRow,
    TabStyleCards,
    SliderRow,
    ResetBtn,
    ToggleRow,
    CHIP_MATERIALS,
    THEME_COMPOSER_CHIP_OPTIONS,
    ChipMaterialRow,
    ArNumRow,
    };
    // ---------- 样式（一次性注入） ----------
    const STYLE_TEXT = `
/* ===== 会话标签页导航 ===== */
header.${NS}-compact .wSkVaW_crumbs{display:none!important;}
header.${NS}-compact [class*="crumbCurrent"]{display:none!important;}
header.${NS}-tabbar-on .${NS}-titlebar-running{display:none!important;}
header.${NS}-tabbar-on .wSkVaW_crumbs{display:none!important;}
header.${NS}-tabbar-on [class*="crumbCurrent"]{display:none!important;}
/* 会话页 header 去掉底部分隔线，样式对齐右侧栏头部（用户 2026-11-15 标签页导航需求，2026-11-20 扩展到标题栏/侧边栏/默认全部导航模式）。
   ${NS}-hdr 由 HeaderExtras 在所有会话页 header 上维护；onerow 是标签页导航的旧类，保留兜底。 */
header.${NS}-hdr,header.${NS}-onerow{border-bottom:none!important;}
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
/* 未激活标签不铺任何底色（用户 2026-12-06 复报「没激活的为什么有白色底框，之前让你去掉了」→ 保持透明）。
   可读性由下面 data-tb-fg 逐标签按壁纸极性选墨 + 反向 text-shadow 兜底，不再垫白磨砂。 */
.${NS}-tabbar-host[data-tb-wall="1"] .${NS}-tabbar-tab:not([class*="glider"]){background-color:transparent;}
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
.${NS}-tabmenu-item{display:flex;align-items:center;gap:8px;width:100%;padding:7px 10px;border:none;background:transparent;border-radius:var(--dsw-radius-sm,8px);color:var(--dsw-alias-label-primary,var(--dsw-alias-label-secondary,currentColor));cursor:pointer;font-size:13px;text-align:left;white-space:nowrap;}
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
.${NS}-pop-list{max-height:calc(90vh - 44px);overflow-y:auto;display:flex;flex-direction:column;gap:1px;padding:0 2px;}
.${NS}-row{display:flex;align-items:center;gap:6px;width:100%;min-height:34px;border:none;background:transparent;color:var(--dsw-alias-label-secondary,#c9c9cf);text-align:left;padding:6px 8px;border-radius:var(--dsw-radius-md,8px);cursor:pointer;font-size:13px;font-family:inherit;}
.${NS}-row:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-row:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:-2px;}
.${NS}-row-main{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-primary,#ececf0);font-size:13px;line-height:18px;}
.${NS}-row-sub{font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-label-tertiary,#9b9ba3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.${NS}-row-text{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px;}
.${NS}-row-divider{height:1px;margin:5px 6px;background:var(--dsw-alias-border-l2,rgba(128,128,128,.2));}
.${NS}-check{flex:none;width:14px;height:14px;color:var(--dsw-alias-state-business-primary,#5b8cff);}
/* 进行中：旋转 loading 圆圈（同任务胶囊的进行中动画），颜色走品牌色 token */
.${NS}-row-spin{flex:none;width:14px;height:14px;color:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4f8cff) 82%,white);animation:${NS}-spin .9s linear infinite;transform-origin:50% 50%;}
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
/* 提亮+微调粗：颜色从主题 token 混 18% 白（深色壁纸上更清晰，仍随主题变），各档笔画 +0.4px。
   三处取色点（侧栏 StateDot / 自绘 row-spin / 设置预览）公式保持一致，调强度时三处一起改。 */
.${NS}-spin-track,.${NS}-spin-arc{fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;}
.${NS}-spin-track{opacity:var(--spin-track-opacity,.25);stroke:var(--spin-track-color,currentColor);stroke-width:var(--spin-track-width,2.4);stroke-dasharray:var(--spin-track-dash,none);}
.${NS}-spin-arc{opacity:var(--spin-arc-opacity,1);stroke:var(--spin-arc-color,currentColor);stroke-width:var(--spin-arc-width,2.4);filter:var(--spin-arc-filter,none);}
.${NS}-spin-dot{display:var(--spin-dot-display,none);cx:var(--spin-dot-cx,12px);cy:var(--spin-dot-cy,12px);r:var(--spin-dot-r,6px);fill:var(--spin-dot-fill,currentColor);transform-box:fill-box;transform-origin:center;}
[data-spin-preview]{--spin-track-color:currentColor;--spin-track-opacity:.25;--spin-track-width:2.4;--spin-track-dash:none;--spin-arc-color:currentColor;--spin-arc-width:2.4;--spin-arc-opacity:1;--spin-arc-filter:none;--spin-dot-display:none;--spin-dot-cx:12px;--spin-dot-cy:12px;--spin-dot-r:6px;--spin-dot-fill:currentColor;}
html[data-dsk-spin="dual"],[data-spin-preview="dual"]{--spin-track-color:currentColor;--spin-track-opacity:1;--spin-track-width:2.8;--spin-arc-color:color-mix(in srgb,currentColor 45%,var(--dsw-alias-label-primary,#0f1115));--spin-arc-width:3.4;--spin-arc-filter:none;}
html[data-dsk-spin="ring"],[data-spin-preview="ring"]{--spin-track-color:currentColor;--spin-track-opacity:.42;--spin-track-width:3.4;--spin-arc-color:currentColor;--spin-arc-width:3.4;--spin-arc-filter:none;}
html[data-dsk-spin="halo"],[data-spin-preview="halo"]{--spin-track-color:currentColor;--spin-track-opacity:.35;--spin-track-width:2.8;--spin-arc-color:currentColor;--spin-arc-width:2.6;--spin-arc-filter:drop-shadow(0 0 3px color-mix(in srgb,currentColor 75%,transparent)) drop-shadow(0 0 8px color-mix(in srgb,currentColor 45%,transparent));}
html[data-dsk-spin="orig"],[data-spin-preview="orig"]{--spin-track-color:currentColor;--spin-track-opacity:.25;--spin-track-width:2.4;--spin-arc-color:currentColor;--spin-arc-width:2.4;--spin-arc-filter:none;}
html[data-dsk-spin="beads"],[data-spin-preview="beads"]{--spin-track-color:currentColor;--spin-track-opacity:1;--spin-track-width:3.4;--spin-track-dash:0 5.2;--spin-arc-opacity:0;}
html[data-dsk-spin="gap"],[data-spin-preview="gap"]{--spin-track-color:currentColor;--spin-track-opacity:1;--spin-track-width:3.4;--spin-track-dash:44 80;--spin-arc-opacity:0;}
html[data-dsk-spin="comet"],[data-spin-preview="comet"]{--spin-track-color:currentColor;--spin-track-opacity:.16;--spin-track-width:2.4;--spin-arc-opacity:1;--spin-arc-width:3;--spin-dot-display:block;--spin-dot-cx:21px;--spin-dot-cy:12px;--spin-dot-r:2.2px;--spin-dot-fill:currentColor;}
html[data-dsk-spin="breath"],[data-spin-preview="breath"]{--spin-track-color:currentColor;--spin-track-opacity:1;--spin-track-width:3;--spin-arc-opacity:0;}
html[data-dsk-spin="sweep"],[data-spin-preview="sweep"]{--spin-track-color:currentColor;--spin-track-opacity:1;--spin-track-width:3.4;--spin-track-dash:12 80;--spin-arc-opacity:0;}
html[data-dsk-spin="pulse"],[data-spin-preview="pulse"]{--spin-track-color:currentColor;--spin-track-opacity:1;--spin-track-width:3;--spin-arc-opacity:0;}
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
html[data-dsk-spin="pulse"] [data-row-key^="session:"] svg[data-state="ongoing"]{color:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4f8cff) 82%,white);}
html[data-dsk-spin="dual"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(1){stroke:currentColor;opacity:1;stroke-width:2.8;}
html[data-dsk-spin="dual"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(2){stroke:color-mix(in srgb,currentColor 45%,var(--dsw-alias-label-primary,#0f1115));stroke-width:3.4;}
html[data-dsk-spin="ring"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(1){stroke:currentColor;opacity:.42;stroke-width:3.6;}
html[data-dsk-spin="ring"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(2){stroke:currentColor;stroke-width:3.6;}
html[data-dsk-spin="halo"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(1){stroke:currentColor;opacity:.35;stroke-width:2.8;}
html[data-dsk-spin="halo"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(2){stroke:currentColor;stroke-width:2.4;filter:drop-shadow(0 0 3px color-mix(in srgb,currentColor 75%,transparent)) drop-shadow(0 0 8px color-mix(in srgb,currentColor 45%,transparent));}
html[data-dsk-spin="orig"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(1){stroke:currentColor;opacity:.25;stroke-width:2.4;}
html[data-dsk-spin="orig"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(2){stroke:currentColor;stroke-width:2.4;}
html[data-dsk-spin="beads"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(1){stroke:currentColor;opacity:1;stroke-width:3.4;stroke-dasharray:0 5.2;}
html[data-dsk-spin="beads"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(2){opacity:0;}
html[data-dsk-spin="gap"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(1){stroke:currentColor;opacity:1;stroke-width:3.4;stroke-dasharray:44 80;}
html[data-dsk-spin="gap"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(2){opacity:0;}
html[data-dsk-spin="comet"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(1){stroke:currentColor;opacity:.16;stroke-width:2.4;}
html[data-dsk-spin="comet"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(2){stroke:currentColor;stroke-width:3;}
html[data-dsk-spin="breath"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(1){stroke:currentColor;opacity:1;stroke-width:3;animation:${NS}-spin-breathe 1.6s ease-in-out infinite;}
html[data-dsk-spin="breath"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(2){opacity:0;}
html[data-dsk-spin="sweep"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(1){stroke:currentColor;opacity:1;stroke-width:3.4;animation:${NS}-spin-sweep 1.8s ease-in-out infinite;}
html[data-dsk-spin="sweep"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(2){opacity:0;}
html[data-dsk-spin="pulse"] [data-row-key^="session:"] svg[data-state="ongoing"] circle:nth-of-type(1){stroke:currentColor;opacity:1;stroke-width:3;transform-box:fill-box;transform-origin:center;animation:${NS}-spin-pulse 1.4s ease-in-out infinite;}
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
/* 清轨（隐藏侧栏轨道）时标题栏的落地位置。
 * 只在 mac 桌面版生效：那里标题栏第一行（工作区/会话名）要跨越红绿灯所在的窗口 chrome 带，
 * 宿主给的 padding 不够，会压住红绿灯（左）与右上角图标组（右，隐藏滚动条后右 padding 归零）。
 * - [data-sidebar-collapsed] 挂在宿主 frame 元素上（data-platform 在其祖先 html 上），这里用宿主同款净空变量：
 *   --dsh-frame-leading-clearance（mac 收起 160 / 全屏 84 / 抽屉兜底），减去面板自身 20px 左 padding，
 *   正好把工作区名顶到「宿主展开/新建按钮之后」，与宿主会话标题同一基线，不再压红绿灯。
 *   宿主本身也是这么算的（.titleRow 用 max(0, clearance - 20px)），所以两侧天然对齐。
 *   右留 24px 兜住收起滚动条后归零的右内距，防右上头像/图标组贴边被裁。
 * - 只在 darwin 生效：Windows 桌面/web 面板级收起本来就不在红绿灯下，保持原样不动。 */
html[data-platform="darwin"] [data-sidebar-collapsed] .${NS}-titlebar-main{padding-inline-start:max(0px,calc(var(--dsh-frame-leading-clearance,0px) - 20px));}
/* 我们的标题栏（工作区名）已经占据了宿主头部左列（grid-area:1/1）并顶到 seat 之后，
 * 宿主 .titleRow 若再加一次 clearance 净空就会把会话名顶到很右边（工作区与会话名之间出现大空隙）。
 * 因此在我们标题栏存在时，把宿主标题行的净空归零，让「工作区 / 会话名」紧挨着排。
 * 守卫必须用 -titlebar-main（唯一的 leading 语义类）：泛类 .dsh-cockpit-titlebar 还会命中 actions 槽里
 * 运行中的 spinner（21.js 的 titlebar-running-solo），那会把「无 leading」状态也误清零净空 → 会话标题贴最左被红绿灯压。 */
html[data-platform="darwin"] [data-sidebar-collapsed] header:has(.${NS}-titlebar-main) [class*="_titleRow"]{padding-inline-start:0!important;}
/* 导航关闭（三关全关 / 侧边栏导航）时没有工作区名 leading 承载净空，宿主会话标题在 titleRow 里必须自己留出安全距离：
 * 无 -titlebar-main 时，显式把宿主标题行净空补回 clearance-20（与开导航时同一套算法），
 * 避免「运行中 spinner 让 :has(.titlebar) 误命中 → 清零 → 标题贴 x=0 被红绿灯挡」的抖动。 */
html[data-platform="darwin"] [data-sidebar-collapsed] header:not(:has(.${NS}-titlebar-main)) [class*="_titleRow"]{padding-inline-start:max(0px,calc(var(--dsh-frame-leading-clearance,0px) - 20px))!important;}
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
/* 深浅分档 Save 标题栏（贴合宿主：透明按钮+描边、无底块无发光、圆点/强调走主题 token） */
.${NS}-set .${NS}-sv-h{display:flex;align-items:center;gap:12px;margin:0 0 12px;position:relative;min-height:25px;}
.${NS}-set .${NS}-sv-h h2{margin:0;}
.${NS}-set .${NS}-sv-tip{font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary,#9a9aa0);}
.${NS}-set .${NS}-sv-btn{margin-left:auto;flex:none;height:25px;padding:0 9px;display:inline-flex;align-items:center;gap:5px;appearance:none;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary,#c9c9cf);font:inherit;font-size:11.5px;line-height:16px;cursor:pointer;position:relative;}
.${NS}-set .${NS}-sv-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.10));}
.${NS}-set .${NS}-sv-btn.act{color:var(--dsw-alias-label-primary,#ececf0);border-color:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4f8cff) 55%,transparent);}
.${NS}-set .${NS}-sv-btn.act::before{content:"";width:5px;height:5px;border-radius:50%;background:var(--dsw-alias-state-business-primary,#4f8cff);flex:none;}
.${NS}-set .${NS}-sv-menu{position:absolute;right:0;top:33px;width:250px;padding:4px;border:1px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));border-radius:10px;background:var(--dsw-specific-menu,rgba(38,38,42,.95));backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);box-shadow:0 8px 24px rgba(0,0,0,.28);z-index:99999;}
.${NS}-set .${NS}-sv-menu-title{padding:6px 11px 7px;font-size:11px;line-height:15px;color:var(--dsw-alias-label-tertiary,#9a9aa0);border-bottom:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));margin-bottom:3px;}
.${NS}-set .${NS}-sv-mi{display:block;width:100%;text-align:left;appearance:none;border:none;background:transparent;padding:9px 11px;border-radius:7px;cursor:pointer;font:inherit;font-size:12.5px;line-height:18px;color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-set .${NS}-sv-mi:hover,.${NS}-set .${NS}-sv-mi:focus-visible{background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4f8cff) 18%,transparent);outline:none;}
.${NS}-set .${NS}-sv-mi small{display:block;margin-top:2px;font-size:10.5px;line-height:14px;color:var(--dsw-alias-label-tertiary,#9a9aa0);}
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
.${NS}-plugin-card-shot{display:block;width:100%;height:auto;border-radius:8px;border:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));background:var(--dsw-alias-bg-layer-3,#17171b);}
.${NS}-plugin-card-badge-soon{border-color:color-mix(in srgb,var(--dsw-alias-state-warning-primary,#e0a030) 45%,transparent);color:var(--dsw-alias-state-warning-primary,#e0a030);}
.${NS}-plugin-card-badge-ghost{border-color:var(--dsw-alias-border-l2,rgba(128,128,128,.28));color:var(--dsw-alias-label-secondary,#c9c9cf);}
/* 未安装条目的「安装」按钮：与 .sv-btn 同款尺寸/描边，只用主题色表达「可操作」。
   颜色全部走 token，深浅主题自适应；busy 时降透明 + 禁点，避免连点重复安装。 */
.${NS}-plugin-install{flex:none;height:25px;padding:0 10px;display:inline-flex;align-items:center;appearance:none;border:1px solid color-mix(in srgb,var(--dsw-alias-state-business-primary,#4f8cff) 55%,transparent);border-radius:7px;background:transparent;color:var(--dsw-alias-state-business-primary,#4f8cff);font:inherit;font-size:11.5px;line-height:16px;cursor:pointer;transition:background .12s ease;}
.${NS}-plugin-install:hover{background:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4f8cff) 12%,transparent);}
.${NS}-plugin-install[disabled]{opacity:.55;cursor:default;}
.${NS}-plugin-readme{border:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));border-radius:8px;padding:6px 9px;}
.${NS}-plugin-readme-sum{display:flex;align-items:center;gap:6px;cursor:pointer;list-style:none;font-size:var(--dsw-font-xxs-12-font-size,12px);font-weight:600;color:var(--dsw-alias-label-secondary,#c9c9cf);}
.${NS}-plugin-readme-sum::-webkit-details-marker{display:none;}
.${NS}-plugin-readme-caret{margin-left:auto;color:var(--dsw-alias-label-tertiary,#8e8e94);}
.${NS}-plugin-readme-body{margin-top:6px;}
.${NS}-plugin-readme-body p{margin:0 0 6px;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-label-secondary,#c9c9cf);}
.${NS}-plugin-readme-more{font-size:11px;color:var(--dsw-alias-state-business-primary,#4f8cff);text-decoration:none;}
.${NS}-plugin-card-repo{font-size:11px;color:var(--dsw-alias-state-business-primary,#4f8cff);text-decoration:none;}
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
.${NS}-set-spin-preview{display:flex;color:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4f8cff) 82%,white);animation:${NS}-spin .9s linear infinite;transform-origin:50% 50%;}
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
.${NS}-about-foot-top{display:flex;align-items:center;gap:16px;}
.${NS}-about-ver{font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-label-secondary,#c9c9cf);}
.${NS}-about-gh{flex:none;font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-state-business-primary,#4f8cff);text-decoration:none;}
.${NS}-about-gh:hover{text-decoration:underline;}
.${NS}-about-actions{display:flex;align-items:center;gap:14px;margin-top:12px;}
.${NS}-about-btn{display:inline-flex;align-items:center;padding:5px 10px;border-radius:var(--dsw-radius-sm,6px);background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.12));font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;color:var(--dsw-alias-label-primary,#ececf0);text-decoration:none;}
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
/* 材质库下拉（气泡 / 输入框共用）：触发按钮 + 图库缩略图弹层，全部 token 派生 */
.${NS}-mat-trigger{display:inline-flex;align-items:center;gap:9px;min-width:150px;max-width:230px;justify-content:space-between;height:34px;padding:0 10px;border-radius:9px;border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.18));background:color-mix(in srgb,var(--dsw-alias-bg-layer-3,#353638) 68%,transparent);color:var(--dsw-alias-label-primary);font:inherit;font-size:var(--dsw-font-xs-13-font-size,13px);cursor:pointer;}
.${NS}-mat-trigger:hover{border-color:color-mix(in srgb,var(--dsw-alias-label-primary) 24%,transparent);}
.${NS}-mat-trigger-label{flex:1 1 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left;}
.${NS}-mat-thumb{width:34px;height:24px;border-radius:6px;flex:0 0 auto;background-color:color-mix(in srgb,var(--dsw-alias-bg-layer-1,#f4f4f6) 60%,transparent);border:1px solid color-mix(in srgb,var(--dsw-alias-label-secondary) 22%,transparent);box-shadow:inset 0 1px 0 rgba(255,255,255,.25);}
.${NS}-mat-thumb-follow{display:inline-flex;align-items:center;justify-content:center;background-image:linear-gradient(135deg,color-mix(in srgb,var(--dsw-alias-brand-primary,#a78bfa) 22%,transparent),transparent 70%);}
.${NS}-mat-thumb-ico{font-size:12px;line-height:1;color:var(--dsw-alias-label-secondary);}
.${NS}-mat-menu{position:fixed;z-index:2000;min-width:288px;max-height:70vh;overflow:auto;padding:7px;border-radius:12px;background:var(--dsw-alias-bg-layer-3,#2b2b32);border:1px solid var(--dsw-alias-border-l1,rgba(127,127,127,.2));box-shadow:0 18px 44px -16px rgba(0,0,0,.55);}
.${NS}-mat-opt{display:flex;align-items:center;gap:11px;width:100%;padding:8px 9px;border:0;border-radius:9px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;cursor:pointer;text-align:left;}
.${NS}-mat-opt:hover{background:color-mix(in srgb,var(--dsw-alias-label-primary) 8%,transparent);}
.${NS}-mat-opt.is-on{background:color-mix(in srgb,var(--dsw-alias-brand-primary,#a78bfa) 16%,transparent);}
.${NS}-mat-opt .${NS}-mat-thumb{width:58px;height:40px;border-radius:8px;}
.${NS}-mat-info{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1 1 auto;}
.${NS}-mat-name{font-size:var(--dsw-font-xs-13-font-size,13px);font-weight:500;color:var(--dsw-alias-label-primary);}
.${NS}-mat-desc{font-size:11px;line-height:1.3;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.${NS}-mat-radio{width:14px;height:14px;border-radius:50%;flex:0 0 auto;border:1px solid color-mix(in srgb,var(--dsw-alias-label-secondary) 45%,transparent);}
.${NS}-mat-opt.is-on .${NS}-mat-radio{background:var(--dsw-alias-brand-primary,#a78bfa);border-color:transparent;box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-brand-primary,#a78bfa) 20%,transparent);}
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
/* 导航箭头/历史按钮图标文案守卫：三枚是 body 级玻璃圆钮、不在宿主统一守卫容器内，原用 label-primary 固定墨色，
   压深壁纸时图标发灰。按按钮自身玻璃底 + 背后壁纸合成选墨（深底浅墨/浅底深墨），只换图标墨色、不改玻璃材质。 */
html:root .${NS}-nav-arrows[data-cx-nav="light"] .${NS}-nav-arrow{color:#f7f5ef!important;}
html:root .${NS}-nav-arrows[data-cx-nav="dark"] .${NS}-nav-arrow{color:#12141a!important;}
.${NS}-nav-history-pop{position:fixed;z-index:1300;display:none;flex-direction:column;min-width:260px;max-width:min(440px,calc(100vw - 16px));padding:6px;border-radius:var(--dsw-radius-lg,14px);border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.25));box-sizing:border-box;background:var(--dsw-specific-menu,var(--dsw-alias-bg-elevated,rgba(32,32,36,.72)));backdrop-filter:var(--dsw-menu-backdrop-filter,blur(18px));-webkit-backdrop-filter:var(--dsw-menu-backdrop-filter,blur(18px));box-shadow:var(--dsw-elevation-prominent,0 12px 32px rgba(0,0,0,.28));color:var(--dsw-alias-label-primary,#ececf0);}
.${NS}-nav-history-pop[data-on="1"]{display:flex;}
.${NS}-nav-history-head{flex:none;padding:4px 8px 6px;font-size:12px;font-weight:600;color:var(--dsw-alias-label-secondary,#c9c9cf);}
.${NS}-nav-history-list{flex:1 1 auto;min-height:0;overflow-y:auto;display:flex;flex-direction:column;gap:2px;}
.${NS}-nav-history-item{flex:none;width:100%;text-align:left;border:0;background:transparent;color:inherit;font:inherit;font-size:13px;line-height:1.4;padding:7px 9px;border-radius:var(--dsw-radius-sm,8px);cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.${NS}-nav-history-item:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));}
.${NS}-nav-history-empty{padding:14px 10px;text-align:center;font-size:12px;color:var(--dsw-alias-label-tertiary,#8e8e94);}
/* 历史弹框文案守卫：弹出层是 body 级菜单玻璃，压在深壁纸/正文上时标题(secondary)、条目(primary)、空态(tertiary)会发灰。
   按真实 DOM 背衬（逐层 alpha 合成 + 自身玻璃底）选墨 → data-cx-nhist=light|dark；只换文字墨色、不动玻璃底。 */
html:root .${NS}-nav-history-pop[data-cx-nhist="light"]{color:#f7f5ef!important;}
html:root .${NS}-nav-history-pop[data-cx-nhist="light"] .${NS}-nav-history-head,html:root .${NS}-nav-history-pop[data-cx-nhist="light"] .${NS}-nav-history-item{color:#f7f5ef!important;}
html:root .${NS}-nav-history-pop[data-cx-nhist="light"] .${NS}-nav-history-empty{color:rgba(247,245,239,.72)!important;}
html:root .${NS}-nav-history-pop[data-cx-nhist="dark"]{color:#12141a!important;}
html:root .${NS}-nav-history-pop[data-cx-nhist="dark"] .${NS}-nav-history-head,html:root .${NS}-nav-history-pop[data-cx-nhist="dark"] .${NS}-nav-history-item{color:#12141a!important;}
html:root .${NS}-nav-history-pop[data-cx-nhist="dark"] .${NS}-nav-history-empty{color:rgba(18,20,26,.72)!important;}
/* 右侧「轮次导航 / 消息树」细线指标守卫：宿主 mark 细线用 --dsw-alias-border-l4（很淡），压深壁纸几乎看不见。
   按壁纸极性给 nav 打 data-cx-turnrail=light|dark，只换细线颜色，不改尺寸/透明度/间距。 */
html:root nav[data-cx-turnrail="light"] button[class*="_mark"]:before{background:#f7f5ef!important;}
html:root nav[data-cx-turnrail="dark"] button[class*="_mark"]:before{background:#12141a!important;}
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
/* 工作区按钮原本 margin-left:-8px 抵消自身 padding；前面多了按钮时撤掉，免得两个按钮贴一起。
   仅非 mac：mac 收起态标题栏已在窗口 chrome 带之后（见上方 clearance 规则），启动按钮由宿主 seat 提供，
   前面不再有自建按钮，保留 -8px 让图标与宿主会话标题同基线。 */
html:not([data-platform="darwin"]).${NS}-rail-on .${NS}-titlebar-ws{margin-left:0;}
html[data-platform="darwin"].${NS}-rail-on .${NS}-titlebar-ws{margin-left:-8px;}
/* 收起态整组左移：宿主 crumb padding:4px 8px + titleCluster gap:10px ≈18px，
   再叠加上面撤掉的 8px 负 margin ≈26px 空白。按截图实测（DPR=2）逐轮收敛：
   竖线→内容原本 53 设备像素；左移 20px 后剩 13（6.5 CSS px），但按钮↔📁 有 24，
   两侧不对称；回调到 14px 后左侧 ≈25 设备像素，与右侧 24 对称（各 ≈12 CSS px）。
   负 margin 加在第一个 flex item 上带动整组，不改按钮与 📁 的相对间距；
   data-free=1 的 fixed 浮块不适用。仅非 mac：mac 收起态该按钮要么被宿主 seat 取代、要么由 clearance 规则定位，不能再左移。 */
html:not([data-platform="darwin"]).${NS}-rail-on .${NS}-rail-btn[data-free="0"]{margin-left:-14px;}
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
/* panelList 末尾的「更多」按钮与下方 regionArea（工作区/Add workspace）是兄弟节点，不属于 panelList 的 gap，
   故 panelList→regionArea 之间原本 0 间距、按钮贴死；这里补 margin-top 与其它项等距（用户 2026-12-03 报蓝框重叠）。 */
html.${NS}-rail-spacing [data-sidebar-collapsed] [class*="railIn"] [class*="regionArea"]{margin-top:var(--dsh-cockpit-rail-gap,12px)!important;}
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
.${NS}-qv-mark{display:inline-flex;flex:none;align-items:center;justify-content:center;width:28px;height:28px;color:var(--dsw-alias-state-success-primary,#3fae6a);cursor:default;}
.${NS}-qv-mark svg{display:block;width:16px;height:16px;}
.${NS}-qv-fork{display:inline-flex;flex:none;align-items:center;justify-content:center;width:28px;height:28px;border:none;background:transparent;border-radius:var(--dsw-radius-sm,6px);color:var(--dsw-alias-label-secondary,#b6b6be);cursor:pointer;padding:0;font:inherit;transition:color .12s ease,background .12s ease;}
.${NS}-qv-fork-glyph{display:inline-flex;align-items:center;justify-content:center;}
.${NS}-qv-fork svg{display:block;width:16px;height:16px;}
.${NS}-qv-fork:hover{color:var(--dsw-alias-state-business-primary,#5b8cff);background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));}
.${NS}-qv-fork:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:-2px;}
.${NS}-qv-fork[data-busy="1"]{cursor:default;color:var(--dsw-alias-state-business-primary,#5b8cff);}
.${NS}-qv-fork[data-busy="1"] .${NS}-qv-fork-glyph{display:inline-flex;animation:dsh-cockpit-qv-spin .8s linear infinite;}
.${NS}-qv-run,.${NS}-qv-pull{display:inline-flex;flex:none;align-items:center;justify-content:center;width:28px;height:28px;border:none;background:transparent;border-radius:var(--dsw-radius-sm,6px);color:var(--dsw-alias-label-secondary,#b6b6be);cursor:pointer;padding:0;font:inherit;transition:color .12s ease,background .12s ease;}
.${NS}-qv-run-glyph,.${NS}-qv-pull-glyph{display:inline-flex;align-items:center;justify-content:center;}
.${NS}-qv-run svg{display:block;width:18px;height:18px;}
.${NS}-qv-pull svg{display:block;width:16px;height:16px;}
.${NS}-qv-run:hover{color:var(--dsw-alias-state-success-primary,#3fae6a);background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));}
.${NS}-qv-pull:hover{color:var(--dsw-alias-state-business-primary,#5b8cff);background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));}
.${NS}-qv-run:focus-visible,.${NS}-qv-pull:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:-2px;}
@keyframes dsh-cockpit-qv-spin{to{transform:rotate(360deg);}}
/* 队列拖拽排序：行首六点把手（悬停加深，随主题取墨色）。grip 作为 li 首个子元素自然占位 */
.${NS}-qv-grip{display:inline-flex;flex:0 0 auto;align-self:center;align-items:center;justify-content:center;width:12px;height:18px;border:none;background:transparent;padding:0;margin:0;color:var(--dsw-alias-label-quaternary,rgba(128,128,128,.5));cursor:grab;border-radius:var(--dsw-radius-sm,6px);touch-action:none;opacity:.72;transition:color .12s ease,background .12s ease,opacity .12s ease;}
.${NS}-qv-grip:hover{color:var(--dsw-alias-label-secondary,#b6b6be);background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.16));opacity:1;}
.${NS}-qv-grip:active{cursor:grabbing;}
.${NS}-qv-grip:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary,#5b8cff));outline-offset:-2px;}
.${NS}-qv-grip-glyph{display:inline-grid;grid-template-columns:repeat(2,2px);grid-auto-rows:2px;gap:2px;}
.${NS}-qv-grip-glyph i{display:block;width:2px;height:2px;border-radius:50%;background:currentColor;}
.${NS}-qv-drag-origin{opacity:.32;}
.${NS}-qv-drag-ghost{position:fixed;z-index:2147483000;pointer-events:none;margin:0;box-sizing:border-box;border-radius:var(--dsw-radius-md,10px);background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base,#232324));box-shadow:var(--dsw-elevation-prominent,0 12px 32px rgba(0,0,0,.32));opacity:.97;}
.${NS}-qv-drop-line{position:absolute;left:8px;right:8px;height:2px;border-radius:2px;background:var(--dsw-alias-state-business-primary,#5b8cff);pointer-events:none;z-index:5;}
.${NS}-qv-flash{position:fixed;z-index:10001;pointer-events:none;padding:6px 10px;border-radius:var(--dsw-radius-sm,6px);background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base,#232324));box-shadow:var(--dsw-elevation-prominent,0 6px 20px rgba(0,0,0,.22));color:var(--dsw-alias-label-primary,#ececf0);font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;max-width:260px;}
.${NS}-qv-flash[data-tone="error"]{color:var(--dsw-alias-state-danger-primary,#e5534b);}
.${NS}-qv-flash[data-tone="warn"]{color:var(--dsw-alias-state-warn-primary,#e0a200);}
.${NS}-qv-tip{position:fixed;z-index:10004;pointer-events:none;white-space:nowrap;padding:5px 9px;border:0;border-radius:var(--dsw-radius-sm,6px);background-color:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base,#232324));box-shadow:var(--dsw-elevation-prominent,0 6px 20px rgba(0,0,0,.22));color:var(--dsw-alias-label-primary,#ececf0);font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;}
/* 提问卡选项说明：悬浮显示完整文案的 portal tip。独立于文档流、pointer-events:none，
   不占原空间、不动描述节点的 clamp/max-height，所以不会像旧 hover 展开那样撑高行导致跳动。 */
.${NS}-qcard-tip{position:fixed;z-index:10004;pointer-events:none;white-space:normal;overflow-wrap:anywhere;word-break:break-word;max-width:min(360px,calc(100vw - 16px));padding:8px 11px;border:0;border-radius:var(--dsw-radius-sm,6px);background-color:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-base,#232324));box-shadow:var(--dsw-elevation-prominent,0 6px 20px rgba(0,0,0,.22));color:var(--dsw-alias-label-primary,#ececf0);font-size:var(--dsw-font-xxs-12-font-size,12px);line-height:18px;}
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
/* 下拉会话行整行底色：与左栏同款浓度（--dsh-cockpit-tint-a，默认16%）、圆角裁切、两侧铺满到边（含当前会话，右侧不留缺口）。
   （2afd439 重构时误删了这几条 ::before 规则，导致同一会话在左栏有底色、下拉里没有 → 用户报「底色效果不同」，此恢复。） */
.${NS}-row-wrap.${NS}-row-tinted{position:relative;}
.${NS}-row-wrap.${NS}-row-tinted::before{content:'';position:absolute;top:0;bottom:0;left:0;right:0;background:color-mix(in srgb,var(--dsh-cockpit-tint) var(--dsh-cockpit-tint-a,16%),transparent);border-radius:var(--dsw-radius-md,8px);pointer-events:none;}
.${NS}-row-wrap.${NS}-row-tinted > .${NS}-row,.${NS}-row-wrap.${NS}-row-tinted > .${NS}-row-tint-btn{position:relative;z-index:1;}
/* 当前会话磨砂玻璃凸显，与左栏一致（受独立开关 html.${NS}-glass-on 控制）；未设色用中性玻璃，设了色掺本色 26% + 描边 */
html.${NS}-glass-on .${NS}-row-wrap.${NS}-row-current::before{content:'';position:absolute;top:0;bottom:0;left:0;right:0;background:color-mix(in srgb,var(--dsw-alias-bg-layer-3,#ffffff) 32%,transparent);border-radius:var(--dsw-radius-md,8px);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsw-alias-label-primary,#ffffff) 18%,transparent),inset 0 1px 0 0 color-mix(in srgb,#ffffff 34%,transparent);pointer-events:none;}
html.${NS}-glass-on .${NS}-row-wrap.${NS}-row-current.${NS}-row-tinted::before{background:color-mix(in srgb,var(--dsh-cockpit-tint) 26%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsh-cockpit-tint) 46%,transparent),inset 0 1px 0 0 color-mix(in srgb,#ffffff 30%,transparent);}
.${NS}-row-wrap.${NS}-row-current > .${NS}-row,.${NS}-row-wrap.${NS}-row-current > .${NS}-row-tint-btn{position:relative;z-index:1;}
.${NS}-row-wrap.${NS}-row-tinted.${NS}-row-tinted-current::before{right:0;}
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
.${NS}-glass-reset{flex:none;font-size:12px;line-height:1.2;padding:5px 10px;border-radius:8px;border:1px solid var(--dsw-alias-border-1,rgba(120,120,120,.35));background:transparent;color:var(--dsw-alias-label-secondary,#5b6169);cursor:pointer;transition:color .12s,background .12s;}
.${NS}-glass-reset:hover:not(:disabled){color:var(--dsw-alias-label-primary,#ececf0);background:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,.08));}
.${NS}-glass-reset:disabled{opacity:.5;cursor:default;}
.${NS}-slider-reset-row{display:flex;justify-content:flex-end;margin:2px 0 8px;}
.${NS}-slider-reset-row .${NS}-glass-reset{font-size:11.5px;padding:4px 9px;}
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
.${NS}-archive-card{box-sizing:border-box;width:min(420px,100%);display:flex;flex-direction:column;gap:8px;padding:20px;border-radius:var(--dsw-radius-lg,16px);border:.5px solid var(--dsw-alias-border-l1,rgba(128,128,128,.28));background:var(--dsw-alias-bg-layer-1,var(--dsw-alias-bg-layer-2,#232324));box-shadow:var(--dsw-elevation-prominent,0 6px 20px rgba(0,0,0,.22));color:var(--dsw-alias-label-primary,#ececf0);font:var(--dsw-font-sm-14,14px/22px system-ui);}
.${NS}-archive-title{font-size:15px;line-height:22px;font-weight:600;}
.${NS}-archive-desc{margin:0;color:var(--dsw-alias-label-primary,#ececf0);font-size:13px;line-height:20px;}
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
html.${NS}-sidebar-booting [class*="sidebarCol"]{visibility:hidden!important;width:0!important;min-width:0!important;max-width:0!important;flex-basis:0!important;overflow:hidden!important;}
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
      // 常驻修正：宿主侧栏底部 .*_scrollFade 的渐变终点写死 #f9fafb，头像上方会留一条浅灰带；
      // 该规则不依赖壁纸/主题开没开，随基础样式常驻。
      const BASE_FIX_CSS = 'html:root [class*="scrollFade"]{background-image:none!important;}'
        // 第三方插件 @jingmei2/dsh-session-bin 的「彻底删除会话」弹窗（会话行「…」菜单）自带一层
        // .dst-backdrop 全屏遮罩，误把拖放类令牌 --dsw-alias-bg-drop 当模态遮罩用
        // （该令牌浅色主题下是 70% 白雾），点删除后整屏发白。这里把底色纠正为真正的模态遮罩
        // 令牌 --dsw-alias-bg-mask，深浅色都正常；.dst-backdrop 只属于该插件，未装时无副作用。
        + '.dst-backdrop{background:var(--dsw-alias-bg-mask-1,rgba(0,0,0,.32))!important;}';
      // client-hmr 只热换 JS 模块，旧的 <style> 会残留首次加载时的 CSS。
      // 每次 apply 都用最新 STYLE_TEXT 刷新，否则新增的 CSS 规则（月牙/时间列等）永远不生效。
      const fullCss = STYLE_TEXT + BASE_FIX_CSS;
      if (el.textContent !== fullCss) el.textContent = fullCss;
    }
    // core 独立 bundle 兜底：startStateSync（core/07.js）会调 normalizeBubbleMaterial，
    // 但该函数定义在元包 features/27.js（bubble 材质迁移，非 core 职责）。
    // 元包场景 core 与 features 同 factory 作用域，调的是真函数；独立 feature 包只有 core，
    // 这里用空函数兜底（函数声明提升到 factory 顶部），避免 ReferenceError。
    // 注意：此兜底只在 core 的 build.mjs footer 里，meta 拼接的是 src/core 原分片，不受影响。
    function normalizeBubbleMaterial() { /* no-op: bubble 迁移属 composer 包职责 */ }

    // core 独立 bundle 兜底：core/07.js 的 readPref 对 APPEARANCE_KEYS 会调
    // effectiveDark()→hostThemeIsDark()，但该函数定义在元包 features/16.js；
    // 独立 feature 包没有它 → readPref 抛 ReferenceError 被 catch 吞掉 → 永远返回 fallback
    // （设置页开关读不到 state 里的值）。这里补一份同逻辑兜底（与元包一致：读宿主 data 属性 + color-scheme）。
    function hostThemeIsDark() {
      try {
        const src = document.documentElement.getAttribute('data-ds-theme-source');
        if (src === 'dark') return true;
        if (src === 'light') return false;
      } catch (_) {}
      try { if (document.body && document.body.hasAttribute('data-ds-dark-theme')) return true; } catch (_) {}
      try {
        const cs = getComputedStyle(document.documentElement).colorScheme || '';
        if (cs.includes('dark')) return true;
        if (cs.includes('light')) return false;
      } catch (_) {}
      return false;
    }

    // 子包 head slot 幂等认领：globalThis 级 Set，core 单装/多实例都不撞。
    // 子包传第 3 参 = 执行真实注册的 thunk（各包 ctx.slots.inject/register 签名不同，
    // 由子包自己包成闭包），core 只负责去重 + 调 thunk，不碰 register 真实签名。
    // fallback：旧 core 无此 API 时子包直接调自己的 thunk（见各包 claimSlot helper）。
    function claimHeadSlot(ctx, id, registerThunk, owner) {
      let claims = null;
      try {
        claims = globalThis.__dshCockpitSlotClaims;
        if (!claims) claims = globalThis.__dshCockpitSlotClaims = new Set();
        if (claims.has(id)) return false;
        claims.add(id);
        try {
          const owners = globalThis.__dshCockpitSlotClaimOwners
            || (globalThis.__dshCockpitSlotClaimOwners = {});
          owners[id] = owner;
        } catch (_) { /* owner 记录失败不影响注册 */ }
      } catch (_) {
        claims = null; // globalThis 不可用时退化为不设防，仍尝试注册
      }
      try {
        registerThunk();
        // 插件 fiber 卸载时释放认领：同一页面内重载子包不会因 Set 残留而丢 slot。
        try {
          if (ctx && typeof ctx.effect === 'function') {
            ctx.effect(() => () => { if (claims) { try { claims.delete(id); } catch (_) {} } }, 'dsh-cockpit: claim release ' + id);
          }
        } catch (_) { /* ignore */ }
        return true;
      } catch (e) {
        if (claims) { try { claims.delete(id); } catch (_) {} }
        console.warn(LOG, 'claimHeadSlot register failed:', id, 'owner:', owner, e && e.message ? e.message : e);
        return false;
      }
    }

    // 公共运行时导出给 feature 包（通过 ctx.inject(['cockpitCore']) 取）
    const cockpitCoreApi = {
      version: '0.1.0',
      NS, SERVICE, LOG, PREF_KEYS, PREF_PREFIX, EXT_PREFIX, APPEARANCE_KEYS,
      NAV_MASTER_KEYS, NAV_MASTER_DEFAULTS, setNavMaster, normalizeNavMasters,
      OVERLAY_TOP_Z, QV_BTN_ORDER, STRINGS,
      React, ReactDOM, h, useState, useEffect, useLayoutEffect, useRef, useId, useCallback, t,
      readPref, writePref, readBoolPref, usePref, lsGetItem, lsSetItem, lsRemoveItem, lsScopedKey,
      portal, relativeTime, timeLabel, readService, unwrapRemote, jsonCodec,
      installStyles,
      // 数据 store（原 features/11.js，已并入 core/10.js）：nav/search/rail/suite 共用同一实例。
      store, useStoreData, useSourceSnapshot, mainViewSessionId, owningWorkspaceId, recentWorkspaceIdOf,
      cockpitExtensions, openSession, openWorkspace, addWorkspace, startSessionIn, viewSessionStore,
      subscribePref(fn) { prefListeners.add(fn); return () => prefListeners.delete(fn); },
      claimHeadSlot,
      TYPERT_REMOTE, typertSpec,
      // 批次2：跨子包共用件 + 注册表门面（子包通过 core.Icons/core.Rows 取，不再自带副本）
      Icons: cockpitIcons,
      Rows: cockpitRows,
      Sections: cockpitSections,
      Strings: cockpitStrings,
      hooks: cockpitHooks,
      get face() { return cockpitRegistry.face; },
      get suitePresent() { return cockpitRegistry.suitePresent; },
    };
    return {
      inject: ['slots'],
      apply(ctx) {
        try {
          // core 自带基础样式：feature 包单独安装时也有宿主同款外观（installStyles 幂等，与聚合包重复注入无副作用）。
          installStyles();
        } catch (e) {
          console.warn(LOG, 'install base styles failed:', e?.message ?? e);
        }
        try {
          if (ctx && typeof ctx.provide === 'function') ctx.provide('cockpitCore', cockpitCoreApi);
        } catch (e) {
          console.warn(LOG, 'provide cockpitCore failed:', e?.message ?? e);
        }
        try { window.__dshCockpitCore = cockpitCoreApi; } catch (e) { /* ignore */ }
        // 状态同步是 core 的公共职责：元包在 features/40.js 内联调用 startStateSync，
        // 但独立安装 feature 包时（只有 core，没有元包装配层）没人调 → stateFace 一直为 null
        // → writePref 的 queueStatePatch 直接 return → pref 永不落盘（刷新即丢）。
        // 这里由 core 自己 mount remote 并拉起；全局标志防止与元包重复 mount/sync。
        try {
          if (!window.__dshCockpitCoreStateSyncStarted) {
            window.__dshCockpitCoreStateSyncStarted = true;
            void (async () => {
              // 两段式（照 autoresume 包）：先注入 remote 并 mount 命名空间，再注入 remote.<NS> 拿 face。
              // 一次注入 remote.NS 会死锁——namespace 要 mount 后才存在。
              try {
                await ctx.inject(['remote'], async (rctx) => {
                  const remote = rctx && rctx.remote;
                  if (!remote || typeof remote.$mount !== 'function') return;
                  let dispose = null;
                  // 与元包同一条降级链：宿主没重启时缺新增 RPC，全量 $mount 会 validateContribution
                  // 失败 → 整条插件不激活。按缺失能力逐级剔除，保证 core 的状态同步照常起来。
                  try {
                    dispose = await remote.$mount(TYPERT_REMOTE);
                  } catch (e) {
                    console.warn(LOG, 'core remote mount failed, try without gallery RPC:', e?.message ?? e);
                    try {
                      dispose = await remote.$mount(TYPERT_REMOTE_NO_GALLERY);
                    } catch (e1) {
                      console.warn(LOG, 'core remote mount without gallery failed, also drop reorder RPC:', e1?.message ?? e1);
                      try {
                        dispose = await remote.$mount(TYPERT_REMOTE_NO_GALLERY_NO_REORDER);
                      } catch (e2) {
                        console.warn(LOG, 'core remote mount still failed, fallback to minimal:', e2?.message ?? e2);
                        try {
                          dispose = await remote.$mount(TYPERT_REMOTE_NO_GALLERY_MIN);
                        } catch (e3) {
                          console.warn(LOG, 'core remote mount failed, state sync skipped:', e3?.message ?? e3);
                          return;
                        }
                      }
                    }
                  }
                  if (dispose && typeof ctx.effect === 'function') {
                    try { ctx.effect(() => () => { void dispose(); }, 'dsh-cockpit-core remote'); } catch (_) { /* ignore */ }
                  }
                  await ctx.inject(['remote', 'remote.' + NS], (r2) => {
                    const face = r2 && r2.remote ? r2.remote[NS] : null;
                    if (face) {
                      // 单一 mount 源：core 已 mount 该 namespace，feature 包不要再 $mount（会报 already mounted），
                      // 而是从这里复用同一个 face（getState/patchState/getAutoResumeConfig 等 RPC 都在上面）。
                      try { window.__dshCockpitCoreFace = face; } catch (_) { /* ignore */ }
                      void startStateSync(face);
                      cockpitRegistry.face = face;
                    }
                  });
                });
              } catch (e) {
                console.warn(LOG, 'core state sync inject failed:', e?.message ?? e);
              }
            })();
          }
        } catch (e) {
          console.warn(LOG, 'core state sync setup failed:', e?.message ?? e);
        }
      },
    };
  },
});
