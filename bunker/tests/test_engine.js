// «Бункер» / «Полис» rules engine in Node: the vote table, dealing, votes with weights and special cards, ties,
// the Polis regimes (decline, restore, tyranny, conspiracy), events, the finale (determinism with a seed, the
// court's effect), the epilogue and the content itself (ids, both languages, effects that parse).
//   node tests/test_engine.js            (Russian texts)     LANG=en node tests/test_engine.js
var path = require('path');
var B = require(path.join(__dirname, '..', 'src', 'engine.js'));
if (process.env.LANG === 'en' || process.argv.indexOf('en') >= 0) { B.setLang('en'); }
var n = 0, bad = 0;
function check(cond, label, extra) {
  n++;
  if (!cond) { bad++; console.log('  FAIL  ' + label + (extra !== undefined ? ' -- ' + JSON.stringify(extra).slice(0, 300) : '')); }
  else { console.log('  ok    ' + label); }
}
function ids(k) { var a = []; for (var i = 0; i < k; i++) { a.push('p' + i); } return a; }
var OPTS = { mode: 'story', level: 'family', specials: true, traitor: true, goals: true, outside: true, events: true, threats: 'auto' };

// ------------------------------------------------------------------ the vote table
var okTable = true, firstFree = true;
for (var k = 4; k <= 16; k++) {
  var t = B.table(k), sum = t.reduce(function (a, b) { return a + b; }, 0);
  if (sum !== k - Math.floor(k / 2) || t.length !== 5) { okTable = false; }
  if (k < 9 && t[0] !== 0) { firstFree = false; }
  for (var j = 1; j < 5; j++) { if (t[j] < t[j - 1]) { okTable = false; } }
}
check(okTable, 'vote table 4..16: five rounds, exactly half leave, never fewer votes later');
check(firstFree, 'vote table: no vote in round 1 with fewer than 9 players');
check(JSON.stringify(B.table(16)) === '[1,1,2,2,2]' && JSON.stringify(B.table(6)) === '[0,0,1,1,1]', 'vote table: 16 -> 1,1,2,2,2 and 6 -> 0,0,1,1,1');
check(JSON.stringify(B.plan(5, 3, 4)) === '[1,1]' && JSON.stringify(B.plan(4, 4, 3)) === '[0,0,0]', 'plan is recomputed from the places left (a place added -> fewer votes)');

