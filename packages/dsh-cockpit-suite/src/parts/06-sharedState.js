    // ---------- 跨浏览器 / 跨客户端共享（profile 侧 state.json 为唯一权威） ----------
    // 宿主半的 <profileDir>/dsh-cockpit/state.json（镜像在 hostRawState）按 profile 隔离，
    // 是配置的唯一权威源。localStorage 按「浏览器 + origin」隔离、不认 profile：多个 profile
    // 实例共用同一 origin 时，若以它为准就会互相串值（侧栏宽度横跳、背景反复重绘）。
    // 故 localStorage 降级为「本机写缓存」，读取一律以 profile state（hostRawState）为准，
    // startStateSync 完成后 emitPref 把权威值刷到 UI，localStorage 彻底退出读取链路。
    const hostRawState = new Map();
    // 是否已从 profile 权威 state 同步完成：侧栏「复原收起」必须等它为 true 再判，
    // 否则首屏 hostRawState 为空、readBoolPref 回落 false，会把「收起」误判成「展开」（原 bug）。
    let stateSynced = false;
    let stateFace = null;
    let statePushTimer = null;
    const pendingStatePatch = new Map();
