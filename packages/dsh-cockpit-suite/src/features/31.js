    // ---------- 增强插件画廊 ----------
    // 「本作者的其他插件」清单：builtin（随 cockpit 内置分发）在渲染时排最前，其余按此处自然顺序；
    // 会话回收站带开关（走 SessionBinSwitch）。示例图先占位，补图只改这一处。
    const PLUGIN_GALLERY = [
      { repo: 'dsh-session-bin', nameKey: 'settings.plugins.name.sessionbin', descKey: 'about.plugin.sessionbin', featured: true, toggle: true },
      { repo: 'dsh-image-lightbox-plus', name: 'Image Lightbox+', descKey: 'about.plugin.lightbox', builtin: true },
      { repo: 'dsh-markdown-fence', nameKey: 'settings.plugins.name.markdownfence', descKey: 'about.plugin.markdownfence', builtin: true },
      { repo: 'dsh-power-menu', name: 'Power Menu', descKey: 'about.plugin.powermenu' },
      { repo: 'dsh-webseek', nameKey: 'settings.plugins.name.webseek', descKey: 'about.plugin.webseek' },
      { repo: 'dsh-plugin-keeper', name: 'Keeper', descKey: 'about.plugin.keeper' },
      { repo: 'dsh-railist', name: 'Railist', descKey: 'about.plugin.railist' },
      { repo: 'dsh-model-fallback-queue', name: 'Model Fallback', descKey: 'about.plugin.fallback' },
      { repo: 'dsh-multi-folder', name: 'Multifolder', descKey: 'about.plugin.multifolder' },
      { repo: 'dsh-rail-zero', name: 'Rail Zero', descKey: 'about.plugin.railzero' },
      { repo: 'dsh-settings-arranger', name: 'Settings Arranger', descKey: 'about.plugin.arranger' },
      { repo: 'dsh-global-prompt', name: 'Global Prompt', descKey: 'about.plugin.globalprompt' },
      { repo: 'dsh-composer-bike-rider', name: 'Bike Rider', descKey: 'about.plugin.bikerider', builtin: true },
    ];

    // 画廊里「能在这里直接装/启/停」的包 → npm 包名（画廊键是仓库名，包名不一定相同）。
    // 不在此表里的条目（内置、只读展示）不显示状态点与开关。
    const GALLERY_PKG = {
      'dsh-session-bin': '@jingmei2/dsh-session-bin',
      'dsh-power-menu': 'dsh-power-menu',
      'dsh-webseek': 'dsh-webseek',
      'dsh-plugin-keeper': 'dsh-plugin-keeper',
      'dsh-railist': 'dsh-railist',
      'dsh-model-fallback-queue': 'dsh-model-fallback-queue',
      'dsh-multi-folder': '@zfgcta/dsh-multi-folder',
      'dsh-rail-zero': 'dsh-rail-zero',
      'dsh-settings-arranger': 'dsh-settings-arranger',
      'dsh-global-prompt': '@zfgcta/dsh-global-prompt',
      'dsh-composer-bike-rider': 'dsh-composer-bike-rider',
    };

    // 画廊各包在本 profile 的安装/启用状态：一次 galleryStatus() 拉全表，失败则整块不显示状态。
    function useGalleryStatus(face) {
      const [map, setMap] = useState({});
      useEffect(() => {
        let alive = true;
        const pull = () => {
          let p;
          try {
            p = face && typeof face.galleryStatus === 'function' ? face.galleryStatus() : Promise.resolve(null);
          } catch (e) { p = Promise.resolve(null); }
          Promise.resolve(p).then((r) => {
            const data = unwrapRemote(r) || {};
            if (!alive || !data || data.ok !== true || !Array.isArray(data.list)) return;
            const next = {};
            for (const b of data.list) if (b && b.name) next[b.name] = b;
            setMap(next);
          }).catch(() => {});
        };
        pull();
        // 装插件/重启的提示消失后回到设置页要看到最新状态，故每次挂载主动拉一次。
        return () => { alive = false; };
      }, []);
      return map;
    }

    // 本次页面内首次看到的安装态：与当前对照，判断是不是「刚在这个页面装/开了」→ 才提示重启。
    const GALLERY_SEEN = new Map();
    function wasInstalled(repo, status) {
      const seen = GALLERY_SEEN.get(repo);
      const now = !!(status && status.installed);
      if (seen === undefined) { GALLERY_SEEN.set(repo, now); return now; }
      return seen;
    }

    // 单个画廊条目的装/启/停：切换即调用 gallerySetEnabled，成功后再刷状态。
    // 停用（关掉正在用的功能）要二次确认，避免误点把插件关了；启用不打扰。
    function GallerySwitch({ pkg, status, onChange }) {
      const on = !!(status && status.installed && status.enabled);
      const [busy, setBusy] = useState(false);
      const flip = (next) => {
        if (busy || !pkg) return;
        const run = () => {
          setBusy(true);
          onChange(next).then((ok) => {
            setBusy(false);
            if (!ok) { try { showTabToast(t('settings.plugins.toggleFailed')); } catch (e) { /* ignore */ } }
          });
        };
        if (next === false) {
          showTabConfirm({
            title: t('settings.plugins.disableTitle'),
            desc: t('settings.plugins.disableDesc'),
            confirmText: t('settings.plugins.disableConfirm'),
            danger: false,
            onConfirm: run,
          });
          return;
        }
        run();
      };
      return h(Switch, { checked: on, disabled: busy, label: pkg, onChange: flip });
    }

    // 未安装条目的「安装」按钮。
    // 未装过的第三方包不会出现在宿主 listBundles() 里（names 只取 profile 已声明的依赖），
    // 所以 status 恒为 null、GallerySwitch 无从渲染 —— 这里补一个独立入口：
    // 确认后调 gallerySetEnabled(pkg, true)（host 内部对未装包会先 installBundle），
    // 成功后刷新状态，卡片自动从「安装按钮」变成「启用开关」。
    // 安装要跑 pnpm + 拉网络，可能几十秒，故 busy 期间禁用并改文案，避免连点重复安装。
    function GalleryInstallButton({ pkg, onInstall }) {
      const [busy, setBusy] = useState(false);
      const label = busy ? t('settings.plugins.installing') : t('settings.plugins.install');
      const toast = (key, vars) => { try { showTabToast(t(key, vars)); } catch (e) { /* ignore */ } };
      const click = () => {
        if (busy || !pkg) return;
        showTabConfirm({
          title: t('settings.plugins.installTitle'),
          desc: t('settings.plugins.installDesc'),
          confirmText: t('settings.plugins.installConfirm'),
          danger: false,
          onConfirm: () => {
            setBusy(true);
            Promise.resolve(onInstall(pkg)).then((r) => {
              setBusy(false);
              const data = r || {};
              if (data.ok !== true) {
                // 宿主把 ManagementFailure 归成 code（already-installed / incompatible-version / …），
                // 能对上的给专门文案，其余带上原始诊断，别统一糊成「失败」。
                const code = data.code || '';
                if (code === 'already-installed') { toast('settings.plugins.installAlready'); return; }
                if (code === 'incompatible-version') { toast('settings.plugins.installIncompatible'); return; }
                toast('settings.plugins.installFailed', { reason: data.reason || code || 'unknown' });
                return;
              }
              toast(data.application === 'restart-required' ? 'settings.plugins.installOk' : 'settings.plugins.installAlready');
            }).catch(() => {
              setBusy(false);
              toast('settings.plugins.installFailed', { reason: 'unknown' });
            });
          },
        });
      };
      return h(
        'button',
        {
          type: 'button',
          className: `${NS}-plugin-install`,
          disabled: busy ? true : undefined,
          'aria-busy': busy ? 'true' : undefined,
          'aria-label': `${label} ${pkg}`,
          onClick: click,
        },
        label,
      );
    }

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

    // 卡片下方的 README 摘要：默认展开，可点收起；末尾给「查看完整 README ↗」。
    function ReadmeBlock({ data }) {
      const [open, setOpen] = useState(true);
      const lang = (document.documentElement.lang || navigator.language || '').toLowerCase();
      const text = lang.startsWith('zh') ? (data.zh || data.en || '') : (data.en || data.zh || '');
      return h(
        'details',
        { className: `${NS}-plugin-readme`, open, onToggle: (e) => setOpen(e.currentTarget.open) },
        h(
          'summary',
          { className: `${NS}-plugin-readme-sum` },
          h('span', null, t('settings.plugins.readme')),
          h('span', { className: `${NS}-plugin-readme-caret`, 'aria-hidden': 'true' }, open ? '▾' : '▸'),
        ),
        h(
          'div',
          { className: `${NS}-plugin-readme-body` },
          text ? h('p', null, text) : null,
          h('a', { className: `${NS}-plugin-readme-more`, href: data.url, target: '_blank', rel: 'noopener noreferrer' }, t('settings.plugins.readmeFull')),
        ),
      );
    }

    // 单个插件的内容卡：名称(+启用点) + 增强插件徽章 + 开关 / 简介 / 示例图占位 / 备注
    function PluginCardBody({ item, face, galleryStatus, onGalleryToggle, onGalleryInstall }) {
      const sessionBinOn = usePref(PREF_KEYS.tabMenuDelete, false);
      const extension = useExtension(item.repo);
      const pkg = GALLERY_PKG[item.repo] || null;
      const status = pkg && galleryStatus ? galleryStatus[pkg] || null : null;
      const installed = !!(status && status.installed);
      const enabled = !!(status && status.installed && status.enabled);
      // 内置卡片不发状态点：它们随套件一起分发，状态恒为「已内置」。
      const dotOn = item.builtin ? null : (status ? enabled : (item.toggle ? sessionBinOn : null));
      const body = [
        h(
          'div',
          { key: 'head', className: `${NS}-plugin-card-head` },
          h(
            'span',
            { className: `${NS}-plugin-card-name` },
            dotOn !== null ? h('span', { className: `${NS}-plugin-dot`, 'data-on': dotOn ? '1' : undefined, 'aria-hidden': 'true' }) : null,
            item.repo,
          ),
          item.featured ? h('span', { className: `${NS}-plugin-card-badge` }, t('settings.plugins.badge')) : null,
          item.builtin ? h('span', { className: `${NS}-plugin-card-badge` }, t('settings.plugins.builtin')) : null,
          item.soon ? h('span', { className: `${NS}-plugin-card-badge ${NS}-plugin-card-badge-soon` }, t('settings.plugins.badgeSoon')) : null,
          // 未装的画廊条目给「未安装」徽标；已装的不标（标题前的状态点已表达启用与否）。
          // 注意条件不能依赖 status：没装过的包根本不在宿主 listBundles() 里（status=null），
          // 靠 status 判断会让「未安装」徽标永远不出现。
          pkg && !item.builtin && !item.toggle && !installed ? h('span', { className: `${NS}-plugin-card-badge ${NS}-plugin-card-badge-ghost` }, t('settings.plugins.notInstalled')) : null,
          h('span', { className: `${NS}-plugin-card-spacer` }),
          // 会话回收站保留原开关（它要顺带装/停 @jingmei2/dsh-session-bin）；其余画廊条目走通用装/启/停。
          item.toggle ? h(SessionBinSwitch, { key: 'bin-switch', face }) : null,
          // 内置插件随套件一起分发、恒为启用，不给装/停开关（避免误以为可单独卸载）。
          pkg && !item.toggle && !item.builtin
            ? (installed
                ? h(GallerySwitch, { key: 'gallery-switch', pkg, status, onChange: (next) => onGalleryToggle(pkg, next) })
                : h(GalleryInstallButton, { key: 'gallery-install', pkg, onInstall: (name) => onGalleryInstall(name) }))
            : null,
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
      const preview = (typeof GALLERY_ASSETS !== 'undefined' && GALLERY_ASSETS[item.repo]) || null;
      const readme = (typeof GALLERY_README !== 'undefined' && GALLERY_README[item.repo]) || null;
      // 没有示例图就整块隐藏，不占位。
      if (preview) {
        body.push(h('img', {
          key: 'img',
          className: `${NS}-plugin-card-shot`,
          src: preview,
          alt: item.repo,
          loading: 'lazy',
        }));
      }
      if (readme) body.push(h(ReadmeBlock, { key: 'readme', data: readme }));
      // 只有「刚在这个页面里装/开/关」的卡片才提示重启；默认已装好的不啰嗦这一行。
      if (item.toggle) body.push(h('div', { key: 'note', className: `${NS}-plugin-card-note` }, t('settings.plugins.note')));
      else if (pkg && status && installed !== wasInstalled(item.repo, status)) body.push(h('div', { key: 'note', className: `${NS}-plugin-card-note` }, t('settings.plugins.note')));
      if (!item.builtin && !item.toggle) {
        body.push(h('div', { key: 'foot', className: `${NS}-plugin-card-foot` },
          h('a', { className: `${NS}-plugin-card-repo`, href: `${ABOUT_GITHUB_URL}/${item.repo}`, target: '_blank', rel: 'noopener noreferrer' }, t('settings.plugins.repo')),
        ));
      }
      const cardProps = { key: item.repo, className: `${NS}-plugin-card` };
      if (item.toggle) cardProps['data-cockpit-jump'] = 'tabMenuDelete';
      if (item.builtin) cardProps['data-cockpit-builtin'] = '1';
      return h('div', cardProps, body);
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
      const tabBarOn = usePref(PREF_KEYS.tabBar, false);
      const rightbarBacking = usePref(PREF_KEYS.rightbarBacking, 'fullscreen');
      const tabBarMax = clampNum(usePref(PREF_KEYS.tabBarMax, 30), 1, 100, 30);
      const tabBarMinW = clampNum(usePref(PREF_KEYS.tabBarMinW, 96), 48, 200, 96);
      const spinStyle = usePref(PREF_KEYS.spinStyle, 'dual');
      const tabStyle = usePref(PREF_KEYS.themeTabStyle, TAB_STYLE_DEFAULT);
      const railNarrowOn = usePref(PREF_KEYS.railNarrow, true);
      const railNarrowPct = clampNum(usePref(PREF_KEYS.railNarrowPct, 67), 40, 100, 67);
      const railGap = clampNum(usePref(PREF_KEYS.railGap, 9), 2, 24, 9);
      const composerBorderNow = usePref(PREF_KEYS.themeComposerBorder, 'dashed');
      const tintStrengthVal = clampNum(usePref(PREF_KEYS.tintStrength, 16), 6, 40, 16);
      const sessionTintOn = usePref(PREF_KEYS.sessionTint, true);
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
          { className: `${NS}-set-sec ${NS}-plugin-sec`, 'data-sec-key': p.repo, 'data-sec-label': p.repo },
          h('div', { className: `${NS}-set-sec-body ${NS}-plugin-sec-body` }, h(PluginCardBody, { item: p, face, galleryStatus, onGalleryToggle: galleryToggle, onGalleryInstall: galleryInstall })),
        );
      // 主题外观：ThemeColorPicker 内部的 6 个分节 + 4 个「视觉类」独立小节，统一提为左栏二级。
      // 后 4 节（消息气泡/会话功能栏/界面细节/标题栏附加项）原属已取消的「会话界面」分组，
      // 按「一个概念只在一个分组」全部并入主题外观。
      const THEME_SECS = [
        { key: 'presets', labelKey: 'tint.presets' },
        { key: 'themePresets', labelKey: 'theme.presets.title' },
        { key: 'bg', labelKey: 'theme.wallpaper.title' },
        { key: 'fx', labelKey: 'theme.fx.title' },
        { key: 'texture', labelKey: 'theme.texture.title', descKey: 'theme.texture.desc' },
        { key: 'glow', labelKey: 'theme.glow.title', descKey: 'theme.glow.desc' },
      ];
      const themePanel = () => {
        // 自定义小节：与 ThemeColorPicker 的分节同列，node 为空时才渲染取色器
        const customs = [
          {
            key: 'bubbleMsg',
            labelKey: 'settings.sec.bubbleMsg',
            node: h(AvatarSection, { key: 'set-avatar-section' }),
          },
          {
            key: 'sessionHeader',
            labelKey: 'settings.sec.sessionHeader',
            node: h(ChipMaterialRow, {
              key: 'set-chip-session-header',
              titleKey: 'settings.chip.sessionHeader',
              prefKey: PREF_KEYS.themeHeaderChip,
            }),
          },
          {
            key: 'detail',
            labelKey: 'settings.sec.detail',
            node: [
              h(ToggleRow, {
                key: 'set-prettyscrollbar',
                titleKey: 'settings.prettyScrollbar.title',
                descKey: 'settings.prettyScrollbar.desc',
                prefKey: PREF_KEYS.prettyScrollbar,
                fallback: true,
              }),
              h(ToggleRow, {
                key: 'set-embedtheme',
                titleKey: 'settings.embedTheme.title',
                descKey: 'settings.embedTheme.desc',
                prefKey: PREF_KEYS.embedThemeSync,
                fallback: true,
                descClamp: true,
              }),
            ],
          },
          {
            key: 'extras',
            labelKey: 'settings.sec.extras',
            node: [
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
                child: true,
              }),
            ],
          },
        ];
        const all = [
          ...THEME_SECS.map((s) => ({ key: s.key, labelKey: s.labelKey, descKey: s.descKey, node: null })),
          ...customs,
        ];
        const pick = secPick.theme;
        const cur = all.find((s) => s.key === pick) || all[0];
        const subnav = h('div', { className: `${NS}-set-subnav`, role: 'tablist' }, all.map((s) =>
          h('button', {
            key: s.key, type: 'button', role: 'tab',
            className: `${NS}-set-subbtn`,
            'aria-selected': cur.key === s.key ? 'true' : 'false',
            onClick: () => setSecPick((prev) => ({ ...prev, theme: s.key })),
          }, t(s.labelKey))));
        const content = h('div', { className: `${NS}-set-secwrap` },
          h('section', { className: `${NS}-set-sec` },
            h('div', { className: `${NS}-set-sec-head` },
              h('span', { className: `${NS}-set-sec-title` }, t(cur.labelKey)),
              cur.descKey ? h('span', { className: `${NS}-set-sec-desc` }, t(cur.descKey)) : null),
            h('div', { className: `${NS}-set-sec-body` },
              cur.node
                ? cur.node
                : h(ThemeColorPicker, { key: 'set-theme-palette', hideToc: true, activeSection: cur.key }))));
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
                  key: 'set-railnav',
                  titleKey: 'settings.railNav.title',
                  descKey: 'settings.railNav.desc',
                  prefKey: PREF_KEYS.railNav,
                  fallback: true,
                  onToggle: (next) => setNavMaster('rail', next),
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
                  defaultValue: 16,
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
              // 消息跳转/历史导航/内容对齐：实现在 nav 包，原先错放在「输入框设定」里，归位到会话导航。
              sec('settings.sec.navArrows', [
                h(ToggleRow, {
                  key: 'set-navarrows',
                  titleKey: 'settings.navArrows.title',
                  descKey: 'settings.navArrows.desc',
                  prefKey: PREF_KEYS.navArrows,
                  fallback: true,
                }),
                h(ChipMaterialRow, {
                  key: 'set-chip-navarrow',
                  titleKey: 'settings.chip.navArrow',
                  descKey: 'settings.chip.navArrow.desc',
                  prefKey: PREF_KEYS.themeNavArrowChip,
                  child: true,
                }),
                h(ToggleRow, {
                  key: 'set-navhistory',
                  titleKey: 'settings.navHistory.title',
                  descKey: 'settings.navHistory.desc',
                  prefKey: PREF_KEYS.navHistory,
                  fallback: true,
                  descClamp: true,
                }),
                h(ToggleRow, {
                  key: 'set-navkeyhistory',
                  titleKey: 'settings.navKeyHistory.title',
                  descKey: 'settings.navKeyHistory.desc',
                  prefKey: PREF_KEYS.navKeyHistory,
                  fallback: true,
                  descClamp: true,
                }),
                h(SelectRow, {
                  key: 'set-contentalign',
                  titleKey: 'settings.contentAlign.title',
                  descKey: 'settings.contentAlign.desc',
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
                  key: 'set-railflyout',
                  titleKey: 'settings.railFlyout.title',
                  descKey: 'settings.railFlyout.desc',
                  prefKey: PREF_KEYS.railFlyout,
                  fallback: document.documentElement.dataset.platform === 'darwin' ? false : true,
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
                  defaultValue: 67,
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
                  defaultValue: 9,
                  child: true,
                  disabled: !railNarrowOn,
                  onChange: (val) => writePref(PREF_KEYS.railGap, val),
                }),
                h(RailGlassBackingRows, { key: 'rail-glass' }),
                h(ToggleRow, {
                  key: 'set-sidebar-edge',
                  titleKey: 'settings.sidebarEdge.title',
                  descKey: 'settings.sidebarEdge.desc',
                  prefKey: PREF_KEYS.sidebarEdgeGuard,
                  fallback: true,
                  onToggle: (next) => {
                    writePref(PREF_KEYS.sidebarEdgeGuard, next);
                    try { applySidebarContrast(); } catch (e) { /* ignore */ }
                  },
                }),
                h(ToggleRow, {
                  key: 'set-sidebarkeep',
                  titleKey: 'settings.sidebarKeep.title',
                  descKey: 'settings.sidebarKeep.desc',
                  prefKey: PREF_KEYS.sidebarKeepCollapsed,
                  fallback: true,
                }),
                h('div', { key: 'chip-rail-label', className: `${NS}-set-row-title`, style: { marginTop: 8 } }, t('settings.chip.section')),
                h(ChipMaterialRow, { key: 'chip-railnew', titleKey: 'settings.chip.railNew', prefKey: PREF_KEYS.themeRailNewChip }),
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
              // 输入框设定：原「输入框设定」+「底部输入框」合并为一节（名字太像，用户已确认合并）。
              // 只留 composer 包自己的项；nav 包的跳转箭头/历史导航/内容对齐已搬去会话导航。
              sec('settings.sec.composer', [
                h(ChipMaterialRow, {
                  key: 'set-chip-composer',
                  titleKey: 'settings.chip.composer',
                  descKey: 'settings.chip.composer.desc',
                  prefKey: PREF_KEYS.themeComposerChip,
                }),
                h('div', { key: 'composer-border-label', className: `${NS}-set-row-title`, style: { marginTop: 8 } }, t('settings.sec.composerBorder')),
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
                h(MaterialSelectRow, {
                  key: 'composer-material',
                  titleKey: 'composer.material.title',
                  descKey: 'composer.material.desc',
                  prefKey: PREF_KEYS.themeComposerMaterial,
                }),
                // 材质独立：默认关 → 输入卡默认跟随全局质感；打开才只显示上面选的材质
                h(ToggleRow, {
                  key: 'composer-material-independent',
                  titleKey: 'composer.material.independent.title',
                  descKey: 'composer.material.independent.desc',
                  prefKey: PREF_KEYS.themeComposerMaterialIndependent,
                  fallback: false,
                  child: true,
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
                h(ToggleRow, {
                  key: 'set-imagemarkers',
                  titleKey: 'settings.imageMarkers.title',
                  descKey: 'settings.imageMarkers.desc',
                  prefKey: PREF_KEYS.imageMarkers,
                  fallback: true,
                  descClamp: true,
                }),
                h('div', { key: 'composer-indicator-label', className: `${NS}-set-row-title`, style: { marginTop: 8 } }, t('settings.sec.composerIndicator')),
                h('div', { key: 'composer-indicator-desc', className: `${NS}-set-row-desc`, style: { marginBottom: 6 } }, t('settings.sec.composerIndicator.desc')),
                h(BikeRiderSettings, { key: 'set-bikerider' }),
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
            // 内置插件排前、其余保持原顺序（sort 在现代引擎稳定，同组不重排）。
            panel('plugins', PLUGIN_GALLERY.slice().sort((a, b) => (b.builtin ? 1 : 0) - (a.builtin ? 1 : 0)).map((p) => psec(p))),
            panel('about', [
              h(AboutPanel, { key: 'set-about', face }),
            ]),
          ),
      );
    }
