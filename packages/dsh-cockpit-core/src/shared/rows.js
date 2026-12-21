    // ---------- 4. 设置页（settings.section） ----------
    function Switch({ checked, onChange, label, disabled }) {
      return h('button', {
        className: `${NS}-switch`,
        role: 'switch',
        'aria-checked': checked,
        'aria-label': label,
        disabled: disabled ? 'disabled' : undefined,
        title: disabled ? t('settings.gated.hint') : undefined,
        onClick: () => {
          if (!disabled) onChange(!checked);
        },
      });
    }

    // 二级分组卡片（原 suite/31.js 的 sec()，原样搬运保证 DOM 字节级一致）。
    // 子包注册的 Section 组件与 suite 聚合页共用同一渲染，确保两种场景外观完全相同。
    function Section({ labelKey, descKey, children, hidden }) {
      return h(
        'section',
        { className: `${NS}-set-sec`, 'data-sec-key': labelKey, 'data-sec-label': labelKey, hidden: hidden ? true : undefined },
        h(
          'div',
          { className: `${NS}-set-sec-head` },
          h('span', { className: `${NS}-set-sec-title` }, t(labelKey)),
          descKey ? h('span', { className: `${NS}-set-sec-desc` }, t(descKey)) : null,
        ),
        h('div', { className: `${NS}-set-sec-body` }, children),
      );
    }

    // 从 core.Sections 注册表渲染某个 tab 的二级分组卡片数组（返回元素数组，交给 panel/独立页展开）。
    // suite 聚合页与子包独立页共用这一份渲染逻辑，保证「装 suite 行为不变 / 独立装原样展示」。
    // Rows 显式传参：suite 内联的 core 分片与子包各自绑定自己的作用域，DOM 同源但闭包不同。
    function renderSections(tab, Sections, Rows) {
      const R = Rows || cockpitRows;
      const store = Sections;
      const list = store && typeof store.byTab === 'function' ? store.byTab(tab) : [];
      return list.map((s) => {
        // 整节自绘兜底：meta.Component 是子包作用域的组件函数（闭包带子包的 t/usePref/pickColor 等），
        // 整节交给它渲染，跳过 Section 外壳与 rows。供异构控件节（theme）与 RPC 动态区块（autoresume）保留独立安装原样外观。
        if (typeof s.Component === 'function') {
          return h(s.Component, { key: s.id, 'data-sec-key': s.labelKey, 'data-sec-label': s.labelKey, ...(s.props || {}) });
        }
        return h(
          R.Section,
          { key: s.id, labelKey: s.labelKey, descKey: s.descKey, 'data-sec-key': s.labelKey, 'data-sec-label': s.labelKey },
          (s.rows || []).map((r, i) => {
            // 行级组件路由：renderer 可为函数引用（子包 wrapper / core 受控组件）或 core.Rows 上的组件名字符串；
            // 缺省 ToggleRow。renderer 仅作路由指令，不透传给组件。
            let Comp = R.ToggleRow;
            if (typeof r.renderer === 'function') Comp = r.renderer;
            else if (typeof r.renderer === 'string' && R[r.renderer]) Comp = R[r.renderer];
            const { renderer, ...props } = r;
            return h(Comp, { key: r.id || i, ...props });
          }),
        );
      });
    }

    // 通用开关行：标题 + 描述 + 右侧 Switch。子包设置项复用（原 autoresume/26.js 定义，
    // 经闭包补回供 suite 使用；提取到 core 后两处共用一份，避免漂移）。
    function ToggleRow({ titleKey, descKey, prefKey, fallback, disabledBy, child, descClamp, onToggle }) {
      const value = usePref(prefKey, fallback);
      const gate = usePref(disabledBy || prefKey, true);
      const disabled = !!disabledBy && gate === false;
      return h(
        'div',
        { className: child ? `${NS}-set-row ${NS}-set-row-child` : `${NS}-set-row` },
        h(
          'div',
          null,
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          h('div', { className: descClamp ? `${NS}-set-row-desc ${NS}-set-row-desc-clamp` : `${NS}-set-row-desc` }, t(descKey)),
        ),
        h(Switch, {
          checked: value,
          label: t(titleKey),
          disabled,
          onChange: (next) => { if (onToggle) onToggle(next); else writePref(prefKey, next); },
        }),
      );
    }

    // 会话内容对齐：用户 2026-11-10 拍板「默认，左对齐」用下拉选，不用布尔开关。
    const CONTENT_ALIGN_OPTIONS = [
      { value: 'default', labelKey: 'settings.contentAlign.opt.default' },
      { value: 'left', labelKey: 'settings.contentAlign.opt.left' },
    ];
    function readContentAlign() {
      // 只认 'left'；脏值 / 旧值一律回落 'default'，不让奇怪的值把布局带偏
      return readPref(PREF_KEYS.contentAlign, 'default') === 'left' ? 'left' : 'default';
    }
    function SelectRow({ titleKey, descKey }) {
      // 走 usePref：设置页改值后 prefListeners 会回放，下拉与运行时样式同步
      const value = usePref(PREF_KEYS.contentAlign, 'default') === 'left' ? 'left' : 'default';
      return h(
        'div',
        { className: `${NS}-set-row` },
        h(
          'div',
          null,
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          h('div', { className: `${NS}-set-row-desc` }, t(descKey)),
        ),
        h(
          'select',
          {
            className: `${NS}-set-select`,
            'aria-label': t(titleKey),
            value,
            onChange: (e) => writePref(PREF_KEYS.contentAlign, e.target.value === 'left' ? 'left' : 'default'),
          },
          CONTENT_ALIGN_OPTIONS.map((opt) =>
            h('option', { key: opt.value, value: opt.value }, t(opt.labelKey)),
          ),
        ),
      );
    }

    /** 「从材质库选一种」的按钮材质行：右侧自绘下拉，点开列出公共材质库（玻璃芯片/跟随背景/保持原样）。 */

    /** 材质库下拉（气泡 / 输入框共用）：自绘触发按钮 + 图库缩略图下拉，
     *  选项＝跟随系统材质（默认）/ 四棱折射 / 肌理流纹；只写 background-image 纹理，不动底色/模糊。 */

    // 轨道宽度三档：窄 / 中等 / 标准。底层仍存「占宿主默认轨道宽度的百分比」（复用 railNarrowPct），
    // 运行时不用改；读取时按最接近的一档显示。
    const RAIL_WIDTH_PRESETS = [
      { id: 'xnarrow', pct: 50, labelKey: 'settings.railWidth.xnarrow' },
      { id: 'narrow', pct: 67, labelKey: 'settings.railWidth.narrow' },
      { id: 'medium', pct: 83, labelKey: 'settings.railWidth.medium' },
      { id: 'standard', pct: 100, labelKey: 'settings.railWidth.standard' },
    ];
    function railWidthPreset(pct) {
      let best = RAIL_WIDTH_PRESETS[0];
      let bestDiff = Infinity;
      for (const p of RAIL_WIDTH_PRESETS) {
        const d = Math.abs(p.pct - pct);
        if (d < bestDiff) { bestDiff = d; best = p; }
      }
      return best;
    }
    // 元素上下间距四档：极窄 / 窄 / 中等 / 标准（直接存像素值，默认 9=中等）。
    const RAIL_GAP_PRESETS = [
      { id: 'xnarrow', px: 4, labelKey: 'settings.railGap.xnarrow' },
      { id: 'narrow', px: 6, labelKey: 'settings.railGap.narrow' },
      { id: 'medium', px: 9, labelKey: 'settings.railGap.medium' },
      { id: 'standard', px: 12, labelKey: 'settings.railGap.standard' },
    ];
    function railGapPreset(px) {
      let best = RAIL_GAP_PRESETS[0];
      let bestDiff = Infinity;
      for (const p of RAIL_GAP_PRESETS) {
        const d = Math.abs(p.px - px);
        if (d < bestDiff) { bestDiff = d; best = p; }
      }
      return best;
    }
    // 激活页签 7 档：与根元素 data-dsk-tab 一一对应（用户 2026-11-18 选入 1/2/4/5/6/7，并给玻璃凸起加一档细线版），默认玻璃凸起。
    // 排列顺序：顶部颜色条一族（玻璃·细线→玻璃凸起→顶部标签）按条粗细由细到粗挨在一起，其余顺排。
    const TAB_STYLE_OPTIONS = [
      { id: 'glass-thin', labelKey: 'settings.tabStyle.glassThin' },
      { id: 'glass', labelKey: 'settings.tabStyle.glass' },
      { id: 'top', labelKey: 'settings.tabStyle.top' },
      { id: 'pill', labelKey: 'settings.tabStyle.pill' },
      { id: 'underline', labelKey: 'settings.tabStyle.underline' },
      { id: 'outline', labelKey: 'settings.tabStyle.outline' },
      { id: 'solid', labelKey: 'settings.tabStyle.solid' },
    ];


    // 运行中动效 10 档：与根元素 data-dsk-spin 取值一一对应，默认双色环。
    const SPIN_STYLE_OPTIONS = [
      { id: 'dual', labelKey: 'settings.spin.dual' },
      { id: 'ring', labelKey: 'settings.spin.ring' },
      { id: 'halo', labelKey: 'settings.spin.halo' },
      { id: 'orig', labelKey: 'settings.spin.orig' },
      { id: 'beads', labelKey: 'settings.spin.beads' },
      { id: 'gap', labelKey: 'settings.spin.gap' },
      { id: 'comet', labelKey: 'settings.spin.comet' },
      { id: 'breath', labelKey: 'settings.spin.breath' },
      { id: 'sweep', labelKey: 'settings.spin.sweep' },
      { id: 'pulse', labelKey: 'settings.spin.pulse' },
    ];


    /** 分段选择行：右侧一组胶囊按钮（描边 + 轻阴影表达选中，不铺大色块）。 */
    function SegmentedRow({ titleKey, descKey, value, options, onChange, disabled, child }) {
      return h(
        'div',
        { className: child ? `${NS}-set-row ${NS}-set-row-child` : `${NS}-set-row` },
        h('div', { style: { minWidth: 0 } },
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          h('div', { className: `${NS}-set-row-desc` }, t(descKey)),
        ),
        h(
          'div',
          { className: disabled ? `${NS}-set-seg ${NS}-set-seg-off` : `${NS}-set-seg`, role: 'group', 'aria-label': t(titleKey) },
          options.map((opt) =>
            h(
              'button',
              {
                key: opt.id,
                type: 'button',
                className: `${NS}-set-seg-btn`,
                'aria-pressed': value === opt.id ? 'true' : 'false',
                disabled: disabled || undefined,
                onClick: () => { if (!disabled) onChange(opt.id); },
              },
              t(opt.labelKey),
            ),
          ),
        ),
      );
    }

    // 运行中动效选择：一排预览卡片，每档上方是真实旋转的 spinner（data-spin-preview 复用同一套样式变量）。
    function SpinStyleRow({ titleKey, descKey, value, options, onChange, disabled }) {
      return h(
        'div',
        { className: `${NS}-set-row ${NS}-set-row-col` },
        h(
          'div',
          { style: { minWidth: 0 } },
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          h('div', { className: `${NS}-set-row-desc` }, t(descKey)),
        ),
        h(
          'div',
          { className: `${NS}-set-spin-cards`, role: 'group', 'aria-label': t(titleKey) },
          options.map((opt) =>
            h(
              'button',
              {
                key: opt.id,
                type: 'button',
                className: `${NS}-set-spin-card`,
                'aria-pressed': value === opt.id ? 'true' : 'false',
                disabled: disabled || undefined,
                onClick: () => { if (!disabled) onChange(opt.id); },
              },
              h('span', { className: `${NS}-set-spin-preview`, 'data-spin-preview': opt.id },
                h(IconSpinner, { size: 30 })),
              h('span', { className: `${NS}-set-spin-card-label` }, t(opt.labelKey)),
            ),
          ),
        ),
      );
    }

    // 激活页签样式选择：一排预览卡，每档里是真实页签（[data-tab-preview] 复用页签自身的 CSS 声明，不是另画一套）。
    function TabStyleCards({ titleKey, descKey, value, options, onChange, disabled, child }) {
      return h(
        'div',
        { className: `${NS}-set-row ${NS}-set-row-col${child ? ` ${NS}-set-row-child` : ''}` },
        h(
          'div',
          { style: { minWidth: 0 } },
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          h('div', { className: `${NS}-set-row-desc` }, t(descKey)),
        ),
        h(
          'div',
          { className: `${NS}-set-tab-cards`, role: 'group', 'aria-label': t(titleKey) },
          options.map((opt) =>
            h(
              'button',
              {
                key: opt.id,
                type: 'button',
                className: `${NS}-set-tab-card`,
                'aria-pressed': value === opt.id ? 'true' : 'false',
                disabled: disabled || undefined,
                onClick: () => { if (!disabled) onChange(opt.id); },
              },
              h('span', { className: `${NS}-set-tab-preview` },
                h('span', { className: `${NS}-tabbar-tab is-active`, 'data-tab-preview': opt.id },
                  h('span', { className: `${NS}-tabbar-tab-title` }, t('settings.tabStyle.sample')))),
              h('span', { className: `${NS}-set-tab-card-label` }, t(opt.labelKey)),
            ),
          ),
        ),
      );
    }

    // 滑杆行：右侧一个可拖动的 range，刻度即预设档位（stops 按 value 升序）。
    // 内部按「最接近的档位下标」定位滑块，拖动时吸附到对应档位，存储值 = 该档 value。
    function SliderRow({ titleKey, descKey, stops, value, onChange, disabled, child, defaultValue }) {
      let idx = 0;
      let best = Infinity;
      for (let i = 0; i < stops.length; i++) {
        const d = Math.abs(stops[i].value - value);
        if (d < best) { best = d; idx = i; }
      }
      const cur = stops[idx] || stops[0];
      return h(
        'div',
        { className: child ? `${NS}-set-row ${NS}-set-row-child` : `${NS}-set-row` },
        h('div', { style: { minWidth: 0 } },
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          h('div', { className: `${NS}-set-row-desc` }, t(descKey)),
        ),
        h('div', { className: disabled ? `${NS}-set-slider-wrap ${NS}-set-seg-off}` : `${NS}-set-slider-wrap` },
          h('div', { className: `${NS}-set-slider-readout` }, t(cur.labelKey)),
          h('input', {
            type: 'range',
            className: `${NS}-set-slider`,
            min: 0,
            max: stops.length - 1,
            step: 1,
            value: idx,
            disabled: disabled || undefined,
            'aria-label': t(titleKey),
            onInput: (e) => {
              const i = Math.max(0, Math.min(stops.length - 1, Math.round(Number(e.target.value))));
              const s = stops[i];
              if (s && !disabled && s.value !== value) onChange(s.value);
            },
          }),
          h('div', { className: `${NS}-set-slider-ticks` },
            stops.map((s, i) =>
              h('span', { key: s.id, className: `${NS}-set-slider-tick`, 'data-active': i === idx ? '1' : undefined }, t(s.labelKey)),
            ),
          ),
          defaultValue !== undefined ? h('div', { className: `${NS}-slider-reset-row` },
            h('button', { type: 'button', className: `${NS}-glass-reset`, disabled: disabled || undefined, onClick: () => onChange(defaultValue) }, t('settings.railGlass.reset')),
          ) : null,
        ),
      );
    }

    /** 通用「恢复默认」小按钮（右对齐），供各调整滑杆组复用。 */
    function ResetBtn({ onClick, disabled, child }) {
      return h('div', { className: `${NS}-slider-reset-row`, style: child ? { paddingLeft: 20 } : undefined },
        h('button', { type: 'button', className: `${NS}-glass-reset`, disabled: disabled || undefined, onClick }, t('settings.railGlass.reset')),
      );
    }

    // ===== 公共按钮材质库（跨 nav/rail/theme 共用，下沉 core）=====
    const CHIP_MATERIALS = {
      glass: { id: 'glass', labelKey: 'theme.composerChip.glass' },
      clear: { id: 'clear', labelKey: 'theme.composerChip.clear' },
      off: { id: 'off', labelKey: 'theme.composerChip.off' },
    };
    const THEME_COMPOSER_CHIP_MATERIAL_IDS = Object.keys(CHIP_MATERIALS);
    const THEME_COMPOSER_CHIP_OPTIONS = THEME_COMPOSER_CHIP_MATERIAL_IDS.map((id) => ({ id, labelKey: CHIP_MATERIALS[id].labelKey }));

    /** 玻璃芯片材质选择行：跨 nav/rail/theme 共用。下拉 fixed 到 body 避免被滚动容器裁切。 */
    function ChipMaterialRow({ titleKey, descKey, prefKey, child }) {
      const value = usePref(prefKey, 'glass');
      const [open, setOpen] = useState(false);
      const [pos, setPos] = useState(null);
      const trigRef = useRef(null);
      const menuRef = useRef(null);
      const cur = CHIP_MATERIALS[value] || CHIP_MATERIALS.glass;
      const swatch = (id) => h('span', {
        className: `${NS}-chip-swatch${id === 'clear' ? ` ${NS}-chip-swatch-clear` : id === 'off' ? ` ${NS}-chip-swatch-off` : ''}`,
        'aria-hidden': 'true',
      });
      const place = useCallback(() => {
        const el = trigRef.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        const menuW = Math.max(196, Math.round(r.width));
        const mh = menuRef.current ? menuRef.current.offsetHeight : 132;
        const vw = window.innerWidth || 1200;
        const vh = window.innerHeight || 800;
        let left = Math.round(r.right - menuW);
        left = Math.max(8, Math.min(left, vw - menuW - 8));
        let top = Math.round(r.bottom + 6);
        if (top + mh > vh - 8) {
          const above = Math.round(r.top - mh - 6);
          top = above >= 8 ? above : Math.max(8, vh - mh - 8);
        }
        setPos({ left, top, width: menuW });
      }, []);
      useLayoutEffect(() => { if (open) place(); }, [open, place]);
      useEffect(() => {
        if (!open) return undefined;
        const onDown = (e) => {
          const tg = e.target;
          if (menuRef.current && menuRef.current.contains(tg)) return;
          if (trigRef.current && trigRef.current.contains(tg)) return;
          setOpen(false);
        };
        const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); try { trigRef.current && trigRef.current.focus(); } catch (_) {} } };
        const onScroll = (e) => {
          if (menuRef.current && menuRef.current.contains(e.target)) return;
          place();
        };
        document.addEventListener('mousedown', onDown, true);
        document.addEventListener('keydown', onKey, true);
        window.addEventListener('scroll', onScroll, true);
        window.addEventListener('resize', onScroll);
        return () => {
          document.removeEventListener('mousedown', onDown, true);
          document.removeEventListener('keydown', onKey, true);
          window.removeEventListener('scroll', onScroll, true);
          window.removeEventListener('resize', onScroll);
        };
      }, [open, place]);
      const menu = open ? portal(
        h('div', {
          ref: menuRef, className: `${NS}-chip-menu`, role: 'listbox', 'aria-label': t(titleKey),
          style: {
            position: 'fixed', right: 'auto', bottom: 'auto',
            left: (pos ? pos.left : 0) + 'px', top: (pos ? pos.top : -9999) + 'px',
            width: (pos ? pos.width : 196) + 'px', zIndex: 2000,
          },
        },
          THEME_COMPOSER_CHIP_OPTIONS.map((o) =>
            h('button', {
              key: o.id, type: 'button', role: 'option',
              'aria-selected': o.id === value ? 'true' : 'false',
              className: `${NS}-chip-opt${o.id === value ? ' is-on' : ''}`,
              onClick: () => { writePref(prefKey, o.id); setOpen(false); },
            },
              swatch(o.id),
              h('span', { className: `${NS}-chip-opt-label` }, t(o.labelKey)),
              h('span', { className: `${NS}-chip-opt-chk`, 'aria-hidden': 'true' }),
            )),
        ), document.body) : null;
      return h('div', { className: `${NS}-set-row${child ? ` ${NS}-set-row-child` : ''}` },
        h('div', { style: { minWidth: 0 } },
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          descKey ? h('div', { className: `${NS}-set-row-desc` }, t(descKey)) : null,
        ),
        h('div', { className: `${NS}-chip-picker` },
          h('button', {
            type: 'button', ref: trigRef, className: `${NS}-chip-trigger`,
            'aria-haspopup': 'listbox', 'aria-expanded': open ? 'true' : 'false',
            'aria-label': t(titleKey), title: t(cur.labelKey),
            onClick: () => setOpen((o) => !o),
          },
            swatch(value),
            h('span', { className: `${NS}-chip-trigger-label` }, t(cur.labelKey)),
            h('span', { className: `${NS}-chip-caret`, 'aria-hidden': 'true' }),
          ),
          menu,
        ),
      );
    }

    /** 数字细分行：本地 state 输入，失焦/回车 clamp 后提交（原 autoresume/26.js:6，nav 数字项共用）。 */
    function ArNumRow({ titleKey, descKey, value, min, max, unitKey, onCommit, disabled, child }) {
      const [text, setText] = useState(String(value));
      const [bad, setBad] = useState(false);
      useEffect(() => setText(String(value)), [value]);
      const commit = () => {
        const n = Number(text);
        if (!Number.isFinite(n) || text.trim() === '') {
          setBad(true);
          setText(String(value));
          return;
        }
        const clamped = Math.min(max, Math.max(min, Math.round(n)));
        if (clamped !== value) onCommit(clamped);
        setText(String(clamped));
        setBad(false);
      };
      return h(
        'div',
        { className: child ? `${NS}-set-row ${NS}-set-row-child` : `${NS}-set-row` },
        h('div', null,
          h('div', { className: `${NS}-set-row-title` }, t(titleKey)),
          h('div', { className: `${NS}-set-row-desc` }, bad ? `${t('ar.badNum')} ${min}–${max}` : t(descKey)),
        ),
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, flex: 'none' } },
          h('input', {
            className: `${NS}-ar-num`,
            type: 'number',
            inputMode: 'numeric',
            min,
            max,
            disabled,
            value: text,
            'aria-label': t(titleKey),
            onChange: (e) => { setText(e.target.value); setBad(false); },
            onBlur: commit,
            onKeyDown: (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } },
          }),
          h('span', { className: `${NS}-ar-unit` }, t(unitKey)),
        ),
      );
    }

    // core API 导出表（由 temp/analysis/make-registry-2b.mjs 生成）
    const cockpitRows = {
    Switch,
    Section,
    renderSections,
    CONTENT_ALIGN_OPTIONS,
    readContentAlign,
    SelectRow,
    RAIL_WIDTH_PRESETS,
    railWidthPreset,
    RAIL_GAP_PRESETS,
    railGapPreset,
    TAB_STYLE_OPTIONS,
    SPIN_STYLE_OPTIONS,
    SegmentedRow,
    SpinStyleRow,
    TabStyleCards,
    SliderRow,
    ResetBtn,
    ToggleRow,
    CHIP_MATERIALS,
    THEME_COMPOSER_CHIP_OPTIONS,
    ChipMaterialRow,
    ArNumRow,
    };
