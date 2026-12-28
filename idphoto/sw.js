// Service worker: keeps the app's files on the device so it opens offline after the first visit.
// BUMP `VERSION` every time any cached file changes, otherwise installed copies keep the old files.
const VERSION = 'idphoto-v4';
const EXT = 'idphoto-ext-1'; // AI library + models (versioned URLs, kept across app updates)
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== EXT).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  // AI files: cache first, so background removal works offline after the first run
  if ((u.hostname === 'cdn.jsdelivr.net' || u.hostname === 'unpkg.com') && u.pathname.includes('@mediapipe/') || u.hostname === 'storage.googleapis.com' && u.pathname.startsWith('/mediapipe-models/')) {
    e.respondWith(caches.open(EXT).then(c => c.match(e.request).then(r => r || fetch(e.request).then(res => { if (res.ok) c.put(e.request, res.clone()); return res; }))));
    return;
  }
  if (u.origin !== location.origin) return; // Firebase etc. go straight to the network
  // Network first; fall back to cache when offline.
  e.respondWith(fetch(e.request).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request).then(r => r || caches.match('./index.html'))));
});
