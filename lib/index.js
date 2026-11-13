/**
 * dsh-cockpit — Host half（宿主半）。
 *
 * 职责单一：把宿主的「工作区 + 会话」权威数据供出来，供 client 半的
 * 左侧导航（会话标题旁的工作区/会话快切）使用。
 *
 *   client 半：lib/client.js —— 经 ctx.remote['dsh-cockpit'].map() 调本文件。
 *
 * 数据来源（0.2.1-rc.2 实测）：
 * - workspaceRegistry.list() → WorkspaceView{workspaceId, path, title, sessionIds}
 *   （client 侧 workspaces 服务没有 list，只有 create/rename/delete 等写操作，
 *   所以清单必须由 host 半供数 —— dsh-idea-bridge S55 同款架构。）
 *
 * 关键约束（全部来自 dsh-idea-bridge 踩过的坑）：
 * - RPC 服务只在协议包真的解析到时才注册：拿不到基类就「假装注册成功」会让
 *   client 半永远 pending，web boot 直接报 "entry did not activate"。
 * - typert 协议包 0.2.1-rc.2 起不再导出 ./remote-methods 子路径，但协议本身
 *   仍是字符串键 + {version:1, methods:[...]} 结构，本地重建即可。
 * - 版本只有一个来源：package.json。本文件是 ESM，作用域里没有 require，
 *   必须走 createRequire（裸 require('./package.json') 会在加载时抛
 *   ReferenceError，整条插件 failed）。
 */

import { createRequire } from 'node:module';

import { searchContent, searchNames } from './search.js';
import { createAutoResume } from './auto-resume.js';

const require_ = createRequire(import.meta.url);

/** zod 供 typert 参数 codec；解析不到就降级成空 create（运行时跳过校验）。 */
let zod = null;
try {
  zod = require_('zod');
} catch {
  try {
    // 从协议包的位置解析（插件目录树里没有 zod 时的兜底）
    zod = createRequire(require_.resolve('@deepseek-ai/dsh-typert-protocol'))('zod');
  } catch {
    zod = null;
  }
}
const zString = () => (zod ? zod.z.string() : undefined);
const zBoolean = () => (zod ? zod.z.boolean() : undefined);
const zNumber = () => (zod ? zod.z.number().int() : undefined);

const PACKAGE_NAME = 'dsh-cockpit';
const SERVICE_NAME = 'CockpitService';
const PLUGIN_VERSION = require_('../package.json').version;

/** 与 @deepseek-ai/dsh-typert-protocol 内部常量同值 */
const REMOTE_METHOD_DESCRIPTOR = '@deepseek-ai/dsh-typert-protocol/remote-methods';

/** TypertRemoteService：能拿到就用官方基类，拿不到就降级（此时不注册 RPC 服务）。 */
let TypertRemoteService;
try {
  TypertRemoteService = (await import('@deepseek-ai/dsh-typert-protocol')).TypertRemoteService;
} catch {
  try {
    TypertRemoteService = (await import('dsh-typert-protocol')).TypertRemoteService;
  } catch {
    TypertRemoteService = undefined;
  }
}

const RemoteServiceBase = TypertRemoteService ?? class {};

/** 给原型打 Remote 方法标记（等价于 TS 装饰器编译产物）。 */
function markRemoteMethods(prototype, methods) {
  Object.defineProperty(prototype, REMOTE_METHOD_DESCRIPTOR, {
    configurable: true,
    value: Object.freeze({
      version: 1,
      methods: Object.freeze(
        methods.map((m) => Object.freeze({ method: m, invocation: Object.freeze({ kind: 'direct' }) })),
      ),
    }),
  });
}

/**
 * 安全解析宿主服务：服务不存在 / 未就绪时 resolve 可能抛错，静默返回 null，
 * 不能让插件起不来。
 *
 * @param {object} ctx - cordis 上下文。
 * @param {string} key - 服务名（workspaceRegistry 等）。
 * @returns {object|null}
 */
