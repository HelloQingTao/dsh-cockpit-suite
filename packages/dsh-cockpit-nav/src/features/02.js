    // ---------- 「设置底色」图标（lucide Droplet 同形描边，颜色交给 currentColor） ----------
    function IconTint({ size = 16 }) {
      return h(
        StrokeIcon,
        { size, className: `${NS}-tint-icon` },
        h('path', { d: 'M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z' }),
      );
    }
