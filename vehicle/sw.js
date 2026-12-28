importScripts('../notify-sw.js'); /* 通知：push/點擊/背景檢查 */
/* Service Worker: HTML/JS/CSS network-first（更新立即生效）；資料/圖示檔 cache-first＋背景更新；離線用快取。 */
var CACHE = 'vehicle-v53';
var ASSETS = ['./', './index.html', './style.css', './app.js', './vehicles.js', './schedules.js', './fuel-prices.json', './manifest.json', './icon.svg','../notify.js','../settings.js','../notify-sw.js','../screen.css','../screen.js'];
var STATIC = ['vehicles.js', 'schedules.js', 'icon.svg', 'manifest.json'];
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
  var url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return; /* 跨源 API（油價/地址查詢）不攔截 */
  var isStatic = STATIC.some(function (name) { return url.pathname.endsWith('/' + name); });
  if (isStatic) {
    /* 資料/圖示檔：cache-first 立即回應，背景更新快取（下次開啟用新版） */
    event.respondWith(caches.match(event.request, { ignoreSearch: true }).then(function (cached) {
      var refresh = fetch(event.request).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE).then(function (cache) { cache.put(event.request, copy); });
        }
        return res;
      }).catch(function () { return cached; });
      return cached || refresh;
    }));
    return;
  }
  /* HTML/JS/CSS/油價 JSON：network-first，更新立即生效，快取只作離線備援 */
  event.respondWith(
    fetch(event.request).then(function (res) {
      if (res && res.ok) {
        var copy = res.clone();
        caches.open(CACHE).then(function (cache) { cache.put(event.request, copy); });
      }
      return res;
    }).catch(function () { return caches.match(event.request, { ignoreSearch: true }); })
  );
});
