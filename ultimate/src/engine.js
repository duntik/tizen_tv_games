/* «Крестики-нолики Ultimate» / Ultimate Tic-Tac-Toe — pure rules and the computer players (global Ttt, also a Node
   module). No DOM, no clock of its own: the AI's thinker is stepped by the caller in small slices.

   Cells. Ultimate: g = board × 9 + position (board 0..8 and position 0..8 both row by row, 0 top left); the TV and the
   phones draw row by row on the 9 × 9 grid: Ttt.rc(g) / Ttt.g(i). Classic: one board, g = position 0..8.

   A game (plain JSON, kept in localStorage by the game):
     {v, mode: 'ultimate'|'classic', open, first: 'X'|'O', turn, cells: '.'|'X'|'O' × 81 (or 9),
      boards: '.' open | 'X' | 'O' | '-' drawn (full, nobody won) × 9 (classic: 1), next: -1 free | board,
      moves: [g…], winner: null | 'X' | 'O' | 'D' (a draw), line: the three boards (classic: cells) of the win,
      blines: {board: [p, p, p]} the line that won each small board}
   Rules: X or O, whoever the game says starts (first); a move at position p sends the other player to board p; if
   that board is closed (won or full) the other player may play in any open board. Three small boards in a row win;
   when no open board is left without that, it is a draw. Option open («сыгранные поля тоже можно выбирать»): a won
   board stays playable until it is full (its owner does not change), and a player is sent into it like into any
   other board — only a full board gives a free move. */
