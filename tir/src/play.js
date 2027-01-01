/* «Тир» / Shooting Gallery — the game with phones: the room on the party hub, the lobby (1–4 shooters, a warm-up with
   the crosshairs on screen, spectators, the host), the rounds (intro with the safety catch on -> the round -> its
   results), the final podium, the phone views and the TV screens: lobby, the gallery, kick, final. Each phone sends
   its crosshair ~30 times a second (party 1.8 `aim` view); the TV draws every crosshair a little in the past,
   interpolated (Tir.Track), and judges a shot against where the targets were Tir.LAG ms before it arrived. */
(function () {
  'use strict';
  var A = Tr, T = Tir, el = TV.el;
  var room = null, G = null, hubStatus = 'connected', role = null;
  var SESSION = Math.random().toString(36).slice(2, 7);   /* view ids never repeat across TV restarts */
  var cur = {}, seq = 0, reacts = [], reactAt = {};
  var INTRO_MS = 4200, REND_MS = 8000, MAX = 4, REMOTE = 'tv';
  var COLORS = ['#e5484d', '#3b82f6', '#1fa85c', '#f6b90b', '#a855f7'];
  var CNAMES = [['красный', 'red'], ['синий', 'blue'], ['зелёный', 'green'], ['жёлтый', 'yellow'], ['фиолетовый', 'purple']];
  var K = A.K;

  function now() { return Date.now(); }
  function save() { if (G) { TV.store.set('party', G); } }
  function fresh(code) { return { code: code, phase: 'lobby', players: {}, order: [], started: false, games: 0, hist: [], tot: {}, colors: {} }; }
  function E() { return G.E; }

  A.party = {
    state: function () { return G; },
    room: function () { return room; },
    inGame: function () { return !!(G && G.started && G.phase === 'game'); },
    count: function () { return G ? players().length : 0; },
    resumable: function () { var g = TV.store.get('party', null); return g && g.started && g.phase === 'game' ? g : null; },
    cur: function () { return cur; },
    repaint: function () { for (var i = 0; i < listeners.length; i++) { listeners[i](); } pushAll(); }
  };

  /* ---------------------------------------------------------------- players */
  function entries() { var out = [], i; if (!G) { return out; } for (i = 0; i < G.order.length; i++) { if (G.players[G.order[i]]) { out.push(G.players[G.order[i]]); } } return out; }
  function present() { return entries().filter(function (e) { return !e.gone; }); }
  function hostId() { return role && role.id() && G && G.players[role.id()] && !G.players[role.id()].gone ? role.id() : null; }
  function players() { return present().filter(function (e) { return !e.watch; }); }
  function nm(id) { if (id === REMOTE) { return L('Пульт', 'Remote'); } return G && G.players[id] ? G.players[id].name : '?'; }
  function seated(id) { return !!(G && G.E && G.E.seats.indexOf(id) >= 0); }
  function online(id) { if (id === REMOTE) { return true; } var p = room && room.player(id); return !!(p && p.online); }
  function spectators() { return present().filter(function (e) { return G.started ? !seated(e.id) : e.watch; }).map(function (e) { return e.id; }); }
  function color(id) { var c = G && G.colors[id]; return COLORS[c === undefined ? 4 : c]; }
  function colorName(id) { var c = G && G.colors[id]; return L(CNAMES[c === undefined ? 4 : c][0], CNAMES[c === undefined ? 4 : c][1]); }
  /* a free colour for a new shooter: the first of red, blue, green, yellow nobody present has */
  function giveColor(id) {
    if (id === REMOTE) { G.colors[id] = 4; return; }
    if (G.colors[id] !== undefined && G.colors[id] < 4) {
      var mine = G.colors[id], clash = present().some(function (e) { return e.id !== id && !e.watch && G.colors[e.id] === mine; });
      if (!clash) { return; }
    }
    var used = {};
    present().forEach(function (e) { if (e.id !== id && !e.watch && G.colors[e.id] !== undefined) { used[G.colors[e.id]] = 1; } });
    for (var i = 0; i < 4; i++) { if (!used[i]) { G.colors[id] = i; return; } }
    G.colors[id] = 4;
  }
  function ensure(hp) {
    var e = G.players[hp.id];
    if (!e) {
      e = G.players[hp.id] = { id: hp.id, name: hp.name, gone: false, watch: !!(G.started && G.phase !== 'lobby') || players().length >= MAX };
      G.order.push(hp.id);
    }
    e.name = hp.name; e.gone = false;
    if (!e.watch) { giveColor(hp.id); }
    return e;
  }
  function drop(id) { delete G.players[id]; var i = G.order.indexOf(id); if (i >= 0) { G.order.splice(i, 1); } }

  /* ------------------------------------------------------------- the clock */
  /* round time (ms): runs only during a round step and stops while paused; kept in G so a TV restart continues */
  function roundTime() { var c = G && G.clock; if (!c) { return 0; } return c.run ? c.el + (now() - c.at) : c.el; }
  function clockRun(on) {
    var c = G.clock;
    if (on && !c.run) { c.at = now(); c.run = true; }
    if (!on && c.run) { c.el += now() - c.at; c.run = false; }
  }
  function stepAge() { return G && G.step ? (G.paused ? G.step.pausedAge : now() - G.step.t0) : 0; }

  /* -------------------------------------------------------------- the flow */
  function setStep(k, data) {
    var s = data || {};
    s.k = k;
    G.stepSeq = (G.stepSeq || 0) + 1;
    s.n = G.stepSeq;
    s.t0 = now();
    G.step = s;
    changed();
  }
  function stat(key, add, max) {
    var s = TV.store.get('stats', {}) || {};
    if (max) { s[key] = Math.max(s[key] || 0, add); } else { s[key] = (s[key] || 0) + (add === undefined ? 1 : add); }
    TV.store.set('stats', s);
  }
  function tot(pid) { G.tot = G.tot || {}; return (G.tot[pid] = G.tot[pid] || { games: 0, wins: 0, pts: 0, shots: 0, hits: 0 }); }

  function startGame(ids) {
    var list = ids || players().map(function (e) { return e.id; });
    if (A.cfg.remote && list.indexOf(REMOTE) < 0) { list.push(REMOTE); }
    if (!list.length) { TV.sfx('bad'); TV.toast(L('Нужен хотя бы один стрелок с телефона', 'You need at least one shooter with a phone')); return false; }
    if (list.filter(function (p) { return p !== REMOTE; }).length > MAX) { TV.sfx('bad'); TV.toast(L('Стреляют до четырёх — остальные смотрят', 'Up to four shooters — the rest can watch')); return false; }
    if (role) { role.close(); }
    closeVote();
    list.forEach(giveColor);
    G.started = true; G.phase = 'game';
    G.opts = JSON.parse(JSON.stringify(A.cfg));
    G.E = T.newGame(list, { rounds: G.opts.rounds, secs: G.opts.secs, clip: G.opts.reload ? 6 : 0 }, SESSION + ':' + now());
    G.games = (G.games || 0) + 1;
    G.paused = false;
    cur = {};
    startRound(0);
    return true;
  }
  A.party.start = function () { return startGame(); };
  A.party.rematch = function () {
    var ids = G && G.E ? G.E.seats.filter(function (p) { return p === REMOTE || (G.players[p] && !G.players[p].gone); }) : [];
    if (ids.filter(function (p) { return p !== REMOTE; }).length && startGame(ids)) { return true; }
    A.party.backToLobby();
    return false;
  };
  function startRound(k) {
    var Ex = E();
    T.startRound(Ex, k);
    G.clock = { el: 0, at: now(), run: false };
    G.ammo = {}; G.reloadAt = {}; G.flash = {}; G.last = {}; G.shots = [];
    Ex.seats.forEach(function (p) { G.ammo[p] = Ex.opts.clip; });
    setStep('intro');
    A.cue('bell');
  }
  function beginRound() {
    clockRun(true);
    setStep('round');
    A.cue('go');
  }
  function endRound() {
    var Ex = E();
    clockRun(false);
    var st = T.standings(Ex, Ex.round);
    setStep('rend', { best: st.length && st[0].score > 0 ? st[0].id : null });
    A.cue('whistle');
  }
  function afterRound() {
    var Ex = E();
    if (Ex.round + 1 < Ex.scenes.length) { startRound(Ex.round + 1); } else { finish(); }
  }
  /* the remote's «Next»: skips the intro's countdown or the round's results */
  function next() {
    var s = G && G.step;
    if (!s || G.phase !== 'game' || G.paused) { return; }
    if (s.k === 'intro') { beginRound(); return; }
    if (s.k === 'rend') { afterRound(); }
  }
  A.party.next = next;
  function finish() {
    var Ex = E(), w = T.winners(Ex);
    closeVote();
    if (G.clock) { clockRun(false); }
    G.phase = 'end';
    Ex.seats.forEach(function (p) {
      var t = tot(p), s = Ex.stat[p];
      t.games++; t.pts += s.score; t.shots += s.shots; t.hits += s.hits;
      if (w.indexOf(p) >= 0) { t.wins++; }
      stat('best', s.score, true);
    });
    G.hist.push({ no: G.games, winners: w, seats: Ex.seats.slice(), at: now() });
    if (G.hist.length > 30) { G.hist.shift(); }
    stat('games');
    A.cue('win');
    cur = {};
    changed();
  }
  A.party.finish = finish;

  /* ------------------------------------------------------------------ shots */
  function fire(pid, x, y) {
    var Ex = E(), s = G.step;
    if (!Ex || !s || s.k !== 'round' || G.paused || !seated(pid)) { return null; }
    x = T.clamp(+x || 0, 0, T.W); y = T.clamp(+y || 0, 0, T.H);
    if (Ex.opts.clip) {
      if (G.reloadAt[pid] && now() < G.reloadAt[pid]) { return null; }
      G.ammo[pid] = Math.max(0, (G.ammo[pid] === undefined ? Ex.opts.clip : G.ammo[pid]) - 1);
    }
    var t = Math.max(0, roundTime() - T.LAG), r = T.shoot(Ex, pid, x, y, t);
    if (!r) { return null; }
    stat('shots');
    if (r.res === 'hit' || r.res === 'gold') { stat('hits'); }
    var f = G.flash[pid] = { n: ((G.flash[pid] && G.flash[pid].n) || 0) + 1, kind: r.res, text: '' };
    if (r.res === 'miss') { f.text = L('Мимо', 'Miss'); }
    else if (r.res === 'bad') { f.text = T.fmt(r.pts) + ' · ' + T.kindName(r.tg.kind); }
    else { f.text = '+' + T.fmt(r.pts) + (r.mult > 1 ? ' ×' + r.mult : ''); }
    G.last[pid] = r.res;
    if (GAME.shot) { GAME.shot(pid, x, y, r); }
    pushOne(pid);
    if (r.res !== 'miss' && r.res !== 'bad' && r.streak % 3 === 0 && r.streak <= 12) { A.cue('combo'); }
    return r;
  }
  A.party.fire = fire;
  function reload(pid) {
    var Ex = E();
    if (!Ex || !Ex.opts.clip || !seated(pid)) { return; }
    G.reloadAt[pid] = now() + T.DEFAULTS.reloadMs;
    A.cue('reload');
    if (GAME.reloading) { GAME.reloading(pid); }
    TV.after(T.DEFAULTS.reloadMs + 20, function () { if (G && G.ammo && G.reloadAt[pid] && now() >= G.reloadAt[pid]) { G.ammo[pid] = Ex.opts.clip; G.reloadAt[pid] = 0; if (GAME.hud) { GAME.hud(); } } });
  }

  /* ------------------------------------------------------------------ aim */
  /* one track per player: positions arrive with the TV's own clock; the gallery draws them with Track.at() */
  var tracks = {}, modes = {};
  function track(pid) { return tracks[pid] || (tracks[pid] = new T.Track(45, 40)); }
  function aimAt(pid, x, y) {
    if (!G || !G.players[pid]) { return; }
    var tr = track(pid);
    x = T.clamp(+x || 0, 0, T.W); y = T.clamp(+y || 0, 0, T.H);
    if (!tr.s.length) { tr.jump(x, y, now()); } else { tr.push(x, y, now()); }
    tr.seen = now();
  }
  A.party.aim = aimAt;
  A.party.track = track;
  A.party.modes = function () { return modes; };

  /* ------------------------------------------------------------------ phones */
  function header() {
    var Ex = G && G.E;
    if (!Ex || !G.started || G.phase !== 'game') { return A.title(); }
    return L('Раунд ', 'Round ') + (Ex.round + 1) + '/' + Ex.scenes.length + ' · ' + T.sceneName(Ex.scenes[Ex.round]);
  }
  function choiceView(kind, title, text, options, meta, repeat) {
    var v = { type: 'choice', title: title, text: text, options: options };
    if (repeat) { v.repeat = true; }
    return { view: v, kind: kind, meta: meta || {} };
  }
  function msg(title, text, state, icon) { return { view: { type: 'message', title: title, text: text, state: state || 'neutral', icon: icon || '' }, kind: 'msg' }; }
  function aimView(pid, extra) {
    var v = { type: 'aim', repeat: true, color: color(pid), aspect: +(T.W / T.H).toFixed(4), button: L('Огонь!', 'Fire!'), fire_ms: 140 };
    if (A.cfg.pad || (G.opts && G.opts.pad)) { v.mode = 'pad'; }
    for (var k in extra) { if (extra.hasOwnProperty(k) && extra[k] !== undefined && extra[k] !== null) { v[k] = extra[k]; } }
    return v;
  }
  function placeOf(pid, round) {
    var st = T.standings(E(), round);
    for (var i = 0; i < st.length; i++) { if (st[i].id === pid) { return st[i].place; } }
    return 0;
  }
  function placeWord(n) { return L(n + '-е место', ['', '1st', '2nd', '3rd', '4th', '5th'][n] + ' place'); }
  function roundView(pid) {
    var Ex = E(), s = G.step, st = Ex.stat[pid], f = G.flash[pid];
    var sc = Ex.scenes[Ex.round];
    var note = st.streak >= 3 ? L('Серия ', 'Streak ') + st.streak + ' · ×' + T.mult(st.streak) : (st.streak ? L('Попаданий подряд: ', 'Hits in a row: ') + st.streak : L('Серия с 3 попаданий — очки ×2', 'Hit 3 in a row for ×2'));
    var v = aimView(pid, {
      title: L('Раунд ', 'Round ') + (Ex.round + 1) + ' · ' + T.sceneName(sc), text: T.sceneRule(sc), note: note,
      clip: Ex.opts.clip || null, reload_ms: T.DEFAULTS.reloadMs,
      flash: f ? { n: f.n, kind: f.kind, text: f.text } : null
    });
    if (s.k === 'intro') { v.safe = true; v.safe_text = L('Приготовься… наведи прицел', 'Get ready… find your crosshair'); }
    if (G.paused) { v.locked = true; v.lock_text = L('Пауза на телевизоре', 'Paused on the TV'); }
    return { view: v, kind: 'round', sid: 'r' + G.games + '-' + Ex.round + '-' + pid };
  }
  function rendView(pid) {
    var Ex = E(), r = Ex.rs[Ex.round][pid] || {}, st = Ex.stat[pid], last = Ex.round + 1 >= Ex.scenes.length, pl = placeOf(pid, Ex.round);
    var text = L('За раунд: ', 'This round: ') + T.fmt(r.score || 0) + L(' очк.', ' pts') + ' · ' + (r.hits || 0) + '/' + (r.shots || 0) +
      (r.best >= 3 ? L(' · серия ', ' · streak ') + r.best : '') + (r.pen ? L(' · штраф ', ' · penalties ') + r.pen : '') + '\n' +
      L('Всего: ', 'Total: ') + T.fmt(st.score) + ' · ' + placeWord(placeOf(pid)) + '\n' + (last ? L('Сейчас — итоги.', 'The results are next.') : L('Следующий раунд: ', 'Next round: ') + T.sceneName(Ex.scenes[Ex.round + 1]) + '.');
    return msg(pl === 1 && (r.score || 0) > 0 ? L('Лучший в раунде!', 'Best this round!') : L('Раунд окончен', 'Round over'), text, pl === 1 && (r.score || 0) > 0 ? 'good' : 'neutral', pl === 1 ? '★' : String(pl || ''));
  }
  var REACT = [['bang', 'Бах!', 'Bang!'], ['wow', 'Ого!', 'Wow!'], ['miss', 'Мазила!', 'Missed!'], ['go', 'Давай!', 'Come on!'], ['lol', 'Ха-ха', 'Ha-ha'], ['duck', 'Кря!', 'Quack!']];
  A.REACT = REACT;
  function spectatorView() {
    var Ex = E(), s = G.step || {}, t;
    var top = T.standings(Ex)[0];
    t = header() + '. ' + (top && top.score ? L('Лидер: ', 'Leader: ') + nm(top.id) + ' — ' + T.fmt(top.score) + '. ' : '');
    var opts = REACT.map(function (r) { return { id: 'r:' + r[0], text: L(r[1], r[2]), color: 'gray' }; });
    return choiceView('spect', L('Ты зритель', 'You\'re a spectator'), t + L('Реакции летят на экран.', 'Reactions fly onto the screen.'), opts, {}, true);
  }
  function hostLobbyView() {
    var opts = A.ROWS.map(function (k) { return { id: 'set:' + k, text: A.rowShort(k), color: 'gray' }; });
    opts.push({ id: 'start', text: L('Начать игру', 'Start game'), color: 'green' });
    return choiceView('host', L('Ты ведущий', 'You are the host'), L('Ты настраиваешь партию и стреляешь сам. Стрелков: ', 'You set up the game and shoot too. Shooters: ') + players().length + ' / 4', opts, {});
  }
  function lobbyView(pid) {
    var e = G.players[pid];
    if (e.watch) {
      return choiceView('lobby', L('Ты зритель', 'You\'re a spectator'), L('Смотришь со стороны. ', 'Watching from the side. ') + A.optsSummary(),
        [{ id: 'play', text: L('Хочу стрелять', 'I want to shoot'), color: 'green' }], {});
    }
    var v = aimView(pid, {
      title: L('Разминка · твой цвет: ', 'Warm-up · your colour: ') + colorName(pid),
      text: L('Поводи прицелом — он уже на экране. Игру начинает телевизор или ведущий.', 'Move your crosshair — it\'s on the screen already. The TV or the host starts the game.'),
      note: A.optsSummary(), actions: [{ id: 'watch', text: L('Только смотреть', 'Just watch') }]
    });
    return { view: v, kind: 'lobby', sid: 'l' + (G.games || 0) + '-' + pid + '-' + (G.colors[pid] || 0) };
  }
  function viewFor(pid) {
    var e = G.players[pid];
    if (!G.started || G.phase === 'lobby') {
      if (role && role.isOpen() && role.id() === pid && !e.watch) { return hostLobbyView(); }
      return lobbyView(pid);
    }
    var Ex = E();
    if (G.phase === 'end') {
      var w = T.winners(Ex), sc = T.standings(Ex);
      if (!seated(pid)) { return msg(L('Игра окончена', 'The game is over'), w.length ? L('Лучший стрелок: ', 'The best shot: ') + w.map(nm).join(', ') + '.' : '', 'neutral', '★'); }
      var st = Ex.stat[pid], pl = placeOf(pid), won = w.indexOf(pid) >= 0;
      var line = L('Очки: ', 'Score: ') + T.fmt(st.score) + ' · ' + placeWord(pl) + L(' из ', ' of ') + sc.length + '\n' + L('Попаданий ', 'Hits ') + st.hits + '/' + st.shots + L(' · точность ', ' · accuracy ') + T.accuracy(st) + '%' +
        L(' · лучшая серия ', ' · best streak ') + st.best + (st.reactN ? L(' · реакция ', ' · reaction ') + (T.reaction(st) / 1000).toFixed(2) + L(' с', ' s') : '');
      return msg(won ? L('Лучший стрелок!', 'Best shot!') : placeWord(pl), line + '\n' + L('Ещё партия — на телевизоре или здесь.', 'Another game — on the TV or here.'), won ? 'good' : 'neutral', won ? '★' : String(pl));
    }
    if (!seated(pid)) { return spectatorView(); }
    var s = G.step || {};
    if (s.k === 'rend') { return rendView(pid); }
    return roundView(pid);
  }
  function push(id, force) {
    if (!room || !G || !G.players[id] || G.players[id].gone) { return; }
    var v = viewFor(id), c = cur[id];
    v.view.header = header();
    if (G.started && G.E && seated(id) && G.phase === 'game') { v.view.score = T.fmt(G.E.stat[id].score); }
    var key = JSON.stringify(v.view);
    if (!force && c && c.key === key) { return; }
    /* a view with a stable id (the round's aim view, the warm-up) is updated in place: the pad and the clip stay */
    v.view.id = v.sid ? 'p' + SESSION + '-' + v.sid : 'p' + SESSION + '-' + (++seq);
    cur[id] = { id: v.view.id, key: key, kind: v.kind, meta: v.meta || {} };
    room.send(id, v.view);
  }
  function pushOne(id) { push(id); }
  function pushAll() { var list = present(); for (var i = 0; i < list.length; i++) { push(list[i].id); } }
  function closeVote() { if (room && room.vote && room.vote()) { room.nextVote(null); cur = {}; } }

  /* -------------------------------------------------------------------- room */
  var listeners = [];
  function changed() { save(); pushAll(); for (var i = 0; i < listeners.length; i++) { listeners[i](); } }
  A.onChange = function (fn) { listeners.push(fn); };
  function openRoom() {
    if (room) { return; }
    hubStatus = 'connected';
    if (Party.configure) { Party.configure({ lang: LANG }); }
    room = Party.host({ game: A.GAME, lang: LANG, title: A.title() }, {
      onReady: function (i) {
        var saved = TV.store.get('party', null);
        if (i.resumed && saved && saved.code === i.code && saved.players) { G = saved; }
        else {
          if (saved && saved.started && saved.phase === 'game') { TV.toast(L('Прошлая комната пропала на хабе — начинаем заново', 'The previous room disappeared from the hub — starting again'), 4000); }
          G = fresh(i.code);
        }
        G.code = i.code; G.joinUrl = i.joinUrl;
        G.hist = G.hist || []; G.tot = G.tot || {}; G.colors = G.colors || {};
        if (G.paused === undefined) { G.paused = false; }
        cur = {};
        if (room.hostRole) {
          role = room.hostRole({ host: TV.store.get('host', null),
            about: L('Ведущий меняет правила партии с телефона и начинает игру. Он тоже стреляет.', 'The host changes the game rules from their phone and starts the game. The host shoots too.'),
            none: L('Ведёт телевизор', 'The TV hosts'),
            onChange: function (id) { TV.store.set('host', id); changed(); } });
          if (!G.started) { role.open(); }
        }
        changed();
        if (G.started && G.phase !== 'lobby') { var c = TV.current(); if (c && c.name === 'lobby') { TV.go(G.phase === 'end' ? 'final' : 'game'); } }
      },
      onJoin: function (p) { if (!G) { return; } var isNew = !G.players[p.id]; ensure(p); if (isNew) { A.cue('join'); } changed(); },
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
      onAim: function (p, ev) { if (G && G.players[p.id] && ev.value && cur[p.id] && ev.view_id === cur[p.id].id) { aimAt(p.id, ev.value.x, ev.value.y); } },
      onEvent: function (p, ev) { if (G && G.players[p.id]) { onEvent(p.id, ev); } },
      onStatus: function (s) { hubStatus = s; changed(); },
      onError: function (err) {
        if (err && err.code === 'room_lost') { TV.toast(L('Комната пропала на хабе — создаём новую. Игрокам нужно войти заново.', 'The room disappeared from the hub — making a new one. Players need to join again.'), 4000); G = fresh(null); cur = {}; changed(); var c = TV.current(); if (c && c.name !== 'lobby' && c.name !== 'home') { TV.home(); TV.go('lobby'); } }
        else if (err && err.code === 'replaced') { TV.toast(L('Эта комната открыта на другом экране', 'This room is open on another screen'), 3500); }
      }
    });
  }
  function closeRoom() { if (room) { try { room.close(); } catch (e) { /* ignore */ } } room = null; G = null; cur = {}; role = null; tracks = {}; modes = {}; TV.store.remove('party'); }
  A.party.open = openRoom;
  A.party.close = closeRoom;
  A.party.role = function () { return role; };
  function leave(id, quiet) {
    if (!G.players[id]) { return; }
    if (!G.started || G.phase !== 'game' || !seated(id)) { drop(id); delete tracks[id]; if (!quiet) { changed(); } return; }
    G.players[id].gone = true;
    delete tracks[id];
    var Ex = E();
    T.remove(Ex, id);
    announce(L('Стрелок ушёл', 'A shooter left'), nm(id) + L(' выходит из игры.', ' leaves the game.'));
    if (!Ex.seats.filter(function (p) { return p !== REMOTE; }).length) { finish(); return; }
    if (!quiet) { changed(); }
  }
  function kick(id) { if (room) { room.kick(id); } leave(id); }
  A.party.kick = kick;
  function announce(title, text) { G.ann = { title: title, text: text || '', until: now() + 4000, n: (G.ann ? G.ann.n : 0) + 1 }; }

  /* ------------------------------------------------------------ phone events */
  function onEvent(pid, ev) {
    var c = cur[pid];
    if (ev.type === 'aim') { if (c && ev.view_id === c.id && ev.value) { aimAt(pid, ev.value.x, ev.value.y); } return; }   /* party.js without onAim */
    if (!c || ev.view_id !== c.id) { return; }
    var v = String(ev.value), m;
    if ((m = /^aim:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(v))) { aimAt(pid, +m[1], +m[2]); return; }   /* an older hub: positions as actions */
    if ((m = /^mode:(pad|gyro)$/.exec(v))) { modes[pid] = m[1]; if (GAME.hud) { GAME.hud(); } if (LOBBY.paintSlots) { LOBBY.paintSlots(); } return; }
    switch (c.kind) {
      case 'lobby':
        if (v === 'watch' && !G.started) { G.players[pid].watch = true; delete tracks[pid]; break; }
        if (v === 'play' && !G.started) {
          if (players().length >= MAX) { TV.toast(L('Уже 4 стрелка — больше нельзя', 'There are 4 shooters already')); return; }
          G.players[pid].watch = false; giveColor(pid); break;
        }
        if ((m = /^fire:(\d+),(\d+)$/.exec(v))) { if (LOBBY.flash) { LOBBY.flash(pid, +m[1], +m[2]); } return; }
        return;
      case 'host':
        if (!G.started && pid === hostId()) {
          if (v === 'start') { var lb = TV.current(); if (startGame() && lb && lb.name === 'lobby') { TV.go('game'); } return; }
          if (v.indexOf('set:') === 0 && A.ROWS.indexOf(v.slice(4)) >= 0) { A.rowNext(v.slice(4)); }
        }
        break;
      case 'round':
        if ((m = /^fire:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(v))) { aimAt(pid, +m[1], +m[2]); fire(pid, +m[1], +m[2]); return; }
        if (v === 'reload') { reload(pid); return; }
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
    if (!G || !G.started || G.phase !== 'game' || !G.step || G.paused) { return; }
    var s = G.step;
    if (s.k === 'intro' && now() - s.t0 >= INTRO_MS) { beginRound(); return; }
    if (s.k === 'round' && roundTime() >= E().opts.secs * 1000) { endRound(); return; }
    if (s.k === 'rend' && now() - s.t0 >= REND_MS) { afterRound(); return; }
    if (s.k === 'round' && now() - (G.savedAt || 0) > 1000) { G.savedAt = now(); save(); }
  }
  setInterval(tick, 100);
  A.party.pause = function () {
    if (!G || G.paused || !G.started || G.phase !== 'game' || !G.step) { return; }
    G.step.pausedAge = now() - G.step.t0;
    if (G.step.k === 'round') { clockRun(false); }
    G.paused = true; changed();
  };
  A.party.resume = function () {
    if (!G || !G.paused) { return; }
    G.paused = false;
    G.step.t0 = now() - (G.step.pausedAge || 0);
    if (G.step.k === 'round') { clockRun(true); }
    changed();
  };
  A.party.left = function () { return !G || !G.step || G.step.k !== 'round' ? 0 : Math.max(0, E().opts.secs * 1000 - roundTime()); };
  A.party.roundTime = roundTime;
  A.party.backToLobby = function () {
    closeVote();
    var all = entries(), i;
    for (i = 0; i < all.length; i++) { if (all[i].gone) { drop(all[i].id); } }
    G.phase = 'lobby'; G.started = false; G.E = null; G.step = null; G.paused = false; G.clock = null;
    if (role) { role.open(); }
    cur = {};
    changed();
  };

  /* ================================================================ screens */
  function joinPanel(parent, self) {
    var join = el('div', 'tr-panel tr-join', null, parent);
    el('div', 'tv-eyebrow', L('Заходите с телефонов', 'Join from your phones'), join);
    self.qr = el('div', 'tr-qr', null, join);
    self.code = el('div', 'tr-code', '····', join);
    self.url = el('div', 'tr-url', '', join);
    return join;
  }
  function paintJoin(self) {
    if (G.code && self.qr.codeShown !== G.code && G.joinUrl) { TV.clear(self.qr); self.qr.appendChild(Party.qr(G.joinUrl, 280)); self.qr.codeShown = G.code; }
    self.code.textContent = G.code || '····';
    self.url.textContent = G.joinUrl ? G.joinUrl.replace(/^https?:\/\//, '').replace(/\/\?r=.*$/, '') + L('  ·  код ', '  ·  code ') + (G.code || '') : '';
  }

  /* the crosshairs over a screen, drawn on one canvas (draw.js) by one requestAnimationFrame loop; in the gallery the
     same loop draws the targets and the effects first (the `paint` of start()). Nothing is redrawn while nothing
     moves (the lobby with idle phones). */
  function Scope(layer) { this.layer = layer; this.field = new Draw.Field(layer); this.list = []; this.pos = {}; this.raf = null; this.force = true; }
  Scope.prototype.sync = function (ids) {
    this.list = ids.slice();
    for (var k = 0; k < ids.length; k++) { Draw.warm(color(ids[k]), nm(ids[k])); }
    this.force = true;
  };
  Scope.prototype.ids = function () { return this.list.slice(); };
  /* where each crosshair is at t (into reused objects); true if any of them moved since the last drawing */
  Scope.prototype.place = function (t) {
    var moved = false;
    for (var k = 0; k < this.list.length; k++) {
      var pid = this.list[k], P = this.pos[pid] || (this.pos[pid] = { x: 0, y: 0, vis: false, idle: false, lx: -1, ly: -1, lv: false, li: false });
      if (pid === REMOTE) { remotePos(t); P.x = RM.x; P.y = RM.y; P.vis = true; }
      else { P.vis = !!track(pid).into(t, P); }
      P.idle = pid !== REMOTE && !!tracks[pid] && t - (tracks[pid].seen || 0) > 8000;
      if (P.vis !== P.lv || P.idle !== P.li || Math.abs(P.x - P.lx) > 0.05 || Math.abs(P.y - P.ly) > 0.05) { moved = true; }
    }
    return moved;
  };
  Scope.prototype.draw = function (t, paint) {
    var f = this.field;
    f.fit();
    f.clear();
    if (paint) { paint(t, f); }
    f.fx(t);
    for (var k = 0; k < this.list.length; k++) {
      var pid = this.list[k], P = this.pos[pid];
      P.lx = P.x; P.ly = P.y; P.lv = P.vis; P.li = P.idle;
      if (P.vis) { f.cross(P, color(pid), nm(pid), P.idle ? 0.45 : 1); }
    }
    this.force = false;
  };
  /* need(t): the caller has something moving (the targets of a round) */
  Scope.prototype.start = function (need, paint) {
    var self = this, raf = window.requestAnimationFrame || function (fn) { return setTimeout(function () { fn(); }, 16); };
    this.stop();
    this.force = true;
    function loop(ts) {
      self.raf = raf(loop);
      Gfx.frame(typeof ts === 'number' ? ts : now());
      /* at «min» the field is drawn at most 30 times a second */
      if (Gfx.q() === 0 && (self.odd = !self.odd)) { return; }
      var t = now(), moved = self.place(t), busy = need ? need(t) : false;
      if (moved || busy || self.force || Draw.live()) { self.draw(t, paint); }
    }
    loop();
  };
  Scope.prototype.stop = function () { if (this.raf !== null) { (window.cancelAnimationFrame || clearTimeout)(this.raf); this.raf = null; } };

  /* the remote's own crosshair: the Magic Remote pointer (mouse) or the arrows; OK fires */
  var RM = { x: T.W / 2, y: T.H / 2, tx: T.W / 2, ty: T.H / 2, t: 0, rep: 0, lastKey: 0 };
  function remotePos(t) { var dt = RM.t ? t - RM.t : 16; RM.t = t; T.follow(RM, RM.tx, RM.ty, dt, 35); return RM; }
  function remoteArrow(key) {
    var t = now();
    RM.rep = t - RM.lastKey < 220 ? RM.rep + 1 : 0;
    RM.lastKey = t;
    var step = 14 + Math.min(40, RM.rep * 4);
    if (key === TV.KEY.LEFT) { RM.tx -= step; } else if (key === TV.KEY.RIGHT) { RM.tx += step; } else if (key === TV.KEY.UP) { RM.ty -= step; } else if (key === TV.KEY.DOWN) { RM.ty += step; }
    RM.tx = T.clamp(RM.tx, 0, T.W); RM.ty = T.clamp(RM.ty, 0, T.H);
  }
  function remoteMouse(ev, layer) {
    var r = layer.getBoundingClientRect();
    if (!r.width) { return; }
    RM.tx = T.clamp((ev.clientX - r.left) / r.width * T.W, 0, T.W);
    RM.ty = T.clamp((ev.clientY - r.top) / r.height * T.H, 0, T.H);
  }
  A.party.remote = RM;

  /* -------------------------------------------------------------------- lobby */
  var LOBBY = {
    render: function (root) {
      var self = this;
      root.classList.add('tr-lobby-screen');
      var ui = TV.layout(root, { title: A.title(), sub: L('Сбор стрелков', 'Shooters gather'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('выйти', 'exit')]] });
      this.chip = el('div', 'tv-chip tr-hubchip', '', ui.right);
      var wrap = el('div', 'tr-lobby', null, ui.body);
      joinPanel(wrap, this);
      var right = el('div', 'tr-lobby-right', null, wrap);
      this.slots = el('div', 'tr-slots', null, right);
      this.grid = el('div', 'tr-lobby-grid', null, right);
      this.comp = el('p', 'tr-comp', '', right);
      var row = el('div', 'tv-row tr-lobby-btns', null, right);
      this.bStart = TV.button(L('Начать', 'Start'), function () { self.start(); }, 'tv-btn--primary', { id: 'start', autofocus: true });
      row.appendChild(this.bStart);
      row.appendChild(TV.button(L('Правила партии', 'Game rules'), function () { TV.go('options'); }, '', { id: 'opts' }));
      this.bHost = TV.button(L('Ведущий', 'Host'), function () { if (role) { role.dialog({ noneLabel: L('Без ведущего', 'No host') }); } }, '', { id: 'host' });
      row.appendChild(this.bHost);
      this.aims = el('div', 'tr-aimlayer', null, root);
      this.scope = new Scope(this.aims);
      openRoom();
      if (G && G.started && G.phase !== 'lobby') { TV.after(60, function () { if (TV.current().name === 'lobby') { TV.go(G.phase === 'end' ? 'final' : 'game'); } }); }
      this.paint();
    },
    onShow: function () { A.look(); Draw.clearFx(); Gfx.scene('lobby'); this.paint(); this.scope.start(); },
    onHide: function () { this.scope.stop(); Gfx.scene(null); },
    start: function () {
      if (!room || !G || !G.code) { TV.toast(L('Комната ещё не готова', 'The room isn\'t ready yet')); return; }
      if (startGame()) { TV.go('game'); }
    },
    /* a warm-up shot: a flash where the crosshair is */
    flash: function (pid, x, y) {
      if (TV.current().name !== 'lobby') { return; }
      Draw.put('muzzle', x * K, y * K, 0, { color: color(pid) });
      A.cue('shot');
    },
    paintSlots: function () {
      if (!this.slots) { return; }
      var pl = players(), h = hostId(), list = pl.map(function (e) { return e.id; });
      if (A.cfg.remote) { list.push(REMOTE); }
      TV.clear(this.slots);
      for (var k = 0; k < Math.max(4, list.length); k++) {
        var id = list[k], card = el('div', 'tr-slot' + (id ? ' is-in' : ''), null, this.slots);
        if (id) {
          card.style.setProperty('--pc', color(id));
          A.crossEl(color(id), card, 'tr-slot-cross');
          el('div', 'tr-slot-name', (id === h ? '★ ' : '') + nm(id), card);
          el('div', 'tr-slot-sub', id === REMOTE ? L('пульт', 'remote') : (modes[id] === 'gyro' ? L('гироскоп', 'gyro') : (modes[id] === 'pad' ? L('тачпад', 'touchpad') : colorName(id))), card);
          if (id !== REMOTE && !online(id)) { card.classList.add('is-offline'); }
        } else {
          el('div', 'tr-slot-empty', '+', card);
          el('div', 'tr-slot-sub', L('свободно', 'free'), card);
        }
      }
      this.scope.sync(pl.map(function (e) { return e.id; }));
    },
    paint: function () {
      var self = this;
      if (!G) { this.chip.textContent = L('Создаём комнату…', 'Creating the room…'); return; }
      this.chip.className = 'tv-chip tr-hubchip' + (hubStatus === 'connected' ? ' is-ok' : ' is-down');
      this.chip.textContent = hubStatus === 'connected' ? L('Хаб на связи', 'Hub online') : (hubStatus === 'reconnecting' ? L('Переподключаемся…', 'Reconnecting…') : L('Хаб не отвечает', 'The hub isn\'t responding'));
      paintJoin(this);
      var list = present(), pl = players(), n = pl.length, h = hostId();
      this.paintSlots();
      var f = TV.focused(), fid = f && f.getAttribute('data-id');
      TV.clear(this.grid);
      list.forEach(function (e) {
        var c = el('div', 'tr-pchip' + (online(e.id) ? '' : ' is-offline') + (e.watch ? ' is-watch' : '') + (e.id === h ? ' is-host' : ''), null, self.grid);
        c.setAttribute('data-focus', '');
        c.setAttribute('data-id', 'p-' + e.id);
        var dot = el('span', 'tr-pchip-dot', e.id === h ? '★' : (e.watch ? '◎' : ''), c);
        if (!e.watch) { dot.style.background = color(e.id); }
        el('span', 'tr-pchip-name', e.name, c);
        if (e.watch || e.id === h) { el('span', 'tr-pchip-tag', e.watch ? L('зритель', 'watching') : L('ведущий', 'host'), c); }
        c.addEventListener('click', function () {
          TV.dialog({ title: e.name, text: L('Что сделать с игроком?', 'What should happen to this player?'),
                      buttons: [{ label: L('Ничего', 'Nothing'), primary: true },
                                { label: e.watch ? L('Пусть стреляет', 'Let them shoot') : L('Сделать зрителем', 'Make a spectator'), onPick: function () { if (e.watch && players().length >= MAX) { TV.toast(L('Уже 4 стрелка', 'There are 4 shooters already')); return; } e.watch = !e.watch; if (!e.watch) { giveColor(e.id); } changed(); } },
                                { label: L('Исключить', 'Remove'), onPick: function () { kick(e.id); } }] });
        });
      });
      if (!list.length) { el('p', 'tv-lead', L('Наведите камеру телефона на QR-код или откройте адрес и введите код комнаты.', 'Point your phone camera at the QR code, or open the address and enter the room code.'), this.grid); }
      this.comp.textContent = (n < 1 ? L('Нужен хотя бы один стрелок. ', 'You need at least one shooter. ') : (n === 2 && !A.cfg.remote ? L('Дуэль! ', 'A duel! ') : '')) + A.optsSummary() + (h ? ' · ' + L('ведущий: ', 'host: ') + nm(h) : '');
      this.bHost.hidden = !role;
      A.disable(this.bStart, n < 1);
      var ff = TV.focused();
      if (!TV.dialogOpen() && (!ff || !document.body.contains(ff) || ff.hasAttribute('data-disabled'))) {
        if (!(fid && TV.focus('[data-id="' + fid + '"]', true))) {
          var off = this.bStart.hasAttribute('data-disabled');
          TV.focus(off ? '[data-id="opts"]' : this.bStart, true);
          this.parked = off;
        }
      } else if (this.parked && !this.bStart.hasAttribute('data-disabled') && !TV.dialogOpen() && ff && ff.getAttribute('data-id') === 'opts') {
        this.parked = false;
        TV.focus(this.bStart, true);
      }
    },
    onKey: function (key) {
      if (key !== TV.KEY.BACK) { this.parked = false; }
      if (key === TV.KEY.BACK) {
        TV.dialog({ title: L('Закрыть комнату?', 'Close the room?'), text: L('Телефоны отключатся. Чтобы сыграть снова, все войдут по новому коду.', 'Phones will disconnect. To play again, everyone joins with a new code.'),
                    buttons: [{ label: L('Остаться', 'Stay'), primary: true }, { label: L('Закрыть', 'Close'), onPick: function () { closeRoom(); TV.back(); } }] });
        return true;
      }
      return false;
    }
  };
  TV.screen('lobby', LOBBY);

  /* ------------------------------------------------------------------ the gallery */
  var DEATH_MS = 900;
  var GAME = {
    render: function (root) {
      var self = this;
      root.classList.add('tr-game-screen');
      this.root = root;
      this.field = el('div', 'tr-field', null, root);
      this.scope = new Scope(this.field);
      this.hudEl = el('div', 'tr-hud', null, root);
      this.sign = el('div', 'tr-sign', null, root);
      this.signRound = el('div', 'tr-sign-round', '', this.sign);
      this.signTime = el('div', 'tr-sign-time', '', this.sign);
      this.signBar = el('div', 'tr-sign-bar', [el('i')], this.sign);
      this.over = el('div', 'tr-over', null, root);
      this.annEl = el('div', 'tr-ann', null, root);
      this.reactEl = el('div', 'tr-reacts', null, root);
      this.pauseEl = el('div', 'tr-paused', null, root);
      el('div', 'tr-paused-title', L('Пауза', 'Pause'), this.pauseEl);
      el('div', 'tr-paused-sub', L('OK или ▶❚❚ — продолжить · Назад — меню', 'OK or ▶❚❚ — continue · Back — menu'), this.pauseEl);
      this.ctrl = el('div', 'tv-row tr-ctrl', null, root);
      this.hintsEl = el('div', 'tr-hints', null, root);
      this.dead = {}; this.dying = 0; this.P = { x: 0, y: 0, rot: 0, sc: 1, flip: false };
      this.field.addEventListener('mousemove', function (ev) { if (seated(REMOTE)) { remoteMouse(ev, self.field); } });
      this.field.addEventListener('click', function (ev) { if (seated(REMOTE) && G && G.step && G.step.k === 'round') { remoteMouse(ev, self.field); fire(REMOTE, RM.tx, RM.ty); } });
      this.paint();
    },
    onShow: function () {
      var self = this;
      if (this.resumeOnShow) { this.resumeOnShow = false; A.party.resume(); }
      this.ctrlKey = null; this.sceneKey = null; this.paint();
      this.scope.start(function (t) { return self.need(t); }, function (t, f) { self.frame(t, f); });
      TV.every(250, function () { self.tickPaint(); });
    },
    onHide: function () { this.scope.stop(); Gfx.scene(null); },
    /* the scene of the round: the backdrop, the sprites of its targets (loaded now, during the intro) */
    setScene: function (Ex) {
      var key = G.games + ':' + Ex.round;
      if (this.sceneKey === key) { return; }
      this.sceneKey = key;
      Draw.clearFx();
      this.dead = {};
      A.look({ scene: Ex.scenes[Ex.round], play: true });
      Draw.preload(Ex.scenes[Ex.round]);
      this.field.className = 'tr-field tr-field--' + Ex.scenes[Ex.round];
    },
    /* the measured scene (Gfx): the round's scene while it runs, else the cards */
    gfxScene: function () {
      var s = G && G.step, Ex = G && G.E;
      Gfx.scene(!s || !Ex ? null : (s.k === 'round' && !G.paused ? Ex.scenes[Ex.round] : 'cards'));
    },
    showing: function () {
      var Ex = E(), rt = roundTime();
      return G.step.k === 'round' || (G.step.k === 'rend' && rt >= Ex.opts.secs * 1000 - 50);
    },
    /* something to redraw: targets on the field (they move with the round clock) */
    need: function (t) {
      if (!G || !G.started || G.phase !== 'game' || !G.E || !G.step) { return false; }
      var rt = roundTime();
      return (this.showing() && rt !== this.lastRt) || this.dying > 0 || (E().scenes[E().round] === 'tin' && this.showing() && !G.paused);
    },
    /* every frame: the targets where they are now (the round clock) — a hit one plays its fall / burst / flight from
       where it was hit; the rails' stripes move in the tin gallery */
    frame: function (t, f) {
      if (!G || !G.started || G.phase !== 'game' || !G.E || !G.step) { return; }
      var Ex = E(), rt = roundTime(), list = Ex.targets, i, show = this.showing(), dying = 0, P = this.P;
      this.lastRt = rt;
      if (Ex.scenes[Ex.round] === 'tin' && Gfx.at('low')) { f.rails(G.paused ? this.railT || t : (this.railT = t)); }
      for (i = 0; i < list.length; i++) {
        var tg = list[i];
        if (tg.hit) {
          if (rt - tg.hit.t >= DEATH_MS + T.LAG) { continue; }
          var d0 = this.dead[tg.id];
          if (d0 === undefined) { d0 = this.dead[tg.id] = t; }
          if (!T.posInto(tg, tg.hit.t, P)) { continue; }
          dying++;
          f.target(tg, P, t - d0, t);
          continue;
        }
        if (!show || rt < tg.t0 || rt > tg.t1) { continue; }
        if (!T.posInto(tg, rt, P)) { continue; }
        f.target(tg, P, -1, t);
      }
      this.dying = dying;
    },
    /* the hit targets playing their animation now (tests) */
    dyingNow: function () { return this.dying; },
    /* a shot arrived: the flash at the crosshair, then the result where it happened */
    shot: function (pid, x, y, r) {
      if (TV.current().name !== 'game' || !this.field) { return; }
      var px = x * K, py = y * K, pc = color(pid), q = Gfx.q();
      function put(kind, text, dx, dy, i, o) {
        var xx = px + (dx || 0), yy = py + (dy || 0);
        /* words stay readable: away from the edges and below the plates */
        if (text) { xx = T.clamp(xx, 300, 1620); yy = T.clamp(yy, 260, 960); }
        o = o || {};
        o.color = pc; o.text = text;
        Draw.put(kind, xx, yy, i || 0, o);
      }
      /* particles: all of them from «low» up, about half at «min» */
      function many(kind, n, o) { var m = q >= 1 ? n : Math.ceil(n / 2); for (var k = 0; k < m; k++) { put(kind, null, 0, 0, q >= 1 ? k : k * 2, o); } }
      put('muzzle');
      A.cue('shot');
      if (r.res === 'miss') {
        put('hole');
        if (q >= 1) { put('puff'); }
        this.bump(pid, 'miss');
        return;
      }
      var kind = r.tg.kind, sc = T.KIND[kind].scene, gold = r.res === 'gold';
      if (r.res === 'bad') {
        put('pop', T.fmt(r.pts), 0, -40, 0, { style: 'bad' });
        put('banner', L('Не того!', 'Wrong one!'), 0, -110);
        A.cue(kind === 'cat' ? 'meow' : 'bad');
        this.bump(pid, 'bad');
        return;
      }
      if (sc === 'bottles') { many('shard', 7, { gold: gold }); A.cue('glass'); }
      else if (sc === 'clay') { many('chip', 5, { gold: gold }); A.cue('crack'); }
      else if (sc === 'ducks') { many('feather', 6); A.cue('quack'); }
      else { put('spark'); A.cue('tink'); }
      if (gold) { put('gold'); A.cue('gold'); }
      put('pop', '+' + T.fmt(r.pts) + (r.mult > 1 ? ' ×' + r.mult : ''), 0, -46, 0, { style: gold ? 'gold' : 'pop' });
      if (r.streak >= 3 && r.streak % 3 === 0 && r.streak <= 12) { put('combo', '×' + T.mult(r.streak) + L(' СЕРИЯ!', ' STREAK!'), 0, -120); }
      this.bump(pid, r.res);
    },
    /* a shooter's plate reacts to a shot: at «high» a CSS keyframe bump / shake; lower, the same as a few timed steps
       (a CSS animation makes the TV update styles every frame while it runs — with four shooters, almost always) */
    bump: function (pid, kind) {
      var plate = this.hudEl && this.hudEl.querySelector('[data-pid="' + pid + '"]');
      if (!plate) { return; }
      if (Gfx.at('high')) {
        plate.classList.remove('is-bump', 'is-bad', 'is-gold');
        void plate.offsetWidth;
        plate.classList.add('is-bump');
        if (kind === 'bad') { plate.classList.add('is-bad'); }
        if (kind === 'gold') { plate.classList.add('is-gold'); }
      } else {
        var steps = kind === 'bad' ? ['translate(-10px,0)', 'translate(9px,0)', 'translate(-5px,0)', ''] : ['scale(1.07)', ''], k = 0;
        plate.bumpN = (plate.bumpN || 0) + 1;
        var n = plate.bumpN;
        (function step() {
          if (plate.bumpN !== n) { return; }
          plate.style.transform = steps[k++];
          if (k < steps.length) { TV.after(kind === 'bad' ? 90 : 140, step); }
        })();
      }
      this.hud();
    },
    reloading: function (pid) { this.hud(); },
    /* the plates of the shooters: name, score, streak, the cylinder */
    hud: function () {
      if (!G || !G.E || !this.hudEl) { return; }
      var Ex = E(), self = this;
      var key = Ex.seats.join(',');
      if (this.hudKey !== key) {
        this.hudKey = key;
        TV.clear(this.hudEl);
        this.plates = {};
        var half = Math.ceil(Ex.seats.length / 2);
        Ex.seats.forEach(function (p, i) {
          if (i === half) { el('div', 'tr-hud-gap', null, self.hudEl); }
          var pl = el('div', 'tr-plate', null, self.hudEl);
          pl.setAttribute('data-pid', p);
          pl.style.setProperty('--pc', color(p));
          var top = el('div', 'tr-plate-top', null, pl);
          el('span', 'tr-plate-dot', null, top);
          var nmEl = el('span', 'tr-plate-name', nm(p), top);
          var md = el('span', 'tr-plate-mode', '', top);
          var sc = el('div', 'tr-plate-score', '0', pl);
          var bot = el('div', 'tr-plate-bot', null, pl);
          var streak = el('span', 'tr-plate-streak', '', bot);
          var ammo = el('span', 'tr-plate-ammo', null, bot);
          self.plates[p] = { el: pl, name: nmEl, mode: md, score: sc, streak: streak, ammo: ammo };
        });
      }
      Ex.seats.forEach(function (p) {
        var P = self.plates[p], st = Ex.stat[p];
        if (!P) { return; }
        P.name.textContent = nm(p);
        P.score.textContent = T.fmt(st.score);
        P.streak.textContent = st.streak >= 3 ? '×' + T.mult(st.streak) + ' · ' + st.streak : (st.streak ? String(st.streak) : '');
        P.streak.className = 'tr-plate-streak' + (st.streak >= 3 ? ' is-hot' : '');
        P.mode.textContent = p === REMOTE ? L('пульт', 'remote') : (modes[p] === 'gyro' ? L('гиро', 'gyro') : (modes[p] === 'pad' ? L('тач', 'pad') : ''));
        P.el.classList.toggle('is-offline', p !== REMOTE && !!G.players[p] && !online(p));
        var clip = Ex.opts.clip, a = G.ammo ? G.ammo[p] : clip, rl = G.reloadAt && G.reloadAt[p] && now() < G.reloadAt[p];
        var sig = clip + ':' + a + ':' + !!rl;
        if (P.ammoSig !== sig) {
          P.ammoSig = sig;
          TV.clear(P.ammo);
          if (clip) { for (var i = 0; i < clip; i++) { el('i', i < a && !rl ? 'on' : '', null, P.ammo); } }
          P.ammo.classList.toggle('is-rl', !!rl);
        }
      });
    },
    controls: function (list) {
      var key = list.map(function (b) { return b[0] + '|' + b[1]; }).join('|');
      if (key === this.ctrlKey) { return; }
      this.ctrlKey = key;
      var f = TV.focused(), fid = f && f.getAttribute('data-id');
      TV.clear(this.ctrl);
      for (var i = 0; i < list.length; i++) { this.ctrl.appendChild(TV.button(list[i][1], list[i][2], (i === 0 ? 'tv-btn--primary' : '') + ' tv-btn--small', { id: list[i][0] })); }
      if (TV.dialogOpen() || !list.length) { return; }
      /* a new first button (Start now / Next) takes the focus; otherwise the focus stays where it was */
      if (list[0][0] !== this.firstId && this.ctrl.firstChild) { this.firstId = list[0][0]; TV.focus(this.ctrl.firstChild, true); return; }
      if (!(fid && TV.focus('[data-id="' + fid + '"]', true)) && this.ctrl.firstChild) { TV.focus(this.ctrl.firstChild, true); }
    },
    paint: function () {
      if (!G || !G.started || !G.E) { return; }
      if (G.phase === 'end') { var c0 = TV.current(); if (c0 && c0.name === 'game') { TV.replace('final'); } return; }
      if (G.phase !== 'game') { return; }
      var self = this, s = G.step || {}, Ex = E(), sc = Ex.scenes[Ex.round], remote = seated(REMOTE);
      this.setScene(Ex);
      this.gfxScene();
      this.pauseEl.classList.toggle('is-on', !!G.paused);
      this.signRound.textContent = L('Раунд ', 'Round ') + (Ex.round + 1) + '/' + Ex.scenes.length + ' · ' + T.sceneName(sc);
      this.hud();
      this.scope.sync(Ex.seats.filter(function (p) { return p === REMOTE || (G.players[p] && !G.players[p].gone); }));
      this.paintOver(s, Ex);
      var l = [];
      if ((s.k === 'intro' || s.k === 'rend') && !G.paused) { l.push(['next', s.k === 'intro' ? L('Старт!', 'Start now') : L('Дальше', 'Next'), function () { A.party.next(); }]); }
      if (!(s.k === 'round' && remote)) { l.push(['menu', L('Меню', 'Menu'), function () { self.menu(); }]); }
      this.controls(l);
      var hints = remote && s.k === 'round' ? [[L('указка / ◀ ▶ ▲ ▼', 'pointer / ◀ ▶ ▲ ▼'), L('прицел', 'aim')], ['OK', L('огонь', 'fire')], [L('Назад', 'Back'), L('пауза и меню', 'pause and menu')]]
        : [['OK', s.k === 'round' ? L('меню', 'menu') : L('нажать', 'press')], ['▶❚❚', L('пауза', 'pause')], [L('Назад', 'Back'), L('пауза и меню', 'pause and menu')]];
      var hk = JSON.stringify(hints);
      if (this.hk !== hk) { this.hk = hk; TV.hints(hints, this.hintsEl); }
      this.paintAnn();
      this.tickPaint();
    },
    /* the big cards over the field: the round's intro (scene, rules, 3-2-1) and the round's results */
    paintOver: function (s, Ex) {
      var key = s.n + ':' + s.k + ':' + !!G.paused;
      if (this.overKey === key) { return; }
      this.overKey = key;
      TV.clear(this.over);
      this.over.className = 'tr-over' + (s.k === 'intro' ? ' is-intro' : (s.k === 'rend' ? ' is-rend' : ''));
      this.cnt = null;
      if (s.k === 'intro') {
        var sc = Ex.scenes[Ex.round], card = el('div', 'tr-card tv-anim-pop', null, this.over);
        el('div', 'tr-card-kicker', L('Раунд ', 'Round ') + (Ex.round + 1) + L(' из ', ' of ') + Ex.scenes.length, card);
        el('div', 'tr-card-title', T.sceneName(sc), card);
        el('div', 'tr-card-rule', T.sceneRule(sc), card);
        var legend = el('div', 'tr-card-legend', null, card), SC = T.SCENE[sc];
        [[SC.normal, '+' + T.KIND[SC.normal].pts], [SC.gold, '×5'], [SC.pen, T.fmt(T.KIND[SC.pen].pts)]].forEach(function (k) {
          var it = el('div', 'tr-card-t' + (T.KIND[k[0]].pen ? ' is-pen' : (T.KIND[k[0]].gold ? ' is-gold' : '')), null, legend);
          var pic = el('div', 'tr-card-pic tr-k-' + k[0], null, it); pic.innerHTML = Art.target(k[0], { id: 2 });
          el('span', '', k[1], it);
        });
        this.cnt = el('div', 'tr-count', '', card);
        el('div', 'tr-card-foot', L('Прицелы уже на экране — найди свой. Курок на предохранителе до старта.', 'The crosshairs are on screen already — find yours. The trigger is locked until the start.'), card);
        this.lastCount = null;
      } else if (s.k === 'rend') {
        var rs = T.standings(Ex, Ex.round), tot2 = T.standings(Ex), last = Ex.round + 1 >= Ex.scenes.length;
        var box = el('div', 'tr-card tr-card--rend tv-anim-pop', null, this.over);
        el('div', 'tr-card-kicker', L('Раунд ', 'Round ') + (Ex.round + 1) + L(' окончен', ' is over') + ' · ' + T.sceneName(Ex.scenes[Ex.round]), box);
        el('div', 'tr-card-title', s.best ? nm(s.best) + L(' — лучший в раунде', ' — best this round') : L('Никто не попал', 'Nobody hit anything'), box);
        var tbl = el('div', 'tr-rtable', null, box);
        var head = el('div', 'tr-rrow tr-rrow--head', null, tbl);
        [L('Стрелок', 'Shooter'), L('Раунд', 'Round'), L('Попал', 'Hits'), L('Серия', 'Streak'), L('Всего', 'Total')].forEach(function (h) { el('span', '', h, head); });
        rs.forEach(function (x) {
          var r = Ex.rs[Ex.round][x.id] || {}, row = el('div', 'tr-rrow', null, tbl);
          row.style.setProperty('--pc', color(x.id));
          el('span', 'tr-rname', [el('i'), nm(x.id)], row);
          el('span', 'tr-rscore', T.fmt(r.score || 0), row);
          el('span', '', (r.hits || 0) + '/' + (r.shots || 0) + (r.gold ? ' ★' + r.gold : ''), row);
          el('span', '', String(r.best || 0), row);
          el('span', 'tr-rtotal', T.fmt(Ex.stat[x.id].score), row);
        });
        el('div', 'tr-card-foot', last ? L('Дальше — итоги и пьедестал.', 'Next: the results and the podium.') : L('Следующий раунд: ', 'Next round: ') + T.sceneName(Ex.scenes[Ex.round + 1]) + (tot2.length > 1 ? L(' · лидер: ', ' · leader: ') + nm(tot2[0].id) : ''), box);
      }
    },
    paintAnn: function () {
      var a = G.ann, show = a && a.until > now();
      this.annEl.classList.toggle('is-on', !!show);
      if (show && this.annEl.n !== a.n) {
        this.annEl.n = a.n;
        TV.clear(this.annEl);
        el('div', 'tr-ann-title', a.title, this.annEl);
        if (a.text) { el('div', 'tr-ann-text', a.text, this.annEl); }
      }
    },
    paintReacts: function () {
      if (!this.reactEl || !this.reactEl.parentNode) { return; }
      var t = now(), live = reacts.filter(function (r) { return t - r.at < 3500; }), self = this;
      if (live.length === (this.reactN || 0) && live.length === 0) { return; }
      this.reactN = live.length;
      TV.clear(this.reactEl);
      live.forEach(function (r) {
        var b = el('div', 'tr-react', [el('b', '', r.text), ' ' + r.who], self.reactEl);
        b.style.left = (560 + r.x * 160) + 'px';
        b.style.animationDelay = (-(t - r.at) / 1000).toFixed(2) + 's';
      });
    },
    tickPaint: function () {
      if (G && G.ann && (G.ann.until > now()) !== this.annEl.classList.contains('is-on')) { this.paintAnn(); }
      this.paintReacts();
      if (!G || !G.started || !G.step || G.phase !== 'game') { return; }
      var s = G.step, Ex = E();
      var f = TV.focused();
      if (!TV.dialogOpen() && this.ctrl.firstChild && (!f || !document.body.contains(f)) && TV.current().name === 'game') { TV.focus(this.ctrl.firstChild, true); }
      if (s.k === 'intro' && this.cnt) {
        var left = Math.max(1, Math.ceil((INTRO_MS - stepAge()) / 1000) - 0);
        var txt = left > 3 ? L('Приготовьтесь…', 'Get ready…') : String(left);
        if (this.cnt.textContent !== txt) { this.cnt.textContent = txt; if (left <= 3 && !G.paused) { A.cue('tick'); } }
      }
      var lft = A.party.left(), total = Ex.opts.secs * 1000;
      if (s.k !== 'round') { lft = s.k === 'intro' ? total : 0; }
      var sec = Math.ceil(lft / 1000);
      var tt = Math.floor(sec / 60) + ':' + (sec % 60 < 10 ? '0' : '') + (sec % 60);
      if (this.signTime.textContent !== tt) {
        this.signTime.textContent = tt;
        if (s.k === 'round' && sec <= 5 && sec > 0 && !G.paused) { A.cue('tick'); }
      }
      this.sign.classList.toggle('is-urgent', s.k === 'round' && lft < 10000);
      this.signBar.firstChild.style.transform = 'scaleX(' + Math.max(0, Math.min(1, lft / total)).toFixed(3) + ')';
      if (G.reloadAt) { this.hud(); }
    },
    menu: function () {
      var self = this, wasPaused = G.paused;
      A.party.pause();
      var btns = [{ label: L('Продолжить', 'Continue'), primary: true, onPick: function () { if (!wasPaused) { A.party.resume(); } } }];
      btns.push({ label: L('Правила', 'Rules'), onPick: function () { self.resumeOnShow = !wasPaused; TV.go('howto'); } });
      btns.push({ label: L('Пропустить раунд', 'Skip this round'), onPick: function () { A.party.resume(); if (G.step.k === 'round') { endRound(); } else { next(); } } });
      btns.push({ label: L('Исключить игрока', 'Remove a player'), onPick: function () { self.resumeOnShow = !wasPaused; TV.go('kick'); } });
      btns.push({ label: L('Закончить партию', 'End this game'), onPick: function () {
        TV.dialog({ title: L('Закончить партию?', 'End this game?'), text: L('Сразу к итогам: пьедестал по очкам, набранным до сих пор.', 'Straight to the results: the podium by the points scored so far.'),
                    buttons: [{ label: L('Нет', 'No'), primary: true, onPick: function () { if (!wasPaused) { A.party.resume(); } } }, { label: L('Да', 'Yes'), onPick: function () { G.paused = false; finish(); } }] });
      } });
      btns.push({ label: L('Выйти в меню', 'To the menu'), onPick: function () { TV.home(); } });
      TV.dialog({ title: L('Пауза', 'Pause'), text: L('Игру можно продолжить и после выхода в меню.', 'You can continue the game after going to the menu.'), buttons: btns,
                  onClose: function () { if (!wasPaused) { A.party.resume(); } } });
    },
    onKey: function (key) {
      var s = G && G.step, remote = seated(REMOTE);
      if (key === TV.KEY.BACK) { this.menu(); return true; }
      if (key === TV.KEY.PLAYPAUSE || key === TV.KEY.PAUSE || key === TV.KEY.PLAY) { if (G.paused) { A.party.resume(); } else { A.party.pause(); } return true; }
      if (G && G.paused && key === TV.KEY.OK) { A.party.resume(); return true; }
      if (remote && s && (s.k === 'round' || s.k === 'intro')) {
        if (key === TV.KEY.LEFT || key === TV.KEY.RIGHT || key === TV.KEY.UP || key === TV.KEY.DOWN) { remoteArrow(key); return true; }
        if (key === TV.KEY.OK && s.k === 'round') { fire(REMOTE, RM.tx, RM.ty); return true; }
      }
      return false;
    }
  };
  TV.screen('game', GAME);
  /* a new quality level: the canvas changes its resolution (draw.js), the scene's sprites are made again for it */
  Gfx.onChange(function () { if (GAME.scope) { GAME.scope.force = true; } if (LOBBY.scope) { LOBBY.scope.force = true; } });
  /* what the canvas shows, for the tests: the crosshairs of the current screen, live effects by kind, the hit
     targets playing their animation, how much of the field's canvas is painted (0..1, a coarse sample) */
  A.view = {
    aims: function () { var c = TV.current(), sc = c && c.name === 'lobby' ? LOBBY.scope : (c && c.name === 'game' ? GAME.scope : null); return sc ? sc.ids() : []; },
    fx: function (kind) { return Draw.count(kind); },
    dying: function () { return GAME.dying || 0; },
    inked: function () {
      var c = TV.current(), sc = c && c.name === 'lobby' ? LOBBY.scope : (c && c.name === 'game' ? GAME.scope : null);
      if (!sc) { return 0; }
      var cv = sc.field.c, d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, n = 0, all = 0;
      for (var i = 3; i < d.length; i += 4 * 61) { all++; if (d[i] > 0) { n++; } }
      return all ? n / all : 0;
    },
    canvas: function () { var c = TV.current(), sc = c && c.name === 'game' ? GAME.scope : (c && c.name === 'lobby' ? LOBBY.scope : null); return sc ? [sc.field.c.width, sc.field.c.height] : null; }
  };
  A.onChange(function () {
    var c = TV.current();
    if (!c) { return; }
    if (c.name === 'lobby') { LOBBY.paint(); } else if (c.name === 'game') { GAME.paint(); } else if (c.name === 'kick' && G && G.phase === 'end') { TV.replace('final'); }
  });

  /* -------------------------------------------------------------------- kick */
  TV.screen('kick', {
    render: function (root) {
      var ui = TV.layout(root, { title: A.title(), sub: L('Исключить игрока', 'Remove a player'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('исключить', 'remove')], [L('Назад', 'Back'), L('назад', 'back')]] });
      el('p', 'tv-lead', L('Исключённый стрелок выходит из игры, его очки пропадают. Телефон вернётся на экран входа.', 'A removed shooter leaves the game and their points are gone. Their phone goes back to the join screen.'), ui.body);
      var grid = el('div', 'tr-kick tv-mt-2', null, ui.body);
      var list = G && G.E ? G.E.seats.filter(function (p) { return G.players[p] && !G.players[p].gone; }) : [];
      list.forEach(function (id, i) {
        var c = el('div', 'tr-pchip', null, grid);
        c.setAttribute('data-focus', '');
        c.setAttribute('data-id', 'k-' + i);
        if (!i) { c.setAttribute('data-autofocus', ''); }
        var dot = el('span', 'tr-pchip-dot', '', c); dot.style.background = color(id);
        el('span', 'tr-pchip-name', nm(id), c);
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
      var self = this, Ex = E(), st = T.standings(Ex), w = T.winners(Ex);
      root.classList.add('tr-final-screen');
      var ui = TV.layout(root, { title: A.title(), sub: L('Итоги', 'Results'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var wrap = el('div', 'tr-final', null, ui.body);
      var lft = el('div', 'tr-final-left', null, wrap);
      /* the podium: 2nd, 1st, 3rd */
      var pod = el('div', 'tr-podium', null, lft);
      [1, 0, 2].forEach(function (k) {
        var x = st[k];
        var col = el('div', 'tr-pod tr-pod--' + (k + 1) + (x ? '' : ' is-empty'), null, pod);
        if (x) {
          col.style.setProperty('--pc', color(x.id));
          if (x.place === 1 && x.score > 0) { var b = el('div', 'tr-pod-badge tv-anim-pop', null, col); b.innerHTML = Art.badge(); }
          else { A.crossEl(color(x.id), col, 'tr-pod-cross'); }
          el('div', 'tr-pod-name', nm(x.id), col);
          el('div', 'tr-pod-score', T.fmt(x.score), col);
        }
        el('div', 'tr-pod-step', x ? String(x.place) : '', col);
      });
      el('div', 'tr-final-title', w.length ? (w.length > 1 ? L('Ничья: ', 'A tie: ') : L('Лучший стрелок: ', 'The best shot: ')) + w.map(nm).join(' · ') : L('Никто не набрал очков', 'Nobody scored'), lft);
      var bottom = el('div', 'tr-final-bottom', null, wrap);
      var row = el('div', 'tv-row tr-final-btns', null, bottom);
      row.appendChild(TV.button(L('Ещё партия', 'Play again'), function () { if (A.party.rematch()) { TV.home(); TV.go('game'); } else { TV.home(); TV.go('lobby'); } }, 'tv-btn--primary', { id: 'again', autofocus: true }));
      row.appendChild(TV.button(L('Другие игроки', 'New players'), function () { A.party.backToLobby(); TV.home(); TV.go('lobby'); }, '', { id: 'lobby' }));
      row.appendChild(TV.button(L('В меню', 'Menu'), function () { self.leave(); }, '', { id: 'menu' }));
      var voters = Ex.seats.filter(function (p) { return G.players[p] && !G.players[p].gone; });
      var nv = room && voters.length && room.voteButtons ? room.voteButtons([row.children[0], row.children[1], row.children[2]], { key: 'final' + G.games + ':' + Date.now(), players: voters }) : null;
      if (nv) { el('div', 'tr-vote', [nv.badge()], bottom); }
      var right = el('div', 'tr-panel tr-final-right', null, wrap);
      wrap.insertBefore(right, bottom);
      el('div', 'tv-eyebrow', L('Партия ', 'Game ') + G.games + ' · ' + Ex.scenes.length + ' ' + T.plural(Ex.scenes.length, L('раунд', 'round'), L('раунда', 'rounds'), L('раундов', 'rounds')), right);
      var head = el('div', 'tr-frow tr-frow--head', null, right);
      [L('Стрелок', 'Shooter'), L('Очки', 'Score'), L('Точность', 'Accuracy'), L('Серия', 'Streak'), L('Реакция', 'Reaction'), '★', '✕'].forEach(function (h, i) { el('span', 'tr-fcell' + (i ? '' : ' tr-fname'), h, head); });
      st.forEach(function (x, i) {
        var s = Ex.stat[x.id], r = el('div', 'tr-frow' + (x.place === 1 && x.score > 0 ? ' is-won' : ''), null, right);
        r.setAttribute('data-focus', ''); r.setAttribute('data-id', 'f-' + i);
        r.style.setProperty('--pc', color(x.id));
        el('span', 'tr-fcell tr-fname', [el('i'), nm(x.id)], r);
        el('span', 'tr-fcell', T.fmt(s.score), r);
        el('span', 'tr-fcell', T.accuracy(s) + '%', r);
        el('span', 'tr-fcell', String(s.best), r);
        el('span', 'tr-fcell', s.reactN ? (T.reaction(s) / 1000).toFixed(2) + L(' с', ' s') : '—', r);
        el('span', 'tr-fcell', String(s.gold), r);
        el('span', 'tr-fcell', String(s.pen), r);
      });
      var tt = G.tot || {}, many = Ex.seats.some(function (p) { return tt[p] && tt[p].games > 1; });
      el('div', 'tr-final-note', L('Точность — попадания из всех выстрелов. Реакция — от появления мишени до попадания. ★ — золотые, ✕ — запретные.', 'Accuracy: hits out of all shots. Reaction: from a target appearing to the hit. ★ golden, ✕ forbidden.'), right);
      if (many) {
        var ev = el('div', 'tr-evening', null, right);
        el('div', 'tv-eyebrow', L('Счёт за вечер', 'Tonight'), ev);
        Ex.seats.slice().sort(function (a, b) { return (tt[b] ? tt[b].wins : 0) - (tt[a] ? tt[a].wins : 0) || (tt[b] ? tt[b].pts : 0) - (tt[a] ? tt[a].pts : 0); }).forEach(function (p) {
          var t = tt[p] || {}, line = el('div', 'tr-evening-row', null, ev);
          line.style.setProperty('--pc', color(p));
          el('span', 'tr-rname', [el('i'), nm(p)], line);
          el('span', '', L('побед ', 'wins ') + (t.wins || 0) + L(' из ', ' of ') + (t.games || 0) + ' · ' + T.fmt(t.pts || 0) + L(' очк.', ' pts') + ' · ' + (t.shots ? Math.round(100 * t.hits / t.shots) : 0) + '%', line);
        });
      }
    },
    onShow: function () { A.look({ hero: true }); },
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
