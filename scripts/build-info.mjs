import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const site = new URL('web/gatto-keys/', root);
const gitSha = /^[0-9a-f]{40}$/;

export function localGitRef() {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

export function stampBuild(name, source, ref) {
  if (!gitSha.test(ref)) return source;
  if (name === 'index.html') {
    return source.replace('<code id="git-ref">unstamped</code>', `<code id="git-ref">${ref.slice(0, 12)}</code>`);
  }
  if (name === 'sw.js') return source.replace('__BUILD_ID__', ref);
  return source;
}

if (import.meta.main) {
  const ref = process.argv[2] ?? localGitRef();
  if (!gitSha.test(ref)) throw new Error('Expected a full Git commit SHA.');
  for (const name of ['index.html', 'sw.js']) {
    const file = new URL(name, site);
    await writeFile(file, stampBuild(name, await readFile(file, 'utf8'), ref));
  }
}
