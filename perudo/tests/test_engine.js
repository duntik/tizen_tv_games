// «Перудо» rules engine: node tests/test_engine.js
// Bids (raises, the ones rule both ways, the opening bid, the top limit), dudo and calza both ways, losing and winning
// dice, elimination, who starts next, palifico (once per player, ones not wild, face fixed), a player leaving, the
// automatic bid of the turn timer, the words, the random generator surviving a JSON round trip, whole random games.
var P = require('../src/engine.js');
var n = 0, bad = 0;
function ok(c, label, extra) { n++; if (c) { console.log('  ok    ' + label); } else { bad++; console.log('  FAIL  ' + label + (extra !== undefined ? ' -- ' + JSON.stringify(extra) : '')); } }
function game(counts, opts) {
  var ids = Object.keys(counts), E = P.newGame(ids, opts || {}, 'test');
  ids.forEach(function (p) { E.count[p] = counts[p]; });
  E.start = ids[0];
  P.roll(E);
  return E;
}
function setDice(E, dice) { Object.keys(dice).forEach(function (p) { E.dice[p] = dice[p].slice(); E.count[p] = dice[p].length; }); }

// ---------------------------------------------------------------- setup
var E = P.newGame(['a', 'b', 'c'], {}, 1);
ok(E.opts.dice === 5 && E.opts.wild && E.opts.palifico && E.opts.calza, 'defaults: 5 dice, wild ones, palifico, calza', E.opts);
ok(P.newGame(['a', 'b'], { dice: 3 }).count.a === 3 && P.newGame(['a', 'b'], { dice: 9 }).opts.dice === 5, 'dice option 3–6, anything else -> 5');
ok(E.seats.indexOf(E.start) >= 0, 'a random first player');
P.roll(E);
ok(E.round === 1 && E.turn === E.start && E.bid === null && E.dice.a.length === 5, 'roll: round 1, five dice each, the starter has the turn');
ok(['a', 'b', 'c'].every(function (p) { return E.dice[p].every(function (v) { return v >= 1 && v <= 6; }) && E.dice[p].join() === E.dice[p].slice().sort().join(); }), 'dice are 1..6, sorted');
var J = JSON.parse(JSON.stringify(E)), r1 = P.roll(E).dice.a.join(), r2 = P.roll(J).dice.a.join();
ok(r1 === r2, 'the generator state survives a JSON round trip (a TV restart rolls the same next dice)');
var faces = {}, G = P.newGame(['a', 'b', 'c', 'd', 'e', 'f'], {}, 'dist');
for (var k = 0; k < 200; k++) { P.roll(G); P.active(G).forEach(function (p) { G.dice[p].forEach(function (v) { faces[v] = (faces[v] || 0) + 1; }); }); }
ok([1, 2, 3, 4, 5, 6].every(function (f) { return faces[f] > 800 && faces[f] < 1200; }), 'all six faces come up about equally (6000 dice)', faces);

// ---------------------------------------------------------------- bids, ones wild
E = game({ a: 5, b: 5, c: 5 });
ok(P.total(E) === 15, 'total dice on the table');
ok(P.check(E, 1, 1) === 'face' && P.minQty(E, 1) === null, 'the opening bid may not be on ones (wild)');
ok(P.check(E, 3, 4) === true && P.check(E, 0, 4) === 'low' && P.check(E, 16, 4) === 'high' && P.check(E, 2.5, 4) === 'low', 'opening: 1..total of 2–6');
ok(P.bid(E, 'b', 3, 4) === 'turn', 'only the player whose turn it is may bid');
ok(P.bid(E, 'a', 3, 4) === true && E.turn === 'b' && E.bid.q === 3 && E.bid.f === 4 && E.hist.length === 1, 'a bid moves the turn on');
ok(P.check(E, 3, 5) === true && P.check(E, 3, 4) === 'low' && P.check(E, 3, 3) === 'low' && P.check(E, 4, 2) === true, 'raise: same count higher face, or more dice of any face');
ok(P.minQty(E, 6) === 3 && P.minQty(E, 4) === 4 && P.minQty(E, 2) === 4, 'minQty per face after 3 fours');
ok(P.minQty(E, 1) === 2 && P.check(E, 1, 1) === 'low' && P.check(E, 2, 1) === true, 'to ones: half the count rounded up (3 -> 2)');
E.bid = { q: 6, f: 5, by: 'a' }; ok(P.minQty(E, 1) === 3, 'to ones: 6 -> 3');
E.bid = { q: 7, f: 5, by: 'a' }; ok(P.minQty(E, 1) === 4, 'to ones: 7 -> 4');
E.bid = { q: 3, f: 1, by: 'a' };
ok(P.minQty(E, 1) === 4 && P.minQty(E, 2) === 7 && P.minQty(E, 6) === 7 && P.check(E, 6, 6) === 'low' && P.check(E, 7, 2) === true, 'from ones: twice plus one (3 ones -> 7 of 2–6), ones to ones: +1');
E.bid = { q: 8, f: 1, by: 'a' };
ok(P.minQty(E, 3) === null && P.faces(E).join() === '1', 'no face whose minimum is above the total (17 > 15): only ones left');
E.bid = { q: 15, f: 6, by: 'a' };
ok(P.faces(E).length === 1 && P.faces(E)[0] === 1 && P.minQty(E, 1) === 8, 'at the top: 15 sixes -> only ones are left (8)');
E.bid = { q: 15, f: 1, by: 'a' };
ok(P.faces(E).length === 0, 'nothing above 15 ones');

