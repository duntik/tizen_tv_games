/* «Кодовые имена» engine tests in Node: ES5 parse of every source file (acorn, ecmaVersion 5), the bundled word
   lists, the clue checker, dealing, the turn rules, paging.   node tests/test_engine.js */
var fs = require('fs'), path = require('path');
var acornPath = [path.join(__dirname, 'node_modules', 'acorn'), 'acorn'].filter(function (p) {   /* tests/node_modules: npm install */
  try { require.resolve(p); return true; } catch (e) { return false; }
})[0];
var acorn = require(acornPath);
var SRC = path.join(__dirname, '..', 'src');
var ok = 0, bad = [];
function check(cond, label, extra) {
  if (cond) { ok++; } else { bad.push(label + (extra !== undefined ? ' -- ' + JSON.stringify(extra) : '')); console.log('  FAIL  ' + label, extra !== undefined ? extra : ''); }
}

/* ES5 */
['core.js', 'ui.js', 'play.js', 'main.js', 'words.js', 'party.js', 'tvkit.js'].forEach(function (f) {
  var code = fs.readFileSync(path.join(SRC, f), 'utf8'), err = null;
  try { acorn.parse(code, { ecmaVersion: 5 }); } catch (e) { err = e.message; }
  check(!err, 'ES5 parse: ' + f, err);
});

global.window = {};
var LANG = process.env.GAME_LANG === 'ru' ? 'ru' : 'en';
global.TV = { lang: LANG, L: function (ru, en) { return TV.lang === 'en' && en != null ? en : ru; } };
function T(ru, en) { return LANG === 'en' ? en : ru; }
console.log('language: ' + LANG);
eval(fs.readFileSync(path.join(SRC, 'words.js'), 'utf8').replace('var CN_WORDS', 'global.CN_WORDS'));
var CN = require(path.join(SRC, 'core.js'));
var mem = {};
CN.store = { get: function (k, d) { return mem.hasOwnProperty(k) ? JSON.parse(mem[k]) : d; }, set: function (k, v) { mem[k] = JSON.stringify(v); } };
CN.loadCfg();
CN.setData(CN.forLang(CN_WORDS), 'bundled');

/* data (of this run's language) */
check(CN.okData(CN.forLang(CN_WORDS)), 'bundled data passes okData');
check(CN_WORDS.en && CN_WORDS.en.sets.map(function (x) { return x.id; }).join() === CN_WORDS.sets.map(function (x) { return x.id; }).join(), 'English lists use the same set ids');
['classic', 'kids', 'newyear'].forEach(function (id) {
  check(CN_WORDS.en.words[id].every(function (w) { return /^[A-Za-z]+([- ][A-Za-z]+)?$/.test(w); }), 'English ' + id + ': Latin letters only');
});
var nC = CN.words('classic').length, nK = CN.words('kids').length, nF = CN.words('newyear').length;
check(nC >= 400, 'classic set has >= 400 words', nC);
check(nK >= 200, 'kids set has >= 200 words', nK);
check(nF >= (LANG === 'en' ? 100 : 150), 'New Year set has enough words', nF);
var fest = CN.set('newyear');
check(fest && fest.season === true, 'New Year set is seasonal');
check(fest && !/[,:]/.test(fest.sub) && fest.sub.indexOf(T('сюрприз', 'a surprise')) >= 0, 'New Year set description has no examples (surprise)', fest && fest.sub);
['classic', 'kids', 'newyear'].forEach(function (s) {
  var seen = {}, dup = [], long = [];
  CN.words(s).forEach(function (w) { var k = CN.norm(w); if (seen[k]) { dup.push(w); } seen[k] = 1; if (w.length > 16) { long.push(w); } });
  check(!dup.length, s + ': no duplicates', dup);
  check(!long.length, s + ': no card text over 16 characters', long);
});
var DOUBLE = LANG === 'en' ? ['bank', 'bat', 'bark', 'spring', 'pitch', 'seal', 'crane', 'mole', 'organ', 'trunk']
                           : ['ключ', 'коса', 'лук', 'кран', 'замок', 'молния', 'лист', 'мышь', 'ручка', 'норка'];
check(DOUBLE.every(function (w) { return CN.words('classic').indexOf(w) >= 0; }), 'classic has the classic double-meaning words');
var rude = LANG === 'en' ? /^(beer|wine|vodka|champagne|whisky|cigar|death|dead|corpse|murder|gun|pistol|bomb|grenade|poker|casino)$/
                         : /^(водк|пиво|вино$|шампанск|коньяк|сигар|смерт|труп|убий|пистолет|бомб|граната)/;