// ------------------------------------------------------------------ dealing
['bunker', 'polis', 'office'].forEach(function (w) {
  var W = B.world(w), allOk = true, adultSeen = false, femOk = true, uniq = true, braces = false;
  for (var s = 0; s < 60; s++) {
    var G = B.newGame(w, ids(4 + s % 13), OPTS, w + s);
    var seen = {};
    G.seats.forEach(function (p) {
      W.cats.forEach(function (c) {
        var card = G.chars[p].cards[c];
        if (!card) { allOk = false; return; }
        var it = B.item(W, card);
        if (it && B.tags(it.tags).adult) { adultSeen = true; }
        if (it && B.tags(it.tags).flag.fem && (!G.chars[p].cards.bio || G.chars[p].cards.bio.sex !== 'f' || G.chars[p].cards.bio.age > 45)) { femOk = false; }
        if (c === 'prof') { if (seen[card.id]) { uniq = false; } seen[card.id] = 1; }
        var tx = B.cardText(G, p, c);
        if (/[{}|]|undefined|NaN/.test(tx.title + tx.text + tx.note)) { braces = true; }
      });
    });
  }
  check(allOk, w + ': every player gets every card category');
  check(!adultSeen, w + ': the family level never deals 18+ cards');
  check(femOk, w + ': pregnancy only for female characters of 45 or younger');
  check(uniq, w + ': no two players share a profession');
  check(!braces, w + ': card texts have no unfilled {forms}, undefined or NaN');
  var G2 = B.newGame(w, ids(8), OPTS, 'same'), G3 = B.newGame(w, ids(8), OPTS, 'same');
  check(JSON.stringify(G2) === JSON.stringify(G3), w + ': the same seed deals the same game');
  check(G2.rooms.length === 5 && G2.threats.length >= 1 && G2.threats.length <= 4 && G2.places === 4, w + ': 5 place cards, 1–4 threats, half the places');
  check(G2.seats.every(function (p) { return G2.chars[p].sp.length === 2 && G2.chars[p].sp[0].id !== G2.chars[p].sp[1].id; }), w + ': two different special cards each');
  check(G2.traitor && G2.chars[G2.traitor].sab.length === 1 && !G2.chars[G2.traitor].goal, w + ': one traitor with a sabotage card and no goal');
  check(G2.seats.filter(function (p) { return p !== G2.traitor; }).every(function (p) { return !!G2.chars[p].goal; }), w + ': everyone else has a secret goal');
  check(G2.events.length === 4, w + ': an event for each of the rounds 2..5');
});
var dist = { 1: 0, 2: 0, 3: 0, 4: 0 };
for (var s2 = 0; s2 < 400; s2++) { dist[B.newGame('bunker', ids(6), OPTS, 'th' + s2).threats.length]++; }
check(dist[2] > dist[1] && dist[2] > dist[3] && dist[2] > dist[4] && dist[1] > 0 && dist[4] > 0, '1–4 threats, two the most likely', dist);
var Gl = B.newGame('bunker', ids(6), { level: 'family', threats: '3' }, 'fixed');
check(Gl.threats.length === 3, 'a fixed number of threats from the settings');
var adult = 0;
for (s2 = 0; s2 < 40; s2++) {
  var Ga = B.newGame('bunker', ids(16), { level: 'adult' }, 'ad' + s2), Wb = B.world('bunker');
  Ga.seats.forEach(function (p) { Wb.cats.forEach(function (c) { var it = B.item(Wb, Ga.chars[p].cards[c]); if (it && B.tags(it.tags).adult) { adult++; } }); });
}
check(adult > 0, 'the adult level does deal 18+ cards', adult);

// ------------------------------------------------------------------ votes
var G = B.newGame('bunker', ids(6), OPTS, 'votes');
var V = { cands: ['p0', 'p1', 'p2'], votes: { p0: 'p1', p1: 'p0', p2: 'p1', p3: 'p1', p4: 'p0', p5: 'p0' }, mods: {} };
var r = B.count(G, V);
check(r.kind === 'tie' && r.ids.length === 2, 'a 3–3 vote is a tie');
V.mods = { double: { p2: 1 } };
r = B.count(G, V);
check(r.kind === 'out' && r.ids[0] === 'p1' && r.counts.p1 === 4, 'a double vote breaks it (p1 gets 4)');
V.mods = { double: { p2: 1 }, shield: { p1: 1 } };
r = B.count(G, V);
check(r.kind === 'tie' && r.counts.p1 === 3, 'a shield cancels one vote against its owner');
V.mods = { immune: { p1: 1 } };
r = B.count(G, V);
check(r.kind === 'out' && r.ids[0] === 'p0', 'immunity: votes against the immune player do not count');
V.mods = { gag: { p4: 1, p5: 1 } };
r = B.count(G, V);
check(r.kind === 'out' && r.ids[0] === 'p1', 'a gag removes the gagged player\'s vote');
V.mods = { bribe: { p0: 'p4' } };
V.votes.p0 = 'p1';
r = B.count(G, V);
check(r.counts.p1 === 4 && r.counts.p0 === 2, 'a bribe: the bribed vote goes where the briber\'s goes');
r = B.count(G, { cands: ['p0', 'p1'], votes: { p0: 'skip', p1: 'skip', p2: 'skip', p3: 'skip', p4: 'p0', p5: 'p1' }, skipAllowed: true });
check(r.kind === 'skip', 'skip the vote: more than half the votes for skipping');
r = B.count(G, { cands: ['p0', 'p1'], votes: { p0: 'skip', p1: 'skip', p2: 'p1', p3: 'p1' }, skipAllowed: true });
check(r.kind === 'out' && r.ids[0] === 'p1', 'skip without a majority: the other votes decide');
check(B.tieRule(G, false) === 'revote' && B.tieRule(G, true) === 'lot', 'bunker ties: a revote, then the lot');