var Ttt = (function () {
  'use strict';
  var T = {};
  var LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
  var BYPOS = [];           /* the lines through each position */
  (function () { for (var p = 0; p < 9; p++) { BYPOS[p] = LINES.filter(function (l) { return l.indexOf(p) >= 0; }); } })();
  T.LINES = LINES;

  function other(m) { return m === 'X' ? 'O' : 'X'; }
  T.other = other;
  function rep(s, i, ch) { return s.slice(0, i) + ch + s.slice(i + 1); }
  function nBoards(E) { return E.mode === 'classic' ? 1 : 9; }
  T.size = function (E) { return E.mode === 'classic' ? 3 : 9; };
  T.count = function (E) { return E.mode === 'classic' ? 9 : 81; };

  /* row-major index on the 9 × 9 grid <-> g */
  T.rc = function (g) { var b = Math.floor(g / 9), p = g % 9; return (Math.floor(b / 3) * 3 + Math.floor(p / 3)) * 9 + (b % 3) * 3 + p % 3; };
  T.g = function (i) { var r = Math.floor(i / 9), c = i % 9; return (Math.floor(r / 3) * 3 + Math.floor(c / 3)) * 9 + (r % 3) * 3 + c % 3; };
  T.boardOf = function (E, g) { return E.mode === 'classic' ? 0 : Math.floor(g / 9); };
  T.posOf = function (E, g) { return E.mode === 'classic' ? g : g % 9; };

  /* opts: {open, inf}. inf — «Бесконечные» / Infinite: a player keeps at most 3 marks (in ultimate: 3 in each small
     board); placing a 4th takes the player's oldest one there off first. No board ever fills, so: a position seen for
     the third time is a draw, and at the move limit (T.LIMIT) the game ends — a draw in 3 × 3, in ultimate the side
     with more small boards wins (equal: a draw). The option open does nothing with inf. */
  T.LIMIT = { classic: 60, ultimate: 200 };
  T.newGame = function (mode, opts, first) {
    var classic = mode === 'classic', f = first === 'O' ? 'O' : 'X', inf = !!(opts && opts.inf);
    var E = { v: 1, mode: classic ? 'classic' : 'ultimate', open: !classic && !inf && !!(opts && opts.open), first: f, turn: f,
             cells: new Array((classic ? 9 : 81) + 1).join('.'), boards: classic ? '.' : '.........', next: -1,
             moves: [], winner: null, line: null, blines: {} };
    if (inf) { E.inf = true; E.q = { X: [], O: [] }; for (var b = 0; b < (classic ? 1 : 9); b++) { E.q.X.push([]); E.q.O.push([]); } E.reps = {}; E.gone = []; }
    return E;
  };
  T.opts = function (E) { return { open: E.open, inf: !!E.inf }; };
  /* who made move k (the sides take turns, so it is known even after the mark has vanished) */
  T.moverOf = function (E, k) { return k % 2 === 0 ? E.first : other(E.first); };
  T.limit = function (E) { return E.inf ? T.LIMIT[E.mode] : 0; };
  /* the marks that vanish with the move of the side to move (infinite): its oldest where it already has 3 — in
     ultimate one per allowed board */
  T.vanishNext = function (E) {
    var out = [];
    if (!E.inf || E.winner) { return out; }
    var bs = T.allowed(E), m = E.turn;
    for (var k = 0; k < bs.length; k++) { var q = E.q[m][bs[k]]; if (q.length >= 3) { out.push(q[0]); } }
    return out;
  };
  /* the same for the other side (what goes when they move next): for a fainter mark */
  T.vanishLater = function (E) {
    var out = [];
    if (!E.inf || E.winner) { return out; }
    var m = other(E.turn);
    for (var b = 0; b < E.q[m].length; b++) { var q = E.q[m][b]; if (q.length >= 3 && (E.mode === 'classic' || E.boards.charAt(b) === '.')) { out.push(q[0]); } }
    return out;
  };
  function hash(str) { var h = 2166136261; for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
  function posKey(E) { return hash(E.cells + E.turn + E.next + JSON.stringify(E.q)); }
  function lineOf(s, off, mark) {
    for (var k = 0; k < LINES.length; k++) {
      var l = LINES[k];
      if (s.charAt(off + l[0]) === mark && s.charAt(off + l[1]) === mark && s.charAt(off + l[2]) === mark) { return l.slice(); }
    }
    return null;
  }
  function full(E, b) { return E.cells.substr(b * 9, 9).indexOf('.') < 0; }
  /* can a move be made in board b at all (ultimate) */
  function playable(E, b) {
    var st = E.boards.charAt(b);
    if (st === '.') { return true; }
    return E.open && st !== '-' && !full(E, b);
  }
  T.playable = playable;
  /* the boards the player to move may play in (classic: [0]); [] when the game is over */
  T.allowed = function (E) {
    if (E.winner) { return []; }
    if (E.mode === 'classic') { return [0]; }
    if (E.next >= 0 && playable(E, E.next)) { return [E.next]; }
    var out = [];
    for (var b = 0; b < 9; b++) { if (playable(E, b)) { out.push(b); } }
    return out;
  };
  T.free = function (E) { return E.mode !== 'classic' && !E.winner && !(E.next >= 0 && playable(E, E.next)); };
  T.legal = function (E) {
    var out = [], bs = T.allowed(E), i, b;
    if (E.mode === 'classic') { for (i = 0; i < 9; i++) { if (E.cells.charAt(i) === '.') { out.push(i); } } return E.winner ? [] : out; }
    for (var k = 0; k < bs.length; k++) { b = bs[k]; for (i = 0; i < 9; i++) { if (E.cells.charAt(b * 9 + i) === '.') { out.push(b * 9 + i); } } }
    return out;
  };
  T.isLegal = function (E, g) {
    if (E.winner || typeof g !== 'number' || g !== Math.floor(g) || g < 0 || g >= E.cells.length || E.cells.charAt(g) !== '.') { return false; }
    if (E.mode === 'classic') { return true; }
    return T.allowed(E).indexOf(Math.floor(g / 9)) >= 0;
  };
  /* make a move: the result, or false when it isn't allowed */
  T.play = function (E, g) {
    if (!T.isLegal(E, g)) { return false; }
    var m = E.turn, b = T.boardOf(E, g), p = T.posOf(E, g), res = { g: g, b: b, p: p, by: m, boardWon: null, boardDraw: false, winner: null, gone: -1 };
    if (E.inf) {
      /* the oldest of the mover's marks in this board goes first, so it never counts for the line */
      var qb = E.q[m][b];
      if (qb.length >= 3) { var old = qb.shift(); E.cells = rep(E.cells, old, '.'); res.gone = old; }
      qb.push(g);
      E.gone = res.gone >= 0 ? [res.gone] : [];
    }
    E.cells = rep(E.cells, g, m);
    E.moves.push(g);
    if (E.mode === 'classic') {
      var l0 = lineOf(E.cells, 0, m);
      if (l0) { E.winner = m; E.line = l0; E.boards = m; E.blines[0] = l0; res.boardWon = m; }
      else if (E.cells.indexOf('.') < 0) { E.winner = 'D'; E.boards = '-'; res.boardDraw = true; }
    } else {
      if (E.boards.charAt(b) === '.') {
        var l = lineOf(E.cells, b * 9, m);
        if (l) { E.boards = rep(E.boards, b, m); E.blines[b] = l; res.boardWon = m; }
        else if (full(E, b)) { E.boards = rep(E.boards, b, '-'); res.boardDraw = true; }
      }
      var big = lineOf(E.boards, 0, m);
      if (big) { E.winner = m; E.line = big; }
      else {
        E.next = p;
        var any = false;
        for (var k = 0; k < 9; k++) { if (playable(E, k)) { any = true; break; } }
        if (!any) { E.winner = 'D'; }
      }
    }
    if (!E.winner) { E.turn = other(m); }
    if (E.inf && !E.winner) {
      var key = posKey(E);
      E.reps[key] = (E.reps[key] || 0) + 1;
      if (E.reps[key] >= 3) { E.winner = 'D'; E.end = 'repeat'; }
      else if (E.moves.length >= T.limit(E)) {
        var c3 = T.count3(E);
        E.winner = E.mode === 'classic' || c3.X === c3.O ? 'D' : (c3.X > c3.O ? 'X' : 'O');
        E.end = 'limit';
      }
    }
    res.winner = E.winner;
    res.line = E.line;
    return res;
  };
  /* the same game from the start with these moves (false if one of them isn't allowed) */
  T.replay = function (mode, opts, first, moves) {
    var E = T.newGame(mode, opts, first);
    for (var i = 0; i < moves.length; i++) { if (!T.play(E, moves[i])) { return false; } }
    return E;
  };
  T.copy = function (E) { return JSON.parse(JSON.stringify(E)); };
  /* take back the last n moves; returns the game (a new object, same shape) */
  T.undo = function (E, n) {
    var keep = E.moves.slice(0, Math.max(0, E.moves.length - (n || 1)));
    return T.replay(E.mode, T.opts(E), E.first, keep);
  };
  /* how many moves to take back so that `mark`'s last move is undone; 0 if they haven't moved */
  T.undoCount = function (E, mark) {
    for (var k = E.moves.length - 1; k >= 0; k--) { if (T.moverOf(E, k) === mark) { return E.moves.length - k; } }
    return 0;
  };
  /* the boards the other player would be sent to after a move at g (a preview for the hints) */
  T.sendTo = function (E, g) {
    if (E.mode === 'classic' || !T.isLegal(E, g)) { return []; }
    var C = T.copy(E);
    T.play(C, g);
    return C.winner ? [] : T.allowed(C);
  };
  /* for every legal move, where the other player is then sent: {g: board | -1 for a free move}; cheap (no copies),
     for the hint on the phones. A move that ends the game is left out. */
  T.destMap = function (E) {
    var out = {}, L = T.legal(E), m = E.turn;
    if (E.mode === 'classic') { return out; }
    for (var k = 0; k < L.length; k++) {
      var g = L[k], b = Math.floor(g / 9), p = g % 9, closed;
      var st = E.boards.charAt(b), wonNow = st === '.' && lineAfter(E, b, g, m), fullNow = !E.inf && E.cells.substr(b * 9, 9).split('.').length - 1 === 1;
      if (wonNow) {
        var bs = E.boards.slice(0, b) + m + E.boards.slice(b + 1);
        if (lineOf(bs, 0, m)) { continue; }
      }
      if (p === b) { closed = fullNow || (wonNow && !E.open) || (st !== '.' && !E.open); }
      else { closed = !playable(E, p); }
      out[g] = closed ? -1 : p;
    }
    return out;
  };
  function lineAfter(E, b, g, m) {
    var s = E.cells.slice(0, g) + m + E.cells.slice(g + 1);
    if (E.inf && E.q[m][b].length >= 3) { var o = E.q[m][b][0]; s = s.slice(0, o) + '.' + s.slice(o + 1); }
    return !!lineOf(s, b * 9, m);
  }
  T.mark = function (E, g) { return E.cells.charAt(g); };
  /* the 9 × 9 row-major marks, as the phones get them: 'x' / 'o', '.' an allowed empty cell, '*' another empty cell */
  T.grid = function (E) {
    var n = E.cells.length, out = [], allow = {}, L = T.legal(E), i;
    for (i = 0; i < L.length; i++) { allow[L[i]] = 1; }
    for (i = 0; i < n; i++) {
      var g = E.mode === 'classic' ? i : T.g(i), ch = E.cells.charAt(g);
      out.push(ch === 'X' ? 'x' : (ch === 'O' ? 'o' : (allow[g] ? '.' : '*')));
    }
    return out.join('');
  };
  /* the boards as the phones get them, row by row (boards are already row by row): '.', 'x', 'o', '-' */
  T.wonGrid = function (E) { return E.boards.replace(/X/g, 'x').replace(/O/g, 'o'); };
  T.count3 = function (E) { var x = 0, o = 0; for (var i = 0; i < E.boards.length; i++) { if (E.boards.charAt(i) === 'X') { x++; } if (E.boards.charAt(i) === 'O') { o++; } } return { X: x, O: o }; };

  /* ================================================================ fast simulation (the AI)
     S = {c: Int8Array(81) 0 / 1 X / 2 O, bs: Int8Array(9) 0 open / 1 / 2 won / 3 drawn, fill: Int8Array(9), next, turn
     1 | 2, over: 0 | 1 | 2 | 3 (draw), open, classic} */
  function toSim(E) {
    var classic = E.mode === 'classic', n = classic ? 9 : 81, S = { c: new Int8Array(81), bs: new Int8Array(9), fill: new Int8Array(9), next: E.next, turn: E.turn === 'X' ? 1 : 2, over: 0, open: !!E.open, classic: classic,
      inf: !!E.inf, q: new Int16Array(54), qn: new Int8Array(18) };
    if (E.inf) {
      ['X', 'O'].forEach(function (mk, mi) { for (var b0 = 0; b0 < E.q[mk].length; b0++) { var qq = E.q[mk][b0]; S.qn[mi * 9 + b0] = qq.length; for (var j = 0; j < qq.length; j++) { S.q[(mi * 9 + b0) * 3 + j] = qq[j]; } } });
    }
    for (var i = 0; i < n; i++) { var ch = E.cells.charAt(i); S.c[i] = ch === 'X' ? 1 : (ch === 'O' ? 2 : 0); if (S.c[i]) { S.fill[classic ? 0 : Math.floor(i / 9)]++; } }
    for (var b = 0; b < (classic ? 1 : 9); b++) { var st = E.boards.charAt(b); S.bs[b] = st === 'X' ? 1 : (st === 'O' ? 2 : (st === '-' ? 3 : 0)); }
    S.over = E.winner === 'X' ? 1 : (E.winner === 'O' ? 2 : (E.winner === 'D' ? 3 : 0));
    return S;
  }
  function simCopy(S, into) {
    var D = into || { c: new Int8Array(81), bs: new Int8Array(9), fill: new Int8Array(9), q: new Int16Array(54), qn: new Int8Array(18) };
    D.c.set(S.c); D.bs.set(S.bs); D.fill.set(S.fill);
    D.next = S.next; D.turn = S.turn; D.over = S.over; D.open = S.open; D.classic = S.classic; D.inf = S.inf;
    if (S.inf) { D.q.set(S.q); D.qn.set(S.qn); }
    return D;
  }
  function simPlayable(S, b) { return S.bs[b] === 0 || (S.open && S.bs[b] !== 3 && S.fill[b] < 9); }
  /* the legal moves into buf; returns how many */
  function simMoves(S, buf) {
    var n = 0, i, b, base;
    if (S.over) { return 0; }
    if (S.classic) { for (i = 0; i < 9; i++) { if (!S.c[i]) { buf[n++] = i; } } return n; }
    if (S.next >= 0 && simPlayable(S, S.next)) {
      base = S.next * 9;
      for (i = 0; i < 9; i++) { if (!S.c[base + i]) { buf[n++] = base + i; } }
      return n;
    }
    for (b = 0; b < 9; b++) {
      if (!simPlayable(S, b)) { continue; }
      base = b * 9;
      for (i = 0; i < 9; i++) { if (!S.c[base + i]) { buf[n++] = base + i; } }
    }
    return n;
  }
  function wins3(arr, off, p, m) {
    var ls = BYPOS[p];
    for (var k = 0; k < ls.length; k++) { var l = ls[k]; if (arr[off + l[0]] === m && arr[off + l[1]] === m && arr[off + l[2]] === m) { return true; } }
    return false;
  }
  /* make move g (assumed legal); returns 1 if it won a small board */
  /* infinite: the mover's oldest mark in board b, if it already has 3 there (-1 if not) */
  function simOldest(S, m, b) { var k = (m - 1) * 9 + b; return S.qn[k] >= 3 ? S.q[k * 3] : -1; }
  function simPush(S, m, b, g) {
    var k = (m - 1) * 9 + b, base = k * 3;
    if (S.qn[k] >= 3) { var old = S.q[base]; S.c[old] = 0; S.fill[b]--; S.q[base] = S.q[base + 1]; S.q[base + 1] = S.q[base + 2]; S.qn[k] = 2; }
    S.q[base + S.qn[k]] = g; S.qn[k]++;
  }
  function simPlay(S, g) {
    var m = S.turn, won = 0;
    if (S.inf) { simPush(S, m, S.classic ? 0 : (g / 9) | 0, g); }
    S.c[g] = m;
    if (S.classic) {
      S.fill[0]++;
      if (wins3(S.c, 0, g, m)) { S.over = m; S.bs[0] = m; won = 1; } else if (S.fill[0] === 9) { S.over = 3; S.bs[0] = 3; }
      S.turn = 3 - m;
      return won;
    }
    var b = (g / 9) | 0, p = g - b * 9;
    S.fill[b]++;
    if (S.bs[b] === 0) {
      if (wins3(S.c, b * 9, p, m)) { S.bs[b] = m; won = 1; if (wins3(S.bs, 0, b, m)) { S.over = m; S.turn = 3 - m; return 1; } }
      else if (S.fill[b] === 9) { S.bs[b] = 3; }
    }
    S.next = p;
    var any = false;
    for (var k = 0; k < 9; k++) { if (simPlayable(S, k)) { any = true; break; } }
    if (!any) { S.over = 3; }
    S.turn = 3 - m;
    return won;
  }
  /* would move g win a small board for the player to move (g legal) */
  function simWinsBoard(S, g) {
    var m = S.turn, b = S.classic ? 0 : (g / 9) | 0, old = S.inf ? simOldest(S, m, b) : -1, w;
    if (!S.classic && S.bs[b] !== 0) { return false; }
    if (old >= 0) { S.c[old] = 0; }
    S.c[g] = m;
    w = S.classic ? wins3(S.c, 0, g, m) : wins3(S.c, b * 9, g - b * 9, m);
    S.c[g] = 0;
    if (old >= 0) { S.c[old] = m; }
    return w;
  }
  function simWinsGame(S, g) {
    if (!simWinsBoard(S, g)) { return false; }
    if (S.classic) { return true; }
    var b = (g / 9) | 0, m = S.turn;
    S.bs[b] = m; var w = wins3(S.bs, 0, b, m); S.bs[b] = 0;
    return w;
  }
  T._sim = { toSim: toSim, copy: simCopy, moves: simMoves, play: simPlay, winsBoard: simWinsBoard, winsGame: simWinsGame };

  /* a seeded random generator (mulberry32) whose state can be kept */
  T.rng = function (seed) {
    var a = 0, s = String(seed === undefined ? Math.random() : seed);
    for (var i = 0; i < s.length; i++) { a = (Math.imul(a ^ s.charCodeAt(i), 2654435761) + i) | 0; }
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  /* ================================================================ the players
     easy — mostly random: takes a small board (or the game) it can win about half the time, else any allowed cell.
     medium — one move of look-ahead with a heuristic: win the game, take small boards (the centre and corner boards
       worth more), block the opponent's lines, avoid sending them to a board they can win at once or to a free move,
       prefer the centre and corners; a little noise so it isn't always the same.
     hard — Monte Carlo tree search (UCT) with random playouts that take an immediate win, for a time budget (by
       default 900 ms of work, in slices the caller runs between frames); classic 3 × 3 — perfect play (minimax). */
  var POSV = [3, 2, 3, 2, 4, 2, 3, 2, 3];
  function bufOf() { return new Int16Array(81); }
  function randomMove(S, rng, buf) { var n = simMoves(S, buf); return n ? buf[Math.floor(rng() * n)] : -1; }
  function easyMove(S, rng) {
    var buf = bufOf(), n = simMoves(S, buf), i;
    if (!n) { return -1; }
    if (rng() < 0.6) { for (i = 0; i < n; i++) { if (simWinsGame(S, buf[i])) { return buf[i]; } } }
    if (rng() < 0.45) {
      var w = [];
      for (i = 0; i < n; i++) { if (simWinsBoard(S, buf[i])) { w.push(buf[i]); } }
      if (w.length) { return w[Math.floor(rng() * w.length)]; }
    }
    return buf[Math.floor(rng() * n)];
  }
  /* can the player to move in S win a small board (2) or the game (3) at once; 0 if not */
  function threat(S) {
    var buf = bufOf(), n = simMoves(S, buf), best = 0;
    for (var i = 0; i < n; i++) {
      if (simWinsBoard(S, buf[i])) { if (simWinsGame(S, buf[i])) { return 3; } best = 2; }
    }
    return best;
  }
  /* two of mine and an empty third in a line of arr (offset off, 9 entries), for the mark m */
  function twos(arr, off, m, emptyIs) {
    var n = 0;
    for (var k = 0; k < 8; k++) {
      var l = LINES[k], a = arr[off + l[0]], b = arr[off + l[1]], c = arr[off + l[2]], mine = 0, empty = 0;
      if (a === m) { mine++; } else if (a === emptyIs) { empty++; }
      if (b === m) { mine++; } else if (b === emptyIs) { empty++; }
      if (c === m) { mine++; } else if (c === emptyIs) { empty++; }
      if (mine === 2 && empty === 1) { n++; }
    }
    return n;
  }
  function mediumScore(S, g, rng) {
    var me = S.turn, opp = 3 - me, sc = 0;
    if (simWinsGame(S, g)) { return 100000; }
    var classic = S.classic, b = classic ? 0 : (g / 9) | 0, p = classic ? g : g - b * 9;
    var wb = simWinsBoard(S, g);
    if (wb) { sc += classic ? 1000 : 60 + POSV[b] * 6; }
    /* blocking: the opponent would have won this board (or the classic game) at p */
    if ((classic || S.bs[b] === 0)) {
      S.c[g] = opp; if (wins3(S.c, b * 9, p, opp)) { sc += classic ? 500 : 35 + POSV[b] * 3; } S.c[g] = 0;
    }
    sc += POSV[p];
    var C = simCopy(S);
    simPlay(C, g);
    if (!classic) {
      if (wb) { sc += 25 * twos(C.bs, 0, me, 0); }
      /* my two-in-a-row inside the board I played (a threat), theirs I leave */
      if (C.bs[b] === 0) { sc += 4 * twos(C.c, b * 9, me, 0); }
      var t = threat(C);
      if (t === 3) { sc -= 5000; } else if (t === 2) { sc -= 45; }
      if (C.next >= 0 && !simPlayable(C, C.next) && !C.over) { sc -= 22; }     /* a free move for them */
      else if (C.next >= 0) { sc -= 3 * twos(C.c, C.next * 9, opp, 0); }
    } else {
      if (threat(C) === 3) { sc -= 800; }
      sc += 6 * twos(C.c, 0, me, 0);
    }
    return sc + rng() * 3;
  }
  function mediumMove(S, rng) {
    var buf = bufOf(), n = simMoves(S, buf), best = -1, bs = -Infinity;
    for (var i = 0; i < n; i++) { var s = mediumScore(S, buf[i], rng); if (s > bs) { bs = s; best = buf[i]; } }
    return best;
  }
  /* classic 3 × 3: minimax over the whole game (small), random among the best */
  function minimax(S, depth) {
    if (S.over) { return S.over === 3 ? 0 : (S.over === S.turn ? 10 - depth : depth - 10); }
    var buf = new Int16Array(9), n = simMoves(S, buf), best = -Infinity;
    for (var i = 0; i < n; i++) {
      var C = simCopy(S); simPlay(C, buf[i]);
      var v = -minimax(C, depth + 1);
      if (v > best) { best = v; }
    }
    return best;
  }
  function perfectMove(S, rng) {
    var buf = new Int16Array(9), n = simMoves(S, buf), best = [], bv = -Infinity;
    for (var i = 0; i < n; i++) {
      var C = simCopy(S); simPlay(C, buf[i]);
      var v = -minimax(C, 1);
      if (v > bv) { bv = v; best = [buf[i]]; } else if (v === bv) { best.push(buf[i]); }
    }
    return best.length ? best[Math.floor(rng() * best.length)] : -1;
  }

  /* MCTS */
  function Node(parent, move, by) { this.p = parent; this.m = move; this.by = by; this.n = 0; this.w = 0; this.ch = []; this.un = null; }
  function playout(S, rng, buf) {
    var guard = 0;
    while (!S.over && guard++ < (S.inf ? (S.classic ? 40 : 120) : 90)) {
      var n = simMoves(S, buf), pick = -1;
      if (!n) { break; }
      /* a cheap look for a move that wins the game at once (only when a board can be taken) */
      if (!S.classic || S.inf) {
        for (var i = 0; i < n; i++) { if (simWinsGame(S, buf[i])) { pick = buf[i]; break; } }
      }
      simPlay(S, pick >= 0 ? pick : buf[Math.floor(rng() * n)]);
    }
    return S.over;
  }
  function Mcts(S0, rng, opts) {
    this.S0 = S0; this.rng = rng; this.c = opts.c || 1.15;
    this.root = new Node(null, -1, 3 - S0.turn);
    this.buf = bufOf(); this.tmp = simCopy(S0); this.iters = 0;
  }
  Mcts.prototype.iterate = function () {
    var S = simCopy(this.S0, this.tmp), node = this.root, rng = this.rng, buf = this.buf, c = this.c, k, n;
    /* selection */
    while (node.un !== null && node.un.length === 0 && node.ch.length) {
      var best = null, bv = -Infinity, ln = Math.log(node.n);
      for (k = 0; k < node.ch.length; k++) {
        var ch = node.ch[k], v = ch.w / ch.n + c * Math.sqrt(ln / ch.n);
        if (v > bv) { bv = v; best = ch; }
      }
      node = best;
      simPlay(S, node.m);
    }
    /* expansion */
    if (node.un === null) {
      n = simMoves(S, buf);
      node.un = [];
      for (k = 0; k < n; k++) { node.un.push(buf[k]); }
    }
    if (node.un.length && !S.over) {
      var j = Math.floor(rng() * node.un.length), mv = node.un[j];
      node.un[j] = node.un[node.un.length - 1]; node.un.pop();
      var by = S.turn;
      simPlay(S, mv);
      var child = new Node(node, mv, by);
      node.ch.push(child);
      node = child;
    }
    /* simulation */
    var res = S.over ? S.over : playout(S, rng, buf);
    /* back-propagation: a win for the player who made the node's move */
    while (node) {
      node.n++;
      if (res === 3 || res === 0) { node.w += 0.5; } else if (res === node.by) { node.w += 1; }
      node = node.p;
    }
    this.iters++;
  };
  Mcts.prototype.best = function () {
    var best = null;
    for (var k = 0; k < this.root.ch.length; k++) { var ch = this.root.ch[k]; if (!best || ch.n > best.n || (ch.n === best.n && ch.w > best.w)) { best = ch; } }
    return best ? best.m : -1;
  };

  T.LEVELS = ['easy', 'medium', 'hard'];
  T.BUDGET = 900;          /* ms of work for «hard» */
  /* a thinker: th.step(ms) works for about ms and returns true when the move is chosen; th.move (g), th.iters,
     th.spent (ms of work so far); th.force() ends the search now with the best move so far. opts: {budget (ms of
     work), iters (a cap on the search), seed | rng, now (a clock function, for tests)} */
  T.think = function (E, level, opts) {
    opts = opts || {};
    var rng = opts.rng || T.rng(opts.seed === undefined ? Math.random() : opts.seed), clock = opts.now || function () { return Date.now(); };
    var S = toSim(E), th = { move: -1, done: false, iters: 0, spent: 0, level: level };
    th.force = function () { if (!th.done) { th.step(1); } if (!th.done && tree) { finish(tree.best()); } return th.move; };
    var tree = null;
    var buf = bufOf(), n = simMoves(S, buf);
    function finish(m) { th.move = m; th.done = true; return true; }
    if (!n) { th.step = function () { return finish(-1); }; return th; }
    if (n === 1) { th.step = function () { return finish(buf[0]); }; return th; }
    if (level === 'easy') { th.step = function () { return finish(easyMove(S, rng)); }; return th; }
    if (level === 'medium' || (level === 'hard' && S.classic && !S.inf)) {
      th.step = function () { return finish(level === 'hard' ? perfectMove(S, rng) : (S.classic && rng() < 0.12 ? randomMove(S, rng, buf) : mediumMove(S, rng))); };
      return th;
    }
    /* hard: an immediate win is taken at once; otherwise the search */
    for (var i = 0; i < n; i++) { if (simWinsGame(S, buf[i])) { var w = buf[i]; th.step = function () { return finish(w); }; return th; } }
    tree = new Mcts(S, rng, opts);
    var budget = opts.budget || T.BUDGET, maxIt = opts.iters || 0;
    th.step = function (ms) {
      if (th.done) { return true; }
      var t0 = clock(), lim = Math.max(1, ms || 10);
      do {
        for (var k = 0; k < 24; k++) { tree.iterate(); }
      } while (clock() - t0 < lim && !(maxIt && tree.iters >= maxIt));
      th.spent += clock() - t0;
      th.iters = tree.iters;
      if (th.spent >= budget || (maxIt && tree.iters >= maxIt)) { return finish(tree.best()); }
      return false;
    };
    return th;
  };
  /* a whole move at once (tests, the timer's move): levels 'random' | 'easy' | 'medium' | 'hard' */
  T.pick = function (E, level, opts) {
    opts = opts || {};
    if (level === 'random') { var L = T.legal(E), r = opts.rng || T.rng(opts.seed); return L.length ? L[Math.floor(r() * L.length)] : -1; }
    var th = T.think(E, level, opts);
    while (!th.step(50)) { /* work */ }
    return th.move;
  };

  /* ---------------------------------------------------------------- words */
  var lang = 'ru';
  T.setLang = function (l) { lang = l === 'en' ? 'en' : 'ru'; };
  function W(ru, en) { return lang === 'en' ? en : ru; }
  /* a board by its place: «левое верхнее» / “top left” */
  T.boardName = function (b) {
    return [W('левое верхнее', 'top left'), W('верхнее', 'top middle'), W('правое верхнее', 'top right'),
            W('левое', 'middle left'), W('центральное', 'centre'), W('правое', 'middle right'),
            W('левое нижнее', 'bottom left'), W('нижнее', 'bottom middle'), W('правое нижнее', 'bottom right')][b];
  };
  T.levelName = function (lv) { return { easy: W('лёгкий', 'easy'), medium: W('средний', 'medium'), hard: W('сложный', 'hard') }[lv] || lv; };
  /* a cell as letters and numbers on the 9 × 9 grid (a–i, 1–9; classic a–c, 1–3) */
  T.coord = function (E, g) {
    var i = E.mode === 'classic' ? g : T.rc(g), n = T.size(E);
    return 'abcdefghi'.charAt(i % n) + (Math.floor(i / n) + 1);
  };

  if (typeof module !== 'undefined' && module.exports) { module.exports = T; }
  return T;
})();
