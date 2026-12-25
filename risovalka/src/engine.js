/* «Рисовалка» — pure game logic: word pools, guess matching, hints, scoring, chain plans.
   No DOM, no TV, no hub: tested in node (tests/test_engine.js). ES5. */
(function (root) {
  'use strict';

  /* ------------------------------------------------------------ text */
  function norm(s) {
    return String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^0-9a-zа-я]/g, '');
  }
  function forms(entry) {
    var list = String(entry || '').split('|'), out = [], i;
    for (i = 0; i < list.length; i++) { var f = list[i].replace(/^\s+|\s+$/g, ''); if (f) { out.push(f); } }
    return out;
  }
  function shown(entry) { return forms(entry)[0] || ''; }

  /* optimal string alignment distance (Levenshtein + swaps of neighbours), stops past `cap` */
  function dist(a, b, cap) {
    var n = a.length, m = b.length, i, j;
    if (cap === undefined) { cap = 99; }
    if (Math.abs(n - m) > cap) { return cap + 1; }
    var d = [], row;
    for (i = 0; i <= n; i++) { row = []; row[0] = i; d.push(row); }
    for (j = 0; j <= m; j++) { d[0][j] = j; }
    for (i = 1; i <= n; i++) {
      var best = cap + 1;
      for (j = 1; j <= m; j++) {
        var c = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
        var v = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
        if (i > 1 && j > 1 && a.charAt(i - 1) === b.charAt(j - 2) && a.charAt(i - 2) === b.charAt(j - 1)) { v = Math.min(v, d[i - 2][j - 2] + 1); }
        d[i][j] = v;
        if (v < best) { best = v; }
      }
      if (best > cap) { return cap + 1; }
    }
    return d[n][m];
  }

  /* how many typos a word of this length forgives */
  function tolerance(len) { return len >= 9 ? 2 : (len >= 5 ? 1 : 0); }

  /* 'right' | 'close' | 'wrong' */
  function judge(guess, entry) {
    var g = norm(guess), list = forms(entry), best = 'wrong', i;
    if (!g) { return 'wrong'; }
    for (i = 0; i < list.length; i++) {
      var a = norm(list[i]);
      if (!a) { continue; }
      var tol = tolerance(a.length), d = dist(g, a, tol + 2);
      if (d <= tol) { return 'right'; }
      /* «большой снеговик» names the thing: the whole answer inside a longer guess */
      if (a.length >= 4 && g.length <= a.length + 12 && g.indexOf(a) >= 0) { return 'right'; }
      if (a.length >= 4 && (d <= tol + 2 || (g.length >= 4 && a.indexOf(g) >= 0 && g.length >= a.length * 0.6))) { best = 'close'; }
    }
    return best;
  }

  /* ------------------------------------------------------------ hints */
  /* letters of the shown word in the order they are revealed (deterministic per seed) */
  function hintOrder(word, rng) {
    var idx = [], i, w = shown(word);
    for (i = 0; i < w.length; i++) { if (/[0-9A-Za-zА-Яа-яЁё]/.test(w.charAt(i))) { idx.push(i); } }
    for (i = idx.length - 1; i > 0; i--) { var j = Math.floor(rng() * (i + 1)), t = idx[i]; idx[i] = idx[j]; idx[j] = t; }
    return idx;
  }
  function letterCount(word) { return norm(shown(word)).length; }
  /* how many letters are open after `frac` of the drawing time */
  function hintsDue(word, frac) {
    var n = letterCount(word), max = Math.floor(n / 3), k = 0;
    if (frac >= 0.45 && n >= 4) { k = 1; }
    if (frac >= 0.65 && n >= 6) { k = 2; }
    if (frac >= 0.82 && n >= 9) { k = 3; }
    return Math.min(k, max);
  }
  /* [{ch, open, gap}] cells of the word for the TV: gap = space/hyphen between words */
  function mask(word, open) {
    var w = shown(word), out = [], i, set = {};
    for (i = 0; i < (open || []).length; i++) { set[open[i]] = true; }
    for (i = 0; i < w.length; i++) {
      var ch = w.charAt(i);
      if (ch === ' ') { out.push({ ch: ' ', gap: true }); }
      else if (!/[0-9A-Za-zА-Яа-яЁё]/.test(ch)) { out.push({ ch: ch, open: true, sign: true }); }
      else { out.push({ ch: ch.toUpperCase(), open: !!set[i] }); }
    }
    return out;
  }

  /* ------------------------------------------------------------ scoring */
  /* guesser: 100..300 by speed, +50 for the first; artist: +40 per guesser, +60 if everybody got it */
  function guessPoints(frac, first) {
    var p = 100 + Math.round(200 * Math.max(0, Math.min(1, 1 - frac)) / 10) * 10;
    return p + (first ? 50 : 0);
  }
  function artistPoints(guessed, guessers) {
    if (!guessed) { return 0; }
    return guessed * 40 + (guessers > 0 && guessed >= guessers ? 60 : 0);
  }

  /* ------------------------------------------------------------ word pools */
  var SETS = {
    base: { title: 'Обычные', lists: ['base'], phrases: ['phrases'] },
    kids: { title: 'Детские', lists: ['kids'], phrases: ['kidsPhrases'] },
    hard: { title: 'Сложные', lists: ['hard'], phrases: ['phrases'] },       /* English only (RISO_WORDS_EN.hard) */
    mix: { title: 'Всё вместе', lists: ['base', 'kids', 'hard'], phrases: ['phrases', 'kidsPhrases'] },
    ny: { title: 'Новогодние', lists: ['ny'], phrases: ['nyPhrases'], season: true }
  };
  function pool(words, set, phrases) {
    var def = SETS[set] || SETS.base, names = phrases ? def.phrases : def.lists, out = [], seen = {}, i, j;
    for (i = 0; i < names.length; i++) {
      var list = words[names[i]] || [];
      for (j = 0; j < list.length; j++) {
        var k = norm(shown(list[j]));
        if (k && !seen[k]) { seen[k] = true; out.push(list[j]); }
      }
    }
    return out;
  }
  /* n entries, avoiding the ones in `used` (a map norm -> true) while possible */
  function deal(list, used, rng, n) {
    var fresh = [], i;
    for (i = 0; i < list.length; i++) { if (!used[norm(shown(list[i]))]) { fresh.push(list[i]); } }
    if (fresh.length < n) { fresh = list.slice(0); }
    var out = [];
    while (out.length < n && fresh.length) { out.push(fresh.splice(Math.floor(rng() * fresh.length), 1)[0]); }
    return out;
  }

  /* ------------------------------------------------------------ chains («Испорченный телефон») */
  /* Chain c belongs to order[c]. Step s of every chain is done by one player, all at the same time:
       own phrases:    s = 0..L-1, player order[(c + s) % n]; s = 0 writes the phrase
       random phrases: s = 1..L,   player order[(c + s - 1) % n]; item 0 is the given phrase
     Odd steps are drawings, even steps are texts (the first phrase or a description). */
  function chainPlan(n, random, maxSteps) {
    var len = Math.max(2, Math.min(n, maxSteps || n));
    return { n: n, random: !!random, len: len, first: random ? 1 : 0, last: random ? len : len - 1 };
  }
  function kindAt(step) { return step % 2 === 1 ? 'draw' : 'text'; }
  function whoAt(plan, chain, step) { return (chain + step - plan.first + plan.n * 4) % plan.n; }
  /* the chain index a player (by position) works on at a step */
  function chainOf(plan, pos, step) { return (pos - step + plan.first + plan.n * 4) % plan.n; }

  /* ------------------------------------------------------------ misc */
  function plural(n, one, few, many) {
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) { return many; }
    if (b > 1 && b < 5) { return few; }
    if (b === 1) { return one; }
    return many;
  }
  function inSeason(d) { var m = d.getMonth(); return m === 11 || (m === 0 && d.getDate() <= 15); }

  root.Riso = {
    norm: norm, forms: forms, shown: shown, dist: dist, tolerance: tolerance, judge: judge,
    hintOrder: hintOrder, hintsDue: hintsDue, mask: mask, letterCount: letterCount,
    guessPoints: guessPoints, artistPoints: artistPoints,
    SETS: SETS, pool: pool, deal: deal,
    chainPlan: chainPlan, kindAt: kindAt, whoAt: whoAt, chainOf: chainOf,
    plural: plural, inSeason: inSeason
  };
})(typeof window !== 'undefined' ? window : this);
