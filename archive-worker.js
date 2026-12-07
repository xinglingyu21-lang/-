const shell='/?view=archive';
const cacheName='xlygnn-archive-shell-v3';
const assets=new Set(['/archive/photo.mjs','/archive/app.mjs','/archive/export.mjs','/archive/stats.mjs','/archive/style.css','/archive/manifest.webmanifest','/archive/icon.png','/archive/icon192.png','/archive/icon512.png']);
self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(cacheName);
    await cache.addAll([shell,...assets]);
    await self.skipWaiting();
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const keys=await caches.keys();
    await Promise.all(keys.filter(k=>k.startsWith('xlygnn-archive-shell-')&&k!==cacheName).map(k=>caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  const req=event.request,url=new URL(req.url);
  if(req.method!=='GET'||url.origin!==self.location.origin)return;
  const isShell=url.pathname==='/'&&url.search==='?view=archive';
  if(!isShell&&!assets.has(url.pathname))return;
  event.respondWith((async()=>{
    const cache=await caches.open(cacheName),key=isShell?shell:url.pathname;
    try{
      const res=await fetch(req);
      if(res.ok)await cache.put(key,res.clone());
      return res;
    }catch(error){
      const cached=await cache.match(key);
      if(cached)return cached;
      throw error;
    }
  })());
});
