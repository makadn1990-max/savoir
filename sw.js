/* Service worker : garde toute l'app sur l'iPad pour qu'elle marche en mode avion. Généré par outils/build.js
   - la page (index.html) est demandée d'abord à internet, pour récupérer tout de suite les nouvelles versions ;
     sans internet, on sert la copie enregistrée ;
   - les autres fichiers portent un numéro de version (?v=…) : ils ne peuvent donc jamais être confondus avec une ancienne copie. */
const CACHE="tds-ea61287cd0";
const FICHIERS=["./","style.css?v=ea61287cd0","contenu.js?v=ea61287cd0","app.js?v=ea61287cd0","manifest.webmanifest","icon-180.png","icon-192.png","icon-512.png"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FICHIERS.map(f=>new Request(f,{cache:"reload"})))).then(()=>self.skipWaiting()))});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener("fetch",e=>{
  const req=e.request; if(req.method!=="GET")return;
  if(req.mode==="navigate"){
    e.respondWith(fetch(req.url,{cache:"no-store",credentials:"same-origin"}).then(r=>{const c=r.clone();caches.open(CACHE).then(x=>x.put("./",c));return r}).catch(()=>caches.match("./")));
    return;
  }
  e.respondWith(caches.match(req).then(r=>r||fetch(req)));
});
