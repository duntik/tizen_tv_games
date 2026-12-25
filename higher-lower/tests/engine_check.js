/* node tests/engine_check.js [en|ru] — sanity of the bundled data and the pair engine, in the TV language
   given (English by default: the TV starts in English). */
var fs = require('fs'), vm = require('vm'), path = require('path');
var src = path.join(__dirname, '..', 'src');
var LANG = process.argv[2] === 'ru' ? 'ru' : 'en', EN = LANG === 'en';
console.log('language:', LANG);
var ctx = { TV: { lang: LANG } }; ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(src, 'data-en.js'), 'utf8') + ';this.HL_EN=HL_EN;', ctx);
vm.runInContext(fs.readFileSync(path.join(src, 'data.js'), 'utf8') + ';this.HL_BUNDLED=HL_BUNDLED;this.HL_NEWYEAR=HL_NEWYEAR;', ctx);
vm.runInContext(fs.readFileSync(path.join(src, 'engine.js'), 'utf8') + ';this.HL=HL;', ctx);
var HL = ctx.HL, fails = 0;
/* what the game shows: the bundled sets in the TV language (HL.localizeSet, as game.js does) */
var D = HL.localizeSet(ctx.HL_BUNDLED), NY = HL.localizeSet(ctx.HL_NEWYEAR);
function ok(c, m) { if (!c) { fails++; console.log('FAIL ' + m); } }
function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
var total = 0;
function checkCat(c, latinOk) {
  ok(HL.checkCategory(c) === '', c.id + ' shape: ' + HL.checkCategory(c));
  if (latinOk) {                     /* festive songs keep their original Latin titles: check ids / names / values only */
    var ids = {}, names = {};
    c.items.forEach(function (it) {
      ok(typeof it.id === 'string' && !ids[it.id] && typeof it.name === 'string' && it.name && !names[it.name] && typeof it.v === 'number' && isFinite(it.v) && (c.gap.mode !== 'ratio' || it.v > 0), c.id + ' junk/duplicate item ' + it.name);
      ids[it.id] = names[it.name] = 1;
    });
  } else {
    ok(HL.cleanCategory(c).items.length === c.items.length, c.id + ' has junk/duplicate items: ' + (c.items.length - HL.cleanCategory(c).items.length));
  }
  total += c.items.length;
  var lens = [], ups = 0, n = 0, obvious = 0;
  for (var s = 0; s < 300; s++) {
    var r = rng(s * 7919 + 1), run = HL.run([c], r, {}), seen = {}, k = 0, x;
    while ((x = run.next(HL.levelFor(k, r)))) {
      ok(HL.fair(c, x.a, x.b), c.id + ' unfair pair ' + x.a.name + ' / ' + x.b.name);
      if (x.fresh) { ok(!seen[x.a.id], 'repeat a'); seen[x.a.id] = 1; }
      ok(!seen[x.b.id], c.id + ' repeat ' + x.b.name); seen[x.b.id] = 1;
      if (x.b.v > x.a.v) { ups++; } n++; k++;
    }
    lens.push(k);
  }
  lens.sort(function (a, b) { return a - b; });
  console.log(c.id + ': ' + c.items.length + ' items, max streak min/median ' + lens[0] + '/' + lens[150] + ', "higher" share ' + (ups / n).toFixed(2));
  ok(lens[0] >= 10, c.id + ' can run out before 10');
  ok(ups / n > 0.4 && ups / n < 0.6, c.id + ' answer balance');
  /* every festive item can be asked at all (has at least one fair partner).
     (Not enforced for the 0.1 set: Монако and Сан-Марино in country_pop have none and are simply never asked.) */
  if (latinOk) c.items.forEach(function (it) {
    ok(c.items.some(function (o) { return HL.fair(c, it, o); }), c.id + ' item without a fair partner: ' + it.name);
  });
}
D.categories.forEach(checkCat);
console.log('total items', total);

