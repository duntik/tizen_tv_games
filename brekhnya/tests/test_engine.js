/* Node tests of the pure logic in src/core.js and of the bundled data:  node tests/test_engine.js */
'use strict';
var path = require('path'), fs = require('fs'), vm = require('vm');
var ROOT = path.join(__dirname, '..');

/* a minimal TV stub: just what core.js uses */
function rngOf(seed) {
  var a = 0, s = String(seed);
  for (var i = 0; i < s.length; i++) { a = (a * 31 + s.charCodeAt(i)) | 0; }
  return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
var store = {};
global.TV = {
  rng: rngOf,
  shuffle: function (arr, rng) { var a = arr.slice(), r = rng || Math.random; for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; },
  pick: function (arr, rng) { return arr[Math.floor((rng || Math.random)() * arr.length)]; },
  store: { get: function (k, d) { return k in store ? store[k] : d; }, set: function (k, v) { store[k] = v; return true; }, remove: function (k) { delete store[k]; } }
};
global.window = {};
var B = require(path.join(ROOT, 'src', 'core.js'));
var ctx = {};
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'src', 'facts.js'), 'utf8'), ctx);
var DATA = JSON.parse(JSON.stringify(ctx.BREK_DATA));   /* back into this realm: instanceof Array */

var fails = 0, n = 0;
function check(cond, label, extra) {
  n++;
  if (!cond) { fails++; console.log('  FAIL  ' + label + (extra !== undefined ? ' -- ' + JSON.stringify(extra) : '')); }
}

/* ---------------------------------------------------------------- data */
check(B.okData(DATA), 'bundled data passes okData');
B.setData(DATA, 'bundled');
B.loadCfg();
var normal = 0, fest = 0;
DATA.items.forEach(function (it) {
  if (it.cat === 'newyear') { fest++; } else { normal++; }
  check(B.isTruth(it.a, it), 'truth matches itself: ' + it.id, it.a);
  it.alt.forEach(function (v) { check(B.isTruth(v, it), 'variant matches: ' + it.id, v); });
  it.lies.forEach(function (l) { check(!B.isTruth(l, it), 'house lie is not the truth: ' + it.id, [l, it.a]); });
  for (var i = 0; i < it.lies.length; i++) {
    for (var j = i + 1; j < it.lies.length; j++) { check(!B.same(it.lies[i], it.lies[j]), 'house lies differ: ' + it.id, [it.lies[i], it.lies[j]]); }
  }
  check(B.display(it.a).length <= 30, 'truth fits 30 characters: ' + it.id);
});
check(normal >= 250, 'at least 250 normal questions', normal);
check(fest >= 40, 'at least 40 New Year questions', fest);
console.log('data: ' + normal + ' normal + ' + fest + ' New Year questions');

/* -------------------------------------------------------------- matching */
var octo = DATA.items.filter(function (x) { return x.q.indexOf('осьминога ____ сердца') >= 0; })[0];
var koala = DATA.items.filter(function (x) { return x.q.indexOf('Отпечатки пальцев') >= 0; })[0];
var eiffel = DATA.items.filter(function (x) { return x.q.indexOf('разобрать через') >= 0; })[0];
var mouse = DATA.items.filter(function (x) { return x.q.indexOf('компьютерная мышь') >= 0; })[0];
check(octo && koala && eiffel && mouse, 'sample questions found');
var T = [
  [koala, 'коалы', true], [koala, 'Коалы!', true], [koala, 'КОАЛ', true], [koala, 'каалы', true], [koala, 'живой коалы', true],
  [koala, 'ленивца', false], [koala, 'медведя коалы и панды и енота', false], [koala, 'кенгуру', false],
  [octo, '3', true], [octo, 'три', true], [octo, 'трёх', true], [octo, 'двa', false], [octo, '33', false], [octo, 'тридцать', false],
  [eiffel, '20', true], [eiffel, '20 лет', true], [eiffel, 'двадцать', true], [eiffel, '200', false], [eiffel, '2', false],
  [mouse, 'дерева', true], [mouse, 'деревa', true], [mouse, 'дерево', true], [mouse, 'деревяшки', false], [mouse, 'сыра', false]
];
T.forEach(function (t) { check(B.isTruth(t[1], t[0]) === t[2], 'isTruth(' + t[1] + ') = ' + t[2]); });
check(B.same('Пингвинов', 'пингвины'), 'same: inflection');
check(B.same('Белые медведи', 'белых медведей'), 'same: two words inflected');
check(!B.same('Кошки', 'собаки'), 'not same: different words');
check(!B.same('враки от Дима', 'враки от Вика'), 'not same: one word differs');
check(B.same('морская капуста', 'морскаякапуста'), 'same: a missing space');
check(B.same('Белый медведь', 'белый медвед'), 'same: one typo in a word');
check(B.display('  «коалы»!! ') === 'КОАЛЫ', 'display: quotes, punctuation, upper case');
check(B.display('ёжики в тумане.') === 'ЁЖИКИ В ТУМАНЕ', 'display keeps ё, drops the full stop');
check(B.badLie('   ') === 'empty' && B.badLie('!!') === 'empty' && B.badLie('я') === 'short' && B.badLie('5') === null && B.badLie('кот') === null, 'badLie');

