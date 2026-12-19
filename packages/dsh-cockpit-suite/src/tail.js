    // ============ 跨包 provider 注册（方案 C）============
    // WorkspaceMenu（nav 提供）只当「挂载容器」，从 window 读色板 / 搜索浮层组件。
    // 聚合包自带这两块实现，这里注册自己的版本，保证 suite 单装时行为与改造前一致。
    try {
      if (typeof window !== 'undefined') {
        if (typeof TintPicker === 'function') window.__dshCockpitTintPickerComp = TintPicker;
        if (typeof SearchOverlayHost === 'function') window.__dshCockpitSearchOverlayComp = SearchOverlayHost;
        window.dispatchEvent(new Event('dsh-cockpit:providers'));
      }
    } catch (e) { /* 非浏览器 / 未定义时忽略 */ }

  },
});
