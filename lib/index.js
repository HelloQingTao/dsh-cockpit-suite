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

const require_ = createRequire(import.meta.url);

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
}

markRemoteMethods(CockpitService.prototype, ['map']);

export const inject = ['webServer'];

/**
 * 插件入口。
 *
 * @param {object} ctx - cordis 上下文。
 */
export async function apply(ctx) {
  providers = buildProviders(ctx);

  // RPC 服务只在协议包真的解析到时才注册（教训见文件头注释）。
  if (TypertRemoteService === undefined) {
    ctx?.logger?.warn?.(
      '[dsh-cockpit] 协议包缺失，跳过 RPC 服务注册（client 半将拿不到工作区清单）',
    );
    return;
  }

  ctx.effect(() => ctx.plugin(CockpitService), 'dsh-cockpit rpc service');
}
