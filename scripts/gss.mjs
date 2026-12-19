import { readdir, readFile, writeFile } from 'node:fs/promises';
import { parse } from 'yaml';

const dir = new URL('../registry/gss/', import.meta.url);
const result = {};
for (const name of (await readdir(dir)).filter(name => name.endsWith('.yaml')).sort()) {
  const data = parse(await readFile(new URL(name, dir), 'utf8'))?.characteristic;
  if (!data || typeof data.identifier !== 'string' || result[data.identifier]) throw new Error(`Invalid GSS entry: ${name}`);
  result[data.identifier] = { ...data, sourceFile: name };
}
if (!Object.keys(result).length) throw new Error('Empty GSS snapshot');
const output = JSON.stringify(result, null, 2) + '\n';
const target = new URL('../src/gss.json', import.meta.url);
if (process.argv.includes('--check')) {
  if (output !== await readFile(target, 'utf8')) throw new Error('GSS data out of date: run node scripts/gss.mjs');
} else await writeFile(target, output);