// ------------------------------------------------------------------ polis regimes and weights
var P = B.newGame('polis', ids(8), OPTS, 'polis-w');
P.regime = 'aristo';
P.chars.p0.cards.soul = { d: 'soul', id: 'wise' };
P.chars.p1.cards.soul = { d: 'soul', id: 'greedy' };
check(B.weight(P, 'p0') === 1, 'aristocracy: a hidden wise soul counts 1');
P.chars.p0.open.soul = true; P.chars.p1.open.soul = true;
check(B.weight(P, 'p0') === 2 && B.weight(P, 'p1') === 0.5, 'aristocracy: an open wise soul ×2, an open money-loving one ×0.5');
P.regime = 'oligo';
P.chars.p2.cards.prop = { d: 'prop', id: 'mineshare' }; P.chars.p2.open.prop = true;
check(B.weight(P, 'p2') === 4 && B.weight(P, 'p1') === 2 && B.weight(P, 'p3') === 1, 'oligarchy: open property tier 4 -> 4, money-loving soul +1, hidden -> 1');
P.regime = 'demo';
check(B.weight(P, 'p0') === 1 && B.weight(P, 'p2') === 1 && B.tieRule(P) === 'lot', 'democracy: one citizen one vote, ties by lot');
P.regime = 'timo';
P.chars.p3.cards.soul = { d: 'soul', id: 'brave' }; P.chars.p3.open.soul = true;
check(B.weight(P, 'p3') === 2 && B.tieRule(P, false) === 'revote' && B.tieRule(P, true) === 'weaker', 'timocracy: courage ×2, a duel of speeches, then the weaker fighter goes');
P.regime = 'oligo';
P.chars.p4.cards.prop = { d: 'prop', id: 'cloak' }; P.chars.p4.open.prop = true;
check(B.breakTie(P, ['p2', 'p4'], 'poorer', B.rng(1)) === 'p4' && B.tieRule(P) === 'poorer', 'oligarchy tie: the poorer one goes');
var wt = B.count(P, { cands: ['p5', 'p6'], votes: { p2: 'p5', p0: 'p6', p1: 'p6', p3: 'p6' } });
check(wt.kind === 'tie' && wt.counts.p5 === 4 && wt.counts.p6 === 4, 'weighted count: one rich voter (4) weighs as much as three (1 + 2 + 1)', wt.counts);
P.regime = 'aristo';
P.chars.p5.cards.prof = { d: 'prof', id: 'philosopher', yrs: 5 };
check(B.tieRule(P) === 'philo', 'aristocracy tie: a philosopher decides when one is inside');
// decline cycle
P.regime = 'aristo'; P.regimeLog = ['aristo'];
var order = ['aristo'];
for (var d = 0; d < 6; d++) { var x = B.decline(P); if (x) { order.push(x.to); } }
check(order.join(',') === 'aristo,timo,oligo,demo,tyranny', 'decline: aristocracy -> timocracy -> oligarchy -> democracy -> tyranny, then it stops', order);
var rs = B.restore(P);
check(rs && P.regime === 'aristo' && rs.by === 'p5', 'a philosopher-king restores aristocracy');
B.expel(P, 'p5');
P.regime = 'demo';
check(B.restore(P) === null && P.regime === 'demo', 'no philosopher inside -> no restoration');
// tyranny and the conspiracy
P.regime = 'tyranny';
P.chars.p6.cards.soul = { d: 'soul', id: 'tyrant' };
P.chars.p0.cards.soul = { d: 'soul', id: 'wise' };
B.crown(P, B.world('polis'), B.rng(2));
check(P.tyrant === 'p6' || B.soulOf(P, P.tyrant) === 'tyrant', 'the power-hungry soul becomes the tyrant');
P.chars[P.tyrant].open.soul = true;
check(B.weight(P, P.tyrant) === 2, 'the tyrant\'s vote counts double');
var others = P.inside.filter(function (p) { return p !== P.tyrant; });
P.conspiracy = {}; P.conspiracy[others[0]] = true;
var pl = B.plot(P, function () { return 0.99; });
check(pl && pl.kind === 'quiet', 'a small plot that is not found stays quiet');
pl = B.plot(P, function () { return 0.01; });
check(pl && pl.kind === 'found' && pl.victim === others[0], 'a small plot can be found: a plotter is the victim');
for (var o2 = 0; o2 < Math.ceil(others.length / 2); o2++) { P.conspiracy[others[o2]] = true; }
pl = B.plot(P, function () { return 0.01; });
check(pl && pl.kind === 'fall' && pl.tyrant === P.tyrant, 'half the others in the plot: the tyrant falls');
// souls
var Q = B.newGame('polis', ids(6), OPTS, 'souls');
Q.chars.p0.cards.soul = { d: 'soul', id: 'wise' };
var steps = [];
for (d = 0; d < 5; d++) { var sh = B.shiftSoul(Q, 'p0', false); steps.push(sh ? sh.to : '-'); }
check(steps.join(',') === 'honour,greedy,free,tyrant,-', 'a soul degrades along the ladder: wise -> honour -> greedy -> free -> tyrant', steps);
B.shiftSoul(Q, 'p0', true);
check(B.soulOf(Q, 'p0') === 'free', 'and can grow back up a step');

