/* Newest version first, saved copy when offline or when the connection takes over 3 seconds. Never touches GitHub or weather requests. */
const C='ascent-1';
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('ascent-')&&x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);
 if(e.request.method!=='GET'||u.origin!==location.origin||!u.pathname.startsWith(new URL(self.registration.scope).pathname))return;
 const saved=()=>caches.match(e.request,{ignoreSearch:true});
 const net=fetch(e.request).then(async r=>{if(r.ok){const c=r.clone();await caches.open(C).then(x=>x.put(e.request,c)).catch(()=>{})}return r});
 e.waitUntil(net.catch(()=>{}));
 const slow=new Promise(ok=>setTimeout(ok,3000)).then(saved).then(r=>r||net);
 e.respondWith(Promise.race([net,slow]).catch(()=>saved().then(r=>r||Response.error())));});
