/* ============================================================================
 * 统一主题通知总线（唯一发布/订阅出口）
 *
 * 为什么需要它：历史上主题变更后由各处自行 emitPref / 自听 DOM 属性 / 常驻轮询
 * 触发对比度守卫，导致深浅切换时守卫拿到旧主题残留、出现黑字压深底或白光晕。
 *
 * 纪律：
 *  1. 全仓唯一通知 key 定义处 = EVENT_KEYS（冻结对象）。任何发布/订阅都必须
 *     引用常量，禁止手写字符串事件名，避免拼错、重复造 key、重复发布订阅。
 *  2. publish / subscribe 内部校验 key 必须属于 EVENT_KEYS 的值，否则拒绝，
 *     从机制上杜绝散落魔法字符串。
 *  3. 内部自动合并：APPEARANCE / PREF / DRAFT 任一到达后，先更新快照、重跑
 *     主题层重绘，再在同一调用栈末尾发 CHANGED，让所有守卫 immediate 刷新。
 *
 * 谁发布：00-base.js 的 onAppearanceModeChange / emitDraft / writePref。
 * 谁订阅：所有对比度守卫与主题刷新链（统一 subscribe(EVENT_KEYS.CHANGED, ...)）。
 * ============================================================================ */
const ThemeBus = (() => {
  const EVENT_KEYS = Object.freeze({
    APPEARANCE: 'cockpit:theme:appearance', // 系统深浅 / 宿主外观变化
    PREF: 'cockpit:theme:pref',             // 单个设置项变化（payload.key）
    DRAFT: 'cockpit:theme:draft',           // 设置页草稿变动（即时预览）
    CHANGED: 'cockpit:theme:changed',       // 合并后的统一重绘信号（守卫只订这个）
  });
  const VALID_KEYS = new Set(Object.values(EVENT_KEYS));
  const listeners = new Map(Object.values(EVENT_KEYS).map((k) => [k, new Set()]));
  // 合并调度：同一调用栈内多次 publish 只发一次 CHANGED，避免重复重绘风暴
  let pending = false;
  let flushScheduled = false;

  function assertKey(key) {
    if (!VALID_KEYS.has(key)) {
      throw new Error(`[cockpit-theme] unknown event key: ${String(key)}; use EVENT_KEYS constant`);
    }
  }

  function publish(key, payload) {
    assertKey(key);
    for (const fn of listeners.get(key)) {
      try { fn(payload); } catch (e) { console.warn('[cockpit-theme] listener failed:', e?.message ?? e); }
    }
    // APPEARANCE / PREF / DRAFT 自动汇聚成 CHANGED；CHANGED 自身不再递归
    if (key !== EVENT_KEYS.CHANGED) {
      pending = true;
      scheduleFlush();
    }
  }

  function scheduleFlush() {
    if (flushScheduled) return;
    flushScheduled = true;
    // 同步微任务合并同一栈内的多次写入，同时保证守卫在本次变化后立刻拿到新状态
    Promise.resolve().then(() => {
      flushScheduled = false;
      if (!pending) return;
      pending = false;
      publish(EVENT_KEYS.CHANGED);
    });
  }

  function subscribe(key, fn) {
    assertKey(key);
    if (typeof fn !== 'function') return () => {};
    listeners.get(key).add(fn);
    return () => { listeners.get(key).delete(fn); };
  }

  return Object.freeze({ EVENT_KEYS, publish, subscribe });
})();
