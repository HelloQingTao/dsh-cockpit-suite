/**
 * dsh-cockpit — 自动继续模块（宿主半）：重启自动继续 + 限流自动继续 + 异常中断自动继续。
 *
 * 两组功能，各自独立开关（配置存 <profileDir>/dsh-cockpit/auto-resume.json，按 profile 隔离，
 * client 半经 RPC 改，宿主进程直接读文件 —— client 的 localStorage 宿主读不到）：
 *
 * 1. 重启自动继续：宿主启动后扫描「回合未闭合」的冷会话（磁盘日志尾部只有
 *    turn/start 没有 turn/end = 天然区分用户主动停 —— 主动停宿主会补 turn/end），
 *    在恢复窗口内的按最后活动从新到旧恢复，每条 resume 后发一条带护栏的继续消息。
 *    机制与 dsh-auto-continue 同源，但不设「超窗永久拉黑」记账（每次启动独立判定）。
 *
 * 2. 限流自动继续：监听 ctx.on('session/event') 的 turn/end，reason.kind==='error'
 *    且 error.code==='RATE_LIMIT'（429/rate_limit_error，宿主 dsh-llm-deepseek 归类），
 *    等待 error.providerRetryAfterMs（宿主已从 Retry-After 响应头解析），
 *    没带就等配置的默认时长；同一会话连续限流达次数上限后停下不再自动继续。
 *
 * 3. 异常中断自动继续（更激进，用户拍板）：监听 live 的 turn/end，只要回合不是正常完成
 *    （completed）、不是策略拦停（blocked）、也不是用户手动停（aborted+user），就在
 *    配置的等待时间后自动发一条带护栏的继续消息；同会话连续异常达次数上限后停下。
 *    429 若限流开关开着仍归限流逻辑（精确按 Retry-After 等待），避免两条路径重复续跑；
 *    限流开关没开时 429 也由本模式兜底（有 Retry-After 就按它等）。
 *
 * 注意 live 事件形状是 {type, seq, time, data:{...}}（dsh-session append/commit 实证），
 * 所以 turn/end 的 reason 在 event.data.reason；为兼容 mock/旧形状同时接受 event.reason。
 *
 * 关键 API（宿主 0.2.2-rc.1 全部实证）：
 * - sessionQuery.listSessions() → [{header:{id,cwd,origin,agentPreset}, live, persisted}]
 * - sessionQuery.observeSession(sessionId,{projectionMode}) → {header, events}；
 *   冷读 events 尾部已由 session-query 合成 turn/end(interrupted)，时间戳=崩溃前最后事件时间。
 * - dsh-session 的 foldRequestHeader(events)?.config → {provider, model}（恢复路由）。
 * - ctx.agents.resume({resumeSessionId, agentOptions, setup}) → AgentHandle{agent}；
 *   ctx.agents.get(sessionId) → live Agent；agent.followup(message) 入队并唤醒。
 * - presetId = observation.projections?.values.agentPreset ?? observation.header.agentPreset；
 *   presets.mount(agentCtx, resolvedId) 要包进 resume 的 setup（照抄 auto-continue
 *   materializeStored / session-controller adopt）。
 * - 用户消息不需要 import dsh-llm：createUserMessage 实测形状就是
 *   deepFreeze({...input, id: uuid, role})，手工构造等价。
 */

import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const LOG_TAG = '[dsh-cockpit]';

/** 重启自动继续的护栏文案（用户拍板）。 */
const RESTART_CONTINUE_TEXT = '[重启自动恢复] 继续。上一步工具调用结果未知，先核实外部状态再行动。';
/** 限流自动继续的继续文案（回合败在模型调用，无未决工具调用，无需护栏）。 */
const RATE_LIMIT_CONTINUE_TEXT = '[限流自动继续] 等待结束，继续。';
/** 异常中断自动继续的继续文案（异常可能留下未知的工具副作用，带护栏）。 */
const ABNORMAL_CONTINUE_TEXT = '[异常中断自动继续] 上一回合未正常结束，继续。先核对上一步结果与外部状态，再往下做。';

/** 默认配置（全部关闭 —— 自动续跑默认开太激进，由用户在设置页打开）。 */
export const DEFAULT_AUTO_RESUME_CONFIG = Object.freeze({
  restart: Object.freeze({
    enabled: false,
    /** 恢复窗口毫秒（默认 15 分钟，用户拍板）。 */
    windowMs: 15 * 60 * 1000,
    /**
     * 每次启动最多恢复几个（上限，默认 8，设置页可改 1–32）。
     * 实际不是一次性拉满：先恢复一批，之后每加一批前量内存余量，越接近上限步进越小，
     * 余量不够就停（见 scanAndResumeOnce 的分步自适应逻辑）。
     */
    limit: 8,
  }),
  rateLimit: Object.freeze({
    enabled: false,
    /** 429 未带 Retry-After 时的默认等待毫秒（默认 15 分钟，用户拍板）。 */
    waitMs: 15 * 60 * 1000,
    /** 同一会话连续限流自动继续次数上限（默认 3，用户拍板）。 */
    maxAttempts: 3,
  }),
  abnormal: Object.freeze({
    /** 异常中断后自动继续（默认关，用户拍板要独立开关）。 */
    enabled: false,
    /** 异常回合结束后延迟多久再发继续（默认 5 秒，给瞬时故障一点自愈时间）。 */
    waitMs: 5 * 1000,
    /** 同一会话连续异常自动继续次数上限（默认 3）。 */
    maxAttempts: 3,
  }),
});

/** 数字钳制：非法值回落默认，正数截到上限。 */
function clampInt(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(Math.round(n), min), max);
}

/** 深合并补默认值 + 逐字段校验，永不返回脏配置。 */
function normalizeConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const restart = src.restart && typeof src.restart === 'object' ? src.restart : {};
  const rateLimit = src.rateLimit && typeof src.rateLimit === 'object' ? src.rateLimit : {};
  const abnormal = src.abnormal && typeof src.abnormal === 'object' ? src.abnormal : {};
  return {
    restart: {
      enabled: restart.enabled === true,
      windowMs: clampInt(restart.windowMs, DEFAULT_AUTO_RESUME_CONFIG.restart.windowMs, 60_000, 7 * 24 * 60 * 60 * 1000),
      limit: clampInt(restart.limit, DEFAULT_AUTO_RESUME_CONFIG.restart.limit, 1, RESUME_LIMIT_MAX),
    },
    rateLimit: {
      enabled: rateLimit.enabled === true,
      waitMs: clampInt(rateLimit.waitMs, DEFAULT_AUTO_RESUME_CONFIG.rateLimit.waitMs, 1_000, 60 * 60 * 1000),
      maxAttempts: clampInt(rateLimit.maxAttempts, DEFAULT_AUTO_RESUME_CONFIG.rateLimit.maxAttempts, 1, 20),
    },
    abnormal: {
      enabled: abnormal.enabled === true,
      waitMs: clampInt(abnormal.waitMs, DEFAULT_AUTO_RESUME_CONFIG.abnormal.waitMs, 1_000, 10 * 60 * 1000),
      maxAttempts: clampInt(abnormal.maxAttempts, DEFAULT_AUTO_RESUME_CONFIG.abnormal.maxAttempts, 1, 20),
    },
  };
}

