// «Морской бой» rules engine: node tests/test_engine.js
// Ship cells and bounds, the classic fleet, overlap and the no-touching rule (also corners; off with the option),
// encode/decode, random fleets (always legal), the game: setting fleets (refused when illegal), the first shooter,
// shots (miss, hit, sunk, repeated cell, out of turn), the marks around a sunk ship (and not without the gap rule),
// «hit — fire again» on and off, the win, the timer's shot, a player leaving, the own view, stats, coordinates,
// the random generator surviving a JSON round trip, whole random games.
var S = require('../src/engine.js');
var n = 0, bad = 0;
function ok(c, label, extra) { n++; if (c) { console.log('  ok    ' + label); } else { bad++; console.log('  FAIL  ' + label + (extra !== undefined ? ' -- ' + JSON.stringify(extra) : '')); } }
// a fixed legal fleet (no ships touching):
//   row 0: 4-decker A1–D1      row 0: 3-decker F1–H1 ... see the picture in the comments below
var FLEET = [
  { r: 0, c: 0, d: 'h', n: 4 },   // А1 Б1 В1 Г1
  { r: 0, c: 5, d: 'h', n: 3 },   // Е1 Ж1 З1
  { r: 2, c: 0, d: 'v', n: 3 },   // А3 А4 А5
  { r: 2, c: 2, d: 'h', n: 2 },   // В3 Г3
  { r: 2, c: 5, d: 'h', n: 2 },   // Е3 Ж3
  { r: 2, c: 8, d: 'v', n: 2 },   // И3 И4
  { r: 5, c: 3, d: 'h', n: 1 },   // Г6
  { r: 7, c: 0, d: 'h', n: 1 },   // А8
  { r: 7, c: 6, d: 'h', n: 1 },   // Ж8
  { r: 9, c: 9, d: 'h', n: 1 }    // К10
];
function copy(f) { return JSON.parse(JSON.stringify(f)); }
function game(opts, first) {
  var E = S.newGame(['a', 'b'], opts || {}, 'test', first || 'a');
  S.setFleet(E, 'a', copy(FLEET));
  S.setFleet(E, 'b', copy(FLEET));
  S.begin(E);
  return E;
}

// ---------------------------------------------------------------- ships
ok(S.cells({ r: 0, c: 0, d: 'h', n: 4 }).join() === '0,1,2,3' && S.cells({ r: 2, c: 8, d: 'v', n: 2 }).join() === '28,38', 'ship cells: horizontal and vertical, bow first');
ok(S.cells({ r: 0, c: 7, d: 'h', n: 4 }) === null && S.cells({ r: 8, c: 0, d: 'v', n: 3 }) === null && S.cells({ r: 0, c: 6, d: 'h', n: 4 }) !== null, 'a ship that sticks out of the board has no cells');
ok(S.around([0]).join() === '1,10,11' && S.around([55]).length === 8 && S.around([0, 1, 2, 3]).length === 6, 'the cells around: corner 3, middle 8, a 4-decker in the corner 6');
ok(S.check(copy(FLEET), true) === true, 'the test fleet is legal with the no-touching rule');
var f2 = copy(FLEET); f2.pop();
ok(S.check(f2, true) === 'count', 'nine ships: wrong fleet');
var f3 = copy(FLEET); f3[9] = { r: 9, c: 8, d: 'h', n: 2 };
ok(S.check(f3, true) === 'count', 'a 2-decker instead of a 1-decker: wrong fleet');
var f4 = copy(FLEET); f4[9] = { r: 9, c: 9, d: 'h', n: 1 }; f4[0] = { r: 0, c: 7, d: 'h', n: 4 };
ok(S.check(f4, true) === 'bounds', 'a ship over the edge: out of bounds');
var f5 = copy(FLEET); f5[9] = { r: 0, c: 1, d: 'h', n: 1 };
ok(S.check(f5, true) === 'overlap' && S.check(f5, false) === 'overlap', 'two ships in one cell: overlap (with and without the gap rule)');
var f6 = copy(FLEET); f6[9] = { r: 1, c: 4, d: 'h', n: 1 };          // Д2: touches the 4-decker at a corner (Г1)
ok(S.check(f6, true) === 'touch', 'a ship touching another at a corner breaks the no-touching rule');
ok(S.check(f6, false) === true, '... and is fine with the rule off');
var f7 = copy(FLEET); f7[9] = { r: 1, c: 0, d: 'h', n: 1 };          // А2: right under А1
ok(S.check(f7, true) === 'touch' && S.check(f7, false) === true, 'side by side: touch with the rule, fine without');
ok(S.fits({ r: 9, c: 0, d: 'h', n: 4 }, FLEET.slice(0, 9), true) === true && S.fits({ r: 8, c: 0, d: 'h', n: 1 }, FLEET, true) === 'touch' &&
   S.fits({ r: 0, c: 3, d: 'v', n: 2 }, FLEET, true) === 'overlap' && S.fits({ r: 9, c: 8, d: 'h', n: 3 }, [], true) === 'bounds', 'fits(): free, touch, overlap, bounds');
