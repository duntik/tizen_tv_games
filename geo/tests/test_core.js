#!/usr/bin/env node
/* Logic tests for src/core.js (no browser):  node tests/test_core.js [en|ru]   (default: both are run by the caller; en if omitted) */
var fs = require('fs'), vm = require('vm'), path = require('path');
var SRC = path.join(__dirname, '..', 'src');
var LANG = process.argv[2] === 'ru' ? 'ru' : 'en', EN = LANG === 'en';
console.log('language:', LANG);
var ctx = { TV: { lang: LANG } }; vm.createContext(ctx);
['data-geo.js', 'data-countries.js', 'core.js'].forEach(function (f) { vm.runInContext(fs.readFileSync(path.join(SRC, f), 'utf8'), ctx, { filename: f }); });
vm.runInContext('this.GEO = GEO; this.GEO_COUNTRIES = GEO_COUNTRIES; this.GeoCore = GeoCore;', ctx);
var G = ctx.GeoCore, GEO = ctx.GEO, pass = 0, fail = 0;
function check(c, label, extra) { if (c) { pass++; } else { fail++; console.log('  FAIL  ' + label + (extra ? ' -- ' + extra : '')); } }
function rngOf(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

var all = G.all();
check(all.length === 193, '193 countries');
var names = {}, caps = {};
all.forEach(function (iso) {
  var c = G.country(iso);
  check(G.isText(c.name), 'name is in the TV language: ' + iso + ' ' + c.name);
  check(!names[c.name], 'unique name: ' + c.name); names[c.name] = 1;
  check(G.isText(c.capital, 44), 'capital is in the TV language: ' + iso + ' ' + c.capital);
  check(!caps[c.capital], 'unique capital: ' + c.capital); caps[c.capital] = 1;
  check(['europe', 'asia', 'africa', 'america', 'oceania'].indexOf(c.region) >= 0, 'region: ' + iso);
  check(c.pop > 5000, 'population: ' + iso);
  check(fs.existsSync(path.join(SRC, 'flags', iso.toLowerCase() + '.svg')), 'flag file: ' + iso);
  check(!!GEO.info[iso], 'geo info: ' + iso);
});
var counts = {};
['flag', 'shape', 'cap', 'capr', 'map'].forEach(function (k) { counts[k] = all.filter(function (i) { return G.eligible(k, i); }).length; });
console.log('eligible per kind:', JSON.stringify(counts));
console.log('not in capital questions:', all.filter(function (i) { return !G.eligible('cap', i); }).map(function (i) { return G.country(i).name; }).join(', '));
check(counts.flag === 193 && counts.shape >= 150 && counts.map === 192 && counts.cap >= 160, 'eligibility counts');

/* every question for every country, every kind, every difficulty, several seeds */
var made = 0;
['flag', 'shape', 'cap', 'capr', 'map'].forEach(function (kind) {
  ['easy', 'medium', 'hard'].forEach(function (diff) {
    all.forEach(function (iso, n) {
      if (!G.eligible(kind, iso)) { return; }
      for (var s = 0; s < 4; s++) {
        var q = G.makeQuestion(kind, iso, diff, rngOf(n * 31 + s * 7 + 1)), tag = kind + '/' + diff + '/' + iso;
        made++;
        check(q.options.length === 4 && q.ids.length === 4, '4 options ' + tag, JSON.stringify(q.options));
        check(q.ids[q.correct] === iso, 'correct index ' + tag);
        var seen = {}, dup = false;
        q.options.forEach(function (o) { var k = G.norm(o); if (!o || seen[k]) { dup = true; } seen[k] = 1; });
        check(!dup, 'options distinct ' + tag, q.options.join(' | '));
        q.ids.forEach(function (d, i) {
          if (i === q.correct) { return; }
          var me = G.country(iso), o = G.country(d);
          if (kind === 'flag') { check(!(G.SAME_FLAG.some(function (p) { return p.indexOf(iso) >= 0 && p.indexOf(d) >= 0; })), 'identical flags not together ' + tag); }
          if (kind === 'cap') { check(me.capitals.map(G.norm).indexOf(G.norm(o.capital)) < 0 && !o.unclear, 'wrong capital is not a capital of the subject ' + tag, o.capital); }
          if (kind === 'capr') { check(o.capitals.map(G.norm).indexOf(G.norm(me.capital)) < 0, 'city is not a capital of a wrong country ' + tag); }
          if (kind === 'map') {
            var v = G.mapView(iso);
            if (v.marker) {
              var A = GEO.info[iso], B = GEO.info[d], dd = Math.sqrt(Math.pow(A.c[0] - B.c[0], 2) + Math.pow(A.c[1] - B.c[1], 2));
              check(dd >= v.r * 4.5 && A.nb.indexOf(d) < 0, 'ring question: wrong answer far from the ring ' + tag, G.country(d).name + ' ' + dd.toFixed(1));
            }
          }
        });
      }
    });
  });
});
console.log('questions generated and checked:', made);

/* hard flag questions really use look-alikes, easy ones avoid them */
var q1 = G.makeQuestion('flag', 'IE', 'hard', rngOf(5));
check(q1.ids.filter(function (d) { return G.flagMates('IE').indexOf(d) >= 0; }).length >= 2, 'hard: look-alike flags', q1.options.join(' | '));
var q2 = G.makeQuestion('flag', 'IE', 'easy', rngOf(5));
check(q2.ids.filter(function (d) { return G.flagMates('IE').indexOf(d) >= 0; }).length === 0, 'easy: no look-alike flags', q2.options.join(' | '));
var q3 = G.makeQuestion('map', 'CZ', 'hard', rngOf(9));
check(q3.ids.filter(function (d) { return GEO.info.CZ.nb.indexOf(d) >= 0; }).length >= 2, 'hard map: neighbours', q3.options.join(' | '));
var q4 = G.makeQuestion('capr', 'FR', 'easy', rngOf(9));
check(q4.ids.every(function (d) { return d === 'FR' || G.country(d).region !== 'europe'; }), 'easy: other parts of the world', q4.options.join(' | '));

/* rounds */
G.TYPES.forEach(function (type) {
  G.REGIONS.forEach(function (region) {
    G.DIFFS.forEach(function (diff) {
      var r = G.makeRound({ type: type, region: region, diff: diff, rng: rngOf(77), count: 10 }), tag = type + '/' + region + '/' + diff;
      var isos = r.map(function (q) { return q.iso; });
      check(r.length === Math.min(10, G.poolSize(type, region)), 'round length ' + tag, String(r.length));
      check(isos.filter(function (x, i) { return isos.indexOf(x) === i; }).length === r.length, 'no country twice ' + tag);
      if (region !== 'world') { check(r.every(function (q) { return G.country(q.iso).region === region; }), 'region respected ' + tag); }
      check(r.every(function (q) { return G.TYPE_KINDS[type].indexOf(q.kind) >= 0; }), 'kinds match type ' + tag);
      if (diff === 'easy' && region === 'world') { check(r.every(function (q) { return G.country(q.iso).tier === 0; }), 'easy = well-known countries ' + tag); }
    });
  });
});
var d1 = JSON.stringify(G.makeRound({ type: 'mix', diff: 'medium', region: 'world', rng: rngOf(123), daily: true }));
var d2 = JSON.stringify(G.makeRound({ type: 'mix', diff: 'medium', region: 'world', rng: rngOf(123), daily: true }));
var d3 = JSON.stringify(G.makeRound({ type: 'mix', diff: 'medium', region: 'world', rng: rngOf(124), daily: true }));
check(d1 === d2, 'daily round is deterministic'); check(d1 !== d3, 'another day = another round');
var kindsInDaily = JSON.parse(d1).map(function (q) { return q.kind; });
check(['flag', 'shape', 'map'].every(function (k) { return kindsInDaily.indexOf(k) >= 0; }), 'daily mixes kinds', kindsInDaily.join(','));

/* weak spots come back more often */
var hits = 0, N = 300;
for (var i = 0; i < N; i++) { if (G.makeRound({ type: 'flag', diff: 'hard', region: 'world', rng: rngOf(1000 + i), weak: { TD: 3 } }).some(function (q) { return q.iso === 'TD'; })) { hits++; } }
var hits0 = 0;
for (i = 0; i < N; i++) { if (G.makeRound({ type: 'flag', diff: 'hard', region: 'world', rng: rngOf(1000 + i) }).some(function (q) { return q.iso === 'TD'; })) { hits0++; } }
check(hits > hits0 * 3, 'weak country returns more often', hits + ' vs ' + hits0);

/* borders (owner's decision, both languages): Crimea is part of Russia; Russia and Ukraine are outline questions */
check(GEO.pov === 'RUS', 'map data records its borders choice (pov RUS)', String(GEO.pov));
['RU', 'UA'].forEach(function (iso) {
  check(!!GEO.shapes[iso] && G.eligible('shape', iso) && G.eligible('map', iso), iso + ' has an outline and is asked in outline and map questions');
  var seen = 0;
  for (var s = 0; s < 200; s++) { if (G.makeRound({ type: 'shape', diff: 'hard', region: 'europe', rng: rngOf(500 + s) }).some(function (q) { return q.iso === iso; })) { seen++; } }
  check(seen > 20, iso + ' comes up in European outline rounds', seen + ' of 200');
});
(function () {
  /* the map's own projection (tools/build_geo.js: Miller, rotated 11° west, 2000 px wide, cut at 84°N) */
  var K = GEO.w / (2 * Math.PI), raw = function (lat) { return 1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * lat * Math.PI / 180)); };
  function proj(ll) { return [GEO.w / 2 + K * (ll[0] - 11) * Math.PI / 180, K * (raw(84) - raw(ll[1]))]; }
  function rings(d) {
    return d.split('M').filter(Boolean).map(function (part) {
      var n = part.match(/-?\d+(?:\.\d+)?/g).map(Number), pts = [[n[0], n[1]]], i;
      for (i = 2; i + 1 < n.length; i += 2) { pts.push([pts[pts.length - 1][0] + n[i], pts[pts.length - 1][1] + n[i + 1]]); }
      return pts;
    });
  }
  function inside(iso, ll) {
    var p = proj(ll), d = '', k, i, j, r, c = false;
    for (k = 0; k < GEO.land.length; k++) { if (GEO.land[k][0] === iso) { d += GEO.land[k][1]; } }
    rings(d).forEach(function (r) {
      for (i = 0, j = r.length - 1; i < r.length; j = i++) {
        if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < (r[j][0] - r[i][0]) * (p[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) { c = !c; }
      }
    });
    return c;
  }
  check(inside('FR', [2.35, 48.86]) && !inside('FR', [13.4, 52.5]), 'map point test works (Paris in France, Berlin not)');
  [['Simferopol', [34.10, 44.95]], ['Sevastopol', [33.52, 44.60]], ['Kerch', [36.47, 45.36]]].forEach(function (t) {
    check(inside('RU', t[1]) && !inside('UA', t[1]), t[0] + ' (Crimea) is inside Russia on the map');
  });
  check(inside('UA', [30.52, 50.45]) && inside('UA', [30.73, 46.48]) && !inside('RU', [30.52, 50.45]), 'Kyiv and Odesa are inside Ukraine on the map');
})();

