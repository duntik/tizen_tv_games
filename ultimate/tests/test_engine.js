// «Крестики-нолики Ultimate» — the rules (legal moves with the sent-to rule and the free move, won / drawn boards, the
// match won or drawn, the option «won boards stay playable», undo, classic 3 × 3) and the computer players (never an
// illegal move; hard beats random ≥ 95 %, medium beats random, hard beats medium; the search keeps to its slices and
// its budget; classic hard never loses).     node tests/test_engine.js
var T = require('../src/engine.js');
var n = 0, bad = 0;
function check(c, label, extra) { n++; if (c) { console.log('  ok    ' + label); } else { bad++; console.log('  FAIL  ' + label + (extra !== undefined ? ' -- ' + JSON.stringify(extra) : '')); } }
function boardsOf(L) { var s = {}; L.forEach(function (g) { s[Math.floor(g / 9)] = 1; }); return Object.keys(s).map(Number).sort(); }
function randomGame(seed, upto, opts) {
  var E = T.newGame('ultimate', opts || {}, 'X'), r = T.rng(seed);
  for (var k = 0; k < upto && !E.winner; k++) { var L = T.legal(E); T.play(E, L[Math.floor(r() * L.length)]); }
  return E;
}

// ------------------------------------------------------------------ geometry
var okRc = true;
for (var g = 0; g < 81; g++) { if (T.g(T.rc(g)) !== g) { okRc = false; } }
check(okRc && T.rc(0) === 0 && T.rc(8) === 20 && T.rc(9) === 3 && T.rc(80) === 80 && T.rc(40) === 40, 'cells: board × 9 + position <-> row by row on the 9 × 9 grid');

// ------------------------------------------------------------------ the first moves
var E = T.newGame('ultimate', {}, 'X');
check(T.legal(E).length === 81 && E.turn === 'X' && T.allowed(E).length === 9, 'a new game: X to move, all 81 cells, all 9 boards allowed');
var r = T.play(E, 4 * 9 + 2);      // X in the top right cell of the centre board
check(r && r.b === 4 && r.p === 2 && E.turn === 'O' && E.next === 2, 'X plays the top right cell of the centre board: O is sent to the top right board');
check(JSON.stringify(boardsOf(T.legal(E))) === '[2]' && T.legal(E).length === 9 && !T.free(E), "O's legal moves are the 9 cells of the top right board only");
check(T.play(E, 0) === false && T.play(E, 4 * 9 + 2) === false && E.moves.length === 1, 'a move outside the board sent to, or on a taken cell, is refused');
check(T.isLegal(E, -1) === false && T.isLegal(E, 81) === false && T.isLegal(E, 2.5) === false && T.isLegal(E, '18') === false, 'nonsense moves are refused');
T.play(E, 2 * 9 + 2);             // O in the top right of board 2 -> X back to board 2
check(E.next === 2 && JSON.stringify(boardsOf(T.legal(E))) === '[2]' && T.legal(E).length === 8, 'sent into the same board again: 8 free cells left there');
var c = T.copy(E);
check(JSON.stringify(T.sendTo(c, 2 * 9 + 0)) === '[0]' && JSON.stringify(c) === JSON.stringify(E), 'sendTo previews where the other player goes without changing the game');

