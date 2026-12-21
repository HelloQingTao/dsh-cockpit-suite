/**
 * dsh-cockpit-theme — client 半（可独立安装，主题整包）
 * 依赖 dsh-cockpit-core 公共运行时（window.__dshCockpitCore / __dshCockpitCoreFace）。
 * 主题色/套餐预设/效果/质感/发光/壁纸 + 嵌入面板主题同步。
 * 对比度守卫留 core；材质库 chip 归 composer；search 样式归 search；并排镜像留 core。
 */
window.__ModuleLoader__.load({
  id: 'dsh-cockpit-theme',
  factory(require) {
    const React = require('react');
    let ReactDOM = null;
    try { ReactDOM = require('react-dom'); } catch (_) { /* optional */ }

    // core 公共运行时绑定（apply 时轮询：factory 可能早于 core apply）
    // 注意：factory 顶层这些 API 全是 null —— 只能收集，不能调用。
    let NS = 'dsh-cockpit', LOG = '[dsh-cockpit-theme]', PREF_KEYS = {}, t = (s) => s;
    let h = null, useState = null, useEffect = null;
    // MaterialSelectRow（composerVisual 视觉节自绘所需）来自 suite/25.js 单源分片，
    // 其闭包用到 useRef/useCallback/useLayoutEffect/portal，需在此绑定 core 同名 API。
    let useRef = null, useCallback = null, useLayoutEffect = null, portal = null;
    let readBoolPref = null, readPref = null, writePref = null, subscribePref = null;
    let installStyles = null, usePref = null, lsGetItem = null, lsSetItem = null;
    let Rows = null, Sections = null;
    // 延迟订阅队列：顶层 subPref(fn) 只收集，bindCore 后再 flush（照 dsh-cockpit-nav）
    const _pendingSubs = [];
    function subPref(fn) { if (typeof subscribePref === 'function') subscribePref(fn); else _pendingSubs.push(fn); }
    const bindCore = (core) => {
      if (!core) return false;
      if (typeof core.h !== 'function' || !core.NS) return false;
      NS = core.NS; PREF_KEYS = core.PREF_KEYS || PREF_KEYS;
      // 兜底文案：core 里没有的本包自造 key（t 缺失会回显原始 key）
      // 语种判定与 core/01.js 的 t 保持一致：navigator.language 是否 zh
      const _baseT = core.t || t;
      const _zh = typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('zh');
      const _pick = (pair) => _zh ? pair[0] : pair[1];
      const LOCAL_STRINGS = {
        'theme.title': ['驾驶舱 · 主题外观', 'Cockpit · Appearance'],
        'settings.theme': ['驾驶舱 · 主题外观', 'Cockpit · Appearance'],
        'theme.color.custom': ['自定义颜色', 'Custom color'],
        'theme.color.custom.hint': ['输入十六进制色值（如 #7c5cff）', 'Enter a hex color (e.g. #7c5cff)'],
        'theme.color.apply': ['应用', 'Apply'],
        'theme.step.minus': ['减小', 'Decrease'],
        'theme.step.plus': ['增大', 'Increase'],
        'theme.color.enabled': ['启用主题色', 'Theme color'],
        'theme.color.enabled.hint': ['用主题色覆盖宿主的强调色 token', 'Override the host accent tokens with a theme color'],
        'theme.color.title': ['预设颜色', 'Preset colors'],
        'theme.color.hint': ['挑一个强调色，应用到全局', 'Pick an accent color applied globally'],
        'theme.presets.enabled': ['启用预设套餐', 'Preset themes'],
        'theme.presets.enabled.hint': ['一键套用发行版配色', 'Apply a distro color scheme in one click'],
        'theme.presets.hint': ['预设的主题配色组合', 'Predefined theme color combinations'],
        'theme.presets.distro': ['发行版预设', 'Distro presets'],
        'theme.presets.distro.hint': ['仿 Linux 发行版配色', 'Linux distro-inspired palettes'],
        'theme.dot.spacing': ['点阵间距', 'Dot spacing'],
        'theme.dot.spacing.hint': ['调整点阵背景的疏密', 'Adjust the density of the dot background'],
        'theme.fx.mode': ['主题效果', 'Theme effect'],
        'theme.fx.hint': ['选择界面材质效果', 'Choose the interface material effect'],
        'theme.fx.border': ['输入框边框', 'Composer border'],
        'theme.fx.border.hint': ['调整输入框的边框样式', 'Adjust the composer input border style'],
        'theme.glow.mode': ['发光效果', 'Glow effect'],
        'theme.glow.hint': ['为强调元素添加发光', 'Add a glow to accent elements'],
        'theme.texture.mode': ['界面质感', 'Texture'],
        'theme.texture.hint': ['为界面叠加一层质感', 'Overlay a subtle texture on the interface'],
        'theme.wallpaper.enabled': ['启用壁纸', 'Wallpaper'],
        'theme.wallpaper.hint': ['为界面设置背景壁纸', 'Set a background wallpaper'],
        'theme.wallpaper.preset': ['壁纸预设', 'Wallpaper preset'],
        'theme.wallpaper.preset.hint': ['选择内置壁纸', 'Pick a built-in wallpaper'],
        'theme.wallpaper.opacity': ['壁纸不透明度', 'Wallpaper opacity'],
        'theme.wallpaper.opacity.hint': ['调整壁纸的显示强度', 'Adjust how strongly the wallpaper shows'],
        'theme.wallpaper.blur': ['壁纸模糊', 'Wallpaper blur'],
        'theme.wallpaper.blur.hint': ['给壁纸加模糊以凸显文字', 'Blur the wallpaper to keep text readable'],
      };
      t = (key, vars) => {
        if (LOCAL_STRINGS[key]) return _pick(LOCAL_STRINGS[key]);
        return _baseT(key, vars);
      };
      h = core.h || h;
      useState = core.useState || useState; useEffect = core.useEffect || useEffect;
      useRef = core.useRef || useRef; useCallback = core.useCallback || useCallback;
      useLayoutEffect = core.useLayoutEffect || useLayoutEffect; portal = core.portal || portal;
      readBoolPref = core.readBoolPref || readBoolPref;
      readPref = core.readPref || readPref; writePref = core.writePref || writePref;
      subscribePref = core.subscribePref || subscribePref;
      installStyles = core.installStyles || installStyles;
      usePref = core.usePref || usePref;
      lsGetItem = core.lsGetItem || lsGetItem; lsSetItem = core.lsSetItem || lsSetItem;
      Rows = core.Rows || Rows; Sections = core.Sections || Sections;
      if (_pendingSubs.length) {
        const list = _pendingSubs.splice(0);
        list.forEach((fn) => { try { subscribePref(fn); } catch (_) {} });
      }
      return true;
    };
