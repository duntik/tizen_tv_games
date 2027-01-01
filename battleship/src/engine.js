/* «Морской бой» / Battleship — the rules, with no DOM (global Sea; also a CommonJS module for the Node tests).

   A game: E = newGame([a, b], opts, seed). Both players place their fleets (setFleet), then begin(E) and the
   players fire in turns (fire) until one fleet is gone. Everything the TV needs to remember lives in E (plain JSON),
   so the game survives a TV restart; the random generator (the first shooter, the timer's shots) keeps its state.

   The board is 10×10, a cell is an index i = row × 10 + column (row 0 = «1», column 0 = «А» / «A»).
   The classic fleet: one 4-decker, two 3-deckers, three 2-deckers, four 1-deckers — straight lines, horizontal or
   vertical. With the no-touching rule (on by default) ships may not touch each other, not even at a corner.

   A shot: miss («Мимо»), hit («Ранил»), or the last cell of a ship («Убил»). After a hit or a sinking the same
   player fires again (option «again», on by default). When a ship sinks, the water around it can be marked at once
   (option «auto», on by default): those cells can't hold a ship (with the no-touching rule) and can't be shot.

   Marks of a board as the opponent sees it (a string of 100 characters):
     '.' unknown   'o' a miss   'x' a hit (the ship is still afloat)   '#' a sunk ship   '*' water marked around a sunk ship
   The owner's own view adds 'S' for a ship cell nobody has hit yet. */
