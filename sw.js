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

/* notifications from the sender (see notify.js) */
self.addEventListener('push',e=>{let d={};try{d=e.data.json()}catch(x){}
 e.waitUntil(self.registration.showNotification(d.title||'Ascent',{body:d.body||'',tag:d.tag||undefined,icon:'icon.png',data:{url:d.url||'./'}}));});
self.addEventListener('notificationclick',e=>{e.notification.close();const url=new URL((e.notification.data||{}).url||'./',self.registration.scope);if(url.origin!==location.origin)return;
 e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(l=>{const c=l.find(x=>x.url.startsWith(self.registration.scope));if(c){c.postMessage({open:url.hash.slice(1)||'today'});return c.focus()}return self.clients.openWindow(url.href)}));});
