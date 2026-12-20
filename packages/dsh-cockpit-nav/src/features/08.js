    // ---------- 会话历史消息（按钮弹框 + 输入框 ↑/↓ 调历史） ----------
    // 数据源：直接读会话事件源里所有 user/message 事件（与 QueueVault.readTranscript 同链路），
    // 不受 DOM 虚拟化/分页影响，天然按发送顺序；文本用 qvContentText 把 content blocks 拼成字符串。

    /** 某元素所在会话的 sessionId：右侧宿主会话 / 本插件镜像列各读自己的属性，主区退回当前视图会话。 */
    function navSessionIdFor(el) {
      if (el && typeof el.closest === 'function') {
        const hostPane = el.closest('[data-sidebar-right-session]');
        if (hostPane) {
          const v = hostPane.getAttribute('data-sidebar-right-session');
          if (v) return v;
        }
        const mt = el.closest(`[data-${NS}-mirror-tab]`);
        if (mt) {
          const v = mt.getAttribute(`data-${NS}-mirror-session`);
          if (v) return v;
        }
      }
      const svc = readService(moduleCtx, 'sessions');
      let snap = null;
      try { snap = svc && svc.list && typeof svc.list.getSnapshot === 'function' ? svc.list.getSnapshot() : null; } catch (_) { snap = null; }
      return viewSessionStore.value || mainViewSessionId(snap) || null;
    }

    /** 读本会话「我发过的全部消息」文本，按发送顺序（旧→新）。 */
    function navReadUserMessages(sessionId) {
      const svc = readService(moduleCtx, 'sessions');
      if (!svc || typeof svc.binding !== 'function' || !sessionId) return [];
      let binding = null;
      try { binding = svc.binding(sessionId); } catch (_) { binding = null; }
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
        // 只保留用户真实输入：跳过记忆注入 / 系统提示 / 运行时上下文 / 技能目录 / 时间戳等合成消息。
        const src = ev.data.source;
        if (src && src.kind && src.kind !== 'user') continue;
        let text = qvContentText(ev.data.content);
        if (!text) {
          const blocks = Array.isArray(ev.data.content) ? ev.data.content : [];
          const hasImage = blocks.some((b) => b && (b.type === 'image' || b.type === 'image_ref' || b.type === 'attachment' || b.type === 'file'));
          if (hasImage) text = t('navHistory.image');
        }
        if (text) out.push(text);
      }
      return out;
    }

    /** 背景把更早历史页加载进事件窗口，保证「所有消息」完整；返回是否真的加载了新页。 */
    async function navLoadAllHistory(sessionId) {
      const svc = readService(moduleCtx, 'sessions');
      if (!svc || typeof svc.binding !== 'function' || !sessionId) return false;
      let binding = null;
      try { binding = svc.binding(sessionId); } catch (_) { binding = null; }
      const sess = binding && binding.session;
      const es = binding && binding.eventSource;
      if (!sess || typeof sess.loadOlder !== 'function' || !es || typeof es.getSnapshot !== 'function') return false;
      let guard = 0;
      let progressed = false;
      try {
        while (guard++ < 60) {
          const snap = es.getSnapshot();
          if (!snap || !snap.hasMore) break;
          await sess.loadOlder();
          progressed = true;
        }
      } catch (_) { /* 加载失败则退回当前已载入部分 */ }
      return progressed;
    }

    /** 归一化文本用于「用户是否改过」比较：去掉零宽字符与全部空白（输入框回填会丢换行/空格，只比可见字符）。 */
    function navNormText(s) {
      return String(s == null ? '' : s).replace(/\u200B/g, '').replace(/\s+/g, '');
    }

    function navComposerEditable(contentEl) {
      const scope = contentEl || activeChatContent() || (typeof document !== 'undefined' ? document : null);
      if (!scope || typeof scope.querySelector !== 'function') return null;
      let card = scope.querySelector(NAV_COMPOSER_SELECTOR);
      if (!card && !contentEl && typeof document !== 'undefined') card = document.querySelector(NAV_COMPOSER_SELECTOR);
      let ed = card ? card.querySelector('[contenteditable="true"]') : null;
      if (!ed && card && card.isContentEditable) ed = card;
      return ed || null;
    }

    /** 用一段文本「整段替换」输入框内容（保留 React 受控：走 execCommand 或回退 textContent+input 事件）。 */
    function navReplaceComposerText(editable, text, sessionId) {
      const value = text == null ? '' : String(text);
      // 优先用宿主官方 InputActions.setDraft：它直接改输入框「草稿模型」，受控编辑器会正确重渲染，
      // 比 execCommand / textContent 在「多行、替换已有内容」场景可靠得多（实测那两种会 no-op 或 append）。
      // 跨包显式钩子（方案 C）：inputActionsMap 归 search 包，nav 独立安装时从 window 读同一张表。
      const actionMap = (typeof window !== 'undefined' && window.__dshCockpitInputActions) || inputActionsMap;
      const actions = sessionId && actionMap ? actionMap.get(sessionId) : null;
      if (actions && typeof actions.setDraft === 'function') {
        try { actions.setDraft(value); } catch (_) { /* 忽略 */ }
        try { if (editable) editable.focus(); } catch (_) { /* 忽略 */ }
        return;
      }
      // 兜底：没有 InputActions 时（boot 直开、宿主 shell 未就绪）直接写 contenteditable。
      if (!editable) return;
      try { editable.focus(); } catch (_) { /* 忽略 */ }
      let done = false;
      try {
        const sel = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(editable);
        if (sel) { sel.removeAllRanges(); sel.addRange(range); }
        if (value) {
          try { done = document.execCommand('insertText', false, value); } catch (_) { done = false; }
        } else {
          try { document.execCommand('delete'); } catch (_) { /* 忽略 */ }
          done = true;
        }
      } catch (_) { done = false; }
      if (!done) {
        try {
          editable.textContent = value;
          editable.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }));
        } catch (_) { /* 忽略 */ }
      }
      try {
        const sel = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(editable);
        range.collapse(false);
        if (sel) { sel.removeAllRanges(); sel.addRange(range); }
      } catch (_) { /* 忽略 */ }
    }

    let navHistoryPop = null;
    let navHistoryRootEl = null;
    let navHistoryBtn = null;
    let navHistoryCloseTimer = null;
    let navHistoryPinned = false;

    function navEnsureHistoryPop() {
      if (navHistoryPop && navHistoryPop.isConnected) return navHistoryPop;
      const pop = document.createElement('div');
      pop.className = `${NS}-nav-history-pop`;
      pop.setAttribute('role', 'dialog');
      pop.dataset.on = '0';
      pop.addEventListener('mouseenter', () => {
        if (navHistoryCloseTimer) { clearTimeout(navHistoryCloseTimer); navHistoryCloseTimer = null; }
      });
      pop.addEventListener('mouseleave', () => scheduleNavHistoryClose());
      document.body.appendChild(pop);
      navHistoryPop = pop;
      return pop;
    }

    function navRenderHistoryPop(contentEl) {
      const pop = navEnsureHistoryPop();
      const sessionId = navSessionIdFor(contentEl);
      const messages = navReadUserMessages(sessionId);
      pop.textContent = '';
      const head = document.createElement('div');
      head.className = `${NS}-nav-history-head`;
      head.textContent = t('navHistory.title');
      pop.appendChild(head);
      let list = null;
      if (!messages.length) {
        const empty = document.createElement('div');
        empty.className = `${NS}-nav-history-empty`;
        empty.textContent = t('navHistory.empty');
        pop.appendChild(empty);
      } else {
        list = document.createElement('div');
        list.className = `${NS}-nav-history-list`;
        messages.forEach((text) => {
          const row = document.createElement('button');
          row.type = 'button';
          row.className = `${NS}-nav-history-item`;
          row.textContent = text;
          row.title = text;
          row.addEventListener('click', () => {
            navReplaceComposerText(navComposerEditable(contentEl), text, navSessionIdFor(contentEl));
            closeNavHistory(true);
          });
          list.appendChild(row);
        });
        pop.appendChild(list);
      }
      try { if (list) list.scrollTop = list.scrollHeight; } catch (_) { /* 忽略 */ }
      return pop;
    }

    function openNavHistory(contentEl, btn) {
      if (!readNavHistory()) return;
      const sessionId = navSessionIdFor(contentEl);
      const pop = navRenderHistoryPop(contentEl);
      navHistoryRootEl = contentEl;
      navHistoryBtn = btn;
      pop.dataset.on = '1';
      positionNavHistory(btn);
      // 若还有更早历史未载入，后台补齐后重建列表，保证「所有消息」完整。
      const svc = readService(moduleCtx, 'sessions');
      let es = null;
      try { const b = svc && typeof svc.binding === 'function' ? svc.binding(sessionId) : null; es = b && b.eventSource; } catch (_) { es = null; }
      let hasMore = false;
      try { const s = es && typeof es.getSnapshot === 'function' ? es.getSnapshot() : null; hasMore = !!(s && s.hasMore); } catch (_) { hasMore = false; }
      if (hasMore) {
        navLoadAllHistory(sessionId).then((changed) => {
          if (!changed) return;
          if (navHistoryPop !== pop || pop.dataset.on !== '1' || navHistoryRootEl !== contentEl) return;
          navRenderHistoryPop(contentEl);
          positionNavHistory(btn);
        });
      }
    }

    function positionNavHistory(btn) {
      const pop = navHistoryPop;
      if (!pop || !btn) return;
      const r = btn.getBoundingClientRect();
      const vw = (typeof window !== 'undefined' && Number(window.innerWidth)) || 1280;
      const vh = (typeof window !== 'undefined' && Number(window.innerHeight)) || 800;
      const maxH = Math.max(160, Math.min(420, Math.round(r.top) - 24));
      pop.style.maxHeight = `${maxH}px`;
      const pw = pop.offsetWidth || 320;
      const ph = pop.offsetHeight || Math.min(maxH, 240);
      let left = Math.round(r.right - pw);
      let top = Math.round(r.top - 8 - ph);
      if (top < 8) top = Math.round(r.bottom + 8);
      left = Math.max(8, Math.min(left, vw - pw - 8));
      top = Math.max(8, Math.min(top, vh - ph - 8));
      pop.style.left = `${left}px`;
      pop.style.top = `${top}px`;
      try { refreshNavHistoryContrast(pop); } catch (e) { /* ignore */ }
    }

    function scheduleNavHistoryClose() {
      if (navHistoryPinned) return;
      if (navHistoryCloseTimer) clearTimeout(navHistoryCloseTimer);
      navHistoryCloseTimer = setTimeout(() => { navHistoryCloseTimer = null; closeNavHistory(false); }, 220);
    }

    function closeNavHistory(force) {
      if (navHistoryCloseTimer) { clearTimeout(navHistoryCloseTimer); navHistoryCloseTimer = null; }
      if (navHistoryPinned && !force) return;
      navHistoryPinned = false;
      navHistoryRootEl = null;
      navHistoryBtn = null;
      if (navHistoryPop) navHistoryPop.dataset.on = '0';
    }

    function navHistoryOnOutside(ev) {
      if (!navHistoryPop || navHistoryPop.dataset.on !== '1') return;
      const tgt = ev.target;
      if (navHistoryPop.contains(tgt)) return;
      if (tgt && tgt.closest && tgt.closest(`.${NS}-nav-history-btn`)) return;
      closeNavHistory(true);
    }

    // 输入框 ↑/↓ 调历史：只在「输入框为空」或「正在浏览历史」时接管，平时不打断光标/多行编辑。
    // 用「距最新条数」pos 记录位置（pos=0 表示最新一条，越大越旧）：异步补齐更早历史时旧消息只往数组头部加，
    // pos 天然稳定，不会像绝对索引那样被前端插入的历史顶错位。
    let navKeyHist = null;
    function navKeyHistoryOnKeydown(ev) {
      if (!readNavKeyHistory()) return;
      if (ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown') return;
      if (ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
      // 归一化到输入框根 contenteditable（事件 target 可能是里面的 <p>/文本节点）
      let editable = ev.target;
      if (editable && typeof editable.closest === 'function') {
        const root = editable.closest('[contenteditable="true"]');
        if (root) editable = root;
      }
      if (!editable || !editable.isContentEditable) return;
      if (!editable.closest || !editable.closest('[data-composer-card]')) return;
      const contentEl = editable.closest('[data-conversation-content]') || editable;
      const trimmed = navNormText(editable.innerText || editable.textContent || '');
      // 用户中途改过字就退出历史态（当前指向的消息与输入框内容不一致）
      if (navKeyHist) {
        if (navKeyHist.contentEl !== contentEl) navKeyHist = null;
        else {
          const cur = navKeyHist.messages[navKeyHist.messages.length - 1 - navKeyHist.pos];
          if (cur != null && navNormText(cur) !== trimmed) navKeyHist = null;
        }
      }
      if (ev.key === 'ArrowUp') {
        if (!navKeyHist) {
          if (trimmed !== '') return; // 非空：让光标正常上移
          const sid = navSessionIdFor(contentEl);
          const messages = navReadUserMessages(sid);
          if (!messages.length) return;
          navKeyHist = { contentEl, messages, pos: 0, draft: '' };
          ev.preventDefault();
          ev.stopPropagation();
          // 首次 ↑ 显示最新一条
          navReplaceComposerText(editable, messages[messages.length - 1], sid);
          // 后台补齐更早历史：旧消息只往数组头部加，pos 不变；只更新数组并夹紧 pos。
          navLoadAllHistory(sid).then((changed) => {
            if (!changed || !navKeyHist || navKeyHist.contentEl !== contentEl) return;
            const filled = navReadUserMessages(sid);
            if (filled.length > navKeyHist.messages.length) {
              navKeyHist.messages = filled;
              if (navKeyHist.pos > filled.length - 1) navKeyHist.pos = filled.length - 1;
            }
          });
          return;
        }
        // 继续向更旧方向：pos+1，到最旧夹紧
        if (navKeyHist.pos >= navKeyHist.messages.length - 1) {
          ev.preventDefault();
          ev.stopPropagation();
          return;
        }
        navKeyHist.pos += 1;
        ev.preventDefault();
        ev.stopPropagation();
        navReplaceComposerText(editable, navKeyHist.messages[navKeyHist.messages.length - 1 - navKeyHist.pos], navSessionIdFor(contentEl));
        return;
      }
      // ArrowDown：不在历史态就让光标正常下移
      if (!navKeyHist) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (navKeyHist.pos <= 0) {
        // 已到最新，再往下就恢复原始草稿并退出历史态
        const draft = navKeyHist.draft || '';
        navKeyHist = null;
        navReplaceComposerText(editable, draft, navSessionIdFor(contentEl));
        return;
      }
      navKeyHist.pos -= 1;
      navReplaceComposerText(editable, navKeyHist.messages[navKeyHist.messages.length - 1 - navKeyHist.pos], navSessionIdFor(contentEl));
    }

    let navArrowsRO = null;
    let navArrowsCardRO = null;
    const navArrowsCardObserved = new Set();
    let navArrowsMO = null;
    let navArrowsTimer = null;
    let navArrowsOn = false;
    let navArrowsSig = '';
    let navArrowsOnResize = null;
    let navArrowsOnScroll = null;
    let navArrowsRetryTimer = null;
    let navArrowsRetryCount = 0;
    // 平滑滚动进行中的「去抖锁」：动画没结束时再点会按动画中的位置重新算锚点，
    // 结果一次跨两格（实机反馈「现在可能跳多格」）。锁住这一下，保证一次点击严格走一格。
    let navArrowsJumping = false;
    let navArrowsJumpTimer = null;

    // 空白态判定：容器里一条「我发的消息」都没有（新建会话 / 欢迎页）就没什么可跳转的，
    // 导航箭头不该出现。一旦发/收到内容、出现用户行，sig 里 m1 变化会把箭头唤回来。
    function navHasMessages(contentEl) {
      if (!contentEl || typeof contentEl.querySelector !== 'function') return false;
      return !!contentEl.querySelector(NAV_USER_ROW_SELECTOR);
    }

    function navArrowsSigText() {
      if (!readNavArrows() && !readNavHistory()) return 'off';
      // 每个可见会话容器都要探测：主会话 + 并排镜像列各有一套输入框/正文列，
      // 任一容器发生切会话、列宽变化、多行输入时都得重新贴。
      const parts = navContainers().map((el) => {
        const col = navColumnRect(el);
        const cr = navComposerRect(el);
        const k = col ? String(Math.round(col.right)) : 'nocol';
        const c = cr ? `${Math.round(cr.right)}|${Math.round(cr.top)}|${Math.round(cr.height)}` : 'nocard';
        // 把「是否有已发消息」也纳入签名：空白态→有消息时 rect 可能不变，靠 m 翻转触发重算
        const m = navHasMessages(el) ? 'm1' : 'm0';
        return `${k}|${c}|${m}`;
      });
      return parts.length ? `${parts.length}|${parts.join(';')}` : 'off';
    }

    function scheduleNavArrowsSync() {
      if (navArrowsTimer) clearTimeout(navArrowsTimer);
      navArrowsTimer = setTimeout(() => {
        navArrowsTimer = null;
        navArrowsSig = navArrowsSigText();
        syncNavArrows();
      }, CONTENT_ALIGN_DEBOUNCE_MS);
    }

    // 逐帧跟随：右侧栏拖拽会连续改输入框宽度，若只靠 180ms 去抖，箭头会明显滞后。
    // 直接盯住每个会话的输入框卡片，尺寸一帧一变就零延迟重贴（ResizeObserver 在绘制前回调）。
    function navArrowsObserveComposerCards() {
      if (!navArrowsCardRO) return;
      const next = new Set();
      for (const el of navContainers()) {
        const card = el && typeof el.querySelector === 'function' ? el.querySelector(NAV_COMPOSER_SELECTOR) : null;
        if (card) next.add(card);
      }
      for (const card of navArrowsCardObserved) {
        if (!next.has(card) || !card.isConnected) {
          try { navArrowsCardRO.unobserve(card); } catch (_) { /* 忽略 */ }
          navArrowsCardObserved.delete(card);
        }
      }
      for (const card of next) {
        if (navArrowsCardObserved.has(card)) continue;
        try {
          navArrowsCardRO.observe(card);
          navArrowsCardObserved.add(card);
        } catch (_) { /* 忽略 */ }
      }
    }

    function startNavArrowsWatch() {
      if (navArrowsOn || typeof document === 'undefined') return;
      navArrowsOn = true;
      navArrowsSig = navArrowsSigText();
      navArrowsOnResize = () => {
        navArrowsSig = navArrowsSigText();
        syncNavArrows();
        if (navHistoryPop && navHistoryPop.dataset.on === '1' && navHistoryBtn) positionNavHistory(navHistoryBtn);
      };
      navArrowsOnScroll = () => {
        // 滚动只影响纵向位置，逐个容器重贴；root 数量等于可见会话数，代价可忽略
        for (const [contentEl, root] of navArrowsRoots) {
          if (root && root.isConnected && root.dataset.on === '1') positionNavArrows(root, contentEl);
        }
        if (navHistoryPop && navHistoryPop.dataset.on === '1' && navHistoryBtn) positionNavHistory(navHistoryBtn);
      };
      if (typeof ResizeObserver !== 'undefined' && document.documentElement) {
        navArrowsRO = new ResizeObserver(navArrowsOnResize);
        try { navArrowsRO.observe(document.documentElement); } catch (_) { /* 忽略 */ }
        // 拖右侧栏边界时视口不变、窗口 resize 不触发，只有输入框卡片自己在变形；
        // 单独盯卡片并「零延迟」重贴，避免走上面的 180ms 去抖造成箭头滞后。
        navArrowsCardRO = new ResizeObserver(() => {
          for (const [contentEl, root] of navArrowsRoots) {
            if (root && root.isConnected) positionNavArrows(root, contentEl);
          }
          navArrowsSig = navArrowsSigText();
        });
      }
      if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('resize', navArrowsOnResize);
        // 捕获阶段：会话滚动发生在内层 [data-conversation-scroll]，冒泡不到 window
        window.addEventListener('scroll', navArrowsOnScroll, true);
      }
      if (typeof MutationObserver !== 'undefined' && document.body) {
        // 只在「导航条出现/消失/移动」时响应；自己增删 root / 写 left-top 不改变 sig，不会自激。
        // 连 style/class 属性一起看：宿主若用内联 display 切换导航条，childList 是抓不到的。
        navArrowsMO = new MutationObserver(() => {
          const sig = navArrowsSigText();
          if (sig === navArrowsSig) return;
          navArrowsSig = sig;
          scheduleNavArrowsSync();
        });
        navArrowsMO.observe(document.body, {
          childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'],
        });
      }
      // 输入框 ↑/↓ 调历史（捕获阶段，早于宿主/编辑器处理；仅空框或历史浏览态才 preventDefault）
      if (typeof document !== 'undefined' && document.addEventListener) {
        document.addEventListener('keydown', navKeyHistoryOnKeydown, true);
        document.addEventListener('mousedown', navHistoryOnOutside, true);
      }
      navArrowsObserveComposerCards();
    }

    function stopNavArrowsWatch() {
      if (!navArrowsOn) return;
      navArrowsOn = false;
      cancelNavArrowsPending(); // 关开关时不能留着「等加载更早」的挂起状态与计时器
      clearNavArrowsPins(); // 落点保卫钉也随开关一起停；降级态不清（见 syncNavArrows）
      if (navArrowsTimer) { clearTimeout(navArrowsTimer); navArrowsTimer = null; }
      if (navArrowsRetryTimer) { clearTimeout(navArrowsRetryTimer); navArrowsRetryTimer = null; }
      navArrowsRetryCount = 0;
      if (navArrowsRO) { navArrowsRO.disconnect(); navArrowsRO = null; }
      if (navArrowsCardRO) { navArrowsCardRO.disconnect(); navArrowsCardRO = null; }
      navArrowsCardObserved.clear();
      if (navArrowsMO) { navArrowsMO.disconnect(); navArrowsMO = null; }
      // 开关关掉时把每套箭头一起摘掉，宿主原生 ∨ 随样式清空自动恢复
      for (const root of navArrowsRoots.values()) {
        if (root && root.isConnected) root.remove();
      }
      navArrowsRoots.clear();
      if (typeof window !== 'undefined' && window.removeEventListener) {
        if (navArrowsOnResize) window.removeEventListener('resize', navArrowsOnResize);
        if (navArrowsOnScroll) window.removeEventListener('scroll', navArrowsOnScroll, true);
      }
      if (typeof document !== 'undefined' && document.removeEventListener) {
        document.removeEventListener('keydown', navKeyHistoryOnKeydown, true);
        document.removeEventListener('mousedown', navHistoryOnOutside, true);
      }
      navKeyHist = null;
      closeNavHistory(true);
      navArrowsOnResize = null;
      navArrowsOnScroll = null;
    }

    function syncNavArrows() {
      if (typeof document === 'undefined') return;
      const arrowsOn = readNavArrows();
      const historyOn = readNavHistory();
      const keyHistoryOn = readNavKeyHistory();
      // 三个能力任一开启都需要常驻观察器（键盘调历史也要挂 keydown；浮层按各自开关决定挂不挂）
      const enabled = arrowsOn || historyOn || keyHistoryOn;
      // 开关开着就常驻观察器：降级态（导航条被宿主 @container 藏了 / 轮次不足）也要盯着它
      // 什么时候回来，否则用户拉宽窗口后箭头永远不接管，宿主 ∨ 倒是一直在。
      // 只有开关真的关掉才整体停观察器，做到「关掉零注入零监听」。
      if (enabled) { startNavArrowsWatch(); navArrowsObserveComposerCards(); }
      else stopNavArrowsWatch();
      let styleEl = document.getElementById(NAV_ARROWS_STYLE_ID);
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = NAV_ARROWS_STYLE_ID;
        document.head.appendChild(styleEl);
      }
      // 只有箭头开关开时才隐藏宿主原生 ∨；历史按钮不需要接管宿主 ∨
      const css = navArrowsStyleText(arrowsOn);
      if (styleEl.textContent !== css) styleEl.textContent = css;
      if (!enabled) {
        // 降级态只摘按钮、不停观察器；先摘再更新 sig，避免自己的 DOM 变更触发无意义重算。
        // 不清挂起状态（cancelNavArrowsPending）：导航条会随「加载更早」重渲染而瞬时消失，
        // 这里的 cancel 会把落点保卫整条链路（MO + pins）误杀（实机 trace：位置停在
        // 纯宿主补偿位再不动）。挂起状态只随「开关关闭」（stopNavArrowsWatch）清理。
        for (const root of navArrowsRoots.values()) {
          if (root && root.isConnected) root.remove();
        }
        navArrowsRoots.clear();
      } else {
        // 只有箭头或历史按钮需要时才维护浮层 root；仅「键盘调历史」开启时不需要任何浮层。
        const needRoots = arrowsOn || historyOn;
        if (!needRoots) {
          for (const [contentEl, root] of navArrowsRoots) {
            if (root && root.isConnected) root.remove();
            navArrowsRoots.delete(contentEl);
          }
        } else {
        // 逐容器挂载：并排镜像列即使窄到触发宿主 @container 把导航条藏了，也要有自己的箭头，
        // 否则右侧会话永远没有 ↑↓（实机截图反馈的 bug）。
        const containers = navContainers();
        const alive = new Set(containers);
        for (const [contentEl, root] of navArrowsRoots) {
          if (alive.has(contentEl) && contentEl.isConnected) continue;
          if (root && root.isConnected) root.remove();
          navArrowsRoots.delete(contentEl);
        }
        let needRetry = false;
        for (const contentEl of containers) {
          // 没有输入框也没有正文列 = 还没挂载完，等下一轮 sig 变化再挂
          if (!navComposerRect(contentEl) && !navColumnRect(contentEl)) { needRetry = true; continue; }
          // 空白态（新建会话 / 一条消息都没发）不挂箭头：没有可跳转的目标，纯属多余。
          // 已存在的残留 root 一并摘掉，等出现用户行后由 sig 变化重新挂上。
          if (!navHasMessages(contentEl)) {
            const stale = navArrowsRoots.get(contentEl);
            if (stale && stale.isConnected) stale.remove();
            navArrowsRoots.delete(contentEl);
            continue;
          }
          const root = navArrowsRoot(contentEl);
          // 两个按钮各自独立开关：箭头按 arrowsOn、历史按钮按 historyOn，隐藏的按钮用 display:none，
          // 组高在 positionNavArrows 里按可见按钮数重算，保证纵向始终贴着输入框。
          for (const btn of Array.prototype.slice.call(root.children)) {
            if (!btn) continue;
            if (btn.dataset && btn.dataset.role === 'history') btn.style.display = historyOn ? '' : 'none';
            else btn.style.display = arrowsOn ? '' : 'none';
          }
          if (!positionNavArrows(root, contentEl, navArrowsRetryCount >= 8)) needRetry = true;
        }
        if (needRetry && !navArrowsRetryTimer && navArrowsRetryCount < 20) {
          // 切会话那一瞬容器可能还没量出坐标：50ms 后补一次定位，避免箭头永远藏着。
          navArrowsRetryTimer = setTimeout(() => {
            navArrowsRetryTimer = null;
            navArrowsRetryCount += 1;
            syncNavArrows();
          }, 50);
        } else if (!needRetry) {
          navArrowsRetryCount = 0;
        }
        }
      }
      if (navArrowsOn) navArrowsSig = navArrowsSigText();
      // 定位完成后立即按当前壁纸给三枚按钮上/更新图标墨色（首帧即正确，不等 800ms 轮询）。
      try { refreshNavArrowContrast(); } catch (e) { /* ignore */ }
    }
    prefListeners.add(syncNavArrows);
