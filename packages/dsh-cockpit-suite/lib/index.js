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
import { promises as fsp } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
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

// 同一模块可能被多个入口包同时插入加载（core 自身 + 聚合包 re-export），
// 宿主服务只允许注册一次；模块级幂等守卫，避免重复 ctx.plugin 撞服务名。
let hostApplied = false;

/** 「移入回收站」第三方插件的包名（页签右键菜单删除动作的提供方）。 */
const TABMENU_PROVIDER = '@jingmei2/dsh-session-bin';
const PLUGIN_VERSION = require_('../package.json').version;

/** 队列重排 RPC 用：惰性拿到 live agents 服务（ctx.agents 属性访问会 throw，只能经 inject 捕获）。*/
let agentsServiceRef = null;

/**
 * 宿主进程本次启动的唯一标识。模块在每个 Host 进程里只求值一次，进程重启即换成新值；
 * client 半定时比对它即可判断「宿主是否重启过」（重启会让输入框里图片的 staged receipt 失效）。
 *
 * @type {string}
 */
const HOST_BOOT_ID = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/**
 * 本 profile 的插件数据目录（跨浏览器 / 跨客户端共享的唯一权威存储）。
 *
 * 解析优先级（高 → 低）：
 * 0. `DSH_COCKPIT_DIR` 环境变量 —— 显式数据目录覆盖，测试/隔离实例专用，绝不碰线上 profile；
 * 1. `--profile <name>` / `--profile=<name>`（命令行显式指定，测试/多实例常用，
 *    优先级必须高于外层 shell 继承来的 DSH_PROFILE_DIR，否则会被悄悄拽回别的 profile）；
 * 2. `DSH_PROFILE_DIR` 环境变量（宿主给子进程注入的已解析 profile 目录）；
 * 3. `DSH_HOME`（缺省 ~/.dsh）+ `DSH_PROFILE` 环境变量里的 profile 名；
 * 4. 都拿不到 → 旧约定 `<DSH_HOME>/storages/dsh-cockpit`（全局，兜底不丢数据）。
 *
 * 数据落在 `<profileDir>/dsh-cockpit/state.json`，天然按 profile 隔离：
 * 同一 profile 的所有浏览器 / 桌面端共用一份；换 profile 则互不影响。
 */
function resolveDataDir() {
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
  // 0) 显式数据目录覆盖（测试/隔离实例专用）：优先级最高，用来把某个实例的 cockpit 数据
  //    完全隔离到临时目录，绝不碰线上 profile 的 state.json。
  if (process.env.DSH_COCKPIT_DIR) return process.env.DSH_COCKPIT_DIR;
  // 1) 显式 --profile <name>（含 `--profile=name`）优先级高于外层 shell 继承来的
  //    DSH_PROFILE_DIR：否则在带 DSH_PROFILE_DIR=<profileA> 的 shell 里跑
  //    `dsh --profile test`，会被环境变量悄悄拽回 profileA，导致「用别的 profile 测试」根本不生效。
  const av = process.argv;
  let cliProfile = null;
  const i = av.indexOf('--profile');
  if (i >= 0 && typeof av[i + 1] === 'string' && !av[i + 1].startsWith('-')) cliProfile = av[i + 1];
  if (!cliProfile) {
    const eq = av.find((a) => typeof a === 'string' && a.startsWith('--profile='));
    if (eq) cliProfile = eq.slice('--profile='.length) || null;
  }
  if (cliProfile) return path.join(home, 'profiles', cliProfile, 'dsh-cockpit');
  // 2) 宿主给定的 profile 目录（DSH_PROFILE_DIR 是「已解析好的 profile 目录」，可直接用）
  if (process.env.DSH_PROFILE_DIR) return path.join(process.env.DSH_PROFILE_DIR, 'dsh-cockpit');
  // 3) 环境变量里的 profile 名
  let profile = process.env.DSH_PROFILE;
  if (profile) return path.join(home, 'profiles', profile, 'dsh-cockpit');
  // 4) 兜底：旧约定全局目录（不丢数据）
  return path.join(home, 'storages', 'dsh-cockpit');
}

