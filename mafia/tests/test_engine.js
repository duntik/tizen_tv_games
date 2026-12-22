// «Мафия» — the rules without a browser: node tests/test_engine.js
var path = require('path');
global.MAFIA_THEMES = require(path.join(__dirname, '..', 'src', 'themes.js'));
var M = require(path.join(__dirname, '..', 'src', 'engine.js'));
var n = 0;
function check(c, name) { if (!c) { throw new Error('FAIL: ' + name); } n++; console.log('  ok  ' + name); }
function rng(seed) { var a = seed || 7; return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ---- presets
for (var p = M.MIN; p <= M.MAX; p++) {
  ['classic', 'sport'].forEach(function (kind) {
    var c = M.preset(kind, p), sum = 0;
    M.ROLES.forEach(function (r) { sum += c[r]; });
    check(sum === p, kind + ' ' + p + ': counts add up to the players');
    check(M.checkCounts(c, p) === null, kind + ' ' + p + ': the preset is valid (' + M.composition(c, M.theme('city')) + ')');
  });
}
check(M.preset('sport', 10).maf === 2 && M.preset('sport', 10).don === 1 && M.preset('sport', 10).com === 1 && M.preset('sport', 10).civ === 6, 'sport 10 = 3 black (Don + 2), Комиссар, 6 civilians (FIIM)');
check(M.preset('classic', 16).maniac === 1 && M.preset('classic', 16).kami === 1, 'classic 16 has every special role');
check(M.checkCounts({ maf: 0, don: 0, com: 1 }, 6) === 'Нужна хотя бы одна мафия', 'custom: no mafia is refused');
check(/больше, чем игроков/.test(M.checkCounts({ maf: 2, don: 1, com: 1, doc: 1, beauty: 1, maniac: 1 }, 6)), 'custom: too many roles is refused');
check(/меньше половины/.test(M.checkCounts({ maf: 3, don: 0 }, 6)), 'custom: half the table black is refused');
check(M.checkCounts({ maf: 1, don: 1, com: 1, doc: 1 }, 6) === null, 'custom 6: Дон+мафия+Ком+Док is fine');
check(M.preset('custom', 9, { maf: 2, com: 1 }).civ === 6, 'custom: civilians fill the rest');
check(M.composition(M.preset('classic', 10), M.theme('city')) === '2 мафиози, Дон, Комиссар, Доктор, Красотка, 4 мирных', 'composition line (city)');
check(M.composition(M.preset('classic', 10), M.theme('kids')) === '2 волка, Вожак стаи, Сова, Фея, Сказочница, 4 жителя', 'composition line (kids)');

// ---- deal
var ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];
var roles = M.deal(ids, M.preset('classic', 10), rng(3));
var cnt = M.counts(roles);
check(cnt.maf === 2 && cnt.don === 1 && cnt.com === 1 && cnt.doc === 1 && cnt.beauty === 1 && cnt.civ === 4, 'deal follows the preset');
var other = M.deal(ids, M.preset('classic', 10), rng(4));
check(JSON.stringify(roles) !== JSON.stringify(other), 'another seed deals differently');

// ---- steps: every role has exactly two list steps every night
M.ROLES.forEach(function (r) {
  [true, false].forEach(function (intro) {
    [true, false].forEach(function (sh) { check(M.steps(r, intro, sh).length === 2, r + ' has two steps (intro ' + intro + ', shoot ' + sh + ')'); });
  });
});
check(M.steps('civ', false).join() === 'sus,trust', 'civilians get two harmless questions');
check(M.steps('maf', true).indexOf('kill') < 0, 'intro night: no kill');
check(M.steps('don', false).join() === 'kill,dcheck', 'the Don votes and checks');
check(M.steps('com', false, true).join() === 'check,shoot', 'shooting Комиссар');

// ---- allowed
var S = { lastHeal: 'c', selfHealUsed: true, lastBlock: 'd' };
check(M.allowed('heal', 'x', 'c', S) !== null, 'doctor: not the same twice in a row');
check(M.allowed('heal', 'x', 'x', S) !== null, 'doctor: self only once a game');
check(M.allowed('heal', 'x', 'x', {}) === null, 'doctor: first self-heal is fine');
check(M.allowed('block', 'x', 'd', S) !== null && M.allowed('block', 'x', 'x', S) !== null, 'beauty: not self, not the same twice');
check(M.allowed('check', 'x', 'x', S) !== null && M.allowed('kill', 'x', 'x') !== null, 'no checking/killing yourself');
check(M.allowed('j2', 'x', 'a', S, { j1: 'a' }) !== null, 'journalist: two different players');
check(M.allowed('kill', 'x', null) === null, 'skipping is always allowed');

