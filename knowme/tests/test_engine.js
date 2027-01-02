// «Насколько ты меня знаешь» / How Well Do You Know Me rules engine: node tests/test_engine.js
// Normalisation (case, ё/е, punctuation, endings, little words, look-alike letters, accents), typo tolerance, synonyms
// (words and phrases), matching (exact / near / none), the question bank (the line format, ids, counts per language,
// depths, the grown-ups switch, the couples' set, the scale questions), the deck and the no-repeat memory, scoring in
// every mode (crowd: 2 a right guess, accepted near answers, a void round; pair: 1 a guess, the same taste,
// compatibility %, verdicts; who: authors on shuffled cards; scale: 3/2/1 by closeness), the hero's rotation, players
// leaving and joining, the awards, nothing but numbers in E (no answers), the random generator surviving a JSON round
// trip, whole random games.
global.window = global;
var K = require('../src/engine.js');
global.Knowme = K;
var fs = require('fs'), path = require('path');
var QDIR = path.join(__dirname, '..', 'src', 'questions');
fs.readdirSync(QDIR).sort().forEach(function (f) { if (/\.js$/.test(f)) { require(path.join(QDIR, f)); } });
var n = 0, bad = 0;
function ok(c, label, extra) { n++; if (c) { console.log('  ok    ' + label); } else { bad++; console.log('  FAIL  ' + label + (extra !== undefined ? ' -- ' + JSON.stringify(extra) : '')); } }
function m(a, b, lang, typos) { return K.match(a, b, { lang: lang || 'ru', typos: typos !== false }); }
function all(list, want, lang) { return list.every(function (p) { return m(p[0], p[1], lang) === want; }); }
function bad1(list, want, lang) { return list.filter(function (p) { return m(p[0], p[1], lang) !== want; }); }

// ---------------------------------------------------------------- normalisation
ok(K.key('Пицца') === K.key('пицца!') && K.key('«Пицца»') === K.key(' ПИЦЦА '), 'case, spaces, quotes and punctuation do not matter');
ok(K.key('Ёлка') === K.key('елка'), 'ё = е');
ok(K.key('собака') === K.key('собаки') && K.key('пауки') === K.key('пауков') && K.key('шоколадное') === K.key('шоколадный'), 'Russian endings (number, case, gender)');
ok(K.key('На море') === K.key('море') && K.key('the sea') === K.key('Sea') && K.key('в горы') === K.key('горы'), 'little words left out («на», «the»)');
ok(K.key('и') !== '' && K.key('the') !== '', 'an answer of little words only still counts');
ok(K.key('кoшка') === K.key('кошка'), 'Latin look-alike letters inside a Cyrillic word');
ok(K.key('crème brûlée') === K.key('creme brulee'), 'accents off');
ok(K.key('Нью-Йорк') === K.key('нью йорк'), 'hyphens and spaces');
ok(K.clean('  ПИЦЦА  ') === 'Пицца' && K.clean('"кот"!!') === 'Кот' && K.clean('a\nb') === 'A b' && K.clean(null) === '', 'the shown form: trimmed, a capital, all-caps lowered');
ok(K.clean(new Array(90).join('a')).length === K.MAXLEN, 'length cap');

