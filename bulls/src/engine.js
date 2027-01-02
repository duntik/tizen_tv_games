/* «Быки и коровы» / Bulls and Cows — the rules, the codes, the word lists and the computer players (global Bulls, also
   a Node module). No DOM and no clock of its own: times are passed in, and the long jobs (narrowing down the codes
   that are still possible, the computer's search) are stepped by the caller in small slices.

   A code: `len` symbols of an alphabet. Kinds:
     digits  0–9, 3–6 long, unique digits by default (or repeats allowed)
     words   a noun of 4–6 letters from the word list of the language (ё = е); any word by default, or unique letters
     colors  4–6 pegs of 6–8 colours (symbols '0'…'7'), repeats allowed by default (Mastermind)
   A guess is a code of the same kind; the answer: bulls (the right symbol in the right place) and cows (a symbol of the
   code in another place). With repeats: cows = Σ over symbols min(in the guess, in the code) − bulls.

   A game (plain JSON, kept in localStorage by the game):
     {v, spec, mode, race, np (seats), sides: [{m: [seats], t: lock, rows: [{g, b, c, by, at} | {skip, by, at}], cr
      (guesses when cracked, 0 = not yet), ct (ms from the start to the crack), gu (gave up), q (left the game)}],
      locks: [{s: [seats who set it; [] = the computer], code, set}], phase: 'set' | 'play', turn (a side), first,
      fair: 'equal' | 'first', max (0 = no limit), t0 (the start of play), over, end: 'cracked' | 'max' | 'giveup' |
      'quit' | null, winner: side | 'D' | null, best: [sides]}
   Modes: duel (turns), race (everyone at their own pace), solo (one side cracks the computer's code), daily (like solo,
   the code of the day; every side cracks the same code), watch (the computer cracks a player's code). */
