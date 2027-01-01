// «Одно слово» / One Word — the rules engine and the content, in Node (no browser).   node tests/test_engine.js
var path = require('path'), fs = require('fs');
var S = require(path.join(__dirname, '..', 'src', 'engine.js'));
global.OneWord = S;
var gdir = path.join(__dirname, '..', 'src', 'genres');
fs.readdirSync(gdir).filter(function (f) { return /\.js$/.test(f); }).sort().forEach(function (f) { require(path.join(gdir, f)); });

var n = 0, bad = 0;
function ok(c, label, extra) { n++; if (c) { console.log('  ok  ' + label); } else { bad++; console.log('  FAIL ' + label + (extra !== undefined ? ' -- ' + JSON.stringify(extra) : '')); } }
function eq(a, b, label) { ok(JSON.stringify(a) === JSON.stringify(b), label, [a, b]); }
function game(opts, ids, seed) { return S.newGame(ids || ['a', 'b', 'c'], opts, seed || 'seed'); }
function playAll(E, list) { list.forEach(function (w) { var r = S.play(E, S.turnOf(E), w); if (!r.ok) { throw new Error('play ' + w + ': ' + r.err); } }); }

console.log('\n[content]');
['ru', 'en'].forEach(function (l) {
  var ids = S.GORDER[l];
  eq(ids, ['absurd', 'detective', 'fairy', 'horror', 'kids', 'newyear', 'romance', 'scifi'].filter(function (x) { return ids.indexOf(x) >= 0; }), l + ': genres load in file order');
  ok(ids.length === 8, l + ': 8 genres', ids);
  ids.forEach(function (id) {
    var g = S.GENRES[l][id];
    ok(g.starters.length >= 30 && g.words.length >= 40, l + '/' + id + ': ' + g.starters.length + ' openings, ' + g.words.length + ' secret words');
    ok(/^#[0-9a-f]{6}$/i.test(g.color) && g.name && g.icon, l + '/' + id + ': a colour, a name, an icon');
    var endsDone = g.starters.filter(function (s) { return /[.!?]$/.test(s) && !/[»"]$/.test(s); });
    ok(!endsDone.length, l + '/' + id + ': every opening is left open for the first player', endsDone);
    var rude = g.starters.concat(g.words).filter(function (s) { return S.parse(s).some(function (t) { return t.k === 'w' && S.rude(t.t); }); });
    ok(!rude.length, l + '/' + id + ': nothing the family filter would refuse', rude);
    var cyr = g.starters.concat(g.words).filter(function (s) { return l === 'en' ? /[а-яё]/i.test(s) : !/[а-яё]/i.test(s); });
    ok(!cyr.length, l + '/' + id + ': the texts are in ' + l, cyr);
    var keys = {}, dup = [];
    g.words.forEach(function (w) { var k = S.key(w); if (keys[k]) { dup.push(w); } keys[k] = 1; });
    ok(!dup.length, l + '/' + id + ': no secret word twice', dup);
  });
  ok(S.WORDS[l].length >= 40, l + ': ' + S.WORDS[l].length + ' general secret words');
  ok(S.count(l) >= 240, l + ': ' + S.count(l) + ' openings in all');
});
ok(S.GENRES.ru.newyear.kids && !S.GENRES.ru.horror.kids, 'kids flags: the Christmas tale yes, spooky no');
eq(S.genreList('ru', ['kids', 'nope']), ['kids'], 'genreList keeps only known ids');
eq(S.genreList('ru', ['nope']).length, 8, 'no known id -> all genres');

console.log('\n[parsing]');
eq(S.parse('пингвин').map(function (t) { return [t.t, t.k]; }), [['пингвин', 'w']], 'one word');
eq(S.parse('  Дед  Мороз, ').map(function (t) { return t.t; }), ['Дед', 'Мороз', ','], 'words and a comma');
eq(S.parse('ну... да!!!! ?').map(function (t) { return t.t; }), ['ну', '…', 'да', '!', '!', '!'], '"..." -> «…», at most three ! / ? in a row');
eq(S.parse('a -- b – c - d').map(function (t) { return t.t; }), ['a', '—', 'b', '—', 'c', '—', 'd'], 'dashes -> «—»');
eq(S.parse('из-за rock\'n\'roll').map(function (t) { return t.t; }), ['из-за', 'rock\'n\'roll'], 'inner hyphens and apostrophes stay in the word');
eq(S.parse('ok ¶ ¶ да').map(function (t) { return t.k; }), ['w', 'n', 'w'], '«¶» is one paragraph');
eq(S.parse('@#$% 😀 <b>').map(function (t) { return t.t; }), ['b'], 'everything else is dropped');
eq(S.parse('.,,').map(function (t) { return t.t; }), ['.', ','], 'no doubled commas');

console.log('\n[turns]');
var E = game({ mode: 'classic', per: 1, laps: 3, lang: 'ru', starter: false });
ok(E.total === 9 && E.order.length === 3 && E.tokens.length === 0, 'three players, three laps: nine turns, a blank page');
var first = S.turnOf(E);
eq(S.play(E, first === 'a' ? 'b' : 'a', 'слово').err, 'turn', 'not your turn -> refused');
eq(S.play(E, first, 'два слова').err, 'many', 'two words in the one-word mode -> refused');
eq(S.play(E, first, '').err, 'empty', 'nothing -> refused');
eq(S.play(E, first, 'а'.repeat(31)).err, 'long', 'a word of 31 letters -> refused');
eq(S.play(E, first, 'ху' + 'йня').err, 'rude', 'the family mode refuses a rude word');
ok(S.play(E, first, 'жил,').ok && S.turnOf(E) === E.order[1], 'a word with a comma; the next player');
playAll(E, ['был', '«пингвин»', '¶ и', 'он.', 'потом']);
eq(S.text(E.tokens), 'Жил, был «пингвин»\n\nИ он. Потом', 'spacing, quotes, capitals after a paragraph and a full stop');
playAll(E, ['"ура', '!"', '—']);
eq(S.text(E.tokens), 'Жил, был «пингвин»\n\nИ он. Потом «ура!» —', 'straight quotes open and close, a dash with spaces');
ok(E.over && E.result === 'done' && S.turnOf(E) === null, 'after the last turn the story is over');
eq(S.play(E, 'a', 'ещё').err, 'over', 'no turns after the end');
var E2 = game({ mode: 'classic', per: 3, laps: 3, lang: 'en', starter: false, family: false });
ok(S.play(E2, S.turnOf(E2), 'the three words').ok, 'up to 3 words: three are fine');
eq(S.play(E2, S.turnOf(E2), 'one two three four').err, 'many', 'four are not');
ok(S.play(E2, S.turnOf(E2), 'shit').ok, 'the family mode off: any word');
var E3 = game({ mode: 'classic', per: 0, laps: 3, lang: 'en', starter: false });
ok(S.play(E3, S.turnOf(E3), 'the cat sat on the mat').ok && S.text(E3.tokens) === 'The cat sat on the mat.', 'a sentence gets its full stop');
ok(S.play(E3, S.turnOf(E3), 'why?').ok && /mat\. Why\?$/.test(S.text(E3.tokens)), '… or keeps its own', S.text(E3.tokens));
var E4 = game({ mode: 'classic', per: 1, laps: 3, lang: 'ru', starter: false, onTimeout: 'filler' });
var t4 = S.timeout(E4);
ok(t4.ok && t4.auto && E4.tokens[0].a && S.FILLERS.ru.map(function (w) { return w.charAt(0).toUpperCase() + w.slice(1); }).indexOf(E4.tokens[0].t) >= 0, 'time out: a random filler word (marked as the timer\'s)', E4.tokens[0]);
var E5 = game({ mode: 'classic', per: 1, laps: 3, lang: 'ru', starter: false, onTimeout: 'dots' });
S.timeout(E5);
eq(E5.tokens[0].t, '…', 'time out with the «dots» rule: «…»');

console.log('\n[openings]');
var E6 = game({ mode: 'classic', lang: 'ru', genres: ['fairy'] });
ok(E6.genre === 'fairy' && S.GENRES.ru.fairy.starters.indexOf(E6.starter) >= 0 && E6.tokens.length > 3 && E6.tokens.every(function (t) { return t.by === '' && t.n === -1; }), 'the opening of the genre is the start of the story');
var tail = S.tail(E6, 5);
ok(/^… /.test(tail) && tail.split(' ').length <= 8, 'the phones get the last few words', tail);
var quoted = null;
for (var qi = 0; qi < 400 && !quoted; qi++) { var Eq = game({ mode: 'classic', lang: 'en', genres: ['romance'] }, null, 'q' + qi); if (/"I love/.test(Eq.starter)) { quoted = Eq; } }
ok(quoted && /“I love you”/.test(S.text(quoted.tokens)) && !/"/.test(S.text(quoted.tokens)), 'straight quotes in an opening become “…” too', quoted && S.text(quoted.tokens));
var E7 = game({ mode: 'classic', lang: 'en', starter: false });
eq(E7.tokens.length, 0, 'no opening: a blank page');
var a1 = game({ mode: 'classic', lang: 'ru' }, null, 'x'), a2 = game({ mode: 'classic', lang: 'ru' }, null, 'x');
eq([a1.genre, a1.starter, a1.order], [a2.genre, a2.starter, a2.order], 'the same seed: the same genre, opening and order');

console.log('\n[secret words]');
var Es = game({ mode: 'secret', per: 2, laps: 4, lang: 'ru', genres: ['fairy'], noSecret: ['c'] });
ok(Es.secrets.a.length === 2 && Es.secrets.b.length === 2 && !Es.secrets.c, 'two secret words each; none for the remote player');
var all = Es.secrets.a.concat(Es.secrets.b).map(function (x) { return S.key(x.w); });
ok(all.filter(function (k, i) { return all.indexOf(k) === i; }).length === 4, 'all different');
ok(!Es.opts.keyword, 'the secret mode has no extra keyword');
Es.secrets.a[0].w = 'пингвин'; Es.secrets.b[0].w = 'Дед Мороз';
var who = S.turnOf(Es);
while (who !== 'a') { S.play(Es, who, 'и'); who = S.turnOf(Es); }
var r = S.play(Es, 'a', 'пингвинами');
ok(r.ok && r.used[0] === 'пингвин' && Es.secrets.a[0].used >= 0 && Es.scores.a === 1, 'an inflected form counts (+1)', r);
ok(Es.tokens[Es.secrets.a[0].tok].t.toLowerCase() === 'пингвинами' && Es.tokens[Es.secrets.a[0].tok].sec, 'the token is remembered');
who = S.turnOf(Es);
while (who !== 'b') { S.play(Es, who, 'и'); who = S.turnOf(Es); }
r = S.play(Es, 'b', 'деда мороза');
ok(r.ok && r.used[0] === 'Дед Мороз' && Es.scores.b === 1, 'a phrase counts when all its words are there');
who = S.turnOf(Es);
while (who !== 'b') { S.play(Es, who, 'и'); who = S.turnOf(Es); }
r = S.play(Es, 'b', 'пингвин');
ok(r.ok && !r.used.length && Es.scores.b === 1, 'someone else\'s secret word does not count');
ok(S.sameWord('penguin', 'penguins') && S.sameWord('пингвин', 'пингвина') && !S.sameWord('кот', 'котлета') && !S.sameWord('пес', 'песок'), 'sameWord: forms yes, other words no');
var used = S.usedSecrets(Es);
eq(used.map(function (x) { return x.pid + ':' + x.w; }), ['a:пингвин', 'b:Дед Мороз'], 'usedSecrets in the order of the story');
var g1 = S.scoreGuess(Es, used[0], { b: 'a', c: 'b', a: 'b' });
ok(g1.right.length === 1 && g1.right[0] === 'b' && g1.sneaky && Es.scores.b === 2 && Es.scores.a === 2, 'guess: one of two right -> +1 to the guesser, +1 to the sneaky author', [g1, Es.scores]);
var g2 = S.scoreGuess(Es, used[1], { a: 'b', c: 'b' });
ok(g2.right.length === 2 && !g2.sneaky && Es.scores.a === 3 && Es.scores.c === 1 && Es.scores.b === 2, 'everyone found it: +1 each, nothing to the author', [g2, Es.scores]);
var Ek = game({ mode: 'classic', keyword: true, lang: 'en' }, ['a', 'b', 'c']);
ok(Ek.secrets.a.length === 1 && Ek.secrets.c.length === 1, 'the keyword twist: one word each');
var nt = S.scoreNatural(Ek, { pid: 'a', w: 'x' }, { a: 'yes', b: 'yes', c: 'no' });
ok(nt.ok && nt.yes === 1 && nt.n === 2 && Ek.scores.a === 2, 'natural: yes from half of the others -> +2', nt);
nt = S.scoreNatural(Ek, { pid: 'b', w: 'x' }, { a: 'no', c: 'no' });
ok(!nt.ok && Ek.scores.b === 0, 'natural: no -> nothing');
ok(S.scored(Ek) && S.scored(Es) && !S.scored(game({ mode: 'classic', lang: 'en' })), 'classic without the keyword has no score');

console.log('\n[consequences]');
var En = game({ mode: 'nonsense', lang: 'ru', starter: false });
ok(S.perOf(En) === 0 && S.maxChars(En) === 160, 'a turn is a sentence');
eq(S.play(En, S.turnOf(En), 'кот').err, 'short', 'one word is not a sentence');
ok(S.play(En, S.turnOf(En), 'жил да был кот').ok && S.text(En.tokens) === 'Жил да был кот.', 'a sentence with its full stop');
eq(S.tail(En), '… кот', 'the next player sees only the last word');
S.play(En, S.turnOf(En), 'он был зелёный ¶ и большой');
ok(En.tokens.every(function (t) { return t.k !== 'n'; }), 'no paragraphs inside the sheet');

console.log('\n[rhymes]');
ok(S.rhymes('кот', 'рот') && S.rhymes('мечта', 'красота') && S.rhymes('луна', 'весна') && S.rhymes('moon', 'spoon') && S.rhymes('day', 'play') && S.rhymes('night', 'light'), 'rhymes by the ending');
ok(!S.rhymes('рука', 'нога') && !S.rhymes('кот', 'кот') && !S.rhymes('cat', 'dog') && !S.rhymes('пингвин', 'пингвина'), 'not rhymes: different endings, the same word');
var Er = game({ mode: 'rhyme', lang: 'ru', starter: false }, ['a', 'b']);
var p1 = S.turnOf(Er), p2 = p1 === 'a' ? 'b' : 'a';
S.play(Er, p1, 'Жил на свете рыжий кот');
var rr = S.play(Er, p2, 'широко открыв свой рот!');
ok(rr.rhyme && Er.scores[p2] === 1 && Er.rhymes.length === 1, 'the second line of a couplet rhymes: +1', Er.rhymes);
S.play(Er, p1, 'он гулял по крыше');
rr = S.play(Er, p2, 'и не спал всю ночь');
ok(!rr.rhyme && Er.scores[p2] === 1, 'no rhyme: nothing');
eq(S.text(Er.tokens), 'Жил на свете рыжий кот\nШироко открыв свой рот!\nОн гулял по крыше\nИ не спал всю ночь\n\n', 'lines, a capital each, a stanza of four');
eq(S.tail(Er), 'И не спал всю ночь', 'the phone sees the line before');
var Er2 = game({ mode: 'rhyme', lang: 'en', genres: ['fairy'] }, ['a', 'b']);
ok(Er2.lines === 1 && Er2.tokens[Er2.tokens.length - 1].k === 'l', 'a poem starts with the first line from the opening');

console.log('\n[leaving, ending early]');
var El = game({ mode: 'classic', per: 1, laps: 3, lang: 'en', starter: false }, ['a', 'b', 'c', 'd']);
playAll(El, ['one', 'two']);
var curP = S.turnOf(El), nextP = El.order[(El.pos + 1) % 4], left0 = S.left(El);
S.remove(El, nextP);
ok(S.turnOf(El) === curP && El.order.length === 3 && S.left(El) === left0 - 3, 'someone else leaves: the same player keeps the turn, their turns are gone', [S.left(El), left0]);
var after = El.order[(El.pos + 1) % 3];
S.remove(El, curP);
ok(S.turnOf(El) === after && El.order.indexOf(curP) < 0, 'the player whose turn it is leaves: the next one goes on');
S.finishSoon(El);
ok(S.isLast(El) && S.left(El) === 1, '«last turn»: one turn left');
S.play(El, S.turnOf(El), 'end');
ok(El.over, '… and then it is over');
var Ee = game({ mode: 'classic', lang: 'en', starter: false });
S.finishSoon(Ee, true);
ok(Ee.over && Ee.result === 'stopped', 'end now');
var Ex = game({ mode: 'classic', lang: 'en', starter: false }, ['a', 'b']);
S.remove(Ex, 'a'); S.remove(Ex, 'b');
ok(Ex.over && Ex.result === 'left', 'everyone left');

console.log('\n[the end]');
eq(S.tally({ a: 'x', b: 'y', c: 'x', d: '' }), { counts: { x: 2, y: 1 }, top: ['x'], best: 2, n: 3 }, 'tally: the most votes');
eq(S.tally({ a: 'x', b: 'y' }).top, ['x', 'y'], 'tally: a tie keeps both');
var Eb = game({ mode: 'classic', per: 0, laps: 3, lang: 'en', starter: false }, ['a', 'b']);
playAll(Eb, ['The enormous penguin suddenly laughed', 'which was very strange', 'the penguin bought a trampoline']);
var cands = S.bestCandidates(Eb, 4);
ok(cands.length === 4 && cands.every(function (c) { return !S.isStop(c.w) && c.w.length >= 3; }), 'best-word candidates: no filler words', cands);
ok(cands.some(function (c) { return c.by === 'a'; }) && cands.some(function (c) { return c.by === 'b'; }), 'candidates from every author');
eq(S.autoTitle(Eb), 'Penguin', 'an automatic title: the most frequent long word');
var pcs = S.pieces(Eb, function (p) { return ['a', 'b'].indexOf(p); });
ok(pcs.length === 1 && pcs[0][0][0] === 'The' && pcs[0][0][1] === 0 && pcs[0].every(function (x) { return typeof x[0] === 'string' && typeof x[1] === 'number'; }), 'pieces for the story page: [text, author]', pcs[0].slice(0, 3));
ok(JSON.stringify(pcs).length < 24 * 1024, 'a story fits the hub\'s 24 KB');
eq(pcs[0].map(function (x) { return x[0]; }).join(''), S.text(Eb.tokens), 'the pieces make the same text');
var st = S.standings(Es);
ok(st[0].score >= st[1].score && st.every(function (x) { return typeof x.words === 'number'; }), 'standings with words written');

console.log('\n[family filter]');
var rude = ['хуй', 'Хуйня', 'пиздец', 'ПИИИЗДЕЦ', 'блядь', 'бля', 'ебать', 'заебал', 'уебок', 'мудак', 'сука', 'суки', 'залупа', 'шлюха', 'пидор', 'гондон', 'дрочить', 'говно', 'дерьмо', 'жопа',
            'хyй', 'fuck', 'motherfucker', 'shit', 'bullshit', 'bitch', 'cunt', 'asshole', 'dickhead', 'wanker', 'twat', 'slut', 'whore', 'FUUUCK'];
var clean = ['мудрый', 'мудрость', 'сукно', 'сук', 'хулиган', 'худой', 'художник', 'чихуахуа', 'небо', 'хлеб', 'себя', 'ребята', 'погребок', 'бляха', 'сражение', 'страх', 'оскорблять',
             'мандарин', 'хербарий', 'херувим', 'жёлудь', 'cockroach', 'Scunthorpe', 'dickens', 'assemble', 'passion', 'shiitake', 'class', 'title', 'pistachio', 'shipment'];
var missed = rude.filter(function (w) { return !S.rude(w); }), wrong = clean.filter(function (w) { return S.rude(w); });
ok(!missed.length, 'rude words are caught (' + rude.length + ')', missed);
ok(!wrong.length, 'ordinary words that look alike pass (' + clean.length + ')', wrong);

console.log('\n[a restart]');
var Ea = game({ mode: 'secret', per: 1, laps: 4, lang: 'ru' }, ['a', 'b', 'c'], 'r1');
playAll(Ea, ['раз', 'два']);
var Eb2 = JSON.parse(JSON.stringify(Ea));
S.timeout(Ea); S.timeout(Eb2);
eq(Ea.tokens[Ea.tokens.length - 1].t, Eb2.tokens[Eb2.tokens.length - 1].t, 'the state survives JSON: the random fillers go on the same');

console.log('\n' + n + ' checks, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
