/* «Балда» / Balda — app state, settings, the dictionaries (built in slices at start-up), the custom words, sounds,
   the scene (a green baize table with a wooden board) and the menu screens: home, how to play, settings, hub address,
   game rules. The game itself (the players, the room with phones, the board) is in play.js. */
var Bd = (function () {
  'use strict';
  var B = Balda, el = TV.el, A = {};
  A.GAME = 'balda';
  A.VERSION = '1.0.0';
  B.setLang(LANG);

  /* -------------------------------------------------------------- settings */
  A.TIMERS = [0, 60, 90, 120];
  A.SIZES = [5, 6, 7];
  A.NPS = [2, 3, 4];
  A.KINDS = ['phone', 'remote', 'easy', 'medium', 'hard'];
  A.CHECKS = ['vote', 'dict'];
  A.DEFAULTS = { dict: LANG, size: 5, np: 2, timer: 0, check: 'vote', hints: true, undo: true, seats: ['phone', 'phone', 'phone', 'phone'] };
  A.cfg = null;
  A.loadCfg = function () {
    var c = TV.store.get('cfg', null) || {}, k;
    A.cfg = {};
    for (k in A.DEFAULTS) { if (A.DEFAULTS.hasOwnProperty(k)) { A.cfg[k] = c.hasOwnProperty(k) ? c[k] : A.DEFAULTS[k]; } }
    var C = A.cfg;
    if (C.dict !== 'ru' && C.dict !== 'en') { C.dict = LANG; }
    C.size = A.SIZES.indexOf(+C.size) >= 0 ? +C.size : 5;
    C.np = A.NPS.indexOf(+C.np) >= 0 ? +C.np : 2;
    C.timer = A.TIMERS.indexOf(+C.timer) >= 0 ? +C.timer : 0;
    if (A.CHECKS.indexOf(C.check) < 0) { C.check = 'vote'; }
    C.hints = !!C.hints; C.undo = !!C.undo;
    var s = C.seats instanceof Array ? C.seats.slice(0, 4) : [];
    while (s.length < 4) { s.push('phone'); }
    C.seats = s.map(function (x) { return A.KINDS.indexOf(x) >= 0 ? x : 'phone'; });
  };
  A.saveCfg = function () { TV.store.set('cfg', A.cfg); };
  A.cycle = function (list, v) { var i = list.indexOf(v); return list[(i + 1) % list.length]; };
  A.title = function () { return L('Балда', 'Balda'); };
  A.isAi = function (k) { return k === 'easy' || k === 'medium' || k === 'hard'; };
  A.kindName = function (k, short) {
    if (k === 'phone') { return L('Телефон', 'Phone'); }
    if (k === 'remote') { return L('Пульт', 'Remote'); }
    return (short ? L('Комп. · ', 'CPU · ') : L('Компьютер · ', 'Computer · ')) + B.levelName(k);
  };
  A.nextKind = function (k, hubOk) {
    var n = A.cycle(A.KINDS, k);
    if (n === 'phone' && hubOk === false) { n = A.cycle(A.KINDS, n); }
    return n;
  };
  /* the players' colours (their tiles' dots, the traced words, the plates) */
  A.COLORS = ['#e8573f', '#2f8fd8', '#e0a21b', '#8b5cd6'];
  A.colorName = function (i) { return [L('красный', 'red'), L('синий', 'blue'), L('жёлтый', 'yellow'), L('фиолетовый', 'purple')][i]; };

  A.ROWS = ['size', 'dict', 'np', 'timer', 'check', 'hints', 'undo'];
  A.rowLabel = function (k) {
    return { size: L('Поле', 'Board'), dict: L('Словарь', 'Dictionary'), np: L('Игроков', 'Players'), timer: L('Время на ход', 'Time per move'),
             check: L('Слова не из словаря', 'Words not in the dictionary'), hints: L('Подсказка', 'Hint'), undo: L('Отмена хода', 'Undo a move') }[k];
  };
  A.dictName = function (d) { return d === 'en' ? 'English' : 'Русский'; };
  A.checkName = function (c) { return c === 'dict' ? L('не засчитываются', 'never count') : L('решают игроки', 'the players vote'); };
  A.rowValue = function (k) {
    var C = A.cfg, on = L('вкл', 'on'), off = L('выкл', 'off');
    if (k === 'size') { return C.size + ' × ' + C.size; }
    if (k === 'dict') { return A.dictName(C.dict); }
    if (k === 'np') { return String(C.np); }
    if (k === 'timer') { return C.timer ? C.timer + L(' с', ' s') : L('без таймера', 'no timer'); }
    if (k === 'check') { return A.checkName(C.check); }
    return C[k] ? on : off;
  };
  A.rowNext = function (k) {
    var C = A.cfg;
    if (k === 'timer') { C.timer = A.cycle(A.TIMERS, C.timer); }
    else if (k === 'size') { C.size = A.cycle(A.SIZES, C.size); }
    else if (k === 'np') { C.np = A.cycle(A.NPS, C.np); }
    else if (k === 'dict') { C.dict = C.dict === 'ru' ? 'en' : 'ru'; A.prepare(C.dict); }
    else if (k === 'check') { C.check = A.cycle(A.CHECKS, C.check); }
    else if (/^seat[0-3]$/.test(k)) { var i = +k.charAt(4); C.seats[i] = A.nextKind(C.seats[i], A.hub.ok); }
    else { C[k] = !C[k]; }
    A.saveCfg();
  };
  A.rowHelp = function (k) {
    return {
      size: L('5 × 5 — классика: партия минут на пятнадцать. 6 × 6 и 7 × 7 — дольше и с длинными словами. Начальное слово — во всю ширину поля, в среднем ряду.',
              '5 × 5 is the classic: a game of about fifteen minutes. 6 × 6 and 7 × 7 take longer and bring longer words. The starting word fills the middle row.'),
      dict: L('На каком языке слова: русский словарь (48 тысяч существительных) или английский (24 тысячи). Язык меню — в настройках.',
              'The language of the words: the Russian dictionary (48 thousand nouns) or the English one (24 thousand). The menu language is in the settings.'),
      np: L('Балда — игра на двоих, но можно и втроём-вчетвером: ходят по кругу.', 'Balda is a game for two, but three or four can play too: turns go round.'),
      timer: L('Сколько секунд на ход. Не успел — ход пропущен. Без таймера игра ждёт.', 'How many seconds a move may take. If time runs out, the move is skipped. With no timer the game waits.'),
      check: L('Если слова нет в словаре: «решают игроки» — можно спросить остальных, засчитать ли его (принятые слова телевизор запоминает); «не засчитываются» — только словарь.',
               'If a word isn\'t in the dictionary: “the players vote” — you may ask the others whether it counts (the TV remembers accepted words); “never count” — the dictionary only.'),
      hints: L('Кнопка «Подсказка» показывает одно слово, которое можно составить. Для детей и новичков.', 'The “Hint” button shows one word that can be made. For children and beginners.'),
      undo: L('Отменить свой последний ход, если остальные согласны. Против компьютера — сразу.', 'Take back your last move if the others agree. Against the computer — at once.')
    }[k];
  };
  A.rowShort = function (k) {
    var C = A.cfg, on = L('вкл', 'on'), off = L('выкл', 'off');
    return {
      size: L('Поле: ', 'Board: ') + C.size + '×' + C.size, dict: L('Словарь: ', 'Words: ') + A.dictName(C.dict), np: L('Игроков: ', 'Players: ') + C.np,
      timer: L('Таймер: ', 'Timer: ') + (C.timer ? C.timer + L(' с', ' s') : L('нет', 'off')), check: L('Не из словаря: ', 'Unknown words: ') + (C.check === 'dict' ? L('нет', 'no') : L('голосуем', 'vote')),
      hints: L('Подсказка: ', 'Hint: ') + (C.hints ? on : off), undo: L('Отмена: ', 'Undo: ') + (C.undo ? on : off)
    }[k];
  };
  A.optsSummary = function () {
    var C = A.cfg, on = [C.size + ' × ' + C.size, A.dictName(C.dict)];
    on.push(C.timer ? L('ход ', 'move ') + C.timer + L(' с', ' s') : L('без таймера', 'no timer'));
    on.push(C.check === 'dict' ? L('только словарь', 'dictionary only') : L('с голосованием', 'with a vote'));
    if (C.hints) { on.push(L('с подсказкой', 'with hints')); }
    return on.join(' · ');
  };

  /* --------------------------------------------------------- dictionaries
     Built in slices of a few ms, one per frame, from start-up on (the game's language first), so the menus stay smooth
     on a weak TV; the custom words (accepted by a vote) come from TV.store. */
  var prep = {};
  A.prepare = function (lang, cb) {
    var d = B.dict(lang, true);
    if (!d) { if (cb) { cb(null); } return; }
    if (d.ready) { if (cb) { cb(d); } return; }
    if (cb) { (prep[lang] = prep[lang] || []).push(cb); }
    if (prep[lang + ':run']) { return; }
    prep[lang + ':run'] = true;
    B.setCustom(lang, A.customList(lang));
    var raf = window.requestAnimationFrame || function (f) { return setTimeout(f, 16); };
    function go() {
      if (!d.build(Gfx.level() === 'high' ? 8 : 5)) { raf(go); return; }
      prep[lang + ':run'] = false;
      var l = prep[lang] || [];
      prep[lang] = [];
      for (var i = 0; i < l.length; i++) { l[i](d); }
    }
    raf(go);
  };
  A.ready = function (lang) { var d = B.dict(lang, true); return !!(d && d.ready); };
  A.customList = function (lang) { var c = TV.store.get('custom', {}) || {}; return c[lang] instanceof Array ? c[lang] : []; };
  A.addCustom = function (lang, w) {
    var c = TV.store.get('custom', {}) || {}, l = c[lang] instanceof Array ? c[lang] : [];
    w = B.fold(w);
    if (l.indexOf(w) < 0) { l.push(w); if (l.length > 500) { l.shift(); } }
    c[lang] = l;
    TV.store.set('custom', c);
    B.addCustom(lang, w);
  };

  /* ---------------------------------------------------------------- sounds
     Synthesised; silent when the kit sound is off: a wooden click for a tile, a rising run for a word (longer for a
     longer word), a soft knock for a new turn, a buzz for a refused word, a chord for the winner, ticks for the last
     5 s of the timer. */
  var actx = null;
  function ctx() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { return null; }
    actx = actx || new AC();
    if (actx.state === 'suspended' && actx.resume) { actx.resume(); }
    return actx;
  }
  function tone(spec) {
    try {
      var c = ctx();
      if (!c) { return; }
      var t = c.currentTime + 0.01;
      for (var i = 0; i < spec.length; i++) {
        var s = spec[i], o = c.createOscillator(), g = c.createGain(), t0 = t + s[2], t1 = t0 + s[3];
        o.type = s[0];
        o.frequency.setValueAtTime(s[1], t0);
        if (s[5]) { o.frequency.exponentialRampToValueAtTime(s[5], t1); }
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(s[4] || 0.06, t0 + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t1);
        o.connect(g); g.connect(c.destination);
        o.start(t0); o.stop(t1 + 0.05);
      }
    } catch (e) { /* sound must never break the game */ }
  }
  A.cue = function (name, n) {
    if (!TV.sound()) { return; }
    if (name === 'word') {
      var run = [], notes = [523, 587, 659, 784, 880, 988, 1047, 1175, 1319], k = Math.max(2, Math.min(9, n || 3));
      for (var i = 0; i < k; i++) { run.push(['triangle', notes[i], i * 0.07, 0.16, 0.05]); }
      tone(run); return;
    }
    var Tn = {
      tile: [['square', 190, 0, 0.035, 0.05, 120], ['triangle', 900, 0, 0.03, 0.03]],
      knock: [['triangle', 660, 0, 0.09, 0.04], ['triangle', 880, 0.08, 0.12, 0.03]],
      bad: [['sawtooth', 150, 0, 0.22, 0.05, 110]],
      pass: [['triangle', 440, 0, 0.14, 0.04], ['triangle', 330, 0.12, 0.2, 0.04]],
      win: [['triangle', 523, 0, 0.25], ['triangle', 659, 0.16, 0.25], ['triangle', 784, 0.32, 0.25], ['triangle', 1047, 0.48, 0.9], ['sine', 1319, 0.48, 0.9, 0.03]],
      draw: [['triangle', 523, 0, 0.3, 0.05], ['triangle', 494, 0.22, 0.45, 0.05]],
      tick: [['square', 1200, 0, 0.04, 0.03]],
      vote: [['sine', 700, 0, 0.12, 0.05], ['sine', 940, 0.1, 0.18, 0.05]],
      start: [['triangle', 392, 0, 0.14, 0.05], ['triangle', 523, 0.12, 0.14, 0.05], ['triangle', 659, 0.24, 0.3, 0.05]]
    };
    if (Tn[name]) { tone(Tn[name]); return; }
    TV.sfx(name);
  };

  /* ---------------------------------------------------------------- scene
     One layer behind every screen, painted once: a dark wooden table under a lamp; in the menus a few wooden tiles
     lie on it spelling the game's name. Nothing in it ever moves. */
  var scene = null;
  A.tile = function (letter, cls, parent) {
    var t = el('span', 'bd-tile' + (cls ? ' ' + cls : ''), null, parent);
    el('b', '', String(letter).toUpperCase(), t);
    return t;
  };
  A.look = function (opts) {
    var stage = document.querySelector('.tv-stage');
    if (!scene) {
      scene = el('div', 'bd-scene');
      scene.setAttribute('aria-hidden', 'true');
      el('div', 'bd-table', null, scene);
      el('div', 'bd-lamp', null, scene);
      /* in the menus: a corner of a board with «СЛОН» (“LOT”) traced through its new letter */
      var deco = el('div', 'bd-deco', null, scene), en = LANG === 'en';
      el('div', 'bd-deco-felt', null, deco);
      var rows = en ? ['....', '..t.', 'clou', '....'] : ['....', '..н.', 'слов', '....'];
      for (var r = 0; r < 4; r++) {
        for (var c = 0; c < 4; c++) {
          var ch = rows[r].charAt(c), cell = el('div', 'bd-deco-c', null, deco);
          cell.style.left = (24 + c * 138) + 'px'; cell.style.top = (24 + r * 138) + 'px';
          if (ch !== '.') { A.tile(ch, r === 1 ? 'is-new' : '', cell); }
        }
      }
      var NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), pl = document.createElementNS(NS, 'polyline');
      svg.setAttribute('class', 'bd-deco-line'); svg.setAttribute('width', '600'); svg.setAttribute('height', '600'); svg.setAttribute('viewBox', '0 0 600 600');
      pl.setAttribute('points', en ? '224,362 362,362 362,224' : '86,362 224,362 362,362 362,224');
      pl.setAttribute('fill', 'none'); pl.setAttribute('stroke', '#e8573f'); pl.setAttribute('stroke-width', '22'); pl.setAttribute('stroke-linecap', 'round'); pl.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(pl); deco.appendChild(svg);
      stage.insertBefore(scene, stage.firstChild);
    }
    var b = document.body.classList;
    b.add('look-balda');
    b.toggle('bd-hero', !!(opts && opts.hero));
    b.toggle('bd-play', !!(opts && opts.play));
    if (!(opts && opts.play)) { Gfx.scene('menus'); }
  };
  A.gfxLabel = function () {
    var n = { high: L('высокая', 'high'), low: L('низкая', 'low'), min: L('минимум', 'minimum') };
    return Gfx.mode() === 'auto' ? L('авто · ', 'auto · ') + n[Gfx.level()] : n[Gfx.mode()];
  };

  /* ---------------------------------------------------------------- widgets */
  A.optionRow = function (label, onPick, id) {
    var b = el('div', 'tv-btn tv-btn--wide tv-btn--left bd-opt');
    b.setAttribute('data-focus', '');
    if (id) { b.setAttribute('data-id', id); }
    el('span', 'bd-opt-label', label, b);
    b.note = el('span', 'tv-btn-note', '', b);
    b.addEventListener('click', function () { onPick(b); });
    return b;
  };
  A.disable = function (node, off) {
    node.classList.toggle('is-disabled', !!off);
    if (off) { node.setAttribute('data-disabled', ''); } else { node.removeAttribute('data-disabled'); }
  };
  A.wordmark = function (parent) {
    var w = el('div', 'bd-wordmark', null, parent), word = L('БАЛДА', 'BALDA');
    for (var i = 0; i < word.length; i++) { A.tile(word.charAt(i), 'bd-wm-t' + (i === 2 ? ' is-new' : ''), w); }
    return w;
  };

  /* ------------------------------------------------------------------ hub */
  A.hub = { ok: null };
  A.hubHost = function () { return String(Party.url()).replace(/^https?:\/\//, ''); };
  A.checkHub = function (cb) { Party.available(function (ok) { A.hub.ok = !!ok; if (cb) { cb(A.hub.ok); } }); };

  /* ------------------------------------------------------------------ rules */
  A.sections = function () {
    return [
      { id: 'idea', t: L('Суть', 'The idea'), p: [
        L('Поле из клеток, в среднем ряду — начальное слово. Игроки ходят по очереди.', 'A board of squares with a starting word in the middle row. Players take turns.'),
        L('Твой ход: поставь одну новую букву в пустую клетку рядом с уже стоящими буквами (сверху, снизу, слева или справа) и составь слово.', 'Your move: put one new letter into an empty square next to the letters already there (above, below, left or right) and make a word.'),
        L('Слово читается по соседним клеткам — вверх, вниз, влево, вправо, можно поворачивать, но не по диагонали и не заходя в клетку дважды. В слове обязательно должна быть новая буква.', 'The word runs through neighbouring squares — up, down, left, right, turning as you like, but not diagonally and never through a square twice. It must include the new letter.')] },
      { id: 'words', t: L('Какие слова', 'Which words'), p: [
        L('Нарицательные существительные в именительном падеже, единственном числе: «кот», «сапог», «облако». Не имена, не города, не «коты» и не «бежать».', 'Common nouns in the singular: “cat”, “boot”, “cloud”. No names, no places, no plurals, no verbs or adjectives.'),
        L('Каждое слово — только один раз за игру; начальное слово тоже занято. Буква ё считается за е.', 'Each word only once per game; the starting word is taken too.'),
        L('Слово проверяет словарь. Если его там нет, можно спросить остальных: «Засчитать?» — они решают на телефонах. Принятые слова телевизор запоминает. Это можно выключить в правилах партии.', 'The dictionary checks every word. If a word isn\'t there you may ask the others: “Does it count?” — they decide on their phones. The TV remembers accepted words. This can be switched off in the game rules.')] },
      { id: 'score', t: L('Очки и конец', 'Points and the end'), p: [
        L('Очки — число букв в слове: «КОТ» — 3, «САПОГ» — 5.', 'Points are the letters of the word: CAT is 3, CLOUD is 5.'),
        L('Не видишь слова — пропусти ход. Игра кончается, когда поле заполнено или все пропустили по два раза подряд. Больше очков — победа.', 'If you see no word, pass. The game ends when the board is full or everyone has passed twice in a row. The most points wins.')] },
      { id: 'players', t: L('Игроки', 'Players'), p: [
        L('Двое (или до четырёх) — каждый со своего телефона, с пульта по очереди или против компьютера: лёгкого, среднего или сложного.', 'Two (or up to four) players — each from their own phone, taking turns on the remote, or against the computer: easy, medium or hard.'),
        L('Лёгкий компьютер ставит короткие слова, средний — слова средней длины, сложный перебирает всё и берёт самое длинное.', 'The easy computer plays short words, medium plays middling ones, hard tries everything and takes the longest.'),
        L('Телефоны заходят по QR-коду; лишние телефоны смотрят и шлют реакции.', 'Phones join by the QR code; extra phones watch and send reactions.')] },
      { id: 'phone', t: L('Телефон', 'On the phone'), p: [
        L('Нажми пустую клетку рядом с буквами, выбери букву на клавиатуре, потом проведи пальцем по буквам слова (или нажимай их по очереди) и нажми «Готово».', 'Tap an empty square next to the letters, pick the letter on the keyboard, then slide a finger over the letters of the word (or tap them one by one) and press “Done”.'),
        L('«Сброс» стирает слово, второй «Сброс» — и новую букву. Если слово не подходит, телефон скажет почему.', '“Reset” clears the word, a second “Reset” the new letter too. If the word doesn\'t count, the phone says why.')] },
      { id: 'remote', t: L('Пульт', 'On the remote'), p: [
        L('Стрелки — по клеткам, OK на пустой клетке — выбрать букву. Потом стрелками и OK отметь буквы слова по порядку (OK на последней — убрать её) и нажми «Готово».', 'Arrows move over the squares, OK on an empty one picks a letter. Then mark the letters of the word in order with the arrows and OK (OK on the last one takes it back) and press “Done”.'),
        L('Указкой Magic Remote можно просто нажимать клетки. «Назад» во время партии — пауза и меню.', 'With the Magic Remote pointer just click the squares. “Back” during a game pauses and opens the menu.')] }
    ];
  };

  /* ------------------------------------------------------------------ home */
  TV.screen('home', {
    render: function (root) {
      root.classList.add('bd-home-screen');
      var ui = TV.layout(root, { title: A.title(), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('открыть', 'open')], [L('Назад', 'Back'), L('выход', 'exit')]] });
      ui.right.appendChild(langButton('tv-btn--small bd-lang'));
      this.chipHub = el('div', 'tv-chip bd-hubchip', L('Хаб: проверяем…', 'Hub: checking…'), ui.right);
      var home = el('div', 'bd-home', null, ui.body);
      var left = el('div', 'bd-home-left', null, home);
      el('div', 'tv-eyebrow', L('Игра в слова · на двоих', 'A word game · for two'), left);
      A.wordmark(left);
      el('p', 'tv-lead bd-home-lead', L('Ставь одну букву и составляй слово через неё. Чем длиннее слово, тем больше очков. С телефонов, с пульта или против компьютера.',
        'Add one letter and make a word through it. The longer the word, the more points. From phones, on the remote or against the computer.'), left);
      this.stats = el('div', 'tv-chips bd-home-stats', null, left);
      var menu = el('div', 'bd-home-menu tv-stagger', null, home);
      var play = el('div', 'tv-tile bd-play-tile tv-anim-rise', null, menu);
      play.setAttribute('data-focus', ''); play.setAttribute('data-id', 'play'); play.setAttribute('data-action', 'play'); play.setAttribute('data-autofocus', '');
      var art = el('div', 'bd-play-art', null, play);
      A.tile(L('Б', 'B'), 'bd-play-t1', art); A.tile(L('А', 'A'), 'bd-play-t2 is-new', art);
      var tx = el('div', 'bd-play-text', null, play);
      el('div', 'tv-tile-title', L('Играть', 'Play'), tx);
      this.playSub = el('div', 'tv-tile-sub', '', tx);
      var row = el('div', 'bd-home-row', null, menu);
      row.appendChild(this.small('?', L('Как играть', 'How to play'), L('Ход, слова, очки', 'Moves, words, points'), 'howto'));
      row.appendChild(this.small('≡', L('Настройки', 'Settings'), L('Звук, хаб, графика', 'Sound, hub, graphics'), 'settings'));
      this.play = play;
      this.paint();
    },
    small: function (mark, title, sub, id) {
      var t = el('div', 'tv-tile tv-tile--row bd-small tv-anim-rise', [el('div', 'tv-tile-mark', mark), el('div', 'bd-small-text', [el('div', 'tv-tile-title', title), el('div', 'tv-tile-sub', sub)])]);
      t.setAttribute('data-focus', ''); t.setAttribute('data-id', id); t.setAttribute('data-action', id);
      return t;
    },
    onShow: function () {
      var self = this;
      this.paint();
      A.checkHub(function () { if (TV.current().name === 'home') { self.paint(); } });
    },
    paint: function () {
      var hub = A.hub, saved = A.party.resumable(), st = TV.store.get('stats', {}) || {};
      A.look({ hero: true });
      this.chipHub.className = 'tv-chip bd-hubchip' + (hub.ok ? ' is-ok' : (hub.ok === false ? ' is-down' : ''));
      this.chipHub.textContent = hub.ok ? L('Хаб на связи', 'Hub online') : (hub.ok === false ? L('Хаб недоступен · играем с пульта', 'No hub · remote play') : L('Хаб: проверяем…', 'Hub: checking…'));
      if (saved) { this.playSub.textContent = L('Продолжить партию', 'Continue the game') + (saved.code ? L(' · код ', ' · code ') + saved.code : ''); }
      else if (hub.ok === false) { this.playSub.textContent = L('С пульта или против компьютера (телефонам нужен хаб)', 'On the remote or against the computer (phones need the hub)'); }
      else { this.playSub.textContent = L('С телефонов, с пульта или против компьютера', 'From phones, the remote or against the computer'); }
      TV.clear(this.stats);
      if (st.games) {
        el('div', 'tv-chip', [L('Партий', 'Games'), el('b', '', String(st.games))], this.stats);
        el('div', 'tv-chip', [L('Слов', 'Words'), el('b', '', String(st.words || 0))], this.stats);
        if (st.longest) { el('div', 'tv-chip', [L('Самое длинное', 'Longest'), el('b', '', String(st.longest).toUpperCase())], this.stats); }
      } else {
        el('div', 'tv-chip', [L('Игроков', 'Players'), el('b', '', '2–4')], this.stats);
        el('div', 'tv-chip', [L('Поле', 'Board'), el('b', '', '5 × 5')], this.stats);
        el('div', 'tv-chip', [L('Компьютер', 'Computer'), el('b', '', L('3 уровня', '3 levels'))], this.stats);
      }
    },
    actions: {
      play: function () { TV.go('lobby'); },
      howto: function () { TV.go('howto'); },
      settings: function () { TV.go('settings'); }
    }
  });

  /* ------------------------------------------------------------ how to play */
  TV.screen('howto', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { title: A.title(), sub: L('Как играть', 'How to play'), hints: [['▲ ▼', L('раздел', 'section')], [L('Назад', 'Back'), L('назад', 'back')]] });
      var wrap = el('div', 'bd-howto', null, ui.body);
      var list = el('div', 'bd-howto-list', null, wrap);
      this.page = el('div', 'bd-panel bd-howto-page tv-scroll', null, wrap);
      this.secs = A.sections();
      for (var i = 0; i < this.secs.length; i++) {
        var b = A.optionRow(this.secs[i].t, function () {}, 'sec-' + this.secs[i].id);
        b.setAttribute('data-silent', '');
        list.appendChild(b);
      }
      list.firstChild.setAttribute('data-autofocus', '');
      list.addEventListener('tv:focus', function (e) { self.show((e.target.getAttribute('data-id') || '').replace('sec-', '')); });
      this.show(this.secs[0].id);
    },
    show: function (id) {
      var s = this.secs.filter(function (x) { return x.id === id; })[0];
      if (!s) { return; }
      TV.clear(this.page);
      el('div', 'tv-h2 bd-howto-title', s.t, this.page);
      var text = el('div', 'bd-howto-text', null, this.page);
      for (var i = 0; i < s.p.length; i++) { el('p', 'bd-howto-p', s.p[i], text); }
      if (id === 'idea') { this.example(el('div', 'bd-howto-ex', null, this.page)); }
      this.page.scrollTop = 0;
    },
    /* a move on a small board: «СЛОВО» in the middle row, a new «Н» above its first «О» → «СЛОН» (С Л О Н);
       English: “CLOUD” with a new “T” above the “O” → “LOT” (L O T) */
    example: function (box) {
      var en = LANG === 'en', row = en ? 'cloud' : 'слово', c = 7, l = en ? 't' : 'н', path = en ? [11, 12, 7] : [10, 11, 12, 7];
      var b = el('div', 'bd-exboard', null, box);
      for (var i = 0; i < 25; i++) {
        var ch = Math.floor(i / 5) === 2 ? row.charAt(i % 5) : (i === c ? l : '');
        var cell = el('div', 'bd-excell' + (path.indexOf(i) >= 0 ? ' is-path' : ''), null, b);
        if (ch) { A.tile(ch, i === c ? 'is-new' : '', cell); }
        if (path.indexOf(i) >= 0) { el('i', 'bd-exn', String(path.indexOf(i) + 1), cell); }
      }
      el('div', 'bd-excap', en ? 'CLOUD + a new T → LOT, 3 points' : 'СЛОВО + новая Н → СЛОН, 4 очка', box);
    },
    onShow: function () { A.look(); }
  });

  /* --------------------------------------------------------------- settings */
  TV.screen('settings', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { title: A.title(), sub: L('Настройки', 'Settings'), hints: [['▲ ▼', L('выбор', 'select')], ['OK', L('изменить', 'change')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var wrap = el('div', 'bd-settings', null, ui.body);
      var list = el('div', 'bd-settings-list', null, wrap);
      var side = el('div', 'bd-panel bd-settings-side', null, wrap);
      this.rows = {
        lang: A.optionRow('Language / Язык', function () { setLang(LANG === 'en' ? 'ru' : 'en'); }, 'lang-row'),
        sound: A.optionRow(L('Звук', 'Sound'), function () { TV.sound(!TV.sound()); self.paint(); }, 'sound'),
        gfx: A.optionRow(L('Графика', 'Graphics'), function () { Gfx.setMode(A.cycle(Gfx.MODES, Gfx.mode())); self.paint(); }, 'gfx'),
        game: A.optionRow(L('Правила партии', 'Game rules'), function () { TV.go('options'); }, 'game'),
        hub: A.optionRow(L('Хаб', 'Hub'), function () { self.rows.hub.note.textContent = L('проверяем…', 'checking…'); A.checkHub(function () { if (TV.current().name === 'settings') { self.paint(); } }); }, 'hub'),
        addr: A.optionRow(L('Адрес хаба', 'Hub address'), function () { TV.go('hubaddr'); }, 'addr'),
        custom: A.optionRow(L('Принятые слова', 'Accepted words'), function () {
          var n = A.customList(A.cfg.dict).length;
          TV.dialog({ title: L('Принятые слова', 'Accepted words'), text: n ? A.customList(A.cfg.dict).slice(-40).join(', ').toUpperCase() : L('Пока нет: их добавляет голосование «Засчитать?».', 'None yet: a “Does it count?” vote adds them.'),
                      buttons: n ? [{ label: L('Оставить', 'Keep'), primary: true }, { label: L('Забыть все', 'Forget them'), onPick: function () { var c = TV.store.get('custom', {}) || {}; c[A.cfg.dict] = []; TV.store.set('custom', c); B.setCustom(A.cfg.dict, []); self.paint(); } }] : [{ label: 'OK', primary: true }] });
        }, 'custom'),
        stats: A.optionRow(L('Сбросить статистику', 'Reset statistics'), function () {
          TV.dialog({ title: L('Сбросить статистику?', 'Reset statistics?'), text: L('Счёт партий и слов обнулится.', 'The counts of games and words will be set to zero.'),
                      buttons: [{ label: L('Нет', 'No'), primary: true }, { label: L('Сбросить', 'Reset'), onPick: function () { TV.store.remove('stats'); self.paint(); TV.toast(L('Статистика сброшена', 'Statistics reset')); } }] });
        }, 'stats')
      };
      this.rows.lang.setAttribute('data-autofocus', '');
      for (var k in this.rows) { if (this.rows.hasOwnProperty(k)) { list.appendChild(this.rows[k]); } }
      el('div', 'tv-eyebrow', L('Счёт', 'Statistics'), side);
      this.statEl = el('p', 'bd-side-text', '', side);
      el('p', 'bd-side-note', L('Графика «авто» сама становится проще, если кадры идут медленно. Счётчик кадров — 0 0 0 на пульте.',
                                'Auto graphics gets simpler by itself when frames come slowly. Frame counter: 0 0 0 on the remote.'), side);
      el('div', 'tv-eyebrow tv-mt-2', L('Телефоны', 'Phones'), side);
      el('p', 'bd-side-text', L('Игроки сканируют QR-код в комнате ожидания. Без хаба можно играть с пульта и против компьютера.', 'Players scan the QR code in the lobby. Without the hub you can play on the remote and against the computer.'), side);
      this.paint();
    },
    onShow: function () { A.look(); this.paint(); },
    paint: function () {
      var r = this.rows, st = TV.store.get('stats', {}) || {};
      r.lang.note.textContent = LANG === 'en' ? 'English' : 'Русский';
      r.sound.note.textContent = TV.sound() ? L('включён', 'on') : L('выключен', 'off');
      r.gfx.note.textContent = A.gfxLabel();
      r.game.note.textContent = A.cfg.size + ' × ' + A.cfg.size + ' · ' + A.dictName(A.cfg.dict);
      r.hub.note.textContent = A.hub.ok ? L('на связи', 'online') : (A.hub.ok === false ? L('не отвечает', 'not responding') : L('не проверен', 'not checked'));
      r.addr.note.textContent = A.hubHost();
      r.custom.note.textContent = String(A.customList(A.cfg.dict).length);
      r.stats.note.textContent = st.games ? String(st.games) : L('пусто', 'empty');
      this.statEl.textContent = L('Партий: ', 'Games: ') + (st.games || 0) + L(' · слов: ', ' · words: ') + (st.words || 0) +
        L(' · самое длинное: ', ' · the longest: ') + (st.longest ? String(st.longest).toUpperCase() : '—') + L(' · побед над компьютером: ', ' · wins against the computer: ') + (st.beatAi || 0) + '.';
    }
  });

  /* ------------------------------------------------------------ hub address */
  var DEFAULT_HUB = (function () {
    var kept = null, d;
    try { kept = window.localStorage.getItem('PARTY_URL'); if (kept) { window.localStorage.removeItem('PARTY_URL'); } } catch (e) { kept = null; }
    d = String(Party.url()).replace(/^https?:\/\//, '');
    try { if (kept) { window.localStorage.setItem('PARTY_URL', kept); } } catch (e2) { /* ignore */ }
    return d;
  })();
  A.defaultHub = function () { return DEFAULT_HUB; };
  TV.screen('hubaddr', {
    render: function (root) {
      var self = this;
      this.value = A.hubHost();
      var ui = TV.layout(root, { title: A.title(), sub: L('Адрес хаба', 'Hub address'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], ['0–9', L('цифры', 'digits')], [L('Назад', 'Back'), L('отмена', 'cancel')]] });
      var wrap = el('div', 'bd-addr', null, ui.body);
      var left = el('div', 'bd-addr-left', null, wrap);
      el('div', 'tv-eyebrow', L('Адрес сервера игр', 'Game server address'), left);
      this.display = el('div', 'bd-addr-display', '', left);
      el('p', 'tv-text tv-dim tv-mt-2', L('IP-адрес и порт сервера в домашней сети, например 192.168.1.10:8787. Этот же адрес открывают телефоны.', 'The server\'s IP address and port on your home network, e.g. 192.168.1.10:8787. Phones open the same address.'), left);
      var row = el('div', 'tv-row tv-mt-3', null, left);
      row.appendChild(TV.button(L('Сохранить', 'Save'), function () { self.save(); }, 'tv-btn--primary', { id: 'save' }));
      row.appendChild(TV.button(L('По умолчанию', 'Default'), function () { self.value = DEFAULT_HUB; self.paint(); }, '', { id: 'def' }));
      var pad = el('div', 'bd-addr-pad', null, wrap);
      var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', ':', '⌫'];
      function key(ch) {
        var k = el('div', 'tv-key' + (ch === '⌫' ? ' tv-key--wide' : ''), ch);
        k.setAttribute('data-focus', '');
        k.setAttribute('data-id', 'k' + ch);
        if (ch === '1') { k.setAttribute('data-autofocus', ''); }
        k.addEventListener('click', function () { self.type(ch); });
        return k;
      }
      for (var i = 0; i < keys.length; i++) { pad.appendChild(key(keys[i])); }
      this.paint();
    },
    type: function (ch) {
      if (ch === '⌫') { this.value = this.value.slice(0, -1); } else if (this.value.length < 21) { this.value += ch; }
      this.paint();
    },
    paint: function () { this.display.textContent = this.value || ' '; this.display.classList.toggle('is-wrong', !this.valid()); },
    valid: function () {
      var m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(:(\d{2,5}))?$/.exec(this.value);
      if (!m) { return false; }
      for (var i = 1; i <= 4; i++) { if (+m[i] > 255) { return false; } }
      return !m[6] || +m[6] <= 65535;
    },
    save: function () {
      if (!this.valid()) { TV.sfx('bad'); TV.toast(L('Нужен адрес вида 192.168.1.10:8787', 'Use an address like 192.168.1.10:8787')); return; }
      var url = 'http://' + this.value;
      TV.store.set('hub', url);
      Party.configure({ url: url, remember: true });
      A.hub.ok = null;
      TV.toast(L('Адрес сохранён', 'Address saved'));
      TV.back();
      A.checkHub(function () { var c = TV.current(); if (c && (c.name === 'settings' || c.name === 'home')) { TV.refresh(); } });
    },
    onShow: function () { A.look(); },
    onKey: function (key) { var d = TV.digit(key); if (d >= 0) { this.type(String(d)); return true; } return false; }
  });

  /* ------------------------------------------------------- game settings */
  TV.screen('options', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { title: A.title(), sub: L('Правила партии', 'Game rules'), hints: [['▲ ▼', L('выбор', 'select')], ['OK', L('изменить', 'change')], [L('Назад', 'Back'), L('назад', 'back')]] });
      var wrap = el('div', 'bd-settings', null, ui.body);
      var list = el('div', 'bd-settings-list', null, wrap);
      this.side = el('div', 'bd-panel bd-settings-side', null, wrap);
      this.rows = {};
      A.ROWS.forEach(function (k) {
        var row = A.optionRow(A.rowLabel(k), function () { if (A.party.inGame()) { TV.sfx('bad'); TV.toast(L('Правила меняются между партиями', 'The rules change between games')); return; } A.rowNext(k); self.paint(); self.explain(k); A.party.repaint(); }, k);
        self.rows[k] = row;
        list.appendChild(row);
      });
      this.rows.size.setAttribute('data-autofocus', '');
      this.sideTitle = el('div', 'tv-eyebrow', '', this.side);
      this.sideText = el('p', 'bd-side-text', '', this.side);
      this.note = el('p', 'bd-side-note', '', this.side);
      list.addEventListener('tv:focus', function (e) { self.explain(e.target.getAttribute('data-id')); });
      this.paint();
    },
    onShow: function () { A.look(); this.paint(); var f = TV.focused(); this.explain(f && f.getAttribute('data-id')); },
    paint: function () {
      for (var k in this.rows) { if (this.rows.hasOwnProperty(k)) { this.rows[k].note.textContent = A.rowValue(k); this.rows[k].classList.toggle('is-locked', A.party.inGame()); } }
      this.note.textContent = A.party.inGame() ? L('Идёт партия: новые правила — со следующей.', 'A game is on: new rules apply from the next one.') : '';
    },
    explain: function (k) {
      if (!k || !this.rows[k]) { k = 'size'; }
      this.sideTitle.textContent = A.rowLabel(k);
      this.sideText.textContent = A.rowHelp(k);
    }
  });

  return A;
})();
