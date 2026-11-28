import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const html = await readFile(join(dist, 'index.html'), 'utf8');
if (!/<script[^>]+type="module"/.test(html)) throw new Error('Production HTML is missing its module entry.');

const files = await readdir(dist, { recursive: true, withFileTypes: true });
for (const entry of files) {
  const path = join(entry.parentPath, entry.name);
  const name = relative(dist, path);
  if (/(?:^|[\\/])(?:editor|tools|tests|src)(?:[\\/]|$)|\.(?:blend|map|py|ts)$/i.test(name)) {
    throw new Error(`Development file in production output: ${name}`);
  }
  if (entry.isFile() && /\.(js|html)$/.test(entry.name)) {
    const content = await readFile(path, 'utf8');
    if (/__FRUTIGER_TEST__|editor-viewport|FRUTIGER_DEV_OVERLAY/.test(content)) {
      throw new Error(`Development hooks in production output: ${name}`);
    }
  }
}

console.log(`Static production output verified · ${files.filter((entry) => entry.isFile()).length} files`);
