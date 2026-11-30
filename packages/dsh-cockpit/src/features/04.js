    // ---------- 左侧会话行「整行铺色 + 激活玻璃」（2026-11-19 用户改回整行底色） ----------
    // 宿主会话行由宿主渲染、不归我们管，用 DOM 同步把 sessionId → 底色铺到 [data-row-key^="session:"]。
    // 强度与「激活玻璃」独立开关跟随设置；行元素自带 border-radius:12px，背景自动裁成圆角。
    const TINTED_ROW_CLS = `${NS}-tinted-row`;
    const GLASS_ROW_CLS = `${NS}-glass-row`;
    const GLASS_ON_CLS = `${NS}-glass-on`;
    function readTintStrength() {
      return clampNum(readPref(PREF_KEYS.tintStrength, 16), 6, 40, 16);
    }
    function syncSidebarTint() {
      if (typeof document === 'undefined') return;
      const enabled = readBoolPref(PREF_KEYS.sessionTint, true);
      const glass = enabled && readBoolPref(PREF_KEYS.tintActiveGlass, true);
      const strength = readTintStrength();
      const map = readTintMap();
      const root = document.documentElement;
      try {
        root.style.setProperty('--dsh-cockpit-tint-a', strength + '%');
        root.classList.toggle(GLASS_ON_CLS, glass);
      } catch (e) { /* ignore */ }
      const rows = document.querySelectorAll('[data-row-key^="session:"]');
      for (const row of rows) {
        const key = row.getAttribute('data-row-key') || '';
        const sid = key.slice('session:'.length);
        const css = enabled ? tintCss(map[sid]) : null;
        if (css) {
          if (!row.classList.contains(TINTED_ROW_CLS)) row.classList.add(TINTED_ROW_CLS);
          row.style.setProperty('--dsh-cockpit-tint', css);
        } else {
          if (row.classList.contains(TINTED_ROW_CLS)) row.classList.remove(TINTED_ROW_CLS);
          row.style.removeProperty('--dsh-cockpit-tint');
        }
        const active = row.getAttribute('aria-selected') === 'true';
        const wantGlass = !!glass && active;
        if (row.classList.contains(GLASS_ROW_CLS) !== wantGlass) row.classList.toggle(GLASS_ROW_CLS, wantGlass);
      }
    }
    // 设置变更（色号/总开关/浓度/玻璃）即时重铺。
    prefListeners.add(syncSidebarTint);
    /** 监听宿主侧栏行增删与选中变化，120ms 去抖后重新铺色；挂载点与 installMirrorRowSync 同处。 */
    function installSidebarTintSync() {
      if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return () => {};
      let timer = null;
      const schedule = () => {
        if (timer) return;
        timer = setTimeout(() => { timer = null; syncSidebarTint(); }, 120);
      };
      const obs = new MutationObserver(schedule);
      try {
        obs.observe(document.body, {
          childList: true, subtree: true,
          attributes: true, attributeFilter: ['aria-selected', 'data-row-key'],
        });
      } catch (e) { /* ignore */ }
      syncSidebarTint();
      return () => {
        try { obs.disconnect(); } catch (e) { /* ignore */ }
        if (timer) { clearTimeout(timer); timer = null; }
      };
    }
