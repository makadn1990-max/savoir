/* Service worker : garde toute l'app sur l'iPad pour qu'elle marche en mode avion. Généré par outils/build.js */
const CACHE="tds-5ed6d12569";
const FICHIERS=["./","index.html","style.css","app.js","contenu.js","manifest.webmanifest","icons/icon-180.png","icons/icon-192.png","icons/icon-512.png","robots.txt"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FICHIERS)).then(()=>self.skipWaiting()))});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener("fetch",e=>{
  if(e.request.method!=="GET")return;
  e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request).catch(()=>caches.match("index.html"))));
});