// ------------------------------------------------------------------ a won board is closed: the free move
function mk(cells, boards, next, turn) {
  var G = T.newGame('ultimate', {}, 'X');
  G.cells = cells; G.boards = boards; G.next = next; G.turn = turn || 'X';
  return G;
}
function cellsWith(marks) { var a = new Array(82).join('.').split(''); for (var k in marks) { if (marks.hasOwnProperty(k)) { a[+k] = marks[k]; } } return a.join(''); }
// X has 0,1 in board 0 and may win it at 2; board 0's position 2 -> after winning, O sent to board 2
var W = mk(cellsWith({ 0: 'X', 1: 'X', 9: 'O', 10: 'O' }), '.........', 0, 'X');
r = T.play(W, 2);
check(r.boardWon === 'X' && W.boards.charAt(0) === 'X' && JSON.stringify(W.blines[0]) === '[0,1,2]', 'three in a row inside a small board wins it (the line is kept)');
check(W.next === 2 && JSON.stringify(boardsOf(T.legal(W))) === '[2]', '... and the sent-to rule goes on (O to board 2)');
// O is sent to board 0, which X has won: a free move in every other open board
W = mk(cellsWith({ 0: 'X', 1: 'X', 2: 'X', 18: 'O' }), 'X........', 0, 'O');
var L0 = T.legal(W);
check(T.free(W) && JSON.stringify(boardsOf(L0)) === '[1,2,3,4,5,6,7,8]' && L0.length === 71, 'sent to a won board: a free move — any open board, the won one excluded (71 cells)');
check(JSON.stringify(T.allowed(W)) === '[1,2,3,4,5,6,7,8]', 'allowed boards: the 8 open ones (all lit on the TV)');
// a full board with no line is drawn and closed
var fullDraw = { 36: 'X', 37: 'O', 38: 'X', 39: 'X', 40: 'O', 41: 'O', 42: 'O', 43: 'X' };
W = mk(cellsWith(fullDraw), '.........', 4, 'X');
r = T.play(W, 44);
check(r.boardDraw && W.boards.charAt(4) === '-' && !r.boardWon, 'a small board filled with no three in a row is drawn («-»)');
W.next = 4;
check(T.free(W) && T.legal(W).every(function (g2) { return Math.floor(g2 / 9) !== 4; }), 'sent to a drawn board: a free move, the drawn board closed');

// ------------------------------------------------------------------ the option: won boards stay playable
var O1 = T.newGame('ultimate', { open: true }, 'X');
O1.cells = cellsWith({ 0: 'X', 1: 'X', 2: 'X', 18: 'O' }); O1.boards = 'X........'; O1.next = 0; O1.turn = 'O';
check(!T.free(O1) && JSON.stringify(boardsOf(T.legal(O1))) === '[0]' && T.legal(O1).length === 6, 'option on: sent to a won board with free cells — play there (6 cells)');
r = T.play(O1, 3);
check(r && O1.boards.charAt(0) === 'X' && !r.boardWon, '... a move there does not change who owns it');
O1.next = 0; O1.turn = 'X';
check(T.legal(O1).length === 5, '... and it stays playable while it has free cells');
var O2 = T.newGame('ultimate', { open: true }, 'X');
O2.cells = cellsWith({ 0: 'X', 1: 'X', 2: 'X', 3: 'O', 4: 'O', 5: 'X', 6: 'O', 7: 'X', 8: 'O' }); O2.boards = 'X........'; O2.next = 0; O2.turn = 'O';
check(T.free(O2) && T.legal(O2).every(function (g2) { return g2 >= 9; }), 'option on: a full won board gives a free move');
check(T.newGame('ultimate', {}, 'X').open === false && T.newGame('classic', { open: true }, 'X').open === false, 'the option is off by default, and does nothing in classic');

// ------------------------------------------------------------------ the match: won, drawn
var M = mk(cellsWith({ 18: 'X', 19: 'X', 27: 'O', 28: 'O' }), 'XX.O.O...', 2, 'X');
r = T.play(M, 20);
check(r.winner === 'X' && M.winner === 'X' && JSON.stringify(M.line) === '[0,1,2]' && M.turn === 'X', 'three small boards in a row win the match (the line of boards kept)');
check(T.legal(M).length === 0 && T.play(M, 30) === false, 'no moves after the match is won');
// every board closed with no line of boards: a draw
var D = T.newGame('ultimate', {}, 'X');
var dc = new Array(82).join('X').split('');
D.boards = 'XOXXOOOX.';
for (var k = 72; k < 81; k++) { dc[k] = '.'; }
'OXOXOX.XO'.split('').forEach(function (ch, p) { dc[72 + p] = ch; });
D.cells = dc.join(''); D.next = 8; D.turn = 'O';
r = T.play(D, 78);
check(D.boards.charAt(8) !== '.' && D.winner === 'D' && r.winner === 'D' && T.legal(D).length === 0, 'no open board left and no three boards in a row: a draw («D»)', [D.boards, D.winner]);
// the same, with the last board won by O, gives O no line either: still a draw
var D2 = T.copy(D); D2.cells = D2.cells.slice(0, 78) + '.' + D2.cells.slice(79); D2.boards = 'XOXXOOOX.'; D2.winner = null; D2.turn = 'X'; D2.next = 8;
T.play(D2, 78);
check(D2.winner === 'D', 'the last move of the game makes no line of boards: a draw');

