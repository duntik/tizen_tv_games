// «Кадр» engine + bundled data checks (no browser).   node tests/test_engine.js
var K = require('../src/engine.js');
var fs = require('fs'), path = require('path');
eval(fs.readFileSync(path.join(__dirname, '..', 'src', 'films.js'), 'utf8') + ';global.B = KADR_BUNDLED;');
var n = 0;
function check(c, name) { if (!c) { console.error('FAIL: ' + name); process.exit(1); } n++; console.log('  ok  ' + name); }
function eq(a, b, name) { check(JSON.stringify(a) === JSON.stringify(b), name + ' (' + JSON.stringify(a) + ')'); }

/* ------------------------------------------------------------ bundled data */
var items = K.cleanItems(B);
eq(items.length, B.items.length, 'every bundled item passes cleanItems');
check(items.length >= 110, 'bundled set has 110+ films (' + items.length + ')');
var ids = {}, titles = {};
items.forEach(function (it) { ids[it.id] = 1; titles[K.norm(it.t) + it.y] = 1; });
eq(Object.keys(ids).length, items.length, 'ids are unique');
eq(Object.keys(titles).length, items.length, 'title+year pairs are unique');
check(items.every(function (it) { return it.y >= 1940 && it.y <= 2026; }), 'years are plausible');
check(items.every(function (it) { return it.d && it.d.length >= 40 && it.d.length <= 170; }), 'every film has a one-line plot (40..170 chars)');
check(items.every(function (it) { return it.cats.every(function (c) { return K.catById(c); }); }), 'categories are known');
var per = {};
items.forEach(function (it) { it.cats.forEach(function (c) { per[c] = (per[c] || 0) + 1; }); });
check(K.CATS.every(function (c) { return per[c.id] >= 12; }), 'each category has 12+ films offline: ' + JSON.stringify(per));
var leaks = [];
items.forEach(function (it) {
  var tw = K.norm(it.t).split(' ').filter(function (w) { return w.length >= 4; }), dw = K.norm(it.d).split(' ');
  tw.forEach(function (w) { var p = w.slice(0, Math.max(4, w.length - 2)); dw.forEach(function (d) { if (d.indexOf(p) === 0) { leaks.push(it.t + ': ' + d); } }); });
});
eq(leaks, [], 'no plot line contains a word of its own title');
var nyTitles = items.filter(function (it) { return it.cats.indexOf('newyear') >= 0; });
check(nyTitles.length >= 15, 'New Year set offline: ' + nyTitles.length + ' films');
var nyCat = K.catById('newyear');
check(nyCat.season && !nyTitles.some(function (it) { return nyCat.sub.indexOf(it.t) >= 0; }), 'New Year category description names no film (surprise)');

/* ------------------------------------------------------------------ titles */
eq(K.norm('  «Ирония судьбы, или С лёгким паром!» '), 'ирония судьбы или с легким паром', 'norm: quotes, punctuation, ё');
eq(K.norm('The Mask'), 'mask', 'norm: English article dropped');
var irony = items.filter(function (i) { return i.t.indexOf('Ирония') === 0; })[0];
check(K.variants(irony).indexOf('ирония судьбы') >= 0, 'variants: short form before «, или»');
var pirates = items.filter(function (i) { return i.t.indexOf('Пираты') === 0; })[0];
check(K.matchAnswer('пираты карибского моря', pirates), 'typed: short form before the colon');
check(K.matchAnswer('Пираты Карибского моря: проклятие черной жемчужины', pirates), 'typed: full title, е for ё');
check(K.matchAnswer('ирония судьбы', irony), 'typed: «Ирония судьбы»');
check(K.matchAnswer('Ирония судбы', irony), 'typed: one typo accepted');
check(!K.matchAnswer('Иван Васильевич', irony), 'typed: another film rejected');
check(!K.matchAnswer('', irony), 'typed: empty rejected');
var mask = items.filter(function (i) { return i.t === 'Маска'; })[0];
check(K.matchAnswer('маска', mask) && !K.matchAnswer('макс', mask), 'typed: short titles need to be exact-ish');
var sw = items.filter(function (i) { return i.t === 'Звёздные войны'; })[0];
check(K.matchAnswer('Star Wars', sw) && K.matchAnswer('звездные войны', sw), 'typed: original title and ё-less spelling');
var hp = { t: 'Гарри Поттер и философский камень', o: "Harry Potter and the Philosopher's Stone", alt: [], cats: ['kids'], y: 2001 };
check(K.matchAnswer("harry potter and the philosophers stone", hp), 'typed: English with apostrophe dropped');
eq(K.lev('кот', 'кит'), 1, 'levenshtein');

