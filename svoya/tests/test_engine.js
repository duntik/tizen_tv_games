// Rules of «Своя игра» without a browser: node tests/test_engine.js
var path = require('path'), fs = require('fs');
var S = require(path.join(__dirname, '..', 'src', 'engine.js'));
var DATA = (function () { var src = fs.readFileSync(path.join(__dirname, '..', 'src', 'data.js'), 'utf8'); var w = {}; new Function('window', src.replace('var SVOYA_DATA', 'window.SVOYA_DATA'))(w); return w.SVOYA_DATA; })();
var n = 0, bad = 0;
function ok(c, label, extra) { n++; if (c) { console.log('  ok    ' + label); } else { bad++; console.log('  FAIL  ' + label + (extra !== undefined ? ' -- ' + JSON.stringify(extra) : '')); } }
function rng(seed) { var a = seed >>> 0; return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
var P3 = [{ id: 'a', name: 'Аня' }, { id: 'b', name: 'Борис' }, { id: 'c', name: 'Вика' }];

console.log('data');
var set = S.normalize(DATA, 'bundled');
var reg = set.themes.filter(function (t) { return !t.ny; }), ny = set.themes.filter(function (t) { return t.ny; });
ok(reg.length >= 40 && ny.length >= 6, 'bundled: ' + reg.length + ' themes + ' + ny.length + ' New Year');
ok(set.themes.every(function (t) { return t.qs.length === 5; }), 'every bundled theme has 5 questions');
ok(set.finals.filter(function (f) { return !f.ny; }).length >= 8 && set.finals.filter(function (f) { return f.ny; }).length >= 3, 'finals: regular and New Year');
ok(S.normalize({ version: 2, themes: [] }, 'x') === null && S.normalize(null, 'x') === null, 'wrong version / no data -> null');
var junk = S.normalize({ version: 1, themes: [{ id: 't', title: 'Т', qs: [{ q: '', a: 'x' }, { q: 'Вопрос', a: 'Ответ', kind: 'weird', p: -5 }, null] }, { id: 'u', title: '', qs: [] }] }, 'j');
ok(junk && junk.themes.length === 1 && junk.themes[0].qs.length === 1 && !junk.themes[0].qs[0].kind && !junk.themes[0].qs[0].p, 'junk questions/themes dropped, bad kind/price removed');

console.log('board');
var cfg = S.cfgWith({ length: 'normal' });
var b = S.buildMixed([set], cfg, { rng: rng(1), used: {} });
ok(b.rounds.length === 2 && b.rounds.every(function (r) { return r.rows.length === 6 && r.rows.every(function (w) { return w.cells.length === 5; }); }), '2 rounds of 6 themes x 5');
ok(b.rounds[0].rows[0].cells.map(function (c) { return c.price; }).join() === '100,200,300,400,500', 'round 1 prices 100…500');
ok(b.rounds[1].rows[0].cells.map(function (c) { return c.price; }).join() === '200,400,600,800,1000', 'round 2 prices doubled');
var ids = {}; b.rounds.forEach(function (r) { r.rows.forEach(function (w) { ids[w.id] = 1; }); });
ok(Object.keys(ids).length === 12, 'no theme twice in a game');
ok(b.rounds.every(function (r) { return !r.rows.some(function (w) { return w.ny; }); }), 'normal game: no New Year themes');
function specials(r) { var o = { cat: 0, auction: 0 }; r.rows.forEach(function (w, i) { w.cells.forEach(function (c, j) { if (c.kind) { o[c.kind]++; o[c.kind + 'At'] = [i, j]; if (c.kind === 'cat') { o.ct = c.ct; o.ctId = c.ctId; } } }); }); return o; }
var sp = specials(b.rounds[0]);
ok(sp.cat === 1 && sp.auction === 1, 'one cat and one auction per round', sp);
ok(sp.catAt[1] > 0 && sp.auctionAt[1] > 0 && sp.catAt[0] !== sp.auctionAt[0], 'specials not in the 100 column, not in the same theme', sp);
ok(sp.ct && !ids[sp.ctId], 'the cat comes from a theme that is not on the board', sp.ct);
var b0 = S.buildMixed([set], S.cfgWith({ length: 'normal', specials: false }), { rng: rng(1), used: {} });
ok(specials(b0.rounds[0]).cat === 0, 'specials can be switched off');
ok(b.finals.length === 5 && !b.finals.some(function (f) { return f.ny; }), '5 final candidates, no New Year ones');
var used = {}; Object.keys(ids).forEach(function (k) { used[k] = 1; });
var b2 = S.buildMixed([set], cfg, { rng: rng(2), used: used }), again = 0;
b2.rounds.forEach(function (r) { r.rows.forEach(function (w) { if (ids[w.id]) { again++; } }); });
ok(again === 0, 'the next game prefers themes not played yet');
var fest = S.buildMixed([set], S.cfgWith({ length: 'normal', festive: true }), { rng: rng(3), used: {} });
var fny = 0; fest.rounds.forEach(function (r) { r.rows.forEach(function (w) { if (w.ny) { fny++; } }); });
ok(fny === 12, 'festive game: 12 New Year themes on the boards', fny);
ok(fest.finals[0].ny, 'festive game: a New Year final first');
var shortB = S.buildMixed([set], S.cfgWith({ length: 'short' }), { rng: rng(4), used: {} });
ok(shortB.rounds.length === 1 && shortB.rounds[0].rows.length === 5, 'short game: 1 round of 5 themes');
ok(typeof S.buildMixed([junk], cfg, { rng: rng(1), used: {} }) === 'string', 'too few themes -> an error text');
var grpSet = S.normalize({ version: 1, themes: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].map(function (i) {
  return { id: 'g' + i, title: 'Т' + i, grp: i <= 8 ? 'cap' : 'x' + i, qs: [1, 2, 3, 4, 5].map(function (k) { return { q: 'Вопрос ' + k, a: 'О' + k }; }) }; }) }, 'w');
