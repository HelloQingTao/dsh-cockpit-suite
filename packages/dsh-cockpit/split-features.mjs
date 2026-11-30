import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, 'src/client-features.fragment.js'), 'utf8');
const lines = src.split('\n');
if (lines[lines.length - 1] === '') lines.pop();
const isDivider = (l) => /^    \/\/ -{5,}/.test(l);
const starts = [];
lines.forEach((l, i) => { if (isDivider(l)) starts.push(i); });
const bounds = [0, ...starts.filter(i => i !== 0)];
const parts = [];
for (let k = 0; k < bounds.length; k++) {
  const s = bounds[k];
  const e = k + 1 < bounds.length ? bounds[k + 1] : lines.length;
  const chunk = lines.slice(s, e).join('\n');
  const title = isDivider(lines[s]) ? lines[s].replace(/^    \/\/ -+ ?/, '').replace(/ ?-+\s*$/, '').trim() : 'preface';
  parts.push({ chunk, title });
}
const dir = join(here, 'src/features');
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
const readme = ['# features 分片（按原顺序拼接，禁止改名/改序）', ''];
parts.forEach((p, i) => {
  const name = String(i).padStart(2, '0') + '.js';
  writeFileSync(join(dir, name), p.chunk);
  readme.push(`- ${name} — ${p.title}`);
});
writeFileSync(join(dir, 'README.md'), readme.join('\n') + '\n');
console.log('parts:', parts.length);
