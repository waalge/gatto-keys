import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';

test('both pages and every site asset resolve under a Pages project path', async () => {
  const site = new URL('../web/gatto-keys/', import.meta.url);
  const project = new URL('https://example.github.io/example-repo/');
  const visited = new Set();

  async function visit(reference, from) {
    assert.match(reference, /^\.\//, `Use project-relative paths: ${reference}`);
    const url = new URL(reference, from);
    assert.ok(url.href.startsWith(project.href), `${url} must stay inside ${project}`);
    const path = url.pathname.slice(project.pathname.length) || 'index.html';
    if (visited.has(path)) return;
    visited.add(path);
    const source = await readFile(new URL(path, site), 'utf8');
    assert.ok(source.trim(), `${path} is empty`);
    if (path.endsWith('.html')) {
      assert.match(source, /<title>[^<]+<\/title>/);
      assert.match(source, /name="viewport"/);
      for (const [, link] of source.matchAll(/\b(?:href|src)="([^"]+)"/g)) await visit(link, url);
    } else if (path.endsWith('.mjs')) {
      for (const [, link] of source.matchAll(/\bfrom ['"]([^'"]+)['"]/g)) await visit(link, url);
    }
  }

  await visit('./', project);
  assert.ok(visited.has('help.html'), 'Entry page links to Help');
  assert.deepEqual([...visited].sort(), (await readdir(site)).sort());
  const help = await readFile(new URL('help.html', site), 'utf8');
  assert.match(help, /<a href="\.\/">/);
});