var gb = S.buildMixed([grpSet], S.cfgWith({ length: 'short', specials: false }), { rng: rng(5), used: {} }), caps = 0;
gb.rounds[0].rows.forEach(function (w) { if (w.id.indexOf('w:g') === 0 && +w.id.slice(3) <= 8) { caps++; } });
ok(caps === 1, 'at most one theme of a pack template per board while others are left', caps);

console.log('play');
var G = S.newGame(cfg, P3, b, rng(7));
var R0 = 0; while (G.rounds[0].rows[R0].cells.some(function (c) { return c.kind; })) { R0++; }
ok(S.active(G).length === 3 && G.picker !== null, 'game with 3 players, someone picks first');
G.picker = 'a';
ok(S.pick(G, R0, 0) && G.cur.stage === 'read' && G.cur.price === 100, 'pick a cell -> read');
ok(!S.buzz(G, 'b'), 'no buzz before the signal');
ok(S.open(G) && G.cur.stage === 'open', 'signal -> open');
ok(S.buzz(G, 'b') && G.cur.ans === 'b', 'first press answers');
ok(!S.buzz(G, 'c'), 'second press ignored');
ok(S.judge(G, false) === 'next' && G.P.b.score === -100 && G.cur.stage === 'open', 'wrong: -100, others may buzz');
ok(!S.canBuzz(G, 'b') && S.canBuzz(G, 'c'), 'the one who missed cannot buzz again');
S.buzz(G, 'c');
ok(S.judge(G, true) === 'done' && G.P.c.score === 100 && G.picker === 'c', 'right: +100, the answerer picks next');
ok(G.cur.stage === 'shown', 'answer shown');
ok(!S.closeQuestion(G) && G.phase === 'board' && S.cell(G, R0, 0).done, 'question closed, cell done');
ok(!S.pick(G, R0, 0), 'a done cell cannot be opened again');
S.pick(G, R0, 1); S.open(G); S.buzz(G, 'a'); S.judge(G, false); S.buzz(G, 'b'); S.judge(G, false); S.buzz(G, 'c');
ok(S.judge(G, false) === 'done' && G.cur.stage === 'shown', 'all three missed -> shown');
ok(G.P.b.score === -300 && G.picker === 'c', 'scores go negative; picker stays with the last right answer', G.P.b.score);
S.closeQuestion(G);
S.pick(G, R0, 2); S.open(G); S.buzz(G, 'a'); G.cur.peek = true;
ok(S.judge(G, false) === 'done', 'answer peeked on the TV -> a wrong answer closes the question');
S.closeQuestion(G);
S.pick(G, R0, 3); S.open(G); S.reveal(G);
ok(G.cur.stage === 'shown' && !G.cur.last, 'nobody pressed -> shown, no score change');
S.closeQuestion(G);