/* ---------------------------------------------------------- answer list */
var rng = rngOf('t1');
var opts = B.buildOptions({ item: koala, lies: { p1: 'ленивцев', p2: 'ЛЕНИВЦА?' /* dupes are refused before this */, p3: 'панды' }, slots: ['p4'], minLies: 4, rng: rng });
var truthOpts = opts.filter(function (o) { return o.truth; });
check(truthOpts.length === 1, 'exactly one truth among the options');
check(opts.filter(function (o) { return o.slot === 'p4' && o.house; }).length === 1, 'the absent player gets a house lie in their slot');
check(opts.length === 5, 'three player lies + slot + truth = 5 options', opts.length);
var oids = {}; opts.forEach(function (o) { oids[o.oid] = 1; check(/^[a-z2-9]{4}$/.test(o.oid), 'oid looks random: ' + o.oid); });
check(Object.keys(oids).length === opts.length, 'oids are unique');
check(opts.every(function (o) { return o.text === o.text.toUpperCase() && !/[.!?«»]$/.test(o.text); }), 'all texts printed in one style');
var opts2 = B.buildOptions({ item: koala, lies: { p1: 'ленивца', p2: 'енотов', p3: 'панды' }, slots: [], minLies: 4, rng: rngOf('t2') });
check(opts2.length === 5 && opts2.filter(function (o) { return o.house && !o.slot; }).length === 1, 'small game: one extra house lie (4 lies + truth)');
check(opts2.filter(function (o) { return o.house; }).every(function (o) { return !B.same(o.text, 'ленивца') && !B.same(o.text, 'енотов'); }),
  'a house lie already typed by a player is not used twice');
/* 8 players, all wrote: 8 lies + truth, everybody sees 8 */
var lies8 = {}; for (var i = 1; i <= 8; i++) { lies8['p' + i] = 'выдумка номер ' + i; }
var opts8 = B.buildOptions({ item: octo, lies: lies8, slots: [], minLies: 4, rng: rngOf('t3') });
check(opts8.length === 9, '8 players -> 9 options', opts8.length);
for (i = 1; i <= 8; i++) { check(B.optionsFor(opts8, 'p' + i).length === 8, 'p' + i + ' sees 8 options (not their own)'); }
/* 8 players, 2 timed out: they get slots, still everyone sees <= 8 */
var lies6 = {}; for (i = 1; i <= 6; i++) { lies6['p' + i] = 'выдумка номер ' + i; }
var opts6 = B.buildOptions({ item: octo, lies: lies6, slots: ['p7', 'p8'], minLies: 4, rng: rngOf('t4') });
check(opts6.length === 9, '6 lies + 2 slots + truth = 9', opts6.length);
check(B.optionsFor(opts6, 'p7').length === 8 && B.optionsFor(opts6, 'p8').length === 8, 'timed-out players do not see their slot lie');

