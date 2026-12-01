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