/* pack merge */
if (!EN) {
/* pack merge */
var used = G.applyPack({ version: 1, items: [
  { iso: 'KZ', name: 'Казахстан', capital: 'Новая Столица', population: 21000000, region: 'asia' },
  { iso: 'FR', name: 'France', capital: 'Paris', population: 68000000 },           /* not Russian: ignored field by field */
  { iso: 'DE', name: 'Q183', capital: null, population: -5 },
  { iso: 'XX', name: 'Нетландия', capital: 'Нет', population: 1 },                 /* unknown code */
  { iso: 'IT', name: 'Италия', capital: 'Рим', capitalUnclear: true, population: 59000000 },
  { iso: 'ES', name: 'Италия', capital: 'Мадрид', population: 48000000 }           /* duplicate name */
] }, 'hub');
check(used === 5, 'pack: known codes used', String(used));
check(G.country('KZ').capital === 'Новая Столица' && G.country('KZ').capitals.indexOf('Астана') >= 0, 'pack capital wins, the old one is kept as a non-distractor');
check(G.country('FR').name === 'Франция' && G.country('FR').capital === 'Париж', 'non-Russian values ignored');
check(G.country('DE').name === 'Германия' && G.country('DE').pop > 1e7, 'junk values ignored');
check(G.country('XX') === null, 'unknown code ignored');
check(!G.eligible('cap', 'IT'), 'capitalUnclear respected');
check(G.country('ES').name === 'Испания', 'duplicate name rejected');
check(G.source() === 'hub', 'source = hub');
check(G.applyPack({ version: 2, items: [{ iso: 'FR', name: 'Галлия' }] }, 'hub') === 0 && G.country('FR').name === 'Франция', 'other pack version ignored');
check(G.applyPack(ctx.GEO_COUNTRIES, 'bundled') === 0 && G.source() === 'bundled', 'bundled source');
/* the example pack shape of the hub (no region, no capitals) is accepted too */
check(G.applyPack({ version: 1, items: [{ id: 'Q142', iso: 'FR', name: 'Франция', capital: 'Париж', population: 68000000, area: 643801, flag: 'https://x' }] }, 'cache') === 1 && G.source() === 'cache', 'example pack shape accepted');
} else {
  /* English: name_en / capital_en / capitals_en from the pack; Russian-only items change only the population */
  var usedEn = G.applyPack({ version: 1, items: [
    { iso: 'KZ', name: 'Казахстан', name_en: 'Kazakhstan', capital: 'Астана', capital_en: 'New Capital', population: 21000000, region: 'asia' },
    { iso: 'FR', name: 'Франция', capital: 'Париж', population: 68000000 },                          /* no English: kept */
    { iso: 'DE', name: 'Германия', name_en: 'Q183', capital_en: 'Берлин', population: -5 },             /* junk: ignored */
    { iso: 'XX', name_en: 'Nowhere', capital_en: 'None', population: 1 },
    { iso: 'IT', name: 'Италия', name_en: 'Italy', capital_en: 'Rome', capitalUnclear: true, population: 59000000 },
    { iso: 'ES', name: 'Испания', name_en: 'Italy', capital_en: 'Madrid', population: 48000000 },       /* duplicate name */
    { iso: 'ST', name_en: 'São Tomé and Príncipe', capital_en: 'São Tomé', capitals_en: ['São Tomé', 'Sao Tome'], population: 220000 }
  ] }, 'hub');
  check(usedEn === 6, 'en pack: known codes used', String(usedEn));
  check(G.country('KZ').capital === 'New Capital' && G.country('KZ').capitals.indexOf('Astana') >= 0, 'en: pack capital wins, the old one is kept');
  check(G.country('FR').name === 'France' && G.country('FR').capital === 'Paris', 'en: item without English keeps the bundled English');
  check(G.country('DE').name === 'Germany' && G.country('DE').capital === 'Berlin' && G.country('DE').pop > 1e7, 'en: junk values ignored');
  check(G.country('ES').name === 'Spain', 'en: duplicate name rejected');
  check(G.country('ST').capitals.indexOf('Sao Tome') >= 0 && G.norm('São Tomé') === G.norm('Sao Tome'), 'en: accents are folded for comparisons');
  check(G.applyPack(ctx.GEO_COUNTRIES, 'bundled') === 0 && G.country('FR').name === 'France', 'en: bundled source');
  check(!G.eligible('cap', 'MX') && !G.eligible('cap', 'KW') && G.eligible('cap', 'FR'), 'en: "Mexico City"-style capitals are not asked (the answer is in the question)');
}
G.init();

check(G.points(true, 1, 'easy') === 150 && G.points(true, 0, 'hard') === 200 && G.points(false, 1, 'hard') === 0, 'points');
console.log((fail ? 'FAILED ' : 'OK ') + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
