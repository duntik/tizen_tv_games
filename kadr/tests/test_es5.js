// ES5 check: every game script must parse as ECMAScript 5. node tests/test_es5.js (needs `npm install` in tests/)
var acorn = require('acorn'), fs = require('fs'), path = require('path');
var files = ['engine.js', 'films.js', 'films-en.js', 'game.js', 'party.js'], n = 0;
files.forEach(function (f) {
  var src = fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
  try { acorn.parse(src, { ecmaVersion: 5, sourceType: 'script' }); n++; console.log('  ok  ' + f + ' parses as ES5'); }
  catch (e) { console.error('FAIL: ' + f + ': ' + e.message); process.exit(1); }
});
/* the version on the «About» screen (VERSION in game.js) must be the one in game.json */
var meta = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'game.json'), 'utf8'));
var m = /var VERSION = '([^']+)'/.exec(fs.readFileSync(path.join(__dirname, '..', 'src', 'game.js'), 'utf8'));
if (!m || m[1] !== meta.version) { console.error('FAIL: game.js VERSION ' + (m && m[1]) + ' != game.json ' + meta.version); process.exit(1); }
n++; console.log('  ok  game.js VERSION = game.json version (' + meta.version + ')');
console.log('\n' + n + ' checks passed');