/* ------------------------------------------------------------------- pools */
var plotPool = K.pool(items, ['soviet'], 'plot', 'all');
check(plotPool.length === per.soviet, 'pool: all soviet films for plot');
check(K.pool(items, ['soviet'], 'frame', 'all').length === 0, 'pool: frame mode needs frames (bundled has none)');
var easy = K.pool(items, ['cartoons'], 'plot', 'easy'), hard = K.pool(items, ['cartoons'], 'plot', 'hard');
check(easy.length === Math.ceil(per.cartoons * 0.4) && hard.length === per.cartoons - Math.floor(per.cartoons * 0.4), 'pool: easy = famous 40 %, hard = the rest');
check(easy[0].v >= easy[easy.length - 1].v, 'pool: sorted by fame');
check(K.pool(items, ['newyear'], 'plot', 'easy', 15).length >= 15, 'pool: widened to the minimum size');
var r = K.rng('t1');
var picked = K.pickRounds(plotPool, 10, r, [plotPool[0].id]);
eq(picked.length, 10, 'pickRounds: 10 rounds');
check(picked.every(function (p) { return p.id !== plotPool[0].id; }), 'pickRounds: recently seen film avoided');
var a1 = K.pickRounds(plotPool, 5, K.rng('day-1')).map(function (p) { return p.id; });
var a2 = K.pickRounds(plotPool, 5, K.rng('day-1')).map(function (p) { return p.id; });
var a3 = K.pickRounds(plotPool, 5, K.rng('day-2')).map(function (p) { return p.id; });
check(JSON.stringify(a1) === JSON.stringify(a2) && JSON.stringify(a1) !== JSON.stringify(a3), 'seeded rounds: same seed same films, other seed other films');

/* ---------------------------------------------------------------- options */
var all = items;
for (var t = 0; t < 200; t++) {
  var it = all[t % all.length];
  var o = K.options(it, K.pool(all, it.cats, 'plot', 'all'), all, K.rng('o' + t));
  if (o.ids.length !== 4 || o.ids[o.correct] !== it.id) { check(false, 'options: 4 options with the answer at correct'); }
  var titlesO = o.ids.map(function (id) { return all.filter(function (x) { return x.id === id; })[0]; });
  for (var i = 0; i < 4; i++) { for (var j = i + 1; j < 4; j++) { if (K.related(titlesO[i], titlesO[j])) { check(false, 'options: no two related titles ' + titlesO[i].t + ' / ' + titlesO[j].t); } } }
}
check(true, 'options: 200 rounds — 4 distinct, unrelated options, answer at the stored index');
var pos = [0, 0, 0, 0];
for (t = 0; t < 400; t++) { pos[K.options(all[5], all, all, K.rng('p' + t)).correct]++; }
check(pos.every(function (c) { return c > 60; }), 'options: the answer lands on every position ' + JSON.stringify(pos));
var nyPool = K.pool(all, ['newyear'], 'plot', 'all');
var nyOk = 0;
for (t = 0; t < 50; t++) {
  var it2 = nyPool[t % nyPool.length], o2 = K.options(it2, nyPool, all, K.rng('ny' + t), ['newyear']);
  if (o2.ids.every(function (id) { return all.filter(function (x) { return x.id === id; })[0].cats.indexOf('newyear') >= 0; })) { nyOk++; }
}
check(nyOk === 50, 'options: a New Year game offers only New Year films as wrong options (' + nyOk + '/50)');
var homeAlone = { id: 'x1', t: 'Один дома', y: 1990, cats: ['hollywood'] }, homeAlone2 = { id: 'x2', t: 'Один дома 2: Затерянный в Нью-Йорке', y: 1992, cats: ['hollywood'] };
check(K.related(homeAlone, homeAlone2), 'related: a sequel is never a wrong option');

