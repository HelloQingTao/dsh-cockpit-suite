/**
 * dsh-cockpit-build — 单源多包构建库（唯一构建入口）
 *
 * 一套分片源（core/src/core/*.js + suite/src/features/*.js）→ 构建出：
 *   core 包 / 6 个功能包 / suite 聚合包
 * 功能包按「整分片 + 符号闭包」抽取：分片改动自动流到所有包含它的包，
 * 不再手抄快照（旧 6 包的 lib/client.js 是手抄的，已与源漂移）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PKG_ROOT = path.resolve(HERE, '..');
export const CORE_SRC = path.join(PKG_ROOT, 'dsh-cockpit-core', 'src', 'core');
export const FEAT_SRC = path.join(PKG_ROOT, 'dsh-cockpit-suite', 'src', 'features');

/* ---------------- 分片读取与语句切分 ---------------- */

export function splitTopLevel(src) {
  // 逐字符扫描，按顶层语句边界切分（不引第三方解析器：node_modules 无 acorn）
  const stmts = [];
  let depth = 0, i = 0, start = 0, n = src.length;
  let inStr = null, inTpl = 0, inLine = false, inBlock = false, inRegex = false;
  const push = (end) => {
    const text = src.slice(start, end);
    if (text.trim()) stmts.push({ start, end, text });
    start = end;
  };
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (inLine) { if (c === '\n') inLine = false; i++; continue; }
    if (inBlock) { if (c === '*' && d === '/') { inBlock = false; i += 2; continue; } i++; continue; }
    if (inStr) {
      if (c === '\\') { i += 2; continue; }
      if (c === inStr) inStr = null;
      i++; continue;
    }
    if (inTpl) {
      if (c === '\\') { i += 2; continue; }
      if (c === '`') { inTpl = 0; i++; continue; }
      if (c === '$' && d === '{') { inTpl++; i += 2; continue; }
      if (c === '}' && inTpl > 1) { inTpl--; i++; continue; }
      i++; continue;
    }
    if (inRegex) {
      if (c === '\\') { i += 2; continue; }
      if (c === '/') { inRegex = false; }
      i++; continue;
    }
    if (c === '/' && d === '/') { inLine = true; i += 2; continue; }
    if (c === '/' && d === '*') { inBlock = true; i += 2; continue; }
    if (c === '"' || c === "'") { inStr = c; i++; continue; }
    if (c === '`') { inTpl = 1; i++; continue; }
    if (c === '/') {
      // 正则字面量判定：前一个有效字符是运算符/括号/逗号/等号/return 等
      const prev = src.slice(Math.max(0, i - 12), i).match(/([A-Za-z_$0-9)\]])\s*$/);
      const kw = /(?:^|[^A-Za-z_$])(?:return|typeof|case|in|of|new|delete|void|throw|do|else)\s*$/.test(src.slice(Math.max(0, i - 12), i));
      if (!prev || kw) { inRegex = true; i++; continue; }
      i++; continue;
    }
    if (c === '{' || c === '(' || c === '[') { depth++; i++; continue; }
    if (c === '}' || c === ')' || c === ']') { depth--; i++; continue; }
    if (c === ';' && depth === 0) { push(i + 1); i++; continue; }
    if (c === '\n' && depth === 0) {
      // 无分号风格：换行处若下一行以新语句开头则切分
      const rest = src.slice(i + 1).replace(/^[ \t]*\n/, '');
      const head = src.slice(start, i);
      const looksEnded = /[)}\]]\s*$/.test(head) || /^\s*(?:async\s+)?(?:function|const|let|var|class|if|for|while|try|return|switch)\b/.test(rest);
      if (looksEnded && rest.trim()) { push(i + 1); i++; continue; }
    }
    i++;
  }
  if (start < n) push(n);
  return stmts;
}

const NAME_RE = /^\s*(?:async\s+)?(?:function\s*\*?\s*([A-Za-z_$][\w$]*)|class\s+([A-Za-z_$][\w$]*)|(?:const|let|var)\s+([A-Za-z_$][\w$]*))/;
const DECL_RE = /^\s*(?:export\s+)?(?:async\s+)?(?:function\s*\*?\s*([A-Za-z_$][\w$]*)|class\s+([A-Za-z_$][\w$]*)|(?:const|let|var)\s+([\s\S]*))/;

/** 剥掉语句开头连续的注释行（单行注释与块注释），让声明正则能锚定到真正的代码开头 */
function stripLeadingComments(text) {
  let s = text.replace(/^[ \t\r\n]+/, '');
  for (;;) {
    if (s.startsWith('//')) {
      const nl = s.indexOf('\n');
      if (nl < 0) return '';
      s = s.slice(nl + 1).replace(/^[ \t\r\n]+/, '');
      continue;
    }
    if (s.startsWith('/*')) {
      const end = s.indexOf('*/', 2);
      if (end < 0) return '';
      s = s.slice(end + 2).replace(/^[ \t\r\n]+/, '');
      continue;
    }
    return s;
  }
}