// ---------------------------------------------------------------- ones not wild
E = game({ a: 4, b: 4 }, { wild: false });
ok(P.minQty(E, 1) === 1, 'ones not wild: may open on ones');
P.bid(E, 'a', 2, 1);
ok(P.minQty(E, 1) === 3 && P.minQty(E, 2) === 2 && P.minQty(E, 6) === 2, 'ones not wild: ones are the lowest face, no halving');
setDice(E, { a: [1, 1, 3, 5], b: [1, 4, 5, 5] });
ok(P.has(E, 'a', 5) === 1 && P.table(E, 5).filter(function (x) { return x.hit; }).length === 3, 'ones not wild: ones do not count for fives');

// ---------------------------------------------------------------- dudo
E = game({ a: 5, b: 5, c: 5 });
setDice(E, { a: [1, 2, 3, 5, 5], b: [1, 4, 4, 6, 6], c: [2, 2, 3, 3, 5] });
ok(P.has(E, 'a', 5) === 3 && P.has(E, 'b', 5) === 1 && P.has(E, 'a', 1) === 1, 'has(): jokers count for other faces, not for ones');
P.bid(E, 'a', 6, 5);
ok(P.canDudo(E, 'b') && !P.canDudo(E, 'c') && !P.canDudo(E, 'a'), 'only the next player may doubt');
var r = P.resolve(E, 'b', 'dudo');
ok(r.count === 5 && r.right === true && r.loser === 'a', 'dudo right: 6 fives bid, 5 there (3 fives + 2 ones) -> the bidder loses', r);
var tb = P.table(E, 5);
ok(tb.length === 15 && tb.filter(function (x) { return x.joker; }).length === 2 && tb.filter(function (x) { return x.hit; }).length === 5, 'table(): 15 dice, 5 hits of which 2 jokers');
P.apply(E, r);
ok(E.count.a === 4 && E.start === 'a' && E.turn === null && E.last === r, 'apply: the loser has 4 and starts the next round');
P.roll(E);
ok(E.round === 2 && E.turn === 'a' && E.dice.a.length === 4 && P.total(E) === 14, 'round 2: the loser opens with 4 dice');
setDice(E, { a: [2, 2, 3, 3], b: [1, 4, 4, 6, 6], c: [2, 2, 3, 3, 5] });
P.bid(E, 'a', 4, 2); P.bid(E, 'b', 2, 1);
r = P.resolve(E, 'c', 'dudo');
ok(r.count === 1 && r.right && r.loser === 'b', 'dudo on ones: only ones count (1 < 2)', r);
E = game({ a: 2, b: 2 });
setDice(E, { a: [4, 4], b: [1, 6] });
P.bid(E, 'a', 3, 4);
r = P.resolve(E, 'b', 'dudo');
ok(r.count === 3 && !r.right && r.loser === 'b', 'dudo wrong: exactly the bid is there -> the caller loses', r);

