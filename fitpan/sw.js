// FitPan service worker — bump CACHE every time index.html changes
const CACHE = 'fitpan-v8';
const SHELL = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png', './icon-180.png', './icon-maskable-192.png', './icon-maskable-512.png'];
const CDN = ['www.gstatic.com', 'fonts.googleapis.com', 'fonts.gstatic.com', 'cdn.jsdelivr.net'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('fitpan-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('message', e => { if (e.data === 'skipWaiting') self.skipWaiting(); });
const put = (req, res) => { if (res && res.ok && res.type !== 'opaqueredirect') { const c = res.clone(); caches.open(CACHE).then(x => x.put(req, c)); } return res; };
// network with a time limit, so a slow connection still opens the app from cache
const timed = (p, ms) => new Promise((ok, no) => { const t = setTimeout(() => no(new Error('slow')), ms); p.then(r => { clearTimeout(t); ok(r); }, er => { clearTimeout(t); no(er); }); });
self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== 'GET') return;
  if (u.origin === location.origin) {
    if (req.mode === 'navigate') {
      // app page: try the network for 4 s, otherwise the cached app (query like ?a=food is ignored)
      const net = fetch(req).then(r => put('./index.html', r));
      e.respondWith(timed(net, 4000).catch(() => caches.match('./index.html').then(r => r || net)));
      return;
    }
    e.respondWith(fetch(req).then(r => put(req, r)).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('./index.html'))));
  } else if (CDN.includes(u.hostname)) {
    // Firebase SDK, fonts and the photo-reader library (versioned URLs): cache first.
    // The photo model itself is cached by transformers.js in its own cache, which activate leaves alone.
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(res => { if (res && (res.ok || res.type === 'opaque')) { const c = res.clone(); caches.open(CACHE).then(x => x.put(req, c)); } return res; })));
  }
});
