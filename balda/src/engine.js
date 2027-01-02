/* «Балда» / Balda — the rules, the dictionaries and the computer players (global Balda, also a Node module). No DOM,
   no clock of its own: building a dictionary and the computer's search are stepped by the caller in small slices.

   The board: n × n cells (n = 5, 6 or 7), row by row, 0 top left. A starting word of n letters lies in the middle row.
   A move: one new letter in an empty cell next to a letter (up, down, left or right), then a word traced through
   neighbouring cells (the same four directions, no cell twice) that goes through the new letter. The word: a common
   noun in the nominative singular, in the dictionary (or accepted by the other players), not played before in this
   game and not the starting word. Points = its length. The game ends when the board is full, or when every player has
   passed twice in a row; the highest score wins.

   A game (plain JSON, kept in localStorage by the game):
     {v, lang, n, np (players), first, turn, cells: n × n characters ('.' empty, else the letter), start (the word),
      scores: [..], used: {word: 1}, moves: [{p, c, l, path: [cells], w, pts, x (accepted by a vote)} |
      {p, pass: 'pass' | 'timer'}], passes (in a row), over, end: 'full' | 'passes' | 'quit' | null,
      winner: player | 'D' | null, best: [players with the top score]}

   Letters: the dictionary's alphabet (Russian: а–я with ё folded into е; English: a–z). Words are kept folded. */