var Bulls = (function () {
  'use strict';
  var B = {};
  var W0 = typeof BullsWords !== 'undefined' ? BullsWords : null;
  B.KINDS = ['digits', 'words', 'colors'];
  B.LENS = { digits: [3, 4, 5, 6], words: [4, 5, 6], colors: [4, 5, 6] };
  B.NCOLS = [6, 7, 8];
  B.MODES = ['duel', 'race', 'solo', 'daily', 'watch'];
  /* the pegs: a colour and a shape each, so they read without telling colours apart */
  B.PEGS = [['#e5484d', '●'], ['#3b82f6', '▲'], ['#f5c518', '■'], ['#2fb66a', '◆'], ['#9b5de5', '★'], ['#f08c2e', '✚'], ['#f4f1e8', '⬟'], ['#ff5fa2', '♥']];
  B.fold = function (s) { return String(s === undefined || s === null ? '' : s).toLowerCase().replace(/ё/g, 'е'); };

  B.rng = function (seed) {
    var a = 0, s = String(seed === undefined ? Math.random() : seed);
    for (var i = 0; i < s.length; i++) { a = (Math.imul(a ^ s.charCodeAt(i), 2654435761) + i) | 0; }
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  function pick(list, r) { return list[Math.floor(r() * list.length)]; }

  /* ================================================================ word lists
     BullsWords.<lang> = {alpha, lens: {len: [tier1, tier2, tier3, tier4]}} — each a space-separated string. */
  var DICTS = {};
  B.setWords = function (w) { W0 = w; DICTS = {}; SPACES = {}; };
  B.hasWords = function (lang) { return !!(W0 && W0[lang]); };
  B.alphaOf = function (lang) { return W0 && W0[lang] ? W0[lang].alpha : ''; };
  B.dict = function (lang, len) {
    var key = lang + len;
    if (DICTS[key]) { return DICTS[key]; }
    var src = W0 && W0[lang] && W0[lang].lens && W0[lang].lens[len];
    if (!src) { return null; }
    var d = { lang: lang, len: len, alpha: W0[lang].alpha, list: [], tier: [], idx: {}, tiers: [0, 0, 0, 0] };
    for (var t = 0; t < 4; t++) {
      var ws = src[t] ? src[t].split(' ') : [];
      for (var i = 0; i < ws.length; i++) { if (ws[i]) { d.idx[ws[i]] = d.list.length; d.list.push(ws[i]); d.tier.push(t + 1); d.tiers[t]++; } }
    }
    DICTS[key] = d;
    return d;
  };
  B.isWord = function (lang, w) { w = B.fold(w); var d = B.dict(lang, w.length); return !!(d && d.idx.hasOwnProperty(w)); };
  B.wordTier = function (lang, w) { w = B.fold(w); var d = B.dict(lang, w.length); return d && d.idx.hasOwnProperty(w) ? d.tier[d.idx[w]] : 0; };

  /* ================================================================ codes
     spec: {kind, len, rep, lang (words), ncol (colors)} → normalised, with the alphabet */
  B.spec = function (o) {
    o = o || {};
    var kind = B.KINDS.indexOf(o.kind) >= 0 ? o.kind : 'digits', lens = B.LENS[kind];
    var len = lens.indexOf(+o.len) >= 0 ? +o.len : (kind === 'words' ? 5 : 4);
    var s = { kind: kind, len: len, rep: o.rep === undefined ? kind !== 'digits' : !!o.rep };
    if (kind === 'digits') { s.alpha = '0123456789'; }
    else if (kind === 'colors') { s.ncol = B.NCOLS.indexOf(+o.ncol) >= 0 ? +o.ncol : 6; s.alpha = '01234567'.slice(0, s.ncol); }
    else { s.lang = o.lang === 'en' ? 'en' : 'ru'; s.alpha = B.alphaOf(s.lang) || (s.lang === 'en' ? 'abcdefghijklmnopqrstuvwxyz' : 'абвгдежзийклмнопрстуфхцчшщъыьэюя'); }
    return s;
  };
  B.score = function (a, b) {
    var bulls = 0, common = 0, cnt = {}, i, ch;
    for (i = 0; i < a.length; i++) { if (a.charAt(i) === b.charAt(i)) { bulls++; } cnt[a.charAt(i)] = (cnt[a.charAt(i)] || 0) + 1; }
    for (i = 0; i < b.length; i++) { ch = b.charAt(i); if (cnt[ch]) { cnt[ch]--; common++; } }
    return [bulls, common - bulls];
  };
  function repeated(s) { for (var i = 0; i < s.length; i++) { if (s.indexOf(s.charAt(i)) !== i) { return s.charAt(i); } } return ''; }
  B.repeated = repeated;
  /* is s a code of this kind? {ok, why: 'len' | 'sym' | 'rep' | 'dict', code (folded), ch} */
  B.valid = function (spec, s) {
    var c = spec.kind === 'words' ? B.fold(s) : String(s === undefined || s === null ? '' : s);
    if (c.length !== spec.len) { return { ok: false, why: 'len', code: c }; }
    for (var i = 0; i < c.length; i++) { if (spec.alpha.indexOf(c.charAt(i)) < 0) { return { ok: false, why: 'sym', code: c, ch: c.charAt(i) }; } }
    var r = repeated(c);
    if (r && !spec.rep) { return { ok: false, why: 'rep', code: c, ch: r }; }
    if (spec.kind === 'words' && !B.isWord(spec.lang, c)) { return { ok: false, why: 'dict', code: c }; }
    return { ok: true, code: c };
  };

  /* ================================================================ the space of codes
     Every code of a spec, by index: digits / colours with repeats in base n; without repeats in a mixed radix over the
     symbols still free (no table); words: the word list (minus words with a repeated letter when repeats are off). */
  var SPACES = {};
  function Space(spec) {
    this.spec = spec; this.len = spec.len; this.n = spec.alpha.length;
    this.words = null;
    if (spec.kind === 'words') {
      var d = B.dict(spec.lang, spec.len), list = [], tier = [];
      if (d) { for (var i = 0; i < d.list.length; i++) { if (spec.rep || !repeated(d.list[i])) { list.push(d.list[i]); tier.push(d.tier[i]); } } }
      this.words = list; this.tier = tier; this.size = list.length;
      this.tab = new Uint8Array(Math.max(1, list.length * spec.len));
      var idx = {};
      for (i = 0; i < spec.alpha.length; i++) { idx[spec.alpha.charAt(i)] = i; }
      this.idx = idx;
      for (i = 0; i < list.length; i++) { for (var j = 0; j < spec.len; j++) { this.tab[i * spec.len + j] = idx[list[i].charAt(j)]; } }
      this.widx = {};
      for (i = 0; i < list.length; i++) { this.widx[list[i]] = i; }
    } else if (spec.rep) {
      this.size = Math.pow(this.n, this.len);
    } else {
      var s = 1;
      for (var k = 0; k < this.len; k++) { s *= this.n - k; }
      this.size = s;
    }
  }
  /* the symbols (alphabet indexes) of code i into out */
  Space.prototype.decode = function (i, out) {
    var L = this.len, n = this.n, j;
    if (this.words) { var o = i * L; for (j = 0; j < L; j++) { out[j] = this.tab[o + j]; } return out; }
    if (this.spec.rep) { for (j = L - 1; j >= 0; j--) { out[j] = i % n; i = Math.floor(i / n); } return out; }
    var used = 0;
    for (j = 0; j < L; j++) {
      var r = n - j, d = i % r;
      i = Math.floor(i / r);
      for (var s = 0; s < n; s++) { if (!(used & (1 << s))) { if (d === 0) { out[j] = s; used |= 1 << s; break; } d--; } }
    }
    return out;
  };
  Space.prototype.str = function (i) {
    if (this.words) { return this.words[i]; }
    var out = [], a = this.spec.alpha;
    this.decode(i, out);
    var s = '';
    for (var j = 0; j < out.length; j++) { s += a.charAt(out[j]); }
    return s;
  };
  Space.prototype.index = function (code) {
    if (this.words) { return this.widx.hasOwnProperty(code) ? this.widx[code] : -1; }
    var a = this.spec.alpha, n = this.n, L = this.len, i, j;
    if (this.spec.rep) { var x = 0; for (j = 0; j < L; j++) { x = x * n + a.indexOf(code.charAt(j)); } return x; }
    var used = 0, digits = [];
    for (j = 0; j < L; j++) {
      var s = a.indexOf(code.charAt(j)), d = 0;
      for (i = 0; i < s; i++) { if (!(used & (1 << i))) { d++; } }
      used |= 1 << s; digits.push(d);
    }
    var v = 0, mul = 1;
    for (j = 0; j < L; j++) { v += digits[j] * mul; mul *= n - j; }
    return v;
  };
  Space.prototype.syms = function (code, out) { var a = this.spec.alpha; for (var j = 0; j < this.len; j++) { out[j] = a.indexOf(code.charAt(j)); } return out; };
  B.space = function (spec) {
    var key = spec.kind + ':' + spec.len + ':' + (spec.rep ? 1 : 0) + ':' + (spec.lang || '') + ':' + (spec.ncol || '');
    return SPACES[key] || (SPACES[key] = new Space(spec));
  };
  B.Space = Space;
  /* the answer of a guess (symbol array g, its counts gc) to code x: bulls × (len + 1) + cows. used: scratch counts. */
  function fb(g, gc, x, used, L) {
    var b = 0, c = 0, j;
    for (j = 0; j < L; j++) {
      var s = x[j];
      if (s === g[j]) { b++; }
      if (used[s] < gc[s]) { used[s]++; c++; }
    }
    for (j = 0; j < L; j++) { used[x[j]] = 0; }
    return b * (L + 1) + (c - b);
  }
  B.fbCode = fb;

  /* a random code (the computer's secret): words from the commonest tier(s) */
  B.randomCode = function (spec, r, tierMax) {
    r = r || Math.random;
    var sp = B.space(spec);
    if (sp.words) {
      var ok = [];
      for (var i = 0; i < sp.words.length; i++) { if (sp.tier[i] <= (tierMax || 1)) { ok.push(i); } }
      if (!ok.length) { for (i = 0; i < sp.words.length; i++) { ok.push(i); } }
      return ok.length ? sp.words[pick(ok, r)] : '';
    }
    return sp.str(Math.floor(r() * sp.size));
  };

  /* ================================================================ codes still possible
     Cands(space): the codes consistent with the rows so far. list null = the whole space. Brought up to date by
     step(ms), one row at a time, resumable anywhere (so it runs in slices of a few ms). */
  function Cands(space) {
    this.sp = space; this.list = null; this.n = space.size; this.done = 0; this.todo = [];
    this.job = null; this.steps = 0;
  }
  Cands.prototype.want = function (rows) {
    var real = [];
    for (var i = 0; i < rows.length; i++) { if (!rows[i].skip && rows[i].g) { real.push(rows[i]); } }
    if (real.length < this.done + this.todo.length + (this.job ? 1 : 0)) { this.list = null; this.n = this.sp.size; this.done = 0; this.todo = []; this.job = null; }
    var have = this.done + (this.job ? 1 : 0) + this.todo.length;
    for (i = have; i < real.length; i++) { this.todo.push(real[i]); }
    return this.ready();
  };
  Cands.prototype.ready = function () { return !this.job && !this.todo.length; };
  Cands.prototype.step = function (ms, clock) {
    var now = clock || Date.now, t0 = ms ? now() : 0, sp = this.sp, L = sp.len, k = 0;
    while (!this.ready()) {
      if (!this.job) {
        var row = this.todo.shift(), g = sp.syms(row.g, []), gc = new Uint8Array(sp.n);
        for (var j = 0; j < L; j++) { gc[g[j]]++; }
        var src = this.list, total = src ? src.length : sp.size;
        this.job = { g: g, gc: gc, want: row.b * (L + 1) + row.c, src: src, total: total, pos: 0, out: new Int32Array(Math.max(1, total)), k: 0, x: new Uint8Array(L), used: new Uint8Array(sp.n) };
      }
      var J = this.job, x = J.x;
      while (J.pos < J.total) {
        var id = J.src ? J.src[J.pos] : J.pos;
        J.pos++;
        sp.decode(id, x);
        if (fb(J.g, J.gc, x, J.used, L) === J.want) { J.out[J.k++] = id; }
        if (++k % 512 === 0) { this.steps += 512; if (ms && now() - t0 >= ms) { return false; } }
      }
      this.list = J.out.subarray ? new Int32Array(J.out.subarray(0, J.k)) : J.out.slice(0, J.k);
      this.n = J.k; this.job = null; this.done++;
    }
    this.steps += k % 512;
    return true;
  };
  Cands.prototype.all = function (cap) {
    var out = [], n = this.list ? this.list.length : this.sp.size;
    for (var i = 0; i < n && (!cap || out.length < cap); i++) { out.push(this.sp.str(this.list ? this.list[i] : i)); }
    return out;
  };
  Cands.prototype.get = function (i) { return this.list ? this.list[i] : i; };
  B.Cands = Cands;
  B.cands = function (spec, rows) { var c = new Cands(B.space(spec)); c.want(rows || []); c.step(0); return c; };

  /* ================================================================ the game */
  B.newGame = function (o) {
    var spec = B.spec(o.spec || {}), mode = B.MODES.indexOf(o.mode) >= 0 ? o.mode : 'duel', np = Math.max(1, Math.min(4, +o.np || 2));
    var E = { v: 1, spec: spec, mode: mode, race: mode !== 'duel', np: np, sides: [], locks: [], phase: 'set', first: 0, turn: 0,
              fair: o.fair === 'first' ? 'first' : 'equal', max: +o.max || 0, t0: 0, over: false, end: null, winner: null, best: [] };
    var i, r = B.rng(o.seed);
    function side(m, t) { E.sides.push({ m: m, t: t, rows: [], cr: 0, ct: 0, gu: false, q: false }); }
    if (mode === 'solo' || mode === 'daily') {
      E.locks.push({ s: [], code: o.code || B.randomCode(spec, r, 1), set: true });
      for (i = 0; i < np; i++) { side([i], 0); }
    } else if (mode === 'watch') {
      /* seat 0 sets a code, the computer (seat 1) cracks it */
      E.np = 2;
      E.locks.push({ s: [0], code: '', set: false });
      side([1], 0);
    } else if (o.teams && np === 4) {
      E.teams = true;
      E.locks.push({ s: [0, 2], code: '', set: false }); E.locks.push({ s: [1, 3], code: '', set: false });
      side([0, 2], 1); side([1, 3], 0);
    } else {
      np = E.np = Math.max(2, np);
      for (i = 0; i < np; i++) { E.locks.push({ s: [i], code: '', set: false }); }
      for (i = 0; i < np; i++) { side([i], (i + 1) % np); }
    }
    E.first = Math.max(0, +o.first || 0) % E.sides.length;
    E.turn = E.first;
    if (allSet(E)) { E.phase = 'play'; E.t0 = +o.at || 0; }
    return E;
  };
  B.copy = function (E) { return JSON.parse(JSON.stringify(E)); };
  function allSet(E) { for (var i = 0; i < E.locks.length; i++) { if (!E.locks[i].set) { return false; } } return true; }
  B.allSet = allSet;
  B.lockOf = function (E, seat) { for (var i = 0; i < E.locks.length; i++) { if (E.locks[i].s.indexOf(seat) >= 0) { return i; } } return -1; };
  B.sideOf = function (E, seat) { for (var i = 0; i < E.sides.length; i++) { if (E.sides[i].m.indexOf(seat) >= 0) { return i; } } return -1; };
  /* the seat who guesses next for a side (teammates take turns) */
  B.guesser = function (E, s) { var S = E.sides[s]; return S.m[S.rows.length % S.m.length]; };
  /* set a lock's code (a seat of its setters, or the computer for a lock without setters) */
  B.setCode = function (E, lock, code, at) {
    var L = E.locks[lock];
    if (!L || E.phase !== 'set' || E.over) { return { ok: false, why: 'phase' }; }
    var r = B.valid(E.spec, code);
    if (!r.ok) { return r; }
    L.code = r.code; L.set = true;
    if (allSet(E)) { E.phase = 'play'; E.t0 = +at || 0; E.turn = firstLive(E, E.first); }
    return { ok: true, code: r.code };
  };
  B.unset = function (E, lock) { var L = E.locks[lock]; if (L && E.phase === 'set' && L.s.length) { L.code = ''; L.set = false; return true; } return false; };
  /* the fewest guesses anyone has cracked a code in (0 = nobody yet) */
  function bestK(E) { var k = 0; for (var i = 0; i < E.sides.length; i++) { var c = E.sides[i].cr; if (c && (!k || c < k)) { k = c; } } return k; }
  B.bestK = bestK;
  /* can this side still guess? (not cracked, not given up, not out of guesses, not beyond the best crack) */
  function live(E, s) {
    var S = E.sides[s], n = S.rows.length, k = bestK(E);
    if (S.cr || S.gu || S.q) { return false; }
    if (E.max && n >= E.max) { return false; }
    if (k && n >= k && E.sides.length > 1) { return false; }
    return true;
  }
  B.live = function (E, s) { return !E.over && E.phase === 'play' && live(E, s); };
  function firstLive(E, from) {
    var n = E.sides.length;
    for (var k = 0; k < n; k++) { var s = (from + k) % n; if (live(E, s)) { return s; } }
    return from % n;
  }
  function advance(E, s) {
    if (E.race) { return; }
    E.turn = firstLive(E, s + 1);
  }
  function checkEnd(E) {
    var i, n = E.sides.length, any = false, k = bestK(E);
    if (k && E.fair === 'first' && n > 1) { finish(E, 'cracked'); return; }
    for (i = 0; i < n; i++) { if (live(E, i)) { any = true; } }
    if (!any) { finish(E, k ? 'cracked' : 'max'); }
  }
  function finish(E, why) {
    var i, n = E.sides.length, k = bestK(E), best = [];
    E.over = true;
    E.end = why;
    if (k) {
      for (i = 0; i < n; i++) { if (E.sides[i].cr === k) { best.push(i); } }
      if (best.length > 1 && E.race) {
        /* a race: the same number of guesses — the quicker one */
        var t = Infinity;
        best.forEach(function (s) { t = Math.min(t, E.sides[s].ct); });
        best = best.filter(function (s) { return E.sides[s].ct === t; });
      }
    } else {
      /* nobody cracked a code: those who did not give up share it (one of them: the others gave up, so it wins) */
      for (i = 0; i < n; i++) { if (!E.sides[i].gu && !E.sides[i].q) { best.push(i); } }
      if (best.length < n) { E.end = 'giveup'; }
      if (n === 1) { E.end = E.sides[0].gu || E.sides[0].q ? 'giveup' : 'max'; best = []; }
    }
    E.best = best;
    E.winner = best.length === 1 ? best[0] : (best.length > 1 ? 'D' : null);
  }
  /* a guess of side s. {ok, why: 'over' | 'phase' | 'turn' | 'done' | 'len' | 'sym' | 'rep' | 'dict' | 'again', b, c, code} */
  B.guess = function (E, s, code, at, by) {
    var S = E.sides[s];
    if (!S || E.over) { return { ok: false, why: 'over' }; }
    if (E.phase !== 'play') { return { ok: false, why: 'phase' }; }
    if (!live(E, s)) { return { ok: false, why: 'done' }; }
    if (!E.race && E.turn !== s) { return { ok: false, why: 'turn' }; }
    var r = B.valid(E.spec, code);
    if (!r.ok) { return r; }
    for (var i = 0; i < S.rows.length; i++) { if (S.rows[i].g === r.code) { return { ok: false, why: 'again', code: r.code }; } }
    var sc = B.score(r.code, E.locks[S.t].code);
    var row = { g: r.code, b: sc[0], c: sc[1], by: by === undefined ? B.guesser(E, s) : by, at: +at || 0 };
    S.rows.push(row);
    if (sc[0] === E.spec.len) { S.cr = S.rows.length; S.ct = Math.max(0, (+at || 0) - (E.t0 || 0)); }
    advance(E, s);
    checkEnd(E);
    return { ok: true, b: sc[0], c: sc[1], code: r.code, cracked: !!S.cr, row: row };
  };
  /* the turn ran out: it counts as a turn, with no guess */
  B.skip = function (E, s, at) {
    var S = E.sides[s];
    if (!S || E.over || E.phase !== 'play' || !live(E, s) || (!E.race && E.turn !== s)) { return false; }
    S.rows.push({ skip: 1, by: B.guesser(E, s), at: +at || 0 });
    advance(E, s);
    checkEnd(E);
    return true;
  };
  B.giveUp = function (E, s) {
    var S = E.sides[s];
    if (!S || E.over || S.gu || S.cr) { return false; }
    S.gu = true;
    if (E.phase !== 'play') { finish(E, 'giveup'); return true; }
    if (E.turn === s) { advance(E, s); }
    var others = E.sides.filter(function (X, i) { return i !== s && !X.gu && !X.q; });
    if (E.sides.length > 1 && others.length === 1 && !bestK(E) && !E.race) { finish(E, 'giveup'); return true; }
    checkEnd(E);
    return true;
  };
  /* a player left: the game ends, the best of the others win (the one left, or those who cracked) */
  B.quit = function (E, seat) {
    if (E.over) { return; }
    var s = B.sideOf(E, seat);
    if (s >= 0) { E.sides[s].q = true; }
    var k = bestK(E), best = [];
    E.over = true; E.end = 'quit';
    E.sides.forEach(function (S, i) { if (!S.q && (!k || S.cr === k)) { best.push(i); } });
    E.best = best;
    E.winner = best.length === 1 ? best[0] : (best.length > 1 ? 'D' : null);
  };
  B.lastRow = function (S) { return S.rows.length ? S.rows[S.rows.length - 1] : null; };
  B.guesses = function (S) { return S.rows.filter(function (r) { return !r.skip; }).length; };

  /* ================================================================ the code of the day
     The same for everyone: a seed from the date (YYYY-MM-DD) and the kind. digits: 4 unique digits; words: a common
     5-letter noun of the language; colours: 4 pegs of 6, repeats allowed. */
  B.dailySpec = function (kind, lang) {
    if (kind === 'words') { return B.spec({ kind: 'words', len: 5, rep: true, lang: lang }); }
    if (kind === 'colors') { return B.spec({ kind: 'colors', len: 4, rep: true, ncol: 6 }); }
    return B.spec({ kind: 'digits', len: 4, rep: false });
  };
  B.daily = function (date, kind, lang) {
    var spec = B.dailySpec(kind, lang), r = B.rng('bulls-daily:' + date + ':' + kind + ':' + (kind === 'words' ? spec.lang : ''));
    return { spec: spec, code: B.randomCode(spec, r, 1) };
  };
  B.dateKey = function (d) { d = d || new Date(); function p(x) { return (x < 10 ? '0' : '') + x; } return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };

  /* ================================================================ the computer
     B.think(E, side, level, opts) → {step(ms), done, move (a code), force(), iters, spent}. First the codes still
     possible (Cands, shared with the hints when opts.cands is given), then the guess:
       easy   — a random code that fits the last two answers only (it forgets the older ones), never one it tried;
                every third guess fits them all
       medium — a random code that fits every answer so far
       hard   — the guess that leaves the fewest codes on average (Knuth-style: every candidate guess is scored by how
                it splits the codes still possible; the sum of the squares of the parts, then the largest part), with a
                code that may be the answer preferred; a sample when there are too many. The first guess is a fixed
                good pattern (different symbols, or pairs for codes with repeats).
     Every step is bounded by time; force() takes the best found so far. */
  B.levels = ['easy', 'medium', 'hard'];
  var POOL = 320, EVAL = 900, EASY_MEM = 2;
  B.think = function (E, side, level, opts) {
    opts = opts || {};
    var S = E.sides[side], spec = E.spec, sp = B.space(spec), r = B.rng(opts.seed === undefined ? Math.random() : opts.seed);
    var cands = opts.cands || new Cands(sp), rows = S.rows, L = spec.len, tried = {};
    rows.forEach(function (x) { if (x.g) { tried[x.g] = 1; } });
    cands.want(rows);
    var clock = opts.now || Date.now;
    var th = { done: false, move: null, iters: 0, spent: 0, stage: 'filter', level: level };
    var real = rows.filter(function (x) { return !x.skip && x.g; });
    var ch = null;     /* the choosing job of hard */
    var ez = null;     /* the sampling job of easy */
    function firstGuess() {
      if (sp.words) { return null; }
      var a = spec.alpha, s = '', syms = [], i;
      for (i = 0; i < a.length; i++) { syms.push(a.charAt(i)); }
      for (i = syms.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)), t = syms[i]; syms[i] = syms[j]; syms[j] = t; }
      if (!spec.rep) { return syms.slice(0, L).join(''); }
      for (i = 0; i < L; i++) { s += syms[Math.floor(i / 2)]; }
      return s;
    }
    function randomCand() {
      var n = cands.n;
      for (var t = 0; t < 8 && n; t++) { var c = sp.str(cands.get(Math.floor(r() * n))); if (!tried[c]) { return c; } }
      for (var i = 0; i < n; i++) { var c2 = sp.str(cands.get(i)); if (!tried[c2]) { return c2; } }
      return n ? sp.str(cands.get(0)) : null;
    }
    function startChoose() {
      var n = cands.n, pool = [], ev = [], seen = {}, i, id;
      if (n <= POOL) { for (i = 0; i < n; i++) { pool.push(cands.get(i)); seen[cands.get(i)] = 1; } }
      else { for (i = 0; i < POOL; i++) { id = cands.get(Math.floor(r() * n)); if (!seen[id]) { seen[id] = 1; pool.push(id); } } }
      var ncand = pool.length;
      /* with few codes left, codes that can't be the answer may split them better */
      if (n > 2 && n <= 120) { for (i = 0; i < 160; i++) { id = Math.floor(r() * sp.size); if (!seen[id]) { seen[id] = 1; pool.push(id); } } }
      if (n <= EVAL) { for (i = 0; i < n; i++) { ev.push(cands.get(i)); } }
      else { for (i = 0; i < EVAL; i++) { ev.push(cands.get(Math.floor(r() * n))); } }
      var evx = new Uint8Array(ev.length * L), x = new Uint8Array(L);
      for (i = 0; i < ev.length; i++) { sp.decode(ev[i], x); for (var j = 0; j < L; j++) { evx[i * L + j] = x[j]; } }
      ch = { pool: pool, ncand: ncand, ev: evx, nev: ev.length, pos: 0, best: null, bestCost: Infinity, bestWorst: Infinity,
             parts: new Int32Array((L + 1) * (L + 1)), g: new Uint8Array(L), gc: new Uint8Array(sp.n), used: new Uint8Array(sp.n), xs: new Uint8Array(L) };
    }
    function chooseStep(ms, t0) {
      var c = ch, L1 = L + 1, win = L * L1, k = 0;
      while (c.pos < c.pool.length) {
        var id = c.pool[c.pos], g = c.g, gc = c.gc, parts = c.parts, j;
        sp.decode(id, g);
        for (j = 0; j < sp.n; j++) { gc[j] = 0; }
        for (j = 0; j < L; j++) { gc[g[j]]++; }
        for (j = 0; j < parts.length; j++) { parts[j] = 0; }
        var xs = c.xs;
        for (var e = 0; e < c.nev; e++) {
          for (j = 0; j < L; j++) { xs[j] = c.ev[e * L + j]; }
          parts[fb(g, gc, xs, c.used, L)]++;
        }
        var cost = 0, worst = 0;
        for (j = 0; j < parts.length; j++) { if (j !== win) { cost += parts[j] * parts[j]; if (parts[j] > worst) { worst = parts[j]; } } }
        /* a code that may be the answer: a little better than an equal one that can't */
        var adj = cost - (c.pos < c.ncand ? 0.5 : 0);
        var code = sp.str(id);
        if (!tried[code] && (adj < c.bestCost || (adj === c.bestCost && worst < c.bestWorst))) { c.bestCost = adj; c.bestWorst = worst; c.best = code; }
        c.pos++;
        th.iters++;
        k += c.nev;
        if (ms && k >= 256 && clock() - t0 >= ms) { return false; }
      }
      return true;
    }
    function easyStep(ms, t0) {
      /* a random code that fits the last two answers */
      if (!ez) {
        var last = real.slice(-EASY_MEM).map(function (x) { var g = sp.syms(x.g, []), gc = new Uint8Array(sp.n); g.forEach(function (s) { gc[s]++; }); return { g: g, gc: gc, want: x.b * (L + 1) + x.c }; });
        ez = { last: last, tries: 0, x: new Uint8Array(L), used: new Uint8Array(sp.n) };
      }
      var k = 0;
      while (ez.tries < 60000) {
        ez.tries++; th.iters++;
        var id = Math.floor(r() * sp.size), ok = true;
        sp.decode(id, ez.x);
        for (var q = 0; q < ez.last.length && ok; q++) { if (fb(ez.last[q].g, ez.last[q].gc, ez.x, ez.used, L) !== ez.last[q].want) { ok = false; } }
        if (ok) { var c = sp.str(id); if (!tried[c]) { th.move = c; return true; } }
        if (++k % 256 === 0 && ms && clock() - t0 >= ms) { return false; }
      }
      return true;
    }
    th.step = function (ms) {
      if (th.done) { return true; }
      var t0 = clock();
      try {
        if (th.stage === 'filter') {
          if (level === 'easy') { th.stage = 'easy'; }
          else if (!cands.step(ms, clock)) { th.spent += clock() - t0; return false; }
          else { th.stage = 'choose'; }
        }
        if (th.stage === 'easy') {
          if (!real.length) { th.move = firstGuess() || B.randomCode(spec, r, 2); th.done = true; }
          else if (real.length % 3 === 0) { th.stage = 'filter2'; }
          else if (easyStep(ms, t0)) {
            if (!th.move) { th.stage = 'filter2'; }
            else { th.done = true; }
          }
          if (!th.done && th.stage === 'easy') { th.spent += clock() - t0; return false; }
        }
        if (th.stage === 'filter2') {
          if (!cands.step(ms, clock)) { th.spent += clock() - t0; return false; }
          th.move = randomCand(); th.done = true;
        }
        if (th.stage === 'choose') {
          if (level === 'medium' || !real.length && sp.words === null && level === 'hard') {
            th.move = level === 'hard' ? firstGuess() : randomCand();
            if (!th.move) { th.move = randomCand(); }
            th.done = true;
          } else if (cands.n <= 2) {
            th.move = randomCand(); th.done = true;
          } else {
            if (!ch) { startChoose(); }
            if (chooseStep(ms, t0)) { th.move = ch.best || randomCand(); th.done = true; }
          }
        }
      } catch (e) { th.move = th.move || randomCand() || B.randomCode(spec, r, 4); th.done = true; }
      th.spent += clock() - t0;
      if (th.done && !th.move) { th.move = B.randomCode(spec, r, 4); }
      return th.done;
    };
    th.force = function () {
      if (th.done) { return; }
      if (ch && ch.best) { th.move = ch.best; }
      else if (cands.ready()) { th.move = randomCand(); }
      else if (th.stage === 'easy' && ez) { th.move = null; }
      if (!th.move) {
        /* not even the filter finished: the last code found that fits what is known so far */
        th.move = B.randomCode(spec, r, 2);
        for (var q = 0; q < 5 && tried[th.move]; q++) { th.move = B.randomCode(spec, r, 4); }
      }
      th.done = true;
    };
    th.cands = cands;
    return th;
  };
  /* the whole search at once (tests, the LG smoke test) */
  B.pick = function (E, side, level, opts) { var th = B.think(E, side, level, opts); th.step(0); if (!th.done) { th.force(); } return th.move; };

  /* ================================================================ words for the TV */
  var lang = 'ru';
  function W(ru, en) { return lang === 'en' ? en : ru; }
  B.setLang = function (l) { lang = l === 'en' ? 'en' : 'ru'; };
  B.levelName = function (lv) { return { easy: W('лёгкий', 'easy'), medium: W('средний', 'medium'), hard: W('сложный', 'hard') }[lv] || lv; };
  /* «4 цифры», «5 букв», «4 фишки» */
  B.unitName = function (spec, n) {
    n = n === undefined ? spec.len : n;
    var k = n % 10 === 1 && n % 100 !== 11 ? 0 : (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 1 : 2);
    if (spec.kind === 'words') { return n + ' ' + W(['буква', 'буквы', 'букв'][k], n === 1 ? 'letter' : 'letters'); }
    if (spec.kind === 'colors') { return n + ' ' + W(['фишка', 'фишки', 'фишек'][k], n === 1 ? 'peg' : 'pegs'); }
    return n + ' ' + W(['цифра', 'цифры', 'цифр'][k], n === 1 ? 'digit' : 'digits');
  };
  B.plural = function (n, ru3, en2) { var k = n % 10 === 1 && n % 100 !== 11 ? 0 : (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 1 : 2); return n + ' ' + W(ru3[k], n === 1 ? en2[0] : en2[1]); };
  B.bullsText = function (b) { return B.plural(b, ['бык', 'быка', 'быков'], ['bull', 'bulls']); };
  B.cowsText = function (c) { return B.plural(c, ['корова', 'коровы', 'коров'], ['cow', 'cows']); };
  B.whyText = function (why, spec, ch) {
    var u = spec ? B.unitName(spec) : '';
    var what = spec && spec.kind === 'words' ? W('Буквы', 'Letters') : (spec && spec.kind === 'colors' ? W('Цвета', 'Colours') : W('Цифры', 'Digits'));
    return {
      over: W('Игра окончена', 'The game is over'), phase: W('Сейчас не время для этого', 'Not now'), turn: W('Сейчас не твой ход', 'It isn\'t your turn'),
      done: W('Ты больше не ходишь в этой партии', 'You have no more guesses in this game'),
      len: W('Нужно ', 'It takes ') + u, sym: W('Такого символа нет', 'No such symbol') + (ch ? ': ' + ch : ''),
      rep: what + W(' не должны повторяться', ' must not repeat'),
      dict: W('Такого слова нет в словаре (нужно существительное)', 'That word isn\'t in the word list (a noun is needed)'),
      again: W('Этот вариант уже был', 'You have tried that one already')
    }[why] || String(why);
  };
  B.kindName = function (k) { return { digits: W('Цифры', 'Digits'), words: W('Слова', 'Words'), colors: W('Цвета', 'Colours') }[k] || k; };
  B.specName = function (spec) {
    var s = B.unitName(spec);
    if (spec.kind === 'colors') { s += W(' из ', ' of ') + spec.ncol; }
    if (spec.kind === 'words') { s += ' · ' + (spec.lang === 'en' ? 'English' : 'русский'); }
    if (spec.kind === 'digits') { s += spec.rep ? W(' · с повторами', ' · repeats') : ''; }
    else if (spec.kind === 'words') { s += spec.rep ? '' : W(' · разные буквы', ' · unique letters'); }
    else { s += spec.rep ? '' : W(' · без повторов', ' · no repeats'); }
    return s;
  };

  if (typeof module !== 'undefined' && module.exports) { module.exports = B; }
  return B;
})();
