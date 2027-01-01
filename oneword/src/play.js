/* «Одно слово» / One Word — the game with phones: the room on the party hub, the lobby (players, spectators, the host),
   the story machine (intro -> turn -> turn … -> read -> guess -> natural -> title -> vtitle -> vword -> the end), the
   phone views, the remote player's keyboard and the TV screens: lobby, the game (the book), kick, final. The secret
   words live only in G.E.secrets (memory + localStorage) and reach the TV DOM only at the end. */
(function () {
  'use strict';
  var A = Ow, S = OneWord, el = TV.el;
  var room = null, G = null, hubStatus = 'connected', role = null;
  var SESSION = Math.random().toString(36).slice(2, 7);   /* view ids never repeat across TV restarts */
  var cur = {}, seq = 0, reacts = [], reactAt = {};
  var GRACE_MS = 1300, OFFLINE_SKIP_MS = 15000, REVEAL_MS = 3200;
  var VOTE_SEC = { guess: 20, natural: 15, title: 40, vtitle: 25, vword: 25 };
  var TV_ID = 'tv';

  function now() { return Date.now(); }
  var lastSaved = '';
  function save() {
    if (!G) { return; }
    var s = JSON.stringify(G);
    if (s !== lastSaved) { lastSaved = s; try { window.localStorage.setItem('tv.oneword.party', s); } catch (e) { lastSaved = ''; } }
  }
  function fresh(code) { return { code: code, phase: 'lobby', players: {}, order: [], started: false, games: 0, hist: [], ncol: 0, tonight: {} }; }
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
  function hostOn() { var h = hostId(); return h && online(h) && seated(h) ? h : null; }
  function players() { return present().filter(function (e) { return !e.watch; }); }
  function lobbyCount() { return players().length + (A.cfg.remote ? 1 : 0); }
  function nm(id) { return id === TV_ID ? L('Пульт', 'Remote') : (G && G.players[id] ? G.players[id].name : '?'); }
  function seated(id) { return !!(G && G.E && G.E.seats.indexOf(id) >= 0); }
  function online(id) { if (id === TV_ID) { return true; } var p = room && room.player(id); return !!(p && p.online); }
  function phoneSeats() { return G && G.E ? G.E.seats.filter(function (p) { return p !== TV_ID; }) : []; }
  function colorOf(id) { if (id === TV_ID) { return '#e8e0cc'; } var e = G && G.players[id]; return A.color(e ? e.c : 0); }
  function ensure(hp) {
    var e = G.players[hp.id];
    if (!e) {
      e = G.players[hp.id] = { id: hp.id, name: hp.name, gone: false, watch: !!(G.started && G.phase !== 'lobby') || lobbyCount() >= S.MAX, c: G.ncol || 0 };
      G.ncol = (G.ncol || 0) + 1;
      G.order.push(hp.id);
    }
    e.name = hp.name; e.gone = false;
    return e;
  }
  function drop(id) { delete G.players[id]; var i = G.order.indexOf(id); if (i >= 0) { G.order.splice(i, 1); } }
  function authorIndex(pid) { return G && G.authors ? G.authors.indexOf(pid) : -1; }

  /* -------------------------------------------------------------- the flow */
  function setStep(k, data, sec) {
    var s = data || {};
    s.k = k;
    G.stepSeq = (G.stepSeq || 0) + 1;
    s.n = G.stepSeq;
    s.t0 = now();
    G.step = s;
    G.endsAt = 0; G.total = 0; G.paused = false; G.tk = 0;
    if (sec) { G.endsAt = now() + sec * 1000; G.total = sec * 1000; }
    G.remoteDraft = '';
    changed();
  }
  function stat(key, add) { var s = TV.store.get('stats', {}) || {}; s[key] = (s[key] || 0) + (add === undefined ? 1 : add); TV.store.set('stats', s); }

  function startGame() {
    var list = players(), ids = list.map(function (e) { return e.id; });
    if (A.cfg.remote) { ids.push(TV_ID); }
    var n = ids.length;
    if (n < S.MIN) { TV.sfx('bad'); TV.toast(L('Нужно хотя бы 2 игрока — сейчас ', 'You need at least 2 players — now ') + n); return false; }
    if (n > S.MAX) { TV.sfx('bad'); TV.toast(L('Не больше 8 игроков — остальные могут смотреть', 'No more than 8 players — the rest can watch')); return false; }
    if (role) { role.close(); }
    G.started = true; G.phase = 'game';
    G.opts = JSON.parse(JSON.stringify(A.cfg));
    G.opts.lang = LANG;
    G.opts.noSecret = [TV_ID];
    G.E = S.newGame(ids, G.opts, SESSION + ':' + now());
    G.authors = ids.slice();
    G.games = (G.games || 0) + 1;
    G.joinNext = {};
    G.final = null;
    G.storyKey = SESSION + ':' + G.games + ':' + now();
    cur = {};
    var st = G.E.starter ? G.E.starter.length : 0;
    setStep('intro', { ms: Math.min(8000, 2800 + st * 40) });
    A.cue('intro');
    return true;
  }
  A.party.start = startGame;

  function startTurn() {
    var Ex = E(), pid = S.turnOf(Ex);
    if (!pid) { startRead(); return; }
    setStep('turn', { pid: pid, err: '', bad: '', errN: 0, turn: Ex.turn }, A.turnSec(G.opts));
    A.cue('turn');
  }
  function afterPlay(res) {
    var Ex = E();
    if (res.used && res.used.length) { stat('secrets', res.used.length); }
    if (res.rhyme) { stat('rhymes'); var rh = Ex.rhymes[Ex.rhymes.length - 1]; announce(L('Рифма! +1', 'A rhyme! +1'), nm(res.pid) + ': ' + q(rh.a + ' — ' + rh.b)); A.cue('rhyme'); }
    else { A.cue('word'); }
    if (Ex.over) { startRead(1400); return; }
    startTurn();
  }
  function doTimeout() {
    var Ex = E(), s = G.step;
    if (!s || s.k !== 'turn') { return; }
    var res = S.timeout(Ex);
    if (!res.ok) { startRead(); return; }
    announce(L('Время вышло', 'Time\'s up'), nm(res.pid) + L(' — за тебя дописали', ' — the TV wrote for you'));
    afterPlay(res);
  }
  /* reading aloud (on the TV; the step ends when the reading does, or after an estimate) */
  function startRead(delay) {
    var Ex = E();
    Ex.over = true;
    if (!Ex.result) { Ex.result = 'done'; }
    var est = 0;
    Ex.tokens.forEach(function (t) { if (t.k === 'w') { est += 300 + 48 * Math.min(14, t.t.length); } else if (t.k === 'n') { est += 700; } });
    setStep('read', { delay: delay || 0, maxMs: Math.round(est * 1.8) + 12000 + (delay || 0) });
    A.cue('reveal');
  }
  function readDone(n) {
    var s = G && G.step;
    if (!s || s.k !== 'read' || (n !== undefined && n !== s.n)) { return; }
    toGuess();
  }
  A.party.readDone = readDone;
  /* secret words: whose was it? one word at a time */
  function toGuess() {
    var Ex = E();
    if (Ex.opts.mode === 'secret') {
      var items = S.usedSecrets(Ex).filter(function (x) { return seated(x.pid); }).slice(0, 12);
      if (items.length) { setStep('guess', { items: items, i: 0, votes: {}, shown: 0, res: null, log: [] }, VOTE_SEC.guess); return; }
    }
    toNatural();
  }
  function toNatural() {
    var Ex = E();
    if (Ex.opts.keyword) {
      var items = S.usedSecrets(Ex).filter(function (x) { return seated(x.pid); });
      if (items.length) { setStep('natural', { items: items, i: 0, votes: {}, shown: 0, res: null, log: [] }, VOTE_SEC.natural); return; }
    }
    toTitle();
  }
  function toTitle() {
    if (!phoneSeats().filter(online).length) { G.titleWin = S.autoTitle(E()); toVWord(); return; }
    setStep('title', { titles: {}, order: [], errs: {} }, VOTE_SEC.title);
  }
  function toVTitle() {
    var s = G.step, list = [];
    (s.order || []).forEach(function (pid) { if (s.titles[pid] && list.filter(function (x) { return x.t.toLowerCase() === s.titles[pid].toLowerCase(); }).length === 0) { list.push({ id: 't' + list.length, t: s.titles[pid], by: pid }); } });
    if (list.length < 2) { G.titleWin = list.length ? list[0].t : S.autoTitle(E()); G.titleBy = list.length ? list[0].by : ''; toVWord(); return; }
    setStep('vtitle', { list: list.slice(0, 8), votes: {} }, VOTE_SEC.vtitle);
  }
  function toVWord() {
    var c = S.bestCandidates(E(), 6);
    if (c.length < 2 || !phoneSeats().filter(online).length) { G.best = c.length === 1 ? c[0] : null; finish(); return; }
    setStep('vword', { list: c.map(function (x, i) { return { id: 'w' + i, w: x.w, by: x.by, i: x.i }; }), votes: {} }, VOTE_SEC.vword);
  }
  function voters(exclude) { return phoneSeats().filter(function (p) { return online(p) && p !== exclude; }); }
  function allVoted(votes, list) { if (!list.length) { return true; } for (var i = 0; i < list.length; i++) { if (votes[list[i]] === undefined) { return false; } } return true; }
  function resolveItem() {
    var s = G.step, Ex = E(), it = s.items[s.i];
    if (s.k === 'guess') { s.res = S.scoreGuess(Ex, it, s.votes); }
    else { s.res = S.scoreNatural(Ex, it, s.votes); }
    s.log.push({ pid: it.pid, w: it.w, res: s.res });
    s.shown = now();
    G.endsAt = 0;
    A.cue('reveal');
    changed();
  }
  function nextItem() {
    var s = G.step;
    if (s.i + 1 < s.items.length) {
      var d = { items: s.items, i: s.i + 1, votes: {}, shown: 0, res: null, log: s.log };
      setStep(s.k, d, VOTE_SEC[s.k]);
      return;
    }
    if (s.k === 'guess') { toNatural(); } else { toTitle(); }
  }
  function resolveVote() {
    var s = G.step, t = S.tally(s.votes);
    if (s.k === 'vtitle') {
      var win = null;
      for (var i = 0; i < s.list.length && !win; i++) { if (t.top.indexOf(s.list[i].id) >= 0) { win = s.list[i]; } }
      if (!win) { win = s.list[0]; }
      G.titleWin = win.t; G.titleBy = win.by; G.titleVotes = t.best;
      toVWord();
      return;
    }
    var best = null;
    for (var j = 0; j < s.list.length && !best; j++) { if (t.top.indexOf(s.list[j].id) >= 0) { best = s.list[j]; } }
    G.best = best ? { i: best.i, w: best.w, by: best.by, votes: t.best } : null;
    if (G.best && S.scored(E()) && seated(G.best.by)) { E().scores[G.best.by] = (E().scores[G.best.by] || 0) + 1; G.best.pt = 1; }
    finish();
  }
  function finish() {
    var Ex = E();
    G.phase = 'end';
    G.step = null; G.endsAt = 0;
    var w = S.winners(Ex);
    G.winners = w;
    Ex.seats.forEach(function (p) { G.tonight[p] = (G.tonight[p] || 0) + (Ex.scores[p] || 0); });
    var title = G.titleWin || S.autoTitle(Ex) || L('Без названия', 'Untitled'), g = S.GENRES[Ex.opts.lang][Ex.genre];
    var story = {
      v: 1, app: 'oneword', lang: Ex.opts.lang, title: title, genre: g ? g.name : '', mode: A.modeName(Ex.opts.mode), at: now(),
      authors: G.authors.map(function (p) { return { name: nm(p), color: colorOf(p) }; }),
      paras: S.pieces(Ex, authorIndex)
    };
    if (G.best) { story.best = { word: G.best.w, name: nm(G.best.by) }; }
    if (S.scored(Ex)) { story.note = S.standings(Ex).map(function (x) { return nm(x.p) + ' ' + x.score; }).join(' · '); }
    var words = S.words(Ex);
    G.final = { title: title, key: G.storyKey, url: '', id: '', up: 'sending', words: words };
    G.hist.push({ no: G.games, title: title, genre: Ex.genre, at: now(), key: G.storyKey });
    if (G.hist.length > 30) { G.hist.shift(); }
    A.keepStory({ key: G.storyKey, title: title, genre: Ex.genre, genreName: story.genre, lang: Ex.opts.lang, mode: Ex.opts.mode, at: story.at, words: words,
                  authors: story.authors, paras: story.paras, url: '', id: '' });
    stat('games'); stat('words', words);
    A.cue('win');
    cur = {};
    upload(story, G.storyKey);
    changed();
  }
  A.party.finish = function () { if (G && G.E) { S.finishSoon(G.E, true); startRead(); } };
  /* keep the story on the hub; the QR and the phones' button appear when it is there */
  function upload(story, key, tries) {
    if (!room || !room.story) { if (G && G.final && G.final.key === key) { G.final.up = 'old'; changed(); } return; }
    room.story(story, function (err, r) {
      if (!G || !G.final || G.final.key !== key) { return; }
      if (err) {
        if (err.code === 'network' && (tries || 0) < 3) { TV.after(2500, function () { upload(story, key, (tries || 0) + 1); }); return; }
        G.final.up = err.code === 'not_found' || err.code === 'http_404' ? 'old' : 'failed';
        changed();
        return;
      }
      G.final.url = r.url; G.final.id = r.id; G.final.up = 'ok';
      A.updateStory(key, { url: r.url, id: r.id });
      cur = {};
      changed();
    });
  }

  /* ------------------------------------------------------------------ phones */
  function header() { return A.title() + (G && G.E && G.started ? ' · ' + A.modeName(G.opts.mode) : ''); }
  function choiceView(kind, title, text, options, meta, repeat, sid, extra) {
    var v = { type: 'choice', title: title, text: text, options: options };
    if (repeat) { v.repeat = true; }
    if (extra) { for (var k in extra) { if (extra.hasOwnProperty(k)) { v[k] = extra[k]; } } }
    return { view: v, kind: kind, meta: meta || {}, sid: sid };
  }
  function msg(title, text, state, icon, extra) {
    var v = { type: 'message', title: title, text: text, state: state || 'neutral', icon: icon || '' };
    if (extra) { for (var k in extra) { if (extra.hasOwnProperty(k)) { v[k] = extra[k]; } } }
    return { view: v, kind: 'msg' };
  }
  /* the time left, to a tenth of a second and rounded down: the phone's field never outlives the TV's turn */
  function leftSec() { return Math.max(1, Math.floor(A.party.left() / 100) / 10); }
  function q(w) { return L('«' + w + '»', '“' + w + '”'); }
  /* the player's own secret words (only on their phone) */
  function pocket(pid) {
    var Ex = E(), mine = Ex && Ex.secrets[pid];
    if (!mine || !mine.length) { return null; }
    return { title: Ex.opts.mode === 'secret' ? L('Твои тайные слова — впиши незаметно', 'Your secret words — slip them in') : L('Ключевое слово — впиши до конца', 'Your keyword — use it before the end'),
             words: mine.map(function (s) { return { text: s.w, done: s.used >= 0 }; }) };
  }
  function withPocket(v, pid) { var p = pocket(pid); if (p) { v.view.pocket = p; } return v; }
  function tail() { var Ex = E(); if (!Ex.tokens.length) { return L('(чистый лист — начни историю!)', '(a blank page — start the story!)'); } return S.tail(Ex, 14); }
  var ERR = function (e) {
    return { many: L('Слишком много слов', 'Too many words'), long: L('Слишком длинное слово', 'That word is too long'), rude: L('Семейный режим: давай другое слово', 'Family mode: try another word'),
             empty: L('Пусто — напиши слово', 'Empty — write a word'), short: L('Нужно хотя бы два слова', 'At least two words'), turn: L('Сейчас не твой ход', 'It isn\'t your turn') }[e] || e;
  };
  function keys() {
    return ['.', ',', '!', '?', '—', '…', { text: L('Абзац', 'New para'), insert: ' ¶ ' }];
  }
  function turnView(pid) {
    var Ex = E(), s = G.step, o = G.opts, per = S.perOf(Ex);
    var kicker = L('Твой ход · ', 'Your turn · ') + A.turnRule(o) + (S.isLast(Ex) ? L(' · последний ход!', ' · the last turn!') : '');
    if (s.err) { kicker = ERR(s.err) + (s.bad ? ': «' + s.bad.slice(0, 24) + '»' : ''); }
    var ph = o.mode === 'rhyme' ? (Ex.lines % 2 === 1 ? L('Строка в рифму', 'A line that rhymes') : L('Новая строка', 'A new line'))
      : (per === 1 ? L('Одно слово', 'One word') : (per ? L('До ' + per + ' слов', 'Up to ' + per + ' words') : L('Одно предложение', 'One sentence')));
    var text = tail();
    if (o.mode === 'nonsense') { text = Ex.tokens.length ? L('Лист сложен. Видно только: ', 'The sheet is folded. All you see: ') + S.tail(Ex) : L('Начни первое предложение истории!', 'Write the first sentence of the story!'); }
    if (o.mode === 'rhyme' && Ex.lines % 2 === 1) { text = L('Рифма к строке: ', 'Rhyme with: ') + text; }
    var v = { type: 'text', title: kicker, text: text, book: o.mode !== 'nonsense', max: S.maxChars(Ex), placeholder: ph, button: L('Готово', 'Done'), keys: keys(), autocap: false };
    if (G.paused) { v.locked = true; v.lock_text = L('Пауза — смотри на экран', 'Paused — look at the TV'); }
    else if (G.endsAt) { v.timer = { seconds: leftSec() }; }     /* no countdown on the phone while paused */
    return withPocket({ view: v, kind: 'turn', sid: 'tn' + s.n + '-' + (G.tk || 0) + '-' + (s.errN || 0) + '-' + pid }, pid);
  }
  var REACT = [['lol', 'Ха-ха!', 'Ha-ha!'], ['wow', 'Ого!', 'Wow!'], ['scary', 'Жуть!', 'Spooky!'], ['aww', 'Мило', 'Aww'], ['bravo', 'Браво!', 'Bravo!'], ['hmm', 'Хм…', 'Hmm…']];
  A.REACT = REACT;
  function reactOpts() { return REACT.map(function (r) { return { id: 'r:' + r[0], text: L(r[1], r[2]), color: 'gray' }; }); }
  function waitView(pid) {
    var Ex = E(), s = G.step, who = s.pid, next = Ex.order[(Ex.pos + 1) % Ex.order.length], o = G.opts;
    var title = (who === TV_ID ? L('Пишет пульт…', 'The remote is writing…') : L('Пишет ', '') + nm(who) + L('…', ' is writing…')) + (next === pid && !S.isLast(Ex) ? L(' · потом ты!', ' · you\'re next!') : '');
    var text = o.mode === 'nonsense' ? L('Лист сложен — что там, узнаем в конце.', 'The sheet is folded — we\'ll see what\'s on it at the end.') : tail();
    var opts = reactOpts();
    if (pid === hostOn()) {
      if (!S.isLast(Ex)) { opts.push({ id: 'last', text: L('Следующий ход — последний', 'Make the next turn the last'), color: 'blue' }); }
      opts.push({ id: 'end', text: L('Закончить историю', 'End the story now'), color: 'red' });
    }
    return withPocket(choiceView('wait', title, text, opts, {}, true, 'wt' + s.n + '-' + pid + (pid === hostOn() ? 'h' : ''), { book: o.mode !== 'nonsense' }), pid);
  }
  function spectatorView(pid) {
    var Ex = E(), s = G.step || {}, t;
    if (s.k === 'turn') { t = (s.pid === TV_ID ? L('Пишет пульт. ', 'The remote is writing. ') : L('Пишет ', '') + nm(s.pid) + L('. ', ' is writing. ')); }
    else { t = L('Смотри на экран. ', 'Watch the TV. '); }
    var opts = reactOpts();
    if (!(G.joinNext && G.joinNext[pid])) { opts.push({ id: 'join', text: L('Хочу писать в следующей истории', 'Let me write in the next story'), color: 'green' }); }
    var title = G.joinNext && G.joinNext[pid] ? L('Пишешь в следующей истории', 'You write in the next story') : L('Ты зритель', 'You\'re a spectator');
    void Ex;
    return choiceView('spect', title, t + L('Реакции летят на экран.', 'Reactions fly onto the screen.'), opts, {}, true);
  }
  function hostLobbyView(pid) {
    var opts = A.HOST_ROWS.map(function (k) { return { id: 'set:' + k, text: A.rowShort(k), color: 'gray' }; });
    opts.push({ id: 'start', text: L('Начать игру', 'Start game'), color: 'green' });
    return choiceView('host', L('Ты ведущий', 'You are the host'), L('Ты настраиваешь партию и пишешь вместе со всеми. Игроков: ', 'You set up the game and write like everyone else. Players: ') + lobbyCount() + ' / 2–8', opts, {}, true, 'hl-' + (G.games || 0) + '-' + pid);
  }
  function itemText(s) { var it = s.items[s.i]; return q(it.w); }
  function guessView(pid) {
    var s = G.step, it = s.items[s.i], n = s.i + 1 + L(' из ', ' of ') + s.items.length;
    if (s.shown) {
      var right = s.res.right.indexOf(pid) >= 0;
      return msg(L('Это слово — ', 'That word was ') + nm(it.pid) + L('!', '’s!'), itemText(s) + '. ' + (it.pid === pid ? (s.res.sneaky ? L('Тебя не раскусили: +1', 'They didn\'t see through you: +1') : L('Тебя раскусили', 'They saw through you'))
        : (right ? L('Ты угадал(а): +1', 'You guessed it: +1') : L('Мимо', 'Missed'))), right || (it.pid === pid && s.res.sneaky) ? 'good' : 'neutral', right ? '✓' : '?');
    }
    if (it.pid === pid) { return msg(L('Это твоё слово — молчи!', 'That\'s your word — keep quiet!'), itemText(s) + L('. Остальные гадают, чьё оно.', '. The others are guessing whose it is.'), 'neutral', '🤫'); }
    var opts = phoneSeats().filter(function (p) { return p !== pid; }).slice(0, 8).map(function (p) { return { id: 'p:' + p, text: nm(p), color: 'blue' }; });
    var v = choiceView('guess', L('Чьё тайное слово? · ', 'Whose secret word? · ') + n, itemText(s), opts, {}, false, 'gs' + s.n + '-' + pid);
    if (G.endsAt) { v.view.timer = { seconds: leftSec() }; }
    return v;
  }
  function naturalView(pid) {
    var s = G.step, it = s.items[s.i];
    if (s.shown) { return msg(s.res.ok ? L('Естественно! +2', 'Natural! +2') : L('Не очень естественно', 'Not so natural'), nm(it.pid) + ': ' + itemText(s) + ' · ' + L('да: ', 'yes: ') + s.res.yes + L(' из ', ' of ') + s.res.n, s.res.ok ? 'good' : 'neutral', s.res.ok ? '★' : ''); }
    if (it.pid === pid) { return msg(L('Твоё ключевое слово', 'Your keyword'), itemText(s) + L(' — остальные решают, естественно ли оно прозвучало.', ' — the others decide whether it came in naturally.'), 'neutral', '★'); }
    var v = choiceView('natural', L('Ключевое слово ', 'Keyword of ') + nm(it.pid) + ': ' + itemText(s), L('Оно прозвучало естественно?', 'Did it come in naturally?'),
      [{ id: 'yes', text: L('Да, гладко', 'Yes, smoothly'), color: 'green' }, { id: 'no', text: L('Нет, торчит', 'No, it sticks out'), color: 'red' }], {}, false, 'nt' + s.n + '-' + pid);
    if (G.endsAt) { v.view.timer = { seconds: leftSec() }; }
    return v;
  }
  function titleView(pid) {
    var s = G.step;
    if (s.titles[pid] && !(s.errs[pid])) { return msg(L('Название принято', 'Title received'), q(s.titles[pid]) + L(' · ждём остальных', ' · waiting for the others'), 'good', '✓'); }
    var v = { type: 'text', title: s.errs[pid] ? ERR('rude') : L('Придумай название истории', 'Think of a title for the story'), text: G.titleHint || S.autoTitle(E()) ? L('Например: ', 'For example: ') + q(S.autoTitle(E())) : '',
              max: 50, placeholder: L('Название', 'Title'), button: L('Отправить', 'Send') };
    if (G.endsAt) { v.timer = { seconds: leftSec() }; }
    return { view: v, kind: 'title', sid: 'tt' + s.n + '-' + pid + '-' + (s.errs[pid] || 0) };
  }
  function voteView(pid) {
    var s = G.step, list = s.list.filter(function (x) { return x.by !== pid; });
    if (list.length < 2) { list = s.list.slice(); }
    var mine = s.votes[pid];
    if (mine !== undefined) { return msg(L('Голос принят', 'Vote received'), L('Ждём остальных…', 'Waiting for the others…'), 'good', '✓'); }
    var v;
    if (s.k === 'vtitle') { v = choiceView('vtitle', L('Лучшее название?', 'The best title?'), L('Выбери одно (своё — нельзя)', 'Pick one (not your own)'), list.map(function (x) { return { id: x.id, text: x.t, color: 'blue' }; }), {}, false, 'vt' + s.n + '-' + pid); }
    else { v = choiceView('vword', L('Лучшее слово истории?', 'The best word of the story?'), L('Выбери одно (своё — нельзя)', 'Pick one (not your own)'), list.map(function (x) { return { id: x.id, text: x.w, color: 'purple' }; }), {}, false, 'vw' + s.n + '-' + pid); }
    if (G.endsAt) { v.view.timer = { seconds: leftSec() }; }
    return v;
  }
  function viewFor(pid) {
    var e = G.players[pid];
    if (!G.started || G.phase === 'lobby') {
      if (role && role.isOpen() && role.id() === pid && !e.watch) { return hostLobbyView(pid); }
      return choiceView('lobby', e && e.watch ? L('Ты зритель', 'You\'re a spectator') : L('Ты в игре', 'You\'re playing'),
        L('Ждём остальных. ', 'Waiting for the others. ') + A.optsSummary(),
        [e && e.watch ? { id: 'play', text: L('Хочу играть', 'I want to play'), color: 'green' } : { id: 'watch', text: L('Хочу только смотреть', 'I only want to watch'), color: 'gray' }], {},
        true, 'lb-' + (G.games || 0) + '-' + (e && e.watch ? 'w' : 'p') + '-' + pid);
    }
    if (G.phase === 'end') { return finalView(pid); }
    if (!seated(pid)) { return spectatorView(pid); }
    var s = G.step || {}, Ex = E();
    if (s.k === 'intro') {
      var g = S.GENRES[Ex.opts.lang][Ex.genre];
      return withPocket(msg(L('История начинается', 'The story begins'), (g ? g.name + ' · ' : '') + A.modeName(Ex.opts.mode) + '. ' + L('Смотри на экран: сейчас будет начало.', 'Look at the TV: here comes the opening.'), 'neutral', '✎'), pid);
    }
    if (s.k === 'turn') { return s.pid === pid ? turnView(pid) : waitView(pid); }
    if (s.k === 'read') {
      if (pid === hostOn()) { return withPocket(choiceView('read', L('Слушаем историю', 'Listen to the story'), L('Телевизор читает её вслух.', 'The TV is reading it aloud.'), [{ id: 'skip', text: L('Дальше', 'Next'), color: 'gray' }], {}, false, 'rd' + s.n), pid); }
      return withPocket(msg(L('Слушаем историю', 'Listen to the story'), L('Телевизор читает её вслух — смотри на экран.', 'The TV is reading it aloud — look at the screen.'), 'neutral', '♪'), pid);
    }
    if (s.k === 'guess') { return guessView(pid); }
    if (s.k === 'natural') { return naturalView(pid); }
    if (s.k === 'title') { return titleView(pid); }
    if (s.k === 'vtitle' || s.k === 'vword') { return voteView(pid); }
    return msg(A.title(), L('Смотри на экран', 'Look at the TV'), 'neutral', '');
  }
  function finalView(pid) {
    var f = G.final || {}, Ex = E(), extra = null;
    if (f.url) { extra = { link: { url: f.url, text: L('Открыть историю', 'Open the story') } }; }
    var text = q(f.title || '') + ' · ' + (f.words || 0) + ' ' + S.plural(f.words || 0, L('слово', 'word'), L('слова', 'words'), L('слов', 'words')) + '.';
    if (S.scored(Ex) && seated(pid)) {
      var st = S.standings(Ex), me = st.filter(function (x) { return x.p === pid; })[0];
      if (me) { text += ' ' + L('Твои очки: ', 'Your points: ') + me.score + L(' · место ', ' · place ') + me.place + '.'; }
    }
    text += f.url ? ' ' + L('История сохранена — открой её по кнопке.', 'The story is kept — open it with the button.') : (f.up === 'sending' ? ' ' + L('Сохраняем историю…', 'Keeping the story…') : '');
    var won = (G.winners || []).indexOf(pid) >= 0;
    return msg(won ? L('Победа!', 'You won!') : L('История готова!', 'The story is done!'), text, won ? 'good' : 'neutral', won ? '★' : '✎', extra);
  }
  function push(id, force) {
    if (!room || !G || !G.players[id] || G.players[id].gone) { return; }
    var v = viewFor(id), c = cur[id];
    v.view.header = header();
    if (G.started && G.E && seated(id) && G.phase === 'game' && S.scored(G.E)) { var sc = G.E.scores[id] || 0; v.view.score = sc + ' ' + (LANG === 'en' ? (sc === 1 ? 'point' : 'points') : S.plural(sc, 'очко', 'очка', 'очков')); }
    /* The countdown is not part of what the phone needs to be sent again: the hub counts view.timer.seconds from the
       first send of a view id, so a view re-sent under the same id gets the seconds from its first send to the TV's
       deadline (the seconds left now would count the time gone twice and close the phone's field early). A view whose only change is the
       passing time is not sent again at all. */
    var timer = G.paused ? null : v.view.timer;          /* no countdown on the phones while paused */
    delete v.view.timer;
    var key = JSON.stringify(v.view) + (timer ? '|t' + G.endsAt : '');   /* a new deadline (+time, a resume) is a change */
    if (!force && c && c.key === key) { return; }
    v.view.id = v.sid ? 'p' + SESSION + '-' + v.sid : 'p' + SESSION + '-' + (++seq);
    var t0 = c && c.id === v.view.id ? c.t0 : now();        /* when this view id was first sent (≈ the hub's `sent`) */
    /* the same id again: the seconds from its first send to the TV's deadline, so the phone ends with the TV */
    if (timer) { v.view.timer = t0 < now() - 50 ? { seconds: Math.max(1, Math.floor((now() + A.party.left() - t0) / 100) / 10) } : timer; }
    cur[id] = { id: v.view.id, key: key, kind: v.kind, meta: v.meta || {}, t0: t0 };
    room.send(id, v.view);
  }
  function pushAll() { var list = present(); for (var i = 0; i < list.length; i++) { push(list[i].id); } }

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
        G.hist = G.hist || []; G.tonight = G.tonight || {};
        cur = {};
        if (room.hostRole) {
          role = room.hostRole({ host: TV.store.get('host', null),
            about: L('Ведущий меняет правила с телефона, начинает игру и может объявить последний ход. Он тоже пишет.', 'The host changes the rules from their phone, starts the game and can call the last turn. The host writes too.'),
            none: L('Ведёт телевизор', 'The TV hosts'),
            onChange: function (id) { TV.store.set('host', id); changed(); } });
          if (!G.started) { role.open(); }
        }
        changed();
        if (G.started && G.phase !== 'lobby') { var c = TV.current(); if (c && c.name === 'lobby') { TV.go(G.phase === 'end' ? 'final' : 'game'); } }
        if (G.phase === 'end' && G.final && G.final.up === 'sending') { G.final.up = 'failed'; }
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
    if (G.joinNext) { delete G.joinNext[id]; }
    if (!G.started || G.phase !== 'game' || !seated(id)) { drop(id); if (!quiet) { changed(); } return; }
    G.players[id].gone = true;
    var Ex = E(), s = G.step || {}, wasTurn = s.k === 'turn' && s.pid === id;
    S.remove(Ex, id);
    announce(L('Игрок ушёл', 'A player left'), nm(id) + L(' выходит из игры, его слова остаются.', ' leaves the game; their words stay.'));
    if (s.votes) { delete s.votes[id]; }
    if (s.k === 'turn') {
      if (Ex.over || Ex.seats.length < 2) { startRead(); return; }
      if (wasTurn) { startTurn(); return; }
    }
    if ((s.k === 'guess' || s.k === 'natural') && s.items && s.items[s.i] && s.items[s.i].pid === id && !s.shown) { nextItem(); return; }
    if (!quiet) { changed(); }
  }
  function kick(id) { if (room) { room.kick(id); } leave(id); }
  A.party.kick = kick;
  function announce(title, text) { G.ann = { title: title, text: text || '', until: now() + 3600, n: (G.ann ? G.ann.n : 0) + 1 }; }

  /* ------------------------------------------------------------ phone events */
  function onEvent(pid, ev) {
    var c = cur[pid];
    if (!c || ev.view_id !== c.id) { return; }
    var v = String(ev.value), s = G.step || {};
    switch (c.kind) {
      case 'lobby':
        if (!G.started && G.players[pid]) {
          if (v === 'play' && lobbyCount() >= S.MAX) { TV.toast(L('Уже 8 игроков — больше нельзя', 'There are already 8 players')); return; }
          G.players[pid].watch = v === 'watch';
        }
        break;
      case 'host':
        if (!G.started && pid === hostId()) {
          if (v === 'start') { var lb = TV.current(); if (startGame() && lb && lb.name === 'lobby') { TV.go('game'); } return; }
          if (v.indexOf('set:') === 0 && A.HOST_ROWS.indexOf(v.slice(4)) >= 0) { A.rowNext(v.slice(4)); }
        }
        break;
      case 'turn':
        if (s.k !== 'turn' || s.pid !== pid || G.paused || ev.type !== 'submit') { return; }
        playTurn(pid, ev.value);
        return;
      case 'wait':
        if (v.indexOf('r:') === 0) { react(pid, v.slice(2)); return; }
        if (pid === hostOn() && s.k === 'turn') {
          if (v === 'last') { S.finishSoon(E(), false); announce(L('Последний ход!', 'The last turn!'), nm(s.pid) + L(' заканчивает историю', ' ends the story')); break; }
          if (v === 'end') { S.finishSoon(E(), true); startRead(); return; }
        }
        return;
      case 'read':
        if (s.k === 'read' && pid === hostOn() && v === 'skip') { readDone(s.n); return; }
        return;
      case 'guess':
        if (s.k !== 'guess' || s.shown || v.indexOf('p:') !== 0) { return; }
        s.votes[pid] = v.slice(2); A.cue('vote');
        break;
      case 'natural':
        if (s.k !== 'natural' || s.shown) { return; }
        s.votes[pid] = v === 'yes' ? 'yes' : 'no'; A.cue('vote');
        break;
      case 'title':
        if (s.k !== 'title' || ev.type !== 'submit') { return; }
        var t = String(ev.value || '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').replace(/^ | $/g, '').slice(0, 50);
        if (!t) { return; }
        if (G.opts.family && S.parse(t).some(function (x) { return x.k === 'w' && S.rude(x.t); })) { s.errs[pid] = (s.errs[pid] || 0) + 1; s.titles[pid] = ''; break; }
        s.titles[pid] = t.charAt(0).toUpperCase() + t.slice(1);
        if (s.order.indexOf(pid) < 0) { s.order.push(pid); }
        delete s.errs[pid];
        A.cue('vote');
        break;
      case 'vtitle': case 'vword':
        if (s.k !== c.kind) { return; }
        s.votes[pid] = v; A.cue('vote');
        break;
      case 'spect':
        if (v === 'join') { G.joinNext = G.joinNext || {}; G.joinNext[pid] = true; TV.toast(nm(pid) + L(' пишет в следующей истории', ' writes in the next story')); break; }
        if (v.indexOf('r:') === 0) { react(pid, v.slice(2)); }
        return;
      default: return;
    }
    changed();
  }
  function playTurn(pid, raw) {
    var s = G.step, res = S.play(E(), pid, raw);
    if (!res.ok) {
      s.err = res.err; s.bad = S.parse(raw).map(function (x) { return x.t; }).join(' '); s.errN = (s.errN || 0) + 1;
      A.cue('bad');
      changed();
      return false;
    }
    afterPlay(res);
    return true;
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

  /* the remote player's turn (the TV keyboard) */
  A.party.remoteAnswer = function (raw) {
    var s = G && G.step;
    if (!s || s.k !== 'turn' || s.pid !== TV_ID || G.paused) { return false; }
    var ok = playTurn(TV_ID, raw);
    if (ok) { G.remoteDraft = ''; }
    return ok;
  };

  /* ------------------------------------------------------------------ clock */
  function tick() {
    if (!G || !G.started || G.phase !== 'game' || !G.step) { return; }
    var s = G.step, t = now();
    if (G.paused) { return; }
    if (s.k === 'intro' && t - s.t0 >= s.ms) { startTurn(); return; }
    if (s.k === 'turn') {
      if (G.endsAt && t >= G.endsAt + GRACE_MS) { doTimeout(); return; }
      if (s.pid !== TV_ID && !online(s.pid)) { if (!s.offAt) { s.offAt = t; } if (t - s.offAt >= OFFLINE_SKIP_MS) { doTimeout(); return; } }
      else if (s.offAt) { s.offAt = 0; }
    }
    if (s.k === 'read' && t - s.t0 >= s.maxMs) { readDone(s.n); return; }
    if (s.k === 'guess' || s.k === 'natural') {
      var it = s.items[s.i];
      if (!s.shown && ((G.endsAt && t >= G.endsAt + GRACE_MS) || allVoted(s.votes, voters(it.pid)))) { resolveItem(); return; }
      if (s.shown && t - s.shown >= REVEAL_MS) { nextItem(); return; }
    }
    if (s.k === 'title') {
      var all = voters(null).every(function (p) { return !!s.titles[p]; });
      if ((G.endsAt && t >= G.endsAt + GRACE_MS) || (all && t - s.t0 > 800)) { toVTitle(); return; }
    }
    if (s.k === 'vtitle' || s.k === 'vword') {
      if ((G.endsAt && t >= G.endsAt + GRACE_MS) || (allVoted(s.votes, voters(null)) && t - s.t0 > 600)) { resolveVote(); return; }
    }
  }
  setInterval(tick, 200);
  A.party.pause = function () { if (G && G.started && G.phase === 'game' && !G.paused) { G.left = G.endsAt ? Math.max(0, G.endsAt - now()) : 0; G.paused = true; if (G.step) { G.step.pausedAt = now(); } changed(); } };
  A.party.resume = function () {
    if (!G || !G.paused) { return; }
    if (G.endsAt) { G.endsAt = now() + G.left; }
    if (G.step && G.step.pausedAt && (G.step.k === 'intro' || G.step.k === 'read')) { G.step.t0 += now() - G.step.pausedAt; }
    if (G.step && G.step.pausedAt && G.step.shown) { G.step.shown += now() - G.step.pausedAt; }
    if (G.step) { G.step.pausedAt = 0; }
    G.paused = false; G.tk = (G.tk || 0) + 1;
    changed();
  };
  A.party.extend = function (sec) { if (!G || !G.endsAt) { return; } if (G.paused) { G.left += sec * 1000; } else { G.endsAt += sec * 1000; } G.total += sec * 1000; G.tk = (G.tk || 0) + 1; changed(); };
  A.party.left = function () { return !G || !G.endsAt ? 0 : (G.paused ? G.left : Math.max(0, G.endsAt - now())); };
  A.party.skip = function () {
    var s = G && G.step;
    if (!s) { return; }
    if (s.k === 'intro') { startTurn(); return; }
    if (s.k === 'turn') { doTimeout(); return; }
    if (s.k === 'read') { readDone(s.n); return; }
    if (s.k === 'guess' || s.k === 'natural') { if (!s.shown) { resolveItem(); } else { nextItem(); } return; }
    if (s.k === 'title') { toVTitle(); return; }
    if (s.k === 'vtitle' || s.k === 'vword') { resolveVote(); }
  };
  A.party.lastTurn = function () { if (G && G.E && G.step && G.step.k === 'turn') { S.finishSoon(G.E, false); announce(L('Последний ход!', 'The last turn!'), ''); changed(); } };
  A.party.backToLobby = function () {
    var all = entries(), i;
    for (i = 0; i < all.length; i++) { if (all[i].gone) { drop(all[i].id); } else if (G.joinNext && G.joinNext[all[i].id]) { all[i].watch = false; } }
    G.phase = 'lobby'; G.started = false; G.E = null; G.step = null; G.endsAt = 0; G.paused = false; G.joinNext = {}; G.final = null;
    G.titleWin = ''; G.titleBy = ''; G.best = null;
    if (role) { role.open(); }
    cur = {};
    changed();
  };
  A.party.read = function () { return G && G.step && G.step.k === 'read' ? G.step : null; };

  /* ================================================================ screens */
  function joinPanel(parent, self) {
    var join = el('div', 'ow-panel ow-join', null, parent);
    el('div', 'tv-eyebrow', L('Заходите с телефонов', 'Join from your phones'), join);
    self.qr = el('div', 'ow-qr', null, join);
    self.code = el('div', 'ow-code', '····', join);
    self.url = el('div', 'ow-url', '', join);
    return join;
  }
  function paintJoin(self) {
    if (G.code && self.qr.codeShown !== G.code && G.joinUrl) { TV.clear(self.qr); self.qr.appendChild(Party.qr(G.joinUrl, 300)); self.qr.codeShown = G.code; }
    self.code.textContent = G.code || '····';
    self.url.textContent = G.joinUrl ? G.joinUrl.replace(/^https?:\/\//, '').replace(/\/\?r=.*$/, '') + L('  ·  код ', '  ·  code ') + (G.code || '') : '';
  }
  function avatar(id, parent, cls) {
    var a = el('span', 'ow-ava' + (cls ? ' ' + cls : ''), (id === TV_ID ? '▣' : (nm(id).charAt(0) || '?').toUpperCase()), parent);
    a.style.background = colorOf(id);
    return a;
  }

  /* -------------------------------------------------------------------- lobby */
  var LOBBY = {
    render: function (root) {
      var self = this;
      root.classList.add('ow-lobby-screen');
      var ui = TV.layout(root, { title: A.title(), sub: L('Сбор авторов', 'Authors gather'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('выйти', 'exit')]] });
      this.chip = el('div', 'tv-chip ow-hubchip', '', ui.right);
      var wrap = el('div', 'ow-lobby', null, ui.body);
      joinPanel(wrap, this);
      var right = el('div', 'ow-lobby-right', null, wrap);
      this.head = el('div', 'ow-lobby-head', null, right);
      this.grid = el('div', 'ow-lobby-grid', null, right);
      this.comp = el('p', 'ow-comp', '', right);
      var row = el('div', 'tv-row ow-lobby-btns', null, right);
      this.bStart = TV.button(L('Начать', 'Start'), function () { self.start(); }, 'tv-btn--primary', { id: 'start', autofocus: true });
      row.appendChild(this.bStart);
      row.appendChild(TV.button(L('Правила партии', 'Game rules'), function () { TV.go('options'); }, '', { id: 'opts' }));
      row.appendChild(TV.button(L('Жанры', 'Genres'), function () { TV.go('genres'); }, '', { id: 'genres' }));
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
      this.chip.className = 'tv-chip ow-hubchip' + (hubStatus === 'connected' ? ' is-ok' : ' is-down');
      this.chip.textContent = hubStatus === 'connected' ? L('Хаб на связи', 'Hub online') : (hubStatus === 'reconnecting' ? L('Переподключаемся…', 'Reconnecting…') : L('Хаб не отвечает', 'The hub isn\'t responding'));
      paintJoin(this);
      var list = present(), n = lobbyCount(), h = hostId(), f0 = TV.focused(), fid = f0 && f0.getAttribute('data-id');
      TV.clear(this.head);
      el('div', 'tv-h2', n ? n + ' ' + S.plural(n, L('автор', 'author'), L('автора', 'authors'), L('авторов', 'authors')) : L('Пока никого', 'Nobody yet'), this.head);
      var need = n < S.MIN ? L('Нужно от 2 до 8 игроков — вдвоём тоже можно', 'You need 2 to 8 players — two is fine') : (n > S.MAX ? L('Слишком много: не больше 8', 'Too many: 8 at most') : L('Жанры: ', 'Genres: ') + A.genresText() + ' · ' + L('начал: ', 'openings: ') + S.count(LANG, A.cfg.genres));
      el('div', 'ow-lobby-need', need, this.head);
      TV.clear(this.grid);
      list.forEach(function (e) {
        var c = el('div', 'ow-pchip' + (online(e.id) ? '' : ' is-offline') + (e.watch ? ' is-watch' : '') + (e.id === h ? ' is-host' : ''), null, self.grid);
        c.setAttribute('data-focus', '');
        c.setAttribute('data-id', 'p-' + e.id);
        var av = el('span', 'ow-ava', e.id === h ? '★' : (e.watch ? '◎' : (e.name.charAt(0) || '?').toUpperCase()), c);
        av.style.background = e.watch ? '#5a4a3c' : A.color(e.c);
        el('span', 'ow-pchip-name', e.name, c);
        if (e.watch || e.id === h) { el('span', 'ow-pchip-tag', e.watch ? L('зритель', 'watching') : L('ведущий', 'host'), c); }
        c.addEventListener('click', function () {
          TV.dialog({ title: e.name, text: L('Что сделать с игроком?', 'What should happen to this player?'),
                      buttons: [{ label: L('Ничего', 'Nothing'), primary: true },
                                { label: e.watch ? L('Пусть играет', 'Let them play') : L('Сделать зрителем', 'Make a spectator'), onPick: function () { e.watch = !e.watch; changed(); } },
                                { label: L('Исключить', 'Remove'), onPick: function () { kick(e.id); } }] });
        });
      });
      if (A.cfg.remote) {
        var rc = el('div', 'ow-pchip is-remote', null, this.grid);
        var ra = el('span', 'ow-ava', '▣', rc); ra.style.background = '#e8e0cc'; ra.style.color = '#2b2118';
        el('span', 'ow-pchip-name', nm(TV_ID), rc);
        el('span', 'ow-pchip-tag', L('с пульта', 'on the remote'), rc);
      }
      if (!list.length) { el('p', 'tv-lead ow-lobby-empty', L('Наведите камеру телефона на QR-код или откройте адрес и введите код комнаты.', 'Point your phone camera at the QR code, or open the address and enter the room code.'), this.grid); }
      this.comp.textContent = A.optsSummary() + (h ? ' · ' + L('ведущий: ', 'host: ') + nm(h) : '');
      this.bHost.hidden = !role;
      A.disable(this.bStart, n < S.MIN || n > S.MAX);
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

  /* --------------------------------------------------------------- the book
     The story on paper. Tokens become spans (words underlined in their author's colour); new ones type out letter by
     letter behind a blinking caret; the text slides up (transform) when it fills the page. One DOM node per token, no
     re-render: a new token is appended, a new story rebuilds. */
  function Book(page) {
    this.page = page;
    this.text = el('div', 'ow-text', null, page);
    this.caret = el('span', 'ow-caret', '');
    this.reset('');
  }
  Book.prototype.reset = function (key, opts) {
    TV.clear(this.text);
    this.key = key; this.n = 0; this.spans = []; this.queue = []; this.shift = 0; this.opts = opts || {};
    this.p = el('p', 'ow-para', null, this.text);
    this.p.appendChild(this.caret);
    this.text.style.transform = 'translate3d(0,0,0)';
    this.text.classList.toggle('is-poem', !!this.opts.poem);
  };
  Book.prototype.setSize = function (px) { if (this.size !== px) { this.size = px; this.text.style.fontSize = px + 'px'; } };
  Book.prototype.sync = function (tokens, animate) {
    var added = false;
    for (var i = this.n; i < tokens.length; i++) {
      var t = tokens[i], prev = tokens[i - 1];
      if (t.k === 'n') { this.p = el('p', 'ow-para', null, this.text); this.p.appendChild(this.caret); this.spans[i] = null; if (animate) { A.cue('bell'); } continue; }
      if (t.k === 'l') { this.p.insertBefore(el('br', ''), this.caret); this.spans[i] = null; continue; }
      var sp = i > 0 && prev && prev.k !== 'n' && prev.k !== 'l' ? S.space(prev, t) : '';
      if (sp) { this.p.insertBefore(document.createTextNode(sp), this.caret); }
      var s = el('span', t.k === 'w' ? 'ow-w' + (t.by ? '' : ' is-start') + (t.a ? ' is-auto' : '') : 'ow-pn');
      if (t.by) { s.style.borderBottomColor = colorOf(t.by); if (t.k === 'p') { s.style.color = ''; } }
      if (t.rh) { s.classList.add('is-rhyme'); }
      this.p.insertBefore(s, this.caret);
      this.spans[i] = s;
      if (animate) { s.textContent = ''; this.queue.push({ s: s, full: t.t, at: 0 }); } else { s.textContent = t.t; }
      added = true;
    }
    this.n = tokens.length;
    if (added && !animate) { this.fit(); }
    return added;
  };
  /* one step of the typing: a letter (more when a lot is waiting) */
  Book.prototype.type = function () {
    if (!this.queue.length) { return false; }
    var per = 1 + Math.floor(this.queue.length / 4), q0;
    while (per > 0 && this.queue.length) {
      q0 = this.queue[0];
      q0.at++;
      q0.s.textContent = q0.full.slice(0, q0.at);
      if (q0.at >= q0.full.length) { this.queue.shift(); }
      per--;
    }
    A.cue('key');
    this.fit();
    return true;
  };
  Book.prototype.flush = function () { while (this.queue.length) { var q0 = this.queue.shift(); q0.s.textContent = q0.full; } this.fit(); };
  /* keep the end of the text (or a given span) in sight: slide the text up */
  Book.prototype.fit = function (focusSpan) {
    var ph = this.page.clientHeight, th = this.text.offsetHeight, y;
    if (!ph) { return; }
    if (focusSpan) { y = Math.max(0, Math.min(th - ph, focusSpan.offsetTop - ph * 0.38)); }
    else { y = Math.max(0, th - ph); }
    y = Math.round(y);
    if (y !== this.shift) { this.shift = y; this.text.style.transform = 'translate3d(0,' + (-y) + 'px,0)'; }
  };
  Book.prototype.mark = function (i, cls, on) { var s = this.spans[i]; if (s) { s.classList.toggle(cls, on !== false); } return s; };
  Book.prototype.clearMarks = function (cls) { var l = this.text.querySelectorAll('.' + cls); for (var i = 0; i < l.length; i++) { l[i].classList.remove(cls); } };

  /* ------------------------------------------------------------- the game */
  var KEYS = {
    ru: ['йцукенгшщзхъ', 'фывапролджэ', 'ячсмитьбюё-'],
    en: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm\'-']
  };
  function storySize(Ex, reading) {
    var n = S.words(Ex) + (Ex.tokens.length - S.words(Ex)) * 0.3;
    if (!reading) { return n > 200 ? 46 : 52; }
    return n <= 50 ? 50 : (n <= 100 ? 44 : (n <= 170 ? 38 : 34));
  }

  var GAME = {
    render: function (root) {
      root.classList.add('ow-game-screen');
      var ui = TV.layout(root, { title: A.title(), sub: ' ', hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('пауза и меню', 'pause and menu')]] });
      this.ui = ui;
      this.chip = el('div', 'tv-chip ow-codechip', '', ui.right);
      var g = el('div', 'ow-game', null, ui.body);
      this.gameEl = g;
      var top = el('div', 'ow-top', null, g);
      this.kicker = el('div', 'ow-kicker', null, top);
      this.turnNo = el('div', 'ow-turnno', '', top);
      var main = el('div', 'ow-main', null, g);
      this.main = main;
      this.bookEl = el('div', 'ow-book', null, main);
      el('div', 'ow-book-edge', null, this.bookEl);
      this.page = el('div', 'ow-page', null, this.bookEl);
      this.book = new Book(this.page);
      this.folded = el('div', 'ow-folded', null, this.bookEl);
      this.side = el('div', 'ow-side', null, main);
      this.kbBox = el('div', 'ow-kbbox', null, g);
      var bottom = el('div', 'ow-bottom', null, g);
      this.playersEl = el('div', 'ow-players', null, bottom);
      this.ctrl = el('div', 'tv-row ow-ctrl', null, bottom);
      this.annEl = el('div', 'ow-ann', null, root);
      this.reactEl = el('div', 'ow-reacts', null, root);
      this.pauseEl = el('div', 'ow-paused', null, root);
      el('div', 'ow-paused-title', L('Пауза', 'Pause'), this.pauseEl);
      this.paint();
    },
    onShow: function () {
      var self = this;
      if (this.resumeOnShow) { this.resumeOnShow = false; A.party.resume(); }
      this.ctrlKey = null; this.sideKey = null; this.paint();
      TV.every(100, function () { self.tickPaint(); });
      TV.every(45, function () { self.typeTick(); });
    },
    onHide: function () { this.stopReading(); },
    controls: function (list) {
      var key = list.map(function (b) { return b[0] + '|' + b[1]; }).join('|');
      if (key === this.ctrlKey) { return; }
      this.ctrlKey = key;
      var f = TV.focused(), fid = f && f.getAttribute('data-id'), inKb = f && f.closest && f.closest('.ow-kb');
      TV.clear(this.ctrl);
      for (var i = 0; i < list.length; i++) { this.ctrl.appendChild(TV.button(list[i][1], list[i][2], (i === 0 ? 'tv-btn--primary' : '') + ' tv-btn--small', { id: list[i][0] })); }
      if (TV.dialogOpen() || (inKb && document.body.contains(f))) { if (list.length) { this.firstId = list[0][0]; } return; }
      if (list.length && list[0][0] !== this.firstId && this.ctrl.firstChild) { this.firstId = list[0][0]; TV.focus(this.ctrl.firstChild, true); return; }
      if (!(fid && TV.focus('[data-id="' + fid + '"]', true)) && this.ctrl.firstChild) { TV.focus(this.ctrl.firstChild, true); }
    },
    paint: function () {
      if (!G || !G.started || !G.E) { return; }
      if (G.phase === 'end') { var c0 = TV.current(); if (c0 && c0.name === 'game') { this.stopReading(); TV.replace('final'); } return; }
      if (G.phase !== 'game') { return; }
      var self = this, s = G.step || {}, Ex = E(), o = G.opts;
      A.look({ calm: true });
      this.chip.textContent = L('Код ', 'Code ') + (G.code || '') + (hostId() ? L(' · ведущий ', ' · host ') + nm(hostId()) : '');
      this.chip.classList.toggle('is-down', hubStatus !== 'connected');
      this.pauseEl.classList.toggle('is-on', !!G.paused);
      var sub = this.ui.header.querySelector('.tv-title-sub');
      var g = S.GENRES[o.lang][Ex.genre];
      if (sub) { sub.textContent = ''; }
      this.paintTop(s, Ex, g);
      this.paintBook(s, Ex);
      this.paintSide(s, Ex, g);
      this.paintKeyboard(s, Ex);
      this.paintPlayers(s, Ex);
      var l = [];
      if (s.k === 'intro') { l.push(['go', L('Начать сейчас', 'Start now'), function () { A.party.skip(); }]); }
      if (s.k === 'turn') {
        if (s.pid !== TV_ID) { l.push(['skip', L('Пропустить ход', 'Skip the turn'), function () { A.party.skip(); }]); }
        if (G.endsAt) { l.push(['more', L('+15 с', '+15 s'), function () { A.party.extend(15); }]); }
        if (!S.isLast(Ex)) { l.push(['last', L('Последний ход', 'Last turn'), function () { A.party.lastTurn(); }]); }
      }
      if (s.k === 'read') {
        l.push(['next', L('Дальше', 'Next'), function () { A.party.skip(); }]);
        l.push(['again', L('Читать заново', 'Read again'), function () { self.readKey = null; self.paintBook(G.step, E()); }]);
      }
      if (s.k === 'guess' || s.k === 'natural') { l.push(['next', s.shown ? L('Дальше', 'Next') : L('Показать', 'Reveal'), function () { A.party.skip(); }]); }
      if (s.k === 'title' || s.k === 'vtitle' || s.k === 'vword') { l.push(['next', L('Дальше', 'Next'), function () { A.party.skip(); }]); }
      l.push(['menu', L('Меню', 'Menu'), function () { self.menu(); }]);
      this.controls(l);
      this.paintAnn();
      this.tickPaint();
    },
    paintTop: function (s, Ex, g) {
      var o = G.opts, key = [s.k, Ex.turn, Ex.total, Ex.genre].join('|');
      if (this.topKey === key) { return; }
      this.topKey = key;
      TV.clear(this.kicker);
      if (g) { var gi = A.icon(g.icon, 'ow-kicker-icon', this.kicker); gi.style.color = g.color; }
      el('span', 'ow-kicker-genre', g ? g.name : '', this.kicker);
      el('span', 'ow-kicker-rule', A.modeName(o.mode) + ' · ' + A.turnRule(o), this.kicker);
      var t = '';
      if (s.k === 'intro') { t = L('Начало истории', 'The opening'); }
      else if (s.k === 'turn') { t = L('Ход ', 'Turn ') + (Ex.turn + 1) + L(' из ', ' of ') + Ex.total; }
      else { t = L('История готова · ', 'The story is done · ') + S.words(Ex) + ' ' + S.plural(S.words(Ex), L('слово', 'word'), L('слова', 'words'), L('слов', 'words')); }
      this.turnNo.textContent = t;
      this.turnNo.classList.toggle('is-last', s.k === 'turn' && S.isLast(Ex));
    },
    /* the story: folded strips in the nonsense mode while writing, the book otherwise */
    paintBook: function (s, Ex) {
      var o = G.opts, end = s.k !== 'intro' && s.k !== 'turn', fold = o.mode === 'nonsense' && !end, key = G.storyKey + (end ? ':end' : ':w');
      this.bookEl.classList.toggle('is-folded', fold);
      this.bookEl.classList.toggle('is-end', end);
      if (this.book.key !== key) {
        var first = !this.book.key || this.book.key.split(':').slice(0, -1).join(':') !== G.storyKey;
        this.book.reset(key, { poem: o.mode === 'rhyme' });
        this.book.setSize(storySize(Ex, end));
        /* a TV restart (or the end, which re-lays the whole story) shows what is there at once; later words type out */
        this.book.sync(Ex.tokens, false);
        if (end && !first) { this.page.classList.remove('is-unfold'); void this.page.offsetWidth; this.page.classList.add('is-unfold'); }
      } else {
        this.book.sync(Ex.tokens, !end);
      }
      if (fold) { this.paintFolded(Ex); }
      this.book.caret.style.display = end ? 'none' : '';
      /* marks of the end phases */
      if (s.k === 'read') { this.startReading(s, Ex); } else { this.stopReading(); }
      var mk = [s.k, s.n, s.i, s.shown ? 1 : 0].join('|');
      if (this.markKey !== mk) {
        this.markKey = mk;
        this.book.clearMarks('is-hl'); this.book.clearMarks('is-cand'); this.book.clearMarks('is-now');
        if ((s.k === 'guess' || s.k === 'natural') && s.items && s.items[s.i]) { var sp = this.book.mark(s.items[s.i].tok, 'is-hl'); if (sp) { this.book.fit(sp); } }
        if (s.k === 'vword') { s.list.forEach(function (x) { GAME.book.mark(x.i, 'is-cand'); }); this.book.fit(this.book.spans[s.list[0].i]); }
        if (s.k === 'title' || s.k === 'vtitle') { this.book.fit(this.book.spans[0] || null); }
      }
    },
    paintFolded: function (Ex) {
      var key = Ex.turns.length + '|' + Ex.tokens.length;
      if (this.foldKey === key) { return; }
      this.foldKey = key;
      TV.clear(this.folded);
      var groups = [];
      if (Ex.tokens.length && Ex.tokens[0].n === -1) { var k0 = 0; while (k0 < Ex.tokens.length && Ex.tokens[k0].n === -1) { k0++; } groups.push({ by: '', from: 0, to: k0 }); }
      Ex.turns.forEach(function (t) { groups.push({ by: t.by, from: t.from, to: t.to }); });
      var shown = groups.slice(-7);
      shown.forEach(function (gr, i) {
        var txt = S.text(Ex.tokens, gr.from, gr.to), strip = el('div', 'ow-strip' + (i === shown.length - 1 ? ' is-last' : ''), null, GAME.folded);
        strip.style.setProperty('--c', gr.by ? colorOf(gr.by) : '#b9a78a');
        strip.style.width = Math.max(30, Math.min(100, 18 + txt.length * 1.1)) + '%';
        el('span', 'ow-strip-who', gr.by ? nm(gr.by) : L('начало', 'opening'), strip);
        if (i === shown.length - 1) {
          var lw = '';
          for (var j = gr.to - 1; j >= gr.from; j--) { if (Ex.tokens[j].k === 'w') { lw = Ex.tokens[j].t; break; } }
          el('span', 'ow-strip-word', '… ' + lw, strip);
        } else { el('span', 'ow-strip-hidden', '', strip); }
      });
      el('div', 'ow-fold-note', L('Лист сложен: ', 'The sheet is folded: ') + groups.length + ' ' + S.plural(groups.length, L('предложение', 'sentence'), L('предложения', 'sentences'), L('предложений', 'sentences')) + L(' · развернём в конце', ' · we unfold it at the end'), this.folded);
    },
    typeTick: function () {
      if (!this.book || TV.current().name !== 'game') { return; }
      this.book.type();
    },
    /* reading aloud: the words light up one by one */
    startReading: function (s, Ex) {
      var self = this, key = s.n + ':' + G.storyKey;
      if (this.readKey === key) { return; }
      this.stopReading();
      this.readKey = key;
      this.book.flush();
      var n = s.n;
      this.reader = A.read(A.chunks(Ex.tokens), G.opts.lang, function (i) {
        self.book.clearMarks('is-now');
        var sp = self.book.mark(i, 'is-now');
        if (sp) { self.book.fit(sp); }
      }, function () {
        self.book.clearMarks('is-now');
        TV.after(900, function () { A.party.readDone(n); });
      }, { voice: G.opts.voice, delay: 900 + (s.delay || 0) });
      this.readMode = this.reader.mode;
      this.sideKey = null;
    },
    stopReading: function () { if (this.reader) { this.reader.stop(); this.reader = null; } this.readKey = null; },
    paintSide: function (s, Ex, g) {
      var key = [s.k, s.n, s.pid, s.i, s.shown ? 1 : 0, JSON.stringify(s.votes || {}), JSON.stringify(s.titles || {}), online(s.pid || '') ? 1 : 0, this.readMode || '',
                 Ex.order.join(','), S.isLast(Ex) ? 1 : 0, s.err || '', s.errN || 0].join('|');
      if (this.sideKey === key) { return; }
      this.sideKey = key;
      var side = this.side, self = this;
      TV.clear(side);
      side.className = 'ow-side is-' + s.k;
      this.tNum = null; this.tBar = null;
      function timer(parent) {
        if (!G.endsAt) { return; }
        var tb = el('div', 'ow-timer', null, parent);
        self.tNum = el('div', 'ow-timer-num', '', tb);
        var tr = el('div', 'tv-progress tv-progress--thick ow-timer-bar', null, tb);
        self.tBar = el('div', 'tv-progress-bar', null, tr);
      }
      if (s.k === 'intro') {
        var card = el('div', 'ow-genrecard', null, side);
        if (g) { card.style.setProperty('--gc', g.color); A.icon(g.icon, 'ow-genrecard-icon', card); }
        el('div', 'ow-genrecard-name', g ? g.name : '', card);
        el('div', 'ow-genrecard-mode', A.modeName(G.opts.mode), card);
        el('p', 'ow-side-text', Ex.starter ? L('Вот начало. Продолжаем по очереди — первым пишет ', 'Here is the opening. We go on in turns — first up: ') + nm(S.turnOf(Ex)) + '.'
          : L('Чистый лист! Первое слово — за ', 'A blank page! The first word is ') + nm(S.turnOf(Ex)) + L('.', '’s.'), side);
        if (Ex.opts.mode === 'secret' || Ex.opts.keyword) { el('p', 'ow-side-note', L('Тайные слова уже на телефонах. Никому не показывай!', 'The secret words are on the phones. Don\'t show anyone!'), side); }
        return;
      }
      if (s.k === 'turn') {
        var who = s.pid, box = el('div', 'ow-writer', null, side);
        box.style.setProperty('--pc', colorOf(who));
        el('div', 'tv-eyebrow', S.isLast(Ex) ? L('Последний ход!', 'The last turn!') : L('Сейчас пишет', 'Now writing'), box);
        var av = avatar(who, box, 'ow-ava--big');
        void av;
        el('div', 'ow-writer-name', nm(who), box);
        el('div', 'ow-writer-state' + (online(who) ? '' : ' is-off'), s.err ? ERR(s.err) : (online(who) ? (who === TV_ID ? L('пишет с пульта…', 'typing on the remote…') : L('пишет…', 'writing…')) : L('нет связи — пропустим через 15 с', 'offline — skipped in 15 s')), box);
        timer(box);
        var nx = Ex.order[(Ex.pos + 1) % Ex.order.length];
        if (!S.isLast(Ex) && nx && nx !== who) { el('div', 'ow-next', [L('Потом: ', 'Next: '), el('b', '', nm(nx))], side); }
        el('p', 'ow-side-text', L('За ход — ', 'A turn: ') + A.turnRule(G.opts) + L('. Знаки препинания и «Абзац» — кнопками на телефоне.', '. Punctuation and “New paragraph” are buttons on the phone.'), side);
        return;
      }
      if (s.k === 'read') {
        var rb = el('div', 'ow-reading', null, side);
        var eq = el('div', 'ow-eq' + (this.readMode === 'voice' ? ' is-voice' : ''), null, rb);
        for (var i = 0; i < 5; i++) { el('i', '', '', eq); }
        el('div', 'ow-reading-title', L('Читаем вслух', 'Reading aloud'), rb);
        el('p', 'ow-side-text', this.readMode === 'voice' ? L('Слушайте! Слова подсвечиваются, как в караоке.', 'Listen! The words light up like karaoke.') : L('У телевизора нет голоса для этого языка — читайте вместе по подсветке.', 'The TV has no voice for this language — read along with the highlight.'), rb);
        return;
      }
      if (s.k === 'guess' || s.k === 'natural') {
        var it = s.items[s.i], card2 = el('div', 'ow-secret' + (s.shown ? ' is-shown' : ''), null, side);
        el('div', 'tv-eyebrow', (s.k === 'guess' ? L('Чьё тайное слово?', 'Whose secret word?') : L('Ключевое слово', 'A keyword')) + ' · ' + (s.i + 1) + '/' + s.items.length, card2);
        el('div', 'ow-secret-word', q(it.w), card2);
        if (s.k === 'natural') { el('div', 'ow-secret-who', [avatar(it.pid, null), ' ' + nm(it.pid)], card2); }
        if (!s.shown) {
          el('p', 'ow-side-text', s.k === 'guess' ? L('Голосуйте на телефонах.', 'Vote on your phones.') : L('Естественно ли оно прозвучало? Голосуйте.', 'Did it come in naturally? Vote.'), side);
          this.votesRow(side, voters(it.pid), s.votes);
          timer(side);
        } else if (s.k === 'guess') {
          var res = el('div', 'ow-result', null, side);
          el('div', 'ow-result-who', [avatar(it.pid, null), ' ' + nm(it.pid)], res);
          el('div', 'ow-result-text', s.res.right.length ? L('Угадали: ', 'Guessed: ') + s.res.right.map(nm).join(', ') + ' +1' : L('Никто не угадал', 'Nobody guessed'), res);
          if (s.res.sneaky) { el('div', 'ow-result-text is-gold', nm(it.pid) + L(' — незаметно! +1', ' — sneaky! +1'), res); }
        } else {
          var r2 = el('div', 'ow-result', null, side);
          el('div', 'ow-result-big' + (s.res.ok ? ' is-yes' : ''), s.res.ok ? L('Естественно! +2', 'Natural! +2') : L('Торчит…', 'It sticks out…'), r2);
          el('div', 'ow-result-text', L('да: ', 'yes: ') + s.res.yes + L(' из ', ' of ') + s.res.n, r2);
        }
        return;
      }
      if (s.k === 'title') {
        el('div', 'ow-side-head', L('Придумайте название', 'Think of a title'), side);
        el('p', 'ow-side-text', L('Каждый пишет своё на телефоне — потом голосуем.', 'Everyone writes one on their phone — then we vote.'), side);
        this.votesRow(side, voters(null), s.titles);
        timer(side);
        return;
      }
      if (s.k === 'vtitle' || s.k === 'vword') {
        el('div', 'ow-side-head', s.k === 'vtitle' ? L('Лучшее название', 'The best title') : L('Лучшее слово', 'The best word'), side);
        var ul = el('div', 'ow-cands', null, side);
        s.list.forEach(function (x, j) {
          var row = el('div', 'ow-cand', null, ul);
          el('span', 'ow-cand-n', String(j + 1), row);
          el('span', 'ow-cand-t', s.k === 'vtitle' ? x.t : x.w, row);
          var dot = el('span', 'ow-cand-dot', '', row); dot.style.background = colorOf(x.by);
        });
        this.votesRow(side, voters(null), s.votes);
        timer(side);
      }
    },
    votesRow: function (parent, list, votes) {
      var row = el('div', 'ow-voters', null, parent);
      list.forEach(function (p) { var v = el('span', 'ow-voter' + (votes && votes[p] !== undefined && votes[p] !== '' ? ' is-done' : ''), null, row); avatar(p, v); el('span', 'ow-voter-mark', '✓', v); });
    },
    paintKeyboard: function (s, Ex) {
      var box = this.kbBox, self = this;
      var need = s.k === 'turn' && s.pid === TV_ID && !G.paused;
      var key = need ? 'kb' + s.n : '';
      if (this.kbKey === key) { if (this.kbField) { this.kbField.textContent = (G.remoteDraft || '') + ' '; } return; }
      this.kbKey = key;
      TV.clear(box);
      box.className = 'ow-kbbox' + (need ? ' is-on' : '');
      this.gameEl.classList.toggle('has-kb', need);
      this.kbField = null;
      if (!need) { return; }
      var kb = el('div', 'ow-kb', null, box);
      var head = el('div', 'ow-kb-head', null, kb);
      el('span', 'ow-kb-who', L('Пульт пишет: ', 'Remote writes: '), head);
      this.kbField = el('span', 'ow-kb-field', ' ', head);
      var rows = KEYS[LANG === 'en' ? 'en' : 'ru'];
      rows.forEach(function (r, ri) {
        var row = el('div', 'ow-kb-row', null, kb);
        r.split('').forEach(function (ch, ci) {
          var k = el('div', 'tv-key ow-kb-key', ch.toUpperCase(), row);
          k.setAttribute('data-focus', ''); k.setAttribute('data-id', 'kb-' + ch); k.setAttribute('data-silent', '');
          if (!ri && !ci) { k.setAttribute('data-autofocus', ''); }
          k.addEventListener('click', function () { self.type(ch); });
        });
      });
      var pr = el('div', 'ow-kb-row', null, kb);
      ['.', ',', '!', '?', '—', '…'].forEach(function (ch, i) {
        var k = el('div', 'tv-key ow-kb-key ow-kb-punct', ch, pr);
        k.setAttribute('data-focus', ''); k.setAttribute('data-id', 'kb-p' + i); k.setAttribute('data-silent', '');
        k.addEventListener('click', function () { self.type(ch); });
      });
      [['sp', L('Пробел', 'Space'), ' '], ['para', L('Абзац', 'New ¶'), ' ¶ '], ['bs', '⌫', '⌫'], ['ok', L('Готово', 'Done'), 'OK']].forEach(function (b) {
        var k = el('div', 'tv-key tv-key--wide ow-kb-key ow-kb-' + b[0], b[1], pr);
        k.setAttribute('data-focus', ''); k.setAttribute('data-id', 'kb-' + b[0]); k.setAttribute('data-silent', '');
        k.addEventListener('click', function () { self.type(b[2]); });
      });
      if (!TV.dialogOpen()) { TV.focus('[data-id="kb-' + rows[0].charAt(0) + '"]', true); }
      void Ex;
    },
    type: function (ch) {
      if (!G || !G.step || G.step.k !== 'turn' || G.step.pid !== TV_ID) { return; }
      if (ch === 'OK') { if (!A.party.remoteAnswer(G.remoteDraft || '')) { TV.sfx('bad'); } return; }
      if (ch === '⌫') { G.remoteDraft = (G.remoteDraft || '').slice(0, -1); }
      else if ((G.remoteDraft || '').length < S.maxChars(E())) { G.remoteDraft = (G.remoteDraft || '') + ch; }
      A.cue('key');
      if (this.kbField) { this.kbField.textContent = G.remoteDraft + ' '; }
    },
    paintPlayers: function (s, Ex) {
      var box = this.playersEl, scored = S.scored(Ex);
      var key = Ex.order.join(',') + '|' + (s.k === 'turn' ? s.pid : '') + '|' + (scored ? JSON.stringify(Ex.scores) : '') + '|' + Ex.order.map(function (p) { return online(p) ? 1 : 0; }).join('') + (hostId() || '');
      if (this.plKey === key) { return; }
      this.plKey = key;
      TV.clear(box);
      box.classList.toggle('is-many', Ex.order.length > 5);
      this.curChip = null;
      Ex.order.forEach(function (p) {
        var c = el('div', 'ow-player' + (s.k === 'turn' && s.pid === p ? ' is-now' : '') + (online(p) ? '' : ' is-offline'), null, box);
        c.style.setProperty('--pc', colorOf(p));
        avatar(p, c);
        el('span', 'ow-player-name', (p === hostId() ? '★ ' : '') + nm(p), c);
        if (scored) { el('b', 'ow-player-v', String(Ex.scores[p] || 0), c); }
        if (s.k === 'turn' && s.pid === p) { var bar = el('div', 'ow-player-bar', null, c); GAME.curChip = el('div', 'ow-player-fill', null, bar); }
      });
    },
    paintAnn: function () {
      var a = G.ann, show = a && a.until > now();
      this.annEl.classList.toggle('is-on', !!show);
      if (show && this.annEl.n !== a.n) {
        this.annEl.n = a.n;
        TV.clear(this.annEl);
        el('div', 'ow-ann-title', a.title, this.annEl);
        if (a.text) { el('div', 'ow-ann-text', a.text, this.annEl); }
      }
    },
    paintReacts: function () {
      if (!this.reactEl || !this.reactEl.parentNode) { return; }
      var t = now(), live = reacts.filter(function (r) { return t - r.at < 3500; }), self = this;
      if (live.length === (this.reactN || 0) && live.length === 0) { return; }
      this.reactN = live.length;
      TV.clear(this.reactEl);
      live.forEach(function (r) {
        var b = el('div', 'ow-react', [el('b', '', r.text), ' ' + r.who], self.reactEl);
        b.style.left = (300 + r.x * 240) + 'px';
        b.style.animationDelay = (-(t - r.at) / 1000).toFixed(2) + 's';
      });
    },
    tickPaint: function () {
      var f = TV.focused();
      if (!TV.dialogOpen() && this.ctrl && this.ctrl.firstChild && (!f || !document.body.contains(f)) && TV.current().name === 'game') { TV.focus(this.ctrl.firstChild, true); }
      if (G && G.ann && (G.ann.until > now()) !== this.annEl.classList.contains('is-on')) { this.paintAnn(); }
      this.paintReacts();
      if (!G || !G.started || !G.step || G.phase !== 'game') { return; }
      var lft = A.party.left(), total = G.total || 15000, p = Math.max(0, Math.min(1, lft / total));
      if (this.tNum && this.tNum.parentNode) {
        var sec = Math.ceil(lft / 1000);
        if (this.tNum.textContent !== String(sec)) {
          if (this.tNum.textContent && sec <= 5 && sec > 0 && !G.paused && G.step.k === 'turn') { A.cue(sec <= 3 ? 'last' : 'tick'); }
          this.tNum.textContent = String(sec);
        }
        this.tNum.classList.toggle('is-urgent', lft < 6000);
        this.tBar.style.setProperty('--p', p);
        this.tBar.classList.toggle('is-urgent', lft < 6000);
      }
      if (this.curChip && this.curChip.parentNode) { this.curChip.style.transform = 'scaleX(' + (G.endsAt ? p : 1).toFixed(3) + ')'; }
    },
    menu: function () {
      var self = this, wasPaused = G.paused;
      A.party.pause();
      var btns = [{ label: L('Продолжить', 'Continue'), primary: true, onPick: function () { if (!wasPaused) { A.party.resume(); } } }];
      if (G.endsAt) { btns.push({ label: L('+30 секунд', '+30 seconds'), onPick: function () { A.party.extend(30); if (!wasPaused) { A.party.resume(); } } }); }
      btns.push({ label: L('Правила', 'Rules'), onPick: function () { self.resumeOnShow = !wasPaused; TV.go('howto'); } });
      btns.push({ label: L('Исключить игрока', 'Remove a player'), onPick: function () { self.resumeOnShow = !wasPaused; TV.go('kick'); } });
      if (G.step && G.step.k === 'turn') {
        btns.push({ label: L('Закончить историю', 'End the story'), onPick: function () {
          TV.dialog({ title: L('Закончить историю?', 'End the story?'), text: L('История закончится сейчас: телевизор прочтёт её, потом — голосования.', 'The story ends now: the TV reads it, then the votes.'),
                      buttons: [{ label: L('Нет', 'No'), primary: true, onPick: function () { if (!wasPaused) { A.party.resume(); } } }, { label: L('Да', 'Yes'), onPick: function () { G.paused = false; A.party.finish(); } }] });
        } });
      }
      btns.push({ label: L('Выйти в меню', 'To the menu'), onPick: function () { self.stopReading(); TV.home(); } });
      TV.dialog({ title: L('Пауза', 'Pause'), text: L('Историю можно продолжить и после выхода в меню.', 'You can continue the story after going to the menu.'), buttons: btns,
                  onClose: function () { if (!wasPaused) { A.party.resume(); } } });
    },
    onKey: function (key, ev) {
      if (key === TV.KEY.BACK) { this.menu(); return true; }
      if (key === TV.KEY.PLAYPAUSE || key === TV.KEY.PAUSE || key === TV.KEY.PLAY) { if (G.paused) { A.party.resume(); } else { A.party.pause(); } return true; }
      /* a keyboard (desktop, or a TV keyboard) types for the remote player */
      if (this.kbField && ev && ev.key) {
        if (ev.key.length === 1 && /[a-zа-яё0-9\-' .,!?—…]/i.test(ev.key)) { this.type(ev.key.toLowerCase()); return true; }
        if (ev.key === 'Backspace') { this.type('⌫'); return true; }
      }
      return false;
    }
  };
  TV.screen('game', GAME);
  A.onChange(function () {
    var c = TV.current();
    if (!c) { return; }
    if (c.name === 'lobby') { LOBBY.paint(); } else if (c.name === 'game') { GAME.paint(); } else if (c.name === 'final') { FINAL.paint(); }
    else if (c.name === 'kick' && G && G.phase === 'end') { TV.replace('final'); }
  });

  /* -------------------------------------------------------------------- kick */
  TV.screen('kick', {
    render: function (root) {
      var ui = TV.layout(root, { title: A.title(), sub: L('Исключить игрока', 'Remove a player'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('исключить', 'remove')], [L('Назад', 'Back'), L('назад', 'back')]] });
      el('p', 'tv-lead', L('Исключённый игрок выходит из истории, его слова остаются. Телефон вернётся на экран входа.', 'A removed player leaves the story; their words stay. Their phone goes back to the join screen.'), ui.body);
      var grid = el('div', 'ow-kick tv-mt-2', null, ui.body);
      var list = G && G.E ? phoneSeats() : [];
      list.forEach(function (id, i) {
        var c = el('div', 'ow-pchip', null, grid);
        c.setAttribute('data-focus', '');
        c.setAttribute('data-id', 'k-' + i);
        if (!i) { c.setAttribute('data-autofocus', ''); }
        avatar(id, c);
        el('span', 'ow-pchip-name', nm(id), c);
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
  var FINAL = {
    render: function (root) {
      var self = this, Ex = E(), f = G.final || {}, g = S.GENRES[Ex.opts.lang][Ex.genre];
      root.classList.add('ow-final-screen');
      var ui = TV.layout(root, { title: A.title(), sub: L('История готова', 'The story is done'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var wrap = el('div', 'ow-final', null, ui.body);
      var cover = el('div', 'ow-cover tv-anim-pop', null, wrap);
      if (g) { cover.style.setProperty('--gc', g.color); }
      var ch = el('div', 'ow-cover-head', null, cover);
      if (g) { A.icon(g.icon, 'ow-cover-icon', ch); }
      el('span', 'ow-cover-genre', (g ? g.name : '') + ' · ' + A.modeName(Ex.opts.mode), ch);
      el('div', 'ow-cover-title', f.title || '', cover);
      var au = el('div', 'ow-authors', null, cover);
      G.authors.forEach(function (p) { var s = el('span', 'ow-author', null, au); var dot = el('b', '', '', s); dot.style.background = colorOf(p); s.appendChild(document.createTextNode(nm(p))); });
      var facts = el('div', 'ow-cover-facts', null, cover);
      el('div', 'tv-chip', [L('Слов', 'Words'), el('b', '', String(f.words || 0))], facts);
      if (G.best) { el('div', 'tv-chip ow-bestchip', [L('Лучшее слово', 'Best word'), el('b', '', q(G.best.w) + ' — ' + nm(G.best.by))], facts); }
      if (Ex.rhymes.length) { el('div', 'tv-chip', [L('Рифм', 'Rhymes'), el('b', '', String(Ex.rhymes.length))], facts); }
      var excerpt = el('div', 'ow-cover-text', null, cover);
      excerpt.textContent = S.text(Ex.tokens).replace(/\n+/g, ' ').slice(0, 260) + (S.text(Ex.tokens).length > 260 ? '…' : '');
      var right = el('div', 'ow-final-right', null, wrap);
      this.qrBox = el('div', 'ow-panel ow-keep', null, right);
      if (S.scored(Ex)) {
        var tab = el('div', 'ow-panel ow-scores', null, right);
        el('div', 'tv-eyebrow', L('Очки', 'Points'), tab);
        S.standings(Ex).forEach(function (x, i) {
          var r = el('div', 'ow-frow' + ((G.winners || []).indexOf(x.p) >= 0 ? ' is-won' : ''), null, tab);
          r.setAttribute('data-focus', ''); r.setAttribute('data-id', 'f-' + i);
          var nmc = el('span', 'ow-fcell ow-fname', null, r);
          avatar(x.p, nmc);
          el('span', '', ((G.winners || []).indexOf(x.p) >= 0 ? '★ ' : '') + nm(x.p), nmc);
          el('span', 'ow-fcell', String(x.score), r);
          el('span', 'ow-fcell ow-fdim', x.words + ' ' + L('сл.', 'w.'), r);
        });
      }
      var row = el('div', 'tv-row ow-final-btns', null, right);
      row.appendChild(TV.button(L('Ещё история', 'Another story'), function () { A.party.backToLobby(); TV.home(); TV.go('lobby'); }, 'tv-btn--primary tv-btn--small', { id: 'again', autofocus: true }));
      row.appendChild(TV.button(L('Книга', 'The book'), function () { TV.go('story', { i: 0 }); }, 'tv-btn--small', { id: 'book' }));
      row.appendChild(TV.button(L('Истории', 'Stories'), function () { TV.go('stories'); }, 'tv-btn--small', { id: 'shelf' }));
      row.appendChild(TV.button(L('В меню', 'Menu'), function () { self.leave(); }, 'tv-btn--small', { id: 'menu' }));
      this.voteRow = row;
      this.voteBox = el('div', 'ow-vote', null, right);
      this.makeVote();
      this.paint();
    },
    /* «Another story» / «Menu» from the phones: (again) whenever this screen shows without an open vote */
    makeVote: function () {
      if (!room || !G || !present().length || !room.voteButtons || (room.vote && room.vote())) { return; }
      var nv = room.voteButtons([this.voteRow.children[0], this.voteRow.children[3]], { key: 'final' + G.games + ':' + Date.now() });
      TV.clear(this.voteBox);
      if (nv) { this.voteBox.appendChild(nv.badge()); }
    },
    paint: function () {
      if (!this.qrBox || !G || !G.final) { return; }
      var f = G.final, key = f.up + '|' + f.url;
      if (this.qrKey === key) { return; }
      this.qrKey = key;
      TV.clear(this.qrBox);
      el('div', 'tv-eyebrow', L('Забрать историю', 'Take the story home'), this.qrBox);
      if (f.url) {
        var row = el('div', 'ow-keep-row', null, this.qrBox);
        var qb = el('div', 'ow-qr ow-qr--keep', null, row);
        qb.appendChild(Party.qr(f.url, 230));
        var tx = el('div', 'ow-keep-text', null, row);
        el('div', 'ow-url ow-url--big', f.url.replace(/^https?:\/\//, ''), tx);
        el('p', 'ow-side-text', L('Наведите камеру телефона — история откроется, её можно сохранить или переслать. Кнопка «Открыть историю» есть и на телефонах игроков.', 'Point a phone camera here — the story opens, ready to save or send. The players\' phones have an “Open the story” button too.'), tx);
      } else {
        el('p', 'ow-side-text', f.up === 'sending' ? L('Сохраняем историю на хабе…', 'Keeping the story on the hub…')
          : (f.up === 'old' ? L('Этот хаб не умеет хранить истории (нужен Party Hub 1.5). История сохранена на телевизоре — меню «Истории».', 'This hub can\'t keep stories (Party Hub 1.5 is needed). The story is kept on the TV — see “Stories”.')
            : L('Не удалось сохранить историю на хабе. Она есть на телевизоре — меню «Истории».', 'Couldn\'t keep the story on the hub. It\'s on the TV — see “Stories”.')), this.qrBox);
      }
    },
    onShow: function () { var self = this; A.look({ hero: true }); this.qrKey = null; this.paint(); TV.after(50, function () { if (TV.current().name === 'final') { self.makeVote(); } }); },
    leave: function () { closeRoom(); TV.home(); },
    onKey: function (key) {
      if (key === TV.KEY.BACK) {
        var self = this;
        TV.dialog({ title: L('Выйти в меню?', 'Go to the menu?'), text: L('Комната закроется, телефоны отключатся. История останется в «Историях».', 'The room will close and phones will disconnect. The story stays in “Stories”.'),
                    buttons: [{ label: L('Остаться', 'Stay'), primary: true }, { label: L('Выйти', 'Exit'), onPick: function () { self.leave(); } }] });
        return true;
      }
      return false;
    }
  };
  TV.screen('final', FINAL);
})();
