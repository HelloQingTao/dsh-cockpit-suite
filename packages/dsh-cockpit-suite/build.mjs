import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(join(here, p), 'utf8').replace(/\n$/, '');

// 读取一个分片目录里所有 NN.js，按数字前缀升序拼接（字节级保持原顺序）。
const parts = (dir) => readdirSync(dir)
  .filter((f) => /^\d+\.js$/.test(f))
  .sort((a, b) => parseInt(a, 10) - parseInt(b, 10))
  .map((f) => readFileSync(join(dir, f), 'utf8'));

const coreParts = readdirSync(join(here, '../dsh-cockpit-core/src/core'))
  .filter((f) => /^\d+\.js$/.test(f) && f !== '09.js') // 09.js 是 core 单独安装用的基础 CSS，入口包自带 features/12 同一份，避免重复
  .sort((a, b) => parseInt(a, 10) - parseInt(b, 10))
  .map((f) => readFileSync(join(here, '../dsh-cockpit-core/src/core', f), 'utf8'));
const featureParts = parts(join(here, 'src/features'));
const galleryAssets = existsSync(join(here, 'src/gallery-assets.js')) ? [read('src/gallery-assets.js')] : [];

const out = [
  read('src/head.js'),
  ...coreParts,
  ...galleryAssets,
  ...featureParts,
  read('src/tail.js'),
].join('\n') + '\n';
mkdirSync(join(here, 'lib'), { recursive: true });
writeFileSync(join(here, 'lib/client.js'), out);
console.log('[build] lib/client.js', out.length, 'units; core', coreParts.length, 'features', featureParts.length);
