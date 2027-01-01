// The pictures of art.js: every SVG is well formed (tags balanced, ids unique, every url(#id) and #id reference
// defined in the same picture), the ships' proportions (n cells long), and the set sent to the phones stays small
// enough for one view (the hubs take 16 KB a view).   node tests/test_art.js
var Art = require('../src/art.js'), n = 0, bad = 0;
function check(c, label, extra) { n++; if (!c) { bad++; console.error('  FAIL ' + label + (extra !== undefined ? ' -- ' + extra : '')); } else { console.log('  ok   ' + label); } }
function wellFormed(name, s) {
  var stack = [], re = /<(\/?)([a-zA-Z][\w:-]*)([^>]*?)(\/?)>/g, m, ok = true;
  while ((m = re.exec(s))) {
    if (m[1]) { if (stack.pop() !== m[2]) { ok = false; break; } } else if (!m[4]) { stack.push(m[2]); }
  }
  check(ok && !stack.length, name + ': tags are balanced');
  var ids = (s.match(/ id="([^"]+)"/g) || []).map(function (x) { return x.slice(5, -1); }), seen = {}, dup = [];
  ids.forEach(function (i) { if (seen[i]) { dup.push(i); } seen[i] = 1; });
  check(!dup.length, name + ': ids are unique', dup.join(','));
  var refs = [];
  (s.match(/url\(#([\w-]+)\)/g) || []).forEach(function (x) { refs.push(x.slice(5, -1)); });
  (s.match(/href="#([\w-]+)"/g) || []).forEach(function (x) { refs.push(x.slice(x.indexOf('#') + 1, -1)); });
  var missing = refs.filter(function (r) { return !seen[r]; });
  check(!missing.length, name + ': every reference is defined', missing.join(','));
}
for (var k = 1; k <= 4; k++) {
  wellFormed('ship ' + k, Art.ship(k));
  wellFormed('wreck ' + k, Art.ship(k, 'wreck'));
  check(Art.ship(k).indexOf('viewBox="0 0 ' + (k * 100) + ' 100"') > 0, 'ship ' + k + ' is ' + k + ' cells long');
}
wellFormed('side view', Art.side());
wellFormed('fire', Art.fire()); wellFormed('splash', Art.splash()); wellFormed('smoke', Art.smoke());
wellFormed('caustic 0', Art.caustic(0)); wellFormed('caustic 1', Art.caustic(1)); wellFormed('compass', Art.compass());
wellFormed('phone sheet', Art.sheet());
var set = Art.phone(), size = JSON.stringify(set).length;
check(/^data:image\/svg\+xml,[^"\\\r\n]*$/.test(set.sheet), 'the phone set is one data:image/svg+xml URI without quotes, backslashes or line breaks');
check(size < 14000, 'the phone set fits one view with room to spare (' + size + ' bytes < 14000)');
check(set.key && set.size[0] === 400 && set.size[1] === 400, 'the phone set has a key and the sheet size');
['1', '2', '3', '4', 'x', 'o', 'k'].forEach(function (p) {
  var r = p.length === 1 && /\d/.test(p) ? set.ship[p] : set[p];
  check(r && r.length === 4 && r[0] + r[2] <= 400 && r[1] + r[3] <= 400, 'piece ' + p + ' lies on the sheet');
});
console.log('\n' + n + ' checks, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
