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