const DATA_DIR = resolveDataDir();
const STATE_FILE = path.join(DATA_DIR, 'state.json');
// 动态壁纸等大文件本体放这里（不进 state.json，避免把设置文件撑爆）。
const MEDIA_DIR = path.join(DATA_DIR, 'media');
/** 媒体 id 白名单校验（防目录穿越，只允许我们自己生成的 lw_xxx）。 */
function mediaId(id) {
  const s = String(id == null ? '' : id);
  return /^lw_[A-Za-z0-9]+$/.test(s) ? s : '';
}

/** 把整份状态原子落盘（先写 .tmp 再 rename，避免半截文件把下次启动读崩）。 */
async function writeStateFile(state) {
  await fsp.mkdir(DATA_DIR, { recursive: true });
  const tmp = `${STATE_FILE}.tmp`;
  await fsp.writeFile(tmp, JSON.stringify(state ?? {}), 'utf8');
  await fsp.rename(tmp, STATE_FILE);
}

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
 * 子包实现注册表：core 保留 RPC 门面（方法签名/face 契约不变），实际能力由子包注入。
 *
 * - dsh-cockpit-search 注册 searchContent / searchNames（全工作区搜索）。
 * - dsh-cockpit-autoresume 注册 autoResume 实例（重启/限流/异常中断自动继续）。
 *
 * 加载顺序：cordis.patch 先插 core 再插子包，core.apply 只建门面；子包 apply 后注入实现。
 * 门面在 RPC 真正被调用时（用户点 UI）才读注册表，此时子包已注入完成。
 * 子包缺席时返回 ok:false + reason（降级，不抛异常，不影响其余 RPC）。
 */
const hostImpls = {
  searchContent: null,
  searchNames: null,
  autoResume: null,
};

