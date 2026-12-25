/* «Шпион» engine tests in Node: ES5 parse of every source file (acorn, ecmaVersion 5), the bundled data,
   round set-up, scoring, tallies, paging. Run: node tests/test_engine.js */
var fs = require('fs'), path = require('path');
var SRC = path.join(__dirname, '..', 'src');
var acornPath = [path.join(__dirname, 'node_modules', 'acorn'), 'acorn'].filter(function (p) {   /* tests/node_modules: npm install */
  try { require.resolve(p); return true; } catch (e) { return false; }
})[0];
var acorn = require(acornPath);
var n = 0, bad = 0;
function check(c, label, extra) { n++; if (!c) { bad++; console.log('  FAIL  ' + label + (extra !== undefined ? ' -- ' + JSON.stringify(extra) : '')); } else { console.log('  ok    ' + label); } }

['core.js', 'ui.js', 'play.js', 'main.js', 'locations.js'].forEach(function (f) {
  var code = fs.readFileSync(path.join(SRC, f), 'utf8'), err = null;
  try { acorn.parse(code, { ecmaVersion: 5 }); } catch (e) { err = e.message; }
  check(!err, f + ' parses as ES5', err);
});

/* minimal TV stub for core.js */
global.window = {};
var store = {};
var LANG = process.env.GAME_LANG === 'ru' ? 'ru' : 'en';
global.TV = {
  lang: LANG,
  L: function (ru, en) { return LANG === 'en' && en != null ? en : ru; },
  store: { get: function (k, f) { return k in store ? store[k] : f; }, set: function (k, v) { store[k] = v; } },
  rng: function (seed) { var a = typeof seed === 'number' ? seed : 7; return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; },
  shuffle: function (arr, r) { var a = arr.slice(); r = r || Math.random; for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; },
  pick: function (arr, r) { return arr[Math.floor((r || Math.random)() * arr.length)]; }
};
eval(fs.readFileSync(path.join(SRC, 'locations.js'), 'utf8') + '\nglobal.SPY_DATA = SPY_DATA;');
eval(fs.readFileSync(path.join(SRC, 'core.js'), 'utf8') + '\nglobal.Spy = Spy;');
Spy.loadCfg();
Spy.setData(Spy.forLang(SPY_DATA));
console.log('language: ' + LANG);

/* data: both languages are checked in every run; D = the language of this run */
var D = Spy.forLang(SPY_DATA), perSet = {};
var RU = SPY_DATA, EN = (function () { var l = TV.lang; TV.lang = 'en'; var e = Spy.forLang(SPY_DATA); TV.lang = l; return e; })();
check(EN && Spy.okData(EN) && EN.locations.length === RU.locations.length, 'English places: as many as Russian (' + (EN && EN.locations.length) + ')');
check(EN.locations.every(function (l) { return !/[А-Яа-яЁё]/.test(JSON.stringify(l)); }) && EN.kinds.every(function (k) { return /^[ -~]+$/.test(k.name); }), 'English places, roles and categories have no Cyrillic');
check(EN.sets.map(function (x) { return x.id; }).join() === RU.sets.map(function (x) { return x.id; }).join(), 'English sets use the same set ids');
check(EN.locations.every(function (l) { return l.roles.length >= 7 && new Set(l.roles).size === l.roles.length; }), 'English: 7+ different roles per place');
var enFestSet = EN.sets.filter(function (x) { return x.id === 'newyear'; })[0];
check(enFestSet && enFestSet.season && /surprise/i.test(enFestSet.sub) && !/,/.test(enFestSet.sub), 'English festive set: seasonal, description without examples', enFestSet);
var enBanned = /alcohol|drunk|beer|wine|vodka|champagne|mulled|\bbar\b|\bpub\b|casino|blood|murder|corpse|\bgun/i, enFlag = [];
EN.locations.forEach(function (l) { [l.name].concat(l.roles).forEach(function (t) { if (enBanned.test(t)) { enFlag.push(l.name + ': ' + t); } }); });
check(enFlag.length === 0, 'English: family-friendly (no alcohol / gore words)', enFlag);
var enSanta = EN.locations.filter(function (l) { return l.set === 'newyear' && /Santa|Father Christmas/.test(l.name); });
check(enSanta.length <= 3, 'English: most festive places are NOT about Santa (' + enSanta.length + ')');
check(Spy.okData(D), 'bundled data passes the game check');
check(D.locations.length >= 60 && D.locations.length <= 80, '60–80 locations (' + D.locations.length + ')');
D.locations.forEach(function (l) { perSet[l.set] = (perSet[l.set] || 0) + 1; });
check(perSet.newyear >= 10 && perSet.newyear <= 16, 'New Year set has 10–16 places (' + perSet.newyear + ')');
check(D.locations.every(function (l) { return l.roles.length >= 7; }), 'every location has 7+ roles (8 players get different roles)');
check(D.locations.every(function (l) { return Spy.kindName[l.kind]; }), 'every location has a known category (spy hint)');
var fest = RU.locations.filter(function (l) { return l.set === 'newyear'; }).map(function (l) { return l.name; });
var withSanta = fest.filter(function (n) { return /Дед|Санта/.test(n); });
check(withSanta.length <= 3, 'most New Year places are NOT about Дед Мороз/Санта (' + withSanta.length + ' of ' + fest.length + ')');
var bannedWords = /алкогол|пьян|водк|(^|[^а-яё])пив|(^|[^а-яё])вин(о|а)($|[^а-яё])|шампанск|глинтвейн|(^|[^а-яё])бар(е|а|у)?($|[^а-яё])|казино|(^|[^а-яё])кров|убий|труп/i;
var flagged = [];
RU.locations.forEach(function (l) { [l.name].concat(l.roles).forEach(function (t) { if (bannedWords.test(t)) { flagged.push(l.name + ': ' + t); } }); });
check(flagged.length === 0, 'family-friendly: no alcohol / gore words', flagged);