// ------------------------------------------------------------------ undo
var U = randomGame('undo', 23), before = T.replay('ultimate', {}, 'X', U.moves.slice(0, 21));
var U2 = T.undo(U, 2);
check(JSON.stringify(U2) === JSON.stringify(before) && U.moves.length === 23, 'undo(2) gives the same game as replaying all but the last 2 moves (the original kept)');
check(T.undoCount(U, U.cells.charAt(U.moves[22])) === 1 && T.undoCount(U, T.other(U.cells.charAt(U.moves[22]))) === 2, 'undoCount: 1 for the side that moved last, 2 for the other');
check(T.undoCount(T.newGame('ultimate', {}, 'X'), 'X') === 0, 'nothing to undo before the first move');
var won = randomGame(7, 200);
var back = T.undo(won, 1);
check(won.winner && !back.winner && T.legal(back).indexOf(won.moves[won.moves.length - 1]) >= 0, 'undo after the end of a game: the game is open again, the last move legal again');
var O3 = randomGame('o3', 60, { open: true }), O4 = T.undo(O3, 5);
check(O4.open === true && O4.moves.length === O3.moves.length - 5, 'undo keeps the option');

// ------------------------------------------------------------------ random games keep their invariants
var inv = true, draws = 0, xw = 0, ow = 0;
for (var s = 0; s < 300; s++) {
  var R = randomGame('inv' + s, 500, { open: s % 3 === 0 });
  if (!R.winner) { inv = false; }
  if (R.winner === 'D') { draws++; } else if (R.winner === 'X') { xw++; } else { ow++; }
  var replay = T.replay('ultimate', { open: s % 3 === 0 }, 'X', R.moves);
  if (!replay || replay.winner !== R.winner || replay.cells !== R.cells) { inv = false; }
  var grid = T.grid(R);
  if (grid.length !== 81 || grid.replace(/[xo]/g, '').replace(/\*/g, '') !== '') { inv = false; }
}
check(inv, '300 random games end (X, O or a draw) and replay to the same result; the phone grid has only marks and closed cells at the end', [xw, ow, draws]);
var mid = randomGame('mid', 30), gr = T.grid(mid), dots = gr.split('').filter(function (x) { return x === '.'; }).length;
check(dots === T.legal(mid).length && gr.length === 81, "the phone grid marks exactly the legal cells with '.'");
check(T.newGame('ultimate', {}, 'O').turn === 'O', 'O can move first (the rematch)');

// the hint's map (where each move sends the other player) agrees with playing the move
var dmOk = true, dmN = 0;
for (var s2 = 0; s2 < 240; s2++) {
  var P2 = randomGame('dm' + s2, s2 % 60, { open: s2 % 2 === 0 });
  if (P2.winner) { continue; }
  var map = T.destMap(P2);
  T.legal(P2).forEach(function (g3) {
    var to = T.sendTo(P2, g3), want = to.length === 0 ? undefined : (to.length === 1 && !T.free(T.replay('ultimate', { open: P2.open }, 'X', P2.moves.concat([g3]))) ? to[0] : -1);
    if (to.length === 0) { return; }        /* the move ends the game */
    if (map[g3] !== want) { dmOk = false; }
    dmN++;
  });
}
check(dmOk && dmN > 1500, 'destMap: for every legal move, the board the other player is sent to (or a free move) matches playing it (' + dmN + ' moves)');

