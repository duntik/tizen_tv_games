/* «Перудо» / Perudo — the rules, with no DOM (global Perudo; also a CommonJS module for the Node tests).

   A game: E = newGame(ids, opts, seed). Each round: roll(E) -> bids (bid / dudo / calza) -> resolve -> apply(E, res)
   -> roll(E) again, until one player has dice. Everything the TV needs to remember lives in E (plain JSON), so the
   game survives a TV restart: the dice of the round are rolled once and stored, the random generator keeps its state.

   Rules (the classic Perudo / Dudo):
   - Everyone starts with opts.dice dice (3–6, default 5). Dice are rolled under cups; each player sees only their own.
   - A bid is "q dice of face f" among ALL dice on the table. The next player raises or calls.
   - Raising (ones wild): more dice of any face 2–6, or the same number of a higher face. To ones: at least half the
     current count, rounded up. From ones to 2–6: at least twice the count plus one. Ones to ones: more ones.
     The first bid of a round may not be on ones (unless ones are not wild or the round is palifico).
   - Ones are wild (jokers) by default: they count for any face that is bid, except ones themselves.
   - Dudo («Не верю!»): the current player doubts the last bid. Cups up; if there are fewer matching dice than bid,
     the bidder loses a die, otherwise the caller does.
   - Calza («Точно!», optional): the current player says the bid is exactly right. Exactly right: the caller gets a
     die back (never more than the starting number); otherwise the caller loses a die.
   - The player who lost a die starts the next round (after a right calza, the caller); an eliminated player's turn
     goes to the next one. The last player with dice wins.
   - Palifico (optional): the first time a player is down to one die, the next round is palifico: that player
     starts, ones are not wild, and the face of the opening bid can't change — only the count goes up. */
