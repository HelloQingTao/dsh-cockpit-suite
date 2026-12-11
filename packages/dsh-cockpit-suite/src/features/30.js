    // ---------- 关于页 ----------
    // 底部入口：本套件仓库（GitHub）与提 Issue（同仓库的 issues 页），地址只改这一处。
    const ABOUT_GITHUB_URL = 'https://github.com/HelloQingTao';
    const ABOUT_REPO_URL = `${ABOUT_GITHUB_URL}/dsh-cockpit-suite`;
    const ABOUT_ISSUE_URL = `${ABOUT_REPO_URL}/issues/new`;
    const ABOUT_FEATURES = [
      ['about.feat.nav', 'about.feat.nav.desc'],
      ['about.feat.capsule', 'about.feat.capsule.desc'],
      ['about.feat.mirror', 'about.feat.mirror.desc'],
      ['about.feat.search', 'about.feat.search.desc'],
      ['about.feat.vault', 'about.feat.vault.desc'],
      ['about.feat.resume', 'about.feat.resume.desc'],
    ];

    function AboutPanel({ face }) {
      // 版本唯一来源：本包 package.json，构建期注入 __COCKPIT_VERSION__（见 build.mjs）。
      // 注入不可用（如被单独加载）时才回退到 host bootInfo() 的版本。
      const BUILD_VERSION = (typeof __COCKPIT_VERSION__ !== 'undefined') ? __COCKPIT_VERSION__ : '';
      const [version, setVersion] = useState(BUILD_VERSION);
      useEffect(() => {
        if (BUILD_VERSION) return undefined;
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
          ),
          h(
            'div',
            { className: `${NS}-about-actions` },
            extLink(ABOUT_REPO_URL, `${NS}-about-btn`, `⭐ ${t('about.star')} ↗`),
            extLink(ABOUT_ISSUE_URL, `${NS}-about-gh`, `${t('about.issue')} ↗`),
          ),
          h('p', { className: `${NS}-about-note` }, t('about.note')),
        ),
      );
    }
