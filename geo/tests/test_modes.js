#!/usr/bin/env node
/* 1.2.0: the data and the logic of the new content and modes (no browser):  node tests/test_modes.js [en|ru]
 * Data integrity (no duplicates, a name in both languages, valid coordinates inside the map, flags on disk), every new
 * question kind generated many times (four distinct options, the right one right, nothing that would also be right),
 * every mode in every region and difficulty, the no-repeat memory (a whole pool before anything repeats, per mode
 * and language), pin scoring and the projection both ways, higher-or-lower ratios, neighbours, clue points, ES5. */
var fs = require('fs'), vm = require('vm'), path = require('path');
var SRC = path.join(__dirname, '..', 'src'), ROOT = path.join(__dirname, '..');
var LANG = process.argv[2] === 'ru' ? 'ru' : 'en', EN = LANG === 'en';
console.log('language:', LANG);
var mem = {};
var ctx = { TV: { lang: LANG } }; vm.createContext(ctx);
['data-geo.js', 'data-countries.js', 'data-places.js', 'data-adm.js', 'history.js', 'core.js', 'places.js', 'modes.js'].forEach(function (f) {
  vm.runInContext(fs.readFileSync(path.join(SRC, f), 'utf8'), ctx, { filename: f });
});
vm.runInContext('this.G = GeoCore; this.M = GeoModes; this.P = GeoPlaces; this.H = GeoHistory; this.GEO = GEO; this.RAW = GEO_PLACES; this.ADM = GEO_ADM;', ctx);
var G = ctx.G, M = ctx.M, P = ctx.P, H = ctx.H, GEO = ctx.GEO, RAW = ctx.RAW;
H.use({ get: function (k, d) { return mem[k] === undefined ? d : JSON.parse(mem[k]); }, set: function (k, v) { mem[k] = JSON.stringify(v); } });
var pass = 0, fail = 0;
function check(c, label, extra) { if (c) { pass++; } else { fail++; if (fail < 60) { console.log('  FAIL  ' + label + (extra !== undefined ? ' -- ' + extra : '')); } } }
function rngOf(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
var RU_RE = /^[А-ЯЁа-яё0-9 .,'’()«»!—–-]+$/, EN_RE = /^[A-Za-z\u00c0-\u024f0-9 .,'’()!—–\/-]+$/;
function inMap(lat, lon) { var p = P.project(lon, lat); return p[0] >= 0 && p[0] <= GEO.w && p[1] >= 0 && p[1] <= GEO.h; }

/* ---------------------------------------------------------------- data integrity */
var ids = {};
function item(kind, it) {
  var tag = kind + ' ' + it.id;
  check(!ids[kind + ':' + it.id], 'unique id ' + tag); ids[kind + ':' + it.id] = 1;
  check(typeof it.ru === 'string' && RU_RE.test(it.ru) && /[А-ЯЁа-яё]/.test(it.ru), 'Russian name ' + tag, it.ru);
  check(typeof it.en === 'string' && EN_RE.test(it.en) && /[A-Za-z]/.test(it.en), 'English name ' + tag, it.en);
  if (it.lat !== undefined) {
    check(isFinite(it.lat) && isFinite(it.lon) && Math.abs(it.lat) <= 90 && Math.abs(it.lon) <= 180, 'coordinates ' + tag);
    check(inMap(it.lat, it.lon) || it.lat < -58, 'on the map ' + tag);
  }
}
P.cities.forEach(function (c) {
  item('city', c);
  check(!!G.country(c.iso), 'city country known ' + c.id, c.iso);
  if ((c.iso === 'RU' || c.iso === 'US') && c.id !== 'cap-us') { check(!!c.adm && !!P.adm(c.adm), 'city region ' + c.id, c.adm); }
});
P.sights.forEach(function (s) { item('sight', s); check(!!G.country(s.iso) || s.iso === 'VA', 'sight country ' + s.id); });
P.nature.forEach(function (n) { item('nature', n); n.isos.forEach(function (i) { check(!!G.country(i), 'nature country ' + n.id + ' ' + i); }); if (n.h) { check(n.h > 100 && n.h < 9000, 'height ' + n.id); } });
P.terr.forEach(function (t) { item('terr', t); check(fs.existsSync(path.join(SRC, 'flags', t.flag + '.svg')), 'territory flag file ' + t.flag); });
var cityNames = {};
P.cities.forEach(function (c) { var k = c.iso + ':' + G.norm(c.name); check(!cityNames[k], 'no two cities named the same in one country: ' + c.name); cityNames[k] = 1; });
['ru', 'us'].forEach(function (k) {
  var s = P.SETS[k];
  check(s.items.length === (k === 'ru' ? 85 : 50), k + ': number of regions', s.items.length);
  var seen = {}, caps = {};
  s.items.forEach(function (it) {
    check(RU_RE.test(it.name) && EN_RE.test(it.name_en), k + ' names ' + it.id, it.name + ' / ' + it.name_en);
    check(!seen[it.title], k + ' unique name ' + it.title); seen[it.title] = 1;
    if (it.cap) { check(!caps[it.cap], k + ' unique centre ' + it.cap); caps[it.cap] = 1; check(!!it.pos && inMap(it.pos[0], it.pos[1]), k + ' centre position ' + it.id); }
    check(!!s.pathOf[it.id], k + ' map path ' + it.id);
    check(!!s.info[it.id] && s.info[it.id].nb.every(function (x) { return !!s.byId[x]; }), k + ' neighbours are regions of the set ' + it.id);
    s.info[it.id].nb.forEach(function (x) { check(s.info[x].nb.indexOf(it.id) >= 0, k + ' neighbours both ways ' + it.id + '/' + x); });
  });
});
check(P.SETS.ru.byId['RU-CR'] && P.SETS.ru.byId['RU-SEV'], 'borders decision: Crimea and Sevastopol are regions of Russia');
check(P.SETS.ru.info['RU-TA'].nb.indexOf('RU-BA') >= 0 && P.SETS.us.info['US-TX'].nb.indexOf('US-OK') >= 0, 'neighbours: Tatarstan–Bashkortostan, Texas–Oklahoma');
check(P.SETS.ru.byId['RU-TA'].cap === (EN ? 'Kazan' : 'Казань') && P.SETS.us.byId['US-NY'].cap === (EN ? 'Albany' : 'Олбани'), 'centres: Kazan, Albany');
G.all().forEach(function (iso) {
  var f = P.facts(iso);
  check(!!f && f.pop > 5000 && f.area > 0 && !!f.sub, 'facts of ' + iso);
  f.cur.forEach(function (c) { check(!!P.curName(c), 'currency name ' + iso + ' ' + c); });
  f.lang.forEach(function (c) { check(!!P.langName(c), 'language name ' + iso + ' ' + c); });
});
check(P.facts('RU').cur[0] === 'RUB' && P.facts('BG').cur[0] === 'EUR' && P.facts('HU').lang[0] === 'hu', 'facts: Russia rouble, Bulgaria euro (since 2026), Hungarian');
check(P.facts('RU').pop > 1.3e8 && P.facts('RU').area > 1.6e7 && P.facts('CN').pop > 1.3e9, 'population / area are sane');
['eiffel', 'kremlin', 'liberty', 'tajmahal', 'redeemer'].forEach(function (id) { check(!!P.sight(id), 'sight ' + id); });

/* the projection both ways, distances, pin points */
[[2.35, 48.86], [-74, 40.7], [151.2, -33.9], [37.6, 55.75], [179.5, 64], [-168.5, 65.6], [-70, -50]].forEach(function (ll) {
  var p = P.project(ll[0], ll[1]), back = P.unproject(p[0], p[1]);
  check(Math.abs(back[0] - ll[0]) < 1e-6 && Math.abs(back[1] - ll[1]) < 1e-6, 'projection round trip ' + ll);
});
var k = GEO.w / (2 * Math.PI), pr = P.project(2.6, 46.5);
check(Math.abs(pr[0] - GEO.info.FR.c[0]) < 20 && Math.abs(pr[1] - GEO.info.FR.c[1]) < 20, 'the projection matches the map (France)', pr);
check(Math.abs(P.dist(51.5074, -0.1278, 48.8566, 2.3522) - 344) < 5, 'London–Paris ≈ 344 km', P.dist(51.5074, -0.1278, 48.8566, 2.3522));
check(P.pinPoints(0, 'world') === 1000 && P.pinPoints(1500, 'world') === 368 && P.pinPoints(20000, 'world') === 0, 'pin points');
check(P.pinPoints(100, 'europe') < P.pinPoints(100, 'world'), 'a smaller window wants a closer pin');
void k;

/* ---------------------------------------------------------------- every new kind, many times */
var NEW = ['city', 'sight', 'nature', 'river', 'terr', 'cur', 'curr', 'lang'], ADMK = ['ashape', 'acap', 'acapr', 'amap', 'acity', 'asight'], made = 0;
function checkQ(q, tag) {
  made++;
  check(q.options.length === 4 && q.ids.length === 4, '4 options ' + tag, JSON.stringify(q.options));
  var seen = {}, dup = false;
  q.options.forEach(function (o) { var x = G.norm(o); if (!o || seen[x]) { dup = true; } seen[x] = 1; });
  check(!dup, 'options distinct ' + tag, q.options.join(' | '));
  check(q.correct >= 0 && q.correct < 4, 'right index ' + tag);
  check(!!M.prompt(q) && !!M.label(q), 'prompt and label ' + tag);
}
function wrongIds(q) { return q.ids.filter(function (d, i) { return i !== q.correct; }); }
NEW.forEach(function (kind) {
  ['world', 'europe', 'asia', 'africa', 'america', 'oceania'].forEach(function (region) {
    ['easy', 'medium', 'hard'].forEach(function (diff) {
      var s = G.spec(kind), pool = s.pool(region, null, 2, diff);
      pool.forEach(function (subj, n) {
        for (var sd = 0; sd < 2; sd++) {
          var q = s.make(subj, diff, rngOf(n * 13 + sd * 7 + diff.length), null, region), tag = kind + '/' + region + '/' + diff + '/' + subj;
          if (!q) { check(false, 'question made ' + tag); continue; }
          checkQ(q, tag);
          var w = wrongIds(q);
          if (kind === 'city' || kind === 'sight') { var it = kind === 'city' ? P.city(subj) : P.sight(subj); check(q.ids[q.correct] === it.iso && w.indexOf(it.iso) < 0, 'right country ' + tag); }
          if (kind === 'nature' || kind === 'river') {
            var n2 = P.feature(subj), nb = {};
            n2.isos.forEach(function (i) { nb[i] = 1; (GEO.info[i] ? GEO.info[i].nb : []).forEach(function (x) { nb[x] = 1; }); });
            check(n2.isos.indexOf(q.ids[q.correct]) >= 0 && w.every(function (x) { return !nb[x]; }), 'no wrong answer is (or borders) a country of it ' + tag, q.options.join(' | '));
          }
          if (kind === 'cur') { var own = P.facts(subj).curAll.map(function (c) { return G.norm(P.curName(c)); }); check(w.every(function (c) { return own.indexOf(G.norm(P.curName(c))) < 0; }), 'wrong currency is not one of the country ' + tag); }
          if (kind === 'lang') { var ol = P.facts(subj).langAll; check(w.every(function (c) { return ol.indexOf(c) < 0; }), 'wrong language is not official there ' + tag, q.options.join(' | ')); }
          if (kind === 'curr') { check(w.every(function (x) { return P.facts(x).curAll.indexOf(subj) < 0; }), 'no other country that uses the currency ' + tag); }
          if (kind === 'terr') { var t = P.territory(subj); check(w.indexOf(t.owner) < 0, 'territory: its country is not offered ' + tag); }
          if (diff !== 'hard' && kind === 'terr') { check(false, 'territories only at hard'); }
        }
      });
      if (kind === 'terr') { check(diff === 'hard' || G.spec('terr').pool(region, null, 2, diff).length === 0, 'territories only at Hard ' + region + '/' + diff); }
    });
  });
});
ADMK.forEach(function (kind) {
  ['russia', 'usa'].forEach(function (region) {
    ['easy', 'hard'].forEach(function (diff) {
      var s = G.spec(kind), pool = s.pool(region, null, 2, diff), set = P.setOf(region);
      check(pool.length >= 5, kind + '/' + region + ': a pool', pool.length);
      pool.forEach(function (subj, n) {
        var q = s.make(subj, diff, rngOf(n + 3), null, region), tag = kind + '/' + region + '/' + diff + '/' + subj;
        checkQ(q, tag);
        check(q.ids.every(function (x) { return !!set.byId[x]; }), 'options are regions of the set ' + tag);
        if (kind === 'acity') { check(q.ids[q.correct] === P.city(subj).adm, 'the city is in the right region ' + tag); }
        if (kind === 'acap') { check(q.ids.every(function (x) { return !!set.byId[x].cap; }), 'every offered centre is a centre ' + tag); }
      });
    });
  });
});
check(G.spec('acap').pool('russia', null, 2, 'hard').indexOf('RU-OMS') < 0, 'no centre question that answers itself (Omsk Oblast → Omsk)');
console.log('new questions generated and checked:', made);

/* ---------------------------------------------------------------- rounds of every mode */
M.MODES.forEach(function (mode) {
  M.regionsOf(mode).forEach(function (region) {
    M.typesOf(mode).forEach(function (type) {
      if (!M.typeOk(mode, type, region)) { return; }
      G.DIFFS.forEach(function (diff) {
        var r = M.round({ mode: mode, type: type, region: region, diff: diff, count: 10, rng: rngOf(region.length * 31 + diff.length) }), tag = mode + '/' + type + '/' + region + '/' + diff;
        var hk = r.map(function (q) { return q.hk; });
        check(hk.every(Boolean) && hk.filter(function (x, i) { return hk.indexOf(x) === i; }).length === hk.length, 'no question twice in a round ' + tag);
        if (mode !== 'blitz') { check(r.length >= Math.min(10, M.poolCount(mode, type, region, diff)) - (mode === 'pin' ? 3 : 0), 'round length ' + tag, r.length + ' / ' + M.poolCount(mode, type, region, diff)); }
        r.forEach(function (q) {
          if (mode === 'pin') {
            var w = P.WINDOWS[region];
            check(P.inWindow(P.project(q.lon, q.lat), w), 'the place is inside the window ' + tag + ' ' + q.key);
            if (region === 'russia') { check(q.iso === 'RU', 'Russia pins are in Russia ' + q.key); }
          } else if (mode === 'hilo') {
            check(q.options.length === 2 && q.values[q.correct] >= q.values[1 - q.correct], 'higher-or-lower: the bigger is right ' + tag);
            var ratio = Math.max(q.values[0], q.values[1]) / Math.min(q.values[0], q.values[1]);
            check(ratio >= 1.09, 'higher-or-lower: not a coin toss (ratio ' + ratio.toFixed(2) + ') ' + tag);
            if (region !== 'world') { check(q.ids.every(function (i) { return G.country(i).region === region; }), 'higher-or-lower in the region ' + tag); }
          } else if (mode === 'clues') {
            check(q.options.length === 6 && q.ids[q.correct] === q.iso && q.clues.length === M.CLUE_COUNT && q.clues[M.CLUE_COUNT - 1].flag === q.iso, 'clues: six options, six clues ending with the flag ' + tag);
            var nm = G.norm(G.country(q.iso).name);
            check(q.clues.every(function (c) { return c.flag || (c.v && G.norm(c.v).indexOf(nm) < 0); }), 'clues never name the country ' + tag, G.country(q.iso).name + ': ' + JSON.stringify(q.clues));
          } else if (mode === 'nb') {
            var set = P.setOf(region), nbl = set ? set.info[q.id].nb : GEO.info[q.id].nb;
            check(q.options.length === M.NB_OPTIONS && q.right.length >= 2, 'neighbours: seven names, at least two right ' + tag);
            q.ids.forEach(function (x, i) { check((nbl.indexOf(x) >= 0) === (q.right.indexOf(i) >= 0), 'neighbours: right = borders ' + tag + ' ' + q.id + '/' + x); });
          } else if (mode === 'blitz' || mode === 'quiz') {
            check(q.options.length === 4, 'four options ' + tag);
          }
        });
      });
    });
  });
});
var nbq = M.nbRound({ region: 'europe', diff: 'hard', count: 10, rng: rngOf(4) })[0];
check(M.nbPoints(nbq, nbq.right).pts === 100 * nbq.right.length + 100 && M.nbPoints(nbq, []).pts === 0, 'neighbours points: all right + bonus, nothing = 0');
var wrongOne = [0, 1, 2, 3, 4, 5, 6].filter(function (i) { return nbq.right.indexOf(i) < 0; })[0];
check(M.nbPoints(nbq, nbq.right.concat([wrongOne])).pts === 100 * nbq.right.length - 50, 'neighbours points: a mistake costs 50 and the bonus');
check(M.cluePoints(true, 1, 'easy') === 300 && M.cluePoints(true, 6, 'easy') === 50 && M.cluePoints(true, 1, 'medium') === 450 && M.cluePoints(false, 1, 'hard') === 0, 'clue points');
check(M.blitzPoints(true, 1) === 100 && M.blitzPoints(true, 4) === 130 && M.blitzPoints(true, 20) === 150 && M.blitzPoints(false, 5) === 0, 'blitz points');

/* ---------------------------------------------------------------- no repeats: a whole pool before anything comes back */
function cycle(mode, type, region, diff) {
  /* every kind of question cycles through its own pool (kinds are spread evenly over a round) */
  var name = H.name(LANG, mode, region), seen = {}, first = {}, count = {}, rounds = 0, r, fam, res = { ok: true, info: [] }, sizes = {};
  function famOf(hk) { var f = hk.split(':')[0]; return f === 'capr' ? 'cap' : f; }
  if (mode === 'quiz') {
    G.kindsFor(type, region).forEach(function (kd) { var sp = G.spec(kd); sp.pool(region, null, 2, diff).forEach(function (s2) { var f = famOf(sp.hk(s2)); sizes[f] = (sizes[f] || {}); sizes[f][sp.hk(s2)] = 1; }); });
  }
  while (rounds < 120) {
    r = M.round({ mode: mode, type: type, region: region, diff: diff, count: 10, rng: rngOf(rounds + 99), hist: name });
    r.forEach(function (q) {
      fam = mode === 'quiz' ? famOf(q.hk) : mode;
      count[fam] = (count[fam] || 0) + 1;
      if (seen[q.hk] && first[fam] === undefined) { first[fam] = Object.keys(seen).filter(function (h) { return (mode === 'quiz' ? famOf(h) : mode) === fam; }).length; }
      seen[q.hk] = 1;
      H.mark(name, q.hk);
    });
    rounds++;
  }
  Object.keys(first).forEach(function (f) {
    var size = mode === 'quiz' ? Object.keys(sizes[f] || {}).length : M.poolCount(mode, type, region, diff);
    res.info.push(f + ': first repeat after ' + first[f] + ' of ' + size);
    if (first[f] < size - 10) { res.ok = false; }
  });
  return res;
}
[['quiz', 'flag', 'europe', 'medium'], ['quiz', 'places', 'world', 'hard'], ['pin', 'all', 'europe', 'hard'], ['quiz', 'mix', 'russia', 'hard'], ['clues', 'mix', 'africa', 'hard'], ['nb', 'mix', 'usa', 'hard'], ['hilo', 'pop', 'europe', 'hard']].forEach(function (c) {
  var res = cycle(c[0], c[1], c[2], c[3]), tag = c.join('/');
  check(res.ok, 'no repeat until the pool is through: ' + tag, res.info.join('; '));
  if (c[1] === 'places') { console.log('  cycling ' + tag + ': ' + res.info.join('; ')); }
});
/* after the cycle: the last asked ones do not come straight back */
(function () {
  var name = H.name(LANG, 'quiz', 'oceania'), last = [], r, i;
  for (i = 0; i < 6; i++) { r = G.makeRound({ type: 'flag', region: 'oceania', diff: 'hard', count: 10, rng: rngOf(i), hist: name }); r.forEach(function (q) { H.mark(name, q.hk); }); if (i === 5) { last = r.map(function (q) { return q.hk; }); } }
  var next = G.makeRound({ type: 'flag', region: 'oceania', diff: 'hard', count: 3, rng: rngOf(77), hist: name }).map(function (q) { return q.hk; });
  check(next.every(function (h) { return last.slice(-3).indexOf(h) < 0; }), 'a new cycle does not start with the questions just asked', next + ' / ' + last);
})();
check(H.name('en', 'quiz', 'world') !== H.name('ru', 'quiz', 'world') && H.name('en', 'pin', 'world') !== H.name('en', 'quiz', 'world'), 'history per language and mode');
/* the memory survives (it is in the store) and can be cleared */
var kept = JSON.parse(mem.seen || '{}');
check(Object.keys(kept).length >= 5, 'the history is kept in the store', Object.keys(kept).length);
H.clear(); check(H.count(H.name(LANG, 'quiz', 'europe')) === 0, 'the history can be cleared (statistics reset)');

/* ---------------------------------------------------------------- content size (README / changelog) */
var before = 0, after = 0;
['flag', 'shape', 'cap', 'capr', 'map'].forEach(function (kd) { before += G.spec(kd).pool('world', null, 2, 'hard').length; });
G.TYPES.forEach(function (t) { G.kindsFor(t, 'world').forEach(function (kd) { if (t !== 'mix') { after += G.spec(kd).pool('world', null, 2, 'hard').length; } }); });
['russia', 'usa'].forEach(function (r) { ['shape', 'capital', 'map', 'places'].forEach(function (t) { G.kindsFor(t, r).forEach(function (kd) { after += G.spec(kd).pool(r, null, 2, 'hard').length; }); }); });
var pins = M.pinPool('all', 'world', 2).length + M.pinPool('all', 'russia', 2).length + M.pinPool('all', 'usa', 2).length;
var nbs = M.poolCount('nb', 'mix', 'world', 'hard') + M.poolCount('nb', 'mix', 'russia', 'hard') + M.poolCount('nb', 'mix', 'usa', 'hard');
console.log('questions (subject × kind): 1.1.0 = ' + before + ', quiz now = ' + after + ', + pins ' + pins + ', neighbours ' + nbs + ', clues ' + M.poolCount('clues', 'mix', 'world', 'hard') + ', higher-or-lower pairs: thousands');
check(after + pins + nbs >= before * 3, 'at least three times the questions of 1.1.0', (after + pins + nbs) + ' vs ' + before);

/* ---------------------------------------------------------------- ES5 of every script (acorn from tools/) */
try {
  var acorn = require(path.join(ROOT, 'tools', 'node_modules', 'acorn'));
  ['history.js', 'places.js', 'modes.js', 'core.js', 'game.js', 'screens.js', 'party-mode.js'].forEach(function (f) {
    var ok = true; try { acorn.parse(fs.readFileSync(path.join(SRC, f), 'utf8'), { ecmaVersion: 5 }); } catch (e) { ok = false; }
    check(ok, 'ES5: ' + f);
  });
  var okMap = true; try { acorn.parse(fs.readFileSync(path.join(ROOT, '..', 'party', 'phone', 'map.js'), 'utf8'), { ecmaVersion: 5 }); } catch (e) { okMap = false; }
  check(okMap, 'ES5: party/phone/map.js');
} catch (e) { console.log('(acorn not installed in tools/: ES5 check skipped)'); }

console.log((fail ? 'FAILED ' : 'OK ') + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