// ------------------------------------------------------------------ special cards
var S = B.newGame('bunker', ids(6), OPTS, 'specials'), Wb2 = B.world('bunker');
function give(p, id) { S.chars[p].sp = [{ id: id, used: false }]; return 0; }
var a0 = JSON.stringify(S.chars.p0.cards.prof), a1 = JSON.stringify(S.chars.p1.cards.prof);
var res = B.play(S, 'p0', give('p0', 'swapprof'), { target: 'p1' }, B.rng(3));
check(res.ok && JSON.stringify(S.chars.p0.cards.prof) === a1 && JSON.stringify(S.chars.p1.cards.prof) === a0, 'swap professions');
check(B.play(S, 'p0', 0, { target: 'p1' }, B.rng(3)).ok === false, 'a used card can\'t be played again');
res = B.play(S, 'p0', give('p0', 'expose'), { target: 'p2', cat: 'health' }, B.rng(3));
check(res.ok && S.chars.p2.open.health, 'expose opens a hidden card');
res = B.play(S, 'p0', give('p0', 'peek'), { target: 'p3', cat: 'phobia' }, B.rng(3));
check(res.ok && res.priv && !S.chars.p3.open.phobia, 'peek: private text, the card stays hidden');
var before = S.inside.map(function (p) { return S.chars[p].cards.bag.id; });
res = B.play(S, 'p0', give('p0', 'chaos'), { cat: 'bag' }, B.rng(3));
var after = S.inside.map(function (p) { return S.chars[p].cards.bag.id; });
check(res.ok && after[1] === before[0] && after[0] === before[before.length - 1], 'chaos: everyone passes the card clockwise');
var pl0 = S.places;
B.play(S, 'p0', give('p0', 'placeplus'), {}, B.rng(3));
check(S.places === pl0 + 1, 'a place added');
B.play(S, 'p0', give('p0', 'veto'), {}, B.rng(3));
check(S.chars.p0.cards.bag.d === 'none' && S.chars.p0.open.bag, 'veto costs the luggage');
S.chars.p1.cards.health = { d: 'health', id: 'asthma', sev: 70 };
B.play(S, 'p0', give('p0', 'cure'), { target: 'p1' }, B.rng(3));
check(!B.isSick(S, 'p1') && /вылечено|cured/.test(B.cardText(S, 'p1', 'health').text), 'cure');
var food0 = S.status.food;
B.play(S, 'p0', give('p0', 'food'), {}, B.rng(3));
check(S.status.food === food0 + 2, 'a meter card changes the meter');
res = B.play(S, 'p0', give('p0', 'reroll'), { cat: 'phobia' }, B.rng(4));
check(res.ok && res.cat === 'phobia', 'reroll one of your own cards');
check(B.canPlay(S, 'p0', { id: 'double', used: false }, 'turn') === false && B.canPlay(S, 'p0', { id: 'double', used: false }, 'discuss') === true, 'a vote card only before the vote');
check(B.canPlay(S, 'p0', { id: 'veto', used: false }, 'after') === true && B.canPlay(S, 'p0', { id: 'veto', used: false }, 'discuss') === false, 'an after-results card only after the results');
var sab = B.sabotage(S, S.traitor);
check(sab && sab.card && B.sabotage(S, S.traitor) === null, 'the traitor\'s sabotage works once');
var P2 = B.newGame('polis', ids(6), OPTS, 'exile');
P2.regime = 'demo';
check(B.canPlay(P2, 'p0', { id: 'exile', used: false }, 'turn') === false, '«exile without trial» only under tyranny');