var all = CN.words('classic').concat(CN.words('kids'), CN.words('newyear')).filter(function (w) { return rude.test(CN.norm(w)); });
check(!all.length, 'no alcohol/weapons/death words in any list', all);

/* clue checks: the Russian checker (always tested), then the English one */
TV.lang = 'ru';
var board = ['ключ', 'кот', 'лук', 'снег', 'шар', 'кит', 'лев', 'Дед Мороз', 'мост', 'волна'];
function cc(t) { return CN.checkClue(t, board); }
check(cc('море').ok && cc('море').num === null, 'a free word is accepted without a number');
check(cc('море 3').ok && cc('море 3').num === 3 && cc('море 3').word === 'море', 'a typed number is parsed: «море 3»');
check(cc('океан ∞').num === -1 && cc('океан 0').num === -1, '∞ and 0 mean "no limit"');
check(cc('Волна').code === 'board' && !cc('Волна').canOverride, 'a board word is refused (no override)');
check(cc('волны').code === 'form' && !cc('волны').canOverride, 'a form of a board word is refused (no override)');
check(cc('ключик').code === 'root' && cc('ключик').canOverride, 'same root «ключик» -> warning with override');
check(cc('котёнок').code === 'root', 'same root «котёнок» (3-letter stem + suffix)');
check(cc('снеговик').code === 'root', 'a word containing a board word: «снеговик»');
check(cc('мороз').code === 'root', 'part of a two-word card: «мороз» vs «Дед Мороз»');
check(cc('лукавый').ok, 'different root with the same letters: «лукавый» is fine');
check(cc('китай').ok, '«китай» is fine next to «кит»');
check(cc('две волны').code === 'many', 'two words are refused');
check(cc('').code === 'empty' && cc('   ').code === 'empty', 'empty clue is refused');
check(cc('x1y').code === 'chars', 'digits inside a word are refused');
check(cc('рыба-пила').ok, 'a hyphenated word counts as one');
check(cc('«Море»').ok && cc('«Море»').word === 'море', 'quotes are ignored');
check(CN.clueError(cc('Волна')).indexOf('Волна') >= 0, 'error text names the board word');
TV.lang = 'en';
var boardEn = ['key', 'cat', 'pig', 'snow', 'ball', 'ice', 'wave', 'North Pole', 'bridge', 'bear'];
function ce(t) { return CN.checkClue(t, boardEn); }
check(ce('ocean 2').ok && ce('ocean 2').num === 2 && ce('ocean 2').word === 'ocean', 'en: «ocean 2» is accepted');
check(ce('Wave').code === 'board' && !ce('Wave').canOverride, 'en: a board word is refused');
check(ce('waves').code === 'form' && !ce('waves').canOverride, 'en: «waves» is a form of «wave» (refused)');
check(ce('keys').code === 'form' || ce('keys').code === 'root', 'en: «keys» vs «key»');
check(ce('kitten').ok, 'en: «kitten» is not «cat» (different word)');
check(ce('piglet').code === 'root' && ce('piglet').canOverride, 'en: «piglet» -> same-root warning with override');
check(ce('snowman').code === 'root', 'en: a word containing a board word: «snowman»');
check(ce('pole').code === 'root', 'en: part of a two-word card: «pole» vs «North Pole»');
check(ce('icy').code === 'root' || ce('icy').code === 'form', 'en: «icy» vs «ice»');
check(ce('category').ok, 'en: «category» is fine next to «cat»');
check(ce('bearable').code === 'root', 'en: «bearable» contains «bear» (warning)');
check(ce('two words').code === 'many', 'en: two words are refused');
check(/Wave/.test(CN.clueError(ce('Wave'))) && /board/.test(CN.clueError(ce('Wave'))), 'en: English error text names the board word', CN.clueError(ce('Wave')));
TV.lang = LANG;

