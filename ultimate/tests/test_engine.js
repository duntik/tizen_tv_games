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
