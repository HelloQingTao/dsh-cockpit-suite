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

