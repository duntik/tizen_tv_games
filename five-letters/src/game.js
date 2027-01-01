/* «5 букв» / Five Letters — Wordle for the TV remote, Russian and English. Built on tvkit. ES5 only.
   1.2.0: words of 4 to 8 letters and five more modes — hard mode, several words at once (two or four boards),
   the evil word (it dodges your guesses), against the clock and a duel for 2–6 players (duel.js, phones optional).
   The rules without the screen live in engine.js (window.FLE). */
(function () {
  'use strict';

  /* ------------------------------------------------------------- language (kit 1.3)
     TV.lang is 'en' (default on first launch) or 'ru'; the choice is kept by the kit in localStorage 'tv.lang'. */
  var LANG = TV.lang === 'ru' ? 'ru' : 'en';
  var EN = LANG === 'en';
  var L = TV.L;
  var E = window.FLE;
  function switchLang() { TV.setLang(EN ? 'ru' : 'en'); }

  var ROWS = 6;          /* the classic game */
  var LEN = 5;           /* the daily word, the festive words and the hints are five letters */
  var LENGTHS = E.LENGTHS;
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
  var norm = E.norm;

  var ENW = window.FIVE_EN || { answers: [], packed: '', xmas: [], notes: {}, cats: {}, xcats: {}, hints: {}, xhints: {} };
  var ANSWERS = EN ? ENW.answers : FIVE_ANSWERS.words;          /* display spelling, may contain ё */
  var XMAS = EN ? ENW.xmas : ((window.FIVE_XMAS && FIVE_XMAS.words) || []);      /* seasonal words */
  var XMAS_NOTES = EN ? ENW.notes : ((window.FIVE_XMAS && FIVE_XMAS.notes) || {});

  /* the lists of one word length: {answers, valid}; five letters = the original lists (+ the festive words) */
  function lists(n) {
    if (n === LEN) { return E.makeLists(LANG + '5', ANSWERS, EN ? ENW.packed : FIVE_GUESSES.packed, LEN, XMAS); }
    var d = window.FIVE_LEN && FIVE_LEN[LANG] && FIVE_LEN[LANG][String(n)];
    return E.makeLists(LANG + n, d ? d.answers : [], d ? d.packed : '', n);
  }
  function hasLen(n) { return LENGTHS.indexOf(n) >= 0 && lists(n).answers.length > 0; }

  var dailyOrder = null;
  function dailyWord(day) {
    if (!dailyOrder) { dailyOrder = TV.shuffle(ANSWERS, TV.rng(DAILY_SEED)); }
    var n = dailyOrder.length;
    return dailyOrder[((day % n) + n) % n];
  }

  function inList(list, word) {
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

  /* a random answer of that length, never one of the last 300 (kept per length; five letters keep 'recent') */
  function recentKey(n) { return K(n === LEN ? 'recent' : 'recent' + n); }
  function freeWord(n) {
    n = n || LEN;
    var list = lists(n).answers;
    var recent = TV.store.get(recentKey(n), []);
    if (!(recent instanceof Array)) { recent = []; }
    var w, tries = 0;
    do { w = TV.pick(list); tries++; } while (recent.indexOf(w) >= 0 && tries < 50);
    remember(n, [w]);
    return w;
  }
  function remember(n, words) {
    var recent = TV.store.get(recentKey(n), []);
    if (!(recent instanceof Array)) { recent = []; }
    for (var i = 0; i < words.length; i++) { if (recent.indexOf(words[i]) < 0) { recent.push(words[i]); } }
    while (recent.length > Math.min(300, Math.floor(lists(n).answers.length / 2))) { recent.shift(); }
    TV.store.set(recentKey(n), recent);
  }

  var evaluate = E.evaluate;

  /* ------------------------------------------------------------- modes
     A mode id names one kind of game and its settings; it is also the name of its saved game (K(slot)).
       daily · free · xmas                the classic game, five letters (as before 1.2.0)
       free4 free6 free7 free8            the classic game with other word lengths
       multi2-N · multi4-N                two or four words at once (Dordle / Quordle), 7 or 9 tries
       evilN                              the evil word (Absurdle): no word is chosen until it is cornered, 8 tries
       speedN                             against the clock: as many words as possible in 3 minutes
       duel                               2–6 players take turns on one board (duel.js) */
  var SPEED_MS = 3 * 60 * 1000;
  var EVIL_ROWS = 8;
  function spec(m) {
    m = String(m || 'free');
    var x, n;
    if (m === 'daily' || m === 'xmas' || m === 'free') {
      return { id: m, kind: 'classic', len: LEN, rows: ROWS, slot: m, stats: m, hints: true, hard: true, boards: 1 };
    }
    if ((x = /^free([4-8])$/.exec(m))) {
      n = +x[1];
      if (n === LEN || !hasLen(n)) { return spec('free'); }
      return { id: m, kind: 'classic', len: n, rows: ROWS, slot: m, stats: m, hints: true, hard: true, boards: 1 };
    }
    if ((x = /^multi([24])-([4-8])$/.exec(m)) && hasLen(+x[2])) {
      return { id: m, kind: 'multi', len: +x[2], boards: +x[1], rows: +x[1] + 5, slot: m, stats: 'multi' + x[1], hints: false, hard: false };
    }
    if ((x = /^evil([4-8])$/.exec(m)) && hasLen(+x[1])) {
      return { id: m, kind: 'evil', len: +x[1], rows: EVIL_ROWS, slot: m, stats: 'evil', hints: false, hard: true, boards: 1 };
    }
    if ((x = /^speed([4-8])$/.exec(m)) && hasLen(+x[1])) {
      return { id: m, kind: 'speed', len: +x[1], rows: ROWS, slot: m, stats: 'speed', hints: false, hard: true, boards: 1 };
    }
    if (m === 'duel' && FL.duel) {
      var d = FL.duel.state();
      var dl = d && d.len ? d.len : 5;
      return { id: 'duel', kind: 'duel', len: dl, rows: ROWS, slot: null, stats: null, hints: false, hard: false, boards: 1 };
    }
    return spec('free');
  }
  function freeId(n) { return n === LEN || !hasLen(n) ? 'free' : 'free' + n; }
  function modeId(kind, n) {
    if (kind === 'classic') { return freeId(n); }
    if (kind === 'multi2' || kind === 'multi4') { return kind + '-' + n; }
    return kind + n;
  }

  /* ------------------------------------------------------------- hints
     Three tiers, opened one after another, each costs points from a future win:
       1 «Категория»  — a broad category (Животное, Еда и напитки…; festive words have their own set)
       2 «Ассоциация» — one oblique association, never the same root (picked from 2–3 written per word)
       3 «Буква»      — a letter that is in the word and not found yet, without its place;
                        when every letter is already found: one position instead.
     Words of other lengths (1.2.0) have no written hints: their three tiers are three letters.
     Score of a win: BASE[attempt] minus the hints taken (100, +150, +200), never below FLOOR. Loss = 0. */
  var HINTS = EN ? { cats: ENW.cats, xcats: ENW.xcats, words: ENW.hints, xmas: ENW.xhints }
                 : (window.FIVE_HINTS || { cats: {}, xcats: {}, words: {}, xmas: {} });
  var HINT_KINDS = ['cat', 'assoc', 'letter'];
  var LETTER_KINDS = ['letter', 'letter', 'letter'];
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
  function hintKinds(sp, g) {
    return sp.len === LEN && hintData(g.answer, sp.slot) ? HINT_KINDS : LETTER_KINDS;
  }
  /* tier 3: a letter of the word that no attempt has shown yet (yellow or green) nor an earlier hint; else one position */
  function letterHint(target, guesses, given) {
    var found = {}, green = {}, i, j, m, ch, n = target.length;
    for (i = 0; i < guesses.length; i++) {
      m = evaluate(guesses[i], target);
      for (j = 0; j < n; j++) {
        if (m[j] !== 'a') { found[guesses[i].charAt(j)] = 1; }
        if (m[j] === 'c') { green[j] = 1; }
      }
    }
    given = given || [];
    for (i = 0; i < given.length; i++) {
      if (given[i].t === 'letter') {
        if (typeof given[i].pos === 'number') { green[given[i].pos] = 1; } else { found[given[i].v] = 1; }
      }
    }
    var left = [];
    for (j = 0; j < n; j++) {
      ch = target.charAt(j);
      if (!found[ch] && left.indexOf(ch) < 0) { left.push(ch); }
    }
    if (left.length) { return { t: 'letter', v: TV.pick(left) }; }
    var pos = [];
    for (j = 0; j < n; j++) { if (!green[j]) { pos.push(j); } }
    var p = pos.length ? TV.pick(pos) : 0;
    return { t: 'letter', v: target.charAt(p), pos: p };
  }
  function makeHint(kind, g, mode) {
    var d = hintData(g.answer, mode);
    if (kind === 'cat') { return { t: 'cat', v: d && d.cat ? d.cat : L('Существительное', 'A word') }; }
    if (kind === 'assoc') { return { t: 'assoc', v: d && d.assoc.length ? TV.pick(d.assoc) : '—' }; }
    return letterHint(norm(g.answer), g.guesses, g.hints);
  }
  function cleanHints(list, kinds, n) {
    var out = [];
    kinds = kinds || HINT_KINDS;
    n = n || LEN;
    if (!(list instanceof Array)) { return out; }
    for (var i = 0; i < list.length && out.length < kinds.length; i++) {
      var h = list[i];
      if (h && h.t === kinds[out.length] && typeof h.v === 'string' && h.v) {
        var c = { t: h.t, v: h.v };
        if (h.t === 'letter' && typeof h.pos === 'number' && h.pos >= 0 && h.pos < n) { c.pos = h.pos; }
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
  if (typeof settings.hard !== 'boolean') { settings.hard = false; }                      /* 1.2.0 */
  if (LENGTHS.indexOf(settings.len) < 0 || !hasLen(settings.len)) { settings.len = LEN; }  /* 1.2.0: word length of the other modes */

  /* the New Year mode is offered from 1 December to 15 January, or always / never by setting */
  function seasonNow() {
    var d = new Date();
    return d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 15);
  }
  function festive() {
    if (!XMAS.length || settings.season === 'off') { return false; }
    return settings.season === 'on' || seasonNow();
  }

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
     clean (wins without hints), cleanStreak, cleanBest, lastCleanDay (daily).
     1.2.0 adds buckets for the other lengths and modes; their `dist` has one bar per try of that mode. */
  var STATS_V = 2;
  var BUCKETS = { daily: ROWS, free: ROWS, xmas: ROWS, free4: ROWS, free6: ROWS, free7: ROWS, free8: ROWS,
                  multi2: 7, multi4: 9, evil: EVIL_ROWS };
  function zeros(n) { var a = []; for (var i = 0; i < n; i++) { a.push(0); } return a; }
  function blankStats(rows) {
    return { v: STATS_V, played: 0, wins: 0, streak: 0, best: 0, dist: zeros(rows || ROWS), lastWinDay: null,
             points: 0, top: 0, clean: 0, cleanStreak: 0, cleanBest: 0, lastCleanDay: null };
  }
  function fixStats(s, rows) {
    rows = rows || ROWS;
    var b = blankStats(rows), k, i;
    if (!s || typeof s !== 'object') { return b; }
    for (k in b) {
      if (k === 'v') { continue; }
      if (k === 'dist') {
        if (s.dist instanceof Array && s.dist.length === rows) { b.dist = s.dist.map(function (n) { return n > 0 ? Math.floor(n) : 0; }); }
      } else if (typeof s[k] === 'number' && s[k] >= 0) { b[k] = Math.floor(s[k]); }
    }
    if (s.v !== STATS_V && rows === ROWS) {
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
    var s = TV.store.get(K('stats'), null) || {}, out = {};
    for (var k in BUCKETS) { out[k] = fixStats(s[k], BUCKETS[k]); }
    return out;
  }
  function recordResult(mode, won, attempts, day, hintsUsed) {
    var all = loadStats(), st = all[mode];
    if (!st) { return; }
    var pts = st.dist.length === ROWS ? scoreFor(won, attempts, hintsUsed) : 0;
    st.played++;
    st.points += pts;
    if (pts > st.top) { st.top = pts; }
    if (won) {
      st.wins++;
      if (attempts >= 1 && attempts <= st.dist.length) { st.dist[attempts - 1]++; }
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
  /* against the clock: runs, words found in all, the best run per length */
  function loadSpeed() {
    var s = TV.store.get(K('speed-stats'), null) || {};
    var out = { runs: s.runs > 0 ? Math.floor(s.runs) : 0, words: s.words > 0 ? Math.floor(s.words) : 0, best: {} };
    for (var i = 0; i < LENGTHS.length; i++) { var b = s.best && s.best[LENGTHS[i]]; out.best[LENGTHS[i]] = b > 0 ? Math.floor(b) : 0; }
    return out;
  }
  function recordSpeed(len, solved) {
    var s = loadSpeed(), rec = solved > s.best[len];
    s.runs++; s.words += solved;
    if (rec) { s.best[len] = solved; }
    TV.store.set(K('speed-stats'), s);
    return rec;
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
  function strings(a, n, max) {
    if (!(a instanceof Array) || a.length > max) { return false; }
    for (var i = 0; i < a.length; i++) { if (typeof a[i] !== 'string' || a[i].length !== n) { return false; } }
    return true;
  }
  function okStatus(s) { return s === 'playing' || s === 'won' || s === 'lost'; }
  function validGame(g, sp) {
    if (!g || typeof g !== 'object') { return false; }
    if (sp.kind === 'speed') {
      if (!(g.words instanceof Array) || !g.words.length || typeof g.leftMs !== 'number') { return false; }
      if (g.status !== 'playing' && g.status !== 'over') { return false; }
      for (var i = 0; i < g.words.length; i++) {
        var w = g.words[i];
        if (!w || typeof w.answer !== 'string' || norm(w.answer).length !== sp.len || !strings(w.guesses, sp.len, ROWS) || !okStatus(w.status)) { return false; }
      }
      return true;
    }
    if (!okStatus(g.status) || !strings(g.guesses, sp.len, sp.rows)) { return false; }
    if (sp.kind === 'multi') { return g.answers instanceof Array && g.answers.length === sp.boards && strings(g.answers.map(norm), sp.len, sp.boards); }
    if (sp.kind === 'evil') { return g.status === 'playing' || typeof g.final === 'string'; }
    return typeof g.answer === 'string' && norm(g.answer).length === sp.len;
  }
  function loadGame(mode) {
    var sp = typeof mode === 'string' ? spec(mode) : mode;
    if (!sp.slot) { return null; }
    var g = TV.store.get(K(sp.slot), null), i;
    if (!validGame(g, sp)) { return null; }
    if (sp.kind === 'classic') {
      if (!inList(sp.slot === 'xmas' ? XMAS : lists(sp.len).answers, g.answer)) { return null; }
      if (sp.slot === 'daily' && (g.day !== TV.dayNumber() || g.answer !== dailyWord(g.day))) { return null; }
      g.hints = cleanHints(g.hints, hintKinds(sp, g), sp.len);          /* games saved before 0.3.0 have none */
    } else if (sp.kind === 'multi') {
      for (i = 0; i < g.answers.length; i++) { if (!inList(lists(sp.len).answers, g.answers[i])) { return null; } }
    } else if (sp.kind === 'speed') {
      for (i = 0; i < g.words.length; i++) { if (!inList(lists(sp.len).answers, g.words[i].answer)) { return null; } }
    }
    return g;
  }
  function saveGame(mode, g) {
    var sp = typeof mode === 'string' ? spec(mode) : mode;
    if (sp.slot) { TV.store.set(K(sp.slot), g); }
  }

  function newGame(mode) {
    var sp = typeof mode === 'string' ? spec(mode) : mode, g;
    if (sp.kind === 'classic') {
      if (sp.slot === 'daily') { var day = TV.dayNumber(); g = { day: day, answer: dailyWord(day), guesses: [], status: 'playing', hints: [] }; }
      else { g = { answer: sp.slot === 'xmas' ? xmasWord() : freeWord(sp.len), guesses: [], status: 'playing', hints: [] }; }
      if (sp.len !== LEN) { g.len = sp.len; }
    } else if (sp.kind === 'multi') {
      var rec = TV.store.get(recentKey(sp.len), []);
      g = { answers: E.pickDistinct(lists(sp.len).answers, sp.boards, Math.random, rec instanceof Array ? rec : []), guesses: [], status: 'playing' };
      remember(sp.len, g.answers);
    } else if (sp.kind === 'evil') {
      g = { guesses: [], status: 'playing' };
    } else if (sp.kind === 'speed') {
      g = { words: [{ answer: freeWord(sp.len), guesses: [], status: 'playing' }], leftMs: SPEED_MS, status: 'playing', hard: settings.hard };
    }
    if (g && sp.hard && sp.kind !== 'speed') { g.hard = settings.hard; }
    if (g) { saveGame(sp, g); }
    return g;
  }
  function openDaily() {
    var g = loadGame('daily');
    if (g && g.status !== 'playing') { TV.go('result', { mode: 'daily' }); return; }
    if (!g) { newGame('daily'); }
    TV.go('game', { mode: 'daily' });
  }
  function openMode(id) {
    if (id === 'daily') { openDaily(); return; }
    var g = loadGame(id);
    if (!g || g.status !== 'playing') { newGame(id); }
    TV.go('game', { mode: id });
  }
  function inProgress(id) {
    var g = loadGame(id);
    if (!g || g.status !== 'playing') { return null; }
    var sp = spec(id);
    if (sp.kind === 'speed') { return g; }
    return g.guesses.length ? g : null;
  }

  /* ------------------------------------------------------------ helpers */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function untilMidnight() {
    var now = new Date();
    var next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    var s = Math.max(0, Math.round((next.getTime() - now.getTime()) / 1000));
    return pad2(Math.floor(s / 3600)) + ':' + pad2(Math.floor(s / 60) % 60) + ':' + pad2(s % 60);
  }
  function clock(ms) { var s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + pad2(s % 60); }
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
  function allC(n) { var a = []; for (var i = 0; i < n; i++) { a.push('c'); } return a; }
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
  function continueText(g, rows) { return L('Продолжить: попытка ', 'Continue: try ') + (g.guesses.length + 1) + L(' из ', ' of ') + (rows || ROWS); }
  function plural(n, one, few, many) {
    var t = n % 100, d = n % 10;
    if (t > 10 && t < 20) { return many; }
    return d === 1 ? one : (d >= 2 && d <= 4 ? few : many);
  }
  function pointsWord(n) { return EN ? (n === 1 ? 'point' : 'points') : plural(n, 'очко', 'очка', 'очков'); }
  function winsWord(n) { return EN ? (n === 1 ? 'win' : 'wins') : plural(n, 'победа', 'победы', 'побед'); }
  function lettersWord(n) { return EN ? 'letters' : plural(n, 'буква', 'буквы', 'букв'); }
  function wordsWord(n) { return EN ? (n === 1 ? 'word' : 'words') : plural(n, 'слово', 'слова', 'слов'); }
  function lenText(n) { return n + ' ' + lettersWord(n); }
  function lenAdj(n) {        /* «слово из шести букв» / "a six-letter word" */
    var ru = { 4: 'четырёх', 5: 'пяти', 6: 'шести', 7: 'семи', 8: 'восьми' };
    var en = { 4: 'four', 5: 'five', 6: 'six', 7: 'seven', 8: 'eight' };
    return EN ? (n === 8 ? 'an ' : 'a ') + en[n] + '-letter word' : 'слово из ' + ru[n] + ' букв';
  }
  function quote(s) { return EN ? '“' + s + '”' : '«' + s + '»'; }
  var SNOWFLAKE = '<svg viewBox="0 0 48 48" width="40" height="40" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" d="M24 24L24.0 4.0M24.0 12.0L19.5 6.6M24.0 12.0L28.5 6.6M24 24L41.3 14.0M34.4 18.0L36.8 11.4M34.4 18.0L41.3 19.2M24 24L41.3 34.0M34.4 30.0L41.3 28.8M34.4 30.0L36.8 36.6M24 24L24.0 44.0M24.0 36.0L28.5 41.4M24.0 36.0L19.5 41.4M24 24L6.7 34.0M13.6 30.0L11.2 36.6M13.6 30.0L6.7 28.8M24 24L6.7 14.0M13.6 18.0L6.7 19.2M13.6 18.0L11.2 11.4"/></svg>';

  /* names and rules of the modes (the Modes screen, the game header, the result) */
  var MODES = ['classic', 'multi2', 'multi4', 'evil', 'speed', 'duel'];
  var MODE_INFO = {
    classic: { mark: '▶', title: L('Классика', 'Classic'), sub: L('Одно слово, шесть попыток', 'One word, six tries'),
      rules: EN ? ['The usual game with words of any length from 4 to 8 letters.', 'Six tries; up to three hints (with other lengths: three letters).', 'Hard mode works here too.']
                : ['Обычная игра, но слово — от 4 до 8 букв.', 'Шесть попыток, до трёх подсказок (у других длин — три буквы).', 'Сложный режим тоже работает.'] },
    multi2: { mark: '2', title: L('Два слова', 'Two words'), sub: L('Два поля, семь попыток', 'Two boards, seven tries'),
      rules: EN ? ['Two hidden words, one guess goes to both boards.', 'Solve both within seven tries.', 'Keys show the colours of each board: left half — first word, right half — second.']
                : ['Загадано два слова, каждая попытка идёт на оба поля.', 'Нужно угадать оба за семь попыток.', 'Клавиши показывают цвета каждого поля: левая половина — первое слово, правая — второе.'] },
    multi4: { mark: '4', title: L('Четыре слова', 'Four words'), sub: L('Четыре поля, девять попыток', 'Four boards, nine tries'),
      rules: EN ? ['Four hidden words at once, every guess goes to all four boards.', 'Solve all four within nine tries.', 'A solved board stops; the keys show four small colour marks.']
                : ['Четыре слова сразу, каждая попытка — на все четыре поля.', 'Нужно угадать все четыре за девять попыток.', 'Угаданное поле замирает, на клавишах — четыре цветные метки.'] },
    evil: { mark: '⚡', title: L('Хитрое слово', 'Evil word'), sub: L('Слово ускользает от тебя', 'The word dodges your guesses'),
      rules: EN ? ['No word is chosen at the start. After each try the game keeps the biggest group of words that fit, so it always gives away as little as it can.', 'Corner it in at most eight tries.', 'The screen shows how many words are still possible.']
                : ['Слово не загадано заранее. После каждой попытки игра оставляет самую большую группу подходящих слов — то есть подсказывает как можно меньше.', 'Загони его в угол не больше чем за восемь попыток.', 'На экране видно, сколько слов ещё возможно.'] },
    speed: { mark: '⏱', title: L('На время', 'Against the clock'), sub: L('Сколько слов за 3 минуты', 'Words in 3 minutes'),
      rules: EN ? ['Three minutes on the clock, six tries for each word.', 'Solved or not, the next word comes at once.', 'The clock waits while a dialog is open or you are in the menu.']
                : ['Три минуты на часах, на каждое слово шесть попыток.', 'Угадал или нет — сразу следующее слово.', 'Пока открыт диалог или ты в меню, часы стоят.'] },
    duel: { mark: '⚔', title: L('Дуэль', 'Duel'), sub: L('2–6 игроков по очереди', '2–6 players take turns'),
      rules: EN ? ['Players take turns on one board; the first letter is shown.', 'Whoever finds the word scores: 6 points on the first try, 1 on the sixth.', 'Type on your phone (scan the QR) or pass the remote.']
                : ['Игроки ходят по очереди на одном поле, первая буква открыта.', 'Кто угадал слово, получает очки: 6 за первую попытку, 1 за шестую.', 'Слово набирают на телефоне (QR-код) или передают пульт.'] }
  };
  function modeTitle(sp, g) {
    var t;
    if (sp.kind === 'classic') {
      if (sp.slot === 'daily') { t = L('Слово дня ', 'Word of the day ') + dailyNo(g.day); }
      else if (sp.slot === 'xmas') { t = L('Новогоднее слово', 'Festive word'); }
      else { t = L('Свободная игра', 'Free play') + (sp.len !== LEN ? ' · ' + lenText(sp.len) : ''); }
    } else {
      t = MODE_INFO[sp.kind === 'multi' ? 'multi' + sp.boards : sp.kind].title + ' · ' + lenText(sp.len);
    }
    if (g && g.hard && sp.hard) { t += L(' · сложный', ' · hard'); }
    return t;
  }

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
      lrow.appendChild(TV.langButton('fl-lang'));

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
        xt.setAttribute('data-nav-down', '[data-id="modes"]');
        xt.setAttribute('data-nav-up', '[data-id="settings"]');
        var xtop = TV.el('div', 'fl-daily-top', null, xt);
        var xm = TV.el('div', 'tv-tile-mark fl-xmas-mark', null, xtop);
        xm.innerHTML = SNOWFLAKE;
        TV.el('div', 'fl-daily-badge fl-xmas-badge', L('Праздничный', 'Festive'), xtop);
        TV.el('div', 'tv-tile-title', L('Новогодний', 'Christmas'), xt);
        this.xmasSub = TV.el('div', 'tv-tile-sub', '', xt);
      }

      this.freeTile = menuTile('▶', L('Свободная игра', 'Free play'), '', 'free', 'fl-tile-half');
      menu.appendChild(this.freeTile);
      this.modesTile = menuTile('✦', L('Режимы', 'More modes'), L('Длина слова, дуэль…', 'Word length, duel, clock…'), 'modes', 'fl-tile-half');
      menu.appendChild(this.modesTile);
      menu.appendChild(menuTile('▦', L('Статистика', 'Statistics'), '', 'stats', 'fl-tile-third'));
      menu.appendChild(menuTile('?', L('Как играть', 'How to play'), '', 'how', 'fl-tile-third'));
      menu.appendChild(menuTile('●', L('Настройки', 'Settings'), '', 'settings', 'fl-tile-third'));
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
      var fid = freeId(settings.len);
      var f = inProgress(fid);
      this.freeTile.querySelector('.tv-tile-sub').textContent = f ? continueText(f)
        : (settings.len === LEN ? L('Слова без ограничений', 'Unlimited words') : L('Без ограничений · ', 'Unlimited · ') + lenText(settings.len));
      if (this.xmasSub) {
        var x = inProgress('xmas');
        this.xmasSub.textContent = x ? continueText(x) : L('Зима и праздники', 'A festive surprise');
      }
    },

    actions: {
      daily: function () { openDaily(); },
      free: function () { openMode(freeId(settings.len)); },
      xmas: function () { openMode('xmas'); },
      modes: function () { TV.go('modes'); },
      stats: function () { TV.go('stats'); },
      how: function () { TV.go('how'); },
      settings: function () { TV.go('settings'); }
    }
  });

  /* ================================================================ modes (1.2.0) */
  TV.screen('modes', {
    onShow: function () { festiveLook(festive()); this.paint(); },
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, {
        sub: L('Режимы', 'More modes'),
        hints: [['◀ ▶ ▲ ▼', L('выбор', 'choose')], ['OK', L('играть / изменить', 'play / change')], [L('Назад', 'Back'), L('меню', 'menu')]]
      });
      var wrap = TV.el('div', 'fl-modes', null, ui.body);
      var left = TV.el('div', 'fl-modes-left', null, wrap);
      TV.el('div', 'tv-eyebrow', L('Длина слова', 'Word length'), left);
      var lens = TV.el('div', 'fl-lens', null, left);
      self.lenBtns = {};
      for (var i = 0; i < LENGTHS.length; i++) {
        var n = LENGTHS[i];
        if (!hasLen(n)) { continue; }
        var b = TV.el('div', 'tv-btn fl-len', String(n), lens);
        b.setAttribute('data-focus', '');
        b.setAttribute('data-id', 'len-' + n);
        b.addEventListener('click', (function (k) { return function () { settings.len = k; saveSettings(); TV.sfx('ok'); self.paint(); self.showRules('len'); }; })(n));
        self.lenBtns[n] = b;
      }
      self.hardBtn = TV.el('div', 'tv-btn tv-btn--wide tv-btn--left fl-hardbtn', [L('Сложный режим', 'Hard mode'), TV.el('span', 'tv-btn-note', '')], left);
      self.hardBtn.setAttribute('data-focus', '');
      self.hardBtn.setAttribute('data-id', 'hard');
      self.hardBtn.addEventListener('click', function () { settings.hard = !settings.hard; saveSettings(); self.paint(); });
      self.rules = TV.el('div', 'fl-rules', null, left);

      var grid = TV.el('div', 'fl-modes-grid tv-stagger', null, wrap);
      self.tiles = {};
      for (var m = 0; m < MODES.length; m++) {
        var info = MODE_INFO[MODES[m]];
        var t = menuTile(info.mark, info.title, info.sub, 'm-' + MODES[m], 'fl-mode-tile');
        if (m === 0) { t.setAttribute('data-autofocus', ''); }
        t.addEventListener('click', (function (k) { return function () { self.open(k); }; })(MODES[m]));
        t.addEventListener('tv:focus', (function (k) { return function () { self.showRules(k); }; })(MODES[m]));
        grid.appendChild(t);
        self.tiles[MODES[m]] = t;
      }
      self.hardBtn.addEventListener('tv:focus', function () { self.showRules('hard'); });
      for (var k in self.lenBtns) { self.lenBtns[k].addEventListener('tv:focus', function () { self.showRules('len'); }); }
      self.showRules('classic');
    },
    open: function (kind) {
      if (kind === 'duel') { TV.go('duel'); return; }
      openMode(modeId(kind, settings.len));
    },
    showRules: function (kind) {
      TV.clear(this.rules);
      var title, lines;
      if (kind === 'hard') {
        title = L('Сложный режим', 'Hard mode');
        lines = EN ? ['Letters shown green must stay in their place; letters shown yellow must be used again.', 'For the classic game, the word of the day, the evil word and the clock. It starts with the next word.']
                   : ['Зелёные буквы должны оставаться на своих местах, жёлтые — обязательно использоваться снова.', 'Для классики, слова дня, хитрого слова и игры на время. Включается со следующего слова.'];
      } else if (kind === 'len') {
        title = L('Длина слова: ', 'Word length: ') + settings.len;
        lines = EN ? ['For every mode here and for Free play on the home screen.', 'The word of the day and the festive words always have five letters.']
                   : ['Для всех режимов на этом экране и для «Свободной игры» на главном.', 'Слово дня и новогодние слова — всегда из пяти букв.'];
      } else {
        title = MODE_INFO[kind].title;
        lines = MODE_INFO[kind].rules;
      }
      TV.el('div', 'fl-rules-title', title, this.rules);
      var ul = TV.el('ul', '', null, this.rules);
      for (var i = 0; i < lines.length; i++) { TV.el('li', '', lines[i], ul); }
    },
    paint: function () {
      for (var n in this.lenBtns) {
        if (+n === settings.len) { this.lenBtns[n].classList.add('is-on'); } else { this.lenBtns[n].classList.remove('is-on'); }
      }
      this.hardBtn.querySelector('.tv-btn-note').textContent = settings.hard ? L('Включён', 'On') : L('Выключен', 'Off');
      for (var m = 0; m < MODES.length; m++) {
        var kind = MODES[m], sub = MODE_INFO[kind].sub;
        if (kind === 'duel') {
          var d = FL.duel && FL.duel.resumable();
          if (d) { sub = L('Продолжить: раунд ', 'Continue: round ') + d.round + L(' из ', ' of ') + d.rounds; }
        } else {
          var id = modeId(kind, settings.len), g = inProgress(id), sp = spec(id);
          if (g && kind === 'speed') { sub = L('Продолжить: осталось ', 'Continue: ') + clock(g.leftMs) + L('', ' left'); }
          else if (g) { sub = continueText(g, sp.rows); }
        }
        this.tiles[kind].querySelector('.tv-tile-sub').textContent = sub;
      }
    }
  });

  /* ================================================================ game */
  /* board and keyboard sizes for every length and mode: tiles shrink so that the board keeps its place */
  function sizes(sp) {
    var n = sp.len, rows = sp.rows, gap, tile, W, H;
    if (sp.kind === 'multi') {
      gap = 6;
      H = sp.boards === 4 ? 452 : 468;
      W = Math.floor((1728 - (sp.boards - 1) * 48) / sp.boards);
      tile = Math.min(64, Math.floor((H - (rows - 1) * gap) / rows), Math.floor((W - (n - 1) * gap) / n));
    } else {
      gap = n <= 5 ? 12 : (n === 6 ? 10 : 8);
      if (rows > 6) { gap = 10; }
      W = 568; H = 684;
      tile = Math.min(104, Math.floor((W - (n - 1) * gap) / n), Math.floor((H - (rows - 1) * gap) / rows));
    }
    return { tile: tile, gap: gap, font: Math.round(tile * (n <= 5 ? 0.62 : 0.6)), radius: Math.round(tile * 0.17) };
  }

  TV.screen('game', {
    render: function (root, params) {
      var self = this;
      var sp = spec(params.mode);
      var g = sp.kind === 'duel' ? FL.duel.round() : loadGame(sp);
      if (!g || (sp.kind === 'speed' ? g.status !== 'playing' : g.status !== 'playing')) {          /* defensive: never show a dead board */
        if (sp.kind === 'duel') { TV.el('div', '', '', root); TV.after(0, function () { TV.home(); }); return; }
        g = newGame(sp);
      }
      self.sp = sp;
      self.g = g;
      self.len = sp.len;
      self.rows = sp.rows;
      self.kind = sp.kind;
      if (sp.hard && sp.kind !== 'speed' && !g.guesses.length) { g.hard = settings.hard; }   /* the setting counts from the next word */
      self.hard = !!(sp.hard && g.hard);
      self.cur = '';
      self.reveal = null;         /* pending reveal animation */
      self.over = false;
      self.between = false;      /* speed / duel: a word is finished, the next one is on its way */
      self.nextPending = false;
      self.nextTimer = null;
      self.toResult = null;
      self.jumpFrom = null;
      self.msgTimer = null;
      self.keyState = {};
      self.boardKeys = [];       /* multi: per board letter -> mark */

      self.hintsOn = settings.hints && sp.hints;
      var keyHints = [['◀ ▶ ▲ ▼', L('буква', 'letter')], ['OK', L('ввести', 'type')], [L('Назад', 'Back'), L('стереть / меню', 'delete / menu')],
                      ['A', L('стереть', 'delete'), 'red'], ['B', L('проверить', 'check'), 'green']];
      if (self.hintsOn) { keyHints.push(['C', L('подсказка', 'hint'), 'yellow']); }
      var ui = TV.layout(root, { sub: sp.kind === 'duel' ? FL.duel.title() : modeTitle(sp, g), hints: keyHints });
      if (sp.kind === 'speed') {
        self.clockChip = TV.el('div', 'tv-chip fl-clock', [L('Время', 'Time'), TV.el('b', '', clock(g.leftMs))], ui.right);
        self.solvedChip = TV.el('div', 'tv-chip', [L('Угадано', 'Solved'), TV.el('b', '', '0')], ui.right);
      }
      self.steps = TV.el('div', 'tv-steps', null, ui.right);

      var multi = sp.kind === 'multi';
      var game = TV.el('div', 'fl-game' + (multi ? ' fl-game--multi fl-game--b' + sp.boards : '') + ' fl-len-' + sp.len, null, ui.body);
      var sz = sizes(sp);
      game.style.setProperty('--fl-tile', sz.tile + 'px');
      game.style.setProperty('--fl-gap', sz.gap + 'px');
      game.style.setProperty('--fl-font', sz.font + 'px');
      game.style.setProperty('--fl-radius', sz.radius + 'px');
      self.gameEl = game;

      /* board(s) */
      var holder = multi ? TV.el('div', 'fl-boards', null, game) : game;
      self.boards = [];
      var nb = multi ? sp.boards : 1, r, c, b;
      for (b = 0; b < nb; b++) {
        var board = TV.el('div', 'fl-board', null, holder);
        var B = { el: board, rows: [], tiles: [], solved: -1 };
        for (r = 0; r < self.rows; r++) {
          var row = TV.el('div', 'fl-rowline', null, board);
          B.rows.push(row);
          B.tiles.push([]);
          for (c = 0; c < self.len; c++) { B.tiles[r].push(row.appendChild(tile('', ''))); }
        }
        self.boards.push(B);
        self.boardKeys.push({});
      }
      self.rowsEl = self.boards[0].rows;
      self.tiles = self.boards[0].tiles;

      /* status + keyboard */
      var side = TV.el('div', 'fl-side', null, game);
      var status = TV.el('div', 'fl-status', null, side);
      self.status = status;
      self.eyebrow = TV.el('div', 'tv-eyebrow', '', status);
      self.msg = TV.el('div', 'fl-msg', '', status);
      self.hintBox = TV.el('div', 'fl-hints', null, status);     /* opened hints replace the legend */
      if (sp.kind === 'duel') {
        self.scoreBox = TV.el('div', 'fl-duel-scores', null, status);
      } else if (!multi) {
        var legend = TV.el('div', 'fl-legend', null, status);
        var items = [['c', L('на своём месте', 'right place')], ['p', L('есть, но не здесь', 'in the word, elsewhere')], ['a', L('нет в слове', 'not in the word')]];
        for (var k = 0; k < items.length; k++) {
          TV.el('div', 'fl-legend-item', [tile(EN ? 'abc'.charAt(k) : 'абв'.charAt(k), items[k][0], 's'), items[k][1]], legend);
        }
      }

      /* the keyboard: 12 Russian or 10 English keys fill 1066 px (878 / 890 px in the compact multi layout) */
      var keyW = multi ? (EN ? 80 : 64) : (EN ? 94 : 76);
      var kgap = multi ? 10 : 14;
      var kbW = KB_COLS * keyW + (KB_COLS - 1) * kgap;
      self.pitch = keyW + kgap;
      var kb = TV.el('div', 'fl-kb' + (self.hintsOn ? ' has-hint' : '') + (EN ? ' fl-kb--en' : ''), null, side);
      self.keys = [];       /* rows of {el, x} */
      self.keyByLetter = {};
      for (r = 0; r < KB.length; r++) {
        var line = TV.el('div', 'fl-kbrow', null, kb);
        var off = (KB_COLS - KB[r].length) / 2 * self.pitch;
        self.keys.push([]);
        for (c = 0; c < KB[r].length; c++) {
          var ch = KB[r].charAt(c);
          var key = TV.el('div', 'tv-key fl-key', ch, line);
          key.setAttribute('data-focus', '');
          key.setAttribute('data-silent', '');
          key.setAttribute('data-id', 'k-' + ch);
          key.setAttribute('data-letter', ch);
          if (multi) {
            var seg = TV.el('div', 'fl-kseg fl-kseg--' + sp.boards, null, key);
            for (b = 0; b < sp.boards; b++) { TV.el('i', '', null, seg); }
          }
          key.addEventListener('click', (function (letter) { return function () { self.type(letter); }; })(ch));
          self.keys[r].push({ el: key, x: off + c * self.pitch + keyW / 2, row: r, col: c });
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
      var s = kbW / 1066;
      if (self.hintsOn) {
        /* to the right of «Проверить»: «Стереть» and «Проверить» stay neighbours, and every hint asks first */
        self.hintKey = TV.el('div', 'tv-key fl-act fl-act--hint', [TV.el('span', 'fl-cdot fl-cdot--yellow'), L('Подсказка', 'Hint')], acts);
        self.hintKey.setAttribute('data-focus', ''); self.hintKey.setAttribute('data-silent', ''); self.hintKey.setAttribute('data-id', 'k-hint');
        self.hintKey.addEventListener('click', function () { self.askHint(); });
        self.keys.push([
          { el: self.delKey, x: 170 * s, row: 3, col: 0 },
          { el: self.goKey, x: 558 * s, row: 3, col: 1 },
          { el: self.hintKey, x: 921 * s, row: 3, col: 2 }
        ]);
      } else {
        self.keys.push([
          { el: self.delKey, x: 260 * s, row: 3, col: 0 },
          { el: self.goKey, x: 806 * s, row: 3, col: 1 }
        ]);
      }

      self.restore();
      self.pos = self.keyByLetter[HOME_KEY];
      self.stickyX = self.pos.x;
      self.pos.el.setAttribute('data-autofocus', '');
      self.refreshRow();
      self.renderHints();
      self.idleMsg();
      if (sp.kind === 'duel') { FL.duel.attach(self); }
    },

    onShow: function () {
      var self = this;
      if (!self.sp) { return; }
      festiveLook(self.sp.slot === 'xmas');
      document.documentElement.classList.add('fl-ingame');      /* quieter snow over the board */
      if (self.kind === 'speed' && !self.over) {
        self.lastTick = Date.now();
        self.saveAt = 0;
        TV.every(200, function () { self.tick(); });
      }
      if (self.kind === 'duel') { FL.duel.attach(self); }
    },
    onHide: function () {
      document.documentElement.classList.remove('fl-ingame');
      if (this.kind === 'speed' && this.g && this.g.status === 'playing') { saveGame(this.sp, this.g); }
      if (this.kind === 'duel') { FL.duel.detach(this); }
    },

    /* ------------------------------------------------ the word(s) behind the board */
    /* the row list of the board in play: classic / evil / multi -> g.guesses, speed -> the current word, duel -> the round */
    word: function () { return this.kind === 'speed' ? this.g.words[this.g.words.length - 1] : this.g; },
    guesses: function () { return this.word().guesses; },
    target: function (b) {
      if (this.kind === 'multi') { return norm(this.g.answers[b]); }
      if (this.kind === 'evil') { return null; }
      return norm(this.word().answer);
    },
    /* marks of every row of board b */
    marksOf: function (b, r) {
      if (this.kind === 'evil') { return this.evilMarks[r]; }
      return evaluate(this.guesses()[r], this.target(b));
    },
    restore: function () {
      var self = this, gs = self.guesses(), r, b;
      if (self.kind === 'evil') {
        var st = E.evilReplay(self.evilPool(), gs);
        self.evilMarks = st.marks;
        self.pool = st.pool;
      }
      for (b = 0; b < self.boards.length; b++) {
        var B = self.boards[b];
        B.solved = -1;
        for (r = 0; r < gs.length; r++) {
          if (B.solved >= 0) { break; }
          self.paintRow(b, r, gs[r], self.marksOf(b, r), true);
          if (self.kind === 'multi' && gs[r] === self.target(b)) { B.solved = r; B.el.classList.add('is-solved'); }
        }
      }
      if (self.kind === 'multi') { self.refreshKeys(); }
    },
    evilPool: function () {
      var a = lists(this.len).answers, out = [];
      for (var i = 0; i < a.length; i++) { out.push(norm(a[i])); }
      return out;
    },
    clearBoard: function () {
      var B = this.boards[0];
      for (var r = 0; r < this.rows; r++) {
        for (var c = 0; c < this.len; c++) { B.tiles[r][c].textContent = ''; B.tiles[r][c].className = 'fl-tile'; B.tiles[r][c].style.animationDelay = ''; }
      }
      this.keyState = {};
      for (var ch in this.keyByLetter) { this.keyByLetter[ch].el.classList.remove('s-a', 's-p', 's-c', 'is-hinted'); }
    },

    /* ---------------------------------------------------------- drawing */
    paintRow: function (b, r, guess, marks, instant) {
      var B = this.boards[b];
      for (var c = 0; c < this.len; c++) {
        var t = B.tiles[r][c];
        t.textContent = guess.charAt(c);
        t.className = 'fl-tile s-' + marks[c] + (instant ? '' : ' fl-flip');
        this.markKey(b, guess.charAt(c), marks[c]);
      }
    },
    markKey: function (b, ch, mark) {
      var rank = { a: 1, p: 2, c: 3 };
      var k = this.keyByLetter[ch];
      if (this.kind === 'multi') {
        var bk = this.boardKeys[b];
        if (bk[ch] && rank[bk[ch]] >= rank[mark]) { return; }
        bk[ch] = mark;
        this.paintKey(ch);
        return;
      }
      var old = this.keyState[ch];
      if (old && rank[old] >= rank[mark]) { return; }
      this.keyState[ch] = mark;
      if (k) { k.el.classList.remove('s-a', 's-p', 's-c'); k.el.classList.add('s-' + mark); }
    },
    /* multi: one colour mark per board on the key; the key goes dark when no unsolved board can use the letter */
    paintKey: function (ch) {
      var k = this.keyByLetter[ch];
      if (!k) { return; }
      var segs = k.el.querySelector('.fl-kseg').children, dead = true, b;
      for (b = 0; b < this.boards.length; b++) {
        var m = this.boardKeys[b][ch] || '';
        segs[b].className = m ? 's-' + m : '';
        if (this.boards[b].solved < 0 && m !== 'a') { dead = false; }
      }
      if (dead) { k.el.classList.add('s-a'); } else { k.el.classList.remove('s-a'); }
    },
    refreshKeys: function () { for (var ch in this.keyByLetter) { if (this.kind === 'multi') { this.paintKey(ch); } } },
    curBoards: function () {
      var out = [];
      for (var b = 0; b < this.boards.length; b++) { if (this.boards[b].solved < 0) { out.push(b); } }
      return out;
    },
    refreshRow: function () {
      var r = this.guesses().length, c, b;
      if (r < this.rows && !this.over && !this.between) {
        var bs = this.curBoards();
        for (var i = 0; i < bs.length; i++) {
          b = bs[i];
          for (c = 0; c < this.len; c++) {
            var t = this.boards[b].tiles[r][c];
            var ch = this.cur.charAt(c);
            t.textContent = ch;
            t.className = 'fl-tile' + (ch ? ' is-filled' : '') + (c === this.cur.length ? ' is-cur' : '');
          }
        }
      }
      if (this.cur.length === this.len) { this.goKey.classList.add('is-ready'); } else { this.goKey.classList.remove('is-ready'); }
      TV.clear(this.steps);
      var n = Math.min(this.rows, 9);
      if (this.kind !== 'speed' || this.rows <= 9) {
        for (c = 0; c < n; c++) {
          TV.el('div', 'tv-step' + (c < r ? ' is-done' : (c === r && !this.over ? ' is-now' : '')), null, this.steps);
        }
      }
      this.eyebrow.textContent = this.eyebrowText();
      if (this.kind === 'speed') { this.solvedChip.querySelector('b').textContent = String(this.solvedCount()); }
    },
    eyebrowText: function () {
      var r = this.guesses().length;
      if (this.over) { return L('Игра окончена', 'Game over'); }
      var t = L('Попытка ', 'Try ') + (Math.min(r, this.rows - 1) + 1) + L(' из ', ' of ') + this.rows;
      if (this.kind === 'multi') {
        var left = this.curBoards().length;
        t += L(' · угадано ', ' · solved ') + (this.boards.length - left) + L(' из ', ' of ') + this.boards.length;
      } else if (this.kind === 'evil') {
        var p = this.pool ? this.pool.length : 0;
        t += L(' · возможно слов: ', ' · words possible: ') + p;
      } else if (this.kind === 'speed') {
        t = L('Слово ', 'Word ') + this.g.words.length + ' · ' + t;
      } else if (this.kind === 'duel') {
        t = FL.duel.eyebrow(r);
      }
      return t;
    },
    solvedCount: function () {
      var n = 0;
      if (this.kind !== 'speed') { return 0; }
      for (var i = 0; i < this.g.words.length; i++) { if (this.g.words[i].status === 'won') { n++; } }
      return n;
    },
    setMsg: function (text, kind, sticky) {
      var self = this;
      if (self.msgTimer) { self.msgTimer.stop(); self.msgTimer = null; }
      self.msg.textContent = text;
      self.msg.className = 'fl-msg' + (kind ? ' fl-msg--' + kind : '');
      if (kind && !sticky) { self.msgTimer = TV.after(2600, function () { self.msgTimer = null; self.idleMsg(); }); }
    },
    idleMsg: function () {
      if (this.over || this.between) { return; }
      var n = this.cur.length, N = this.len, left = this.rows - this.guesses().length;
      var t;
      if (n === N) { t = L('Жми «Проверить»', 'Press “Check”'); }
      else if (n > 0) { t = EN ? (N - n) + ' more letter' + (N - n === 1 ? '' : 's') : 'Ещё ' + (N - n) + ' ' + (N - n === 1 ? 'буква' : (N - n < 5 ? 'буквы' : 'букв')); }
      else if (this.kind === 'duel') { t = FL.duel.idle(); }
      else if (left === 1) { t = L('Последняя попытка', 'Last try'); }
      else if (!this.guesses().length) {
        t = N === LEN && this.kind === 'classic' ? L('Набери слово из пяти букв', 'Type a five-letter word')
          : L('Набери ', 'Type ') + lenAdj(N);
      }
      else { t = L('Набери следующее слово', 'Type your next word'); }
      this.setMsg(t, '');
    },
    shakeRow: function () {
      var r = Math.min(this.guesses().length, this.rows - 1);
      var bs = this.curBoards();
      for (var i = 0; i < bs.length; i++) {
        var row = this.boards[bs[i]].rows[r];
        row.classList.remove('tv-anim-shake');
        void row.offsetWidth;
        row.classList.add('tv-anim-shake');
      }
    },

    /* ------------------------------------------------------------ hints */
    kinds: function () { return hintKinds(this.sp, this.g); },
    renderHints: function () {
      var hs = this.g.hints || [], k;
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
        if (hs.length >= this.kinds().length) { this.hintKey.classList.add('is-spent'); } else { this.hintKey.classList.remove('is-spent'); }
      }
      /* the letters from the letter tier are marked on the keyboard too */
      for (var ch in this.keyByLetter) { this.keyByLetter[ch].el.classList.remove('is-hinted'); }
      for (k = 0; k < hs.length; k++) {
        if (hs[k].t === 'letter' && this.keyByLetter[hs[k].v]) { this.keyByLetter[hs[k].v].el.classList.add('is-hinted'); }
      }
      if (this.kind === 'duel') { FL.duel.markFirst(this); }
    },
    askHint: function () {
      var self = this, g = self.g;
      if (self.over || !self.hintsOn) { return; }
      self.flush();
      var k = g.hints.length, kinds = self.kinds();
      if (k >= kinds.length) {
        TV.sfx('bad');
        self.setMsg(L('Все три подсказки уже открыты', 'All three hints are open'), 'bad');
        return;
      }
      var attempt = Math.min(g.guesses.length + 1, ROWS);
      var now = scoreFor(true, attempt, k), after = scoreFor(true, attempt, k + 1);
      var what = kinds[k] === 'letter' ? L('Откроется одна буква, которой ещё нет на доске, — без её места.', 'You will see one letter that is not on the board yet, without its place.')
        : (EN ? [
          'You will see the category of the word, such as “Animal” or “Food and drink”.',
          'You will see an association: a word that points to the answer without naming it.'
        ][k] : [
          'Откроется категория слова — например, «Животное» или «Еда и напитки».',
          'Откроется ассоциация — слово, которое наводит на ответ, но не называет его.'
        ][k]);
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
      var g = this.g, k = g.hints.length, kinds = this.kinds();
      if (this.over || k >= kinds.length) { return; }
      g.hints.push(makeHint(kinds[k], g, this.sp.slot));
      saveGame(this.sp, g);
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
      if (this.over || this.between) { return; }
      this.flush();
      /* a click (mouse while debugging) can activate a key the arrows did not reach: follow it */
      var k = this.keyByLetter[ch];
      if (k && TV.focused() === k.el) { this.pos = k; this.stickyX = k.x; }
      if (this.cur.length >= this.len) {
        TV.sfx('bad');
        this.setMsg(this.len === LEN ? L('Уже пять букв — жми «Проверить»', 'Five letters already — press “Check”')
                                     : L('Все буквы набраны — жми «Проверить»', 'All letters typed — press “Check”'), 'bad');
        return;
      }
      this.cur += ch;
      TV.sfx('ok');
      this.refreshRow();
      var bs = this.curBoards();
      for (var i = 0; i < bs.length; i++) { this.boards[bs[i]].tiles[this.guesses().length][this.cur.length - 1].classList.add('fl-pop'); }
      this.idleMsg();
      if (this.cur.length === this.len && settings.auto && TV.focused() !== this.goKey) {
        this.jumpFrom = this.pos;
        this.focusKey(this.keys[3][1], true);
      }
    },
    erase: function () {
      if (this.over || this.between) { return; }
      this.flush();
      if (!this.cur.length) { TV.sfx('bad'); this.idleMsg(); return; }
      this.cur = this.cur.slice(0, -1);
      TV.sfx('back');
      this.refreshRow();
      this.idleMsg();
      if (this.jumpFrom && TV.focused() === this.goKey) { this.focusKey(this.jumpFrom, true); }
      this.jumpFrom = null;
    },
    /* why a word is refused, or null */
    problem: function (word) {
      var N = this.len;
      if (word.length < N) {
        return word.length ? (N === LEN ? L('Нужно пять букв', 'Five letters, please') : L('Нужно букв: ', 'Letters needed: ') + N)
                           : L('Сначала набери слово', 'Type a word first');
      }
      if (!lists(N).valid[word]) { return L('Такого слова нет в словаре', 'Not in the word list'); }
      if (this.guesses().indexOf(word) >= 0) { return L('Это слово уже было', 'You tried that one'); }
      if (this.hard) {
        var rows = [], gs = this.guesses();
        for (var r = 0; r < gs.length; r++) { rows.push({ guess: gs[r], marks: this.marksOf(0, r) }); }
        var p = E.hardProblem(word, rows);
        if (p && p.kind === 'place') {
          return EN ? 'Hard mode: letter ' + (p.pos + 1) + ' must be ' + quote(p.ch.toUpperCase())
                    : 'Сложный режим: ' + (p.pos + 1) + '-я буква — ' + quote(p.ch.toUpperCase());
        }
        if (p) { return EN ? 'Hard mode: use ' + quote(p.ch.toUpperCase()) : 'Сложный режим: нужна ' + quote(p.ch.toUpperCase()); }
      }
      return null;
    },
    submit: function () {
      var self = this;
      if (self.over || self.between) { return; }
      self.flush();
      var word = self.cur;
      var problem = self.problem(word);
      if (problem) {
        TV.sfx('bad');
        self.setMsg(problem, 'bad');
        self.shakeRow();
        if (self.kind === 'duel') { FL.duel.refused(problem); }
        return;
      }
      if (self.kind === 'duel' && !FL.duel.canPlay()) { return; }
      self.play(word);
    },
    /* a word from a phone (duel.js): typed into the row, then checked as if «Проверить» was pressed */
    external: function (word) {
      if (this.over || this.between) { return false; }
      this.flush();
      this.cur = word.slice(0, this.len);
      this.refreshRow();
      this.submit();
      return true;
    },
    play: function (word) {
      var self = this, g = self.g, w = self.word();
      var r = w.guesses.length, b;
      var reveals = [];          /* [{b, marks}] */
      var won = false, done = false;
      if (self.kind === 'evil') {
        var st = E.evilStep(self.pool, word);
        self.pool = st.pool;
        self.evilMarks.push(st.marks);
        reveals.push({ b: 0, marks: st.marks });
      } else {
        var bs = self.curBoards();
        for (var i = 0; i < bs.length; i++) { reveals.push({ b: bs[i], marks: evaluate(word, self.target(bs[i])) }); }
      }
      w.guesses.push(word);
      if (self.kind === 'multi') {
        for (b = 0; b < reveals.length; b++) { if (word === self.target(reveals[b].b)) { self.boards[reveals[b].b].solved = r; } }
        won = !self.curBoards().length;
      } else if (self.kind === 'evil') {
        won = reveals[0].marks.join('') === allC(self.len).join('');
        if (won || w.guesses.length >= self.rows) { g.final = won ? word : (self.pool.length ? TV.pick(self.pool) : word); }
      } else {
        won = word === self.target(0);
      }
      if (won) { w.status = 'won'; done = true; } else if (w.guesses.length >= self.rows) { w.status = 'lost'; done = true; }
      if (self.kind === 'duel') { FL.duel.played(word, won, done); }
      else {
        if (self.kind === 'speed') { if (done && self.g.leftMs > 0) { self.nextPending = true; } }
        else if (done) { self.over = true; }
        saveGame(self.sp, g);
        if (done && self.kind !== 'speed') {
          if (self.kind === 'classic') { recordResult(self.sp.stats, won, w.guesses.length, g.day, g.hints.length); }
          else { recordResult(self.sp.stats, won, w.guesses.length, null, 0); }
        }
      }
      self.cur = '';
      self.jumpFrom = null;
      self.setMsg('', '');
      if (self.kind === 'speed' && done) { self.between = true; }
      if (self.kind === 'duel' && done) { self.between = true; }

      /* staged reveal; any key press finishes it at once (see flush) */
      var timers = [];
      var shown = 0, N = self.len, step = N > 6 ? 130 : 170;
      function showCol(c) {
        for (var j = 0; j < reveals.length; j++) {
          var t = self.boards[reveals[j].b].tiles[r][c];
          t.textContent = word.charAt(c);
          t.className = 'fl-tile s-' + reveals[j].marks[c] + ' fl-flip';
          self.markKey(reveals[j].b, word.charAt(c), reveals[j].marks[c]);
        }
        shown = c + 1;
      }
      for (var c = 0; c < N; c++) {
        timers.push(TV.after(c * step, (function (i) { return function () { showCol(i); TV.sfx('tick'); }; })(c)));
      }
      timers.push(TV.after(N * step + 120, function () { self.reveal = null; self.afterReveal(r, won, done, reveals); }));
      self.reveal = {
        finish: function () {
          for (var i = 0; i < timers.length; i++) { timers[i].stop(); }
          for (var c2 = shown; c2 < N; c2++) { showCol(c2); }
          self.reveal = null;
          self.afterReveal(r, won, done, reveals);
        }
      };
      self.refreshRow();
      if (!self.over && !self.between) {
        self.focusKey(self.keyByLetter[HOME_KEY], true);
        self.stickyX = self.pos.x;
      }
    },
    flush: function () { if (this.reveal) { this.reveal.finish(); } },
    afterReveal: function (r, won, done, reveals) {
      var self = this, c, j;
      if (self.kind === 'multi') {
        for (j = 0; j < reveals.length; j++) {
          var B = self.boards[reveals[j].b];
          if (B.solved === r) {
            B.el.classList.add('is-solved');
            for (c = 0; c < self.len; c++) { B.tiles[r][c].className = 'fl-tile s-c fl-jump'; B.tiles[r][c].style.animationDelay = (c * 60) + 'ms'; }
          }
        }
        self.refreshKeys();
        self.refreshRow();
        if (!done) {
          if (won === false && reveals.length > self.curBoards().length) { TV.sfx('good'); self.setMsg(L('Одно слово угадано!', 'One word solved!'), 'good'); }
          else { self.idleMsg(); }
          return;
        }
      }
      if (self.kind === 'duel') { FL.duel.afterReveal(self, r, won, done); return; }
      if (self.kind === 'speed') { self.afterSpeed(r, won, done); return; }
      if (!done) { self.idleMsg(); return; }
      if (won) {
        TV.sfx('win');
        var n = self.guesses().length;
        var praise = EN ? ['Genius!', 'Magnificent!', 'Brilliant!', 'Great!', 'Nice one!', 'Phew!'] : ['Гениально!', 'Великолепно!', 'Отлично!', 'Хорошо!', 'Неплохо!', 'Успел!'];
        self.setMsg(self.kind === 'evil' ? L('Попался!', 'Cornered!') : (self.kind === 'multi' ? L('Все слова угаданы!', 'All words solved!') : praise[Math.min(n, 6) - 1]), 'good', true);
        if (self.kind !== 'multi') {
          for (c = 0; c < self.len; c++) {
            self.tiles[r][c].className = 'fl-tile s-c fl-jump';
            self.tiles[r][c].style.animationDelay = (c * 70) + 'ms';
          }
        }
      } else {
        TV.sfx('bad');
        self.setMsg(self.kind === 'evil' ? L('Слово ускользнуло', 'It got away') : L('Попытки закончились', 'Out of tries'), 'bad', true);
      }
      self.toResult = TV.after(won ? 1500 : 1300, function () { self.finish(); });
    },
    finish: function () {
      if (this.toResult) { this.toResult.stop(); this.toResult = null; }
      TV.replace('result', { mode: this.sp.id, fresh: true });
    },

    /* ------------------------------------------------------ against the clock */
    tick: function () {
      var self = this, g = self.g, now = Date.now(), dt = now - (self.lastTick || now);
      self.lastTick = now;
      if (!(dt > 0 && dt <= 1000)) { dt = 200; }       /* one tick of the interval: a frozen or jumping clock (sleep) is not counted */
      if (self.over || g.status !== 'playing') { return; }
      if (TV.dialogOpen() || !TV.current() || TV.current().name !== 'game') { return; }       /* the clock waits */
      g.leftMs = Math.max(0, g.leftMs - dt);
      var b = self.clockChip.querySelector('b'), txt = clock(g.leftMs);
      if (b.textContent !== txt) {
        b.textContent = txt;
        if (g.leftMs <= 10000 && g.leftMs > 0) { TV.sfx('tick'); }
      }
      if (g.leftMs <= 30000) { self.clockChip.classList.add('is-low'); }
      self.saveAt += dt;
      if (self.saveAt > 2000) { self.saveAt = 0; saveGame(self.sp, g); }
      if (g.leftMs <= 0) { self.endSpeed(); }
    },
    afterSpeed: function (r, won, done) {
      var self = this;
      if (!done) { self.idleMsg(); return; }
      var w = self.word();
      if (won) {
        TV.sfx('win');
        for (var c = 0; c < self.len; c++) { self.tiles[r][c].className = 'fl-tile s-c fl-jump'; self.tiles[r][c].style.animationDelay = (c * 50) + 'ms'; }
        self.setMsg(L('Угадано! +1', 'Solved! +1'), 'good', true);
      } else {
        TV.sfx('bad');
        self.setMsg(L('Это было ', 'It was ') + quote(w.answer.toUpperCase()), 'bad', true);
      }
      self.refreshRow();
      self.nextTimer = TV.after(won ? 900 : 1600, function () { self.nextWord(); });
    },
    nextWord: function () {
      var self = this, g = self.g;
      if (self.nextTimer) { self.nextTimer.stop(); self.nextTimer = null; }
      if (!self.between) { return; }
      self.between = false;
      self.nextPending = false;
      if (g.leftMs <= 0) { self.endSpeed(); return; }
      g.words.push({ answer: freeWord(self.len), guesses: [], status: 'playing' });
      saveGame(self.sp, g);
      self.clearBoard();
      self.cur = '';
      self.refreshRow();
      self.idleMsg();
      self.focusKey(self.keyByLetter[HOME_KEY], true);
      self.stickyX = self.pos.x;
    },
    endSpeed: function () {
      var self = this, g = self.g;
      if (self.over) { return; }
      self.flush();
      self.over = true;
      var last = g.words[g.words.length - 1];
      if (last.status === 'playing' && !last.guesses.length && g.words.length > 1) { g.words.pop(); }   /* an empty last board is not a word */
      else if (last.status === 'playing') { last.status = 'lost'; last.timeUp = true; }
      g.status = 'over';
      g.leftMs = 0;
      var solved = 0;
      for (var i = 0; i < g.words.length; i++) { if (g.words[i].status === 'won') { solved++; } }
      g.solved = solved;
      g.record = recordSpeed(self.len, solved);
      saveGame(self.sp, g);
      TV.sfx('win');
      self.setMsg(L('Время вышло!', 'Time is up!'), 'good', true);
      self.refreshRow();
      self.toResult = TV.after(1300, function () { self.finish(); });
    },

    leave: function () {
      var self = this, g = self.g;
      if (self.kind === 'duel') { FL.duel.leave(self); return; }
      if (self.kind !== 'speed' && !g.guesses.length) { TV.back(); return; }        /* nothing to lose yet */
      var buttons = [{ label: L('Играть дальше', 'Keep playing'), primary: true }, { label: L('В меню', 'Menu'), onPick: function () { saveGame(self.sp, g); TV.back(); } }];
      if (self.kind === 'speed') {
        buttons.push({ label: L('Закончить', 'End the run'), onPick: function () { self.between = false; self.endSpeed(); } });
      } else if (self.sp.slot !== 'daily') {
        buttons.push({
          label: L('Сдаться', 'Give up'), onPick: function () {
            g.status = 'lost'; g.gaveUp = true;
            if (self.kind === 'evil') { g.final = self.pool.length ? TV.pick(self.pool) : ''; }
            saveGame(self.sp, g);
            recordResult(self.sp.stats, false, g.guesses.length, null, (g.hints || []).length);
            self.over = true;
            self.finish();
          }
        });
      }
      TV.dialog({
        title: L('Выйти из игры?', 'Leave the game?'),
        text: self.sp.slot === 'daily'
          ? L('Слово дня сохранится: к нему можно вернуться сегодня до полуночи.', 'The word of the day is saved: you can come back to it until midnight.')
          : (self.kind === 'speed'
            ? L('Часы стоят, пока открыт этот вопрос. Из меню можно вернуться к этому забегу позже.', 'The clock waits while this is open. From the menu you can come back to this run later.')
            : L('Игра сохранится, и ты сможешь её продолжить. Если сдаться, слово откроется, а игра засчитается как проигрыш.',
                'The game is saved and you can carry on later. If you give up, the word is revealed and the game counts as a loss.')),
        buttons: buttons
      });
    },

    onKey: function (key, ev) {
      var K = TV.KEY;
      if (this.over) {
        /* result is on its way: any decisive key skips the wait */
        this.flush();
        if (key === K.OK || key === K.BACK) { if (this.kind === 'duel') { FL.duel.skip(this); } else { this.finish(); } }
        return true;
      }
      if (this.between && (key === K.OK || key === K.BACK || key === K.GREEN)) {
        this.flush();
        if (this.kind === 'speed') { this.nextWord(); } else if (this.kind === 'duel') { FL.duel.skip(this); }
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

    var dist = TV.el('div', 'fl-dist' + (st.dist.length > 6 ? ' fl-dist--tall' : ''), null, box);
    TV.el('div', 'fl-dist-title', L('С какой попытки угадано', 'Solved on try'), dist);
    var max = 1, i, n = st.dist.length;
    for (i = 0; i < n; i++) { if (st.dist[i] > max) { max = st.dist[i]; } }
    for (i = 0; i < n; i++) {
      var bar = TV.el('div', 'fl-bar' + (nowAttempt === i + 1 ? ' is-now' : '') + (st.dist[i] ? '' : ' is-zero'), null, dist);
      TV.el('div', 'fl-bar-n', String(i + 1), bar);
      var track = TV.el('div', 'fl-bar-track', null, bar);
      var fill = TV.el('div', 'fl-bar-fill', String(st.dist[i]), track);
      fill.style.width = (st.dist[i] ? Math.max(8, Math.round(st.dist[i] / max * 100)) : 0) + '%';
    }
    if (!st.wins) { TV.el('div', 'fl-dist-empty', L('Побед пока нет — полоски появятся после первой.', 'No wins yet — the bars appear after the first one.'), dist); }
    return box;
  }
  /* 1.2.0: one table for the other lengths and modes */
  function otherRows() {
    var all = loadStats(), out = [], i, n;
    for (i = 0; i < LENGTHS.length; i++) {
      n = LENGTHS[i];
      if (n !== LEN && all['free' + n] && all['free' + n].played) { out.push([L('Классика · ', 'Classic · ') + lenText(n), all['free' + n]]); }
    }
    if (all.multi2.played) { out.push([MODE_INFO.multi2.title, all.multi2]); }
    if (all.multi4.played) { out.push([MODE_INFO.multi4.title, all.multi4]); }
    if (all.evil.played) { out.push([MODE_INFO.evil.title, all.evil]); }
    return out;
  }
  function otherPanel() {
    var box = TV.el('div', 'fl-statpanel'), rows = otherRows(), sp = loadSpeed(), i;
    var table = TV.el('div', 'fl-otable', null, box);
    var head = TV.el('div', 'fl-orow fl-orow--head', null, table);
    var cols = [L('Режим', 'Mode'), L('сыграно', 'played'), L('побед', 'won'), L('рекорд', 'best'), L('в среднем', 'average')];
    for (i = 0; i < cols.length; i++) { TV.el('div', 'fl-ocell', cols[i], head); }
    for (i = 0; i < rows.length; i++) {
      var st = rows[i][1], tries = 0;
      for (var d = 0; d < st.dist.length; d++) { tries += st.dist[d] * (d + 1); }
      var r = TV.el('div', 'fl-orow', null, table);
      TV.el('div', 'fl-ocell', rows[i][0], r);
      TV.el('div', 'fl-ocell', String(st.played), r);
      TV.el('div', 'fl-ocell', Math.round(st.wins / st.played * 100) + '%', r);
      TV.el('div', 'fl-ocell', String(st.best), r);
      TV.el('div', 'fl-ocell', st.wins ? (tries / st.wins).toFixed(1).replace('.', EN ? '.' : ',') + L(' поп.', ' tries') : '—', r);
    }
    if (sp.runs) {
      var lines = TV.el('div', 'fl-statlines', null, box);
      var best = [];
      for (i = 0; i < LENGTHS.length; i++) { if (sp.best[LENGTHS[i]]) { best.push(LENGTHS[i] + L(' б.: ', ' letters: ') + sp.best[LENGTHS[i]]); } }
      TV.el('div', 'fl-statline', [MODE_INFO.speed.title + ': ', TV.el('b', '', String(sp.runs)), L(' забегов · слов всего ', ' runs · words in all '), TV.el('b', '', String(sp.words))], lines);
      TV.el('div', 'fl-statline', [L('Рекорды: ', 'Best runs: '), TV.el('b', '', best.join(' · ') || '—')], lines);
    }
    if (!rows.length && !sp.runs) { TV.el('div', 'fl-dist-empty', L('Здесь появятся другие длины слов и режимы, когда ты их сыграешь.', 'Other word lengths and modes appear here once you play them.'), box); }
    return box;
  }
  function hasOther() { return otherRows().length > 0 || loadSpeed().runs > 0; }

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
      if (hasOther()) { defs.push(['other', L('Другие режимы', 'Other modes')]); }
      var have = defs.map(function (d) { return d[0]; });
      if (have.indexOf(self.mode) < 0) { self.mode = 'daily'; }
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
      var p = mode === 'other' ? otherPanel() : statsPanel(mode, 0, true);
      while (p.firstChild) { this.holder.appendChild(p.firstChild); }
    }
  });

  /* =============================================================== result */
  function againButton(sp) {
    var label = sp.slot === 'xmas' ? L('Ещё новогоднее', 'Another festive word')
      : (sp.kind === 'speed' ? L('Ещё забег', 'Another run') : (sp.kind === 'classic' ? L('Ещё слово', 'Another word') : L('Ещё раз', 'Play again')));
    return TV.button(label, function () { newGame(sp); TV.replace('game', { mode: sp.id }); }, 'tv-btn--primary', { autofocus: true, id: 'again' });
  }
  TV.screen('result', {
    render: function (root, params) {
      var self = this;
      var sp = spec(params.mode);
      var g = loadGame(sp);
      if (!g || g.status === 'playing') { TV.el('div', '', '', root); TV.after(0, function () { TV.home(); }); return; }
      self.mode = sp.id;
      self.sp = sp;
      var ui = TV.layout(root, {
        sub: modeTitle(sp, g),
        hints: [['◀ ▶', L('выбор', 'choose')], ['OK', L('открыть', 'open')], [L('Назад', 'Back'), L('меню', 'menu')]]
      });
      self.clock = null;
      if (sp.slot === 'daily') {
        self.clock = TV.el('b', '', untilMidnight());
        TV.el('div', 'tv-chip', [L('Новое слово через', 'New word in'), self.clock], ui.right);
      }
      if (sp.kind === 'multi') { this.renderMulti(ui, sp, g); }
      else if (sp.kind === 'speed') { this.renderSpeed(ui, sp, g); }
      else { this.renderClassic(ui, sp, g); }
      self.fresh = !!params.fresh;
    },
    renderClassic: function (ui, sp, g) {
      var won = g.status === 'won';
      var n = g.guesses.length;
      var evil = sp.kind === 'evil';
      var answer = evil ? (g.final || '') : g.answer;
      var target = norm(answer);
      var wrap = TV.el('div', 'fl-result', null, ui.body);
      var main = TV.el('div', 'fl-result-main tv-anim-rise', null, wrap);
      TV.el('div', 'tv-eyebrow', won ? (evil ? L('Слово загнано в угол', 'Cornered') : L('Слово угадано', 'Solved'))
        : (g.gaveUp ? L('Слово не угадано', 'Not solved') : (evil ? L('Слово ускользнуло', 'It got away') : L('Попытки закончились', 'Out of tries'))), main);
      TV.el('h1', 'tv-h1 tv-mt-1',
        won ? (evil ? L('Попался!', 'Cornered!') : (EN ? ['Genius!', 'Magnificent!', 'Brilliant!', 'Great!', 'Nice one!', 'Just in time!'] : ['Гениально!', 'Великолепно!', 'Отлично!', 'Хорошо!', 'Неплохо!', 'В последний момент!'])[Math.min(n, 6) - 1])
          : (evil ? L('Например, это было:', 'It could have been:') : L('Загадано было:', 'The word was:')), main);
      if (answer) {
        var word = tilesRow(answer, won ? allC(answer.length) : null, answer.length <= 5 ? 'l' : (answer.length === 6 ? '' : 's'));
        word.className += ' tv-mt-2 fl-result-word';
        if (!won) { for (var w = 0; w < word.children.length; w++) { word.children[w].className += ' is-filled'; } }
        main.appendChild(word);
      }
      if (sp.slot === 'xmas' && XMAS_NOTES[g.answer]) {
        TV.el('div', 'fl-xmas-note tv-mt-2', XMAS_NOTES[g.answer], main);
      }

      var pathRow = TV.el('div', 'fl-result-path', null, main);
      var path = TV.el('div', 'fl-path' + (n > 6 ? ' fl-path--tall' : ''), null, pathRow);
      var marksAll = evil ? E.evilReplay(lists(sp.len).answers.map(norm), g.guesses).marks : null;
      for (var r = 0; r < n; r++) {
        var marks = evil ? marksAll[r] : evaluate(g.guesses[r], target);
        var line = TV.el('div', 'fl-rowline fl-rowline--s', null, path);
        for (var c = 0; c < sp.len; c++) { line.appendChild(tile('', marks[c], 'dot')); }
      }
      var note = TV.el('div', 'fl-result-note', null, pathRow);
      var st = loadStats()[sp.stats];
      var nh = (g.hints || []).length;
      if (won) {
        note.appendChild(TV.el('div', '', [L('Угадано ', 'Solved '), TV.el('b', '', attemptsText(n)), '.']));
        var s = liveStreak(sp.stats, st);
        if (s > 1) { note.appendChild(TV.el('div', '', [(sp.slot === 'daily' ? L('Серия дней: ', 'Day streak: ') : L('Побед подряд: ', 'Wins in a row: ')), TV.el('b', '', String(s)), (s === st.best ? L(' — твой рекорд!', ' — your best!') : '')])); }
        else { note.appendChild(TV.el('div', '', L('Начало новой серии.', 'A new streak begins.'))); }
        var cs = liveClean(sp.stats, st);
        if (sp.kind === 'classic' && !nh && cs > 1) { note.appendChild(TV.el('div', '', [L('Без подсказок подряд: ', 'No-hint wins in a row: '), TV.el('b', '', String(cs))])); }
      } else {
        note.appendChild(TV.el('div', '', n ? [L('Попыток: ', 'Tries: '), TV.el('b', '', String(n)), L(' из ', ' of ') + sp.rows + '.'] : L('Ни одной попытки.', 'Not a single try.')));
        note.appendChild(TV.el('div', '', sp.slot === 'daily' ? L('Завтра будет новое слово.', 'A new word comes tomorrow.') : L('Следующее слово обязательно получится.', 'You will get the next one.')));
      }
      if (g.hard) { note.appendChild(TV.el('div', 'fl-badge fl-badge--hard', L('Сложный режим', 'Hard mode'))); }

      var btns = TV.el('div', 'tv-row tv-mt-3', null, main);
      if (sp.slot === 'daily') {
        btns.appendChild(TV.button(L('Свободная игра', 'Free play'), function () {
          var f = loadGame('free');
          if (!f || f.status !== 'playing') { newGame('free'); }
          TV.replace('game', { mode: 'free' });
        }, 'tv-btn--primary', { autofocus: true, id: 'free' }));
      } else {
        btns.appendChild(againButton(sp));
      }
      btns.appendChild(TV.button(L('В меню', 'Menu'), function () { TV.back(); }, '', { id: 'menu' }));

      var side = TV.el('div', 'fl-result-side tv-anim-rise', null, wrap);
      if (sp.kind === 'classic') {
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
      }
      side.appendChild(statsPanel(sp.stats, won ? n : 0));
    },
    renderMulti: function (ui, sp, g) {
      var won = g.status === 'won', i, r;
      var wrap = TV.el('div', 'fl-result', null, ui.body);
      var main = TV.el('div', 'fl-result-main tv-anim-rise', null, wrap);
      var found = 0;
      TV.el('div', 'tv-eyebrow', won ? L('Все слова угаданы', 'All words solved') : (g.gaveUp ? L('Игра прервана', 'Given up') : L('Попытки закончились', 'Out of tries')), main);
      TV.el('h1', 'tv-h1 tv-mt-1', won ? L('Отлично!', 'Brilliant!') : L('Загадано было:', 'The words were:'), main);
      var list = TV.el('div', 'fl-mwords tv-mt-2', null, main);
      for (i = 0; i < g.answers.length; i++) {
        var t = norm(g.answers[i]), at = g.guesses.indexOf(t);
        if (at >= 0) { found++; }
        var row = TV.el('div', 'fl-mword', null, list);
        var tr = tilesRow(g.answers[i], at >= 0 ? allC(sp.len) : null, 's');
        if (at < 0) { for (r = 0; r < tr.children.length; r++) { tr.children[r].className += ' is-filled'; } }
        row.appendChild(tr);
        TV.el('div', 'fl-mword-note', at >= 0 ? L('попытка ', 'try ') + (at + 1) : L('не найдено', 'not found'), row);
      }
      var note = TV.el('div', 'fl-result-note fl-result-note--solo tv-mt-2', null, main);
      note.appendChild(TV.el('div', '', [L('Угадано слов: ', 'Words solved: '), TV.el('b', '', found + L(' из ', ' of ') + g.answers.length), L(', попыток: ', ', tries: '), TV.el('b', '', String(g.guesses.length))]));
      var btns = TV.el('div', 'tv-row tv-mt-3', null, main);
      btns.appendChild(againButton(sp));
      btns.appendChild(TV.button(L('В меню', 'Menu'), function () { TV.back(); }, '', { id: 'menu' }));
      var side = TV.el('div', 'fl-result-side tv-anim-rise', null, wrap);
      side.appendChild(statsPanel(sp.stats, won ? g.guesses.length : 0));
    },
    renderSpeed: function (ui, sp, g) {
      var wrap = TV.el('div', 'fl-result', null, ui.body);
      var main = TV.el('div', 'fl-result-main tv-anim-rise', null, wrap);
      var solved = g.solved || 0, i, best = loadSpeed().best[sp.len];
      TV.el('div', 'tv-eyebrow', L('Время вышло', 'Time is up'), main);
      TV.el('h1', 'tv-h1 tv-mt-1', solved + ' ' + wordsWord(solved) + L(' за 3 минуты', ' in 3 minutes'), main);
      var note = TV.el('div', 'fl-result-note fl-result-note--solo tv-mt-2', null, main);
      if (g.record && solved) { note.appendChild(TV.el('div', 'fl-badge fl-badge--clean', L('Новый рекорд!', 'New best!'))); }
      else { note.appendChild(TV.el('div', '', [L('Рекорд для ', 'Best with ') + lenText(sp.len) + ': ', TV.el('b', '', String(best))])); }
      if (g.hard) { note.appendChild(TV.el('div', 'fl-badge fl-badge--hard', L('Сложный режим', 'Hard mode'))); }
      var btns = TV.el('div', 'tv-row tv-mt-3', null, main);
      btns.appendChild(againButton(sp));
      btns.appendChild(TV.button(L('В меню', 'Menu'), function () { TV.back(); }, '', { id: 'menu' }));
      var side = TV.el('div', 'fl-result-side tv-anim-rise', null, wrap);
      TV.el('div', 'tv-eyebrow', L('Слова этого забега', 'Words of this run'), side);
      var list = TV.el('div', 'fl-swords tv-mt-2', null, side);
      var from = Math.max(0, g.words.length - 12);
      for (i = from; i < g.words.length; i++) {
        var w = g.words[i], ok = w.status === 'won';
        TV.el('div', 'fl-sword' + (ok ? ' is-ok' : ''), [TV.el('b', '', ok ? '✓' : '✕'), ' ' + w.answer.toUpperCase() + (ok ? ' · ' + (EN ? 'try ' : 'попытка ') + w.guesses.length : '')], list);
      }
    },
    onShow: function () {
      var self = this;
      festiveLook(self.sp && self.sp.slot === 'xmas');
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
        li([TV.el('b', '', 'More modes'), ': words of 4 to 8 letters, hard mode, several words at once, the evil word, against the clock and a duel.']);
      } else {
        li(['Набери стрелками и ', TV.el('b', '', 'OK'), ' любое существительное из пяти букв и нажми «Проверить».']);
        li(['Буквы изменят вид и подскажут, что есть в загаданном слове.']);
        li([TV.el('b', '', 'Назад'), ' стирает букву. Красная кнопка пульта — стереть, зелёная — проверить.']);
        li(['Буквы «ё» на клавиатуре нет — набирай ', TV.el('b', '', '«е»'), '.']);
        li(['Застрял? ', TV.el('b', '', 'Подсказка'), ' (жёлтая кнопка): категория, потом ассоциация, потом буква. Каждая отнимает очки у победы.']);
        li([TV.el('b', '', 'Режимы'), ': слова от 4 до 8 букв, сложный режим, несколько слов сразу, хитрое слово, на время и дуэль.']);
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
            { label: L('Сбросить', 'Reset'), onPick: function () { TV.store.remove(K('stats')); TV.store.remove(K('speed-stats')); TV.toast(L('Статистика сброшена', 'Statistics reset')); } }
          ]
        });
      });
      item('hard', L('Сложный режим', 'Hard mode'), function () { return settings.hard ? ON : OFF; },
        function () { settings.hard = !settings.hard; saveSettings(); });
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
      TV.el('p', 'tv-small tv-dim fl-home-lead', L('Состояния отличаются ещё и формой: квадрат, круг, тёмная плитка. Контрастные цвета помогут, если зелёный и жёлтый на твоём экране похожи. Сложный режим: открытые буквы обязательно использовать снова (со следующего слова).',
        'The states differ in shape too: square, circle, dark tile. High-contrast colours help if green and yellow look alike on your screen. Hard mode: letters you have found must be used again (from the next word).'), this.side);
    }
  });

  /* ------------------------------------------------ shared with duel.js (1.2.0) */
  var FL = window.FLX = {
    LANG: LANG, EN: EN, LEN: LEN, ROWS: ROWS, LENGTHS: LENGTHS, lists: lists, hasLen: hasLen, settings: settings,
    norm: norm, evaluate: evaluate, tilesRow: tilesRow, tile: tile, lenText: lenText, lenAdj: lenAdj, quote: quote,
    plural: plural, pointsWord: pointsWord, festiveLook: festiveLook, saveSettings: saveSettings, K: K, MODE_INFO: MODE_INFO,
    freeWord: freeWord, allC: allC, duel: null
  };

  /* test / debugging hooks (read-only helpers, no effect on the game) */
  window.FiveLetters = {
    dailyWord: dailyWord,
    evaluate: evaluate,
    norm: norm,
    isValid: function (w) { var x = norm(w); return LENGTHS.indexOf(x.length) >= 0 && !!lists(x.length).valid[x]; },
    score: scoreFor,
    letterHint: letterHint,
    hintData: hintData,
    lang: LANG,
    keyboard: KB,
    answers: ANSWERS,
    answersOf: function (n) { return lists(n).answers.slice(); },
    lengths: LENGTHS.filter(hasLen),
    spec: spec,
    hardProblem: E.hardProblem,
    evilStep: E.evilStep,
    xmas: XMAS,
    festive: festive
  };

  TV.go('home');
})();