// ------------------------------------------------------------------ classic 3 × 3
var C = T.newGame('classic', {}, 'X');
check(T.legal(C).length === 9 && T.size(C) === 3 && T.count(C) === 9, 'classic: one board, 9 cells');
[0, 3, 1, 4].forEach(function (m) { T.play(C, m); });
r = T.play(C, 2);
check(r.winner === 'X' && JSON.stringify(C.line) === '[0,1,2]' && T.legal(C).length === 0, 'classic: three in a row wins');
var C2 = T.replay('classic', {}, 'X', [0, 1, 2, 4, 3, 5, 7, 6, 8]);
check(C2 && C2.winner === 'D', 'classic: a full board with no line is a draw');
check(T.grid(T.newGame('classic', {}, 'X')) === '.........', 'classic: the phone grid has 9 cells');

// ------------------------------------------------------------------ infinite (1.1)
var I = T.newGame('classic', { inf: true }, 'X');
[0, 4, 8, 2, 6].forEach(function (m) { T.play(I, m); });   // X 0 8 6 · O 4 2
check(I.cells === 'X.O.O.X.X' && JSON.stringify(I.q.X[0]) === '[0,8,6]' && JSON.stringify(I.q.O[0]) === '[4,2]' && !I.winner, 'infinite 3 × 3: each side keeps its marks in the order placed');
check(JSON.stringify(T.vanishNext(I)) === '[]' && JSON.stringify(T.vanishLater(I)) === '[0]', 'O has 2 marks: nothing vanishes with its move; X\'s oldest (a1) goes with X\'s next move');
T.play(I, 3);                                               // O 4 2 3
check(JSON.stringify(T.vanishNext(I)) === '[0]' && I.turn === 'X', 'X to move with 3 marks: its oldest (a1) is the one that vanishes');
check(T.isLegal(I, 0) === false, 'the cell of the mark about to vanish is still taken (no move there)');
r = T.play(I, 7);                                           // X places its 4th: 0 goes, X = 8 6 7 -> bottom row
check(r.gone === 0 && I.cells.charAt(0) === '.' && JSON.stringify(I.q.X[0]) === '[8,6,7]' && JSON.stringify(I.gone) === '[0]', 'the 4th mark takes the oldest off first (a1 is empty again)');
check(I.winner === 'X' && JSON.stringify(I.line) === '[6,7,8]', '... and a line made with the new mark wins');
var I2 = T.replay('classic', { inf: true }, 'X', [0, 4, 1, 5, 6, 8]);   // X 0 1 6 · O 4 5 8
r = T.play(I2, 2);                                          // X: 0 goes -> 1 6 2: no line (0 1 2 would have been)
check(r.gone === 0 && !I2.winner && I2.cells.charAt(0) === '.', 'a line through the mark that vanished does not count (a1 b1 c1 with a1 gone)');
T.play(I2, 3);                                              // O: 4 goes -> 5 8 3: no line
check(!I2.winner && I2.cells.charAt(4) === '.' && I2.cells.charAt(3) === 'O', 'O\'s oldest goes with O\'s 4th mark');
var U3 = T.undo(I2, 2);
check(U3.cells === T.replay('classic', { inf: true }, 'X', [0, 4, 1, 5, 6, 8]).cells && U3.cells.charAt(0) === 'X', 'undo brings a vanished mark back');
check(T.undoCount(I2, 'X') === 2 && T.undoCount(I2, 'O') === 1, 'undo counts moves by who made them, even when the mark has gone');
// threefold repetition: X walks the corners 0 2 8 6, O the edges 1 5 7 3 — no line ever, the same position every 8 moves
var R = T.newGame('classic', { inf: true }, 'X'), cyc = [0, 1, 2, 5, 8, 7, 6, 3], k2 = 0;
while (!R.winner && k2 < 40) { T.play(R, cyc[k2 % 8]); k2++; }
check(R.winner === 'D' && R.end === 'repeat' && R.moves.length <= 24, 'a position seen for the third time is a draw (' + R.moves.length + ' moves)', [R.winner, R.end, R.moves.length]);
// the move limit
var lim = T.LIMIT.classic; T.LIMIT.classic = 7;
var Lm = T.newGame('classic', { inf: true }, 'X');
[0, 1, 2, 5, 8, 7, 6].forEach(function (m) { T.play(Lm, m); });
check(Lm.winner === 'D' && Lm.end === 'limit', 'infinite 3 × 3: the move limit ends the game in a draw');
T.LIMIT.classic = lim;
check(T.LIMIT.classic === 60 && T.LIMIT.ultimate === 200, 'the limits: 60 moves (3 × 3), 200 (ultimate)');
var lu = T.LIMIT.ultimate; T.LIMIT.ultimate = 3;
var Lu = T.newGame('ultimate', { inf: true }, 'X');
Lu.boards = 'XX.O.....';
T.play(Lu, 2 * 9 + 0); T.play(Lu, 0 * 9 + 0 + 20); T.play(Lu, T.legal(Lu)[0]);
check(Lu.end === 'limit' && Lu.winner === 'X', 'ultimate infinite: at the move limit the side with more small boards wins', [Lu.end, Lu.winner, Lu.moves.length]);
T.LIMIT.ultimate = lu;
// ultimate infinite: three of each per small board; the oldest in that board goes
var UI = T.newGame('ultimate', { inf: true }, 'X');
// X plays cells 0 1 ... of board 4 via O sending X back to board 4 (O plays position 4 of other boards)
[36, 4, 37, 13, 39, 31].forEach(function (m) { if (!T.play(UI, m)) { console.log('  (refused ' + m + ')'); } });
check(JSON.stringify(UI.q.X[4]) === '[36,37,39]' && UI.q.O[0].length === 1 && UI.q.O[1].length === 1 && UI.q.O[3].length === 1, 'ultimate infinite: marks are kept per small board', UI.q);
check(JSON.stringify(T.vanishNext(UI)) === '[36]' && UI.next === 4, 'sent to a board where it already has 3: that board\'s oldest is the one that vanishes');
r = T.play(UI, 44);
check(r.gone === 36 && JSON.stringify(UI.q.X[4]) === '[37,39,44]' && UI.cells.charAt(36) === '.', '... and goes when the 4th mark is placed there (the other boards keep theirs)');
var okInf = true, decided = 0, lens = 0;
for (var s3 = 0; s3 < 200; s3++) {
  var RG = T.newGame(s3 % 2 ? 'ultimate' : 'classic', { inf: true }, 'X'), rr3 = T.rng('ri' + s3);
  while (!RG.winner) { var L3 = T.legal(RG); T.play(RG, L3[Math.floor(rr3() * L3.length)]); }
  if (RG.winner !== 'D') { decided++; }
  lens += RG.moves.length;
  var rp = T.replay(RG.mode, T.opts(RG), 'X', RG.moves);
  if (!rp || rp.cells !== RG.cells || rp.winner !== RG.winner) { okInf = false; }
  var counts = { X: 0, O: 0 };
  for (var c4 = 0; c4 < RG.cells.length; c4++) { if (RG.cells.charAt(c4) !== '.') { counts[RG.cells.charAt(c4)]++; } }
  if (RG.mode === 'classic' && (counts.X > 3 || counts.O > 3)) { okInf = false; }
}
check(okInf && decided >= 150, '200 random infinite games end and replay the same; never more than 3 marks each in 3 × 3 (' + decided + ' decided, ' + Math.round(lens / 200) + ' moves on average)');
var dmOk2 = true;
for (var s4 = 0; s4 < 60; s4++) {
  var P4 = T.newGame('ultimate', { inf: true }, 'X'), r4 = T.rng('dmi' + s4);
  for (var k4 = 0; k4 < 20 + s4 && !P4.winner; k4++) { var L4 = T.legal(P4); T.play(P4, L4[Math.floor(r4() * L4.length)]); }
  if (P4.winner) { continue; }
  var map4 = T.destMap(P4);
  T.legal(P4).forEach(function (g5) {
    var C5 = T.replay('ultimate', T.opts(P4), 'X', P4.moves.concat([g5]));
    if (C5.winner) { return; }
    var want5 = T.free(C5) ? -1 : C5.next;
    if (map4[g5] !== want5) { dmOk2 = false; }
  });
}
check(dmOk2, 'ultimate infinite: the hint\'s map (where a move sends the other player) matches playing the move');

