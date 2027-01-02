/* «Балда» / Balda — the game: 2–4 players (a phone, the remote or the computer each), the room on the party hub
   (optional: without it the remote and the computer still play), the lobby, the move machine (start -> turn -> … ->
   over), the vote on a word the dictionary doesn't know, undo by agreement, hints, the timer, the phone views,
   spectators and the TV screens: lobby, the board, kick, final. The game lives in G (memory + localStorage), the rules
   in Balda (engine.js). */
(function () {
  'use strict';
  var A = Bd, B = Balda, el = TV.el;
  var room = null, G = null, hubStatus = 'offline', role = null;
  var SESSION = Math.random().toString(36).slice(2, 7);   /* view ids never repeat across TV restarts */
  var cur = {}, seq = 0, reacts = [], reactAt = {};
  var START_MS = 1800, OVER_MS = 2800, VOTE_MS = 45000;
  A.AI_WALL = 6000;         /* the computer's search stops after this long on the clock, however slow the TV */

  function now() { return Date.now(); }
  var lastSaved = '';
  function save() {
    if (!G) { return; }
    var s = JSON.stringify(G);
    if (s !== lastSaved) { lastSaved = s; try { window.localStorage.setItem('tv.balda.party', s); } catch (e) { lastSaved = ''; } }
  }
  function fresh(code) {
    var seats = [];
    for (var i = 0; i < 4; i++) { seats.push({ kind: A.cfg.seats[i], pid: null }); }
    return { v: 1, code: code, phase: 'lobby', players: {}, order: [], started: false, games: 0, hist: [], score: {}, draws: 0,
             seats: seats, np: A.cfg.np, first: 0 };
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
  function kindOf(i) { return G.seats[i].kind; }
  function sides() { var out = []; for (var i = 0; i < np(); i++) { out.push(i); } return out; }
  function sideOf(pid) { for (var i = 0; i < np(); i++) { var s = G.seats[i]; if (s.kind === 'phone' && s.pid === pid) { return i; } } return -1; }
  function remotes() { return sides().filter(function (i) { return kindOf(i) === 'remote'; }); }
  /* a side in words: the phone's player, «Пульт · 2», «Компьютер · сложный» */
  function sideName(i, short) {
    var s = G.seats[i];
    if (s.kind === 'phone') { return s.pid && G.players[s.pid] ? G.players[s.pid].name : L('Телефон', 'Phone'); }
    if (s.kind === 'remote') { return remotes().length > 1 ? L('Пульт · ', 'Remote · ') + (i + 1) : L('Пульт', 'Remote'); }
    var ais = sides().filter(function (j) { return A.isAi(kindOf(j)); }).length;
    if (short) { return L('Компьютер', 'Computer') + (ais > 1 ? ' ' + (i + 1) : ''); }
    return A.kindName(s.kind);
  }
  A.party.sideName = function (i) { return G ? sideName(i) : ''; };
  function ident(i) { var s = G.seats[i]; return s.kind === 'phone' ? 'p:' + s.pid : (s.kind === 'remote' ? 'r:' + i : 'ai:' + s.kind + ':' + i); }
  function humanSide(i) { return !A.isAi(kindOf(i)); }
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
    if (lobby) { G.np = A.cfg.np; for (k = 0; k < 4; k++) { G.seats[k].kind = A.cfg.seats[k]; } }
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
        if (sideOf(e.id) >= 0 || (lobby && e.watch)) { continue; }
        if (!lobby && !online(e.id)) { continue; }
        s.pid = e.id;
        if (!lobby) { e.watch = false; announce(L('Телефон вернулся', 'A phone is back'), e.name + L(' играет за игрока ', ' plays as player ') + (k + 1)); }
        break;
      }
    }
    if (lobby) { present().forEach(function (e) { if (!e.watch && sideOf(e.id) < 0) { e.watch = true; } }); }
  }
  A.party.cycleSeat = function (i) {
    ensureG();
    A.cfg.seats[i] = A.nextKind(A.cfg.seats[i], A.hub.ok === false || (!room && hubStatus !== 'connected') ? false : true);
    A.saveCfg();
    changed();
  };
  /* «Поменять»: the seats move one place round (who moves first changes) */
  A.party.swap = function () {
    ensureG();
    var n = A.cfg.np, kinds = A.cfg.seats.slice(0, n), pids = G.seats.slice(0, n).map(function (s) { return s.pid; });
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
    return '';
  }
  A.party.notReady = function () { return G ? notReady() : ''; };

  /* -------------------------------------------------------------- the flow */
  function timed(k) {
    var Ex = E();
    return (k === 'turn' || k === 'start') && G.opts.timer && Ex && !Ex.over && !A.isAi(kindOf(Ex.turn));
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
    G.flash = {}; G.passAsk = {}; G.rej = null;
    if (k === 'turn' && G.hint && (!E() || G.hint.n !== E().moves.length)) { G.hint = null; }
    changed();
    if (k === 'turn') { aiStart(); }
  }
  function stat(key, add) { var s = TV.store.get('stats', {}) || {}; s[key] = (s[key] || 0) + (add === undefined ? 1 : add); TV.store.set('stats', s); }

  function startGame(first) {
    ensureG();
    var why = notReady();
    if (why) { TV.sfx('bad'); TV.toast(why); return false; }
    if (!A.ready(A.cfg.dict)) {
      TV.toast(L('Готовим словарь…', 'Getting the dictionary ready…'), 1500);
      A.prepare(A.cfg.dict, function () { var c = TV.current(); if (startGame(first) && c && c.name === 'lobby') { TV.go('game'); } });
      return false;
    }
    if (role) { role.close(); }
    closeVote();
    aiStop();
    G.started = true; G.phase = 'game';
    G.opts = JSON.parse(JSON.stringify(A.cfg));
    G.np = G.opts.np;
    G.first = (+first || 0) % G.np;
    G.E = B.newGame({ lang: G.opts.dict, n: G.opts.size, np: G.np, first: G.first, seed: SESSION + ':' + now() });
    G.games = (G.games || 0) + 1;
    G.paused = false; G.undo = null; G.vote = null; G.last = null; G.ann = null; G.hint = null; G.hints = {};
    cur = {};
    setStep('start');
    A.cue('start');
    return true;
  }
  A.party.start = function () { return startGame(0); };
  A.party.rematch = function () {
    if (!G) { return false; }
    var f = ((G.first || 0) + 1) % (G.np || 2);
    G.phase = 'lobby'; G.started = false;
    if (startGame(f)) { return true; }
    A.party.backToLobby();
    return false;
  };
  function canAct() {
    var Ex = E();
    return !!(Ex && !Ex.over && G.phase === 'game' && G.step && (G.step.k === 'turn' || G.step.k === 'start') && !G.paused && !G.vote);
  }
  /* a word from a phone, the remote or the computer: played, or refused with the reason (and for a word the dictionary
     doesn't know, the question «Засчитать?» may follow) */
  function doWord(side, c, l, path, how, custom) {
    var Ex = E();
    if (!canAct() || Ex.turn !== side) { return { ok: false, why: 'turn' }; }
    var r = B.check(Ex, c, l, path, { custom: !!custom });
    if (!r.ok) {
      if (r.why === 'unknown' && G.opts.check === 'vote') { G.rej = { p: side, c: +c, l: l, path: path.slice(), w: r.word, n: (G.rej ? G.rej.n : 0) + 1 }; }
      G.flash = G.flash || {};
      G.flash[side] = { n: ((G.flash[side] && G.flash[side].n) || 0) + 1, text: B.whyText(r.why, r.word), why: r.why };
      A.cue('bad');
      changed();
      return r;
    }
    B.play(Ex, side, c, l, path, { custom: !!custom });
    aiStop();
    G.undo = null; G.hint = null;
    G.last = { p: side, c: +c, l: B.fold(l), path: path.map(Number), w: r.word, pts: r.pts, how: how, n: Ex.moves.length, at: now(), x: !!custom };
    stat('words'); stat('letters', r.pts);
    var st = TV.store.get('stats', {}) || {};
    if (!st.longest || r.word.length > String(st.longest).length) { st.longest = r.word; TV.store.set('stats', st); }
    A.cue('word', r.pts);
    if (Ex.over) { setStep('over'); } else { setStep('turn'); }
    return r;
  }
  function doPass(side, why) {
    var Ex = E();
    if (!canAct() || Ex.turn !== side) { return false; }
    B.pass(Ex, side, why);
    aiStop();
    G.undo = null; G.hint = null;
    G.last = { p: side, pass: why || 'pass', n: Ex.moves.length, at: now() };
    A.cue('pass');
    if (why === 'timer') { announce(L('Время вышло', 'Time\'s up'), sideName(side) + L(' пропускает ход.', ' misses the move.')); }
    if (Ex.over) { setStep('over'); } else { setStep('turn'); }
    return true;
  }
  A.party.remoteWord = function (c, l, path) { var Ex = E(); if (!Ex || kindOf(Ex.turn) !== 'remote') { return { ok: false, why: 'turn' }; } return doWord(Ex.turn, c, l, path, 'remote'); };
  A.party.remotePass = function () { var Ex = E(); return !!(Ex && kindOf(Ex.turn) === 'remote' && doPass(Ex.turn, 'pass')); };
  A.party.canAct = canAct;
  function finish() {
    var Ex = E();
    closeVote(); aiStop();
    G.phase = 'end';
    if (Ex.winner !== 'D' && Ex.winner !== null) {
      var id = ident(Ex.winner);
      G.score[id] = (G.score[id] || 0) + 1;
      if (humanSide(Ex.winner) && sides().some(function (i) { return A.isAi(kindOf(i)); })) { stat('beatAi'); }
    } else { G.draws = (G.draws || 0) + 1; }
    G.pts = G.pts || {};
    sides().forEach(function (i) { G.pts[ident(i)] = (G.pts[ident(i)] || 0) + Ex.scores[i]; });
    G.hist.push({ no: G.games, winner: Ex.winner, ids: sides().map(ident), scores: Ex.scores.slice(), at: now() });
    if (G.hist.length > 30) { G.hist.shift(); }
    stat('games');
    cur = {};
    changed();
  }
  A.party.finish = finish;

  /* ----------------------------------------------------------- the vote
     A word the dictionary doesn't know: the player who made it may ask the others «Засчитать?». Phones of the other
     players vote on their phones; for players on the remote (and when nobody else is human) the TV's buttons decide.
     Yes by the majority of those who answered (a tie is no), or at once by the TV's buttons. The turn's timer waits. */
  function voters(p) { return sides().filter(function (i) { return i !== p && kindOf(i) === 'phone' && seat(i).pid && online(seat(i).pid); }); }
  function startVote(side) {
    var r = G.rej;
    if (!r || r.p !== side || G.vote || !canAct() || G.opts.check !== 'vote') { return false; }
    var need = voters(side), tv = remotes().some(function (i) { return i !== side; }) || !need.length;
    G.vote = { p: side, c: r.c, l: r.l, path: r.path, w: r.w, need: need, tv: tv, yes: {}, no: {}, n: (G.votes = (G.votes || 0) + 1), at: now() };
    if (G.endsAt) { G.vleft = Math.max(0, G.endsAt - now()); G.endsAt = 0; } else { G.vleft = 0; }
    announce(L('Засчитать слово?', 'Does it count?'), sideName(side) + L(' предлагает ', ' offers ') + r.w.toUpperCase() + L(' — в словаре его нет.', ' — it isn\'t in the dictionary.'));
    A.cue('vote');
    changed();
    return true;
  }
  function vote(side, yes) {
    var v = G.vote;
    if (!v || v.need.indexOf(side) < 0) { return; }
    delete v.yes[side]; delete v.no[side];
    (yes ? v.yes : v.no)[side] = 1;
    var left = v.need.filter(function (i) { return !v.yes[i] && !v.no[i] && seat(i).pid && online(seat(i).pid); });
    if (!left.length) { resolveVote(Object.keys(v.yes).length > Object.keys(v.no).length); return; }
    changed();
  }
  function resolveVote(ok) {
    var v = G.vote;
    if (!v) { return; }
    G.vote = null;
    cur = {};
    if (G.vleft) { G.endsAt = now() + G.vleft; G.tk = (G.tk || 0) + 1; G.tkSecs = Math.max(1, Math.floor(G.vleft / 1000)); }
    G.vleft = 0;
    if (ok) {
      A.addCustom(E().lang, v.w);
      announce(L('Засчитано!', 'It counts!'), v.w.toUpperCase() + L(' — теперь это слово знает и телевизор.', ' — the TV knows this word now.'));
      doWord(v.p, v.c, v.l, v.path, 'vote', true);
    } else {
      G.rej = null;
      announce(L('Не засчитано', 'It doesn\'t count'), v.w.toUpperCase() + L(' — ищи другое слово.', ' — look for another word.'));
      G.flash = G.flash || {};
      G.flash[v.p] = { n: ((G.flash[v.p] && G.flash[v.p].n) || 0) + 1, text: v.w.toUpperCase() + L(' не засчитали', ' doesn\'t count'), why: 'vote' };
      A.cue('bad');
      changed();
    }
  }
  function closeVote0() { if (G && G.vote) { G.vote = null; if (G.vleft) { G.endsAt = now() + G.vleft; } G.vleft = 0; } }
  A.party.vote = function () { return G ? G.vote : null; };
  A.party.voteTv = function (yes) { if (G && G.vote) { resolveVote(!!yes); } };
  A.party.askVote = function () { var Ex = E(); return !!(Ex && G.rej && kindOf(G.rej.p) === 'remote' && startVote(G.rej.p)); };
  A.party.rej = function () { return G ? G.rej : null; };
  A.party.flashFor = function (i) { return G && G.flash ? G.flash[i] : null; };

  /* ------------------------------------------------------------------ undo
     A player asks to take back their own last move (and whatever came after it); every other human player agrees —
     on the phone, or with the TV's button for the players on the remote. Against the computer alone, or everyone on
     one remote, it is at once. */
  function canUndo(side) { var Ex = E(); return !!(G.opts && G.opts.undo && Ex && !Ex.over && G.phase === 'game' && G.step && G.step.k !== 'over' && !G.vote && B.undoCount(Ex, side) > 0); }
  function undoNeeds(side) {
    var out = [];
    sides().forEach(function (i) {
      if (i === side || A.isAi(kindOf(i))) { return; }
      if (kindOf(i) === 'phone') { if (seat(i).pid && online(seat(i).pid)) { out.push(i); } }
      else if (kindOf(side) !== 'remote') { out.push(i); }
    });
    return out;
  }
  function applyUndo(by) {
    var Ex = E(), n = B.undoCount(Ex, by);
    if (!n) { return false; }
    aiStop();
    G.E = B.undo(Ex, n);
    G.undo = null; G.hint = null;
    G.last = null;
    var lm = B.lastMove(G.E);
    if (lm) { G.last = { p: lm.p, c: lm.c, l: lm.l, path: lm.path, w: lm.w, pts: lm.pts, how: 'undo', n: G.E.moves.length, at: 0 }; }
    G.undos = (G.undos || 0) + 1;
    announce(L('Ход отменён', 'Move taken back'), (n > 1 ? L('Отменено ходов: ', 'Moves taken back: ') + n + '. ' : '') + L('Снова ходит ', 'Back to ') + sideName(G.E.turn) + '.');
    setStep('turn');
    return true;
  }
  function requestUndo(side) {
    if (!canUndo(side) || G.paused) { return false; }
    var need = undoNeeds(side);
    if (!need.length) { return applyUndo(side); }
    if (G.undo && G.undo.by !== side) { return false; }
    G.undo = { by: side, at: E().moves.length, ok: {} };
    announce(L('Просьба отменить ход', 'Asking to undo'), sideName(side) + L(' просит отменить свой ход.', ' asks to take back their move.'));
    changed();
    return true;
  }
  function agreeUndo(side) {
    var u = G.undo, Ex = E();
    if (!u || u.by === side || !Ex || u.at !== Ex.moves.length) { return false; }
    u.ok[side] = 1;
    var need = undoNeeds(u.by).filter(function (i) { return !u.ok[i]; });
    if (!need.length) { return applyUndo(u.by); }
    changed();
    return true;
  }
  function declineUndo(side) {
    var u = G.undo;
    if (!u) { return false; }
    G.undo = null;
    if (u.by !== side) { announce(L('Не отменяем', 'No undo'), sideName(side) + L(' против — играем дальше.', ' says no — play on.')); }
    changed();
    return true;
  }
  /* the TV's buttons: «Отменить ход» for a remote player, «Согласиться» for the remote players a phone asks */
  A.party.undoState = function () {
    var Ex = E();
    if (!Ex || G.phase !== 'game' || Ex.over || !G.opts.undo || G.vote) { return null; }
    var u = G.undo, st = { ask: -1, agree: false };
    if (u && remotes().some(function (i) { return i !== u.by && !u.ok[i]; }) && kindOf(u.by) !== 'remote') { st.agree = true; }
    /* «Undo» for the remote: the remote player who made the latest word (and whatever came after it goes too) */
    var lm = null;
    for (var k = Ex.moves.length - 1; k >= 0; k--) { if (!Ex.moves[k].pass && kindOf(Ex.moves[k].p) === 'remote') { lm = Ex.moves[k]; break; } }
    if (lm && canUndo(lm.p) && !(u && u.by === lm.p)) { st.ask = lm.p; }
    return st;
  };
  A.party.askUndo = function (i) { return requestUndo(i); };
  A.party.agreeUndoTv = function () { var u = G && G.undo; if (!u) { return false; } var r = false; remotes().forEach(function (i) { if (i !== u.by && G.undo) { r = agreeUndo(i) || r; } }); return r; };
  A.party.declineUndo = function () { var u = G && G.undo; return u ? declineUndo(remotes()[0] === undefined ? -1 : remotes()[0]) : false; };

  /* ------------------------------------------------------------- the computer and hints
     The search runs in slices of a few milliseconds, one per frame, so the board and the animations stay smooth on a
     weak TV; it feeds the frame monitor (kit gfx.js) while it runs. A least time on the clock so the computer never
     answers before the last word has been drawn. A hint is the same search (a word of middle length) for a human. */
  var AI = null;
  var raf = window.requestAnimationFrame ? function (f) { return window.requestAnimationFrame(f); } : function (f) { return setTimeout(function () { f(now()); }, 16); };
  var caf = window.cancelAnimationFrame ? function (h) { window.cancelAnimationFrame(h); } : function (h) { clearTimeout(h); };
  function aiStop() { if (AI) { if (AI.h) { caf(AI.h); } AI = null; } }
  function aiKey() { return G.games + ':' + E().moves.length + ':' + G.step.n; }
  function aiStart() {
    var Ex = E();
    if (!Ex || Ex.over || !G.step || G.step.k !== 'turn' || G.phase !== 'game') { return; }
    var kind = kindOf(Ex.turn);
    if (!A.isAi(kind)) { return; }
    if (!A.ready(Ex.lang)) { A.prepare(Ex.lang, function () { aiStart(); }); return; }
    var key = aiKey();
    if (AI && AI.key === key) { return; }
    aiStop();
    var th = B.think(Ex, kind, { seed: SESSION + ':' + key });
    var r = Math.random();
    AI = { key: key, th: th, t0: now(), min: kind === 'easy' ? 1100 + r * 700 : (kind === 'medium' ? 1300 + r * 900 : 1500), side: Ex.turn, hint: false };
    AI.h = raf(aiFrame);
  }
  function hintStart(side) {
    var Ex = E();
    if (!G.opts.hints || !canAct() || Ex.turn !== side || AI || !humanSide(side)) { return false; }
    if (G.hint && G.hint.n === Ex.moves.length) { return true; }
    if (!A.ready(Ex.lang)) { return false; }
    G.hints = G.hints || {};
    G.hints[side] = (G.hints[side] || 0) + 1;
    G.hint = { p: side, n: Ex.moves.length, busy: true, mv: null };
    AI = { key: 'hint:' + G.games + ':' + Ex.moves.length, th: B.think(Ex, 'hint', { seed: SESSION + ':h' + Ex.moves.length }), t0: now(), min: 0, side: side, hint: true };
    AI.h = raf(aiFrame);
    changed();
    return true;
  }
  A.party.hint = function () { var Ex = E(); return !!(Ex && kindOf(Ex.turn) === 'remote' && hintStart(Ex.turn)); };
  A.party.hintState = function () { return G ? G.hint : null; };
  function aiFrame(t) {
    var a = AI;
    if (!a) { return; }
    a.h = 0;
    var Ex = E();
    if (a.hint) {
      if (!G || !Ex || !canAct() || !G.hint || G.hint.n !== Ex.moves.length || Ex.turn !== a.side) { AI = null; if (G && G.hint && G.hint.busy) { G.hint = null; changed(); } return; }
    } else if (!G || !Ex || Ex.over || G.phase !== 'game' || !G.step || G.step.k !== 'turn' || aiKey() !== a.key) { AI = null; return; }
    if (typeof t === 'number' && window.Gfx && Gfx.frame) { Gfx.frame(t); }
    if (G.paused || (TV.dialogOpen() && !a.hint)) { a.t0 += 16; a.h = raf(aiFrame); return; }
    var slice = Gfx.level() === 'high' ? 8 : 5;
    if (!a.th.done) { a.th.step(slice); }
    if (!a.th.done && now() - a.t0 > A.AI_WALL) { a.th.force(); }
    if (a.th.done && now() - a.t0 >= a.min) {
      AI = null;
      var m = a.th.move;
      if (a.hint) {
        G.hint.busy = false; G.hint.mv = m ? { c: m.c, l: m.l, path: m.path, w: m.w } : null;
        if (!m) { G.hint.none = true; }
        changed();
        return;
      }
      if (!m || !doWord(a.side, m.c, m.l, m.path, 'ai').ok) { doPass(a.side, 'pass'); }
      return;
    }
    a.h = raf(aiFrame);
  }
  A.party.thinking = function () { return AI && !AI.hint ? { side: AI.side, iters: AI.th.iters, spent: AI.th.spent, since: now() - AI.t0, found: AI.th.found } : null; };

  /* ------------------------------------------------------------------ phones */
  function header() {
    var Ex = G && G.E;
    if (!Ex || !G.started) { return A.title(); }
    return A.title() + L(' · ход ', ' · move ') + (Ex.moves.length + 1);
  }
  function choiceView(kind, title, text, options, meta, repeat, sid) {
    var v = { type: 'choice', title: title, text: text, options: options };
    if (repeat) { v.repeat = true; }
    return { view: v, kind: kind, meta: meta || {}, sid: sid };
  }
  function scoreLine() { var Ex = E(); return sides().map(function (i) { return Ex.scores[i]; }).join(' : '); }
  /* the board for a phone (party grid view, skin «balda», phone page of 2 January 2027, the evening; an older page shows the
     view's title and text over a plain board) */
  function board(mode, pid, extra) {
    var Ex = E(), me = sideOf(pid), d = B.dict(Ex.lang, true);
    var v = { type: 'grid', mode: mode, skin: 'balda', size: Ex.n, cells: B.grid(Ex), alpha: d ? d.alpha : '',
              rows: [], cols: [], start: Ex.start.length === Ex.n ? Math.floor(Ex.n / 2) : -1 };
    if (me >= 0) { v.me = A.COLORS[me]; }
    var lm = B.lastMove(Ex);
    if (lm) { v.last = { c: lm.c, path: lm.path, w: lm.w.toUpperCase(), color: A.COLORS[lm.p] }; }
    v.labels = {
      pick: L('Нажми пустую клетку рядом с буквами', 'Tap an empty square next to the letters'),
      letter: L('Какую букву поставить?', 'Which letter goes there?'),
      trace: L('Проведи по буквам слова — через новую', 'Slide over the letters of the word — through the new one'),
      far: L('Новая буква — только рядом с другими буквами', 'The new letter must touch another letter'),
      first: L('Сначала выбери пустую клетку для новой буквы', 'First pick an empty square for the new letter'),
      adj: L('Следующая буква — в соседней клетке (не по диагонали)', 'The next letter must be in a neighbouring square (not diagonal)'),
      twice: L('Эта клетка уже в слове', 'That square is already in the word'),
      empty: L('Слово не идёт через пустые клетки', 'A word can\'t cross empty squares'),
      nonew: L('Слово должно проходить через новую букву', 'The word must go through the new letter'),
      short: L('Слово — хотя бы из двух букв', 'A word needs at least two letters'),
      reset: L('Сброс', 'Reset'), change: L('Буква', 'Letter'), pts: L('очк.', 'pts'), last: L('Последний ход', 'Last move')
    };
    for (var k in extra) { if (extra.hasOwnProperty(k) && extra[k] !== undefined && extra[k] !== null) { v[k] = extra[k]; } }
    return v;
  }
  function turnActions(pid, side) {
    var acts = [], u = G.undo;
    if (u && u.by !== side) {
      if (!u.ok[side]) { acts.push({ id: 'undo-yes', text: L('Отменить его ход', 'Take it back'), color: 'green' }); acts.push({ id: 'undo-no', text: L('Нет, играем', 'No, play on'), color: 'gray' }); }
      return acts;
    }
    if (u && u.by === side) { acts.push({ id: 'undo-no', text: L('Не отменять', 'Never mind'), color: 'gray' }); return acts; }
    if (G.passAsk && G.passAsk[side]) {
      acts.push({ id: 'pass-yes', text: L('Да, пропустить', 'Yes, pass'), color: 'red' });
      acts.push({ id: 'pass-no', text: L('Нет', 'No'), color: 'gray' });
      return acts;
    }
    if (G.rej && G.rej.p === side && G.opts.check === 'vote') { acts.push({ id: 'ask', text: L('Засчитать ', 'Ask: ') + G.rej.w.toUpperCase() + '?', color: 'blue' }); }
    if (G.opts.hints && !(G.hint && G.hint.n === E().moves.length && G.hint.p === side && (G.hint.mv || G.hint.none))) { acts.push({ id: 'hint', text: G.hint && G.hint.busy ? L('Ищем…', 'Looking…') : L('Подсказка', 'Hint'), color: 'gray', off: !!(G.hint && G.hint.busy) }); }
    acts.push({ id: 'pass', text: L('Пропустить', 'Pass'), color: 'gray' });
    if (canUndo(side) && acts.length < 3) { acts.push({ id: 'undo', text: L('Отменить', 'Undo'), color: 'gray' }); }
    return acts.slice(0, 3);
  }
  function waitActions(pid, side) {
    var u = G.undo, acts = [];
    if (u && u.by !== side && !u.ok[side]) { acts.push({ id: 'undo-yes', text: L('Отменить его ход', 'Take it back'), color: 'green' }); acts.push({ id: 'undo-no', text: L('Нет, играем', 'No, play on'), color: 'gray' }); }
    else if (u && u.by === side) { acts.push({ id: 'undo-no', text: L('Не отменять', 'Never mind'), color: 'gray' }); }
    else if (canUndo(side)) { acts.push({ id: 'undo', text: L('Отменить мой ход', 'Undo my move'), color: 'gray' }); }
    return acts;
  }
  function undoPill(side) {
    var u = G.undo;
    if (!u) { return null; }
    if (u.by === side) { return { text: L('Ждём согласия', 'Asked to undo'), kind: 'miss' }; }
    return { text: sideName(u.by) + L(' просит отменить ход', ' asks to undo'), kind: 'hit' };
  }
  function lastText() {
    var l = G.last;
    if (!l || l.how === 'undo') { return ''; }
    if (l.pass) { return sideName(l.p) + (l.pass === 'timer' ? L(' не успел(а) — ход пропущен. ', ' ran out of time. ') : L(' пропускает ход. ', ' passes. ')); }
    return sideName(l.p) + ': ' + l.w.toUpperCase() + ' +' + l.pts + '. ';
  }
  function turnView(pid, side) {
    var Ex = E(), v, f = G.flash && G.flash[side], h = G.hint && G.hint.p === side && G.hint.n === Ex.moves.length ? G.hint : null;
    v = board('word', pid, { title: L('Твой ход', 'Your move'), text: lastText() + L('Поставь букву и составь слово.', 'Add a letter and make a word.'), pill: undoPill(side),
                             button: L('Готово', 'Done'), actions: turnActions(pid, side), repeat: true });
    if (f) { v.flash = { n: f.n, text: f.text }; }
    if (h && h.mv) { v.hint = { c: h.mv.c, l: h.mv.l, path: h.mv.path, w: h.mv.w.toUpperCase(), n: G.hints[side] || 1 }; v.note = L('Подсказка: ', 'Hint: ') + h.mv.w.toUpperCase(); }
    else if (h && h.none) { v.note = L('Подсказка: слов не нашлось — можно пропустить ход.', 'Hint: no word found — you may pass.'); }
    if (G.paused) { v.locked = true; v.lock_text = L('Пауза на телевизоре', 'Paused on the TV'); }
    else if (G.opts.timer && G.endsAt) { v.timer = { seconds: Math.max(1, Math.floor(G.tkSecs || G.opts.timer)) }; }
    return { view: v, kind: 'turn', sid: 't' + G.games + '-' + Ex.moves.length + '-' + (G.undos || 0) + '-' + (G.tk || 0) + '-' + pid, meta: { side: side } };
  }
  function waitView(pid, side) {
    var Ex = E(), th = AI && !AI.hint && AI.side === Ex.turn, t;
    var title = A.isAi(kindOf(Ex.turn)) ? L('Компьютер думает…', 'The computer is thinking…') : L('Ходит ', 'Now playing: ') + sideName(Ex.turn);
    t = lastText() + L('У тебя ', 'You have ') + Ex.scores[side] + L(' очк.', ' pts.');
    if (G.vote) { title = L('Голосуем: ', 'Voting: ') + G.vote.w.toUpperCase(); }
    var v = board('show', pid, { title: title, text: t, pill: undoPill(side), actions: waitActions(pid, side), repeat: true });
    if (th) { v.note = L('Скоро ход.', 'A move is coming.'); }
    return { view: v, kind: 'wait', sid: 'w' + G.games + '-' + pid, meta: { side: side } };
  }
  function voteView(pid, side) {
    var v = G.vote, mine = v.yes[side] ? 'yes' : (v.no[side] ? 'no' : '');
    return choiceView('vote', L('Засчитать слово?', 'Does it count?'), sideName(v.p) + L(' предлагает ', ' offers ') + v.w.toUpperCase() + L(' — в словаре его нет. Это существительное в именительном падеже?', ' — it isn\'t in the dictionary. Is it a singular noun?') +
      (mine ? ' ' + L('Твой голос: ', 'Your vote: ') + (mine === 'yes' ? L('да', 'yes') : L('нет', 'no')) + '.' : ''),
      [{ id: 'yes', text: L('Да, засчитать', 'Yes, it counts'), color: 'green' }, { id: 'no', text: L('Нет', 'No'), color: 'red' }], {}, true, 'v' + G.games + '-' + v.n + '-' + pid);
  }
  function endWhy(Ex) {
    if (Ex.end === 'passes') { return L('Все пропустили ход дважды', 'Everyone passed twice'); }
    if (Ex.end === 'quit') { return L('Игрок вышел из партии', 'A player left the game'); }
    return L('Поле заполнено', 'The board is full');
  }
  A.party.endWhy = function () { return G && G.E ? endWhy(G.E) : ''; };
  function winnerText(Ex) {
    if (Ex.winner === 'D') { return L('Ничья: ', 'A draw: ') + Ex.best.map(function (i) { return sideName(i); }).join(', '); }
    return L('Победа: ', 'Winner: ') + sideName(Ex.winner);
  }
  function endView(pid, side) {
    var Ex = E(), w = Ex.winner, won = w === side, draw = w === 'D' && Ex.best.indexOf(side) >= 0;
    var title = won ? L('Победа!', 'You won!') : (w === 'D' ? L('Ничья', 'A draw') : winnerText(Ex));
    var t = endWhy(Ex) + '. ' + L('Очки: ', 'Points: ') + scoreLine() + '. ' + L('У тебя ', 'You: ') + Ex.scores[side] + '.';
    if (G.phase === 'end') {
      return { view: { type: 'message', title: title, text: t, state: won ? 'good' : (draw ? 'neutral' : 'bad'), icon: won ? '★' : (w === 'D' ? '=' : String(Ex.scores[side])) }, kind: 'end', sid: 'e' + G.games + '-end-' + pid };
    }
    return { view: board('show', pid, { title: title, text: t }), kind: 'end', sid: 'e' + G.games + '-over-' + pid };
  }
  var REACT = [['wow', 'Ого!', 'Wow!'], ['go', 'Давай!', 'Come on!'], ['hmm', 'Хм…', 'Hmm…'], ['nice', 'Красиво!', 'Nice!'], ['oops', 'Ой!', 'Oops!'], ['lol', 'Ха-ха', 'Ha-ha']];
  A.REACT = REACT;
  function spectatorView(pid) {
    var Ex = E(), t;
    if (G.phase === 'end' || Ex.over) { t = winnerText(Ex) + '. '; } else { t = L('Ходит ', 'Now playing: ') + sideName(Ex.turn) + '. '; }
    t += L('Очки: ', 'Points: ') + scoreLine() + '. ';
    var opts = REACT.map(function (r) { return { id: 'r:' + r[0], text: L(r[1], r[2]), color: 'gray' }; });
    return choiceView('spect', L('Ты зритель', 'You\'re a spectator'), t + L('Реакции летят на экран.', 'Reactions fly onto the screen.'), opts, {}, true, 'sp' + G.games + '-' + pid);
  }
  function hostLobbyView(pid) {
    var me = sideOf(pid), rows = me >= 0 ? ['size', 'dict', 'timer', 'check'] : ['size', 'timer', 'check'];
    var opts = rows.map(function (k) { return { id: 'set:' + k, text: A.rowShort(k), color: 'gray' }; });
    if (me < 0) { opts.push({ id: 'play', text: L('Хочу играть', 'I want to play'), color: 'blue' }); }
    opts.push({ id: 'start', text: L('Начать игру', 'Start game'), color: 'green' });
    return choiceView('host', L('Ты ведущий', 'You are the host'), (me >= 0 ? L('Ты — игрок ', 'You are player ') + (me + 1) + '. ' : '') + L('Настрой партию и начни игру.', 'Set up the game and start it.') + ' ' + (notReady() || ''), opts, {}, true, 'hl-' + (G.games || 0) + '-' + pid);
  }
  function viewFor(pid) {
    var e = G.players[pid], me = sideOf(pid);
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
    if (G.vote && G.vote.need.indexOf(me) >= 0) { return voteView(pid, me); }
    if (Ex.turn === me && !G.vote) { return turnView(pid, me); }
    return waitView(pid, me);
  }
  function push(id, force) {
    if (!room || !G || !G.players[id] || G.players[id].gone) { return; }
    var v = viewFor(id), c = cur[id];
    v.view.header = header();
    if (G.started && G.E && sideOf(id) >= 0) { v.view.score = scoreLine(); }
    /* the countdown is counted by the hub from the first send of a view id: a view sent again under the same id keeps
       the seconds of its first send, and a view whose only change is the time is not sent again (party 1.9) */
    var timer = v.view.timer;
    delete v.view.timer;
    var key = JSON.stringify(v.view) + (timer ? '|t' : '');
    if (!force && c && c.key === key) { return; }
    v.view.id = v.sid ? 'p' + SESSION + '-' + v.sid : 'p' + SESSION + '-' + (++seq);
    if (timer) { v.view.timer = c && c.id === v.view.id && c.timer ? c.timer : timer; }
    cur[id] = { id: v.view.id, key: key, kind: v.kind, meta: v.meta || {}, timer: v.view.timer || null };
    room.send(id, v.view);
  }
  function pushAll() { var list = present(); for (var i = 0; i < list.length; i++) { push(list[i].id); } }
  function closeVote() { closeVote0(); if (room && room.vote && room.vote()) { room.nextVote(null); cur = {}; } }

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
    var side = sideOf(id);
    if (!G.started || G.phase !== 'game' || side < 0) { drop(id); if (!quiet) { changed(); } return; }
    G.players[id].gone = true;
    var Ex = E();
    if (!Ex.over) {
      B.quit(Ex, side);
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
    var v = String(ev.value), Ex = G.E, side = sideOf(pid);
    switch (c.kind) {
      case 'lobby':
        if ((!G.started || G.phase === 'lobby') && G.players[pid]) { G.players[pid].watch = v === 'watch'; }
        break;
      case 'host':
        if ((!G.started || G.phase === 'lobby') && pid === hostId()) {
          if (v === 'start') { var lb = TV.current(); if (startGame(0) && lb && lb.name === 'lobby') { TV.go('game'); } return; }
          if (v === 'play') { G.players[pid].watch = false; syncSeats(); if (sideOf(pid) < 0) { TV.toast(L('Свободного места с телефоном нет', 'No free phone seat')); } break; }
          var k = v.indexOf('set:') === 0 ? v.slice(4) : '';
          if (A.ROWS.indexOf(k) >= 0) { A.rowNext(k); }
        }
        break;
      case 'turn':
      case 'wait':
        if (side < 0 || !Ex) { return; }
        var m = /^w:(\d{1,2}):([^:]{1,2}):(\d{1,2}(?:\.\d{1,2}){0,48})$/.exec(v);
        if (m && c.kind === 'turn') { doWord(side, +m[1], m[2], m[3].split('.').map(Number), 'phone'); return; }
        if (c.kind === 'turn' && Ex.turn === side) {
          if (v === 'pass') { G.passAsk = G.passAsk || {}; G.passAsk[side] = true; break; }
          if (v === 'pass-yes') { doPass(side, 'pass'); return; }
          if (v === 'pass-no') { if (G.passAsk) { delete G.passAsk[side]; } break; }
          if (v === 'hint') { hintStart(side); return; }
          if (v === 'ask') { startVote(side); return; }
        }
        if (v === 'undo') { requestUndo(side); return; }
        if (v === 'undo-yes') { agreeUndo(side); return; }
        if (v === 'undo-no') { declineUndo(side); return; }
        return;
      case 'vote':
        if (side >= 0 && G.vote) { vote(side, v === 'yes'); }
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
    var s = G.step, t = now();
    if (s.k === 'start' && t - s.t0 >= START_MS && !G.paused) {
      var keep = G.endsAt, tot = G.total;
      setStep('turn');
      if (keep) { G.endsAt = keep; G.total = tot; }
      A.cue('knock');
      return;
    }
    if (s.k === 'over' && t - s.t0 >= OVER_MS) { finish(); return; }
    if (G.vote && !G.paused && t - G.vote.at > VOTE_MS) { resolveVote(Object.keys(G.vote.yes).length > Object.keys(G.vote.no).length); return; }
    if ((s.k === 'turn' || s.k === 'start') && G.endsAt && !G.paused && !G.vote && t >= G.endsAt) {
      var Ex = E();
      if (!doPass(Ex.turn, 'timer')) { G.endsAt = 0; changed(); }
    }
  }
  setInterval(tick, 100);
  A.party.pause = function () {
    if (!G || G.paused || !G.started || G.phase !== 'game') { return; }
    if (G.endsAt) { G.left = Math.max(0, G.endsAt - now()); }
    if (G.vote) { G.vote.pausedAt = now(); }
    G.paused = true; changed();
  };
  A.party.resume = function () {
    if (!G || !G.paused) { return; }
    G.paused = false;
    if (G.vote && G.vote.pausedAt) { G.vote.at += now() - G.vote.pausedAt; G.vote.pausedAt = 0; }
    if (G.endsAt) { G.endsAt = now() + G.left; G.tk = (G.tk || 0) + 1; G.tkSecs = Math.max(1, Math.floor(G.left / 1000)); }
    changed();
  };
  A.party.extend = function (sec) { if (!G || !G.endsAt) { return; } if (G.paused) { G.left += sec * 1000; } else { G.endsAt += sec * 1000; } G.total += sec * 1000; G.tk = (G.tk || 0) + 1; G.tkSecs = Math.max(1, Math.floor(A.party.left() / 1000)); changed(); };
  A.party.left = function () { return !G || !G.endsAt ? 0 : (G.paused ? G.left : Math.max(0, G.endsAt - now())); };
  A.party.next = function () {
    var s = G && G.step;
    if (!s) { return; }
    if (s.k === 'start') { s.t0 = now() - START_MS; tick(); }
    else if (s.k === 'over') { s.t0 = now() - OVER_MS; tick(); }
  };
  A.party.backToLobby = function () {
    closeVote(); aiStop();
    var all = entries(), i;
    for (i = 0; i < all.length; i++) { if (all[i].gone) { drop(all[i].id); } }
    G.phase = 'lobby'; G.started = false; G.E = null; G.step = null; G.endsAt = 0; G.paused = false; G.undo = null; G.vote = null; G.hint = null;
    if (role) { role.open(); }
    cur = {};
    changed();
  };
  /* a TV restart in the middle of a game: the computer picks its move up again */
  A.party.resumeAi = function () { if (G && G.started && G.phase === 'game' && G.step && G.step.k === 'turn') { if (G.hint && G.hint.busy) { G.hint = null; } aiStart(); } };

  /* ================================================================ screens */
  function joinPanel(parent, self) {
    var join = el('div', 'bd-panel bd-join', null, parent);
    self.joinHead = el('div', 'tv-eyebrow', L('Заходите с телефонов', 'Join from your phones'), join);
    self.qr = el('div', 'bd-qr', null, join);
    self.code = el('div', 'bd-code', '····', join);
    self.url = el('div', 'bd-url', '', join);
    self.nohub = el('div', 'bd-nohub', null, join);
    el('div', 'bd-nohub-title', L('Хаб не отвечает', 'The hub isn\'t responding'), self.nohub);
    el('p', 'bd-nohub-text', L('Телефонам нужен сервер игр. Играйте с пульта по очереди или против компьютера — он в хабе не нуждается.', 'Phones need the game server. Take turns on the remote or play against the computer — that needs no hub.'), self.nohub);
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
      root.classList.add('bd-lobby-screen');
      var ui = TV.layout(root, { title: A.title(), sub: L('Кто играет', 'Who plays'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('выйти', 'exit')]] });
      this.chip = el('div', 'tv-chip bd-hubchip', '', ui.right);
      var wrap = el('div', 'bd-lobby', null, ui.body);
      joinPanel(wrap, this);
      var right = el('div', 'bd-lobby-right', null, wrap);
      this.seatBox = el('div', 'bd-seats', null, right);
      this.seats = [];
      for (var k = 0; k < 4; k++) {
        (function (i) {
          var card = el('div', 'tv-tile bd-seat', null, self.seatBox);
          card.style.setProperty('--pc', A.COLORS[i]);
          card.setAttribute('data-focus', ''); card.setAttribute('data-id', 'seat-' + i);
          el('div', 'bd-seat-n', String(i + 1), card);
          var tx = el('div', 'bd-seat-text', null, card);
          self.seats.push({ card: card, kind: el('div', 'bd-seat-kind', '', tx), who: el('div', 'bd-seat-who', '', tx), note: el('div', 'bd-seat-note', L('OK — сменить', 'OK — change'), tx) });
          card.addEventListener('click', function () { A.party.cycleSeat(i); });
        })(k);
      }
      this.comp = el('p', 'bd-comp', '', right);
      var row = el('div', 'tv-row bd-lobby-btns', null, right);
      this.bStart = TV.button(L('Начать', 'Start'), function () { self.start(); }, 'tv-btn--primary', { id: 'start', autofocus: true });
      row.appendChild(this.bStart);
      this.bNp = TV.button('', function () { A.rowNext('np'); if (!room && A.hub.ok === false) { self.noHubSeats(); } changed(); }, '', { id: 'np' });
      row.appendChild(this.bNp);
      row.appendChild(TV.button(L('Поменять', 'Swap'), function () { A.party.swap(); }, '', { id: 'swap' }));
      row.appendChild(TV.button(L('Правила', 'Rules'), function () { TV.go('options'); }, '', { id: 'opts' }));
      this.bHost = TV.button(L('Ведущий', 'Host'), function () { if (role) { role.dialog({ noneLabel: L('Без ведущего', 'No host') }); } }, '', { id: 'host' });
      row.appendChild(this.bHost);
      this.bHub = TV.button(L('Проверить хаб', 'Check the hub'), function () { self.retryHub(); }, '', { id: 'hub' });
      row.appendChild(this.bHub);
      this.grid = el('div', 'bd-lobby-grid', null, right);
      ensureG();
      A.prepare(A.cfg.dict);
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
      var hasRemote = false, i;
      for (i = 0; i < A.cfg.np; i++) { if (A.cfg.seats[i] === 'remote') { hasRemote = true; } }
      for (i = 0; i < A.cfg.np; i++) { if (A.cfg.seats[i] === 'phone') { A.cfg.seats[i] = hasRemote ? 'medium' : 'remote'; hasRemote = true; } }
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
      this.chip.className = 'tv-chip bd-hubchip' + (room && hubStatus === 'connected' ? ' is-ok' : ' is-down');
      this.chip.textContent = !room ? L('Без хаба · пульт и компьютер', 'No hub · remote and computer') : (hubStatus === 'connected' ? L('Хаб на связи', 'Hub online') : (hubStatus === 'reconnecting' ? L('Переподключаемся…', 'Reconnecting…') : L('Хаб не отвечает', 'The hub isn\'t responding')));
      paintJoin(this);
      var h = hostId(), n = A.cfg.np;
      this.seatBox.className = 'bd-seats n' + n;
      this.seats.forEach(function (S1, i) {
        var s = G.seats[i];
        S1.card.hidden = i >= n;
        if (i >= n) { return; }
        S1.kind.textContent = A.kindName(s.kind);
        S1.who.textContent = s.kind === 'phone' ? (s.pid ? (s.pid === h ? '★ ' : '') + nm(s.pid) + (online(s.pid) ? '' : L(' · нет связи', ' · offline')) : L('ждём телефон…', 'waiting for a phone…')) :
          (s.kind === 'remote' ? L('с пульта телевизора', 'on the TV remote') : L('ходит сам', 'plays by itself'));
        S1.card.classList.toggle('is-waiting', s.kind === 'phone' && !s.pid);
      });
      var npT = L('Игроков: ', 'Players: ') + n;
      if (this.bNp.textContent !== npT) { this.bNp.textContent = npT; }
      var f = TV.focused(), fid = f && f.getAttribute('data-id');
      TV.clear(this.grid);
      present().forEach(function (e) {
        var side = sideOf(e.id);
        var c = el('div', 'bd-pchip' + (online(e.id) ? '' : ' is-offline') + (side >= 0 ? '' : ' is-watch') + (e.id === h ? ' is-host' : ''), null, self.grid);
        if (side >= 0) { c.style.setProperty('--pc', A.COLORS[side]); }
        c.setAttribute('data-focus', '');
        c.setAttribute('data-id', 'p-' + e.id);
        el('span', 'bd-pchip-n', e.id === h ? '★' : (side >= 0 ? String(side + 1) : '◎'), c);
        el('span', 'bd-pchip-name', e.name, c);
        if (side < 0 || e.id === h) { el('span', 'bd-pchip-tag', side < 0 ? L('зритель', 'watching') : L('ведущий', 'host'), c); }
        c.addEventListener('click', function () {
          TV.dialog({ title: e.name, text: L('Что сделать с игроком?', 'What should happen to this player?'),
                      buttons: [{ label: L('Ничего', 'Nothing'), primary: true },
                                { label: e.watch ? L('Пусть играет', 'Let them play') : L('Сделать зрителем', 'Make a spectator'), onPick: function () { e.watch = !e.watch; changed(); if (!e.watch && sideOf(e.id) < 0) { TV.toast(L('Свободного места с телефоном нет', 'No free phone seat')); } } },
                                { label: L('Исключить', 'Remove'), onPick: function () { kick(e.id); } }] });
        });
      });
      if (!room) { el('p', 'tv-lead bd-lobby-lead', L('OK на игроке меняет его: пульт или компьютер (лёгкий, средний, сложный). Несколько игроков на пульте ходят по очереди.', 'OK on a player changes it: the remote or the computer (easy, medium, hard). Several players on the remote take turns.'), this.grid); }
      else if (!present().length) { el('p', 'tv-lead bd-lobby-lead', L('Наведите камеру телефона на QR-код или откройте адрес и введите код. Или выберите «Пульт» и «Компьютер» — и начинайте.', 'Point a phone camera at the QR code, or open the address and enter the code. Or choose “Remote” and “Computer” and start.'), this.grid); }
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

  /* ------------------------------------------------------------------ the board
     Built once per game and quality level, then brought up to date in place: a cell's class changes only when its
     letter, the cursor, the path or the hint changed. Geometry: the board 720 × 720 inside a wooden frame, cells of
     720 / n. Everything that moves is a transform or opacity; the traced word is one SVG polyline. */
  var BOARD = 700;
  function cellGeo(n, c) { var s = BOARD / n; return { x: (c % n) * s, y: Math.floor(c / n) * s, s: s }; }
  function boardEl(parent, n, cls) {
    var b = el('div', 'bd-board n' + n + (cls ? ' ' + cls : ''), null, parent);
    el('div', 'bd-felt', null, b);
    var cells = [], i, s = BOARD / n;
    for (i = 0; i < n * n; i++) {
      var g = cellGeo(n, i), c = el('div', 'bd-cell', null, b);
      c.style.left = g.x + 'px'; c.style.top = g.y + 'px'; c.style.width = s + 'px'; c.style.height = s + 'px';
      c.setAttribute('data-i', String(i));
      c.slot = el('i', 'bd-slot', null, c);
      c.tile = null; c.st = '';
      cells.push(c);
    }
    var NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'bd-trace');
    svg.setAttribute('width', String(BOARD)); svg.setAttribute('height', String(BOARD));
    svg.setAttribute('viewBox', '0 0 ' + BOARD + ' ' + BOARD);
    var line = document.createElementNS(NS, 'polyline');
    line.setAttribute('fill', 'none'); line.setAttribute('stroke-linecap', 'round'); line.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(line);
    b.appendChild(svg);
    b.svg = svg; b.line = line;
    b.cursor = el('div', 'bd-cursor', null, b);
    b.flash = el('div', 'bd-wordflash', null, b);
    b.cells = cells; b.n = n; b.st = null; b.curAt = -1;
    return b;
  }
  function tileIn(cell, letter) {
    if (!cell.tile) { cell.tile = el('span', 'bd-tile', null, cell); cell.tile.b = el('b', '', '', cell.tile); cell.tile.dot = el('i', 'bd-dot', null, cell.tile); }
    var up = String(letter).toUpperCase();
    if (cell.tile.b.textContent !== up) { cell.tile.b.textContent = up; }
    return cell.tile;
  }
  function pathPoints(n, path) {
    var s = BOARD / n, pts = [];
    for (var i = 0; i < path.length; i++) { var g = cellGeo(n, path[i]); pts.push((g.x + s / 2).toFixed(1) + ',' + (g.y + s / 2).toFixed(1)); }
    return pts.join(' ');
  }
  function pathLen(n, path) { return Math.max(0, path.length - 1) * (BOARD / n); }
  /* bring a board up to date. o: {cursor, ok (show the free cells), ghost {c, l}, path [cells], color, anim (the path
     animation key: a new key draws it in), hint {c, l, path}, owner (cell -> player), live} */
  function syncBoard(b, Ex, o) {
    var n = b.n, i, path = o.path || [], pset = {}, hset = {}, okc = {}, owner = o.owner || {};
    for (i = 0; i < path.length; i++) { pset[path[i]] = i + 1; }
    if (o.hint) { for (i = 0; i < o.hint.path.length; i++) { hset[o.hint.path[i]] = 1; } }
    if (o.ok) { B.placeable(Ex).forEach(function (c) { okc[c] = 1; }); }
    var mid = Math.floor(n / 2), lastC = o.lastC === undefined ? -1 : o.lastC;
    for (i = 0; i < n * n; i++) {
      var cell = b.cells[i], ch = Ex.cells.charAt(i), ghost = o.ghost && o.ghost.c === i ? o.ghost.l : '', hg = o.hint && o.hint.c === i && ch === '.' ? o.hint.l : '';
      var letter = ch !== '.' ? ch : (ghost || hg);
      var want = 'bd-cell' + (ch === '.' ? ' is-empty' : '') + (okc[i] && !ghost ? ' is-ok' : '') + (pset[i] ? ' is-path' : '') + (hset[i] ? ' is-hint' : '') +
        (ghost ? ' is-ghost' : '') + (hg && !ghost ? ' is-hintl' : '') + (i === lastC ? ' is-last' : '') + (o.cursor === i ? ' is-cur' : '');
      if (cell.className !== want) { cell.className = want; }
      if (letter) {
        var t = tileIn(cell, letter), tc = 'bd-tile' + (Math.floor(i / n) === mid && Ex.cells.charAt(i) !== '.' && owner[i] === undefined ? ' is-start' : '') + (ch !== '.' && b.st && b.st.cells.charAt(i) === '.' && o.live ? ' is-drop' : '');
        if (t.className !== tc && !(t.className.indexOf('is-drop') >= 0 && tc.indexOf('is-drop') < 0 && t.dropAt && now() - t.dropAt < 900)) { t.className = tc; if (tc.indexOf('is-drop') >= 0) { t.dropAt = now(); } }
        var pc = owner[i] !== undefined ? A.COLORS[owner[i]] : '';
        if (t.pc !== pc) { t.pc = pc; t.dot.style.background = pc || 'transparent'; t.dot.style.display = pc ? '' : 'none'; }
        t.hidden = false;
      } else if (cell.tile) { cell.tile.hidden = true; }
    }
    /* the traced word: a line in the player's colour; a new animation key draws it in (one-shot) */
    var pk = path.join(',') + '|' + (o.color || '') + '|' + (o.anim || '');
    if (b.pathKey !== pk) {
      b.pathKey = pk;
      if (o.color) { b.style.setProperty('--pc', o.color); }
      if (path.length >= 1) {
        b.line.setAttribute('points', pathPoints(n, path.length === 1 ? [path[0], path[0]] : path));
        b.line.setAttribute('stroke', o.color || '#ffd34d');
        b.line.setAttribute('stroke-width', String(Math.round(BOARD / n * 0.13)));
        var len = pathLen(n, path) + 1;
        if (o.anim && Gfx.level() !== 'min' && b.animKey !== o.anim) {
          b.animKey = o.anim;
          b.line.style.transition = 'none';
          b.line.style.strokeDasharray = len + ' ' + len;
          b.line.style.strokeDashoffset = String(len);
          b.line.getBoundingClientRect();
          b.line.style.transition = 'stroke-dashoffset ' + Math.min(1.1, 0.16 * path.length + 0.2).toFixed(2) + 's linear';
          b.line.style.strokeDashoffset = '0';
        } else { b.line.style.transition = 'none'; b.line.style.strokeDasharray = ''; b.line.style.strokeDashoffset = '0'; }
        b.svg.setAttribute('class', 'bd-trace is-on');
      } else { b.svg.setAttribute('class', 'bd-trace'); }
    }
    if (o.cursor >= 0) {
      var gc = cellGeo(n, o.cursor);
      if (b.curAt !== o.cursor) { b.cursor.style.width = gc.s + 'px'; b.cursor.style.height = gc.s + 'px'; b.cursor.style.transform = 'translate3d(' + gc.x + 'px,' + gc.y + 'px,0)'; b.curAt = o.cursor; }
      if (b.cursor.className !== 'bd-cursor is-on') { b.cursor.className = 'bd-cursor is-on'; }
    } else if (b.cursor.className !== 'bd-cursor') { b.cursor.className = 'bd-cursor'; b.curAt = -1; }
    b.st = { cells: Ex.cells };
  }
  function owners(Ex) { var o = {}; Ex.moves.forEach(function (m) { if (!m.pass) { o[m.c] = m.p; } }); return o; }
  A.boardEl = boardEl; A.syncBoard = syncBoard;

  /* ------------------------------------------------------------------- the game */
  var GAME = {
    render: function (root) {
      var self = this;
      root.classList.add('bd-game-screen');
      var ui = TV.layout(root, { title: A.title(), sub: '', hints: [['◀ ▶ ▲ ▼', L('клетка / кнопка', 'square / button')], ['OK', L('выбрать / нажать', 'pick / press')], [L('Назад', 'Back'), L('пауза и меню', 'pause and menu')]] });
      this.ui = ui;
      this.chip = el('div', 'tv-chip bd-codechip', '', ui.right);
      var ar = this.arena = el('div', 'bd-arena', null, ui.body);
      this.colL = el('div', 'bd-col bd-col--left', null, ar);
      this.center = el('div', 'bd-center', null, ar);
      this.colR = el('div', 'bd-col bd-col--right', null, ar);
      this.plates = [];
      this.status = el('div', 'bd-panel bd-status', null);
      this.stTitle = el('div', 'bd-status-title', '', this.status);
      this.stText = el('div', 'bd-status-text', '', this.status);
      this.stWord = el('div', 'bd-status-word', '', this.status);
      this.tBox = el('div', 'bd-timer', null, this.status);
      this.tNum = el('div', 'bd-timer-num', '', this.tBox);
      var tr = el('div', 'tv-progress tv-progress--thick', null, this.tBox);
      this.tBar = el('div', 'tv-progress-bar', null, tr);
      this.ctrl = el('div', 'bd-ctrl', null);
      this.banner = el('div', 'bd-banner', null, root);
      this.annEl = el('div', 'bd-ann', null, root);
      this.reactEl = el('div', 'bd-reacts', null, root);
      this.pauseEl = el('div', 'bd-paused', null, root);
      el('div', 'bd-paused-title', L('Пауза', 'Pause'), this.pauseEl);
      this.R = null; this.cursor = -1; this.onBoard = true;
      this.bkey = null; this.ctrlKey = null; this.platesKey = null;
      this.paint();
    },
    onShow: function () {
      var self = this;
      if (this.resumeOnShow) { this.resumeOnShow = false; A.party.resume(); }
      this.ctrlKey = null; this.paint(); A.party.resumeAi();
      TV.every(100, function () { self.tickPaint(); });
    },
    remoteTurn: function () { return canAct() && kindOf(E().turn) === 'remote'; },
    controls: function (list) {
      var key = list.map(function (b) { return b[0] + '|' + b[1]; }).join('|');
      if (key === this.ctrlKey) { return; }
      this.ctrlKey = key;
      var f = TV.focused(), fid = f && f.getAttribute('data-id'), onCtrl = f && this.ctrl.contains(f);
      TV.clear(this.ctrl);
      this.ctrl.className = 'bd-ctrl' + (list.length > 4 ? ' is-dense' : '');
      for (var i = 0; i < list.length; i++) { this.ctrl.appendChild(TV.button(list[i][1], list[i][2], (list[i][3] ? 'tv-btn--primary ' : '') + 'tv-btn--small tv-btn--wide', { id: list[i][0] })); }
      if (TV.dialogOpen() || !onCtrl) { return; }
      if (!(fid && TV.focus('[data-id="' + fid + '"]', true)) && this.ctrl.firstChild) { TV.focus(this.ctrl.firstChild, true); }
    },
    fixFocus: function () {
      if (TV.dialogOpen() || !this.bwrap || TV.current().name !== 'game') { return; }
      var f = TV.focused(), rt = this.remoteTurn();
      if (rt) { this.bwrap.setAttribute('data-focus', ''); } else if (this.bwrap.hasAttribute('data-focus')) { if (f === this.bwrap && this.ctrl.firstChild) { TV.focus(this.ctrl.firstChild, true); f = TV.focused(); } this.bwrap.removeAttribute('data-focus'); this.bwrap.classList.remove('is-focus'); }
      if (rt && this.onBoard && f !== this.bwrap) { TV.focus(this.bwrap, true); return; }
      if ((!f || !document.body.contains(f) || !f.hasAttribute('data-focus')) && this.ctrl.firstChild) { TV.focus(this.ctrl.firstChild, true); }
    },
    /* the plates: built again only when the players or the layout change */
    buildPlates: function (Ex) {
      var key = G.games + ':' + Ex.np;
      if (this.platesKey === key) { return; }
      this.platesKey = key;
      TV.clear(this.colL); TV.clear(this.colR);
      this.plates = [];
      this.arena.className = 'bd-arena np' + Ex.np;
      for (var i = 0; i < Ex.np; i++) {
        var col = i % 2 === 0 ? this.colL : this.colR, p = el('div', 'bd-plate', null, col);
        p.style.setProperty('--pc', A.COLORS[i]);
        var head = el('div', 'bd-plate-head', null, p);
        el('div', 'bd-plate-n', String(i + 1), head);
        var tx = el('div', 'bd-plate-text', null, head);
        var P = { el: p, name: el('div', 'bd-plate-name', '', tx), sub: el('div', 'bd-plate-sub', '', tx), pts: el('div', 'bd-plate-pts', '0', head), words: el('div', 'bd-words', null, p), wkey: '' };
        this.plates.push(P);
      }
      this.colL.appendChild(this.status);
      this.colR.appendChild(this.ctrl);
    },
    paint: function () {
      if (!G || !G.started || !G.E) { return; }
      if (G.phase === 'end') { var c0 = TV.current(); if (c0 && c0.name === 'game') { TV.replace('final'); } return; }
      if (G.phase !== 'game') { return; }
      var self = this, s = G.step || {}, Ex = E(), n = Ex.n;
      A.look({ play: true });
      Gfx.scene(AI && !AI.hint ? 'think' : 'game');
      this.chip.textContent = room ? L('Код ', 'Code ') + (G.code || '') + (hostId() ? L(' · ведущий ', ' · host ') + nm(hostId()) : '') : L('Без хаба', 'No hub');
      this.chip.classList.toggle('is-down', !!room && hubStatus !== 'connected');
      this.pauseEl.classList.toggle('is-on', !!G.paused);
      var sub = this.ui.header.querySelector('.tv-title-sub');
      if (sub) { sub.textContent = n + ' × ' + n + ' · ' + A.dictName(Ex.lang) + L(' · партия ', ' · game ') + G.games; }
      this.buildPlates(Ex);
      var key = G.games + ':' + n + ':' + Gfx.level();
      if (this.bkey !== key || !this.bwrap || !this.bwrap.parentNode) {
        TV.clear(this.center);
        this.bkey = key;
        this.bwrap = el('div', 'bd-bwrap', null, this.center);
        this.bwrap.setAttribute('data-id', 'board'); this.bwrap.setAttribute('data-silent', '');
        this.bwrap.setAttribute('data-nav-up', 'none');
        el('div', 'bd-frame', null, this.bwrap);
        this.board = boardEl(this.bwrap, n, '');
        this.board.addEventListener('click', function (e) { self.pick(e); });
        this.built = true;
        this.flashKey = null;
      }
      /* the remote's turn: its own state (the cell, the letter, the path) for this turn only */
      var rt = this.remoteTurn(), R = this.R;
      if (rt && (!R || R.key !== s.n + ':' + Ex.moves.length)) {
        R = this.R = { key: s.n + ':' + Ex.moves.length, stage: 'cell', c: -1, l: '', path: [] };
        this.onBoard = true;
        if (this.cursor < 0 || this.cursor >= n * n) { var pl = B.placeable(Ex); this.cursor = pl.length ? pl[Math.floor(pl.length / 2)] : 0; }
      }
      if (!rt) { R = this.R = null; if (!canAct() || !E() || kindOf(E().turn) !== 'remote') { this.cursor = -1; } }
      if (R && R.c >= 0 && !B.empty(Ex, R.c)) { R.stage = 'cell'; R.c = -1; R.l = ''; R.path = []; }
      /* what the board shows: the remote's word being traced; else the last word (drawn in when it is new), the hint */
      var last = G.last, opts = { cursor: rt && this.onBoard ? this.cursor : -1, ok: rt && R && R.stage === 'cell', owner: owners(Ex), live: !this.built };
      var h = G.hint && G.hint.n === Ex.moves.length && G.hint.mv && G.hint.p === Ex.turn && kindOf(Ex.turn) === 'remote' ? G.hint.mv : null;
      if (R && (R.c >= 0 || R.path.length)) {
        opts.ghost = R.c >= 0 && R.l ? { c: R.c, l: R.l } : null;
        opts.path = R.path; opts.color = A.COLORS[Ex.turn];
        if (R.c >= 0 && !R.l) { opts.cursor = R.c; }
      } else if (last && !last.pass && last.path && (this.replayAt || 0) + 2600 > now()) {
        opts.path = last.path; opts.color = A.COLORS[last.p]; opts.anim = 'r' + this.replayN;
      } else if (last && !last.pass && last.path && last.at && now() - last.at < 3200) {
        opts.path = last.path; opts.color = A.COLORS[last.p]; opts.anim = 'm' + last.n + ':' + G.games;
      }
      if (h && !(R && R.path.length)) { opts.hint = h; }
      var lm = B.lastMove(Ex);
      opts.lastC = lm ? lm.c : -1;
      syncBoard(this.board, Ex, opts);
      this.built = false;
      this.paintFlash(Ex);
      this.board.classList.toggle('is-think', !!(AI && !AI.hint));
      /* plates */
      var wb = B.wordsBy(Ex), lines = Ex.np > 2 ? 3 : 7;
      this.plates.forEach(function (P, i) {
        var k = kindOf(i), turn = !Ex.over && Ex.turn === i && s.k !== 'over';
        var cls = 'bd-plate' + (turn ? ' is-turn' : '') + (AI && !AI.hint && AI.side === i ? ' is-think' : '') + (k === 'phone' && seat(i).pid && !online(seat(i).pid) ? ' is-offline' : '');
        if (P.el.className !== cls) { P.el.className = cls; }
        P.name.textContent = (k === 'phone' && seat(i).pid === hostId() ? '★ ' : '') + sideName(i, true);
        P.sub.textContent = (k === 'phone' ? L('телефон', 'phone') : (k === 'remote' ? L('пульт', 'remote') : B.levelName(k))) + (AI && !AI.hint && AI.side === i ? L(' · думает…', ' · thinking…') : '') + ' · ' + L('побед ', 'wins ') + (G.score[ident(i)] || 0);
        if (P.pts.textContent !== String(Ex.scores[i])) { P.pts.textContent = String(Ex.scores[i]); }
        var list = wb[i], wkey = list.map(function (x) { return x.w; }).join(',') + '|' + lines;
        if (P.wkey !== wkey) {
          P.wkey = wkey;
          TV.clear(P.words);
          var from = Math.max(0, list.length - lines);
          for (var j = list.length - 1; j >= from; j--) {
            var row = el('div', 'bd-wrow' + (j === list.length - 1 && last && last.p === i && !last.pass ? ' is-last' : '') + (list[j].x ? ' is-custom' : ''), null, P.words);
            el('span', 'bd-wrow-w', list[j].w.toUpperCase(), row);
            el('span', 'bd-wrow-p', '+' + list[j].pts, row);
          }
          if (list.length > lines) { el('div', 'bd-wmore', L('и ещё ', 'and ') + (list.length - lines) + L('', ' more'), P.words); }
          if (!list.length) { el('div', 'bd-wempty', L('пока без слов', 'no words yet'), P.words); }
        }
      });
      /* status */
      var st = '', title;
      if (G.vote) { title = L('Засчитать ', 'Does ') + G.vote.w.toUpperCase() + L('?', ' count?'); st = this.voteText(); }
      else if (Ex.over) { title = winnerText(Ex); st = endWhy(Ex) + '.'; }
      else {
        title = L('Ходит ', 'To move: ') + sideName(Ex.turn, true);
        if (G.undo) { st = sideName(G.undo.by) + L(' просит отменить ход.', ' asks to undo a move.'); }
        else if (rt && R) { st = R.stage === 'cell' ? L('Выбери пустую клетку рядом с буквами и нажми OK.', 'Pick an empty square next to the letters and press OK.') : L('Отметь буквы слова по порядку (OK) — через новую букву. Потом «Готово».', 'Mark the letters of the word in order (OK), through the new letter. Then “Done”.'); }
        else if (AI && !AI.hint) { st = L('Компьютер ищет слово…', 'The computer is looking for a word…'); }
        else if (kindOf(Ex.turn) === 'phone') { st = L('Ход — на телефоне.', 'The move is made on the phone.'); }
        var f = G.flash && G.flash[Ex.turn];
        if (f && kindOf(Ex.turn) === 'remote') { st = f.text + '. ' + st; }
        if (h) { st = L('Подсказка: ', 'Hint: ') + h.w.toUpperCase() + '. ' + st; }
        else if (G.hint && G.hint.busy && G.hint.p === Ex.turn) { st = L('Ищем подсказку… ', 'Finding a hint… ') + st; }
        else if (G.hint && G.hint.none && G.hint.p === Ex.turn && kindOf(Ex.turn) === 'remote') { st = L('Слов не нашлось — можно пропустить ход. ', 'No word found — you may pass. ') + st; }
      }
      this.stTitle.textContent = title;
      this.stText.textContent = st;
      this.stWord.textContent = R && R.path.length ? B.wordOf(Ex, R.c, R.l, R.path).toUpperCase() + ' · ' + R.path.length : (R && R.l ? L('Новая буква: ', 'New letter: ') + R.l.toUpperCase() : '');
      this.stWord.hidden = !this.stWord.textContent;
      this.stWord.style.setProperty('--pc', A.COLORS[Ex.turn]);
      this.tBox.hidden = !((G.endsAt || (G.paused && G.left)) && !Ex.over);
      /* the banner at the start */
      var showBan = s.k === 'start';
      this.banner.classList.toggle('is-on', showBan);
      if (showBan && this.banner.n !== s.n) {
        this.banner.n = s.n;
        TV.clear(this.banner);
        var bw = el('div', 'bd-banner-word', null, this.banner);
        for (var q = 0; q < Ex.start.length; q++) { A.tile(Ex.start.charAt(q), 'is-start', bw); }
        el('div', 'bd-banner-title', L('Первым ходит ', 'First to move: ') + sideName(Ex.first), this.banner);
        el('div', 'bd-banner-sub', L('Одна новая буква — и слово через неё', 'One new letter, and a word through it'), this.banner);
      }
      /* buttons */
      var l = [], us = A.party.undoState();
      if (G.vote && G.vote.tv) { l.push(['vyes', L('Засчитать', 'It counts'), function () { A.party.voteTv(true); }, true]); l.push(['vno', L('Не засчитывать', 'It doesn\'t'), function () { A.party.voteTv(false); }]); }
      if (us && us.agree) { l.push(['agree', L('Согласиться на отмену', 'Agree to undo'), function () { A.party.agreeUndoTv(); }, true]); l.push(['refuse', L('Не отменять', 'No undo'), function () { A.party.declineUndo(); }]); }
      if (rt && R) {
        var ready = R.l && R.path.length >= B.MINLEN && R.path.indexOf(R.c) >= 0;
        if (R.stage === 'trace') { l.push(['done', L('Готово', 'Done'), function () { self.submit(); }, ready]); l.push(['reset', R.path.length ? L('Сброс', 'Reset') : L('Убрать букву', 'Remove the letter'), function () { self.reset(); }]); l.push(['letter', L('Другая буква', 'Another letter'), function () { self.letterPicker(R.c); }]); }
        var rj = G.rej && G.rej.p === Ex.turn && G.opts.check === 'vote' ? G.rej : null;
        if (rj) { l.push(['ask', L('Спросить: ', 'Ask: ') + rj.w.toUpperCase() + '?', function () { A.party.askVote(); }, !ready]); }
        if (G.opts.hints && !(G.hint && G.hint.n === Ex.moves.length)) { l.push(['hint', L('Подсказка', 'Hint'), function () { A.party.hint(); }]); }
        l.push(['pass', L('Пропустить ход', 'Pass'), function () { self.confirmPass(); }]);
      }
      if (us && us.ask >= 0 && !(G.undo && G.undo.by === us.ask)) { l.push(['undo', L('Отменить ход', 'Undo move'), function () { A.party.askUndo(us.ask); }]); }
      if (s.k === 'start') { l.push(['next', L('Дальше', 'Next'), function () { A.party.next(); }, !l.length]); }
      if (last && !last.pass && last.path && !Ex.over && !(R && (R.c >= 0 || R.path.length))) { l.push(['replay', L('Повтор хода', 'Replay'), function () { self.replay(); }]); }
      if (G.endsAt && !Ex.over) { l.push(['more', L('+30 с', '+30 s'), function () { A.party.extend(30); }]); }
      l.push(['menu', L('Меню', 'Menu'), function () { self.menu(); }]);
      this.controls(l);
      this.paintAnn();
      this.fixFocus();
      this.tickPaint();
    },
    voteText: function () {
      var v = G.vote, names = v.need.map(function (i) { return sideName(i) + (v.yes[i] ? ' ✓' : (v.no[i] ? ' ✗' : ' …')); });
      return sideName(v.p) + L(' предлагает слово, которого нет в словаре. ', ' offers a word that isn\'t in the dictionary. ') + (names.length ? L('Решают: ', 'Deciding: ') + names.join(', ') + '.' : '') + (v.tv ? ' ' + L('Кнопки на экране решают сразу.', 'The buttons on the screen decide at once.') : '');
    },
    /* the word of the last move over the board (one-shot, only when it is new) */
    paintFlash: function (Ex) {
      var l = G.last, key = l && !l.pass && l.w && l.at && now() - l.at < 2600 ? l.n + ':' + G.games + ':' + l.w : (l && l.pass && l.at && now() - l.at < 2200 ? 'p' + l.n : '');
      if ((this.replayAt || 0) + 2600 > now() && l && l.w) { key = 'r' + this.replayN + ':' + l.w; }
      if (key === this.flashKey) { return; }
      this.flashKey = key;
      var f = this.board.flash;
      if (!key) { f.className = 'bd-wordflash'; return; }
      TV.clear(f);
      f.style.setProperty('--pc', A.COLORS[l.p]);
      if (l.pass) { el('b', '', l.pass === 'timer' ? L('Время вышло', 'Time\'s up') : L('Пропуск хода', 'Pass'), f); el('span', '', sideName(l.p, true), f); }
      else { el('b', '', l.w.toUpperCase(), f); el('span', '', '+' + l.pts + ' · ' + sideName(l.p, true) + (l.x ? L(' · принято', ' · accepted') : ''), f); }
      f.className = 'bd-wordflash is-on' + (Gfx.level() === 'min' ? '' : ' is-anim');
    },
    replay: function () {
      this.replayN = (this.replayN || 0) + 1;
      this.replayAt = now();
      var self = this;
      this.paint();
      TV.after(2700, function () { if (TV.current().name === 'game') { self.paint(); } });
    },
    /* ---- the remote: a cell, the letter, the path */
    letterPicker: function (c) {
      var self = this, Ex = E(), d = B.dict(Ex.lang, true), alpha = d.alpha, grid = el('div', 'bd-kb' + (alpha.length > 26 ? ' is-ru' : ''));
      var dlg = null;
      for (var i = 0; i < alpha.length; i++) {
        (function (ch) {
          var k = el('div', 'tv-key bd-key', ch.toUpperCase(), grid);
          k.setAttribute('data-focus', ''); k.setAttribute('data-id', 'key-' + ch);
          k.addEventListener('click', function () {
            if (dlg) { dlg.close(); }
            var R = self.R;
            if (!R || !self.remoteTurn()) { return; }
            R.c = c; R.l = ch; R.stage = 'trace';
            if (R.path.length && R.path.indexOf(c) < 0) { R.path = []; }
            self.cursor = c; self.onBoard = true;
            A.cue('tile');
            self.paint();
            TV.focus(self.bwrap, true);
          });
        })(alpha.charAt(i));
      }
      if (this.R && this.R.l) { var cur0 = grid.querySelector('[data-id="key-' + this.R.l + '"]'); if (cur0) { cur0.setAttribute('data-autofocus', ''); } } else if (grid.firstChild) { grid.firstChild.setAttribute('data-autofocus', ''); }
      dlg = TV.dialog({ title: L('Какая буква? · клетка ', 'Which letter? · square ') + B.cellName(Ex, c).toUpperCase(), content: grid, wide: true,
                        buttons: [{ label: L('Отмена', 'Cancel') }] });
    },
    okAt: function (i) {
      var Ex = E(), R = this.R;
      if (!this.remoteTurn() || !R) { return; }
      var ch = Ex.cells.charAt(i);
      if (R.stage === 'cell') {
        if (ch === '.' && B.canPlace(Ex, i)) { this.letterPicker(i); return; }
        TV.sfx('bad');
        TV.toast(ch === '.' ? B.whyText('far') : L('Сначала — новая буква в пустую клетку', 'First a new letter into an empty square'));
        return;
      }
      /* trace: add the cell, or take the last one back */
      var p = R.path, lastC = p.length ? p[p.length - 1] : -1;
      if (i === lastC) { p.pop(); TV.sfx('move'); this.paint(); return; }
      if (ch === '.' && i !== R.c) {
        if (!p.length && B.canPlace(Ex, i)) { R.c = i; TV.sfx('move'); this.paint(); return; }
        TV.sfx('bad'); TV.toast(B.whyText('empty')); return;
      }
      if (p.indexOf(i) >= 0) { TV.sfx('bad'); TV.toast(B.whyText('twice')); return; }
      if (p.length && !B.adjacent(Ex.n, lastC, i)) { TV.sfx('bad'); TV.toast(L('Следующая буква — в соседней клетке (не по диагонали)', 'The next letter must be in a neighbouring square (not diagonal)')); return; }
      p.push(i);
      A.cue('tile');
      this.paint();
    },
    reset: function () {
      var R = this.R;
      if (!R) { return; }
      if (R.path.length) { R.path = []; } else { R.c = -1; R.l = ''; R.stage = 'cell'; }
      TV.sfx('move');
      this.paint();
      if (this.onBoard) { TV.focus(this.bwrap, true); }
    },
    submit: function () {
      var R = this.R, Ex = E();
      if (!R || !this.remoteTurn()) { return; }
      if (!R.l) { TV.sfx('bad'); TV.toast(L('Сначала — новая буква', 'First a new letter')); return; }
      if (R.path.length && R.path.indexOf(R.c) < 0) { TV.sfx('bad'); TV.toast(B.whyText('nonew')); return; }
      if (R.path.length < B.MINLEN) { TV.sfx('bad'); TV.toast(B.whyText('short')); return; }
      var r = A.party.remoteWord(R.c, R.l, R.path.slice());
      if (!r.ok) {
        TV.toast(B.whyText(r.why, r.word), 3200);
        if (r.why === 'unknown' && G.opts.check === 'vote') {
          var self = this;
          TV.dialog({ title: r.word.toUpperCase() + L(' — нет в словаре', ' isn\'t in the dictionary'), text: L('Спросить остальных, засчитать ли это слово?', 'Ask the others whether this word counts?'),
                      buttons: [{ label: L('Спросить', 'Ask'), primary: true, onPick: function () { A.party.askVote(); } }, { label: L('Другое слово', 'Another word'), onPick: function () { self.paint(); } }] });
        }
      } else { this.cursor = R.c; }
    },
    confirmPass: function () {
      TV.dialog({ title: L('Пропустить ход?', 'Pass this move?'), text: L('Если все пропустят по два раза подряд, игра закончится.', 'If everyone passes twice in a row, the game ends.'),
                  buttons: [{ label: L('Нет', 'No'), primary: true }, { label: L('Пропустить', 'Pass'), onPick: function () { A.party.remotePass(); } }] });
    },
    /* arrows: the cursor moves one square; false at the edge (the kit then goes to the buttons) */
    step: function (dx, dy) {
      var n = E().n, r = Math.floor(this.cursor / n) + dy, c = this.cursor % n + dx;
      if (r < 0 || c < 0 || r >= n || c >= n) { return false; }
      this.cursor = r * n + c;
      TV.sfx('move');
      this.paint();
      return true;
    },
    pick: function (e) {
      var t = e.target;
      while (t && t !== this.board && !(t.getAttribute && t.hasAttribute('data-i'))) { t = t.parentNode; }
      if (!t || t === this.board || !this.remoteTurn()) { return; }
      var i = +t.getAttribute('data-i');
      this.cursor = i; this.onBoard = true;
      this.okAt(i);
    },
    paintAnn: function () {
      var a = G.ann, show = a && a.until > now();
      this.annEl.classList.toggle('is-on', !!show);
      if (show && this.annEl.n !== a.n) {
        this.annEl.n = a.n;
        TV.clear(this.annEl);
        el('div', 'bd-ann-title', a.title, this.annEl);
        if (a.text) { el('div', 'bd-ann-text', a.text, this.annEl); }
      }
    },
    paintReacts: function () {
      if (!this.reactEl || !this.reactEl.parentNode) { return; }
      var t = now(), live = reacts.filter(function (r) { return t - r.at < 3500; }), self = this;
      if (live.length === (this.reactN || 0) && live.length === 0) { return; }
      this.reactN = live.length;
      TV.clear(this.reactEl);
      live.forEach(function (r) {
        var b = el('div', 'bd-react', [el('b', '', r.text), ' ' + r.who], self.reactEl);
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
      var th = !!(AI && !AI.hint);
      if (this.thinkShown !== th) { this.thinkShown = th; this.paint(); return; }
      /* the last word's line and its flash go when their time is up */
      var l = G.last, live = !!(l && l.at && now() - l.at < 3300) || (this.replayAt || 0) + 2700 > now();
      if (this.liveShown !== live) { this.liveShown = live; this.paint(); return; }
      if (this.tBox && !this.tBox.hidden) {
        var lft = A.party.left(), total = G.total || 60000, sec = Math.ceil(lft / 1000);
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
      if (room && present().some(function (e) { return sideOf(e.id) >= 0; })) { btns.push({ label: L('Исключить игрока', 'Remove a player'), onPick: function () { self.resumeOnShow = !wasPaused; TV.go('kick'); } }); }
      btns.push({ label: L('Закончить партию', 'End this game'), onPick: function () {
        TV.dialog({ title: L('Закончить партию?', 'End this game?'), text: L('Партия закончится без победителя, все вернутся в комнату ожидания.', 'The game ends with no winner and everyone goes back to the lobby.'),
                    buttons: [{ label: L('Нет', 'No'), primary: true, onPick: function () { if (!wasPaused) { A.party.resume(); } } }, { label: L('Да', 'Yes'), onPick: function () { A.party.backToLobby(); TV.home(); TV.go('lobby'); } }] });
      } });
      btns.push({ label: L('Выйти в меню', 'To the menu'), onPick: function () { TV.home(); } });
      TV.dialog({ title: L('Пауза', 'Pause'), text: L('Партию можно продолжить и после выхода в меню.', 'You can continue the game after going to the menu.'), buttons: btns,
                  onClose: function () { if (!wasPaused) { A.party.resume(); } } });
    },
    onKey: function (key) {
      if (key === TV.KEY.BACK) { this.menu(); return true; }
      if (key === TV.KEY.PLAYPAUSE || key === TV.KEY.PAUSE || key === TV.KEY.PLAY) { if (G.paused) { A.party.resume(); } else { A.party.pause(); } return true; }
      var f = TV.focused();
      if (this.remoteTurn() && f === this.bwrap) {
        var d = { 37: [-1, 0], 39: [1, 0], 38: [0, -1], 40: [0, 1] }[key];
        if (d) {
          if (this.step(d[0], d[1])) { return true; }
          if (key === TV.KEY.UP || key === TV.KEY.LEFT) { return true; }
          this.onBoard = false;
          if (this.ctrl.firstChild) { TV.focus(this.ctrl.firstChild); }
          this.paint();
          return true;
        }
        if (key === TV.KEY.OK) { this.okAt(this.cursor); return true; }
      } else if (this.remoteTurn() && f && this.ctrl.contains(f) && key === TV.KEY.LEFT) {
        this.onBoard = true; TV.focus(this.bwrap); this.paint(); return true;
      }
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
      var grid = el('div', 'bd-kick tv-mt-2', null, ui.body);
      var list = G ? present().filter(function (e) { return sideOf(e.id) >= 0; }).map(function (e) { return e.id; }) : [];
      list.forEach(function (id, i) {
        var c = el('div', 'bd-pchip', null, grid);
        c.style.setProperty('--pc', A.COLORS[sideOf(id)]);
        c.setAttribute('data-focus', '');
        c.setAttribute('data-id', 'k-' + i);
        if (!i) { c.setAttribute('data-autofocus', ''); }
        el('span', 'bd-pchip-n', String(sideOf(id) + 1), c);
        el('span', 'bd-pchip-name', nm(id), c);
        c.addEventListener('click', function () {
          TV.dialog({ title: L('Исключить: ', 'Remove ') + nm(id) + '?', text: L('Это нельзя отменить.', 'This can\'t be undone.'),
                      buttons: [{ label: L('Нет', 'No'), primary: true }, { label: L('Исключить', 'Remove'), onPick: function () { TV.back(); kick(id); } }] });
        });
      });
      if (!list.length) { grid.appendChild(TV.button(L('Назад', 'Back'), function () { TV.back(); }, 'tv-btn--primary')); }
    },
    onShow: function () { A.look(); }
  });

  /* ------------------------------------------------------------------- final */
  TV.screen('final', {
    render: function (root) {
      var self = this, Ex = E(), w = Ex.winner;
      root.classList.add('bd-final-screen');
      var ui = TV.layout(root, { title: A.title(), sub: L('Итоги', 'Results'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var wrap = el('div', 'bd-final', null, ui.body);
      var lft = el('div', 'bd-final-left', null, wrap);
      var ban = el('div', 'bd-panel bd-winner tv-anim-pop' + (w === 'D' ? ' is-draw' : ''), null, lft);
      if (w !== 'D') { ban.style.setProperty('--pc', A.COLORS[w]); }
      el('div', 'tv-eyebrow', endWhy(Ex), ban);
      el('div', 'bd-winner-name', w === 'D' ? L('Ничья', 'A draw') : sideName(w), ban);
      var wb = B.wordsBy(Ex), longest = '';
      wb.forEach(function (l) { l.forEach(function (x) { if (x.w.length > longest.length) { longest = x.w; } }); });
      el('div', 'bd-winner-sub', L('Партия ', 'Game ') + G.games + L(' · слов: ', ' · words: ') + Ex.moves.filter(function (m) { return !m.pass; }).length + (longest ? L(' · самое длинное: ', ' · the longest: ') + longest.toUpperCase() : ''), ban);
      var res = el('div', 'bd-results', null, lft);
      var order = sides().sort(function (a, b) { return Ex.scores[b] - Ex.scores[a]; });
      order.forEach(function (i) {
        var r = el('div', 'bd-res' + (Ex.best.indexOf(i) >= 0 ? ' is-best' : ''), null, res);
        r.style.setProperty('--pc', A.COLORS[i]);
        el('div', 'bd-res-n', String(i + 1), r);
        el('div', 'bd-res-name', sideName(i, true), r);
        var ws = wb[i].slice().sort(function (a, b) { return b.w.length - a.w.length; }).slice(0, 3).map(function (x) { return x.w.toUpperCase(); });
        el('div', 'bd-res-words', ws.join(' · ') || '—', r);
        el('div', 'bd-res-pts', String(Ex.scores[i]), r);
      });
      var row = el('div', 'tv-row bd-final-btns', null, lft);
      row.appendChild(TV.button(L('Реванш', 'Rematch'), function () { if (A.party.rematch()) { TV.home(); TV.go('game'); } else { TV.home(); TV.go('lobby'); } }, 'tv-btn--primary', { id: 'again', autofocus: true }));
      row.appendChild(TV.button(L('Кто играет', 'Players'), function () { A.party.backToLobby(); TV.home(); TV.go('lobby'); }, '', { id: 'lobby' }));
      row.appendChild(TV.button(L('В меню', 'Menu'), function () { self.leave(); }, '', { id: 'menu' }));
      var voters0 = sides().map(function (i) { return seat(i).kind === 'phone' ? seat(i).pid : null; }).filter(function (p) { return p && G.players[p] && !G.players[p].gone; });
      var nv = room && voters0.length && room.voteButtons ? room.voteButtons([row.children[0], row.children[1], row.children[2]], { key: 'final' + G.games + ':' + Date.now(), players: voters0 }) : null;
      if (nv) { el('div', 'bd-vote', [nv.badge()], lft); }
      var right = el('div', 'bd-final-right', null, wrap);
      var sc = el('div', 'bd-panel bd-score', null, right);
      el('div', 'tv-eyebrow', L('Счёт вечера · победы (очки)', 'Tonight · wins (points)'), sc);
      sides().forEach(function (i) {
        var c = el('div', 'bd-score-row', null, sc);
        c.style.setProperty('--pc', A.COLORS[i]);
        el('span', 'bd-score-name', sideName(i, true), c);
        el('span', 'bd-score-n', String(G.score[ident(i)] || 0) + ' (' + ((G.pts && G.pts[ident(i)]) || 0) + ')', c);
      });
      if (G.draws) { el('div', 'bd-score-draws', L('Ничьих: ', 'Draws: ') + G.draws, sc); }
      el('div', 'bd-final-note', L('В реванше первым ходит игрок ', 'In the rematch player ') + (((G.first || 0) + 1) % Ex.np + 1) + L('.', ' moves first.'), sc);
      var fb = el('div', 'bd-final-board', null, right);
      var b = boardEl(fb, Ex.n, 'is-mini');
      syncBoard(b, Ex, { cursor: -1, owner: owners(Ex), live: false });
    },
    onShow: function () { A.look(); Gfx.scene('final'); },
    leave: function () { closeRoom(); TV.home(); },
    onKey: function (key) {
      if (key === TV.KEY.BACK) {
        var self = this;
        TV.dialog({ title: L('Выйти в меню?', 'Go to the menu?'), text: room ? L('Комната закроется, телефоны отключатся.', 'The room will close and phones will disconnect.') : L('Счёт вечера обнулится.', 'Tonight\'s score will be reset.'),
                    buttons: [{ label: L('Остаться', 'Stay'), primary: true }, { label: L('Выйти', 'Exit'), onPick: function () { self.leave(); } }] });
        return true;
      }
      return false;
    }
  });
})();
