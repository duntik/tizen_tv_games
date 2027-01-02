/* «Насколько ты меня знаешь» / How Well Do You Know Me — the game with phones: the room on the party hub, the lobby
   (players, spectators, the host), the round machine (intro -> input [-> guess] -> reveal -> next), the phone views,
   the owner's «засчитать?», the remote player and the TV screens: lobby, the game, kick, final.

   Privacy: the answers of a round live only in MEM (memory of this page) — never in G, which is saved to
   localStorage so the evening survives a TV restart. A restart in the middle of a round asks the same question
   again; after the last round MEM is emptied. */
(function () {
  'use strict';
  var A = Km, K = Knowme, el = TV.el;
  var room = null, G = null, hubStatus = 'connected', role = null;
  var SESSION = Math.random().toString(36).slice(2, 7);   /* view ids never repeat across TV restarts */
  var cur = {}, seq = 0, reacts = [], reactAt = {};
  var INTRO_MS = 3200, FLIP_AT = 700, GRACE_MS = 1300, ALL_IN_MS = 700;
  var TV_ID = 'tv';
  var MEM = freshMem();
  function freshMem() { return { me: {}, guess: {}, pick: {}, acc: {} }; }

  function now() { return Date.now(); }
  var lastSaved = '';
  function save() {
    if (!G) { return; }
    var s = JSON.stringify(G);
    if (s !== lastSaved) { lastSaved = s; try { window.localStorage.setItem('tv.knowme.party', s); } catch (e) { lastSaved = ''; } }
  }
  function fresh(code) { return { code: code, phase: 'lobby', players: {}, order: [], started: false, games: 0, wins: {}, tonight: {}, hist: [], ncol: 0 }; }
  function E() { return G.E; }
  function Q() { return G && G.E ? K.question(G.E) : null; }
  function mode() { return G && G.opts ? G.opts.mode : A.cfg.mode; }

  A.party = {
    state: function () { return G; },
    mem: function () { return MEM; },
    room: function () { return room; },
    inGame: function () { return !!(G && G.started && G.phase === 'game'); },
    count: function () { return G ? players().length : 0; },
    resumable: function () { var g = TV.store.get('party', null); return g && g.started && g.phase === 'game' ? g : null; },
    cur: function () { return cur; },
    tick: function () { tick(); },
    changed: function () { changed(); },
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
  function colorOf(id) { if (id === TV_ID) { return '#c9b8a6'; } var e = G && G.players[id]; return A.color(e ? e.c : 0); }
  function ini(id) { return id === TV_ID ? '▣' : (nm(id).charAt(0) || '?').toUpperCase(); }
  function ensure(hp) {
    var e = G.players[hp.id];
    if (!e) {
      e = G.players[hp.id] = { id: hp.id, name: hp.name, gone: false, watch: !!(G.started && G.phase !== 'lobby') || lobbyCount() >= K.MAX, c: G.ncol || 0 };
      G.ncol = (G.ncol || 0) + 1;
      G.order.push(hp.id);
    }
    e.name = hp.name; e.gone = false;
    return e;
  }
  function drop(id) { delete G.players[id]; var i = G.order.indexOf(id); if (i >= 0) { G.order.splice(i, 1); } }
  function q(w) { return L('«' + w + '»', '“' + w + '”'); }

  /* -------------------------------------------------------------- the flow */
  function guessSecs() { var n = (E().cards || []).length; return G.opts.timer ? Math.max(G.opts.timer, 15 + 7 * Math.max(1, n - 1)) : 0; }
  function setStep(k, data) {
    var s = data || {};
    s.k = k;
    G.stepSeq = (G.stepSeq || 0) + 1;
    s.n = G.stepSeq;
    s.t0 = now();
    G.step = s;
    G.endsAt = 0; G.total = 0; G.paused = false; G.tk = 0;
    var secs = k === 'input' ? G.opts.timer : (k === 'guess' ? guessSecs() : 0);
    if (secs) { G.endsAt = now() + secs * 1000; G.total = secs * 1000; }
    G.remoteDraft = ''; G.remoteOwn = false;
    changed();
  }
  function stat(key, add) { var s = TV.store.get('stats', {}) || {}; s[key] = (s[key] || 0) + (add === undefined ? 1 : add); TV.store.set('stats', s); }

  function canStart(n, md) {
    if (n < K.minPlayers(md)) { return md === 'pair' ? L('«Пара» — ровно для двоих, сейчас ', '“Couple” is for exactly two — now ') + n : (md === 'who' ? L('«Кто это сказал?» — от 3 игроков, сейчас ', '“Who said it?” needs 3 players or more — now ') + n : L('Нужно хотя бы 2 игрока — сейчас ', 'You need at least 2 players — now ') + n); }
    if (n > K.maxPlayers(md)) { return md === 'pair' ? L('«Пара» — ровно для двоих, сейчас ', '“Couple” is for exactly two — now ') + n : L('Не больше 8 игроков — остальные могут смотреть', 'No more than 8 players — the rest can watch'); }
    return '';
  }
  function startGame() {
    var list = players(), ids = list.map(function (e) { return e.id; });
    if (A.cfg.remote) { ids.push(TV_ID); }
    var why = canStart(ids.length, A.cfg.mode);
    if (why) { TV.sfx('bad'); TV.toast(why); return false; }
    if (role) { role.close(); }
    G.started = true; G.phase = 'game';
    G.opts = JSON.parse(JSON.stringify(A.cfg));
    G.opts.lang = LANG;
    var o = JSON.parse(JSON.stringify(G.opts));
    o.seen = A.seen();
    G.E = K.newGame(ids, o, SESSION + ':' + now());
    if (G.E.reset) { A.markSeen([], K.pool(LANG, A.filter(G.opts))); }    /* every fitting question was asked: start over */
    G.games = (G.games || 0) + 1;
    G.joinNext = {};
    G.awards = null;
    cur = {};
    nextRound();
    return true;
  }
  A.party.start = startGame;

  function nextRound() {
    var Ex = E(), k;
    if (G.joinNext && mode() !== 'pair') {
      for (k in G.joinNext) {
        if (G.joinNext.hasOwnProperty(k) && G.players[k] && !G.players[k].gone && K.add(Ex, k)) { G.players[k].watch = false; }
      }
      G.joinNext = {};
    }
    MEM = freshMem();
    K.nextRound(Ex);
    if (!Ex.q) { Ex.over = true; Ex.result = 'empty'; finish(); return; }
    A.markSeen([Ex.q]);
    stat('rounds');
    setStep('intro', {});
    A.cue('hero');
  }
  function startInput() { MEM = freshMem(); setStep('input', { done: {}, edit: {}, own: {}, editing: {} }); A.cue('go'); }
  function need() { return mode() === 'pair' ? 2 : 1; }
  function hasAll(p) { var s = G.step; return (s.done && s.done[p] || 0) >= need() && !(s.editing && s.editing[p]); }
  function endInput() {
    var Ex = E();
    if (mode() === 'who') {
      K.makeCards(Ex, MEM.me);
      if (Ex.cards.length >= 2) { setStep('guess', { pk: {}, edit: {} }); A.cue('go'); return; }
    }
    reveal();
  }
  function revealItems() {
    var Ex = E(), md = mode();
    if (md === 'pair') { return 4; }
    if (md === 'who') { return (Ex.cards || []).length; }
    return Ex.seats.length;                      /* the hero, then every guesser */
  }
  function reveal() {
    var s = G.step, Ex = E();
    if (!s || (s.k !== 'input' && s.k !== 'guess')) { return; }
    var r = K.judge(Ex, MEM, MEM.acc), n = Math.max(1, revealItems());
    var every = Math.max(420, Math.min(820, Math.round(3600 / n))), matchAt = FLIP_AT + n * every + 350;
    setStep('reveal', { r: r, next: {}, rev: 0, every: every, matchAt: matchAt, doneAt: matchAt + 1500 });
    Gfx.scene('reveal'); Gfx.watch(matchAt + 1600);
  }
  function revealDone(s) { return s && s.k === 'reveal' && (s.done || now() - s.t0 >= s.doneAt); }
  function afterReveal() {
    var s = G.step;
    if (!s || s.k !== 'reveal') { return; }
    if (!revealDone(s)) { s.t0 = now() - s.doneAt; s.done = true; changed(); return; }     /* the first press skips the animation */
    var Ex = E(), r = s.r, right = 0;
    for (var i = 0; i < r.pairs.length; i++) { if (r.pairs[i][2]) { right++; } }
    K.apply(Ex, r);
    if (right) { stat('right', right); }
    if (Ex.over) { finish(); return; }
    nextRound();
  }
  /* «End this game»: a question revealed on screen still counts */
  function endNow() {
    var s = G.step, Ex = E();
    G.paused = false;
    if (s && s.k === 'reveal' && s.r && !s.applied) { s.applied = true; K.apply(Ex, s.r); var right = 0; s.r.pairs.forEach(function (x) { if (x[2]) { right++; } }); if (right) { stat('right', right); } }
    Ex.over = true; Ex.result = Ex.result || 'stopped';
    finish();
  }
  A.party.end = endNow;
  function finish() {
    var Ex = E(), w = K.winners(Ex);
    G.phase = 'end';
    G.winners = w;
    G.awards = K.awards(Ex);
    if (Ex.opts.mode === 'pair' && Ex.played) { G.compat = K.compat(Ex); var st = TV.store.get('stats', {}) || {}; if (G.compat > (st.pairBest || 0)) { st.pairBest = G.compat; TV.store.set('stats', st); } }
    for (var i = 0; i < w.length; i++) { G.wins[w[i]] = (G.wins[w[i]] || 0) + 1; }
    Ex.seats.forEach(function (p) { G.tonight[p] = (G.tonight[p] || 0) + (Ex.scores[p] || 0); });
    G.hist.push({ no: G.games, mode: Ex.opts.mode, winners: w.slice(), result: Ex.result, at: now() });
    if (G.hist.length > 30) { G.hist.shift(); }
    stat('games');
    MEM = freshMem();                            /* the answers are gone with the last round */
    A.cue('win');
    cur = {};
    changed();
  }
  A.party.finish = finish;

  /* ------------------------------------------------------------ answers */
  /* whose answer a player's guess is about (the one who may accept it) */
  function ownerOf(g) { var Ex = E(); return mode() === 'pair' ? K.other(Ex, g) : (mode() === 'crowd' ? Ex.hero : null); }
  function record(pid, slot, raw) {
    var s = G.step;
    if (!s || s.k !== 'input' || !seated(pid) || G.paused) { return false; }
    if (mode() === 'scale') { raw = K.scaleVal(raw); if (raw === null) { return false; } }
    else { raw = K.clean(raw); if (!raw) { return false; } }
    if (slot === 'me') { MEM.me[pid] = raw; } else { MEM.guess[pid] = raw; }
    if (mode() === 'pair') { s.done[pid] = MEM.me[pid] !== undefined && MEM.guess[pid] !== undefined && slot === 'guess' ? 2 : 1; }
    else { s.done[pid] = 1; }
    if ((s.done[pid] || 0) >= need()) { delete s.editing[pid]; }
    A.cue('answer');
    return true;
  }
  /* the slot a player answers now: 'me' (about themselves) or 'guess' (about the hero / the partner) */
  function slotOf(pid) {
    var Ex = E(), md = mode(), s = G.step;
    if (md === 'who') { return 'me'; }
    if (md === 'pair') { return (s.done[pid] || 0) >= 1 ? 'guess' : 'me'; }
    return pid === Ex.hero ? 'me' : 'guess';
  }
  function accept(owner, g, yes) {
    var s = G.step;
    if (!s || s.k !== 'reveal' || !revealDone(s) || ownerOf(g) !== owner && owner !== TV_ID) { return false; }
    var res = s.r.res[g];
    if (!res || res === 'exact' || res === 'skip') { return false; }
    if (yes) { MEM.acc[g] = true; } else { delete MEM.acc[g]; }
    s.r = K.judge(E(), MEM, MEM.acc);
    s.rev = (s.rev || 0) + 1;
    s.revAt = now();
    if (yes) { announce(L('Засчитано!', 'Accepted!'), L('Догадка: ', 'The guess of ') + nm(g)); A.cue('accept'); }   /* no answer text in G */
    changed();
    return true;
  }
  A.party.accept = function (g, yes) { return accept(TV_ID, g, yes); };
  /* the guesses the owner can still accept or take back: near ones first */
  function judgeList(owner) {
    var s = G.step, r = s.r, out = [], Ex = E();
    if (mode() !== 'crowd' && mode() !== 'pair') { return out; }
    Ex.seats.forEach(function (g) {
      if (g === owner || (owner !== TV_ID && ownerOf(g) !== owner)) { return; }
      var m = r.res[g];
      if (!m || m === 'exact' || m === 'skip') { return; }
      out.push({ g: g, near: m === 'near', acc: !!MEM.acc[g] });
    });
    out.sort(function (a, b) { return (b.near ? 1 : 0) - (a.near ? 1 : 0); });
    return out;
  }

  /* ------------------------------------------------------------------ phones */
  function roundLine() {
    var Ex = E();
    if (!Ex) { return ''; }
    return L('Вопрос ', 'Question ') + Ex.round + L(' из ', ' of ') + Ex.total;
  }
  function header() { return A.short() + (G && G.E && G.started ? ' · ' + roundLine() : ''); }
  function choiceView(kind, title, text, options, meta, repeat, sid) {
    var v = { type: 'choice', title: title, text: text, options: options };
    if (repeat) { v.repeat = true; }
    return { view: v, kind: kind, meta: meta || {}, sid: sid };
  }
  function msg(title, text, state, icon, sid) { return { view: { type: 'message', title: title, text: text, state: state || 'neutral', icon: icon || '' }, kind: 'msg', sid: sid }; }
  function answeredCount() { var Ex = E(), n = 0; Ex.seats.forEach(function (p) { if (hasAll(p)) { n++; } }); return n; }
  /* the time left, to a tenth of a second and rounded down: the phone's field never outlives the TV's round */
  function leftSec() { return Math.max(1, Math.floor(A.party.left() / 100) / 10); }
  function withTimer(v) {
    if (G.paused) { v.locked = true; v.lock_text = L('Пауза — смотри на экран', 'Paused — look at the TV'); }
    else if (G.endsAt) { v.timer = { seconds: leftSec() }; }
    return v;
  }
  /* the task of a seat now, shared by the phone views and the remote player's panel on the TV:
     {kind: 'answer' | 'scale' | 'pick' | 'wait', slot, title, text, opts, lo, hi, card, names} */
  function taskOf(pid) {
    var Ex = E(), s = G.step || {}, qq = Q(), md = mode();
    if (!qq) { return { kind: 'wait' }; }
    if (s.k === 'input') {
      if (hasAll(pid)) { return { kind: 'wait' }; }
      var slot = slotOf(pid), title;
      if (md === 'who') { title = L('Ответь о себе — никто не узнает, что это ты', 'Answer about yourself — nobody will know it was you'); }
      else if (md === 'pair') { title = slot === 'me' ? L('Шаг 1 из 2 · ответь о себе', 'Step 1 of 2 · answer about yourself') : L('Шаг 2 из 2 · что ответит ', 'Step 2 of 2 · what will ') + nm(K.other(Ex, pid)) + L('?', ' answer?'); }
      else { title = slot === 'me' ? L('Ты герой раунда · ответь о себе', 'You\'re the hero · answer about yourself') : L('Что ответит ', 'What will ') + nm(Ex.hero) + L('?', ' answer?'); }
      if (md === 'scale') { return { kind: 'scale', slot: slot, title: title, text: qq.t, lo: qq.scale ? qq.scale.lo : '1', hi: qq.scale ? qq.scale.hi : '10' }; }
      return { kind: 'answer', slot: slot, title: title, text: qq.t, opts: qq.opts, own: !!(s.own && s.own[pid + slot]) };
    }
    if (s.k === 'guess') {
      var cards = Ex.cards || [], picks = MEM.pick[pid] || {};
      for (var c = 0; c < cards.length; c++) {
        if (cards[c] === pid || picks[c] !== undefined) { continue; }
        var names = cards.filter(function (x) { return x !== pid; });
        var mine = 0; for (var j = 0; j < cards.length; j++) { if (cards[j] !== pid) { mine++; } }
        var doneN = 0; for (var kk in picks) { if (picks.hasOwnProperty(kk)) { doneN++; } }
        return { kind: 'pick', card: c, title: L('Кто это написал? · ', 'Who wrote this? · ') + (doneN + 1) + L(' из ', ' of ') + mine, text: q(MEM.me[cards[c]] || '?'), names: names };
      }
      return { kind: 'wait' };
    }
    return { kind: 'wait' };
  }
  function pickedAll(pid) { return taskOf(pid).kind === 'wait'; }
  function answerView(pid, t) {
    var s = G.step, sid = 'in' + s.n + '-' + (G.tk || 0) + '-' + ((s.edit && s.edit[pid]) || 0) + '-' + t.slot + '-' + pid;
    if (t.opts && !t.own) {
      var opts = t.opts.map(function (o, i) { return { id: 'o:' + i, text: o }; });
      opts.push({ id: 'own', text: L('✎ Свой ответ', '✎ My own answer'), color: 'gray' });
      var cv = choiceView('ans', t.title, t.text, opts, { slot: t.slot }, false, sid + '-c');
      cv.view.colors = 'auto';
      withTimer(cv.view);
      return cv;
    }
    var v = { type: 'text', title: t.title, text: t.text, max: K.MAXLEN, placeholder: t.slot === 'me' ? L('Твой ответ', 'Your answer') : L('Твоя догадка', 'Your guess'),
              button: L('Отправить', 'Send'), draft: 'km' + s.n + '-' + t.slot };
    withTimer(v);
    return { view: v, kind: 'ansText', meta: { slot: t.slot }, sid: sid + '-t' };
  }
  function scaleView(pid, t) {
    var s = G.step, sid = 'sc' + s.n + '-' + (G.tk || 0) + '-' + ((s.edit && s.edit[pid]) || 0) + '-' + t.slot + '-' + pid;
    var v = { type: 'scale', title: t.title, text: t.text, min: K.SCALE[0], max: K.SCALE[1], value: 5, lo: t.lo, hi: t.hi, button: L('Отправить', 'Send') };
    withTimer(v);
    return { view: v, kind: 'scale', meta: { slot: t.slot }, sid: sid };
  }
  function pickView(pid, t) {
    var s = G.step, sid = 'pk' + s.n + '-' + (G.tk || 0) + '-' + ((s.edit && s.edit[pid]) || 0) + '-' + t.card + '-' + pid;
    var cv = choiceView('pick', t.title, t.text, t.names.map(function (p) { return { id: 'p:' + p, text: nm(p) }; }), { card: t.card }, false, sid);
    cv.view.colors = 'auto';
    withTimer(cv.view);
    return cv;
  }
  function answeredView(pid) {
    var s = G.step, n = E().seats.length, md = mode();
    var title = L('Ответ принят · ответили ', 'Answer received · answered ') + answeredCount() + L(' из ', ' of ') + n, t;
    if (md === 'scale') { t = L('Твоё число: ', 'Your number: ') + (MEM[slotOf(pid) === 'me' ? 'me' : 'guess'][pid]); }
    else if (md === 'pair') { t = L('О себе: ', 'About you: ') + q(MEM.me[pid]) + '\n' + L('Догадка: ', 'Your guess: ') + q(MEM.guess[pid]); }
    else { t = q(slotOf(pid) === 'me' ? MEM.me[pid] : MEM.guess[pid]); }
    var sid = 'an' + s.n + '-' + (G.tk || 0) + '-' + ((s.edit && s.edit[pid]) || 0) + '-' + pid;
    if (G.paused) { return msg(title, t, 'neutral', '✓', sid + '-p'); }
    return choiceView('answered', title, t, [{ id: 'edit', text: md === 'pair' ? L('Изменить ответы', 'Change my answers') : L('Изменить ответ', 'Change my answer'), color: 'gray' }], {}, false, sid);
  }
  function pickedView(pid) {
    var s = G.step, n = 0, Ex = E();
    Ex.seats.forEach(function (p) { if (pickedAll(p)) { n++; } });
    var sid = 'pd' + s.n + '-' + (G.tk || 0) + '-' + ((s.edit && s.edit[pid]) || 0) + '-' + pid;
    var title = L('Готово · угадали ', 'Done · finished ') + n + L(' из ', ' of ') + Ex.seats.length;
    if (G.paused) { return msg(title, L('Ждём остальных', 'Waiting for the others'), 'neutral', '✓', sid + '-p'); }
    return choiceView('picked', title, L('Ждём остальных. Можно начать угадывать заново.', 'Waiting for the others. You can start guessing again.'), [{ id: 'redo', text: L('Угадать заново', 'Guess again'), color: 'gray' }], {}, false, sid);
  }
  function nextLabel() { var Ex = E(); return Ex.round >= Ex.total ? L('Итоги', 'Results') : L('Дальше', 'Next'); }
  function resultParts(pid) {
    var s = G.step, r = s.r, Ex = E(), md = mode(), pts = r.pts[pid] || 0, title = '', text = '', good = pts > 0;
    var total = L(' Всего: ', ' Total: ') + ((Ex.scores[pid] || 0) + pts) + '.';
    if (r.void) {
      title = L('Раунд без ответа', 'A round without an answer');
      text = md === 'who' ? L('Слишком мало ответов для угадывания.', 'Too few answers to guess.') : nm(Ex.hero) + L(' не успел(а) ответить.', ' didn\'t answer in time.');
      return { title: title, text: text, good: false };
    }
    if (md === 'crowd') {
      if (pid === Ex.hero) {
        var right = 0, tries = 0;
        r.pairs.forEach(function (x) { if (x[3]) { tries++; if (x[2]) { right++; } } });
        title = L('Тебя угадали: ', 'They guessed you: ') + right + L(' из ', ' of ') + tries;
        text = L('Твой ответ: ', 'Your answer: ') + q(MEM.me[pid]) + '.';
        if (judgeList(pid).length) { text += ' ' + L('Засчитай близкие ответы, если они верные.', 'Accept the close answers if they are right.'); }
        good = right > 0;
      } else {
        var m = r.res[pid];
        title = r.ok[pid] ? L('Угадал(а)! +', 'You got it! +') + pts : (m === 'near' ? L('Почти! Решает ', 'Close! Up to ') + nm(Ex.hero) : (m === 'skip' ? L('Нет догадки', 'No guess') : L('Мимо', 'Missed')));
        text = nm(Ex.hero) + L(' ответил(а): ', ' answered: ') + q(MEM.me[Ex.hero]) + '.' + (m !== 'skip' ? ' ' + L('Ты написал(а): ', 'You wrote: ') + q(MEM.guess[pid]) + '.' : '') + total;
      }
    } else if (md === 'pair') {
      var o = K.other(Ex, pid), theirs = r.ok[o];
      title = r.ok[pid] ? L('Ты угадал(а)! +1', 'You got it! +1') : (r.res[pid] === 'near' ? L('Почти! Решает ', 'Close! Up to ') + nm(o) : L('Не угадал(а)', 'Not this time'));
      text = nm(o) + L(' о себе: ', ' about themselves: ') + q(MEM.me[o] || '—') + '. ' + L('Твоя догадка: ', 'Your guess: ') + q(MEM.guess[pid] || '—') + '. ' +
        nm(o) + (theirs ? L(' угадал(а) тебя.', ' guessed you right.') : L(' тебя не угадал(а).', ' didn\'t guess you.')) + (r.same ? ' ' + L('Вкусы совпали ♥', 'Same taste ♥') : '');
      if (judgeList(pid).length) { text += ' ' + L('Засчитать догадку ', 'Accept the guess of ') + nm(o) + '?'; }
      text += L(' Совместимость: ', ' Compatibility: ') + K.compat(Ex, r) + '%.';
    } else if (md === 'who') {
      var rr = 0, tt = 0;
      r.pairs.forEach(function (x) { if (x[0] === pid) { tt++; if (x[2]) { rr++; } } });
      var mc = null;
      (r.cards || []).forEach(function (c) { if (c.a === pid) { mc = c; } });
      title = L('Угадано авторов: ', 'Authors guessed: ') + rr + L(' из ', ' of ') + tt + (pts ? ' · +' + pts : '');
      text = (mc ? L('Тебя узнали: ', 'Recognised you: ') + mc.right.length + L(' из ', ' of ') + (mc.right.length + mc.wrong.length) + '.' : '') + total;
    } else if (md === 'scale') {
      if (pid === Ex.hero) {
        title = L('Твоё число: ', 'Your number: ') + r.scale.hero;
        var ex = 0; for (var k in r.scale.d) { if (r.scale.d.hasOwnProperty(k) && r.scale.d[k] === 0) { ex++; } }
        text = L('Точно угадали: ', 'Exactly right: ') + ex + '.';
        good = ex > 0;
      } else {
        var d = r.scale.d[pid];
        title = d === undefined ? L('Нет догадки', 'No guess') : (d === 0 ? L('В точку! +3', 'Spot on! +3') : (pts ? L('Близко! +', 'Close! +') + pts : L('Далеко', 'Far off')));
        text = nm(Ex.hero) + L(': ', ': ') + r.scale.hero + (d !== undefined ? '. ' + L('Твоя догадка: ', 'Your guess: ') + MEM.guess[pid] : '') + '.' + total;
      }
    }
    return { title: title, text: text, good: good };
  }
  function resultView(pid) {
    var s = G.step, opts = [], h = hostOn(), parts = resultParts(pid);
    judgeList(pid).slice(0, 7).forEach(function (j) {
      opts.push({ id: 'a:' + j.g, color: j.acc ? 'green' : (j.near ? 'yellow' : 'gray'),
                  text: (j.acc ? L('✓ Засчитано: ', '✓ Accepted: ') : (j.near ? L('≈ Засчитать: ', '≈ Accept: ') : L('Засчитать: ', 'Accept: '))) + q(MEM.guess[j.g]) + ' — ' + nm(j.g) });
    });
    var nextTxt = nextLabel();
    if (h === pid) { opts.push({ id: 'next', text: nextTxt, color: 'green' }); }
    else if (!h) { var nv = nextState(); opts.push({ id: 'next', text: nextTxt + ' · ' + nv.votes + '/' + nv.need, color: s.next[pid] ? 'gray' : 'green' }); }
    if (!opts.length) { return msg(parts.title, parts.text, parts.good ? 'good' : 'neutral', parts.good ? '♥' : '', 'rm' + s.n + '-' + pid); }
    /* one screen for the whole reveal: an accepted guess or a «Next» vote updates it in place (a tap is never lost) */
    return choiceView('result', parts.title, parts.text, opts, {}, true, 'rs' + s.n + '-' + pid);
  }
  var REACT = [['aw', 'Ми-ми-ми', 'Aww'], ['wow', 'Ого!', 'Wow!'], ['lol', 'Ха-ха', 'Ha-ha'], ['knew', 'Так и знал(а)!', 'Knew it!'], ['no', 'Не может быть!', 'No way!'], ['heart', '♥', '♥']];
  A.REACT = REACT;
  function spectatorView(pid) {
    var s = G.step || {}, qq = Q(), t = qq && (s.k === 'input' || s.k === 'intro') ? L('Вопрос: ', 'Question: ') + qq.t + ' ' : roundLine() + '. ';
    var opts = REACT.map(function (r) { return { id: 'r:' + r[0], text: L(r[1], r[2]), color: 'gray' }; });
    var canJoin = mode() !== 'pair' && E().seats.length + Object.keys(G.joinNext || {}).length < K.MAX;
    if (canJoin && !(G.joinNext && G.joinNext[pid])) { opts.push({ id: 'join', text: L('Хочу играть со следующего вопроса', 'Let me play from the next question'), color: 'green' }); }
    var title = G.joinNext && G.joinNext[pid] ? L('Играешь со следующего вопроса', 'You play from the next question') : L('Ты зритель', 'You\'re a spectator');
    return choiceView('spect', title, t + L('Реакции летят на экран.', 'Reactions fly onto the screen.'), opts, {}, true);
  }
  function hostLobbyView(pid) {
    var opts = A.HOST_ROWS.map(function (k) { return { id: 'set:' + k, text: A.rowShort(k), color: 'gray' }; });
    opts.push({ id: 'start', text: L('Начать игру', 'Start game'), color: 'green' });
    return choiceView('host', L('Ты ведущий', 'You are the host'), L('Ты настраиваешь партию и играешь вместе со всеми. Игроков: ', 'You set up the game and play like everyone else. Players: ') + lobbyCount() + ' / ' + (A.cfg.mode === 'pair' ? '2' : (A.cfg.mode === 'who' ? '3–8' : '2–8')), opts, {}, true, 'hl-' + (G.games || 0) + '-' + pid);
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
    var s = G.step || {}, qq = Q(), md = mode();
    if (s.k === 'intro') {
      var it, tx;
      if ((md === 'crowd' || md === 'scale') && pid === Ex.hero) { it = L('Ты герой раунда!', 'You\'re the hero of the round!'); tx = L('Вопрос о тебе: ', 'A question about you: ') + qq.t; }
      else if (md === 'crowd' || md === 'scale') { it = L('Герой раунда: ', 'Hero of the round: ') + nm(Ex.hero); tx = L('Угадай, что ответит ', 'Guess what ') + nm(Ex.hero) + L(': ', ' will answer: ') + qq.t; }
      else { it = roundLine(); tx = qq.t; }
      return msg(it, tx + '\n' + L('Смотри на экран — сейчас начнём.', 'Look at the TV — starting now.'), pid === Ex.hero ? 'good' : 'neutral', pid === Ex.hero ? '★' : String(Ex.round), 'it' + s.n + '-' + pid);
    }
    if (s.k === 'input') {
      var t = taskOf(pid);
      if (t.kind === 'wait') { return answeredView(pid); }
      return t.kind === 'scale' ? scaleView(pid, t) : answerView(pid, t);
    }
    if (s.k === 'guess') {
      var tg = taskOf(pid);
      if (tg.kind === 'wait') { return pickedView(pid); }
      return pickView(pid, tg);
    }
    if (s.k === 'reveal') {
      if (!revealDone(s)) { return msg(L('Открываем ответы', 'Revealing the answers'), L('Смотри на экран!', 'Watch the TV!'), 'neutral', '♥', 'rw' + s.n + '-' + pid); }
      return resultView(pid);
    }
    return msg(A.short(), L('Смотри на экран', 'Look at the TV'), 'neutral', '');
  }
  function finalView(pid) {
    var Ex = E(), md = Ex.opts.mode, w = G.winners || [];
    if (!seated(pid)) { return msg(L('Партия окончена', 'The game is over'), w.length ? L('Победа: ', 'Winner: ') + w.map(nm).join(', ') + '.' : L('Итоги — на телевизоре.', 'The results are on the TV.'), 'neutral', '★'); }
    if (md === 'pair') {
      var pct = G.compat || 0, v = K.verdict(pct, LANG);
      return msg(L('Совместимость ', 'Compatibility ') + pct + '%', v.title + '. ' + v.text, pct >= 55 ? 'good' : 'neutral', '♥');
    }
    var st = K.standings(Ex), me = st.filter(function (x) { return x.p === pid; })[0] || { place: '?', score: 0 };
    var iw = w.indexOf(pid) >= 0;
    var aw = (G.awards || []).filter(function (a) { return a.p === pid; }).map(function (a) { return awardTitle(a); });
    return msg(iw ? L('Победа!', 'You won!') : L('Партия окончена', 'The game is over'),
      L('Место: ', 'Place: ') + me.place + L(' · очков: ', ' · points: ') + me.score + '. ' + (aw.length ? aw.join(' · ') + '. ' : '') + (iw ? '' : (w.length ? L('Победа: ', 'Winner: ') + w.map(nm).join(', ') + '. ' : '')) + L('Итоги — на телевизоре.', 'The results are on the TV.'),
      iw ? 'good' : 'neutral', iw ? '★' : String(me.place));
  }
  function awardTitle(a) {
    if (a.id === 'knows') { return L('Лучше всех знает ', 'Knows ') + nm(a.h) + L('', ' best'); }
    if (a.id === 'mystery') { return L('Загадка вечера', 'Mystery of the evening'); }
    if (a.id === 'open') { return L('Открытая книга', 'An open book'); }
    if (a.id === 'sniper') { return L('Снайпер шкалы', 'Scale sniper'); }
    return '';
  }
  function awardText(a) {
    if (a.id === 'knows') { return nm(a.p) + ' · ' + a.v + L(' из ', ' of ') + a.t + L(' угадано', ' guessed'); }
    if (a.id === 'mystery' || a.id === 'open') { return nm(a.p) + ' · ' + L('угадали ', 'others got ') + a.v + L(' из ', ' of ') + a.t; }
    if (a.id === 'sniper') { return nm(a.p) + ' · ' + a.v + ' ' + K.plural(a.v, L('раз в точку', 'time spot on'), L('раза в точку', 'times spot on'), L('раз в точку', 'times spot on')); }
    return '';
  }
  function push(id, force) {
    if (!room || !G || !G.players[id] || G.players[id].gone) { return; }
    var v = viewFor(id), c = cur[id];
    v.view.header = header();
    if (G.started && G.E && seated(id) && G.phase === 'game') {
      var sc = (G.E.scores[id] || 0) + (G.step && G.step.k === 'reveal' && revealDone(G.step) ? (G.step.r.pts[id] || 0) : 0);
      v.view.score = mode() === 'pair' ? K.compat(G.E, G.step && G.step.k === 'reveal' && revealDone(G.step) ? G.step.r : null) + '%' : sc + ' ' + K.pts(sc);
    }
    /* The countdown is not part of what the phone needs to be sent again: the hub counts view.timer.seconds from the
       first send of a view id, so a view re-sent under the same id gets the seconds from its first send to the TV's
       deadline (re-sending the seconds left now would count the time gone twice and close the phone's field early).
       A view whose only change is the passing time is not sent again at all. */
    var timer = G.paused ? null : v.view.timer;
    delete v.view.timer;
    var key = JSON.stringify(v.view) + '|' + (v.sid || '') + (timer ? '|t' + G.endsAt : '');   /* a new deadline (+time, a resume) is a change */
    if (!force && c && c.key === key) { return; }
    v.view.id = v.sid ? 'p' + SESSION + '-' + v.sid : 'p' + SESSION + '-' + (++seq);
    var t0 = c && c.id === v.view.id ? c.t0 : now();        /* when this view id was first sent (≈ the hub's `sent`) */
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
  /* a TV restart in the middle of a round: the answers were only in memory, so the round starts again */
  function resumeFix() {
    if (!G || !G.started || G.phase !== 'game' || !G.step || !G.E) { return; }
    var s = G.step;
    if (s.k === 'reveal' && s.r) { K.apply(G.E, s.r); if (G.E.over) { finish(); return; } nextRound(); return; }
    if (s.k === 'input' || s.k === 'guess') {
      announce(L('Вопрос заново', 'The question again'), L('Ответы живут только в памяти — после перезапуска ответьте ещё раз.', 'Answers live only in memory — after the restart, answer again.'));
      setStep('intro', {});
    }
  }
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
            about: L('Ведущий меняет правила с телефона, начинает игру и жмёт «Дальше». Он тоже играет.', 'The host changes the rules from their phone, starts the game and presses “Next”. The host plays too.'),
            none: L('Ведёт телевизор', 'The TV hosts'),
            onChange: function (id) { TV.store.set('host', id); changed(); } });
          if (!G.started) { role.open(); }
        }
        resumeFix();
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
        if (err && err.code === 'room_lost') { TV.toast(L('Комната пропала на хабе — создаём новую. Игрокам нужно войти заново.', 'The room disappeared from the hub — making a new one. Players need to join again.'), 4000); G = fresh(null); cur = {}; MEM = freshMem(); changed(); var c = TV.current(); if (c && c.name !== 'lobby' && c.name !== 'home') { TV.home(); TV.go('lobby'); } }
        else if (err && err.code === 'replaced') { TV.toast(L('Эта комната открыта на другом экране', 'This room is open on another screen'), 3500); }
      }
    });
  }
  /* closing the room ends the session: the hub drops the room with its views, the TV forgets the evening */
  function closeRoom() { if (room) { try { room.close(); } catch (e) { /* ignore */ } } room = null; G = null; cur = {}; role = null; MEM = freshMem(); TV.store.remove('party'); lastSaved = ''; }
  A.party.open = openRoom;
  A.party.close = closeRoom;
  A.party.role = function () { return role; };
  function leave(id, quiet) {
    if (!G.players[id]) { return; }
    if (G.joinNext) { delete G.joinNext[id]; }
    if (!G.started || G.phase !== 'game' || !seated(id)) { drop(id); if (!quiet) { changed(); } return; }
    G.players[id].gone = true;
    var Ex = E(), s = G.step || {}, wasHero = Ex.hero === id;
    K.remove(Ex, id);
    announce(L('Игрок ушёл', 'A player left'), nm(id) + L(' выходит из игры.', ' leaves the game.'));
    delete MEM.me[id]; delete MEM.guess[id]; delete MEM.pick[id]; delete MEM.acc[id];
    if (s.done) { delete s.done[id]; }
    if (Ex.over) { finish(); return; }
    if (wasHero && (s.k === 'intro' || s.k === 'input')) {
      /* the hero left: the same question goes to the next player */
      Ex.hero = K.heroFor(Ex, Ex.round);
      MEM = freshMem();
      setStep('intro', {});
      return;
    }
    if (s.k === 'reveal') { s.r = K.judge(Ex, MEM, MEM.acc); s.rev = (s.rev || 0) + 1; }
    if (!quiet) { changed(); }
  }
  function kick(id) { if (room) { room.kick(id); } leave(id); }
  A.party.kick = kick;
  function announce(title, text) { if (!G) { return; } G.ann = { title: title, text: text || '', until: now() + 3600, n: (G.ann ? G.ann.n : 0) + 1 }; }

  /* ------------------------------------------------------------ phone events */
  function onEvent(pid, ev) {
    var c = cur[pid];
    if (!c || ev.view_id !== c.id) { return; }
    var v = String(ev.value), s = G.step || {};
    switch (c.kind) {
      case 'lobby':
        if (!G.started && G.players[pid]) {
          if (v === 'play' && lobbyCount() >= K.MAX) { TV.toast(L('Уже 8 игроков — больше нельзя', 'There are already 8 players')); return; }
          G.players[pid].watch = v === 'watch';
        }
        break;
      case 'host':
        if (!G.started && pid === hostId()) {
          if (v === 'start') { var lb = TV.current(); if (startGame() && lb && lb.name === 'lobby') { TV.go('game'); } return; }
          if (v.indexOf('set:') === 0 && A.HOST_ROWS.indexOf(v.slice(4)) >= 0) { A.rowNext(v.slice(4)); }
        }
        break;
      case 'ans':
        if (s.k !== 'input' || G.paused) { return; }
        if (v === 'own') { s.own[pid + c.meta.slot] = 1; break; }
        var qq = Q(), oi = v.indexOf('o:') === 0 ? +v.slice(2) : -1;
        if (!qq || !qq.opts || !(oi >= 0 && oi < qq.opts.length) || slotOf(pid) !== c.meta.slot) { return; }
        if (!record(pid, c.meta.slot, qq.opts[oi])) { return; }
        break;
      case 'ansText':
      case 'scale':
        if (s.k !== 'input' || ev.type !== 'submit' || slotOf(pid) !== c.meta.slot) { return; }
        if (!record(pid, c.meta.slot, ev.value)) { return; }
        break;
      case 'answered':
        if (s.k !== 'input' || v !== 'edit' || G.paused) { return; }
        s.editing[pid] = true;
        s.edit[pid] = (s.edit[pid] || 0) + 1;
        if (mode() === 'pair') { s.done[pid] = 0; }
        break;
      case 'pick':
        if (s.k !== 'guess' || G.paused || v.indexOf('p:') !== 0) { return; }
        var au = v.slice(2), ci = c.meta.card, cards = E().cards || [];
        if (!(ci >= 0 && ci < cards.length) || cards[ci] === pid || au === pid || !seated(au)) { return; }
        MEM.pick[pid] = MEM.pick[pid] || {};
        MEM.pick[pid][ci] = au;
        s.pk[pid] = (s.pk[pid] || 0) + 1;
        A.cue('answer');
        break;
      case 'picked':
        if (s.k !== 'guess' || v !== 'redo' || G.paused) { return; }
        MEM.pick[pid] = {};
        s.pk[pid] = 0;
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
        if (v.indexOf('a:') === 0) { var g = v.slice(2); accept(pid, g, !MEM.acc[g]); return; }
        return;
      case 'spect':
        if (v === 'join' && mode() !== 'pair') { G.joinNext = G.joinNext || {}; G.joinNext[pid] = true; TV.toast(nm(pid) + L(' играет со следующего вопроса', ' plays from the next question')); break; }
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

  /* the remote player (the TV keyboard and buttons) */
  A.party.remote = function (what, val) {
    var s = G && G.step;
    if (!s || !seated(TV_ID) || G.paused) { return false; }
    var t = taskOf(TV_ID);
    if (what === 'answer' && (t.kind === 'answer' || t.kind === 'scale')) { if (!record(TV_ID, t.slot, val)) { return false; } G.remoteDraft = ''; G.remoteOwn = false; changed(); return true; }
    if (what === 'pick' && t.kind === 'pick') {
      MEM.pick[TV_ID] = MEM.pick[TV_ID] || {}; MEM.pick[TV_ID][t.card] = val; s.pk[TV_ID] = (s.pk[TV_ID] || 0) + 1; A.cue('answer'); changed(); return true;
    }
    if (what === 'edit' && s.k === 'input' && hasAll(TV_ID)) { s.editing[TV_ID] = true; s.edit[TV_ID] = (s.edit[TV_ID] || 0) + 1; if (mode() === 'pair') { s.done[TV_ID] = 0; } changed(); return true; }
    return false;
  };
  A.party.task = function (pid) { return G && G.step ? taskOf(pid || TV_ID) : { kind: 'wait' }; };

  /* ------------------------------------------------------------------ clock */
  function allIn() {
    var s = G.step, seats = E().seats, n = 0, need0 = 0;
    for (var i = 0; i < seats.length; i++) {
      var p = seats[i], has = s.k === 'guess' ? pickedAll(p) : hasAll(p);
      if (has) { n++; }
      if (has || online(p)) { need0++; }
    }
    return n > 0 && n >= need0;
  }
  function tick() {
    if (!G || !G.started || G.phase !== 'game' || !G.step) { return; }
    var s = G.step, t = now();
    if (s.k === 'intro' && t - s.t0 >= INTRO_MS && !G.paused) { startInput(); return; }
    if ((s.k === 'input' || s.k === 'guess') && !G.paused) {
      if (allIn()) { if (!s.allAt) { s.allAt = t; } if (t - s.allAt >= ALL_IN_MS) { if (s.k === 'input') { endInput(); } else { reveal(); } return; } }
      else if (s.allAt) { s.allAt = 0; }
      if (G.endsAt && t >= G.endsAt + GRACE_MS) { if (s.k === 'input') { endInput(); } else { reveal(); } return; }
    }
    if (s.k === 'reveal' && !s.done && revealDone(s)) { s.done = true; changed(); }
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
  A.party.revealNow = function () {
    if (!G || !G.step) { return; }
    if (G.step.k === 'input') { endInput(); } else if (G.step.k === 'guess') { reveal(); } else if (G.step.k === 'intro') { startInput(); }
  };
  A.party.backToLobby = function () {
    var all = entries(), i;
    for (i = 0; i < all.length; i++) { if (all[i].gone) { drop(all[i].id); } }
    G.phase = 'lobby'; G.started = false; G.E = null; G.step = null; G.endsAt = 0; G.paused = false; G.joinNext = {}; G.awards = null;
    MEM = freshMem();
    if (role) { role.open(); }
    cur = {};
    changed();
  };

  /* ================================================================ screens */
  function joinPanel(parent, self) {
    var join = el('div', 'km-panel km-join', null, parent);
    el('div', 'tv-eyebrow', L('Заходите с телефонов', 'Join from your phones'), join);
    self.qr = el('div', 'km-qr', null, join);
    self.code = el('div', 'km-code', '····', join);
    self.url = el('div', 'km-url', '', join);
    return join;
  }
  function paintJoin(self) {
    if (G.code && self.qr.codeShown !== G.code && G.joinUrl) { TV.clear(self.qr); self.qr.appendChild(Party.qr(G.joinUrl, 300)); self.qr.codeShown = G.code; }
    self.code.textContent = G.code || '····';
    self.url.textContent = G.joinUrl ? G.joinUrl.replace(/^https?:\/\//, '').replace(/\/\?r=.*$/, '') + L('  ·  код ', '  ·  code ') + (G.code || '') : '';
  }
  function avatar(id, parent, cls) {
    var a = el('span', 'km-ava' + (cls ? ' ' + cls : ''), ini(id), parent);
    a.style.background = colorOf(id);
    return a;
  }
  function pola(parent, id, cls, cap) { return A.polaroid(parent, { cls: cls, color: colorOf(id), ini: ini(id), cap: cap === undefined ? nm(id) : cap }); }

  /* -------------------------------------------------------------------- lobby */
  var LOBBY = {
    render: function (root) {
      var self = this;
      root.classList.add('km-lobby-screen');
      var ui = TV.layout(root, { title: A.title(), sub: L('Сбор игроков', 'Players gather'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('выйти', 'exit')]] });
      this.chip = el('div', 'tv-chip km-hubchip', '', ui.right);
      var wrap = el('div', 'km-lobby', null, ui.body);
      joinPanel(wrap, this);
      var right = el('div', 'km-lobby-right', null, wrap);
      this.head = el('div', 'km-lobby-head', null, right);
      this.grid = el('div', 'km-lobby-grid', null, right);
      this.comp = el('p', 'km-comp', '', right);
      var row = el('div', 'tv-row km-lobby-btns', null, right);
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
    onShow: function () { A.look(); Gfx.scene('lobby'); this.paint(); },
    start: function () {
      if (!room || !G || !G.code) { TV.toast(L('Комната ещё не готова', 'The room isn\'t ready yet')); return; }
      if (startGame()) { TV.go('game'); }
    },
    paint: function () {
      var self = this;
      if (!G) { this.chip.textContent = L('Создаём комнату…', 'Creating the room…'); return; }
      this.chip.className = 'tv-chip km-hubchip' + (hubStatus === 'connected' ? ' is-ok' : ' is-down');
      this.chip.textContent = hubStatus === 'connected' ? L('Хаб на связи', 'Hub online') : (hubStatus === 'reconnecting' ? L('Переподключаемся…', 'Reconnecting…') : L('Хаб не отвечает', 'The hub isn\'t responding'));
      paintJoin(this);
      var list = present(), n = lobbyCount(), h = hostId(), why = canStart(n, A.cfg.mode), f0 = TV.focused(), fid = f0 && f0.getAttribute('data-id');
      TV.clear(this.head);
      el('div', 'tv-h2', n ? n + ' ' + K.plural(n, L('игрок', 'player'), L('игрока', 'players'), L('игроков', 'players')) : L('Пока никого', 'Nobody yet'), this.head);
      el('div', 'km-lobby-need', why || (A.cfg.mode === 'pair' ? L('Двое — играем в паре', 'Two of you — a couple game') : L('Вопросов в колоде: ', 'Questions in the deck: ') + A.questions()), this.head);
      TV.clear(this.grid);
      list.forEach(function (e) {
        var c = el('div', 'km-pchip' + (online(e.id) ? '' : ' is-offline') + (e.watch ? ' is-watch' : '') + (e.id === h ? ' is-host' : ''), null, self.grid);
        c.setAttribute('data-focus', '');
        c.setAttribute('data-id', 'p-' + e.id);
        var av = el('span', 'km-ava', e.id === h ? '★' : (e.watch ? '◎' : (e.name.charAt(0) || '?').toUpperCase()), c);
        av.style.background = e.watch ? '#6b5a52' : A.color(e.c);
        el('span', 'km-pchip-name', e.name, c);
        if (e.watch || e.id === h) { el('span', 'km-pchip-tag', e.watch ? L('зритель', 'watching') : L('ведущий', 'host'), c); }
        c.addEventListener('click', function () {
          TV.dialog({ title: e.name, text: L('Что сделать с игроком?', 'What should happen to this player?'),
                      buttons: [{ label: L('Ничего', 'Nothing'), primary: true },
                                { label: e.watch ? L('Пусть играет', 'Let them play') : L('Сделать зрителем', 'Make a spectator'), onPick: function () { e.watch = !e.watch; changed(); } },
                                { label: L('Исключить', 'Remove'), onPick: function () { kick(e.id); } }] });
        });
      });
      if (A.cfg.remote) {
        var rc = el('div', 'km-pchip is-remote', null, this.grid);
        var ra = el('span', 'km-ava', '▣', rc); ra.style.background = '#c9b8a6';
        el('span', 'km-pchip-name', nm(TV_ID), rc);
        el('span', 'km-pchip-tag', L('с пульта', 'on the remote'), rc);
      }
      if (!list.length) { el('p', 'tv-lead km-lobby-empty', L('Наведите камеру телефона на QR-код или откройте адрес и введите код комнаты.', 'Point your phone camera at the QR code, or open the address and enter the room code.'), this.grid); }
      this.comp.textContent = A.optsSummary() + (h ? ' · ' + L('ведущий: ', 'host: ') + nm(h) : '');
      this.bHost.hidden = !role;
      A.disable(this.bStart, !!why);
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
        TV.dialog({ title: L('Закрыть комнату?', 'Close the room?'), text: L('Телефоны отключатся, ответы этого вечера забудутся. Чтобы сыграть снова, все войдут по новому коду.', 'Phones will disconnect and tonight\'s answers are forgotten. To play again, everyone joins with a new code.'),
                    buttons: [{ label: L('Остаться', 'Stay'), primary: true }, { label: L('Закрыть', 'Close'), onPick: function () { closeRoom(); TV.back(); } }] });
        return true;
      }
      return false;
    }
  };
  TV.screen('lobby', LOBBY);

  /* ------------------------------------------------------------- the game */
  var KEYS = {
    ru: ['йцукенгшщзхъ', 'фывапролджэ', 'ячсмитьбюё'],
    en: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm-']
  };
  /* the biggest font that fits an answer on a card of width W (about 0.58 em a letter, up to 3 lines) */
  function wordSize(w, W, max) {
    var longest = String(w).split(/[\s-]+/).reduce(function (m, x) { return Math.max(m, x.length); }, 1), len = String(w).length, inner = W - 24;
    return Math.max(28, Math.min(max || Math.round(W * 0.2), Math.floor(inner / (Math.max(4, longest) * 0.6)), Math.floor(Math.sqrt(inner * inner * 0.75 / Math.max(1, len * 0.6 * 1.15)))));
  }
  /* hearts and sparks from a point of the field: fewer on weak TVs (kit gfx.js), none at «min» beyond three */
  function burst(parent, x, y, kind) {
    var n = [3, 7, 12][Gfx.q()], box = el('div', 'km-burst' + (kind ? ' is-' + kind : ''), null, parent);
    box.style.left = Math.round(x) + 'px'; box.style.top = Math.round(y) + 'px';
    for (var i = 0; i < n; i++) {
      var h = el('i', i % 3 === 2 ? 'km-spark' : 'km-heart', null, box), a = (i / n) * Math.PI * 2 + (i % 2 ? 0.3 : -0.2), d = 90 + (i % 4) * 34;
      h.style.setProperty('--dx', Math.round(Math.cos(a) * d) + 'px');
      h.style.setProperty('--dy', Math.round(Math.sin(a) * d - 40) + 'px');
      h.style.animationDelay = (i % 4) * 0.04 + 's';
    }
    TV.after(1500, function () { if (box.parentNode) { box.parentNode.removeChild(box); } });
  }

  var GAME = {
    render: function (root) {
      root.classList.add('km-game-screen');
      var ui = TV.layout(root, { title: A.title(), sub: '', hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('пауза и меню', 'pause and menu')]] });
      this.ui = ui;
      this.chip = el('div', 'tv-chip km-codechip', '', ui.right);
      var g = el('div', 'km-game', null, ui.body);
      this.gameEl = g;
      var top = el('div', 'km-top', null, g);
      this.qbox = el('div', 'km-qbox', null, top);
      this.kicker = el('div', 'km-kicker', '', this.qbox);
      this.qcard = el('div', 'km-qcard', null, this.qbox);
      this.qstamp = el('div', 'km-qstamp', '', this.qcard);
      this.qtext = el('div', 'km-qtext', '', this.qcard);
      this.qsub = el('div', 'km-qsub', '', this.qbox);
      this.aside = el('div', 'km-aside', null, top);
      this.field = el('div', 'km-field', null, g);
      this.banner = el('div', 'km-banner', null, g);
      var bottom = el('div', 'km-bottom', null, g);
      this.scores = el('div', 'km-scores', null, bottom);
      this.ctrl = el('div', 'tv-row km-ctrl', null, bottom);
      this.annEl = el('div', 'km-ann', null, root);
      this.reactEl = el('div', 'km-reacts', null, root);
      this.pauseEl = el('div', 'km-paused', null, root);
      el('div', 'km-paused-title', L('Пауза', 'Pause'), this.pauseEl);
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
      var f = TV.focused(), fid = f && f.getAttribute('data-id'), inPad = f && f.closest && f.closest('.km-pad');
      TV.clear(this.ctrl);
      for (var i = 0; i < list.length; i++) { this.ctrl.appendChild(TV.button(list[i][1], list[i][2], (i === 0 ? 'tv-btn--primary' : '') + ' tv-btn--small', { id: list[i][0] })); }
      if (TV.dialogOpen() || (inPad && document.body.contains(f))) { if (list.length) { this.firstId = list[0][0]; } return; }
      if (list.length && list[0][0] !== this.firstId && this.ctrl.firstChild) { this.firstId = list[0][0]; TV.focus(this.ctrl.firstChild, true); return; }
      if (!(fid && TV.focus('[data-id="' + fid + '"]', true)) && this.ctrl.firstChild) { TV.focus(this.ctrl.firstChild, true); }
    },
    paint: function () {
      if (!G || !G.started || !G.E) { return; }
      if (G.phase === 'end') { var c0 = TV.current(); if (c0 && c0.name === 'game') { TV.replace('final'); } return; }
      if (G.phase !== 'game') { return; }
      var self = this, s = G.step || {}, Ex = E();
      A.look({ calm: s.k === 'input', play: true });
      document.body.classList.toggle('km-busy', s.k === 'reveal' && !revealDone(s));   /* the garland rests while the cards flip */
      if (s.k !== 'reveal') { Gfx.scene('game'); }
      var rt = taskOf(TV_ID), pad = seated(TV_ID) && !G.paused && rt.kind !== 'wait';
      var compact = s.k === 'reveal' || s.k === 'guess' || pad;
      this.qbox.classList.toggle('is-compact', compact);
      this.gameEl.classList.toggle('is-compact', compact);
      this.chip.textContent = L('Код ', 'Code ') + (G.code || '') + (hostId() ? L(' · ведущий ', ' · host ') + nm(hostId()) : '');
      this.chip.classList.toggle('is-down', hubStatus !== 'connected');
      this.pauseEl.classList.toggle('is-on', !!G.paused);
      var sub = this.ui.header.querySelector('.tv-title-sub');
      if (sub) { sub.textContent = A.modeName(mode()) + ' · ' + roundLine(); }
      this.paintTop(s, Ex);
      this.paintField(s, Ex);
      this.paintScores(s, Ex);
      var l = [];
      if (s.k === 'intro') { l.push(['go', L('Начать сейчас', 'Start now'), function () { A.party.revealNow(); }]); }
      if (s.k === 'input' || s.k === 'guess') {
        l.push(['reveal', s.k === 'input' && mode() === 'who' ? L('К угадыванию', 'To the guessing') : L('Открыть ответы', 'Reveal now'), function () { A.party.revealNow(); }]);
        if (G.endsAt) { l.push(['more', L('+15 с', '+15 s'), function () { A.party.extend(15); }]); }
      }
      if (s.k === 'reveal') {
        if (revealDone(s)) {
          l.push(['next', nextLabel(), function () { A.party.next(); }]);
          if (judgeList(TV_ID).length) { l.push(['accept', L('Засчитать…', 'Accept…'), function () { self.acceptDialog(); }]); }
        } else { l.push(['next', L('Пропустить', 'Skip'), function () { A.party.next(); }]); }
      }
      l.push(['menu', L('Меню', 'Menu'), function () { self.menu(); }]);
      this.controls(l);
      this.paintAnn();
      this.tickPaint();
    },
    paintTop: function (s, Ex) {
      var qq = Q() || { t: '', cat: '' }, md = mode();
      this.kicker.textContent = roundLine() + ' · ' + A.catName(qq.cat);
      var key = s.n + '|' + qq.t + '|' + (Ex.hero || '');
      if (this.qKey !== key) {
        this.qKey = key;
        var lead = (md === 'crowd' || md === 'scale') && Ex.hero ? nm(Ex.hero) + ', ' : '';
        this.qtext.textContent = lead + (lead ? qq.t.charAt(0).toLowerCase() + qq.t.slice(1) : qq.t);
        var len = this.qtext.textContent.length;
        this.qtext.style.fontSize = (len > 70 ? 46 : (len > 50 ? 54 : (len > 34 ? 64 : 76))) + 'px';
        this.qstamp.textContent = A.catIcon(qq.cat) || '♥';
        this.qcard.classList.toggle('is-scale', !!qq.scale);
        if (s.k === 'intro') { this.qcard.classList.remove('is-in'); void this.qcard.offsetWidth; this.qcard.classList.add('is-in'); }
      }
      var subt = '';
      if (s.k === 'intro') {
        subt = md === 'pair' ? L('Ответьте о себе — и угадайте друг друга', 'Answer about yourselves — and guess each other')
          : (md === 'who' ? L('Ответьте о себе — анонимно', 'Answer about yourselves — anonymously') : L('Герой отвечает тайно, остальные угадывают', 'The hero answers in secret, the others guess'));
      } else if (s.k === 'input') {
        subt = md === 'scale' ? L('От 1 до 10: ', 'From 1 to 10: ') + (qq.scale ? qq.scale.lo + ' → ' + qq.scale.hi : '') : L('Пишите или выбирайте на телефонах', 'Type or pick on your phones');
      }
      this.qsub.textContent = subt;
      var a = this.aside, akey = [s.k, s.n, G.endsAt ? 1 : 0, md === 'pair' ? K.compat(Ex) : ''].join('|');
      if (this.asideKey === akey) { return; }
      this.asideKey = akey;
      TV.clear(a);
      this.tNum = null;
      if ((s.k === 'input' || s.k === 'guess') && G.endsAt) {
        var tb = el('div', 'km-timer', null, a);
        this.tNum = el('div', 'km-timer-num', '', tb);
        var tr = el('div', 'tv-progress tv-progress--thick km-timer-bar', null, tb);
        this.tBar = el('div', 'tv-progress-bar', null, tr);
      }
      if (md === 'pair' && Ex.played) {
        var pb = el('div', 'km-compat-mini', null, a);
        el('span', 'km-heart km-heart--static', null, pb);
        el('span', 'km-compat-v', K.compat(Ex) + '%', pb);
      }
    },
    fieldSize: function () { return { w: this.field.clientWidth || 1728, h: this.field.clientHeight || 470 }; },
    paintField: function (s, Ex) {
      var f = this.field, md = mode();
      var key = s.k + s.n + (s.k === 'reveal' ? '' : '|' + Ex.seats.join(',') + '|' + (Ex.hero || ''));
      if (this.fieldKey !== key) {
        if (!f.clientWidth) { var me = this; TV.after(60, function () { if (TV.current().name === 'game') { me.paint(); } }); return; }
        this.fieldKey = key;
        TV.clear(f);
        f.className = 'km-field is-' + s.k + ' is-' + md;
        this.cards = null; this.items = null; this.revKey = null; this.tok = null; this.padKey = null;
        if (s.k === 'reveal') { this.buildReveal(s, Ex); }
        else if (s.k === 'guess') { this.buildGuess(s, Ex); }
        else { this.buildTable(s, Ex); }
        this.padBox = el('div', 'km-padbox', null, f);
      }
      if (s.k === 'input' || s.k === 'intro' || s.k === 'guess') { this.paintTokens(s, Ex); }
      if (s.k === 'reveal') { this.layoutReveal(s, Ex); }
      this.paintPad(s, Ex);
    },
    /* intro / input: the hero's polaroid and the others' face-down cards; in the pair mode two polaroids and a heart */
    buildTable: function (s, Ex) {
      var f = this.field, md = mode(), self = this;
      this.tok = {};
      var wrap = el('div', 'km-table-wrap' + (md === 'pair' ? ' is-pair' : ''), null, f);
      if (md === 'crowd' || md === 'scale') {
        var hb = el('div', 'km-herobox', null, wrap);
        var hp = pola(hb, Ex.hero, 'km-pola--hero');
        el('div', 'km-ribbon', L('Герой раунда', 'Hero of the round'), hb);
        this.tok[Ex.hero] = { node: hp, state: el('div', 'km-tok-state', '', hb) };
      }
      var row = el('div', 'km-toks' + (Ex.seats.length > 6 ? ' is-many' : ''), null, wrap);
      Ex.seats.forEach(function (p, i) {
        if ((md === 'crowd' || md === 'scale') && p === Ex.hero) { return; }
        var t = el('div', 'km-tok', null, row);
        t.style.setProperty('--pc', colorOf(p));
        var pp = pola(t, p, 'km-pola--tok' + (md === 'pair' ? ' km-pola--big' : ''));
        pp.style.transform = 'rotate(' + ((i % 2 ? 1 : -1) * (2 + (i % 3))) + 'deg)';
        var st = el('div', 'km-tok-state', '', t);
        var ticks = md === 'pair' ? el('div', 'km-ticks', null, t) : null;
        if (ticks) { el('span', 'km-tick', L('о себе', 'about me'), ticks); el('span', 'km-tick', L('о партнёре', 'about you'), ticks); }
        self.tok[p] = { node: pp, state: st, ticks: ticks, wrap: t };
        if (md === 'pair' && i === 0) { el('div', 'km-heart km-heart--big', null, row); }
      });
    },
    paintTokens: function (s, Ex) {
      var self = this, md = mode();
      if (!this.tok) { return; }
      var key = Ex.seats.map(function (p) {
        var d = s.k === 'guess' ? (pickedAll(p) ? 2 : (s.pk && s.pk[p] || 0) ? 1 : 0) : ((s.done && s.done[p]) || 0) + (s.editing && s.editing[p] ? 'e' : '');
        return p + ':' + d + (online(p) ? '' : 'o');
      }).join(',') + s.k + (G.paused ? 'p' : '');
      if (this.tokKey === key) { return; }
      var before = this.tokDone || 0, doneN = 0;
      this.tokKey = key;
      Ex.seats.forEach(function (p) {
        var t = self.tok[p];
        if (!t) { return; }
        var done = s.k === 'guess' ? pickedAll(p) : (s.k === 'input' && hasAll(p));
        var d = (s.done && s.done[p]) || 0;
        if (done) { doneN++; }
        t.node.classList.toggle('is-done', !!done);
        (t.wrap || t.node).classList.toggle('is-offline', !online(p));
        if (t.ticks) { t.ticks.children[0].classList.toggle('is-on', d >= 1 && !(s.editing && s.editing[p])); t.ticks.children[1].classList.toggle('is-on', d >= 2 && !(s.editing && s.editing[p])); }
        var hero = (md === 'crowd' || md === 'scale') && p === Ex.hero;
        var own = hero || md === 'who' || (md === 'pair' && d < 1);          /* answering about themselves now */
        t.state.textContent = s.k === 'intro' ? (hero ? L('готовится', 'getting ready') : L('думает…', 'thinking…'))
          : (done ? L('готово ✓', 'done ✓') : (!online(p) ? L('нет связи', 'offline') : (s.k === 'guess' ? L('угадывает…', 'guessing…') : (own ? L('отвечает о себе…', 'answering…') : L('угадывает…', 'guessing…')))));
      });
      if (doneN > before && s.k !== 'intro') { A.cue('answer'); }
      this.tokDone = doneN;
    },
    /* who: the anonymous answers as postcards A, B, C… */
    buildGuess: function (s, Ex) {
      var f = this.field, self = this, cards = Ex.cards || [], sz = this.fieldSize();
      var n = cards.length, cols = n <= 4 ? n : Math.ceil(n / 2), W = Math.floor(Math.min(400, (sz.w - (cols - 1) * 28) / cols));
      var grid = el('div', 'km-postcards', null, f);
      grid.style.gridTemplateColumns = 'repeat(' + cols + ', ' + W + 'px)';
      this.cards = [];
      cards.forEach(function (a, i) {
        var c = el('div', 'km-post', null, grid);
        el('div', 'km-post-letter', String.fromCharCode(65 + i), c);
        var w = el('div', 'km-post-word', K.clean(MEM.me[a] || ''), c);
        w.style.fontSize = wordSize(K.clean(MEM.me[a] || ''), W, n > 4 ? 40 : 54) + 'px';
        c.style.transform = 'rotate(' + ((i % 2 ? 1.5 : -1.5)) + 'deg)';
        self.cards.push(c);
      });
      this.tok = {};
      var row = el('div', 'km-toks km-toks--small', null, f);
      Ex.seats.forEach(function (p) {
        var t = el('div', 'km-tok km-tok--row', null, row);
        var av = avatar(p, t);
        el('span', 'km-tok-name', nm(p), t);
        self.tok[p] = { node: av, state: el('span', 'km-tok-state', '', t), wrap: t };
      });
    },
    /* the reveal, built once per round: cards face down, flipped one by one by layoutReveal */
    buildReveal: function (s, Ex) {
      var f = this.field, md = mode(), r = s.r, self = this, sz = this.fieldSize();
      this.items = [];
      f.classList.add('is-instant');
      TV.after(60, function () { f.classList.remove('is-instant'); });
      if (r.void) {
        el('div', 'km-void', md === 'who' ? L('Слишком мало ответов — вопрос пропускаем', 'Too few answers — skipping this question') : nm(Ex.hero) + L(' не ответил(а) — вопрос пропускаем', ' didn\'t answer — skipping this question'), f);
        return;
      }
      function card(parent, who, text, cls, W, label) {
        var c = el('div', 'km-card ' + (cls || ''), null, parent);
        c.style.width = W + 'px'; c.style.height = Math.round(W * 1.12) + 'px';
        c.style.setProperty('--pc', colorOf(who));
        var inner = el('div', 'km-card-in', null, c);
        var back = el('div', 'km-face km-face--back', null, inner);
        el('div', 'km-back-mark', '?', back);
        var front = el('div', 'km-face km-face--front', null, inner);
        var has = text !== undefined && text !== null && String(text) !== '';
        var w = el('div', 'km-word', has ? String(text) : '—', front);
        w.style.fontSize = (has ? wordSize(String(text), W, Math.round(W * 0.22)) : 56) + 'px';
        if (!has) { c.classList.add('is-none'); }
        var cap = el('div', 'km-card-cap', null, c);
        avatar(who, cap, 'km-ava--s');
        el('span', 'km-card-name', label || nm(who), cap);
        c.badge = el('div', 'km-badge', '', c);
        c.pop = el('div', 'km-pop', '', c);
        return c;
      }
      if (md === 'crowd') {
        var row = el('div', 'km-rv-crowd', null, f);
        var guessers = Ex.seats.filter(function (p) { return p !== Ex.hero; }), n = guessers.length;
        var W = Math.floor(Math.min(290, (sz.w - 420 - (n - 1) * 20) / Math.max(1, n), (sz.h - 250) / 1.12));
        var hb = el('div', 'km-rv-hero', null, row);
        var hc = card(hb, Ex.hero, K.clean(MEM.me[Ex.hero]), 'is-hero', Math.min(Math.floor((sz.h - 230) / 1.12), Math.round(W * 1.2)), nm(Ex.hero) + L(' о себе', ' about self'));
        this.items.push({ node: hc, p: Ex.hero, hero: true });
        var gs = el('div', 'km-rv-guesses', null, row);
        guessers.forEach(function (p) { self.items.push({ node: card(gs, p, MEM.guess[p] === undefined ? '' : K.clean(MEM.guess[p]), '', W), p: p }); });
      } else if (md === 'pair') {
        var a = Ex.seats[0], b = Ex.seats[1], W2 = Math.floor(Math.min(280, (sz.h - 300) / 1.12, (sz.w - 260) / 4 - 24));
        var pr = el('div', 'km-rv-pair', null, f);
        [[a, b], [b, a]].forEach(function (x, i) {
          var col = el('div', 'km-rv-col', null, pr);
          el('div', 'km-rv-colhead', L('Про ', 'About ') + nm(x[0]), col);
          var cc = el('div', 'km-rv-colcards', null, col);
          self.items.push({ node: card(cc, x[0], MEM.me[x[0]] === undefined ? '' : K.clean(MEM.me[x[0]]), 'is-hero', W2, nm(x[0])), p: x[0], own: true });
          self.items.push({ node: card(cc, x[1], MEM.guess[x[1]] === undefined ? '' : K.clean(MEM.guess[x[1]]), '', W2, nm(x[1]) + L(' думает', ' thinks')), p: x[1] });
          if (!i) { var mid = el('div', 'km-rv-mid', null, pr); self.heartEl = el('div', 'km-heart km-heart--big', null, mid); self.pctEl = el('div', 'km-rv-pct', '', mid); }
        });
      } else if (md === 'who') {
        var cards = Ex.cards || [], cols = cards.length <= 4 ? cards.length : Math.ceil(cards.length / 2);
        var W3 = Math.floor(Math.min(400, (sz.w - (cols - 1) * 28) / cols));
        var grid = el('div', 'km-postcards is-reveal', null, f);
        grid.style.gridTemplateColumns = 'repeat(' + cols + ', ' + W3 + 'px)';
        cards.forEach(function (au, i) {
          var c = el('div', 'km-post', null, grid);
          el('div', 'km-post-letter', String.fromCharCode(65 + i), c);
          var w = el('div', 'km-post-word', K.clean(MEM.me[au] || ''), c);
          w.style.fontSize = wordSize(K.clean(MEM.me[au] || ''), W3, cards.length > 4 ? 40 : 54) + 'px';
          var stamp = el('div', 'km-post-author', null, c);
          avatar(au, stamp, 'km-ava--m');
          el('span', 'km-post-name', nm(au), stamp);
          c.guessRow = el('div', 'km-post-guess', null, c);
          self.items.push({ node: c, p: au, card: i });
        });
      } else if (md === 'scale') {
        var ruler = el('div', 'km-ruler', null, f);
        this.rulerEl = ruler;
        var track = el('div', 'km-ruler-track', null, ruler);
        for (var v = K.SCALE[0]; v <= K.SCALE[1]; v++) { var tk = el('div', 'km-ruler-tick', String(v), track); tk.setAttribute('data-v', v); }
        var qq = Q();
        el('div', 'km-ruler-end is-lo', qq && qq.scale ? qq.scale.lo : '', ruler);
        el('div', 'km-ruler-end is-hi', qq && qq.scale ? qq.scale.hi : '', ruler);
        var tw = Math.min(1300, sz.w - 440), cell = tw / 10;
        track.style.width = tw + 'px';
        var hv = r.scale.hero, hp = el('div', 'km-pin km-pin--hero', null, track);
        hp.style.left = Math.round((hv - 0.5) * cell) + 'px';
        el('div', 'km-heart km-heart--pin', null, hp);
        el('div', 'km-pin-label', nm(Ex.hero) + ': ' + hv, hp);
        this.items.push({ node: hp, p: Ex.hero, hero: true });
        var stack = {};
        Ex.seats.forEach(function (p) {
          if (p === Ex.hero || r.scale.d[p] === undefined) { return; }
          var gv = hv + r.scale.d[p], k = stack[gv] = (stack[gv] || 0) + 1;
          var pin = el('div', 'km-pin', null, track);
          pin.style.left = Math.round((gv - 0.5) * cell) + 'px';
          pin.style.bottom = (96 + (k - 1) * 66) + 'px';
          avatar(p, pin, 'km-ava--m');
          pin.pop = el('div', 'km-pop', '', pin);
          self.items.push({ node: pin, p: p });
        });
      }
      this.quiet = true;
    },
    layoutReveal: function (s, Ex) {
      var items = this.items, self = this, r = s.r, md = mode();
      if (!items) { return; }
      var t = now() - s.t0 + (s.done ? 1e6 : 0);
      items.forEach(function (it, i) {
        var on = t >= FLIP_AT + i * s.every;
        if (on && !it.node.classList.contains('is-flip')) { it.node.classList.add('is-flip'); if (!self.quiet) { A.cue('flip'); } }
      });
      var matched = t >= s.matchAt, rkey = (matched ? 'm' : 'f') + (s.rev || 0);
      if (this.revKey === rkey) { if (matched) { this.paintBanner(s, Ex); } this.quiet = false; return; }
      var first = this.revKey === null, revChanged = this.revKey && this.lastRev !== (s.rev || 0);
      this.revKey = rkey; this.lastRev = s.rev || 0;
      if (matched && !r.void) {
        var any = false, f = this.field, fr = f.getBoundingClientRect();
        items.forEach(function (it) {
          var p = it.p, n = it.node, ok, near = false, pts = 0;
          if (md === 'who') {
            var c = r.cards[it.card];
            TV.clear(n.guessRow);
            c.right.forEach(function (g) { var a = avatar(g, n.guessRow, 'km-ava--s is-right'); a.title = nm(g); });
            c.wrong.forEach(function (g) { var a = avatar(g, n.guessRow, 'km-ava--s is-wrong'); a.title = nm(g); });
            ok = c.right.length > 0;
          } else if (it.hero || it.own) {
            ok = md === 'pair' ? r.ok[K.other(Ex, p)] : r.pairs.some(function (x) { return x[2]; });
          } else {
            ok = !!r.ok[p]; near = r.res[p] === 'near' && !ok; pts = r.pts[p] || 0;
          }
          var was = n.classList.contains('is-match');
          n.classList.toggle('is-match', !!ok);
          n.classList.toggle('is-near', near);
          n.classList.toggle('is-acc', !!(MEM.acc[p] && ok));
          if (n.badge) { n.badge.textContent = near ? '≈' : (MEM.acc[p] && ok ? '✓' : ''); }
          if (n.pop) { n.pop.textContent = pts ? '+' + pts : ''; n.classList.toggle('has-pop', !!pts); }
          if (ok && !it.hero && !it.own && (!was || first) && !(first && self.quiet && s.done)) {
            any = true;
            var b = n.getBoundingClientRect();
            burst(f, b.left - fr.left + b.width / 2, b.top - fr.top + b.height / 3, md === 'scale' && r.scale && r.scale.d[p] !== 0 ? 'small' : '');
          }
        });
        if (md === 'pair' && this.pctEl) { this.pctEl.textContent = K.compat(Ex, r) + '%'; this.heartEl.classList.toggle('is-beat', r.ok[Ex.seats[0]] && r.ok[Ex.seats[1]]); }
        if (!first || revChanged) { A.cue(any ? 'match' : (r.near.length ? 'near' : 'miss')); }
        this.paintBanner(s, Ex);
        this.paintScores(s, Ex, true);
      } else if (!matched) { this.banner.className = 'km-banner'; TV.clear(this.banner); }
      this.quiet = false;
    },
    paintBanner: function (s, Ex) {
      var b = this.banner, r = s.r, md = mode();
      var nv0 = !hostOn() && revealDone(s) ? nextState() : null;
      var bkey = [s.n, s.rev || 0, nv0 ? nv0.votes + '/' + nv0.need : '', hostOn() || '', revealDone(s) ? 1 : 0].join('|');
      if (this.bannerKey === bkey && b.firstChild) { return; }
      this.bannerKey = bkey;
      TV.clear(b);
      var cls = 'km-banner is-on', big = '', small = '', right = 0, tries = 0;
      r.pairs.forEach(function (x) { if (x[3]) { tries++; if (x[2]) { right++; } } });
      if (r.void) { cls += ' km-bn-miss'; big = L('Вопрос пропущен', 'Question skipped'); }
      else if (md === 'crowd') {
        big = right ? (right === tries && tries > 1 ? L('Все знают ', 'Everyone knows ') + nm(Ex.hero) + '!' : L('Угадали: ', 'Guessed: ') + right + L(' из ', ' of ') + tries) : L('Никто не угадал — вот это загадка!', 'Nobody got it — what a mystery!');
        cls += right ? ' km-bn-good' : ' km-bn-miss';
        if (r.near.length) { small = L('≈ близкие ответы: решает ', '≈ close answers: up to ') + (Ex.hero === TV_ID ? L('пульт', 'the remote') : nm(Ex.hero)); }
      } else if (md === 'pair') {
        var both = r.ok[Ex.seats[0]] && r.ok[Ex.seats[1]];
        big = both ? L('Угадали друг друга!', 'You guessed each other!') : (right ? L('Один угадал', 'One of you got it') : L('Мимо — зато теперь знаете', 'Missed — but now you know'));
        cls += right ? ' km-bn-good' : ' km-bn-miss';
        small = (r.same ? L('Вкусы совпали ♥ · ', 'Same taste ♥ · ') : '') + L('совместимость ', 'compatibility ') + K.compat(Ex, r) + '%';
        if (r.near.length) { small += L(' · ≈ решает тот, о ком вопрос', ' · ≈ up to the one it\'s about'); }
      } else if (md === 'who') {
        big = L('Авторов угадано: ', 'Authors guessed: ') + right + L(' из ', ' of ') + tries;
        cls += right ? ' km-bn-good' : ' km-bn-miss';
        var hidden = (r.cards || []).filter(function (c) { return !c.right.length && c.wrong.length; }).map(function (c) { return nm(c.a); });
        if (hidden.length) { small = L('Никто не узнал: ', 'Nobody recognised: ') + hidden.join(', '); }
      } else if (md === 'scale') {
        var exact = Ex.seats.filter(function (p) { return r.scale.d[p] === 0; });
        big = nm(Ex.hero) + ': ' + r.scale.hero + L(' из 10', ' of 10');
        cls += exact.length ? ' km-bn-good' : '';
        small = exact.length ? L('В точку: ', 'Spot on: ') + exact.map(nm).join(', ') : L('Точно никто не угадал', 'Nobody got it exactly');
      }
      b.className = cls;
      el('div', 'km-banner-big', big, b);
      if (small) { el('div', 'km-banner-small', small, b); }
      var nv = !hostOn() && revealDone(s) ? nextState() : null;
      if (nv && nv.votes) { el('div', 'km-next-badge', L('«Дальше» с телефонов: ', '“Next” from phones: ') + nv.votes + L(' из ', ' of ') + nv.need, b); }
    },
    paintScores: function (s, Ex, withRound) {
      var box = this.scores, r = s.k === 'reveal' ? s.r : null, show = withRound || (s.k === 'reveal' && now() - s.t0 >= s.matchAt);
      var md = mode();
      var list = Ex.seats.map(function (p) { return { p: p, v: (Ex.scores[p] || 0) + (show && r ? (r.pts[p] || 0) : 0) }; });
      var key = JSON.stringify(list) + md + (hostId() || '') + (Ex.hero || '') + (show && r && md === 'pair' ? K.compat(Ex, r) : '');
      if (this.scoreKey === key) { return; }
      this.scoreKey = key;
      TV.clear(box);
      box.classList.toggle('is-many', list.length > 5);
      if (md === 'pair') {
        var pc = el('div', 'km-score km-score--pair', null, box);
        Ex.seats.forEach(function (p) { avatar(p, pc); });
        el('span', 'km-score-name', Ex.seats.map(nm).join(' + '), pc);
        el('b', 'km-score-v', K.compat(Ex, show ? r : null) + '%', pc);
        return;
      }
      var best = Math.max.apply(null, list.map(function (x) { return x.v; }).concat([0]));
      list.forEach(function (x) {
        var c = el('div', 'km-score' + (x.v && x.v === best ? ' is-lead' : '') + (online(x.p) ? '' : ' is-offline') + (x.p === Ex.hero ? ' is-hero' : ''), null, box);
        avatar(x.p, c);
        el('span', 'km-score-name', (x.p === hostId() ? '★ ' : '') + nm(x.p), c);
        el('b', 'km-score-v', String(x.v), c);
      });
    },
    /* the remote player's panel: options, a keyboard (letters hidden), the numbers 1–10, or the names */
    paintPad: function (s, Ex) {
      var box = this.padBox, self = this;
      if (!box) { return; }
      var t = seated(TV_ID) && !G.paused && (s.k === 'input' || s.k === 'guess') ? taskOf(TV_ID) : { kind: 'wait' };
      var answered = seated(TV_ID) && s.k === 'input' && hasAll(TV_ID) && !G.paused;
      var key = t.kind + '|' + (t.slot || '') + '|' + (t.card === undefined ? '' : t.card) + '|' + (G.remoteOwn ? 'k' : '') + '|' + (answered ? 'a' : '') + s.n;
      if (this.padKey === key) { if (this.kbField) { this.kbField.textContent = (G.remoteDraft || '').replace(/[^ ]/g, '•') || ' '; } return; }
      this.padKey = key;
      TV.clear(box);
      this.kbField = null;
      box.className = 'km-padbox' + (t.kind !== 'wait' || answered ? ' is-on' : '');
      this.field.classList.toggle('has-pad', t.kind !== 'wait');
      if (answered) {
        var d = el('div', 'km-pad-done', null, box);
        el('span', '', L('Пульт ответил ✓', 'The remote has answered ✓'), d);
        d.appendChild(TV.button(L('Изменить', 'Change'), function () { A.party.remote('edit'); }, 'tv-btn--small', { id: 'kb-edit' }));
        return;
      }
      if (t.kind === 'wait') { return; }
      var pad = el('div', 'km-pad', null, box);
      el('div', 'km-pad-who', L('Пульт: ', 'Remote: ') + t.title, pad);
      var first = null;
      function key0(id, label, fn, cls) {
        var k = el('div', 'tv-key km-key' + (cls ? ' ' + cls : ''), label, null);
        k.setAttribute('data-focus', ''); k.setAttribute('data-id', id); k.setAttribute('data-silent', '');
        k.addEventListener('click', fn);
        if (!first) { first = k; }
        return k;
      }
      if (t.kind === 'pick') {
        el('div', 'km-pad-q', t.text, pad);
        var nr = el('div', 'km-kb-row', null, pad);
        t.names.forEach(function (p) { nr.appendChild(key0('kb-p-' + p, nm(p), function () { A.party.remote('pick', p); }, 'tv-key--wide')); });
      } else if (t.kind === 'scale') {
        var sr = el('div', 'km-kb-row', null, pad);
        for (var v = 1; v <= 10; v++) { (function (n) { sr.appendChild(key0('kb-n' + n, String(n), function () { A.party.remote('answer', n); })); })(v); }
        el('div', 'km-pad-note', t.slot === 'me' ? L('Число не видно никому — пусть остальные не смотрят на пульт', 'Look away, everyone — the remote is choosing') : (t.lo + ' → ' + t.hi), pad);
      } else if (t.opts && !G.remoteOwn) {
        var orow = el('div', 'km-kb-row km-kb-row--wrap', null, pad);
        t.opts.forEach(function (o, i) { orow.appendChild(key0('kb-o' + i, o, function () { A.party.remote('answer', o); }, 'tv-key--wide km-key--opt')); });
        orow.appendChild(key0('kb-own', L('✎ Своё', '✎ My own'), function () { G.remoteOwn = true; self.paint(); }, 'tv-key--wide km-key--opt'));
      } else {
        var head = el('div', 'km-kb-head', null, pad);
        this.kbField = el('span', 'km-kb-field', '', head);
        var rows = KEYS[LANG === 'en' ? 'en' : 'ru'];
        rows.forEach(function (rw) {
          var row = el('div', 'km-kb-row', null, pad);
          rw.split('').forEach(function (ch) { row.appendChild(key0('kb-' + ch, ch.toUpperCase(), function () { self.type(ch); })); });
        });
        var last = el('div', 'km-kb-row', null, pad);
        [['sp', L('Пробел', 'Space'), ' '], ['bs', '⌫', '⌫'], ['ok', L('Готово', 'Done'), 'OK']].forEach(function (b) {
          last.appendChild(key0('kb-' + b[0], b[1], function () { self.type(b[2]); }, 'tv-key--wide'));
        });
        this.kbField.textContent = (G.remoteDraft || '').replace(/[^ ]/g, '•') || ' ';
      }
      if (first && !TV.dialogOpen()) { TV.focus(first, true); }
    },
    type: function (ch) {
      if (!G || !G.step || G.step.k !== 'input') { return; }
      if (ch === 'OK') { if (!A.party.remote('answer', G.remoteDraft || '')) { TV.sfx('bad'); } return; }
      if (ch === '⌫') { G.remoteDraft = (G.remoteDraft || '').slice(0, -1); }
      else if ((G.remoteDraft || '').length < K.MAXLEN) { G.remoteDraft = (G.remoteDraft || '') + ch; }
      A.cue('key');
      if (this.kbField) { this.kbField.textContent = G.remoteDraft.replace(/[^ ]/g, '•') || ' '; }
    },
    paintAnn: function () {
      var a = G.ann, show = a && a.until > now();
      this.annEl.classList.toggle('is-on', !!show);
      if (show && this.annEl.n !== a.n) {
        this.annEl.n = a.n;
        TV.clear(this.annEl);
        el('div', 'km-ann-title', a.title, this.annEl);
        if (a.text) { el('div', 'km-ann-text', a.text, this.annEl); }
      }
    },
    paintReacts: function () {
      if (!this.reactEl || !this.reactEl.parentNode) { return; }
      var t = now(), live = reacts.filter(function (r) { return t - r.at < 3500; }), self = this;
      if (live.length === (this.reactN || 0) && live.length === 0) { return; }
      this.reactN = live.length;
      TV.clear(this.reactEl);
      live.forEach(function (r) {
        var b = el('div', 'km-react', [el('b', '', r.text), ' ' + r.who], self.reactEl);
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
        if (revealDone(s) && (document.body.classList.contains('km-busy') || (this.ctrlKey && this.ctrlKey.indexOf('|' + L('Пропустить', 'Skip')) >= 0))) { this.paint(); }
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
    acceptDialog: function () {
      var s = G.step, self = this;
      if (!s || s.k !== 'reveal') { return; }
      var list = judgeList(TV_ID).slice(0, 8);
      TV.dialog({ title: L('Засчитать ответ?', 'Accept an answer?'), text: L('Решает герой; пульт — если у героя нет телефона или он не отвечает.', 'The hero decides; the remote does when the hero has no phone or doesn\'t answer.'),
        buttons: list.map(function (j) {
          return { label: (j.acc ? L('↺ Не засчитывать: ', '↺ Take back: ') : (j.near ? '≈ ' : '')) + q(MEM.guess[j.g]) + ' — ' + nm(j.g), onPick: function () { A.party.accept(j.g, !j.acc); TV.after(30, function () { self.paint(); }); } };
        }).concat([{ label: L('Отмена', 'Cancel') }]) });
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
                    buttons: [{ label: L('Нет', 'No'), primary: true, onPick: function () { if (!wasPaused) { A.party.resume(); } } }, { label: L('Да', 'Yes'), onPick: function () { endNow(); } }] });
      } });
      btns.push({ label: L('Выйти в меню', 'To the menu'), onPick: function () { TV.home(); } });
      TV.dialog({ title: L('Пауза', 'Pause'), text: L('Партию можно продолжить и после выхода в меню.', 'You can continue the game after going to the menu.'), buttons: btns,
                  onClose: function () { if (!wasPaused) { A.party.resume(); } } });
    },
    onKey: function (key, ev) {
      if (key === TV.KEY.BACK) { this.menu(); return true; }
      if (key === TV.KEY.PLAYPAUSE || key === TV.KEY.PAUSE || key === TV.KEY.PLAY) { if (G.paused) { A.party.resume(); } else { A.party.pause(); } return true; }
      if (this.kbField && ev && ev.key && ev.key.length === 1 && /[a-zа-яё0-9\- ]/i.test(ev.key)) { this.type(ev.key.toLowerCase()); return true; }
      return false;
    }
  };
  TV.screen('game', GAME);
  Gfx.onChange(function () { var c = TV.current(); if (c && c.name === 'game' && G && G.started) { GAME.fieldKey = null; GAME.paint(); } });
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
      var grid = el('div', 'km-kick tv-mt-2', null, ui.body);
      var list = G && G.E ? phoneSeats() : [];
      list.forEach(function (id, i) {
        var c = el('div', 'km-pchip', null, grid);
        c.setAttribute('data-focus', '');
        c.setAttribute('data-id', 'k-' + i);
        if (!i) { c.setAttribute('data-autofocus', ''); }
        avatar(id, c);
        el('span', 'km-pchip-name', nm(id), c);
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
      var self = this, Ex = E(), w = G.winners || [], md = Ex.opts.mode;
      root.classList.add('km-final-screen');
      var ui = TV.layout(root, { title: A.title(), sub: L('Итоги', 'Results'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var wrap = el('div', 'km-final', null, ui.body);
      var lft = el('div', 'km-final-left', null, wrap);
      var ban = el('div', 'km-winner tv-anim-pop', null, lft);
      if (md === 'pair') {
        var pct = G.compat || 0, v = K.verdict(pct, LANG);
        var hearts = el('div', 'km-final-pair', null, ban);
        pola(hearts, Ex.seats[0], 'km-pola--final', nm(Ex.seats[0])).style.transform = 'rotate(-6deg)';
        var mid = el('div', 'km-final-heart', null, hearts);
        el('div', 'km-heart km-heart--big is-beat', null, mid);
        el('div', 'km-final-pct', pct + '%', mid);
        pola(hearts, Ex.seats[1], 'km-pola--final', nm(Ex.seats[1])).style.transform = 'rotate(5deg)';
        el('div', 'tv-eyebrow', L('Совместимость', 'Compatibility'), ban);
        el('div', 'km-winner-name', v.title, ban);
        el('div', 'km-winner-sub', v.text, ban);
      } else {
        el('div', 'tv-eyebrow', w.length > 1 ? L('Лучше всех знают друг друга', 'They know everyone best') : L('Лучше всех знает компанию', 'Knows everyone best'), ban);
        el('div', 'km-winner-name', w.length ? w.map(nm).join(' · ') : L('Без победителя', 'No winner'), ban);
        var top = K.standings(Ex)[0];
        el('div', 'km-winner-sub', L('Партия ', 'Game ') + G.games + ' · ' + A.modeName(md) + (top ? L(' · очков: ', ' · points: ') + top.score : ''), ban);
      }
      var aw = el('div', 'km-awards', null, lft);
      (G.awards || []).forEach(function (a, i) {
        if (md === 'pair' && a.id !== 'knows') { return; }
        var c = el('div', 'km-award', null, aw);
        c.style.transform = 'rotate(' + (i % 2 ? 1.5 : -1.5) + 'deg)';
        avatar(a.p, c, 'km-ava--m');
        var tx = el('div', 'km-award-text', null, c);
        el('div', 'km-award-title', awardTitle(a), tx);
        el('div', 'km-award-sub', awardText(a), tx);
      });
      var row = el('div', 'tv-row km-final-btns', null, lft);
      row.appendChild(TV.button(L('Ещё партия', 'Play again'), function () { A.party.backToLobby(); TV.home(); TV.go('lobby'); }, 'tv-btn--primary', { id: 'again', autofocus: true }));
      row.appendChild(TV.button(L('В меню', 'Menu'), function () { self.leave(); }, '', { id: 'menu' }));
      var nv = room && present().length && room.voteButtons ? room.voteButtons([row.children[0], row.children[1]], { key: 'final' + G.games + ':' + Date.now() }) : null;
      if (nv) { el('div', 'km-vote', [nv.badge()], lft); }
      var right = el('div', 'km-panel km-final-right', null, wrap);
      el('div', 'tv-eyebrow', L('Счёт партии и вечера', 'This game and tonight'), right);
      var head = el('div', 'km-frow km-frow--head', null, right);
      el('span', 'km-fcell km-fname', L('Игрок', 'Player'), head);
      el('span', 'km-fcell', L('Очки', 'Points'), head);
      el('span', 'km-fcell', L('Угадал', 'Guessed'), head);
      el('span', 'km-fcell', L('Узнали', 'Known'), head);
      el('span', 'km-fcell', L('Вечер', 'Tonight'), head);
      K.standings(Ex).forEach(function (x, i) {
        var r = el('div', 'km-frow' + (w.indexOf(x.p) >= 0 ? ' is-won' : ''), null, right);
        r.setAttribute('data-focus', ''); r.setAttribute('data-id', 'f-' + i);
        var nmc = el('span', 'km-fcell km-fname', null, r);
        avatar(x.p, nmc);
        el('span', '', (w.indexOf(x.p) >= 0 ? '★ ' : '') + nm(x.p), nmc);
        el('span', 'km-fcell', String(x.score), r);
        el('span', 'km-fcell', x.gr + '/' + x.gt, r);
        el('span', 'km-fcell', x.ht ? Math.round(100 * x.hr / x.ht) + '%' : '—', r);
        el('span', 'km-fcell', String(G.tonight[x.p] || 0), r);
      });
      el('div', 'km-final-note', L('«Угадал» — верных догадок, «Узнали» — как часто угадывали тебя. Ответы этого вечера нигде не сохранены. ', '“Guessed”: right guesses; “Known”: how often others guessed you. Tonight\'s answers are not kept anywhere. ') + (G.hist.length > 1 ? L('Партий за вечер: ', 'Games tonight: ') + G.hist.length + '.' : ''), right);
    },
    onShow: function () { A.look({ hero: true }); Gfx.scene('final'); },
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
