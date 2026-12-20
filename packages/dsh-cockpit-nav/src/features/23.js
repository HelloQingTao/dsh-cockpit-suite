    // ---------- 5. 标题栏次要项收起（智能体团队 / 标准模式） ----------

    // 标题行窄于这个宽度就算「空间不够」：宿主自己在 ≤540px / ≤480px 会用容器查询
    // 把两个标签的文字藏掉，我们在它之前就整个收进一个下拉按钮。
    const EXTRAS_NARROW_PX = 640;

    function HeaderExtras({ ctx }) {
      const alwaysCollapse = usePref(PREF_KEYS.extrasAlways, true);
      const autoCollapse = usePref(PREF_KEYS.extrasAuto, false);
      // 单行开关（原「压缩成一行」）：tabBar 开 + 本开关开 → 标题行与视图行压成一行，
      // ⚙ 条目全部展开平铺；空间不足时自动收进 ⚙ 菜单。
      const tabBarOn = usePref(PREF_KEYS.tabBar, false);
      // 单行展示与「标签页导航」绑定：打开标签页导航即固定单行，不再单独提供开关。
      const compactOn = tabBarOn;
      const [narrow, setNarrow] = useState(false);
      const [overflow, setOverflow] = useState(false);
      // override：null = 跟随开关；'expanded' / 'collapsed' = 用户手动改过一次
      const [override, setOverride] = useState(null);
      // 给几何判定读最新 override（effect 只依赖 compactOn，闭包会拿到旧值）
      const overrideRef = useRef(null);
      overrideRef.current = override;
      const pop = usePopover('left');

      // 「智能体团队」要转发真实点击才能打开宿主面板；宿主面板锚在按钮上，
      // 按钮一旦 display:none（收纳态）面板就会失位 —— 所以点开时先临时展开，
      // 等宿主面板关闭后再把收纳状态还回来（这才是「收纳效果不消失」）。
      const restoreTimer = useRef(null);
      const panelObserver = useRef(null);
      const clearTeamRestore = () => {
        if (restoreTimer.current) {
          clearTimeout(restoreTimer.current);
          restoreTimer.current = null;
        }
        if (panelObserver.current) {
          panelObserver.current.disconnect();
          panelObserver.current = null;
        }
      };
      useEffect(() => () => clearTeamRestore(), []);

      const featureOn = alwaysCollapse || autoCollapse || compactOn;
      const collapsed =
        override === 'expanded'
          ? false
          : override === 'collapsed'
            ? true
            : compactOn
              ? !!overflow
              : alwaysCollapse || (autoCollapse && narrow);

      const headerOf = () => pop.anchorRef.current?.closest('header[data-window-drag]') || null;

      // 空间判定：观察标题行宽度（第一行是 inline-size 容器，宽度即可用空间）
      useEffect(() => {
        if (!featureOn) return undefined;
        const el = headerOf();
        const row = el?.querySelector('div[class*="_titleRow"]') ?? el;
        if (!row || typeof ResizeObserver === 'undefined') return undefined;
        const measure = () => setNarrow(row.clientWidth <= EXTRAS_NARROW_PX);
        measure();
        const ro = new ResizeObserver(measure);
        ro.observe(row);
        return () => ro.disconnect();
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [featureOn]);

      // 单行压平：header 打 .NS-onerow（展开压平）/ .NS-onerow-collapsed（空间不足收回 ⚙ 菜单）。
      // 量「展开所需宽度」= 各段自然宽之和 + 间距 + 内距；可用宽 < 所需宽就收起。
      // 收起后不再重量所需宽（否则 _tabs 被隐藏 → 宽度变小 → 又展开，来回抖），
      // 用 needed 冻结值 + 8px 回滞判断何时恢复展开。
      useEffect(() => {
        if (!compactOn) {
          const el = document.querySelector('header[data-window-drag]');
          if (el) {
            el.classList.remove(`${NS}-onerow`, `${NS}-onerow-collapsed`);
            const t = el.querySelector('div[class*="_tabs"]');
            if (t && t.style.marginRight) t.style.marginRight = '';
            if (t && t.style.minWidth) t.style.minWidth = '';
          }
          setOverflow(false);
          return undefined;
        }
        const headerEl = () => document.querySelector('header[data-window-drag]');
        let el = headerEl();
        if (!el) return undefined;
        // 用真实几何判定：展开时最右侧项的右边缘相对 header 左边缘的偏移，就是「内容所需宽度」。
        // 展开态下若该偏移超过可用宽 → 溢出 → 收起；收起后冻结该值，可用宽恢复到它之上才展开。
        const needed = { v: 0 };
        // 视图标签行宽度自适应：0=待探测 / -1=探测中 / >0=按视图数算出的容量(px)
        let viewCap = 0;
        let viewProbeAt = 0;
        let raf = 0;
        const compute = () => {
          el = headerEl();
          if (!el) return;
          const surfaceOk = !!(
            document.querySelector('[data-conversation-content]')
            || document.querySelector('[data-slot="conversation.composer.bar"]')
          );
          if (!surfaceOk) {
            el.classList.remove(`${NS}-onerow`, `${NS}-onerow-collapsed`);
            setOverflow(false);
            return;
          }
          if (!el.classList.contains(`${NS}-onerow`)) el.classList.add(`${NS}-onerow`);
          const collapsedNow = el.classList.contains(`${NS}-onerow-collapsed`);
          const hr = el.getBoundingClientRect();
          const avail = el.clientWidth;
          if (!collapsedNow) {
            const sel = [
              'div[class*="_headerActions"]',
              'div[class*="_viewTabs"]',
              'span[class*="_viewsMoreAnchor"]',
              'div[class*="_headerUtilities"]',
              'div[class*="_headerCorner"]',
              'div[class*="capsule-box"]',
            ];
            let maxRight = 0;
            for (const s of sel) {
              const p = el.querySelector(s);
              if (!p) continue;
              const r = p.getBoundingClientRect();
              if (r.width > 0) maxRight = Math.max(maxRight, r.right);
            }
            if (maxRight > 0) needed.v = maxRight - hr.left;
          }
          const ov = overrideRef.current;
          const next =
            ov === 'expanded'
              ? false
              : ov === 'collapsed'
                ? true
                : collapsedNow
                  ? avail < needed.v + 4
                  : (needed.v > 0 ? needed.v > avail - 2 : false);
          if (next !== el.classList.contains(`${NS}-onerow-collapsed`)) {
            el.classList.toggle(`${NS}-onerow-collapsed`, next);
          }
          setOverflow(next);
          // 视图标签行宽度：宿主按 floor((标签行 clientWidth - 48) / 120) 决定显示几个视图标签，
          // 写死宽度会把多出来的视图顺位收进「⋯」（旧 CSS min-width:288 只够 2 个，第 3 个就没了）。
          // 改为按实际注册的视图数放开：容量 = 视图数 × 120 + 48；可用宽不够时钳到可用宽，
          // 由宿主自然把放不下的视图收进「⋯」。视图是运行时注册的，所以周期性复探一次。
          try {
            const tabs = el.querySelector('div[class*="_tabs"]');
            if (tabs) {
              if (el.classList.contains(`${NS}-onerow-collapsed`)) {
                if (tabs.style.marginRight) tabs.style.marginRight = '';
                if (tabs.style.minWidth) tabs.style.minWidth = '';
                viewCap = 0;
                viewProbeAt = 0;
              } else {
                // 可用宽 = header 内容宽 - 右侧各段实测宽 - 间距余量（不写死，避免顶出 header）
                let rightW = 0;
                for (const s of [
                  'div[class*="_headerActions"]',
                  'div[class*="_headerUtilities"]',
                  'div[class*="_headerCorner"]',
                  'div[class*="capsule-box"]',
                ]) {
                  const p = el.querySelector(s);
                  if (p) rightW += p.getBoundingClientRect().width;
                }
                const availTabs = Math.max(288, Math.floor(el.clientWidth - rightW - 28));
                const countViews = () => {
                  const box = tabs.querySelector('div[class*="_viewTabs"]') || tabs;
                  return [...box.querySelectorAll('[role="tab"]')]
                    .filter((b) => b.getBoundingClientRect().width > 0).length;
                };
                if (viewCap === 0) {
                  // 探测：先把标签行放到可用宽，让宿主把全部视图标签都渲染出来，下一帧再按真实视图数收窄
                  tabs.style.minWidth = `${availTabs}px`;
                  viewCap = -1;
                  setTimeout(schedule, 60);
                } else if (viewCap === -1) {
                  const n = Math.max(1, countViews());
                  viewCap = n * 120 + 48;
                  viewProbeAt = Date.now();
                  tabs.style.minWidth = `${Math.min(viewCap, availTabs)}px`;
                } else if (Date.now() - viewProbeAt >= 15000) {
                  // 运行中新注册的视图：每 15s 复探一次把容量补上（宽度探测阶段无视觉变化，
                  // 宿主 limit 变大但视图已全显示时不会多渲染任何标签）
                  viewProbeAt = Date.now();
                  viewCap = -1;
                  tabs.style.minWidth = `${availTabs}px`;
                  setTimeout(schedule, 60);
                } else {
                  const want = Math.min(viewCap, availTabs);
                  if (Math.abs((parseFloat(tabs.style.minWidth) || 0) - want) > 1) {
                    tabs.style.minWidth = `${want}px`;
                  }
                }
                // 收掉标签行预留的空白：把多余宽度用负 margin-right 抵掉，让后面的 headerActions
                // （创造模式+⚙+后台任务）紧贴「⋯」而不是被一大段空白顶到很右边。
                const tr = tabs.getBoundingClientRect();
                let contentEnd = 0;
                for (const k of tabs.children) {
                  if (getComputedStyle(k).display === 'none') continue;
                  const kr = k.getBoundingClientRect();
                  if (kr.width > 0) contentEnd = Math.max(contentEnd, kr.right - tr.left);
                }
                const slack = tabs.clientWidth - contentEnd;
                // 不要贴死：给「⋯」后面留出与「标签↔标签」一致的视觉间距（约 32px）。
                // 头部 column-gap 本身已有 8px，再额外补 GAP_AFTER 约 20px，视觉≈32px。
                const GAP_AFTER = 20;
                const pull = slack - GAP_AFTER;
                if (contentEnd > 0 && pull > 0.5) {
                  const v = (-pull) + 'px';
                  if (tabs.style.marginRight !== v) tabs.style.marginRight = v;
                } else if (tabs.style.marginRight) {
                  tabs.style.marginRight = '';
                }
              }
            }
          } catch (_) { /* ignore */ }
        };
        el.classList.add(`${NS}-onerow`);
        const schedule = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; compute(); try { scheduleTabbarColors(); } catch (e) { /* ignore */ } }); };
        schedule();
        const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
        if (ro) ro.observe(el);
        const mo = new MutationObserver(schedule);
        // 侧栏胶囊、预览 tab 等由别的插件异步挂进来，childList/subtree 变化也要重量
        mo.observe(el, { attributes: true, attributeFilter: ['class'], childList: true, subtree: true });
        // 宿主 header 本身宽度常不变（ResizeObserver 不触发），补：窗口 resize + 兜底轮询
        const onResize = () => schedule();
        window.addEventListener('resize', onResize);
        const iv = setInterval(schedule, 800);
        [120, 400, 900, 1600].forEach((t) => setTimeout(schedule, t));
        return () => {
          if (raf) cancelAnimationFrame(raf);
          if (ro) ro.disconnect();
          mo.disconnect();
          window.removeEventListener('resize', onResize);
          clearInterval(iv);
          const cur = headerEl();
          if (cur) {
            cur.classList.remove(`${NS}-onerow`, `${NS}-onerow-collapsed`);
            const t = cur.querySelector('div[class*="_tabs"]');
            if (t && t.style.marginRight) t.style.marginRight = '';
            if (t && t.style.minWidth) t.style.minWidth = '';
          }
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [compactOn, override]);

      // 收起态：给宿主 header 打标记类，由 CSS 隐藏「智能体团队」「标准模式」
      // （这两个控件归宿主 React 管，不能搬动，只能用 CSS 藏）。
      // 宿主重写 className（例如 blank 态切换）会把我们的标记类冲掉 → 盯着 class 变化补回去。
      useEffect(() => {
        const el = headerOf();
        if (!el) return undefined;
        const apply = () => {
          const want = collapsed && featureOn;
          if (el.classList.contains(`${NS}-extras-collapsed`) !== want) {
            el.classList.toggle(`${NS}-extras-collapsed`, want);
          }
          // 会话页 header 去掉底部分隔线：本 effect 本就在每次 header class 变化时跑，
          // 顺手幂等维护标记类即可，不新增 MutationObserver（多 observer 监听同一 header
          // 的 class 会互相触发、与其它 class observer 竞争成微任务死循环，切换导航时卡死浏览器）。
          // HeaderExtras 挂在会话级 slot，只在会话页 mount → 天然排除空白页/设置等全页路由。
          if (!el.classList.contains(`${NS}-hdr`)) el.classList.add(`${NS}-hdr`);
        };
        apply();
        const mo = new MutationObserver(apply);
        mo.observe(el, { attributes: true, attributeFilter: ['class'] });
        return () => {
          mo.disconnect();
          el.classList.remove(`${NS}-extras-collapsed`);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [collapsed, featureOn]);

      // 所有导航模式（标题栏/侧边栏/默认/标签页）的会话页 header 去掉底部分隔线。
      // HeaderExtras 挂在会话级 slot，只在会话页 mount → 天然排除空白页/设置等全页路由。
      // 宿主重写 className（blank 态切换等）会把标记类冲掉 → 盯着 class 变化补回去（同 extras-collapsed 套路）。
      // 不依赖 featureOn/collapsed，任何开关组合都生效；add 幂等不会触发 MutationObserver 死循环。

      if (!featureOn) return null;

      const teamRoot = () => headerOf()?.querySelector('[data-team-action]') || null;
      const teamButton = () => teamRoot()?.querySelector('button') || null;
      const presetLabel = () =>
        headerOf()?.querySelector('div[class*="_headerActions"] span[class*="_label"]') || null;
      const textOf = (el) => (el?.textContent || '').trim();

      // 通用收纳「第二行导航」：直接遍历第二行真实注入的导航节点（[role=tab] 与其中的
      // 按钮/链接），不针对任何具体插件，也不去读宿主私有槽——别的插件往第二行插的
      // 导航会自动出现在菜单里。只列「第二行真实显示的导航」：被宿主收进「⋯ 更多视图」
      // 的隐藏视图不算，避免平白多出未收起时看不到的条目。
      const secondRowViews = () => {
        const scope = headerOf()?.querySelector('div[class*="_tabs"]');
        if (!scope) return [];
        const out = [];
        const seen = new Set();
        for (const b of scope.querySelectorAll('[role="tab"], button, a')) {
          if (b.closest(`.${NS}-extras`)) continue;
          // 跳过宿主自己的「更多视图 ⋯」入口
          if (b.closest('[class*="_viewsMoreAnchor"]') || /_viewsMore/.test(b.className)) continue;
          const label = textOf(b) || b.getAttribute('aria-label') || '';
          if (!label || seen.has(label)) continue;
          seen.add(label);
          out.push({
            label,
            active:
              b.getAttribute('aria-selected') === 'true'
              || /tabActive/.test(b.className)
              || b.getAttribute('aria-current') === 'page',
            el: b,
          });
        }
        return out;
      };
      const activateSecondRowView = (v) => {
        const el = v && v.el;
        if (!el || !el.isConnected) return;
        // 收起态下第二行是 display:none，但 .click() 仍会触发宿主 React 的 onClick
        el.click();
      };

      // 后台任务胶囊是宿主 job-list 插件渲染的（同一个 header.actions 槽，无 data 属性可认，
      // 靠 trigger 类名定位）。收起态我们藏掉它、把入口并进本下拉：
      // 点这一项 → 临时展开（摘掉收纳标记）→ 点它自己的 trigger 打开宿主任务菜单 → 菜单关闭后还原收纳。
      // 不用 :has()（jsdom/旧引擎可能不支持），改为遍历槽内直接子 div、看它的首个子元素是不是 trigger 按钮。
      const jobsRoot = () => {
        const slot = headerOf()?.querySelector('[data-slot="conversation.session.header.actions"]');
        if (!slot) return null;
        for (const child of slot.children) {
          if (child.tagName !== 'DIV') continue;
          const btn = child.firstElementChild;
          // 只认真正的 jobs 胶囊：按钮里带宿主数量标签 [class*="_count"]。
          // 团队胶囊（[data-team-action]）也是 _trigger 按钮，但没有数量标签，借此排除误命中。
          if (
            btn &&
            btn.tagName === 'BUTTON' &&
            /_trigger/.test(btn.className) &&
            btn.querySelector('[class*="_count"]')
          ) return child;
        }
        return null;
      };
      const jobsButton = () => jobsRoot()?.querySelector('button') || null;
      const jobsCountLabel = () => textOf(jobsButton());
      // 宿主数量标签必带数字（"N 个后台任务运行中" / "N background jobs"），
      // 解析不到或 N=0 都当没任务：胶囊只在真有任务时才渲染，这里再兜一层。
      const jobsCount = () => {
        const m = jobsCountLabel().match(/\d+/);
        return m ? Number(m[0]) : 0;
      };
      // 下拉里只给「数量摘要」，不带宿主那句“N 个后台任务运行中”的长句
      const jobsSummary = () => {
        const n = jobsCount();
        if (n <= 0) return '';
        const trigger = jobsButton();
        const live = !!trigger?.querySelector('[class*="_triggerDot"]') || /运行中|running/i.test(jobsCountLabel());
        if (live) return t('extras.jobsLive').replace('{count}', String(n));
        return t('extras.jobsIdle').replace('{count}', String(n));
      };
      const openJobsPanel = () => {
        clearTeamRestore();
        setOverride('expanded');
        setTimeout(() => {
          const btn = jobsButton();
          if (!btn) {
            clearTeamRestore();
            setOverride(null);
            return;
          }
          clickWhenVisible(btn);
          let tries = 0;
          const waitPanel = () => {
            const panel = document.querySelector('[data-menu-material="translucent"]');
            if (panel) {
              const mo = new MutationObserver(() => {
                if (!panel.isConnected) {
                  clearTeamRestore();
                  setOverride(null); // 宿主任务菜单关掉 → 恢复到「收纳」
                }
              });
              mo.observe(document.body, { childList: true });
              panelObserver.current = mo;
              return;
            }
            if (tries++ > 40) {
              clearTeamRestore();
              setOverride(null);
              return;
            }
            restoreTimer.current = setTimeout(waitPanel, 50);
          };
          waitPanel();
        }, 0);
      };

      // 等宿主按钮重新可见（收起态是 display:none）再点：它的面板才会锚在正确位置
      const clickWhenVisible = (el, tries = 0) => {
        if (!el) return;
        if (el.offsetParent === null && tries < 20) {
          setTimeout(() => clickWhenVisible(el, tries + 1), 50);
          return;
        }
        el.click();
      };
      // 点「智能体团队」：临时展开 → 等宿主按钮可见 → 转发真实点击打开面板 →
      // 面板关闭（或始终没出现）后把「收纳」还回来，避免收纳效果永久消失。
      const openTeamPanel = () => {
        clearTeamRestore();
        setOverride('expanded');
        setTimeout(() => {
          const btn = teamButton();
          if (!btn) {
            clearTeamRestore();
            setOverride(null);
            return;
          }
          clickWhenVisible(btn);
          let tries = 0;
          const waitPanel = () => {
            const panel = document.querySelector('[data-team-panel]');
            if (panel) {
              const mo = new MutationObserver(() => {
                if (!panel.isConnected) {
                  clearTeamRestore();
                  setOverride(null); // 面板关掉 → 恢复到「收纳」
                }
              });
              mo.observe(document.body, { childList: true });
              panelObserver.current = mo;
              return;
            }
            // 面板没打开（宿主版本无面板等）：兜底 ~2s 后还回收纳
            if (tries++ > 40) {
              clearTeamRestore();
              setOverride(null);
              return;
            }
            restoreTimer.current = setTimeout(waitPanel, 50);
          };
          waitPanel();
        }, 0);
      };

      const rows = [];
      // 只在「该入口确实被收纳/藏在标题栏外」时才进下拉：
      // 用户 2026-11-19 反馈「创造模式、后台任务已经在左侧显示了，右侧标题栏选项下拉就不要显示了」——
      // 同一入口在标题行和下拉里各出现一次是重复。收纳态（extras-collapsed 把它们 display:none）
      // 时这些元素量不到尺寸，才会补进下拉，保证收起后仍能点开。
      const shownInHeader = (el) => {
        if (!el || !el.isConnected) return false;
        let r; try { r = el.getBoundingClientRect(); } catch (e) { return false; }
        if (r.width < 1 || r.height < 1) return false;
        const cs = getComputedStyle(el);
        return cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0';
      };
      if (teamRoot() && !shownInHeader(teamRoot())) {
        rows.push({
          key: 'team',
          icon: IconUsers,
          iconProps: { size: 16 },
          main: textOf(teamRoot().querySelector('span[class*="_triggerLabel"]')) || t('extras.team'),
          sub: '',
          onSelect: () => openTeamPanel(),
        });
      }
      if (presetLabel() && !shownInHeader(presetLabel())) {
        rows.push({
          key: 'preset',
          icon: IconLock,
          iconProps: { size: 16 },
          main: textOf(presetLabel()) || t('extras.preset'),
          sub: '',
          // 「标准模式」是只读文本，展开宿主控件没有任何作用 → 不再破坏收纳，点击仅关闭菜单
          onSelect: () => {},
        });
      }
      if (jobsRoot() && jobsCount() > 0 && !shownInHeader(jobsRoot())) {
        rows.push({
          key: 'jobs',
          icon: IconActivity,
          iconProps: { size: 16 },
          main: t('extras.jobs'),
          sub: jobsSummary(),
          onSelect: () => openJobsPanel(),
        });
      }

      // 压缩单行时：把第二行真实显示的导航项通用地补进菜单（不针对具体插件）
      if (compactOn && collapsed) {
        const views = secondRowViews();
        if (views.length) {
          rows.push({ key: 'view-sep', divider: true });
          views.forEach((v, i) => {
            rows.push({
              key: 'view-' + i,
              icon: IconListChecks,
              iconProps: { size: 16 },
              main: v.label,
              sub: '',
              current: v.active,
              onSelect: () => { activateSecondRowView(v); pop.setOpen(false); },
            });
          });
        }
      }

      // 摊开时给「收起」入口；手动收起后给「展开」入口，否则没法还原
      const actions = !collapsed
        ? [
            {
              key: 'collapse',
              icon: IconSliders,
              iconProps: { size: 16 },
              main: t('extras.collapse'),
              sub: '',
              onSelect: () => setOverride('collapsed'),
            },
          ]
        : override === 'collapsed'
          ? [
              {
                key: 'expand',
                icon: IconSliders,
                iconProps: { size: 16 },
                main: t('extras.expand'),
                sub: '',
                onSelect: () => setOverride('expanded'),
              },
            ]
          : [];

      return h(
        'span',
        { className: `${NS}-extras` },
        h(
          'button',
          {
            ref: pop.anchorRef,
            type: 'button',
            className: `${NS}-extras-btn`,
            'aria-label': t('extras.more'),
            'aria-haspopup': 'menu',
            'aria-expanded': pop.open,
            onClick: () => pop.setOpen((prev) => !prev),
          },
          h(IconSliders, { size: 16 }),
        ),
        h(Menu, {
          pop,
          title: t('extras.more'),
          rows,
          actions,
          emptyText: t('menu.empty'),
          loading: false,
          variant: 'extras',
        }),
      );
    }