console.log('cat in the bag');
var catAt = specials(G.rounds[0]).catAt;
G.picker = 'a';
S.pick(G, catAt[0], catAt[1]);
ok(G.cur.stage === 'cat' && S.curTheme(G) === specials(G.rounds[0]).ct, 'cat: its own theme', S.curTheme(G));
ok(S.catTargets(G).join() === 'b,c', 'cat goes to another player');
ok(!S.giveCat(G, 'a'), 'cannot keep the cat');
ok(S.giveCat(G, 'b') && G.cur.stage === 'answer' && G.cur.ans === 'b', 'cat given -> b answers');
var catPrice = G.cur.price, bBefore = G.P.b.score;
ok(S.judge(G, true) === 'done' && G.P.b.score === bBefore + catPrice && G.picker === 'b', 'cat right: +price, b picks next');
S.closeQuestion(G);

console.log('auction');
var auAt = specials(G.rounds[0]).auctionAt;
G.P.a.score = 1000; G.P.b.score = 600; G.P.c.score = 200; G.picker = 'a';
S.pick(G, auAt[0], auAt[1]);
var nom = G.cur.price;
ok(G.cur.stage === 'auction' && S.auctionTurn(G) === 'a', 'auction: the picker bids first');
var o1 = S.auctionOptions(G).map(function (o) { return o.id; });
ok(o1[0] === 'nom' && o1.indexOf('pass') < 0 && o1.indexOf('allin') >= 0, 'first bid: nominal…all-in, no pass', o1);
S.auctionAct(G, 'a', 'nom');
ok(S.auctionTurn(G) === 'b', 'then the others, lowest score first among those who can bid', S.auctionTurn(G));
ok(G.cur.auc.passed.c, 'c (200, not above the bid) passes automatically');
S.auctionAct(G, 'b', 'allin');
ok(G.cur.auc.bid === 600 && G.cur.auc.allin && S.auctionTurn(G) === 'a', 'b goes all-in (600), a may answer it');
ok(S.auctionOptions(G).map(function (o) { return o.id; }).join() === 'pass,allin', 'after all-in: pass or all-in only');
ok(S.auctionAct(G, 'a', 'pass') && G.cur.stage === 'answer' && G.cur.ans === 'b', 'a passes -> b answers for 600');
S.judge(G, false);
ok(G.P.b.score === 0, 'auction wrong: -600');
S.closeQuestion(G);

