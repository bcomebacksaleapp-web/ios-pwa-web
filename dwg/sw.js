// Service worker: keeps the app's files on the device so it opens offline after the first visit.
// BUMP `VERSION` every time any cached file changes, otherwise installed copies keep the old files.
const VERSION = 'dwg-v38';
const FILES = [
  './', './index.html', './app.js', './draw.js', './scene.js', './parser-worker.js', './acad.js', './compare.js', './select.js', './markup.js', './export.js', './fonts/sarabun-thai-400-normal.woff2', './fonts/sarabun-latin-400-normal.woff2',
  './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png', './sample.dwg',
];
// The DWG engine (LibreDWG, ~8 MB) comes from jsDelivr at a pinned version: cache first, keep forever

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('dwg-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const same = url.origin === location.origin, lib = url.hostname === 'www.gstatic.com' || url.hostname.startsWith('fonts.g') || url.hostname === 'cdn.jsdelivr.net';
  if (!same && !lib) return;
  if (same && url.pathname.includes('/__')) return; // files the Windows launcher hands over: never cache
  if (lib) {
    // cache first
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => { if (r.ok || r.type === 'opaque') { const c = r.clone(); caches.open(VERSION).then(x => x.put(req, c)); } return r; })));
    return;
  }
  // network first (fresh files whenever online), cache when offline
  // no-cache: always ask GitHub for the newest file, so updates arrive at once and not after its 10-minute cache
  e.respondWith(fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then(r => { if (r.ok && same) { const c = r.clone(); caches.open(VERSION).then(x => x.put(req, c)); } return r; })
    .catch(() => caches.match(req).then(r => r || caches.match('./index.html'))));
});