/** 由子包调用，注入宿主实现（幂等：后注册覆盖前者）。 */
export function registerHostImpls(patch) {
  if (patch && typeof patch === 'object') {
    for (const key of Object.keys(hostImpls)) {
      if (patch[key] != null) hostImpls[key] = patch[key];
    }
  }
}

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
  static inject = ['workspaceRegistry', 'sessionQuery', 'pluginManager'];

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
   * 报告宿主进程本次启动的唯一标识（零参数）。client 半定时比对，判断宿主是否重启过。
   *
   * @returns {Promise<{ok: boolean, bootId: string, version: string}>}
   */
  async bootInfo() {
    return { ok: true, bootId: HOST_BOOT_ID, version: PLUGIN_VERSION };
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
    if (typeof hostImpls.searchContent !== 'function') {
      return { ok: false, results: [], truncated: false, reason: 'dsh-cockpit-search 未安装或未注入实现' };
    }
    const capped = Math.min(Math.max(Number(limit) || 50, 1), 100);
    try {
      return {
        ok: true,
        ...(await hostImpls.searchContent(root, String(query ?? ''), caseSensitive === true, capped)),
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
    if (typeof hostImpls.searchNames !== 'function') {
      return { ok: false, results: [], truncated: false, reason: 'dsh-cockpit-search 未安装或未注入实现' };
    }
    const capped = Math.min(Math.max(Number(limit) || 50, 1), 100);
    try {
      return {
        ok: true,
        ...(await hostImpls.searchNames(root, String(query ?? ''), capped)),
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
      const ar = hostImpls.autoResume;
      if (!ar) return { ok: false, reason: 'dsh-cockpit-autoresume 未安装或未注入实现' };
      // rebuilt=true 表示本次进程启动时配置文件缺失、被自动补成了默认模板，
      // 客户端据此把本机 UI 上次保存的设置回灌，避免用户设置被默认值覆盖。
      // totalBytes/capacity/initial 是本机内存画像 + 恢复计划，设置页据此显示
      // 「将根据系统负载自动拉起会话，最多 N 个」这类动态说明。
      const profile = ar.memoryProfile?.() ?? {};
      return {
        ok: true,
        config: await ar.config(),
        rebuilt: ar.wasAutoCreated?.() === true,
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
    const ar = hostImpls.autoResume;
    if (!ar) return { ok: false, reason: 'dsh-cockpit-autoresume 未安装或未注入实现' };
    return ar.saveConfig(patch);
  }

  /**
   * 读取本 profile 的插件状态（localStorage 全量镜像）。
   *
   * 结构：`{ ok, state: { '<key>': '<localStorage 原始字符串>' }, path }`。
   * 值刻意保存为「原始字符串」，与浏览器 localStorage 语义完全一致（有 JSON 串、也有裸数字/flag），
   * 客户端可直接 setItem 回填，零转换、零丢失。
   *
   * @returns {Promise<{ok: boolean, state: object, path?: string, reason?: string}>}
   */
  async getState() {
    try {
      let txt = '';
      try {
        txt = await fsp.readFile(STATE_FILE, 'utf8');
      } catch {
        // 文件不存在：视为空状态（首次运行），不算错误
        return { ok: true, state: {}, path: STATE_FILE };
      }
      let state = {};
      try {
        const parsed = JSON.parse(txt);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) state = parsed;
      } catch {
        state = {};
      }
      return { ok: true, state, path: STATE_FILE };
    } catch (error) {
      return { ok: false, state: {}, reason: error instanceof Error ? error.message : String(error) };
    }
  }

  /**
   * 整体覆盖写入状态（首次迁移用：把某浏览器的全部旧数据一次性灌进 profile）。
   *
   * @param {string} stateJson - JSON 编码的 { key: rawString }。
   * @returns {Promise<{ok: boolean, reason?: string}>}
   */
  async setState(stateJson) {
    try {
      const obj = JSON.parse(String(stateJson ?? '{}'));
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
        return { ok: false, reason: 'state must be a plain object' };
      }
      await writeStateFile(obj);
      return { ok: true, savedAt: Date.now() };
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : String(error) };
    }
  }

  /**
   * 增量合并写入：只改传入的 key（值为 null 表示删除），其余保留。日常每次设置变更走这里。
   *
   * @param {string} patchJson - JSON 编码的 { key: rawString | null }。
   * @returns {Promise<{ok: boolean, reason?: string}>}
   */
  async patchState(patchJson) {
    try {
      const patch = JSON.parse(String(patchJson ?? '{}'));
      if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
        return { ok: false, reason: 'patch must be a plain object' };
      }
      let state = {};
      try {
        const parsed = JSON.parse(await fsp.readFile(STATE_FILE, 'utf8'));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) state = parsed;
      } catch {
        state = {};
      }
      for (const key of Object.keys(patch)) {
        const v = patch[key];
        if (v === null || v === undefined) delete state[key];
        else state[key] = v;
      }
      await writeStateFile(state);
      return { ok: true, savedAt: Date.now() };
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : String(error) };
    }
  }

  /**
   * 保存一份动态壁纸原始字节（base64）到本 profile 的媒体仓：
   * `<profileDir>/dsh-cockpit/media/<id>`。同一 profile 的所有客户端共用。
   *
   * @param {string} id - 媒体 id（lw_xxx）。
   * @param {string} base64 - 文件字节的 base64。
   * @returns {Promise<{ok: boolean, size?: number, reason?: string}>}
   */
  async saveMedia(id, base64) {
    try {
      const sid = mediaId(id);
      if (!sid) return { ok: false, reason: 'bad id' };
      const buf = Buffer.from(String(base64 == null ? '' : base64), 'base64');
      await fsp.mkdir(MEDIA_DIR, { recursive: true });
      await fsp.writeFile(path.join(MEDIA_DIR, sid), buf);
      return { ok: true, size: buf.length };
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : String(error) };
    }
  }

  /**
   * 读回动态壁纸原始字节（base64）。文件不存在返回 { ok:true, data:null }。
   *
   * @param {string} id - 媒体 id。
   * @returns {Promise<{ok: boolean, data: string|null, reason?: string}>}
   */
  async readMedia(id) {
    try {
      const sid = mediaId(id);
      if (!sid) return { ok: false, data: null, reason: 'bad id' };
      try {
        const buf = await fsp.readFile(path.join(MEDIA_DIR, sid));
        return { ok: true, data: buf.toString('base64') };
      } catch {
        return { ok: true, data: null };
      }
    } catch (error) {
      return { ok: false, data: null, reason: error instanceof Error ? error.message : String(error) };
    }
  }

  /**
   * 删除某个媒体文件（不存在不算错）。
   *
   * @param {string} id - 媒体 id。
   * @returns {Promise<{ok: boolean, reason?: string}>}
   */
  async deleteMedia(id) {
    try {
      const sid = mediaId(id);
      if (!sid) return { ok: false, reason: 'bad id' };
      try { await fsp.unlink(path.join(MEDIA_DIR, sid)); } catch { /* not exist */ }
      return { ok: true };
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : String(error) };
    }
  }

  /** 页签「移入回收站」插件当前的安装/启用状态（零参数）。 */
  async tabMenuProviderStatus() {
    const ctx = this._ckCtx ?? this.ctx ?? null;
    const pm = safeResolveService(ctx, 'pluginManager');
    if (!pm || typeof pm.listBundles !== 'function') {
      return { ok: false, installed: false, enabled: false, reason: 'pluginManager unavailable' };
    }
    try {
      const list = (await pm.listBundles()) ?? [];
      const hit = (Array.isArray(list) ? list : []).find((b) => b && b.name === TABMENU_PROVIDER);
      return { ok: true, installed: !!(hit && hit.installed), enabled: !!(hit && hit.enabled) };
    } catch (error) {
      return { ok: false, installed: false, enabled: false, reason: error instanceof Error ? error.message : String(error) };
    }
  }

  /**
   * 安装/启用（enable=true）或停用（enable=false）「移入回收站」插件。
   *
   * @param {boolean} enable - true=确保已安装并启用；false=停用（不卸载，用户可自行在插件管理处卸载）。
   * @returns {Promise<{ok: boolean, installed?: boolean, changed?: boolean, application?: string, version?: string, reason?: string}>}
   */
  async tabMenuSetProvider(enable) {
    const ctx = this._ckCtx ?? this.ctx ?? null;
    const pm = safeResolveService(ctx, 'pluginManager');
    if (!pm) return { ok: false, reason: 'pluginManager unavailable' };
    const asResult = (r) => ({
      ok: !!r && r.application !== 'failed',
      changed: !!(r && r.changed),
      application: r && r.application,
      version: r && r.version,
      reason: r && r.error ? (r.error.message || String(r.error)) : undefined,
    });
    try {
      let hit = null;
      if (typeof pm.listBundles === 'function') {
        const list = (await pm.listBundles()) ?? [];
        hit = (Array.isArray(list) ? list : []).find((b) => b && b.name === TABMENU_PROVIDER) || null;
      }
      if (enable === false) {
        if (hit && hit.enabled && typeof pm.setBundleEnabled === 'function') {
          return asResult(await pm.setBundleEnabled(TABMENU_PROVIDER, false));
        }
        return { ok: true, installed: !!hit && !!hit.installed, changed: false, application: 'applied' };
      }
      // enable === true
      if (!hit || !hit.installed) {
        if (typeof pm.installBundle !== 'function') return { ok: false, reason: 'installBundle unavailable' };
        return asResult(await pm.installBundle(TABMENU_PROVIDER, { enabled: true }));
      }
      if (!hit.enabled && typeof pm.setBundleEnabled === 'function') {
        return asResult(await pm.setBundleEnabled(TABMENU_PROVIDER, true));
      }
      return { ok: true, installed: true, changed: false, application: 'applied' };
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : String(error) };
    }
  }

  /**
   * 查询任意 bundle / 插件包的安装与启用状态（通用版，零参数）。
   *
   * 设置页「增强插件」画廊据此显示每个条目在本 profile 里到底装没装、开没开；
   * 这里只读 pluginManager，不缓存——用户可能在别处（插件管理/CLI）改动过。
   *
   * @returns {Promise<{ok: boolean, list?: Array<{name: string, installed: boolean, enabled: boolean, version?: string}>, reason?: string}>}
   */
  async galleryStatus() {
    const ctx = this._ckCtx ?? this.ctx ?? null;
    const pm = safeResolveService(ctx, 'pluginManager');
    if (!pm || typeof pm.listBundles !== 'function') {
      return { ok: false, reason: 'pluginManager unavailable' };
    }
    try {
      const list = (await pm.listBundles()) ?? [];
      const items = (Array.isArray(list) ? list : [])
        .map((b) => ({
          name: b && b.name ? String(b.name) : '',
          installed: !!(b && b.installed),
          enabled: !!(b && b.enabled),
          version: b && b.version ? String(b.version) : undefined,
        }))
        .filter((b) => b.name);
      return { ok: true, list: items };
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : String(error) };
    }
  }

  /**
   * 安装/启用（enable=true）或停用（enable=false）任意 bundle 包（通用版）。
   *
   * 语义与 tabMenuSetProvider 一致：enable=true 时未装则先 installBundle（已启用则不动），
   * enable=false 只停用不卸载（卸载留给插件管理处，用户能自己决定）。
   *
   * @param {string} name - 包名（如 'dsh-power-menu'）。
   * @param {boolean} enable - true=确保已安装并启用；false=停用。
   * @returns {Promise<{ok: boolean, installed?: boolean, changed?: boolean, application?: string, version?: string, reason?: string}>}
   */
  async gallerySetEnabled(name, enable) {
    const pkg = name == null ? '' : String(name).trim();
    if (!pkg) return { ok: false, reason: 'name required' };
    const ctx = this._ckCtx ?? this.ctx ?? null;
    const pm = safeResolveService(ctx, 'pluginManager');
    if (!pm) return { ok: false, reason: 'pluginManager unavailable' };
    const asResult = (r) => ({
      ok: !!r && r.application !== 'failed',
      changed: !!(r && r.changed),
      application: r && r.application,
      version: r && r.version,
      // 失败原因分两层：code 是宿主 ManagementFailure 的稳定枚举（already-installed /
      // incompatible-version / not-bundle / unsupported-platform …），前端据此出专门文案；
      // reason 是原始诊断文本，只在没有可识别 code 时兜底展示。
      code: r && r.error && r.error.code ? String(r.error.code) : undefined,
      reason: r && r.error ? (r.error.diagnostic || r.error.message || String(r.error)) : undefined,
    });
    try {
      let hit = null;
      if (typeof pm.listBundles === 'function') {
        const list = (await pm.listBundles()) ?? [];
        hit = (Array.isArray(list) ? list : []).find((b) => b && b.name === pkg) || null;
      }
      if (enable === false) {
        if (hit && hit.enabled && typeof pm.setBundleEnabled === 'function') {
          return asResult(await pm.setBundleEnabled(pkg, false));
        }
        return { ok: true, installed: !!hit && !!hit.installed, changed: false, application: 'applied' };
      }
      // enable === true
      if (!hit || !hit.installed) {
        if (typeof pm.installBundle !== 'function') return { ok: false, reason: 'installBundle unavailable' };
        return asResult(await pm.installBundle(pkg, { enabled: true }));
      }
      if (!hit.enabled && typeof pm.setBundleEnabled === 'function') {
        return asResult(await pm.setBundleEnabled(pkg, true));
      }
      return { ok: true, installed: true, changed: false, application: 'applied' };
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : String(error) };
    }
  }

  /**
   * 按给定 id 顺序重排某会话的排队消息（inbox next-turn）。
   *
   * 宿主 session.updateQueue 只有 edit/remove/steer，没有 move/reorder，故这里直接动内部
   * ReactLoopInbox：校验 ids 与当前 next-turn 是同一集合（防陈旧重排），算出最小变动窗口
   * [lo..hi]，只把这一段替换成新顺序（inbox.mutate(..., false) —— discardRemoved=false，
   * 不产生 canceled/discarded/retire 副作用），避免整表重发。
   *
   * @param {string} sessionId
   * @param {string} orderJson - JSON 数组，元素为队列消息 id（新顺序）。
   * @returns {Promise<{ok: boolean, changed?: boolean, order?: string[], reason?: string}>}
   */
  async reorderQueue(sessionId, orderJson) {
    try {
      const sid = sessionId == null ? '' : String(sessionId);
      if (!sid) return { ok: false, reason: 'sessionId required' };
      let ids = null;
      try { ids = JSON.parse(String(orderJson == null ? '[]' : orderJson)); } catch (_) { return { ok: false, reason: 'bad order' }; }
      if (!Array.isArray(ids)) return { ok: false, reason: 'bad order' };
      const agents = typeof agentsServiceRef === 'function' ? agentsServiceRef() : null;
      if (!agents || typeof agents.get !== 'function') return { ok: false, reason: 'agents unavailable' };
      let agent = null;
      try { agent = agents.get(sid); } catch (_) { agent = null; }
      if (!agent) return { ok: false, reason: 'agent not live' };
      const inbox = agent.inbox;
      if (!inbox || !Array.isArray(inbox.nextTurn)) return { ok: false, reason: 'inbox unavailable' };
      const current = inbox.nextTurn.slice();
      const curIds = current.map((m) => m && m.id);
      if (ids.length !== current.length) return { ok: false, reason: 'stale', order: curIds };
      const setCur = new Set(curIds);
      const seen = new Set();
      for (const raw of ids) {
        const id = String(raw);
        if (seen.has(id) || !setCur.has(id)) return { ok: false, reason: 'stale', order: curIds };
        seen.add(id);
      }
      const byId = new Map();
      for (const m of current) byId.set(m.id, m);
      const next = [];
      for (const raw of ids) {
        const m = byId.get(String(raw));
        if (!m) return { ok: false, reason: 'stale', order: curIds };
        next.push(m);
      }
      // 最小变动窗口：只替换 [lo..hi]，减少 inserted 事件
      let lo = -1;
      let hi = -1;
      for (let i = 0; i < next.length; i += 1) {
        if (next[i].id !== current[i].id) { if (lo < 0) lo = i; hi = i; }
      }
      if (lo < 0) return { ok: true, changed: false, order: curIds };
      if (typeof inbox.mutate !== 'function') return { ok: false, reason: 'mutate unavailable' };
      inbox.mutate('next-turn', lo, hi - lo + 1, next.slice(lo, hi + 1), false);
      return { ok: true, changed: true, order: next.map((m) => m.id) };
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : String(error) };
    }
  }
}

