// Dunong Basa offline support: keeps the app, its fonts and the story pictures on the phone.
const CACHE='dunong-basa-v32', PICS='dunong-pics';
const CORE=['./','bihasa/','manifest.webmanifest','icon-192.png','icon-512.png','assets/install-card.js'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE&&k!==PICS).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const req=e.request;if(req.method!=='GET')return;
  const url=new URL(req.url);
  const isApp=url.origin===location.origin&&(url.pathname==='/bihasa/'||url.pathname==='/bihasa/index.html');
  if(req.mode==='navigate'&&isApp){ // the Bihasa app: try the network first so updates arrive, fall back to the saved copy
    e.respondWith(fetch(req).then(r=>{if(r.ok&&!r.redirected){const c=r.clone();caches.open(CACHE).then(x=>x.put('bihasa/',c))}return r}).catch(()=>caches.match('bihasa/')));return}
  if(req.mode==='navigate'){ // guide pages: network first, keep a copy for offline reading
    e.respondWith(fetch(req).then(r=>{if(r.ok){const c=r.clone();caches.open(CACHE).then(x=>x.put(req,c))}return r}).catch(()=>caches.match(req,{ignoreSearch:true}).then(h=>h||caches.match('./'))));return}
  if(url.origin===location.origin||/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)){
    e.respondWith(caches.match(req).then(hit=>hit||fetch(req).then(r=>{if(r.ok||r.type==='opaque'){const c=r.clone();caches.open(CACHE).then(x=>x.put(req,c))}return r})));return}
  // story pictures (Sweet Publishing, via Open Bible Stories and Wikimedia Commons): keep a copy once seen
  if(/(^|\.)door43\.org$|wikimedia\.org$/.test(url.hostname)){
    e.respondWith(caches.open(PICS).then(c=>c.match(req).then(hit=>hit||fetch(req).then(r=>{if(r.ok||r.type==='opaque')c.put(req,r.clone());return r}))));
  }
});
