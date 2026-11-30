    // ---------- 隐藏 DeepSeek 官方账号 / API 模型组（模型选择器过滤） ----------
    // 需求：会话管理两个独立开关（默认关），打开后模型选择器里对应分组整体消失
    // （列表不可选、不可切换），效果等同没那个供应商。仅过滤选择器展示：正在用
    // 该模型的会话不受影响，运行时请求路由不拦。
    // 宿主事实（0.2.2-rc.1 实测）：模型菜单分组是 section[data-menu-group]，模型
    // 条目 span 带 data-provider-id="deepseek-account" / "deepseek-official"
    // （dsh-client-ui-model-selection ModelSelect 渲染）；列表容器类名 _7KE1Ra_groups
    // 为 CSS Modules 哈希，用 [class*=] 稳定后缀匹配（与导航箭头选择器同一约定）。
    // Chromium 支持 :has()，可从条目反选整组；菜单每次开关都重渲染，样式表常驻
    // 即自动生效，无需 MutationObserver。
    const MODEL_HIDE_STYLE_ID = `${NS}-model-hide-style`;
    // 设置页 Models 卡片：dsh-client-ui-settings-models 的卡片 DOM 没有 provider id，
    // 只能靠 displayName 文本识别（.zGbnIq_rowCard 内 span[class*=rowName]，名称是
    // provider 注册时的静态英文名、不走 t()，已核 dsh-llm-deepseek-account:132 与
    // dsh-llm-deepseek-api-key:109）。用 JS 给卡片打 data 标，CSS 按 data 标隐藏。
    const CARD_HIDE_ATTR = `data-${NS}-provider`;
    const PROVIDER_CARD_NAMES = {
      // zh 界面下 Account 卡显示「DeepSeek 账号」（用户实拍），en 显示 "DeepSeek Account"
      'deepseek-account': ['DeepSeek Account', 'DeepSeek 账号'],
      'deepseek-official': ['DeepSeek'],
    };
    function tagSettingsProviderCards() {
      // 卡片是 li.zGbnIq_rowCard（诊断9 实测；不带标签限定防宿主改标签名）
      const cards = document.querySelectorAll('[class*="rowCard"]');
      if (!cards.length) return;
      cards.forEach((card) => {
        const name = ((card.querySelector('span[class*="rowName"]') || {}).textContent || '').trim();
        let tag = '';
        for (const [id, names] of Object.entries(PROVIDER_CARD_NAMES)) {
          if (names.indexOf(name) !== -1) { tag = id; break; }
        }
        if (tag) card.setAttribute(CARD_HIDE_ATTR, tag);
        else if (card.hasAttribute(CARD_HIDE_ATTR)) card.removeAttribute(CARD_HIDE_ATTR);
      });
    }
    // 卡片由 React 渲染（进设置页/切页签才挂载），常驻 MutationObserver + rAF 节流
    // 补打标；扫描只查 [class*=rowCard]，无卡片即刻返回，流式输出期间开销可忽略。
    let cardTagScheduled = false;
    function scheduleTagProviderCards() {
      if (cardTagScheduled) return;
      cardTagScheduled = true;
      requestAnimationFrame(() => {
        cardTagScheduled = false;
        tagSettingsProviderCards();
      });
    }
    let cardTagObserver = null;
    function ensureCardTagObserver() {
      if (cardTagObserver || typeof MutationObserver === 'undefined' || !document.body) return;
      cardTagObserver = new MutationObserver(scheduleTagProviderCards);
      cardTagObserver.observe(document.body, { childList: true, subtree: true });
    }
    function modelHideRuleText() {
      const rules = [];
      if (readBoolPref(PREF_KEYS.hideAccountModels, false)) {
        rules.push('[class*="_7KE1Ra_groups"] section[data-menu-group]:has([data-provider-id="deepseek-account"])');
        rules.push(`[class*="rowCard"][${CARD_HIDE_ATTR}="deepseek-account"]`);
      }
      if (readBoolPref(PREF_KEYS.hideOfficialModels, false)) {
        rules.push('[class*="_7KE1Ra_groups"] section[data-menu-group]:has([data-provider-id="deepseek-official"])');
        rules.push(`[class*="rowCard"][${CARD_HIDE_ATTR}="deepseek-official"]`);
      }
      if (!rules.length) return '';
      return `${rules.map((s) => `${s}{display:none !important}`).join('\n')}\n`;
    }
    function syncModelHide() {
      if (typeof document === 'undefined') return;
      tagSettingsProviderCards();
      ensureCardTagObserver();
      const css = modelHideRuleText();
      let el = document.getElementById(MODEL_HIDE_STYLE_ID);
      if (!css) {
        if (el) el.remove();
        return;
      }
      if (!el) {
        el = document.createElement('style');
        el.id = MODEL_HIDE_STYLE_ID;
        document.head.appendChild(el);
      }
      if (el.textContent !== css) el.textContent = css;
    }
    prefListeners.add(syncModelHide);

    // 运行中动效样式：根元素挂 data-dsk-spin，纯 CSS 据此切换 9 种外观（见 STYLE_TEXT 的 spin 段）。
    // 单一入口：所有插件自绘 spinner 都走 IconSpinner（唯一绘制点），宿主侧栏状态点靠同一属性 CSS 覆盖。
    const SPIN_STYLE_ATTR = 'data-dsk-spin';
    const SPIN_STYLE_KEYS = ['dual', 'ring', 'halo', 'orig', 'beads', 'gap', 'comet', 'breath', 'sweep', 'pulse'];
    const SPIN_STYLE_DEFAULT = 'dual';
    function currentSpinStyle() {
      const v = readPref(PREF_KEYS.spinStyle, SPIN_STYLE_DEFAULT);
      return SPIN_STYLE_KEYS.includes(v) ? v : SPIN_STYLE_DEFAULT;
    }
    function syncSpinStyle() {
      if (typeof document === 'undefined') return;
      try { document.documentElement.setAttribute(SPIN_STYLE_ATTR, currentSpinStyle()); } catch { /* ignore */ }
    }
    prefListeners.add(syncSpinStyle);

    // 激活页签样式（设置项 themeTabStyle）：根元素挂 data-dsk-tab，纯 CSS 切换 7 档外观
    // （玻璃凸起=默认，叠在基础 .is-active 规则上；其余档在 STYLE_TEXT 里覆盖同一套声明，设置页预览卡复用）。
    const TAB_STYLE_ATTR = 'data-dsk-tab';
    const TAB_STYLE_KEYS = ['glass', 'glass-thin', 'pill', 'underline', 'outline', 'solid', 'top'];
    const TAB_STYLE_DEFAULT = 'glass';
    function currentTabStyle() {
      const v = readPref(PREF_KEYS.themeTabStyle, TAB_STYLE_DEFAULT);
      return TAB_STYLE_KEYS.includes(v) ? v : TAB_STYLE_DEFAULT;
    }
    function syncTabStyle() {
      if (typeof document === 'undefined') return;
      try { document.documentElement.setAttribute(TAB_STYLE_ATTR, currentTabStyle()); } catch { /* ignore */ }
    }
    prefListeners.add(syncTabStyle);
