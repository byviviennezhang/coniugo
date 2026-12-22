const VERSION='__APP_VERSION__',CACHE='italoverse-verb-v15-'+VERSION;
const shell=['./','./bootstrap.js?v='+VERSION,'./theme.js?v='+VERSION,'./styles.css?v='+VERSION,'./icon.png?v=coniugo','./manifest.webmanifest'];
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(shell)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
async function network(request,event){
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),request.mode==='navigate'?4000:20000);
 try{
  const response=await fetch(request,{signal:controller.signal});
  if(response.ok){const copy=response.clone();event.waitUntil(caches.open(CACHE).then(cache=>cache.put(request,copy)).catch(()=>{}));}
  return response;
 }finally{clearTimeout(timeout);}
}
async function respond(request,url,event){
 const cache=await caches.open(CACHE);
 // Reuse this release immediately; never mix a versioned request with older files.
 if(url.searchParams.get('v')===VERSION){const saved=await cache.match(request);if(saved)return saved;}
 try{return await network(request,event);}catch(error){
  const saved=await cache.match(request);if(saved)return saved;
  if(request.mode==='navigate'){const home=await cache.match('./');if(home)return home;}
  if(!url.searchParams.has('v')){const previous=await caches.match(request);if(previous)return previous;}
  throw error;
 }
}
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);
 if(event.request.method!=='GET'||url.origin!==self.location.origin||/\/catalog-[a-f0-9]{64}\.json$/.test(url.pathname)||url.pathname.includes('/api/')||['/health','/version.json','/sw.js'].includes(url.pathname))return;
 event.respondWith(respond(event.request,url,event));
});
