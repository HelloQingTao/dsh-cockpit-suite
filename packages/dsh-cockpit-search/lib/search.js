/**
 * dsh-cockpit — 全工作区搜索 host 半（lib/search.js）。
 *
 * 纯 Node fs 实现，不依赖宿主服务：
 * - searchContent(root, query, caseSensitive) → 内容搜索（IDEA Find in Files 平替）
 * - searchNames(root, query)                  → 文件名搜索；query 空串 = 最近修改文件
 *
 * 返回的 path 一律是相对 root 的 POSIX 路径（client 直接拼
 * dsh-resource://file/session/<sid>/<path> 进预览地址）。
 *
 * 性能边界：文件数硬上限（MAX_FILES）+ 单文件大小上限（MAX_FILE_BYTES）+
 * 结果上限（由调用方传入），超出即截断并标 truncated，绝不无界遍历。
 */

import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

const MAX_FILES = 20000;
const MAX_FILE_BYTES = 1_500_000;
const MAX_DIR_DEPTH = 12;

/** 跳过的目录名（工作区根下任意层级命中即跳过整棵子树） */
const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '.svn',
  '.hg',
  'dist',
  'build',
  'out',
  '.next',
  '.cache',
  '.temp',
  '.idea',
  '.vscode',
  'target',
  '__pycache__',
  '.venv',
  'venv',
]);

/** 二进制后缀（小写比较），命中直接不读内容 */
const BINARY_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.bmp', '.tiff', '.svgz',
  '.pdf', '.zip', '.gz', '.tgz', '.bz2', '.xz', '.7z', '.rar', '.tar',
  '.mp3', '.mp4', '.mov', '.avi', '.mkv', '.webm', '.flac', '.ogg', '.wav',
  '.woff', '.woff2', '.ttf', '.otf', '.eot',
  '.exe', '.dll', '.so', '.dylib', '.bin', '.o', '.a', '.class', '.jar',
  '.pyc', '.pdb', '.wasm', '.db', '.sqlite', '.sqlite3', '.parquet',
  '.ds_store', '.zst',
]);

/**
 * 递归收集 root 下所有普通文件的相对 POSIX 路径。
 * @param {string} root - 工作区根（绝对路径）。
 * @returns {Promise<string[]>} 相对路径数组（超 MAX_FILES 截断）。
 */
async function collectFiles(root) {
  const out = [];
  const walk = async (absDir, relDir, depth) => {
    if (out.length >= MAX_FILES || depth > MAX_DIR_DEPTH) return;
    let entries;
    try {
      entries = await readdir(absDir, { withFileTypes: true });
    } catch {
      return; // 无权限/已消失：安静跳过
    }
    for (const entry of entries) {
      if (out.length >= MAX_FILES) return;
      if (entry.name.startsWith('.')) continue; // 隐藏文件/目录全跳
      const rel = relDir ? `${relDir}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        await walk(join(absDir, entry.name), rel, depth + 1);
      } else if (entry.isFile()) {
        out.push(rel);
      }
    }
  };
  await walk(root, '', 0);
  return out;
}

/**
 * 相对路径 → 绝对路径（容忍调用方传 POSIX 相对路径）。
 * @param {string} root - 工作区根。
 * @param {string} relPath - 相对路径。
 * @returns {string}
 */
function absPath(root, relPath) {
  return join(root, ...String(relPath).split('/'));
}

/**
 * 内容搜索：逐文件读文本按行匹配。
 *
 * @param {string} root - 工作区根（绝对路径）。
 * @param {string} query - 搜索词（空串返回空结果）。
 * @param {boolean} caseSensitive - 是否区分大小写。
 * @param {number} limit - 结果上限。
 * @returns {Promise<{results: Array<{path: string, line: number, text: string}>, truncated: boolean, scanned: number}>}
 */
export async function searchContent(root, query, caseSensitive, limit) {
  const q = String(query ?? '');
  if (!q) return { results: [], truncated: false, scanned: 0 };
  const needle = caseSensitive ? q : q.toLowerCase();
  const files = await collectFiles(root);
  const results = [];
  let truncated = false;
  let scanned = 0;
  for (const rel of files) {
    if (results.length >= limit) {
      truncated = true;
      break;
    }
    const ext = rel.slice(rel.lastIndexOf('.')).toLowerCase();
    if (BINARY_EXTS.has(ext)) continue;
    const abs = absPath(root, rel);
    let statInfo;
    try {
      statInfo = await stat(abs);
    } catch {
      continue;
    }
    if (!statInfo.isFile() || statInfo.size > MAX_FILE_BYTES) continue;
    let content;
    try {
      const buf = await readFile(abs);
      // NUL 字节粗判二进制（前 8KB）
      const probe = buf.subarray(0, 8192);
      if (probe.includes(0)) continue;
      content = buf.toString('utf8');
    } catch {
      continue;
    }
    scanned += 1;
    const lines = content.split('\n');
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const hay = caseSensitive ? line : line.toLowerCase();
      const idx = hay.indexOf(needle);
      if (idx === -1) continue;
      // 行太长截中段，保留命中附近 ±80 字符
      let text = line.trim();
      if (text.length > 200) {
        const start = Math.max(0, idx - 80);
        text = (start > 0 ? '…' : '') + line.slice(start, idx + needle.length + 80).trim() + '…';
      }
      results.push({ path: rel, line: i + 1, text });
      if (results.length >= limit) {
        truncated = truncated || i < lines.length - 1;
        break;
      }
    }
  }
  return { results, truncated, scanned };
}

/**
 * 文件名搜索。query 空 = 最近修改（mtime 降序）；
 * 否则不区分大小写子串匹配（basename 命中排前、路径命中排后，mtime 降序兜底）。
 *
 * @param {string} root - 工作区根（绝对路径）。
 * @param {string} query - 搜索词。
 * @param {number} limit - 结果上限。
 * @returns {Promise<{results: string[], truncated: boolean}>}
 */
export async function searchNames(root, query, limit) {
  const q = String(query ?? '').trim().toLowerCase();
  const files = await collectFiles(root);
  if (!q) {
    // 最近修改：stat 并发限量，避免一次打爆 fd
    const dated = [];
    for (let i = 0; i < files.length; i += 1) {
      try {
        const st = await stat(absPath(root, files[i]));
        dated.push({ path: files[i], mtime: st.mtimeMs });
      } catch {
        dated.push({ path: files[i], mtime: 0 });
      }
    }
    dated.sort((a, b) => b.mtime - a.mtime);
    return { results: dated.slice(0, limit).map((d) => d.path), truncated: dated.length > limit };
  }
  const baseHits = [];
  const pathHits = [];
  for (const rel of files) {
    const base = rel.slice(rel.lastIndexOf('/') + 1).toLowerCase();
    if (base.includes(q)) baseHits.push(rel);
    else if (rel.toLowerCase().includes(q)) pathHits.push(rel);
  }
  const merged = [...baseHits, ...pathHits];
  return { results: merged.slice(0, limit), truncated: merged.length > limit };
}

export const SEARCH_LIMITS = { MAX_FILES, MAX_FILE_BYTES, MAX_DIR_DEPTH };
