    // ---------- 会话内容对齐（功能 F：默认 / 左对齐） ----------
    // 用户 2026-11-10 拍板 v4：下拉仍只有「默认 / 左对齐」两项。
    //  · 默认：宿主原生居中，零注入、零监听、零副作用
    //  · 左对齐：消息列与输入框一起贴左，右侧宽度按「胶囊开合」自动调整 ——
    //    胶囊没展开 → 铺满到右侧安全边距；胶囊张开了 → 退到面板左缘外留出展示空间
    // 只在 left 时插一条独立 <style>，切回默认即清空。
    //
    // 宿主 0.2.2-rc.1 实测 CSS（dsh-client-ui-chat / -conversation）：
    //  - 正文列 .EvIC1a_column{max-width:var(--dsh-chat-content-width);width:100%;margin:0 auto}
    //  - 输入框 / todo / goal 同样是 margin:0 auto 或 align-self:center，且全都挂在
    //    [data-conversation-scroll] 里（body 的 children 只有 scrollBody + WidthControls）
    //  - 给 scrollBody 加 padding-right 收窄「可用宽度」，所有 auto 居中自然变成贴左；
    //    scrollBody 的父 body 尺寸不变，所以 JS 写在 body.parentElement 上的
    //    --dsh-conversation-column-width 不会递归变化（不能去缩 body 自身宽度，
    //    那会让 cw = clamp(680, 0.64W, 920) 收敛到 680）
    //  - 覆盖 --dsh-chat-content-width 才能真的把列拉宽；它同时驱动
    //    --dsh-composer-card-max-width，输入框自动跟着同宽
    //  - 宽度手柄是 body 的绝对定位子元素，50% 仍按整个 body 算，必须单独改 left/right；
    //    capsuleContentRight() 取的正是右手柄 rect.left - 24，绝不能 display:none
    const CONTENT_ALIGN_STYLE_ID = `${NS}-content-align`;
    const CONTENT_ALIGN_SCOPE = '[data-conversation-content][data-conversation-region="chat"]';
    const CONTENT_ALIGN_SIDE_INSET = 32; // 宿主 .EvIC1a_scroll 左右内距，列左缘 = 32
    const CONTENT_ALIGN_SCROLL_GUTTER = CONTENT_ALIGN_SIDE_INSET * 2; // 64：列容器左右内距合计
    const CONTENT_ALIGN_NAV_BAND = 40; // 宿主轮次导航条 .eGxaPq_frame 占会话区右侧 12–40px
    const CONTENT_ALIGN_NAV_BREATH = 16; // 呼吸间距：模糊间距按小幅增量取，实机目测后再微调
    const CONTENT_ALIGN_RIGHT_SAFE = CONTENT_ALIGN_NAV_BAND + CONTENT_ALIGN_NAV_BREATH; // 56：胶囊未展开时让出的右侧专用带
    const CONTENT_ALIGN_NAV_SELECTOR = 'nav[class*="_frame"]'; // 宿主 CSS Modules 类名带哈希，只认稳定后缀
    // 实机反馈修订（2026-11-11）：宿主 [data-conversation-scroll] .eGxaPq_slot{position:sticky}
    // 让 slot 宽度随我们注入的 padding-right 一起变窄，frame 的 right 因此跟着左移。
    // 推导（相对 scrollBody 左缘）：frame 左缘 = scrollW - pad - 12 - 28 = targetCw + 24，
    // 而列右缘 = 32 + targetCw = targetCw + 32 —— 两者恒差 8px（列压进导航条），
    // 所以光加大右缘留白永远不奏效，留白加多少、导航条就跟着左移多少。
    // 改法：把宿主 right 抵消并右移一截，让 frame 左缘退到 targetCw + 48，
    // 于是列右缘与导航条之间正好 16px 呼吸，frame 右边也只剩 12px、贴回窗口右缘。
    const CONTENT_ALIGN_NAV_HOST_RIGHT = 12; // 宿主 .eGxaPq_frame 的 right 原值
    const CONTENT_ALIGN_NAV_SHIFT = 24; // 右移量（也是呼吸的旋钮），实机目测后再微调
    const CONTENT_ALIGN_MIN_COLUMN = 320; // 窗口太窄就回退，不把列算成负数
    const CONTENT_ALIGN_DEBOUNCE_MS = 180; // hover 一闪而过的胶囊不触发收窄

    // 每个并排/主会话容器都有一份独立宽度：全局 querySelector 只量得到第一份，
    // 拿主会话的宽度去套镜像列必然错位，所以按容器逐个测量、逐条出规则。
    const CONTENT_ALIGN_ATTR = 'data-dsh-cockpit-align';
    let contentAlignSeq = 0;
    const contentAlignIds = new WeakMap();

    function contentAlignTargets() {
      if (typeof document === 'undefined') return [];
      return Array.prototype.slice.call(document.querySelectorAll(CONTENT_ALIGN_SCOPE));
    }

    function contentAlignSelector(contentEl) {
      let id = contentAlignIds.get(contentEl);
      if (!id) {
        contentAlignSeq += 1;
        id = String(contentAlignSeq);
        contentAlignIds.set(contentEl, id);
      }
      if (contentEl.getAttribute(CONTENT_ALIGN_ATTR) !== id) {
        contentEl.setAttribute(CONTENT_ALIGN_ATTR, id);
      }
      return `${CONTENT_ALIGN_SCOPE}[${CONTENT_ALIGN_ATTR}="${id}"]`;
    }

    function contentAlignClearAttrs() {
      if (typeof document === 'undefined') return;
      const marked = document.querySelectorAll(`[${CONTENT_ALIGN_ATTR}]`);
      for (const el of marked) el.removeAttribute(CONTENT_ALIGN_ATTR);
    }

    // 量真实布局：body 宽用于算右缘/列宽，scrollBody 宽用于算 padding-right。
    // scrollBody 是 width:auto 的块，clientWidth 只受 border-box 与滚动条影响、
    // 不随我们注入的 padding-right 变化，所以不会自激。
    function contentAlignMetricsFor(contentEl) {
      if (!contentEl) return null;
      const rectW = contentEl.getBoundingClientRect ? contentEl.getBoundingClientRect().width : 0;
      const bodyW = Number(contentEl.clientWidth) || rectW;
      const scrollEl = contentEl.querySelector('[data-conversation-scroll]');
      const scrollRectW = scrollEl && scrollEl.getBoundingClientRect
        ? scrollEl.getBoundingClientRect().width : 0;
      const scrollW = scrollEl ? (Number(scrollEl.clientWidth) || scrollRectW || bodyW) : bodyW;
      if (!(bodyW > 0) || !(scrollW > 0)) return null;
      return { bodyW, scrollW };
    }

    // 胶囊「占住了右侧空间」= 只有「固定展开」(pinned, data-pinned) 的面板才算。
    // 用户 2026-11-14 要求：悬浮临时展开时，下方正文列宽度不要动；只有固定显示才让列表占位收窄。
    // 悬浮/hover/自动展开都不写记忆、指针移出即恢复，若它们也触发收窄，会看到正文左右来回跳。
    // 预留宽度按面板最大值 + 间隙固定算，不量面板 rect.left —— 面板宽度本身由右手柄位置推出来，量它会形成反馈环。
    // 2026-11-15 改版：胶囊已改为「右上角纯浮层、不挤压正文」，面板展开/固定都不再占正文宽度 → 恒定 false。
    function contentAlignPanelOpen() {
      return false;
    }

    function contentAlignFallbackRules(sel) {
      const rightHandleLeft = CONTENT_ALIGN_SIDE_INSET + CAPSULE_HOST_HANDLE_INSET;
      return [
        `${sel} [data-conversation-scroll]{padding-right:max(0px,calc(100% - var(--dsh-chat-content-width) - ${CONTENT_ALIGN_SCROLL_GUTTER}px));}`,
        `${sel} [data-width-handle="right"]{left:calc(var(--dsh-chat-content-width) + ${rightHandleLeft}px);}`,
        `${sel} [data-width-handle="left"]{right:auto;left:0;}`,
      ].join('\n');
    }

    function contentAlignRulesFor(contentEl) {
      const sel = contentAlignSelector(contentEl);
      const m = contentAlignMetricsFor(contentEl);
      if (!m) return contentAlignFallbackRules(sel);
      // 胶囊未展开时右缘让出 56px 专用带（40 导航条带 + 16 呼吸），
      // 不再把内容右缘推进导航条里贴死；胶囊展开时 336px 预留本就远超导航带。
      const reserve = contentAlignPanelOpen()
        ? (CAPSULE_PANEL_MAX + CAPSULE_PANEL_GUTTER)
        : CONTENT_ALIGN_RIGHT_SAFE;
      // 列左缘 32px；右缘 = bodyW - reserve
      const targetCw = Math.round(m.bodyW - reserve - CONTENT_ALIGN_SIDE_INSET);
      if (!(targetCw >= CONTENT_ALIGN_MIN_COLUMN)) return contentAlignFallbackRules(sel);
      // scrollBody 内容区 = 列容器宽(targetCw + 64)，扣掉宿主自己的左右内距
      const pad = Math.max(0, Math.round(m.scrollW - CONTENT_ALIGN_SCROLL_GUTTER - targetCw));
      // 右手柄 = 列左缘(32) + 列宽 + 24；胶囊减回 24 后正好得到「列右缘」，
      // 于是它算出的 gap 恰好等于预留宽度，自动展开成 320px 面板，自洽
      const handleLeft = CONTENT_ALIGN_SIDE_INSET + targetCw + CAPSULE_HOST_HANDLE_INSET;
      // 宿主 @container (width<=900px){.eGxaPq_frame{display:none}} 是硬阈值：会话区一窄
      // 就把轮次导航条整个藏了。左对齐档由我们控制右缘留白（56px 专用带），内容列还
      // 读得下（≥320px）就用更高特异性把 display 顶回来；默认档与回退分支都不注入这条
      // —— 默认居中时列最小 680px 会盖住导航，宿主阈值在那里是防盖字的保护，不能动。
      // 宿主 nav 未显式声明 display，block 即原值。
      // 同一条里再把 frame 往右推：宿主 right:12px 是相对 sticky slot 的，而 slot 被我们的
      // padding-right 收窄了，frame 实际比预期左移；不推回去就会「内容贴着导航 + 右侧空一块」。
      return [
        `${sel}{--dsh-chat-content-width:${targetCw}px;}`,
        `${sel} [data-conversation-scroll]{padding-right:${pad}px;}`,
        `${sel} [data-width-handle="right"]{left:${handleLeft}px;}`,
        `${sel} [data-width-handle="left"]{right:auto;left:0;}`,
        `${sel} ${CONTENT_ALIGN_NAV_SELECTOR}{display:block;right:${CONTENT_ALIGN_NAV_HOST_RIGHT - CONTENT_ALIGN_NAV_SHIFT}px;}`,
      ].join('\n');
    }

    function contentAlignRuleText() {
      if (readContentAlign() !== 'left') return '';
      return contentAlignTargets().map(contentAlignRulesFor).join('\n');
    }

    function contentAlignRuleText() {
      if (readContentAlign() !== 'left') { contentAlignClearAttrs(); return ''; }
      return contentAlignTargets().map(contentAlignRulesFor).join('\n');
    }

    let alignWatchRO = null;
    let alignWatchMO = null;
    let alignWatchTimer = null;
    let alignWatchOn = false;
    let alignWatchSig = '';
    let alignWatchImmediate = null;
    // 每个会话容器一份宽度观察器（主会话 + 每个并排镜像列）
    let alignScopeROs = [];
    let alignScopeEls = [];

    function contentAlignTargetsChanged(els) {
      return els.length !== alignScopeEls.length
        || els.some((el, i) => el !== alignScopeEls[i]);
    }

    function contentAlignSig() {
      const els = contentAlignTargets();
      const parts = els.map((el) => {
        const m = contentAlignMetricsFor(el);
        return `${m ? Math.round(m.bodyW) : 0}|${m ? Math.round(m.scrollW) : 0}`;
      });
      return `${parts.join(';')}|${contentAlignPanelOpen() ? 1 : 0}`;
    }

    // 会话区容器（[data-conversation-content]）自身的宽度变化必须「即时」同步，不能走 180ms 防抖。
    // 收起/展开左侧栏时，宿主给 .frame 加 [data-animating]，对 grid-template-columns 做 300ms 过渡
    // （--ds-transition-duration-slow），会话区宽度逐帧变化。旧实现只监听了 documentElement / window.resize
    // ——两者在侧栏收放时都不触发（视口尺寸不变）——只能等 MutationObserver 那条 180ms 防抖，
    // 于是整个过渡期间列宽仍是旧值（表现：先退回居中），防抖到点才重算并「跳」到贴左。
    // 这里直接观察会话区容器：它的宽度由宿主的 grid 决定，不随我们注入的 padding / 列宽变化，
    // 观察它不会自激；回调里同步重算，随宿主过渡逐帧跟随，彻底消除跳动。
    function bindContentAlignScope() {
      if (typeof document === 'undefined' || typeof ResizeObserver === 'undefined') return;
      const els = contentAlignTargets();
      if (!contentAlignTargetsChanged(els)) return;
      for (const ro of alignScopeROs) { try { ro.disconnect(); } catch (_) { /* 忽略 */ } }
      alignScopeROs = [];
      alignScopeEls = els;
      for (const el of els) {
        const ro = new ResizeObserver(() => { syncContentAlign(); });
        try { ro.observe(el); } catch (_) { /* 忽略 */ }
        alignScopeROs.push(ro);
      }
    }

    function scheduleContentAlignSync() {
      if (alignWatchTimer) clearTimeout(alignWatchTimer);
      alignWatchTimer = setTimeout(() => {
        alignWatchTimer = null;
        syncContentAlign();
      }, CONTENT_ALIGN_DEBOUNCE_MS);
    }

    function startContentAlignWatch() {
      if (alignWatchOn || typeof document === 'undefined') return;
      alignWatchOn = true;
      alignWatchSig = contentAlignSig();
      alignWatchImmediate = () => {
        alignWatchSig = contentAlignSig();
        syncContentAlign();
      };
      if (typeof ResizeObserver !== 'undefined' && document.documentElement) {
        alignWatchRO = new ResizeObserver(alignWatchImmediate);
        try { alignWatchRO.observe(document.documentElement); } catch (_) { /* 忽略 */ }
      }
      if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('resize', alignWatchImmediate);
      }
      if (typeof MutationObserver !== 'undefined' && document.body) {
        // 只关心「胶囊开合 / 胶囊固定态切换 / 会话容器出现或被替换 / 窗口宽度变化」，别的 DOM 抖动直接忽略。
        // 会话容器（换会话时 React 会重建）一变就立即重绑宽度观察器，别等防抖。
        // attributes + attributeFilter(data-pinned)：固定/取消固定时面板节点可能复用（属性变化而非增删），
        // 必须单独观察这一个属性，否则 pinned 切换收不到信号、正文列不会收窄/恢复。
        alignWatchMO = new MutationObserver(() => {
          const els = contentAlignTargets();
          if (contentAlignTargetsChanged(els)) bindContentAlignScope();
          const sig = contentAlignSig();
          if (sig === alignWatchSig) return;
          alignWatchSig = sig;
          scheduleContentAlignSync();
        });
        alignWatchMO.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-pinned'] });
      }
    }

    function stopContentAlignWatch() {
      if (!alignWatchOn) return;
      alignWatchOn = false;
      if (alignWatchTimer) { clearTimeout(alignWatchTimer); alignWatchTimer = null; }
      if (alignWatchRO) { alignWatchRO.disconnect(); alignWatchRO = null; }
      if (alignWatchMO) { alignWatchMO.disconnect(); alignWatchMO = null; }
      for (const ro of alignScopeROs) { try { ro.disconnect(); } catch (_) { /* 忽略 */ } }
      alignScopeROs = [];
      alignScopeEls = [];
      if (typeof window !== 'undefined' && window.removeEventListener && alignWatchImmediate) {
        window.removeEventListener('resize', alignWatchImmediate);
      }
      alignWatchImmediate = null;
    }

    function syncContentAlign() {
      if (typeof document === 'undefined') return;
      if (readContentAlign() === 'left') {
        startContentAlignWatch();
        bindContentAlignScope();
      } else {
        stopContentAlignWatch();
        for (const ro of alignScopeROs) { try { ro.disconnect(); } catch (_) { /* 忽略 */ } }
        alignScopeROs = [];
        alignScopeEls = [];
      }
      let el = document.getElementById(CONTENT_ALIGN_STYLE_ID);
      if (!el) {
        el = document.createElement('style');
        el.id = CONTENT_ALIGN_STYLE_ID;
        document.head.appendChild(el);
      }
      const css = contentAlignRuleText();
      if (el.textContent !== css) el.textContent = css;
    }
    prefListeners.add(syncContentAlign);