/** createAutoResume 注入的本 profile 数据目录（<profileDir>/dsh-cockpit）。缺省回落全局 storages。 */
let dataDirOverride = null;
function legacyDataDir() {
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
  return path.join(home, 'storages', 'dsh-cockpit');
}
function baseDataDir() {
  return dataDirOverride || legacyDataDir();
}
/** 配置文件路径：<profileDir>/dsh-cockpit/auto-resume.json（按 profile 隔离）。 */
function configFilePath() {
  return path.join(baseDataDir(), 'auto-resume.json');
}

/** 事件落盘日志：同上，按 profile 隔离，各 profile 各写各的。 */
function logFilePath() {
  return path.join(baseDataDir(), 'auto-resume.log');
}

/** 深读候选的安全上限（防止极端情况下窗口内会话过多一次冷读太多）。 */
const CANDIDATE_SCAN_MAX = 64;

/**
 * 扫描 <DSH_HOME>/sessions/<workspace>/<session-*>/ 下会话日志文件的最新修改时间，
 * 构建 sessionId → mtimeMs 映射，作为「最后活动时间」用于候选预筛。
 * 为什么要它：宿主 listSessions 按 header.createdAt（创建时间）降序，老而一直在用的
 * 会话会被新建会话挤出前 N 名而漏续（本次 session-43a60a6b 就是这样漏的）；文件 mtime
 * 天然贴近「最后一次活动」，既不漏老会话、又能只深读窗口内的少数会话。
 * 任何异常都静默跳过并返回空 Map，调用方退回旧逻辑。
 */
