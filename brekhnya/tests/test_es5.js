// ES5 check: every TV script must parse as ECMAScript 5.   node tests/test_es5.js
// acorn: from NODE_PATH, else /opt/node-tools or /opt/npm-tools (preinstalled on the build machine).
var path = require('path'), fs = require('fs'), acorn = null;
['acorn', '/opt/node-tools/node_modules/acorn', '/opt/npm-tools/node_modules/acorn'].some(function (m) { try { acorn = require(m); return true; } catch (e) { return false; } });
if (!acorn) { console.error('acorn not found'); process.exit(2); }
var dir = path.join(__dirname, '..', 'src'), n = 0, bad = 0;
fs.readdirSync(dir).filter(function (f) { return /\.js$/.test(f); }).forEach(function (f) {
  var src = fs.readFileSync(path.join(dir, f), 'utf8');
  try { acorn.parse(src, { ecmaVersion: 5, sourceType: 'script' }); n++; console.log('  ok  ' + f + ' parses as ES5'); }
  catch (e) { bad++; console.error('  FAIL ' + f + ': ' + e.message); }
});
console.log('\n' + (n + bad) + ' checks, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
