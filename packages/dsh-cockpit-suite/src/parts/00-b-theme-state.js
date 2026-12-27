/* ============================================================================
 * 统一主题状态读取（唯一状态入口）
 *
 * 原则（用户明确要求）：
 *  - 每次切换必须读取最新设置项，不保留旧主题残留；
 *  - 不读壁纸 DOM / backgroundImage URL / canvas 像素，不靠常驻轮询；
 *  - 系统深浅实时读 DOM 标记，不缓存；
 *  - 主题预设的极性来自静态表（点阵/像素/distro），设置项变更后即时重算。
 *
 * 本文件只定义函数与静态数据；对宿主状态的读取通过 getReader() 注入的回调完成，
 * 避免在 00-* 文件拼接于 00-base.js 之前时触发 TDZ。
 * ============================================================================ */
const ThemeState = (() => {
  // 由 00-base.js 在 factory 内注入的读取器（不在此处直接引用后定义的变量）
  let reader = null;

  function setReader(r) { reader = r; }

  /** 实时读系统/宿主深浅：读 DOM 标记，绝不缓存（避免切换后拿到旧档）。 */
  function getSystemDark() {
    try {
      const src = document.documentElement.getAttribute('data-ds-theme-source');
      if (src === 'dark') return true;
      if (src === 'light') return false;
      if (document.body && document.body.hasAttribute('data-ds-dark-theme')) return true;
      const cs = getComputedStyle(document.documentElement).colorScheme || '';
      if (cs.includes('dark')) return true;
      if (cs.includes('light')) return false;
    } catch { /* ignore */ }
    return false;
  }

  /** 读当前设置项的完整主题快照（草稿优先 + 深浅镜像键，全部走注入的最新 readPref）。 */
  function getCockpitTheme() {
    const read = reader && reader.readPref;
    if (typeof read !== 'function') return { dark: getSystemDark(), preset: '', fx: '', ink: null };
    const keys = reader.PREF_KEYS || {};
    const dark = getSystemDark();
    const preset = String(read(keys.themeBgPreset, 'aurora') || '');
    const fx = String(read(keys.themeFx, 'clear') || '');
    return { dark, preset, fx, ink: getPresetPolarity(preset, dark) };
  }

  /** 静态极性表：直接由设置项的预设 id + 当前深浅推导墨色，不采壁纸/URL。 */
  function getPresetPolarity(preset, dark) {
    if (!preset) return null;
    // 点阵三预设：底色写死或随深浅翻转
    if (preset === 'dots-dark') return 'light';
    if (preset === 'dots-light') return 'dark';
    if (preset === 'dots-tint') return dark ? 'light' : 'dark';
    // 像素预设：浅档用 srcLight（浅底→深墨），深档用 src（深底→白墨）
    if (preset.startsWith('pixel-')) return dark ? 'light' : 'dark';
    // distro: 前缀：由预设表的 bg.light/dark 氛围 hex 推导
    if (preset.startsWith('distro:')) {
      const hit = reader && typeof reader.findThemePreset === 'function'
        ? reader.findThemePreset(preset.slice(7)) : null;
      if (!hit || !hit.bg) return null;
      const hex = dark ? hit.bg.dark : hit.bg.light;
      const l = lastHexLuma(hex);
      return Number.isFinite(l) ? (l < 0.45 ? 'light' : 'dark') : null;
    }
    return null; // 图片/视频壁纸路径不适用静态表
  }

  function lastHexLuma(hex) {
    if (typeof hex !== 'string') return NaN;
    const m = hex.trim().match(/^#([\da-f]{3}|[\da-f]{6})$/i);
    if (!m) return NaN;
    const s = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
    const r = parseInt(s.slice(0, 2), 16) / 255;
    const g = parseInt(s.slice(2, 4), 16) / 255;
    const b = parseInt(s.slice(4, 6), 16) / 255;
    return 0.299 * r + 0.587 * g + 0.114 * b;
  }

  return Object.freeze({ setReader, getSystemDark, getCockpitTheme, getPresetPolarity });
})();
