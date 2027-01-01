// «Ассоциации-синхрон» / Think Alike rules engine: node tests/test_engine.js
// Normalisation (case, ё/е, punctuation, endings, look-alike letters, articles, spaces and hyphens), typo tolerance
// by length, synonyms, grouping and its order, scoring in every mode (sync: top / tie / pairs / full sync / streaks;
// pair: goal and compatibility; chain: the next prompt from the matched word, a break; hint: tries, the narrowed cue,
// points by try, closeness), merges and merge votes, the prompt bank (format, counts, levels, categories, the deck),
// the random generator surviving a JSON round trip, whole random games.
global.window = global;
var S = require('../src/engine.js');
global.Sync = S;
var fs = require('fs'), path = require('path');
var PDIR = path.join(__dirname, '..', 'src', 'prompts');
fs.readdirSync(PDIR).sort().forEach(function (f) { if (/\.js$/.test(f)) { require(path.join(PDIR, f)); } });
var n = 0, bad = 0;
function ok(c, label, extra) { n++; if (c) { console.log('  ok    ' + label); } else { bad++; console.log('  FAIL  ' + label + (extra !== undefined ? ' -- ' + JSON.stringify(extra) : '')); } }
function same(a, b) { return S.key(a) === S.key(b); }
function groups(ans, opts) { var ids = Object.keys(ans); return S.group(ans, ids, opts || { lang: 'ru', typos: true, synonyms: true }).groups.map(function (g) { return g.members.join(''); }); }

// ---------------------------------------------------------------- normalisation
ok(same('Яблоко', 'яблоко') && same('ЯБЛОКО', ' яблоко! ') && same('«Яблоко»', 'яблоко.'), 'case, spaces, quotes and punctuation do not matter');
ok(same('Ёжик', 'ежик') && same('ёлка', 'Елка'), 'ё = е');
ok(same('яблоко', 'яблоки') && same('кошка', 'кошки') && same('собака', 'собаки') && same('мышь', 'мыши') && same('красный', 'красная'), 'simple Russian endings (number, gender)');
ok(same('Москва', 'Москвы') && same('машина', 'машину') && same('конфеты', 'конфет'), 'case endings');
ok(!same('кот', 'кит') && !same('дом', 'дым') && !same('рак', 'рок'), 'short words keep their letters');
ok(same('Нью-Йорк', 'нью йорк') && same('Нью-Йорк', 'Ньюйорк') && same('Санкт-Петербург', 'санкт петербург'), 'hyphens and spaces inside an answer do not matter');
ok(same('кoшка', 'кошка') && same('Мaмa', 'мама'), 'Latin look-alike letters inside a Cyrillic word');
ok(same('край', 'края') && S.key('йогурт') === 'йогурт', 'й stays й');
ok(same('apples', 'Apple') && same('cherries', 'cherry') && same('boxes', 'box') && same('tomatoes', 'tomato') && same('the Beatles', 'Beatles'), 'English plurals, a final e, articles');
ok(same('crème brûlée', 'creme brulee'), 'accents off');
ok(S.clean('  ЯБЛОКО  ') === 'Яблоко' && S.clean('нью-Йорк') === 'Нью-Йорк' && S.clean('"кот"!!') === 'Кот' && S.clean('a\nb') === 'A b', 'the shown form: trimmed, a capital, all-caps lowered');
ok(S.clean(new Array(60).join('a')).length === S.MAXLEN && S.clean(null) === '' && S.key('!!!') === '', 'length cap and empty answers');

// ---------------------------------------------------------------- typos
ok(S.tol(3) === 0 && S.tol(4) === 1 && S.tol(7) === 1 && S.tol(8) === 2, 'tolerance: 0 up to 3 letters, 1 up to 7, then 2');
ok(S.dist('телефон', 'телифон') === 1 && S.dist('кошка', 'кощка') === 1 && S.dist('абвг', 'абгв') === 1, 'edit distance incl. a swap of neighbours');
ok(S.typo(S.key('телефон'), S.key('телифон')) && S.typo(S.key('банан'), S.key('баннан')) && S.typo(S.key('шоколад'), S.key('шоклад')), 'one typo in a word of 4+ letters');
ok(S.typo(S.key('холодильник'), S.key('халадильник')) && !S.typo(S.key('холодильник'), S.key('халадилник')), 'two typos only in a long word, not three');
ok(!S.typo(S.key('мост'), S.key('пост')) && !S.typo(S.key('кот'), S.key('кит')), 'no typo tolerance for a different first letter or a 3-letter word');
ok(!S.typo('10', '100') && !S.typo('1999', '1998'), 'numbers are never "typos"');
ok(groups({ a: 'Телефон', b: 'телифон', c: 'Тефлон' }).join() === 'ab,c', 'typos group, different words do not');
ok(groups({ a: 'Телефон', b: 'телифон' }, { lang: 'ru', typos: false }).length === 2, 'with typo tolerance off a typo is another answer');

