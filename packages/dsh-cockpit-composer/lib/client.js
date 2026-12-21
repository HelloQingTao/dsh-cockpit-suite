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
    let installStyles = null, portal = null, readService = null, face = null, unwrapRemote = null;
    let Rows = null, Sections = null;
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
      unwrapRemote = core.unwrapRemote || unwrapRemote;
      Rows = core.Rows || Rows; Sections = core.Sections || Sections;
      if (_pendingSubs.length) {
        const list = _pendingSubs.splice(0);
        list.forEach((fn) => { try { subscribePref(fn); } catch (_) {} });
      }
      return true;
    };

    // 远端 face（含 reorderQueue/bootInfo 等 RPC）：core.face 是 getter，延迟到调用时读取，
    // 避免 bindCore 时 remote mount 尚未完成拿到 null；拿不到就走 canReorder=false 降级。
    function remoteFace() {
      try {
        const cc = window.__dshCockpitCore;
        return (cc && cc.face) || face || window.__dshCockpitCoreFace || null;
      } catch (_) { return null; }
    }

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
    // 运行中动效样式：根元素挂 data-dsk-spin，纯 CSS 据此切换 9 种外观（见 STYLE_TEXT 的 spin 段）。
    // 单一入口：所有插件自绘 spinner 都走 IconSpinner（唯一绘制点），宿主侧栏状态点靠同一属性 CSS 覆盖。
    const SPIN_STYLE_ATTR = 'data-dsk-spin';
    const SPIN_STYLE_KEYS = ['dual', 'ring', 'halo', 'orig', 'beads', 'gap', 'comet', 'breath', 'sweep', 'pulse'];
    const SPIN_STYLE_DEFAULT = 'dual';
    function currentSpinStyle() {
      const v = readPref(PREF_KEYS.spinStyle, SPIN_STYLE_DEFAULT);
      return SPIN_STYLE_KEYS.includes(v) ? v : SPIN_STYLE_DEFAULT;
    }
    function syncSpinStyle() {
      if (typeof document === 'undefined') return;
      try { document.documentElement.setAttribute(SPIN_STYLE_ATTR, currentSpinStyle()); } catch { /* ignore */ }
    }
    subPref(syncSpinStyle);
    // 激活页签样式（设置项 themeTabStyle）：根元素挂 data-dsk-tab，纯 CSS 切换 7 档外观
    // （玻璃凸起=默认，叠在基础 .is-active 规则上；其余档在 STYLE_TEXT 里覆盖同一套声明，设置页预览卡复用）。
    const TAB_STYLE_ATTR = 'data-dsk-tab';
    const TAB_STYLE_KEYS = ['glass', 'glass-thin', 'pill', 'underline', 'outline', 'solid', 'top'];
    const TAB_STYLE_DEFAULT = 'glass';
    function currentTabStyle() {
      const v = readPref(PREF_KEYS.themeTabStyle, TAB_STYLE_DEFAULT);
      return TAB_STYLE_KEYS.includes(v) ? v : TAB_STYLE_DEFAULT;
    }
    function syncTabStyle() {
      if (typeof document === 'undefined') return;
      try { document.documentElement.setAttribute(TAB_STYLE_ATTR, currentTabStyle()); } catch { /* ignore */ }
    }
    subPref(syncTabStyle);
    // ---------- 提问卡选项说明：悬浮显示完整文案（portal tip，不占原空间、不撑高行） ----------
    // 内置包 dsh-client-ui-user-questions 把选项说明渲染成 [data-option-description]，
    // CSS 默认 -webkit-line-clamp:2 截断；旧实现悬浮时放开 max-height 撑高 => 选项卡上下跳动。
    // 这里改用 portal 到 body 的 fixed tip：文案独立浮层、pointer-events:none，不动描述节点任何
    // 布局样式，所以既不占原空间、也不会撑高行 => 不跳动。文案取 textContent 全文，不加任何前缀。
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

      // 只给「真被截断」的描述显示 tip；未截断的短文案悬浮不弹，避免噪音。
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
        if (curAnchor === anchor && tipEl) return; // 已在该锚点上，别重复创建
        if (!isClipped(anchor)) { if (tipEl) hideTip(); return; }
        showTip(anchor);
      };
      const onOut = (ev) => {
        if (!tipEl || !curAnchor) return;
        const to = ev.relatedTarget;
        // 鼠标仍在同一描述节点内部，不关。
        if (to && typeof curAnchor.contains === 'function' && curAnchor.contains(to)) return;
        hideTip();
      };
      const onScroll = () => { if (tipEl) hideTip(); }; // 滚动/缩放时关闭，避免 fixed tip 与锚点脱节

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
      }, 'dsh-cockpit: question-card description tip');
    }
    // ---------- 3. 任务胶囊（conversation.session.header.utilities，session scope 自动注入 useProjection） ----------

    // 胶囊住在会话 header 的右对齐工具区（标题栏第二行右侧）；展开面板贴右缘落在
    // 正文右侧留白，空间够才自动展开，不够收成小胶囊 —— 不遮挡会话正文。
    const STATUS_LABEL_KEY = {
      completed: 'capsule.status.completed',
      in_progress: 'capsule.status.inProgress',
      pending: 'capsule.status.pending',
    };
    // 不遮挡的判据不是「窗口够宽」，而是宿主正文列右缘 → 胶囊锚点右缘的真实留白：
    // 留白放得下清单才自动展开，放不下就收成小胶囊。硬编码 760px / 1200px 会漏掉左侧栏，
    // 也算不准宿主可拖动的动态内容宽度（--dsh-chat-content-width），已弃用。
    const CAPSULE_PANEL_MIN = 200;
    const CAPSULE_PANEL_MAX = 320;
    const CAPSULE_PANEL_GUTTER = 16;
    // 宿主右侧宽度手柄 .wSkVaW_widthHandle[data-side=right] 的 left = 正文列右缘 + 24px
    const CAPSULE_HOST_HANDLE_INSET = 24;
    // 量「正文列右缘」：优先用宿主自己画出来的右侧宽度手柄（浏览器已算好真实像素，零假设），
    // 退回用宿主发布的列宽变量推居中列右缘；量不到返回 0 —— 宁可不自动展开，也不猜。
    function capsuleContentRight(contentEl) {
      if (!contentEl || typeof contentEl.getBoundingClientRect !== 'function') return 0;
      const handle = contentEl.querySelector('[data-width-handle="right"]');
      if (handle && typeof handle.getBoundingClientRect === 'function') {
        const left = handle.getBoundingClientRect().left;
        if (left > 0) return left - CAPSULE_HOST_HANDLE_INSET;
      }
      const box = contentEl.getBoundingClientRect();
      if (!(box.right > box.left)) return 0;
      const cs = typeof getComputedStyle === 'function' ? getComputedStyle(contentEl) : null;
      const column = cs ? parseFloat(cs.getPropertyValue('--dsh-conversation-column-width')) : NaN;
      const user = cs ? parseFloat(cs.getPropertyValue('--dsh-chat-user-width')) : NaN;
      const width = Number.isFinite(user) && user > 0
        ? user
        : Number.isFinite(column) && column > 0
          ? Math.max(680, Math.min(column * 0.64, 920))
          : 0;
      return width > 0 ? (box.left + box.right) / 2 + width / 2 : 0;
    }
    function Capsule({ useProjection, sessionId, inputActions }) {
      // 右键引用/划选引用要往本会话输入框插内容：stash session-scope 自动注入的 inputActions。
      useEffect(() => stashInputActions(sessionId, inputActions), [sessionId, inputActions]);
      const enabled = usePref(PREF_KEYS.capsuleEnabled, true);
      const todos = (typeof useProjection === 'function' ? useProjection('todos') : null) ?? [];
      // 展开态按会话隔离：每个 sessionId 一个 key，A 会话点开不会让 B 会话跟着开。
      // 用 usePref 订阅 key，切会话（key 变）会自动重读该会话自己的值，不残留也不串台。
      const variantKey = sessionId ? `${PREF_KEYS.capsuleVariant}.${sessionId}` : PREF_KEYS.capsuleVariant;
      // 折叠态：'panel'（点击固定展开）| 'mini'（收起）。默认 'mini' = 一进来就是小胶囊。
      // 旧会话里残留的 'auto' 值按「未固定」解释 → 收起，无需迁移。
      const variant = usePref(variantKey, 'mini');
      const pinned = variant === 'panel';
      const [hovered, setHovered] = useState(false);
      // 悬浮开合延时：从胶囊移到面板要跨 8px 缝隙，立即 onMouseLeave 会让面板「一碰就消失」。
      // 开：立即展开；关：延时 200ms，期间指针进入面板（onMouseEnter）则取消关闭。
      const hoverTimerRef = useRef(null);
      const openHover = useCallback(() => {
        if (hoverTimerRef.current) { clearTimeout(hoverTimerRef.current); hoverTimerRef.current = null; }
        setHovered(true);
      }, []);
      const closeHover = useCallback(() => {
        if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
        hoverTimerRef.current = setTimeout(() => {
          setHovered(false);
          hoverTimerRef.current = null;
        }, 200);
      }, []);
      useEffect(() => () => { if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current); }, []);
      // 自己 append 到 body 的容器（fixed 浮层）：只用于 portal
      const boxRef = useRef(null);
      const [box, setBox] = useState(null);
      // 面板 id 用 useId：多会话视图并存时不会撞重复 id，aria-controls 指向确定
      const panelId = `${NS}-panel-${useId()}`;
      // 取消自动展开：展开只有两个来源——悬浮临时展开 / 点击固定展开。默认收起。
      const expanded = pinned || hovered;
      // 收起统一入口：Esc 与点击都走这里，保证两种手势都能真的清掉自动展开态。
      const collapse = useCallback(() => {
        setHovered(false);
        writePref(variantKey, 'mini');
      }, [variantKey]);
      // Esc 收起：文档级监听（焦点不在胶囊上时也要能收）；输入区内的 Esc 不拦。
      // 胶囊本身被关掉时不挂监听，免得任意一次 Esc 都去改记忆。
      useEffect(() => {
        if (!enabled || !expanded) return undefined;
        const onKey = (e) => {
          if (e.key !== 'Escape') return;
          const el = e.target;
          if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
          collapse();
        };
        document.addEventListener('keydown', onKey, true);
        return () => {
          document.removeEventListener('keydown', onKey, true);
        };
      }, [enabled, expanded, collapse]);

      // 面板宽度改由 CSS 固定 320px + max-width 兜底（胶囊已是浮层，不再按正文留白 clamp）。

      // ---------- 浮在「右栏开关图标」正下方（右上角）----------
      // 不挂进标题栏：宿主标题栏是 containment 容器，且我们要「悬浮展开不挤压正文」，
      // 所以把胶囊作为 fixed 浮层放到 document.body，右缘对齐右栏开关图标、垂直留 GAP。
      const hostRef = useRef(null); // utilities 槽里的占位，仅用来定位所属 header
      const [placed, setPlaced] = useState(false);
      const CAPSULE_FLOAT_GAP = 18; // 收起胶囊离图标底部的间距（用户要求离顶部留点空）

      const positionBox = useCallback(() => {
        const boxEl = boxRef.current;
        if (!boxEl || typeof window === 'undefined') return;
        const header = hostRef.current?.closest('header[data-window-drag]')
          || document.querySelector('header[data-window-drag]');
        let rightPx = 12;
        let topPx = 72;
        let anchor = null;
        if (header) {
          anchor = [...header.querySelectorAll('button')]
            .find((b) => /right sidebar|右侧栏|右栏/i.test(b.getAttribute('aria-label') || ''))
            || header.querySelector('[data-sidebar-right-expand],[data-sidebar-right-collapse]');
        }
        const ar = anchor && typeof anchor.getBoundingClientRect === 'function'
          ? anchor.getBoundingClientRect() : null;
        if (ar && (ar.width > 0 || ar.height > 0)) {
          rightPx = Math.max(0, Math.round((window.innerWidth || 0) - ar.right));
          topPx = Math.round(ar.bottom + CAPSULE_FLOAT_GAP);
        } else if (header && typeof header.getBoundingClientRect === 'function') {
          // 找不到右栏按钮时的兜底：贴「本窗格 header」右缘、header 下方。
          // 必须用 header 自身右缘换算（window.innerWidth - hr.right），绝不能写死 rightPx=12——
          // 分屏 / 分叉出多个会话窗格时，写死 12 会把胶囊拽到整个窗口最右侧，错误地落进另一个窗格。
          const hr = header.getBoundingClientRect();
          rightPx = Math.max(0, Math.round((window.innerWidth || 0) - hr.right + 12));
          topPx = Math.round(hr.bottom + CAPSULE_FLOAT_GAP);
        }
        boxEl.style.position = 'fixed';
        boxEl.style.top = `${topPx}px`;
        boxEl.style.right = `${rightPx}px`;
        boxEl.style.left = 'auto';
        boxEl.style.bottom = 'auto';
        boxEl.style.margin = '0';
        // 与左侧栏同级（页面级层级），不再用 2147482000 这种极高值：
        // 全屏压暗的模态框（宿主 dialog / 遮罩 z≈200+）必须能像压住左侧栏一样压住胶囊，
        // 否则设置页打开时胶囊会孤零零浮在最上层（用户 2026-11-16 明确要求）。
        boxEl.style.zIndex = '10';
      }, []);

      // 每次渲染保证 box 已挂到 body 并重新定位（渲染不频繁，开销可忽略）
      useEffect(() => {
        if (!hostRef.current) return;
        if (!boxRef.current) {
          boxRef.current = document.createElement('div');
          boxRef.current.className = `${NS}-capsule-box`;
          boxRef.current.setAttribute('data-cockpit-float', '');
        }
        if (boxRef.current.parentElement !== document.body) document.body.appendChild(boxRef.current);
        positionBox();
        setBox((prev) => (prev === boxRef.current ? prev : boxRef.current));
        setPlaced(true);
        // 胶囊挂载/重挂后，把侧栏已算好的对比度极性镜像过来（壁纸/主题变化时 applySidebarContrast 也会再调）。
        try { mirrorContrastToCapsule(); } catch (e) { /* ignore */ }
      });

      // 尺寸/位置变化时重定位：窗口 resize、根元素与 header 尺寸变化（侧栏开合会改 header 宽度）、
      // header 自身属性变动（右栏按钮可能移出/替换）。事件驱动，不做 rAF 轮询。
      useEffect(() => {
        if (!placed) return undefined;
        const onSync = () => positionBox();
        if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('resize', onSync);
        let ro = null;
        const header = hostRef.current?.closest('header[data-window-drag]')
          || document.querySelector('header[data-window-drag]');
        if (typeof ResizeObserver !== 'undefined') {
          ro = new ResizeObserver(onSync);
          try { if (document.documentElement) ro.observe(document.documentElement); } catch (_) { /* 忽略 */ }
          try { if (header) ro.observe(header); } catch (_) { /* 忽略 */ }
        }
        let mo = null;
        if (header && typeof MutationObserver !== 'undefined') {
          mo = new MutationObserver(onSync);
          mo.observe(header, { childList: true, attributes: true, attributeFilter: ['class', 'style'] });
        }
        const t = setTimeout(onSync, 120); // 首帧布局未稳定时补一次
        return () => {
          if (typeof window !== 'undefined' && window.removeEventListener) window.removeEventListener('resize', onSync);
          if (ro) ro.disconnect();
          if (mo) mo.disconnect();
          clearTimeout(t);
        };
      }, [placed, positionBox]);

      // 卸载时清掉我们 append 到 body 的容器
      useEffect(
        () => () => {
          if (boxRef.current) {
            boxRef.current.remove();
            boxRef.current = null;
          }
        },
        [],
      );

      // 空态整壳消失（官方 TodoPanel 同款语义：没有活内容就不占位）
      if (!enabled || todos.length === 0) return null;
      const total = todos.length;
      const done = todos.filter((x) => x.status === 'completed').length;
      const active = todos.find((x) => x.status === 'in_progress');
      const allDone = done === total;
      const togglePin = () => {
        // 点图标 = 在「固定展开」与「收起」间切换。悬浮时 pinned 仍为 false，
        // 所以第一次点击先「固定」（否则鼠标还悬着，一点就收，永远固定不上）。
        if (pinned) { collapse(); return; }
        writePref(variantKey, 'panel');
      };
      const count = h('span', { className: `${NS}-capsule-count` }, `${done}/${total}`);
      const StateIcon = active ? IconSpinner : allDone ? IconCheckCircle : IconListChecks;
      const capsule = h(
        'div',
        {
          className: `${NS}-capsule-anchor`,
          'data-expanded': expanded ? 'true' : undefined,
          onMouseEnter: openHover,
          onMouseLeave: closeHover,
        },
        h(
          'div',
          { className: `${NS}-capsule` },
          h(
            'button',
            {
              type: 'button',
              className: `${NS}-capsule-mini`,
              'data-state': active ? 'active' : allDone ? 'done' : 'idle',
              onClick: togglePin,
              'aria-expanded': expanded,
              'aria-controls': expanded ? panelId : undefined,
            },
            h(
              'span',
              { className: `${NS}-capsule-glyph` },
              h(StateIcon, {
                className: active ? `${NS}-capsule-spinner` : undefined,
                'data-glyph': 'state',
              }),
              h(IconMaximize, { 'data-glyph': 'expand' }),
            ),
            h(
              'span',
              { className: `${NS}-capsule-mini-text` },
              active ? active.content : allDone ? t('capsule.allDone') : t('capsule.noActive'),
            ),
            count,
          ),
        ),
        expanded
          ? h(
              'div',
              {
                id: panelId,
                className: `${NS}-capsule-panel`,
                role: 'group',
                'aria-label': t('capsule.title'),
                onMouseEnter: openHover,
                onMouseLeave: closeHover,
              },
              h(
                'div',
                { className: `${NS}-capsule-head` },
                h(IconListChecks, { className: `${NS}-capsule-head-icon` }),
                h('span', { className: `${NS}-capsule-head-title` }, t('capsule.title')),
                count,
              ),
              h(
                'ul',
                { className: `${NS}-capsule-list`, role: 'list' },
                todos.map((item, index) => {
                  const ItemIcon =
                    item.status === 'completed'
                      ? IconCheckCircle
                      : item.status === 'in_progress'
                        ? IconSpinner
                        : IconCircle;
                  return h(
                    'li',
                    {
                      key: `${item.content}#${index}`,
                      className: `${NS}-capsule-item`,
                      'data-status': item.status,
                    },
                    // listitem 的可访问名在 ARIA 里被禁止用 aria-label，改为视觉隐藏的状态文本
                    h(
                      'span',
                      { className: `${NS}-sr-only` },
                      t(STATUS_LABEL_KEY[item.status] ?? 'capsule.status.pending'),
                    ),
                    h(ItemIcon, {
                      size: 14,
                      className:
                        item.status === 'in_progress'
                          ? `${NS}-capsule-item-icon ${NS}-capsule-spinner`
                          : `${NS}-capsule-item-icon`,
                    }),
                    h('span', { className: `${NS}-capsule-item-text` }, item.content),
                  );
                }),
              ),
            )
          : null,
      );
      // 落位：第二行存在 → portal 过去；否则留在第一行（宿主只挂了一个 View 时）
      if (placed && box) {
        return h(
          'span',
          { ref: hostRef, className: `${NS}-capsule-anchor-host` },
          portal(capsule, box),
        );
      }
      return h(
        'span',
        { ref: hostRef, className: placed ? `${NS}-capsule-inline` : `${NS}-capsule-anchor-host` },
        capsule,
      );
    }
    // ---------- 3c. 队列保险箱（conversation.input.dock，按 sessionId 隔离） ----------

    // 排队消息（含图片 attachment 引用）本来就随 agent/inbox/spliced 落进会话日志，
    // 图片字节也按 sha256 存在 $DSH_HOME/attachments/v1/objects/；重启后「队列全没了」
    // 多数是 cold session 的 inbox 投影没加载、QueueDock 不渲染，而不是数据被删。
    // 方案 A'（用户 2026-11-10 拍板）：把投影队列镜像到 localStorage，重启后提醒条
    // 直接把「投影里看不到的那些」经 session.prompt(content,'queue') 真放回队列，
    // 图片走 session.readAttachment 读回字节转 base64 一并提交，官方 QueueDock 随即显示。
    // 保险：点击时先 refreshProjections 再核对一次投影，服务端队列若还在就只恢复显示、
    // 绝不重放；成功后把已放回条目从快照移除（重放会生成新 attachmentId，内容指纹
    // 对不上会误报）。会话隔离：快照 key 拼 sessionId，切会话重读，绝不共用全局 key。
    // 图片引用必须存完整 ImageAttachmentRef（bytes/width/height 必填），否则
    // session/attachment 校验不过读不回字节；旧快照缺字段时降级为只放回文本。
    const QUEUE_VAULT_VERSION = 1;
    function queueVaultKey(sessionId) {
      return `${PREF_KEYS.queueVault}.${sessionId}`;
    }
    /** projection 的一条排队消息 → 可 JSON 化的最小快照（只存引用，不存图片字节）。 */
    function vaultItemOf(row, index) {
      if (!row || typeof row !== 'object') return null;
      const content = Array.isArray(row.content) ? row.content : [];
      const texts = [];
      const images = [];
      for (const part of content) {
        if (!part || typeof part !== 'object') continue;
        if (part.type === 'text' && typeof part.text === 'string') {
          texts.push(part.text);
        } else if (part.type === 'image') {
          const a = part.attachment ?? part;
          if (a && typeof a.attachmentId === 'string') {
            // 存完整的 ImageAttachmentRef：session/attachment 要校验 bytes/width/height，
            // 少一个字段读图就会被判 ATTACHMENT_CORRUPT（dsh-attachment-local readImageFile）。
            // projection 里 part.attachment 本来就是完整引用，原样留着即可。
            images.push({
              attachmentId: a.attachmentId,
              mediaType: QV_IMAGE_TYPES.has(a.mediaType) ? a.mediaType : 'image/png',
              bytes: Number(a.bytes) || 0,
              width: Number(a.width) || 0,
              height: Number(a.height) || 0,
              ...(a.name ? { name: a.name } : {}),
              ...(a.originalDimensions ? { originalDimensions: a.originalDimensions } : {}),
            });
          }
        }
      }
      const text = texts.join('\n');
      const id = typeof row.id === 'string' && row.id ? row.id : `idx-${index}-${text.slice(0, 24)}`;
      const source = row.source && typeof row.source === 'object' ? row.source : null;
      return {
        id,
        rpcId: typeof row.rpcId === 'string'
          ? row.rpcId
          : (source && typeof source.rpcId === 'string' ? source.rpcId : null),
        text,
        images,
      };
    }
    function readVault(sessionId) {
      if (!sessionId) return null;
      try {
        const key = queueVaultKey(sessionId);
        // 先读本机缓存（按 profile 命名空间）；没有再回退到 profile 权威镜像 hostRawState。
        // 回退保证「localStorage 换命名空间/换设备/首次同步前」时，队列保险箱里的排队消息不丢失。
        let raw = lsGetItem(key);
        if (!raw) raw = hostRawState.get(key) ?? null;
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || parsed.v !== QUEUE_VAULT_VERSION || !Array.isArray(parsed.items)) return null;
        return parsed;
      } catch {
        return null;
      }
    }
    function writeVault(sessionId, vault) {
      if (!sessionId) return;
      const key = queueVaultKey(sessionId);
      let raw = null;
      if (vault && Array.isArray(vault.items) && vault.items.length > 0) {
        try { raw = JSON.stringify(vault); } catch { raw = null; }
      }
      try {
        if (raw === null) lsRemoveItem(key);
        else lsSetItem(key, raw);
      } catch {
        // 隐私模式 / 配额满：写不进本地也不致命，下面仍会同步到 profile
      }
      // 关键：同步回写 profile（host state.json）。宿主每次加载都会把 state.json
      // 里的快照整体回填到 localStorage（startStateSync），如果这里只写 localStorage
      // 不回写 host，重启后 host 里的旧快照就会把「已删除」的条目又覆盖回来（复活 bug）。
      if (raw === null) {
        hostRawState.delete(key);
        queueStatePatch(key, null); // null → 宿主删掉该键
      } else {
        hostRawState.set(key, raw);
        queueStatePatch(key, raw);
      }
    }
    /** Uint8Array → base64，分块避免 String.fromCharCode 参数过多爆栈（照抄宿主 bytesToBase64）。 */
    function bytesToBase64(data) {
      let binary = '';
      const chunk = 32768;
      for (let offset = 0; offset < data.length; offset += chunk) {
        binary += String.fromCharCode(...data.subarray(offset, offset + chunk));
      }
      return btoa(binary);
    }
    const QV_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
    /** 快照条目 → session/prompt 的 content：文本 + 读回字节的图片。 */
    async function queueContentOf(item, readImage) {
      const content = [];
      if (item.text && item.text.trim()) content.push({ type: 'text', text: item.text });
      for (const a of item.images || []) {
        if (typeof readImage !== 'function') continue;
        const mediaType = QV_IMAGE_TYPES.has(a.mediaType) ? a.mediaType : 'image/png';
        // session/attachment 的 schema 要求完整引用（bytes/width/height 必填）
        const ref = {
          attachmentId: a.attachmentId,
          mediaType,
          bytes: Number(a.bytes) || 0,
          width: Number(a.width) || 0,
          height: Number(a.height) || 0,
          ...(a.name ? { name: a.name } : {}),
          ...(a.originalDimensions ? { originalDimensions: a.originalDimensions } : {}),
        };
        // 旧快照只存了 attachmentId/mediaType/name，读不回字节就只放回文本，
        // 别让一张图把整批消息卡死
        if (!ref.bytes || !ref.width || !ref.height) continue;
        try {
          const result = await readImage(ref);
          if (!result || !result.ok || !result.value || !result.value.data) continue;
          content.push({
            type: 'image',
            mediaType,
            data: bytesToBase64(result.value.data),
            ...(ref.name ? { name: ref.name } : {}),
          });
        } catch (_) {
          // 单张图读不回不影响其余消息
        }
      }
      if (!content.length) content.push({ type: 'text', text: item.text || '(image)' });
      return content;
    }
    function queueFingerprint(item) {
      return `${item.text}::${(item.images || []).map((a) => a.attachmentId).join(',')}`;
    }
    /** ContentBlock[] → 纯文本（只取 text 块，图片等其余块忽略），用于与已发送历史比对。 */
    function qvContentText(content) {
      if (typeof content === 'string') return content;
      if (!Array.isArray(content)) return '';
      let out = '';
      for (const b of content) {
        if (!b) continue;
        if (typeof b === 'string') { out += b; continue; }
        if (b.type === 'text' && typeof b.text === 'string') out += b.text;
      }
      return out;
    }
    /** 当前投影里已存在的 id / rpcId / 内容指纹，用来判断快照里哪些真的丢了。 */
    function liveIndex(rows) {
      const ids = new Set();
      const keys = new Set();
      for (const row of rows) {
        if (row && typeof row.id === 'string') ids.add(row.id);
        const topRpc = row && typeof row.rpcId === 'string' ? row.rpcId : null;
        if (topRpc) ids.add(topRpc);
        const srcRpc = row && row.source && typeof row.source.rpcId === 'string' ? row.source.rpcId : null;
        if (srcRpc) ids.add(srcRpc);
        const live = vaultItemOf(row, 0);
        if (live) keys.add(queueFingerprint(live));
      }
      return { ids, keys };
    }
    // id / rpcId / 内容指纹三选一命中就认为「这条已经在队列里了」，
    // 避免 Host 重启后重新生成 id 造成误报
    function missingItems(items, rows) {
      const { ids, keys } = liveIndex(rows);
      return items.filter((it) =>
        !ids.has(it.id)
        && !(it.rpcId && ids.has(it.rpcId))
        && !keys.has(queueFingerprint(it)));
    }
    /** 快照条目是否在本轮投影里出现过（出现过 = 已被消费/手动删除，可安全移除）。 */
    function seenHasItem(seen, it) {
      if (!it || typeof it !== 'object') return false;
      if (it.id && seen.ids.has(it.id)) return true;
      if (it.rpcId && seen.ids.has(it.rpcId)) return true;
      return seen.keys.has(queueFingerprint(it));
    }
    /** 读当前落盘快照条目（写回逻辑里不能用闭包 state，可能滞后一拍）。 */
    function readVaultItems(sessionId) {
      const prev = readVault(sessionId);
      return prev && Array.isArray(prev.items) ? prev.items.filter(Boolean) : [];
    }
    // 清单里的图片缩略图：只有在用户展开清单时才按需读回字节（session.readAttachment），
    // 转成 data URL 缓存一份，避免反复读盘；读不回字节（旧快照/附件已被清理）显示失效占位。
    const qvImageCache = new Map();
    function qvImageRef(a) {
      const mediaType = QV_IMAGE_TYPES.has(a.mediaType) ? a.mediaType : 'image/png';
      return {
        attachmentId: a.attachmentId,
        mediaType,
        bytes: Number(a.bytes) || 0,
        width: Number(a.width) || 0,
        height: Number(a.height) || 0,
        ...(a.name ? { name: a.name } : {}),
        ...(a.originalDimensions ? { originalDimensions: a.originalDimensions } : {}),
      };
    }
    function QvThumb({ image, readImage, onPreview }) {
      const key = image && image.attachmentId ? image.attachmentId : '';
      const cached = key ? qvImageCache.get(key) : null;
      const [src, setSrc] = useState(() => (cached && cached.url) || null);
      const [failed, setFailed] = useState(() => !!(cached && cached.failed));
      useEffect(() => {
        if (!key || src || failed) return undefined;
        const hit = qvImageCache.get(key);
        if (hit) {
          if (hit.url) setSrc(hit.url);
          else setFailed(true);
          return undefined;
        }
        let alive = true;
        (async () => {
          let url = null;
          try {
            const ref = qvImageRef(image);
            if (ref.bytes && ref.width && ref.height && typeof readImage === 'function') {
              const res = await readImage(ref);
              const data = res && res.ok && res.value && res.value.data;
              if (data && data.length) url = `data:${ref.mediaType};base64,${bytesToBase64(data)}`;
            }
          } catch (_) { url = null; }
          if (!alive) return;
          if (url) {
            if (qvImageCache.size > 80) qvImageCache.clear();
            qvImageCache.set(key, { url });
            setSrc(url);
          } else {
            qvImageCache.set(key, { failed: true });
            setFailed(true);
          }
        })();
        return () => { alive = false; };
      }, [key]);

      if (src) {
        return h('button', {
          type: 'button',
          className: `${NS}-qv-thumb`,
          'data-state': 'ready',
          title: t('queueVault.panel.preview'),
          'aria-label': t('queueVault.panel.preview'),
          onClick: () => { if (typeof onPreview === 'function') onPreview(src); },
        }, h('img', { src, alt: (image && image.name) || '', loading: 'lazy' }));
      }
      if (failed) {
        return h('span', {
          className: `${NS}-qv-thumb`,
          'data-state': 'failed',
          title: t('queueVault.panel.imageFailed'),
          'aria-label': t('queueVault.panel.imageFailed'),
        }, h('svg', { className: `${NS}-qv-thumb-x`, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true' },
          h('rect', { x: 3.5, y: 5.5, width: 17, height: 13, rx: 2, stroke: 'currentColor', strokeWidth: 1.4 }),
          h('path', { d: 'M4 17.2 9 12l3.2 3.2M14.5 9.2h.01', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }),
          h('path', { d: 'm5 19.5 14-15', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' })));
      }
      return h('span', { className: `${NS}-qv-thumb`, 'data-state': 'loading', 'aria-hidden': 'true' });
    }
    /** 清单里的一条：序号 + 完整文本（长文折叠/展开）+ 图片缩略图 + 单条「放回」。 */
    // 图标按钮的悬浮标签：自绘 tooltip 挂 body（原生 title 要等 1~2 秒，且会被浮层裁切）
    let qvBtnTipEl = null;
    const hideQvBtnTip = () => { if (qvBtnTipEl && qvBtnTipEl.parentNode) qvBtnTipEl.parentNode.removeChild(qvBtnTipEl); qvBtnTipEl = null; };
    const showQvBtnTip = (anchorEl, text) => {
      if (typeof document === 'undefined' || !anchorEl || !text) return;
      hideQvBtnTip();
      const el = document.createElement('div');
      el.className = `${NS}-qv-tip`;
      el.setAttribute('role', 'tooltip');
      el.textContent = text;
      document.body.appendChild(el);
      try {
        const r = anchorEl.getBoundingClientRect();
        const w = el.offsetWidth;
        const hgt = el.offsetHeight;
        const maxLeft = (window.innerWidth || 1024) - w - 8;
        const left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, maxLeft));
        let top = r.top - hgt - 6;
        if (top < 8) top = r.bottom + 6;
        el.style.left = `${left}px`;
        el.style.top = `${top}px`;
      } catch (_) { /* 定位失败也照样显示 */ }
      qvBtnTipEl = el;
    };
    const qvIcon = (kind) => (kind === 'restore'
      ? h('svg', { className: `${NS}-qv-icon`, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
        h('path', { d: 'M6.4 3.2 3.1 6.5l3.3 3.3', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }),
        h('path', { d: 'M3.1 6.5h6.2a3.4 3.4 0 0 1 3.4 3.4v1.3', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }))
      : h('svg', { className: `${NS}-qv-icon`, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
        h('path', { d: 'M2.8 4.4h10.4', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' }),
        h('path', { d: 'M6.3 4.4V3.2h3.4v1.2', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }),
        h('path', { d: 'M4.3 4.4l.6 8a1 1 0 0 0 1 .9h4.2a1 1 0 0 0 1-.9l.6-8', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }),
        h('path', { d: 'M6.7 7.3v3.1M9.3 7.3v3.1', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round' })));
    const qvChevron = (up) => h('svg', { className: `${NS}-qv-icon`, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
      h('path', { d: up ? 'M4.2 9.8 8 6l3.8 3.8' : 'M4.2 6.2 8 10l3.8-3.8', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', strokeLinejoin: 'round' }));
    /** 找到提醒条对应的输入框卡片：并排多会话时按「水平中心落在卡片内 + 上下距离最近」就近匹配，
     *  列表浮层据此贴近该输入框上边缘（而不是贴提醒条本身）。 */
    function qvComposerCardFor(chipRect) {
      if (typeof document === 'undefined') return null;
      let cards = [];
      try { cards = Array.from(document.querySelectorAll('[data-composer-card]')); } catch (_) { return null; }
      if (!cards.length) return null;
      const cx = chipRect.left + chipRect.width / 2;
      let best = null;
      let bestScore = Infinity;
      for (const c of cards) {
        const cr = c.getBoundingClientRect();
        if (!cr.width || !cr.height) continue;
        const spans = cx >= cr.left - 2 && cx <= cr.right + 2;
        const score = Math.abs(cr.top - chipRect.bottom) + (spans ? 0 : 2000);
        if (score < bestScore) { bestScore = score; best = c; }
      }
      return best;
    }
    function QueueVaultItem({ item, index, readImage, expanded, onToggle, onRestore, onRemove, removeArmed, onPreview, busy, disabled }) {
      const text = item && typeof item.text === 'string' ? item.text : '';
      const images = item && Array.isArray(item.images) ? item.images : [];
      const long = text.length > 60 || (text.match(/\n/g) || []).length >= 1;
      const restoreLabel = busy ? t('queueVault.restoring') : t('queueVault.panel.restore');
      const removeLabel = removeArmed ? t('queueVault.panel.removeConfirm') : t('queueVault.panel.remove');
      const moreLabel = t(expanded ? 'queueVault.panel.less' : 'queueVault.panel.more');
      const iconBtn = (kind, label, handlers) => h('button', Object.assign({
        type: 'button',
        className: `${NS}-qv-icon-btn`,
        disabled,
        'aria-label': label,
        onMouseEnter: (e) => showQvBtnTip(e.currentTarget, label),
        onMouseLeave: hideQvBtnTip,
        onFocus: (e) => showQvBtnTip(e.currentTarget, label),
        onBlur: hideQvBtnTip,
      }, handlers), qvIcon(kind));
      return h('div', {
        className: `${NS}-qv-item`,
        'data-busy': busy ? '1' : '0',
        'data-expanded': expanded ? '1' : '0',
      },
        h('div', { className: `${NS}-qv-item-head` },
          h('span', { className: `${NS}-qv-item-idx` }, String(index + 1)),
          images.length
            ? h('span', { className: `${NS}-qv-thumb-wrap` },
              h(QvThumb, { image: images[0], readImage, onPreview }),
              images.length > 1
                ? h('span', { className: `${NS}-qv-thumb-count` }, String(images.length))
                : null)
            : null,
          h('div', { className: `${NS}-qv-item-body` },
            h('div', {
              className: `${NS}-qv-item-text`,
              'data-clamped': !expanded && long ? '1' : '0',
            }, text || ''),
          ),
          long
            ? h('button', {
              type: 'button',
              className: `${NS}-qv-item-more`,
              'aria-label': moreLabel,
              'aria-expanded': expanded ? 'true' : 'false',
              onMouseEnter: (e) => showQvBtnTip(e.currentTarget, moreLabel),
              onMouseLeave: hideQvBtnTip,
              onClick: onToggle,
            }, qvChevron(expanded))
            : null,
          h('div', { className: `${NS}-qv-item-actions` },
            iconBtn('restore', restoreLabel, { 'data-variant': 'restore', 'data-busy': busy ? '1' : undefined, onClick: onRestore }),
            iconBtn('remove', removeLabel, {
              'data-variant': 'danger',
              'data-armed': removeArmed ? '1' : undefined,
              onClick: (e) => {
                onRemove();
                // 第一次点只是「待确认」：顺手把「确认删除」提示弹出来，用户才知道要再点一次
                if (!removeArmed) showQvBtnTip(e.currentTarget, t('queueVault.panel.removeConfirm'));
              },
            }),
          ),
        ),
        expanded && images.length > 1
          ? h('div', { className: `${NS}-qv-item-imgs` },
            images.slice(1).map((a, i) => h(QvThumb, {
              key: (a && a.attachmentId) || `img-${i + 1}`,
              image: a,
              readImage,
              onPreview,
            })))
          : null,
      );
    }
    function QueueVault({ useProjection, sessionId, submitQueue, readImage, refreshProjections, reorderQueue, canReorder, sessionService, sourceFace, readTranscript, getConversation, getInputActions }) {
      const enabled = usePref(PREF_KEYS.queueVault, true);
      const inbox = typeof useProjection === 'function' ? useProjection('inbox') : null;
      const rows = inbox && Array.isArray(inbox['next-turn']) ? inbox['next-turn'] : [];
      const [vault, setVault] = useState(() => readVault(sessionId));
      // 琥珀提醒必须连续稳定 600ms 才亮：删除/消费时投影先变、快照 250ms 后才跟上，
      // 中间 pending 会短暂 >0，不能让它闪出一块白底黄字。
      const [alertVisible, setAlertVisible] = useState(false);
      const [busy, setBusy] = useState(false);
      const [error, setError] = useState(false);
      // 队列为空时的二次确认：放回后第一条会立即开跑，先让用户点头。
      // null / {kind:'all'} / {kind:'one', id}
      const [confirmAction, setConfirmAction] = useState(null);
      // 清单浮层：chip 点开才渲染，贴在提醒条上方（portal 到 body，避免被输入区裁切）
      const [panelOpen, setPanelOpen] = useState(false);
      const [panelStyle, setPanelStyle] = useState(null);
      // 长文本逐条展开（存 id，列表变动后不串行）
      const [expanded, setExpanded] = useState(() => new Set());
      // 单条放回时正在放的那条（用于按钮转圈），全部放回时为 '__all__'
      const [busyId, setBusyId] = useState(null);
      // 图片大图预览（data URL）
      const [preview, setPreview] = useState(null);
      // 单条删除的两段式确认（存待确认的 item.id，2.6s 后自动复原）
      const [removeArm, setRemoveArm] = useState(null);
      const chipRef = useRef(null);
      const panelRef = useRef(null);
      // 本组件生命周期内是否见过非空投影：用来区分「本地把队列消费完了」和
      // 「重启后 cold session 投影还没加载」——后者绝不能把保险箱清空。
      const sawRows = useRef(false);
      // 本轮见过的每条 live 消息（id/rpcId/指纹）：区分「曾出现、后被消费/手动删除」
      // 和「重启丢失、从未出现」。只有前者才允许离开快照；后者必须一直保留，
      // 直到用户点忽略（×）或放回成功——发新消息入队绝不能把丢失条目冲掉。
      const seenRef = useRef({ ids: new Set(), keys: new Set() });
      const lastWrite = useRef('');
      // 放回流程里要读「最新」投影，不能闭包捕获渲染时的旧 rows
      const rowsRef = useRef(rows);
      rowsRef.current = rows;
      const busyRef = useRef(false);
      // 分叉用到的能力/最新值：走 ref 取，effect 里永远拿到最新，不受闭包滞后影响
      const sessionServiceRef = useRef(sessionService);
      sessionServiceRef.current = sessionService;
      const readImageRef = useRef(readImage);
      readImageRef.current = readImage;
      const sourceFaceRef = useRef(sourceFace);
      sourceFaceRef.current = sourceFace;
      const reorderQueueRef = useRef(reorderQueue);
      reorderQueueRef.current = reorderQueue;

      // 轻提示挂 body，2.6s 自动消失；用于分叉失败/已消费等一次性反馈（成功不打扰）
      const flashTip = (anchor, text, tone) => {
        if (typeof document === 'undefined' || !anchor) return;
        const el = document.createElement('div');
        el.className = `${NS}-qv-flash`;
        if (tone) el.setAttribute('data-tone', tone);
        el.textContent = text;
        document.body.appendChild(el);
        try {
          const r = anchor.getBoundingClientRect();
          const w = el.offsetWidth;
          const hgt = el.offsetHeight;
          const maxLeft = (window.innerWidth || 1024) - w - 8;
          const left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, maxLeft));
          let top = r.top - hgt - 8;
          if (top < 8) top = r.bottom + 8;
          el.style.left = `${left}px`;
          el.style.top = `${top}px`;
        } catch (_) { /* 定位失败也不影响提示出现 */ }
        setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 2600);
      };

      // 当前会话这一轮是否正在跑（读宿主快照）。提前定义，供 stop 触发/立即运行/放回按钮复用。
      const isRunningNow = () => {
        try {
          const svc = sessionService && sessionService();
          const binding = svc && typeof svc.binding === 'function' ? svc.binding(sessionId) : null;
          const snap = binding && binding.session && typeof binding.session.getSnapshot === 'function'
            ? binding.session.getSnapshot()
            : null;
          return !!(snap && snap.running);
        } catch (_) { return false; }
      };

      // ---- 会话队列：取回重编辑 / 立即运行 / 停止后自动发第一条（A/B/C）----
      const pullBackOn = usePref(PREF_KEYS.queuePullBack, true);
      const runNowOn = usePref(PREF_KEYS.queueRunNow, true);
      const autoSendOnStop = usePref(PREF_KEYS.queueAutoSendOnStop, true);
      const submitQueueRef = useRef(submitQueue);
      submitQueueRef.current = submitQueue;
      const getConversationRef = useRef(getConversation);
      getConversationRef.current = getConversation;
      const getInputActionsRef = useRef(getInputActions);
      getInputActionsRef.current = getInputActions;
      const prevRunningRef = useRef(false);
      const autoStopTimerRef = useRef(0);

      const insertTextFallback = (text) => {
        if (!text || typeof document === 'undefined') return false;
        try {
          const el = document.querySelector('[contenteditable="true"]');
          if (!el) return false;
          try { el.focus(); } catch (_) {}
          try { if (document.execCommand('insertText', false, text)) return true; } catch (_) {}
          el.textContent = `${el.textContent || ''}${text}`;
          el.dispatchEvent(new InputEvent('input', { bubbles: true }));
          return true;
        } catch (_) { return false; }
      };

      const freshRowsNow = () => {
        const svc = typeof sessionServiceRef.current === 'function' ? sessionServiceRef.current() : null;
        const binding = svc && typeof svc.binding === 'function' ? svc.binding(sessionId) : null;
        const s = binding && binding.session;
        try {
          const p = s && s.projections;
          const faceProj = p && typeof p.faceOf === 'function' ? p.faceOf('inbox') : null;
          const snap = faceProj && typeof faceProj.getSnapshot === 'function' ? faceProj.getSnapshot() : null;
          if (snap && Array.isArray(snap['next-turn'])) return snap['next-turn'];
        } catch (_) {}
        return null;
      };

      // 读出指定下标的消息内容（先读、再删、再按序重发）——删会 retire 附件，必须前后有序
      const performResume = async (indices, rowsSnapshot) => {
        const base = Array.isArray(rowsSnapshot) ? rowsSnapshot : (freshRowsNow() || rowsRef.current || []);
        if (!base.length) return { ok: false, reason: 'empty' };
        const order = Array.from(new Set((indices || []).filter((i) => Number.isInteger(i) && i >= 0 && i < base.length)));
        if (!order.length) return { ok: false, reason: 'empty' };
        const contents = [];
        for (const i of order) {
          try { contents.push({ content: await queueContentOf(vaultItemOf(base[i], i), readImageRef.current) }); }
          catch (_) { contents.push({ content: null }); }
        }
        const src = typeof sourceFaceRef.current === 'function' ? sourceFaceRef.current() : null;
        if (src && typeof src.updateQueue === 'function') {
          for (const row of base) {
            if (!row || !row.id) continue;
            try { await src.updateQueue(row.id, { kind: 'remove' }); } catch (_) {}
          }
        }
        let sent = 0;
        let failed = 0;
        for (const c of contents) {
          if (!c.content || !c.content.length) { failed += 1; continue; }
          try {
            const res = await submitQueueRef.current(c.content, 'queue');
            if (res && res.ok === false) throw new Error('rejected');
            sent += 1;
          } catch (_) { failed += 1; }
        }
        return { ok: sent > 0, sent, failed };
      };

      const autoResumeIfStopped = () => {
        if (!autoSendOnStop) return;
        if (isRunningNow()) return;
        clearTimeout(autoStopTimerRef.current);
        autoStopTimerRef.current = setTimeout(async () => {
          try {
            if (isRunningNow()) return;
            const rowsNow = freshRowsNow() || rowsRef.current || [];
            if (!rowsNow.length) return;
            await performResume(rowsNow.map((_, i) => i), rowsNow);
          } catch (_) {}
        }, 500);
      };
      const autoResumeRef = useRef(autoResumeIfStopped);
      autoResumeRef.current = autoResumeIfStopped;

      const pullIntoComposer = async (item) => {
        const conv = typeof getConversationRef.current === 'function' ? getConversationRef.current() : null;
        const actions = typeof getInputActionsRef.current === 'function' ? getInputActionsRef.current() : null;
        const content = await queueContentOf(item, readImageRef.current);
        const text = (item && item.text ? item.text : '').trim();
        const files = [];
        for (const blk of content) {
          if (!blk || blk.type !== 'image' || !blk.data) continue;
          try {
            const bin = atob(blk.data);
            const bytes = new Uint8Array(bin.length);
            for (let k = 0; k < bin.length; k += 1) bytes[k] = bin.charCodeAt(k);
            files.push(new File([bytes], blk.name || `image-${files.length + 1}.png`, { type: blk.mediaType || 'image/png' }));
          } catch (_) {}
        }
        let added = 0;
        if (files.length && conv && typeof conv.createDrafts === 'function' && actions && typeof actions.addAttachments === 'function') {
          try {
            const descs = conv.createDrafts(sessionId, files, false) || [];
            const ids = descs.map((d) => d && d.id).filter(Boolean);
            if (ids.length) { actions.addAttachments(ids); added = ids.length; }
          } catch (_) {}
        }
        if (text) {
          let ok = false;
          if (actions && typeof actions.insertText === 'function') {
            try {
              const span = typeof actions.captureInsertion === 'function' ? actions.captureInsertion() : undefined;
              actions.insertText(text, span);
              ok = true;
            } catch (_) { ok = false; }
          }
          if (!ok) insertTextFallback(text);
        }
        return { hadText: !!text, images: added };
      };

      // 跟踪本会话运行状态：只在 true→false（真正停止）时触发「停止后自动发第一条」
      useEffect(() => {
        if (!sessionId || typeof sessionService !== 'function') return undefined;
        const svc = sessionService();
        const binding = svc && typeof svc.binding === 'function' ? svc.binding(sessionId) : null;
        const session = binding && binding.session;
        if (!session || typeof session.getSnapshot !== 'function') return undefined;
        const read = () => { try { const s = session.getSnapshot(); return !!(s && s.running); } catch (_) { return false; } };
        prevRunningRef.current = read();
        const check = () => {
          const now = read();
          const was = prevRunningRef.current;
          if (now === was) return;
          prevRunningRef.current = now;
          if (was && !now && autoResumeRef.current) autoResumeRef.current();
        };
        let unsub = null;
        try { if (typeof session.subscribe === 'function') unsub = session.subscribe(check); } catch (_) {}
        const iv = setInterval(check, 600);
        return () => { if (typeof unsub === 'function') { try { unsub(); } catch (_) {} } clearInterval(iv); };
      }, [sessionId]);

      // 给队列行注入 ↺ 取回 / ▶ 立即运行 两个按钮（与 ⑂ 分叉、🛡 盾牌 同款插件式注入）
      useEffect(() => {
        const pullAttr = `data-${NS}-qv-pull`;
        const runAttr = `data-${NS}-qv-run`;
        const liveCount = rows.length;
        const clearExtras = () => {
          if (typeof document === 'undefined') return;
          for (const sel of [`[${pullAttr}]`, `[${runAttr}]`]) {
            for (const node of Array.from(document.querySelectorAll(sel))) {
              if (node.parentNode) node.parentNode.removeChild(node);
            }
          }
          // 恢复被我们隐藏的宿主原生「编辑」按钮（关闭取回时）
          for (const node of Array.from(document.querySelectorAll(`[data-${NS}-qv-hidenedit]`))) {
            if (node instanceof HTMLElement) {
              node.style.display = '';
              node.removeAttribute(`data-${NS}-qv-hidenedit`);
            }
          }
        };
        if (!sessionId || liveCount === 0 || (!pullBackOn && !runNowOn) || typeof document === 'undefined') {
          clearExtras();
          return undefined;
        }
        const rowIndexAt = (li, list) => {
          let idx = -1;
          let n = 0;
          for (const child of Array.from(list.children)) {
            if (!(child instanceof HTMLElement) || child.hasAttribute('data-submission-echo')) continue;
            if (child === li) { idx = n; break; }
            n += 1;
          }
          return idx;
        };
        const runPull = async (li) => {
          const list = li.parentElement;
          if (!list) return;
          const idx = rowIndexAt(li, list);
          const row = idx >= 0 ? (rowsRef.current || [])[idx] : null;
          if (!row) { flashTip(li, t('queueVault.pullBack.gone'), 'warn'); return; }
          const item = vaultItemOf(row, idx);
          if (!(item && ((item.text && item.text.trim()) || (item.images && item.images.length)))) {
            flashTip(li, t('queueVault.pullBack.none'), 'warn');
            return;
          }
          const actions = typeof getInputActionsRef.current === 'function' ? getInputActionsRef.current() : null;
          const conv = typeof getConversationRef.current === 'function' ? getConversationRef.current() : null;
          if ((!actions || typeof actions.insertText !== 'function') && !conv) {
            flashTip(li, t('queueVault.pullBack.unavailable'), 'error');
            return;
          }
          try {
            await pullIntoComposer(item);
            const src = typeof sourceFaceRef.current === 'function' ? sourceFaceRef.current() : null;
            let removed = true;
            if (src && typeof src.updateQueue === 'function') {
              const res = await src.updateQueue(row.id, { kind: 'remove' });
              if (res && res.ok === false) {
                const code = res.error && res.error.code;
                if (code !== 'session/queue-item-not-found') removed = false;
              }
            } else {
              removed = false;
            }
            flashTip(li, t(removed ? 'queueVault.pullBack.done' : 'queueVault.pullBack.partial'), removed ? null : 'warn');
          } catch (err) {
            console.warn(LOG, 'queue pull-back failed:', String((err && err.message) || err || ''));
            flashTip(li, t('queueVault.pullBack.failed'), 'error');
          }
        };
        const runNowClick = async (li) => {
          if (isRunningNow()) { flashTip(li, t('queueVault.runNow.running'), 'warn'); return; }
          const list = li.parentElement;
          if (!list) return;
          const idx = rowIndexAt(li, list);
          const base = (rowsRef.current || []).slice();
          const row = idx >= 0 ? base[idx] : null;
          if (!row) { flashTip(li, t('queueVault.runNow.gone'), 'warn'); return; }
          const order = [idx];
          for (let i = 0; i < base.length; i += 1) if (i !== idx) order.push(i);
          try {
            const res = await performResume(order, base);
            flashTip(li, t(res && res.ok ? 'queueVault.runNow.done' : 'queueVault.runNow.failed'), res && res.ok ? null : 'error');
          } catch (err) {
            console.warn(LOG, 'queue run-now failed:', String((err && err.message) || err || ''));
            flashTip(li, t('queueVault.runNow.failed'), 'error');
          }
        };
        const playSvg = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4v16l13-8z"/></svg>';
        const pullSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></svg>';
        const makeBtn = (attr, cls, tipKey, glyph, onClick) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `${NS}-${cls}`;
          btn.setAttribute(attr, '');
          const tip = t(tipKey);
          btn.setAttribute('aria-label', tip);
          btn.innerHTML = `<span class="${NS}-${cls}-glyph" aria-hidden="true">${glyph}</span>`;
          btn.addEventListener('mouseenter', () => showQvBtnTip(btn, tip));
          btn.addEventListener('mouseleave', hideQvBtnTip);
          btn.addEventListener('focus', () => showQvBtnTip(btn, tip));
          btn.addEventListener('blur', hideQvBtnTip);
          btn.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); void onClick(); });
          return btn;
        };
        const sync = () => {
          const docks = document.querySelectorAll('[data-queue-dock]');
          for (const dock of Array.from(docks)) {
            const list = dock.querySelector('ul');
            if (!list) continue;
            let seen = 0;
            for (const li of Array.from(list.children)) {
              if (!(li instanceof HTMLElement) || li.hasAttribute('data-submission-echo')) continue;
              if (seen >= liveCount) break;
              seen += 1;
              const actions = li.lastElementChild;
              if (!actions || actions.tagName !== 'DIV') continue;
              const buttons = actions.querySelectorAll('button');
              if (buttons.length < 3) continue;
              // 取回功能开启时：隐藏宿主原生「编辑」按钮（由我们的 ↺ 取回取代）。
              // 只 display:none 不删除 DOM，保持 buttons 数量与宿主结构；关闭取回时在 clearExtras 恢复。
              if (pullBackOn) {
                const natives = Array.from(buttons).filter((b) => !Array.from(b.attributes).some((a) => a.name.indexOf(`data-${NS}`) === 0));
                const editBtn = natives.length >= 3 ? natives[0] : null;
                if (editBtn && !editBtn.hasAttribute(`data-${NS}-qv-hidenedit`)) {
                  editBtn.setAttribute(`data-${NS}-qv-hidenedit`, '');
                  editBtn.style.display = 'none';
                }
              }
              if (runNowOn && !actions.querySelector(`[${runAttr}]`)) {
                insertQvAction(actions, makeBtn(runAttr, 'qv-run', 'queueVault.runNow.tip', playSvg, () => runNowClick(li)), 'run');
              }
              if (pullBackOn && !actions.querySelector(`[${pullAttr}]`)) {
                insertQvAction(actions, makeBtn(pullAttr, 'qv-pull', 'queueVault.pullBack.tip', pullSvg, () => runPull(li)), 'pull');
              }
            }
          }
        };
        let frame = 0;
        const schedule = () => { if (frame) return; frame = requestAnimationFrame(() => { frame = 0; sync(); }); };
        sync();
        const obs = new MutationObserver(schedule);
        obs.observe(document.body, { childList: true, subtree: true });
        return () => { obs.disconnect(); if (frame) cancelAnimationFrame(frame); clearExtras(); };
      }, [sessionId, rows.length, pullBackOn, runNowOn]);

      // 拖拽排序：每行最左注入「六点把手」，按住拖动整行，松手调 host 半 reorderQueue 原子重排。
      // 仅当 canReorder（宿主已提供 reorderQueue）且队列 >1 条时生效；否则完全不注入（优雅缺席）。
      useEffect(() => {
        if (!canReorder || typeof document === 'undefined') return undefined;
        const gripAttr = `data-${NS}-qv-grip`;
        const liveCount = rows.length;
        const clearGrips = () => {
          for (const node of Array.from(document.querySelectorAll(`[${gripAttr}]`))) {
            if (node.parentNode) node.parentNode.removeChild(node);
          }
        };
        if (!sessionId || liveCount < 2) { clearGrips(); return undefined; }
        const rowsNowIds = () => (rowsRef.current || []).map((r) => r && r.id).filter(Boolean);
        const liveLis = (list) => {
          const out = [];
          for (const child of Array.from(list.children)) {
            if (!(child instanceof HTMLElement)) continue;
            if (child.tagName !== 'LI') continue; // 仅真实队列行；排除拖拽时临时插入的 drop-line 等
            if (child.hasAttribute('data-submission-echo')) continue;
            out.push(child);
          }
          return out;
        };
        let drag = null;
        const cleanupDrag = () => {
          if (drag) {
            try { window.removeEventListener('pointermove', drag.onMove, true); } catch (_) {}
            try { window.removeEventListener('pointerup', drag.onUp, true); } catch (_) {}
            try { window.removeEventListener('pointercancel', drag.onCancel, true); } catch (_) {}
            if (drag.ghost && drag.ghost.parentNode) drag.ghost.parentNode.removeChild(drag.ghost);
            if (drag.line && drag.line.parentNode) drag.line.parentNode.removeChild(drag.line);
            // 注意：源行半透明态记在 drag.li 上（不是 drag.origin）——之前写成 drag.origin 是 bug，
            // 导致拖动后整行停留在 opacity:.32「发灰」且只能重开会话才恢复。这里按 li 清。
            try { drag.li?.classList.remove(`${NS}-qv-drag-origin`); } catch (_) {}
            if (drag.list && drag.listPos !== null) { try { drag.list.style.position = drag.listPos; } catch (_) {} }
            try { document.body.style.userSelect = drag.userSelect || ''; } catch (_) {}
            drag = null;
          }
          // 兜底清扫：任何残留的拖动痕迹（半透明源行 / 幽灵副本 / 落点线）都清掉，杜绝「拖动后发灰」。
          try {
            for (const el of Array.from(document.querySelectorAll(`.${NS}-qv-drag-origin`))) el.classList.remove(`${NS}-qv-drag-origin`);
            for (const el of Array.from(document.querySelectorAll(`.${NS}-qv-drag-ghost, .${NS}-qv-drop-line`))) { if (el.parentNode) el.parentNode.removeChild(el); }
          } catch (_) {}
        };
        const commitDrop = async (st) => {
          const ids = st.ids.slice();
          const movedId = ids[st.fromIdx];
          if (!movedId) return;
          const without = ids.slice();
          without.splice(st.fromIdx, 1);
          let pos = st.lastInsert;
          if (st.lastInsert > st.fromIdx) pos -= 1;
          if (pos < 0) pos = 0;
          if (pos > without.length) pos = without.length;
          without.splice(pos, 0, movedId);
          if (without.join('|') === ids.join('|')) return;
          const anchorEl = st.list;
          try {
            const res = await (typeof reorderQueueRef.current === 'function' ? reorderQueueRef.current(without) : null);
            if (res && res.ok === false) flashTip(anchorEl, t('queueVault.drag.failed'), 'error');
          } catch (err) {
            console.warn(LOG, 'queue reorder failed:', String((err && err.message) || err || ''));
            flashTip(anchorEl, t('queueVault.drag.failed'), 'error');
          }
        };
        const beginDrag = (ev, li, list) => {
          if (drag) return;
          const ids = rowsNowIds();
          const lis = liveLis(list);
          if (lis.length !== ids.length || lis.length < 2) return;
          const fromIdx = lis.indexOf(li);
          if (fromIdx < 0) return;
          const rect = li.getBoundingClientRect();
          const startY = ev.clientY;
          const ghost = li.cloneNode(true);
          ghost.classList.add(`${NS}-qv-drag-ghost`);
          ghost.classList.remove(`${NS}-qv-drag-origin`);
          ghost.style.left = `${rect.left}px`;
          ghost.style.top = `${rect.top}px`;
          ghost.style.width = `${rect.width}px`;
          document.body.appendChild(ghost);
          li.classList.add(`${NS}-qv-drag-origin`);
          let listPos = null;
          try {
            if (getComputedStyle(list).position === 'static') { listPos = list.style.position || ''; list.style.position = 'relative'; }
          } catch (_) {}
          const line = document.createElement('div');
          line.className = `${NS}-qv-drop-line`;
          list.appendChild(line);
          const updateDrop = (clientY) => {
            const lineRect = list.getBoundingClientRect();
            let insert = lis.length;
            for (let i = 0; i < lis.length; i += 1) {
              const r = lis[i].getBoundingClientRect();
              if (clientY < r.top + r.height / 2) { insert = i; break; }
            }
            state.lastInsert = insert;
            let y;
            if (insert <= 0) y = lis[0].getBoundingClientRect().top;
            else if (insert >= lis.length) y = lis[lis.length - 1].getBoundingClientRect().bottom;
            else y = (lis[insert - 1].getBoundingClientRect().bottom + lis[insert].getBoundingClientRect().top) / 2;
            line.style.top = `${Math.max(0, y - lineRect.top)}px`;
          };
          const state = {
            fromIdx, startY, list, li, ghost, line, ids, listPos,
            userSelect: (document.body.style && document.body.style.userSelect) || '',
            lastInsert: fromIdx, moved: false, onMove: null, onUp: null, onCancel: null,
          };
          updateDrop(ev.clientY);
          state.onMove = (me) => {
            me.preventDefault();
            if (!state.moved && Math.abs(me.clientY - startY) < 3) return;
            state.moved = true;
            try { document.body.style.userSelect = 'none'; } catch (_) {}
            ghost.style.top = `${rect.top + (me.clientY - startY)}px`;
            updateDrop(me.clientY);
          };
          state.onUp = () => { const st = state; cleanupDrag(); if (st.moved) void commitDrop(st); };
          state.onCancel = () => { cleanupDrag(); };
          window.addEventListener('pointermove', state.onMove, true);
          window.addEventListener('pointerup', state.onUp, true);
          window.addEventListener('pointercancel', state.onCancel, true);
          drag = state;
        };
        const buildGrip = (li, list) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `${NS}-qv-grip`;
          btn.setAttribute(gripAttr, '');
          const tip = t('queueVault.drag.tip');
          btn.setAttribute('aria-label', tip);
          btn.setAttribute('title', tip);
          btn.innerHTML = `<span class="${NS}-qv-grip-glyph" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></span>`;
          btn.addEventListener('pointerdown', (ev) => {
            if (typeof ev.button === 'number' && ev.button !== 0) return;
            ev.preventDefault();
            ev.stopPropagation();
            beginDrag(ev, li, list);
          });
          btn.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); });
          return btn;
        };
        const sync = () => {
          for (const dock of Array.from(document.querySelectorAll('[data-queue-dock]'))) {
            const list = dock.querySelector('ul');
            if (!list) continue;
            const lis = liveLis(list);
            if (lis.length < 2) continue;
            for (const li of lis) {
              if (li.querySelector(`[${gripAttr}]`)) continue;
              li.insertBefore(buildGrip(li, list), li.firstChild);
            }
          }
        };
        let frame = 0;
        const schedule = () => { if (frame) return; frame = requestAnimationFrame(() => { frame = 0; sync(); }); };
        sync();
        const obs = new MutationObserver(schedule);
        obs.observe(document.body, { childList: true, subtree: true });
        return () => { obs.disconnect(); if (frame) cancelAnimationFrame(frame); cleanupDrag(); clearGrips(); };
      }, [sessionId, rows.length, canReorder]);

      useEffect(() => {
        // 切会话：重读该会话自己的快照，收起提醒，不残留上一个会话的状态
        setVault(readVault(sessionId));
        setAlertVisible(false);
        setBusy(false);
        setError(false);
        busyRef.current = false;
        sawRows.current = false;
        seenRef.current = { ids: new Set(), keys: new Set() };
        lastWrite.current = '';
        setConfirmAction(null);
        setPanelOpen(false);
        setPanelStyle(null);
        setExpanded(new Set());
        setBusyId(null);
        setPreview(null);
        setRemoveArm(null);
      }, [sessionId]);

      // 删除是两段式：点一下进入「确认删除」，4s 内没再点就自动复原，防误删。
      useEffect(() => {
        if (!removeArm) return undefined;
        const timer = setTimeout(() => { setRemoveArm(null); hideQvBtnTip(); }, 4000);
        return () => clearTimeout(timer);
      }, [removeArm]);

      // 自绘 tooltip 挂 body，只靠图标 onMouseLeave 收；一旦图标随面板一起卸载
      // （删到空 / 点外部 / Esc / 关清单），mouseleave 不再触发，提示就会僵在屏幕上。
      // 这里兜底：任意 pointerdown / 滚动 / 缩放 / 组件卸载都收掉它。
      useEffect(() => {
        if (typeof document === 'undefined') return undefined;
        const hide = () => hideQvBtnTip();
        document.addEventListener('pointerdown', hide, true);
        window.addEventListener('scroll', hide, true);
        window.addEventListener('resize', hide);
        return () => {
          document.removeEventListener('pointerdown', hide, true);
          window.removeEventListener('scroll', hide, true);
          window.removeEventListener('resize', hide);
          hide();
        };
      }, []);
      // 面板关闭 / 提醒消失时也收掉（覆盖 Esc、放回成功后面板异步消失等无 pointerdown 的路径）。
      // 同时复位待确认态：否则关清单再打开时 removeArm 还留着，第一下就会直接删掉（比要两下更危险）。
      useEffect(() => {
        if (!panelOpen) setRemoveArm(null);
        if (!panelOpen || !alertVisible) hideQvBtnTip();
      }, [panelOpen, alertVisible]);

      // 清单打开时：按提醒条位置摆放（贴上方、右缘钳进视口），窗口变化时重算。
      useEffect(() => {
        if (!panelOpen) return undefined;
        const place = () => {
          const el = chipRef.current;
          if (!el || typeof window === 'undefined') return;
          const r = el.getBoundingClientRect();
          const vw = (typeof document !== 'undefined' && document.documentElement.clientWidth)
            || window.innerWidth || 1024;
          // 宽度取输入框（提醒条所在 dock 行）宽度的 60%
          const hostEl = el.parentElement || el;
          const hostRect = hostEl.getBoundingClientRect();
          const hostW = Math.round(hostRect.width) || Math.round(r.width) || 480;
          const width = Math.max(260, Math.min(Math.round(hostW * 0.6), vw - 16));
          // 左缘对齐输入框卡片左缘（dock 行比卡片再内缩 8px）
          const left = Math.max(8, Math.min(hostRect.left - 8, vw - width - 8));
          // 原地展开：底边压到「输入框卡片」上边缘上方 6px（此前贴的是提醒条，离输入框还隔着一整行），
          // 展开时药丸隐藏，避免两个框同时出现。
          const composerEl = qvComposerCardFor(r);
          const anchorTop = composerEl ? composerEl.getBoundingClientRect().top : r.top;
          const gap = 6;
          const bottom = Math.max(8, (window.innerHeight || 768) - anchorTop + gap);
          const maxHeight = Math.max(160, anchorTop - gap - 8);
          setPanelStyle({ left, bottom, width, maxHeight });
        };
        place();
        window.addEventListener('resize', place);
        window.addEventListener('scroll', place, true);
        return () => {
          window.removeEventListener('resize', place);
          window.removeEventListener('scroll', place, true);
        };
      }, [panelOpen]);

      // 点面板/提醒条以外关闭；Esc 先收确认、再收清单、最后收大图。
      useEffect(() => {
        if (!panelOpen) return undefined;
        const onDown = (e) => {
          const p = panelRef.current;
          const c = chipRef.current;
          if (p && p.contains(e.target)) return;
          if (c && c.contains(e.target)) return; // 提醒条自己负责开合
          setPanelOpen(false);
          setConfirmAction(null);
        };
        document.addEventListener('pointerdown', onDown, true);
        return () => document.removeEventListener('pointerdown', onDown, true);
      }, [panelOpen]);

      useEffect(() => {
        if (!panelOpen && !preview) return undefined;
        const onKey = (e) => {
          if (!e || e.key !== 'Escape') return;
          if (preview) { setPreview(null); return; }
          if (confirmAction) { setConfirmAction(null); return; }
          setPanelOpen(false);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
      }, [panelOpen, preview, confirmAction]);

      useEffect(() => {
        if (!enabled || !sessionId) return undefined;
        const hasRows = rows.length > 0;
        if (hasRows) {
          // 「见过」要同步记账，不等 250ms：消息可能在写回定时器到期前就被
          // 删掉/消费掉，那时 cleanup 会取消定时器，漏记会把已删消息当
          // 「从未出现」永久留在快照里造成误报。
          const live = liveIndex(rows);
          for (const id of live.ids) seenRef.current.ids.add(id);
          for (const key of live.keys) seenRef.current.keys.add(key);
          sawRows.current = true;
        }
        const timer = setTimeout(() => {
          if (hasRows) {
            const items = rows.map(vaultItemOf).filter(Boolean);
            // 合并写回，绝不整体覆盖：旧快照里「从未在本轮出现过」的条目
            // （重启丢失的保护消息）必须留着，发新消息入队不能把它冲掉。
            const nowKeys = new Set(items.map(queueFingerprint));
            const carried = readVaultItems(sessionId).filter((it) =>
              !nowKeys.has(queueFingerprint(it)) && !seenHasItem(seenRef.current, it));
            const next = { v: QUEUE_VAULT_VERSION, items: [...items, ...carried] };
            const serialized = JSON.stringify(next);
            // 内容指纹没变就不 setState，避免 projection 引用抖动引发写回循环
            if (serialized !== lastWrite.current) {
              lastWrite.current = serialized;
              writeVault(sessionId, next);
              setVault(next);
            }
          } else if (sawRows.current) {
            // 队列被消费空/手动清空：只移除「曾出现过」的条目；重启丢失且从未
            // 出现过的继续留在快照里，琥珀提醒不消失，用户随时可放回。
            const kept = readVaultItems(sessionId)
              .filter((it) => !seenHasItem(seenRef.current, it));
            if (kept.length) {
              const next = { v: QUEUE_VAULT_VERSION, items: kept };
              const serialized = JSON.stringify(next);
              if (serialized !== lastWrite.current) {
                lastWrite.current = serialized;
                writeVault(sessionId, next);
                setVault(next);
              }
            } else {
              // 本地确实把队列消费空了 → 保险箱同步清空，避免下次误报
              writeVault(sessionId, null);
              setVault(null);
              sawRows.current = false;
              lastWrite.current = '';
            }
          }
        }, 250);
        return () => clearTimeout(timer);
      }, [enabled, sessionId, rows]);

      // 重启/刷新边界核对：快照里「投影里没有」的条目，如果该会话已发送的用户消息
      // 历史里已有同文本记录，说明它其实早已发出（只是重启那一刻恰好被消费/投递），
      // 从快照里划掉，避免重启后误报「可放回」。真实丢失（从未发出）历史里没有对应
      // 记录，继续保留、提醒照旧。判定只针对「投影里缺」的条目，动不到仍在队列里的。
      useEffect(() => {
        if (!enabled || !sessionId) return undefined;
        let cancelled = false;
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const norm = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
        // 直接读宿主 inbox 投影的最新快照，不依赖渲染时的旧 rows 闭包
        const freshRows = () => {
          try {
            const svc = sessionService && sessionService();
            const binding = svc && typeof svc.binding === 'function' ? svc.binding(sessionId) : null;
            const inbox = binding && binding.session && binding.session.projections
              ? binding.session.projections.faceOf('inbox').getSnapshot()
              : null;
            return inbox && Array.isArray(inbox['next-turn']) ? inbox['next-turn'] : [];
          } catch (_) {
            return [];
          }
        };
        const run = async () => {
          // 冷启动时投影/事件历史都要等宿主回流，轮询几次拿到发送历史再核对
          for (let i = 0; i < 10 && !cancelled; i++) {
            let texts = [];
            try { texts = typeof readTranscript === 'function' ? readTranscript() : []; } catch (_) { texts = []; }
            const sent = new Set(texts.map(norm).filter(Boolean));
            if (sent.size) {
              const cur = readVaultItems(sessionId);
              if (cur.length) {
                const lost = missingItems(cur, freshRows());
                const hit = lost.filter((it) => sent.has(norm(it.text)));
                if (hit.length) {
                  const drop = new Set(hit.map((it) => it.id));
                  const rest = readVaultItems(sessionId).filter((it) => !drop.has(it.id));
                  const next = rest.length ? { v: QUEUE_VAULT_VERSION, items: rest } : null;
                  writeVault(sessionId, next);
                  lastWrite.current = JSON.stringify(next || {});
                  setVault(next);
                }
              }
              return; // 已拿到发送历史并核对完毕
            }
            await sleep(250);
          }
        };
        run();
        return () => { cancelled = true; };
      }, [enabled, sessionId]);

      // 保护标记不常驻左侧：把盾牌插到官方队列每条消息「编辑」按钮的左边，
      // 悬浮提示该条已被保护。副作用绑定当前会话组件实例，切会话 / 关开关 /
      // 队列清空 / 卸载时清干净，绝不给别的会话留残留标记。
      useEffect(() => {
        const markAttr = `data-${NS}-qv-mark`;
        let tipEl = null;
        const hideTip = () => {
          if (tipEl && tipEl.parentNode) tipEl.parentNode.removeChild(tipEl);
          tipEl = null;
        };
        const clearMarks = () => {
          hideTip();
          if (typeof document === 'undefined') return;
          for (const node of Array.from(document.querySelectorAll(`[${markAttr}]`))) {
            if (node.parentNode) node.parentNode.removeChild(node);
          }
        };
        const liveCount = rows.length;
        if (!enabled || !sessionId || liveCount === 0 || typeof document === 'undefined') {
          clearMarks();
          return undefined;
        }
        const tip = t('queueVault.mark.tip');
        // 自绘 tooltip 挂 body，hover 立即出现（原生 title 要等 1~2 秒）；不受队列行 overflow 裁切。
        const showTip = (mark) => {
          hideTip();
          const el = document.createElement('div');
          el.className = `${NS}-qv-tip`;
          el.setAttribute('role', 'tooltip');
          el.textContent = tip;
          document.body.appendChild(el);
          const r = mark.getBoundingClientRect();
          const w = el.offsetWidth;
          const hgt = el.offsetHeight;
          const maxLeft = (window.innerWidth || 1024) - w - 8;
          let left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, maxLeft));
          let top = r.top - hgt - 8;
          if (top < 8) top = r.bottom + 8;
          el.style.left = `${left}px`;
          el.style.top = `${top}px`;
          tipEl = el;
        };
        const shield =
          '<svg viewBox="0 0 14 14" fill="none" aria-hidden="true">'
          + '<path d="M7 1.2 11.8 3v3.7c0 3-2 5-4.8 6.1-2.8-1.1-4.8-3.1-4.8-6.1V3L7 1.2Z" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/>'
          + '<path d="m4.9 6.8 1.5 1.5 2.7-2.7" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>'
          + '</svg>';
        const sync = () => {
          const docks = document.querySelectorAll('[data-queue-dock]');
          for (const dock of Array.from(docks)) {
            const list = dock.querySelector('ul');
            if (!list) continue;
            let seen = 0;
            for (const li of Array.from(list.children)) {
              // data-submission-echo 是本地乐观项，还没进 Host 队列/保险箱
              if (!(li instanceof HTMLElement) || li.hasAttribute('data-submission-echo')) continue;
              if (seen >= liveCount) break;
              seen += 1;
              // QueueDock 的 .actions 永远是 li 的最后一个子元素
              const actions = li.lastElementChild;
              if (!actions || actions.tagName !== 'DIV') continue;
              const buttons = actions.querySelectorAll('button');
              if (buttons.length < 3) continue; // 编辑态只有 保存/取消，别插
              if (actions.querySelector(`[${markAttr}]`)) continue;
              const mark = document.createElement('span');
              mark.className = `${NS}-qv-mark`;
              mark.setAttribute(markAttr, '');
              mark.setAttribute('data-tip', tip);
              mark.setAttribute('aria-label', tip);
              mark.setAttribute('role', 'img');
              mark.innerHTML = shield;
              mark.addEventListener('mouseenter', () => showTip(mark));
              mark.addEventListener('mouseleave', hideTip);
              insertQvAction(actions, mark, 'mark');
            }
          }
        };
        let frame = 0;
        const schedule = () => {
          if (frame) return;
          frame = requestAnimationFrame(() => {
            frame = 0;
            sync();
          });
        };
        sync();
        const obs = new MutationObserver(schedule);
        obs.observe(document.body, { childList: true, subtree: true });
        return () => {
          obs.disconnect();
          if (frame) cancelAnimationFrame(frame);
          clearMarks();
        };
      }, [enabled, sessionId, rows.length]);

      // 队列行「⑂ 分叉」：把某条排队消息另开一条新会话去跑（官方 fork 快照隔离，
      // 切点=最近一个已完成 turn，天然不含进行中的半截），并从源队列删掉该条防双跑。
      // DOM 注入方式与上面的保护盾一致：宿主 QueueDock 没有开放行级 slot，只能往每条
      // 消息的 .actions 里插按钮。
      useEffect(() => {
        const forkAttr = `data-${NS}-qv-fork`;
        const liveCount = rows.length;
        const clearForks = () => {
          if (typeof document === 'undefined') return;
          for (const node of Array.from(document.querySelectorAll(`[${forkAttr}]`))) {
            if (node.parentNode) node.parentNode.removeChild(node);
          }
        };
        if (!sessionId || liveCount === 0 || typeof document === 'undefined') {
          clearForks();
          return undefined;
        }
        const tip = t('queueVault.fork.tip');

        const runFork = async (li, btn) => {
          if (btn.getAttribute('data-busy') === '1') return;
          const list = li.parentElement;
          if (!list) return;
          // 点击时重新按 DOM 顺序算行号，避免队列增删后闭包里的旧下标错位
          let idx = -1;
          let n = 0;
          for (const child of Array.from(list.children)) {
            if (!(child instanceof HTMLElement) || child.hasAttribute('data-submission-echo')) continue;
            if (child === li) { idx = n; break; }
            n += 1;
          }
          const row = idx >= 0 ? (rowsRef.current || [])[idx] : null;
          if (!row) { flashTip(btn, t('queueVault.fork.gone'), 'warn'); return; }
          const svc = typeof sessionServiceRef.current === 'function' ? sessionServiceRef.current() : null;
          if (!svc || typeof svc.fork !== 'function' || typeof svc.using !== 'function') {
            flashTip(btn, t('queueVault.fork.unavailable'), 'error');
            return;
          }
          btn.setAttribute('data-busy', '1');
          btn.setAttribute('aria-busy', 'true');
          try {
            const item = vaultItemOf(row, idx);
            // 先读内容（含图片字节）：源条删除后附件会被 retire，之后就再也读不回字节
            const content = await queueContentOf(item, readImageRef.current);
            // 官方 fork；atSeq 省略 = 最近一个已完成 turn 的结尾（不用「切运行中」）
            const childId = await svc.fork({ sessionId, increaseTitle: true });
            if (!childId) throw new Error('fork returned no session id');
            console.info(LOG, 'queue fork -> child', childId);
            // 把这条排队内容投到子会话（queue 模式：追加在当前轮之后，空闲则直接开跑）
            await svc.using(childId, { source: 'dsh-cockpit-queue-fork' }, async (ref) => {
              const child = ref && ref.binding && ref.binding.session;
              if (!child || typeof child.prompt !== 'function') throw new Error('child session unavailable');
              // 官方 fork 快照是把源会话前缀事件原样重放，其中也包括「排队消息」的 inbox 事件，
              // 于是子会话会继承源队列里同一批待跑消息（含正在跑那一轮的输入），直接开跑就串了。
              // 这里把子会话继承来的队列清空，只投我们这一条。
              const readInbox = () => {
                try {
                  const p = child.projections;
                  if (!p) return undefined;
                  if (typeof p.get === 'function') return p.get('inbox');
                  if (typeof p.values === 'function') return p.values().inbox;
                } catch (_) { return undefined; }
                return undefined;
              };
              let inbox = readInbox();
              for (let i = 0; i < 20 && !inbox; i++) { await new Promise((r) => setTimeout(r, 100)); inbox = readInbox(); }
              if (inbox) {
                for (const target of ['next-turn', 'next-step']) {
                  const queued = Array.isArray(inbox[target]) ? inbox[target] : [];
                  for (const q of queued) {
                    if (!q || !q.id) continue;
                    try { await child.updateQueue(q.id, { kind: 'remove' }); } catch (_) { /* ignore */ }
                  }
                }
              }
              const res = await child.prompt(content, 'queue');
              if (res && res.ok === false) throw new Error('child prompt rejected');
            });
            // 从源队列删掉这条，避免源会话再跑一遍
            let removed = true;
            try {
              const src = typeof sourceFaceRef.current === 'function' ? sourceFaceRef.current() : null;
              if (src && typeof src.updateQueue === 'function') {
                const res = await src.updateQueue(row.id, { kind: 'remove' });
                if (res && res.ok === false) {
                  const code = res.error && res.error.code;
                  if (code !== 'session/queue-item-not-found') removed = false;
                }
              } else {
                removed = false;
              }
            } catch (_) { removed = false; }
            // 跨包显式钩子（方案 C）：并排 opener 由 nav 包（feat/10）注册到 window，
            // composer 独立安装时本包没有 mirrorOpener 变量，从这里读。
            const openAside = (typeof mirrorOpener === 'function')
              ? mirrorOpener
              : (typeof window !== 'undefined' ? window.__dshCockpitMirrorOpener : null);
            if (readBoolPref(PREF_KEYS.forkAutoAside, true) && typeof openAside === 'function') {
              try { openAside(childId); } catch (_) { /* 右栏不可用不影响分叉本身 */ }
            }
            if (!removed) flashTip(btn, t('queueVault.fork.dupRisk'), 'warn');
          } catch (err) {
            const msg = String((err && err.message) || err || '');
            console.warn(LOG, 'queue fork failed:', msg);
            const noTurn = /fork-unavailable|no completed turn/i.test(msg);
            flashTip(btn, t(noTurn ? 'queueVault.fork.noTurn' : 'queueVault.fork.failed'), 'error');
          } finally {
            btn.removeAttribute('data-busy');
            btn.removeAttribute('aria-busy');
          }
        };

        const sync = () => {
          const docks = document.querySelectorAll('[data-queue-dock]');
          for (const dock of Array.from(docks)) {
            const list = dock.querySelector('ul');
            if (!list) continue;
            let seen = 0;
            for (const li of Array.from(list.children)) {
              // data-submission-echo 是本地乐观项，还没进 Host 队列
              if (!(li instanceof HTMLElement) || li.hasAttribute('data-submission-echo')) continue;
              if (seen >= liveCount) break;
              seen += 1;
              const actions = li.lastElementChild;
              if (!actions || actions.tagName !== 'DIV') continue;
              const buttons = actions.querySelectorAll('button');
              if (buttons.length < 3) continue; // 编辑态只有 保存/取消，别插
              if (actions.querySelector(`[${forkAttr}]`)) continue;
              const btn = document.createElement('button');
              btn.type = 'button';
              btn.className = `${NS}-qv-fork`;
              btn.setAttribute(forkAttr, '');
              btn.setAttribute('aria-label', tip);
              const forkSvg = '<svg viewBox="0 0 16 16" fill="none" stroke-width="1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.01503 8.0001L5.6964 8.0001C6.41913 8.0001 6.78049 8.0001 7.12115 7.91951C7.4232 7.84804 7.71233 7.73014 7.97821 7.57C8.27809 7.38939 8.5364 7.13669 9.05303 6.63129L11.3281 4.40564" stroke="currentColor"/><path d="M1.01221 7.9999L5.6964 7.9999C6.41913 7.9999 6.78049 7.9999 7.12115 8.08049C7.4232 8.15196 7.71233 8.26986 7.97821 8.43C8.27809 8.61061 8.5364 8.86331 9.05303 9.36871L11.3281 11.5944" stroke="currentColor"/><circle cx="12.4502" cy="3.3079" r="1.56962" stroke="currentColor"/><circle cx="12.4502" cy="12.6921" r="1.56962" stroke="currentColor"/></svg>';
              btn.innerHTML = `<span class="${NS}-qv-fork-glyph" aria-hidden="true">${forkSvg}</span>`;
              btn.addEventListener('mouseenter', () => showQvBtnTip(btn, tip));
              btn.addEventListener('mouseleave', hideQvBtnTip);
              btn.addEventListener('focus', () => showQvBtnTip(btn, tip));
              btn.addEventListener('blur', hideQvBtnTip);
              btn.addEventListener('click', (ev) => {
                ev.preventDefault();
                ev.stopPropagation();
                void runFork(li, btn);
              });
              insertQvAction(actions, btn, 'fork');
            }
          }
        };
        let frame = 0;
        const schedule = () => {
          if (frame) return;
          frame = requestAnimationFrame(() => { frame = 0; sync(); });
        };
        sync();
        const obs = new MutationObserver(schedule);
        obs.observe(document.body, { childList: true, subtree: true });
        return () => {
          obs.disconnect();
          if (frame) cancelAnimationFrame(frame);
          clearForks();
        };
      }, [sessionId, rows.length]);

      const items = vault && Array.isArray(vault.items) ? vault.items : [];
      // id / rpcId / 内容指纹三选一命中就认为「这条已经在队列里了」，避免误报
      const pending = missingItems(items, rows);
      const alert = pending.length > 0;
      // 异步放回流程里必须读「最新」快照/清单，不能用渲染时的旧闭包
      const itemsRef = useRef(items);
      itemsRef.current = items;

      // 删除/消费队列时投影先变、快照要 250ms 才跟上，那段窗口里 pending 会短暂 >0。
      // 只有连续稳定 600ms 都仍有未显示消息（真·重启 cold session）才亮琥珀提醒，
      // 这样正常删除绝不会闪出一块白底黄字。
      useEffect(() => {
        if (!enabled || !alert) {
          setAlertVisible(false);
          setError(false); // 提醒收起时顺手清掉上一轮的失败态，别带到下一次
          setPanelOpen(false); // 没东西可放就收起清单/确认
          setConfirmAction(null);
          return undefined;
        }
        const timer = setTimeout(() => setAlertVisible(true), 600);
        return () => clearTimeout(timer);
      }, [enabled, alert]);

      // 平时零打扰：队列正常时不渲染提醒条，保护状态改由队列行内的盾牌图标表达；
      // 只有重启后「快照里有、投影里没有」才亮琥珀条，点开是「可放回清单」：
      // 逐条查看完整内容（含图片）后单选放回，或一键全部放回；队列为空时先确认一次。
      if (!enabled || !alertVisible) return null;

      const pruneVault = (done) => {
        const rest = readVaultItems(sessionId).filter((x) => !done.has(x.id));
        const next = rest.length ? { v: QUEUE_VAULT_VERSION, items: rest } : null;
        writeVault(sessionId, next);
        lastWrite.current = JSON.stringify(next || {});
        setVault(next);
      };

      /** 单条删除：两段式确认后，本地快照移除 + 同步删服务端队列那条（根治「删了又冒出来」）。 */
      const removeOne = (it) => {
        if (!it) return;
        if (removeArm !== it.id) { setRemoveArm(it.id); return; }
        setRemoveArm(null);
        hideQvBtnTip();
        // 1) 本地快照立即移除，不阻塞、不等网络。
        pruneVault(new Set([it.id]));
        // 2) 同步删服务端 pending 队列里这条（按 message.id 精确定位）。
        //    宿主 updateQueue(remove) 会 agent.inbox.remove 并落一条 outcome=canceled 的
        //    agent/inbox/spliced 事件，auto-resume 重放时据此判定「已取消」不再补回。
        //    服务端本就不在队列(not-found)或其它异常都不影响本地删除结果，吞掉即可。
        try {
          const face = typeof sourceFaceRef.current === 'function' ? sourceFaceRef.current() : null;
          if (face && typeof face.updateQueue === 'function') {
            Promise.resolve(face.updateQueue(it.id, { kind: 'remove' })).catch(() => {});
          }
        } catch (_) { /* 无 face / session 不可用：本地已删，忽略 */ }
      };

      /** 真·放回若干条：先复核投影（服务端队列还在就只清快照、绝不重放），再逐条重新入队。 */
      const putBack = async (targets) => {
        if (busyRef.current) return;
        const list = (Array.isArray(targets) ? targets : []).filter(Boolean);
        if (!list.length) return;
        busyRef.current = true;
        setBusy(true);
        setError(false);
        setConfirmAction(null);
        setBusyId(list.length === 1 ? list[0].id : '__all__');
        try {
          // 保险：先让宿主把 projection 重新拉一遍，再等它回流一小会儿。
          // 若服务端队列其实还在、只是 UI 没加载出来，就不重放（重放会产生重复消息）。
          if (typeof refreshProjections === 'function') {
            try { await refreshProjections(sessionId); } catch (_) { /* 只读刷新，失败继续 */ }
            for (let i = 0; i < 6; i += 1) {
              if (!list.some((it) => missingItems([it], rowsRef.current).length > 0)) break;
              await new Promise((resolve) => setTimeout(resolve, 150));
            }
          }
          if (typeof submitQueue !== 'function') throw new Error('queue submitter unavailable');
          const done = new Set();
          for (const it of list) {
            // 投影里已经有了（只是 QueueDock 没画出来）→ 只从快照划掉，绝不重放
            if (missingItems([it], rowsRef.current).length === 0) {
              done.add(it.id);
              pruneVault(done);
              continue;
            }
            // 放回 = 真·重新入队（含图片），图片随消息一起回去，不降级成占位文字
            const content = await queueContentOf(it, readImageRef.current);
            const result = await submitQueue(content, 'queue');
            if (result && result.ok === false) throw new Error('submit rejected');
            // 重放会生成新 attachmentId，内容指纹对不上旧快照；
            // 成功一条立刻从快照划掉，避免下一轮又误报「未显示」或重复放回
            done.add(it.id);
            pruneVault(done);
          }
          lastWrite.current = '';
        } catch (_) {
          // 失败保留未放回的项，面板还开着，点「放回」即可重试；已成功的已从快照移除
          setError(true);
        } finally {
          busyRef.current = false;
          setBusy(false);
          setBusyId(null);
        }
      };

      const queueEmptyNow = () => (rowsRef.current || []).length === 0;

      const askAll = () => {
        if (busyRef.current) return;
        const list = missingItems(itemsRef.current, rowsRef.current);
        if (!list.length) return;
        // 只有「队列空 + 本轮已空闲」时，放回的第一条才会立刻开跑，才需要二次确认；
        // 队列空但会话正在跑 → 直接放回、入队等本轮结束，不弹确认。
        if (queueEmptyNow() && !isRunningNow()) { setConfirmAction({ kind: 'all' }); return; }
        void putBack(list);
      };

      const askOne = (it) => {
        if (busyRef.current || !it) return;
        if (queueEmptyNow() && !isRunningNow()) { setConfirmAction({ kind: 'one', id: it.id }); return; }
        void putBack([it]);
      };

      const runConfirm = () => {
        const act = confirmAction;
        if (!act) return;
        const list = missingItems(itemsRef.current, rowsRef.current);
        if (act.kind === 'all') { void putBack(list); return; }
        const one = list.find((x) => x.id === act.id);
        if (one) void putBack([one]);
        else {
          setConfirmAction(null);
          flashTip(chipRef.current, t('queueVault.panel.already'), 'warn');
        }
      };

      const toggleExpanded = (id) => {
        setExpanded((prev) => {
          const next = new Set(prev);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          return next;
        });
      };

      const closePanel = () => {
        setPanelOpen(false);
        setConfirmAction(null);
      };

      const onChipClick = () => {
        if (busyRef.current) return;
        setConfirmAction(null);
        setPanelOpen((open) => !open);
      };

      const ignore = () => {
        // 误报时丢掉这份快照，别再提醒；不影响服务端队列
        writeVault(sessionId, null);
        setVault(null);
        setError(false);
        setConfirmAction(null);
        setPanelOpen(false);
        setPreview(null);
        lastWrite.current = '';
      };

      const label = busy
        ? t('queueVault.restoring')
        : error
          ? t('queueVault.failed')
          : t('queueVault.alert').replace('{n}', String(pending.length));

      const confirmBlock = confirmAction
        ? h(
          'div',
          {
            className: `${NS}-qv-confirm ${NS}-qv-confirm-inline`,
            role: 'dialog',
            'aria-label': t('queueVault.confirm.title'),
          },
          h('div', { className: `${NS}-qv-confirm-title` }, t('queueVault.confirm.title')),
          h('div', { className: `${NS}-qv-confirm-text` }, t('queueVault.confirm')),
          h(
            'div',
            { className: `${NS}-qv-confirm-actions` },
            h(
              'button',
              {
                type: 'button',
                className: `${NS}-qv-confirm-btn`,
                'data-variant': 'ghost',
                onClick: () => setConfirmAction(null),
              },
              t('queueVault.confirm.cancel'),
            ),
            h(
              'button',
              {
                type: 'button',
                className: `${NS}-qv-confirm-btn`,
                'data-variant': 'primary',
                onClick: runConfirm,
              },
              t('queueVault.confirm.ok'),
            ),
          ),
        )
        : null;

      const panelNode = panelOpen && panelStyle
        ? portal(
          h(
            'div',
            {
              className: `${NS}-qv-panel`,
              ref: panelRef,
              role: 'dialog',
              'aria-label': t('queueVault.panel.title'),
              style: panelStyle,
            },
            h(
              'div',
              { className: `${NS}-qv-panel-head` },
              h('span', { className: `${NS}-qv-panel-title` }, t('queueVault.panel.title')),
              !confirmAction && pending.length > 0
                ? h('button', {
                  type: 'button',
                  className: `${NS}-qv-panel-putall`,
                  disabled: busy,
                  'data-busy': busy ? '1' : undefined,
                  'aria-label': t('queueVault.panel.restoreAll'),
                  onMouseEnter: (e) => showQvBtnTip(e.currentTarget, busy ? t('queueVault.restoring') : t('queueVault.panel.restoreAll')),
                  onMouseLeave: hideQvBtnTip,
                  onFocus: (e) => showQvBtnTip(e.currentTarget, busy ? t('queueVault.restoring') : t('queueVault.panel.restoreAll')),
                  onBlur: hideQvBtnTip,
                  onClick: askAll,
                }, qvIcon('restore'))
                : null,
              h('span', { className: `${NS}-qv-panel-count` }, String(pending.length)),
              h(
                'button',
                {
                  type: 'button',
                  className: `${NS}-qv-panel-close`,
                  title: t('queueVault.panel.close'),
                  'aria-label': t('queueVault.panel.close'),
                  onClick: closePanel,
                },
                '×',
              ),
            ),
            h(
              'div',
              { className: `${NS}-qv-panel-list` },
              pending.map((it, i) => h(QueueVaultItem, {
                key: it.id,
                item: it,
                index: i,
                readImage,
                expanded: expanded.has(it.id),
                onToggle: () => toggleExpanded(it.id),
                onRestore: () => askOne(it),
                onRemove: () => removeOne(it),
                removeArmed: removeArm === it.id,
                onPreview: setPreview,
                busy: busyId === it.id || busyId === '__all__',
                disabled: busy,
              })),
            ),
            confirmBlock || (error
              ? h(
                'div',
                { className: `${NS}-qv-panel-foot` },
                h(
                  'span',
                  { className: `${NS}-qv-panel-note`, 'data-tone': 'error' },
                  t('queueVault.failed'),
                ),
              )
              : null),
          ),
          typeof document !== 'undefined' ? document.body : null,
        )
        : null;

      const previewNode = preview
        ? portal(
          h(
            'div',
            {
              className: `${NS}-qv-preview`,
              role: 'dialog',
              'aria-label': t('queueVault.panel.preview'),
              onClick: () => setPreview(null),
            },
            h('img', { src: preview, alt: '' }),
          ),
          typeof document !== 'undefined' ? document.body : null,
        )
        : null;

      return h(
        'div',
        { className: `${NS}-qv`, 'data-open': panelOpen ? '1' : '0' },
        panelNode,
        previewNode,
        h(
          'button',
          {
            className: `${NS}-qv-chip`,
            ref: chipRef,
            'data-state': error ? 'error' : 'alert',
            'aria-expanded': panelOpen ? 'true' : 'false',
            'aria-haspopup': 'dialog',
            disabled: busy,
            onClick: onChipClick,
          },
          h('span', { className: `${NS}-qv-glyph` }, busy ? '⟳' : error ? '!' : '•'),
          h('span', { className: `${NS}-qv-text` }, label),
          h('span', { className: `${NS}-qv-caret`, 'aria-hidden': 'true' }, panelOpen ? '⌄' : '⌃'),
        ),
        h(
          'button',
          {
            className: `${NS}-qv-ignore`,
            disabled: busy,
            title: t('queueVault.ignore'),
            'aria-label': t('queueVault.ignore'),
            onClick: ignore,
          },
          '×',
        ),
      );
    }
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
 // 已挂载 keeper 的重绑定回调，boot 变更时统一触发
    // 由 keeper 恢复（非用户新加）的图片 id：图片标记观察者据此跳过、不插 [图片N]，
    // 避免「恢复草稿」被误当成「新加图片」而重复插标记。
    const suppressedMarkerIds = new Set();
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
      const readyRef = useRef(false); // 初次恢复完成前不写库，避免把待恢复的记录清掉

      // 记录当前未发送的附件 File（卸载兜底 + 写库用）
      useEffect(() => {
        if (!keep) return;
        lastFilesRef.current = filesOf(getConversation(ctx), ids);
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [idsKey, keep]);

      // 挂载 / 切会话 / 刷新后：输入框暂无附件时，从内存暂存或 IndexedDB 恢复并重建。
      // 用 uploadImages=false —— 图片不走 upload、发送时内联 base64，不需要 receipt，
      // 也避免上传失败的图片把 sendSession 卡死；非图片附件则会重新上传。
      useEffect(() => {
        readyRef.current = false;
        if (!keep) { readyRef.current = true; return undefined; }
        let cancelled = false;
        (async () => {
          try {
            const curIds = idsRef.current;
            if (curIds && curIds.length) return; // 已有附件，无需恢复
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
              // 标记这些是「恢复」而非用户新加，图片标记观察者不会为它们插 [图片N]
              for (const id of newIds) suppressedMarkerIds.add(id);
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
        // eslint-disable-next-line react-hooks/exhaustive-deps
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
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [idsKey, keep, sessionId]);

      // 卸载（切走会话）：把未发送的图片暂存下来，等切回重建。
      useEffect(() => () => {
        try {
          if (!keepRef.current) return;
          // 优先用渲染期缓存（File 对象不受 revoke 影响）；若还没跑过记录副作用，
          // 再趁宿主尚未 release 时直接从 draftAttachments 兜底捞一次。
          let files = lastFilesRef.current || [];
          if (files.length === 0) files = filesOf(getConversation(ctx), idsRef.current);
          if (files.length) draftFileVault.set(sessionId, files);
          else draftFileVault.delete(sessionId);
        } catch (e) {
          console.warn(LOG, 'stash image drafts failed:', e?.message ?? e);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [sessionId]);

      // 注册重绑定回调：宿主重启后由 watcher 调，把当前图片改回内联发送。
      useEffect(() => {
        if (!repair) return undefined;
        const fn = () => repairRestartedDrafts(ctx, sessionId, idsRef.current);
        keeperRebinders.add(fn);
        return () => { keeperRebinders.delete(fn); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [repair, sessionId]);

      return null;
    }
    // ---------- 文内 [图片N] 位置标记（conversation.input.dock 隐形观察者） ----------
    // 需求：发一段文案、在文中插入图片时，让文字与图片保持插入顺序。宿主原生把图片整体作为附件
    // 排在消息最前面（sendSession: content = [...uploaded, ...text]），无法真内联；故用纯文本标记
    // [图片N]：粘贴/拖入图片时在光标处插入标记，编号=该图在图片序列中的序号；删掉一张图，自动
    // 删除其标记并把后面的标记顺延重编号。图片仍保留在输入框上方缩略图栏。
    function imageMarkerWord() {
      let w = '';
      try { w = t('settings.imageMarkers.marker') || ''; } catch (e) { w = ''; }
      if (!w || w === 'settings.imageMarkers.marker') w = '图片{n}';
      return w.replace('{n}', '');
    }
    function imageMarkerText(n) {
      let tpl = '';
      try { tpl = t('settings.imageMarkers.marker') || ''; } catch (e) { tpl = ''; }
      if (!tpl || tpl === 'settings.imageMarkers.marker') tpl = '图片{n}';
      return '[' + tpl.replace('{n}', String(n)) + ']';
    }
    function imageMarkerRe() {
      const esc = imageMarkerWord().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp('\\[' + esc + '(\\d+)\\]', 'g');
    }
    function ImageMarkerObserver({ ctx, useInput, inputActions, sessionId, input: inputProp }) {
      if (typeof useInput !== 'function' || !inputActions || sessionId === undefined) return null;
      return h(ImageMarkerObserverInner, { ctx, useInput, inputActions, sessionId, inputProp });
    }
    function ImageMarkerObserverInner({ ctx, useInput, inputActions, sessionId, inputProp }) {
      const enabled = usePref(PREF_KEYS.imageMarkers, true);
      const snap = useInput((s) => s) || inputProp || null;
      const ids = snap && Array.isArray(snap.attachmentIds) ? snap.attachmentIds : EMPTY_IDS;
      const idsKey = ids.join('|');
      const prevImagesRef = useRef(null);

      useEffect(() => {
        const cv = getConversation(ctx);
        const images = [];
        if (cv && cv.draftAttachments && Array.isArray(ids)) {
          for (const id of ids) {
            const a = cv.draftAttachments.get(id);
            if (a && a.kind === 'image') images.push(id);
          }
        }
        if (!enabled) { prevImagesRef.current = null; return; }
        const prev = prevImagesRef.current;
        if (prev === null) {
          // 首次观察（挂载/刚开启）：建立基线，并清掉可能遗留的「恢复」抑制 id
          for (const id of images) suppressedMarkerIds.delete(id);
          prevImagesRef.current = images.slice();
          return;
        }
        const prevSet = new Set(prev);
        const nextSet = new Set(images);
        const added = images.filter((id) => !prevSet.has(id));
        const removed = prev.filter((id) => !nextSet.has(id));
        const realAdded = added.filter((id) => !suppressedMarkerIds.has(id));
        for (const id of added) suppressedMarkerIds.delete(id);
        prevImagesRef.current = images.slice();
        if (realAdded.length === 0 && removed.length === 0) return;

        try {
          if (realAdded.length > 0) {
            // 新增图片（正常为尾部追加）：在光标处依次插入 [图片N]
            for (const id of realAdded) {
              const n = images.indexOf(id) + 1;
              if (n <= 0) continue;
              const span = inputActions.captureInsertion();
              inputActions.insertText(imageMarkerText(n), span);
            }
          } else {
            // 删除图片：删除对应标记，并把其后的标记顺延重编号
            const mapping = prev.map((id) => (nextSet.has(id) ? images.indexOf(id) + 1 : null));
            const draft = snap && typeof snap.draft === 'string' ? snap.draft : '';
            if (!draft) return;
            const occs = snap && Array.isArray(snap.occurrences) ? snap.occurrences : [];
            const clipToDetect = (clipOff) => {
              let d = clipOff;
              for (const o of occs) {
                if (o && o.offset + o.length <= clipOff) d -= (String(o.clipboardText || '').length - 1);
              }
              return d;
            };
            const edits = [];
            const re = imageMarkerRe();
            let m;
            while ((m = re.exec(draft)) !== null) {
              const oldNum = parseInt(m[1], 10);
              if (!Number.isFinite(oldNum)) continue;
              const newNum = mapping[oldNum - 1];
              if (newNum === null || newNum === undefined) {
                edits.push({ clipStart: m.index, clipEnd: m.index + m[0].length, text: '' });
              } else if (newNum !== oldNum) {
                edits.push({ clipStart: m.index, clipEnd: m.index + m[0].length, text: imageMarkerText(newNum) });
              }
            }
            edits.sort((a, b) => b.clipStart - a.clipStart);
            for (const e of edits) {
              const ds = clipToDetect(e.clipStart);
              const span = { start: ds, end: ds + (e.clipEnd - e.clipStart), draftRev: inputActions.captureInsertion().draftRev };
              inputActions.insertText(e.text, span);
            }
          }
        } catch (err) {
          console.warn(LOG, 'image marker update failed:', err && err.message ? err.message : err);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [idsKey, enabled, sessionId]);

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
    // 设置项数据注册到 core.Sections（suite 聚合页与独立页共用同一份渲染逻辑）。
    // capsuleVariant 是枚举（mini/panel），用行级 renderer 保留原样 DOM；其余用默认 ToggleRow。
    // 每个 section 的 tab 为数组：既是 composer 独立页 tab，也是 suite 的 'enhance' 聚合 tab。
    function registerComposerSections() {
      if (!Sections || typeof Sections.register !== 'function') return;
      // —— 以下 4 节从 suite 的 enhance 混合节归位到 composer；tab 同时挂独立页与 enhance。 ——
      // 1. 任务胶囊：capsuleEnabled + hideTodo（hideTodo prefKey 与 suite/31.js 原值逐项一致）。
      Sections.register('composer.sec.capsule', {
        tab: ['composer', 'enhance'], pkg: 'composer', order: 1,
        labelKey: 'settings.sec.capsule',
        rows: [
          { id: 'set-caps', titleKey: 'settings.capsuleToggle.title', descKey: 'settings.capsuleToggle.desc', prefKey: PREF_KEYS.capsuleEnabled, fallback: true },
          { id: 'set-capsule-auto', renderer: CapsuleVariantRow },
          { id: 'set-hidetodo', titleKey: 'settings.hideTodoToggle.title', descKey: 'settings.hideTodoToggle.desc', prefKey: PREF_KEYS.hideOfficialTodo, fallback: true },
        ],
      });
      // 2. 草稿增强：draftKeep / draftRepair / imageMarkers，均 descClamp:true。
      Sections.register('composer.sec.draft', {
        tab: ['composer', 'enhance'], pkg: 'composer', order: 2,
        labelKey: 'settings.sec.composer',
        rows: [
          { id: 'set-draftkeep', titleKey: 'settings.draftKeep.title', descKey: 'settings.draftKeep.desc', prefKey: PREF_KEYS.draftKeep, fallback: true, descClamp: true },
          { id: 'set-draftrepair', titleKey: 'settings.draftRepair.title', descKey: 'settings.draftRepair.desc', prefKey: PREF_KEYS.draftRepair, fallback: true, descClamp: true },
          { id: 'set-imagemarkers', titleKey: 'settings.imageMarkers.title', descKey: 'settings.imageMarkers.desc', prefKey: PREF_KEYS.imageMarkers, fallback: true, descClamp: true },
        ],
      });
      // 4. 模型设定：hideAccountModels / hideOfficialModels，均 descClamp:true，fallback:false。
      Sections.register('composer.sec.models', {
        tab: ['composer', 'enhance'], pkg: 'composer', order: 4,
        labelKey: 'settings.sec.models',
        rows: [
          { id: 'set-hide-account-models', titleKey: 'settings.hideAccount.title', descKey: 'settings.hideAccount.desc', descClamp: true, prefKey: PREF_KEYS.hideAccountModels, fallback: false },
          { id: 'set-hide-official-models', titleKey: 'settings.hideOfficial.title', descKey: 'settings.hideOfficial.desc', descClamp: true, prefKey: PREF_KEYS.hideOfficialModels, fallback: false },
        ],
      });
      // 7. 会话队列：queueSettingsChildren 的 5 项（原 suite/31.js:290-335），均 descClamp:true，fallback:true。
      Sections.register('composer.sec.queue', {
        tab: ['composer', 'enhance'], pkg: 'composer', order: 7,
        labelKey: 'settings.sec.queue',
        rows: [
          { id: 'set-queuevault', titleKey: 'queueVault.settings.title', descKey: 'queueVault.settings.desc', descClamp: true, prefKey: PREF_KEYS.queueVault, fallback: true },
          { id: 'set-queue-pullback', titleKey: 'settings.queuePullBack.title', descKey: 'settings.queuePullBack.desc', descClamp: true, prefKey: PREF_KEYS.queuePullBack, fallback: true },
          { id: 'set-queue-runnow', titleKey: 'settings.queueRunNow.title', descKey: 'settings.queueRunNow.desc', descClamp: true, prefKey: PREF_KEYS.queueRunNow, fallback: true },
          { id: 'set-queue-autostop', titleKey: 'settings.queueAutoSendOnStop.title', descKey: 'settings.queueAutoSendOnStop.desc', descClamp: true, prefKey: PREF_KEYS.queueAutoSendOnStop, fallback: true },
          { id: 'set-fork-aside', titleKey: 'queueVault.forkAutoAside.title', descKey: 'queueVault.forkAutoAside.desc', descClamp: true, prefKey: PREF_KEYS.forkAutoAside, fallback: true },
        ],
      });
    }
    function ComposerPage() {
      const sections = Rows && typeof Rows.renderSections === 'function'
        ? Rows.renderSections('composer', Sections, Rows)
        : [];
      return h('div', { className: `${NS}-composer-page`, style: { padding: '16px 20px' } },
        h('div', { className: `${NS}-set-group-title`, style: { fontWeight: 600, marginBottom: 10 } }, pageTitle()),
        sections,
      );
    }

    // 子包认领 head slot：优先用 core 的幂等 API（globalThis Set 去重），
    // 旧 core 无此 API 时退回直接调 thunk（过渡态兼容）。
    function claimSlot(ctx, id, registerThunk, owner) {
      try {
        const core = window.__dshCockpitCore;
        if (core && typeof core.claimHeadSlot === 'function') {
          return core.claimHeadSlot(ctx, id, registerThunk, owner);
        }
      } catch (_) { /* ignore */ }
      try { registerThunk(); return true; }
      catch (e) { console.warn(LOG, 'claimSlot fallback failed:', id, e && e.message ? e.message : e); return false; }
    }

    // ============ 装配：DOM 同步 + 设置页 ============
    let syncStarted = false;
    function startComposerSyncs(ctx) {
      if (syncStarted) return;
      syncStarted = true;
      try { installStyles && installStyles(); } catch (e) { /* ignore */ }
      try { syncModelHide && syncModelHide(); } catch (e) { /* ignore */ }
      try { installQuestionCardTip && installQuestionCardTip(ctx); } catch (e) { console.warn(LOG, 'installQuestionCardTip failed', e); }
    }

    // 独立安装时的 head/dock slot（装 suite 时由 40.js 统一注册，这里让位不调用）。
    // 抽出成独立函数：本轮调用点仍在让位检查之后；Step E 删 40.js 时再前移调用点去让位，
    // 届时 claimSlot/claimHeadSlot 的幂等 Set 防止与残留注册重复。
    function registerComposerSlots(ctx) {
      // 任务胶囊：会话 header 右对齐工具区（照 suite/40.js:80-104）。
      // Capsule 组件在 features/22.js 已认领，独立装可见；与 conv-search 同为
      // conversation.session.header.utilities slot，靠不同 id 并存。
      try {
        claimSlot(ctx, `${NS}-capsule`, () => {
          const dispose = ctx.slots.inject('conversation.session.header.utilities', () =>
            ctx.slots.register(
              {
                name: 'conversation.session.header.utilities',
                id: `${NS}-capsule`,
                order: -20,
                label: 'Cockpit capsule',
                inject: (sessionId) => ({ sessionId }),
              },
              (props) => h(Capsule, {
                useProjection: props && props.useProjection,
                sessionId: props && props.sessionId,
                inputActions: props && props.inputActions,
              }),
            ),
          );
          ctx.effect(() => dispose, 'dsh-cockpit-composer: capsule slot');
        }, 'composer');
      } catch (e) { console.warn(LOG, 'capsule slot failed', e); }
      // 顶掉官方 TodoDock（照 suite/40.js:128-162）。开关关闭或胶囊关闭时注销，把格还给官方。
      try {
          // 3b. 顶掉官方 TodoDock（会话下方那条 todo 清单）：宿主槽位目录写明
          //     「复用 shipped id 即占据该格并替换它」；但 list 槽禁止同 id 同 priority 重复注册
          //     （会抛 already has an entry with id），必须用更低的 priority 抢占该格
          //     （宿主提示：register at a different priority to shadow it, lowest renders）。
          //     开关关闭（或胶囊本身被关掉）时注销本条目，把该格还给官方 ——
          //     否则会组合出「任务清单彻底没有入口」的死角。
          const disposeTodoSlot = ctx.slots.inject('conversation.input.dock', () => {
            let disposeEntry = null;
            const sync = () => {
              try {
                const want =
                  readBoolPref(PREF_KEYS.hideOfficialTodo, true) && readBoolPref(PREF_KEYS.capsuleEnabled, true);
                if (want && !disposeEntry) {
                  disposeEntry = ctx.slots.register(
                    { name: 'conversation.input.dock', id: 'todo', priority: -1, label: 'Cockpit (hide official todo)' },
                    () => null,
                  );
                } else if (!want && disposeEntry) {
                  disposeEntry();
                  disposeEntry = null;
                }
              } catch (e) {
                // 注册失败（例如已有第三方也用 priority -1 占了 todo 格）不能把异常甩进
                // pref 通知链，否则设置页其它开关会连锁失效。
                console.warn(LOG, 'hide official todo failed:', e?.message ?? e);
              }
            };
            sync();
            const unsubTodo = subscribePref(sync);
            return () => {
              if (unsubTodo) unsubTodo();
              if (disposeEntry) disposeEntry();
            };
          });
          ctx.effect(() => disposeTodoSlot, 'dsh-cockpit-composer: hide official todo slot');
      } catch (e) { console.warn(LOG, "hide todo slot failed", e); }
      // 图片草稿保留：conversation.input.dock 隐形观察者（照元包 features/40.js:236-254）
      try {
        claimSlot(ctx, `${NS}-draft-keeper`, () => {
          const dispose = ctx.slots.inject('conversation.input.dock', () =>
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
          ctx.effect(() => dispose, 'dsh-cockpit-composer: draft keeper slot');
        }, 'composer');
      } catch (e) { console.warn(LOG, 'draft keeper slot failed', e); }
      // 队列保险箱：conversation.input.dock 按 id 去重注册（与 suite 同名，装 suite 时去重）。
      // 能力与 suite/40.js 的 queue-vault slot 逐项一致；remoteFace 走本地 helper，杜绝 ReferenceError。
      try {
        claimSlot(ctx, `${NS}-queue-vault`, () => {
          const dispose = ctx.slots.inject('conversation.input.dock', () =>
            ctx.slots.register(
              {
                name: 'conversation.input.dock',
                id: `${NS}-queue-vault`,
                order: 10,
                label: 'Cockpit queue vault',
                inject: (sessionId) => {
                  const rf = remoteFace();
                  const sessions = () => readService(ctx, 'sessions');
                  const face = () => {
                    const svc = sessions();
                    const binding = svc && typeof svc.binding === 'function' ? svc.binding(sessionId) : null;
                    return binding && binding.session ? binding.session : null;
                  };
                  return {
                    sessionId,
                    // 队列行「⑂ 分叉」用：sessions 服务（fork/using）与源会话取用函数
                    sessionService: sessions,
                    sourceFace: face,
                    // 真·重新入队：session.prompt(content, 'queue') → 服务端 agent.followup → inbox next-turn
                    submitQueue: (content, mode) => {
                      const s = face();
                      if (!s || typeof s.prompt !== 'function') throw new Error('session unavailable');
                      return s.prompt(content, mode);
                    },
                    // 带图消息先把 durable 附件读回 Uint8Array，再转 base64 塞进 content
                    readImage: (attachment) => {
                      const s = face();
                      if (!s || typeof s.readAttachment !== 'function') throw new Error('session unavailable');
                      return s.readAttachment(attachment);
                    },
                    // 放回前的保险：让宿主重拉一次投影，确认队列是不是真的丢了
                    refreshProjections: (id) => {
                      const svc = sessions();
                      return svc && typeof svc.refreshProjections === 'function'
                        ? svc.refreshProjections(id || sessionId)
                        : Promise.resolve();
                    },
                    // 拖拽整行重排：调 host 半 reorderQueue(sessionId, orderJson)。
                    // 未重启的旧宿主没有该 RPC → canReorder=false，组件不注入把手（优雅缺席）。
                    reorderQueue: async (ids) => {
                      const remote = rf || remoteFace();
                      if (!remote || typeof remote.reorderQueue !== 'function') throw new Error('reorder unavailable');
                      const res = await remote.reorderQueue(sessionId, JSON.stringify(ids));
                      return typeof unwrapRemote === 'function' ? unwrapRemote(res) : res;
                    },
                    canReorder: !!(rf && typeof rf.reorderQueue === 'function'),
                    // 读取该会话「已发出的用户消息文本」（eventSource 里的 user/message 事件），
                    // 供重启后核对「可放回」条目是否其实早已发送，避免误报。
                    readTranscript: () => {
                      const svc = sessions();
                      const binding = svc && typeof svc.binding === 'function' ? svc.binding(sessionId) : null;
                      const es = binding && binding.eventSource;
                      if (!es || typeof es.getSnapshot !== 'function') return [];
                      let snap = null;
                      try { snap = es.getSnapshot(); } catch (_) { return []; }
                      const entries = snap && Array.isArray(snap.entries) ? snap.entries : [];
                      const out = [];
                      for (const e of entries) {
                        if (!e || e.type !== 'event' || !e.event) continue;
                        const ev = e.event;
                        if (ev.type !== 'user/message' || !ev.data) continue;
                        const text = qvContentText(ev.data.content);
                        if (text) out.push(text);
                      }
                      return out;
                    },
                  };
                },
              },
              (props) => h(QueueVault, {
                useProjection: props && props.useProjection,
                sessionId: props && props.sessionId,
                submitQueue: props && props.submitQueue,
                readImage: props && props.readImage,
                refreshProjections: props && props.refreshProjections,
                reorderQueue: props && props.reorderQueue,
                canReorder: props && props.canReorder,
                sessionService: props && props.sessionService,
                readTranscript: props && props.readTranscript,
                sourceFace: props && props.sourceFace,
                getConversation: () => getConversation(ctx),
                getInputActions: () => (props && props.inputActions) || inputActionsMap.get(props && props.sessionId),
              }),
            ),
          );
          ctx.effect(() => dispose, 'dsh-cockpit-composer: queue vault slot');
        }, 'composer');
      } catch (e) { console.warn(LOG, 'queue vault slot failed', e); }
      // 文内图片位置标记：conversation.input.dock 再挂一个渲染 null 的观察者（与 keeper 不同 id 并存）。
      // 监听 attachmentIds 变化 → 新增图片在光标处插 [图片N]、删图片删标记并顺延重编号。
      try {
        claimSlot(ctx, `${NS}-image-marker`, () => {
          const dispose = ctx.slots.inject('conversation.input.dock', () =>
            ctx.slots.register(
              {
                name: 'conversation.input.dock',
                id: `${NS}-image-marker`,
                order: 12,
                label: 'Cockpit image position marker',
                inject: (sessionId) => ({ sessionId }),
              },
              (props) => h(ImageMarkerObserver, {
                ctx,
                sessionId: props && props.sessionId,
                useInput: props && props.useInput,
                inputActions: props && props.inputActions,
                input: props && props.input,
              }),
            ),
          );
          ctx.effect(() => dispose, 'dsh-cockpit-composer: image marker slot');
        }, 'composer');
      } catch (e) { console.warn(LOG, 'image marker slot failed', e); }
    }

    function register(ctx) {
      // 先注册设置项数据（无条件，装 suite 时也注册，为聚合页共用渲染铺路）。
      registerComposerSections();
      // 聚合包在场就让位（聚合包 features/40.js 已装配全部 composer）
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
          console.info(LOG, '聚合包已提供 composer 装配，跳过独立注册');
          return;
        }
      } catch (e) { /* 独立安装，继续 */ }
      startComposerSyncs(ctx);
      registerComposerSlots(ctx);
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