var enc = S.encode(FLEET);
ok(enc.split(',').length === 10 && /^00h4,05h3,20v3,/.test(enc) && JSON.stringify(S.decode(enc)) === JSON.stringify(FLEET.map(function (s) { return { r: s.r, c: s.c, d: s.d, n: s.n }; })), 'encode/decode round trip', enc);
ok(S.decode('00h5') === null && S.decode('0xh4') === null && S.decode(12) === null && S.decode('') === null, 'decode refuses garbage');
var legal = 0, legalNo = 0, rnd = S.rng('fleets');
for (var k = 0; k < 300; k++) { if (S.check(S.random(rnd, true), true) === true) { legal++; } if (S.check(S.random(rnd, false), false) === true) { legalNo++; } }
ok(legal === 300 && legalNo === 300, 'random fleets are always legal (300 with, 300 without the gap rule)', [legal, legalNo]);
var a1 = S.encode(S.random(S.rng('x'), true)), a2 = S.encode(S.random(S.rng('x'), true)), a3 = S.encode(S.random(S.rng('y'), true));
ok(a1 === a2 && a1 !== a3, 'random fleets follow the seed');

// ---------------------------------------------------------------- setup
var E = S.newGame(['a', 'b'], {}, 1);
ok(E.opts.gap && E.opts.again && E.opts.auto, 'defaults: no touching, hit — fire again, marks around sunk ships', E.opts);
ok(S.newGame(['a', 'b'], { again: false, gap: 0 }).opts.again === false && S.newGame(['a', 'b'], { gap: 0 }).opts.gap === false, 'options can be switched off');
ok(E.seats.indexOf(E.first) >= 0 && S.newGame(['a', 'b'], {}, 1, 'b').first === 'b', 'a random first shooter, or the one asked for');
var firsts = {};
for (k = 0; k < 60; k++) { firsts[S.newGame(['a', 'b'], {}, 'f' + k).first] = 1; }
ok(firsts.a && firsts.b, 'both players get to fire first (random seeds)');
ok(E.phase === 'place' && !S.ready(E, 'a') && !S.begin(E), 'placement: nobody ready, the battle cannot begin');
ok(S.setFleet(E, 'a', f6) === 'touch' && !S.ready(E, 'a'), 'an illegal fleet is refused with the reason');
ok(S.setFleet(E, 'a', 'junk') === 'count' && S.setFleet(E, 'x', copy(FLEET)) === 'phase', 'garbage or a stranger: refused');
ok(S.setFleet(E, 'a', enc) === true && S.ready(E, 'a') && !S.allReady(E), 'a fleet as the phone sends it (a string): ready');
S.unready(E, 'a');
ok(!S.ready(E, 'a'), 'a player can take «ready» back during placement');
S.setFleet(E, 'a', enc); S.setFleet(E, 'b', copy(FLEET));
ok(S.allReady(E) && S.begin(E) && E.phase === 'battle' && E.turn === E.first, 'both ready: the battle begins with the first shooter');
ok(S.setFleet(E, 'a', enc) === 'phase', 'no changing the fleet in battle');
var J = JSON.parse(JSON.stringify(E));
ok(S.autoShot(E, E.turn) === S.autoShot(J, J.turn), 'the generator state survives a JSON round trip (a TV restart)');

