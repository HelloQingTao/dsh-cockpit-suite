/**
 * dsh-cockpit-core — 子包注册表 + 跨包门面
 * 由 core/build.mjs 内联进 core factory；子包通过 ctx.inject(['cockpitCore']) 获取。
 * 全局状态用 core 单实例保证：宿主不按 name 去重，双 core 会撞 service 名。
 */
    const _cockpitSections = new Map();
    const _cockpitStringsByPkg = new Map();

    const cockpitSections = {
      register(id, meta) {
        if (!id || !meta || typeof meta !== 'object') return false;
        _cockpitSections.set(String(id), { id: String(id), ...meta });
        return true;
      },
      list() {
        return [..._cockpitSections.values()].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      },
      get(id) {
        return _cockpitSections.get(String(id)) || null;
      },
    };

    const cockpitStrings = {
      register(pkg, dict) {
        if (!pkg || !dict || typeof dict !== 'object') return false;
        _cockpitStringsByPkg.set(String(pkg), dict);
        return true;
      },
      lookup(key) {
        for (const dict of _cockpitStringsByPkg.values()) {
          if (Object.prototype.hasOwnProperty.call(dict, key)) return dict[key];
        }
        return null;
      },
    };

    // 跨包钩子门面：slot 对象，批次6 把裸 window 钩子收敛到这里
    const cockpitHooks = {
      tint: {},
      searchOverlay: {},
      inputActions: {},
      sidebarRight: {},
      mirrorOpener: {},
    };

    const cockpitRegistry = {
      Sections: cockpitSections,
      Strings: cockpitStrings,
      hooks: cockpitHooks,
      face: null,
      suitePresent: false,
    };