// ---------------------------------------------------------------- synonyms
ok(groups({ a: 'помидор', b: 'Томат', c: 'помидоры' }).join() === 'abc', 'synonyms: томат = помидор (with endings)');
ok(groups({ a: 'помидор', b: 'Томат' }, { lang: 'ru', typos: true, synonyms: false }).length === 2, 'synonyms off');
ok(groups({ a: 'Дед Мороз', b: 'санта-клаус', c: 'Санта' }).join() === 'abc', 'phrases in the synonyms list');
ok(groups({ a: 'mum', b: 'Mom', c: 'mother' }, { lang: 'en', typos: true, synonyms: true }).join() === 'abc', 'English synonyms');
ok(groups({ a: '3', b: 'три' }).join() === 'ab', 'a number and its word');

// ---------------------------------------------------------------- grouping
var R = S.group({ a: 'Яблоко', b: 'груша', c: 'яблоки', d: 'Груша', e: 'слива', f: '' }, ['a', 'b', 'c', 'd', 'e', 'f'], { lang: 'ru', typos: true, synonyms: true });
ok(R.groups.length === 3 && R.groups[0].members.join() === 'a,c' && R.groups[1].members.join() === 'b,d' && R.groups[2].members.join() === 'e', 'groups by size, then by the earliest seat', R.groups);
ok(R.none.join() === 'f', 'an empty answer is "no answer"');
ok(R.groups[0].word === 'Яблоко' && R.groups[0].words.join('|') === 'Яблоко|Яблоки', 'the group word is its most common form, all forms are kept');
var R2 = S.group({ a: 'шоколад', b: 'Шоколад', c: 'шоклад' }, ['c', 'a', 'b'], { lang: 'ru', typos: true });
ok(R2.groups[0].word === 'Шоколад' && R2.groups[0].typo && R2.groups[0].size === 3, 'the most common form wins over the first one; a typo is marked');
ok(S.groupOf(R, 'd').id === R.groups[1].id && S.groupOf(R, 'f') === null, 'groupOf');
var L = S.lookAlike(S.group({ a: 'кошка', b: 'кошечка', c: 'собака' }, ['a', 'b', 'c'], { lang: 'ru', typos: true }));
ok(L.length === 1, 'look-alike words that were not merged are offered for a vote', L);

// ---------------------------------------------------------------- merges
var M = S.group({ a: 'помидор', b: 'паслён', c: 'огурец' }, ['a', 'b', 'c'], { lang: 'ru', merges: [[S.key('паслён'), S.key('помидор')]] });
ok(M.groups.length === 2 && M.groups[0].members.join() === 'a,b', 'a merge joins two groups', M.groups);
ok(S.group({ a: 'x1', b: 'y2' }, ['a', 'b'], { merges: [['zz', 'qq']] }).groups.length === 2, 'a merge of words nobody said changes nothing');
var mv = { by: 'a', voters: ['b', 'c', 'd'], yes: {}, no: {} };
ok(S.mergeNeed(1) === 1 && S.mergeNeed(2) === 1 && S.mergeNeed(3) === 2 && S.mergeNeed(4) === 2 && S.mergeNeed(7) === 4, 'merge votes: half of the other players, rounded up');
mv.yes.b = true;
ok(!S.mergeState(mv).pass && !S.mergeState(mv).fail, '1 of 3 yes: still open');
mv.no.c = true;
ok(!S.mergeState(mv).pass && !S.mergeState(mv).fail, '1 yes 1 no of 3: still open');
mv.no.d = true;
ok(S.mergeState(mv).fail, '2 no of 3: fails');
mv = { by: 'a', voters: ['b', 'c', 'd'], yes: { b: true, d: true }, no: {} };
ok(S.mergeState(mv).pass, '2 yes of 3: passes');
ok(S.mergeState({ by: 'a', voters: ['b'], yes: {}, no: { b: true } }).fail && S.mergeState({ by: 'a', voters: ['b'], yes: { b: true }, no: {} }).pass, 'two players: the other one decides');

