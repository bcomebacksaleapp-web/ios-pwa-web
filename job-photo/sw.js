// Service worker: เก็บไฟล์แอปไว้ในเครื่อง เปิดได้แม้ไม่มีเน็ตหลังเปิดครั้งแรก
// แก้ไฟล์แอปเมื่อไหร่ ให้เพิ่มเลข VERSION ทุกครั้ง
const VERSION = 'jobphoto-v7';
const BIG = 'jobphoto-ai-v1'; // โมเดลและ wasm (ไฟล์ใหญ่ เปลี่ยนชื่อ cache เมื่ออัปเดตโมเดลเท่านั้น)
const FILES = ['./', './index.html', './app.js', './library.js', './proc.js', './pipe.js', './worker.js',
  './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== BIG).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  // โมเดล/wasm: ใช้ของในเครื่องก่อน (ไฟล์ใหญ่ ไม่เปลี่ยน)
  if (url.pathname.includes('/vendor/') || url.pathname.includes('/models/')) {
    e.respondWith(caches.open(BIG).then((c) => c.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      if (res.ok) c.put(e.request, res.clone());
      return res;
    }))));
    return;
  }
  // ไฟล์แอป: เอาของใหม่จากเน็ตก่อน ไม่มีเน็ตใช้ของในเครื่อง
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request).then((r) => r || caches.match('./index.html'))));
});
