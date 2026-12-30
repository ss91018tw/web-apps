'use strict';
/* 中式抽籤（公開版）— 無後端、無外部資源，紀錄只存 localStorage。
   純邏輯函式（擲筊／抽籤／總評／搜尋）可在 Node 直接 require 測試。 */

/* ================= 純邏輯 ================= */

var TOPICS = [
  { id: '財運', keys: ['求財', '經商', '交易'] },
  { id: '事業', keys: ['作事', '自身', '凡事'] },
  { id: '感情', keys: ['婚姻'] },
  { id: '健康', keys: ['疾病', '治病', '自身'] },
  { id: '學業', keys: ['功名'] },
  { id: '出行', keys: ['行人', '出外', '移徙', '移居', '行舟'] },
  { id: '家宅', keys: ['家宅', '家事', '家運'] },
  { id: '綜合', keys: ['凡事', '自身'] }
];

var GRADE_ORDER = ['上上', '大吉', '上吉', '上籤', '中吉', '中籤', '中平', '中下', '下籤', '下下'];

/* 擲筊：聖筊 50%／笑筊 25%／陰筊 25%。rand 可注入以便測試。 */
function throwCup(rand) {
  var r = (typeof rand === 'function' ? rand : Math.random)();
  if (r < 0.5) return 'sheng';
  if (r < 0.75) return 'xiao';
  return 'yin';
}

/* 筊象對應兩片筊的朝向：flat=平面（陽）、convex=凸面（陰） */
function cupFaces(result, rand) {
  if (result === 'xiao') return ['flat', 'flat'];
  if (result === 'yin') return ['convex', 'convex'];
  var flip = (typeof rand === 'function' ? rand : Math.random)() < 0.5;
  return flip ? ['flat', 'convex'] : ['convex', 'flat'];
}

/* 從 1..total 抽一支，排除 excluded（陣列或 Set）。全被排除時回傳 null。 */
function drawStickNumber(total, excluded, rand) {
  var ex = excluded instanceof Set ? excluded : new Set(excluded || []);
  var pool = [];
  for (var i = 1; i <= total; i++) if (!ex.has(i)) pool.push(i);
  if (!pool.length) return null;
  var r = (typeof rand === 'function' ? rand : Math.random)();
  return pool[Math.min(pool.length - 1, Math.floor(r * pool.length))];
}

/* 依事項找出 categories 對應分項（依 keys 順序） */
function topicHits(stick, topicId) {
  if (!stick || !stick.categories) return [];
  var topic = null;
  for (var i = 0; i < TOPICS.length; i++) if (TOPICS[i].id === topicId) topic = TOPICS[i];
  if (!topic) return [];
  var hits = [];
  topic.keys.forEach(function (k) {
    if (Object.prototype.hasOwnProperty.call(stick.categories, k)) {
      hits.push({ key: k, value: stick.categories[k] });
    }
  });
  return hits;
}

var GOOD_WORDS = ['大吉', '清吉', '吉利', '平安', '遂意', '如意', '得利', '大利', '光明', '通達', '有成', '允成', '大進', '萬事全', '保平安', '得意', '歡喜'];
var BAD_WORDS = ['不利', '不可', '難成', '拖尾', '凶', '災', '勞心', '守舊', '待時', '忍耐', '不安', '欠利', '無利', '不遂', '莫', '勿', '空', '破', '險'];

/* 吉凶傾向：優先看等第，無等第（媽祖／保生）用關鍵字粗估。回傳 good|midgood|neutral|weak|bad */
function tendencyOf(stick) {
  if (!stick) return 'neutral';
  if (stick.label === '籤王') return 'good';
  var gradeMap = {
    '上上': 'good', '大吉': 'good', '上吉': 'good', '上籤': 'good',
    '中吉': 'midgood', '中籤': 'neutral', '中平': 'neutral',
    '中下': 'weak', '下籤': 'bad', '下下': 'bad'
  };
  if (stick.grade && gradeMap[stick.grade]) return gradeMap[stick.grade];
  var text = (stick.poem || []).join('') +
    (stick.categories ? Object.values(stick.categories).join('') : '') +
    (stick.shengyi || '') + (stick.jieyue || '');
  var score = 0;
  GOOD_WORDS.forEach(function (w) { if (text.indexOf(w) !== -1) score++; });
  BAD_WORDS.forEach(function (w) { if (text.indexOf(w) !== -1) score--; });
  if (score >= 3) return 'good';
  if (score >= 1) return 'midgood';
  if (score <= -3) return 'bad';
  if (score <= -1) return 'weak';
  return 'neutral';
}

/* 白話總評（本站模板整理，非籤紙原文） */
function verdictFor(stick, topicId) {
  var t = tendencyOf(stick);
  var base = {
    good: '此籤傾向吉利，所問之事多有轉機與助力，宜把握時機、順勢而為；得意時也別忘了謹慎與感恩。',
    midgood: '此籤中吉偏順，事情有機會成，但需要時間與耐心配合，穩紮穩打比急進更有利。',
    neutral: '此籤平穩中帶提醒，眼前未必立刻明朗，宜守住本分、看清局勢再行動，不必急於一時。',
    weak: '此籤偏弱，進展可能較慢或有阻礙，宜放慢腳步、多做準備，避免勉強推進。',
    bad: '此籤不宜強求，眼下多有不利或勞而少功之象，宜守舊待時、先避風險，等局勢轉明再說。'
  }[t];
  var hits = topicHits(stick, topicId);
  if (hits.length && topicId) {
    base += '就「' + topicId + '」而言，籤紙分項寫「' + hits[0].key + '：' + hits[0].value + '」，可優先對照這一項。';
  }
  return base;
}

/* 籤詩庫搜尋：籤號／干支／籤詩／典故／等第／標題／籤名 */
function stickMatches(stick, query, grade) {
  if (grade && grade !== '全部' && stick.grade !== grade) return false;
  var q = String(query || '').trim();
  if (!q) return true;
  if (/^\d+$/.test(q)) return stick.number === parseInt(q, 10);
  var hay = [stick.number, stick.ganzhi, stick.grade, stick.title, stick.label, stick.story, stick.palace]
    .filter(Boolean).join(' ') + ' ' + (stick.poem || []).join('');
  return hay.indexOf(q) !== -1;
}

function gradeList(sticks) {
  var present = {};
  sticks.forEach(function (s) { if (s.grade) present[s.grade] = true; });
  return GRADE_ORDER.filter(function (g) { return present[g]; });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    TOPICS: TOPICS, throwCup: throwCup, cupFaces: cupFaces,
    drawStickNumber: drawStickNumber, topicHits: topicHits,
    tendencyOf: tendencyOf, verdictFor: verdictFor,
    stickMatches: stickMatches, gradeList: gradeList
  };
}

/* ================= 以下為瀏覽器 UI ================= */
if (typeof document !== 'undefined' && typeof window !== 'undefined' && window.QIAN_DATA) {
  initApp();
}

