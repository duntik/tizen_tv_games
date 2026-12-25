/* «5 букв» / Five Letters — Wordle for the TV remote, Russian and English. Built on tvkit. ES5 only. */
(function () {
  'use strict';

  /* ------------------------------------------------------------- language (kit 1.3)
     TV.lang is 'en' (default on first launch) or 'ru'; the choice is kept by the kit in localStorage 'tv.lang'. */
  var LANG = TV.lang === 'ru' ? 'ru' : 'en';
  var EN = LANG === 'en';
  var L = TV.L;
  function switchLang() { TV.setLang(EN ? 'ru' : 'en'); }
  function langButton(cls) { return TV.langButton(cls); }

  var ROWS = 6;
  var LEN = 5;
  /* standard ЙЦУКЕН without a separate Ё (ё is typed as е); QWERTY in English */
  var KB = EN ? ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'] : ['йцукенгшщзхъ', 'фывапролджэ', 'ячсмитьбю'];
  var HOME_KEY = EN ? 'g' : 'р';                             /* centre of the keyboard: shortest trips */
  var KB_COLS = EN ? 10 : 12;                                /* widest row */
  var DAILY_SEED = EN ? 'five-letters-daily-en-v1' : 'five-letters-daily-v1';
  /* game state and statistics are kept per language (the Russian keys stay as they were) */
  function K(name) { return EN ? name + '-en' : name; }

  TV.init({ id: 'five-letters', title: L('5 букв', 'Five Letters') });
  document.documentElement.classList.add(EN ? 'fl-lang-en' : 'fl-lang-ru');

  /* ------------------------------------------------------------- words */
  function norm(w) { return String(w).toLowerCase().replace(/ё/g, 'е'); }

  var ENW = window.FIVE_EN || { answers: [], packed: '', xmas: [], notes: {}, cats: {}, xcats: {}, hints: {}, xhints: {} };
  var ANSWERS = EN ? ENW.answers : FIVE_ANSWERS.words;          /* display spelling, may contain ё */
  var XMAS = EN ? ENW.xmas : ((window.FIVE_XMAS && FIVE_XMAS.words) || []);      /* seasonal words */
  var XMAS_NOTES = EN ? ENW.notes : ((window.FIVE_XMAS && FIVE_XMAS.notes) || {});
  var VALID = {};
  (function () {
    var p = EN ? ENW.packed : FIVE_GUESSES.packed, i;
    for (i = 0; i + LEN <= p.length; i += LEN) { VALID[p.substr(i, LEN)] = 1; }
    for (i = 0; i < ANSWERS.length; i++) { VALID[norm(ANSWERS[i])] = 1; }
    for (i = 0; i < XMAS.length; i++) { VALID[norm(XMAS[i])] = 1; }
  })();

  var dailyOrder = null;
  function dailyWord(day) {
    if (!dailyOrder) { dailyOrder = TV.shuffle(ANSWERS, TV.rng(DAILY_SEED)); }
    var n = dailyOrder.length;
    return dailyOrder[((day % n) + n) % n];
  }

  function isAnswer(word, mode) {
    var list = mode === 'xmas' ? XMAS : ANSWERS;
    for (var i = 0; i < list.length; i++) { if (list[i] === word) { return true; } }
    return false;
  }

  /* New Year words: every word once before any repeats, order kept in the store */
  function xmasWord() {
    var left = TV.store.get(K('xmas-left'), []);
    if (!(left instanceof Array)) { left = []; }
    left = left.filter(function (w) { return XMAS.indexOf(w) >= 0; });
    if (!left.length) { left = TV.shuffle(XMAS); }
    var w = left.shift();
    TV.store.set(K('xmas-left'), left);
    return w;
  }

  function freeWord() {
    var recent = TV.store.get(K('recent'), []);
    if (!(recent instanceof Array)) { recent = []; }
    var w, tries = 0;
    do { w = TV.pick(ANSWERS); tries++; } while (recent.indexOf(w) >= 0 && tries < 50);
    recent.push(w);
    while (recent.length > 300) { recent.shift(); }
    TV.store.set(K('recent'), recent);
    return w;
  }

  /* Wordle marking: 'c' right place, 'p' in the word elsewhere, 'a' absent. Repeated letters are
     consumed: first all exact matches, then left-to-right from what is left of the answer. */
  function evaluate(guess, target) {
    var res = [], left = {}, i, ch;
    for (i = 0; i < LEN; i++) {
      if (guess.charAt(i) === target.charAt(i)) { res[i] = 'c'; }
      else { res[i] = 'a'; ch = target.charAt(i); left[ch] = (left[ch] || 0) + 1; }
    }
    for (i = 0; i < LEN; i++) {
      ch = guess.charAt(i);
      if (res[i] !== 'c' && left[ch] > 0) { res[i] = 'p'; left[ch]--; }
    }
    return res;
  }

  /* ------------------------------------------------------------- hints
     Three tiers, opened one after another, each costs points from a future win:
       1 «Категория»  — a broad category (Животное, Еда и напитки…; festive words have their own set)
       2 «Ассоциация» — one oblique association, never the same root (picked from 2–3 written per word)
       3 «Буква»      — a letter that is in the word and not found yet, without its place;
                        when every letter is already found: one position instead.
     Score of a win: BASE[attempt] minus the hints taken (100, +150, +200), never below FLOOR. Loss = 0. */
  var HINTS = EN ? { cats: ENW.cats, xcats: ENW.xcats, words: ENW.hints, xmas: ENW.xhints }
                 : (window.FIVE_HINTS || { cats: {}, xcats: {}, words: {}, xmas: {} });
  var HINT_KINDS = ['cat', 'assoc', 'letter'];
  var HINT_COST = [100, 150, 200];
  var HINT_NAMES = { cat: L('Категория', 'Category'), assoc: L('Ассоциация', 'Association'), letter: L('Буква', 'Letter') };
  var BASE = [600, 500, 400, 300, 200, 100];
  var FLOOR = 50;

  function hintsCost(k) {
    var s = 0;
    for (var i = 0; i < k && i < HINT_COST.length; i++) { s += HINT_COST[i]; }
    return s;
  }
  function scoreFor(won, attempts, k) {
    if (!won || attempts < 1 || attempts > ROWS) { return 0; }
    return Math.max(FLOOR, BASE[attempts - 1] - hintsCost(k));
  }
  function hintData(word, mode) {
    var s = (mode === 'xmas' ? HINTS.xmas : HINTS.words)[word];
    if (typeof s !== 'string') { return null; }
    var p = s.split('|');
    var cats = mode === 'xmas' ? HINTS.xcats : HINTS.cats;
    return { cat: cats[p[0]] || '', assoc: p.slice(1) };
  }
  /* tier 3: a letter of the word that no attempt has shown yet (yellow or green); else one position */
  function letterHint(target, guesses) {
    var found = {}, green = {}, i, j, m, ch;
    for (i = 0; i < guesses.length; i++) {
      m = evaluate(guesses[i], target);
      for (j = 0; j < LEN; j++) {
        if (m[j] !== 'a') { found[guesses[i].charAt(j)] = 1; }
        if (m[j] === 'c') { green[j] = 1; }
      }
    }
    var left = [];
    for (j = 0; j < LEN; j++) {
      ch = target.charAt(j);
      if (!found[ch] && left.indexOf(ch) < 0) { left.push(ch); }
    }
    if (left.length) { return { t: 'letter', v: TV.pick(left) }; }
    var pos = [];
    for (j = 0; j < LEN; j++) { if (!green[j]) { pos.push(j); } }
    var p = pos.length ? TV.pick(pos) : 0;
    return { t: 'letter', v: target.charAt(p), pos: p };
  }
  function makeHint(kind, g, mode) {
    var d = hintData(g.answer, mode);
    if (kind === 'cat') { return { t: 'cat', v: d && d.cat ? d.cat : L('Существительное', 'A word') }; }
    if (kind === 'assoc') { return { t: 'assoc', v: d && d.assoc.length ? TV.pick(d.assoc) : '—' }; }
    return letterHint(norm(g.answer), g.guesses);
  }
  function cleanHints(list) {
    var out = [];
    if (!(list instanceof Array)) { return out; }
    for (var i = 0; i < list.length && out.length < HINT_KINDS.length; i++) {
      var h = list[i];
      if (h && h.t === HINT_KINDS[out.length] && typeof h.v === 'string' && h.v) {
        var c = { t: h.t, v: h.v };
        if (h.t === 'letter' && typeof h.pos === 'number' && h.pos >= 0 && h.pos < LEN) { c.pos = h.pos; }
        out.push(c);
      } else { break; }
    }
    return out;
  }
  function hintText(h) {
    if (h.t === 'letter') {
      if (EN) {
        var q = '“' + h.v.toUpperCase() + '”';
        return typeof h.pos === 'number' ? q + ' is letter ' + (h.pos + 1) : 'Has ' + q;
      }
      var Q = '«' + h.v.toUpperCase() + '»';
      return typeof h.pos === 'number' ? Q + ' — ' + (h.pos + 1) + '-я' : 'Есть ' + Q;
    }
    return h.t === 'assoc' ? h.v.charAt(0).toUpperCase() + h.v.slice(1) : h.v;
  }
  function hintLabel(h) { return h.t === 'letter' && typeof h.pos === 'number' ? L('Буква на месте', 'Letter in place') : HINT_NAMES[h.t]; }

  /* ---------------------------------------------------------- settings */
  var settings = TV.store.get('settings', null) || {};
  if (typeof settings.hc !== 'boolean') { settings.hc = false; }
  if (typeof settings.auto !== 'boolean') { settings.auto = true; }
  if (settings.season !== 'auto' && settings.season !== 'on' && settings.season !== 'off') { settings.season = 'auto'; }
  if (typeof settings.snow !== 'boolean') { settings.snow = true; }
  if (typeof settings.hints !== 'boolean') { settings.hints = true; }

  /* the New Year mode is offered from 1 December to 15 January, or always / never by setting */
  function seasonNow() {
    var d = new Date();
    return d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 15);
  }
  function festive() {
    if (!XMAS.length || settings.season === 'off') { return false; }
    return settings.season === 'on' || seasonNow();
  }
  function modeOf(m) { return m === 'daily' || m === 'xmas' ? m : 'free'; }

  /* light snowfall behind the content: a fixed set of flakes animated with transforms only */
  var snowEl = null;
  function snow(on) {
    var stage = document.querySelector('.tv-stage');
    if (on && settings.snow && stage) {
      if (!snowEl) {
        snowEl = document.createElement('div');
        snowEl.className = 'fl-snow';
        var r = TV.rng('five-letters-snow');
        for (var i = 0; i < 36; i++) {
          var f = document.createElement('i');
          var size = 6 + Math.floor(r() * 10);
          f.style.left = Math.floor(r() * 1900) + 'px';
          f.style.width = size + 'px';
          f.style.height = size + 'px';
          f.style.opacity = String(0.35 + r() * 0.5);
          f.style.webkitAnimationDuration = f.style.animationDuration = (9 + r() * 10).toFixed(1) + 's';
          f.style.webkitAnimationDelay = f.style.animationDelay = (-r() * 19).toFixed(1) + 's';
          f.className = i % 3 ? '' : 'fl-snow-b';
          snowEl.appendChild(f);
        }
      }
      if (snowEl.parentNode !== stage) { stage.insertBefore(snowEl, stage.firstChild); }
      document.documentElement.classList.add('fl-snowy');
    } else {
      if (snowEl && snowEl.parentNode) { snowEl.parentNode.removeChild(snowEl); }
      document.documentElement.classList.remove('fl-snowy');
    }
  }
  function festiveLook(on) {
    var cl = document.documentElement.classList;
    if (on) { cl.add('fl-xmas'); } else { cl.remove('fl-xmas'); }
    snow(on);
  }
  function applySettings() {
    var cl = document.documentElement.classList;
    if (settings.hc) { cl.add('fl-hc'); } else { cl.remove('fl-hc'); }
  }
  function saveSettings() { TV.store.set('settings', settings); applySettings(); }
  applySettings();

  /* ------------------------------------------------------------- stats */
  /* v2 (0.3.0) adds points (sum of scores), top (best score) and the "no hints" counters:
     clean (wins without hints), cleanStreak, cleanBest, lastCleanDay (daily) */
  var STATS_V = 2;
  function blankStats() {
    return { v: STATS_V, played: 0, wins: 0, streak: 0, best: 0, dist: [0, 0, 0, 0, 0, 0], lastWinDay: null,
             points: 0, top: 0, clean: 0, cleanStreak: 0, cleanBest: 0, lastCleanDay: null };
  }
  function fixStats(s) {
    var b = blankStats(), k, i;
    if (!s || typeof s !== 'object') { return b; }
    for (k in b) {
      if (k === 'v') { continue; }
      if (k === 'dist') {
        if (s.dist instanceof Array && s.dist.length === ROWS) { b.dist = s.dist.map(function (n) { return n > 0 ? Math.floor(n) : 0; }); }
      } else if (typeof s[k] === 'number' && s[k] >= 0) { b[k] = Math.floor(s[k]); }
    }
    if (s.v !== STATS_V) {
      /* saved before hints existed: every win was a win without hints, and its score follows from the attempt */
      b.points = 0; b.top = 0;
      for (i = 0; i < ROWS; i++) {
        b.points += b.dist[i] * BASE[i];
        if (b.dist[i] && BASE[i] > b.top) { b.top = BASE[i]; }
      }
      b.clean = b.wins; b.cleanStreak = b.streak; b.cleanBest = b.best; b.lastCleanDay = b.lastWinDay;
    }
    return b;
  }
  function loadStats() {
    var s = TV.store.get(K('stats'), null) || {};
    return { daily: fixStats(s.daily), free: fixStats(s.free), xmas: fixStats(s.xmas) };
  }
  function recordResult(mode, won, attempts, day, hintsUsed) {
    var all = loadStats(), st = all[mode];
    var pts = scoreFor(won, attempts, hintsUsed);
    st.played++;
    st.points += pts;
    if (pts > st.top) { st.top = pts; }
    if (won) {
      st.wins++;
      st.dist[attempts - 1]++;
      if (mode === 'daily') { st.streak = (st.lastWinDay === day - 1) ? st.streak + 1 : 1; st.lastWinDay = day; }
      else { st.streak++; }
      if (st.streak > st.best) { st.best = st.streak; }
    } else {
      st.streak = 0;
    }
    if (won && !hintsUsed) {
      st.clean++;
      if (mode === 'daily') { st.cleanStreak = (st.lastCleanDay === day - 1) ? st.cleanStreak + 1 : 1; st.lastCleanDay = day; }
      else { st.cleanStreak++; }
      if (st.cleanStreak > st.cleanBest) { st.cleanBest = st.cleanStreak; }
    } else {
      st.cleanStreak = 0;          /* a loss or a win with hints ends the "no hints" streak */
    }
    TV.store.set(K('stats'), all);
  }
  /* a daily streak is only alive if yesterday or today was won */
  function liveStreak(mode, st) {
    if (mode !== 'daily') { return st.streak; }
    if (st.lastWinDay === null || st.lastWinDay < TV.dayNumber() - 1) { return 0; }
    return st.streak;
  }
  function liveClean(mode, st) {
    if (mode !== 'daily') { return st.cleanStreak; }
    if (st.lastCleanDay === null || st.lastCleanDay < TV.dayNumber() - 1) { return 0; }
    return st.cleanStreak;
  }

  /* ------------------------------------------------------- saved games */
  function validGame(g) {
    if (!g || typeof g !== 'object' || !(g.guesses instanceof Array) || g.guesses.length > ROWS) { return false; }
    if (typeof g.answer !== 'string') { return false; }
    if (g.status !== 'playing' && g.status !== 'won' && g.status !== 'lost') { return false; }
    for (var i = 0; i < g.guesses.length; i++) {
      if (typeof g.guesses[i] !== 'string' || g.guesses[i].length !== LEN) { return false; }
    }
    return true;
  }
  function loadGame(mode) {
    var g = TV.store.get(K(mode), null);
    if (!validGame(g) || !isAnswer(g.answer, mode)) { return null; }
    if (mode === 'daily' && (g.day !== TV.dayNumber() || g.answer !== dailyWord(g.day))) { return null; }
    g.hints = cleanHints(g.hints);          /* games saved before 0.3.0 have none */
    return g;
  }
  function saveGame(mode, g) { TV.store.set(K(mode), g); }

  function openDaily() {
    var g = loadGame('daily');
    if (g && g.status !== 'playing') { TV.go('result', { mode: 'daily' }); return; }
    if (!g) {
      var day = TV.dayNumber();
      saveGame('daily', { day: day, answer: dailyWord(day), guesses: [], status: 'playing', hints: [] });
    }
    TV.go('game', { mode: 'daily' });
  }
  function newFree() { saveGame('free', { answer: freeWord(), guesses: [], status: 'playing', hints: [] }); }
  function openFree() {
    var g = loadGame('free');
    if (!g || g.status !== 'playing') { newFree(); }
    TV.go('game', { mode: 'free' });
  }
  function newXmas() { saveGame('xmas', { answer: xmasWord(), guesses: [], status: 'playing', hints: [] }); }
  function openXmas() {
    var g = loadGame('xmas');
    if (!g || g.status !== 'playing') { newXmas(); }
    TV.go('game', { mode: 'xmas' });
  }
  function newGame(mode) { if (mode === 'xmas') { newXmas(); } else { newFree(); } }
  function modeTitle(mode, g) {
    if (mode === 'daily') { return L('Слово дня ', 'Word of the day ') + dailyNo(g.day); }
    return mode === 'xmas' ? L('Новогоднее слово', 'Festive word') : L('Свободная игра', 'Free play');
  }

  /* ------------------------------------------------------------ helpers */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function untilMidnight() {
    var now = new Date();
    var next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    var s = Math.max(0, Math.round((next.getTime() - now.getTime()) / 1000));
    return pad2(Math.floor(s / 3600)) + ':' + pad2(Math.floor(s / 60) % 60) + ':' + pad2(s % 60);
  }
  function dailyNo(day) { return (EN ? '#' : '№ ') + (day + 1); }

  function tile(letter, state, size) {
    var t = TV.el('div', 'fl-tile' + (size ? ' fl-tile--' + size : '') + (state ? ' s-' + state : ''), letter || '');
    return t;
  }
  function tilesRow(word, states, size) {
    var row = TV.el('div', 'fl-rowline' + (size ? ' fl-rowline--' + size : ''));
    for (var i = 0; i < word.length; i++) { row.appendChild(tile(word.charAt(i), states ? states[i] : '', size)); }
    return row;
  }
  function menuTile(mark, title, sub, action, extra) {
    var t = TV.el('div', 'tv-tile tv-anim-rise' + (extra ? ' ' + extra : ''), [
      TV.el('div', 'tv-tile-mark', mark),
      TV.el('div', 'tv-tile-title', title),
      TV.el('div', 'tv-tile-sub', sub)
    ]);
    t.setAttribute('data-focus', '');
    t.setAttribute('data-action', action);
    t.setAttribute('data-id', action);
    return t;
  }
  function ordinal(n) { return n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'); }
  function attemptsText(n) { return EN ? 'on the ' + ordinal(n) + ' try' : 'с ' + n + '-й попытки'; }
  function continueText(g) { return L('Продолжить: попытка ', 'Continue: try ') + (g.guesses.length + 1) + L(' из ', ' of ') + ROWS; }
  function plural(n, one, few, many) {
    var t = n % 100, d = n % 10;
    if (t > 10 && t < 20) { return many; }
    return d === 1 ? one : (d >= 2 && d <= 4 ? few : many);
  }
  function pointsWord(n) { return EN ? (n === 1 ? 'point' : 'points') : plural(n, 'очко', 'очка', 'очков'); }
  function winsWord(n) { return EN ? (n === 1 ? 'win' : 'wins') : plural(n, 'победа', 'победы', 'побед'); }
  var SNOWFLAKE = '<svg viewBox="0 0 48 48" width="40" height="40" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" d="M24 24L24.0 4.0M24.0 12.0L19.5 6.6M24.0 12.0L28.5 6.6M24 24L41.3 14.0M34.4 18.0L36.8 11.4M34.4 18.0L41.3 19.2M24 24L41.3 34.0M34.4 30.0L41.3 28.8M34.4 30.0L36.8 36.6M24 24L24.0 44.0M24.0 36.0L28.5 41.4M24.0 36.0L19.5 41.4M24 24L6.7 34.0M13.6 30.0L11.2 36.6M13.6 30.0L6.7 28.8M24 24L6.7 14.0M13.6 18.0L6.7 19.2M13.6 18.0L11.2 11.4"/></svg>';

  /* ================================================================ home */
  TV.screen('home', {
    render: function (root) {
      var ui = TV.layout(root, {
        hints: [['◀ ▶ ▲ ▼', L('выбор', 'choose')], ['OK', L('открыть', 'open')], [L('Назад', 'Back'), L('выход', 'exit')]]
      });
      this.chip = TV.el('div', 'tv-chip', [L('Серия дней', 'Day streak'), TV.el('b', '', '0')], ui.right);

      var home = TV.el('div', 'fl-home', null, ui.body);
      var intro = TV.el('div', 'fl-home-intro', null, home);
      TV.el('div', 'tv-eyebrow', L('Угадай слово за шесть попыток', 'Guess the word in six tries'), intro);
      var logo = tilesRow(L('5букв', 'words'), ['c', 'a', 'p', 'a', 'c'], 'xl');
      logo.className += ' fl-logo tv-mt-2 tv-stagger';
      for (var i = 0; i < logo.children.length; i++) { logo.children[i].className += ' tv-anim-rise'; }
      intro.appendChild(logo);
      TV.el('p', 'tv-lead fl-home-lead', L('Загадано существительное из пяти букв. После каждой попытки буквы подскажут, насколько ты близко.',
        'A five-letter word is hidden. After every try the letters show how close you are.'), intro);
      var lrow = TV.el('div', 'tv-row fl-home-lang', null, intro);
      lrow.appendChild(langButton('fl-lang'));

      var fest = festive();
      this.festiveShown = fest;
      var menu = TV.el('div', 'fl-home-menu tv-stagger' + (fest ? ' is-festive' : ''), null, home);
      menu.setAttribute('data-wrap', '');

      var daily = TV.el('div', 'tv-tile fl-daily tv-anim-rise', null, menu);
      daily.setAttribute('data-focus', '');
      daily.setAttribute('data-autofocus', '');
      daily.setAttribute('data-action', 'daily');
      daily.setAttribute('data-id', 'daily');
      daily.setAttribute('data-nav-down', '[data-id="free"]');   /* wide tile: be predictable */
      daily.setAttribute('data-nav-up', '[data-id="how"]');
      var top = TV.el('div', 'fl-daily-top', null, daily);
      TV.el('div', 'tv-tile-mark', '№', top);
      this.dailyBadge = TV.el('div', 'fl-daily-badge', '', top);
      TV.el('div', 'tv-tile-title', L('Слово дня', fest ? 'Daily word' : 'Word of the day'), daily);   /* half-width tile in the season */
      this.dailySub = TV.el('div', 'tv-tile-sub', '', daily);

      this.xmasSub = null;
      if (fest) {
        var xt = TV.el('div', 'tv-tile fl-daily fl-xmas-tile tv-anim-rise', null, menu);
        xt.setAttribute('data-focus', '');
        xt.setAttribute('data-action', 'xmas');
        xt.setAttribute('data-id', 'xmas');
        xt.setAttribute('data-nav-down', '[data-id="stats"]');
        xt.setAttribute('data-nav-up', '[data-id="settings"]');
        var xtop = TV.el('div', 'fl-daily-top', null, xt);
        var xm = TV.el('div', 'tv-tile-mark fl-xmas-mark', null, xtop);
        xm.innerHTML = SNOWFLAKE;
        TV.el('div', 'fl-daily-badge fl-xmas-badge', L('Праздничный', 'Festive'), xtop);
        TV.el('div', 'tv-tile-title', L('Новогодний', 'Christmas'), xt);
        this.xmasSub = TV.el('div', 'tv-tile-sub', '', xt);
      }

      this.freeTile = menuTile('▶', L('Свободная игра', 'Free play'), '', 'free');
      menu.appendChild(this.freeTile);
      menu.appendChild(menuTile('▦', L('Статистика', 'Statistics'), L('Победы и серии', 'Wins and streaks'), 'stats'));
      menu.appendChild(menuTile('?', L('Как играть', 'How to play'), L('Правила за минуту', 'Rules in a minute'), 'how'));
      menu.appendChild(menuTile('●', L('Настройки', 'Settings'), L('Звук, цвета, язык', 'Sound, colours, language'), 'settings'));
    },

    onShow: function () {
      var self = this;
      if (self.festiveShown !== festive()) { TV.refresh(); return; }   /* setting or date changed */
      festiveLook(festive());
      self.update();
      TV.every(1000, function () { self.update(); });
    },

    update: function () {
      var day = TV.dayNumber();
      var g = loadGame('daily');
      var st = loadStats();
      this.chip.querySelector('b').textContent = String(liveStreak('daily', st.daily));
      var done = !!g && g.status !== 'playing';
      this.dailyBadge.textContent = this.festiveShown
        ? (done ? L('Через ', 'In ') + untilMidnight() : dailyNo(day))
        : (done ? L('Новое слово через ', 'New word in ') + untilMidnight() : L('Выпуск ', 'Puzzle ') + dailyNo(day));
      var sub;
      if (!g || (g.status === 'playing' && !g.guesses.length)) {
        sub = this.festiveShown ? L('Одно слово в день', 'One word a day') : L('Одно слово для всех и одна игра в день', 'One word for everyone, one game a day');
      } else if (g.status === 'playing') {
        sub = continueText(g);
      } else if (g.status === 'won') {
        sub = L('Угадано ', 'Solved ') + attemptsText(g.guesses.length) + (g.hints.length ? L(' · с подсказками', ' · with hints') : L(' · выпуск ', ' · puzzle ') + dailyNo(day));
      } else {
        sub = L('Не угадано · выпуск ', 'Not solved · puzzle ') + dailyNo(day);
      }
      this.dailySub.textContent = sub;
      var f = loadGame('free');
      this.freeTile.querySelector('.tv-tile-sub').textContent =
        (f && f.status === 'playing' && f.guesses.length)
          ? continueText(f)
          : L('Слова без ограничений', 'Unlimited words');
      if (this.xmasSub) {
        var x = loadGame('xmas');
        this.xmasSub.textContent = (x && x.status === 'playing' && x.guesses.length)
          ? continueText(x)
          : L('Зима и праздники', 'A festive surprise');
      }
    },

    actions: {
      daily: function () { openDaily(); },
      free: function () { openFree(); },
      xmas: function () { openXmas(); },
      stats: function () { TV.go('stats'); },
      how: function () { TV.go('how'); },
      settings: function () { TV.go('settings'); }
    }
  });

  /* ================================================================ game */
  var KEY_W = EN ? 94 : 76;   /* 12 Russian or 10 English keys fill the same 1066 px */
  var PITCH = KEY_W + 14;     /* key width + gap 14: used for the "sticky column" maths */

  TV.screen('game', {
    render: function (root, params) {
      var self = this;
      var mode = modeOf(params.mode);
      var g = loadGame(mode);
      if (!g || g.status !== 'playing') {          /* defensive: never show a dead board */
        if (mode !== 'daily') { newGame(mode); g = loadGame(mode); }
        else { var d = TV.dayNumber(); g = { day: d, answer: dailyWord(d), guesses: [], status: 'playing', hints: [] }; saveGame('daily', g); }
      }
      self.mode = mode;
      self.g = g;
      self.target = norm(g.answer);
      self.cur = '';
      self.reveal = null;         /* pending reveal animation */
      self.over = false;
      self.jumpFrom = null;
      self.msgTimer = null;
      self.keyState = {};

      self.hintsOn = settings.hints;
      var keyHints = [['◀ ▶ ▲ ▼', L('буква', 'letter')], ['OK', L('ввести', 'type')], [L('Назад', 'Back'), L('стереть / меню', 'delete / menu')],
                      ['A', L('стереть', 'delete'), 'red'], ['B', L('проверить', 'check'), 'green']];
      if (self.hintsOn) { keyHints.push(['C', L('подсказка', 'hint'), 'yellow']); }
      var ui = TV.layout(root, { sub: modeTitle(mode, g), hints: keyHints });
      self.steps = TV.el('div', 'tv-steps', null, ui.right);

      var game = TV.el('div', 'fl-game', null, ui.body);

      /* board */
      var board = TV.el('div', 'fl-board', null, game);
      self.rows = [];
      self.tiles = [];
      var r, c;
      for (r = 0; r < ROWS; r++) {
        var row = TV.el('div', 'fl-rowline', null, board);
        self.rows.push(row);
        self.tiles.push([]);
        for (c = 0; c < LEN; c++) { self.tiles[r].push(row.appendChild(tile('', ''))); }
      }

      /* status + keyboard */
      var side = TV.el('div', 'fl-side', null, game);
      var status = TV.el('div', 'fl-status', null, side);
      self.status = status;
      self.eyebrow = TV.el('div', 'tv-eyebrow', '', status);
      self.msg = TV.el('div', 'fl-msg', '', status);
      self.hintBox = TV.el('div', 'fl-hints', null, status);     /* opened hints replace the legend */
      var legend = TV.el('div', 'fl-legend', null, status);
      var items = [['c', L('на своём месте', 'right place')], ['p', L('есть, но не здесь', 'in the word, elsewhere')], ['a', L('нет в слове', 'not in the word')]];
      for (var k = 0; k < items.length; k++) {
        TV.el('div', 'fl-legend-item', [tile(EN ? 'abc'.charAt(k) : 'абв'.charAt(k), items[k][0], 's'), items[k][1]], legend);
      }

      var kb = TV.el('div', 'fl-kb' + (self.hintsOn ? ' has-hint' : '') + (EN ? ' fl-kb--en' : ''), null, side);
      self.keys = [];       /* rows of {el, x} */
      self.keyByLetter = {};
      for (r = 0; r < KB.length; r++) {
        var line = TV.el('div', 'fl-kbrow', null, kb);
        var off = (KB_COLS - KB[r].length) / 2 * PITCH;
        self.keys.push([]);
        for (c = 0; c < KB[r].length; c++) {
          var ch = KB[r].charAt(c);
          var key = TV.el('div', 'tv-key fl-key', ch, line);
          key.setAttribute('data-focus', '');
          key.setAttribute('data-silent', '');
          key.setAttribute('data-id', 'k-' + ch);
          key.setAttribute('data-letter', ch);
          key.addEventListener('click', (function (letter) { return function () { self.type(letter); }; })(ch));
          self.keys[r].push({ el: key, x: off + c * PITCH + KEY_W / 2, row: r, col: c });
          self.keyByLetter[ch] = self.keys[r][c];
        }
      }
      var acts = TV.el('div', 'fl-kbrow', null, kb);
      self.delKey = TV.el('div', 'tv-key fl-act', [TV.el('span', 'fl-cdot fl-cdot--red'), L('Стереть', 'Delete')], acts);
      self.goKey = TV.el('div', 'tv-key fl-act fl-act--go', [TV.el('span', 'fl-cdot fl-cdot--green'), L('Проверить', 'Check')], acts);
      self.delKey.setAttribute('data-focus', ''); self.delKey.setAttribute('data-silent', ''); self.delKey.setAttribute('data-id', 'k-del');
      self.goKey.setAttribute('data-focus', ''); self.goKey.setAttribute('data-silent', ''); self.goKey.setAttribute('data-id', 'k-go');
      self.delKey.addEventListener('click', function () { self.erase(); });
      self.goKey.addEventListener('click', function () { self.submit(); });
      self.hintKey = null;
      if (self.hintsOn) {
        /* to the right of «Проверить»: «Стереть» and «Проверить» stay neighbours, and every hint asks first */
        self.hintKey = TV.el('div', 'tv-key fl-act fl-act--hint', [TV.el('span', 'fl-cdot fl-cdot--yellow'), L('Подсказка', 'Hint')], acts);
        self.hintKey.setAttribute('data-focus', ''); self.hintKey.setAttribute('data-silent', ''); self.hintKey.setAttribute('data-id', 'k-hint');
        self.hintKey.addEventListener('click', function () { self.askHint(); });
        self.keys.push([
          { el: self.delKey, x: 170, row: 3, col: 0 },
          { el: self.goKey, x: 558, row: 3, col: 1 },
          { el: self.hintKey, x: 921, row: 3, col: 2 }
        ]);
      } else {
        self.keys.push([
          { el: self.delKey, x: 260, row: 3, col: 0 },
          { el: self.goKey, x: 806, row: 3, col: 1 }
        ]);
      }

      /* restore earlier guesses without animation */
      for (r = 0; r < g.guesses.length; r++) { self.paintRow(r, g.guesses[r], evaluate(g.guesses[r], self.target), true); }

      self.pos = self.keyByLetter[HOME_KEY];
      self.stickyX = self.pos.x;
      self.pos.el.setAttribute('data-autofocus', '');
      self.refreshRow();
      self.renderHints();
      self.idleMsg();
    },

    onShow: function () {
      festiveLook(this.mode === 'xmas');
      document.documentElement.classList.add('fl-ingame');      /* quieter snow over the board */
    },
    onHide: function () { document.documentElement.classList.remove('fl-ingame'); },

    /* ---------------------------------------------------------- drawing */
    paintRow: function (r, guess, marks, instant) {
      for (var c = 0; c < LEN; c++) {
        var t = this.tiles[r][c];
        t.textContent = guess.charAt(c);
        t.className = 'fl-tile s-' + marks[c] + (instant ? '' : ' fl-flip');
        this.markKey(guess.charAt(c), marks[c]);
      }
    },
    markKey: function (ch, mark) {
      var rank = { a: 1, p: 2, c: 3 };
      var old = this.keyState[ch];
      if (old && rank[old] >= rank[mark]) { return; }
      this.keyState[ch] = mark;
      var k = this.keyByLetter[ch];
      if (k) { k.el.classList.remove('s-a', 's-p', 's-c'); k.el.classList.add('s-' + mark); }
    },
    refreshRow: function () {
      var r = this.g.guesses.length, c;
      if (r < ROWS && !this.over) {
        for (c = 0; c < LEN; c++) {
          var t = this.tiles[r][c];
          var ch = this.cur.charAt(c);
          t.textContent = ch;
          t.className = 'fl-tile' + (ch ? ' is-filled' : '') + (c === this.cur.length ? ' is-cur' : '');
        }
      }
      if (this.cur.length === LEN) { this.goKey.classList.add('is-ready'); } else { this.goKey.classList.remove('is-ready'); }
      TV.clear(this.steps);
      for (c = 0; c < ROWS; c++) {
        TV.el('div', 'tv-step' + (c < this.g.guesses.length ? ' is-done' : (c === this.g.guesses.length && !this.over ? ' is-now' : '')), null, this.steps);
      }
      this.eyebrow.textContent = this.over ? L('Игра окончена', 'Game over') : L('Попытка ', 'Try ') + (Math.min(r, ROWS - 1) + 1) + L(' из ', ' of ') + ROWS;
    },
    setMsg: function (text, kind, sticky) {
      var self = this;
      if (self.msgTimer) { self.msgTimer.stop(); self.msgTimer = null; }
      self.msg.textContent = text;
      self.msg.className = 'fl-msg' + (kind ? ' fl-msg--' + kind : '');
      if (kind && !sticky) { self.msgTimer = TV.after(2600, function () { self.msgTimer = null; self.idleMsg(); }); }
    },
    idleMsg: function () {
      if (this.over) { return; }
      var n = this.cur.length, left = ROWS - this.g.guesses.length;
      var t;
      if (n === LEN) { t = L('Жми «Проверить»', 'Press “Check”'); }
      else if (n > 0) { t = EN ? (LEN - n) + ' more letter' + (LEN - n === 1 ? '' : 's') : 'Ещё ' + (LEN - n) + ' ' + (LEN - n === 1 ? 'буква' : (LEN - n < 5 ? 'буквы' : 'букв')); }
      else if (left === 1) { t = L('Последняя попытка', 'Last try'); }
      else if (!this.g.guesses.length) { t = L('Набери слово из пяти букв', 'Type a five-letter word'); }
      else { t = L('Набери следующее слово', 'Type your next word'); }
      this.setMsg(t, '');
    },
    shakeRow: function () {
      var row = this.rows[Math.min(this.g.guesses.length, ROWS - 1)];
      row.classList.remove('tv-anim-shake');
      void row.offsetWidth;
      row.classList.add('tv-anim-shake');
    },

    /* ------------------------------------------------------------ hints */
    renderHints: function () {
      var hs = this.g.hints, k;
      TV.clear(this.hintBox);
      for (k = 0; k < hs.length; k++) {
        var v = hintText(hs[k]);
        TV.el('div', 'fl-hint fl-hint--' + hs[k].t + (v.length > 14 ? ' is-long' : ''), [
          TV.el('div', 'fl-hint-label', (k + 1) + ' · ' + hintLabel(hs[k])),
          TV.el('div', 'fl-hint-value', v)
        ], this.hintBox);
      }
      if (hs.length) { this.status.classList.add('has-hints'); } else { this.status.classList.remove('has-hints'); }
      if (this.hintKey) {
        if (hs.length >= HINT_KINDS.length) { this.hintKey.classList.add('is-spent'); } else { this.hintKey.classList.remove('is-spent'); }
      }
      /* the letter from tier 3 is marked on the keyboard too */
      for (var ch in this.keyByLetter) { this.keyByLetter[ch].el.classList.remove('is-hinted'); }
      for (k = 0; k < hs.length; k++) {
        if (hs[k].t === 'letter' && this.keyByLetter[hs[k].v]) { this.keyByLetter[hs[k].v].el.classList.add('is-hinted'); }
      }
    },
    askHint: function () {
      var self = this, g = self.g;
      if (self.over || !self.hintsOn) { return; }
      self.flush();
      var k = g.hints.length;
      if (k >= HINT_KINDS.length) {
        TV.sfx('bad');
        self.setMsg(L('Все три подсказки уже открыты', 'All three hints are open'), 'bad');
        return;
      }
      var attempt = Math.min(g.guesses.length + 1, ROWS);
      var now = scoreFor(true, attempt, k), after = scoreFor(true, attempt, k + 1);
      var what = EN ? [
        'You will see the category of the word, such as “Animal” or “Food and drink”.',
        'You will see an association: a word that points to the answer without naming it.',
        'You will see one letter that is not on the board yet, without its place.'
      ][k] : [
        'Откроется категория слова — например, «Животное» или «Еда и напитки».',
        'Откроется ассоциация — слово, которое наводит на ответ, но не называет его.',
        'Откроется одна буква, которой ещё нет на доске, — без её места.'
      ][k];
      TV.dialog({
        title: L('Подсказка ', 'Hint ') + (k + 1) + L(' из 3 · −', ' of 3 · −') + HINT_COST[k] + L(' очков', ' points'),
        text: what + (after < now ? L(' Победа с этой попытки даст ' + after + ' очков вместо ' + now + '.',
                                      ' A win on this try will give ' + after + ' points instead of ' + now + '.')
                                  : L(' На очки это уже не повлияет: за победу меньше ' + FLOOR + ' не бывает.',
                                      ' It will not change your score: a win is never worth less than ' + FLOOR + '.')),
        buttons: [
          { label: L('Открыть', 'Show it'), primary: true, onPick: function () { self.addHint(); } },
          { label: L('Не надо', 'No, thanks') }
        ]
      });
    },
    addHint: function () {
      var g = this.g, k = g.hints.length;
      if (this.over || k >= HINT_KINDS.length) { return; }
      g.hints.push(makeHint(HINT_KINDS[k], g, this.mode));
      saveGame(this.mode, g);
      TV.sfx('ok');
      this.renderHints();
      var c = this.hintBox.children[k];
      if (c) { c.classList.add('tv-anim-rise'); }
      this.setMsg(L('Подсказка открыта: −', 'Hint opened: −') + HINT_COST[k] + L(' очков', ' points'), 'hint');
    },

    /* ------------------------------------------------------------ input */
    focusKey: function (k, silent) {
      this.pos = k;
      TV.focus(k.el, true);
      if (!silent) { TV.sfx('move'); }
    },
    nav: function (dir) {
      var row = this.pos.row, col = this.pos.col, line;
      if (dir === 'left' || dir === 'right') {
        line = this.keys[row];
        col = (col + (dir === 'left' ? line.length - 1 : 1)) % line.length;
        this.stickyX = line[col].x;
      } else {
        row = (row + (dir === 'up' ? this.keys.length - 1 : 1)) % this.keys.length;
        line = this.keys[row];
        var best = 0, bestD = 1e9;
        for (var i = 0; i < line.length; i++) {
          var d = Math.abs(line[i].x - this.stickyX);
          if (d < bestD - 0.01) { bestD = d; best = i; }
        }
        col = best;
      }
      this.jumpFrom = null;
      this.focusKey(this.keys[row][col]);
    },
    type: function (ch) {
      if (this.over) { return; }
      this.flush();
      /* a click (mouse while debugging) can activate a key the arrows did not reach: follow it */
      var k = this.keyByLetter[ch];
      if (k && TV.focused() === k.el) { this.pos = k; this.stickyX = k.x; }
      if (this.cur.length >= LEN) {
        TV.sfx('bad');
        this.setMsg(L('Уже пять букв — жми «Проверить»', 'Five letters already — press “Check”'), 'bad');
        return;
      }
      this.cur += ch;
      TV.sfx('ok');
      this.refreshRow();
      var t = this.tiles[this.g.guesses.length][this.cur.length - 1];
      t.classList.add('fl-pop');
      this.idleMsg();
      if (this.cur.length === LEN && settings.auto && TV.focused() !== this.goKey) {
        this.jumpFrom = this.pos;
        this.focusKey(this.keys[3][1], true);
      }
    },
    erase: function () {
      if (this.over) { return; }
      this.flush();
      if (!this.cur.length) { TV.sfx('bad'); this.idleMsg(); return; }
      this.cur = this.cur.slice(0, -1);
      TV.sfx('back');
      this.refreshRow();
      this.idleMsg();
      if (this.jumpFrom && TV.focused() === this.goKey) { this.focusKey(this.jumpFrom, true); }
      this.jumpFrom = null;
    },
    submit: function () {
      var self = this, g = self.g;
      if (self.over) { return; }
      self.flush();
      var word = self.cur;
      var problem = null;
      if (word.length < LEN) { problem = word.length ? L('Нужно пять букв', 'Five letters, please') : L('Сначала набери слово', 'Type a word first'); }
      else if (!VALID[word]) { problem = L('Такого слова нет в словаре', 'Not in the word list'); }
      else if (g.guesses.indexOf(word) >= 0) { problem = L('Это слово уже было', 'You tried that one'); }
      if (problem) {
        TV.sfx('bad');
        self.setMsg(problem, 'bad');
        self.shakeRow();
        return;
      }

      var r = g.guesses.length;
      var marks = evaluate(word, self.target);
      g.guesses.push(word);
      var won = word === self.target;
      if (won) { g.status = 'won'; } else if (g.guesses.length >= ROWS) { g.status = 'lost'; }
      saveGame(self.mode, g);
      if (g.status !== 'playing') {
        self.over = true;
        recordResult(self.mode, won, g.guesses.length, g.day, g.hints.length);
      }
      self.cur = '';
      self.jumpFrom = null;
      self.setMsg('', '');

      /* staged reveal; any key press finishes it at once (see flush) */
      var timers = [];
      var done = 0;
      function showTile(c) {
        var t = self.tiles[r][c];
        t.textContent = word.charAt(c);
        t.className = 'fl-tile s-' + marks[c] + ' fl-flip';
        self.markKey(word.charAt(c), marks[c]);
        done = c + 1;
      }
      for (var c = 0; c < LEN; c++) {
        timers.push(TV.after(c * 170, (function (i) { return function () { showTile(i); TV.sfx('tick'); }; })(c)));
      }
      timers.push(TV.after(LEN * 170 + 120, function () { self.reveal = null; self.afterReveal(r, won); }));
      self.reveal = {
        finish: function () {
          for (var i = 0; i < timers.length; i++) { timers[i].stop(); }
          for (var c2 = done; c2 < LEN; c2++) { showTile(c2); }
          self.reveal = null;
          self.afterReveal(r, won);
        }
      };
      if (!self.over) {
        self.refreshRow();
        self.focusKey(self.keyByLetter[HOME_KEY], true);
        self.stickyX = self.pos.x;
      } else {
        self.refreshRow();
      }
    },
    flush: function () { if (this.reveal) { this.reveal.finish(); } },
    afterReveal: function (r, won) {
      var self = this;
      if (!self.over) { self.idleMsg(); return; }
      if (won) {
        TV.sfx('win');
        self.setMsg((EN ? ['Genius!', 'Magnificent!', 'Brilliant!', 'Great!', 'Nice one!', 'Phew!'] : ['Гениально!', 'Великолепно!', 'Отлично!', 'Хорошо!', 'Неплохо!', 'Успел!'])[self.g.guesses.length - 1], 'good', true);
        for (var c = 0; c < LEN; c++) {
          self.tiles[r][c].className = 'fl-tile s-c fl-jump';
          self.tiles[r][c].style.animationDelay = (c * 70) + 'ms';
        }
      } else {
        TV.sfx('bad');
        self.setMsg(L('Попытки закончились', 'Out of tries'), 'bad', true);
      }
      self.toResult = TV.after(won ? 1500 : 1300, function () { self.finish(); });
    },
    finish: function () {
      if (this.toResult) { this.toResult.stop(); this.toResult = null; }
      TV.replace('result', { mode: this.mode, fresh: true });
    },

    leave: function () {
      var self = this, g = self.g;
      if (!g.guesses.length) { TV.back(); return; }        /* nothing to lose yet */
      var buttons = [{ label: L('Играть дальше', 'Keep playing'), primary: true }, { label: L('В меню', 'Menu'), onPick: function () { TV.back(); } }];
      if (self.mode !== 'daily') {
        buttons.push({
          label: L('Сдаться', 'Give up'), onPick: function () {
            g.status = 'lost'; g.gaveUp = true;
            saveGame(self.mode, g);
            recordResult(self.mode, false, g.guesses.length, null, g.hints.length);
            self.over = true;
            self.finish();
          }
        });
      }
      TV.dialog({
        title: L('Выйти из игры?', 'Leave the game?'),
        text: self.mode === 'daily'
          ? L('Слово дня сохранится: к нему можно вернуться сегодня до полуночи.', 'The word of the day is saved: you can come back to it until midnight.')
          : L('Игра сохранится, и ты сможешь её продолжить. Если сдаться, слово откроется, а игра засчитается как проигрыш.',
              'The game is saved and you can carry on later. If you give up, the word is revealed and the game counts as a loss.'),
        buttons: buttons
      });
    },

    onKey: function (key, ev) {
      var K = TV.KEY;
      if (this.over) {
        /* result is on its way: any decisive key skips the wait */
        this.flush();
        if (key === K.OK || key === K.BACK) { this.finish(); }
        return true;
      }
      /* the focus may have moved without the arrows (LG Magic Remote pointer hover): follow it */
      var fe = TV.focused();
      if (fe && this.pos && fe !== this.pos.el) {
        for (var sr = 0; sr < this.keys.length; sr++) {
          for (var sc = 0; sc < this.keys[sr].length; sc++) {
            if (this.keys[sr][sc].el === fe) { this.pos = this.keys[sr][sc]; this.stickyX = this.pos.x; this.jumpFrom = null; }
          }
        }
      }
      if (key === K.LEFT) { this.nav('left'); return true; }
      if (key === K.RIGHT) { this.nav('right'); return true; }
      if (key === K.UP) { this.nav('up'); return true; }
      if (key === K.DOWN) { this.nav('down'); return true; }
      if (key === K.OK) {
        /* handled here, not through the kit's click: the kit re-focuses the clicked element after the
           click listeners ran, which would undo the jump to «Проверить» / back to the centre key */
        var f = TV.focused();
        if (f === this.goKey) { this.submit(); }
        else if (f === this.delKey) { this.erase(); }
        else if (this.hintKey && f === this.hintKey) { this.askHint(); }
        else if (f && f.getAttribute('data-letter')) { this.type(f.getAttribute('data-letter')); }
        return true;
      }
      if (key === K.RED) { this.erase(); return true; }
      if (key === K.GREEN) { this.submit(); return true; }
      if (key === K.YELLOW && this.hintsOn) { this.askHint(); return true; }
      if (key === K.BACK) {
        if (this.cur.length) { this.erase(); } else { this.flush(); this.leave(); }
        return true;
      }
      /* a real keyboard (desktop testing, or one plugged into the TV) */
      if (ev && typeof ev.key === 'string' && ev.key.length === 1) {
        var ch = norm(ev.key);
        if (this.keyByLetter[ch]) { this.type(ch); return true; }
      }
      return false;
    }
  });

  /* =========================================================== statistics */
  function statsPanel(mode, nowAttempt, extra) {
    var st = loadStats()[mode];
    var box = TV.el('div', 'fl-statpanel');
    var row = TV.el('div', 'fl-stats', null, box);
    function stat(v, l) { TV.el('div', 'fl-stat', [TV.el('div', 'fl-stat-value', v), TV.el('div', 'fl-stat-label', l)], row); }
    stat(String(st.played), L('сыграно', 'played'));
    stat((st.played ? Math.round(st.wins / st.played * 100) : 0) + '%', L('побед', 'won'));
    stat(String(liveStreak(mode, st)), mode === 'daily' ? L('серия дней', 'day streak') : L('серия побед', 'win streak'));
    stat(String(st.best), L('рекорд', 'best'));

    if (extra) {
      var lines = TV.el('div', 'fl-statlines', null, box);
      TV.el('div', 'fl-statline', [L('Очки: ', 'Points: '), TV.el('b', '', String(st.played ? Math.round(st.points / st.played) : 0)), L(' в среднем за игру · лучший счёт ', ' per game on average · best score '),
        TV.el('b', '', String(st.top))], lines);
      TV.el('div', 'fl-statline', [L('Без подсказок: ', 'No hints: '), TV.el('b', '', String(st.clean)), ' ' + winsWord(st.clean) + L(' · серия ', ' · streak '),
        TV.el('b', '', String(liveClean(mode, st))), L(' · рекорд ', ' · best '), TV.el('b', '', String(st.cleanBest))], lines);
    }

    var dist = TV.el('div', 'fl-dist', null, box);
    TV.el('div', 'fl-dist-title', L('С какой попытки угадано', 'Solved on try'), dist);
    var max = 1, i;
    for (i = 0; i < ROWS; i++) { if (st.dist[i] > max) { max = st.dist[i]; } }
    for (i = 0; i < ROWS; i++) {
      var bar = TV.el('div', 'fl-bar' + (nowAttempt === i + 1 ? ' is-now' : '') + (st.dist[i] ? '' : ' is-zero'), null, dist);
      TV.el('div', 'fl-bar-n', String(i + 1), bar);
      var track = TV.el('div', 'fl-bar-track', null, bar);
      var fill = TV.el('div', 'fl-bar-fill', String(st.dist[i]), track);
      fill.style.width = (st.dist[i] ? Math.max(8, Math.round(st.dist[i] / max * 100)) : 0) + '%';
    }
    if (!st.wins) { TV.el('div', 'fl-dist-empty', L('Побед пока нет — полоски появятся после первой.', 'No wins yet — the bars appear after the first one.'), dist); }
    return box;
  }

  TV.screen('stats', {
    render: function (root, params) {
      var self = this;
      self.mode = (params && params.mode) || self.mode || 'daily';
      var ui = TV.layout(root, {
        sub: L('Статистика', 'Statistics'),
        hints: [['▲ ▼', L('режим', 'mode')], ['OK', L('показать', 'show')], [L('Назад', 'Back'), L('меню', 'menu')]]
      });
      var wrap = TV.el('div', 'fl-statscreen', null, ui.body);
      var tabs = TV.el('div', 'fl-tabs', null, wrap);
      tabs.setAttribute('data-wrap', 'y');
      TV.el('div', 'tv-eyebrow', L('Режим', 'Mode'), tabs);
      self.tabs = {};
      var defs = [['daily', L('Слово дня', 'Word of the day')], ['free', L('Свободная игра', 'Free play')]];
      if (festive() || loadStats().xmas.played) { defs.push(['xmas', L('Новогодний', 'Christmas')]); }
      if (self.mode === 'xmas' && defs.length < 3) { self.mode = 'daily'; }
      for (var i = 0; i < defs.length; i++) {
        var b = TV.el('div', 'tv-btn tv-btn--wide tv-btn--left fl-tab', defs[i][1], tabs);
        b.setAttribute('data-focus', '');
        b.setAttribute('data-id', 'tab-' + defs[i][0]);
        if (defs[i][0] === self.mode) { b.setAttribute('data-autofocus', ''); }
        b.addEventListener('click', (function (m) { return function () { self.show(m); }; })(defs[i][0]));
        b.addEventListener('tv:focus', (function (m) { return function () { self.show(m); }; })(defs[i][0]));
        self.tabs[defs[i][0]] = b;
      }
      self.holder = TV.el('div', 'fl-statpanel', null, wrap);
      self.show(self.mode);
    },
    onShow: function () { festiveLook(festive()); },
    show: function (mode) {
      this.mode = mode;
      for (var m in this.tabs) { if (m === mode) { this.tabs[m].classList.add('is-on'); } else { this.tabs[m].classList.remove('is-on'); } }
      TV.clear(this.holder);
      var p = statsPanel(mode, 0, true);
      while (p.firstChild) { this.holder.appendChild(p.firstChild); }
    }
  });

  /* =============================================================== result */
  TV.screen('result', {
    render: function (root, params) {
      var self = this;
      var mode = modeOf(params.mode);
      var g = loadGame(mode);
      if (!g || g.status === 'playing') { TV.el('div', '', '', root); TV.after(0, function () { TV.home(); }); return; }
      var won = g.status === 'won';
      var n = g.guesses.length;
      var target = norm(g.answer);
      self.mode = mode;

      var ui = TV.layout(root, {
        sub: modeTitle(mode, g),
        hints: [['◀ ▶', L('выбор', 'choose')], ['OK', L('открыть', 'open')], [L('Назад', 'Back'), L('меню', 'menu')]]
      });
      if (mode === 'daily') {
        self.clock = TV.el('b', '', untilMidnight());
        TV.el('div', 'tv-chip', [L('Новое слово через', 'New word in'), self.clock], ui.right);
      } else { self.clock = null; }

      var wrap = TV.el('div', 'fl-result', null, ui.body);
      var main = TV.el('div', 'fl-result-main tv-anim-rise', null, wrap);
      TV.el('div', 'tv-eyebrow', won ? L('Слово угадано', 'Solved') : (g.gaveUp ? L('Слово не угадано', 'Not solved') : L('Попытки закончились', 'Out of tries')), main);
      TV.el('h1', 'tv-h1 tv-mt-1',
        won ? (EN ? ['Genius!', 'Magnificent!', 'Brilliant!', 'Great!', 'Nice one!', 'Just in time!'] : ['Гениально!', 'Великолепно!', 'Отлично!', 'Хорошо!', 'Неплохо!', 'В последний момент!'])[n - 1] : L('Загадано было:', 'The word was:'), main);
      var word = tilesRow(g.answer, won ? ['c', 'c', 'c', 'c', 'c'] : null, 'l');
      word.className += ' tv-mt-2';
      if (!won) { for (var w = 0; w < word.children.length; w++) { word.children[w].className += ' is-filled'; } }
      main.appendChild(word);
      if (mode === 'xmas' && XMAS_NOTES[g.answer]) {
        TV.el('div', 'fl-xmas-note tv-mt-2', XMAS_NOTES[g.answer], main);
      }

      var pathRow = TV.el('div', 'fl-result-path', null, main);
      var path = TV.el('div', 'fl-path', null, pathRow);
      for (var r = 0; r < n; r++) {
        var marks = evaluate(g.guesses[r], target);
        var line = TV.el('div', 'fl-rowline fl-rowline--s', null, path);
        for (var c = 0; c < LEN; c++) { line.appendChild(tile('', marks[c], 'dot')); }
      }
      var note = TV.el('div', 'fl-result-note', null, pathRow);
      var st = loadStats()[mode];
      var nh = g.hints.length;
      if (won) {
        note.appendChild(TV.el('div', '', [L('Угадано ', 'Solved '), TV.el('b', '', attemptsText(n)), '.']));
        var s = liveStreak(mode, st);
        if (s > 1) { note.appendChild(TV.el('div', '', [(mode === 'daily' ? L('Серия дней: ', 'Day streak: ') : L('Побед подряд: ', 'Wins in a row: ')), TV.el('b', '', String(s)), (s === st.best ? L(' — твой рекорд!', ' — your best!') : '')])); }
        else { note.appendChild(TV.el('div', '', L('Начало новой серии.', 'A new streak begins.'))); }
        var cs = liveClean(mode, st);
        if (!nh && cs > 1) { note.appendChild(TV.el('div', '', [L('Без подсказок подряд: ', 'No-hint wins in a row: '), TV.el('b', '', String(cs))])); }
      } else {
        note.appendChild(TV.el('div', '', n ? [L('Попыток: ', 'Tries: '), TV.el('b', '', String(n)), L(' из ', ' of ') + ROWS + '.'] : L('Ни одной попытки.', 'Not a single try.')));
        note.appendChild(TV.el('div', '', mode === 'daily' ? L('Завтра будет новое слово.', 'A new word comes tomorrow.') : L('Следующее слово обязательно получится.', 'You will get the next one.')));
      }

      var btns = TV.el('div', 'tv-row tv-mt-3', null, main);
      if (mode === 'xmas') {
        btns.appendChild(TV.button(L('Ещё новогоднее', 'Another festive word'), function () { newXmas(); TV.replace('game', { mode: 'xmas' }); }, 'tv-btn--primary', { autofocus: true, id: 'again' }));
      } else if (mode === 'free') {
        btns.appendChild(TV.button(L('Ещё слово', 'Another word'), function () { newFree(); TV.replace('game', { mode: 'free' }); }, 'tv-btn--primary', { autofocus: true, id: 'again' }));
      } else {
        btns.appendChild(TV.button(L('Свободная игра', 'Free play'), function () {
          var f = loadGame('free');
          if (!f || f.status !== 'playing') { newFree(); }
          TV.replace('game', { mode: 'free' });
        }, 'tv-btn--primary', { autofocus: true, id: 'free' }));
      }
      btns.appendChild(TV.button(L('В меню', 'Menu'), function () { TV.back(); }, '', { id: 'menu' }));

      var side = TV.el('div', 'fl-result-side tv-anim-rise', null, wrap);
      var pts = scoreFor(won, n, nh);
      var sc = TV.el('div', 'fl-score' + (won ? '' : ' is-zero'), null, side);
      TV.el('div', 'fl-score-num', [TV.el('b', '', String(pts)), ' ' + pointsWord(pts)], sc);
      var why = TV.el('div', 'fl-score-why', null, sc);
      if (won) {
        TV.el('div', '', BASE[n - 1] + ' ' + pointsWord(BASE[n - 1]) + (EN ? ' for the ' + ordinal(n) + ' try' : ' за ' + n + '-ю попытку'), why);
        if (nh) {
          var cut = BASE[n - 1] - pts;
          /* the deduction actually made: a win never drops below FLOOR, so the sum always adds up */
          TV.el('div', 'fl-score-cut', '−' + cut + (EN ? (nh === 1 ? ' for a hint' : ' for hints') : ' за ' + (nh === 1 ? 'подсказку' : 'подсказки')), why);
        }
      } else {
        TV.el('div', '', L('Очки даются только за победу', 'Points are only for a win'), why);
      }
      TV.el('div', 'fl-badge' + (nh ? ' fl-badge--hint' : ' fl-badge--clean'),
        nh ? L('С подсказками: ', 'Hints used: ') + nh : L('Без подсказок', 'No hints'), why);
      var panel = statsPanel(mode, won ? n : 0);
      side.appendChild(panel);

      self.fresh = !!params.fresh;
    },
    onShow: function () {
      var self = this;
      festiveLook(self.mode === 'xmas');
      if (self.clock) { TV.every(1000, function () { self.clock.textContent = untilMidnight(); }); }
    }
  });

  /* ========================================================== how to play */
  TV.screen('how', {
    onShow: function () { festiveLook(festive()); },
    render: function (root) {
      var ui = TV.layout(root, {
        sub: L('Как играть', 'How to play'),
        hints: [['◀ ▶', L('выбор', 'choose')], ['OK', L('открыть', 'open')], [L('Назад', 'Back'), L('меню', 'menu')]]
      });
      var wrap = TV.el('div', 'fl-how', null, ui.body);
      var text = TV.el('div', 'fl-how-text', null, wrap);
      TV.el('h1', 'tv-h2', L('Шесть попыток на одно слово', 'Six tries for one word'), text);
      var ol = TV.el('ol', '', null, text);
      function li(parts) { TV.el('li', '', parts, ol); }
      if (EN) {
        li(['Use the arrows and ', TV.el('b', '', 'OK'), ' to type any five-letter word, then press “Check”.']);
        li(['The tiles change to show which letters are in the hidden word.']);
        li([TV.el('b', '', 'Back'), ' deletes a letter. The red remote key deletes, the green one checks.']);
        li(['Stuck? A ', TV.el('b', '', 'Hint'), ' (yellow key): first the category, then an association, then a letter. Each one costs points.']);
      } else {
        li(['Набери стрелками и ', TV.el('b', '', 'OK'), ' любое существительное из пяти букв и нажми «Проверить».']);
        li(['Буквы изменят вид и подскажут, что есть в загаданном слове.']);
        li([TV.el('b', '', 'Назад'), ' стирает букву. Красная кнопка пульта — стереть, зелёная — проверить.']);
        li(['Буквы «ё» на клавиатуре нет — набирай ', TV.el('b', '', '«е»'), '.']);
        li(['Застрял? ', TV.el('b', '', 'Подсказка'), ' (жёлтая кнопка): категория, потом ассоциация, потом буква. Каждая отнимает очки у победы.']);
      }
      var row = TV.el('div', 'tv-row fl-how-btns', null, text);
      row.appendChild(TV.button(L('Слово дня', 'Word of the day'), function () { TV.back(); openDaily(); }, 'tv-btn--primary', { autofocus: true, id: 'play' }));
      row.appendChild(TV.button(L('Понятно', 'Got it'), function () { TV.back(); }, '', { id: 'ok' }));

      var demo = TV.el('div', 'fl-how-demo tv-anim-rise', null, wrap);
      TV.el('div', 'tv-eyebrow', L('Пример: загадано слово «песня»', 'Example: the hidden word is “heart”'), demo);
      var ex = EN ? tilesRow('house', evaluate('house', 'heart')) : tilesRow('поезд', evaluate('поезд', 'песня'));
      ex.className += ' tv-mt-2';
      demo.appendChild(ex);
      var states = TV.el('div', 'fl-how-states', null, demo);
      function st(letter, mark, title, sub) {
        TV.el('div', 'fl-how-state', [tile(letter, mark, 's'), TV.el('span', '', [TV.el('b', '', title), sub])], states);
      }
      if (EN) {
        st('h', 'c', 'Square: right letter, right place', '“H” really is the first letter');
        st('e', 'p', 'Circle: in the word, but not here', '“E” is in the word, just not fifth');
        st('o', 'a', 'Dark: not in the word', 'No need for “O”, “U” or “S”');
      } else {
        st('п', 'c', 'Квадрат: буква на своём месте', '«П» стоит в слове первой');
        st('е', 'p', 'Круг: буква есть, но не здесь', '«Е» в слове есть, только не третья');
        st('о', 'a', 'Тёмная: такой буквы нет', '«О», «З» и «Д» больше не нужны');
      }
    }
  });

  /* ============================================================= settings */
  TV.screen('settings', {
    onShow: function () { festiveLook(festive()); },
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, {
        sub: L('Настройки', 'Settings'),
        hints: [['▲ ▼', L('выбор', 'choose')], ['OK', L('изменить', 'change')], [L('Назад', 'Back'), L('меню', 'menu')]]
      });
      var wrap = TV.el('div', 'fl-set', null, ui.body);
      var list = TV.el('div', 'fl-set-list', null, wrap);
      list.setAttribute('data-wrap', 'y');

      function item(id, label, noteFn, onPick, autofocus) {
        var note = TV.el('span', 'tv-btn-note', noteFn());
        var b = TV.el('div', 'tv-btn tv-btn--wide tv-btn--left', [label, note], list);
        b.setAttribute('data-focus', '');
        b.setAttribute('data-id', id);
        if (autofocus) { b.setAttribute('data-autofocus', ''); }
        b.addEventListener('click', function () { onPick(); note.textContent = noteFn(); self.preview(); });
        return b;
      }
      var ON = L('Включён', 'On'), OFF = L('Выключен', 'Off'), ONS = L('Включены', 'On'), OFFS = L('Выключены', 'Off');
      item('sound', L('Звук', 'Sound'), function () { return TV.sound() ? ON : OFF; },
        function () { TV.sound(!TV.sound()); }, true);
      item('hc', L('Контрастные цвета', 'High-contrast colours'), function () { return settings.hc ? ONS : OFFS; },
        function () { settings.hc = !settings.hc; saveSettings(); });
      item('auto', L('Автопереход к «Проверить»', 'Jump to “Check”'), function () { return settings.auto ? ON : OFF; },
        function () { settings.auto = !settings.auto; saveSettings(); });
      item('hints', L('Подсказки', 'Hints'), function () { return settings.hints ? ONS : OFFS; },
        function () { settings.hints = !settings.hints; saveSettings(); });
      var SEASON = { auto: L('Авто: 1 дек — 15 янв', 'Auto: 1 Dec – 15 Jan'), on: L('Всегда', 'Always'), off: OFF };
      item('season', L('Новогодний режим', 'Christmas mode'), function () { return SEASON[settings.season]; }, function () {
        settings.season = { auto: 'on', on: 'off', off: 'auto' }[settings.season];
        saveSettings();
        festiveLook(festive());
      });
      item('snow', L('Снег', 'Snow'), function () { return settings.snow ? L('Идёт', 'Falling') : OFF; }, function () {
        settings.snow = !settings.snow;
        saveSettings();
        festiveLook(festive());
      });
      item('reset', L('Сбросить статистику', 'Reset statistics'), function () { return ''; }, function () {
        TV.dialog({
          title: L('Сбросить статистику?', 'Reset statistics?'),
          text: L('Победы, серии, очки и распределение попыток во всех режимах обнулятся. Сегодняшнее слово дня останется сыгранным.',
                  'Wins, streaks, points and the tries chart of every English mode go back to zero. Today’s word stays played.'),
          buttons: [
            { label: L('Оставить', 'Keep'), primary: true },
            { label: L('Сбросить', 'Reset'), onPick: function () { TV.store.remove(K('stats')); TV.toast(L('Статистика сброшена', 'Statistics reset')); } }
          ]
        });
      });
      /* last row, so Up from the first row reaches it at once */
      item('lang', L('Язык', 'Language'), function () { return EN ? 'English' : 'Русский'; }, switchLang);

      self.side = TV.el('div', 'fl-set-side', null, wrap);
      self.preview();
    },
    preview: function () {
      TV.clear(this.side);
      TV.el('div', 'tv-eyebrow', settings.hc ? L('Контрастные цвета', 'High-contrast colours') : L('Обычные цвета', 'Normal colours'), this.side);
      var states = TV.el('div', 'fl-how-states', null, this.side);
      function st(letter, mark, title) {
        TV.el('div', 'fl-how-state', [tile(letter, mark), TV.el('span', '', [TV.el('b', '', title)])], states);
      }
      st(L('а', 'a'), 'c', L('На своём месте', 'Right place'));
      st(L('б', 'b'), 'p', L('Есть, но не здесь', 'In the word, elsewhere'));
      st(L('в', 'c'), 'a', L('Нет в слове', 'Not in the word'));
      TV.el('p', 'tv-small tv-dim fl-home-lead', L('Состояния отличаются ещё и формой: квадрат, круг, тёмная плитка. Контрастные цвета помогут, если зелёный и жёлтый на твоём экране похожи. После пятой буквы курсор сам встаёт на «Проверить» — это можно отключить.',
        'The states differ in shape too: square, circle, dark tile. High-contrast colours help if green and yellow look alike on your screen. After the fifth letter the cursor jumps to “Check” by itself — you can turn that off.'), this.side);
    }
  });

  /* test / debugging hooks (read-only helpers, no effect on the game) */
  window.FiveLetters = {
    dailyWord: dailyWord,
    evaluate: evaluate,
    norm: norm,
    isValid: function (w) { return !!VALID[norm(w)]; },
    score: scoreFor,
    letterHint: letterHint,
    hintData: hintData,
    lang: LANG,
    keyboard: KB,
    answers: ANSWERS,
    xmas: XMAS,
    festive: festive
  };

  TV.go('home');
})();
