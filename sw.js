'use strict';
const cachePrefix='jumpmeter-'+self.registration.scope+'-';
const cacheName=cachePrefix+'18.7.0-highlights';
const files=["js/account.js","css/account.css","css/player.webp","css/showcase.css","js/showcase.js","css/pages.css","js/pages.js","css/arena.webp","css/rim.svg","css/court.css","js/court.js","js/league.js","css/flight.webp","js/lab.js","css/lab.css","app.webmanifest", "css/mobile.css", "css/style.css", "css/validation.css", "css/workspace.css", "guide.html", "icon-192.png", "icon-512.png", "index.html", "js/athletes.js", "js/audit.js", "js/capture.js", "js/clips.js", "js/clock.js", "js/compare.js", "js/compat.js", "js/controls.js", "js/core.js", "js/detect.js", "js/feet.js", "js/fps.js", "js/framing.js", "js/guide.js", "js/history.js", "js/lens.js", "js/mobile.js", "js/peerjs.min.js", "js/perf.js", "js/phone.js", "js/plane.js", "js/pose.js", "js/qrcode.js", "js/recorder.js", "js/protocol.js", "js/report.js", "js/transcode.js", "js/transfer.js", "js/validation.js", "js/view.js", "js/workspace.js", "phone.html", "validation.html"];
const known=new Set(files.map(f=>new URL(f,self.registration.scope).href));
self.addEventListener('install',event=>event.waitUntil(
  caches.open(cacheName).then(cache=>cache.addAll(files.map(f=>new Request(new URL(f,self.registration.scope),{cache:'reload'})))).then(()=>self.skipWaiting?.())
));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith(cachePrefix)&&key!==cacheName)await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=='GET'||url.origin!==self.location.origin)return;
  if(url.href.split('?')[0]===self.registration.scope)url.pathname+='index.html';
  url.search='';url.hash='';
  if(!known.has(url.href))return;
  event.respondWith(caches.open(cacheName).then(async cache=>(await cache.match(url.href))||fetch(event.request)));
});