// ---------------------------------------------------------------- shots
E = game();
ok(S.fire(E, 'b', 50) === 'turn', 'out of turn: refused');
var r = S.fire(E, 'a', S.idx(9, 0));                                // А10: water
ok(r.res === 'miss' && !r.again && E.turn === 'b' && E.marks.b.charAt(90) === 'o', 'a miss: marked «o», the turn passes', r);
E = game();
S.fire(E, 'a', 90);
r = S.fire(E, 'b', 90);
ok(r.res === 'miss' && E.turn === 'a', 'the other player misses too');
ok(S.fire(E, 'a', 90) === 'cell' && !S.canFire(E, 'a', 90), 'the same cell twice: refused');
ok(S.fire(E, 'a', 100) === 'cell' && S.fire(E, 'a', -1) === 'cell' && S.fire(E, 'a', 1.5) === 'cell', 'cells outside the board: refused');
r = S.fire(E, 'a', 0);                                             // А1: the 4-decker
ok(r.res === 'hit' && r.again && E.turn === 'a' && E.marks.b.charAt(0) === 'x', 'a hit: «x», the same player fires again', r);
ok(S.fire(E, 'a', 1).res === 'hit' && S.fire(E, 'a', 2).res === 'hit', 'more hits on the same ship');
r = S.fire(E, 'a', 3);
ok(r.res === 'sunk' && r.size === 4 && r.ship.join() === '0,1,2,3' && E.marks.b.slice(0, 4) === '####', 'the last cell: sunk, the whole ship becomes «#»', r);
ok(r.auto.join() === '4,10,11,12,13,14' && E.marks.b.charAt(4) === '*' && E.marks.b.charAt(14) === '*', 'the water around the sunk ship is marked «*»', r.auto);
ok(!S.canFire(E, 'a', 4), 'a marked cell cannot be shot');
ok(r.again && E.turn === 'a', 'after a sinking: fire again');
ok(E.stat.a.shots === 5 && E.stat.a.hits === 4 && E.stat.a.sunk === 1 && E.stat.a.best === 4 && S.accuracy(E.stat.a) === 80, 'stats: 5 shots, 4 hits, 1 sunk, best streak 4, 80%', E.stat.a);
ok(S.afloat(E, 'b') === 9 && S.fleetLeft(E, 'b')[0].n === 4 && S.fleetLeft(E, 'b')[0].sunk, 'ships left: 9 afloat, the 4-decker is sunk');
var own = S.own(E, 'b');
ok(own.slice(0, 4) === '####' && own.charAt(5) === 'S' && own.charAt(90) === 'o' && own.charAt(4) === '*', 'the owner sees their ships «S» with the damage', own.slice(0, 20));
ok(E.marks.b.indexOf('S') < 0 && E.marks.b.charAt(5) === '.', 'the opponent view never shows an untouched ship');
// the gap rule off: no marks around a sunk ship
E = game({ gap: false });
S.fire(E, 'a', 0); S.fire(E, 'a', 1); S.fire(E, 'a', 2);
r = S.fire(E, 'a', 3);
ok(r.res === 'sunk' && r.auto.length === 0 && E.marks.b.charAt(4) === '.', 'ships may touch: nothing is marked around a sunk ship');
E = game({ auto: false });
S.fire(E, 'a', 0); S.fire(E, 'a', 1); S.fire(E, 'a', 2);
ok(S.fire(E, 'a', 3).auto.length === 0 && E.marks.b.charAt(4) === '.', 'the marks option off: nothing is marked');
// «hit — fire again» off
E = game({ again: false });
r = S.fire(E, 'a', 0);
ok(r.res === 'hit' && !r.again && E.turn === 'b', 'hit — fire again off: the turn passes after a hit');
r = S.fire(E, 'b', 99);
ok(r.res === 'sunk' && !r.again && E.turn === 'a', '... and after a sinking', r);

