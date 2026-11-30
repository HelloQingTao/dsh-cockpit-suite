    // ---------- 会话底色（功能 E：整个会话 item 铺底色，不改列表结构、不碰宿主会话对象） ----------
    // 8 个预设全部取自宿主真实存在的 --dsw-static-*-400 色阶（0.2.2-rc.1 实测）；
    // hex 只用于 input[type=color] 初值/预览，绝不写进 STYLE_TEXT —— installStyles() 每次
    // apply 会用整段 STYLE_TEXT 覆盖 <style>，动态色写进去会被冲掉，只能行内 inline style。
    const TINT_PRESETS = [
      { id: 'red',            css: 'var(--dsw-static-red-400)',            hex: '#f25a5a', labelKey: 'tint.color.red' },
      { id: 'amber',          css: 'var(--dsw-static-amber-400)',          hex: '#f7ad31', labelKey: 'tint.color.amber' },
      { id: 'green',          css: 'var(--dsw-static-green-400)',          hex: '#4ed17e', labelKey: 'tint.color.green' },
      { id: 'blue',           css: 'var(--dsw-static-blue-400)',           hex: '#60a5fa', labelKey: 'tint.color.blue' },
      { id: 'violet',         css: 'var(--dsw-static-violet-400)',         hex: '#a78bfa', labelKey: 'tint.color.violet' },
      { id: 'deepseek',       css: 'var(--dsw-static-deepseek-400)',       hex: '#7aaaff', labelKey: 'tint.color.indigo' },
      { id: 'neutral-bluish', css: 'var(--dsw-static-neutral-bluish-400)', hex: '#adb2b8', labelKey: 'tint.color.slate' },
      { id: 'neutral',        css: 'var(--dsw-static-neutral-400)',        hex: '#a2a4a6', labelKey: 'tint.color.gray' },
    ];

    const HEX_RE = /^#[0-9a-fA-F]{6}$/;
    function normalizeHex(value) {
      if (typeof value !== 'string') return null;
      let v = value.trim().toLowerCase();
      if (!v.startsWith('#')) v = `#${v}`;
      if (/^#[0-9a-f]{3}$/.test(v)) v = `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`;
      return HEX_RE.test(v) ? v : null;
    }
    /** 色号表里的值 → CSS 颜色：预设 id → 宿主色阶变量；自定义 #RRGGBB → 原样；脏值 → null。 */
    function tintCss(value) {
      if (!value) return null;
      if (typeof value === 'string' && value.startsWith('#')) return normalizeHex(value);
      const hit = TINT_PRESETS.find((p) => p.id === value);
      return hit ? hit.css : null;
    }
    function tintHex(value) {
      if (!value) return null;
      if (typeof value === 'string' && value.startsWith('#')) return normalizeHex(value);
      const hit = TINT_PRESETS.find((p) => p.id === value);
      return hit ? hit.hex : null;
    }
    function readTintMap() {
      const raw = readPref(PREF_KEYS.tintMap, {});
      return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    }
    /** 只写 sessionId → 色号/hex 映射，key 用 id 绝不用标题（重命名/多会话同名都不串）。 */
    function setSessionTint(sessionId, value) {
      if (!sessionId) return;
      const next = { ...readTintMap() };
      if (value) next[sessionId] = value;
      else delete next[sessionId];
      writePref(PREF_KEYS.tintMap, next);
    }
    function readTintSwatches() {
      const raw = readPref(PREF_KEYS.tintSwatches, []);
      if (!Array.isArray(raw)) return [];
      return raw.map(normalizeHex).filter(Boolean).slice(0, 24);
    }
    function addTintSwatch(hex) {
      const v = normalizeHex(hex);
      if (!v) return;
      const list = readTintSwatches();
      if (!list.includes(v)) writePref(PREF_KEYS.tintSwatches, [...list, v]);
    }
    function removeTintSwatch(hex) {
      const v = normalizeHex(hex);
      if (!v) return;
      writePref(PREF_KEYS.tintSwatches, readTintSwatches().filter((x) => x !== v));
    }
