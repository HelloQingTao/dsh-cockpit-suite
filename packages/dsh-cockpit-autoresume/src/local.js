// @@stmt:0

    // 本包的 factory 可能早于 core 的 apply 执行（bundle 顺序不保证），
    // 因此不能在这里抓 window.__dshCockpitCore；改为 apply 时轮询绑定，组件在渲染时读取闭包变量。
    let h, NS, t, useState, useEffect, lsGetItem, lsSetItem, unwrapRemote, TYPERT_REMOTE;
    let Rows, Sections;
// @@stmt:1
    function bindCore(core) {
      ({ h, NS, t, useState, useEffect, lsGetItem, lsSetItem, unwrapRemote, TYPERT_REMOTE, Rows, Sections } = core || {});
    }
// @@stmt:2
    const unwrap = (r) =>
      typeof unwrapRemote === 'function'
        ? unwrapRemote(r)
// @@stmt:3
        : r && typeof r === 'object' && 'ok' in r && 'value' in r
        ? r.value
        : r;
// @@stmt:4
    const pageTitle = () => {
      try {
        return String(navigator.language || '').toLowerCase().startsWith('zh') ? '自动继续' : 'Auto-resume';
      } catch (e) {
        return 'Auto-resume';
      }
    };
// @@stmt:5


    // ---------- 行组件（自包含，仅依赖 cockpitCore 的 h/NS/t） ----------
    function Switch({ checked, onChange, label, disabled }) {
      return h('button', {
        className: `${NS}-switch`,
        role: 'switch',
        'aria-checked': checked,
        'aria-label': label,
        disabled: disabled ? 'disabled' : undefined,
        onClick: () => {
          if (!disabled) onChange(!checked);
        },
      });
    }
// @@stmt:6
    function ArSwitchRow({ titleKey, descKey, checked, onToggle, descClamp }) {
      return h(
        'div',
        { className: `${NS}-set-row` },
        h(
          'div',
          null,
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          h(
            'div',
            { className: descClamp ? `${NS}-set-row-desc ${NS}-set-row-desc-clamp` : `${NS}-set-row-desc` },
            t(descKey),
          ),
        ),
        h(Switch, { checked, label: t(titleKey), onChange: onToggle }),
      );
    }
