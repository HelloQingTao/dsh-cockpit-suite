import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { registry, freeIdentsOf, stmtNames, canonicalShardId } from '../dsh-cockpit-build/kit.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(join(here, p), 'utf8').replace(/\n$/, '');

/* ------------------------------------------------------------------ *
 * suite 装配化构建：
 *   残余 = 全量 feat 分片语句 − 子包 recipe 认领的语句
 *   + 残余引用到的共享声明（闭包自动补回，语句很小，双跑已逐条验证安全）
 * 子包 entry 由 suite 的 cordis.patch.yml 插行装载（meta-bundle）。
 * ------------------------------------------------------------------ */

// 1) 收集子包认领的语句（功能分片部分；core 分片由 suite 自带，不在此列）
const SUB_PKGS = [
  'dsh-cockpit-nav',
  'dsh-cockpit-rail',
  'dsh-cockpit-search',
  'dsh-cockpit-theme',
  'dsh-cockpit-composer',
  'dsh-cockpit-autoresume',
];
const reg = registry();
const claimed = new Map(); // '<pkg>/NN.js#i' -> 首个认领它的包
for (const p of SUB_PKGS) {
  const recipe = JSON.parse(readFileSync(join(here, '..', p, 'src', 'recipe.json'), 'utf8'));
  for (const part of recipe.parts) {
    if (!part.shard) continue;
    // recipe 里可能仍写旧 id（feat/NN.js）→ 统一规范成 <pkg>/<file>.js
    const key = `${canonicalShardId(reg, part.shard)}#${part.index}`;
    if (!claimed.has(key)) claimed.set(key, p);
  }
}

// 2) 残余种子 = 全量 − 认领
const featShards = reg.shards.filter((s) => s.id.startsWith('suite/'));
const coreNames = new Set();
for (const sh of reg.shards.filter((s) => s.id.startsWith('core/'))) {
  for (const st of sh.stmts) for (const nm of st.names) coreNames.add(nm);
}

const picked = new Map(); // key -> stmt
for (const sh of featShards) {
  for (const st of sh.stmts) {
    const key = `${st.shard}#${st.index}`;
    if (!claimed.has(key)) picked.set(key, st);
  }
}

// head/tail/versionLine 里声明的名字视为已满足（本文件作用域内）
const selfNames = new Set(['__COCKPIT_VERSION__']);
for (const f of ['src/head.js', 'src/tail.js']) {
  const t = readFileSync(join(here, f), 'utf8');
  const re = /^\s*(?:async\s+)?(?:function\s*\*?\s*([A-Za-z_$][\w$]*)|class\s+([A-Za-z_$][\w$]*)|(?:const|let|var)\s+([A-Za-z_$][\w$]*))/gm;
  let m;
  while ((m = re.exec(t))) selfNames.add(m[1] || m[2] || m[3]);
}

// 3) 闭包补回：残余引用、但只剩子包认领副本的 feat 声明
const added = [];
let changed = true, guard = 0;
while (changed && guard++ < 80) {
  changed = false;
  const declared = new Set(selfNames);
  for (const st of picked.values()) for (const nm of st.names || []) declared.add(nm);
  // 模板字符串插值 ${...} 里的标识符也算引用（freeIdentsOf 会把整段模板吃掉）
function freeIdentsForBackfill(text) {
  const tpl = [...text.matchAll(/\$\{([^}]+)\}/g)].map((m) => m[1]).join(' ');
  return new Set([...freeIdentsOf(text), ...freeIdentsOf(tpl)]);
}

