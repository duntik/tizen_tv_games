/* «Перудо» / Perudo — the game with phones: the room on the party hub, the lobby (players, spectators, the host), the
   round machine (roll -> turns -> a call -> the reveal -> the next round), the phone views and the TV screens: lobby,
   the table, kick, final. The dice of a round live only in G.E (memory + localStorage) and reach the TV DOM only
   during the reveal; each phone gets its own dice and nobody else's. */
(function () {
  'use strict';
  var A = Pr, P = Perudo, el = TV.el;
  var room = null, G = null, hubStatus = 'connected', role = null;
  var SESSION = Math.random().toString(36).slice(2, 7);   /* view ids never repeat across TV restarts */
  var cur = {}, seq = 0, reacts = [], reactAt = {};
  /* the round's animation clock (ms from the start of the step), kept with the step so a TV restart resumes it:
     roll — each cup shakes ROLL_SHAKE (one after another, ROLL_STAG apart), then slams down;
     reveal — the stamp, then from CALL_MS each cup lifts (LIFT_STAG apart), its dice tumble out TUMBLE_AT later
     (TUMBLE_MS, DIE_STAG apart), all dice spread into rows at spreadAt, the count from countAt, the verdict. */
  var ROLL_MS = 2600, ROLL_SHAKE = 1450, ROLL_STAG = 110;
  var CALL_MS = 1400, LIFT_STAG = 130, TUMBLE_AT = 170, TUMBLE_MS = 650, DIE_STAG = 45, LOSS_AT = 350;

  function now() { return Date.now(); }
  var lastSaved = '';
  function save() {
    if (!G) { return; }
    var s = JSON.stringify(G);
    if (s !== lastSaved) { lastSaved = s; try { window.localStorage.setItem('tv.perudo.party', s); } catch (e) { lastSaved = ''; } }
  }
  function fresh(code) { return { code: code, phase: 'lobby', players: {}, order: [], started: false, games: 0, wins: {}, hist: [] }; }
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
  function alive(id) { return seated(id) && G.E.count[id] > 0; }
  function online(id) { var p = room && room.player(id); return !!(p && p.online); }
  function spectators() { return present().filter(function (e) { return !alive(e.id); }).map(function (e) { return e.id; }); }
  function ensure(hp) {
    var e = G.players[hp.id];
    if (!e) {
      e = G.players[hp.id] = { id: hp.id, name: hp.name, gone: false, watch: !!(G.started && G.phase !== 'lobby') || players().length >= P.MAX };
      G.order.push(hp.id);
    }
    e.name = hp.name; e.gone = false;
    return e;
  }
  function drop(id) { delete G.players[id]; var i = G.order.indexOf(id); if (i >= 0) { G.order.splice(i, 1); } }

  /* -------------------------------------------------------------- the flow */
  function setStep(k, data) {
    var s = data || {};
    s.k = k;
    G.stepSeq = (G.stepSeq || 0) + 1;
    s.n = G.stepSeq;
    s.t0 = now();
    G.step = s;
    G.endsAt = 0; G.total = 0; G.paused = false;
    if (k === 'turn' && G.opts.timer) { G.endsAt = now() + G.opts.timer * 1000; G.total = G.opts.timer * 1000; }
    G.tk = 0; G.tkSecs = G.opts.timer || 0;
    closeNext();
    changed();
  }
  function st(pid) { G.st = G.st || {}; return (G.st[pid] = G.st[pid] || { bids: 0, dudo: 0, dudoOk: 0, calza: 0, calzaOk: 0 }); }
  function stat(key, add) { var s = TV.store.get('stats', {}) || {}; s[key] = (s[key] || 0) + (add || 1); TV.store.set('stats', s); }

  function startGame() {
    var list = players(), n = list.length;
    if (n < P.MIN) { TV.sfx('bad'); TV.toast(L('Нужно хотя бы 2 игрока — сейчас ', 'You need at least 2 players — now ') + n); return false; }
    if (n > P.MAX) { TV.sfx('bad'); TV.toast(L('Не больше 6 игроков — остальные могут смотреть', 'No more than 6 players — the rest can watch')); return false; }
    var ids = list.map(function (e) { return e.id; });
    if (role) { role.close(); }
    G.started = true; G.phase = 'game';
    G.opts = JSON.parse(JSON.stringify(A.cfg));
    G.E = P.newGame(ids, G.opts, SESSION + ':' + now());
    G.games = (G.games || 0) + 1;
    G.st = {}; G.draft = {}; G.rules = {};
    cur = {};
    startRound();
    return true;
  }
  A.party.start = startGame;

  function startRound() {
    var Ex = E();
    P.roll(Ex);
    G.draft = {};
    stat('rounds');
    setStep('roll');
    A.cue('roll', { n: Ex.seats.filter(function (p) { return Ex.count[p] > 0; }).length, shake: ROLL_SHAKE, stagger: ROLL_STAG });
  }
  function doBid(pid, q, f, auto) {
    var r = P.bid(E(), pid, q, f);
    if (r !== true) { return false; }
    st(pid).bids++;
    G.lastAuto = auto ? pid : null;
    A.cue('bid');
    setStep('turn');
    return true;
  }
  function doCall(pid, kind) {
    var Ex = E(), r = P.resolve(Ex, pid, kind);
    if (!r) { return false; }
    var tbl = P.table(Ex, r.bid.f), hits = tbl.filter(function (x) { return x.hit; }).length;
    P.apply(Ex, r);
    var s = st(pid);
    s[kind]++;
    if (r.right) { s[kind + 'Ok']++; }
    stat(kind);
    var step = Math.max(220, Math.min(450, Math.round(3600 / Math.max(1, hits))));
    var cups = Ex.seats.filter(function (p) { return r.before[p] > 0; }), most = 1;
    cups.forEach(function (p) { most = Math.max(most, r.before[p]); });
    var spreadAt = CALL_MS + (cups.length - 1) * LIFT_STAG + TUMBLE_AT + TUMBLE_MS + (most - 1) * DIE_STAG + 250;
    var countAt = spreadAt + 650, verdictAt = countAt + hits * step + 500;
    setStep('reveal', { r: r, tbl: tbl, hits: hits, every: step, spreadAt: spreadAt, countAt: countAt, verdictAt: verdictAt, doneAt: verdictAt + 1800 });
    A.cue('call');
    A.cue('stamp', { at: 0.24 });
    return true;
  }
  function revealDone(s) { return s && s.k === 'reveal' && now() - s.t0 >= s.doneAt; }
  function afterReveal() {
    var s = G.step;
    if (!s || s.k !== 'reveal') { return; }
    if (!revealDone(s)) { A.hush(); s.t0 = now() - s.doneAt; s.done = true; changed(); return; }     /* the first press skips the animation */
    if (E().winner) { finish(); return; }
    startRound();
  }
  function finish() {
    var Ex = E(), w = Ex.winner;
    closeNext();
    G.phase = 'end';
    if (w) { G.wins[w] = (G.wins[w] || 0) + 1; }
    G.hist.push({ no: G.games, winner: w || null, rounds: Ex.round, at: now() });
    if (G.hist.length > 30) { G.hist.shift(); }
    stat('games');
    A.cue('win');
    cur = {};
    changed();
  }
  A.party.finish = finish;

  /* ------------------------------------------------------------------ phones */
  function header() { return A.title() + (G && G.E && G.started ? L(' · раунд ', ' · round ') + G.E.round : ''); }
  function diceLine(pid) { return (E().dice[pid] || []).join('  '); }
  function bidStr(b) { return b ? P.bidText(b.q, b.f) : ''; }
  function choiceView(kind, title, text, options, meta, repeat) {
    var v = { type: 'choice', title: title, text: text, options: options };
    if (repeat) { v.repeat = true; }
    return { view: v, kind: kind, meta: meta || {} };
  }
  function msg(title, text, state, icon) { return { view: { type: 'message', title: title, text: text, state: state || 'neutral', icon: icon || '' }, kind: 'msg' }; }
  function rulesText() {
    var o = G && G.opts ? G.opts : A.cfg, t = [];
    t.push(L('Ставка — сколько костей одной грани на всём столе. Каждая ставка выше прошлой: больше костей или та же цифра выше.', 'A bid says how many dice of one face are on the whole table. Each bid must be higher: more dice, or the same number of a higher face.'));
    if (o.wild) { t.push(L('Единицы — джокеры. На единицы — вдвое меньше (вверх), с единиц — вдвое больше плюс одна.', 'Ones are wild. On ones: half the count (rounded up); back from ones: twice plus one.')); }
    t.push(L('«Не верю!» — вскрываемся: меньше, чем в ставке, — теряет ставивший, иначе — ты.', '“I doubt it!” — cups up: fewer than bid, the bidder loses a die; otherwise you do.'));
    if (o.calza) { t.push(L('«Точно!» — ровно столько: угадал — +1 кость, нет — −1.', '“Spot on!” — exactly that many: right, +1 die; wrong, −1.')); }
    if (o.palifico) { t.push(L('Палифико: у кого впервые одна кость — раунд без джокеров, грань не меняется.', 'Palifico: first time down to one die — a round without jokers, the face stays.')); }
    return t.join(' ');
  }
  /* the phone page draws `dice` as pip dice in a tray and plays the cup once per `roll` key (older pages show `word`) */
  function rollKey() { return G.code + '-' + G.games + '-' + E().round; }
  function diceCard(pid, sub) {
    var n = (E().dice[pid] || []).length;
    return { view: { type: 'card', hint: L('Твои кости · ', 'Your dice · ') + n, word: diceLine(pid), sub: sub, warn: L('Кости видишь только ты!', 'Only you can see your dice!'),
                     dice: (E().dice[pid] || []).slice(), diceStar: true, roll: rollKey(), diceTip: L('Нажми — спрятать под стакан', 'Tap to hide them under the cup'),
                     actions: [{ id: 'rules', text: L('Правила', 'Rules'), color: 'gray' }], repeat: true }, kind: 'dice' };
  }
  function tableLine() {
    var Ex = E(), b = Ex.bid;
    return b ? L('На столе: ', 'On the table: ') + bidStr(b) + ' (' + nm(b.by) + ')' : L('Ставок ещё нет', 'No bids yet');
  }
  function turnView(pid) {
    var Ex = E(), b = Ex.bid, total = P.total(Ex), wild = P.wild(Ex), cards = [], f, d = G.draft[pid] = G.draft[pid] || {};
    var best = 2, bn = -1;
    for (f = 1; f <= 6; f++) {
      var min = P.minQty(Ex, f), has = P.has(Ex, pid, f);
      if (min !== null && has > bn) { bn = has; best = f; }
      var c = { id: 'f' + f, kicker: L('Ставка: ', 'Bid: ') + P.faceName(f), short: String(f) + (f === 1 && wild ? '★' : '') };
      if (min === null) {
        c.state = 'used';
        c.title = '—';
        c.text = !b && f === 1 && wild ? L('Первая ставка раунда — не на единицы.', 'The first bid of a round can\'t be on ones.')
          : (Ex.palifico ? L('Палифико: грань не меняется.', 'Palifico: the face can\'t change.') : L('Выше уже некуда.', 'Nothing higher is possible.'));
        c.actions = [{ id: 'bid', text: L('Нельзя', 'Not allowed'), off: true }];
      } else {
        var q = d[f] === undefined || d[f] < min ? min : Math.min(d[f], total);
        d[f] = q;
        c.title = P.bidText(q, f);
        c.text = L('У тебя: ', 'You have: ') + has + L(' · можно ', ' · allowed ') + min + '–' + total;
        if (b && b.f === f) { c.badge = L('на столе', 'on the table'); c.state = 'hot'; }
        else if (has === 0) { c.state = 'hidden'; }
        else { c.state = 'open'; }
        c.actions = [{ id: 'up', text: '+1', color: 'blue', off: q >= total }, { id: 'dn', text: '−1', color: 'gray', off: q <= min },
                     { id: 'bid', text: L('Ставлю: ', 'Bid: ') + P.bidText(q, f), color: 'green' }];
      }
      cards.push(c);
    }
    var start = b ? b.f : best;
    var acts = [];
    if (b) { acts.push({ id: 'dudo', text: L('Не верю!', 'I doubt it!'), color: 'red' }); }
    if (b && P.canCalza(Ex, pid)) { acts.push({ id: 'calza', text: L('Точно!', 'Spot on!'), color: 'yellow' }); }
    /* compact: on a small phone the card with its buttons and «I doubt it!» must fit without scrolling */
    var v = { type: 'hand', repeat: true, warn: false,
              title: L('Твой ход', 'Your turn') + (Ex.palifico ? L(' · палифико', ' · palifico') : '') + ' · ' + tableLine(),
              text: L('Твои кости: ', 'Your dice: ') + diceLine(pid),
              dice: (Ex.dice[pid] || []).slice(), diceStar: true, diceText: L('Твои кости:', 'Your dice:'),
              cards: cards, actions: acts, start: 'f' + start };
    if (G.opts.timer && G.endsAt) { v.timer = { seconds: Math.max(3, G.tkSecs || G.opts.timer) }; }
    return { view: v, kind: 'turn', sid: 't' + G.step.n + '-' + (G.tk || 0) + '-' + pid };
  }
  function resultFor(pid, s) {
    var r = s.r, Ex = E(), who = r.loser, text;
    var line = L('Ставка ', 'The bid: ') + bidStr(r.bid) + L(', на столе — ', ', on the table: ') + r.count + '. ';
    if (r.kind === 'calza' && r.right) {
      text = line + (r.gain ? nm(r.gain) + L(' возвращает кость.', ' gets a die back.') : L('Точно! Кости у всех остаются.', 'Spot on! Everyone keeps their dice.'));
      return msg(L('Точно!', 'Spot on!'), text + nextLine(), pid === r.by ? 'good' : 'neutral', pid === r.by ? '★' : '');
    }
    if (pid === who) {
      var left = Ex.count[pid];
      text = line + (left ? L('У тебя осталось: ', 'You have left: ') + left + ' ' + P.diceWord(left) + '.' : L('Ты выбываешь — дальше смотришь как зритель.', 'You\'re out — from now on you watch.'));
      return msg(L('Минус кость', 'You lose a die'), text + nextLine(), 'bad', '−1');
    }
    text = line + nm(who) + (Ex.count[who] ? L(' теряет кость.', ' loses a die.') : L(' выбывает!', ' is out!'));
    var good = (r.kind === 'dudo' && ((r.right && pid === r.by) || (!r.right && pid === r.bid.by)));
    return msg(good ? L('Ты прав!', 'You were right!') : (r.kind === 'dudo' ? L('Вскрылись', 'Cups up') : L('Не точно', 'Not exact')), text + nextLine(), good ? 'good' : 'neutral', good ? '✓' : '');
  }
  function nextLine() {
    var Ex = E();
    if (Ex.winner) { return ' ' + L('Победитель — ', 'The winner: ') + nm(Ex.winner) + '!'; }
    return Ex.palifico ? ' ' + L('Следующий раунд — палифико (', 'The next round is palifico (') + nm(Ex.palifico) + ').' : '';
  }
  var REACT = [['bluff', 'Блеф!', 'Bluff!'], ['true', 'Верю!', 'I believe it!'], ['wow', 'Ого!', 'Wow!'], ['lol', 'Ха-ха', 'Ha-ha'], ['bold', 'Смело!', 'Bold!'], ['doom', 'Ну всё…', 'It\'s over…']];
  A.REACT = REACT;
  function spectatorView(pid) {
    var Ex = E(), s = G.step || {}, out = seated(pid), t;
    if (s.k === 'reveal') { t = L('Вскрываемся: ', 'Cups up: ') + bidStr(s.r.bid) + '.'; }
    else if (s.k === 'turn') { t = L('Ходит ', 'Now: ') + nm(Ex.turn) + '. ' + tableLine() + '.'; }
    else { t = L('Раунд ', 'Round ') + Ex.round + '.'; }
    var opts = REACT.map(function (r) { return { id: 'r:' + r[0], text: L(r[1], r[2]), color: 'gray' }; });
    return choiceView('spect', out ? L('Ты выбыл — смотри и болей', 'You\'re out — watch and cheer') : L('Ты зритель', 'You\'re a spectator'), t + ' ' + L('Реакции летят на экран.', 'Reactions fly onto the screen.'), opts, {}, true);
  }
  function hostLobbyView() {
    var opts = A.ROWS.map(function (k) { return { id: 'set:' + k, text: A.rowShort(k), color: 'gray' }; });
    opts.push({ id: 'start', text: L('Начать игру', 'Start game'), color: 'green' });
    return choiceView('host', L('Ты ведущий', 'You are the host'), L('Ты настраиваешь партию и играешь вместе со всеми. Игроков: ', 'You set up the game and play like everyone else. Players: ') + players().length + ' / 2–6', opts, {});
  }
  function viewFor(pid) {
    var e = G.players[pid];
    if (!G.started || G.phase === 'lobby') {
      if (role && role.isOpen() && role.id() === pid && !e.watch) { return hostLobbyView(); }
      return choiceView('lobby', e && e.watch ? L('Ты зритель', 'You\'re a spectator') : L('Ты в игре', 'You\'re playing'),
        L('Ждём остальных. ', 'Waiting for the others. ') + A.optsSummary(),
        [e && e.watch ? { id: 'play', text: L('Хочу играть', 'I want to play'), color: 'green' } : { id: 'watch', text: L('Хочу только смотреть', 'I only want to watch'), color: 'gray' }], {});
    }
    var Ex = E();
    if (G.phase === 'end') {
      if (!seated(pid)) { return msg(L('Партия окончена', 'The game is over'), L('Победил(а) ', 'The winner: ') + nm(Ex.winner) + '.', 'neutral', '★'); }
      var won = Ex.winner === pid;
      return msg(won ? L('Победа!', 'You won!') : L('Партия окончена', 'The game is over'),
        (won ? L('Ты последний с костями. ', 'You\'re the last one with dice. ') : L('Победил(а) ', 'The winner: ') + nm(Ex.winner) + '. ') + L('Итоги — на телевизоре.', 'The results are on the TV.'), won ? 'good' : 'neutral', won ? '★' : '');
    }
    if (G.rules && G.rules[pid]) { return choiceView('rules', L('Правила', 'Rules'), rulesText(), [{ id: 'back', text: L('Понятно', 'Got it'), color: 'blue' }], {}); }
    var s = G.step || {};
    if (s.k === 'reveal' && seated(pid)) {
      if (!revealDone(s) && !s.done) {
        return msg(s.r.kind === 'calza' ? L('Точно!', 'Spot on!') : L('Не верю!', 'I doubt it!'),
          nm(s.r.by) + (s.r.kind === 'calza' ? L(' говорит, что ', ' says ') : L(' не верит: ', ' doubts: ')) + bidStr(s.r.bid) +
          (s.r.kind === 'calza' ? L(' — ровно.', ' is exact.') : '.') + L(' Смотри на экран — стаканы поднимаются.', ' Watch the screen — the cups come up.'), 'neutral', '!');
      }
      if (pid === hostId() && online(pid)) {
        var rv = resultFor(pid, s).view;
        return choiceView('hostnext', rv.title, rv.text, [{ id: 'next', text: Ex.winner ? L('Итоги', 'Results') : L('Следующий раунд', 'Next round'), color: 'green' }], {});
      }
      return resultFor(pid, s);
    }
    if (!alive(pid)) { return spectatorView(pid); }
    if (s.k === 'roll') { return diceCard(pid, L('Раунд ', 'Round ') + Ex.round + (Ex.palifico ? L(' · палифико', ' · palifico') : '') + L(' · стаканы трясутся…', ' · the cups are shaking…')); }
    if (s.k === 'turn') {
      if (Ex.turn === pid) { return turnView(pid); }
      return diceCard(pid, L('Ходит ', 'Now: ') + nm(Ex.turn) + ' · ' + tableLine());
    }
    return diceCard(pid, '');
  }
  function push(id, force) {
    if (!room || !G || !G.players[id] || G.players[id].gone) { return; }
    var v = viewFor(id), c = cur[id];
    v.view.header = header();
    if (G.started && G.E && alive(id) && G.phase === 'game') { v.view.score = G.E.count[id] + ' ' + P.diceWord(G.E.count[id]); }
    var key = JSON.stringify(v.view);
    if (!force && c && c.key === key) { return; }
    /* a view with a stable id (the player's own turn) is updated in place: the card they look at and the timer stay */
    v.view.id = v.sid ? 'p' + SESSION + '-' + v.sid : 'p' + SESSION + '-' + (++seq);
    cur[id] = { id: v.view.id, key: key, kind: v.kind, meta: v.meta || {} };
    room.send(id, v.view);
  }
  function pushAll() { var list = present(); for (var i = 0; i < list.length; i++) { push(list[i].id); } }

  /* ----------------------------------------------- «Дальше» from the phones (party.js nextVote) */
  function nextKey() { return 'rv' + G.step.n; }
  function closeNext() { if (room && room.vote && room.vote()) { room.nextVote(null); cur = {}; } }
  function syncNext() {
    if (!room || !room.nextVote || !G || !G.started || G.phase !== 'game' || !G.step || !revealDone(G.step)) { return; }
    var key = nextKey(), v = room.vote();
    if (v && v.key === key) { return; }
    var h = hostId();
    if (h && online(h)) { return; }                       /* the host presses «Next» at once from their own phone */
    var ids = G.E.seats.filter(function (p) { return G.players[p] && !G.players[p].gone && online(p) && !(G.rules && G.rules[p]); });
    if (!ids.length) { return; }
    room.nextVote({ key: key, players: ids, onPass: function () { if (G && G.step && G.step.k === 'reveal' && nextKey() === key) { afterReveal(); } } });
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
        if (i.resumed && saved && saved.code === i.code && saved.players) { G = saved; }
        else {
          if (saved && saved.started && saved.phase === 'game') { TV.toast(L('Прошлая комната пропала на хабе — начинаем заново', 'The previous room disappeared from the hub — starting again'), 4000); }
          G = fresh(i.code);
        }
        G.code = i.code; G.joinUrl = i.joinUrl;
        G.wins = G.wins || {}; G.hist = G.hist || [];
        cur = {};
        if (room.hostRole) {
          role = room.hostRole({ host: TV.store.get('host', null),
            about: L('Ведущий меняет настройки с телефона, начинает игру и жмёт «Дальше» после вскрытия. Он тоже играет.', 'The host changes the settings from their phone, starts the game and presses “Next” after a reveal. The host plays too.'),
            none: L('Ведёт телевизор', 'The TV hosts'),
            onChange: function (id) { TV.store.set('host', id); changed(); } });
          if (!G.started) { role.open(); }
        }
        changed();
        if (G.started && G.phase !== 'lobby') { var c = TV.current(); if (c && c.name === 'lobby') { TV.go(G.phase === 'end' ? 'final' : 'game'); } }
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
    if (!G.started || G.phase !== 'game' || !alive(id)) { drop(id); if (!quiet) { changed(); } return; }
    G.players[id].gone = true;
    var Ex = E(), wasTurn = Ex.turn === id;
    P.remove(Ex, id);
    announce(L('Игрок ушёл', 'A player left'), nm(id) + L(' выходит из игры.', ' leaves the game.'));
    if (Ex.winner && G.step.k !== 'reveal') { finish(); return; }
    if (wasTurn && G.step.k === 'turn') { setStep('turn'); return; }
    if (!quiet) { changed(); }
  }
  function kick(id) { if (room) { room.kick(id); } leave(id); }
  A.party.kick = kick;
  function announce(title, text) { G.ann = { title: title, text: text || '', until: now() + 4000, n: (G.ann ? G.ann.n : 0) + 1 }; }

  /* ------------------------------------------------------------ phone events */
  function onEvent(pid, ev) {
    var c = cur[pid];
    if (!c || ev.view_id !== c.id) { return; }
    var v = String(ev.value), s = G.step || {}, Ex = G.E;
    switch (c.kind) {
      case 'lobby':
        if (!G.started && G.players[pid]) {
          if (v === 'play' && players().length >= P.MAX) { TV.toast(L('Уже 6 игроков — больше нельзя', 'There are already 6 players')); return; }
          G.players[pid].watch = v === 'watch';
        }
        break;
      case 'host':
        if (!G.started && pid === hostId()) {
          if (v === 'start') { var lb = TV.current(); if (startGame() && lb && lb.name === 'lobby') { TV.go('game'); } return; }
          if (v.indexOf('set:') === 0 && A.ROWS.indexOf(v.slice(4)) >= 0) { A.rowNext(v.slice(4)); }
        }
        break;
      case 'hostnext':
        if (v === 'next' && pid === hostId()) { afterReveal(); return; }
        return;
      case 'rules':
        if (G.rules) { delete G.rules[pid]; }
        break;
      case 'dice':
        if (v === 'rules') { G.rules = G.rules || {}; G.rules[pid] = true; break; }
        return;
      case 'turn':
        if (s.k !== 'turn' || Ex.turn !== pid) { return; }
        if (v === 'dudo' || v === 'calza') { doCall(pid, v); return; }
        var m = /^f([1-6]):(up|dn|bid)$/.exec(v);
        if (!m) { return; }
        var f = +m[1], d = G.draft[pid] = G.draft[pid] || {}, min = P.minQty(Ex, f);
        if (min === null) { return; }
        var q = d[f] === undefined ? min : d[f];
        if (m[2] === 'up') { d[f] = Math.min(P.total(Ex), q + 1); break; }
        if (m[2] === 'dn') { d[f] = Math.max(min, q - 1); break; }
        doBid(pid, Math.max(min, q), f, false);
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
    if (s.k === 'roll' && t - s.t0 >= ROLL_MS) { setStep('turn'); A.cue('turn'); return; }
    if (s.k === 'turn' && G.endsAt && !G.paused && t >= G.endsAt) {
      var pid = E().turn, ab = P.autoBid(E(), pid);
      if (ab && doBid(pid, ab.q, ab.f, true)) { announce(L('Время вышло', 'Time\'s up'), nm(pid) + L(': ставка за игрока — ', ': a bid is made for them — ') + P.bidText(ab.q, ab.f)); changed(); return; }
      if (!doCall(pid, 'dudo')) { G.endsAt = 0; changed(); }
      return;
    }
    if (s.k === 'reveal' && !s.done && revealDone(s)) { s.done = true; changed(); }
  }
  setInterval(tick, 200);
  A.party.pause = function () { if (G && !G.paused && G.endsAt) { G.left = Math.max(0, G.endsAt - now()); G.paused = true; changed(); } };
  A.party.resume = function () { if (G && G.paused) { G.endsAt = now() + G.left; G.paused = false; G.tk = (G.tk || 0) + 1; G.tkSecs = Math.ceil(G.left / 1000); changed(); } };
  A.party.extend = function (sec) { if (!G || !G.endsAt) { return; } if (G.paused) { G.left += sec * 1000; } else { G.endsAt += sec * 1000; } G.total += sec * 1000; G.tk = (G.tk || 0) + 1; G.tkSecs = Math.ceil(A.party.left() / 1000); changed(); };
  A.party.left = function () { return !G || !G.endsAt ? 0 : (G.paused ? G.left : Math.max(0, G.endsAt - now())); };
  A.party.next = function () { afterReveal(); };
  A.party.backToLobby = function () {
    closeNext();
    var all = entries(), i;
    for (i = 0; i < all.length; i++) { if (all[i].gone) { drop(all[i].id); } }
    G.phase = 'lobby'; G.started = false; G.E = null; G.step = null; G.endsAt = 0; G.paused = false; G.rules = {};
    if (role) { role.open(); }
    cur = {};
    changed();
  };

  /* ================================================================ screens */
  function joinPanel(parent, self) {
    var join = el('div', 'pr-panel pr-join', null, parent);
    el('div', 'tv-eyebrow', L('Заходите с телефонов', 'Join from your phones'), join);
    self.qr = el('div', 'pr-qr', null, join);
    self.code = el('div', 'pr-code', '····', join);
    self.url = el('div', 'pr-url', '', join);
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
      root.classList.add('pr-lobby-screen');
      var ui = TV.layout(root, { title: A.title(), sub: L('Сбор игроков', 'Players gather'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('выйти', 'exit')]] });
      this.chip = el('div', 'tv-chip pr-hubchip', '', ui.right);
      var wrap = el('div', 'pr-lobby', null, ui.body);
      joinPanel(wrap, this);
      var right = el('div', 'pr-lobby-right', null, wrap);
      this.head = el('div', 'pr-lobby-head', null, right);
      this.grid = el('div', 'pr-lobby-grid', null, right);
      this.comp = el('p', 'pr-comp', '', right);
      var row = el('div', 'tv-row pr-lobby-btns', null, right);
      this.bStart = TV.button(L('Начать', 'Start'), function () { self.start(); }, 'tv-btn--primary', { id: 'start', autofocus: true });
      row.appendChild(this.bStart);
      row.appendChild(TV.button(L('Правила партии', 'Game rules'), function () { TV.go('options'); }, '', { id: 'opts' }));
      this.bHost = TV.button(L('Ведущий', 'Host'), function () { if (role) { role.dialog({ noneLabel: L('Без ведущего', 'No host') }); } }, '', { id: 'host' });
      row.appendChild(this.bHost);
      openRoom();
      if (G && G.started && G.phase !== 'lobby') { TV.after(60, function () { if (TV.current().name === 'lobby') { TV.go(G.phase === 'end' ? 'final' : 'game'); } }); }
      this.paint();
    },
    onShow: function () { A.look(); this.paint(); },
    start: function () {
      if (!room || !G || !G.code) { TV.toast(L('Комната ещё не готова', 'The room isn\'t ready yet')); return; }
      if (startGame()) { TV.go('game'); }
    },
    paint: function () {
      var self = this;
      if (!G) { this.chip.textContent = L('Создаём комнату…', 'Creating the room…'); return; }
      this.chip.className = 'tv-chip pr-hubchip' + (hubStatus === 'connected' ? ' is-ok' : ' is-down');
      this.chip.textContent = hubStatus === 'connected' ? L('Хаб на связи', 'Hub online') : (hubStatus === 'reconnecting' ? L('Переподключаемся…', 'Reconnecting…') : L('Хаб не отвечает', 'The hub isn\'t responding'));
      paintJoin(this);
      var list = present(), n = players().length, h = hostId();
      TV.clear(this.head);
      el('div', 'tv-h2', n ? n + ' ' + P.plural(n, L('игрок', 'player'), L('игрока', 'players'), L('игроков', 'players')) : L('Пока никого', 'Nobody yet'), this.head);
      el('div', 'pr-lobby-need', n < P.MIN ? L('Нужно от 2 до 6 игроков', 'You need 2 to 6 players') : (n > P.MAX ? L('Слишком много: не больше 6', 'Too many: 6 at most') : L('Всего костей на столе: ', 'Dice on the table: ') + n * A.cfg.dice), this.head);
      var f = TV.focused(), fid = f && f.getAttribute('data-id');
      TV.clear(this.grid);
      var seatNo = 0;
      list.forEach(function (e) {
        if (!e.watch) { seatNo++; }
        var c = el('div', 'pr-pchip' + (online(e.id) ? '' : ' is-offline') + (e.watch ? ' is-watch' : '') + (e.id === h ? ' is-host' : ''), null, self.grid);
        c.setAttribute('data-focus', '');
        c.setAttribute('data-id', 'p-' + e.id);
        el('span', 'pr-pchip-n', e.id === h ? '★' : (e.watch ? '◎' : String(seatNo)), c);
        el('span', 'pr-pchip-name', e.name, c);
        if (e.watch || e.id === h) { el('span', 'pr-pchip-tag', e.watch ? L('зритель', 'watching') : L('ведущий', 'host'), c); }
        c.addEventListener('click', function () {
          TV.dialog({ title: e.name, text: L('Что сделать с игроком?', 'What should happen to this player?'),
                      buttons: [{ label: L('Ничего', 'Nothing'), primary: true },
                                { label: e.watch ? L('Пусть играет', 'Let them play') : L('Сделать зрителем', 'Make a spectator'), onPick: function () { e.watch = !e.watch; changed(); } },
                                { label: L('Исключить', 'Remove'), onPick: function () { kick(e.id); } }] });
        });
      });
      if (!list.length) { el('p', 'tv-lead', L('Наведите камеру телефона на QR-код или откройте адрес и введите код комнаты.', 'Point your phone camera at the QR code, or open the address and enter the room code.'), this.grid); }
      this.comp.textContent = A.optsSummary() + (h ? ' · ' + L('ведущий: ', 'host: ') + nm(h) : '');
      this.bHost.hidden = !role;
      A.disable(this.bStart, n < P.MIN || n > P.MAX);
      var ff = TV.focused();
      if (!TV.dialogOpen() && (!ff || !document.body.contains(ff) || ff.hasAttribute('data-disabled'))) {
        if (!(fid && TV.focus('[data-id="' + fid + '"]', true))) {
          var off = this.bStart.hasAttribute('data-disabled');
          TV.focus(off ? '[data-id="opts"]' : this.bStart, true);
          this.parked = off;
        }
      } else if (this.parked && !this.bStart.hasAttribute('data-disabled') && !TV.dialogOpen() && ff && ff.getAttribute('data-id') === 'opts') {
        /* the focus was put on «Game rules» only because «Start» was off: back to «Start» once it can be pressed */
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

  /* -------------------------------------------------------------------- table */
  /* seats around the oval, clockwise from the bottom (the turn order), in % of the table area */
  function seatPos(i, n) {
    var a = Math.PI / 2 + i * 2 * Math.PI / n;
    return { x: 50 + 36 * Math.cos(a), y: 50 + 40 * Math.sin(a) };
  }
  /* an animation that started `at` ms after the step began, whatever the time now (so a repaint never restarts it) */
  function delay(at, s) { return ((at - (now() - s.t0)) / 1000).toFixed(2) + 's'; }
  function anim(node, at, s) { node.style.animationDelay = delay(at, s); return node; }
  function spreadAt(s) { return s.spreadAt || s.countAt - 300; }    /* a reveal saved by 1.0 has no spreadAt */
  /* a burst of little pieces flying out from the middle of `parent` at `at`: shards of a broken die or sparks */
  function burst(parent, at, s, cls, n) {
    var b = el('div', 'pr-burst ' + cls, null, parent), i;
    for (i = 0; i < n; i++) {
      var w = el('b', '', null, b);
      w.style.transform = 'rotate(' + Math.round(i * 360 / n + (i % 2) * 19) + 'deg)';
      anim(el('i', '', null, w), at + (i % 3) * 25, s);
    }
  }
  /* The reveal of one cup's dice, in seat coordinates (a seat is 330 × 130; the row of dice is centred, PITCH apart,
     its middle at RY; the dice sit under the cup at CUP_X, CUP_Y). Each die has four boxes, each with one movement:
     .pr-dslot  from a heap beside the cup into its place in the row (spreadAt)       — inline start, CSS end
     .pr-dtum   out from under the cup into the heap (the lift + TUMBLE_AT)           — inline start, CSS end
     .pr-droll  the spin, the hop and the squash while it tumbles
     .pr-die    the count: a hit pops and glows (a joker in its own colour), the others dim
     The die a player loses cracks and flies off in shards; a die won back drops in with sparks. */
  var PITCH = 52, RY = 88, CUP_X = 48, CUP_Y = 100;
  function revealRow(row, s, p, ri, hitNo) {
    var mine = s.tbl.filter(function (x) { return x.p === p; }), m = mine.length, r = s.r;
    var gain = r.gain === p, lost = r.loser === p, cnt = m + (gain ? 1 : 0);
    var rnd = TV.rng('rv' + s.n + ':' + ri), lift = CALL_MS + ri * LIFT_STAG, sp = spreadAt(s), lossAt = s.verdictAt + LOSS_AT;
    mine.forEach(function (x, k) {
      var fx = 165 + (k - (cnt - 1) / 2) * PITCH, hx = CUP_X + 62 + (k - (m - 1) / 2) * 30 + (rnd() - 0.5) * 24, hy = CUP_Y - 8 + (rnd() - 0.5) * 30;
      var gone = lost && k === m - 1, ta = lift + TUMBLE_AT + k * DIE_STAG;
      var slot = el('div', 'pr-dslot' + (gone ? ' is-lost' : ''), null, row);
      slot.style.transform = 'translate3d(' + Math.round(hx - fx) + 'px,' + Math.round(hy - RY) + 'px,0) rotate(' + Math.round((rnd() - 0.5) * 80) + 'deg)';
      slot.style.animationDelay = delay(sp + k * 30, s);
      var tum = el('div', 'pr-dtum', null, slot);
      tum.style.transform = 'translate3d(' + Math.round(CUP_X - hx) + 'px,' + Math.round(CUP_Y - hy) + 'px,0) scale(.45)';
      tum.style.animationDelay = delay(ta, s) + (gone ? ', ' + delay(lossAt, s) : '');
      var roll = anim(el('div', 'pr-droll' + (k % 2 ? ' is-alt' : ''), null, tum), ta, s);
      var d = A.die(x.v, 'is-shown' + (x.hit ? ' is-hit' : ' is-miss') + (x.joker ? ' is-joker' : ''), roll);
      if (x.hit) {
        var at = s.countAt + hitNo * s.every;
        anim(d, at, s);
        anim(el('i', 'pr-glow', null, d), at, s);
        if (x.joker) { var fl = anim(el('i', 'pr-flare', null, d), at, s); fl.innerHTML = A.starSVG(); }
        hitNo++;
      } else {
        anim(d, s.countAt, s);
      }
      if (gone) { burst(slot, lossAt + 470, s, 'is-shards', 8); }
    });
    if (gain) {
      var gs = el('div', 'pr-dslot is-gain', null, row);
      anim(A.die(0, 'is-gold', gs), lossAt, s);
      burst(gs, lossAt + 260, s, 'is-sparks', 8);
    }
    return hitNo;
  }

  var GAME = {
    render: function (root) {
      root.classList.add('pr-game-screen');
      var ui = TV.layout(root, { title: A.title(), sub: '', hints: [['◀ ▶', L('выбор', 'select')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('пауза и меню', 'pause and menu')]] });
      this.ui = ui;
      this.chip = el('div', 'tv-chip pr-codechip', '', ui.right);
      var board = el('div', 'pr-board', null, ui.body);
      this.table = el('div', 'pr-table', null, board);
      el('div', 'pr-rim', null, this.table);
      el('div', 'pr-felt', null, this.table);
      A.candle(this.table, 'pr-candle--l');
      A.candle(this.table, 'pr-candle--r');
      this.center = el('div', 'pr-center', null, this.table);
      this.seatsEl = el('div', 'pr-seats', null, this.table);
      var side = el('div', 'pr-side', null, board);
      this.sideTop = el('div', 'pr-side-top', null, side);
      this.histEl = el('div', 'pr-panel pr-hist', null, side);
      this.ctrl = el('div', 'tv-row pr-ctrl', null, side);
      this.annEl = el('div', 'pr-ann', null, root);
      this.reactEl = el('div', 'pr-reacts', null, root);
      this.pauseEl = el('div', 'pr-paused', null, root);
      el('div', 'pr-paused-title', L('Пауза', 'Pause'), this.pauseEl);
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
      /* a new first button («Next» after a reveal) takes the focus; otherwise the focus stays where it was */
      if (list[0][0] !== this.firstId && this.ctrl.firstChild) { this.firstId = list[0][0]; TV.focus(this.ctrl.firstChild, true); return; }
      if (!(fid && TV.focus('[data-id="' + fid + '"]', true)) && this.ctrl.firstChild) { TV.focus(this.ctrl.firstChild, true); }
    },
    paint: function () {
      if (!G || !G.started || !G.E) { return; }
      if (G.phase === 'end') { var c0 = TV.current(); if (c0 && c0.name === 'game') { TV.replace('final'); } return; }
      if (G.phase !== 'game') { return; }
      var self = this, s = G.step || {}, Ex = E();
      A.look();
      this.chip.textContent = L('Код ', 'Code ') + (G.code || '') + (hostId() ? L(' · ведущий ', ' · host ') + nm(hostId()) : '');
      this.chip.classList.toggle('is-down', hubStatus !== 'connected');
      this.pauseEl.classList.toggle('is-on', !!G.paused);
      var sub = this.ui.header.querySelector('.tv-title-sub');
      if (sub) { sub.textContent = L('Раунд ', 'Round ') + Ex.round + (Ex.palifico && s.k !== 'reveal' ? L(' · палифико', ' · palifico') : ''); }
      this.table.classList.toggle('is-palifico', !!Ex.palifico && s.k !== 'reveal');
      /* the table jolts when the call is stamped and again with the verdict */
      this.table.classList.toggle('is-thump', s.k === 'reveal');
      this.table.style.animationDelay = s.k === 'reveal' ? delay(250, s) + ', ' + delay(s.verdictAt + 120, s) : '';
      this.paintSeats(s, Ex);
      this.paintCenter(s, Ex);
      this.paintSide(s, Ex);
      var l = [];
      if (s.k === 'reveal') { l.push(['next', revealDone(s) || s.done ? (Ex.winner ? L('Итоги', 'Results') : L('Следующий раунд', 'Next round')) : L('Пропустить', 'Skip'), function () { A.party.next(); }]); }
      if (s.k === 'turn' && G.endsAt) { l.push(['more', L('+30 с', '+30 s'), function () { A.party.extend(30); }]); }
      l.push(['menu', L('Меню', 'Menu'), function () { self.menu(); }]);
      this.controls(l);
      this.paintAnn();
      this.tickPaint();
    },
    paintSeats: function (s, Ex) {
      var self = this, n = Ex.seats.length, rev = s.k === 'reveal', el0 = now() - s.t0, verdict = rev && el0 >= s.verdictAt;
      TV.clear(this.seatsEl);
      var hitNo = 0, last = {}, ri = 0, rolled = 0;
      (Ex.hist || []).forEach(function (h) { last[h.by] = h; });
      Ex.seats.forEach(function (p, i) {
        var pos = seatPos(i, n), had = rev && s.r.before[p] > 0, count = rev && !verdict ? s.r.before[p] : Ex.count[p];
        var out = !(count > 0) && !had;
        var seat = el('div', 'pr-seat' + (out ? ' is-out' : '') + (had ? ' is-rev' : '') + (G.players[p] && !online(p) && !G.players[p].gone ? ' is-offline' : '') +
          (s.k === 'turn' && Ex.turn === p ? ' is-turn' : '') + (Ex.palifico === p && s.k !== 'reveal' ? ' is-pali' : ''), null, self.seatsEl);
        seat.style.left = pos.x + '%'; seat.style.top = pos.y + '%';
        seat.setAttribute('data-seat', p);
        var cupBox = el('div', 'pr-cupbox', null, seat);
        var shadow = el('i', 'pr-cupshadow' + (out ? ' is-down' : ''), null, cupBox);
        var cup = A.cup(cupBox, out ? 'is-down' : '', true);
        if (s.k === 'roll' && !out) {
          /* shake (the cup is up in the air, tilting), then slam down; one cup after another */
          var at = rolled * ROLL_STAG, two = delay(at, s) + ', ' + delay(at + ROLL_SHAKE, s);
          cup.classList.add('is-shaking'); cup.style.animationDelay = two;
          shadow.classList.add('is-shaking'); shadow.style.animationDelay = two;
          anim(el('i', 'pr-puff', null, cupBox), at + ROLL_SHAKE + 170, s);
          rolled++;
        }
        if (had) {
          var la = CALL_MS + ri * LIFT_STAG;
          cup.classList.add('is-lifted'); anim(cup, la, s);
          shadow.classList.add('is-lifted'); anim(shadow, la, s);
        }
        if (!rev && last[p] && !out) { A.bidNode(last[p].q, last[p].f, 'pr-bubble' + (Ex.bid && Ex.bid.by === p ? ' is-top' : ''), seat); }
        var info = el('div', 'pr-info', null, seat);
        var plate = el('div', 'pr-plate', null, info);
        el('span', 'pr-plate-name', (p === hostId() ? '★ ' : '') + nm(p), plate);
        var row = el('div', 'pr-dice-row', null, info);
        if (had) {
          hitNo = revealRow(row, s, p, ri, hitNo);
          ri++;
          if (verdict && (s.r.loser === p || s.r.gain === p)) {
            anim(el('div', 'pr-delta ' + (s.r.gain === p ? 'is-gain' : 'is-loss'), s.r.gain === p ? '+1' : '−1', seat), s.verdictAt + LOSS_AT, s);
          }
        } else if (!out) {
          for (var k = 0; k < count; k++) { A.die(0, 'is-mini', row); }
          el('span', 'pr-dice-n', String(count), row);
        } else {
          el('span', 'pr-out', L('выбыл', 'out'), row);
        }
      });
    },
    paintCenter: function (s, Ex) {
      var c = this.center, el0 = now() - s.t0;
      TV.clear(c);
      this.counter = null;
      var key = s.k + '|' + s.n + '|' + (el0 >= (s.verdictAt || 1e12));
      if (key !== this.centerKey) { this.centerKey = key; c.classList.remove('tv-anim-fade'); void c.offsetWidth; c.classList.add('tv-anim-fade'); }
      if (s.k === 'roll') {
        el('div', 'pr-center-kicker', L('Раунд ', 'Round ') + Ex.round, c);
        el('div', 'pr-center-big', L('Трясём стаканы…', 'Shaking the cups…'), c);
        if (Ex.palifico) { el('div', 'pr-pali-banner', L('Палифико: ', 'Palifico: ') + nm(Ex.palifico) + L(' с последней костью. Единицы не джокеры, грань не меняется.', ' is down to the last die. Ones aren\'t wild, the face stays.'), c); }
        el('div', 'pr-center-sub', L('Смотрите кости на своих телефонах', 'Look at your dice on your phones'), c);
        return;
      }
      if (s.k === 'turn') {
        if (Ex.bid) {
          el('div', 'pr-center-kicker', L('Ставка ', 'The bid by ') + nm(Ex.bid.by) + (G.lastAuto === Ex.bid.by ? L(' (время вышло)', ' (time ran out)') : ''), c);
          var st = A.stack(Ex.bid.q, Ex.bid.f, '', c);
          /* the plaque comes up, then the dice drop onto the pile one by one (the step starts with the bid) */
          anim(st.querySelector('.pr-stack-q'), 0, s);
          var pd = st.querySelectorAll('.pr-pile-d');
          for (var i = 0; i < pd.length; i++) { anim(pd[i], 60 + i * 90, s); }
          el('div', 'pr-center-words', P.bidText(Ex.bid.q, Ex.bid.f), c);
        } else {
          el('div', 'pr-center-kicker', L('Первая ставка раунда', 'The opening bid'), c);
          el('div', 'pr-center-big', nm(Ex.turn), c);
        }
        var line = el('div', 'pr-center-turn', null, c);
        el('span', 'pr-turn-arrow', '▶', line);
        el('span', '', L('Ходит ', 'Now: ') + nm(Ex.turn), line);
        return;
      }
      if (s.k === 'reveal') {
        var r = s.r, calza = r.kind === 'calza';
        if (el0 < CALL_MS) {
          anim(el('div', 'pr-stamp ' + (calza ? 'is-calza' : 'is-dudo'), calza ? L('Точно!', 'Spot on!') : L('Не верю!', 'I doubt it!'), c), 0, s);
          el('div', 'pr-center-sub', nm(r.by) + (calza ? L(' говорит: ровно ', ' says: exactly ') : L(' не верит ставке ', ' doubts ')) + bidStr(r.bid) + (calza ? '' : L(' от ', ' by ') + nm(r.bid.by)), c);
          return;
        }
        var top = el('div', 'pr-count', null, c);
        A.bidNode(r.bid.q, r.bid.f, 'is-mid', top);
        el('span', 'pr-count-vs', L('на столе', 'there are'), top);
        this.counter = el('span', 'pr-count-n', '0', top);
        if (el0 < s.verdictAt) { el('div', 'pr-center-sub', (r.wild && r.bid.f !== 1 ? L('Считаем ', 'Counting ') + P.faceName(r.bid.f) + L(' и единицы-джокеры', ' and wild ones') : L('Считаем ', 'Counting ') + P.faceName(r.bid.f)), c); return; }
        var good = calza ? r.right : true, txt;
        if (calza) { txt = r.right ? L('Ровно! ', 'Exactly! ') + (r.gain ? nm(r.gain) + L(' возвращает кость', ' gets a die back') : L('Все при своих', 'Everyone keeps their dice')) : L('Не ровно — ', 'Not exact — ') + nm(r.loser) + L(' теряет кость', ' loses a die'); }
        else { txt = (r.right ? L('Блеф раскрыт! ', 'Caught bluffing! ') : L('Ставка верна! ', 'The bid holds! ')) + nm(r.loser) + L(' теряет кость', ' loses a die'); }
        anim(el('div', 'pr-verdict ' + (good ? 'pr-verdict--good' : 'pr-verdict--bad'), txt, c), s.verdictAt, s);
        var extra = '';
        if (r.out) { extra = nm(r.out) + L(' выбывает из игры.', ' is out of the game.') + ' '; }
        if (Ex.winner) { extra += L('Победитель — ', 'The winner: ') + nm(Ex.winner) + '!'; }
        else if (Ex.palifico) { extra += L('Следующий раунд — палифико: ', 'Next round is palifico: ') + nm(Ex.palifico) + '.'; }
        else { extra += L('Следующий раунд начинает ', 'Next round starts with ') + nm(Ex.start) + '.'; }
        el('div', 'pr-center-sub', extra, c);
      }
    },
    paintSide: function (s, Ex) {
      var top = this.sideTop, h = this.histEl;
      TV.clear(top); TV.clear(h);
      this.tNum = null;
      if (s.k === 'turn' && G.endsAt) {
        var tb = el('div', 'pr-panel pr-timer', null, top);
        el('div', 'pr-timer-label', L('На ход', 'Turn time'), tb);
        this.tNum = el('div', 'tv-num tv-num--s pr-timer-num', '', tb);
        var tr = el('div', 'tv-progress tv-progress--thick', null, tb);
        this.tBar = el('div', 'tv-progress-bar', null, tr);
      }
      var facts = el('div', 'pr-facts', null, top);
      el('div', 'tv-chip', [L('На столе', 'On the table'), el('b', '', String(s.k === 'reveal' ? s.tbl.length : P.total(Ex)))], facts);
      el('div', 'tv-chip' + (P.wild(Ex) || s.k === 'reveal' ? '' : ' is-pali'), s.k === 'reveal' ? (s.r.wild ? L('Единицы — джокеры', 'Ones wild') : L('Без джокеров', 'No jokers')) : (P.wild(Ex) ? L('Единицы — джокеры', 'Ones wild') : (Ex.palifico ? L('Палифико', 'Palifico') : L('Без джокеров', 'No jokers'))), facts);
      el('div', 'tv-eyebrow', L('Ставки раунда', 'Bids this round'), h);
      var list = (Ex.hist || []).slice(-8).reverse();
      if (!list.length) { el('div', 'pr-hist-empty', s.k === 'roll' ? L('Кости брошены…', 'The dice are rolled…') : L('Пока ни одной', 'None yet'), h); }
      list.forEach(function (b, i) {
        var r = el('div', 'pr-hist-row' + (i === 0 ? ' is-top' : ''), null, h);
        el('span', 'pr-hist-name', nm(b.by), r);
        A.bidNode(b.q, b.f, 'is-small', r);
      });
      var more = (Ex.hist || []).length - list.length;
      if (more > 0) { el('div', 'pr-hist-more', L('и ещё ', 'and ') + more + L(' раньше', ' earlier'), h); }
      var sp = spectators().length, foot = el('div', 'pr-side-foot', null, h);
      var wins = Object.keys(G.wins || {}).filter(function (p) { return G.wins[p] && G.players[p]; });
      if (wins.length) { el('div', 'pr-side-line', L('Победы: ', 'Wins: ') + wins.map(function (p) { return nm(p) + ' ' + G.wins[p]; }).join(' · '), foot); }
      if (sp) { el('div', 'pr-side-line', L('Зрителей: ', 'Spectators: ') + sp, foot); }
    },
    paintAnn: function () {
      var a = G.ann, show = a && a.until > now();
      this.annEl.classList.toggle('is-on', !!show);
      if (show && this.annEl.n !== a.n) {
        this.annEl.n = a.n;
        TV.clear(this.annEl);
        el('div', 'pr-ann-title', a.title, this.annEl);
        if (a.text) { el('div', 'pr-ann-text', a.text, this.annEl); }
      }
    },
    paintReacts: function () {
      if (!this.reactEl || !this.reactEl.parentNode) { return; }
      var t = now(), live = reacts.filter(function (r) { return t - r.at < 3500; }), self = this;
      if (live.length === (this.reactN || 0) && live.length === 0) { return; }
      this.reactN = live.length;
      TV.clear(this.reactEl);
      live.forEach(function (r) {
        var b = el('div', 'pr-react', [el('b', '', r.text), ' ' + r.who], self.reactEl);
        b.style.left = (300 + r.x * 180) + 'px';
        b.style.animationDelay = (-(t - r.at) / 1000).toFixed(2) + 's';
      });
    },
    tickPaint: function () {
      var f = TV.focused();
      if (!TV.dialogOpen() && this.ctrl && this.ctrl.firstChild && (!f || !document.body.contains(f)) && TV.current().name === 'game') { TV.focus(this.ctrl.firstChild, true); }
      if (G && G.ann && (G.ann.until > now()) !== this.annEl.classList.contains('is-on')) { this.paintAnn(); }
      this.paintReacts();
      if (!G || !G.started || !G.step || G.phase !== 'game') { return; }
      var s = G.step, el0 = now() - s.t0;
      if (s.k === 'reveal') {
        /* the centre moves from the call to the count to the verdict: repaint at those moments */
        var stage = el0 < CALL_MS ? 0 : (el0 < s.verdictAt ? 1 : 2);
        if (this.revStage !== s.n + ':' + stage) {
          var was = this.revStage;
          this.revStage = s.n + ':' + stage;
          if (was !== undefined) {
            if (stage === 1) {
              var cups = E().seats.filter(function (p) { return s.r.before[p] > 0; }).map(function (p) { return s.r.before[p]; });
              A.cue('reveal', { cups: cups, stagger: LIFT_STAG, tumble: TUMBLE_AT, spread: spreadAt(s) - CALL_MS });
            }
            if (stage === 2) {
              A.cue(s.r.kind === 'calza' ? (s.r.right ? 'right' : 'wrong') : 'lose');
              A.cue('stamp', { at: 0.12 });
              if (s.r.gain) { A.cue('sparkle', { at: (LOSS_AT + 260) / 1000 }); }
              else if (s.r.loser) { A.cue('shatter', { at: (LOSS_AT + 470) / 1000 }); }
            }
          }
          this.paint();
          return;
        }
        if (this.counter) {
          var k = el0 < s.countAt ? 0 : Math.min(s.hits, Math.floor((el0 - s.countAt) / s.every) + 1);
          if (el0 >= s.verdictAt) { k = s.hits; }
          if (this.counter.textContent !== String(k)) {
            if (this.counted === s.n + ':' + (k - 1) && k > 0) { A.cue(s.tbl.filter(function (x) { return x.hit; })[k - 1].joker ? 'joker' : 'tick'); }
            this.counted = s.n + ':' + k;
            this.counter.textContent = String(k);
            this.counter.classList.toggle('is-over', k >= s.r.bid.q);
            if (k > 0 && el0 < s.verdictAt && this.tickShown !== this.counted) { this.tickShown = this.counted; this.counter.classList.remove('is-tick'); void this.counter.offsetWidth; this.counter.classList.add('is-tick'); }
          }
        }
        if ((revealDone(s) || s.done) && this.ctrlKey && this.ctrlKey.indexOf(L('Пропустить', 'Skip')) >= 0) { this.paint(); }
      }
      if (this.tNum && this.tNum.parentNode) {
        var lft = A.party.left(), total = G.total || 60000, sec = Math.ceil(lft / 1000);
        this.tNum.textContent = String(sec);
        this.tNum.classList.toggle('is-urgent', lft < 10000);
        this.tBar.style.setProperty('--p', Math.max(0, Math.min(1, lft / total)));
        this.tBar.classList.toggle('is-urgent', lft < 10000);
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
                    buttons: [{ label: L('Нет', 'No'), primary: true }, { label: L('Да', 'Yes'), onPick: function () { A.party.backToLobby(); TV.home(); TV.go('lobby'); } }] });
      } });
      btns.push({ label: L('Выйти в меню', 'To the menu'), onPick: function () { TV.home(); } });
      TV.dialog({ title: L('Пауза', 'Pause'), text: L('Партию можно продолжить и после выхода в меню.', 'You can continue the game after going to the menu.'), buttons: btns,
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
      el('p', 'tv-lead', L('Исключённый игрок выбывает, его кости уходят со стола. Телефон вернётся на экран входа.', 'A removed player is out and their dice leave the table. Their phone goes back to the join screen.'), ui.body);
      var grid = el('div', 'pr-kick tv-mt-2', null, ui.body);
      var list = G && G.E ? G.E.seats.filter(function (p) { return alive(p); }) : [];
      list.forEach(function (id, i) {
        var c = el('div', 'pr-pchip', null, grid);
        c.setAttribute('data-focus', '');
        c.setAttribute('data-id', 'k-' + i);
        if (!i) { c.setAttribute('data-autofocus', ''); }
        el('span', 'pr-pchip-name', nm(id), c);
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
      var self = this, Ex = E(), w = Ex.winner, sst = G.st || {};
      root.classList.add('pr-final-screen');
      var ui = TV.layout(root, { title: A.title(), sub: L('Итоги', 'Results'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var wrap = el('div', 'pr-final', null, ui.body);
      var lft = el('div', 'pr-final-left', null, wrap);
      var ban = el('div', 'pr-winner tv-anim-pop', null, lft);
      var chest = el('div', 'pr-winner-art', null, ban);
      A.cup(chest); A.die(6, 'pr-winner-d', chest);
      el('div', 'tv-eyebrow', w ? L('Последний с костями', 'The last one with dice') : L('Партия окончена', 'The game is over'), ban);
      el('div', 'pr-winner-name', w ? nm(w) : L('Без победителя', 'No winner'), ban);
      el('div', 'pr-winner-sub', L('Партия ', 'Game ') + G.games + L(' · раундов: ', ' · rounds: ') + Ex.round + (w ? L(' · осталось костей: ', ' · dice left: ') + Ex.count[w] : ''), ban);
      var row = el('div', 'tv-row pr-final-btns', null, lft);
      row.appendChild(TV.button(L('Ещё партия', 'Play again'), function () { A.party.backToLobby(); TV.home(); TV.go('lobby'); }, 'tv-btn--primary', { id: 'again', autofocus: true }));
      row.appendChild(TV.button(L('В меню', 'Menu'), function () { self.leave(); }, '', { id: 'menu' }));
      var nv = room && present().length && room.voteButtons ? room.voteButtons([row.children[0], row.children[1]], { key: 'final' + G.games + ':' + Date.now() }) : null;
      if (nv) { el('div', 'pr-vote', [nv.badge()], lft); }
      var right = el('div', 'pr-panel pr-final-right', null, wrap);
      el('div', 'tv-eyebrow', L('Счёт за вечер', 'Tonight\'s score'), right);
      var head = el('div', 'pr-frow pr-frow--head', null, right);
      el('span', 'pr-fcell pr-fname', L('Игрок', 'Player'), head);
      el('span', 'pr-fcell', L('Победы', 'Wins'), head);
      el('span', 'pr-fcell', L('«Не верю!»', 'Doubts'), head);
      el('span', 'pr-fcell', L('Ставок', 'Bids'), head);
      var order = Ex.seats.slice().sort(function (a, b) { return (G.wins[b] || 0) - (G.wins[a] || 0) || (a === w ? -1 : (b === w ? 1 : Ex.out.indexOf(b) - Ex.out.indexOf(a))); });
      order.forEach(function (p, i) {
        var t = sst[p] || {}, r = el('div', 'pr-frow' + (p === w ? ' is-won' : ''), null, right);
        r.setAttribute('data-focus', ''); r.setAttribute('data-id', 'f-' + i);
        el('span', 'pr-fcell pr-fname', (p === w ? '★ ' : '') + nm(p), r);
        el('span', 'pr-fcell', String(G.wins[p] || 0), r);
        el('span', 'pr-fcell', (t.dudoOk || 0) + ' / ' + (t.dudo || 0), r);
        el('span', 'pr-fcell', String(t.bids || 0), r);
      });
      el('div', 'pr-final-note', L('«Не верю!»: угадано / всего. ', '“I doubt it!”: right / called. ') + (G.hist.length > 1 ? L('Партий за вечер: ', 'Games tonight: ') + G.hist.length + '.' : ''), right);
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