(function (root) {
  'use strict';
  var S = {};
  S.N = 10;
  S.CELLS = 100;
  S.FLEET = [4, 3, 3, 2, 2, 2, 1, 1, 1, 1];
  S.DEFAULTS = { gap: true, again: true, auto: true };
  S.LETTERS = { ru: ['А', 'Б', 'В', 'Г', 'Д', 'Е', 'Ж', 'З', 'И', 'К'], en: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'] };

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
  S.hash = hash;
  /* a generator of its own: S.rng(seed) -> function () -> [0, 1) */
  S.rng = function (seed) { var st = { rs: hash(String(seed)) }; return function () { return next(st); }; };

  /* ------------------------------------------------------------ ships */
  function rc(i) { return [Math.floor(i / 10), i % 10]; }
  S.rc = rc;
  S.idx = function (r, c) { return r * 10 + c; };
  /* the cells of a ship {r, c, d: 'h' | 'v', n}, bow first; null if it does not fit on the board */
  S.cells = function (sh) {
    var out = [], r = +sh.r, c = +sh.c, n = +sh.n, h = sh.d !== 'v';
    if (!(n >= 1 && n <= 4) || !(r >= 0) || !(c >= 0)) { return null; }
    for (var k = 0; k < n; k++) {
      var rr = h ? r : r + k, cc = h ? c + k : c;
      if (rr > 9 || cc > 9) { return null; }
      out.push(rr * 10 + cc);
    }
    return out;
  };
  /* the cells around a set of cells (the 8 neighbours of each), without the cells themselves */
  S.around = function (cells) {
    var own = {}, out = [], seen = {}, i, dr, dc;
    for (i = 0; i < cells.length; i++) { own[cells[i]] = 1; }
    for (i = 0; i < cells.length; i++) {
      var p = rc(cells[i]);
      for (dr = -1; dr <= 1; dr++) {
        for (dc = -1; dc <= 1; dc++) {
          var r = p[0] + dr, c = p[1] + dc, j = r * 10 + c;
          if (r < 0 || r > 9 || c < 0 || c > 9 || own[j] || seen[j]) { continue; }
          seen[j] = 1; out.push(j);
        }
      }
    }
    return out.sort(function (a, b) { return a - b; });
  };
  /* is this fleet legal? true, or the first problem: 'count' (not the classic fleet), 'bounds', 'overlap', 'touch' */
  S.check = function (ships, gap) {
    if (!(ships instanceof Array) || ships.length !== S.FLEET.length) { return 'count'; }
    var sizes = ships.map(function (s) { return +s.n; }).sort(function (a, b) { return b - a; });
    for (var k = 0; k < sizes.length; k++) { if (sizes[k] !== S.FLEET[k]) { return 'count'; } }
    var owner = {}, i, j, cs = [];
    for (i = 0; i < ships.length; i++) {
      var c = S.cells(ships[i]);
      if (!c) { return 'bounds'; }
      cs.push(c);
      for (j = 0; j < c.length; j++) { if (owner[c[j]] !== undefined) { return 'overlap'; } owner[c[j]] = i; }
    }
    if (gap) {
      for (i = 0; i < cs.length; i++) {
        var ar = S.around(cs[i]);
        for (j = 0; j < ar.length; j++) { if (owner[ar[j]] !== undefined && owner[ar[j]] !== i) { return 'touch'; } }
      }
    }
    return true;
  };
  /* can ship sh go here next to the others (the ones already placed)? true or a reason */
  S.fits = function (sh, others, gap) {
    var c = S.cells(sh);
    if (!c) { return 'bounds'; }
    var taken = {}, near = {}, i, j;
    for (i = 0; i < others.length; i++) {
      var oc = S.cells(others[i]) || [];
      for (j = 0; j < oc.length; j++) { taken[oc[j]] = 1; }
      if (gap) { var ar = S.around(oc); for (j = 0; j < ar.length; j++) { near[ar[j]] = 1; } }
    }
    for (i = 0; i < c.length; i++) { if (taken[c[i]]) { return 'overlap'; } }
    for (i = 0; i < c.length; i++) { if (near[c[i]]) { return 'touch'; } }
    return true;
  };
  /* "00h4,25v3,…" <-> [{r, c, d, n}] (rows and columns are single digits on a 10×10 board) */
  S.encode = function (ships) {
    return ships.map(function (s) { return '' + s.r + s.c + (s.d === 'v' ? 'v' : 'h') + s.n; }).join(',');
  };
  S.decode = function (str) {
    if (typeof str !== 'string' || str.length > 80) { return null; }
    var parts = str.split(','), out = [];
    for (var i = 0; i < parts.length; i++) {
      var m = /^([0-9])([0-9])([hv])([1-4])$/.exec(parts[i]);
      if (!m) { return null; }
      out.push({ r: +m[1], c: +m[2], d: m[3], n: +m[4] });
    }
    return out;
  };
  /* a random legal fleet (rnd: a function -> [0, 1)); the big ships go first, so it always succeeds quickly */
  S.random = function (rnd, gap) {
    rnd = rnd || Math.random;
    for (var attempt = 0; attempt < 200; attempt++) {
      var placed = [], ok = true;
      for (var k = 0; k < S.FLEET.length && ok; k++) {
        var n = S.FLEET[k], done = false;
        for (var tries = 0; tries < 300 && !done; tries++) {
          var d = rnd() < 0.5 ? 'h' : 'v';
          var sh = { r: Math.floor(rnd() * (d === 'v' ? 11 - n : 10)), c: Math.floor(rnd() * (d === 'h' ? 11 - n : 10)), d: d, n: n };
          if (S.fits(sh, placed, gap) === true) { placed.push(sh); done = true; }
        }
        ok = done;
      }
      if (ok) { return placed; }
    }
    return null;
  };

  /* ------------------------------------------------------------ the game */
  function opt(o) {
    var out = {}, k;
    o = o || {};
    for (k in S.DEFAULTS) { if (S.DEFAULTS.hasOwnProperty(k)) { out[k] = !!(o.hasOwnProperty(k) ? o[k] : S.DEFAULTS[k]); } }
    return out;
  }
  S.opts = opt;
  function blank() { var s = ''; for (var i = 0; i < 100; i++) { s += '.'; } return s; }
  function setc(str, i, ch) { return str.slice(0, i) + ch + str.slice(i + 1); }
  /* first: who fires first (a seat id), or null for a random pick */
  S.newGame = function (ids, o, seed, first) {
    var E = { seats: ids.slice(0, 2), opts: opt(o), fleet: {}, marks: {}, stat: {}, log: [], turn: null, first: null,
              phase: 'place', winner: null, last: null, moves: 0, rs: hash(String(seed === undefined ? Math.random() : seed)) };
    E.seats.forEach(function (p) { E.fleet[p] = null; E.marks[p] = blank(); E.stat[p] = { shots: 0, hits: 0, sunk: 0, streak: 0, best: 0 }; });
    var f = first && E.seats.indexOf(first) >= 0 ? first : E.seats[Math.floor(next(E) * E.seats.length)];
    E.first = f;
    return E;
  };
  S.other = function (E, pid) { return E.seats[0] === pid ? E.seats[1] : E.seats[0]; };
  /* a player's fleet: true, or the reason it was refused */
  S.setFleet = function (E, pid, ships) {
    if (E.phase !== 'place' || E.seats.indexOf(pid) < 0) { return 'phase'; }
    if (typeof ships === 'string') { ships = S.decode(ships); }
    var ok = S.check(ships, E.opts.gap);
    if (ok !== true) { return ok; }
    E.fleet[pid] = ships.map(function (s) { return { r: +s.r, c: +s.c, d: s.d === 'v' ? 'v' : 'h', n: +s.n, cells: S.cells(s), hit: 0 }; });
    return true;
  };
  S.unready = function (E, pid) { if (E.phase === 'place' && E.fleet.hasOwnProperty(pid)) { E.fleet[pid] = null; } };
  S.ready = function (E, pid) { return !!E.fleet[pid]; };
  S.allReady = function (E) { return E.seats.every(function (p) { return !!E.fleet[p]; }); };
  S.begin = function (E) {
    if (!S.allReady(E) || E.phase !== 'place') { return false; }
    E.phase = 'battle';
    E.turn = E.first;
    return true;
  };
  /* the ship of pid that covers cell i (its index in the fleet), or -1 */
  S.shipAt = function (E, pid, i) {
    var f = E.fleet[pid] || [];
    for (var k = 0; k < f.length; k++) { if (f[k].cells.indexOf(i) >= 0) { return k; } }
    return -1;
  };
  S.canFire = function (E, pid, i) {
    if (E.phase !== 'battle' || E.turn !== pid || E.winner) { return false; }
    i = +i;
    if (!(i >= 0 && i < 100) || Math.floor(i) !== i) { return false; }
    return E.marks[S.other(E, pid)].charAt(i) === '.';
  };
  /* pid fires at cell i of the other board -> {by, to, i, res: 'miss' | 'hit' | 'sunk', ship: [cells] (sunk),
     auto: [cells marked around it], again, winner, n: the shot's number} or a reason: 'turn', 'cell' */
  S.fire = function (E, pid, i) {
    if (E.phase !== 'battle' || E.turn !== pid || E.winner) { return 'turn'; }
    i = +i;
    if (!S.canFire(E, pid, i)) { return 'cell'; }
    var to = S.other(E, pid), k = S.shipAt(E, to, i), st = E.stat[pid], r;
    E.moves++;
    st.shots++;
    r = { by: pid, to: to, i: i, res: 'miss', ship: null, auto: [], again: false, winner: null, n: E.moves };
    if (k < 0) {
      E.marks[to] = setc(E.marks[to], i, 'o');
      st.streak = 0;
    } else {
      var sh = E.fleet[to][k];
      sh.hit++;
      st.hits++;
      st.streak++;
      if (st.streak > st.best) { st.best = st.streak; }
      if (sh.hit >= sh.n) {
        r.res = 'sunk';
        r.ship = sh.cells.slice();
        r.size = sh.n;
        st.sunk++;
        var m = E.marks[to];
        sh.cells.forEach(function (c) { m = setc(m, c, '#'); });
        if (E.opts.auto && E.opts.gap) {          /* with touching ships allowed, the water around is not certain */
          S.around(sh.cells).forEach(function (c) { if (m.charAt(c) === '.') { m = setc(m, c, '*'); r.auto.push(c); } });
        }
        E.marks[to] = m;
        if (E.fleet[to].every(function (s) { return s.hit >= s.n; })) { E.winner = pid; r.winner = pid; E.phase = 'over'; }
      } else {
        r.res = 'hit';
        E.marks[to] = setc(E.marks[to], i, 'x');
      }
    }
    if (!E.winner) {
      r.again = r.res !== 'miss' && E.opts.again;
      E.turn = r.again ? pid : to;
    } else {
      E.turn = null;
    }
    E.last = r;
    E.log.push({ by: pid, i: i, res: r.res });
    if (E.log.length > 240) { E.log.shift(); }
    return r;
  };
  /* a cell for a player who ran out of time: next to a wounded ship if there is one, else anywhere free */
  S.autoShot = function (E, pid) {
    var to = S.other(E, pid), m = E.marks[to], free = [], near = [], i;
    for (i = 0; i < 100; i++) { if (m.charAt(i) === '.') { free.push(i); } }
    if (!free.length) { return null; }
    for (i = 0; i < 100; i++) {
      if (m.charAt(i) !== 'x') { continue; }
      var p = rc(i);
      [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(function (d) {
        var r = p[0] + d[0], c = p[1] + d[1];
        if (r >= 0 && r < 10 && c >= 0 && c < 10 && m.charAt(r * 10 + c) === '.') { near.push(r * 10 + c); }
      });
    }
    var list = near.length ? near : free;
    return list[Math.floor(next(E) * list.length)];
  };
  /* a player leaves mid-game: the other one wins */
  S.remove = function (E, pid) {
    if (E.seats.indexOf(pid) < 0 || E.winner) { return; }
    E.gone = pid;
    E.winner = S.other(E, pid);
    E.turn = null;
    E.phase = 'over';
  };
  /* the board of pid as its owner sees it: marks plus 'S' for the ship cells nobody has hit yet */
  S.own = function (E, pid) {
    var m = E.marks[pid], f = E.fleet[pid] || [];
    f.forEach(function (s) { s.cells.forEach(function (c) { if (m.charAt(c) === '.' || m.charAt(c) === '*') { m = setc(m, c, 'S'); } }); });
    return m;
  };
  /* the ships of pid: [{n, sunk}] largest first — the TV's counters of ships left */
  S.fleetLeft = function (E, pid) {
    var f = E.fleet[pid];
    if (!f) { return S.FLEET.map(function (n) { return { n: n, sunk: false }; }); }
    return f.map(function (s) { return { n: s.n, sunk: s.hit >= s.n }; }).sort(function (a, b) { return b.n - a.n || (a.sunk ? 1 : 0) - (b.sunk ? 1 : 0); });
  };
  S.afloat = function (E, pid) { return S.fleetLeft(E, pid).filter(function (s) { return !s.sunk; }).length; };
  S.accuracy = function (st) { return st && st.shots ? Math.round(100 * st.hits / st.shots) : 0; };

  /* ------------------------------------------------------------ words */
  S.lang = 'ru';
  S.setLang = function (l) { S.lang = l === 'en' ? 'en' : 'ru'; };
  S.letters = function (lang) { return S.LETTERS[(lang || S.lang) === 'en' ? 'en' : 'ru']; };
  /* "Д5" / "E5" */
  S.coord = function (i, lang) { var p = rc(+i); return S.letters(lang)[p[1]] + (p[0] + 1); };
  S.plural = function (n, one, few, many) {
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) { return many; }
    if (b === 1) { return one; }
    if (b >= 2 && b <= 4) { return few; }
    return many;
  };
  /* "четырёхпалубный" / "4-decker" */
  S.shipName = function (n, lang) {
    if ((lang || S.lang) === 'en') { return n + '-decker'; }
    return ['', 'однопалубный', 'двухпалубный', 'трёхпалубный', 'четырёхпалубный'][n] || '';
  };
  S.shipsWord = function (n, lang) { return (lang || S.lang) === 'en' ? (n === 1 ? 'ship' : 'ships') : S.plural(n, 'корабль', 'корабля', 'кораблей'); };

  if (typeof module !== 'undefined' && module.exports) { module.exports = S; }
  root.Sea = S;
})(typeof window !== 'undefined' ? window : this);
