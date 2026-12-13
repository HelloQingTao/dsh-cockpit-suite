/**
 * dsh-cockpit-composer — client 半（可独立安装）
 * 依赖 dsh-cockpit-core 公共运行时（window.__dshCockpitCore / __dshCockpitCoreFace）。
 * 任务胶囊开关 / 队列保险箱开关 / 图片草稿保留 / 提问卡选项说明 tip / 模型组隐藏。
 * 归属纠偏：输入框边框材质、骑车小人、并排镜像、nav 着色不属本包，不做。
 */
window.__ModuleLoader__.load({
  id: 'dsh-cockpit-composer',
  factory(require) {
    const React = require('react');
    let ReactDOM = null;
    try { ReactDOM = require('react-dom'); } catch (_) { /* optional */ }

    // core 公共运行时绑定（apply 时轮询：factory 可能早于 core apply）
    let NS = 'dsh-cockpit', LOG = '[dsh-cockpit-composer]', PREF_KEYS = {}, t = (s) => s;
    let h = null, useState = null, useEffect = null, useRef = null, useCallback = null;
    let usePref = null, readPref = null, readBoolPref = null, writePref = null, subscribePref = null;
    let installStyles = null, portal = null, readService = null, face = null;
    // factory 顶层不能碰 core API（此时 subscribePref/readPref/usePref 全是 null）：
    // 顶层 subPref(fn) 只入队，bindCore 成功后统一 flush。
    const _pendingSubs = [];
    function subPref(fn) { if (typeof subscribePref === 'function') subscribePref(fn); else _pendingSubs.push(fn); }
    const bindCore = (core) => {
      if (!core) return false;
      if (typeof core.h !== 'function' || !core.NS) return false;
      NS = core.NS; PREF_KEYS = core.PREF_KEYS || PREF_KEYS;
      t = core.t || t; h = core.h || h;
      useState = core.useState || useState; useEffect = core.useEffect || useEffect;
      useRef = core.useRef || useRef; useCallback = core.useCallback || useCallback;
      usePref = core.usePref || usePref;
      readPref = core.readPref || readPref; readBoolPref = core.readBoolPref || readBoolPref;
      writePref = core.writePref || writePref; subscribePref = core.subscribePref || subscribePref;
      installStyles = core.installStyles || installStyles;
      portal = core.portal || portal; readService = core.readService || readService;
      if (_pendingSubs.length) {
        const list = _pendingSubs.splice(0);
        list.forEach((fn) => { try { subscribePref(fn); } catch (_) {} });
      }
      return true;
    };

    // —— 内联小函数（不在 core 47 键，从 features/ 摘取原文）——
    // stashInputActions（features/33.js:41-49，供 22.js 任务胶囊插内容）
    const inputActionsMap = new Map();
    function stashInputActions(sessionId, inputActions) {
      if (!sessionId || !inputActions || typeof inputActions.insertText !== 'function') return undefined;
      inputActionsMap.set(sessionId, inputActions);
      return () => {
        if (inputActionsMap.get(sessionId) === inputActions) inputActionsMap.delete(sessionId);
      };
    }
    // 胶囊描边图标（features/18.js:138-213，currentColor 随主题）
    function StrokeIcon({ size = 16, className, children, ...rest }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round',
        'stroke-linejoin': 'round', 'aria-hidden': true, className, ...rest }, children);
    }
    function IconListChecks(props) {
      return h(StrokeIcon, props,
        h('path', { d: 'm3 17 2 2 4-4' }),
        h('path', { d: 'm3 7 2 2 4-4' }),
        h('path', { d: 'M13 6h8' }),
        h('path', { d: 'M13 12h8' }),
        h('path', { d: 'M13 18h8' }),
      );
    }
    function spinParts() {
      return [
        { tag: 'circle', attrs: { cx: 12, cy: 12, r: 9, className: `${NS}-spin-track` } },
        { tag: 'path', attrs: { d: 'M21 12a9 9 0 0 0-9-9', className: `${NS}-spin-arc` } },
        { tag: 'circle', attrs: { cx: 12, cy: 12, r: 6, fill: 'currentColor', stroke: 'none', className: `${NS}-spin-dot` } },
      ];
    }
    function IconSpinner(props) { return h(StrokeIcon, props, ...spinParts().map((p) => h(p.tag, p.attrs))); }
    function IconCircle(props) { return h(StrokeIcon, props, h('circle', { cx: 12, cy: 12, r: 9 })); }
    function IconCheckCircle(props) {
      return h(StrokeIcon, props, h('circle', { cx: 12, cy: 12, r: 9 }), h('path', { d: 'm8.5 12.5 2.5 2.5 4.5-5' }));
    }
    function IconMaximize(props) {
      return h(StrokeIcon, props,
        h('path', { d: 'M8 3H5a2 2 0 0 0-2 2v3' }),
        h('path', { d: 'M21 8V5a2 2 0 0 0-2-2h-3' }),
        h('path', { d: 'M3 16v3a2 2 0 0 0 2 2h3' }),
        h('path', { d: 'M16 21h3a2 2 0 0 0 2-2v-3' }),
      );
    }
    // ============ 13.js（直接搬）：提问卡选项说明悬浮显示完整文案 ============
    // portal tip，不占原空间、不撑高行。只给「真被截断」的描述显示，避免噪音。
    function installQuestionCardTip(ctx) {
      if (typeof document === 'undefined') return;
      const DESC_SEL = '[data-option-description]';
      let tipEl = null;
      let curAnchor = null;

      const hideTip = () => {
        if (tipEl && tipEl.parentNode) tipEl.parentNode.removeChild(tipEl);
        tipEl = null;
        curAnchor = null;
      };

      const showTip = (anchor) => {
        const full = (anchor.textContent || '').trim();
        if (!full) return;
        hideTip();
        const el = document.createElement('div');
        el.className = `${NS}-qcard-tip`;
        el.setAttribute('role', 'tooltip');
        el.textContent = full;
        document.body.appendChild(el);
        try {
          const r = anchor.getBoundingClientRect();
          const w = el.offsetWidth;
          const hgt = el.offsetHeight;
          const vw = window.innerWidth || 1024;
          const vh = window.innerHeight || 768;
          // 贴描述右侧、顶部对齐；右侧不够翻到左侧；左右都 clamp 进视口。
          let left = r.right + 8;
          if (left + w > vw - 8) left = r.left - w - 8;
          if (left < 8) left = Math.min(Math.max(8, r.left), vw - w - 8);
          let top = r.top;
          if (top + hgt > vh - 8) top = vh - hgt - 8;
          if (top < 8) top = 8;
          el.style.left = `${left}px`;
          el.style.top = `${top}px`;
        } catch (_) { /* 定位失败也照样显示 */ }
        tipEl = el;
        curAnchor = anchor;
      };

      const isClipped = (anchor) => {
        try {
          return anchor.clientHeight > 0 && anchor.scrollHeight > anchor.clientHeight + 1;
        } catch (_) { return false; }
      };

      const onOver = (ev) => {
        const t = ev.target;
        if (!t || typeof t.closest !== 'function') return;
        const anchor = t.closest(DESC_SEL);
        if (!anchor) { if (tipEl) hideTip(); return; }
        if (curAnchor === anchor && tipEl) return;
        if (!isClipped(anchor)) { if (tipEl) hideTip(); return; }
        showTip(anchor);
      };
      const onOut = (ev) => {
        if (!tipEl || !curAnchor) return;
        const to = ev.relatedTarget;
        if (to && typeof curAnchor.contains === 'function' && curAnchor.contains(to)) return;
        hideTip();
      };
      const onScroll = () => { if (tipEl) hideTip(); };

      document.addEventListener('mouseover', onOver, true);
      document.addEventListener('mouseout', onOut, true);
      window.addEventListener('scroll', onScroll, true);
      window.addEventListener('resize', onScroll);

      ctx.effect(() => () => {
        document.removeEventListener('mouseover', onOver, true);
        document.removeEventListener('mouseout', onOut, true);
        window.removeEventListener('scroll', onScroll, true);
        window.removeEventListener('resize', onScroll);
        hideTip();
      }, 'dsh-cockpit-composer: question-card description tip');
    }
    // ---------- 隐藏 DeepSeek 官方账号 / API 模型组（模型选择器过滤） ----------
    // 需求：会话管理两个独立开关（默认关），打开后模型选择器里对应分组整体消失
    // （列表不可选、不可切换），效果等同没那个供应商。仅过滤选择器展示：正在用
    // 该模型的会话不受影响，运行时请求路由不拦。
    // 宿主事实（0.2.2-rc.1 实测）：模型菜单分组是 section[data-menu-group]，模型
    // 条目 span 带 data-provider-id="deepseek-account" / "deepseek-official"
    // （dsh-client-ui-model-selection ModelSelect 渲染）；列表容器类名 _7KE1Ra_groups
    // 为 CSS Modules 哈希，用 [class*=] 稳定后缀匹配（与导航箭头选择器同一约定）。
    // Chromium 支持 :has()，可从条目反选整组；菜单每次开关都重渲染，样式表常驻
    // 即自动生效，无需 MutationObserver。
    const MODEL_HIDE_STYLE_ID = `${NS}-model-hide-style`;
    // 设置页 Models 卡片：dsh-client-ui-settings-models 的卡片 DOM 没有 provider id，
    // 只能靠 displayName 文本识别（.zGbnIq_rowCard 内 span[class*=rowName]，名称是
    // provider 注册时的静态英文名、不走 t()，已核 dsh-llm-deepseek-account:132 与
    // dsh-llm-deepseek-api-key:109）。用 JS 给卡片打 data 标，CSS 按 data 标隐藏。
    const CARD_HIDE_ATTR = `data-${NS}-provider`;
    const PROVIDER_CARD_NAMES = {
      // zh 界面下 Account 卡显示「DeepSeek 账号」（用户实拍），en 显示 "DeepSeek Account"
      'deepseek-account': ['DeepSeek Account', 'DeepSeek 账号'],
      'deepseek-official': ['DeepSeek'],
    };
    function tagSettingsProviderCards() {
      // 卡片是 li.zGbnIq_rowCard（诊断9 实测；不带标签限定防宿主改标签名）
      const cards = document.querySelectorAll('[class*="rowCard"]');
      if (!cards.length) return;
      cards.forEach((card) => {
        const name = ((card.querySelector('span[class*="rowName"]') || {}).textContent || '').trim();
        let tag = '';
        for (const [id, names] of Object.entries(PROVIDER_CARD_NAMES)) {
          if (names.indexOf(name) !== -1) { tag = id; break; }
        }
        if (tag) card.setAttribute(CARD_HIDE_ATTR, tag);
        else if (card.hasAttribute(CARD_HIDE_ATTR)) card.removeAttribute(CARD_HIDE_ATTR);
      });
    }
    // 卡片由 React 渲染（进设置页/切页签才挂载），常驻 MutationObserver + rAF 节流
    // 补打标；扫描只查 [class*=rowCard]，无卡片即刻返回，流式输出期间开销可忽略。
    let cardTagScheduled = false;
    function scheduleTagProviderCards() {
      if (cardTagScheduled) return;
      cardTagScheduled = true;
      requestAnimationFrame(() => {
        cardTagScheduled = false;
        tagSettingsProviderCards();
      });
    }
    let cardTagObserver = null;
    function ensureCardTagObserver() {
      if (cardTagObserver || typeof MutationObserver === 'undefined' || !document.body) return;
      cardTagObserver = new MutationObserver(scheduleTagProviderCards);
      cardTagObserver.observe(document.body, { childList: true, subtree: true });
    }
    function modelHideRuleText() {
      const rules = [];
      if (readBoolPref(PREF_KEYS.hideAccountModels, false)) {
        rules.push('[class*="_7KE1Ra_groups"] section[data-menu-group]:has([data-provider-id="deepseek-account"])');
        rules.push(`[class*="rowCard"][${CARD_HIDE_ATTR}="deepseek-account"]`);
      }
      if (readBoolPref(PREF_KEYS.hideOfficialModels, false)) {
        rules.push('[class*="_7KE1Ra_groups"] section[data-menu-group]:has([data-provider-id="deepseek-official"])');
        rules.push(`[class*="rowCard"][${CARD_HIDE_ATTR}="deepseek-official"]`);
      }
      if (!rules.length) return '';
      return `${rules.map((s) => `${s}{display:none !important}`).join('\n')}\n`;
    }
    function syncModelHide() {
      if (typeof document === 'undefined') return;
      tagSettingsProviderCards();
      ensureCardTagObserver();
      const css = modelHideRuleText();
      let el = document.getElementById(MODEL_HIDE_STYLE_ID);
      if (!css) {
        if (el) el.remove();
        return;
      }
      if (!el) {
        el = document.createElement('style');
        el.id = MODEL_HIDE_STYLE_ID;
        document.head.appendChild(el);
      }
      if (el.textContent !== css) el.textContent = css;
    }
    subPref(syncModelHide);
    // ---------- 图片草稿跨会话保留 / 重启修复（conversation.input.dock 隐形观察者） ----------
    // 背景：宿主把输入框附件（浏览器 File 对象）挂在 ConversationController.draftAttachments，
    // 切走会话时该会话的输入 shell 被销毁并把附件 release 掉，而草稿只持久化文本（DraftSnapshot
    // 不含 attachments）→ 切回来图片就没了（Bug①）。另外宿主重启后 staged receipt 全失效
    // （FILE_NOT_STAGED），浏览器却还揣着旧的 receipt → 发送报「图片没有上传」（Bug②）。
    // 修法：在会话作用域挂一个渲染 null 的观察者，记下未发送的图片 File，切回时用
    // conversation.createDrafts 重建并 addAttachments；再把图片的 upload 记录丢掉，
    // 让发送改走「图片无 upload → 内联 base64」分支（不需要 receipt），彻底绕开重启失效。
    const EMPTY_IDS = [];
    const draftFileVault = new Map();
  // sessionId -> File[]（切走时暂存，切回重建）
    const keeperRebinders = new Set();
    // 刷新页面会丢掉内存里的附件对象（上传 receipt 也只活在页面/宿主内存里）。
    // 为了让「输入框里的图片/文件」也能跨刷新存活，按会话把它们持久化到 IndexedDB，
    // 刷新后重新构造成 File 再 createDrafts(uploadImages=false) 补回输入框。
    const DRAFT_DB_NAME = `${NS}-draft-files`;
    const DRAFT_DB_STORE = 'files';
    let draftDbPromise = null;
    function draftDb() {
      if (draftDbPromise) return draftDbPromise;
      draftDbPromise = new Promise((resolve, reject) => {
        try {
          if (typeof indexedDB === 'undefined') { reject(new Error('no indexedDB')); return; }
          const req = indexedDB.open(DRAFT_DB_NAME, 1);
          req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(DRAFT_DB_STORE)) db.createObjectStore(DRAFT_DB_STORE);
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        } catch (e) { reject(e); }
      });
      return draftDbPromise;
    }
    function idbGet(sessionId) {
      return draftDb().then((db) => new Promise((resolve, reject) => {
        const tx = db.transaction(DRAFT_DB_STORE, 'readonly');
        const g = tx.objectStore(DRAFT_DB_STORE).get(sessionId);
        g.onsuccess = () => resolve(g.result || null);
        g.onerror = () => reject(g.error);
      }));
    }
    function idbPut(sessionId, files) {
      return draftDb().then((db) => new Promise((resolve, reject) => {
        const tx = db.transaction(DRAFT_DB_STORE, 'readwrite');
        tx.objectStore(DRAFT_DB_STORE).put(files, sessionId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      }));
    }
    function idbDel(sessionId) {
      return draftDb().then((db) => new Promise((resolve, reject) => {
        const tx = db.transaction(DRAFT_DB_STORE, 'readwrite');
        tx.objectStore(DRAFT_DB_STORE).delete(sessionId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      }));
    }
    function getConversation(ctx) {
      return readService(ctx, 'conversation');
    }
    function filesOf(conv, ids) {
      const out = [];
      if (!conv || !conv.draftAttachments || !Array.isArray(ids)) return out;
      for (const id of ids) {
        const a = conv.draftAttachments.get(id);
        if (a && a.file) out.push(a.file);
      }
      return out;
    }
    // 宿主重启后：图片丢弃失效的 upload 记录（改走内联 base64），文件重新上传拿新 receipt。
    function repairRestartedDrafts(ctx, sessionId, ids) {
      const conv = getConversation(ctx);
      if (!conv || !Array.isArray(ids) || ids.length === 0) return;
      for (const id of ids) {
        try {
          const a = conv.draftAttachments && conv.draftAttachments.get(id);
          if (!a) continue;
          if (a.kind === 'image') {
            if (typeof conv.dropUpload === 'function') conv.dropUpload(id);
          } else if (typeof conv.rebindDraftFiles === 'function') {
            conv.rebindDraftFiles(sessionId, [id], true);
          }
        } catch (e) {
          console.warn(LOG, 'repair draft failed:', e?.message ?? e);
        }
      }
    }
    // 外层只做「有没有拿到标准注入」的判断，避免缺 prop 时抛错带崩整个输入区。
    function DraftAttachmentKeeper({ ctx, useInput, inputActions, sessionId, input: inputProp }) {
      if (typeof useInput !== 'function' || !inputActions || sessionId === undefined) return null;
      return h(DraftAttachmentKeeperInner, { ctx, useInput, inputActions, sessionId, inputProp });
    }
    function DraftAttachmentKeeperInner({ ctx, useInput, inputActions, sessionId, inputProp }) {
      const keep = usePref(PREF_KEYS.draftKeep, true);
      const repair = usePref(PREF_KEYS.draftRepair, true);
      const snap = useInput((s) => s) || inputProp || null;
      const ids = snap && Array.isArray(snap.attachmentIds) ? snap.attachmentIds : EMPTY_IDS;
      const idsKey = ids.join('|');
      const lastFilesRef = useRef(EMPTY_IDS);
      const keepRef = useRef(keep);
      keepRef.current = keep;
      const idsRef = useRef(ids);
      idsRef.current = ids;
      const readyRef = useRef(false);

      // 记录当前未发送的附件 File（卸载兜底 + 写库用）
      useEffect(() => {
        if (!keep) return;
        lastFilesRef.current = filesOf(getConversation(ctx), ids);
      }, [idsKey, keep]);

      // 挂载 / 切会话 / 刷新后：输入框暂无附件时，从内存暂存或 IndexedDB 恢复并重建。
      // uploadImages=false —— 图片发送时内联 base64，不需要 receipt。
      useEffect(() => {
        readyRef.current = false;
        if (!keep) { readyRef.current = true; return undefined; }
        let cancelled = false;
        (async () => {
          try {
            const curIds = idsRef.current;
            if (curIds && curIds.length) return;
            let files = draftFileVault.get(sessionId);
            if (!files || files.length === 0) {
              try { files = await idbGet(sessionId); } catch (e) { files = null; }
            }
            draftFileVault.delete(sessionId);
            if (cancelled || !files || files.length === 0) return;
            const conv = getConversation(ctx);
            if (!conv || typeof conv.createDrafts !== 'function') return;
            const descs = conv.createDrafts(sessionId, files, false) || [];
            const newIds = descs.map((d) => d && d.id).filter(Boolean);
            if (newIds.length) {
              lastFilesRef.current = files;
              inputActions.addAttachments(newIds);
            }
          } catch (e) {
            console.warn(LOG, 'restore draft files failed:', e?.message ?? e);
          } finally {
            if (!cancelled) readyRef.current = true;
          }
        })();
        return () => { cancelled = true; };
      }, [sessionId, keep]);

      // 附件变化时持久化到 IndexedDB（清空则删除记录），供刷新后恢复。
      useEffect(() => {
        if (!keep || !readyRef.current) return;
        const files = filesOf(getConversation(ctx), ids);
        (async () => {
          try {
            if (files.length) await idbPut(sessionId, files);
            else await idbDel(sessionId);
          } catch (e) {
            console.warn(LOG, 'persist draft files failed:', e?.message ?? e);
          }
        })();
      }, [idsKey, keep, sessionId]);

      // 卸载（切走会话）：把未发送的图片暂存下来，等切回重建。
      useEffect(() => () => {
        try {
          if (!keepRef.current) return;
          let files = lastFilesRef.current || [];
          if (files.length === 0) files = filesOf(getConversation(ctx), idsRef.current);
          if (files.length) draftFileVault.set(sessionId, files);
          else draftFileVault.delete(sessionId);
        } catch (e) {
          console.warn(LOG, 'stash image drafts failed:', e?.message ?? e);
        }
      }, [sessionId]);

      // 注册重绑定回调：宿主重启后由 watcher 调，把当前图片改回内联发送。
      useEffect(() => {
        if (!repair) return undefined;
        const fn = () => repairRestartedDrafts(ctx, sessionId, idsRef.current);
        keeperRebinders.add(fn);
        return () => { keeperRebinders.delete(fn); };
      }, [repair, sessionId]);

      return null;
    }
    // ============ 设置页：composer 开关（可独立安装时显示） ============
    function pageTitle() {
      return t('settings.sec.composer') + ' · ' + (t('settings.nav') || 'Cockpit');
    }
    function Switch({ checked, onChange, label, disabled }) {
      return h('button', {
        className: `${NS}-switch`, role: 'switch', 'aria-checked': checked, 'aria-label': label,
        disabled: disabled ? 'disabled' : undefined,
        onClick: () => { if (!disabled) onChange(!checked); },
      });
    }
    function ComposerToggleRow({ titleKey, descKey, prefKey, fallback }) {
      const val = usePref(prefKey, fallback);
      return h('div', { className: `${NS}-set-row` },
        h('div', { className: `${NS}-set-row-main` },
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          h('div', { className: `${NS}-set-row-desc` }, t(descKey)),
        ),
        h(Switch, { checked: !!val, onChange: (v) => writePref(prefKey, v), label: t(titleKey) }),
      );
    }
    // capsuleVariant 是枚举（mini/panel），不能用布尔 Switch 写 true，必须显式写字符串
    function CapsuleVariantRow() {
      const val = usePref(PREF_KEYS.capsuleVariant, 'mini');
      const pinned = val === 'panel';
      return h('div', { className: `${NS}-set-row` },
        h('div', { className: `${NS}-set-row-main` },
          h('div', { className: `${NS}-set-row-title` }, t('settings.capsuleAuto.title')),
          h('div', { className: `${NS}-set-row-desc` }, t('settings.capsuleAuto.desc')),
        ),
        h(Switch, {
          checked: pinned,
          onChange: (v) => writePref(PREF_KEYS.capsuleVariant, v ? 'panel' : 'mini'),
          label: t('settings.capsuleAuto.title'),
        }),
      );
    }
    function ComposerPage() {
      return h('div', { className: `${NS}-composer-page`, style: { padding: '16px 20px' } },
        h('div', { className: `${NS}-set-group-title`, style: { fontWeight: 600, marginBottom: 10 } }, pageTitle()),
        h(ComposerToggleRow, { titleKey: 'settings.capsuleToggle.title', descKey: 'settings.capsuleToggle.desc', prefKey: PREF_KEYS.capsuleEnabled, fallback: true }),
        h(CapsuleVariantRow),
        h(ComposerToggleRow, { titleKey: 'queueVault.settings.title', descKey: 'queueVault.settings.desc', prefKey: PREF_KEYS.queueVault, fallback: true }),
        h(ComposerToggleRow, { titleKey: 'settings.draftKeep.title', descKey: 'settings.draftKeep.desc', prefKey: PREF_KEYS.draftKeep, fallback: true }),
      );
    }

    // ============ 装配：DOM 同步 + 设置页 ============
    let syncStarted = false;
    function startComposerSyncs(ctx) {
      if (syncStarted) return;
      syncStarted = true;
      try { installStyles && installStyles(); } catch (e) { /* ignore */ }
      try { syncModelHide && syncModelHide(); } catch (e) { /* ignore */ }
      try { installQuestionCardTip && installQuestionCardTip(ctx); } catch (e) { console.warn(LOG, 'installQuestionCardTip failed', e); }
      // 图片草稿保留：conversation.input.dock 隐形观察者（照元包 features/40.js:236-254）
      try {
        const disposeDraftKeeper = ctx.slots.inject('conversation.input.dock', () =>
          ctx.slots.register(
            {
              name: 'conversation.input.dock',
              id: `${NS}-draft-keeper`,
              order: 11,
              label: 'Cockpit draft attachment keeper',
              inject: (sessionId) => ({ sessionId }),
            },
            (props) => h(DraftAttachmentKeeper, {
              ctx,
              sessionId: props && props.sessionId,
              useInput: props && props.useInput,
              inputActions: props && props.inputActions,
              input: props && props.input,
            }),
          ),
        );
        ctx.effect(() => disposeDraftKeeper, 'dsh-cockpit-composer: draft keeper slot');
      } catch (e) { console.warn(LOG, 'draft keeper slot failed', e); }
    }

    function register(ctx) {
      // 聚合包在场就让位（聚合包 features/40.js 已装配全部 composer）
      try {
        if (ctx && typeof ctx.get === 'function' && ctx.get('cockpitExtensions')) {
          console.info(LOG, '聚合包已提供 composer 装配，跳过独立注册');
          return;
        }
      } catch (e) { /* 独立安装，继续 */ }
      startComposerSyncs(ctx);
      // 设置页
      try {
        const dispose = ctx.slots.inject('settings.section', () =>
          ctx.slots.register(
            { name: 'settings.section', id: 'dsh-cockpit-composer', order: 164, label: () => pageTitle() },
            () => h(ComposerPage),
          ),
        );
        ctx.effect(() => dispose, 'dsh-cockpit-composer: settings slot');
      } catch (e) {
        console.warn(LOG, 'register settings.section failed:', e && e.message ? e.message : e);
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
          try { register(ctx); } catch (e) { console.warn(LOG, 'start failed:', e && e.message ? e.message : e); }
          return true;
        };
        if (!tryStart()) {
          let n = 0;
          const id = setInterval(() => { if (tryStart() || ++n > 60) clearInterval(id); }, 250);
          try { ctx.effect(() => () => clearInterval(id), 'dsh-cockpit-composer: wait core'); } catch (e) { /* ignore */ }
        }
      },
    };
  },
});
