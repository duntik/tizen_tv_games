/* «Кто я?» — rules and state, no DOM (global Who; also loads in Node for tests/test_engine.js).
   The whole game is one plain JSON object G, so the TV can store it and resume after a reload. */
var Who = (function () {
  'use strict';

  var MODES = {
    classic: { title: TV.L('По кругу', 'Round the circle'), sub: TV.L('Спрашиваешь в свой ход: «да» — спрашивай ещё, «нет» — ход дальше', 'Ask on your turn: “yes” — ask again, “no” — the turn moves on') },
    free: { title: TV.L('Все сразу', 'Free for all'), sub: TV.L('Без очереди: спрашивай когда хочешь, кто первым угадал — тот молодец', 'No turns: ask whenever you like — first to guess wins') },
    quick: { title: TV.L('Быстрый раунд', 'Quick round'), sub: TV.L('Один угадывает, остальные объясняют — 60 секунд, сколько успеешь', 'One guesses, the others explain — as many as you can in 60 seconds') }
  };
  var MODE_ORDER = ['classic', 'free', 'quick'];

  /* player colours (avatar notes) — bright, distinct from each other on a dark background */
  var COLORS = ['#ff6b6b', '#4dabf7', '#51cf66', '#ffd43b', '#b197fc', '#ff922b', '#f783ac', '#38d9a9', '#a9e34b', '#74c0fc', '#e599f7', '#ffa94d',
    '#63e6be', '#ff8787', '#91a7ff', '#ffe066'];

  var TEAM_NAMES = [TV.L('Шапки', 'Hats'), TV.L('Носки', 'Socks'), TV.L('Ушанки', 'Bobble hats')];
  var TEAM_NAMES_NY = [TV.L('Снежинки', 'Snowflakes'), TV.L('Олени', 'Reindeer'), TV.L('Мандарины', 'Satsumas')];

  var DEFAULT_CFG = {
    mode: 'classic', sets: ['cartoons', 'movies', 'animals'], showSec: 10,
    turnSec: 60,          /* classic: seconds per turn, 0 = no timer */
    passOnNo: true,       /* classic: «нет» passes the turn */
    roundMin: 0,          /* free: minutes per round, 0 = until everybody guessed */
    endless: false,       /* free: a new card after a correct guess (round ends by time / by the host) */
    hints: true, giveUp: false,
    quickSec: 60, laps: 1, teams: 0,
    festive: false
  };
  var MAX_HINTS = 3;

  function plural(n, one, few, many) {
    if (TV.lang === 'en') { return Math.abs(n) === 1 ? one : many; }
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) { return many; }
    if (b > 1 && b < 5) { return few; }
    if (b === 1) { return one; }
    return many;
  }

  function inSeason(d) { var m = d.getMonth(); return m === 11 || (m === 0 && d.getDate() <= 15); }

  function copy(o) { return JSON.parse(JSON.stringify(o)); }

  function cfgWith(prefs) {
    var out = {}, k;
    for (k in DEFAULT_CFG) { out[k] = prefs && prefs[k] !== undefined ? prefs[k] : DEFAULT_CFG[k]; }
    if (!MODES[out.mode]) { out.mode = 'classic'; }
    if (!(out.sets instanceof Array) || !out.sets.length) { out.sets = DEFAULT_CFG.sets.slice(); }
    return out;
  }

  function findSet(sets, id) {
    for (var i = 0; i < sets.length; i++) { if (sets[i].id === id) { return sets[i]; } }
    return null;
  }

  function cardKey(c) { return (c.t + '|' + (c.s || '')).toLowerCase(); }

  /* all cards of the chosen sets, each once, with the category filled in */
  function poolOf(sets, ids) {
    var out = [], seen = {}, i, k;
    for (i = 0; i < ids.length; i++) {
      var s = findSet(sets, ids[i]);
      if (!s) { continue; }
      for (k = 0; k < s.cards.length; k++) {
        var c = s.cards[k], key = cardKey(c);
        if (seen[key]) { continue; }
        seen[key] = 1;
        out.push({ t: c.t, s: c.s || '', h: c.h || '', c: c.c || s.about || '', set: s.id });
      }
    }
    return out;
  }

  /* ------------------------------------------------------------- game */

  function newGame(cfg, players, sets, rng) {
    var G = { v: 1, cfg: cfgWith(cfg), round: 1, phase: 'deal', seq: [], P: {}, turn: null, turnQ: 0, turnEnds: 0,
      endsAt: 0, guessed: 0, used: [], verify: null, quick: null, nColor: 0, dealt: 0, lastEvent: null };
    G.poolSize = poolOf(sets, G.cfg.sets).length;
    for (var i = 0; i < players.length; i++) { addPlayer(G, players[i]); }
    return G;
  }

  function addPlayer(G, p) {
    if (G.P[p.id]) { G.P[p.id].name = p.name; return G.P[p.id]; }
    var q = { id: p.id, name: p.name, color: COLORS[G.nColor % COLORS.length], card: null, done: '', place: 0, hints: 0,
      q: 0, pts: 0, total: 0, got: [], team: -1 };
    G.nColor++;
    G.P[p.id] = q;
    G.seq.push(p.id);
    if (G.quick && G.cfg.teams) { joinSmallestTeam(G, p.id); }
    return q;
  }

  function removePlayer(G, pid) {
    var i = G.seq.indexOf(pid);
    if (i < 0) { return; }
    var wasTurn = G.turn === pid;
    G.seq.splice(i, 1);
    if (G.verify && G.verify.pid === pid) { G.verify = null; }
    if (G.quick) {
      for (var t = 0; t < G.quick.teams.length; t++) {
        var j = G.quick.teams[t].ids.indexOf(pid);
        if (j >= 0) { G.quick.teams[t].ids.splice(j, 1); }
      }
    }
    G.P[pid].gone = true;
    if (wasTurn) { G.turn = null; }
    return wasTurn;
  }

  function players(G) {
    var out = [];
    for (var i = 0; i < G.seq.length; i++) { out.push(G.P[G.seq[i]]); }
    return out;
  }

  /* players still guessing their card */
  function thinking(G) {
    var out = [];
    for (var i = 0; i < G.seq.length; i++) { if (!G.P[G.seq[i]].done) { out.push(G.seq[i]); } }
    return out;
  }

  function drawCard(G, sets, rng) {
    var pool = poolOf(sets, G.cfg.sets), used = {}, i, free = [];
    for (i = 0; i < G.used.length; i++) { used[G.used[i]] = 1; }
    /* cards on someone's forehead right now are never dealt twice */
    for (i = 0; i < G.seq.length; i++) { var c = G.P[G.seq[i]].card; if (c) { used[cardKey(c)] = 1; } }
    for (i = 0; i < pool.length; i++) { if (!used[cardKey(pool[i])]) { free.push(pool[i]); } }
    if (!free.length) {
      /* every card was used this session: start over, still avoiding the ones in play */
      G.used = [];
      for (i = 0; i < pool.length; i++) {
        var busy = false;
        for (var k = 0; k < G.seq.length; k++) { var cc = G.P[G.seq[k]].card; if (cc && cardKey(cc) === cardKey(pool[i])) { busy = true; } }
        if (!busy) { free.push(pool[i]); }
      }
    }
    if (!free.length) { return null; }
    var card = free[Math.floor(rng() * free.length)];
    G.used.push(cardKey(card));
    return { t: card.t, s: card.s, h: card.h, c: card.c, set: card.set };
  }

  function giveCard(G, pid, sets, rng) {
    var p = G.P[pid];
    p.card = drawCard(G, sets, rng);
    p.done = ''; p.hints = 0; p.place = 0;
    return p.card;
  }

  /* classic/free: everyone gets a card */
  function deal(G, sets, rng, now) {
    for (var i = 0; i < G.seq.length; i++) {
      var p = G.P[G.seq[i]];
      p.card = null; p.done = ''; p.hints = 0; p.place = 0; p.q = 0; p.pts = 0; p.got = [];
    }
    for (i = 0; i < G.seq.length; i++) { giveCard(G, G.seq[i], sets, rng); }
    G.guessed = 0; G.verify = null; G.turn = null; G.turnQ = 0; G.dealt = G.seq.length;
    G.phase = 'deal';
    G.endsAt = G.cfg.mode === 'free' && G.cfg.roundMin ? (now || 0) + G.cfg.roundMin * 60000 : 0;
  }

  /* after the show at the start of a round */
  function startPlay(G, now, isOnline) {
    G.phase = 'play';
    if (G.cfg.mode === 'free' && G.cfg.roundMin) { G.endsAt = now + G.cfg.roundMin * 60000; }
    if (G.cfg.mode === 'classic') { G.turn = null; nextTurn(G, now, isOnline); }
  }

  /* classic: pass the turn to the next player (seat order) who is still guessing and, if known, online */
  function nextTurn(G, now, isOnline) {
    var list = G.seq, n = list.length;
    if (!n) { G.turn = null; return null; }
    var start = G.turn ? list.indexOf(G.turn) : -1, pick = null, fallback = null;
    for (var step = 1; step <= n; step++) {
      var id = list[(start + step + n) % n];
      if (G.P[id].done) { continue; }
      if (!fallback) { fallback = id; }
      if (!isOnline || isOnline(id)) { pick = id; break; }
    }
    G.turn = pick || fallback;
    G.turnQ = 0;
    G.turnEnds = G.turn && G.cfg.turnSec ? now + G.cfg.turnSec * 1000 : 0;
    return G.turn;
  }

  /* classic: somebody answered the turn player's question. 'more' — same player asks again, 'pass' — turn moved on */
  function answer(G, yes, now, isOnline) {
    if (G.phase !== 'play' || !G.turn) { return null; }
    G.turnQ++;
    G.P[G.turn].q++;
    if (!yes && G.cfg.passOnNo) { nextTurn(G, now, isOnline); return 'pass'; }
    return 'more';
  }

  /* «Я знаю!»: the group checks the spoken answer */
  function claim(G, pid, now) {
    var p = G.P[pid];
    if (G.phase !== 'play' || !p || p.done || G.verify) { return false; }
    if (G.cfg.mode === 'classic' && G.turn !== pid) { return false; }
    G.verify = { pid: pid, yes: [], no: [], at: now };
    return true;
  }

  /* a vote; `voters` = ids allowed to vote now. Returns true / false when decided, null while open */
  function vote(G, voter, yes, voters) {
    var v = G.verify;
    if (!v || voter === v.pid || voters.indexOf(voter) < 0) { return null; }
    if (v.yes.indexOf(voter) >= 0 || v.no.indexOf(voter) >= 0) { return null; }
    (yes ? v.yes : v.no).push(voter);
    return decide(G, voters, false);
  }

  function decide(G, voters, final) {
    var v = G.verify, n = 0, y = 0, no = 0, i;
    if (!v) { return null; }
    for (i = 0; i < voters.length; i++) {
      if (voters[i] === v.pid) { continue; }
      n++;
      if (v.yes.indexOf(voters[i]) >= 0) { y++; }
      if (v.no.indexOf(voters[i]) >= 0) { no++; }
    }
    if (n && y * 2 > n) { return true; }
    if (n && no * 2 > n) { return false; }
    if (y + no >= n || final) { return n > 0 && y > no; }
    return null;
  }

  function basePoints(G) {
    if (G.cfg.mode === 'free' && G.cfg.endless) { return 3; }
    return Math.max(1, G.dealt - G.guessed);
  }

  /* the outcome of a claim (or the host's call). Returns {right, pid, card, pts} */
  function resolve(G, pid, right, sets, rng, now, isOnline) {
    var p = G.P[pid], res = { right: !!right, pid: pid, card: p ? p.card : null, pts: 0 };
    G.verify = null;
    if (!p || p.done) { return res; }
    if (right) {
      res.pts = Math.max(0, basePoints(G) - p.hints);
      p.pts += res.pts;
      G.guessed++;
      p.got.push({ t: p.card.t, s: p.card.s, ok: true });
      if (G.cfg.mode === 'free' && G.cfg.endless) {
        giveCard(G, pid, sets, rng);
        res.again = true;
      } else {
        p.done = 'guessed';
        p.place = G.guessed;
      }
    }
    if (G.cfg.mode === 'classic' && G.turn === pid) { nextTurn(G, now, isOnline); }
    return res;
  }

  function giveUp(G, pid, now, isOnline) {
    var p = G.P[pid];
    if (!p || p.done || G.phase !== 'play') { return false; }
    if (G.verify && G.verify.pid === pid) { G.verify = null; }
    p.got.push({ t: p.card.t, s: p.card.s, ok: false });
    p.done = 'gave';
    if (G.cfg.mode === 'classic' && G.turn === pid) { nextTurn(G, now, isOnline); }
    return true;
  }

  function hintText(card, level) {
    if (level === 1) { return card.c; }
    if (level === 2) {
      if (card.h) { return card.h; }
      return lettersLine(card.t);
    }
    var first = card.t.charAt(0).toUpperCase();
    return TV.L('Первая буква — «', 'First letter: “') + first + TV.L('». ', '”. ') + lettersLine(card.t);
  }
  function lettersLine(t) {
    var words = t.split(/[\s\-]+/), n = t.replace(/[^А-Яа-яЁёA-Za-z]/g, '').length;
    return words.length > 1 ? TV.L('В ответе ', 'The answer has ') + words.length + ' ' + plural(words.length, TV.L('слово', 'word'), TV.L('слова', 'words'), TV.L('слов', 'words')) + '.' :
      TV.L('В ответе ', 'The answer has ') + n + ' ' + plural(n, TV.L('буква', 'letter'), TV.L('буквы', 'letters'), TV.L('букв', 'letters')) + '.';
  }

  /* a hint for the player: returns the list of all hint lines this player has now, or null */
  function hint(G, pid) {
    var p = G.P[pid];
    if (!G.cfg.hints || !p || p.done || !p.card || p.hints >= MAX_HINTS) { return null; }
    p.hints++;
    return hintsOf(p);
  }
  function hintsOf(p) {
    var out = [];
    for (var i = 1; i <= p.hints; i++) { out.push(hintText(p.card, i)); }
    return out;
  }

  /* the round is over when nobody is guessing any more (or the free round's time ran out) */
  function roundDone(G, now) {
    if (G.phase !== 'play') { return false; }
    if (G.cfg.mode === 'free' && G.endsAt && now >= G.endsAt) { return true; }
    if (G.cfg.mode === 'free' && G.cfg.endless) { return false; }
    return G.seq.length > 0 && thinking(G).length === 0;
  }

  function finishRound(G) {
    if (G.phase === 'over') { return; }
    for (var i = 0; i < G.seq.length; i++) { var p = G.P[G.seq[i]]; p.total += p.pts; }
    if (G.quick && G.cfg.teams) {
      for (var t = 0; t < G.quick.teams.length; t++) { G.quick.teams[t].total = (G.quick.teams[t].total || 0) + G.quick.teams[t].score; }
    }
    G.verify = null; G.turn = null;
    G.phase = 'over';
  }

  /* rows for the scoreboard: this round's points, then the total */
  function standings(G) {
    var rows = players(G).slice();
    rows.sort(function (a, b) {
      if (b.pts !== a.pts) { return b.pts - a.pts; }
      if (b.total !== a.total) { return b.total - a.total; }
      if (a.place && b.place) { return a.place - b.place; }
      return (b.place ? 1 : 0) - (a.place ? 1 : 0);
    });
    var place = 0, last = null;
    for (var i = 0; i < rows.length; i++) {
      if (last === null || rows[i].pts !== last) { place = i + 1; last = rows[i].pts; }
      rows[i] = { id: rows[i].id, name: rows[i].name, color: rows[i].color, pts: rows[i].pts, total: rows[i].total, rank: place,
        card: rows[i].card, done: rows[i].done, got: rows[i].got, team: rows[i].team };
    }
    return rows;
  }

  function nextRound(G) {
    G.round++;
    G.phase = 'deal';
    G.quick = null;
    for (var i = 0; i < G.seq.length; i++) { var p = G.P[G.seq[i]]; p.card = null; p.done = ''; p.pts = 0; p.place = 0; p.hints = 0; p.q = 0; p.got = []; }
  }

  /* ------------------------------------------------------- quick round */

  function setupQuick(G, rng, festive) {
    var T = G.cfg.teams, names = festive ? TEAM_NAMES_NY : TEAM_NAMES, i;
    G.quick = { n: 0, teams: [], turn: null, phase: 'ready' };
    if (T) {
      for (i = 0; i < T; i++) { G.quick.teams.push({ name: names[i], ids: [], score: 0, total: 0 }); }
      var order = rng ? shuffle(G.seq.slice(), rng) : G.seq.slice();
      for (i = 0; i < order.length; i++) { G.quick.teams[i % T].ids.push(order[i]); G.P[order[i]].team = i % T; }
    }
    for (i = 0; i < G.seq.length; i++) { var p = G.P[G.seq[i]]; p.pts = 0; p.got = []; p.card = null; p.done = ''; }
    G.phase = 'quick';
  }

  function joinSmallestTeam(G, pid) {
    var best = 0, T = G.quick.teams;
    for (var i = 1; i < T.length; i++) { if (T[i].ids.length < T[best].ids.length) { best = i; } }
    T[best].ids.push(pid);
    G.P[pid].team = best;
  }

  /* move a player to the next team (lobby of the quick round, before it starts) */
  function switchTeam(G, pid) {
    var Q = G.quick, p = G.P[pid];
    if (!Q || !G.cfg.teams || !p) { return; }
    var from = p.team, to = (from + 1) % Q.teams.length;
    var j = Q.teams[from].ids.indexOf(pid);
    if (j >= 0) { Q.teams[from].ids.splice(j, 1); }
    Q.teams[to].ids.push(pid);
    p.team = to;
  }

  function quickTotal(G) {
    var Q = G.quick, laps = G.cfg.laps || 1;
    if (!G.cfg.teams) { return G.seq.length * laps; }
    var max = 0;
    for (var i = 0; i < Q.teams.length; i++) { max = Math.max(max, Q.teams[i].ids.length); }
    return max * Q.teams.length * laps;
  }

  /* who guesses in turn n (and for which team) */
  function quickGuesser(G, n) {
    var Q = G.quick;
    if (!G.cfg.teams) { return G.seq.length ? { pid: G.seq[n % G.seq.length], team: -1 } : null; }
    var T = Q.teams.length, team = Q.teams[n % T], k = Math.floor(n / T);
    if (!team.ids.length) { return null; }
    return { pid: team.ids[k % team.ids.length], team: n % T };
  }

  /* skip turns of empty teams; false when the round has no more turns */
  function quickSettle(G) {
    var Q = G.quick, total = quickTotal(G);
    while (Q.n < total && !quickGuesser(G, Q.n)) { Q.n++; }
    return Q.n < total;
  }

  function quickStart(G, sets, rng, now) {
    var Q = G.quick, who = quickGuesser(G, Q.n);
    if (!who) { return null; }
    Q.turn = { pid: who.pid, team: who.team, words: [], endsAt: now + G.cfg.quickSec * 1000, card: drawCard(G, sets, rng), k: 0 };
    Q.phase = 'turn';
    return Q.turn;
  }

  /* ✓ or skip on the current word; returns the next card */
  function quickMark(G, ok, sets, rng) {
    var Q = G.quick, T = Q && Q.turn;
    if (!T || Q.phase !== 'turn' || !T.card) { return null; }
    T.words.push({ t: T.card.t, s: T.card.s, ok: !!ok });
    T.card = drawCard(G, sets, rng);
    T.k++;
    return T.card;
  }

  function quickScore(T) { var n = 0; for (var i = 0; i < T.words.length; i++) { if (T.words[i].ok) { n++; } } return n; }

  /* time is up: the word on screen does not count */
  function quickEnd(G) {
    var Q = G.quick;
    if (!Q || Q.phase !== 'turn') { return; }
    Q.turn.left = Q.turn.card ? { t: Q.turn.card.t, s: Q.turn.card.s } : null;
    Q.turn.card = null;
    Q.phase = 'review';
  }

  /* the host corrects a word in the review */
  function quickToggle(G, i) {
    var T = G.quick && G.quick.turn;
    if (T && T.words[i]) { T.words[i].ok = !T.words[i].ok; }
  }

  /* book the reviewed turn and move on; returns false when the round is over */
  function quickCommit(G) {
    var Q = G.quick, T = Q.turn;
    if (!T) { return quickSettle(G); }
    var n = quickScore(T), p = G.P[T.pid];
    if (p) {
      p.pts += n;
      for (var i = 0; i < T.words.length; i++) { p.got.push(T.words[i]); }
    }
    if (G.cfg.teams && Q.teams[T.team]) { Q.teams[T.team].score += n; }
    Q.n++;
    Q.turn = null;
    Q.phase = 'ready';
    return quickSettle(G);
  }

  function teamStandings(G) {
    var Q = G.quick, out = [];
    if (!Q || !G.cfg.teams) { return out; }
    for (var i = 0; i < Q.teams.length; i++) { out.push({ i: i, name: Q.teams[i].name, score: Q.teams[i].score, total: Q.teams[i].total || 0, ids: Q.teams[i].ids }); }
    out.sort(function (a, b) { return b.score - a.score; });
    return out;
  }

  function shuffle(a, rng) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rng() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  return {
    MODES: MODES, MODE_ORDER: MODE_ORDER, COLORS: COLORS, DEFAULT_CFG: DEFAULT_CFG, MAX_HINTS: MAX_HINTS,
    TEAM_NAMES: TEAM_NAMES, TEAM_NAMES_NY: TEAM_NAMES_NY,
    plural: plural, inSeason: inSeason, copy: copy, cfgWith: cfgWith, findSet: findSet, cardKey: cardKey, poolOf: poolOf,
    newGame: newGame, addPlayer: addPlayer, removePlayer: removePlayer, players: players, thinking: thinking,
    drawCard: drawCard, giveCard: giveCard, deal: deal, startPlay: startPlay, nextTurn: nextTurn, answer: answer,
    claim: claim, vote: vote, decide: decide, resolve: resolve, giveUp: giveUp, hint: hint, hintsOf: hintsOf, hintText: hintText,
    roundDone: roundDone, finishRound: finishRound, standings: standings, nextRound: nextRound, basePoints: basePoints,
    setupQuick: setupQuick, switchTeam: switchTeam, quickTotal: quickTotal, quickGuesser: quickGuesser, quickSettle: quickSettle,
    quickStart: quickStart, quickMark: quickMark, quickScore: quickScore, quickEnd: quickEnd, quickToggle: quickToggle,
    quickCommit: quickCommit, teamStandings: teamStandings, shuffle: shuffle
  };
})();
if (typeof module !== 'undefined') { module.exports = Who; }