// ---------------------------------------------------------------- matching
ok(all([['Пицца', 'пиццу'], ['Собака', 'собаки'], ['На море', 'море'], ['Пауков', 'пауки'], ['Шоколадное', 'шоколадный']], 'exact'), 'exact: endings, little words', bad1([['Пицца', 'пиццу'], ['Собака', 'собаки'], ['На море', 'море']], 'exact'));
ok(all([['Телефон', 'Телифон'], ['Москва', 'Мосвка'], ['Холодильник', 'халадильник']], 'exact'), 'exact: a typo (two in a long word, a swap of neighbours)');
ok(m('Телефон', 'Телифон', 'ru', false) !== 'exact', 'with typos off a typo is not exact');
ok(all([['кот', 'кошка'], ['Кино', 'фильм'], ['5', 'пять'], ['Дед Мороз', 'Санта'], ['мама', 'мамочка']], 'exact'), 'exact: synonyms, words and phrases, digits and number words');
ok(all([['Mum', 'mom'], ['cat', 'kitty'], ['Father Christmas', 'Santa'], ['grey', 'gray'], ['film', 'movie'], ['3', 'three']], 'exact', 'en'), 'exact in English: synonyms and spellings');
ok(all([['суши и пицца', 'пицца, суши'], ['pizza and sushi', 'sushi, pizza']], 'exact'), 'exact: the same words in another order');
ok(all([['Pizza', 'pizzas'], ['Spiders', 'spider'], ['the dark', 'Dark'], ['chocolate', 'chocolat']], 'exact', 'en'), 'exact in English: plurals, articles, a typo');
ok(all([['Пицца с ананасами', 'пицца'], ['поехать в горы', 'горы'], ['Сплю до обеда', 'сплю']], 'near'), 'near: the shorter answer is inside the longer', bad1([['Пицца с ананасами', 'пицца'], ['поехать в горы', 'горы'], ['Сплю до обеда', 'сплю']], 'near'));
ok(all([['Pepperoni pizza', 'pizza'], ['a long walk', 'walk in the park']], 'near', 'en'), 'near in English');
ok(all([['Борщ', 'Пельмени'], ['Кошки', 'Собаки'], ['зима', 'лето'], ['кот', 'кит']], 'none'), 'different answers: none (also short look-alikes)');
ok(all([['dog', 'cat'], ['blue', 'red'], ['10', '100']], 'none', 'en'), 'different in English, different numbers');
ok(m('', 'пицца') === 'none' && m('!!!', '???') === 'none', 'an empty answer never matches');
ok(K.synonymCount('ru') > 80 && K.synonymCount('en') > 60, 'synonym lists loaded', [K.synonymCount('ru'), K.synonymCount('en')]);

// ---------------------------------------------------------------- the bank
var p1 = K.parse('2~ Насколько ты любишь ужастики? | совсем нет; обожаю'), p2 = K.parse('1 Кошки или собаки? | Кошки; Собаки; Оба'), p3 = K.parse('3+ Что тебе труднее всего сказать?');
ok(p1.d === 2 && p1.scale && p1.scale.lo === 'совсем нет' && p1.scale.hi === 'обожаю' && !p1.opts, 'format: «~» is a scale question with its two ends');
ok(p2.d === 1 && p2.opts.length === 3 && p2.opts[2] === 'Оба' && !p2.scale && !p2.adult, 'format: options after « | », separated by «;»');
ok(p3.d === 3 && p3.adult && !p3.opts, 'format: «+» is a grown-ups question');
ok(K.parse('x Вопрос') === null && K.parse('') === null && K.parse('4 Вопрос') === null, 'format: a line without a depth 1–3 is skipped');
['ru', 'en'].forEach(function (l) {
  var tot = K.total(l), fam = K.count(l, { kind: 'text', pair: true }) + K.count(l, { kind: 'scale', pair: true });
  ok(tot >= 400, l + ': 400+ questions (' + tot + ')');
  ok(fam >= 400, l + ': 400+ family-friendly questions without the grown-ups switch (' + fam + ')');
  ok(K.CATS[l].length === 12, l + ': 12 categories', K.CATS[l]);
  ok(K.count(l, { kind: 'scale', pair: true }) >= 60, l + ': scale questions for the «Шкала» mode', K.count(l, { kind: 'scale', pair: true }));
  ok(K.count(l, { kind: 'text', adult: true, pair: true }) > K.count(l, { kind: 'text', pair: true }), l + ': the grown-ups switch adds questions');
  var bad0 = [];
  K.CATS[l].forEach(function (c) { K.BANK[l][c].list.forEach(function (q) { if (!/[?…]$/.test(q.t) || q.t.length > 110 || (q.opts && q.opts.length > 6)) { bad0.push(q.t); } }); });
  ok(!bad0.length, l + ': every question ends with «?», fits the postcard, at most 6 options', bad0.slice(0, 3));
  var ids = {}, dup = 0;
  K.CATS[l].forEach(function (c) { K.BANK[l][c].list.forEach(function (q) { if (ids[q.id]) { dup++; } ids[q.id] = 1; }); });
  ok(!dup, l + ': question ids are unique');
});
ok(K.CATS.ru.join() === K.CATS.en.join(), 'the same categories in both languages');
ok(K.BANK.ru.couple.set === 'couple' && K.BANK.ru.newyear.set === 'ny', 'the couples\' set and the New Year set');
ok(K.catsOf('ru', null, false).indexOf('couple') < 0 && K.catsOf('ru', null, true).indexOf('couple') >= 0, 'no categories chosen: «Для пары» only in the pair mode');
ok(K.count('ru', { depth: 1, kind: 'text' }) < K.count('ru', { depth: 0, kind: 'text' }) && K.count('ru', { depth: 3, kind: 'text' }) > 0, 'depths filter');
var q0 = K.BANK.ru.friends.list[0];
ok(q0.id === 'friends-' + K.hash(q0.t.toLowerCase()).toString(36) && K.get('ru', q0.id) === q0, 'a question\'s id: its category and a hash of its text');

