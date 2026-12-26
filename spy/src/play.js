/* «Шпион» — the game with phones: room on the party hub, lobby, rounds (roles on the phones, field on the TV),
   accusations, final vote, the spy's guess, reveal, scores, podium. The TV never draws a secret before the reveal:
   who the spies are and every role live only in G.R (memory + TV.store), never in the DOM. */
(function () {
  'use strict';
  var S = Spy;
  var el = TV.el;

  var room = null, info = null, G = null, listener = null, hubStatus = 'connected';
  var VOTE_SECS = 40, FINAL_SECS = 60, GUESS2_SECS = 40;

  function fresh(code) {
    return { code: code, phase: 'lobby', players: {}, order: [], roundNo: 0, rounds: S.cfg.rounds, R: null,
             fest: S.mode === 'fest', started: false };
  }
  function save() { if (G) { TV.store.set('party', G); } }
  function call(name, a, b) { if (listener && listener[name]) { listener[name](a, b); } }

  S.party = {
    state: function () { return G; },
    room: function () { return room; },
    inGame: function () { return !!(G && G.started && G.phase !== 'lobby'); },
    resumable: function () {
      var g = TV.store.get('party', null);
      return g && g.started && g.phase !== 'lobby' && g.phase !== 'final' ? g : null;
    }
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
  function name(id) { return G.players[id] ? G.players[id].name : '?'; }
  function ensure(hp) {
    var e = G.players[hp.id];
    if (!e) { e = G.players[hp.id] = { id: hp.id, name: hp.name, score: 0, gone: false }; G.order.push(hp.id); }
    e.name = hp.name;
    e.gone = false;
    return e;
  }
  function drop(id) { delete G.players[id]; var i = G.order.indexOf(id); if (i >= 0) { G.order.splice(i, 1); } }
  function inRound(id) { return !!(G && G.R && G.R.roster.indexOf(id) >= 0); }
  function isSpy(id) { return !!(G && G.R && G.R.spies.indexOf(id) >= 0); }
  function standings() {
    return present().slice().sort(function (a, b) { return b.score - a.score; });
  }
  function placeOf(id) { var r = standings(); for (var i = 0; i < r.length; i++) { if (r[i].id === id) { return i + 1; } } return r.length; }

  /* ------------------------------------------------------------ phone views */
  function title() { return G && G.fest ? TV.L('Новогодний шпион', 'Christmas Spy') : TV.L('Шпион', 'Spy'); }
  function header() { return title() + TV.L(' · раунд ', ' · round ') + G.R.n + TV.L(' из ', ' of ') + G.rounds; }
  var cur = {};     /* player id -> {id, kind, page, target} of the view the TV sent last during the round */
  function put(id, view, kind, extra) {
    var R = G.R;
    R.seq = (R.seq || 0) + 1;
    view.id = 'r' + R.n + '-' + kind + '-' + R.seq;
    view.header = header();
    view.score = S.pts(G.players[id] ? G.players[id].score : 0);
    var c = { id: view.id, kind: kind };
    if (extra) { for (var k in extra) { if (extra.hasOwnProperty(k)) { c[k] = extra[k]; } } }
    cur[id] = c;
    if (room) { room.send(id, view); }
  }
  function lobbyView() {
    return { type: 'lobby', header: title(), text: TV.L('Ждём остальных. Как только все в сборе — ведущий начнёт с телевизора.', 'Waiting for the others. When everyone is here, the host starts the game on the TV.') };
  }
  function waitView() {
    return { type: 'message', header: title(), icon: '…', title: TV.L('Раунд уже идёт', 'A round is in progress'), text: TV.L('Ты в игре со следующего раунда. Пока послушай вопросы — и угадай, кто тут шпион.', 'You play from the next round. Meanwhile, listen to the questions — and guess who the spy is.') };
  }
  function scoreView(e) {
    var p = placeOf(e.id);
    return { type: 'message', header: title(), score: S.pts(e.score), icon: String(p), title: S.ord(p) + TV.L(' место · ', ' place · ') + S.pts(e.score),
             text: G.phase === 'final' ? TV.L('Игра окончена. Итоги — на телевизоре.', 'Game over. The results are on the TV.') : TV.L('Следующий раунд начнётся с телевизора.', 'The next round starts from the TV.') };
  }
  /* the resting view: identical for the spies and everybody else, so a glance at a neighbour's phone tells nothing */
  function sendHidden(id, note) {
    var R = G.R;
    put(id, { type: 'choice', title: note || TV.L('Карточка скрыта', 'Card hidden'),
              text: TV.L('Спрашивай и отвечай вслух. Не показывай экран соседям.', 'Ask and answer out loud. Don\'t show your screen to anyone.'),
              options: [{ id: 'show', text: TV.L('Показать мою карточку', 'Show my card'), color: 'blue' },
                        { id: 'accuse', text: R.accused[id] ? TV.L('Обвинить (уже было)', 'Accuse (already used)') : TV.L('Обвинить игрока', 'Accuse a player'), color: 'red' },
                        { id: 'guess', text: TV.L('Я шпион — назову место', 'I\'m the spy — name the place'), color: 'gray' }] }, 'hid');
  }
  function sendCard(id) {
    var R = G.R, loc = S.byId[R.loc], v;
    if (isSpy(id)) {
      v = { type: 'card', hint: TV.L('Ты —', 'You are the'), word: TV.L('ШПИОН', 'SPY'), warn: TV.L('Никому не показывай!', 'Don\'t show anyone!'), title: TV.L('Твоя задача', 'Your mission'),
            text: TV.L('Слушай ответы и вычисли место', 'Listen to the answers and work out the place'), sub: R.hint ? TV.L('Подсказка: категория «', 'Hint: category “') + S.kindName[loc.kind] + TV.L('»', '”') : TV.L('Мест на поле: ', 'Places on the board: ') + R.field.length };
    } else {
      v = { type: 'card', hint: TV.L('Локация', 'Place'), word: loc.name, warn: TV.L('Никому не показывай!', 'Don\'t show anyone!'), title: TV.L('Твоя роль', 'Your role'),
            text: R.roles ? R.roles_[id] : TV.L('Сегодня без ролей — ты просто здесь', 'No roles today — you\'re just here'), sub: TV.L('Мест на поле: ', 'Places on the board: ') + R.field.length };
    }
    v.actions = [{ id: 'hide', text: TV.L('Скрыть карточку', 'Hide the card'), color: 'gray' }];
    put(id, v, 'card');
  }
  function others(id) {
    return G.R.roster.filter(function (p) { return p !== id && G.players[p] && !G.players[p].gone; });
  }
  function sendAccuse(id, page) {
    var list = others(id).map(function (p) { return { id: 'P:' + p, text: name(p), color: 'red' }; });
    var pg = S.page(list, page, true);
    put(id, { type: 'choice', title: TV.L('Обвинение', 'Accusation'), text: TV.L('Кто, по-твоему, шпион? Обвинить можно один раз за раунд.', 'Who do you think the spy is? You can accuse once per round.') + (pg.pages > 1 ? TV.L(' Страница ', ' Page ') + (pg.page + 1) + TV.L(' из ', ' of ') + pg.pages + '.' : ''),
              options: pg.options }, 'acc', { page: pg.page });
  }
  function sendAccuseOk(id, target) {
    put(id, { type: 'choice', title: TV.L('Обвинить: ', 'Accuse ') + name(target) + '?', text: TV.L('Все остальные проголосуют. Если согласятся все — раунд закончится.', 'Everyone else will vote. If they all agree, the round ends.'),
              options: [{ id: 'yes', text: TV.L('Да, это шпион', 'Yes, that\'s the spy'), color: 'red' }, { id: 'no', text: TV.L('Отмена', 'Cancel'), color: 'gray' }] }, 'accok', { target: target });
  }
  function locOptions() {
    return G.R.field.map(function (l) { return { id: 'L:' + l, text: S.byId[l].name }; });
  }
  function sendGuess(id, page, second) {
    var pg = S.page(locOptions(), page, !second);
    var R = G.R, extra = { page: pg.page };
    var v = { type: 'choice', title: second ? TV.L('Второй шпион раскрылся!', 'The second spy has revealed themselves!') : TV.L('Ты шпион', 'You are the spy'),
              text: (second ? TV.L('Назови место и ты: шпионы выигрывают, если угадал хотя бы один.', 'Name the place too: the spies win if at least one of you is right.') : TV.L('Где все находятся? Список — как на экране.', 'Where is everyone? Same list as on the screen.')) +
                    (pg.pages > 1 ? TV.L(' Страница ', ' Page ') + (pg.page + 1) + TV.L(' из ', ' of ') + pg.pages + '.' : ''),
              options: pg.options };
    if (second) { v.timer = { seconds: Math.max(5, Math.round((R.vote.endsAt - Date.now()) / 1000)) }; }
    put(id, v, second ? 'gs2' : 'gs', extra);
  }
  function sendGuessOk(id, loc) {
    put(id, { type: 'choice', title: TV.L('Это «', 'Is it “') + S.byId[loc].name + TV.L('»?', '”?'), text: TV.L('Ты раскроешь себя, и раунд закончится. Угадаешь — победа шпиона.', 'You will reveal yourself and the round ends. Guess right and the spy wins.'),
              options: [{ id: 'yes', text: TV.L('Да, это «', 'Yes, it’s “') + S.byId[loc].name + TV.L('»', '”'), color: 'green' }, { id: 'no', text: TV.L('Назад к списку', 'Back to the list'), color: 'gray' }] }, 'gsok', { loc: loc });
  }
  function sendMsg(id, t, text, state, icon) {
    put(id, { type: 'message', title: t, text: text, state: state || 'neutral', icon: icon || '' }, 'msg');
  }

  /* -------------------------------------------------------------------- room */
  function openRoom() {
    if (room) { return; }
    hubStatus = 'connected';
    room = Party.host({ game: S.GAME, title: S.mode === 'fest' ? TV.L('Новогодний шпион', 'Christmas Spy') : TV.L('Шпион', 'Spy') }, {
      onReady: function (i) {
        info = i;
        var saved = TV.store.get('party', null);
        if (i.resumed && saved && saved.code === i.code && saved.players) { G = saved; S.mode = G.fest ? 'fest' : 'normal'; }
        else { G = fresh(i.code); }
        save();
        call('ready');
      },
      onJoin: function (p) {
        if (!G) { return; }
        var isNew = !G.players[p.id];
        var e = ensure(p);
        save();
        if (isNew) { TV.sfx('ok'); greet(e); }
        call('players', e, isNew);
      },
      onRejoin: function (p) { if (G && G.players[p.id]) { call('players'); } },
      onLeave: function (p) {
        if (!G || !G.players[p.id]) { return; }
        if (p.gone) {
          if (G.phase === 'lobby' || !G.started) { drop(p.id); } else { G.players[p.id].gone = true; }
          save();
          F.gone(p.id);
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
        call('event', G.players[p.id], ev);
      },
      onStatus: function (s) { hubStatus = s; call('status', s); },
      onError: function (err) {
        if (err && err.code === 'room_lost') {
          TV.toast(TV.L('Комната пропала на хабе — создаём новую. Игрокам нужно войти заново.', 'The room is gone from the hub — creating a new one. Players need to join again.'), 4000);
          info = null;
          G = fresh(null);
          call('lost');
        } else if (err && err.code === 'replaced') {
          TV.toast(TV.L('Эта комната открыта на другом экране', 'This room is open on another screen'), 3500);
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
    if (G.started && G.phase === 'round' && inRound(id)) {
      G.players[id].gone = true;
      save();
      F.gone(id);
    } else { drop(id); save(); }
  }
  function greet(e) {
    if (!room) { return; }
    if (G.phase === 'lobby' || !G.started) { room.send(e.id, lobbyView()); }
    else if (G.phase === 'round' && inRound(e.id)) { sendHidden(e.id); }
    else if (G.phase === 'round' || G.phase === 'reveal') { room.send(e.id, waitView()); }
    else { room.send(e.id, scoreView(e)); }
  }
  function toAll(fn) {
    var list = present();
    for (var i = 0; i < list.length; i++) { fn(list[i]); }
  }
  function resetGame() {
    var all = entries(), i;
    for (i = 0; i < all.length; i++) { if (all[i].gone) { drop(all[i].id); } else { all[i].score = 0; } }
    G.phase = 'lobby'; G.R = null; G.roundNo = 0; G.started = false; G.rounds = S.cfg.rounds; G.counted = false;
    G.fest = S.mode === 'fest';
    save();
  }
  function stat(fn) { var st = TV.store.get('stats', {}) || {}; fn(st); TV.store.set('stats', st); }

  /* ------------------------------------------------------------- round setup */
  function startRound() {
    var list = present();
    if (list.length < S.MIN_PLAYERS) { TV.toast(TV.L('Нужно хотя бы ', 'At least ') + S.MIN_PLAYERS + TV.L(' игрока', ' players are needed')); return false; }
    var ids = list.map(function (e) { return e.id; }).slice(0, S.MAX_PLAYERS);
    var recent = TV.store.get('recent', []) || [];
    var r = S.newRound({ players: ids, sets: S.activeSets(), field: S.cfg.field, spies: S.cfg.spies, recent: recent });
    recent.unshift(r.loc);
    TV.store.set('recent', recent.slice(0, 40));
    G.roundNo++;
    if (!G.started) { G.started = true; G.rounds = S.cfg.rounds; }
    G.phase = 'round';
    G.R = { n: G.roundNo, loc: r.loc, field: r.field, spies: r.spies, roles_: r.roles, roles: S.cfg.roles, hint: S.cfg.hint,
            roster: ids, first: r.first, mins: S.cfg.mins, endsAt: Date.now() + S.cfg.mins * 60000, left: 0, paused: false,
            accused: {}, vote: null, last: null, guesses: null, outcome: null, gains: null, seq: 0 };
    cur = {};
    save();
    for (var i = 0; i < ids.length; i++) { sendHidden(ids[i], TV.L('Новый раунд! Посмотри свою карточку', 'New round! Look at your card')); }
    toAll(function (e) { if (ids.indexOf(e.id) < 0) { room.send(e.id, waitView()); } });
    return true;
  }

  /* ---------------------------------------------------------------- the clock */
  function left() { var R = G.R; return R.paused ? R.left : R.endsAt - Date.now(); }
  function pauseClock() { var R = G.R; if (!R.paused) { R.left = Math.max(0, R.endsAt - Date.now()); R.paused = true; save(); } }
  function resumeClock() { var R = G.R; if (R.paused) { R.endsAt = Date.now() + R.left; R.paused = false; save(); } }

  /* ------------------------------------------------------------- the round flow
     All of it lives here (not in the screen) so that a phone event is handled even under a dialog. */
  var F = {
    onEvent: function (e, ev) {
      var R = G.R, c = cur[e.id];
      if (G.phase !== 'round' || !R || !c || ev.view_id !== c.id || !inRound(e.id)) { return; }
      var v = String(ev.value), id = e.id;
      switch (c.kind) {
        case 'hid':
          if (R.vote) { return; }
          if (v === 'show') { sendCard(id); }
          else if (v === 'accuse') { if (R.accused[id]) { sendHidden(id, TV.L('Обвинение в этом раунде уже было', 'You have already accused someone this round')); } else { sendAccuse(id, 0); } }
          else if (v === 'guess') { if (isSpy(id)) { sendGuess(id, 0); } else { sendHidden(id, TV.L('Ты не шпион! Эта кнопка — для шпиона', 'You\'re not the spy! This button is for the spy')); } }
          return;
        case 'card': sendHidden(id); return;
        case 'acc':
          if (v === 'more') { sendAccuse(id, c.page + 1); }
          else if (v === 'cancel') { sendHidden(id); }
          else if (v.indexOf('P:') === 0 && G.players[v.slice(2)]) { sendAccuseOk(id, v.slice(2)); }
          return;
        case 'accok':
          if (v === 'yes' && !R.vote && !R.accused[id] && inRound(c.target)) { F.startVote(id, c.target); }
          else { sendHidden(id); }
          return;
        case 'gs':
          if (v === 'more') { sendGuess(id, c.page + 1); }
          else if (v === 'cancel') { sendHidden(id); }
          else if (v.indexOf('L:') === 0 && R.field.indexOf(v.slice(2)) >= 0) { sendGuessOk(id, v.slice(2)); }
          return;
        case 'gsok':
          if (v === 'yes' && !R.vote && isSpy(id)) { F.spyGuess(id, c.loc); } else { sendGuess(id, 0); }
          return;
        case 'gs2':
          if (v === 'more') { sendGuess(id, c.page + 1, true); }
          else if (v.indexOf('L:') === 0 && R.vote && R.vote.kind === 'g2' && R.vote.spy === id) {
            R.guesses[id] = v.slice(2);
            sendMsg(id, TV.L('Принято', 'Got it'), TV.L('Твоя версия: «', 'Your guess: “') + S.byId[v.slice(2)].name + TV.L('». Смотри на телевизор!', '”. Watch the TV!'), 'neutral', '?');
            save();
            F.finishGuess();
          }
          return;
        case 'vote':
          if (R.vote && R.vote.kind === 'acc' && (v === 'yes' || v === 'no') && R.vote.votes[id] === undefined) {
            R.vote.votes[id] = v;
            sendMsg(id, TV.L('Голос принят', 'Vote counted'), v === 'yes' ? TV.L('Ты за: «', 'You voted: “') + name(R.vote.target) + TV.L(' — шпион».', ' is the spy”.') : TV.L('Ты против.', 'You voted no.'), 'neutral', '✓');
            save(); F.paint(); F.checkVote();
          }
          return;
        case 'fin':
          if (!R.vote || R.vote.kind !== 'fin') { return; }
          if (v === 'more') { F.sendFinal(id, c.page + 1); }
          else if (v.indexOf('P:') === 0 && R.vote.votes[id] === undefined && G.players[v.slice(2)]) {
            R.vote.votes[id] = v.slice(2);
            sendMsg(id, TV.L('Голос принят', 'Vote counted'), TV.L('Твой голос: ', 'Your vote: ') + name(v.slice(2)) + TV.L('. Ждём остальных.', '. Waiting for the others.'), 'neutral', '✓');
            save(); F.paint(); F.checkVote();
          }
          return;
      }
    },

    /* --- mid-round accusation: by = player id, or null when the host starts it from the TV */
    startVote: function (by, target) {
      var R = G.R, i;
      pauseClock();
      var voters = R.roster.filter(function (p) { return p !== target && G.players[p] && !G.players[p].gone; });
      R.vote = { kind: 'acc', by: by, target: target, voters: voters, votes: {}, endsAt: Date.now() + VOTE_SECS * 1000 };
      if (by) { R.accused[by] = true; R.vote.votes[by] = 'yes'; }
      save();
      for (i = 0; i < R.roster.length; i++) {
        var p = R.roster[i];
        if (!G.players[p] || G.players[p].gone) { continue; }
        if (p === target) { sendMsg(p, TV.L('Тебя обвиняют!', 'You are accused!'), (by ? name(by) : TV.L('Ведущий', 'The host')) + TV.L(' считает, что шпион — ты. Сейчас все проголосуют. Оправдывайся вслух!', ' thinks you are the spy. Everyone votes now. Defend yourself out loud!'), 'bad', '!'); }
        else if (p === by) { sendMsg(p, TV.L('Твоё обвинение: ', 'You accused ') + name(target), TV.L('Ждём, что скажут остальные.', 'Waiting for the others to vote.'), 'neutral', '…'); }
        else {
          put(p, { type: 'choice', title: (by ? name(by) + TV.L(' обвиняет', ' accuses') : TV.L('Голосование', 'Vote')), text: name(target) + TV.L(' — шпион?', ' — the spy?'),
                   options: [{ id: 'yes', text: TV.L('Да, шпион', 'Yes, the spy'), color: 'red' }, { id: 'no', text: TV.L('Нет', 'No'), color: 'gray' }],
                   timer: { seconds: VOTE_SECS } }, 'vote');
        }
      }
      TV.sfx('bad');
      F.paint();
    },
    /* --- time is up (or the host ends the round): everybody names a suspect */
    startFinal: function () {
      var R = G.R;
      pauseClock();
      R.left = 0;
      var voters = R.roster.filter(function (p) { return G.players[p] && !G.players[p].gone; });
      R.vote = { kind: 'fin', voters: voters, votes: {}, endsAt: Date.now() + FINAL_SECS * 1000 };
      save();
      for (var i = 0; i < voters.length; i++) { F.sendFinal(voters[i], 0); }
      TV.sfx('win');
      F.paint();
    },
    sendFinal: function (id, page) {
      var R = G.R, list = others(id).map(function (p) { return { id: 'P:' + p, text: name(p), color: 'red' }; });
      var pg = S.page(list, page, false);
      put(id, { type: 'choice', title: TV.L('Время вышло!', 'Time is up!'), text: TV.L('Кто шпион? Побеждает тот, на кого укажет больше всех.', 'Who is the spy? The player with the most votes is convicted.') + (pg.pages > 1 ? TV.L(' Страница ', ' Page ') + (pg.page + 1) + TV.L(' из ', ' of ') + pg.pages + '.' : ''),
                options: pg.options, timer: { seconds: Math.max(5, Math.round((R.vote.endsAt - Date.now()) / 1000)) } }, 'fin', { page: pg.page });
    },
    /* --- the spy names a location */
    spyGuess: function (id, loc) {
      var R = G.R;
      pauseClock();
      R.guesses = {};
      R.guesses[id] = loc;
      R.guesser = id;
      var other = R.spies.filter(function (p) { return p !== id && G.players[p] && !G.players[p].gone && online(p); })[0];
      if (other) {
        R.vote = { kind: 'g2', spy: other, first: id, endsAt: Date.now() + GUESS2_SECS * 1000 };
        save();
        for (var i = 0; i < R.roster.length; i++) {
          var p = R.roster[i];
          if (!G.players[p] || G.players[p].gone) { continue; }
          if (p === other) { sendGuess(p, 0, true); }
          else if (p === id) { sendMsg(p, TV.L('Твоя версия: «', 'Your guess: “') + S.byId[loc].name + TV.L('»', '”'), TV.L('Второй шпион тоже называет место. Смотри на телевизор!', 'The second spy names a place too. Watch the TV!'), 'neutral', '?'); }
          else { sendMsg(p, name(id) + TV.L(' — шпион!', ' is a spy!'), TV.L('Шпион раскрылся и называет место. Второй шпион — тоже. Смотри на телевизор!', 'A spy has revealed themselves and names the place. So does the second spy. Watch the TV!'), 'neutral', '!'); }
        }
        TV.sfx('win');
        F.paint();
        return;
      }
      R.vote = { kind: 'g1', first: id };
      save();
      F.finishGuess();
    },
    finishGuess: function () {
      var R = G.R, res = {}, k;
      for (k in R.guesses) { if (R.guesses.hasOwnProperty(k)) { res[k] = R.guesses[k] === R.loc; } }
      R.vote = { kind: 'guessed', first: R.guesser };
      save();
      F.paint();
      F.later(2600, function () { F.finish({ kind: 'guess', guesses: res, said: R.guesses }); });
    },

    checkVote: function () {
      var R = G.R, v = R.vote, i, missing = 0;
      if (!v || (v.kind !== 'acc' && v.kind !== 'fin')) { return; }
      for (i = 0; i < v.voters.length; i++) {
        var p = v.voters[i];
        if (v.votes[p] === undefined && online(p) && G.players[p] && !G.players[p].gone) { missing++; }
      }
      if (missing && Date.now() < v.endsAt) { return; }
      F.resolveVote();
    },
    resolveVote: function () {
      var R = G.R, v = R.vote, i, yes = 0, no = 0;
      if (!v || v.done) { return; }
      v.done = true;
      if (v.kind === 'acc') {
        for (i = 0; i < v.voters.length; i++) { if (v.votes[v.voters[i]] === 'yes') { yes++; } else { no++; } }
        var need = S.needYes(v.voters.length, R.spies.length);
        v.yes = yes; v.no = no; v.passed = yes >= need;
        save(); F.paint();
        if (v.passed) {
          TV.sfx('good');
          F.later(2600, function () {
            F.finish({ kind: isSpy(v.target) ? 'caught' : 'wrong', target: v.target, by: v.by, how: 'acc' });
          });
        } else {
          TV.sfx('bad');
          F.later(3400, function () {
            R.last = { target: v.target, yes: yes, no: no };
            R.vote = null;
            resumeClock();
            save();
            for (var j = 0; j < R.roster.length; j++) {
              var p = R.roster[j];
              if (G.players[p] && !G.players[p].gone) { sendHidden(p, TV.L('Не все согласны (', 'Not everyone agrees (') + yes + TV.L(' за, ', ' yes, ') + no + TV.L(' против). Играем дальше!', ' no). Play on!')); }
            }
            F.paint();
          });
        }
      } else if (v.kind === 'fin') {
        var t = S.tally(v.votes);
        v.top = t.top; v.count = t.count;
        save(); F.paint();
        TV.sfx(t.top ? 'good' : 'bad');
        F.later(3400, function () {
          if (!t.top) { F.finish({ kind: 'escaped', how: 'fin' }); }
          else { F.finish({ kind: isSpy(t.top) ? 'caught' : 'wrong', target: t.top, by: null, how: 'fin' }); }
        });
      }
    },

    finish: function (outcome) {
      var R = G.R;
      if (G.phase !== 'round') { return; }
      var res = S.scoreRound(R.roster, R.spies, outcome), k;
      for (k in res.gains) { if (res.gains.hasOwnProperty(k) && G.players[k]) { G.players[k].score += res.gains[k]; } }
      R.outcome = outcome; R.gains = res.gains; R.winner = res.winner; R.vote = null;
      G.phase = 'reveal';
      save();
      if (outcome.kind !== 'void') {
        stat(function (st) {
          st.rounds = (st.rounds || 0) + 1;
          if (res.winner === 'spies') { st.spyWins = (st.spyWins || 0) + 1; } else if (res.winner === 'civ') { st.civWins = (st.civWins || 0) + 1; }
        });
      }
      var loc = S.byId[R.loc];
      for (var i = 0; i < R.roster.length; i++) {
        var p = R.roster[i], e = G.players[p];
        if (!e || e.gone) { continue; }
        var g = res.gains[p] || 0, spy = isSpy(p), won = res.winner === (spy ? 'spies' : 'civ');
        var spyNames = R.spies.map(name).join(TV.L(' и ', ' and '));
        put(p, { type: 'message', state: outcome.kind === 'void' ? 'neutral' : (won || g > 0 ? 'good' : 'bad'), icon: g ? '+' + g : (spy ? '?' : '✕'),
                 title: outcome.kind === 'void' ? TV.L('Раунд не засчитан', 'The round doesn\'t count') : (spy ? (won ? TV.L('Шпион победил!', 'The spy wins!') : TV.L('Тебя раскрыли', 'You were caught')) : (won ? TV.L('Шпион пойман!', 'The spy is caught!') : TV.L('Шпион победил', 'The spy wins'))),
                 text: TV.L('Место: «', 'Place: “') + loc.name + TV.L('». ', '”. ') + (spy ? TV.L('Шпион этого раунда — ты.', 'You were the spy this round.') : (R.spies.length > 1 ? TV.L('Шпионы: ', 'Spies: ') : TV.L('Шпион: ', 'Spy: ')) + spyNames + '.') +
                       (g ? ' +' + S.pts(g) + '.' : '') }, 'msg');
      }
      toAll(function (e) { if (!inRound(e.id)) { room.send(e.id, waitView()); } });
      F.stopLater();
      call('closeDialogs');
      call('paintOpts');
      if (TV.current().name === 'round') { TV.replace('reveal'); }
    },
    gone: function (id) {
      if (!G || G.phase !== 'round' || !inRound(id)) { return; }
      if (isSpy(id)) {
        var still = G.R.spies.filter(function (p) { return G.players[p] && !G.players[p].gone; });
        if (!still.length) { TV.toast(TV.L('Шпион (', 'The spy (') + name(id) + TV.L(') покинул игру — раунд не засчитан', ') left the game — the round does not count'), 3500); F.voidRound('spy-left'); return; }
      }
      F.checkVote();
      F.paint();
    },
    voidRound: function (why) {
      F.finish({ kind: 'void', why: why });
    },

    /* timers that survive the round screen being covered by a dialog (TV.after would too, but these must
       also fire while the host looks at a sub-screen) */
    timers: [],
    later: function (ms, fn) { var t = window.setTimeout(function () { F.timers.splice(F.timers.indexOf(t), 1); if (G && G.phase === 'round') { fn(); } }, ms); F.timers.push(t); },
    stopLater: function () { while (F.timers.length) { window.clearTimeout(F.timers.pop()); } },
    paint: function () { call('paint'); }
  };
  S.party.flow = F;

  /* the round "heartbeat": the clock running out, vote deadlines. Runs on a plain interval so it keeps going
     under dialogs and sub-screens; it only acts while a round is on. */
  window.setInterval(function () {
    if (!G || G.phase !== 'round' || !G.R) { return; }
    var R = G.R;
    if (R.vote) {
      if ((R.vote.kind === 'acc' || R.vote.kind === 'fin') && !R.vote.done && Date.now() >= R.vote.endsAt + 800) { F.resolveVote(); }
      if (R.vote.kind === 'g2' && Date.now() >= R.vote.endsAt + 800) { F.finishGuess(); }
      return;
    }
    if (!R.paused && left() <= 0) { TV.sfx('win'); F.startFinal(); }
  }, 250);

  /* ================================================================== lobby */
  function chip(e, extra) {
    var c = el('div', 'sp-player' + (online(e.id) ? '' : ' is-off') + (extra || ''));
    el('i', 'sp-player-dot', null, c);
    el('span', 'sp-player-name', e.name, c);
    return c;
  }
  TV.screen('lobby', {
    render: function (root) {
      var self = this;
      root.classList.add('sp-lobby-screen');
      var ui = TV.layout(root, { sub: S.mode === 'fest' ? TV.L('Новогодний шпион · сбор агентов', 'Christmas Spy · agents assemble') : TV.L('Сбор агентов', 'Agents assemble'),
        hints: [['◀ ▶ ▲ ▼', TV.L('выбор', 'select')], ['OK', TV.L('открыть', 'open')], [TV.L('OK на игроке', 'OK on a player'), TV.L('удалить', 'remove')], [TV.L('Назад', 'Back'), TV.L('закрыть комнату', 'close the room')]] });
      this.hubChip = el('div', 'tv-chip sp-hubchip is-ok', TV.L('Хаб на связи', 'Hub connected'), ui.right);
      var wrap = el('div', 'sp-lobby', null, ui.body);
      var join = el('div', 'sp-join', null, wrap);
      this.qrBox = el('div', 'sp-qr', null, join);
      el('div', 'sp-file', TV.L('Код комнаты', 'Room code'), join);
      this.codeEl = el('div', 'sp-code', '····', join);
      this.urlEl = el('div', 'sp-url', '', join);

      var right = el('div', 'sp-lobby-right', null, wrap);
      var head = el('div', 'sp-lobby-head', null, right);
      this.countEl = el('div', 'tv-h2', TV.L('Агенты', 'Agents'), head);
      this.noteEl = el('div', 'tv-text tv-dim', '', head);
      this.grid = el('div', 'sp-players', null, right);
      var opts = el('div', 'sp-lobby-opts', null, right);
      this.optBtn = el('div', 'sp-optcard', null, opts);
      this.optBtn.setAttribute('data-focus', '');
      this.optBtn.setAttribute('data-id', 'options');
      el('div', 'sp-file', TV.L('Настройки игры', 'Game settings'), this.optBtn);
      this.optSets = el('div', 'sp-optcard-sets', '', this.optBtn);
      this.optSum = el('div', 'sp-optcard-sum', '', this.optBtn);
      this.optBtn.addEventListener('click', function () { TV.go('options'); });
      var btns = el('div', 'sp-lobby-btns', null, opts);
      this.startBtn = TV.button(TV.L('Начать игру', 'Start the game'), function () { self.start(); }, 'tv-btn--primary sp-start', { id: 'start', autofocus: true });
      btns.appendChild(this.startBtn);
      this.newBtn = TV.button(TV.L('Новая игра', 'New game'), function () { self.newGame(); }, 'sp-newgame', { id: 'newgame' });
      btns.appendChild(this.newBtn);
      this.couldStart = false;
      openRoom();
      if (info && G) { this.ready(); } else { this.paintOpts(); this.paintPlayers(); }
    },
    onShow: function () {
      listener = this;
      S.decor('game');
      if (info && G) { this.paintRoom(); this.paintPlayers(); }
      this.paintOpts();
      this.status(hubStatus);
    },
    onHide: function () { if (listener === this) { listener = null; } },
    ready: function () {
      if (G.phase === 'final') { resetGame(); toAll(function (e) { room.send(e.id, lobbyView()); }); }
      this.paintRoom(); this.paintPlayers(); this.paintOpts();
      if (info.resumed && G.started) {
        if (G.phase === 'round') { TV.toast(TV.L('Раунд восстановлен — играем дальше', 'Round restored — play on'), 3000); F.resumeAfterRestart(); TV.go('round'); }
        else if (G.phase === 'reveal') { TV.go('reveal'); }
        else { TV.toast(TV.L('Игра восстановлена', 'Game restored'), 2500); }
      }
    },
    players: function () { this.paintPlayers(); },
    status: function (s) {
      this.hubChip.className = 'tv-chip sp-hubchip ' + (s === 'connected' ? 'is-ok' : 'is-down');
      this.hubChip.textContent = s === 'connected' ? TV.L('Хаб на связи', 'Hub connected') : (s === 'offline' ? TV.L('Хаб не отвечает — ждём…', 'The hub is not answering — waiting…') : TV.L('Связь с хабом потеряна…', 'Lost the connection to the hub…'));
    },
    lost: function () { this.codeEl.textContent = '····'; TV.clear(this.qrBox); this.paintPlayers(); this.paintOpts(); },
    paintRoom: function () {
      if (!info || !info.code) { return; }
      this.codeEl.textContent = info.code;
      this.urlEl.textContent = TV.L('или открой ', 'or open ') + String(info.joinUrl).replace(/^https?:\/\//, '').replace(/\/\?r=.*$/, '') + TV.L(' и введи код', ' and enter the code');
      TV.clear(this.qrBox);
      this.qrBox.appendChild(Party.qr(info.joinUrl, 360));
    },
    paintOpts: function () {
      this.optSets.textContent = S.setsLabel();
      this.optSum.textContent = S.optsSummary();
      var ph = G && G.started ? G.phase : 'lobby';
      this.startBtn.textContent = ph === 'scores' ? TV.L('Продолжить · раунд ', 'Continue · round ') + (G.roundNo + 1) + TV.L(' из ', ' of ') + G.rounds
        : (ph === 'round' ? TV.L('Вернуться в раунд ', 'Back to round ') + G.roundNo : (ph === 'reveal' ? TV.L('Итоги раунда ', 'Results of round ') + G.roundNo : TV.L('Начать игру', 'Start the game')));
      this.newBtn.hidden = ph !== 'scores';
    },
    paintPlayers: function () {
      var self = this, list = G ? present() : [], i;
      var f = TV.focused(), keep = f && f.getAttribute('data-id'), wasPlayer = keep && keep.indexOf('p-') === 0;
      TV.clear(this.grid);
      this.countEl.textContent = list.length ? TV.L('Агенты · ', 'Agents · ') + list.length : TV.L('Агенты', 'Agents');
      this.noteEl.textContent = list.length >= S.MIN_PLAYERS ? (list.length > S.MAX_PLAYERS ? TV.L('В раунде будут первые ', 'The round takes the first ') + S.MAX_PLAYERS : TV.L('Можно начинать', 'Ready to start'))
        : (list.length ? TV.L('Нужно ещё ', 'Need ') + (S.MIN_PLAYERS - list.length) + TV.L(' — играют от трёх', ' more — 3 players minimum') : TV.L('Наведи камеру телефона на QR-код', 'Point your phone\'s camera at the QR code'));
      if (!list.length) {
        var empty = el('div', 'sp-empty', null, this.grid);
        el('div', 'sp-empty-step', [el('b', '', '1'), TV.L('Подключи телефон к домашнему Wi-Fi', 'Connect your phone to the home Wi-Fi')], empty);
        el('div', 'sp-empty-step', [el('b', '', '2'), TV.L('Наведи камеру на QR-код слева', 'Point the camera at the QR code on the left')], empty);
        el('div', 'sp-empty-step', [el('b', '', '3'), TV.L('Введи имя — и ты появишься здесь', 'Enter your name — and you will appear here')], empty);
      }
      for (i = 0; i < list.length; i++) {
        (function (e) {
          var c = chip(e);
          c.setAttribute('data-focus', '');
          c.setAttribute('data-id', 'p-' + e.id);
          if (G.started && e.score) { el('span', 'sp-player-note', String(e.score), c); }
          else if (!online(e.id)) { el('span', 'sp-player-note', TV.L('нет связи', 'offline'), c); }
          c.addEventListener('click', function () { self.playerMenu(e); });
          self.grid.appendChild(c);
        })(list[i]);
      }
      if (list.length > 8) { this.grid.classList.add('is-many'); } else { this.grid.classList.remove('is-many'); }
      var can = list.length >= S.MIN_PLAYERS || !!(G && G.started && (G.phase === 'round' || G.phase === 'reveal'));
      S.disable(this.startBtn, !can);
      if (TV.current().name !== 'lobby' || TV.dialogOpen()) { return; }
      var first = can && !this.couldStart;
      this.couldStart = can;
      if (first && TV.focus(this.startBtn, true)) { return; }
      if (wasPlayer && TV.focus('[data-id="' + keep + '"]', true)) { return; }
      var now = TV.focused();
      if (wasPlayer || !now || !document.body.contains(now) || now.hasAttribute('data-disabled')) {
        if (!(can && TV.focus(this.startBtn, true))) { TV.focus(this.optBtn, true); }
      }
    },
    playerMenu: function (e) {
      var self = this;
      TV.dialog({ title: e.name, text: G.started ? TV.L('Очков: ', 'Points: ') + e.score + TV.L('. Удалить из игры?', '. Remove from the game?') : TV.L('Удалить игрока из комнаты?', 'Remove the player from the room?'), buttons: [
        { label: TV.L('Удалить', 'Remove'), onPick: function () {
          kick(e.id); self.paintPlayers();
          TV.toast(e.name + TV.L(' больше не в игре', ' is out of the game'));
        } },
        { label: TV.L('Отмена', 'Cancel'), primary: true }
      ] });
    },
    start: function () {
      if (!G) { return; }
      if (G.started && G.phase === 'round') { TV.go('round'); return; }
      if (G.started && G.phase === 'reveal') { TV.go('reveal'); return; }
      if (present().length < S.MIN_PLAYERS) { TV.toast(TV.L('Нужно хотя бы ', 'At least ') + S.MIN_PLAYERS + TV.L(' игрока', ' players are needed')); return; }
      if (!G.started) { resetGame(); }
      if (startRound()) { TV.go('round'); }
    },
    newGame: function () {
      resetGame();
      toAll(function (e) { room.send(e.id, lobbyView()); });
      this.paintOpts(); this.paintPlayers();
      TV.focus(this.startBtn, true);
    },
    onKey: function (key) {
      if (key === TV.KEY.BACK) {
        TV.dialog({ title: TV.L('Закрыть комнату?', 'Close the room?'), text: TV.L('Телефоны отключатся, счёт этой игры пропадёт.', 'The phones will be disconnected and the score of this game will be lost.'),
          buttons: [{ label: TV.L('Остаться', 'Stay'), primary: true }, { label: TV.L('Закрыть и выйти', 'Close and exit'), onPick: function () { closeRoom(); TV.back(); } }] });
        return true;
      }
      return false;
    }
  });

  /* after a TV restart in the middle of a round: anything half-done on the phones is asked again */
  F.resumeAfterRestart = function () {
    var R = G.R, i;
    cur = {};
    F.stopLater();
    if (R.vote && (R.vote.kind === 'acc' || R.vote.kind === 'fin')) {
      var v = R.vote;
      R.vote = null;
      if (v.kind === 'acc') { if (v.by) { R.accused[v.by] = false; } F.startVote(v.by, v.target); } else { F.startFinal(); }
      return;
    }
    if (R.vote && (R.vote.kind === 'g2' || R.vote.kind === 'g1' || R.vote.kind === 'guessed')) {
      R.vote = { kind: 'guessed', first: R.guesser };
      F.finishGuess();
      return;
    }
    for (i = 0; i < R.roster.length; i++) {
      var p = R.roster[i];
      if (G.players[p] && !G.players[p].gone) { sendHidden(p, TV.L('Телевизор перезапустился — играем дальше', 'The TV restarted — play on')); }
    }
  };

  /* ================================================================== round */
  TV.screen('round', {
    render: function (root) {
      var self = this;
      if (!G || !G.R || G.phase !== 'round') { TV.after(0, function () { TV.replace('lobby'); }); return; }
      root.classList.add('sp-round-screen');
      var R = G.R;
      this.ui = TV.layout(root, { sub: TV.L('Раунд ', 'Round ') + R.n + TV.L(' из ', ' of ') + G.rounds, hints: this.hintList() });
      this.hubChip = el('div', 'tv-chip sp-hubchip is-down', '', this.ui.right);
      this.hubChip.hidden = true;
      el('div', 'tv-chip', [TV.L('Код', 'Code'), el('b', '', G.code || '')], this.ui.right);
      var wrap = el('div', 'sp-round', null, this.ui.body);

      var side = el('div', 'sp-side', null, wrap);
      var clock = el('div', 'sp-clock', null, side);
      this.clockNum = el('div', 'sp-clock-num', '', clock);
      this.clockBar = el('div', 'tv-progress tv-progress--thick', [el('div', 'tv-progress-bar')], clock);
      this.clockNote = el('div', 'sp-clock-note', '', clock);
      var first = el('div', 'sp-first', null, side);
      el('div', 'sp-file', TV.L('Первым спрашивает', 'First to ask'), first);
      el('div', 'sp-first-name', name(R.first), first);
      this.ask = el('div', 'sp-ask', null, side);
      el('div', 'sp-file', TV.L('Например', 'For example'), this.ask);
      this.askText = el('div', 'sp-ask-text', '', this.ask);
      this.qi = Math.floor(Math.random() * S.QUESTIONS.length);
      var btns = el('div', 'sp-side-btns', null, side);
      this.voteBtn = TV.button(TV.L('Голосование', 'Vote'), function () { self.hostVote(); }, 'sp-btn-vote', { id: 'vote' });
      this.pauseBtn = TV.button(TV.L('Пауза', 'Pause'), function () { self.pause(); }, '', { id: 'pause' });
      btns.appendChild(this.voteBtn); btns.appendChild(this.pauseBtn);

      var main = el('div', 'sp-main', null, wrap);
      this.fieldBox = el('div', 'sp-fieldbox', null, main);
      var fh = el('div', 'sp-field-head', null, this.fieldBox);
      el('div', 'sp-file', TV.L('Возможные места · ', 'Possible places · ') + R.field.length, fh);
      el('div', 'sp-field-sets', S.setsLabelOf(R.field), fh);
      var grid = el('div', 'sp-field sp-field--' + R.field.length, null, this.fieldBox);
      for (var i = 0; i < R.field.length; i++) {
        var c = el('div', 'sp-loc', null, grid);
        el('span', 'sp-loc-n', (i < 9 ? '0' : '') + (i + 1), c);
        var nm = el('span', 'sp-loc-name', S.byId[R.field[i]].name, c);
        if (S.byId[R.field[i]].name.length > 18) { nm.classList.add('is-long'); }
      }
      this.panel = el('div', 'sp-panel is-hidden', null, main);
      this.strip = el('div', 'sp-strip', null, this.ui.body);
      this.pausedLayer = null;
      this.voteBtn.setAttribute('data-autofocus', '');
      this.paint();
    },
    hintList: function () { return [['◀ ▶', TV.L('выбор', 'select')], ['OK', TV.L('нажать', 'press')], [TV.L('Назад', 'Back'), TV.L('пауза', 'pause')]]; },
    onShow: function () {
      var self = this;
      listener = this;
      S.decor('game');
      if (!G || G.phase !== 'round') { return; }
      this.status(hubStatus);
      this.paint();
      TV.every(250, function () { self.tick(); });
      TV.every(15000, function () { self.nextQuestion(); });
      this.nextQuestion();
      this.tick();
    },
    onHide: function () { if (listener === this) { listener = null; } },
    nextQuestion: function () { this.qi = (this.qi + 1) % S.QUESTIONS.length; this.askText.textContent = TV.L('«', '“') + S.QUESTIONS[this.qi] + TV.L('»', '”'); },
    tick: function () {
      if (!G || G.phase !== 'round' || !G.R) { return; }
      var R = G.R, ms = left(), total = R.mins * 60000;
      if (R.vote && (R.vote.kind === 'acc' || R.vote.kind === 'fin' || R.vote.kind === 'g2') && !R.vote.done) {
        var vl = Math.max(0, R.vote.endsAt - Date.now());
        if (this.voteClock) { this.voteClock.textContent = String(Math.ceil(vl / 1000)); }
      }
      if (R.vote && R.vote.kind === 'fin') { ms = 0; }
      this.clockNum.textContent = S.clock(ms);
      this.clockBar.firstChild.style.setProperty('--p', String(Math.max(0, Math.min(1, ms / total))));
      var urgent = ms <= 30000;
      this.clockNum.classList.toggle('is-urgent', urgent);
      this.clockBar.firstChild.classList.toggle('is-urgent', urgent);
      var sec = Math.ceil(ms / 1000);
      if (urgent && !R.paused && sec !== this.lastSec && sec > 0 && sec <= 10) { TV.sfx('tick'); }
      this.lastSec = sec;
      this.clockNote.textContent = R.vote ? (R.vote.kind === 'fin' ? TV.L('время вышло', 'time is up') : TV.L('часы стоят — голосование', 'clock stopped — voting')) : (R.paused ? TV.L('пауза', 'pause') : TV.L('осталось', 'left'));
    },
    status: function (s) {
      this.hubChip.hidden = s === 'connected';
      this.hubChip.textContent = s === 'offline' ? TV.L('Хаб не отвечает — ждём…', 'The hub is not answering — waiting…') : TV.L('Связь с хабом потеряна…', 'Lost the connection to the hub…');
    },
    players: function (e, isNew) {
      if (isNew && e && !inRound(e.id)) { TV.toast(e.name + TV.L(' в игре — со следующего раунда', ' plays from the next round')); }
      this.paintStrip();
      if (G && G.R && G.R.vote) { F.checkVote(); }
    },
    closeDialogs: function () {
      if (this.dlg) { this.dlg.close(); this.dlg = null; }
      if (this.dlg2) { this.dlg2.close(); this.dlg2 = null; }
    },
    lost: function () { TV.replace('lobby'); },
    event: function (e, ev) { F.onEvent(e, ev); },
    paint: function () {
      if (!G || G.phase !== 'round' || !G.R || !this.panel) { return; }
      var R = G.R, v = R.vote;
      this.paintStrip();
      this.ask.hidden = !!v;
      S.disable(this.voteBtn, !!v);
      this.voteBtn.textContent = v && v.kind === 'acc' && !v.done ? TV.L('Голосуем…', 'Voting…') : TV.L('Голосование', 'Vote');
      if (!v) {
        this.panel.classList.add('is-hidden');
        this.fieldBox.classList.remove('is-dim');
        if (R.last) { this.clockNote.textContent = ''; }
        if (TV.focused() && TV.focused().hasAttribute('data-disabled') && !TV.dialogOpen()) { TV.focus(this.voteBtn, true); }
        return;
      }
      if (TV.focused() === this.voteBtn && !TV.dialogOpen()) { TV.focus(this.pauseBtn, true); }
      this.fieldBox.classList.add('is-dim');
      var p = this.panel;
      TV.clear(p);
      p.className = 'sp-panel tv-anim-pop';
      this.voteClock = null;
      var i, voted = 0;
      if (v.kind === 'acc') {
        el('div', 'sp-file', v.by ? TV.L('Обвинение', 'Accusation') : TV.L('Голосование ведущего', 'Host\'s vote'), p);
        el('div', 'sp-panel-title', v.by ? name(v.by) + TV.L(' обвиняет: ', ' accuses ') + name(v.target) : name(v.target) + TV.L(' — шпион?', ' — the spy?'), p);
        if (!v.done) {
          for (i = 0; i < v.voters.length; i++) { if (v.votes[v.voters[i]] !== undefined) { voted++; } }
          el('div', 'sp-panel-text', TV.L('Голосуйте на телефонах. Нужно, чтобы согласились ', 'Vote on your phones. To convict, ') + (R.spies.length > 1 ? TV.L('все, кроме одного', 'everyone but one') : TV.L('все', 'everyone')) + TV.L('.', ' must agree.'), p);
          var row = el('div', 'sp-panel-row', null, p);
          el('div', 'sp-panel-big', voted + TV.L(' из ', ' of ') + v.voters.length, row);
          el('div', 'sp-panel-note', TV.L('проголосовали', 'voted'), row);
          this.voteClock = el('div', 'sp-panel-clock', '', row);
          this.ballots(p, v.voters, function (id) { return v.votes[id] !== undefined ? '✓' : ''; }, false);
        } else {
          el('div', 'sp-panel-verdict ' + (v.passed ? 'is-yes' : 'is-no'), v.passed ? TV.L('Единогласно: ', 'Unanimous: ') + name(v.target) + TV.L(' под подозрением!', ' is under suspicion!') : TV.L('Не все согласны: ', 'Not everyone agrees: ') + v.yes + TV.L(' за, ', ' yes, ') + v.no + TV.L(' против', ' no'), p);
          this.ballots(p, v.voters, function (id) { return v.votes[id] === 'yes' ? TV.L('за', 'yes') : (v.votes[id] === 'no' ? TV.L('против', 'no') : TV.L('молчит', 'silent')); }, true);
          if (!v.passed) { el('div', 'sp-panel-text', TV.L('Часы снова идут.', 'The clock is running again.'), p); }
        }
      } else if (v.kind === 'fin') {
        el('div', 'sp-file', TV.L('Финальное голосование', 'Final vote'), p);
        el('div', 'sp-panel-title', TV.L('Время вышло! Кто шпион?', 'Time is up! Who is the spy?'), p);
        if (!v.done) {
          for (i = 0; i < v.voters.length; i++) { if (v.votes[v.voters[i]] !== undefined) { voted++; } }
          el('div', 'sp-panel-text', TV.L('Каждый указывает на подозреваемого на своём телефоне.', 'Everyone picks a suspect on their phone.'), p);
          var row2 = el('div', 'sp-panel-row', null, p);
          el('div', 'sp-panel-big', voted + TV.L(' из ', ' of ') + v.voters.length, row2);
          el('div', 'sp-panel-note', TV.L('проголосовали', 'voted'), row2);
          this.voteClock = el('div', 'sp-panel-clock', '', row2);
          this.ballots(p, v.voters, function (id) { return v.votes[id] !== undefined ? '✓' : ''; }, false);
        } else {
          el('div', 'sp-panel-verdict ' + (v.top ? 'is-yes' : 'is-no'), v.top ? TV.L('Больше всех голосов: ', 'Most votes: ') + name(v.top) : TV.L('Голоса разделились — никого не осудили', 'The vote is split — nobody is convicted'), p);
          var counts = [], k;
          for (k in v.count) { if (v.count.hasOwnProperty(k)) { counts.push([k, v.count[k]]); } }
          counts.sort(function (a, b) { return b[1] - a[1]; });
          var bars = el('div', 'sp-bars', null, p);
          for (i = 0; i < counts.length && i < 5; i++) {
            var b = el('div', 'sp-bar' + (counts[i][0] === v.top ? ' is-top' : ''), null, bars);
            el('span', 'sp-bar-name', name(counts[i][0]), b);
            el('span', 'sp-bar-n', String(counts[i][1]), b);
          }
        }
      } else if (v.kind === 'g2' || v.kind === 'g1' || v.kind === 'guessed') {
        el('div', 'sp-file', TV.L('Шпион раскрылся', 'The spy reveals themselves'), p);
        el('div', 'sp-panel-title', name(v.first || R.guesser) + TV.L(' — шпион!', ' is a spy!'), p);
        var said = R.guesses && R.guesses[R.guesser];
        if (said) { el('div', 'sp-panel-verdict is-guess', TV.L('Версия шпиона: «', 'The spy guesses: “') + S.byId[said].name + TV.L('»', '”'), p); }
        if (v.kind === 'g2') {
          el('div', 'sp-panel-text', TV.L('Второй шпион тоже называет место на своём телефоне…', 'The second spy is naming a place on their phone too…'), p);
          var row3 = el('div', 'sp-panel-row', null, p);
          this.voteClock = el('div', 'sp-panel-clock', '', row3);
        } else {
          el('div', 'sp-panel-text', TV.L('Сейчас узнаем, угадал ли шпион…', 'Let\'s see if the spy got it right…'), p);
        }
      }
      this.tick();
    },
    ballots: function (parent, ids, mark, final) {
      var box = el('div', 'sp-ballots', null, parent);
      for (var i = 0; i < ids.length; i++) {
        var m = mark(ids[i]);
        var c = el('div', 'sp-ballot' + (m === '✓' ? ' is-in' : '') + (final ? (m === TV.L('за', 'yes') ? ' is-yes' : ' is-no') : ''), null, box);
        el('span', 'sp-ballot-name', name(ids[i]), c);
        if (m) { el('b', '', m, c); }
      }
    },
    paintStrip: function () {
      if (!G || !G.R || !this.strip) { return; }
      var R = G.R, i;
      TV.clear(this.strip);
      el('div', 'sp-strip-label', TV.L('Агенты', 'Agents'), this.strip);
      for (i = 0; i < R.roster.length; i++) {
        var e = G.players[R.roster[i]];
        if (!e) { continue; }
        var c = el('div', 'sp-pchip' + (online(e.id) && !e.gone ? '' : ' is-off'), null, this.strip);
        el('span', '', e.name, c);
        if (R.accused[e.id]) { el('b', 'sp-pchip-mark', '⚑', c); }
      }
      var late = present().filter(function (e) { return !inRound(e.id); });
      for (i = 0; i < late.length; i++) { el('div', 'sp-pchip sp-pchip--late', late[i].name + TV.L(' · ждёт', ' · waiting'), this.strip); }
      /* names are never squeezed: chips that do not fit are folded into «+N» */
      var chips = this.strip.querySelectorAll('.sp-pchip'), hidden = 0, more = null, k = chips.length;
      while (k > 1 && this.strip.scrollWidth > this.strip.clientWidth + 1) {
        k--;
        this.strip.removeChild(chips[k]);
        hidden++;
        if (!more) { more = el('div', 'sp-pchip sp-pchip--late', '', this.strip); }
        more.textContent = '+' + hidden;
      }
    },

    /* host actions */
    hostVote: function () {
      var self = this, R = G.R;
      if (R.vote) { return; }
      var grid = el('div', 'sp-suspects');
      var list = R.roster.filter(function (p) { return G.players[p] && !G.players[p].gone; });
      var dlg = null;
      for (var i = 0; i < list.length; i++) {
        (function (id) {
          var b = TV.button(name(id), function () { if (dlg) { dlg.close(); } if (G.phase === 'round' && !G.R.vote) { F.startVote(null, id); } }, 'sp-suspect', { id: 'sus-' + id });
          if (i === 0) { b.setAttribute('data-autofocus', ''); }
          grid.appendChild(b);
        })(list[i]);
      }
      dlg = this.dlg = TV.dialog({ title: TV.L('Кого подозреваем?', 'Who do we suspect?'), text: TV.L('Остальные проголосуют на телефонах. Часы остановятся.', 'The others vote on their phones. The clock stops.'), content: grid, wide: true,
                        buttons: [{ label: TV.L('Отмена', 'Cancel') }] });
      var firstBtn = grid.querySelector('.sp-suspect');
      if (firstBtn) { TV.focus(firstBtn, true); }
    },
    pause: function () {
      var self = this, R = G.R;
      var wasRunning = !R.paused && !R.vote;
      if (wasRunning) { pauseClock(); this.tick(); }
      function resume() { if (wasRunning && G && G.phase === 'round' && !G.R.vote) { resumeClock(); } }
      this.dlg = TV.dialog({ title: TV.L('Пауза', 'Pause'), text: R.vote ? TV.L('Идёт голосование — оно продолжится.', 'A vote is in progress — it will continue.') : TV.L('Часы стоят, пока открыто это окно.', 'The clock is stopped while this window is open.'), onClose: resume, buttons: [
        { label: TV.L('Продолжить', 'Continue'), primary: true, onPick: resume },
        { label: TV.L('Голосование сейчас', 'Vote now'), onPick: function () { if (G.phase === 'round' && !G.R.vote) { F.startFinal(); } } },
        { label: TV.L('Отменить раунд', 'Cancel the round'), onPick: function () {
          self.dlg2 = TV.dialog({ title: TV.L('Отменить раунд?', 'Cancel the round?'), text: TV.L('Очки за него никто не получит.', 'Nobody gets points for it.'), buttons: [
            { label: TV.L('Нет', 'No'), primary: true, onPick: resume },
            { label: TV.L('Отменить', 'Cancel it'), onPick: function () { F.voidRound('host'); } }], onClose: resume });
        } },
        { label: TV.L('К игрокам и настройкам', 'To players and settings'), onPick: function () {
          resume();
          TV.back();
        } }
      ] });
    },
    onKey: function (key) {
      if (key === TV.KEY.BACK) { this.pause(); return true; }
      return false;
    }
  });
  S.setsLabelOf = function (field) {
    var seen = [], i;
    for (i = 0; i < field.length; i++) { var s = S.byId[field[i]].set; if (seen.indexOf(s) < 0) { seen.push(s); } }
    return seen.map(function (s) { return S.set(s) ? S.set(s).name : s; }).join(' · ');
  };

  /* 1.0.1: the TV's buttons on the phones too — a majority of the phones presses them (party.js voteButtons) */
  function phoneVote(buttons, key, parent) {
    if (!room || !present().length) { return null; }
    var nv = room.voteButtons(buttons, { key: key });
    if (nv && parent) { el('div', 'sp-vote', [nv.badge()], parent); }
    return nv;
  }
  function unvote() { if (room && room.vote()) { room.nextVote(null); } }

  /* ================================================================== reveal */
  var HEAD = {
    caught: [TV.L('Шпион пойман', 'Spy caught'), 'is-civ'], wrong: [TV.L('Осудили невиновного', 'Wrong suspect'), 'is-spy'], escaped: [TV.L('Шпион ускользнул', 'The spy got away'), 'is-spy'],
    guessOk: [TV.L('Шпион угадал место', 'Place guessed'), 'is-spy'], guessBad: [TV.L('Шпион промахнулся', 'Spy missed'), 'is-civ'], void: [TV.L('Раунд не засчитан', 'Doesn\'t count'), '']
  };
  TV.screen('reveal', {
    render: function (root) {
      var self = this;
      if (!G || !G.R || G.phase !== 'reveal') { TV.after(0, function () { TV.replace('lobby'); }); return; }
      var R = G.R, o = R.outcome, loc = S.byId[R.loc], i;
      root.classList.add('sp-reveal-screen');
      var ui = TV.layout(root, { sub: TV.L('Раунд ', 'Round ') + R.n + TV.L(' из ', ' of ') + G.rounds + TV.L(' · вскрываем', ' · the reveal'), hints: [['OK', TV.L('дальше', 'next')], [TV.L('Назад', 'Back'), TV.L('к счёту', 'to the score')]] });
      var key = o.kind === 'guess' ? (R.winner === 'spies' ? 'guessOk' : 'guessBad') : o.kind;
      var wrap = el('div', 'sp-reveal', null, ui.body);

      var doss = el('div', 'sp-dossier sp-reveal-doss tv-anim-rise', null, wrap);
      el('div', 'sp-file', R.spies.length > 1 ? TV.L('Шпионы', 'Spies') : TV.L('Шпион', 'The spy'), doss);
      var names = el('div', 'sp-reveal-spies', null, doss);
      for (i = 0; i < R.spies.length; i++) { el('div', 'sp-reveal-spy' + (R.spies.length > 1 ? ' is-two' : ''), name(R.spies[i]), names); }
      el('div', 'sp-file tv-mt-2', TV.L('Место', 'Place'), doss);
      el('div', 'sp-reveal-loc' + (loc.name.length > 18 ? ' is-long' : ''), loc.name, doss);
      this.stampEl = S.stamp(HEAD[key][0], 'sp-reveal-stamp ' + HEAD[key][1], doss);

      var side = el('div', 'sp-reveal-side', null, wrap);
      el('div', 'sp-reveal-why', this.why(R, o), side);
      var list = el('div', 'sp-roles' + (R.roster.length > 4 ? ' is-two' : '') + (R.roster.length > 8 ? ' is-many' : ''), null, side);
      for (i = 0; i < R.roster.length; i++) {
        var id = R.roster[i], e = G.players[id];
        if (!e) { continue; }
        var spy = isSpy(id), g = R.gains ? R.gains[id] || 0 : 0;
        var row = el('div', 'sp-role' + (spy ? ' is-spy' : '') + (e.gone ? ' is-off' : ''), null, list);
        row.style.animationDelay = (300 + i * 80) + 'ms';
        var t = el('div', 'sp-role-text', null, row);
        el('div', 'sp-role-name', e.name, t);
        el('div', 'sp-role-what', spy ? TV.L('шпион', 'spy') : (R.roles ? R.roles_[id] : TV.L('местный', 'local')), t);
        el('div', 'sp-role-gain' + (g ? ' is-plus' : ''), g ? '+' + g : '0', row);
      }
      var btns = el('div', 'sp-reveal-btns', null, side);
      btns.appendChild(TV.button(G.roundNo >= G.rounds ? TV.L('Итоги игры', 'Final results') : TV.L('Счёт', 'Score'), function () { self.next(); }, 'tv-btn--primary', { autofocus: true, id: 'next' }));
      phoneVote(btns.children, 'rv' + R.n, side);
      TV.after(250, function () { TV.sfx(R.winner === 'civ' ? 'good' : (R.winner ? 'win' : 'bad')); });
    },
    why: function (R, o) {
      var said = o.said && R.guesser ? o.said[R.guesser] : null;
      switch (o.kind) {
        case 'caught': return o.how === 'acc' ? (o.by ? TV.L('Точное обвинение: ', 'Spot on: ') + name(o.by) + ' → ' + name(o.target) + TV.L('. Все согласились!', '. Everyone agreed!') : TV.L('Все согласились с ведущим — и не зря.', 'Everyone agreed with the host — and rightly so.')) : TV.L('Финальное голосование вычислило шпиона.', 'The final vote found the spy.');
        case 'wrong': return TV.L('Осудили: ', 'Convicted: ') + name(o.target) + TV.L('. А это мирный игрок', '. But they were a local') + (R.roles ? ' — ' + R.roles_[o.target].toLowerCase() : '') + '.';
        case 'escaped': return o.how === 'fin' ? TV.L('Голоса разделились — шпион растворился в толпе.', 'The vote was split — the spy melted into the crowd.') : TV.L('Время вышло, а шпиона так и не нашли.', 'Time ran out and the spy was never found.');
        case 'guess': return TV.L('Версия шпиона ', 'Spy ') + name(R.guesser) + TV.L(': «', ' guessed “') + (said ? S.byId[said].name : '?') + TV.L('»', '”') + (R.winner === 'spies' ? (said === R.loc ? TV.L(' — в точку!', ' — spot on!') : TV.L('. Мимо, но второй шпион угадал.', '. Wrong, but the second spy got it.')) : TV.L(' — мимо.', ' — wrong.'));
        default: return o.why === 'spy-left' ? TV.L('Шпион покинул игру.', 'The spy left the game.') : TV.L('Ведущий отменил раунд.', 'The host cancelled the round.');
      }
    },
    onShow: function () { listener = this; S.decor('game'); },
    onHide: function () { if (listener === this) { listener = null; } },
    next: function () {
      unvote();
      G.phase = G.roundNo >= G.rounds ? 'final' : 'scores';
      save();
      toAll(function (e) { room.send(e.id, scoreView(e)); });
      if (G.phase === 'final') {
        var top = standings()[0];
        if (!G.counted) { G.counted = true; save(); stat(function (st) { st.games = (st.games || 0) + 1; if (top) { st.lastWinner = top.name; } }); }
        TV.replace('final');
      } else { TV.replace('scores'); }
    },
    players: function () {},
    onKey: function (key) { if (key === TV.KEY.BACK) { this.next(); return true; } return false; }
  });

  /* ================================================================== scores */
  function table(parent, gains, spies, big) {
    var rows = standings(), i;
    var box = el('div', 'sp-table' + (big ? ' is-big' : '') + (rows.length > 7 ? ' is-two' : ''), null, parent);
    if (rows.length > 7) { box.style.gridTemplateRows = 'repeat(' + Math.ceil(rows.length / 2) + ', auto)'; box.style.gridAutoFlow = 'column'; }
    for (i = 0; i < rows.length; i++) {
      var e = rows[i], g = gains ? gains[e.id] || 0 : 0;
      var r = el('div', 'sp-trow tv-anim-rise', null, box);
      r.style.animationDelay = (i * 30) + 'ms';
      el('span', 'sp-trow-place', String(i + 1), r);
      el('span', 'sp-trow-name', e.name, r);
      if (spies && spies.indexOf(e.id) >= 0) { el('span', 'sp-trow-tag', TV.L('шпион', 'spy'), r); }
      if (g) { el('span', 'sp-trow-gain', '+' + g, r); }
      el('span', 'sp-trow-score', String(e.score), r);
    }
    return box;
  }
  TV.screen('scores', {
    render: function (root) {
      var self = this;
      if (!G || !G.started) { TV.after(0, function () { TV.replace('lobby'); }); return; }
      var R = G.R;
      var ui = TV.layout(root, { sub: TV.L('Счёт после раунда ', 'Score after round ') + G.roundNo + TV.L(' из ', ' of ') + G.rounds, hints: [['◀ ▶', TV.L('выбор', 'select')], ['OK', TV.L('нажать', 'press')], [TV.L('Назад', 'Back'), TV.L('к игрокам', 'to players')]] });
      var wrap = el('div', 'sp-scores', null, ui.body);
      el('div', 'sp-file', TV.L('Сводка', 'Summary'), wrap);
      el('div', 'tv-h1 sp-scores-title', TV.L('Таблица агентов', 'Agent standings'), wrap);
      table(wrap, R ? R.gains : null, R ? R.spies : null, present().length <= 6);
      var btns = el('div', 'sp-scores-btns', null, wrap);
      btns.appendChild(TV.button(TV.L('Следующий раунд · ', 'Next round · ') + (G.roundNo + 1) + TV.L(' из ', ' of ') + G.rounds, function () { self.go(); }, 'tv-btn--primary', { autofocus: true, id: 'next' }));
      btns.appendChild(TV.button(TV.L('Игроки и настройки', 'Players and settings'), function () { TV.back(); }, '', { id: 'lobby' }));
      phoneVote([btns.children[0]], 'sc' + G.roundNo, btns);
    },
    onShow: function () { listener = this; S.decor('game'); },
    onHide: function () { if (listener === this) { listener = null; } },
    go: function () {
      unvote();
      if (startRound()) { TV.replace('round'); }
    },
    players: function (e, isNew) { if (isNew && e) { TV.toast(e.name + TV.L(' присоединился', ' joined')); } }
  });

  /* ================================================================== final */
  TV.screen('final', {
    render: function (root) {
      var self = this;
      if (!G) { TV.after(0, function () { TV.replace('lobby'); }); return; }
      root.classList.add('sp-final-screen');
      var ui = TV.layout(root, { sub: TV.L('Итоги игры', 'Final results'), hints: [['◀ ▶', TV.L('выбор', 'select')], ['OK', TV.L('нажать', 'press')], [TV.L('Назад', 'Back'), TV.L('к игрокам', 'to players')]] });
      var rows = standings(), i;
      var wrap = el('div', 'sp-final', null, ui.body);
      var pod = el('div', 'sp-podium', null, wrap);
      var order = rows.length >= 3 ? [1, 0, 2] : (rows.length === 2 ? [1, 0] : [0]);
      for (i = 0; i < order.length; i++) {
        var r = rows[order[i]];
        var col = el('div', 'sp-pod sp-pod--' + (order[i] + 1) + ' tv-anim-rise', null, pod);
        col.style.animationDelay = (order[i] === 0 ? 600 : (order[i] === 1 ? 300 : 0)) + 'ms';
        if (order[i] === 0) { S.stamp(TV.L('Агент года', 'Agent of the year'), 'sp-pod-stamp', col); }
        el('div', 'sp-pod-name' + (r.name.length > 9 ? ' is-long' : ''), r.name, col);
        el('div', 'sp-pod-score', S.pts(r.score), col);
        var block = el('div', 'sp-pod-block', null, col);
        el('div', 'sp-pod-place', String(order[i] + 1), block);
      }
      var right = el('div', 'sp-final-right', null, wrap);
      if (rows.length > 3) {
        var rest = el('div', 'sp-final-rest', null, right);
        var upto = rows.length > 8 ? 7 : rows.length;
        for (i = 3; i < upto; i++) {
          var line = el('div', 'sp-trow', null, rest);
          el('span', 'sp-trow-place', String(i + 1), line);
          el('span', 'sp-trow-name', rows[i].name, line);
          el('span', 'sp-trow-score', String(rows[i].score), line);
        }
        if (rows.length > upto) { el('div', 'sp-final-more', TV.L('и ещё ', 'and ') + (rows.length - upto) + ' ' + S.plural(rows.length - upto, TV.L('агент', 'more agent'), TV.L('агента', 'more agents'), TV.L('агентов', 'more agents')), rest); }
      } else {
        el('p', 'tv-lead sp-final-note', TV.L('Сыграно раундов: ', 'Rounds played: ') + G.roundNo + TV.L('. Шпионы всё ещё среди нас.', '. The spies are still among us.'), right);
      }
      var btns = el('div', 'sp-final-btns', null, right);
      btns.appendChild(TV.button(TV.L('Ещё раунд', 'One more round'), function () { self.more(); }, 'tv-btn--primary', { autofocus: true, id: 'more' }));
      btns.appendChild(TV.button(TV.L('Новая игра', 'New game'), function () { self.again(); }, '', { id: 'again' }));
      btns.appendChild(TV.button(TV.L('В меню', 'Menu'), function () { closeRoom(); TV.home(); }, '', { id: 'menu' }));
      phoneVote(btns.children, 'final' + G.roundNo + ':' + Date.now(), ui.right);    /* in the header: the column may be full */
      TV.after(900, function () { TV.sfx('win'); });
    },
    onShow: function () { listener = this; S.decor('game'); },
    onHide: function () { if (listener === this) { listener = null; } },
    more: function () {
      unvote();
      G.rounds = G.roundNo + 1;
      if (startRound()) { TV.replace('round'); }
      else { G.rounds = G.roundNo; }
    },
    again: function () {
      unvote();
      resetGame();
      toAll(function (e) { room.send(e.id, lobbyView()); });
      TV.back();
    },
    players: function () {},
    onKey: function (key) { if (key === TV.KEY.BACK) { this.again(); return true; } return false; }
  });
})();
