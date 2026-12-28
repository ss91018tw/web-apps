"use strict";

// 外送接單試算 PWA
// 地址模式：Nominatim 地理編碼 + OSRM 路線（公共服務，勿頻繁請求）
// 注意：OSRM 公共 demo 服務不支援 exclude=toll（實測回 InvalidValue），
// 因此無法避開收費路段，介面已註明。

var LS_KEY = "deliveryCalcHistoryV1";
var LS_SETTINGS = "deliveryCalcSettingsV1";
var mode = "address"; // "address" | "manual"
var currentView = "calc"; // 目前分頁：紀錄/統計只在切到該分頁時渲染
var lastRequestAt = 0;

function $(id) { return document.getElementById(id); }

function num(id) {
  var v = parseFloat(String($(id).value).replace(/,/g, "").trim());
  return isFinite(v) ? v : NaN;
}

function fmt(n, digits) {
  if (!isFinite(n)) return "-";
  return n.toFixed(digits == null ? 1 : digits);
}

function showError(msg) {
  var box = $("errorBox");
  box.textContent = msg;
  box.style.display = "block";
}
function hideError() { $("errorBox").style.display = "none"; }

// ---- 模式切換（試算分頁內的分段切換）----
function setMode(m) {
  mode = m;
  $("tabAddress").classList.toggle("active", m === "address");
  $("tabManual").classList.toggle("active", m === "manual");
  $("tabAddress").setAttribute("aria-pressed", m === "address" ? "true" : "false");
  $("tabManual").setAttribute("aria-pressed", m === "manual" ? "true" : "false");
  $("addressBox").style.display = m === "address" ? "block" : "none";
  $("manualBox").style.display = m === "manual" ? "block" : "none";
  hideError();
}
$("tabAddress").addEventListener("click", function () { setMode("address"); });
$("tabManual").addEventListener("click", function () { setMode("manual"); });

// ---- 設定保存（門檻、油耗成本）----
function saveSettings() {
  try {
    localStorage.setItem(LS_SETTINGS, JSON.stringify({
      threshold: $("threshold").value,
      costPerKm: $("costPerKm").value
    }));
  } catch (e) { /* localStorage 不可用時忽略 */ }
}
function loadSettings() {
  try {
    var s = JSON.parse(localStorage.getItem(LS_SETTINGS) || "null");
    if (s) {
      if (s.threshold) $("threshold").value = s.threshold;
      if (s.costPerKm) $("costPerKm").value = s.costPerKm;
    }
  } catch (e) { /* 忽略 */ }
}
$("threshold").addEventListener("change", saveSettings);
$("costPerKm").addEventListener("change", saveSettings);

// ---- Nominatim / OSRM ----
// Nominatim 使用政策：最多 1 req/sec、需可識別來源。瀏覽器無法自訂 User-Agent，
// 會自動帶 Referer；這裡用節流確保請求間隔 >= 1.1 秒。
function throttle() {
  var now = Date.now();
  var wait = Math.max(0, 1100 - (now - lastRequestAt));
  lastRequestAt = now + wait;
  return new Promise(function (resolve) { setTimeout(resolve, wait); });
}

function geocode(query) {
  return throttle().then(function () {
    var url = "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=tw&q="
      + encodeURIComponent(query);
    return fetch(url, { headers: { "Accept": "application/json" } });
  }).then(function (res) {
    if (!res.ok) throw new Error("地址查詢服務回應異常（HTTP " + res.status + "）");
    return res.json();
  }).then(function (data) {
    if (!data || data.length === 0) return null;
    return {
      lat: parseFloat(data[0].lat),
      lon: parseFloat(data[0].lon),
      name: data[0].display_name
    };
  });
}