// ---------------------------------------------------------------- the win
E = game();
var cells = [];
FLEET.forEach(function (s) { cells = cells.concat(S.cells(s)); });
var last = null;
cells.forEach(function (c) { last = S.fire(E, 'a', c); });
ok(last.res === 'sunk' && last.winner === 'a' && E.winner === 'a' && E.phase === 'over' && E.turn === null, 'the last ship sunk: the winner, the game is over', last);
ok(E.stat.a.shots === 20 && E.stat.a.hits === 20 && S.accuracy(E.stat.a) === 100 && E.stat.a.sunk === 10, 'a perfect game: 20 of 20, ten ships');
ok(S.fire(E, 'b', 0) === 'turn', 'no shots after the end');

// ---------------------------------------------------------------- the timer's shot
E = game();
S.fire(E, 'a', 0);                                                  // a hit: the 4-decker is wounded
var auto = S.autoShot(E, 'a');
ok([1, 10].indexOf(auto) >= 0, 'the automatic shot goes next to a wounded ship', auto);
E = game();
auto = S.autoShot(E, 'a');
ok(auto >= 0 && auto < 100 && S.canFire(E, 'a', auto), 'otherwise any free cell');
var X = game();
for (k = 0; k < 400 && !X.winner; k++) { var t = X.turn, c = S.autoShot(X, t); if (typeof S.fire(X, t, c) !== 'object') { break; } }
ok(X.winner && X.stat.a.hits + X.stat.b.hits >= 20, 'automatic shots alone finish a game', [X.winner, k]);

// ---------------------------------------------------------------- a player leaves
E = game();
S.remove(E, 'a');
ok(E.winner === 'b' && E.gone === 'a' && E.phase === 'over' && S.fire(E, 'b', 0) === 'turn', 'a player leaves: the other one wins');

// ---------------------------------------------------------------- words
ok(S.coord(0, 'ru') === 'А1' && S.coord(99, 'ru') === 'К10' && S.coord(45, 'en') === 'F5' && S.coord(9, 'en') === 'J1', 'coordinates: А1, К10 (no Й), F5, J1');
ok(S.letters('ru').join('') === 'АБВГДЕЖЗИК' && S.letters('en').join('') === 'ABCDEFGHIJ', 'column letters А–К / A–J');
ok(S.shipName(4, 'ru') === 'четырёхпалубный' && S.shipName(1, 'en') === '1-decker' && S.shipsWord(5, 'ru') === 'кораблей' && S.shipsWord(2, 'ru') === 'корабля', 'ship words');

// ---------------------------------------------------------------- random games
var games = 0, fine = 0;
for (var g = 0; g < 120; g++) {
  var o = { gap: g % 2 === 0, again: g % 3 !== 0, auto: g % 5 !== 0 }, R = S.rng('g' + g);
  var Y = S.newGame(['p', 'q'], o, 'seed' + g);
  var sane = S.setFleet(Y, 'p', S.random(R, o.gap)) === true && S.setFleet(Y, 'q', S.random(R, o.gap)) === true && S.begin(Y);
  var steps = 0;
  while (sane && !Y.winner && steps < 400) {
    var who = Y.turn, free = [];
    for (var i = 0; i < 100; i++) { if (S.canFire(Y, who, i)) { free.push(i); } }
    if (!free.length) { sane = false; break; }
    var res = S.fire(Y, who, free[Math.floor(R() * free.length)]);
    if (typeof res !== 'object') { sane = false; break; }
    if (res.res !== 'miss' && o.again && !res.winner && Y.turn !== who) { sane = false; }
    if (res.res === 'miss' && Y.turn === who) { sane = false; }
    steps++;
  }
  games++;
  var loser = Y.winner && S.other(Y, Y.winner);
  if (sane && Y.winner && S.afloat(Y, loser) === 0 && S.afloat(Y, Y.winner) > 0 && Y.stat[Y.winner].hits === 20) { fine++; }
}
ok(fine === games, 'random games (every option mix) end with one winner, 20 hits, the loser with no ships afloat', [fine, games]);

console.log('\n' + n + ' checks, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
