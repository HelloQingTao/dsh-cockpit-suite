window.__ModuleLoader__.load({
  id: 'dsh-cockpit-autoresume',
  factory(require) {
    // 本包的 factory 可能早于 core 的 apply 执行（bundle 顺序不保证），
    // 因此不能在这里抓 window.__dshCockpitCore；改为 apply 时轮询绑定，组件在渲染时读取闭包变量。
    let h, NS, t, useState, useEffect, lsGetItem, lsSetItem, unwrapRemote, TYPERT_REMOTE;
    let Rows, Sections;
    function bindCore(core) {
      ({ h, NS, t, useState, useEffect, lsGetItem, lsSetItem, unwrapRemote, TYPERT_REMOTE, Rows, Sections } = core || {});
    }
    const unwrap = (r) =>
      typeof unwrapRemote === 'function'
        ? unwrapRemote(r)
        : r && typeof r === 'object' && 'ok' in r && 'value' in r
        ? r.value
        : r;
    const pageTitle = () => {
      try {
        return String(navigator.language || '').toLowerCase().startsWith('zh') ? '自动继续' : 'Auto-resume';
      } catch (e) {
        return 'Auto-resume';
      }
    };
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
              h(ArNumRow, {
                key: 'ar-restart-window',
                titleKey: 'ar.restart.window.title',
                descKey: 'ar.restart.window.desc',
                value: Math.round((restart.windowMs != null ? restart.windowMs : 900000) / 60000),
                min: 1,
                max: 10080,
                unitKey: 'ar.unit.min',
                onCommit: (n) => save({ restart: { windowMs: n * 60000 } }),
              }),
              h(ArNumRow, {
                key: 'ar-restart-limit',
                titleKey: 'ar.restart.limit.title',
                descKey: 'ar.restart.limit.desc',
                value: restart.limit != null ? restart.limit : 8,
                min: 1,
                max: 32,
                unitKey: 'ar.unit.sessions',
                onCommit: (n) => save({ restart: { limit: n } }),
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
              h(ArNumRow, {
                key: 'ar-rate-attempts',
                titleKey: 'ar.rateLimit.attempts.title',
                descKey: 'ar.rateLimit.attempts.desc',
                value: rate.maxAttempts != null ? rate.maxAttempts : 3,
                min: 1,
                max: 20,
                unitKey: 'ar.unit.count',
                onCommit: (n) => save({ rateLimit: { maxAttempts: n } }),
              }),
              h(ArNumRow, {
                key: 'ar-rate-wait',
                titleKey: 'ar.rateLimit.wait.title',
                descKey: 'ar.rateLimit.wait.desc',
                value: Math.round((rate.waitMs != null ? rate.waitMs : 900000) / 60000),
                min: 1,
                max: 60,
                unitKey: 'ar.unit.min',
                onCommit: (n) => save({ rateLimit: { waitMs: n * 60000 } }),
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
              h(ArNumRow, {
                key: 'ar-abnormal-attempts',
                titleKey: 'ar.abnormal.attempts.title',
                descKey: 'ar.abnormal.attempts.desc',
                value: abnormal.maxAttempts != null ? abnormal.maxAttempts : 3,
                min: 1,
                max: 20,
                unitKey: 'ar.unit.count',
                onCommit: (n) => save({ abnormal: { maxAttempts: n } }),
              }),
              h(ArNumRow, {
                key: 'ar-abnormal-wait',
                titleKey: 'ar.abnormal.wait.title',
                descKey: 'ar.abnormal.wait.desc',
                value: Math.round((abnormal.waitMs != null ? abnormal.waitMs : 5000) / 1000),
                min: 1,
                max: 600,
                unitKey: 'ar.unit.sec',
                onCommit: (n) => save({ abnormal: { waitMs: n * 1000 } }),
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
    // 整节 Component：RPC 动态区块，face 异步轮询（直接读 core 发布的 window.__dshCockpitCoreFace，
    // 与 registerPage 的 bindFace 同源），保留独立安装原样外观。
    function AutoResumeSectionHost() {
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
      return h('div', null,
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
    // ---------- 自动继续（重启自动继续 + 限流自动继续 + 异常中断自动继续） ----------
    // 配置存宿主（face.getAutoResumeConfig / saveAutoResumeConfig，JSON patch 深合并），
    // 不走 localStorage：扫描与限流监听跑在宿主进程里，配置必须与宿主半同源。

    /** 数字细分行：本地 state 输入，失焦/回车 clamp 后提交（避免每敲一位就发一次 RPC）。 */
    function ArNumRow({ titleKey, descKey, value, min, max, unitKey, onCommit, disabled }) {
      const [text, setText] = useState(String(value));
      const [bad, setBad] = useState(false);
      useEffect(() => setText(String(value)), [value]);
      const commit = () => {
        const n = Number(text);
        if (!Number.isFinite(n) || text.trim() === '') {
          setBad(true);
          setText(String(value));
          return;
        }
        const clamped = Math.min(max, Math.max(min, Math.round(n)));
        if (clamped !== value) onCommit(clamped);
        setText(String(clamped));
        setBad(false);
      };
      return h(
        'div',
        { className: `${NS}-set-row ${NS}-set-row-child` },
        h('div', null,
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          h('div', { className: `${NS}-set-row-desc` }, bad ? `${t('ar.badNum')} ${min}–${max}` : t(descKey)),
        ),
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, flex: 'none' } },
          h('input', {
            className: `${NS}-ar-num`,
            type: 'number',
            inputMode: 'numeric',
            min,
            max,
            disabled,
            value: text,
            'aria-label': t(titleKey),
            onChange: (e) => { setText(e.target.value); setBad(false); },
            onBlur: commit,
            onKeyDown: (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } },
          }),
          h('span', { className: `${NS}-ar-unit` }, t(unitKey)),
        ),
      );
    }
    /** 总开关行：结构与 ToggleRow 一致，但值走宿主配置（save patch），不走 usePref。 */
    function ArSwitchRow({ titleKey, descKey, checked, onToggle, descClamp }) {
      return h(
        'div',
        { className: `${NS}-set-row` },
        h('div', null,
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          h('div', { className: descClamp ? `${NS}-set-row-desc ${NS}-set-row-desc-clamp` : `${NS}-set-row-desc` }, t(descKey)),
        ),
        h(Switch, { checked, label: t(titleKey), onChange: onToggle }),
      );
    }
    /**
     * 自动继续设置区块：三个总开关 + 数字细分行。细分行只在对应总开关打开时显示。
     * 配置读写都经宿主 RPC。两条硬要求（用户拍板）：
     * 1) UI 固定显示——配置读到之前/读失败也照常渲染开关（先用默认值占位），
     *    失败只降级成区块底部一条提示，绝不把整块替换成一行错误；
     * 2) 配置丢失可自愈——宿主本次启动若因文件缺失补了默认模板（rebuilt=true），
     *    用本机 localStorage 里上次的 UI 设置回灌 save，重建用户的配置。
     * 注意 gateway 的 RPC 返回被包了一层 {ok, value}，业务结果在 value 里，
     * 必须先拆包再判 ok/config（历史 bug：未拆包导致永远显示 unavailable）。
     */
    const AR_CONF_KEY = `${NS}:autoResumeConfig`;
    function AutoResumeSection({ face }) {
      const AR_DEFAULT = {
        restart: { enabled: false, windowMs: 900000, limit: 8 },
        rateLimit: { enabled: false, waitMs: 900000, maxAttempts: 3 },
        abnormal: { enabled: false, waitMs: 5000, maxAttempts: 3 },
      };
      const [conf, setConf] = useState(AR_DEFAULT);
      const [note, setNote] = useState('');
      // 恢复上限（宿主 RPC 带回来）：设置页那行说明里的「最多 N 个」跟着它走。
      const unwrap = (r) => (r && typeof r === 'object' && 'ok' in r && 'value' in r ? r.value : r);
      const readLocal = () => {
        try { const raw = lsGetItem(AR_CONF_KEY); return raw ? JSON.parse(raw) : null; } catch { return null; }
      };
      const writeLocal = (c) => { try { lsSetItem(AR_CONF_KEY, JSON.stringify(c)); } catch { /* 隐私模式忽略 */ } };
      const reasonOf = (r, fallback) => String((r && (r.reason || (r.error && r.error.message))) || fallback);
      useEffect(() => {
        let alive = true;
        (async () => {
          const local = readLocal();
          try {
            const raw = await face?.getAutoResumeConfig?.();
            if (!alive) return;
            if (raw === undefined) { setNote(t('ar.err')); return; } // RPC 缺失：保留默认值继续显示
            const res = unwrap(raw);
            if (!res || !res.ok || !res.config) { setNote(reasonOf(res, 'unavailable')); return; }
            setConf(res.config);
            setNote('');
            // 宿主自动重建过配置 → 用本机上次的 UI 设置回灌，避免被默认值覆盖
            if (res.rebuilt === true && local && typeof local === 'object') {
              const saved = unwrap(await face?.saveAutoResumeConfig?.(JSON.stringify(local)));
              if (alive && saved && saved.ok && saved.config) { setConf(saved.config); writeLocal(saved.config); setNote(''); }
              else if (alive) { writeLocal(res.config); }
            } else {
              writeLocal(res.config);
            }
          } catch (e) {
            if (alive) setNote(e?.message ?? String(e));
          }
        })();
        return () => { alive = false; };
      }, [face]);
      const save = async (patch) => {
        try {
          const res = unwrap(await face?.saveAutoResumeConfig?.(JSON.stringify(patch)));
          if (res && res.ok && res.config) { setConf(res.config); writeLocal(res.config); setNote(''); }
          else setNote(reasonOf(res, 'save failed'));
        } catch (e) {
          setNote(e?.message ?? String(e));
        }
      };
      const restart = conf.restart ?? {};
      const rate = conf.rateLimit ?? {};
      const abnormal = conf.abnormal ?? {};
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
              h(ArNumRow, {
                key: 'ar-restart-window',
                titleKey: 'ar.restart.window.title',
                descKey: 'ar.restart.window.desc',
                value: Math.round((restart.windowMs ?? 900000) / 60000),
                min: 1,
                max: 10080,
                unitKey: 'ar.unit.min',
                onCommit: (n) => save({ restart: { windowMs: n * 60000 } }),
              }),
              h(ArNumRow, {
                key: 'ar-restart-limit',
                titleKey: 'ar.restart.limit.title',
                descKey: 'ar.restart.limit.desc',
                value: restart.limit ?? 8,
                min: 1,
                max: 32,
                unitKey: 'ar.unit.sessions',
                onCommit: (n) => save({ restart: { limit: n } }),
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
              h(ArNumRow, {
                key: 'ar-rate-attempts',
                titleKey: 'ar.rateLimit.attempts.title',
                descKey: 'ar.rateLimit.attempts.desc',
                value: rate.maxAttempts ?? 3,
                min: 1,
                max: 20,
                unitKey: 'ar.unit.count',
                onCommit: (n) => save({ rateLimit: { maxAttempts: n } }),
              }),
              h(ArNumRow, {
                key: 'ar-rate-wait',
                titleKey: 'ar.rateLimit.wait.title',
                descKey: 'ar.rateLimit.wait.desc',
                value: Math.round((rate.waitMs ?? 900000) / 60000),
                min: 1,
                max: 60,
                unitKey: 'ar.unit.min',
                onCommit: (n) => save({ rateLimit: { waitMs: n * 60000 } }),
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
              h(ArNumRow, {
                key: 'ar-abnormal-attempts',
                titleKey: 'ar.abnormal.attempts.title',
                descKey: 'ar.abnormal.attempts.desc',
                value: abnormal.maxAttempts ?? 3,
                min: 1,
                max: 20,
                unitKey: 'ar.unit.count',
                onCommit: (n) => save({ abnormal: { maxAttempts: n } }),
              }),
              h(ArNumRow, {
                key: 'ar-abnormal-wait',
                titleKey: 'ar.abnormal.wait.title',
                descKey: 'ar.abnormal.wait.desc',
                value: Math.round((abnormal.waitMs ?? 5000) / 1000),
                min: 1,
                max: 600,
                unitKey: 'ar.unit.sec',
                onCommit: (n) => save({ abnormal: { waitMs: n * 1000 } }),
              }),
            ]
          : []),
      ];
      const memoryNote = t('ar.memory.note').replace('{n}', String(restart?.limit ?? AR_DEFAULT.restart.limit));
      rows.push(h('div', { key: 'ar-memory-note', className: `${NS}-ar-hint` }, memoryNote));
      if (note) {
        rows.push(h('div', { key: 'ar-note', className: `${NS}-ar-err` }, `${t('ar.err')}: ${note}`));
      }
      return rows;
    }
    function ToggleRow({ titleKey, descKey, prefKey, fallback, disabledBy, child, descClamp, onToggle }) {
      // 走 usePref：fallback 是布尔时会用 readBoolPref 归一，脏值不会出现
      // 「开关显示关、运行时却按默认值生效」的自相矛盾
      const value = usePref(prefKey, fallback);
      // 依赖某个上层开关（如「悬浮自动展开」依赖「标题栏导航」）：上层关着时本行不可操作
      const gate = usePref(disabledBy || prefKey, true);
      const disabled = !!disabledBy && gate === false;
      return h(
        'div',
        { className: child ? `${NS}-set-row ${NS}-set-row-child` : `${NS}-set-row` },
        h(
          'div',
          null,
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          h('div', { className: descClamp ? `${NS}-set-row-desc ${NS}-set-row-desc-clamp` : `${NS}-set-row-desc` }, t(descKey)),
        ),
        h(Switch, {
          checked: value,
          label: t(titleKey),
          disabled,
          // 两个导航主开关互不限制、可同时打开；每个开关只写自己的 pref
          onChange: (next) => { if (onToggle) onToggle(next); else writePref(prefKey, next); },
        }),
      );
    }
    // 页签菜单「移入回收站」开关：打开前先确认（该功能由第三方插件提供），
    // 确认后经宿主半 RPC 安装/启用插件；关闭则停用插件（不卸载）。
    // 仅渲染开关本体（胶囊），卡片外壳 / 简介 / 示例图由「增强插件」画廊负责。
    function SessionBinSwitch({ face }) {
      const value = usePref(PREF_KEYS.tabMenuDelete, false);
      const notify = (key) => { try { showTabToast(t(key)); } catch (e) { /* ignore */ } };
      const setProvider = (enable) => {
        let p;
        try {
          p = face && typeof face.tabMenuSetProvider === 'function' ? face.tabMenuSetProvider(enable) : Promise.resolve({ ok: false });
        } catch (e) { p = Promise.resolve({ ok: false }); }
        return Promise.resolve(p).then((r) => unwrapRemote(r) || {}).catch(() => ({}));
      };
      const getStatus = () => {
        try {
          if (!face || typeof face.tabMenuProviderStatus !== 'function') return Promise.resolve({});
          return Promise.resolve(face.tabMenuProviderStatus()).then((r) => unwrapRemote(r) || {}).catch(() => ({}));
        } catch (e) { return Promise.resolve({}); }
      };
      const onChange = (next) => {
        if (!next) {
          // 停用同样要二次确认：误点会让页签右键的「移入回收站」当场消失。
          showTabConfirm({
            title: t('settings.plugins.disableTitle'),
            desc: t('settings.plugins.disableDesc'),
            confirmText: t('settings.plugins.disableConfirm'),
            danger: false,
            onConfirm: () => {
              writePref(PREF_KEYS.tabMenuDelete, false);
              setProvider(false).then((r) => notify(r && r.ok === false ? 'tabMenu.settings.providerFailed' : 'tabMenu.settings.providerDisabled'));
            },
          });
          return;
        }
        if (!face || typeof face.tabMenuSetProvider !== 'function') {
          // 宿主还没重启：RPC 未就位，先不改开关，提示重启后再打开。
          notify('tabMenu.settings.providerRestart');
          return;
        }
        getStatus().then((st) => {
          if (st && st.installed) {
            // 已经装了：直接启用，不弹框
            if (st.enabled) { writePref(PREF_KEYS.tabMenuDelete, true); return; }
            setProvider(true).then((r) => {
              if (!r || r.ok !== true) { notify('tabMenu.settings.providerFailed'); return; }
              writePref(PREF_KEYS.tabMenuDelete, true);
              if (r.application === 'restart-required') notify('tabMenu.settings.providerRestart');
              else notify('tabMenu.settings.providerInstalled');
            });
            return;
          }
          // 没安装：弹框确认后再安装
          showTabConfirm({
            title: t('tabMenu.settings.providerTitle'),
            desc: t('tabMenu.settings.providerDesc'),
            confirmText: t('tabMenu.settings.providerConfirm'),
            danger: false,
            onConfirm: () => {
              setProvider(true).then((r) => {
                if (!r || r.ok !== true) { notify('tabMenu.settings.providerFailed'); return; }
                writePref(PREF_KEYS.tabMenuDelete, true);
                if (r.application === 'restart-required') notify('tabMenu.settings.providerRestart');
                else notify('tabMenu.settings.providerInstalled');
              });
            },
          });
        });
      };
      return h(Switch, { checked: value, label: t('tabMenu.settings.delete.title'), onChange });
    }  },
});
