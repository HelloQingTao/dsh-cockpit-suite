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

