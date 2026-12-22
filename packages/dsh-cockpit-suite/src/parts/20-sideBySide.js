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
    function MirrorFallback({ reason }) {
      return h('div', { className: `${NS}-mirror-fallback` },
        h('div', { className: `${NS}-mirror-fallback-title` }, t('mirror.unavailable')),
        h('div', { className: `${NS}-mirror-fallback-hint` }, t('mirror.unavailable.hint')),
        reason ? h('code', { className: `${NS}-mirror-fallback-code` }, String(reason)) : null,
      );
    }
    let mirrorOpener = null;
    let mirrorRowSyncTick = null;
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
    function FixedChatView(props) {
      return h(React.Fragment, null,
        props.renderSlot('conversation.session', { view: 'chat' }));
    }
    // 稳定的引用：每次渲染都新建 slots / params 对象，会被 factory 当成「新注册」，
    // 导致内嵌会话反复重挂 → 输入框焦点丢失、右侧窗口闪烁。提到模块级复用。
    const MIRROR_CONTENT_PROPS = { variant: 'embedded', phase: 'active', hero: false };
    const MIRROR_VIEW_SLOTS = { views: FixedChatView };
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
