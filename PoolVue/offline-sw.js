const CACHE='pool-offline-preview-v1';
const ASSETS=['./offline.html','./offline.css','./offline.js','./offline.webmanifest','./offline-icon-192.png','./offline-icon-512.png'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(Promise.all([caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('pool-offline-preview-')&&k!==CACHE).map(k=>caches.delete(k)))),self.clients.claim()])));
self.addEventListener('fetch',event=>{const url=new URL(event.request.url);if(event.request.method!=='GET'||url.origin!==self.location.origin||!ASSETS.some(asset=>new URL(asset,self.registration.scope).pathname===url.pathname))return;event.respondWith(caches.match(event.request).then(hit=>hit||fetch(event.request)));});