function stmtName(text) {
  const m = NAME_RE.exec(stripLeadingComments(text));
  return m ? (m[1] || m[2] || m[3]) : null;
}

/** 一条语句声明的全部名字（支持 `const a = 1, b = 2` 与解构粗略取首名） */
export function stmtNames(text) {
  const m = DECL_RE.exec(stripLeadingComments(text));
  if (!m) return [];
  if (m[1] || m[2]) return [m[1] || m[2]];
  // const/let/var：按顶层逗号切声明符
  const decl = m[3] || '';
  const names = [];
  let depth = 0, cur = '', inStr = null, i = 0;
  for (; i < decl.length; i++) {
    const c = decl[i];
    if (inStr) { cur += c; if (c === '\\') { cur += decl[++i] || ''; continue; } if (c === inStr) inStr = null; continue; }
    if (c === '"' || c === "'" || c === '`') { inStr = c; cur += c; continue; }
    if ('{(['.includes(c)) depth++;
    if ('})]'.includes(c)) depth--;
    if (c === ',' && depth === 0) { names.push(cur); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim()) names.push(cur);
  return names
    .map((d) => {
      const t = d.trim().replace(/^\.\.\./, '');
      if (t.startsWith('{') || t.startsWith('[')) return null; // 解构：跳过（不参与闭包判定）
      const nm = /^([A-Za-z_$][\w$]*)/.exec(t);
      return nm ? nm[1] : null;
    })
    .filter(Boolean);
}

function loadShards(dir, prefix) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((f) => /^\d+\.js$/.test(f))
    .sort((a, b) => parseInt(a, 10) - parseInt(b, 10))
    .map((f) => {
      const src = fs.readFileSync(path.join(dir, f), 'utf8');
      const id = `${prefix}/${f}`;
      const stmts = splitTopLevel(src).map((s, i) => ({ ...s, name: stmtName(s.text), index: i, shard: id }));
      return { id, file: path.join(dir, f), src, stmts };
    });
}

let _registry = null;
export function registry() {
  if (_registry) return _registry;
  const shards = [...loadShards(CORE_SRC, 'core'), ...loadShards(FEAT_SRC, 'feat')];
  const byName = new Map();
  const byShard = new Map();
  for (const sh of shards) {
    byShard.set(sh.id, sh);
    for (const st of sh.stmts) {
      const names = stmtNames(st.text);
      st.names = names;
      for (const nm of names) {
        if (!byName.has(nm)) byName.set(nm, []);
        byName.get(nm).push(st);
      }
    }
  }
  _registry = { shards, byName, byShard };
  return _registry;
}

/* ---------------- 依赖闭包 ---------------- */

const IDENT_RE = /[A-Za-z_$][\w$]*/g;
const NONREF = new Set(['true', 'false', 'null', 'undefined', 'this', 'super', 'new', 'typeof', 'instanceof',
  'in', 'of', 'return', 'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'default', 'break', 'continue',
  'try', 'catch', 'finally', 'throw', 'function', 'class', 'const', 'let', 'var', 'void', 'delete', 'yield',
  'await', 'async', 'extends', 'static', 'get', 'set', 'import', 'export', 'from']);

function freeIdents(text) {
  // 去掉字符串/注释/属性访问右侧，再做粗粒度标识符收集
  let s = text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
  s = s.replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g, ' ');
  s = s.replace(/(\.\s*)([A-Za-z_$][\w$]*)/g, '$1_');
  s = s.replace(/([{,]\s*)([A-Za-z_$][\w$]*)(\s*:)/g, '$1_$3'); // 对象字面量键
  const out = new Set();
  let m;
  IDENT_RE.lastIndex = 0;
  while ((m = IDENT_RE.exec(s))) if (!NONREF.has(m[0])) out.add(m[0]);
  return out;
}

export function freeIdentsOf(text) {
  return freeIdents(text);
}

