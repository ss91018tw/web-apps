/* 共用設定頁（2026-12-28）：六 App 共用。
   通知（連動 notify.js，鈴鐺已整合進設定）、外觀、字體大小、
   資料匯出/匯入/清除（本 App localStorage 全部資料）、關於/版本。
   設定存 localStorage（settings:<app>）即時生效。 */
(function (global) {
  'use strict';
  var cfg = global.SETTINGS_CONFIG || {};
  var app = cfg.app || 'app';
  var SKEY = 'settings:' + app;
  var prefs = { theme: 'auto', font: 'standard' };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem(SKEY) || '{}')); } catch (e) {}
  function savePrefs() { try { localStorage.setItem(SKEY, JSON.stringify(prefs)); } catch (e) {} }

  /* 本 App 資料 keys：config 指定前綴/清單＋通知與設定本身 */
  function dataKeys() {
    var keys = [];
    var prefixes = cfg.dataPrefixes || [];
    var exact = (cfg.dataKeys || []).concat([SKEY, 'notify:' + app + ':settings']);
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (!k) continue;
      if (exact.indexOf(k) >= 0 || prefixes.some(function (p) { return k.indexOf(p) === 0; })) keys.push(k);
    }
    return keys.sort();
  }

  /* ---------- 外觀與字體：即時生效 ---------- */
  var FONT_SCALES = { small: 0.92, standard: 1, large: 1.1, xlarge: 1.2 };
  function applyPrefs() {
    var root = document.documentElement;
    var dark = prefs.theme === 'dark' ||
      (prefs.theme === 'auto' && global.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
    root.dataset.settingsTheme = dark ? 'dark' : 'light'; root.dataset.settingsThemePref = prefs.theme;
    root.style.colorScheme = prefs.theme === 'auto' ? 'light dark' : prefs.theme;
    if (app === 'bazi') root.dataset.theme = dark ? 'dark' : 'paper';
    var scale = FONT_SCALES[prefs.font] || 1;
    root.style.fontSize = (16 * scale) + 'px';
    if (document.body) document.body.style.zoom = scale === 1 ? '' : String(scale);
  }
  if (global.matchMedia) {
    var mq = matchMedia('(prefers-color-scheme: dark)');
    if (mq.addEventListener) mq.addEventListener('change', applyPrefs);
  }

  /* 主題覆寫：用各 App 共通 CSS 變數切換深/淺（bazi 走原生 data-theme） */
  var style = document.createElement('style');
  style.textContent =
    '.settings-page{display:grid;gap:12px}' +
    '.settings-card{border:1px solid rgba(128,128,128,.28);border-radius:18px;padding:16px;background:rgba(128,128,128,.06)}' +
    '.settings-card h3{margin:0 0 6px;font-size:17px}.settings-card p{margin:6px 0;font-size:14px;line-height:1.55;opacity:.85}' +
    '.settings-seg{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}' +
    '.settings-seg button{flex:1;min-width:64px;padding:10px 6px;border-radius:999px;border:1px solid rgba(128,128,128,.4);background:transparent;color:inherit;font:inherit;font-weight:700;cursor:pointer}' +
    '.settings-seg button.on{background:' + (cfg.accent || '#0f766e') + ';color:#fff;border-color:transparent}' +
    '.settings-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}' +
    '.settings-actions button{flex:1;min-width:96px;padding:11px 10px;border-radius:999px;border:none;font:inherit;font-weight:700;cursor:pointer;background:' + (cfg.accent || '#0f766e') + ';color:#fff}' +
    '.settings-actions button.ghost{background:rgba(128,128,128,.18);color:inherit}' +
    '.settings-actions button.danger{background:#dc2626;color:#fff}' +
    '.settings-msg{font-size:13.5px;margin-top:10px;min-height:1.2em}' +
    '.settings-subtabs{display:flex;gap:6px;margin:0 0 12px;padding:5px;border-radius:999px;border:1px solid rgba(128,128,128,.3)}' +
    '.settings-subtabs button{flex:1;padding:9px 6px;border-radius:999px;border:none;background:transparent;color:inherit;font:inherit;font-weight:800;cursor:pointer}' +
    '.settings-subtabs button.on{background:' + (cfg.accent || '#0f766e') + ';color:#fff}' +
    'html[data-settings-theme="dark"]{--bg:#14161c;--bg2:#1b1e27;--card:#1e212b;--card2:#262a36;--ink:#f0eee8;--text:#f0eee8;--muted:#a8a49a;--line:#343947;--input:#171a21}' +
    'html[data-settings-theme="light"]{--bg:#f7f4ec;--bg2:#efe9da;--card:#fffdf7;--card2:#f8f2e2;--ink:#2e2620;--text:#2e2620;--muted:#7a6c58;--line:#ddd0b2;--input:#fffdf6}';
  document.head.appendChild(style);
  applyPrefs();

  function segHTML(name, options, current) {
    return '<div class="settings-seg" data-seg="' + name + '">' + options.map(function (o) {
      return '<button type="button" data-value="' + o[0] + '" class="' + (o[0] === current ? 'on' : '') + '">' + o[1] + '</button>';
    }).join('') + '</div>';
  }

  function render(root) {
    root.innerHTML =
      '<div class="settings-page">' +
      '<section class="settings-card"><h3>🔔 通知</h3><div data-notify-root></div></section>' +
      '<section class="settings-card"><h3>🎨 外觀</h3><p>深色／淺色／跟隨系統，立即生效。</p>' +
      segHTML('theme', [['auto', '跟隨系統'], ['light', '淺色'], ['dark', '深色']], prefs.theme) + '</section>' +
      '<section class="settings-card"><h3>🔤 字體大小</h3>' +
      segHTML('font', [['small', '小'], ['standard', '標準'], ['large', '大'], ['xlarge', '特大']], prefs.font) + '</section>' +
      '<section class="settings-card"><h3>💾 資料匯出／匯入</h3>' +
      '<p>匯出本 App 在這台裝置的全部資料（JSON 檔），換手機或備份用；匯入會覆蓋目前資料。</p>' +
      '<div class="settings-actions">' +
      '<button type="button" data-act="export">匯出資料</button>' +
      '<button type="button" class="ghost" data-act="import">匯入資料</button>' +
      '<button type="button" class="danger" data-act="clear">清除資料</button></div>' +
      '<input type="file" accept="application/json,.json" hidden data-import-file>' +
      '<p class="settings-msg" data-msg></p></section>' +
      (app === 'delivery' ? '' :
      '<section class="settings-card"><h3>📮 問題回報</h3>' +
      '<p>填寫問題後產生回報內容，可複製或分享傳給作者；不會自動送出。</p>' +
      '<textarea data-feedback rows="4" placeholder="描述問題，例如：哪個分頁、按了什麼、發生什麼事" style="width:100%;box-sizing:border-box;border-radius:12px;padding:10px;font:inherit"></textarea>' +
      '<label style="display:block;margin-top:10px;font-size:14px;font-weight:700">問題頁面截圖（選填）</label>' +
      '<input type="file" accept="image/*" data-feedback-img style="margin-top:8px">' +
      '<div data-feedback-preview></div>' +
      '<div class="settings-actions"><button type="button" data-act="feedback">產生回報內容</button></div>' +
      '<p class="settings-msg" data-feedback-msg></p></section>') +
      '<section class="settings-card"><h3>ℹ️ 關於</h3><p>' + (cfg.name || app) + '・版本 ' + (cfg.version || '1.0') +
      '<br>資料只存在這台裝置（localStorage），沒有帳號、沒有後端；清除瀏覽資料會一併刪除，建議定期匯出備份。</p></section>' +
      '</div>';

    var notifyRoot = root.querySelector('[data-notify-root]');
    if (global.AppNotify && global.AppNotify.renderInto) global.AppNotify.renderInto(notifyRoot);
    else notifyRoot.innerHTML = '<p>通知模組載入中…</p>';

    root.querySelectorAll('[data-seg]').forEach(function (seg) {
      seg.querySelectorAll('button').forEach(function (b) {
        b.addEventListener('click', function () {
          prefs[seg.dataset.seg] = b.dataset.value;
          savePrefs(); applyPrefs();
          seg.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
        });
      });
    });

    var msg = root.querySelector('[data-msg]');
    var fileInput = root.querySelector('[data-import-file]');
    root.querySelector('[data-act="export"]').addEventListener('click', function () {
      var data = {};
      dataKeys().forEach(function (k) { data[k] = localStorage.getItem(k); });
      var payload = { app: app, exportedAt: new Date().toISOString(), data: data };
      var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = app + '-data-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      msg.textContent = '已匯出 ' + Object.keys(data).length + ' 筆資料。';
    });
    root.querySelector('[data-act="import"]').addEventListener('click', function () { fileInput.click(); });
    fileInput.addEventListener('change', function () {
      var f = fileInput.files && fileInput.files[0];
      if (!f) return;
      f.text().then(function (text) {
        var payload = JSON.parse(text);
        var data = payload && payload.data ? payload.data : payload;
        if (!data || typeof data !== 'object') throw new Error('格式不對');
        if (payload.app && payload.app !== app &&
            !confirm('這是「' + payload.app + '」的資料，確定要匯入到本 App？')) return;
        var n = 0;
        Object.keys(data).forEach(function (k) {
          if (typeof data[k] === 'string') { localStorage.setItem(k, data[k]); n++; }
        });
        msg.textContent = '已匯入 ' + n + ' 筆資料，重新載入中…';
        setTimeout(function () { location.reload(); }, 600);
      }).catch(function () { msg.textContent = '匯入失敗：檔案格式不正確。'; });
      fileInput.value = '';
    });
    var fbImg = root.querySelector('[data-feedback-img]');
    if (fbImg) fbImg.addEventListener('change', function () {
      var f = fbImg.files[0]; var prev = root.querySelector('[data-feedback-preview]');
      prev.innerHTML = f ? '<img alt="問題截圖預覽" style="max-width:100%;border-radius:12px;margin-top:8px" src="' + URL.createObjectURL(f) + '">' : '';
    });
    var fbBtn = root.querySelector('[data-act="feedback"]');
    if (fbBtn) fbBtn.addEventListener('click', function () {
      var text = (root.querySelector('[data-feedback]').value || '').trim();
      var fmsg = root.querySelector('[data-feedback-msg]');
      if (!text) { fmsg.textContent = '請先填寫問題內容。'; return; }
      var report = '【問題回報】' + (cfg.name || app) + ' v' + (cfg.version || '1.0') + '\n時間：' + new Date().toLocaleString('zh-TW') + '\n裝置：' + navigator.userAgent + '\n問題：' + text;
      var imgFile = root.querySelector('[data-feedback-img]').files[0];
      if (navigator.share && imgFile && navigator.canShare && navigator.canShare({ files: [imgFile] })) { navigator.share({ title: '問題回報', text: report, files: [imgFile] }).catch(function () {}); fmsg.textContent = '已開啟分享（含截圖），請選擇傳送方式。'; }
      else if (navigator.share) { navigator.share({ title: '問題回報', text: report }).catch(function () {}); fmsg.textContent = '已開啟分享，請選擇傳送方式（截圖請另行附上）。'; }
      else if (navigator.clipboard) { navigator.clipboard.writeText(report).then(function () { fmsg.textContent = '回報內容已複製，貼上傳給作者即可。'; }); }
      else { fmsg.textContent = report; }
    });
    var clearBtn = root.querySelector('[data-act="clear"]');
    clearBtn.addEventListener('click', function () {
      if (clearBtn.dataset.armed !== '1') {
        clearBtn.dataset.armed = '1';
        clearBtn.textContent = '再按一次確認清除';
        msg.textContent = '清除後本 App 資料無法復原（設定與通知開關也會清除）。';
        setTimeout(function () { clearBtn.dataset.armed = ''; clearBtn.textContent = '清除資料'; }, 4000);
        return;
      }
      dataKeys().forEach(function (k) { localStorage.removeItem(k); });
      msg.textContent = '已清除，重新載入中…';
      setTimeout(function () { location.reload(); }, 600);
    });
  }

  /* 子分頁（5 分頁 App 把設定併入最後一頁） */
  function initSubtabs() {
    document.querySelectorAll('[data-subtabs-root]').forEach(function (wrap) {
      var btns = wrap.querySelectorAll('[data-sub-target]');
      btns.forEach(function (b) {
        b.addEventListener('click', function () {
          btns.forEach(function (x) { x.classList.toggle('on', x === b); });
          wrap.querySelectorAll('[data-sub-panel]').forEach(function (p) {
            p.hidden = p.dataset.subPanel !== b.dataset.subTarget;
          });
        });
      });
    });
  }

  function init() {
    applyPrefs();
    document.querySelectorAll('[data-settings-root]').forEach(render);
    initSubtabs();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  global.AppSettings = { prefs: function () { return prefs; }, apply: applyPrefs };
})(window);
