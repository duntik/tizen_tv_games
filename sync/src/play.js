/* «Ассоциации-синхрон» / Think Alike — the game with phones: the room on the party hub, the lobby (players, spectators,
   the host), the round machine (intro -> input -> reveal -> next), the phone views, merge votes, the remote player and
   the TV screens: lobby, the game, kick, final. The answers of a round live only in G.step.ans (memory +
   localStorage) and reach the TV DOM only in the reveal. */
(function () {
  'use strict';
  var A = Sy, S = Sync, el = TV.el;
  var room = null, G = null, hubStatus = 'connected', role = null;
  var SESSION = Math.random().toString(36).slice(2, 7);   /* view ids never repeat across TV restarts */
  var cur = {}, seq = 0, reacts = [], reactAt = {};
  var INTRO_MS = 2600, FLIP_AT = 700, GRACE_MS = 1300, ALL_IN_MS = 700;
  var TV_ID = 'tv';
  var BANNER_H = 128;              /* the result lines under the cards */

  function now() { return Date.now(); }
  var lastSaved = '';
  function save() {
    if (!G) { return; }
    var s = JSON.stringify(G);
    if (s !== lastSaved) { lastSaved = s; try { window.localStorage.setItem('tv.sync.party', s); } catch (e) { lastSaved = ''; } }
  }
  function fresh(code) { return { code: code, phase: 'lobby', players: {}, order: [], started: false, games: 0, wins: {}, tonight: {}, hist: [], ncol: 0 }; }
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
  /* who plays in the lobby: everyone present except spectators (+ the remote player when that rule is on) */
  function players() { return present().filter(function (e) { return !e.watch; }); }
  function lobbyCount() { return players().length + (A.cfg.remote ? 1 : 0); }
  function nm(id) { return id === TV_ID ? L('Пульт', 'Remote') : (G && G.players[id] ? G.players[id].name : '?'); }
  function seated(id) { return !!(G && G.E && G.E.seats.indexOf(id) >= 0); }
  function online(id) { if (id === TV_ID) { return true; } var p = room && room.player(id); return !!(p && p.online); }
  function phoneSeats() { return G && G.E ? G.E.seats.filter(function (p) { return p !== TV_ID; }) : []; }
  function colorOf(id) { if (id === TV_ID) { return '#e8eefc'; } var e = G && G.players[id]; return A.color(e ? e.c : 0); }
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

  /* -------------------------------------------------------------- the flow */
  function setStep(k, data) {
    var s = data || {};
    s.k = k;
    G.stepSeq = (G.stepSeq || 0) + 1;
    s.n = G.stepSeq;
    s.t0 = now();
    G.step = s;
    G.endsAt = 0; G.total = 0; G.paused = false; G.tk = 0;
    if (k === 'input' && G.opts.timer) { G.endsAt = now() + G.opts.timer * 1000; G.total = G.opts.timer * 1000; }
    G.mpick = {};
    G.remoteDraft = '';
    changed();
  }
  function stat(key, add) { var s = TV.store.get('stats', {}) || {}; s[key] = (s[key] || 0) + (add || 1); TV.store.set('stats', s); }

  function startGame() {
    var list = players(), ids = list.map(function (e) { return e.id; });
    if (A.cfg.remote) { ids.push(TV_ID); }
    var n = ids.length, mode = A.cfg.mode;
    if (mode === 'pair' && n !== 2) { TV.sfx('bad'); TV.toast(L('«Пара» — ровно для двоих, сейчас ', '“Pair” is for exactly two players — now ') + n); return false; }
    if (n < S.MIN) { TV.sfx('bad'); TV.toast(L('Нужно хотя бы 2 игрока — сейчас ', 'You need at least 2 players — now ') + n); return false; }
    if (n > S.MAX) { TV.sfx('bad'); TV.toast(L('Не больше 8 игроков — остальные могут смотреть', 'No more than 8 players — the rest can watch')); return false; }
    if (role) { role.close(); }
    G.started = true; G.phase = 'game';
    G.opts = JSON.parse(JSON.stringify(A.cfg));
    G.opts.lang = LANG;
    G.E = S.newGame(ids, G.opts, SESSION + ':' + now());
    G.games = (G.games || 0) + 1;
    G.joinNext = {};
    cur = {};
    nextRound();
    return true;
  }
  A.party.start = startGame;

  function nextRound() {
    var Ex = E(), k;
    /* latecomers who asked to play join at the start of a round (not in the pair mode) */
    if (G.opts.mode !== 'pair' && G.joinNext) {
      for (k in G.joinNext) {
        if (G.joinNext.hasOwnProperty(k) && G.players[k] && !G.players[k].gone && Ex.seats.length < S.MAX && Ex.seats.indexOf(k) < 0) {
          Ex.seats.push(k); Ex.scores[k] = Ex.scores[k] || 0; Ex.streak[k] = 0; Ex.best[k] = Ex.best[k] || 0; Ex.hits[k] = Ex.hits[k] || 0;
          G.players[k].watch = false;
        }
      }
      G.joinNext = {};
    }
    var wasTry = Ex.try;
    S.nextRound(Ex);
    if (Ex.try === 1) { stat('rounds'); }
    setStep('intro', { retry: Ex.try > 1 && wasTry > 0 });
    A.cue('intro');
  }
  function startInput() { setStep('input', { ans: {}, edit: {} }); A.cue('go'); }
  function revealTimes(n) {
    var every = Math.max(380, Math.min(620, Math.round(3600 / Math.max(1, n))));
    var groupAt = FLIP_AT + n * every + 450;
    return { every: every, groupAt: groupAt, scoreAt: groupAt + 1100, doneAt: groupAt + 1900 };
  }
  function reveal() {
    var s = G.step, Ex = E();
    if (!s || s.k !== 'input') { return; }
    var ans = s.ans || {}, r = S.judge(Ex, ans, []);
    var t = revealTimes(Ex.seats.length);
    setStep('reveal', { ans: ans, r: r, merges: [], rev: 0, next: {}, prop: null, asked: {}, every: t.every, groupAt: t.groupAt, scoreAt: t.scoreAt, doneAt: t.doneAt });
  }
  function revealDone(s) { return s && s.k === 'reveal' && (s.done || now() - s.t0 >= s.doneAt); }
  function afterReveal() {
    var s = G.step;
    if (!s || s.k !== 'reveal') { return; }
    if (!revealDone(s)) { s.t0 = now() - s.doneAt; s.done = true; changed(); return; }     /* the first press skips the animation */
    var Ex = E(), r = s.r;
    S.apply(Ex, r);
    if (r.kind === 'match' && (!Ex.last || Ex.last.roundOver)) { stat('matches'); }
    if (r.full) { stat('full'); }
    if (Ex.over) { finish(); return; }
    nextRound();
  }
  function finish() {
    var Ex = E(), w = S.winners(Ex);
    G.phase = 'end';
    G.winners = Ex.opts.mode === 'pair' ? (Ex.result === 'won' ? Ex.seats.slice() : []) : w;
    for (var i = 0; i < G.winners.length; i++) { G.wins[G.winners[i]] = (G.wins[G.winners[i]] || 0) + 1; }
    Ex.seats.forEach(function (p) { G.tonight[p] = (G.tonight[p] || 0) + (Ex.scores[p] || 0); });
    G.hist.push({ no: G.games, mode: Ex.opts.mode, winners: G.winners.slice(), result: Ex.result, at: now() });
    if (G.hist.length > 30) { G.hist.shift(); }
    stat('games');
    A.cue(Ex.opts.mode === 'pair' && Ex.result !== 'won' ? 'lose' : 'win');
    cur = {};
    changed();
  }
  A.party.finish = finish;

  /* --------------------------------------------------------------- merges */
  function groupById(id) { var r = G.step && G.step.r; if (!r) { return null; } for (var i = 0; i < r.groups.length; i++) { if (r.groups[i].id === id) { return r.groups[i]; } } return null; }
  function pairKey(a, b) { return a < b ? a + '|' + b : b + '|' + a; }
  /* by: a player id, or TV_ID for the TV's own suggestion of look-alike words */
  function propose(by, ga, gb) {
    var s = G.step;
    if (!s || s.k !== 'reveal' || s.prop || !ga || !gb || ga.id === gb.id) { return false; }
    var key = pairKey(ga.key, gb.key);
    s.asked[key] = 1;
    var h = hostOn(), voters;
    if (h && by === h) { voters = []; }
    else if (h) { voters = [h]; }
    else { voters = phoneSeats().filter(function (p) { return p !== by && online(p); }); }
    G.propN = (G.propN || 0) + 1;
    s.prop = { n: G.propN, a: ga.key, b: gb.key, aw: ga.word, bw: gb.word, by: by, voters: voters, yes: {}, no: {} };
    if (!voters.length) { doMerge(ga.key, gb.key, ga.word, gb.word); return true; }
    A.cue('tick');
    changed();
    return true;
  }
  function doMerge(a, b, aw, bw) {
    var s = G.step;
    if (!s || s.k !== 'reveal') { return; }
    s.prop = null;
    s.merges.push([a, b]);
    s.asked[pairKey(a, b)] = 1;
    s.r = S.judge(E(), s.ans, s.merges);
    s.rev = (s.rev || 0) + 1;
    s.revAt = now() - s.t0;
    G.mpick = {};
    announce(L('Засчитано как одно', 'Counted as one'), q(aw) + ' = ' + q(bw));
    A.cue('merge');
    changed();
  }
  function reject() {
    var s = G.step;
    if (!s || !s.prop) { return; }
    var p = s.prop;
    s.prop = null;
    announce(L('Разные слова', 'Different words'), q(p.aw) + ' ≠ ' + q(p.bw));
    A.cue('miss');
    changed();
  }
  function vote(pid, yes) {
    var s = G.step, p = s && s.prop;
    if (!p || p.voters.indexOf(pid) < 0) { return; }
    if (yes) { p.yes[pid] = true; delete p.no[pid]; } else { p.no[pid] = true; delete p.yes[pid]; }
    var st = S.mergeState(p);
    if (st.pass) { doMerge(p.a, p.b, p.aw, p.bw); return; }
    if (st.fail) { reject(); return; }
    changed();
  }
  A.party.merge = function (ga, gb) { var a = groupById(ga), b = groupById(gb); if (a && b) { doMerge(a.key, b.key, a.word, b.word); } };
  A.party.decide = function (yes) { var p = G && G.step && G.step.prop; if (!p) { return; } if (yes) { doMerge(p.a, p.b, p.aw, p.bw); } else { reject(); } };

  /* ------------------------------------------------------------------ phones */
  function modeLine() { return A.modeName(G.opts.mode); }
  function roundLine() {
    var Ex = E();
    if (!Ex) { return ''; }
    var t = L('Раунд ', 'Round ') + Ex.round + L(' из ', ' of ') + Ex.total;
    if (G.opts.mode === 'hint' && Ex.try > 1) { t += L(' · попытка ', ' · try ') + Ex.try + L(' из ', ' of ') + S.TRIES; }
    return t;
  }
  function header() { return A.short() + (G && G.E && G.started ? ' · ' + roundLine() : ''); }
  function promptText() { var p = E() && E().prompt; return p ? p.t : ''; }
  function choiceView(kind, title, text, options, meta, repeat, sid) {
    var v = { type: 'choice', title: title, text: text, options: options };
    if (repeat) { v.repeat = true; }
    return { view: v, kind: kind, meta: meta || {}, sid: sid };
  }
  function msg(title, text, state, icon) { return { view: { type: 'message', title: title, text: text, state: state || 'neutral', icon: icon || '' }, kind: 'msg' }; }
  function answeredCount() { var s = G.step, n = 0; if (!s || !s.ans) { return 0; } for (var k in s.ans) { if (s.ans.hasOwnProperty(k) && seated(k)) { n++; } } return n; }
  /* the time left, to a tenth of a second and rounded down: the phone's field never outlives the TV's round */
  function leftSec() { return Math.max(1, Math.floor(A.party.left() / 100) / 10); }
  function inputView(pid) {
    var Ex = E(), s = G.step, p = Ex.prompt;
    var kicker = modeLine() + (p.pair ? L(' · закончи пару', ' · complete the pair') : '') + (p.kind === 'hint' ? L(' · попытка ', ' · try ') + Ex.try : '');
    var v = { type: 'text', title: kicker, text: p.t, max: S.MAXLEN, placeholder: L('Одно слово', 'One word'), button: L('Отправить', 'Send') };
    if (G.paused) { v.locked = true; v.lock_text = L('Пауза — смотри на экран', 'Paused — look at the TV'); }
    else if (G.endsAt) { v.timer = { seconds: leftSec() }; }     /* no countdown on the phones while paused */
    return { view: v, kind: 'input', sid: 'in' + s.n + '-' + (G.tk || 0) + '-' + ((s.edit && s.edit[pid]) || 0) + '-' + pid };
  }
  function answeredView(pid) {
    var s = G.step, n = Ex0().seats.length;
    var title = L('Ответ принят · ответили ', 'Answer received · answered ') + answeredCount() + L(' из ', ' of ') + n, t = q(S.clean(s.ans[pid]));
    var opts = G.paused ? [] : [{ id: 'edit', text: L('Изменить ответ', 'Change my answer'), color: 'gray' }];
    var sid = 'an' + s.n + '-' + (G.tk || 0) + '-' + ((s.edit && s.edit[pid]) || 0) + '-' + pid;
    if (!opts.length) { var m = msg(title, t, 'neutral', '✓'); m.sid = sid + '-p'; return m; }
    return choiceView('answered', title, t, opts, {}, false, sid);
  }
  function Ex0() { return G.E; }
  function myLine(pid, r) {
    var g = S.groupOf(r, pid);
    if (!g) { return L('Ты не ответил(а).', 'You didn\'t answer.'); }
    var others = g.members.filter(function (x) { return x !== pid; }).map(nm);
    return L('Твоё слово: «', 'Your word: “') + S.clean(r.answers[pid]) + L('»', '”') + (others.length ? '. ' + L('Вместе с: ', 'Together with: ') + others.join(', ') + '.' : '. ' + L('Больше никто.', 'Nobody else.'));
  }
  function resultTitle(pid, r) {
    var pts = r.pts[pid] || 0;
    if (G.opts.mode === 'pair') { return r.kind === 'match' ? L('Совпали!', 'You matched!') : L('Не совпали', 'No match'); }
    if (G.opts.mode === 'hint' && r.kind === 'miss') { return E().try < S.TRIES ? L('Не сошлись — ещё попытка', 'No meeting yet — try again') : L('Не сошлись', 'You didn\'t meet'); }
    if (r.full) { return L('Полный синхрон! +', 'Perfect sync! +') + pts; }
    return pts ? L('Совпало! +', 'A match! +') + pts : L('Без совпадения', 'No match');
  }
  function resultView(pid) {
    var s = G.step, r = s.r, Ex = E(), opts = [], h = hostOn();
    var text = myLine(pid, r);
    if (G.opts.mode === 'hint' && r.kind === 'miss' && r.close) { text += ' ' + L('Близость ответов: ', 'Closeness: ') + r.close.best + '% — ' + heatWord(r.close.best) + '.'; }
    if (G.opts.mode === 'pair') { text += ' ' + L('Совпадений: ', 'Matches: ') + (Ex.matches + (r.kind === 'match' ? 1 : 0)) + ' / ' + S.GOALS[G.opts.goal][0] + '.'; }
    else { text += ' ' + L('Всего: ', 'Total: ') + ((Ex.scores[pid] || 0) + (r.pts[pid] || 0)) + '.'; }
    var nextTxt = nextLabel();
    if (h === pid) { opts.push({ id: 'next', text: nextTxt, color: 'green' }); }
    else if (!h) {
      var nv = nextState(), mine = !!s.next[pid];
      opts.push({ id: 'next', text: nextTxt + ' · ' + nv.votes + '/' + nv.need, color: mine ? 'gray' : 'green' });
    }
    if (canMerge(pid)) { opts.push({ id: 'merge', text: L('Моё слово — то же, что…', 'My word means the same as…'), color: 'blue' }); }
    var good = (r.pts[pid] || 0) > 0 || (G.opts.mode === 'pair' && r.kind === 'match');
    return choiceView('result', resultTitle(pid, r), text, opts, {}, true, 'rs' + s.n + '-' + (s.rev || 0) + '-' + pid + '-' + (good ? 'g' : 'n'));
  }
  function nextLabel() {
    var Ex = E(), r = G.step.r;
    if (G.opts.mode === 'hint' && r.kind === 'miss' && Ex.try < S.TRIES) { return L('Ещё попытка', 'Try again'); }
    var last = Ex.opts.mode === 'pair' ? pairOverAfter(r) : (Ex.round >= Ex.total && !(G.opts.mode === 'hint' && r.kind === 'miss' && Ex.try < S.TRIES));
    return last ? L('Итоги', 'Results') : L('Дальше', 'Next');
  }
  function pairOverAfter(r) {
    var Ex = E(), goal = S.GOALS[Ex.opts.goal], m = Ex.matches + (r.kind === 'match' ? 1 : 0), played = Ex.played + 1;
    return m >= goal[0] || goal[0] - m > goal[1] - played;
  }
  function canMerge(pid) {
    var s = G.step, r = s.r;
    return !s.prop && r.groups.length >= 2 && !!S.groupOf(r, pid) && seated(pid);
  }
  function pickView(pid) {
    var s = G.step, r = s.r, mine = S.groupOf(r, pid);
    var opts = r.groups.filter(function (g) { return g.id !== mine.id; }).slice(0, 7).map(function (g) { return { id: 'm:' + g.id, text: g.word + (g.size > 1 ? ' ×' + g.size : ''), color: 'blue' }; });
    opts.push({ id: 'cancel', text: L('Отмена', 'Cancel'), color: 'gray' });
    return choiceView('pick', L('С каким словом объединить?', 'Which word is the same?'), L('Твоё «', 'Your “') + mine.word + L('» значит то же, что…', '” means the same as…'), opts, { g: mine.id }, false, 'pk' + s.n + '-' + (s.rev || 0) + '-' + pid);
  }
  function voteView(pid) {
    var s = G.step, p = s.prop, st = S.mergeState(p);
    var who = p.by === TV_ID ? L('Телевизор спрашивает', 'The TV asks') : nm(p.by) + L(' предлагает', ' suggests');
    return choiceView('vote', L('Считать одинаковыми?', 'Count them as the same?'), q(p.aw) + ' = ' + q(p.bw) + '? ' + who + '. ' + L('Да: ', 'Yes: ') + st.yes + L(' из ', ' of ') + st.need + L(' нужных.', ' needed.'),
      [{ id: 'yes', text: L('Да, одно и то же', 'Yes, the same'), color: 'green' }, { id: 'no', text: L('Нет, разные', 'No, different'), color: 'red' }], {}, true, 'mv' + p.n + '-' + pid);
  }
  function q(w) { return L('«' + w + '»', '“' + w + '”'); }
  function heatWord(pct) { var h = S.heat(pct); return { same: L('одно и то же', 'the same'), hot: L('горячо', 'hot'), warm: L('тепло', 'warm'), cold: L('холодно', 'cold') }[h]; }
  var REACT = [['wow', 'Ого!', 'Wow!'], ['sync', 'Синхрон!', 'In sync!'], ['lol', 'Ха-ха', 'Ha-ha'], ['hmm', 'Хм…', 'Hmm…'], ['yes', 'Я бы так же!', 'Same here!'], ['no', 'Ну нет!', 'No way!']];
  A.REACT = REACT;
  function spectatorView(pid) {
    var s = G.step || {}, e = G.players[pid], t;
    if (s.k === 'input' || s.k === 'intro') { t = L('Вопрос: ', 'Prompt: ') + promptText() + '. '; }
    else { t = roundLine() + '. '; }
    var opts = REACT.map(function (r) { return { id: 'r:' + r[0], text: L(r[1], r[2]), color: 'gray' }; });
    var canJoin = G.opts.mode !== 'pair' && E().seats.length + Object.keys(G.joinNext || {}).length < S.MAX;
    if (canJoin && !(G.joinNext && G.joinNext[pid])) { opts.push({ id: 'join', text: L('Хочу играть со следующего раунда', 'Let me play from the next round'), color: 'green' }); }
    var title = G.joinNext && G.joinNext[pid] ? L('Играешь со следующего раунда', 'You play from the next round') : (e && e.watch ? L('Ты зритель', 'You\'re a spectator') : L('Ты зритель', 'You\'re a spectator'));
    return choiceView('spect', title, t + L('Реакции летят на экран.', 'Reactions fly onto the screen.'), opts, {}, true);
  }
  function hostLobbyView(pid) {
    var opts = A.HOST_ROWS.map(function (k) { return { id: 'set:' + k, text: A.rowShort(k), color: 'gray' }; });
    opts.push({ id: 'start', text: L('Начать игру', 'Start game'), color: 'green' });
    return choiceView('host', L('Ты ведущий', 'You are the host'), L('Ты настраиваешь партию и играешь вместе со всеми. Игроков: ', 'You set up the game and play like everyone else. Players: ') + lobbyCount() + ' / 2–8', opts, {}, true, 'hl-' + (G.games || 0) + '-' + pid);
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
    var Ex = E();
    if (G.phase === 'end') { return finalView(pid); }
    if (!seated(pid)) { return spectatorView(pid); }
    var s = G.step || {};
    if (s.k === 'intro') {
      return msg(s.retry ? L('Ещё попытка', 'Try again') : roundLine(), Ex.prompt.t + '\n' + L('Смотри на экран — сейчас начнём.', 'Look at the TV — starting now.'), 'neutral', s.retry ? '↻' : String(Ex.round));
    }
    if (s.k === 'input') {
      if (s.ans[pid] !== undefined && !(s.editing && s.editing[pid])) { return answeredView(pid); }
      return inputView(pid);
    }
    if (s.k === 'reveal') {
      if (!revealDone(s)) { return msg(L('Открываем ответы', 'Revealing the answers'), myLine(pid, s.r) + ' ' + L('Смотри на экран!', 'Watch the TV!'), 'neutral', '★'); }
      if (s.prop) {
        if (s.prop.voters.indexOf(pid) >= 0) { return voteView(pid); }
        if (s.prop.by === pid) {
          var st = S.mergeState(s.prop);
          return msg(L('Ждём решения', 'Waiting for a decision'), q(s.prop.aw) + ' = ' + q(s.prop.bw) + '? ' + L('Да: ', 'Yes: ') + st.yes + L(', нет: ', ', no: ') + st.no + L(' · нужно да: ', ' · yes needed: ') + st.need, 'neutral', '?');
        }
      }
      if (G.mpick && G.mpick[pid] && canMerge(pid)) { return pickView(pid); }
      return resultView(pid);
    }
    return msg(A.short(), L('Смотри на экран', 'Look at the TV'), 'neutral', '');
  }
  function finalView(pid) {
    var Ex = E(), mode = Ex.opts.mode, w = G.winners || [];
    if (!seated(pid)) { return msg(L('Партия окончена', 'The game is over'), w.length ? L('Победа: ', 'Winner: ') + w.map(nm).join(', ') + '.' : L('Итоги — на телевизоре.', 'The results are on the TV.'), 'neutral', '★'); }
    if (mode === 'pair') {
      var won = Ex.result === 'won';
      return msg(won ? L('Вы на одной волне!', 'You think alike!') : L('Не в этот раз', 'Not this time'),
        L('Совпадений: ', 'Matches: ') + Ex.matches + L(' за ', ' in ') + Ex.played + L(' раундов · совместимость ', ' rounds · compatibility ') + S.compat(Ex) + '%.', won ? 'good' : 'neutral', won ? '♥' : '');
    }
    var st = S.standings(Ex), me = st.filter(function (x) { return x.p === pid; })[0] || { place: '?', score: 0 };
    var iw = w.indexOf(pid) >= 0;
    return msg(iw ? L('Победа!', 'You won!') : L('Партия окончена', 'The game is over'),
      L('Место: ', 'Place: ') + me.place + L(' · очков: ', ' · points: ') + me.score + '. ' + (iw ? '' : L('Победа: ', 'Winner: ') + w.map(nm).join(', ') + '. ') + L('Итоги — на телевизоре.', 'The results are on the TV.'), iw ? 'good' : 'neutral', iw ? '★' : String(me.place));
  }
  function push(id, force) {
    if (!room || !G || !G.players[id] || G.players[id].gone) { return; }
    var v = viewFor(id), c = cur[id];
    v.view.header = header();
    if (G.started && G.E && seated(id) && G.phase === 'game') {
      var sc = (G.E.scores[id] || 0) + (G.step && G.step.k === 'reveal' && revealDone(G.step) ? (G.step.r.pts[id] || 0) : 0);
      v.view.score = G.opts.mode === 'pair' ? S.compat(G.E) + '%' : sc + ' ' + S.pts(sc);
    }
    /* The countdown is not part of what the phone needs to be sent again: the hub counts view.timer.seconds from the
       first send of a view id, so a view re-sent under the same id gets the seconds from its first send to the TV's
       deadline (re-sending the seconds left now would count the time gone twice and close the phone's field early). A view whose only
       change is the passing time is not sent again at all. */
    var timer = G.paused ? null : v.view.timer;          /* no countdown on the phones while paused */
    delete v.view.timer;
    var key = JSON.stringify(v.view) + (timer ? '|t' + G.endsAt : '');   /* a new deadline (+time, a resume) is a change */
    if (!force && c && c.key === key) { return; }
    /* a view with a stable id (the text field, a vote) is updated in place: what is typed, the timer, the answer stay */
    v.view.id = v.sid ? 'p' + SESSION + '-' + v.sid : 'p' + SESSION + '-' + (++seq);
    var t0 = c && c.id === v.view.id ? c.t0 : now();        /* when this view id was first sent (≈ the hub's `sent`) */
    /* the same id again: the seconds from its first send to the TV's deadline, so the phone ends with the TV */
    if (timer) { v.view.timer = t0 < now() - 50 ? { seconds: Math.max(1, Math.floor((now() + A.party.left() - t0) / 100) / 10) } : timer; }
    cur[id] = { id: v.view.id, key: key, kind: v.kind, meta: v.meta || {}, t0: t0 };
    room.send(id, v.view);
  }
  function pushAll() { var list = present(); for (var i = 0; i < list.length; i++) { push(list[i].id); } }

  /* ----------------------------------------------- «Next» from the phones: the host at once, else the majority */
  function nextVoters() { return phoneSeats().filter(function (p) { return online(p); }); }
  function nextState() {
    var s = G.step, v = nextVoters(), votes = 0;
    for (var i = 0; i < v.length; i++) { if (s.next && s.next[v[i]]) { votes++; } }
    return { votes: votes, need: Party.nextNeed ? Party.nextNeed(v.length) : Math.max(1, Math.ceil(v.length / 2)), total: v.length };
  }
  function checkNext() {
    var s = G.step;
    if (!s || s.k !== 'reveal' || !revealDone(s) || hostOn()) { return false; }
    var st = nextState();
    if (st.total && st.votes >= st.need) { afterReveal(); return true; }
    return false;
  }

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
        G.wins = G.wins || {}; G.hist = G.hist || []; G.tonight = G.tonight || {};
        cur = {};
        if (room.hostRole) {
          role = room.hostRole({ host: TV.store.get('host', null),
            about: L('Ведущий меняет правила с телефона, начинает игру, жмёт «Дальше» и решает спорные совпадения. Он тоже играет.', 'The host changes the rules from their phone, starts the game, presses “Next” and settles disputed matches. The host plays too.'),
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
    if (G.joinNext) { delete G.joinNext[id]; }
    if (!G.started || G.phase !== 'game' || !seated(id)) { drop(id); if (!quiet) { changed(); } return; }
    G.players[id].gone = true;
    var Ex = E(), s = G.step || {};
    S.remove(Ex, id);
    announce(L('Игрок ушёл', 'A player left'), nm(id) + L(' выходит из игры.', ' leaves the game.'));
    if (s.ans) { delete s.ans[id]; }
    if (s.k === 'reveal') {
      if (s.prop) { var i = s.prop.voters.indexOf(id); if (i >= 0) { s.prop.voters.splice(i, 1); } if (s.prop.by === id) { s.prop = null; } }
      s.r = S.judge(Ex, s.ans, s.merges);
      s.rev = (s.rev || 0) + 1; s.revAt = now() - s.t0;
      if (s.prop) { var stt = S.mergeState(s.prop); if (stt.pass) { doMerge(s.prop.a, s.prop.b, s.prop.aw, s.prop.bw); return; } if (stt.fail || !s.prop.voters.length) { reject(); return; } }
    }
    if (Ex.over || Ex.seats.length < 2) { finish(); return; }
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
      case 'input':
        if (s.k !== 'input' || !seated(pid) || G.paused || ev.type !== 'submit') { return; }
        var raw = S.clean(ev.value);
        if (!raw) { return; }
        s.ans[pid] = raw;
        if (s.editing) { delete s.editing[pid]; }
        A.cue('answer');
        break;
      case 'answered':
        if (s.k !== 'input' || v !== 'edit' || G.paused) { return; }
        s.editing = s.editing || {};
        s.editing[pid] = true;
        s.edit[pid] = (s.edit[pid] || 0) + 1;
        break;
      case 'result':
        if (s.k !== 'reveal' || !revealDone(s)) { return; }
        if (v === 'next') {
          if (pid === hostOn()) { afterReveal(); return; }
          s.next[pid] = !s.next[pid];
          if (checkNext()) { return; }
          break;
        }
        if (v === 'merge' && canMerge(pid)) { G.mpick[pid] = true; break; }
        return;
      case 'pick':
        if (s.k !== 'reveal') { return; }
        delete G.mpick[pid];
        if (v.indexOf('m:') === 0) {
          var mine = S.groupOf(s.r, pid), other = groupById(v.slice(2));
          if (mine && other && propose(pid, mine, other)) { return; }
        }
        break;
      case 'vote':
        if (s.k !== 'reveal' || !s.prop) { return; }
        vote(pid, v === 'yes');
        return;
      case 'spect':
        if (v === 'join' && G.opts.mode !== 'pair') { G.joinNext = G.joinNext || {}; G.joinNext[pid] = true; TV.toast(nm(pid) + L(' играет со следующего раунда', ' plays from the next round')); break; }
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

  /* the remote player's answer (the TV keyboard) */
  A.party.remoteAnswer = function (raw) {
    var s = G && G.step;
    if (!s || s.k !== 'input' || !seated(TV_ID) || G.paused) { return false; }
    var w = S.clean(raw);
    if (!w) { return false; }
    s.ans[TV_ID] = w;
    if (s.editing) { delete s.editing[TV_ID]; }
    G.remoteDraft = '';
    A.cue('answer');
    changed();
    return true;
  };
  A.party.remoteEdit = function () { var s = G && G.step; if (s && s.k === 'input' && s.ans[TV_ID] !== undefined) { s.editing = s.editing || {}; s.editing[TV_ID] = true; changed(); } };

  /* ------------------------------------------------------------------ clock */
  function allIn() {
    var s = G.step, seats = E().seats, n = 0, need = 0;
    for (var i = 0; i < seats.length; i++) {
      var p = seats[i], has = s.ans[p] !== undefined && !(s.editing && s.editing[p]);
      if (has) { n++; }
      if (has || online(p)) { need++; }
    }
    return n > 0 && n >= need;
  }
  function tick() {
    if (!G || !G.started || G.phase !== 'game' || !G.step) { return; }
    var s = G.step, t = now();
    if (s.k === 'intro' && t - s.t0 >= INTRO_MS && !G.paused) { startInput(); return; }
    if (s.k === 'input' && !G.paused) {
      if (allIn()) { if (!s.allAt) { s.allAt = t; } if (t - s.allAt >= ALL_IN_MS) { reveal(); return; } }
      else if (s.allAt) { s.allAt = 0; }
      if (G.endsAt && t >= G.endsAt + GRACE_MS) { reveal(); return; }
    }
    if (s.k === 'reveal') {
      if (!s.done && revealDone(s)) { s.done = true; changed(); return; }
      /* the TV suggests look-alike words once each, when nothing else is being voted on */
      if (s.done && !s.prop && s.r.look && s.r.look.length && t - s.t0 >= s.doneAt + 400) {
        for (var i = 0; i < s.r.look.length; i++) {
          var a = groupById(s.r.look[i][0]), b = groupById(s.r.look[i][1]);
          if (a && b && !s.asked[pairKey(a.key, b.key)]) { propose(TV_ID, a, b); return; }
        }
      }
    }
  }
  setInterval(tick, 200);
  A.party.pause = function () { if (G && G.started && G.phase === 'game' && !G.paused) { G.left = G.endsAt ? Math.max(0, G.endsAt - now()) : 0; G.paused = true; if (G.step) { G.step.pausedAt = now(); } changed(); } };
  A.party.resume = function () {
    if (!G || !G.paused) { return; }
    if (G.endsAt) { G.endsAt = now() + G.left; }
    if (G.step && G.step.pausedAt && (G.step.k === 'intro' || G.step.k === 'reveal')) { G.step.t0 += now() - G.step.pausedAt; }
    if (G.step) { G.step.pausedAt = 0; }
    G.paused = false; G.tk = (G.tk || 0) + 1;
    changed();
  };
  A.party.extend = function (sec) { if (!G || !G.endsAt) { return; } if (G.paused) { G.left += sec * 1000; } else { G.endsAt += sec * 1000; } G.total += sec * 1000; G.tk = (G.tk || 0) + 1; changed(); };
  A.party.left = function () { return !G || !G.endsAt ? 0 : (G.paused ? G.left : Math.max(0, G.endsAt - now())); };
  A.party.next = function () { afterReveal(); };
  A.party.revealNow = function () { if (G && G.step && G.step.k === 'input') { reveal(); } else if (G && G.step && G.step.k === 'intro') { startInput(); } };
  A.party.backToLobby = function () {
    var all = entries(), i;
    for (i = 0; i < all.length; i++) { if (all[i].gone) { drop(all[i].id); } }
    G.phase = 'lobby'; G.started = false; G.E = null; G.step = null; G.endsAt = 0; G.paused = false; G.joinNext = {};
    if (role) { role.open(); }
    cur = {};
    changed();
  };

  /* ================================================================ screens */
  function joinPanel(parent, self) {
    var join = el('div', 'sy-panel sy-join', null, parent);
    el('div', 'tv-eyebrow', L('Заходите с телефонов', 'Join from your phones'), join);
    self.qr = el('div', 'sy-qr', null, join);
    self.code = el('div', 'sy-code', '····', join);
    self.url = el('div', 'sy-url', '', join);
    return join;
  }
  function paintJoin(self) {
    if (G.code && self.qr.codeShown !== G.code && G.joinUrl) { TV.clear(self.qr); self.qr.appendChild(Party.qr(G.joinUrl, 300)); self.qr.codeShown = G.code; }
    self.code.textContent = G.code || '····';
    self.url.textContent = G.joinUrl ? G.joinUrl.replace(/^https?:\/\//, '').replace(/\/\?r=.*$/, '') + L('  ·  код ', '  ·  code ') + (G.code || '') : '';
  }
  function avatar(id, parent, cls) {
    var a = el('span', 'sy-ava' + (cls ? ' ' + cls : ''), (id === TV_ID ? '▣' : (nm(id).charAt(0) || '?').toUpperCase()), parent);
    a.style.background = colorOf(id);
    return a;
  }

  /* -------------------------------------------------------------------- lobby */
  var LOBBY = {
    render: function (root) {
      var self = this;
      root.classList.add('sy-lobby-screen');
      var ui = TV.layout(root, { title: A.title(), sub: L('Сбор игроков', 'Players gather'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('выйти', 'exit')]] });
      this.chip = el('div', 'tv-chip sy-hubchip', '', ui.right);
      var wrap = el('div', 'sy-lobby', null, ui.body);
      joinPanel(wrap, this);
      var right = el('div', 'sy-lobby-right', null, wrap);
      this.head = el('div', 'sy-lobby-head', null, right);
      this.grid = el('div', 'sy-lobby-grid', null, right);
      this.comp = el('p', 'sy-comp', '', right);
      var row = el('div', 'tv-row sy-lobby-btns', null, right);
      this.bStart = TV.button(L('Начать', 'Start'), function () { self.start(); }, 'tv-btn--primary', { id: 'start', autofocus: true });
      row.appendChild(this.bStart);
      row.appendChild(TV.button(L('Правила партии', 'Game rules'), function () { TV.go('options'); }, '', { id: 'opts' }));
      row.appendChild(TV.button(L('Темы', 'Topics'), function () { TV.go('cats'); }, '', { id: 'cats' }));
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
      this.chip.className = 'tv-chip sy-hubchip' + (hubStatus === 'connected' ? ' is-ok' : ' is-down');
      this.chip.textContent = hubStatus === 'connected' ? L('Хаб на связи', 'Hub online') : (hubStatus === 'reconnecting' ? L('Переподключаемся…', 'Reconnecting…') : L('Хаб не отвечает', 'The hub isn\'t responding'));
      paintJoin(this);
      var list = present(), n = lobbyCount(), h = hostId(), pair = A.cfg.mode === 'pair', f0 = TV.focused(), fid = f0 && f0.getAttribute('data-id');
      TV.clear(this.head);
      el('div', 'tv-h2', n ? n + ' ' + S.plural(n, L('игрок', 'player'), L('игрока', 'players'), L('игроков', 'players')) : L('Пока никого', 'Nobody yet'), this.head);
      var need = pair ? (n === 2 ? L('Двое — играем в паре', 'Two of you — a pair game') : L('«Пара» — ровно для двоих', '“Pair” is for exactly two'))
        : (n < S.MIN ? L('Нужно от 2 до 8 игроков — вдвоём тоже можно', 'You need 2 to 8 players — two is fine') : (n > S.MAX ? L('Слишком много: не больше 8', 'Too many: 8 at most') : L('Вопросов в колоде: ', 'Prompts in the deck: ') + A.prompts()));
      el('div', 'sy-lobby-need', need, this.head);
      TV.clear(this.grid);
      list.forEach(function (e) {
        var c = el('div', 'sy-pchip' + (online(e.id) ? '' : ' is-offline') + (e.watch ? ' is-watch' : '') + (e.id === h ? ' is-host' : ''), null, self.grid);
        c.setAttribute('data-focus', '');
        c.setAttribute('data-id', 'p-' + e.id);
        var av = el('span', 'sy-ava', e.id === h ? '★' : (e.watch ? '◎' : (e.name.charAt(0) || '?').toUpperCase()), c);
        av.style.background = e.watch ? '#4a5170' : A.color(e.c);
        el('span', 'sy-pchip-name', e.name, c);
        if (e.watch || e.id === h) { el('span', 'sy-pchip-tag', e.watch ? L('зритель', 'watching') : L('ведущий', 'host'), c); }
        c.addEventListener('click', function () {
          TV.dialog({ title: e.name, text: L('Что сделать с игроком?', 'What should happen to this player?'),
                      buttons: [{ label: L('Ничего', 'Nothing'), primary: true },
                                { label: e.watch ? L('Пусть играет', 'Let them play') : L('Сделать зрителем', 'Make a spectator'), onPick: function () { e.watch = !e.watch; changed(); } },
                                { label: L('Исключить', 'Remove'), onPick: function () { kick(e.id); } }] });
        });
      });
      if (A.cfg.remote) {
        var rc = el('div', 'sy-pchip is-remote', null, this.grid);
        var ra = el('span', 'sy-ava', '▣', rc); ra.style.background = '#e8eefc'; ra.style.color = '#17203a';
        el('span', 'sy-pchip-name', nm(TV_ID), rc);
        el('span', 'sy-pchip-tag', L('с пульта', 'on the remote'), rc);
      }
      if (!list.length) { el('p', 'tv-lead sy-lobby-empty', L('Наведите камеру телефона на QR-код или откройте адрес и введите код комнаты.', 'Point your phone camera at the QR code, or open the address and enter the room code.'), this.grid); }
      this.comp.textContent = A.optsSummary() + (h ? ' · ' + L('ведущий: ', 'host: ') + nm(h) : '');
      this.bHost.hidden = !role;
      A.disable(this.bStart, pair ? n !== 2 : (n < S.MIN || n > S.MAX));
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

  /* ------------------------------------------------------------- the game */
  /* the on-screen keyboard of the remote player */
  var KEYS = {
    ru: ['йцукенгшщзхъ', 'фывапролджэ', 'ячсмитьбюё'],
    en: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm-']
  };
  /* card geometry inside the field: a row while flipping, clusters per group after */
  function rowLayout(n, W, H, fw, fh) {
    var gap = Math.max(14, Math.min(28, Math.round(W * 0.12))), tot = n * W + (n - 1) * gap, x0 = (fw - tot) / 2, out = [];
    for (var i = 0; i < n; i++) { out.push({ x: x0 + i * (W + gap), y: Math.max(0, (fh - H) / 2), r: 0, s: 1 }); }
    return out;
  }
  function groupLayout(r, seats, W, H, fw, fh) {
    var clusters = r.groups.map(function (g) { return { g: g, members: g.members }; });
    r.none.forEach(function (p) { if (seats.indexOf(p) >= 0) { clusters.push({ g: null, members: [p] }); } });
    var step = Math.round(W * 0.42), gap = 52, widths = clusters.map(function (c) { return W + (c.members.length - 1) * step; });
    var tot = widths.reduce(function (a, b) { return a + b; }, 0) + (clusters.length - 1) * gap;
    var sc = Math.min(1, fw / tot), x = (fw - tot * sc) / 2, labelH = 86, pos = {}, labels = [];
    var y0 = labelH + Math.max(0, (fh - labelH - H * sc) / 2);
    clusters.forEach(function (c, ci) {
      var matched = c.g && c.g.size >= 2, k = c.members.length;
      c.members.forEach(function (p, j) {
        var rot = k > 1 ? (j - (k - 1) / 2) * 4 : 0;
        pos[p] = { x: x + j * step * sc, y: y0 + (matched ? -14 : 12) * sc + Math.abs(j - (k - 1) / 2) * 6 * sc, r: rot, s: sc, z: 10 + j };
      });
      labels.push({ g: c.g, x: x, w: widths[ci] * sc, matched: matched, none: !c.g });
      x += (widths[ci] + gap) * sc;
    });
    return { pos: pos, labels: labels, scale: sc, y0: y0 };
  }
  function place(node, p) { node.style.transform = 'translate3d(' + Math.round(p.x) + 'px,' + Math.round(p.y) + 'px,0) rotate(' + (p.r || 0).toFixed(1) + 'deg) scale(' + (p.s || 1).toFixed(3) + ')'; node.style.zIndex = String(p.z || 1); }
  /* the biggest font that fits the longest word on one line (bold letters are ~0.62 em wide) and the whole answer in
     three lines */
  function wordSize(w, W) {
    var longest = String(w).split(/[\s-]+/).reduce(function (m, x) { return Math.max(m, x.length); }, 1), len = String(w).length, inner = W - 28;
    return Math.max(28, Math.min(Math.round(W * 0.26), Math.floor(inner / (Math.max(4, longest) * 0.62)), Math.floor(Math.sqrt(inner * inner * 0.9 / Math.max(1, len * 0.62 * 1.1)))));
  }

  var GAME = {
    render: function (root) {
      root.classList.add('sy-game-screen');
      var ui = TV.layout(root, { title: A.title(), sub: '', hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('пауза и меню', 'pause and menu')]] });
      this.ui = ui;
      this.chip = el('div', 'tv-chip sy-codechip', '', ui.right);
      var g = el('div', 'sy-game', null, ui.body);
      this.gameEl = g;
      var top = el('div', 'sy-top', null, g);
      this.qbox = el('div', 'sy-qbox', null, top);
      this.kicker = el('div', 'sy-kicker', '', this.qbox);
      this.qcard = el('div', 'sy-qcard', null, this.qbox);
      this.qtext = el('div', 'sy-qtext', '', this.qcard);
      this.qsub = el('div', 'sy-qsub', '', this.qbox);
      this.aside = el('div', 'sy-aside', null, top);
      this.field = el('div', 'sy-field', null, g);
      this.banner = el('div', 'sy-banner', null, g);
      var bottom = el('div', 'sy-bottom', null, g);
      this.scores = el('div', 'sy-scores', null, bottom);
      this.ctrl = el('div', 'tv-row sy-ctrl', null, bottom);
      this.annEl = el('div', 'sy-ann', null, root);
      this.reactEl = el('div', 'sy-reacts', null, root);
      this.pauseEl = el('div', 'sy-paused', null, root);
      el('div', 'sy-paused-title', L('Пауза', 'Pause'), this.pauseEl);
      this.fieldKey = null;
      this.paint();
    },
    onShow: function () {
      var self = this;
      if (this.resumeOnShow) { this.resumeOnShow = false; A.party.resume(); }
      this.ctrlKey = null; this.fieldKey = null; this.paint(); TV.every(100, function () { self.tickPaint(); });
    },
    controls: function (list) {
      var key = list.map(function (b) { return b[0] + '|' + b[1]; }).join('|');
      if (key === this.ctrlKey) { return; }
      this.ctrlKey = key;
      var f = TV.focused(), fid = f && f.getAttribute('data-id'), inKb = f && f.closest && f.closest('.sy-kb');
      TV.clear(this.ctrl);
      for (var i = 0; i < list.length; i++) { this.ctrl.appendChild(TV.button(list[i][1], list[i][2], (i === 0 ? 'tv-btn--primary' : '') + ' tv-btn--small', { id: list[i][0] })); }
      if (TV.dialogOpen() || (inKb && document.body.contains(f))) { if (list.length) { this.firstId = list[0][0]; } return; }
      /* a new first button («Next» after a reveal) takes the focus; otherwise the focus stays where it was */
      if (list.length && list[0][0] !== this.firstId && this.ctrl.firstChild) { this.firstId = list[0][0]; TV.focus(this.ctrl.firstChild, true); return; }
      if (!(fid && TV.focus('[data-id="' + fid + '"]', true)) && this.ctrl.firstChild) { TV.focus(this.ctrl.firstChild, true); }
    },
    paint: function () {
      if (!G || !G.started || !G.E) { return; }
      if (G.phase === 'end') { var c0 = TV.current(); if (c0 && c0.name === 'game') { TV.replace('final'); } return; }
      if (G.phase !== 'game') { return; }
      var self = this, s = G.step || {}, Ex = E();
      A.look({ calm: s.k === 'input' });
      var compact = s.k === 'reveal' || (s.k === 'input' && seated(TV_ID));
      this.qbox.classList.toggle('is-compact', compact);
      this.gameEl.classList.toggle('is-compact', compact);
      this.chip.textContent = L('Код ', 'Code ') + (G.code || '') + (hostId() ? L(' · ведущий ', ' · host ') + nm(hostId()) : '');
      this.chip.classList.toggle('is-down', hubStatus !== 'connected');
      this.pauseEl.classList.toggle('is-on', !!G.paused);
      var sub = this.ui.header.querySelector('.tv-title-sub');
      if (sub) { sub.textContent = modeLine() + ' · ' + roundLine(); }
      this.paintTop(s, Ex);
      this.paintField(s, Ex);
      this.paintScores(s, Ex);
      var l = [];
      if (s.k === 'intro') { l.push(['go', L('Начать сейчас', 'Start now'), function () { A.party.revealNow(); }]); }
      if (s.k === 'input') {
        l.push(['reveal', L('Открыть ответы', 'Reveal now'), function () { A.party.revealNow(); }]);
        if (G.endsAt) { l.push(['more', L('+15 с', '+15 s'), function () { A.party.extend(15); }]); }
      }
      if (s.k === 'reveal') {
        if (revealDone(s)) {
          if (s.prop) {
            l.push(['same', L('Одинаковые', 'The same'), function () { A.party.decide(true); }]);
            l.push(['diff', L('Разные', 'Different'), function () { A.party.decide(false); }]);
          }
          l.push(['next', nextLabel(), function () { A.party.next(); }]);
          if (s.r.groups.length >= 2) { l.push(['merge', L('Объединить…', 'Merge…'), function () { self.mergeDialog(); }]); }
        } else { l.push(['next', L('Пропустить', 'Skip'), function () { A.party.next(); }]); }
      }
      l.push(['menu', L('Меню', 'Menu'), function () { self.menu(); }]);
      this.controls(l);
      this.paintAnn();
      this.tickPaint();
    },
    paintTop: function (s, Ex) {
      var p = Ex.prompt || { t: '' }, o = G.opts;
      var cat = p.kind === 'chain' ? L('Цепочка', 'Chain') : (p.kind === 'hint' ? L('Попытка ', 'Try ') + Ex.try + L(' из ', ' of ') + S.TRIES : A.catName(p.cat));
      this.kicker.textContent = roundLine() + (cat ? ' · ' + cat : '');
      var key = s.n + '|' + p.t;
      if (this.qKey !== key) {
        this.qKey = key;
        this.qtext.textContent = p.t;
        this.qtext.style.fontSize = (p.t.length > 40 ? 52 : (p.t.length > 26 ? 62 : (p.t.length > 18 ? 72 : 84))) + 'px';
        this.qcard.classList.toggle('is-pair', !!p.pair);
        if (s.k === 'intro') { this.qcard.classList.remove('is-in'); void this.qcard.offsetWidth; this.qcard.classList.add('is-in'); }
      }
      var subt = '';
      if (s.k === 'intro') { subt = s.retry ? L('Не сошлись — ищите слово между вашими ответами', 'No meeting yet — look for a word between your answers') : L('Приготовьтесь — пишите на телефонах', 'Get ready — write on your phones'); }
      else if (s.k === 'input') { subt = p.pair ? L('Закончите пару одним словом', 'Complete the pair with one word') : L('Одно слово — такое, как напишут все', 'One word — the one everyone will write'); }
      else if (s.k === 'reveal') { subt = ''; }
      this.qsub.textContent = subt;
      /* the right side: the timer, the pair's progress, the chain */
      var a = this.aside;
      var akey = [s.k, s.n, o.mode, Ex.matches, Ex.played, Ex.chain.join('>'), G.endsAt ? 1 : 0, s.k === 'reveal' ? (s.rev || 0) : ''].join('|');
      if (this.asideKey === akey) { return; }
      this.asideKey = akey;
      TV.clear(a);
      this.tNum = null;
      if (s.k === 'input' && G.endsAt) {
        var tb = el('div', 'sy-timer', null, a);
        this.tNum = el('div', 'sy-timer-num', '', tb);
        var tr = el('div', 'tv-progress tv-progress--thick sy-timer-bar', null, tb);
        this.tBar = el('div', 'tv-progress-bar', null, tr);
      }
      if (o.mode === 'pair') {
        var goal = S.GOALS[o.goal], pb = el('div', 'sy-pairbox', null, a), dots = el('div', 'sy-dots-row', null, pb);
        for (var i = 0; i < goal[0]; i++) { el('span', 'sy-goal-dot' + (i < Ex.matches ? ' is-on' : ''), '', dots); }
        el('div', 'sy-pair-line', L('Совместимость ', 'Compatibility ') + S.compat(Ex) + '%', pb);
        el('div', 'sy-pair-sub', L('раундов осталось: ', 'rounds left: ') + S.left(Ex), pb);
      }
      if (o.mode === 'chain' && Ex.chain.length) {
        var ch = el('div', 'sy-chain', null, a);
        el('div', 'sy-chain-k', L('Цепочка · ', 'Chain · ') + Ex.chain.length, ch);
        var words = el('div', 'sy-chain-words', null, ch);
        Ex.chain.slice(-3).forEach(function (w, i2) { if (i2) { el('span', 'sy-chain-arrow', '→', words); } el('span', 'sy-chain-w', w, words); });
      }
    },
    fieldSize: function () { var w = this.field.clientWidth || 1728, h = this.field.clientHeight || 470; return { w: w, h: h }; },
    paintField: function (s, Ex) {
      var f = this.field, key;
      if (s.k === 'reveal') { key = 'rv' + s.n; }
      else { key = s.k + s.n; }
      if (this.fieldKey !== key) {
        if (s.k === 'reveal' && !f.clientWidth) { var me = this; TV.after(60, function () { if (TV.current().name === 'game') { me.paint(); } }); return; }
        this.fieldKey = key;
        TV.clear(f);
        f.className = 'sy-field is-' + s.k;
        this.cards = null; this.tokens = null; this.kb = null; this.revKey = null; this.stage = null;
        if (s.k === 'reveal') { this.buildReveal(s, Ex); }
        else if (s.k === 'input' || s.k === 'intro') { this.tokensEl = el('div', 'sy-tokens', null, f); this.kbBox = el('div', 'sy-kbbox', null, f); }
      }
      if (s.k === 'input' || s.k === 'intro') { this.paintTokens(s, Ex); this.paintKeyboard(s, Ex); }
      if (s.k === 'reveal') { this.layoutReveal(s, Ex); }
    },
    paintTokens: function (s, Ex) {
      var box = this.tokensEl, self = this;
      var key = Ex.seats.map(function (p) { return p + (s.ans && s.ans[p] !== undefined && !(s.editing && s.editing[p]) ? '1' : '0') + (online(p) ? '' : 'o'); }).join(',');
      if (this.tokKey === key + s.n) { return; }
      this.tokKey = key + s.n;
      TV.clear(box);
      box.classList.toggle('is-many', Ex.seats.length > 6);
      Ex.seats.forEach(function (p) {
        var done = s.ans && s.ans[p] !== undefined && !(s.editing && s.editing[p]);
        var t = el('div', 'sy-token' + (done ? ' is-done' : '') + (online(p) ? '' : ' is-offline'), null, box);
        t.style.setProperty('--pc', colorOf(p));
        var back = el('div', 'sy-token-card', null, t);
        el('div', 'sy-token-mark', done ? '✓' : '', back);
        el('div', 'sy-token-dots', done ? '' : '•••', back);
        el('div', 'sy-token-name', nm(p), t);
        el('div', 'sy-token-state', s.k === 'intro' ? L('готовится', 'getting ready') : (done ? L('готово', 'done') : (online(p) ? L('пишет…', 'writing…') : L('нет связи', 'offline'))), t);
      });
      if (this.lastDone !== undefined && s.k === 'input') {
        var n = (key.match(/1/g) || []).length;
        if (n > this.lastDone) { box.classList.remove('is-bump'); void box.offsetWidth; box.classList.add('is-bump'); }
      }
      this.lastDone = (key.match(/1/g) || []).length;
      void self;
    },
    paintKeyboard: function (s, Ex) {
      var box = this.kbBox, self = this;
      var need = s.k === 'input' && seated(TV_ID) && (s.ans[TV_ID] === undefined || (s.editing && s.editing[TV_ID])) && !G.paused;
      var answered = s.k === 'input' && seated(TV_ID) && s.ans[TV_ID] !== undefined && !(s.editing && s.editing[TV_ID]);
      var key = need ? 'kb' : (answered ? 'done' : '');
      if (this.kbKey !== key + s.n) {
        this.kbKey = key + s.n;
        TV.clear(box);
        box.className = 'sy-kbbox' + (key ? ' is-on' : '');
        this.field.classList.toggle('has-kb', key === 'kb');
        this.kbField = null;
        if (need) {
          var kb = el('div', 'sy-kb', null, box);
          var head = el('div', 'sy-kb-head', null, kb);
          el('span', 'sy-kb-who', L('Пульт пишет: ', 'Remote writes: '), head);
          this.kbField = el('span', 'sy-kb-field', '', head);
          var rows = KEYS[LANG === 'en' ? 'en' : 'ru'];
          rows.forEach(function (r, ri) {
            var row = el('div', 'sy-kb-row', null, kb);
            r.split('').forEach(function (ch, ci) {
              var k = el('div', 'tv-key sy-kb-key', ch.toUpperCase(), row);
              k.setAttribute('data-focus', ''); k.setAttribute('data-id', 'kb-' + ch); k.setAttribute('data-silent', '');
              if (!ri && !ci) { k.setAttribute('data-autofocus', ''); }
              k.addEventListener('click', function () { self.type(ch); });
            });
          });
          var last = el('div', 'sy-kb-row', null, kb);
          [['sp', L('Пробел', 'Space'), ' '], ['bs', '⌫', '⌫'], ['ok', L('Готово', 'Done'), 'OK']].forEach(function (b) {
            var k = el('div', 'tv-key tv-key--wide sy-kb-key sy-kb-' + b[0], b[1], last);
            k.setAttribute('data-focus', ''); k.setAttribute('data-id', 'kb-' + b[0]); k.setAttribute('data-silent', '');
            k.addEventListener('click', function () { self.type(b[2]); });
          });
          if (!TV.dialogOpen()) { TV.focus('[data-id="kb-' + rows[0].charAt(0) + '"]', true); }
        } else if (answered) {
          var d = el('div', 'sy-kb-done', null, box);
          el('span', '', L('Пульт ответил ✓', 'The remote has answered ✓'), d);
          var ch2 = TV.button(L('Изменить', 'Change'), function () { A.party.remoteEdit(); }, 'tv-btn--small', { id: 'kb-edit' });
          d.appendChild(ch2);
        }
      }
      if (this.kbField) { this.kbField.textContent = (G.remoteDraft || '').replace(/[^ ]/g, '•') || ' '; }
    },
    type: function (ch) {
      if (!G || !G.step || G.step.k !== 'input') { return; }
      if (ch === 'OK') { if (!A.party.remoteAnswer(G.remoteDraft || '')) { TV.sfx('bad'); } return; }
      if (ch === '⌫') { G.remoteDraft = (G.remoteDraft || '').slice(0, -1); }
      else if ((G.remoteDraft || '').length < S.MAXLEN) { G.remoteDraft = (G.remoteDraft || '') + ch; }
      A.cue('key');
      if (this.kbField) { this.kbField.textContent = G.remoteDraft.replace(/[^ ]/g, '•') || ' '; }
    },
    buildReveal: function (s, Ex) {
      var f = this.field, self = this, seats = Ex.seats.slice(), sz = this.fieldSize();
      var n = seats.length, W = Math.floor(Math.min(240, (sz.w - (n - 1) * 20) / n, (sz.h - BANNER_H - 86 - 30) / 1.3)), H = Math.round(W * 1.3);
      this.W = W; this.H = H;
      this.labelsEl = el('div', 'sy-labels', null, f);
      this.cards = {};
      this.row = rowLayout(n, W, H, sz.w, sz.h - BANNER_H);
      seats.forEach(function (p, i) {
        var raw = s.ans[p], has = raw !== undefined && S.key(raw) !== '';
        var c = el('div', 'sy-card' + (has ? '' : ' is-none'), null, f);
        c.style.width = W + 'px'; c.style.height = H + 'px';
        c.style.setProperty('--pc', colorOf(p));
        var inner = el('div', 'sy-card-in', null, c);
        var back = el('div', 'sy-face sy-face--back', null, inner);
        el('div', 'sy-back-ava', p === TV_ID ? '▣' : (nm(p).charAt(0) || '?').toUpperCase(), back);
        el('div', 'sy-back-name', nm(p), back);
        var front = el('div', 'sy-face sy-face--front', null, inner);
        var w = el('div', 'sy-word', has ? S.clean(raw) : '—', front);
        w.style.fontSize = (has ? wordSize(S.clean(raw), W) : 64) + 'px';
        if (!has) { el('div', 'sy-noans', L('нет ответа', 'no answer'), front); }
        el('div', 'sy-card-name', nm(p), front);
        c.pop = el('div', 'sy-pop', '', c);
        c.glow = el('div', 'sy-glow', '', c);
        place(c, self.row[i]);
        self.cards[p] = c;
      });
      /* a TV restart mid-reveal: no transitions and no flip sounds for the first frame */
      this.quietFlip = true;
      f.classList.add('is-instant');
      TV.after(60, function () { f.classList.remove('is-instant'); });
    },
    layoutReveal: function (s, Ex) {
      if (!this.cards) { return; }
      var el0 = now() - s.t0, self = this, seats = Ex.seats.slice(), sz = this.fieldSize();
      /* flips */
      seats.forEach(function (p, i) {
        var c = self.cards[p];
        if (!c) { return; }
        var on = el0 >= FLIP_AT + i * s.every;
        if (on && !c.classList.contains('is-flip')) { c.classList.add('is-flip'); if (!self.quietFlip) { A.cue('flip'); } }
      });
      this.quietFlip = false;
      var grouped = el0 >= s.groupAt, scored = el0 >= s.scoreAt, rkey = (grouped ? 'g' : 'r') + (scored ? 's' : '') + (s.rev || 0);
      if (this.revKey === rkey) { if (scored) { this.paintBanner(s, Ex); } return; }
      var wasGrouped = this.revKey && this.revKey.charAt(0) === 'g', firstPaint = this.revKey === null;
      var revChanged = this.revKey && this.lastRev !== (s.rev || 0);
      this.revKey = rkey; this.lastRev = s.rev || 0;
      var r = s.r;
      if (grouped) {
        var lay = groupLayout(r, seats, this.W, this.H, sz.w, sz.h - BANNER_H);
        seats.forEach(function (p) { var c = self.cards[p]; if (c && lay.pos[p]) { place(c, lay.pos[p]); } });
        this.field.classList.add('is-grouped');
        TV.clear(this.labelsEl);
        lay.labels.forEach(function (lb) {
          var d = el('div', 'sy-label' + (lb.matched ? ' is-match' : '') + (lb.none ? ' is-none' : '') + (lb.g && r.top === lb.g.id ? ' is-top' : ''), null, self.labelsEl);
          d.style.left = Math.round(lb.x) + 'px'; d.style.width = Math.round(Math.max(lb.w, 120)) + 'px';
          d.style.top = Math.round(lay.y0 - 84) + 'px';
          if (lb.g && lb.matched) {
            el('span', 'sy-label-n', '×' + lb.g.size, d);
            if (lb.g.words.length > 1) { el('span', 'sy-label-v', lb.g.words.slice(0, 3).join(' ≈ '), d); }
          }
        });
        seats.forEach(function (p) {
          var c = self.cards[p], g = S.groupOf(r, p);
          if (!c) { return; }
          /* in a group only the front card shows the word; the ones under it show their player's name */
          c.classList.toggle('is-under', !!(g && g.size >= 2 && g.members.indexOf(p) < g.members.length - 1));
          c.classList.toggle('is-match', !!(g && g.size >= 2));
          c.classList.toggle('is-single', !(g && g.size >= 2));
          c.classList.toggle('is-top', !!(g && r.top === g.id));
        });
        if (!wasGrouped && !firstPaint) { A.cue('whoosh'); }
      }
      if (scored) {
        seats.forEach(function (p) {
          var c = self.cards[p], pts = r.pts[p] || 0;
          if (!c) { return; }
          c.pop.textContent = pts ? '+' + pts : '';
          c.classList.toggle('has-pop', !!pts);
          if (revChanged && pts) { c.pop.classList.remove('is-again'); void c.pop.offsetWidth; c.pop.classList.add('is-again'); }
        });
        this.paintBanner(s, Ex);
        if (!this.scoredOnce || revChanged) {
          if (!firstPaint || revChanged) {
            if (r.full) { A.cue('full'); } else if (r.kind === 'match') { A.cue('match', r.groups[0].size); } else { A.cue('miss'); }
          }
          this.scoredOnce = true;
        }
        this.paintScores(s, Ex, true);
      } else { this.banner.className = 'sy-banner'; TV.clear(this.banner); }
    },
    paintBanner: function (s, Ex) {
      var b = this.banner, r = s.r, o = G.opts;
      var nv0 = !hostOn() && revealDone(s) ? nextState() : null;
      var bkey = [s.n, s.rev || 0, JSON.stringify(s.prop || null), nv0 ? nv0.votes + '/' + nv0.need : '', hostOn() || ''].join('|');
      if (this.bannerKey === bkey && b.firstChild) { return; }
      this.bannerKey = bkey;
      TV.clear(b);
      var cls = 'sy-banner is-on', big = '', small = '';
      if (o.mode === 'pair') {
        if (r.kind === 'match') { cls += ' sy-bn-good'; big = L('Совпали!', 'A match!'); small = L('«', '“') + r.groups[0].word + L('» · совпадений ', '” · matches ') + (Ex.matches + 1) + ' / ' + S.GOALS[o.goal][0]; }
        else { cls += ' sy-bn-miss'; big = L('Мимо', 'Missed'); small = L('совместимость пока ', 'compatibility so far ') + (Ex.played + 1 ? Math.round(100 * Ex.matches / (Ex.played + 1)) : 0) + '%'; }
      } else if (o.mode === 'hint' && r.kind === 'miss') {
        cls += ' sy-bn-miss';
        var pct = r.close ? r.close.best : 0;
        big = E().try < S.TRIES ? L('Не сошлись', 'Not yet') : L('Не сошлись за ', 'No meeting in ') + S.TRIES + L(' попытки', ' tries');
        small = L('Близость ответов ', 'Closeness ') + pct + '% — ' + heatWord(pct);
        var meter = el('div', 'sy-meter', null, b);
        var fill = el('div', 'sy-meter-fill is-' + S.heat(pct), null, meter);
        fill.style.transform = 'scaleX(' + Math.max(0.04, pct / 100).toFixed(2) + ')';
      } else if (r.full) { cls += ' sy-bn-full'; big = L('Полный синхрон!', 'Perfect sync!'); small = L('Все написали «', 'Everyone wrote “') + r.groups[0].word + L('»', '”'); }
      else if (r.kind === 'match') {
        cls += ' sy-bn-good';
        var top = r.top ? r.groups[0] : null;
        big = top ? L('Синхрон: «', 'In sync: “') + top.word + L('» ×', '” ×') + top.size : L('Ничья за первое место', 'A tie for the top');
        var others = r.groups.filter(function (g) { return g.size >= 2 && (!top || g.id !== top.id); }).map(function (g) { return g.word + ' ×' + g.size; });
        small = others.length ? L('Ещё совпали: ', 'Also matched: ') + others.join(', ') : (o.mode === 'chain' ? L('Цепочка продолжается', 'The chain goes on') : '');
        if (o.mode === 'hint') { small = L('Сошлись с попытки ', 'Met on try ') + E().try; }
      } else { cls += ' sy-bn-miss'; big = L('Никто не совпал', 'Nobody matched'); small = o.mode === 'chain' && Ex.chain.length ? L('Цепочка рвётся', 'The chain breaks') : ''; }
      var streaks = Ex.seats.filter(function (p) { return r.bonus[p]; });
      if (streaks.length) { small += (small ? ' · ' : '') + L('серия: ', 'streak: ') + streaks.map(nm).join(', ') + ' +1'; }
      b.className = cls;
      el('div', 'sy-banner-big', big, b);
      if (small) { el('div', 'sy-banner-small', small, b); }
      var p = s.prop;
      if (p) {
        var st = S.mergeState(p), qb = el('div', 'sy-prop', null, b);
        el('span', 'sy-prop-q', L('Одно и то же? ', 'The same? ') + q(p.aw) + ' = ' + q(p.bw), qb);
        el('span', 'sy-prop-v', (p.voters.length === 1 && hostOn() === p.voters[0] ? L('решает ведущий ', 'the host decides ') + nm(p.voters[0]) : L('да ', 'yes ') + st.yes + ' / ' + st.need + L(' · нет ', ' · no ') + st.no), qb);
      }
      var nv = !hostOn() && revealDone(s) ? nextState() : null;
      if (nv && nv.votes) { el('div', 'sy-next-badge', L('«Дальше» с телефонов: ', '“Next” from phones: ') + nv.votes + L(' из ', ' of ') + nv.need, b); }
    },
    paintScores: function (s, Ex, withRound) {
      var box = this.scores, r = s.k === 'reveal' ? s.r : null, show = withRound || (s.k === 'reveal' && now() - s.t0 >= s.scoreAt);
      var list = Ex.seats.map(function (p) { return { p: p, v: (Ex.scores[p] || 0) + (show && r ? (r.pts[p] || 0) : 0), st: Ex.streak[p] || 0 }; });
      var key = JSON.stringify(list) + (G.opts.mode) + (hostId() || '');
      if (this.scoreKey === key) { return; }
      this.scoreKey = key;
      TV.clear(box);
      box.classList.toggle('is-many', list.length > 6);
      if (G.opts.mode === 'pair') {
        var pc = el('div', 'sy-score sy-score--pair', null, box);
        Ex.seats.forEach(function (p) { avatar(p, pc); });
        el('span', 'sy-score-name', Ex.seats.map(nm).join(' + '), pc);
        el('b', 'sy-score-v', (Ex.matches + (show && r && r.kind === 'match' ? 1 : 0)) + ' / ' + S.GOALS[G.opts.goal][0], pc);
        return;
      }
      var best = Math.max.apply(null, list.map(function (x) { return x.v; }).concat([0]));
      list.forEach(function (x) {
        var c = el('div', 'sy-score' + (x.v && x.v === best ? ' is-lead' : '') + (online(x.p) ? '' : ' is-offline'), null, box);
        avatar(x.p, c);
        el('span', 'sy-score-name', (x.p === hostId() ? '★ ' : '') + nm(x.p), c);
        el('b', 'sy-score-v', String(x.v), c);
        if (x.st >= 2) { el('span', 'sy-streak', (list.length > 3 ? '×' : L('серия ', 'streak ')) + x.st, c); }
      });
    },
    paintAnn: function () {
      var a = G.ann, show = a && a.until > now();
      this.annEl.classList.toggle('is-on', !!show);
      if (show && this.annEl.n !== a.n) {
        this.annEl.n = a.n;
        TV.clear(this.annEl);
        el('div', 'sy-ann-title', a.title, this.annEl);
        if (a.text) { el('div', 'sy-ann-text', a.text, this.annEl); }
      }
    },
    paintReacts: function () {
      if (!this.reactEl || !this.reactEl.parentNode) { return; }
      var t = now(), live = reacts.filter(function (r) { return t - r.at < 3500; }), self = this;
      if (live.length === (this.reactN || 0) && live.length === 0) { return; }
      this.reactN = live.length;
      TV.clear(this.reactEl);
      live.forEach(function (r) {
        var b = el('div', 'sy-react', [el('b', '', r.text), ' ' + r.who], self.reactEl);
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
      var s = G.step;
      if (s.k === 'reveal') {
        this.layoutReveal(s, E());
        if (revealDone(s) && this.ctrlKey && this.ctrlKey.indexOf('|' + L('Пропустить', 'Skip')) >= 0) { this.paint(); }
      }
      if (this.tNum && this.tNum.parentNode) {
        var lft = A.party.left(), total = G.total || 30000, sec = Math.ceil(lft / 1000);
        if (this.tNum.textContent !== String(sec)) {
          if (this.tNum.textContent && sec <= 5 && sec > 0 && !G.paused) { A.cue(sec <= 3 ? 'last' : 'tick'); }
          this.tNum.textContent = String(sec);
        }
        this.tNum.classList.toggle('is-urgent', lft < 6000);
        this.tBar.style.setProperty('--p', Math.max(0, Math.min(1, lft / total)));
        this.tBar.classList.toggle('is-urgent', lft < 6000);
      }
    },
    mergeDialog: function () {
      var s = G.step, self = this;
      if (!s || s.k !== 'reveal') { return; }
      var gs = s.r.groups.slice(0, 8);
      TV.dialog({ title: L('Объединить ответы', 'Merge answers'), text: L('Какое слово засчитать вместе с другим?', 'Which word should count together with another?'),
        buttons: gs.map(function (g) { return { label: g.word + (g.size > 1 ? ' ×' + g.size : ''), onPick: function () { TV.after(30, function () { self.mergeDialog2(g.id); }); } }; }).concat([{ label: L('Отмена', 'Cancel') }]) });
    },
    mergeDialog2: function (gid) {
      var s = G.step, first = groupById(gid);
      if (!s || s.k !== 'reveal' || !first) { return; }
      var gs = s.r.groups.filter(function (g) { return g.id !== gid; }).slice(0, 8);
      TV.dialog({ title: L('«', '“') + first.word + L('» — то же, что…', '” is the same as…'), text: L('Эти ответы засчитаются как один.', 'These answers will count as one.'),
        buttons: gs.map(function (g) { return { label: g.word + (g.size > 1 ? ' ×' + g.size : ''), onPick: function () { A.party.merge(gid, g.id); } }; }).concat([{ label: L('Отмена', 'Cancel') }]) });
    },
    menu: function () {
      var self = this, wasPaused = G.paused;
      A.party.pause();
      var btns = [{ label: L('Продолжить', 'Continue'), primary: true, onPick: function () { if (!wasPaused) { A.party.resume(); } } }];
      if (G.endsAt) { btns.push({ label: L('+30 секунд', '+30 seconds'), onPick: function () { A.party.extend(30); if (!wasPaused) { A.party.resume(); } } }); }
      btns.push({ label: L('Правила', 'Rules'), onPick: function () { self.resumeOnShow = !wasPaused; TV.go('howto'); } });
      btns.push({ label: L('Исключить игрока', 'Remove a player'), onPick: function () { self.resumeOnShow = !wasPaused; TV.go('kick'); } });
      btns.push({ label: L('Закончить партию', 'End this game'), onPick: function () {
        TV.dialog({ title: L('Закончить партию?', 'End this game?'), text: L('Партия закончится сейчас, будут показаны итоги.', 'The game ends now and the results are shown.'),
                    buttons: [{ label: L('Нет', 'No'), primary: true, onPick: function () { if (!wasPaused) { A.party.resume(); } } }, { label: L('Да', 'Yes'), onPick: function () { G.paused = false; if (G.E) { G.E.over = true; G.E.result = G.E.result || 'stopped'; } finish(); } }] });
      } });
      btns.push({ label: L('Выйти в меню', 'To the menu'), onPick: function () { TV.home(); } });
      TV.dialog({ title: L('Пауза', 'Pause'), text: L('Партию можно продолжить и после выхода в меню.', 'You can continue the game after going to the menu.'), buttons: btns,
                  onClose: function () { if (!wasPaused) { A.party.resume(); } } });
    },
    onKey: function (key, ev) {
      if (key === TV.KEY.BACK) { this.menu(); return true; }
      if (key === TV.KEY.PLAYPAUSE || key === TV.KEY.PAUSE || key === TV.KEY.PLAY) { if (G.paused) { A.party.resume(); } else { A.party.pause(); } return true; }
      /* a keyboard (desktop, or a TV keyboard) types for the remote player */
      if (this.kbField && ev && ev.key && ev.key.length === 1 && /[a-zа-яё\- ]/i.test(ev.key)) { this.type(ev.key.toLowerCase()); return true; }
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
      el('p', 'tv-lead', L('Исключённый игрок выходит из партии, его очки пропадают. Телефон вернётся на экран входа.', 'A removed player leaves the game and their points are gone. Their phone goes back to the join screen.'), ui.body);
      var grid = el('div', 'sy-kick tv-mt-2', null, ui.body);
      var list = G && G.E ? phoneSeats() : [];
      list.forEach(function (id, i) {
        var c = el('div', 'sy-pchip', null, grid);
        c.setAttribute('data-focus', '');
        c.setAttribute('data-id', 'k-' + i);
        if (!i) { c.setAttribute('data-autofocus', ''); }
        avatar(id, c);
        el('span', 'sy-pchip-name', nm(id), c);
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
      var self = this, Ex = E(), w = G.winners || [], mode = Ex.opts.mode;
      root.classList.add('sy-final-screen');
      var ui = TV.layout(root, { title: A.title(), sub: L('Итоги', 'Results'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var wrap = el('div', 'sy-final', null, ui.body);
      var lft = el('div', 'sy-final-left', null, wrap);
      var ban = el('div', 'sy-winner tv-anim-pop', null, lft);
      A.venn(ban, 'sy-winner-venn' + (mode === 'pair' && Ex.result !== 'won' ? ' is-apart' : ''));
      if (mode === 'pair') {
        var won = Ex.result === 'won';
        el('div', 'tv-eyebrow', won ? L('Цель достигнута', 'Goal reached') : (Ex.result === 'left' ? L('Игрок ушёл', 'A player left') : L('Цель не достигнута', 'Goal not reached')), ban);
        el('div', 'sy-winner-name', won ? L('На одной волне!', 'You think alike!') : L('Почти!', 'So close!'), ban);
        el('div', 'sy-winner-sub', Ex.seats.map(nm).join(' + ') + ' · ' + L('совпадений ', 'matches ') + Ex.matches + L(' за ', ' in ') + Ex.played + L(' · совместимость ', ' · compatibility ') + S.compat(Ex) + '%', ban);
      } else {
        el('div', 'tv-eyebrow', w.length > 1 ? L('Думают как все — вместе', 'Thinking alike, together') : L('Думает как все', 'Thinks like everyone'), ban);
        el('div', 'sy-winner-name', w.length ? w.map(nm).join(' · ') : L('Без победителя', 'No winner'), ban);
        var top = S.standings(Ex)[0];
        el('div', 'sy-winner-sub', L('Партия ', 'Game ') + G.games + ' · ' + A.modeName(mode) + (top ? L(' · очков: ', ' · points: ') + top.score : '') + (mode === 'chain' && Ex.chainBest ? L(' · лучшая цепочка: ', ' · best chain: ') + Ex.chainBest : ''), ban);
      }
      var row = el('div', 'tv-row sy-final-btns', null, lft);
      row.appendChild(TV.button(L('Ещё партия', 'Play again'), function () { A.party.backToLobby(); TV.home(); TV.go('lobby'); }, 'tv-btn--primary', { id: 'again', autofocus: true }));
      row.appendChild(TV.button(L('В меню', 'Menu'), function () { self.leave(); }, '', { id: 'menu' }));
      var nv = room && present().length && room.voteButtons ? room.voteButtons([row.children[0], row.children[1]], { key: 'final' + G.games + ':' + Date.now() }) : null;
      if (nv) { el('div', 'sy-vote', [nv.badge()], lft); }
      var right = el('div', 'sy-panel sy-final-right', null, wrap);
      el('div', 'tv-eyebrow', L('Счёт партии и вечера', 'This game and tonight'), right);
      var head = el('div', 'sy-frow sy-frow--head', null, right);
      el('span', 'sy-fcell sy-fname', L('Игрок', 'Player'), head);
      el('span', 'sy-fcell', L('Очки', 'Points'), head);
      el('span', 'sy-fcell', L('Совпал', 'Matched'), head);
      el('span', 'sy-fcell', L('Серия', 'Streak'), head);
      el('span', 'sy-fcell', L('Вечер', 'Tonight'), head);
      S.standings(Ex).forEach(function (x, i) {
        var r = el('div', 'sy-frow' + (w.indexOf(x.p) >= 0 ? ' is-won' : ''), null, right);
        r.setAttribute('data-focus', ''); r.setAttribute('data-id', 'f-' + i);
        var nmc = el('span', 'sy-fcell sy-fname', null, r);
        avatar(x.p, nmc);
        el('span', '', (w.indexOf(x.p) >= 0 ? '★ ' : '') + nm(x.p), nmc);
        el('span', 'sy-fcell', String(x.score), r);
        el('span', 'sy-fcell', String(x.hits), r);
        el('span', 'sy-fcell', String(x.best), r);
        el('span', 'sy-fcell', String(G.tonight[x.p] || 0), r);
      });
      el('div', 'sy-final-note', L('«Совпал» — раундов с очками, «Серия» — лучшая подряд. ', '“Matched”: rounds with points; “Streak”: the best run. ') + (G.hist.length > 1 ? L('Партий за вечер: ', 'Games tonight: ') + G.hist.length + '.' : ''), right);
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
