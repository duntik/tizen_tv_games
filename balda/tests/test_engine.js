// «Балда» / Balda — the rules (adjacency, the path, the new letter, the dictionary with ё, repeated words, scoring,
// the end of a game, undo) and the computer players (never an illegal move; hard beats medium, medium beats easy;
// the search keeps to its slices; the dictionary builds in slices).     node tests/test_engine.js
var B = require('../src/engine.js');
B.setWords({ ru: require('../src/words-ru.js').ru, en: require('../src/words-en.js').en });
var n = 0, bad = 0;
function check(c, label, extra) { n++; if (c) { console.log('  ok    ' + label); } else { bad++; console.log('  FAIL  ' + label + (extra !== undefined ? ' -- ' + JSON.stringify(extra) : '')); } }

// ------------------------------------------------------------------ dictionaries
var ru = B.dict('ru', true), t0 = Date.now(), slices = 0, worst = 0;
while (true) { var s0 = Date.now(); var done = ru.build(4); worst = Math.max(worst, Date.now() - s0); slices++; if (done) { break; } }
check(ru.ready && slices > 1 && worst <= 12 && ru.words > 45000, 'the Russian dictionary builds in slices of ~4 ms (' + slices + ' slices, worst ' + worst + ' ms, ' + ru.words + ' words)', [slices, worst, ru.words]);
var en = B.dict('en');
check(en.ready && en.words > 20000, 'the English dictionary: ' + en.words + ' nouns');
check(ru.find('слон') > 0 && ru.find('балда') > 0 && ru.find('кот') === 1 && ru.find('ежик') > 0, 'common nouns are found (слон, балда, кот in tier 1, ежик)');
check(ru.find(B.fold('ЁЖ')) > 0 && ru.find(B.fold('ёлка')) > 0 && B.fold('Ёлка') === 'елка', 'ё is folded into е (ЁЖ, ёлка)');
check(!ru.find('коты') && !ru.find('бежать') && !ru.find('красный') && !ru.find('москва') && !ru.find('иван') && !ru.find('брюки'), 'no plurals, verbs, adjectives, names, places or plural-only words');
check(!ru.find('жопа') && !ru.find('сука') && !ru.find('дерьмо') && !ru.find('блядь') && ru.find('команда') && ru.find('колебание') && ru.find('мандарин'), 'rude words are out, innocent words with the same letters stay');
check(en.find('cat') && en.find('cloud') && !en.find('cats') && !en.find('london') && !en.find('quickly') && !en.find('fuck') && en.find('glass'), 'English: cat, cloud, glass; no plurals, names, adverbs or rude words');
check(ru.starts.length > 1000 && ru.starts.every(function (w) { return w.length >= 5 && w.length <= 7 && ru.find(w) === 1; }), 'starting words: common 5–7 letter nouns (' + ru.starts.length + ')');

