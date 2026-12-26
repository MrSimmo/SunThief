// Offline copy of the whole game. Everything is served from this cache first, for ever:
// there is no expiry and no check-in. A new version is fetched only when the browser itself
// notices a changed precache.js while online, and it takes over on the next launch.
importScripts('./precache.js');
const { version, files } = self.PRECACHE, CACHE = `sunthief-${version}`, HOME = new URL('./', self.registration.scope).href;

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  // This copy may be used for years, so every file is checked against its hash first. A host that is half
  // way through publishing can serve an old file; then the install fails as a whole and is tried again later.
  await Promise.all(files.map(async ([file, want]) => {
    const url = new URL(file, HOME).href, res = await fetch(new Request(url, { cache: 'reload' }));
    if (!res.ok) throw new Error(`${file}: ${res.status}`);
    const body = await res.arrayBuffer(), sum = new Uint8Array(await crypto.subtle.digest('SHA-256', body));
    if ([...sum.slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('') !== want) throw new Error(`${file} is not the version listed`);
    await cache.put(url, new Response(body, { headers: { 'content-type': res.headers.get('content-type') ?? 'application/octet-stream' } }));
  }));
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
