/* node tests/engine_check.js — sanity of the bundled data and the pair engine */
var fs = require('fs'), vm = require('vm'), path = require('path');
var src = path.join(__dirname, '..', 'src');
var ctx = {}; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(src, 'data.js'), 'utf8') + ';this.HL_BUNDLED=HL_BUNDLED;', ctx);
vm.runInContext(fs.readFileSync(path.join(src, 'engine.js'), 'utf8') + ';this.HL=HL;', ctx);
var D = ctx.HL_BUNDLED, HL = ctx.HL, fails = 0;
function ok(c, m) { if (!c) { fails++; console.log('FAIL ' + m); } }
function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
var total = 0;
D.categories.forEach(function (c) {
  ok(HL.checkCategory(c) === '', c.id + ' shape: ' + HL.checkCategory(c));
  ok(HL.cleanCategory(c).items.length === c.items.length, c.id + ' has junk/duplicate items: ' + (c.items.length - HL.cleanCategory(c).items.length));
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
});
console.log('total items', total);
for (var s = 0; s < 500; s++) {
  var p = HL.plan(D.categories, rng(s), 10);
  ok(p.length === 10, 'plan ' + s + ' has ' + p.length);
  var ids = {}; p.forEach(function (x) { ok(!ids[x.cat.id + x.b.id], 'plan repeat'); ids[x.cat.id + x.b.id] = 1; });
}
var p1 = HL.plan(D.categories, rng(5), 10), p2 = HL.plan(D.categories, rng(5), 10);
ok(JSON.stringify(p1.map(function (x) { return x.b.id; })) === JSON.stringify(p2.map(function (x) { return x.b.id; })), 'plan deterministic');
[[1429e6,'people','1,43 млрд человек'],[146e6,'people','146 млн человек'],[84e6,'people','84 млн человек'],[26.5e6,'people','26,5 млн человек'],[5.9e6,'people','5,9 млн человек'],[1.37e6,'people','1,37 млн человек'],[390000,'people','390 тыс. человек'],[39000,'people','39 тыс. человек'],[17098246,'km2','17,1 млн км²'],[9984670,'km2','9,98 млн км²'],[357588,'km2','357 588 км²'],[61,'km2','61 км²'],[8849,'m','8 849 м'],[74,'km','74 км'],[1968,'year','1968 год']].forEach(function (t) {
  ok(HL.text(t[0], t[1]).replace(/\u00a0/g, " ") === t[2], 'fmt ' + t[2] + ' got ' + HL.text(t[0], t[1]));
});
console.log(fails ? fails + ' FAILED' : 'engine OK');
process.exit(fails ? 1 : 0);
