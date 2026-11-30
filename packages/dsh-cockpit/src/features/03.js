    // ---------- 左侧栏「右侧彩色水滴标记」（2026-11-11 修订：去掉整行底色） ----------
    // 用户实机反馈：整行铺底色太丑，改成截图同款「时间右侧一枚彩色水滴」（lucide Droplet 同形）。
    // 该标记由 sidebar.session.row.trailing slot 渲染（宿主在 rowResting 内、时间之后注入，
    // 不写任何行背景），色值仍只走行内 --dsh-cockpit-tint。
    // 旧的「按 data-row-key 生成 ::before 整行铺底」动态 <style> 已废弃——这里只负责在切色/关开关时
    // 清掉历史遗留的 <style> 元素，保证老用户升级后不再残留底色。
    const TINT_ROWS_STYLE_ID = `${NS}-tint-rows`;
    function syncTintRows() {
      if (typeof document === 'undefined') return;
      const el = document.getElementById(TINT_ROWS_STYLE_ID);
      if (el && el.parentNode) el.parentNode.removeChild(el);
    }
    // 色号表 / 总开关任何一次 writePref 都即时刷新（清残留 + 触发水滴重渲染）。
    prefListeners.add(syncTintRows);
