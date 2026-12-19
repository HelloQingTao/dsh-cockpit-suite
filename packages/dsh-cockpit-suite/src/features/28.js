    // ---------- 宿主媒体仓远程调用（跨客户端共享文件本体） ----------
    function blobToBase64(blob) {
      return new Promise((resolve, reject) => {
        try {
          const fr = new FileReader();
          fr.onload = () => { const s = String(fr.result || ''); const i = s.indexOf(','); resolve(i >= 0 ? s.slice(i + 1) : ''); };
          fr.onerror = () => reject(fr.error);
          fr.readAsDataURL(blob);
        } catch (e) { reject(e); }
      });
    }
    async function remoteSaveMedia(id, blob) {
      const face = stateFace;
      if (!face || typeof face.saveMedia !== 'function') return false;
      try {
        const b64 = await blobToBase64(blob);
        const res = unwrapRemote(await face.saveMedia(id, b64));
        return !!(res && res.ok);
      } catch (e) { console.warn(LOG, 'saveMedia failed:', e?.message ?? e); return false; }
    }
    async function remoteReadMedia(id) {
      const face = stateFace;
      if (!face || typeof face.readMedia !== 'function') return null;
      try {
        const res = unwrapRemote(await face.readMedia(id));
        const b64 = res && res.ok ? res.data : null;
        if (!b64) return null;
        const bin = atob(b64);
        const len = bin.length;
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
        const meta = getLiveMeta(id);
        return new Blob([bytes], { type: (meta && meta.mime) || 'application/octet-stream' });
      } catch (e) { console.warn(LOG, 'readMedia failed:', e?.message ?? e); return null; }
    }
    async function remoteDeleteMedia(id) {
      const face = stateFace;
      if (!face || typeof face.deleteMedia !== 'function') return;
      try { await face.deleteMedia(id); } catch (e) { console.warn(LOG, 'deleteMedia failed:', e?.message ?? e); }
    }
    const liveUrlCache = new Map();   // id -> objectURL（会话内有效）
    const pendingLiveUrl = new Set(); // 正在从 IDB 取 blob 的 id，防重复
    let liveRuntime = { id: '', kind: '', videoEl: null, fadeEl: null, url: '' };
    function getLiveMeta(id) { return liveStore.get().find((m) => m && m.id === id) || null; }
    // 拿 objectURL；本机缓存 → 本机 IDB → 宿主媒体仓（跨客户端）三级回退，拿到后重跑 apply。
    function ensureLiveUrl(id) {
      if (!id) return '';
      const c = liveUrlCache.get(id);
      if (c) return c;
      if (!pendingLiveUrl.has(id)) {
        pendingLiveUrl.add(id);
        (async () => {
          let blob = null;
          try { blob = await liveIdbGet('blob:' + id); } catch { blob = null; }
          if (!blob) {
            blob = await remoteReadMedia(id);
            if (blob) { try { await liveIdbPut('blob:' + id, blob); } catch { /* ignore */ } }
          }
          pendingLiveUrl.delete(id);
          if (blob) {
            const u = URL.createObjectURL(blob);
            liveUrlCache.set(id, u);
            try { applyThemeBackgroundNow(); } catch { /* ignore */ }
          }
        })();
      }
      return '';
    }
    function liveAnimSrc(id, meta) {
      const u = ensureLiveUrl(id);
      return u || (meta && meta.thumb) || '';
    }
    // 字节层动画检测：命中返回 true 则保留原始字节（Blob）播放；否则按静态图压缩。
    // 误判成「动图」也不致命：静态 gif/webp 当背景照样能显示（只是不播放）。
    function hasAscii(bytes, str) {
      const n = str.length;
      const code = new Uint8Array(n);
      for (let i = 0; i < n; i++) code[i] = str.charCodeAt(i);
      const end = bytes.length - n;
      for (let i = 0; i <= end; i++) {
        let ok = true;
        for (let j = 0; j < n; j++) { if (bytes[i + j] !== code[j]) { ok = false; break; } }
        if (ok) return true;
      }
      return false;
    }
    function sniffAnimated(bytes, type) {
      try {
        if (type === 'image/gif') {
          let count = 0;
          for (let i = 0; i < bytes.length; i++) { if (bytes[i] === 0x2c) { count++; if (count >= 2) return true; } }
          return false;
        }
        if (type === 'image/png' || type === 'image/apng') return hasAscii(bytes, 'acTL');
        if (type === 'image/webp') return hasAscii(bytes, 'ANIM') && hasAscii(bytes, 'WEBP');
        if (type === 'image/avif') return hasAscii(bytes, 'avis') || hasAscii(bytes, 'msf1');
      } catch { /* ignore */ }
      return false;
    }
    // 判断上传文件：动图/视频 → live；其余图片 → 走原有静态压缩。
    async function classifyWallpaperFile(file) {
      const type = (file && file.type ? file.type : '').toLowerCase();
      if (type.startsWith('video/')) return { kind: 'live', live: 'video' };
      if (/^image\/(gif|webp|avif|png|apng)$/.test(type)) {
        try {
          const bytes = new Uint8Array(await file.arrayBuffer());
          if (sniffAnimated(bytes, type)) return { kind: 'live', live: 'anim', bytes };
        } catch { /* ignore */ }
      }
      return { kind: 'image' };
    }
    // 上传筛选：只接受受支持的壁纸类型（视频仅 MP4；图片 JPG/PNG/WebP/GIF/APNG/AVIF/BMP）。
    function isSupportedWallpaperFile(file) {
      const type = (file && file.type ? file.type : '').toLowerCase();
      const name = (file && file.name ? file.name : '').toLowerCase();
      const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1) : '';
      if (type === 'video/mp4' || ext === 'mp4') return true;
      if (/^image\/(jpeg|jpg|png|webp|gif|avif|apng|bmp)$/.test(type)) return true;
      return ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'apng', 'bmp'].includes(ext);
    }
    // 动图/静态图 → 首帧缩略图（dataURL，持久存元数据，用作缩略墙与冻结兜底）。
    function imageThumb(url) {
      return new Promise((resolve) => {
        try {
          const img = new Image();
          img.onload = () => {
            try {
              const max = 360;
              const iw = img.width || 1, ih = img.height || 1;
              const scale = Math.min(1, max / Math.max(iw, ih));
              const w = Math.max(1, Math.round(iw * scale)), h = Math.max(1, Math.round(ih * scale));
              const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
              cv.getContext('2d').drawImage(img, 0, 0, w, h);
              resolve(cv.toDataURL('image/jpeg', 0.82));
            } catch { resolve(''); }
          };
          img.onerror = () => resolve('');
          img.src = url;
        } catch { resolve(''); }
      });
    }
    // MP4 → 首帧缩略图（dataURL）。
    function videoThumb(url) {
      return new Promise((resolve) => {
        try {
          const v = document.createElement('video');
          v.muted = true; v.playsInline = true; v.preload = 'auto';
          let done = false;
          const finish = (val) => { if (done) return; done = true; try { v.removeAttribute('src'); if (v.load) v.load(); } catch { /* ignore */ } resolve(val); };
          const draw = () => {
            try {
              const vw = v.videoWidth, vh = v.videoHeight;
              if (!vw || !vh) return finish('');
              const max = 360; const scale = Math.min(1, max / Math.max(vw, vh));
              const w = Math.max(1, Math.round(vw * scale)), h = Math.max(1, Math.round(vh * scale));
              const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
              cv.getContext('2d').drawImage(v, 0, 0, w, h);
              finish(cv.toDataURL('image/jpeg', 0.82));
            } catch { finish(''); }
          };
          v.addEventListener('loadeddata', () => { try { v.currentTime = 0.01; } catch { draw(); } });
          v.addEventListener('seeked', draw, { once: true });
          v.addEventListener('error', () => finish(''), { once: true });
          setTimeout(() => { if (!done) draw(); }, 2500);
          v.src = url;
          try { v.load(); } catch { /* ignore */ }
        } catch { resolve(''); }
      });
    }
    // 存一条动态壁纸（Blob 进 IDB + 元数据进 list），返回 id。
    async function addLiveWallpaper(file, cls) {
      try {
        const kind = cls.live === 'video' ? 'video' : 'anim';
        const mime = (file && file.type) || (kind === 'video' ? 'video/mp4' : 'application/octet-stream');
        const parts = cls.bytes ? [cls.bytes] : [await file.arrayBuffer()];
        const blob = new Blob(parts, { type: mime });
        const id = 'lw_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
        const objectUrl = URL.createObjectURL(blob);
        let thumb = '';
        try { thumb = kind === 'video' ? await videoThumb(objectUrl) : await imageThumb(objectUrl); } catch { thumb = ''; }
        await liveIdbPut('blob:' + id, blob);
        await remoteSaveMedia(id, blob); // 同步到宿主媒体仓，跨客户端可用
        const prev = liveStore.get().slice();
        const next = [{ id, kind, mime, thumb, size: blob.size }].concat(prev).slice(0, LIVE_MAX);
        liveUrlCache.set(id, objectUrl);
        await liveStore.set(next);
        // 清理被挤出上限的旧 blob / ObjectURL（本机 + 宿主媒体仓）
        for (const d of prev.slice(LIVE_MAX - 1)) {
          if (!d || !d.id || d.id === id) continue;
          try { await liveIdbDelete('blob:' + d.id); } catch { /* ignore */ }
          try { await remoteDeleteMedia(d.id); } catch { /* ignore */ }
          const u = liveUrlCache.get(d.id);
          if (u) { try { URL.revokeObjectURL(u); } catch { /* ignore */ } liveUrlCache.delete(d.id); }
        }
        return id;
      } catch (e) { console.warn(LOG, 'add live wallpaper failed:', e?.message ?? e); return ''; }
    }
    function removeLiveDom() {
      const rt = liveRuntime || {};
      if (rt.videoEl) {
        try { rt.videoEl.pause(); } catch { /* ignore */ }
        try { rt.videoEl.removeAttribute('src'); if (rt.videoEl.load) rt.videoEl.load(); } catch { /* ignore */ }
        try { rt.videoEl.remove(); } catch { /* ignore */ }
      }
      if (rt.fadeEl) { try { rt.fadeEl.remove(); } catch { /* ignore */ } }
      liveRuntime = { id: '', kind: '', videoEl: null, fadeEl: null, url: '' };
    }
    // 采样视频首帧平均亮度（只采一次，不逐帧）。
    function sampleVideoLuma(video) {
      return new Promise((resolve) => {
        let done = false;
        const finish = (v) => { if (done) return; done = true; resolve(v); };
        const run = () => {
          try {
            const vw = video.videoWidth, vh = video.videoHeight;
            if (!vw || !vh) return finish(null);
            const s = 24;
            const cv = document.createElement('canvas'); cv.width = s; cv.height = s;
            const cx = cv.getContext('2d', { willReadFrequently: true });
            cx.drawImage(video, 0, 0, s, s);
            const d = cx.getImageData(0, 0, s, s).data;
            let sum = 0;
            for (let i = 0; i < d.length; i += 4) sum += srgbLuma(d[i], d[i + 1], d[i + 2]);
            finish(sum / (s * s));
          } catch { finish(null); }
        };
        if (video.readyState >= 2) run();
        else { video.addEventListener('loadeddata', run, { once: true }); setTimeout(() => { if (!done) run(); }, 1500); }
      });
    }
    function renderLiveAnim(liveId, meta) {
      removeLiveDom();
      liveRuntime = { id: liveId, kind: 'anim', videoEl: null, fadeEl: null, url: '' };
      const layer = document.getElementById(THEME_BG_LAYER_ID);
      if (layer) {
        const src = liveAnimSrc(liveId, meta);
        if (src) {
          layer.style.backgroundImage = `url("${src}")`;
          layer.style.backgroundSize = 'cover';
          layer.style.backgroundPosition = 'center';
        }
      }
      bgVeilContext = { type: 'anim', token: liveId, luma: null };
      paintBgVeil();
      const thumb = meta && meta.thumb;
      if (thumb) {
        sampleImageLuma(thumb).then((luma) => {
          if (bgVeilContext && bgVeilContext.type === 'anim' && bgVeilContext.token === liveId) { bgVeilContext.luma = luma; paintBgVeil(); }
        });
      }
    }
    function renderLiveVideo(liveId, meta, bgFade) {
      const layer = document.getElementById(THEME_BG_LAYER_ID);
      if (!layer) return;
      ensureLiveVisibilityBind();
      const url = ensureLiveUrl(liveId);
      const reuse = liveRuntime && liveRuntime.kind === 'video' && liveRuntime.id === liveId
        && liveRuntime.videoEl && liveRuntime.videoEl.parentNode === layer
        && (liveRuntime.videoEl.dataset.src || '') === (url || '');
      if (reuse) {
        if (liveRuntime.fadeEl) liveRuntime.fadeEl.style.background = bgFade;
        if (!bgVeilContext || bgVeilContext.type !== 'video' || bgVeilContext.token !== liveId) {
          bgVeilContext = { type: 'video', token: liveId, luma: null };
          sampleVideoLuma(liveRuntime.videoEl).then((l) => {
            if (bgVeilContext && bgVeilContext.type === 'video' && bgVeilContext.token === liveId) { bgVeilContext.luma = l; paintBgVeil(); }
          });
        }
        // 复用已有 <video> 时也要按当前「视频提亮」开关重算纱层（切换开关即时生效）
        paintBgVeil();
        if (document.hidden) { try { liveRuntime.videoEl.pause(); } catch { /* ignore */ } }
        else { try { const p = liveRuntime.videoEl.play(); if (p && p.catch) p.catch(() => {}); } catch { /* ignore */ } }
        return;
      }
      removeLiveDom();
      if (!url) {
        // 冻结首帧兜底：把缩略图铺到壁纸层
        if (meta && meta.thumb) { layer.style.backgroundImage = `url("${meta.thumb}")`; layer.style.backgroundSize = 'cover'; layer.style.backgroundPosition = 'center'; }
        bgVeilContext = { type: 'video', token: liveId, luma: null };
        paintBgVeil();
        if (meta && meta.thumb) {
          sampleImageLuma(meta.thumb).then((l) => {
            if (bgVeilContext && bgVeilContext.type === 'video' && bgVeilContext.token === liveId) { bgVeilContext.luma = l; paintBgVeil(); }
          });
        }
        liveRuntime = { id: liveId, kind: 'video', videoEl: null, fadeEl: null, url: '' };
        return;
      }
      const video = document.createElement('video');
      video.muted = true; video.loop = true; video.autoplay = true; video.playsInline = true;
      video.setAttribute('muted', ''); video.setAttribute('playsinline', ''); video.setAttribute('webkit-playsinline', '');
      video.dataset.src = url;
      video.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none;';
      const fade = document.createElement('div');
      fade.style.cssText = `position:absolute;inset:0;pointer-events:none;background:${bgFade};`;
      video.src = url;
      layer.appendChild(video);
      layer.appendChild(fade);
      liveRuntime = { id: liveId, kind: 'video', videoEl: video, fadeEl: fade, url };
      const tryPlay = () => { try { const p = video.play(); if (p && p.catch) p.catch(() => {}); } catch { /* ignore */ } };
      tryPlay();
      video.addEventListener('loadeddata', tryPlay, { once: true });
      if (document.hidden) { try { video.pause(); } catch { /* ignore */ } }
      bgVeilContext = { type: 'video', token: liveId, luma: null };
      paintBgVeil();
      sampleVideoLuma(video).then((l) => {
        if (bgVeilContext && bgVeilContext.type === 'video' && bgVeilContext.token === liveId) { bgVeilContext.luma = l; paintBgVeil(); }
      });
    }
    function applyLiveBackdrop(liveId, bgFade) {
      const meta = getLiveMeta(liveId);
      if (!meta) { liveStore.load(); bgVeilContext = null; paintBgVeil(); return; }
      if (meta.kind === 'video') renderLiveVideo(liveId, meta, bgFade);
      else renderLiveAnim(liveId, meta);
    }
    // 动图不可见时切到首帧缩略图（省 GPU），可见时切回动图 ObjectURL。
    function refreshLiveAnimFrame(hidden) {
      const rt = liveRuntime || {};
      if (!rt.id || rt.kind !== 'anim') return;
      const layer = document.getElementById(THEME_BG_LAYER_ID);
      if (!layer) return;
      const meta = getLiveMeta(rt.id);
      const url = hidden ? '' : ensureLiveUrl(rt.id);
      const src = url || (meta && meta.thumb) || '';
      if (!src) return;
      layer.style.backgroundImage = `url("${src}")`;
      layer.style.backgroundSize = 'cover';
      layer.style.backgroundPosition = 'center';
    }
    let liveVisBound = false;
    function onLiveVisibilityChange() {
      const hidden = document.hidden;
      const rt = liveRuntime || {};
      if (rt.videoEl) {
        if (hidden) { try { rt.videoEl.pause(); } catch { /* ignore */ } }
        else { try { const p = rt.videoEl.play(); if (p && p.catch) p.catch(() => {}); } catch { /* ignore */ } }
      } else if (rt.kind === 'anim') refreshLiveAnimFrame(hidden);
    }
    function onLiveWindowFocus(focused) {
      const rt = liveRuntime || {};
      if (rt.videoEl) { try { rt.videoEl.playbackRate = focused ? 1 : 0.5; } catch { /* ignore */ } }
    }
    function ensureLiveVisibilityBind() {
      if (liveVisBound || typeof document === 'undefined') return;
      liveVisBound = true;
      try { document.addEventListener('visibilitychange', onLiveVisibilityChange); } catch { /* ignore */ }
      try { window.addEventListener('focus', () => onLiveWindowFocus(true)); } catch { /* ignore */ }
      try { window.addEventListener('blur', () => onLiveWindowFocus(false)); } catch { /* ignore */ }
    }
    function useLiveHistory() {
      const [list, setList] = useState(() => liveStore.get().slice());
      useEffect(() => {
        let alive = true;
        const unsub = liveStore.subscribe(() => { if (alive) setList(liveStore.get().slice()); });
        liveStore.load();
        return () => { alive = false; unsub(); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);
      return list;
    }
    /* ===== 壁纸亮度自适应「加纱」（方案 C） =====
     * 全图壁纸下正文区没有衬底：深壁纸压深字、亮壁纸压浅字都会糊成一片。
     * 采样壁纸平均亮度 → 在壁纸层之上叠一层白纱（浅色主题）/黑纱（深色主题），
     * 把有效亮度钳进安全带，壁纸纹理与配色保留、灰字一起兜住。
     * 纱层是独立 fixed 负 z 元素，落在壁纸层之上、正文之下；深浅切换由
     * MutationObserver 监听 body[data-ds-dark-theme] 重算加纱量（无需零 JS 兜底）。 */
    const THEME_BG_VEIL_ID = `${NS}-bg-veil`;
    // sRGB 感知亮度（0~1），够用来判「背景偏亮/偏暗」。
    const srgbLuma = (r, g, b) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    function hexLuma(hex) {
      const m = /^#?([0-9a-fA-F]{6})$/.exec(String(hex || '').trim());
      if (!m) return null;
      const n = parseInt(m[1], 16);
      return srgbLuma((n >> 16) & 255, (n >> 8) & 255, n & 255);
    }
    // distro 的 bg 字符串以「…,#rrggbb」结尾：取最后一个 hex 当氛围底色算亮度。
    function lastHexLuma(str) {
      const arr = String(str || '').match(/#[0-9a-fA-F]{6}\b/g);
      return arr && arr.length ? hexLuma(arr[arr.length - 1]) : null;
    }
    // 上传图 → 24×24 缩略 canvas 取平均亮度；失败给 null（不遮）。
    function sampleImageLuma(dataUrl) {
      return new Promise((resolve) => {
        try {
          const img = new Image();
          img.onload = () => {
            try {
              const s = 24;
              const cv = document.createElement('canvas');
              cv.width = s; cv.height = s;
              const cx = cv.getContext('2d', { willReadFrequently: true });
              cx.drawImage(img, 0, 0, s, s);
              const d = cx.getImageData(0, 0, s, s).data;
              let sum = 0;
              for (let i = 0; i < d.length; i += 4) sum += srgbLuma(d[i], d[i + 1], d[i + 2]);
              resolve(sum / (s * s));
            } catch (e) { resolve(null); }
          };
          img.onerror = () => resolve(null);
          img.src = dataUrl;
        } catch (e) { resolve(null); }
      });
    }
    // 当前壁纸亮度上下文：{type:'image',token,luma} / {type:'distro',lumaLight,lumaDark} / {type:'preset'}
    let bgVeilContext = null;
    function paintBgVeil() {
      const veil = document.getElementById(THEME_BG_VEIL_ID);
      if (!veil) return;
      const ctx = bgVeilContext;
      const dark = !!(document.body && document.body.hasAttribute('data-ds-dark-theme'));
      let luma = null;
      if (ctx && (ctx.type === 'image' || ctx.type === 'anim' || ctx.type === 'video')) luma = ctx.luma;
      else if (ctx && ctx.type === 'distro') luma = dark ? ctx.lumaDark : ctx.lumaLight;
      // 白纱/提亮独立开关：图片默认开（浅色提亮、深色压纱），视频默认关（原样播放）。
      const imageVeil = readBoolPref(PREF_KEYS.themeBgImageVeil, true);
      const liveVeil = readBoolPref(PREF_KEYS.themeBgVideoVeil, false);
      if (ctx && ctx.type === 'image') {
        // 关掉提亮：浅色深色都不铺纱，直接原图
        if (!imageVeil) { veil.style.backgroundColor = 'transparent'; return; }
        // 上传图在浅色主题下不铺纱：改用壁纸本身提亮（applyImageBackdrop），避免底部露白板
        if (!dark) { veil.style.backgroundColor = 'transparent'; return; }
      }
      if (ctx && (ctx.type === 'anim' || ctx.type === 'video')) {
        // 关掉视频薄纱：视频/动图原样播放，不加白纱也不加黑纱
        if (!liveVeil) { veil.style.backgroundColor = 'transparent'; return; }
      }
      if (luma == null || !Number.isFinite(luma)) { veil.style.backgroundColor = 'transparent'; return; }
      // 浅色主题正文是深字，背景要够亮（目标 ≥ LMIN）；深色主题正文浅字，背景要够暗（目标 ≤ LMAX）。
      const LMIN = 0.62;
      const LMAX = 0.22;
      const CAP = 0.72;
      let alpha = 0;
      if (dark) {
        if (luma > LMAX) alpha = Math.min(CAP, (luma - LMAX) / Math.max(luma, 0.0001));
      } else {
        if (luma < LMIN) alpha = Math.min(CAP, (LMIN - luma) / Math.max(1 - luma, 0.0001));
      }
      veil.style.backgroundColor = dark
        ? `rgba(10,10,12,${alpha.toFixed(3)})`
        : `rgba(255,255,255,${alpha.toFixed(3)})`;
    }
    // 浅色主题「壁纸提亮保纹理」：对上传图做 gamma 色调映射（暗部提亮多、亮部提亮少），
    // 让壁纸整体够亮以便深字阅读，同时保住原有暖色纹理，不铺平白纱。
    // 缓存最近一次的提亮结果，theme 切换/参数调整时避免重复重算。
    let bgLiftCache = { token: '', gamma: 0, url: '', pending: '' };
    const BG_LIFT_TARGET = 0.60; // 浅色下壁纸平均亮度目标
    function buildGammaImage(dataUrl, gamma) {
      return new Promise((resolve) => {
        try {
          const img = new Image();
          img.onload = () => {
            try {
              const max = 1400;
              const scale = Math.min(1, max / Math.max(img.width || 1, img.height || 1));
              const w = Math.max(1, Math.round((img.width || 1) * scale));
              const h = Math.max(1, Math.round((img.height || 1) * scale));
              const cv = document.createElement('canvas');
              cv.width = w; cv.height = h;
              const cx = cv.getContext('2d', { willReadFrequently: true });
              cx.drawImage(img, 0, 0, w, h);
              const id = cx.getImageData(0, 0, w, h);
              const d = id.data;
              const inv = 1 / gamma;
              const lut = new Uint8Array(256);
              for (let i = 0; i < 256; i++) lut[i] = Math.round(255 * Math.pow(i / 255, inv));
              for (let i = 0; i < d.length; i += 4) {
                d[i] = lut[d[i]]; d[i + 1] = lut[d[i + 1]]; d[i + 2] = lut[d[i + 2]];
              }
              cx.putImageData(id, 0, 0);
              resolve(cv.toDataURL('image/jpeg', 0.9));
            } catch (e) { resolve(null); }
          };
          img.onerror = () => resolve(null);
          img.src = dataUrl;
        } catch (e) { resolve(null); }
      });
    }
    // 「可见度」渐变叠层：值越大底色越透明（壁纸越清晰），越小底色越浓。壁纸层与预置渐变共用。
    function bgFadeLayer() {
      const v = clampNum(readPref(PREF_KEYS.themeBgOpacity, 80), 20, 100, 80);
      const c = `color-mix(in srgb,var(--dsw-alias-bg-base,#16161a) ${100 - v}%,transparent)`;
      return `linear-gradient(${c},${c})`;
    }
    // 统一设置壁纸层背景图并叠加可见度渐变（applyImageBackdrop 各分支都用它，避免漏掉渐叠层）。
    function setLayerBgImage(url) {
      const layer = document.getElementById(THEME_BG_LAYER_ID);
      if (!layer) return;
      layer.style.backgroundImage = url ? `${bgFadeLayer()},url("${url}")` : '';
      try { scheduleTabbarColors(); } catch (e) { /* ignore */ }
    }
    // 依据当前主题与壁纸亮度，设置壁纸层背景图（浅色=提亮版原图 / 深色=原图）与纱层（深色叠黑纱）。
    function applyImageBackdrop() {
      const ctx = bgVeilContext;
      if (!ctx || ctx.type !== 'image') { paintBgVeil(); return; }
      const layer = document.getElementById(THEME_BG_LAYER_ID);
      const veil = document.getElementById(THEME_BG_VEIL_ID);
      const dark = !!(document.body && document.body.hasAttribute('data-ds-dark-theme'));
      const token = ctx.token;
      if (dark) {
        // 深色主题：用户认可的原黑纱方案，壁纸用原图，纱量交给 paintBgVeil
        setLayerBgImage(token);
        paintBgVeil();
        return;
      }
      // 浅色主题：不铺纱，改用提亮后的壁纸
      if (veil) veil.style.backgroundColor = 'transparent';
      // 关闭「图片提亮」：浅色直出原图，不做 gamma 提亮
      if (!readBoolPref(PREF_KEYS.themeBgImageVeil, true)) { setLayerBgImage(token); return; }
      const luma = ctx.luma;
      if (luma == null || !Number.isFinite(luma)) return; // 采样回来后会再次调用
      let gamma = 1;
      if (luma > 0.0001 && luma < BG_LIFT_TARGET) {
        gamma = clampNum(Math.log(luma) / Math.log(BG_LIFT_TARGET), 1, 4.6);
      }
      if (gamma <= 1.02) {
        setLayerBgImage(token);
        return;
      }
      if (bgLiftCache.token === token && Math.abs(bgLiftCache.gamma - gamma) < 0.02 && bgLiftCache.url) {
        setLayerBgImage(bgLiftCache.url);
        return;
      }
      const pendKey = token + '|' + gamma.toFixed(2);
      if (bgLiftCache.pending === pendKey) return; // 正在生成，避免重复
      bgLiftCache.pending = pendKey;
      buildGammaImage(token, gamma).then((url) => {
        if (bgLiftCache.pending === pendKey) bgLiftCache.pending = '';
        if (!url) return;
        bgLiftCache = { token, gamma, url, pending: '' };
        if (bgVeilContext && bgVeilContext.type === 'image' && bgVeilContext.token === token
          && !(document.body && document.body.hasAttribute('data-ds-dark-theme'))) {
          const l2 = document.getElementById(THEME_BG_LAYER_ID);
          setLayerBgImage(url);
        }
      });
    }
    let bgVeilObserver = null;
    function ensureBgVeilObserver() {
      if (bgVeilObserver || typeof MutationObserver === 'undefined' || !document.body) return;
      bgVeilObserver = new MutationObserver(() => {
        // 主题深浅切换：bg-base 的原值随主题变（浅 #fff / 深 #151517），必须整层重跑，
        // 才能用「当前主题」的不透明底色重建玻璃 token 网；否则沿用旧主题的字面量会翻车。
        applyThemeBackgroundNow();
      });
      try { bgVeilObserver.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] }); } catch (e) { /* 忽略 */ }
    }
    function ensureBgVeilEl(layer) {
      let veil = document.getElementById(THEME_BG_VEIL_ID);
      if (!veil) {
        veil = document.createElement('div');
        veil.id = THEME_BG_VEIL_ID;
        veil.setAttribute('aria-hidden', 'true');
        veil.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;z-index:-1;pointer-events:none;background-color:transparent;transition:background-color .2s ease;';
      }
      if (!veil.parentNode) {
        // 紧随壁纸层之后插入 → 同 z-index 下后绘制，盖在壁纸层之上、正文之下
        if (layer && layer.parentNode) layer.insertAdjacentElement('afterend', veil);
        else document.body.appendChild(veil);
      }
      return veil;
    }

    // 「可见度」语义升级迁移：旧版默认 30（=面板不透明度），新版=壁纸浓淡默认 80。
    // 旧值偏低会让壁纸显得很淡，首次升级把 <60 的旧值抬到 80；已迁移则尊重用户后续设置。
    function migrateThemeBgVisibility() {
      try {
        const flag = `${NS}.themeBgOpacity.v2`;
        if (lsGetItem(flag) === '1') return;
        const raw = lsGetItem(PREF_KEYS.themeBgOpacity);
        const n = Number(raw);
        if (raw == null || !Number.isFinite(n) || n < 60) {
          lsSetItem(PREF_KEYS.themeBgOpacity, '80');
        }
        lsSetItem(flag, '1');
      } catch { /* ignore */ }
    }

    // 「质感/发光」拆分迁移：早期「悬浮柔光」是质感里的一个单选项（themeTexture==='glow'）。
    // 拆成「质感(无/噪点/纸质)」+「发光独立开关(themeGlow)」后，把旧值一次性迁移：
    // themeTexture==='glow' → themeGlow=true + themeTexture='none'，避免用户设置凭空丢失。
    function migrateThemeGlowSplit() {
      try {
        const flag = `${NS}.themeGlowSplit.v1`;
        if (lsGetItem(flag) === '1') return;
        if (readPref(PREF_KEYS.themeTexture, 'none') === 'glow') {
          writePref(PREF_KEYS.themeTexture, 'none');
          writePref(PREF_KEYS.themeGlow, 'soft');
        }
        lsSetItem(flag, '1');
      } catch { /* ignore */ }
    }

    // 「默认实底」迁移：早期主题效果只有 none/frosted/liquid。现在把「无」拆成
    // 「默认实底(solid)」和「通透材质(clear)」两端。旧的 'none'（30% 轻玻璃）其实更接近
    // 透明一端，故一次性迁移 none → clear，保留用户原本观感；从未设置过（无 key）则走新默认 solid。
    function migrateThemeFxSplit() {
      try {
        const flag = `${NS}.themeFxSplit.v1`;
        if (lsGetItem(flag) === '1') return;
        if (lsGetItem(PREF_KEYS.themeEffect) === 'none') {
          writePref(PREF_KEYS.themeEffect, 'clear');
        }
        lsSetItem(flag, '1');
      } catch { /* ignore */ }
    }

    // 读取「不透明主题底色」（bg-base 的官方原值：浅 #fff / 深 #151517）。
    // 关键点：bg-base 定义在 body 上（html 为空）；本插件随后会把 body 的 bg-base 改成半透明玻璃，
    // 所以读取时要临时禁用本插件 styleEl，才能拿到未被覆盖的官方底色。
    function readBaseOpaque() {
      const el = document.getElementById(THEME_BG_STYLE_ID);
      const was = el ? el.disabled : false;
      if (el) el.disabled = true;
      let v = '';
      try { v = getComputedStyle(document.body).getPropertyValue('--dsw-alias-bg-base').trim(); } catch { /* ignore */ }
      if (el) el.disabled = was;
      if (!/^#[0-9a-fA-F]{3,8}$/.test(v) && !/^rgb/.test(v)) {
        v = document.body && document.body.hasAttribute('data-ds-dark-theme') ? '#151517' : '#ffffff';
      }
      return v;
    }

    /* ===== 侧栏本地对比度守卫（方案 D：一次性 GPU，无逐帧 rAF） =====
     * 侧栏压在壁纸暗角时，全局加纱救不了局部的糊。这里只在壁纸/主题/可见度/resize 变更时
     * 用 32×32 离屏 canvas 采样「侧栏宽度」这一条竖带的平均亮度，缓存成一次判定：
     *   - 暗角 → 深色卡片 + 浅色字（并把侧栏底色压深、加背模糊）；
     *   - 亮角 → 浅色卡片 + 深色字；
     * 保底不透明度按「需要多实才能拉开对比」动态算（越一侧偏越透，越接近中间越实），
     * 兼顾玻璃感与可读性。滚动/输入/hover 完全不重算（壁纸层 fixed 不随滚动）。 */
    function sampleImageRegionLuma(dataUrl, frac) {
      return new Promise((resolve) => {
        try {
          const img = new Image();
          img.onload = () => {
            try {
              const s = 32;
              const cv = document.createElement('canvas');
              cv.width = s; cv.height = s;
              const cx = cv.getContext('2d', { willReadFrequently: true });
              cx.drawImage(img, 0, 0, s, s);
              const d = cx.getImageData(0, 0, s, s).data;
              const cols = Math.max(1, Math.min(s, Math.round(s * frac)));
              let rs = 0, rn = 0, os = 0;
              for (let y = 0; y < s; y++) {
                for (let x = 0; x < s; x++) {
                  const i = (y * s + x) * 4;
                  const L = srgbLuma(d[i], d[i + 1], d[i + 2]);
                  os += L;
                  if (x < cols) { rs += L; rn++; }
                }
              }
              resolve({ region: rs / Math.max(rn, 1), overall: os / (s * s) });
            } catch (e) { resolve(null); }
          };
          img.onerror = () => resolve(null);
          img.src = dataUrl;
        } catch (e) { resolve(null); }
      });
    }

    /** 采样「图片横向 [x0,x1] 竖带」的平均亮度（0~1）：给右栏这类靠右的面板判极性用。 */
    function sampleImageBandLuma(dataUrl, x0, x1) {
      return new Promise((resolve) => {
        try {
          const img = new Image();
          img.onload = () => {
            try {
              const s = 32;
              const cv = document.createElement('canvas');
              cv.width = s; cv.height = s;
              const cx = cv.getContext('2d', { willReadFrequently: true });
              cx.drawImage(img, 0, 0, s, s);
              const d = cx.getImageData(0, 0, s, s).data;
              const a = Math.max(0, Math.min(1, Number.isFinite(x0) ? x0 : 0.6));
              const b = Math.max(a, Math.min(1, Number.isFinite(x1) ? x1 : 1));
              const c0 = Math.min(s - 1, Math.floor(a * s));
              const c1 = Math.max(c0 + 1, Math.min(s, Math.ceil(b * s)));
              let rs = 0, rn = 0, os = 0;
              for (let y = 0; y < s; y++) {
                for (let x = 0; x < s; x++) {
                  const i = (y * s + x) * 4;
                  const L = srgbLuma(d[i], d[i + 1], d[i + 2]);
                  os += L;
                  if (x >= c0 && x < c1) { rs += L; rn++; }
                }
              }
              resolve({ region: rs / Math.max(rn, 1), overall: os / (s * s) });
            } catch (e) { resolve(null); }
          };
          img.onerror = () => resolve(null);
          img.src = dataUrl;
        } catch (e) { resolve(null); }
      });
    }
    let sidebarContrastToken = 0;
    let sidebarContrastRAF = 0;
    let sidebarContrastResizeBound = false;
    const SIDEBAR_CONTRAST_VARS = ['--dsw-alias-label-primary', '--dsw-alias-label-primary-inverted',
      '--dsw-alias-label-secondary',
      '--dsw-alias-label-tertiary', '--dsw-alias-label-quaternary', '--dsw-alias-label-dimmed',
      '--dsw-alias-bg-layer-1', '--dsw-alias-bg-layer-2',
      '--dsw-alias-bg-overlay', '--cx-side-alpha', '--cx-side-base'];

    // ── 通用对比度守卫（用户 2026-11-16 拍板：抽成通用实现，写进主题适配技能） ──
    // 把「采样 → 判极性 → 覆写 label token（+ 可选表面层）」收成一份实现，
    // 左侧栏、任务胶囊、以及以后任何自绘表面都调它，保证同款技术、同款色值，
    // 不会再出现「某块浮层只吃静态 token、搭在花/亮壁纸上就发灰」的孤立样式。
    const CONTRAST_LABEL_TOKENS = {
      // primary-inverted 必须跟 primary 成对翻转：宿主品牌 wordmark 的 HARNESS 字母用的是
      // --dsw-alias-label-primary-inverted（底色则吃 currentColor=label-primary）。只覆写 primary
      // 不改 inverted，浅色主题下就会出现「白底白字」（HARNESS 徽标看不见）。
      dark: { primary: '#f5f3ef', inverted: '#353638', secondary: 'rgba(245,243,239,.90)', tertiary: 'rgba(245,243,239,.74)', quaternary: 'rgba(245,243,239,.62)', dimmed: 'rgba(245,243,239,.55)' },
      light: { primary: '#0f1115', inverted: '#ffffff', secondary: '#40464d', tertiary: '#5f656c', quaternary: '#737981', dimmed: '#838990' },
    };
    const CONTRAST_SURFACE_TOKENS = {
      dark: { layer1: 'color-mix(in srgb,#fff 6%,transparent)', layer2: 'color-mix(in srgb,#fff 8%,transparent)', overlay: 'color-mix(in srgb,#fff 10%,transparent)' },
      light: { layer1: 'color-mix(in srgb,#fff 60%,transparent)', layer2: 'color-mix(in srgb,#fff 70%,transparent)', overlay: 'color-mix(in srgb,#fff 80%,transparent)' },
    };
    function applyContrastTokens(el, darkCard, alpha, opts) {
      if (!el) return;
      const key = darkCard ? 'dark' : 'light';
      const labels = CONTRAST_LABEL_TOKENS[key];
      el.setAttribute('data-cx-side', key);
      el.style.setProperty('--cx-side-alpha', String(Number((Number.isFinite(alpha) ? alpha : 0.18).toFixed(3))));
      el.style.setProperty('--cx-side-base', darkCard ? '#0b0b0d' : '#f7f6f4');
      for (const k of ['primary', 'secondary', 'tertiary', 'quaternary', 'dimmed']) {
        el.style.setProperty(`--dsw-alias-label-${k}`, labels[k]);
      }
      // 同步翻转 inverted，保持「底色/前景」这对 token 的一致性（否则宿主品牌徽标会白底白字）。
      el.style.setProperty('--dsw-alias-label-primary-inverted', labels.inverted);
      // 表面层（bg-layer-*）只给「自带实底、需要整块压暗/提亮」的容器用；
      // 胶囊这类表面本身已由主题 token 自适应，覆写 bg-layer-2 会把玻璃底改坏，故默认不碰。
      if (opts && opts.surface) {
        const s = CONTRAST_SURFACE_TOKENS[key];
        el.style.setProperty('--dsw-alias-bg-layer-1', s.layer1);
        el.style.setProperty('--dsw-alias-bg-layer-2', s.layer2);
        el.style.setProperty('--dsw-alias-bg-overlay', s.overlay);
      }
    }
    function clearContrastTokens(el) {
      if (!el) return;
      el.removeAttribute('data-cx-side');
      for (const p of SIDEBAR_CONTRAST_VARS) { try { el.style.removeProperty(p); } catch (e) { /* ignore */ } }
    }
    let lastContrastState = null;
    let lastSidebarColEl = null;
    // 把侧栏算出的极性/纱量镜像给任务胶囊：同一张壁纸、同一主题，同款技术。
    // 胶囊没常驻（无任务 / 被关）时安全跳过；capsule-box 是胶囊的固定浮层容器，变量会继承给胶囊与面板。
    function mirrorContrastToCapsule() {
      if (typeof document === 'undefined') return;
      const box = document.querySelector(`.${NS}-capsule-box`);
      if (!box) return;
      if (!lastContrastState) { clearContrastTokens(box); return; }
      applyContrastTokens(box, lastContrastState.darkCard, lastContrastState.alpha, { surface: false });
    }
    // 把同一份极性/纱量镜像给「会话标签条」：非激活标签已由 secondary 提到 primary，
    // 在任意壁纸（亮壁纸→深字、暗壁纸→浅字）下都保持可读；不铺任何底色（surface:false），
    // 仍保持标签条透明、不给宿主背景再叠一层。host 未挂载（单会话无标签条）时安全跳过。
    function mirrorContrastToTabbar() {
      if (typeof document === 'undefined') return;
      const host = document.querySelector(`.${NS}-tabbar-host`);
      if (!host) return;
      if (!lastContrastState) { clearContrastTokens(host); return; }
      applyContrastTokens(host, lastContrastState.darkCard, lastContrastState.alpha, { surface: false });
    }
    // ===== 会话标签条 · 方案B：逐标签采样壁纸局部亮度 → 自适应深浅字 + 光晕；激活胶囊品牌轻染 =====
    // 只在「有静态壁纸图」时启用（host 上打 data-tb-wall="1"）；无壁纸/预设渐变/动图时回落到原生 label token。
    // 采样源＝壁纸层当前真正绘制的背景图 URL（浅色主题是 bgLift 提亮版、深色是原图），按背景 background-size:cover 反向映射到图坐标。
    let tabColorTimer = 0;
    let tabWallCanvas = null; // { url, ready, cv, cw, ch, imgNatW, imgNatH }
    const tabWallImgCache = new Map();
    function scheduleTabbarColors() {
      if (typeof document === 'undefined') return;
      if (tabColorTimer) return;
      tabColorTimer = setTimeout(() => {
        tabColorTimer = 0;
        try { refreshTabbarColors(); } catch (e) { /* ignore */ }
        try { refreshHeaderColors(); } catch (e) { /* ignore */ }
      }, 60);
    }
    // header 一行按钮（右上/视图行/Creator mode label）逐按钮采样其背后壁纸亮度 → data-hdr-fg 极性：
    // 暗壁纸区=light→图标翻白+深晕，亮壁纸区=dark→图标翻黑+浅晕。跟 tabbar 同款工具链/同款判据，
    // 任意壁纸都能看清；无静态壁纸(渐变/动图/关闭)时清掉标记，回落到静态 label-primary token 兜底。
    function refreshHeaderColors() {
      if (typeof document === 'undefined') return;
      const btns = document.querySelectorAll(THEME_COMPOSER_CHIP_HEADER_LIFT_SEL);
      const url = lastBgImageUrl();
      if (!url) {
        const vink = programmaticBgInk() || videoInk();
        if (vink) btns.forEach((b) => b.setAttribute('data-hdr-fg', vink));
        else btns.forEach((b) => b.removeAttribute('data-hdr-fg'));
        return;
      }
      const layer = document.getElementById(THEME_BG_LAYER_ID);
      const cvObj = getTabWallCanvas(url);
      if (!layer || !cvObj) { btns.forEach((b) => b.removeAttribute('data-hdr-fg')); return; }
      const lr = layer.getBoundingClientRect();
      if (!lr.width || !lr.height) return;
      const scale = Math.max(lr.width / cvObj.imgNatW, lr.height / cvObj.imgNatH);
      const offX = (lr.width - cvObj.imgNatW * scale) / 2;
      const offY = (lr.height - cvObj.imgNatH * scale) / 2;
      // 全局壁纸亮度：整幅偏暗就统一用白墨。噪点/大面积暗底时，逐按钮平均会被局部亮斑带偏
      // →个别元素(如会话标题)误判深墨压回深壁纸上（用户 2026-11-22 报"标题/页签又看不清"的根因）。
      // 仅当整幅明显偏亮才走逐点 WCAG 二选一。
      let globalL = 0;
      try { const g = tabRegionColor(cvObj, 0, 0, cvObj.imgNatW, cvObj.imgNatH); if (g) globalL = relLuminance(g.r, g.g, g.b); } catch (e) { /* ignore */ }
      const forceWhite = globalL > 0.02 && globalL < 0.40;
      // 判据：谁的对比度更高就用谁（WCAG 同款算法），中灰区让白墨带 15% 偏好——
      // 噪点壁纸里黑细线特别容易被暗斑吞掉，宁可用白墨+黑晕在灰底上也比黑墨清楚。
      // 旧版用固定亮度阈值 0.45（>0.45 才黑墨），中灰噪点(0.22~0.44)全被判成暗底→白墨压灰底，
      // 用户 2026-11-19 报「右上搜索/更多仍然看不见」就是这个 bug。
      const HDR_LIGHT_L = 0.910; // 白墨 #f7f5ef
      const HDR_DARK_L = 0.0061; // 黑墨 #12141a
      btns.forEach((b) => {
        let br; try { br = b.getBoundingClientRect(); } catch (e) { return; }
        if (!br.width) return;
        const st = tabRegionColor(cvObj,
          (br.left - lr.left - offX) / scale, (br.top - lr.top - offY) / scale,
          (br.right - lr.left - offX) / scale, (br.bottom - lr.top - offY) / scale);
        if (!st) { b.removeAttribute('data-hdr-fg'); return; }
        // 判极性必须按「图标真正压着的底」算，而不是裸壁纸——中间还隔着两层半透明面：
        // ①header 自己的底（bg-base 提亮/压暗一档）②按钮自己的玻璃芯片（白 16% + blur + saturate）。
        // 只采壁纸会把浅灰芯片当暗底 → 白墨压在提亮后的芯片上，还是看不见
        // （用户 2026-11-19 二次投诉「右上搜索/更多仍然看不见」的真因，真机逐点比对确认）。
        const parseRgba = (css) => {
          const s = String(css || '');
          // color(srgb 1 1 1 / .25) 这种写法 r/g/b 是 0~1 浮点，普通 rgb()/rgba() 是 0~255
          const m = s.match(/[\d.]+/g);
          if (!m || m.length < 3) return null;
          const isFloatFmt = /^color\(/i.test(s);
          const k = isFloatFmt ? 255 : 1;
          const a = m.length >= 4 ? parseFloat(m[3]) : 1;
          return [+m[0] * k, +m[1] * k, +m[2] * k, a];
        };
        const dropOver = (rgba, base) => (rgba && rgba[3] > 0.01)
          ? [rgba[0] * rgba[3] + base[0] * (1 - rgba[3]), rgba[1] * rgba[3] + base[1] * (1 - rgba[3]), rgba[2] * rgba[3] + base[2] * (1 - rgba[3])]
          : base;
        let bg = [st.r, st.g, st.b];
        let isGlass = false; try { isGlass = b.matches(THEME_COMPOSER_CHIP_HEADER_GLASS_SEL); } catch (e) { /* ignore */ }
        // 裸壁纸+header 底 的亮度：用来判断芯片要不要「加强」（暗壁纸上 16% 白芯片=隐身）
        // 极性按「裸壁纸」判：header 自己那层半透明白玻璃（约 25% 白）是 cockpit 铺的装饰，
        // 若并进采样会把暗壁纸抬成"中亮"→误判深墨，而实际观感仍以壁纸为主
        // （用户 2026-11-22 报顶部标题/页签在深壁纸上又看不清）。故不再把 header 底色并入。
        let wallL = relLuminance(bg[0], bg[1], bg[2]);
        try {
          const own = parseRgba(getComputedStyle(b).backgroundColor);
          const chipAlpha = own ? own[3] : 0;
          if (isGlass && chipAlpha > 0.05) {
            // 统一用与输入框底部按钮同款的 16% 白玻璃芯片（不再按壁纸亮度升到 .55 强白，
            // 用户 2026-11-19 明确「顶部按钮要和底部完全一样」，强档会显得过亮）。
            b.removeAttribute('data-hdr-chip');
            bg = dropOver([255, 255, 255, 0.16], bg);
          } else {
            b.removeAttribute('data-hdr-chip');
            bg = dropOver(own, bg);
          }
        } catch (e) { /* ignore */ }
        let bgL = relLuminance(bg[0], bg[1], bg[2]);
        // 统一按「图标真正压着的合成底色」算对比度：黑墨/白墨谁对比度高用谁，中灰区给白墨 15% 偏好
        // （噪点壁纸里黑细线容易被暗斑吞掉，白墨+黑晕在灰底上更稳）。
        // 注意：绝不能按「有没有玻璃芯片」写死墨色——芯片只有 16% 白，压在深色壁纸上仍是深灰，
        // 浅色主题写死黑墨会在深壁纸区变成「黑图标压深灰芯片」再次看不见（用户 2026-11-19 报「没效果」）。
        const cWhite = (HDR_LIGHT_L + 0.05) / (bgL + 0.05);
        const cDark = (bgL + 0.05) / (HDR_DARK_L + 0.05);
        const dark = forceWhite ? false : (cDark > cWhite * 1.15);
        // 右栏「视图底衬」生效时，按钮实际压在衬底（浅 .5 白 / 深 .5 暗）上，而不是裸壁纸——
        // 继续按裸壁纸判极性会给白墨，压在近白衬底上就隐形（用户 2026-12-12 报按钮看不见）。
        // 对衬底起作用的面板内按钮强制按衬底极性上墨：浅衬底→深墨，深衬底→浅墨。
        try {
          const rp = b.closest('[data-sidebar-right-panel]');
          if (rp) {
            const rMode = rp.getAttribute('data-sidebar-right-panel') || '';
            const rBacking = readPref(PREF_KEYS.rightbarBacking, 'fullscreen');
            if (rBacking === 'always' || (rBacking === 'fullscreen' && rMode === 'fullscreen')) {
              const darkBacking = !!(typeof document !== 'undefined' && document.body && document.body.hasAttribute('data-ds-dark-theme'));
              b.setAttribute('data-hdr-fg', darkBacking ? 'light' : 'dark');
              return;
            }
          }
        } catch (e) { /* ignore */ }
        b.setAttribute('data-hdr-fg', dark ? 'dark' : 'light');
      });
    }
    function lastBgImageUrl() {
      const layer = document.getElementById(THEME_BG_LAYER_ID);
      if (!layer) return '';
      const bi = layer.style.backgroundImage || '';
      let url = '';
      try {
        const re = /url\((['"]?)([^'")]+)\1\)/g; let m;
        while ((m = re.exec(bi))) url = m[2];
      } catch (e) { /* ignore */ }
      return url;
    }
    function buildTabWallCanvas(url, img) {
      if (tabWallCanvas && tabWallCanvas.url === url && tabWallCanvas.ready) return tabWallCanvas;
      const nw = img.naturalWidth || img.width; const nh = img.naturalHeight || img.height;
      if (!nw || !nh) return null;
      const max = 1000; const s = Math.min(1, max / Math.max(nw, nh));
      const cw = Math.max(1, Math.round(nw * s)); const ch = Math.max(1, Math.round(nh * s));
      const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
      const cx = cv.getContext('2d', { willReadFrequently: true });
      if (!cx) return null;
      cx.drawImage(img, 0, 0, cw, ch);
      tabWallCanvas = { url, ready: true, cv, cw, ch, imgNatW: nw, imgNatH: nh };
      return tabWallCanvas;
    }
    function getTabWallCanvas(url) {
      if (!url) return null;
      if (tabWallCanvas && tabWallCanvas.url === url && tabWallCanvas.ready) return tabWallCanvas;
      let img = tabWallImgCache.get(url);
      if (!img) {
        img = new Image();
        img.onload = () => { try { buildTabWallCanvas(url, img); } catch (e) { /* ignore */ } scheduleTabbarColors(); };
        img.onerror = () => { /* ignore */ };
        try { img.src = url; } catch (e) { return null; }
        tabWallImgCache.set(url, img);
        return null;
      }
      if (!img.complete || !img.naturalWidth) return null;
      try { return buildTabWallCanvas(url, img); } catch (e) { return null; }
    }
    function tabRegionColor(cvObj, ix0, iy0, ix1, iy1) {
      const { cv, cw, ch, imgNatW, imgNatH } = cvObj;
      const kx = cw / imgNatW; const ky = ch / imgNatH;
      let x0 = Math.floor(ix0 * kx); let x1 = Math.ceil(ix1 * kx);
      let y0 = Math.floor(iy0 * ky); let y1 = Math.ceil(iy1 * ky);
      x0 = Math.max(0, Math.min(cw - 1, x0)); x1 = Math.max(x0 + 1, Math.min(cw, x1));
      y0 = Math.max(0, Math.min(ch - 1, y0)); y1 = Math.max(y0 + 1, Math.min(ch, y1));
      let d;
      try { d = cv.getContext('2d', { willReadFrequently: true }).getImageData(x0, y0, x1 - x0, y1 - y0).data; }
      catch (e) { return null; }
      let sr = 0, sg = 0, sb = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 26) continue;
        sr += d[i]; sg += d[i + 1]; sb += d[i + 2];
        n++;
      }
      if (!n) return null;
      return { r: sr / n, g: sg / n, b: sb / n };
    }
    function relLuminance(r, g, b) {
      const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    }
    // CSS 里两套文字墨色的相对亮度（#f7f5ef≈0.910 / #12141a≈0.0061），用于挑对比度更高的那一种
    const TB_LIGHT_L = 0.910;
    const TB_DARK_L = 0.0061;
    // 视频/动图壁纸没有静态图 URL（lastBgImageUrl 为空），逐点采样会整体退化。
    // 直接从 <video> 当前帧做同步亮度采样，让 header/tabbar/hero/rightbar 的守卫在视频壁纸下也生效。
    function liveBgVideoEl() {
      const layer = document.getElementById(THEME_BG_LAYER_ID);
      const v = layer ? layer.querySelector('video') : null;
      return (v && v.readyState >= 2 && v.videoWidth) ? v : null;
    }
    /** 程序化背景的「静态极性表」（方案 A，用户 2026-12-02 报点阵黑字压黑底）：
     *  点阵背景没有 backgroundImage URL（lastBgImageUrl 为空串），逐点采样链整体失效。
     *  但点阵底色是我们自己写死的（buildDotBackground），极性可以直接查表：
     *  - dots-dark：base #16161a 近黑 → 全局白墨（'light'）
     *  - dots-light：base #f2f2f5 浅灰 → 全局深墨（'dark'）
     *  - dots-tint：底色 color-mix(brand 12%, bg-base) 随主题深浅翻转 → 按当前主题极性给墨
     *  返回 'light'(白墨) / 'dark'(深墨) / null（非点阵，交给 videoInk/既有兜底）。
     *  注意：只查 bgPref，不碰图片/像素/视频壁纸路径——它们要么有 URL、要么走 videoInk，行为不变。 */
    function programmaticBgInk() {
      try {
        if (!isBackgroundVisible()) return null;
        const bgPref = String(readPref(PREF_KEYS.themeBgPreset, 'aurora'));
        if (!THEME_DOT_PRESETS.some((p) => p.id === bgPref)) return null;
        if (bgPref === 'dots-dark') return 'light';
        if (bgPref === 'dots-light') return 'dark';
        // dots-tint：底色随主题（浅主题=浅底→深墨，深主题=深底→白墨）
        const darkTheme = !!(document.body && document.body.hasAttribute('data-ds-dark-theme'));
        return darkTheme ? 'light' : 'dark';
      } catch (e) { return null; }
    }
    function videoInk() {
      const v = liveBgVideoEl();
      if (!v) return null;
      try {
        const s = 24;
        const cv = document.createElement('canvas'); cv.width = s; cv.height = s;
        const cx = cv.getContext('2d', { willReadFrequently: true });
        if (!cx) return null;
        cx.drawImage(v, 0, 0, s, s);
        const d = cx.getImageData(0, 0, s, s).data;
        let sum = 0;
        for (let i = 0; i < d.length; i += 4) sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
        const avg = sum / (s * s);
        const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
        const bgL = lin(avg);
        const cWhite = (0.910 + 0.05) / (bgL + 0.05);
        const cDark = (bgL + 0.05) / (0.0061 + 0.05);
        return cDark > cWhite ? 'dark' : 'light';
      } catch (e) { return null; }
    }
    function refreshTabbarColors() {
      if (typeof document === 'undefined') return;
      const host = document.querySelector(`.${NS}-tabbar-host`);
      if (!host) return;
      const url = lastBgImageUrl();
      const tabs = host.querySelectorAll(`.${NS}-tabbar-tab`);
      // ＋ / 隐藏页签下拉：只做图标墨色极性（无底色，scrim=0），不跟随「会话按钮材质」设置
      const ctrls = host.querySelectorAll(`.${NS}-tabbar-new,.${NS}-tabbar-all`);
      const clearAll = () => { tabs.forEach((t) => t.removeAttribute('data-tb-fg')); ctrls.forEach((t) => t.removeAttribute('data-tb-fg')); };
      if (!url) {
        const vink = programmaticBgInk() || videoInk();
        if (vink) {
          host.setAttribute('data-tb-wall', '1');
          tabs.forEach((t) => t.setAttribute('data-tb-fg', vink));
          ctrls.forEach((t) => t.setAttribute('data-tb-fg', vink));
        } else {
          host.removeAttribute('data-tb-wall');
          clearAll();
        }
        return;
      }
      host.setAttribute('data-tb-wall', '1');
      // 统一跟随全局壁纸极性（与 hero / 标题栏 / 下拉菜单一致）：整条标签条同一个墨色，
      // 不再逐标签按局部亮度采样——否则激活标签被「亮胶囊 + 26% 白磨砂」抬高亮度误判成深墨，
      // 用户 2026-12-02 报「激活的那个文案颜色没加守卫」即此。全局算不出时再逐标签兜底。
      let gink = null;
      try { gink = computeGlobalHeaderInk() || null; } catch (e) { gink = null; }
      if (gink) {
        tabs.forEach((t) => t.setAttribute('data-tb-fg', gink));
        ctrls.forEach((t) => t.setAttribute('data-tb-fg', gink));
        return;
      }
      const layer = document.getElementById(THEME_BG_LAYER_ID);
      const cvObj = getTabWallCanvas(url);
      if (!layer || !cvObj) { clearAll(); return; }
      const lr = layer.getBoundingClientRect();
      if (!lr.width || !lr.height) return;
      const scale = Math.max(lr.width / cvObj.imgNatW, lr.height / cvObj.imgNatH);
      const drawnW = cvObj.imgNatW * scale; const drawnH = cvObj.imgNatH * scale;
      const offX = (lr.width - drawnW) / 2; const offY = (lr.height - drawnH) / 2;
      // scrim：标签垫了 26% 白磨砂要按合成底算；控制按钮无底色 → scrim=0 按纯壁纸算
      const paint = (el, scrim) => {
        let tr; try { tr = el.getBoundingClientRect(); } catch (e) { return; }
        if (!tr.width) return;
        const ix0 = (tr.left - lr.left - offX) / scale;
        const iy0 = (tr.top - lr.top - offY) / scale;
        const ix1 = (tr.right - lr.left - offX) / scale;
        const iy1 = (tr.bottom - lr.top - offY) / scale;
        const st = tabRegionColor(cvObj, ix0, iy0, ix1, iy1);
        if (!st) { el.removeAttribute('data-tb-fg'); return; }
        const bgL = relLuminance(st.r, st.g, st.b);
        const effL = bgL * (1 - scrim) + scrim;
        const cWhite = (TB_LIGHT_L + 0.05) / (effL + 0.05);
        const cDark = (effL + 0.05) / (TB_DARK_L + 0.05);
        el.setAttribute('data-tb-fg', cDark > cWhite ? 'dark' : 'light');
      };
      tabs.forEach((t) => paint(t, 0.26));
      ctrls.forEach((t) => paint(t, 0));
    }
    let tabColorWinBound = false;
    function ensureTabbarColorHooks() {
      if (typeof window === 'undefined' || tabColorWinBound) return;
      tabColorWinBound = true;
      try { window.addEventListener('resize', () => scheduleTabbarColors(), { passive: true }); } catch (e) { /* ignore */ }
    }
    function attachTabbarColorObserver(host) {
      if (!host || host.__dskTabColorMO || typeof MutationObserver === 'undefined') return;
      try {
        const mo = new MutationObserver(() => scheduleTabbarColors());
        mo.observe(host, { childList: true, subtree: true });
        host.__dskTabColorMO = mo;
      } catch (e) { /* ignore */ }
    }
    // ── header 对比度守卫的常驻钩子（方案A：与标签条解耦）──
    // 历史坑（2026-11-22 用户报「右上角图标还是黑的」）：refreshHeaderColors 原本只由
    // scheduleTabbarColors 调度，而调度只寄生在「会话标签条」的 resize/观察器/800ms 轮询里。
    // 用户关掉 tabBar(默认) 时那套 hook 根本不安装；壁纸应用那一刻会话头还没挂载、没有按钮，
    // 之后打开会话再无机制重算 → 按钮缺 data-hdr-fg → 回落静态 label-primary（浅色主题=深墨），
    // 黑图标压在深色玻璃芯片上。这里把它解耦成独立常驻钩子：
    // 窗口 resize + 会话头 DOM 观察（弱签名 250ms 防抖）+ 启动重试，完全不依赖 tabBar。
    let headerColorHooksInstalled = false;
    let headerColorMO = null;
    let headerColorRaf = 0;
    let headerFastRaf = 0;
    let headerSigTimer = 0;
    let lastHeaderSig = '';
    let headerColorWinBound = null;
    const headerColorRetries = [];
    function headerBtnsMissingFg() {
      let btns;
      try { btns = document.querySelectorAll(THEME_COMPOSER_CHIP_HEADER_LIFT_SEL); } catch (e) { return { n: 0, missing: 0 }; }
      let missing = 0;
      btns.forEach((b) => { if (!b.hasAttribute('data-hdr-fg')) missing += 1; });
      return { n: btns.length, missing };
    }
    // 弱签名：会话头容器身份 + 目标按钮数 + 未上色数 + 壁纸 URL 长度。
    // 任一变（切会话换头、头部重新挂载出无标记的新按钮、壁纸切换）才触发重算；
    // 上色完成（missing=0）后签名稳定 → 不会在正文流式刷新时反复空跑。
    function computeHeaderSig() {
      if (typeof document === 'undefined') return '';
      let url = '';
      try { const layer = document.getElementById(THEME_BG_LAYER_ID); url = layer ? (layer.style.backgroundImage || '') : ''; } catch (e) { /* ignore */ }
      const { n, missing } = headerBtnsMissingFg();
      let hdrId = '';
      try {
        const hdr = document.querySelector('header[data-window-drag]');
        if (hdr) { if (!hdr.__dskHdrId) hdr.__dskHdrId = 'h' + Math.random().toString(36).slice(2); hdrId = hdr.__dskHdrId; }
      } catch (e) { /* ignore */ }
      return `${hdrId}|${n}|${missing}|${url.length}`;
    }
    function kickHeaderColors() {
      if (headerColorRaf) return;
      const run = () => { headerColorRaf = 0; try { scheduleTabbarColors(); } catch (e) { /* ignore */ } };
      try { headerColorRaf = requestAnimationFrame(run); } catch (e) { headerColorRaf = 0; setTimeout(run, 16); }
    }
    function scheduleHeaderSigCheck() {
      if (headerSigTimer) return;
      headerSigTimer = setTimeout(() => {
        headerSigTimer = 0;
        const sig = computeHeaderSig();
        if (sig !== lastHeaderSig) { lastHeaderSig = sig; kickHeaderColors(); }
      }, 250);
    }
    function installHeaderColorHooks(ctx) {
      if (typeof window === 'undefined' || typeof document === 'undefined' || headerColorHooksInstalled) return;
      headerColorHooksInstalled = true;
      const onResize = () => { lastHeaderSig = computeHeaderSig(); kickHeaderColors(); };
      try { window.addEventListener('resize', onResize, { passive: true }); headerColorWinBound = onResize; } catch (e) { /* ignore */ }
      // 启动重试：壁纸层与会话头的挂载顺序不确定，多补几次确保首屏就上色（含画布异步解码完成）
      [200, 600, 1200, 2000].forEach((t) => {
        headerColorRetries.push(setTimeout(() => { lastHeaderSig = computeHeaderSig(); kickHeaderColors(); }, t));
      });
      // 会话头 DOM 观察：切会话/头部重挂时按钮会换成新节点（无 data-hdr-fg），签名一变就重算
      if (typeof MutationObserver !== 'undefined' && document.body) {
        try {
          headerColorMO = new MutationObserver((muts) => {
            scheduleHeaderSigCheck();
            // 是否有「结构化新增」（切会话/头部重挂会换出新的元素节点；纯文本流式只用文本节点，不触发这里）
            let structural = false;
            for (let i = 0; i < muts.length && !structural; i++) {
              const an = muts[i].addedNodes;
              if (an) { for (let j = 0; j < an.length; j++) { if (an[j] && an[j].nodeType === 1) { structural = true; break; } } }
            }
            if (!structural) return;
            // 便宜的预判：只有「标题栏缺 data-cx-tb」或「crumb 缺 data-hdr-fg」（= 新头部还没上色）才做实活，
            // 避免正文流式每加一个元素就全量重算。
            let needs = false;
            try {
              const bars = document.querySelectorAll(`.${NS}-titlebar`);
              for (let i = 0; i < bars.length; i++) { if (!bars[i].getAttribute('data-cx-tb')) { needs = true; break; } }
              if (!needs) { const c = document.querySelector(THEME_COMPOSER_CHIP_CRUMB_SEL); if (c && !c.getAttribute('data-hdr-fg')) needs = true; }
              // 桌面收起态：opener 出现/未打标记时也要触发重算，否则标题已上色就提前 return、icon 永远不补色。
              if (!needs) { try { const op = document.querySelector('[data-sidebar-opener]'); if (op && !op.hasAttribute('data-dsk-hdr')) needs = true; } catch (e) { /* ignore */ } }
            } catch (e) { needs = false; }
            if (!needs) return;
            // ① 同步（微任务里、本帧绘制前）先按「全局壁纸极性」给新挂的头部元素补上墨色：
            //    新节点默认吃静态 label-primary(浅主题=深墨)，若等异步再上色就会被首帧画出深墨 →
            //    用户看到的「先黑后白」闪烁。壁纸未变时这个全局极性与上次完全一致，先补上就不闪。
            try {
              const g = computeGlobalHeaderInk();
              if (g === 'light' || g === 'dark') {
                document.querySelectorAll(THEME_COMPOSER_CHIP_HEADER_LIFT_SEL).forEach((b) => { if (!b.hasAttribute('data-hdr-fg')) b.setAttribute('data-hdr-fg', g); });
                document.querySelectorAll(`.${NS}-titlebar`).forEach((b) => { b.setAttribute('data-cx-tb', g); });
              }
            } catch (e) { /* ignore */ }
            // ② 下一帧(rAF，已布局、逐元素采样尺寸有效)再做精确重算，修正个别亮/暗区域差异。
            if (headerFastRaf) return;
            const run = () => {
              headerFastRaf = 0;
              try { refreshHeaderColors(); } catch (e) { /* ignore */ }
              try { refreshTitlebarContrast(); } catch (e) { /* ignore */ }
              try { refreshLeadingHeaderContrast(); } catch (e) { /* ignore */ }
            };
            try { headerFastRaf = requestAnimationFrame(run); } catch (e) { headerFastRaf = 0; setTimeout(run, 16); }
          });
          headerColorMO.observe(document.body, { childList: true, subtree: true });
        } catch (e) { headerColorMO = null; }
      }
      if (ctx && typeof ctx.effect === 'function') {
        ctx.effect(() => () => {
          try { if (headerColorWinBound) window.removeEventListener('resize', headerColorWinBound); } catch (e) { /* ignore */ }
          headerColorWinBound = null;
          if (headerColorMO) { try { headerColorMO.disconnect(); } catch (e) { /* ignore */ } headerColorMO = null; }
          headerColorRetries.forEach((id) => clearTimeout(id)); headerColorRetries.length = 0;
          if (headerSigTimer) { clearTimeout(headerSigTimer); headerSigTimer = 0; }
          if (headerColorRaf) { try { cancelAnimationFrame(headerColorRaf); } catch (e) { /* ignore */ } headerColorRaf = 0; }
          if (headerFastRaf) { try { cancelAnimationFrame(headerFastRaf); } catch (e) { /* ignore */ } headerFastRaf = 0; }
          headerColorHooksInstalled = false;
        }, 'dsh-cockpit: header color guard');
      }
    }
    function clearSidebarContrast() {
      const sb = typeof document !== 'undefined' ? document.querySelector('[data-slot="sidebar"]') : null;
      if (sb) clearContrastTokens(sb);
      if (lastSidebarColEl) { clearContrastTokens(lastSidebarColEl); lastSidebarColEl = null; }
      try { clearSidebarColEdge(); } catch (e) { /* ignore */ }
      lastContrastState = null;
      mirrorContrastToCapsule();
      try { mirrorContrastToTabbar(); } catch (e) { /* ignore */ }
      try { scheduleAnalysisPanels(); } catch (e) { /* ignore */ }
    }
    // ── 分析过程（思考/推理块 + 工具调用/状态行）整段连续磨砂面板 + 侧栏同款文字对比度 ──
    // 目的：把每一轮 assistant 的「分析轨迹」（连续的 thinking 块 + 工具调用/状态行）当成一整段，
    // 在列容器里按 union rect 绝对定位一块连续磨砂面板（不是每个小块各打一块补丁），
    // 并复用侧栏对比度守卫的 label token 把这段里的次级灰文字提亮/压深。
    // 稳定锚点：用 [data-slot="conversation.chat.node"] 拿消息节点（其父元素即 flowItem），
    // 靠 data-message-bubble / class*=markdown|userRow|bubble 判定「消息」，其余视为分析轨迹。不硬编码哈希类。
    const ANALYSIS_PANEL_CLASS = `${NS}-apanel`;
    const ANALYSIS_PANEL_COL = `${NS}-apanel-col`;
    // 用户拍板（2026-11-18）：思考/分析过程恢复 DSH 原生样式 —— 不再铺磨砂衬底、不再强制覆盖文字颜色。
    const ANALYSIS_READABILITY_ENABLED = false;
    let analysisPanelRAF = 0;
    let analysisPanelObserver = null;
    function isAnalysisMessageNode(node) {
      return !!(node && node.querySelector('[data-message-bubble],[class*="markdown"],[class*="userRow"],[class*="bubble"]'));
    }
    function renderAnalysisPanels() {
      if (typeof document === 'undefined') return;
      document.querySelectorAll(`.${ANALYSIS_PANEL_CLASS}`).forEach((n) => n.remove());
      if (!ANALYSIS_READABILITY_ENABLED) return;
      const on = isBackgroundVisible();
      const nodes = [...document.querySelectorAll('[data-slot="conversation.chat.node"]')];
      const items = [];
      for (const node of nodes) {
        const fi = node.parentElement;
        if (!fi) continue;
        const h = fi.getBoundingClientRect().height;
        items.push({ fi, analysis: h > 2 && !isAnalysisMessageNode(node) });
      }
      if (!on) { return; }
      // 分组：连续 analysis 节点算一段，遇到消息节点断开
      const runs = [];
      let cur = null;
      for (const it of items) {
        if (it.analysis) { if (!cur) { cur = []; runs.push(cur); } cur.push(it); }
        else { cur = null; }
      }
      for (const run of runs) {
        const first = run[0].fi;
        // 找共同定位祖先（第一个 position!=static 的祖先，通常是列容器）
        let cont = first.parentElement;
        while (cont && cont !== document.body && getComputedStyle(cont).position === 'static') cont = cont.parentElement;
        if (!cont || cont === document.body) cont = first.parentElement;
        if (!cont) continue;
        cont.classList.add(ANALYSIS_PANEL_COL);
        const cr = cont.getBoundingClientRect();
        let top = Infinity, bottom = -Infinity, left = Infinity, right = -Infinity;
        for (const it of run) {
          const r = it.fi.getBoundingClientRect();
          if (!(r.height > 0)) continue;
          if (r.top < top) top = r.top;
          if (r.bottom > bottom) bottom = r.bottom;
          if (r.left < left) left = r.left;
          if (r.right > right) right = r.right;
        }
        if (!(bottom > top)) continue;
        const p = document.createElement('div');
        p.className = ANALYSIS_PANEL_CLASS;
        p.style.left = (left - cr.left - 12) + 'px';
        p.style.top = (top - cr.top - 10) + 'px';
        p.style.width = (right - left + 24) + 'px';
        p.style.height = (bottom - top + 20) + 'px';
        cont.appendChild(p);
      }
    }
    function scheduleAnalysisPanels() {
      if (analysisPanelRAF) return;
      analysisPanelRAF = requestAnimationFrame(() => { analysisPanelRAF = 0; try { renderAnalysisPanels(); } catch (e) { /* ignore */ } });
    }
    function ensureAnalysisPanelObserver() {
      if (analysisPanelObserver || typeof document === 'undefined') return;
      analysisPanelObserver = new MutationObserver((muts) => {
        let relevant = false;
        for (const m of muts) {
          for (const n of m.addedNodes) {
            if (n.nodeType === 1 && !(n.classList && n.classList.contains(ANALYSIS_PANEL_CLASS))) { relevant = true; break; }
          }
          if (relevant) break;
        }
        if (relevant) scheduleAnalysisPanels();
      });
      try { analysisPanelObserver.observe(document.body, { childList: true, subtree: true }); } catch (e) { /* ignore */ }
    }
    function ensureSidebarContrastResize() {
      if (sidebarContrastResizeBound || typeof window === 'undefined') return;
      sidebarContrastResizeBound = true;
      let t = 0;
      window.addEventListener('resize', () => {
        clearTimeout(t);
        t = setTimeout(() => { try { applySidebarContrast(); } catch (e) { /* ignore */ } try { applyRightbarContrast(); } catch (e) { /* ignore */ } try { applyPluginPanelContrast(); } catch (e) { /* ignore */ } }, 200);
      });
    }
    function computeSidebarBaseLuma(baseHex, darkTheme) {
      let l = lastHexLuma(baseHex);
      if (l == null) {
        const m = String(baseHex).match(/rgba?\(([^)]+)\)/);
        if (m) { const p = m[1].split(',').map(Number); l = srgbLuma(p[0], p[1], p[2]); }
      }
      return Number.isFinite(l) ? l : (darkTheme ? 0.08 : 1);
    }
    // 侧栏右边那条分割线：与侧栏文字共用同一份「壁纸局部极性」守卫。
    // 深卡（暗壁纸）用浅墨、浅卡（亮壁纸）用深墨；用强墨不用中间灰，保证 1px 细线在各种主题下都看得见。
    const SIDEBAR_EDGE_DARK = 'rgba(245,243,239,.42)';
    const SIDEBAR_EDGE_LIGHT = 'rgba(24,27,32,.42)';
    function applySidebarColEdge(sb, darkCard) {
      // 写在 :root 上让 sidebarCol 继承：即便 React 重渲染替换了 sidebarCol 节点，
      // 变量仍从 html 继承下来，不会退回兜底色导致暗壁纸下发灰（同 chat 主题守卫的写法）。
      if (typeof document === 'undefined' || !document.documentElement) return;
      // 独立开关关闭：不接管分割线，移除守卫变量 → 回到宿主原样细线
      if (!readBoolPref(PREF_KEYS.sidebarEdgeGuard, true)) {
        try { document.documentElement.style.removeProperty('--cx-side-line'); } catch (e) { /* ignore */ }
        return;
      }
      try { document.documentElement.style.setProperty('--cx-side-line', darkCard ? SIDEBAR_EDGE_DARK : SIDEBAR_EDGE_LIGHT); } catch (e) { /* ignore */ }
    }
    function clearSidebarColEdge() {
      if (typeof document === 'undefined' || !document.documentElement) return;
      try { document.documentElement.style.removeProperty('--cx-side-line'); } catch (e) { /* ignore */ }
    }
    function applySidebarContrast() {
      if (typeof document === 'undefined') return;
      const on = isBackgroundVisible();
      const sb = document.querySelector('[data-slot="sidebar"]');
      if (!on) { clearSidebarContrast(); return; }
      if (!sb) {
        if (!sidebarContrastRAF) {
          sidebarContrastRAF = requestAnimationFrame(() => { sidebarContrastRAF = 0; try { applySidebarContrast(); } catch (e) { /* ignore */ } });
        }
        return;
      }
      const darkTheme = !!(document.body && document.body.hasAttribute('data-ds-dark-theme'));
      const base = readBaseOpaque();
      const baseLuma = computeSidebarBaseLuma(base, darkTheme);
      const v = clampNum(readPref(PREF_KEYS.themeBgOpacity, 80), 20, 100, 80);
      const aFade = (100 - v) / 100; // 可见度越低，底色越浓（越亮）
      const applyLuma = (Lregion) => {
        const L = Number.isFinite(Lregion) ? Math.max(0, Math.min(1, Lregion)) : 0.5;
        // 目标是「全屏壁纸感」：面板底色尽量贴近壁纸本身，只加极薄的一层纱保住文字对比度，
        // 靠加深/提亮的文字色去兜底，而不是把面板压成明显独立的深/浅色块。
        // 极性跟随壁纸明暗（暗壁纸=深卡浅字，亮壁纸=浅卡深字），纱量平滑、上限很低。
        const darkCard = L < 0.4;
        let alpha;
        if (darkCard) {
          alpha = 0.12 + Math.max(0, L - 0.34) * 0.5;
        } else {
          alpha = 0.12 + Math.max(0, 0.64 - L) * 0.5;
        }
        alpha = Number.isFinite(alpha) ? Math.max(0.1, Math.min(0.42, alpha)) : 0.18;
        // 侧栏：需要整块压暗/提亮 → surface:true；同一份极性/纱量再镜像给胶囊（同款技术）。
        applyContrastTokens(sb, darkCard, alpha, { surface: true });
        // [data-slot="sidebar"] 是 display:contents 的占位层、其父级才是真正渲染的侧栏列
        // （pI_x6G_sidebarCol）；变量只向下继承，不会上溢到父列，故父列及列内直挂元素（品牌/标题）
        // 必须同款贴一份 token，否则壁纸下仍是宿主默认深墨。
        const colEl = (sb.parentElement && /sidebarCol/.test(String(sb.parentElement.className || ''))) ? sb.parentElement : null;
        if (colEl) { applyContrastTokens(colEl, darkCard, alpha, { surface: true }); lastSidebarColEl = colEl; }
        // 同一份极性再给「侧栏右边分割线」：深卡浅线 / 浅卡深线，随壁纸明暗翻转。
        try { applySidebarColEdge(sb, darkCard); } catch (e) { /* ignore */ }
        lastContrastState = { darkCard, alpha };
        mirrorContrastToCapsule();
        try { mirrorContrastToTabbar(); } catch (e) { /* ignore */ }
        try { document.documentElement.style.setProperty('--cx-an-strong', darkCard ? '#f5f3ef' : '#20242b'); } catch (e) { /* ignore */ }
        try { scheduleAnalysisPanels(); } catch (e) { /* ignore */ }
      };
      const bgPref = readPref(PREF_KEYS.themeBgPreset, 'aurora');
      const distroHit = typeof bgPref === 'string' && bgPref.startsWith('distro:')
        ? THEME_PRESETS.find((p) => p.id === bgPref.slice(7) && p.bg) : null;
      const preset = distroHit ? null : THEME_BG_PRESETS.find((p) => p.id === bgPref);
      const pixelHit = (!distroHit && !preset) ? THEME_PIXEL_PRESETS.find((p) => p.id === bgPref) : null;
      const image = preset || distroHit || pixelHit ? '' : readPref(PREF_KEYS.themeBgImage, '');
      // 与 paintBgVeil 同步的亮度安全带：dark 要够暗(≤LMAX)、light 要够亮(≥LMIN)。
      const LMIN = 0.62, LMAX = 0.22, VCAP = 0.72;
      const veilDark = (L, overall) => {
        if (overall > LMAX) {
          const a = Math.min(VCAP, (overall - LMAX) / Math.max(overall, 0.0001));
          return a * 0.04 + (1 - a) * L;
        }
        return L;
      };
      const veilLight = (L, overall) => {
        if (overall < LMIN) {
          const a = Math.min(VCAP, (LMIN - overall) / Math.max(1 - overall, 0.0001));
          return a * 1 + (1 - a) * L;
        }
        return L;
      };
      if (image) {
        let frac = 0.2;
        try {
          const col = sb.querySelector('div');
          const r = col ? col.getBoundingClientRect() : null;
          if (r && r.width > 0 && window.innerWidth > 0) {
            frac = Math.min(0.45, Math.max(0.10, r.right / window.innerWidth));
          }
        } catch (e) { /* ignore */ }
        const myToken = ++sidebarContrastToken;
        sampleImageRegionLuma(image, frac).then((res) => {
          if (myToken !== sidebarContrastToken) return;
          if (!res || !Number.isFinite(res.region)) { clearSidebarContrast(); return; }
          let L1 = res.region;
          // 关键：只有「图片提亮/压纱」开关开启时，实际绘制的才是提亮版/纱复合版壁纸。
          // 关闭时 applyImageBackdrop 直接 setLayerBgImage(原图)、paintBgVeil 铺透明纱——即屏幕上就是原图。
          // 此时绝不能再套 gamma 提亮 / 黑纱，否则会把暗壁纸误判成亮底、给深墨文字，压在深壁纸上糊掉。
          //（用户 2026-11-22 反馈「玻璃底调0后侧栏文字全黑」的根因就是这个开关没被判断。）
          const imageVeilOn = (() => { try { return readBoolPref(PREF_KEYS.themeBgImageVeil, true) === true; } catch (e) { return true; } })();
          if (imageVeilOn) {
            if (darkTheme) {
              // 深色主题：壁纸走原图 + 黑纱（纱量按整体亮度），区域亮度要按纱复合
              L1 = veilDark(L1, res.overall);
            } else if (res.overall > 0.0001 && res.overall < BG_LIFT_TARGET) {
              // 浅色主题：壁纸走 gamma 提亮，区域亮度同比提亮
              const g = clampNum(Math.log(res.overall) / Math.log(BG_LIFT_TARGET), 1, 4.6);
              if (g > 1.02) L1 = Math.pow(Math.max(L1, 0), 1 / g);
            }
          }
          applyLuma(aFade * baseLuma + (1 - aFade) * L1);
        });
      } else if (distroHit) {
        // 发行版底色：区域亮度≈底色，再按 paintBgVeil 的安全带复合纱量
        let l = lastHexLuma(darkTheme ? distroHit.bg.dark : distroHit.bg.light);
        if (!Number.isFinite(l)) l = baseLuma;
        l = darkTheme ? veilDark(l, l) : veilLight(l, l);
        applyLuma(aFade * baseLuma + (1 - aFade) * l);
      } else {
        // 视频/动图壁纸：没有静态图 URL，按 <video> 当前帧取极性（否则会退回主题底色、深墨压深视频）
        const vink = programmaticBgInk() || videoInk();
        if (vink) { applyLuma(vink === 'light' ? 0.05 : 0.95); return; }
        // 渐变预设：无纱，半透明彩色叠加在主题底色上，区域亮度≈主题底色
        applyLuma(aFade * baseLuma + (1 - aFade) * baseLuma);
      }
    }

    // ── 右侧栏（better-sidebar / 宿主右栏）文案守卫 ──
    // push 模式下右栏是透明的，浅色主题的深墨（文件树名 / 页签 / 代码正文）直接压在深壁纸上就糊掉。
    // 与左侧栏同一份「采样 → 判极性」技术：深壁纸→label token 翻浅 + 代码块换深色玻璃 + 浅色 shiki
    // 色板（保留语法高亮，不把整块刷白）；亮壁纸→翻深（深色主题压亮壁纸同样成立）。
    // 已铺衬底（rightbarBacking 命中当前模式）时跳过，交给衬底保可读性，避免「浅字压白底」。
    const RIGHTBAR_CONTRAST_VARS = ['--dsw-alias-label-primary', '--dsw-alias-label-primary-inverted',
      '--dsw-alias-label-secondary', '--dsw-alias-label-tertiary',
      '--dsw-alias-label-quaternary', '--dsw-alias-label-dimmed'];
    let rightbarContrastToken = 0;
    let rightbarContrastSig = '';
    let rightbarContrastTimer = 0;
    let rightbarContrastRetry = 0;
    let rightbarContrastObserver = null;
    function clearRightbarContrast(el) {
      if (typeof document === 'undefined') return;
      const panel = el || document.querySelector('[data-sidebar-right-panel]');
      if (!panel) return;
      panel.removeAttribute('data-cx-rb');
      for (const p of RIGHTBAR_CONTRAST_VARS) { try { panel.style.removeProperty(p); } catch (e) { /* ignore */ } }
    }
    // 右栏内按钮的墨色有两道来源：逐按钮 data-hdr-fg + 面板 label token。文件树来回点会重挂节点，
    // 新节点的 data-hdr-fg 要等下一次 refreshHeaderColors 才贴上；若期间采样空窗它会整批摘标，
    // 两层同时失效就退回浅色主题深墨（用户看到的「按钮变黑、刷新才好」）。这里在守卫重算时统一补标：
    // 按底色饱和度区分品牌色按钮（激活页签紫底等，sat>24）跳过，其余按壁纸极性贴 light/dark。
    function stampRightbarHeaderInk(panel, darkWall) {
      if (!panel) return;
      let btns;
      try { btns = panel.querySelectorAll('button'); } catch (e) { return; }
      for (const b of btns) {
        let sat = 0;
        try {
          const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/.exec(getComputedStyle(b).backgroundColor || '');
          if (m) sat = Math.max(+m[1], +m[2], +m[3]) - Math.min(+m[1], +m[2], +m[3]);
        } catch (e) { /* ignore */ }
        if (sat > 24) { b.removeAttribute('data-hdr-fg'); continue; }
        b.setAttribute('data-hdr-fg', darkWall ? 'light' : 'dark');
      }
    }
    // 采样暂时失败（画布未就绪 / 壁纸还没解出来）时：已有上一轮极性就保留并稍后重试，
    // 只有从没算出过才清掉，避免右栏在切换瞬间闪回深墨。
    function keepRightbarContrast(panel) {
      if (panel && panel.hasAttribute('data-cx-rb')) {
        if (!rightbarContrastRetry) {
          rightbarContrastRetry = setTimeout(() => {
            rightbarContrastRetry = 0;
            try { applyRightbarContrast(); } catch (e) { /* ignore */ }
          }, 600);
        }
        return;
      }
      clearRightbarContrast(panel);
    }
    function applyRightbarContrast() {
      if (typeof document === 'undefined') return;
      const panel = document.querySelector('[data-sidebar-right-panel]');
      if (!panel) return;
      if (!isBackgroundVisible()) { clearRightbarContrast(panel); return; }
      const r = panel.getBoundingClientRect();
      if (!(r.width > 60 && r.height > 60)) { clearRightbarContrast(panel); return; }
      // 面板自己已经有衬底 → 用静态 token 即可
      const mode = panel.getAttribute('data-sidebar-right-panel') || '';
      const backing = readPref(PREF_KEYS.rightbarBacking, 'fullscreen');
      if (backing === 'always' || (backing === 'fullscreen' && mode === 'fullscreen')) {
        clearRightbarContrast(panel);
        // 衬底生效：面板文案交给衬底即可；但按钮墨色必须按衬底极性补一道，
        // 否则 refreshHeaderColors 采裸壁纸给的白墨会残留在衬底上→按钮隐形（2026-12-12）。
        const backingDark = !!(typeof document !== 'undefined' && document.body && document.body.hasAttribute('data-ds-dark-theme'));
        stampRightbarHeaderInk(panel, backingDark);
        return;
      }
      // 采「实际绘制的那张壁纸」（提亮缓存版/原图），避免再套一层假提亮把暗壁纸误判成亮底。
      const url = lastBgImageUrl() || readPref(PREF_KEYS.themeBgImage, '');
      if (!url) {
        const vink = programmaticBgInk() || videoInk();
        if (vink) {
          const darkWall = vink === 'light';
          const labels = darkWall ? CONTRAST_LABEL_TOKENS.dark : CONTRAST_LABEL_TOKENS.light;
          panel.setAttribute('data-cx-rb', darkWall ? 'dark' : 'light');
          for (const k of ['primary', 'secondary', 'tertiary', 'quaternary', 'dimmed']) {
            panel.style.setProperty(`--dsw-alias-label-${k}`, labels[k]);
          }
          panel.style.setProperty('--dsw-alias-label-primary-inverted', labels.inverted);
          stampRightbarHeaderInk(panel, darkWall);
          return;
        }
        keepRightbarContrast(panel);
        return;
      }
      const vw = Math.max(1, window.innerWidth || 1);
      const x0 = Math.max(0, Math.min(1, r.left / vw));
      const x1 = Math.max(x0 + 0.02, Math.min(1, r.right / vw));
      const sig = `${Math.round(r.width)}x${Math.round(r.height)}|${Math.round(x0 * 100)}-${Math.round(x1 * 100)}|${url.length}|${url.slice(-24)}`;
      if (sig === rightbarContrastSig && panel.hasAttribute('data-cx-rb')) {
        stampRightbarHeaderInk(panel, panel.getAttribute('data-cx-rb') === 'dark');
        return;
      }
      const myToken = ++rightbarContrastToken;
      sampleImageBandLuma(url, x0, x1).then((res) => {
        if (myToken !== rightbarContrastToken) return;
        if (!res || !Number.isFinite(res.region)) { keepRightbarContrast(panel); return; }
        rightbarContrastSig = sig;
        const darkWall = res.region < 0.4;
        const labels = darkWall ? CONTRAST_LABEL_TOKENS.dark : CONTRAST_LABEL_TOKENS.light;
        panel.setAttribute('data-cx-rb', darkWall ? 'dark' : 'light');
        for (const k of ['primary', 'secondary', 'tertiary', 'quaternary', 'dimmed']) {
          panel.style.setProperty(`--dsw-alias-label-${k}`, labels[k]);
        }
        panel.style.setProperty('--dsw-alias-label-primary-inverted', labels.inverted);
        stampRightbarHeaderInk(panel, darkWall);
      });
    }
    function scheduleRightbarContrast() {
      if (rightbarContrastTimer) return;
      rightbarContrastTimer = setTimeout(() => {
        rightbarContrastTimer = 0;
        try { applyRightbarContrast(); } catch (e) { /* ignore */ }
      }, 180);
    }
    function ensureRightbarContrastObserver() {
      if (rightbarContrastObserver || typeof MutationObserver === 'undefined') return;
      rightbarContrastObserver = new MutationObserver(() => {
        if (document.querySelector('[data-sidebar-right-panel]')) scheduleRightbarContrast();
        if (document.querySelector('[data-plugin-panel="true"]')) schedulePluginPanelContrast();
      });
      try {
        rightbarContrastObserver.observe(document.body, {
          childList: true, subtree: true, attributes: true,
          attributeFilter: ['data-sidebar-right-panel', 'aria-hidden', 'data-plugin-panel'],
        });
      } catch (e) { /* ignore */ }
    }

    // ── 插件页（plugin-manager tabPanel，如「插件运维」）文案守卫 ──
    // 浅色主题 + 深壁纸时，插件页正文/ghost 按钮/包描述是深墨直压深底 → 糊掉。
    // 与左右栏同一份「采样 → 判极性」技术：只给稳定锚 section[data-plugin-panel="true"] 打 data-cx-pp 极性，
    // 具体 .dpk-* 表面样式由各插件自己的样式表（[data-plugin-panel][data-cx-pp] …）消费，主题引擎不写死插件类名。
    let pluginPanelContrastToken = 0;
    let pluginPanelContrastSig = '';
    let pluginPanelContrastTimer = 0;
    function clearPluginPanelContrast(el) {
      if (typeof document === 'undefined') return;
      const panel = el || document.querySelector('[data-plugin-panel="true"]');
      if (!panel) return;
      panel.removeAttribute('data-cx-pp');
    }
    function applyPluginPanelContrast() {
      if (typeof document === 'undefined') return;
      const panel = document.querySelector('[data-plugin-panel="true"]');
      if (!panel) return;
      if (!isBackgroundVisible()) { clearPluginPanelContrast(panel); return; }
      const r = panel.getBoundingClientRect();
      if (!(r.width > 60 && r.height > 60)) { clearPluginPanelContrast(panel); return; }
      // 采「实际绘制的那张壁纸」，与左右栏一致，避免假提亮把暗壁纸误判成亮底。
      const url = lastBgImageUrl() || readPref(PREF_KEYS.themeBgImage, '');
      if (!url) {
        const vink = programmaticBgInk() || videoInk();
        if (vink) { panel.setAttribute('data-cx-pp', vink === 'light' ? 'dark' : 'light'); return; }
        clearPluginPanelContrast(panel); return;
      }
      const vw = Math.max(1, window.innerWidth || 1);
      const x0 = Math.max(0, Math.min(1, r.left / vw));
      const x1 = Math.max(x0 + 0.02, Math.min(1, r.right / vw));
      const sig = `${Math.round(r.width)}x${Math.round(r.height)}|${Math.round(x0 * 100)}-${Math.round(x1 * 100)}|${url.length}|${url.slice(-24)}`;
      if (sig === pluginPanelContrastSig && panel.hasAttribute('data-cx-pp')) return;
      const myToken = ++pluginPanelContrastToken;
      sampleImageBandLuma(url, x0, x1).then((res) => {
        if (myToken !== pluginPanelContrastToken) return;
        if (!res || !Number.isFinite(res.region)) { clearPluginPanelContrast(panel); return; }
        pluginPanelContrastSig = sig;
        panel.setAttribute('data-cx-pp', res.region < 0.4 ? 'dark' : 'light');
      });
    }
    function schedulePluginPanelContrast() {
      if (pluginPanelContrastTimer) return;
      pluginPanelContrastTimer = setTimeout(() => {
        pluginPanelContrastTimer = 0;
        try { applyPluginPanelContrast(); } catch (e) { /* ignore */ }
      }, 180);
    }

    /** 解析 getComputedStyle 颜色（兼容 rgba() 与 Chrome 的 color(srgb r g b / a)） */
    function parseCssColorToRgba(c) {
      if (!c) return null;
      let m = /rgba?\(([^)]+)\)/.exec(c);
      if (m) {
        const a = m[1].split(',').map((s) => parseFloat(s));
        if (a.length >= 3) return { r: a[0], g: a[1], b: a[2], a: a.length >= 4 ? a[3] : 1 };
      }
      m = /color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)/.exec(c);
      if (m) return { r: +m[1] * 255, g: +m[2] * 255, b: +m[3] * 255, a: m[4] != null ? +m[4] : 1 };
      return null;
    }

    /**
     * 采样某元素矩形背后的壁纸平均色，判「该用深墨还是浅墨」。复用页签导航那套 canvas 采样 + cover 反向映射。
     * opt.glassEl：若元素自带半透明玻璃底（如素材库下拉菜单 bg-layer-3 白 25%），把它的 alpha 合成进去再判极性，
     * 避免「只采裸壁纸→把提亮后的玻璃面当暗底→白墨压浅玻璃看不见」。返回 'dark'(浅底→深墨) / 'light'(深底→浅墨) / null。
     */
    function sampleWallBehindEl(el, opt) {
      try {
        if (!el) return null;
        const url = lastBgImageUrl();
        if (!url) { const pink = programmaticBgInk(); return pink || videoInk(); }
        const layer = document.getElementById(THEME_BG_LAYER_ID);
        const cvObj = getTabWallCanvas(url);
        if (!layer || !cvObj) return null;
        const r = el.getBoundingClientRect();
        if (!(r.width >= 4 && r.height >= 4)) return null;
        const lr = layer.getBoundingClientRect();
        if (!lr.width || !lr.height) return null;
        const scale = Math.max(lr.width / cvObj.imgNatW, lr.height / cvObj.imgNatH);
        const offX = (lr.width - cvObj.imgNatW * scale) / 2;
        const offY = (lr.height - cvObj.imgNatH * scale) / 2;
        const st = tabRegionColor(cvObj,
          (r.left - lr.left - offX) / scale, (r.top - lr.top - offY) / scale,
          (r.right - lr.left - offX) / scale, (r.bottom - lr.top - offY) / scale);
        if (!st) return null;
        let comp = { r: st.r, g: st.g, b: st.b };
        if (opt && opt.glassEl) {
          const g = parseCssColorToRgba(getComputedStyle(opt.glassEl).backgroundColor) || { r: 255, g: 255, b: 255, a: 0 };
          if (g.a > 0.01) {
            comp = {
              r: g.r * g.a + comp.r * (1 - g.a),
              g: g.g * g.a + comp.g * (1 - g.a),
              b: g.b * g.a + comp.b * (1 - g.a),
            };
          }
        }
        const L = relLuminance(comp.r, comp.g, comp.b);
        const cWhite = (TB_LIGHT_L + 0.05) / (L + 0.05);
        const cDark = (L + 0.05) / (TB_DARK_L + 0.05);
        return cDark > cWhite ? 'dark' : 'light';
      } catch (e) { return null; }
    }

    /** 采「菜单真正压着的背景（设置面板等 DOM 层，逐层 alpha 合成）」估算局部底色亮度，判该用深墨还是浅墨。
     *  菜单是 portal 到 body 的玻璃浮层，压着的是设置面板 / 主题表面（浅主题偏亮、深主题偏暗），不是裸壁纸；
     *  故按实际 DOM 叠层采样而非壁纸图，避免「白 25% 玻璃浮在浅面板上却按深壁纸判成浅墨 → 白字白底看不见」。 */
    function backdropInkBehindEl(el) {
      try {
        const r = el.getBoundingClientRect();
        if (r.width < 4 || r.height < 4) return null;
        const pts = [
          [r.left + r.width * 0.5, r.top + r.height * 0.32],
          [r.left + r.width * 0.35, r.top + r.height * 0.62],
          [r.left + r.width * 0.7, r.top + r.height * 0.6],
        ];
        let rs = 0, gs = 0, bs = 0, cnt = 0;
        for (const [x, y] of pts) {
          let hit = []; try { hit = document.elementsFromPoint(x, y); } catch (e) { continue; }
          const layers = [];
          for (const e of hit) {
            if (e === el || el.contains(e)) continue;
            const c = parseCssColorToRgba(getComputedStyle(e).backgroundColor);
            if (c && c.a > 0.01) layers.push(c);
          }
          if (!layers.length) continue;
          // 自底向上做 alpha 合成（base 先给白，遇到底层实色会被覆盖）
          let base = { r: 255, g: 255, b: 255 };
          for (let i = layers.length - 1; i >= 0; i--) {
            const c = layers[i];
            base = { r: c.r * c.a + base.r * (1 - c.a), g: c.g * c.a + base.g * (1 - c.a), b: c.b * c.a + base.b * (1 - c.a) };
          }
          rs += base.r; gs += base.g; bs += base.b; cnt++;
        }
        const bd = cnt ? { r: rs / cnt, g: gs / cnt, b: bs / cnt } : { r: 255, g: 255, b: 255 };
        // 再把菜单自身的玻璃底合成到底色上
        const g = parseCssColorToRgba(getComputedStyle(el).backgroundColor) || { r: 255, g: 255, b: 255, a: 0 };
        const comp = { r: g.r * g.a + bd.r * (1 - g.a), g: g.g * g.a + bd.g * (1 - g.a), b: g.b * g.a + bd.b * (1 - g.a) };
        const L = relLuminance(comp.r, comp.g, comp.b);
        const cW = (TB_LIGHT_L + 0.05) / (L + 0.05);
        const cD = (L + 0.05) / (TB_DARK_L + 0.05);
        return cD > cW ? 'dark' : 'light';
      } catch (e) { return null; }
    }

    /** 素材库下拉菜单文案守卫：按实际背衬（设置面板/主题表面）+ 菜单玻璃 alpha 合成选墨 → data-cx-mat；
     *  desc 灰一并抬到强墨。无壁纸/关闭时清标记回落主题 token。 */
    function refreshMatMenuContrast(menuEl) {
      if (typeof document === 'undefined') return;
      const m = menuEl || document.querySelector(`.${NS}-mat-menu`);
      if (!m || !m.isConnected) return;
      if (!isBackgroundVisible()) { m.removeAttribute('data-cx-mat'); return; }
      const ink = backdropInkBehindEl(m);
      if (ink) m.setAttribute('data-cx-mat', ink); else m.removeAttribute('data-cx-mat');
    }

    /** rail flyout 文案守卫：分区标题/时间戳/空态是 label-tertiary 灰，压在 specific-menu 玻璃上，随壁纸变暗看不清。
     *  按真实 DOM 背衬（逐层 alpha 合成）+ flyout 自身玻璃底选墨 → data-cx-fly=light|dark；无壁纸/关闭时清标记回落主题 token。 */
    function refreshFlyoutContrast(flyEl) {
      if (typeof document === 'undefined') return;
      const f = flyEl || document.querySelector(`.${NS}-rail-flyout`);
      if (!f || !f.isConnected) return;
      if (!isBackgroundVisible()) { f.removeAttribute('data-cx-fly'); return; }
      // 同 refreshPopContrast：body 级玻璃浮层压在壁纸层上，优先采壁纸像素 + 自身玻璃 alpha，避免误判成浅底。
      let ink = null;
      try { ink = sampleWallBehindEl(f, { glassEl: f }); } catch (e) { ink = null; }
      if (!ink) { try { ink = backdropInkBehindEl(f); } catch (e) { ink = null; } }
      if (ink) f.setAttribute('data-cx-fly', ink); else f.removeAttribute('data-cx-fly');
    }

    /** 标题栏导航两个下拉（切换工作区 / 切换会话）文案守卫：玻璃浮层（--dsw-specific-menu）压面板/壁纸，
     *  按其真实 DOM 背衬选墨 → data-cx-pop=light|dark；标题/时间/空态/行文字/灰色图标一并抬到强墨。无壁纸/关闭时清标记回落主题 token。 */
    function refreshPopContrast(popEl) {
      if (typeof document === 'undefined') return;
      const el = popEl || null;
      if (!el || !el.isConnected) return;
      if (!isBackgroundVisible()) { el.removeAttribute('data-cx-pop'); return; }
      // 优先按「壁纸局部像素 + 浮层自身玻璃 alpha」合成选墨：标题栏下拉是 body 级浮层，直接压在壁纸层上，
      // 而壁纸是用 background-image 画的（background-color 透明），backdropInkBehindEl 逐层合成时会把底下
      // 透出来的浅色主题面当成背衬 → 误判成浅底选深墨，黑字压在深壁纸上不辨。改用壁纸采样修正。
      let ink = null;
      try { ink = sampleWallBehindEl(el, { glassEl: el }); } catch (e) { ink = null; }
      if (!ink) { try { ink = backdropInkBehindEl(el); } catch (e) { ink = null; } }
      if (ink) el.setAttribute('data-cx-pop', ink); else el.removeAttribute('data-cx-pop');
    }

    /** 会话底色色板（.dsh-cockpit-tint-panel）文案守卫：色板是 body 级玻璃浮层，直接压在会话区/壁纸上，
     *  标题(tint-panel-title)/分区标签(tint-label)/按钮(tint-btn)/hex 输入框是 label-secondary|tertiary 灰，
     *  浅壁纸（尤其模糊照片）下发灰看不清。与 hero/下拉同一套：采色板背后真实壁纸像素 + 合成色板自身玻璃 alpha
     *  → 判极性 → 翻转墨色，打 data-cx-tint=light(白墨)/dark(深墨)。无图片壁纸时清标记回落主题 token。 */
    function refreshTintPanelContrast(panelEl) {
      if (typeof document === 'undefined') return;
      const el = panelEl || document.querySelector(`.${NS}-tint-panel`);
      if (!el || !el.isConnected) return;
      if (!isBackgroundVisible() || !lastBgImageUrl()) { el.removeAttribute('data-cx-tint'); return; }
      let ink = null;
      try { ink = sampleWallBehindEl(el, { glassEl: el }); } catch (e) { ink = null; }
      if (!ink) { try { ink = backdropInkBehindEl(el); } catch (e) { ink = null; } }
      if (ink) el.setAttribute('data-cx-tint', ink); else el.removeAttribute('data-cx-tint');
    }

    /** 导航箭头组（↓ / ↑ / 历史三枚 body 级玻璃圆钮）图标文案守卫：这三枚是 fixed 浮层、不在宿主统一守卫容器内，
     *  原来固定用 label-primary，压深壁纸时图标发灰。改为按「按钮自身玻璃底 + 背后壁纸」alpha 合成选墨
     *  → data-cx-nav=light(深底浅墨)/dark(浅底深墨)；只换图标墨色、不动玻璃底色（可读性铁律）。无壁纸时清标记回落主题 token。 */
    function refreshNavArrowContrast() {
      if (typeof document === 'undefined') return;
      // 跨包（方案 C）：箭头容器归 nav 包。本包独立安装时本地 Map 为空，
      // 改按渲染出来的 class 查 DOM（容器由 navArrowsRoot 创建，class 固定）。
      const roots = navArrowsRoots.size
        ? Array.from(navArrowsRoots.values())
        : Array.prototype.slice.call(document.querySelectorAll(`.${NS}-nav-arrows`));
      for (const root of roots) {
        if (!root || !root.isConnected) continue;
        if (root.dataset.on !== '1' || !isBackgroundVisible()) { root.removeAttribute('data-cx-nav'); continue; }
        let btn = null;
        for (const b of Array.prototype.slice.call(root.children)) {
          if (b && b.nodeType === 1 && getComputedStyle(b).display !== 'none') { btn = b; break; }
        }
        if (!btn) btn = root.firstElementChild;
        let ink = null;
        try { ink = sampleWallBehindEl(btn || root, { glassEl: btn || root }); } catch (e) { ink = null; }
        if (!ink) { try { ink = backdropInkBehindEl(btn || root); } catch (e) { ink = null; } }
        if (ink) root.setAttribute('data-cx-nav', ink); else root.removeAttribute('data-cx-nav');
      }
    }

    /** 历史消息弹框（.${NS}-nav-history-pop）文案守卫：弹出层是 body 级菜单玻璃，压在深壁纸/正文上时
     *  标题(label-secondary)/条目(label-primary)/空态(label-tertiary)会发灰。按真实 DOM 背衬（逐层 alpha 合成 + 自身玻璃底）
     *  选墨 → data-cx-nhist=light(深底浅墨)/dark(浅底深墨)；只换文字墨色、不动玻璃底。无壁纸时清标记回落主题 token。 */
    function refreshNavHistoryContrast(popEl) {
      if (typeof document === 'undefined') return;
      // 跨包（方案 C）：历史浮层归 nav 包，独立安装时本地变量为空 → 按 class 查 DOM。
      const el = popEl || navHistoryPop || document.querySelector(`.${NS}-nav-history-pop`);
      if (!el || !el.isConnected || el.dataset.on !== '1') return;
      if (!isBackgroundVisible()) { el.removeAttribute('data-cx-nhist'); return; }
      let ink = null;
      try { ink = sampleWallBehindEl(el, { glassEl: el }); } catch (e) { ink = null; }
      if (!ink) { try { ink = backdropInkBehindEl(el); } catch (e) { ink = null; } }
      if (ink) el.setAttribute('data-cx-nhist', ink); else el.removeAttribute('data-cx-nhist');
    }

    /** 右侧「轮次导航 / 消息树」细线指标守卫：宿主细线用 --dsw-alias-border-l4，压深壁纸看不见。
     *  按壁纸极性给 nav 打 data-cx-turnrail=light(深底浅墨)/dark(浅底深墨)；只换细线颜色，不改尺寸/透明度。 */
    function refreshTurnOutlineContrast() {
      if (typeof document === 'undefined') return;
      var nav = null;
      var navs = document.querySelectorAll('nav');
      for (var i = 0; i < navs.length; i++) {
        if (navs[i].querySelector('[class*="_marks"]')) { nav = navs[i]; break; }
      }
      if (!nav) return;
      var r = nav.getBoundingClientRect();
      if (r.width < 1 || r.height < 1 || !isBackgroundVisible()) { nav.removeAttribute('data-cx-turnrail'); return; }
      var ink = null;
      try { ink = sampleWallBehindEl(nav); } catch (e) { ink = null; }
      if (!ink) { try { ink = backdropInkBehindEl(nav); } catch (e) { ink = null; } }
      if (ink) nav.setAttribute('data-cx-turnrail', ink); else nav.removeAttribute('data-cx-turnrail');
    }

    /** 整幅壁纸的「全局墨色极性」：与 refreshHeaderColors 的 forceWhite/判据同款，
     *  只采整幅平均亮度、不需要元素 rect，故可在微任务里同步算出来给新挂节点「首帧前上色」用。
     *  返回 'light'(白墨) / 'dark'(深墨) / null(无壁纸) / undefined(画布未就绪，暂不判定)。 */
    function computeGlobalHeaderInk() {
      if (typeof document === 'undefined') return undefined;
      if (!isBackgroundVisible()) return null;
      const url = lastBgImageUrl();
      if (!url) { const pink = programmaticBgInk(); return pink || videoInk(); }
      const cvObj = getTabWallCanvas(url);
      if (!cvObj) return undefined;
      let g = null; try { g = tabRegionColor(cvObj, 0, 0, cvObj.imgNatW, cvObj.imgNatH); } catch (e) { g = null; }
      if (!g) return undefined;
      const L = relLuminance(g.r, g.g, g.b);
      const HDR_LIGHT_L = 0.910; const HDR_DARK_L = 0.0061;
      const forceWhite = L > 0.02 && L < 0.40;
      const cWhite = (HDR_LIGHT_L + 0.05) / (L + 0.05);
      const cDark = (L + 0.05) / (HDR_DARK_L + 0.05);
      const dark = forceWhite ? false : (cDark > cWhite * 1.15);
      return dark ? 'dark' : 'light';
    }

    /** 标题栏「📁 工作区名 + 图标 + 会话标题 + ⌄ 箭头」文案守卫：整排压在同一条 header 表面上，
     *  必须与会话标题面包屑（crumb，由 header 抬档守卫按壁纸极性上色）保持**同色**。
     *  历史坑（用户 2026-11-22 报）：本函数原按「主题极性」取墨（浅主题=深墨），而 crumb/视图页签
     *  按「壁纸极性」取墨（深壁纸=白墨）→ 同一行里工作区名/图标/⌄ 箭头是黑的、会话标题是白的（颜色不统一），
     *  且切会话时整排先黑后白闪一下（两者的重算时机不同步）。改为**直接跟随 crumb 的 data-hdr-fg**：
     *  crumb 有极性就照抄，没有（header 抬档关闭/尚未上色）就清掉标记回落 label-primary，与 crumb 默认态一致。
     *  → data-cx-tb=light|dark，整排（工作区名/图标/分隔符/会话名/⌄ 箭头）与标题同色。 */
    function refreshTitlebarContrast() {
      if (typeof document === 'undefined') return;
      const bars = document.querySelectorAll(`.${NS}-titlebar`);
      if (!bars.length) return;
      const on = isBackgroundVisible();
      let ink = null;
      if (on) {
        let crumbInk = null;
        try { const c = document.querySelector(THEME_COMPOSER_CHIP_CRUMB_SEL); if (c) crumbInk = c.getAttribute('data-hdr-fg'); } catch (e) { crumbInk = null; }
        if (crumbInk === 'light' || crumbInk === 'dark') ink = crumbInk;
        // 兜底：宿主没有原生 crumb（或 crumb 尚未打 data-hdr-fg）时，直接取全局壁纸极性，
        // 避免标题栏回落 label-primary（浅色主题=深墨）压在深壁纸上看不清（用户 2026-12-03 报）。
        if (!ink) {
          try {
            const g = computeGlobalHeaderInk() || programmaticBgInk() || videoInk();
            if (g === 'light' || g === 'dark') ink = g;
          } catch (e) { /* ignore */ }
        }
      }
      const app = (node) => { if (!node) return; if (ink) node.setAttribute('data-cx-tb', ink); else node.removeAttribute('data-cx-tb'); };
      bars.forEach(app);
    }

    // ===== 桌面收起态顶栏「左侧栏(opener) + 新会话」两枚图标守卫 =====
    // 用户要求：这两枚图标直接跟随「标题颜色」同一套守卫（取 crumb 的 data-hdr-fg，回落全局壁纸极性），
    // 而不是逐按钮采样。用 JS 打 data-dsk-hdr 标记 + data-hdr-fg 极性，配 ensureLeadingGuardStyle 的静态 CSS。
    let leadingGuardStyleEl = null;
    function ensureLeadingGuardStyle() {
      if (typeof document === 'undefined') return;
      if (leadingGuardStyleEl && leadingGuardStyleEl.isConnected) return;
      const css = ''
        + `[data-dsk-hdr][data-hdr-fg="light"],[data-dsk-hdr][data-hdr-fg="light"] *{color:#f7f5ef!important;text-shadow:0 1px 2px rgba(0,0,0,.55),0 0 1px rgba(0,0,0,.45)!important;}`
        + `[data-dsk-hdr][data-hdr-fg="light"] svg,[data-dsk-hdr][data-hdr-fg="light"] svg *,[data-dsk-hdr][data-hdr-fg="light"] path{color:#f7f5ef!important;stroke:#f7f5ef!important;fill:#f7f5ef!important;filter:drop-shadow(0 1px 1.6px rgba(0,0,0,.6))!important;}`
        + `[data-dsk-hdr][data-hdr-fg="dark"],[data-dsk-hdr][data-hdr-fg="dark"] *{color:#12141a!important;text-shadow:none!important;}`
        + `[data-dsk-hdr][data-hdr-fg="dark"] svg,[data-dsk-hdr][data-hdr-fg="dark"] svg *,[data-dsk-hdr][data-hdr-fg="dark"] path{color:#12141a!important;stroke:#12141a!important;fill:#12141a!important;filter:none!important;}`
        // 下拉（rail flyout）里的文件夹图标：原来恒吃 label-tertiary 灰，跟 flyout 文字一起翻墨。
        + `html:root [data-cx-fly="light"] .${NS}-rail-flyout-ic{color:#f7f5ef!important;}`
        + `html:root [data-cx-fly="dark"] .${NS}-rail-flyout-ic{color:#12141a!important;}`;
      try {
        const st = document.createElement('style');
        st.id = `${NS}-hdr-leading-guard`;
        st.textContent = css;
        (document.head || document.documentElement).appendChild(st);
        leadingGuardStyleEl = st;
      } catch (e) { leadingGuardStyleEl = null; }
    }
    // 找「左侧栏 opener + 新会话」这一排按钮：从 opener 向上找第一个含 2~3 个按钮的祖先（controls 行），
    // 超过 3 个按钮说明已爬到 header，停止、只处理 opener，避免误标整行 header。Tooltip 可能包一层，故逐级向上。
    function leadingHeaderButtons() {
      const opener = document.querySelector('[data-sidebar-opener]');
      if (!opener || opener.offsetParent === null) return [];
      let p = opener.parentElement;
      for (let i = 0; p && i < 4; i++) {
        const bs = Array.prototype.slice.call(p.querySelectorAll('button'));
        if (bs.length >= 2 && bs.length <= 3) return bs;
        if (bs.length > 3) break;
        p = p.parentElement;
      }
      return [opener];
    }
    function refreshLeadingHeaderContrast() {
      if (typeof document === 'undefined') return;
      const btns = leadingHeaderButtons();
      if (!btns.length) return;
      ensureLeadingGuardStyle();
      const on = isBackgroundVisible();
      let ink = null;
      if (on) {
        try { const c = document.querySelector(THEME_COMPOSER_CHIP_CRUMB_SEL); if (c) { const v = c.getAttribute('data-hdr-fg'); if (v === 'light' || v === 'dark') ink = v; } } catch (e) { /* ignore */ }
        if (!ink) {
          try {
            const g = computeGlobalHeaderInk() || programmaticBgInk() || videoInk();
            if (g === 'light' || g === 'dark') ink = g;
          } catch (e) { /* ignore */ }
        }
      }
      btns.forEach((b) => { try { b.setAttribute('data-dsk-hdr', '1'); if (ink) b.setAttribute('data-hdr-fg', ink); else b.removeAttribute('data-hdr-fg'); } catch (e) { /* ignore */ } });
    }

    /** 新会话 hero 文案守卫：hero 标题 / 工作区 / 创造模式标签是「直接压壁纸、无玻璃底」，
     *  取墨极性统一跟随全局壁纸极性（与 crumb/侧栏同色）→ data-cx-hero=light|dark（深壁纸浅墨+深晕 / 浅壁纸深墨）；
     *  全局算不出时回落逐元素局部采样。预览徽标自带浅底深蓝字，保持不动作。 */
    function refreshHeroContrast() {
      if (typeof document === 'undefined') return;
      const composer = document.querySelector('[data-slot="conversation.composer"]');
      const hero = composer ? composer.querySelector('[class*="composerHero"]') : null;
      // 清理已失效（宿主重渲染/离开新会话）的旧标记
      document.querySelectorAll('[data-cx-hero]').forEach((e) => { if (!hero || !hero.contains(e)) e.removeAttribute('data-cx-hero'); });
      if (!hero) return;
      const on = isBackgroundVisible();
      const mark = (el, ink) => { if (!el) return; if (ink) el.setAttribute('data-cx-hero', ink); else el.removeAttribute('data-cx-hero'); };
      // 取墨极性统一跟随「全局壁纸极性」（与标题栏 crumb / 侧栏 / 搜索同一套），保证整屏文案同色。
      // 历史坑（用户 2026-12-02 报「其他人白的，hero 黑的」）：原按逐元素局部亮度采样，hero 标题恰好压在
      // 壁纸较亮的橙黄斑块上 → 判成浅底选深墨，与周围白字截然不同；改为跟全局极性后即与其它区域统一。
      // 全局极性算不出（canvas 未就绪 / 视频壁纸）时，回落到逐元素局部采样兜底。
      let gink = null;
      if (on) { try { gink = computeGlobalHeaderInk() || null; } catch (e) { gink = null; } }
      const pick = (el) => (on ? (gink || sampleWallBehindEl(el)) : null);
      // ① 标题（排除预览徽标 span）
      const titleGroup = hero.querySelector('[class*="titleGroup"]');
      if (titleGroup) {
        Array.from(titleGroup.querySelectorAll(':scope > span'))
          .filter((s) => !/previewBadge/.test(s.className || ''))
          .forEach((s) => mark(s, pick(s)));
      }
      // ② 工作区选择按钮（文件夹图标 + 工作区名）
      const wsBtn = hero.querySelector('[class*="heroWorkspaceRow"] button') || hero.querySelector('[class*="workspaceLabel"]');
      mark(wsBtn, pick(wsBtn));
      // ③ 创造模式 seat（Creator mode 标签 + 箭头）
      const creatorBtn = hero.querySelector('[data-slot="conversation.hero.agentPreset"] button') || hero.querySelector('[class*="seatLabel"]');
      mark(creatorBtn, pick(creatorBtn));
      // ④ hero logo（鲸鱼 svg）：此前漏标，浅色主题 + 深色壁纸这种反色组合下 logo 深墨压深底会隐形。
      //    其 path fill=currentColor，标记父容器（fishHitbox）后随 [data-cx-hero] 的 color 一起翻白/翻黑。
      const heroLogo = hero.querySelector('[class*="fishHitbox"]') || hero.querySelector('[class*="headline"]');
      mark(heroLogo, pick(heroLogo));
    }

    /**
     * 输入框卡与底部指示器的可读性守卫。
     * - 底部指示器：方案A 自适应墨色（保留玻璃底）——采「玻璃半透白 × alpha + 壁纸 × (1-alpha)」的
     *   合成底色，在白墨/深墨里取对比更高者打 data-cx-fg，配反向光晕；玻璃提亮后仍能选对墨色，
     *   换深/暗壁纸会自动翻浅墨。取样复用页签导航那套 canvas 采样，兼容 canvas/background-image 壁纸。
     * - 输入卡：[data-composer-card] 仍走原「浅底反色兜底」(data-cx-onlight)。
     */
    let composerDockRAF = 0;
    let composerDockTrackingBound = false;
    function updateComposerContrast() {
      if (typeof document === 'undefined') return;
      const on = isBackgroundVisible();
      // ---- 底部指示器：自适应墨色（保留玻璃底）----
      const dock = document.querySelector('[data-composer-dock]');
      if (dock) {
        let applied = false;
        if (on) {
          const url = lastBgImageUrl();
          const layer = document.getElementById(THEME_BG_LAYER_ID);
          const cvObj = url ? getTabWallCanvas(url) : null;
          const r = dock.getBoundingClientRect();
          if (!url) {
            const vink = programmaticBgInk() || videoInk();
            if (vink) { dock.setAttribute('data-cx-fg', vink); dock.removeAttribute('data-cx-onlight'); applied = true; }
          }
          if (url && layer && cvObj && r.width >= 10 && r.height >= 4) {
            const lr = layer.getBoundingClientRect();
            if (lr.width && lr.height) {
              const scale = Math.max(lr.width / cvObj.imgNatW, lr.height / cvObj.imgNatH);
              const offX = (lr.width - cvObj.imgNatW * scale) / 2;
              const offY = (lr.height - cvObj.imgNatH * scale) / 2;
              const ix0 = (r.left - lr.left - offX) / scale;
              const iy0 = (r.top - lr.top - offY) / scale;
              const ix1 = (r.right - lr.left - offX) / scale;
              const iy1 = (r.bottom - lr.top - offY) / scale;
              const st = tabRegionColor(cvObj, ix0, iy0, ix1, iy1);
              if (st) {
                const glass = parseCssColorToRgba(getComputedStyle(dock, '::before').backgroundColor) || { r: 255, g: 255, b: 255, a: 0 };
                const comp = {
                  r: glass.r * glass.a + st.r * (1 - glass.a),
                  g: glass.g * glass.a + st.g * (1 - glass.a),
                  b: glass.b * glass.a + st.b * (1 - glass.a),
                };
                const bgL = relLuminance(comp.r, comp.g, comp.b);
                const cWhite = (TB_LIGHT_L + 0.05) / (bgL + 0.05);
                const cDark = (bgL + 0.05) / (TB_DARK_L + 0.05);
                dock.setAttribute('data-cx-fg', cDark > cWhite ? 'dark' : 'light');
                dock.removeAttribute('data-cx-onlight');
                applied = true;
              }
            }
          }
        }
        if (!applied) { dock.removeAttribute('data-cx-fg'); dock.removeAttribute('data-cx-onlight'); }
      }
      // ---- 输入卡占位文案：自适应墨色（同款，采输入卡玻璃自身 alpha 合成底色）----
      const cardEl = document.querySelector('[data-composer-card]');
      if (cardEl) {
        let phApplied = false;
        if (on) {
          const url = lastBgImageUrl();
          const layer = document.getElementById(THEME_BG_LAYER_ID);
          const cvObj = url ? getTabWallCanvas(url) : null;
          const ph = cardEl.querySelector('[data-composer-placeholder]');
          const sampleEl = ph || cardEl;
          const r = sampleEl.getBoundingClientRect();
          if (!url) {
            const vink = programmaticBgInk() || videoInk();
            if (vink) { cardEl.setAttribute('data-cx-ph', vink); cardEl.setAttribute('data-cx-text', vink); phApplied = true; }
          }
          if (url && layer && cvObj && r.width >= 10 && r.height >= 4) {
            const lr = layer.getBoundingClientRect();
            if (lr.width && lr.height) {
              const scale = Math.max(lr.width / cvObj.imgNatW, lr.height / cvObj.imgNatH);
              const offX = (lr.width - cvObj.imgNatW * scale) / 2;
              const offY = (lr.height - cvObj.imgNatH * scale) / 2;
              const st = tabRegionColor(cvObj,
                (r.left - lr.left - offX) / scale, (r.top - lr.top - offY) / scale,
                (r.right - lr.left - offX) / scale, (r.bottom - lr.top - offY) / scale);
              if (st) {
                const glass = parseCssColorToRgba(getComputedStyle(cardEl).backgroundColor) || { r: 255, g: 255, b: 255, a: 0 };
                const comp = {
                  r: glass.r * glass.a + st.r * (1 - glass.a),
                  g: glass.g * glass.a + st.g * (1 - glass.a),
                  b: glass.b * glass.a + st.b * (1 - glass.a),
                };
                const bgL = relLuminance(comp.r, comp.g, comp.b);
                const cWhite = (TB_LIGHT_L + 0.05) / (bgL + 0.05);
                const cDark = (bgL + 0.05) / (TB_DARK_L + 0.05);
                const ink = cDark > cWhite ? 'dark' : 'light';
                cardEl.setAttribute('data-cx-ph', ink);
                // 正文字（实际输入区）与占位符共用同一判定，补上原来只守卫占位符的缺口
                cardEl.setAttribute('data-cx-text', ink);
                phApplied = true;
              }
            }
          }
        }
        if (!phApplied) { cardEl.removeAttribute('data-cx-ph'); cardEl.removeAttribute('data-cx-text'); }
      }
      // ---- 输入卡：原浅底反色兜底 ----
      const cards = [document.querySelector('[data-composer-card]')].filter(Boolean);
      for (const el of cards) {
        if (!on) { el.removeAttribute('data-cx-onlight'); continue; }
        const r = el.getBoundingClientRect();
        if (r.width < 10 || r.height < 4) continue;
        const ys = r.top + r.height * 0.5;
        const xs = [r.left + 24, (r.left + r.right) / 2, r.right - 24];
        let lumSum = 0, wSum = 0;
        for (const x of xs) {
          let hit;
          try { hit = document.elementsFromPoint(x, ys); } catch (e) { continue; }
          for (const e of hit) {
            if (e.closest && e.closest('[class*="composerSeat"]')) continue; // 跳过输入框自身
            const bg = getComputedStyle(e).backgroundColor || '';
            const m = bg.match(/[\d.]+/g);
            if (!m || m.length < 3) continue;
            const a = m.length >= 4 ? parseFloat(m[3]) : 1;
            if (!(a >= 0.15)) continue;
            lumSum += (0.299 * +m[0] + 0.587 * +m[1] + 0.114 * +m[2]) / 255 * a; wSum += a;
            break;
          }
        }
        const lum = wSum ? lumSum / wSum : 0;
        if (lum > 0.6) el.setAttribute('data-cx-onlight', ''); else el.removeAttribute('data-cx-onlight');
      }
      // 新会话 hero（标题/工作区/创造模式）文案守卫：跟输入框同一轮调度刷新（scroll/resize + 800ms 轮询）。
      try { refreshHeroContrast(); } catch (e) { /* ignore */ }
      // 标题栏「工作区名 + icon」+ 两个导航下拉文案守卫：同轮调度刷新（壁纸变化/滚动时保持正确墨色）。
      try { refreshTitlebarContrast(); } catch (e) { /* ignore */ }
      try { refreshLeadingHeaderContrast(); } catch (e) { /* ignore */ }
      try { document.querySelectorAll(`.${NS}-pop`).forEach((p) => refreshPopContrast(p)); } catch (e) { /* ignore */ }
      // 会话底色色板：同轮调度刷新（壁纸变化/滚动/800ms 轮询时保持正确墨色，色板开着也不发灰）。
      try { refreshTintPanelContrast(); } catch (e) { /* ignore */ }
      // 会话导航箭头/历史按钮图标文案守卫：同轮调度刷新（壁纸/滚动变化时保持正确墨色）。
      try { refreshNavArrowContrast(); } catch (e) { /* ignore */ }
      // 历史消息弹框文案守卫：开着时同轮刷新（壁纸变化/滚动时保持正确墨色）。
      try { refreshNavHistoryContrast(); } catch (e) { /* ignore */ }
      // 右侧轮次导航（消息树）细线守卫：同轮刷新（壁纸/滚动变化时保持细线可见）。
      try { refreshTurnOutlineContrast(); } catch (e) { /* ignore */ }
    }
    function ensureComposerDockTracking() {
      if (typeof window === 'undefined') return;
      if (!composerDockTrackingBound) {
        composerDockTrackingBound = true;
        const schedule = () => {
          if (composerDockRAF) return;
          composerDockRAF = requestAnimationFrame(() => { composerDockRAF = 0; try { updateComposerContrast(); } catch (e) { /* ignore */ } });
        };
        window.addEventListener('scroll', schedule, true);
        window.addEventListener('resize', schedule);
        window.setInterval(schedule, 800);
      }
      try { updateComposerContrast(); } catch (e) { /* ignore */ }
    }

    // 「预设主题」与「壁纸设定」两个开关各管各的：选中预设主题时看 presets 开关，
    // 自定义壁纸时看壁纸开关，互不联动。
    function isBackgroundVisible() {
      const preset = String(readPref(PREF_KEYS.themeBgPreset, 'aurora'));
      const isPreset = preset.startsWith('distro:')
        || THEME_BG_PRESETS.some((p) => p.id === preset)
        || THEME_DOT_PRESETS.some((p) => p.id === preset)
        || THEME_PIXEL_PRESETS.some((p) => p.id === preset);
      return isPreset ? readBoolPref(PREF_KEYS.themePresetsEnabled, false) : readBoolPref(PREF_KEYS.themeBgEnabled, false);
    }

    function applyThemeBackgroundNow(changedKey) {
      if (changedKey && changedKey !== PREF_KEYS.themeEnabled && changedKey !== PREF_KEYS.themeEffect
        && changedKey !== PREF_KEYS.themeBgEnabled && changedKey !== PREF_KEYS.themePresetsEnabled && changedKey !== PREF_KEYS.themeBgPreset
        && changedKey !== PREF_KEYS.themeBgImage && changedKey !== PREF_KEYS.themeBgOpacity
        && changedKey !== PREF_KEYS.themeBgBlur && changedKey !== PREF_KEYS.themeBgLiveId
        && changedKey !== PREF_KEYS.themeBgLiveMeta
        && changedKey !== PREF_KEYS.themeBgImageVeil
        && changedKey !== PREF_KEYS.themeBgVideoVeil
        && changedKey !== PREF_KEYS.rightbarBacking
        && changedKey !== PREF_KEYS.themeDotSpacing && changedKey !== PREF_KEYS.themeDotOpacity
        && changedKey !== PREF_KEYS.composerMask
        && changedKey !== PREF_KEYS.glassSurfaces
        && changedKey !== PREF_KEYS.avatarBubbleAlpha
        && changedKey !== PREF_KEYS.avatarBubbleBlur
        && changedKey !== PREF_KEYS.sidebarEdgeGuard) return;
      const on = isBackgroundVisible();
      let layer = document.getElementById(THEME_BG_LAYER_ID);
      let styleEl = document.getElementById(THEME_BG_STYLE_ID);
      if (!on) {
        try { removeLiveDom(); } catch (e) { /* ignore */ }
        if (layer) layer.remove();
        if (styleEl) styleEl.remove();
        const veil = document.getElementById(THEME_BG_VEIL_ID);
        if (veil) veil.remove();
        bgVeilContext = null;
        try { applySidebarContrast(); } catch (e) { /* ignore */ }
        try { applyRightbarContrast(); } catch (e) { /* ignore */ }
        try { applyPluginPanelContrast(); } catch (e) { /* ignore */ }
        try { scheduleTabbarColors(); } catch (e) { /* ignore */ }
        return;
      }
      if (!layer) {
        layer = document.createElement('div');
        layer.id = THEME_BG_LAYER_ID;
        layer.setAttribute('aria-hidden', 'true');
        document.body.prepend(layer);
      }
      ensureBgVeilObserver();
      ensureBgVeilEl(layer);
      const baseOpaque = readBaseOpaque();
      const bgPref = readPref(PREF_KEYS.themeBgPreset, 'aurora');
      // 发行版套餐底色：'distro:<id>' → 查 THEME_PRESETS 的 bg 声明；底色随深浅切换走 style 规则
      const distroHit = typeof bgPref === 'string' && bgPref.startsWith('distro:')
        ? THEME_PRESETS.find((p) => p.id === bgPref.slice(7) && p.bg) : null;
      const preset = distroHit ? null : THEME_BG_PRESETS.find((p) => p.id === bgPref);
      const dotHit = (!distroHit && !preset) ? THEME_DOT_PRESETS.find((p) => p.id === bgPref) : null;
      const pixelHit = (!distroHit && !preset && !dotHit) ? THEME_PIXEL_PRESETS.find((p) => p.id === bgPref) : null;
      const image = preset || distroHit || dotHit || pixelHit ? '' : readPref(PREF_KEYS.themeBgImage, '');
      // 动态壁纸（动图 / MP4）：仅在无预置/无发行版/无静态图时生效，优先级最低
      const liveId = (preset || distroHit || dotHit || pixelHit || image) ? '' : readPref(PREF_KEYS.themeBgLiveId, '');
      // 浅色主题若已有提亮缓存，背景直接上提亮版，避免先铺原图再闪一下
      const darkThemeNow = !!(document.body && document.body.hasAttribute('data-ds-dark-theme'));
      const imageVeilNow = readBoolPref(PREF_KEYS.themeBgImageVeil, true);
      const imgUrl = (image && !darkThemeNow && imageVeilNow && bgLiftCache.token === image && bgLiftCache.url) ? bgLiftCache.url : image;
      // 可见度（themeBgOpacity，20-100，默认 80）：控制壁纸本体浓淡——
      // 值越大壁纸越清晰醒目、越小越淡入底色（与相邻「模糊」为一组，都作用于背景）。
      // 用一层「同底色半透明渐变」叠在背景图之上实现，不改图层 opacity（避免透出白底）。
      const bgFade = bgFadeLayer();
      // inset 负值外扩 40px：filter:blur 的边缘不吃掉画面四周
      let bgDecl = `position:fixed;left:-40px;top:-40px;right:-40px;bottom:-40px;z-index:-1;pointer-events:none;`;
      if (distroHit) {
        // 发行版底色不放 inline（inline 锁死后深浅切换无法跟随），交给下方 style 规则
        bgDecl += `background-color:transparent;filter:blur(${clampNum(readPref(PREF_KEYS.themeBgBlur, 10), 0, 30, 10)}px);`;
      } else {
        if (dotHit) {
          // 点阵背景：固定底色 + 点阵贴图，跳过 bgFade 与 filter:blur（模糊会把点糊掉）
          const dotCss = buildDotBackground(dotHit.mode);
          bgDecl += `background-color:${dotCss.base};background-image:${dotCss.image};background-size:${dotCss.size};left:0;top:0;right:0;bottom:0;`;
        } else if (pixelHit) {
          // 像素风格：像素底图（image-rendering:pixelated 放大小图）+ 可选细网格，跳过 bgFade 与 blur（会糊掉像素）
          const pxSrc = darkThemeNow ? pixelHit.src : (pixelHit.srcLight || pixelHit.src);
          const pxCss = buildPixelBackground(pxSrc, readBoolPref(PREF_KEYS.themePixelGrid, true), darkThemeNow ? '#0a0f12' : '#eef4f2');
          // 像素层不模糊，不能用 -40px 外扩（那是给 filter:blur 留边的），否则整图相对视口偏 40px
          bgDecl += `background-color:${pxCss.base};background-image:${pxCss.image};background-size:${pxCss.size};background-position:${pxCss.position};image-rendering:pixelated;left:0;top:0;right:0;bottom:0;`;
        } else {
          bgDecl += `background-color:${baseOpaque};`;
          if (preset) {
            bgDecl += `background-image:${bgFade},${preset.css};`;
          } else if (image) {
            bgDecl += `background-image:${bgFade},url("${imgUrl}");background-size:cover;background-position:center;`;
          } else if (liveId) {
            // 动图直接铺背景图（浏览器原生逐帧播放）；视频由 renderLiveVideo 建 <video> 子层。
            const liveMeta = getLiveMeta(liveId);
            if (!liveMeta || liveMeta.kind !== 'video') {
              const liveSrc = liveAnimSrc(liveId, liveMeta);
              if (liveSrc) bgDecl += `background-image:url("${liveSrc}");background-size:cover;background-position:center;`;
            }
          }
          // 动态壁纸一律跳过 filter:blur（逐帧重滤镜极耗 GPU）
          if (!liveId) bgDecl += `filter:blur(${clampNum(readPref(PREF_KEYS.themeBgBlur, 10), 0, 30, 10)}px);`;
        }
      }
      if (layer.style.cssText !== bgDecl) layer.style.cssText = bgDecl;
      // 壁纸平均亮度 → 加纱量（方案 C）：随来源（上传图/distro 底色/渐变预设）设置上下文
      if (!liveId) removeLiveDom();
      if (distroHit) {
        bgVeilContext = { type: 'distro', lumaLight: lastHexLuma(distroHit.bg.light), lumaDark: lastHexLuma(distroHit.bg.dark) };
        paintBgVeil();
      } else if (preset) {
        bgVeilContext = { type: 'preset' };
        paintBgVeil();
      } else if (image) {
        if (!bgVeilContext || bgVeilContext.type !== 'image' || bgVeilContext.token !== image) {
          bgVeilContext = { type: 'image', token: image, luma: null };
          applyImageBackdrop(); // 先按当前主题铺原图/清纱，采样回来再提亮
          const token = image;
          sampleImageLuma(image).then((luma) => {
            if (bgVeilContext && bgVeilContext.type === 'image' && bgVeilContext.token === token) {
              bgVeilContext.luma = luma;
              applyImageBackdrop();
            }
          });
        } else {
          applyImageBackdrop();
        }
      } else if (liveId) {
        applyLiveBackdrop(liveId, 'transparent');
      } else {
        bgVeilContext = null;
        paintBgVeil();
      }
      // body 透明化：官方 body 底色压在 bg 层之上会挡住背景；html 一并透明兜 canvas
      let css = 'html,body{background-color:transparent!important;}';
      // 官方大容器各自画了不透明白底（frame/sidebarCol/bottomRow/会话 root/tab host），
      // 会整块挡住 z-index:-1 的壁纸层——用 data-slot 稳定锚点（+语义类名后缀）逐个透明化。
      // hash 类不硬编码：sidebarCol/bottomRow/tabHost 等是 css-modules 的语义段，跨版本相对稳定；
      // "tabHost" 用 i 标志兼容 emptyTabHost/_tabHost 两种命名，右栏并行会话布局即 _tabHost_ 系。
      // 中间会话区 / 右侧栏的实底有两个真实来源（2026-12-11 从宿主 asar 逐层抽出来的）：
      //  1) 会话骨架根 ConversationRoot 的 .root → 宿主 ConversationRoot.module.css 里
      //     `.root{background:var(--dsw-alias-bg-base)}`（渲染成 [class*="_root"]，如 .kiGsTW_root）；
      //  2) darwin 下 `[data-platform=darwin] .centerCol/.rightbarCol{background:var(--dsw-alias-bg-base)}`；
      //  3) 输入区座 .composerSeat{background:linear-gradient(180deg, transparent, var(--dsw-alias-bg-base) 36px)}
      //     —— 输入框上方 36px 起是实底 bg-base，不清它，会话区底部那一条永远是白的。
      // 关键：这个 .root 并不是 [data-slot="main.conversation"] 的「直接子节点」（中间隔着 slot 包装层），
      // 只写 `>` 选不中 → 会话区照样白。这里用 :has([data-conversation-scroll]) 精确定位「真正承载
      // 滚动区的那个 _root」，既命中又不会误伤会话内部其它也叫 *_root 的卡片。只清底色、不加玻璃/模糊，
      // 壁纸的「可见度/模糊」才能原样生效。（整段只在壁纸/主题背景开启时注入，不影响默认无壁纸外观。）
      css += 'html:root [class*="centerCol"],html:root [class*="rightbarCol"],html:root [class*="composerSeat"],html:root [data-slot="main.conversation"],html:root [data-slot="main.conversation"]>[class*="_root"],html:root [data-slot="main.conversation"] [class*="_root"]:has([data-conversation-scroll]),html:root [data-slot="rightbar"]>[class*="_root"],html:root [data-slot="rightbar"] [class*="_root"]:has([data-conversation-scroll]){background-color:transparent!important;background:transparent!important;}';
      css += 'html:root [data-slot="root"]>div,html:root [data-slot="sidebar"]>div,html:root [data-slot="sidebar"] [data-slot="sidebar.panellist"]>div,html:root [data-slot="main.conversation"]>div,html:root [data-slot="rightbar"]>div,html:root [data-slot="rightbar"] [data-slot="rightbar.session"]>div,html:root [data-slot="conversation.composer"]>div,html:root [data-slot="conversation.input.dock"]>div,html:root [class*="sidebarCol"],html:root [class*="bottomRow"],html:root [class*="tabHost" i],html:root [class*="tabLayout" i],html:root [class*="tabCell" i]{background-color:transparent!important;}';
      // 右栏并行会话的引导入口卡也画白底，一并放透明（卡片描边保留）
      css += 'html:root [data-slot="sidebar.right.tab.guide.entry"]>*{background-color:transparent!important;}';
      // 右栏视图底衬（设置项「右侧栏视图底衬」，用户 2026-11-19 指定三档）：
      //   none        任何状态都无衬底（保持透明）
      //   fullscreen  仅全屏下衬底（默认；修全屏面板透明、会话内容直透的 bug）
      //   always      右侧栏一直显示衬底
      // 衬底取「轨迹/上下文」视图同款：浅 .5 白 / 深 rgba(40,42,52,.5) + blur10。
      const rbBacking = readPref(PREF_KEYS.rightbarBacking, 'fullscreen');
      if (rbBacking === 'fullscreen' || rbBacking === 'always') {
        const rbAttr = rbBacking === 'always' ? '[data-sidebar-right-panel]' : '[data-sidebar-right-panel="fullscreen"]';
        // 只给「容器」铺一层（_tabHost_ / _emptyTabHost_）。绝不能用 [class*="tabHost" i]——它是子串匹配，
        // 会连 _tabHost_ 里的 tabHostHeader / tabHostBody 两个子层一起命中，.5 白叠 .5 白 ≈75% 白，
        // 就是「右栏全屏底色太白」的根因（2026-12-12 排查）。子层靠上面的 transparent!important 清成透明即可。
        // 跨版本容器层判定：旧版 `_tabHost_` / `_emptyTabHost_`，新版 `<hash>_tabHost` / `<hash>_emptyTabHost`。
        // 用 [class*="tabHost" i] 覆盖两种格式，再用 :not 排掉 tabHostHeader / tabHostBody 两个子层
        // （否则 .5 白叠 .5 白 ≈75% 白，即 2026-12-12 修过的「右栏全屏太白」）。
        const TABHOST_SEL = '[class*="tabHost" i]:not([class*="tabHostHeader" i]):not([class*="tabHostBody" i])';
        css += `html:root ${rbAttr} ${TABHOST_SEL}{background-color:rgba(255,255,255,.5)!important;backdrop-filter:blur(10px) saturate(160%)!important;-webkit-backdrop-filter:blur(10px) saturate(160%)!important;}`;
        css += `html:root body[data-ds-dark-theme] ${rbAttr} ${TABHOST_SEL}{background-color:rgba(40,42,52,.5)!important;}`;
      }
      // 右栏文案守卫（applyRightbarContrast 打 data-cx-rb）：深壁纸上把右栏文字翻浅，
      // 并把代码块换成深色玻璃 + 浅色 shiki 色板（保留语法高亮，不把整块刷白）。
      css += 'html:root [data-cx-rb="dark"] .md-code-block{background-color:rgba(26,28,34,.55)!important;border-color:rgba(255,255,255,.10)!important;backdrop-filter:blur(18px) saturate(1.4)!important;-webkit-backdrop-filter:blur(18px) saturate(1.4)!important;}';
      css += 'html:root [data-cx-rb="dark"] pre.shiki.css-variables{background-color:transparent!important;--shiki-foreground:#e6edf3;--shiki-token-comment:#8b949e;--shiki-token-keyword:#ff7b72;--shiki-token-string:#a5d6ff;--shiki-token-string-expression:#7ee787;--shiki-token-function:#d2a8ff;--shiki-token-constant:#79c0ff;--shiki-token-parameter:#ffa657;--shiki-token-punctuation:#c9d1d9;--shiki-token-link:#58a6ff;}';
      // 行内代码（反引号包裹的 <code>，如 `desktop`/`fs.watch`）宿主底色是 --dsw-alias-markdown-inline-code
      // = --dsw-static-neutral-50 = rgb(250,250,250) 近白；深壁纸守卫又把 label-primary 翻成 #f5f3ef 近白，
      // 于是行内代码「近白字 + 近白底」= 一片白色块、文字消失（用户 2026-11-22 报的右栏 md 白块）。
      // 只给行内 code 换淡玻璃深底 + 浅字；用 :not(pre)>code 排除围栏代码块里的 <code>（已由上面 .md-code-block/pre.shiki 规则接管）。
      css += 'html:root [data-cx-rb="dark"] :not(pre)>code{background-color:rgba(255,255,255,.13)!important;border-color:rgba(255,255,255,.20)!important;color:#f5f3ef!important;}';
      // 右栏工具栏/图标按钮的玻璃 chip 自带 backdrop-filter(26px)，紧贴会滚动重绘的代码层时，
      // Chromium 合成容易在 chip 边缘出现「半截闪色」。深壁纸守卫下改成同色度实色 chip：
      // 观感几乎不变，但不再有滚动时的合成抖动。
      css += 'html:root [data-cx-rb="dark"] button[class*="tool"],html:root [data-cx-rb="dark"] button[class*="iconButton"],html:root [data-cx-rb="dark"] button[class*="_addTab"],html:root [data-cx-rb="dark"] button[class*="_tabClose"]{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;background-color:rgba(255,255,255,.14)!important;}';
      // forge「变更请求 · 本地视图」卡片（宿主 LocalChangesCard，锚点 data-forge-local）自带浅底
      // var(--dsw-alias-bg-layer-1)（浅主题≈近白）；右栏深壁纸守卫把 label-* 翻浅后，卡片就成了
      // 「白字压浅底」一片看不清（用户 2026-12-12 报：左侧红框按钮开的右栏里 1 个文件 看不见）。
      // 与代码块同款深玻璃底 + 浅色描边，文字自然可读；+N/-N 用 state-success/error 色不受影响。
      // 用 data-forge-local 稳定锚点，不碰 css-modules 哈希类 _1C7SgG_local。
      css += 'html:root [data-cx-rb="dark"] [data-forge-local]{background-color:rgba(26,28,34,.55)!important;border-color:rgba(255,255,255,.10)!important;border-radius:12px!important;backdrop-filter:blur(18px) saturate(1.4)!important;-webkit-backdrop-filter:blur(18px) saturate(1.4)!important;}';
      // 其余「自带实心底」的宿主面（新会话按钮 / 右栏文件树 / 终端 / 变更工具条 / 引导入口卡）
      // 统一铺成与面板一致的半透明玻璃色，壁纸才能真正透出来。
      const glassBg = 'color-mix(in srgb,var(--dsw-alias-bg-base,#16161a) 30%,transparent)';
      css += `html:root button[class*="newSession"],html:root [class*="navigator"][class*="wholePage"],html:root [class*="navigator"] [class*="file"],html:root [class*="checkout"],html:root button[class*="entry"],html:root [class*="fileRow"],html:root [class*="treeRow"]{background-color:${glassBg}!important;}`;
       // 文件预览面包屑点文件夹图标弹出的浮层树（[class*="push"] 变体）：与右栏 wholePage 树同为宿主
       // FileNavigator，但容器+搜索框仍是宿主原生 90% 不透明白卡 → 只把材质统一成同一玻璃色，
       // 保留浮层自身的圆角/阴影以便和预览正文区分（方案 B，用户已确认）。
       css += `html:root [class*="navigator"][class*="push"],html:root [class*="navigator"][class*="push"] [class*="searchField"]{background-color:${glassBg}!important;}`;
      // 终端：xterm 的 .xterm / viewport / screen / rows … 每一层都会命中 [class*="xterm"]，
      // 若层层铺玻璃会叠加成 ≈实白（旧 bug）。改为只在最外层 .xterm 铺一层玻璃，其余各层一律透明；
      // xterm 的直接父容器（插件哈希类 ._UE8Aa_screen，用 :has 避免硬编码 hash）也透明，避免边缘留白头。
      css += 'html:root .xterm,html:root .xterm-viewport,html:root .xterm-scrollable-element,html:root .xterm-screen,html:root .xterm-rows,html:root .xterm-helpers,html:root .xterm-selection,html:root .xterm-decoration-container{background-color:transparent!important;}';
      css += 'html:root :has(>.xterm){background-color:transparent!important;}';
      css += `html:root .xterm{background-color:${glassBg}!important;}`;
      // 新会话按钮内部的文字容器会继承同一背景色，叠成多层近似实心 → 子元素一律透明
      css += 'html:root button[class*="newSession"] *{background-color:transparent!important;}';
      // 深色主题下这些按钮铺 30% 深色底，压在深色壁纸上像一块黑块 → 换成淡淡的白色玻璃
      css += 'html:root body[data-ds-dark-theme] button[class*="newSession"],html:root body[data-ds-dark-theme] button[class*="entry"]{background-color:color-mix(in srgb,#fff 8%,transparent)!important;}';
      // 文件预览（宿主 sidebar-documentpreview）里两处「自带实白底」的宿主面：
      //   ① 代码块语言顶栏 bannerWrap 铺 var(--dsw-alias-bg-base)≈84% 白 → 顶部一条白带；
      //   ② 「加载更多」按钮铺 var(--dsw-alias-bg-layer-2)≈90% 白 → 底部一块白砖。
      // 都换成与其它宿主面一致的 30% 玻璃，壁纸才能真正透出来。
      // 用稳定锚点 data-document-preview / data-code-block-banner / data-textpreview-more，不碰哈希类。
      css += `html:root [data-document-preview] *:has(> [data-code-block-banner]){background-color:${glassBg}!important;}`;
      css += `html:root [data-document-preview] [data-textpreview-more]{background-color:${glassBg}!important;}`;
      // 思考块展开后的 sticky 表头：用户明确要求「去掉白色气泡、恢复默认样式」。
      // 这里是唯一一处给它去装饰（透明底 + 无描边/圆角/阴影/模糊），彻底不再有气泡或衬底。
      // 用 !important + html:root 覆盖宿主原生的 background:var(--dsw-alias-bg-base)
      // （壁纸主题下该 token 被改成≈84% 白，不显式透明就会留一条白带）。
      css += 'html:root [data-expanded] [data-disclosure-header]{background:transparent!important;border:none!important;border-radius:0!important;box-shadow:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;}';
      // 分析过程（思考/推理块 + 工具调用行）在壁纸玻璃主题下是 13px 次级灰、且无底衬，直接压在壁纸视频上几乎看不清。
      // 用户要求：不要把每个小块各自打一块模糊补丁（一块一块），而要「折叠/展开整段分析轨迹」铺一整块连续磨砂底衬。
      // 做法：JS 按「连续的非消息节点（thinking + 工具调用/状态行）」分组，按 union rect 在列容器里绝对定位一块面板；
      // 文字对比度复用侧栏守卫的 label token（见 renderAnalysisPanels）。
      if (ANALYSIS_READABILITY_ENABLED) {
        css += `html:root .${NS}-apanel-col{isolation:isolate;}`;
        css += `html:root .${NS}-apanel{position:absolute;z-index:-1;pointer-events:none;border-radius:16px;background:color-mix(in srgb,${baseOpaque} 26%,transparent)!important;-webkit-backdrop-filter:blur(13px) saturate(1.06);backdrop-filter:blur(13px) saturate(1.06);}`;
      }
      // 分析轨迹里的文字提亮：思考/推理块 + 工具调用行原本是 13px 次级灰（≈#61666b），压在磨砂上仍发灰。
      // 用 --cx-an-strong（极性由侧栏守卫按壁纸明暗写死在 <html> 上：浅壁纸→深字、暗壁纸→浅字）强制覆盖，
      // 纯 CSS + !important，避免逐节点写 inline style 被 React 重渲染抹掉。
      if (ANALYSIS_READABILITY_ENABLED) {
        css += 'html:root [data-variant="think"],html:root [data-variant="think"] *,'
          + 'html:root [data-variant="reasoning"],html:root [data-variant="reasoning"] *,'
          + 'html:root [class*="callRow"],html:root [class*="callRow"] *{'
          + 'color:var(--cx-an-strong,#20242b)!important;}';
      }
      // 「所有实底表面统一玻璃化」总开关（默认开）：工具卡/代码块/文件卡等宿主原本铺实色近白
      // rgb(249,250,251)，在壁纸玻璃主题里就是一块块突兀白砖、完全不透壁纸。这里统一改成与聊天气泡
      // 完全同款的玻璃（同 alpha / blur / 白 .6 描边 / 顶部高光 / 圆角 14），卡内表头/横幅/代码体透明，
      // 只留一层玻璃，壁纸透出来且文字可读。选择器全部走稳定属性或语义类后缀，不硬编码 css-modules hash。
      // 气泡玻璃参数：轨迹视图与「8 类实底表面」共用（跟随用户气泡设置的 alpha / blur）
      const sgARaw = Number(readPref(PREF_KEYS.avatarBubbleAlpha, 52));
      const sgAlpha = Math.max(0, Math.min(100, isFinite(sgARaw) ? sgARaw : 52)) / 100;
      const sgBRaw = Number(readPref(PREF_KEYS.avatarBubbleBlur, 18));
      const sgBlur = Math.max(0, Math.min(60, isFinite(sgBRaw) ? sgBRaw : 18));
      const sgBg = 'rgba(255,255,255,' + sgAlpha + ')';
      const sgFx = '-webkit-backdrop-filter:blur(' + sgBlur + 'px) saturate(160%);backdrop-filter:blur(' + sgBlur + 'px) saturate(160%);';
      const sgShadow = 'box-shadow:0 6px 20px rgba(31,35,48,.10),inset 0 1px 0 rgba(255,255,255,.55);';
      // ── 轨迹（Trajectory）视图：与「上下文」同款气泡玻璃 ──
      // 注意：它**不**跟「玻璃表面」总开关走。那个开关管的是工具卡/代码块等 8 类实底表面；
      // 轨迹是视图级表面，和上下文面板一样，只要主题引擎在就始终玻璃，否则用户关掉卡片玻璃后
      // 轨迹会退化成一大块实白板（2026-11-18 用户实测反馈）。
      // 宿主轨迹视图整块铺 var(--dsw-alias-bg-layer-*)≈90% 实白（外框/工具栏/绘图/表格/搜索各一层），
      // 在壁纸主题下就是一大块白板、与上下文页的磨砂玻璃割裂。这里把外框做成同款玻璃
      // （同 alpha / blur / 白 .6 描边 / 圆角 14 / 顶部高光 + 柔和投影），内部自带底色的表面一律透明，
      // 只留最外一层玻璃；模糊放在 ::before 上，避免元素本身成为内部 position:fixed 后代的包含块。
      // 用稳定锚点 [data-slot="conversation.view"] + 语义类后缀，不硬编码 css-modules hash。
      // 0.3.0-rc.1 起 conversation.view 是 list 槽，槽与 overlay 之间多了一层
      // <div data-plugin data-slot-item style="display:contents"> 包装，`>` 直接子选择器必失配
      // （轨迹页玻璃整块失效、退回白板）。改用后代选择器：overlay 属性全局唯一，不会误命中，
      // 且老版本没有包装层时同样成立。
      const TRAJ_SEL = '[data-slot="conversation.view"] [data-conversation-composer-overlay]';
      const TRAJ_ROOT = 'html:root ' + TRAJ_SEL;
      const TRAJ_INNER = ['[class*="_plot"]', '[class*="_split"]', '[class*="_table"]',
        '[class*="_historyLoadButton"]', '[class*="_search"]', '[class$="_root"]']
        .map((s) => TRAJ_ROOT + ' ' + s).join(',');
      css += TRAJ_ROOT + '{position:relative;isolation:isolate;background:transparent!important;'
        + 'border:1px solid rgba(255,255,255,.6)!important;border-radius:14px!important;' + sgShadow + '}'
        + TRAJ_ROOT + '::before{content:"";position:absolute;inset:0;z-index:-1;border-radius:14px;'
        + 'background:' + sgBg + ';' + sgFx + 'pointer-events:none;}'
        + TRAJ_INNER + '{background-color:transparent!important;}';
      // 深色主题：深色玻璃。选择器必须用不含 html:root 前缀的 TRAJ_SEL，
      // 否则会拼出 `html:root body[...] html:root [...]` 这种非法选择器导致整条规则失效。
      css += 'html:root body[data-ds-dark-theme] ' + TRAJ_SEL + '{'
        + 'border-color:rgba(255,255,255,.14)!important;'
        + 'box-shadow:0 6px 20px rgba(0,0,0,.4),inset 0 1px 0 rgba(255,255,255,.08)!important;}'
        + 'html:root body[data-ds-dark-theme] ' + TRAJ_SEL + '::before{'
        + 'background:rgba(40,42,52,' + sgAlpha + ')!important;}';
      // 「所有实底表面统一玻璃化」总开关（默认开）：工具卡/代码块/文件卡等宿主原本铺实色近白
      // rgb(249,250,251)，在壁纸玻璃主题里就是一块块突兀白砖、完全不透壁纸。这里统一改成与聊天气泡
      // 完全同款的玻璃（同 alpha / blur / 白 .6 描边 / 顶部高光 / 圆角 14），卡内表头/横幅/代码体透明，
      // 只留一层玻璃，壁纸透出来且文字可读。选择器全部走稳定属性或语义类后缀，不硬编码 css-modules hash。
      if (readBoolPref(PREF_KEYS.glassSurfaces, true)) {
        const SG_SURF = [
          '[data-changed-files]',
          '[data-slot="tool.call.toolview"] [class*="diffBody"]',
          '[class*="readBody"]',
          '[class*="ioCard"]',
          '[data-inspect]',
          '[data-code-wrap]',
          '[data-context-injection-body]',
          'img[class*="image" i]:not([class*="imageAlt" i])'
        ];
        // ⚠️ 玻璃效果必须跟随全局设置（用户 2026-11-22 明确）：这组表面只能用全局气泡玻璃 sgBg/sgAlpha，
        //    禁止在这里单独改不透明度。只允许改**文字效果**：卡内次级灰 label-tertiary(rgb(129,133,140))
        //    在 30% 玻璃+花壁纸上偏淡，就地抬到更深的 label-secondary（仍属文字色，不动玻璃）。
        css += SG_SURF.map((s) => 'html:root ' + s).join(',')
          + '{background:' + sgBg + '!important;border:1px solid rgba(255,255,255,.6)!important;border-radius:14px!important;'
          + sgShadow + sgFx + '}';
        // 卡内 label-tertiary（文件路径 / diff 行号 / 「显示全部」等次级灰 rgb(129,133,140)）在 30% 玻璃+花壁纸上偏淡，
        // 就地抬到最深 label-primary（纯文字色，不动玻璃），保证看得清。
        css += SG_SURF.map((s) => 'html:root ' + s).join(',')
          + '{--dsw-alias-label-tertiary:var(--dsw-alias-label-primary);}';
        // 卡内实白表头 / 语言横幅 / 代码体一律透明，保证整张卡是同一块玻璃
        css += SG_SURF.map((s) => 'html:root ' + s + ' [class*="header"]').join(',') + ','
          + SG_SURF.map((s) => 'html:root ' + s + ' [class*="banner"]').join(',') + ','
          + SG_SURF.map((s) => 'html:root ' + s + ' pre[class*="plain" i]').join(',')
          + '{background:transparent!important;}';
        // 深色主题：深色半透明玻璃 + 弱高光，同样透出壁纸
        css += SG_SURF.map((s) => 'html:root body[data-ds-dark-theme] ' + s).join(',')
          + '{background:rgba(40,42,52,' + sgAlpha + ')!important;border-color:rgba(255,255,255,.12)!important;'
          + 'box-shadow:0 6px 20px rgba(0,0,0,.4),inset 0 1px 0 rgba(255,255,255,.08)!important;}';
      }
        // （思考展开表头原来的「气泡同款玻璃」已删除：统一由上方 applyThemeBackgroundNow 里那条
        //   透明化规则接管，用户要的就是去掉白色气泡，不再铺任何衬底。）
      // 页面级顶栏用 ::before 画实心底（插件页/统计页等），清成透明
      css += 'html:root [class*="pageBar"]::before{background-color:transparent!important;}';
      // 输入框内部滚动区/工具行自带不透明底色（纸质质感下尤其明显），
      // 会与 0.3 透明的卡片外壳割裂 → 一并透明，让整张卡片是同一块玻璃。
      css += 'html:root [data-slot="conversation.composer"] [class*="_scroll"],html:root [data-slot="conversation.composer"] [class*="_row"],html:root [data-slot="conversation.composer"] [contenteditable="true"]{background-color:transparent!important;}';
      // 侧栏与主区都透出同一张壁纸时容易「融为一体」，补一条分割线。
      // 关键修复（用户 2026-11-22「这条线在当前主题下看不清」）：旧规则把线画在 **0 尺寸**的
      // [data-slot="sidebar"] 占位层上、且用固定 rgba(0,0,0,.14)/rgba(255,255,255,.14)——既没落到真正
      // 可见的 [class*="sidebarCol"]（宿主 pI_x6G_sidebarCol 的 1px border-right 才是用户看到的那条线），
      // 颜色也不随壁纸明暗翻转，压在暗/花壁纸上就发灰看不见。改为画在 sidebarCol 上，线色走对比度守卫
      // 算出的 --cx-side-line（深卡=浅墨、浅卡=深墨，由 applySidebarColEdge 按壁纸局部极性写入，与文字同一套守卫）；
      // 守卫未运行时回落到「随主题成对翻转的 label 强墨」，保证无壁纸/实底各种主题下都清晰可见。
      // 【修复 2026-12-11】收起态（[data-sidebar-collapsed] 挂在宿主 frame 上）侧栏整条滑出只剩展开按钮，
      // 此时不该再给 sidebarCol 画这条边（否则收起后窗口最左边缘仍残留一条亮线）。用 :not(:has()) 门控，
      // 展开/正常态照旧绘制，收起态整条规则不生效。
      if (readBoolPref(PREF_KEYS.sidebarEdgeGuard, true)) {
        css += 'html:root:not(:has([data-sidebar-collapsed])) [class*="sidebarCol"]{border-right:1px solid var(--cx-side-line,color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 26%,transparent))!important;}';
      }
      // 输入框底部那张「渐隐到实色」的坐垫：默认改成渐隐到半透明，壁纸不被截断。
      css += 'html:root [class*="composerSeat"]{background-image:none!important;}';
      // 「遮挡输入框下方」开启时，在输入框下方空隙铺一层与输入卡同材质的玻璃（fx=none 时也由本层负责）
      css += themeMaskCss(readThemeFx());
      // 输入框光标跟随正文色（玻璃卡片上更醒目），背景层也带一份，保证 fx=none 时也生效
      css += THEME_CARET_CSS;
      // 侧栏底部淡出遮罩官方渐变到实色 #f9fafb → 头像上方一条白带；随壁纸改半透明淡出
      css += 'html:root [data-slot="sidebar"] [class$="_fade"]{background-image:none!important;}';
      // 发行版套餐底色：浅/深两份规则，body[data-ds-dark-theme] 切换零 JS（dark 规则特异性更高）
      if (distroHit) {
        css += `html:root #${THEME_BG_LAYER_ID}{background:${distroHit.bg.light}!important;}`
          + `html:root body[data-ds-dark-theme] #${THEME_BG_LAYER_ID}{background:${distroHit.bg.dark}!important;}`;
      }
      // fx=clear（通透材质）时玻璃化由本层管（可见度调和 + 轻模糊）；fx 开启时 fx 层的玻璃已覆盖
      if (readThemeFx() === 'clear') {
        const mix = 30; // 面板玻璃不透明度固定，与「可见度」解耦（可见度只调壁纸浓淡）
        css += `${THEME_FX_SURFACES}{background-color:color-mix(in srgb,var(--dsw-alias-bg-base,#16161a) ${mix}%,transparent)!important;}`;
        // 容器（侧栏/输入卡）模糊改由 ::before 承担，避免破坏内部 fixed 弹层定位；弹窗类叶子层直接加
        css += themeContainerGlassCss('blur(10px)', 'blur(10px)');
        css += `${THEME_FX_POPUP}{backdrop-filter:blur(10px)!important;-webkit-backdrop-filter:blur(10px)!important;}`;
        // 插件自有表面（胶囊/自绘浮层）同样铺玻璃，避免只在宿主表面有玻璃、插件面还是实底
        css += `${THEME_PLUGIN_GLASS_SELS}{background-color:color-mix(in srgb,var(--dsw-alias-bg-base,#16161a) ${mix}%,transparent)!important;backdrop-filter:blur(10px)!important;-webkit-backdrop-filter:blur(10px)!important;}`;
        // fx=clear 时也不再给思考表头补背景模糊：用户要求彻底去掉气泡/衬底（见上方统一透明化那条）
      }
      // ── 三方插件通用自动适配 ──────────────────────────────────────────────
      // 绝大多数三方插件（webseek / annotate / config-manager / composer-tray / railist /
      // rail-zero …）的界面底色都派生自宿主这几个「表面 token」（bg-layer-1/2、bg-overlay），
      // 它们自己并不硬编码颜色。把宿主表面 token 统一改成「主题底色 + 高透明度」的玻璃色，
      // 任何基于这些 token 画背景的插件就会自动跟着壁纸透出来，无需逐个插件单独适配；
      // 只改表面色 token、不碰文字/图标/边框 token，保证文字对比度不受影响。
      // 透明度分深浅：浅色 底84%/卡片90%/浮层94%（保可读）；深色 底50%/卡片58%/浮层78%（更透玻璃）。
      // 关键增强：把 bg-base 本身也换成半透明玻璃——很多插件（如 dsh-annotate 的 .dsa-col）
      // 直接拿 bg-base 当面板底色，只改 layer-1/2/overlay 救不到它们；改 bg-base 才能一次性
      // 把所有「用宿主底色画整块面板」的插件带成玻璃。底色一律用当前主题的不透明原值 baseOpaque
      // 派生（不用 var(bg-base)，否则会自引用、且深浅切换会串色）。
      // 深色主题：玻璃更透（用户反馈 84% 在深色壁纸上像多盖一层黑，而侧栏仅 ~25%）；
      // 浅色主题维持高不透明，保证深色字在亮壁纸上的对比度。浅色选择器加 :not([data-ds-dark-theme])
      // 避免深浅切换瞬间用错底色闪白；切换由 bgVeilObserver 重跑本函数按当前主题重算。
      const _fxNow = readThemeFx();
      const _dkNow = document.body.hasAttribute('data-ds-dark-theme');
      if (_fxNow === 'solid') {
        // 「默认实底」：把表面 token 全部锁回宿主不透明原值 baseOpaque，撤掉所有玻璃模糊/半透明。
        // 注意：真实侧栏/主区表面是走 token（--dsw-alias-bg-base / --dsw-specific-sidebar-fill 等）
        // 派生的，宿主 [data-slot="sidebar"] 只是 0 尺寸占位 → 必须改 token 才能真正变实底。
        const _tokSelS = _dkNow ? 'html:root body[data-ds-dark-theme]' : 'html:root body:not([data-ds-dark-theme])';
        css += _tokSelS + '{'
          + `--dsw-alias-bg-base:${baseOpaque}!important;`
          + `--dsw-alias-bg-layer-1:${baseOpaque}!important;`
          + `--dsw-alias-bg-layer-2:${baseOpaque}!important;`
          + `--dsw-alias-bg-overlay:${baseOpaque}!important;`
          + `--dsw-specific-sidebar-fill:${baseOpaque}!important;}`;
        css += `${THEME_FX_SURFACES}{background-color:${baseOpaque}!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;}`
          + `${THEME_PLUGIN_GLASS_SELS}{background-color:${baseOpaque}!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;}`
          + `${THEME_FX_POPUP}{backdrop-filter:none!important;-webkit-backdrop-filter:none!important;}`;
        // 宿主真实侧栏是 CSS Modules 哈希类（如 hHd-Xa_root），自身底色带 ~24% alpha、不跟 token 走，
        // 只锁 token 仍会透出壁纸 → 按本文件既有惯例用语义段 [class*="sidebarCol"] 直接铺不透明底。
        css += `html:root [class*="sidebarCol"]{background-color:${baseOpaque}!important;}`
          + `html:root .${NS}-tabbar,html:root .${NS}-tabbar-host{background-color:${baseOpaque}!important;}`;
      } else {
      const _dk = _dkNow;
      const _baseA = _dk ? 50 : 84;
      const _layerA = _dk ? 58 : 90;
      const _overlayA = _dk ? 78 : 94;
      const _tokSel = _dk ? 'html:root body[data-ds-dark-theme]' : 'html:root body:not([data-ds-dark-theme])';
      css += _tokSel + '{'
        + `--dsw-alias-bg-base:color-mix(in srgb,${baseOpaque} ${_baseA}%,transparent)!important;`
        + `--dsw-alias-bg-layer-1:color-mix(in srgb,${baseOpaque} ${_layerA}%,transparent)!important;`
        + `--dsw-alias-bg-layer-2:color-mix(in srgb,${baseOpaque} ${_layerA}%,transparent)!important;`
        + `--dsw-alias-bg-overlay:color-mix(in srgb,${baseOpaque} ${_overlayA}%,transparent)!important;`
        + '--dsw-specific-sidebar-fill:transparent!important;}';
        // 宿主侧栏滚动区底部有一条 24px 的渐隐（linear-gradient → sidebar-fill）。玻璃模式下
        // sidebar-fill 被我们改成 transparent，它却在某些宿主版本里仍取到不透明底色，结果在
        // 头像正上方留一条浅灰色横条。玻璃模式不需要它，直接去掉；实底模式保留（与实底同色）。
        css += 'html:root [class*="scrollFade"]{background:none!important;}';
      }
      // ── 三方浮层可读性守卫 ────────────────────────────────────────────────
      // 能力面板的输入区弹层（.skp-composer-pop）自挂 role="dialog"：一方面会被 THEME_FX_SURFACES 的
      // 30% 玻璃底覆盖（30% × bg-base 50% ≈ 15% 不透明），另一方面它的正文色是 label-dimmed
      // （深色主题 #43454a 暗灰）——半透明深底 + 暗灰小字压在亮壁纸上几乎不可读。
      // 这里给它铺一版与原生菜单同源的实色玻璃底、并把正文提升到 label-secondary，兼顾壁纸观感与小字清晰。
      css += 'html:root [role="dialog"].skp-composer-pop{'
        + 'background:var(--dsw-specific-menu,rgba(40,42,48,.72))!important;'
        + 'backdrop-filter:blur(18px) saturate(1.3)!important;'
        + '-webkit-backdrop-filter:blur(18px) saturate(1.3)!important;'
        + 'border-color:var(--dsw-alias-border-l1,rgba(127,127,127,.16))!important;'
        + 'box-shadow:var(--dsw-elevation-prominent,0 10px 32px rgba(0,0,0,.28))!important;}'
        + 'html:root [role="dialog"].skp-composer-pop .skp-composer-empty,'
        + 'html:root [role="dialog"].skp-composer-pop .skp-composer-empty code,'
        + 'html:root [role="dialog"].skp-composer-pop .skp-composer-search::placeholder{'
        + 'color:var(--dsw-alias-label-secondary,#cfd3d6)!important;}';
      // ── 能力面板（能力中心 → 能力面板）大弹框 ─────────────────────────────
      // 它的根 section.skp-panel 底色派生自 --skp-surface = --dsw-alias-bg-layer-1，而这个 token
      // 在该插件 portal 的主题上下文里解析成近透明（浅色主题实测 #fff 6%）→ 整个页面的壁纸/hero
      // 文字从面板底下透出来，正文糊成一片。给它铺与原生菜单/输入弹层同源的玻璃底（--dsw-specific-menu，
      // 自带主题自适配），并加背景模糊，兼顾壁纸观感与正文可读。内层 .skp-modal 同理（同 --skp-surface）。
      // ⑤⑥ 修复：backdrop-filter 若加在 .skp-popover/.skp-panel/.skp-modal 元素本身，会让它成为内部
      // position:fixed 后代的包含块——MCP「添加服务器」弹框的 fixed 遮罩被收进面板、stdio 传输下拉
      // .skp-dd-pop 被 .skp-modal{overflow:auto} 裁掉 → 下拉点了没反应。按主题容器一贯写法，把玻璃模糊
      // 挪到 ::before 伪元素（元素本身只留 position/isolation），既保留玻璃观感又不制造包含块。
      css += 'html:root .skp-popover,html:root section.skp-panel,html:root .skp-modal{'
        + 'background:transparent!important;'
        + 'backdrop-filter:none!important;-webkit-backdrop-filter:none!important;}'
        + 'html:root .skp-popover{isolation:isolate;}'
        + 'html:root section.skp-panel{position:relative;isolation:isolate;}'
        + 'html:root .skp-modal{position:relative;isolation:isolate;}'
        + 'html:root .skp-popover::before,html:root section.skp-panel::before,html:root .skp-modal::before{'
        + 'content:"";position:absolute;inset:0;z-index:-1;border-radius:inherit;'
        + 'background:var(--dsw-specific-menu,rgba(40,42,48,.72));'
        + 'backdrop-filter:blur(20px) saturate(1.3);-webkit-backdrop-filter:blur(20px) saturate(1.3);'
        + 'pointer-events:none;}'
        // ① 滚动条：插件给 .skp-list/.skp-detail/.skp-modal/.skp-dd-pop 写死了 scrollbar-width:thin +
        // scrollbar-color，禁用了宿主统一的 ::-webkit-scrollbar 美化 → 变成常驻灰细条、不跟主题。
        // 只命中插件自身类，把这两项交还 auto，让宿主 pretty 滚动条接管（默认隐藏、滚动浮现）。
        + 'html:root .skp-list,html:root .skp-detail,html:root .skp-modal,html:root .skp-dd-pop,html:root .skp-composer-body,html:root .skp-import-list{'
        + 'scrollbar-width:auto!important;scrollbar-color:auto!important;}'
        // ③ 间距压缩：只命中插件自身类，压扁列表行内边距/行距，省高度。
        + 'html:root .skp-panel .skp-row{gap:2px!important;padding:6px 12px!important;}'
        + 'html:root .skp-panel .skp-list{padding:6px!important;}'
        + 'html:root .skp-panel .skp-list li+li{margin-top:0!important;}';
      // ── 消息底部操作条对比度守卫：壁纸模式下 muted 灰(#81858c)叠在彩色壁纸上对比太低看不清 → 向 label-primary 提深/提亮 ──
      // 注意：span 必须排除 [role="tooltip"] 及其后代。宿主气泡结构为
      //   span[role="tooltip"](bg=--dsw-alias-tooltip-bg, color=--dsw-alias-tooltip-label) > span.label
      // 且整棵气泡就挂在 [class*="_actions"] 里；若笼统命中 span 会把气泡底/字一起染成 label-primary，
      // 变成深字压深底看不清。排除后气泡完全沿用宿主自己的 tooltip 两个 token，天然跟随任意明暗/自定义主题。
      css += 'html:root [data-slot="conversation.chat.node"] [class*="_actions"],'
        + 'html:root [data-slot="conversation.chat.node"] [class*="_actions"] button,'
        + 'html:root [data-slot="conversation.chat.node"] [class*="_actions"] [role="button"],'
        + 'html:root [data-slot="conversation.chat.node"] [class*="_actions"] span:not([role="tooltip"]):not([role="tooltip"] *){'
        + 'color:color-mix(in srgb,var(--dsw-alias-label-primary,#0f1115) 72%,transparent)!important;}'
        + 'html:root body[data-ds-dark-theme] [data-slot="conversation.chat.node"] [class*="_actions"],'
        + 'html:root body[data-ds-dark-theme] [data-slot="conversation.chat.node"] [class*="_actions"] button,'
        + 'html:root body[data-ds-dark-theme] [data-slot="conversation.chat.node"] [class*="_actions"] [role="button"],'
        + 'html:root body[data-ds-dark-theme] [data-slot="conversation.chat.node"] [class*="_actions"] span:not([role="tooltip"]):not([role="tooltip"] *){'
        + 'color:color-mix(in srgb,var(--dsw-alias-label-primary,#f9fafb) 82%,transparent)!important;}';
      // ── 侧栏本地对比度守卫（方案 D）：深/浅卡片切换 + 动态保底不透明度 + 兜底文字描边 ──
      // 选择器带 [data-cx-side] 一级属性，特异性高于上面的「>div 透明化」，确保底色能压回去。
      // 注意：这里不再给侧栏本体加 backdrop-filter（否则会让侧栏成为内部 fixed 弹层的包含块）——
      // 侧栏玻璃模糊统一由 themeContainerGlassCss 的 ::before 承担。
      css += 'html:root [data-slot="sidebar"][data-cx-side]>div:first-child{'
        + 'background-color:color-mix(in srgb,var(--cx-side-base,#0b0b0d) calc(var(--cx-side-alpha,0.2) * 100%),transparent)!important;}';
      css += 'html:root [data-slot="sidebar"][data-cx-side="dark"]>div:first-child{color-scheme:dark;'
        + 'text-shadow:0 1px 2px rgba(0,0,0,.5),0 0 1px rgba(0,0,0,.45);}';
      css += 'html:root [data-slot="sidebar"][data-cx-side="light"]>div:first-child{'
        + 'text-shadow:none;}';
      // 「工作区」类分区小标题：深卡用高亮浅字、浅卡用纯黑、都去发光，解决小字发灰看不清
      css += 'html:root [data-slot="sidebar"][data-cx-side="light"] [class*="_sectionLabel"]{'
        + 'color:#0a0a0b!important;text-shadow:none!important;opacity:1!important;}';
      css += 'html:root [data-slot="sidebar"][data-cx-side="dark"] [class*="_sectionLabel"]{'
        + 'color:rgba(245,243,239,.92)!important;text-shadow:none!important;opacity:1!important;}';
      // 底部「展开其余 N 个会话」按钮：小字+浅灰太虚，浅卡压深、深卡提亮并加一点字重
      css += 'html:root [data-slot="sidebar"][data-cx-side="light"] [class*="sessionOverflowButton"]{'
        + 'color:#2f343a!important;font-weight:500!important;text-shadow:none!important;}';
      css += 'html:root [data-slot="sidebar"][data-cx-side="dark"] [class*="sessionOverflowButton"]{'
        + 'color:rgba(245,243,239,.9)!important;font-weight:500!important;text-shadow:none!important;}';
      // 深色侧栏里新会话/入口按钮原本铺 30% 白玻璃 → 压在深底上会成灰块、浅字发糊，改淡白
      css += 'html:root [data-slot="sidebar"][data-cx-side="dark"] button[class*="newSession"],'
        + 'html:root [data-slot="sidebar"][data-cx-side="dark"] button[class*="entry"]{'
        + 'background-color:color-mix(in srgb,#fff 12%,transparent)!important;}';
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = THEME_BG_STYLE_ID;
        document.head.append(styleEl);
      }
      if (styleEl.textContent !== css) styleEl.textContent = css;
      ensureSidebarContrastResize();
      try { applySidebarContrast(); } catch (e) { /* ignore */ }
      try { applyRightbarContrast(); } catch (e) { /* ignore */ }
      try { applyPluginPanelContrast(); } catch (e) { /* ignore */ }
      try { ensureRightbarContrastObserver(); } catch (e) { /* ignore */ }
      try { ensureComposerDockTracking(); } catch (e) { /* ignore */ }
      try { ensureAnalysisPanelObserver(); } catch (e) { /* ignore */ }
      try { scheduleAnalysisPanels(); } catch (e) { /* ignore */ }
    }
    function removeThemeBackground() {
      document.getElementById(THEME_BG_LAYER_ID)?.remove();
      document.getElementById(THEME_BG_STYLE_ID)?.remove();
      document.getElementById(THEME_BG_VEIL_ID)?.remove();
      if (bgVeilObserver) { try { bgVeilObserver.disconnect(); } catch (e) { /* 忽略 */ } bgVeilObserver = null; }
      try { removeLiveDom(); } catch (e) { /* ignore */ }
      bgVeilContext = null;
      try { clearSidebarContrast(); } catch (e) { /* ignore */ }
      try { clearRightbarContrast(); } catch (e) { /* ignore */ }
      try { clearPluginPanelContrast(); } catch (e) { /* ignore */ }
      try { document.querySelectorAll(`.${ANALYSIS_PANEL_CLASS}`).forEach((n) => n.remove()); } catch (e) { /* ignore */ }
      try { scheduleAnalysisPanels(); } catch (e) { /* ignore */ }
    }

    /** 按当前 pref 应用/撤销主题色层：先撤旧层再叠新层；关闭或脏值时只撤不放。
     *  static 阶走 overrideTokens；accent 系 alias 走自持 !important 覆盖层（官方 accent
     *  层把它们写死在 body inline，普通 var() 覆盖会被压住，见 THEME_ALIAS_OVERRIDE_KEYS 注）。 */
    function applyThemeColorNow(changedKey) {
      const service = themeState.service;
      if (!service || typeof service.overrideTokens !== 'function') return;
      // 无 key（初始应用/外部调用）或主题相关 key 才重应用；无关 pref 写入跳过
      if (changedKey && changedKey !== PREF_KEYS.themeEnabled && changedKey !== PREF_KEYS.themeColor
        && changedKey !== PREF_KEYS.themeColorEnabled) return;
      if (!readBoolPref(PREF_KEYS.themeColorEnabled, true)) {
        if (themeState.disposer) {
          try { themeState.disposer(); } catch { /* no-op */ }
          themeState.disposer = null;
        }
        applyThemeOverrideStyle(null);
        return;
      }
      if (themeState.disposer) {
        try { themeState.disposer(); } catch { /* 官方层已不在时 no-op */ }
        themeState.disposer = null;
      }
      const tokens = themeTokensFor(readPref(PREF_KEYS.themeColor, 'violet'));
      if (!tokens) { applyThemeOverrideStyle(null); return; }
      try {
        themeState.disposer = service.overrideTokens(THEME_SOURCE, tokens);
      } catch (e) {
        console.warn(LOG, 'theme override failed:', e?.message ?? e);
      }
      // alias 的 !important 覆盖层与 overrideTokens 并行：开→写，关→remove
      applyThemeOverrideStyle(themeOverrideCss(tokens));
    }

    /* ===== 我的消息用主题色背景（独立开关，默认开） =====
     * 我发出的消息气泡（data-message-bubble）底色换成主题主色；文字用官方
     * 「主色上文字」token —— 浅色模式白字压深色、深色模式深字压浅色，两边都清晰，
     * 与宿主主按钮同款配色，不另造对比度算法。开关与主题色总开关解耦，可单独关掉。 */
    const THEME_BUBBLE_STYLE_ID = `${NS}-theme-bubble`;
    function themeBubbleCss() {
      return '[data-message-bubble]{background:var(--dsw-alias-button-primary-fill)!important;'
        + 'color:var(--dsw-alias-label-primary-foreground)!important;}'
        // 气泡里若有「引用回复」块（markdown blockquote，颜色默认取 business-primary=主题色，
        // 与气泡底色同色会看不见），统一改成气泡前景色 + 下划线，做成超链接那种可辨识的样子。
        // 稳定钩子：QuotePreview 根恒带 data-quote-preview，引用原文 span 恒带 data-quote-preview-text，
        // 不依赖会随构建变形的 _quote_ / _source_ 类名（0.3.0-rc.1 起类名格式已变），旧类名保留兜底。
        + '[data-message-bubble] [data-quote-preview],[data-message-bubble] [class*="_quote_"]{color:var(--dsw-alias-label-primary-foreground)!important;}'
        + '[data-message-bubble] [data-quote-preview] [data-quote-preview-text],[data-message-bubble] [class*="_quote_"] [class*="_source_"]{text-decoration:underline;text-underline-offset:2px;text-decoration-thickness:1px;}'
        // 「引用文件 chip」：发送后的消息里是宿主 <button data-ref-chip="file" class="_refChip_.. _fileMention_..">，
        // 文字色取 business-primary=主题色，落在同色气泡底上完全隐形。改成气泡前景色 + 下划线。
        // 用稳定钩子 data-ref-chip（不依赖会变的前端构建 hash 类名）同时兜底 _refChip_/_fileMention_。
        + '[data-message-bubble] [data-ref-chip],[data-message-bubble] [class*="refChip" i],[data-message-bubble] [class*="fileMention" i]{color:var(--dsw-alias-label-primary-foreground)!important;}'
        + '[data-message-bubble] [data-ref-chip],[data-message-bubble] [class*="refChip" i]{text-decoration:underline;text-underline-offset:2px;text-decoration-thickness:1px;}';
    }
    function applyThemeBubbleStyle(css) {
      let el = document.getElementById(THEME_BUBBLE_STYLE_ID);
      if (!css) { if (el) el.remove(); return; }
      if (!el) {
        el = document.createElement('style');
        el.id = THEME_BUBBLE_STYLE_ID;
        document.head.append(el);
      }
      if (el.textContent !== css) el.textContent = css;
    }
    function applyThemeBubbleNow(changedKey) {
      if (changedKey && changedKey !== PREF_KEYS.themeEnabled && changedKey !== PREF_KEYS.themeBubbleBg) return;
      applyThemeBubbleStyle(readBoolPref(PREF_KEYS.themeBubbleBg, true) ? themeBubbleCss() : null);
    }

    /* ===== 微信式消息头像（方案B：圆形头像 + 双方气泡 + 小尾巴） =====
     * 给我发出的消息和助手正文各挂一个圆形头像（我在右、鲸鱼在左）。
     * 只给「可见且非空」的助手 markdown 打标记，避免空块/工具块冒头像；
     * 用 MutationObserver 跟随流式新消息补标记。头像走 CSS 伪元素，可自定义。 */
    const WECHAT_AVATAR_STYLE_ID = `${NS}-wechat-avatar`;
    const WECHAT_MD_CLS = `${NS}-md-bubble`;
    const WECHAT_USER_CLS = `${NS}-user-bubble`;
    const WECHAT_USER_STACK_CLS = `${NS}-user-stack`;
    // 官方鲸鱼 logo（去 class、填深色）→ base64 data URI，作默认对方头像
    const WHALE_SVG_DATAURI = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIzNCIgaGVpZ2h0PSIyNS4wMTU1NDQwNDE0NTA3NzciIHZpZXdCb3g9IjAgMCAyMy4xNiAxNy4wNCIgZmlsbD0ibm9uZSIgYXJpYS1oaWRkZW49InRydWUiPjxwYXRoIGQ9Ik0yMi45MTY4IDEuNDMwMThDMjIuNjcxMyAxLjMxMDE4IDIyLjU2NTggMS41MzkxOCAyMi40MjIzIDEuNjU1MTlDMjIuMzczMyAxLjY5MjY5IDIyLjMzMTggMS43NDE2OSAyMi4yOTAzIDEuNzg2NjlDMjEuOTMxNyAyLjE2OTcgMjEuNTEyNyAyLjQyMTIxIDIwLjk2NTcgMi4zOTEyMUMyMC4xNjU3IDIuMzQ2MjEgMTkuNDgyNyAyLjU5NzcxIDE4Ljg3ODcgMy4yMDk3M0MxOC43NTAyIDIuNDU1MjEgMTguMzIzNiAyLjAwNDcgMTcuNjc0NiAxLjcxNTY5QzE3LjMzNTEgMS41NjU2OCAxNi45OTE2IDEuNDE1MTggMTYuNzUzNiAxLjA4ODY3QzE2LjU4NzYgMC44NTYxNjMgMTYuNTQyMSAwLjU5NzE1NSAxNi40NTkxIDAuMzQxNjQ3QzE2LjQwNjEgMC4xODc2NDMgMTYuMzUzNiAwLjAzMDEzODIgMTYuMTc2MSAwLjAwMzYzNzM5QzE1Ljk4MzYgLTAuMDI2MzYzNSAxNS45MDgxIDAuMTM1MTQxIDE1LjgzMjYgMC4yNzAxNDVDMTUuNTMwNiAwLjgyMjE2MiAxNS40MTM2IDEuNDMwMTggMTUuNDI1MSAyLjA0NjJDMTUuNDUxNiAzLjQzMTc0IDE2LjAzNjYgNC41MzUyNyAxNy4xOTkxIDUuMzIwM0MxNy4zMzExIDUuNDEwMyAxNy4zNjUxIDUuNTAwMyAxNy4zMjM2IDUuNjMxODFDMTcuMjQ0MSA1LjkwMjMxIDE3LjE1MDEgNi4xNjQ4MiAxNy4wNjcxIDYuNDM1MzNDMTcuMDE0MSA2LjYwNzg0IDE2LjkzNTEgNi42NDU4NCAxNi43NTAxIDYuNTcwMzNDMTYuMTEyMSA2LjMwMzgzIDE1LjU2MTEgNS45MDkzMSAxNS4wNzQgNS40MzI4QzE0LjI0NzUgNC42MzMyOCAxMy41IDMuNzUwNzUgMTIuNTY4IDMuMDU5NzNDMTIuMzQ5IDIuODk4MjIgMTIuMTMgMi43NDgyMiAxMS45MDM0IDIuNjA1MjJDMTAuOTUyNCAxLjY4MTY5IDEyLjAyOCAwLjkyMzE2NSAxMi4yNzcgMC44MzMxNjJDMTIuNTM3NSAwLjczOTE1OSAxMi4zNjc1IDAuNDE2MTUgMTEuNTI1OSAwLjQyMDE1QzEwLjY4NDQgMC40MjM2NSA5LjkxNDM5IDAuNzA1NjU4IDguOTMyODYgMS4wODExN0M4Ljc4OTM1IDEuMTM3NjcgOC42MzgzNSAxLjE3ODY3IDguNDgzODQgMS4yMTI2N0M3LjU5MzMyIDEuMDQzNjcgNi42NjgyOSAxLjAwNjE3IDUuNzAyMjYgMS4xMTUxN0MzLjg4MzIxIDEuMzE3NjggMi40MzAxNiAyLjE3NzcgMS4zNjIxMyAzLjY0NTc1QzAuMDc5MDkyOCA1LjQxMDMgLTAuMjIyOTE2IDcuNDE1MzYgMC4xNDY1OTUgOS41MDY0MkMwLjUzNTEwNiAxMS43MTA1IDEuNjYwMTQgMTMuNTM1IDMuMzg4NjkgMTQuOTYxNkM1LjE4MTI1IDE2LjQ0MDYgNy4yNDU4MSAxNy4xNjU3IDkuNjAxMzggMTcuMDI2NkMxMS4wMzE5IDE2Ljk0NDEgMTIuNjI0NSAxNi43NTI2IDE0LjQyMSAxNS4yMzIxQzE0Ljg3NCAxNS40NTc2IDE1LjM0OTYgMTUuNTQ3NiAxNi4xMzgxIDE1LjYxNTFDMTYuNzQ1NiAxNS42NzE2IDE3LjMzMDYgMTUuNTg1MSAxNy43ODM2IDE1LjQ5MTFDMTguNDkzMSAxNS4zNDExIDE4LjQ0NDEgMTQuNjg0MSAxOC4xODc2IDE0LjU2MzZDMTYuMTA4MSAxMy41OTUgMTYuNTY0NiAxMy45ODkxIDE2LjE0OTYgMTMuNjdDMTcuMjA2MSAxMi40MiAxOC44MjAyIDEwLjE5NzkgMTkuMzE4MiA3LjE3MjM1QzE5LjM2NzIgNi44MzgzNCAxOS40Mjk3IDYuMzY3ODMgMTkuNDIyMiA2LjA5NzMyQzE5LjQxODIgNS45MzIzMSAxOS40NTYyIDUuODY4MzEgMTkuNjQ0NyA1Ljg0OTMxQzIwLjE2NTcgNS43ODkzMSAyMC42NzEyIDUuNjQ2ODEgMjEuMTM1NyA1LjM5MTNDMjIuNDgzMyA0LjY1NTI4IDIzLjAyNjggMy40NDYyNCAyMy4xNTQ4IDEuOTk3MkMyMy4xNzM4IDEuNzc1NjkgMjMuMTUwOCAxLjU0NjY4IDIyLjkxNjggMS40MzAxOFpNMTEuMTc0OSAxNC40NzM2QzkuMTU5MzYgMTIuODg5IDguMTgxODQgMTIuMzY3NSA3Ljc3ODMyIDEyLjM5QzcuNDAwODEgMTIuNDEyNSA3LjQ2ODgxIDEyLjg0NDUgNy41NTE4MiAxMy4xMjZDNy42Mzg4MiAxMy40MDQgNy43NTE4MiAxMy41OTU1IDcuOTEwMzMgMTMuODM5NkM4LjAxOTgzIDE0LjAwMTEgOC4wOTUzMyAxNC4yNDExIDcuODAwODMgMTQuNDIxNkM3LjE1MTgxIDE0LjgyMzEgNi4wMjMyNyAxNC4yODY2IDUuOTcwMjcgMTQuMjYwMUM0LjY1NjczIDEzLjQ4NjUgMy41NTg3IDEyLjQ2NTUgMi43ODQ2NyAxMS4wNjlDMi4wMzcxNSA5LjcyNDkzIDEuNjAzMTQgOC4yODI4OSAxLjUzMTY0IDYuNzQzODRDMS41MTI2NCA2LjM3MjMzIDEuNjIyMTQgNi4yNDA4MiAxLjk5MjE1IDYuMTczMzJDMi40NzkxNiA2LjA4MzMyIDIuOTgxMTggNi4wNjQzMiAzLjQ2NzY5IDYuMTM1ODJDNS41MjQ3NiA2LjQzNjMzIDcuMjc1ODEgNy4zNTU4NiA4Ljc0Mzg1IDguODEyOUM5LjU4MTg4IDkuNjQyNDMgMTAuMjE1OSAxMC42MzQgMTAuODY4OSAxMS42MDI1QzExLjU2MzQgMTIuNjMxIDEyLjMxMDUgMTMuNjExIDEzLjI2MiAxNC40MTQ2QzEzLjU5OCAxNC42OTYxIDEzLjg2NiAxNC45MTAxIDE0LjEyMjUgMTUuMDY4MUMxMy4zNDkgMTUuMTU0NiAxMi4wNTggMTUuMTczMSAxMS4xNzQ5IDE0LjQ3NDZMMTEuMTc0OSAxNC40NzM2Wk0xMi4xNDEgOC4yNTk4OEMxMi4xNDEgOC4wOTQ4OCAxMi4yNzMgNy45NjMzOCAxMi40MzkgNy45NjMzOEMxMi40NzY1IDcuOTYzMzggMTIuNTEwNSA3Ljk3MDg4IDEyLjU0MSA3Ljk4MTg4QzEyLjU4MjUgNy45OTY4OCAxMi42MjA1IDguMDE5MzggMTIuNjUwNSA4LjA1MzM4QzEyLjcwMzUgOC4xMDU4OCAxMi43MzM1IDguMTgwODggMTIuNzMzNSA4LjI1OTg4QzEyLjczMzUgOC40MjQ4OSAxMi42MDE1IDguNTU2MzkgMTIuNDM1NSA4LjU1NjM5QzEyLjI2OTUgOC41NTYzOSAxMi4xNDEgOC40MjQ4OSAxMi4xNDEgOC4yNTk4OFpNMTUuMTQxNSA5Ljc5ODkzQzE0Ljk0OSA5Ljg3NzkzIDE0Ljc1NjUgOS45NDU0NCAxNC41NzE1IDkuOTUyOTRDMTQuMjg0NSA5Ljk2Nzk0IDEzLjk3MTUgOS44NTE0MyAxMy44MDE1IDkuNzA4OTNDMTMuNTM3NSA5LjQ4NzQyIDEzLjM0ODUgOS4zNjM0MiAxMy4yNjk1IDguOTc2OTFDMTMuMjM1NSA4LjgxMTkgMTMuMjU0NSA4LjU1NjM5IDEzLjI4NDUgOC40MDk4OUMxMy4zNTI1IDguMDk0MzggMTMuMjc3IDcuODkxODcgMTMuMDU0NSA3LjcwNzg3QzEyLjg3MzUgNy41NTc4NiAxMi42NDMgNy41MTYzNiAxMi4zOSA3LjUxNjM2QzEyLjI5NTUgNy41MTYzNiAxMi4yMDkgNy40NzQ4NiAxMi4xNDQ1IDcuNDQxMzZDMTIuMDM5IDcuMzg4ODYgMTEuOTUxOSA3LjI1NzM1IDEyLjAzNSA3LjA5NTg1QzEyLjA2MTUgNy4wNDMzNSAxMi4xOSA2LjkxNTg0IDEyLjIyIDYuODkzMzRDMTIuNTYzNSA2LjY5Nzg0IDEyLjk1OTUgNi43NjE4NCAxMy4zMjYgNi45MDgzNEMxMy42NjU1IDcuMDQ3MzUgMTMuOTIyNSA3LjMwMjM2IDE0LjI5MiA3LjY2Mjg3QzE0LjY2OTUgOC4wOTgzOCAxNC43Mzc1IDguMjE4MzggMTQuOTUyNSA4LjU0NTM5QzE1LjEyMjUgOC44MDA5IDE1LjI3NyA5LjA2MzQxIDE1LjM4MzEgOS4zNjM5MkMxNS40NDcxIDkuNTUxNDIgMTUuMzY0MSA5LjcwNDkzIDE1LjE0MTUgOS43OTg5M1oiIGZpbGw9IiMxMTEzMTgiPjwvcGF0aD48L3N2Zz4=';
    function accountAvatarSrc() {
      try {
        const img = document.querySelector('img[src*="/user-avatar/"]');
        return (img && img.src) || '';
      } catch { return ''; }
    }
    function wechatAvatarCss(meSrc, peerSrc) {
      const me = meSrc ? 'url("' + meSrc + '")' : 'none';
      const peer = 'url("' + (peerSrc || WHALE_SVG_DATAURI) + '")';
      // 玻璃气泡的透明度(0-100%)与模糊(px)可从设置调节；默认即目前效果（52% / 18px）。
      const aRaw = Number(readPref(PREF_KEYS.avatarBubbleAlpha, 52));
      const alpha = Math.max(0, Math.min(100, isFinite(aRaw) ? aRaw : 52)) / 100;
      const bRaw = Number(readPref(PREF_KEYS.avatarBubbleBlur, 18));
      const blur = Math.max(0, Math.min(60, isFinite(bRaw) ? bRaw : 18));
      const tailA = Math.min(1, alpha + 0.1);
      // 我方（右侧）气泡也做玻璃质感：主题色半透明 + 背景模糊。透明度沿用同一滑杆，
      // 但保底更实一点（+20，60~95%），确保白字在浅背景上仍清晰可读。
      const themeBubbleOn = readBoolPref(PREF_KEYS.themeBubbleBg, true);
      const uaPct = Math.max(60, Math.min(95, Math.round(alpha * 100) + 20));
      // 左右气泡的玻璃质感各自独立开关（默认都开）；关闭后回落到实色气泡。
      const glassLeft = readBoolPref(PREF_KEYS.avatarGlassLeft, true);
      const glassRight = readBoolPref(PREF_KEYS.avatarGlassRight, false);
      // 助手气泡按开关在「玻璃」与「实色（宿主默认气泡色）」之间切换。
      const mdBg = glassLeft ? ('rgba(255,255,255,' + alpha + ')') : 'var(--dsw-specific-bubble,#f0f0f5)';
      const mdFx = glassLeft ? ('-webkit-backdrop-filter:blur(' + blur + 'px) saturate(160%);backdrop-filter:blur(' + blur + 'px) saturate(160%);') : '';
      const mdBorder = glassLeft ? 'border:1px solid rgba(255,255,255,.6);' : 'border:1px solid transparent;';
      const mdShadow = glassLeft ? 'box-shadow:0 6px 20px rgba(31,35,48,.10),inset 0 1px 0 rgba(255,255,255,.55);' : '';
      const mdTail = glassLeft ? ('rgba(255,255,255,' + tailA + ')') : 'var(--dsw-specific-bubble,#f0f0f5)';
      // ⚠️ 玻璃效果必须跟随全局设置（用户 2026-11-22 明确）：提问卡/回显卡的背景就用全局气泡玻璃 mdBg，
      //    不在这里单独抬高不透明度；可读性只靠**文字色**处理（见下方规则）。
      // 头像放在「消息列内部」的 46px 侧槽里（我方右侧、助手左侧），
      // 不越出滚动容器，避免窄窗口被裁切；头像 30px，留 16px 间隙不压气泡。
      return ''
        // 统一给「消息列」左右各留 46px 侧槽：所有内容行（正文气泡、工具行、文件卡、系统提示、回显卡…）
        // 都收进同一条内侧轨道，头像画在侧槽里。这样任何一块都不会再「单独伸到最左/最右」。
        // 【修复 2026-12-11】原用宿主 CSS Modules 砍出来的旧哈希 `.EvIC1a_column`，该哈希在当前宿主
        // 版本已失效（实测正文列是 `tnXGgG_column` 并带稳定空属性 `data-chat-flow`）→ 分组内距永远没生效，
        // 气泡贴到列边、头像（right:-46px 伪元素）被 overflow:clip 裁掉 = 「两侧气泡被遮挡」。
        // 改用稳定 data 属性 `[data-chat-flow]`（宿主正文列的 data 标记，不吃哈希变化）。
        + '[data-chat-flow]{box-sizing:border-box;padding-left:46px;padding-right:46px;}'
        // 只把「presented 文件卡」这类会占满整列的非气泡块收进气泡最大宽度；工具行/思考块等保持原宽。
        // 用后缀选择器避开哈希前缀。
        + '[data-chat-flow] [class$="_presented"]{max-width:var(--dsh-cockpit-bubble-max,78%);box-sizing:border-box;min-width:0;}'
        // 「呈现文件卡」(presented 文件卡) 也跟随气泡主题做成玻璃质感：宿主默认是实色近白 rgb(250,250,250)，
        // 摆在玻璃气泡旁很突兀。用稳定 data 属性定位（不受 CSS Module 哈希变化影响），套用助手气泡同款玻璃背景/模糊/描边/高光。
        + (glassLeft ? (
          '[data-presented-files-row] [data-presented-file]{'
          + 'background:' + mdBg + ';'
          + mdFx
          + 'border:1px solid rgba(255,255,255,.6);'
          + mdShadow
          + 'border-radius:14px;}'
          // 文件图标底座在玻璃上略微收淡，避免一块死白
          + '[data-presented-files-row] [data-presented-file] [class*="fileIcon"]{background:rgba(255,255,255,.35);border-color:rgba(255,255,255,.5);}'
          // 深色主题：深色半透明玻璃 + 弱高光，透出身后的壁纸
          + 'body[data-ds-dark-theme] [data-presented-files-row] [data-presented-file]{background:rgba(40,42,52,' + alpha + ');border-color:rgba(255,255,255,.12);'
          + 'box-shadow:0 6px 20px rgba(0,0,0,.4),inset 0 1px 0 rgba(255,255,255,.08);}'
          + 'body[data-ds-dark-theme] [data-presented-files-row] [data-presented-file] [class*="fileIcon"]{background:rgba(255,255,255,.06);border-color:rgba(255,255,255,.1);}'
        ) : '')
        + '.' + WECHAT_USER_STACK_CLS + '{margin-right:0;max-width:var(--dsh-cockpit-bubble-max,78%);display:flex;flex-direction:column;align-items:flex-end;min-width:0;}'
        + '.' + WECHAT_USER_STACK_CLS + ' img{max-width:100%;height:auto;display:block;}'
        // width:fit-content：气泡按内容收缩，短消息不留右侧大空白（与助手气泡同款策略）。
        // 注意保留 max-width 上限；flex 列里 fit-content 收缩正常，不会塌成 min-content（正文是块级 markdown 流）。
        + '.' + WECHAT_USER_CLS + '{position:relative;box-sizing:border-box;width:fit-content;max-width:var(--dsh-cockpit-bubble-max,78%);overflow-wrap:anywhere;word-break:break-word;}'
        // 「引用预览 chip」（宿主 _quote_，data-quote-preview）自带 max-width:min(80%, 300px)，
        // 其中 80% 是百分比。百分比 max-width 在 width:fit-content 的内在尺寸(intrinsic)计算里会被当作
        // “无约束”参与 max-content，于是引用 chip 的 max-content 被撑到整段引用原文宽（本例约 750px），
        // 气泡 fit-content 因此永远顶到 78% 上限、右侧留下一大块空白（含引用+短回复的消息必现）。
        // 改成纯长度：跟着 --dsh-cockpit-bubble-max 自适应——宽屏截到 300px，窄屏按「气泡宽-140px」收缩不溢出；
        // 长度值能参与内在尺寸计算，气泡即可真正按内容收缩。
        + '.' + WECHAT_USER_CLS + ' [data-quote-preview],' + '.' + WECHAT_USER_CLS + ' [class*="_quote_"]{max-width:min(300px, calc(var(--dsh-cockpit-bubble-max, 764px) - 140px));}'
        + '.' + WECHAT_USER_CLS + '::before{content:"";position:absolute;right:-46px;top:2px;width:30px;height:30px;'
        + 'border-radius:50%;background-color:#e7e7ee;background-image:' + me + ';background-size:cover;'
        + 'background-position:center;background-repeat:no-repeat;box-shadow:0 1px 3px rgba(0,0,0,.16);z-index:2;}'
        + '.' + WECHAT_USER_CLS + '::after{content:"";position:absolute;right:-6px;top:11px;width:0;height:0;'
        + 'border-top:5px solid transparent;border-bottom:5px solid transparent;'
        + 'border-left:6px solid var(--dsw-alias-button-primary-fill,#7c3aed);}'
        // 我方气泡玻璃质感（仅当「我的消息用主题色」开启时）：主题色半透明 + 背景模糊 + 顶部高光边。
        // 用 [data-message-bubble].类名 提高特异性压过 themeBubbleCss 的实色 !important。
        + (themeBubbleOn && glassRight ? (
          '[data-message-bubble].' + WECHAT_USER_CLS + '{'
          + 'background:var(--dsw-alias-button-primary-fill,#7c3aed);'
          + 'background:color-mix(in srgb, var(--dsw-alias-button-primary-fill,#7c3aed) ' + uaPct + '%, transparent)!important;'
          + '-webkit-backdrop-filter:blur(' + blur + 'px) saturate(160%);backdrop-filter:blur(' + blur + 'px) saturate(160%);'
          + 'border:1px solid rgba(255,255,255,.35);'
          + 'box-shadow:0 6px 20px rgba(31,35,48,.12),inset 0 1px 0 rgba(255,255,255,.3);'
          + 'text-shadow:0 1px 2px rgba(0,0,0,.28);}'
          + '[data-message-bubble].' + WECHAT_USER_CLS + '::after{border-left-color:color-mix(in srgb, var(--dsw-alias-button-primary-fill,#7c3aed) ' + uaPct + '%, transparent);}'
          + 'body[data-ds-dark-theme] [data-message-bubble].' + WECHAT_USER_CLS + '{text-shadow:none;}'
        ) : '')
        // 助手（左侧）气泡：玻璃质感——半透明 + 背景模糊，透出身后的壁纸/主题底色，融入背景。
        // 关闭「左侧气泡玻璃」开关时回落到宿主默认实色气泡（var(--dsw-specific-bubble)）。
        + '.' + WECHAT_MD_CLS + '{position:relative;margin-left:0;'
        + 'background:' + mdBg + ';'
        + mdFx
        + mdBorder
        + mdShadow
        + 'padding:10px 14px;border-radius:14px;box-sizing:border-box;width:fit-content;max-width:var(--dsh-cockpit-bubble-max,78%);overflow-wrap:anywhere;word-break:break-word;}'
        + '.' + WECHAT_MD_CLS + ' img{max-width:100%;height:auto;}'
        // genui（dsh-ui 围栏）卡片不能吃 fit-content：卡片内部是 flex+min-width:0 链，
        // fit-content 会退化成 min-content（中文按单字折行 → 卡片塌成一条竖缝，只剩一字宽）。
        // 含 genui 围栏的气泡改成按气泡最大宽度铺开（auto + max-width 上限），卡片即恢复正常宽度。
        + '.' + WECHAT_MD_CLS + ':has(.genui-dom-fence){width:auto;}'
        // 表格收进气泡：宿主的 _tableScroll 表格是 width:max-content，≥4 列时（md-table-wide）在窄气泡里会
        // 横向撑爆，滚动条也伸到气泡外。这里把滚动容器钉成气泡内容宽、超宽在气泡内部横向滚动。
        // 注意 padding-bottom 必须钉 0：宿主默认给了 padding-bottom:var(--dsh-scrollbar-width)（预留滚动条占位）、
        // 且 :hover 时改 0；我们让滚动条常显（overflow-x:auto），若保留默认 padding 会造成「悬停瞬间少 10px、文字上下跳」。
        + '.' + WECHAT_MD_CLS + ' :where([class*="tableScroll"]){'
        + 'width:100% !important;max-width:100% !important;min-width:0;box-sizing:border-box;'
        + 'margin-left:0 !important;margin-right:0 !important;padding-left:0 !important;padding-bottom:0 !important;overflow-x:auto !important;}'
        + '.' + WECHAT_MD_CLS + ' :where([class*="tableScroll"]) table{max-width:none;}'
        + '.' + WECHAT_MD_CLS + '::before{content:"";position:absolute;left:-46px;top:2px;width:30px;height:30px;'
        + 'border-radius:50%;background-color:#fff;background-image:' + peer + ';background-size:20px 20px;'
        + 'background-position:center;background-repeat:no-repeat;box-shadow:0 1px 3px rgba(0,0,0,.16);z-index:2;}'
        + '.' + WECHAT_MD_CLS + '::after{content:"";position:absolute;left:-6px;top:11px;width:0;height:0;'
        + 'border-top:5px solid transparent;border-bottom:5px solid transparent;'
        + 'border-right:6px solid ' + mdTail + ';}'
        // 深色主题下的玻璃气泡：深色半透明，同样透出背后壁纸（仅玻璃开启时）
        + (glassLeft ? ('body[data-ds-dark-theme] .' + WECHAT_MD_CLS + '{background:rgba(40,42,52,' + alpha + ');border-color:rgba(255,255,255,.12);'
          + 'box-shadow:0 6px 20px rgba(0,0,0,.4),inset 0 1px 0 rgba(255,255,255,.08);}'
          + 'body[data-ds-dark-theme] .' + WECHAT_MD_CLS + '::after{border-right-color:rgba(40,42,52,' + tailA + ');}') : '')
        // 「提问回显卡」（AskUserQuestion 问答记录）默认靠右+用户气泡皮，观感像飞出去；改成靠左、当普通块。
        + '[data-question-reply]{align-items:flex-start !important;}'
        + '[data-question-reply]>div:first-child{margin-left:0;max-width:var(--dsh-cockpit-bubble-max,78%) !important;}'
        // 「提问回显卡」的外层气泡也套用与助手气泡一致的玻璃气泡皮（只改容器外观，不动内部问答排版）。
        // 结构稳定：row[data-question-reply] > bubbleWidth > bubble，用属性选择器+结构定位，跨版本更稳。
        + '[data-question-reply] > div:first-child > div:first-child{background:' + mdBg + ';' + mdFx + mdBorder + mdShadow + 'border-radius:14px;}'
        + (glassLeft ? ('body[data-ds-dark-theme] [data-question-reply] > div:first-child > div:first-child{background:rgba(40,42,52,' + alpha + ');border-color:rgba(255,255,255,.12);'
          + 'box-shadow:0 6px 20px rgba(0,0,0,.4),inset 0 1px 0 rgba(255,255,255,.08);}') : '')
        // 「提问卡」（dsh 自带 AskUserQuestion 交互卡，容器带稳定的 data-question-key 属性）也跟随助手气泡的玻璃质感。
        // 只从本插件注入的样式表命中，不修改该插件源码；用属性选择器而非哈希类名，跨版本更稳。
        + '[data-question-key] > section{background:' + mdBg + ';' + mdFx + mdBorder + mdShadow + 'border-radius:14px;}'
        + (glassLeft ? ('body[data-ds-dark-theme] [data-question-key] > section{background:rgba(40,42,52,' + alpha + ');border-color:rgba(255,255,255,.12);'
          + 'box-shadow:0 6px 20px rgba(0,0,0,.4),inset 0 1px 0 rgba(255,255,255,.08);}') : '');
    }
    function applyWechatAvatarStyle(css) {
      let el = document.getElementById(WECHAT_AVATAR_STYLE_ID);
      if (!css) { if (el) el.remove(); return; }
      if (!el) { el = document.createElement('style'); el.id = WECHAT_AVATAR_STYLE_ID; document.head.append(el); }
      if (el.textContent !== css) el.textContent = css;
    }
    // 会话正文 markdown 的根类名由前端 CSS Modules 构建哈希生成。0.2.x 是 `_markdown_<hash>_<n>`
    // （如 _markdown_13jw0_5），0.3.0-rc.1 起改成 `<hash>_<name>`（如 _8_ESW_markdown，hash 段可含 - 和 _）。
    // 每次 DSH 前端重建哈希都会变，写死类名会随升级失效（0.3.0-rc.1 就是这套判定全挂 → 助手左侧气泡不生效）。
    // 改为「按 class token 逐个匹配 + 两种格式都认」：
    //   1) 正文根 = 旧 `_markdown_<hash>_<n>` 或新 `<hash>_markdown`（token 级精确匹配，不用子串，
    //      否则 `_markdown_xxx` 这类前缀匹配不到新格式）；
    //   2) 排除文件类型图标：它同时带同模块的 icon 类（旧 `_icon_<hash>_<n>` / 新 `<hash>_icon`，
    //      如 .md 图标 = nPIxmG_icon + nPIxmG_markdown），正文 markdown 根不会带 icon 类。
    // 用 token 级而非 [class$=] 后缀匹配：新版类名常是 `hFJyKa_tabHost hFJyKa_pane` 这种多类名，
    // 目标类不一定在末位，[class$=] 会漏。
    const WECHAT_MD_TOKEN_RE = /^(?:_markdown_[a-z0-9]+_\d+|[A-Za-z0-9_-]*_markdown)$/;
    const WECHAT_FILE_ICON_TOKEN_RE = /^(?:_icon_[a-z0-9]+_\d+|[A-Za-z0-9_-]*_icon)$/;
    function hasClassToken(el, re) {
      const cls = el && el.className;
      if (typeof cls !== 'string') return false;
      const tokens = cls.split(/\s+/);
      for (let i = 0; i < tokens.length; i++) if (tokens[i] && re.test(tokens[i])) return true;
      return false;
    }
    function isConversationMarkdown(el) {
      if (!el || el.nodeType !== 1) return false;
      if (!hasClassToken(el, WECHAT_MD_TOKEN_RE)) return false;
      if (hasClassToken(el, WECHAT_FILE_ICON_TOKEN_RE)) return false; // 文件类型图标，非会话正文
      return true;
    }
    // 嵌套 markdown：插件在自己的围栏里再渲染一段 MarkdownText（如 dsh-markdown-fence），
    // 它的根节点也是 _markdown_<hash> 类，会被误当成「独立一条消息」再套一层气泡，
    // 导致「气泡里还有气泡 + 双头像 + 内层 padding 造成宽度缩进」。这类嵌套根不再单独上气泡。
    function isNestedConversationMarkdown(el) {
      try {
        const parent = el && el.parentElement;
        const outer = parent && parent.closest('[class*="markdown" i]');
        return !!(outer && outer !== el && isConversationMarkdown(outer));
      } catch { return false; }
    }
    function markWechatTargets() {
      try {
        document.querySelectorAll('[class*="markdown" i]').forEach((md) => {
          if (!isConversationMarkdown(md)) return;
          // 仅处理会话消息区里的 markdown：文件预览/侧栏等其他面板也用同一 markdown 组件，
          // 不加这个门禁会被误套成气泡卡片（右侧栏显示 md 变成卡片就是这个原因）。
          const inMsg = md.closest('[data-slot="conversation.chat.node"]');
          // 思考/推理块（[data-variant="think"]）不套气泡、不带头像：保持铺满会话宽度的原始样式。
          const inThink = md.closest('[data-variant="think"],[data-variant="reasoning"]');
          const on = !!inMsg && !inThink && !isNestedConversationMarkdown(md) && md.getClientRects().length > 0 && (md.innerText || '').trim().length > 0;
          md.classList.toggle(WECHAT_MD_CLS, on);
        });
        document.querySelectorAll('[data-message-bubble]').forEach((b) => {
          if (!b.closest('[data-slot="conversation.chat.node"]')) return;
          b.classList.add(WECHAT_USER_CLS);
          const stack = b.closest('[class*="userStack"]');
          if (stack) stack.classList.add(WECHAT_USER_STACK_CLS);
        });
      } catch { /* DOM 未就绪时忽略 */ }
    }
    let wechatObserver = null;
    let wechatObservedRoot = null;
    let wechatRaf = 0;
    let wechatResizeBound = false;
    function updateWechatBubbleMax() {
      try {
        const pct = readPref(PREF_KEYS.avatarMaxWidth, 'wide') === 'standard' ? 65 : 78;
        // 取「可见」消息列里最宽的一条，并扣掉两侧 46px 内边距，得到真正可用的内容宽度；
        // 避免命中隐藏列/旧列导致比例失真，也保证会话打开/缩放后即时重算。
        let areaW = 0;
        // 【修复 2026-12-11】原 `.EvIC1a_column` 哈希失效 → 量不到列宽 areaW=0 → 一路回退写死 742，
        // 气泡宽度就永远卡在 742、不随窗口变化（用户「我设了百分比，超宽时宽度不自动加」）。
        // 改用 `[data-chat-flow]` 实时量正文列宽，扣除自身左右内距后乘百分比（wide=78 / standard=65）。
        document.querySelectorAll('[data-chat-flow]').forEach((n) => {
          if (!n.getClientRects().length) return;
          const w = n.getBoundingClientRect().width;
          if (w <= 0) return;
          const cs = getComputedStyle(n);
          const pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
          const cw = w - pad;
          if (cw > areaW) areaW = cw;
        });
        if (!areaW) { const ur = document.querySelector('[class*="_userRow"]'); areaW = ur ? ur.getBoundingClientRect().width : 742; }
        const maxPx = Math.max(160, Math.round((areaW || 742) * pct / 100));
        document.documentElement.style.setProperty('--dsh-cockpit-bubble-max', maxPx + 'px');
      } catch { /* noop */ }
    }
    function onWechatResize() { updateWechatBubbleMax(); }
    function startWechatObserver() {
      if (typeof MutationObserver === 'undefined') return;
      // 观察整页 body：宿主切换主题/会话时可能重建正文列（[data-chat-flow] 所在根），若只盯旧节点，
      // 重建后的新消息就打不上气泡标记（表现为「切换主题后气泡效果丢失」）。
      const root = document.body;
      if (wechatObserver && wechatObservedRoot === root) return;
      if (wechatObserver) { try { wechatObserver.disconnect(); } catch { /* noop */ } wechatObserver = null; }
      // 关键：消息插入时，先在 MutationObserver 的微任务里「同步」给新节点打气泡标记
      // （微任务在本次绘制之前执行，所以消息一出现就已经是气泡，不会先原样再闪一下）；
      // 再用 rAF 做一次完整扫描（处理空块/思考块边界）并重算宽度，成本分摊到每帧。
      const markAdded = (node) => {
        if (!node || node.nodeType !== 1) return;
        const mds = [];
        if (node.matches && isConversationMarkdown(node)) mds.push(node);
        if (node.querySelectorAll) node.querySelectorAll('[class*="markdown" i]').forEach((x) => { if (isConversationMarkdown(x)) mds.push(x); });
        mds.forEach((md) => {
          if (!md.closest('[data-slot="conversation.chat.node"]')) return; // 非会话区（文件预览等）不套气泡
          if (md.closest('[data-variant="think"],[data-variant="reasoning"]')) return;
          if (isNestedConversationMarkdown(md)) return; // 嵌套 markdown 不再套第二层气泡
          if ((md.textContent || '').trim()) md.classList.add(WECHAT_MD_CLS); // 空的先不加，避免空气泡
        });
        const bs = [];
        if (node.matches && node.matches('[data-message-bubble]')) bs.push(node);
        if (node.querySelectorAll) node.querySelectorAll('[data-message-bubble]').forEach((x) => bs.push(x));
        bs.forEach((b) => { if (!b.closest('[data-slot="conversation.chat.node"]')) return; b.classList.add(WECHAT_USER_CLS); const st = b.closest('[class*="userStack"]'); if (st) st.classList.add(WECHAT_USER_STACK_CLS); });
      };
      wechatObserver = new MutationObserver((muts) => {
        try { muts.forEach((mu) => mu.addedNodes.forEach(markAdded)); } catch { /* noop */ }
        if (wechatRaf) return;
        if (typeof requestAnimationFrame !== 'function') { markWechatTargets(); updateWechatBubbleMax(); return; }
        wechatRaf = requestAnimationFrame(() => {
          wechatRaf = 0;
          markWechatTargets();
          updateWechatBubbleMax();
        });
      });
      wechatObserver.observe(root, { childList: true, subtree: true, characterData: true });
      wechatObservedRoot = root;
      if (!wechatResizeBound) { try { window.addEventListener('resize', onWechatResize); wechatResizeBound = true; } catch { /* noop */ } }
    }
    function stopWechatObserver() {
      if (wechatObserver) { wechatObserver.disconnect(); wechatObserver = null; }
      wechatObservedRoot = null;
      if (wechatRaf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(wechatRaf);
      wechatRaf = 0;
      if (wechatResizeBound) { try { window.removeEventListener('resize', onWechatResize); } catch { /* noop */ } wechatResizeBound = false; }
    }
    function clearWechatTargets() {
      try {
        document.querySelectorAll('.' + WECHAT_MD_CLS).forEach((el) => el.classList.remove(WECHAT_MD_CLS));
        document.querySelectorAll('.' + WECHAT_USER_CLS).forEach((el) => el.classList.remove(WECHAT_USER_CLS));
        document.querySelectorAll('.' + WECHAT_USER_STACK_CLS).forEach((el) => el.classList.remove(WECHAT_USER_STACK_CLS));
      } catch { /* noop */ }
    }
    function applyWechatAvatarsNow(changedKey) {
      if (changedKey && changedKey !== PREF_KEYS.avatarWechat && changedKey !== PREF_KEYS.avatarMe && changedKey !== PREF_KEYS.avatarPeer && changedKey !== PREF_KEYS.avatarMaxWidth && changedKey !== PREF_KEYS.avatarBubbleAlpha && changedKey !== PREF_KEYS.avatarBubbleBlur && changedKey !== PREF_KEYS.avatarGlassLeft && changedKey !== PREF_KEYS.avatarGlassRight && changedKey !== PREF_KEYS.themeBubbleBg && changedKey !== PREF_KEYS.themeColor && changedKey !== PREF_KEYS.themeEnabled) return;
      const on = readBoolPref(PREF_KEYS.avatarWechat, true);
      if (!on) { stopWechatObserver(); applyWechatAvatarStyle(null); clearWechatTargets(); return; }
      const mePref = readPref(PREF_KEYS.avatarMe, '');
      const me = mePref || accountAvatarSrc();
      const peer = readPref(PREF_KEYS.avatarPeer, '') || WHALE_SVG_DATAURI;
      updateWechatBubbleMax();
      applyWechatAvatarStyle(wechatAvatarCss(me, peer));
      markWechatTargets();
      startWechatObserver();
      if (!mePref && !me) { setTimeout(() => { try { applyWechatAvatarsNow(); } catch { /* noop */ } }, 1500); }
    }
