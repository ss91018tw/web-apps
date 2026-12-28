importScripts('../notify-sw.js'); /* 通知：push/點擊/背景檢查 */
/* Service Worker: network-first so updates show immediately, cache fallback for offline. */
var CACHE = 'bazi-ziwei-v40';
var ASSETS = ["./", "index.html", "core.js", "manifest.json", "icon.svg","../notify.js","../settings.js","../notify-sw.js","../screen.css","../screen.js"];
self.addEventListener('install', function (event) {
  event.waitUntil(caches.open(CACHE).then(function (cache) { return cache.addAll(ASSETS); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.map(function (key) { return (key === CACHE || key.indexOf('bazi-ziwei-') !== 0) ? null : caches.delete(key); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (event) {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    fetch(event.request).then(function (res) {
      if (res && res.status === 200 && new URL(event.request.url).origin === self.location.origin) {
        var copy = res.clone();
        caches.open(CACHE).then(function (cache) { cache.put(event.request, copy); });
      }
      return res;
    }).catch(function () { return caches.match(event.request, { ignoreSearch: true }).then(function (hit) { return hit || (event.request.mode === 'navigate' ? caches.match('index.html') : hit); }); })
  );
});
