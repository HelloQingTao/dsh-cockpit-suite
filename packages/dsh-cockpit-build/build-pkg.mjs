/**
 * 通用功能包构建器：把一个包的 src/（head.js + recipe.json + local.js + tail.js）
 * 拼成 lib/client.js。
 *
 * recipe.json 的 parts 按「原 frag 里的出现顺序」记录：
 *   { shard: 'feat/05.js', index: 12 }   ← 从分片源取第 index 条语句
 *   { local: 3 }                          ← 取本包 src/local.js 里第 3 条语句
 *
 * 单源保证：分片源改了 → 重跑 build → 所有包含该语句的包一起更新，
 * 不再有手抄快照漂移（旧 search 包就是这么漂的）。
 */
import fs from 'node:fs';
import path from 'node:path';
import * as kit from './kit.mjs';

const PKG_ROOT = kit.PKG_ROOT;

/** 语句原文拼接：保留语句自身缩进，语句之间补一个换行 */
function joinStmts(texts) {
  return texts.map((t) => t.replace(/^\s*\n/, '').replace(/\s+$/, '')).filter((t) => t).join('\n');
}

/** 读取 src/local.js：按 `// @@stmt:N` 标记切块，标记之间的原文即该条语句 */
function readLocals(srcDir) {
  const file = path.join(srcDir, 'local.js');
  if (!fs.existsSync(file)) return [];
  const src = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const marks = [...src.matchAll(/^\/\/ @@stmt:(\d+)\n/gm)];
  return marks.map((m, i) => {
    const start = m.index + m[0].length;
    const end = i + 1 < marks.length ? marks[i + 1].index : src.length;
    return src.slice(start, end).replace(/\n$/, '');
  });
}

/** factory 顶层不能直接调 subscribePref（core 可能还没 apply）→ 统一走 subPref 队列 */
function toFragCode(text) {
  return text.replace(/\bprefListeners\.add\(/g, 'subPref(');
}

export function buildPkg(pkgName) {
  const dir = path.join(PKG_ROOT, pkgName);
  const srcDir = path.join(dir, 'src');
  const head = fs.readFileSync(path.join(srcDir, 'head.js'), 'utf8');
  const tail = fs.readFileSync(path.join(srcDir, 'tail.js'), 'utf8');
  const recipe = JSON.parse(fs.readFileSync(path.join(srcDir, 'recipe.json'), 'utf8'));
  const locals = readLocals(srcDir);
  const reg = kit.registry();

  const texts = [];
  const missing = [];
  for (const part of recipe.parts) {
    if (part.local !== undefined) {
      const t = locals[part.local];
      if (t === undefined) missing.push(`local#${part.local}`);
      else texts.push(t);
      continue;
    }
    const shard = kit.getShard(reg, part.shard);
    if (!shard) { missing.push(`${part.shard}#${part.index}(分片不存在)`); continue; }
    const st = shard.stmts[part.index];
    if (!st) { missing.push(`${part.shard}#${part.index}(越界)`); continue; }
    texts.push(st.text);
  }
  if (missing.length) throw new Error(`[${pkgName}] recipe 解析失败：${missing.join(', ')}`);

  const body = toFragCode(joinStmts(texts));
  const out = `${head}${body}${tail}`;
  const file = path.join(dir, 'lib', 'client.js');
  fs.writeFileSync(file, out);
  const rel = path.relative(PKG_ROOT, file);
  console.log(`  ✓ ${rel}  ${out.length}B  (${texts.length} 条语句)`);
  return out;
}

/** 由 src 重建 recipe.json 之外的检查：把构建产物与旧产物做「去注释去空白」比对 */
export function normalize(code) {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:\\'"`])\/\/[^\n]*/g, '$1 ')
    .replace(/\bsubPref\(/g, 'prefListeners.add(')
    .replace(/\s+/g, '');
}

if (process.argv[1] && process.argv[1].endsWith('build-pkg.mjs')) {
  const pkg = process.argv[2];
  if (!pkg) throw new Error('用法: node build-pkg.mjs <包名>');
  console.log(`[build] ${pkg}`);
  buildPkg(pkg);
}
