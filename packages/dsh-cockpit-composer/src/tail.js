
    // ============ 设置页：composer 开关（可独立安装时显示） ============
    function pageTitle() {
      return t('settings.sec.composer') + ' · ' + (t('settings.nav') || 'Cockpit');
    }
    function Switch({ checked, onChange, label, disabled }) {
      return h('button', {
        className: `${NS}-switch`, role: 'switch', 'aria-checked': checked, 'aria-label': label,
        disabled: disabled ? 'disabled' : undefined,
        onClick: () => { if (!disabled) onChange(!checked); },
      });
    }
    function ComposerToggleRow({ titleKey, descKey, prefKey, fallback }) {
      const val = usePref(prefKey, fallback);
      return h('div', { className: `${NS}-set-row` },
        h('div', { className: `${NS}-set-row-main` },
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          h('div', { className: `${NS}-set-row-desc` }, t(descKey)),
        ),
        h(Switch, { checked: !!val, onChange: (v) => writePref(prefKey, v), label: t(titleKey) }),
      );
    }
    // capsuleVariant 是枚举（mini/panel），不能用布尔 Switch 写 true，必须显式写字符串
    function CapsuleVariantRow() {
      const val = usePref(PREF_KEYS.capsuleVariant, 'mini');
      const pinned = val === 'panel';
      return h('div', { className: `${NS}-set-row` },
        h('div', { className: `${NS}-set-row-main` },
          h('div', { className: `${NS}-set-row-title` }, t('settings.capsuleAuto.title')),
          h('div', { className: `${NS}-set-row-desc` }, t('settings.capsuleAuto.desc')),
        ),
        h(Switch, {
          checked: pinned,
          onChange: (v) => writePref(PREF_KEYS.capsuleVariant, v ? 'panel' : 'mini'),
          label: t('settings.capsuleAuto.title'),
        }),
      );
    }
    // 设置项数据注册到 core.Sections（suite 聚合页与独立页共用同一份渲染逻辑）。
    // capsuleVariant 是枚举（mini/panel），用行级 renderer 保留原样 DOM；其余用默认 ToggleRow。
    // 每个 section 的 tab 为数组：既是 composer 独立页 tab，也是 suite 的 'enhance' 聚合 tab。
    function registerComposerSections() {
      if (!Sections || typeof Sections.register !== 'function') return;
      // —— 以下 4 节从 suite 的 enhance 混合节归位到 composer；tab 同时挂独立页与 enhance。 ——
      // 1. 任务胶囊：capsuleEnabled + hideTodo（hideTodo prefKey 与 suite/31.js 原值逐项一致）。
      Sections.register('composer.sec.capsule', {
        tab: ['composer', 'enhance'], pkg: 'composer', order: 1,
        labelKey: 'settings.sec.capsule',
        rows: [
          { id: 'set-caps', titleKey: 'settings.capsuleToggle.title', descKey: 'settings.capsuleToggle.desc', prefKey: PREF_KEYS.capsuleEnabled, fallback: true },
          { id: 'set-capsule-auto', renderer: CapsuleVariantRow },
          { id: 'set-hidetodo', titleKey: 'settings.hideTodoToggle.title', descKey: 'settings.hideTodoToggle.desc', prefKey: PREF_KEYS.hideOfficialTodo, fallback: true },
        ],
      });
      // 2. 草稿增强：draftKeep / draftRepair / imageMarkers，均 descClamp:true。
      Sections.register('composer.sec.draft', {
        tab: ['composer', 'enhance'], pkg: 'composer', order: 2,
        labelKey: 'settings.sec.composer',
        rows: [
          { id: 'set-draftkeep', titleKey: 'settings.draftKeep.title', descKey: 'settings.draftKeep.desc', prefKey: PREF_KEYS.draftKeep, fallback: true, descClamp: true },
          { id: 'set-draftrepair', titleKey: 'settings.draftRepair.title', descKey: 'settings.draftRepair.desc', prefKey: PREF_KEYS.draftRepair, fallback: true, descClamp: true },
          { id: 'set-imagemarkers', titleKey: 'settings.imageMarkers.title', descKey: 'settings.imageMarkers.desc', prefKey: PREF_KEYS.imageMarkers, fallback: true, descClamp: true },
        ],
      });
      // 4. 模型设定：hideAccountModels / hideOfficialModels，均 descClamp:true，fallback:false。
      Sections.register('composer.sec.models', {
        tab: ['composer', 'enhance'], pkg: 'composer', order: 4,
        labelKey: 'settings.sec.models',
        rows: [
          { id: 'set-hide-account-models', titleKey: 'settings.hideAccount.title', descKey: 'settings.hideAccount.desc', descClamp: true, prefKey: PREF_KEYS.hideAccountModels, fallback: false },
          { id: 'set-hide-official-models', titleKey: 'settings.hideOfficial.title', descKey: 'settings.hideOfficial.desc', descClamp: true, prefKey: PREF_KEYS.hideOfficialModels, fallback: false },
        ],
      });
      // 7. 会话队列：queueSettingsChildren 的 5 项（原 suite/31.js:290-335），均 descClamp:true，fallback:true。
      Sections.register('composer.sec.queue', {
        tab: ['composer', 'enhance'], pkg: 'composer', order: 7,
        labelKey: 'settings.sec.queue',
        rows: [
          { id: 'set-queuevault', titleKey: 'queueVault.settings.title', descKey: 'queueVault.settings.desc', descClamp: true, prefKey: PREF_KEYS.queueVault, fallback: true },
          { id: 'set-queue-pullback', titleKey: 'settings.queuePullBack.title', descKey: 'settings.queuePullBack.desc', descClamp: true, prefKey: PREF_KEYS.queuePullBack, fallback: true },
          { id: 'set-queue-runnow', titleKey: 'settings.queueRunNow.title', descKey: 'settings.queueRunNow.desc', descClamp: true, prefKey: PREF_KEYS.queueRunNow, fallback: true },
          { id: 'set-queue-autostop', titleKey: 'settings.queueAutoSendOnStop.title', descKey: 'settings.queueAutoSendOnStop.desc', descClamp: true, prefKey: PREF_KEYS.queueAutoSendOnStop, fallback: true },
          { id: 'set-fork-aside', titleKey: 'queueVault.forkAutoAside.title', descKey: 'queueVault.forkAutoAside.desc', descClamp: true, prefKey: PREF_KEYS.forkAutoAside, fallback: true },
        ],
      });
    }
    function ComposerPage() {
      const sections = Rows && typeof Rows.renderSections === 'function'
        ? Rows.renderSections('composer', Sections, Rows)
        : [];
      return h('div', { className: `${NS}-composer-page`, style: { padding: '16px 20px' } },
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

    // ============ 装配：DOM 同步 + 设置页 ============
    let syncStarted = false;
    function startComposerSyncs(ctx) {
      if (syncStarted) return;
      syncStarted = true;
      try { installStyles && installStyles(); } catch (e) { /* ignore */ }
      try { syncModelHide && syncModelHide(); } catch (e) { /* ignore */ }
      try { installQuestionCardTip && installQuestionCardTip(ctx); } catch (e) { console.warn(LOG, 'installQuestionCardTip failed', e); }
    }

    // 独立安装时的 head/dock slot（装 suite 时由 40.js 统一注册，这里让位不调用）。
    // 抽出成独立函数：本轮调用点仍在让位检查之后；Step E 删 40.js 时再前移调用点去让位，
    // 届时 claimSlot/claimHeadSlot 的幂等 Set 防止与残留注册重复。
    function registerComposerSlots(ctx) {
      // 任务胶囊：会话 header 右对齐工具区（照 suite/40.js:80-104）。
      // Capsule 组件在 features/22.js 已认领，独立装可见；与 conv-search 同为
      // conversation.session.header.utilities slot，靠不同 id 并存。
      try {
        claimSlot(ctx, `${NS}-capsule`, () => {
          const dispose = ctx.slots.inject('conversation.session.header.utilities', () =>
            ctx.slots.register(
              {
                name: 'conversation.session.header.utilities',
                id: `${NS}-capsule`,
                order: -20,
                label: 'Cockpit capsule',
                inject: (sessionId) => ({ sessionId }),
              },
              (props) => h(Capsule, {
                useProjection: props && props.useProjection,
                sessionId: props && props.sessionId,
                inputActions: props && props.inputActions,
              }),
            ),
          );
          ctx.effect(() => dispose, 'dsh-cockpit-composer: capsule slot');
        }, 'composer');
      } catch (e) { console.warn(LOG, 'capsule slot failed', e); }
      // 顶掉官方 TodoDock（照 suite/40.js:128-162）。开关关闭或胶囊关闭时注销，把格还给官方。
      try {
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
            const unsubTodo = subscribePref(sync);
            return () => {
              if (unsubTodo) unsubTodo();
              if (disposeEntry) disposeEntry();
            };
          });
          ctx.effect(() => disposeTodoSlot, 'dsh-cockpit-composer: hide official todo slot');
      } catch (e) { console.warn(LOG, "hide todo slot failed", e); }
      // 图片草稿保留：conversation.input.dock 隐形观察者（照元包 features/40.js:236-254）
      try {
        claimSlot(ctx, `${NS}-draft-keeper`, () => {
          const dispose = ctx.slots.inject('conversation.input.dock', () =>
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
          ctx.effect(() => dispose, 'dsh-cockpit-composer: draft keeper slot');
        }, 'composer');
      } catch (e) { console.warn(LOG, 'draft keeper slot failed', e); }
      // 队列保险箱：conversation.input.dock 按 id 去重注册（与 suite 同名，装 suite 时去重）。
      // 能力与 suite/40.js 的 queue-vault slot 逐项一致；remoteFace 走本地 helper，杜绝 ReferenceError。
      try {
        claimSlot(ctx, `${NS}-queue-vault`, () => {
          const dispose = ctx.slots.inject('conversation.input.dock', () =>
            ctx.slots.register(
              {
                name: 'conversation.input.dock',
                id: `${NS}-queue-vault`,
                order: 10,
                label: 'Cockpit queue vault',
                inject: (sessionId) => {
                  const rf = remoteFace();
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
                      const remote = rf || remoteFace();
                      if (!remote || typeof remote.reorderQueue !== 'function') throw new Error('reorder unavailable');
                      const res = await remote.reorderQueue(sessionId, JSON.stringify(ids));
                      return typeof unwrapRemote === 'function' ? unwrapRemote(res) : res;
                    },
                    canReorder: !!(rf && typeof rf.reorderQueue === 'function'),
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
          ctx.effect(() => dispose, 'dsh-cockpit-composer: queue vault slot');
        }, 'composer');
      } catch (e) { console.warn(LOG, 'queue vault slot failed', e); }
      // 文内图片位置标记：conversation.input.dock 再挂一个渲染 null 的观察者（与 keeper 不同 id 并存）。
      // 监听 attachmentIds 变化 → 新增图片在光标处插 [图片N]、删图片删标记并顺延重编号。
      try {
        claimSlot(ctx, `${NS}-image-marker`, () => {
          const dispose = ctx.slots.inject('conversation.input.dock', () =>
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
          ctx.effect(() => dispose, 'dsh-cockpit-composer: image marker slot');
        }, 'composer');
      } catch (e) { console.warn(LOG, 'image marker slot failed', e); }
    }

    function register(ctx) {
      // 先注册设置项数据（无条件，装 suite 时也注册，为聚合页共用渲染铺路）。
      registerComposerSections();
      // 聚合包在场就让位（聚合包 features/40.js 已装配全部 composer）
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
        if (suiteInstalled() || (ctx && typeof ctx.get === 'function' && ctx.get('cockpitExtensions'))) {
          console.info(LOG, '聚合包已提供 composer 装配，跳过独立注册');
          return;
        }
      } catch (e) { /* 独立安装，继续 */ }
      startComposerSyncs(ctx);
      registerComposerSlots(ctx);
      // 设置页
      try {
        const dispose = ctx.slots.inject('settings.section', () =>
          ctx.slots.register(
            { name: 'settings.section', id: 'dsh-cockpit-composer', order: 164, label: () => pageTitle() },
            () => h(ComposerPage),
          ),
        );
        ctx.effect(() => dispose, 'dsh-cockpit-composer: settings slot');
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
          try { ctx.effect(() => () => clearInterval(id), 'dsh-cockpit-composer: wait core'); } catch (e) { /* ignore */ }
        }
      },
    };
  },
});
