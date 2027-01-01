/* «Бункер» / «Полис» / «Офис» — the game with phones: the room on the party hub, the lobby (players, spectators, an
   optional human host), the phase machine (deal; rounds: banner, event, place card, threat, decree, turns, discussion,
   votes, ties, the after-results window, dossier, round end with the Polis regime checks; the finale: reveal, perks,
   court, threats, the outside group, best speech, epilogue), the phone views, and the screens: lobby, game, overview,
   final. Secrets (characters, goals, the traitor, the plot) live in G.E (memory + TV.store) and reach the TV DOM only
   when a card is open. */
(function () {
  'use strict';
  var A = Bk, B = Bunker, el = TV.el;
  var room = null, G = null, hubStatus = 'connected', role = null;
  var SESSION = Math.random().toString(36).slice(2, 7);
  var cur = {}, seq = 0, reacts = [], reactAt = {};
  var CHOOSE_SECS = 30, VOTE_SECS = 30, DEFENSE_SECS = 30, AFTER_SECS = 8, COURT_SECS = 60;

  function now() { return Date.now(); }
  /* the saved game is rewritten only when it changed (most updates are phones' presence and repaints) */
  var lastSaved = '';
  function save() {
    if (!G) { return; }
    var s = JSON.stringify(G);
    if (s !== lastSaved) { lastSaved = s; try { window.localStorage.setItem('tv.bunker.party', s); } catch (e) { lastSaved = ''; } }
  }
  function fresh(code) { return { code: code, phase: 'lobby', players: {}, order: [], world: A.world, started: false, games: 0 }; }
  function E() { return G.E; }
  function W() { return B.world(G.world); }
  function w(key) { return A.w(key, G ? G.world : A.world); }
  function rng(tag) { return B.rng(G.E.seed + ':' + tag + ':' + (G.stepSeq || 0)); }
  function polis() { return G && G.world === 'polis'; }

  A.party = {
    state: function () { return G; },
    room: function () { return room; },
    inGame: function () { return !!(G && G.started && G.phase === 'game'); },
    count: function () { return G ? players().length : 0; },
    resumable: function () { var g = TV.store.get('party', null); return g && g.started && g.phase === 'game' ? g : null; },
    cur: function () { return cur; },
    tick: function () { tick(); },
    repaint: function () { for (var i = 0; i < listeners.length; i++) { listeners[i](); } }
  };

  /* ---------------------------------------------------------------- players */
  function entries() { var out = [], i; if (!G) { return out; } for (i = 0; i < G.order.length; i++) { if (G.players[G.order[i]]) { out.push(G.players[G.order[i]]); } } return out; }
  function present() { return entries().filter(function (e) { return !e.gone; }); }
  function hostId() { return G && G.opts && G.opts.humanHost && G.hostId ? G.hostId : (G && !G.started && A.cfg.humanHost && role ? role.id() : null); }
  /* who plays in the lobby: everyone present except spectators and the human host */
  function players() { var h = hostId(); return present().filter(function (e) { return !e.watch && e.id !== h; }); }
  function nm(id) { return G && G.players[id] ? G.players[id].name : '?'; }
  B.names = function (id) { return nm(id); };
  function inGame(id) { return !!(G && G.E && G.E.chars[id] && !G.E.left[id]); }
  function isIn(id) { return !!(G && G.E && G.E.inside.indexOf(id) >= 0); }
  function online(id) { var p = room && room.player(id); return !!(p && p.online); }
  function voters() { return G.E.seats.filter(function (p) { return inGame(p) && G.players[p] && !G.players[p].gone; }); }
  function spectators() { return present().filter(function (e) { return !inGame(e.id) && e.id !== hostId(); }).map(function (e) { return e.id; }); }
  function ensure(hp) {
    var e = G.players[hp.id];
    if (!e) { e = G.players[hp.id] = { id: hp.id, name: hp.name, gone: false, watch: !!(G.started && G.phase !== 'lobby') }; G.order.push(hp.id); }
    e.name = hp.name; e.gone = false;
    return e;
  }
  function drop(id) { delete G.players[id]; var i = G.order.indexOf(id); if (i >= 0) { G.order.splice(i, 1); } }
  function seatOf(id) { return G.E ? G.E.seats.indexOf(id) + 1 : G.order.indexOf(id) + 1; }

  /* -------------------------------------------------------------- the flow */
  function setStep(k, data, secs) {
    var s = data || {};
    s.k = k;
    G.stepSeq = (G.stepSeq || 0) + 1;
    s.n = G.stepSeq;
    G.step = s;
    G.endsAt = secs ? now() + secs * 1000 : 0;
    G.total = secs ? secs * 1000 : 0;
    G.paused = false;
    G.pick = {};
    closeNext();
    changed();
  }
  function advance() {
    var nx = G.q.shift();
    if (!nx) { return; }
    if (typeof nx === 'string') { nx = { k: nx }; }
    (START[nx.k] || function () { advance(); })(nx);
  }
  function remaining() { var R = G.R; return R ? Math.max(0, R.votes - R.done) : 0; }
  function replan() {
    var R = G.R, Ex = E();
    if (!R) { return; }
    R.votes = R.done + (B.plan(Ex.inside.length, Ex.places, Ex.round)[0] || 0);
    if (Ex.round >= B.ROUNDS) { R.votes = R.done + Math.max(0, Ex.inside.length - Ex.places); }
  }
  function announce(title, text, kind) { G.ann = { title: title, text: text || '', kind: kind || '', until: now() + 5200, n: (G.ann ? G.ann.n : 0) + 1 }; }
  function log(text) { (G.log = G.log || []).push({ r: E().round, t: text }); }

  function startGame() {
    var list = players(), n = list.length;
    if (A.cfg.humanHost && role && !role.id()) { TV.sfx('bad'); TV.toast(L('Выберите ведущего — или выключите «Ведущий-человек» в настройках', 'Choose a host — or switch off “Human host” in the settings'), 3500); return false; }
    if (n < B.MIN) { TV.sfx('bad'); TV.toast(L('Нужно хотя бы ', 'You need at least ') + B.MIN + L(' игрока — сейчас ', ' players — now ') + n); return false; }
    if (n > B.MAX) { TV.sfx('bad'); TV.toast(L('Не больше ', 'No more than ') + B.MAX + L(' игроков', ' players')); return false; }
    var ids = list.map(function (e) { return e.id; });
    G.hostId = A.cfg.humanHost && role ? role.id() : null;
    if (role) { role.close(); }
    G.world = A.world;
    G.started = true; G.phase = 'game';
    G.opts = JSON.parse(JSON.stringify(A.cfg));
    if (G.world === 'office' && G.opts.mode === 'rebirth') { G.opts.mode = 'story'; }
    G.E = B.newGame(G.world, ids, G.opts, SESSION + ':' + now());
    G.log = []; G.bets = {}; G.court = {}; G.speech = {}; G.outq = {}; G.msg = {}; G.ann = null; G.F = null; G.floor = null;
    G.sbets = {}; G.sfav = {}; G.override = {};
    G.games = (G.games || 0) + 1;
    G.q = [];
    cur = {};
    setStep('deal', { ready: {} }, 0);
    A.cue('round');
    return true;
  }
  A.party.start = startGame;

  function startRound() {
    var Ex = E();
    Ex.round++;
    G.R = { k: Ex.round, votes: 0, done: 0, mods: { double: {}, shield: {}, immune: {}, gag: {}, bribe: {} }, decree: null };
    replan();
    G.q = ['banner'];
    if (Ex.round >= 2 && Ex.events.length >= Ex.round - 1) { G.q.push(hostId() ? 'hostevent' : 'event'); }
    G.q.push('room');
    if (Ex.threatsOpen < Ex.threats.length) { G.q.push('threat'); }
    if (polis() && Ex.regime === 'tyranny' && Ex.tyrant && isIn(Ex.tyrant)) { G.q.push('decree'); }
    G.q.push('turns', 'votes', 'roundend');
    advance();
  }
  function runEvent(ev) {
    if (ev.kind === 'ev') {
      var d = W().eventBy[ev.id], res = B.resolveEffects(E(), d.eff, rng('ev'));
      afterEffects(res);
      setStep('event', { id: ev.id, res: res }, 9);
    } else {
      setStep('dilemma', { id: ev.id, votes: {} }, 35);
    }
    A.cue('event');
  }
  var START = {
    banner: function () { setStep('banner', {}, 5); A.cue('round'); },
    event: function () { var ev = E().events[E().round - 2]; if (!ev) { advance(); return; } runEvent(ev); },
    hostevent: function () {
      /* the human host picks: the planned event, two other dilemmas, or an event of their own */
      var Ex = E(), Wd = W(), used = {}, r = rng('hostev');
      Ex.events.forEach(function (e) { used[e.id] = 1; });
      var extra = B.shuffle(Wd.dilemmas.filter(function (d) { return !used[d.id]; }), r).slice(0, 2).map(function (d) { return { kind: 'dil', id: d.id }; });
      var planned = Ex.events[Ex.round - 2];
      setStep('hostevent', { opts: (planned ? [planned] : []).concat(extra) }, 40);
    },
    room: function () {
      var Ex = E();
      if (Ex.roomsOpen >= Ex.rooms.length) { advance(); return; }
      var id = Ex.rooms[Ex.roomsOpen], e = B.effects(W().roomBy[id].eff, W().meters);
      Ex.roomsOpen++;
      B.applyMeters(Ex, W(), e.meters);
      if (e.place) { Ex.places = Math.max(1, Ex.places + e.place); replan(); }
      setStep('room', { id: id, meters: e.meters, place: e.place }, 7);
      A.cue('reveal');
    },
    threat: function () {
      var Ex = E();
      if (Ex.threatsOpen >= Ex.threats.length) { advance(); return; }
      var id = Ex.threats[Ex.threatsOpen];
      Ex.threatsOpen++;
      setStep('threat', { id: id }, 8);
      A.cue('threat');
    },
    decree: function () { setStep('decree', { pid: E().tyrant, choice: null }, 30); },
    turns: function () {
      var Ex = E(), live = Ex.seats.filter(function (p) { return isIn(p); }), s = (Ex.round - 1) % Math.max(1, live.length);
      var order = live.slice(s).concat(live.slice(0, s));
      if (polis() && Ex.regime === 'demo') { order = B.shuffle(live, rng('sortition')); }
      if (!order.length) { advance(); return; }
      setStep('turn', { order: order, i: 0, stage: 'choose', cat: null, lot: polis() && Ex.regime === 'demo' }, CHOOSE_SECS);
    },
    votes: function () {
      if (remaining() > 0 && E().inside.length > E().places) { setStep('discuss', { ready: {} }, G.opts.discuss); }
      else { advance(); }
    },
    roundend: function () { roundEnd(); },
    regime: function (x) { setStep('regime', x.d, 9); A.cue('threat'); },
    plot: function (x) { setStep('plot', x.d, 8); A.cue('out'); },
    next: function () { startRound(); },
    finale: function () { startFinale(); },
    revote: function (x) { startVote(x.c, true); },
    freveal: function () {
      var Ex = E();
      Ex.inside.forEach(function (p) { W().cats.forEach(function (c) { Ex.chars[p].open[c] = true; }); });
      setStep('freveal', {}, 12);
      A.cue('reveal');
    },
    perks: function () { var F0 = B.finale(E(), null, {}); setStep('perks', { perks: F0.perks, crowd: F0.crowd }, 11); A.cue('ok'); },
    court: function (x) { G.court[x.t] = G.court[x.t] || {}; G.courtDone = {}; setStep('court', { t: x.t }, COURT_SECS); },
    tres: function (x) {
      var F = computeFinale();
      setStep('tres', { t: x.t, res: F.threats[x.t] }, hostId() ? 30 : 9);
      A.cue(F.threats[x.t].ok ? 'ok' : 'out');
    },
    outsideq: function () { setStep('outsideq', { votes: {} }, 25); },
    speech: function () { setStep('speech', { votes: {} }, 30); },
    epilogue: function () { G.F = computeFinale(); setStep('epi', { i: 0 }, 12); A.cue('reveal'); }
  };
  var END = {
    deal: function () { startRound(); },
    hostevent: function () { var s = G.step; if (s.custom) { setStep('custom', { text: s.custom }, 0); return; } runEvent(s.opts[s.pick || 0] || s.opts[0]); },
    custom: function () { advance(); },
    dilemma: function () {
      var s = G.step, d = W().dilBy[s.id], counts = d.opts.map(function () { return 0; }), k;
      for (k in s.votes) { if (s.votes.hasOwnProperty(k)) { counts[s.votes[k]]++; } }
      var best = Math.max.apply(null, counts), top = [];
      counts.forEach(function (c, i) { if (c === best) { top.push(i); } });
      var pick = top[Math.floor(rng('dil')() * top.length)];
      var res = B.dilemmaOption(E(), s.id, pick, rng('dilres'));
      afterEffects(res);
      log(L('Событие «', 'Event “') + L(d.ru, d.en) + L('»: ', '”: ') + res.label);
      setStep('eventres', { id: s.id, pick: pick, counts: counts, res: res }, 10);
      A.cue(res.good ? 'ok' : 'out');
    },
    decree: function () {
      var s = G.step;
      if (!s.choice) { s.choice = 'none'; }
      if (s.choice === 'exile' && s.target && isIn(s.target)) {
        B.expel(E(), s.target); G.R.done++;
        log(nm(s.pid) + L(' изгоняет без суда: ', ' exiles without trial: ') + nm(s.target));
        betsFor(s.target);
      }
      if (s.choice === 'pardon' && s.target) { G.R.mods.immune[s.target] = 1; }
      if (s.choice === 'veto') { G.R.decree = 'veto'; }
      setStep('decreeres', { choice: s.choice, target: s.target || null, pid: s.pid }, 7);
      A.cue(s.choice === 'exile' ? 'out' : 'event');
    },
    turn: function () { var s = G.step; if (s.stage === 'choose') { revealFor(s.order[s.i], null); return; } nextTurn(); },
    discuss: function () { startVote(E().inside.slice(), false); },
    vote: function () { closeVote(); },
    result: function () { afterResult(); },
    defense: function () {
      var s = G.step;
      if (s.i + 1 < s.ids.length) { s.i++; G.endsAt = now() + DEFENSE_SECS * 1000; G.total = DEFENSE_SECS * 1000; changed(); return; }
      startVote(s.ids, true);
    },
    philo: function () { var s = G.step; toAfter(s.pick && s.ids.indexOf(s.pick) >= 0 ? s.pick : s.ids[Math.floor(rng('philo')() * s.ids.length)]); },
    lot: function () { toAfter(G.step.pick); },
    after: function () { expelNow(); },
    dossier: function () { G.R.done++; G.q.unshift('votes'); advance(); },
    epi: function () {
      var s = G.step;
      if (s.i + 1 < G.F.chapters.length) { s.i++; G.endsAt = now() + 12000; G.total = 12000; A.cue('reveal'); closeNext(); changed(); return; }
      finish();
    }
  };
  function afterEffects(res) {
    for (var i = 0; i < res.acts.length; i++) {
      var a = res.acts[i];
      if (a.kind === 'place') { replan(); }
      if (a.kind === 'hemlock') { G.R.done++; betsFor(a.pid); replan(); }
      if (a.kind === 'decline' || a.kind === 'restore') { G.q.unshift({ k: 'regime', d: { from: a.from, to: a.to, why: a.kind, pid: a.pid || null } }); }
    }
  }

  /* -------------------------------------------------------------- turns */
  function hiddenCats(pid) { var c = E().chars[pid]; return W().cats.filter(function (k) { return !c.open[k]; }); }
  function allowedReveal(pid) { var hid = hiddenCats(pid); return E().round === 1 && hid.indexOf('prof') >= 0 ? ['prof'] : hid; }
  function revealFor(pid, cat) {
    var s = G.step;
    if (s.k !== 'turn' || s.stage !== 'choose' || s.order[s.i] !== pid) { return; }
    var ok = allowedReveal(pid);
    s.stage = 'speak'; s.cat = null;
    if (ok.length) {
      if (!cat || ok.indexOf(cat) < 0) { cat = ok[Math.floor(rng('auto')() * ok.length)]; s.auto = true; }
      E().chars[pid].open[cat] = true;
      s.cat = cat;
      A.cue('reveal');
    }
    G.endsAt = now() + G.opts.speech * 1000; G.total = G.opts.speech * 1000;
    changed();
  }
  function nextTurn() {
    var s = G.step;
    s.i++;
    while (s.i < s.order.length && !isIn(s.order[s.i])) { s.i++; }
    if (s.i >= s.order.length) { advance(); return; }
    s.stage = 'choose'; s.cat = null; s.auto = false;
    G.endsAt = now() + CHOOSE_SECS * 1000; G.total = CHOOSE_SECS * 1000;
    changed();
  }

  /* -------------------------------------------------------------- votes */
  function startVote(cands, revote) {
    var R = G.R, imm = R.mods.immune;
    var list = cands.filter(function (p) { return isIn(p) && !imm[p]; });
    if (!list.length) { list = cands.filter(isIn); }
    G.V = { cands: list, voters: voters(), votes: {}, mods: R.mods, revote: !!revote,
            skipAllowed: !!(G.opts.skip && E().round < B.ROUNDS && !revote), open: !!R.openvote };
    setStep('vote', {}, VOTE_SECS);
    A.cue('vote');
  }
  function voteDone() { var V = G.V; return V.voters.every(function (p) { return V.votes[p] !== undefined || !inGame(p) || G.players[p].gone || V.mods.gag[p]; }); }
  function closeVote() {
    var res = B.count(E(), G.V), k;
    for (k in res.by) { if (res.by.hasOwnProperty(k) && res.by[k].length) { E().gotVotes = E().gotVotes || {}; E().gotVotes[k] = true; } }
    G.lastRes = res;
    setStep('result', { res: res, open: G.V.open, rule: res.kind === 'tie' ? B.tieRule(E(), G.V.revote) : null }, 9);
    A.cue('vote');
  }
  function afterResult() {
    var res = G.step.res, R = G.R;
    if (res.kind === 'skip') { R.done++; log(L('Голосование пропущено', 'The vote was skipped')); G.q.unshift('votes'); advance(); return; }
    if (res.kind === 'out') { toAfter(res.ids[0]); return; }
    var ids = res.kind === 'tie' ? res.ids : G.V.cands.slice();
    var rule = res.kind === 'tie' ? B.tieRule(E(), G.V.revote) : 'lot';
    if (rule === 'revote') { setStep('defense', { ids: ids, i: 0 }, DEFENSE_SECS); return; }
    if (rule === 'philo') {
      var ph = E().inside.filter(function (p) { return B.isPhilosopher(E(), p) && ids.indexOf(p) < 0; })[0] || E().inside.filter(function (p) { return B.isPhilosopher(E(), p); })[0];
      setStep('philo', { ids: ids, by: ph, pick: null }, 30); return;
    }
    var who = rule === 'poorer' || rule === 'weaker' ? B.breakTie(E(), ids, rule, rng('tie')) : ids[Math.floor(rng('lot')() * ids.length)];
    setStep('lot', { ids: ids, pick: who, rule: rule }, 6);
    A.cue('vote');
  }
  function toAfter(pid) {
    var R = G.R;
    if (R.decree === 'veto') {
      R.decree = 'vetoed'; R.done++;
      announce(L('Указ тирана', 'The tyrant\'s decree'), L('Вето: ', 'Veto: ') + nm(pid) + L(' остаётся в городе.', ' stays in the city.'), 'regime');
      log(L('Тиран наложил вето на изгнание: ', 'The tyrant vetoed the exile of ') + nm(pid));
      G.q.unshift('votes'); advance(); return;
    }
    setStep('after', { pid: pid }, AFTER_SECS);
  }
  function expelNow() {
    var pid = G.step.pid;
    if (G.step.revote) { advance(); return; }
    if (!pid || !isIn(pid)) { G.R.done++; G.q.unshift('votes'); advance(); return; }
    B.expel(E(), pid);
    if (!E().firstOut) { E().firstOut = { pid: pid, voters: G.lastRes && G.lastRes.by[pid] ? G.lastRes.by[pid].slice() : [] }; }
    log(w('expelledLog') + nm(pid));
    betsFor(pid);
    setStep('dossier', { pid: pid }, 12);
    A.cue('out');
  }
  function betsFor(pid) { G.bets[pid] = G.bets[pid] || { stage: 'survive' }; }

  /* -------------------------------------------------------------- round end (Polis) */
  function roundEnd() {
    var Ex = E(), r = rng('roundend');
    G.q = [];
    if (polis()) {
      var pl = B.plot(Ex, r);
      if (pl && pl.kind === 'fall') {
        B.expel(Ex, pl.tyrant); betsFor(pl.tyrant);
        Ex.regime = 'demo'; Ex.regimeLog.push('demo');
        log(L('Тиран свергнут: ', 'The tyrant is overthrown: ') + nm(pl.tyrant));
        G.q.push({ k: 'plot', d: { kind: 'fall', pid: pl.tyrant, n: pl.plotters.length } });
        G.q.push({ k: 'regime', d: { from: 'tyranny', to: 'demo', why: 'fall' } });
      } else if (pl && pl.kind === 'found') {
        B.expel(Ex, pl.victim); betsFor(pl.victim);
        Ex.conspiracy = {};
        log(L('Заговор раскрыт, изгнан: ', 'The plot was uncovered; exiled: ') + nm(pl.victim));
        G.q.push({ k: 'plot', d: { kind: 'found', pid: pl.victim } });
      }
      if ((Ex.round === 2 || Ex.round === 4) && B.declineCheck(Ex, r)) {
        var dc = B.decline(Ex);
        if (dc) { var t = Ex.regime === 'tyranny' ? B.crown(Ex, W(), r) : null; G.q.push({ k: 'regime', d: { from: dc.from, to: dc.to, why: 'souls', pid: t } }); }
      }
    }
    G.q.push(Ex.round >= B.ROUNDS ? 'finale' : 'next');
    advance();
  }

  /* -------------------------------------------------------------- finale */
  function startFinale() {
    var Ex = E();
    G.q = ['freveal', 'perks'];
    for (var t = 0; t < Ex.threats.length; t++) {
      if (G.opts.court && Ex.inside.length) { G.q.push({ k: 'court', t: t }); }
      G.q.push({ k: 'tres', t: t });
    }
    if (G.opts.outside && Ex.outList.some(function (p) { return !Ex.left[p]; })) { G.q.push('outsideq'); }
    G.q.push('speech', 'epilogue');
    advance();
  }
  function courtAgg() {
    var out = {}, Ex = E();
    for (var t = 0; t < Ex.threats.length; t++) {
      var tid = Ex.threats[t], c = G.court[t];
      if (!c) { continue; }
      out[tid] = {};
      for (var p in c) {
        if (!c.hasOwnProperty(p)) { continue; }
        var up = 0, down = 0, v;
        for (v in c[p]) { if (c[p].hasOwnProperty(v)) { if (c[p][v] === 'up') { up++; } else if (c[p][v] === 'down') { down++; } } }
        out[tid][p] = { up: up, down: down };
      }
    }
    return out;
  }
  function computeFinale() {
    var k, outC = { storm: 0, camp: 0 }, sp = {}, bets = {}, oq = G.outq || {};
    for (k in oq) { if (oq.hasOwnProperty(k)) { outC[oq[k]]++; } }
    for (k in (G.speech || {})) { if (G.speech.hasOwnProperty(k)) { sp[G.speech[k]] = (sp[G.speech[k]] || 0) + 1; } }
    for (k in G.bets) { if (G.bets.hasOwnProperty(k)) { bets[k] = { survive: G.bets[k].survive || null, useful: G.bets[k].useful || null }; } }
    return B.finale(E(), G.opts.court ? courtAgg() : null, { outsideChoice: outC.storm > outC.camp ? 'storm' : 'camp', speech: sp, bets: bets, sbets: G.sbets, sfav: G.sfav, override: G.override });
  }
  function finish() {
    var F = G.F || computeFinale();
    G.F = F; G.phase = 'end'; G.endsAt = 0;
    closeNext();
    var st = TV.store.get('stats', {}) || {}, s = st[G.world] = st[G.world] || {};
    s.games = (s.games || 0) + 1;
    if (F.alive) { s.alive = (s.alive || 0) + 1; } else { s.fall = (s.fall || 0) + 1; }
    TV.store.set('stats', st);
    A.cue(F.alive ? 'ok' : 'out');
    changed();
    var c = TV.current();
    if (c && (c.name === 'game' || c.name === 'recap' || c.name === 'kick')) { TV.replace('final'); }
  }
  A.party.finish = function () { if (!G || !G.E) { return; } G.F = computeFinale(); finish(); };

  /* -------------------------------------------------------------- special cards from phones */
  function spPhase() {
    var k = G.step ? G.step.k : '';
    if (k === 'turn' || k === 'banner' || k === 'room' || k === 'threat' || k === 'event' || k === 'eventres' || k === 'decreeres' || k === 'custom') { return 'turn'; }
    if (k === 'discuss') { return 'discuss'; }
    if (k === 'after') { return 'after'; }
    return 'none';
  }
  function playSpecial(pid, i, args) {
    var Ex = E(), sp = Ex.chars[pid].sp[i], d = sp && W().specBy[sp.id];
    if (!d || !B.canPlay(Ex, pid, sp, spPhase())) { return; }
    var res = B.play(Ex, pid, i, args || {}, rng('sp' + pid + i));
    if (!res.ok) { G.msg[pid] = { title: L('Не получилось', 'That didn\'t work'), text: L('Карту нельзя сыграть так. Попробуй по-другому.', 'The card can\'t be played like that. Try another way.') }; return; }
    var name = L(d.ru, d.en), t = res.target ? nm(res.target) : '', R = G.R, s = G.step;
    var catN = res.cat ? B.catName(W(), res.cat === 'fact' ? 'fact1' : res.cat)[0] : '';
    var text = '';
    switch (res.eff) {
      case 'swap': text = nm(pid) + L(' и ', ' and ') + t + L(' меняются: ', ' swap: ') + catN; break;
      case 'peek': text = nm(pid) + L(' тайно смотрит карту игрока ', ' secretly looks at a card of ') + t; G.msg[pid] = { title: t + ' · ' + catN, text: res.priv }; break;
      case 'expose': text = t + ' · ' + catN + ': ' + B.cardLine(Ex, res.target, res.cat); break;
      case 'double': R.mods.double[pid] = 1; text = nm(pid) + L(': голос считается за два', ': their vote counts twice'); break;
      case 'shield': R.mods.shield[pid] = (R.mods.shield[pid] || 0) + 1; text = nm(pid) + L(' под защитой: один голос против не засчитают', ' is protected: one vote against them won\'t count'); break;
      case 'immune': R.mods.immune[res.target] = 1; text = (res.target === pid ? nm(pid) : t) + L(': в этот раз голосовать против нельзя', ': can\'t be voted against this time'); break;
      case 'gag': R.mods.gag[res.target] = 1; text = t + L(' в этот раз не голосует', ' doesn\'t vote this time'); break;
      case 'bribe': R.mods.bribe[res.target] = pid; text = nm(pid) + L(' подкупает игрока ', ' bribes ') + t; break;
      case 'openvote': R.openvote = true; text = L('Голосование будет открытым', 'The vote will be open'); break;
      case 'novote': R.votes = R.done; text = L('В этом раунде голосования не будет', 'There is no vote this round'); if (s.k === 'discuss') { G.endsAt = now() + 3000; } break;
      case 'floor': G.floor = { pid: pid, until: now() + 30000 }; if (G.endsAt) { G.endsAt += 30000; G.total += 30000; } text = nm(pid) + L(' берёт слово на 30 секунд', ' takes the floor for 30 seconds'); break;
      case 'steal': text = nm(pid) + L(' забирает у игрока ', ' takes from ') + t + ': ' + catN; break;
      case 'cure': text = t + L(': исцеление', ': cured'); break;
      case 'reroll': case 'rerollother': text = (res.eff === 'reroll' ? nm(pid) : t) + L(': новая карта — ', ': a new card — ') + catN; break;
      case 'chaos': text = L('Все передают соседу: ', 'Everyone passes on: ') + catN; break;
      case 'revealall': text = L('Все открывают: ', 'Everyone reveals: ') + catN; break;
      case 'place': replan(); text = w('places') + Ex.places; break;
      case 'younger': text = t + L(' молодеет на 15 лет', ' becomes 15 years younger'); break;
      case 'fertile': text = t + L(' снова может иметь детей', ' can have children again'); break;
      case 'nextroom':
        var id = Ex.rooms[Ex.roomsOpen], e = B.effects(W().roomBy[id].eff, W().meters);
        Ex.roomsOpen++; B.applyMeters(Ex, W(), e.meters);
        if (e.place) { Ex.places = Math.max(1, Ex.places + e.place); replan(); }
        text = L(W().roomBy[id].ru, W().roomBy[id].en) + (B.deltaText(W(), e.meters) ? ': ' + B.deltaText(W(), e.meters) : ''); break;
      case 'threatpeek': text = nm(pid) + L(' тайно узнаёт, что придёт следующим', ' secretly learns what comes next'); G.msg[pid] = { title: name, text: res.priv }; break;
      case 'meter': text = B.deltaText(W(), res.meters); break;
      case 'newbag': text = nm(pid) + L(': новая карта — ', ': a new card — ') + catN; break;
      case 'soulup': case 'souldown': text = t + (res.shift ? (res.eff === 'soulup' ? L(': душа становится лучше', ': their soul improves') : L(': душа портится', ': their soul is corrupted')) : L(': душа не меняется', ': their soul stays the same')); break;
      case 'decline': text = res.regime ? L('Упадок правления!', 'The government declines!') : L('Ниже падать некуда', 'It can\'t sink any lower'); if (res.regime) { G.q.unshift({ k: 'regime', d: { from: res.regime.from, to: res.regime.to, why: 'card', pid: res.tyrant || null } }); } break;
      case 'restore': text = L('Царь-философ возвращает аристократию', 'A philosopher-king restores aristocracy'); G.q.unshift({ k: 'regime', d: { from: res.regime.from, to: 'aristo', why: 'restore', pid: res.regime.by } }); break;
      case 'exile':
        B.expel(Ex, res.target); R.done++; replan(); betsFor(res.target);
        text = t + L(': изгнание без суда', ': exiled without trial'); log(text);
        if (s.k === 'discuss' && remaining() <= 0) { G.endsAt = now() + 3000; }
        break;
      case 'veto':
        if (s.k === 'after') { text = nm(pid) + L(' накладывает вето: ', ' vetoes it: ') + nm(s.pid) + L(' остаётся', ' stays'); log(text); s.pid = null; G.endsAt = now() + 2500; }
        break;
      case 'revote':
        if (s.k === 'after') { text = L('Пересчёт! Голосуем заново', 'Recount! We vote again'); G.q.unshift({ k: 'revote', c: G.V.cands }); s.revote = true; s.pid = null; G.endsAt = now() + 2500; }
        break;
      case 'changemind': G.pick[pid] = { mind: true, page: 0 }; text = nm(pid) + L(' меняет свой голос…', ' is moving their vote…'); break;
      case 'sacrifice':
        if (s.k === 'after') { text = nm(pid) + L(' уходит вместо игрока ', ' leaves instead of ') + nm(s.pid); log(text); s.pid = pid; G.endsAt = now() + 2500; }
        break;
    }
    announce(name, text, 'special');
    A.cue('event');
  }
  function changeMind(pid, target) {
    var s = G.step;
    if (s.k !== 'after' || !G.V || G.V.cands.indexOf(target) < 0 || target === pid) { return; }
    G.V.votes[pid] = target;
    var res = B.count(E(), G.V), out = res.kind === 'out' ? res.ids[0] : null;
    G.lastRes = res;
    if (out && out !== s.pid) { announce(L('Пересчёт', 'Recount'), L('Теперь больше всех голосов у игрока ', 'Now the most votes go to ') + nm(out), 'special'); s.pid = out; }
    else if (!out) { s.pid = res.ids.length ? res.ids[Math.floor(rng('mind')() * res.ids.length)] : s.pid; announce(L('Пересчёт', 'Recount'), L('Теперь ничья — жребий: ', 'Now it\'s a tie — the lot picks ') + nm(s.pid), 'special'); }
    else { announce(L('Пересчёт', 'Recount'), L('Итог не изменился', 'The result is the same'), 'special'); }
    G.endsAt = Math.max(G.endsAt, now() + 4000);
  }

  /* -------------------------------------------------------------- phone views */
  function header() {
    if (!G || !G.started || G.phase === 'lobby') { return A.title(G && G.world); }
    if (G.phase === 'end') { return L('Итоги', 'Results'); }
    return E() && E().round ? L('Раунд ', 'Round ') + E().round + L(' из 5', ' of 5') : A.title(G.world);
  }
  function page(list, pg, extra) {
    var per = list.length + (extra ? 1 : 0) <= 8 ? list.length : 6;
    var pages = Math.max(1, Math.ceil(list.length / Math.max(1, per)));
    pg = ((pg | 0) % pages + pages) % pages;
    var opts = list.slice(pg * per, pg * per + per);
    if (pages > 1) { opts.push({ id: 'more', text: L('Ещё ▶ (', 'More ▶ (') + (pg + 1) + L(' из ', ' of ') + pages + ')', color: 'gray' }); }
    if (extra) { opts.push(extra); }
    return { options: opts, page: pg, pages: pages };
  }
  function plist(ids) { return ids.map(function (p) { return { id: 'P:' + p, text: nm(p) }; }); }
  function left() { return Math.max(3, Math.round((G.endsAt - now()) / 1000)); }
  function whenText(d) {
    return { any: L('Когда: в любой момент между голосованиями', 'When: any time outside the votes'), vote: L('Когда: во время обсуждения, перед голосованием', 'When: during the discussion, before the vote'),
             after: L('Когда: сразу после итогов голосования', 'When: right after the vote result') }[d.when];
  }
  function tip(pid) { var list = A.tips(G.world), i = (seatOf(pid) + (E() ? E().round : 0)) % list.length; return list[i]; }
  function handView(pid) {
    var Ex = E(), c = Ex.chars[pid], Wd = W(), s = G.step || {}, phase = spPhase(), cards = [], acts = [];
    var mine = s.k === 'turn' && s.order[s.i] === pid, out = !isIn(pid);
    var canReveal = mine && s.stage === 'choose' ? allowedReveal(pid) : [];
    var start = null;
    Wd.cats.forEach(function (cat) {
      var t = B.cardText(Ex, pid, cat), open = !!c.open[cat], hot = canReveal.indexOf(cat) >= 0;
      var card = { id: 'c:' + cat, kicker: t.kicker, title: t.title, text: t.text, note: t.note, short: t.short,
                   badge: open ? L('открыта', 'open') : L('скрыта', 'hidden'), state: open ? 'open' : (hot ? 'hot' : 'hidden') };
      if (hot) { card.actions = [{ id: 'reveal', text: L('Открыть эту карту', 'Reveal this card'), color: 'green' }]; if (!start) { start = card.id; } }
      cards.push(card);
    });
    if (polis()) {
      var rg = Wd.regBy[Ex.regime];
      cards.push({ id: 'r', kicker: L('Правление', 'Government'), title: L(rg.ru, rg.en), text: L(rg.rru, rg.ren), note: L(rg.gru, rg.gen), short: L('Прав', 'Gov'), badge: L('для всех', 'public'), state: 'open' });
      if (Ex.regime === 'tyranny' && Ex.tyrant) {
        if (pid === Ex.tyrant) { cards.push({ id: 'k', kicker: L('Тирания', 'Tyranny'), title: L('Ты — тиран', 'You are the tyrant'), text: L('Раз в раунд — указ. Береги власть: против тебя может зреть заговор.', 'One decree a round. Guard your power: a plot may be brewing against you.'), short: L('Тиран', 'Tyrant'), state: 'hot', badge: L('тайно', 'secret') }); }
        else if (!out) {
          var inPlot = !!Ex.conspiracy[pid];
          cards.push({ id: 'k', kicker: L('Заговор', 'Conspiracy'), title: inPlot ? L('Ты в заговоре', 'You are in the plot') : L('Заговор против тирана', 'A plot against the tyrant'),
                       text: L('Когда в заговоре половина граждан, тиран свергнут. Но заговор могут раскрыть — и тогда кого-то из вас изгонят.', 'When half the citizens are in the plot, the tyrant falls. But the plot can be uncovered — and then one of you is exiled.'),
                       short: L('Заг', 'Plot'), state: inPlot ? 'hot' : 'hidden', badge: L('тайно', 'secret'),
                       actions: [inPlot ? { id: 'leave', text: L('Выйти из заговора', 'Leave the plot'), color: 'gray' } : { id: 'join', text: L('Вступить в заговор', 'Join the plot'), color: 'red' }] });
        }
      }
    }
    c.sp.forEach(function (sp, i) {
      var d = Wd.specBy[sp.id], can = !out && !sp.used && B.canPlay(Ex, pid, sp, phase);
      var card = { id: 's:' + i, kicker: L('Особая карта', 'Special card'), title: L(d.ru, d.en), text: L(d.tru, d.ten), note: whenText(d), short: '★' + (i + 1),
                   badge: sp.used ? L('сыграна', 'played') : (can ? L('можно сейчас', 'playable now') : ''), state: sp.used ? 'used' : (can ? 'hot' : 'hidden') };
      if (can) { card.actions = [{ id: 'play', text: L('Сыграть', 'Play it'), color: 'purple' }]; }
      cards.push(card);
    });
    c.sab.forEach(function (sb, i) {
      var d = Wd.sabBy[sb.id], can = !sb.used && phase !== 'none';
      cards.push({ id: 'x:' + i, kicker: L('Диверсия — тайно', 'Sabotage — secret'), title: L(d.ru, d.en), text: L(d.tru, d.ten), note: L('Телевизор скажет только, что что-то случилось. Никто не узнает, что это ты.', 'The TV will only say that something happened. Nobody will know it was you.'),
                   short: '✕', badge: sb.used ? L('сделано', 'done') : '', state: sb.used ? 'used' : 'hidden', actions: can ? [{ id: 'play', text: L('Устроить диверсию', 'Sabotage'), color: 'red' }] : null });
    });
    if (c.traitor) {
      cards.push({ id: 'g', kicker: L('Тайная роль', 'Secret role'), title: w('traitorYou'), text: w('traitorGoal'), short: '?', state: 'hot', badge: L('тайно', 'secret') });
    } else if (c.goal) {
      cards.push({ id: 'g', kicker: L('Тайная цель', 'Secret goal'), title: B.goalText(Ex, pid, nm), text: L('Если получится — бонус в финале. Никому не говори.', 'Pull it off for a bonus in the finale. Tell no one.'), short: L('Цель', 'Goal'), state: 'hidden', badge: L('тайно', 'secret') });
    }
    if (out && G.opts.outside) {
      cards.unshift({ id: 'o', kicker: w('outsideCap'), title: w('outsideYou'), text: w('outsideCard'), short: L('Снар', 'Out'), state: 'hot', badge: w('outsideLow') });
      start = start || 'o';
    }
    var v = { type: 'hand', skin: A.skin(G.world), repeat: true, cards: cards, tip: tip(pid) };
    if (s.k === 'deal') {
      v.title = w('char');
      v.text = s.ready[pid] ? L('Готово. Ждём остальных.', 'Done. Waiting for the others.') : L('Пролистай карты. Никому не показывай!', 'Swipe through your cards. Show nobody!');
      if (!s.ready[pid]) { acts.push({ id: 'gotit', text: L('Запомнил(а) — начинаем', 'Got it — let\'s start'), color: 'green' }); }
    } else if (mine && s.stage === 'choose') {
      v.title = L('Твой ход', 'Your turn');
      v.text = Ex.round === 1 ? w('round1') : L('Выбери карту и открой её всем.', 'Pick a card and reveal it to everyone.');
      v.start = start;
    } else if (mine && s.stage === 'speak') {
      v.title = L('Твоя речь', 'Your speech');
      v.text = L('Говори — все слушают. Почему ты нужен?', 'Speak — everyone is listening. Why are you needed?');
      acts.push({ id: 'done', text: L('Закончить речь', 'End my speech'), color: 'blue' });
    } else if (s.k === 'discuss') {
      v.title = L('Обсуждение', 'Discussion');
      v.text = L('Спорьте! Карты голосования играются сейчас.', 'Argue! Vote cards are played now.');
      acts.push(s.ready[pid] ? { id: 'unready', text: L('Ещё не готов(а)', 'Not ready yet'), color: 'gray' } : { id: 'ready', text: L('Готов(а) голосовать', 'Ready to vote'), color: 'green' });
    } else if (s.k === 'after') {
      v.title = L('Итог голосования', 'The result');
      v.text = s.pid ? nm(s.pid) + L(' уходит… если никто не вмешается.', ' is leaving… unless someone steps in.') : L('Смотри на телевизор.', 'Watch the TV.');
    } else if (out) {
      v.title = w('outsideYou');
      v.text = L('Твои карты открыты всем. Голосуй и спорь — это всё ещё твоя игра.', 'Your cards are open to all. Vote and argue — it\'s still your game.');
    } else {
      v.title = w('char');
      v.text = s.k === 'turn' ? L('Сейчас говорит ', 'Now speaking: ') + nm(s.order[s.i]) : L('Смотри на телевизор.', 'Watch the TV.');
    }
    if (acts.length) { v.actions = acts; }
    return { view: v, kind: 'hand' };
  }
  function choiceView(kind, title, text, options, secs, meta, repeat) {
    var v = { type: 'choice', title: title, text: text, options: options };
    if (secs) { v.timer = { seconds: secs }; }
    if (repeat) { v.repeat = true; }
    return { view: v, kind: kind, meta: meta || {} };
  }
  function msg(title, text, state, icon) { return { view: { type: 'message', title: title, text: text, state: state || 'neutral', icon: icon || '' }, kind: 'msg' }; }
  function pickView(pid) {
    var pk = G.pick[pid], Ex = E();
    if (pk.mind) {
      var pg0 = page(plist(G.V ? G.V.cands.filter(function (p) { return p !== pid; }) : []), pk.page, { id: 'cancel', text: L('Отмена', 'Cancel'), color: 'gray' });
      return choiceView('pick', L('Я передумал', 'Changed my mind'), L('За кого теперь твой голос?', 'Who gets your vote now?'), pg0.options, 0, { page: pg0.page });
    }
    var d = W().specBy[Ex.chars[pid].sp[pk.i].id];
    if (pk.stage === 'player') {
      var pg = page(plist(B.targetsFor(Ex, pid, d)), pk.page, { id: 'cancel', text: L('Отмена', 'Cancel'), color: 'gray' });
      return choiceView('pick', L(d.ru, d.en), L('Выбери игрока.', 'Choose a player.'), pg.options, 0, { page: pg.page });
    }
    var cats = B.catsFor(Ex, pid, d, d.tgt === 'owncat' ? pid : pk.target);
    var opts = cats.slice(0, 7).map(function (k) { return { id: 'C:' + k, text: B.catName(W(), k)[0] + (k === 'fact1' ? ' 1' : (k === 'fact2' ? ' 2' : '')) }; });
    opts.push({ id: 'cancel', text: L('Отмена', 'Cancel'), color: 'gray' });
    return choiceView('pick', L(d.ru, d.en), (pk.target && pk.target !== pid ? nm(pk.target) + ': ' : '') + L('выбери категорию.', 'choose a category.'), opts, 0, {});
  }
  function viewFor(pid) {
    var e = G.players[pid];
    if (!G.started || G.phase === 'lobby') {
      if (role && role.isOpen() && role.id() === pid) { return hostLobbyView(pid); }
      return choiceView('lobby', e && e.watch ? L('Ты зритель', 'You\'re a spectator') : L('Ты в игре', 'You\'re playing'),
        L('Ждём остальных. ', 'Waiting for the others. ') + A.optsSummary(), [e && e.watch ? { id: 'play', text: L('Хочу играть', 'I want to play'), color: 'green' } : { id: 'watch', text: L('Хочу только смотреть', 'I only want to watch'), color: 'gray' }], 0);
    }
    if (pid === hostId()) { return hostGameView(pid); }
    if (G.phase === 'end') {
      if (!inGame(pid)) { return msg(L('Партия окончена', 'The game is over'), L('Итоги — на телевизоре.', 'The results are on the TV.'), 'neutral', '★'); }
      var F = G.F, won = F.win[pid], goal = F.goals[pid];
      return msg(won ? L('Победа!', 'Victory!') : L('Поражение', 'Defeat'),
        (isIn(pid) ? w('youInside') : w('youOutside')) + (E().traitor === pid ? ' ' + L('Твоя тайная роль раскрыта. ', 'Your secret role is revealed. ') : ' ') +
        (goal === true ? L('Тайная цель выполнена! ', 'Secret goal achieved! ') : (goal === false ? L('Тайная цель не выполнена. ', 'Secret goal missed. ') : '')) +
        L('Итоги — на телевизоре.', 'The results are on the TV.'), won ? 'good' : 'bad', won ? '★' : '');
    }
    if (!inGame(pid)) { return spectatorView(pid); }
    var Ex = E(), s = G.step || {};
    if (G.msg && G.msg[pid]) { var m = G.msg[pid]; return choiceView('msg', m.title, m.text, [{ id: 'ok', text: L('Понятно', 'Got it'), color: 'blue' }], 0); }
    if (G.pick && G.pick[pid]) { return pickView(pid); }
    var bet = G.bets[pid];
    if (bet && bet.stage && !isIn(pid) && ['vote', 'dilemma', 'court', 'speech', 'outsideq'].indexOf(s.k) < 0) { return betView(pid, bet, Ex.inside); }
    switch (s.k) {
      case 'dilemma':
        if (s.votes[pid] !== undefined) { return msg(L('Голос принят', 'Vote in'), L('Ждём остальных.', 'Waiting for the others.'), 'neutral', '✓'); }
        var d = W().dilBy[s.id];
        return choiceView('dil', L(d.ru, d.en), L(d.dru, d.den), d.opts.map(function (o, i) { return { id: 'o:' + i, text: L(o[0], o[1]), color: ['blue', 'red', 'yellow'][i] }; }), left());
      case 'decree':
        if (pid !== s.pid) { break; }
        if (s.choice === 'exile' || s.choice === 'pardon') {
          var pgd = page(plist(Ex.inside.filter(function (p) { return p !== pid; })), s.page || 0, { id: 'back', text: L('Назад', 'Back'), color: 'gray' });
          return choiceView('decree', s.choice === 'exile' ? L('Изгнать без голосования', 'Exile without a vote') : L('Помиловать', 'Pardon'), L('Кого?', 'Who?'), pgd.options, left(), { page: pgd.page });
        }
        return choiceView('decree', L('Указ тирана', 'The tyrant\'s decree'), L('Один указ на этот раунд.', 'One decree for this round.'), [
          { id: 'exile', text: L('Изгнать без голосования', 'Exile without a vote'), color: 'red' }, { id: 'veto', text: L('Вето на изгнание раунда', 'Veto this round\'s exile'), color: 'yellow' },
          { id: 'pardon', text: L('Помиловать (неприкосновенность)', 'Pardon (immunity)'), color: 'blue' }, { id: 'none', text: L('Без указа', 'No decree'), color: 'gray' }], left());
      case 'vote':
        var V = G.V;
        if (V.voters.indexOf(pid) < 0) { break; }
        if (V.mods.gag[pid]) { return msg(L('Ты не голосуешь', 'You don\'t vote'), L('На тебя сыграли «Кляп».', 'Someone played a gag on you.'), 'bad', '✕'); }
        if (V.votes[pid] !== undefined) {
          var vv = V.votes[pid];
          return msg(L('Голос принят', 'Vote in'), vv === 'skip' ? L('Ты за то, чтобы пропустить голосование.', 'You voted to skip this vote.') : w('yourVote') + nm(vv) + '.', 'neutral', '✓');
        }
        var pgv = page(plist(V.cands.filter(function (p) { return p !== pid; })), (G.vpg && G.vpg[pid]) || 0, V.skipAllowed ? { id: 'skip', text: L('Пропустить голосование', 'Skip this vote'), color: 'gray' } : null);
        return choiceView('vote', V.revote ? L('Переголосование', 'Revote') : w('voteTitle'), w('voteQ'), pgv.options, left(), { page: pgv.page });
      case 'philo':
        if (pid !== s.by) { break; }
        return choiceView('philo', L('Решает философ', 'The philosopher decides'), L('Голоса разделились. Кто покинет город?', 'The votes are tied. Who leaves the city?'), plist(s.ids), left());
      case 'court':
        return courtView(pid);
      case 'outsideq':
        if (isIn(pid)) { break; }
        if (G.outq[pid]) { return msg(L('Решение принято', 'Decision made'), L('Ждём остальных.', 'Waiting for the others.'), 'neutral', '✓'); }
        return choiceView('outq', w('outsideCap'), w('outsideQ'), [{ id: 'storm', text: w('storm'), color: 'red' }, { id: 'camp', text: w('camp'), color: 'green' }], left());
      case 'speech':
        if (s.votes[pid] !== undefined) { return msg(L('Голос принят', 'Vote in'), L('Ждём остальных.', 'Waiting for the others.'), 'neutral', '✓'); }
        var pgs = page(plist(voters().filter(function (p) { return p !== pid; })), (G.vpg && G.vpg[pid]) || 0, null);
        return choiceView('speech', L('Лучшая речь', 'Best speech'), L('Чьи речи за игру были лучшими?', 'Whose speeches were the best this game?'), pgs.options, left(), { page: pgs.page });
    }
    return handView(pid);
  }
  function betView(pid, bet, cands) {
    var pgb = page(plist(cands), bet.page || 0, { id: 'none', text: L('Без ставки', 'No bet'), color: 'gray' });
    return choiceView('bet', L('Тайная ставка', 'Secret bet'), bet.stage === 'survive' ? L('Кто останется внутри до конца?', 'Who will still be inside at the end?') : L('Кто окажется самым полезным?', 'Who will turn out to be the most useful?'), pgb.options, 0, { page: pgb.page });
  }
  /* spectators: public information, reactions that float on the TV, bets and a favourite each round */
  var REACT = [['bravo', 'Браво!', 'Bravo!'], ['lol', 'Ха-ха', 'Ha-ha'], ['wow', 'Ого!', 'Wow!'], ['fire', 'Огонь!', 'Fire!'], ['hmm', 'Хм…', 'Hmm…'], ['doom', 'Ну всё…', 'It\'s over…']];
  A.REACT = REACT;
  function spectatorView(pid) {
    var Ex = E(), sb = G.sbets[pid] = G.sbets[pid] || { stage: 'survive' };
    if (sb.stage) { return betView(pid, sb, Ex.inside); }
    if (G.spick && G.spick[pid]) {
      var pgf = page(plist(Ex.inside), G.spick[pid].page || 0, { id: 'cancel', text: L('Отмена', 'Cancel'), color: 'gray' });
      return choiceView('sfav', L('Любимец раунда', 'Favourite of the round'), L('Кто тебе нравится в этом раунде?', 'Who do you like this round?'), pgf.options, 0, { page: pgf.page });
    }
    var opts = REACT.map(function (r) { return { id: 'r:' + r[0], text: L(r[1], r[2]), color: 'gray' }; });
    var fav = G.sfav[Ex.round] && G.sfav[Ex.round][pid];
    opts.push({ id: 'fav', text: fav ? L('Любимец раунда: ', 'Favourite: ') + nm(fav) : L('Выбрать любимца раунда', 'Pick a favourite this round'), color: 'purple' });
    return choiceView('spect', L('Ты зритель', 'You\'re a spectator'), L('Реакции летят на экран. Ставки сделаны — их проверят в финале.', 'Reactions fly onto the screen. Your bets are in — they are checked in the finale.'), opts, 0, {}, true);
  }
  function courtView(pid) {
    var Ex = E(), t = G.step.t, th = W().threatBy[Ex.threats[t]], votes = G.court[t] || {}, cards = [];
    Ex.inside.forEach(function (p) {
      var my = votes[p] && votes[p][pid];
      var c = { id: 'v:' + p, kicker: L('Против: ', 'Against: ') + L(th.ru, th.en), title: nm(p), text: [B.cardLine(Ex, p, 'prof'), B.cardLine(Ex, p, 'health'), B.cardLine(Ex, p, W().stuff)].join('\n'), short: nm(p).slice(0, 4),
                badge: my === 'up' ? L('полезен ▲', 'useful ▲') : (my === 'down' ? L('бесполезен ▼', 'no use ▼') : ''), state: my ? 'open' : 'hot' };
      if (p !== pid) { c.actions = [{ id: 'up', text: L('▲ Полезен', '▲ Useful'), color: my === 'up' ? 'green' : 'gray' }, { id: 'down', text: L('▼ Бесполезен', '▼ No use'), color: my === 'down' ? 'red' : 'gray' }]; }
      else { c.note = L('Это ты — за себя не голосуешь.', 'This is you — you don\'t vote on yourself.'); }
      cards.push(c);
    });
    var v = { type: 'hand', skin: A.skin(G.world), repeat: true, warn: false, cards: cards, title: w('court'),
              text: L('Кто полезен против «', 'Who is useful against “') + L(th.ru, th.en) + L('»? Пролистай всех.', '”? Swipe through everyone.'),
              actions: G.courtDone && G.courtDone[pid] ? [{ id: 'cundone', text: L('Изменить решения', 'Change my verdicts'), color: 'gray' }] : [{ id: 'cdone', text: L('Готово', 'Done'), color: 'blue' }],
              timer: { seconds: left() } };
    return { view: v, kind: 'hand' };
  }
  function hostLobbyView() {
    var rows = A.rows(), pg = (G.hostPage || 0) % Math.ceil(rows.length / 6), part = rows.slice(pg * 6, pg * 6 + 6);
    var opts = part.map(function (k) { return { id: 'set:' + k, text: A.rowLabel(k) + ': ' + A.rowValue(k), color: 'gray' }; });
    opts.push({ id: 'more', text: L('Ещё настройки ▶', 'More settings ▶'), color: 'blue' });
    opts.push({ id: 'start', text: L('Начать игру', 'Start the game'), color: 'green' });
    return choiceView('host', L('Ты ведущий', 'You are the host'), (A.cfg.humanHost ? L('Ты ведёшь игру с телефона и сам не играешь. ', 'You run the game from your phone and don\'t play. ') : L('Ты настраиваешь партию и играешь вместе со всеми. ', 'You set up the game and play like everyone else. ')) + L('Игроков: ', 'Players: ') + players().length, opts, 0, {});
  }
  /* the human host during the game: the TV's buttons, the event pick, verdicts */
  function hostGameView() {
    var s = G.step || {}, Ex = E(), opts = [];
    if (G.hostText) { return { view: { type: 'text', title: L('Своё событие', 'Your own event'), text: L('Напиши, что происходит, — текст появится на телевизоре.', 'Write what happens — the text appears on the TV.'), max: 200, placeholder: L('Ночью в дверь стучат…', 'At night there\'s a knock at the door…') }, kind: 'hosttext' }; }
    if (s.k === 'hostevent') {
      s.opts.forEach(function (ev, i) { var d = ev.kind === 'dil' ? W().dilBy[ev.id] : W().eventBy[ev.id]; opts.push({ id: 'ev:' + i, text: L(d.ru, d.en), color: i === 0 ? 'blue' : 'gray' }); });
      opts.push({ id: 'evown', text: L('Своё событие…', 'My own event…'), color: 'purple' });
      return choiceView('hostg', L('Выбери событие', 'Pick an event'), L('Первое — то, что выпало. Можно взять другое или придумать своё.', 'The first is the one drawn. You can take another or make up your own.'), opts, left(), {}, true);
    }
    if (s.k === 'tres') {
      var res = s.res;
      return choiceView('hostg', L('Вердикт: ', 'Verdict: ') + (res.ok ? L('справились', 'overcome') : L('не справились', 'not overcome')), L('Счёт по картам ', 'Card score ') + Math.round(res.rule * 100) + '%' + (res.court !== null ? L(', суд ', ', court ') + Math.round(res.court * 100) + '%' : '') + L('. Согласен?', '. Agree?'), [
        { id: 'ok', text: L('Подтвердить', 'Confirm'), color: 'green' }, { id: 'flip', text: res.ok ? L('Не засчитать', 'Overrule: failed') : L('Засчитать', 'Overrule: overcome'), color: 'red' }], left(), {}, true);
    }
    var running = G.phase === 'game' && G.endsAt;
    opts.push({ id: 'next', text: s.k === 'discuss' ? L('Открыть голосование', 'Open the vote') : (s.k === 'turn' ? L('Следующий игрок', 'Next player') : L('Дальше', 'Next')), color: 'green' });
    if (running) { opts.push({ id: 'more', text: '+30 ' + L('с', 's'), color: 'blue' }); }
    if (running || G.paused) { opts.push({ id: 'pause', text: G.paused ? L('Продолжить таймер', 'Resume the timer') : L('Пауза', 'Pause'), color: 'yellow' }); }
    if (s.k === 'turn' && s.stage === 'choose') { opts.push({ id: 'auto', text: L('Открыть случайную карту', 'Reveal a random card'), color: 'gray' }); }
    var what = s.k === 'turn' ? L('Говорит: ', 'Speaking: ') + nm(s.order[s.i]) : (Ex && Ex.round ? L('Раунд ', 'Round ') + Ex.round : '');
    return choiceView('hostg', L('Ты ведущий', 'You are the host'), what + (G.paused ? L(' · пауза', ' · paused') : ''), opts, 0, {}, true);
  }
  function push(id, force) {
    if (!room || !G || !G.players[id] || G.players[id].gone) { return; }
    var v = viewFor(id), c = cur[id];
    v.view.header = header();
    /* the time left is not a change: a view that differs only in its countdown is not sent again (a new id would
       rebuild the phone's screen under the player's finger) */
    var timer = v.view.timer;
    delete v.view.timer;
    var key = JSON.stringify(v.view) + (timer ? '|t' + G.endsAt + (G.paused ? 'p' : '') : '');   /* a new deadline (extend, resume) is a change */
    if (timer) { v.view.timer = timer; }
    if (!force && c && c.key === key) { return; }
    v.view.id = 'b' + SESSION + '-' + (++seq);
    cur[id] = { id: v.view.id, key: key, kind: v.kind, meta: v.meta || {} };
    room.send(id, v.view);
  }
  function pushAll() { var list = present(); for (var i = 0; i < list.length; i++) { push(list[i].id); } }

  /* ----------------------------------------------- «Дальше» from the phones (party.js nextVote) */
  var NEXT_STEPS = { banner: 1, event: 1, eventres: 1, room: 1, threat: 1, decreeres: 1, result: 1, dossier: 1, regime: 1, plot: 1, freveal: 1, perks: 1, epi: 1, lot: 1, custom: 1 };
  function nextKey() { return 'st' + G.step.n + (G.step.k === 'epi' ? '-' + G.step.i : ''); }
  /* closing a vote does not patch the phones: every voter gets a fresh view (new id) without the button */
  function closeNext() { if (room && room.vote && room.vote()) { room.nextVote(null); cur = {}; } }
  function syncNext() {
    if (!room || !room.nextVote || !G || !G.started || G.phase !== 'game' || !G.step || !NEXT_STEPS[G.step.k] || hostId()) { return; }
    var key = nextKey(), v = room.vote();
    if (v && v.key === key) { return; }
    var ids = voters().filter(function (p) { return online(p) && !(G.pick && G.pick[p]) && !(G.msg && G.msg[p]) && !(G.bets[p] && G.bets[p].stage && !isIn(p)); });
    if (!ids.length) { return; }
    room.nextVote({ key: key, players: ids, onPass: function () { if (G && G.step && nextKey() === key) { A.party.skip(); } } });
  }

  /* -------------------------------------------------------------------- room */
  var listeners = [];
  function changed() { save(); syncNext(); pushAll(); for (var i = 0; i < listeners.length; i++) { listeners[i](); } }
  A.onChange = function (fn) { listeners.push(fn); };
  function openRoom() {
    if (room) { return; }
    hubStatus = 'connected';
    if (Party.configure) { Party.configure({ lang: LANG }); }
    room = Party.host({ game: A.GAME, lang: LANG, title: A.title() }, {
      onReady: function (i) {
        var saved = TV.store.get('party', null);
        if (i.resumed && saved && saved.code === i.code && saved.players) { G = saved; A.world = G.world || A.world; }
        else {
          if (saved && saved.started && saved.phase === 'game') { TV.toast(L('Прошлая комната пропала на хабе — начинаем заново', 'The previous room disappeared from the hub — starting again'), 4000); }
          G = fresh(i.code);
        }
        G.code = i.code; G.joinUrl = i.joinUrl;
        cur = {};
        if (room.hostRole) {
          role = room.hostRole({ host: TV.store.get('host', null),
            about: L('Ведущий меняет настройки с телефона и начинает игру. С «Ведущим-человеком» он ведёт партию сам и не играет.', 'The host changes the settings from their phone and starts the game. With “Human host” on, they run the game themselves and don\'t play.'),
            none: L('Ведёт телевизор', 'The TV hosts'),
            onChange: function (id) { TV.store.set('host', id); if (G && G.started && G.hostId && id !== G.hostId) { G.hostId = id; } changed(); } });
          if (!G.started) { role.open(); }
        }
        changed();
        if (G.started && G.phase === 'game') { var c = TV.current(); if (c && c.name === 'lobby') { TV.go('game'); } }
      },
      onJoin: function (p) { if (!G) { return; } var isNew = !G.players[p.id]; ensure(p); if (isNew) { TV.sfx('ok'); } changed(); },
      onRejoin: function () { if (G) { changed(); } },
      onLeave: function (p) { if (!G || !G.players[p.id]) { return; } if (p.gone) { leave(p.id); return; } changed(); },
      onPlayers: function (list) {
        if (!G) { return; }
        var here = {}, i, all;
        for (i = 0; i < list.length; i++) { here[list[i].id] = 1; ensure(list[i]); }
        all = entries();
        for (i = 0; i < all.length; i++) { if (!here[all[i].id]) { leave(all[i].id, true); } }
        changed();
      },
      onEvent: function (p, ev) { if (G && G.players[p.id]) { onEvent(p.id, ev); } },
      onStatus: function (s) { hubStatus = s; changed(); },
      onError: function (err) {
        if (err && err.code === 'room_lost') { TV.toast(L('Комната пропала на хабе — создаём новую. Игрокам нужно войти заново.', 'The room disappeared from the hub — making a new one. Players need to join again.'), 4000); G = fresh(null); cur = {}; changed(); }
        else if (err && err.code === 'replaced') { TV.toast(L('Эта комната открыта на другом экране', 'This room is open on another screen'), 3500); }
      }
    });
  }
  function closeRoom() { if (room) { try { room.close(); } catch (e) { /* ignore */ } } room = null; G = null; cur = {}; role = null; TV.store.remove('party'); lastSaved = ''; }
  A.party.open = openRoom;
  A.party.close = closeRoom;
  A.party.role = function () { return role; };
  function leave(id, quiet) {
    if (!G.players[id]) { return; }
    if (!G.started || G.phase !== 'game' || !inGame(id)) { if (G.started && G.hostId === id) { G.hostId = null; } drop(id); if (!quiet) { changed(); } return; }
    G.players[id].gone = true;
    var Ex = E();
    Ex.left[id] = true;
    if (isIn(id)) {
      B.expel(Ex, id);
      log(nm(id) + L(' выходит из игры', ' leaves the game'));
      announce(L('Игрок ушёл', 'A player left'), nm(id) + L(' выходит из игры — карты открыты.', ' leaves the game — their cards are open.'));
      replan();
      var s = G.step;
      if (s && s.k === 'turn' && s.order[s.i] === id) { nextTurn(); }
    }
    if (G.V && G.step.k === 'vote' && voteDone()) { G.endsAt = Math.min(G.endsAt, now() + 1500); }
    if (!quiet) { changed(); }
  }
  function kick(id) { if (room) { room.kick(id); } leave(id); }
  A.party.kick = kick;

  /* ------------------------------------------------------------ phone events */
  function onEvent(pid, ev) {
    var c = cur[pid];
    if (!c || ev.view_id !== c.id) { return; }
    var v = String(ev.value), target = v.indexOf('P:') === 0 ? v.slice(2) : null, s = G.step || {}, Ex = G.E;
    switch (c.kind) {
      case 'lobby':
        if (!G.started && G.players[pid]) { G.players[pid].watch = v === 'watch'; }
        break;
      case 'host':
        if (!G.started) {
          if (v === 'more') { G.hostPage = (G.hostPage || 0) + 1; }
          else if (v === 'start') { var lb = TV.current(); if (startGame() && lb && lb.name === 'lobby') { TV.go('game'); } return; }
          else if (v.indexOf('set:') === 0) { A.rowNext(v.slice(4)); A.party.repaint(); }
        }
        break;
      case 'hostg': hostEvent(v); return;
      case 'hosttext':
        if (s.k === 'hostevent' && ev.type === 'submit') { s.custom = String(ev.value).slice(0, 200); G.hostText = false; G.endsAt = now() + 300; }
        break;
      case 'msg': delete G.msg[pid]; break;
      case 'hand': handEvent(pid, v); return;
      case 'pick':
        var pk = G.pick[pid];
        if (!pk) { return; }
        if (v === 'cancel') { delete G.pick[pid]; break; }
        if (v === 'more') { pk.page = (c.meta.page || 0) + 1; break; }
        if (pk.mind) { if (target) { delete G.pick[pid]; changeMind(pid, target); } break; }
        var d = W().specBy[Ex.chars[pid].sp[pk.i].id];
        if (target) {
          pk.target = target; pk.page = 0;
          if (d.tgt === 'pcat' && !d.arg) { pk.stage = 'cat'; break; }
          delete G.pick[pid];
          playSpecial(pid, pk.i, { target: target });
        } else if (v.indexOf('C:') === 0) { delete G.pick[pid]; playSpecial(pid, pk.i, { target: pk.target || null, cat: v.slice(2) }); }
        break;
      case 'bet':
        var b = inGame(pid) ? G.bets[pid] : G.sbets[pid];
        if (!b || !b.stage) { return; }
        if (v === 'more') { b.page = (c.meta.page || 0) + 1; break; }
        if (b.stage === 'survive') { b.survive = target; b.stage = 'useful'; b.page = 0; } else { b.useful = target; b.stage = null; }
        break;
      case 'spect':
        if (v === 'fav') { G.spick = G.spick || {}; G.spick[pid] = { page: 0 }; break; }
        if (v.indexOf('r:') === 0) { react(pid, v.slice(2)); return; }
        return;
      case 'sfav':
        if (v === 'more') { G.spick[pid].page = (c.meta.page || 0) + 1; break; }
        if (target && isIn(target)) { (G.sfav[Ex.round] = G.sfav[Ex.round] || {})[pid] = target; }
        delete G.spick[pid];
        break;
      case 'dil':
        if (s.k !== 'dilemma' || s.votes[pid] !== undefined || v.indexOf('o:') !== 0) { return; }
        s.votes[pid] = +v.slice(2);
        if (voters().every(function (p) { return s.votes[p] !== undefined || !online(p); })) { G.endsAt = Math.min(G.endsAt, now() + 1500); }
        break;
      case 'decree':
        if (s.k !== 'decree' || pid !== s.pid) { return; }
        if (v === 'more') { s.page = (c.meta.page || 0) + 1; break; }
        if (v === 'back') { s.choice = null; break; }
        if (v === 'exile' || v === 'pardon') { s.choice = v; s.page = 0; break; }
        if (v === 'veto' || v === 'none') { s.choice = v; G.endsAt = now() + 800; break; }
        if (target && (s.choice === 'exile' || s.choice === 'pardon')) { s.target = target; G.endsAt = now() + 800; }
        break;
      case 'vote':
        var V = G.V;
        if (s.k !== 'vote' || V.voters.indexOf(pid) < 0 || V.votes[pid] !== undefined) { return; }
        if (v === 'more') { G.vpg = G.vpg || {}; G.vpg[pid] = (c.meta.page || 0) + 1; break; }
        if (v === 'skip' && V.skipAllowed) { V.votes[pid] = 'skip'; }
        else if (target && V.cands.indexOf(target) >= 0 && target !== pid) { V.votes[pid] = target; }
        else { return; }
        A.cue('vote');
        if (voteDone()) { G.endsAt = Math.min(G.endsAt, now() + 1500); }
        break;
      case 'philo':
        if (s.k !== 'philo' || pid !== s.by || !target || s.ids.indexOf(target) < 0) { return; }
        s.pick = target; G.endsAt = now() + 600;
        break;
      case 'outq':
        if (s.k !== 'outsideq' || (v !== 'storm' && v !== 'camp')) { return; }
        G.outq[pid] = v;
        if (Ex.outList.filter(function (p) { return !Ex.left[p]; }).every(function (p) { return G.outq[p] || !online(p); })) { G.endsAt = Math.min(G.endsAt, now() + 1500); }
        break;
      case 'speech':
        if (s.k !== 'speech') { return; }
        if (v === 'more') { G.vpg = G.vpg || {}; G.vpg[pid] = (c.meta.page || 0) + 1; break; }
        if (target && target !== pid) { s.votes[pid] = target; G.speech[pid] = target; }
        if (voters().every(function (p) { return s.votes[p] !== undefined || !online(p); })) { G.endsAt = Math.min(G.endsAt, now() + 1500); }
        break;
      default: return;
    }
    changed();
  }
  function react(pid, kind) {
    var t = now();
    if (reactAt[pid] && t - reactAt[pid] < 2000) { return; }
    reactAt[pid] = t;
    var r = REACT.filter(function (x) { return x[0] === kind; })[0];
    if (!r) { return; }
    reacts.push({ text: L(r[1], r[2]), who: nm(pid), at: t, x: Math.floor(Math.random() * 5) });
    if (reacts.length > 8) { reacts.shift(); }
    GAME.paintReacts && GAME.paintReacts();
  }
  A.party.reacts = function () { return reacts; };
  function hostEvent(v) {
    var s = G.step || {};
    if (s.k === 'hostevent') {
      if (v === 'evown') { G.hostText = true; return changed(); }
      if (v.indexOf('ev:') === 0) { s.pick = +v.slice(3); G.endsAt = now() + 300; return changed(); }
      return;
    }
    if (s.k === 'tres') {
      if (v === 'flip') { G.override[s.t] = !s.res.ok; s.res = computeFinale().threats[s.t]; announce(L('Ведущий решил', 'The host rules'), s.res.ok ? L('Засчитано: справились', 'Counted: overcome') : L('Не засчитано', 'Not counted'), 'special'); }
      G.endsAt = now() + 3500;
      return changed();
    }
    if (v === 'next') { A.party.skip(); return; }
    if (v === 'more') { A.party.extend(30); return; }
    if (v === 'pause') { if (G.paused) { A.party.resume(); } else { A.party.pause(); } return; }
    if (v === 'auto' && s.k === 'turn') { revealFor(s.order[s.i], null); }
  }
  function handEvent(pid, v) {
    var s = G.step || {}, Ex = E(), parts = v.split(':');
    if (v === 'gotit' && s.k === 'deal') {
      s.ready[pid] = true;
      if (voters().every(function (p) { return s.ready[p]; })) { startRound(); return; }
      return changed();
    }
    if (v === 'done' && s.k === 'turn' && s.order[s.i] === pid && s.stage === 'speak') { nextTurn(); return; }
    if ((v === 'ready' || v === 'unready') && s.k === 'discuss') {
      if (v === 'ready') { s.ready[pid] = true; } else { delete s.ready[pid]; }
      var on = voters().filter(online), n = on.filter(function (p) { return s.ready[p]; }).length;
      if (on.length && n >= Party.nextNeed(on.length)) { G.endsAt = Math.min(G.endsAt, now() + 1200); }
      return changed();
    }
    if ((v === 'cdone' || v === 'cundone') && s.k === 'court') {
      G.courtDone = G.courtDone || {};
      if (v === 'cdone') { G.courtDone[pid] = true; } else { delete G.courtDone[pid]; }
      if (voters().every(function (p) { return G.courtDone[p] || !online(p); })) { G.endsAt = Math.min(G.endsAt, now() + 1500); }
      return changed();
    }
    if (parts[0] === 'v' && s.k === 'court' && (parts[2] === 'up' || parts[2] === 'down') && parts[1] !== pid && isIn(parts[1])) {
      var cv = G.court[s.t] = G.court[s.t] || {};
      (cv[parts[1]] = cv[parts[1]] || {})[pid] = parts[2];
      return changed();
    }
    if (parts[0] === 'c' && parts[2] === 'reveal') { revealFor(pid, parts[1]); return; }
    if (parts[0] === 'k' && polis() && Ex.regime === 'tyranny' && isIn(pid) && pid !== Ex.tyrant) {
      if (parts[1] === 'join') { Ex.conspiracy[pid] = true; } else { delete Ex.conspiracy[pid]; }
      return changed();
    }
    if (parts[0] === 'x' && parts[2] === 'play') {
      var r = B.sabotage(Ex, pid);
      if (r) { announce(w('sabotage'), B.deltaText(W(), r.meters), 'sabotage'); A.cue('threat'); log(L('Диверсия: ', 'Sabotage: ') + B.deltaText(W(), r.meters)); }
      return changed();
    }
    if (parts[0] === 's' && parts[2] === 'play') {
      var i = +parts[1], sp = Ex.chars[pid].sp[i], d = sp && W().specBy[sp.id];
      if (!d || !B.canPlay(Ex, pid, sp, spPhase())) { return; }
      if (d.tgt === 'none') { playSpecial(pid, i, {}); return changed(); }
      G.pick[pid] = { i: i, stage: d.tgt === 'cat' || d.tgt === 'owncat' ? 'cat' : 'player', page: 0, target: d.tgt === 'owncat' ? pid : null };
      if (d.tgt !== 'cat' && d.tgt !== 'owncat' && !B.targetsFor(Ex, pid, d).length) { delete G.pick[pid]; }
      return changed();
    }
  }

  /* ------------------------------------------------------------------ clock */
  function tick() {
    if (!G || !G.started || G.phase !== 'game' || G.paused || !G.endsAt || G.endsAt > now()) {
      if (G && G.floor && G.floor.until < now()) { G.floor = null; changed(); }
      return;
    }
    (END[G.step.k] || function () { advance(); })();
  }
  setInterval(tick, 250);
  A.party.pause = function () { if (G && !G.paused && G.endsAt) { G.left = Math.max(0, G.endsAt - now()); G.paused = true; changed(); } };
  A.party.resume = function () { if (G && G.paused) { G.endsAt = now() + G.left; G.paused = false; changed(); } };
  A.party.extend = function (s) { if (!G || !G.endsAt) { return; } if (G.paused) { G.left += s * 1000; } else { G.endsAt += s * 1000; } G.total += s * 1000; changed(); };
  A.party.skip = function () {
    if (!G || !G.started || G.phase !== 'game') { return; }
    if (G.step.k === 'deal') { startRound(); return; }
    if (G.paused) { A.party.resume(); }
    G.endsAt = now() - 1;
    tick();
  };
  A.party.left = function () { return !G || !G.endsAt ? 0 : (G.paused ? G.left : Math.max(0, G.endsAt - now())); };
  A.party.revealFor = function (pid) { revealFor(pid, null); };
  A.party.backToLobby = function () {
    closeNext();
    var all = entries(), i;
    for (i = 0; i < all.length; i++) { if (all[i].gone) { drop(all[i].id); } }
    G.phase = 'lobby'; G.started = false; G.E = null; G.step = null; G.endsAt = 0; G.paused = false; G.F = null; G.world = A.world; G.hostId = null;
    if (role) { role.open(); }
    cur = {};
    changed();
  };

  /* ================================================================ screens */
  function card(parent, kicker, title, text, cls) {
    var c = el('div', 'bk-card ' + (cls || ''), null, parent);
    if (kicker) { el('div', 'bk-card-kicker', kicker, c); }
    el('div', 'bk-card-title' + (String(title).length > 26 ? ' is-long' : ''), title, c);
    if (text) { el('div', 'bk-card-text', text, c); }
    return c;
  }
  function meters(parent, status) {
    var Wd = W(), box = el('div', 'bk-meters', null, parent);
    var months = Wd.id === 'bunker' ? Wd.cataBy[E().cata].months : 0;
    Wd.meters.forEach(function (m) {
      var row = el('div', 'bk-meter bk-meter--' + m, null, box);
      el('div', 'bk-meter-icon', null, row).innerHTML = A.icon(m);
      var mid = el('div', 'bk-meter-mid', null, row);
      el('div', 'bk-meter-name', B.meterName(m), mid);
      var tr = el('div', 'bk-meter-track', null, mid), f = el('div', 'bk-meter-fill', null, tr);
      var v = status[m], scale = m === 'food' && months ? months : 10;
      f.style.setProperty('--p', Math.max(0, Math.min(1, v / scale)));
      f.classList.toggle('is-low', v / scale < 0.3);
      el('div', 'bk-meter-val', m === 'food' && months ? Math.round(v) + '/' + scale : String(Math.round(v)), row);
    });
    return box;
  }
  function statusPanel(parent) {
    var Ex = E(), Wd = W(), cata = Wd.cataBy[Ex.cata], p = el('div', 'bk-panel bk-status', null, parent);
    el('div', 'bk-status-cata', L(cata.ru, cata.en), p);
    var line = w('places') + Ex.places + L(' · внутри ', ' · inside ') + Ex.inside.length;
    if (Wd.id === 'bunker') { line += L(' · срок ', ' · stay ') + B.months(cata.months); }
    el('div', 'bk-status-line', line, p);
    if (Wd.polis) { var rg = Wd.regBy[Ex.regime]; el('div', 'bk-status-regime', L(rg.ru, rg.en) + (Ex.regime === 'tyranny' && Ex.tyrant ? ' · ' + nm(Ex.tyrant) : ''), p); }
    meters(p, Ex.status);
    /* threats first (they matter most), then the place cards: the last few opened (fewer when there are more threats), the rest as a count
       (every card is listed in the overview) */
    var th = el('div', 'bk-status-list bk-status-threats', null, p), i;
    for (i = 0; i < Ex.threatsOpen && i < Ex.threats.length; i++) { el('div', 'bk-chip-s bk-chip-threat', L(Wd.threatBy[Ex.threats[i]].ru, Wd.threatBy[Ex.threats[i]].en), th); }
    if (Ex.threats.length > Ex.threatsOpen) { el('div', 'bk-chip-s bk-chip-threat is-closed', '? ×' + (Ex.threats.length - Ex.threatsOpen), th); }
    var rooms = el('div', 'bk-status-list', null, p), open = Math.min(Ex.roomsOpen, Ex.rooms.length), from = Math.max(0, open - Math.max(0, 3 - th.childNodes.length));
    for (i = from; i < open; i++) { el('div', 'bk-chip-s', L(Wd.roomBy[Ex.rooms[i]].ru, Wd.roomBy[Ex.rooms[i]].en), rooms); }
    if (from) { el('div', 'bk-chip-s is-closed', '+' + from, rooms); }
    if (Ex.rooms.length > open) { el('div', 'bk-chip-s is-closed', '? ×' + (Ex.rooms.length - open), rooms); }
    return p;
  }
  function seats(parent) {
    var Ex = E(), s = G.step || {}, box = el('div', 'bk-panel bk-seats' + (Ex.seats.length > 9 ? ' is-dense' : ''), null, parent);
    el('div', 'bk-seats-head', w('insideCap') + ' ' + Ex.inside.length + ' / ' + Ex.places, box);
    Ex.seats.forEach(function (p) {
      var out = !isIn(p), r = el('div', 'bk-seat' + (out ? ' is-out' : '') + (G.players[p] && !online(p) && !G.players[p].gone ? ' is-offline' : ''), null, box);
      el('div', 'bk-seat-name', nm(p), r);
      var openN = W().cats.filter(function (k) { return Ex.chars[p].open[k]; }).length;
      var st = Ex.chars[p].open.prof ? B.cardText(Ex, p, 'prof').title : '';
      if (out) { st = Ex.left[p] ? L('ушёл', 'left') : w('outsideLow'); }
      if (s.k === 'turn' && s.order[s.i] === p) { r.classList.add('is-speaking'); }
      if (s.k === 'vote' && G.V && G.V.votes[p] !== undefined) { r.classList.add('is-voted'); st = L('голос отдан', 'voted'); }
      if (s.k === 'dilemma' && s.votes[p] !== undefined) { r.classList.add('is-voted'); st = L('выбор сделан', 'chosen'); }
      if ((s.k === 'discuss' || s.k === 'deal') && s.ready[p]) { r.classList.add('is-voted'); st = L('готов', 'ready'); }
      if (s.k === 'court' && G.courtDone && G.courtDone[p]) { r.classList.add('is-voted'); st = L('решил', 'done'); }
      if (Ex.regime === 'tyranny' && Ex.tyrant === p) { r.classList.add('is-tyrant'); }
      el('div', 'bk-seat-status', st, r);
      var dots = el('div', 'bk-seat-dots', null, r);
      for (var d = 0; d < W().cats.length; d++) { el('i', d < openN ? 'is-on' : '', null, dots); }
    });
    var sp = spectators().length;
    if (sp) { el('div', 'bk-seats-spect', L('Зрителей: ', 'Spectators: ') + sp, box); }
    return box;
  }

  /* -------------------------------------------------------------------- lobby */
  var LOBBY = {
    render: function (root) {
      var self = this;
      root.classList.add('bk-lobby-screen');
      var ui = TV.layout(root, { title: A.title(), sub: L('Сбор игроков', 'Players gather'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('выйти', 'exit')]] });
      this.chip = el('div', 'tv-chip bk-hubchip', '', ui.right);
      var wrap = el('div', 'bk-lobby', null, ui.body);
      var join = el('div', 'bk-panel bk-join', null, wrap);
      el('div', 'tv-eyebrow', L('Заходите с телефонов', 'Join from your phones'), join);
      this.qr = el('div', 'bk-qr', null, join);
      this.code = el('div', 'bk-code', '····', join);
      this.url = el('div', 'bk-url', '', join);
      var right = el('div', 'bk-lobby-right', null, wrap);
      this.head = el('div', 'bk-lobby-head', null, right);
      this.grid = el('div', 'bk-lobby-grid', null, right);
      this.comp = el('p', 'bk-comp', '', right);
      var row = el('div', 'tv-row bk-lobby-btns', null, right);
      this.bStart = TV.button(w('deal'), function () { self.start(); }, 'tv-btn--primary', { id: 'start', autofocus: true });
      row.appendChild(this.bStart);
      row.appendChild(TV.button(L('Настройки', 'Settings'), function () { TV.go('options'); }, '', { id: 'opts' }));
      this.bHost = TV.button(L('Ведущий', 'Host'), function () { if (role) { role.dialog({ noneLabel: L('Без ведущего', 'No host') }); } }, '', { id: 'host' });
      row.appendChild(this.bHost);
      openRoom();
      if (G && G.started && G.phase === 'game') { TV.after(60, function () { if (TV.current().name === 'lobby') { TV.go('game'); } }); }
      this.paint();
    },
    onShow: function () { A.look(A.world); this.paint(); },
    start: function () {
      if (!room || !G || !G.code) { TV.toast(L('Комната ещё не готова', 'The room isn\'t ready yet')); return; }
      if (startGame()) { TV.go('game'); }
    },
    paint: function () {
      var self = this;
      if (!G) { this.chip.textContent = L('Создаём комнату…', 'Creating the room…'); return; }
      this.chip.className = 'tv-chip bk-hubchip' + (hubStatus === 'connected' ? ' is-ok' : ' is-down');
      this.chip.textContent = hubStatus === 'connected' ? L('Хаб на связи', 'Hub online') : (hubStatus === 'reconnecting' ? L('Переподключаемся…', 'Reconnecting…') : L('Хаб не отвечает', 'The hub isn\'t responding'));
      if (G.code && this.qr.codeShown !== G.code && G.joinUrl) { TV.clear(this.qr); this.qr.appendChild(Party.qr(G.joinUrl, 320)); this.qr.codeShown = G.code; }
      this.code.textContent = G.code || '····';
      this.url.textContent = G.joinUrl ? G.joinUrl.replace(/^https?:\/\//, '').replace(/\/\?r=.*$/, '') + L('  ·  код ', '  ·  code ') + (G.code || '') : '';
      var list = present(), n = players().length, h = hostId();
      TV.clear(this.head);
      el('div', 'tv-h2', n ? n + ' ' + B.plural(n, L('игрок', 'player'), L('игрока', 'players'), L('игроков', 'players')) : L('Пока никого', 'Nobody yet'), this.head);
      el('div', 'bk-lobby-need', n < B.MIN ? L('Нужно от 4 до 16 игроков', 'You need 4 to 16 players') : (n > B.MAX ? L('Слишком много: не больше 16', 'Too many: 16 at most') : w('places') + Math.floor(n / 2) + L(' · изгнаний по раундам: ', ' · exiles by round: ') + B.table(n).join('–')), this.head);
      var f = TV.focused(), fid = f && f.getAttribute('data-id');
      TV.clear(this.grid);
      this.grid.classList.toggle('is-dense', list.length > 10);
      list.forEach(function (e, i) {
        var c = el('div', 'bk-pchip' + (online(e.id) ? '' : ' is-offline') + (e.watch ? ' is-watch' : '') + (e.id === h ? ' is-host' : ''), null, self.grid);
        c.setAttribute('data-focus', '');
        c.setAttribute('data-id', 'p-' + e.id);
        el('span', 'bk-pchip-n', e.id === h ? '★' : (e.watch ? '◎' : String(i + 1)), c);
        el('span', 'bk-pchip-name', e.name, c);
        if (e.watch || e.id === h) { el('span', 'bk-pchip-tag', e.id === h ? L('ведущий', 'host') : L('зритель', 'watching'), c); }
        c.addEventListener('click', function () {
          TV.dialog({ title: e.name, text: L('Что сделать с игроком?', 'What should happen to this player?'),
                      buttons: [{ label: L('Ничего', 'Nothing'), primary: true },
                                { label: e.watch ? L('Пусть играет', 'Let them play') : L('Сделать зрителем', 'Make a spectator'), onPick: function () { e.watch = !e.watch; changed(); } },
                                { label: L('Исключить', 'Remove'), onPick: function () { kick(e.id); } }] });
        });
      });
      if (!list.length) { el('p', 'tv-lead', L('Наведите камеру телефона на QR-код или откройте адрес и введите код комнаты.', 'Point your phone camera at the QR code, or open the address and enter the room code.'), this.grid); }
      this.comp.textContent = A.optsSummary() + (role && role.id() ? ' · ' + (A.cfg.humanHost ? L('ведёт игру: ', 'run by: ') : L('ведущий: ', 'host: ')) + role.name() : (A.cfg.humanHost ? ' · ' + L('нужен ведущий — кнопка «Ведущий»', 'a host is needed — the “Host” button') : ''));
      this.bHost.hidden = !role;
      A.disable(this.bStart, n < B.MIN || n > B.MAX);
      var ff = TV.focused();
      if (!TV.dialogOpen() && (!ff || !document.body.contains(ff) || ff.hasAttribute('data-disabled'))) {
        if (!(fid && TV.focus('[data-id="' + fid + '"]', true))) { TV.focus(this.bStart.hasAttribute('data-disabled') ? '[data-id="opts"]' : this.bStart, true); }
      }
    },
    onKey: function (key) {
      if (key === TV.KEY.BACK) {
        TV.dialog({ title: L('Закрыть комнату?', 'Close the room?'), text: L('Телефоны отключатся. Чтобы сыграть снова, все войдут по новому коду.', 'Phones will disconnect. To play again, everyone joins with a new code.'),
                    buttons: [{ label: L('Остаться', 'Stay'), primary: true }, { label: L('Закрыть', 'Close'), onPick: function () { closeRoom(); TV.back(); } }] });
        return true;
      }
      return false;
    }
  };
  TV.screen('lobby', LOBBY);

  /* -------------------------------------------------------------------- game */
  var GAME = {
    render: function (root) {
      root.classList.add('bk-game-screen');
      var ui = TV.layout(root, { title: A.title(), sub: '', hints: [['◀ ▶', L('выбор', 'select')], ['OK', L('нажать', 'press')], [L('Синяя', 'Blue'), L('обзор', 'overview'), 'blue'], [L('Назад', 'Back'), L('пауза и меню', 'pause and menu')]] });
      this.ui = ui;
      this.chip = el('div', 'tv-chip bk-codechip', '', ui.right);
      var board = el('div', 'bk-board', null, ui.body);
      this.left = el('div', 'bk-left', null, board);
      var main = el('div', 'bk-main', null, board);
      this.eyebrow = el('div', 'tv-eyebrow bk-phase', '', main);
      this.narr = el('div', 'bk-narr', '', main);
      this.sub = el('div', 'bk-sub', '', main);
      this.center = el('div', 'bk-center', null, main);
      this.ctrl = el('div', 'tv-row bk-ctrl', null, main);
      this.right = el('div', 'bk-right', null, board);
      this.annEl = el('div', 'bk-ann', null, root);
      this.reactEl = el('div', 'bk-reacts', null, root);
      this.pauseEl = el('div', 'bk-paused', null, root);
      el('div', 'bk-paused-title', L('Пауза', 'Pause'), this.pauseEl);
      this.paint();
    },
    onShow: function () { var self = this; this.ctrlKey = null; this.paint(); TV.every(250, function () { self.tickPaint(); }); },
    controls: function (list) {
      var key = list.map(function (b) { return b[0] + '|' + b[1]; }).join('|');
      if (key === this.ctrlKey) { return; }
      this.ctrlKey = key;
      var f = TV.focused(), fid = f && f.getAttribute('data-id');
      TV.clear(this.ctrl);
      for (var i = 0; i < list.length; i++) { this.ctrl.appendChild(TV.button(list[i][1], list[i][2], i === 0 ? 'tv-btn--primary' : '', { id: list[i][0] })); }
      if (TV.dialogOpen()) { return; }
      if (!(fid && TV.focus('[data-id="' + fid + '"]', true)) && this.ctrl.firstChild) { TV.focus(this.ctrl.firstChild, true); }
    },
    std: function (first) {
      var self = this, l = [];
      if (first) { l.push(first); }
      if (G.endsAt) { l.push(['more', L('+30 с', '+30 s'), function () { A.party.extend(30); }]); }
      l.push(['view', L('Обзор', 'Overview'), function () { TV.go('recap'); }]);
      l.push(['menu', L('Меню', 'Menu'), function () { self.menu(); }]);
      this.controls(l);
    },
    next: function (label) { this.std(['next', label || L('Дальше', 'Next'), function () { A.party.skip(); }]); },
    paint: function () {
      if (!G || !G.started) { return; }
      if (G.phase === 'end') { var c0 = TV.current(); if (c0 && c0.name === 'game') { TV.replace('final'); } return; }
      var s = G.step || {}, Ex = E();
      A.look(G.world, { alarm: s.k === 'threat' || s.k === 'regime' || s.k === 'dossier' || s.k === 'plot' });
      this.chip.textContent = L('Код ', 'Code ') + (G.code || '') + (hostId() ? L(' · ведёт ', ' · host ') + nm(hostId()) : '');
      this.chip.classList.toggle('is-down', hubStatus !== 'connected');
      this.pauseEl.classList.toggle('is-on', !!G.paused);
      var sub = this.ui.header.querySelector('.tv-title-sub');
      if (sub) { sub.textContent = Ex.round ? L('Раунд ', 'Round ') + Ex.round + L(' из 5', ' of 5') : L('Раздача', 'Dealing'); }
      var sk = s.k + '|' + s.n + '|' + (s.i || 0) + '|' + (s.stage || '');
      if (sk !== this.sceneKey) { this.sceneKey = sk; this.center.classList.remove('tv-anim-fade'); void this.center.offsetWidth; this.center.classList.add('tv-anim-fade'); }
      TV.clear(this.center); TV.clear(this.left); TV.clear(this.right);
      this.tNum = null;
      statusPanel(this.left);
      seats(this.right);
      this.eyebrow.textContent = ''; this.narr.textContent = ''; this.sub.textContent = '';
      var fn = this['ph_' + s.k];
      if (fn) { fn.call(this, s, Ex); }
      this.paintAnn();
      this.tickPaint();
    },
    paintAnn: function () {
      var a = G.ann, show = a && a.until > now();
      if (G.floor && G.floor.until > now()) {
        this.annEl.className = 'bk-ann is-on bk-ann--floor';
        TV.clear(this.annEl); this.annEl.n = -1;
        el('div', 'bk-ann-title', L('Слово берёт ', 'Taking the floor: ') + nm(G.floor.pid), this.annEl);
        el('div', 'bk-ann-text', Math.ceil((G.floor.until - now()) / 1000) + L(' с', ' s'), this.annEl);
        return;
      }
      this.annEl.classList.toggle('is-on', !!show);
      if (show && this.annEl.n !== a.n) {
        this.annEl.n = a.n;
        TV.clear(this.annEl);
        this.annEl.className = 'bk-ann is-on bk-ann--' + a.kind;
        el('div', 'bk-ann-title', a.title, this.annEl);
        if (a.text) { el('div', 'bk-ann-text', a.text, this.annEl); }
      }
    },
    paintReacts: function () {
      if (!this.reactEl || !this.reactEl.parentNode) { return; }
      var t = now(), live = reacts.filter(function (r) { return t - r.at < 3500; }), self = this;
      if (live.length === (this.reactN || 0) && live.length === 0) { return; }
      this.reactN = live.length;
      TV.clear(this.reactEl);
      live.forEach(function (r) {
        var b = el('div', 'bk-react', [el('b', '', r.text), ' ' + r.who], self.reactEl);
        b.style.left = (560 + r.x * 160) + 'px';
        b.style.animationDelay = (-(t - r.at) / 1000).toFixed(2) + 's';
      });
    },
    timer: function (parent, label) {
      var box = el('div', 'bk-timer', null, parent || this.center);
      this.tNum = el('div', 'tv-num tv-num--m bk-timer-num', '', box);
      var tr = el('div', 'tv-progress tv-progress--thick bk-timer-bar', null, box);
      this.tBar = el('div', 'tv-progress-bar', null, tr);
      if (label) { el('div', 'bk-timer-label', label, box); }
      return box;
    },
    stat: function (parent, value, label) { var st = el('div', 'bk-bigstat', null, parent); el('div', 'tv-num tv-num--s', value, st); el('div', 'bk-timer-label', label, st); return st; },
    tickPaint: function () {
      var f = TV.focused();
      if (!TV.dialogOpen() && this.ctrl && this.ctrl.firstChild && (!f || !document.body.contains(f)) && TV.current().name === 'game') { TV.focus(this.ctrl.firstChild, true); }
      if (G && G.ann && (G.ann.until > now()) !== this.annEl.classList.contains('is-on')) { this.paintAnn(); }
      if (G && G.floor) { this.paintAnn(); }
      this.paintReacts();
      if (!G || !G.started || !this.tNum || !this.tNum.parentNode) { return; }
      var lft = A.party.left(), total = G.total || 60000, sec = Math.ceil(lft / 1000);
      this.tNum.textContent = Math.floor(sec / 60) + ':' + (sec % 60 < 10 ? '0' : '') + (sec % 60);
      this.tNum.classList.toggle('is-urgent', lft < 10000);
      this.tBar.style.setProperty('--p', Math.max(0, Math.min(1, lft / total)));
      this.tBar.classList.toggle('is-urgent', lft < 10000);
    },
    ph_deal: function (s, Ex) {
      var self = this, Wd = W(), cata = Wd.cataBy[Ex.cata], n = voters().filter(function (p) { return s.ready[p]; }).length;
      this.eyebrow.textContent = w('cataHead');
      this.narr.textContent = L(cata.ru, cata.en);
      this.sub.textContent = L(cata.dru, cata.den);
      var row = el('div', 'bk-row', null, this.center);
      card(row, w('needHead'), Object.keys(B.tags(cata.needs).ab).map(function (a) { return B.abilName(Wd, a); }).join(', '),
        w('places') + Ex.places + L(' из ', ' of ') + Ex.seats.length + (Wd.id === 'bunker' ? L(' · под землёй ', ' · underground for ') + B.months(cata.months) : ''), 'bk-card--cata tv-anim-pop');
      if (Wd.polis) { var rg = Wd.regBy[Ex.regime]; card(row, L('Правление', 'Government'), L(rg.ru, rg.en), L(rg.dru, rg.den) + ' ' + L(rg.gru, rg.gen), 'bk-card--regime tv-anim-pop'); }
      this.stat(this.center, n + ' / ' + voters().length, w('seenCards'));
      this.controls([['go', L('Начать первый раунд', 'Start round one'), function () {
        if (n < voters().length) {
          TV.dialog({ title: L('Не все посмотрели карты', 'Not everyone has seen their cards'), text: L('Начать всё равно? Карты всегда видны на телефоне.', 'Start anyway? The cards are always on the phone.'),
                      buttons: [{ label: L('Подождать', 'Wait'), primary: true }, { label: L('Начать', 'Start'), onPick: function () { A.party.skip(); } }] });
        } else { A.party.skip(); }
      }], ['view', L('Обзор', 'Overview'), function () { TV.go('recap'); }], ['menu', L('Меню', 'Menu'), function () { self.menu(); }]]);
    },
    ph_banner: function (s, Ex) {
      this.eyebrow.textContent = L('Раунд ', 'Round ') + Ex.round + L(' из 5', ' of 5');
      var b = el('div', 'bk-banner tv-anim-pop', null, this.center);
      el('div', 'bk-banner-n', String(Ex.round), b);
      var r = remaining();
      el('div', 'bk-banner-t', r ? (r === 1 ? w('oneExile') : w('exiles') + r) : L('В этом раунде голосования нет', 'No vote this round'), b);
      this.narr.textContent = Ex.round === 1 ? w('round1') : L('Каждый открывает одну карту', 'Everyone reveals one card');
      this.next();
    },
    ph_hostevent: function () {
      this.eyebrow.textContent = L('Событие', 'Event');
      this.narr.textContent = nm(hostId()) + L(' выбирает событие…', ' is choosing an event…');
      this.timer(null, '');
      this.next(L('Взять выпавшее', 'Take the one drawn'));
    },
    ph_custom: function (s) {
      this.eyebrow.textContent = L('Событие от ведущего', 'An event from the host');
      el('div', 'bk-chronicle bk-custom tv-anim-pop', s.text, this.center);
      this.next();
    },
    ph_event: function (s) {
      var d = W().eventBy[s.id];
      this.eyebrow.textContent = L('Событие', 'Event');
      this.narr.textContent = L(d.ru, d.en);
      this.sub.textContent = L(d.dru, d.den);
      this.effects(s.res);
      this.next();
    },
    effects: function (res) {
      var Ex = E(), box = el('div', 'bk-effects tv-stagger', null, this.center), t = B.deltaText(W(), res.meters);
      if (t) { el('div', 'bk-effect tv-anim-pop', t, box); }
      res.acts.forEach(function (a) {
        var x = '';
        if (a.kind === 'reveal') { x = nm(a.pid) + ' · ' + B.catName(W(), a.cat)[0] + ': ' + B.cardLine(Ex, a.pid, a.cat); }
        if (a.kind === 'peek') { x = L('Следующая угроза: ', 'The next threat: ') + L(W().threatBy[a.threat].ru, W().threatBy[a.threat].en); }
        if (a.kind === 'cure') { x = nm(a.pid) + L(' выздоравливает', ' recovers'); }
        if (a.kind === 'sick') { x = nm(a.pid) + L(' заболевает', ' falls ill'); }
        if (a.kind === 'bagloss') { x = nm(a.pid) + L(' теряет: ', ' loses: ') + B.catName(W(), W().stuff)[0].toLowerCase(); }
        if (a.kind === 'special') { x = nm(a.pid) + L(' получает ещё одну особую карту', ' gets another special card'); }
        if (a.kind === 'place') { x = w('places') + a.places; }
        if (a.kind === 'soulup' || a.kind === 'souldown') { x = L('Чья-то душа ', 'Someone\'s soul ') + (a.kind === 'soulup' ? L('становится лучше', 'grows better') : L('портится', 'grows worse')); }
        if (a.kind === 'hemlock') { x = nm(a.pid) + L(' выпивает цикуту и покидает город', ' drinks the hemlock and leaves the city'); }
        if (x) { el('div', 'bk-effect tv-anim-pop', x, box); }
      });
    },
    ph_dilemma: function (s) {
      var d = W().dilBy[s.id];
      this.eyebrow.textContent = L('Дилемма · решают телефоны', 'Dilemma · the phones decide');
      this.narr.textContent = L(d.ru, d.en);
      this.sub.textContent = L(d.dru, d.den);
      var opts = el('div', 'bk-opts', null, this.center);
      d.opts.forEach(function (o, i) { el('div', 'bk-optcard bk-optcard--' + i, [el('b', '', String(i + 1)), L(o[0], o[1])], opts); });
      var row = el('div', 'bk-row', null, this.center);
      this.stat(row, Object.keys(s.votes).length + ' / ' + voters().length, L('проголосовали', 'voted'));
      this.timer(row, L('на решение', 'to decide'));
      this.std(['close', L('Подвести итог', 'Count the votes'), function () { A.party.skip(); }]);
    },
    ph_eventres: function (s) {
      var d = W().dilBy[s.id];
      this.eyebrow.textContent = L(d.ru, d.en);
      this.narr.textContent = L('Решено: ', 'Decided: ') + s.res.label;
      this.sub.textContent = s.res.text;
      var bars = el('div', 'bk-mini', null, this.center);
      d.opts.forEach(function (o, i) { el('div', 'bk-mini-row' + (i === s.pick ? ' is-top' : ''), L(o[0], o[1]) + ' — ' + s.counts[i], bars); });
      this.effects(s.res);
      this.next();
    },
    ph_room: function (s) {
      var r = W().roomBy[s.id];
      this.eyebrow.textContent = w('roomKicker');
      var c = card(this.center, w('roomHas'), L(r.ru, r.en), L(r.dru, r.den), 'bk-card--room bk-flip');
      var e = B.effects(r.eff, W().meters), bits = [];
      if (B.deltaText(W(), s.meters)) { bits.push(B.deltaText(W(), s.meters)); }
      Object.keys(e.ab).forEach(function (a) { bits.push(B.abilName(W(), a) + ' +' + e.ab[a]); });
      if (s.place) { bits.push(w('places') + (s.place > 0 ? '+' : '') + s.place); }
      if (bits.length) { el('div', 'bk-card-effect', bits.join(' · '), c); }
      this.next();
    },
    ph_threat: function (s) {
      var t = W().threatBy[s.id], Ex = E();
      this.eyebrow.textContent = w('threatWord') + ' ' + Ex.threatsOpen + L(' из ', ' of ') + Ex.threats.length;
      var c = card(this.center, w('threatPrep'), L(t.ru, t.en), L(t.dru, t.den), 'bk-card--threat bk-flip');
      el('div', 'bk-card-effect', L('Поможет: ', 'What helps: ') + Object.keys(B.tags(t.w).ab).map(function (a) { return B.abilName(W(), a); }).join(', ') +
        L(' · если не справитесь: ', ' · if nobody copes: ') + B.deltaText(W(), B.effects(t.fail, W().meters).meters), c);
      this.next();
    },
    ph_decree: function (s) {
      this.eyebrow.textContent = L('Тирания', 'Tyranny');
      this.narr.textContent = nm(s.pid) + L(' издаёт указ…', ' is issuing a decree…');
      this.sub.textContent = L('Вето на изгнание, изгнание без голосования или помилование — тиран решает на телефоне.', 'A veto on exile, exile without a vote, or a pardon — the tyrant decides on the phone.');
      this.timer(null, L('на указ', 'for the decree'));
      this.next(L('Без указа', 'No decree'));
    },
    ph_decreeres: function (s) {
      this.eyebrow.textContent = L('Указ тирана', 'The tyrant\'s decree');
      this.narr.textContent = { exile: L('Изгнание без суда: ', 'Exile without trial: ') + nm(s.target), veto: L('Вето: в этом раунде никого не изгонят', 'Veto: nobody is exiled this round'),
                                pardon: L('Помилование: ', 'Pardon: ') + nm(s.target), none: L('Указа нет', 'No decree') }[s.choice];
      if (s.choice === 'exile' && s.target) { this.dossier(s.target); }
      this.next();
    },
    ph_turn: function (s, Ex) {
      var pid = s.order[s.i];
      this.eyebrow.textContent = (s.lot ? L('Порядок по жребию · ', 'Order by lot · ') : '') + L('Ход ', 'Turn ') + (s.i + 1) + L(' из ', ' of ') + s.order.length;
      this.narr.textContent = nm(pid);
      var row = el('div', 'bk-row bk-turn', null, this.center);
      if (s.stage === 'choose') {
        this.sub.textContent = Ex.round === 1 ? w('round1now') : L('Выбирает карту на телефоне…', 'Choosing a card on the phone…');
        el('div', 'bk-card bk-card--back', [el('div', 'bk-card-back-mark', '?')], row);
        this.timer(row, L('на выбор', 'to choose'));
        this.std(['auto', L('Открыть случайную', 'Reveal a random one'), function () { A.party.revealFor(pid); }]);
        return;
      }
      var t = s.cat ? B.cardText(Ex, pid, s.cat) : null;
      if (t) { var c = card(row, t.kicker, t.title, t.text, 'bk-card--big bk-flip'); if (t.note) { el('div', 'bk-card-note', t.note, c); } }
      this.timer(row, L('на речь', 'to speak'));
      this.sub.textContent = s.auto ? L('Карта открыта по таймеру.', 'The card was revealed when time ran out.') : L('Почему без этого игрока не обойтись? Слушаем.', 'Why can\'t we do without this player? Listen.');
      var others = W().cats.filter(function (k) { return k !== s.cat && Ex.chars[pid].open[k]; });
      if (others.length) { var line = el('div', 'bk-opened', null, this.center); others.forEach(function (k) { el('span', 'bk-opened-chip', B.catName(W(), k)[0] + ': ' + B.cardText(Ex, pid, k).title, line); }); }
      this.std(['next', L('Следующий', 'Next player'), function () { A.party.skip(); }]);
    },
    ph_discuss: function (s) {
      var on = voters().filter(online), n = on.filter(function (p) { return s.ready[p]; }).length;
      this.eyebrow.textContent = L('Обсуждение', 'Discussion') + (remaining() > 1 ? ' · ' + w('exiles') + remaining() : '');
      this.narr.textContent = w('discussQ');
      this.sub.textContent = L('Спорьте! Карты голосования (двойной голос, щит…) играются сейчас.', 'Argue! Vote cards (double vote, shield…) are played now.');
      var row = el('div', 'bk-row', null, this.center);
      this.stat(row, n + ' / ' + Party.nextNeed(Math.max(1, on.length)), L('готовы голосовать', 'ready to vote'));
      this.timer(row, L('до голосования', 'until the vote'));
      this.std(['vote', L('Голосовать сейчас', 'Vote now'), function () { A.party.skip(); }]);
    },
    ph_vote: function () {
      var V = G.V, n = Object.keys(V.votes).length;
      this.eyebrow.textContent = V.revote ? L('Переголосование', 'Revote') : w('voteTitle');
      this.narr.textContent = w('voteTV');
      this.sub.textContent = V.cands.length < E().inside.length ? L('Кандидаты: ', 'Candidates: ') + V.cands.map(nm).join(', ') : (V.skipAllowed ? L('Можно проголосовать за пропуск голосования.', 'You can vote to skip this vote.') : '');
      var row = el('div', 'bk-row', null, this.center);
      if (polis()) {
        var urn = el('div', 'pl-urn', null, row);
        urn.innerHTML = '<svg viewBox="0 0 200 220" aria-hidden="true"><path d="M60 20h80l-6 22c34 14 50 44 50 80 0 50-36 90-84 90s-84-40-84-90c0-36 16-66 50-80z"/><path d="M40 110h120M48 140h104" class="pl-urn-band"/></svg>';
        var shards = el('div', 'pl-shards', null, urn);
        for (var i = 0; i < n; i++) { el('i', 'pl-shard', null, shards).style.setProperty('--i', i); }
      }
      this.stat(row, n + ' / ' + V.voters.length, L('проголосовали', 'voted'));
      this.timer(row, L('на голос', 'to vote'));
      this.std(['close', L('Подвести итог', 'Count the votes'), function () { A.party.skip(); }]);
    },
    ph_result: function (s) {
      var res = s.res, keys = Object.keys(res.counts).filter(function (k) { return res.counts[k] > 0; }).sort(function (a, b) { return res.counts[b] - res.counts[a]; });
      this.eyebrow.textContent = w('counted');
      this.narr.textContent = { out: nm(res.ids[0]), tie: L('Ничья: ', 'A tie: ') + res.ids.map(nm).join(', '), skip: L('Голосование пропущено', 'The vote is skipped'), none: L('Никто не проголосовал', 'Nobody voted') }[res.kind];
      var tieText = { revote: L('Оправдания — и переголосование.', 'Defence speeches — then a revote.'), lot: L('Решит жребий.', 'The lot decides.'), philo: L('Решит философ.', 'A philosopher decides.'),
                      poorer: L('По закону олигархии уходит тот, кто беднее.', 'By oligarchy\'s law, the poorer one goes.'), weaker: L('По закону воинов уходит тот, кто слабее в бою.', 'By the warriors\' law, the weaker fighter goes.') };
      this.sub.textContent = res.kind === 'out' ? L('больше всех голосов', 'has the most votes') : (res.kind === 'tie' ? tieText[s.rule] : (res.kind === 'skip' ? L('Изгнание переносится на потом.', 'The exile is put off until later.') : L('Решит жребий.', 'The lot decides.')));
      var bars = el('div', 'bk-tally' + (polis() ? ' pl-tally' : ''), null, this.center), max = 1;
      keys.forEach(function (k) { max = Math.max(max, res.counts[k]); });
      if (res.skip) { keys.push('skip'); max = Math.max(max, res.skip); }
      keys.slice(0, 6).forEach(function (k, i) {
        var val = k === 'skip' ? res.skip : res.counts[k];
        var row = el('div', 'bk-bar' + (res.ids.indexOf(k) >= 0 ? (res.kind === 'tie' ? ' is-tie' : ' is-top') : ''), null, bars);
        row.style.setProperty('--d', i);
        el('div', 'bk-bar-name', k === 'skip' ? L('Пропустить', 'Skip') : nm(k), row);
        var tr = el('div', 'bk-bar-track', null, row), f = el('div', 'bk-bar-fill', null, tr);
        f.style.setProperty('--p', val / max);
        el('div', 'bk-bar-n', String(Math.round(val * 10) / 10), row);
        if (s.open && k !== 'skip') { el('div', 'bk-bar-who', (res.by[k] || []).map(nm).join(', '), row); }
      });
      this.next();
    },
    ph_defense: function (s) {
      this.eyebrow.textContent = L('Оправдание ', 'Defence ') + (s.i + 1) + L(' из ', ' of ') + s.ids.length;
      this.narr.textContent = nm(s.ids[s.i]);
      this.sub.textContent = polis() && E().regime === 'timo' ? L('Поединок речей: убеди город, что ты нужнее.', 'A duel of speeches: convince the city you are needed more.') : L('Голоса разделились. 30 секунд — потом переголосование.', 'The votes are tied. 30 seconds — then a revote.');
      this.timer(null, L('на речь', 'to speak'));
      this.next(L('Следующий', 'Next'));
    },
    ph_philo: function (s) {
      this.eyebrow.textContent = L('Аристократия', 'Aristocracy');
      this.narr.textContent = L('Решает философ: ', 'The philosopher decides: ') + nm(s.by);
      this.sub.textContent = L('Голоса разделились между: ', 'The votes are tied between: ') + s.ids.map(nm).join(', ');
      this.timer(null, L('на решение', 'to decide'));
      this.next(L('Жребий', 'Draw lots'));
    },
    ph_lot: function (s) {
      this.eyebrow.textContent = s.rule === 'poorer' ? L('Олигархия', 'Oligarchy') : (s.rule === 'weaker' ? L('Тимократия', 'Timocracy') : L('Жребий', 'The lot'));
      this.narr.textContent = s.rule === 'lot' ? w('lot') : L('Закон решает', 'The law decides');
      var box = el('div', 'bk-lot' + (polis() ? ' pl-klero' : ''), null, this.center);
      s.ids.forEach(function (p, i) {
        var c = el('div', 'bk-lot-slot' + (p === s.pick ? ' is-pick' : ''), null, box);
        c.style.setProperty('--i', i);
        el('div', 'bk-lot-ball', null, c);
        el('div', 'bk-lot-name', nm(p), c);
      });
      this.next();
    },
    ph_after: function (s) {
      this.eyebrow.textContent = L('Последний шанс', 'Last chance');
      this.narr.textContent = s.revote ? L('Пересчёт!', 'Recount!') : (s.pid ? nm(s.pid) + w('leaving') : L('Изгнание отменено', 'The exile is cancelled'));
      this.sub.textContent = L('Если у кого-то есть карта «после итогов» — сейчас самое время.', 'If anyone has an “after the result” card, now is the time.');
      this.timer(null, '');
      this.next();
    },
    dossier: function (pid) {
      var Ex = E(), wall = el('div', 'bk-dossier tv-stagger' + (W().cats.length > 8 ? ' is-9' : ''), null, this.center);
      W().cats.forEach(function (k) {
        var t = B.cardText(Ex, pid, k), c = el('div', 'bk-dcard tv-anim-pop', null, wall);
        el('div', 'bk-dcard-k', t.kicker, c);
        el('div', 'bk-dcard-t', t.title, c);
        if (t.text) { el('div', 'bk-dcard-x', t.text, c); }
      });
      if (Ex.traitor === pid) { el('div', 'bk-dcard bk-dcard--traitor tv-anim-pop', [el('div', 'bk-dcard-k', L('Тайная роль', 'Secret role')), el('div', 'bk-dcard-t', w('traitor') + '!')], wall); }
    },
    ph_dossier: function (s) {
      this.eyebrow.textContent = w('dossier');
      this.narr.textContent = nm(s.pid);
      this.dossier(s.pid);
      this.next();
    },
    ph_regime: function (s) {
      var Wd = W();
      this.eyebrow.textContent = { souls: L('Круг Платона · души испортились', 'Plato\'s cycle · the souls have decayed'), card: L('Круг Платона', 'Plato\'s cycle'), decline: L('Круг Платона · упадок', 'Plato\'s cycle · decline'),
                                   restore: L('Царь-философ', 'The philosopher-king'), fall: L('Тиран свергнут', 'The tyrant has fallen') }[s.why] || L('Круг Платона', 'Plato\'s cycle');
      this.narr.textContent = L(Wd.regBy[s.from].ru, Wd.regBy[s.from].en) + ' → ' + L(Wd.regBy[s.to].ru, Wd.regBy[s.to].en);
      this.sub.textContent = L(Wd.regBy[s.to].rru, Wd.regBy[s.to].ren);
      var ring = el('div', 'pl-ring', null, this.center);
      B.CYCLE.forEach(function (r, i) {
        var n = el('div', 'pl-ring-node' + (r === s.to ? ' is-to' : '') + (r === s.from ? ' is-from' : ''), null, ring);
        n.style.setProperty('--i', i);
        el('div', 'pl-ring-name', L(Wd.regBy[r].ru, Wd.regBy[r].en), n);
      });
      if (s.pid && s.to === 'tyranny') { el('div', 'bk-effect tv-anim-pop', nm(s.pid) + L(' становится тираном', ' becomes the tyrant'), this.center); }
      if (s.pid && s.why === 'restore') { el('div', 'bk-effect tv-anim-pop', nm(s.pid) + L(' — царь-философ', ' — the philosopher-king'), this.center); }
      this.next();
    },
    ph_plot: function (s) {
      this.eyebrow.textContent = L('Заговор', 'The conspiracy');
      this.narr.textContent = s.kind === 'fall' ? L('Тиран свергнут!', 'The tyrant is overthrown!') : L('Заговор раскрыт', 'The plot is uncovered');
      this.sub.textContent = s.kind === 'fall' ? nm(s.pid) + L(' изгнан. Заговорщиков: ', ' is exiled. Plotters: ') + s.n : nm(s.pid) + L(' схвачен и изгнан. Остальные затаились.', ' is seized and exiled. The others lie low.');
      this.dossier(s.pid);
      this.next();
    },
    ph_freveal: function (s, Ex) {
      this.eyebrow.textContent = L('Финал', 'The finale');
      this.narr.textContent = w('survivors');
      this.sub.textContent = L('Все карты открыты.', 'Every card is revealed.');
      var grid = el('div', 'bk-final-grid' + (Ex.inside.length > 4 ? ' is-dense' : ''), null, this.center);
      Ex.inside.forEach(function (p) {
        var col = el('div', 'bk-fcol tv-anim-rise', null, grid);
        el('div', 'bk-fcol-name', nm(p), col);
        W().cats.slice(0, 4).forEach(function (k) { el('div', 'bk-fcol-line', B.cardText(Ex, p, k).title, col); });
      });
      this.next();
    },
    ph_perks: function (s) {
      var Ex = E(), box = el('div', 'bk-effects tv-stagger', null, this.center);
      this.eyebrow.textContent = L('Финал', 'The finale');
      this.narr.textContent = w('bring');
      s.perks.slice(0, 8).forEach(function (pk) { el('div', 'bk-effect tv-anim-pop', nm(pk.pid) + ' · ' + B.cardText(Ex, pk.pid, pk.cat).title + ': ' + B.deltaText(W(), pk.meters), box); });
      if (!s.perks.length) { el('div', 'bk-effect', L('Ничего особенного — только руки и головы.', 'Nothing special — just hands and heads.'), box); }
      if (s.crowd) { el('div', 'bk-effect is-bad', L('Лишних людей: ', 'Extra people: ') + s.crowd + L(' — тесно', ' — overcrowded'), box); }
      this.next();
    },
    ph_court: function (s) {
      var Ex = E(), th = W().threatBy[Ex.threats[s.t]], n = voters().filter(function (p) { return G.courtDone && G.courtDone[p]; }).length;
      this.eyebrow.textContent = w('court') + ' · ' + (s.t + 1) + L(' из ', ' of ') + Ex.threats.length;
      this.narr.textContent = L(th.ru, th.en);
      this.sub.textContent = L('На телефонах: кто полезен против этой угрозы? ▲ или ▼ каждому.', 'On your phones: who is useful against this threat? ▲ or ▼ for each.');
      var row = el('div', 'bk-row', null, this.center);
      this.stat(row, n + ' / ' + voters().length, L('вынесли решение', 'have given verdicts'));
      this.timer(row, L('на суд', 'for the court'));
      this.std(['next', L('Подвести итог', 'Close the court'), function () { A.party.skip(); }]);
    },
    ph_tres: function (s) {
      var Ex = E(), res = s.res, th = W().threatBy[res.id];
      this.eyebrow.textContent = w('threatWord') + ' ' + (s.t + 1) + L(' из ', ' of ') + Ex.threats.length;
      this.narr.textContent = L(th.ru, th.en);
      var box = el('div', 'bk-score', null, this.center);
      function part(label, v, sub) { var p = el('div', 'bk-score-part', null, box); el('div', 'bk-score-v', v === null ? '—' : Math.round(v * 100) + '%', p); el('div', 'bk-score-l', label, p); if (sub) { el('div', 'bk-score-s', sub, p); } }
      part(L('По картам', 'By the cards'), res.rule, res.have + ' / ' + res.need);
      part(w('court'), res.court, res.court === null ? L('не было', 'none') : '▲ ' + res.up + ' · ▼ ' + res.down);
      part(L('Итог', 'Total'), res.final, res.host !== undefined ? L('решение ведущего', 'the host\'s ruling') : (res.luck >= 0 ? L('удача +', 'luck +') : L('удача ', 'luck ')) + Math.round(res.luck * 100) + '%');
      el('div', 'bk-verdict ' + (res.ok ? 'is-ok' : 'is-bad') + ' tv-anim-pop', res.ok ? L('Справились', 'Overcome') : L('Не справились', 'Not overcome'), this.center);
      this.sub.textContent = res.ok ? L(th.okru, th.oken).replace('{who}', res.who ? nm(res.who) : L('кто-то из своих', 'one of them')) : L(th.failru, th.failen);
      this.next(hostId() ? L('Дальше (ждём ведущего)', 'Next (the host confirms)') : null);
    },
    ph_outsideq: function () {
      var Ex = E(), outs = Ex.outList.filter(function (p) { return !Ex.left[p]; });
      this.eyebrow.textContent = w('outsideCap');
      this.narr.textContent = w('outsideGroup');
      this.sub.textContent = w('storm') + L(' — или ', ' — or ') + w('camp').toLowerCase() + '?';
      var row = el('div', 'bk-row', null, this.center);
      this.stat(row, outs.filter(function (p) { return G.outq[p]; }).length + ' / ' + outs.length, L('решили', 'decided'));
      this.timer(row, '');
      this.next();
    },
    ph_speech: function (s) {
      this.eyebrow.textContent = L('Награды', 'Badges');
      this.narr.textContent = L('Чьи речи были лучшими?', 'Whose speeches were the best?');
      this.sub.textContent = L('Голосуйте на телефонах.', 'Vote on your phones.');
      var row = el('div', 'bk-row', null, this.center);
      this.stat(row, Object.keys(s.votes).length + ' / ' + voters().length, L('проголосовали', 'voted'));
      this.timer(row, '');
      this.next();
    },
    ph_epi: function (s) {
      var ch = G.F.chapters[s.i];
      this.eyebrow.textContent = w('chronicle');
      this.narr.textContent = ch.when;
      var scroll = el('div', 'bk-chronicle ' + A.skin(G.world), null, this.center);
      ch.lines.forEach(function (ln, i) { el('p', 'bk-chron-line', ln, scroll).style.setProperty('--d', i); });
      this.next(s.i + 1 < G.F.chapters.length ? null : L('Итоги', 'Results'));
    },
    togglePause: function () { if (G.paused) { A.party.resume(); } else { A.party.pause(); } this.ctrlKey = null; this.paint(); },
    menu: function () {
      var wasPaused = G.paused;
      A.party.pause();
      var btns = [{ label: L('Продолжить', 'Continue'), primary: true, onPick: function () { A.party.resume(); } }];
      if (G.endsAt) { btns.push({ label: L('+30 секунд', '+30 seconds'), onPick: function () { A.party.extend(30); if (!wasPaused) { A.party.resume(); } } }); }
      btns.push({ label: L('Исключить игрока', 'Remove a player'), onPick: function () { TV.go('kick'); } });
      btns.push({ label: L('Сразу к финалу', 'Skip to the finale'), onPick: function () {
        TV.dialog({ title: L('Завершить партию?', 'End the game?'), text: L('Итоги подведут сейчас: кто внутри — тот и остался.', 'The results are counted now: whoever is inside stays inside.'),
                    buttons: [{ label: L('Нет', 'No'), primary: true }, { label: L('Да', 'Yes'), onPick: function () { A.party.finish(); } }] });
      } });
      btns.push({ label: L('Выйти в меню', 'To the menu'), onPick: function () { TV.home(); } });
      TV.dialog({ title: L('Пауза', 'Pause'), text: L('Таймер остановлен. Партию можно продолжить и после выхода в меню.', 'The timer is stopped. You can continue the game after going to the menu.'), buttons: btns,
                  onClose: function () { if (!wasPaused) { A.party.resume(); } } });
    },
    onKey: function (key) {
      if (key === TV.KEY.BACK) { this.menu(); return true; }
      if (key === TV.KEY.BLUE) { TV.go('recap'); return true; }
      if (key === TV.KEY.PLAYPAUSE || key === TV.KEY.PAUSE || key === TV.KEY.PLAY) { this.togglePause(); return true; }
      return false;
    }
  };
  TV.screen('game', GAME);
  A.onChange(function () {
    var c = TV.current();
    if (!c) { return; }
    if (c.name === 'lobby') { LOBBY.paint(); } else if (c.name === 'game') { GAME.paint(); } else if ((c.name === 'recap' || c.name === 'kick') && G && G.phase === 'end') { TV.replace('final'); }
  });

  /* ------------------------------------------------------------------ overview */
  TV.screen('recap', {
    render: function (root) {
      var Ex = E(), Wd = W();
      root.classList.add('bk-recap-screen');
      var ui = TV.layout(root, { title: A.title(), sub: L('Обзор', 'Overview'), hints: [['▲ ▼', L('листать', 'scroll')], [L('Назад', 'Back'), L('к игре', 'to the game')]] });
      var wrap = el('div', 'bk-recap', null, ui.body);
      statusPanel(el('div', 'bk-left', null, wrap));
      var tbl = el('div', 'bk-table tv-scroll', null, wrap);
      var head = el('div', 'bk-trow bk-trow--head', null, tbl);
      el('div', 'bk-tcell bk-tname', L('Игрок', 'Player'), head);
      Wd.cats.forEach(function (k) { el('div', 'bk-tcell', B.catName(Wd, k)[0], head); });
      Ex.seats.forEach(function (p, i) {
        var r = el('div', 'bk-trow' + (isIn(p) ? '' : ' is-out'), null, tbl);
        r.setAttribute('data-focus', '');
        r.setAttribute('data-id', 'row-' + i);
        if (i === 0) { r.setAttribute('data-autofocus', ''); }
        el('div', 'bk-tcell bk-tname', nm(p), r);
        Wd.cats.forEach(function (k) { el('div', 'bk-tcell' + (Ex.chars[p].open[k] ? '' : ' is-hidden'), Ex.chars[p].open[k] ? B.cardText(Ex, p, k).title : '?', r); });
      });
    },
    onShow: function () { A.look(G ? G.world : A.world); }
  });

  /* -------------------------------------------------------------------- kick */
  TV.screen('kick', {
    render: function (root) {
      var ui = TV.layout(root, { title: A.title(), sub: L('Исключить игрока', 'Remove a player'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('исключить', 'remove')], [L('Назад', 'Back'), L('назад', 'back')]] });
      el('p', 'tv-lead', L('Исключённый игрок выбывает, его карты открываются. Телефон вернётся на экран входа.', 'A removed player is out and their cards are revealed. Their phone goes back to the join screen.'), ui.body);
      var grid = el('div', 'bk-kick tv-mt-2', null, ui.body);
      var list = G && G.E ? G.E.seats.filter(function (p) { return inGame(p); }) : [];
      list.forEach(function (id, i) {
        var c = el('div', 'bk-pchip', null, grid);
        c.setAttribute('data-focus', '');
        c.setAttribute('data-id', 'k-' + i);
        if (!i) { c.setAttribute('data-autofocus', ''); }
        el('span', 'bk-pchip-name', nm(id), c);
        c.addEventListener('click', function () {
          TV.dialog({ title: L('Исключить: ', 'Remove ') + nm(id) + '?', text: L('Это нельзя отменить.', 'This can\'t be undone.'),
                      buttons: [{ label: L('Нет', 'No'), primary: true }, { label: L('Исключить', 'Remove'), onPick: function () { TV.back(); kick(id); } }] });
        });
      });
      if (!list.length) { grid.appendChild(TV.button(L('Назад', 'Back'), function () { TV.back(); }, 'tv-btn--primary')); }
    },
    onShow: function () { A.look(G ? G.world : A.world); }
  });

  /* ------------------------------------------------------------------- final */
  TV.screen('final', {
    render: function (root) {
      var self = this, F = G.F, Ex = E(), Wd = W();
      root.classList.add('bk-final-screen');
      var ui = TV.layout(root, { title: A.title(), sub: L('Итоги', 'Results'), hints: [['▲ ▼ ◀ ▶', L('выбор и листать', 'select and scroll')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var wrap = el('div', 'bk-final', null, ui.body);
      var lft = el('div', 'bk-final-left', null, wrap);
      var ban = el('div', 'bk-verdict-big is-' + F.level + ' tv-anim-pop', null, lft);
      if (Wd.polis && F.alive) {
        var wreath = el('div', 'pl-wreath', null, ban);
        var leaves = '';
        for (var li = 0; li < 7; li++) {
          var a1 = 200 - li * 22, a2 = -20 + li * 22;
          leaves += '<ellipse cx="' + (60 + 46 * Math.cos(a1 * Math.PI / 180)).toFixed(1) + '" cy="' + (60 + 46 * Math.sin(a1 * Math.PI / 180)).toFixed(1) + '" rx="11" ry="5" transform="rotate(' + (a1 + 70) + ' ' + (60 + 46 * Math.cos(a1 * Math.PI / 180)).toFixed(1) + ' ' + (60 + 46 * Math.sin(a1 * Math.PI / 180)).toFixed(1) + ')"/>';
          leaves += '<ellipse cx="' + (60 + 46 * Math.cos(a2 * Math.PI / 180)).toFixed(1) + '" cy="' + (60 + 46 * Math.sin(a2 * Math.PI / 180)).toFixed(1) + '" rx="11" ry="5" transform="rotate(' + (a2 - 70) + ' ' + (60 + 46 * Math.cos(a2 * Math.PI / 180)).toFixed(1) + ' ' + (60 + 46 * Math.sin(a2 * Math.PI / 180)).toFixed(1) + ')"/>';
        }
        wreath.innerHTML = '<svg viewBox="0 0 120 120" aria-hidden="true">' + leaves + '</svg>';
      }
      el('div', 'bk-verdict-title', w('verdict_' + F.level), ban);
      var modeLine = A.modeName(G.opts.mode) + ' · ' + L('прочность ', 'strength ') + F.hp + '%';
      if (G.opts.mode === 'rebirth') { modeLine += ' · ' + (F.pair ? L('род продолжится', 'humanity goes on') : L('пары для продолжения рода нет', 'no couple to carry on humanity')); }
      if (Wd.polis) { modeLine += ' · ' + L(Wd.regBy[Ex.regime].ru, Wd.regBy[Ex.regime].en) + (F.regimeGoal ? L(' — золотой век', ' — a golden age') : ''); }
      el('div', 'bk-verdict-sub', modeLine, ban);
      var winners = Ex.seats.filter(function (p) { return F.win[p]; });
      var wl = el('div', 'bk-winners', null, lft);
      el('div', 'tv-eyebrow', L('Победили', 'Winners'), wl);
      el('div', 'bk-winners-list', winners.length ? winners.map(nm).join(', ') : L('никто', 'nobody'), wl);
      var facts = el('div', 'bk-final-facts', null, lft);
      if (Ex.traitor) { el('div', 'bk-fact', w('traitor') + ': ' + nm(Ex.traitor) + (F.alive ? L(' — проиграл', ' — lost') : L(' — победил', ' — won')), facts); }
      if (F.outside) { el('div', 'bk-fact', w('outsideCap') + ': ' + (F.outside.choice === 'storm' ? w('storm') : w('camp')).toLowerCase() + ' — ' + (F.outside.win ? L('победа', 'won') : L('поражение', 'lost')), facts); }
      var badges = { useful: L('Самый полезный', 'Most useful'), speech: L('Лучшая речь', 'Best speech'), schemer: L('Интриган', 'Schemer'), prophet: L('Пророк', 'Prophet'), tough: L('Выжил вопреки', 'Against the odds'), fav: L('Любимец зрителей', 'Audience favourite'), sprophet: L('Лучший прогноз среди зрителей', 'Best forecast in the audience') };
      F.badges.forEach(function (b) { el('div', 'bk-fact bk-badge', '★ ' + badges[b.id] + ': ' + nm(b.pid), facts); });
      var row = el('div', 'tv-row bk-final-btns', null, lft);
      row.appendChild(TV.button(L('Ещё партия', 'Play again'), function () { A.party.backToLobby(); TV.home(); TV.go('lobby'); }, 'tv-btn--primary', { id: 'again', autofocus: true }));
      row.appendChild(TV.button(L('В меню', 'Menu'), function () { self.leave(); }, '', { id: 'menu' }));
      var nv = room && present().length && room.voteButtons ? room.voteButtons([row.children[0], row.children[1]], { key: 'final' + G.games + ':' + Date.now() }) : null;
      if (nv) { el('div', 'bk-vote', [nv.badge()], lft); }
      var right = el('div', 'bk-final-right tv-scroll', null, wrap);
      el('div', 'tv-eyebrow', L('Все игроки', 'Everyone'), right);
      Ex.seats.forEach(function (p, i) {
        var r = el('div', 'bk-frow' + (isIn(p) ? ' is-in' : '') + (F.win[p] ? ' is-won' : ''), null, right);
        r.setAttribute('data-focus', '');
        r.setAttribute('data-id', 'f-' + i);
        el('div', 'bk-frow-name', nm(p) + ' · ' + (isIn(p) ? w('insideLow') : w('outsideLow')), r);
        el('div', 'bk-frow-line', W().cats.slice(0, 2).map(function (k) { return B.cardText(Ex, p, k).title; }).join(' · '), r);
        var g = F.goals[p];
        if (Ex.chars[p].goal) { el('div', 'bk-frow-goal' + (g ? ' is-ok' : ''), (g ? '✓ ' : '✕ ') + B.goalText(Ex, p, nm), r); }
        if (F.bets[p] !== undefined) { el('div', 'bk-frow-goal' + (F.bets[p] ? ' is-ok' : ''), L('Ставки угаданы: ', 'Bets right: ') + F.bets[p] + L(' из 2', ' of 2'), r); }
      });
    },
    onShow: function () { A.look(G.world, { hero: true }); },
    leave: function () { closeRoom(); TV.home(); },
    onKey: function (key) {
      if (key === TV.KEY.BACK) {
        var self = this;
        TV.dialog({ title: L('Выйти в меню?', 'Go to the menu?'), text: L('Комната закроется, телефоны отключатся.', 'The room will close and phones will disconnect.'),
                    buttons: [{ label: L('Остаться', 'Stay'), primary: true }, { label: L('Выйти', 'Exit'), onPick: function () { self.leave(); } }] });
        return true;
      }
      return false;
    }
  });
})();