// ------------------------------------------------------------------ events
var E = B.newGame('polis', ids(8), OPTS, 'events');
E.chars.p3.cards.prof = { d: 'prof', id: 'geometer', yrs: 20 };
var wisest = E.inside.slice().sort(function (a, b) { return B.charAbil(E, b).sci - B.charAbil(E, a).sci; })[0];
var ev = B.resolveEffects(E, 'hemlock', B.rng(5));
check(ev.acts[0] && ev.acts[0].kind === 'hemlock' && ev.acts[0].pid === wisest && E.outList.indexOf(wisest) >= 0, 'hemlock: the wisest citizen is ostracised');
var Ev2 = B.newGame('bunker', ids(8), OPTS, 'events2');
var f0 = Ev2.status.food, w0 = Ev2.status.power;
B.dilemmaOption(Ev2, 'floodstore', 0, B.rng(6));
check(Ev2.status.power === w0 - 2 && Ev2.status.food === f0, 'a dilemma option changes the meters it says');
var allParse = true;
['bunker', 'polis', 'office'].forEach(function (w) {
  var W = B.world(w);
  W.dilemmas.forEach(function (dd) { dd.opts.forEach(function (o) { [o[3], o[6]].forEach(function (e) { if (e === undefined) { return; } var ef = B.effects(e, W.meters); e.split(/\s+/).filter(Boolean).forEach(function (tok) { if (!/^[a-z]+[+-]\d+$/.test(tok) && ['reveal', 'peek', 'cure', 'sick', 'bagloss', 'special', 'soulup', 'souldown', 'decline', 'restore', 'hemlock'].indexOf(tok) < 0) { allParse = false; console.log('    bad effect', w, dd.id, tok); } if (/^([a-z]+)[+-]\d+$/.test(tok) && W.meters.indexOf(tok.replace(/[+-]\d+$/, '')) < 0 && !/^place/.test(tok)) { allParse = false; console.log('    unknown meter', w, dd.id, tok); } }); }); }); });
  W.events.forEach(function (ee) { ee.eff.split(/\s+/).filter(Boolean).forEach(function (tok) { if (/^([a-z]+)[+-]\d+$/.test(tok) && W.meters.indexOf(tok.replace(/[+-]\d+$/, '')) < 0) { allParse = false; console.log('    unknown meter', w, ee.id, tok); } }); });
  W.rooms.concat([]).forEach(function (rm) { rm.eff.split(/\s+/).forEach(function (tok) { if (/^([a-z]+)[+-]\d+$/.test(tok) && W.meters.indexOf(tok.replace(/[+-]\d+$/, '')) < 0 && !/^place/.test(tok)) { allParse = false; console.log('    unknown meter', w, rm.id, tok); } }); });
  W.threats.forEach(function (th) { th.fail.split(/\s+/).forEach(function (tok) { if (W.meters.indexOf(tok.replace(/[+-]\d+$/, '')) < 0) { allParse = false; console.log('    unknown meter', w, th.id, tok); } }); });
});
check(allParse, 'every effect in events, rooms and threats parses and names a real meter');

