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