// ---------------------------------------------------------------- deck and no-repeat
var E = K.newGame(['a', 'b', 'c'], { mode: 'crowd', lang: 'ru', cats: ['food'] }, 'seed');
var pool = K.pool('ru', { cats: ['food'], kind: 'text' });
ok(E.deck.length === pool.length && !E.reset && E.total === 3, 'the deck: every fitting question, one lap = one round per player');
var seen = pool.slice(0, pool.length - 5);
var E2 = K.newGame(['a', 'b', 'c'], { mode: 'crowd', lang: 'ru', cats: ['food'], seen: seen }, 'seed');
ok(E2.deck.length === 5 && E2.deck.every(function (id) { return seen.indexOf(id) < 0; }) && !E2.reset, 'seen questions are left out of the next game');
var E3 = K.newGame(['a', 'b', 'c', 'd', 'e', 'f'], { mode: 'crowd', lang: 'ru', cats: ['food'], seen: seen }, 'seed');
ok(E3.reset && E3.deck.length === pool.length, 'too few unseen ones: every question comes back (E.reset)');
var Es = K.newGame(['a', 'b'], { mode: 'scale', lang: 'en' }, 1);
ok(Es.deck.every(function (id) { return !!K.get('en', id).scale; }), 'the scale mode draws only scale questions');
var Ep = K.newGame(['a', 'b'], { mode: 'pair', lang: 'ru', rounds: 5 }, 1);
ok(Ep.total === 5 && Ep.deck.some(function (id) { return /^couple-/.test(id); }) && Ep.deck.every(function (id) { return !K.get('ru', id).scale && !K.get('ru', id).adult; }), 'the pair mode: couples\' questions, no scale, no grown-ups ones by default');
var asked = {};
for (var r = 0; r < 5; r++) { K.nextRound(Ep); asked[Ep.q] = 1; }
ok(Object.keys(asked).length === 5, 'no question twice in one game');
var Ew = K.newGame(['a', 'b', 'c'], { mode: 'who', lang: 'ru', wrounds: 3 }, 1);
ok(Ew.total === 3 && K.minPlayers('who') === 3 && K.minPlayers('pair') === 2 && K.maxPlayers('pair') === 2, 'who: rounds; players per mode');

// ---------------------------------------------------------------- crowd
var C = K.newGame(['h', 'a', 'b', 'c'], { mode: 'crowd', lang: 'ru' }, 'c1');
K.nextRound(C);
ok(C.hero === 'h', 'the first hero is the first seat');
var rc = K.judge(C, { me: { h: 'Пицца с ананасами' }, guess: { a: 'пицца с ананасом', b: 'пицца', c: 'суши' } });
ok(rc.res.a === 'exact' && rc.res.b === 'near' && rc.res.c === 'none' && rc.pts.a === 2 && rc.pts.b === 0 && rc.pts.h === 0, 'crowd: an exact guess 2, a near one waits for the hero, the hero 0', rc);
ok(rc.near.join() === 'b', 'crowd: the near guesses are listed');
var rc2 = K.judge(C, { me: { h: 'Пицца с ананасами' }, guess: { a: 'пицца с ананасом', b: 'пицца', c: 'суши' } }, { b: true, c: true });
ok(rc2.pts.b === 2 && rc2.pts.c === 2 && !rc2.near.length, 'crowd: the hero accepts a near answer — or any other', rc2.pts);
var rv = K.judge(C, { me: {}, guess: { a: 'пицца' } });
ok(rv.void && rv.pts.a === 0, 'crowd: the hero did not answer — the round is void');
K.apply(C, rc2);
ok(C.scores.a === 2 && C.scores.b === 2 && C.st.h.ht === 3 && C.st.h.hr === 3 && C.st.a.know.h === 1, 'apply: scores and the stats for the awards');
ok(JSON.stringify(C).indexOf('ананас') < 0 && JSON.stringify(C).indexOf('пицц') < 0, 'E keeps no answers (only numbers)');
K.nextRound(C); ok(C.hero === 'a', 'the hero rotates');
K.nextRound(C); K.nextRound(C);
ok(C.hero === 'c' && C.round === 4 && C.total === 4, 'one lap: everyone once');

