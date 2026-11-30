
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

    // ============ 06.js（够用版）：隐藏 DeepSeek 官方账号 / API 模型组 ============
    // 原文 features/06.js:11-83；只搬模型组隐藏，spinStyle/tabStyle 属 theme 包。
    const MODEL_HIDE_STYLE_ID = `${NS}-model-hide-style`;
    const CARD_HIDE_ATTR = `data-${NS}-provider`;
    const PROVIDER_CARD_NAMES = {
      'deepseek-account': ['DeepSeek Account', 'DeepSeek 账号'],
      'deepseek-official': ['DeepSeek'],
    };
    function tagSettingsProviderCards() {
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
      if (!css) { if (el) el.remove(); return; }
      if (!el) {
        el = document.createElement('style');
        el.id = MODEL_HIDE_STYLE_ID;
        document.head.appendChild(el);
      }
      if (el.textContent !== css) el.textContent = css;
    }
    // 原文 prefListeners.add(syncModelHide) → 改走延迟订阅队列（factory 顶层不能碰 subscribePref）
    subPref(syncModelHide);

    // ============ 39.js（直接搬）：图片草稿跨会话保留 / 重启修复 ============
    const EMPTY_IDS = [];
    const draftFileVault = new Map();  // sessionId -> File[]（切走时暂存，切回重建）
    const keeperRebinders = new Set(); // 已挂载 keeper 的重绑定回调，boot 变更时统一触发

    // 刷新页面会丢掉内存里的附件对象，按会话把它们持久化到 IndexedDB。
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
