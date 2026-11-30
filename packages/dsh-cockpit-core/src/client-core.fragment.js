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
        'settings.plugins.name.sessionbin': 'Session bin',
        'settings.plugins.name.webseek': 'WebSeek',
        'settings.plugins.name.markdownfence': 'Markdown Fence',
        'settings.plugins.name.composetray': 'Composer Tray',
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
        'settings.railGlass.desc': 'Put a frosted glass backing behind the left sidebar to soften the wallpaper and keep text readable. On by default.',
        'settings.railGlass.material.title': 'Glass material',
        'settings.railGlass.material.desc': 'Same material library as bubbles and the input box.',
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
        'about.plugin.markdownfence': 'Render fenced Markdown blocks into rich styled content',
        'about.plugin.composetray': 'Collect the chat input\'s bottom icons into a tray: reorder, hide and fold away',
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
        'settings.plugins.name.sessionbin': '会话回收站',
        'settings.plugins.name.webseek': 'WebSeek 联网搜索',
        'settings.plugins.name.markdownfence': 'Markdown 增强',
        'settings.plugins.name.composetray': '输入栏工具托盘',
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
        'settings.railGlass.desc': '给左侧栏铺一层磨砂玻璃衬底，柔化壁纸、让文字更清楚；默认打开。',
        'settings.railGlass.material.title': '玻璃材质',
        'settings.railGlass.material.desc': '与气泡、输入框同一套公共材质库。',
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
        'about.plugin.markdownfence': '把对话里的 Markdown 围栏渲染成富样式内容',
        'about.plugin.composetray': '把输入框底部图标收进托盘，可排序、隐藏与折叠',
        'about.plugin.railist': '统一整理侧栏面板与排序',
        'about.plugin.railzero': '收起侧栏后彻底清空左轨',
        'about.plugin.arranger': '给设置页分区加拖拽排序与自定义分组',
        'about.plugin.fallback': '模型限额或限流时自动切下一个继续',
        'about.plugin.multifolder': '副工作目录：输入框「+」里管理，@ 直接引用',
        'about.plugin.globalprompt': '全局指令面板',
        'about.plugin.powermenu': '设置页右上角电源按钮，刷新 / 重启 / 关闭服务',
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
    // 旧宿主回退链：reorderQueue 是本次新增 RPC，未重启的宿主没有它，直接全量 $mount
    // 会 validateContribution 失败 → 整条插件不激活。故按「缺失能力」逐级剔除：
    //   NO_REORDER            仅缺重排 RPC（最常见：插件升级了但宿主没重启）
    //   NO_REORDER_NO_TABMENU 再缺「移入回收站」页签菜单 RPC
    //   NO_REORDER_MIN        再缺壁纸媒体三 RPC（最旧宿主）
    // 任一降级只是对应能力缺席，其余功能照常；重启宿主后自动回到完整版。
    const TYPERT_REMOTE_NO_REORDER = {
      package: NS,
      descriptors: buildRemoteDescriptors([`${NS}/reorderQueue`]),
    };
    const TYPERT_REMOTE_NO_REORDER_NO_TABMENU = {
      package: NS,
      descriptors: buildRemoteDescriptors([
        `${NS}/reorderQueue`,
        `${NS}/tabMenuProviderStatus`,
        `${NS}/tabMenuSetProvider`,
      ]),
    };
    const TYPERT_REMOTE_NO_REORDER_MIN = {
      package: NS,
      descriptors: buildRemoteDescriptors([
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
      // 左侧栏玻璃衬底：默认开；不透明度/模糊可调；材质取自公共库（follow/grid/flow）
      railGlassBacking: `${NS}.railGlassBacking`,
      railGlassAlpha: `${NS}.railGlassAlpha`,
      railGlassBlur: `${NS}.railGlassBlur`,
      railGlassMaterial: `${NS}.railGlassMaterial`,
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