/* dealing */
function sameRootPairs(words) {
  var out = [], i, j;
  for (i = 0; i < words.length; i++) { for (j = i + 1; j < words.length; j++) { if (CN.sameRoot(words[i], words[j])) { out.push(words[i] + '/' + words[j]); } } }
  return out;
}
var badDeal = [], badKey = [], pairs = [], firstR = 0;
['classic', 'kids', 'fest'].forEach(function (v) {
  for (var s = 0; s < 150; s++) {
    var d = CN.deal({ variant: v, recent: [], seed: s * 7 + 1, festMix: s % 2 === 0 });
    var uniq = {}; d.words.forEach(function (w) { uniq[CN.norm(w)] = 1; });
    if (d.words.length !== 25 || Object.keys(uniq).length !== 25) { badDeal.push(v + s); }
    var c = { r: 0, b: 0, n: 0, a: 0 }; d.key.forEach(function (k) { c[k]++; });
    if (c[d.first] !== 9 || c[CN.other(d.first)] !== 8 || c.n !== 7 || c.a !== 1) { badKey.push(v + s); }
    var p = sameRootPairs(d.words); if (p.length) { pairs.push(v + s + ':' + p.join(',')); }
    if (d.first === 'r') { firstR++; }
  }
});
check(!badDeal.length, '450 deals: always 25 different words', badDeal.slice(0, 5));
check(!badKey.length, '450 deals: key is 9 / 8 / 7 / 1', badKey.slice(0, 5));
check(!pairs.length, '450 deals: no same-root pairs on a board', pairs.slice(0, 5));
check(firstR > 150 && firstR < 300, 'the first team is random', firstR);
var fd = CN.deal({ variant: 'fest', recent: [], seed: 5, festMix: true });
var fset = {}; CN.words('newyear').forEach(function (w) { fset[w] = 1; });
var nfest = fd.words.filter(function (w) { return fset[w]; }).length;
check(nfest >= 14 && nfest <= 18, 'festive mix: about 16 festive words + classic ones', nfest);
var fd2 = CN.deal({ variant: 'fest', recent: [], seed: 5, festMix: false });
check(fd2.words.every(function (w) { return fset[w]; }), 'festive only: all 25 from the New Year set');
var kd = CN.deal({ variant: 'kids', recent: [], seed: 9 });
var kset = {}; CN.words('kids').forEach(function (w) { kset[w] = 1; });
check(kd.words.every(function (w) { return kset[w]; }), 'kids board uses only kids words');
check(CN.deal({ variant: 'classic', seed: 3, first: 'b' }).first === 'b', 'first team can be forced');
/* no repeats across recent games */
var recent = [], rep = 0, seenW = {};
for (var g = 0; g < 10; g++) {
  var dd = CN.deal({ variant: 'classic', recent: recent, seed: 100 + g });
  dd.words.forEach(function (w) { if (seenW[w]) { rep++; } seenW[w] = 1; });
  recent = dd.words.concat(recent).slice(0, 400);
}
check(rep === 0, '10 classic games in a row: no word repeats (recent list)', rep);
var kr = [], krep = 0, kseen = {};
for (g = 0; g < 8; g++) {
  var kk = CN.deal({ variant: 'kids', recent: kr, seed: 300 + g });
  kk.words.forEach(function (w) { if (kseen[w]) { krep++; } kseen[w] = 1; });
  kr = kk.words.concat(kr).slice(0, 400);
}
check(krep < 25, '8 kids games: repeats only once the set runs out', krep);
var fr = [], first5 = {}, frep = 0;
for (g = 0; g < 5; g++) {
  var ff = CN.deal({ variant: 'fest', recent: fr, seed: 500 + g, festMix: true });
  ff.words.forEach(function (w) { if (first5[w]) { frep++; } first5[w] = 1; });
  fr = ff.words.concat(fr).slice(0, 400);
}
check(frep === 0, '5 festive games: no repeats', frep);

