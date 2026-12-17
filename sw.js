const assets = ['index.html', 'icon.png', 'app.css', 'app.js', 'fonts/CourierPrime-Bold.ttf', 'fonts/CourierPrime-BoldItalic.ttf', 'fonts/CourierPrime-Italic.ttf', 'fonts/CourierPrime-Regular.ttf', 'fonts/OFL.txt', 'mobile.js', 'mobile.css', 'app.webmanifest'], version = 'eea25eba5d87f59eff90f4e605d3a588eb011ab2f9ecbd7a1504220ed1c08415';
const prefix = self.registration.scope + "week-note-";
const cacheName = prefix + version;
self.oninstall = event => event.waitUntil(caches.open(cacheName).then(cache =>
  cache.addAll(assets.map(path => new Request(path, {cache:"reload"})))));
self.onactivate = event => event.waitUntil((async () => {
  for (const key of await caches.keys()) {
    if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
  }
  await self.clients.claim();
})());
self.onfetch = event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  url.search = "";
  if (url.href === self.registration.scope) url.pathname += "index.html";
  if (!assets.some(path => new URL(path, self.registration.scope).href === url.href)) return;
  event.respondWith(caches.open(cacheName).then(async cache =>
    await cache.match(url.href) || fetch(event.request)));
};