// ---------------------------------------------------------------- sync mode
function play(E, ans, merges) { S.nextRound(E); var r = S.judge(E, ans, merges); S.apply(E, r); return r; }
var E = S.newGame(['a', 'b', 'c', 'd', 'e'], { mode: 'sync', rounds: 5, lang: 'ru' }, 'sync');
ok(E.opts.mode === 'sync' && E.total === 5 && E.deck.length > 300, 'a sync game of 5 rounds over the whole deck', E.deck.length);
var r = play(E, { a: 'яблоко', b: 'Яблоки', c: 'яблоко', d: 'груша', e: 'груши' });
ok(r.top === r.groups[0].id && r.pts.a === 3 && r.pts.c === 3 && r.pts.d === 1 && r.pts.e === 1, 'the top group 3 points each, another pair 1 each', r.pts);
r = play(E, { a: 'кот', b: 'кот', c: 'пёс', d: 'пес', e: 'рыба' });
ok(r.top === null && r.tie.length === 2 && r.pts.a === 2 && r.pts.d === 2 && r.pts.e === 0, 'a tie for the top: 2 points each', r.pts);
ok(E.streak.a === 2 && E.streak.e === 0, 'streaks count scoring rounds in a row');
r = play(E, { a: 'Дом', b: 'дом', c: 'дом', d: 'дом', e: 'дом' });
ok(r.full && r.pts.a === 3 + 2 + 1 && r.pts.e === 5 && r.bonus.a === 1 && !r.bonus.e, 'full sync: +2 each; a third scoring round in a row: +1', r.pts);
ok(E.best.a === 3 && E.scores.a === 3 + 2 + 6, 'scores and best streaks add up', E.scores);
r = play(E, { a: 'а1', b: 'б2', c: 'в3', d: '', e: 'г4' });
ok(r.kind === 'miss' && r.none.join() === 'd' && E.streak.a === 0, 'nobody matches: no points, streaks reset');
ok(!E.over, 'not over after 4 of 5');
play(E, { a: 'x', b: 'x' });
ok(E.over && E.result === 'done' && E.round === 5, 'over after the last round');
var st = S.standings(E);
ok(st[0].p === 'a' && st[0].place === 1 && st.every(function (x, i) { return !i || x.score <= st[i - 1].score; }), 'standings best first', st);
ok(S.winners(E).indexOf('a') >= 0, 'the winner');

// ---------------------------------------------------------------- pair mode
E = S.newGame(['a', 'b'], { mode: 'pair', goal: 0, lang: 'ru' }, 'pair');
ok(E.total === 6 && S.GOALS[0][0] === 3, 'pair: 3 matches in 6 rounds');
r = play(E, { a: 'Кошка', b: 'кошки' });
ok(r.kind === 'match' && E.matches === 1 && S.compat(E) === 100, 'a match, compatibility 100%');
r = play(E, { a: 'кошка', b: 'собака' });
ok(r.kind === 'miss' && E.matches === 1 && S.compat(E) === 50, 'a miss, compatibility 50%');
play(E, { a: 'a1', b: 'b1' }); play(E, { a: 'a2', b: 'b2' });
ok(!E.over, '1 of 4: 2 more needed in 2 rounds, still possible');
play(E, { a: 'a3', b: 'b3' });
ok(E.over && E.result === 'lost', 'the goal can no longer be reached: lost', E);
E = S.newGame(['a', 'b'], { mode: 'pair', goal: 0, lang: 'en' }, 'pair2');
['x', 'y', 'z'].forEach(function (w) { play(E, { a: w + 'ee', b: w + 'ee' }); });
ok(E.over && E.result === 'won' && E.matches === 3 && E.played === 3, '3 matches in a row: won early');
S.remove(E, 'b');
E = S.newGame(['a', 'b'], { mode: 'pair', lang: 'ru' }, 'pair3');
S.remove(E, 'b');
ok(E.over && E.result === 'left', 'pair: a player leaves -> the game ends');

