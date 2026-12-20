    // ---------- 图标（16px inline SVG） ----------
    function IconFolder({ className }) {
      // 官方侧栏工作区文件夹图标（16×16 stroke-width 1，与左侧栏完全一致）
      return h(
        'svg',
        { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', xmlns: 'http://www.w3.org/2000/svg', 'aria-hidden': true, 'stroke-width': 1, className },
        h('path', { d: 'M1.50439 3.11059C1.50439 2.55831 1.95211 2.1106 2.50439 2.1106H5.43389C5.67773 2.1106 5.91318 2.19969 6.09593 2.36113L7.71649 3.79265C7.89924 3.95409 8.1347 4.04319 8.3785 4.04319H13.4958C14.0481 4.04319 14.4958 4.4909 14.4958 5.04319V12.8894C14.4958 13.4417 14.0481 13.8894 13.4958 13.8894H2.50439C1.95211 13.8894 1.50439 13.4417 1.50439 12.8894V4.04319V3.11059Z', stroke: 'currentColor' }),
      );
    }
    function IconFolderOpen({ className }) {
      // 官方侧栏「打开的文件夹」图标（16×16，与 IconFolder 同一套 primitives 资源）：
      // 宿主侧栏 row.expanded 时用它；前盖 16% 填充 + 轮廓，形成开盖观感。
      return h(
        'svg',
        { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', xmlns: 'http://www.w3.org/2000/svg', 'aria-hidden': true, className },
        h('path', { d: 'M2.55912 7.93683C2.67584 7.49906 3.0723 7.19446 3.52536 7.19446H13.6491C14.3061 7.19446 14.7846 7.81725 14.6153 8.45209L13.4411 12.856C13.3244 13.2938 12.9279 13.5984 12.4748 13.5984H2.35113C1.69411 13.5984 1.21562 12.9756 1.38489 12.3407L2.55912 7.93683Z', fill: 'currentColor', opacity: 0.16 }),
        h('path', { d: 'M13.6491 6.69446C14.6346 6.69453 15.3522 7.62895 15.0983 8.58118L13.9245 12.9845C13.7494 13.6412 13.1539 14.0988 12.4743 14.0988H2.35126C1.36574 14.0988 0.648153 13.1643 0.902044 12.212L2.07587 7.80774C2.25102 7.15128 2.84567 6.69455 3.52509 6.69446H13.6491ZM3.52509 7.69446C3.29865 7.69455 3.10004 7.84674 3.04169 8.06555L1.86786 12.4698C1.78345 12.7872 2.02285 13.0988 2.35126 13.0988H12.4743C12.7007 13.0988 12.8992 12.9463 12.9577 12.7277L14.1325 8.32336C14.2171 8.00598 13.9776 7.69453 13.6491 7.69446H3.52509Z', fill: 'currentColor' }),
        h('path', { d: 'M4.7666 1.90137C5.13227 1.90144 5.48571 2.03525 5.75977 2.27734L7.27246 3.61328C7.36379 3.69382 7.48174 3.73828 7.60352 3.73828H12.3994C13.2276 3.73841 13.8993 4.41005 13.8994 5.23828V6.7168C13.8183 6.70327 13.735 6.69436 13.6494 6.69434H12.8994V5.23828C12.8993 4.96233 12.6754 4.73841 12.3994 4.73828H7.60352C7.23781 4.73828 6.88446 4.60438 6.61035 4.3623L5.09766 3.02637C5.00636 2.94576 4.88838 2.90144 4.7666 2.90137H2.0498C1.77366 2.90137 1.5498 3.12523 1.5498 3.40137V9.78223L0.902344 12.2119C0.648452 13.1642 1.36604 14.0986 2.35156 14.0986H2.0498C1.2214 14.0986 0.549838 13.427 0.549805 12.5986V3.40137C0.549805 2.57294 1.22138 1.90137 2.0498 1.90137H4.7666Z', fill: 'currentColor' }),
      );
    }
    function IconChevronDown({ size = 14, className }) {
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': 2,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
          'aria-hidden': true,
          className,
        },
        h('path', { d: 'm6 9 6 6 6-6' }),
      );
    }
    function IconCheck() {
      return h(
        'svg',
        { className: `${NS}-check`, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': true },
        h('path', { d: 'M20 6 9 17l-5-5' }),
      );
    }
    function IconPlus() {
      // 16×16 加号，与 IconFolder 同风格（currentColor stroke）
      return h(
        'svg',
        { width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', xmlns: 'http://www.w3.org/2000/svg', 'aria-hidden': true, 'stroke-width': 1.5, 'stroke-linecap': 'round' },
        h('path', { d: 'M8 3.5v9M3.5 8h9', stroke: 'currentColor' }),
      );
    }
    function IconQuoteFile() {
      // 右键菜单「引用文件」：文档折角轮廓 + 居中 @（16×16 描边，宿主菜单图标同族）
      return h(
        'svg',
        {
          width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', xmlns: 'http://www.w3.org/2000/svg', 'aria-hidden': true,
          stroke: 'currentColor', 'stroke-width': 1.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
        },
        h('path', { d: 'M4.2 1.6h4.9L13 5.4v7.7a1.5 1.5 0 0 1-1.5 1.5H4.2A1.5 1.5 0 0 1 2.7 13.1V3.1A1.5 1.5 0 0 1 4.2 1.6Z' }),
        h('path', { d: 'M9.1 1.7v3.7H13' }),
        h('circle', { cx: 7.85, cy: 9.15, r: 1.15 }),
        h('path', { d: 'M10.35 10.5v-1.35a2.5 2.5 0 1 0-2.5 2.5' }),
      );
    }
    function IconQuoteFolder() {
      // 右键菜单「引用文件夹」：文件夹轮廓 + 居中 @（与 IconQuoteFile 成对）
      return h(
        'svg',
        {
          width: 16, height: 16, viewBox: '0 0 16 16', fill: 'none', xmlns: 'http://www.w3.org/2000/svg', 'aria-hidden': true,
          stroke: 'currentColor', 'stroke-width': 1.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
        },
        h('path', { d: 'M1.7 4.6a1.4 1.4 0 0 1 1.4-1.4h3.1l1.5 1.7h5.7a1.4 1.4 0 0 1 1.4 1.4v6.3a1.4 1.4 0 0 1-1.4 1.4H3.1a1.4 1.4 0 0 1-1.4-1.4Z' }),
        h('circle', { cx: 8, cy: 9.6, r: 1 }),
        h('path', { d: 'M10.1 10.8V9.6a2.1 2.1 0 1 0-2.1 2.1' }),
      );
    }

    // 标题栏次要项用的图标（lucide 同形描边，currentColor）
    function IconUsers(props) {
      return h(
        StrokeIcon,
        props,
        h('path', { d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2' }),
        h('circle', { cx: 9, cy: 7, r: 4 }),
        h('path', { d: 'M22 21v-2a4 4 0 0 0-3-3.87' }),
        h('path', { d: 'M16 3.13a4 4 0 0 1 0 7.75' }),
      );
    }
    function IconLock(props) {
      return h(
        StrokeIcon,
        props,
        h('rect', { x: 3, y: 11, width: 18, height: 11, rx: 2 }),
        h('path', { d: 'M7 11V7a5 5 0 0 1 10 0v4' }),
      );
    }

    // 后台任务：活动脉冲图标（lucide activity 同形）
    function IconActivity(props) {
      return h(
        StrokeIcon,
        props,
        h('path', { d: 'M22 12h-4l-3 9L9 3l-3 9H2' }),
      );
    }

    // 会话图标：聊天气泡（lucide message-square 同形），空闲会话的统一标识

    // 「竖向下拉」触发器：竖向滑杆（与会话的 ⌄ 区分开）
    function IconSliders(props) {      return h(
        StrokeIcon,
        props,
        h('path', { d: 'M4 21v-7' }),
        h('path', { d: 'M4 10V3' }),
        h('path', { d: 'M12 21v-9' }),
        h('path', { d: 'M12 8V3' }),
        h('path', { d: 'M20 21v-5' }),
        h('path', { d: 'M20 12V3' }),
        h('path', { d: 'M1 14h6' }),
        h('path', { d: 'M9 8h6' }),
        h('path', { d: 'M17 16h6' }),
      );
    }

    // 胶囊用的 lucide 同形描边图标（currentColor，颜色交给 CSS token）
    function StrokeIcon({ size = 16, className, children, ...rest }) {
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': 2,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
          'aria-hidden': true,
          className,
          ...rest,
        },
        children,
      );
    }
    function IconListChecks(props) {
      return h(
        StrokeIcon,
        props,
        h('path', { d: 'm3 17 2 2 4-4' }),
        h('path', { d: 'm3 7 2 2 4-4' }),
        h('path', { d: 'M13 6h8' }),
        h('path', { d: 'M13 12h8' }),
        h('path', { d: 'M13 18h8' }),
      );
    }

    // 运行中动画唯一绘制点：track 底环 + arc 亮弧 + 实心点 dot（默认隐藏，供「实心呼吸点」用）。
    // 具体外观由根元素 <html data-dsk-spin=...> 决定（双色环/加粗环/底衬光环/实心点/原始），
    // 类名供 CSS 命中，颜色一律 currentColor → 主题 token，深浅主题自动跟随。
    function spinParts() {
      return [
        { tag: 'circle', attrs: { cx: 12, cy: 12, r: 9, className: `${NS}-spin-track` } },
        { tag: 'path', attrs: { d: 'M21 12a9 9 0 0 0-9-9', className: `${NS}-spin-arc` } },
        { tag: 'circle', attrs: { cx: 12, cy: 12, r: 6, fill: 'currentColor', stroke: 'none', className: `${NS}-spin-dot` } },
      ];
    }
    // 供 DOM 拼字符串场景（railFlyMark 等）复用同一份结构，避免手写重复。
    function spinInnerHtml() {
      return spinParts()
        .map((p) => `<${p.tag} ${Object.entries(p.attrs)
          .map(([k, v]) => (k === 'className' ? `class="${v}"` : `${k}="${v}"`))
          .join(' ')}></${p.tag}>`)
        .join('');
    }
    function IconSpinner(props) {
      return h(StrokeIcon, props, ...spinParts().map((p) => h(p.tag, p.attrs)));
    }
    function IconCircle(props) {
      return h(StrokeIcon, props, h('circle', { cx: 12, cy: 12, r: 9 }));
    }
    function IconCheckCircle(props) {
      return h(
        StrokeIcon,
        props,
        h('circle', { cx: 12, cy: 12, r: 9 }),
        h('path', { d: 'm8.5 12.5 2.5 2.5 4.5-5' }),
      );
    }
    function IconMaximize(props) {
      return h(
        StrokeIcon,
        props,
        h('path', { d: 'M8 3H5a2 2 0 0 0-2 2v3' }),
        h('path', { d: 'M21 8V5a2 2 0 0 0-2-2h-3' }),
        h('path', { d: 'M3 16v3a2 2 0 0 0 2 2h3' }),
        h('path', { d: 'M16 21h3a2 2 0 0 0 2-2v-3' }),
      );
    }

    // core API 导出表（由 temp/analysis/make-registry-2b.mjs 生成）
    const cockpitIcons = {
    IconFolder,
    IconFolderOpen,
    IconChevronDown,
    IconCheck,
    IconPlus,
    IconQuoteFile,
    IconQuoteFolder,
    IconUsers,
    IconLock,
    IconActivity,
    IconSliders,
    StrokeIcon,
    IconListChecks,
    spinParts,
    spinInnerHtml,
    IconSpinner,
    IconCircle,
    IconCheckCircle,
    IconMaximize,
    };
