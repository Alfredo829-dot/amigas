const CACHE = "amigas-v16";
const CORE = ["./", "index.html", "css/app.css", "js/filtros.js", "js/comandos.js", "js/web.js", "js/chars.js", "js/keys.js", "js/ai.js", "js/voz.js", "js/app.js", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "avatars/brisa.webp", "avatars/luna.webp", "avatars/mora.webp", "avatars/renata.webp", "avatars/vale.webp"];

self.addEventListener("install", (e) => {
  // Si un archivo falla, no se cae la instalación entera.
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(CORE.map((u) => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== "amigas-piper-v1").map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

function guardar(req, res) {
  if (res && res.ok && res.type === "basic") { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {}); }
  return res;
}
// Código: red primero (siempre lo último), caché como respaldo sin internet.
function redPrimero(req) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 5000);
  return fetch(req, { signal: ctrl.signal, cache: "no-cache" }).then((r) => { clearTimeout(t); return guardar(req, r); })
    .catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match("index.html")));
}
// Imágenes: caché al instante y se refresca en segundo plano.
function cacheYRefresca(req) {
  return caches.match(req).then((hit) => {
    const red = fetch(req).then((r) => guardar(req, r)).catch(() => hit);
    return hit || red;
  });
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (/\/(avatars|icons)\//.test(url.pathname) || /\.(webp|png|svg)$/.test(url.pathname)) { e.respondWith(cacheYRefresca(req)); return; }
  e.respondWith(redPrimero(req));
});
