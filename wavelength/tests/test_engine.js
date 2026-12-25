// Rules of «Одной волной» without a browser: node tests/test_engine.js
var fs = require('fs'), path = require('path');
var src = path.join(__dirname, '..', 'src');
global.window = undefined;
eval(fs.readFileSync(path.join(src, 'cards.js'), 'utf8') + '\nglobal.VOLNA_CARDS = VOLNA_CARDS;');
var V = require(path.join(src, 'engine.js'));
var SETS = VOLNA_CARDS.sets;
var n = 0;
function check(c, name) { if (!c) { console.error('FAIL: ' + name); process.exit(1); } n++; console.log('  ok  ' + name); }
function seq(list) { var i = 0; return function () { var v = list[i % list.length]; i++; return v; }; }
function rnd(seed) { var s = seed >>> 0; return function () { s = (s + 0x6D2B79F5) >>> 0; var t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---------------------------------------------------------------- content
var byId = {};
SETS.forEach(function (s) { byId[s.id] = s; });
check(byId.classic.cards.length >= 200, 'classic set has >= 200 cards (' + byId.classic.cards.length + ')');
check(byId.kids.cards.length >= 60, 'kids set has >= 60 cards (' + byId.kids.cards.length + ')');
check(byId.newyear.cards.length >= 40, 'New Year set has >= 40 cards (' + byId.newyear.cards.length + ')');
var bad = [];
SETS.forEach(function (s) {
  var seen = {};
  s.cards.forEach(function (c) {
    var p = c.split('|');
    if (p.length !== 2 || !p[0] || !p[1]) { bad.push('shape ' + c); return; }
    p.forEach(function (x) {
      if (x.length > 30) { bad.push('long ' + x); }
      if (!/^[А-ЯЁа-яё0-9 ,.\-—«»!?]+$/.test(x)) { bad.push('chars ' + x); }
      if (x !== x.trim()) { bad.push('spaces ' + x); }
    });
    var k = c.toLowerCase(), r = (p[1] + '|' + p[0]).toLowerCase();
    if (seen[k] || seen[r]) { bad.push('dup ' + c); }
    seen[k] = true;
    if (p[0].toLowerCase() === p[1].toLowerCase()) { bad.push('same ends ' + c); }
  });
});
check(bad.length === 0, 'every card: two Cyrillic ends <= 30 chars, no duplicates in a set ' + bad.slice(0, 5).join('; '));
check(/сюрприз/.test(byId.newyear.note) && !/«/.test(byId.newyear.note), 'New Year set description has no examples');
// English decks (cards-en.js): at least as many cards as the Russian sets, natural English only, no repeats
eval(fs.readFileSync(path.join(src, 'cards-en.js'), 'utf8') + '\nglobal.VOLNA_CARDS_EN = VOLNA_CARDS_EN;');
var badEn = [];
SETS.forEach(function (s) {
  var en = VOLNA_CARDS_EN[s.id] || [], seen = {};
  if (en.length < s.cards.length) { badEn.push(s.id + ' has ' + en.length + ' < ' + s.cards.length); }
  en.forEach(function (c) {
    var p = c.split('|');
    if (p.length !== 2 || !p[0] || !p[1]) { badEn.push('shape ' + c); return; }
    p.forEach(function (x) {
      if (x.length > 30) { badEn.push('long ' + x); }
      if (!/^[A-Za-z0-9 ,.'\-—!?é]+$/.test(x)) { badEn.push('chars ' + x); }
    });
    var k = c.toLowerCase(), rv = (p[1] + '|' + p[0]).toLowerCase();
    if (seen[k] || seen[rv]) { badEn.push('dup ' + c); }
    seen[k] = true;
  });
});
check(badEn.length === 0, 'English decks: >= Russian counts, Latin ends <= 30 chars, no duplicates ' + badEn.slice(0, 5).join('; '));
(function () {
  process.env.TEST_LANG = 'en';
  delete require.cache[require.resolve(path.join(src, 'engine.js'))];
  var E = require(path.join(src, 'engine.js'));
  delete process.env.TEST_LANG;
  delete require.cache[require.resolve(path.join(src, 'engine.js'))];
  check(E.plural(1, 'point', 'points', 'points') === 'point' && E.plural(21, 'point', 'points', 'points') === 'points', 'English plural: 1 point, 21 points');
  check(E.TEAMS[0].name === 'Long Wave' && E.placeWords(50) === 'in the middle' && E.rating(0).title === 'Static on the line', 'English engine texts (teams, place words, ratings)');
  check(E.SET_NAMES.classic === 'Classic' && V.SET_NAMES.classic === 'Классика', 'set names per language');
})();
var mix = V.poolOf(SETS, 'mix');
check(mix.length < byId.classic.cards.length + byId.kids.cards.length && mix.length > byId.classic.cards.length, 'mix = classic + kids without repeated texts (' + mix.length + ')');
check(V.poolOf(SETS, 'newyear').every(function (k) { return k.indexOf('newyear:') === 0; }), 'New Year pool holds only New Year cards');

// ---------------------------------------------------------------- scoring
check(V.score(50, 50) === 4 && V.score(50, 52) === 4 && V.score(50, 48) === 4, 'bullseye ±2 = 4');
check(V.score(50, 53) === 3 && V.score(50, 56) === 3 && V.score(50, 44) === 3, '±3..6 = 3');
check(V.score(50, 57) === 2 && V.score(50, 60) === 2 && V.score(50, 40) === 2, '±7..10 = 2');
check(V.score(50, 61) === 0 && V.score(50, 0) === 0, 'outside = 0');
check(V.sideOf(40, 50) === 'left' && V.sideOf(60, 50) === 'right' && V.sideOf(50, 50) === null, 'side of the target seen from the needle');
check(V.gauge(50).length === 21 && V.gauge(50).charAt(10) === '█' && V.gauge(0).charAt(0) === '█', 'text gauge marks the bullseye cell');
check(V.placeWords(5) === 'у самого левого края' && V.placeWords(50) === 'посередине' && V.placeWords(70) === 'правее середины', 'target place in words');
check(V.inSeason(new Date(2026, 11, 1)) && V.inSeason(new Date(2027, 0, 15)) && !V.inSeason(new Date(2027, 0, 16)) && !V.inSeason(new Date(2026, 10, 30)), 'season 1 Dec – 15 Jan');

// ---------------------------------------------------------------- targets
var r = rnd(7), lo = 100, hi = 0, G0 = V.newGame({ mode: 'teams' }, SETS, r);
for (var i = 0; i < 2000; i++) { V.startTurn(G0, SETS, r, null); lo = Math.min(lo, G0.target); hi = Math.max(hi, G0.target); }
check(lo === 2 && hi === 98, 'targets 2..98 so the 4-band is always whole (' + lo + '..' + hi + ')');

// ---------------------------------------------------------------- a teams game
var on = function () { return true; };
var G = V.newGame({ mode: 'teams', goal: 10 }, SETS, rnd(1));
['a', 'b', 'c', 'd', 'e'].forEach(function (id) { V.addPlayer(G, { id: id, name: id.toUpperCase() }); });
check(G.teams[0].members.join() === 'a,c,e' && G.teams[1].members.join() === 'b,d', 'players spread into the smaller team');
V.startTurn(G, SETS, rnd(2), on);
check(G.phase === 'prep' && G.psychic === 'a' && G.show === 'phone' && G.needle === 50, 'turn 1: psychic a, target on the phone');
check(!V.setNeedle(G, 30), 'needle cannot move before the clue');
var k0 = G.card.key;
check(V.swapCard(G, SETS) && G.card.key !== k0 && V.swapCard(G, SETS) && !V.swapCard(G, SETS), 'two card swaps, then no more');
check(V.clueGiven(G) && G.phase === 'guess', 'clue → guessing');
check(V.setNeedle(G, 140) && G.needle === 100 && V.setNeedle(G, -5) && G.needle === 0, 'needle clamps to 0..100');
G.target = 40; V.setNeedle(G, 46);
check(V.lock(G) && G.phase === 'bet', 'lock → the other team bets');
check(!V.placeBet(G, 'up'), 'bet must be left or right');
V.placeBet(G, 'left', 'b');
check(G.phase === 'reveal' && G.teams[0].score === 3 && G.teams[1].score === 1 && G.last.betOk, '3 points + correct bet «left» = 1 point');
V.next(G, SETS, rnd(3), on);
check(G.turn === 1 && G.psychic === 'b' && G.phase === 'prep', 'turn passes to the other team, psychic b');
V.clueGiven(G); G.target = 70; V.setNeedle(G, 70); V.lock(G); V.placeBet(G, 'right');
check(G.teams[1].score === 5 && G.teams[0].score === 3 && !G.last.betOk, 'bullseye: 4 points, the bet does not count');
check(!G.last.extra, 'bullseye while ahead → no extra turn');
V.next(G, SETS, rnd(4), on);
check(G.turn === 0 && G.psychic === 'c', 'psychics rotate inside the team (a → c)');
V.clueGiven(G); G.target = 20; V.setNeedle(G, 21); V.lock(G); V.placeBet(G, 'right');
check(G.teams[0].score === 7 && G.teams[1].score === 5 && !G.last.extra, '4 points, now ahead → no catch-up');
V.next(G, SETS, rnd(5), on);
V.clueGiven(G); G.target = 50; V.setNeedle(G, 90); V.lock(G); V.placeBet(G, 'left');
check(G.teams[1].score === 5 && G.teams[0].score === 8 && G.last.betOk, 'miss: 0 points, the bet scores');
V.next(G, SETS, rnd(6), on);
check(G.turn === 0, 'turn back to team 0');
V.clueGiven(G); G.target = 50; V.setNeedle(G, 50); V.lock(G); V.placeBet(G, 'left');
check(G.teams[0].score === 12 && G.winner === 0 && V.isOver(G), 'reaching the goal ahead wins');
V.next(G, SETS, rnd(7), on);
check(G.phase === 'over', 'next after the win → over');

// catch-up rule
var C = V.newGame({ mode: 'teams', goal: 10 }, SETS, rnd(8));
V.startTurn(C, SETS, rnd(9), null);
C.teams[1].score = 7;
V.clueGiven(C); C.target = 30; V.setNeedle(C, 30); V.lock(C); V.placeBet(C, 'left');
check(C.last.extra && C.teams[0].score === 4, 'catch-up: bullseye while still behind → extra turn');
V.next(C, SETS, rnd(10), null);
check(C.turn === 0 && C.phase === 'prep' && C.psychic === null && C.show === 'tv', 'the same team plays again; no phones → target on the TV');

// tie at the goal → one more round each
var T = V.newGame({ mode: 'teams', goal: 6 }, SETS, rnd(11));
V.startTurn(T, SETS, rnd(12), null);
T.teams[0].score = 3; T.teams[1].score = 6;
V.clueGiven(T); T.target = 50; V.setNeedle(T, 55); V.lock(T); V.placeBet(T, 'right');
check(T.teams[0].score === 6 && T.teams[1].score === 6 && T.winner < 0 && T.overtime === 2, 'tie at the goal → overtime, no winner yet');
V.next(T, SETS, rnd(13), null);
V.clueGiven(T); T.target = 50; V.setNeedle(T, 58); V.lock(T); V.placeBet(T, 'left');
check(T.teams[1].score === 8 && T.teams[0].score === 7 && T.winner < 0, 'overtime: still waiting for the other team');
V.next(T, SETS, rnd(14), null);
V.clueGiven(T); T.target = 50; V.setNeedle(T, 0); V.lock(T); V.placeBet(T, 'left');
check(T.winner === 1 && T.teams[1].score === 8 && T.teams[0].score === 7, 'after both overtime turns the leader wins');

// skip keeps the same psychic
var S = V.newGame({ mode: 'teams' }, SETS, rnd(15));
['a', 'b', 'c'].forEach(function (id) { V.addPlayer(S, { id: id, name: id }); });
V.startTurn(S, SETS, rnd(16), on);
var psy = S.psychic, tn = S.turnNo, card = S.card.key;
V.skip(S, SETS, rnd(17), on);
check(S.psychic === psy && S.turnNo === tn && S.card.key !== card && S.teams[0].turns === 1, 'skip: same turn number and psychic, new card');

// remove the psychic mid-turn
V.removePlayer(S, psy);
check(S.psychic === null && S.show === 'tv' && S.teams[0].members.indexOf(psy) < 0, 'psychic left → target goes to the TV');
check(V.setTeam(S, 'b', 0) && S.teams[0].members.indexOf('b') >= 0 && S.teams[1].members.indexOf('b') < 0, 'team switch');

// offline psychic skipped
var O = V.newGame({ mode: 'teams' }, SETS, rnd(18));
['a', 'b', 'c', 'd'].forEach(function (id) { V.addPlayer(O, { id: id, name: id }); });
V.startTurn(O, SETS, rnd(19), function (id) { return id !== 'a'; });
check(O.psychic === 'c', 'offline player is skipped as psychic');

// ---------------------------------------------------------------- co-op
var Q = V.newGame({ mode: 'coop', cards: 5, set: 'kids' }, SETS, rnd(20));
['a', 'b', 'c'].forEach(function (id) { V.addPlayer(Q, { id: id, name: id }); });
check(Q.order.length === 3 && Q.P.b.team === 0, 'co-op: everybody in one team');
V.startTurn(Q, SETS, rnd(21), on);
check(Q.card.key.indexOf('kids:') === 0, 'co-op deck from the chosen set');
var ps = [];
for (var t = 0; t < 30 && Q.phase !== 'over'; t++) {
  ps.push(Q.psychic);
  V.clueGiven(Q);
  var hit = [50, 53, 58, 90, 51, 0][t % 6];
  Q.target = 50; V.setNeedle(Q, hit);
  check(V.lock(Q) && Q.phase === 'reveal', 'co-op card ' + (t + 1) + ': lock reveals at once (no bet)');
  V.next(Q, SETS, rnd(22 + t), on);
}
check(ps.slice(0, 4).join() === 'a,b,c,a', 'co-op psychics rotate through everybody');
check(Q.coop.bonus === 3 && Q.coop.cards === 8 && Q.coop.played === 8, 'three bullseyes → three bonus cards (5 + 3), game ends after the 8th');
check(Q.coop.total === 3 + 3 + 2 + 0 + 3 + 0 + 3 + 3, 'co-op total: bullseye counts 3 (' + Q.coop.total + ')');
check(V.rating(0).title === 'Помехи в эфире' && V.rating(17).title === 'Одной волной' && V.rating(30).title === 'Читаете мысли', 'co-op ratings');

// state survives JSON
var J = JSON.parse(JSON.stringify(G));
check(J.teams[0].score === 12 && J.phase === 'over' && J.card && J.card.l, 'state is plain JSON');

// deck: recent cards go last
var recent = V.poolOf(SETS, 'classic').slice(0, 100);
var D = V.newGame({ set: 'classic' }, SETS, rnd(30), recent);
check(D.deck.slice(0, D.deck.length - 100).every(function (k) { return recent.indexOf(k) < 0; }), 'recently played cards are moved to the end of the deck');

console.log('\n' + n + ' checks passed');
