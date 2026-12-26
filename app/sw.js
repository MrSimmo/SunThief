// Offline copy of the whole game. Everything is served from this cache first, for ever:
// there is no expiry and no check-in. A new version is fetched only when the browser itself
// notices a changed precache.js while online, and it takes over on the next launch.
importScripts('./precache.js');
const { version, files } = self.PRECACHE, CACHE = `sunthief-${version}`, HOME = new URL('./', self.registration.scope).href;

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  // `reload` skips the HTTP cache, so one version never mixes files from another. All or nothing.
  await cache.addAll(files.map((f) => new Request(new URL(f, HOME), { cache: 'reload' })));
})()));

self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('sunthief-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || !url.href.startsWith(HOME)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(e.request.mode === 'navigate' ? HOME : url.origin + url.pathname);
    return hit ?? fetch(e.request);
  })());
});