// ---- night resolution
var R = { a: 'don', b: 'maf', c: 'com', d: 'doc', e: 'beauty', f: 'civ', g: 'civ', h: 'maniac', i: 'guard', j: 'journ' };
function night(picks, opt) {
  opt = opt || {};
  return M.resolveNight({ alive: opt.alive || ids, roles: R, picks: picks, at: opt.at || {}, intro: !!opt.intro, unanimous: !!opt.unan, S: opt.S || {} });
}
var r = night({ a: { kill: 'f' }, b: { kill: 'f' } });
check(r.deaths.length === 1 && r.deaths[0].id === 'f' && r.deaths[0].by === 'mafia', 'mafia kills f');
r = night({ a: { kill: 'f' }, b: { kill: 'f' }, d: { heal: 'f' } });
check(r.deaths.length === 0 && r.prevented === 1, 'doctor saves f');
r = night({ a: { kill: 'f' }, b: { kill: 'g' } });
check(r.deaths[0].id === 'f', 'mafia tie: the Don decides');
r = night({ a: { kill: null }, b: { kill: 'g' } });
check(r.deaths[0].id === 'g', 'a single vote is a majority');
r = night({ a: { kill: 'f' }, b: { kill: 'g' } }, { unan: true });
check(r.deaths.length === 0 && r.miss, 'unanimous mode: disagreement = miss');
r = night({ a: { kill: 'g' }, b: { kill: 'g' } }, { unan: true });
check(r.deaths.length === 1, 'unanimous mode: agreement kills');
r = night({ a: { kill: 'f' }, b: { kill: 'f' }, e: { block: 'f' } });
check(r.deaths.length === 0 && r.blocked.f, 'the guest is not at home: saved');
r = night({ a: { kill: 'f' }, b: { kill: 'g' }, e: { block: 'a' } });
check(r.deaths[0].id === 'g', 'the invited Don does not vote: the other mafioso decides');
r = night({ a: { kill: 'f', dcheck: 'c' }, b: { kill: 'f' }, e: { block: 'a' } });
check(r.results.a.length === 1 && r.results.a[0].k === 'guest', 'the invited Don learns only that he was invited');
r = night({ c: { check: 'b' }, a: { dcheck: 'c' }, j: { j1: 'a', j2: 'b' } });
check(r.results.c[0].k === 'check' && r.results.c[0].r === true, 'Комиссар: b is mafia');
check(r.results.a[0].k === 'dcheck' && r.results.a[0].r === true, 'Дон: c is the Комиссар');
check(r.results.j[0].r === true, 'Журналист: a and b are on the same team');
r = night({ c: { check: 'h' }, j: { j1: 'h', j2: 'f' } });
check(r.results.c[0].r === false, 'the maniac looks like a civilian to the Комиссар');
check(r.results.j[0].r === false, 'the maniac is not on the town team');
r = night({ c: { check: 'b' }, e: { block: 'c' } });
check(!r.results.c || r.results.c[0].k === 'guest', 'the invited Комиссар gets no check result');
r = night({ a: { kill: 'f' }, b: { kill: 'f' }, i: { guard: 'f' } });
check(r.deaths.length === 1 && r.deaths[0].id === 'i', 'the bodyguard takes the blow');
r = night({ a: { kill: 'f' }, b: { kill: 'f' }, i: { guard: 'f' }, d: { heal: 'i' } });
check(r.deaths.length === 0, 'the doctor saves the bodyguard who took the blow');
r = night({ a: { kill: 'f' }, b: { kill: 'f' }, h: { mkill: 'g' } });
check(r.deaths.length === 2, 'mafia and maniac kill two');
r = night({ a: { kill: 'f' }, b: { kill: 'f' }, h: { mkill: 'f' } });
check(r.deaths.length === 1, 'two attacks on one player = one death');
r = night({ a: { kill: 'f' }, b: { kill: 'f' } }, { intro: true });
check(r.deaths.length === 0, 'intro night: nobody dies');
var mem = {};
night({ d: { heal: 'd' } }, { S: mem });
check(mem.selfHealUsed && mem.lastHeal === 'd', 'self-heal is remembered');
night({ d: { heal: 'f' } }, { S: mem });
check(mem.lastHeal === 'f', 'last heal is remembered');
night({ e: { block: 'g' } }, { S: mem });
check(mem.lastBlock === 'g', 'last block is remembered');
r = night({ f: { sus: 'a', trust: 'g' }, g: { sus: 'a', trust: 'f' } });
check(r.sus.a === 2 && r.trust.g === 1, 'the dummy answers are counted');
var R2 = { a: 'don', b: 'maf', c: 'com', d: 'doc', e: 'beauty', f: 'civ', g: 'civ', h: 'maniac', i: 'guard', j: 'journ' };
R2.c = 'com';
r = M.resolveNight({ alive: ids, roles: R2, picks: { c: { check: 'f', shoot: 'b' } }, intro: false, S: {} });
check(r.deaths.length === 1 && r.deaths[0].id === 'b' && r.deaths[0].by === 'com', 'the Комиссар shoots');