// ---------------------------------------------------------------- chain mode
E = S.newGame(['a', 'b', 'c'], { mode: 'chain', rounds: 8, lang: 'ru' }, 'chain');
var p1 = S.nextRound(E);
ok(p1.kind === 'base', 'chain: the first prompt from the deck');
S.apply(E, S.judge(E, { a: 'Снег', b: 'снега', c: 'дождь' }));
var p2 = S.nextRound(E);
ok(p2.kind === 'chain' && p2.t.indexOf('Снег') >= 0 && E.chain.join() === 'Снег', 'the next prompt is built from the matched word', p2);
S.apply(E, S.judge(E, { a: 'зима', b: 'Зима', c: 'зима' }));
var p3 = S.nextRound(E);
ok(p3.t.indexOf('Зима') >= 0 && E.chain.length === 2 && E.chainBest === 2, 'the chain grows', p3);
ok(p2.pair !== p3.pair, 'the chain prompts take turns: «first association» and «… and …»', [p2.t, p3.t]);
S.apply(E, S.judge(E, { a: 'x', b: 'y', c: 'z' }));
var p4 = S.nextRound(E);
ok(p4.kind === 'base' && E.chain.length === 0 && E.chainBest === 2, 'no match breaks the chain, the next prompt comes from the deck');
E = S.newGame(['a', 'b'], { mode: 'chain', lang: 'en' }, 'chain2');
S.nextRound(E); S.apply(E, S.judge(E, { a: 'Snow', b: 'snow' }));
ok(/Snow/.test(S.nextRound(E).t), 'chain prompts in English');

// ---------------------------------------------------------------- hint mode
E = S.newGame(['a', 'b'], { mode: 'hint', rounds: 5, lang: 'ru' }, 'hint');
var h1 = S.nextRound(E);
ok(E.try === 1 && h1.kind === 'base', 'hint: try 1 from the deck');
r = S.judge(E, { a: 'яблоко', b: 'груша' });
ok(r.kind === 'miss' && r.close && r.close.best >= 0 && r.close.best < 100, 'a miss shows how close the answers were', r.close);
S.apply(E, r);
ok(E.played === 0 && E.round === 1, 'a missed try does not end the round');
var h2 = S.nextRound(E);
ok(E.try === 2 && E.round === 1 && h2.kind === 'hint' && /между/.test(h2.t) && h2.t.indexOf('Яблоко') >= 0 && h2.t.indexOf('Груша') >= 0, 'try 2: a word between the two answers', h2);
r = S.judge(E, { a: 'Фрукт', b: 'фрукты' });
ok(r.kind === 'match' && r.pts.a === 3 && r.pts.b === 3, 'a match on try 2: 3 points (4/3/2/1)', r.pts);
S.apply(E, r);
ok(E.played === 1 && E.matches === 1 && E.streak.a === 1, 'the round is over');
var h3 = S.nextRound(E);
ok(E.round === 2 && E.try === 1 && h3.kind === 'base', 'the next round starts from the deck');
for (var t = 1; t <= S.TRIES; t++) { S.apply(E, S.judge(E, { a: 'a' + t + 'qq', b: 'b' + t + 'zz' })); if (t < S.TRIES) { S.nextRound(E); } }
ok(E.played === 2 && E.round === 2 && E.streak.a === 0, 'after ' + S.TRIES + ' misses the round ends with nothing');
ok(S.nextRound(E).kind === 'base' && E.round === 3, '... and the next round starts');
E = S.newGame(['a', 'b', 'c', 'd', 'e'], { mode: 'hint', lang: 'en' }, 'hint5');
S.nextRound(E);
r = S.judge(E, { a: 'sun', b: 'sun', c: 'moon', d: 'star', e: 'sky' });
ok(r.kind === 'miss', 'hint with 5 players: a pair is not enough (3 needed)');
r = S.judge(E, { a: 'sun', b: 'sun', c: 'Sun', d: 'star', e: 'sky' });
ok(r.kind === 'match' && r.pts.c === 4 && r.pts.d === 0, '3 of 5 on try 1: 4 points to them');
S.nextRound(S.apply(E, S.judge(E, { a: '', b: '', c: '', d: '', e: '' })) && E);
ok(E.prompt.kind === 'hint' && E.prompt.t === E.prompt.base, 'nobody answered: the same prompt again');
ok(S.heat(100) === 'same' && S.heat(70) === 'hot' && S.heat(40) === 'warm' && S.heat(10) === 'cold', 'heat words');
ok(S.closeness('кошка', 'кошечка') > S.closeness('кошка', 'трактор'), 'closeness by letters');

