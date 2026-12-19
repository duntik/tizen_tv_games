/* Rules of «Шляпа» (src/engine.js) and the word data (src/words.js), in Node:  node tests/test_engine.js */
var path = require('path'), fs = require('fs'), vm = require('vm');
var Hat = require(path.join(__dirname, '..', 'src', 'engine.js'));
var ctx = {}; vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'words.js'), 'utf8') + ';this.HAT_WORDS = HAT_WORDS;', ctx);
var DATA = ctx.HAT_WORDS, SETS = DATA.sets;
var n = 0;
function check(c, name) { if (!c) { throw new Error('FAIL: ' + name); } n++; console.log('  ok  ' + name); }
function cfg(o) {
  var c = { variant: 'hat', teams: [{ name: 'А', color: 'blue' }, { name: 'Б', color: 'orange' }], turnSec: 30, hatSize: 20, laps: 2, target: 10, setId: 'easy', skipPenalty: 0, errPenalty: 1 };
  for (var k in o) { c[k] = o[k]; }
  return c;
}
function turn(st, results) {   /* play one turn: results is a list of 'ok'|'skip'|'err'|'late' */
  var t = Hat.beginTurn(st, null), shown = [];
  for (var i = 0; i < results.length; i++) {
    var w = Hat.draw(st, t, 1000 * i);
    if (!w) { break; }
    shown.push(w);
    Hat.mark(t, results[i], 1000 * i + 500);
  }
  var tally = Hat.commit(st, t);
  return { shown: shown, tally: tally };
}
function rep(x, k) { var a = []; while (k--) { a.push(x); } return a; }

console.log('data');
check(DATA.version === 1 && SETS.length === 10, 'version 1, 10 sets');
var ids = SETS.map(function (s) { return s.id; }).join(',');
check(ids === 'easy,medium,hard,kino,food,animals,jobs,travel,kids,newyear', 'set ids: ' + ids);
var levels = {}, total = {};
SETS.forEach(function (s) {
  var seen = {};
  s.words.forEach(function (w) {
    var key = s.kind === 'season' ? w.toLowerCase().replace(/ё/g, 'е') : w;
    if (seen[key]) { throw new Error('duplicate in ' + s.id + ': ' + w); }
    seen[key] = 1; total[w] = 1;
    /* the seasonal set keeps capitals (Дед Мороз, «Ирония судьбы») and may have a comma or «!» */
    var re = s.kind === 'season' ? /^[А-ЯЁа-яё]+(-[А-ЯЁа-яё]+)?,?( [А-ЯЁа-яё]+(-[А-ЯЁа-яё]+)?,?){0,3}!?$/ : /^[а-яё]+([ -][а-яё]+)*$/;
    if (!re.test(w) || w.length > 30) { throw new Error('bad word in ' + s.id + ': ' + w); }
    if (s.kind === 'level') { if (levels[w]) { throw new Error(w + ' is in two levels'); } levels[w] = s.id; }
  });
  check(s.words.length >= (s.kind === 'level' ? 350 : (s.kind === 'season' ? 250 : 90)), s.id + ': ' + s.words.length + ' words, no duplicates, ' + (s.kind === 'season' ? 'Cyrillic phrases' : 'lower-case Cyrillic'));
});
check(Object.keys(total).length >= 1700, Object.keys(total).length + ' distinct words in total');

console.log('hat: three rounds with the same words');
var st = Hat.newGame(cfg({}), SETS, [], 42);
check(st.hat.length === 20 && st.all.length === 20 && st.round === 0 && st.intro === true, 'hat of 20, round 1, intro pending');
var a = turn(st, ['ok', 'ok', 'skip', 'err', 'late']);
check(a.tally.delta === 1 && st.scores[0] === 1 && st.hat.length === 17, 'ok+ok+skip+err(-1)+late = +1; two guessed and the error leave the hat');
check(st.hat.indexOf(a.shown[2]) >= 0 && st.hat.indexOf(a.shown[4]) >= 0 && st.hat.indexOf(a.shown[3]) < 0, 'skipped and late words stay in the hat; the error is out for this round');
check(st.teamIdx === 1 && st.turnNo === 1 && !st.intro, 'next team');
var b = turn(st, rep('ok', 40));
check(b.shown.length === 17 && st.round === 1 && st.intro === true && st.hat.length === 20, 'hat emptied -> round 2 with all 20 words, intro again');
check(st.hat.slice().sort().join() === st.all.slice().sort().join(), 'round 2 uses exactly the same words (the error word is back)');
check(st.roundScores[0][0] === 1 && st.roundScores[0][1] === 17, 'per-round scores kept');
var c = turn(st, rep('skip', 30));
check(c.shown.length === 20 && st.hat.length === 20 && st.round === 1, 'a turn never shows a word twice: 20 skips = 20 different words, then nothing left to draw');
turn(st, rep('ok', 30));
check(st.round === 2 && !st.over, 'round 3');
turn(st, rep('ok', 30));
check(st.over === true && st.round === 2, 'after round 3 the game is over');
check(st.scores[0] === 1 + 20 && st.scores[1] === 17 + 20, 'final scores ' + st.scores);
check(Hat.winners(st).length === 1 && Hat.winners(st)[0].team === 1, 'winner');
var sum = Hat.summary(st);
check(sum.guessed === 59 && sum.bestTurn.ok === 20 && sum.turns === 5, 'summary: guessed ' + sum.guessed + ', best turn ' + sum.bestTurn.ok);

