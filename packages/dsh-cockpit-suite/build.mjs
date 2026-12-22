/**
 * dsh-cockpit-suite 单包构建：
 *   src/parts/*.js 按文件名升序拼接 → lib/client.js（逐字节恒等，无跨包认领/闭包补回）
 *   lib/index.js 已内联宿主后台服务（CockpitService / inject / apply / resolveDataDir）
 */
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const here = dirname(fileURLToPath(import.meta.url));
const partsDir = join(here, 'src', 'parts');
const files = readdirSync(partsDir).filter((f) => f.endsWith('.js')).sort();
if (!files.length) throw new Error('[suite] src/parts 为空');
const out = files.map((f) => readFileSync(join(partsDir, f), 'utf8')).join('');
const target = join(here, 'lib', 'client.js');
writeFileSync(target, out, 'utf8');
const sha = createHash('sha256').update(out).digest('hex');
console.log(`  ✓ lib/client.js  ${Buffer.byteLength(out)}B  (${files.length} 模块)  sha256=${sha.slice(0, 16)}`);