// ---------------------------------------------------------------- the prompt bank
['ru', 'en'].forEach(function (l) {
  var total = S.count(l);
  ok(total >= 300, l + ': at least 300 prompts (' + total + ')');
  ok(S.CATS[l].length >= 12 && S.CATS[l].indexOf('newyear') >= 0 && S.BANK[l].newyear.set === 'ny', l + ': 12+ categories and the New Year set', S.CATS[l]);
  var seen = {}, dups = [], empty = [];
  S.CATS[l].forEach(function (c) {
    var b = S.BANK[l][c];
    if (b.list.length < 20) { empty.push(c); }
    b.list.forEach(function (p) { var k = p.t.toLowerCase(); if (seen[k]) { dups.push(p.t); } seen[k] = 1; });
  });
  ok(!empty.length, l + ': every category has 20+ prompts', empty);
  ok(!dups.length, l + ': no prompt twice', dups);
  ok(S.count(l, null, 1) >= 40 && S.count(l, null, 3) >= 150, l + ': easy and hard levels both have enough');
  ok(S.BANK[l].pairs.list.every(function (p) { return p.pair; }), l + ': pair prompts end with …');
});
ok(S.addPrompts('ru', 'tmp', 'Тест', ['1 Раз', '3 Два...', 'мусор', '4 нет']) === 2 && S.BANK.ru.tmp.list[1].pair && S.BANK.ru.tmp.list[1].t === 'Два…', 'the line format: D text, ... becomes …, bad lines skipped');
delete S.BANK.ru.tmp; S.CATS.ru.pop();
E = S.newGame(['a', 'b'], { cats: ['pairs'], level: 0, lang: 'ru' }, 'cats');
ok(E.deck.length === S.BANK.ru.pairs.list.length && E.deck.every(function (d) { return d[0] === 'pairs'; }), 'the deck takes only the chosen categories');
E = S.newGame(['a', 'b'], { cats: ['pairs'], level: 1, lang: 'ru' }, 'cats');
ok(E.deck.every(function (d) { return S.BANK.ru.pairs.list[d[1]].d === 1; }), 'and only the chosen level');
E = S.newGame(['a', 'b'], { cats: ['nope'], level: 3, lang: 'ru' }, 'cats');
ok(E.deck.length === S.count('ru'), 'a choice that leaves nothing falls back to everything');
var seenP = {};
E = S.newGame(['a', 'b'], { rounds: 15, lang: 'en' }, 'nodup');
for (var i = 0; i < 40; i++) { seenP[S.nextRound(E).t] = 1; }
ok(Object.keys(seenP).length === 40, 'no prompt repeats within a deck');

// ---------------------------------------------------------------- restart
E = S.newGame(['a', 'b', 'c'], { rounds: 10, lang: 'ru' }, 'restart');
S.nextRound(E);
var J = JSON.parse(JSON.stringify(E));
ok(S.nextRound(E).t === S.nextRound(J).t && S.nextRound(E).t === S.nextRound(J).t, 'the game survives a JSON round trip (a TV restart gets the same next prompts)');
ok(S.newGame(['a', 'b'], { mode: 'nope', rounds: 7, goal: 9, level: 8 }).opts.mode === 'sync' && S.newGame(['a', 'b'], { rounds: 7 }).total === 8, 'bad options fall back to the defaults');

// ---------------------------------------------------------------- random games
var words = ['кот', 'кошка', 'дом', 'дым', 'снег', 'снега', 'зима', 'лето', 'яблоко', 'яблоки', ''];
var fails = 0;
['sync', 'pair', 'chain', 'hint'].forEach(function (mode) {
  for (var g = 0; g < 40; g++) {
    var ids = mode === 'pair' ? ['p', 'q'] : ['p', 'q', 'r', 's', 't', 'u'].slice(0, 2 + g % 5);
    var G = S.newGame(ids, { mode: mode, rounds: S.ROUNDS[g % 5], goal: g % 3, lang: 'ru' }, 'rand' + g), steps = 0;
    while (!G.over && steps < 200) {
      S.nextRound(G);
      var ans = {};
      ids.forEach(function (p, k) { ans[p] = words[(g * 7 + k * 3 + steps * 5) % words.length]; });
      var rr = S.judge(G, ans);
      S.apply(G, rr);
      steps++;
      var sum = 0; ids.forEach(function (p) { sum += G.scores[p]; if (G.scores[p] < 0 || isNaN(G.scores[p])) { fails++; } });
    }
    if (!G.over || steps > S.TRIES * 15 + 1) { fails++; }
    if (mode === 'hint' && G.played > G.total) { fails++; }
  }
});
ok(fails === 0, '160 random games end, in range, scores never negative', fails);

console.log('\n' + n + ' checks, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
