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

  /* 牌背星月 */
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
  var COURT_CROWN = {
    '侍': '<path d="M30 38 Q50 18 70 38 L64 46 H36 Z"/>',
    '騎': '<path d="M32 44 Q32 20 54 18 Q70 22 68 40 L60 47 H40 Z"/><path d="M54 18 Q70 6 84 12 Q70 18 64 30"/>',
    '后': '<path d="M28 42 L36 20 L50 36 L64 20 L72 42 L68 50 H32 Z"/>',
    '王': '<path d="M26 44 L32 18 L44 34 L50 14 L56 34 L68 18 L74 44 L70 52 H30 Z"/>'
  };
  function cardArtHTML(card) {
    var img;
    if (card.arcana === 'major') {
      img = 'art/major-' + (card.id < 10 ? '0' : '') + card.id + '.jpg';
      return '<img class="art-img" src="' + img + '" alt="' + esc(card.name) + '插畫" loading="lazy" decoding="async">';
    }
    img = 'art/suit-' + (card.suit === 'pentacles' ? 'coins' : card.suit) + '.jpg';
    var n = parseInt(card.roman, 10);
    if (card.roman === 'A') {
      return '<img class="art-img" src="' + img + '" alt="' + esc(card.name) + '插畫" loading="lazy" decoding="async">';
    }
    if (!isNaN(n) && PIP_LAYOUT[n]) {
      var w = n <= 4 ? 42 : (n <= 6 ? 38 : 33);
      var pips = PIP_LAYOUT[n].map(function (p) {
        return '<img class="pip" src="' + img + '" alt="" loading="lazy" decoding="async" style="left:' + p[0] + '%;top:' + (p[1] / 110 * 100).toFixed(1) + '%;width:' + w + '%">';
      }).join('');
      return '<div class="pip-art" role="img" aria-label="' + esc(card.name) + '插畫">' + pips + '</div>';
    }
    /* 宮廷牌：花色插畫＋頭飾區別 */
    return '<div class="court-art"><img class="art-img" src="' + img + '" alt="' + esc(card.name) + '插畫" loading="lazy" decoding="async">' +
      '<svg class="court-crown" viewBox="0 0 100 60" aria-hidden="true" focusable="false">' + (COURT_CROWN[card.roman] || '') + '</svg></div>';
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
        '<div class="art">' + cardArtHTML(card) + '</div>' +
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
      '<div class="daily-head"><h2>每日指引</h2><div class="date">' + esc(key) + '（台北時間）・同日不變</div>' +
      '<div class="name">' + esc(card.name) + (reversed ? '・逆位' : '・正位') + '</div></div>' +
      '<div class="daily-intro"><p>' + esc(reversed ? card.reversed : card.upright) + '</p>' +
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
    if (name === 'library') renderLibrary();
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

  /* ---------- 牌庫（進分頁才渲染，分批 30 張） ---------- */
  var libFilter = 'all';
  var libShown = 30;
  var libList = [];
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
      b.addEventListener('click', function () { libFilter = b.dataset.f; libShown = 30; renderLibrary(); });
    });
    var q = $('libSearch').value.trim().toLowerCase();
    var list = CARDS.filter(function (c) {
      if (libFilter === 'major' && c.arcana !== 'major') return false;
      if (libFilter !== 'all' && libFilter !== 'major' && c.suit !== libFilter) return false;
      if (!q) return true;
      return (c.name + ' ' + c.en + ' ' + c.keywords + ' ' + c.suitName).toLowerCase().indexOf(q) !== -1;
    });
    libList = list;
    $('libCount').textContent = '顯示 ' + list.length + ' / 78 張，點牌看完整牌義。';
    if (!list.length) {
      $('libGrid').innerHTML = '<p class="empty-msg">找不到符合的牌，換個關鍵字試試。</p>';
      return;
    }
    $('libGrid').innerHTML = list.slice(0, libShown).map(libItemHTML).join('') +
      (list.length > libShown
        ? '<button class="btn ghost lib-more" id="libMore">顯示更多（已顯示 ' + libShown + ' / ' + list.length + ' 張）</button>' : '');
    bindLibItems($('libGrid'));
    var more = $('libMore');
    if (more) more.addEventListener('click', function () {
      var from = libShown;
      libShown += 30;
      more.insertAdjacentHTML('beforebegin', libList.slice(from, libShown).map(libItemHTML).join(''));
      bindLibItems($('libGrid'));
      if (libShown >= libList.length) more.remove();
      else more.textContent = '顯示更多（已顯示 ' + libShown + ' / ' + libList.length + ' 張）';
    });
  }
  function libItemHTML(c) {
    return '<button class="lib-item" data-lib-id="' + c.id + '" aria-label="' + esc(c.name) + '">' + cardHTML(c, false, true, { badge: false }) + '</button>';
  }
  function bindLibItems(scope) {
    scope.querySelectorAll('[data-lib-id]:not([data-bound])').forEach(function (b) {
      b.setAttribute('data-bound', '1');
      b.addEventListener('click', function () { openCardModal(byId[parseInt(b.dataset.libId, 10)]); });
    });
  }
  var libSearchTimer = null;
  $('libSearch').addEventListener('input', function () {
    clearTimeout(libSearchTimer);
    libSearchTimer = setTimeout(function () { libShown = 30; renderLibrary(); }, 120);
  });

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

  /* ---------- 初始化（牌庫進分頁才渲染，首頁不建 78 張牌 DOM） ---------- */
  renderDaily();
  renderSetup();
})();
