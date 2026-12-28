/* Service Worker: network-first so updates show immediately, cache fallback for offline. */
var CACHE = 'tarot-public-v10';
var ASSETS = ['./', './index.html', './style.css', './cards.js', './app.js', './manifest.json', './icon.svg', './art/major-00.jpg', './art/major-01.jpg', './art/major-02.jpg', './art/major-03.jpg', './art/major-04.jpg', './art/major-05.jpg', './art/major-06.jpg', './art/major-07.jpg', './art/major-08.jpg', './art/major-09.jpg', './art/major-10.jpg', './art/major-11.jpg', './art/major-12.jpg', './art/major-13.jpg', './art/major-14.jpg', './art/major-15.jpg', './art/major-16.jpg', './art/major-17.jpg', './art/major-18.jpg', './art/major-19.jpg', './art/major-20.jpg', './art/major-21.jpg', './art/suit-wands.jpg', './art/suit-cups.jpg', './art/suit-swords.jpg', './art/suit-coins.jpg' ];
self.addEventListener('install', function (event) {
  event.waitUntil(caches.open(CACHE).then(function (cache) { return cache.addAll(ASSETS); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.map(function (key) { return key === CACHE ? null : caches.delete(key); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (event) {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    fetch(event.request).then(function (res) {
      if (res && res.ok && new URL(event.request.url).origin === self.location.origin) {
        var copy = res.clone();
        caches.open(CACHE).then(function (cache) { cache.put(event.request, copy); });
      }
      return res;
    }).catch(function () { return caches.match(event.request, { ignoreSearch: true }); })
  );
});
