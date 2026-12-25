/* «Шпион» — shared state and the pure game logic (no DOM): data, settings, season, round set-up, voting, scoring.
   Everything that decides who wins and how many points is here so that tests/test_engine.js can check it in Node. */
var Spy = (function () {
  'use strict';
  var S = {};
  S.GAME = 'spy';
  S.PACK = 'spy_locations';
  S.MIN_PLAYERS = 3;
  S.MAX_PLAYERS = 12;

  /* ------------------------------------------------------------------ data */
  S.data = null;          /* {version, kinds, sets, locations} — bundled, or the hub pack */
  S.source = 'bundled';
  /* the content of the current language: the pack's "en" part in English (null if it has none) */
  S.forLang = function (d) {
    if (TV.lang !== 'en') { return d; }
    return d && d.en && d.en.locations ? { version: d.version, kinds: d.en.kinds, sets: d.en.sets, locations: d.en.locations } : null;
  };
  /* "1st", "2nd" … in English, "1-е" in Russian */
  S.ord = function (n) {
    if (TV.lang !== 'en') { return n + '-е'; }
    var a = n % 100, b = n % 10;
    return n + (a > 10 && a < 14 ? 'th' : (b === 1 ? 'st' : (b === 2 ? 'nd' : (b === 3 ? 'rd' : 'th'))));
  };
  S.setData = function (d, source) {
    S.data = d;
    S.source = source || 'bundled';
    S.byId = {};
    S.kindName = {};
    var i;
    for (i = 0; i < d.locations.length; i++) { S.byId[d.locations[i].id] = d.locations[i]; }
    for (i = 0; i < d.kinds.length; i++) { S.kindName[d.kinds[i].id] = d.kinds[i].name; }
  };
  S.okData = function (d) {
    if (!d || d.version !== 1 || !d.sets || !d.locations || !d.kinds || d.locations.length < 20) { return false; }
    for (var i = 0; i < d.locations.length; i++) {
      var l = d.locations[i];
      if (!l || !l.id || !l.name || !l.set || !l.roles || l.roles.length < 3) { return false; }
    }
    return true;
  };
  S.set = function (id) {
    for (var i = 0; i < S.data.sets.length; i++) { if (S.data.sets[i].id === id) { return S.data.sets[i]; } }
    return null;
  };
  S.locsOf = function (setIds) {
    var out = [], i;
    for (i = 0; i < S.data.locations.length; i++) {
      if (setIds.indexOf(S.data.locations[i].set) >= 0) { out.push(S.data.locations[i]); }
    }
    return out;
  };
  /* the sets offered right now: seasonal sets only while the festive mode is visible */
  S.offeredSets = function () {
    var out = [];
    for (var i = 0; i < S.data.sets.length; i++) {
      if (!S.data.sets[i].season || S.festVisible()) { out.push(S.data.sets[i]); }
    }
    return out;
  };
  S.FEST_SET = 'newyear';

  /* -------------------------------------------------------------- settings */
  S.TIMES = [5, 7, 8, 10];
  S.ROUNDS = [3, 5, 8];
  S.FIELDS = [12, 18, 24];
  S.DEFAULTS = { sets: ['classic', 'life'], mins: 8, spies: 1, hint: false, roles: true, rounds: 5, field: 18,
                 fest: 'auto', snow: true };
  S.cfg = null;
  S.loadCfg = function () {
    var c = TV.store.get('cfg', null) || {}, k;
    S.cfg = {};
    for (k in S.DEFAULTS) { if (S.DEFAULTS.hasOwnProperty(k)) { S.cfg[k] = c.hasOwnProperty(k) ? c[k] : S.DEFAULTS[k]; } }
    if (!(S.cfg.sets instanceof Array)) { S.cfg.sets = S.DEFAULTS.sets.slice(); }
    if (S.TIMES.indexOf(S.cfg.mins) < 0) { S.cfg.mins = 8; }
    if (S.ROUNDS.indexOf(S.cfg.rounds) < 0) { S.cfg.rounds = 5; }
    if (S.FIELDS.indexOf(S.cfg.field) < 0) { S.cfg.field = 18; }
    if (S.cfg.spies !== 2) { S.cfg.spies = 1; }
    /* the festive game keeps its own set selection, so the normal one is not lost after the holidays */
    if (!(c.festSets instanceof Array)) { S.cfg.festSets = [S.FEST_SET]; } else { S.cfg.festSets = c.festSets; }
  };
  S.saveCfg = function () { TV.store.set('cfg', S.cfg); };
  S.cycle = function (list, value) { var i = list.indexOf(value); return list[(i + 1) % list.length]; };

  /* the sets of the current mode (normal / festive), only those that exist and are offered now */
  S.mode = 'normal';
  S.activeSets = function () {
    var list = S.mode === 'fest' ? S.cfg.festSets : S.cfg.sets, out = [], offered = S.offeredSets(), i, j;
    for (i = 0; i < list.length; i++) {
      for (j = 0; j < offered.length; j++) { if (offered[j].id === list[i]) { out.push(list[i]); } }
    }
    if (!out.length) { out = S.mode === 'fest' && S.set(S.FEST_SET) ? [S.FEST_SET] : [offered[0].id]; }
    return out;
  };
  S.setActiveSets = function (list) {
    if (S.mode === 'fest') { S.cfg.festSets = list; } else { S.cfg.sets = list; }
    S.saveCfg();
  };

  /* ---------------------------------------------------------------- season */
  /* test hook: window.SPY_TODAY = '2026-12-24' */
  S.today = function () {
    var t = window.SPY_TODAY;
    if (t) { var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(t); if (m) { return new Date(+m[1], +m[2] - 1, +m[3], 12); } }
    return new Date();
  };
  S.inSeason = function (d) {
    d = d || S.today();
    var m = d.getMonth(), day = d.getDate();
    return (m === 11 && day >= 1) || (m === 0 && day <= 15);
  };
  S.festVisible = function () {
    var f = S.cfg ? S.cfg.fest : 'auto';
    return f === 'on' || (f !== 'off' && S.inSeason());
  };

  /* --------------------------------------------------------------- helpers */
  S.plural = function (n, one, few, many) {
    if (TV.lang === 'en') { return Math.abs(n) === 1 ? one : many; }
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) { return many; }
    if (b > 1 && b < 5) { return few; }
    if (b === 1) { return one; }
    return many;
  };
  S.pts = function (n) { return n + ' ' + S.plural(n, TV.L('очко', 'point'), TV.L('очка', 'points'), TV.L('очков', 'points')); };
  S.clock = function (ms) {
    var s = Math.max(0, Math.ceil(ms / 1000));
    var m = Math.floor(s / 60), r = s % 60;
    return m + ':' + (r < 10 ? '0' : '') + r;
  };
  S.collator = function (a, b) { return a.name.localeCompare(b.name, TV.lang); };

  /* ------------------------------------------------------------- the round
     newRound({players: [ids], sets, field, spies, roles, recent, rng}) ->
       {loc, field: [ids, alphabetical], spies: [ids], roles: {id: text}, first: id} */
  S.newRound = function (o) {
    var rng = o.rng || Math.random, pool = S.locsOf(o.sets), i;
    if (!pool.length) { pool = S.data.locations.slice(); }
    /* secret location: prefer one that was not used lately */
    var fresh = [];
    for (i = 0; i < pool.length; i++) { if ((o.recent || []).indexOf(pool[i].id) < 0) { fresh.push(pool[i]); } }
    if (!fresh.length) { fresh = pool; }
    var loc = TV.pick(fresh, rng);
    /* the field: the secret location + others from the same sets, shown in alphabetical order */
    var others = [];
    for (i = 0; i < pool.length; i++) { if (pool[i].id !== loc.id) { others.push(pool[i]); } }
    others = TV.shuffle(others, rng).slice(0, Math.max(0, Math.min(o.field, pool.length) - 1));
    others.push(loc);
    others.sort(S.collator);
    var field = [];
    for (i = 0; i < others.length; i++) { field.push(others[i].id); }
    /* spies: 2 only when asked for and at least 7 players */
    var n = o.spies === 2 && o.players.length >= 7 ? 2 : 1;
    var order = TV.shuffle(o.players, rng);
    var spies = order.slice(0, n);
    var roles = {}, deck = TV.shuffle(loc.roles, rng), k = 0;
    for (i = 0; i < o.players.length; i++) {
      var id = o.players[i];
      if (spies.indexOf(id) >= 0) { continue; }
      roles[id] = deck[k % deck.length];
      k++;
    }
    return { loc: loc.id, field: field, spies: spies, roles: roles, first: TV.pick(o.players, rng) };
  };

  /* how many "yes" votes convict in a mid-round accusation: everybody who votes (the accused does not);
     with two spies one "no" is forgiven — the other spy may be protecting a colleague (Spyfall 2) */
  S.needYes = function (voters, spies) { return spies >= 2 ? Math.max(1, voters - 1) : voters; };

  /* final vote: votes {voter: suspect} -> the convicted id, or null on a tie / no votes */
  S.tally = function (votes) {
    var count = {}, k, best = null, bestN = 0, tie = false;
    for (k in votes) {
      if (!votes.hasOwnProperty(k) || !votes[k]) { continue; }
      count[votes[k]] = (count[votes[k]] || 0) + 1;
    }
    for (k in count) {
      if (!count.hasOwnProperty(k)) { continue; }
      if (count[k] > bestN) { best = k; bestN = count[k]; tie = false; }
      else if (count[k] === bestN) { tie = true; }
    }
    return { top: tie ? null : best, count: count, n: bestN };
  };

  /* scoring (Spyfall, adapted; see NOTES.md):
     outcome.kind:
       'caught'  a spy was convicted (outcome.target); outcome.by = who started the vote (bonus) or null
       'wrong'   an innocent player was convicted
       'escaped' time ran out and nobody was convicted
       'guess'   a spy named a location: outcome.guesses = {spyId: true|false}
       'void'    the round does not count
     -> {gains: {id: points}, winner: 'spies'|'civ'|null} */
  S.scoreRound = function (roster, spies, outcome) {
    var gains = {}, i, id, winner = null;
    for (i = 0; i < roster.length; i++) { gains[roster[i]] = 0; }
    function each(fn) { for (var j = 0; j < roster.length; j++) { fn(roster[j], spies.indexOf(roster[j]) >= 0); } }
    if (outcome.kind === 'caught') {
      winner = 'civ';
      each(function (p, spy) {
        if (spy && p === outcome.target) { return; }              /* the caught spy: nothing */
        gains[p] = p === outcome.by ? 2 : 1;                       /* an uncaught second spy scores as a civilian */
      });
    } else if (outcome.kind === 'wrong') {
      winner = 'spies';
      each(function (p, spy) { if (spy) { gains[p] = 4; } });
    } else if (outcome.kind === 'escaped') {
      winner = 'spies';
      each(function (p, spy) { if (spy) { gains[p] = 2; } });
    } else if (outcome.kind === 'guess') {
      var right = false;
      for (id in outcome.guesses) { if (outcome.guesses.hasOwnProperty(id) && outcome.guesses[id]) { right = true; } }
      winner = right ? 'spies' : 'civ';
      each(function (p, spy) {
        if (right) { if (spy) { gains[p] = 2 + (outcome.guesses[p] ? 2 : 0); } }
        else if (!spy) { gains[p] = 1; }
      });
    }
    return { gains: gains, winner: winner };
  };

  /* --------------------------------------------- paging for phone choice views
     The hub's choice view shows at most 8 buttons. A list longer than `fit` is cut into pages of 6 with
     «Ещё ▶» and, when `cancel`, «Отмена». -> {options: [...], pages, page} */
  S.page = function (items, page, cancel) {
    var fit = cancel ? 7 : 8, per = 6, pages, list, out = [], i;
    if (items.length <= fit) { pages = 1; page = 0; list = items; }
    else {
      pages = Math.ceil(items.length / per);
      page = ((page % pages) + pages) % pages;
      list = items.slice(page * per, page * per + per);
    }
    for (i = 0; i < list.length; i++) { out.push(list[i]); }
    if (pages > 1) { out.push({ id: 'more', text: page + 1 < pages ? TV.L('Ещё ▶ (', 'More ▶ (') + (page + 2) + TV.L(' из ', ' of ') + pages + ')' : TV.L('К началу списка', 'Back to the start'), color: 'blue' }); }
    if (cancel) { out.push({ id: 'cancel', text: TV.L('Отмена', 'Cancel'), color: 'gray' }); }
    return { options: out, pages: pages, page: page };
  };

  /* example questions shown on the TV during a round */
  S.QUESTIONS = [
    TV.L('Как ты сюда добрался?', 'How did you get here?'), TV.L('Часто здесь бываешь?', 'Do you come here often?'), TV.L('Во что ты сейчас одет?', 'What are you wearing right now?'), TV.L('Тут шумно?', 'Is it noisy here?'),
    TV.L('Сколько здесь обычно людей?', 'How many people are usually here?'), TV.L('Взял бы сюда детей?', 'Would you bring kids here?'), TV.L('Что тебя здесь раздражает?', 'What annoys you about this place?'), TV.L('Чем здесь пахнет?', 'What does it smell like here?'),
    TV.L('В какое время суток тут лучше всего?', 'What time of day is best here?'), TV.L('Тебе здесь платят — или платишь ты?', 'Do you get paid here — or do you pay?'), TV.L('Что бы ты унёс отсюда на память?', 'What would you take home as a souvenir?'),
    TV.L('Здесь можно поесть?', 'Can you eat here?'), TV.L('Тут холодно или жарко?', 'Is it cold or hot here?'), TV.L('Сколько ты здесь пробудешь?', 'How long will you stay here?'), TV.L('Кого ты здесь боишься?', 'Who are you afraid of here?'),
    TV.L('Что здесь нельзя делать?', 'What aren\'t you allowed to do here?'), TV.L('Тут нужна особая одежда?', 'Do you need special clothes here?'), TV.L('Ты здесь по своей воле?', 'Are you here by choice?')
  ];

  return S;
})();
