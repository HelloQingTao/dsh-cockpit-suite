/**
 * dsh-cockpit-core — 子包注册表 + 跨包门面
 * 由 core/build.mjs 内联进 core factory；子包通过 ctx.inject(['cockpitCore']) 获取。
 * 全局状态用 core 单实例保证：宿主不按 name 去重，双 core 会撞 service 名。
 */
    // 全局单例：core 插件实例与 suite 内联的 core 分片是两个独立 factory 作用域，
    // 注册表若不共享，子包注册与 suite 聚合页读取会指向不同 Map（section 永远读不到）。
    const _cockpitSections = globalThis.__dshCockpitSections || (globalThis.__dshCockpitSections = new Map());
    const _cockpitStringsByPkg = globalThis.__dshCockpitStrings || (globalThis.__dshCockpitStrings = new Map());
    const _sectionListeners = globalThis.__dshCockpitSectionListeners || (globalThis.__dshCockpitSectionListeners = new Set());

    const cockpitSections = {
      register(id, meta) {
        if (!id || !meta || typeof meta !== 'object') return false;
        const prev = _cockpitSections.get(String(id));
        _cockpitSections.set(String(id), { id: String(id), ...meta });
        // 新注册或内容变化时通知订阅者（suite 设置页据此刷新）；安装顺序可能晚于设置页首次挂载。
        if (!prev || prev.pkg !== meta.pkg || prev.Component !== meta.Component || prev.order !== meta.order) {
          for (const fn of [..._sectionListeners]) {
            try { fn(); } catch (e) { /* 单个订阅者异常不影响其它 */ }
          }
        }
        return true;
      },
      list() {
        return [..._cockpitSections.values()].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      },
      byTab(tab) {
        // tab 可为单字符串或数组：子包 section 同时挂到独立页 tab 与 suite 的 'enhance' 聚合 tab。
        return this.list().filter((s) => Array.isArray(s.tab) ? s.tab.includes(tab) : s.tab === tab);
      },
      get(id) {
        return _cockpitSections.get(String(id)) || null;
      },
      subscribe(fn) {
        if (typeof fn !== 'function') return () => {};
        _sectionListeners.add(fn);
        return () => _sectionListeners.delete(fn);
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