markRemoteMethods(CockpitService.prototype, [
  'map',
  'bootInfo',
  'searchContent',
  'searchNames',
  'getAutoResumeConfig',
  'saveAutoResumeConfig',
  'getState',
  'setState',
  'patchState',
  'saveMedia',
  'readMedia',
  'deleteMedia',
  'tabMenuProviderStatus',
  'tabMenuSetProvider',
  'galleryStatus',
  'gallerySetEnabled',
  'reorderQueue',
]);

// 便于离线单测（不影响运行时：harness 只用 apply/inject）
export { CockpitService, resolveDataDir };

export const inject = ['webServer'];

/**
 * 插件入口。
 *
 * @param {object} ctx - cordis 上下文。
 */
export async function apply(ctx) {
  if (hostApplied) return;
  hostApplied = true;
  providers = buildProviders(ctx);

  // 队列重排 RPC 需要 live Agent（agent.inbox）；agents 属性访问会 throw，只能走 inject 捕获。
  ctx.inject?.(['agents'], (subCtx) => {
    const ag = subCtx?.agents;
    if (ag) agentsServiceRef = () => ag;
  });

  // 自动继续宿主半（344291a 收口单包时从 dsh-cockpit-autoresume 漏并，此处补回）：
  // 创建实例、启动重启扫描/限流/异常中断监听，并经 registerHostImpls 注入 RPC 门面。
  try {
    const autoResume = createAutoResume(ctx, undefined, { dataDir: resolveDataDir() });
    await autoResume.start();
    ctx.effect(() => autoResume?.dispose(), 'dsh-cockpit-autoresume');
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
    registerHostImpls({ autoResume });
  } catch (error) {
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
