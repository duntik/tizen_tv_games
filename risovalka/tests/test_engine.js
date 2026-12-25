// Engine tests: node tests/test_engine.js
var fs = require('fs'), path = require('path'), vm = require('vm');
var ctx = { window: {} };
vm.createContext(ctx);
['engine.js', 'words.js'].forEach(function (f) { vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8'), ctx); });
var R = ctx.window.Riso, W = vm.runInContext('RISO_WORDS', ctx);
var n = 0;
function ok(c, name) { if (!c) { console.error('FAIL: ' + name); process.exit(1); } n++; console.log('  ok  ' + name); }

// matching: case, ё, spaces, hyphens, small typos
ok(R.judge('снеговик', 'Снеговик') === 'right', 'exact');
ok(R.judge('  СНЕГОВИК ', 'Снеговик') === 'right', 'case and spaces');
ok(R.judge('елка', 'Ёлка|Ель') === 'right', 'ё = е');
ok(R.judge('ель', 'Ёлка|Ель') === 'right', 'synonym after |');
ok(R.judge('гиппопотам', 'Бегемот|Гиппопотам') === 'right', 'long synonym');
ok(R.judge('снеговек', 'Снеговик') === 'right', 'one typo in an 8-letter word');
ok(R.judge('снеговк', 'Снеговик') === 'right', 'one missing letter');
ok(R.judge('снегоивк', 'Снеговик') === 'right', 'swapped neighbours count as one typo');
ok(R.judge('сногевак', 'Снеговик') === 'close', 'three typos: close, not right');
ok(R.judge('кот', 'Кит') === 'wrong', 'short words forgive nothing (кот ≠ кит)');
ok(R.judge('кит', 'Кит') === 'right', 'short exact');
ok(R.judge('дом', 'Слон') === 'wrong', 'different word');
ok(R.judge('воздушныйшар', 'Воздушный шар') === 'right', 'spaces do not matter');
ok(R.judge('воздушный-шар', 'Воздушный шар') === 'right', 'hyphens do not matter');
ok(R.judge('шар', 'Воздушный шар') === 'wrong', 'part of a phrase is not enough');
ok(R.judge('большой снеговик', 'Снеговик') === 'right', 'answer inside a longer guess');
ok(R.judge('холодильникк', 'Холодильник') === 'right', 'long word: two typos allowed');
ok(R.judge('холодилник', 'Холодильник') === 'right', 'long word missing a letter');
ok(R.judge('холод', 'Холодильник') === 'wrong', 'a short prefix is not close');
ok(R.judge('холодиль', 'Холодильник') === 'close', 'most of the word is close');
ok(R.judge('', 'Кот') === 'wrong', 'empty guess');
ok(R.judge('санта клаус', 'Санта-Клаус') === 'right', 'hyphen vs space');

// hints
var w = 'Снеговик', order = R.hintOrder(w, function () { return 0.3; });
ok(order.length === 8, 'every letter can be revealed');
ok(R.hintsDue(w, 0.1) === 0 && R.hintsDue(w, 0.5) === 1 && R.hintsDue(w, 0.7) === 2 && R.hintsDue(w, 0.95) === 2, 'hints at 45% and 65%, max a third');
ok(R.hintsDue('Кит', 0.95) === 0, 'no hints for 3 letters');
var m = R.mask('Воздушный шар', [0]);
ok(m.length === 13 && m[0].open && m[0].ch === 'В' && m[9].gap && !m[1].open, 'mask keeps word gaps');
var m2 = R.mask('Хот-дог', []);
ok(m2[3].sign && m2[3].open, 'hyphen is shown');

// scoring
ok(R.guessPoints(0, true) === 350 && R.guessPoints(1, false) === 100 && R.guessPoints(0.5, false) === 200, 'guess points by speed');
ok(R.artistPoints(0, 3) === 0 && R.artistPoints(2, 3) === 80 && R.artistPoints(3, 3) === 180, 'artist points');

// word lists
function uniq(list) { var s = {}, d = 0; list.forEach(function (e) { var k = R.norm(R.shown(e)); if (s[k]) d++; s[k] = 1; }); return d === 0; }
ok(W.base.length >= 400 && uniq(W.base), 'base list: ' + W.base.length + ' unique entries (≥ 400)');
ok(W.kids.length >= 150 && uniq(W.kids), 'kids list: ' + W.kids.length + ' (≥ 150)');
ok(W.ny.length >= 80 && uniq(W.ny), 'New Year list: ' + W.ny.length + ' (≥ 80)');
ok(W.phrases.length >= 100 && W.nyPhrases.length >= 40 && W.kidsPhrases.length >= 40, 'phrases for the chain game');
ok(R.pool(W, 'mix').length >= 600, 'mix pool deduplicated: ' + R.pool(W, 'mix').length);
var all = [].concat(W.base, W.kids, W.ny, W.phrases, W.kidsPhrases, W.nyPhrases);
ok(all.every(function (e) { return R.shown(e).length <= 40; }), 'every entry fits on a phone line (≤ 40 chars)');
var banned = /(пиво|(^|[^а-я])вино(?!град)|водк|шампанск|сигарет|пистолет|ружь|автомат|кровь|убий|смерт|черт|дурак)/i;
ok(!all.some(function (e) { return banned.test(e) && !/Водяной пистолет|Бессмертный/.test(e); }), 'nothing about alcohol, weapons, blood or rude words');

// deal: no repeats while possible
var used = {}, rng = (function () { var s = 7; return function () { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
var got = {};
for (var i = 0; i < 50; i++) { var three = R.deal(W.kids, used, rng, 3); three.forEach(function (e) { got[R.norm(R.shown(e))] = (got[R.norm(R.shown(e))] || 0) + 1; }); used[R.norm(R.shown(three[0]))] = true; }
ok(Object.keys(used).length === 50, 'chosen words are not offered again');

// chain plan: every player once per step, never twice on a chain
[3, 4, 7, 10].forEach(function (N) {
  [false, true].forEach(function (rnd) {
    var plan = R.chainPlan(N, rnd), good = true, s, c;
    for (s = plan.first; s <= plan.last; s++) {
      var seen = {};
      for (c = 0; c < N; c++) { var who = R.whoAt(plan, c, s); if (seen[who]) good = false; seen[who] = 1; if (R.chainOf(plan, who, s) !== c) good = false; }
    }
    for (c = 0; c < N; c++) { var on = {}; for (s = plan.first; s <= plan.last; s++) { var p = R.whoAt(plan, c, s); if (on[p]) good = false; on[p] = 1; } }
    ok(good, 'chain plan for ' + N + ' players' + (rnd ? ' (random start)' : ''));
  });
});
var p6 = R.chainPlan(10, false, 6);
ok(p6.len === 6 && p6.last === 5, 'chain length can be capped');
ok(R.kindAt(0) === 'text' && R.kindAt(1) === 'draw' && R.kindAt(2) === 'text', 'text, drawing, text…');
ok(R.plural(1, 'а', 'б', 'в') === 'а' && R.plural(3, 'а', 'б', 'в') === 'б' && R.plural(11, 'а', 'б', 'в') === 'в' && R.plural(22, 'а', 'б', 'в') === 'б', 'plural');
ok(R.inSeason(new Date(2026, 11, 1)) && R.inSeason(new Date(2027, 0, 15)) && !R.inSeason(new Date(2027, 0, 16)) && !R.inSeason(new Date(2026, 10, 30)), 'season 1 Dec – 15 Jan');

/* English lists (BRIEF3): words-en.js, kids = easy, base = medium, hard = tricky */
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'words-en.js'), 'utf8'), ctx);
var E = vm.runInContext('RISO_WORDS_EN', ctx);
ok(E.base.length >= 400 && uniq(E.base), 'English base: ' + E.base.length + ' unique entries');
ok(E.kids.length >= 120 && uniq(E.kids) && E.hard.length >= 100 && uniq(E.hard), 'English kids ' + E.kids.length + ', tricky ' + E.hard.length);
ok(E.ny.length >= 80 && E.phrases.length >= 100 && E.kidsPhrases.length >= 40 && E.nyPhrases.length >= 40, 'English festive words and phrases');
var eall = [].concat(E.base, E.kids, E.hard, E.ny, E.phrases, E.kidsPhrases, E.nyPhrases);
ok(eall.every(function (e) { return /^[A-Za-z0-9 ,'\-|]+$/.test(e) && R.shown(e).length <= 40; }), 'English entries: Latin only, fit on a phone line');
var ebanned = /\b(beer|wine|vodka|drunk|gun|pistol|rifle|knife fight|kill|blood|dead|sex|cigarette|bomb)\b/i;
ok(!eall.some(function (e) { return ebanned.test(e); }), 'English: nothing about alcohol, weapons, blood or rude words');
ok(R.pool(E, 'hard').length === E.hard.length && R.pool(E, 'mix').length >= 600, 'tricky pool and the English mix (' + R.pool(E, 'mix').length + ')');
ok(R.pool(W, 'hard').length === 0, 'the Russian lists have no tricky set (the TV hides it)');
ok(R.judge('lady bug', 'Ladybird|Ladybug') === 'right' && R.judge('ladybrd', 'Ladybird|Ladybug') === 'right', 'English synonyms and one typo');
ok(R.judge('cat', 'Bat') === 'wrong' && R.judge('elephan', 'Elephant') === 'right' && R.judge('big snowman', 'Snowman') === 'right', 'English matching');
ok(R.judge('colour', 'Color') === 'right' || R.judge('colour', 'Color') === 'close', 'British/American spelling is at least close');
console.log('\n' + n + ' checks passed');
