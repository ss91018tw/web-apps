/* 自動偵測螢幕狀態：只寫 html dataset 與 CSS 變數，不控制版面邏輯。
   版面由 screen.css media queries 對應，旋轉/縮放即時生效。 */
(function () {
  'use strict';
  var root = document.documentElement;
  var raf = 0;

  function appName() {
    var parts = location.pathname.split('/').filter(Boolean);
    var known = ['delivery', 'huahua', 'tarot', 'qian', 'bazi', 'vehicle'];
    for (var i = parts.length - 1; i >= 0; i--) {
      if (known.indexOf(parts[i]) !== -1) return parts[i];
    }
    return 'home';
  }

  function tier(w, h) {
    var landscape = w > h;
    if (landscape && h < 500) return 'phone-landscape';
    if (!landscape && w < 380) return 'phone-small';
    if (!landscape && w <= 430) return 'phone';
    if (!landscape && w < 700) return 'phone-large';
    if (w >= 700) return 'tablet-desktop';
    return 'landscape';
  }

  function detect() {
    raf = 0;
    var vv = window.visualViewport;
    var w = Math.round((vv && vv.width) || window.innerWidth || screen.width || 0);
    var h = Math.round((vv && vv.height) || window.innerHeight || screen.height || 0);
    var standalone = window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      (window.navigator && window.navigator.standalone === true);
    var coarse = window.matchMedia('(pointer: coarse)').matches;
    var fine = window.matchMedia('(pointer: fine)').matches;
    var segments = 1;
    try {
      if (window.viewport && Array.isArray(window.viewport.segments)) {
        segments = Math.max(1, window.viewport.segments.length);
      }
    } catch (e) { /* 不支援折疊機 API 時維持 1 */ }

    root.dataset.app = appName();
    root.dataset.screenTier = tier(w, h);
    root.dataset.orientation = w > h ? 'landscape' : 'portrait';
    root.dataset.standalone = standalone ? 'true' : 'false';
    root.dataset.input = coarse ? 'touch' : (fine ? 'mouse' : 'unknown');
    root.dataset.motion = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'reduced' : 'full';
    root.dataset.colorScheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    root.dataset.dpr = String(Math.round((window.devicePixelRatio || 1) * 100) / 100);
    root.dataset.viewportSegments = String(segments);
    root.style.setProperty('--screen-width', w + 'px');
    root.style.setProperty('--screen-height', h + 'px');
    root.style.setProperty('--screen-dpr', String(window.devicePixelRatio || 1));
    /* 直向基準寬：裝置螢幕短邊（邏輯像素），每支手機不同、旋轉不變。
       screen.width/height 在部分裝置會隨方向互換，取較小值即短邊；
       讀不到時退回目前視窗短邊。橫向導覽列以此為基準，不寫死寬度。 */
    var sw = Math.round(screen.width || 0);
    var sh = Math.round(screen.height || 0);
    var navBase = (sw > 0 && sh > 0) ? Math.min(sw, sh) : Math.min(w, h);
    if (navBase > 0) {
      root.dataset.navBaseWidth = String(navBase);
      root.style.setProperty('--nav-base-width', navBase + 'px');
    }
  }

  function schedule() {
    if (!raf) raf = requestAnimationFrame(detect);
  }

  detect();
  window.addEventListener('resize', schedule, { passive: true });
  window.addEventListener('orientationchange', schedule, { passive: true });
  if (window.visualViewport) window.visualViewport.addEventListener('resize', schedule, { passive: true });
  ['(prefers-reduced-motion: reduce)', '(prefers-color-scheme: dark)', '(pointer: coarse)', '(display-mode: standalone)']
    .forEach(function (q) {
      var mq = window.matchMedia(q);
      if (mq.addEventListener) mq.addEventListener('change', schedule);
      else if (mq.addListener) mq.addListener(schedule);
    });
})();
