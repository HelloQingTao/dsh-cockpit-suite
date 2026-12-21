    // ---------- 装配 ----------

    // suite 插件增强：composerIndicator 整节（原 suite/31.js enhance 里的 indicator
    // label/desc + BikeRiderSettings 逐项保留），注册到 core.Sections 供聚合页拉取。
    function BikeRiderSection({ hidden }) {
      return h('section', {
        className: `${NS}-set-sec`,
        'data-sec-key': 'settings.sec.composerIndicator',
        'data-sec-label': 'settings.sec.composerIndicator',
        hidden: hidden ? true : undefined,
      },
        h('div', { className: `${NS}-set-sec-body` },
          h('div', { key: 'composer-indicator-label', className: `${NS}-set-row-title`, style: { marginTop: 8 } }, t('settings.sec.composerIndicator')),
          h('div', { key: 'composer-indicator-desc', className: `${NS}-set-row-desc`, style: { marginBottom: 6 } }, t('settings.sec.composerIndicator.desc')),
          h(BikeRiderSettings, { key: 'set-bikerider' }),
        ),
      );
    }
    function registerSuiteSections() {
      if (!cockpitSections || typeof cockpitSections.register !== 'function') return;
      cockpitSections.register('suite.sec.bikerider', {
        tab: ['enhance'], pkg: 'suite', order: 8,
        labelKey: 'settings.sec.composerIndicator',
        Component: BikeRiderSection,
      });
    }

    function registerSlots(ctx, face, sources) {
      // 记住远端 face（下面若干 inject 闭包里会用同名局部变量 face 遮蔽，这里先存一份远端句柄）
      const remoteFace = face;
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
                // 拖拽整行重排：调 host 半 reorderQueue(sessionId, orderJson)。
                // 未重启的旧宿主没有该 RPC → canReorder=false，组件不注入把手（优雅缺席）。
                reorderQueue: async (ids) => {
                  const rf = remoteFace;
                  if (!rf || typeof rf.reorderQueue !== 'function') throw new Error('reorder unavailable');
                  const res = await rf.reorderQueue(sessionId, JSON.stringify(ids));
                  return typeof unwrapRemote === 'function' ? unwrapRemote(res) : res;
                },
                canReorder: !!(remoteFace && typeof remoteFace.reorderQueue === 'function'),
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
            reorderQueue: props && props.reorderQueue,
            canReorder: props && props.canReorder,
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

      // 3c2b. 文内图片位置标记：再挂一个渲染 null 的观察者（图片标记默认开）。
      //       监听 attachmentIds 变化 → 新增图片在光标处插 [图片N]、删图片删标记并顺延重编号。
      //       与 keeper 不同 id 并存；恢复草稿的图片由 keeper 记入 suppressedMarkerIds 跳过。
      const disposeImageMarker = ctx.slots.inject('conversation.input.dock', () =>
        ctx.slots.register(
          {
            name: 'conversation.input.dock',
            id: `${NS}-image-marker`,
            order: 12,
            label: 'Cockpit image position marker',
            inject: (sessionId) => ({ sessionId }),
          },
          (props) => h(ImageMarkerObserver, {
            ctx,
            sessionId: props && props.sessionId,
            useInput: props && props.useInput,
            inputActions: props && props.inputActions,
            input: props && props.input,
          }),
        ),
      );
      ctx.effect(() => disposeImageMarker, 'dsh-cockpit: image marker slot');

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

      // 4b. 设置弹框左栏「Cockpit」条目左侧图标：不注册时宿主回退成默认齿轮 ⚙。
      //     注册 settings.section.icon（id 必须等于目标 section 的 id=NS），owner props={size,active}。
      //     图标画风对齐宿主 medium：16×16 viewBox、fill=none、stroke=currentColor、stroke-width 1.3、圆头圆角。
      const disposeSettingsIconSlot = ctx.slots.inject('settings.section.icon', () =>
        ctx.slots.register(
          { name: 'settings.section.icon', id: NS },
          (props) => {
            const size = (props && props.size) || 16;
            return h('svg', {
              width: size, height: size, viewBox: '0 0 16 16', fill: 'none',
              stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round', strokeLinejoin: 'round',
              'aria-hidden': 'true',
            },
              h('path', { d: 'M8 2.4l5 2.6-5 2.6-5-2.6 5-2.6z' }),
              h('path', { d: 'M3 8l5 2.6 5-2.6' }),
              h('path', { d: 'M3 11l5 2.6 5-2.6' }),
            );
          },
        ),
      );
      ctx.effect(() => disposeSettingsIconSlot, 'dsh-cockpit: settings nav icon slot');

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

      // 5c. 右栏「打开的文档页签」右键 → 引用文件（复用宿主 sidebar.right.tab.menu.item 槽）
      try {
        registerDocumentTabQuoteMenu(ctx);
      } catch (e) {
        console.warn(LOG, 'doc tab quote menu unavailable:', e?.message ?? e);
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
        prefListeners.add(applyBubbleMaterialNow);
        prefListeners.add(applyComposerMaterialNow);
        prefListeners.add(applyRailGlassBackingNow);
        prefListeners.add(applyThemeComposerChipNow);
        // 动态壁纸元数据列表由宿主同步过来时，先刷新内存再重绘（跨客户端换壁纸即时生效）
        prefListeners.add((key) => { if (!key || key === PREF_KEYS.themeBgLiveMeta) { try { liveStore.reloadFromPref(); } catch (e) { /* ignore */ } } });
        prefListeners.add(applyThemeBackgroundNow);
        prefListeners.add(applyThemeBubbleNow);
        prefListeners.add(applyWechatAvatarsNow);
        // 深浅分档：系统外观切换时，读当前档的镜像键重绘（有未保存草稿则先回滚）。
        // 已有的 installEmbedThemeSync observer 只 sweep iframe，不触发主题重绘，故独立监听。
        let appearanceMo = null;
        try {
          appearanceMo = new MutationObserver(() => {
            try { onAppearanceModeChange(); } catch (e) { /* ignore */ }
          });
          appearanceMo.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] });
          appearanceMo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-ds-theme-source', 'data-ds-dark-theme'] });
        } catch (e) { appearanceMo = null; }
        ctx.inject(['theme'], (scope) => {
          themeState.service = scope.theme;
          migrateThemeGlowSplit(); // 「质感/发光」拆分一次性迁移（旧 themeTexture='glow' → themeGlow=true + 质感无）
          migrateThemeFxSplit(); // 「主题效果」拆分一次性迁移（旧 'none' → 'clear'，保留原观感）
          // 气泡材质迁移改到 startStateSync 拿到 profile 权威值后执行（normalizeBubbleMaterial），
          // 避免此处 hostRawState 仍为空时误判。这里只先按解析值应用。
          applyThemeColorNow();
          applyThemeEffectNow(); // 启动即应用毛玻璃/液态玻璃层（reload 后也要恢复）
          applyBubbleMaterialNow(); // 气泡材质纹理（grid/flow 时叠浮雕）
          applyComposerMaterialNow(); // 输入框材质纹理
          applyRailGlassBackingNow(); // 左侧栏玻璃衬底
          applyThemeTextureNow(); // 质感层（柔光/噪点/纸质）同上
          applyThemeComposerBorderNow(); // 输入框边框样式（默认/虚线框）
          applyThemeComposerChipNow(); // 输入框底部按钮材质（玻璃芯片/跟随背景/保持原样）
          migrateThemeBgVisibility(); // 「可见度」语义升级：旧值<60 抬到 80（一次性）
          applyThemeBackgroundNow(); // 全图背景层同上（依赖 fx 状态决定玻璃归属）
          applyThemeBubbleNow(); // 我的消息气泡主题底色（独立开关）
          applyWechatAvatarsNow(); // 微信式消息头像
          currentDark = hostThemeIsDark(); // 深浅分档：记录启动档，避免首次切换误判
        });
        ctx.effect(() => () => {
          if (appearanceMo) { try { appearanceMo.disconnect(); } catch { /* ignore */ } appearanceMo = null; }
          prefListeners.delete(applyThemeColorNow);
          prefListeners.delete(applyThemeEffectNow);
          prefListeners.delete(applyThemeTextureNow);
          prefListeners.delete(applyThemeComposerBorderNow);
          prefListeners.delete(applyBubbleMaterialNow);
          prefListeners.delete(applyComposerMaterialNow);
          prefListeners.delete(applyRailGlassBackingNow);
          prefListeners.delete(applyThemeComposerChipNow);
          prefListeners.delete(applyThemeBackgroundNow);
          prefListeners.delete(applyThemeBubbleNow);
          if (themeState.disposer) {
            try { themeState.disposer(); } catch { /* already gone */ }
            themeState.disposer = null;
          }
          themeState.service = null;
          applyThemeEffectStyle(null); // 插件卸载时连 fx 层（含折射 SVG）一起撤
          setStyleById(THEME_BUBBLE_MATERIAL_STYLE_ID, null);
          setStyleById(THEME_COMPOSER_MATERIAL_STYLE_ID, null);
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

    // ── 设置弹层动态对比度墨色守卫 ───────────────────────────────────────────
    // 背景：弹层材质有 默认实底/毛玻璃/液态玻璃/通透 四档，同一弹层在不同材质下
    // 明暗差异巨大（白→暗）。单一墨色无法都清晰，且用户要求「不改任何材质」。
    // 方案：只翻转弹层内的文字墨色 token——运行时按「面板实际 α × 壁纸亮度」合成
    // 有效亮度，自动选深/浅墨色（按对比度而非亮度阈值）。表单控件与面板同层
    // 透明，随 token 一起翻转即清晰。左栏选中保留品牌色药丸。
    const DIALOG_INK_CSS = `
html:root [role="dialog"][data-ck-fg="dark"]{
  color:#0f1115;
  --dsw-alias-label-primary:#0f1115;
  --dsw-alias-label-secondary:#4a4f56;
  --dsw-alias-label-tertiary:#6b7078;
}
html:root [role="dialog"][data-ck-fg="light"]{
  color:#f7f5ef;
  --dsw-alias-label-primary:#f7f5ef;
  --dsw-alias-label-secondary:rgba(247,245,239,.78);
  --dsw-alias-label-tertiary:rgba(247,245,239,.6);
}
html:root [role="dialog"][data-ck-fg="dark"] .dsh-cockpit-theme-card-label{color:#4a4f56!important;font-weight:500!important;}
html:root [role="dialog"][data-ck-fg="light"] .dsh-cockpit-theme-card-label{color:rgba(247,245,239,.85)!important;font-weight:500!important;}
html:root [role="dialog"] [class*="navCell"][class*="active"]{
  background:color-mix(in srgb,var(--dsw-alias-brand-primary,#7c3aed) 12%,transparent)!important;
  box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsw-alias-brand-primary,#7c3aed) 34%,transparent)!important;
  border-radius:10px!important;
}
`;

    function installDialogInkGuard(ctx) {
      if (typeof window === 'undefined' || typeof document === 'undefined') return;
      if (window.__ckDialogInkInstalled) return;
      window.__ckDialogInkInstalled = true;

      const STYLE_ID = 'dsh-cockpit-dialog-ink';
      if (!document.getElementById(STYLE_ID)) {
        const st = document.createElement('style');
        st.id = STYLE_ID;
        st.textContent = DIALOG_INK_CSS;
        (document.head || document.documentElement).appendChild(st);
      }

      let wallImg = null;
      let wallUrl = '';
      let wallReady = false;
      let wallCanvas = null;

      function parseColor(s) {
        if (!s) return null;
        let m = /rgba?\(([^)]+)\)/.exec(s);
        if (m) {
          const p = m[1].split(/[,\s\/]+/).filter(Boolean).map(Number);
          return { r: p[0] || 0, g: p[1] || 0, b: p[2] || 0, a: (p[3] == null ? 1 : p[3]) };
        }
        m = /color\(srgb\s+([^)]+)\)/.exec(s);
        if (m) {
          const p = m[1].split(/[\s\/]+/).filter(Boolean).map(Number);
          return { r: (p[0] || 0) * 255, g: (p[1] || 0) * 255, b: (p[2] || 0) * 255, a: (p[3] == null ? 1 : p[3]) };
        }
        return null;
      }
      function lin(c) { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
      function relL(r, g, b) { return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b); }

      function getWallUrl() {
        const layer = document.getElementById('dsh-cockpit-bg-layer');
        if (!layer) return '';
        const bi = getComputedStyle(layer).backgroundImage || '';
        const m = /url\((?:"|')?(data:[^"')]+)(?:"|')?\)/.exec(bi);
        return m ? m[1] : '';
      }
      function ensureWallImg(url) {
        if (url === wallUrl) return;
        wallUrl = url;
        wallReady = false;
        wallImg = null;
        if (!url) return;
        const im = new Image();
        im.onload = () => { wallImg = im; wallReady = true; };
        im.onerror = () => { wallImg = null; wallReady = false; };
        im.src = url;
      }
      // 以 cover 逻辑把面板矩形映射到壁纸，采样其平均色（只取面板覆盖区域）
      function sampleWall(panel) {
        ensureWallImg(getWallUrl());
        if (!wallImg || !wallReady || !wallImg.naturalWidth) return null;
        const r = panel.getBoundingClientRect();
        if (!r.width || !r.height) return null;
        const W = 56, H = 56;
        if (!wallCanvas) wallCanvas = document.createElement('canvas');
        wallCanvas.width = W; wallCanvas.height = H;
        const cx = wallCanvas.getContext('2d', { willReadFrequently: true });
        if (!cx) return null;
        const vw = window.innerWidth || 1, vh = window.innerHeight || 1;
        const scale = Math.max(vw / wallImg.naturalWidth, vh / wallImg.naturalHeight, 1e-6);
        const ox = (vw - wallImg.naturalWidth * scale) / 2;
        const oy = (vh - wallImg.naturalHeight * scale) / 2;
        const sx = (r.left - ox) / scale, sy = (r.top - oy) / scale;
        const sw = r.width / scale, sh = r.height / scale;
        cx.clearRect(0, 0, W, H);
        try { cx.drawImage(wallImg, sx, sy, sw, sh, 0, 0, W, H); } catch (e) { return null; }
        let data;
        try { data = cx.getImageData(0, 0, W, H).data; } catch (e) { return null; }
        let n = 0, R = 0, G = 0, B = 0;
        for (let i = 0; i < data.length; i += 4) { R += data[i]; G += data[i + 1]; B += data[i + 2]; n++; }
        return n ? [R / n, G / n, B / n] : null;
      }
      function bodyBase() {
        const cs = getComputedStyle(document.body || document.documentElement);
        const c = parseColor(cs.backgroundColor);
        return (c && c.a > 0.98) ? [c.r, c.g, c.b] : null;
      }
      function chooseInk(L) {
        // 白墨 / 深墨 谁对比度高选谁（等价亮度分界≈0.182，按实际对比度判定更稳）
        const cW = (0.91 + 0.05) / (L + 0.05);
        const cD = (L + 0.05) / (0.0061 + 0.05);
        return cD > cW ? 'dark' : 'light';
      }
      function refresh() {
        if (typeof document === 'undefined' || document.visibilityState === 'hidden') return;
        const panels = document.querySelectorAll('[role="dialog"]');
        for (let i = 0; i < panels.length; i++) {
          const panel = panels[i];
          if (panel.offsetWidth < 480 || panel.offsetHeight < 360) continue;
          const bg = parseColor(getComputedStyle(panel).backgroundColor);
          if (!bg) continue;
          let er, eg, eb;
          if (bg.a >= 0.999) { er = bg.r; eg = bg.g; eb = bg.b; }
          else {
            const behind = sampleWall(panel) || bodyBase();
            if (!behind) continue;
            er = bg.a * bg.r + (1 - bg.a) * behind[0];
            eg = bg.a * bg.g + (1 - bg.a) * behind[1];
            eb = bg.a * bg.b + (1 - bg.a) * behind[2];
          }
          const mode = chooseInk(relL(er, eg, eb));
          if (panel.getAttribute('data-ck-fg') !== mode) panel.setAttribute('data-ck-fg', mode);
          // 有实底（背景色 α≥0.5）的控件（白底下拉/编辑器/选中药丸、品牌按钮等）
          // 按「自身有效背景」局部定墨色，避免整层 token 翻浅后出现白底白字。
          // 透明元素不动，继续继承面板 token。
          const cache = new Map();
          const effOf = (el) => {
            if (el === panel) return [er, eg, eb];
            if (cache.has(el)) return cache.get(el);
            const par = el.parentElement;
            const base = (par && (par === panel || panel.contains(par))) ? effOf(par) : [er, eg, eb];
            const ownBg = parseColor(getComputedStyle(el).backgroundColor);
            const out = (ownBg && ownBg.a > 0)
              ? [ownBg.a * ownBg.r + (1 - ownBg.a) * base[0],
                 ownBg.a * ownBg.g + (1 - ownBg.a) * base[1],
                 ownBg.a * ownBg.b + (1 - ownBg.a) * base[2]]
              : base;
            cache.set(el, out);
            return out;
          };
          const all = panel.querySelectorAll('*');
          for (let j = 0; j < all.length; j++) {
            const el = all[j];
            // 主题卡里的迷你预览条本身就是用 label token 画的底色，再给它贴 token 会自我
            // 指涉：写 token→改自身底色→下一轮 ink 翻转→闪烁。跳过整个预览区。
            if (el.closest && el.closest('.' + NS + '-theme-pv')) continue;
            const ownBg = parseColor(getComputedStyle(el).backgroundColor);
            if (ownBg && ownBg.a >= 0.5) {
              const eff = effOf(el);
              const ink = chooseInk(relL(eff[0], eff[1], eff[2]));
              if (el.dataset.ckInk !== ink) {
                el.dataset.ckInk = ink;
                if (ink === 'dark') {
                  el.style.setProperty('--dsw-alias-label-primary', '#0f1115');
                  el.style.setProperty('--dsw-alias-label-secondary', '#5a5f66');
                  el.style.setProperty('--dsw-alias-label-tertiary', '#8a8f96');
                  el.style.setProperty('color', '#0f1115', 'important');
                } else {
                  el.style.setProperty('--dsw-alias-label-primary', '#f7f5ef');
                  el.style.setProperty('--dsw-alias-label-secondary', 'rgba(247,245,239,.78)');
                  el.style.setProperty('--dsw-alias-label-tertiary', 'rgba(247,245,239,.6)');
                  el.style.setProperty('color', '#f7f5ef', 'important');
                }
              }
            } else if (el.dataset.ckInk) {
              delete el.dataset.ckInk;
              el.style.removeProperty('--dsw-alias-label-primary');
              el.style.removeProperty('--dsw-alias-label-secondary');
              el.style.removeProperty('--dsw-alias-label-tertiary');
              el.style.removeProperty('color');
            }
          }
        }
      }
      let deb = 0;
      const schedule = () => { if (deb) return; deb = setTimeout(() => { deb = 0; refresh(); }, 120); };
      refresh();
      [300, 900, 1800, 3000].forEach((d) => setTimeout(refresh, d));
      try { window.addEventListener('resize', schedule, { passive: true }); } catch (e) { /* ignore */ }
      const iv = setInterval(refresh, 260);
      if (ctx && typeof ctx.effect === 'function') {
        ctx.effect(() => () => {
          clearInterval(iv);
          window.removeEventListener('resize', schedule);
          if (deb) { clearTimeout(deb); deb = 0; }
        }, 'dsh-cockpit: dialog ink guard');
      }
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
        moduleCtx = ctx;
        installStyles();
        registerSuiteSections();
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
        // header 对比度守卫常驻钩子（与标签条解耦）：修「tabBar 关闭时右上角/右栏图标不翻白」。
        // 只要有静态壁纸就生效，不依赖会话标签条是否开启。
        try {
          installHeaderColorHooks(ctx);
        } catch (e) {
          console.warn(LOG, 'header color guard: setup failed:', e?.message ?? e);
        }
        // 设置弹层动态对比度墨色守卫：按材质实际 α + 壁纸亮度自动翻深/浅墨色，
        // 保证四种材质下弹层文字都清晰（不改任何材质/玻璃）。纯 DOM 能力。
        try {
          installDialogInkGuard(ctx);
        } catch (e) {
          console.warn(LOG, 'dialog ink guard: setup failed:', e?.message ?? e);
        }
        // 嵌入面板主题同步：纯 DOM 能力，修「第三方 iframe 面板不跟宿主题」的坑。
        try {
          installEmbedThemeSync(ctx);
        } catch (e) {
          console.warn(LOG, 'embed theme sync: setup failed:', e?.message ?? e);
        }
        // 提问卡选项说明悬浮全文 tip：纯 DOM 事件委托（portal 到 body，不占原空间、不跳动）。
        try {
          installQuestionCardTip(ctx);
        } catch (e) {
          console.warn(LOG, 'question-card tip: setup failed:', e?.message ?? e);
        }
        // 单一挂载源：core 包已承担 $mount（见 core 的 state sync 块），并把 face 存到
        // window.__dshCockpitCoreFace。桌面端 core 先激活 → 本包再 $mount 会 already mounted；
        // verify 端本包先激活 → core 挂失败被吞。两种时序都要能活：本包先挂则用自己挂的 face；
        // core 先挂则复用 core face，全档失败也不抛异常炸卡片。
        let disposeRemote = null;
        if (!window.__dshCockpitCoreFace) {
          try {
            disposeRemote = await ctx.remote.$mount(TYPERT_REMOTE);
          } catch (e) {
            console.warn(LOG, 'remote full mount failed, try without gallery RPC (host needs restart?):', e?.message ?? e);
            try {
              disposeRemote = await ctx.remote.$mount(TYPERT_REMOTE_NO_GALLERY);
            } catch (e1) {
              console.warn(LOG, 'remote mount without gallery failed, also drop reorder RPC:', e1?.message ?? e1);
              try {
                disposeRemote = await ctx.remote.$mount(TYPERT_REMOTE_NO_GALLERY_NO_REORDER);
              } catch (e2) {
                console.warn(LOG, 'remote mount still failed, fallback to minimal (drop tab-menu + media too):', e2?.message ?? e2);
                try {
                  disposeRemote = await ctx.remote.$mount(TYPERT_REMOTE_NO_GALLERY_MIN);
                } catch (e3) {
                  // core 可能已先挂成功（桌面端）；全档失败也不抛，注入时复用 core face。
                  console.warn(LOG, 'remote all mounts failed (core may have mounted first):', e3?.message ?? e3);
                }
              }
            }
          }
        } else {
          console.log(LOG, 'remote: reuse core-mounted face (skip duplicate $mount)');
        }
        if (disposeRemote) ctx.effect(() => () => { void disposeRemote(); }, 'dsh-cockpit remote mount');
        await ctx.inject(['slots', 'remote', `remote.${NS}`], (rctx) => {
          const face = rctx.remote?.[NS] || window.__dshCockpitCoreFace;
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
