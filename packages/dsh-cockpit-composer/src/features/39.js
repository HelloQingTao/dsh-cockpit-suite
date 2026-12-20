    // ---------- 图片草稿跨会话保留 / 重启修复（conversation.input.dock 隐形观察者） ----------
    // 背景：宿主把输入框附件（浏览器 File 对象）挂在 ConversationController.draftAttachments，
    // 切走会话时该会话的输入 shell 被销毁并把附件 release 掉，而草稿只持久化文本（DraftSnapshot
    // 不含 attachments）→ 切回来图片就没了（Bug①）。另外宿主重启后 staged receipt 全失效
    // （FILE_NOT_STAGED），浏览器却还揣着旧的 receipt → 发送报「图片没有上传」（Bug②）。
    // 修法：在会话作用域挂一个渲染 null 的观察者，记下未发送的图片 File，切回时用
    // conversation.createDrafts 重建并 addAttachments；再把图片的 upload 记录丢掉，
    // 让发送改走「图片无 upload → 内联 base64」分支（不需要 receipt），彻底绕开重启失效。
    const EMPTY_IDS = [];
    const draftFileVault = new Map();  // sessionId -> File[]（切走时暂存，切回重建）
    const keeperRebinders = new Set(); // 已挂载 keeper 的重绑定回调，boot 变更时统一触发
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