/* ---- New Year themes (HL_NEWYEAR): same shape and rules, kept apart from the hub pack and the daily game */
var nyTotal = total;
ok(NY && NY.version === D.version && NY.categories.length >= 4, 'HL_NEWYEAR present, same version, >= 4 categories');
ok(NY.season && NY.season.from[0] === 12 && NY.season.from[1] === 1 && NY.season.to[0] === 1 && NY.season.to[1] === 15, 'season is 1 Dec - 15 Jan');
var allIds = {};
D.categories.forEach(function (c) { allIds[c.id] = 1; });
NY.categories.forEach(function (c) {
  ok(!allIds[c.id], c.id + ' clashes with a regular category id'); allIds[c.id] = 1;
  ok(c.items.length >= 30, c.id + ' has >= 30 items (' + c.items.length + ')');
  ok(Object.keys(c).sort().join() === Object.keys(D.categories[0]).sort().join(), c.id + ' has exactly the pack category keys');
  ok(HL.FMTS[c.fmt] === 1, c.id + ' fmt known to the engine');
  c.items.forEach(function (it) {
    if (EN) { ok(!/[А-Яа-яЁё]/.test(it.name + (it.sub || '')), c.id + ' English item with Russian text: ' + it.name); }
    else { ok(/[А-Яа-яЁё]/.test(it.name + (it.sub || '')), c.id + ' item without any Russian text: ' + it.name); }
  });
  checkCat(c, true);
});
console.log('new year items', total - nyTotal);
var visited = {};
for (var s2 = 0; s2 < 300; s2++) {                 /* «Всё новогоднее»: endless mix */
  var r2 = rng(s2 + 99), run2 = HL.run(NY.categories, r2, { mix: true, seg: 3 }), seen2 = {}, k2 = 0, x2, cats2 = {};
  while (k2 < 60 && (x2 = run2.next(HL.levelFor(k2, r2)))) {
    ok(HL.fair(x2.cat, x2.a, x2.b), 'mix unfair pair');
    ok(!seen2[x2.cat.id + x2.b.id], 'mix repeat ' + x2.b.name); seen2[x2.cat.id + x2.b.id] = 1;
    ok(!!NY.categories.filter(function (c) { return c === x2.cat; }).length, 'mix stays inside the festive themes');
    cats2[x2.cat.id] = 1; k2++;
  }
  ok(k2 === 60, 'mix runs 60 pairs');
  ok(Object.keys(cats2).length >= 3, 'mix visits at least 3 festive themes in 60 pairs');
  Object.keys(cats2).forEach(function (id) { visited[id] = (visited[id] || 0) + 1; });
}
NY.categories.forEach(function (c) { ok(visited[c.id] >= 250, 'mix reaches ' + c.id + ' in most runs (' + visited[c.id] + '/300)'); });
console.log('festive mix: theme visited in N of 300 runs', JSON.stringify(visited));
for (var s3 = 0; s3 < 300; s3++) {                 /* party plan on the festive mix */
  var p3 = HL.plan(NY.categories, rng(s3 + 7), 10);
  ok(p3.length === 10, 'festive plan ' + s3 + ' has ' + p3.length);
}
/* the daily game must not change with the season */
var d1 = HL.plan(D.categories, rng(123), 10).map(function (x) { return x.cat.id; });
ok(d1.every(function (id) { return id.indexOf('ny_') !== 0; }), 'daily plan uses no festive theme');
for (var s = 0; s < 500; s++) {
  var p = HL.plan(D.categories, rng(s), 10);
  ok(p.length === 10, 'plan ' + s + ' has ' + p.length);
  var ids = {}; p.forEach(function (x) { ok(!ids[x.cat.id + x.b.id], 'plan repeat'); ids[x.cat.id + x.b.id] = 1; });
}
var p1 = HL.plan(D.categories, rng(5), 10), p2 = HL.plan(D.categories, rng(5), 10);
ok(JSON.stringify(p1.map(function (x) { return x.b.id; })) === JSON.stringify(p2.map(function (x) { return x.b.id; })), 'plan deterministic');
var FMT_RU = [[-46,'temp','−46 °C'],[27,'temp','+27 °C'],[0,'temp','0 °C'],[-0.4,'temp','0 °C'],[80000,'kg','80 т'],[6000,'kg','6 000 кг'],[450,'kg','450 кг'],[3.5,'kg','3,5 кг'],[3,'kg','3 кг'],[1.2,'kg','1,2 кг'],[0.6,'kg','600 г'],[0.018,'kg','18 г'],[1429e6,'people','1,43 млрд человек'],[146e6,'people','146 млн человек'],[84e6,'people','84 млн человек'],[26.5e6,'people','26,5 млн человек'],[5.9e6,'people','5,9 млн человек'],[1.37e6,'people','1,37 млн человек'],[390000,'people','390 тыс. человек'],[39000,'people','39 тыс. человек'],[17098246,'km2','17,1 млн км²'],[9984670,'km2','9,98 млн км²'],[357588,'km2','357 588 км²'],[61,'km2','61 км²'],[8849,'m','8 849 м'],[74,'km','74 км'],[1968,'year','1968 год']];
var FMT_EN = [[-46,'temp','−46 °C'],[27,'temp','+27 °C'],[0,'temp','0 °C'],[80000,'kg','80 t'],[6000,'kg','6,000 kg'],[3.5,'kg','3.5 kg'],[0.6,'kg','600 g'],
  [1429e6,'people','1.43 billion people'],[146e6,'people','146 million people'],[26.5e6,'people','26.5 million people'],[1.37e6,'people','1.37 million people'],
  [390000,'people','390 thousand people'],[17098246,'km2','17.1 million km²'],[9984670,'km2','9.98 million km²'],[357588,'km2','357,588 km²'],[8849,'m','8,849 m'],
  [74,'km','74 km'],[1968,'year','1968'],[-776,'year','776 BC']];
