/* UrjaKhata offline support. Network first, so a new deploy is picked up at once; the
   cached copy is used only when the shop floor has no connection. The optional AI
   function (/api/) is never cached. */
const CACHE = "urjakhata-v2";
const SHELL = ["./app", "css/style.css", "js/vendor/chart.umd.min.js", "js/engine.js", "js/plant.js", "js/app.js", "js/ai.js", "js/story.js",
  "data/urjakhata-data.js", "data/realdata.js", "data/sample-heat-log.js", "data/ai.js", "data/heat-log-template.csv", "img/icon.svg", "img/icon-192.png", "manifest.webmanifest"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || u.pathname.startsWith("/api/")) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then(m => m || caches.match("./app"))));
});
