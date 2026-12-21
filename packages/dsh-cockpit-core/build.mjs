import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const coreDir = join(here, 'src/core');
const sharedDir = join(here, 'src/shared');
// core 数字分片（09.js 陈旧样式副本已删，样式以 shared/styles.js 为单源）
const coreFiles = readdirSync(coreDir)
  .filter((f) => /^\d+\.js$/.test(f) && f !== '09.js')
  .sort((a, b) => parseInt(a, 10) - parseInt(b, 10))
  .map((f) => join(coreDir, f));
// 跨子包共用件（styles/icons/rows），按文件名排序；必须排在 core 数字分片之后
// （共用件引用 core 的 h / t / usePref 等，函数声明提升 + 调用时已定义）
const sharedFiles = existsSync(sharedDir)
  ? readdirSync(sharedDir)
      .filter((f) => /^[\w-]+\.js$/.test(f))
      .sort()
      .map((f) => join(sharedDir, f))
  : [];
const parts = [...coreFiles, ...sharedFiles].map((p) => readFileSync(p, 'utf8').replace(/\n$/, ''));

const header = `window.__ModuleLoader__.load({\n  id: 'dsh-cockpit-core',\n  factory(require) {\n`;
const footer = `
    // core 独立 bundle 兜底：startStateSync（core/07.js）会调 normalizeBubbleMaterial，
    // 但该函数定义在元包 features/27.js（bubble 材质迁移，非 core 职责）。
    // 元包场景 core 与 features 同 factory 作用域，调的是真函数；独立 feature 包只有 core，
    // 这里用空函数兜底（函数声明提升到 factory 顶部），避免 ReferenceError。
    // 注意：此兜底只在 core 的 build.mjs footer 里，meta 拼接的是 src/core 原分片，不受影响。
    function normalizeBubbleMaterial() { /* no-op: bubble 迁移属 composer 包职责 */ }

    // core 独立 bundle 兜底：core/07.js 的 readPref 对 APPEARANCE_KEYS 会调
    // effectiveDark()→hostThemeIsDark()，但该函数定义在元包 features/16.js；
    // 独立 feature 包没有它 → readPref 抛 ReferenceError 被 catch 吞掉 → 永远返回 fallback
    // （设置页开关读不到 state 里的值）。这里补一份同逻辑兜底（与元包一致：读宿主 data 属性 + color-scheme）。
    function hostThemeIsDark() {
      try {
        const src = document.documentElement.getAttribute('data-ds-theme-source');
        if (src === 'dark') return true;
        if (src === 'light') return false;
      } catch (_) {}
      try { if (document.body && document.body.hasAttribute('data-ds-dark-theme')) return true; } catch (_) {}
      try {
        const cs = getComputedStyle(document.documentElement).colorScheme || '';
        if (cs.includes('dark')) return true;
        if (cs.includes('light')) return false;
      } catch (_) {}
      return false;
    }

    // 子包 head slot 幂等认领：globalThis 级 Set，core 单装/多实例都不撞。
    // 子包传第 3 参 = 执行真实注册的 thunk（各包 ctx.slots.inject/register 签名不同，
    // 由子包自己包成闭包），core 只负责去重 + 调 thunk，不碰 register 真实签名。
    // fallback：旧 core 无此 API 时子包直接调自己的 thunk（见各包 claimSlot helper）。
    function claimHeadSlot(ctx, id, registerThunk, owner) {
      let claims = null;
      try {
        claims = globalThis.__dshCockpitSlotClaims;
        if (!claims) claims = globalThis.__dshCockpitSlotClaims = new Set();
        if (claims.has(id)) return false;
        claims.add(id);
        try {
          const owners = globalThis.__dshCockpitSlotClaimOwners
            || (globalThis.__dshCockpitSlotClaimOwners = {});
          owners[id] = owner;
        } catch (_) { /* owner 记录失败不影响注册 */ }
      } catch (_) {
        claims = null; // globalThis 不可用时退化为不设防，仍尝试注册
      }
      try {
        registerThunk();
        // 插件 fiber 卸载时释放认领：同一页面内重载子包不会因 Set 残留而丢 slot。
        try {
          if (ctx && typeof ctx.effect === 'function') {
            ctx.effect(() => () => { if (claims) { try { claims.delete(id); } catch (_) {} } }, 'dsh-cockpit: claim release ' + id);
          }
        } catch (_) { /* ignore */ }
        return true;
      } catch (e) {
        if (claims) { try { claims.delete(id); } catch (_) {} }
        console.warn(LOG, 'claimHeadSlot register failed:', id, 'owner:', owner, e && e.message ? e.message : e);
        return false;
      }
    }

    // 公共运行时导出给 feature 包（通过 ctx.inject(['cockpitCore']) 取）
    const cockpitCoreApi = {
      version: '0.1.0',
      NS, SERVICE, LOG, PREF_KEYS, PREF_PREFIX, EXT_PREFIX, APPEARANCE_KEYS,
      NAV_MASTER_KEYS, NAV_MASTER_DEFAULTS, setNavMaster, normalizeNavMasters,
      OVERLAY_TOP_Z, QV_BTN_ORDER, STRINGS,
      React, ReactDOM, h, useState, useEffect, useLayoutEffect, useRef, useId, useCallback, t,
      readPref, writePref, readBoolPref, usePref, lsGetItem, lsSetItem, lsRemoveItem, lsScopedKey,
      portal, relativeTime, timeLabel, readService, unwrapRemote, jsonCodec,
      installStyles,
      // 数据 store（原 features/11.js，已并入 core/10.js）：nav/search/rail/suite 共用同一实例。
      store, useStoreData, useSourceSnapshot, mainViewSessionId, owningWorkspaceId, recentWorkspaceIdOf,
      cockpitExtensions, openSession, openWorkspace, addWorkspace, startSessionIn, viewSessionStore,
      subscribePref(fn) { prefListeners.add(fn); return () => prefListeners.delete(fn); },
      claimHeadSlot,
      TYPERT_REMOTE, typertSpec,
      // 批次2：跨子包共用件 + 注册表门面（子包通过 core.Icons/core.Rows 取，不再自带副本）
      Icons: cockpitIcons,
      Rows: cockpitRows,
      Sections: cockpitSections,
      Strings: cockpitStrings,
      hooks: cockpitHooks,
      get face() { return cockpitRegistry.face; },
      get suitePresent() { return cockpitRegistry.suitePresent; },
    };
    return {
      inject: ['slots'],
      apply(ctx) {
        try {
          // core 自带基础样式：feature 包单独安装时也有宿主同款外观（installStyles 幂等，与聚合包重复注入无副作用）。
          installStyles();
        } catch (e) {
          console.warn(LOG, 'install base styles failed:', e?.message ?? e);
        }
        try {
          if (ctx && typeof ctx.provide === 'function') ctx.provide('cockpitCore', cockpitCoreApi);
        } catch (e) {
          console.warn(LOG, 'provide cockpitCore failed:', e?.message ?? e);
        }
        try { window.__dshCockpitCore = cockpitCoreApi; } catch (e) { /* ignore */ }
        // 状态同步是 core 的公共职责：元包在 features/40.js 内联调用 startStateSync，
        // 但独立安装 feature 包时（只有 core，没有元包装配层）没人调 → stateFace 一直为 null
        // → writePref 的 queueStatePatch 直接 return → pref 永不落盘（刷新即丢）。
        // 这里由 core 自己 mount remote 并拉起；全局标志防止与元包重复 mount/sync。
        try {
          if (!window.__dshCockpitCoreStateSyncStarted) {
            window.__dshCockpitCoreStateSyncStarted = true;
            void (async () => {
              // 两段式（照 autoresume 包）：先注入 remote 并 mount 命名空间，再注入 remote.<NS> 拿 face。
              // 一次注入 remote.NS 会死锁——namespace 要 mount 后才存在。
              try {
                await ctx.inject(['remote'], async (rctx) => {
                  const remote = rctx && rctx.remote;
                  if (!remote || typeof remote.$mount !== 'function') return;
                  let dispose = null;
                  // 与元包同一条降级链：宿主没重启时缺新增 RPC，全量 $mount 会 validateContribution
                  // 失败 → 整条插件不激活。按缺失能力逐级剔除，保证 core 的状态同步照常起来。
                  try {
                    dispose = await remote.$mount(TYPERT_REMOTE);
                  } catch (e) {
                    console.warn(LOG, 'core remote mount failed, try without gallery RPC:', e?.message ?? e);
                    try {
                      dispose = await remote.$mount(TYPERT_REMOTE_NO_GALLERY);
                    } catch (e1) {
                      console.warn(LOG, 'core remote mount without gallery failed, also drop reorder RPC:', e1?.message ?? e1);
                      try {
                        dispose = await remote.$mount(TYPERT_REMOTE_NO_GALLERY_NO_REORDER);
                      } catch (e2) {
                        console.warn(LOG, 'core remote mount still failed, fallback to minimal:', e2?.message ?? e2);
                        try {
                          dispose = await remote.$mount(TYPERT_REMOTE_NO_GALLERY_MIN);
                        } catch (e3) {
                          console.warn(LOG, 'core remote mount failed, state sync skipped:', e3?.message ?? e3);
                          return;
                        }
                      }
                    }
                  }
                  if (dispose && typeof ctx.effect === 'function') {
                    try { ctx.effect(() => () => { void dispose(); }, 'dsh-cockpit-core remote'); } catch (_) { /* ignore */ }
                  }
                  await ctx.inject(['remote', 'remote.' + NS], (r2) => {
                    const face = r2 && r2.remote ? r2.remote[NS] : null;
                    if (face) {
                      // 单一 mount 源：core 已 mount 该 namespace，feature 包不要再 $mount（会报 already mounted），
                      // 而是从这里复用同一个 face（getState/patchState/getAutoResumeConfig 等 RPC 都在上面）。
                      try { window.__dshCockpitCoreFace = face; } catch (_) { /* ignore */ }
                      void startStateSync(face);
                      cockpitRegistry.face = face;
                    }
                  });
                });
              } catch (e) {
                console.warn(LOG, 'core state sync inject failed:', e?.message ?? e);
              }
            })();
          }
        } catch (e) {
          console.warn(LOG, 'core state sync setup failed:', e?.message ?? e);
        }
      },
    };
  },
});
`;
const out = header + parts.join('\n') + footer;
mkdirSync(join(here, 'lib'), { recursive: true });
writeFileSync(join(here, 'lib/client.js'), out);
console.log('[core-build] lib/client.js', out.length, 'units; parts', parts.length);