/* -------------------------------------------------------------- scoring */
var o = B.buildOptions({ item: octo, lies: { a: 'два', b: 'пять', c: 'семь' }, slots: ['d'], minLies: 0, rng: rngOf('t5') });
function oidOf(f) { return o.filter(f)[0].oid; }
var tr = oidOf(function (x) { return x.truth; }), la = oidOf(function (x) { return x.by === 'a'; }), lb = oidOf(function (x) { return x.by === 'b'; }),
    lc = oidOf(function (x) { return x.by === 'c'; }), ld = oidOf(function (x) { return x.slot === 'd'; });
/* a finds the truth, b and d fall for a's lie, c falls for the house lie */
var votes = { a: tr, b: la, c: ld, d: la };
var likes = { b: lc, c: la, d: la, a: la /* own: ignored */ };
var r1 = B.score(o, votes, likes, 1, ['a', 'b', 'c', 'd']);
check(r1.gains.a === 1000 + 2 * 500 + 2 * 100, 'a: truth + fooled two + two likes = 2200', r1.gains);
check(r1.gains.b === 0, 'b: fooled, nothing', r1.gains.b);
check(r1.gains.c === 100, 'c: a like for the lie (house lie fooled c, nobody scores)', r1.gains.c);
check(r1.gains.d === 0, 'd: nothing', r1.gains.d);
check(r1.found.length === 1 && r1.found[0] === 'a', 'found = [a]');
check(r1.fooled.a.length === 2, 'a fooled two');
check(r1.pickers[ld].length === 1, 'house lie picked once');
var r2 = B.score(o, votes, likes, 2, ['a', 'b', 'c', 'd']);
check(r2.gains.a === 2 * (1000 + 1000) + 200, 'round 2: truth and fooling doubled, likes not', r2.gains.a);
var r3 = B.score(o, votes, likes, 3, ['a', 'b', 'c', 'd']);
check(r3.gains.a === 3 * 2000 + 200, 'final: tripled', r3.gains.a);
var own = B.score(o, { a: la }, {}, 1, ['a', 'b', 'c', 'd']);
check(own.gains.a === 0 && own.pickers[la].length === 0, 'voting for your own lie never counts');
var slotVote = B.score(o, { d: ld }, {}, 1, ['a', 'b', 'c', 'd']);
check(slotVote.pickers[ld].length === 0, 'voting for your own slot lie never counts');
var order = B.revealOrder(o, r1.pickers, rngOf('t6'));
check(order[order.length - 1].truth, 'reveal ends with the truth');
check(order.length === 3 && order[0].oid === ld && order[1].oid === la, 'reveal: picked lies, fewest victims first', order.map(function (x) { return x.oid; }));

/* ------------------------------------------------------------ plan etc. */
check(JSON.stringify(B.plan('short').map(function (p) { return p.mult; })) === '[1,1,2,2,3]', 'short plan 1,1,2,2,3');
check(B.plan('normal').length === 7 && B.plan('long').length === 9, 'normal 7, long 9');
check(B.inSeason(new Date(2026, 11, 1)) && B.inSeason(new Date(2027, 0, 15)) && !B.inSeason(new Date(2026, 10, 30)) && !B.inSeason(new Date(2027, 0, 16)), 'season 1 Dec – 15 Jan');
check(B.offerCats(['animals', 'food', 'kino', 'sport'], 3, rngOf('x')).length === 3, 'three rubrics offered');
var q = B.pickQuestion(['animals'], [], rngOf('y'));
check(q && q.cat === 'animals', 'pickQuestion respects the rubric');
var avoid = B.itemsOf(['laws']).map(function (x) { return x.id; }).slice(1);
check(B.pickQuestion(['laws'], avoid, rngOf('z')).id === B.itemsOf(['laws'])[0].id, 'pickQuestion avoids played questions');
check(B.fmt(12500) === '12\u202f500', 'fmt thousands');