/* rules */
function round(first) {
  var d = CN.deal({ variant: 'classic', seed: 42, first: first || 'r' });
  return CN.newRound(1, d, { r: 'a', b: 'b' }, 0);
}
function idx(R, color, skip) {
  for (var i = 0; i < 25; i++) { if (R.key[i] === color && !R.open[i] && (!skip || skip.indexOf(i) < 0)) { return i; } }
  return -1;
}
var R = round('r');
check(R.phase === 'clue' && R.turn === 'r', 'round starts with the first team giving a clue');
check(CN.pick(R, 0) === null, 'no picking before a clue');
CN.setClue(R, 'море', 2, 'a');
check(R.phase === 'guess' && R.left === 3, 'clue 2 -> 3 guesses allowed (number + 1)');
var r1 = CN.pick(R, idx(R, 'r'));
check(r1.own && !r1.endTurn && R.left === 2 && R.made === 1, 'own word: keep guessing');
check(CN.pick(R, r1.idx) === null, 'an open card cannot be picked again');
CN.pick(R, idx(R, 'r'));
var r3 = CN.pick(R, idx(R, 'r'));
check(r3.own && r3.endTurn && R.turn === 'b' && R.phase === 'clue', 'third own word with clue 2 -> turn ends (n+1 used up)');
check(CN.remaining(R, 'r') === 6, 'red has 6 left', CN.remaining(R, 'r'));
CN.setClue(R, 'лес', 1, 'b');
var r4 = CN.pick(R, idx(R, 'n'));
check(r4.color === 'n' && r4.endTurn && R.turn === 'r', 'neutral ends the turn');
CN.setClue(R, 'город', 3, 'a');
var r5 = CN.pick(R, idx(R, 'b'));
check(r5.color === 'b' && r5.endTurn && R.turn === 'b' && !r5.winner, 'enemy word ends the turn');
check(R.turns.length === 3 && R.turns[2].picks.length === 1, 'turn log keeps the picks');
CN.setClue(R, 'тьма', -1, 'b');
check(R.left === -1, '∞ clue: no limit');
var n = 0, rr;
while ((rr = CN.pick(R, idx(R, 'b'))) && !rr.winner && !rr.endTurn) { n++; }
check(rr && rr.winner === 'b' && rr.how === 'all' && R.phase === 'over', '∞ clue: blue finds all their agents and wins', rr);
var R2 = round('r');
CN.setClue(R2, 'x', 1, 'a');
var ra = CN.pick(R2, idx(R2, 'a'));
check(ra.winner === 'b' && ra.how === 'trap' && R2.phase === 'over', 'the trap card loses the game at once');
var R3 = round('r');
/* gift: red opens the last blue agent */
var last = idx(R3, 'b'), k;
for (k = 0; k < 25; k++) { if (R3.key[k] === 'b' && k !== last) { R3.open[k] = true; } }
CN.setClue(R3, 'y', 2, 'a');
var rg = CN.pick(R3, last);
check(rg.winner === 'b' && rg.how === 'gift', 'opening the other team\'s last agent makes them win');
var R4 = round('b');
CN.setClue(R4, 'z', 2, 'b');
CN.pick(R4, idx(R4, 'b'));
CN.endTurn(R4);
check(R4.turn === 'r' && R4.phase === 'clue' && R4.clue === null, 'end turn passes to the other team');
R4.variant = 'classic';
R4.winner = 'r'; R4.how = 'trap';
check(CN.howText(R4).indexOf(T('Убийца', 'Assassin')) >= 0, 'classic trap is called «Убийца» / Assassin', CN.howText(R4));
R4.variant = 'kids';
check(CN.howText(R4).indexOf(T('Ловушка', 'Trap')) >= 0, 'kids trap is called «Ловушка» / Trap');
var R5 = round('r');
CN.setClue(R5, 'вода', 3, 'a');
CN.pick(R5, idx(R5, 'r')); CN.pick(R5, idx(R5, 'r'));
var best = CN.bestClue(R5);
check(best && best.word === 'вода' && best.own === 2, 'best clue: two words in one turn', best);
var R6 = round('r'); R6.timer = 60;
CN.setClue(R6, 'a', 1, 'a', false, 1000);
check(R6.endsAt === 61000, 'turn timer deadline set on the clue');

/* paging */
var items = []; for (k = 0; k < 25; k++) { items.push(k); }
var p0 = CN.page(items, 0, 1);
check(p0.items.length === 6 && p0.pages === 5, '25 words + «Закончить ход» -> 6 per page + «Ещё», 5 pages', p0);
check(CN.page(items, 0, 0).items.length === 7, '25 words, no extras -> 7 per page + «Ещё»');
check(CN.page(items, 5, 1).page === 0, 'paging wraps around');
check(CN.page(items.slice(0, 7), 0, 1).pages === 1 && CN.page(items.slice(0, 7), 0, 1).items.length === 7, '7 words + 1 extra fit on one page');
check(CN.page(items.slice(0, 8), 0, 0).pages === 1, '8 words fit without extras');
check(CN.page(items.slice(0, 8), 0, 1).pages === 2, '8 words + 1 extra need two pages');

/* season */
check(CN.inSeason(new Date(2026, 11, 1)) && CN.inSeason(new Date(2027, 0, 15)) && !CN.inSeason(new Date(2026, 10, 30)) && !CN.inSeason(new Date(2027, 0, 16)), 'season is 1 Dec .. 15 Jan');
CN.cfg.fest = 'on'; window.CN_TODAY = '2026-06-01';
check(CN.festVisible(), 'festive «always» shows it in June');
CN.cfg.fest = 'off'; window.CN_TODAY = '2026-12-24';
check(!CN.festVisible(), 'festive «off» hides it on 24 Dec');
CN.cfg.fest = 'auto';
check(CN.festVisible(), 'festive «auto» on 24 Dec');

/* teams */
var tm = CN.randomTeams(['a', 'b', 'c', 'd', 'e'], CN.rng(1));
check(tm.r.length + tm.b.length === 5 && Math.abs(tm.r.length - tm.b.length) === 1, 'random teams are balanced', tm);

console.log('\n' + (ok + bad.length) + ' checks, ' + bad.length + ' failed');
bad.forEach(function (b) { console.log('   FAILED: ' + b); });
process.exit(bad.length ? 1 : 0);
