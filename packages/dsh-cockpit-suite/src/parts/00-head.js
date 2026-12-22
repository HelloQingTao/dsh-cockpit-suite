/**
 * dsh-cockpit — Client half（Web UI 半）。
 *
 * 五个 slot 挂点（全部 replaceRisk:none，0.2.1-rc.4 实测）：
 *   1. conversation.header.leading           — 标题栏左侧组合「📁 工作区名 /」：工作区名下拉切换工作区
 *   2. conversation.session.header.actions   — 会话名右侧的「⌄」：下拉切换会话（宿主画的会话标题本身也可点）
 *                                              ＋ 标题栏次要项收起按钮（「智能体团队 / 标准模式」→ 竖向下拉）
 *   3. conversation.session.header.utilities — 任务胶囊的挂载位（本体 portal 到第二行，这里只留隐藏占位）
 *   4. settings.section                      — 设置页：功能启停 + 三个显示开关
 *
 * 浮层一律 portal 到 body：宿主标题栏第一行是 container-type:inline-size 容器，
 * layout containment 会让它成为内部 position:fixed 的包含块 —— 视口坐标全错（偏移/宽度失真）。
 *
 * 另有一处「顶替」：conversation.input.dock 的 id 'todo'（官方 TodoDock）——
 * 复用 shipped id 即占据该格（list 槽按 id 去重；同 id 同 priority 会抛错，
 * 必须用更低的 priority 抢占，宿主提示 register at a different priority to shadow it），
 * 开关关闭时注销条目把该格还给官方。
 *
 * 数据与动作：
 *   - 工作区/会话清单：优先官方 client store（ctx.get('workspaces').list /
 *     ctx.get('sessions').list，与侧栏同源：items 顺序=侧栏排序、会话标题与
 *     pinned/运行态一致、retainedBy.mainView 判定当前会话）；store 不可用时
 *     回落 face.map()（host 半 workspaceRegistry/sessionQuery 供数）。
 *   - 切换动作：readService(ctx,'uiWorkspace').openWorkspace(id) / openSession(id)
 *     （idea-bridge client.js:748 已实证的官方调用路径）。
 *   - 开关与胶囊形态记忆走 localStorage（prefs），改动即时生效：组件订阅 prefs，
 *     关闭时 render null，slot 注册保持常驻（零刷新启停）。
 *
 * 关键约束（全部来自冻结契约/踩坑记录）：
 * - 只依赖 factory 的 require('react')，不 require 任何 @deepseek-ai/* 包。
 * - typert spec：同一 invocation 里每个参数的 wire 字段名必须互不相同；字段缺失会让
 *   整条插件在 $mount 时被 validateContribution 判失败（web boot: entry did not activate）。
 * - map 是零参数方法，宿主半的 map() 也不接受位置参数。
 * - 另有一处 DOM 级副作用（侧栏收起清轨）：不占 slot，设置页第 7 个开关启停，
 *   关闭/卸载时还原宿主 grid 内联样式；检测到独立 dsh-rail-zero 在场则整体让位。
 * - 会话底色（功能 E）：PREF_KEYS.tintMap 存 sessionId→色号/hex，行内 CSS 变量染色；
 *   动态色绝不写进 STYLE_TEXT；两个官方 sidebar.* 行级 slot 供左侧栏色点/设色菜单。
 */

window.__ModuleLoader__.load({
  id: 'dsh-cockpit-suite',
  factory(require) {
    // 时序无关的在位标志：factory 先于所有插件 apply 执行（core/07.js 的
    // startStateSync 在 apply 期能调到本 factory 的 normalizeBubbleMaterial 已实证）。
    // 子包让位判据据此判断"suite 已装载且会装配"，不受 core/search/autoresume/suite
    // 之间的 client.js 激活顺序影响；未装 suite 时本标志不存在，子包照常独立注册。
    window.__dshCockpitSuitePresent = true;
    // suite 装配兜底：startStateSync（core/07.js）会调 normalizeBubbleMaterial，
    // 但该函数定义在元包 features/27.js（气泡材质迁移），已下沉给 theme 子包。
    // core 独立 bundle 在 build footer 有 no-op 兜底；suite 拼接的是 core 原分片，
    // 闭包补回只扫 feat 残余不覆盖 coreParts，故这里补同款 no-op，避免
    // ReferenceError 中断 startStateSync 后续的状态同步链。气泡迁移属子包职责。
    function normalizeBubbleMaterial() { /* no-op: bubble 迁移属 theme 子包职责 */ }
    const __COCKPIT_VERSION__ = "0.3.0"; // 由 build.mjs 从 package.json 注入
    const React = require('react');
    const { createElement: h, useState, useEffect, useLayoutEffect, useRef, useId, useCallback } = React;

    const NS = 'dsh-cockpit';
    const SERVICE = 'CockpitService';
    const LOG = `[${NS}]`;

    // 模块级保存 host ctx：navArrows / 历史消息等纯 DOM 能力在 factory 作用域里，
    // 拿不到 apply(ctx) 注入的服务；在 apply 里赋值后即可 readService(moduleCtx,'sessions') 读会话事件源。
    let moduleCtx = null;

    // 队列行注入按钮统一按此顺序排（左→右）：盾 → 分叉 → 播放 → 取回 → 宿主原生按钮。
    // 这三个按钮各由独立 useEffect 注入，不能各插 actions.firstChild（顺序会随 effect
    // 执行/重跑次序乱跳）；改为按目标顺序找「排在自己后面且已存在的注入按钮」作锚点，
    // 没有则插到第一个宿主原生按钮前 —— 任意插入次序都收敛成同一顺序。
    const QV_BTN_ORDER = ['mark', 'fork', 'run', 'pull'];
    const insertQvAction = (actions, btn, myKey) => {
      const myIdx = QV_BTN_ORDER.indexOf(myKey);
      let anchor = null;
      for (let i = myIdx + 1; i < QV_BTN_ORDER.length && !anchor; i += 1) {
        anchor = actions.querySelector(`[data-${NS}-qv-${QV_BTN_ORDER[i]}]`);
      }
      if (!anchor) {
        anchor = Array.from(actions.querySelectorAll('button')).find(
          (b) => !QV_BTN_ORDER.some((k) => b.hasAttribute(`data-${NS}-qv-${k}`))) || null;
      }
      actions.insertBefore(btn, anchor);
    };

    // 置顶层：任务胶囊是 body 级浮层且用了极高 z-index(2147482000)，会把本插件自己的
    // 菜单类浮层（标签右键菜单 .tabmenu=1300 / 会话下拉·收纳 .pop=1100）压在下面。
    // 统一把所有「菜单/二级弹层」抬到胶囊之上，保证会话标签右键菜单、右上角会话收纳/
    // 全部标签页、会话下拉等弹框永远显示在最顶层，不再被胶囊遮挡。
    const OVERLAY_TOP_Z = 2147483000;

    // react-dom 只用于把浮层挂到 body：
    //   宿主标题栏第一行是 container-type:inline-size 容器，layout containment 会让它
    //   成为内部 position:fixed 的包含块 —— 视口坐标全部算错（弹层偏移、宽度失真），
    //   所以浮层一律 portal 到 body（宿主自己的「更多」菜单也是这么做的）。
    let ReactDOM = null;
    try {
      ReactDOM = require('react-dom');
    } catch (e) {
      console.warn(LOG, 'react-dom unavailable — 浮层留在原地渲染:', e?.message ?? e);
    }

