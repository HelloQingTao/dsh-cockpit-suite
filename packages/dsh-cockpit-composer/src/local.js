// @@stmt:0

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
// @@stmt:1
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