/* ------------------------------------------------------------------- score */
eq([K.speedPoints(0, 20000), K.speedPoints(10000, 20000), K.speedPoints(20000, 20000), K.speedPoints(99999, 20000)], [1000, 630, 250, 250], 'speed points 1000 → 250');
eq([K.yearPoints(1975, 1975), K.yearPoints(1976, 1975), K.yearPoints(1970, 1975), K.yearPoints(1965, 1975), K.yearPoints(1900, 1975)], [1000, 720, 400, 0, 0], 'year points');
var R = { correct: 2 };
var s = K.settle('frame', R, { a: { v: 2, ms: 1000 }, b: { v: 1, ms: 500 }, c: { v: 2, ms: 15000 } }, irony, 20000);
check(s.a.ok && !s.b.ok && s.c.ok && s.a.pts > s.c.pts && s.b.pts === 0, 'settle: right + fast beats right + slow, wrong = 0');
s = K.settle('frame', R, { a: { v: 'ирония судбы', ms: 2000, typed: true }, b: { v: 'Морозко', ms: 1000, typed: true } }, irony, 30000);
check(s.a.ok && !s.b.ok && s.a.pts === K.speedPoints(2000, 30000), 'settle: typed answers checked with typos');
s = K.settle('frame', R, { a: { v: 'что-то', ms: 2000, typed: true, ok: true } }, irony, 30000);
check(s.a.ok, 'settle: host override kept');
s = K.settle('year', R, { a: { v: 1975, ms: 1 }, b: { v: 1977, ms: 1 }, c: { v: 1990, ms: 1 } }, irony, 25000);
check(s.a.pts === 1200 && s.a.best && s.b.pts === 640 && !s.b.best && s.c.pts === 0, 'settle: year — exact + closest bonus');
s = K.settle('year', R, { a: { v: 1979, ms: 1 }, b: { v: 1971, ms: 1 } }, irony, 25000);
check(s.a.best && s.b.best && s.a.pts === 480 + 200, 'settle: a tie for closest — both get the bonus');
s = K.settle('year', R, { a: { v: 1970, ms: 1 } }, irony, 25000);
check(s.a.pts === 400 && !s.a.best, 'settle: no closest bonus for a single player');
eq([K.pixelStep(0, 20000), K.pixelStep(2999, 20000), K.pixelStep(3000, 20000), K.pixelStep(19999, 20000), K.pixelStep(40000, 20000)], [0, 0, 1, 6, 6], 'pixel steps every ~3 s');
check(K.PIXEL_COLS.every(function (c, i) { return !i || c > K.PIXEL_COLS[i - 1]; }), 'pixel steps get finer');
eq([K.tilesOpen(0, 20000), K.tilesOpen(1000, 20000), K.tilesOpen(19999, 20000)], [0, 1, 19], 'tiles: one per second');

/* --------------------------------------------------------- pack hygiene */
var junk = { version: 1, items: [
  { id: 'm1', t: 'Matrix', y: 1999, cats: ['hollywood'], img: ['/a.jpg'] },
  { id: 'm2', t: 'Матрица', y: 1999, cats: ['hollywood'], img: ['/a.jpg', 'javascript:alert(1)', '/b.png'] },
  { id: 'm2', t: 'Дубль', y: 1999, cats: ['hollywood'], img: [] },
  { id: 'm3', t: 'Без года', cats: ['kids'] },
  { id: 'm4', t: 'Без категорий', y: 2000, cats: [] },
  { id: 'm5', t: 'Будущее', y: 3000, cats: ['kids'] }
] };
var clean = K.cleanItems(junk);
eq(clean.map(function (i) { return i.id; }), ['m2'], 'cleanItems: drops non-Russian, duplicate, yearless, uncategorised, absurd');
eq(clean[0].img, ['/a.jpg', '/b.png'], 'cleanItems: keeps only plain image paths');
eq(K.cleanItems(null), [], 'cleanItems: null pack');

/* ------------------------------------------------------------------ season */
check(K.inSeason(new Date(2026, 11, 1)) && K.inSeason(new Date(2027, 0, 15)) && !K.inSeason(new Date(2027, 0, 16)) && !K.inSeason(new Date(2026, 10, 30)), 'season: 1 Dec .. 15 Jan');
eq([K.plural(1, 'а', 'б', 'в'), K.plural(3, 'а', 'б', 'в'), K.plural(11, 'а', 'б', 'в'), K.plural(22, 'а', 'б', 'в')], ['а', 'б', 'в', 'б'], 'plural');

