// The rules and the computer players of «Быки и коровы» / Bulls and Cows, without a browser.   node tests/test_engine.js
// Bulls and cows (with repeats too), the checks of a code, the word lists, the space of codes and the codes still
// possible, the flow of a game (turns, teammates, the fair ending and «first wins», the limit of guesses, skips, giving
// up, leaving), the race (fewest guesses, then time), the code of the day; the computer: always legal and never a code
// it tried, every level and kind, the hard one within 5.5 guesses on average for 4 unique digits, easy < medium < hard,
// and its slices bounded in time.
var path = require('path');
global.BullsWords = { ru: require(path.join(__dirname, '..', 'src', 'words-ru.js')).ru, en: require(path.join(__dirname, '..', 'src', 'words-en.js')).en };
var B = require(path.join(__dirname, '..', 'src', 'engine.js'));
var n = 0, bad = 0;
function check(c, label, extra) {
  n++;
  if (c) { console.log('  ok    ' + label); } else { bad++; console.log('  FAIL  ' + label + (extra !== undefined ? ' -- ' + JSON.stringify(extra) : '')); }
}
function eq(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

/* ---------------------------------------------------------------- scoring */
check(eq(B.score('1325', '1234'), [1, 2]), 'code 1234, guess 1325: 1 bull, 2 cows');
check(eq(B.score('1234', '1234'), [4, 0]) && eq(B.score('5678', '1234'), [0, 0]) && eq(B.score('4321', '1234'), [0, 4]), 'all bulls, nothing, all cows');
check(eq(B.score('1122', '1213'), [1, 2]) && eq(B.score('1111', '1222'), [1, 0]) && eq(B.score('2211', '1122'), [0, 4]), 'with repeats: each symbol counts at most as often as it is in the code');
check(eq(B.score('слон', 'лось'), [0, 3]) && eq(B.score('кошка', 'мошка'), [4, 0]) && eq(B.score('аааа', 'баба'), [2, 0]), 'words: repeated letters are counted fairly');
var sp4 = B.spec({ kind: 'digits', len: 4 }), spR = B.spec({ kind: 'digits', len: 4, rep: true }), spC = B.spec({ kind: 'colors', len: 4, ncol: 6 });
var spW = B.spec({ kind: 'words', len: 5, lang: 'ru' }), spWu = B.spec({ kind: 'words', len: 5, lang: 'ru', rep: false }), spE = B.spec({ kind: 'words', len: 4, lang: 'en' });
check(!sp4.rep && spC.rep && spW.rep && spC.alpha === '012345' && spW.alpha.length === 32 && spE.alpha.length === 26, 'defaults: unique digits, colours and words may repeat; 6 colours; the alphabets');
check(B.valid(sp4, '123').why === 'len' && B.valid(sp4, '12a4').why === 'sym' && B.valid(sp4, '1224').why === 'rep' && B.valid(sp4, '0123').ok && B.valid(spR, '1224').ok, 'the checks: length, symbol, repeats');
check(B.valid(spC, '0055').ok && B.valid(spC, '0067').why === 'sym', 'colours: only the colours of the game');
check(B.valid(spW, 'кошка').ok && B.valid(spW, 'КОШКА').ok && B.valid(spW, 'ёжики').why !== 'sym' && B.valid(spW, 'абвгд').why === 'dict', 'words: in the list (any case), a made-up word is refused');
check(B.valid(spW, 'берёза').why === 'len' && B.valid(B.spec({ kind: 'words', len: 6, lang: 'ru' }), 'берёза').ok, 'ё is е: «берёза» is a 6-letter word of the list');
check(B.valid(spWu, 'кошка').why === 'rep' && B.valid(spWu, 'облак').why !== 'rep', 'words with unique letters: «кошка» is refused');
check(B.isWord('en', 'bull') && B.isWord('en', 'cows') === false && B.isWord('ru', 'корова'), 'the English and Russian lists (bull, корова; no plurals)');
var counts = {};
['ru', 'en'].forEach(function (l) { [4, 5, 6].forEach(function (k) { var d = B.dict(l, k); counts[l + k] = [d.list.length, d.tiers[0]]; }); });
check(counts.ru5[0] > 3000 && counts.en5[0] > 2000 && counts.ru4[1] > 250 && counts.en6[1] > 500, 'the lists have thousands of words per length, hundreds of common ones', counts);
check(B.dict('ru', 5).list.every(function (w) { return /^[а-я]{5}$/.test(w) && w.indexOf('ё') < 0; }) && B.dict('en', 6).list.every(function (w) { return /^[a-z]{6}$/.test(w); }), 'every word is letters of its alphabet only, of its length');

/* ---------------------------------------------------------------- the space */
var S4 = B.space(sp4), SR = B.space(spR), SC = B.space(spC), SW = B.space(spW), S6 = B.space(B.spec({ kind: 'digits', len: 6 }));
check(S4.size === 5040 && SR.size === 10000 && SC.size === 1296 && S6.size === 151200 && SW.size === B.dict('ru', 5).list.length, 'sizes: 5040, 10 000, 1296, 151 200, the word list', [S4.size, SR.size, SC.size, S6.size]);
var okIdx = true, seen = {};
for (var i = 0; i < S4.size; i++) { var c = S4.str(i); if (seen[c] || !B.valid(sp4, c).ok || S4.index(c) !== i) { okIdx = false; } seen[c] = 1; }
for (i = 0; i < SC.size; i += 7) { if (SC.index(SC.str(i)) !== i) { okIdx = false; } }
for (i = 0; i < S6.size; i += 997) { var c6 = S6.str(i); if (B.repeated(c6) || S6.index(c6) !== i) { okIdx = false; } }
check(okIdx, 'every index is a different valid code and back (unique digits, colours, 6 digits)');
/* the codes still possible = the codes that answer every row as the rows say */
var rng = B.rng('cands'), goodC = true;
for (var t = 0; t < 12; t++) {
  var spx = [sp4, spR, spC, spW][t % 4], sx = B.space(spx), secret = B.randomCode(spx, rng, 4), rows = [];
  for (var k = 0; k < 3; k++) { var g = sx.str(Math.floor(rng() * sx.size)), r = B.score(g, secret); rows.push({ g: g, b: r[0], c: r[1] }); }
  var cd = B.cands(spx, rows), brute = 0;
  for (i = 0; i < sx.size; i++) { var x = sx.str(i); if (rows.every(function (rw) { var q = B.score(rw.g, x); return q[0] === rw.b && q[1] === rw.c; })) { brute++; } }
  if (cd.n !== brute || cd.all().indexOf(secret) < 0) { goodC = false; }
}
check(goodC, 'the codes still possible: exactly those a brute force finds, the secret among them (digits, repeats, colours, words)');
var cs = new B.Cands(S6); cs.want([{ g: '012345', b: 1, c: 2 }]);
var slices = 0; while (!cs.step(2)) { slices++; }
check(cs.ready() && cs.n > 0 && slices >= 0, 'the filter runs in slices (151 200 codes: %d slices of 2 ms)'.replace('%d', slices + 1));

/* ---------------------------------------------------------------- the flow */
function duel(o) { o = o || {}; var E = B.newGame({ spec: o.spec || sp4, mode: o.mode || 'duel', np: o.np || 2, teams: o.teams, fair: o.fair, max: o.max, first: o.first, seed: 'd', at: 1000 }); return E; }
var E = duel();
check(E.phase === 'set' && E.locks.length === 2 && E.sides[0].t === 1 && E.sides[1].t === 0, 'a duel: two locks, each side cracks the other\'s');
check(B.guess(E, 0, '1234').why === 'phase', 'no guesses before the codes are set');
check(B.setCode(E, 0, '1223').why === 'rep' && B.setCode(E, 0, '1234').ok && E.phase === 'set' && B.setCode(E, 1, '5678', 2000).ok && E.phase === 'play' && E.t0 === 2000, 'setting the codes (refused with a repeat); play starts when both are set');
check(B.guess(E, 1, '1234').why === 'turn' && B.guess(E, 0, '1234').ok && E.turn === 1, 'turns: side 1 first, then side 2');
check(B.guess(E, 1, '9012').ok && B.guess(E, 0, '1234').why === 'again', 'the same guess twice is refused');
check(B.guess(E, 0, '5678').cracked && !E.over && E.turn === 1, 'the first side cracks it — the fair rule: the second side still has its turn');
check(B.guess(E, 1, '1234').cracked && E.over && E.winner === 'D' && eq(E.best, [0, 1]), '… and cracks it too in as many guesses: a draw');
E = duel(); B.setCode(E, 0, '1234'); B.setCode(E, 1, '5678');
B.guess(E, 0, '5678'); B.guess(E, 1, '0987');
check(E.over && E.winner === 0 && E.end === 'cracked', 'the second side misses its last turn: the first wins');
E = duel(); B.setCode(E, 0, '1234'); B.setCode(E, 1, '5678');
B.guess(E, 0, '9012'); B.guess(E, 1, '1234');
check(E.over && E.winner === 1, 'the second side cracks it first: it wins at once (the first already had its turn)');
E = duel({ fair: 'first' }); B.setCode(E, 0, '1234'); B.setCode(E, 1, '5678');
B.guess(E, 0, '5678');
check(E.over && E.winner === 0, '«first wins»: the game ends with the first crack');
E = duel({ max: 2 }); B.setCode(E, 0, '1234'); B.setCode(E, 1, '5678');
B.guess(E, 0, '9012'); B.guess(E, 1, '9012'); B.guess(E, 0, '3456'); B.guess(E, 1, '3456');
check(E.over && E.end === 'max' && E.winner === 'D', 'a limit of 2 guesses, nobody cracks it: a draw');
E = duel(); B.setCode(E, 0, '1234'); B.setCode(E, 1, '5678');
check(B.skip(E, 0, 1) && E.sides[0].rows.length === 1 && E.sides[0].rows[0].skip && E.turn === 1, 'a timeout: the turn is skipped (and counts as a turn)');
B.guess(E, 1, '1234');
check(E.over && E.winner === 1, '… the other cracks it: the skipped turn was the first side\'s turn of that round, so the other wins');
E = duel(); B.setCode(E, 0, '1234'); B.setCode(E, 1, '5678'); B.guess(E, 0, '9012');
B.giveUp(E, 1);
check(E.over && E.winner === 0 && E.end === 'giveup', 'giving up in a duel: the other side wins');
E = duel(); B.setCode(E, 0, '1234'); B.setCode(E, 1, '5678'); B.quit(E, 1);
check(E.over && E.winner === 0 && E.end === 'quit', 'a player leaves: the game ends, the other wins');
/* three players round the table */
E = duel({ np: 3 }); B.setCode(E, 0, '1234'); B.setCode(E, 1, '5678'); B.setCode(E, 2, '9012');
check(E.sides[0].t === 1 && E.sides[1].t === 2 && E.sides[2].t === 0, 'three players: each cracks the next one\'s code');
B.guess(E, 0, '3456'); B.guess(E, 1, '9012'); check(!E.over && E.turn === 2, '… one cracks it — the round goes on to the last player');
B.guess(E, 2, '1234'); check(E.over && E.winner === 'D' && eq(E.best, [1, 2]), '… who cracks it too: the two share the win');
/* teams */
E = duel({ np: 4, teams: true });
check(E.teams && E.sides.length === 2 && eq(E.sides[0].m, [0, 2]) && eq(E.locks[1].s, [1, 3]) && B.lockOf(E, 3) === 1, 'teams of two: two sides, one lock each, set by either player');
B.setCode(E, 0, '1234'); B.setCode(E, 1, '5678');
var by = [];
for (k = 0; k < 4; k++) { by.push(B.guesser(E, E.turn)); B.guess(E, E.turn, ['9012', '3456', '7890', '2345'][Math.floor(k / 2)].split('').reverse().join('') + ''); }
check(eq(by, [0, 1, 2, 3]), 'teammates take turns: 1, 2 (team B), 3, 4', by);
/* the race */
E = B.newGame({ spec: sp4, mode: 'race', np: 2, seed: 'r', at: 0 }); B.setCode(E, 0, '1234'); B.setCode(E, 1, '5678', 0);
check(E.race && B.guess(E, 1, '9012', 100).ok && B.guess(E, 1, '3456', 200).ok, 'a race: no turns, each side at its own pace');
B.guess(E, 0, '5678', 300);
check(E.over && E.winner === 0 && !B.live(E, 1), 'side 1 cracks it in 1 guess; side 2 (2 guesses already) can\'t catch up: the race is over');
E = B.newGame({ spec: sp4, mode: 'race', np: 2, seed: 'r2', at: 0 }); B.setCode(E, 0, '1234'); B.setCode(E, 1, '5678', 0);
B.guess(E, 0, '9012', 100); B.guess(E, 0, '5678', 5000);
check(!E.over && B.live(E, 1), 'a race: side 1 cracks it in 2; side 2 may still do it in 2');
B.guess(E, 1, '9012', 1000); B.guess(E, 1, '1234', 3000);
check(E.over && E.winner === 1 && E.sides[1].ct === 3000 && E.sides[0].ct === 5000, '… and does, quicker: fewest guesses, then time', [E.winner, E.sides.map(function (S) { return [S.cr, S.ct]; })]);
E = B.newGame({ spec: sp4, mode: 'race', np: 3, seed: 'r3', at: 0 }); B.setCode(E, 0, '1234'); B.setCode(E, 1, '5678'); B.setCode(E, 2, '9012', 0);
B.guess(E, 0, '5678', 10);
check(!E.over && B.live(E, 1) && B.live(E, 2), 'a race of three: a crack in one guess, the others still have theirs');
B.guess(E, 1, '3456', 20); B.guess(E, 2, '7890', 30);
check(E.over && E.winner === 0, '… they miss: the one who cracked it wins');
/* solo, watch, daily */
E = B.newGame({ spec: sp4, mode: 'solo', np: 1, seed: 's', at: 0 });
check(E.phase === 'play' && E.locks[0].set && B.valid(sp4, E.locks[0].code).ok, 'practice: the computer\'s code is set at once');
B.guess(E, 0, E.locks[0].code, 900);
check(E.over && E.winner === 0 && E.sides[0].cr === 1, 'practice: cracked in one');
E = B.newGame({ spec: sp4, mode: 'solo', np: 1, seed: 's', max: 1 }); B.guess(E, 0, E.locks[0].code === '0123' ? '4567' : '0123');
check(E.over && E.winner === null && E.end === 'max', 'practice with a limit: not cracked, nobody wins');
E = B.newGame({ spec: sp4, mode: 'solo', np: 1, seed: 's' }); B.giveUp(E, 0);
check(E.over && E.winner === null && E.end === 'giveup', 'practice: giving up');
E = B.newGame({ spec: sp4, mode: 'watch', seed: 'w' });
check(E.np === 2 && E.locks[0].s[0] === 0 && eq(E.sides[0].m, [1]), 'the computer cracks a player\'s code: seat 1 sets it, seat 2 (the computer) guesses');
var d1 = B.daily('2027-01-03', 'digits'), d2 = B.daily('2027-01-03', 'digits'), d3 = B.daily('2027-01-04', 'digits'), dw = B.daily('2027-01-03', 'words', 'ru'), de = B.daily('2027-01-03', 'words', 'en'), dc = B.daily('2027-01-03', 'colors');
check(d1.code === d2.code && d1.code !== d3.code && B.valid(d1.spec, d1.code).ok && B.valid(dw.spec, dw.code).ok && B.wordTier('ru', dw.code) === 1 && B.valid(de.spec, de.code).ok && B.valid(dc.spec, dc.code).ok,
  'the code of the day: the same for everyone on a day, another the next day; a common word', [d1.code, d3.code, dw.code, de.code, dc.code]);
E = B.newGame({ spec: dw.spec, mode: 'daily', np: 3, code: dw.code, seed: 'x' });
check(E.race && E.sides.length === 3 && E.sides.every(function (S) { return S.t === 0; }) && E.locks[0].code === dw.code, 'the code of the day with three phones: a race on the same code');

/* ---------------------------------------------------------------- the computer */
function play(spec, level, games, seed) {
  var sum = 0, worst = 0, legal = true, fresh = true;
  for (var q = 0; q < games; q++) {
    var G0 = B.newGame({ spec: spec, mode: 'solo', np: 1, seed: seed + q }), cands = new B.Cands(B.space(G0.spec)), tried = {}, g = 0;
    while (!G0.over && g < 40) {
      var mv = B.pick(G0, 0, level, { seed: seed + ':' + q + ':' + g, cands: cands });
      if (!B.valid(G0.spec, mv).ok) { legal = false; break; }
      if (tried[mv]) { fresh = false; break; }
      tried[mv] = 1;
      B.guess(G0, 0, mv, 0); g++;
    }
    if (!G0.over) { legal = false; }
    sum += g; worst = Math.max(worst, g);
  }
  return { avg: sum / games, worst: worst, legal: legal, fresh: fresh };
}
var t0 = Date.now(), hard = play(sp4, 'hard', 160, 'h'), tHard = Date.now() - t0, med = play(sp4, 'medium', 160, 'm'), easy = play(sp4, 'easy', 160, 'e');
check(hard.legal && hard.fresh && med.legal && med.fresh && easy.legal && easy.fresh, 'every level: only valid codes, never one it tried, always cracks it');
check(hard.avg <= 5.5 && hard.worst <= 8, 'hard cracks 4 unique digits in %s guesses on average (≤ 5.5), at worst %d'.replace('%s', hard.avg.toFixed(2)).replace('%d', hard.worst), hard);
check(easy.avg > med.avg && med.avg > hard.avg, 'easy %s > medium %s > hard %s guesses on average'.replace('%s', easy.avg.toFixed(2)).replace('%s', med.avg.toFixed(2)).replace('%s', hard.avg.toFixed(2)));
check(tHard < 60000, '160 games of the hard computer: %d ms here'.replace('%d', tHard));
var kinds = [[spR, 'hard'], [spC, 'hard'], [spC, 'easy'], [spW, 'hard'], [spW, 'medium'], [spWu, 'hard'], [spE, 'hard'], [B.spec({ kind: 'colors', len: 6, ncol: 8 }), 'hard'], [B.spec({ kind: 'digits', len: 6 }), 'medium'], [B.spec({ kind: 'digits', len: 3 }), 'easy']];
var res = kinds.map(function (x, q) { var r = play(x[0], x[1], x[0].len === 6 ? 3 : 8, 'k' + q); return [x[0].kind + x[0].len + (x[0].rep ? 'r' : 'u') + ':' + x[1], r.legal && r.fresh, +r.avg.toFixed(1)]; });
check(res.every(function (r) { return r[1]; }), 'legal for repeats, colours (Mastermind: %s), words (Russian, unique letters, English), 6 of 8 colours, 6 and 3 digits'.replace('%s', res[1][2]), res);
check(res[1][2] <= 5.2, 'hard Mastermind (4 of 6): %s guesses on average'.replace('%s', res[1][2]));
/* the slices: a counted clock (each read 0.1 ms) — a slice of 3 ms stops after about 30 reads: the filter reads it every
   512 codes, the choice after every candidate guess scored (≤ 900 codes each) */
var fake = 0, clock = function () { return (fake++) / 10; };
var Ew = B.newGame({ spec: sp4, mode: 'solo', np: 1, seed: 'slice' });
B.guess(Ew, 0, '0123', 0);
var th = B.think(Ew, 0, 'hard', { seed: 1, now: clock }), maxReads = 0, steps = 0;
while (!th.done && steps < 5000) { var f0 = fake; th.step(3); maxReads = Math.max(maxReads, fake - f0); steps++; }
check(th.done && steps > 3 && maxReads <= 34, 'the hard search runs in slices: %d slices, at most %r clock reads (≤ 17 000 codes or ≤ 31 guesses scored) in a slice of 3 ms'.replace('%d', steps).replace('%r', maxReads), [steps, maxReads]);
var th2 = B.think(Ew, 0, 'hard', { seed: 2 }); th2.step(1); th2.force();
check(th2.done && B.valid(sp4, th2.move).ok, 'force(): a valid guess at once (the best so far)');

console.log('\n' + n + ' checks, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
