// ES5 check: every game script must parse as ECMAScript 5. node tests/test_es5.js (needs `npm install` in tests/)
var acorn = require('acorn'), fs = require('fs'), path = require('path');
var files = ['engine.js', 'films.js', 'films-en.js', 'game.js', 'party.js'], n = 0;
files.forEach(function (f) {
  var src = fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
  try { acorn.parse(src, { ecmaVersion: 5, sourceType: 'script' }); n++; console.log('  ok  ' + f + ' parses as ES5'); }
  catch (e) { console.error('FAIL: ' + f + ': ' + e.message); process.exit(1); }
});
console.log('\n' + n + ' checks passed');