/* ------------------------------------------------------------- English */
global.LANG = 'en';
delete require.cache[require.resolve(path.join(ROOT, 'src', 'core.js'))];
var E = require(path.join(ROOT, 'src', 'core.js'));
check(E.lang === 'en' && B.lang === 'ru', 'core loads in English when LANG is en');
check(E.okData(DATA), 'bundled data passes okData in English (items_en)');
var noEn = JSON.parse(JSON.stringify(DATA)); delete noEn.items_en;
check(!E.okData(noEn) && B.okData(noEn), 'an older pack without items_en is refused in English, fine in Russian');
E.setData(DATA, 'bundled');
check(E.data.items === DATA.items_en && E.catName.animals === 'Animals' && E.catName.kino === 'Film and TV', 'English view: items_en and English rubric names');
var enNormal = 0, enFest = 0, enIds = {}, cyr = /[А-Яа-яЁё]/;
DATA.items_en.forEach(function (it) {
  if (it.cat === 'newyear') { enFest++; } else { enNormal++; }
  check(!enIds[it.id], 'English ids unique: ' + it.id); enIds[it.id] = 1;
  check(!cyr.test(it.q + it.a + it.alt.join('') + it.lies.join('') + it.why), 'no Cyrillic in English question: ' + it.id);
  check(E.isTruth(it.a, it), 'EN truth matches itself: ' + it.id, it.a);
  it.alt.forEach(function (v) { check(E.isTruth(v, it), 'EN variant matches: ' + it.id, v); });
  it.lies.forEach(function (l) { check(!E.isTruth(l, it), 'EN house lie is not the truth: ' + it.id, [l, it.a]); });
  for (var i = 0; i < it.lies.length; i++) {
    for (var j = i + 1; j < it.lies.length; j++) { check(!E.same(it.lies[i], it.lies[j]), 'EN house lies differ: ' + it.id, [it.lies[i], it.lies[j]]); }
  }
  check(E.display(it.a).length <= 30, 'EN truth fits 30 characters: ' + it.id);
});
check(enNormal >= 250, 'at least 250 normal English questions', enNormal);
check(enFest >= 40, 'at least 40 festive English questions', enFest);
console.log('English data: ' + enNormal + ' normal + ' + enFest + ' festive questions');
function enQ(part) { return DATA.items_en.filter(function (x) { return x.q.indexOf(part) >= 0; })[0]; }
var eo = enQ('An octopus has'), ek = enQ('fingerprints so like'), ew = enQ('Wombats produce'), em = enQ('teaspoon of neutron');
check(eo && ek && ew && em, 'English sample questions found');
[[ek, 'koalas', true], [ek, 'Koalas!', true], [ek, 'the koala', true], [ek, 'koalaz', true], [ek, 'kaolas', false], [ek, 'baby koalas', true],
 [ek, 'sloths', false], [ek, 'pandas', false], [eo, '3', true], [eo, 'three', true], [eo, 'Three hearts', true], [eo, '33', false],
 [eo, 'thirty', false], [eo, 'two', false], [ew, 'cubes', true], [ew, 'a cube', true], [ew, 'tiny cubes', true], [ew, 'triangles', false],
 [ew, 'hearts', false], [em, 'a billion tonnes', true], [em, 'a million tonnes', false], [em, 'a tonne', false]
].forEach(function (t) { check(E.isTruth(t[1], t[0]) === t[2], 'EN isTruth(' + t[1] + ') = ' + t[2]); });
check(E.same('flies', 'fly') && E.same('jumping', 'jump') && E.same('The Moon', 'moon') && !E.same('cats', 'hats'), 'EN same(): plural, -ing, article, not rhymes');
check(E.pts(1) === '1 point' && E.pts(21) === '21 points' && B.pts(21) === '21 очко', 'points: English 1 point / 21 points, Russian 21 очко');
check(E.place(1) === '1st place' && E.place(2) === '2nd place' && E.place(3) === '3rd place' && E.place(11) === '11th place' && E.place(22) === '22nd place' && B.place(2) === '2-е место', 'places: 1st 2nd 3rd 11th 22nd / 2-е место');

console.log('\n' + n + ' checks, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