async function collectSessionMtimes() {
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
  const root = path.join(home, 'sessions');
  const out = new Map();
  let workspaces;
  try {
    workspaces = await fs.readdir(root, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const ws of workspaces) {
    if (!ws.isDirectory()) continue;
    const wsPath = path.join(root, ws.name);
    let sessions;
    try {
      sessions = await fs.readdir(wsPath, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const sd of sessions) {
      if (!sd.isDirectory() || !sd.name.startsWith('session-')) continue;
      const sPath = path.join(wsPath, sd.name);
      let files;
      try {
        files = await fs.readdir(sPath);
      } catch {
        continue;
      }
      let best = -1;
      for (const f of files) {
        // session.v4.jsonl.zstd / session.jsonl.zstd 等：以 session 开头、含 .jsonl 即算。
        if (!f.startsWith('session') || !f.includes('.jsonl')) continue;
        try {
          const st = await fs.stat(path.join(sPath, f));
          if (st.mtimeMs > best) best = st.mtimeMs;
        } catch {
          /* 单个文件 stat 失败跳过 */
        }
      }
      if (best >= 0) out.set(sd.name, best);
    }
  }
  return out;
}

/**
 * 一次性迁移：老版本把 auto-resume.json 写在全局 <DSH_HOME>/storages/dsh-cockpit，
 * 升级到「按 profile 隔离」后若本 profile 还没有配置、而旧全局文件存在，则拷贝一份过来，
 * 避免用户的自动继续设置凭空丢失。只拷贝配置，不动日志。
 */
function migrateLegacyFiles() {
  if (!dataDirOverride) return;
  try {
    const legacy = path.join(legacyDataDir(), 'auto-resume.json');
    const next = configFilePath();
    if (legacy === next) return;
    if (!fsSync.existsSync(next) && fsSync.existsSync(legacy)) {
      fsSync.mkdirSync(path.dirname(next), { recursive: true });
      fsSync.copyFileSync(legacy, next);
    }
  } catch {
    /* 迁移失败不影响使用：ensureConfigFile 会补默认模板 */
  }
}
let emit = () => {}; // createAutoResume 组装时绑定；模块加载期静默。
function bindEmit() {
  const file = logFilePath();
  try {
    fsSync.mkdirSync(path.dirname(file), { recursive: true });
    // 启动时截断过大日志（观测文件不无限膨胀）。
    try {
      const st = fsSync.statSync(file);
      if (st.size > 256 * 1024) fsSync.writeFileSync(file, '');
    } catch {
      // 不存在就让它 append 时创建
    }
    emit = (event, detail = '') => {
      try {
        fsSync.appendFileSync(file, `${new Date().toISOString()} ${event}${detail ? ` ${detail}` : ''}\n`);
      } catch {
        // 观测失败不影响功能
      }
    };
  } catch {
    emit = () => {};
  }
}

/**
 * 分步自适应恢复（2026-11-13 用户拍板，方案定稿）：
 * 不是按总数一口气恢复，而是「先恢复一批 → 等回合跑起来 → 量内存余量 → 再加下一批」，
 * 越接近内存上限步进越小，余量不够就停。
 *
 * 容量估算（仅供参考，不再硬性截断计划数）：每个被恢复的会话可能继续跑 bash/浏览器
 * （Playwright 单实例 0.4~0.9GB），按「峰值预算 0.75GB/会话 + 预留 2.5GB」得
 *   capacity = clamp(floor((总内存 - 2.5GB) / 0.75GB), 2, 32)（4GB→2、8GB→7、16GB→18、32GB+→32）
 * 这是保守估算。真正恢复几个由「上限 cap + 每一步实测的内存余量」决定，不看 capacity 硬截断。
 *
 * 上限 cap=8（设置页可改 1–32，上限常量 RESUME_LIMIT_MAX）：cap 就是「最多恢复几个」的天花板，
 * planned = cap；实际到不到由每批恢复后实测余量逐步放行（先拉一批，够就再加，不够就停）。
 *
 * 初始批量由内存档位决定：4GB→2、8GB→4、16GB+→8（clamp 2..8 且不超过 planned）。
 * 首步步进 = round(初始 / 2)（最小 1），之后每批减半（8GB：4 → +2 → +1 → +1…）。
 */
const RESUME_SESSION_BUDGET_BYTES = 768 * 1024 * 1024; // ≈0.75GB/会话（按浏览器峰值估）
const RESUME_BASE_RESERVE_BYTES = 2560 * 1024 * 1024; // ≈2.5GB 基线（宿主+系统）
const RESUME_LIMIT_MAX = 32; // 设置页允许手改的上限
const RESUME_DEFAULT_LIMIT = 8; // 默认「最多恢复几个」
const RESUME_INITIAL_MIN = 2; // 初始至少先拉 2 个
const RESUME_INITIAL_MAX = 8;
const RESUME_SETTLE_MS = 3000; // 每批恢复后等这么久，让回合真正跑起来再量内存

/**
 * 恢复一个会话前至少要预留的内存。恢复后会立刻按被中断的那一轮继续跑，
 * 可能再次拉起 bash/浏览器等重活，余量不足一个会话的预算就停手，
 * 避免把整机顶到 OOM（宿主主进程被 kill）。
 */
const RESUME_MIN_HEADROOM_BYTES = RESUME_SESSION_BUDGET_BYTES;

/** 当前可用内存余量（字节）：cgroup v2 余量优先，再与 MemAvailable 取小；取不到返回 null。 */
function memoryHeadroomBytes() {
  let headroom = null;
  try {
    const max = fsSync.readFileSync('/sys/fs/cgroup/memory.max', 'utf8').trim();
    const cur = fsSync.readFileSync('/sys/fs/cgroup/memory.current', 'utf8').trim();
    if (max !== 'max' && Number(max) > 0 && Number(cur) > 0) {
      headroom = Number(max) - Number(cur);
    }
  } catch {
    // 非 cgroup v2，走 MemAvailable
  }
  try {
    const match = /MemAvailable:\s+(\d+)\s*kB/.exec(fsSync.readFileSync('/proc/meminfo', 'utf8'));
    if (match) {
      const available = Number(match[1]) * 1024;
      headroom = headroom === null ? available : Math.min(headroom, available);
    }
  } catch {
    // 读不到就只用 cgroup 结果
  }
  return headroom !== null && Number.isFinite(headroom) ? headroom : null;
}

/** 本机总内存（字节）：cgroup v2 限额优先（容器/VM 里以它为准），否则回落 OS 物理内存。 */
export function memoryTotalBytes() {
  try {
    const max = fsSync.readFileSync('/sys/fs/cgroup/memory.max', 'utf8').trim();
    if (max !== 'max' && Number(max) > 0) return Number(max);
  } catch {
    // 非 cgroup v2（如 macOS 桌面端），回落 os.totalmem()
  }
  try {
    return os.totalmem();
  } catch {
    return null;
  }
}

/** 按总内存估算「最多能同时恢复几个」（规划用，不直接当默认上限）。 */
export function resumeCapacity(totalBytes) {
  if (!Number.isFinite(totalBytes) || totalBytes <= 0) return RESUME_DEFAULT_LIMIT;
  const n = Math.floor((totalBytes - RESUME_BASE_RESERVE_BYTES) / RESUME_SESSION_BUDGET_BYTES);
  return Math.min(RESUME_LIMIT_MAX, Math.max(RESUME_INITIAL_MIN, n));
}

/** 初始批量由内存档位决定：4GB→2、8GB→4、16GB+→8（取不到总内存时按 8 档）。 */
export function resumeInitial(totalBytes) {
  const total = Number.isFinite(totalBytes) && totalBytes > 0 ? totalBytes : null;
  const gb = total === null ? Infinity : total / 1024 ** 3;
  if (gb < 6) return 2; // 4GB 档
  if (gb < 12) return 4; // 8GB 档
  return 8; // 16GB 及以上
}

/**
 * 恢复计划：{totalBytes, capacity, cap, planned, initial, step}。
 * - cap：配置里的上限；planned=cap（上限就是天花板，真实数量交给内存余量逐步放行）；
 * - capacity：按总内存的保守估算，仅信息/参考，不硬截断 planned；
 * - initial：第一批恢复几个（按内存档位）；step：第二批的步进（之后每批减半）。
 * @param {number|null} totalBytes 总内存（字节）
 * @param {number} limit 配置里的重启恢复上限
 */
export function resumePlan(totalBytes, limit) {
  const cap = clampInt(limit, RESUME_DEFAULT_LIMIT, 1, RESUME_LIMIT_MAX);
  const total = Number.isFinite(totalBytes) && totalBytes > 0 ? totalBytes : null;
  const capacity = resumeCapacity(total);
  const planned = cap;
  const initial = Math.min(planned, clampInt(resumeInitial(total), RESUME_INITIAL_MIN, RESUME_INITIAL_MIN, RESUME_INITIAL_MAX));
  const step = Math.max(1, Math.round(initial / 2));
  return { totalBytes: total, capacity, cap, planned, initial, step };
}

/** 安全解析宿主服务（不存在返回 null，不能让模块炸）。 */
function safeResolve(ctx, key) {
  // cordis Context 的真实 API 是 get(name)（没有 resolve），先走它。
  try {
    const svc = ctx?.get?.(key);
    if (svc != null) return svc;
  } catch {
    // get 也可能因 strict 抛错，继续兜底
  }
  try {
    const svc = ctx?.resolve?.(key);
    if (svc != null) return svc;
  } catch {
    // 走属性读兜底
  }
  try {
    return ctx?.[key] ?? null;
  } catch {
    return null;
  }
}

/** 手工构造用户消息（createUserMessage 的等价形状，见文件头注释）。 */
function createUserMessage(text) {
  return Object.freeze({
    id: randomUUID(),
    role: 'user',
    content: [{ type: 'text', text }],
    source: { kind: 'user' },
  });
}
/**
 * 从会话事件里重放「崩溃那一刻还排着队的下一条消息」(target=next-turn)。
 * 依据：agent/inbox/spliced 是持久化事件，data={target,start,removedCount?,inserted,outcome?}，
 * 按序 list.splice(start, removedCount, ...inserted) 即可精确还原 pending 列表
 * （被认领执行/被取消的条目已由后续 splice 移出）。只还原 next-turn（界面可见的「排队消息」）；
 * next-step(steering) 属于当步输入，崩溃后当步已消失，不还原，避免把「当步插话」误当新排队。
 */
function recoverPendingNextTurn(events) {
  const list = [];
  if (!Array.isArray(events)) return list;
  for (const event of events) {
    if (!event || event.type !== 'agent/inbox/spliced') continue;
    const data = event.data || {};
    if (data.target !== 'next-turn') continue;
    const start = Number.isFinite(data.start) ? data.start : list.length;
    const removed = Number.isFinite(data.removedCount) ? data.removedCount : 0;
    const inserted = Array.isArray(data.inserted) ? data.inserted : [];
    list.splice(Math.max(0, start), Math.max(0, removed), ...inserted);
  }
  return list.filter((message) => message && Array.isArray(message.content) && message.content.length > 0);
}

/** 把重放出的旧排队 UserMessage 克隆成可重新入队的新消息（换新 id，保留 content/source）。 */
function cloneQueuedMessage(message) {
  return Object.freeze({
    id: randomUUID(),
    role: 'user',
    content: Array.isArray(message?.content) ? message.content : [{ type: 'text', text: '' }],
    source: message?.source && typeof message.source === 'object' ? message.source : { kind: 'user' },
  });
}


/**
 * 组装自动继续模块。返回 {config, saveConfig, start}；所有异常都在内部消化，
 * 绝不向上抛（自动继续失败不能影响 cockpit 主功能）。
 *
 * @param {object} ctx - cordis 上下文。
 * @param {(message: string) => void} [log] - 可选日志钩子（默认 console.info）。
 */
export function createAutoResume(ctx, log = (m) => console.info(`${LOG_TAG} ${m}`), options = {}) {

  // 配置/日志按 profile 隔离：优先用 index.js 注入的本 profile DATA_DIR；缺省回落全局（老宿主兼容）。
  dataDirOverride = (options && typeof options.dataDir === 'string' && options.dataDir) || null;
  migrateLegacyFiles();
  bindEmit();
  // 内存余量探针（自检可注入假值，生产走真实 /sys/fs/cgroup 或 /proc/meminfo）。
  const headroomOf = typeof options?.memoryHeadroom === 'function' ? options.memoryHeadroom : memoryHeadroomBytes;
  // 总内存探针（同上，自检可注入假值）。
  const totalOf = typeof options?.memoryTotal === 'function' ? options.memoryTotal : memoryTotalBytes;
  let cached = null; // 归一化后的当前配置
  let saving = Promise.resolve(); // 配置写串行链
  let restarting = false; // 扫描防重入
  let sessionEventsDispose = null; // 限流监听卸载器
  let queryProvider = null; // sessionQuery 提供者（ctx.inject 就绪后由 index.js 注入）
  let agentsProvider = null; // agents 服务提供者（同上，跨 scope 拿不到）
  let defaultModelProvider = null; // agentDefaultModel 服务提供者（同上）
  let presetsProvider = null; // agentPresets 服务提供者（同上；resume 必须靠它挂 preset）
  let configAutoCreated = false; // 本次进程是否因文件缺失自动补过默认模板（供 UI 判断要不要回灌上次设置）
  /** 每会话限流状态：sessionId → {attempts, timer} */
  const rateLimitStates = new Map();
  /** 每会话异常中断状态：sessionId → {attempts, timer} */
  const abnormalStates = new Map();
  /** 本进程已自动续过（resume 或 adopt）的会话：防止多轮 boot-retry 扫描重复注入继续消息。 */
  const continuedSessions = new Set();

  async function loadRawConfig() {
    try {
      const text = await fs.readFile(configFilePath(), 'utf8');
      return JSON.parse(text);
    } catch {
      return null; // 不存在/损坏 = 默认
    }
  }

  async function loadConfig() {
    cached = normalizeConfig(await loadRawConfig());
    return cached;
  }

  /**
   * 读取当前配置（首次调用时惰性加载）。
   * @returns {Promise<object>} 归一化配置。
   */
  async function config() {
    if (!cached) await loadConfig();
    return cached;
  }

  /**
   * 方案 A（2026-11-12 用户拍板）：配置文件缺失时启动即补一份默认模板。
   * 「配置文件不存在自动创建一个」——解决 dev 会话误删生产配置后开关静默变关、
   * 宿主与 UI 读写路径不一致的问题。只补文件、绝不改变任何开关状态
   * （模板即 DEFAULT_AUTO_RESUME_CONFIG，enabled 全为 false）。
   * 文件存在但内容损坏时不覆盖（保留现场，按默认值运行，等用户手动修）。
   *
   * @returns {Promise<boolean>} true=文件已存在或补写成功；false=补写失败。
   */
  async function ensureConfigFile() {
    const file = configFilePath();
    try {
      await fs.access(file);
      return true;
    } catch {
      // 缺失 → 走同一个原子写路径落默认模板
    }
    // 默认上限 8（设置页可改 1–32）；真正的恢复数由分步自适应按内存余量决定。
    const result = await saveConfig({ restart: { limit: RESUME_DEFAULT_LIMIT } });
    if (result.ok) {
      configAutoCreated = true;
      emit('config-init', JSON.stringify(result.config ?? cached));
      log('配置文件缺失，已自动写入默认模板（开关保持默认关闭）');
      return true;
    }
    emit('config-init-failed', result.reason ?? 'unknown');
    log(`配置文件缺失且补写失败: ${result.reason ?? 'unknown'}`);
    return false;
  }

  /**
   * 保存配置补丁（client RPC 入口）。深合并后原子写（tmp+rename）；
   * restart.enabled 从关变开时顺手扫一轮（用户刚打开就能吃到窗口内的中断会话）。
   *
   * @param {object} patch - 形如 {restart:{...}, rateLimit:{...}} 的部分配置。
   * @returns {Promise<{ok: boolean, config?: object, reason?: string}>}
   */
  async function saveConfig(patch) {
    if (!cached) await loadConfig();
    try {
      const merged = normalizeConfig({
        restart: { ...cached.restart, ...(patch?.restart ?? {}) },
        rateLimit: { ...cached.rateLimit, ...(patch?.rateLimit ?? {}) },
        abnormal: { ...cached.abnormal, ...(patch?.abnormal ?? {}) },
      });
      const prevEnabled = cached.restart.enabled;
      cached = merged;
      // 写文件串行化 + 原子替换
      saving = saving.then(async () => {
        const file = configFilePath();
        await fs.mkdir(path.dirname(file), { recursive: true });
        const tmp = `${file}.${process.pid}.tmp`;
        await fs.writeFile(tmp, JSON.stringify(merged, null, 2), 'utf8');
        await fs.rename(tmp, file);
      });
      await saving;
      emit('config-save', JSON.stringify(merged));
      if (merged.restart.enabled && !prevEnabled) {
        // 刚打开开关：立即扫一轮，不 等 下次启动
        void scanAndResumeOnce('toggle-on');
      }
      syncSessionWatcher(merged);
      return { ok: true, config: merged };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      log(`保存自动继续配置失败: ${reason}`);
      return { ok: false, reason };
    }
  }

  /** 同步 session/event 监听与开关一致（两个 live 模式任一开→挂载；都关→卸载）。 */
  function syncSessionWatcher(conf) {
    const want = conf.rateLimit.enabled === true || conf.abnormal.enabled === true;
    if (want && sessionEventsDispose === null) {
      try {
        sessionEventsDispose = ctx.on('session/event', onSessionEvent);
      } catch (error) {
        log(`自动继续监听挂载失败: ${error instanceof Error ? error.message : String(error)}`);
        sessionEventsDispose = null;
      }
    } else if (!want && sessionEventsDispose !== null) {
      try {
        sessionEventsDispose();
      } catch {
        // 卸载失败无所谓
      }
      sessionEventsDispose = null;
      for (const state of rateLimitStates.values()) {
        if (state.timer !== undefined) clearTimeout(state.timer);
      }
      rateLimitStates.clear();
      for (const state of abnormalStates.values()) {
        if (state.timer !== undefined) clearTimeout(state.timer);
      }
      abnormalStates.clear();
    }
  }

  /**
   * 把崩溃时仍排队的「下一条消息」(next-turn) 从会话事件重放出来并补回当前 agent 队列。
   * 重启/异常中断后让排队消息像没中断一样自动续跑（浏览器无关，宿主侧完成）。
   * @returns {number} 实际补回的条数。
   */
  function restoreQueuedMessages(agent, events, sessionId) {
    const pending = recoverPendingNextTurn(events);
    if (pending.length === 0) return 0;
    let restored = 0;
    for (const queued of pending) {
      try {
        agent.followup(cloneQueuedMessage(queued));
        restored += 1;
      } catch (error) {
        log(`重启自动继续：${sessionId} 补回队列消息失败: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    if (restored > 0) {
      emit('queue-restored', `${sessionId} restored=${restored}`);
      log(`重启自动继续：${sessionId} 已自动补回 ${restored} 条排队消息，接在「继续」之后按序执行`);
    }
    return restored;
  }

  /**
   * 句柄被抢占（浏览器/宿主已打开该会话）时，接管其 live agent 原地续跑，
   * 不去撞 dsh-session 的唯一写句柄锁。返回 true=已接管并发出继续消息。
   */
  function tryAdoptLiveAgent(sessionId, events) {
    let live;
    try {
      live = getAgents()?.get?.(sessionId);
    } catch {
      live = undefined;
    }
    if (!live || typeof live.followup !== 'function') return false;
    // 本进程已续过 / 该 live agent 正在跑回合：不要重复注入继续消息（防抖、防无限续跑）。
    if (continuedSessions.has(sessionId) || live.status === 'running') {
      emit('resume-skip-live', `${sessionId} live 已续过或正在跑（status=${live.status ?? '?'}），跳过`);
      return true;
    }
    live.followup(createUserMessage(RESTART_CONTINUE_TEXT));
    restoreQueuedMessages(live, events, sessionId);
    continuedSessions.add(sessionId);
    emit('resume-adopt', `${sessionId} 已被宿主打开，接管 live agent 原地续跑`);
    log(`重启自动继续：${sessionId} 已被宿主/浏览器打开，改为接管 live agent 续跑（不撞写句柄）`);
    return true;
  }

  /**
   * 恢复一条中断会话：resume + followup 继续消息。返回 true=已恢复。
   * 恢复链路照抄 auto-continue materializeStored：
   * agentOptions 无 provider/model 时 agent 无路由（{{model}} 等变量没值），
   * 所以优先用会话历史里记录的路由，缺了再用默认模型选择。
   */
  async function resumeOne(sessionId, events, conf, header) {
    // 竞态兜底①：候选快照到此刻之间，浏览器可能已把该会话打开并占住写句柄。
    // 若已有 live agent，直接原地续跑，不再（也抢不到）resume。
    if (tryAdoptLiveAgent(sessionId, events)) return true;
    // foldRequestHeader 来自宿主 dsh-session 包；解析不到就不带路由信息（走默认模型）。
    let logged = undefined;
    try {
      const dshSession = await import('@deepseek-ai/dsh-session');
      if (typeof dshSession.foldRequestHeader === 'function') {
        const folded = dshSession.foldRequestHeader(events);
        if (folded?.config && typeof folded.config.provider === 'string' && typeof folded.config.model === 'string') {
          logged = { provider: folded.config.provider, model: folded.config.model };
        }
      }
    } catch {
      // 包不可达：走默认模型选择
    }
    if (logged === undefined) {
      try {
        const selection = getDefaultModel()?.currentSelection?.();
        if (selection && typeof selection.provider === 'string' && typeof selection.model === 'string') {
          logged = { provider: selection.provider, model: selection.model };
        }
      } catch {
        // 无默认选择：裸 resume
      }
    }
    const agentOptions = logged === undefined ? undefined : { provider: logged.provider, model: logged.model };

    // preset：会话日志里最后一次 agent-preset/selected 优先（与宿主 agentPreset
    // projection 同义），再回落创建头。preset 必须包进 resume 的 setup，否则恢复
    // 出来的 agent 只剩宿主根层工具，bash/文件读写/编辑等全在 preset 里会丢光。
    const presets = presetsProvider?.() ?? safeResolve(ctx, 'agentPresets');
    let presetId = header?.agentPreset ?? undefined;
    for (let i = events.length - 1; i >= 0; i -= 1) {
      const event = events[i];
      if (event?.type === 'agent-preset/selected') {
        const picked = event?.data?.agentPreset ?? event?.agentPreset;
        if (typeof picked === 'string' && picked) presetId = picked;
        break;
      }
    }
    let setup;
    if (presets && typeof presets.resolve === 'function' && typeof presets.mount === 'function') {
      let resolved;
      try {
        // 传 undefined 时 registry 用宿主默认 preset（同正常建会话路径）。
        resolved = await presets.resolve(presetId);
      } catch (error) {
        log(`会话 ${sessionId} 的 preset(${presetId ?? '默认'}) 解析失败，改用宿主默认: ${error instanceof Error ? error.message : String(error)}`);
        try {
          resolved = await presets.resolve(undefined);
        } catch {
          resolved = undefined;
        }
      }
      if (resolved?.id) {
        setup = async (agentCtx) => {
          await presets.mount(agentCtx, resolved.id);
        };
        emit('preset-mount', `${sessionId} → ${resolved.id}`);
      }
    } else {
      log(`会话 ${sessionId} 的 agentPresets 服务未就绪，裸恢复会丢执行类工具`);
    }

    // resume 返回 AgentHandle{agent, dispose}；agent 已注册，直接用 handle 发。
    const agents = getAgents();
    let agent;
    try {
      const handle = await agents.resume({ resumeSessionId: sessionId, ...(agentOptions ? { agentOptions } : {}), ...(setup ? { setup } : {}) });
      agent = handle?.agent ?? agents.get?.(sessionId);
    } catch (error) {
      // 竞态兜底②：浏览器抢先建了写句柄，resume 抛 SessionAlreadyOwned
      // （"already owned by an active write handle"）。改为接管它的 live agent 续跑，
      // 给它最多 ~2.5s 完成注册（客户端打开是异步的，句柄可能先于 agent 就绪）。
      const msg = error instanceof Error ? error.message : String(error);
      if (/already owned|active write handle|SessionAlreadyOwned/i.test(msg)) {
        for (let attempt = 0; attempt < 6; attempt += 1) {
          if (tryAdoptLiveAgent(sessionId, events)) return true;
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
        log(`重启自动继续：${sessionId} 写句柄被占且迟迟拿不到 live agent，放弃本会话: ${msg}`);
      }
      throw error;
    }
    if (!agent || typeof agent.followup !== 'function') {
      throw new Error('resume 成功但 live agent 不可用');
    }
    agent.followup(createUserMessage(RESTART_CONTINUE_TEXT));
    restoreQueuedMessages(agent, events, sessionId);
    continuedSessions.add(sessionId);
    return true;
  }

  /**
   * 启动扫描：找窗口内回合未闭合的冷会话并恢复。全量异常吞掉，只记日志。
   * @param {string} trigger - 触发来源（boot / toggle-on），仅用于日志。
   */
  async function scanAndResumeOnce(trigger) {
    if (restarting) return;
    restarting = true;
    try {
      const conf = cached ?? (await loadConfig());
      emit('scan', `${trigger} enabled=${conf.restart.enabled}`);
      if (!conf.restart.enabled) return;
      // sessionQuery 由 index.js 经 ctx.inject 注入（插件 scope 跨不到
      // session-controller 的服务，resolve/属性读都拿不到，实测 30s 后仍未就绪）。
      const query = queryProvider?.() ?? safeResolve(ctx, 'sessionQuery');
      if (!query || typeof query.listSessions !== 'function' || typeof query.observeSession !== 'function') {
        log(`重启自动继续(${trigger})：sessionQuery 未就绪，本轮跳过`);
        emit('scan-skip', `${trigger} sessionQuery 未就绪`);
        return;
      }
      const records = (await query.listSessions()) ?? [];
      emit('scan-records', `${trigger} total=${records.length}`);
      const now = Date.now();
      const windowMs = conf.restart.windowMs;
      // 候选选取：优先按「会话文件落盘 mtime（最后活动时间）」筛窗口内的会话，而不是按
      // 创建时间截断前 N 个。宿主 listSessions 按 header.createdAt 降序，老而活跃的会话
      // （创建很早、一直在用）会被新建会话挤出前 N 名而漏续（实测 session-43a60a6b 的
      // createdAt 排第 75，重启 10 秒内被中断却没被扫到）。用 mtime 天然贴近「最后活动」。
      // 注意：不再用 !r.live 过滤——用户要求「重启异常中断的会话不管是否已被浏览器
      // 打开都要自动继续」。live 与否在下面的循环里分别处理（running/已续过跳过，
      // idle 的直接接管续跑）。
      const eligible = records.filter((r) => {
        const header = r?.header;
        return (
          typeof header?.id === 'string' && header.id !== '' &&
          header?.origin !== 'subagent' &&
          typeof query.observeSession === 'function'
        );
      });
      const mtimeById = await collectSessionMtimes();
      let candidates;
      if (mtimeById.size > 0) {
        const scored = eligible.map((r) => {
          const m = mtimeById.get(r.header.id);
          return { record: r, mtime: typeof m === 'number' ? m : -Infinity };
        });
        // 只深读「最后活动时间落在窗口内」的会话；拿不到 mtime 的（如纯内存 live、尚未
        // 落盘）保守纳入、排最后，交给下面的 events 判定兜底。按 mtime 从新到旧排后截
        // 一个安全上限，防止极端情况下一次冷读过多。
        const fresh = scored.filter((s) => s.mtime === -Infinity || now - s.mtime <= windowMs);
        fresh.sort((a, b) => b.mtime - a.mtime);
        candidates = fresh.slice(0, CANDIDATE_SCAN_MAX).map((s) => s.record);
        emit(
          'scan-candidates-mtime',
          `${trigger} total=${scored.length} inWindow=${fresh.length} scanned=${candidates.length}`,
        );
      } else {
        // 读不到 sessions 目录（异常兜底）：退回旧的「前 40」，保持不变更坏的语义。
        candidates = eligible.slice(0, 40);
      }
      emit('scan-candidates', `${trigger} candidates=${candidates.length}`);

      const hits = [];
      for (const record of candidates) {
        const sessionId = record.header.id;
        // 不再一律跳过 live 会话：用户要求「重启异常中断的会话，不管是否已被浏览器
        // 打开都要自动继续」。已 live 的交给 resumeOne→tryAdoptLiveAgent 接管续跑；
        // 只跳过「正在跑回合的」和「本进程已续过的」，避免重复注入。
        let liveAgent;
        try {
          liveAgent = getAgents()?.get?.(sessionId);
        } catch {
          liveAgent = undefined;
        }
        if (liveAgent && (liveAgent.status === 'running' || continuedSessions.has(sessionId))) continue;
        let events;
        let header;
        try {
          const observation = await query.observeSession(sessionId, { projectionMode: 'none' });
          events = observation?.events ?? [];
          header = observation?.header ?? record.header;
        } catch (error) {
          log(`重启自动继续：冷读 ${sessionId} 失败跳过: ${error instanceof Error ? error.message : String(error)}`);
          continue;
        }
        if (events.length === 0) continue;
        // 空壳会话（界面一打开「新会话」页就会落盘：只有 session/preset/sandbox 等
        // header 事件）不是被打断的回合，绝不能续命，否则每次重启都凭空多出一个
        // 「新建会话」并被塞入重启恢复文案。要求至少有一段真实回合历史。
        const hasTurnHistory = events.some((ev) => ev?.type === 'turn/start' || ev?.type === 'user/message');
        if (!hasTurnHistory) {
          emit('scan-skip-empty', `${trigger} ${sessionId} 空壳会话（无 turn/start 与 user/message）`);
          continue;
        }
        // 找最后一个 turn/end（冷读时 session-query 会把崩溃孤儿回合折叠成
        // turn/end(interrupted)，时间戳=崩溃前最后事件时间）与最后一个 turn/start。
        let lastEnd = null;
        let lastStart = null;
        for (let i = events.length - 1; i >= 0; i -= 1) {
          const ev = events[i];
          if (!ev) continue;
          if (ev.type === 'turn/end' && lastEnd === null) lastEnd = ev;
          if (ev.type === 'turn/start' && lastStart === null) lastStart = ev;
          if (lastEnd && lastStart) break;
        }
        // lastStart 初值是 null（不是 undefined），判断必须用 !== null：
        // 用 !== undefined 会让「没有 turn/start」的会话恒被当成 openTurn。
        const openTurn = lastStart !== null && (lastEnd === null || (lastStart.seq ?? 0) > (lastEnd.seq ?? 0));
        // 真实事件结构 {type:'turn/end', data:{reason:{kind}}}（合成事件同层；mock 兼容顶层 reason）。
        const endReason = lastEnd?.data?.reason ?? lastEnd?.reason;
        // 可恢复的打断 = 合成 interrupted（硬中断 kill/OOM）或 aborted+disposed（宿主优雅重启回收，
        // systemctl restart 会把未闭合回合写盘收尾成 aborted/disposed）。用户手动停是 aborted+user，不恢复。
        const endKind = endReason?.kind;
        const interrupted =
          endKind === 'interrupted' ||
          (endKind === 'aborted' && endReason?.reason?.kind === 'disposed') ||
          (openTurn && lastEnd === null);
        if (!interrupted) continue;
        const lastEvent = events[events.length - 1];
        const lastTime = Number(lastEvent?.time ?? 0);
        if (!Number.isFinite(lastTime) || now - lastTime > windowMs) {
          emit('scan-window-out', `${trigger} ${sessionId} lastTime=${lastTime} age=${now - lastTime}ms window=${windowMs}ms`);
          continue; // 窗口外不恢复（不拉黑）
        }
        hits.push({ sessionId, header, events, lastTime });
      }

      hits.sort((a, b) => b.lastTime - a.lastTime);
      const picked = hits.slice(0, conf.restart.limit);
      emit('scan-hits', `${trigger} hits=${hits.length} picked=${picked.length}`);
      if (picked.length === 0) {
        log(`重启自动继续(${trigger})：窗口内无中断会话`);
        return;
      }
      log(`重启自动继续(${trigger})：发现 ${hits.length} 个中断会话，恢复前 ${picked.length} 个`);
      // 分步自适应恢复：先拉一批，等回合跑起来再按余量加下一批，越接近上限步进越小。
      const plan = resumePlan(totalOf(), conf.restart.limit);
      const targets = picked.slice(0, plan.planned);
      emit('resume-plan', `${trigger} cap=${plan.cap} capacity=${plan.capacity} planned=${plan.planned} initial=${plan.initial} step=${plan.step}`);
      let resumedCount = 0;
      let cursor = 0;
      let batchSize = Math.min(plan.initial, targets.length);
      let stepSize = plan.step;
      while (cursor < targets.length) {
        let resumedInBatch = 0;
        while (cursor < targets.length && resumedInBatch < batchSize) {
          const hit = targets[cursor];
          // 内存护栏：余量不够就不再往下恢复，宁可少恢复也不要把宿主顶到 OOM。
          const headroom = headroomOf();
          if (headroom !== null && headroom < RESUME_MIN_HEADROOM_BYTES) {
            const left = Math.round(headroom / 1048576);
            const need = Math.round(RESUME_MIN_HEADROOM_BYTES / 1048576);
            emit('resume-skip-memory', `${trigger} ${hit.sessionId} headroom=${left}MB need=${need}MB resumed=${resumedCount}/${targets.length}`);
            log(`重启自动继续：内存余量不足（剩 ${left}MB，需要 ${need}MB），跳过剩余 ${targets.length - resumedCount} 个会话`);
            return;
          }
          try {
            await resumeOne(hit.sessionId, hit.events, conf, hit.header);
            resumedCount += 1;
            resumedInBatch += 1;
            emit('resume-ok', `${trigger} ${hit.sessionId}`);
            log(`重启自动继续：已恢复 ${hit.sessionId}（${resumedCount}/${targets.length}）`);
          } catch (error) {
            emit('resume-fail', `${trigger} ${hit.sessionId} ${error instanceof Error ? error.message : String(error)}`);
            log(`重启自动继续：恢复 ${hit.sessionId} 失败: ${error instanceof Error ? error.message : String(error)}`);
          }
          cursor += 1;
          // 批内错开节奏，避免启动即风暴。
          if (cursor < targets.length && resumedInBatch < batchSize) {
            await new Promise((resolve) => setTimeout(resolve, 1500));
          }
        }
        if (cursor >= targets.length) break;
        // 等这一批的回合真正跑起来（工具/浏览器开始吃内存）再量下批的余量。
        await new Promise((resolve) => setTimeout(resolve, RESUME_SETTLE_MS));
        const headroom = headroomOf();
        const left = headroom === null ? null : Math.round(headroom / 1048576);
        const allowed = headroom === null ? stepSize : Math.floor((headroom - RESUME_MIN_HEADROOM_BYTES) / RESUME_SESSION_BUDGET_BYTES);
        const next = Math.min(stepSize, allowed);
        emit('resume-staged', `${trigger} resumed=${resumedCount}/${targets.length} next=${Math.max(0, next)} step=${stepSize} headroom=${left === null ? 'unknown' : `${left}MB`}`);
        if (next <= 0) {
          emit('resume-skip-memory', `${trigger} headroom=${left === null ? 'unknown' : `${left}MB`} need=${Math.round(RESUME_MIN_HEADROOM_BYTES / 1048576)}MB stepped resumed=${resumedCount}/${targets.length}`);
          log(`重启自动继续：内存余量不足以再加一批（剩 ${left ?? '未知'}MB），已恢复 ${resumedCount}/${targets.length} 个`);
          break;
        }
        batchSize = next;
        stepSize = Math.max(1, Math.floor(stepSize / 2));
      }
      log(`重启自动继续(${trigger})：分步恢复完成，已恢复 ${resumedCount}/${targets.length} 个`);
    } catch (error) {
      emit('scan-fail', `${trigger} ${error instanceof Error ? error.message : String(error)}`);
      log(`重启自动继续扫描失败: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      restarting = false;
    }
  }

  /** 取 turn/end 的 reason：live 事件在 data 里，mock/旧形状可能在顶层。 */
  function turnEndReason(event) {
    return event?.data?.reason ?? event?.reason;
  }

  /** 清掉某会话等待中的计时器（新回合结束时旧的待续任务即作废）。 */
  function clearPending(map, sessionId) {
    const state = map.get(sessionId);
    if (state?.timer !== undefined) {
      clearTimeout(state.timer);
      state.timer = undefined;
    }
  }

  /**
   * live 事件处理：限流（429）与异常中断两个模式共用一个 turn/end 监听，
   * 重复按 429 优先、异常兜底的顺序分派，避免同一事件被续跑两次。
   * @param {object} session - live Session（宿主 firehose 回调第一参）。
   * @param {object} event - SessionEvent（{type,seq,time,data}）。
   */
  function onSessionEvent(session, event) {
    try {
      if (!event || event.type !== 'turn/end') return;
      const sessionId = session?.id;
      if (!sessionId) return;
      const reason = turnEndReason(event);
      const conf = cached ?? DEFAULT_AUTO_RESUME_CONFIG;
      // 任何新回合结束都作废上一轮挂着的待续计时器。
      clearPending(rateLimitStates, sessionId);
      clearPending(abnormalStates, sessionId);
      if (reason?.kind === 'completed') {
        // 成功回合清零两个模式的连败计数。
        const rl = rateLimitStates.get(sessionId);
        if (rl) rl.attempts = 0;
        const ab = abnormalStates.get(sessionId);
        if (ab) ab.attempts = 0;
        return;
      }
      const isRateLimit = reason?.kind === 'error' && reason?.error?.code === 'RATE_LIMIT';
      // 429 优先归限流逻辑（它按 Retry-After 精确等待）；限流开关没开才落到异常模式。
      if (isRateLimit && conf.rateLimit.enabled) {
        handleRateLimitEvent(session, sessionId, reason, conf);
        return;
      }
      if (conf.abnormal.enabled) handleAbnormalEvent(session, sessionId, reason, conf);
    } catch (error) {
      log(`自动继续事件处理异常: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * 限流事件处理：turn/end(error, RATE_LIMIT) → 等待后 followup 继续。
   * @param {object} session - live Session
   * @param {string} sessionId - 会话 id
   * @param {object} reason - turn/end 的 reason
   * @param {object} conf - 当前配置
   */
  function handleRateLimitEvent(session, sessionId, reason, conf) {
    // 子会话不抢跑；只在 live agent 存在时接管（冷会话归重启自动继续管）。
    if (session?.header?.origin === 'subagent') return;
    if (getAgents()?.get?.(sessionId) === undefined) return;

    let state = rateLimitStates.get(sessionId);
    if (!state) {
      state = { attempts: 0, timer: undefined };
      rateLimitStates.set(sessionId, state);
    }
    if (state.attempts >= conf.rateLimit.maxAttempts) {
      emit('rate-limit-stop', sessionId); log(`限流自动继续：${sessionId} 连续限流已达上限 ${conf.rateLimit.maxAttempts}，停止自动继续`);
      return;
    }
    // 有 Retry-After 按服务商指定时间精确等；没带等默认时长。
    const retryAfter = Number(reason?.error?.providerRetryAfterMs);
    const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : conf.rateLimit.waitMs;
    // 同一会话等待中的重复限流事件：重置计时器，不叠加尝试计数。
    if (state.timer !== undefined) clearTimeout(state.timer);
    state.attempts += 1;
    state.timer = setTimeout(() => {
      state.timer = undefined;
      try {
        const agent = getAgents()?.get?.(sessionId);
        if (agent && typeof agent.followup === 'function') {
          agent.followup(createUserMessage(RATE_LIMIT_CONTINUE_TEXT));
          emit('rate-limit-continue', sessionId); log(`限流自动继续：${sessionId} 等待 ${Math.round(waitMs / 1000)}s 后已发继续（第 ${state.attempts}/${conf.rateLimit.maxAttempts} 次）`);
        }
      } catch (error) {
        log(`限流自动继续：发送继续失败 ${sessionId}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }, waitMs);
    emit('rate-limit-hit', sessionId); log(`限流自动继续：${sessionId} 遇 429，${Math.round(waitMs / 1000)}s 后自动继续（第 ${state.attempts}/${conf.rateLimit.maxAttempts} 次）`);
  }

  /**
   * 这个 turn/end 算不算「异常中断」：非正常完成、非策略拦停、非用户手动停。
   * blocked 是 preStep 主动拒绝（审批拒绝/预算闸门等），续跑也只会再次被拦，不算异常。
   */
  function isAbnormalEnd(reason) {
    if (!reason || typeof reason.kind !== 'string') return false;
    if (reason.kind === 'completed' || reason.kind === 'blocked') return false;
    if (reason.kind === 'aborted' && reason.reason?.kind === 'user') return false;
    return true; // error / max-tokens / aborted(disposed 等) / interrupted / 其他
  }

  /**
   * 异常中断事件处理：非正常结束的回合 → 等配置时长后 followup 带护栏的继续。
   * @param {object} session - live Session
   * @param {string} sessionId - 会话 id
   * @param {object} reason - turn/end 的 reason
   * @param {object} conf - 当前配置
   */
  function handleAbnormalEvent(session, sessionId, reason, conf) {
    if (!isAbnormalEnd(reason)) return;
    if (session?.header?.origin === 'subagent') return;
    // 只在 live agent 存在时接管：宿主正在关闭/会话已销毁时没有可续的 agent，
    // 这种冷下来的中断交给「重启自动继续」在下次启动时处理。
    if (getAgents()?.get?.(sessionId) === undefined) return;

    let state = abnormalStates.get(sessionId);
    if (!state) {
      state = { attempts: 0, timer: undefined };
      abnormalStates.set(sessionId, state);
    }
    if (state.attempts >= conf.abnormal.maxAttempts) {
      emit('abnormal-stop', sessionId); log(`异常中断自动继续：${sessionId} 连续异常已达上限 ${conf.abnormal.maxAttempts}，停止自动继续`);
      return;
    }
    let waitMs = conf.abnormal.waitMs;
    // 429 落到这里说明限流开关没开：有 Retry-After 就按它等，别 5 秒后白撞一次。
    if (reason?.kind === 'error' && reason?.error?.code === 'RATE_LIMIT') {
      const retryAfter = Number(reason.error.providerRetryAfterMs);
      if (Number.isFinite(retryAfter) && retryAfter > 0) waitMs = Math.min(retryAfter, 60 * 60 * 1000);
    }
    if (state.timer !== undefined) clearTimeout(state.timer);
    state.attempts += 1;
    state.timer = setTimeout(() => {
      state.timer = undefined;
      try {
        const agent = getAgents()?.get?.(sessionId);
        if (agent && typeof agent.followup === 'function') {
          agent.followup(createUserMessage(ABNORMAL_CONTINUE_TEXT));
          emit('abnormal-continue', sessionId); log(`异常中断自动继续：${sessionId} 已发继续（第 ${state.attempts}/${conf.abnormal.maxAttempts} 次）`);
        }
      } catch (error) {
        log(`异常中断自动继续：发送继续失败 ${sessionId}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }, waitMs);
    emit('abnormal-hit', `${sessionId} kind=${reason?.kind ?? 'unknown'} wait=${Math.round(waitMs / 1000)}s`);
    log(`异常中断自动继续：${sessionId} 回合异常结束（${reason?.kind ?? 'unknown'}），${Math.round(waitMs / 1000)}s 后自动继续（第 ${state.attempts}/${conf.abnormal.maxAttempts} 次）`);
  }

  /**
   * 启动入口：读配置，按开关挂监听/安排扫描。
   * 扫描延迟数秒（等服务装配齐）；sessionQuery 未就绪时兜底再试一次。
   */
  async function start() {
    const conf = await loadConfig();
    // 方案 A：配置文件被删 → 启动即补默认模板（幂等，存在则不动）。
    await ensureConfigFile();
    emit('start', `restart=${conf.restart.enabled} rateLimit=${conf.rateLimit.enabled} abnormal=${conf.abnormal.enabled}`);
    if (conf.restart.enabled) {
      setTimeout(() => void scanAndResumeOnce('boot'), 8000);
      // sessionQuery 装配慢时的兜底：30s 再试一轮（防重入，双跑无害）。
      setTimeout(() => void scanAndResumeOnce('boot-retry'), 30000);
    }
    syncSessionWatcher(conf);
  }

  /**
   * 注入 sessionQuery 提供者（index.js 经 ctx.inject(['sessionQuery']) 回调）。
   * 首次拿到且重启开关开着时补一轮扫描（覆盖 inject 晚于 30s 兜底的时序）。
   * @param {() => object|null} provider
   */
  /** 取 agents 注册表：优先注入提供者，兜底 safeResolve（仅在声明过 inject 的 scope 有效）。 */
  function getAgents() {
    return agentsProvider?.() ?? safeResolve(ctx, 'agents');
  }

  function setDefaultModelProvider(provider) {
    defaultModelProvider = provider;
  }

  function getDefaultModel() {
    return defaultModelProvider?.() ?? safeResolve(ctx, 'agentDefaultModel');
  }

  /**
   * 注入 agents 服务提供者（与 setQueryProvider 同一回调注入）。
   * @param {() => object|null} provider
   */
  function setAgentsProvider(provider) {
    agentsProvider = provider;
  }

  /**
   * 注入 agentPresets 服务提供者（index.js 经 ctx.inject(['agentPresets']) 回调）。
   * 缺它 resume 只能裸恢复，preset 里的 bash/文件读写等工具全部丢失。
   * @param {() => object|null} provider
   */
  function setPresetsProvider(provider) {
    presetsProvider = provider;
  }

  function setQueryProvider(provider) {
    const first = queryProvider === null && provider != null;
    queryProvider = provider;
    if (first) {
      emit('query-ready', 'sessionQuery 注入完成');
      const conf = cached;
      if (conf?.restart?.enabled) void scanAndResumeOnce('query-ready');
    }
  }

  /** 卸载（ctx.effect 生命周期）。 */
  function dispose() {
    if (sessionEventsDispose !== null) {
      try {
        sessionEventsDispose();
      } catch {
        // 忽略
      }
      sessionEventsDispose = null;
    }
    for (const state of rateLimitStates.values()) {
      if (state.timer !== undefined) clearTimeout(state.timer);
    }
    rateLimitStates.clear();
    for (const state of abnormalStates.values()) {
      if (state.timer !== undefined) clearTimeout(state.timer);
    }
    abnormalStates.clear();
  }

  /** 本机内存画像 + 恢复计划（RPC 给设置页显示动态说明用，只读）。 */
  function memoryProfile() {
    const totalBytes = totalOf();
    const headroom = headroomOf();
    const limit = cached?.restart?.limit ?? DEFAULT_AUTO_RESUME_CONFIG.restart.limit;
    return { totalBytes, headroomBytes: headroom, ...resumePlan(totalBytes, limit) };
  }

  return { config, saveConfig, start, dispose, setQueryProvider, setAgentsProvider, setDefaultModelProvider, setPresetsProvider, memoryProfile, wasAutoCreated: () => configAutoCreated, _scanForTest: scanAndResumeOnce, _ensureConfigFileForTest: ensureConfigFile };
}
