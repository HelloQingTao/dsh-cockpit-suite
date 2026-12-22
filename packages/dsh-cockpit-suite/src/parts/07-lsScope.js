    // ---------- localStorage 按 profile 命名空间 ----------
    // 不同 profile 实例可能共用同一 origin（浏览器按 origin 存 localStorage，不认 profile），
    // 若共用裸 key 就会互相串值。这里给所有本插件 localStorage 键加 `@@<profileTag>` 后缀，
    // profileTag 由 profile state.json 的路径推导（profiles/<name> → name，全局 → global）。
    // 启动几毫秒内（startStateSync 尚未拿到 path）tag 为空，此时读写一律空操作：
    // 权威值始终来自 profile state.json（hostRawState），不依赖本地缓存，短暂不写不影响正确性。
    let lsProfileTag = '';
    function lsScopedKey(key) {
      if (!lsProfileTag) return null;
      return `${key}@@${lsProfileTag}`;
    }
    function lsGetItem(key) {
      const k = lsScopedKey(key);
      if (!k) return null;
      try { return localStorage.getItem(k); } catch { return null; }
    }
    function lsSetItem(key, val) {
      const k = lsScopedKey(key);
      if (!k) return;
      try { localStorage.setItem(k, val); } catch { /* 隐私模式/超配额忽略 */ }
    }
    function lsRemoveItem(key) {
      const k = lsScopedKey(key);
      if (!k) return;
      try { localStorage.removeItem(k); } catch { /* ignore */ }
    }
    function profileTagFromPath(p) {
      try {
        const parts = String(p || '').split(/[\\/]+/);
        const i = parts.lastIndexOf('dsh-cockpit');
        if (i >= 2 && parts[i - 2] === 'profiles') {
          return String(parts[i - 1] || '').replace(/[^A-Za-z0-9_-]/g, '') || 'profile';
        }
        return 'global';
      } catch {
        return 'global';
      }
    }
    const PREF_PREFIX = `${NS}.`;
    // typert RPC 成功时可能把返回值包成 { ok, value }，这里统一拆一层（与设置页一致的写法）
    const unwrapRemote = (r) =>
      r && typeof r === 'object' && 'ok' in r && 'value' in r ? r.value : r;