function route(from, to) {
  var url = "https://router.project-osrm.org/route/v1/driving/"
    + from.lon + "," + from.lat + ";" + to.lon + "," + to.lat
    + "?overview=false&steps=false";
  return fetch(url).then(function (res) {
    if (!res.ok) throw new Error("路線服務回應異常（HTTP " + res.status + "）");
    return res.json();
  }).then(function (data) {
    if (data.code !== "Ok" || !data.routes || data.routes.length === 0) {
      throw new Error("算不出路線，請改用手動模式");
    }
    return {
      km: data.routes[0].distance / 1000,
      minutes: data.routes[0].duration / 60
    };
  });
}

// ---- 試算 ----
function judge(perKm, threshold) {
  if (perKm >= threshold) return { key: "good", label: "✅ 接" };
  if (perKm >= threshold * 0.85) return { key: "edge", label: "⚠️ 邊緣" };
  return { key: "bad", label: "❌ 不接" };
}

function renderResult(amount, km, minutes, threshold, costPerKm, note) {
  var perKm = amount / km;
  var perMin = minutes > 0 ? amount / minutes : NaN;
  var hourly = isFinite(perMin) ? perMin * 60 : NaN;
  var net = amount - km * costPerKm;
  var v = judge(perKm, threshold);

  var verdict = $("verdict");
  verdict.className = "verdict " + v.key;
  verdict.textContent = v.label;
  $("mKm").textContent = fmt(km, 2);
  $("mMin").textContent = fmt(minutes, 0);
  $("mPerKm").textContent = fmt(perKm, 1);
  $("mPerMin").textContent = fmt(perMin, 1);
  $("mHourly").textContent = fmt(hourly, 0);
  $("mNet").textContent = fmt(net, 0);
  $("resultNote").textContent = note || "";
  $("result").style.display = "block";
  $("result").scrollIntoView({ behavior: "smooth", block: "start" });

  return { perKm: perKm, verdict: v.key, label: v.label, net: net };
}

function calculate() {
  hideError();
  var amount = num("amount");
  var threshold = num("threshold");
  var costPerKm = num("costPerKm");
  if (!(amount > 0)) { showError("請先輸入訂單金額。"); return; }
  if (!(threshold > 0)) threshold = 40;
  if (!(costPerKm >= 0)) costPerKm = 0;
  saveSettings();

  if (mode === "manual") {
    var km = num("manualKm");
    var minutes = num("manualMin");
    if (!(km > 0)) { showError("請輸入總距離（公里），要大於 0。"); return; }
    if (!(minutes > 0)) { showError("請輸入預估時間（分鐘），要大於 0。"); return; }
    var r = renderResult(amount, km, minutes, threshold, costPerKm, "手動模式試算。");
    addHistory(amount, km, minutes, r, "手動");
    return;
  }

  var fromQ = $("fromAddr").value.trim();
  var toQ = $("toAddr").value.trim();
  if (!fromQ || !toQ) { showError("請輸入取餐點和送達點，或切換手動模式。"); return; }

  var btn = $("calcBtn");
  btn.disabled = true;
  btn.textContent = "查詢中…";

  var fromPoint = null;
  geocode(fromQ).then(function (p) {
    if (!p) throw new Error("查不到取餐點「" + fromQ + "」。台灣地址覆蓋不完整，試試只輸入路名或地標，或切換手動模式。");
    fromPoint = p;
    return geocode(toQ);
  }).then(function (toPoint) {
    if (!toPoint) throw new Error("查不到送達點「" + toQ + "」。試試只輸入路名或地標，或切換手動模式。");
    return route(fromPoint, toPoint).then(function (rt) {
      return { rt: rt, fromPoint: fromPoint, toPoint: toPoint };
    });
  }).then(function (out) {
    var note = "路線：" + out.fromPoint.name + " → " + out.toPoint.name
      + "。時間為行車時間，不含等餐；OSRM 公共服務無法避開收費路段。";
    var r = renderResult(amount, out.rt.km, out.rt.minutes, threshold, costPerKm, note);
    addHistory(amount, out.rt.km, out.rt.minutes, r, fromQ + " → " + toQ);
  }).catch(function (err) {
    var msg = (err && err.message) ? err.message : "查詢失敗";
    if (err && err.name === "TypeError") msg = "網路連不上，地址模式需要網路。已幫你切到手動模式，直接輸入公里和分鐘也能算。";
    showError(msg);
    if (err && err.name === "TypeError") setMode("manual");
  }).then(function () {
    btn.disabled = false;
    btn.textContent = "試算";
  });
}
$("calcBtn").addEventListener("click", calculate);

