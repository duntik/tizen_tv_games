// ES5 check: every TV script must parse as ECMAScript 5.   node tests/test_es5.js  (acorn from ../whoami/tests/node_modules)
var path = require('path'), fs = require('fs'), acorn;
try { acorn = require('acorn'); } catch (e) { acorn = require(path.join(__dirname, '..', '..', 'whoami', 'tests', 'node_modules', 'acorn')); }
var files = ['themes.js', 'engine.js', 'ui.js', 'play.js', 'main.js', 'party.js', 'tvkit.js'], n = 0;
files.forEach(function (f) {
  var src = fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
  try { acorn.parse(src, { ecmaVersion: 5, sourceType: 'script' }); n++; console.log('  ok  ' + f + ' parses as ES5'); }
  catch (e) { console.error('FAIL: ' + f + ': ' + e.message); process.exit(1); }
});
console.log('\n' + n + ' checks passed');
