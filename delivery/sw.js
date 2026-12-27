// 外送接單試算 service worker：快取靜態檔案，離線也能開（手動模式可用）
var CACHE = "delivery-calc-v2";
var ASSETS = ["./", "index.html", "app.js", "manifest.json", "icon.svg"];

self.addEventListener("install", function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) { return c.addAll(ASSETS); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        return k === CACHE ? null : caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (e) {
  var url = new URL(e.request.url);
  // API 請求不快取，直接走網路
  if (url.hostname.indexOf("openstreetmap.org") !== -1 ||
      url.hostname.indexOf("project-osrm.org") !== -1) {
    return;
  }
  e.respondWith(
    caches.match(e.request).then(function (hit) {
      return hit || fetch(e.request);
    })
  );
});