/* rounds */
var players = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];
for (var s = 1; s <= 30; s++) {
  var r = Spy.newRound({ players: players.slice(0, 3 + (s % 7)), sets: ['classic', 'life'], field: 18, spies: s % 2 ? 2 : 1, recent: [], rng: TV.rng(s) });
  var cnt = 3 + (s % 7);
  var ok = r.field.length === 18 && r.field.indexOf(r.loc) >= 0 && r.spies.length === (s % 2 && cnt >= 7 ? 2 : 1);
  var roles = Object.keys(r.roles).map(function (k) { return r.roles[k]; });
  ok = ok && roles.length === cnt - r.spies.length && Spy.byId[r.loc].roles.length >= roles.length && new Set(roles).size === roles.length;
  ok = ok && r.spies.every(function (x) { return !(x in r.roles); });
  var sorted = r.field.map(function (id) { return Spy.byId[id].name; });
  ok = ok && sorted.join() === sorted.slice().sort(function (a, b) { return a.localeCompare(b, LANG); }).join();
  if (!ok) { check(false, 'round seed ' + s, r); break; }
  if (s === 30) { check(true, '30 random rounds: field 18 with the secret place, spy count, distinct roles, alphabetical'); }
}
var r1 = Spy.newRound({ players: players.slice(0, 5), sets: ['kids'], field: 24, spies: 1, recent: [], rng: TV.rng(3) });
check(r1.field.length === 11, 'a small set: the field is the whole set (11 < 24)');
var recent = D.locations.filter(function (l) { return l.set === 'kids'; }).map(function (l) { return l.id; }).slice(0, 10);
var r2 = Spy.newRound({ players: players.slice(0, 5), sets: ['kids'], field: 12, spies: 1, recent: recent, rng: TV.rng(4) });
check(recent.indexOf(r2.loc) < 0, 'recently played places are avoided as the secret one');
var r3 = Spy.newRound({ players: players.slice(0, 6), sets: ['classic'], field: 12, spies: 2, recent: [], rng: TV.rng(5) });
check(r3.spies.length === 1, '2 spies asked but 6 players -> 1 spy');

