const CACHE_NAME='nyxelle-shell-v2';
const APP_SHELL=['/','/manifest.json','/icon.svg'];

self.addEventListener('install',event=>{
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache=>cache.addAll(APP_SHELL))
      .then(()=>self.skipWaiting())
  );
});

self.addEventListener('activate',event=>{
  event.waitUntil(
    caches.keys()
      .then(keys=>Promise.all(
        keys.filter(key=>key.startsWith('nyxelle-shell-')&&key!==CACHE_NAME)
          .map(key=>caches.delete(key))
      ))
      .then(()=>self.clients.claim())
  );
});

self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET'||new URL(request.url).origin!==self.location.origin)return;

  // Only handle page navigations. Never cache API responses, JavaScript,
  // stylesheets, or other dynamic requests; always let those reach the network.
  if(request.mode!=='navigate')return;

  event.respondWith(
    fetch(request).then(response=>{
      if(response.ok){
        const copy=response.clone();
        caches.open(CACHE_NAME).then(cache=>cache.put('/',copy));
      }
      return response;
    }).catch(()=>caches.match('/'))
  );
});