(EN ? FMT_EN : FMT_RU).forEach(function (t) {
  ok(HL.text(t[0], t[1]).replace(/\u00a0/g, " ") === t[2], 'fmt ' + t[2] + ' got ' + HL.text(t[0], t[1]));
});
/* every visible text of the category is in the TV language */
D.categories.concat(NY.categories).forEach(function (c) {
  ['title', 'q', 'measure', 'hi', 'lo'].forEach(function (k) { ok(typeof c[k] === 'string' && /[А-Яа-яЁё]/.test(c[k]) === !EN, c.id + '.' + k + ' in ' + LANG + ': ' + c[k]); });
  if (c.asof) { ok(/[А-Яа-яЁё]/.test(c.asof) === !EN, c.id + '.asof in ' + LANG); }
});
if (EN) {
  /* a hub category without English texts is ignored in English; with them it replaces the bundled one */
  var raw = ctx.HL_BUNDLED.categories[2], ruOnly = JSON.parse(JSON.stringify(raw)), both = JSON.parse(JSON.stringify(raw));
  Object.keys(ruOnly).forEach(function (k) { if (/_en$/.test(k)) { delete ruOnly[k]; } });
  ruOnly.items.forEach(function (it) { delete it.name_en; delete it.sub_en; });
  var m1 = HL.merge(D, { version: 1, categories: [ruOnly] });
  ok(m1.fromHub === 0 && m1.rejected.length === 1 && m1.categories[2].title === 'Mountains', 'en: hub category without English is ignored, bundled English stays');
  both.items = both.items.filter(function (it) { return it.name_en; }).slice(0, 20);
  both.items.push({ id: 'x1', name: 'Гора', name_en: 'Гора', v: 1000 });
  var m2 = HL.merge(D, { version: 1, categories: [both] });
  ok(m2.fromHub === 1 && m2.categories[2].items.length === 20 && m2.categories[2].items[0].name === 'Everest', 'en: hub category with English replaces the bundled one, Cyrillic names dropped');
}
console.log(D.categories.length + ' categories, ' + NY.categories.length + ' festive');
console.log(fails ? fails + ' FAILED' : 'engine OK');
process.exit(fails ? 1 : 0);
