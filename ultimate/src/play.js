/* «Крестики-нолики Ultimate» / Ultimate Tic-Tac-Toe — the game: the two sides (a phone, the remote or the computer
   each), the room on the party hub (optional: without it the remote and the computer still play), the lobby, the
   move machine (start -> turn -> … -> over), undo by agreement, the timer, the phone views, spectators and the TV
   screens: lobby, the board, kick, final. The game lives in G (memory + localStorage), the rules in Ttt (engine.js). */
(function () {
  'use strict';
  var A = Ut, T = Ttt, el = TV.el;
  var room = null, G = null, hubStatus = 'offline', role = null;
  var SESSION = Math.random().toString(36).slice(2, 7);   /* view ids never repeat across TV restarts */
  var cur = {}, seq = 0, reacts = [], reactAt = {};
  var START_MS = 1500, OVER_MS = 2600, MARKS = ['X', 'O'];
  A.AI_BUDGET = 700;        /* ms of work for the hard computer per move (in slices between frames) */
  A.AI_WALL = 3500;         /* at most this long on the clock, however slow the TV */

  function now() { return Date.now(); }
  var lastSaved = '';
  function save() {
    if (!G) { return; }
    var s = JSON.stringify(G);
    if (s !== lastSaved) { lastSaved = s; try { window.localStorage.setItem('tv.ultimate.party', s); } catch (e) { lastSaved = ''; } }
  }
  function fresh(code) {
    return { v: 1, code: code, phase: 'lobby', players: {}, order: [], started: false, games: 0, hist: [], score: {}, draws: 0,
             seats: { X: { kind: A.cfg.X, pid: null }, O: { kind: A.cfg.O, pid: null } }, first: 'X' };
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
  function seat(m) { return G.seats[m]; }
  function kindOf(m) { return G.seats[m].kind; }
  function sideOf(pid) { for (var k = 0; k < 2; k++) { var s = G.seats[MARKS[k]]; if (s.kind === 'phone' && s.pid === pid) { return MARKS[k]; } } return null; }
  function bothRemote() { return kindOf('X') === 'remote' && kindOf('O') === 'remote'; }
  /* a side in words: the phone's player, «Пульт», «Компьютер · сложный» */
  function sideName(m, short) {
    var s = G.seats[m];
    if (s.kind === 'phone') { return s.pid && G.players[s.pid] ? G.players[s.pid].name : L('Телефон', 'Phone'); }
    if (s.kind === 'remote') { return bothRemote() && !short ? L('Пульт · ', 'Remote · ') + m : L('Пульт', 'Remote'); }
    return short ? L('Компьютер', 'Computer') : A.kindName(s.kind);
  }
  A.party.sideName = function (m) { return G ? sideName(m) : ''; };
  /* who a side is for the evening's score */
  function ident(m) { var s = G.seats[m]; return s.kind === 'phone' ? 'p:' + s.pid : (s.kind === 'remote' ? 'r:' + m : 'ai:' + s.kind); }
  function spectators() { return present().filter(function (e) { return !sideOf(e.id); }).map(function (e) { return e.id; }); }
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
  /* the phone seats get players: a seated player stays; a free phone seat takes the next present player who isn't
     watching (in the lobby; in a game only a seat whose phone was lost). In the lobby a player left without a seat
     becomes a spectator. */
  function syncSeats() {
    if (!G) { return; }
    var lobby = !G.started || G.phase === 'lobby', k, m, s;
    if (lobby) { G.seats.X.kind = A.cfg.X; G.seats.O.kind = A.cfg.O; }
    for (k = 0; k < 2; k++) {
      s = G.seats[MARKS[k]];
      if (s.kind !== 'phone') { s.pid = null; continue; }
      var p = s.pid && G.players[s.pid];
      if (!p || p.gone || (lobby && p.watch)) { s.pid = null; }
    }
    for (k = 0; k < 2; k++) {
      m = MARKS[k]; s = G.seats[m];
      if (s.kind !== 'phone' || s.pid || (!lobby && G.phase !== 'game')) { continue; }
      var list = present();
      for (var i = 0; i < list.length; i++) {
        var e = list[i];
        if (sideOf(e.id) || (lobby && e.watch)) { continue; }
        if (!lobby && !online(e.id)) { continue; }
        s.pid = e.id;
        if (!lobby) { e.watch = false; announce(L('Телефон вернулся', 'A phone is back'), e.name + L(' играет за ', ' plays ') + m); }
        break;
      }
    }
    if (lobby) { present().forEach(function (e) { if (!e.watch && !sideOf(e.id)) { e.watch = true; } }); }
  }
  A.party.cycleSeat = function (m) {
    ensureG();
    A.cfg[m] = A.nextKind(A.cfg[m], A.hub.ok === false || (!room && hubStatus !== 'connected') ? false : true);
    A.saveCfg();
    changed();
  };
  A.party.swap = function () {
    ensureG();
    var k = A.cfg.X; A.cfg.X = A.cfg.O; A.cfg.O = k; A.saveCfg();
    var p = G.seats.X.pid; G.seats.X.pid = G.seats.O.pid; G.seats.O.pid = p;
    G.seats.X.kind = A.cfg.X; G.seats.O.kind = A.cfg.O;
    changed();
  };
  /* what is missing before a game can start ('' = ready) */
  function notReady() {
    syncSeats();
    for (var k = 0; k < 2; k++) {
      var s = G.seats[MARKS[k]];
      if (s.kind === 'phone' && !s.pid) { return !room ? L('Для телефона нужен хаб — выберите пульт или компьютер', 'A phone needs the hub — choose the remote or the computer') : L('Ждём телефон за ', 'Waiting for a phone to play ') + MARKS[k]; }
    }
    return '';
  }
  A.party.notReady = function () { return G ? notReady() : ''; };

  /* -------------------------------------------------------------- the flow */
  function setStep(k, data) {
    var s = data || {};
    s.k = k;
    G.stepSeq = (G.stepSeq || 0) + 1;
    s.n = G.stepSeq;
    s.t0 = now();
    G.step = s;
    G.endsAt = 0; G.total = 0; G.left = 0;
    var Ex = E();
    if ((k === 'turn' || k === 'start') && G.opts.timer && Ex && !A.isAi(kindOf(Ex.turn))) {
      G.total = G.opts.timer * 1000;
      if (G.paused) { G.left = G.total; }
      G.endsAt = now() + G.total;
    }
    G.tk = 0; G.tkSecs = G.opts.timer || 0;
    changed();
    if (k === 'turn') { aiStart(); }
  }
  function stat(key, add) { var s = TV.store.get('stats', {}) || {}; s[key] = (s[key] || 0) + (add === undefined ? 1 : add); TV.store.set('stats', s); }

  function startGame(first) {
    ensureG();
    var why = notReady();
    if (why) { TV.sfx('bad'); TV.toast(why); return false; }
    if (role) { role.close(); }
    closeVote();
    aiStop();
    G.started = true; G.phase = 'game';
    G.opts = JSON.parse(JSON.stringify(A.cfg));
    G.first = first === 'O' ? 'O' : 'X';
    G.E = T.newGame(A.modeBase(G.opts.mode), { open: G.opts.open, inf: A.modeInf(G.opts.mode) }, G.first);
    G.games = (G.games || 0) + 1;
    G.paused = false; G.undo = null; G.last = null; G.ann = null;
    cur = {};
    setStep('start');
    A.cue('start');
    return true;
  }
  A.party.start = function () { return startGame('X'); };
  /* a rematch: the same sides, the other one moves first */
  A.party.rematch = function () {
    if (!G) { return false; }
    var f = T.other(G.first || 'X');
    G.phase = 'lobby'; G.started = false;
    if (startGame(f)) { return true; }
    A.party.backToLobby();
    return false;
  };

  /* a move by the side to move (from a phone, the remote, the computer or the timer) */
  function doMove(side, g, how) {
    var Ex = E();
    if (!Ex || G.phase !== 'game' || !G.step || (G.step.k !== 'turn' && G.step.k !== 'start') || G.paused || Ex.turn !== side) { return false; }
    var r = T.play(Ex, g);
    if (!r) { return false; }
    aiStop();
    G.undo = null;
    G.last = { g: g, by: side, how: how, n: Ex.moves.length, won: r.boardWon ? r.b : -1 };
    stat('moves');
    if (r.boardWon) { stat('boards'); }
    if (Ex.winner) { A.cue(Ex.winner === 'D' ? 'draw' : 'win'); setStep('over'); return true; }
    A.cue(r.boardWon ? 'board' : 'scratch');
    setStep('turn');
    return true;
  }
  A.party.remoteMove = function (g) {
    var Ex = E();
    if (!Ex || kindOf(Ex.turn) !== 'remote') { return false; }
    return doMove(Ex.turn, g, 'remote');
  };
  function finish() {
    var Ex = E(), w = Ex.winner;
    closeVote(); aiStop();
    G.phase = 'end';
    if (w === 'X' || w === 'O') {
      var id = ident(w);
      G.score[id] = (G.score[id] || 0) + 1;
      if (A.isAi(kindOf(T.other(w))) && !A.isAi(kindOf(w))) { stat('beatAi'); }
    } else { G.draws = (G.draws || 0) + 1; }
    G.hist.push({ no: G.games, winner: w || null, x: ident('X'), o: ident('O'), moves: Ex.moves.length, at: now() });
    if (G.hist.length > 30) { G.hist.shift(); }
    stat('games');
    cur = {};
    changed();
  }
  A.party.finish = finish;

  /* ------------------------------------------------------------------ undo
     A phone (or the remote) asks to take back its own last move; the other side agrees on its phone (or on the TV
     for the remote). Both asking is an agreement too. Against the computer, or two people on one remote, it is at
     once. What is taken back: the asking side's last move and everything after it. */
  function applyUndo(by, n) {
    var Ex = E();
    if (!Ex || !n) { return false; }
    aiStop();
    G.E = T.undo(Ex, n);
    G.undo = null;
    G.last = null;
    var lm = G.E.moves.length ? G.E.moves[G.E.moves.length - 1] : -1;
    if (lm >= 0) { G.last = { g: lm, by: T.moverOf(G.E, G.E.moves.length - 1), how: 'undo', n: G.E.moves.length, won: -1 }; }
    G.undos = (G.undos || 0) + 1;
    announce(L('Ход отменён', 'Move taken back'), (n > 1 ? L('Отменено ходов: ', 'Moves taken back: ') + n + '. ' : '') + L('Снова ходит ', 'Back to ') + sideName(G.E.turn) + '.');
    A.cue('rub');
    setStep('turn');
    return true;
  }
  function canUndo(side) { var Ex = E(); return !!(Ex && !Ex.winner && G.phase === 'game' && G.step && G.step.k !== 'over' && T.undoCount(Ex, side) > 0); }
  function requestUndo(side) {
    var Ex = E(), opp = T.other(side);
    if (!canUndo(side) || G.paused) { return false; }
    var ok = kindOf(opp);
    if (A.isAi(ok) || (ok === 'remote' && kindOf(side) === 'remote')) { return applyUndo(side, bothRemote() ? 1 : T.undoCount(Ex, side)); }
    if (G.undo && G.undo.by === opp) { return agreeUndo(side); }
    G.undo = { by: side, at: Ex.moves.length };
    announce(L('Просьба отменить ход', 'Asking to undo'), sideName(side) + L(' просит отменить свой ход. ', ' asks to take back their move. ') +
      (ok === 'remote' ? L('Согласие — кнопкой на экране.', 'Agree with the button on the screen.') : sideName(opp) + L(' решает на телефоне.', ' decides on their phone.')));
    changed();
    return true;
  }
  function agreeUndo(side) {
    var u = G.undo, Ex = E();
    if (!u || u.by === side || !Ex || u.at !== Ex.moves.length) { return false; }
    return applyUndo(u.by, T.undoCount(Ex, u.by));
  }
  function declineUndo(side) {
    var u = G.undo;
    if (!u) { return false; }
    G.undo = null;
    if (u.by !== side) { announce(L('Не отменяем', 'No undo'), sideName(side) + L(' против — играем дальше.', ' says no — play on.')); }
    changed();
    return true;
  }
  /* the TV's buttons: «Отменить ход» for a remote side, «Согласиться» when a phone asks the remote */
  A.party.undoState = function () {
    var Ex = E();
    if (!Ex || G.phase !== 'game' || Ex.winner) { return null; }
    var u = G.undo, st = { ask: null, agree: null };
    if (u && kindOf(T.other(u.by)) === 'remote') { st.agree = T.other(u.by); }
    /* «Undo» for a remote side: with two people on the remote, the one who moved last */
    if (bothRemote()) { if (Ex.moves.length) { st.ask = T.moverOf(Ex, Ex.moves.length - 1); } }
    else { for (var k = 0; k < 2; k++) { var m = MARKS[k]; if (kindOf(m) === 'remote' && canUndo(m) && !(u && u.by === m)) { st.ask = m; } } }
    return st;
  };
  A.party.askUndo = function (m) { return requestUndo(m); };
  A.party.agreeUndo = function (m) { return agreeUndo(m); };
  A.party.declineUndo = function (m) { return declineUndo(m); };

  /* ------------------------------------------------------------- the computer
     The search runs in slices of a few milliseconds, one per frame, so the board and the animations stay smooth on a
     weak TV; it also feeds the frame monitor (kit gfx.js) while it runs. A short pause for an easy or medium move so
     the computer doesn't answer before the mark has appeared. */
  var AI = null;
  var raf = window.requestAnimationFrame ? function (f) { return window.requestAnimationFrame(f); } : function (f) { return setTimeout(function () { f(now()); }, 16); };
  var caf = window.cancelAnimationFrame ? function (h) { window.cancelAnimationFrame(h); } : function (h) { clearTimeout(h); };
  function aiStop() { if (AI) { if (AI.h) { caf(AI.h); } AI = null; } }
  function aiKey() { return G.games + ':' + E().moves.length + ':' + G.step.n; }
  function aiStart() {
    var Ex = E();
    if (!Ex || Ex.winner || !G.step || G.step.k !== 'turn' || G.phase !== 'game') { return; }
    var kind = kindOf(Ex.turn);
    if (!A.isAi(kind)) { return; }
    var key = aiKey();
    if (AI && AI.key === key) { return; }
    aiStop();
    var th = T.think(Ex, kind, { budget: A.AI_BUDGET, seed: SESSION + ':' + key });
    var r = Math.random();
    AI = { key: key, th: th, t0: now(), min: kind === 'easy' ? 450 + r * 450 : (kind === 'medium' ? 600 + r * 500 : 650), side: Ex.turn, paused: 0 };
    AI.h = raf(aiFrame);
  }
  function aiFrame(t) {
    var a = AI;
    if (!a) { return; }
    a.h = 0;
    if (!G || !E() || E().winner || G.phase !== 'game' || !G.step || G.step.k !== 'turn' || aiKey() !== a.key) { AI = null; return; }
    if (typeof t === 'number' && window.Gfx && Gfx.frame) { Gfx.frame(t); }
    if (G.paused || TV.dialogOpen()) { a.t0 += 16; a.h = raf(aiFrame); return; }
    var slice = Gfx.level() === 'high' ? 8 : 6;
    if (!a.th.done) { a.th.step(slice); }
    if (!a.th.done && now() - a.t0 > A.AI_WALL) { a.th.force(); }
    if (a.th.done && now() - a.t0 >= a.min) {
      AI = null;
      var g = a.th.move;
      if (g < 0 || !doMove(a.side, g, 'ai')) { var L0 = T.legal(E()); if (L0.length) { doMove(a.side, L0[0], 'ai'); } }
      return;
    }
    a.h = raf(aiFrame);
  }
  A.party.thinking = function () { return AI ? { side: AI.side, iters: AI.th.iters, spent: AI.th.spent, since: now() - AI.t0 } : null; };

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
  function msg(title, text, state, icon) { return { view: { type: 'message', title: title, text: text, state: state || 'neutral', icon: icon || '' }, kind: 'msg' }; }
  /* the board for a phone (party grid view, skin «ttt», phone page of 2 January 2027; an older page draws the same
     cells as a plain 9 × 9 board: x / o the marks, '.' where a move is allowed, '*' elsewhere) */
  function board(mode, pid, extra) {
    var Ex = E(), me = sideOf(pid), classic = Ex.mode === 'classic';
    var v = { type: 'grid', mode: mode, skin: 'ttt', size: classic ? 3 : 9, cells: T.grid(Ex), hint: !!G.opts.hints,
              cols: classic ? ['a', 'b', 'c'] : ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'] };
    if (!classic) { v.won = T.wonGrid(Ex); }
    if (me) { v.me = me.toLowerCase(); }
    if (Ex.moves.length) { var lm = Ex.moves[Ex.moves.length - 1]; v.last = classic ? lm : T.rc(lm); }
    if (Ex.winner && Ex.winner !== 'D' && Ex.line) { v.wline = Ex.line.slice(); }
    if (Ex.inf) {
      /* infinite: the marks that vanish with the next move (the mover's, blinking) and later (the other side's), and
         the one that vanished with the last move (it fades out on the phone) */
      var rcOf = function (g) { return classic ? g : T.rc(g); };
      v.fade = T.vanishNext(Ex).map(rcOf);
      v.fade2 = T.vanishLater(Ex).map(rcOf);
      if (Ex.gone && Ex.gone.length && Ex.moves.length) { v.gone = Ex.gone.map(function (g) { return [rcOf(g), T.moverOf(Ex, Ex.moves.length - 1).toLowerCase()]; }); }
    }
    v.labels = { taken: L('Сюда нельзя — ходи в подсвеченное поле', 'Not there — play in the lit board'), full: L('Клетка занята', 'That cell is taken'),
                 send: L('Соперник пойдёт в поле с пунктиром', 'They will be sent to the dashed board'), free: L('После этой клетки соперник ходит куда угодно', 'After this cell they may play anywhere'),
                 aim: Ex.inf && T.vanishNext(Ex).length && T.vanishNext(Ex)[0] >= 0 && Ex.turn === me ? L('Мигающий знак исчезнет с твоим ходом', 'The blinking mark vanishes with your move') : L('Нажми клетку — и ещё раз или «Поставить»', 'Tap a cell, then tap it again or “Place”') };
    /* where each allowed cell would send the other player (the hint on the phone) */
    if (mode === 'target' && G.opts.hints && !classic) {
      var d = '', n = Ex.cells.length, dm = T.destMap(Ex);
      for (var i = 0; i < n; i++) {
        var to = dm[T.g(i)];
        d += to === undefined ? '.' : (to < 0 ? 'f' : String(to));
      }
      v.dest = d;
    }
    for (var k in extra) { if (extra.hasOwnProperty(k) && extra[k] !== undefined && extra[k] !== null) { v[k] = extra[k]; } }
    return v;
  }
  function whereText(Ex) {
    var fadeLine = Ex.inf && T.vanishNext(Ex).length ? ' ' + L('Мигающий знак ', 'The blinking mark of ') + Ex.turn + L(' исчезнет с этим ходом.', ' vanishes with this move.') : '';
    if (Ex.mode === 'classic') { return L('Любая свободная клетка.', 'Any free cell.') + fadeLine; }
    if (T.free(Ex)) { return L('Свободный ход — любое открытое поле.', 'A free move — any open board.') + fadeLine; }
    return L('Ход в поле: ', 'Play in the board: ') + T.boardName(Ex.next) + '.' + fadeLine;
  }
  function undoActions(pid, side) {
    var u = G.undo, opp = T.other(side), acts = [];
    if (u && u.by === opp) {
      acts.push({ id: 'undo-yes', text: L('Отменить его ход', 'Take it back'), color: 'green' });
      acts.push({ id: 'undo-no', text: L('Нет, играем', 'No, play on'), color: 'gray' });
    } else if (u && u.by === side) {
      acts.push({ id: 'undo-no', text: L('Не отменять', 'Never mind'), color: 'gray' });
    } else if (canUndo(side)) {
      acts.push({ id: 'undo', text: A.isAi(kindOf(opp)) ? L('Отменить ход', 'Undo my move') : L('Отменить мой ход', 'Undo my move'), color: 'gray' });
    }
    return acts;
  }
  function undoPill(side) {
    var u = G.undo;
    if (!u) { return null; }
    if (u.by === side) { return { text: L('Ждём согласия', 'Asked to undo'), kind: 'miss' }; }
    return { text: sideName(u.by) + L(' просит отменить ход', ' asks to undo'), kind: 'hit' };
  }
  function scoreText() { return (G.score[ident('X')] || 0) + ' : ' + (G.score[ident('O')] || 0); }
  function turnView(pid, side) {
    var Ex = E(), opp = T.other(side), l = G.last;
    var title = L('Твой ход · ', 'Your move · ') + side;
    if (l && l.won >= 0 && l.by === opp) { title = sideName(opp) + L(' взял(а) поле — твой ход', ' took a board — your move'); }
    var v = board('target', pid, { title: title, text: whereText(Ex), pill: undoPill(side), button: L('Поставить ', 'Place ') + side, actions: undoActions(pid, side), repeat: true,
                                  note: G.opts.hints && Ex.moves.length < 2 && Ex.mode !== 'classic' ? L('Твоя клетка решает, в каком поле пойдёт соперник.', 'Your cell decides which board the other player goes to.') : null });
    if (G.paused) { v.locked = true; v.lock_text = L('Пауза на телевизоре', 'Paused on the TV'); }
    else if (G.opts.timer && G.endsAt) { v.timer = { seconds: Math.max(1, Math.floor(G.tkSecs || G.opts.timer)) }; }
    return { view: v, kind: 'turn', sid: 't' + G.games + '-' + Ex.moves.length + '-' + (G.undos || 0) + '-' + (G.tk || 0) + '-' + pid, meta: { side: side } };
  }
  function waitView(pid, side) {
    var Ex = E(), opp = T.other(side), th = AI && AI.side === opp;
    var title = A.isAi(kindOf(opp)) ? L('Компьютер думает…', 'The computer is thinking…') : L('Ходит ', 'Now playing: ') + sideName(opp);
    var v = board('show', pid, { title: title, text: L('Ты играешь за ', 'You play ') + side + '. ' + whereText(Ex), pill: undoPill(side), actions: undoActions(pid, side), repeat: true });
    if (th) { v.note = L('Скоро ход.', 'A move is coming.'); }
    return { view: v, kind: 'wait', sid: 'w' + G.games + '-' + pid, meta: { side: side } };
  }
  /* why an infinite game ended without three in a row (or by the board count at the move limit) */
  function endWhy(Ex) {
    if (Ex.end === 'repeat') { return L('Позиция повторилась трижды — ничья', 'The same position three times — a draw'); }
    if (Ex.end === 'limit') {
      return Ex.winner === 'D' ? T.limit(Ex) + L(' ходов — ничья', ' moves — a draw') : T.limit(Ex) + L(' ходов: больше полей у ', ' moves: more boards for ') + Ex.winner;
    }
    return '';
  }
  A.party.endWhy = function () { return G && G.E ? endWhy(G.E) : ''; };
  function endView(pid, side) {
    var Ex = E(), w = Ex.winner, t, title, pill;
    if (w === 'D') { title = L('Ничья', 'A draw'); t = Ex.end ? endWhy(Ex) + '.' : (Ex.mode === 'classic' ? L('Никто не собрал три в ряд.', 'Nobody got three in a row.') : L('Никто не собрал три поля в ряд.', 'Nobody got three boards in a row.')); pill = { text: L('ничья', 'draw'), kind: 'miss' }; }
    else if (w === side) { title = L('Победа!', 'You won!'); t = L('Три в ряд! ', 'Three in a row! ') + L('Счёт вечера ', 'Tonight ') + scoreText() + '.'; pill = { text: L('победа', 'win'), kind: 'sunk' }; }
    else { title = L('Победа: ', 'Winner: ') + sideName(w); t = L('В этот раз не вышло. Счёт вечера ', 'Not this time. Tonight ') + scoreText() + '.'; pill = { text: L('поражение', 'lost'), kind: 'hit' }; }
    /* the last move on the board; then, with the vote for a rematch under it, a message (the board and the vote don't
       fit one screen) */
    if (G.phase === 'end') {
      return { view: { type: 'message', title: title, text: t, state: w === side ? 'good' : (w === 'D' ? 'neutral' : 'bad'), icon: w === side ? '★' : (w === 'D' ? '=' : side) }, kind: 'end', sid: 'e' + G.games + '-end-' + pid };
    }
    var v = board('show', pid, { title: title, text: t, pill: pill });
    return { view: v, kind: 'end', sid: 'e' + G.games + '-over-' + pid };
  }
  var REACT = [['wow', 'Ого!', 'Wow!'], ['go', 'Давай!', 'Come on!'], ['hmm', 'Хм…', 'Hmm…'], ['nice', 'Красиво!', 'Nice!'], ['oops', 'Ой!', 'Oops!'], ['lol', 'Ха-ха', 'Ha-ha']];
  A.REACT = REACT;
  function spectatorView(pid) {
    var Ex = E(), t;
    if (G.phase === 'end' || (Ex && Ex.winner)) { t = Ex.winner === 'D' ? L('Ничья. ', 'A draw. ') : L('Победа: ', 'The winner: ') + sideName(Ex.winner) + '. '; }
    else { t = L('Ходит ', 'Now playing: ') + sideName(Ex.turn) + ' (' + Ex.turn + '). '; }
    var c = T.count3(Ex);
    t += L('Поля: ', 'Boards: ') + 'X ' + c.X + ' · O ' + c.O + '. ';
    var opts = REACT.map(function (r) { return { id: 'r:' + r[0], text: L(r[1], r[2]), color: 'gray' }; });
    return choiceView('spect', L('Ты зритель', 'You\'re a spectator'), t + L('Реакции летят на экран.', 'Reactions fly onto the screen.'), opts, {}, true, 'sp' + G.games + '-' + pid);
  }
  function hostLobbyView(pid) {
    var me = sideOf(pid);
    /* the phone has room for five buttons: the game, the hint, the timer, the opponent and «Start» (the TV has the rest) */
    var rows = ['mode', 'hints', 'timer'], opts = rows.map(function (k) { return { id: 'set:' + k, text: A.rowShort(k), color: 'gray' }; });
    /* a host on a side sets the opponent; a host who watches can take a free side */
    if (me) { opts.push({ id: 'set:' + (me === 'O' ? 'X' : 'O'), text: A.rowShort(me === 'O' ? 'X' : 'O'), color: 'gray' }); }
    else { opts.push({ id: 'play', text: L('Хочу играть', 'I want to play'), color: 'blue' }); }
    opts.push({ id: 'start', text: L('Начать игру', 'Start game'), color: 'green' });
    return choiceView('host', L('Ты ведущий', 'You are the host'), (me ? L('Ты играешь за ', 'You play ') + me + L(', соперник: ', ', against: ') + sideName(T.other(me)) + '. ' : '') + L('Настрой партию и начни игру.', 'Set up the game and start it.') + ' ' + (notReady() || ''), opts, {}, true, 'hl-' + (G.games || 0) + '-' + pid);
  }
  function viewFor(pid) {
    var e = G.players[pid], me = sideOf(pid);
    if (!G.started || G.phase === 'lobby') {
      if (role && role.isOpen() && role.id() === pid && !e.watch) { return hostLobbyView(pid); }
      var t = me ? L('Ты играешь за ', 'You play ') + (me === 'X' ? L('крестики (X). ', 'X (crosses). ') : L('нолики (O). ', 'O (noughts). ')) + L('Соперник: ', 'Opponent: ') + sideName(T.other(me)) + '. ' : L('Мест за доской нет — можно смотреть и слать реакции. ', 'No free side — you can watch and send reactions. ');
      return choiceView('lobby', me ? L('Ты в игре', 'You\'re playing') : L('Ты зритель', 'You\'re a spectator'), t + A.optsSummary(),
        [e && e.watch ? { id: 'play', text: L('Хочу играть', 'I want to play'), color: 'green' } : { id: 'watch', text: L('Хочу только смотреть', 'I only want to watch'), color: 'gray' }], {},
        true, 'lb-' + (G.games || 0) + '-' + (e && e.watch ? 'w' : 'p') + '-' + pid);
    }
    var Ex = E();
    if (!me) { return spectatorView(pid); }
    if (G.phase === 'end' || Ex.winner) { return endView(pid, me); }
    if (Ex.turn === me) { return turnView(pid, me); }
    return waitView(pid, me);
  }
  function push(id, force) {
    if (!room || !G || !G.players[id] || G.players[id].gone) { return; }
    var v = viewFor(id), c = cur[id];
    v.view.header = header();
    if (G.started && G.E && sideOf(id)) { v.view.score = scoreText(); }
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
  function closeVote() { if (room && room.vote && room.vote()) { room.nextVote(null); cur = {}; } }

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
          /* a new room (the old one was lost): the game goes on, the phones join again */
          G.players = {}; G.order = [];
          G.seats.X.pid = null; G.seats.O.pid = null;
        }
        G.code = i.code; G.joinUrl = i.joinUrl;
        G.score = G.score || {}; G.hist = G.hist || [];
        cur = {};
        if (room.hostRole) {
          role = room.hostRole({ host: TV.store.get('host', null),
            about: L('Ведущий меняет правила и стороны с телефона и начинает игру. Он тоже может играть.', 'The host changes the rules and the sides from their phone and starts the game. The host can play too.'),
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
    if (!G.started || G.phase !== 'game' || !side) { drop(id); if (!quiet) { changed(); } return; }
    G.players[id].gone = true;
    var Ex = E();
    if (!Ex.winner) {
      Ex.winner = T.other(side); Ex.line = null; Ex.quit = side;
      announce(L('Игрок ушёл', 'A player left'), nm(id) + L(' выходит из партии — победа за ', ' leaves the game — the win goes to ') + sideName(T.other(side)) + '.');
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
          if (v === 'start') { var lb = TV.current(); if (startGame('X') && lb && lb.name === 'lobby') { TV.go('game'); } return; }
          if (v === 'play') { G.players[pid].watch = false; syncSeats(); if (!sideOf(pid)) { TV.toast(L('Свободной стороны с телефоном нет', 'No free phone side')); } break; }
          var k = v.indexOf('set:') === 0 ? v.slice(4) : '';
          if (A.ROWS.indexOf(k) >= 0 || k === 'X' || k === 'O') { A.rowNext(k); }
        }
        break;
      case 'turn':
      case 'wait':
        if (!side || !Ex) { return; }
        var m = /^(?:fire|move):(\d{1,2})$/.exec(v);
        if (m && c.kind === 'turn') {
          var i = +m[1], g = Ex.mode === 'classic' ? i : T.g(i);
          if (i < Ex.cells.length && Ex.turn === side) { doMove(side, g, 'phone'); }
          return;
        }
        if (v === 'undo') { requestUndo(side); return; }
        if (v === 'undo-yes') { agreeUndo(side); return; }
        if (v === 'undo-no') { declineUndo(side); return; }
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
    if ((s.k === 'turn' || s.k === 'start') && G.endsAt && !G.paused && t >= G.endsAt) {
      var Ex = E(), side = Ex.turn, g = T.pick(Ex, 'random', { seed: SESSION + Ex.moves.length });
      if (g >= 0 && doMove(side, g, 'timer')) { announce(L('Время вышло', 'Time\'s up'), sideName(side) + L(': телевизор сходил за игрока — ', ': the TV moved for them — ') + T.coord(Ex, g)); changed(); return; }
      G.endsAt = 0; changed();
    }
  }
  setInterval(tick, 100);
  A.party.pause = function () {
    if (!G || G.paused || !G.started || G.phase !== 'game') { return; }
    if (G.endsAt) { G.left = Math.max(0, G.endsAt - now()); }
    G.paused = true; changed();
  };
  A.party.resume = function () {
    if (!G || !G.paused) { return; }
    G.paused = false;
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
    G.phase = 'lobby'; G.started = false; G.E = null; G.step = null; G.endsAt = 0; G.paused = false; G.undo = null;
    if (role) { role.open(); }
    cur = {};
    changed();
  };
  /* a TV restart in the middle of a game: the computer picks its move up again */
  A.party.resumeAi = function () { if (G && G.started && G.phase === 'game' && G.step && G.step.k === 'turn') { aiStart(); } };

  /* ================================================================ screens */
  function joinPanel(parent, self) {
    var join = el('div', 'ut-panel ut-join', null, parent);
    self.joinHead = el('div', 'tv-eyebrow', L('Заходите с телефонов', 'Join from your phones'), join);
    self.qr = el('div', 'ut-qr', null, join);
    self.code = el('div', 'ut-code', '····', join);
    self.url = el('div', 'ut-url', '', join);
    self.nohub = el('div', 'ut-nohub', null, join);
    el('div', 'ut-nohub-title', L('Хаб не отвечает', 'The hub isn\'t responding'), self.nohub);
    el('p', 'ut-nohub-text', L('Телефонам нужен сервер игр. Играйте с пульта вдвоём или против компьютера — он в хабе не нуждается.', 'Phones need the game server. Play on the remote together or against the computer — that needs no hub.'), self.nohub);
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
      root.classList.add('ut-lobby-screen');
      var ui = TV.layout(root, { title: A.title(), sub: L('Кто играет', 'Who plays'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('выйти', 'exit')]] });
      this.chip = el('div', 'tv-chip ut-hubchip', '', ui.right);
      var wrap = el('div', 'ut-lobby', null, ui.body);
      joinPanel(wrap, this);
      var right = el('div', 'ut-lobby-right', null, wrap);
      var duel = el('div', 'ut-duel', null, right);
      this.seats = {};
      MARKS.forEach(function (m, k) {
        var card = el('div', 'tv-tile ut-seat ut-seat--' + m.toLowerCase(), null, duel);
        card.setAttribute('data-focus', ''); card.setAttribute('data-id', 'seat-' + m);
        A.markEl(m, 'ut-seat-mark', card);
        var tx = el('div', 'ut-seat-text', null, card);
        var S1 = self.seats[m] = { card: card, kind: el('div', 'ut-seat-kind', '', tx), who: el('div', 'ut-seat-who', '', tx), note: el('div', 'ut-seat-note', L('OK — сменить', 'OK — change'), tx) };
        card.addEventListener('click', function () { A.party.cycleSeat(m); });
        if (k === 0) { el('div', 'ut-duel-vs', 'VS', duel); }
        return S1;
      });
      this.comp = el('p', 'ut-comp', '', right);
      var row = el('div', 'tv-row ut-lobby-btns', null, right);
      this.bStart = TV.button(L('Начать', 'Start'), function () { self.start(); }, 'tv-btn--primary', { id: 'start', autofocus: true });
      row.appendChild(this.bStart);
      row.appendChild(TV.button(L('Поменять', 'Swap'), function () { A.party.swap(); }, '', { id: 'swap' }));
      row.appendChild(TV.button(L('Правила', 'Rules'), function () { TV.go('options'); }, '', { id: 'opts' }));
      this.bHost = TV.button(L('Ведущий', 'Host'), function () { if (role) { role.dialog({ noneLabel: L('Без ведущего', 'No host') }); } }, '', { id: 'host' });
      row.appendChild(this.bHost);
      this.bHub = TV.button(L('Проверить хаб', 'Check the hub'), function () { self.retryHub(); }, '', { id: 'hub' });
      row.appendChild(this.bHub);
      this.grid = el('div', 'ut-lobby-grid', null, right);
      ensureG();
      if (G.started && G.phase !== 'lobby' && G.E) { TV.after(60, function () { if (TV.current().name === 'lobby') { TV.go(G.phase === 'end' ? 'final' : 'game'); } }); }
      if (A.hub.ok === null) { A.checkHub(function () { if (TV.current().name === 'lobby') { self.connect(); } }); } else { this.connect(); }
      this.paint();
    },
    connect: function () {
      if (A.hub.ok) { openRoom(); }
      else if (!room) {
        /* no hub: the sides that need a phone become the remote and the computer */
        if (A.cfg.X === 'phone' && A.cfg.O === 'phone') { A.cfg.X = 'remote'; A.cfg.O = 'medium'; }
        else { if (A.cfg.X === 'phone') { A.cfg.X = A.cfg.O === 'remote' ? 'medium' : 'remote'; } if (A.cfg.O === 'phone') { A.cfg.O = A.cfg.X === 'remote' ? 'medium' : 'remote'; } }
        A.saveCfg();
      }
      changed();
    },
    retryHub: function () {
      var self = this;
      TV.toast(L('Проверяем хаб…', 'Checking the hub…'), 1200);
      A.checkHub(function (ok) { if (TV.current().name !== 'lobby') { return; } if (ok) { self.connect(); } else { TV.toast(L('Хаб не отвечает: ', 'The hub isn\'t responding: ') + A.hubHost(), 3000); } self.paint(); });
    },
    onShow: function () { A.look(); Gfx.scene('lobby'); this.paint(); },
    start: function () {
      if (startGame('X')) { TV.go('game'); }
    },
    paint: function () {
      var self = this;
      if (!G) { return; }
      this.chip.className = 'tv-chip ut-hubchip' + (room && hubStatus === 'connected' ? ' is-ok' : ' is-down');
      this.chip.textContent = !room ? L('Без хаба · пульт и компьютер', 'No hub · remote and computer') : (hubStatus === 'connected' ? L('Хаб на связи', 'Hub online') : (hubStatus === 'reconnecting' ? L('Переподключаемся…', 'Reconnecting…') : L('Хаб не отвечает', 'The hub isn\'t responding')));
      paintJoin(this);
      var h = hostId();
      MARKS.forEach(function (m) {
        var s = G.seats[m], S1 = self.seats[m];
        S1.kind.textContent = A.kindName(s.kind);
        S1.who.textContent = s.kind === 'phone' ? (s.pid ? (s.pid === h ? '★ ' : '') + nm(s.pid) + (online(s.pid) ? '' : L(' · нет связи', ' · offline')) : L('ждём телефон…', 'waiting for a phone…')) :
          (s.kind === 'remote' ? L('с пульта телевизора', 'on the TV remote') : L('ходит сам', 'plays by itself'));
        S1.card.classList.toggle('is-waiting', s.kind === 'phone' && !s.pid);
      });
      var f = TV.focused(), fid = f && f.getAttribute('data-id');
      TV.clear(this.grid);
      present().forEach(function (e) {
        var side = sideOf(e.id);
        var c = el('div', 'ut-pchip' + (online(e.id) ? '' : ' is-offline') + (side ? '' : ' is-watch') + (e.id === h ? ' is-host' : ''), null, self.grid);
        c.setAttribute('data-focus', '');
        c.setAttribute('data-id', 'p-' + e.id);
        el('span', 'ut-pchip-n', e.id === h ? '★' : (side || '◎'), c);
        el('span', 'ut-pchip-name', e.name, c);
        if (!side || e.id === h) { el('span', 'ut-pchip-tag', !side ? L('зритель', 'watching') : L('ведущий', 'host'), c); }
        c.addEventListener('click', function () {
          TV.dialog({ title: e.name, text: L('Что сделать с игроком?', 'What should happen to this player?'),
                      buttons: [{ label: L('Ничего', 'Nothing'), primary: true },
                                { label: e.watch ? L('Пусть играет', 'Let them play') : L('Сделать зрителем', 'Make a spectator'), onPick: function () { e.watch = !e.watch; changed(); if (!e.watch && !sideOf(e.id)) { TV.toast(L('Свободного места с телефоном нет', 'No free phone side')); } } },
                                { label: L('Исключить', 'Remove'), onPick: function () { kick(e.id); } }] });
        });
      });
      if (!room) { el('p', 'tv-lead ut-lobby-lead', L('OK на стороне меняет её: пульт, компьютер (лёгкий, средний, сложный). Двое за одним пультом ходят по очереди.', 'OK on a side changes it: the remote or the computer (easy, medium, hard). Two people on one remote take turns.'), this.grid); }
      else if (!present().length) { el('p', 'tv-lead ut-lobby-lead', L('Наведите камеру телефона на QR-код или откройте адрес и введите код. Или выберите «Пульт» и «Компьютер» — и начинайте.', 'Point a phone camera at the QR code, or open the address and enter the code. Or choose “Remote” and “Computer” and start.'), this.grid); }
      var why = notReady();
      this.comp.textContent = (why ? why + ' · ' : '') + A.optsSummary() + (h ? ' · ' + L('ведущий: ', 'host: ') + nm(h) : '');
      this.bHost.hidden = !role;
      this.bHub.hidden = !!room;
      A.disable(this.bStart, !!why);
      var ff = TV.focused();
      if (!TV.dialogOpen() && (!ff || !document.body.contains(ff) || ff.hasAttribute('data-disabled') || ff.hidden)) {
        if (!(fid && TV.focus('[data-id="' + fid + '"]', true))) {
          var off = this.bStart.hasAttribute('data-disabled');
          TV.focus(off ? '[data-id="seat-X"]' : this.bStart, true);
          this.parked = off;
        }
      } else if (this.parked && !this.bStart.hasAttribute('data-disabled') && !TV.dialogOpen() && ff && /^seat-/.test(ff.getAttribute('data-id') || '')) {
        this.parked = false;
      }
    },
    onKey: function (key) {
      if (key !== TV.KEY.BACK) { this.parked = false; }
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
  /* a new quality level (auto stepping down, or the setting): the board is built again for it */
  Gfx.onChange(function () { var c = TV.current(); if (c && c.name === 'game' && G && G.started) { GAME.bkey = null; GAME.paint(); } });

  /* ------------------------------------------------------------------ the board
     The board is built once per game (and quality level) and then brought up to date in place: only the cells, boards
     and overlays that changed are touched. Geometry (px): the board 720 × 720, small boards 222 with gaps of 27, cells
     74; classic: one board of 720, cells 240. Everything that moves is a transform or opacity. */
  var SB = 222, GAP = 27, CELL = 74, BIG = 720, CC = 240;
  function geo(classic, i) {
    var r = Math.floor(i / (classic ? 3 : 9)), c = i % (classic ? 3 : 9);
    if (classic) { return { x: c * CC, y: r * CC, s: CC }; }
    return { x: Math.floor(c / 3) * (SB + GAP) + (c % 3) * CELL, y: Math.floor(r / 3) * (SB + GAP) + (r % 3) * CELL, s: CELL };
  }
  function boardCenter(classic, b) {
    if (classic) { return { x: (b % 3) * CC + CC / 2, y: Math.floor(b / 3) * CC + CC / 2 }; }
    return { x: (b % 3) * (SB + GAP) + SB / 2, y: Math.floor(b / 3) * (SB + GAP) + SB / 2 };
  }
  function variant(g) { return (g * 7 + 3) % 3; }
  /* build: parent, classic, size class ('' | 'is-mini') -> the board with .cells[i] (row by row), .sbs[b], overlays */
  function boardEl(parent, classic, cls) {
    A.art();
    var b = el('div', 'ut-board' + (classic ? ' is-classic' : '') + (cls ? ' ' + cls : ''), null, parent);
    el('div', 'ut-paper', null, b);
    var sbs = [], cells = [], n = classic ? 3 : 9, k, i;
    for (k = 0; k < (classic ? 1 : 9); k++) {
      var sb = el('div', 'ut-sb', null, b);
      if (!classic) { sb.style.left = (k % 3) * (SB + GAP) + 'px'; sb.style.top = Math.floor(k / 3) * (SB + GAP) + 'px'; }
      el('div', 'ut-hl', null, sb);
      if (!classic) { el('div', 'ut-sl ut-asmall', null, sb); }
      sb.big = el('div', 'ut-big', null, sb);
      sbs.push(sb);
    }
    el('div', 'ut-lines ' + (classic ? 'ut-agrid3' : 'ut-agrid'), null, b);
    for (i = 0; i < n * n; i++) {
      var gm = geo(classic, i), g = classic ? i : T.g(i), c = el('div', 'ut-c', null, classic ? sbs[0] : sbs[Math.floor(g / 9)]);
      c.style.left = (classic ? gm.x : (i % 3) * CELL) + 'px'; c.style.top = (classic ? gm.y : (Math.floor(i / 9) % 3) * CELL) + 'px';
      c.setAttribute('data-i', String(i));
      c.mk = el('i', '', null, c);
      cells.push(c);
    }
    b.ring = el('div', 'ut-ring ut-aring', null, b);
    b.cursor = el('div', 'ut-cursor', null, b);
    b.wline = el('div', 'ut-wline', null, b);
    el('b', '', null, b.wline);
    b.cells = cells; b.sbs = sbs; b.classic = classic; b.st = null;
    return b;
  }
  function place(node, x, y, s) { node.style.width = s + 'px'; node.style.height = s + 'px'; node.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)'; }
  /* bring a board up to date: Ex, opts {cursor, hints, live (animate what changed), allowed, dest} */
  function syncBoard(b, Ex, o) {
    var classic = b.classic, n = classic ? 9 : 81, prev = b.st, i, k;
    var allowed = o.allowed || T.allowed(Ex), legal = {}, L0 = o.hints ? T.legal(Ex) : [];
    for (i = 0; i < L0.length; i++) { legal[L0[i]] = 1; }
    var dest = o.dest || [], fade = {}, fade2 = {}, vn = T.vanishNext(Ex), vl = T.vanishLater(Ex);
    for (i = 0; i < vn.length; i++) { fade[vn[i]] = 1; }
    for (i = 0; i < vl.length; i++) { fade2[vl[i]] = 1; }
    for (k = 0; k < b.sbs.length; k++) {
      var sb = b.sbs[k], st = classic ? Ex.boards.charAt(0) : Ex.boards.charAt(k);
      var want = 'ut-sb' + (allowed.indexOf(k) >= 0 && !Ex.winner ? ' is-allowed' : '') + (dest.indexOf(k) >= 0 ? ' is-dest' : '') +
        (!classic && st === 'X' ? ' is-won is-won-x' : '') + (!classic && st === 'O' ? ' is-won is-won-o' : '') + (!classic && st === '-' ? ' is-drawn' : '') +
        (Ex.line && !classic && Ex.line.indexOf(k) >= 0 ? ' is-line' : '');
      if (!classic && (st === 'X' || st === 'O') && (!prev || prev.boards.charAt(k) !== st)) {
        sb.big.className = 'ut-big ' + (st === 'X' ? 'ut-abx' : 'ut-abo') + (o.live && prev ? ' is-new' : '');
      } else if (!classic && st !== 'X' && st !== 'O' && sb.big.className !== 'ut-big') { sb.big.className = 'ut-big'; }
      if (sb.className !== want) { sb.className = want; }
    }
    for (i = 0; i < n; i++) {
      var g = classic ? i : T.g(i), ch = Ex.cells.charAt(g), cell = b.cells[i];
      var cw = 'ut-c' + (ch === '.' ? (legal[g] ? ' is-ok' : '') : ' is-' + ch.toLowerCase()) + (o.cursor === i ? ' is-cur' : '') +
        (fade[g] ? ' is-fade' : (fade2[g] ? ' is-fade2' : ''));
      if (cell.className !== cw) { cell.className = cw; }
      if (!prev || prev.cells.charAt(g) !== ch) {
        var was = prev ? prev.cells.charAt(g) : '.';
        cell.mk.className = ch === 'X' ? 'ut-ax' + variant(g) : (ch === 'O' ? 'ut-ao' + variant(g) : '');
        if (ch !== '.' && prev && o.live) { cell.mk.className += ' is-new'; }
        /* infinite: a mark that has just vanished fades out where it was */
        if (ch === '.' && was !== '.' && o.live) { cell.mk.className = (was === 'X' ? 'ut-ax' : 'ut-ao') + variant(g) + ' is-gone'; }
      }
    }
    /* the ring of the last move, the remote's cursor, the winning line */
    var lm = Ex.moves.length ? Ex.moves[Ex.moves.length - 1] : -1;
    if (lm >= 0) {
      var gl = geo(classic, classic ? lm : T.rc(lm)), pad = classic ? 26 : 4;
      if (!prev || prev.last !== lm) { place(b.ring, gl.x + pad / 2, gl.y + pad / 2, gl.s - pad); b.ring.className = 'ut-ring ut-aring is-on' + (o.live && prev ? ' is-new' : ''); }
    } else if (b.ring.className.indexOf('is-on') >= 0) { b.ring.className = 'ut-ring ut-aring'; }
    if (o.cursor >= 0) {
      var gc = geo(classic, o.cursor);
      if (b.curAt !== o.cursor) { place(b.cursor, gc.x, gc.y, gc.s); b.curAt = o.cursor; }
      b.cursor.className = 'ut-cursor is-on is-' + Ex.turn.toLowerCase();
    } else if (b.cursor.className !== 'ut-cursor') { b.cursor.className = 'ut-cursor'; b.curAt = -1; }
    var lineKey = Ex.winner && Ex.winner !== 'D' && Ex.line ? Ex.line.join(',') : '';
    if (lineKey !== (prev ? prev.line : '')) {
      if (lineKey) {
        var a = boardCenter(classic, Ex.line[0]), z = boardCenter(classic, Ex.line[2]);
        var dx = z.x - a.x, dy = z.y - a.y, len = Math.sqrt(dx * dx + dy * dy), ext = classic ? 100 : 110;
        var ang = Math.atan2(dy, dx), ux = dx / len, uy = dy / len;
        b.wline.style.width = (len + 2 * ext) + 'px';
        b.wline.style.transform = 'translate3d(' + (a.x - ux * ext) + 'px,' + (a.y - uy * ext) + 'px,0) rotate(' + ang.toFixed(4) + 'rad)';
        b.wline.className = 'ut-wline is-on is-' + Ex.winner.toLowerCase() + (o.live && prev ? ' is-new' : '');
      } else { b.wline.className = 'ut-wline'; }
    }
    b.classList.toggle('is-over', !!Ex.winner);
    b.classList.toggle('is-hints', !!o.hints);
    b.classList.toggle('is-inf', !!Ex.inf);
    b.st = { cells: Ex.cells, boards: Ex.boards, last: lm, line: lineKey };
  }
  A.boardEl = boardEl; A.syncBoard = syncBoard;

  /* ------------------------------------------------------------------- the game */
  var GAME = {
    render: function (root) {
      var self = this;
      root.classList.add('ut-game-screen');
      var ui = TV.layout(root, { title: A.title(), sub: '', hints: [['◀ ▶ ▲ ▼', L('клетка / кнопка', 'cell / button')], ['OK', L('поставить / нажать', 'place / press')], [L('Назад', 'Back'), L('пауза и меню', 'pause and menu')]] });
      this.ui = ui;
      this.chip = el('div', 'tv-chip ut-codechip', '', ui.right);
      var ar = this.arena = el('div', 'ut-arena', null, ui.body);
      var left = el('div', 'ut-col ut-col--left', null, ar);
      this.plates = {};
      MARKS.forEach(function (m) {
        var p = el('div', 'ut-plate ut-plate--' + m.toLowerCase(), null, left);
        A.markEl(m, 'ut-plate-mark', p);
        var tx = el('div', 'ut-plate-text', null, p);
        self.plates[m] = { el: p, name: el('div', 'ut-plate-name', '', tx), sub: el('div', 'ut-plate-sub', '', tx), cnt: el('div', 'ut-plate-sub', '', tx), wins: el('div', 'ut-plate-wins', '', p) };
      });
      this.status = el('div', 'ut-panel ut-status', null, left);
      this.stTitle = el('div', 'ut-status-title', '', this.status);
      this.stText = el('div', 'ut-status-text', '', this.status);
      this.tBox = el('div', 'ut-timer', null, this.status);
      this.tNum = el('div', 'ut-timer-num', '', this.tBox);
      var tr = el('div', 'tv-progress tv-progress--thick', null, this.tBox);
      this.tBar = el('div', 'tv-progress-bar', null, tr);
      this.center = el('div', 'ut-center', null, ar);
      var right = el('div', 'ut-col ut-col--right', null, ar);
      this.ctrl = el('div', 'ut-ctrl', null, right);
      this.histBox = el('div', 'ut-panel ut-hist', null, right);
      el('div', 'tv-eyebrow', L('Ходы', 'Moves'), this.histBox);
      this.hist = el('div', 'ut-hist-list', null, this.histBox);
      this.banner = el('div', 'ut-banner', null, root);
      this.annEl = el('div', 'ut-ann', null, root);
      this.reactEl = el('div', 'ut-reacts', null, root);
      this.pauseEl = el('div', 'ut-paused', null, root);
      el('div', 'ut-paused-title', L('Пауза', 'Pause'), this.pauseEl);
      this.cursor = -1; this.onBoard = true;
      this.bkey = null; this.histKey = null; this.ctrlKey = null;
      this.paint();
    },
    onShow: function () {
      var self = this;
      if (this.resumeOnShow) { this.resumeOnShow = false; A.party.resume(); }
      this.ctrlKey = null; this.paint(); A.party.resumeAi();
      TV.every(100, function () { self.tickPaint(); });
    },
    remoteTurn: function () { var Ex = E(); return !!(Ex && G.phase === 'game' && !Ex.winner && G.step && (G.step.k === 'turn' || G.step.k === 'start') && kindOf(Ex.turn) === 'remote' && !G.paused); },
    controls: function (list) {
      var key = list.map(function (b) { return b[0] + '|' + b[1]; }).join('|');
      if (key === this.ctrlKey) { return; }
      this.ctrlKey = key;
      var f = TV.focused(), fid = f && f.getAttribute('data-id'), onCtrl = f && this.ctrl.contains(f);
      TV.clear(this.ctrl);
      for (var i = 0; i < list.length; i++) { this.ctrl.appendChild(TV.button(list[i][1], list[i][2], (list[i][3] ? 'tv-btn--primary ' : '') + 'tv-btn--small tv-btn--wide', { id: list[i][0] })); }
      if (TV.dialogOpen() || !onCtrl) { return; }
      if (!(fid && TV.focus('[data-id="' + fid + '"]', true)) && this.ctrl.firstChild) { TV.focus(this.ctrl.firstChild, true); }
    },
    /* the focus: on the board while the remote plays (the cursor), else on the buttons */
    fixFocus: function () {
      if (TV.dialogOpen() || !this.bwrap || TV.current().name !== 'game') { return; }
      var f = TV.focused(), rt = this.remoteTurn();
      /* the board takes the focus only while the remote plays */
      if (rt) { this.bwrap.setAttribute('data-focus', ''); } else if (this.bwrap.hasAttribute('data-focus')) { if (f === this.bwrap && this.ctrl.firstChild) { TV.focus(this.ctrl.firstChild, true); f = TV.focused(); } this.bwrap.removeAttribute('data-focus'); this.bwrap.classList.remove('is-focus'); }
      if (rt && this.onBoard && f !== this.bwrap) { TV.focus(this.bwrap, true); return; }
      if ((!f || !document.body.contains(f) || !f.hasAttribute('data-focus')) && this.ctrl.firstChild) { TV.focus(this.ctrl.firstChild, true); }
    },
    paint: function () {
      if (!G || !G.started || !G.E) { return; }
      if (G.phase === 'end') { var c0 = TV.current(); if (c0 && c0.name === 'game') { TV.replace('final'); } return; }
      if (G.phase !== 'game') { return; }
      var self = this, s = G.step || {}, Ex = E(), classic = Ex.mode === 'classic';
      A.look({ play: true });
      Gfx.scene(AI ? 'think' : 'game');
      this.chip.textContent = room ? L('Код ', 'Code ') + (G.code || '') + (hostId() ? L(' · ведущий ', ' · host ') + nm(hostId()) : '') : L('Без хаба', 'No hub');
      this.chip.classList.toggle('is-down', !!room && hubStatus !== 'connected');
      this.pauseEl.classList.toggle('is-on', !!G.paused);
      var sub = this.ui.header.querySelector('.tv-title-sub');
      if (sub) { sub.textContent = A.gameName(Ex) + L(' · партия ', ' · game ') + G.games; }
      /* the board: built once per game and level */
      var key = G.games + ':' + Ex.mode + ':' + Gfx.level();
      if (this.bkey !== key || !this.bwrap || !this.bwrap.parentNode) {
        TV.clear(this.center);
        this.bkey = key;
        this.bwrap = el('div', 'ut-bwrap', null, this.center);
        this.bwrap.setAttribute('data-id', 'board'); this.bwrap.setAttribute('data-silent', '');
        this.bwrap.setAttribute('data-nav-up', 'none');
        this.board = boardEl(this.bwrap, classic, '');
        this.board.addEventListener('click', function (e) { self.pick(e); });
        this.histKey = null;
        this.built = true;
      }
      var rt = this.remoteTurn(), legal = T.legal(Ex);
      /* a new turn of the remote: the focus goes back to the board */
      if (rt && this.turnN !== s.n) { this.turnN = s.n; this.onBoard = true; }
      if (rt) {
        var gi = this.cursor >= 0 ? (classic ? this.cursor : T.g(this.cursor)) : -1;
        if (gi < 0 || legal.indexOf(gi) < 0) { this.cursor = this.startCursor(Ex, legal); }
      } else { this.cursor = -1; }
      var cg = this.cursor >= 0 ? (classic ? this.cursor : T.g(this.cursor)) : -1;
      var dest = rt && G.opts.hints && cg >= 0 && this.onBoard ? T.sendTo(Ex, cg) : [];
      syncBoard(this.board, Ex, { cursor: this.onBoard ? this.cursor : -1, hints: !!G.opts.hints, live: !this.built, dest: dest });
      this.built = false;
      this.board.classList.toggle('is-think', !!AI);
      /* plates */
      var cnt = T.count3(Ex);
      MARKS.forEach(function (m) {
        var P = self.plates[m], k = kindOf(m), turn = !Ex.winner && Ex.turn === m && s.k !== 'over';
        P.el.className = 'ut-plate ut-plate--' + m.toLowerCase() + (turn ? ' is-turn' : '') + (AI && AI.side === m ? ' is-think' : '') +
          (k === 'phone' && seat(m).pid && !online(seat(m).pid) ? ' is-offline' : '');
        P.name.textContent = (k === 'phone' && seat(m).pid === hostId() ? '★ ' : '') + sideName(m, true);
        P.sub.textContent = (k === 'phone' ? L('телефон', 'phone') : (k === 'remote' ? L('пульт', 'remote') : T.levelName(k))) + (AI && AI.side === m ? L(' · думает…', ' · thinking…') : '');
        P.cnt.textContent = classic ? '' : L('полей: ', 'boards: ') + cnt[m];
        P.cnt.hidden = classic;
        P.wins.textContent = String(G.score[ident(m)] || 0);
      });
      /* status */
      var who = Ex.winner ? (Ex.winner === 'D' ? L('Ничья!', 'A draw!') : L('Победа: ', 'The winner: ') + sideName(Ex.winner)) : L('Ходит ', 'To move: ') + sideName(Ex.turn, true) + ' · ' + Ex.turn;
      this.stTitle.textContent = who;
      var st = '';
      if (!Ex.winner) {
        st = whereText(Ex);
        if (G.undo) { st = sideName(G.undo.by) + L(' просит отменить ход.', ' asks to undo a move.'); }
        else if (rt && G.opts.hints && dest.length && !classic) { st += ' ' + (dest.length > 1 ? L('Эта клетка даст сопернику свободный ход.', 'This cell gives the other player a free move.') : L('Эта клетка отправит соперника в поле: ', 'This cell sends the other player to: ') + T.boardName(dest[0]) + '.'); }
        else if (G.last && G.last.how === 'timer') { st += ' ' + L('(время вышло)', '(time ran out)'); }
      } else if (Ex.end) { st = endWhy(Ex) + '.'; }
      else if (Ex.winner !== 'D') { st = classic ? L('Три в ряд!', 'Three in a row!') : L('Три поля в ряд!', 'Three boards in a row!'); }
      this.stText.textContent = st;
      this.tBox.hidden = !(G.endsAt && !Ex.winner);
      /* the banner at the start */
      var showBan = s.k === 'start';
      this.banner.classList.toggle('is-on', showBan);
      if (showBan && this.banner.n !== s.n) {
        this.banner.n = s.n;
        TV.clear(this.banner);
        A.markEl(Ex.first, 'ut-banner-mark', this.banner);
        el('div', 'ut-banner-title', L('Первым ходит ', 'First to move: ') + sideName(Ex.first), this.banner);
        el('div', 'ut-banner-sub', classic ? L('Три в ряд — победа', 'Three in a row wins') : L('Твоя клетка — поле соперника', 'Your cell picks the other player\'s board'), this.banner);
      }
      /* buttons */
      var l = [], us = A.party.undoState();
      if (us && us.agree) { l.push(['agree', L('Согласиться на отмену', 'Agree to undo'), function () { A.party.agreeUndo(us.agree); }, true]); l.push(['refuse', L('Не отменять', 'No undo'), function () { A.party.declineUndo(us.agree); }]); }
      if (us && us.ask && !(G.undo && G.undo.by === us.ask)) { l.push(['undo', L('Отменить ход', 'Undo move'), function () { A.party.askUndo(us.ask); }]); }
      if (s.k === 'start' || s.k === 'over') { l.push(['next', L('Дальше', 'Next'), function () { A.party.next(); }, !l.length]); }
      if (G.endsAt && !Ex.winner) { l.push(['more', L('+30 с', '+30 s'), function () { A.party.extend(30); }]); }
      l.push(['menu', L('Меню', 'Menu'), function () { self.menu(); }]);
      this.controls(l);
      this.paintHist(Ex);
      this.paintAnn();
      this.fixFocus();
      this.tickPaint();
    },
    paintHist: function (Ex) {
      var key = Ex.moves.join(',') + '|' + Ex.cells;
      if (key === this.histKey) { return; }
      this.histKey = key;
      TV.clear(this.hist);
      var from = Math.max(0, Ex.moves.length - 9);
      for (var k = Ex.moves.length - 1; k >= from; k--) {
        var g = Ex.moves[k], m = T.moverOf(Ex, k), row = el('div', 'ut-hrow' + (k === Ex.moves.length - 1 ? ' is-last' : '') + (Ex.cells.charAt(g) !== m || (Ex.inf && !this.stillThere(Ex, k)) ? ' is-gone' : ''), null, this.hist);
        el('span', 'ut-hrow-n', String(k + 1), row);
        A.markEl(m, 'ut-hrow-mark', row);
        el('span', 'ut-hrow-c', T.coord(Ex, g) + (Ex.mode === 'classic' ? '' : ' · ' + T.boardName(T.boardOf(Ex, g))), row);
      }
      if (!Ex.moves.length) { el('div', 'ut-hist-empty', L('Пока ни одного', 'None yet'), this.hist); }
    },
    /* infinite: is move k's mark still on the board (and not a later mark in the same cell) */
    stillThere: function (Ex, k) {
      var g = Ex.moves[k];
      for (var j = k + 1; j < Ex.moves.length; j++) { if (Ex.moves[j] === g) { return false; } }
      return Ex.cells.charAt(g) === T.moverOf(Ex, k);
    },
    startCursor: function (Ex, legal) {
      if (!legal.length) { return -1; }
      var classic = Ex.mode === 'classic', pref = [4, 0, 2, 6, 8, 1, 3, 5, 7], bs = T.allowed(Ex);
      var b = bs.indexOf(4) >= 0 ? 4 : bs[0];
      for (var k = 0; k < pref.length; k++) { var g = classic ? pref[k] : b * 9 + pref[k]; if (legal.indexOf(g) >= 0) { return classic ? g : T.rc(g); } }
      return classic ? legal[0] : T.rc(legal[0]);
    },
    /* move the cursor: to the nearest allowed free cell in that direction (the same row / column first); false at the
       edge (the kit then moves the focus to the buttons) */
    step: function (dx, dy) {
      var Ex = E(), classic = Ex.mode === 'classic', n = classic ? 3 : 9, legal = T.legal(Ex), ok = {}, i;
      for (i = 0; i < legal.length; i++) { ok[classic ? legal[i] : T.rc(legal[i])] = 1; }
      var r0 = Math.floor(this.cursor / n), c0 = this.cursor % n, best = -1, bd = Infinity;
      for (i = 0; i < n * n; i++) {
        if (!ok[i] || i === this.cursor) { continue; }
        var r = Math.floor(i / n), c = i % n, along = dx ? (c - c0) * dx : (r - r0) * dy, across = dx ? Math.abs(r - r0) : Math.abs(c - c0);
        if (along <= 0) { continue; }
        var d = along + across * 2.5;
        if (d < bd) { bd = d; best = i; }
      }
      if (best < 0) { return false; }
      this.cursor = best;
      TV.sfx('move');
      this.paint();
      return true;
    },
    place: function () {
      var Ex = E();
      if (!this.remoteTurn() || this.cursor < 0) { return; }
      var g = Ex.mode === 'classic' ? this.cursor : T.g(this.cursor);
      if (!A.party.remoteMove(g)) { TV.sfx('bad'); }
    },
    /* the Magic Remote's pointer (or a click): place at the cell under it */
    pick: function (e) {
      var t = e.target;
      while (t && t !== this.board && !(t.getAttribute && t.hasAttribute('data-i'))) { t = t.parentNode; }
      if (!t || t === this.board || !this.remoteTurn()) { return; }
      var i = +t.getAttribute('data-i'), Ex = E(), g = Ex.mode === 'classic' ? i : T.g(i);
      if (T.legal(Ex).indexOf(g) < 0) { TV.sfx('bad'); TV.toast(L('Сюда нельзя — ходи в подсвеченное поле', 'Not there — play in the lit board')); return; }
      this.cursor = i; this.onBoard = true;
      this.place();
    },
    paintAnn: function () {
      var a = G.ann, show = a && a.until > now();
      this.annEl.classList.toggle('is-on', !!show);
      if (show && this.annEl.n !== a.n) {
        this.annEl.n = a.n;
        TV.clear(this.annEl);
        el('div', 'ut-ann-title', a.title, this.annEl);
        if (a.text) { el('div', 'ut-ann-text', a.text, this.annEl); }
      }
    },
    paintReacts: function () {
      if (!this.reactEl || !this.reactEl.parentNode) { return; }
      var t = now(), live = reacts.filter(function (r) { return t - r.at < 3500; }), self = this;
      if (live.length === (this.reactN || 0) && live.length === 0) { return; }
      this.reactN = live.length;
      TV.clear(this.reactEl);
      live.forEach(function (r) {
        var b = el('div', 'ut-react', [el('b', '', r.text), ' ' + r.who], self.reactEl);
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
      if (this.thinkShown !== !!AI) { this.thinkShown = !!AI; this.paint(); return; }
      /* infinite, below «high»: the frame of the mark that vanishes blinks from here (no endless animation) */
      if (this.board && this.board.classList.contains('is-inf')) {
        var bl = Gfx.level() !== 'high' && Math.floor(now() / 500) % 2 === 1;
        if (this.board.classList.contains('is-blink') !== bl) { this.board.classList.toggle('is-blink', bl); }
      }
      if (this.tBox && !this.tBox.hidden) {
        var lft = A.party.left(), total = G.total || 30000, sec = Math.ceil(lft / 1000);
        if (this.tNum.textContent !== String(sec) && sec <= 5 && sec > 0 && !G.paused) { A.cue('tick'); }
        if (this.tNum.textContent !== String(sec)) { this.tNum.textContent = String(sec); }
        this.tNum.classList.toggle('is-urgent', lft < 6000);
        this.tBar.style.setProperty('--p', Math.max(0, Math.min(1, lft / total)));
        this.tBar.classList.toggle('is-urgent', lft < 6000);
      }
    },
    menu: function () {
      var self = this, wasPaused = G.paused;
      A.party.pause();
      var btns = [{ label: L('Продолжить', 'Continue'), primary: true, onPick: function () { if (!wasPaused) { A.party.resume(); } } }];
      if (G.endsAt) { btns.push({ label: L('+30 секунд', '+30 seconds'), onPick: function () { A.party.extend(30); if (!wasPaused) { A.party.resume(); } } }); }
      btns.push({ label: L('Правила', 'Rules'), onPick: function () { self.resumeOnShow = !wasPaused; TV.go('howto'); } });
      if (room && present().some(function (e) { return sideOf(e.id); })) { btns.push({ label: L('Исключить игрока', 'Remove a player'), onPick: function () { self.resumeOnShow = !wasPaused; TV.go('kick'); } }); }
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
          /* off the right or the bottom edge: to the buttons */
          this.onBoard = false;
          if (this.ctrl.firstChild) { TV.focus(this.ctrl.firstChild); }
          this.paint();
          return true;
        }
        if (key === TV.KEY.OK) { this.place(); return true; }
      } else if (this.remoteTurn() && f && this.ctrl.contains(f) && (key === TV.KEY.LEFT || (key === TV.KEY.UP && f === this.ctrl.firstChild))) {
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
      el('p', 'tv-lead', L('Исключённый игрок проигрывает партию, победа достаётся сопернику. Телефон вернётся на экран входа.', 'A removed player loses the game and the other side wins. Their phone goes back to the join screen.'), ui.body);
      var grid = el('div', 'ut-kick tv-mt-2', null, ui.body);
      var list = G ? present().filter(function (e) { return sideOf(e.id); }).map(function (e) { return e.id; }) : [];
      list.forEach(function (id, i) {
        var c = el('div', 'ut-pchip', null, grid);
        c.setAttribute('data-focus', '');
        c.setAttribute('data-id', 'k-' + i);
        if (!i) { c.setAttribute('data-autofocus', ''); }
        el('span', 'ut-pchip-n', sideOf(id), c);
        el('span', 'ut-pchip-name', nm(id), c);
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
      var self = this, Ex = E(), w = Ex.winner, classic = Ex.mode === 'classic';
      root.classList.add('ut-final-screen');
      var ui = TV.layout(root, { title: A.title(), sub: L('Итоги', 'Results'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var wrap = el('div', 'ut-final', null, ui.body);
      var lft = el('div', 'ut-final-left', null, wrap);
      var ban = el('div', 'ut-panel ut-winner tv-anim-pop' + (w === 'D' ? ' is-draw' : ' is-' + String(w).toLowerCase()), null, lft);
      if (w === 'X' || w === 'O') { A.markEl(w, 'ut-winner-mark', ban); } else { var dm = el('div', 'ut-winner-marks', null, ban); A.markEl('X', 'ut-winner-mark', dm); A.markEl('O', 'ut-winner-mark', dm); }
      el('div', 'tv-eyebrow', w === 'D' ? (Ex.end ? endWhy(Ex) : L('Никто не собрал три в ряд', 'Nobody got three in a row')) : (Ex.quit ? L('Соперник покинул партию', 'The other player left') : Ex.end ? endWhy(Ex) : (classic ? L('Три в ряд', 'Three in a row') : L('Три поля в ряд', 'Three boards in a row'))), ban);
      el('div', 'ut-winner-name', w === 'D' ? L('Ничья', 'A draw') : sideName(w), ban);
      var cnt = T.count3(Ex);
      el('div', 'ut-winner-sub', L('Партия ', 'Game ') + G.games + L(' · ходов: ', ' · moves: ') + Ex.moves.length + (classic ? '' : L(' · поля: ', ' · boards: ') + 'X ' + cnt.X + ' · O ' + cnt.O), ban);
      var row = el('div', 'tv-row ut-final-btns', null, lft);
      row.appendChild(TV.button(L('Реванш', 'Rematch'), function () { if (A.party.rematch()) { TV.home(); TV.go('game'); } else { TV.home(); TV.go('lobby'); } }, 'tv-btn--primary', { id: 'again', autofocus: true }));
      row.appendChild(TV.button(L('Кто играет', 'Sides'), function () { A.party.backToLobby(); TV.home(); TV.go('lobby'); }, '', { id: 'lobby' }));
      row.appendChild(TV.button(L('В меню', 'Menu'), function () { self.leave(); }, '', { id: 'menu' }));
      var voters = MARKS.map(function (m) { return seat(m).kind === 'phone' ? seat(m).pid : null; }).filter(function (p) { return p && G.players[p] && !G.players[p].gone; });
      var nv = room && voters.length && room.voteButtons ? room.voteButtons([row.children[0], row.children[1], row.children[2]], { key: 'final' + G.games + ':' + Date.now(), players: voters }) : null;
      if (nv) { el('div', 'ut-vote', [nv.badge()], lft); }
      el('div', 'ut-final-note', L('В реванше первым ходит ', 'In the rematch the first move goes to ') + T.other(G.first || 'X') + ' · ' + sideName(T.other(G.first || 'X')) + '.', lft);
      var right = el('div', 'ut-final-right', null, wrap);
      var sc = el('div', 'ut-panel ut-score', null, right);
      el('div', 'tv-eyebrow', L('Счёт вечера', 'Tonight\'s score'), sc);
      var line = el('div', 'ut-score-line', null, sc);
      MARKS.forEach(function (m, k) {
        var c = el('div', 'ut-score-side' + (w === m ? ' is-won' : ''), null, line);
        A.markEl(m, 'ut-score-mark', c);
        el('div', 'ut-score-name', sideName(m, true), c);
        el('div', 'ut-score-n', String(G.score[ident(m)] || 0), c);
        if (!k) { el('div', 'ut-score-colon', ':', line); }
      });
      el('div', 'ut-score-draws', L('Ничьих: ', 'Draws: ') + (G.draws || 0), sc);
      var fb = el('div', 'ut-final-board', null, right);
      var b = boardEl(fb, classic, 'is-mini');
      syncBoard(b, Ex, { cursor: -1, hints: false, live: false, allowed: [] });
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