export function collect({ shards: seedIds = [], symbols = [], warn = console.warn, externals = [], scope = null, dry = false }) {
  const { byShard, byName } = registry();
  const ext = new Set(externals);
  const inScope = (shardId) => !scope || scope.includes(shardId.split('/')[0]);
  const picked = new Map(); // key = shardId + '#' + index
  const addStmt = (st) => {
    const key = `${st.shard}#${st.index}`;
    if (picked.has(key)) return false;
    picked.set(key, st);
    return true;
  };
  for (const id of seedIds) {
    const sh = byShard.get(id);
    if (!sh) throw new Error(`[kit] 未知分片: ${id}`);
    for (const st of sh.stmts) addStmt(st);
  }
  for (const name of symbols) {
    const cands = byName.get(name);
    if (!cands || !cands.length) throw new Error(`[kit] 未知符号: ${name}`);
    if (cands.length > 1) warn(`[kit] 符号 ${name} 在多个分片声明: ${cands.map((c) => c.shard).join(', ')}（取首个）`);
    addStmt(cands[0]);
  }
  // 闭包：被引用但未声明的名字，若在注册表里且作用域内就补进来
  const declared = () => {
    const s = new Set();
    for (const st of picked.values()) for (const nm of st.names || []) s.add(nm);
    return s;
  };
  let changed = true, guard = 0;
  while (changed && guard++ < 60) {
    changed = false;
    const have = declared();
    for (const st of [...picked.values()]) {
      for (const id of freeIdents(st.text)) {
        if (have.has(id) || ext.has(id)) continue;
        const cands = byName.get(id);
        if (!cands || !cands.length) continue;
        const pick = cands.find((c) => inScope(c.shard)) || cands[0];
        if (!inScope(pick.shard)) continue;
        if (addStmt(pick)) changed = true;
      }
    }
  }
  const list = [...picked.values()];
  // 顺序：先按分片顺序（core 在前、feat 数字升序），同分片内按原始语句顺序
  const order = new Map();
  registry().shards.forEach((sh, i) => order.set(sh.id, i));
  list.sort((a, b) => (order.get(a.shard) - order.get(b.shard)) || (a.index - b.index));
  // 同名重复检测
  const seen = new Map();
  for (const st of list) {
    for (const nm of st.names || []) {
      if (seen.has(nm) && seen.get(nm) !== st) {
        warn(`[kit] 重复声明 ${nm}: ${seen.get(nm).shard} 与 ${st.shard}`);
      } else seen.set(nm, st);
    }
  }
  if (dry) {
    const declaredSet = declared();
    const refs = new Set();
    for (const st of list) for (const id of freeIdents(st.text)) refs.add(id);
    const missing = [...refs].filter((x) => !declaredSet.has(x) && !ext.has(x));
    return { stmts: list, text: renderStmts(list), missing };
  }
  return list;
}

/* ---------------- 显式语句选取（按 分片+符号名） ---------------- */

/**
 * 按「分片 + 符号名」精确选取语句，不做闭包扩张。
 * entries: [{ shard: 'feat/05.js', name: 'syncContentAlign' }]
 * 返回按分片顺序、同分片内原始顺序排好的语句数组。
 */
export function selectStatements(entries, { warn = console.warn } = {}) {
  const { byShard } = registry();
  const picked = [];
  const seen = new Set();
  for (const e of entries) {
    const sh = byShard.get(e.shard);
    if (!sh) throw new Error(`[kit] 未知分片: ${e.shard}`);
    const st = sh.stmts.find((s) => (s.names || []).includes(e.name));
    if (!st) throw new Error(`[kit] 分片 ${e.shard} 中没有符号 ${e.name}`);
    const key = `${st.shard}#${st.index}`;
    if (seen.has(key)) continue;
    seen.add(key);
    picked.push(st);
  }
  const order = new Map();
  registry().shards.forEach((sh, i) => order.set(sh.id, i));
  picked.sort((a, b) => (order.get(a.shard) - order.get(b.shard)) || (a.index - b.index));
  const dup = new Map();
  for (const st of picked) {
    for (const nm of st.names || []) {
      if (dup.has(nm)) warn(`[kit] 选取内重复声明 ${nm}: ${dup.get(nm).shard} 与 ${st.shard}`);
      else dup.set(nm, st);
    }
  }
  return picked;
}

/* ---------------- 输出 ---------------- */

export function renderStmts(stmts) {
  return stmts.map((s) => s.text.replace(/\s+$/, '')).join('\n');
}

export function writeFile(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  const rel = path.relative(PKG_ROOT, file);
  console.log(`  ✓ ${rel}  ${text.length}B`);
}

export function readSrc(pkg, ...rest) {
  return fs.readFileSync(path.join(PKG_ROOT, pkg, 'src', ...rest), 'utf8');
}

export function pkgVersion(pkg) {
  return JSON.parse(fs.readFileSync(path.join(PKG_ROOT, pkg, 'package.json'), 'utf8')).version;
}

export function banner(pkg, title, lines) {
  return ['/**', ` * ${pkg} — ${title}`, ' * 本文件由 packages/dsh-cockpit-build 生成，请勿手改；改 src/ 或分片后重新 build。', ...lines.map((l) => ` * ${l}`), ' */'].join('\n');
}