// ------------------------------------------------------------------ content
var contentOk = true, counters = true, perks = true;
['bunker', 'polis', 'office'].forEach(function (w) {
  var W = B.world(w), known = {};
  Object.keys(W.deck).forEach(function (dk) {
    var seen = {};
    W.deck[dk].forEach(function (c) {
      known[c.id] = 1;
      if (seen[c.id] || !c.ru || !c.en || /[{]/.test(c.en)) { contentOk = false; console.log('    content', w, dk, c.id); }
      seen[c.id] = 1;
      var tg = B.tags(c.tags);
      Object.keys(tg.perk).forEach(function (m) { if (W.meters.indexOf(m) < 0) { perks = false; console.log('    perk meter', w, c.id, m); } });
      Object.keys(tg.ab).forEach(function (a) { if (B.ABIL.indexOf(a) < 0) { contentOk = false; console.log('    ability', w, c.id, a); } });
    });
  });
  W.rooms.forEach(function (rm) { known[rm.id] = 1; });
  W.threats.forEach(function (th) { (th.counters || '').split(/\s+/).filter(Boolean).forEach(function (id) { if (!known[id]) { counters = false; console.log('    counter', w, th.id, id); } }); if (th.okru.indexOf('{who}') < 0 || th.oken.indexOf('{who}') < 0) { contentOk = false; console.log('    who', th.id); } });
  [W.cata, W.rooms, W.threats, W.dilemmas, W.events, W.specials].forEach(function (list) { list.forEach(function (it) { if (!it.ru || !it.en) { contentOk = false; console.log('    text', w, it.id); } }); });
});
check(contentOk, 'decks: unique ids, Russian and English for everything, known abilities');
check(perks, 'perks name real meters');
check(counters, 'threat counters name real cards or rooms');
var Wb3 = B.world('bunker'), Wp3 = B.world('polis');
var sizes = 'bunker: ' + Object.keys(Wb3.deck).map(function (k2) { return k2 + ' ' + Wb3.deck[k2].length; }).join(', ') + ', catastrophes ' + Wb3.cata.length + ', rooms ' + Wb3.rooms.length + ', threats ' + Wb3.threats.length + ', dilemmas ' + Wb3.dilemmas.length + ', events ' + Wb3.events.length + ', specials ' + Wb3.specials.length +
  ' | polis: ' + Object.keys(Wp3.deck).map(function (k2) { return k2 + ' ' + Wp3.deck[k2].length; }).join(', ') + ', troubles ' + Wp3.cata.length + ', city cards ' + Wp3.rooms.length + ', threats ' + Wp3.threats.length + ', dilemmas ' + Wp3.dilemmas.length + ', events ' + Wp3.events.length + ', specials ' + Wp3.specials.length;
console.log('  sizes: ' + sizes);
var Wo3 = B.world('office');
console.log('  sizes: office: ' + Object.keys(Wo3.deck).map(function (k2) { return k2 + ' ' + Wo3.deck[k2].length; }).join(', ') + ', reasons ' + Wo3.cata.length + ', company cards ' + Wo3.rooms.length + ', problems ' + Wo3.threats.length + ', dilemmas ' + Wo3.dilemmas.length + ', events ' + Wo3.events.length + ', specials ' + Wo3.specials.length);
check(B.goalsFor(Wo3).every(function (g) { return ['pair', 'balance', 'oldestout', 'youngestin', 'pet', 'weapon', 'philo'].indexOf(g.id) < 0; }), 'office goals never need biology, animals or philosophers');
check(Wo3.cats.indexOf('bio') < 0 && Wo3.stuff === 'drawer' && Wo3.supply === 'budget', 'office: no biology card, the desk drawer, the budget');
check(Wb3.deck.prof.length >= 70 && Wb3.deck.fact.length >= 80 && Wb3.deck.bag.length >= 60 && Wb3.specials.length >= 40 && Wb3.cata.length >= 25 && Wb3.threats.length >= 25, 'bunker decks are at their target sizes');

// ------------------------------------------------------------------ finale
['bunker', 'polis', 'office'].forEach(function (w) {
  var F1, F2, G1, G2b;
  function mk() {
    var Gx = B.newGame(w, ids(8), OPTS, 'fin-' + w);
    ['p1', 'p3', 'p5', 'p7'].forEach(function (p) { B.expel(Gx, p); });
    Gx.roomsOpen = 5; Gx.threatsOpen = Gx.threats.length;
    return Gx;
  }
  G1 = mk(); G2b = mk();
  F1 = B.finale(G1, null, { outsideChoice: 'storm' }); F2 = B.finale(G2b, null, { outsideChoice: 'storm' });
  check(JSON.stringify(F1) === JSON.stringify(F2), w + ': the finale is the same for the same seed');
  check(F1.threats.length === G1.threats.length && F1.threats.every(function (t) { return t.rule >= 0 && t.rule <= 1 && t.court === null; }), w + ': every threat scored 0..1 without a court');
  check(['thrive', 'barely', 'fall'].indexOf(F1.level) >= 0 && typeof F1.hp === 'number', w + ': a verdict');
  check(F1.outside && F1.outside.choice === 'storm' && typeof F1.outside.win === 'boolean', w + ': the outside group storms');
  check(Object.keys(F1.win).length === 8, w + ': a result for every player');
  check(G1.seats.filter(function (p) { return G1.chars[p].goal; }).every(function (p) { return typeof F1.goals[p] === 'boolean'; }), w + ': every secret goal is judged');
  // the court decides close calls
  var up = {}, down = {};
  G1.threats.forEach(function (tid) { up[tid] = {}; down[tid] = {}; G1.inside.forEach(function (p) { up[tid][p] = { up: 8, down: 0 }; down[tid][p] = { up: 0, down: 8 }; }); });
  var Fu = B.finale(mk(), up, {}), Fd = B.finale(mk(), down, {});
  check(Fu.threats.every(function (t, i) { return t.final >= Fd.threats[i].final; }) && Fu.threats.some(function (t, i) { return t.final > Fd.threats[i].final; }), w + ': thumbs up raise and thumbs down lower each threat\'s score');
  var text = JSON.stringify(F1.chapters);
  check(F1.chapters.length >= 2 && F1.chapters[F1.chapters.length - 1].end && !/undefined|NaN|\{who\}/.test(text), w + ': the epilogue has chapters, an ending, and no holes', text.slice(0, 200));
  // modes
  var Gm = mk(); Gm.opts = JSON.parse(JSON.stringify(OPTS)); Gm.opts.mode = 'rescue';
  var Fm = B.finale(Gm, null, {});
  check(Gm.inside.every(function (p) { return p === Gm.traitor || Fm.win[p] === true; }), w + ': «Спасение»: everyone inside wins');
  if (w === 'office') { return; }
  var Gr = mk(); Gr.opts = JSON.parse(JSON.stringify(OPTS)); Gr.opts.mode = 'rebirth';
  Gr.inside.forEach(function (p) { Gr.chars[p].cards.bio = { d: 'bio', sex: 'm', age: 30 }; });
  var Fr = B.finale(Gr, null, {});
  check(!Fr.pair && Gr.inside.every(function (p) { return p === Gr.traitor || Fr.win[p] === false; }), w + ': «Возрождение»: no fertile pair -> nobody inside wins');
});
var Pt = B.newGame('polis', ids(6), OPTS, 'tyr-end');
['p1', 'p2', 'p3'].forEach(function (p) { B.expel(Pt, p); });
Pt.regime = 'tyranny'; Pt.tyrant = 'p0'; Pt.everTyrant = true;
var Ft = B.finale(Pt, null, {});
check(Ft.tyrantRules && Ft.regimeGoal && (Ft.win.p4 === false || Pt.traitor === 'p4'), 'tyranny at the end: the tyrant rules and the other citizens don\'t win');

console.log('\n' + n + ' checks, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