function safeResolveService(ctx, key) {
  try {
    const svc = ctx?.resolve?.(key);
    if (svc != null) return svc;
  } catch {
    // 服务未注册：走属性读兜底
  }
  try {
    return ctx?.[key] ?? null;
  } catch {
    return null;
  }
}

/** 由 apply 设置的供数器；Service 方法只读这个闭包。 */
let providers = null;

/** 自动继续模块（重启自动继续 + 限流自动继续 + 异常中断自动继续）；apply 时创建。 */
let autoResume = null;

/**
 * 组装宿主半供数器：把 workspaceRegistry / sessionQuery 的宿主数据归一化成
 * {id, path, title, sessionIds} / {id, cwd, live, persisted} 行。
 * 服务缺失时对应 provider 为 null，client 半回退。
 *
 * @param {object} ctx - cordis 上下文（apply 的顶层 ctx）。
 * @returns {{workspaces: Function|null, sessions: Function|null}}
 */
function buildProviders(ctx) {
  const registry = safeResolveService(ctx, 'workspaceRegistry');
  const sessionQuery = safeResolveService(ctx, 'sessionQuery');
  const out = { workspaces: null, sessions: null };
  if (registry && typeof registry.list === 'function') {
    out.workspaces = () =>
      (registry.list() ?? []).map((w) => ({
        id: String(w?.workspaceId ?? w?.id ?? ''),
        path: typeof w?.path === 'string' ? w.path : typeof w?.cwd === 'string' ? w.cwd : '',
        title: typeof w?.title === 'string' ? w.title : '',
        sessionIds: Array.isArray(w?.sessionIds) ? w.sessionIds.map((s) => String(s)) : [],
      }));
  }
  if (sessionQuery && typeof sessionQuery.listSessions === 'function') {
    out.sessions = async () => {
      const records = await sessionQuery.listSessions();
      return (Array.isArray(records) ? records : []).map((r) => ({
        id: String(r?.header?.id ?? ''),
        cwd: typeof r?.header?.cwd === 'string' ? r.header.cwd : '',
        live: r?.live === true,
        persisted: r?.persisted === true,
      }));
    };
  }
  return out;
}

/**
 * 运行态 RPC 服务：client 半经 ctx.remote['dsh-cockpit'] 调用。
 */
class CockpitService extends RemoteServiceBase {
  static inject = ['workspaceRegistry', 'sessionQuery'];

  constructor(ctx) {
    super(ctx, SERVICE_NAME, { namespace: PACKAGE_NAME });
    this._ckCtx = ctx;
  }

