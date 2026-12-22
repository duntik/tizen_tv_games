// ES5 check: every script the TV runs must parse as ECMAScript 5.   node tests/test_es5.js  (npm install in tests/ once)
var acorn = require('acorn'), fs = require('fs'), path = require('path');
var files = ['engine.js', 'game.js', 'words.js', 'party.js', 'tvkit.js'], n = 0;
files.forEach(function (f) {
  var src = fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
  try { acorn.parse(src, { ecmaVersion: 5, sourceType: 'script' }); n++; console.log('  ok  ' + f + ' parses as ES5'); }
  catch (e) { console.error('FAIL: ' + f + ': ' + e.message); process.exit(1); }
});
var html = fs.readFileSync(path.join(__dirname, '..', '..', 'party', 'phone', 'index.html'), 'utf8');
var js = html.slice(html.indexOf('<script>') + 8, html.lastIndexOf('</script>'));
try { acorn.parse(js, { ecmaVersion: 5, sourceType: 'script' }); n++; console.log('  ok  party/phone/index.html script parses as ES5'); }
catch (e) { console.error('FAIL: phone page: ' + e.message); process.exit(1); }
var same = fs.readFileSync(path.join(__dirname, '..', 'src', 'party.js'), 'utf8') === fs.readFileSync(path.join(__dirname, '..', '..', 'party', 'party.js'), 'utf8');
if (!same) { console.error('FAIL: src/party.js differs from party/party.js'); process.exit(1); }
n++; console.log('  ok  src/party.js is the hub\'s party.js 1.2.0');
console.log('\n' + n + ' checks passed');
