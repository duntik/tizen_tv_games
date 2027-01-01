/* «Морской бой» / Battleship — the game with phones: the room on the party hub, the lobby (two players, spectators,
   the host), placement on the phones (the TV shows only who is ready), the battle (turn -> a shot with its animation
   -> the next turn), the phone views and the TV screens: lobby, the battle, kick, final. The fleets live only in G.E
   (memory + localStorage); the TV DOM shows each sea as the enemy sees it, and each phone gets only its own fleet. */
(function () {
  'use strict';
  var A = Bs, S = Sea, el = TV.el;
  var room = null, G = null, hubStatus = 'connected', role = null;
  var SESSION = Math.random().toString(36).slice(2, 7);   /* view ids never repeat across TV restarts */
  var cur = {}, seq = 0, reacts = [], reactAt = {}, artSent = {};
  var START_MS = 2600, FLIGHT_MS = 950, SINK_MS = 1500, MIN = 2, MAX = 2;

  function now() { return Date.now(); }
  var lastSaved = '';
  function save() {
    if (!G) { return; }
    var s = JSON.stringify(G);
    if (s !== lastSaved) { lastSaved = s; try { window.localStorage.setItem('tv.battleship.party', s); } catch (e) { lastSaved = ''; } }
  }
  function fresh(code) { return { code: code, phase: 'lobby', players: {}, order: [], started: false, games: 0, wins: {}, hist: [], tot: {} }; }
  function E() { return G.E; }

  A.party = {
    state: function () { return G; },
    room: function () { return room; },
    inGame: function () { return !!(G && G.started && G.phase === 'game'); },
    count: function () { return G ? players().length : 0; },
    resumable: function () { var g = TV.store.get('party', null); return g && g.started && g.phase === 'game' ? g : null; },
    cur: function () { return cur; },
    tick: function () { tick(); },
    repaint: function () { for (var i = 0; i < listeners.length; i++) { listeners[i](); } pushAll(); }
  };

  /* ---------------------------------------------------------------- players */
  function entries() { var out = [], i; if (!G) { return out; } for (i = 0; i < G.order.length; i++) { if (G.players[G.order[i]]) { out.push(G.players[G.order[i]]); } } return out; }
  function present() { return entries().filter(function (e) { return !e.gone; }); }
  function hostId() { return role && role.id() && G && G.players[role.id()] && !G.players[role.id()].gone ? role.id() : null; }
  /* who plays in the lobby: everyone present except spectators */
  function players() { return present().filter(function (e) { return !e.watch; }); }
  function nm(id) { return G && G.players[id] ? G.players[id].name : '?'; }
  function seated(id) { return !!(G && G.E && G.E.seats.indexOf(id) >= 0); }
  function online(id) { var p = room && room.player(id); return !!(p && p.online); }
  function spectators() { return present().filter(function (e) { return !seated(e.id); }).map(function (e) { return e.id; }); }
  function ensure(hp) {
    var e = G.players[hp.id];
    if (!e) {
      e = G.players[hp.id] = { id: hp.id, name: hp.name, gone: false, watch: !!(G.started && G.phase !== 'lobby') || players().length >= MAX };
      G.order.push(hp.id);
    }
    e.name = hp.name; e.gone = false;
    return e;
  }
  function drop(id) { delete G.players[id]; var i = G.order.indexOf(id); if (i >= 0) { G.order.splice(i, 1); } }

  /* -------------------------------------------------------------- the flow */
  /* steps of a game: place (fleets on the phones) -> start (the banner) -> turn -> shot -> turn … -> the final */
  function setStep(k, data) {
    var s = data || {};
    s.k = k;
    G.stepSeq = (G.stepSeq || 0) + 1;
    s.n = G.stepSeq;
    s.t0 = now();
    G.step = s;
    G.endsAt = 0; G.total = 0; G.left = 0;
    if (k === 'turn' && G.opts.timer) {
      G.total = G.opts.timer * 1000;
      if (G.paused) { G.left = G.total; G.endsAt = now() + G.total; } else { G.endsAt = now() + G.total; }
    }
    G.tk = 0; G.tkSecs = G.opts.timer || 0;
    changed();
  }
  function stat(key, add) { var s = TV.store.get('stats', {}) || {}; s[key] = (s[key] || 0) + (add === undefined ? 1 : add); TV.store.set('stats', s); }
  function tot(pid) { G.tot = G.tot || {}; return (G.tot[pid] = G.tot[pid] || { games: 0, shots: 0, hits: 0, sunk: 0 }); }

  function startGame(ids) {
    var list = ids || players().map(function (e) { return e.id; }), n = list.length;
    if (n < MIN) { TV.sfx('bad'); TV.toast(L('Нужно 2 игрока — сейчас ', 'You need 2 players — now ') + n); return false; }
    if (n > MAX) { TV.sfx('bad'); TV.toast(L('Играют двое — остальные могут смотреть', 'Two players — the rest can watch')); return false; }
    if (role) { role.close(); }
    closeVote();
    G.started = true; G.phase = 'game';
    G.opts = JSON.parse(JSON.stringify(A.cfg));
    /* a rematch of the same two: the loser of the last game fires first */
    var last = G.hist.length ? G.hist[G.hist.length - 1] : null, first = null;
    if (last && last.winner && last.seats && last.seats.slice().sort().join() === list.slice().sort().join()) { first = last.seats[0] === last.winner ? last.seats[1] : last.seats[0]; }
    G.E = S.newGame(list, G.opts, SESSION + ':' + now(), first);
    G.games = (G.games || 0) + 1;
    G.placeN = {}; G.placeErr = {}; G.layouts = {}; G.paused = false;
    cur = {};
    setStep('place');
    A.cue('horn');
    return true;
  }
  A.party.start = function () { return startGame(); };
  A.party.rematch = function () {
    var ids = G && G.E ? G.E.seats.filter(function (p) { return G.players[p] && !G.players[p].gone; }) : [];
    if (ids.length === 2 && startGame(ids)) { return true; }
    A.party.backToLobby();
    return false;
  };

  function fleetReady(pid, layout) {
    var Ex = E(), ok = S.setFleet(Ex, pid, layout);
    if (ok !== true) {
      G.placeErr[pid] = ok;
      G.placeN[pid] = (G.placeN[pid] || 0) + 1;
      changed();
      return false;
    }
    G.layouts[pid] = typeof layout === 'string' ? layout : S.encode(layout);
    delete G.placeErr[pid];
    A.cue('ready');
    if (S.allReady(Ex)) { beginBattle(); return true; }
    changed();
    return true;
  }
  function beginBattle() {
    var Ex = E();
    if (!S.begin(Ex)) { return; }
    setStep('start');
    A.cue('horn');
  }
  /* the remote's «Place for everyone»: a random fleet for each player who isn't ready */
  function autoPlace() {
    var Ex = E(), done = 0;
    if (!Ex || Ex.phase !== 'place') { return; }
    Ex.seats.forEach(function (p) {
      if (S.ready(Ex, p)) { return; }
      var f = S.random(S.rng(SESSION + p + now() + done), Ex.opts.gap);
      if (f && S.setFleet(Ex, p, f) === true) { G.layouts[p] = S.encode(f); done++; }
    });
    if (done) { announce(L('Флот расставлен', 'Fleet placed'), L('Телевизор расставил корабли за тех, кто не успел.', 'The TV placed the ships for whoever wasn\'t ready.')); }
    if (S.allReady(Ex)) { beginBattle(); } else { changed(); }
  }
  A.party.autoPlace = autoPlace;
  function unready(pid) {
    var Ex = E();
    if (Ex.phase !== 'place' || !S.ready(Ex, pid)) { return; }
    S.unready(Ex, pid);
    G.placeN[pid] = (G.placeN[pid] || 0) + 1;
    A.cue('unready');
    changed();
  }

  /* a shot: apply it at once; the step shows it — the flight, the impact, the sinking */
  function doFire(pid, i, auto) {
    var Ex = E(), to = S.other(Ex, pid), before = Ex.marks[to];
    if (!G.step || G.step.k !== 'turn' || G.paused) { return false; }
    var r = S.fire(Ex, pid, i);
    if (typeof r !== 'object') { return false; }
    var t = tot(pid);
    t.shots++; stat('shots');
    if (r.res !== 'miss') { t.hits++; stat('hits'); }
    if (r.res === 'sunk') { t.sunk++; stat('sunk'); }
    G.lastAuto = auto ? pid : null;
    var settle = r.res === 'sunk' ? FLIGHT_MS + SINK_MS : FLIGHT_MS + 250;
    var doneAt = r.res === 'miss' ? FLIGHT_MS + 950 : (r.res === 'hit' ? FLIGHT_MS + 1150 : FLIGHT_MS + SINK_MS + 450);
    if (r.winner) { doneAt += 1600; }
    setStep('shot', { r: r, before: before, settle: settle, doneAt: doneAt, st: 0 });
    A.cue('whistle');
    return true;
  }
  function shotStage(s) { var e = now() - s.t0; return e < FLIGHT_MS ? 0 : (e < s.settle ? 1 : (e < s.doneAt ? 2 : 3)); }
  function afterShot() {
    var s = G.step;
    if (!s || s.k !== 'shot') { return; }
    if (E().winner) { finish(); return; }
    var prev = s.r.by;
    setStep('turn');
    if (E().turn !== prev) { A.cue('ping'); }
  }
  /* the remote's «Next»: the first press skips an animation */
  function next() {
    var s = G && G.step;
    if (!s) { return; }
    if (s.k === 'shot') { s.t0 = now() - s.doneAt; afterShot(); return; }
    if (s.k === 'start') { setStep('turn'); A.cue('ping'); }
  }
  function finish() {
    var Ex = E(), w = Ex.winner;
    closeVote();
    G.phase = 'end';
    if (w) { G.wins[w] = (G.wins[w] || 0) + 1; }
    Ex.seats.forEach(function (p) { tot(p).games++; });
    G.hist.push({ no: G.games, winner: w || null, seats: Ex.seats.slice(), moves: Ex.moves, at: now() });
    if (G.hist.length > 30) { G.hist.shift(); }
    stat('games');
    A.cue('win');
    cur = {};
    changed();
  }
  A.party.finish = finish;

  /* ------------------------------------------------------------------ phones */
  function resWord(res) { return res === 'miss' ? L('Мимо', 'Miss') : (res === 'hit' ? L('Ранил', 'Hit') : L('Убил', 'Sunk')); }
  function coord(i) { return S.coord(i); }
  function lastBy(pid) { var lg = E().log; for (var k = lg.length - 1; k >= 0; k--) { if (lg[k].by === pid) { return lg[k]; } } return null; }
  function header() {
    var Ex = G && G.E;
    if (!Ex || !G.started) { return A.title(); }
    if (Ex.phase === 'place') { return A.title() + L(' · расстановка', ' · placing the fleets'); }
    return A.title() + L(' · выстрел ', ' · shot ') + (Ex.moves + (G.step && G.step.k === 'turn' ? 1 : 0));
  }
  function choiceView(kind, title, text, options, meta, repeat) {
    var v = { type: 'choice', title: title, text: text, options: options };
    if (repeat) { v.repeat = true; }
    return { view: v, kind: kind, meta: meta || {} };
  }
  function msg(title, text, state, icon) { return { view: { type: 'message', title: title, text: text, state: state || 'neutral', icon: icon || '' }, kind: 'msg' }; }
  function grid(mode, extra) {
    var v = { type: 'grid', mode: mode, size: 10, cols: S.letters() };
    for (var k in extra) { if (extra.hasOwnProperty(k) && extra[k] !== undefined && extra[k] !== null) { v[k] = extra[k]; } }
    return v;
  }
  function whyText(why) {
    return { touch: L('Корабли касаются — так нельзя.', 'Ships are touching — not allowed.'), overlap: L('Корабли наложились.', 'Ships overlap.'),
             bounds: L('Корабль не помещается.', 'A ship doesn\'t fit.'), count: L('Не тот набор кораблей.', 'Not the right set of ships.') }[why] || '';
  }
  /* where a player's ships are, for the pictures on the phone: all of them (the owner's own fleet) or only the sunk
     ones (the enemy's sea); 'RCdN' + 's' when sunk */
  function shipsOf(pid, all) {
    return (E().fleet[pid] || []).filter(function (s) { return all || s.hit >= s.n; }).map(function (s) { return S.encode([s]) + (s.hit >= s.n ? 's' : ''); });
  }
  function placeView(pid) {
    var Ex = E(), err = G.placeErr && G.placeErr[pid], other = S.other(Ex, pid);
    var text = (err ? whyText(err) + ' ' : '') + L('Нажми клетку — корабль встанет, нажми корабль — повернётся. ', 'Tap a cell to put a ship there, tap a ship to turn it, or drag it. ') +
      (Ex.opts.gap ? L('Касаться нельзя.', 'Ships may not touch.') : L('Касаться можно.', 'Ships may touch.'));
    var v = grid('place', { title: L('Расставь флот', 'Place your fleet') + (S.ready(Ex, other) ? ' · ' + nm(other) + L(' готов(а)', ' is ready') : L(' — тайно', ' — in secret')),
                            text: text, fleet: S.FLEET, gap: Ex.opts.gap, layout: G.layouts[pid] || '', button: L('Готов!', 'Ready!') });
    return { view: v, kind: 'place', sid: 'pl' + G.games + '-' + (G.placeN[pid] || 0) + '-' + pid };
  }
  function readyView(pid) {
    var Ex = E(), other = S.other(Ex, pid);
    var v = grid('show', { own: true, cells: S.own(Ex, pid), ships: shipsOf(pid, true), title: L('Флот готов', 'Fleet ready'),
                           text: L('Ждём: ', 'Waiting for ') + nm(other) + L(' расставляет корабли.', ' to place their ships.'),
                           actions: [{ id: 'edit', text: L('Изменить расстановку', 'Change my fleet'), color: 'gray' }] });
    return { view: v, kind: 'ready' };
  }
  function turnView(pid) {
    var Ex = E(), to = S.other(Ex, pid), l = Ex.last, mine = lastBy(pid), theirs = lastBy(to), again = l && l.by === pid && l.res !== 'miss';
    var v = grid('target', {
      title: again ? L('Попал — стреляй ещё!', 'A hit — fire again!') : L('Твой ход', 'Your turn'),
      pill: again ? { text: resWord(l.res) + ' · ' + coord(l.i), kind: l.res } : null,
      text: L('Поле: ', 'Sea of ') + nm(to) + L(' · кораблей на плаву: ', ' · ships afloat: ') + S.afloat(Ex, to),
      cells: Ex.marks[to], ships: shipsOf(to, false), last: mine ? mine.i : null, button: L('Огонь!', 'Fire!'),
      mini: { title: L('Твой флот', 'Your fleet'), cells: S.own(Ex, pid), ships: shipsOf(pid, true), own: true, last: theirs ? theirs.i : null }
    });
    if (G.opts.timer && G.endsAt) { v.timer = { seconds: Math.max(3, G.tkSecs || G.opts.timer) }; }
    if (G.paused) { v.locked = true; v.lock_text = L('Пауза на телевизоре', 'Paused on the TV'); }
    return { view: v, kind: 'turn', sid: 't' + G.step.n + '-' + (G.tk || 0) + '-' + pid };
  }
  function waitView(pid) {
    var Ex = E(), other = S.other(Ex, pid), theirs = lastBy(other), mine = lastBy(pid), l = Ex.last;
    var fresh2 = l && l.by === other;
    var v = grid('show', {
      own: true, cells: S.own(Ex, pid), ships: shipsOf(pid, true), last: theirs ? theirs.i : null,
      title: L('Стреляет ', 'Firing: ') + nm(other),
      pill: fresh2 ? { text: resWord(l.res) + ' · ' + coord(l.i), kind: l.res } : null,
      text: theirs ? L('Последний выстрел по тебе: ', 'Their last shot at you: ') + coord(theirs.i) + ' · ' + resWord(theirs.res).toLowerCase() + '.' : L('Ждём выстрела. Это твоё поле.', 'Waiting for the shot. This is your sea.'),
      mini: { title: L('Твои выстрелы', 'Your shots'), cells: Ex.marks[other], ships: shipsOf(other, false), last: mine ? mine.i : null }
    });
    return { view: v, kind: 'wait' };
  }
  function shotView(pid, s) {
    var Ex = E(), r = s.r, st = shotStage(s), mine = pid === r.by;
    if (st === 0) {
      return msg(mine ? L('Залп!', 'Fire!') : nm(r.by) + L(' стреляет!', ' fires!'),
        L('Снаряд летит в ', 'The shell is flying to ') + coord(r.i) + L('… Смотри на экран!', '… Watch the screen!'), 'neutral', '!');
    }
    var word = resWord(r.res), nextT;
    if (r.winner) { nextT = r.winner === pid ? L('Это был последний корабль!', 'That was the last ship!') : L('Твой флот потоплен.', 'Your fleet is sunk.'); }
    else if (r.again) { nextT = mine ? L('Сейчас снова твой выстрел.', 'You fire again in a moment.') : nm(r.by) + L(' стреляет ещё раз.', ' fires again.'); }
    else { nextT = mine ? L('Ход переходит к ', 'The turn passes to ') + nm(r.to) + '.' : L('Сейчас твой ход!', 'Your turn is next!'); }
    if (r.res === 'sunk') { word += ' · ' + S.shipName(r.size); }
    var v = grid('show', {
      own: !mine, cells: mine ? Ex.marks[r.to] : S.own(Ex, pid), ships: shipsOf(mine ? r.to : pid, !mine), last: r.i, mark: r.i,
      title: mine ? L('Твой выстрел: ', 'Your shot: ') + coord(r.i) : nm(r.by) + L(' стреляет: ', ' fires: ') + coord(r.i),
      pill: { text: word, kind: r.res }, text: nextT,
      mini: mine ? { title: L('Твой флот', 'Your fleet'), cells: S.own(Ex, pid), ships: shipsOf(pid, true), own: true } : { title: L('Твои выстрелы', 'Your shots'), cells: Ex.marks[r.by], ships: shipsOf(r.by, false) }
    });
    return { view: v, kind: 'shot' };
  }
  var REACT = [['boom', 'Бабах!', 'Boom!'], ['wow', 'Ого!', 'Wow!'], ['miss', 'Мазила!', 'Missed!'], ['go', 'Давай!', 'Come on!'], ['lol', 'Ха-ха', 'Ha-ha'], ['glug', 'Буль-буль…', 'Glug glug…']];
  A.REACT = REACT;
  function scoreLine() {
    var Ex = E();
    return Ex.seats.map(function (p) { return nm(p) + ': ' + S.afloat(Ex, p) + ' ' + S.shipsWord(S.afloat(Ex, p)); }).join(' · ');
  }
  function spectatorView(pid) {
    var Ex = E(), s = G.step || {}, t;
    if (Ex.phase === 'place') { t = L('Игроки расставляют флот.', 'The players are placing their fleets.'); }
    else if (s.k === 'shot') { t = nm(s.r.by) + L(' стреляет по ', ' fires at ') + coord(s.r.i) + '. ' + scoreLine() + '.'; }
    else { t = L('Стреляет ', 'Firing: ') + nm(Ex.turn) + '. ' + scoreLine() + '.'; }
    var opts = REACT.map(function (r) { return { id: 'r:' + r[0], text: L(r[1], r[2]), color: 'gray' }; });
    return choiceView('spect', L('Ты зритель', 'You\'re a spectator'), t + ' ' + L('Реакции летят на экран.', 'Reactions fly onto the screen.'), opts, {}, true);
  }
  function hostLobbyView() {
    var opts = A.ROWS.map(function (k) { return { id: 'set:' + k, text: A.rowShort(k), color: 'gray' }; });
    opts.push({ id: 'start', text: L('Начать игру', 'Start game'), color: 'green' });
    return choiceView('host', L('Ты ведущий', 'You are the host'), L('Ты настраиваешь партию и играешь сам. Игроков: ', 'You set up the game and play too. Players: ') + players().length + ' / 2', opts, {});
  }
  function viewFor(pid) {
    var e = G.players[pid];
    if (!G.started || G.phase === 'lobby') {
      if (role && role.isOpen() && role.id() === pid && !e.watch) { return hostLobbyView(); }
      return choiceView('lobby', e && e.watch ? L('Ты зритель', 'You\'re a spectator') : L('Ты в игре', 'You\'re playing'),
        L('Ждём второго игрока. ', 'Waiting for the other player. ') + A.optsSummary(),
        [e && e.watch ? { id: 'play', text: L('Хочу играть', 'I want to play'), color: 'green' } : { id: 'watch', text: L('Хочу только смотреть', 'I only want to watch'), color: 'gray' }], {});
    }
    var Ex = E();
    if (G.phase === 'end') {
      var w = Ex.winner;
      if (!seated(pid)) { return msg(L('Бой окончен', 'The battle is over'), L('Победил(а) ', 'The winner: ') + nm(w) + '.', 'neutral', '★'); }
      var st = Ex.stat[pid] || {}, line = L('Выстрелов: ', 'Shots: ') + st.shots + L(' · попаданий: ', ' · hits: ') + st.hits + L(' · точность ', ' · accuracy ') + S.accuracy(st) + '%.';
      var won = w === pid;
      return msg(won ? L('Победа!', 'You won!') : L('Флот потоплен', 'Your fleet is sunk'),
        (won ? L('Весь флот соперника на дне. ', 'The whole enemy fleet is sunk. ') : L('Победил(а) ', 'The winner: ') + nm(w) + '. ') + line + '\n' + L('Реванш — на телевизоре.', 'Rematch — on the TV.'), won ? 'good' : 'bad', won ? '★' : '⚓');
    }
    if (!seated(pid)) { return spectatorView(pid); }
    var s = G.step || {};
    if (Ex.phase === 'place') { return S.ready(Ex, pid) ? readyView(pid) : placeView(pid); }
    if (s.k === 'shot') { return shotView(pid, s); }
    if (s.k === 'turn' && Ex.turn === pid) { return turnView(pid); }
    if (s.k === 'start' && Ex.first === pid) {
      return msg(L('В бой!', 'To battle!'), L('Ты стреляешь первым(ой). Сейчас на телефоне появится поле соперника.', 'You fire first. The enemy sea appears on your phone in a moment.'), 'good', '⚓');
    }
    return waitView(pid);
  }
  function push(id, force) {
    if (!room || !G || !G.players[id] || G.players[id].gone) { return; }
    var v = viewFor(id), c = cur[id];
    v.view.header = header();
    /* the ship pictures: the whole set during the placement and the first time in a game (or after the phone came
       back), then only its key — the phone keeps the set */
    var full = false;
    if (v.view.type === 'grid') { full = v.kind === 'place' || v.kind === 'ready' || artSent[id] !== G.games; v.view.art = full ? Art.phone() : Art.phone().key; }
    if (G.started && G.E && seated(id) && G.phase === 'game' && G.E.phase !== 'place') { var af = S.afloat(G.E, id); v.view.score = '⚓ ' + af; }
    var key = JSON.stringify(v.view);
    if (!force && c && c.key === key) { return; }
    /* a view with a stable id (the placement, the player's own turn) is updated in place: what they did stays */
    v.view.id = v.sid ? 'p' + SESSION + '-' + v.sid : 'p' + SESSION + '-' + (++seq);
    cur[id] = { id: v.view.id, key: key, kind: v.kind, meta: v.meta || {} };
    room.send(id, v.view);
    if (full) { artSent[id] = G.games; }
  }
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
        G.wins = G.wins || {}; G.hist = G.hist || []; G.tot = G.tot || {};
        cur = {};
        if (room.hostRole) {
          role = room.hostRole({ host: TV.store.get('host', null),
            about: L('Ведущий меняет правила партии с телефона и начинает игру. Он тоже играет.', 'The host changes the game rules from their phone and starts the game. The host plays too.'),
            none: L('Ведёт телевизор', 'The TV hosts'),
            onChange: function (id) { TV.store.set('host', id); changed(); } });
          if (!G.started) { role.open(); }
        }
        changed();
        if (G.started && G.phase !== 'lobby') { var c = TV.current(); if (c && c.name === 'lobby') { TV.go(G.phase === 'end' ? 'final' : 'game'); } }
      },
      onJoin: function (p) { if (!G) { return; } var isNew = !G.players[p.id]; delete artSent[p.id]; ensure(p); if (isNew) { TV.sfx('ok'); } changed(); },
      onRejoin: function (p) { if (p) { delete artSent[p.id]; } if (G) { changed(); } },
      onLeave: function (p) { if (p) { delete artSent[p.id]; } if (!G || !G.players[p.id]) { return; } if (p.gone) { leave(p.id); return; } changed(); },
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
        if (err && err.code === 'room_lost') { TV.toast(L('Комната пропала на хабе — создаём новую. Игрокам нужно войти заново.', 'The room disappeared from the hub — making a new one. Players need to join again.'), 4000); G = fresh(null); cur = {}; changed(); var c = TV.current(); if (c && c.name !== 'lobby' && c.name !== 'home') { TV.home(); TV.go('lobby'); } }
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
    if (!G.started || G.phase !== 'game' || !seated(id)) { drop(id); if (!quiet) { changed(); } return; }
    G.players[id].gone = true;
    var Ex = E();
    S.remove(Ex, id);
    announce(L('Игрок ушёл', 'A player left'), nm(id) + L(' выходит из боя.', ' leaves the battle.'));
    finish();
  }
  function kick(id) { if (room) { room.kick(id); } leave(id); }
  A.party.kick = kick;
  function announce(title, text) { G.ann = { title: title, text: text || '', until: now() + 4000, n: (G.ann ? G.ann.n : 0) + 1 }; }

  /* ------------------------------------------------------------ phone events */
  function onEvent(pid, ev) {
    var c = cur[pid];
    if (!c || ev.view_id !== c.id) { return; }
    var v = String(ev.value), Ex = G.E;
    switch (c.kind) {
      case 'lobby':
        if (!G.started && G.players[pid]) {
          if (v === 'play' && players().length >= MAX) { TV.toast(L('Уже 2 игрока — больше нельзя', 'There are already 2 players')); return; }
          G.players[pid].watch = v === 'watch';
        }
        break;
      case 'host':
        if (!G.started && pid === hostId()) {
          if (v === 'start') { var lb = TV.current(); if (startGame() && lb && lb.name === 'lobby') { TV.go('game'); } return; }
          if (v.indexOf('set:') === 0 && A.ROWS.indexOf(v.slice(4)) >= 0) { A.rowNext(v.slice(4)); }
        }
        break;
      case 'place':
        if (ev.type === 'submit' && Ex && Ex.phase === 'place') { fleetReady(pid, String(ev.value)); }
        return;
      case 'ready':
        if (v === 'edit') { unready(pid); }
        return;
      case 'turn':
        var m = /^fire:(\d{1,2})$/.exec(v);
        if (m && G.step && G.step.k === 'turn' && Ex.turn === pid) { doFire(pid, +m[1], false); }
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
    if (s.k === 'start' && t - s.t0 >= START_MS) { setStep('turn'); A.cue('ping'); return; }
    if (s.k === 'turn' && G.endsAt && !G.paused && t >= G.endsAt) {
      var pid = E().turn, i = S.autoShot(E(), pid);
      if (i !== null && doFire(pid, i, true)) { announce(L('Время вышло', 'Time\'s up'), nm(pid) + L(': телевизор стреляет за игрока — ', ': the TV fires for them — ') + coord(i)); changed(); return; }
      G.endsAt = 0; changed();
      return;
    }
    if (s.k === 'shot') {
      var stg = shotStage(s);
      if (stg === 3) { afterShot(); return; }
      if (stg !== s.st) { s.st = stg; changed(); }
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
    if (G.endsAt) { G.endsAt = now() + G.left; G.tk = (G.tk || 0) + 1; G.tkSecs = Math.ceil(G.left / 1000); }
    changed();
  };
  A.party.extend = function (sec) { if (!G || !G.endsAt) { return; } if (G.paused) { G.left += sec * 1000; } else { G.endsAt += sec * 1000; } G.total += sec * 1000; G.tk = (G.tk || 0) + 1; G.tkSecs = Math.ceil(A.party.left() / 1000); changed(); };
  A.party.left = function () { return !G || !G.endsAt ? 0 : (G.paused ? G.left : Math.max(0, G.endsAt - now())); };
  A.party.next = next;
  A.party.backToLobby = function () {
    closeVote();
    var all = entries(), i;
    for (i = 0; i < all.length; i++) { if (all[i].gone) { drop(all[i].id); } }
    G.phase = 'lobby'; G.started = false; G.E = null; G.step = null; G.endsAt = 0; G.paused = false;
    if (role) { role.open(); }
    cur = {};
    changed();
  };

  /* ================================================================ screens */
  function joinPanel(parent, self) {
    var join = el('div', 'bs-panel bs-join', null, parent);
    el('div', 'tv-eyebrow', L('Заходите с телефонов', 'Join from your phones'), join);
    self.qr = el('div', 'bs-qr', null, join);
    self.code = el('div', 'bs-code', '····', join);
    self.url = el('div', 'bs-url', '', join);
    return join;
  }
  function paintJoin(self) {
    if (G.code && self.qr.codeShown !== G.code && G.joinUrl) { TV.clear(self.qr); self.qr.appendChild(Party.qr(G.joinUrl, 300)); self.qr.codeShown = G.code; }
    self.code.textContent = G.code || '····';
    self.url.textContent = G.joinUrl ? G.joinUrl.replace(/^https?:\/\//, '').replace(/\/\?r=.*$/, '') + L('  ·  код ', '  ·  code ') + (G.code || '') : '';
  }

  /* -------------------------------------------------------------------- lobby */
  var LOBBY = {
    render: function (root) {
      var self = this;
      root.classList.add('bs-lobby-screen');
      var ui = TV.layout(root, { title: A.title(), sub: L('Сбор игроков', 'Players gather'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('выйти', 'exit')]] });
      this.chip = el('div', 'tv-chip bs-hubchip', '', ui.right);
      var wrap = el('div', 'bs-lobby', null, ui.body);
      joinPanel(wrap, this);
      var right = el('div', 'bs-lobby-right', null, wrap);
      this.duel = el('div', 'bs-duel', null, right);
      this.grid = el('div', 'bs-lobby-grid', null, right);
      this.comp = el('p', 'bs-comp', '', right);
      var row = el('div', 'tv-row bs-lobby-btns', null, right);
      this.bStart = TV.button(L('Начать', 'Start'), function () { self.start(); }, 'tv-btn--primary', { id: 'start', autofocus: true });
      row.appendChild(this.bStart);
      row.appendChild(TV.button(L('Правила партии', 'Game rules'), function () { TV.go('options'); }, '', { id: 'opts' }));
      this.bHost = TV.button(L('Ведущий', 'Host'), function () { if (role) { role.dialog({ noneLabel: L('Без ведущего', 'No host') }); } }, '', { id: 'host' });
      row.appendChild(this.bHost);
      openRoom();
      if (G && G.started && G.phase !== 'lobby') { TV.after(60, function () { if (TV.current().name === 'lobby') { TV.go(G.phase === 'end' ? 'final' : 'game'); } }); }
      this.paint();
    },
    onShow: function () { A.look(); Gfx.scene('lobby'); this.paint(); },
    start: function () {
      if (!room || !G || !G.code) { TV.toast(L('Комната ещё не готова', 'The room isn\'t ready yet')); return; }
      if (startGame()) { TV.go('game'); }
    },
    paint: function () {
      var self = this;
      if (!G) { this.chip.textContent = L('Создаём комнату…', 'Creating the room…'); return; }
      this.chip.className = 'tv-chip bs-hubchip' + (hubStatus === 'connected' ? ' is-ok' : ' is-down');
      this.chip.textContent = hubStatus === 'connected' ? L('Хаб на связи', 'Hub online') : (hubStatus === 'reconnecting' ? L('Переподключаемся…', 'Reconnecting…') : L('Хаб не отвечает', 'The hub isn\'t responding'));
      paintJoin(this);
      var list = present(), pl = players(), n = pl.length, h = hostId();
      TV.clear(this.duel);
      for (var k = 0; k < 2; k++) {
        var p = pl[k], card = el('div', 'bs-duel-card' + (p ? ' is-in' : ''), null, this.duel);
        A.ship(card, 'bs-duel-ship' + (k ? ' is-flip' : ''));
        el('div', 'bs-duel-n', L('Игрок ', 'Player ') + (k + 1), card);
        el('div', 'bs-duel-name', p ? (p.id === h ? '★ ' : '') + p.name : L('ждём…', 'waiting…'), card);
        if (k === 0) { el('div', 'bs-duel-vs', 'VS', this.duel); }
      }
      var f = TV.focused(), fid = f && f.getAttribute('data-id');
      TV.clear(this.grid);
      list.forEach(function (e) {
        var c = el('div', 'bs-pchip' + (online(e.id) ? '' : ' is-offline') + (e.watch ? ' is-watch' : '') + (e.id === h ? ' is-host' : ''), null, self.grid);
        c.setAttribute('data-focus', '');
        c.setAttribute('data-id', 'p-' + e.id);
        el('span', 'bs-pchip-n', e.id === h ? '★' : (e.watch ? '◎' : String(pl.indexOf(e) + 1)), c);
        el('span', 'bs-pchip-name', e.name, c);
        if (e.watch || e.id === h) { el('span', 'bs-pchip-tag', e.watch ? L('зритель', 'watching') : L('ведущий', 'host'), c); }
        c.addEventListener('click', function () {
          TV.dialog({ title: e.name, text: L('Что сделать с игроком?', 'What should happen to this player?'),
                      buttons: [{ label: L('Ничего', 'Nothing'), primary: true },
                                { label: e.watch ? L('Пусть играет', 'Let them play') : L('Сделать зрителем', 'Make a spectator'), onPick: function () { if (e.watch && players().length >= MAX) { TV.toast(L('Уже 2 игрока', 'There are already 2 players')); return; } e.watch = !e.watch; changed(); } },
                                { label: L('Исключить', 'Remove'), onPick: function () { kick(e.id); } }] });
        });
      });
      if (!list.length) { el('p', 'tv-lead', L('Наведите камеру телефона на QR-код или откройте адрес и введите код комнаты.', 'Point your phone camera at the QR code, or open the address and enter the room code.'), this.grid); }
      this.comp.textContent = (n < MIN ? L('Нужно 2 игрока. ', 'You need 2 players. ') : '') + A.optsSummary() + (h ? ' · ' + L('ведущий: ', 'host: ') + nm(h) : '');
      this.bHost.hidden = !role;
      A.disable(this.bStart, n !== 2);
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
  /* a new quality level (auto stepping down, or the setting): the battle screen is built again for it */
  Gfx.onChange(function () { var c = TV.current(); if (c && c.name === 'game' && G && G.started) { GAME.paint(); } });

  /* ------------------------------------------------------------------- battle */
  /* an animation that started `at` ms after the step began, whatever the time now (so a repaint never restarts it) */
  function delay(at, s) { return ((at - (now() - s.t0)) / 1000).toFixed(2) + 's'; }
  function anim(node, at, s) { node.style.animationDelay = delay(at, s); return node; }
  /* the offset of a node inside an ancestor (offsets are not affected by the stage's scaling) */
  function offsetIn(node, anc) {
    var x = 0, y = 0;
    while (node && node !== anc) { x += node.offsetLeft; y += node.offsetTop; node = node.offsetParent; }
    return { x: x, y: y };
  }
  /* the marks of a board as the TV shows them now: during a shot the target board changes at the impact, and a
     sunk ship burns («x») until it has gone down */
  function shownMarks(p, s, Ex) {
    var m = Ex.marks[p];
    if (!s || s.k !== 'shot' || s.r.to !== p) { return m; }
    var st = shotStage(s);
    if (st === 0) { return s.before; }
    if (s.r.res === 'sunk' && st === 1) {
      var out = s.before;
      s.r.ship.forEach(function (c) { out = out.slice(0, c) + 'x' + out.slice(c + 1); });
      return out;
    }
    return m;
  }
  /* the clock-based delay of an endless animation of `period` ms, so a repaint never makes it jump */
  function loopDelay(node, period, shift) { node.style.animationDelay = (-((now() + (shift || 0)) % period) / 1000).toFixed(2) + 's'; return node; }
  /* the ships a board draws: the sunk ones as wrecks and, on the owner's board after the battle, every ship. A ship
     still afloat never gets here during the battle (the TV must not show where it is). */
  function hullsOf(p, marks, own) {
    var f = (G && G.E && G.E.fleet[p]) || [], out = [];
    f.forEach(function (s) {
      var sunk = s.hit >= s.n && s.cells.every(function (c) { return marks.charAt(c) === '#'; });
      if (sunk || own) { out.push({ s: s, sunk: sunk }); }
    });
    return out;
  }
  /* a box over the cells of a ship (a grid area of the board) holding its picture, turned for a ship going down */
  function shipBox(parent, s, cls, off, pic) {
    var v = s.d === 'v', box = el('div', cls + (v ? ' is-v' : ''), null, parent);
    box.style.gridRow = (s.r + off) + ' / span ' + (v ? s.n : 1);
    box.style.gridColumn = (s.c + off) + ' / span ' + (v ? 1 : s.n);
    var im = el('i', pic, null, box);
    if (v) { im.style.width = (s.n * 100) + '%'; im.style.height = (100 / s.n) + '%'; }
    return box;
  }
  /* a sea as an old chart: moving light on the water, a compass rose, coordinates on the margins; wrecks (and, after the
     battle, the owner's ships) under the cells; misses, fire and smoke in the cells */
  function hullKey(list) { return list.map(function (h) { return S.encode([h.s]) + (h.sunk ? 's' : 'a'); }).join(','); }
  /* the class of cell i of a board with these marks: its mark, the outline of a sunk ship, the ring of the last shot */
  function cellCls(marks, i, last) {
    var ch = marks.charAt(i), r = Math.floor(i / 10), c = i % 10, cls = 'bs-cell ' + A.cellClass(ch);
    function sunk(j) { return marks.charAt(j) === '#'; }
    if (ch === '#') {
      if (r === 0 || !sunk(i - 10)) { cls += ' e-t'; }
      if (r === 9 || !sunk(i + 10)) { cls += ' e-b'; }
      if (c === 0 || !sunk(i - 1)) { cls += ' e-l'; }
      if (c === 9 || !sunk(i + 1)) { cls += ' e-r'; }
    }
    if (last === i) { cls += ' is-last'; }
    return cls;
  }
  /* what a cell holds: a miss's splash ring, or a hit's flame and wisp (endless animations timed by the clock) */
  function cellFill(cell, ch, i) {
    var ic = el('i', ch === 'o' ? 'bs-a-splash' : '', null, cell);
    if (ch === 'x') { loopDelay(ic, 900, i * 137); loopDelay(el('b', '', null, cell), 2400, i * 331); }
  }
  /* a sea as an old chart: moving light on the water, a compass rose, coordinates on the margins; wrecks (and, after the
     battle, the owner's ships) under the cells; misses, fire and smoke in the cells */
  function boardEl(parent, p, marks, opts) {
    A.art();
    var mini = (opts.cls || '').indexOf('is-mini') >= 0, off = mini ? 1 : 2;
    var b = el('div', 'bs-board' + (opts.cls ? ' ' + opts.cls : ''), null, parent), letters = S.letters(), i, r, c;
    b.setAttribute('data-board', p);
    var sea = el('div', 'bs-water', null, b);
    sea.style.gridRow = off + ' / span 10'; sea.style.gridColumn = off + ' / span 10';
    if (!mini) { el('div', 'bs-rose bs-a-rose', null, sea); }
    var hulls = hullsOf(p, marks, opts.own);
    hulls.forEach(function (h, k) {
      var box = shipBox(b, h.s, 'bs-hull' + (h.sunk ? ' is-wreck' : ' is-afloat'), off, 'bs-a-' + (h.sunk ? 'w' : 's') + h.s.n);
      if (!h.sunk) { loopDelay(box, 3400, k * 900); }
      else if (!mini) { loopDelay(el('b', 'bs-hull-smoke', null, box), 4200, k * 1300); }
    });
    el('div', 'bs-lab bs-lab--corner', '', b);
    for (c = 0; c < 10; c++) { el('div', 'bs-lab bs-lab--top', letters[c], b); }
    var cells = [];
    for (r = 0; r < 10; r++) {
      el('div', 'bs-lab bs-lab--left', String(r + 1), b);
      for (c = 0; c < 10; c++) {
        i = r * 10 + c;
        var cell = el('div', cellCls(marks, i, opts.last), null, b);
        cellFill(cell, marks.charAt(i), i);
        cells.push(cell);
      }
    }
    /* the moving light goes over everything else of the sea (faint lines, no clicks): the one layer of a sea that
       moves, and with nothing drawn above it the TV has no other layers to make for the cells */
    var glow = el('div', 'bs-glow bs-clip', null, b);
    glow.style.gridRow = off + ' / span 10'; glow.style.gridColumn = off + ' / span 10';
    loopDelay(el('div', 'bs-water-l', null, glow), 36000);
    b.cells = cells;
    b.marks = marks; b.hk = hullKey(hulls); b.own = !!opts.own;
    return b;
  }
  /* bring a board up to date in place (battleship 1.2: the battle screen is no longer rebuilt on every change — only
     the cells that changed are touched); false when its wrecks changed and it must be built again */
  function syncBoard(b, p, marks, opts) {
    if (hullKey(hullsOf(p, marks, opts.own)) !== b.hk) { return false; }
    var cls = 'bs-board' + (opts.cls ? ' ' + opts.cls : '');
    if (b.className !== cls) { b.className = cls; }
    for (var i = 0; i < 100; i++) {
      var cell = b.cells[i], want = cellCls(marks, i, opts.last), ch = marks.charAt(i);
      if (cell.className !== want) { cell.className = want; }
      if (ch !== b.marks.charAt(i)) { TV.clear(cell); cellFill(cell, ch, i); }
    }
    b.marks = marks;
    return true;
  }

  var GAME = {
    render: function (root) {
      root.classList.add('bs-game-screen');
      var ui = TV.layout(root, { title: A.title(), sub: '', hints: [['◀ ▶', L('выбор', 'select')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('пауза и меню', 'pause and menu')]] });
      this.ui = ui;
      this.chip = el('div', 'tv-chip bs-codechip', '', ui.right);
      this.arena = el('div', 'bs-arena', null, ui.body);
      this.ctrl = el('div', 'tv-row bs-ctrl', null, ui.body);
      this.annEl = el('div', 'bs-ann', null, root);
      this.reactEl = el('div', 'bs-reacts', null, root);
      this.pauseEl = el('div', 'bs-paused', null, root);
      el('div', 'bs-paused-title', L('Пауза', 'Pause'), this.pauseEl);
      this.paint();
    },
    onShow: function () {
      var self = this;
      if (this.resumeOnShow) { this.resumeOnShow = false; A.party.resume(); }
      this.ctrlKey = null; this.paint(); TV.every(100, function () { self.tickPaint(); });
    },
    controls: function (list) {
      var key = list.map(function (b) { return b[0] + '|' + b[1]; }).join('|');
      if (key === this.ctrlKey) { return; }
      this.ctrlKey = key;
      var f = TV.focused(), fid = f && f.getAttribute('data-id');
      TV.clear(this.ctrl);
      for (var i = 0; i < list.length; i++) { this.ctrl.appendChild(TV.button(list[i][1], list[i][2], (i === 0 ? 'tv-btn--primary' : '') + ' tv-btn--small', { id: list[i][0] })); }
      if (TV.dialogOpen()) { return; }
      if (list[0][0] !== this.firstId && this.ctrl.firstChild) { this.firstId = list[0][0]; TV.focus(this.ctrl.firstChild, true); return; }
      if (!(fid && TV.focus('[data-id="' + fid + '"]', true)) && this.ctrl.firstChild) { TV.focus(this.ctrl.firstChild, true); }
    },
    paint: function () {
      if (!G || !G.started || !G.E) { return; }
      if (G.phase === 'end') { var c0 = TV.current(); if (c0 && c0.name === 'game') { TV.replace('final'); } return; }
      if (G.phase !== 'game') { return; }
      var self = this, s = G.step || {}, Ex = E();
      A.look({ play: true });
      Gfx.scene(Ex.phase === 'place' ? 'placement' : (s.k === 'shot' ? 'shot' : 'battle'));
      this.chip.textContent = L('Код ', 'Code ') + (G.code || '') + (hostId() ? L(' · ведущий ', ' · host ') + nm(hostId()) : '');
      this.chip.classList.toggle('is-down', hubStatus !== 'connected');
      this.pauseEl.classList.toggle('is-on', !!G.paused);
      var sub = this.ui.header.querySelector('.tv-title-sub');
      if (sub) { sub.textContent = Ex.phase === 'place' ? L('Расстановка', 'Placing the fleets') : L('Бой · выстрел ', 'Battle · shot ') + Math.max(1, Ex.moves + (s.k === 'turn' ? 1 : 0)); }
      this.tNum = null; this.caption = null;
      if (Ex.phase === 'place') { TV.clear(this.arena); this.bwrap = null; this.paintPlace(Ex); } else { this.paintBattle(s, Ex); }
      var l = [];
      if (Ex.phase === 'place' && !S.allReady(Ex)) { l.push(['auto', L('Расставить за всех', 'Place for everyone'), function () { A.party.autoPlace(); }]); }
      if (s.k === 'shot' || s.k === 'start') { l.push(['next', L('Дальше', 'Next'), function () { A.party.next(); }]); }
      if (s.k === 'turn' && G.endsAt) { l.push(['more', L('+30 с', '+30 s'), function () { A.party.extend(30); }]); }
      l.push(['menu', L('Меню', 'Menu'), function () { self.menu(); }]);
      this.controls(l);
      this.paintAnn();
      this.tickPaint();
    },
    paintPlace: function (Ex) {
      var wrap = el('div', 'bs-place', null, this.arena);
      Ex.seats.forEach(function (p, k) {
        var ready = S.ready(Ex, p);
        var card = el('div', 'bs-panel bs-pcard' + (ready ? ' is-ready' : '') + (G.players[p] && !online(p) ? ' is-offline' : ''), null, wrap);
        card.setAttribute('data-seat', p);
        el('div', 'bs-pcard-name', (p === hostId() ? '★ ' : '') + nm(p), card);
        A.art();
        var fog = el('div', 'bs-fog bs-clip', null, card);
        var sea = el('div', 'bs-water', null, fog);
        el('div', 'bs-rose bs-a-rose', null, sea);
        el('div', 'bs-fog-grid', null, fog);
        loopDelay(el('div', 'bs-water-l', null, el('div', 'bs-glow', null, fog)), 36000);
        loopDelay(el('div', 'bs-mist bs-mist--1', null, fog), 14000, k * 5000);
        loopDelay(el('div', 'bs-mist bs-mist--2', null, fog), 19000, k * 7000);
        A.ship(fog, 'bs-fog-ship' + (k ? ' is-flip' : ''));
        var st = el('div', 'bs-pcard-state', null, card);
        if (ready) { el('span', 'bs-stamp', L('Готов!', 'Ready!'), st); }
        else {
          el('span', '', L('Расставляет флот', 'Placing the fleet'), st);
          var dots = el('span', 'bs-dots', null, st); el('i', '', null, dots); el('i', '', null, dots); el('i', '', null, dots);
        }
        if (k === 0) {
          var mid = el('div', 'bs-place-mid', null, wrap);
          el('div', 'bs-mid-kicker', L('Партия ', 'Game ') + G.games, mid);
          el('div', 'bs-mid-big', L('Расставьте корабли', 'Place your ships'), mid);
          el('div', 'bs-mid-sub', L('на своих телефонах — телевизор ваш флот не видит', 'on your phones — the TV never sees your fleet'), mid);
          A.legend(mid);
          el('div', 'bs-mid-rules', A.optsSummary(), mid);
        }
      });
    },
    /* the battle: two seas with their plates and fleets, the middle column. Built once per game (and quality level);
       a repaint updates it in place — the plates, the cells that changed, the fleets, the middle — so the TV has no
       screen to rebuild at the moment of an impact */
    paintBattle: function (s, Ex) {
      var self = this, shot = s.k === 'shot' ? s : null, stg = shot ? shotStage(shot) : -1, shooter = shot ? shot.r.by : Ex.turn;
      var key = G.games + ':' + Ex.seats.join(',') + ':' + Gfx.level();
      if (this.bkey !== key || !this.bwrap || this.bwrap.parentNode !== this.arena) {
        TV.clear(this.arena);
        this.bkey = key;
        this.bwrap = el('div', 'bs-battle', null, this.arena);
        this.sides = {};
        Ex.seats.forEach(function (p, k) {
          var side = el('div', 'bs-side', null, self.bwrap);
          side.setAttribute('data-seat', p);
          var plate = el('div', 'bs-plate', null, side);
          var S1 = self.sides[p] = { side: side, plate: plate, name: el('span', 'bs-plate-name', '', plate), sub: el('span', 'bs-plate-sub', '', plate), board: null };
          S1.fleet = el('div', 'bs-fleet', null, side);
          if (k === 0) { self.midEl = el('div', 'bs-mid', null, self.bwrap); }
        });
      }
      if (this.fxEl && this.fxEl.parentNode) { this.fxEl.parentNode.removeChild(this.fxEl); }
      this.fxEl = null;
      var boards = {};
      Ex.seats.forEach(function (p, k) {
        var S1 = self.sides[p];
        S1.side.className = 'bs-side' + (k ? ' is-right' : ' is-left') + (s.k !== 'start' && shooter && shooter !== p ? ' is-target' : '');
        S1.plate.className = 'bs-plate' + (shooter === p ? ' is-turn' : '') + (G.players[p] && !online(p) && !G.players[p].gone ? ' is-offline' : '');
        S1.name.textContent = (p === hostId() ? '★ ' : '') + nm(p);
        S1.sub.textContent = S.afloat(Ex, p) + ' ' + S.shipsWord(S.afloat(Ex, p)) + L(' на плаву', ' afloat');
        var lastShot = lastBy(S.other(Ex, p)), marks = shownMarks(p, s, Ex);
        var opts = { last: !shot && lastShot ? lastShot.i : null, cls: (shot && shot.r.to === p && shot.r.res !== 'miss' ? 'is-shake' : '') };
        if (!S1.board || !syncBoard(S1.board, p, marks, opts)) {
          if (S1.board && S1.board.parentNode) { S1.board.parentNode.removeChild(S1.board); }
          S1.board = boardEl(S1.side, p, marks, opts);
          S1.side.insertBefore(S1.board, S1.fleet);
        }
        var b = S1.board;
        /* the shake of the target sea: timed once per shot (the board lives on, a new delay would make it jump) */
        if (shot && shot.r.to === p && shot.r.res !== 'miss') { if (b.shakeN !== shot.n) { b.shakeN = shot.n; anim(b, FLIGHT_MS, shot); } }
        else if (b.shakeN) { b.shakeN = null; b.style.animationDelay = ''; }
        boards[p] = b;
        TV.clear(S1.fleet);
        S.fleetLeft(Ex, p).forEach(function (x) {
          var sunkNow = shot && shot.r.to === p && shot.r.res === 'sunk' && stg < 2 && x.sunk && x.n === shot.r.size;
          A.bar(x.n, x.sunk && !sunkNow ? 'is-sunk' : '', S1.fleet);
        });
      });
      TV.clear(this.midEl);
      this.paintMid(this.midEl, s, Ex, shooter);
      this.boards = boards;
      if (shot) { this.paintShot(shot, Ex, boards, stg); }
    },
    paintMid: function (mid, s, Ex, shooter) {
      var right = Ex.seats.indexOf(shooter) === 0;
      if (s.k === 'start') {
        el('div', 'bs-mid-kicker', L('Все готовы', 'Everyone is ready'), mid);
        el('div', 'bs-mid-big bs-tobattle tv-anim-pop', L('В бой!', 'To battle!'), mid);
        el('div', 'bs-mid-sub', L('Первым стреляет ', 'First to fire: ') + nm(Ex.first), mid);
        return;
      }
      el('div', 'bs-mid-kicker', s.k === 'shot' ? L('Залп', 'Salvo') : L('Стреляет', 'Firing'), mid);
      el('div', 'bs-mid-name', nm(shooter), mid);
      var arrow = el('div', 'bs-arrow' + (right ? ' is-right' : ' is-left'), null, mid);
      el('span', '', right ? '➜' : '➜', arrow);
      if (s.k === 'shot') { el('div', 'bs-mid-coord', coord(s.r.i), mid); }
      else {
        var last = Ex.last;
        el('div', 'bs-mid-sub', last ? L('Прошлый: ', 'Last: ') + nm(last.by) + ' · ' + coord(last.i) + ' · ' + resWord(last.res) : L('Первый выстрел', 'The first shot'), mid);
        if (G.lastAuto && last && G.lastAuto === last.by) { el('div', 'bs-mid-note', L('(время вышло)', '(time ran out)'), mid); }
      }
      if (s.k === 'turn' && G.endsAt) {
        var tb = el('div', 'bs-timer', null, mid);
        this.tNum = el('div', 'tv-num tv-num--s bs-timer-num', '', tb);
        var tr = el('div', 'tv-progress tv-progress--thick', null, tb);
        this.tBar = el('div', 'tv-progress-bar', null, tr);
      }
      var sc = el('div', 'bs-score', null, mid);
      Ex.seats.forEach(function (p) {
        var st = Ex.stat[p], row = el('div', 'bs-score-row', null, sc);
        el('span', 'bs-score-name', nm(p), row);
        el('span', 'bs-score-val', st.hits + '/' + st.shots + ' · ' + S.accuracy(st) + '%', row);
      });
      var wins = Ex.seats.filter(function (p) { return G.wins[p]; });
      if (wins.length || G.games > 1) { el('div', 'bs-mid-line', L('Счёт вечера ', 'Tonight ') + (G.wins[Ex.seats[0]] || 0) + ' : ' + (G.wins[Ex.seats[1]] || 0), mid); }
      var sp = spectators().length;
      if (sp) { el('div', 'bs-mid-line', L('Зрителей: ', 'Spectators: ') + sp, mid); }
    },
    /* the shell's flight from the shooter's side to the cell (a muzzle flash, a parabola, a trail of smoke), the splash
       (a water column, ripples, foam, drops) or the explosion (a flash, a fireball, a shock wave, sparks, debris, smoke),
       a sunk ship burning and going down (leaving a wreck in an oil slick), the caption */
    paintShot: function (s, Ex, boards, stg) {
      var r = s.r, tb = boards[r.to], cell = tb.cells[r.i], fx = this.fxEl = el('div', 'bs-fx', null, this.arena), k, q = Gfx.q();
      /* fewer pieces below «high» (Gfx): the trail's puffs, drops and sparks, debris, smoke, bubbles */
      var nTrail = [4, 7, 14][q], nBits = [3, 5, 8][q], nDebris = [0, 3, 6][q], nBubble = [0, 3, 5][q];
      var c = offsetIn(cell, this.arena), cx = c.x + cell.offsetWidth / 2, cy = c.y + cell.offsetHeight / 2;
      var sb = boards[r.by], o = offsetIn(sb, this.arena), sx = o.x + sb.offsetWidth / 2, sy = o.y + sb.offsetHeight * 0.55;
      if (stg === 0) {
        var H = 300, dx = cx - sx, dy = cy - sy;
        var mz = el('div', 'bs-muzzle', null, fx);
        mz.style.left = sx + 'px'; mz.style.top = sy + 'px';
        anim(mz, 0, s); anim(el('b', '', null, mz), 0, s);
        /* the trail: puffs along the arc, each appearing as the shell passes */
        for (k = 1; k <= nTrail; k++) {
          var t = k / (nTrail + 1) * 0.94, pf = el('div', 'bs-trail', null, fx);
          pf.style.left = (sx + dx * t) + 'px'; pf.style.top = (sy + dy * t - 4 * H * t * (1 - t)) + 'px';
          anim(pf, t * FLIGHT_MS, s);
        }
        var fly = el('div', 'bs-shell-x', null, fx);
        fly.style.left = sx + 'px'; fly.style.top = sy + 'px';
        fly.style.setProperty('--dx', dx + 'px'); fly.style.setProperty('--dy', dy + 'px');
        var arc = el('div', 'bs-shell-y', null, fly);
        arc.style.setProperty('--h', -H + 'px');
        el('div', 'bs-shell', null, arc);
        anim(fly, 0, s); anim(arc, 0, s); anim(arc.firstChild, 0, s);
        var aim = el('div', 'bs-aim', null, fx);
        aim.style.left = cx + 'px'; aim.style.top = cy + 'px';
        anim(aim, 0, s);
        return;
      }
      var kind = r.res === 'miss' ? 'splash' : 'boom';
      var hit = el('div', 'bs-' + kind + (r.res === 'sunk' ? ' is-big' : ''), null, fx);
      hit.style.left = cx + 'px'; hit.style.top = cy + 'px';
      var parts = kind === 'splash' ? (q ? ['bs-ripple', 'bs-ripple bs-ripple--2', 'bs-ripple bs-ripple--3', 'bs-foam', 'bs-col bs-col--l', 'bs-col bs-col--r'] : ['bs-ripple', 'bs-foam']) :
        (q ? ['bs-flash', 'bs-shock', 'bs-smk', 'bs-smk bs-smk--2', 'bs-smk bs-smk--3'] : ['bs-flash', 'bs-smk']);
      if (q === 1) { parts.splice(kind === 'splash' ? 2 : 4, 1); }
      parts.forEach(function (cls) { anim(el('b', cls, null, hit), FLIGHT_MS, s); });
      for (k = 0; k < nBits; k++) { anim(el('i', 'bs-bit bs-bit--' + Math.round(k * 8 / nBits), null, hit), FLIGHT_MS, s); }
      if (kind === 'boom') { for (k = 0; k < nDebris; k++) { anim(el('i', 'bs-debris bs-debris--' + Math.round(k * 6 / nDebris), null, hit), FLIGHT_MS, s); } }
      anim(el('b', 'bs-core', null, hit), FLIGHT_MS, s);
      anim(hit, FLIGHT_MS, s);
      if (r.res === 'sunk' && stg === 1) {
        var first = tb.cells[r.ship[0]], lastc = tb.cells[r.ship[r.ship.length - 1]], a = offsetIn(first, this.arena), z = offsetIn(lastc, this.arena);
        var vert = r.ship.length > 1 && r.ship[1] - r.ship[0] === 10, n = r.ship.length;
        var wreck = el('div', 'bs-wreck' + (vert ? ' is-v' : ''), null, fx);
        wreck.style.left = a.x + 'px'; wreck.style.top = a.y + 'px';
        wreck.style.width = (z.x + lastc.offsetWidth - a.x) + 'px'; wreck.style.height = (z.y + lastc.offsetHeight - a.y) + 'px';
        anim(el('b', 'bs-oil', null, wreck), FLIGHT_MS + 500, s);
        var hull = el('div', 'bs-wreck-ship', null, wreck);
        ['bs-wreck-a bs-a-s' + n, 'bs-wreck-b bs-a-w' + n].forEach(function (x) {
          var im = el('i', x, null, hull);
          if (vert) { im.style.width = (n * 100) + '%'; im.style.height = (100 / n) + '%'; }
          anim(im, FLIGHT_MS, s);
        });
        anim(hull, FLIGHT_MS, s);
        for (k = 0; k < n; k++) {
          var fl = el('b', 'bs-wreck-fire', null, wreck);
          fl.style.left = (vert ? 50 : (k + 0.5) / n * 100) + '%'; fl.style.top = (vert ? (k + 0.5) / n * 100 : 50) + '%';
          anim(fl, FLIGHT_MS + 80 * k, s);
        }
        for (var b5 = 0; b5 < nBubble; b5++) { anim(el('i', 'bs-bubble bs-bubble--' + Math.round(b5 * 5 / nBubble), null, wreck), FLIGHT_MS + 600, s); }
      }
      var cap = el('div', 'bs-caption is-' + r.res + (r.winner ? ' is-win' : ''), null, fx);
      var tbo = offsetIn(tb, this.arena);
      /* the caption sits in the half of the sea away from the cell, so the explosion stays in view */
      cap.style.left = (tbo.x + tb.offsetWidth / 2) + 'px'; cap.style.top = (tbo.y + tb.offsetHeight * (r.i >= 50 ? 0.3 : 0.72)) + 'px';
      el('div', 'bs-caption-word', resWord(r.res) + (r.res === 'miss' ? '' : '!'), cap);
      var sub = r.winner ? L('Весь флот потоплен!', 'The whole fleet is sunk!') : (r.res === 'sunk' ? S.shipName(r.size) + (r.again ? L(' · стреляй ещё', ' · fire again') : '') : (r.again ? L('Стреляй ещё!', 'Fire again!') : ''));
      if (sub) { el('div', 'bs-caption-sub', sub, cap); }
      anim(cap, FLIGHT_MS, s);
      this.caption = cap;
    },
    paintAnn: function () {
      var a = G.ann, show = a && a.until > now();
      this.annEl.classList.toggle('is-on', !!show);
      if (show && this.annEl.n !== a.n) {
        this.annEl.n = a.n;
        TV.clear(this.annEl);
        el('div', 'bs-ann-title', a.title, this.annEl);
        if (a.text) { el('div', 'bs-ann-text', a.text, this.annEl); }
      }
    },
    paintReacts: function () {
      if (!this.reactEl || !this.reactEl.parentNode) { return; }
      var t = now(), live = reacts.filter(function (r) { return t - r.at < 3500; }), self = this;
      if (live.length === (this.reactN || 0) && live.length === 0) { return; }
      this.reactN = live.length;
      TV.clear(this.reactEl);
      live.forEach(function (r) {
        var b = el('div', 'bs-react', [el('b', '', r.text), ' ' + r.who], self.reactEl);
        b.style.left = (560 + r.x * 160) + 'px';
        b.style.animationDelay = (-(t - r.at) / 1000).toFixed(2) + 's';
      });
    },
    tickPaint: function () {
      var f = TV.focused();
      /* «low»: the fires, the ring and the arrow step four times a second through data-t (game.css), no animations */
      var ph = Gfx.level() === 'low' ? String(Math.floor(now() / 250) % 4) : null;
      if (this.arena && this.arena.getAttribute('data-t') !== ph) { if (ph === null) { this.arena.removeAttribute('data-t'); } else { this.arena.setAttribute('data-t', ph); } }
      if (!TV.dialogOpen() && this.ctrl && this.ctrl.firstChild && (!f || !document.body.contains(f)) && TV.current().name === 'game') { TV.focus(this.ctrl.firstChild, true); }
      if (G && G.ann && (G.ann.until > now()) !== this.annEl.classList.contains('is-on')) { this.paintAnn(); }
      this.paintReacts();
      if (!G || !G.started || !G.step || G.phase !== 'game') { return; }
      var s = G.step;
      if (s.k === 'shot') {
        /* the flight -> the impact -> the ship gone down: repaint (and sound) at those moments */
        var stage = shotStage(s);
        if (this.shotStage !== s.n + ':' + stage) {
          var was = this.shotStage;
          this.shotStage = s.n + ':' + stage;
          if (was !== undefined && stage === 1) { A.cue(s.r.res === 'miss' ? 'splash' : 'boom'); }
          if (was !== undefined && stage === 2 && s.r.res === 'sunk') { A.cue('sink'); }
          this.paint();
          return;
        }
      }
      if (this.tNum && this.tNum.parentNode) {
        var lft = A.party.left(), total = G.total || 30000, sec = Math.ceil(lft / 1000);
        if (this.tNum.textContent !== String(sec) && sec <= 5 && sec > 0 && !G.paused) { A.cue('tick'); }
        this.tNum.textContent = String(sec);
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
      btns.push({ label: L('Исключить игрока', 'Remove a player'), onPick: function () { self.resumeOnShow = !wasPaused; TV.go('kick'); } });
      btns.push({ label: L('Закончить партию', 'End this game'), onPick: function () {
        TV.dialog({ title: L('Закончить партию?', 'End this game?'), text: L('Партия закончится без победителя, все вернутся в комнату ожидания.', 'The game ends with no winner and everyone goes back to the lobby.'),
                    buttons: [{ label: L('Нет', 'No'), primary: true, onPick: function () { if (!wasPaused) { A.party.resume(); } } }, { label: L('Да', 'Yes'), onPick: function () { A.party.backToLobby(); TV.home(); TV.go('lobby'); } }] });
      } });
      btns.push({ label: L('Выйти в меню', 'To the menu'), onPick: function () { TV.home(); } });
      TV.dialog({ title: L('Пауза', 'Pause'), text: L('Бой можно продолжить и после выхода в меню.', 'You can continue the battle after going to the menu.'), buttons: btns,
                  onClose: function () { if (!wasPaused) { A.party.resume(); } } });
    },
    onKey: function (key) {
      if (key === TV.KEY.BACK) { this.menu(); return true; }
      if (key === TV.KEY.PLAYPAUSE || key === TV.KEY.PAUSE || key === TV.KEY.PLAY) { if (G.paused) { A.party.resume(); } else { A.party.pause(); } return true; }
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
      el('p', 'tv-lead', L('Исключённый игрок проигрывает бой, победа достаётся сопернику. Телефон вернётся на экран входа.', 'A removed player loses the battle and the other one wins. Their phone goes back to the join screen.'), ui.body);
      var grid = el('div', 'bs-kick tv-mt-2', null, ui.body);
      var list = G && G.E ? G.E.seats.filter(function (p) { return G.players[p] && !G.players[p].gone; }) : [];
      list.forEach(function (id, i) {
        var c = el('div', 'bs-pchip', null, grid);
        c.setAttribute('data-focus', '');
        c.setAttribute('data-id', 'k-' + i);
        if (!i) { c.setAttribute('data-autofocus', ''); }
        el('span', 'bs-pchip-name', nm(id), c);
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
      root.classList.add('bs-final-screen');
      var ui = TV.layout(root, { title: A.title(), sub: L('Итоги', 'Results'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var wrap = el('div', 'bs-final', null, ui.body);
      var lft = el('div', 'bs-final-left', null, wrap);
      var ban = el('div', 'bs-winner tv-anim-pop', null, lft);
      var art = el('div', 'bs-winner-art', null, ban);
      A.ship(art, 'bs-winner-ship');
      el('div', 'bs-winner-flag', null, art);
      el('div', 'tv-eyebrow', w ? (Ex.gone ? L('Соперник покинул бой', 'The other player left') : L('Весь флот соперника на дне', 'The whole enemy fleet is sunk')) : L('Бой окончен', 'The battle is over'), ban);
      el('div', 'bs-winner-name', w ? nm(w) : L('Без победителя', 'No winner'), ban);
      el('div', 'bs-winner-sub', L('Партия ', 'Game ') + G.games + L(' · выстрелов: ', ' · shots: ') + Ex.moves + (w ? L(' · уцелело кораблей: ', ' · ships left: ') + S.afloat(Ex, w) : ''), ban);
      var row = el('div', 'tv-row bs-final-btns', null, lft);
      row.appendChild(TV.button(L('Реванш', 'Rematch'), function () { if (A.party.rematch()) { TV.home(); TV.go('game'); } else { TV.home(); TV.go('lobby'); } }, 'tv-btn--primary', { id: 'again', autofocus: true }));
      row.appendChild(TV.button(L('Другие игроки', 'New players'), function () { A.party.backToLobby(); TV.home(); TV.go('lobby'); }, '', { id: 'lobby' }));
      row.appendChild(TV.button(L('В меню', 'Menu'), function () { self.leave(); }, '', { id: 'menu' }));
      var voters = Ex.seats.filter(function (p) { return G.players[p] && !G.players[p].gone; });
      var nv = room && voters.length && room.voteButtons ? room.voteButtons([row.children[0], row.children[1], row.children[2]], { key: 'final' + G.games + ':' + Date.now(), players: voters }) : null;
      if (nv) { el('div', 'bs-vote', [nv.badge()], lft); }
      var right = el('div', 'bs-panel bs-final-right', null, wrap);
      el('div', 'tv-eyebrow', L('Счёт за вечер: ', 'Tonight\'s score: ') + (G.wins[Ex.seats[0]] || 0) + ' : ' + (G.wins[Ex.seats[1]] || 0), right);
      var head = el('div', 'bs-frow bs-frow--head', null, right);
      el('span', 'bs-fcell bs-fname', L('Игрок', 'Player'), head);
      el('span', 'bs-fcell', L('Победы', 'Wins'), head);
      el('span', 'bs-fcell', L('Попал', 'Hits'), head);
      el('span', 'bs-fcell', L('Точность', 'Accuracy'), head);
      el('span', 'bs-fcell', L('Потопил', 'Sunk'), head);
      var order = Ex.seats.slice().sort(function (a, b) { return (a === w ? -1 : (b === w ? 1 : 0)); });
      order.forEach(function (p, i) {
        var st = Ex.stat[p] || {}, r = el('div', 'bs-frow' + (p === w ? ' is-won' : ''), null, right);
        r.setAttribute('data-focus', ''); r.setAttribute('data-id', 'f-' + i);
        el('span', 'bs-fcell bs-fname', (p === w ? '★ ' : '') + nm(p), r);
        el('span', 'bs-fcell', String(G.wins[p] || 0), r);
        el('span', 'bs-fcell', st.hits + ' / ' + st.shots, r);
        el('span', 'bs-fcell', S.accuracy(st) + '%', r);
        el('span', 'bs-fcell', String(st.sunk), r);
      });
      var tt = G.tot || {}, anyTot = Ex.seats.some(function (p) { return tt[p] && tt[p].games > 1; });
      el('div', 'bs-final-note', L('Попал: попадания / выстрелы. ', 'Hits: hits / shots. ') + (anyTot ? L('За вечер: ', 'Tonight: ') + Ex.seats.map(function (p) { var t = tt[p] || {}; return nm(p) + ' ' + (t.shots ? Math.round(100 * t.hits / t.shots) : 0) + '%'; }).join(' · ') + '.' : ''), right);
      if (w && E().fleet[w]) {
        var fw = el('div', 'bs-final-fleet', null, right);
        el('div', 'tv-eyebrow', L('Флот победителя', 'The winner\'s fleet'), fw);
        boardEl(fw, w, S.own(Ex, w), { cls: 'is-mini is-own', own: true });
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
