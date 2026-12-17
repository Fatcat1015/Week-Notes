const assets = ['index.html', 'icon.png', 'app.css', 'app.js', 'fonts/CourierPrime-Bold.ttf', 'fonts/CourierPrime-BoldItalic.ttf', 'fonts/CourierPrime-Italic.ttf', 'fonts/CourierPrime-Regular.ttf', 'fonts/OFL.txt', 'mobile.js', 'sync.js', 'mobile.css', 'app.webmanifest'], version = '0ab16c2ef81833b74f5e15975553bd547aff98f9a93b1c786a8339a591fa1602';
const prefix = self.registration.scope + "week-note-";
const cacheName = prefix + version;
self.oninstall = event => event.waitUntil((async () => {
  const cache = await caches.open(cacheName);
  await cache.addAll(assets.map(path => new Request(path, {cache:"reload"})));
  await self.skipWaiting();
})());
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
