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
      // grid/flow 已从全局主题效果移除（迁到气泡/输入框材质），旧值一律按 clear 归一化，避免无卡高亮。
      const fx = (fxRaw === 'solid' || fxRaw === 'frosted' || fxRaw === 'liquid' || fxRaw === 'clear')
        ? fxRaw : 'clear';
      const texture = usePref(PREF_KEYS.themeTexture, 'brushed');
      const glowPref = usePref(PREF_KEYS.themeGlow, 'soft');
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
          h(ResetBtn, { key: 'dot-reset', onClick: () => { writePref(PREF_KEYS.themeDotSpacing, 22); writePref(PREF_KEYS.themeDotOpacity, 10); } }),
          h('div', { key: 'tp-pixel-label', className: `${NS}-tint-label` }, t('theme.bg.pixel.title')),
          h('div', { key: 'tp-pixel-cards', className: `${NS}-theme-cards ${NS}-cols-3`, role: 'group', 'aria-label': t('theme.bg.pixel.title') },
            THEME_PIXEL_PRESETS.map((p) =>
              h(EffectCard, {
                key: p.id, active: bgPreset === p.id, label: t(p.labelKey),
                onPick: () => { writePref(PREF_KEYS.themeBgPreset, p.id); enablePresets(); },
              },
                h('span', { className: `${NS}-bg-pv`, style: { backgroundImage: `url("${(!(document.body && document.body.hasAttribute('data-ds-dark-theme')) && p.srcLight) ? p.srcLight : p.src}")`, backgroundSize: 'cover', imageRendering: 'pixelated' } }),
              ),
            ),
          ),
          h(ToggleRow, {
            key: 'tp-pixel-grid',
            titleKey: 'theme.bg.pixel.grid',
            descKey: 'theme.bg.pixel.gridDesc',
            prefKey: PREF_KEYS.themePixelGrid,
            fallback: true,
            onToggle: (next) => { writePref(PREF_KEYS.themePixelGrid, next); },
          }),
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
            h(ResetBtn, { key: 'bg-tune-reset', onClick: () => { writePref(PREF_KEYS.themeBgOpacity, 80); writePref(PREF_KEYS.themeBgBlur, 10); } }),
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
      const glassR = usePref(PREF_KEYS.avatarGlassRight, false);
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
          fallback: false,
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
        h(MaterialSelectRow, {
          key: 'bubble-material',
          titleKey: 'bubble.material.title',
          descKey: 'bubble.material.desc',
          prefKey: PREF_KEYS.themeBubbleMaterial,
          resolve: resolveBubbleMaterial,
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
          h(ResetBtn, { key: 'bubble-glass-reset', onClick: () => { writePref(PREF_KEYS.avatarBubbleAlpha, 52); writePref(PREF_KEYS.avatarBubbleBlur, 18); } }),
        ) : null,
      );
    }

    /** 左侧栏玻璃衬底设置组：总开关 + 玻璃材质（公共库）+ 不透明度/模糊滑杆 + 恢复默认。
     *  子项缩进挂在总开关下，关闭时整组变灰禁用（滑杆/材质不可操作）。 */
    function RailGlassBackingRows() {
      const on = usePref(PREF_KEYS.railGlassBacking, true);
      const alpha = usePref(PREF_KEYS.railGlassAlpha, RAIL_GLASS_DEFAULTS.alpha);
      const blur = usePref(PREF_KEYS.railGlassBlur, RAIL_GLASS_DEFAULTS.blur);
      const reset = () => {
        writePref(PREF_KEYS.railGlassAlpha, RAIL_GLASS_DEFAULTS.alpha);
        writePref(PREF_KEYS.railGlassBlur, RAIL_GLASS_DEFAULTS.blur);
      };
      return h('div', { className: `${NS}-rail-glass-group` },
        h(ToggleRow, {
          key: 'set-railglass',
          titleKey: 'settings.railGlass.title',
          descKey: 'settings.railGlass.desc',
          prefKey: PREF_KEYS.railGlassBacking,
          fallback: true,
        }),
        h(MaterialSelectRow, {
          key: 'rail-glass-material',
          titleKey: 'settings.railGlass.material.title',
          descKey: 'settings.railGlass.material.desc',
          prefKey: PREF_KEYS.railGlassMaterial,
          child: true,
          disabled: !on,
        }),
        // 材质独立：默认开 → 侧栏不再吃全局质感（网点/纸纹…），只显示上面的玻璃材质
        h(ToggleRow, {
          key: 'rail-glass-independent',
          titleKey: 'settings.railGlass.independent.title',
          descKey: 'settings.railGlass.independent.desc',
          prefKey: PREF_KEYS.railGlassIndependent,
          fallback: true,
          child: true,
          disabledBy: PREF_KEYS.railGlassBacking,
        }),
        h('div', { className: `${NS}-set-row ${NS}-set-row-child`, style: { flexDirection: 'column', alignItems: 'stretch', gap: '2px', opacity: on ? undefined : 0.55 } },
          h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' } },
            h('div', { className: `${NS}-set-row-desc`, style: { margin: 0 } }, t('settings.railGlass.tune')),
            h('button', { type: 'button', className: `${NS}-glass-reset`, disabled: !on || undefined, onClick: reset }, t('settings.railGlass.reset')),
          ),
          h('div', { className: `${NS}-bg-slider-row` },
            h('span', { className: `${NS}-bg-slider-label`, style: { width: '84px' } }, t('settings.railGlass.alpha')),
            h('input', {
              type: 'range', className: `${NS}-bg-slider`, min: 0, max: 50, step: 1,
              value: alpha, disabled: !on || undefined, 'aria-label': t('settings.railGlass.alpha'),
              onChange: (e) => writePref(PREF_KEYS.railGlassAlpha, Number(e.target.value)),
            }),
            h('span', { className: `${NS}-bg-slider-val` }, `${Math.round(alpha)}%`),
          ),
          h('div', { className: `${NS}-bg-slider-row` },
            h('span', { className: `${NS}-bg-slider-label`, style: { width: '84px' } }, t('settings.railGlass.blur')),
            h('input', {
              type: 'range', className: `${NS}-bg-slider`, min: 0, max: 40, step: 1,
              value: blur, disabled: !on || undefined, 'aria-label': t('settings.railGlass.blur'),
              onChange: (e) => writePref(PREF_KEYS.railGlassBlur, Number(e.target.value)),
            }),
            h('span', { className: `${NS}-bg-slider-val` }, `${Math.round(blur)}px`),
          ),
        ),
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
