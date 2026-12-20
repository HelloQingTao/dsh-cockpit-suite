    // ----- 快捷键：Ctrl+H（官方命令注册，进快捷键设置页可改键） + 双击 Shift（fixed 手势） -----

    function setupSearchShortcuts(ctx) {
      const shortcuts = readService(ctx, 'shortcuts');
      if (!shortcuts || typeof shortcuts.register !== 'function') {
        console.warn(LOG, 'shortcuts service unavailable — Ctrl+H / 双击 Shift 不可用');
        return;
      }
      // Ctrl+Shift+F（IDEA Find in Files 的真正默认键）。Ctrl+H 被宿主 shortcuts
      // 服务列为保留键（linux/windows 下 primary+KeyH 一律抛 Reserved shortcut），
      // 注册不了；web:linux 的合法键白名单又只有 /、Ctrl+,、Ctrl+Shift+. 三个，
      // 干脆不预置，用户可在快捷键设置页手动绑定（手动绑定不受 reserved 限制）。
      const contentDefaults = {
        // web 端 KeyF 的 primary+shift / primary+alt 都被官方 session.fork 占用；
        // web:linux 更严：合法键白名单只有 Slash/Comma/Period 三个组合，其中 Slash
        // 被 shortcuts.open（Ctrl+/）占死，Comma/Period 无占用 → 用 Ctrl+Shift+,
        // （用户可在快捷键设置页改绑任意键，手动绑定不受 reserved 限制）。
        // desktop 端无冲突，维持 IDEA 原味 Ctrl/Cmd+Shift+F。
        'web:linux': { code: 'Comma', modifiers: ['primary', 'shift'] },
        'web:windows': { code: 'KeyP', modifiers: ['primary', 'shift'] },
        'web:macos': { code: 'KeyP', modifiers: ['primary', 'shift'] },
        'desktop:linux': { code: 'KeyF', modifiers: ['primary', 'shift'] },
        'desktop:windows': { code: 'KeyF', modifiers: ['primary', 'shift'] },
        'desktop:macos': { code: 'KeyF', modifiers: ['primary', 'shift'] },
      };
      try {
        const dispose = shortcuts.register({
          id: `${NS}.search.content`,
          label: () => t('search.cmd.content'),
          aliases: [],
          defaults: contentDefaults,
          // web:linux 默认键是 Ctrl+/：regions 必须排除 editable，否则在输入框里
          // 打 "/" 会被劫持成开浮层（Ctrl+Shift+F/P 不受此限，但 regions 是命令级）。
          regions: ['page'],
          modals: [],
          resolve: () => {
            if (!readBoolPref(PREF_KEYS.searchContent, true)) return { status: 'pass' };
            return { status: 'handled', run: () => searchOverlayStore.openMode('content') };
          },
        });
        ctx.effect(() => dispose, 'dsh-cockpit: content search shortcut');
      } catch (e) {
        console.warn(LOG, 'register content search shortcut failed:', e?.message ?? e);
      }

      // 双击 Shift：顺序按键走普通命令注册匹配不上，用 observeFixedInput 本地检测。
      // 判据：两次 ShiftDown、无其它修饰键、非 repeat、间隔 ≤350ms；第二次 consume()。
      // （不再 registerFixed：合法 code 表只收 Key*/Digit*/F 键，ShiftLeft 直接抛
      //  Unsupported shortcut code；fixed 挂不上只影响设置页展示，检测不受影响。）
      let lastShiftAt = 0;
      const isShiftOnly = (g) =>
        (g.code === 'ShiftLeft' || g.code === 'ShiftRight') && !g.control && !g.alt && !g.meta;
      try {
        const disposeListen = shortcuts.observeFixedInput((input) => {
          if (input.type !== 'keydown') {
            lastShiftAt = 0; // reset：焦点切换/输入法 → 序列作废
            return;
          }
          const g = input.gesture;
          if (!isShiftOnly(g) || g.repeat || g.composing || g.defaultPrevented) {
            lastShiftAt = 0;
            return;
          }
          const now = Date.now();
          if (lastShiftAt && now - lastShiftAt <= 350) {
            lastShiftAt = 0;
            if (!readBoolPref(PREF_KEYS.searchNames, true)) return;
            input.consume();
            searchOverlayStore.openMode('names');
          } else {
            lastShiftAt = now;
          }
        });
        ctx.effect(() => disposeListen, 'dsh-cockpit: double-shift detector');
      } catch (e) {
        console.warn(LOG, 'observe fixed input failed:', e?.message ?? e);
      }
    }
