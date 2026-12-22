    // ---- Bike rider settings (hosted section inside the Sessions UI group) ----
    // Rider rendering + config store live in dsh-composer-bike-rider and are read
    // through window.__DSH_BIKE_RIDER; this section only renders pickers/previews.
    function BikeRiderView({ role, motion, scale, still }) {
      const ref = useRef(null)
      useEffect(() => {
        const el = ref.current
        const BR = typeof window !== 'undefined' ? window.__DSH_BIKE_RIDER : null
        if (!el || !BR || typeof BR.mountRider !== 'function') return undefined
        const dispose = BR.mountRider(el, { role, motion, scale: scale || 1, still: !!still })
        return () => { try { dispose && dispose() } catch (e) { /* ignore */ } }
      }, [role, motion, scale, still])
      const w = Math.round(46 * (scale || 1))
      const ht = Math.round(28 * (scale || 1))
      return h('span', { ref, style: { display: 'inline-block', width: w + 'px', height: ht + 'px', lineHeight: 0 } })
    }
    function BikeRiderSettings() {
      const BR = typeof window !== 'undefined' ? window.__DSH_BIKE_RIDER : null
      const [cfg, setCfg] = useState(() => (BR && BR.getConfig ? BR.getConfig() : { role: 'A', motion: 'V1', enabled: true, position: 'dock' }))
      useEffect(() => {
        if (!BR || typeof BR.subscribe !== 'function') return undefined
        return BR.subscribe(() => setCfg(BR.getConfig()))
      }, [])
      useEffect(() => {
        const id = `${NS}-br-style`
        if (document.getElementById(id)) return
        const st = document.createElement('style')
        st.id = id
        st.textContent = [
          `.${NS}-br{display:flex;flex-direction:column;gap:14px;}`,
          `.${NS}-br-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 0;border-bottom:.5px solid var(--dsw-alias-border-l2,rgba(128,128,128,.2));}`,
          `.${NS}-br-title{font-size:13px;color:var(--dsw-alias-label-primary,#ececf0);}`,
          `.${NS}-br-sublabel{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary,#0f1115);opacity:.85;margin:2px 0 6px;}`,
          `.${NS}-br-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;}`,
          `.${NS}-br-grid.motion{grid-template-columns:repeat(2,minmax(0,1fr));}`,
          `.${NS}-br-grid.pos{grid-template-columns:repeat(2,minmax(0,1fr));}`,
          `.${NS}-br-card.pos{padding:10px 8px;}`,
          `.${NS}-br-card{display:flex;flex-direction:column;align-items:center;gap:6px;padding:10px 6px 8px;border-radius:12px;border:1px solid color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 13%,transparent);background:color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 5%,transparent);color:var(--dsw-alias-label-primary,#ececf0);cursor:pointer;transition:border-color .15s,background .15s,box-shadow .15s;}`,
          `.${NS}-br-card:hover{border-color:color-mix(in srgb,var(--dsw-alias-state-business-primary,#4f8cff) 45%,transparent);}`,
          `.${NS}-br-card.sel{border-color:var(--dsw-alias-state-business-primary,#4f8cff);background:color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 9%,transparent);box-shadow:0 0 0 1px var(--dsw-alias-state-business-primary,#4f8cff),0 2px 8px var(--dsw-alias-shadow-overlay,rgba(0,0,0,.10));}`,
          `.${NS}-br-name{font-size:11px;color:color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 78%,transparent);text-align:center;line-height:1.2;}`,
          `.${NS}-br-switch{position:relative;flex:none;width:38px;height:22px;border-radius:11px;border:1px solid color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 20%,transparent);background:color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 10%,transparent);cursor:pointer;padding:0;transition:background .15s,border-color .15s;}`,
          `.${NS}-br-knob{position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 45%,transparent);transition:transform .15s,background .15s;}`,
          `.${NS}-br-switch.on{background:color-mix(in srgb,var(--dsw-alias-brand-primary,#3b82f6) 22%,transparent);border-color:var(--dsw-alias-brand-primary,#3b82f6);}`,
          `.${NS}-br-switch.on .${NS}-br-knob{transform:translateX(16px);background:var(--dsw-alias-brand-primary,#3b82f6);}`,
          `.${NS}-br-hint{font-size:12px;color:color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 55%,transparent);line-height:1.5;margin:2px 0 0;}`,
        ].join('\n')
        document.head.appendChild(st)
      }, [])
      if (!BR) return h('div', { className: `${NS}-br` }, h('div', { className: `${NS}-br-title` }, t('settings.bikerider.unavailable')))
      const roles = BR.ROLE_IDS || ['A', 'B', 'C', 'D', 'E', 'F', 'G']
      const motions = BR.MOTION_IDS || ['V1', 'V2', 'V3', 'V4']
      const on = cfg.enabled !== false
      const patch = (p) => { if (BR.setConfig) BR.setConfig(Object.assign({}, cfg, p)) }
      return h('div', { className: `${NS}-br` },
        h('div', { className: `${NS}-br-row` },
          h('div', { className: `${NS}-br-title` }, t('settings.bikerider.show')),
          h('button', { type: 'button', role: 'switch', 'aria-checked': on ? 'true' : 'false', className: `${NS}-br-switch` + (on ? ' on' : ''), onClick: () => patch({ enabled: !on }) },
            h('span', { className: `${NS}-br-knob` }))
        ),
        h('div', { style: { opacity: on ? 1 : 0.5, pointerEvents: on ? 'auto' : 'none', display: 'flex', flexDirection: 'column', gap: '12px' } },
          h('div', null,
            h('div', { className: `${NS}-br-sublabel` }, t('settings.bikerider.position')),
            h('div', { className: `${NS}-br-grid pos` }, ['dock', 'above'].map((pos) => h('button', {
              key: pos, type: 'button',
              className: `${NS}-br-card pos` + ((cfg.position || 'dock') === pos ? ' sel' : ''),
              onClick: () => patch({ position: pos }),
            }, h('span', { className: `${NS}-br-name` }, t('settings.bikerider.position.' + pos)))))
          ),
          h('div', null,
            h('div', { className: `${NS}-br-sublabel` }, t('settings.bikerider.character')),
            h('div', { className: `${NS}-br-grid` }, roles.map((r) => h('button', {
              key: r, type: 'button', title: (BR.roleLabel && BR.roleLabel(r)) || r,
              className: `${NS}-br-card` + (cfg.role === r ? ' sel' : ''), onClick: () => patch({ role: r }),
            }, h(BikeRiderView, { role: r, motion: cfg.motion, scale: 1.1, still: true }), h('span', { className: `${NS}-br-name` }, (BR.roleLabel && BR.roleLabel(r)) || r))))
          ),
          h('div', null,
            h('div', { className: `${NS}-br-sublabel` }, t('settings.bikerider.motion')),
            h('div', { className: `${NS}-br-grid motion` }, motions.map((m) => h('button', {
              key: m, type: 'button',
              className: `${NS}-br-card` + (cfg.motion === m ? ' sel' : ''), onClick: () => patch({ motion: m }),
            }, h(BikeRiderView, { role: cfg.role, motion: m, scale: 1.05, still: false }), h('span', { className: `${NS}-br-name` }, (BR.motionLabel && BR.motionLabel(m)) || m))))
          )
        ),
        h('p', { className: `${NS}-br-hint` }, (BR.hint && BR.hint()) || '')
      )
    }
    function SettingsPage({ ctx, face }) {
      // 深浅分档：本页挂载即开启草稿会话（外观改动进草稿、即时预览），卸载时回滚未保存改动。
      const [draftDirtyNow, setDraftDirtyNow] = useState(false);
      const [, setDraftTick] = useState(0); // 深浅切换时强制刷新档名文案（dirty 布尔可能未变）
      const [saveOpen, setSaveOpen] = useState(false);
      const saveAnchorRef = useRef(null);
      useEffect(() => {
        beginDraftSession();
        const unsub = draftSubscribe(() => {
          setDraftDirtyNow(draftDirty);
          setDraftTick((n) => n + 1);
        });
        return () => { unsub(); endDraftSession(true); setSaveOpen(false); };
      }, []);
      // 改动清空（如已保存 / 手动改回原值）→ 收起 Save 菜单，下次再出现时不残留展开态
      useEffect(() => { if (!draftDirtyNow) setSaveOpen(false); }, [draftDirtyNow]);
      // 点击弹框外关闭 Save 菜单
      useEffect(() => {
        if (!saveOpen) return undefined;
        const onDocClick = (e) => {
          if (saveAnchorRef.current && !saveAnchorRef.current.contains(e.target)) setSaveOpen(false);
        };
        document.addEventListener('pointerdown', onDocClick, true);
        return () => document.removeEventListener('pointerdown', onDocClick, true);
      }, [saveOpen]);
      const doSave = (mode) => {
        saveDraft(mode);
        setSaveOpen(false);
      };
      // 一级分组（左栏竖排）+ 二级内容卡片；所有面板都挂载、只切显隐，设置项状态不丢。
      // 上次停留的分组记住（旧的单页签值映射到新分组，非法/过期回 nav）。
      // 7 个一级分组：一个概念只在一个分组里（按「设置项归属哪个功能包」划分）。
      // 原「会话界面」已取消：消息气泡/会话功能栏/界面细节/标题栏附加项 → 主题外观；
      // 消息跳转箭头/历史导航/内容对齐 → 会话导航；底部输入框/会话指示器 → 会话增强。
      const TAB_KEYS = ['theme', 'sidepanel', 'nav', 'enhance', 'search', 'plugins', 'about'];
      const LEGACY_TAB = { rail: 'sidepanel', capsule: 'enhance', other: 'enhance', queue: 'enhance', avatar: 'theme', bubble: 'theme', detail: 'theme', session: 'theme' };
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
      // 画廊装/启/停状态（一次拉全表；装完/停完再拉一次，卡片与开关随之刷新）
      const [galleryStatus, setGalleryStatus] = useState({});
      const galleryRefresh = useCallback(() => {
        let p;
        try {
          p = face && typeof face.galleryStatus === 'function' ? face.galleryStatus() : Promise.resolve(null);
        } catch (e) { p = Promise.resolve(null); }
        return Promise.resolve(p).then((r) => {
          const data = unwrapRemote(r) || {};
          if (!data || data.ok !== true || !Array.isArray(data.list)) return false;
          const next = {};
          for (const b of data.list) if (b && b.name) next[b.name] = b;
          setGalleryStatus(next);
          return true;
        }).catch(() => false);
      }, [face]);
      useEffect(() => {
        galleryRefresh();
        // 设置弹框每次打开都重拉：用户在插件管理处装/停了包，回到这里能看到最新状态。
        const tick = () => { const v = window.__dshCockpitSettingsOpenTick; if (v !== lastOpenTick) { lastOpenTick = v; galleryRefresh(); } };
        let lastOpenTick = window.__dshCockpitSettingsOpenTick;
        const timer = setInterval(tick, 800);
        return () => clearInterval(timer);
      }, [galleryRefresh]);
      const galleryToggle = useCallback((pkg, next) => {
        let p;
        try {
          p = face && typeof face.gallerySetEnabled === 'function' ? face.gallerySetEnabled(pkg, next) : Promise.resolve(null);
        } catch (e) { p = Promise.resolve(null); }
        return Promise.resolve(p).then((r) => {
          const data = unwrapRemote(r) || {};
          return galleryRefresh().then(() => !!(data && data.ok === true));
        }).catch(() => false);
      }, [face, galleryRefresh]);
      // 未装条目的安装：与 galleryToggle 走同一个宿主 RPC（host 对未装包会先 installBundle 再启用），
      // 差别只在于要等 pnpm 真正跑完，所以刷新状态后再把「宿主给的失败码」原样交回给按钮组件去出文案。
      const galleryInstall = useCallback((pkg) => {
        let p;
        try {
          p = face && typeof face.gallerySetEnabled === 'function' ? face.gallerySetEnabled(pkg, true) : Promise.resolve(null);
        } catch (e) { p = Promise.resolve(null); }
        return Promise.resolve(p).then((r) => {
          const data = unwrapRemote(r) || {};
          return galleryRefresh().then(() => data);
        }).catch((e) => ({ ok: false, reason: (e && e.message) || 'unknown' }));
      }, [face, galleryRefresh]);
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
      const psec = (p) =>
        h(
          'section',
          { className: `${NS}-set-sec ${NS}-plugin-sec`, 'data-sec-key': p.repo, 'data-sec-label': p.repo },
          h('div', { className: `${NS}-set-sec-body ${NS}-plugin-sec-body` }, h(PluginCardBody, { item: p, face, galleryStatus, onGalleryToggle: galleryToggle, onGalleryInstall: galleryInstall })),
        );
      // theme tab 改为拉取 core.Sections（theme 包注册的整节 Component，内含 suite 同款
      // 「10 项二级导航 + 一次一节」）。独立安装 theme 页与 suite 聚合页共用这一份，行为/外观完全一致。
      // Component 自己画二级导航，故不走 panel()（否则会套两层 subnav）；只 cloneElement 注入 hidden。
      const themePanel = () => {
        const secs = cockpitSections.byTab('theme');
        const body = secs.map((s) =>
          typeof s.Component === 'function'
            ? React.cloneElement(h(s.Component, { 'data-sec-key': s.labelKey }), { hidden: tab !== 'theme' ? true : undefined })
            : null,
        ).filter(Boolean);
        return h('div', { className: `${NS}-set-panel`, role: 'tabpanel', hidden: tab !== 'theme' ? true : undefined }, body);
      };
      // sidepanel tab 改为拉取 core.Sections（theme 包注册的 SidepanelPanel，内含 suite 同款
      // 「rail + rightbar 二级导航 + 一次一节」）。Component 自己画二级导航，故不走 panel()；
      // 只 cloneElement 注入 hidden，DOM 与内联两节版一致。
      const sidepanelPanel = () => {
        const secs = cockpitSections.byTab('sidepanel');
        const body = secs.map((s) =>
          typeof s.Component === 'function'
            ? React.cloneElement(h(s.Component, { 'data-sec-key': s.labelKey }), { hidden: tab !== 'sidepanel' ? true : undefined })
            : null,
        ).filter(Boolean);
        return h('div', { className: `${NS}-set-panel`, role: 'tabpanel', hidden: tab !== 'sidepanel' ? true : undefined }, body);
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

      const modeName = effectiveDark() ? t('save.mode.dark') : t('save.mode.light');
      const saveIcon = h(
        'svg',
        { viewBox: '0 0 24 24', width: 13, height: 13, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
        h('path', { d: 'M5 4h11l3 3v13H5z' }),
        h('path', { d: 'M8 4v6h8V4M8 20v-6h8v6' }),
      );
      const saveHead = h(
        'div',
        { className: `${NS}-sv-h`, ref: saveAnchorRef },
        h('h2', null, t('settings.title')),
        h('span', { className: `${NS}-sv-tip` }, draftDirtyNow ? t('save.dirty') : ''),
        // 只有存在未保存改动时才出现 Save 按钮（无改动 → 隐藏）
        draftDirtyNow
          ? h(
              'button',
              {
                type: 'button',
                className: `${NS}-sv-btn act`,
                'aria-label': t('save.button'),
                'aria-expanded': saveOpen ? 'true' : 'false',
                onClick: () => setSaveOpen((v) => !v),
              },
              saveIcon,
              h('span', null, t('save.button')),
            )
          : null,
        draftDirtyNow && saveOpen
          ? h(
              'div',
              { className: `${NS}-sv-menu`, role: 'menu' },
              h('div', { className: `${NS}-sv-menu-title` }, t('save.menu.title')),
              h(
                'button',
                { type: 'button', className: `${NS}-sv-mi`, role: 'menuitem', onClick: () => doSave('current') },
                t('save.onlyCurrent', { mode: modeName }),
                h('small', null, t('save.onlyCurrent.sub', { mode: modeName })),
              ),
              h(
                'button',
                { type: 'button', className: `${NS}-sv-mi`, role: 'menuitem', onClick: () => doSave('both') },
                t('save.both'),
                h('small', null, t('save.both.sub')),
              ),
            )
          : null,
      );

      return h(
        'div',
        { className: `${NS}-set` },
        saveHead,
        h(
          'div',
          { className: `${NS}-set-topbar`, role: 'tablist' },
          navBtn('theme', 'settings.group.theme'),
          navBtn('sidepanel', 'settings.group.sidepanel'),
          navBtn('nav', 'settings.group.nav'),
          navBtn('enhance', 'settings.group.enhance'),
          navBtn('search', 'settings.group.search'),
          navBtn('plugins', 'settings.group.plugins'),
          navBtn('about', 'settings.group.about'),
        ),
        h(
          'div',
          { className: `${NS}-set-body` },
            panel('nav', cockpitRows.renderSections('nav', cockpitSections, cockpitRows)),
            sidepanelPanel(),
            panel('enhance', cockpitRows.renderSections('enhance', cockpitSections, cockpitRows)),
            // search tab 改为拉取 core.Sections（子包独立页与 suite 聚合页共用同一份渲染逻辑）。
            // search 包注册的 section 的 labelKey/prefKey/fallback/descClamp 与原硬编码逐项一致，DOM 等价。
            panel('search', cockpitRows.renderSections('search', cockpitSections, cockpitRows)),
            themePanel(),
            // 内置插件排前、其余保持原顺序（sort 在现代引擎稳定，同组不重排）。
            panel('plugins', PLUGIN_GALLERY.slice().sort((a, b) => (b.builtin ? 1 : 0) - (a.builtin ? 1 : 0)).map((p) => psec(p))),
            panel('about', [
              h(AboutPanel, { key: 'set-about', face }),
            ]),
          ),
      );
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