// ------------------------------------------------------------------ the computer
function play(lvA, lvB, seed, opts) {
  var G2 = T.newGame(opts.mode || 'ultimate', { open: !!opts.open }, seed % 2 ? 'O' : 'X'), rr = T.rng('g' + seed), illegal = 0;
  while (!G2.winner) {
    var lv = G2.turn === 'X' ? lvA : lvB, mv = T.pick(G2, lv, { rng: rr, iters: opts.iters, budget: 1e9 });
    if (!T.play(G2, mv)) { illegal++; T.play(G2, T.legal(G2)[0]); }
  }
  return { w: G2.winner, illegal: illegal };
}
var ill = 0, levels = ['easy', 'medium', 'hard'];
for (var q = 0; q < 240; q++) {
  var P = randomGame('pos' + q, q % 70, { open: q % 4 === 0 });
  if (P.winner) { continue; }
  var lv2 = levels[q % 3], mv2 = T.pick(P, lv2, { seed: q, iters: 80, budget: 1e9 });
  if (!T.isLegal(P, mv2)) { ill++; }
}
check(ill === 0, 'easy, medium and hard never choose an illegal move (240 positions, sent-to and free moves, the option on and off)', ill);
var res = { hard: 0, games: 0, ill: 0 }, t0 = Date.now();
for (q = 0; q < 60; q++) { var o = play('hard', 'random', q, { iters: 220, open: q % 5 === 0 }); res.games++; if (o.w === 'X') { res.hard++; } res.ill += o.illegal; }
check(res.hard / res.games >= 0.95 && res.ill === 0, 'hard (even at 220 iterations a move) beats random in ≥ 95 % of 60 games: ' + res.hard + '/' + res.games, res);
console.log('        (' + (Date.now() - t0) + ' ms)');
var med = 0;
for (q = 0; q < 40; q++) { if (play('medium', 'random', q, {}).w === 'X') { med++; } }
check(med >= 36, 'medium beats random in ≥ 90 % of 40 games: ' + med + '/40');
var me = 0;
for (q = 0; q < 30; q++) { if (play('medium', 'easy', q, {}).w === 'X') { me++; } }
check(me >= 21, 'medium beats easy in ≥ 70 % of 30 games: ' + me + '/30');
var hm = 0, hmd = 0;
for (q = 0; q < 10; q++) { var o2 = play('hard', 'medium', 100 + q, { iters: 2500 }); if (o2.w === 'X') { hm++; } if (o2.w === 'D') { hmd++; } }
check(hm >= 7, 'hard (2500 iterations) beats medium in ≥ 7 of 10 games: ' + hm + ' (draws ' + hmd + ')');
var cl = { lost: 0, games: 0 };
for (q = 0; q < 60; q++) { var o3 = play('hard', 'random', q, { mode: 'classic' }); cl.games++; if (o3.w === 'O') { cl.lost++; } }
check(cl.lost === 0, 'classic: hard (minimax) never loses to random in 60 games', cl);
var hh = 0;
for (q = 0; q < 6; q++) { if (play('hard', 'hard', q, { mode: 'classic' }).w === 'D') { hh++; } }
check(hh === 6, 'classic: hard against hard is always a draw');