for (const st of picked.values()) {
    for (const id of freeIdentsForBackfill(st.text)) {
      if (declared.has(id) || coreNames.has(id)) continue;
      // 物理搬移后，子包独占语句的来源分片可能已移到 <pkg>/NN.js；补回必须覆盖所有包，
      // 否则 suite 聚合页（如 tint panel）引用搬走的声明会变成未定义符号。
      // 过渡期：先把补回来源放宽到全包，保证搬移前后 bundle 字节一致；待批次4 解除
      // suite 对子包组件的静态引用后，再整体删除补回逻辑，让 suite 真正纯聚合。
      const cands = reg.byName.get(id) || [];
      if (!cands.length) continue;
      // 拆分后共用语句会在多个包各留一份内容相同的副本；按内容去重，避免同一
      // 作用域出现两份 const 声明（SyntaxError），同时保留内容不同的声明（后者生效）。
      const uniq = [];
      const seenText = new Set();
      for (const c of cands) {
        const t = c.text.trim();
        if (seenText.has(t)) continue;
        seenText.add(t);
        uniq.push(c);
      }
      const missing = uniq.filter((c) => !picked.has(`${c.shard}#${c.index}`));
      for (const c of missing) {
        const key = `${c.shard}#${c.index}`;
        picked.set(key, c);
        added.push(`${key} (${c.names.join(',')}) <- ${claimed.get(key) || '未被认领?'}`);
        changed = true;
      }
    }
  }
}
if (guard >= 80) throw new Error('[suite] 闭包补回未收敛');

// 4) 按原始顺序输出
const order = new Map();
reg.shards.forEach((sh, i) => order.set(sh.id, i));
const list = [...picked.values()].sort((a, b) => (order.get(a.shard) - order.get(b.shard)) || (a.index - b.index));

// 同名重复声明检测（function 重复声明合法但需知情）
const seen = new Map();
for (const st of list) {
  for (const nm of st.names || []) {
    if (seen.has(nm) && seen.get(nm) !== st) console.log(`  [warn] 残余内同名声明 ${nm}: ${seen.get(nm).shard}#${seen.get(nm).index} 与 ${st.shard}#${st.index}`);
    else seen.set(nm, st);
  }
}

const coreBaseDir = join(here, '../dsh-cockpit-core/src/core');
const coreSharedDir = join(here, '../dsh-cockpit-core/src/shared');
const corePartFiles = [
  ...readdirSync(coreBaseDir)
    .filter((f) => /^\d+\.js$/.test(f) && f !== '09.js')
    .sort((a, b) => parseInt(a, 10) - parseInt(b, 10))
    .map((f) => join(coreBaseDir, f)),
  ...(existsSync(coreSharedDir)
    ? readdirSync(coreSharedDir).filter((f) => /^[\w-]+\.js$/.test(f)).sort().map((f) => join(coreSharedDir, f))
    : []),
];
const coreParts = corePartFiles.map((f) => readFileSync(f, 'utf8'));
const galleryAssets = existsSync(join(here, 'src/gallery-assets.js')) ? [read('src/gallery-assets.js')] : [];

const SUITE_VERSION = JSON.parse(readFileSync(join(here, 'package.json'), 'utf8')).version;
const versionLine = `    const __COCKPIT_VERSION__ = ${JSON.stringify(SUITE_VERSION)}; // 由 build.mjs 从 package.json 注入`;

const body = list.map((s) => s.text.replace(/^\s*\n/, '').replace(/\s+$/, '')).join('\n');
const out = [read('src/head.js'), versionLine, ...coreParts, ...galleryAssets, body, read('src/tail.js')].join('\n') + '\n';
mkdirSync(join(here, 'lib'), { recursive: true });
writeFileSync(join(here, 'lib/client.js'), out);

// 装配清单落盘备查
const manifest = {
  generatedAt: new Date().toISOString(),
  suiteVersion: SUITE_VERSION,
  subPackages: SUB_PKGS,
  claimedBySubPkgs: [...claimed.keys()].sort(),
  residualStmts: list.filter((s) => !added.some((a) => a.startsWith(`${s.shard}#${s.index} `))).map((s) => `${s.shard}#${s.index}:${s.names.join(',')}`),
  addedShared: added,
};
writeFileSync(join(here, 'lib/recipe-manifest.json'), JSON.stringify(manifest, null, 1) + '\n');

console.log('[build] lib/client.js', out.length, 'B; core', coreParts.length, '残余语句', list.length - added.length, '+ 补回共享声明', added.length, '条');
for (const a of added) console.log('  + ' + a);