console.log('penalties');
st = Hat.newGame(cfg({ skipPenalty: 1, errPenalty: 0 }), SETS, [], 7);
check(turn(st, ['ok', 'skip', 'skip', 'err']).tally.delta === -1 && st.scores[0] === -1, 'skip -1, error 0: 1 - 2 = -1 (scores may go below zero)');

console.log('crocodile: fixed number of laps');
st = Hat.newGame(cfg({ variant: 'croc', laps: 2, setId: 'animals' }), SETS, [], 5);
check(st.pool.length > 1200, 'the pool continues with the level sets after the theme (' + st.pool.length + ')');
var animals = Hat.findSet(SETS, 'animals').words;
check(st.pool.slice(0, animals.length).every(function (w) { return animals.indexOf(w) >= 0; }), 'theme words come first');
var seenAll = [];
for (var i = 0; i < 4; i++) { check(!st.over, 'turn ' + (i + 1) + ' of 4'); seenAll = seenAll.concat(turn(st, ['ok', 'skip', 'late']).shown); }
check(st.over, '2 laps x 2 teams = 4 turns');
var uniq = {}; seenAll.forEach(function (w) { uniq[w] = (uniq[w] || 0) + 1; });
var lateAgain = Object.keys(uniq).filter(function (w) { return uniq[w] > 1; }).length;
check(Object.keys(uniq).length + lateAgain === seenAll.length && lateAgain <= 4, 'guessed and skipped words never come back; only a "late" word may');
check(Hat.winners(st).length === 2, 'equal scores -> two winners (draw)');

console.log('alias: play to a target, everybody gets the same number of turns');
st = Hat.newGame(cfg({ variant: 'alias', target: 5 }), SETS, [], 9);
turn(st, rep('ok', 6));
check(!st.over, 'team 1 passed the target, but team 2 still has its turn');
turn(st, rep('ok', 6));
check(!st.over && st.overtime === true, 'both at 6 after the lap: draw -> one more lap');
turn(st, rep('ok', 2)); turn(st, rep('ok', 1));
check(st.over && Hat.winners(st)[0].team === 0, 'after the extra lap the leader wins');

console.log('recent words and determinism');
var recent = Hat.findSet(SETS, 'animals').words.slice(0, 100);
st = Hat.newGame(cfg({ setId: 'animals', hatSize: 20 }), SETS, recent, 3);
check(st.all.every(function (w) { return recent.indexOf(w) < 0; }), 'recently seen words are avoided while the set has enough fresh ones');
st = Hat.newGame(cfg({ setId: 'animals', hatSize: 60 }), SETS, recent, 3);
var fresh = animals.length - 100;
check(st.all.slice(0, fresh).every(function (w) { return recent.indexOf(w) < 0; }) && st.all.length === 60, 'when fresh words run out, older ones fill the hat');
var d1 = Hat.newGame(cfg({ setId: 'daily' }), SETS, recent, 'hat-day-10'), d2 = Hat.newGame(cfg({ setId: 'daily' }), SETS, [], 'hat-day-10');
check(d1.all.join() === d2.all.join() && d1.hat.join() === d2.hat.join(), 'daily: same seed -> same hat in the same order, whatever was seen recently');
check(Hat.newGame(cfg({ setId: 'daily' }), SETS, [], 'hat-day-11').all.join() !== d1.all.join(), 'another day -> another hat');
var j = JSON.parse(JSON.stringify(d1));
turn(d1, ['ok', 'skip']); turn(j, ['ok', 'skip']);
check(JSON.stringify(d1) === JSON.stringify(j), 'state survives JSON (save/resume) and continues identically');
check(Hat.plural(1, 'слово', 'слова', 'слов') === 'слово' && Hat.plural(3, 'слово', 'слова', 'слов') === 'слова' && Hat.plural(11, 'слово', 'слова', 'слов') === 'слов' && Hat.plural(21, 'слово', 'слова', 'слов') === 'слово', 'Russian plurals');

console.log('New Year season');
function day(y, m, d) { return new Date(y, m - 1, d, 12); }
check(Hat.inSeason(day(2026, 12, 1)) && Hat.inSeason(day(2026, 12, 31)) && Hat.inSeason(day(2027, 1, 1)) && Hat.inSeason(day(2027, 1, 15)), 'season: 1 Dec .. 15 Jan inclusive');
check(!Hat.inSeason(day(2026, 11, 30)) && !Hat.inSeason(day(2027, 1, 16)) && !Hat.inSeason(day(2026, 7, 1)), 'not in season: 30 Nov, 16 Jan, July');
var fn = Hat.festiveNames();
check(fn.length === 20 && fn.slice(0, 12).join() === Hat.NEWYEAR.names.join() && fn.indexOf('Коты') === 12, 'festive name list: 12 festive names first, then ordinary ones, 20 in all');
check(fn.filter(function (x, i) { return fn.indexOf(x) === i; }).length === 20, 'festive name list has no duplicates');
var nyw = Hat.findSet(SETS, 'newyear').words;
st = Hat.newGame(cfg({ setId: 'newyear', hatSize: 40 }), SETS, [], 7);
check(st.all.length === 40 && st.all.every(function (w) { return nyw.indexOf(w) >= 0; }), 'a hat from the New Year set holds only New Year words');
st = Hat.newGame(cfg({ variant: 'alias', setId: 'newyear' }), SETS, [], 7);
check(st.pool.slice(0, nyw.length).every(function (w) { return nyw.indexOf(w) >= 0; }) && st.pool.length > nyw.length, 'alias: the New Year words come first, level words only after them');
console.log('\n' + n + ' checks passed');
