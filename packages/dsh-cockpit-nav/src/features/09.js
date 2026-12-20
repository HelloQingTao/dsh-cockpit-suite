    function mirrorBadgeLabel(count) {
      return t('mirror.badge.title').replace('{n}', String(count));
    }

    function mirrorBadgeH(count) {
      const label = mirrorBadgeLabel(count);
      return h('span', {
        className: `${NS}-row-mirror-badge`,
        title: label,
        'aria-label': label,
        'data-count': String(count),
      },
      h('svg', {
        width: 13, height: 13, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        'stroke-width': 2, 'stroke-linecap': 'round', 'aria-hidden': 'true',
      },
      h('rect', { x: 3, y: 4, width: 7, height: 16, rx: 1.5 }),
      h('rect', { x: 14, y: 4, width: 7, height: 16, rx: 1.5 })),
      h('span', { className: `${NS}-row-mirror-badge-count` }, String(count)));
    }

    function mirrorBadgeDom(doc, count) {
      const label = mirrorBadgeLabel(count);
      const span = doc.createElement('span');
      span.className = `${NS}-row-mirror-badge`;
      span.title = label;
      span.setAttribute('aria-label', label);
      span.setAttribute('data-count', String(count));
      span.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="4" width="7" height="16" rx="1.5"></rect><rect x="14" y="4" width="7" height="16" rx="1.5"></rect></svg>`;
      const c = doc.createElement('span');
      c.className = `${NS}-row-mirror-badge-count`;
      c.textContent = String(count);
      span.appendChild(c);
      return span;
    }

    function mirrorLayoutIndex() {
      const hidden = new Set();
      const counts = new Map();
      // 跨包显式钩子（方案 C）：sidebarRightSvc 归 nav 包（feat/10 注册），本包独立安装时从 window 读。
      const sr = sidebarRightSvc || (typeof window !== 'undefined' ? window.__dshCockpitSidebarRight : null);
      if (!sr) return { hidden, counts };
      let tabs = [];
      try {
        const inv = sr.openTabs;
        tabs = inv && typeof inv.getSnapshot === 'function' ? inv.getSnapshot() : [];
      } catch { return { hidden, counts }; }
      for (const tab of tabs || []) {
        if (!tab || tab.kind !== MIRROR_KIND) continue;
        const parsed = parseMirrorAddress(tab.contentId);
        const mid = parsed && parsed.sessionId;
        if (!mid) continue;
        hidden.add(mid);
        const owner = tab.sessionId;
        if (owner) {
          let set = counts.get(owner);
          if (!set) { set = new Set(); counts.set(owner, set); }
          set.add(mid);
        }
      }
      return { hidden, counts };
    }

    function SidebarMirrorBadge({ sessionId, sidebarRight }) {
      const live = useSourceSnapshot(sidebarRight && sidebarRight.openTabs);
      if (!sessionId || !Array.isArray(live)) return null;
      const seen = new Set();
      for (const tab of live) {
        if (!tab || tab.sessionId !== sessionId || tab.kind !== MIRROR_KIND) continue;
        const parsed = parseMirrorAddress(tab.contentId);
        if (parsed && parsed.sessionId) seen.add(parsed.sessionId);
      }
      if (!seen.size) return null;
      // 主会话本身也计入：徽标 = 1 + 镜像会话数
      return mirrorBadgeH(seen.size + 1);
    }

    function SidebarGroupRunning({ sessionId, sidebarRight, uiSession }) {
      const live = useSourceSnapshot(sidebarRight && sidebarRight.openTabs);
      const statusMap = useSourceSnapshot((() => { try { return uiSession && uiSession.sessionStatus; } catch (_) { return undefined; } })());
      if (!sessionId || !Array.isArray(live)) return null;
      const members = [];
      for (const tab of live) {
        if (!tab || tab.sessionId !== sessionId || tab.kind !== MIRROR_KIND) continue;
        const parsed = parseMirrorAddress(tab.contentId);
        if (parsed && parsed.sessionId) members.push(parsed.sessionId);
      }
      if (!members.length) return null;
      const statusOfId = (id) => (statusMap && typeof statusMap.get === 'function' ? statusMap.get(id) : null);
      const selfSt = statusOfId(sessionId);
      const selfKind = selfSt && selfSt.pendingInteraction && selfSt.pendingInteraction.kind;
      const selfBusy = !!(selfSt && (selfSt.running === true || selfSt.completionUnread === true
        || selfKind === 'approval' || selfKind === 'plan-review' || selfKind === 'question'));
      if (selfBusy) return null; // 宿主已自行渲染自身状态，避免叠加
      const anyRun = members.some((mid) => { const s = statusOfId(mid); return !!(s && s.running === true); });
      if (!anyRun) return null;
      return h('span', { className: `${NS}-row-status` }, h(IconSpinner, { size: 14, className: `${NS}-row-spin` }));
    }