// ---------------------------------------------------------------- calza
E = game({ a: 4, b: 5, c: 5 });
setDice(E, { a: [1, 3, 3, 6], b: [3, 4, 4, 5, 5], c: [2, 2, 2, 3, 6] });
P.bid(E, 'a', 5, 3);
ok(P.canCalza(E, 'b') && !P.canCalza(E, 'c'), 'calza by the player whose turn it is');
r = P.resolve(E, 'b', 'calza');
ok(r.count === 5 && r.right && r.loser === null && r.gain === null, 'calza right with a full set of dice: nobody loses, no die above the start', r);
P.apply(E, r);
ok(E.start === 'b' && E.count.b === 5, 'after a right calza the caller starts');
P.roll(E);
setDice(E, { a: [1, 3, 3, 6], b: [3, 4, 4, 5, 5], c: [2, 2, 2, 3, 6] });
P.bid(E, 'b', 5, 3);
r = P.resolve(E, 'c', 'calza');
ok(r.right && r.gain === null, 'calza right by a player with all dice: nothing to gain');
E.turn = 'a'; E.bid = { q: 5, f: 3, by: 'c' };
r = P.resolve(E, 'a', 'calza');
ok(r.right && r.gain === 'a', 'calza right with 4 of 5 dice: the caller gets one back', r);
P.apply(E, r);
ok(E.count.a === 5, 'the die is back');
E.turn = 'b'; E.bid = { q: 4, f: 3, by: 'a' };
r = P.resolve(E, 'b', 'calza');
ok(!r.right && r.loser === 'b', 'calza wrong (5 there, 4 bid): the caller loses a die', r);
E = game({ a: 3, b: 3 }, { calza: false });
P.bid(E, 'a', 2, 5);
ok(!P.canCalza(E, 'b') && P.resolve(E, 'b', 'calza') === null && P.canDudo(E, 'b'), 'calza off: only dudo');
ok(P.resolve(game({ a: 2, b: 2 }), 'a', 'dudo') === null, 'no dudo without a bid');

// ---------------------------------------------------------------- elimination and the winner
E = game({ a: 1, b: 2, c: 1 }, { palifico: false });
setDice(E, { a: [3], b: [2, 2], c: [6] });
P.bid(E, 'a', 3, 2);
r = P.apply(E, P.resolve(E, 'b', 'dudo'));
ok(r.out === 'a' && E.count.a === 0 && E.start === 'b' && E.out.indexOf('a') >= 0 && !E.winner, 'the last die lost: out; the next player starts');
P.roll(E);
ok(!E.dice.a && P.active(E).join() === 'b,c' && E.turn === 'b', 'an eliminated player rolls no dice');
ok(P.nextActive(E, 'c') === 'b' && P.nextActive(E, 'b') === 'c', 'turns skip the eliminated player');
setDice(E, { b: [2, 2], c: [6] });
P.bid(E, 'b', 1, 6);
r = P.apply(E, P.resolve(E, 'c', 'dudo'));
ok(r.loser === 'c' && r.out === 'c' && E.winner === 'b' && r.winner === 'b', 'the last player with dice wins', r);
ok(P.bid(E, 'b', 2, 2) === 'turn', 'no bids after the game is won');

// ---------------------------------------------------------------- palifico
E = game({ a: 2, b: 3, c: 3 });
setDice(E, { a: [5, 6], b: [2, 3, 4], c: [2, 3, 4] });
P.bid(E, 'a', 3, 6);
r = P.apply(E, P.resolve(E, 'b', 'dudo'));
ok(r.loser === 'a' && E.count.a === 1 && E.palifico === 'a' && r.palNext === 'a' && E.start === 'a', 'down to one die: the next round is palifico, that player starts', r);
P.roll(E);
ok(!P.wild(E) && P.minQty(E, 1) === 1, 'palifico: ones not wild, may open on ones');
setDice(E, { a: [1], b: [1, 3, 4], c: [4, 4, 1] });
P.bid(E, 'a', 2, 4);
ok(P.faces(E).join() === '4' && P.minQty(E, 4) === 3 && P.check(E, 3, 5) === 'face' && P.check(E, 3, 4) === true, 'palifico: the face is fixed, only the count goes up');
r = P.resolve(E, 'b', 'dudo');
ok(r.count === 3 && !r.right && r.palifico === true && r.wild === false, 'palifico: ones do not count (3 fours, not 6)', r);
P.apply(E, r);
ok(E.palifico === null, 'the round after a palifico is normal again (b lost a die but still has 2)');
P.roll(E);
ok(P.wild(E), 'ones wild again');
E.count.a = 2; E.turn = 'b'; E.bid = { q: 9, f: 6, by: 'a' }; E.dice.a = [2, 2];
r = P.apply(E, P.resolve(E, 'b', 'dudo'));
ok(r.loser === 'a' && E.count.a === 1 && E.palifico === null, 'palifico only once per player');
E = game({ a: 2, b: 2 }, { palifico: false });
E.dice = { a: [2, 2], b: [3, 3] }; P.bid(E, 'a', 4, 6);
P.apply(E, P.resolve(E, 'b', 'dudo'));
ok(E.count.a === 1 && E.palifico === null, 'palifico off: no palifico round');
E = game({ a: 1, b: 2 });
E.dice = { a: [2], b: [3, 3] }; P.bid(E, 'a', 1, 5);
P.apply(E, P.resolve(E, 'b', 'dudo'));
ok(E.winner === 'b' && E.palifico === null, 'no palifico when the game is over');

