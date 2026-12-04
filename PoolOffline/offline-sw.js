/* Pool Offline shell v6: installation errors are visible to the page. */
const CACHE = 'pool-offline-preview-v6';
const FILES = ['./index.html', './offline.html', './offline.css', './offline.js?v=6', './offline.webmanifest', './offline-icon-192.png', './offline-icon-512.png'];
const URLS=FILES.map(file=>new URL(file,self.registration.scope).href);
const SHELL=new URL('./offline.html',self.registration.scope).href;

self.addEventListener('install', event => {
 event.waitUntil((async () => {
   const cache=await caches.open(CACHE);
   for (const url of URLS) {
     const response=await fetch(url,{cache:'no-store',credentials:'same-origin'});
     if (!response.ok || response.type==='opaque' || !response.url.startsWith(self.location.origin+'/')) {
       throw new Error('Cache failed: '+url+' HTTP '+response.status);
     }
     // Do not reject valid static files just because a host uses a different MIME type.
     // Do reject HTML fallback/login responses when expecting scripts or style sheets.
     const pathname=new URL(url).pathname;
     const type=(response.headers.get('content-type')||'').toLowerCase();
     if (/\.(js|css|png)$/.test(pathname) && type.includes('text/html')) throw new Error('HTML returned for asset '+pathname);
     await cache.put(url,response);
   }
   await self.skipWaiting();
 })());
});
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 const keys=await caches.keys();
 await Promise.all(keys.filter(k=>k.startsWith('pool-offline-preview-') && k!==CACHE).map(k=>caches.delete(k)));
 await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
 const req=event.request;
 if(req.method!=='GET'||new URL(req.url).origin!==self.location.origin)return;
 const url=new URL(req.url);
 if(!url.href.startsWith(self.registration.scope))return;
 if(req.mode==='navigate'){
   event.respondWith((async()=>{
     const cache=await caches.open(CACHE);
     return await cache.match(url.href)||await cache.match(SHELL)||await fetch(req);
   })());
 }else if(URLS.includes(url.href)){
   event.respondWith((async()=>await caches.match(req)||await fetch(req))());
 }
});
self.addEventListener('message',event=>{
 if(event.data?.type!=='POOL_CACHE_STATUS')return;
 event.waitUntil((async()=>{
   const cache=await caches.open(CACHE);
   const missing=[];
   for(const url of URLS)if(!await cache.match(url))missing.push(new URL(url).pathname);
   event.ports?.[0]?.postMessage({ready:missing.length===0,missing,version:'v6'});
 })());
});
