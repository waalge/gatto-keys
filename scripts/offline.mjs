import { createHash } from 'node:crypto';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readdir, readFile, writeFile } from 'node:fs/promises';

const dist = new URL('../dist/', import.meta.url);
const assets = (await readdir(dist, { recursive: true, withFileTypes: true }))
  .filter(entry => entry.isFile() && entry.name !== 'sw.js')
  .map(entry => relative(fileURLToPath(dist), join(entry.parentPath, entry.name)).split(sep).join('/'))
  .sort();
const hash = createHash('sha256');
for (const path of assets) hash.update(path).update(await readFile(new URL(path, dist)));
const template = await readFile(new URL('./sw.js', import.meta.url), 'utf8');
hash.update(template);
await writeFile(new URL('sw.js', dist), template
  .replace("'__BUILD_REVISION__'", JSON.stringify(hash.digest('hex').slice(0, 16)))
  .replace("['__BUILD_ASSETS__']", JSON.stringify(assets)));
