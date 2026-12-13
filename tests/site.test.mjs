import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { stampBuild } from '../scripts/build-info.mjs';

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
    const file = new URL(path, site);
    if (path.endsWith('.png')) {
      const png = await readFile(file);
      assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
      return;
    }
    const source = await readFile(file, 'utf8');
    assert.ok(source.trim(), `${path} is empty`);
    if (path.endsWith('.html')) {
      assert.match(source, /<title>[^<]+<\/title>/);
      assert.match(source, /name="viewport"/);
      for (const [, link] of source.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
        if (link.startsWith('#')) assert.ok(source.includes(`id="${link.slice(1)}"`), `Missing anchor ${link}`);
        else await visit(link, url);
      }
    } else if (path.endsWith('.mjs')) {
      for (const [, link] of source.matchAll(/\bfrom ['"]([^'"]+)['"]/g)) await visit(link, url);
      for (const [, link] of source.matchAll(/new URL\('([^']+)', import\.meta\.url\)/g)) await visit(link, url);
    } else if (path.endsWith('.webmanifest')) {
      const manifest = JSON.parse(source);
      assert.equal(manifest.display, 'standalone');
      for (const reference of [manifest.scope, manifest.start_url]) {
        assert.equal(new URL(reference, url).href, project.href);
        await visit(reference, url);
      }
      const css = await readFile(new URL('style.css', site), 'utf8');
      const pageColor = css.match(/:root\[data-theme="dark"\]\s*\{[^}]*--page: (#\w+);/)[1];
      assert.equal(manifest.theme_color, pageColor);
      assert.equal(manifest.background_color, pageColor);
      const index = await readFile(new URL('index.html', site), 'utf8');
      assert.match(index, /<html[^>]*\bdata-theme="dark"/);
      assert.equal(index.match(/<meta name="theme-color" content="([^"]+)">/)[1], pageColor);
      const launchIcons = manifest.icons.filter(icon => !icon.purpose || icon.purpose === 'any');
      assert.deepEqual(launchIcons.map(icon => icon.sizes), ['192x192', '512x512']);
      for (const icon of manifest.icons) {
        await visit(icon.src, url);
        assert.equal(icon.type, 'image/png');
        const png = await readFile(new URL(icon.src, site));
        assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, icon.sizes);
      }
    }
  }

  await visit('./', project);
  await visit('./help.html', project);
  assert.deepEqual([...visited].sort(), (await readdir(site)).sort());
  const help = await readFile(new URL('help.html', site), 'utf8');
  assert.match(help, /<a href="\.\/#help">/);
  assert.match(help, /http-equiv="refresh" content="0; url=\.\/#help"/);
  const index = await readFile(new URL('index.html', site), 'utf8');
  assert.match(index, /rel="manifest" href="\.\/manifest\.webmanifest"/);
  assert.match(index, /name="viewport"[^>]*\bviewport-fit=cover\b/);
  const labels = [...index.matchAll(/role="tab" aria-label="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(labels, ['Device', 'Keyboard', 'Paste', 'Log', 'Appearance', 'Keyboard settings', 'Help']);
  assert.match(index, /id="help-panel"[^>]*aria-labelledby="help-tab"/);
  assert.match(index, /<h2 id="supported-devices" tabindex="-1">Supported devices and browsers<\/h2>/);
  const guide = index.match(/<ul class="tab-guide"[^>]*>([\s\S]*?)<\/ul>/)[1];
  assert.deepEqual([...guide.matchAll(/<strong>([^<]+)<\/strong>/g)].map(match => match[1]), labels);
  const icons = await readFile(new URL('tab-icons.svg', site), 'utf8');
  const ids = [...icons.matchAll(/<symbol id="([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual([...guide.matchAll(/href="\.\/tab-icons\.svg#([^"]+)"/g)].map(match => match[1]), ids);
});

test('titled tabs start with the shared panel header; Keyboard stays title-free', async () => {
  const index = await readFile(new URL('../web/gatto-keys/index.html', import.meta.url), 'utf8');
  for (const tab of ['device', 'text', 'log', 'appearance', 'settings', 'help']) {
    assert.match(index, new RegExp(`<section id="${tab}-panel"[^>]*>\\s*<header class="panel-header">\\s*<h1>`));
  }
  assert.match(index, /<h1>Device<\/h1>\s*<button[^>]*id="connect"[^>]*>\s*<svg[^>]*>\s*<path class="bluetooth-mark"[^>]*>\s*<g class="bluetooth-waves"/);
  assert.match(index, /<section id="keyboard-panel"[^>]*>\s*<div id="key-ticker"[\s\S]*?<\/div>\s*<\/div>\s*<fieldset id="keyboard-navigation"[^>]*><\/fieldset>\s*<fieldset id="keyboard"[^>]*>/);
});

test('Appearance owns theme, ticker, and updates; Keyboard settings owns layout and the hex table', async () => {
  const index = await readFile(new URL('../web/gatto-keys/index.html', import.meta.url), 'utf8');
  const appearance = index.match(/<section id="appearance-panel"[^>]*>[\s\S]*?<\/section>/)[0];
  const settings = index.match(/<section id="settings-panel"[^>]*>[\s\S]*?(?=<section id="help-panel")/)[0];
  for (const id of ['theme', 'ticker-enabled', 'ticker-hex']) {
    assert.ok(appearance.includes(`id="${id}"`));
    assert.ok(!settings.includes(`id="${id}"`));
  }
  assert.doesNotMatch(appearance, /id="reset"/);
  assert.match(settings, /<select id="layout"/);
  assert.match(appearance, /<section id="app-update"[^>]*\bhidden\b[^>]*>[\s\S]*?<button type="button" id="check-update">Check for updates<\/button>\s*<span id="update-status" role="status">/);
  assert.match(appearance, /<a href="#app-update-help">Status help<\/a>/);
  assert.doesNotMatch(settings, /id="app-update"/);
  assert.match(index, /<h2 id="app-update-help" tabindex="-1">App update statuses<\/h2>/);
  assert.match(settings, /<button[^>]*\bid="reset-mappings"[^>]*>Reset<\/button>/);
  assert.match(settings, /<details class="mapping-help">\s*<summary>Mapping help<\/summary>/);
  assert.match(settings, /<th scope="col" aria-sort="ascending">Hex bytes/);
  assert.match(settings, /<tbody id="mapping-rows"/);
});

test('the connection readout links to status explanations in Help', async () => {
  const index = await readFile(new URL('../web/gatto-keys/index.html', import.meta.url), 'utf8');
  assert.match(index, /<p id="status" role="status"><a id="connection-status-link" href="#connection-status-help"[^>]*>No link<\/a>/);
  assert.match(index, /<h2 id="connection-status-help" tabindex="-1">Connection statuses<\/h2>/);
  const statuses = index.match(/id="connection-status-help"[^>]*>[^<]+<\/h2>\s*<ul>([\s\S]*?)<\/ul>/)[1];
  for (const [, label] of statuses.matchAll(/<strong>([^<]+)<\/strong>/g)) {
    assert.ok(label.length <= 8, `Connection status is too long: ${label}`);
  }
});

test('Help opens with the app version and the Git ref matches the offline build', async () => {
  const site = new URL('../web/gatto-keys/', import.meta.url);
  const index = await readFile(new URL('index.html', site), 'utf8');
  const worker = await readFile(new URL('sw.js', site), 'utf8');
  const ref = '0123456789abcdef0123456789abcdef01234567';
  const help = stampBuild('index.html', index, ref).split('id="help-panel"')[1];
  assert.match(help, /^[^>]*>\s*<header[^>]*><h1>Help<\/h1><\/header>\s*<section[^>]*>\s*<h2 id="version-heading">Version<\/h2>\s*<p><strong>\d+\.\d+\.\d+<\/strong> · Git <code id="git-ref">0123456789ab<\/code>/);
  assert.ok(stampBuild('sw.js', worker, ref).includes('${cachePrefix}' + ref));
});

test('the send form offers four input encodings and a Base32 variant selector', async () => {
  const index = await readFile(new URL('../web/gatto-keys/index.html', import.meta.url), 'utf8');
  const formats = index.match(/<select id="text-encoding"[^>]*>([\s\S]*?)<\/select>/)[1];
  assert.deepEqual([...formats.matchAll(/<option value="([^"]+)"/g)].map(match => match[1]), ['text', 'b16', 'b32', 'b64']);
  assert.match(index, /id="base32-options"[^>]*\bhidden\b[\s\S]*?<select id="base32-variant"/);
  assert.match(index, /<textarea id="text-draft"[^>]*><\/textarea>\s*<div class="text-footer">\s*<div class="text-meta">[\s\S]*?<div class="text-encoding">\s*<select id="text-encoding"[^>]*aria-label="Encoding"/);
});