// ---- day votes
var d = M.decide(['a', 'b'], { c: 'a', d: 'a', e: 'b' });
check(d.kind === 'out' && d.ids[0] === 'a', 'plurality: a is out');
d = M.decide(['a', 'b'], { c: 'a', d: 'b' });
check(d.kind === 'tie' && d.ids.length === 2, 'tie');
d = M.decide(['a', 'b'], { c: 'a', d: 'none', e: 'none' });
check(d.kind === 'none', '«никого» alone at the top');
d = M.decide(['a'], { c: 'a', d: 'none' });
check(d.kind === 'none' && d.withNone, 'a candidate tied with «никого» stays');
d = M.decide(['a', 'b'], {});
check(d.kind === 'none', 'no votes = nobody');
check(M.decideAll({ a: 'yes', b: 'yes', c: 'no' }).out, '«выгнать всех?» majority yes');
check(!M.decideAll({ a: 'yes', b: 'no' }).out, '«выгнать всех?» half is not enough');

// ---- winner
check(M.winner(['f', 'g', 'c'], R) === 'town', 'no mafia, no maniac: town');
check(M.winner(['a', 'f'], R) === 'mafia', '1 mafia vs 1: mafia');
check(M.winner(['a', 'b', 'f', 'g'], R) === 'mafia', '2 vs 2: mafia');
check(M.winner(['a', 'b', 'f', 'g', 'c'], R) === null, '2 vs 3: go on');
check(M.winner(['h', 'f'], R) === 'maniac', 'maniac + 1: maniac');
check(M.winner(['h', 'f', 'g'], R) === null, 'maniac + 2: go on');
check(M.winner(['a', 'h'], R) === 'draw', 'mafia + maniac alone: draw');
check(M.winner(['a', 'b', 'h'], R) === 'mafia', '2 mafia + maniac: mafia');
check(M.winner([], R) === 'draw', 'nobody left: draw');

// ---- speeches, paging, season
check(M.speechOrder(['a', 'b', 'c', 'd'], ['a', 'b', 'c', 'd'], 2).join('') === 'bcda', 'day 2 starts one seat later');
check(M.speechOrder(['a', 'b', 'c', 'd'], ['a', 'c', 'd'], 2).join('') === 'cda', 'the dead are skipped');
var list = []; for (var k = 0; k < 7; k++) { list.push({ id: 'p' + k, text: 'P' + k }); }
var pg = M.page(list, 0, { id: 'skip', text: 'Пропустить' });
check(pg.pages === 1 && pg.options.length === 8, '7 players + skip fit one page');
list.push({ id: 'p7', text: 'P7' });
pg = M.page(list, 0, { id: 'skip', text: 'Пропустить' });
check(pg.pages === 2 && pg.options.length === 8 && pg.options[6].id === 'more', '8 players: 6 + more + skip');
pg = M.page(list, 1, { id: 'skip', text: 'Пропустить' });
check(pg.options.length === 4, 'page 2: 2 + more + skip');
check(M.inSeason(new Date(2026, 11, 1)) && M.inSeason(new Date(2027, 0, 15)) && !M.inSeason(new Date(2027, 0, 16)) && !M.inSeason(new Date(2026, 10, 30)), 'season 1 Dec – 15 Jan');
console.log('\n' + n + ' checks passed');
