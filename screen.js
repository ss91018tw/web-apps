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

  /* 液態玻璃折射濾鏡（2026-12-28）：供 screen.css 的
     backdrop-filter:url("#liquid-glass") 使用（Chrome 等支援時啟用，
     Safari 不支援自動 fallback 毛玻璃）。只注入隱藏 SVG 定義，
     不控制版面；feTurbulence 噪點經模糊後做 feDisplacementMap 位移，
     讓導覽列膠囊後的內容產生折射扭曲。 */
  function injectGlassFilter() {
    if (document.getElementById('liquid-glass')) return;
    var NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none');
    var filter = document.createElementNS(NS, 'filter');
    filter.setAttribute('id', 'liquid-glass');
    filter.setAttribute('x', '-20%');
    filter.setAttribute('y', '-20%');
    filter.setAttribute('width', '140%');
    filter.setAttribute('height', '140%');
    filter.setAttribute('color-interpolation-filters', 'sRGB');
    var turbulence = document.createElementNS(NS, 'feTurbulence');
    turbulence.setAttribute('type', 'fractalNoise');
    turbulence.setAttribute('baseFrequency', '0.008 0.012');
    turbulence.setAttribute('numOctaves', '2');
    turbulence.setAttribute('seed', '7');
    turbulence.setAttribute('result', 'noise');
    var blur = document.createElementNS(NS, 'feGaussianBlur');
    blur.setAttribute('in', 'noise');
    blur.setAttribute('stdDeviation', '2');
    blur.setAttribute('result', 'softNoise');
    var displacement = document.createElementNS(NS, 'feDisplacementMap');
    displacement.setAttribute('in', 'SourceGraphic');
    displacement.setAttribute('in2', 'softNoise');
    displacement.setAttribute('scale', '18');
    displacement.setAttribute('xChannelSelector', 'R');
    displacement.setAttribute('yChannelSelector', 'G');
    filter.appendChild(turbulence);
    filter.appendChild(blur);
    filter.appendChild(displacement);
    svg.appendChild(filter);
    (document.body || document.documentElement).appendChild(svg);
  }


  /* 導覽列選中動畫（2026-12-28）：注入滑動膠囊，切換分頁時以
     transform 平滑滑到新位置（FLIP 概念，300ms ease，樣式在 screen.css）。
     相容 on/active/is-active；MutationObserver 監看 class 變化，
     旋轉/縮放時無動畫重新定位。reduced-motion 直接定位不滑動。 */
  function initNavAnim() {
    var nav = document.querySelector('.bottom-nav, #bottomNav');
    if (!nav || nav.querySelector('.nav-slide-pill')) return;
    var pill = document.createElement('span');
    pill.className = 'nav-slide-pill';
    pill.setAttribute('aria-hidden', 'true');
    nav.insertBefore(pill, nav.firstChild);
    var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    function selected() {
      return nav.querySelector('button.on, button.active, .tab.active, .nav-btn.is-active, .nav-item.active');
    }
    function place(animate) {
      var btn = selected();
      if (!btn) { nav.classList.remove('nav-anim'); return; }
      var w = Math.min(108, btn.offsetWidth * 0.88);
      var x = btn.offsetLeft + (btn.offsetWidth - w) / 2;
      if (!animate || reduced.matches) pill.style.transition = 'none';
      pill.style.width = w + 'px';
      pill.style.transform = 'translateX(' + x + 'px)';
      nav.classList.add('nav-anim');
      if (!animate || reduced.matches) {
        void pill.offsetWidth;
        pill.style.transition = '';
      }
    }
    place(false);
    var mo = new MutationObserver(function () { if (!nav.classList.contains('dragging')) place(true); });
    mo.observe(nav, { attributes: true, attributeFilter: ['class'], subtree: true });
    nav.addEventListener('click', function () {
      requestAnimationFrame(function () { place(true); });
    });
    window.addEventListener('resize', function () { place(false); }, { passive: true });
    window.addEventListener('orientationchange', function () {
      setTimeout(function () { place(false); }, 60);
    }, { passive: true });

    /* 跟手拖動（2026-12-28「滑動」「華來華去跟著手」）：
       手指按住導覽列左右拖，膠囊即時跟手；放開吸附最近分頁並切換。
       點擊維持滑動動畫；拖動後抑制 click 避免誤觸。 */
    var drag = null, suppressClick = false;
    function items() {
      return Array.prototype.slice.call(
        nav.querySelectorAll('button, .tab, .nav-btn, .nav-item'));
    }
    function pillX() {
      var m = /translateX\((-?[\d.]+)px\)/.exec(pill.style.transform || '');
      return m ? parseFloat(m[1]) : 0;
    }
    nav.addEventListener('pointerdown', function (e) {
      suppressClick = false;
      drag = { startX: e.clientX, pillStart: pillX(), moved: false, id: e.pointerId, x: pillX() };
      try { nav.setPointerCapture(e.pointerId); } catch (err) {}
    });
    nav.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.startX;
      if (!drag.moved && Math.abs(dx) < 3) return;
      if (e.cancelable) e.preventDefault();
      drag.moved = true;
      nav.classList.add('dragging');
      var list = items();
      if (!list.length) return;
      var w = pill.offsetWidth;
      var first = list[0], last = list[list.length - 1];
      var minX = first.offsetLeft + (first.offsetWidth - w) / 2;
      var maxX = last.offsetLeft + (last.offsetWidth - w) / 2;
      var x = Math.max(minX, Math.min(maxX, drag.pillStart + dx));
      pill.style.transform = 'translateX(' + x + 'px)';
      drag.x = x;
    });
    function endDrag(e) {
      if (!drag || e.pointerId !== drag.id) return;
      var wasDrag = drag.moved;
      var x = drag.x;
      drag = null;
      nav.classList.remove('dragging');
      try { nav.releasePointerCapture(e.pointerId); } catch (err) {}
      if (!wasDrag) return;
      suppressClick = true;
      setTimeout(function () { suppressClick = false; }, 350);
      var list = items(), w = pill.offsetWidth, best = null, bestD = 1e9;
      list.forEach(function (btn) {
        var cx = btn.offsetLeft + (btn.offsetWidth - w) / 2;
        var d = Math.abs(cx - x);
        if (d < bestD) { bestD = d; best = btn; }
      });
      if (best) {
        if (best === selected()) place(true);
        else best.click();
      }
    }
    if (!window.PointerEvent) {
      nav.addEventListener('touchstart', function (e) {
        var t = e.changedTouches[0];
        drag = { startX: t.clientX, pillStart: pillX(), moved: false, id: t.identifier, x: pillX() };
      }, { passive: true });
      nav.addEventListener('touchmove', function (e) {
        if (!drag) return;
        var t = e.changedTouches[0];
        var dx = t.clientX - drag.startX;
        if (!drag.moved && Math.abs(dx) < 3) return;
        drag.moved = true; nav.classList.add('dragging');
        if (e.cancelable) e.preventDefault();
        var list = items(); if (!list.length) return;
        var w = pill.offsetWidth, first = list[0], last = list[list.length - 1];
        var minX = first.offsetLeft + (first.offsetWidth - w) / 2;
        var maxX = last.offsetLeft + (last.offsetWidth - w) / 2;
        drag.x = Math.max(minX, Math.min(maxX, drag.pillStart + dx));
        pill.style.transform = 'translateX(' + drag.x + 'px)';
      }, { passive: false });
      nav.addEventListener('touchend', function (e) {
        endDrag({ pointerId: drag ? drag.id : null });
      });
    }
    nav.addEventListener('pointerup', endDrag);
    nav.addEventListener('pointercancel', endDrag);
    nav.addEventListener('click', function (e) {
      if (suppressClick) { e.preventDefault(); e.stopPropagation(); }
    }, true);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { place(false); });
    }
  }

  detect();
  injectGlassFilter();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initNavAnim);
  } else { initNavAnim(); }
  if (!document.body) {
    document.addEventListener('DOMContentLoaded', injectGlassFilter);
  }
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