// ---------------------------------------------------------------- pair
var P = K.newGame(['x', 'y'], { mode: 'pair', lang: 'en', rounds: 5 }, 'p1');
K.nextRound(P);
var rp = K.judge(P, { me: { x: 'Pizza', y: 'Sushi' }, guess: { x: 'sushi', y: 'pasta' } });
ok(rp.ok.x && !rp.ok.y && rp.pts.x === 1 && rp.pts.y === 0 && !rp.same, 'pair: each guesses the other, a point a right guess');
ok(K.compat(P, rp) === 50, 'pair: compatibility counts the round in progress', K.compat(P, rp));
var rp2 = K.judge(P, { me: { x: 'Pizza', y: 'pizzas' }, guess: { x: 'pizza', y: 'pizza' } });
ok(rp2.same && rp2.ok.x && rp2.ok.y, 'pair: the same answer about themselves — the same taste');
var rp3 = K.judge(P, { me: { x: 'Pizza', y: 'Sushi' }, guess: { x: 'sushi rolls', y: 'pasta' } }, { x: true });
ok(rp3.res.x === 'near' && rp3.ok.x, 'pair: the other one accepts a near guess');
K.apply(P, rp); K.nextRound(P); K.apply(P, rp2);
ok(K.compat(P) === 75, 'pair: compatibility = right guesses / guesses', K.compat(P));
ok(K.verdict(95, 'ru').title === 'Читаете мысли' && K.verdict(0, 'en').title === 'Strangers on a train' && K.verdict(60, 'en').min === 55, 'verdicts by compatibility');
ok(K.awards(P).length === 1 && K.awards(P)[0].id === 'knows', 'pair: the award is who knows the other better');

// ---------------------------------------------------------------- who
var W = K.newGame(['a', 'b', 'c', 'd'], { mode: 'who', lang: 'ru' }, 'w1');
K.nextRound(W);
var cards = K.makeCards(W, { a: 'Пицца', b: 'Суши', c: '', d: 'Борщ' });
ok(cards.length === 3 && cards.indexOf('c') < 0, 'who: a card per answer, shuffled; no answer — no card');
var pick = { a: {}, b: {}, c: {}, d: {} };
cards.forEach(function (au, i) { ['a', 'b', 'c', 'd'].forEach(function (p) { if (p !== au) { pick[p][i] = p === 'c' ? au : 'a'; } }); });
var rw = K.judge(W, { me: {}, pick: pick });
ok(rw.pts.c === 6 && rw.cards.length === 3, 'who: 2 points for every right author', rw.pts);
ok(rw.cards.every(function (c) { return c.right.indexOf(c.a) < 0 && c.wrong.indexOf(c.a) < 0; }), 'who: nobody guesses their own card');
ok(K.judge(W, { me: {}, pick: {} }).cards.every(function (c) { return !c.right.length; }), 'who: no picks, no points');

// ---------------------------------------------------------------- scale
var S = K.newGame(['h', 'a', 'b', 'c', 'd'], { mode: 'scale', lang: 'ru' }, 's1');
K.nextRound(S);
var rs = K.judge(S, { me: { h: 7 }, guess: { a: 7, b: 6, c: 9, d: 2 } });
ok(rs.pts.a === 3 && rs.pts.b === 2 && rs.pts.c === 1 && rs.pts.d === 0 && rs.scale.hero === 7 && rs.scale.d.c === 2, 'scale: 3 exact, 2 one off, 1 two off, 0 further', rs.pts);
ok(K.scalePts(0) === 3 && K.scalePts(-1) === 2 && K.scalePts(2) === 1 && K.scalePts(5) === 0 && K.scaleVal(11) === null && K.scaleVal('4') === 4, 'scale points and values');
ok(K.judge(S, { me: { h: 0 }, guess: { a: 5 } }).void, 'scale: no number from the hero — a void round');
K.apply(S, rs);
ok(S.st.a.ex === 1 && K.awards(S).some(function (a) { return a.id === 'sniper' && a.p === 'a'; }), 'scale: the sniper award');