// ------------------------------------------------------------------ the board and a move
var E = B.newGame({ lang: 'ru', n: 5, np: 2, start: 'слово' });
check(E.cells === '..........слово..........' && E.turn === 0 && E.used['слово'], 'a new game: the starting word in the middle row, player 1 to move');
check(B.canPlace(E, 7) && B.canPlace(E, 17) && !B.canPlace(E, 2) && !B.canPlace(E, 12) && !B.canPlace(E, 25) && B.placeable(E).length === 10, 'a new letter goes only into an empty square next to a letter (10 of them)');
check(B.adjacent(5, 12, 13) && B.adjacent(5, 12, 7) && !B.adjacent(5, 12, 18) && !B.adjacent(5, 14, 15) && !B.adjacent(5, 4, 5), 'neighbours: up, down, left, right — not diagonal, not across the edge');
// СЛОН: С(10) Л(11) О(12) + Н above О (7)
var r = B.check(E, 7, 'н', [10, 11, 12, 7]);
check(r.ok && r.word === 'слон' && r.pts === 4, 'СЛОВО + Н above the first О → СЛОН, 4 points', r);
check(B.check(E, 2, 'н', [10, 11, 12, 7]).why === 'far', 'a letter far from the others is refused (far)');
check(B.check(E, 12, 'н', [10, 11, 12]).why === 'cell', 'a letter on a taken square is refused (cell)');
check(B.check(E, 7, 'н', [10, 11, 12]).why === 'nonew', 'a word that misses the new letter is refused (nonew)');
check(B.check(E, 7, 'н', [10, 11, 7]).why === 'gap', 'a path with a jump (11 → 7 is diagonal) is refused (gap)');
check(B.check(E, 7, 'н', [11, 12, 7, 12]).why === 'twice', 'a square twice is refused (twice)');
check(B.check(E, 7, 'н', [7, 2, 1]).why === 'empty', 'a path through empty squares is refused (empty)');
check(B.check(E, 7, 'н', [7]).why === 'short', 'a one-letter word is refused (short)');
check(B.check(E, 7, 'x', [10, 11, 12, 7]).why === 'letter', 'a letter from another alphabet is refused (letter)');
check(B.check(E, 7, 'щ', [10, 11, 12, 7]).why === 'unknown' && B.check(E, 7, 'щ', [10, 11, 12, 7]).word === 'слощ', 'a word not in the dictionary: unknown (the word is given)');
check(B.check(E, 7, 'щ', [10, 11, 12, 7], { custom: true }).ok, '… but counts when a vote accepted it');
r = B.play(E, 1, 7, 'н', [10, 11, 12, 7]);
check(!r.ok && r.why === 'turn', 'only the player to move may move');
r = B.play(E, 0, 7, 'н', [10, 11, 12, 7]);
check(r.ok && E.scores[0] === 4 && E.turn === 1 && E.cells.charAt(7) === 'н' && E.used['слон'], 'the move is played: 4 points, player 2 to move');
var F = B.newGame({ lang: 'ru', n: 5, np: 2, start: 'слово' });
B.play(F, 0, 7, 'н', [10, 11, 12, 7]);
F.turn = 0;
var again = B.check(F, 17, 'н', [10, 11, 12, 17]);
check(!again.ok && again.why === 'used', 'a word already played (СЛОН again, through another Н) is refused (used)', again);
var G2 = B.newGame({ lang: 'ru', n: 5, np: 2, start: 'слово' });
var st = B.check(G2, 8, 'о', [10, 11, 12, 13, 8]);
check(!st.ok && st.why === 'start', 'the starting word spelt again through a new letter (СЛОВ + О above В) is refused (start)', st);
// ------------------------------------------------------------------ passes, the end, the winner
var P = B.newGame({ lang: 'ru', n: 5, np: 2, start: 'слово' });
B.play(P, 0, 7, 'н', [10, 11, 12, 7]);
for (var k = 0; k < 3; k++) { B.pass(P, P.turn); }
check(!P.over && P.passes === 3, 'three passes in a row: not over yet');
B.pass(P, P.turn);
check(P.over && P.end === 'passes' && P.winner === 0 && JSON.stringify(P.best) === '[0]', 'everyone passed twice in a row: over, the best score wins');
var D = B.newGame({ lang: 'ru', n: 5, np: 3, start: 'слово' });
for (k = 0; k < 6; k++) { B.pass(D, D.turn); }
check(D.over && D.winner === 'D' && D.best.length === 3, 'three players, nobody scored, all passed twice: a draw of three');
// a full board: play random legal moves (custom words) until full
var Fu = B.newGame({ lang: 'ru', n: 5, np: 2, start: 'слово' }), guard = 0;
while (!Fu.over && guard++ < 40) {
  var pl = B.placeable(Fu), c = pl[0], nb = B.nbrs(5, c).filter(function (x) { return !B.empty(Fu, x); })[0];
  B.play(Fu, Fu.turn, c, ru.alpha.charAt(guard), [nb, c], { custom: true });
}
check(Fu.over && Fu.end === 'full' && B.full(Fu) && Fu.moves.length === 20 && Fu.scores[0] === 20 && Fu.scores[1] === 20 && Fu.winner === 'D', 'a full board ends the game (20 moves, 20 : 20 is a draw)', [Fu.end, Fu.moves.length, Fu.scores]);
var Q = B.newGame({ lang: 'ru', n: 5, np: 3, start: 'слово' });
B.play(Q, 0, 7, 'н', [10, 11, 12, 7]);
B.quit(Q, 0);
check(Q.over && Q.end === 'quit' && Q.winner === 'D' && Q.best.indexOf(0) < 0, 'a player who leaves is out of the count (the others share the win)');
// undo
var U = B.newGame({ lang: 'ru', n: 5, np: 2, start: 'слово' });
B.play(U, 0, 7, 'н', [10, 11, 12, 7]);
B.pass(U, 1);
check(B.undoCount(U, 0) === 2 && B.undoCount(U, 1) === 0, 'undo counts: player 1 takes back 2 moves (their word and the pass after it)');
var U2 = B.undo(U, 2);
check(U2.cells === '..........слово..........' && U2.moves.length === 0, 'undo replays the game without those moves', U2.cells);
check(U2.turn === 0 && U2.scores[0] === 0 && !U2.used['слон'] && U2.used['слово'], '… the same player to move, the points and the word back');
check(B.grid(U) === '**.**..н..слово.....*****', 'the phone grid: letters, . for a free square next to a letter, * for the others', B.grid(U));
check(B.grid(B.newGame({ lang: 'ru', n: 5, np: 2, start: 'слово' })) === '*****.....слово.....*****', 'the phone grid of a new game');
check(B.whyText('unknown', 'слощ').indexOf('СЛОЩ') >= 0 && B.whyText('nonew').length > 10, 'reasons in words (the word in capitals)');
// a 7 × 7 game and the English game
var S7 = B.newGame({ lang: 'ru', n: 7, np: 4, seed: 7 });
check(S7.start.length === 7 && S7.cells.substr(21, 7) === S7.start && S7.np === 4 && S7.scores.length === 4, '7 × 7 with four players: a 7-letter start in the middle row');
var EN = B.newGame({ lang: 'en', n: 5, np: 2, start: 'cloud' });
r = B.check(EN, 7, 't', [11, 12, 7]);
check(r.ok && r.word === 'lot', 'English: CLOUD + T → LOT');

