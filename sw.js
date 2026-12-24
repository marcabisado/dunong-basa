// Dunong Basa offline support: keeps the app, its fonts and the story pictures on the phone.
const CACHE='dunong-basa-v41', PICS='dunong-pics', AUDIO='dunong-audio'; // AUDIO is filled by bihasa/audio.js
const CORE=['./','manifest.webmanifest','icon-192.png','icon-512.png','assets/install-card.js'];
// The Bihasa app is a page plus the /bihasa/*.js?v=... files it names. The page is saved only after all its files are,
// so the offline copy is always a complete set. Files already on the phone are not downloaded again.
async function saveApp(page){
  const c=await caches.open(CACHE),files=[...(await page.clone().text()).matchAll(/src="(\/bihasa\/[^"]+\.js\?v=[^"]+)"/g)].map(m=>m[1]);
  await Promise.all(files.map(async f=>{if(await c.match(f))return;const old=await caches.match(f);if(old)await c.put(f,old);else await c.add(f)}));
  await c.put('bihasa/',page)}
self.addEventListener('install',e=>{e.waitUntil(Promise.all([caches.open(CACHE).then(c=>c.addAll(CORE)),
  fetch('bihasa/',{cache:'reload'}).then(r=>{if(!r.ok)throw new Error('Bihasa page: '+r.status);return saveApp(r)})]).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE&&k!==PICS&&k!==AUDIO).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const req=e.request;if(req.method!=='GET')return;
  const url=new URL(req.url);
  if(url.origin===location.origin&&url.pathname.startsWith('/bihasa/audio/')&&url.pathname.endsWith('.mp3'))return; // bihasa/audio.js keeps these itself
  const isApp=url.origin===location.origin&&(url.pathname==='/bihasa/'||url.pathname==='/bihasa/index.html');
  if(req.mode==='navigate'&&isApp){ // the Bihasa app: try the network first so updates arrive, fall back to the saved copy
    e.respondWith(fetch(req).then(r=>{if(r.ok&&!r.redirected)e.waitUntil(saveApp(r.clone()).catch(()=>{}));return r}).catch(()=>caches.match('bihasa/')));return}
  if(req.mode==='navigate'){ // guide pages: network first, keep a copy for offline reading
    e.respondWith(fetch(req).then(r=>{if(r.ok){const c=r.clone();caches.open(CACHE).then(x=>x.put(req,c))}return r}).catch(()=>caches.match(req,{ignoreSearch:true}).then(h=>h||caches.match('./'))));return}
  if(url.origin===location.origin||/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)){
    e.respondWith(caches.match(req).then(hit=>hit||fetch(req).then(r=>{if(r.ok||r.type==='opaque'){const c=r.clone();caches.open(CACHE).then(x=>x.put(req,c))}return r})));return}
  // story pictures (Sweet Publishing, via Open Bible Stories and Wikimedia Commons): keep a copy once seen
  if(/(^|\.)door43\.org$|wikimedia\.org$/.test(url.hostname)){
    e.respondWith(caches.open(PICS).then(c=>c.match(req).then(hit=>hit||fetch(req).then(r=>{if(r.ok||r.type==='opaque')c.put(req,r.clone());return r}))));
  }
});