// @@stmt:7

    // ---------- 自动继续设置区块（与聚合包内完全一致的逻辑，配置走宿主 RPC） ----------
    function AutoResumeSection({ face }) {
      const AR_CONF_KEY = `${NS}:autoResumeConfig`;
      const AR_DEFAULT = {
        restart: { enabled: false, windowMs: 900000, limit: 8 },
        rateLimit: { enabled: false, waitMs: 900000, maxAttempts: 3 },
        abnormal: { enabled: false, waitMs: 5000, maxAttempts: 3 },
      };
      const [conf, setConf] = useState(AR_DEFAULT);
      const [note, setNote] = useState('');
      const readLocal = () => {
        try {
          const raw = lsGetItem(AR_CONF_KEY);
          return raw ? JSON.parse(raw) : null;
        } catch (e) {
          return null;
        }
      };
      const writeLocal = (c) => {
        try {
          lsSetItem(AR_CONF_KEY, JSON.stringify(c));
        } catch (e) {
          /* 隐私模式忽略 */
        }
      };
      const reasonOf = (r, fallback) => String((r && (r.reason || (r.error && r.error.message))) || fallback);
      useEffect(() => {
        let alive = true;
        (async () => {
          const local = readLocal();
          try {
            const raw = await (face && face.getAutoResumeConfig ? face.getAutoResumeConfig() : Promise.resolve(undefined));
            if (!alive) return;
            if (raw === undefined) {
              setNote(t('ar.err'));
              return;
            }
            const res = unwrap(raw);
            if (!res || !res.ok || !res.config) {
              setNote(reasonOf(res, 'unavailable'));
              return;
            }
            setConf(res.config);
            setNote('');
            if (res.rebuilt === true && local && typeof local === 'object') {
              const saved = unwrap(await face.saveAutoResumeConfig(JSON.stringify(local)));
              if (alive && saved && saved.ok && saved.config) {
                setConf(saved.config);
                writeLocal(saved.config);
                setNote('');
              } else if (alive) {
                writeLocal(res.config);
              }
            } else {
              writeLocal(res.config);
            }
          } catch (e) {
            if (alive) setNote(e && e.message ? e.message : String(e));
          }
        })();
        return () => {
          alive = false;
        };
      }, [face]);
      const save = async (patch) => {
        try {
          if (!face || !face.saveAutoResumeConfig) {
            setNote('unavailable');
            return;
          }
          const res = unwrap(await face.saveAutoResumeConfig(JSON.stringify(patch)));
          if (res && res.ok && res.config) {
            setConf(res.config);
            writeLocal(res.config);
            setNote('');
          } else {
            setNote(reasonOf(res, 'save failed'));
          }
        } catch (e) {
          setNote(e && e.message ? e.message : String(e));
        }
      };
      const restart = conf.restart || {};
      const rate = conf.rateLimit || {};
      const abnormal = conf.abnormal || {};
      const rows = [
        h(ArSwitchRow, {
          key: 'ar-restart',
          titleKey: 'ar.restart.title',
          descKey: 'ar.restart.desc',
          checked: restart.enabled === true,
          onToggle: (next) => save({ restart: { enabled: next } }),
        }),
        ...(restart.enabled === true
          ? [
              h(Rows.ArNumRow, {
                key: 'ar-restart-window',
                titleKey: 'ar.restart.window.title',
                descKey: 'ar.restart.window.desc',
                value: Math.round((restart.windowMs != null ? restart.windowMs : 900000) / 60000),
                min: 1,
                max: 10080,
                unitKey: 'ar.unit.min',
                onCommit: (n) => save({ restart: { windowMs: n * 60000 } }),
                child: true,
              }),
              h(Rows.ArNumRow, {
                key: 'ar-restart-limit',
                titleKey: 'ar.restart.limit.title',
                descKey: 'ar.restart.limit.desc',
                value: restart.limit != null ? restart.limit : 8,
                min: 1,
                max: 32,
                unitKey: 'ar.unit.sessions',
                onCommit: (n) => save({ restart: { limit: n } }),
                child: true,
              }),
            ]
          : []),
        h(ArSwitchRow, {
          key: 'ar-rate',
          titleKey: 'ar.rateLimit.title',
          descKey: 'ar.rateLimit.desc',
          checked: rate.enabled === true,
          onToggle: (next) => save({ rateLimit: { enabled: next } }),
        }),
        ...(rate.enabled === true
          ? [
              h(Rows.ArNumRow, {
                key: 'ar-rate-attempts',
                titleKey: 'ar.rateLimit.attempts.title',
                descKey: 'ar.rateLimit.attempts.desc',
                value: rate.maxAttempts != null ? rate.maxAttempts : 3,
                min: 1,
                max: 20,
                unitKey: 'ar.unit.count',
                onCommit: (n) => save({ rateLimit: { maxAttempts: n } }),
                child: true,
              }),
              h(Rows.ArNumRow, {
                key: 'ar-rate-wait',
                titleKey: 'ar.rateLimit.wait.title',
                descKey: 'ar.rateLimit.wait.desc',
                value: Math.round((rate.waitMs != null ? rate.waitMs : 900000) / 60000),
                min: 1,
                max: 60,
                unitKey: 'ar.unit.min',
                onCommit: (n) => save({ rateLimit: { waitMs: n * 60000 } }),
                child: true,
              }),
            ]
          : []),
        h(ArSwitchRow, {
          key: 'ar-abnormal',
          titleKey: 'ar.abnormal.title',
          descKey: 'ar.abnormal.desc',
          checked: abnormal.enabled === true,
          onToggle: (next) => save({ abnormal: { enabled: next } }),
        }),
        ...(abnormal.enabled === true
          ? [
              h(Rows.ArNumRow, {
                key: 'ar-abnormal-attempts',
                titleKey: 'ar.abnormal.attempts.title',
                descKey: 'ar.abnormal.attempts.desc',
                value: abnormal.maxAttempts != null ? abnormal.maxAttempts : 3,
                min: 1,
                max: 20,
                unitKey: 'ar.unit.count',
                onCommit: (n) => save({ abnormal: { maxAttempts: n } }),
                child: true,
              }),
              h(Rows.ArNumRow, {
                key: 'ar-abnormal-wait',
                titleKey: 'ar.abnormal.wait.title',
                descKey: 'ar.abnormal.wait.desc',
                value: Math.round((abnormal.waitMs != null ? abnormal.waitMs : 5000) / 1000),
                min: 1,
                max: 600,
                unitKey: 'ar.unit.sec',
                onCommit: (n) => save({ abnormal: { waitMs: n * 1000 } }),
                child: true,
              }),
            ]
          : []),
      ];
      const memoryNote = t('ar.memory.note').replace('{n}', String(restart.limit != null ? restart.limit : AR_DEFAULT.restart.limit));
      rows.push(h('div', { key: 'ar-memory-note', className: `${NS}-ar-hint` }, memoryNote));
      if (note) {
        rows.push(h('div', { key: 'ar-note', className: `${NS}-ar-err` }, `${t('ar.err')}: ${note}`));
      }
      return rows;
    }