console.log('final');
G.P.a.score = 1200; G.P.b.score = 0; G.P.c.score = 300;
S.endRound(G); S.nextRound(G);
ok(G.round === 1 && G.picker === 'b', 'round 2: the lowest score picks first');
S.endRound(G);
ok(!S.hasNextRound(G), 'no third round');
ok(S.startFinal(G) && G.fin.who.join() === 'c,a', 'finalists: score > 0, lowest first', G.fin.who);
ok(S.finalTurn(G) === 'c' && !S.finalRemove(G, 0, 'a'), 'themes are removed in turn');
S.finalRemove(G, 0, 'c'); S.finalRemove(G, 1, 'a'); S.finalRemove(G, 2, 'c'); S.finalRemove(G, 3, 'a');
ok(G.fin.stage === 'stake' && G.fin.pick === 4, 'one theme left -> stakes');
S.setStake(G, 'a', 5000); S.setStake(G, 'c', 0);
ok(G.fin.stakes.a === 1200 && G.fin.stakes.c === 1, 'stakes clamped to 1…score', G.fin.stakes);
ok(S.stakesDone(G), 'all stakes in');
S.finalAsk(G);
S.setAnswer(G, 'a', 'Тест'); ok(!S.answersDone(G), 'waiting for c');
ok(S.answersDone(G, function (p) { return p !== 'c'; }), 'an offline finalist does not block');
S.finalJudgeStart(G);
ok(S.finalJudgeWho(G) === 'c', 'judging from the lowest score');
S.finalJudge(G, false); S.finalJudge(G, true);
ok(G.P.c.score === 299 && G.P.a.score === 2400 && G.fin.stage === 'done', 'final scores', [G.P.c.score, G.P.a.score]);
ok(S.standings(G).join() === 'a,c,b', 'standings');
var G2 = S.newGame(cfg, P3, S.buildMixed([set], cfg, { rng: rng(9), used: {} }), rng(9));
S.endRound(G2); S.nextRound(G2); S.endRound(G2);
ok(!S.startFinal(G2) && G2.phase === 'over', 'nobody above zero -> no final');
ok(JSON.parse(JSON.stringify(G)).fin.stakes.a === 1200, 'state survives JSON (TV storage)');

console.log('players');
var G3 = S.newGame(cfg, P3, b, rng(3));
S.addPlayer(G3, { id: 'd', name: 'Гоша' });
ok(S.active(G3).length === 4 && G3.P.d.score === 0, 'a late joiner starts at 0');
G3.picker = 'd'; S.removePlayer(G3, 'd');
ok(S.active(G3).length === 3 && G3.picker !== 'd', 'a player who left: out, the pick moves on');
S.setHost(G3, 'a');
ok(S.active(G3).indexOf('a') < 0, 'the host does not play');

console.log('package');
var pk = S.normalize({ version: 1, themes: [
  { id: 't1', title: 'Первая', qs: [{ q: 'Вопрос один', a: 'А', p: 150 }, { q: 'Вопрос два', a: 'Б', p: 300, kind: 'cat', ct: 'Котики' }] },
  { id: 't2', title: 'Вторая', qs: [{ q: 'Вопрос три', a: 'В', kind: 'norisk' }] }],
  finals: [{ id: 'f1', title: 'Финал', pkg: 'p1', q: { q: 'Финальный', a: 'Ф' } }],
  packages: [{ id: 'p1', title: 'Пакет', rounds: [{ name: 'Раунд А', themes: ['t1', 't2'] }, { name: 'Пусто', themes: ['zz'] }], finals: ['f1'] }] }, 'siq');
var pb = S.buildPackage(pk.packages[0]);
ok(pb.rounds.length === 1 && pb.rounds[0].name === 'Раунд А' && pb.rounds[0].rows[0].cells[0].price === 150, 'package: own round names and prices');
ok(pb.rounds[0].rows[1].cells[0].price === 100, 'package: a missing price falls back to the position');
ok(pb.finals.length === 1, 'package final');
var GP = S.newGame(cfg, P3, pb, rng(1)); GP.picker = 'a';
S.pick(GP, 1, 0);
ok(GP.cur.kind === 'norisk', 'no-risk question');
S.setAnswerer(GP, 'a'); S.judge(GP, true);
ok(GP.P.a.score === 200, 'no-risk right: double price');
S.closeQuestion(GP); S.pick(GP, 0, 1);
ok(GP.cur.stage === 'cat' && S.curTheme(GP) === 'Котики', 'package cat with its theme');

