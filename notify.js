/* 共用通知模組（2026-12-28）：六個 App＋首頁共用。
   - 本機提醒：App 開啟/回到前景時檢查到期提醒，用 service worker showNotification 發送。
   - 背景檢查：支援 Periodic Background Sync 的瀏覽器（主要 Android Chrome 已安裝 PWA）
     會定期喚醒 service worker 讀 IndexedDB 裡的提醒清單並發送；iOS 不支援，開 App 時才檢查。
   - Web Push 遠端推播：需要推播伺服器＋VAPID 金鑰。目前無後端，VAPID_PUBLIC_KEY 留空，
     介面誠實標示「目前為本機提醒」；日後填入金鑰並有伺服器即可訂閱（流程已實作）。
   - 通知權限是「整個網站」共用：任一 App 開啟後，同網址其他 App 也已授權，
     但每個 App 的提醒開關各自獨立。 */
(function (global) {
  'use strict';
  var VAPID_PUBLIC_KEY = ''; /* TODO: 有推播伺服器時填入 VAPID 公鑰（base64url） */
  var DAY = 86400000;

  function pad(n) { return String(n).padStart(2, '0'); }
  function dateStr(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseDate(s) {
    if (!s) return null;
    var p = String(s).split('-').map(Number);
    if (p.length !== 3 || p.some(isNaN)) return null;
    return new Date(p[0], p[1] - 1, p[2]);
  }
  function addMonthsStr(s, months) {
    var d = parseDate(s); if (!d || !months) return null;
    var day = d.getDate(); d.setMonth(d.getMonth() + months);
    if (d.getDate() < day) d.setDate(0);
    return dateStr(d);
  }
  function atTime(dateS, hhmm) {
    var d = parseDate(dateS); if (!d) return null;
    var t = String(hhmm || '09:00').split(':').map(Number);
    d.setHours(t[0] || 9, t[1] || 0, 0, 0);
    return d.getTime();
  }

  /* ---------- 各 App 提醒規則（純函數，可測試） ---------- */
  function vehicleReminders(state, now) {
    var out = [];
    if (!state || !Array.isArray(state.vehicles)) return out;
    var today = dateStr(new Date(now));
    function vName(v) { return v.nickname || [v.brand, v.model].filter(Boolean).join(' ') || '車輛'; }
    state.vehicles.forEach(function (v) {
      var name = vName(v);
      var commercial = v.usage === 'commercial' || v.commercial === true;
      /* 證件：保險手動到期日 */
      (state.docs || []).filter(function (d) { return d.vehicleId === v.id && !d.auto && d.date; }).forEach(function (d) {
        var label = d.type === '自訂項目' ? (d.custom || '自訂項目') : d.type;
        [30, 7, 0].forEach(function (before) {
          out.push({ id: 'veh-doc-' + d.id + '-' + before, title: '🪪 ' + label + (before ? '快到期' : '今天到期'),
            body: name + '・' + label + '到期日 ' + d.date + (before ? '（剩 ' + before + ' 天）' : ''),
            at: atTime(d.date, '09:00') - before * DAY, url: './#docs' });
        });
        out.push({ id: 'veh-doc-' + d.id + '-overdue-' + today.slice(0, 7), title: '🪪 ' + label + '已逾期',
          body: name + '・' + label + '已於 ' + d.date + ' 到期，請儘快處理', at: atTime(d.date, '09:00') + DAY, url: './#docs' });
      });
      /* 稅費自動提醒：牌照稅 4 月、公路養管費 7 月（營業汽車分期/分季） */
      (state.docs || []).filter(function (d) { return d.vehicleId === v.id && d.auto && d.kind !== 'inspection'; }).forEach(function (d) {
        var months = d.kind === 'plateTax' ? (commercial && v.type === 'car' ? [4, 10] : [4])
          : (commercial && v.type === 'car' ? [3, 6, 9, 12] : [7]);
        var y = Number(today.slice(0, 4));
        [y, y + 1].forEach(function (yr) {
          months.forEach(function (m) {
            var key = yr + '-' + pad(m);
            if ((d.paidKeys || []).indexOf(key) >= 0) return;
            var start = yr + '-' + pad(m) + '-01';
            var endD = new Date(yr, m, 0);
            var end = dateStr(endD);
            var label = d.kind === 'plateTax' ? '牌照稅' : '公路養管費';
            var amt = d.amount != null ? '約 NT$ ' + Number(d.amount).toLocaleString('zh-TW') + '，' : '';
            out.push({ id: 'veh-tax-' + d.id + '-' + key + '-pre', title: '🧾 ' + label + '繳費將開始',
              body: name + '・' + label + ' ' + amt + '繳費期間 ' + start + ' ～ ' + end,
              at: atTime(start, '09:00') - 30 * DAY, url: './#docs' });
            out.push({ id: 'veh-tax-' + d.id + '-' + key + '-start', title: '🧾 ' + label + '開始繳費',
              body: name + '・' + label + ' ' + amt + '繳費期間至 ' + end + '，記得繳費後在 App 標記已繳',
              at: atTime(start, '09:00'), url: './#docs' });
            out.push({ id: 'veh-tax-' + d.id + '-' + key + '-end', title: '🧾 ' + label + '繳費快截止',
              body: name + '・' + label + '繳費期間 ' + end + ' 截止，尚未標記已繳',
              at: atTime(end, '09:00') - 7 * DAY, url: './#docs' });
          });
        });
      });
      /* 驗車自動提醒：依出廠年份推估（實際依行照指定日期） */
      (state.docs || []).filter(function (d) { return d.vehicleId === v.id && d.auto && d.kind === 'inspection'; }).forEach(function (d) {
        var year = parseInt(v.year, 10); if (!year) return;
        var y = Number(today.slice(0, 4));
        [y, y + 1].forEach(function (yr) {
          var age = yr - year;
          var perYear = commercial ? (age >= 5 ? 2 : 1) : (age >= 10 ? 2 : (age >= 5 ? 1 : 0));
          if (!perYear) return;
          var periods = perYear === 2
            ? [{ key: yr + '-H1', end: yr + '-06-30' }, { key: yr + '-H2', end: yr + '-12-31' }]
            : [{ key: String(yr), end: yr + '-12-31' }];
          periods.forEach(function (p) {
            if ((d.paidKeys || []).indexOf(p.key) >= 0) return;
            out.push({ id: 'veh-insp-' + d.id + '-' + p.key, title: '🔍 驗車提醒',
              body: name + '・本期驗車至 ' + p.end + '（依行照指定日期為準），驗完在 App 標記已驗',
              at: atTime(p.end, '09:00') - 30 * DAY, url: './#docs' });
          });
        });
      });
      /* 保養到期：依間隔（月/公里） */
      var intervals = v.intervals || {};
      Object.keys(intervals).forEach(function (item) {
        var iv = intervals[item]; if (!iv || (!iv.km && !iv.months)) return;
        var last = (state.records || []).filter(function (r) { return r.vehicleId === v.id && r.item === item; })
          .sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); })[0];
        if (last && iv.months && last.date) {
          var due = addMonthsStr(last.date, Number(iv.months));
          if (due) out.push({ id: 'veh-maint-' + v.id + '-' + item + '-' + due, title: '🔧 保養快到期：' + item,
            body: name + '・' + item + '下次約 ' + due + '（上次 ' + last.date + '）',
            at: atTime(due, '09:00') - 14 * DAY, url: './#records' });
        }
        if (last && iv.km && last.odometer != null && v.odometer != null) {
          var dueOdo = Number(last.odometer) + Number(iv.km);
          var remain = dueOdo - Number(v.odometer);
          if (remain <= Math.min(500, Number(iv.km) * 0.25)) {
            out.push({ id: 'veh-maint-km-' + v.id + '-' + item + '-' + dueOdo, title: '🔧 保養快到期：' + item,
              body: name + '・' + item + (remain < 0 ? '已超過 ' + (-remain) + ' km' : '剩 ' + remain + ' km') + '（下次 ' + dueOdo + ' km）',
              at: now, url: './#records' });
          }
        }
      });
    });
    return out;
  }

  function huahuaReminders(save, now) {
    var out = [];
    if (!save || !save.stats) return out;
    var today = dateStr(new Date(now));
    var hours = Math.max(0, (now - (save.lastSeen || now)) / 3600000);
    var hunger = Math.max(5, (save.stats.hunger || 0) - 6 * hours);
    if (save.sick || save.toothache) {
      out.push({ id: 'hh-sick-' + today, title: '🐣 花花不舒服',
        body: save.toothache ? '花花牙齒痛，記得刷牙或看醫生' : '花花生病了，記得照顧治療', at: now, url: './' });
    } else if (hunger < 25) {
      out.push({ id: 'hh-hungry-' + today, title: '🐣 花花餓了',
        body: '飽食剩約 ' + Math.round(hunger) + '，回來餵花花吃東西吧', at: now, url: './' });
    }
    var q = save.quests;
    var done = q && q.date === today && (q.claimed || []).length >= 3;
    if (!done) {
      out.push({ id: 'hh-quest-' + today, title: '🎯 花花每日任務',
        body: '今天的每日任務還沒完成，回來陪花花順便領獎勵', at: atTime(today, '18:00'), url: './' });
    }
    return out;
  }

  var BUILDERS = {
    vehicle: function (now) {
      try { return vehicleReminders(JSON.parse(localStorage.getItem('vehicleApp.v1') || 'null'), now); }
      catch (e) { return []; }
    },
    huahua: function (now) {
      try { return huahuaReminders(JSON.parse(localStorage.getItem('huahua-save-v1') || 'null'), now); }
      catch (e) { return []; }
    }
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { vehicleReminders: vehicleReminders, huahuaReminders: huahuaReminders, atTime: atTime, dateStr: dateStr };
  }
  if (typeof document === 'undefined') return;

  /* ---------- 瀏覽器 UI 與發送 ---------- */
  var cfg = global.NOTIFY_CONFIG || { app: 'home', name: '小工具', accent: '#ffb020' };
  var SKEY = 'notify:' + cfg.app + ':settings';
  var SENTKEY = 'notify:' + cfg.app + ':sent';
  var PUSHKEY = 'notify:' + cfg.app + ':pushSubscription';

  function loadJSON(k, fallback) { try { return JSON.parse(localStorage.getItem(k)) || fallback; } catch (e) { return fallback; } }
  function saveJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  var settings = Object.assign({ enabled: false, dailyEnabled: cfg.dailyDefault !== false, dailyTime: cfg.dailyTime || '09:00' }, loadJSON(SKEY, {}));

  function isIOS() { return /iPhone|iPad|iPod/.test(navigator.userAgent); }
  function isStandalone() {
    return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  }
  function supported() { return 'Notification' in window; }
  function permission() { return supported() ? Notification.permission : 'unsupported'; }

  /* IndexedDB：提醒清單快照，供 service worker 背景檢查（SW 無法讀 localStorage） */
  function idb() {
    return new Promise(function (resolve, reject) {
      var req = indexedDB.open('notify-db', 1);
      req.onupgradeneeded = function () { req.result.createObjectStore('reminders', { keyPath: 'id' }); };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }
  function idbAll(db) {
    return new Promise(function (resolve) {
      var out = [];
      var cur = db.transaction('reminders').objectStore('reminders').openCursor();
      cur.onsuccess = function () {
        var c = cur.result;
        if (c) { out.push(c.value); c.continue(); } else resolve(out);
      };
      cur.onerror = function () { resolve(out); };
    });
  }
  function syncIDB(reminders) {
    if (!('indexedDB' in window)) return Promise.resolve();
    return idb().then(function (db) {
      return idbAll(db).then(function (existing) {
        var byId = {};
        existing.forEach(function (r) { byId[r.id] = r; });
        var tx = db.transaction('reminders', 'readwrite');
        var store = tx.objectStore('reminders');
        var keep = {};
        reminders.forEach(function (r) {
          keep[r.id] = true;
          var old = byId[r.id];
          store.put({ id: r.id, app: cfg.app, title: r.title, body: r.body, at: r.at,
            url: new URL(r.url || './', location.href).href, sent: old ? old.sent : null });
        });
        existing.forEach(function (r) {
          if (r.app === cfg.app && !keep[r.id] && (!r.sent || Date.now() - r.sent > 90 * DAY)) store.delete(r.id);
        });
      });
    }).catch(function () {});
  }
  function markIDBSent(id) {
    if (!('indexedDB' in window)) return;
    idb().then(function (db) {
      var tx = db.transaction('reminders', 'readwrite');
      var store = tx.objectStore('reminders');
      var g = store.get(id);
      g.onsuccess = function () { if (g.result) { g.result.sent = Date.now(); store.put(g.result); } };
    }).catch(function () {});
  }

  function collectReminders(now) {
    var list = [];
    if (BUILDERS[cfg.app]) list = list.concat(BUILDERS[cfg.app](now));
    if (cfg.daily && settings.dailyEnabled) {
      var today = dateStr(new Date(now));
      list.push({ id: 'daily-' + cfg.app + '-' + today, title: cfg.daily.title, body: cfg.daily.body,
        at: atTime(today, settings.dailyTime), url: cfg.daily.url || './' });
    }
    return list.filter(function (r) { return r.at != null; });
  }

  function show(r) {
    var opts = { body: r.body, icon: 'icon.svg', badge: 'icon.svg', tag: r.id,
      data: { url: new URL(r.url || './', location.href).href } };
    if ('serviceWorker' in navigator) {
      return navigator.serviceWorker.ready.then(function (reg) { return reg.showNotification(r.title, opts); })
        .catch(function () { try { new Notification(r.title, opts); } catch (e) {} });
    }
    try { new Notification(r.title, opts); } catch (e) {}
    return Promise.resolve();
  }

  function check() {
    if (!settings.enabled || permission() !== 'granted') return;
    var now = Date.now();
    var reminders = collectReminders(now);
    syncIDB(reminders);
    var sent = loadJSON(SENTKEY, {});
    var changed = false;
    reminders.forEach(function (r) {
      if (r.at <= now && !sent[r.id]) {
        sent[r.id] = now; changed = true;
        show(r); markIDBSent(r.id);
      }
    });
    Object.keys(sent).forEach(function (k) { if (now - sent[k] > 90 * DAY) { delete sent[k]; changed = true; } });
    if (changed) saveJSON(SENTKEY, sent);
    /* 每日提醒時間未到：排程到時間再檢查（App 開著時） */
    if (cfg.daily && settings.dailyEnabled) {
      var at = atTime(dateStr(new Date(now)), settings.dailyTime);
      if (at > now && at - now < 12 * 3600000) setTimeout(check, at - now + 500);
    }
  }

  function urlBase64ToUint8Array(base64) {
    var padding = '='.repeat((4 - base64.length % 4) % 4);
    var b64 = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
    var raw = atob(b64);
    var arr = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
    return arr;
  }
  function tryPushSubscribe() {
    if (!VAPID_PUBLIC_KEY || !('serviceWorker' in navigator) || !('PushManager' in window)) return Promise.resolve(false);
    return navigator.serviceWorker.ready.then(function (reg) {
      return reg.pushManager.getSubscription().then(function (sub) {
        return sub || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) });
      });
    }).then(function (sub) {
      saveJSON(PUSHKEY, sub.toJSON());
      return true;
    }).catch(function () { return false; });
  }
  function tryPeriodicSync() {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.ready.then(function (reg) {
      if (reg.periodicSync) return reg.periodicSync.register('notify-check', { minInterval: 12 * 3600000 });
    }).catch(function () {});
  }

  /* ---------- UI：懸浮鈴鐺＋面板 ---------- */
  var style = document.createElement('style');
  style.textContent =
    '.notify-bell{position:fixed;right:14px;bottom:calc(104px + env(safe-area-inset-bottom,0px));z-index:9998;' +
    'width:48px;height:48px;border-radius:999px;border:1px solid rgba(128,128,128,.35);cursor:pointer;' +
    'background:rgba(255,255,255,.82);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);' +
    'box-shadow:0 6px 20px rgba(0,0,0,.22);font-size:22px;display:grid;place-items:center;padding:0}' +
    '.notify-bell .dot{position:absolute;top:6px;right:7px;width:10px;height:10px;border-radius:50%;background:#22c55e;display:none}' +
    '.notify-bell.on .dot{display:block}' +
    '.notify-panel-bg{position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.45);display:none;place-items:end center}' +
    '.notify-panel-bg.open{display:grid}' +
    '.notify-panel{color:inherit;width:100%;' +
    'border-radius:22px 22px 0 0;padding:20px 20px calc(20px + env(safe-area-inset-bottom,0px));' +
    'font-family:system-ui,-apple-system,"PingFang TC","Microsoft JhengHei",sans-serif}' +
    '@media(min-width:700px){.notify-panel-bg{place-items:center}.notify-panel{border-radius:22px}}' +
    '.notify-panel h3{margin:0 0 4px;font-size:19px}.notify-panel p{margin:8px 0;font-size:14px;line-height:1.55;color:inherit;opacity:.92}' +
    '.notify-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;border-top:1px solid rgba(128,128,128,.25)}' +
    '.notify-row b{font-size:15px}.notify-row small{display:block;color:inherit;opacity:.85;font-size:12.5px;margin-top:2px;line-height:1.45}' +
    '.notify-switch{flex:none;width:52px;height:30px;border-radius:999px;border:none;background:#d1d1d6;cursor:pointer;position:relative;transition:background .18s}' +
    '.notify-switch::after{content:"";position:absolute;top:3px;left:3px;width:24px;height:24px;border-radius:50%;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.3);transition:left .18s}' +
    '.notify-switch.on{background:' + (cfg.accent || '#ffb020') + '}.notify-switch.on::after{left:25px}' +
    '.notify-btn{border:none;border-radius:999px;padding:10px 18px;font-size:14.5px;font-weight:700;cursor:pointer;' +
    'background:' + (cfg.accent || '#ffb020') + ';color:#fff}' +
    '.notify-btn.ghost{background:rgba(128,128,128,.18);color:inherit}' +
    '.notify-panel input[type=time]{font-size:16px;padding:6px 10px;border:1px solid #ccc;border-radius:10px}' +
    '.notify-status{font-weight:700}';
  document.head.appendChild(style);

  /* 鈴鐺已整合進設定頁（2026-12-28）：App 不再顯示懸浮鈴鐺，
     通知開關/時間/測試由 settings.js 呼叫 AppNotify.renderInto 渲染；
     首頁沒有設定分頁，保留鈴鐺。 */
  var bell = null, bg = null, panel = null;
  if (cfg.app === 'home') {
    bell = document.createElement('button');
    bell.type = 'button';
    bell.className = 'notify-bell';
    bell.setAttribute('aria-label', cfg.name + '通知設定');
    bell.innerHTML = '🔔<span class="dot"></span>';
    document.body.appendChild(bell);
    bg = document.createElement('div');
    bg.className = 'notify-panel-bg';
    bg.innerHTML = '<div class="notify-panel" role="dialog" aria-label="通知設定"></div>';
    document.body.appendChild(bg);
    panel = bg.querySelector('.notify-panel');
  }

  function statusText() {
    if (!supported()) return isIOS() && !isStandalone()
      ? 'iPhone 需先「加入主畫面」用 App 開啟，才能開啟通知（iOS 16.4 以上）'
      : '這個瀏覽器不支援通知';
    var p = permission();
    if (p === 'denied') return '已被封鎖：請到瀏覽器/系統設定允許此網站通知';
    if (p === 'granted') return settings.enabled ? '已開啟' : '權限已允許，本 App 提醒目前關閉';
    return '尚未開啟';
  }

  function renderPanel() {
    if (bell) bell.classList.toggle('on', settings.enabled && permission() === 'granted');
    if (!panel) return;
    var upcoming = collectReminders(Date.now()).filter(function (r) { return r.at > Date.now(); })
      .sort(function (a, b) { return a.at - b.at; }).slice(0, 5);
    var html = '<h3>🔔 ' + cfg.name + '通知</h3>' +
      '<p>狀態：<span class="notify-status">' + statusText() + '</span></p>';
    if (isIOS() && !isStandalone()) {
      html += '<p>📱 iPhone 使用方式：Safari 分享 →「加入主畫面」，之後從主畫面圖示開啟 App，再來這裡開啟通知。</p>';
    }
    html += '<div class="notify-row"><div><b>提醒通知</b><small>' + (cfg.desc || '到期與每日提醒') + '</small></div>' +
      '<button type="button" class="notify-switch notify-toggle' + (settings.enabled ? ' on' : '') + '" aria-label="提醒通知開關"></button></div>';
    if (cfg.daily) {
      html += '<div class="notify-row"><div><b>' + cfg.daily.label + '</b><small>每天固定時間提醒（App 開著或背景檢查時送出）</small></div>' +
        '<button type="button" class="notify-switch' + (settings.dailyEnabled ? ' on' : '') + '" data-notify-daily="1" aria-label="每日提醒開關"></button></div>' +
        '<div class="notify-row"><div><b>提醒時間</b></div><input type="time" data-notify-time="1" value="' + settings.dailyTime + '"></div>';
    }
    if (upcoming.length) {
      html += '<p><b>即將提醒</b></p>' + upcoming.map(function (r) {
        var d = new Date(r.at);
        return '<p>・' + (d.getMonth() + 1) + '/' + d.getDate() + ' ' + r.title + '</p>';
      }).join('');
    }
    html += '<p>ℹ️ 目前為<b>本機提醒</b>：開啟 App 時檢查並通知；支援背景檢查的裝置（Android 已安裝）也會定期檢查。遠端推播需要推播伺服器，目前尚未架設，所以 App 長期沒開時不會即時推播。</p>' +
      '<p>通知權限是整個網站共用，任一 App 開啟後其他 App 也已授權；每個 App 的提醒開關各自獨立。</p>' +
      '<div class="notify-row"><button type="button" class="notify-btn ghost" data-notify-test="1">傳送測試通知</button>' +
      (cfg.app === 'home' ? '<button type="button" class="notify-btn" data-notify-close="1">完成</button>' : '') + '</div>';
    panel.innerHTML = html;

    var closeBtn = panel.querySelector('[data-notify-close]'); if (closeBtn) closeBtn.onclick = function () { if (bg) bg.classList.remove('open'); };
    panel.querySelector('.notify-toggle').onclick = function () {
      if (settings.enabled) {
        settings.enabled = false; saveJSON(SKEY, settings); renderPanel();
        return;
      }
      if (!supported()) { renderPanel(); return; }
      Notification.requestPermission().then(function (p) {
        if (p === 'granted') {
          settings.enabled = true; saveJSON(SKEY, settings);
          tryPushSubscribe(); tryPeriodicSync(); check();
        }
        renderPanel();
      });
    };
    var dt = panel.querySelector('[data-notify-daily]');
    if (dt) dt.onclick = function () {
      settings.dailyEnabled = !settings.dailyEnabled; saveJSON(SKEY, settings); renderPanel(); check();
    };
    var tm = panel.querySelector('[data-notify-time]');
    if (tm) tm.onchange = function () {
      settings.dailyTime = tm.value || '09:00'; saveJSON(SKEY, settings); renderPanel(); check();
    };
    panel.querySelector('[data-notify-test]').onclick = function () {
      if (permission() !== 'granted') {
        if (supported()) Notification.requestPermission().then(function () { renderPanel(); });
        return;
      }
      show({ id: 'test-' + Date.now(), title: '🔔 ' + cfg.name + '測試通知',
        body: '通知功能正常，之後到期與每日提醒會這樣出現', url: './' });
    };
  }

  if (bell) bell.onclick = function () { renderPanel(); bg.classList.add('open'); };
  if (bg) bg.addEventListener('click', function (e) { if (e.target === bg) bg.classList.remove('open'); });

  renderPanel();
  check();
  document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
  setInterval(check, 30 * 60 * 1000);
  global.AppNotify = { check: check, settings: function () { return settings; },
    renderInto: function (el) { panel = el; panel.classList.add('notify-panel'); renderPanel(); } };
})(typeof window !== 'undefined' ? window : this);
