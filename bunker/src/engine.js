/* «Бункер» / «Полис» — the rules without a browser: dealing characters, card texts, the vote table, votes with
   weights and special cards, ties, the Polis regimes (decline, tyranny, conspiracy), the finale (perks, threats with
   rule-based scoring and the survivors' court, food, the verdict, the outside group, the traitor, secret goals, bets,
   badges) and the epilogue. No DOM, no hub: tests/test_engine.js runs it in Node with a seed.
   Every secret (characters, goals, the traitor) lives only in the state objects this file works on. */
var Bunker = (function () {
  'use strict';
  var B = {};
  var NODE = typeof module !== 'undefined' && module.exports;
  function data(name, file) {
    if (typeof window !== 'undefined' && window[name]) { return window[name]; }
    if (NODE) { return require('./' + file); }
    return null;
  }
  var EN = typeof LANG !== 'undefined' && LANG === 'en';
  B.setLang = function (l) { EN = l === 'en'; };
  function T(ru, en) { return EN && en !== undefined && en !== null ? en : ru; }
  B.T = T;
  B.MIN = 4;
  B.MAX = 16;
  B.ROUNDS = 5;

  /* ------------------------------------------------------------------ random */
  function hash(s) {
    var h = 1779033703 ^ s.length, i;
    for (i = 0; i < s.length; i++) { h = Math.imul(h ^ s.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  }
  B.rng = function (seed) {
    var a = typeof seed === 'number' ? seed >>> 0 : hash(String(seed));
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  B.shuffle = function (a, r) {
    var o = a.slice(), i, j, t;
    for (i = o.length - 1; i > 0; i--) { j = Math.floor(r() * (i + 1)); t = o[i]; o[i] = o[j]; o[j] = t; }
    return o;
  };
  function pickW(list, w, r) {
    var tot = 0, i, x;
    for (i = 0; i < list.length; i++) { tot += w(list[i]); }
    x = r() * tot;
    for (i = 0; i < list.length; i++) { x -= w(list[i]); if (x < 0) { return list[i]; } }
    return list[list.length - 1];
  }
  function ri(r, a, b) { return a + Math.floor(r() * (b - a + 1)); }

  /* -------------------------------------------------------------------- tags */
  var ABIL = ['med', 'eng', 'food', 'def', 'mor', 'sci', 'kid', 'surv', 'lead', 'faith', 'gold'];
  B.ABIL = ABIL;
  var tagCache = {};
  B.tags = function (s) {
    s = s || '';
    if (tagCache[s]) { return tagCache[s]; }
    var o = { ab: {}, perk: {}, flag: {}, trig: null, tier: 0, adult: false, neg: 0 }, parts = s.split(/\s+/), i, m;
    for (i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (!p) { continue; }
      if (p === '18') { o.adult = true; }
      else if ((m = /^p:([a-z]+)([+-]\d+)$/.exec(p))) { o.perk[m[1]] = (o.perk[m[1]] || 0) + parseInt(m[2], 10); }
      else if ((m = /^t:([a-z]+)$/.exec(p))) { o.trig = m[1]; }
      else if ((m = /^tier(\d)$/.exec(p))) { o.tier = +m[1]; }
      else if ((m = /^(risk|con)(\d+)$/.exec(p))) { o.neg += +m[2]; o.flag[m[1]] = +m[2]; }
      else if ((m = /^([a-z]+)(-?\d+)$/.exec(p))) { o.ab[m[1]] = (o.ab[m[1]] || 0) + parseInt(m[2], 10); }
      else { o.flag[p] = 1; }
    }
    tagCache[s] = o;
    return o;
  };
  /* "food+2 power-1 @eng2 place+1 reveal" -> {meters: {food: 2}, ab: {eng: 2}, place: 1, acts: ['reveal']} */
  B.effects = function (s, meters) {
    var o = { meters: {}, ab: {}, place: 0, acts: [], adult: false }, parts = (s || '').split(/\s+/), i, m;
    for (i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (!p) { continue; }
      if (p === '18') { o.adult = true; }
      else if ((m = /^@([a-z]+)(-?\d+)$/.exec(p))) { o.ab[m[1]] = (o.ab[m[1]] || 0) + parseInt(m[2], 10); }
      else if ((m = /^place([+-]\d+)$/.exec(p))) { o.place += parseInt(m[1], 10); }
      else if ((m = /^([a-z]+)([+-]\d+)$/.exec(p))) { if (!meters || meters.indexOf(m[1]) >= 0) { o.meters[m[1]] = (o.meters[m[1]] || 0) + parseInt(m[2], 10); } }
      else { o.acts.push(p); }
    }
    return o;
  };

  /* ------------------------------------------------------------------- worlds */
  var WORLDS = {};
  function rows(list, keys) {
    var out = [], i, j;
    for (i = 0; i < (list || []).length; i++) {
      var o = {};
      for (j = 0; j < keys.length; j++) { o[keys[j]] = list[i][j]; }
      out.push(o);
    }
    return out;
  }
  B.world = function (id) {
    id = id === 'polis' || id === 'office' ? id : 'bunker';
    if (WORLDS[id]) { return WORLDS[id]; }
    var polis = id === 'polis', office = id === 'office', letter = polis ? 'p' : (office ? 'o' : 'b');
    var D = polis ? data('PL_DECK', 'deck_polis.js') : (office ? data('OF_DECK', 'deck_office.js') : data('BK_DECK', 'deck_bunker.js'));
    var Wd = polis ? data('PL_WORLD', 'world_polis.js') : (office ? data('OF_WORLD', 'world_office.js') : data('BK_WORLD', 'world_bunker.js'));
    var E = polis ? data('PL_EVENTS', 'events_polis.js') : (office ? data('OF_EVENTS', 'events_office.js') : data('BK_EVENTS', 'events_bunker.js'));
    /* the office shares the Bunker's hobbies; a food perk becomes a morale perk there (snacks for the team) */
    if (office && !D.hobby) { D.hobby = data('BK_DECK', 'deck_bunker.js').hobby.map(function (h) { return [h[0], h[1], h[2], h[3].replace(/p:food/g, 'p:mor')]; }); }
    var S = data('SPECIALS', 'specials.js');
    var SB = data('SABOTAGE', 'specials.js');
    if (S && S.SPECIALS) { SB = S.SABOTAGE; S = S.SPECIALS; }
    var W = { id: id, polis: polis, office: office, letter: letter, meters: Wd.meters, base: Wd.base, supply: polis ? 'grain' : (office ? 'budget' : 'food'),
              cats: polis ? ['prof', 'bio', 'health', 'prop', 'soul', 'fact1', 'fact2'] : (office ? ['prof', 'health', 'hobby', 'skeleton', 'habit', 'drawer', 'fact1', 'fact2'] : ['prof', 'bio', 'health', 'hobby', 'phobia', 'trait', 'bag', 'fact1', 'fact2']),
              stuff: polis ? 'prop' : (office ? 'drawer' : 'bag'), deck: {}, byId: {} };
    var k;
    for (k in D) {
      if (!D.hasOwnProperty(k)) { continue; }
      W.deck[k] = rows(D[k], k === 'soul' ? ['id', 'ru', 'en', 'tags', 'dru', 'den', 'w'] : ['id', 'ru', 'en', 'tags']);
      W.byId[k] = {};
      for (var i = 0; i < W.deck[k].length; i++) { W.byId[k][W.deck[k][i].id] = W.deck[k][i]; }
    }
    W.cata = rows(Wd.catastrophes, ['id', 'ru', 'dru', 'en', 'den', 'months', 'needs', 'start', 'flags']);
    W.rooms = rows(Wd.rooms, ['id', 'ru', 'dru', 'en', 'den', 'eff']);
    W.threats = rows(Wd.threats, ['id', 'ru', 'dru', 'en', 'den', 'w', 'need', 'fail', 'trig', 'counters', 'okru', 'failru', 'oken', 'failen']);
    W.dilemmas = rows(E.dilemmas, ['id', 'ru', 'dru', 'en', 'den', 'opts']);
    W.events = rows(E.events, ['id', 'ru', 'dru', 'en', 'den', 'eff']);
    W.regimes = polis ? rows(Wd.regimes, ['id', 'ru', 'en', 'dru', 'den', 'rru', 'ren', 'gru', 'gen']) : [];
    W.specials = rows(S, ['id', 'w', 'when', 'tgt', 'eff', 'arg', 'n', 'ru', 'tru', 'en', 'ten']).filter(function (s) { return s.w === '*' || s.w === letter; });
    W.sabotage = rows(SB, ['id', 'w', 'eff', 'ru', 'tru', 'en', 'ten']).filter(function (s) { return s.w === letter; });
    function index(list) { var o = {}; for (var j = 0; j < list.length; j++) { o[list[j].id] = list[j]; } return o; }
    W.cataBy = index(W.cata); W.roomBy = index(W.rooms); W.threatBy = index(W.threats); W.dilBy = index(W.dilemmas);
    W.eventBy = index(W.events); W.specBy = index(W.specials); W.sabBy = index(W.sabotage); W.regBy = index(W.regimes);
    WORLDS[id] = W;
    return W;
  };
  B.deckOf = function (cat) { return cat === 'fact1' || cat === 'fact2' ? 'fact' : cat; };

  /* ------------------------------------------------------------- vocabulary */
  B.catName = function (W, cat) {
    var n = {
      prof: W.polis ? [T('Занятие', 'Occupation'), T('Зан', 'Job')] : (W.office ? [T('Должность', 'Job title'), T('Долж', 'Job')] : [T('Профессия', 'Profession'), T('Проф', 'Job')]),
      skeleton: [T('Скелет в шкафу', 'Skeleton in the closet'), T('Скел', 'Skel')], habit: [T('Офисная привычка', 'Office habit'), T('Прив', 'Habit')],
      drawer: [T('Ящик стола', 'Desk drawer'), T('Ящик', 'Drawer')],
      bio: [T('Биология', 'Biology'), T('Био', 'Bio')], health: [T('Здоровье', 'Health'), T('Здор', 'Hlth')],
      hobby: [T('Хобби', 'Hobby'), T('Хоб', 'Hob')], phobia: [T('Фобия', 'Phobia'), T('Фоб', 'Fear')],
      trait: [T('Характер', 'Character'), T('Хар', 'Char')], bag: [T('Багаж', 'Luggage'), T('Баг', 'Lugg')],
      prop: [T('Имущество', 'Property'), T('Имущ', 'Prop')], soul: [T('Душа', 'Soul'), T('Душа', 'Soul')],
      fact1: [T('Факт', 'Fact'), T('Ф1', 'F1')], fact2: [T('Факт', 'Fact'), T('Ф2', 'F2')]
    }[cat] || [cat, cat];
    return n;
  };
  B.meterName = function (m) {
    return ({ food: T('Еда', 'Food'), water: T('Вода', 'Water'), power: T('Энергия', 'Power'), air: T('Воздух', 'Air'),
              med: T('Лекарства', 'Medicine'), mor: T('Настроение', 'Morale'), def: T('Оборона', 'Defence'),
              grain: T('Зерно', 'Grain'), walls: T('Стены', 'Walls'), gold: T('Казна', 'Treasury'), faith: T('Милость богов', 'Gods\' favour'),
              harm: T('Лад', 'Harmony'), health: T('Здоровье', 'Health'), budget: T('Бюджет', 'Budget'), deadline: T('Сроки', 'Deadlines'),
              coffee: T('Кофе', 'Coffee'), rep: T('Репутация', 'Reputation'), it: T('Серверы', 'Servers') })[m] || m;
  };
  B.abilName = function (W, a) {
    if (W && W.office) {
      return ({ med: T('забота о людях', 'looking after people'), eng: T('техника', 'tech'), food: T('кухня', 'the kitchen'), def: T('юристы и безопасность', 'legal and security'),
                mor: T('настроение', 'morale'), sci: T('аналитика', 'analytics'), kid: T('наставничество', 'mentoring'), surv: T('продажи', 'sales'),
                lead: T('управление', 'management'), faith: T('вера', 'faith'), gold: T('финансы', 'finance') })[a] || a;
    }
    return ({ med: T('медицина', 'medicine'), eng: W && W.polis ? T('ремесло', 'craft') : T('техника', 'engineering'),
              food: T('еда', 'food'), def: W && W.polis ? T('война', 'war') : T('оборона', 'defence'), mor: T('дух', 'spirit'),
              sci: W && W.polis ? T('мудрость', 'wisdom') : T('наука', 'science'), kid: T('дети', 'children'),
              surv: W && W.polis ? T('море и дороги', 'sea and roads') : T('выживание', 'survival'),
              lead: W && W.polis ? T('красноречие', 'eloquence') : T('лидерство', 'leadership'), faith: T('вера', 'faith'), gold: T('богатство', 'wealth') })[a] || a;
  };
  B.plural = function (n, one, few, many) {
    if (EN) { return Math.abs(n) === 1 ? one : many; }
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) { return many; }
    if (b > 1 && b < 5) { return few; }
    if (b === 1) { return one; }
    return many;
  };
  B.years = function (n) { return n + ' ' + B.plural(n, T('год', 'year'), T('года', 'years'), T('лет', 'years')); };
  B.months = function (n) { return n + ' ' + B.plural(n, T('месяц', 'month'), T('месяца', 'months'), T('месяцев', 'months')); };
  /* {мужская|женская} forms in Russian card texts */
  B.g = function (s, female) { return String(s).replace(/\{([^|{}]*)\|([^|{}]*)\}/g, function (m0, a, b) { return female ? b : a; }); };
  B.meterText = function (W, m, v) {
    if (m === 'food' && W.id === 'bunker') { return B.months(Math.round(v)); }
    return String(Math.round(v * 10) / 10);
  };
  B.deltaText = function (W, meters) {
    var out = [], k;
    for (k in meters) {
      if (!meters.hasOwnProperty(k) || !meters[k]) { continue; }
      var v = meters[k];
      out.push(B.meterName(k) + ' ' + (v > 0 ? '+' : '−') + (k === 'food' && W.id === 'bunker' ? B.months(Math.abs(v)) : Math.abs(v)));
    }
    return out.join(', ');
  };

  /* ---------------------------------------------------------- the vote table
     Votes go to the later rounds, so that after round 5 exactly `places` players are left. */
  B.plan = function (inside, places, round) {
    var need = Math.max(0, inside - places), m = B.ROUNDS - round + 1, out = [], i;
    if (m <= 0) { return []; }
    var base = Math.floor(need / m), extra = need % m;
    for (i = 0; i < m; i++) { out.push(base + (i >= m - extra ? 1 : 0)); }
    return out;
  };
  B.table = function (n) { return B.plan(n, Math.floor(n / 2), 1); };

  /* ----------------------------------------------------------------- dealing */
  function allowed(item, opts) { return !(B.tags(item.tags).adult && opts.level !== 'adult'); }
  function drawFrom(W, deck, used, r, opts, filter) {
    var pool = W.deck[deck].filter(function (c) { return !used[deck + ':' + c.id] && allowed(c, opts) && (!filter || filter(c)); });
    if (!pool.length) { pool = W.deck[deck].filter(function (c) { return allowed(c, opts) && (!filter || filter(c)); }); }
    var c = deck === 'soul' ? pickW(pool, function (x) { return x.w || 1; }, r) : pool[Math.floor(r() * pool.length)];
    used[deck + ':' + c.id] = true;
    return c;
  }
  B.makeCard = function (W, cat, used, r, opts, ch) {
    var deck = B.deckOf(cat), c;
    if (cat === 'bio') {
      var f = r() < 0.5, roll = r(), age = roll < 0.12 ? ri(r, 18, 22) : (roll < 0.72 ? ri(r, 23, 45) : (roll < 0.92 ? ri(r, 46, 65) : ri(r, 66, 88)));
      return { d: 'bio', sex: f ? 'f' : 'm', age: age };
    }
    var female = ch && ch.cards && ch.cards.bio && ch.cards.bio.sex === 'f';
    c = drawFrom(W, deck, used, r, opts, function (x) { return !(B.tags(x.tags).flag.fem && !female) && !(B.tags(x.tags).flag.fem && ch && ch.cards.bio && ch.cards.bio.age > 45); });
    var card = { d: deck, id: c.id };
    if (deck === 'prof') {
      var age2 = ch && ch.cards.bio ? ch.cards.bio.age : 40, maxY = Math.max(0, Math.min(40, age2 - 19));
      card.yrs = Math.min(maxY, Math.floor(Math.pow(r(), 1.4) * (maxY + 1)));
      if (age2 >= 30 && card.yrs < 3) { card.yrs = Math.min(maxY, 3 + Math.floor(r() * 6)); }
    }
    if (deck === 'health' && !B.tags(c.tags).flag.nosev) { card.sev = 10 * ri(r, 1, 9); }
    if (deck === 'hobby') { card.lvl = ri(r, 1, 3); }
    return card;
  };
  B.newGame = function (worldId, ids, opts, seed) {
    var W = B.world(worldId), r = B.rng('deal:' + seed), G = {}, i, j;
    G.world = W.id; G.seed = seed; G.opts = opts; G.seats = ids.slice(); G.inside = ids.slice(); G.outList = []; G.left = {};
    G.places = Math.floor(ids.length / 2); G.round = 0; G.used = {}; G.chars = {}; G.fx = []; G.log = []; G.stats = { sp: {} };
    for (i = 0; i < ids.length; i++) {
      var ch = { cards: {}, open: {}, sp: [], sab: [], goal: null, traitor: false };
      for (j = 0; j < W.cats.length; j++) { ch.cards[W.cats[j]] = B.makeCard(W, W.cats[j], G.used, r, opts, ch); }
      G.chars[ids[i]] = ch;
    }
    /* the catastrophe / the city's trouble, the bunker / city cards, threats */
    var catas = W.cata.filter(function (c) { return !(c.flags && /\b18\b/.test(c.flags) && opts.level !== 'adult'); });
    G.cata = catas[Math.floor(r() * catas.length)].id;
    var rooms = B.shuffle(W.rooms.filter(function (x) { return !B.effects(x.eff).adult || opts.level === 'adult'; }), r);
    /* at most one problem card and at most one cryo/sanctuary-like card in a game */
    var pick = [], bad = 0, plus = 0;
    for (i = 0; i < rooms.length && pick.length < B.ROUNDS; i++) {
      var e = B.effects(rooms[i].eff), neg = 0, k;
      for (k in e.meters) { if (e.meters.hasOwnProperty(k) && e.meters[k] < 0) { neg += e.meters[k]; } }
      var isBad = neg < 0 && Object.keys(e.meters).every(function (m) { return e.meters[m] <= 0; });
      if (isBad && bad >= 1) { continue; }
      if (e.place && plus >= 1) { continue; }
      if (isBad) { bad++; }
      if (e.place) { plus++; }
      pick.push(rooms[i].id);
    }
    G.rooms = pick; G.roomsOpen = 0;
    var nT = opts.threats === 'auto' || !opts.threats ? pickW([1, 2, 3, 4], function (x) { return [1, 3, 2, 1][x - 1]; }, r) : Math.max(1, Math.min(4, +opts.threats));
    G.threats = B.shuffle(W.threats, r).slice(0, nT).map(function (t) { return t.id; });
    G.threatsOpen = 0;
    G.status = {};
    for (i = 0; i < W.meters.length; i++) { G.status[W.meters[i]] = W.base[W.meters[i]]; }
    if (W.id === 'bunker') { G.status.food = Math.max(4, Math.round(W.cataBy[G.cata].months * 0.6)); }
    B.applyMeters(G, W, B.effects(W.cataBy[G.cata].start, W.meters).meters);
    /* special cards: two each */
    if (opts.specials !== false) {
      for (i = 0; i < ids.length; i++) {
        var own = {};
        for (j = 0; j < 2; j++) {
          var sp = pickW(W.specials.filter(function (s) { return !own[s.id]; }), function (s) { return s.n; }, r);
          own[sp.id] = true;
          G.chars[ids[i]].sp.push({ id: sp.id, used: false });
        }
      }
    }
    /* the traitor and the secret goals */
    G.traitor = null;
    if (opts.traitor && ids.length >= 5) {
      G.traitor = ids[Math.floor(r() * ids.length)];
      G.chars[G.traitor].traitor = true;
      var sabs = B.shuffle(W.sabotage, r);
      G.chars[G.traitor].sab.push({ id: sabs[0].id, used: false });
    }
    if (opts.goals) {
      var goals = B.shuffle(B.goalsFor(W), r), gi = 0;
      for (i = 0; i < ids.length; i++) {
        if (ids[i] === G.traitor) { continue; }
        var gd = goals[gi++ % goals.length], g = { id: gd.id };
        if (gd.who) {
          var others = ids.filter(function (x) { return x !== ids[i]; });
          g.who = others[Math.floor(r() * others.length)];
        }
        G.chars[ids[i]].goal = g;
      }
    }
    /* Polis: the regime card */
    if (W.polis) {
      G.regime = W.regimes[Math.floor(r() * W.regimes.length)].id;
      G.regimeLog = [G.regime];
      G.tyrant = null; G.conspiracy = {}; G.everTyrant = false;
      if (G.regime === 'tyranny') { B.crown(G, W, r); }
    }
    /* events: one for each of the rounds 2..5 */
    G.events = [];
    if (opts.events !== false) {
      var dl = B.shuffle(W.dilemmas, r), ev = B.shuffle(W.events, r), di = 0, ei = 0;
      for (i = 2; i <= B.ROUNDS; i++) { G.events.push(r() < 0.7 ? { kind: 'dil', id: dl[di++].id } : { kind: 'ev', id: ev[ei++].id }); }
    }
    return G;
  };
  B.applyMeters = function (G, W, meters) {
    var k;
    for (k in meters) {
      if (!meters.hasOwnProperty(k) || G.status[k] === undefined) { continue; }
      G.status[k] = Math.max(0, Math.min(k === 'food' && W.id === 'bunker' ? 99 : 10, G.status[k] + meters[k]));
    }
  };

  /* ------------------------------------------------------------- card texts */
  B.item = function (W, card) { return card && card.id && W.byId[card.d] ? W.byId[card.d][card.id] : null; };
  B.cardTags = function (W, card) { var it = B.item(W, card); return B.tags(it ? it.tags : ''); };
  B.female = function (G, pid) { var c = G.chars[pid]; return !!(c && c.cards.bio && c.cards.bio.sex === 'f'); };
  B.fertile = function (G, pid) {
    var W = B.world(G.world), c = G.chars[pid], b = c.cards.bio, k;
    if (!b || b.age < 18) { return false; }
    if (c.fertok) { return true; }
    if (b.sex === 'f' ? b.age > 45 : b.age > 60) { return false; }
    for (k in c.cards) { if (c.cards.hasOwnProperty(k) && B.cardTags(W, c.cards[k]).flag.infert) { return false; } }
    return true;
  };
  B.cardText = function (G, pid, cat) {
    var W = B.world(G.world), c = G.chars[pid], card = c.cards[cat], fem = B.female(G, pid);
    var o = { kicker: B.catName(W, cat)[0], short: B.catName(W, cat)[1], title: '', text: '', note: '' };
    if (!card) { o.title = '—'; return o; }
    if (card.d === 'bio') {
      o.title = (card.sex === 'f' ? T('Женщина', 'Woman') : T('Мужчина', 'Man')) + ', ' + B.years(card.age);
      o.text = B.fertile(G, pid) ? T('может иметь детей', 'can have children') : (card.sex === 'f' ? T('не может иметь детей', 'cannot have children') : T('не может иметь детей', 'cannot have children'));
      return o;
    }
    if (card.d === 'none') { o.title = T('Ничего', 'Nothing'); o.text = T('пусто', 'empty'); return o; }
    var it = B.item(W, card), tg = B.tags(it.tags);
    o.title = B.g(T(it.ru, it.en), fem);
    var bits = [];
    if (card.d === 'prof') { bits.push(card.yrs ? T('стаж ', '') + B.years(card.yrs) + T('', ' of experience') : T('без опыта', 'no experience yet')); }
    if (card.d === 'health') {
      if (c.cured) { bits.push(T('вылечено', 'cured')); }
      if (card.sev) { bits.push(T('тяжесть ', 'severity ') + card.sev + '%'); }
      if (tg.flag.chronic) { bits.push(T('хроническое', 'chronic')); }
      if (tg.flag.cont) { bits.push(T('заразно', 'contagious')); }
    }
    if (card.d === 'hobby') { bits.push([T('новичок', 'beginner'), T('любитель', 'amateur'), T('мастер', 'expert')][card.lvl - 1]); }
    if (card.d === 'prop') { bits.push(T('богатство ', 'wealth ') + '●●●●'.slice(0, tg.tier) + '○○○○'.slice(0, 4 - tg.tier)); }
    if (card.d === 'soul') { bits.push(T(it.dru, it.den)); }
    o.text = bits.join(' · ');
    var plus = [], minus = [], k;
    for (k in tg.ab) { if (tg.ab.hasOwnProperty(k)) { (tg.ab[k] > 0 ? plus : minus).push(B.abilName(W, k)); } }
    var notes = [];
    if (plus.length) { notes.push(T('Полезно: ', 'Helps with: ') + plus.join(', ')); }
    if (minus.length) { notes.push(T('Мешает: ', 'Hurts: ') + minus.join(', ')); }
    var pk = B.deltaText(W, tg.perk);
    if (pk) { notes.push((W.polis ? T('В стенах: ', 'Inside the walls: ') : (W.office ? T('Если останется: ', 'If kept on: ') : T('В бункере: ', 'In the bunker: '))) + pk); }
    o.note = notes.join('\n');
    return o;
  };
  /* one line for lists: «Хирург · стаж 12 лет» */
  B.cardLine = function (G, pid, cat) { var t = B.cardText(G, pid, cat); return t.title + (t.text ? ' · ' + t.text : ''); };

  /* --------------------------------------------------------------- abilities */
  B.charAbil = function (G, pid) {
    var W = B.world(G.world), c = G.chars[pid], out = {}, k, a;
    for (a = 0; a < ABIL.length; a++) { out[ABIL[a]] = 0; }
    var mult = 1, age = c.cards.bio ? c.cards.bio.age : 40;
    if (age > 70) { mult = 0.75; } else if (age < 21) { mult = 0.9; }
    for (k in c.cards) {
      if (!c.cards.hasOwnProperty(k)) { continue; }
      var card = c.cards[k], tg = B.cardTags(W, card), f = 1;
      if (card.d === 'prof') { f = card.yrs < 2 ? 0.6 : (card.yrs < 10 ? 1 : 1.25); }
      if (card.d === 'hobby') { f = [0.5, 1, 1.5][card.lvl - 1]; }
      for (a in tg.ab) { if (tg.ab.hasOwnProperty(a) && out[a] !== undefined) { out[a] += tg.ab[a] * f * mult; } }
    }
    var h = c.cards.health;
    if (h && h.sev && !c.cured) { for (a in out) { if (out.hasOwnProperty(a) && out[a] > 0) { out[a] *= 1 - h.sev / 250; } } }
    return out;
  };
  B.groupAbil = function (G, ids) {
    var W = B.world(G.world), out = {}, i, a;
    for (a = 0; a < ABIL.length; a++) { out[ABIL[a]] = 0; }
    for (i = 0; i < ids.length; i++) { var ab = B.charAbil(G, ids[i]); for (a in ab) { if (ab.hasOwnProperty(a)) { out[a] += ab[a]; } } }
    for (i = 0; i < G.roomsOpen && i < G.rooms.length; i++) {
      var e = B.effects(W.roomBy[G.rooms[i]].eff).ab;
      for (a in e) { if (e.hasOwnProperty(a)) { out[a] += e[a]; } }
    }
    return out;
  };
  B.hasCard = function (G, pid, id) {
    var c = G.chars[pid], k;
    for (k in c.cards) { if (c.cards.hasOwnProperty(k) && c.cards[k] && c.cards[k].id === id) { return true; } }
    return false;
  };
  B.flagOf = function (G, pid, flag) {
    var W = B.world(G.world), c = G.chars[pid], k;
    for (k in c.cards) { if (c.cards.hasOwnProperty(k) && B.cardTags(W, c.cards[k]).flag[flag]) { return true; } }
    return false;
  };
  B.isDoctor = function (G, pid) { return B.flagOf(G, pid, 'doc'); };
  B.isPhilosopher = function (G, pid) { return B.flagOf(G, pid, 'philo'); };
  B.isSick = function (G, pid) { var h = G.chars[pid].cards.health; return !!(h && h.sev && !G.chars[pid].cured && h.sev >= 30); };

  /* ------------------------------------------------------------------ polis */
  B.CYCLE = ['aristo', 'timo', 'oligo', 'demo', 'tyranny'];
  var LADDER = ['wise', 'honour', 'greedy', 'free', 'tyrant'];
  var DOWN = { wise: 'honour', brave: 'honour', temperate: 'greedy', just: 'greedy', pious: 'free', honour: 'greedy', greedy: 'free',
               free: 'tyrant', tyrant: 'tyrant', envious: 'tyrant', cowardly: 'free', curious: 'free' };
  var UP = { tyrant: 'free', free: 'greedy', greedy: 'honour', honour: 'wise', envious: 'just', cowardly: 'brave', curious: 'wise',
             wise: 'wise', brave: 'brave', temperate: 'temperate', just: 'just', pious: 'pious' };
  B.soulOf = function (G, pid) { var s = G.chars[pid].cards.soul; return s ? s.id : null; };
  B.shiftSoul = function (G, pid, up) {
    var c = G.chars[pid], s = c.cards.soul;
    if (!s) { return null; }
    var to = (up ? UP : DOWN)[s.id] || s.id;
    if (to === s.id) { return null; }
    var from = s.id;
    c.cards.soul = { d: 'soul', id: to };
    return { from: from, to: to };
  };
  B.VIRTUE = { wise: 1, brave: 1, temperate: 1, just: 1 };
  B.VICE = { greedy: 1, free: 1, tyrant: 1, envious: 1 };
  B.decline = function (G) {
    var i = B.CYCLE.indexOf(G.regime);
    if (i < 0 || i >= B.CYCLE.length - 1) { return null; }
    var from = G.regime;
    G.regime = B.CYCLE[i + 1];
    G.regimeLog.push(G.regime);
    return { from: from, to: G.regime };
  };
  B.restore = function (G) {
    var philo = G.inside.filter(function (p) { return B.isPhilosopher(G, p); });
    if (!philo.length || G.regime === 'aristo') { return null; }
    var from = G.regime;
    G.regime = 'aristo'; G.regimeLog.push('aristo');
    G.tyrant = null; G.conspiracy = {};
    return { from: from, to: 'aristo', by: philo[0] };
  };
  /* the strongest power-hungry soul becomes the tyrant; nobody like that -> the lot */
  B.crown = function (G, W, r) {
    var cand = G.inside.filter(function (p) { return B.soulOf(G, p) === 'tyrant'; });
    if (!cand.length) { cand = G.inside.filter(function (p) { return B.soulOf(G, p) === 'honour'; }); }
    if (!cand.length) { cand = G.inside.slice(); }
    cand.sort(function (a, b) { return B.charAbil(G, b).lead - B.charAbil(G, a).lead; });
    var top = cand.filter(function (p) { return B.charAbil(G, p).lead === B.charAbil(G, cand[0]).lead; });
    G.tyrant = top[Math.floor((r || Math.random)() * top.length)];
    G.conspiracy = {};
    G.everTyrant = true;
    return G.tyrant;
  };
  /* the decline check at the end of rounds 2 and 4: more vices than virtues inside -> a 50 % chance */
  B.declineCheck = function (G, r) {
    var v = 0, x = 0, i;
    for (i = 0; i < G.inside.length; i++) { var s = B.soulOf(G, G.inside[i]); if (B.VIRTUE[s]) { v++; } if (B.VICE[s]) { x++; } }
    return x > v && r() < 0.5;
  };
  /* the conspiracy at the end of a round: enough plotters -> the tyrant falls; otherwise the plot may be found */
  B.plot = function (G, r) {
    if (G.regime !== 'tyranny' || !G.tyrant) { return null; }
    var plotters = G.inside.filter(function (p) { return G.conspiracy[p] && p !== G.tyrant; });
    var others = G.inside.filter(function (p) { return p !== G.tyrant; });
    if (!plotters.length) { return null; }
    if (plotters.length >= Math.ceil(others.length / 2)) { return { kind: 'fall', tyrant: G.tyrant, plotters: plotters }; }
    if (r() < 0.12 * plotters.length) { return { kind: 'found', victim: plotters[Math.floor(r() * plotters.length)], plotters: plotters }; }
    return { kind: 'quiet', n: plotters.length };
  };

  /* ------------------------------------------------------------------- votes */
  /* how much a vote weighs: Bunker 1; Polis by the regime and the voter's OPEN soul / property */
  B.weight = function (G, pid) {
    var W = B.world(G.world);
    if (!W.polis) { return 1; }
    var c = G.chars[pid], soul = c.open.soul ? B.soulOf(G, pid) : null, w = 1;
    if (!c || G.inside.indexOf(pid) < 0) { return 1; }
    switch (G.regime) {
      case 'aristo':
        if (soul === 'wise') { w = 2; } else if (soul === 'just' || soul === 'temperate') { w = 1.5; } else if (soul === 'greedy' || soul === 'free' || soul === 'tyrant') { w = 0.5; }
        break;
      case 'timo':
        if (soul === 'brave' || soul === 'honour') { w = 2; } else if (soul === 'cowardly') { w = 0.5; }
        break;
      case 'oligo':
        w = c.open.prop ? Math.max(1, B.cardTags(W, c.cards.prop).tier) : 1;
        if (soul === 'greedy') { w += 1; }
        break;
      case 'tyranny':
        if (pid === G.tyrant) { w = 2; }
        break;
    }
    return w;
  };
  /* V = {cands: [ids], voters: [ids], votes: {voter: id | 'skip'}, mods: {double, shield, immune, gag, bribe: {by: target}},
          skipAllowed} -> {counts: {id: n}, skip, cast, kind: 'out' | 'tie' | 'skip' | 'none', ids, by: {id: [voters]}} */
  B.count = function (G, V) {
    var M = V.mods || {}, counts = {}, by = {}, i, k, skip = 0, cast = 0;
    for (i = 0; i < V.cands.length; i++) { counts[V.cands[i]] = 0; by[V.cands[i]] = []; }
    var votes = {};
    for (k in V.votes) { if (V.votes.hasOwnProperty(k)) { votes[k] = V.votes[k]; } }
    /* a bribed voter's vote goes where the briber's goes */
    for (k in (M.bribe || {})) {
      if (M.bribe.hasOwnProperty(k) && votes[k] !== undefined && votes[M.bribe[k]] !== undefined) { votes[M.bribe[k]] = votes[k]; }
    }
    for (k in votes) {
      if (!votes.hasOwnProperty(k) || (M.gag && M.gag[k])) { continue; }
      var t = votes[k], w = B.weight(G, k) * (M.double && M.double[k] ? 2 : 1);
      if (t === 'skip') { skip += w; cast += w; continue; }
      if (counts[t] === undefined || (M.immune && M.immune[t])) { continue; }
      counts[t] += w; by[t].push(k); cast += w;
    }
    for (k in (M.shield || {})) { if (M.shield.hasOwnProperty(k) && counts[k] > 0) { counts[k] = Math.max(0, counts[k] - M.shield[k] * 1); } }
    var res = { counts: counts, skip: skip, cast: cast, by: by, ids: [] };
    if (V.skipAllowed && skip > cast / 2) { res.kind = 'skip'; return res; }
    var best = 0;
    for (k in counts) { if (counts.hasOwnProperty(k)) { if (counts[k] > best) { best = counts[k]; res.ids = [k]; } else if (counts[k] === best && best > 0) { res.ids.push(k); } } }
    res.kind = best === 0 ? 'none' : (res.ids.length === 1 ? 'out' : 'tie');
    return res;
  };
  /* who decides a tie in this world / regime, and how: 'revote' | 'lot' | 'philo' | 'poorer' | 'weaker' */
  B.tieRule = function (G, revoted) {
    var W = B.world(G.world);
    if (!W.polis) { return revoted ? 'lot' : 'revote'; }
    switch (G.regime) {
      case 'aristo': return G.inside.some(function (p) { return B.isPhilosopher(G, p); }) ? 'philo' : 'lot';
      case 'timo': return revoted ? 'weaker' : 'revote';
      case 'oligo': return 'poorer';
      default: return 'lot';
    }
  };
  /* resolve a tie without people: by lot, by property (the poorer goes), by war skill (the weaker goes) */
  B.breakTie = function (G, ids, rule, r) {
    var W = B.world(G.world), list = ids.slice().sort();
    if (rule === 'poorer') {
      var tier = function (p) { return G.chars[p].open.prop ? B.cardTags(W, G.chars[p].cards.prop).tier : 1; };
      var lo = Math.min.apply(null, list.map(tier));
      list = list.filter(function (p) { return tier(p) === lo; });
    } else if (rule === 'weaker') {
      var def = function (p) { return Math.round(B.charAbil(G, p).def * 10); };
      var lo2 = Math.min.apply(null, list.map(def));
      list = list.filter(function (p) { return def(p) === lo2; });
    }
    return list[Math.floor(r() * list.length)];
  };

  /* --------------------------------------------------------------- expulsion */
  B.expel = function (G, pid) {
    var i = G.inside.indexOf(pid);
    if (i < 0) { return false; }
    G.inside.splice(i, 1);
    G.outList.push(pid);
    var c = G.chars[pid], k;
    for (k in c.cards) { if (c.cards.hasOwnProperty(k)) { c.open[k] = true; } }
    if (G.tyrant === pid) { G.tyrant = null; G.conspiracy = {}; }
    if (G.conspiracy) { delete G.conspiracy[pid]; }
    return true;
  };
  B.readmit = function (G, pid) {
    var i = G.outList.indexOf(pid);
    if (i < 0) { return false; }
    G.outList.splice(i, 1);
    G.inside.push(pid);
    G.inside.sort(function (a, b) { return G.seats.indexOf(a) - G.seats.indexOf(b); });
    return true;
  };

  /* -------------------------------------------------------- special cards
     B.play(G, pid, index, args, r) -> {ok, err, eff, pub: {...} for the TV, priv: text for the phone, vote: mods}.
     args: {target, cat, vote (the open vote, for 'vote' cards), voteTo}. The vote-time mods are written into V.mods. */
  B.canPlay = function (G, pid, sp, phase) {
    var W = B.world(G.world), d = W.specBy[sp.id];
    if (!d || sp.used) { return false; }
    if (G.outList.indexOf(pid) >= 0 || G.left[pid]) { return false; }
    if (d.eff === 'exile' && G.regime !== 'tyranny') { return false; }
    if (d.eff === 'restore' && !G.inside.some(function (p) { return B.isPhilosopher(G, p); })) { return false; }
    if (d.when === 'after') { return phase === 'after'; }
    if (d.when === 'vote') { return phase === 'discuss'; }
    return phase === 'turn' || phase === 'discuss' || phase === 'round';
  };
  B.targetsFor = function (G, pid, d) {
    if (d.tgt === 'anyplayer') { return G.inside.slice(); }
    if (d.tgt === 'player' || d.tgt === 'pcat') { return G.inside.filter(function (p) { return p !== pid; }); }
    return [];
  };
  B.catsFor = function (G, pid, d, target) {
    var W = B.world(G.world), cats = W.cats.slice(), c = target ? G.chars[target] : null;
    if (d.eff === 'peek' || d.eff === 'expose') { return cats.filter(function (k) { return !c.open[k]; }); }
    if (d.eff === 'reroll' || d.eff === 'rerollother') { return cats.filter(function (k) { return k !== 'bio'; }); }
    if (d.eff === 'revealall') { return cats.filter(function (k) { return k !== 'fact2'; }); }
    return cats.filter(function (k) { return k !== 'fact2'; });
  };
  function swapCards(G, a, b, cat) {
    var A = G.chars[a], Bc = G.chars[b], t = A.cards[cat];
    A.cards[cat] = Bc.cards[cat]; Bc.cards[cat] = t;
    var o = A.open[cat]; A.open[cat] = Bc.open[cat]; Bc.open[cat] = o;
    if (cat === 'health') { var cu = A.cured; A.cured = Bc.cured; Bc.cured = cu; }
  }
  B.play = function (G, pid, idx, args, r) {
    var W = B.world(G.world), c = G.chars[pid], sp = c.sp[idx], d = sp ? W.specBy[sp.id] : null, a = args || {}, out = { ok: true, eff: d && d.eff, card: d, by: pid };
    if (!d || sp.used) { return { ok: false, err: 'used' }; }
    var tg = a.target, cat = null;
    if (d.arg && (W.cats.indexOf(d.arg) >= 0 || d.arg === 'fact')) { cat = d.arg; }
    if (!cat && a.cat) { cat = a.cat; }
    function need(x) { return x === undefined || x === null; }
    switch (d.eff) {
      case 'swap':
        if (need(tg) || G.inside.indexOf(tg) < 0 || tg === pid) { return { ok: false, err: 'target' }; }
        if (cat === 'fact') { cat = 'fact1'; }
        if (!cat || W.cats.indexOf(cat) < 0) { return { ok: false, err: 'cat' }; }
        swapCards(G, pid, tg, cat);
        out.target = tg; out.cat = cat;
        break;
      case 'peek':
        if (need(tg) || !cat || G.chars[tg].open[cat]) { return { ok: false, err: 'cat' }; }
        out.target = tg; out.cat = cat; out.priv = B.cardLine(G, tg, cat);
        break;
      case 'expose':
        if (need(tg)) { return { ok: false, err: 'target' }; }
        if (cat === 'fact') { cat = !G.chars[tg].open.fact1 ? 'fact1' : 'fact2'; }
        if (!cat || G.chars[tg].open[cat]) { return { ok: false, err: 'cat' }; }
        G.chars[tg].open[cat] = true;
        out.target = tg; out.cat = cat;
        break;
      case 'double': case 'shield': case 'immune':
        out.mod = d.eff; out.target = pid;
        break;
      case 'immuneother': case 'gag': case 'bribe':
        if (need(tg)) { return { ok: false, err: 'target' }; }
        out.mod = d.eff === 'immuneother' ? 'immune' : d.eff; out.target = tg;
        break;
      case 'openvote': case 'novote': case 'revote': case 'floor': case 'changemind':
        out.mod = d.eff;
        break;
      case 'veto':
        out.mod = 'veto';
        c.cards[W.stuff] = { d: 'none' }; c.open[W.stuff] = true;
        break;
      case 'sacrifice':
        out.mod = 'sacrifice';
        break;
      case 'steal':
        if (need(tg)) { return { ok: false, err: 'target' }; }
        c.cards[W.stuff] = G.chars[tg].cards[W.stuff]; c.open[W.stuff] = !!G.chars[tg].open[W.stuff];
        G.chars[tg].cards[W.stuff] = { d: 'none' }; G.chars[tg].open[W.stuff] = true;
        out.target = tg; out.cat = W.stuff;
        break;
      case 'cure':
        if (need(tg)) { return { ok: false, err: 'target' }; }
        G.chars[tg].cured = true;
        var hh = G.chars[tg].cards.health;
        if (hh && hh.sev) { hh.sev = 0; }
        out.target = tg;
        break;
      case 'reroll': case 'rerollother':
        var who = d.eff === 'reroll' ? pid : tg;
        if (need(who) || !cat || cat === 'bio' || W.cats.indexOf(cat) < 0) { return { ok: false, err: 'cat' }; }
        G.chars[who].cards[cat] = B.makeCard(W, cat, G.used, r, G.opts, G.chars[who]);
        if (cat === 'health') { G.chars[who].cured = false; }
        out.target = who; out.cat = cat;
        break;
      case 'chaos':
        if (!cat || W.cats.indexOf(cat) < 0) { return { ok: false, err: 'cat' }; }
        var ring = G.seats.filter(function (p) { return G.inside.indexOf(p) >= 0; }), saved = ring.map(function (p) { return [G.chars[p].cards[cat], G.chars[p].open[cat]]; });
        for (var i = 0; i < ring.length; i++) { var from = saved[(i - 1 + ring.length) % ring.length]; G.chars[ring[i]].cards[cat] = from[0]; G.chars[ring[i]].open[cat] = from[1]; }
        out.cat = cat;
        break;
      case 'revealall':
        if (!cat || W.cats.indexOf(cat) < 0) { return { ok: false, err: 'cat' }; }
        for (var j = 0; j < G.inside.length; j++) { G.chars[G.inside[j]].open[cat] = true; }
        out.cat = cat;
        break;
      case 'place':
        G.places = Math.max(1, Math.min(G.inside.length + G.outList.length - 1, G.places + parseInt(d.arg, 10)));
        out.places = G.places;
        break;
      case 'younger':
        if (need(tg)) { return { ok: false, err: 'target' }; }
        G.chars[tg].cards.bio.age = Math.max(18, G.chars[tg].cards.bio.age - 15);
        out.target = tg;
        break;
      case 'fertile':
        if (need(tg)) { return { ok: false, err: 'target' }; }
        G.chars[tg].fertok = true; out.target = tg;
        break;
      case 'nextroom':
        if (G.roomsOpen >= G.rooms.length) { return { ok: false, err: 'none' }; }
        out.room = G.rooms[G.roomsOpen];
        break;
      case 'threatpeek':
        out.priv = G.threatsOpen < G.threats.length ? T(W.threatBy[G.threats[G.threatsOpen]].ru, W.threatBy[G.threats[G.threatsOpen]].en) : T('Больше угроз не будет.', 'No more threats are coming.');
        break;
      case 'meter':
        var em = B.effects(d.arg, W.meters).meters;
        B.applyMeters(G, W, em); out.meters = em;
        break;
      case 'newbag':
        c.cards[W.stuff] = B.makeCard(W, W.stuff, G.used, r, G.opts, c); out.cat = W.stuff; out.target = pid;
        break;
      case 'soulup': case 'souldown':
        if (need(tg)) { return { ok: false, err: 'target' }; }
        out.target = tg; out.shift = B.shiftSoul(G, tg, d.eff === 'soulup');
        break;
      case 'decline':
        out.regime = B.decline(G);
        if (out.regime && G.regime === 'tyranny') { out.tyrant = B.crown(G, W, r); }
        break;
      case 'restore':
        out.regime = B.restore(G);
        if (!out.regime) { return { ok: false, err: 'none' }; }
        break;
      case 'exile':
        if (G.regime !== 'tyranny' || need(tg)) { return { ok: false, err: 'target' }; }
        out.target = tg; out.mod = 'exile';
        break;
      default:
        return { ok: false, err: 'unknown' };
    }
    sp.used = true;
    G.stats.sp[pid] = (G.stats.sp[pid] || 0) + 1;
    return out;
  };
  B.sabotage = function (G, pid) {
    var W = B.world(G.world), c = G.chars[pid], s = c && c.sab[0];
    if (!s || s.used) { return null; }
    var d = W.sabBy[s.id], m = B.effects(d.eff, W.meters).meters;
    s.used = true;
    B.applyMeters(G, W, m);
    G.sabotaged = (G.sabotaged || 0) + 1;
    return { id: s.id, meters: m, card: d };
  };

  /* ------------------------------------------------------------ events */
  /* apply a dilemma option / an event: -> {good, text, meters, acts: [{kind, pid, ...}]} */
  B.resolveEffects = function (G, effStr, r) {
    var W = B.world(G.world), e = B.effects(effStr, W.meters), out = { meters: e.meters, acts: [] }, i;
    B.applyMeters(G, W, e.meters);
    if (e.place) { G.places = Math.max(1, Math.min(G.inside.length + G.outList.length - 1, G.places + e.place)); out.acts.push({ kind: 'place', n: e.place, places: G.places }); }
    for (i = 0; i < e.acts.length; i++) {
      var a = e.acts[i], pool, p;
      if (a === 'reveal') {
        pool = [];
        G.inside.forEach(function (q) { W.cats.forEach(function (k) { if (!G.chars[q].open[k]) { pool.push([q, k]); } }); });
        if (pool.length) { p = pool[Math.floor(r() * pool.length)]; G.chars[p[0]].open[p[1]] = true; out.acts.push({ kind: 'reveal', pid: p[0], cat: p[1] }); }
      } else if (a === 'peek') {
        if (G.threatsOpen < G.threats.length) { out.acts.push({ kind: 'peek', threat: G.threats[G.threatsOpen] }); G.threatsOpen++; }
      } else if (a === 'cure') {
        pool = G.inside.filter(function (q) { return B.isSick(G, q); });
        if (pool.length) { p = pool[Math.floor(r() * pool.length)]; G.chars[p].cured = true; G.chars[p].cards.health.sev = 0; out.acts.push({ kind: 'cure', pid: p }); }
      } else if (a === 'sick') {
        pool = G.inside.filter(function (q) { return !B.isSick(G, q); });
        if (pool.length) {
          p = pool[Math.floor(r() * pool.length)];
          var hc = G.chars[p].cards.health;
          if (hc && hc.sev) { hc.sev = Math.min(90, hc.sev + 30); } else { G.chars[p].cards.health = { d: 'health', id: W.polis ? 'fever' : 'flu', sev: 40 }; G.chars[p].cured = false; }
          out.acts.push({ kind: 'sick', pid: p });
        }
      } else if (a === 'bagloss') {
        pool = G.inside.filter(function (q) { return G.chars[q].cards[W.stuff].d !== 'none'; });
        if (pool.length) { p = pool[Math.floor(r() * pool.length)]; G.chars[p].cards[W.stuff] = { d: 'none' }; G.chars[p].open[W.stuff] = true; out.acts.push({ kind: 'bagloss', pid: p }); }
      } else if (a === 'special') {
        pool = G.inside.slice();
        if (pool.length && G.opts.specials !== false) {
          p = pool[Math.floor(r() * pool.length)];
          var own = {}; G.chars[p].sp.forEach(function (s) { own[s.id] = 1; });
          var sp = pickW(W.specials.filter(function (s) { return !own[s.id]; }), function (s) { return s.n; }, r);
          G.chars[p].sp.push({ id: sp.id, used: false });
          out.acts.push({ kind: 'special', pid: p });
        }
      } else if (a === 'soulup' || a === 'souldown') {
        pool = G.inside.slice();
        for (var tries = 0; tries < 6 && pool.length; tries++) {
          p = pool[Math.floor(r() * pool.length)];
          var sh = B.shiftSoul(G, p, a === 'soulup');
          if (sh) { out.acts.push({ kind: a, pid: p, from: sh.from, to: sh.to }); break; }
        }
      } else if (a === 'decline') {
        var dc = B.decline(G);
        if (dc) { out.acts.push({ kind: 'decline', from: dc.from, to: dc.to }); if (G.regime === 'tyranny') { out.acts.push({ kind: 'tyrant', pid: B.crown(G, W, r) }); } }
      } else if (a === 'restore') {
        var rs = B.restore(G);
        if (rs) { out.acts.push({ kind: 'restore', from: rs.from, to: rs.to, pid: rs.by }); }
      } else if (a === 'hemlock') {
        pool = G.inside.slice().sort(function (x, y) { return B.charAbil(G, y).sci - B.charAbil(G, x).sci; });
        if (pool.length > G.places) { p = pool[0]; B.expel(G, p); out.acts.push({ kind: 'hemlock', pid: p }); }
      }
    }
    return out;
  };
  B.dilemmaOption = function (G, dilId, optIdx, r) {
    var W = B.world(G.world), d = W.dilBy[dilId], o = d.opts[optIdx];
    var good = o[2] >= 1 || r() < o[2];
    var res = B.resolveEffects(G, good ? o[3] : o[6], r);
    res.good = good;
    res.text = good ? T(o[4], o[5]) : T(o[7], o[8]);
    res.label = T(o[0], o[1]);
    return res;
  };

  /* ---------------------------------------------------------------- goals */
  var GOALS = [
    ['in', '*', 'Попади внутрь.', 'Get inside yourself.'],
    ['doctor', '*', 'Пусть внутри окажется хотя бы один медик.', 'Make sure at least one medic gets inside.'],
    ['engineer', 'b', 'Пусть внутри окажется хотя бы один технарь.', 'Make sure at least one engineer gets inside.'],
    ['pair', 'bp', 'Пусть внутри будет пара, способная завести детей.', 'Make sure a couple who can have children gets inside.'],
    ['pet', 'b', 'Пусть внутрь попадёт хотя бы одно животное.', 'Make sure at least one animal gets inside.'],
    ['oldestout', 'bp', 'Пусть самый старший персонаж окажется снаружи.', 'Make sure the oldest character ends up outside.'],
    ['youngestin', 'bp', 'Пусть самый молодой персонаж окажется внутри.', 'Make sure the youngest character gets inside.'],
    ['nosick', '*', 'Чтобы внутри не было никого с тяжёлой болезнью (от 60%).', 'Keep anyone seriously ill (60% or more) out.'],
    ['friend', '*', 'Помоги попасть внутрь игроку: {who}.', 'Help this player get inside: {who}.', 1],
    ['rival', '*', 'Добейся, чтобы снаружи оказался игрок: {who}.', 'Make sure this player ends up outside: {who}.', 1],
    ['firstvote', '*', 'Пусть первым изгнанным станет тот, за кого ты голосовал(а).', 'Make sure the first player expelled is someone you voted against.'],
    ['nevervoted', '*', 'Пусть за тебя ни разу не проголосуют.', 'Don\'t get a single vote against you all game.'],
    ['bothcards', '*', 'Сыграй обе свои особые карты.', 'Play both of your special cards.'],
    ['survive', '*', 'Пусть убежище выстоит до конца.', 'Make sure the shelter holds out to the end.'],
    ['balance', 'bp', 'Пусть внутри мужчин и женщин будет поровну (±1).', 'Make sure the men and women inside are evenly matched (±1).'],
    ['weapon', 'b', 'Пусть внутрь попадёт хотя бы одно оружие.', 'Make sure at least one weapon gets inside.'],
    ['cook', '*', 'Пусть внутри будет тот, кто хорошо добывает еду.', 'Make sure someone good at getting food gets inside.'],
    ['fun', 'b', 'Пусть настроение бункера в финале будет не ниже 5.', 'Make sure the bunker\'s morale is 5 or more at the end.'],
    ['philo', 'p', 'Пусть в стенах останется философ.', 'Make sure a philosopher stays inside the walls.'],
    ['rich', 'p', 'Пусть казна в финале будет не ниже 5.', 'Make sure the treasury is 5 or more at the end.'],
    ['gods', 'p', 'Пусть милость богов в финале будет не ниже 5.', 'Make sure the gods\' favour is 5 or more at the end.'],
    ['notyrant', 'p', 'Пусть в конце игры в городе не будет тирана.', 'Make sure there\'s no tyrant in the city at the end.'],
    ['warrior', 'p', 'Пусть в стенах останется хотя бы один воин.', 'Make sure at least one warrior stays inside the walls.'],
    ['techie', 'o', 'Пусть в штате останется хотя бы один айтишник.', 'Make sure at least one IT person keeps their job.'],
    ['seller', 'o', 'Пусть в штате останется сильный продажник.', 'Make sure a strong salesperson keeps their job.'],
    ['coffeegoal', 'o', 'Пусть кофе в финале будет не меньше 5.', 'Make sure coffee is 5 or more at the end.'],
    ['repgoal', 'o', 'Пусть репутация компании в финале будет не меньше 5.', 'Make sure the company\'s reputation is 5 or more at the end.']
  ];
  B.goalsFor = function (W) { return GOALS.filter(function (g) { return g[1] === '*' || g[1].indexOf(W.letter) >= 0; }).map(function (g) { return { id: g[0], ru: g[2], en: g[3], who: !!g[4] }; }); };
  B.goalText = function (G, pid, names) {
    var g = G.chars[pid].goal;
    if (!g) { return ''; }
    var d = GOALS.filter(function (x) { return x[0] === g.id; })[0];
    var s = T(d[2], d[3]);
    if (G.world === 'polis') { s = s.replace('Пусть убежище', 'Пусть город').replace('the shelter', 'the city'); }
    if (G.world === 'office') {
      s = s.replace('Попади внутрь.', 'Сохрани своё место.').replace('Get inside yourself.', 'Keep your own job.').replace('Пусть убежище выстоит до конца.', 'Пусть компания выстоит до конца.')
        .replace('Make sure the shelter holds out to the end.', 'Make sure the company survives to the end.').replace('внутри окажется', 'в штате останется').replace('gets inside', 'keeps their job')
        .replace('Помоги попасть внутрь игроку', 'Помоги сохранить место коллеге').replace('Help this player get inside', 'Help this colleague keep their job')
        .replace('Добейся, чтобы снаружи оказался игрок', 'Добейся, чтобы сократили коллегу').replace('Make sure this player ends up outside', 'Make sure this colleague is let go')
        .replace('Чтобы внутри не было никого', 'Чтобы в штате не было никого').replace('Keep anyone seriously ill (60% or more) out.', 'Make sure nobody seriously ill (60% or more) keeps their job.')
        .replace('Пусть внутри будет тот,', 'Пусть в штате будет тот,').replace('first player expelled', 'first one let go').replace('первым изгнанным', 'первым сокращённым');
    }
    return s.replace('{who}', g.who && names ? names(g.who) : '').replace('голосовал(а)', B.female(G, pid) ? 'голосовала' : 'голосовал');
  };
  B.goalMet = function (G, pid, F) {
    var g = G.chars[pid].goal, W = B.world(G.world), ins = G.inside, i;
    if (!g) { return null; }
    function any(fn) { for (var j = 0; j < ins.length; j++) { if (fn(ins[j])) { return true; } } return false; }
    var all = G.seats.filter(function (p) { return !G.left[p]; });
    switch (g.id) {
      case 'in': return ins.indexOf(pid) >= 0;
      case 'doctor': return any(function (p) { return B.isDoctor(G, p); });
      case 'engineer': return any(function (p) { return B.flagOf(G, p, 'tech'); });
      case 'pair': return F.pair;
      case 'pet': return any(function (p) { return B.flagOf(G, p, 'pet'); });
      case 'oldestout':
        var old = all.slice().sort(function (a, b) { return G.chars[b].cards.bio.age - G.chars[a].cards.bio.age; })[0];
        return ins.indexOf(old) < 0;
      case 'youngestin':
        var yng = all.slice().sort(function (a, b) { return G.chars[a].cards.bio.age - G.chars[b].cards.bio.age; })[0];
        return ins.indexOf(yng) >= 0;
      case 'nosick': return !any(function (p) { var h = G.chars[p].cards.health; return h && h.sev >= 60 && !G.chars[p].cured; });
      case 'friend': return ins.indexOf(g.who) >= 0;
      case 'rival': return ins.indexOf(g.who) < 0;
      case 'firstvote': return !!(G.firstOut && G.firstOut.voters && G.firstOut.voters.indexOf(pid) >= 0);
      case 'nevervoted': return !(G.gotVotes && G.gotVotes[pid]);
      case 'bothcards': return G.chars[pid].sp.filter(function (s) { return s.used; }).length >= 2;
      case 'survive': return F.alive;
      case 'balance':
        var m = 0, f = 0;
        for (i = 0; i < ins.length; i++) { if (B.female(G, ins[i])) { f++; } else { m++; } }
        return Math.abs(m - f) <= 1;
      case 'weapon': return any(function (p) { var b = G.chars[p].cards.bag; return b && (b.id === 'shotgun' || b.id === 'bow' || b.id === 'katana' || b.id === 'axe' || b.id === 'knife'); });
      case 'cook': return any(function (p) { return B.charAbil(G, p).food >= 2; });
      case 'fun': return F.status.mor >= 5;
      case 'philo': return any(function (p) { return B.isPhilosopher(G, p); });
      case 'rich': return F.status.gold >= 5;
      case 'gods': return F.status.faith >= 5;
      case 'notyrant': return !(G.regime === 'tyranny' && G.tyrant && ins.indexOf(G.tyrant) >= 0);
      case 'warrior': return any(function (p) { return B.charAbil(G, p).def >= 2; });
      case 'techie': return any(function (p) { return B.flagOf(G, p, 'tech'); });
      case 'seller': return any(function (p) { return B.charAbil(G, p).surv >= 2; });
      case 'coffeegoal': return F.status.coffee >= 5;
      case 'repgoal': return F.status.rep >= 5;
    }
    return null;
  };

  /* ------------------------------------------------------------------ finale
     court: {threatId: {survivorId: {up, down}}} (null: no court); bets: {pid: {survive, useful}}; outsideChoice:
     'storm' | 'camp' | null; speech: {pid: votes} -> everything the finale shows, deterministic for a seed. */
  B.MILITARY = { barbarians: 1, fleet: 1, siege: 1, spartans: 1, pirates: 1, raiders: 1 };
  B.finale = function (G, court, extra) {
    var W = B.world(G.world), r = B.rng('finale:' + G.seed), X = extra || {}, F = {}, i, k;
    var ins = G.inside.slice(), cata = W.cataBy[G.cata];
    F.inside = ins;
    F.status0 = JSON.parse(JSON.stringify(G.status));
    F.status = JSON.parse(JSON.stringify(G.status));
    var S = F.status;
    function apply(m) { for (var key in m) { if (m.hasOwnProperty(key) && S[key] !== undefined) { S[key] = Math.max(0, Math.min(key === 'food' && W.id === 'bunker' ? 99 : 10, S[key] + m[key])); } } }
    /* 1. perks of everyone inside */
    F.perks = [];
    for (i = 0; i < ins.length; i++) {
      var c = G.chars[ins[i]];
      for (k in c.cards) {
        if (!c.cards.hasOwnProperty(k)) { continue; }
        var tg = B.cardTags(W, c.cards[k]);
        if (Object.keys(tg.perk).some(function (m) { return tg.perk[m]; })) { apply(tg.perk); F.perks.push({ pid: ins[i], cat: k, meters: tg.perk }); }
      }
    }
    /* 2. crowding */
    F.crowd = Math.max(0, ins.length - G.places);
    if (F.crowd) { apply(W.polis ? { harm: -F.crowd, grain: -F.crowd } : (W.office ? { mor: -F.crowd, budget: -F.crowd } : { mor: -F.crowd, air: -F.crowd })); }
    /* 3. threats */
    var grp = B.groupAbil(G, ins);
    F.group = grp;
    F.threats = [];
    var contrib = {};
    for (i = 0; i < ins.length; i++) { contrib[ins[i]] = 0; }
    for (var t = 0; t < G.threats.length; t++) {
      var th = W.threatBy[G.threats[t]], w = B.tags(th.w).ab, counters = (th.counters || '').split(/\s+/).filter(Boolean);
      var have = 0, per = {}, a, wsum = 0;
      for (a in w) { if (w.hasOwnProperty(a)) { wsum += w[a]; } }
      for (a in w) { if (w.hasOwnProperty(a)) { have += w[a] * (grp[a] || 0) / wsum; } }
      for (i = 0; i < ins.length; i++) {
        var pa = B.charAbil(G, ins[i]), mine = 0;
        for (a in w) { if (w.hasOwnProperty(a)) { mine += w[a] * Math.max(0, pa[a]) / wsum; } }
        for (var q = 0; q < counters.length; q++) { if (B.hasCard(G, ins[i], counters[q])) { mine += 2; have += 2; } }
        var ph = G.chars[ins[i]].cards.phobia;
        if (ph && B.cardTags(W, ph).trig && B.cardTags(W, ph).trig === th.trig) { have -= 1; mine -= 1; }
        per[ins[i]] = mine;
      }
      for (q = 0; q < counters.length; q++) { if (G.rooms.slice(0, G.roomsOpen).indexOf(counters[q]) >= 0) { have += 2; } }
      var need = th.need * (0.6 + 0.1 * Math.max(2, ins.length)), rule = Math.max(0, Math.min(1, have / need));
      var cv = court && court[th.id], up = 0, down = 0;
      if (cv) { for (k in cv) { if (cv.hasOwnProperty(k) && ins.indexOf(k) >= 0) { up += cv[k].up || 0; down += cv[k].down || 0; } } }
      var ct = up + down ? up / (up + down) : null;
      var luck = Math.round((r() - 0.5) * 12) / 100;
      var fin = Math.max(0, Math.min(1, (ct === null ? rule : 0.65 * rule + 0.35 * ct) + luck));
      var ok = fin >= 0.5, who = null, best = 0.5, host;
      if (X.override && X.override[t] !== undefined && X.override[t] !== null) { ok = !!X.override[t]; host = true; }
      for (k in per) { if (per.hasOwnProperty(k)) { var sc = per[k] + (cv && cv[k] ? ((cv[k].up || 0) - (cv[k].down || 0)) * 0.3 : 0); if (sc > best) { best = sc; who = k; } } }
      if (who) { contrib[who] += 2; }
      for (k in per) { if (per.hasOwnProperty(k)) { contrib[k] += Math.max(0, per[k]) / 4; } }
      if (!ok) { apply(B.effects(th.fail, W.meters).meters); }
      F.threats.push({ id: th.id, have: Math.round(have * 10) / 10, need: Math.round(need * 10) / 10, rule: rule, court: ct, up: up, down: down, luck: luck,
                       final: fin, ok: ok, who: ok ? who : null, host: host, trig: ins.filter(function (p) { var pp = G.chars[p].cards.phobia; return pp && B.cardTags(W, pp).trig === th.trig; }) });
    }
    F.contrib = contrib;
    /* 4. supplies, meters, sickness, rebuilding */
    var hp = 100, notes = [];
    F.lost = F.threats.filter(function (x) { return !x.ok; }).length;
    hp -= 30 * F.lost;
    var supply = S[W.supply], needSup = W.id === 'bunker' ? cata.months : 5, crowdF = ins.length > G.places && G.places > 0 ? G.places / ins.length : 1;
    F.supply = { have: supply, need: needSup, ratio: Math.min(1.5, (supply * crowdF) / needSup) };
    if (F.supply.ratio < 1) { hp -= Math.round(45 * (1 - F.supply.ratio)); notes.push('hunger'); }
    F.critical = [];
    for (k in S) {
      if (!S.hasOwnProperty(k) || k === W.supply) { continue; }
      if (S[k] <= 1) { hp -= 15; F.critical.push(k); } else if (S[k] <= 3) { hp -= 5; }
    }
    var sick = 0;
    for (i = 0; i < ins.length; i++) { var hh = G.chars[ins[i]].cards.health; if (hh && hh.sev && !G.chars[ins[i]].cured) { sick += hh.sev / 100 * (B.cardTags(W, hh).flag.chronic ? 1.5 : 1) * (B.cardTags(W, hh).flag.cont ? 1.5 : 1); } }
    var medv = W.id === 'bunker' ? S.med : S.health;
    F.sick = Math.round(sick * 10) / 10;
    if (sick > medv / 2 + grp.med / 3) { hp -= 10; notes.push('sick'); }
    var needs = B.tags(cata.needs).ab, nk = 0, nsum = 0;
    for (k in needs) { if (needs.hasOwnProperty(k)) { nk++; nsum += Math.min(1, (grp[k] || 0) / (needs[k] * 2)); } }
    F.rebuild = nk ? nsum / nk : 0.5;
    hp += Math.round(20 * (F.rebuild - 0.5));
    if (!ins.length) { hp = 0; }
    F.hp = Math.max(0, Math.min(100, hp));
    F.alive = F.hp >= 25;
    F.level = F.hp >= 60 ? 'thrive' : (F.alive ? 'barely' : 'fall');
    F.notes = notes;
    /* 5. the pair (Возрождение) */
    var mF = ins.filter(function (p) { return B.fertile(G, p) && !B.female(G, p); }), fF = ins.filter(function (p) { return B.fertile(G, p) && B.female(G, p); });
    F.pair = mF.length > 0 && fF.length > 0;
    F.pairIds = F.pair ? [mF[0], fF[0]] : [];
    /* 6. the outside group */
    var outs = G.outList.filter(function (p) { return !G.left[p]; });
    F.outside = null;
    if (G.opts.outside && outs.length) {
      var og = B.groupAbil(G, []), oi;
      for (oi = 0; oi < outs.length; oi++) { var oa = B.charAbil(G, outs[oi]); for (k in oa) { if (oa.hasOwnProperty(k)) { og[k] = (og[k] || 0) + oa[k]; } } }
      var choice = X.outsideChoice || 'camp';
      var force = og.def + og.surv * 0.5 + outs.length * 1.5, wall = (W.polis ? S.walls : (W.office ? S.rep : S.def)) * 1.2 + grp.def * 0.7;
      var camp = 0, cn = 0;
      for (k in needs) { if (needs.hasOwnProperty(k)) { cn++; camp += Math.min(1, (og[k] || 0) / (needs[k] * 1.5)); } }
      camp = cn ? camp / cn : 0;
      camp = camp * 0.7 + Math.min(1, (og.surv + og.food) / (outs.length * 2 + 2)) * 0.3;
      var o = { ids: outs, choice: choice, force: Math.round(force * 10) / 10, wall: Math.round(wall * 10) / 10, camp: Math.round(camp * 100) / 100 };
      if (choice === 'storm') {
        o.win = force > wall;
        if (o.win) { F.hp = Math.max(0, F.hp - 30); F.alive = F.hp >= 25; F.level = F.hp >= 60 ? 'thrive' : (F.alive ? 'barely' : 'fall'); }
      } else { o.win = camp >= 0.5; }
      F.outside = o;
    }
    /* 7. who wins */
    var mode = G.opts.mode || 'story';
    F.mode = mode;
    var insideWin = mode === 'rescue' ? ins.length > 0 : (mode === 'rebirth' ? F.alive && F.pair : F.alive);
    if (W.polis) {
      F.regime = G.regime;
      F.regimeGoal = B.regimeGoal(G, F);
      if (G.regime === 'tyranny' && G.tyrant && ins.indexOf(G.tyrant) >= 0) { F.tyrantRules = true; }
    }
    F.win = {};
    for (i = 0; i < G.seats.length; i++) {
      var p = G.seats[i];
      if (G.left[p]) { F.win[p] = false; continue; }
      if (p === G.traitor) { F.win[p] = !F.alive; continue; }
      if (ins.indexOf(p) >= 0) { F.win[p] = F.tyrantRules ? (p === G.tyrant ? insideWin : false) : insideWin; }
      else { F.win[p] = !!(F.outside && F.outside.win); }
    }
    /* 8. goals, bets, badges */
    F.goals = {};
    for (i = 0; i < G.seats.length; i++) { if (G.chars[G.seats[i]].goal) { F.goals[G.seats[i]] = B.goalMet(G, G.seats[i], F); } }
    var useful = null, ub = -1;
    for (k in contrib) { if (contrib.hasOwnProperty(k) && contrib[k] > ub) { ub = contrib[k]; useful = k; } }
    F.useful = useful;
    F.bets = {};
    var bets = X.bets || {};
    for (k in bets) {
      if (!bets.hasOwnProperty(k)) { continue; }
      var sc2 = 0;
      if (bets[k].survive && ins.indexOf(bets[k].survive) >= 0) { sc2++; }
      if (bets[k].useful && bets[k].useful === useful) { sc2++; }
      F.bets[k] = sc2;
    }
    var badges = [];
    if (useful) { badges.push({ id: 'useful', pid: useful }); }
    var sv = X.speech || {}, sp = null, sb = 0;
    for (k in sv) { if (sv.hasOwnProperty(k) && sv[k] > sb) { sb = sv[k]; sp = k; } }
    if (sp) { badges.push({ id: 'speech', pid: sp, n: sb }); }
    var sch = null, schn = 0;
    for (k in G.stats.sp) { if (G.stats.sp.hasOwnProperty(k) && G.stats.sp[k] > schn) { schn = G.stats.sp[k]; sch = k; } }
    if (sch && schn >= 2) { badges.push({ id: 'schemer', pid: sch, n: schn }); }
    var pr = null, prn = 0;
    for (k in F.bets) { if (F.bets.hasOwnProperty(k) && F.bets[k] > prn) { prn = F.bets[k]; pr = k; } }
    if (pr) { badges.push({ id: 'prophet', pid: pr, n: prn }); }
    var tough = null, tn = 0;
    for (i = 0; i < ins.length; i++) { var h2 = G.chars[ins[i]].cards.health; if (h2 && h2.sev > tn && !G.chars[ins[i]].cured) { tn = h2.sev; tough = ins[i]; } }
    if (tough && tn >= 50) { badges.push({ id: 'tough', pid: tough }); }
    /* spectators: the audience favourite (most «favourite of the round» picks) and the best forecast among them */
    var fv = {}, rr, sp2;
    for (rr in (X.sfav || {})) { if (X.sfav.hasOwnProperty(rr)) { for (sp2 in X.sfav[rr]) { if (X.sfav[rr].hasOwnProperty(sp2)) { fv[X.sfav[rr][sp2]] = (fv[X.sfav[rr][sp2]] || 0) + 1; } } } }
    var fav = null, fn = 0;
    for (k in fv) { if (fv.hasOwnProperty(k) && fv[k] > fn) { fn = fv[k]; fav = k; } }
    if (fav) { badges.push({ id: 'fav', pid: fav, n: fn }); }
    F.sbets = {};
    var spr = null, sprn = 0;
    for (k in (X.sbets || {})) {
      if (!X.sbets.hasOwnProperty(k)) { continue; }
      var sb3 = X.sbets[k], sc3 = (sb3.survive && ins.indexOf(sb3.survive) >= 0 ? 1 : 0) + (sb3.useful && sb3.useful === useful ? 1 : 0);
      F.sbets[k] = sc3;
      if (sc3 > sprn) { sprn = sc3; spr = k; }
    }
    if (spr) { badges.push({ id: 'sprophet', pid: spr, n: sprn }); }
    F.badges = badges;
    F.chapters = B.epilogue(G, F);
    return F;
  };
  B.regimeGoal = function (G, F) {
    var S = F.status, ins = F.inside;
    switch (G.regime) {
      case 'aristo': return S.harm >= 6 && ins.some(function (p) { return B.isPhilosopher(G, p); });
      case 'timo': return S.walls >= 6 && !F.threats.some(function (t) { return B.MILITARY[t.id] && !t.ok; });
      case 'oligo': return S.gold >= 6;
      case 'demo': return S.harm >= 5 && !G.everTyrant;
      case 'tyranny': return !!(G.tyrant && ins.indexOf(G.tyrant) >= 0);
    }
    return false;
  };

  /* --------------------------------------------------------------- epilogue
     -> [{when, lines: [text]}]: Bunker after 3, 6, 9, 12 months (and the day the door opens), Polis after 1, 5, 10 years
     and a generation. Built from the finale's facts only, so it is the same for the same game. */
  B.epilogue = function (G, F, names) {
    var W = B.world(G.world), r = B.rng('epilogue:' + G.seed), cata = W.cataBy[G.cata];
    var nm = names || B.names || function (p) { return p; };
    var ins = F.inside, ch = [], i;
    function who(p) { return nm(p) + ' (' + B.cardText(G, p, 'prof').title.toLowerCase() + ')'; }
    function pick(list) { return list[Math.floor(r() * list.length)]; }
    function X(b, p, o) { return W.polis ? p : (W.office ? o : b); }
    var steps = W.polis ? [[1, T('Через год', 'After one year')], [5, T('Через пять лет', 'After five years')], [10, T('Через десять лет', 'After ten years')], [30, T('Через поколение', 'A generation later')]]
                        : [[3, T('Через 3 месяца', 'After 3 months')], [6, T('Через 6 месяцев', 'After 6 months')], [9, T('Через 9 месяцев', 'After 9 months')], [12, T('Через год', 'After a year')]];
    var lines = [[], [], [], []];
    if (!ins.length) {
      return [{ when: steps[0][1], lines: [X(T('В бункере не осталось никого. Гермодверь закрыта, свет горит для пустых комнат.', 'Nobody is left in the bunker. The blast door is shut, and the lights burn for empty rooms.'),
                                             T('В стенах не осталось никого. Город пустеет, ветер гоняет пыль по агоре.', 'Nobody is left inside the walls. The city empties, and the wind blows dust across the agora.'),
                                             T('В офисе не осталось никого. Кофемашина мигает в пустом опенспейсе.', 'Nobody is left in the office. The coffee machine blinks in an empty open-plan floor.'))] }];
    }
    /* chapter 1: settling in, the perks */
    var perkBy = {};
    for (i = 0; i < F.perks.length; i++) { var pk = F.perks[i]; (perkBy[pk.pid] = perkBy[pk.pid] || []).push(pk); }
    var pkIds = Object.keys(perkBy).slice(0, 4);
    for (i = 0; i < pkIds.length; i++) {
      var m = {}, list = perkBy[pkIds[i]], j, key;
      for (j = 0; j < list.length; j++) { for (key in list[j].meters) { if (list[j].meters.hasOwnProperty(key)) { m[key] = (m[key] || 0) + list[j].meters[key]; } } }
      var gm = {}, bm = {};
      for (key in m) { if (m.hasOwnProperty(key) && m[key]) { (m[key] > 0 ? gm : bm)[key] = m[key]; } }
      var gt = B.deltaText(W, gm), bt = B.deltaText(W, bm);
      if (!gt && !bt) { continue; }
      lines[0].push(who(pkIds[i]) + (gt ? T(' берётся за дело: ', ' gets to work: ') + gt + (bt ? T('; но ', '; but ') + bt : '') : T(' — минус для всех: ', ' — a cost to everyone: ') + bt) + '.');
    }
    if (F.crowd) {
      var cw = F.crowd + ' ' + B.plural(F.crowd, 'человека', 'человека', 'человек');
      lines[0].push(X(T('В бункере на ' + cw + ' больше, чем мест. Спят по очереди.', 'The bunker holds ' + F.crowd + ' more people than it has places. They sleep in shifts.'),
                      T('В городе на ' + cw + ' больше, чем он может прокормить. Тесно и шумно.', 'The city holds ' + F.crowd + ' more than it can feed. Crowded and noisy.'),
                      T('В штате на ' + cw + ' больше, чем ставок. Сидят по двое за столом.', 'The company has ' + F.crowd + ' more people than jobs. They share desks.')));
    }
    if (!lines[0].length && W.office) { lines[0].push(T('Письма о сокращении отправлены. Оставшиеся делят столы, задачи и кофемашину.', 'The layoff letters have gone out. Those left share out the desks, the tasks and the coffee machine.')); }
    if (!lines[0].length) { lines[0].push(W.polis ? T('Ворота закрываются. Граждане делят дома, поля и обязанности.', 'The gates close. The citizens share out the houses, the fields and the duties.')
                                                 : T('Гермодверь закрывается. Первые недели уходят на то, чтобы распределить койки и дежурства.', 'The blast door closes. The first weeks go on sharing out bunks and watches.')); }
    /* threats spread over chapters 1..4 */
    for (i = 0; i < F.threats.length; i++) {
      var th = F.threats[i], td = W.threatBy[th.id], at = Math.min(3, i + (F.threats.length < 3 ? 1 : 0));
      var line = th.ok ? T(td.okru, td.oken).replace('{who}', th.who ? who(th.who) : T('кто-то из жителей', 'one of the residents')) : T(td.failru, td.failen);
      lines[at].push(line);
      if (th.trig.length) { lines[at].push(nm(th.trig[0]) + T(' не может справиться со своим страхом — от этого только хуже.', ' can\'t cope with their fear, and that only makes things worse.')); }
    }
    /* supplies */
    if (W.office) {
      lines[2].push(F.supply.ratio < 1 ? T('Бюджет на исходе: премий не будет, кофе по талонам.', 'The budget is running dry: no bonuses, coffee on ration cards.')
                                        : T('Бюджета хватает — даже на новогодний корпоратив.', 'There\'s enough budget — even for the New Year party.'));
    } else if (F.supply.ratio < 1) {
      lines[2].push(W.polis ? T('Зерна не хватает: хлеб пекут пополам с желудями, на агоре ссорятся из-за каждой меры.', 'Grain runs short: bread is baked half with acorns, and the agora quarrels over every measure.')
                            : T('Еда на исходе: пайки урезаны вдвое, все думают только о следующем обеде.', 'Food is running out: rations are halved and everyone thinks only of the next meal.'));
    } else {
      lines[2].push(W.polis ? T('Амбары полны: город не знает голода.', 'The granaries are full: the city knows no hunger.') : T('Еды хватает: на складе даже остаётся запас на чёрный день.', 'There is enough food: the store even has something put by for a rainy day.'));
    }
    if (F.notes.indexOf('sick') >= 0) {
      var sickP = ins.filter(function (p) { return B.isSick(G, p); });
      if (sickP.length) { lines[1].push(nm(sickP[0]) + T(' тяжело болеет, а лекарств мало.', ' is badly ill, and there is little medicine.')); }
    }
    for (i = 0; i < F.critical.length; i++) {
      lines[2].push(B.meterName(F.critical[i]) + T(': почти ноль. ', ': almost zero. ') + T('Это чувствуют все.', 'Everyone feels it.'));
    }
    /* character colour */
    var traitLines = [];
    for (i = 0; i < ins.length; i++) {
      var tr = G.chars[ins[i]].cards.trait;
      if (tr && tr.id === 'funny') { traitLines.push(nm(ins[i]) + T(' смешит всех даже в самые тёмные дни.', ' makes everyone laugh even on the darkest days.')); }
      if (tr && tr.id === 'hothead') { traitLines.push(nm(ins[i]) + T(' срывается на всех — пришлось дежурить по двое.', ' snaps at everyone — watches now go in pairs.')); }
      var hb = G.chars[ins[i]].cards.habit;
      if (hb && hb.id === 'cookies') { traitLines.push(nm(ins[i]) + T(' приносит печенье по пятницам — только на этом отдел и держится.', ' brings biscuits on Fridays — it\'s the only thing holding the team together.')); }
      if (hb && hb.id === 'fish') { traitLines.push(nm(ins[i]) + T(' греет рыбу в микроволновке. Отдел страдает молча.', ' heats fish in the microwave. The team suffers in silence.')); }
      if (hb && hb.id === 'meetings') { traitLines.push(nm(ins[i]) + T(' назначает по пять встреч в день. Работать некогда.', ' books five meetings a day. Nobody has time to work.')); }
      if (tr && tr.id === 'leader') { traitLines.push(nm(ins[i]) + T(' незаметно становится тем, к кому идут с любым вопросом.', ' quietly becomes the one everyone turns to.')); }
      var so = G.chars[ins[i]].cards.soul;
      if (so && so.id === 'tyrant' && G.regime !== 'tyranny') { traitLines.push(nm(ins[i]) + T(' всё чаще говорит, что город нуждается в твёрдой руке.', ' says more and more often that the city needs a firm hand.')); }
      if (so && so.id === 'wise') { traitLines.push(nm(ins[i]) + T(' учит юношей задавать вопросы.', ' teaches the young to ask questions.')); }
    }
    if (traitLines.length) { lines[1].push(pick(traitLines)); }
    /* the pair, children */
    if (F.pair) {
      lines[3].push(W.polis ? T('В городе играют свадьбу: ' + nm(F.pairIds[0]) + ' и ' + nm(F.pairIds[1]) + '. Род продолжится.', 'The city celebrates a wedding: ' + nm(F.pairIds[0]) + ' and ' + nm(F.pairIds[1]) + '. The line will go on.')
                            : T('У ' + nm(F.pairIds[0]) + ' и ' + nm(F.pairIds[1]) + ' рождается ребёнок — первый за всё время.', nm(F.pairIds[0]) + ' and ' + nm(F.pairIds[1]) + ' have a baby — the first one in all this time.'));
    } else if (G.opts.mode === 'rebirth') {
      lines[3].push(T('Детей в этом убежище не будет: среди выживших нет пары, способной их завести.', 'There will be no children here: no couple among the survivors can have them.'));
    }
    /* Polis: the regime */
    if (W.polis) {
      var rg = W.regBy[G.regime];
      lines[3].push(T('Городом правит ', 'The city is ruled by ') + T(rg.ru, rg.en).toLowerCase() + '. ' +
        (F.regimeGoal ? T('Это золотой век полиса.', 'It is the polis\'s golden age.') : T('Но до золотого века далеко.', 'But a golden age is far away.')));
      if (F.tyrantRules) { lines[3].push(nm(G.tyrant) + T(' правит единолично. Остальные — подданные.', ' rules alone. Everyone else is a subject.')); }
    }
    /* the outside group */
    if (F.outside) {
      var oi = F.outside, onames = oi.ids.map(nm).join(', ');
      var oline = W.office ? (oi.choice === 'storm'
        ? (oi.win ? T('Уволенные (' + onames + ') устраивают громкий скандал в соцсетях — и компания зовёт их обратно.', 'The laid-off (' + onames + ') make a loud scene on social media — and the company asks them back.')
                  : T('Уволенные (' + onames + ') пытаются устроить скандал, но его никто не замечает.', 'The laid-off (' + onames + ') try to make a scene, but nobody notices.'))
        : (oi.win ? T('Уволенные (' + onames + ') открывают свой стартап — и он взлетает.', 'The laid-off (' + onames + ') start their own company — and it takes off.')
                  : T('Уволенные (' + onames + ') открывают свой стартап, но через полгода он закрывается.', 'The laid-off (' + onames + ') start their own company, but it folds within six months.'))) : oi.choice === 'storm'
        ? (oi.win ? T('Изгнанные (' + onames + ') штурмуют ворота — и прорываются внутрь. Теперь всё по-другому.', 'The exiles (' + onames + ') storm the gates — and break through. Now everything is different.')
                  : T('Изгнанные (' + onames + ') идут на штурм, но ворота выдерживают. Больше их не видели.', 'The exiles (' + onames + ') attack, but the gates hold. Nobody sees them again.'))
        : (oi.win ? T('Изгнанные (' + onames + ') строят свой лагерь — и выживают сами.', 'The exiles (' + onames + ') build their own camp — and survive on their own.')
                  : T('Изгнанные (' + onames + ') пытаются выжить сами, но мир снаружи сильнее.', 'The exiles (' + onames + ') try to survive on their own, but the world outside is stronger.'));
      lines[1].push(oline);
    }
    /* the traitor */
    if (G.traitor && G.sabotaged) {
      lines[2].push(T('Кто-то тайно вредит: то вода утекает, то запасы портятся. Виноватого найдут только в конце.', 'Someone is quietly doing damage: water leaks, supplies spoil. The culprit is found only at the end.'));
    }
    var out = [];
    for (i = 0; i < 4; i++) { if (lines[i].length) { out.push({ when: steps[i][1], lines: lines[i] }); } }
    var endLine = W.office ? (F.level === 'thrive' ? T('Через год компания растёт, и кое-кого из сокращённых зовут обратно.', 'A year later the company is growing, and some of those let go are invited back.')
      : (F.level === 'barely' ? T('Компания держится на кофе и честном слове. Но держится.', 'The company runs on coffee and goodwill. But it runs.') : T('Через год на двери офиса табличка «Сдаётся в аренду».', 'A year later the office door says “To let”.'))) : F.level === 'thrive'
      ? (W.polis ? T('Полис процветает. О нём сложат песни.', 'The polis flourishes. Songs will be sung about it.') : T('Через ' + B.months(cata.months) + ' дверь открывается. Выжившие выходят — и начинают заново.', 'After ' + B.months(cata.months) + ' the door opens. The survivors step out — and begin again.'))
      : (F.level === 'barely'
        ? (W.polis ? T('Город выстоял — израненный, но живой.', 'The city stood — wounded, but alive.') : T('Через ' + B.months(cata.months) + ' дверь со скрипом открывается. Выжили — едва-едва.', 'After ' + B.months(cata.months) + ' the door creaks open. They survived — just barely.'))
        : (W.polis ? T('Город пал. От него остались колонны и легенды.', 'The city fell. Only columns and legends remain.') : T('Бункер не выдержал. Однажды свет в нём погас навсегда.', 'The bunker didn\'t hold out. One day its lights went out for good.')));
    out.push({ when: W.polis ? T('Итог', 'In the end') : T('Итог', 'In the end'), lines: [endLine], end: true });
    return out;
  };

  if (NODE) { module.exports = B; }
  return B;
})();