var illI = 0;
for (q = 0; q < 180; q++) {
  var PI = T.newGame(q % 2 ? 'ultimate' : 'classic', { inf: true }, 'X'), rI = T.rng('pi' + q);
  for (var kI = 0; kI < q % 40 && !PI.winner; kI++) { var LI = T.legal(PI); T.play(PI, LI[Math.floor(rI() * LI.length)]); }
  if (PI.winner) { continue; }
  if (!T.isLegal(PI, T.pick(PI, levels[q % 3], { seed: q, iters: 80, budget: 1e9 }))) { illI++; }
}
check(illI === 0, 'infinite: easy, medium and hard never choose an illegal move (180 positions)', illI);
function playInf(lvA, lvB, seed, mode, iters) {
  var G3 = T.newGame(mode, { inf: true }, seed % 2 ? 'O' : 'X'), rr5 = T.rng('gi' + seed);
  while (!G3.winner) { var lv5 = G3.turn === 'X' ? lvA : lvB; if (!T.play(G3, T.pick(G3, lv5, { rng: rr5, iters: iters, budget: 1e9 }))) { return '!'; } }
  return G3.winner;
}
['classic', 'ultimate'].forEach(function (mode) {
  var hw = 0, n5 = mode === 'classic' ? 40 : 20;
  for (q = 0; q < n5; q++) { if (playInf('hard', 'random', q, mode, 300) === 'X') { hw++; } }
  check(hw / n5 >= 0.95, 'infinite ' + (mode === 'classic' ? '3 × 3' : 'ultimate') + ': hard (300 iterations) beats random in ≥ 95 %: ' + hw + '/' + n5);
  var mw = 0;
  for (q = 0; q < 30; q++) { if (playInf('medium', 'random', q, mode, 0) === 'X') { mw++; } }
  check(mw >= 26, 'infinite ' + (mode === 'classic' ? '3 × 3' : 'ultimate') + ': medium beats random: ' + mw + '/30');
  var hmw = 0, hml = 0;
  for (q = 0; q < 8; q++) { var o6 = playInf('hard', 'medium', 50 + q, mode, 1500); if (o6 === 'X') { hmw++; } if (o6 === 'O') { hml++; } }
  check(hmw > hml && hmw >= 5, 'infinite ' + (mode === 'classic' ? '3 × 3' : 'ultimate') + ': hard (1500 iterations) beats medium: ' + hmw + ' won, ' + hml + ' lost of 8');
});
var thI = T.think(T.replay('classic', { inf: true }, 'X', [0, 4, 8, 2, 6]), 'hard', { budget: 200, seed: 4 }), stI = [];
while (!thI.done) { var aI = Date.now(); thI.step(8); stI.push(Date.now() - aI); }
stI.sort(function (x, y) { return x - y; });
check(thI.spent >= 200 && thI.spent <= 240 && stI[stI.length - 1] <= 45, 'infinite hard: a search in slices of 8 ms (longest ' + stI[stI.length - 1] + ' ms), stops on its budget (' + thI.spent + ' ms)');