  /**
   * 工作区 + 会话清单。零参数；sessions 部分异步补齐，永不 throw，异常折进返回值。
   *
   * @returns {Promise<{ok: boolean, version: string, workspaces: Array<{id: string, path: string, title: string, sessionIds: string[]}>, sessions: Array<{id: string, cwd: string, live: boolean, persisted: boolean}>|null, reason?: string}>}
   */
  async map() {
    const ctx = this._ckCtx ?? this.ctx ?? null;
    const registry = (ctx && ctx.workspaceRegistry) || null;
    const query = (ctx && ctx.sessionQuery) || null;
    if (!registry || typeof registry.list !== 'function') {
      console.warn(`[${PACKAGE_NAME}] workspaceRegistry unavailable`);
      return { ok: false, version: PLUGIN_VERSION, workspaces: [], sessions: null, reason: 'workspaceRegistry unavailable' };
    }
    try {
      const raw = await Promise.resolve(registry.list()) ?? [];
      const workspaces = raw.map((w) => ({
        id: String(w?.workspaceId ?? w?.id ?? ''),
        path: typeof w?.path === 'string' ? w.path : typeof w?.cwd === 'string' ? w.cwd : '',
        title: typeof w?.title === 'string' ? w.title : '',
        sessionIds: Array.isArray(w?.sessionIds) ? w.sessionIds.map((s) => String(s)) : [],
      }));
      let sessions = null;
      if (query && typeof query.listSessions === 'function') {
        try {
          const records = (await query.listSessions()) ?? [];
          sessions = records.map((r) => ({
            id: String(r?.header?.id ?? r?.id ?? ''),
            cwd: typeof r?.header?.cwd === 'string' ? r.header.cwd : '',
            live: r?.live === true,
            persisted: r?.persisted === true,
            title: '',
          }));
          // 标题：readTitleSnapshots(ids) → [{status:'fulfilled', value:{session, title}}]
          // 标题缺失时客户端回退 basename(cwd)。
          if (typeof query.readTitleSnapshots === 'function' && sessions.length > 0) {
            try {
              const snaps = (await query.readTitleSnapshots(sessions.map((s) => s.id))) ?? [];
              snaps.forEach((snap, i) => {
                if (snap?.status === 'fulfilled' && typeof snap.value?.title === 'string') {
                  sessions[i].title = snap.value.title;
                }
              });
            } catch (error) {
              console.warn(`[${PACKAGE_NAME}] readTitleSnapshots failed:`, error?.message ?? error);
            }
          }
        } catch (error) {
          console.warn(`[${PACKAGE_NAME}] sessionQuery.listSessions failed:`, error?.message ?? error);
          sessions = null;
        }
      }
      return { ok: true, version: PLUGIN_VERSION, workspaces, sessions };
    } catch (error) {
      return {
        ok: false,
        version: PLUGIN_VERSION,
        workspaces: [],
        sessions: null,
        reason: error instanceof Error ? error.message : String(error),
      };
    }
  }
  /**
   * 全工作区内容搜索（IDEA Find in Files 平替）。
   *
   * @param {string} root - 工作区根（绝对路径）。
   * @param {string} query - 搜索词。
   * @param {boolean} caseSensitive - 是否区分大小写。
   * @param {number} limit - 结果上限（默认 50，钳到 100）。
   * @returns {Promise<{ok: boolean, results: Array<{path: string, line: number, text: string}>, truncated: boolean, scanned?: number, reason?: string}>}
   */
  async searchContent(root, query, caseSensitive, limit) {
    if (typeof root !== 'string' || !root) {
      return { ok: false, results: [], truncated: false, reason: 'root required' };
    }
    const capped = Math.min(Math.max(Number(limit) || 50, 1), 100);
    try {
      return {
        ok: true,
        ...(await searchContent(root, String(query ?? ''), caseSensitive === true, capped)),
      };
    } catch (error) {
      return {
        ok: false,
        results: [],
        truncated: false,
        reason: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /**
   * 全工作区文件名搜索；query 空 = 最近修改文件（mtime 降序）。
   *
   * @param {string} root - 工作区根（绝对路径）。
   * @param {string} query - 搜索词。
   * @param {number} limit - 结果上限（默认 50，钳到 100）。
   * @returns {Promise<{ok: boolean, results: string[], truncated: boolean, reason?: string}>}
   */
  async searchNames(root, query, limit) {
    if (typeof root !== 'string' || !root) {
      return { ok: false, results: [], truncated: false, reason: 'root required' };
    }
    const capped = Math.min(Math.max(Number(limit) || 50, 1), 100);
    try {
      return {
        ok: true,
        ...(await searchNames(root, String(query ?? ''), capped)),
      };
    } catch (error) {
      return {
        ok: false,
        results: [],
        truncated: false,
        reason: error instanceof Error ? error.message : String(error),
      };
    }
  }

  /**
   * 读自动继续配置（重启自动继续 + 限流自动继续 + 异常中断自动继续）。零参数。
   *
   * @returns {Promise<{ok: boolean, config?: object, reason?: string}>}
   */
  async getAutoResumeConfig() {
    try {
      // rebuilt=true 表示本次进程启动时配置文件缺失、被自动补成了默认模板，
      // 客户端据此把本机 UI 上次保存的设置回灌，避免用户设置被默认值覆盖。
      // totalBytes/capacity/initial 是本机内存画像 + 恢复计划，设置页据此显示
      // 「将根据系统负载自动拉起会话，最多 N 个」这类动态说明。
      const profile = autoResume.memoryProfile?.() ?? {};
      return {
        ok: true,
        config: await autoResume.config(),
        rebuilt: autoResume.wasAutoCreated?.() === true,
        totalBytes: profile.totalBytes,
        capacity: profile.capacity,
        initial: profile.initial,
      };
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : String(error) };
    }
  }

  /**
   * 保存自动继续配置补丁。patch 经 JSON 字符串传（typert 位置参数对 plain
   * object 的 codec 依赖 zod 可用性，字符串最稳）。
   *
   * @param {string} patchJson - JSON 编码的部分配置，如 {"restart":{"enabled":true}}。
   * @returns {Promise<{ok: boolean, config?: object, reason?: string}>}
   */
  async saveAutoResumeConfig(patchJson) {
    let patch;
    try {
      patch = JSON.parse(String(patchJson ?? '{}'));
    } catch (error) {
      return { ok: false, reason: `patch 不是合法 JSON: ${error instanceof Error ? error.message : String(error)}` };
    }
    return autoResume.saveConfig(patch);
  }
}

markRemoteMethods(CockpitService.prototype, [
  'map',
  'searchContent',
  'searchNames',
  'getAutoResumeConfig',
  'saveAutoResumeConfig',
]);

export const inject = ['webServer'];

/**
 * 插件入口。
 *
 * @param {object} ctx - cordis 上下文。
 */
export async function apply(ctx) {
  providers = buildProviders(ctx);

  // 自动继续模块：配置读 / RPC 写 + 启动扫描 + 限流监听。失败只降级不影响主功能。
  try {
    autoResume = createAutoResume(ctx);
    await autoResume.start();
    ctx.effect(() => autoResume.dispose(), 'dsh-cockpit auto-resume');
    // sessionQuery / agents 跨 scope 拿不到（实测 ctx.resolve 30s 后仍 undefined，
    // ctx.agents 属性访问直接 throw）——用 cordis inject 等服务装配后回调注入。
    ctx.inject?.(['sessionQuery', 'agents', 'agentDefaultModel'], (subCtx) => {
      const query = subCtx?.sessionQuery;
      const agents = subCtx?.agents;
      const model = subCtx?.agentDefaultModel;
      if (query) autoResume?.setQueryProvider?.(() => query);
      if (agents) autoResume?.setAgentsProvider?.(() => agents);
      if (model) autoResume?.setDefaultModelProvider?.(() => model);
    });
    // agentPresets 单独 inject：缺它 resume 只能裸恢复，preset 里的 bash/文件读写等工具全丢。
    // 单独一路（不与上面合并）——老宿主没有 preset registry 时，合并会让整组回调永不触发。
    ctx.inject?.(['agentPresets'], (subCtx) => {
      const presets = subCtx?.agentPresets;
      if (presets) autoResume?.setPresetsProvider?.(() => presets);
    });
  } catch (error) {
    autoResume = null;
    ctx?.logger?.warn?.(
      `[dsh-cockpit] 自动继续模块初始化失败（两功能不可用，主功能不受影响）: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  // RPC 服务只在协议包真的解析到时才注册（教训见文件头注释）。
  if (TypertRemoteService === undefined) {
    ctx?.logger?.warn?.(
      '[dsh-cockpit] 协议包缺失，跳过 RPC 服务注册（client 半将拿不到工作区清单）',
    );
    return;
  }

  ctx.effect(() => ctx.plugin(CockpitService), 'dsh-cockpit rpc service');
}
