// ZeroGap service worker (generated at build time from sw-template.js).
// VERSION changes on every build, so installed copies pick up new files.
const VERSION = 'zerogap-0.1.0-202612290919';
const FILES = ["./","./apple-touch-icon.png","./assets/index-CUVd1srf.js","./assets/index-C_a6IzRq.css","./icon-192.png","./icon-512.png","./index.html","./manifest.webmanifest"];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('zerogap-') && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Network first for this app's own files; cache fallback when offline. Other origins are not touched.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' })
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() =>
        caches.match(e.request, { ignoreSearch: true }).then(
          (r) => r || (e.request.mode === 'navigate' ? caches.match('./index.html') : Response.error()),
        ),
      ),
  );
});
