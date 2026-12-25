// «Кто я?» — rules without a browser: node tests/test_engine.js
var path = require('path');
var LANG = process.env.GAME_LANG === 'ru' ? 'ru' : 'en';
global.TV = { lang: LANG, L: function (ru, en) { return LANG === 'en' && en != null ? en : ru; } };
console.log('language: ' + LANG);
var Who = require(path.join(__dirname, '..', 'src', 'engine.js'));
var fs = require('fs');
var src = fs.readFileSync(path.join(__dirname, '..', 'src', 'cards.js'), 'utf8');
var WHOAMI_CARDS = (new Function(src + '; return WHOAMI_CARDS;'))();
var SETS = LANG === 'en' ? WHOAMI_CARDS.en.sets : WHOAMI_CARDS.sets;
var CYRT = LANG === 'en' ? /^[^А-Яа-яЁё]*[A-Za-z][^А-Яа-яЁё]*$/ : /[А-Яа-яЁё]/;
var n = 0;
function check(c, name) { if (!c) { throw new Error('FAIL: ' + name); } n++; console.log('  ok  ' + name); }
function rng(seed) { var a = seed || 7; return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
var players = [{ id: 'a', name: 'Аня' }, { id: 'b', name: 'Борис' }, { id: 'c', name: 'Вика' }, { id: 'd', name: 'Гоша' }];
var online = function () { return true; };

// ---- data
var total = 0, ids = {};
SETS.forEach(function (s) {
  total += s.cards.length;
  check(!ids[s.id], 'unique set id ' + s.id); ids[s.id] = 1;
  check(s.cards.length >= 40, s.id + ': at least 40 cards (' + s.cards.length + ')');
  check(s.cards.every(function (c) { return typeof c.t === 'string' && CYRT.test(c.t) && c.t.length <= 34 && (LANG === 'ru' || CYRT.test(c.h || 'x')); }), s.id + ': every card has ' + LANG + ' text ≤ 34 chars');
});
check(total >= 600, 'at least 600 cards in total (' + total + ')');
check(WHOAMI_CARDS.en.sets.map(function (x) { return x.id; }).join() === WHOAMI_CARDS.sets.map(function (x) { return x.id; }).join(), 'English sets have the same ids as the Russian ones');
var nyEN = WHOAMI_CARDS.en.sets.filter(function (x) { return x.id === 'newyear'; })[0];
check(nyEN.kind === 'season' && /^[ -~]+$/.test(nyEN.title), 'English festive set: seasonal, English title');
var bad = /alcohol|beer|wine|vodka|champagne|\bgun|pistol|blood|kill|murder/i, flagged = [];
WHOAMI_CARDS.en.sets.forEach(function (x) { x.cards.forEach(function (c) { if (bad.test(c.t + ' ' + (c.h || ''))) { flagged.push(c.t); } }); });
check(!flagged.length, 'English cards: family-friendly words only (' + flagged.join(', ') + ')');
check(Who.findSet(SETS, 'newyear').kind === 'season', 'the New Year set is seasonal');
var pool = Who.poolOf(SETS, ['cartoons', 'newyear']);
var keys = {}; pool.forEach(function (c) { keys[Who.cardKey(c)] = (keys[Who.cardKey(c)] || 0) + 1; });
check(Object.keys(keys).every(function (k) { return keys[k] === 1; }), 'mixing sets never deals a duplicate (Умка is in both)');
check(pool.every(function (c) { return c.c; }), 'every pooled card has a category for the first hint');

// ---- season
check(Who.inSeason(new Date(2026, 11, 1)), '1 Dec is in season');
check(Who.inSeason(new Date(2027, 0, 15)), '15 Jan is in season');
check(!Who.inSeason(new Date(2027, 0, 16)), '16 Jan is not');
check(!Who.inSeason(new Date(2026, 10, 30)), '30 Nov is not');

// ---- classic round
var G = Who.newGame({ mode: 'classic', sets: ['cartoons', 'animals'], turnSec: 60 }, players, SETS, rng(1));
Who.deal(G, SETS, rng(2), 1000);
var cards = G.seq.map(function (id) { return G.P[id].card.t; });
check(new Set(cards).size === 4, 'four different cards');
check(G.phase === 'deal', 'deal phase');
Who.startPlay(G, 2000, online);
check(G.phase === 'play' && G.turn === 'a', 'first turn: first player');
check(G.turnEnds === 62000, 'turn timer set');
check(Who.answer(G, true, 2100, online) === 'more' && G.turn === 'a' && G.turnQ === 1, '«да» keeps the turn');
check(Who.answer(G, false, 2200, online) === 'pass' && G.turn === 'b' && G.turnQ === 0, '«нет» passes the turn');
check(G.P.a.q === 2, 'questions counted per player');
check(!Who.claim(G, 'c', 3000), 'classic: only the turn player may claim');
var h = Who.hint(G, 'b');
check(h.length === 1 && h[0] === G.P.b.card.c, 'hint 1 = category');
h = Who.hint(G, 'b');
check(h.length === 2 && h[1] === G.P.b.card.h, 'hint 2 = the card hint');
h = Who.hint(G, 'b');
check((LANG === 'en' ? /^First letter: “/ : /^Первая буква — «/).test(h[2]), 'hint 3 = first letter');
check(Who.hint(G, 'b') === null, 'no fourth hint');
check(Who.claim(G, 'b', 3000), 'turn player claims');
var voters = ['a', 'c', 'd'];
check(Who.vote(G, 'b', true, voters) === null, 'the claimant cannot vote');
check(Who.vote(G, 'a', true, voters) === null, '1 of 3 yes: open');
check(Who.vote(G, 'a', true, voters) === null, 'a second vote of the same voter is ignored');
check(Who.vote(G, 'c', true, voters) === true, '2 of 3 yes: right');
var r = Who.resolve(G, 'b', true, SETS, rng(3), 3500, online);
check(r.right && r.pts === 1, 'points: 4 players → 4, minus 3 hints = 1');
check(G.P.b.done === 'guessed' && G.P.b.place === 1, 'first place');
check(G.turn === 'c', 'turn moves on after a guess');
Who.claim(G, 'c', 4000);
check(Who.vote(G, 'a', false, ['a', 'b', 'd']) === null && Who.vote(G, 'd', false, ['a', 'b', 'd']) === false, '2 of 3 no: wrong');
r = Who.resolve(G, 'c', false, SETS, rng(3), 4100, online);
check(!r.right && G.P.c.done === '' && G.turn === 'd', 'wrong guess: turn passes, still guessing');
Who.claim(G, 'd', 4200);
check(Who.decide(G, ['a', 'b', 'c'], true) === false, 'final decision without votes: not guessed');
Who.resolve(G, 'd', true, SETS, rng(3), 4300, online);
check(G.P.d.pts === 3, 'second guesser: 3 points');
check(G.turn === 'a', 'turn skips players who already guessed (b)');
Who.nextTurn(G, 4400, online);
check(G.turn === 'c', 'nextTurn skips guessed players');
Who.nextTurn(G, 4400, function (id) { return id !== 'a'; });
check(G.turn === 'c', 'offline players are skipped when someone else can play');
check(Who.giveUp(G, 'c', 4500, online) && G.P.c.done === 'gave' && G.P.c.pts === 0, 'give up: no points');
check(!Who.roundDone(G, 5000), 'one player still guessing');
Who.claim(G, 'a', 5000); Who.resolve(G, 'a', true, SETS, rng(3), 5100, online);
check(G.P.a.pts === 2, 'third guesser: 2');
check(Who.roundDone(G, 5200), 'round done when nobody is guessing');
Who.finishRound(G);
var st = Who.standings(G);
check(st[0].id === 'd' && st[0].rank === 1 && st[st.length - 1].id === 'c', 'standings by points');
check(G.P.d.total === 3, 'totals updated');
var used = G.used.length;
Who.nextRound(G);
Who.deal(G, SETS, rng(9), 6000);
check(G.seq.every(function (id) { return cards.indexOf(G.P[id].card.t) < 0; }), 'next round: no card repeats');
check(G.used.length === used + 4, 'used cards remembered');

// ---- late joiner and removal
Who.startPlay(G, 7000, online);
Who.addPlayer(G, { id: 'e', name: 'Дима' });
Who.giveCard(G, 'e', SETS, rng(4));
check(G.seq.length === 5 && G.P.e.card && G.P.e.color !== G.P.a.color, 'late joiner: card and own colour');
G.turn = 'e';
check(Who.removePlayer(G, 'e') === true && G.seq.length === 4 && G.turn === null, 'removing the turn player clears the turn');

// ---- free, endless
var F = Who.newGame({ mode: 'free', endless: true, roundMin: 5, sets: ['food'] }, players, SETS, rng(5));
Who.deal(F, SETS, rng(6), 0); Who.startPlay(F, 1000, online);
check(F.turn === null && F.endsAt === 301000, 'free: no turns, round timer');
var before = F.P.a.card.t;
check(Who.claim(F, 'a', 2000) && Who.claim(F, 'b', 2000) === false, 'free: one check at a time');
r = Who.resolve(F, 'a', true, SETS, rng(7), 2100, online);
check(r.again && r.pts === 3 && F.P.a.card.t !== before && F.P.a.done === '', 'endless: 3 points and a new card');
check(!Who.roundDone(F, 200000) && Who.roundDone(F, 301000), 'endless round ends by time');

// ---- quick round with teams
var Q = Who.newGame({ mode: 'quick', teams: 2, laps: 1, quickSec: 60, sets: ['animals'] }, players, SETS, rng(8));
Who.setupQuick(Q, rng(9), false);
check(Q.quick.teams[0].ids.length === 2 && Q.quick.teams[1].ids.length === 2, 'quick: 2 + 2');
check(Who.quickTotal(Q) === 4, 'four turns');
var g0 = Who.quickGuesser(Q, 0), g1 = Who.quickGuesser(Q, 1);
check(g0.team === 0 && g1.team === 1, 'teams alternate');
var T = Who.quickStart(Q, SETS, rng(10), 1000);
check(T.pid === g0.pid && T.endsAt === 61000 && T.card, 'turn started with a card');
Who.quickMark(Q, true, SETS, rng(11)); Who.quickMark(Q, false, SETS, rng(12)); Who.quickMark(Q, true, SETS, rng(13));
check(Who.quickScore(Q.quick.turn) === 2, '2 of 3');
Who.quickEnd(Q);
check(Q.quick.phase === 'review' && Q.quick.turn.left && !Q.quick.turn.card, 'time up: the word on screen does not count');
Who.quickToggle(Q, 1);
check(Who.quickScore(Q.quick.turn) === 3, 'review correction');
check(Who.quickCommit(Q) === true && Q.quick.teams[0].score === 3 && Q.P[g0.pid].pts === 3, 'commit: team and player scored');
Who.addPlayer(Q, { id: 'e', name: 'Дима' });
check(Q.P.e.team >= 0 && Q.quick.teams[Q.P.e.team].ids.indexOf('e') >= 0, 'late joiner joins the smaller team');
check(Who.quickTotal(Q) === 6, 'turns grow with the bigger team');
Who.switchTeam(Q, 'e');
check(Q.quick.teams.reduce(function (a, t) { return a + t.ids.length; }, 0) === 5, 'switching team keeps everyone');
var S = JSON.parse(JSON.stringify(Q));
check(Who.quickGuesser(S, S.quick.n).pid === Who.quickGuesser(Q, Q.quick.n).pid, 'state survives JSON (TV reload)');
console.log('\n' + n + ' checks passed');