function initApp() {
  var DATA = window.QIAN_DATA;
  var SYSTEM_KEYS = ['guanyin', 'mazu', 'guandi', 'baosheng'].filter(function (k) { return DATA[k]; });
  var RECORDS_KEY = 'qian_records_v1';
  var CUP_MS = 1500, SHAKE_MS = 1500;

  var sel = { system: 'guanyin', topic: '綜合', question: '' };
  var flow = null; /* {excluded:Set, holy:number, current:number|null, saved:boolean, busy:boolean} */
  var lib = { system: null, query: '', grade: '全部', scroll: 0, shown: 40 };
  var detailBack = 'library';

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function debounce(fn, ms) {
    var timer = null;
    return function () {
      var args = arguments, self = this;
      clearTimeout(timer);
      timer = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  }
  /* 每次求籤結束後清空問題欄，下一次開始是空白的（流程中返回修改不清除） */
  function clearQuestionInput() {
    var el = $('question-input');
    if (el) el.value = '';
  }
  function stickOf(systemKey, number) {
    var sticks = DATA[systemKey].sticks;
    for (var i = 0; i < sticks.length; i++) if (sticks[i].number === number) return sticks[i];
    return null;
  }


  /* ---------- 動態島：頂部置中膠囊，跟著求籤流程變 ---------- */
  var islandTimer = null, islandExpandedByUser = false;
  function islandDots(holy) {
    var d = '';
    for (var i = 0; i < 3; i++) d += i < holy ? '●' : '○';
    return d;
  }
  var islandActions = [];
  function renderIslandActions() {
    var box = $('island-actions');
    box.innerHTML = '';
    islandActions.forEach(function (a) {
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = a.label;
      b.addEventListener('click', function (ev) { ev.stopPropagation(); collapseIsland(); a.fn(); });
      box.appendChild(b);
    });
  }
  function setIsland(main, sub, expandMs, actions) {
    var el = $('island');
    if (!el) return;
    $('island-main').textContent = main;
    $('island-sub').textContent = sub || '';
    islandActions = actions || [];
    renderIslandActions();
    el.classList.toggle('is-shaking', main.indexOf('搖籤中') !== -1);
    if (expandMs) {
      el.classList.add('is-expanded');
      clearTimeout(islandTimer);
      islandTimer = setTimeout(function () { el.classList.remove('is-expanded'); }, expandMs);
    }
  }
  function islandIdle() {
    var s = DATA[sel.system];
    setIsland((s.deity || s.name) + '・' + sel.topic,
      sel.question ? '「' + sel.question + '」' : '點島展開看問題與進度', 0, [
        { label: '再求一籤', fn: function () { show('home'); var q = $('question-input'); if (q) q.focus(); } },
        { label: '看紀錄', fn: function () { renderRecords(); show('records'); } }
      ]);
  }
  function collapseIsland() {
    islandExpandedByUser = false;
    clearTimeout(islandTimer);
    $('island').classList.remove('is-expanded');
  }
  /* 點島的任何地方（按鈕除外）展開/收起；展開後 5 秒自動收回，好收 */
  $('island').addEventListener('click', function (ev) {
    if (ev.target.closest('.island-actions button')) return;
    var el = $('island');
    if (el.classList.contains('is-expanded')) { collapseIsland(); return; }
    islandExpandedByUser = true;
    el.classList.add('is-expanded');
    clearTimeout(islandTimer);
    islandTimer = setTimeout(collapseIsland, 5000);
  });
  /* 按島以外任何地方，自動收起 */
  document.addEventListener('click', function (ev) {
    var el = $('island');
    if (el.classList.contains('is-expanded') && !el.contains(ev.target)) collapseIsland();
  }, true);

  /* ---------- 畫面切換 ---------- */
  var VIEWS = ['home', 'flow', 'library', 'detail', 'temples', 'records', 'settings'];
  function show(name) {
    VIEWS.forEach(function (v) { $('view-' + v).hidden = v !== name; });
    var navName = name === 'flow' ? 'home' : name === 'detail' ? detailBack : name;
    document.querySelectorAll('.nav-btn').forEach(function (b) {
      var active = b.getAttribute('data-nav') === navName;
      b.classList.toggle('is-active', active);
      if (active) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    window.scrollTo(0, 0);
    if (name !== 'flow' && name !== 'home' && flow && flow.saved && flow.current) {
      setIsland('第 ' + flow.current + ' 籤',
        (sel.question ? '「' + sel.question + '」・' : '') + sel.topic, 0, [
          { label: '回到籤紙', fn: function () { renderPaperPage(); } }
        ]);
    }
  }
  document.querySelectorAll('.nav-btn').forEach(function (b) {
    b.addEventListener('click', function () {
      var target = b.getAttribute('data-nav');
      show(target);
      try {
        if (target === 'records') renderRecords();
        if (target === 'library') renderLibrary();
        if (target === 'temples') renderTemples();
      } catch (e) { /* 渲染失敗不擋分頁切換 */ }
    });
  });

  /* ---------- 首頁 ---------- */
  function systemCardsHTML(selectedKey, attr) {
    return SYSTEM_KEYS.map(function (k) {
      var s = DATA[k];
      return '<button type="button" class="system-card' + (k === selectedKey ? ' is-selected' : '') +
        '" ' + attr + '="' + k + '" role="radio" aria-checked="' + (k === selectedKey) + '">' +
        '<span class="sys-deity">' + esc(s.deity || s.name) + '</span>' +
        '<span class="sys-name">' + esc(s.name) + '</span>' +
        '<span class="sys-count">共 ' + s.sticks.length + ' 支</span></button>';
    }).join('');
  }
  function renderHome() {
    $('system-grid').innerHTML = systemCardsHTML(sel.system, 'data-system');
    $('system-grid').querySelectorAll('[data-system]').forEach(function (b) {
      b.addEventListener('click', function () { sel.system = b.getAttribute('data-system'); renderHome(); });
    });
    $('topic-chips').innerHTML = TOPICS.map(function (t) {
      return '<button type="button" class="chip' + (t.id === sel.topic ? ' is-selected' : '') +
        '" data-topic="' + t.id + '" role="radio" aria-checked="' + (t.id === sel.topic) + '">' + t.id + '</button>';
    }).join('');
    $('topic-chips').querySelectorAll('[data-topic]').forEach(function (b) {
      b.addEventListener('click', function () { sel.topic = b.getAttribute('data-topic'); renderHome(); });
    });
    if (!flow || flow.saved) islandIdle();
  }
  $('btn-to-report').addEventListener('click', function () {
    sel.question = $('question-input').value.trim();
    flow = { excluded: new Set(), holy: 0, current: null, saved: false, busy: false };
    renderReport();
    show('flow');
  });

  /* ---------- 筊杯圖 ---------- */
  function cupSVG(face) {
    var shadow = '<ellipse cx="80" cy="74" rx="60" ry="9" fill="rgba(90,50,20,.25)"/>';
    if (face === 'flat') {
      return '<svg viewBox="0 0 160 90" aria-hidden="true">' + shadow +
        '<path d="M14 24 Q80 82 146 24 Q80 38 14 24 Z" fill="#c0392b" stroke="#d9a441" stroke-width="2.5"/>' +
        '<ellipse cx="80" cy="24" rx="66" ry="9" fill="#e08a76" stroke="#d9a441" stroke-width="2"/>' +
        '<path d="M40 52 Q80 66 120 52" fill="none" stroke="rgba(255,220,180,.55)" stroke-width="2.5"/></svg>';
    }
    if (face === 'convex') {
      return '<svg viewBox="0 0 160 90" aria-hidden="true">' + shadow +
        '<path d="M14 66 Q80 -8 146 66 Q80 80 14 66 Z" fill="#c0392b" stroke="#d9a441" stroke-width="2.5"/>' +
        '<ellipse cx="58" cy="34" rx="26" ry="10" fill="rgba(255,190,150,.5)" transform="rotate(-16 58 34)"/></svg>';
    }
    return '<svg viewBox="0 0 160 90" aria-hidden="true">' + shadow +
      '<path d="M14 24 Q80 82 146 24 Q80 38 14 24 Z" fill="#a31d14" stroke="#d9a441" stroke-width="2.5"/>' +
      '<ellipse cx="80" cy="24" rx="66" ry="9" fill="#7a120e" stroke="#d9a441" stroke-width="2"/>' +
      '<text x="80" y="58" text-anchor="middle" font-size="24" font-weight="bold" fill="#f6dd9a" font-family="serif">福</text></svg>';
  }
  function cupWrap(face, side) {
    var label = face === 'flat' ? '平' : face === 'convex' ? '凸' : '';
    return '<div class="cup cup-' + side + '">' + cupSVG(face) +
      (label ? '<span class="cup-label">' + label + '</span>' : '') + '</div>';
  }
  function cupsHTML(faces) {
    return '<div class="cups" id="cups">' + cupWrap(faces[0], 'left') + cupWrap(faces[1], 'right') + '</div>';
  }
  var CUP_INFO = {
    sheng: { name: '聖筊', good: true },
    xiao: { name: '笑筊', good: false },
    yin: { name: '陰筊', good: false }
  };

  /* 擲筊：動畫落定後才顯示結果（onSettle），畫面停住等使用者按按鈕。 */
  function doThrow(onSettle) {
    if (flow && flow.busy) return;
    if (flow) flow.busy = true;
    var cups = $('cups');
    cups.innerHTML = cupWrap('idle', 'left') + cupWrap('idle', 'right');
    /* 強制重排，讓動畫每次都重新播放 */
    void cups.offsetWidth;
    cups.classList.add('is-throwing');
    var result = throwCup();
    var faces = cupFaces(result);
    setTimeout(function () {
      cups.classList.remove('is-throwing');
      cups.innerHTML = cupWrap(faces[0], 'left') + cupWrap(faces[1], 'right');
      if (flow) flow.busy = false;
      onSettle(result);
    }, CUP_MS);
  }
  function resultHTML(result, desc) {
    var info = CUP_INFO[result];
    return '<div class="result-box" aria-live="polite">' +
      '<div class="result-name' + (info.good ? ' is-good' : '') + '">' + info.name + '</div>' +
      '<p class="result-desc">' + desc + '</p></div>';
  }

  /* ---------- 流程一：稟告 ---------- */
  function renderReport() {
    var s = DATA[sel.system];
    var q = sel.question
      ? '弟子想問「<span class="q">' + esc(sel.question) + '</span>」一事'
      : '弟子就「<span class="q">' + esc(sel.topic) + '</span>」一事（未述明細節）';
    $('flow-content').innerHTML =
      '<div class="flow-head"><h1>稟告</h1><p>' + esc(s.name) + '・' + esc(sel.topic) + '</p></div>' +
      '<div class="card"><p class="report-text">恭請' + esc(s.deity || s.name) + '作主：' + q +
      '，心中有所疑惑，懇請神明賜籤指點迷津。弟子一事一籤、心誠請示，若蒙應允，請賜聖筊。</p>' +
      '<div class="notice">提醒：一事一籤。一次只問一件事；若想問別的事，請先完成這一籤，再重新求籤。' +
      '靜心默念問題後，再擲筊請示。</div></div>' +
      '<div class="btn-row">' +
      '<button type="button" class="btn btn-gold btn-big" id="btn-permission">擲筊請示</button>' +
      '<button type="button" class="btn btn-ghost" id="btn-report-back">回首頁修改</button></div>';
    setIsland('稟告' + (s.deity || s.name), sel.question ? '「' + sel.question + '」・' + sel.topic : sel.topic);
    $('btn-permission').addEventListener('click', renderPermission);
    $('btn-report-back').addEventListener('click', function () { show('home'); });
  }

  /* ---------- 流程二：擲筊請示 ---------- */
  function renderPermission() {
    var s = DATA[sel.system];
    $('flow-content').innerHTML =
      '<div class="flow-head"><h1>擲筊請示</h1><p>請示' + esc(s.deity || s.name) + '是否同意賜籤<br>得聖筊，才可搖籤</p></div>' +
      '<div class="stage">' + cupsHTML(['idle', 'idle']) +
      '<p class="stage-hint" id="stage-hint">心中默念所問之事</p><div id="result-slot"></div></div>' +
      '<div class="btn-row" id="action-slot">' +
      '<button type="button" class="btn btn-gold btn-big" id="btn-throw">擲筊</button></div>';
    setIsland('請示' + (s.deity || s.name) + '中', sel.question ? '「' + sel.question + '」' : sel.topic);
    $('btn-throw').addEventListener('click', function () {
      $('action-slot').innerHTML = '';
      $('stage-hint').textContent = '擲筊中……';
      setIsland('擲筊中…', '請示' + (s.deity || s.name));
      doThrow(function (result) {
        $('stage-hint').textContent = '';
        if (result === 'sheng') setIsland('聖筊・應允賜籤', '可以搖籤了', 2600);
        else setIsland(CUP_INFO[result].name, result === 'xiao' ? '問題問得不夠清楚' : '此事不宜問或時機未到', 2600);
        var desc, actions;
        if (result === 'sheng') {
          desc = '一平一凸，神明應允賜籤。可以搖籤了。';
          actions = '<button type="button" class="btn btn-gold btn-big" id="act-next">開始搖籤</button>';
        } else if (result === 'xiao') {
          desc = '兩面皆平，神明笑而不答。可能是問題問得不夠清楚，換個問法、想清楚再請示一次。';
          actions = '<button type="button" class="btn btn-gold btn-big" id="act-retry">再擲一次</button>' +
            '<button type="button" class="btn btn-ghost" id="act-home">回首頁修改問題</button>';
        } else {
          desc = '兩面皆凸，神明不同意。此事不宜問、或時機未到，宜改日再來，或改問其他事。';
          actions = '<button type="button" class="btn btn-gold btn-big" id="act-retry">再擲一次</button>' +
            '<button type="button" class="btn btn-ghost" id="act-home">回首頁</button>';
        }
        $('result-slot').innerHTML = resultHTML(result, desc);
        $('action-slot').innerHTML = actions;
        var next = $('act-next'), retry = $('act-retry'), home = $('act-home');
        if (next) next.addEventListener('click', renderShake);
        if (retry) retry.addEventListener('click', renderPermission);
        if (home) home.addEventListener('click', function () { show('home'); });
      });
    });
  }

  /* ---------- 流程三：搖籤筒 ---------- */
  function tubeHTML() {
    var sticks = '';
    var pos = [[8, 86, -9], [26, 104, -5], [44, 116, -2], [62, 120, 0], [80, 114, 2], [98, 102, 5], [116, 86, 9]];
    pos.forEach(function (p) {
      sticks += '<i style="left:' + p[0] + 'px;height:' + p[1] + 'px;transform:rotate(' + p[2] + 'deg)"></i>';
    });
    return '<div class="tube-wrap" id="tube-wrap"><button type="button" class="tube" id="tube" aria-label="搖籤筒">' +
      '<span class="tube-sticks">' + sticks + '</span>' +
      '<span class="flying-stick" id="flying-stick"></span>' +
      '<span class="tube-rim"></span><span class="tube-body"><b>籤</b></span></button></div>';
  }
  function renderShake() {
    var s = DATA[sel.system];
    $('flow-content').innerHTML =
      '<div class="flow-head"><h1>搖籤</h1><p>' + esc(s.name) + '（共 ' + s.sticks.length + ' 支）<br>心中默念所問之事，搖出屬於你的那一支</p></div>' +
      '<div class="stage">' + tubeHTML() +
      '<p class="stage-hint" id="stage-hint">點籤筒，或按下方按鈕搖籤</p><div id="result-slot"></div></div>' +
      '<div class="btn-row" id="action-slot">' +
      '<button type="button" class="btn btn-gold btn-big" id="btn-shake">搖籤</button></div>';

    function shake() {
      if (flow.busy) return;
      flow.busy = true;
      $('action-slot').innerHTML = '';
      $('stage-hint').textContent = '搖籤中……';
      setIsland('搖籤中…', '心中默念所問之事');
      var wrap = $('tube-wrap');
      void wrap.offsetWidth;
      wrap.classList.add('is-shaking');
      var number = drawStickNumber(s.sticks.length, flow.excluded);
      if (number === null) { flow.excluded.clear(); number = drawStickNumber(s.sticks.length, flow.excluded); }
      flow.current = number;
      setTimeout(function () {
        wrap.classList.remove('is-shaking');
        var stickEl = $('flying-stick');
        stickEl.textContent = '第' + number + '籤';
        void stickEl.offsetWidth;
        stickEl.classList.add('is-out');
        setTimeout(function () {
          flow.busy = false;
          $('stage-hint').textContent = '';
          setIsland('第 ' + number + ' 籤', '擲筊確認 ' + islandDots(0), 2600);
          $('result-slot').innerHTML = '<div class="result-box" aria-live="polite">' +
            '<div class="stick-number">第 ' + number + ' 籤</div>' +
            '<p class="result-desc">籤已搖出。還要擲筊確認：連三聖筊，這支籤才算數。</p></div>';
          $('action-slot').innerHTML =
            '<button type="button" class="btn btn-gold btn-big" id="act-confirm">擲筊確認此籤</button>';
          $('act-confirm').addEventListener('click', function () { flow.holy = 0; renderConfirm(); });
        }, 750);
      }, SHAKE_MS);
    }
    setIsland('搖籤', (s.deity || s.name) + '・' + sel.topic);
    $('btn-shake').addEventListener('click', shake);
    $('tube').addEventListener('click', shake);
    $('tube-wrap').addEventListener('click', shake); /* 整個籤筒區塊都能點，一點就觸發 */
  }

  /* ---------- 流程四：連三聖筊定籤 ---------- */
  function dotsHTML(holy) {
    var dots = '';
    for (var i = 0; i < 3; i++) dots += '<i class="' + (i < holy ? 'is-on' : '') + '"></i>';
    return '<div class="progress-dots" aria-label="已得聖筊 ' + holy + ' 個，需連三聖筊">' + dots + '</div>' +
      '<div class="progress-label">連三聖筊定籤（' + holy + '／3）</div>';
  }
  function renderConfirm() {
    var s = DATA[sel.system];
    $('flow-content').innerHTML =
      '<div class="flow-head"><h1>擲筊確認</h1><p>請示' + esc(s.deity || s.name) +
      '：第 ' + flow.current + ' 籤是否為弟子之籤？</p></div>' +
      '<div class="stage">' + cupsHTML(['idle', 'idle']) +
      '<div id="dots-slot">' + dotsHTML(flow.holy) + '</div>' +
      '<p class="stage-hint" id="stage-hint">心中默念籤號與所問之事</p><div id="result-slot"></div></div>' +
      '<div class="btn-row" id="action-slot">' +
      '<button type="button" class="btn btn-gold btn-big" id="btn-throw">擲筊</button></div>';
    setIsland('第 ' + flow.current + ' 籤 ' + islandDots(flow.holy),
      sel.question ? '「' + sel.question + '」・' + sel.topic : sel.topic);
    $('btn-throw').addEventListener('click', function () {
      $('action-slot').innerHTML = '';
      $('stage-hint').textContent = '擲筊中……';
      setIsland('第 ' + flow.current + ' 籤 ' + islandDots(flow.holy), '擲筊確認中…');
      doThrow(function (result) {
        $('stage-hint').textContent = '';
        if (result === 'sheng') {
          flow.holy++;
          $('dots-slot').innerHTML = dotsHTML(flow.holy);
          if (flow.holy >= 3) {
            setIsland('三聖筊定籤・第 ' + flow.current + ' 籤',
              sel.question ? '「' + sel.question + '」・' + sel.topic : sel.topic, 3200, [
                { label: '查看籤紙', fn: function () { renderPaperPage(); } }
              ]);
            $('result-slot').innerHTML = resultHTML(result,
              '連三聖筊！第 ' + flow.current + ' 籤已定籤，感謝神明指點。');
            $('action-slot').innerHTML =
              '<button type="button" class="btn btn-gold btn-big" id="act-paper">查看籤紙</button>';
            $('act-paper').addEventListener('click', renderPaperPage);
          } else {
            setIsland('第 ' + flow.current + ' 籤 ' + islandDots(flow.holy),
              '聖筊，還需 ' + (3 - flow.holy) + ' 個定籤', 2600);
            $('result-slot').innerHTML = resultHTML(result,
              '聖筊，神明認可中。還需 ' + (3 - flow.holy) + ' 個聖筊定籤，請再擲。');
            $('action-slot').innerHTML =
              '<button type="button" class="btn btn-gold btn-big" id="act-again">再擲一次</button>';
            $('act-again').addEventListener('click', renderConfirm);
          }
        } else {
          setIsland(CUP_INFO[result].name + '・此籤不算', '第 ' + flow.current + ' 籤，重新搖籤', 2600);
          var desc = result === 'xiao'
            ? '笑筊，神明笑而不答——這支籤不算數，請重新搖籤。'
            : '陰筊，神明不同意——這支籤不算數，請重新搖籤。';
          $('result-slot').innerHTML = resultHTML(result, desc);
          $('action-slot').innerHTML =
            '<button type="button" class="btn btn-gold btn-big" id="act-reshake">重新搖籤</button>' +
            '<button type="button" class="btn btn-ghost" id="act-home">回首頁</button>';
          $('act-reshake').addEventListener('click', function () {
            flow.excluded.add(flow.current); /* 內部排除，畫面不顯示清單 */
            flow.current = null; flow.holy = 0;
            renderShake();
          });
          $('act-home').addEventListener('click', function () {
            sel.question = ''; clearQuestionInput(); flow = null; islandIdle(); show('home');
          });
        }
      });
    });
  }

  /* ---------- 籤紙 ---------- */
  function paperHTML(systemKey, stick, opts) {
    opts = opts || {};
    var s = DATA[systemKey];
    var meta = [];
    if (stick.grade) meta.push('<span class="meta-tag is-grade">' + esc(stick.grade) + '</span>');
    if (stick.ganzhi) meta.push('<span class="meta-tag">' + esc(stick.ganzhi) + '</span>');
    if (stick.label && stick.label !== '第' + stick.number + '籤') meta.push('<span class="meta-tag">' + esc(stick.label) + '</span>');
    if (stick.palace) meta.push('<span class="meta-tag">' + esc(stick.palace) + '</span>');
    if (stick.title) meta.push('<span class="meta-tag">典故：' + esc(stick.title) + '</span>');

    var html = '<article class="paper"><div class="paper-head">' +
      '<div class="paper-system">' + esc(s.name) + '</div>' +
      '<div class="paper-number">第 ' + stick.number + ' 籤</div>' +
      (meta.length ? '<div class="paper-meta">' + meta.join('') + '</div>' : '') +
      '</div><div class="poem">' +
      stick.poem.map(function (line) { return '<p>' + esc(line) + '</p>'; }).join('') + '</div>';

    if (stick.story) {
      html += '<section class="paper-section"><h3>典故</h3><p>' + esc(stick.story) + '</p></section>';
    }

    /* 白話解讀：事項對應分項優先，其次傳統解，再加本站總評 */
    var hits = topicHits(stick, opts.topic);
    html += '<section class="paper-section"><h3>白話解讀</h3>';
    if (hits.length) {
      html += '<div class="topic-hit"><p>就你問的「' + esc(opts.topic) + '」而言，籤紙分項寫：' +
        hits.map(function (h) { return '<strong>' + esc(h.key) + '：' + esc(h.value) + '</strong>'; }).join('、') +
        '。</p></div>';
    }
    html += '<div class="verdict"><span class="verdict-tag">參考總評・本站白話整理，非籤紙原文</span>' +
      '<p>' + esc(verdictFor(stick, opts.topic)) + '</p></div></section>';

    /* 傳統解文（觀音 shengyi 與 shiyi+jieyue 重複，只顯示後者） */
    var trad = [];
    if (stick.shiyi) trad.push(['詩意', stick.shiyi]);
    if (stick.jieyue) trad.push(['解曰', stick.jieyue]);
    if (stick.shengyi && !(stick.shiyi && stick.jieyue)) trad.push(['聖意', stick.shengyi]);
    if (stick.dongpo) trad.push(['東坡解', stick.dongpo]);
    if (stick.bixian) trad.push(['碧仙註', stick.bixian]);
    if (stick.wuxing) trad.push(['五行', stick.wuxing]);
    if (trad.length) {
      html += '<section class="paper-section"><h3>傳統解文</h3>' + trad.map(function (t) {
        return '<p><span class="trad-label">' + t[0] + '：</span>' + esc(t[1]) + '</p>';
      }).join('') + '</section>';
    } else if (!stick.categories) {
      html += '<section class="paper-section"><h3>傳統解文</h3>' +
        '<p>此籤系的籤紙僅載籤詩、無傳統解文，請就詩意與所問之事對照體會。</p></section>';
    }

    if (stick.categories) {
      var hitKeys = {};
      hits.forEach(function (h) { hitKeys[h.key] = true; });
      html += '<section class="paper-section"><h3>分項解</h3><div class="cat-grid">' +
        Object.keys(stick.categories).map(function (k) {
          return '<div class="cat-item' + (hitKeys[k] ? ' is-hit' : '') + '"><b>' + esc(k) +
            '</b><span>' + esc(stick.categories[k]) + '</span></div>';
        }).join('') + '</div></section>';
    }

    html += '<div class="paper-foot">籤詩屬民俗信仰，結果供參考與自省；' +
      '健康、法律與重大財務決定，請諮詢專業人士。應驗後別忘了答謝還願。</div></article>';
    return html;
  }

  function renderPaperPage() {
    var stick = stickOf(sel.system, flow.current);
    if (!flow.saved) {
      addRecord({
        ts: Date.now(), system: sel.system, topic: sel.topic,
        question: sel.question, number: flow.current, fulfilled: false
      });
      flow.saved = true;
      clearQuestionInput(); /* 紀錄已存問題，輸入欄清空給下一次 */
    }
    $('flow-content').innerHTML =
      '<div class="flow-head"><h1>籤紙</h1><p>' + esc(DATA[sel.system].name) + '・' + esc(sel.topic) +
      (sel.question ? '<br>「' + esc(sel.question) + '」' : '') + '</p></div>' +
      paperHTML(sel.system, stick, { topic: sel.topic }) +
      '<p class="saved-note">已存入<b>求籤紀錄</b>（只存在這台裝置）</p>' +
      '<div class="btn-row">' +
      '<button type="button" class="btn btn-gold btn-big" id="act-records">看紀錄</button>' +
      '<button type="button" class="btn btn-ghost" id="act-home">回首頁</button></div>';
    show('flow');
    setIsland('第 ' + flow.current + ' 籤' + (stick.grade ? '・' + stick.grade : ''),
      (sel.question ? '「' + sel.question + '」・' : '') + sel.topic, 0, [
        { label: '標記已應驗', fn: function () {
            var arr = loadRecords();
            for (var i = 0; i < arr.length; i++) {
              if (arr[i].system === sel.system && arr[i].number === flow.current) { arr[i].fulfilled = true; break; }
            }
            saveRecords(arr);
            setIsland('第 ' + flow.current + ' 籤・已應驗', '記得答謝還願', 2600);
          } },
        { label: '附近廟宇', fn: function () {
            templeState.cat = sel.system; templeState.shown = 60;
            show('temples'); renderTemples();
          } }
      ]);
    $('act-records').addEventListener('click', function () { renderRecords(); show('records'); });
    $('act-home').addEventListener('click', function () {
      sel.question = ''; clearQuestionInput(); flow = null; islandIdle(); show('home');
    });
  }

  /* ---------- 紀錄（localStorage） ---------- */
  function loadRecords() {
    try {
      var raw = localStorage.getItem(RECORDS_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function saveRecords(arr) {
    try { localStorage.setItem(RECORDS_KEY, JSON.stringify(arr)); } catch (e) { /* 隱私模式等 */ }
  }
  function addRecord(rec) {
    var arr = loadRecords();
    rec.id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    arr.unshift(rec);
    saveRecords(arr);
  }
  function fmtDate(ts) {
    try {
      return new Intl.DateTimeFormat('zh-TW', {
        year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit'
      }).format(new Date(ts));
    } catch (e) { return new Date(ts).toLocaleString(); }
  }
  function renderRecords() {
    var arr = loadRecords();
    if (!arr.length) {
      $('records-list').innerHTML = '<p class="empty-note">還沒有求籤紀錄。<br>到「求籤」誠心問一件事，第一支籤就會存在這裡。</p>';
      return;
    }
    $('records-list').innerHTML = arr.map(function (r) {
      var s = DATA[r.system];
      if (!s) return '';
      return '<div class="record-item">' +
        (r.fulfilled ? '<div class="fulfilled-stamp">已應驗</div>' : '') +
        (r.vow ? '<div class="fulfilled-stamp is-vow">已還願</div>' : '') +
        '<div class="record-top"><span class="record-title">' + esc(s.name) + '・第 ' + r.number + ' 籤</span>' +
        '<span class="grade-badge">' + esc(r.topic || '綜合') + '</span></div>' +
        '<div class="record-date">' + esc(fmtDate(r.ts)) + '</div>' +
        '<p class="record-q">' + (r.question ? '「' + esc(r.question) + '」' : '（未填問題）') + '</p>' +
        '<div class="record-actions">' +
        '<button type="button" class="btn btn-quiet" data-open="' + r.id + '">看籤紙</button>' +
        '<button type="button" class="btn btn-quiet" data-fulfill="' + r.id + '">' +
        (r.fulfilled ? '取消應驗標記' : '標記已應驗') + '</button>' +
        '<button type="button" class="btn btn-quiet" data-vow="' + r.id + '">' +
        (r.vow ? '取消還願標記' : '標記已還願') + '</button>' +
        '<button type="button" class="btn btn-danger" data-del="' + r.id + '">刪除</button>' +
        '</div></div>';
    }).join('');
    $('records-list').querySelectorAll('[data-open]').forEach(function (b) {
      b.addEventListener('click', function () {
        var r = loadRecords().filter(function (x) { return x.id === b.getAttribute('data-open'); })[0];
        if (!r) return;
        detailBack = 'records';
        $('detail-content').innerHTML =
          '<div class="flow-head"><p>' + esc(fmtDate(r.ts)) + '・' + esc(r.topic || '綜合') +
          (r.question ? '<br>「' + esc(r.question) + '」' : '') + '</p></div>' +
          paperHTML(r.system, stickOf(r.system, r.number), { topic: r.topic });
        show('detail');
      });
    });
    $('records-list').querySelectorAll('[data-fulfill]').forEach(function (b) {
      b.addEventListener('click', function () {
        var arr2 = loadRecords();
        arr2.forEach(function (x) { if (x.id === b.getAttribute('data-fulfill')) x.fulfilled = !x.fulfilled; });
        saveRecords(arr2); renderRecords();
      });
    });
    $('records-list').querySelectorAll('[data-vow]').forEach(function (b) {
      b.addEventListener('click', function () {
        var arr3 = loadRecords();
        arr3.forEach(function (x) { if (x.id === b.getAttribute('data-vow')) x.vow = !x.vow; });
        saveRecords(arr3); renderRecords();
      });
    });
    $('records-list').querySelectorAll('[data-del]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (!window.confirm('確定要刪除這筆求籤紀錄嗎？')) return;
        saveRecords(loadRecords().filter(function (x) { return x.id !== b.getAttribute('data-del'); }));
        renderRecords();
      });
    });
  }

  /* ---------- 籤詩庫（三層：選類型 → 搜尋／篩選／清單 → 詳情） ---------- */
  function renderLibrary() {
    $('library-types').innerHTML = systemCardsHTML(lib.system, 'data-lib-system');
    $('library-types').querySelectorAll('[data-lib-system]').forEach(function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-lib-system');
        if (k !== lib.system) { lib.system = k; lib.query = ''; lib.grade = '全部'; lib.shown = 40; }
        renderLibrary();
      });
    });
    if (!lib.system) {
      $('library-panel').innerHTML = '<p class="empty-note">請先選一套籤，再在該套裡搜尋查閱。<br>（不提供四套混合清單）</p>';
      return;
    }
    var s = DATA[lib.system];
    var grades = gradeList(s.sticks);
    var tools = '<div class="lib-tools">' +
      '<input class="search-input" id="lib-search" type="search" inputmode="search" ' +
      'placeholder="在' + esc(s.name) + '裡搜尋：籤號／干支／籤詩／典故／等第" value="' + esc(lib.query) + '" ' +
      'aria-label="搜尋' + esc(s.name) + '">';
    if (grades.length) {
      tools += '<div class="grade-chips" id="lib-grades">' +
        ['全部'].concat(grades).map(function (g) {
          return '<button type="button" class="chip' + (g === lib.grade ? ' is-selected' : '') +
            '" data-grade="' + g + '">' + g + '</button>';
        }).join('') + '</div>';
    }
    tools += '</div><div id="lib-list"></div>';
    $('library-panel').innerHTML = tools;
    $('lib-search').addEventListener('input', debounce(function (e) {
      lib.query = e.target.value;
      lib.shown = 40;
      renderLibList();
    }, 120));
    var gradeBox = $('lib-grades');
    if (gradeBox) gradeBox.querySelectorAll('[data-grade]').forEach(function (b) {
      b.addEventListener('click', function () {
        lib.grade = b.getAttribute('data-grade');
        lib.shown = 40;
        gradeBox.querySelectorAll('[data-grade]').forEach(function (x) {
          x.classList.toggle('is-selected', x.getAttribute('data-grade') === lib.grade);
        });
        renderLibList();
      });
    });
    renderLibList();
  }
  function stickItemHTML(st) {
    var title = st.title || st.story || st.label || (st.ganzhi ? st.ganzhi + '籤' : '第 ' + st.number + ' 籤');
    var sub = (st.ganzhi ? st.ganzhi + '・' : '') + st.poem[0];
    return '<button type="button" class="stick-item" data-stick="' + st.number + '">' +
      '<span class="stick-no">' + st.number + '</span>' +
      '<span class="stick-main"><span class="stick-title">' + esc(title) + '</span>' +
      '<span class="stick-poem" style="display:block">' + esc(sub) + '</span></span>' +
      (st.grade ? '<span class="grade-badge">' + esc(st.grade) + '</span>' : '') + '</button>';
  }
  function bindStickItems(scope) {
    scope.querySelectorAll('[data-stick]:not([data-bound])').forEach(function (b) {
      b.setAttribute('data-bound', '1');
      b.addEventListener('click', function () {
        lib.scroll = window.scrollY;
        detailBack = 'library';
        var st = stickOf(lib.system, parseInt(b.getAttribute('data-stick'), 10));
        $('detail-content').innerHTML = paperHTML(lib.system, st, {});
        show('detail');
      });
    });
  }
  /* 分批渲染：一次 40 支，避免整套 100 支 DOM 一次塞入 */
  function renderLibList() {
    var s = DATA[lib.system];
    var list = s.sticks.filter(function (st) { return stickMatches(st, lib.query, lib.grade); });
    var html = '<p class="lib-count">' + esc(s.name) + '・顯示 ' + list.length + '／' + s.sticks.length + ' 支</p>';
    if (!list.length) {
      html += '<p class="empty-note">找不到符合的籤，換個關鍵字試試。</p>';
      $('lib-list').innerHTML = html;
      return;
    }
    html += '<div class="stick-list" id="stick-list">' +
      list.slice(0, lib.shown).map(stickItemHTML).join('') + '</div>';
    if (list.length > lib.shown) {
      html += '<button type="button" class="btn btn-quiet list-more" id="lib-more">顯示更多（已顯示 ' +
        lib.shown + '／' + list.length + ' 支）</button>';
    }
    $('lib-list').innerHTML = html;
    bindStickItems($('lib-list'));
    var more = $('lib-more');
    if (more) more.addEventListener('click', function () {
      var from = lib.shown;
      lib.shown += 40;
      $('stick-list').insertAdjacentHTML('beforeend', list.slice(from, lib.shown).map(stickItemHTML).join(''));
      bindStickItems($('stick-list'));
      if (lib.shown >= list.length) more.remove();
      else more.textContent = '顯示更多（已顯示 ' + lib.shown + '／' + list.length + ' 支）';
    });
  }
  $('btn-detail-back').addEventListener('click', function () {
    if (detailBack === 'records') { renderRecords(); show('records'); }
    else {
      renderLibrary(); /* 保留搜尋／篩選狀態 */
      show('library');
      window.scrollTo(0, lib.scroll || 0);
    }
  });


  /* ---------- 附近廟宇與神明介紹 ----------
     神明分類依台灣前八大信仰：以內政部寺廟登記開放資料（2026-12-08 下載，12,433 間）
     主祀神明廟數為信仰人口的代理指標（無逐神明信徒普查）：王爺 1,563、土地公 1,411、
     釋迦牟尼佛 1,086、媽祖 1,041、觀世音菩薩 1,039、玄天上帝 776、關聖帝君 533、保生大帝 271。
     其餘神明歸「其他」。定位僅本機計算。 */
  var TEMPLE_CATS = [
    { key: '', label: '全部' },
    { key: 'wangye', label: '王爺' },
    { key: 'tudigong', label: '土地公' },
    { key: 'buddha', label: '釋迦牟尼佛' },
    { key: 'mazu', label: '媽祖' },
    { key: 'guanyin', label: '觀音' },
    { key: 'xuantian', label: '玄天上帝' },
    { key: 'guandi', label: '關聖帝君' },
    { key: 'baosheng', label: '保生大帝' },
    { key: 'other', label: '其他' }
  ];
  var DEITIES = [
    { key: 'wangye', name: '王爺（千歲）', rank: '第 1 大・登記廟數 1,563 間', draw: '',
      story: '王爺是代天巡狩的神明總稱，相傳玉皇大帝派祂們下凡巡察人間、驅除瘟疫。早期移民渡海時，王船漂到台灣西南沿海被迎回供奉，王爺信仰因此在南部最興盛。姓氏眾多，如五府千歲（李、池、吳、朱、范）、五年千歲、溫府千歲等。',
      duty: '代天巡狩、驅瘟除疫、保境安民', birthday: '各府不同（如李府四月廿六、池府六月十八、吳府九月十五）',
      pray: '平安、消災解厄、地方安寧', offering: '三牲、水果、壽桃、清茶；迎王祭典期間依廟方習俗',
      temples: '南鯤鯓代天府、麻豆代天府、東港東隆宮、馬鳴山鎮安宮' },
    { key: 'tudigong', name: '土地公（福德正神）', rank: '第 2 大・登記廟數 1,411 間', draw: '',
      story: '土地公是管一小塊土地的守護神，層次最低卻最親近百姓，田頭田尾、街頭巷尾都有祂的小祠。商家初二、十六做牙拜土地公，也把祂當財神拜。',
      duty: '守護鄉里與土地、招財、保平安', birthday: '農曆二月初二（頭牙）、八月十五（中秋福德正神千秋）',
      pray: '求財、事業、生意興隆、搬家入厝平安', offering: '麻糬、花生、甜品、米酒、水果（喜歡甜食）',
      temples: '竹山紫南宮、中和烘爐地南山福德宮、車城福安宮、宜蘭四結福德廟' },
    { key: 'buddha', name: '釋迦牟尼佛', rank: '第 3 大・登記廟數 1,086 間', draw: '',
      story: '佛教創始人，古印度迦毗羅衛國太子悉達多，出家修行後在菩提樹下悟道成佛。台灣佛教寺院多主祀釋迦牟尼佛，四大道場佛光山、法鼓山、中台山、慈濟影響深遠。',
      duty: '教化眾生、離苦得樂', birthday: '農曆四月初八（佛誕節、浴佛節）',
      pray: '平安健康、心靈平靜、消災延壽', offering: '鮮花、水果、清茶、素食（佛寺不供葷食與酒）',
      temples: '佛光山寺、法鼓山、中台禪寺、臺南開元寺' },
    { key: 'mazu', name: '媽祖（天上聖母）', rank: '第 4 大・登記廟數 1,041 間', draw: 'mazu',
      story: '媽祖原名林默娘，宋代福建莆田人，相傳能預知天氣、救助海難，羽化後被奉為海神。漢人渡海來台靠媽祖保佑，後來職能擴大成全能的母親形象，三月瘋媽祖遶境進香是世界級宗教盛事。',
      duty: '護航海、保平安、消災解厄', birthday: '農曆三月廿三',
      pray: '出入平安、闔家順利、事業、求子', offering: '水果、鮮花、壽桃、清茶、化妝品（粉面媽祖習俗）',
      temples: '北港朝天宮、大甲鎮瀾宮、白沙屯拱天宮、鹿港天后宮' },
    { key: 'guanyin', name: '觀世音菩薩（觀音）', rank: '第 5 大・登記廟數 1,039 間', draw: 'guanyin',
      story: '觀世音菩薩聞聲救苦，是大乘佛教最受歡迎的菩薩，跨越佛道與民間信仰，家家戶戶神明廳常見。台灣許多龍山寺、觀音亭都主祀觀音。',
      duty: '救苦救難、慈悲濟世', birthday: '農曆二月十九（誕辰）、六月十九（得道）、九月十九（出家），稱觀音三誕',
      pray: '平安、消災、求子、健康', offering: '鮮花、水果、清茶、素食（多數觀音廟茹素）',
      temples: '艋舺龍山寺、林口竹林山觀音寺、鹿港龍山寺、清水紫雲巖' },
    { key: 'xuantian', name: '玄天上帝（上帝公）', rank: '第 6 大・登記廟數 776 間', draw: '',
      story: '玄天上帝又稱真武大帝、北極玄天上帝，是北方之神，腳踏龜蛇、手持七星劍。相傳原為淨樂國太子，修道成神。明鄭時期隨軍民來台，是台灣重要信仰，南投松柏嶺受天宮為進香中心。',
      duty: '鎮宅除煞、消災解厄、護國佑民', birthday: '農曆三月初三（聖誕）、九月初九（成道飛昇）',
      pray: '除煞、鎮宅、平安、事業', offering: '三牲、水果、壽桃、清茶',
      temples: '松柏嶺受天宮、下營北極殿、左營元帝廟、臺南北極殿' },
    { key: 'guandi', name: '關聖帝君（關公）', rank: '第 7 大・登記廟數 533 間', draw: 'guandi',
      story: '關聖帝君就是三國名將關羽，以忠義聞名，歷代加封至帝君。商界敬祂守信義當武財神，軍警敬祂忠勇，讀書人敬祂讀春秋，形象跨越儒釋道。',
      duty: '忠義、守信、武財神、驅邪', birthday: '農曆六月廿四（聖誕）；另有正月十三飛昇、五月十三等說法，各廟不同',
      pray: '生意、求財、考試、平安、官司', offering: '五果、清茶、壽麵、壽桃（部分廟宇茹素，如行天宮）',
      temples: '臺北行天宮、臺南祀典武廟、台中南天宮' },
    { key: 'baosheng', name: '保生大帝（大道公）', rank: '第 8 大・登記廟數 271 間', draw: 'baosheng',
      story: '保生大帝本名吳夲，宋代福建名醫，醫術高明、救人無數，羽化後被奉為醫神，俗稱大道公、吳真人。泉州移民把信仰帶來台灣，臺南與台北大龍峒最興盛。',
      duty: '醫藥、健康、消災', birthday: '農曆三月十五',
      pray: '健康、求藥籤、家人平安', offering: '水果、鮮花、壽桃、清茶',
      temples: '大龍峒保安宮、學甲慈濟宮、臺南祀典興濟宮' }
  ];
  var OTHER_DEITIES = [
    ['中壇元帥（三太子）', '哪吒太子，保佑孩童、鎮宅，廟會陣頭常見。'],
    ['瑤池金母（王母娘娘）', '道教女神之首，掌長生與婚姻。'],
    ['三山國王', '廣東客家移民守護神，宜蘭、屏東、彰化較多。'],
    ['清水祖師', '宋代高僧，福建安溪移民信仰，消災祈雨。'],
    ['玉皇大帝（天公）', '天界最高神，農曆正月初九天公生。'],
    ['神農大帝（五穀王）', '農業與醫藥之神，保佑五穀豐登。'],
    ['三官大帝', '天官賜福、地官赦罪、水官解厄。'],
    ['城隍爺', '地方陰陽兩界的司法神，管善惡賞罰。'],
    ['開漳聖王', '唐朝陳元光，漳州移民守護神。'],
    ['地藏王菩薩', '救度地獄眾生，孝親與超度。'],
    ['廣澤尊王', '福建南安少年神，保佑平安。'],
    ['天官武財神', '趙公明，掌財富，商家常拜。']
  ];
  var TEMPLE_TAGS = ['', '求財', '姻緣', '健康', '考試', '平安', '事業', '求子', '消災'];
  var templeState = { cat: '', county: '', query: '', tag: '', pos: null, located: false, shown: 60, list: [] };
  var templesLoading = null;
  /* temples.js 延遲載入：第一次進廟宇分頁才抓，首頁不擋（SW 仍會預快取供離線） */
  function loadTemples() {
    if (window.QIAN_TEMPLES) return Promise.resolve(window.QIAN_TEMPLES);
    if (templesLoading) return templesLoading;
    templesLoading = new Promise(function (resolve, reject) {
      var sc = document.createElement('script');
      sc.src = './temples.js';
      sc.onload = function () { resolve(window.QIAN_TEMPLES || []); };
      sc.onerror = function () { templesLoading = null; reject(new Error('temples load failed')); };
      document.head.appendChild(sc);
    });
    return templesLoading;
  }
  function templeDistanceKm(a, b) {
    var R = 6371, rad = Math.PI / 180;
    var dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  var deitiesRendered = false;
  function renderDeities() {
    var box = $('deity-list');
    if (!box || deitiesRendered) return;
    deitiesRendered = true;
    box.innerHTML = DEITIES.map(function (d) {
      var draw = d.draw && DATA[d.draw]
        ? '<button type="button" class="btn btn-quiet" data-deity-draw="' + d.draw + '">用' + esc(DATA[d.draw].name) + '求籤</button>' : '';
      return '<details class="deity-card"><summary><strong>' + esc(d.name) + '</strong>' +
        '<span class="deity-rank">' + esc(d.rank) + '</span></summary>' +
        '<p>' + esc(d.story) + '</p>' +
        '<p><b>職掌：</b>' + esc(d.duty) + '<br><b>聖誕：</b>' + esc(d.birthday) +
        '<br><b>適合求：</b>' + esc(d.pray) + '<br><b>常見供品：</b>' + esc(d.offering) +
        '<br><b>代表廟宇：</b>' + esc(d.temples) + '</p>' +
        '<div class="record-actions">' +
        '<button type="button" class="btn btn-quiet" data-deity-temples="' + d.key + '">看' + esc(d.name.split('（')[0]) + '的廟宇</button>' +
        draw + '</div></details>';
    }).join('') +
    '<details class="deity-card"><summary><strong>其他神明</strong>' +
    '<span class="deity-rank">不在前八大，廟宇篩選歸「其他」</span></summary>' +
    OTHER_DEITIES.map(function (o) {
      return '<p><b>' + esc(o[0]) + '：</b>' + esc(o[1]) + '</p>';
    }).join('') +
    '<div class="record-actions"><button type="button" class="btn btn-quiet" data-deity-temples="other">看其他神明的廟宇</button></div></details>';
    box.querySelectorAll('[data-deity-temples]').forEach(function (b) {
      b.addEventListener('click', function () {
        templeState.cat = b.getAttribute('data-deity-temples');
        templeState.shown = 60;
        renderTemples();
        var el = $('temple-count');
        if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth' });
      });
    });
    box.querySelectorAll('[data-deity-draw]').forEach(function (b) {
      b.addEventListener('click', function () {
        sel.system = b.getAttribute('data-deity-draw');
        renderHome();
        show('home');
      });
    });
  }
  function templeItemHTML(x) {
    var t = x.t;
    var dist = x.dist == null ? '' :
      '<span class="grade-badge">' + (x.dist < 1 ? Math.round(x.dist * 1000) + ' 公尺' : x.dist.toFixed(1) + ' 公里') + '</span>';
    var drawBtn = (DATA[t.system] && t.cat === t.system)
      ? '<button type="button" class="btn btn-quiet" data-temple-draw="' + t.system + '">用' + esc(DATA[t.system].name) + '求籤</button>'
      : '<span class="hint" style="margin:0">此廟主祀與本站四套籤無直接對應</span>';
    var mapUrl = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(t.name + ' ' + t.address);
    return '<div class="record-item"><div class="record-top">' +
      '<span class="record-title">' + esc(t.name) + '</span>' +
      '<span class="grade-badge">' + esc(t.deity) + '</span>' + dist + '</div>' +
      '<div class="record-date">' + esc(t.county) + '・' + esc(t.address) + '</div>' +
      (t.intro ? '<p class="record-q">' + esc(t.intro) + '</p>' : '') +
      ((t.founded || t.festival) ? '<div class="temple-meta">' +
        (t.founded ? '<span><b>創建</b>' + esc(t.founded) + '</span>' : '') +
        (t.festival ? '<span><b>祭典</b>' + esc(t.festival) + '</span>' : '') + '</div>' : '') +
      ((t.tags && t.tags.length) ? '<div class="temple-tags">' + t.tags.map(function (x) {
        return '<span class="temple-tag">' + esc(x) + '</span>'; }).join('') + '</div>' : '') +
      '<div class="record-actions">' + drawBtn +
      '<a class="btn btn-quiet temple-map" href="' + mapUrl + '" target="_blank" rel="noopener noreferrer">地圖導航</a>' +
      (t.source ? '<a class="btn btn-quiet temple-map" href="' + esc(t.source) + '" target="_blank" rel="noopener noreferrer">資料來源</a>' : '') +
      '</div></div>';
  }
  function bindTempleDraw(scope) {
    scope.querySelectorAll('[data-temple-draw]:not([data-bound])').forEach(function (b) {
      b.setAttribute('data-bound', '1');
      b.addEventListener('click', function () {
        sel.system = b.getAttribute('data-temple-draw');
        renderHome();
        show('home');
      });
    });
  }
  function renderTemples() {
    renderDeities();
    if (!window.QIAN_TEMPLES) {
      $('temple-count').textContent = '廟宇資料載入中…';
      $('temple-list').innerHTML = '<p class="empty-note">載入中…</p>';
      loadTemples().then(function () { renderTemples(); }, function () {
        $('temple-count').textContent = '';
        $('temple-list').innerHTML = '<p class="empty-note">廟宇資料載入失敗，請檢查網路後重新進入此分頁。</p>';
      });
      return;
    }
    var temples = window.QIAN_TEMPLES || [];
    var countySel = $('temple-county');
    if (countySel.options.length <= 1) {
      var counties = [];
      temples.forEach(function (t) { if (counties.indexOf(t.county) === -1) counties.push(t.county); });
      counties.sort();
      counties.forEach(function (c) {
        var o = document.createElement('option'); o.value = c; o.textContent = c;
        countySel.appendChild(o);
      });
    }
    $('temple-systems').innerHTML = TEMPLE_CATS.map(function (x) {
      return '<button type="button" class="chip' + (templeState.cat === x.key ? ' is-selected' : '') +
        '" data-temple-cat="' + x.key + '" role="radio" aria-checked="' + (templeState.cat === x.key) + '">' + x.label + '</button>';
    }).join('');
    $('temple-systems').querySelectorAll('[data-temple-cat]').forEach(function (b) {
      b.addEventListener('click', function () {
        templeState.cat = b.getAttribute('data-temple-cat');
        templeState.shown = 60;
        renderTemples();
      });
    });
    $('temple-tags').innerHTML = TEMPLE_TAGS.map(function (x) {
      return '<button type="button" class="chip chip-tag' + (templeState.tag === x ? ' is-selected' : '') +
        '" data-temple-tag="' + x + '" role="radio" aria-checked="' + (templeState.tag === x) + '">' + (x || '全部所求') + '</button>';
    }).join('');
    $('temple-tags').querySelectorAll('[data-temple-tag]').forEach(function (b) {
      b.addEventListener('click', function () {
        templeState.tag = b.getAttribute('data-temple-tag');
        templeState.shown = 60;
        renderTemples();
      });
    });

    var q = templeState.query.trim();
    var list = temples.filter(function (t) {
      if (templeState.cat && t.cat !== templeState.cat) return false;
      if (templeState.county && t.county !== templeState.county) return false;
      if (templeState.tag && (!t.tags || t.tags.indexOf(templeState.tag) === -1)) return false;
      if (q && (t.name + ' ' + t.deity + ' ' + t.address + ' ' + t.county + ' ' + (t.intro || '') + ' ' + ((t.tags || []).join(' '))).indexOf(q) === -1) return false;
      return true;
    }).map(function (t) {
      return { t: t, dist: templeState.pos ? templeDistanceKm(templeState.pos, t) : null };
    });
    if (templeState.pos) list.sort(function (a, b) { return a.dist - b.dist; });
    else list.sort(function (a, b) {
      return a.t.county.localeCompare(b.t.county, 'zh-Hant') || a.t.name.localeCompare(b.t.name, 'zh-Hant');
    });

    $('temple-count').textContent = '顯示 ' + list.length + '／' + temples.length + ' 間' +
      (templeState.pos ? '，已依距離由近到遠排序' : '，尚未定位（依縣市排序）');
    if (!list.length) {
      $('temple-list').innerHTML = '<p class="empty-note">找不到符合的廟宇，換個縣市或關鍵字試試。</p>';
      return;
    }
    templeState.list = list;
    $('temple-list').innerHTML = list.slice(0, templeState.shown).map(templeItemHTML).join('') +
      (list.length > templeState.shown
        ? '<button type="button" class="btn btn-quiet list-more" id="temple-more">顯示更多（已顯示 ' +
          templeState.shown + '／' + list.length + ' 間）</button>' : '');
    bindTempleDraw($('temple-list'));
    var more = $('temple-more');
    if (more) more.addEventListener('click', function () {
      var from = templeState.shown;
      templeState.shown += 60;
      more.insertAdjacentHTML('beforebegin',
        templeState.list.slice(from, templeState.shown).map(templeItemHTML).join(''));
      bindTempleDraw($('temple-list'));
      if (templeState.shown >= templeState.list.length) more.remove();
      else more.textContent = '顯示更多（已顯示 ' + templeState.shown + '／' + templeState.list.length + ' 間）';
    });
  }
  $('temple-county').addEventListener('change', function (e) {
    templeState.county = e.target.value;
    templeState.shown = 60;
    renderTemples();
  });
  $('temple-search').addEventListener('input', debounce(function (e) {
    templeState.query = e.target.value;
    templeState.shown = 60;
    renderTemples();
  }, 120));
  $('btn-locate').addEventListener('click', function () {
    var note = $('locate-note');
    if (!navigator.geolocation) {
      note.textContent = '這台裝置不支援定位，請改選縣市或搜尋。';
      return;
    }
    note.textContent = '定位中…（只在本機計算距離，不上傳）';
    navigator.geolocation.getCurrentPosition(function (pos) {
      templeState.pos = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      templeState.located = true;
      templeState.shown = 60;
      note.textContent = '已定位，依距離由近到遠排序。位置只存在這一頁的記憶體，關閉即消失。';
      renderTemples();
    }, function () {
      note.textContent = '定位未成功（可能未授權），請改選縣市或搜尋廟名。';
    }, { timeout: 10000, maximumAge: 300000 });
  });

  /* ---------- 禮儀頁筊象圖 ---------- */
  $('cup-guide').innerHTML = [
    ['sheng', '聖筊', '一平一凸——神明同意'],
    ['xiao', '笑筊', '兩面皆平——笑而不答，換個問法'],
    ['yin', '陰筊', '兩面皆凸——不同意，宜改日或改問']
  ].map(function (row) {
    var faces = row[0] === 'sheng' ? ['flat', 'convex'] : cupFaces(row[0], function () { return 0; });
    return '<div class="cup-guide-row">' + cupsHTML(faces).replace(' id="cups"', '') +
      '<strong>' + row[1] + '</strong><span>' + row[2] + '</span></div>';
  }).join('');

  /* ---------- 啟動（籤詩庫／神明介紹／廟宇資料進分頁才渲染載入） ---------- */
  renderHome();
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () { /* 離線快取失敗不影響使用 */ });
    });
  }
}