(function (root) {
  'use strict';
  var P = {};
  P.MIN = 2;
  P.MAX = 6;
  P.DICE = [3, 4, 5, 6];
  P.DEFAULTS = { dice: 5, wild: true, palifico: true, calza: true };

  /* ------------------------------------------------------------ random */
  function mul(a, b) { return Math.imul ? Math.imul(a, b) : ((((a >>> 16) * b) << 16) + (a & 0xffff) * b) | 0; }
  function hash(s) {
    var h = 1779033703 ^ s.length;
    for (var i = 0; i < s.length; i++) { h = mul(h ^ s.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    return h >>> 0;
  }
  /* mulberry32 with its state in E.rs, so the sequence continues after a restart */
  function next(E) {
    var t = (E.rs = (E.rs + 0x6D2B79F5) | 0);
    t = mul(t ^ (t >>> 15), t | 1);
    t ^= t + mul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  P.hash = hash;

  /* ------------------------------------------------------------ setup */
  function opt(o) {
    var out = {}, k;
    o = o || {};
    for (k in P.DEFAULTS) { if (P.DEFAULTS.hasOwnProperty(k)) { out[k] = o.hasOwnProperty(k) ? o[k] : P.DEFAULTS[k]; } }
    out.dice = P.DICE.indexOf(+out.dice) >= 0 ? +out.dice : 5;
    out.wild = !!out.wild; out.palifico = !!out.palifico; out.calza = !!out.calza;
    return out;
  }
  P.opts = opt;
  P.newGame = function (ids, o, seed) {
    var E = { seats: ids.slice(), opts: opt(o), count: {}, dice: {}, round: 0, bid: null, hist: [], turn: null, start: null,
              pal: {}, palifico: null, out: [], winner: null, last: null, rs: hash(String(seed === undefined ? Math.random() : seed)) };
    for (var i = 0; i < ids.length; i++) { E.count[ids[i]] = E.opts.dice; }
    E.start = ids[Math.floor(next(E) * ids.length)];
    return E;
  };

  P.active = function (E) { return E.seats.filter(function (p) { return E.count[p] > 0; }); };
  P.total = function (E) { var n = 0; P.active(E).forEach(function (p) { n += E.count[p]; }); return n; };
  /* the next player with dice after pid, in seat order (pid itself if nobody else has dice) */
  P.nextActive = function (E, pid) {
    var i = E.seats.indexOf(pid), n = E.seats.length;
    for (var k = 1; k <= n; k++) { var q = E.seats[(i + k + n) % n]; if (E.count[q] > 0) { return q; } }
    return E.count[pid] > 0 ? pid : null;
  };

  /* a new round: every active player rolls their dice (sorted, so the phone shows them tidy) */
  P.roll = function (E) {
    E.round++;
    E.bid = null; E.hist = []; E.last = null;
    var act = P.active(E);
    E.dice = {};
    act.forEach(function (p) {
      var d = [];
      for (var i = 0; i < E.count[p]; i++) { d.push(1 + Math.floor(next(E) * 6)); }
      d.sort(function (a, b) { return a - b; });
      E.dice[p] = d;
    });
    if (!(E.count[E.start] > 0)) { E.start = P.nextActive(E, E.start); }
    E.turn = E.start;
    return E;
  };

  /* ones count for every other face this round? */
  P.wild = function (E) { return !!E.opts.wild && !E.palifico; };

  /* the smallest legal count for a bid on face f now; null = f can't be bid at all */
  P.minQty = function (E, f) {
    var b = E.bid, total = P.total(E), wild = P.wild(E), m;
    f = +f;
    if (f < 1 || f > 6) { return null; }
    if (!b) {
      if (f === 1 && wild) { return null; }
      m = 1;
    } else if (E.palifico) {
      if (f !== b.f) { return null; }
      m = b.q + 1;
    } else if (wild) {
      if (b.f !== 1 && f !== 1) { m = f > b.f ? b.q : b.q + 1; }
      else if (b.f !== 1 && f === 1) { m = Math.ceil(b.q / 2); }
      else if (b.f === 1 && f === 1) { m = b.q + 1; }
      else { m = b.q * 2 + 1; }
    } else {
      m = f > b.f ? b.q : b.q + 1;
    }
    return m <= total ? m : null;
  };
  /* is "q of face f" a legal bid now? -> true, or a reason: 'face' (this face can't be bid), 'low', 'high' */
  P.check = function (E, q, f) {
    q = +q; f = +f;
    if (!(q >= 1) || Math.floor(q) !== q) { return 'low'; }
    var m = P.minQty(E, f);
    if (m === null) { return 'face'; }
    if (q < m) { return 'low'; }
    if (q > P.total(E)) { return 'high'; }
    return true;
  };
  P.faces = function (E) { var out = []; for (var f = 1; f <= 6; f++) { if (P.minQty(E, f) !== null) { out.push(f); } } return out; };
  P.canDudo = function (E, pid) { return !!E.bid && E.turn === pid && !E.winner; };
  P.canCalza = function (E, pid) { return !!E.opts.calza && P.canDudo(E, pid); };

  P.bid = function (E, pid, q, f) {
    if (E.winner || E.turn !== pid) { return 'turn'; }
    var ok = P.check(E, q, f);
    if (ok !== true) { return ok; }
    E.bid = { q: +q, f: +f, by: pid };
    E.hist.push({ q: +q, f: +f, by: pid });
    E.turn = P.nextActive(E, pid);
    return true;
  };
  /* a bid for a player who ran out of time: the smallest raise on the face of the last bid (or, opening, on the
     face they hold most of); null if no raise is possible (then the caller's side doubts) */
  P.autoBid = function (E, pid) {
    var faces = P.faces(E), f;
    if (!faces.length) { return null; }
    if (E.bid && faces.indexOf(E.bid.f) >= 0) { f = E.bid.f; }
    else {
      var d = E.dice[pid] || [], best = faces[faces.length - 1], bn = -1;
      faces.forEach(function (x) { var n = P.has(E, pid, x); if (n > bn || (n === bn && x > best)) { bn = n; best = x; } });
      f = best;
    }
    return { q: P.minQty(E, f), f: f };
  };
  /* how many of pid's dice count for face f (with jokers when ones are wild) */
  P.has = function (E, pid, f) {
    var d = E.dice[pid] || [], n = 0, wild = P.wild(E);
    for (var i = 0; i < d.length; i++) { if (d[i] === f || (wild && f !== 1 && d[i] === 1)) { n++; } }
    return n;
  };

  /* every die on the table, in seat order, marked if it counts for the bid: [{p, i, v, hit, joker}] */
  P.table = function (E, f) {
    var out = [], wild = P.wild(E);
    P.active(E).forEach(function (p) {
      (E.dice[p] || []).forEach(function (v, i) {
        var hit = v === f || (wild && f !== 1 && v === 1);
        out.push({ p: p, i: i, v: v, hit: hit, joker: hit && v === 1 && f !== 1 });
      });
    });
    return out;
  };

  /* resolve a call (kind 'dudo' or 'calza') by pid on the current bid; changes nothing — apply() does */
  P.resolve = function (E, pid, kind) {
    if (kind === 'calza' ? !P.canCalza(E, pid) : !P.canDudo(E, pid)) { return null; }
    var b = E.bid, t = P.table(E, b.f), n = t.filter(function (x) { return x.hit; }).length;
    var r = { kind: kind, by: pid, bid: { q: b.q, f: b.f, by: b.by }, count: n, round: E.round, palifico: !!E.palifico, wild: P.wild(E) };
    if (kind === 'dudo') {
      r.right = n < b.q;                       /* the doubt was right: the bid was too high */
      r.loser = r.right ? b.by : pid;
      r.gain = null;
    } else {
      r.right = n === b.q;
      r.loser = r.right ? null : pid;
      r.gain = r.right && E.count[pid] < E.opts.dice ? pid : null;
    }
    return r;
  };
  /* apply a resolved call: dice lost or won, eliminations, who starts next, palifico, the winner */
  P.apply = function (E, r) {
    var before = {}, p;
    for (p in E.count) { if (E.count.hasOwnProperty(p)) { before[p] = E.count[p]; } }
    if (r.loser) { E.count[r.loser] = Math.max(0, E.count[r.loser] - 1); }
    if (r.gain) { E.count[r.gain] = Math.min(E.opts.dice, E.count[r.gain] + 1); }
    r.before = before;
    r.out = null;
    if (r.loser && E.count[r.loser] === 0) { r.out = r.loser; E.out.push(r.loser); }
    var starter = r.loser || r.by;
    E.start = E.count[starter] > 0 ? starter : P.nextActive(E, starter);
    E.palifico = null;
    if (E.opts.palifico && r.loser && E.count[r.loser] === 1 && before[r.loser] > 1 && !E.pal[r.loser] && P.active(E).length > 1) {
      E.pal[r.loser] = true;
      E.palifico = r.loser;
    }
    r.palNext = E.palifico;
    var act = P.active(E);
    if (act.length === 1) { E.winner = act[0]; }
    r.winner = E.winner;
    r.after = {};
    for (p in E.count) { if (E.count.hasOwnProperty(p)) { r.after[p] = E.count[p]; } }
    E.last = r;
    E.turn = null;
    return r;
  };
  /* a player leaves mid-game: their dice go, the turn moves on if it was theirs */
  P.remove = function (E, pid) {
    if (!(E.count[pid] > 0)) { return; }
    var wasTurn = E.turn === pid, nxt = P.nextActive(E, pid);
    E.count[pid] = 0;
    delete E.dice[pid];
    E.out.push(pid);
    if (wasTurn) { E.turn = nxt === pid ? null : nxt; }
    if (E.start === pid) { E.start = nxt; }
    if (E.palifico === pid) { E.palifico = null; }
    var act = P.active(E);
    if (act.length === 1) { E.winner = act[0]; E.turn = null; }
  };

  /* ------------------------------------------------------------ words */
  var FACE = {
    ru: [['единица', 'единицы', 'единиц'], ['двойка', 'двойки', 'двоек'], ['тройка', 'тройки', 'троек'], ['четвёрка', 'четвёрки', 'четвёрок'],
         ['пятёрка', 'пятёрки', 'пятёрок'], ['шестёрка', 'шестёрки', 'шестёрок']],
    en: [['one', 'ones'], ['two', 'twos'], ['three', 'threes'], ['four', 'fours'], ['five', 'fives'], ['six', 'sixes']]
  };
  P.plural = function (n, one, few, many) {
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) { return many; }
    if (b === 1) { return one; }
    if (b >= 2 && b <= 4) { return few; }
    return many;
  };
  P.lang = 'ru';
  P.setLang = function (l) { P.lang = l === 'en' ? 'en' : 'ru'; };
  /* "5 пятёрок" / "5 fives" */
  P.bidText = function (q, f, lang) {
    var l = lang || P.lang, w = FACE[l][f - 1];
    return q + ' ' + (l === 'en' ? (q === 1 ? w[0] : w[1]) : P.plural(q, w[0], w[1], w[2]));
  };
  /* the plural name of a face: "пятёрки" / "fives" */
  P.faceName = function (f, lang) { var l = lang || P.lang; return l === 'en' ? FACE.en[f - 1][1] : FACE.ru[f - 1][1]; };
  P.diceWord = function (n, lang) { return (lang || P.lang) === 'en' ? (n === 1 ? 'die' : 'dice') : P.plural(n, 'кость', 'кости', 'костей'); };

  if (typeof module !== 'undefined' && module.exports) { module.exports = P; }
  root.Perudo = P;
})(typeof window !== 'undefined' ? window : this);