/* scoring */
var roster = ['a', 'b', 'c', 'd'];
function eq(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
var x = Spy.scoreRound(roster, ['a'], { kind: 'caught', target: 'a', by: 'b' });
check(eq(x.gains, { a: 0, b: 2, c: 1, d: 1 }) && x.winner === 'civ', 'caught by accusation: accuser 2, others 1', x);
x = Spy.scoreRound(roster, ['a'], { kind: 'caught', target: 'a', by: null });
check(eq(x.gains, { a: 0, b: 1, c: 1, d: 1 }), 'caught in the final vote: 1 each');
x = Spy.scoreRound(roster, ['a'], { kind: 'wrong', target: 'c', by: 'b' });
check(eq(x.gains, { a: 4, b: 0, c: 0, d: 0 }) && x.winner === 'spies', 'innocent convicted: spy 4');
x = Spy.scoreRound(roster, ['a'], { kind: 'escaped' });
check(eq(x.gains, { a: 2, b: 0, c: 0, d: 0 }), 'spy escaped: 2');
x = Spy.scoreRound(roster, ['a'], { kind: 'guess', guesses: { a: true } });
check(eq(x.gains, { a: 4, b: 0, c: 0, d: 0 }), 'right guess: spy 4');
x = Spy.scoreRound(roster, ['a'], { kind: 'guess', guesses: { a: false } });
check(eq(x.gains, { a: 0, b: 1, c: 1, d: 1 }) && x.winner === 'civ', 'wrong guess: civilians 1 each');
x = Spy.scoreRound(roster, ['a', 'b'], { kind: 'guess', guesses: { a: false, b: true } });
check(eq(x.gains, { a: 2, b: 4, c: 0, d: 0 }), 'two spies, the second guesses right: 2 + 4');
x = Spy.scoreRound(roster, ['a', 'b'], { kind: 'caught', target: 'a', by: 'b' });
check(eq(x.gains, { a: 0, b: 2, c: 1, d: 1 }), 'two spies: the other spy scores as a civilian (incl. accuser bonus)');
x = Spy.scoreRound(roster, ['a', 'b'], { kind: 'escaped' });
check(eq(x.gains, { a: 2, b: 2, c: 0, d: 0 }), 'two spies escape: 2 each');
x = Spy.scoreRound(roster, ['a'], { kind: 'void' });
check(eq(x.gains, { a: 0, b: 0, c: 0, d: 0 }) && x.winner === null, 'void: nothing');

/* votes */
check(Spy.needYes(4, 1) === 4 && Spy.needYes(6, 2) === 5, 'unanimous with 1 spy, all but one with 2 spies');
check(Spy.tally({ a: 'b', c: 'b', d: 'a' }).top === 'b', 'tally: plurality');
check(Spy.tally({ a: 'b', b: 'a' }).top === null, 'tally: tie -> nobody');
check(Spy.tally({}).top === null, 'tally: no votes -> nobody');

/* paging */
var items = []; for (var i = 0; i < 18; i++) { items.push({ id: 'L:' + i, text: 'x' + i }); }
var p = Spy.page(items, 0, true);
check(p.pages === 3 && p.options.length === 8 && p.options[6].id === 'more' && p.options[7].id === 'cancel', '18 items: 3 pages of 6 + «Ещё» + «Отмена»');
p = Spy.page(items, 2, true);
check(p.options[0].id === 'L:12' && (LANG === 'en' ? /Back to the start/ : /К началу/).test(p.options[6].text), 'last page wraps to the start');
p = Spy.page(items.slice(0, 7), 0, true);
check(p.pages === 1 && p.options.length === 8, '7 items + «Отмена» fit one view');
p = Spy.page(items.slice(0, 8), 0, false);
check(p.pages === 1 && p.options.length === 8, '8 suspects fit one view without «Отмена»');
p = Spy.page(items.slice(0, 11), 1, false);
check(p.pages === 2 && p.options.length === 6, '11 suspects: second page has 5 + «Ещё»');

/* season */
function seasonAt(d, mode) { window.SPY_TODAY = d; Spy.cfg.fest = mode || 'auto'; return Spy.festVisible(); }
check(seasonAt('2026-12-01') && seasonAt('2026-12-31') && seasonAt('2027-01-15'), 'season: 1 Dec … 15 Jan');
check(!seasonAt('2026-11-30') && !seasonAt('2027-01-16') && !seasonAt('2026-07-01'), 'out of season: 30 Nov, 16 Jan, July');
check(seasonAt('2026-07-01', 'on') && !seasonAt('2026-12-24', 'off'), 'setting: always / off');

console.log('\n' + n + ' checks, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
