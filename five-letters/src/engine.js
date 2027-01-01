/* «5 букв» / Five Letters — the rules without the screen (1.2.0): marking, hard mode, the evil word, word lists
   of every length. ES5, no DOM; loaded by the TV page (window.FLE) and by node for the tests (module.exports). */
(function (root) {
  'use strict';

  function norm(w) { return String(w).toLowerCase().replace(/ё/g, 'е'); }

  /* Wordle marking: 'c' right place, 'p' in the word elsewhere, 'a' absent. Repeated letters are consumed:
     first all exact matches, then left to right from what is left of the answer. Any length. */
  function evaluate(guess, target) {
    var n = target.length, res = [], left = {}, i, ch;
    for (i = 0; i < n; i++) {
      if (guess.charAt(i) === target.charAt(i)) { res[i] = 'c'; }
      else { res[i] = 'a'; ch = target.charAt(i); left[ch] = (left[ch] || 0) + 1; }
    }
    for (i = 0; i < n; i++) {
      ch = guess.charAt(i);
      if (res[i] !== 'c' && left[ch] > 0) { res[i] = 'p'; left[ch]--; }
    }
    return res;
  }
  function pattern(guess, target) { return evaluate(guess, target).join(''); }

  /* Hard mode (as in the NYT game): a letter shown green must stay in its place, a letter shown yellow (or
     green) must be used again, as many times as the earlier rows proved. `rows` = [{guess, marks}].
     Returns null, or {kind: 'place', pos, ch} / {kind: 'use', ch, count}. */
  function hardProblem(guess, rows) {
    var need = {}, i, j, r, ch, k;
    for (i = 0; i < rows.length; i++) {
      r = rows[i];
      for (j = 0; j < r.marks.length; j++) {
        if (r.marks[j] === 'c' && guess.charAt(j) !== r.guess.charAt(j)) { return { kind: 'place', pos: j, ch: r.guess.charAt(j) }; }
      }
      var cnt = {};
      for (j = 0; j < r.marks.length; j++) {
        if (r.marks[j] !== 'a') { ch = r.guess.charAt(j); cnt[ch] = (cnt[ch] || 0) + 1; }
      }
      for (ch in cnt) { if (!need[ch] || need[ch] < cnt[ch]) { need[ch] = cnt[ch]; } }
    }
    for (ch in need) {
      k = 0;
      for (j = 0; j < guess.length; j++) { if (guess.charAt(j) === ch) { k++; } }
      if (k < need[ch]) { return { kind: 'use', ch: ch, count: need[ch] }; }
    }
    return null;
  }

  /* The evil word (Absurdle): there is no hidden word yet. After each guess every word still possible is put in
     a group by the marks the guess would get against it; the game keeps the biggest group (ties: the one that
     tells less — fewer greens, then fewer yellows, then the first pattern in order) and shows its marks.
     The player wins when only the guessed word is left. `pool` = normalised words. */
  function evilStep(pool, guess) {
    var groups = {}, order = [], i, p;
    for (i = 0; i < pool.length; i++) {
      p = pattern(guess, pool[i]);
      if (!groups[p]) { groups[p] = []; order.push(p); }
      groups[p].push(pool[i]);
    }
    function score(p) {
      var g = 0, y = 0;
      for (var j = 0; j < p.length; j++) { if (p.charAt(j) === 'c') { g++; } else if (p.charAt(j) === 'p') { y++; } }
      return [groups[p].length, -g, -y];
    }
    var best = null, bs = null;
    order.sort();
    for (i = 0; i < order.length; i++) {
      var s = score(order[i]);
      if (!best || s[0] > bs[0] || (s[0] === bs[0] && (s[1] > bs[1] || (s[1] === bs[1] && s[2] > bs[2])))) { best = order[i]; bs = s; }
    }
    return { marks: best ? best.split('') : [], pool: best ? groups[best] : [] };
  }
  /* replay a saved evil game: the pool after every guess (deterministic) */
  function evilReplay(pool, guesses) {
    var marks = [], p = pool, i, st;
    for (i = 0; i < guesses.length; i++) { st = evilStep(p, guesses[i]); marks.push(st.marks); p = st.pool; }
    return { marks: marks, pool: p };
  }

  /* --------------------------------------------------------------- word lists
     lists(lang, len, data) -> {answers: [display spelling], valid: {norm: 1}} built once per language and length.
     data: {answers5, packed5, xmas5} for five letters, FIVE_LEN[lang][len] for the others. */
  var cache = {};
  function unpack(packed, n, into) {
    for (var i = 0; i + n <= packed.length; i += n) { into[packed.substr(i, n)] = 1; }
    return into;
  }
  function makeLists(key, answers, packed, n, extra) {
    if (cache[key]) { return cache[key]; }
    var valid = unpack(packed || '', n, {}), i;
    for (i = 0; i < answers.length; i++) { valid[norm(answers[i])] = 1; }
    if (extra) { for (i = 0; i < extra.length; i++) { valid[norm(extra[i])] = 1; } }
    cache[key] = { answers: answers, valid: valid, len: n };
    return cache[key];
  }

  /* n distinct answers (multi-board), avoiding `avoid` where possible */
  function pickDistinct(list, n, rnd, avoid) {
    var out = [], tries = 0, w;
    while (out.length < n && tries < 400) {
      w = list[Math.floor(rnd() * list.length)];
      tries++;
      if (out.indexOf(w) >= 0) { continue; }
      if (avoid && avoid.indexOf(w) >= 0 && tries < 200) { continue; }
      out.push(w);
    }
    return out;
  }

  var FLE = { norm: norm, evaluate: evaluate, pattern: pattern, hardProblem: hardProblem, evilStep: evilStep,
              evilReplay: evilReplay, makeLists: makeLists, pickDistinct: pickDistinct, LENGTHS: [4, 5, 6, 7, 8] };
  if (typeof module !== 'undefined' && module.exports) { module.exports = FLE; } else { root.FLE = FLE; }
})(this);
