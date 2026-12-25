/* «Одной волной» — rules and state, no DOM. Global `Volna`; also loads in Node (tests/test_engine.js).
   The dial is a scale 0..100 (0 = left end of the card, 100 = right end). The hidden target is an integer 2..98,
   so its 4-point band is always fully on the dial (the physical game re-spins otherwise).
   Bands around the target: |d| <= 2 → 4, <= 6 → 3, <= 10 → 2, else 0 (a needle on a border takes the higher band). */
(function (root) {
  'use strict';
  /* language: L(ru, en) from lang.js on the TV; plain Russian in Node unless root.LANG says otherwise */
  var EN = root.LANG === 'en' || (typeof process !== 'undefined' && !!process.env && process.env.TEST_LANG === 'en');
  var L = typeof root.L === 'function' ? root.L : function (ru, en) { return EN && en !== undefined ? en : ru; };

  var BANDS = [{ pts: 4, half: 2 }, { pts: 3, half: 6 }, { pts: 2, half: 10 }];
  var TEAMS = [
    { name: L('Длинная волна', 'Long Wave'), short: L('ДВ', 'LW'), color: '#ff9f43', phone: 'orange' },
    { name: L('Короткая волна', 'Short Wave'), short: L('КВ', 'SW'), color: '#3cc8b4', phone: 'teal' }
  ];
  var PLAYER_COLORS = ['#ff6b5e', '#4c9bff', '#3ddc84', '#ffc83d', '#b07cff', '#ff8fc7', '#41d6c3', '#ff9f43', '#9fd36b', '#e0e0e0'];
  var MAX_SWAPS = 2;
  var GOALS = [6, 10, 15];
  var COOP_CARDS = [5, 7, 10];
  var SET_CHOICES = ['classic', 'kids', 'mix', 'newyear'];
  var SET_NAMES = { classic: L('Классика', 'Classic'), kids: L('Детские', 'Kids'), mix: L('Классика + детские', 'Classic + kids'), newyear: L('Новогодние', 'Christmas') };
  var DEFAULT_CFG = { mode: 'teams', set: 'classic', goal: 10, cards: 7, festive: false };

  function plural(n, one, few, many) {
    if (EN) { return Math.abs(n) === 1 ? one : many; }
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) { return many; }
    if (b > 1 && b < 5) { return few; }
    if (b === 1) { return one; }
    return many;
  }
  function inSeason(d) { var m = d.getMonth(); return m === 11 || (m === 0 && d.getDate() <= 15); }
  function copy(o) { return JSON.parse(JSON.stringify(o)); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  function score(target, needle) {
    var d = Math.abs(target - needle);
    for (var i = 0; i < BANDS.length; i++) { if (d <= BANDS[i].half) { return BANDS[i].pts; } }
    return 0;
  }
  /* where the target is as seen from the needle */
  function sideOf(target, needle) { return target < needle ? 'left' : target > needle ? 'right' : null; }

  function cfgWith(p) {
    var out = {}, k;
    for (k in DEFAULT_CFG) { if (DEFAULT_CFG.hasOwnProperty(k)) { out[k] = p && p[k] !== undefined ? p[k] : DEFAULT_CFG[k]; } }
    if (out.mode !== 'teams' && out.mode !== 'coop') { out.mode = 'teams'; }
    if (SET_CHOICES.indexOf(out.set) < 0) { out.set = 'classic'; }
    if (GOALS.indexOf(out.goal) < 0) { out.goal = 10; }
    if (COOP_CARDS.indexOf(out.cards) < 0) { out.cards = 7; }
    out.festive = !!out.festive;
    return out;
  }

  /* ------------------------------------------------------------------ cards */
  function findSet(sets, id) { for (var i = 0; i < sets.length; i++) { if (sets[i].id === id) { return sets[i]; } } return null; }
  function setIdsFor(choice) { return choice === 'mix' ? ['classic', 'kids'] : [choice]; }
  function parseCard(text, key) {
    var p = String(text).split('|');
    return { l: p[0], r: p[1], key: key };
  }
  /* all card keys of a set choice, duplicates (same text in two sets) removed */
  function poolOf(sets, choice) {
    var ids = setIdsFor(choice), out = [], seen = {};
    for (var i = 0; i < ids.length; i++) {
      var s = findSet(sets, ids[i]);
      if (!s) { continue; }
      for (var k = 0; k < s.cards.length; k++) {
        var t = String(s.cards[k]).toLowerCase();
        if (seen[t] || String(s.cards[k]).split('|').length !== 2) { continue; }
        seen[t] = true;
        out.push(s.id + ':' + k);
      }
    }
    return out;
  }
  function cardOf(sets, key) {
    var at = key.lastIndexOf(':'), s = findSet(sets, key.slice(0, at)), i = +key.slice(at + 1);
    return s && s.cards[i] ? parseCard(s.cards[i], key) : null;
  }
  function shuffle(list, rng) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rng() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  /* ------------------------------------------------------------------- game */
  function newGame(cfg, sets, rng, recent) {
    cfg = cfgWith(cfg);
    var pool = poolOf(sets, cfg.set), fresh = [], old = [], r = {};
    for (var i = 0; i < (recent || []).length; i++) { r[recent[i]] = true; }
    for (i = 0; i < pool.length; i++) { (r[pool[i]] ? old : fresh).push(pool[i]); }
    var G = {
      v: 1, cfg: cfg, P: {}, order: [],
      teams: [{ score: 0, members: [], psy: -1, turns: 0 }, { score: 0, members: [], psy: -1, turns: 0 }],
      turn: 0, turnNo: 0, deck: shuffle(fresh, rng).concat(shuffle(old, rng)), deckPos: 0,
      card: null, target: 50, needle: 50, swaps: 0, phase: 'prep', show: 'tv', psychic: null, bet: null, betBy: null,
      last: null, hist: [], overtime: 0, winner: -1, coopPsy: -1,
      coop: { cards: cfg.cards, played: 0, total: 0, bonus: 0 }
    };
    return G;
  }

  function teamSize(G, t) { return G.teams[t].members.length; }
  function addPlayer(G, p, team) {
    if (G.P[p.id]) { G.P[p.id].gone = false; G.P[p.id].name = p.name; return G.P[p.id]; }
    var t = team === 0 || team === 1 ? team : (teamSize(G, 1) < teamSize(G, 0) ? 1 : 0);
    var pl = { id: p.id, name: p.name, team: G.cfg.mode === 'teams' ? t : 0, color: PLAYER_COLORS[G.order.length % PLAYER_COLORS.length], gone: false, psy: 0 };
    G.P[p.id] = pl;
    G.order.push(p.id);
    G.teams[pl.team].members.push(p.id);
    return pl;
  }
  function setTeam(G, pid, t) {
    var p = G.P[pid];
    if (!p || p.gone || G.cfg.mode !== 'teams' || p.team === t) { return false; }
    var m = G.teams[p.team].members, i = m.indexOf(pid);
    if (i >= 0) { m.splice(i, 1); }
    p.team = t;
    G.teams[t].members.push(pid);
    if (G.psychic === pid) { G.psychic = null; G.show = 'tv'; }
    return true;
  }
  function removePlayer(G, pid) {
    var p = G.P[pid];
    if (!p || p.gone) { return false; }
    p.gone = true;
    var m = G.teams[p.team].members, i = m.indexOf(pid);
    if (i >= 0) { m.splice(i, 1); }
    var o = G.order.indexOf(pid);
    if (o >= 0) { G.order.splice(o, 1); }
    if (G.psychic === pid) { G.psychic = null; G.show = 'tv'; }
    return true;
  }
  function players(G) { var out = []; for (var i = 0; i < G.order.length; i++) { out.push(G.P[G.order[i]]); } return out; }

  /* the next psychic: rotate inside the team (teams) or through everybody (co-op); offline players are skipped */
  function nextPsychic(G, online) {
    var list, start, i, n;
    if (G.cfg.mode === 'teams') {
      var T = G.teams[G.turn];
      list = T.members; n = list.length;
      for (i = 1; i <= n; i++) {
        var k = (T.psy + i) % n;
        if (!online || online(list[k])) { T.psy = k; return list[k]; }
      }
      return null;
    }
    list = G.order; n = list.length; start = G.coopPsy;
    for (i = 1; i <= n; i++) {
      var j = (start + i) % n;
      if (!online || online(list[j])) { G.coopPsy = j; return list[j]; }
    }
    return null;
  }

  function drawCard(G, sets) {
    for (var tries = 0; tries < 3; tries++) {
      if (G.deckPos >= G.deck.length) { G.deckPos = 0; }
      var key = G.deck[G.deckPos++], c = key ? cardOf(sets, key) : null;
      if (c) { return c; }
    }
    return { l: L('Холодное', 'Cold'), r: L('Горячее', 'Hot'), key: 'fallback' };
  }

  function startTurn(G, sets, rng, online) {
    G.turnNo++;
    G.card = drawCard(G, sets);
    G.target = 2 + Math.floor(rng() * 97);
    G.needle = 50;
    G.swaps = 0;
    G.bet = null; G.betBy = null;
    G.phase = 'prep';
    G.psychic = nextPsychic(G, online);
    G.show = G.psychic ? 'phone' : 'tv';
    if (G.psychic && G.P[G.psychic]) { G.P[G.psychic].psy++; }
    if (G.cfg.mode === 'teams') { G.teams[G.turn].turns++; }
    return G;
  }

  function swapCard(G, sets) {
    if (G.phase !== 'prep' || G.swaps >= MAX_SWAPS) { return false; }
    G.card = drawCard(G, sets);
    G.swaps++;
    return true;
  }
  function clueGiven(G) { if (G.phase !== 'prep') { return false; } G.phase = 'guess'; return true; }
  function setNeedle(G, v) {
    if (G.phase !== 'guess') { return false; }
    v = clamp(Math.round(+v || 0), 0, 100);
    if (v === G.needle) { return false; }
    G.needle = v;
    return true;
  }
  function lock(G) {
    if (G.phase !== 'guess') { return false; }
    if (G.cfg.mode === 'teams') { G.phase = 'bet'; } else { resolve(G); }
    return true;
  }
  function placeBet(G, side, by) {
    if (G.phase !== 'bet' || (side !== 'left' && side !== 'right')) { return false; }
    G.bet = side; G.betBy = by || null;
    resolve(G);
    return true;
  }

  function resolve(G) {
    var pts = score(G.target, G.needle), side = sideOf(G.target, G.needle);
    var last = { pts: pts, target: G.target, needle: G.needle, card: G.card, side: side, turnNo: G.turnNo, psychic: G.psychic };
    if (G.cfg.mode === 'teams') {
      var t = G.turn, o = 1 - t;
      G.teams[t].score += pts;
      last.team = t;
      last.bet = G.bet;
      last.betOk = pts < 4 && !!G.bet && G.bet === side;
      if (last.betOk) { G.teams[o].score += 1; }
      last.extra = pts === 4 && G.teams[t].score < G.teams[o].score;
      var a = G.teams[0].score, b = G.teams[1].score;
      if (G.overtime > 0) {
        G.overtime--;
        if (G.overtime === 0) { if (a !== b) { G.winner = a > b ? 0 : 1; } else { G.overtime = 2; } }
      } else if (Math.max(a, b) >= G.cfg.goal) {
        if (a !== b) { G.winner = a > b ? 0 : 1; } else { G.overtime = 2; }
      }
      if (G.winner >= 0) { last.extra = false; }
      last.score = [a, b];
    } else {
      var got = pts === 4 ? 3 : pts;
      G.coop.total += got;
      G.coop.played++;
      if (pts === 4) { G.coop.bonus++; G.coop.cards++; }
      last.got = got;
      last.bonus = pts === 4;
    }
    G.last = last;
    G.hist.push({ pts: pts, team: last.team, betOk: !!last.betOk, card: G.card ? G.card.key : '' });
    G.phase = 'reveal';
    return last;
  }
  function isOver(G) {
    return G.cfg.mode === 'teams' ? G.winner >= 0 : G.coop.played >= G.coop.cards;
  }
  function next(G, sets, rng, online) {
    if (G.phase !== 'reveal') { return false; }
    if (isOver(G)) { G.phase = 'over'; return true; }
    if (G.cfg.mode === 'teams' && !(G.last && G.last.extra)) { G.turn = 1 - G.turn; }
    startTurn(G, sets, rng, online);
    return true;
  }
  /* skip the current card without scoring (pause menu) */
  function skip(G, sets, rng, online) {
    if (G.phase === 'over' || G.phase === 'reveal') { return false; }
    G.turnNo--;
    if (G.cfg.mode === 'teams') { G.teams[G.turn].turns--; if (G.teams[G.turn].psy >= 0) { G.teams[G.turn].psy--; } }
    else if (G.coopPsy >= 0) { G.coopPsy--; }
    if (G.psychic && G.P[G.psychic]) { G.P[G.psychic].psy--; }
    startTurn(G, sets, rng, online);
    return true;
  }

  var RATINGS = [
    [0, L('Помехи в эфире', 'Static on the line'), L('Вы точно на одной планете? Попробуйте ещё раз', 'Are you even on the same planet? Try again')],
    [4, L('Шум и треск', 'Crackle and hiss'), L('Сигнал то пропадает, то появляется', 'The signal keeps coming and going')],
    [7, L('Ловите волну', 'Catching the wave'), L('Уже слышно, но настройку ещё крутить', 'You can hear it, but keep tuning')],
    [10, L('Есть сигнал', 'Signal found'), L('Вы явно понимаете друг друга', 'You clearly understand each other')],
    [13, L('Чистый приём', 'Crystal clear'), L('Хорошо настроились!', 'Nicely tuned in!')],
    [16, L('Одной волной', 'Same wavelength'), L('Как будто думаете одной головой', 'It\'s like you share one brain')],
    [19, L('Телепаты', 'Telepaths'), L('Подсказки почти не нужны', 'You barely need the clues')],
    [22, L('Читаете мысли', 'Mind readers'), L('Это уже что-то сверхъестественное', 'This is getting supernatural')]
  ];
  function rating(total) {
    var r = RATINGS[0];
    for (var i = 0; i < RATINGS.length; i++) { if (total >= RATINGS[i][0]) { r = RATINGS[i]; } }
    return { title: r[1], text: r[2] };
  }

  /* where the target is, in words (for the psychic's phone) */
  function placeWords(t) {
    if (t <= 8) { return L('у самого левого края', 'at the very left end'); }
    if (t <= 25) { return L('ближе к левому краю', 'towards the left end'); }
    if (t <= 42) { return L('левее середины', 'left of the middle'); }
    if (t < 48) { return L('чуть левее середины', 'just left of the middle'); }
    if (t <= 52) { return L('посередине', 'in the middle'); }
    if (t < 58) { return L('чуть правее середины', 'just right of the middle'); }
    if (t < 75) { return L('правее середины', 'right of the middle'); }
    if (t < 92) { return L('ближе к правому краю', 'towards the right end'); }
    return L('у самого правого края', 'at the very right end');
  }
  /* a 21-cell text gauge of the target bands: ▁ empty, ▃ 2, ▅ 3, █ 4 */
  function gauge(t) {
    var out = '';
    for (var i = 0; i <= 20; i++) {
      var p = score(t, i * 5);
      out += p === 4 ? '█' : p === 3 ? '▅' : p === 2 ? '▃' : '▁';
    }
    return out;
  }

  var Volna = {
    BANDS: BANDS, TEAMS: TEAMS, MAX_SWAPS: MAX_SWAPS, GOALS: GOALS, COOP_CARDS: COOP_CARDS, SET_CHOICES: SET_CHOICES,
    SET_NAMES: SET_NAMES, DEFAULT_CFG: DEFAULT_CFG, RATINGS: RATINGS,
    plural: plural, inSeason: inSeason, copy: copy, clamp: clamp, score: score, sideOf: sideOf, cfgWith: cfgWith,
    findSet: findSet, poolOf: poolOf, cardOf: cardOf, parseCard: parseCard, shuffle: shuffle,
    newGame: newGame, addPlayer: addPlayer, setTeam: setTeam, removePlayer: removePlayer, players: players,
    nextPsychic: nextPsychic, startTurn: startTurn, swapCard: swapCard, clueGiven: clueGiven, setNeedle: setNeedle,
    lock: lock, placeBet: placeBet, resolve: resolve, isOver: isOver, next: next, skip: skip, rating: rating,
    placeWords: placeWords, gauge: gauge
  };
  root.Volna = Volna;
  if (typeof module !== 'undefined' && module.exports) { module.exports = Volna; }
})(typeof window !== 'undefined' ? window : this);