// ---------------------------------------------------------------- leaving, the timer
E = game({ a: 3, b: 3, c: 3 });
P.bid(E, 'a', 2, 3);
P.remove(E, 'b');
ok(E.count.b === 0 && E.turn === 'c' && P.total(E) === 6, 'a player leaves on their turn: the turn moves on, their dice go');
P.remove(E, 'c');
ok(E.winner === 'a' && E.turn === null, 'the last one left wins');
E = game({ a: 3, b: 3 });
setDice(E, { a: [2, 4, 4], b: [1, 5, 6] });
var ab = P.autoBid(E, 'a');
ok(ab.f === 4 && ab.q === 1 && P.check(E, ab.q, ab.f) === true, 'timer, opening: the face held most, count 1', ab);
P.bid(E, 'a', 2, 5);
ab = P.autoBid(E, 'b');
ok(ab.f === 5 && ab.q === 3, 'timer: the smallest raise on the same face', ab);
E.bid = { q: 6, f: 1, by: 'a' };
ok(P.autoBid(E, 'b') === null, 'timer: no raise possible -> null (the TV calls dudo)');

// ---------------------------------------------------------------- words
ok(P.bidText(1, 5, 'ru') === '1 пятёрка' && P.bidText(3, 5, 'ru') === '3 пятёрки' && P.bidText(5, 5, 'ru') === '5 пятёрок' && P.bidText(11, 2, 'ru') === '11 двоек' && P.bidText(21, 6, 'ru') === '21 шестёрка', 'Russian plurals');
ok(P.bidText(1, 6, 'en') === '1 six' && P.bidText(4, 6, 'en') === '4 sixes' && P.bidText(2, 1, 'en') === '2 ones', 'English plurals');
ok(P.diceWord(1, 'ru') === 'кость' && P.diceWord(3, 'ru') === 'кости' && P.diceWord(5, 'ru') === 'костей' && P.diceWord(1, 'en') === 'die', 'dice word');

// ---------------------------------------------------------------- whole random games always end with one winner
var games = 0, fine = 0;
for (var g = 0; g < 300; g++) {
  var ids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].slice(0, 2 + (g % 5));
  var X = P.newGame(ids, { dice: 3 + (g % 4), wild: g % 3 !== 0, palifico: g % 2 === 0, calza: g % 4 !== 1 }, 'g' + g), steps = 0, sane = true;
  while (!X.winner && steps < 5000) {
    P.roll(X);
    var rnd = Math.random;
    while (X.turn && !X.winner && steps < 5000) {
      steps++;
      var who = X.turn, choice = P.faces(X);
      var call = X.bid && (choice.length === 0 || (X.hist.length > 2 && (steps * 7919 + g) % 3 === 0));
      if (call) {
        var kind = P.canCalza(X, who) && (steps + g) % 5 === 0 ? 'calza' : 'dudo';
        var res = P.resolve(X, who, kind);
        var before = P.total(X);
        P.apply(X, res);
        if (!(P.total(X) === before - 1 || (kind === 'calza' && P.total(X) >= before))) { sane = false; }
        break;
      }
      var f = choice[(steps + g) % choice.length], q = P.minQty(X, f) + ((steps + g) % 2);
      if (q > P.total(X)) { q = P.minQty(X, f); }
      if (P.bid(X, who, q, f) !== true) { sane = false; break; }
    }
    void rnd;
  }
  games++;
  if (X.winner && P.active(X).length === 1 && sane) { fine++; }
}
ok(fine === games, 'random games (2–6 players, every option mix) all end with exactly one winner and legal moves', [fine, games]);

console.log('\n' + n + ' checks, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
