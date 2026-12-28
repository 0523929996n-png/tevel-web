// Keeps the app and the programme guide (never playlists or video) available offline. Network first, so updates arrive by themselves.
// When the code changes, raise the ?v= number here, in index.html, app.js and logic.js, so that old and new files never mix.
const CACHE = 'shell-3';
const FILES = ['./', 'app.css?v=3', 'app.js?v=3', 'logic.js?v=3', 'data.js?v=3', 'manifest.webmanifest', 'rubik400.ttf', 'rubik500.ttf', 'rubik700.ttf', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('shell-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
    return r;
  }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) ?? (e.request.mode === 'navigate' ? caches.match('./') : Response.error())));
});