// the search runs in slices and keeps to its budget
var clock = Date.now, th = T.think(randomGame('budget', 6), 'hard', { budget: 300, seed: 1 }), steps = [], guard = 0;
while (!th.done && guard++ < 1000) { var a0 = clock(); th.step(8); steps.push(clock() - a0); }
steps.sort(function (x, y) { return x - y; });
var med8 = steps[Math.floor(steps.length / 2)], max8 = steps[steps.length - 1];
check(th.done && th.spent >= 300 && th.spent <= 300 + 8 + 25 && T.isLegal(randomGame('budget', 6), th.move), 'hard: stops when its budget (300 ms of work) is spent, with a legal move: ' + th.spent + ' ms, ' + th.iters + ' iterations');
check(med8 <= 11 && max8 <= 45 && steps.length >= 25, 'hard: slices of 8 ms stay short (median ' + med8 + ' ms, longest ' + max8 + ' ms, ' + steps.length + ' slices)');
var th2 = T.think(randomGame('force', 8), 'hard', { budget: 5000, seed: 2 });
th2.step(10); var f2 = th2.force();
check(th2.done && T.isLegal(randomGame('force', 8), f2), 'force() ends the search at once with the best move so far');
// an immediate win is taken at once, without a search
var IW = mk(cellsWith({ 18: 'X', 19: 'X', 27: 'O', 28: 'O' }), 'XX.O.O...', 2, 'X'), th3 = T.think(IW, 'hard', { budget: 5000 });
check(th3.step(1) === true && th3.move === 20 && th3.iters === 0, 'hard: takes a winning move at once (no search)');
check(T.pick(IW, 'medium', { seed: 3 }) === 20, 'medium: takes a winning move');
var one = mk(cellsWith({ 0: 'X', 1: 'O', 2: 'X', 3: 'O', 4: 'X', 5: 'O', 7: 'X', 8: 'O' }), '.........', 0, 'O');
check(T.pick(one, 'hard', {}) === 6, 'only one legal move: it is played');

console.log('\n' + n + ' checks, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
