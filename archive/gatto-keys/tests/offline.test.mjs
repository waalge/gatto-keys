import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

test('worker precaches the site and only serves its own static files', async () => {
  const site = new URL('../web/gatto-keys/', import.meta.url);
  const scope = 'https://example.github.io/gatto-keys/';
  const oldCache = `gatto-keys:${scope}:last-release`;
  const otherCache = 'gatto-keys:https://example.github.io/another-project/:last-release';
  const handlers = new Map();
  const cached = new Set();
  const deleted = [];
  let activeCache;
  let claimed = false;
  runInNewContext(await readFile(new URL('sw.js', site), 'utf8'), {
    URL, Request,
    self: {
      registration: { scope },
      addEventListener: (name, handler) => handlers.set(name, handler),
      clients: { claim: async () => { claimed = true; } },
    },
    caches: {
      open: async name => {
        activeCache = name;
        return { addAll: async requests => {
          for (const request of requests) {
            assert.equal(request.cache, 'reload');
            cached.add(request.url);
          }
        } };
      },
      keys: async () => [activeCache, oldCache, otherCache],
      delete: async name => { deleted.push(name); },
      match: async (url, { cacheName }) => {
        assert.equal(cacheName, activeCache);
        return cached.has(url) ? `cached: ${url}` : undefined;
      },
    },
    fetch: async request => `network: ${request.url}`,
  });
  const fire = (name, data) => new Promise(resolve => {
    handlers.get(name)({ ...data, waitUntil: resolve, respondWith: resolve });
    resolve(undefined);
  });

  await fire('install');
  const files = (await readdir(site)).filter(file => file !== 'sw.js');
  assert.deepEqual([...cached].sort(), ['', ...files].map(file => scope + file).sort());
  await fire('activate');
  assert.ok(claimed);
  assert.deepEqual(deleted, [oldCache]);

  const request = (url, mode = 'navigate', method = 'GET') =>
    fire('fetch', { request: { url, mode, method } });
  assert.equal(await request(`${scope}?preview#help`), `cached: ${scope}`);
  assert.equal(await request(`${scope}help.html`), `cached: ${scope}help.html`);
  assert.equal(await request(`${scope}tab-icons.svg#help`, 'same-origin'), `cached: ${scope}tab-icons.svg`);
  assert.equal(await request(`${scope}missing.html`), undefined);
  assert.equal(await request('https://example.github.io/another-project/'), undefined);
  assert.equal(await request(scope, 'navigate', 'POST'), undefined);
  cached.delete(scope);
  assert.equal(await request(scope), `network: ${scope}`);
});