// ------------------------------------------------------------------ the computer
function playGame(levels, seed, lang, size) {
  var G = B.newGame({ lang: lang || 'ru', n: size || 5, np: levels.length, seed: seed }), illegal = 0, guard2 = 0;
  while (!G.over && guard2++ < 200) {
    var m = B.pick(G, levels[G.turn], { seed: seed + ':' + G.moves.length });
    if (!m) { B.pass(G, G.turn); continue; }
    var rr = B.play(G, G.turn, m.c, m.l, m.path);
    if (!rr.ok) { illegal++; B.pass(G, G.turn); }
  }
  return { G: G, illegal: illegal };
}
var illegal = 0, games = 0, tiers = { easy: 0, medium: 0, hard: 0 }, lens = { easy: [], medium: [], hard: [] };
['easy', 'medium', 'hard'].forEach(function (lv) {
  for (var g = 0; g < 4; g++) {
    var res = playGame([lv, lv], lv + g);
    illegal += res.illegal; games++;
    res.G.moves.forEach(function (m) { if (!m.pass) { lens[lv].push(m.w.length); if (ru.find(m.w) > ({ easy: 1, medium: 2, hard: 3 })[lv]) { tiers[lv]++; } } });
  }
});
function avg(a) { return a.reduce(function (x, y) { return x + y; }, 0) / Math.max(1, a.length); }
check(illegal === 0 && games === 12, 'the computer never makes an illegal move (12 games, every level)', illegal);
check(!tiers.easy && !tiers.medium && !tiers.hard, 'each level keeps to its words (easy: common, medium: usual, hard: known; never rare ones)', tiers);
check(Math.max.apply(null, lens.easy) <= 4 && avg(lens.easy) < avg(lens.medium) && avg(lens.medium) < avg(lens.hard), 'easy plays short words, medium middling, hard the longest (average ' + avg(lens.easy).toFixed(1) + ' / ' + avg(lens.medium).toFixed(1) + ' / ' + avg(lens.hard).toFixed(1) + ')');
// hard finds the longest word there is: compare with an exhaustive list
var H = B.newGame({ lang: 'ru', n: 5, np: 2, start: 'слово' });
var th = B.think(H, 'hard', { seed: 1, all: true }); while (!th.step(20)) { /* */ }
var best = 0; th.list.forEach(function (m) { best = Math.max(best, m.w.length); });
check(th.move && th.move.w.length === best && th.list.length > 10, 'hard plays the longest word it knows (' + th.move.w + ', ' + best + ' letters; ' + th.list.length + ' moves found)');
check(th.list.every(function (m) { return B.check(H, m.c, m.l, m.path).ok; }), 'every move the search finds is legal (' + th.list.length + ')');
var wins = { hard: 0, medium: 0, draw: 0 };
for (var g2 = 0; g2 < 8; g2++) {
  var order = g2 % 2 ? ['medium', 'hard'] : ['hard', 'medium'], res2 = playGame(order, 'hm' + g2);
  var w = res2.G.winner;
  if (w === 'D') { wins.draw++; } else { wins[order[w]]++; }
}
check(wins.hard >= 7, 'hard beats medium (' + wins.hard + ' of 8, draws ' + wins.draw + ')', wins);
var wm = { medium: 0, easy: 0, draw: 0 };
for (g2 = 0; g2 < 8; g2++) {
  var o2 = g2 % 2 ? ['easy', 'medium'] : ['medium', 'easy'], res3 = playGame(o2, 'me' + g2);
  if (res3.G.winner === 'D') { wm.draw++; } else { wm[o2[res3.G.winner]]++; }
}
check(wm.medium >= 6, 'medium beats easy (' + wm.medium + ' of 8)', wm);
var res4 = playGame(['hard', 'hard', 'hard'], 'h3', 'en', 6);
check(res4.illegal === 0 && res4.G.over, 'three hard computers, English, 6 × 6: a whole game, every move legal (' + res4.G.end + ', ' + res4.G.scores.join(' : ') + ')');
// slices: a 7 × 7 board late in a game; the clock of the search is a counter (1 ms a look), so a slice of 3 ms is at
// most 3 batches of work however fast this machine is — on a TV the same slices keep the frames coming
var L7 = playGame(['medium', 'medium'], 'late7', 'ru', 7).G;
var L7b = B.undo(L7, Math.max(0, L7.moves.length - 14));
var fake = 0, th2 = B.think(L7b, 'hard', { seed: 2, now: function () { return fake++; } }), sl = 0, most = 0, prevIt = 0;
while (true) { var dn = th2.step(3); most = Math.max(most, th2.iters - prevIt); prevIt = th2.iters; sl++; if (dn || sl > 100000) { break; } }
var ref = B.pick(L7b, 'hard', { seed: 2 });
check(sl > 3 && most <= 1600 && th2.move && ref && th2.move.w.length === ref.w.length, 'the hard search on 7 × 7 runs in slices (' + sl + ' slices, at most ' + most + ' trie steps each) and finds the same best length as in one go (' + ref.w + ')', [sl, most]);
var tt = Date.now(), th4 = B.think(L7b, 'hard', { seed: 2 }), worst2 = 0;
while (true) { var a0 = Date.now(); var dn2 = th4.step(6); worst2 = Math.max(worst2, Date.now() - a0); if (dn2) { break; } }
check(worst2 <= 14, 'real slices of 6 ms take at most ~6 ms (worst ' + worst2 + ' ms, the whole search ' + (Date.now() - tt) + ' ms here)', worst2);
var th3 = B.think(L7b, 'hard', { seed: 2 }); th3.step(1); var fm = th3.force();
check(th3.done && (fm === null || B.check(L7b, fm.c, fm.l, fm.path).ok), 'force() ends a search at once with a legal move so far (or a pass)');
var hint = B.pick(H, 'hint', { seed: 3 });
check(hint && B.check(H, hint.c, hint.l, hint.path).ok && hint.w.length >= 3 && ru.find(hint.w) <= 2, 'a hint is a legal common word of 3+ letters (' + (hint && hint.w) + ')');
var full = B.newGame({ lang: 'ru', n: 5, np: 2, start: 'слово' }); full.cells = full.cells.replace(/\./g, 'ъ');
check(B.pick(full, 'hard', { seed: 1 }) === null, 'no move possible: the computer passes (null)');

console.log('\n' + n + ' checks, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
