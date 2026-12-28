/* 共用通知 service worker 邏輯（2026-12-28）：各 App sw.js 以 importScripts 載入。
   - push：未來有推播伺服器時接收 Web Push（目前無後端，不會收到）。
   - notificationclick：點通知聚焦已開的 App 或開啟對應頁面。
   - periodicsync：支援 Periodic Background Sync 的瀏覽器（Android Chrome 已安裝 PWA）
     定期讀 IndexedDB 提醒清單，發送已到期且未送過的提醒；iOS 不支援此機制。 */
self.addEventListener('push', function (event) {
  var data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) {
    data = { title: '提醒', body: event.data ? event.data.text() : '' };
  }
  event.waitUntil(self.registration.showNotification(data.title || '提醒', {
    body: data.body || '',
    icon: 'icon.svg',
    badge: 'icon.svg',
    tag: data.tag || undefined,
    data: { url: data.url || self.registration.scope }
  }));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var target = (event.notification.data && event.notification.data.url) || self.registration.scope;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (clients) {
      for (var i = 0; i < clients.length; i++) {
        var c = clients[i];
        if (c.url.indexOf(self.registration.scope) === 0 && 'focus' in c) {
          if (c.navigate && c.url !== target) { try { c.navigate(target); } catch (e) {} }
          return c.focus();
        }
      }
      return self.clients.openWindow(target);
    })
  );
});

function notifyIDB() {
  return new Promise(function (resolve, reject) {
    var req = indexedDB.open('notify-db', 1);
    req.onupgradeneeded = function () { req.result.createObjectStore('reminders', { keyPath: 'id' }); };
    req.onsuccess = function () { resolve(req.result); };
    req.onerror = function () { reject(req.error); };
  });
}

self.addEventListener('periodicsync', function (event) {
  if (event.tag !== 'notify-check') return;
  event.waitUntil(
    notifyIDB().then(function (db) {
      return new Promise(function (resolve) {
        var scope = self.registration.scope;
        var due = [];
        var tx = db.transaction('reminders', 'readwrite');
        var store = tx.objectStore('reminders');
        var cur = store.openCursor();
        cur.onsuccess = function () {
          var c = cur.result;
          if (!c) return;
          var r = c.value;
          /* 只處理屬於本 App scope 的提醒，避免多個 App 重複發送 */
          if (!r.sent && r.at <= Date.now() && r.url && r.url.indexOf(scope) === 0) {
            r.sent = Date.now();
            c.update(r);
            due.push(r);
          }
          c.continue();
        };
        tx.oncomplete = function () {
          Promise.all(due.map(function (r) {
            return self.registration.showNotification(r.title, {
              body: r.body, icon: 'icon.svg', badge: 'icon.svg', tag: r.id, data: { url: r.url }
            });
          })).then(resolve, resolve);
        };
        tx.onerror = function () { resolve(); };
      });
    }).catch(function () {})
  );
});
