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