// ---------------------------------------------------------------- leaving and joining
var L1 = K.newGame(['a', 'b', 'c'], { mode: 'crowd', lang: 'ru', laps: 2 }, 'l1');
ok(L1.total === 6, 'two laps with three players: six rounds');
K.nextRound(L1); K.remove(L1, 'c');
ok(L1.total === 4 && !L1.over, 'a player leaves: the laps shrink');
K.add(L1, 'd');
ok(L1.total === 6 && L1.seats.join() === 'a,b,d', 'a player joins: the laps grow');
var L2 = K.newGame(['a', 'b'], { mode: 'pair', lang: 'ru' }, 'l2');
K.remove(L2, 'b');
ok(L2.over && L2.result === 'left' && !K.add(K.newGame(['a', 'b'], { mode: 'pair' }, 1), 'c'), 'the pair ends when one leaves; nobody joins a pair');
var L3 = K.newGame(['a', 'b', 'c'], { mode: 'who', lang: 'ru' }, 'l3');
K.remove(L3, 'c');
ok(L3.over, '«Кто это сказал?» below three players ends');

// ---------------------------------------------------------------- awards
var A1 = K.newGame(['a', 'b', 'c'], { mode: 'crowd', lang: 'ru', laps: 2 }, 'a1');
var plan = [['a', { b: 'x', c: 'y' }], ['b', { a: 'ok', c: 'ok' }], ['c', { a: 'ok', b: 'no' }], ['a', { b: 'no', c: 'no' }], ['b', { a: 'ok', c: 'no' }], ['c', { a: 'ok', b: 'ok' }]];
plan.forEach(function (pl) { K.nextRound(A1); var g = {}; for (var k in pl[1]) { g[k] = pl[1][k] === 'ok' ? 'Пицца' : 'Суши' + k; } var rr = K.judge(A1, { me: (function () { var o = {}; o[A1.hero] = 'Пицца'; return o; })(), guess: g }); K.apply(A1, rr); });
var aw = K.awards(A1), byId = {};
aw.forEach(function (x) { byId[x.id] = x; });
ok(A1.over && byId.knows && byId.knows.p === 'a' && byId.mystery && byId.mystery.p === 'a' && byId.open && byId.open.p !== 'a', 'awards: who knows whom best, the mystery, the open book', aw);

// ---------------------------------------------------------------- restart and random games
var R = K.newGame(['a', 'b', 'c'], { mode: 'crowd', lang: 'ru' }, 'r');
K.nextRound(R);
var R2 = JSON.parse(JSON.stringify(R));
K.nextRound(R); K.nextRound(R2);
ok(R.q === R2.q && R.hero === R2.hero && R.rs === R2.rs, 'a JSON round trip (a TV restart) continues the same sequence');
var fails = 0, games = 0;
K.MODES.forEach(function (md) {
  ['ru', 'en'].forEach(function (l) {
    for (var g = 0; g < 20; g++) {
      var ids = md === 'pair' ? ['a', 'b'] : ['a', 'b', 'c', 'd', 'e'].slice(0, (md === 'who' ? 3 : 2) + (g % 3)), G = K.newGame(ids, { mode: md, lang: l, laps: 1 + g % 3, rounds: K.ROUNDS[g % 4], wrounds: K.WROUNDS[g % 3], adult: !!(g % 2), depth: g % 4 }, md + g), steps = 0;
      games++;
      var words = ['Пицца', 'суши', 'пиццу', 'Борщ', 'кот', 'кошка', 'cat', 'kitty', '', 'Море'];
      while (!G.over && steps < 60) {
        var qq = K.nextRound(G);
        if (!qq || (md === 'scale') !== !!qq.scale) { fails++; break; }
        var ans = { me: {}, guess: {}, pick: {} };
        ids.forEach(function (p, k) { ans.me[p] = md === 'scale' ? 1 + (k * 3 + steps) % 10 : words[(g + k * 3 + steps) % words.length]; ans.guess[p] = md === 'scale' ? 1 + (k + steps * 7) % 10 : words[(g * 7 + k + steps) % words.length]; });
        if (md === 'who') { var cs = K.makeCards(G, ans.me); ids.forEach(function (p, k) { ans.pick[p] = {}; cs.forEach(function (au, i) { if (au !== p) { ans.pick[p][i] = ids[(k + i) % ids.length]; } }); }); }
        var rr = K.judge(G, ans, {});
        K.apply(G, rr);
        steps++;
        ids.forEach(function (p) { if (G.scores[p] < 0 || isNaN(G.scores[p])) { fails++; } });
      }
      if (!G.over || G.played !== G.total) { fails++; }
      if (md === 'pair' && (K.compat(G) < 0 || K.compat(G) > 100)) { fails++; }
    }
  });
});
ok(fails === 0, games + ' random games in every mode end after their rounds, scores never negative', fails);

console.log('\n' + n + ' checks, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
