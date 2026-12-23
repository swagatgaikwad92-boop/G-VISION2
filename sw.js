const CACHE = 'gvision-stage8-2';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const { origin, hostname } = new URL(e.request.url);
  // searches, map tiles and radio streams go straight to the network
  if (origin !== location.origin && !['cdn.jsdelivr.net', 'storage.googleapis.com'].includes(hostname)) return;
  // network first, so your updates arrive; cache is the offline fallback
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      // skip the browser's HTTP cache for our own files, so old and new never mix
      const own = new URL(e.request.url).origin === location.origin;
      const res = await fetch(e.request, own ? { cache: 'no-cache' } : {});
      if (res.ok) cache.put(e.request, res.clone());
      return res;
    } catch (err) {
      const hit = await cache.match(e.request);
      if (hit) return hit;
      throw err;
    }
  })());
});
