// Bump CACHE on every release. The prefix matters: other apps share this origin.
const CACHE='usj-v1';
const CORE=['./','./index.html','./manifest.webmanifest','./icon-192.png','./icon-512.png','./apple-touch-icon.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('usj-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  const q=e.request,u=new URL(q.url);
  if(q.method!=='GET')return;
  const own=u.origin===location.origin,font=u.host.startsWith('fonts.');
  if(!own&&!font)return;
  e.respondWith(caches.open(CACHE).then(async c=>{
    const hit=await c.match(q,{ignoreSearch:own});
    if(font&&hit)return hit;
    try{
      const r=await fetch(q,own?{signal:AbortSignal.timeout(hit?4000:30000)}:undefined);
      if(r.ok||r.type==='opaque')c.put(q,r.clone());
      return r;
    }catch(err){return hit||(q.mode==='navigate'?c.match('./index.html'):Response.error())}
  }));
});
