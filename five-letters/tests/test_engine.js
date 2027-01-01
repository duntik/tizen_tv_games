// Rules without the screen (src/engine.js) and an ES5 check of every script the TV loads.   node tests/test_engine.js
// acorn for the ES5 check: `npm install` in tests/ (package.json), else NODE_PATH, else /opt/node-tools or /opt/npm-tools.
var path = require('path'), fs = require('fs');
var E = require(path.join(__dirname, '..', 'src', 'engine.js'));
var n = 0, bad = 0;
function check(cond, label, extra) {
  if (cond) { n++; console.log('  ok  ' + label); } else { bad++; console.log('  FAIL ' + label + (extra !== undefined ? ' -- ' + JSON.stringify(extra) : '')); }
}

/* ------------------------------------------------------------- marking, any length */
function ref(guess, target) {            /* an independent implementation: count letters */
  var res = [], cnt = {}, i;
  for (i = 0; i < target.length; i++) { cnt[target[i]] = (cnt[target[i]] || 0) + 1; }
  for (i = 0; i < guess.length; i++) { if (guess[i] === target[i]) { res[i] = 'c'; cnt[guess[i]]--; } }
  for (i = 0; i < guess.length; i++) { if (!res[i]) { if (cnt[guess[i]] > 0) { res[i] = 'p'; cnt[guess[i]]--; } else { res[i] = 'a'; } } }
  return res.join('');
}
var seed = 7;
function rnd() { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }
var letters = 'abcde', same = 0, pairs = 0;
[4, 5, 6, 7, 8].forEach(function (len) {
  for (var k = 0; k < 800; k++) {
    var g = '', t = '';
    for (var i = 0; i < len; i++) { g += letters[Math.floor(rnd() * 5)]; t += letters[Math.floor(rnd() * 5)]; }
    pairs++;
    if (E.pattern(g, t) === ref(g, t)) { same++; }
  }
});
check(same === pairs, 'marking equals an independent implementation on ' + pairs + ' random pairs of 4-8 letters', pairs - same);
check(E.pattern('сосна', 'песня') === 'aacca', 'repeated letter: «сосна» against «песня» is a a c c a');
check(E.pattern('ааббвв', 'бавбав') === ref('ааббвв', 'бавбав') && E.pattern('ааббвв', 'бавбав') === 'pcpcpc', 'six Cyrillic letters with repeats: «ааббвв» against «бавбав» is p c p c p c');
check(E.pattern('abcdefgh', 'abcdefgh') === 'cccccccc', 'eight letters: the word itself is all green');
check(E.norm('Ёлка') === 'елка', 'ё is folded to е, case is lowered');

/* ------------------------------------------------------------- hard mode */
var rows = [{ guess: 'crane', marks: E.evaluate('crane', 'react') }];            // c:p r:p a:c n:a e:p
check(E.hardProblem('react', rows) === null, 'hard mode: the answer itself is allowed');
var p1 = E.hardProblem('bloat', rows);
check(p1 && p1.kind === 'place' && p1.pos === 2 && p1.ch === 'a', 'hard mode: a green letter must stay in place', p1);
var p2 = E.hardProblem('plaid', rows);
check(p2 && p2.kind === 'use', 'hard mode: yellow letters must be used again', p2);
check(E.hardProblem('trace', rows) === null, 'hard mode: every found letter used, green in place -> allowed');
var rows2 = [{ guess: 'eerie', marks: E.evaluate('eerie', 'melee') }];
var p3 = E.hardProblem('fence', rows2);
check(p3 && p3.kind === 'use' && p3.ch === 'e' && p3.count === 3, 'hard mode: a letter proven three times must be used three times', p3);
check(E.hardProblem('geese', rows2) === null || E.hardProblem('geese', rows2).kind === 'place', 'hard mode: counts and places are both checked');
check(E.hardProblem('abcd', []) === null, 'hard mode: nothing to respect on the first try');

/* ------------------------------------------------------------- the evil word */
var pool = ['crane', 'crate', 'trace', 'react', 'caret', 'cater', 'brave', 'grave', 'shove', 'stove', 'glove', 'drove'];
var st = E.evilStep(pool, 'crane');
var groups = {};
pool.forEach(function (w) { var k = E.pattern('crane', w); groups[k] = (groups[k] || 0) + 1; });
var biggest = Math.max.apply(null, Object.keys(groups).map(function (k) { return groups[k]; }));
check(st.pool.length === biggest, 'evil: keeps the biggest group (' + biggest + ' words)', st.pool);
check(st.pool.every(function (w) { return E.pattern('crane', w) === st.marks.join(''); }), 'evil: every word left fits the marks shown');
check(st.marks.join('') !== 'ccccc', 'evil: never gives in while other words fit');
var tie = E.evilStep(['ab', 'ba'], 'ab');
check(tie.marks.join('') === 'pp' && tie.pool.length === 1 && tie.pool[0] === 'ba', 'evil: on a tie it shows the pattern with fewer greens', tie);
var last = E.evilStep(['solo'], 'solo');
check(last.marks.join('') === 'cccc' && last.pool.length === 1, 'evil: one word left and guessed -> all green');
var rep = E.evilReplay(pool, ['crane', 'glove']);
var st2 = E.evilStep(E.evilStep(pool, 'crane').pool, 'glove');
check(rep.marks.length === 2 && rep.pool.join() === st2.pool.join(), 'evil: a saved game replays to the same pool');
/* playing always inside the pool corners the word: at most as many tries as words */
var p = pool.slice(), tries = 0, done = false;
while (!done && tries < 20) { var g2 = p[0]; var s2 = E.evilStep(p, g2); p = s2.pool; tries++; done = s2.marks.join('') === 'ccccc'; }
check(done && tries <= pool.length, 'evil: guessing words that still fit corners it (' + tries + ' tries)');

/* ------------------------------------------------------------- lists and picks */
var l = E.makeLists('t5', ['Ёжики'], 'abcdeabcdf', 5, ['xmasy']);
check(l.valid.abcde && l.valid.abcdf && l.valid['ежики'] && l.valid.xmasy && !l.valid.bcdea, 'lists: packed guesses, answers and extras are valid, nothing else');
var picks = E.pickDistinct(['a', 'b', 'c', 'd', 'e'], 4, rnd, ['a']);
check(picks.length === 4 && new Set(picks).size === 4, 'several words: the words on the boards are distinct', picks);

/* ------------------------------------------------------------- ES5 */
var acorn = null;
[path.join(__dirname, 'node_modules', 'acorn'), 'acorn', '/opt/node-tools/node_modules/acorn', '/opt/npm-tools/node_modules/acorn']
  .some(function (m) { try { acorn = require(m); return true; } catch (e) { return false; } });
if (!acorn) { console.log('  FAIL acorn not found: run `npm install` in tests/'); bad++; }
else {
  var dir = path.join(__dirname, '..', 'src');
  fs.readdirSync(dir).filter(function (f) { return /\.js$/.test(f); }).sort().forEach(function (f) {
    var src = fs.readFileSync(path.join(dir, f), 'utf8');
    try { acorn.parse(src, { ecmaVersion: 5, sourceType: 'script' }); check(true, f + ' parses as ES5'); }
    catch (e) { check(false, f + ' parses as ES5', e.message); }
  });
}
console.log('\n' + (n + bad) + ' checks, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
