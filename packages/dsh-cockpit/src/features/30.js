    // ---------- 关于页 ----------
    // 仓库地址待定：底部 GitHub / Star 先统一指向作者主页，补上仓库地址时只改这一处。
    // 其他插件的链接是真实仓库，由主页 URL 拼出；清单静态写死，随发版更新，不依赖网络。
    const ABOUT_GITHUB_URL = 'https://github.com/HelloQingTao';
    const ABOUT_FEATURES = [
      ['about.feat.nav', 'about.feat.nav.desc'],
      ['about.feat.capsule', 'about.feat.capsule.desc'],
      ['about.feat.mirror', 'about.feat.mirror.desc'],
      ['about.feat.search', 'about.feat.search.desc'],
      ['about.feat.vault', 'about.feat.vault.desc'],
      ['about.feat.resume', 'about.feat.resume.desc'],
    ];
    const ABOUT_PLUGINS = [
      { repo: 'dsh-webseek', descKey: 'about.plugin.webseek' },
      { repo: 'dsh-plugin-keeper', descKey: 'about.plugin.keeper' },
      { repo: 'dsh-railist', descKey: 'about.plugin.railist' },
      { repo: 'dsh-rail-zero', descKey: 'about.plugin.railzero' },
      { repo: 'dsh-settings-arranger', descKey: 'about.plugin.arranger' },
      { repo: 'dsh-model-fallback-queue', descKey: 'about.plugin.fallback' },
      { repo: 'dsh-multi-folder', descKey: 'about.plugin.multifolder' },
      { repo: 'dsh-global-prompt', descKey: 'about.plugin.globalprompt' },
      { repo: 'dsh-power-menu', descKey: 'about.plugin.powermenu' },
      { repo: 'dsh-composer-tray', descKey: 'about.plugin.composetray' },
    ];

    function AboutPanel({ face }) {
      // 版本只有一个来源：host 半 package.json，经 bootInfo() 暴露；不写死、不读 npm latest。
      const [version, setVersion] = useState('');
      useEffect(() => {
        if (!face || typeof face.bootInfo !== 'function') return undefined;
        let alive = true;
        Promise.resolve()
          .then(() => face.bootInfo())
          .then((res) => {
            const inner = res && typeof res === 'object' && 'ok' in res && 'value' in res ? res.value : res;
            if (alive && inner && typeof inner.version === 'string') setVersion(inner.version);
          })
          .catch(() => { /* 宿主未就绪，下次进入设置页会再取 */ });
        return () => { alive = false; };
      }, [face]);

      const extLink = (href, className, children, key) =>
        h('a', { key, className, href, target: '_blank', rel: 'noopener noreferrer' }, children);

      return h(
        'div',
        { className: `${NS}-about` },
        h(
          'div',
          { className: `${NS}-about-hero` },
          h('h3', null, t('about.title')),
          h('p', null, t('about.subtitle')),
        ),
        h('h4', { className: `${NS}-about-h` }, t('about.features')),
        h(
          'div',
          { className: `${NS}-about-group` },
          ABOUT_FEATURES.map(([titleKey, descKey]) =>
            h(
              'div',
              { key: titleKey, className: `${NS}-about-row` },
              h('div', { className: `${NS}-about-row-name` }, t(titleKey)),
              h('div', { className: `${NS}-about-row-desc` }, t(descKey)),
            ),
          ),
        ),
        h(
          'div',
          { className: `${NS}-about-foot` },
          h(
            'div',
            { className: `${NS}-about-foot-top` },
            h('span', { className: `${NS}-about-ver` }, version ? `${t('about.version')} ${version}` : t('about.version')),
            extLink(ABOUT_GITHUB_URL, `${NS}-about-gh`, `${ABOUT_GITHUB_URL.replace(/^https:\/\//, '')} ↗`),
          ),
          extLink(ABOUT_GITHUB_URL, `${NS}-about-btn`, `⭐ ${t('about.star')} ↗`),
          h('p', { className: `${NS}-about-note` }, t('about.note')),
        ),
      );
    }
