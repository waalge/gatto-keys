import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createPreviewServer } from '../scripts/serve.mjs';

test('Node preview serves the site with correct MIME types and keeps other files private', async t => {
  const server = createPreviewServer().listen(0, '127.0.0.1');
  t.after(() => new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
  }));
  await once(server, 'listening');
  const get = (path, options) => fetch(`http://127.0.0.1:${server.address().port}${path}`, options);

  for (const [path, type] of [
    ['/', 'text/html'],
    ['/help.html', 'text/html'],
    ['/style.css', 'text/css'],
    ['/app.mjs?preview=1', 'text/javascript'],
    ['/blue-cat-piano.svg', 'image/svg+xml'],
    ['/manifest.webmanifest', 'application/manifest+json'],
    ['/sw.js', 'text/javascript'],
    ['/icon-192.png', 'image/png'],
  ]) {
    const response = await get(path);
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get('content-type').split(';')[0], type);
    assert.ok((await response.arrayBuffer()).byteLength);
  }

  const head = await get('/', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  for (const path of ['/README.md', '/..%2fREADME.md', '/missing.mjs']) {
    assert.equal((await get(path)).status, 404, path);
  }

  const post = await get('/', { method: 'POST' });
  assert.equal(post.status, 405);
  assert.equal(post.headers.get('allow'), 'GET, HEAD');
});
