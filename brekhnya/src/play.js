/* «Брехня» — the game with phones: room on the party hub, lobby, questions (rubric pick, lies typed on the phones,
   vote, likes), the reveal one answer at a time, scores, the final front page.
   The truth lives only in G.Q.options (memory + TV.store) with truth:true; nothing drawn or sent before the reveal
   tells it apart from the lies: every answer is printed in one style and carries a random id. */
(function () {
  'use strict';
  var B = Brek;
  var el = TV.el;

  var room = null, info = null, G = null, listener = null, hubStatus = 'connected', resumedRoom = false;
  var cur = {};                                  /* player id -> {id, kind} of the view the TV sent last */
  var PAGE = Math.random().toString(36).slice(2, 5);   /* new view ids after a TV restart never collide with old ones */
  var PALETTE = ['blue', 'red', 'yellow', 'green', 'purple', 'orange', 'teal', 'pink', 'gray'];
  var LETTERS = '123456789';

  function fresh(code) {
    return { code: code, phase: 'lobby', players: {}, order: [], fest: B.mode === 'fest', started: false, plan: [], qi: -1,
             used: [], Q: null, paused: false, length: B.cfg.length };
  }
  function save() { if (G) { TV.store.set('party', G); } }
  function call(name, a, b) { if (listener && listener[name]) { listener[name](a, b); } }

  B.party = {
    state: function () { return G; },
    room: function () { return room; },
    inGame: function () { return !!(G && G.started && G.phase !== 'lobby' && G.phase !== 'final'); },
    resumable: function () {
      var g = TV.store.get('party', null);
      return g && g.started && g.phase !== 'lobby' && g.phase !== 'final' && g.plan ? g : null;
    },
    PALETTE: PALETTE,
    LETTERS: LETTERS
  };

  /* ---------------------------------------------------------------- players */
  function entries() {
    var out = [], i, e;
    if (!G) { return out; }
    for (i = 0; i < G.order.length; i++) { e = G.players[G.order[i]]; if (e) { out.push(e); } }
    return out;
  }
  function present() { return entries().filter(function (e) { return !e.gone; }); }
  function online(id) { var p = room && room.player(id); return !!(p && p.online); }
  function name(id) { return G && G.players[id] ? G.players[id].name : 'Редакция'; }
  function ensure(hp) {
    var e = G.players[hp.id];
    if (!e) { e = G.players[hp.id] = { id: hp.id, name: hp.name, score: 0, gone: false, fooled: 0, found: 0, likes: 0 }; G.order.push(hp.id); }
    e.name = hp.name;
    e.gone = false;
    return e;
  }
  function drop(id) { delete G.players[id]; var i = G.order.indexOf(id); if (i >= 0) { G.order.splice(i, 1); } }
  function inQ(id) { return !!(G && G.Q && G.Q.roster.indexOf(id) >= 0 && G.players[id] && !G.players[id].gone); }
  function standings() {
    return present().slice().sort(function (a, b) { return b.score - a.score || G.order.indexOf(a.id) - G.order.indexOf(b.id); });
  }
  function placeOf(id) { var r = standings(); for (var i = 0; i < r.length; i++) { if (r[i].id === id) { return i + 1; } } return r.length; }
  B.party.standings = standings;
  B.party.name = name;
  B.party.online = online;

  /* ------------------------------------------------------------ phone views */
  function title() { return G && G.fest ? 'Новогодняя брехня' : 'Брехня'; }
  function header() { return 'Вопрос ' + G.Q.n + ' из ' + G.plan.length; }
  function scoreText(id) { return B.fmt(G.players[id] ? G.players[id].score : 0) + ' очк.'; }
  function secsLeft() { return Math.max(5, Math.round((G.Q.endsAt - Date.now()) / 1000)); }
  function put(id, view, kind) {
    var Q = G.Q;
    Q.seq = (Q.seq || 0) + 1;
    view.id = 'q' + Q.n + '-' + kind + '-' + Q.seq + '-' + PAGE;
    view.header = header();
    view.score = scoreText(id);
    cur[id] = { id: view.id, kind: kind };
    if (room) { room.send(id, view); }
  }
  function lobbyView() {
    return { type: 'lobby', header: title(), text: 'Ждём остальных. Когда все соберутся, ведущий начнёт с телевизора. Готовь фантазию!' };
  }
  function waitView(full) {
    return { type: 'message', header: title(), icon: '…', title: full ? 'Мест нет' : 'Вопрос уже идёт',
             text: full ? 'В «Брехню» играют до ' + B.MAX_PLAYERS + ' человек. Смотри на экран и болей за своих!' :
                          'Ты в игре со следующего вопроса. Пока смотри на экран — и не верь всему, что пишут.' };
  }
  function optionColor(oid) {
    var o = G.Q.options || [];
    for (var i = 0; i < o.length; i++) { if (o[i].oid === oid) { return PALETTE[i % PALETTE.length]; } }
    return 'gray';
  }
  function optionLabel(oid) {
    var o = G.Q.options || [];
    for (var i = 0; i < o.length; i++) { if (o[i].oid === oid) { return LETTERS.charAt(i) + ' · ' + o[i].text; } }
    return '?';
  }
  function slotOf(id) {
    var o = G.Q.options || [];
    for (var i = 0; i < o.length; i++) { if (o[i].slot === id) { return o[i]; } }
    return null;
  }

  function sendPick(id) {
    var Q = G.Q;
    if (id === Q.chooser) {
      put(id, { type: 'choice', title: 'Выбирай рубрику', text: 'Из какой рубрики будет следующая сенсация?',
                options: Q.offer.map(function (c, i) { return { id: 'C:' + c, text: B.catName[c], color: ['yellow', 'red', 'blue'][i % 3] }; }),
                timer: { seconds: secsLeft() } }, 'pick');
    } else {
      put(id, { type: 'message', icon: '…', title: name(Q.chooser) + ' выбирает рубрику', text: 'Сейчас на экране появится сенсация. Готовься врать!' }, 'pickw');
    }
  }
  function sendWrite(id, note, text) {
    var it = B.byId[G.Q.item];
    put(id, { type: 'text', title: note || 'Соври убедительно', text: (text ? text + '\n' : '') + B.phoneQ(it.q), max: B.MAX_LIE,
              placeholder: 'Твоя брехня', button: 'Сдать в номер', timer: { seconds: secsLeft() } }, 'write');
  }
  function sendWritten(id) {
    put(id, { type: 'message', state: 'good', icon: '✓', title: 'Сдано в номер',
              text: '«' + G.Q.lies[id] + '»\nЖдём остальных. Смотри на экран.' }, 'written');
  }
  function sendVote(id) {
    var Q = G.Q, it = B.byId[Q.item], list = B.optionsFor(Q.options, id), slot = slotOf(id);
    put(id, { type: 'choice', title: slot ? 'Время вышло — за тебя соврала редакция. Где правда?' : 'Где правда?', text: B.phoneQ(it.q),
              options: list.map(function (o) { return { id: o.oid, text: o.text, color: optionColor(o.oid) }; }),
              timer: { seconds: secsLeft() } }, 'vote');
  }
  function sendLike(id) {
    var Q = G.Q, list = B.optionsFor(Q.options, id).filter(function (o) { return o.oid !== Q.votes[id]; });
    var opts = list.slice(0, 7).map(function (o) { return { id: o.oid, text: o.text, color: optionColor(o.oid) }; });
    opts.push({ id: 'none', text: 'Без лайка', color: 'gray' });
    put(id, { type: 'choice', title: 'Голос принят! А теперь лайк', text: 'Какая брехня самая смешная? Автору +100.',
              options: opts, timer: { seconds: secsLeft() } }, 'like');
  }
  function sendVoted(id) {
    put(id, { type: 'message', icon: '✓', title: 'Голос принят', text: 'Ждём остальных. Сейчас узнаем, кто врал!' }, 'voted');
  }
  function sendRevealWait(id) {
    put(id, { type: 'message', icon: '!', title: 'Разоблачение', text: 'Смотри на экран: кто врал, кто купился и где правда.' }, 'rv');
  }
  function sendResult(id) {
    var Q = G.Q, r = Q.result, g = r.gains[id] || 0, parts = r.parts[id] || { truth: 0, fool: 0, like: 0 }, lines = [];
    if (!inQ(id) && Q.roster.indexOf(id) < 0) { put(id, waitView(false), 'res'); return; }
    if (parts.truth) { lines.push('Правда найдена: +' + B.fmt(parts.truth)); }
    if (r.fooled[id]) { lines.push('Тебе поверили: ' + r.fooled[id].map(name).join(', ') + ' (+' + B.fmt(parts.fool) + ')'); }
    if (parts.like) { lines.push('Лайки: ' + parts.like / B.POINTS.like + ' (+' + parts.like + ')'); }
    var picked = Q.votes[id] ? B.optByOid(Q.options, Q.votes[id]) : null;
    if (picked && !picked.truth) { lines.push('Тебя обманул' + (picked.by ? ': ' + name(picked.by) : 'а редакция')); }
    if (!Q.votes[id]) { lines.push('Голоса не было'); }
    lines.push(placeOf(id) + '-е место · ' + B.fmt(G.players[id].score) + ' очк.');
    put(id, { type: 'message', state: g > 0 ? 'good' : (picked && !picked.truth ? 'bad' : 'neutral'), icon: g > 0 ? '+' : '•',
              title: g > 0 ? '+' + B.fmt(g) + ' ' + B.plural(g, 'очко', 'очка', 'очков') : 'Ноль очков', text: lines.join('\n') }, 'res');
  }
  function sendPaused(id) {
    put(id, { type: 'message', icon: 'II', title: 'Пауза', text: 'Игра на паузе. Продолжим с телевизора.' }, 'pause');
  }
  function sendFinal(e) {
    if (!room) { return; }
    var p = placeOf(e.id);
    room.send(e.id, { type: 'message', header: title(), score: B.fmt(e.score) + ' очк.', state: p === 1 ? 'good' : 'neutral', icon: String(p),
                      title: p === 1 ? 'Главный брехун вечера!' : p + '-е место', id: 'final-' + PAGE + '-' + G.qi,
                      text: B.fmt(e.score) + ' очк. Поверили тебе: ' + e.fooled + '. Правда найдена: ' + e.found + '. Лайков: ' + e.likes + '.\nИтоги — на телевизоре.' });
  }
  /* the right view for a player in the current phase (used on join, rejoin after a TV restart and resume) */
  function sendPhase(id, why) {
    if (!room || !G) { return; }
    var Q = G.Q, e = G.players[id];
    if (!e || e.gone) { return; }
    if (!G.started || G.phase === 'lobby') { room.send(id, lobbyView()); return; }
    if (G.phase === 'final') { sendFinal(e); return; }
    if (!Q) { room.send(id, waitView(false)); return; }
    if (G.paused) { sendPaused(id); return; }
    if (!inQ(id)) { room.send(id, waitView(present().length > B.MAX_PLAYERS && Q.roster.length >= B.MAX_PLAYERS)); return; }
    if (G.phase === 'pick') { sendPick(id); }
    else if (G.phase === 'write') {
      if (Q.lies[id]) { sendWritten(id); } else { sendWrite(id, why === 'resume' ? 'Телевизор перезапускался — пришли ещё раз' : (why === 'pause' ? 'Продолжаем! Соври убедительно' : null)); }
    } else if (G.phase === 'vote') {
      if (!Q.votes[id]) { sendVote(id); } else if (!Q.liked[id]) { sendLike(id); } else { sendVoted(id); }
    } else if (G.phase === 'reveal') { sendRevealWait(id); }
    else if (G.phase === 'scores') { sendResult(id); }
  }

  /* -------------------------------------------------------------------- room */
  function openRoom() {
    if (room) { return; }
    hubStatus = 'connected';
    room = Party.host({ game: B.GAME, title: B.mode === 'fest' ? 'Новогодняя брехня' : 'Брехня' }, {
      onReady: function (i) {
        info = i;
        var saved = TV.store.get('party', null);
        resumedRoom = !!(i.resumed && saved && saved.code === i.code && saved.players);
        if (resumedRoom) {
          G = saved;
          B.mode = G.fest ? 'fest' : 'normal';
          if (G.Q && (G.phase === 'pick' || G.phase === 'write' || G.phase === 'vote') && !G.paused) {
            G.Q.endsAt = Math.max(G.Q.endsAt, Date.now() + 20000);
            G.Q.allAt = null; G.Q.graceAt = null; G.Q.likeAt = null;
          }
        } else { G = fresh(i.code); }
        cur = {};
        save();
        call('ready');
      },
      onJoin: function (p) {
        if (!G) { return; }
        var isNew = !G.players[p.id];
        var e = ensure(p);
        save();
        if (isNew) { TV.sfx('ok'); }
        if (isNew || resumedRoom) { sendPhase(e.id, isNew ? null : 'resume'); }
        call('players', e, isNew);
      },
      onRejoin: function (p) { if (G && G.players[p.id]) { call('players'); } },
      onLeave: function (p) {
        if (!G || !G.players[p.id]) { return; }
        if (p.gone) {
          if (!G.started) { drop(p.id); } else { G.players[p.id].gone = true; }
          save();
        }
        call('players');
      },
      onPlayers: function (list) {
        if (!G) { return; }
        var here = {}, i, all;
        for (i = 0; i < list.length; i++) { here[list[i].id] = 1; ensure(list[i]); }
        all = entries();
        for (i = 0; i < all.length; i++) {
          if (!here[all[i].id]) { if (!G.started) { drop(all[i].id); } else { all[i].gone = true; } }
        }
        save();
        call('players');
      },
      onEvent: function (p, ev) {
        if (!G || !G.players[p.id]) { return; }
        F.onEvent(G.players[p.id], ev);
      },
      onStatus: function (s) { hubStatus = s; call('status', s); },
      onError: function (err) {
        if (err && err.code === 'room_lost') {
          TV.toast('Комната пропала на хабе — создаём новую. Игрокам нужно войти заново.', 4000);
          info = null;
          G = fresh(null);
          call('lost');
        } else if (err && err.code === 'replaced') {
          TV.toast('Эта комната открыта на другом экране', 3500);
        }
      }
    });
  }
  function closeRoom() {
    if (room) { try { room.close(); } catch (e) { /* ignore */ } }
    room = null; info = null; G = null; listener = null; cur = {};
    TV.store.remove('party');
  }
  function kick(id) {
    if (room) { room.kick(id); }
    if (G.started) { G.players[id].gone = true; } else { drop(id); }
    save();
  }
  function toAll(fn) { var list = present(); for (var i = 0; i < list.length; i++) { fn(list[i]); } }
  function resetGame() {
    var all = entries(), i;
    for (i = 0; i < all.length; i++) {
      if (all[i].gone) { drop(all[i].id); } else { all[i].score = 0; all[i].fooled = 0; all[i].found = 0; all[i].likes = 0; }
    }
    G.phase = 'lobby'; G.Q = null; G.qi = -1; G.started = false; G.paused = false; G.plan = []; G.used = [];
    G.fest = B.mode === 'fest'; G.length = B.cfg.length;
    save();
  }
  function stat(fn) { var st = TV.store.get('stats', {}) || {}; fn(st); TV.store.set('stats', st); }

  /* ------------------------------------------------------------------- flow
     Everything lives here (not in a screen) so that phone events are handled under dialogs too. */
  var F = {
    start: function () {
      G.started = true;
      G.fest = B.mode === 'fest';
      G.length = B.cfg.length;
      G.plan = B.plan(G.length);
      G.qi = -1;
      G.used = [];
      F.nextQuestion();
    },
    cats: function () { return G.fest ? [B.FEST_CAT] : B.activeCats(); },
    nextQuestion: function () {
      if (G.qi >= G.plan.length - 1) { F.finish(); return; }
      G.qi++;
      var step = G.plan[G.qi], list = present(), ids = list.slice(0, B.MAX_PLAYERS).map(function (e) { return e.id; });
      var cats = F.cats();
      G.Q = { n: G.qi + 1, round: step.round, mult: step.mult, roster: ids, chooser: ids[G.qi % ids.length], offer: [], cat: null, item: null,
              endsAt: 0, lies: {}, tries: {}, options: null, votes: {}, liked: {}, likes: {}, result: null, applied: false, step: 0, seq: 0 };
      cur = {};
      G.paused = false;
      if (cats.length > 1) {
        G.Q.offer = B.offerCats(cats, 3);
        G.phase = 'pick';
        G.Q.endsAt = Date.now() + B.PICK_SECS * 1000;
        save();
        toAll(function (e) { sendPhase(e.id); });
        call('paint');
      } else {
        F.pick(cats[0]);
      }
    },
    pick: function (cat) {
      var Q = G.Q, recent = TV.store.get('recent', []) || [];
      var item = B.pickQuestion([cat], G.used.concat(recent));
      Q.cat = cat;
      Q.item = item.id;
      G.used.push(item.id);
      recent.unshift(item.id);
      TV.store.set('recent', recent.slice(0, 220));
      G.phase = 'write';
      Q.endsAt = Date.now() + B.cfg.write * 1000;
      Q.allAt = null; Q.graceAt = null;
      save();
      toAll(function (e) { sendPhase(e.id); });
      TV.sfx('ok');
      call('paint');
    },
    onEvent: function (e, ev) {
      var Q = G.Q, c = cur[e.id], id = e.id;
      if (!Q || G.paused || !c || ev.view_id !== c.id || !inQ(id)) { return; }
      var v = ev.value;
      if (G.phase === 'pick' && c.kind === 'pick' && id === Q.chooser) {
        var cat = String(v).replace(/^C:/, '');
        if (Q.offer.indexOf(cat) >= 0) { F.pick(cat); }
      } else if (G.phase === 'write' && c.kind === 'write') {
        F.submit(id, String(v || ''));
      } else if (G.phase === 'vote' && c.kind === 'vote') {
        var o = B.optByOid(Q.options, String(v));
        if (!o || o.by === id || o.slot === id) { sendVote(id); return; }
        Q.votes[id] = o.oid;
        save();
        sendLike(id);
        call('status-q');
      } else if (G.phase === 'vote' && c.kind === 'like') {
        if (v !== 'none') {
          var lo = B.optByOid(Q.options, String(v));
          if (lo && lo.by !== id && lo.slot !== id) { Q.likes[id] = lo.oid; }
        }
        Q.liked[id] = true;
        save();
        sendVoted(id);
        call('status-q');
      }
    },
    submit: function (id, text) {
      var Q = G.Q, it = B.byId[Q.item];
      text = text.replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '').slice(0, B.MAX_LIE);
      var bad = B.badLie(text);
      if (bad) { sendWrite(id, 'Слишком коротко — напиши брехню'); return; }
      if (B.isTruth(text, it)) {
        Q.tries[id] = (Q.tries[id] || 0) + 1;
        TV.sfx('tick');
        sendWrite(id, 'Это правда! Тсс… Придумай другое');
        call('truth', id);
        return;
      }
      for (var p in Q.lies) {
        if (Q.lies.hasOwnProperty(p) && p !== id && B.same(Q.lies[p], text)) {
          sendWrite(id, 'Такое уже сдали — соври по-своему');
          return;
        }
      }
      Q.lies[id] = text;
      save();
      TV.sfx('ok');
      sendWritten(id);
      call('status-q');
    },
    /* players still to act in this phase */
    waiting: function () {
      var Q = G.Q, out = [];
      for (var i = 0; i < Q.roster.length; i++) {
        var id = Q.roster[i];
        if (!inQ(id)) { continue; }
        if (G.phase === 'write' && !Q.lies[id]) { out.push(id); }
        if (G.phase === 'vote' && (!Q.votes[id] || !Q.liked[id])) { out.push(id); }
      }
      return out;
    },
    closeWrite: function () {
      var Q = G.Q, it = B.byId[Q.item], slots = [];
      if (G.phase !== 'write') { return; }
      for (var i = 0; i < Q.roster.length; i++) { if (!Q.lies[Q.roster[i]]) { slots.push(Q.roster[i]); } }
      Q.options = B.buildOptions({ item: it, lies: Q.lies, slots: slots, minLies: 4 });
      G.phase = 'vote';
      Q.endsAt = Date.now() + B.VOTE_SECS * 1000;
      Q.allAt = null; Q.graceAt = null; Q.likeAt = null;
      save();
      toAll(function (e) { sendPhase(e.id); });
      TV.sfx('tick');
      call('paint');
    },
    closeVote: function () {
      var Q = G.Q;
      if (G.phase !== 'vote') { return; }
      Q.result = B.score(Q.options, Q.votes, Q.likes, Q.mult, Q.roster);
      Q.order = B.revealOrder(Q.options, Q.result.pickers).map(function (o) { return o.oid; });
      Q.step = 0;
      G.phase = 'reveal';
      save();
      toAll(function (e) { sendPhase(e.id); });
      call('paint');
    },
    /* the reveal is over: points go to the players (once), then the scores */
    afterReveal: function () {
      var Q = G.Q, r = Q.result, id;
      if (G.phase !== 'reveal') { return; }
      if (!Q.applied) {
        for (id in r.gains) {
          if (r.gains.hasOwnProperty(id) && G.players[id]) {
            G.players[id].score += r.gains[id];
            G.players[id].likes += (r.parts[id] ? r.parts[id].like : 0) / B.POINTS.like;
          }
        }
        for (id in r.fooled) { if (r.fooled.hasOwnProperty(id) && G.players[id]) { G.players[id].fooled += r.fooled[id].length; } }
        for (var i = 0; i < r.found.length; i++) { if (G.players[r.found[i]]) { G.players[r.found[i]].found++; } }
        Q.applied = true;
      }
      G.phase = 'scores';
      save();
      toAll(function (e) { sendPhase(e.id); });
      call('paint');
    },
    finish: function () {
      if (G.phase === 'reveal' && G.Q && !G.Q.applied) { F.afterReveal(); }
      G.phase = 'final';
      G.paused = false;
      var st = standings();
      if (st.length && G.qi >= 0) {
        stat(function (s) {
          s.games = (s.games || 0) + 1;
          s.lastWinner = st[0].name;
          if (!s.best || st[0].score > s.best.score) { s.best = { name: st[0].name, score: st[0].score }; }
        });
      }
      save();
      toAll(function (e) { sendFinal(e); });
      call('final');
    },
    pause: function () {
      var Q = G.Q;
      if (!Q || G.paused) { return; }
      Q.left = Math.max(0, Q.endsAt - Date.now());
      G.paused = true;
      save();
      toAll(function (e) { sendPhase(e.id); });
    },
    resume: function () {
      var Q = G.Q;
      if (!Q || !G.paused) { return; }
      G.paused = false;
      Q.endsAt = Date.now() + Math.max(Q.left || 0, 15000);
      Q.allAt = null; Q.graceAt = null; Q.likeAt = null;
      save();
      toAll(function (e) { sendPhase(e.id, 'pause'); });
    },
    hurry: function () {
      if (G.phase === 'pick') { F.pick(TV.pick(G.Q.offer)); }
      else if (G.phase === 'write') { F.closeWrite(); }
      else if (G.phase === 'vote') { F.closeVote(); }
    },
    gone: function () { call('status-q'); },
    /* the heartbeat: deadlines, "everybody answered", grace for phones that blinked offline */
    tick: function () {
      if (!G || G.paused || !G.Q || !room) { return; }
      var Q = G.Q, now = Date.now();
      if (G.phase === 'pick') {
        var ch = Q.chooser;
        if (!inQ(ch) || !online(ch)) { Q.chOff = Q.chOff || now; } else { Q.chOff = null; }
        if (now >= Q.endsAt + 800 || (Q.chOff && now - Q.chOff > 4000)) { F.pick(TV.pick(Q.offer)); }
        return;
      }
      if (G.phase !== 'write' && G.phase !== 'vote') { return; }
      if (now >= Q.endsAt + 1000) { if (G.phase === 'write') { F.closeWrite(); } else { F.closeVote(); } return; }
      var w = F.waiting();
      if (!w.length) {
        Q.allAt = Q.allAt || now;
        if (now - Q.allAt >= 900) { if (G.phase === 'write') { F.closeWrite(); } else { F.closeVote(); } }
        return;
      }
      Q.allAt = null;
      if (G.phase === 'vote') {
        /* everybody voted, some are still choosing a like: give them a few seconds, not the whole timer */
        var voted = true;
        for (var i = 0; i < w.length; i++) { if (!Q.votes[w[i]]) { voted = false; } }
        if (voted) { Q.likeAt = Q.likeAt || now + 8000; if (now >= Q.likeAt) { F.closeVote(); return; } }
      }
      var allOff = true;
      for (var j = 0; j < w.length; j++) { if (online(w[j])) { allOff = false; } }
      if (allOff) { Q.graceAt = Q.graceAt || now + 10000; if (now >= Q.graceAt) { if (G.phase === 'write') { F.closeWrite(); } else { F.closeVote(); } } }
      else { Q.graceAt = null; }
    }
  };
  B.party.flow = F;
  window.setInterval(function () { F.tick(); }, 250);

  /* ================================================================== lobby */
  function chip(e) {
    var c = el('div', 'bn-player' + (online(e.id) ? '' : ' is-off'));
    el('i', 'bn-player-ava', e.name.charAt(0).toUpperCase(), c);
    el('span', 'bn-player-name', e.name, c);
    return c;
  }
  B.party.chip = chip;
  B.lengthLabel = function (l) {
    var p = B.LENGTH_PLAN[l];
    return (l === 'short' ? 'Короткая' : (l === 'long' ? 'Длинная' : 'Обычная')) + ' · ' + (p[0] + p[1] + 1) + ' вопросов';
  };

  TV.screen('lobby', {
    render: function (root) {
      var self = this;
      root.classList.add('bn-lobby-screen');
      var ui = TV.layout(root, { sub: B.mode === 'fest' ? 'Новогодний выпуск · сбор редакции' : 'Сбор редакции',
        hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'нажать'], ['OK на игроке', 'удалить'], ['Назад', 'закрыть комнату']] });
      this.hubChip = el('div', 'tv-chip bn-hubchip is-ok', 'Хаб на связи', ui.right);
      var wrap = el('div', 'bn-lobby', null, ui.body);
      var join = el('div', 'bn-paper bn-join', null, wrap);
      el('div', 'bn-kicker', 'Вступай в редакцию', join);
      this.qrBox = el('div', 'bn-qr', null, join);
      el('div', 'bn-join-label', 'Код комнаты', join);
      this.codeEl = el('div', 'bn-code', '····', join);
      this.urlEl = el('div', 'bn-url', '', join);

      var right = el('div', 'bn-lobby-right', null, wrap);
      var head = el('div', 'bn-lobby-head', null, right);
      this.countEl = el('div', 'tv-h2', 'Репортёры', head);
      this.noteEl = el('div', 'tv-text tv-dim', '', head);
      this.grid = el('div', 'bn-players', null, right);
      var opts = el('div', 'bn-lobby-opts', null, right);
      this.rows = el('div', 'bn-lobby-rows', null, opts);
      this.rLen = B.optionRow('Длина игры', function () { if (!G || !G.started) { B.cfg.length = B.cycle(B.LENGTHS, B.cfg.length); B.saveCfg(); self.paintOpts(); } }, 'len');
      this.rTime = B.optionRow('Время на брехню', function () { B.cfg.write = B.cycle(B.WRITE_TIMES, B.cfg.write); B.saveCfg(); self.paintOpts(); }, 'time');
      this.rCats = B.optionRow('Рубрики', function () { TV.go('cats'); }, 'cats');
      this.rows.appendChild(this.rLen); this.rows.appendChild(this.rTime); this.rows.appendChild(this.rCats);
      var btns = el('div', 'bn-lobby-btns', null, opts);
      this.startBtn = TV.button('Начать игру', function () { self.start(); }, 'tv-btn--primary bn-start', { id: 'start', autofocus: true });
      btns.appendChild(this.startBtn);
      this.newBtn = TV.button('Новая игра', function () { self.newGame(); }, 'bn-newgame', { id: 'newgame' });
      btns.appendChild(this.newBtn);
      this.couldStart = false;
      openRoom();
      if (info && G) { this.ready(); } else { this.paintOpts(); this.paintPlayers(); }
    },
    onShow: function () {
      listener = this;
      B.decor('game');
      if (info && G) { this.paintRoom(); this.paintPlayers(); }
      this.paintOpts();
      this.status(hubStatus);
    },
    onHide: function () { if (listener === this) { listener = null; } },
    ready: function () {
      if (G.phase === 'final') { resetGame(); toAll(function (e) { room.send(e.id, lobbyView()); }); }
      this.paintRoom(); this.paintPlayers(); this.paintOpts();
      if (G.started && G.phase !== 'lobby' && TV.current().name === 'lobby') {
        TV.toast(resumedRoom ? 'Игра восстановлена — продолжаем' : 'Продолжаем игру', 2500);
        window.setTimeout(function () { if (TV.current().name === 'lobby') { TV.go('play'); } }, 0);
      }
    },
    players: function () { this.paintPlayers(); },
    status: function (s) {
      this.hubChip.className = 'tv-chip bn-hubchip ' + (s === 'connected' ? 'is-ok' : 'is-down');
      this.hubChip.textContent = s === 'connected' ? 'Хаб на связи' : (s === 'offline' ? 'Хаб не отвечает — ждём…' : 'Связь с хабом потеряна…');
    },
    lost: function () { this.codeEl.textContent = '····'; TV.clear(this.qrBox); this.paintPlayers(); this.paintOpts(); },
    paintRoom: function () {
      if (!info || !info.code) { return; }
      this.codeEl.textContent = info.code;
      this.urlEl.textContent = 'или открой ' + String(info.joinUrl).replace(/^https?:\/\//, '').replace(/\/\?r=.*$/, '') + ' и введи код';
      TV.clear(this.qrBox);
      this.qrBox.appendChild(Party.qr(info.joinUrl, 330));
    },
    paintOpts: function () {
      var ingame = !!(G && G.started);
      this.rLen.note.textContent = ingame ? B.lengthLabel(G.length) + ' · идёт игра' : B.lengthLabel(B.cfg.length);
      B.disable(this.rLen, ingame);
      this.rTime.note.textContent = B.cfg.write + ' секунд';
      if (B.mode === 'fest') { this.rCats.note.textContent = 'новогодние — сюрприз'; B.disable(this.rCats, true); }
      else {
        var a = B.activeCats();
        this.rCats.note.textContent = a.length === B.normalCats().length ? 'все ' + a.length : a.length + ' из ' + B.normalCats().length;
        B.disable(this.rCats, false);
      }
      var ph = G && G.started ? G.phase : 'lobby';
      this.startBtn.textContent = ph === 'lobby' ? 'Начать игру' : 'Вернуться в игру · вопрос ' + Math.max(1, G.qi + 1);
      this.newBtn.hidden = ph === 'lobby';
    },
    paintPlayers: function () {
      var self = this, list = G ? present() : [], i;
      var f = TV.focused(), keep = f && f.getAttribute('data-id'), wasPlayer = keep && keep.indexOf('p-') === 0;
      TV.clear(this.grid);
      this.countEl.textContent = list.length ? 'Репортёры · ' + list.length : 'Репортёры';
      this.noteEl.textContent = list.length >= B.MIN_PLAYERS ? (list.length > B.MAX_PLAYERS ? 'Играют первые ' + B.MAX_PLAYERS + ', остальные — зрители' : 'Можно начинать')
        : (list.length ? 'Нужно ещё ' + (B.MIN_PLAYERS - list.length) + ' — играют от трёх' : 'Наведи камеру телефона на QR-код');
      if (!list.length) {
        var empty = el('div', 'bn-empty', null, this.grid);
        el('div', 'bn-empty-step', [el('b', '', '1'), 'Подключи телефон к домашнему Wi-Fi'], empty);
        el('div', 'bn-empty-step', [el('b', '', '2'), 'Наведи камеру на QR-код слева'], empty);
        el('div', 'bn-empty-step', [el('b', '', '3'), 'Введи имя — и ты в редакции'], empty);
      }
      for (i = 0; i < list.length; i++) {
        (function (e) {
          var c = chip(e);
          c.setAttribute('data-focus', '');
          c.setAttribute('data-id', 'p-' + e.id);
          if (G.started && e.score) { el('span', 'bn-player-note', B.fmt(e.score), c); }
          else if (!online(e.id)) { el('span', 'bn-player-note', 'нет связи', c); }
          c.addEventListener('click', function () { self.playerMenu(e); });
          self.grid.appendChild(c);
        })(list[i]);
      }
      var can = list.length >= B.MIN_PLAYERS || !!(G && G.started);
      B.disable(this.startBtn, !can);
      if (TV.current().name !== 'lobby' || TV.dialogOpen()) { return; }
      var first = can && !this.couldStart;
      this.couldStart = can;
      if (first && TV.focus(this.startBtn, true)) { return; }
      if (wasPlayer && TV.focus('[data-id="' + keep + '"]', true)) { return; }
      var now = TV.focused();
      if (wasPlayer || !now || !document.body.contains(now) || now.hasAttribute('data-disabled')) {
        if (!(can && TV.focus(this.startBtn, true))) { TV.focus(this.rTime, true); }
      }
    },
    playerMenu: function (e) {
      var self = this;
      TV.dialog({ title: e.name, text: G.started ? 'Очков: ' + B.fmt(e.score) + '. Удалить из игры?' : 'Удалить игрока из комнаты?', buttons: [
        { label: 'Удалить', onPick: function () { kick(e.id); self.paintPlayers(); TV.toast(e.name + ' больше не в игре'); } },
        { label: 'Отмена', primary: true }
      ] });
    },
    start: function () {
      if (!G) { return; }
      if (G.started) { TV.go('play'); return; }
      if (present().length < B.MIN_PLAYERS) { TV.toast('Нужно хотя бы ' + B.MIN_PLAYERS + ' игрока'); return; }
      resetGame();
      F.start();
      TV.go('play');
    },
    newGame: function () {
      var self = this;
      TV.dialog({ title: 'Начать заново?', text: 'Счёт текущей игры обнулится.', buttons: [
        { label: 'Нет', primary: true },
        { label: 'Да, заново', onPick: function () {
          resetGame();
          toAll(function (e) { room.send(e.id, lobbyView()); });
          self.paintOpts(); self.paintPlayers();
          TV.focus(self.startBtn, true);
        } }] });
    },
    onKey: function (key) {
      if (key === TV.KEY.BACK) {
        TV.dialog({ title: 'Закрыть комнату?', text: 'Телефоны отключатся, счёт этой игры пропадёт.',
          buttons: [{ label: 'Остаться', primary: true }, { label: 'Закрыть и выйти', onPick: function () { closeRoom(); TV.back(); } }] });
        return true;
      }
      return false;
    }
  });

  B.party.closeRoom = closeRoom;
  B.party.sendPhase = sendPhase;
  B.party.optionColor = optionColor;
  B.party.hubStatus = function () { return hubStatus; };
  B.party.listen = function (l) { listener = l; };
  B.party.unlisten = function (l) { if (listener === l) { listener = null; } };
  B.party.inQ = inQ;
  B.party.repaint = function () { call('paint'); };
})();
