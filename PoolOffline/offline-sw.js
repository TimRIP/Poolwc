/* Pool Offline v48: explicit cache install by page, cache-first read by worker. */
const CACHE = 'pool-offline-preview-v48';
const SHELL = new URL('./offline.html',self.registration.scope).href;
self.addEventListener('install', event => {event.waitUntil(self.skipWaiting());});
self.addEventListener('activate', event => {event.waitUntil(self.clients.claim());});
self.addEventListener('fetch', event => {
 const req=event.request;
 if(req.method!=='GET')return;
 const url=new URL(req.url);
 if(url.origin!==self.location.origin||!url.href.startsWith(self.registration.scope))return;
 event.respondWith((async()=>{
  const cache=await caches.open(CACHE);
  const cached=await cache.match(req,{ignoreSearch:false});
  if(cached)return cached;
  try {return await fetch(req);}
  catch(err){
   if(req.mode==='navigate'){
    const fallback=await cache.match(SHELL);
    if(fallback)return fallback;
   }
   throw err;
  }
 })());
});
self.addEventListener('message',event=>{
 if(event.data?.type!=='POOL_CACHE_STATUS')return;
 event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  const files=event.data.files||[];
  const missing=[];
  for(const file of files)if(!await cache.match(new URL(file,self.registration.scope).href))missing.push(file);
  event.ports?.[0]?.postMessage({ready:!missing.length,missing,version:'v48'});
 })());
});
