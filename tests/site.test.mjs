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
  await visit('./help.html', project);
  assert.deepEqual([...visited].sort(), (await readdir(site)).sort());
  const help = await readFile(new URL('help.html', site), 'utf8');
  assert.match(help, /<a href="\.\/#help">/);
  assert.match(help, /http-equiv="refresh" content="0; url=\.\/#help"/);
  const index = await readFile(new URL('index.html', site), 'utf8');
  const labels = [...index.matchAll(/role="tab" aria-label="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(labels, ['Device', 'Keyboard', 'Text', 'Log', 'Settings', 'Help']);
  assert.match(index, /id="help-panel"[^>]*aria-labelledby="help-tab"/);
  const guide = index.match(/<ul class="tab-guide"[^>]*>([\s\S]*?)<\/ul>/)[1];
  assert.deepEqual([...guide.matchAll(/<strong>([^<]+)<\/strong>/g)].map(match => match[1]), labels);
  const icons = await readFile(new URL('tab-icons.svg', site), 'utf8');
  const ids = [...icons.matchAll(/<symbol id="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual([...guide.matchAll(/href="\.\/tab-icons\.svg#([^"]+)"/g)].map(match => match[1]), ids);
});

test('titled tabs start with the shared panel header; Keyboard stays title-free', async () => {
  const index = await readFile(new URL('../web/gatto-keys/index.html', import.meta.url), 'utf8');
  for (const tab of ['device', 'text', 'log', 'settings', 'help']) {
    assert.match(index, new RegExp(`<section id="${tab}-panel"[^>]*>\\s*<header class="panel-header">\\s*<h1>`));
  }
  assert.match(index, /<h1>Device<\/h1>\s*<button[^>]*id="connect"[^>]*>\s*<svg[^>]*>\s*<path class="bluetooth-mark"[^>]*>\s*<g class="bluetooth-waves"/);
  assert.match(index, /<section id="keyboard-panel"[^>]*>\s*<div id="key-ticker"[\s\S]*?<\/div>\s*<\/div>\s*<fieldset id="keyboard"[^>]*>/);
});
