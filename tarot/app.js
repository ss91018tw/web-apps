/* 塔羅占卜 — 公開版靜態 App。紀錄存 localStorage，無後端、無個人資料。 */
(function () {
  'use strict';
  var CARDS = window.TAROT.CARDS;
  var byId = {};
  CARDS.forEach(function (c) { byId[c.id] = c; });

  var TOPICS = [
    { key: 'general', label: '綜合' },
    { key: 'love', label: '感情' },
    { key: 'career', label: '事業' },
    { key: 'finance', label: '財務' }
  ];
  var SPREADS = {
    single: { label: '單張', desc: '一張看指引', positions: ['指引'] },
    three: { label: '三張', desc: '過去・現在・未來', positions: ['過去', '現在', '未來'] },
    celtic: {
      label: '凱爾特十字', desc: '十張深度牌陣',
      positions: ['現況', '挑戰', '根源・潛意識', '近期過去', '意識目標・最佳結果',
        '近期未來', '自我認知', '外在環境', '希望與恐懼', '最終結果']
    }
  };
  var LS_KEY = 'tarot-public-records-v1';

  var state = { topic: 'general', spread: 'three', deck: [], drawn: [], revealed: false, saved: false };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }
  function topicLabel(k) { var t = TOPICS.filter(function (x) { return x.key === k; })[0]; return t ? t.label : '綜合'; }
  function topicHint(card, topic) {
    if (topic === 'love') return card.love;
    if (topic === 'career') return card.career;
    if (topic === 'finance') return card.finance;
    return '綜合：' + card.keywords + '——把這張牌放回你的問題裡，看看它點名了哪個面向。';
  }

  /* ---------- 牌面 SVG 線條藝術（原創符號風格） ---------- */
  var ART_BG =
    '<path class="a-thin a-gold" d="M14 104 V44 Q14 12 50 8 Q86 12 86 44 V104"/>' +
    '<path class="a-thin" d="M20 104 V46 Q20 18 50 14 Q80 18 80 46 V104" opacity=".45"/>' +
    '<circle class="a-dot" cx="26" cy="30" r="1.6"/><circle class="a-dot" cx="74" cy="26" r="1.6"/>' +
    '<circle class="a-dot" cx="68" cy="40" r="1.2"/><circle class="a-dot" cx="31" cy="48" r="1.2"/>' +
    '<path class="a-thin a-gold" d="M14 104 H86"/>';
  function sunSVG(cx, cy, r) {
    var rays = '';
    for (var i = 0; i < 8; i++) {
      var a = i * Math.PI / 4, x1 = cx + Math.cos(a) * (r + 2), y1 = cy + Math.sin(a) * (r + 2);
      var x2 = cx + Math.cos(a) * (r + 7), y2 = cy + Math.sin(a) * (r + 7);
      rays += '<path class="a-line a-gold" d="M' + x1.toFixed(1) + ' ' + y1.toFixed(1) + ' L' + x2.toFixed(1) + ' ' + y2.toFixed(1) + '"/>';
    }
    return rays + '<circle class="a-fill" cx="' + cx + '" cy="' + cy + '" r="' + r + '"/>';
  }
  function starSVG(cx, cy, r) {
    var pts = '';
    for (var i = 0; i < 16; i++) {
      var a = i * Math.PI / 8 - Math.PI / 2, rad = i % 2 ? r * 0.42 : r;
      pts += (cx + Math.cos(a) * rad).toFixed(1) + ',' + (cy + Math.sin(a) * rad).toFixed(1) + ' ';
    }
    return '<polygon class="a-fill" points="' + pts + '"/>';
  }
  function moonSVG(cx, cy, r) {
    return '<path class="a-fill" d="M' + (cx + r * 0.75) + ' ' + (cy - r) + ' A' + r + ' ' + r + ' 0 1 0 ' +
      (cx + r * 0.75) + ' ' + (cy + r) + ' A' + (r * 0.78) + ' ' + (r * 0.92) + ' 0 1 1 ' + (cx + r * 0.75) + ' ' + (cy - r) + ' Z"/>';
  }
  function figureSVG(x, y, s) { /* 簡化人物：頭＋長袍 */
    return '<g transform="translate(' + x + ' ' + y + ') scale(' + s + ')">' +
      '<circle class="a-fill" cx="0" cy="-16" r="6"/>' +
      '<path class="a-fillp" d="M-9 22 L-4 -9 Q0 -12 4 -9 L9 22 Q0 26 -9 22 Z"/></g>';
  }
  var MAJOR_ART = [
    /* 0 愚者 */ sunSVG(70, 30, 9) + '<path class="a-line" d="M18 104 L44 62 L58 74 L84 104"/><path class="a-thin a-gold" d="M30 96 Q46 78 58 82" stroke-dasharray="3 4"/>' + figureSVG(47, 52, 0.85) + '<path class="a-line a-gold" d="M52 40 L64 30"/><circle class="a-fill" cx="66" cy="28" r="4"/>' + starSVG(28, 34, 6),
    /* I 魔術師 */ '<path class="a-line a-gold" d="M32 34 Q32 22 44 28 Q56 34 68 28 Q80 22 80 34 Q80 46 68 40 Q56 34 44 40 Q32 46 32 34 Z" transform="translate(-6 0)"/>' + figureSVG(50, 62, 1) + '<path class="a-line" d="M56 48 L70 30"/><circle class="a-fill" cx="71" cy="28" r="3.5"/><path class="a-line a-gold" d="M24 96 H76"/><path class="a-thin" d="M30 96 v8 M70 96 v8"/>',
    /* II 女祭司 */ '<path class="a-line" d="M28 24 V100 M72 24 V100"/><path class="a-thin a-gold" d="M22 24 H34 M66 24 H78 M22 100 H34 M66 100 H78"/>' + moonSVG(50, 38, 12) + '<path class="a-thin" d="M38 58 Q50 66 62 58 L62 84 Q50 76 38 84 Z"/><path class="a-thin a-gold" d="M44 68 H56 M44 74 H56"/>' + starSVG(50, 94, 5),
    /* III 皇后 */ '<path class="a-line a-gold" d="M34 34 L40 22 L50 32 L60 22 L66 34 L64 42 H36 Z"/><circle class="a-line" cx="50" cy="62" r="13"/><path class="a-line" d="M50 75 V94 M41 85 H59"/><path class="a-thin" d="M28 100 Q26 76 32 62 M72 100 Q74 76 68 62"/><path class="a-thin a-gold" d="M32 70 l-6 -4 M32 80 l-7 -3 M68 70 l6 -4 M68 80 l7 -3"/>' + starSVG(50, 50, 4),
    /* IV 皇帝 */ '<path class="a-line" d="M32 100 V44 Q32 30 50 30 Q68 30 68 44 V100"/><path class="a-thin a-gold" d="M38 100 V50 Q38 38 50 38 Q62 38 62 50 V100"/><path class="a-line a-gold" d="M38 44 Q28 36 32 26 Q40 32 44 40 M62 44 Q72 36 68 26 Q60 32 56 40"/><circle class="a-fill" cx="50" cy="62" r="9"/><path class="a-line" d="M50 53 V44 M45 48 H55"/><path class="a-thin" d="M24 104 L36 92 L46 100 L58 90 L76 104"/>',
    /* V 教皇 */ '<path class="a-line a-gold" d="M38 40 L44 26 L50 36 L56 26 L62 40 L60 47 H40 Z"/><path class="a-thin" d="M42 54 H58 M45 61 H55"/>' + figureSVG(50, 80, 0.9) + '<path class="a-line a-gold" d="M34 84 L46 96 M66 84 L54 96"/><circle class="a-thin a-gold" cx="32" cy="82" r="4"/><circle class="a-thin a-gold" cx="68" cy="82" r="4"/><path class="a-thin" d="M24 100 V56 M76 100 V56"/>',
    /* VI 戀人 */ sunSVG(50, 30, 10) + '<path class="a-fill" d="M50 84 Q28 66 34 52 Q40 42 50 52 Q60 42 66 52 Q72 66 50 84 Z"/>' + figureSVG(30, 88, 0.7) + figureSVG(70, 88, 0.7) + '<path class="a-thin" d="M24 62 Q20 48 28 40 M76 62 Q80 48 72 40"/>',
    /* VII 戰車 */ '<path class="a-line a-gold" d="M26 40 Q50 22 74 40"/><circle class="a-dot" cx="36" cy="34" r="1.8"/><circle class="a-dot" cx="50" cy="29" r="1.8"/><circle class="a-dot" cx="64" cy="34" r="1.8"/>' + figureSVG(50, 56, 0.85) + '<path class="a-fillp" d="M30 74 H70 L66 92 H34 Z"/><circle class="a-line a-gold" cx="36" cy="98" r="6"/><circle class="a-line a-gold" cx="64" cy="98" r="6"/><path class="a-thin" d="M36 92 V104 M30 98 H42 M64 92 V104 M58 98 H70"/>',
    /* VIII 力量 */ '<path class="a-line a-gold" d="M38 28 Q38 18 47 23 Q56 28 62 23 Q70 18 70 28 Q70 38 62 33 Q56 28 47 33 Q38 38 38 28 Z" transform="translate(-4 0)"/><circle class="a-fill" cx="50" cy="66" r="17"/><path class="a-line a-gold" d="M50 42 V48 M50 84 V90 M26 66 H32 M68 66 H74 M33 49 L37 53 M67 49 L63 53 M33 83 L37 79 M67 83 L63 79"/><circle class="a-dot" cx="44" cy="63" r="1.8"/><circle class="a-dot" cx="56" cy="63" r="1.8"/><path class="a-thin" d="M44 74 Q50 78 56 74 M50 68 V72"/><path class="a-thin" d="M30 98 Q50 90 70 98"/>',
    /* IX 隱者 */ '<path class="a-thin" d="M18 104 L40 66 L56 84 L68 70 L84 104"/>' + figureSVG(44, 66, 0.95) + '<path class="a-line" d="M38 54 L30 96"/><path class="a-line a-gold" d="M54 50 H68 L65 68 H57 Z"/><path class="a-thin a-gold" d="M61 42 V50 M54 50 Q61 44 68 50"/>' + starSVG(61, 59, 5),
    /* X 命運之輪 */ '<circle class="a-line a-gold" cx="50" cy="62" r="30"/><circle class="a-thin" cx="50" cy="62" r="21"/><circle class="a-fill" cx="50" cy="62" r="6"/><path class="a-thin" d="M50 32 V92 M20 62 H80 M29 41 L71 83 M71 41 L29 83"/>' + starSVG(24, 28, 5) + starSVG(76, 28, 5) + starSVG(24, 98, 5) + starSVG(76, 98, 5),
    /* XI 正義 */ '<path class="a-line" d="M50 30 V92 M34 100 H66"/><path class="a-line a-gold" d="M26 40 H74"/><path class="a-thin" d="M26 40 L18 58 M26 40 L34 58 M74 40 L66 58 M74 40 L82 58"/><path class="a-fill" d="M14 58 Q26 68 38 58 L34 66 Q26 70 18 66 Z"/><path class="a-fill" d="M62 58 Q74 68 86 58 L82 66 Q74 70 66 66 Z"/><path class="a-line" d="M50 30 L46 20 H54 Z"/><circle class="a-fill" cx="50" cy="40" r="3.5"/>',
    /* XII 吊人 */ '<path class="a-line" d="M24 26 H76 M28 26 V104 M72 26 V104"/><path class="a-line a-gold" d="M50 26 V44"/><path class="a-line" d="M50 44 L42 60 M50 44 L62 52 L56 66"/><circle class="a-fill" cx="46" cy="74" r="7"/><circle class="a-thin a-gold" cx="46" cy="74" r="12"/><path class="a-thin" d="M42 62 L30 76 M50 64 L62 78"/>',
    /* XIII 死神 */ sunSVG(50, 84, 13) + '<path class="a-thin" d="M16 98 H84"/><path class="a-line" d="M64 26 L44 88"/><path class="a-line a-gold" d="M64 26 Q46 22 36 36 Q52 38 64 32"/><circle class="a-fill" cx="34" cy="66" r="5"/><path class="a-thin" d="M34 71 V86 M34 76 L26 82 M34 76 L42 82"/>' + starSVG(76, 40, 5),
    /* XIV 節制 */ '<path class="a-line a-gold" d="M50 24 L62 44 H38 Z"/><path class="a-line" d="M30 58 Q30 72 42 72 Q54 72 54 58 Z M46 82 Q46 96 58 96 Q70 96 70 82 Z"/><path class="a-thin" d="M42 72 Q50 78 58 82" stroke-dasharray="2.5 3.5"/><path class="a-thin a-gold" d="M28 104 Q38 98 48 104 Q58 110 68 104 Q76 99 82 103"/><path class="a-thin" d="M74 88 Q72 74 78 64 M78 64 q-6 -2 -7 -8 M78 64 q6 -3 6 -9"/>',
    /* XV 惡魔 */ '<path class="a-line" d="M36 44 Q26 30 32 20 Q42 28 44 40 M64 44 Q74 30 68 20 Q58 28 56 40"/><circle class="a-fillp" cx="50" cy="54" r="14"/><polygon class="a-thin a-gold" points="50,44 53,51 60,51 54.5,55.5 56.5,62 50,57.5 43.5,62 45.5,55.5 40,51 47,51"/><path class="a-thin" d="M38 78 Q50 88 62 78 M36 88 Q50 98 64 88"/><path class="a-line a-gold" d="M50 88 V100"/><path class="a-fill" d="M50 78 Q44 86 50 92 Q56 86 50 78 Z"/>',
    /* XVI 高塔 */ '<path class="a-line" d="M38 104 V44 L44 34 H56 L62 44 V104"/><path class="a-thin a-gold" d="M38 58 H62 M38 76 H62 M46 104 V88 Q50 84 54 88 V104"/><path class="a-fill" d="M58 14 L44 40 H54 L42 62 L68 32 H57 L68 14 Z"/><path class="a-line a-gold" d="M34 36 L28 26 L38 28 L36 18 L44 26"/><circle class="a-dot" cx="30" cy="58" r="2"/><circle class="a-dot" cx="70" cy="52" r="2"/><circle class="a-dot" cx="72" cy="72" r="1.6"/>',
    /* XVII 星星 */ starSVG(50, 42, 20) + starSVG(26, 30, 6) + starSVG(74, 30, 6) + starSVG(30, 62, 5) + starSVG(70, 62, 5) + '<path class="a-thin a-gold" d="M20 88 Q30 82 40 88 Q50 94 60 88 Q70 82 80 88 M24 98 Q34 92 44 98 Q54 104 64 98 Q72 93 78 97"/><path class="a-thin" d="M44 72 Q50 80 56 72" stroke-dasharray="2.5 3.5"/>',
    /* XVIII 月亮 */ moonSVG(50, 42, 18) + starSVG(68, 30, 5) + '<path class="a-line" d="M24 104 V62 L30 54 L36 62 V104 M64 104 V62 L70 54 L76 62 V104"/><path class="a-thin a-gold" d="M42 104 Q48 88 50 76 Q52 88 58 104"/><circle class="a-dot" cx="40" cy="66" r="1.6"/><circle class="a-dot" cx="60" cy="66" r="1.6"/><circle class="a-dot" cx="50" cy="60" r="1.6"/>',
    /* XIX 太陽 */ sunSVG(50, 48, 19) + '<circle class="a-dot" cx="44" cy="45" r="1.8"/><circle class="a-dot" cx="56" cy="45" r="1.8"/><path class="a-thin" d="M43 54 Q50 59 57 54"/><path class="a-thin a-gold" d="M20 84 H80 M26 84 V98 M40 84 V98 M54 84 V98 M68 84 V98"/>' + starSVG(30, 102, 5) + starSVG(50, 102, 5) + starSVG(70, 102, 5),
    /* XX 審判 */ '<path class="a-thin a-gold" d="M50 18 V34 M34 26 L42 38 M66 26 L58 38"/><path class="a-line a-gold" d="M28 52 L62 40 L62 58 L28 62 Z"/><path class="a-fill" d="M62 40 L78 32 V66 L62 58 Z"/><path class="a-thin" d="M70 42 V56 M64 49 H76"/><path class="a-thin" d="M30 96 Q36 82 42 96 M44 100 Q50 84 56 100 M58 96 Q64 82 70 96"/>',
    /* XXI 世界 */ '<ellipse class="a-line a-gold" cx="50" cy="62" rx="27" ry="38"/><ellipse class="a-thin" cx="50" cy="62" rx="21" ry="32"/><circle class="a-dot" cx="50" cy="24" r="2.2"/><circle class="a-dot" cx="50" cy="100" r="2.2"/><circle class="a-dot" cx="23" cy="62" r="2.2"/><circle class="a-dot" cx="77" cy="62" r="2.2"/>' + figureSVG(50, 64, 1) + '<path class="a-line" d="M44 52 L34 40 M56 52 L66 40"/>' + starSVG(26, 26, 5) + starSVG(74, 26, 5) + starSVG(26, 98, 5) + starSVG(74, 98, 5)
  ];
  function suitGlyph(suit, x, y, s) {
    var inner = '';
    if (suit === 'wands') {
      /* 木杖：粗細漸變的杖身＋金色杖頭＋綠葉，不是梅花 */
      inner = '<path class="a-wood" d="M-2.6 -12 L2.6 -12 L1.6 16 L-1.6 16 Z"/>' +
        '<circle class="a-fill" cx="0" cy="-14.5" r="4"/>' +
        '<path class="a-leaf" d="M-2 -6 Q-11 -8 -12 -16 Q-4 -15 -2 -9 Z"/>' +
        '<path class="a-leaf" d="M2 1 Q11 -1 12 -9 Q4 -8 2 -2 Z"/>' +
        '<path class="a-leaf" d="M-2 8 Q-10 6 -11 -1 Q-4 0 -2 5 Z"/>' +
        '<path class="a-thin a-gold" d="M-2.4 -9 H2.4 M-2 12 H2"/>';
    } else if (suit === 'cups') {
      /* 聖杯：寬口杯身＋杯腳底座 */
      inner = '<path class="a-cup" d="M-11 -14 H11 Q11 0 0 2 Q-11 0 -11 -14 Z"/>' +
        '<ellipse class="a-fill" cx="0" cy="-14" rx="11" ry="3"/>' +
        '<path class="a-line a-gold" d="M0 2 V10 M-8 16 H8 M0 10 L-6 16 M0 10 L6 16"/>' +
        '<path class="a-thin" d="M-7 -8 Q0 -5 7 -8"/>' + starSVG(0, -6, 3.4);
    } else if (suit === 'swords') {
      /* 寶劍：劍尖＋劍身中線＋護手＋劍柄 */
      inner = '<path class="a-blade" d="M0 -18 L4 -8 V6 H-4 V-8 Z"/>' +
        '<path class="a-thin" d="M0 -14 V6"/>' +
        '<path class="a-line a-gold" d="M-10 9 H10"/>' +
        '<circle class="a-fill" cx="-10" cy="9" r="2.2"/><circle class="a-fill" cx="10" cy="9" r="2.2"/>' +
        '<path class="a-wood" d="M-2.2 9 H2.2 V15 H-2.2 Z"/><circle class="a-fill" cx="0" cy="16.5" r="2.8"/>';
    } else {
      /* 錢幣：金色圓幣＋內圈＋五芒星 */
      inner = '<circle class="a-coin" cx="0" cy="0" r="14"/>' +
        '<circle class="a-thin a-gold" cx="0" cy="0" r="10.5"/>' +
        '<polygon class="a-fill" points="0,-8 2.4,-2.6 8,-2.6 3.6,1 5.2,6.6 0,3.4 -5.2,6.6 -3.6,1 -8,-2.6 -2.4,-2.6"/>';
    }
    return '<g transform="translate(' + x + ' ' + y + ') scale(' + s + ')">' + inner + '</g>';
  }
  var PIP_LAYOUT = {
    2: [[50, 36], [50, 82]],
    3: [[50, 30], [34, 66], [66, 66]],
    4: [[34, 34], [66, 34], [34, 84], [66, 84]],
    5: [[32, 30], [68, 30], [50, 58], [32, 86], [68, 86]],
    6: [[34, 28], [66, 28], [34, 58], [66, 58], [34, 88], [66, 88]],
    7: [[32, 26], [68, 26], [50, 44], [32, 62], [68, 62], [32, 90], [68, 90]],
    8: [[32, 24], [68, 24], [32, 48], [68, 48], [32, 72], [68, 72], [32, 94], [68, 94]],
    9: [[30, 24], [70, 24], [30, 46], [70, 46], [50, 59], [30, 72], [70, 72], [30, 94], [70, 94]],
    10: [[30, 22], [70, 22], [30, 42], [70, 42], [50, 53], [30, 64], [70, 64], [50, 75], [30, 94], [70, 94]]
  };
  function minorArt(card) {
    var n = parseInt(card.roman, 10);
    if (card.roman === 'A') {
      return sunSVG(50, 58, 24).replace('class="a-fill"', 'class="a-thin a-gold" fill="none"') +
        suitGlyph(card.suit, 50, 58, 1.7) + starSVG(28, 26, 5) + starSVG(72, 26, 5);
    }
    if (!isNaN(n) && PIP_LAYOUT[n]) {
      var scale = n <= 4 ? 1.12 : (n <= 6 ? 0.98 : 0.82);
      return PIP_LAYOUT[n].map(function (p) { return suitGlyph(card.suit, p[0], p[1], scale); }).join('');
    }
    /* 宮廷牌：侍者／騎士／皇后／國王 */
    var head = '';
    if (card.roman === '侍') {
      head = '<path class="a-line a-gold" d="M36 36 Q50 22 64 36 L60 42 H40 Z"/><circle class="a-dot" cx="64" cy="34" r="2.6"/>';
    } else if (card.roman === '騎') {
      head = '<path class="a-line" d="M38 44 Q38 24 52 22 Q64 24 63 40 L58 46 H42 Z"/><path class="a-thin a-gold" d="M52 22 Q64 12 74 16 Q64 22 60 30"/><path class="a-thin" d="M44 36 H58"/>';
    } else if (card.roman === '后') {
      head = '<path class="a-line a-gold" d="M34 40 L40 24 L50 36 L60 24 L66 40 L63 47 H37 Z"/><circle class="a-fill" cx="50" cy="30" r="2.6"/>';
    } else {
      head = '<path class="a-line a-gold" d="M33 42 L37 22 L46 34 L50 20 L54 34 L63 22 L67 42 L64 49 H36 Z"/><path class="a-thin" d="M42 56 Q50 66 58 56 L56 70 Q50 74 44 70 Z"/>';
    }
    return head + '<path class="a-fillp" d="M32 104 L40 62 Q50 56 60 62 L68 104 Q50 110 32 104 Z"/>' +
      suitGlyph(card.suit, 50, 84, 1.05) + starSVG(28, 30, 4.5) + starSVG(72, 30, 4.5);
  }
  function cardArtSVG(card) {
    var body = card.arcana === 'major' ? MAJOR_ART[card.id] : minorArt(card);
    return '<svg viewBox="0 0 100 110" role="img" aria-label="' + esc(card.name) + '" focusable="false">' +
      ART_BG + body + '</svg>';
  }
  function cardBackSVG() {
    return '<svg viewBox="0 0 100 140" aria-hidden="true" focusable="false">' +
      '<rect x="6" y="6" width="88" height="128" rx="8" class="b-frame"/>' +
      '<rect x="12" y="12" width="76" height="116" rx="6" class="b-frame2"/>' +
      '<circle cx="50" cy="66" r="27" class="b-ring"/><circle cx="50" cy="66" r="21" class="b-ring2"/>' +
      moonSVG(46, 66, 14).replace(/a-fill/g, 'b-fill') +
      starSVG(63, 52, 7).replace(/a-fill/g, 'b-fill') +
      starSVG(26, 26, 5).replace(/a-fill/g, 'b-fill') + starSVG(74, 26, 5).replace(/a-fill/g, 'b-fill') +
      starSVG(26, 108, 5).replace(/a-fill/g, 'b-fill') + starSVG(74, 108, 5).replace(/a-fill/g, 'b-fill') +
      '<path class="b-line" d="M30 96 Q40 90 50 96 Q60 102 70 96"/></svg>';
  }

  var TOP_LABEL = { '侍': '侍者', '騎': '騎士', '后': '皇后', '王': '國王', 'A': '王牌' };
  function cardHTML(card, reversed, flipped, opts) {
    var showBadge = !opts || opts.badge !== false;
    var topLabel = TOP_LABEL[card.roman] || card.roman;
    var frame =
      '<div class="card-frame' + (showBadge ? '' : ' no-badge') + '">' +
        '<div class="roman">' + esc(topLabel) + '</div>' +
        '<div class="art">' + cardArtSVG(card) + '</div>' +
        '<div class="nameplate"><div class="cname">' + esc(card.name) + '</div>' +
        '<div class="cen">' + esc(card.en) + '</div></div>' +
      '</div>';
    var front = (reversed ? '<div class="rot">' + frame + '</div>' : frame) +
      (showBadge ? '<span class="pos-tag ' + (reversed ? 'rev' : 'up') + '">' + (reversed ? '逆位' : '正位') + '</span>' : '');
    return '<div class="tcard' + (flipped ? ' flipped' : '') + (showBadge ? '' : ' lib-card') + '" data-card-id="' + card.id + '">' +
      '<div class="tcard-inner"><div class="face back">' + cardBackSVG() + '</div>' +
      '<div class="face front">' + front + '</div></div></div>';
  }

  /* ---------- 每日指引（台北日期固定） ---------- */
  function taipeiDateKey(d) {
    var parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(d || new Date());
    return parts; // YYYY-MM-DD
  }
  function hashStr(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function renderDaily() {
    var key = taipeiDateKey();
    var h = hashStr('tarot-daily-' + key);
    var card = CARDS[h % CARDS.length];
    var reversed = ((h >> 8) % 4) === 0; // 約 1/4 逆位，同日固定
    $('dailyPanel').innerHTML =
      cardHTML(card, reversed, true) +
      '<div class="txt"><h2>每日指引</h2><div class="date">' + esc(key) + '（台北時間）・同日不變</div>' +
      '<div class="name">' + esc(card.name) + (reversed ? '・逆位' : '・正位') + '</div>' +
      '<p>' + esc(reversed ? card.reversed : card.upright) + '</p>' +
      '<p class="hint">' + esc(elementLine(card)) + '・關鍵字：' + esc(card.keywords) + '</p>' +
      '<p class="hint">陰影提醒：' + esc(reversed ? card.upright : card.reversed) + '</p>' +
      '<p class="hint">鏡面自問：' + esc(card.jung) + '</p></div>';
  }

  /* ---------- 底部導覽列（平行分區切換；抽牌流程不經此列） ---------- */
  document.querySelectorAll('.tab').forEach(function (tab) {
    tab.addEventListener('click', function () { showView(tab.dataset.view); });
  });
  function showView(name) {
    document.querySelectorAll('.tab').forEach(function (t) {
      var on = t.dataset.view === name;
      t.classList.toggle('active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    document.querySelectorAll('.view').forEach(function (v) { v.classList.toggle('active', v.id === 'view-' + name); });
    if (name === 'records') renderRecords();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ---------- 設定區 ---------- */
  function renderSetup() {
    $('topicChips').innerHTML = TOPICS.map(function (t) {
      return '<button class="chip' + (state.topic === t.key ? ' active' : '') + '" data-topic="' + t.key + '">' + t.label + '</button>';
    }).join('');
    $('topicChips').querySelectorAll('.chip').forEach(function (b) {
      b.addEventListener('click', function () { state.topic = b.dataset.topic; renderSetup(); });
    });
    $('spreadGrid').innerHTML = Object.keys(SPREADS).map(function (k) {
      var s = SPREADS[k];
      return '<button class="spread' + (state.spread === k ? ' active' : '') + '" data-spread="' + k + '"><b>' +
        s.label + '</b><span>' + s.desc + '</span></button>';
    }).join('');
    $('spreadGrid').querySelectorAll('.spread').forEach(function (b) {
      b.addEventListener('click', function () { state.spread = b.dataset.spread; renderSetup(); });
    });
  }

  /* ---------- 洗牌與抽牌 ---------- */
  function shuffledDeck() {
    var deck = CARDS.map(function (c) { return { id: c.id, reversed: Math.random() < 0.3 }; });
    for (var i = deck.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = deck[i]; deck[i] = deck[j]; deck[j] = t;
    }
    return deck;
  }
  $('shuffleBtn').addEventListener('click', function () {
    state.deck = shuffledDeck();
    state.drawn = []; state.revealed = false; state.saved = false;
    $('setupPanel').classList.add('hidden');
    $('resultPanel').classList.add('hidden');
    $('drawPanel').classList.remove('hidden');
    $('revealBtn').classList.add('hidden');
    $('deckRow').classList.add('hidden');
    $('drawActions').classList.add('hidden');
    $('board').innerHTML = '';
    $('drawTitle').textContent = '洗牌中…';
    $('drawHint').textContent = '';
    $('shuffleStage').classList.remove('hidden');
    $('drawPanel').scrollIntoView({ behavior: 'smooth' });
    setTimeout(function () {
      $('shuffleStage').classList.add('hidden');
      startDraw();
    }, 1600);
  });

  function startDraw() {
    var need = SPREADS[state.spread].positions.length;
    $('drawTitle').textContent = '抽牌 — ' + SPREADS[state.spread].label + '牌陣';
    updateDrawHint();
    var row = $('deckRow');
    row.innerHTML = state.deck.slice(0, 24).map(function (d, i) {
      return '<div class="tcard deck-pick" data-idx="' + i + '"><div class="tcard-inner"><div class="face back">' + cardBackSVG() + '</div><div class="face front"></div></div></div>';
    }).join('');
    row.classList.remove('hidden');
    $('drawActions').classList.remove('hidden');
    row.querySelectorAll('.deck-pick').forEach(function (el) {
      el.addEventListener('click', function () {
        if (state.drawn.length >= need || el.classList.contains('picked')) return;
        el.classList.add('picked');
        pickCard(parseInt(el.dataset.idx, 10));
      });
    });
    renderBoard();
  }
  function updateDrawHint() {
    var need = SPREADS[state.spread].positions.length;
    $('drawHint').textContent = state.drawn.length >= need
      ? '抽齊了。準備好就逐張翻牌。'
      : '點一張牌背抽牌（已抽 ' + state.drawn.length + ' / ' + need + '），或按「一次抽齊」。';
  }
  function pickCard(deckIdx) {
    state.drawn.push(state.deck[deckIdx]);
    updateDrawHint();
    renderBoard();
    if (state.drawn.length >= SPREADS[state.spread].positions.length) {
      $('deckRow').classList.add('hidden');
      $('drawActions').classList.add('hidden');
      $('revealBtn').classList.remove('hidden');
    }
  }
  $('autoDrawBtn').addEventListener('click', function () {
    var need = SPREADS[state.spread].positions.length;
    var used = state.drawn.map(function (d) { return d.id; });
    var i = 0;
    while (state.drawn.length < need && i < state.deck.length) {
      if (used.indexOf(state.deck[i].id) === -1) state.drawn.push(state.deck[i]);
      i++;
    }
    updateDrawHint(); renderBoard();
    $('deckRow').classList.add('hidden');
    $('drawActions').classList.add('hidden');
    $('revealBtn').classList.remove('hidden');
  });
  $('cancelDrawBtn').addEventListener('click', resetToSetup);
  function resetToSetup() {
    $('drawPanel').classList.add('hidden');
    $('resultPanel').classList.add('hidden');
    $('setupPanel').classList.remove('hidden');
    $('setupPanel').scrollIntoView({ behavior: 'smooth' });
  }

  function renderBoard() {
    var positions = SPREADS[state.spread].positions;
    var board = $('board');
    board.className = 'board' + (state.spread === 'celtic' ? ' celtic' : '');
    board.innerHTML = positions.map(function (pos, i) {
      var d = state.drawn[i];
      var body = d
        ? cardHTML(byId[d.id], d.reversed, state.revealed)
        : '<div class="empty">✦</div>';
      return '<div class="slot" data-i="' + i + '"><div class="pos">' + (i + 1) + '・' + esc(pos) + '</div>' + body + '</div>';
    }).join('');
    board.querySelectorAll('.slot').forEach(function (slot) {
      slot.addEventListener('click', function () {
        if (!state.revealed) return;
        var i = slot.dataset.i;
        var target = document.querySelector('.reading[data-i="' + i + '"]');
        if (target) {
          document.querySelectorAll('.reading,.slot').forEach(function (el) { el.classList.remove('highlight'); });
          slot.classList.add('highlight'); target.classList.add('highlight');
          target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      });
    });
  }

  /* ---------- 翻牌與解讀 ---------- */
  $('revealBtn').addEventListener('click', function () {
    $('revealBtn').classList.add('hidden');
    state.revealed = true;
    var slots = $('board').querySelectorAll('.tcard');
    slots.forEach(function (el, i) {
      setTimeout(function () { el.classList.add('flipped'); }, i * 450);
    });
    setTimeout(function () { showResult(true); }, slots.length * 450 + 500);
  });

  function summaryHTML(drawn, topic) {
    var n = drawn.length;
    var majors = drawn.filter(function (d) { return byId[d.id].arcana === 'major'; }).length;
    var revs = drawn.filter(function (d) { return d.reversed; }).length;
    var suitCount = {};
    drawn.forEach(function (d) { var s = byId[d.id].suitName; suitCount[s] = (suitCount[s] || 0) + 1; });
    var topSuit = Object.keys(suitCount).sort(function (a, b) { return suitCount[b] - suitCount[a]; })[0];
    var lines = [];
    if (n === 1) {
      lines.push('單張牌是今天的一面小鏡子：' + byId[drawn[0].id].name + (drawn[0].reversed ? '逆位' : '正位') + '點出的主題，值得你帶著走一整天。');
    } else {
      var majorRatio = majors / n;
      if (majorRatio >= 0.5) lines.push('大阿爾克那佔了 ' + majors + ' / ' + n + ' 張——這件事牽動的是人生課題層級的選擇，不是小插曲，值得你認真對待、慢慢決定。');
      else if (majors === 0) lines.push('這次全是小阿爾克那（0 / ' + n + ' 張大牌）——局面多半掌握在日常行動裡，調整做法就能改變走向。');
      else lines.push('大阿爾克那 ' + majors + ' / ' + n + ' 張，課題與日常交織：大方向已定，成敗藏在每天的小選擇裡。');
      if (revs === 0) lines.push('全部正位，能量流動順暢；順風時更要記得把好運存成實力。');
      else if (revs / n >= 0.5) lines.push('逆位佔了 ' + revs + ' / ' + n + ' 張，許多能量卡在內在或時機未到——先疏通、先等待，比硬推更有效。');
      else lines.push('逆位 ' + revs + ' / ' + n + ' 張，整體推進中帶著幾處需要留意的卡點，逐張看它們的位置。');
      if (topSuit && topSuit !== '大阿爾克那' && suitCount[topSuit] >= 2) {
        lines.push('「' + topSuit + '」出現 ' + suitCount[topSuit] + ' 次，是這次牌陣的底色，解讀時特別留意這個領域的訊號。');
      }
    }
    lines.push('以「' + topicLabel(topic) + '」為主題來看，先看每張牌的主題提示，再回到鏡面自問——答案通常在你被觸動的那一句裡。');
    return '<h3>整體小結</h3>' + lines.map(function (l) { return '<p>' + esc(l) + '</p>'; }).join('');
  }

  function readingHTML(drawn, spreadKey, topic) {
    var positions = SPREADS[spreadKey].positions;
    return drawn.map(function (d, i) {
      var card = byId[d.id];
      return '<div class="reading" data-i="' + i + '">' + cardHTML(card, d.reversed, true) +
        '<div class="txt"><h4>' + (i + 1) + '・' + esc(positions[i]) + ' — ' + esc(card.name) +
        (d.reversed ? '（逆位）' : '（正位）') + '</h4>' +
        '<p class="kw">' + esc(card.en) + '・' + esc(card.keywords) + '</p>' +
        '<p>' + esc(d.reversed ? card.reversed : card.upright) + '</p>' +
        '<p class="topic-hint">' + esc(topicHint(card, topic)) + '</p>' +
        '<p class="jung">榮格鏡面自問：' + esc(card.jung) + '</p></div></div>';
    }).join('');
  }


  /* ---------- 詳細解讀（金框面板） ----------
     全部由牌組既有資料（關鍵字／正逆位／主題／榮格自問）＋牌陣結構推導，
     不杜撰逐張牌面圖像；元素依花色、數字階段依牌序。 */
  var SUIT_ELEMENT = { wands: '火（行動・熱情）', cups: '水（情感・直覺）', swords: '風（思考・溝通）', pentacles: '土（現實・資源）' };
  var RANK_STAGE = {
    'A': '新種子，機會剛萌芽', '2': '抉擇與平衡', '3': '初步成果與合作', '4': '穩定與守成',
    '5': '衝突與調整', '6': '和諧與給予', '7': '評估與堅持', '8': '專注與加速',
    '9': '接近完成', '10': '圓滿與負荷', '侍': '學習與訊息', '騎': '行動與追求',
    '后': '滋養與掌握', '王': '領導與成就'
  };
  var POSITION_MEANING = {
    '指引': '此刻最值得留意的一件事', '過去': '事情怎麼走到今天', '現在': '此刻的狀態與課題',
    '未來': '照目前走向發展的趨勢（不是定局）', '現況': '問題的核心狀態', '挑戰': '橫在眼前的阻力或考驗',
    '根源・潛意識': '深層原因與沒說出口的感受', '近期過去': '剛發生的影響', '意識目標・最佳結果': '你意識中想要的最好結果',
    '近期未來': '接下來短期內的走向', '自我認知': '你如何看待自己在這件事裡的位置',
    '外在環境': '他人與環境的影響', '希望與恐懼': '你最希望、也最害怕發生的事', '最終結果': '整體走向的落點'
  };
  function elementLine(card) {
    if (card.arcana === 'major') return '大阿爾克那・' + card.roman + '——人生課題層級';
    return card.suitName + '・' + (SUIT_ELEMENT[card.suit] || '') + '・' + (RANK_STAGE[card.roman] || '');
  }
  function keyCardIndex(drawn, spreadKey) {
    if (drawn.length === 1) return 0;
    if (spreadKey === 'celtic') return 9; // 最終結果
    if (spreadKey === 'three') return 1;  // 現在
    var mi = drawn.findIndex(function (d) { return byId[d.id].arcana === 'major'; });
    return mi >= 0 ? mi : 0;
  }
  function detailHTML(drawn, spreadKey, topic) {
    var positions = SPREADS[spreadKey].positions;
    var n = drawn.length;
    var majors = drawn.filter(function (d) { return byId[d.id].arcana === 'major'; });
    var revs = drawn.filter(function (d) { return d.reversed; });
    var ups = drawn.filter(function (d) { return !d.reversed; });
    var suitCount = {};
    drawn.forEach(function (d) { var c = byId[d.id]; if (c.suit) suitCount[c.suitName] = (suitCount[c.suitName] || 0) + 1; });
    var suitLine = Object.keys(suitCount).map(function (k) { return k + ' ' + suitCount[k] + ' 張'; }).join('、') || '無小阿爾克那';
    var ki = keyCardIndex(drawn, spreadKey);
    var key = byId[drawn[ki].id];
    var keyRev = drawn[ki].reversed;
    var nameOf = function (d) { return byId[d.id].name + (d.reversed ? '逆位' : '正位'); };

    var h = '<div class="detail-panel"><h3>詳細解讀</h3>';
    h += '<h4>主線故事與關鍵牌</h4><p>這次的主線落在「' + esc(positions[ki]) + '」的' + esc(nameOf(drawn[ki])) +
      '（' + esc(key.keywords) + '）：' + esc(keyRev ? key.reversed : key.upright) + '</p>' +
      '<p>' + esc(topicHint(key, topic)) + '</p>';

    h += '<h4>牌面意象・元素與數字</h4><ul>' + drawn.map(function (d, i) {
      var c = byId[d.id];
      return '<li><b>' + (i + 1) + '・' + esc(positions[i]) + ' ' + esc(nameOf(d)) + '</b>：' +
        esc(elementLine(c)) + '；關鍵字「' + esc(c.keywords) + '」。</li>';
    }).join('') + '</ul>';

    h += '<h4>正逆位三層</h4>';
    if (revs.length) {
      h += revs.map(function (d) {
        var c = byId[d.id];
        return '<p><b>' + esc(c.name) + '逆位</b>——受阻層：' + esc(c.reversed) +
          ' 內在層：這股能量可能先在心裡打轉、還沒表現出來；時機層：也可能是太早、太晚或用力過猛，先調整節奏再推進。</p>';
      }).join('');
    } else {
      h += '<p>全部正位：能量順暢、外顯流動，順風時把好運存成實力，別把順遂當理所當然。</p>';
    }
    if (ups.length && revs.length) {
      h += '<p>正位牌（' + ups.map(nameOf).join('、') + '）是目前順流、可借力的部分。</p>';
    }

    h += '<h4>陰影面</h4><p>這組牌的盲點提醒：' + esc(keyRev ? key.upright : key.reversed) + '</p>';

    h += '<h4>位置效應</h4><ul>' + drawn.map(function (d, i) {
      return '<li><b>' + esc(positions[i]) + '</b>（' + esc(POSITION_MEANING[positions[i]] || '') + '）：' +
        esc(nameOf(d)) + '——' + esc(d.reversed ? byId[d.id].reversed : byId[d.id].upright) + '</li>';
    }).join('') + '</ul>';

    h += '<h4>牌與牌關係</h4><p>大阿爾克那 ' + majors.length + ' / ' + n + ' 張' +
      (majors.length >= Math.ceil(n / 2) ? '，課題層級偏重，決定前值得多想一層' : majors.length === 0 ? '，局面多半在日常行動裡可調整' : '，課題與日常交織') +
      '；花色分布：' + esc(suitLine) + '；逆位 ' + revs.length + ' / ' + n + ' 張' +
      (revs.length >= Math.ceil(n / 2) && n > 1 ? '，內在卡點偏多，先疏通再推進' : '') + '。</p>';

    h += '<h4>風險與機會</h4><p>機會：' + (ups.length ? esc(ups.map(nameOf).join('、')) + '所指的方向順流可借力。' : '眼下順流之處不多，機會藏在先把卡點解開之後。') +
      ' 風險：' + (revs.length ? esc(revs.map(nameOf).join('、')) + '提醒的受阻與盲點，硬推容易事倍功半。' : '全正位時最大的風險是鬆懈與過度自信。') + '</p>';

    h += '<h4>分層行動</h4><ul>' +
      '<li><b>今天</b>：把「' + esc(key.keywords.split('、')[0]) + '」寫成一件 30 分鐘內能完成的小事，先動手。</li>' +
      '<li><b>這週</b>：針對「' + esc(positions[ki]) + '」的位置，安排一次具體對話或查證，別只在心裡推演。</li>' +
      '<li><b>這個月</b>：回頭看這次紀錄，檢查走向是否如牌面所示，再決定下一步要加碼還是收手。</li></ul>';

    var mirrors = [key.jung].concat(revs.filter(function (d) { return d.id !== key.id; })
      .slice(0, 2).map(function (d) { return byId[d.id].jung; }));
    h += '<h4>鏡面問題</h4><ul>' + mirrors.map(function (q) { return '<li>' + esc(q) + '</li>'; }).join('') + '</ul>';

    h += '<h4>判讀依據</h4><p class="basis">牌陣：' + esc(SPREADS[spreadKey].label) + '（' + n + ' 張）；主題：' +
      esc(topicLabel(topic)) + '；大阿爾克那 ' + majors.length + ' 張、逆位 ' + revs.length + ' 張；花色：' +
      esc(suitLine) + '；關鍵牌取「' + esc(positions[ki]) + '」位置。以上解讀由牌義資料與牌陣結構推導，是反思鏡面、不是判決。</p>';
    h += '</div>';
    return h;
  }

  function showResult(save) {
    var q = $('question').value.trim();
    $('resultPanel').classList.remove('hidden');
    $('resultMeta').textContent = topicLabel(state.topic) + '・' + SPREADS[state.spread].label + '牌陣' +
      (q ? '・問題：「' + q + '」' : '・（未填問題）');
    $('summary').innerHTML = summaryHTML(state.drawn, state.topic);
    $('detailPanel').innerHTML = detailHTML(state.drawn, state.spread, state.topic);
    $('readingList').innerHTML = readingHTML(state.drawn, state.spread, state.topic);
    if (save && !state.saved) {
      saveRecord({
        ts: Date.now(), date: taipeiDateKey(), topic: state.topic, question: q,
        spread: state.spread,
        cards: state.drawn.map(function (d) { return { id: d.id, reversed: d.reversed }; })
      });
      state.saved = true;
    }
    $('resultPanel').scrollIntoView({ behavior: 'smooth' });
  }
  $('againBtn').addEventListener('click', resetToSetup);
  $('toRecordsBtn').addEventListener('click', function () { showView('records'); });

  /* ---------- 紀錄（localStorage） ---------- */
  function loadRecords() {
    try { return JSON.parse(localStorage.getItem(LS_KEY) || '[]'); } catch (e) { return []; }
  }
  function storeRecords(list) {
    try { localStorage.setItem(LS_KEY, JSON.stringify(list)); } catch (e) { /* 儲存空間不足時忽略 */ }
  }
  function saveRecord(rec) {
    var list = loadRecords();
    rec.id = 'r' + rec.ts + Math.floor(Math.random() * 1e6);
    list.unshift(rec);
    storeRecords(list.slice(0, 200));
  }
  function renderRecords() {
    var list = loadRecords();
    $('clearRecordsBtn').classList.toggle('hidden', list.length === 0);
    if (!list.length) {
      $('recordList').innerHTML = '<p class="empty-msg">還沒有紀錄。完成一次占卜後會自動存在這裡。</p>';
      return;
    }
    $('recordList').innerHTML = list.map(function (r) {
      var names = r.cards.map(function (c) {
        var card = byId[c.id];
        return card ? card.name + (c.reversed ? '逆' : '') : '?';
      }).join('、');
      var when = new Date(r.ts).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false });
      return '<div class="record"><h4>' + esc(topicLabel(r.topic)) + '・' +
        esc((SPREADS[r.spread] || {}).label || r.spread) + '牌陣</h4>' +
        '<p>' + esc(when) + (r.question ? '・「' + esc(r.question) + '」' : '') + '</p>' +
        '<p class="cards-line">' + esc(names) + '</p>' +
        '<div class="ops"><button class="btn primary" data-view-rec="' + esc(r.id) + '">查看解讀</button>' +
        '<button class="btn danger" data-del-rec="' + esc(r.id) + '">刪除</button></div>' +
        '<div class="rec-detail hidden" id="detail-' + esc(r.id) + '"></div></div>';
    }).join('');
    $('recordList').querySelectorAll('[data-del-rec]').forEach(function (b) {
      b.addEventListener('click', function () {
        storeRecords(loadRecords().filter(function (r) { return r.id !== b.dataset.delRec; }));
        renderRecords();
      });
    });
    $('recordList').querySelectorAll('[data-view-rec]').forEach(function (b) {
      b.addEventListener('click', function () {
        var r = loadRecords().filter(function (x) { return x.id === b.dataset.viewRec; })[0];
        var box = $('detail-' + b.dataset.viewRec);
        if (!r || !box) return;
        if (!box.classList.contains('hidden')) { box.classList.add('hidden'); b.textContent = '查看解讀'; return; }
        box.innerHTML = '<div class="summary">' + summaryHTML(r.cards, r.topic) + '</div>' +
          detailHTML(r.cards, r.spread, r.topic) +
          readingHTML(r.cards, r.spread, r.topic);
        box.classList.remove('hidden');
        b.textContent = '收起解讀';
      });
    });
  }
  $('clearRecordsBtn').addEventListener('click', function () {
    if (window.confirm('確定要刪除全部占卜紀錄嗎？')) { storeRecords([]); renderRecords(); }
  });

  /* ---------- 牌庫 ---------- */
  var libFilter = 'all';
  var LIB_FILTERS = [
    { key: 'all', label: '全部' }, { key: 'major', label: '大阿爾克那' },
    { key: 'wands', label: '權杖' }, { key: 'cups', label: '聖杯' },
    { key: 'swords', label: '寶劍' }, { key: 'pentacles', label: '錢幣' }
  ];
  function renderLibrary() {
    $('libFilters').innerHTML = LIB_FILTERS.map(function (f) {
      return '<button class="chip' + (libFilter === f.key ? ' active' : '') + '" data-f="' + f.key + '">' + f.label + '</button>';
    }).join('');
    $('libFilters').querySelectorAll('.chip').forEach(function (b) {
      b.addEventListener('click', function () { libFilter = b.dataset.f; renderLibrary(); });
    });
    var q = $('libSearch').value.trim().toLowerCase();
    var list = CARDS.filter(function (c) {
      if (libFilter === 'major' && c.arcana !== 'major') return false;
      if (libFilter !== 'all' && libFilter !== 'major' && c.suit !== libFilter) return false;
      if (!q) return true;
      return (c.name + ' ' + c.en + ' ' + c.keywords + ' ' + c.suitName).toLowerCase().indexOf(q) !== -1;
    });
    $('libCount').textContent = '顯示 ' + list.length + ' / 78 張，點牌看完整牌義。';
    $('libGrid').innerHTML = list.map(function (c) {
      return '<button class="lib-item" data-lib-id="' + c.id + '" aria-label="' + esc(c.name) + '">' + cardHTML(c, false, true, { badge: false }) + '</button>';
    }).join('') || '<p class="empty-msg">找不到符合的牌，換個關鍵字試試。</p>';
    $('libGrid').querySelectorAll('[data-lib-id]').forEach(function (b) {
      b.addEventListener('click', function () { openCardModal(byId[parseInt(b.dataset.libId, 10)]); });
    });
  }
  $('libSearch').addEventListener('input', renderLibrary);

  function openCardModal(card) {
    if (!card) return;
    $('modalBody').innerHTML =
      '<div class="head">' + cardHTML(card, false, true, { badge: false }) +
      '<div><h3>' + esc(card.name) + '</h3><p class="hint">' + esc(card.en) + '・' + esc(card.suitName) +
      '<br>' + esc(card.keywords) + '<br>' + esc(elementLine(card)) + '</p></div></div>' +
      '<p><b>正位：</b>' + esc(card.upright) + '</p>' +
      '<p><b>逆位：</b>' + esc(card.reversed) + '</p>' +
      '<p>' + esc(card.love) + '</p><p>' + esc(card.career) + '</p><p>' + esc(card.finance) + '</p>' +
      '<p class="hint">榮格鏡面自問：' + esc(card.jung) + '</p>';
    $('cardModal').classList.remove('hidden');
  }
  $('modalClose').addEventListener('click', function () { $('cardModal').classList.add('hidden'); });
  $('cardModal').addEventListener('click', function (e) {
    if (e.target === $('cardModal')) $('cardModal').classList.add('hidden');
  });

  /* ---------- 初始化 ---------- */
  renderDaily();
  renderSetup();
  renderLibrary();
})();