console.log('answers');
var q = { a: 'Чайковский', alt: ['Пётр Чайковский'] };
ok(S.match('чайковский', q) === 'yes' && S.match('Чайковскй', q) === 'yes' && S.match('П. И. Чайковский', q) === 'close' && S.match('Глинка', q) === 'no', 'fuzzy match of typed final answers');
ok(S.match('ёлка', { a: 'Ёлка' }) === 'yes' && S.match('елка', { a: 'Ёлка' }) === 'yes', 'ё = е');
ok(S.match('9', { a: 'Девять', alt: ['9'] }) === 'yes' && S.match('8', { a: '9' }) === 'no', 'numbers: exact');
ok(S.match('', q) === 'no', 'empty answer');

console.log('season');
ok(S.inSeason(new Date(2026, 11, 1)) && S.inSeason(new Date(2027, 0, 15)) && !S.inSeason(new Date(2027, 0, 16)) && !S.inSeason(new Date(2026, 10, 30)), '1 Dec … 15 Jan');
ok(S.fmt(-1500) === '−1\u2009500' && S.fmt(300) === '300', 'number format');

console.log('English');
var DATA_EN = (function () { var src = fs.readFileSync(path.join(__dirname, '..', 'src', 'data-en.js'), 'utf8'); var w = {}; new Function('window', src.replace('var SVOYA_DATA_EN', 'window.SVOYA_DATA_EN'))(w); return w.SVOYA_DATA_EN; })();
ok(S.setLang('en') === 'en' && S.TEAM_NAMES[0] === 'Red' && S.ROUND_NAMES[1] === 'Round two', 'English team and round names');
var setE = S.normalize(DATA_EN, 'bundled');
var regE = setE.themes.filter(function (t) { return !t.ny; }), nyE = setE.themes.filter(function (t) { return t.ny; });
ok(regE.length >= 30 && nyE.length >= 6, 'English bundled: ' + regE.length + ' themes + ' + nyE.length + ' Christmas');
ok(setE.themes.every(function (t) { return t.qs.length === 5; }) && setE.finals.filter(function (f) { return f.ny; }).length >= 3, 'English themes of 5, Christmas finals');
var cyr = /[А-Яа-яЁё]/, allE = JSON.stringify(DATA_EN);
ok(!cyr.test(allE), 'no Cyrillic anywhere in the English set');
var bl = S.buildMixed([setE], S.cfgWith({ length: 'long' }), { rng: rng(7), used: {} });
ok(typeof bl !== 'string' && bl.rounds.length === 3 && bl.rounds[2].rows[0].cells[4].price === 1500 && bl.rounds[0].name === 'Round one', 'English long game: 3 rounds, 1500 top price', typeof bl === 'string' ? bl : bl.rounds.length);
var fe = S.buildMixed([setE], S.cfgWith({ length: 'normal', festive: true }), { rng: rng(8), used: {} });
var fen = 0; fe.rounds.forEach(function (r) { r.rows.forEach(function (w) { if (w.ny) { fen++; } }); });
ok(fen === nyE.length && fe.finals[0].ny, 'English festive game: every Christmas theme, a Christmas final first', fen);
ok(S.fmt(-1500) === '−1,500' && S.fmt(12000) === '12,000', 'English number format');
ok(S.plural(1, 'player', 'players', 'players') === 'player' && S.plural(21, 'player', 'players', 'players') === 'players', 'English plural');
var louvre = { a: 'The Louvre', alt: ['Louvre'] };
ok(S.match('louvre', louvre) === 'yes' && S.match('the louvre museum', louvre) === 'close' && S.match('Louvr', louvre) === 'yes', 'English matching: article, typo, longer answer');
ok(/^Not enough themes/.test(S.buildMixed([junk], cfg, { rng: rng(1), used: {} })), 'English error text');
S.setLang('ru');
ok(S.TEAM_NAMES[0] === 'Красные' && S.fmt(-1500) === '−1\u2009500', 'back to Russian');

console.log('\n' + n + ' checks, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