// @@stmt:8
    // 整节 Component：RPC 动态区块，face 异步轮询（直接读 core 发布的 window.__dshCockpitCoreFace，
    // 与 registerPage 的 bindFace 同源），保留独立安装原样外观。
    function AutoResumeSectionHost({ hidden }) {
      const [face, setFace] = useState(() => {
        try { return window.__dshCockpitCoreFace || null; } catch (_) { return null; }
      });
      useEffect(() => {
        if (face) return undefined;
        const id = setInterval(() => {
          let f = null;
          try { f = window.__dshCockpitCoreFace || null; } catch (_) { /* ignore */ }
          if (f) { setFace(f); clearInterval(id); }
        }, 300);
        return () => clearInterval(id);
      }, [face]);
      return h('div', { hidden: hidden ? true : undefined },
        h('div', { className: `${NS}-set-group-title`, style: { fontWeight: 600, marginBottom: 10 } }, pageTitle()),
        h(AutoResumeSection, { face }),
      );
    }
    // 设置项整节注册到 core.Sections（suite 聚合页与独立页共用渲染）。
    function registerAutoResumeSections() {
      if (!Sections || typeof Sections.register !== 'function') return;
      Sections.register('autoresume.sec.main', {
        tab: 'autoresume', pkg: 'autoresume', order: 1,
        labelKey: 'about.feat.resume',
        Component: AutoResumeSectionHost,
      });
      Sections.register('autoresume.sec.protect', {
        tab: ['autoresume', 'enhance'], pkg: 'autoresume', order: 5,
        labelKey: 'settings.sec.protect',
        Component: AutoResumeSectionHost,
      });
    }
    function AutoResumePage() {
      const sections = Rows && typeof Rows.renderSections === 'function'
        ? Rows.renderSections('autoresume', Sections, Rows)
        : [];
      return h(
        'div',
        { className: `${NS}-autoresume-page`, style: { padding: '16px 20px' } },
        sections,
      );
    }
// @@stmt:9
    function registerPage(ctx) {
      // 先注册设置项整节数据（无条件，装 suite 时也注册，为聚合页共用渲染铺路）。
      registerAutoResumeSections();
      // 聚合包（dsh-cockpit）已提供完整设置页时，本独立包只保持宿主能力、不重复挂设置页。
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
          console.info('[dsh-cockpit-autoresume] 聚合包已提供设置页，跳过独立设置页注册');
          return;
        }
      } catch (e) {
        /* 服务不存在=独立安装，继续 */
      }

      let face = null;
      // 单一 mount 源：core 是公共运行时，负责 mount remote.<NS> 并把 face 发布到
      // window.__dshCockpitCoreFace。独立包若自己也 $mount 同一个 namespace 会报
      // "direct method dsh-cockpit/map is already mounted"，导致拿不到 face。这里改为轮询复用 core 的 face。
      const bindFace = () => {
        try {
          const f = window.__dshCockpitCoreFace;
          if (f) {
            face = f;
            console.info('[dsh-cockpit-autoresume] remote face', face ? 'ready(from core)' : 'null');
            return true;
          }
        } catch (_) { /* ignore */ }
        return false;
      };
      if (!bindFace()) {
        const faceTimer = setInterval(() => {
          if (bindFace()) clearInterval(faceTimer);
        }, 250);
        // 最多等 15s，避免 core 缺失时永久轮询
        setTimeout(() => clearInterval(faceTimer), 15000);
      }

      try {
        const dispose = ctx.slots.inject('settings.section', () =>
          ctx.slots.register(
            { name: 'settings.section', id: 'dsh-cockpit-autoresume', order: 160, label: () => pageTitle() },
            () => h(AutoResumePage),
          ),
        );
        ctx.effect(() => dispose, 'dsh-cockpit-autoresume: settings slot');
      } catch (e) {
        console.warn('[dsh-cockpit-autoresume] register settings.section failed:', e && e.message ? e.message : e);
      }
    }
// @@stmt:10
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
          try {
            registerPage(ctx);
          } catch (e) {
            console.warn('[dsh-cockpit-autoresume] start failed:', e && e.message ? e.message : e);
          }
          return true;
        };
        if (!tryStart()) {
          let n = 0;
          const id = setInterval(() => {
            if (tryStart() || ++n > 60) clearInterval(id);
          }, 250);
          try {
            ctx.effect(() => () => clearInterval(id), 'dsh-cockpit-autoresume: wait cockpitCore');
          } catch (e) {
            /* ignore */
          }
        }
      },
    };
