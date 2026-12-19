const scope = self.registration.scope;
const cachePrefix = `gatto-keys:${scope}:`;
// GitHub Actions replaces the build ID before uploading the site artifact.
const cacheName = `${cachePrefix}__BUILD_ID__`;
const assets = [
  './',
  './index.html',
  './help.html',
  './style.css',
  './app.mjs',
  './bluetooth.mjs',
  './event-log.mjs',
  './keys.mjs',
  './layouts.mjs',
  './mapping-table.mjs',
  './profile.mjs',
  './text.mjs',
  './ticker.mjs',
  './update.mjs',
  './write-queue.mjs',
  './blue-cat-piano.svg',
  './blue-cat-piano-night.svg',
  './tab-icons.svg',
  './action-icons.svg',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
].map(path => new URL(path, scope).href);
const assetUrls = new Set(assets);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll(assets.map(url => new Request(url, { cache: 'reload' }))),
  ));
});

// An update waits until the old app closes so open sessions keep one release.
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter(name => name.startsWith(cachePrefix) && name !== cacheName)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  url.hash = '';
  if (request.mode === 'navigate') url.search = '';
  if (!assetUrls.has(url.href)) return;
  event.respondWith((async () =>
    (await caches.match(url.href, { cacheName })) ?? fetch(request)
  )());
});
