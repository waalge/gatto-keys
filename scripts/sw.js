const revision = '__BUILD_REVISION__';
const scope = self.registration.scope;
const assets = ['__BUILD_ASSETS__'];
const prefix = `gatto-device-manager:${scope}:`;
const cacheName = prefix + revision;
const index = new URL('index.html', scope).href;
const assetUrls = new Set(assets.map(asset => new URL(asset, scope).href));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll([...assetUrls].map(url => new Request(url, { cache: 'reload' })));
  })());
});
self.addEventListener('message', event => {
  if (event.data === 'SKIP_WAITING') event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (request.mode === 'navigate' && [scope, index].includes(url.origin + url.pathname)) {
    event.respondWith(fetch(request).catch(async () => (await caches.open(cacheName)).match(index)));
  } else if (assetUrls.has(request.url)) {
    // These are fixed same-origin build assets; a preview server may add Vary: Origin.
    event.respondWith((async () => (await (await caches.open(cacheName)).match(request.url, { ignoreVary: true })) ?? fetch(request))());
  }
});