var Balda = (function () {
  'use strict';
  var B = {};
  var W0 = typeof BaldaWords !== 'undefined' ? BaldaWords : null;
  B.SIZES = [5, 6, 7];
  B.MINLEN = 2;
  B.fold = function (s) { return String(s || '').toLowerCase().replace(/ё/g, 'е'); };

  /* ================================================================ dictionaries
     A trie in typed arrays, built from the compact list of words-<lang>.js (sorted; each word = a capital letter for
     the length of the prefix it shares with the previous word, its own letters, its tier digit). ch: the node's
     letter, first / next: first child and next sibling (children in alphabetical order), tier: 0 = not a word end,
     1 common … 4 rare. Custom words (accepted by a vote) are kept apart, in an object. */
  function Dict(lang, src) {
    this.lang = lang;
    this.alpha = src.alpha;
    this.idx = {};
    for (var i = 0; i < src.alpha.length; i++) { this.idx[src.alpha.charAt(i)] = i; }
    this.data = src.data;
    var cap = src.data.length + 2;
    this.ch = new Uint8Array(cap);
    this.first = new Int32Array(cap);
    this.next = new Int32Array(cap);
    this.tier = new Uint8Array(cap);
    this.last = new Int32Array(cap);            /* building only: the last child so far */
    this.first[0] = -1; this.next[0] = -1; this.last[0] = -1;
    this.nodes = 1;
    this.pos = 0;                                /* where the build is in data */
    this.stack = new Int32Array(64);             /* the nodes of the previous word, by depth */
    this.words = 0;
    this.ready = false;
    this.starts = src.starts ? src.starts.split(' ') : [];
    this.custom = {};
  }
  /* build for about ms milliseconds (or all of it without ms); true when ready */
  Dict.prototype.build = function (ms, now) {
    if (this.ready) { return true; }
    var clock = now || Date.now, t0 = ms ? clock() : 0, d = this.data, n = d.length, p = this.pos, k = 0;
    var ch = this.ch, first = this.first, next = this.next, last = this.last, tier = this.tier, st = this.stack, idx = this.idx;
    while (p < n) {
      var depth = d.charCodeAt(p) - 65, node = st[depth];
      p++;
      for (;;) {
        var c = d.charCodeAt(p);
        if (c >= 48 && c <= 57) { tier[node] = c - 48; p++; break; }
        var nn = this.nodes++;
        ch[nn] = idx[d.charAt(p)]; first[nn] = -1; next[nn] = -1; last[nn] = -1;
        if (last[node] < 0) { first[node] = nn; } else { next[last[node]] = nn; }
        last[node] = nn;
        node = nn; depth++; st[depth] = nn;
        p++;
      }
      this.words++;
      if (ms && (++k & 255) === 0 && clock() - t0 >= ms) { this.pos = p; return false; }
    }
    this.pos = p;
    this.ready = true;
    this.last = null;
    return true;
  };
  /* the child of node with letter index li, or -1 */
  Dict.prototype.child = function (node, li) {
    var c = this.first[node];
    while (c >= 0) { var x = this.ch[c]; if (x === li) { return c; } if (x > li) { return -1; } c = this.next[c]; }
    return -1;
  };
  /* the tier of a word (folded), 0 if it isn't one; custom words are 5 */
  Dict.prototype.find = function (w) {
    var node = 0;
    for (var i = 0; i < w.length; i++) {
      var li = this.idx[w.charAt(i)];
      if (li === undefined) { return 0; }
      node = this.child(node, li);
      if (node < 0) { break; }
    }
    if (node >= 0 && this.tier[node]) { return this.tier[node]; }
    return this.custom[w] ? 5 : 0;
  };
  var DICTS = {};
  B.words = function (lang) { return W0 && W0[lang] ? W0[lang] : null; };
  /* the dictionary of a language (built on first use unless the caller builds it in slices with dict.build(ms)) */
  B.dict = function (lang, lazy) {
    var d = DICTS[lang];
    if (!d) { var src = B.words(lang); if (!src) { return null; } d = DICTS[lang] = new Dict(lang, src); }
    if (!lazy && !d.ready) { d.build(); }
    return d;
  };
  B.setWords = function (words) { W0 = words; DICTS = {}; };
  B.addCustom = function (lang, w) { var d = B.dict(lang, true); if (d) { d.custom[B.fold(w)] = 1; } };
  B.setCustom = function (lang, list) { var d = B.dict(lang, true); if (d) { d.custom = {}; (list || []).forEach(function (w) { d.custom[B.fold(w)] = 1; }); } };

  /* ================================================================ the board */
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
  function nbrs(n, c) {
    var r = Math.floor(c / n), k = c % n, out = [];
    if (r > 0) { out.push(c - n); }
    if (k < n - 1) { out.push(c + 1); }
    if (r < n - 1) { out.push(c + n); }
    if (k > 0) { out.push(c - 1); }
    return out;
  }
  B.nbrs = nbrs;
  B.adjacent = function (n, a, b) { var d = Math.abs(a - b); return (d === n) || (d === 1 && Math.floor(a / n) === Math.floor(b / n)); };
  function rep(s, i, ch) { return s.slice(0, i) + ch + s.slice(i + 1); }
  /* a starting word of n letters: from the dictionary's common words (or opts.start) */
  B.pickStart = function (lang, n, rng) {
    var d = B.dict(lang, true), list = d ? d.starts.filter(function (w) { return w.length === n; }) : [];
    if (!list.length) { return null; }
    return list[Math.floor((rng || Math.random)() * list.length)];
  };
  /* opts: {lang, n, np, first, start, seed} */
  B.newGame = function (opts) {
    var n = B.SIZES.indexOf(+opts.n) >= 0 ? +opts.n : 5, np = Math.max(2, Math.min(4, +opts.np || 2));
    var start = opts.start ? B.fold(opts.start) : B.pickStart(opts.lang, n, B.rng(opts.seed));
    if (!start || start.length !== n) { throw new Error('no starting word of ' + n + ' letters'); }
    var cells = '', mid = Math.floor(n / 2), i;
    for (i = 0; i < n * n; i++) { cells += Math.floor(i / n) === mid ? start.charAt(i % n) : '.'; }
    var E = { v: 1, lang: opts.lang, n: n, np: np, first: (+opts.first || 0) % np, cells: cells, start: start, scores: [], used: {},
              moves: [], passes: 0, over: false, end: null, winner: null, best: [] };
    for (i = 0; i < np; i++) { E.scores.push(0); }
    E.turn = E.first;
    E.used[start] = 1;
    return E;
  };
  B.copy = function (E) { return JSON.parse(JSON.stringify(E)); };
  B.empty = function (E, c) { return E.cells.charAt(c) === '.'; };
  /* an empty cell next to a letter: a new letter may go there */
  B.canPlace = function (E, c) {
    if (!(c >= 0 && c < E.n * E.n && c === Math.floor(c)) || !B.empty(E, c)) { return false; }
    var nb = nbrs(E.n, c);
    for (var i = 0; i < nb.length; i++) { if (!B.empty(E, nb[i])) { return true; } }
    return false;
  };
  B.placeable = function (E) { var out = []; for (var c = 0; c < E.n * E.n; c++) { if (B.canPlace(E, c)) { out.push(c); } } return out; };
  B.full = function (E) { return E.cells.indexOf('.') < 0; };
  /* the word along a path with the new letter l at cell c */
  B.wordOf = function (E, c, l, path) {
    var w = '';
    for (var i = 0; i < path.length; i++) { w += path[i] === c ? l : E.cells.charAt(path[i]); }
    return w;
  };
  /* is this a legal move? -> {ok: true, word, pts, tier} | {ok: false, why, word?}. opts: {custom: accept a word that
     isn't in the dictionary (a vote said yes)}. why: over, turn, cell (not a free cell), far (no letter next to it),
     letter, short, gap (two cells of the path aren't neighbours), twice, empty (the path crosses an empty cell),
     nonew (the path misses the new letter), start (the starting word), used, unknown */
  B.check = function (E, c, l, path, opts) {
    opts = opts || {};
    var n = E.n, d = B.dict(E.lang), i;
    if (E.over) { return { ok: false, why: 'over' }; }
    c = +c; l = B.fold(l);
    if (!(c >= 0 && c < n * n && c === Math.floor(c)) || !B.empty(E, c)) { return { ok: false, why: 'cell' }; }
    if (!B.canPlace(E, c)) { return { ok: false, why: 'far' }; }
    if (l.length !== 1 || !d || d.idx[l] === undefined) { return { ok: false, why: 'letter' }; }
    if (!(path instanceof Array) || path.length < B.MINLEN) { return { ok: false, why: 'short' }; }
    var seen = {}, hasNew = false;
    for (i = 0; i < path.length; i++) {
      var p = +path[i];
      if (!(p >= 0 && p < n * n && p === Math.floor(p))) { return { ok: false, why: 'gap' }; }
      if (seen[p]) { return { ok: false, why: 'twice' }; }
      seen[p] = 1;
      if (i && !B.adjacent(n, +path[i - 1], p)) { return { ok: false, why: 'gap' }; }
      if (p === c) { hasNew = true; } else if (B.empty(E, p)) { return { ok: false, why: 'empty' }; }
    }
    if (!hasNew) { return { ok: false, why: 'nonew' }; }
    var w = B.wordOf(E, c, l, path.map(Number));
    if (w === E.start) { return { ok: false, why: 'start', word: w }; }
    if (E.used[w]) { return { ok: false, why: 'used', word: w }; }
    var t = d.find(w);
    if (!t && !opts.custom) { return { ok: false, why: 'unknown', word: w }; }
    return { ok: true, word: w, pts: w.length, tier: t };
  };
  function endCheck(E) {
    if (E.over) { return; }
    if (B.full(E) || !B.placeable(E).length) { E.end = 'full'; }
    else if (E.passes >= 2 * E.np) { E.end = 'passes'; }
    if (E.end) { finishGame(E); }
  }
  function finishGame(E) {
    E.over = true;
    var top = Math.max.apply(null, E.scores), best = [];
    for (var i = 0; i < E.np; i++) { if (E.scores[i] === top) { best.push(i); } }
    E.best = best;
    E.winner = best.length === 1 ? best[0] : 'D';
  }
  /* the player p makes a move (checked here); -> the check result (with .ok) */
  B.play = function (E, p, c, l, path, opts) {
    opts = opts || {};
    if (E.over) { return { ok: false, why: 'over' }; }
    if (p !== E.turn) { return { ok: false, why: 'turn' }; }
    var r = B.check(E, c, l, path, opts);
    if (!r.ok) { return r; }
    E.cells = rep(E.cells, +c, B.fold(l));
    E.used[r.word] = 1;
    E.scores[p] += r.pts;
    var mv = { p: p, c: +c, l: B.fold(l), path: path.map(Number), w: r.word, pts: r.pts };
    if (!r.tier || r.tier === 5) { mv.x = 1; }
    E.moves.push(mv);
    E.passes = 0;
    E.turn = (E.turn + 1) % E.np;
    endCheck(E);
    return r;
  };
  /* the player p passes (why: 'pass' | 'timer') */
  B.pass = function (E, p, why) {
    if (E.over || p !== E.turn) { return false; }
    E.moves.push({ p: p, pass: why || 'pass' });
    E.passes++;
    E.turn = (E.turn + 1) % E.np;
    endCheck(E);
    return true;
  };
  /* a player leaves mid-game: the game ends, the best of the others win (the leaver is out of the count) */
  B.quit = function (E, p) {
    if (E.over) { return; }
    E.end = 'quit'; E.quit = p;
    var saved = E.scores[p];
    E.scores[p] = -1;
    finishGame(E);
    E.scores[p] = saved;
  };
  /* the same game without its last k moves (a replay, so it is exactly the game that had never had them) */
  B.undo = function (E, k) {
    var F = B.newGame({ lang: E.lang, n: E.n, np: E.np, first: E.first, start: E.start });
    var keep = E.moves.slice(0, Math.max(0, E.moves.length - (k || 1)));
    for (var i = 0; i < keep.length; i++) {
      var m = keep[i];
      if (m.pass) { B.pass(F, m.p, m.pass); } else { B.play(F, m.p, m.c, m.l, m.path, { custom: true }); }
    }
    return F;
  };
  /* how many moves to take back so that player p's last move is undone (0: none to undo) */
  B.undoCount = function (E, p) {
    for (var k = E.moves.length - 1; k >= 0; k--) { if (E.moves[k].p === p && !E.moves[k].pass) { return E.moves.length - k; } }
    return 0;
  };
  B.lastMove = function (E) { for (var k = E.moves.length - 1; k >= 0; k--) { if (!E.moves[k].pass) { return E.moves[k]; } } return null; };
  /* the words of each player: [[{w, pts, x}…]…] */
  B.wordsBy = function (E) {
    var out = [], i;
    for (i = 0; i < E.np; i++) { out.push([]); }
    for (i = 0; i < E.moves.length; i++) { var m = E.moves[i]; if (!m.pass) { out[m.p].push({ w: m.w, pts: m.pts, x: !!m.x, k: i }); } }
    return out;
  };
  /* the board for a phone (the party grid view, skin «balda»): the letters, '.' a free cell next to a letter, '*'
     another free cell */
  B.grid = function (E) {
    var s = '';
    for (var c = 0; c < E.n * E.n; c++) { var ch = E.cells.charAt(c); s += ch !== '.' ? ch : (B.canPlace(E, c) ? '.' : '*'); }
    return s;
  };

  /* ================================================================ the computer
     One search finds every move: from each cell, a walk through the trie over neighbouring cells, where one free cell
     on the way may take any letter (that is the new letter). Words of the level's tiers are kept:
       easy   — common words (tier 1), short ones (2–4 letters), a random one;
       medium — common and usual words (tiers 1–2) of a middle length: the longest at most 70 % of the best found,
                at least 3 letters, a random one of those;
       hard   — every word it knows (tiers 1–3), the longest; among equals the one whose new letter gives the next
                player the fewest free cells to use, then at random.
     hint     — like medium (a word a child can trace).
     The walk is an explicit stack, so the caller runs it in slices (th.step(ms)); it is exhaustive, so hard finds the
     longest word there is. */
  var LEVEL = { easy: { tier: 1, max: 4 }, medium: { tier: 2 }, hard: { tier: 3 }, hint: { tier: 2 } };
  B.levels = ['easy', 'medium', 'hard'];
  /* a thinker: th.step(ms) works for about ms and returns true when done; th.move = {c, l, path, w} or null (pass);
     th.found (words seen), th.iters (trie steps), th.spent (ms); th.force() ends the search with what it has.
     opts: {seed | rng, now (a clock, for tests), all: keep every word found in th.list} */
  B.think = function (E, level, opts) {
    opts = opts || {};
    var rng = opts.rng || B.rng(opts.seed === undefined ? Math.random() : opts.seed), clock = opts.now || function () { return Date.now(); };
    var d = B.dict(E.lang), n = E.n, N = n * n, lv = LEVEL[level] || LEVEL.medium;
    var th = { move: null, done: false, iters: 0, spent: 0, found: 0, level: level, list: opts.all ? [] : null };
    var cells = [], i, nb = [];
    for (i = 0; i < N; i++) { var chh = E.cells.charAt(i); cells.push(chh === '.' ? -1 : d.idx[chh]); nb.push(nbrs(n, i)); }
    /* the stack: depth D, per depth the cell, the trie node, the next neighbour to try, and for the free cell the next
       trie child to try as its letter */
    var sCell = new Int16Array(N + 1), sNode = new Int32Array(N + 1), sDir = new Int8Array(N + 1), sAlt = new Int32Array(N + 1);
    var vis = new Uint8Array(N), D = -1, newAt = -1, startCell = 0, startAlt = -1;
    var seen = {}, cands = [], bestLen = 0;
    var ch = d.ch, first = d.first, next = d.next, tier = d.tier;
    function record() {
      var len = D + 1;
      if (len < B.MINLEN || newAt < 0) { return; }
      var t = tier[sNode[D]];
      if (!t || t > lv.tier) { return; }
      if (lv.max && len > lv.max) { return; }
      var w = '';
      for (var k = 0; k <= D; k++) { w += d.alpha.charAt(ch[sNode[k]]); }
      if (w === E.start || E.used[w]) { return; }
      th.found++;
      var c = sCell[newAt], key = w + '|' + c + '|' + w.charAt(newAt);
      if (seen[key]) { return; }
      seen[key] = 1;
      var path = [];
      for (k = 0; k <= D; k++) { path.push(sCell[k]); }
      var mv = { c: c, l: w.charAt(newAt), path: path, w: w, t: t };
      if (th.list) { th.list.push(mv); }
      if (level === 'hard') {
        if (len < bestLen) { return; }
        if (len > bestLen) { bestLen = len; cands = []; }
      }
      cands.push(mv);
    }
    /* push cell c with trie node nd at the next depth */
    function push(c, nd, isNew) {
      D++;
      sCell[D] = c; sNode[D] = nd; sDir[D] = 0; sAlt[D] = -1;
      vis[c] = 1;
      if (isNew) { newAt = D; }
      record();
    }
    function pop() {
      vis[sCell[D]] = 0;
      if (newAt === D) { newAt = -1; }
      D--;
    }
    /* the next start: the cell startCell with its letter, or a free cell with the next letter (startAlt: a trie child) */
    function nextStart() {
      while (startCell < N) {
        var c = startCell;
        if (cells[c] >= 0) {
          startCell++;
          var nd = d.child(0, cells[c]);
          if (nd >= 0) { push(c, nd, false); return true; }
          continue;
        }
        /* a free cell as the first letter: only one next to a letter can get it */
        var okc = false;
        for (var q = 0; q < nb[c].length; q++) { if (cells[nb[c][q]] >= 0) { okc = true; } }
        if (!okc) { startCell++; startAlt = -1; continue; }
        startAlt = startAlt < 0 ? first[0] : next[startAlt];
        if (startAlt < 0) { startCell++; continue; }
        push(c, startAlt, true);
        return true;
      }
      return false;
    }
    var finished = false;
    /* one step of the walk: deeper, or back */
    function work(limit) {
      var steps = 0;
      while (steps < limit) {
        if (D < 0) { if (!nextStart()) { finished = true; return steps; } }
        steps++;
        var c = sCell[D], nd = sNode[D], moved = false;
        /* a free neighbour in the middle of trying its letters */
        if (sAlt[D] >= 0) {
          var nc = nb[c][sDir[D]], alt = next[sAlt[D]];
          if (alt >= 0) { sAlt[D] = alt; push(nc, alt, true); continue; }
          sAlt[D] = -1; sDir[D]++;
        }
        while (sDir[D] < nb[c].length) {
          var x = nb[c][sDir[D]];
          if (vis[x]) { sDir[D]++; continue; }
          if (cells[x] >= 0) {
            sDir[D]++;
            var cn = d.child(nd, cells[x]);
            if (cn >= 0) { push(x, cn, false); moved = true; break; }
            continue;
          }
          if (newAt >= 0 || first[nd] < 0) { sDir[D]++; continue; }
          sAlt[D] = first[nd];
          push(x, first[nd], true);
          moved = true;
          break;
        }
        if (!moved) { pop(); }
      }
      return steps;
    }
    function choose() {
      if (!cands.length) { return null; }
      var list = cands, k;
      if (level === 'easy') {
        var short = list.filter(function (m) { return m.w.length <= 3; });
        if (short.length && rng() < 0.6) { list = short; }
      } else if (level === 'medium' || level === 'hint') {
        var top = 0;
        for (k = 0; k < list.length; k++) { top = Math.max(top, list[k].w.length); }
        var cap = Math.max(3, Math.round(top * 0.7)), mid = list.filter(function (m) { return m.w.length <= cap && m.w.length >= Math.min(3, top); });
        if (mid.length) {
          var lens = {};
          mid.forEach(function (m) { lens[m.w.length] = 1; });
          var ls = Object.keys(lens).map(Number).sort(function (a, b) { return b - a; });
          var want = ls[Math.min(ls.length - 1, Math.floor(rng() * Math.min(2, ls.length)))];
          list = mid.filter(function (m) { return m.w.length === want; });
        }
      } else if (level === 'hard' && list.length > 1) {
        /* among the longest: the new letter that opens the fewest free cells for the next player */
        var score = list.map(function (m) { return opened(m.c); }), lo = Math.min.apply(null, score);
        list = list.filter(function (m, j) { return score[j] === lo; });
      }
      return list[Math.floor(rng() * list.length)];
    }
    /* free cells that become playable when a letter goes to c */
    function opened(c) {
      var k = 0;
      for (var q = 0; q < nb[c].length; q++) {
        var x = nb[c][q];
        if (cells[x] >= 0 || x === c) { continue; }
        var was = false;
        for (var r = 0; r < nb[x].length; r++) { if (cells[nb[x][r]] >= 0) { was = true; } }
        if (!was) { k++; }
      }
      return k;
    }
    function finish() { th.move = choose(); th.done = true; return true; }
    th.step = function (ms) {
      if (th.done) { return true; }
      var t0 = clock(), lim = Math.max(1, ms || 10);
      do { th.iters += work(400); } while (!finished && clock() - t0 < lim);
      th.spent += clock() - t0;
      if (finished) { return finish(); }
      return false;
    };
    th.force = function () { if (!th.done) { finish(); } return th.move; };
    th.cands = function () { return cands; };
    return th;
  };
  /* a whole search at once (tests, hints in Node) */
  B.pick = function (E, level, opts) {
    var th = B.think(E, level, opts);
    while (!th.step(50)) { /* work */ }
    return th.move;
  };

  /* ---------------------------------------------------------------- words */
  var lang = 'ru';
  B.setLang = function (l) { lang = l === 'en' ? 'en' : 'ru'; };
  function W(ru, en) { return lang === 'en' ? en : ru; }
  B.levelName = function (lv) { return { easy: W('лёгкий', 'easy'), medium: W('средний', 'medium'), hard: W('сложный', 'hard') }[lv] || lv; };
  /* why a word is refused, in words */
  B.whyText = function (why, word) {
    var q = word ? W('«', '“') + word.toUpperCase() + W('»', '”') : '';
    return {
      over: W('Игра окончена', 'The game is over'), turn: W('Сейчас не твой ход', 'It isn\'t your turn'),
      cell: W('Новая буква — только в пустую клетку', 'The new letter goes into an empty cell'),
      far: W('Новая буква должна стоять рядом с другой буквой', 'The new letter must touch another letter'),
      letter: W('Такой буквы нет', 'No such letter'), short: W('Слово — хотя бы из двух букв', 'A word needs at least two letters'),
      gap: W('Буквы слова должны идти подряд — соседние клетки', 'The letters must follow each other through neighbouring cells'),
      twice: W('Одну клетку нельзя взять дважды', 'A cell can\'t be used twice'),
      empty: W('Слово не может идти через пустую клетку', 'A word can\'t cross an empty cell'),
      nonew: W('Слово должно проходить через новую букву', 'The word must go through the new letter'),
      start: q + W(' — это начальное слово', ' is the starting word'), used: q + W(' уже было в этой игре', ' has already been played'),
      unknown: q + W(' — нет в словаре (нужно существительное в именительном падеже)', ' isn\'t in the dictionary (a singular noun is needed)')
    }[why] || why;
  };
  B.cellName = function (E, c) { return 'abcdefg'.charAt(c % E.n) + (Math.floor(c / E.n) + 1); };

  if (typeof module !== 'undefined' && module.exports) { module.exports = B; }
  return B;
})();