/* ------------------------------------------------------------- English */
eval(fs.readFileSync(path.join(__dirname, '..', 'src', 'films-en.js'), 'utf8') + ';global.BE = KADR_BUNDLED_EN;');
eq(K.cleanItems(BE).length, 0, 'English set is skipped by the Russian game (no Russian titles)');
eq(K.setLang('en'), 'en', 'setLang en');
eq(K.CATS.map(function (c) { return c.id; }), ['cartoons', 'hollywood', 'british', 'series', 'kids', 'newyear'], 'English categories: no Soviet / Russian, British added');
check(!K.catById('soviet') && K.catById('british').title === 'British', 'catById knows only the categories of the language');
eq([K.MODES.frame.title, K.LEVELS.normal], ['Guess the film', 'medium'], 'English mode and level names');
var en = K.cleanItems(BE);
eq(en.length, BE.items.length, 'every English bundled item passes cleanItems');
check(en.length >= 100, 'English bundled set has 100+ films (' + en.length + ')');
check(en.every(function (it) { return /[a-z]/i.test(it.t) && !/[а-яё]/i.test(it.t + it.d); }), 'English titles and plots have no Cyrillic');
var enT = {};
en.forEach(function (it) { enT[K.norm(it.t) + it.y] = 1; });
eq(Object.keys(enT).length, en.length, 'English title+year pairs are unique');
check(en.every(function (it) { return it.d && it.d.length >= 40 && it.d.length <= 170; }), 'every English film has a one-line plot (40..170 chars)');
var perE = {};
en.forEach(function (it) { it.cats.forEach(function (c) { perE[c] = (perE[c] || 0) + 1; }); });
check(K.CATS.every(function (c) { return perE[c.id] >= 15; }), 'each English category has 15+ films offline: ' + JSON.stringify(perE));
check(en.every(function (it) { return it.cats.every(function (c) { return K.catById(c); }); }), 'English films use only English categories');
var leaksE = [];
en.forEach(function (it) {
  var tw = K.norm(it.t).split(' ').filter(function (w) { return w.length >= 4; }), dw = K.norm(it.d).split(' ');
  tw.forEach(function (w) { var p = w.slice(0, Math.max(4, w.length - 2)); dw.forEach(function (d) { if (d.indexOf(p) === 0) { leaksE.push(it.t + ': ' + d); } }); });
});
eq(leaksE, [], 'no English plot line contains a word of its own title');
check(!en.some(function (it) { return K.catById('newyear').sub.indexOf(it.t) >= 0; }) && /surprise/.test(K.catById('newyear').sub), 'Christmas category description names no film');
var hpE = en.filter(function (i) { return /^Harry Potter/.test(i.t); })[0];
check(K.matchAnswer('harry potter and the philosophers stone', hpE) && K.matchAnswer('Harry Potter', hpE) && K.matchAnswer('Harry Poter and the Sorcerers Stone', hpE), 'typed English: full title, accepted answer, a typo');
var gs = en.filter(function (i) { return i.t === 'Gavin & Stacey'; })[0];
check(K.matchAnswer('gavin and stacey', gs), 'typed English: & = and');
var potc = en.filter(function (i) { return /^Pirates/.test(i.t); })[0];
check(K.matchAnswer('pirates of the caribbean', potc) && !K.matchAnswer('the caribbean', potc), 'typed English: short form before the colon');
var poolE = K.pool(en, ['british'], 'plot', 'all');
check(poolE.length === perE.british, 'English pool by category');
var oE = K.options(en[0], K.pool(en, en[0].cats, 'plot', 'all'), en, K.rng('en'));
check(oE.ids.length === 4 && oE.ids[oE.correct] === en[0].id, 'English options');
var pk = K.cleanItems({ version: 1, items: [
  { id: 'm9', t: 'Один дома', te: 'Home Alone', ae: ['Home Alone 1'], de: 'English plot', d: 'Русский сюжет', y: 1990, cats: ['hollywood'], img: [] },
  { id: 'm8', t: 'Бриллиантовая рука', y: 1968, cats: ['soviet'], img: [] },
  { id: 'm7', t: 'Кин-дза-дза!', te: 'Кин-дза-дза!', y: 1986, cats: ['soviet'], img: [] },
  { id: 'm6', t: '', te: 'Paddington', y: 2014, cats: ['british'], img: [] }
] });
eq(pk.map(function (i) { return i.t + '|' + i.d + '|' + i.alt.join(','); }), ['Home Alone|English plot|Home Alone 1', 'Paddington||'], 'English pack items: te/de/ae used, items without an English title dropped');
eq([K.plural(1, 'а', 'б', 'в', 'point', 'points'), K.plural(2, 'а', 'б', 'в', 'point', 'points')], ['point', 'points'], 'English plural');
K.setLang('ru');
eq(K.cleanItems({ version: 1, items: [{ id: 'm6', t: '', te: 'Paddington', y: 2014, cats: ['british'], img: [] }] }).length, 0, 'back in Russian: English-only items skipped');

console.log('\n' + n + ' checks passed');
