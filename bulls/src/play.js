/* «Быки и коровы» / Bulls and Cows — the game: 1–4 players (a phone, the remote or the computer each), the room on
   the party hub (optional: without it the remote and the computer still play), the lobby, the flow (set the codes ->
   start -> guesses -> over), the timer, the computer and the hints (both in slices between frames), the phone views,
   host and spectators, and the TV screens: lobby, the safes, kick, final. The game lives in G (memory + localStorage),
   the rules in Bulls (engine.js). Secret codes are never drawn on the TV before the end. */
(function () {
  'use strict';
  var A = Bc, B = Bulls, el = TV.el;
  var room = null, G = null, hubStatus = 'offline', role = null;
  var SESSION = Math.random().toString(36).slice(2, 7);   /* view ids never repeat across TV restarts */
  var cur = {}, seq = 0, reacts = [], reactAt = {};
  var START_MS = 1800, OVER_MS = 3800;
  A.AI_WALL = 6000;         /* the computer's search stops after this long on the clock, however slow the TV */

  function now() { return Date.now(); }
  var lastSaved = '';
  function save() {
    if (!G) { return; }
    var s = JSON.stringify(G);
    if (s !== lastSaved) { lastSaved = s; try { window.localStorage.setItem('tv.bulls.party', s); } catch (e) { lastSaved = ''; } }
  }
  function fresh(code) {
    var seats = [];
    for (var i = 0; i < 4; i++) { seats.push({ kind: A.cfg.seats[i], pid: null }); }
    return { v: 1, code: code, phase: 'lobby', players: {}, order: [], started: false, games: 0, hist: [], score: {}, draws: 0,
             seats: seats, np: A.seatCount(), first: 0 };
  }
  function E() { return G && G.E; }
  function ensureG() {
    if (G) { return G; }
    var saved = TV.store.get('party', null);
    G = saved && saved.v === 1 && saved.seats ? saved : fresh(null);
    G.score = G.score || {}; G.hist = G.hist || [];
    return G;
  }

  A.party = {
    state: function () { return G; },
    room: function () { return room; },
    inGame: function () { return !!(G && G.started && G.phase === 'game'); },
    resumable: function () { var g = G || TV.store.get('party', null); return g && g.started && g.phase === 'game' && g.E ? g : null; },
    cur: function () { return cur; },
    tick: function () { tick(); },
    repaint: function () { syncSeats(); for (var i = 0; i < listeners.length; i++) { listeners[i](); } pushAll(); },
    hubStatus: function () { return hubStatus; }
  };

  /* ---------------------------------------------------------------- players */
  function entries() { var out = [], i; if (!G) { return out; } for (i = 0; i < G.order.length; i++) { if (G.players[G.order[i]]) { out.push(G.players[G.order[i]]); } } return out; }
  function present() { return entries().filter(function (e) { return !e.gone; }); }
  function hostId() { return role && role.id() && G && G.players[role.id()] && !G.players[role.id()].gone ? role.id() : null; }
  function nm(id) { return G && G.players[id] ? G.players[id].name : '?'; }
  function online(id) { var p = room && room.player(id); return !!(p && p.online); }
  function np() { return G.E ? G.E.np : G.np; }
  function seat(i) { return G.seats[i]; }
  function kindOf(i) { return G.seats[i] ? G.seats[i].kind : 'phone'; }
  function seatList() { var out = []; for (var i = 0; i < np(); i++) { out.push(i); } return out; }
  function seatOf(pid) { for (var i = 0; i < np(); i++) { var s = G.seats[i]; if (s.kind === 'phone' && s.pid === pid) { return i; } } return -1; }
  function remotes() { return seatList().filter(function (i) { return kindOf(i) === 'remote'; }); }
  /* a seat in words: the phone's player, «Пульт · 2», «Компьютер · сложный» */
  function seatName(i, short) {
    var s = G.seats[i];
    if (!s) { return '?'; }
    if (s.kind === 'phone') { return s.pid && G.players[s.pid] ? G.players[s.pid].name : L('Телефон', 'Phone'); }
    if (s.kind === 'remote') { return remotes().length > 1 ? L('Пульт · ', 'Remote · ') + (i + 1) : L('Пульт', 'Remote'); }
    var ais = seatList().filter(function (j) { return A.isAi(kindOf(j)); }).length;
    if (short) { return L('Компьютер', 'Computer') + (ais > 1 ? ' ' + (i + 1) : ''); }
    return A.kindName(s.kind);
  }
  A.party.seatName = function (i) { return G ? seatName(i) : ''; };
  function ident(i) { var s = G.seats[i]; return s.kind === 'phone' ? 'p:' + s.pid : (s.kind === 'remote' ? 'r:' + i : 'ai:' + s.kind + ':' + i); }
  function humanSeat(i) { return !A.isAi(kindOf(i)); }
  /* sides (who guesses) and locks (whose code): names and colours */
  function sideName(s, short) {
    var Ex = E();
    if (!Ex || !Ex.sides[s]) { return '?'; }
    if (Ex.teams) { return A.teamName(s) + (short ? '' : ': ' + Ex.sides[s].m.map(function (i) { return seatName(i, true); }).join(' + ')); }
    return seatName(Ex.sides[s].m[0], short);
  }
  function sideColor(s) { var Ex = E(); return A.COLORS[Ex && Ex.sides[s] ? Ex.sides[s].m[0] % 4 : 0]; }
  function lockName(l) {
    var Ex = E(), L0 = Ex.locks[l];
    if (!L0.s.length) { return Ex.mode === 'daily' ? L('Код дня', 'The code of the day') : L('Компьютер', 'Computer'); }
    if (Ex.teams) { return A.teamName(B.sideOf(Ex, L0.s[0])); }
    return seatName(L0.s[0], true);
  }
  A.party.sideName = function (s) { return G && G.E ? sideName(s) : ''; };
  function ensure(hp) {
    var e = G.players[hp.id];
    if (!e) {
      e = G.players[hp.id] = { id: hp.id, name: hp.name, gone: false, watch: false };
      G.order.push(hp.id);
    }
    e.name = hp.name; e.gone = false;
    return e;
  }
  function drop(id) { delete G.players[id]; var i = G.order.indexOf(id); if (i >= 0) { G.order.splice(i, 1); } }
  function syncSeats() {
    if (!G) { return; }
    var lobby = !G.started || G.phase === 'lobby', k, s;
    if (lobby) { A.fixSeats(); G.np = A.seatCount(); for (k = 0; k < 4; k++) { G.seats[k].kind = A.cfg.seats[k]; } }
    for (k = 0; k < 4; k++) {
      s = G.seats[k];
      if (s.kind !== 'phone' || k >= np()) { s.pid = null; continue; }
      var p = s.pid && G.players[s.pid];
      if (!p || p.gone || (lobby && p.watch)) { s.pid = null; }
    }
    for (k = 0; k < np(); k++) {
      s = G.seats[k];
      if (s.kind !== 'phone' || s.pid || (!lobby && G.phase !== 'game')) { continue; }
      var list = present();
      for (var i = 0; i < list.length; i++) {
        var e = list[i];
        if (seatOf(e.id) >= 0 || (lobby && e.watch)) { continue; }
        if (!lobby && !online(e.id)) { continue; }
        s.pid = e.id;
        if (!lobby) { e.watch = false; announce(L('Телефон вернулся', 'A phone is back'), e.name + L(' играет за игрока ', ' plays as player ') + (k + 1)); }
        break;
      }
    }
    if (lobby) { present().forEach(function (e) { if (!e.watch && seatOf(e.id) < 0) { e.watch = true; } }); }
  }
  A.party.cycleSeat = function (i) {
    ensureG();
    A.nextKind(i, A.hub.ok === false || (!room && hubStatus !== 'connected') ? false : true);
    A.fixSeats();
    A.saveCfg();
    changed();
  };
  /* «Поменять»: the seats move one place round (who guesses first changes) */
  A.party.swap = function () {
    ensureG();
    var n = A.seatCount();
    if (A.cfg.mode === 'ai') { return; }
    var kinds = A.cfg.seats.slice(0, n), pids = G.seats.slice(0, n).map(function (s) { return s.pid; });
    kinds.unshift(kinds.pop()); pids.unshift(pids.pop());
    for (var i = 0; i < n; i++) { A.cfg.seats[i] = kinds[i]; G.seats[i].kind = kinds[i]; G.seats[i].pid = pids[i]; }
    A.saveCfg();
    changed();
  };
  function notReady() {
    syncSeats();
    for (var k = 0; k < np(); k++) {
      var s = G.seats[k];
      if (s.kind === 'phone' && !s.pid) { return !room ? L('Для телефона нужен хаб — выберите пульт или компьютер', 'A phone needs the hub — choose the remote or the computer') : L('Ждём телефон для игрока ', 'Waiting for a phone for player ') + (k + 1); }
    }
    var C = A.cfg;
    if (C.kind === 'words' && C.mode !== 'daily' && !B.hasWords(C.dict)) { return L('Нет словаря этого языка', 'No word list for this language'); }
    return '';
  }
  A.party.notReady = function () { return G ? notReady() : ''; };

  /* -------------------------------------------------------------- the flow */
  function timed(k) {
    var Ex = E();
    return (k === 'turn' || k === 'start') && G.opts.timer && Ex && !Ex.over && !Ex.race && Ex.phase === 'play' && !A.isAi(kindOf(B.guesser(Ex, Ex.turn)));
  }
  function setStep(k, data) {
    var s = data || {};
    s.k = k;
    G.stepSeq = (G.stepSeq || 0) + 1;
    s.n = G.stepSeq;
    s.t0 = now();
    G.step = s;
    G.endsAt = 0; G.total = 0; G.left = 0;
    if (timed(k)) {
      G.total = G.opts.timer * 1000;
      if (G.paused) { G.left = G.total; }
      G.endsAt = now() + G.total;
    }
    G.tk = 0; G.tkSecs = G.opts.timer || 0;
    G.flash = {}; G.giveAsk = {};
    changed();
    work();
  }
  function stat(key, add) { A.stat(key, add); }
  /* the rules of a game: the settings, or those of a quick start (practice, the code of the day on the remote) */
  function optsFor(over) {
    var C = JSON.parse(JSON.stringify(A.cfg)), k;
    for (k in over || {}) { if (over.hasOwnProperty(k)) { C[k] = over[k]; } }
    return C;
  }
  function startGame(first, over) {
    ensureG();
    if (over) {
      G.np = over.np; for (var q = 0; q < 4; q++) { G.seats[q].kind = over.seats[q] || 'phone'; if (G.seats[q].kind !== 'phone') { G.seats[q].pid = null; } }
    } else {
      var why = notReady();
      if (why) { TV.sfx('bad'); TV.toast(why); return false; }
    }
    if (role) { role.close(); }
    aiStop();
    var C = optsFor(over);
    G.started = true; G.phase = 'game';
    G.opts = C;
    G.quick = over ? over : null;
    var emode = C.mode === 'ai' ? (C.role === 'guess' ? 'watch' : 'duel') : C.mode, spec, code;
    var n = over ? over.np : A.seatCount(C);
    if (C.mode === 'daily') { var d = B.daily(B.dateKey(), C.kind, LANG); spec = d.spec; code = d.code; G.day = B.dateKey(); }
    else { spec = A.spec(C); }
    G.np = n;
    var seed = SESSION + ':' + now();
    G.E = B.newGame({ spec: spec, mode: emode, np: n, teams: C.teams && n === 4, first: +first || 0, fair: C.fair, max: C.mode === 'daily' ? 0 : C.max,
                      seed: seed, code: code, at: now() });
    var Ex = G.E, r = B.rng(seed + ':codes');
    G.first = Ex.first;
    /* the computer's codes at once */
    Ex.locks.forEach(function (Lk, l) {
      if (Lk.set || !Lk.s.length || !Lk.s.every(function (i) { return A.isAi(kindOf(i)); })) { return; }
      B.setCode(Ex, l, B.randomCode(Ex.spec, r, kindOf(Lk.s[0]) === 'hard' ? 2 : 1), now());
    });
    G.games = (G.games || 0) + 1;
    G.paused = false; G.last = null; G.ann = null;
    cands = {}; left = {};
    cur = {};
    setStep(Ex.phase === 'play' ? 'start' : 'set');
    A.cue('start');
    return true;
  }
  A.party.start = function () { return startGame(0); };
  /* practice / the code of the day on the remote: straight into the game, no lobby */
  A.party.quick = function (mode) {
    ensureG();
    if (G.started && G.phase === 'game') { A.party.backToLobby(); }
    var over = { mode: mode, np: 1, seats: ['remote', 'phone', 'phone', 'phone'] };
    if (mode === 'solo' && A.cfg.mode !== 'solo') { over.kind = A.cfg.kind; }
    if (startGame(0, over)) { TV.go('game'); }
  };
  A.party.rematch = function () {
    if (!G) { return false; }
    var n = G.E ? G.E.sides.length : 1, f = ((G.first || 0) + 1) % Math.max(1, n), q = G.quick;
    G.phase = 'lobby'; G.started = false;
    if (startGame(f, q || null)) { return true; }
    A.party.backToLobby();
    return false;
  };
  function inPlay(evenPaused) {
    var Ex = E();
    return !!(Ex && !Ex.over && G.phase === 'game' && G.step && (G.step.k === 'turn' || G.step.k === 'start') && Ex.phase === 'play' && (evenPaused || !G.paused));
  }
  /* may this seat guess now? (evenPaused: it would, but for the pause) */
  function canGuess(i, evenPaused) {
    var Ex = E();
    if (!inPlay(evenPaused)) { return false; }
    var s = B.sideOf(Ex, i);
    if (s < 0 || !B.live(Ex, s) || B.guesser(Ex, s) !== i) { return false; }
    return Ex.race || Ex.turn === s;
  }
  A.party.canGuess = function (i) { return G ? canGuess(i) : false; };
  function flash(i, text) { G.flash = G.flash || {}; G.flash[i] = { n: ((G.flash[i] && G.flash[i].n) || 0) + 1, text: text }; }
  /* a secret code from a phone, the remote or the computer */
  function doSet(i, code) {
    var Ex = E();
    if (!Ex || Ex.phase !== 'set' || G.phase !== 'game' || G.paused) { return { ok: false, why: 'phase' }; }
    var l = B.lockOf(Ex, i);
    if (l < 0 || Ex.locks[l].set) { return { ok: false, why: 'phase' }; }
    var r = B.setCode(Ex, l, code, now());
    if (!r.ok) { flash(i, B.whyText(r.why, Ex.spec, r.ch)); A.cue('bad'); changed(); return r; }
    A.cue('lock');
    G.fill = null;
    if (Ex.phase === 'play') { setStep('start'); } else { changed(); }
    return r;
  }
  A.party.remoteSet = function (i, code) { return kindOf(i) === 'remote' ? doSet(i, code) : { ok: false, why: 'turn' }; };
  /* a guess from a phone, the remote or the computer: answered, or refused with the reason */
  function doGuess(i, code, how) {
    var Ex = E();
    if (!canGuess(i)) { return { ok: false, why: 'turn' }; }
    var s = B.sideOf(Ex, i), r = B.guess(Ex, s, code, now(), i);
    if (!r.ok) {
      flash(i, B.whyText(r.why, Ex.spec, r.ch));
      A.cue('bad');
      changed();
      return r;
    }
    var S = Ex.sides[s];
    if (G.flash) { delete G.flash[i]; }
    G.last = { s: s, i: i, g: r.code, b: r.b, c: r.c, n: S.rows.length, at: now(), how: how, tot: totalRows() };
    if (S.rows.length) { delete left[s]; }
    if (humanSeat(i)) { stat('guesses'); }
    if (r.cracked) {
      A.cue('crack');
      if (humanSeat(i)) {
        stat('cracked');
        var st = TV.store.get('stats', {}) || {};
        if (!st.fewest || S.rows.length < st.fewest) { st.fewest = S.rows.length; TV.store.set('stats', st); }
      }
      announce(L('Сейф вскрыт!', 'Safe cracked!'), sideName(s) + L(' — за ', ' — in ') + B.plural(S.rows.length, ['попытку', 'попытки', 'попыток'], ['guess', 'guesses']) + '.' +
        (!Ex.over && !Ex.race && Ex.fair === 'equal' ? L(' У остальных — последний ход.', ' The others have one more turn.') : ''));
    } else { A.cue('lamps', r.b, r.c); if (r.b === Ex.spec.len - 1) { TV.after(700, function () { A.cue('close'); }); } }
    if (Ex.over) { setStep('over'); } else if (!Ex.race) { setStep('turn'); } else { changed(); work(); }
    return r;
  }
  function totalRows() { var Ex = E(), n = 0; Ex.sides.forEach(function (S) { n += S.rows.length; }); return n; }
  function doSkip(s) {
    var Ex = E();
    if (!inPlay() || Ex.race || Ex.turn !== s) { return false; }
    B.skip(Ex, s, now());
    G.last = { s: s, skip: true, n: Ex.sides[s].rows.length, at: now(), tot: totalRows() };
    A.cue('bad');
    announce(L('Время вышло', 'Time\'s up'), sideName(s) + L(' пропускает ход.', ' misses the turn.'));
    if (Ex.over) { setStep('over'); } else { setStep('turn'); }
    return true;
  }
  function doGiveUp(s) {
    var Ex = E();
    if (!Ex || Ex.over || G.phase !== 'game') { return false; }
    B.giveUp(Ex, s);
    announce(L('Сдаётся', 'Gives up'), sideName(s) + L(' сдаётся.', ' gives up.'));
    A.cue('bad');
    if (Ex.over) { setStep('over'); } else if (!Ex.race) { setStep('turn'); } else { changed(); }
    return true;
  }
  A.party.remoteGuess = function (i, code) { if (kindOf(i) !== 'remote') { return { ok: false, why: 'turn' }; } return doGuess(i, code, 'remote'); };
  A.party.giveUp = function (s) { return doGiveUp(s); };
  A.party.canAct = inPlay;
  function finish() {
    var Ex = E();
    aiStop();
    G.phase = 'end';
    var w = Ex.winner, C = G.opts;
    if (Ex.sides.length < 2) { /* practice, the code of the day alone: not tonight's score */ }
    else if (w !== 'D' && w !== null) {
      Ex.sides[w].m.forEach(function (i) { var id = ident(i); G.score[id] = (G.score[id] || 0) + 1; });
      if (Ex.sides[w].m.some(humanSeat) && seatList().some(function (i) { return A.isAi(kindOf(i)); })) { stat('beatAi'); }
    } else if (w === 'D') { G.draws = (G.draws || 0) + 1; }
    if (C.mode === 'solo') { var S0 = Ex.sides[0]; stat('solo'); if (S0.cr) { stat('soloSum', S0.cr); } }
    if (C.mode === 'daily') {
      Ex.sides.forEach(function (S, s) {
        if (!humanSeat(S.m[0])) { return; }
        A.dailyResult(C.kind, { ok: !!S.cr, n: S.cr || S.rows.length, t: S.ct, who: kindOf(S.m[0]) === 'phone' ? seatName(S.m[0], true) : '' });
      });
    }
    G.hist.push({ no: G.games, winner: w, ids: seatList().map(ident), n: Ex.sides.map(function (S) { return S.cr || 0; }), at: now() });
    if (G.hist.length > 30) { G.hist.shift(); }
    if (C.mode !== 'solo' && C.mode !== 'daily') { stat('games'); }
    cur = {};
    changed();
  }
  A.party.finish = finish;

  /* ------------------------------------------------------------- the computer and the hints
     One loop of requestAnimationFrame while there is work: the codes still possible for every side (the hint on the
     phones, and what the computer starts from), then the computer's guess — a few milliseconds a frame, so the safes
     and their lamps stay smooth on a weak TV; it feeds the frame monitor (kit gfx.js). A least time on the clock before
     the computer's guess appears; in a race a pause between its guesses. */
  var cands = {}, left = {}, AI = null, W = { h: 0 };
  var raf = window.requestAnimationFrame ? function (f) { return window.requestAnimationFrame(f); } : function (f) { return setTimeout(function () { f(now()); }, 16); };
  var caf = window.cancelAnimationFrame ? function (h) { window.cancelAnimationFrame(h); } : function (h) { clearTimeout(h); };
  function aiStop() { AI = null; if (W.h) { caf(W.h); W.h = 0; } }
  function candsFor(s) {
    var Ex = E(), key = G.games + ':' + s;
    if (!cands[s] || cands[s].key !== key) { cands[s] = new B.Cands(B.space(Ex.spec)); cands[s].key = key; }
    cands[s].want(Ex.sides[s].rows);
    return cands[s];
  }
  A.party.cands = function (s) { return G && G.E ? candsFor(s) : null; };
  function aiSides() {
    var Ex = E(), out = [];
    if (!inPlay() || G.step.k !== 'turn') { return out; }
    Ex.sides.forEach(function (S, s) {
      var i = B.guesser(Ex, s);
      if (A.isAi(kindOf(i)) && B.live(Ex, s) && (Ex.race || Ex.turn === s)) { out.push(s); }
    });
    return out;
  }
  function aiStart() {
    var Ex = E(), list = aiSides();
    if (!list.length) { return null; }
    var t = now(), s = -1;
    if (AI && list.indexOf(AI.side) >= 0 && AI.key === G.games + ':' + AI.side + ':' + Ex.sides[AI.side].rows.length + ':' + G.step.n) { return AI; }
    G.aiNext = G.aiNext || {};
    for (var k = 0; k < list.length; k++) { if (!G.aiNext[list[k]] || t >= G.aiNext[list[k]]) { s = list[k]; break; } }
    if (s < 0) { return null; }
    var i = B.guesser(Ex, s), kind = kindOf(i), key = G.games + ':' + s + ':' + Ex.sides[s].rows.length + ':' + G.step.n;
    if (AI && AI.key === key) { return AI; }
    var r = Math.random();
    AI = { key: key, side: s, seat: i, th: B.think(Ex, s, kind, { seed: SESSION + ':' + key, cands: candsFor(s) }), t0: t,
           min: kind === 'easy' ? 1300 + r * 900 : (kind === 'medium' ? 1500 + r * 1100 : 1800 + r * 600) };
    return AI;
  }
  function work() {
    if (!W.h && G && G.started && G.phase === 'game') { W.h = raf(frame); }
  }
  function frame(t) {
    W.h = 0;
    if (!G || !G.started || G.phase !== 'game' || !G.E) { return; }
    if (typeof t === 'number' && window.Gfx && Gfx.frame) { Gfx.frame(t); }
    var Ex = E(), slice = Gfx.level() === 'high' ? 8 : 5, t0 = now(), more = false;
    if (G.paused || TV.dialogOpen()) { if (AI) { AI.t0 += 16; } W.h = raf(frame); return; }
    var a = aiStart();
    if (a) {
      more = true;
      if (!a.th.done) { a.th.step(slice); }
      if (!a.th.done && now() - a.t0 > A.AI_WALL) { a.th.force(); }
      if (a.th.done && now() - a.t0 >= a.min) {
        AI = null;
        var mv = a.th.move;
        if (Ex.race) { G.aiNext = G.aiNext || {}; G.aiNext[a.side] = now() + 1400 + Math.random() * 1600; }
        if (!mv || !doGuess(a.seat, mv, 'ai').ok) {
          /* should never happen: a code that fits, at random; else the computer gives up */
          var mv2 = B.pick(Ex, a.side, 'medium', { cands: candsFor(a.side) });
          if (!mv2 || !doGuess(a.seat, mv2, 'ai').ok) { doGiveUp(a.side); }
        }
        W.h = W.h || raf(frame);
        return;
      }
    } else if (aiSides().length) { more = true; }
    /* the hints: the codes still possible for each side, in what is left of the slice */
    if (Ex.phase === 'play' && (G.opts.hints || a)) {
      for (var s = 0; s < Ex.sides.length; s++) {
        var c = candsFor(s);
        if (!c.ready()) {
          var rest = slice - (now() - t0);
          if (rest <= 0.5 || !c.step(rest)) { more = true; break; }
        }
        if (left[s] !== c.n) { left[s] = c.n; if (G.opts.hints) { changed(); } }
      }
    }
    if (more) { W.h = raf(frame); }
  }
  A.party.thinking = function () { return AI ? { side: AI.side, iters: AI.th.iters, spent: AI.th.spent, since: now() - AI.t0 } : null; };
  A.party.left = function (s) { return left[s] === undefined ? null : left[s]; };

  /* ------------------------------------------------------------------ phones */
  function header() {
    var Ex = G && G.E;
    if (!Ex || !G.started) { return A.title(); }
    return A.title() + ' · ' + A.modeName(G.opts.mode);
  }
  function choiceView(kind, title, text, options, meta, repeat, sid) {
    var v = { type: 'choice', title: title, text: text, options: options };
    if (repeat) { v.repeat = true; }
    return { view: v, kind: kind, meta: meta || {}, sid: sid };
  }
  function scoreLine() { var Ex = E(); return Ex.sides.map(function (S) { return S.rows.length; }).join(' : '); }
  function labels(spec) {
    var w = spec.kind === 'words', c = spec.kind === 'colors';
    return {
      bulls: L('быки', 'bulls'), cows: L('коровы', 'cows'), b: L('Б', 'B'), c: L('К', 'C'),
      history: L('Твои попытки', 'Your guesses'), theirs: L('Попытки соперника', 'Their guesses at your code'),
      pad: L('Блокнот', 'Notepad'), padHelp: L('Нажимай: нет в коде → есть в коде → на месте 1, 2…', 'Tap: not in the code → in the code → in place 1, 2…'), clear: L('Очистить', 'Clear'),
      left: L('Подходит кодов: ', 'Codes that still fit: '), mine: spec && E() && E().teams ? L('Код команды', 'Your team\'s code') : L('Твой код', 'Your code'), show: L('Показать', 'Show'), hide: L('Скрыть', 'Hide'),
      rand: L('Случайный', 'Random'), empty: L('Набери код', 'Type a code'), len: L('Нужно: ', 'It takes ') + B.unitName(spec),
      rep: w ? L('Буквы не должны повторяться', 'Letters must not repeat') : (c ? L('Цвета не должны повторяться', 'Colours must not repeat') : L('Цифры не должны повторяться', 'Digits must not repeat')),
      again: L('Этот вариант уже был', 'You have tried that one already'), skip: L('пропуск', 'skipped'), none: L('пока нет попыток', 'no guesses yet'),
      secret: L('Не показывай экран!', 'Keep your screen to yourself!')
    };
  }
  /* the code view of the party phone page (phone page of 3 January 2027; an older page shows its title and text) */
  function codeView(i, mode, extra) {
    var Ex = E(), spec = Ex.spec, s = B.sideOf(Ex, i), l = B.lockOf(Ex, i);
    var v = { type: 'code', mode: mode, kind: spec.kind === 'words' ? 'letters' : spec.kind, len: spec.len, alpha: spec.alpha, rep: !!spec.rep,
              labels: labels(spec), repeat: true };
    if (spec.kind === 'colors') { v.colors = B.PEGS.slice(0, spec.ncol).map(function (p) { return p[0]; }); v.marks = B.PEGS.slice(0, spec.ncol).map(function (p) { return p[1]; }); }
    if (s >= 0) {
      var S = Ex.sides[s];
      v.rows = S.rows.map(function (r) { var o = r.skip ? { skip: 1 } : { g: r.g, b: r.b, c: r.c }; if (Ex.teams) { o.who = seatName(r.by, true); } return o; });
      v.target = lockName(S.t);
      v.pad = G.games + '-' + SESSION + '-' + s;
      if (G.opts.hints && left[s] !== undefined && Ex.phase === 'play') { v.left = left[s]; }
    }
    if (l >= 0 && Ex.locks[l].set) {
      var theirs = [];
      Ex.sides.forEach(function (S2, s2) { if (S2.t === l && s2 !== s) { S2.rows.slice(-6).forEach(function (r) { if (!r.skip) { theirs.push({ g: r.g, b: r.b, c: r.c, who: Ex.sides.length > 2 || Ex.teams ? sideName(s2, true) : undefined }); } }); } });
      v.mine = { code: Ex.locks[l].code, rows: theirs };
    }
    if (s >= 0 && Ex.over) { v.open = Ex.locks[Ex.sides[s].t].code; }
    var f = G.flash && G.flash[i];
    if (f) { v.flash = { n: f.n, text: f.text }; }
    for (var k in extra) { if (extra.hasOwnProperty(k) && extra[k] !== undefined && extra[k] !== null) { v[k] = extra[k]; } }
    return v;
  }
  function lastText() {
    var l = G.last, Ex = E();
    if (!l) { return ''; }
    if (l.skip) { return sideName(l.s, true) + L(': ход пропущен. ', ': turn skipped. '); }
    var who = Ex.sides.length > 1 ? sideName(l.s, true) + ': ' : '';
    return who + (Ex.spec.kind === 'colors' ? '' : l.g.toUpperCase() + ' — ') + B.bullsText(l.b) + ', ' + B.cowsText(l.c) + '. ';
  }
  function giveActions(i, s) {
    if (G.giveAsk && G.giveAsk[i]) { return [{ id: 'give-yes', text: L('Да, сдаюсь', 'Yes, give up'), color: 'red' }, { id: 'give-no', text: L('Нет', 'No'), color: 'gray' }]; }
    var Ex = E();
    if (!B.live(Ex, s)) { return []; }
    return [{ id: 'give', text: L('Сдаться', 'Give up'), color: 'gray' }];
  }
  function setView(pid, i) {
    var Ex = E(), l = B.lockOf(Ex, i), Lk = Ex.locks[l], mates = Lk.s.length > 1;
    if (Lk.set) {
      var waiting = Ex.locks.filter(function (x) { return !x.set; }).length;
      return { view: codeView(i, 'show', { title: L('Код загадан', 'Code set'), text: L('Ждём, пока загадают остальные', 'Waiting for the others to set theirs') + (waiting ? ' (' + waiting + ')' : '') + '.',
                                           actions: [{ id: 'unset', text: L('Изменить код', 'Change the code'), color: 'gray' }] }), kind: 'setwait', sid: 'sw' + G.games + '-' + pid, meta: {} };
    }
    var f = G.fill && G.fill.i === i ? { n: G.fill.n, code: G.fill.code } : null;
    return { view: codeView(i, 'set', { title: mates ? L('Загадай код команды', 'Set your team\'s code') : L('Загадай код', 'Set your code'),
                                        text: L('Секрет: ', 'Secret: ') + B.specName(Ex.spec) + '. ' + (mates ? L('Загадывает тот, кто первым нажмёт «Загадать».', 'Whoever presses “Set” first sets it.') : L('Соперник будет его отгадывать.', 'Your rival will try to crack it.')),
                                        button: L('Загадать', 'Set'), fill: f, warn: L('Не показывай экран!', 'Keep your screen to yourself!') }),
             kind: 'set', sid: 's' + G.games + '-' + pid, meta: {} };
  }
  function turnView(pid, i) {
    var Ex = E(), s = B.sideOf(Ex, i), S = Ex.sides[s];
    var mine = B.lastRow(S), lt = mine && !mine.skip ? L('Твоя последняя: ', 'Your last: ') + (Ex.spec.kind === 'colors' ? '' : mine.g.toUpperCase() + ' — ') + B.bullsText(mine.b) + ', ' + B.cowsText(mine.c) + '. ' : '';
    var v = codeView(i, 'guess', { title: L('Твой ход', 'Your turn'), text: lt + L('Угадай код: ', 'Crack the code: ') + lockName(S.t) + ' · ' + B.unitName(Ex.spec) + '.',
                                   button: L('Отправить', 'Send'), actions: giveActions(i, s) });
    if (Ex.race) { v.title = L('Гонка', 'Race') + ' · ' + L('попытка ', 'guess ') + (S.rows.length + 1); }
    if (G.paused) { v.locked = true; v.lock_text = L('Пауза на телевизоре', 'Paused on the TV'); }
    else if (G.opts.timer && G.endsAt) { v.timer = { seconds: Math.max(1, Math.floor(G.tkSecs || G.opts.timer)) }; }
    return { view: v, kind: 'turn', sid: 't' + G.games + '-' + (Ex.race ? 'r' + s + '-' + S.rows.length : totalRows()) + '-' + (G.tk || 0) + '-' + pid, meta: { seat: i } };
  }
  function waitView(pid, i) {
    var Ex = E(), s = B.sideOf(Ex, i), title, t = lastText();
    if (Ex.phase === 'set') { title = L('Ждём коды', 'Waiting for the codes'); }
    else if (s >= 0 && Ex.sides[s].cr) { title = L('Сейф вскрыт!', 'Safe cracked!'); t += L('Ты отгадал(а) за ', 'You cracked it in ') + B.plural(Ex.sides[s].cr, ['попытку', 'попытки', 'попыток'], ['guess', 'guesses']) + '.'; }
    else if (s >= 0 && !B.live(Ex, s)) { title = L('Попытки кончились', 'No more guesses'); }
    else if (!Ex.race) {
      var gi = B.guesser(Ex, Ex.turn);
      title = A.isAi(kindOf(gi)) ? L('Компьютер думает…', 'The computer is thinking…') : L('Ходит ', 'Now guessing: ') + (Ex.teams && B.sideOf(Ex, gi) === s ? seatName(gi, true) : sideName(Ex.turn, true));
    } else { title = L('Ждём', 'Waiting'); }
    var v = codeView(i, 'show', { title: title, text: t || L('Смотри на экран.', 'Watch the screen.'), actions: s >= 0 && Ex.phase === 'play' ? giveActions(i, s) : [] });
    if (s < 0) { delete v.rows; }
    return { view: v, kind: 'wait', sid: 'w' + G.games + '-' + pid, meta: { seat: i } };
  }
  function endWhy(Ex) {
    if (Ex.end === 'quit') { return L('Игрок вышел из партии', 'A player left the game'); }
    if (Ex.end === 'giveup') { return L('Сдались', 'Gave up'); }
    if (Ex.end === 'max') { return Ex.sides.length > 1 ? L('Попытки кончились — никто не вскрыл сейф', 'Out of guesses — nobody cracked a safe') : L('Попытки кончились', 'Out of guesses'); }
    return L('Сейф вскрыт', 'A safe is cracked');
  }
  A.party.endWhy = function () { return G && G.E ? endWhy(G.E) : ''; };
  function winnerText(Ex) {
    if (Ex.sides.length === 1) { return Ex.sides[0].cr ? L('Вскрыто за ', 'Cracked in ') + B.plural(Ex.sides[0].cr, ['попытку', 'попытки', 'попыток'], ['guess', 'guesses']) : L('Не вскрыт', 'Not cracked'); }
    if (Ex.winner === 'D') { return L('Ничья: ', 'A draw: ') + Ex.best.map(function (s) { return sideName(s, true); }).join(', '); }
    if (Ex.winner === null) { return L('Никто не победил', 'Nobody won'); }
    return L('Победа: ', 'Winner: ') + sideName(Ex.winner, true);
  }
  function endView(pid, i) {
    var Ex = E(), s = B.sideOf(Ex, i), w = Ex.winner, won = s >= 0 && (w === s || (Ex.sides.length === 1 && Ex.sides[0].cr)), draw = w === 'D' && Ex.best.indexOf(s) >= 0;
    var title = won ? (Ex.sides.length === 1 ? L('Вскрыто!', 'Cracked!') : L('Победа!', 'You won!')) : (w === 'D' ? L('Ничья', 'A draw') : winnerText(Ex));
    var codes = Ex.locks.map(function (Lk, l) { return lockName(l) + ': ' + (Ex.spec.kind === 'colors' ? Lk.code.split('').map(function (d) { return B.PEGS[+d][1]; }).join(' ') : Lk.code.toUpperCase()); }).join(' · ');
    var t = endWhy(Ex) + '. ' + L('Коды: ', 'Codes: ') + codes + '.' + (s >= 0 ? ' ' + L('Твоих попыток: ', 'Your guesses: ') + Ex.sides[s].rows.length + '.' : '');
    if (G.phase === 'end') {
      return { view: { type: 'message', title: title, text: t, state: won ? 'good' : (draw ? 'neutral' : 'bad'), icon: won ? '★' : (w === 'D' ? '=' : (s >= 0 ? String(Ex.sides[s].rows.length) : '•')) }, kind: 'end', sid: 'e' + G.games + '-end-' + pid };
    }
    return { view: codeView(i, 'show', { title: title, text: t, reveal: null }), kind: 'end', sid: 'e' + G.games + '-over-' + pid };
  }
  var REACT = [['wow', 'Ого!', 'Wow!'], ['go', 'Давай!', 'Come on!'], ['hmm', 'Хм…', 'Hmm…'], ['close', 'Горячо!', 'So close!'], ['oops', 'Ой!', 'Oops!'], ['lol', 'Ха-ха', 'Ha-ha']];
  A.REACT = REACT;
  function spectatorView(pid) {
    var Ex = E(), t;
    if (G.phase === 'end' || Ex.over) { t = winnerText(Ex) + '. '; }
    else if (Ex.phase === 'set') { t = L('Игроки загадывают коды. ', 'The players are setting their codes. '); }
    else { t = lastText() + L('Попыток: ', 'Guesses: ') + scoreLine() + '. '; }
    var opts = REACT.map(function (r) { return { id: 'r:' + r[0], text: L(r[1], r[2]), color: 'gray' }; });
    return choiceView('spect', L('Ты зритель', 'You\'re a spectator'), t + L('Реакции летят на экран.', 'Reactions fly onto the screen.'), opts, {}, true, 'sp' + G.games + '-' + pid);
  }
  function hostLobbyView(pid) {
    var me = seatOf(pid), rows = ['mode', 'kind', 'len', 'timer'].filter(function (k) { return A.rowsFor().indexOf(k) >= 0; });
    var opts = rows.map(function (k) { return { id: 'set:' + k, text: A.rowShort(k), color: 'gray' }; });
    if (me < 0) { opts.push({ id: 'play', text: L('Хочу играть', 'I want to play'), color: 'blue' }); }
    opts.push({ id: 'start', text: L('Начать игру', 'Start game'), color: 'green' });
    return choiceView('host', L('Ты ведущий', 'You are the host'), (me >= 0 ? L('Ты — игрок ', 'You are player ') + (me + 1) + '. ' : '') + L('Настрой партию и начни игру.', 'Set up the game and start it.') + ' ' + (notReady() || ''), opts, {}, true, 'hl-' + (G.games || 0) + '-' + pid);
  }
  function viewFor(pid) {
    var e = G.players[pid], me = seatOf(pid);
    if (!G.started || G.phase === 'lobby') {
      if (role && role.isOpen() && role.id() === pid && !e.watch) { return hostLobbyView(pid); }
      var t = me >= 0 ? L('Ты — игрок ', 'You are player ') + (me + 1) + ' (' + A.colorName(me) + '). ' : L('Мест нет — можно смотреть и слать реакции. ', 'No free seat — you can watch and send reactions. ');
      return choiceView('lobby', me >= 0 ? L('Ты в игре', 'You\'re playing') : L('Ты зритель', 'You\'re a spectator'), t + A.optsSummary(),
        [e && e.watch ? { id: 'play', text: L('Хочу играть', 'I want to play'), color: 'green' } : { id: 'watch', text: L('Хочу только смотреть', 'I only want to watch'), color: 'gray' }], {},
        true, 'lb-' + (G.games || 0) + '-' + (e && e.watch ? 'w' : 'p') + '-' + pid);
    }
    var Ex = E();
    if (me < 0) { return spectatorView(pid); }
    if (G.phase === 'end' || Ex.over) { return endView(pid, me); }
    if (Ex.phase === 'set' && B.lockOf(Ex, me) >= 0) { return setView(pid, me); }
    if (canGuess(me, true)) { return turnView(pid, me); }
    return waitView(pid, me);
  }
  function push(id, force) {
    if (!room || !G || !G.players[id] || G.players[id].gone) { return; }
    var v = viewFor(id), c = cur[id];
    v.view.header = header();
    if (G.started && G.E && seatOf(id) >= 0 && G.E.phase === 'play') {
      /* a race: the player's own count only (the others' guesses don't send this phone a new view) */
      var sI = B.sideOf(G.E, seatOf(id));
      v.view.score = L('попыток ', 'guesses ') + (G.E.race && sI >= 0 ? G.E.sides[sI].rows.length : scoreLine());
    }
    /* the countdown is counted by the hub from the first send of a view id: a view sent again under the same id keeps
       the seconds of its first send, and a view whose only change is the time is not sent again (party 1.9) */
    var timer = v.view.timer;
    delete v.view.timer;
    var key = JSON.stringify(v.view) + (timer ? '|t' : '');
    if (!force && c && c.key === key) { return; }
    v.view.id = v.sid ? 'b' + SESSION + '-' + v.sid : 'b' + SESSION + '-' + (++seq);
    if (timer) { v.view.timer = c && c.id === v.view.id && c.timer ? c.timer : timer; }
    cur[id] = { id: v.view.id, key: key, kind: v.kind, meta: v.meta || {}, timer: v.view.timer || null };
    room.send(id, v.view);
  }
  function pushAll() { var list = present(); for (var i = 0; i < list.length; i++) { push(list[i].id); } }

  /* -------------------------------------------------------------------- room */
  var listeners = [];
  function changed() { syncSeats(); save(); pushAll(); for (var i = 0; i < listeners.length; i++) { listeners[i](); } }
  A.onChange = function (fn) { listeners.push(fn); };
  A.party.changed = function () { changed(); };
  function openRoom() {
    ensureG();
    if (room || A.hub.ok === false) { return; }
    hubStatus = 'connected';
    if (Party.configure) { Party.configure({ lang: LANG }); }
    room = Party.host({ game: A.GAME, lang: LANG, title: A.title() }, {
      onReady: function (i) {
        var saved = TV.store.get('party', null);
        if (i.resumed && saved && saved.code === i.code && saved.players && (!G || !G.code || G.code === i.code)) { G = saved; }
        else if (G && G.code && G.code !== i.code) {
          G.players = {}; G.order = [];
          G.seats.forEach(function (s) { s.pid = null; });
        }
        G.code = i.code; G.joinUrl = i.joinUrl;
        G.score = G.score || {}; G.hist = G.hist || [];
        cur = {};
        if (room.hostRole) {
          role = room.hostRole({ host: TV.store.get('host', null),
            about: L('Ведущий меняет правила с телефона и начинает игру. Он тоже может играть.', 'The host changes the rules from their phone and starts the game. The host can play too.'),
            none: L('Ведёт телевизор', 'The TV hosts'),
            onChange: function (id) { TV.store.set('host', id); changed(); } });
          if (!G.started || G.phase === 'lobby') { role.open(); }
        }
        changed();
      },
      onJoin: function (p) { if (!G) { return; } var isNew = !G.players[p.id]; var e = ensure(p); if (isNew) { if (G.started && G.phase !== 'lobby') { e.watch = true; } TV.sfx('ok'); } changed(); },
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
        if (err && err.code === 'room_lost') { TV.toast(L('Комната пропала на хабе — создаём новую. Телефонам нужно войти заново.', 'The room disappeared from the hub — making a new one. Phones need to join again.'), 4000); cur = {}; }
        else if (err && err.code === 'replaced') { TV.toast(L('Эта комната открыта на другом экране', 'This room is open on another screen'), 3500); }
      }
    });
  }
  function closeRoom() { aiStop(); if (room) { try { room.close(); } catch (e) { /* ignore */ } } room = null; G = null; cur = {}; role = null; hubStatus = 'offline'; TV.store.remove('party'); lastSaved = ''; }
  A.party.open = openRoom;
  A.party.close = closeRoom;
  A.party.role = function () { return role; };
  A.party.ensure = ensureG;
  function leave(id, quiet) {
    if (!G.players[id]) { return; }
    var i = seatOf(id);
    if (!G.started || G.phase !== 'game' || i < 0) { drop(id); if (!quiet) { changed(); } return; }
    G.players[id].gone = true;
    var Ex = E();
    if (!Ex.over) {
      B.quit(Ex, i);
      announce(L('Игрок ушёл', 'A player left'), nm(id) + L(' выходит из партии — ', ' leaves the game — ') + winnerText(Ex) + '.');
      finish();
    } else { changed(); }
  }
  function kick(id) { if (room) { room.kick(id); } leave(id); }
  A.party.kick = kick;
  function announce(title, text) { G.ann = { title: title, text: text || '', until: now() + 4000, n: (G.ann ? G.ann.n : 0) + 1 }; }

  /* ------------------------------------------------------------ phone events */
  function onEvent(pid, ev) {
    var c = cur[pid];
    if (!c || ev.view_id !== c.id) { return; }
    var v = String(ev.value), Ex = G.E, i = seatOf(pid), s = Ex && i >= 0 ? B.sideOf(Ex, i) : -1, m;
    switch (c.kind) {
      case 'lobby':
        if ((!G.started || G.phase === 'lobby') && G.players[pid]) { G.players[pid].watch = v === 'watch'; }
        break;
      case 'host':
        if ((!G.started || G.phase === 'lobby') && pid === hostId()) {
          if (v === 'start') { var lb = TV.current(); if (startGame(0) && lb && lb.name === 'lobby') { TV.go('game'); } return; }
          if (v === 'play') { G.players[pid].watch = false; syncSeats(); if (seatOf(pid) < 0) { TV.toast(L('Свободного места с телефоном нет', 'No free phone seat')); } break; }
          var k = v.indexOf('set:') === 0 ? v.slice(4) : '';
          if (A.ROWS.indexOf(k) >= 0) { A.rowNext(k); }
        }
        break;
      case 'set':
      case 'setwait':
        if (i < 0 || !Ex) { return; }
        m = /^s:(.{1,12})$/.exec(v);
        if (m && c.kind === 'set') { doSet(i, m[1]); return; }
        if (v === 'rand' && c.kind === 'set') {
          G.fill = { i: i, n: ((G.fill && G.fill.n) || 0) + 1, code: B.randomCode(Ex.spec, Math.random, 1) };
          break;
        }
        if (v === 'unset' && c.kind === 'setwait') { var l0 = B.lockOf(Ex, i); if (B.unset(Ex, l0)) { A.cue('knock'); } break; }
        return;
      case 'turn':
      case 'wait':
        if (i < 0 || !Ex) { return; }
        m = /^g:(.{1,12})$/.exec(v);
        if (m && c.kind === 'turn') { doGuess(i, m[1], 'phone'); return; }
        if (s >= 0 && v === 'give') { G.giveAsk = G.giveAsk || {}; G.giveAsk[i] = true; break; }
        if (s >= 0 && v === 'give-no') { if (G.giveAsk) { delete G.giveAsk[i]; } break; }
        if (s >= 0 && v === 'give-yes') { if (G.giveAsk) { delete G.giveAsk[i]; } doGiveUp(s); return; }
        return;
      case 'spect':
        if (v.indexOf('r:') === 0) { react(pid, v.slice(2)); }
        return;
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
    if (GAME.paintReacts) { GAME.paintReacts(); }
  }
  A.party.reacts = function () { return reacts; };

  /* ------------------------------------------------------------------ clock */
  function tick() {
    if (!G || !G.started || G.phase !== 'game' || !G.step) { return; }
    var s = G.step, t = now(), Ex = E();
    if (s.k === 'start' && t - s.t0 >= START_MS && !G.paused) {
      /* the first turn's clock started with the banner (the phone's view was sent then, with its seconds) */
      var keep = G.endsAt, tot = G.total, tk = G.tk, secs = G.tkSecs;
      setStep('turn');
      if (keep) { G.endsAt = keep; G.total = tot; G.tk = tk; G.tkSecs = secs; changed(); }
      A.cue('knock');
      return;
    }
    if (s.k === 'over' && t - s.t0 >= OVER_MS) { finish(); return; }
    if (s.k === 'turn' && G.endsAt && !G.paused && t >= G.endsAt) {
      if (!doSkip(Ex.turn)) { G.endsAt = 0; changed(); }
    }
    if (s.k === 'turn' && !G.paused && aiSides().length && !W.h) { work(); }
  }
  setInterval(tick, 100);
  A.party.pause = function () {
    if (!G || G.paused || !G.started || G.phase !== 'game') { return; }
    if (G.endsAt) { G.left = Math.max(0, G.endsAt - now()); }
    G.paused = true; G.pausedAt = now(); changed();
  };
  A.party.resume = function () {
    if (!G || !G.paused) { return; }
    G.paused = false;
    var Ex = E();
    /* the race clock does not count a pause */
    if (Ex && Ex.t0 && G.pausedAt) { Ex.t0 += now() - G.pausedAt; }
    if (G.endsAt) { G.endsAt = now() + G.left; G.tk = (G.tk || 0) + 1; G.tkSecs = Math.max(1, Math.floor(G.left / 1000)); }
    changed();
    work();
  };
  A.party.extend = function (sec) { if (!G || !G.endsAt) { return; } if (G.paused) { G.left += sec * 1000; } else { G.endsAt += sec * 1000; } G.total += sec * 1000; G.tk = (G.tk || 0) + 1; G.tkSecs = Math.max(1, Math.floor(A.party.timeLeft() / 1000)); changed(); };
  A.party.timeLeft = function () { return !G || !G.endsAt ? 0 : (G.paused ? G.left : Math.max(0, G.endsAt - now())); };
  A.party.next = function () {
    var s = G && G.step;
    if (!s) { return; }
    if (s.k === 'start') { s.t0 = now() - START_MS; tick(); }
    else if (s.k === 'over') { s.t0 = now() - OVER_MS; tick(); }
  };
  A.party.backToLobby = function () {
    aiStop();
    var all = entries(), i;
    for (i = 0; i < all.length; i++) { if (all[i].gone) { drop(all[i].id); } }
    G.phase = 'lobby'; G.started = false; G.E = null; G.step = null; G.endsAt = 0; G.paused = false; G.quick = null;
    if (room && room.vote && room.vote()) { room.nextVote(null); }
    if (role) { role.open(); }
    cur = {};
    changed();
  };
  /* a TV restart in the middle of a game: the computer and the hints pick up again */
  A.party.resumeAi = function () { if (G && G.started && G.phase === 'game') { work(); } };

  /* ================================================================ screens */
  function joinPanel(parent, self) {
    var join = el('div', 'bc-panel bc-join', null, parent);
    self.joinHead = el('div', 'tv-eyebrow', L('Заходите с телефонов', 'Join from your phones'), join);
    self.qr = el('div', 'bc-qr', null, join);
    self.code = el('div', 'bc-code', '····', join);
    self.url = el('div', 'bc-url', '', join);
    self.nohub = el('div', 'bc-nohub', null, join);
    el('div', 'bc-nohub-title', L('Хаб не отвечает', 'The hub isn\'t responding'), self.nohub);
    el('p', 'bc-nohub-text', L('Телефонам нужен сервер игр. Играйте с пульта по очереди или против компьютера — он в хабе не нуждается.', 'Phones need the game server. Take turns on the remote or play against the computer — that needs no hub.'), self.nohub);
    return join;
  }
  function paintJoin(self) {
    var off = !room;
    self.nohub.hidden = !off; self.qr.hidden = off; self.code.hidden = off; self.url.hidden = off; self.joinHead.hidden = off;
    if (off) { return; }
    if (G.code && self.qr.codeShown !== G.code && G.joinUrl) { TV.clear(self.qr); self.qr.appendChild(Party.qr(G.joinUrl, 300)); self.qr.codeShown = G.code; }
    self.code.textContent = G.code || '····';
    self.url.textContent = G.joinUrl ? G.joinUrl.replace(/^https?:\/\//, '').replace(/\/\?r=.*$/, '') + L('  ·  код ', '  ·  code ') + (G.code || '') : '';
  }

  /* -------------------------------------------------------------------- lobby */
  var LOBBY = {
    render: function (root) {
      var self = this;
      root.classList.add('bc-lobby-screen');
      var ui = TV.layout(root, { title: A.title(), sub: L('Кто играет', 'Who plays'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('выйти', 'exit')]] });
      this.chip = el('div', 'tv-chip bc-hubchip', '', ui.right);
      var wrap = el('div', 'bc-lobby', null, ui.body);
      joinPanel(wrap, this);
      var right = el('div', 'bc-lobby-right', null, wrap);
      this.modeEl = el('div', 'bc-lobby-mode', null, right);
      this.seatBox = el('div', 'bc-seats', null, right);
      this.seats = [];
      for (var k = 0; k < 4; k++) {
        (function (i) {
          var card = el('div', 'tv-tile bc-seat', null, self.seatBox);
          card.style.setProperty('--pc', A.COLORS[i]);
          card.setAttribute('data-focus', ''); card.setAttribute('data-id', 'seat-' + i);
          el('div', 'bc-seat-n', String(i + 1), card);
          var tx = el('div', 'bc-seat-text', null, card);
          self.seats.push({ card: card, kind: el('div', 'bc-seat-kind', '', tx), who: el('div', 'bc-seat-who', '', tx), note: el('div', 'bc-seat-note', L('OK — сменить', 'OK — change'), tx) });
          card.addEventListener('click', function () { A.party.cycleSeat(i); });
        })(k);
      }
      this.comp = el('p', 'bc-comp', '', right);
      var row = el('div', 'tv-row bc-lobby-btns', null, right);
      this.bStart = TV.button(L('Начать', 'Start'), function () { self.start(); }, 'tv-btn--primary', { id: 'start', autofocus: true });
      row.appendChild(this.bStart);
      this.bMode = TV.button('', function () { A.rowNext('mode'); if (!room && A.hub.ok === false) { self.noHubSeats(); } changed(); }, '', { id: 'mode' });
      row.appendChild(this.bMode);
      this.bNp = TV.button('', function () { A.rowNext('np'); if (!room && A.hub.ok === false) { self.noHubSeats(); } changed(); }, '', { id: 'np' });
      row.appendChild(this.bNp);
      this.bSwap = TV.button(L('Поменять', 'Swap'), function () { A.party.swap(); }, '', { id: 'swap' });
      row.appendChild(this.bSwap);
      row.appendChild(TV.button(L('Правила', 'Rules'), function () { TV.go('options'); }, '', { id: 'opts' }));
      this.bHost = TV.button(L('Ведущий', 'Host'), function () { if (role) { role.dialog({ noneLabel: L('Без ведущего', 'No host') }); } }, '', { id: 'host' });
      row.appendChild(this.bHost);
      this.bHub = TV.button(L('Проверить хаб', 'Check the hub'), function () { self.retryHub(); }, '', { id: 'hub' });
      row.appendChild(this.bHub);
      this.grid = el('div', 'bc-lobby-grid', null, right);
      ensureG();
      if (G.started && G.phase !== 'lobby' && G.E) { TV.after(60, function () { if (TV.current().name === 'lobby') { TV.go(G.phase === 'end' ? 'final' : 'game'); } }); }
      if (A.hub.ok === null) { A.checkHub(function () { if (TV.current().name === 'lobby') { self.connect(); } }); } else { this.connect(); }
      this.paint();
    },
    connect: function () {
      if (A.hub.ok) { openRoom(); } else if (!room) { this.noHubSeats(); }
      changed();
    },
    /* no hub: the seats that need a phone become the remote and the computer */
    noHubSeats: function () {
      var n = A.seatCount(), hasRemote = false, i;
      for (i = 0; i < n; i++) { if (A.cfg.seats[i] === 'remote') { hasRemote = true; } }
      for (i = 0; i < n; i++) {
        if (A.cfg.seats[i] !== 'phone') { continue; }
        var ks = A.seatKinds(i);
        if (!hasRemote && ks.indexOf('remote') >= 0) { A.cfg.seats[i] = 'remote'; hasRemote = true; }
        else if (ks.indexOf('medium') >= 0 && A.cfg.mode !== 'race') { A.cfg.seats[i] = 'medium'; }
        else if (ks.indexOf('medium') >= 0) { A.cfg.seats[i] = 'medium'; }
      }
      if (A.cfg.mode === 'daily' && !hasRemote) { A.cfg.seats[0] = 'remote'; }
      if (A.cfg.mode === 'daily') { A.cfg.np = 1; }
      A.fixSeats();
      A.saveCfg();
    },
    retryHub: function () {
      var self = this;
      TV.toast(L('Проверяем хаб…', 'Checking the hub…'), 1200);
      A.checkHub(function (ok) { if (TV.current().name !== 'lobby') { return; } if (ok) { self.connect(); } else { TV.toast(L('Хаб не отвечает: ', 'The hub isn\'t responding: ') + A.hubHost(), 3000); } self.paint(); });
    },
    onShow: function () { A.look(); Gfx.scene('lobby'); this.paint(); },
    start: function () { if (startGame(0)) { TV.go('game'); } },
    paint: function () {
      var self = this;
      if (!G) { return; }
      this.chip.className = 'tv-chip bc-hubchip' + (room && hubStatus === 'connected' ? ' is-ok' : ' is-down');
      this.chip.textContent = !room ? L('Без хаба · пульт и компьютер', 'No hub · remote and computer') : (hubStatus === 'connected' ? L('Хаб на связи', 'Hub online') : (hubStatus === 'reconnecting' ? L('Переподключаемся…', 'Reconnecting…') : L('Хаб не отвечает', 'The hub isn\'t responding')));
      paintJoin(this);
      var h = hostId(), n = A.seatCount(), C = A.cfg;
      TV.clear(this.modeEl);
      el('div', 'bc-lobby-mode-t', A.modeName(C.mode), this.modeEl);
      el('div', 'bc-lobby-mode-s', C.mode === 'daily' ? B.specName(B.dailySpec(C.kind, LANG)) : B.specName(A.spec()), this.modeEl);
      this.seatBox.className = 'bc-seats n' + n;
      var teams = C.teams && n === 4 && (C.mode === 'duel' || C.mode === 'race');
      this.seats.forEach(function (S1, i) {
        var s = G.seats[i];
        S1.card.hidden = i >= n;
        if (i >= n) { return; }
        S1.kind.textContent = A.kindName(s.kind) + (teams ? ' · ' + A.teamName(i % 2) : '') + (C.mode === 'ai' && C.role === 'guess' ? (i === 0 ? L(' · загадывает', ' · sets') : L(' · отгадывает', ' · guesses')) : '');
        S1.who.textContent = s.kind === 'phone' ? (s.pid ? (s.pid === h ? '★ ' : '') + nm(s.pid) + (online(s.pid) ? '' : L(' · нет связи', ' · offline')) : L('ждём телефон…', 'waiting for a phone…')) :
          (s.kind === 'remote' ? L('с пульта телевизора', 'on the TV remote') : L('играет сам', 'plays by itself'));
        S1.card.classList.toggle('is-waiting', s.kind === 'phone' && !s.pid);
      });
      var mT = L('Режим: ', 'Mode: ') + A.modeName(C.mode);
      if (this.bMode.textContent !== mT) { this.bMode.textContent = mT; }
      var npT = L('Игроков: ', 'Players: ') + A.seatCount(C);
      if (this.bNp.textContent !== npT) { this.bNp.textContent = npT; }
      this.bNp.hidden = !(C.mode === 'duel' || C.mode === 'race' || C.mode === 'daily');
      this.bSwap.hidden = n < 2 || C.mode === 'ai';
      var f = TV.focused(), fid = f && f.getAttribute('data-id');
      TV.clear(this.grid);
      present().forEach(function (e) {
        var side = seatOf(e.id);
        var c = el('div', 'bc-pchip' + (online(e.id) ? '' : ' is-offline') + (side >= 0 ? '' : ' is-watch') + (e.id === h ? ' is-host' : ''), null, self.grid);
        if (side >= 0) { c.style.setProperty('--pc', A.COLORS[side]); }
        c.setAttribute('data-focus', '');
        c.setAttribute('data-id', 'p-' + e.id);
        el('span', 'bc-pchip-n', e.id === h ? '★' : (side >= 0 ? String(side + 1) : '◎'), c);
        el('span', 'bc-pchip-name', e.name, c);
        if (side < 0 || e.id === h) { el('span', 'bc-pchip-tag', side < 0 ? L('зритель', 'watching') : L('ведущий', 'host'), c); }
        c.addEventListener('click', function () {
          TV.dialog({ title: e.name, text: L('Что сделать с игроком?', 'What should happen to this player?'),
                      buttons: [{ label: L('Ничего', 'Nothing'), primary: true },
                                { label: e.watch ? L('Пусть играет', 'Let them play') : L('Сделать зрителем', 'Make a spectator'), onPick: function () { e.watch = !e.watch; changed(); if (!e.watch && seatOf(e.id) < 0) { TV.toast(L('Свободного места с телефоном нет', 'No free phone seat')); } } },
                                { label: L('Исключить', 'Remove'), onPick: function () { kick(e.id); } }] });
        });
      });
      if (!room) { el('p', 'tv-lead bc-lobby-lead', L('OK на игроке меняет его: пульт или компьютер (лёгкий, средний, сложный). Игроки на пульте загадывают код по очереди, пока остальные отворачиваются.', 'OK on a player changes it: the remote or the computer (easy, medium, hard). Players on the remote set their codes in turn while the others look away.'), this.grid); }
      else if (!present().length) { el('p', 'tv-lead bc-lobby-lead', L('Наведите камеру телефона на QR-код или откройте адрес и введите код. Или выберите «Пульт» и «Компьютер» — и начинайте.', 'Point a phone camera at the QR code, or open the address and enter the code. Or choose “Remote” and “Computer” and start.'), this.grid); }
      var why = notReady();
      this.comp.textContent = (why ? why + ' · ' : '') + A.optsSummary() + (h ? ' · ' + L('ведущий: ', 'host: ') + nm(h) : '');
      this.bHost.hidden = !role;
      this.bHub.hidden = !!room;
      A.disable(this.bStart, !!why);
      var ff = TV.focused();
      if (!TV.dialogOpen() && (!ff || !document.body.contains(ff) || ff.hasAttribute('data-disabled') || ff.hidden || (ff.parentNode && ff.parentNode.hidden))) {
        if (!(fid && TV.focus('[data-id="' + fid + '"]', true))) {
          var off = this.bStart.hasAttribute('data-disabled');
          TV.focus(off ? '[data-id="seat-0"]' : this.bStart, true);
        }
      }
    },
    onKey: function (key) {
      if (key === TV.KEY.BACK) {
        if (!room) { closeRoom(); TV.back(); return true; }
        TV.dialog({ title: L('Закрыть комнату?', 'Close the room?'), text: L('Телефоны отключатся. Чтобы сыграть снова, все войдут по новому коду.', 'Phones will disconnect. To play again, everyone joins with a new code.'),
                    buttons: [{ label: L('Остаться', 'Stay'), primary: true }, { label: L('Закрыть', 'Close'), onPick: function () { closeRoom(); TV.back(); } }] });
        return true;
      }
      return false;
    }
  };
  TV.screen('lobby', LOBBY);
  Gfx.onChange(function () { var c = TV.current(); if (c && c.name === 'game' && G && G.started) { GAME.bkey = null; GAME.paint(); } });

  /* ------------------------------------------------------------------ the safes
     One board per side: whose safe it cracks (the code as locked tumblers until it is opened), the rows of guesses
     with their lamps. Built once per game and quality level, then brought up to date in place: a new row is added
     (its tiles turn over and its lamps light one by one, only when seen live), nothing else is rebuilt. */
  function boardEl(parent, Ex, s, cls) {
    var S = Ex.sides[s], spec = Ex.spec, b = el('div', 'bc-safe' + (cls ? ' ' + cls : ''), null, parent), i;
    b.style.setProperty('--pc', sideColor(s));
    var head = el('div', 'bc-safe-head', null, b);
    b.n = el('div', 'bc-safe-n', String(S.m[0] + 1), head);
    var tx = el('div', 'bc-safe-text', null, head);
    b.name = el('div', 'bc-safe-name', '', tx);
    b.sub = el('div', 'bc-safe-sub', '', tx);
    b.cnt = el('div', 'bc-safe-cnt', '0', head);
    var lock = el('div', 'bc-lockline', null, b);
    b.lockName = el('div', 'bc-lock-name', '', lock);
    b.tumb = el('div', 'bc-tumblers', null, lock);
    b.tum = [];
    for (i = 0; i < spec.len; i++) { b.tum.push(A.sym(spec, '?', 'is-locked', b.tumb)); }
    b.rowsEl = el('div', 'bc-rows', null, b);
    b.more = el('div', 'bc-more', '', b.rowsEl);
    b.rows = []; b.shown = 0; b.side = s; b.len = spec.len;
    b.st = el('div', 'bc-safe-st', '', b);
    return b;
  }
  function rowEl(Ex, r, k, live) {
    var spec = Ex.spec, row = el('div', 'bc-row' + (live && Gfx.level() !== 'min' ? ' is-new' : '') + (r.skip ? ' is-skip' : '') + (!r.skip && r.b === spec.len ? ' is-win' : '') + (!r.skip && r.b === spec.len - 1 ? ' is-hot' : ''));
    el('span', 'bc-row-n', String(k + 1), row);
    var g = el('span', 'bc-row-g', null, row);
    if (r.skip) { el('span', 'bc-row-skip', L('ход пропущен', 'turn skipped'), g); }
    else { for (var j = 0; j < spec.len; j++) { A.sym(spec, r.g.charAt(j), '', g).style.transitionDelay = (j * 0.06).toFixed(2) + 's'; } }
    if (!r.skip) { A.lamps(spec, r.b, r.c, row, live && Gfx.level() !== 'min' ? '' : 'is-on'); }
    if (Ex.teams && r.by !== undefined) { el('span', 'bc-row-by', seatName(r.by, true), row); }
    if (live && Gfx.level() !== 'min') { TV.after(40, function () { row.classList.add('is-in'); var lp = row.querySelector('.bc-lamps'); if (lp) { lp.classList.add('is-on'); } }); }
    else { row.classList.add('is-in'); }
    return row;
  }
  function syncBoard(b, Ex, opts) {
    var S = Ex.sides[b.side], max = opts.rows || 10, rows = S.rows, i;
    /* rows: only the last `max` are in the DOM; older ones go (a counter says how many) */
    if (b.shown > rows.length) { TV.clear(b.rowsEl); b.more = el('div', 'bc-more', '', b.rowsEl); b.rows = []; b.shown = 0; }
    for (i = b.shown; i < rows.length; i++) {
      var live = opts.live && i === rows.length - 1 && G.last && G.last.s === b.side && now() - G.last.at < 1500;
      b.rows.push(b.rowsEl.appendChild(rowEl(Ex, rows[i], i, live)));
    }
    b.shown = rows.length;
    while (b.rows.length > max) { var old = b.rows.shift(); if (old.parentNode) { old.parentNode.removeChild(old); } }
    var hidden = rows.length - b.rows.length;
    b.more.textContent = hidden > 0 ? L('ещё ', '+') + hidden + L(' выше', ' earlier') : '';
    b.more.hidden = hidden <= 0;
    /* the lock: locked tumblers, opened when the game is over (or this safe is cracked: the winning row shows it anyway) */
    var Lk = Ex.locks[S.t], open = Ex.over || !!S.cr;
    var tk = open ? 'o' + Lk.code : 'x';
    if (b.tkey !== tk) {
      b.tkey = tk;
      b.tum.forEach(function (t, j) {
        A.paintSym(t, Ex.spec, open ? Lk.code.charAt(j) : '?');
        t.className = 'bc-sym' + (open ? ' is-open' : ' is-locked') + (open && Ex.spec.kind === 'colors' ? ' is-peg' : '') + (open && opts.live && Gfx.level() !== 'min' ? ' is-flip' : '');
        t.style.transitionDelay = (j * 0.12).toFixed(2) + 's';
      });
    }
    var last = B.lastRow(S), hot = !!(last && !last.skip && last.b === Ex.spec.len - 1 && !S.cr && !Ex.over);
    var turn = !Ex.over && Ex.phase === 'play' && (Ex.race ? B.live(Ex, b.side) : Ex.turn === b.side) && G.step && G.step.k === 'turn';
    var cls = 'bc-safe' + (opts.cls ? ' ' + opts.cls : '') + (turn ? ' is-turn' : '') + (hot ? ' is-close' : '') + (S.cr ? ' is-cracked' : '') + (!S.cr && !B.live(Ex, b.side) && Ex.phase === 'play' ? ' is-out' : '') +
      (AI && AI.side === b.side ? ' is-think' : '') + (Ex.over && Ex.best.indexOf(b.side) >= 0 ? ' is-best' : '');
    if (b.className !== cls) { b.className = cls; }
    return b;
  }
  A.boardEl = boardEl; A.syncBoard = syncBoard;

  /* -------------------------------------------------- the remote's keypad
     The code being typed (slots) and the keys of the kind: digits (the remote's number keys type too), the letters of
     the word list, or the pegs; ⌫ and the main button. Built once per seat, step and kind; the slots are repainted. */
  function keyRows(spec) {
    var a = spec.alpha, out = [], i;
    if (spec.kind === 'digits') { return ['12345', '67890']; }
    if (spec.kind === 'colors') { return [a]; }
    var per = a.length > 26 ? 11 : 9;
    for (i = 0; i < a.length; i += per) { out.push(a.slice(i, i + per)); }
    return out;
  }
  function picker(parent, spec, opts) {
    var P = { el: el('div', 'bc-pick' + (spec.kind === 'words' ? ' is-words' : '') + (spec.kind === 'colors' ? ' is-colors' : ''), null, parent), slots: [], code: '', spec: spec, opts: opts };
    P.title = el('div', 'bc-pick-title', opts.title || '', P.el);
    var sl = el('div', 'bc-pick-slots', null, P.el);
    for (var i = 0; i < spec.len; i++) { P.slots.push(A.sym(spec, '', 'is-slot', sl)); }
    P.err = el('div', 'bc-pick-err', '', P.el);
    var kb = el('div', 'bc-kb', null, P.el);
    keyRows(spec).forEach(function (rowS) {
      var row = el('div', 'bc-kb-row', null, kb);
      for (var j = 0; j < rowS.length; j++) {
        (function (ch) {
          var k = el('div', 'tv-key bc-key', null, row);
          k.setAttribute('data-focus', ''); k.setAttribute('data-id', 'key-' + ch);
          A.sym(spec, ch, 'is-key', k);
          k.addEventListener('click', function () { P.type(ch); });
        })(rowS.charAt(j));
      }
    });
    var br = el('div', 'bc-kb-row bc-kb-tools', null, kb);
    var del = el('div', 'tv-key bc-key bc-key--del', '⌫', br);
    del.setAttribute('data-focus', ''); del.setAttribute('data-id', 'key-del');
    del.addEventListener('click', function () { P.del(); });
    if (opts.rand) {
      var rb = el('div', 'tv-key bc-key bc-key--tool', L('Случайный', 'Random'), br);
      rb.setAttribute('data-focus', ''); rb.setAttribute('data-id', 'key-rand');
      rb.addEventListener('click', function () { P.code = B.randomCode(spec, Math.random, 1); P.err.textContent = ''; P.paint(); });
    }
    var go = el('div', 'tv-key bc-key bc-key--go', opts.button || L('Отправить', 'Send'), br);
    go.setAttribute('data-focus', ''); go.setAttribute('data-id', 'key-go');
    go.addEventListener('click', function () { P.send(); });
    P.go = go;
    P.type = function (ch) {
      if (P.code.length >= spec.len) { TV.sfx('bad'); P.err.textContent = L('Код уже набран — «⌫» стирает', 'The code is full — “⌫” deletes'); return; }
      if (!spec.rep && P.code.indexOf(ch) >= 0) { TV.sfx('bad'); P.err.textContent = B.whyText('rep', spec); return; }
      P.code += ch; P.err.textContent = ''; A.cue('key'); P.paint();
    };
    P.del = function () { P.code = P.code.slice(0, -1); P.err.textContent = ''; TV.sfx('move'); P.paint(); };
    P.send = function () {
      if (P.code.length < spec.len) { TV.sfx('bad'); P.err.textContent = B.whyText('len', spec); return; }
      var r = opts.onSend(P.code);
      if (r && !r.ok) { P.err.textContent = B.whyText(r.why, spec, r.ch); } else { P.err.textContent = ''; }
    };
    P.paint = function () {
      for (var j = 0; j < spec.len; j++) {
        var ch = P.code.charAt(j), t = P.slots[j];
        A.paintSym(t, spec, opts.mask && ch ? '•' : ch);
        var c = 'bc-sym is-slot' + (ch ? ' is-filled' : '') + (j === P.code.length ? ' is-cursor' : '') + (spec.kind === 'colors' && ch && !opts.mask ? ' is-peg' : '');
        if (t.className !== c) { t.className = c; }
      }
      P.go.classList.toggle('is-ready', P.code.length === spec.len);
    };
    P.paint();
    return P;
  }

  /* ------------------------------------------------------------------- the game */
  var GAME = {
    render: function (root) {
      root.classList.add('bc-game-screen');
      var ui = TV.layout(root, { title: A.title(), sub: '', hints: [['◀ ▶ ▲ ▼', L('клавиши', 'keys')], ['0–9', L('цифры', 'digits')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('пауза и меню', 'pause and menu')]] });
      this.ui = ui;
      this.chip = el('div', 'tv-chip bc-codechip', '', ui.right);
      this.arena = el('div', 'bc-arena', null, ui.body);
      this.banner = el('div', 'bc-banner', null, root);
      this.annEl = el('div', 'bc-ann', null, root);
      this.reactEl = el('div', 'bc-reacts', null, root);
      this.pauseEl = el('div', 'bc-paused', null, root);
      el('div', 'bc-paused-title', L('Пауза', 'Pause'), this.pauseEl);
      this.bkey = null; this.ctrlKey = null; this.pk = null;
      this.paint();
    },
    onShow: function () {
      var self = this;
      if (this.resumeOnShow) { this.resumeOnShow = false; A.party.resume(); }
      this.ctrlKey = null; this.paint(); A.party.resumeAi();
      TV.every(100, function () { self.tickPaint(); });
    },
    /* the seat the remote plays now: setting its code, or guessing */
    remoteSeat: function () {
      var Ex = E();
      if (!Ex || G.phase !== 'game' || G.paused || Ex.over) { return null; }
      var rs = remotes(), i;
      if (Ex.phase === 'set' && G.step && G.step.k === 'set') {
        for (i = 0; i < rs.length; i++) { var l = B.lockOf(Ex, rs[i]); if (l >= 0 && !Ex.locks[l].set) { return { seat: rs[i], mode: 'set' }; } }
        return null;
      }
      for (i = 0; i < rs.length; i++) { if (canGuess(rs[i])) { return { seat: rs[i], mode: 'guess' }; } }
      return null;
    },
    controls: function (list) {
      var key = list.map(function (b) { return b[0] + '|' + b[1]; }).join('|');
      if (key === this.ctrlKey) { return; }
      this.ctrlKey = key;
      var f = TV.focused(), fid = f && f.getAttribute('data-id'), onCtrl = f && this.ctrl.contains(f);
      TV.clear(this.ctrl);
      this.ctrl.className = 'bc-ctrl' + (list.length > 3 ? ' is-dense' : '');
      for (var i = 0; i < list.length; i++) { this.ctrl.appendChild(TV.button(list[i][1], list[i][2], (list[i][3] ? 'tv-btn--primary ' : '') + 'tv-btn--small', { id: list[i][0] })); }
      if (TV.dialogOpen() || !onCtrl) { return; }
      if (!(fid && TV.focus('[data-id="' + fid + '"]', true)) && this.ctrl.firstChild) { TV.focus(this.ctrl.firstChild, true); }
    },
    fixFocus: function () {
      if (TV.dialogOpen() || TV.current().name !== 'game') { return; }
      var f = TV.focused();
      if (this.P && (!f || !document.body.contains(f) || !f.hasAttribute('data-focus'))) { var k0 = this.P.el.querySelector('.bc-key'); if (k0) { TV.focus(k0, true); return; } }
      if ((!f || !document.body.contains(f) || !f.hasAttribute('data-focus')) && this.ctrl && this.ctrl.firstChild) { TV.focus(this.ctrl.firstChild, true); }
    },
    build: function (Ex) {
      var self = this, n = Ex.sides.length;
      TV.clear(this.arena);
      this.arena.className = 'bc-arena ns' + n + (n >= 3 ? ' is-grid' : '');
      this.boards = [];
      var rowsMax = n >= 3 ? 4 : (n === 1 ? 10 : 10);
      this.rowsMax = rowsMax;
      var colL = el('div', 'bc-col bc-col--boards' + (n >= 3 ? ' is-grid' : ''), null, this.arena);
      var center = null;
      if (n === 2) {
        this.boards.push(boardEl(colL, Ex, 0, ''));
        center = el('div', 'bc-col bc-col--center', null, this.arena);
        var colR = el('div', 'bc-col bc-col--boards', null, this.arena);
        this.boards.push(boardEl(colR, Ex, 1, ''));
      } else {
        for (var s = 0; s < n; s++) { this.boards.push(boardEl(colL, Ex, s, n >= 3 ? 'is-small' : 'is-wide')); }
        center = el('div', 'bc-col bc-col--center', null, this.arena);
      }
      this.center = center;
      this.status = el('div', 'bc-panel bc-status', null, center);
      this.stTitle = el('div', 'bc-status-title', '', this.status);
      this.stText = el('div', 'bc-status-text', '', this.status);
      this.tBox = el('div', 'bc-timer', null, this.status);
      this.tNum = el('div', 'bc-timer-num', '', this.tBox);
      var tr = el('div', 'tv-progress tv-progress--thick', null, this.tBox);
      this.tBar = el('div', 'tv-progress-bar', null, tr);
      this.pickBox = el('div', 'bc-pickbox', null, center);
      /* the vault dial in the middle when nobody types on the remote: it turns a little with every answer */
      this.dialBox = el('div', 'bc-centerdial', null, center);
      this.dialEl = A.dial(300, 'bc-cdial', true);
      this.dialBox.appendChild(this.dialEl);
      this.dialRot = 0; this.dialN = null;
      this.ctrl = el('div', 'bc-ctrl', null, center);
      this.P = null; this.pk = null; this.ctrlKey = null;
      self.built = true;
    },
    paint: function () {
      if (!G || !G.started || !G.E) { return; }
      if (G.phase === 'end') { var c0 = TV.current(); if (c0 && c0.name === 'game') { TV.replace('final'); } return; }
      if (G.phase !== 'game') { return; }
      var self = this, s = G.step || {}, Ex = E();
      A.look({ play: true });
      Gfx.scene(AI ? 'think' : 'game');
      this.chip.textContent = room ? L('Код ', 'Code ') + (G.code || '') + (hostId() ? L(' · ведущий ', ' · host ') + nm(hostId()) : '') : L('Без хаба', 'No hub');
      this.chip.classList.toggle('is-down', !!room && hubStatus !== 'connected');
      this.pauseEl.classList.toggle('is-on', !!G.paused);
      var sub = this.ui.header.querySelector('.tv-title-sub');
      if (sub) { sub.textContent = A.modeName(G.opts.mode) + ' · ' + B.specName(Ex.spec) + L(' · партия ', ' · game ') + G.games; }
      var key = G.games + ':' + Ex.sides.length + ':' + Gfx.level();
      if (this.bkey !== key || !this.boards || !this.arena.firstChild) { this.bkey = key; this.build(Ex); }
      /* the safes */
      this.boards.forEach(function (b, k) {
        syncBoard(b, Ex, { rows: self.rowsMax, live: true, cls: b.classList.contains('is-small') ? 'is-small' : (b.classList.contains('is-wide') ? 'is-wide' : '') });
        var S = Ex.sides[k], gi = B.guesser(Ex, k), kd = kindOf(gi);
        var nmT = (S.m.some(function (i) { return kindOf(i) === 'phone' && seat(i).pid === hostId(); }) ? '★ ' : '') + sideName(k, true);
        if (b.name.textContent !== nmT) { b.name.textContent = nmT; }
        var subT = Ex.teams ? S.m.map(function (i) { return seatName(i, true); }).join(' + ') : (kd === 'phone' ? L('телефон', 'phone') : (kd === 'remote' ? L('пульт', 'remote') : B.levelName(kd)));
        subT += (AI && AI.side === k ? L(' · думает…', ' · thinking…') : '') + (Ex.sides.length > 1 ? ' · ' + L('побед ', 'wins ') + (G.score[ident(S.m[0])] || 0) : '');
        if (b.sub.textContent !== subT) { b.sub.textContent = subT; }
        var cT = String(S.rows.length);
        if (b.cnt.textContent !== cT) { b.cnt.textContent = cT; }
        var ln = L('Сейф: ', 'Safe: ') + lockName(S.t);
        if (b.lockName.textContent !== ln) { b.lockName.textContent = ln; }
        var stT = '';
        if (Ex.phase === 'set') {
          var Lo = B.lockOf(Ex, S.m[0]);
          stT = Lo >= 0 ? (Ex.locks[Lo].set ? L('Код загадан 🔒', 'Code set 🔒') : L('Загадывает код…', 'Setting a code…')) : '';
        } else if (S.cr) { stT = L('Вскрыт за ', 'Cracked in ') + B.plural(S.cr, ['попытку', 'попытки', 'попыток'], ['guess', 'guesses']); }
        else if (S.gu) { stT = L('Сдался', 'Gave up'); }
        else if (!B.live(Ex, k) && Ex.phase === 'play') { stT = Ex.max && S.rows.length >= Ex.max ? L('Попытки кончились', 'Out of guesses') : L('Уже не догнать', 'Can\'t catch up'); }
        else if (!S.rows.length) { stT = L('Попыток пока нет', 'No guesses yet'); }
        if (b.st.textContent !== stT) { b.st.textContent = stT; }
        b.st.hidden = !stT;
      });
      /* the remote: a keypad for the seat that plays on it now */
      /* the keypad is built again for a new seat or a new guess only (not when the start banner goes: what was typed stays) */
      var rs = this.remoteSeat(), pk = rs ? G.games + ':' + rs.seat + ':' + rs.mode + ':' + (rs.mode === 'guess' ? Ex.sides[B.sideOf(Ex, rs.seat)].rows.length + ':' + totalRows() : '') : '';
      if (pk !== this.pk) {
        this.pk = pk;
        TV.clear(this.pickBox);
        this.P = null;
        if (rs) {
          var seatI = rs.seat;
          this.P = picker(this.pickBox, Ex.spec, rs.mode === 'set' ? {
            title: L('Загадывает ', 'Setting the code: ') + seatName(seatI) + L(' — остальные, отвернитесь!', ' — everyone else, look away!'), button: L('Загадать', 'Set'), rand: true, mask: false,
            onSend: function (code) { var r = A.party.remoteSet(seatI, code); if (r.ok) { A.cue('lock'); } return r; }
          } : {
            title: (remotes().length > 1 || Ex.sides.length > 1 ? seatName(seatI) + ': ' : '') + L('угадай код · ', 'crack the code · ') + lockName(Ex.sides[B.sideOf(Ex, seatI)].t),
            onSend: function (code) { return A.party.remoteGuess(seatI, code); }
          });
          this.P.seat = seatI; this.P.mode = rs.mode;
          if (rs.mode === 'set') { this.pickBox.classList.add('is-secret'); } else { this.pickBox.classList.remove('is-secret'); }
          if (!TV.dialogOpen()) {
            var first = this.P.el.querySelector('.bc-key');
            if (first) { TV.focus(first, true); }
          }
        }
        this.arena.classList.toggle('is-secret', !!(rs && rs.mode === 'set'));
      }
      this.dialBox.hidden = !!this.P;
      var lk = G.last ? G.last.tot + ':' + G.games : '';
      if (lk !== this.dialN) {
        if (this.dialN !== null && G.last && !G.last.skip) { this.dialRot += 36 + G.last.b * 54 + G.last.c * 18; }
        this.dialN = lk;
        this.dialEl.style.transform = 'rotate(' + this.dialRot + 'deg)';
      }
      if (this.P) {
        var f0 = G.flash && G.flash[this.P.seat];
        if (f0 && this.P.fn !== f0.n) { this.P.fn = f0.n; this.P.err.textContent = f0.text; }
      }
      /* the status */
      var st = '', title, hint = '';
      if (Ex.over) { title = winnerText(Ex); st = endWhy(Ex) + '.'; }
      else if (Ex.phase === 'set') {
        title = L('Загадываем коды', 'Setting the codes');
        var waiting = Ex.locks.map(function (Lk, l) { return Lk.set ? null : lockName(l); }).filter(function (x) { return x; });
        st = L('Каждый загадывает ', 'Everyone sets ') + B.specName(Ex.spec) + (seatList().some(function (i) { return kindOf(i) === 'phone'; }) ? L(' — на своём телефоне. ', ' — on their own phone. ') : '. ') + (waiting.length ? L('Ждём: ', 'Waiting for: ') + waiting.join(', ') + '.' : '');
      } else if (Ex.race) {
        title = Ex.sides.length === 1 ? L('Угадай код', 'Crack the code') : L('Гонка: все отгадывают сразу', 'Race: everyone guesses at once');
        st = lastText() + (Ex.sides.length === 1 ? B.specName(Ex.spec) + '.' : L('Меньше попыток — победа; поровну — кто быстрее.', 'Fewest guesses wins; on a tie, the quicker one.'));
      } else {
        var gi = B.guesser(Ex, Ex.turn);
        title = L('Ходит ', 'Guessing: ') + (Ex.teams ? seatName(gi, true) + ' (' + A.teamName(Ex.turn) + ')' : sideName(Ex.turn, true));
        if (AI) { st = L('Компьютер подбирает код… ', 'The computer is working it out… '); }
        else if (kindOf(gi) === 'phone') { st = L('Попытка — на телефоне. ', 'The guess is made on the phone. '); }
        st = lastText() + st;
        if (B.bestK(Ex) && Ex.fair === 'equal') { st += L('Последний ход, чтобы попыток было поровну.', 'The last turn, so everyone has had as many guesses.'); }
      }
      if (G.opts.hints && Ex.phase === 'play' && rs && rs.mode === 'guess') {
        var sI = B.sideOf(Ex, rs.seat);
        if (left[sI] !== undefined) { hint = L('Подходит кодов: ', 'Codes that still fit: ') + left[sI]; }
      }
      this.stTitle.textContent = title;
      this.stText.textContent = st + (hint ? ' ' + hint + '.' : '');
      this.tBox.hidden = !((G.endsAt || (G.paused && G.left)) && !Ex.over);
      /* the banner at the start */
      var showBan = s.k === 'start';
      this.banner.classList.toggle('is-on', showBan);
      if (showBan && this.banner.n !== s.n) {
        this.banner.n = s.n;
        TV.clear(this.banner);
        this.banner.appendChild(A.dial(200, 'bc-banner-dial', true));
        el('div', 'bc-banner-title', Ex.race ? (Ex.sides.length === 1 ? L('Вскрой сейф!', 'Crack the safe!') : L('Гонка! Все отгадывают сразу', 'Race! Everyone guesses at once')) : L('Первым угадывает ', 'First to guess: ') + sideName(Ex.first, true), this.banner);
        el('div', 'bc-banner-sub', B.specName(Ex.spec) + (Ex.sides.length > 1 && Ex.fair === 'equal' && !Ex.race ? L(' · попыток у всех поровну', ' · everyone gets as many guesses') : ''), this.banner);
      }
      /* buttons */
      var l = [];
      if (s.k === 'start') { l.push(['next', L('Дальше', 'Next'), function () { A.party.next(); }, true]); }
      if (s.k === 'over') { l.push(['next', L('Итоги', 'Results'), function () { A.party.next(); }, true]); }
      if (rs && rs.mode === 'guess' && (Ex.race || Ex.sides.length === 1)) { l.push(['give', L('Сдаться', 'Give up'), function () { self.confirmGive(B.sideOf(Ex, rs.seat)); }]); }
      if (G.endsAt && !Ex.over) { l.push(['more', L('+30 с', '+30 s'), function () { A.party.extend(30); }]); }
      l.push(['menu', L('Меню', 'Menu'), function () { self.menu(); }]);
      this.controls(l);
      this.paintAnn();
      this.fixFocus();
      this.tickPaint();
    },
    confirmGive: function (s) {
      TV.dialog({ title: L('Сдаться?', 'Give up?'), text: L('Код откроется, партия для тебя закончится.', 'The code will be shown and the game is over for you.'),
                  buttons: [{ label: L('Нет', 'No'), primary: true }, { label: L('Сдаться', 'Give up'), onPick: function () { A.party.giveUp(s); } }] });
    },
    paintAnn: function () {
      var a = G.ann, show = a && a.until > now();
      this.annEl.classList.toggle('is-on', !!show);
      if (show && this.annEl.n !== a.n) {
        this.annEl.n = a.n;
        TV.clear(this.annEl);
        el('div', 'bc-ann-title', a.title, this.annEl);
        if (a.text) { el('div', 'bc-ann-text', a.text, this.annEl); }
      }
    },
    paintReacts: function () {
      if (!this.reactEl || !this.reactEl.parentNode) { return; }
      var t = now(), live = reacts.filter(function (r) { return t - r.at < 3500; }), self = this;
      if (live.length === (this.reactN || 0) && live.length === 0) { return; }
      this.reactN = live.length;
      TV.clear(this.reactEl);
      live.forEach(function (r) {
        var b = el('div', 'bc-react', [el('b', '', r.text), ' ' + r.who], self.reactEl);
        b.style.left = (560 + r.x * 160) + 'px';
        b.style.animationDelay = (-(t - r.at) / 1000).toFixed(2) + 's';
      });
    },
    tickPaint: function () {
      if (G && G.ann && this.annEl && (G.ann.until > now()) !== this.annEl.classList.contains('is-on')) { this.paintAnn(); }
      this.paintReacts();
      if (!G || !G.started || !G.step || G.phase !== 'game') { return; }
      var f = TV.focused();
      if (!TV.dialogOpen() && (!f || !document.body.contains(f)) && TV.current().name === 'game') { this.fixFocus(); }
      var th = !!AI;
      if (this.thinkShown !== th) { this.thinkShown = th; this.paint(); return; }
      if (this.tBox && !this.tBox.hidden) {
        var lft = A.party.timeLeft(), total = G.total || 60000, sec = Math.ceil(lft / 1000);
        if (this.tNum.textContent !== String(sec) && sec <= 5 && sec > 0 && !G.paused) { A.cue('tick'); }
        if (this.tNum.textContent !== String(sec)) { this.tNum.textContent = String(sec); }
        this.tNum.classList.toggle('is-urgent', lft < 10000);
        this.tBar.style.setProperty('--p', Math.max(0, Math.min(1, lft / total)));
        this.tBar.classList.toggle('is-urgent', lft < 10000);
      }
    },
    menu: function () {
      var self = this, wasPaused = G.paused;
      A.party.pause();
      var btns = [{ label: L('Продолжить', 'Continue'), primary: true, onPick: function () { if (!wasPaused) { A.party.resume(); } } }];
      if (G.endsAt || G.left) { btns.push({ label: L('+30 секунд', '+30 seconds'), onPick: function () { A.party.extend(30); if (!wasPaused) { A.party.resume(); } } }); }
      btns.push({ label: L('Правила', 'Rules'), onPick: function () { self.resumeOnShow = !wasPaused; TV.go('howto'); } });
      if (room && present().some(function (e) { return seatOf(e.id) >= 0; })) { btns.push({ label: L('Исключить игрока', 'Remove a player'), onPick: function () { self.resumeOnShow = !wasPaused; TV.go('kick'); } }); }
      btns.push({ label: L('Закончить партию', 'End this game'), onPick: function () {
        TV.dialog({ title: L('Закончить партию?', 'End this game?'), text: L('Партия закончится без победителя, все вернутся в комнату ожидания.', 'The game ends with no winner and everyone goes back to the lobby.'),
                    buttons: [{ label: L('Нет', 'No'), primary: true, onPick: function () { if (!wasPaused) { A.party.resume(); } } }, { label: L('Да', 'Yes'), onPick: function () { var q = G.quick; A.party.backToLobby(); TV.home(); if (!q) { TV.go('lobby'); } } }] });
      } });
      btns.push({ label: L('Выйти в меню', 'To the menu'), onPick: function () { TV.home(); } });
      TV.dialog({ title: L('Пауза', 'Pause'), text: L('Партию можно продолжить и после выхода в меню.', 'You can continue the game after going to the menu.'), buttons: btns,
                  onClose: function () { if (!wasPaused) { A.party.resume(); } } });
    },
    onKey: function (key) {
      if (key === TV.KEY.BACK) { this.menu(); return true; }
      if (key === TV.KEY.PLAYPAUSE || key === TV.KEY.PAUSE || key === TV.KEY.PLAY) { if (G.paused) { A.party.resume(); } else { A.party.pause(); } return true; }
      var d = TV.digit(key);
      if (d >= 0 && this.P && this.P.spec.kind === 'digits') { this.P.type(String(d)); return true; }
      if (d >= 0 && this.P && this.P.spec.kind === 'colors' && d >= 1 && d <= this.P.spec.ncol) { this.P.type(String(d - 1)); return true; }
      return false;
    }
  };
  TV.screen('game', GAME);
  A.onChange(function () {
    var c = TV.current();
    if (!c) { return; }
    if (c.name === 'lobby') { LOBBY.paint(); } else if (c.name === 'game') { GAME.paint(); } else if (c.name === 'kick' && G && G.phase === 'end') { TV.replace('final'); }
  });

  /* -------------------------------------------------------------------- kick */
  TV.screen('kick', {
    render: function (root) {
      var ui = TV.layout(root, { title: A.title(), sub: L('Исключить игрока', 'Remove a player'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('исключить', 'remove')], [L('Назад', 'Back'), L('назад', 'back')]] });
      el('p', 'tv-lead', L('Исключённый игрок выходит из партии — она заканчивается, побеждает лучший из остальных. Телефон вернётся на экран входа.', 'A removed player leaves the game — it ends, and the best of the others wins. Their phone goes back to the join screen.'), ui.body);
      var grid = el('div', 'bc-kick tv-mt-2', null, ui.body);
      var list = G ? present().filter(function (e) { return seatOf(e.id) >= 0; }).map(function (e) { return e.id; }) : [];
      list.forEach(function (id, i) {
        var c = el('div', 'bc-pchip', null, grid);
        c.style.setProperty('--pc', A.COLORS[seatOf(id)]);
        c.setAttribute('data-focus', '');
        c.setAttribute('data-id', 'k-' + i);
        if (!i) { c.setAttribute('data-autofocus', ''); }
        el('span', 'bc-pchip-n', String(seatOf(id) + 1), c);
        el('span', 'bc-pchip-name', nm(id), c);
        c.addEventListener('click', function () {
          TV.dialog({ title: L('Исключить: ', 'Remove ') + nm(id) + '?', text: L('Это нельзя отменить.', 'This can\'t be undone.'),
                      buttons: [{ label: L('Нет', 'No'), primary: true }, { label: L('Исключить', 'Remove'), onPick: function () { TV.back(); kick(id); } }] });
        });
      });
      if (!list.length) { grid.appendChild(TV.button(L('Назад', 'Back'), function () { TV.back(); }, 'tv-btn--primary')); }
    },
    onShow: function () { A.look(); }
  });

  /* ------------------------------------------------------------------- final
     The winner, every safe opened with its code and the whole history of guesses, tonight's score. */
  TV.screen('final', {
    render: function (root) {
      var self = this, Ex = E(), w = Ex.winner, n = Ex.sides.length;
      root.classList.add('bc-final-screen');
      var ui = TV.layout(root, { title: A.title(), sub: L('Итоги', 'Results'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var wrap = el('div', 'bc-final' + (n >= 3 ? ' is-many' : ''), null, ui.body);
      var lft = el('div', 'bc-final-left', null, wrap);
      var ban = el('div', 'bc-panel bc-winner tv-anim-pop' + (w === 'D' ? ' is-draw' : '') + (w === null && n === 1 ? ' is-lost' : ''), null, lft);
      if (w !== 'D' && w !== null) { ban.style.setProperty('--pc', sideColor(w)); }
      el('div', 'tv-eyebrow', endWhy(Ex), ban);
      el('div', 'bc-winner-name', n === 1 ? winnerText(Ex) : (w === 'D' ? L('Ничья', 'A draw') : (w === null ? L('Никто не победил', 'Nobody won') : sideName(w, true))), ban);
      var fewest = B.bestK(Ex);
      el('div', 'bc-winner-sub', (G.opts.mode === 'daily' ? L('Задание дня · ', 'Code of the day · ') + G.day + ' · ' : (n > 1 ? L('Партия ', 'Game ') + G.games + ' · ' : '')) + B.specName(Ex.spec) +
        (fewest && n > 1 ? L(' · вскрыт за ', ' · cracked in ') + B.plural(fewest, ['попытку', 'попытки', 'попыток'], ['guess', 'guesses']) : ''), ban);
      var row = el('div', 'tv-row bc-final-btns', null, lft);
      row.appendChild(TV.button(G.quick || n === 1 ? L('Ещё раз', 'Again') : L('Реванш', 'Rematch'), function () { if (A.party.rematch()) { TV.home(); TV.go('game'); } else { TV.home(); TV.go('lobby'); } }, 'tv-btn--primary', { id: 'again', autofocus: true }));
      if (!G.quick) { row.appendChild(TV.button(L('Кто играет', 'Players'), function () { A.party.backToLobby(); TV.home(); TV.go('lobby'); }, '', { id: 'lobby' })); }
      row.appendChild(TV.button(L('В меню', 'Menu'), function () { self.leave(); }, '', { id: 'menu' }));
      var voters0 = seatList().map(function (i) { return seat(i).kind === 'phone' ? seat(i).pid : null; }).filter(function (p) { return p && G.players[p] && !G.players[p].gone; });
      var nv = room && voters0.length && room.voteButtons ? room.voteButtons(Array.prototype.slice.call(row.children), { key: 'final' + G.games + ':' + Date.now(), players: voters0 }) : null;
      if (nv) { el('div', 'bc-vote', [nv.badge()], lft); }
      if (n > 1) {
        var sc = el('div', 'bc-panel bc-score', null, lft);
        el('div', 'tv-eyebrow', L('Счёт вечера · победы', 'Tonight · wins'), sc);
        seatList().forEach(function (i) {
          var c = el('div', 'bc-score-row', null, sc);
          c.style.setProperty('--pc', A.COLORS[i]);
          el('span', 'bc-score-name', seatName(i, true), c);
          el('span', 'bc-score-n', String(G.score[ident(i)] || 0), c);
        });
        if (G.draws) { el('div', 'bc-score-draws', L('Ничьих: ', 'Draws: ') + G.draws, sc); }
        if (!Ex.race) { el('div', 'bc-final-note', L('В реванше первым угадывает ', 'In the rematch the first to guess is ') + sideName(((G.first || 0) + 1) % n, true) + '.', sc); }
      } else if (G.opts.mode === 'daily') {
        var d = A.dailyStore(), k = d.kinds[G.opts.kind] || {};
        var sc2 = el('div', 'bc-panel bc-score', null, lft);
        el('div', 'tv-eyebrow', L('Задание дня · ', 'Code of the day · ') + B.kindName(G.opts.kind), sc2);
        el('div', 'bc-final-note', L('Сыграно ', 'Played ') + (k.played || 0) + L(' · вскрыто ', ' · cracked ') + (k.won || 0) + L(' · серия ', ' · streak ') + (k.streak || 0) + '.', sc2);
      } else {
        var st = TV.store.get('stats', {}) || {};
        var sc3 = el('div', 'bc-panel bc-score', null, lft);
        el('div', 'tv-eyebrow', L('Тренировки', 'Practice'), sc3);
        el('div', 'bc-final-note', L('Сыграно ', 'Played ') + (st.solo || 0) + (st.solo ? L(' · в среднем ', ' · on average ') + ((st.soloSum || 0) / st.solo).toFixed(1) + L(' попытки', ' guesses') : '') + '.', sc3);
      }
      var right = el('div', 'bc-final-right' + (n >= 3 ? ' is-grid' : ''), null, wrap);
      Ex.sides.forEach(function (S, s) {
        var b = boardEl(right, Ex, s, 'is-final' + (n >= 3 ? ' is-small' : ''));
        b.name.textContent = sideName(s, true);
        b.sub.textContent = S.cr ? L('вскрыт за ', 'cracked in ') + B.plural(S.cr, ['попытку', 'попытки', 'попыток'], ['guess', 'guesses']) : (S.gu ? L('сдался', 'gave up') : L('не вскрыт', 'not cracked'));
        b.cnt.textContent = String(S.rows.length);
        b.lockName.textContent = L('Сейф: ', 'Safe: ') + lockName(S.t);
        b.st.hidden = true;
        syncBoard(b, Ex, { rows: n >= 3 ? 5 : (n === 1 ? 12 : 11), live: false, cls: 'is-final' + (n >= 3 ? ' is-small' : '') });
      });
    },
    onShow: function () { A.look(); Gfx.scene('final'); var Ex = E(); if (Ex && Ex.winner !== null && Ex.winner !== 'D') { A.cue('win'); } },
    leave: function () { if (room) { closeRoom(); } else if (G) { A.party.backToLobby(); } TV.home(); },
    onKey: function (key) {
      if (key === TV.KEY.BACK) {
        var self = this;
        if (!room) { self.leave(); return true; }
        TV.dialog({ title: L('Выйти в меню?', 'Go to the menu?'), text: L('Комната закроется, телефоны отключатся.', 'The room will close and phones will disconnect.'),
                    buttons: [{ label: L('Остаться', 'Stay'), primary: true }, { label: L('Выйти', 'Exit'), onPick: function () { self.leave(); } }] });
        return true;
      }
      return false;
    }
  });
})();
