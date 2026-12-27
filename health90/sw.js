// BUMP CACHE ทุกครั้งที่แก้ไฟล์ในแอป ไม่งั้นไอคอนบน iPhone ยังใช้โค้ดเก่า
const CACHE='health90-v10';
const CORE=['./','./index.html','./plan.js','./manifest.webmanifest','./icon-192.png','./icon-512.png','./apple-touch-icon.png','./icon-maskable-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('health90-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const req=e.request;if(req.method!=='GET')return;
  const url=new URL(req.url);
  if(url.origin===location.origin){ // ไฟล์ของแอป: เน็ตก่อน แล้วค่อยใช้แคชตอนออฟไลน์
    e.respondWith(fetch(req).then(r=>{if(r.ok){const c=r.clone();caches.open(CACHE).then(x=>x.put(req,c))}return r})
      .catch(()=>caches.match(req).then(h=>h||caches.match('./index.html'))));return}
  if(url.host==='www.gstatic.com'){ // Firebase SDK: แคชก่อน
    e.respondWith(caches.match(req).then(h=>h||fetch(req).then(r=>{if(r.ok){const c=r.clone();caches.open(CACHE).then(x=>x.put(req,c))}return r})))}
});
