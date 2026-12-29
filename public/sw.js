// 1. Keeps the app itself available offline (models are cached separately by the app).
// 2. Adds the headers for cross-origin isolation, which GitHub Pages cannot send;
//    without them the browser allows only one recognition thread.
const CACHE = 'app-v2';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('app-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

const isolate = (r) => {
  const headers = new Headers(r.headers);
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Embedder-Policy', 'credentialless');
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers });
};

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.includes('/model/')) return; // cached by the app; 100 MB need not be stored twice
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // File names in assets/ contain a content hash, so a cached copy is always right.
    const hashed = url.pathname.includes('/assets/');
    const hit = hashed && (await cache.match(e.request));
    if (hit) return isolate(hit);
    try {
      const r = await fetch(e.request);
      if (r.status === 200) e.waitUntil(cache.put(e.request, r.clone()));
      return isolate(r);
    } catch (err) {
      const old = await cache.match(e.request, { ignoreSearch: true });
      if (old) return isolate(old);
      throw err;
    }
  })());
});