// ---- 歷史紀錄 ----
function loadHistory() {
  try {
    var arr = JSON.parse(localStorage.getItem(LS_KEY) || "[]");
    return Array.isArray(arr) ? arr : [];
  } catch (e) { return []; }
}
function saveHistory(arr) {
  try { localStorage.setItem(LS_KEY, JSON.stringify(arr.slice(0, 100))); } catch (e) { /* 忽略 */ }
}
function addHistory(amount, km, minutes, r, label) {
  var arr = loadHistory();
  arr.unshift({
    t: Date.now(), amount: amount, km: km, minutes: minutes,
    perKm: r.perKm, verdict: r.verdict, label: label
  });
  saveHistory(arr);
  if (currentView !== "calc") renderHistory(); // 試算分頁不渲染紀錄/統計，切分頁時 showView 會刷新
}
function renderHistory() {
  var arr = loadHistory();
  var box = $("history");
  if (arr.length === 0) {
    box.innerHTML = '<div class="note">還沒有紀錄，試算第一單吧。</div>';
  } else {
    box.innerHTML = "";
    var frag = document.createDocumentFragment(); // 批次插入，避免逐筆 reflow
    arr.forEach(function (item, idx) {
      var d = new Date(item.t);
      var time = (d.getMonth() + 1) + "/" + d.getDate() + " "
        + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
      var tagText = item.verdict === "good" ? "接" : (item.verdict === "edge" ? "邊緣" : "不接");
      var row = document.createElement("div");
      row.className = "hist-item";
      var left = document.createElement("div");
      left.innerHTML = "<span class='tag " + item.verdict + "'>" + tagText + "</span> "
        + "$" + fmt(item.amount, 0) + " · " + fmt(item.km, 1) + "km · "
        + fmt(item.perKm, 1) + "元/km<br><span style='color:var(--muted);font-size:13px'>"
        + time + " " + escapeHtml(item.label || "") + "</span>";
      var del = document.createElement("button");
      del.type = "button";
      del.className = "hist-del";
      del.textContent = "刪除";
      del.addEventListener("click", function () {
        var a = loadHistory();
        a.splice(idx, 1);
        saveHistory(a);
        renderHistory();
      });
      row.appendChild(left);
      row.appendChild(del);
      frag.appendChild(row);
    });
    box.appendChild(frag);
  }
  renderStats(arr);
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
  });
}
function renderStats(arr) {
  var now = Date.now();
  var weekAgo = now - 7 * 24 * 60 * 60 * 1000;
  var week = arr.filter(function (i) { return i.t >= weekAgo; });
  var prevWeek = arr.filter(function (i) { return i.t >= weekAgo - 7 * 24 * 60 * 60 * 1000 && i.t < weekAgo; });
  $("statCount").textContent = week.length;
  $("statGood").textContent = week.filter(function (i) { return i.verdict === "good"; }).length;
  if (week.length > 0) {
    var avg = week.reduce(function (sum, i) { return sum + i.perKm; }, 0) / week.length;
    $("statAvg").textContent = fmt(avg, 1);
  } else {
    $("statAvg").textContent = "-";
  }
  var diff = week.length - prevWeek.length;
  $("statWeekNote").textContent = prevWeek.length || week.length
    ? "與前 7 天（" + prevWeek.length + " 單）相比，" +
      (diff > 0 ? "多了 " + diff + " 單" : diff < 0 ? "少了 " + (-diff) + " 單" : "單數相同") + "。"
    : "試算後這裡會顯示最近 7 天與前 7 天的比較。";

  // 最近 7 天每日長條（依試算單數，括號為當日平均每公里報酬）
  var days = [];
  for (var d = 6; d >= 0; d--) {
    var start = new Date(now); start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - d);
    var end = start.getTime() + 24 * 60 * 60 * 1000;
    var items = arr.filter(function (i) { return i.t >= start.getTime() && i.t < end; });
    days.push({
      label: (start.getMonth() + 1) + "/" + start.getDate(),
      count: items.length,
      avg: items.length ? items.reduce(function (sum, i) { return sum + i.perKm; }, 0) / items.length : NaN
    });
  }
  var maxCount = Math.max.apply(null, days.map(function (x) { return x.count; }).concat([1]));
  $("statBars").innerHTML = days.map(function (x) {
    var pct = Math.round(x.count / maxCount * 100);
    return '<div class="bar-row"><span class="bar-day">' + x.label + '</span>' +
      '<span class="bar-track"><span class="bar-fill" style="display:block;width:' + pct + '%"></span></span>' +
      '<span class="bar-val">' + x.count + ' 單' + (isFinite(x.avg) ? '<br><span style="color:var(--muted);font-size:12px">' + fmt(x.avg, 0) + ' 元/km</span>' : '') + '</span></div>';
  }).join("");

  // 全部統計
  $("statAllCount").textContent = arr.length;
  if (arr.length > 0) {
    $("statAllAmount").textContent = fmt(arr.reduce(function (sum, i) { return sum + (i.amount || 0); }, 0), 0);
    $("statAllAvg").textContent = fmt(arr.reduce(function (sum, i) { return sum + i.perKm; }, 0) / arr.length, 1);
    var hourlyItems = arr.filter(function (i) { return i.minutes > 0; });
    $("statAllHourly").textContent = hourlyItems.length
      ? fmt(hourlyItems.reduce(function (sum, i) { return sum + i.amount / i.minutes * 60; }, 0) / hourlyItems.length, 0)
      : "-";
    var good = arr.filter(function (i) { return i.verdict === "good"; }).length;
    var edge = arr.filter(function (i) { return i.verdict === "edge"; }).length;
    var bad = arr.filter(function (i) { return i.verdict === "bad"; }).length;
    $("statVerdicts").textContent = "判定分布：建議接 " + good + " 單、邊緣 " + edge + " 單、不接 " + bad +
      " 單（接單率 " + Math.round(good / arr.length * 100) + "%）。紀錄最多保留最近 100 筆。";
  } else {
    $("statAllAmount").textContent = "-";
    $("statAllAvg").textContent = "-";
    $("statAllHourly").textContent = "-";
    $("statVerdicts").textContent = "還沒有紀錄。";
  }
}
$("clearHistory").addEventListener("click", function () {
  if (loadHistory().length && !window.confirm("確定要清除全部試算紀錄嗎？")) return;
  saveHistory([]);
  renderHistory();
});

// ---- 底部導覽列分頁切換（試算／紀錄／統計）----
function showView(name) {
  currentView = name;
  ["calc", "history", "stats", "settings"].forEach(function (v) {
    $("view-" + v).hidden = v !== name;
  });
  document.querySelectorAll(".nav-item[data-view]").forEach(function (b) {
    var on = b.getAttribute("data-view") === name;
    b.classList.toggle("active", on);
    if (on) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });
  if (name === "history" || name === "stats") renderHistory(); // 切到紀錄/統計時刷新數字
  window.scrollTo({ top: 0, behavior: "smooth" });
}
document.querySelectorAll(".nav-item[data-view]").forEach(function (b) {
  b.addEventListener("click", function () { showView(b.getAttribute("data-view")); });
});

// ---- 初始化 ----（紀錄/統計延遲到切分頁時才渲染，首屏只做試算表單）
loadSettings();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(function () { /* 離線功能失敗不影響使用 */ });
}
