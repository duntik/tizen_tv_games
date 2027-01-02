// ES5 check: every script the TV loads (src/*.js, src/questions/*.js) must parse as ECMAScript 5 — the TV engine and the kit are kept
// conservative on purpose.   node tests/test_es5.js
// acorn: `npm install` in tests/ (package.json), else NODE_PATH, else /opt/node-tools or /opt/npm-tools.
var path = require('path'), fs = require('fs'), acorn = null;
[path.join(__dirname, 'node_modules', 'acorn'), 'acorn', '/opt/node-tools/node_modules/acorn', '/opt/npm-tools/node_modules/acorn']
  .some(function (m) { try { acorn = require(m); return true; } catch (e) { return false; } });
if (!acorn) { console.error('acorn not found: run `npm install` in tests/'); process.exit(2); }
var dir = path.join(__dirname, '..', 'src'), n = 0, bad = 0;
/* src/*.js and the question files in src/questions/ */
var files = fs.readdirSync(dir).filter(function (f) { return /\.js$/.test(f); }).sort()
  .concat(fs.readdirSync(path.join(dir, 'questions')).filter(function (f) { return /\.js$/.test(f); }).sort().map(function (f) { return 'questions/' + f; }));
files.forEach(function (f) {
  var src = fs.readFileSync(path.join(dir, f), 'utf8');
  try { acorn.parse(src, { ecmaVersion: 5, sourceType: 'script' }); n++; console.log('  ok  ' + f + ' parses as ES5'); }
  catch (e) { bad++; console.error('  FAIL ' + f + ': ' + e.message); }
});
console.log('\n' + (n + bad) + ' checks, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
