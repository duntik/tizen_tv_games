/* «Квиз» — the phone mode: room on the party hub, lobby, the show (rounds), scoreboard. */
(function () {
  'use strict';
  var Q = Quiz, L = Quiz.L;
  var el = TV.el;

  var room = null;        /* Party room handle */
  var info = null;        /* {code, joinUrl, resumed} */
  var G = null;           /* persisted game state, TV.store 'party' */
  var listener = null;    /* the screen that currently reacts to room events */
  var hubStatus = 'connected';

  function fresh(code) {
    return { code: code, phase: 'lobby', players: {}, order: [], teamScores: [0, 0, 0, 0],
             plan: null, idx: 0, teams: 0, secs: 20, rev: 0, fest: Q.mode === 'fest' };
  }
  function save() { if (G) { TV.store.set('party', G); } }
  function call(name, a, b) { if (listener && listener[name]) { listener[name](a, b); } }

  /* ------------------------------------------------ phone views of the show (1.2.0)
     Every view the show sends goes through sendView / patchView, which remember, per player, the current view and —
     if it has a running timer and is still waiting for the player — when it was sent and for how many seconds.
     That is what a pause needs: it locks exactly those views and takes their timers off, and the resume gives each
     one its timer back, lengthened by the pause (the hubs count a timer from the moment the view was first sent). */
  var cur = {};      /* player id -> {id, at}: the current view and when the TV sent it (TV clock) */
  var timed = {};    /* player id -> {id, at, secs, repeat, done, pausedMs}: a timed view still open for the player */
  function sendView(ids, v) {
    if (!room) { return; }
    var list = typeof ids === 'string' ? [ids] : ids, i, pid, now = Date.now(), old;
    for (i = 0; i < list.length; i++) {
      pid = list[i];
      old = cur[pid];
      if (!old || old.id !== v.id) { cur[pid] = { id: v.id, at: now }; }
      if (v.timer && typeof v.timer.seconds === 'number' && !v.locked) {
        /* the same id again keeps the hub's «sent» (and so the start of the timer) */
        var t = timed[pid] && timed[pid].id === v.id ? timed[pid] : { id: v.id, at: cur[pid].at, pausedMs: 0 };
        t.secs = v.timer.seconds; t.repeat = !!v.repeat; t.done = false;
        timed[pid] = t;
      } else { delete timed[pid]; }
    }
    room.send(ids, v);
  }
  function patchView(ids, p) {
    if (!room) { return; }
    var list = typeof ids === 'string' ? [ids] : ids, i, pid, t;
    for (i = 0; i < list.length; i++) {
      pid = list[i]; t = timed[pid];
      if (p.reveal || p.locked) { if (t) { t.done = true; } }
      if (p.timer === null) { delete timed[pid]; }
      else if (p.timer && cur[pid]) {
        if (!t || t.id !== cur[pid].id) { t = timed[pid] = { id: cur[pid].id, at: cur[pid].at, pausedMs: 0, repeat: false }; }
        t.secs = p.timer.seconds; t.done = false;
      }
    }
    room.update(ids, p);
  }
  /* an event from a phone: answers to a timed view close it; the speed of an answer does not count the pauses */
  function seenEvent(pid, ev) {
    var t = timed[pid];
    if (!t || ev.view_id !== t.id) { return; }
    if (t.pausedMs && typeof ev.ms === 'number') { ev.ms = Math.max(0, ev.ms - t.pausedMs); }
    if (!t.repeat && (ev.type === 'answer' || ev.type === 'submit' || ev.type === 'press')) { t.done = true; }
  }
  function forgetViews() { cur = {}; timed = {}; }

  /* ------------------------------------------------------------- players */
  function entries() {
    var out = [], i, e;
    if (!G) { return out; }
    for (i = 0; i < G.order.length; i++) { e = G.players[G.order[i]]; if (e) { out.push(e); } }
    return out;
  }
  function present() {             /* still in the game (not left for good) */
    var all = entries(), out = [];
    for (var i = 0; i < all.length; i++) { if (!all[i].gone) { out.push(all[i]); } }
    return out;
  }
  function online(id) { var p = room && room.player(id); return !!(p && p.online); }
  function teamCount() { return G.phase === 'lobby' ? Q.cfg.teams : G.teams; }
  function smallestTeam() {
    var n = teamCount(), counts = [], i, best = 0, list = present();
    if (!n) { return 0; }
    for (i = 0; i < n; i++) { counts.push(0); }
    for (i = 0; i < list.length; i++) { if (list[i].team < n) { counts[list[i].team]++; } }
    for (i = 1; i < n; i++) { if (counts[i] < counts[best]) { best = i; } }
    return best;
  }
  function ensure(hp) {
    var e = G.players[hp.id];
    if (!e) {
      e = G.players[hp.id] = { id: hp.id, name: hp.name, score: 0, streak: 0, right: 0, team: 0, gone: false };
      e.team = smallestTeam();
      G.order.push(hp.id);
    }
    e.name = hp.name;
    e.gone = false;
    return e;
  }
  function drop(id) {
    delete G.players[id];
    var i = G.order.indexOf(id);
    if (i >= 0) { G.order.splice(i, 1); }
  }
  function rebalance() {
    var list = present(), n = Q.cfg.teams || 1;
    for (var i = 0; i < list.length; i++) { list[i].team = i % n; }
  }
  function scoreText(e) { return Q.fmt(e.score) + L(' очк.', ' pts'); }
  function teamName(t) { return Q.EN ? Q.TEAMS[t].name : '«' + Q.TEAMS[t].name + '»'; }

  /* ------------------------------------------------------- phone views */
  function lobbyView(e) {
    if (!Q.cfg.teams) {
      return { type: 'lobby', header: Q.title(), text: L('Ждём остальных. Смотри на экран телевизора — скоро начнём.', 'Waiting for the others. Watch the TV — we start soon.') };
    }
    var opts = [];
    for (var t = 0; t < Q.cfg.teams; t++) { opts.push({ id: 't' + t, text: Q.TEAMS[t].name, color: Q.TEAMS[t].color }); }
    return { type: 'choice', id: 'team-' + G.rev, repeat: true, header: Q.title() + L(' · команды', ' · teams'),
             title: L('Команды', 'Teams'), text: L('Ты в команде ', 'You are in team ') + teamName(e.team) + L('. Можно выбрать другую:', '. You can pick another:'), options: opts };
  }
  function waitView() {
    return { type: 'message', header: Q.title(), title: L('Игра уже идёт', 'A game is on'), text: L('Со следующего вопроса ты в деле. Пока смотри на экран.', 'You join from the next question. Watch the screen for now.'), icon: '…' };
  }
  function greet(e) {
    if (!room) { return; }
    room.send(e.id, G.phase === 'lobby' ? lobbyView(e) : waitView());
  }
  function sendLobbyViews() {
    var list = present();
    G.rev++;
    for (var i = 0; i < list.length; i++) { room.send(list[i].id, lobbyView(list[i])); }
  }

  /* ----------------------------------------------------------------- room */
  function openRoom() {
    if (room) { return; }
    hubStatus = 'connected';
    room = Party.host({ game: Q.GAME, title: Q.title() }, {
      onReady: function (i) {
        info = i;
        var saved = TV.store.get('party', null);
        if (i.resumed && saved && saved.code === i.code && saved.players) { G = saved; }
        else { G = fresh(i.code); }
        save();
        call('ready');
      },
      onJoin: function (p) {
        if (!G) { return; }
        var isNew = !G.players[p.id];
        var e = ensure(p);
        save();
        greet(e);
        if (isNew) { TV.sfx('ok'); }
        call('players', e, isNew);
      },
      onRejoin: function (p) { if (G && G.players[p.id]) { call('players'); } },
      onLeave: function (p) {
        if (!G || !G.players[p.id]) { return; }
        if (p.gone) {
          if (G.phase === 'lobby') { drop(p.id); } else { G.players[p.id].gone = true; }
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
          if (!here[all[i].id]) {
            if (G.phase === 'lobby') { drop(all[i].id); } else { all[i].gone = true; }
          }
        }
        save();
        call('players');
      },
      onEvent: function (p, ev) {
        if (!G) { return; }
        var e = G.players[p.id];
        if (!e) { return; }
        if (G.phase === 'lobby') {
          if (ev.type === 'answer' && ev.view_id === 'team-' + G.rev && /^t\d$/.test(String(ev.value))) {
            var t = +String(ev.value).charAt(1);
            if (t < Q.cfg.teams) {
              e.team = t; save();
              room.update(e.id, { text: L('Ты в команде ', 'You are in team ') + teamName(t) + L('. Можно выбрать другую:', '. You can pick another:') });
              call('players');
            }
          }
          return;
        }
        seenEvent(p.id, ev);
        call('event', e, ev);
      },
      onStatus: function (s) { hubStatus = s; call('status', s); },
      onError: function (err) {
        if (err && err.code === 'room_lost') {
          TV.toast(L('Комната пропала на хабе — создаём новую', 'The room vanished from the hub — making a new one'), 3500);
          info = null;
          G = fresh(null);
          call('lost');
        } else if (err && err.code === 'replaced') {
          TV.toast(L('Эта комната открыта на другом экране', 'This room is open on another screen'), 3500);
        }
      }
    });
  }
  function closeRoom() {
    forgetViews();
    if (room) { try { room.close(); } catch (e) { /* ignore */ } }
    room = null; info = null; G = null; listener = null;
    TV.store.remove('party');
  }
  function resetGame() {
    var all = entries(), i;
    for (i = 0; i < all.length; i++) {
      if (all[i].gone) { drop(all[i].id); } else { all[i].score = 0; all[i].streak = 0; all[i].right = 0; }
    }
    G.phase = 'lobby'; G.plan = null; G.idx = 0; G.teamScores = [0, 0, 0, 0];
    save();
  }
  /* which content pool a round kind takes its question from */
  var POOL = { choice: 'choice', buzzer: 'choice', duel: 'choice', stake: 'choice', number: 'number', image: 'image',
               tf: 'tf', order: 'order', odd: 'odd', clues: 'clues', multi: 'multi', letters: 'letters' };
  function buildPlan() {
    var n = Q.byId(Q.LENGTHS, Q.cfg.len).n;
    var filter = { cats: Q.cfg.cats, diff: Q.cfg.diff };
    var players = present().length;
    /* in the festive mode a kind is used only if it has festive content (no widening to other topics) */
    function onTopic(type, cats) {
      var list = Q.pool[type] || [], c = 0, i;
      for (i = 0; i < list.length; i++) { if (cats.indexOf(list[i].category) >= 0 && Q.usable(list[i])) { c++; } }
      return c;
    }
    /* 1.2.0: with topics chosen, a special round with content of its own (pictures, «Правда или ложь»…) is played
       only if that content has enough on those topics — a «Супергерои» game does not get a history «По порядку» */
    function avail(kind) {
      if (kind === 'duel') { return players >= 2; }
      var needN = kind === 'tf' ? Q.TF_COUNT : 1;
      if (Q.mode === 'fest' && POOL[kind] !== 'choice') { return onTopic(POOL[kind], [Q.FEST.id]) >= needN * 2; }
      if (filter.cats && filter.cats.length && POOL[kind] !== 'choice') { return onTopic(POOL[kind], filter.cats) >= needN * 2; }
      return Q.poolSize(POOL[kind]) >= needN;
    }
    var kinds = Q.plan(n, Q.cfg.rounds, Math.random, avail);
    if (Q.testKinds) { kinds = Q.testKinds.slice(0); n = kinds.length; }     /* test hook: a fixed plan */
    var need = {}, got = {}, i, k, pool;
    for (i = 0; i < n; i++) { pool = POOL[kinds[i]]; need[pool] = (need[pool] || 0) + (kinds[i] === 'tf' ? Q.TF_COUNT : 1); }
    for (k in need) {
      if (!need.hasOwnProperty(k)) { continue; }
      got[k] = Q.pick(k, need[k], { cats: filter.cats, diff: filter.diff, genShare: k === 'image' ? 0.6 : 0.4 });
    }
    if (!got.choice) { got.choice = []; }
    var used = {};
    for (k in got) { if (got.hasOwnProperty(k)) { for (i = 0; i < got[k].length; i++) { used[got[k][i].id] = 1; } } }
    /* a kind without content falls back to an ordinary question, picked on demand (no repeats) */
    function oneChoice() {
      var r = got.choice.shift() || Q.pick('choice', 1, { cats: filter.cats, diff: filter.diff, exclude: used })[0];
      if (r) { used[r.id] = 1; }
      return r;
    }
    var plan = [], raw, q, list;
    for (i = 0; i < n; i++) {
      pool = POOL[kinds[i]];
      if (kinds[i] === 'tf') {
        list = got.tf.length >= Q.TF_COUNT ? got.tf.splice(0, Q.TF_COUNT) : null;
        if (list) {
          q = { id: 'tf:' + list[0].id, type: 'tfset', cat: list[0].category, diff: list[0].difficulty, text: '', expl: '', items: [] };
          for (k = 0; k < list.length; k++) { q.items.push(Q.prepare(list[k])); }
          plan.push({ kind: 'tf', q: q });
          continue;
        }
        kinds[i] = 'choice'; pool = 'choice';
      }
      raw = pool === 'choice' ? oneChoice() : (got[pool] && got[pool].length ? got[pool].shift() : null);
      if (!raw && pool !== 'choice') { kinds[i] = 'choice'; raw = oneChoice(); }
      if (!raw) { break; }
      plan.push({ kind: kinds[i], q: Q.prepare(raw) });
    }
    if (Q.testPlan) { Q.testPlan(plan); }                                  /* test hook */
    return plan;
  }

  /* standings: players (or teams) sorted by score */
  function standings() {
    var rows = [], list = entries(), i, t, n = G.teams;
    if (n) {
      var members = [];
      for (t = 0; t < n; t++) { members.push([]); }
      for (i = 0; i < list.length; i++) { if (list[i].team < n) { members[list[i].team].push(list[i].name); } }
      for (t = 0; t < n; t++) {
        if (!members[t].length) { continue; }
        rows.push({ id: 'team' + t, name: Q.TEAMS[t].name, score: G.teamScores[t] || 0, color: Q.color(Q.TEAMS[t].color),
                    note: members[t].slice(0, 4).join(', ') + (members[t].length > 4 ? ' +' + (members[t].length - 4) : ''), team: t });
      }
    } else {
      for (i = 0; i < list.length; i++) { rows.push({ id: list[i].id, name: list[i].name, score: list[i].score, gone: list[i].gone }); }
    }
    rows.sort(function (a, b) { return b.score - a.score; });
    return rows;
  }
  function placeOf(rows, id) {
    for (var i = 0; i < rows.length; i++) { if (rows[i].id === id) { return i + 1; } }
    return rows.length;
  }

  /* what show2.js (the new round types) needs from this file */
  Q.P = {
    G: function () { return G; }, room: function () { return room; }, online: online, present: present, entries: entries,
    save: save, scoreText: scoreText, teamName: teamName, send: sendView, update: patchView
  };

  /* =================================================================== lobby */
  TV.screen('lobby', {
    render: function (root) {
      var self = this;
      root.classList.add('qz-lobby-screen');
      Q.studio(root, 'lobby');
      var ui = TV.layout(root, { sub: Q.mode === 'fest' ? L('Новогодний квиз', 'Christmas quiz') : L('Игра с телефонами', 'Game with phones'),
        hints: [['◀ ▶ ▲ ▼', L('выбор', 'move')], ['OK', L('изменить', 'change')], [L('OK на игроке', 'OK on a player'), L('удалить или пересадить', 'remove or move')], [L('Назад', 'Back'), L('закрыть комнату', 'close the room')]] });
      this.hubChip = el('div', 'tv-chip qz-hubchip is-ok', L('Хаб на связи', 'Hub connected'), ui.right);
      var wrap = el('div', 'qz-lobby', null, ui.body);

      /* left: how to join */
      var join = el('div', 'qz-join', null, wrap);
      this.qrBox = el('div', 'qz-qr', null, join);
      el('div', 'qz-join-label', L('Код комнаты', 'Room code'), join);
      this.codeEl = el('div', 'qz-code', '····', join);
      this.urlEl = el('div', 'qz-url', '', join);

      /* right: players + options */
      var right = el('div', 'qz-lobby-right', null, wrap);
      var head = el('div', 'qz-lobby-head', null, right);
      this.countEl = el('div', 'tv-h2', L('Игроки', 'Players'), head);
      this.headNote = el('div', 'tv-text tv-dim', L('Наведи камеру телефона на QR-код', 'Point a phone camera at the QR code'), head);
      this.grid = el('div', 'qz-players tv-scroll', null, right);

      var opts = el('div', 'qz-lobby-opts', null, right);
      this.oLen = Q.optionRow(L('Игра', 'Game'), '', function () { Q.cfg.len = Q.cycle(Q.LENGTHS, Q.cfg.len, 'id'); Q.saveCfg(); self.paintOpts(); }, 'len');
      this.oCats = Q.optionRow(L('Темы', 'Topics'), '', function () { TV.go('cats'); }, 'cats');
      this.oMode = Q.optionRow(L('Состав', 'Line-up'), '', function () {
        Q.cfg.teams = Q.cfg.teams === 0 ? 2 : (Q.cfg.teams >= 4 ? 0 : Q.cfg.teams + 1);
        Q.saveCfg();
        if (G && G.phase === 'lobby') { rebalance(); save(); sendLobbyViews(); }
        self.paintOpts(); self.paintPlayers();
      }, 'mode');
      this.oDiff = Q.optionRow(L('Сложность', 'Difficulty'), '', function () { Q.cfg.diff = Q.cycle(Q.DIFFS, Q.cfg.diff, 'id'); Q.saveCfg(); self.paintOpts(); }, 'diff');
      this.oSecs = Q.optionRow(L('Время на ответ', 'Time to answer'), '', function () { Q.cfg.secs = Q.cycle(Q.SECS, Q.cfg.secs); Q.saveCfg(); self.paintOpts(); }, 'secs');
      this.oRounds = Q.optionRow(L('Раунды', 'Rounds'), '', function () { Q.cfg.rounds = Q.cycle(Q.ROUND_SETS, Q.cfg.rounds, 'id'); Q.saveCfg(); self.paintOpts(); }, 'rounds');
      opts.appendChild(this.oLen); opts.appendChild(this.oCats); opts.appendChild(this.oMode); opts.appendChild(this.oRounds);
      opts.appendChild(this.oDiff); opts.appendChild(this.oSecs);
      this.startBtn = TV.button(L('Начать игру', 'Start the game'), function () { self.start(); }, 'tv-btn--primary qz-start', { id: 'start', autofocus: true });
      opts.appendChild(this.startBtn);
      this.newBtn = TV.button(L('Новая игра', 'New game'), function () { self.newGame(); }, 'tv-btn--small qz-newgame', { id: 'newgame' });
      head.appendChild(this.newBtn);

      this.couldStart = false;
      this.paintOpts();
      openRoom();
      if (info && G) { this.ready(); }
    },
    onShow: function () {
      listener = this;
      Q.decor('game');
      this.paintOpts();
      if (info && G) { this.paintRoom(); this.paintPlayers(); }
      this.status(hubStatus);
    },
    onHide: function () { if (listener === this) { listener = null; } },

    /* --- room events --- */
    ready: function () {
      if (G.phase === 'final') { resetGame(); sendLobbyViews(); }
      this.paintRoom(); this.paintPlayers(); this.paintOpts();
      if (G.phase === 'game' && info.resumed) { TV.toast(L('Игра восстановлена — можно продолжать', 'The game is restored — carry on'), 3000); }
    },
    players: function () { this.paintPlayers(); },
    status: function (s) {
      this.hubChip.className = 'tv-chip qz-hubchip ' + (s === 'connected' ? 'is-ok' : 'is-down');
      this.hubChip.textContent = s === 'connected' ? L('Хаб на связи', 'Hub connected') : (s === 'offline' ? L('Хаб не отвечает — ждём…', 'The hub is not answering — waiting…') : L('Связь с хабом потеряна…', 'Lost the connection to the hub…'));
    },
    lost: function () { this.codeEl.textContent = '····'; TV.clear(this.qrBox); this.paintPlayers(); },

    paintRoom: function () {
      this.codeEl.textContent = info.code;
      this.urlEl.textContent = L('или открой ', 'or open ') + String(info.joinUrl).replace(/^https?:\/\//, '').replace(/\/\?r=.*$/, '');
      TV.clear(this.qrBox);
      this.qrBox.appendChild(Party.qr(info.joinUrl, 380));
    },
    paintOpts: function () {
      var len = Q.byId(Q.LENGTHS, Q.cfg.len);
      this.oLen.note.textContent = len.n + ' ' + Q.plural(len.n, L('вопрос', 'question'), L('вопроса', 'questions'), L('вопросов', 'questions'));
      this.oCats.note.textContent = Q.catsLabel(Q.cfg.cats);
      this.oMode.note.textContent = Q.cfg.teams ? Q.cfg.teams + ' ' + Q.plural(Q.cfg.teams, L('команда', 'team'), L('команды', 'teams'), L('команд', 'teams')) : L('каждый за себя', 'no teams');
      this.oDiff.note.textContent = Q.byId(Q.DIFFS, Q.cfg.diff).name;
      this.oSecs.note.textContent = Q.cfg.secs + L(' секунд', ' seconds');
      this.oRounds.note.textContent = Q.byId(Q.ROUND_SETS, Q.cfg.rounds).name;
      var resumed = G && G.phase === 'game' && G.plan && G.idx < G.plan.length;
      this.startBtn.textContent = resumed ? L('Продолжить · вопрос ', 'Continue · question ') + (G.idx + 1) + L(' из ', ' of ') + G.plan.length : L('Начать игру', 'Start the game');
      this.newBtn.hidden = !resumed;
      var lock = resumed ? 'add' : 'remove';
      var rows = [this.oLen, this.oCats, this.oMode, this.oRounds, this.oDiff, this.oSecs];
      for (var i = 0; i < rows.length; i++) {
        rows[i].classList[lock]('is-disabled');
        if (resumed) { rows[i].setAttribute('data-disabled', ''); } else { rows[i].removeAttribute('data-disabled'); }
      }
    },
    paintPlayers: function () {
      var self = this, list = G ? present() : [], i;
      var focused = TV.focused();
      var keep = focused && focused.getAttribute('data-id');
      var wasPlayer = keep && keep.indexOf('p-') === 0;
      TV.clear(this.grid);
      this.countEl.textContent = list.length ? L('Игроки · ', 'Players · ') + list.length : L('Игроки', 'Players');
      this.headNote.textContent = list.length ? L('Можно начинать, когда все в сборе', 'Start when everyone is here') : L('Наведи камеру телефона на QR-код', 'Point a phone camera at the QR code');
      if (!list.length) {
        var empty = el('div', 'qz-empty', null, this.grid);
        el('div', 'qz-empty-step', [el('b', '', '1'), L('Подключи телефон к домашнему Wi-Fi', 'Connect the phone to the home Wi-Fi')], empty);
        el('div', 'qz-empty-step', [el('b', '', '2'), L('Наведи камеру на QR-код слева', 'Point the camera at the QR code on the left')], empty);
        el('div', 'qz-empty-step', [el('b', '', '3'), L('Введи имя — и ты появишься здесь', 'Type your name — and you will appear here')], empty);
      }
      var teams = G && G.phase !== 'lobby' ? G.teams : Q.cfg.teams;
      for (i = 0; i < list.length; i++) { this.grid.appendChild(chip(list[i])); }
      function chip(e) {
        var c = el('div', 'qz-player' + (online(e.id) ? '' : ' is-off'));
        c.setAttribute('data-focus', '');
        c.setAttribute('data-id', 'p-' + e.id);
        var dot = el('i', 'qz-player-dot', null, c);
        if (teams) { dot.style.background = Q.color(Q.TEAMS[e.team % 4].color); }
        el('span', 'qz-player-name', e.name, c);
        if (!online(e.id)) { el('span', 'qz-player-note', L('нет связи', 'offline'), c); }
        else if (e.score) { el('span', 'qz-player-note', Q.fmt(e.score), c); }
        c.addEventListener('click', function () { self.playerMenu(e); });
        return c;
      }
      var canStart = list.length > 0;
      this.startBtn.classList[canStart ? 'remove' : 'add']('is-disabled');
      if (canStart) { this.startBtn.removeAttribute('data-disabled'); } else { this.startBtn.setAttribute('data-disabled', ''); }
      if (TV.current().name !== 'lobby' || TV.dialogOpen()) { return; }
      /* keep the focus where it was; the first player makes «Начать» reachable, so jump there */
      var first = canStart && !this.couldStart;
      this.couldStart = canStart;
      if (first && G.phase !== 'game' && TV.focus(this.startBtn, true)) { return; }
      if (wasPlayer && TV.focus('[data-id="' + keep + '"]', true)) { return; }
      if (wasPlayer || !TV.focused() || !document.body.contains(TV.focused()) || TV.focused().hasAttribute('data-disabled')) {
        if (!(canStart && TV.focus(this.startBtn, true))) { TV.focus(G && G.phase === 'game' ? this.newBtn : this.oLen, true); }
      }
    },
    playerMenu: function (e) {
      var self = this, buttons = [];
      if (Q.cfg.teams && G.phase === 'lobby') {
        var next = (e.team + 1) % Q.cfg.teams;
        buttons.push({ label: L('В команду ', 'To team ') + teamName(next), onPick: function () {
          e.team = next; save();
          room.update(e.id, { text: L('Ты в команде ', 'You are in team ') + teamName(next) + L('. Можно выбрать другую:', '. You can pick another:') });
          self.paintPlayers();
        } });
      }
      buttons.push({ label: L('Удалить из игры', 'Remove from the game'), onPick: function () {
        room.kick(e.id); drop(e.id); save(); self.paintPlayers();
        TV.toast(e.name + L(' больше не в игре', ' is no longer in the game'));
      } });
      buttons.push({ label: L('Отмена', 'Cancel'), primary: true });
      TV.dialog({ title: e.name, text: Q.cfg.teams ? L('Команда ', 'Team ') + teamName(e.team) : L('Что сделать с игроком?', 'What to do with this player?'), buttons: buttons });
    },
    start: function () {
      if (!G || !present().length) { TV.toast(L('Нужен хотя бы один игрок', 'At least one player is needed')); return; }
      if (G.phase === 'game' && G.plan && G.idx < G.plan.length) { TV.replace('show'); return; }
      var plan = buildPlan();
      if (plan.length < 3) { TV.toast(L('Не хватает вопросов — выбери больше тем', 'Not enough questions — pick more topics')); return; }
      resetGame();
      G.plan = plan; G.idx = 0; G.phase = 'game'; G.teams = Q.cfg.teams; G.secs = Q.cfg.secs; G.fest = Q.mode === 'fest';
      if (G.teams) { var l = present(); for (var i = 0; i < l.length; i++) { if (l[i].team >= G.teams) { l[i].team = smallestTeam(); } } }
      save();
      TV.replace('show');
    },
    newGame: function () {
      resetGame(); sendLobbyViews();
      this.paintOpts(); this.paintPlayers();
      TV.focus(this.startBtn, true);
    },
    onKey: function (key) {
      if (key === TV.KEY.BACK) {
        TV.dialog({
          title: L('Закрыть комнату?', 'Close the room?'),
          text: L('Игроки будут отключены, а счёт этой игры сбросится.', 'Players will be disconnected and the score of this game reset.'),
          buttons: [{ label: L('Остаться', 'Stay'), primary: true }, { label: L('Закрыть и выйти', 'Close and leave'), onPick: function () { closeRoom(); TV.back(); } }]
        });
        return true;
      }
      return false;
    }
  });

  /* ==================================================================== show */
  var ROUND = {
    choice: { name: L('Вопрос', 'Question') },
    number: { name: L('Ближе всех', 'Closest wins'), rule: L('Введи число на телефоне. Побеждает самая точная догадка: 150, 100 и 50 очков, за точное попадание ещё 50.', 'Type a number on your phone. The closest guesses win 150, 100 and 50 points, and an exact hit 50 more.') },
    buzzer: { name: L('Кто быстрее', 'Fastest finger'), rule: function () { return L('Жми кнопку на телефоне первым, назови ответ вслух и нажми его на телефоне — на ответ ', 'Press your phone button first, say the answer out loud and tap it on your phone — you have ') + Q.cfg.buzzSecs + L(' секунд. Верно: +150. Ошибся или промолчал: −50, и шанс переходит к другим.', ' seconds. Right: +150. Wrong or silent: −50, and the others get a chance.'); } },
    stake: { name: L('Ставка', 'Stake'), rule: L('Финальный вопрос. Сначала тема — и ставка: сколько угодно из своих очков, хоть ва-банк. Верный ответ приносит ставку, неверный её сжигает.', 'The final question. First the topic — then your stake: any part of your points, even all of them. A right answer wins the stake, a wrong one loses it.') },
    image: { name: L('Картинка', 'Picture'), rule: L('Вопрос по картинке на экране. Ответ — на телефоне. Узнал раньше всех — до 100 очков за скорость.', 'A question about the picture on the TV. Answer on your phone. Spot it first — up to 100 points for speed.') },
    tf: { name: L('Правда или ложь', 'True or false'), rule: L('Три утверждения подряд, на каждое — 10 секунд. Жми «Правда» или «Ложь»: 50 очков за верный ответ и до 30 за скорость.', 'Three statements in a row, 10 seconds each. Press True or False: 50 points for a right answer and up to 30 for speed.') },
    order: { name: L('По порядку', 'In order'), rule: L('Расставь четыре пункта на телефоне в нужном порядке. 40 очков за каждый на своём месте, все четыре — ещё 40.', 'Put four items in the right order on your phone. 40 points for each in its place, all four — 40 more.') },
    odd: { name: L('Найди лишнее', 'Odd one out'), rule: L('Три варианта связаны между собой, один — лишний. Найди его: 100 очков и бонус за скорость.', 'Three options belong together, one does not. Find it: 100 points and a speed bonus.') },
    clues: { name: L('По подсказкам', 'Clue by clue'), rule: L('Подсказки появляются по одной. Ответил после первой — 150 очков, после второй — 100, после третьей — 60.', 'Clues appear one by one. Answer after the first for 150 points, after the second 100, after the third 60.') },
    multi: { name: L('Несколько верных', 'Several right'), rule: L('Отметь на телефоне все верные варианты и нажми «Готово». +40 за каждый верный, −30 за лишний, всё точно — ещё 60.', 'Tick all the right options on your phone and press Done. +40 for each right one, −30 for a wrong one, all exact — 60 more.') },
    duel: { name: L('Дуэль', 'Duel'), rule: L('Двое отвечают на один вопрос. Верно и быстрее — 200, верно, но вторым — 50. Остальные ставят на победителя: угадал — 50.', 'Two players answer one question. Right and faster — 200, right but second — 50. The others bet on the winner: a right bet — 50.') },
    letters: { name: L('Буквы', 'Letters'), rule: L('Напиши ответ на телефоне. Буквы открываются по одной — чем раньше угадаешь, тем больше: от 200 до 50 очков.', 'Type the answer on your phone. Letters open one by one — the earlier you get it, the more: from 200 to 50 points.') }
  };
  function ruleOf(kind) { var r = ROUND[kind].rule; return typeof r === 'function' ? r() : r; }
  Q.ROUND = ROUND;
  Q.ruleOf = ruleOf;

  /* the round kinds that count a streak of right answers (the others leave it as it was) */
  var STREAKY = { choice: 1, image: 1, odd: 1, clues: 1, letters: 1, buzzer: 1, duel: 1 };

  var SHOW = {
    render: function (root) {
      root.classList.add('qz-show');
      Q.studio(root, 'show');
      Q.party._show = this;
      this.ui = TV.layout(root, { sub: L('Игра', 'Game'), hints: [[L('Назад', 'Back'), L('пауза', 'pause')]] });
      this.subEl = this.ui.title.querySelector('.tv-title-sub');
      this.hubChip = el('div', 'tv-chip qz-hubchip is-down', '', this.ui.right);
      this.hubChip.hidden = true;
      this.codeChip = el('div', 'tv-chip', [L('Код', 'Code'), el('b', '', G ? G.code : '')], this.ui.right);
      this.body = this.ui.body;
      this.strip = el('div', 'qz-strip');
      root.insertBefore(this.strip, this.ui.hints);
      this.s = null;
      this.skip = null;
      this.token = 0;
      this.rank = null;
      this.root = root;
      this.clocks = [];
      this.paused = false;
      this.pausedViews = {};
      if (!G || !G.plan) { TV.after(0, function () { TV.replace('lobby'); }); return; }
      this.begin();
    },
    onShow: function () {
      var self = this;
      listener = this;
      /* 1.2.0: the TV app sent to the background (Home, another app) pauses the game */
      if (!this.onVis) {
        this.onVis = function () { if (document.hidden && TV.current() && TV.current().name === 'show' && self.s && self.s.phase !== 'scores') { self.pauseMenu(); } };
        document.addEventListener('visibilitychange', this.onVis);
      }
      this.status(hubStatus); if (this.s) { Q.decor(this.s.phase === 'intro' || this.s.phase === 'scores' || this.s.phase === 'stake' ? 'game' : 'question'); } },
    onHide: function () {
      if (listener === this) { listener = null; }
      if (this.onVis) { document.removeEventListener('visibilitychange', this.onVis); this.onVis = null; }
    },

    setHints: function (list) {
      var all = list.concat([[L('Назад', 'Back'), L('пауза', 'pause')]]);
      var fresh = TV.hints(all);
      var old = this.ui.hints;
      old.parentNode.replaceChild(fresh, old);
      this.ui.hints = fresh;
    },

    /* ---- pausable clock (1.2.0): every timer that moves the show on is one of these, so a pause stops them all */
    clock: function (h) {
      this.clocks.push(h);
      if (this.paused) { h.pause(); }
      return h;
    },
    after: function (ms, fn) { return this.clock(TV.countdown(Math.max(1, ms) / 1000, null, fn)); },
    cdown: function (secs, onTick, onDone) { return this.clock(TV.countdown(secs, onTick, onDone)); },
    every: function (ms, fn) {
      var self = this, c = null, dead = false;
      var h = { stop: function () { dead = true; if (c) { c.stop(); } },
                pause: function () { if (c) { c.pause(); } }, resume: function () { if (c) { c.resume(); } } };
      function next() {
        if (dead) { return; }
        c = TV.countdown(ms / 1000, null, function () { if (dead) { return; } fn(); next(); });
        if (self.paused) { c.pause(); }
      }
      next();
      this.clocks.push(h);
      return h;
    },
    dropClocks: function () {
      for (var i = 0; i < this.clocks.length; i++) { try { this.clocks[i].stop(); } catch (e) { /* ignore */ } }
      this.clocks = [];
    },
    /* the pause: the clocks stop, the picture effects freeze, and the phones that are still answering are locked with
       their timers taken off; resume() gives every one of them the time it had left */
    pause: function () {
      if (this.paused) { return; }
      this.paused = true;
      this.pausedAt = Date.now();
      for (var i = 0; i < this.clocks.length; i++) { this.clocks[i].pause(); }
      if (this.fxPause) { this.fxPause(); }
      this.root.classList.add('qz-paused');
      var ids = [], pid;
      for (pid in timed) { if (timed.hasOwnProperty(pid) && !timed[pid].done && G && G.players[pid]) { ids.push(pid); } }
      this.pausedViews = {};
      for (i = 0; i < ids.length; i++) { this.pausedViews[ids[i]] = timed[ids[i]].id; }
      if (ids.length && room) {
        room.update(ids, { locked: true, timer: null, lock_text: L('Пауза — ждём, пока игра продолжится', 'Paused — waiting for the game to go on') });
      }
    },
    resume: function () {
      if (!this.paused) { return; }
      var d = Date.now() - this.pausedAt, groups = {}, pid, t, k;
      this.paused = false;
      for (var i = 0; i < this.clocks.length; i++) { this.clocks[i].resume(); }
      if (this.fxResume) { this.fxResume(); }
      this.root.classList.remove('qz-paused');
      for (pid in this.pausedViews) {
        if (!this.pausedViews.hasOwnProperty(pid)) { continue; }
        t = timed[pid];
        if (!t || t.id !== this.pausedViews[pid] || t.done) { continue; }
        t.secs = Math.round((t.secs + d / 1000) * 10) / 10;
        t.pausedMs += d;
        k = String(t.secs);
        (groups[k] = groups[k] || []).push(pid);
      }
      this.pausedViews = {};
      if (!room) { return; }
      for (k in groups) { if (groups.hasOwnProperty(k)) { room.update(groups[k], { locked: null, lock_text: null, timer: { seconds: +k } }); } }
    },
    pauseMenu: function () {
      var self = this;
      if (TV.dialogOpen()) { return; }
      this.pause();
      TV.dialog({
        title: L('Пауза', 'Paused'),
        text: L('Таймер остановлен, телефоны ждут. Игра продолжится с того же места.', 'The timer is stopped and the phones are waiting. The game goes on from the same spot.'),
        buttons: [
          { label: L('Продолжить', 'Continue'), primary: true, onPick: function () { self.resume(); } },
          { label: L('Закончить и показать итоги', 'End and show the results'), onPick: function () { self.paused = false; self.token++; self.dropClocks(); self.finish(); } },
          { label: L('Закрыть комнату и выйти', 'Close the room and leave'), onPick: function () { self.paused = false; self.dropClocks(); closeRoom(); TV.home(); } }
        ],
        onClose: function () { self.resume(); },
        column: true
      });
    },

    /* run fn after ms (or on OK). manual=true: in «по кнопке OK» pace there is no timer at all. */
    wait: function (ms, fn, manual) {
      var self = this, token = ++this.token;
      if (room && room.vote()) { room.nextVote(null); }
      function run() {
        if (self.token !== token) { return; }
        if (TV.dialogOpen() || self.paused) { self.after(400, run); return; }      /* the pause holds the show */
        self.skip = null;
        self.token++;
        if (room && room.vote()) { room.nextVote(null); }
        fn();
      }
      this.skip = run;
      if (!(manual && Q.cfg.pace === 'manual')) { this.after(ms, run); }
      else if (room) {
        /* 1.1.0: «по кнопке OK» — or «Дальше» on most of the phones */
        var ids = [], list = this.active();
        for (var i = 0; i < list.length; i++) { ids.push(list[i].id); }
        var v = room.nextVote({ key: 'w' + token, players: ids, onPass: function () { run(); } });
        if (v && this.ui.hints) { this.ui.hints.appendChild(el('span', 'qz-vote', [v.badge()])); }
      }
    },

    begin: function () {
      if (G.idx >= G.plan.length) { this.finish(); } else { this.question(G.idx); }
    },

    active: function () {
      var out = [], s = this.s, i;
      for (i = 0; i < s.active.length; i++) { if (G.players[s.active[i]]) { out.push(G.players[s.active[i]]); } }
      return out;
    },
    toEach: function (fn) {
      var list = this.active();
      for (var i = 0; i < list.length; i++) { var v = fn(list[i]); if (v) { sendView(list[i].id, v); } }
    },
    header: function () { return L('Вопрос ', 'Question ') + (this.s.i + 1) + L(' из ', ' of ') + G.plan.length; },

    /* ---------------------------------------------------------- 1. intro */
    question: function (i) {
      var self = this, item = G.plan[i], q = item.q, list = present(), k;
      this.dropClocks();
      var s = this.s = { i: i, kind: item.kind, q: q, phase: 'intro', answers: {}, active: [], gains: {}, stakes: {},
                         failed: {}, wrong: {}, attempt: 0, id: 'q' + i + '-' + (Date.now() % 1000000).toString(36), view: null, secs: G.secs };
      for (k = 0; k < list.length; k++) { s.active.push(list[k].id); }
      G.idx = i; G.phase = 'game'; save();
      if (q.items && q.type === 'tfset') { for (k = 0; k < q.items.length; k++) { Q.markSeen(q.items[k].id); } } else { Q.markSeen(q.id); }
      Q.decor('game');
      /* «Дуэль» needs two players online; otherwise it is played as an ordinary question */
      if (s.kind === 'duel' && !this.pickDuel()) { s.kind = 'choice'; }
      if (s.kind === 'image') { this.preload(q); }

      this.subEl.textContent = this.header();
      TV.clear(this.body);
      TV.clear(this.strip);
      this.strip.hidden = false;
      var special = s.kind !== 'choice';
      var box = el('div', 'qz-intro' + (special ? ' qz-intro--special' : '') + ' tv-anim-rise', null, this.body);
      if (special) { Q.bulbs(box, 18); }
      el('div', 'tv-eyebrow', special ? L('Особый раунд · ', 'Special round · ') + this.header().toLowerCase() : this.header(), box);
      if (!special) {
        var cm = Q.cat(q.cat) || { mark: '?', color: 'purple' };
        var mk = el('div', 'qz-intro-mark tv-anim-pop', cm.mark, box);
        mk.style.background = Q.color(cm.color || 'purple');
      }
      el('div', 'qz-intro-title', special ? ROUND[s.kind].name : Q.catName(q.cat), box);
      if (special) {
        el('div', 'qz-intro-cat', s.kind === 'duel' ? s.duelNames : L('Тема: ', 'Topic: ') + Q.catName(q.cat), box);
        el('p', 'qz-intro-rule', ruleOf(s.kind), box);
        Q.bulbs(box, 18);
      } else {
        el('div', 'qz-intro-cat', q.diff === 1 ? L('Разминка', 'Warm-up') : (q.diff === 3 ? L('Вопрос со звёздочкой', 'A tricky one') : L('Приготовьтесь', 'Get ready')), box);
      }
      this.setHints([['OK', L('дальше', 'next')]]);
      TV.sfx(special ? 'win' : 'ok');

      this.toEach(function (e) {
        var duelText = s.kind === 'duel' ? (s.duel.indexOf(e.id) >= 0 ? L('Ты в дуэли! ', 'You are in the duel! ') + s.duelNames + '.' : s.duelNames + L('. Ты ставишь на победителя.', '. You bet on the winner.')) : '';
        return { type: 'message', header: self.header(), score: scoreText(e), icon: String(i + 1),
                 title: special ? (Q.EN ? 'Round \u201c' + ROUND[s.kind].name + '\u201d' : 'Раунд «' + ROUND[s.kind].name + '»') : Q.catName(q.cat),
                 text: special ? (duelText ? duelText + '\n' : '') + ruleOf(s.kind) : L('Смотри на экран — вопрос уже там.', 'Look at the TV — the question is there.') };
      });
      this.wait(special ? 6500 : 2400, function () {
        var start = self['start_' + s.kind];
        if (s.kind === 'stake') { self.stake(); } else if (start) { start.call(self); } else { self.read(); }
      });
    },

    /* ------------------------------------------------- 1b. stake (final)
       Any amount from 0 to everything the player has, at least up to STAKE_FLOOR (comeback rule): the phone first
       offers «Ва-банк · N», «Половина · N» and «Своя ставка», the last one opens a keypad. The TV shows WHO has
       staked, the amounts only at the reveal. Teams: every member stakes from their own points; the team gets
       the average of its members' results, as in every other round. */
    stakeOf: function (e) {
      var v = this.s.stakes[e.id], cap = Q.stakeCap(e.score);
      return v === undefined ? Math.min(Q.STAKE_DEFAULT, cap) : Math.max(0, Math.min(cap, v));
    },
    stakeChoice: function (e) {
      var s = this.s, cap = Q.stakeCap(e.score), half = Math.round(cap / 20) * 10, opts = [];
      opts.push({ id: 'all', text: L('Ва-банк · ', 'All in · ') + Q.fmt(cap), color: 'pink' });
      if (half >= 50 && half < cap) { opts.push({ id: 'half', text: L('Половина · ', 'Half · ') + Q.fmt(half), color: 'orange' }); }
      opts.push({ id: 'own', text: L('Своя ставка…', 'My own stake…'), color: 'teal' });
      return { type: 'choice', id: s.view, header: L('Финал · ставка', 'Final · stake'), score: scoreText(e),
               title: L('Тема: ', 'Topic: ') + Q.catName(s.q.cat),
               text: e.score >= Q.STAKE_FLOOR ? L('Сколько очков поставишь? Можно всё — до ', 'How many points will you stake? You can go all in — up to ') + Q.fmt(cap) + '.'
                     : L('Сколько очков поставишь? Даже с малым счётом можно до ', 'How many points will you stake? Even with a low score you can stake up to ') + Q.fmt(cap) + '.',
               options: opts, timer: { seconds: Math.max(1, Math.ceil(s.cd ? s.cd.left() : 20)) } };
    },
    stake: function () {
      var self = this, s = this.s;
      s.phase = 'stake';
      s.view = s.id + '-s';
      s.stakeViews = {};
      TV.clear(this.body);
      var box = el('div', 'qz-stake tv-anim-rise', null, this.body);
      el('div', 'tv-eyebrow', L('Финал · ставка', 'Final · stake'), box);
      el('div', 'qz-intro-title', Q.catName(s.q.cat), box);
      el('p', 'qz-intro-rule', L('Ставь сколько хочешь — от нуля до всех своих очков. Можно ва-банк! Вопрос появится, когда все определятся.', 'Stake as much as you like — from zero to all your points. All in is allowed! The question appears when everyone has decided.'), box);
      var row = el('div', 'qz-stake-row', null, box);
      var cards = [['0', L('осторожно', 'careful')], ['½', L('половину', 'half')], [L('всё', 'all'), L('ва-банк', 'all in')]];
      for (var i = 0; i < 3; i++) { el('div', 'qz-stake-card', [el('b', '', cards[i][0]), el('span', '', cards[i][1])], row); }
      el('div', 'qz-stake-note', L('Мало очков? Всё равно можно поставить до ', 'Few points? You can still stake up to ') + Q.STAKE_FLOOR + '.', box);
      var st = el('div', 'qz-timer qz-stake-timer', null, box);
      this.timerBox = el('div', 'tv-num tv-num--s', '', st);
      Q.ring(st);
      this.setHints([]);
      s.cd = this.cdown(20, function (left) {
        self.timerBox.textContent = String(left);
        Q.ringSet(st, left, 20);
        if (left <= 5 && left > 0) { TV.sfx('tick'); }
      }, function () { self.after(900, function () { if (s.phase === 'stake') { self.read(); } }); });
      this.toEach(function (e) { return self.stakeChoice(e); });
      this.paintStrip();
    },
    stakeEvent: function (e, ev) {
      var self = this, s = this.s, cap = Q.stakeCap(e.score), v = null;
      if (s.stakes[e.id] !== undefined) { return; }
      if (ev.view_id === s.view && ev.type === 'answer') {
        if (ev.value === 'all') { v = cap; }
        else if (ev.value === 'half') { v = Math.round(cap / 20) * 10; }
        else if (ev.value === 'own') {
          s.stakeViews[e.id] = s.id + '-sn-' + e.id;
          sendView(e.id, { type: 'number', id: s.stakeViews[e.id], header: L('Финал · своя ставка', 'Final · own stake'), score: scoreText(e),
                            title: L('Тема: ', 'Topic: ') + Q.catName(s.q.cat), text: L('Твоя ставка — от 0 до ', 'Your stake — from 0 to ') + Q.fmt(cap) + L(' очков', ' points'),
                            min: 0, max: cap, placeholder: '0', button: L('Ставлю', 'Stake'), unit: L('очк.', 'pts'),
                            timer: { seconds: Math.max(1, Math.ceil(s.cd ? s.cd.left() : 10)) } });
          return;
        }
      } else if (ev.view_id === s.stakeViews[e.id] && ev.type === 'submit' && typeof ev.value === 'number' && isFinite(ev.value)) {
        v = Math.max(0, Math.min(cap, Math.floor(ev.value)));
      }
      if (v === null) { return; }
      s.stakes[e.id] = v;
      TV.sfx('move');
      sendView(e.id, { type: 'message', header: L('Финал · ставка', 'Final · stake'), score: scoreText(e), state: 'neutral', icon: '✓',
                        title: L('Ставка принята: ', 'Stake accepted: ') + Q.fmt(v), text: L('Вопрос появится на экране, когда все определятся.', 'The question appears when everyone has decided.') });
      this.paintStrip();
      if (this.allIn(s.stakes)) { s.cd.stop(); this.after(700, function () { if (s.phase === 'stake') { self.read(); } }); }
    },
    /* at the reveal: who staked how much (biggest first) */
    showStakes: function () {
      var s = this.s, list = this.active().slice(0), self = this, out = [], i;
      list.sort(function (a, b) { return self.stakeOf(b) - self.stakeOf(a); });
      for (i = 0; i < list.length && i < 6; i++) { out.push(list[i].name + ' ' + Q.fmt(this.stakeOf(list[i]))); }
      this.showExpl(L('Ставки: ', 'Stakes: ') + out.join(' · ') + (list.length > 6 ? ' · …' : '') + (s.q.expl ? '. ' + s.q.expl : ''));
    },

    /* ------------------------------------------------ 2. the question */
    read: function () {
      var self = this, s = this.s, q = s.q, i;
      if (s.kind === 'image') { this.readImage(); return; }
      if (s.cd) { s.cd.stop(); }
      s.phase = 'read';
      s.view = null;
      Q.decor('question');
      TV.clear(this.body);
      var panel = el('div', 'qz-q', null, this.body);
      var top = el('div', 'qz-q-top', null, panel);
      var tw = el('div', 'qz-q-textwrap', null, top);
      Q.catChip(q.cat, s.kind === 'choice' ? '' : ROUND[s.kind].name + ' · ', tw);
      if (s.kind === 'stake') { el('span', 'qz-catchip-note', L('ставки сделаны', 'stakes placed'), tw.firstChild); }
      var h = el('h1', 'qz-q-text tv-anim-rise', q.text, tw);
      h.style.fontSize = Q.qSize(q.text) + 'px';
      this.timer = el('div', 'qz-timer is-hidden', null, top);
      this.num = el('div', 'tv-num tv-num--m', '', this.timer);
      this.numLabel = el('div', 'tv-small tv-dim', L('секунд', 'seconds'), this.timer);
      Q.ring(this.timer);
      this.bar = el('div', 'tv-progress tv-progress--thick qz-bar is-hidden', [el('div', 'tv-progress-bar')], panel);
      this.zone = el('div', 'qz-zone', null, panel);
      this.expl = el('div', 'qz-expl is-hidden', '', panel);
      this.tiles = [];
      if (s.kind === 'number') {
        var card = el('div', 'qz-number is-hidden', null, this.zone);
        this.numberBig = el('div', 'qz-number-big', '?', card);
        this.numberNote = el('div', 'qz-number-note', L('Вводи ответ на телефоне', 'Type the answer on your phone') + (q.unit ? ' · ' + q.unit : ''), card);
        this.numberCard = card;
        this.guesses = el('div', 'qz-guesses', null, this.zone);
      } else {
        var grid = el('div', 'qz-answers', null, this.zone);
        for (i = 0; i < 4; i++) { this.tiles.push(this.tile(i, q.opts[i], grid)); }
        this.banner = el('div', 'qz-banner is-hidden', '', panel);
        if (s.kind === 'duel') { this.duelBanner(); }
      }
      this.setHints([['OK', L('показать ответы', 'show the answers')]]);
      this.paintStrip();
      if (s.kind === 'buzzer') {
        s.view = s.id + '-b0';
        this.toEach(function (e) {
          return { type: 'buzzer', id: s.view, header: self.header() + L(' · кто быстрее', ' · fastest finger'), score: scoreText(e),
                   title: L('Кто быстрее', 'Fastest finger'), text: L('Читай вопрос на экране. Кнопка вот-вот включится.', 'Read the question on the TV. The button is about to switch on.'), locked: true, lock_text: L('Жди…', 'Wait…') };
        });
      }
      this.wait(Q.readTime(q.text), function () { self.answer(); });
    },

    tile: function (i, text, parent) {
      var t = el('div', 'tv-tile tv-tile--row qz-ans qz-ans--c' + i + ' is-hidden', null, parent);
      var mark = el('div', 'tv-tile-mark qz-ans-mark', Q.LETTERS[i], t);
      mark.style.background = Q.color(Q.ANSWER_COLORS[i]);
      var title = el('div', 'tv-tile-title', text, t);
      if (text.length > 26) { title.classList.add('is-long'); }
      t.votes = el('div', 'qz-votes', null, t);
      t.setAttribute('data-id', 'a' + i);
      return t;
    },

    /* --------------------------------------------- 3. collecting answers */
    answer: function () {
      var self = this, s = this.s, q = s.q, i, secs;
      this.timer.classList.remove('is-hidden');
      this.bar.classList.remove('is-hidden');
      this.setHints([]);
      for (i = 0; i < this.tiles.length; i++) {
        this.tiles[i].classList.remove('is-hidden');
        this.tiles[i].classList.add('tv-anim-rise');
        this.tiles[i].style.animationDelay = (i * 70) + 'ms';
      }
      if (s.kind === 'buzzer') { this.buzz(s.secs); return; }
      if (s.kind === 'duel') { this.answerDuel(); return; }
      s.phase = 'answer';
      s.view = s.id;
      if (s.kind === 'number') {
        secs = s.secs + 10;
        this.numberCard.classList.remove('is-hidden');
        this.numberCard.classList.add('tv-anim-pop');
        this.toEach(function (e) {
          return { type: 'number', id: s.view, header: self.header() + L(' · ближе всех', ' · closest wins'), score: scoreText(e),
                   text: q.text, min: q.min, max: q.max, unit: q.unit || undefined, timer: { seconds: secs } };
        });
      } else {
        secs = s.secs;
        var opts = [];
        for (i = 0; i < 4; i++) { opts.push({ id: 'o' + i, text: Q.LETTERS[i] + ' \u00b7 ' + q.opts[i], color: Q.ANSWER_COLORS[i] }); }
        this.toEach(function (e) {
          return { type: 'choice', id: s.view, header: self.header() + (s.kind === 'stake' ? L(' · ставка ', ' · stake ') + Q.fmt(self.stakeOf(e)) : ''),
                   score: scoreText(e), text: q.text, options: opts, timer: { seconds: secs } };
        });
        if (s.kind === 'image') { this.fxStart(secs); }
      }
      this.paintStrip();
      this.countdown(secs, function () { self.reveal(); });
    },
    countdown: function (secs, done) {
      var self = this, s = this.s;
      if (s.cd) { s.cd.stop(); }
      this.num.classList.remove('is-urgent');
      this.bar.firstChild.classList.remove('is-urgent');
      Q.ringReset(this.timer);
      s.cd = this.cdown(secs, function (left) {
        self.num.textContent = String(left);
        Q.ringSet(self.timer, left, secs);
        self.bar.firstChild.style.setProperty('--p', String(left / secs));
        if (left <= 5) {
          self.num.classList.add('is-urgent');
          self.bar.firstChild.classList.add('is-urgent');
          if (left > 0) { TV.sfx('tick'); }
        }
      }, function () { self.after(700, done); });     /* the hub still accepts answers for 1 s */
    },
    allIn: function (map) {
      var list = this.active(), n = 0, i;
      for (i = 0; i < list.length; i++) {
        if (map[list[i].id] !== undefined) { n++; }
        else if (online(list[i].id) && !list[i].gone) { return false; }
      }
      return n > 0;
    },

    /* --- room events --- */
    event: function (e, ev) {
      var self = this, s = this.s;
      if (!s || s.active.indexOf(e.id) < 0) { return; }
      var own = this['ev_' + s.kind];
      if (own && own.call(this, e, ev)) { return; }
      if (s.phase === 'stake') { this.stakeEvent(e, ev); return; }
      if (s.phase === 'judge' && e.id === s.who && ev.view_id === s.jview && ev.type === 'answer') {   /* fastest finger: tapped on the phone */
        var k = parseInt(String(ev.value).slice(1), 10);
        if (k >= 0 && k < 4 && !s.wrong[k]) { this.judged(k); }
        return;
      }
      if (ev.view_id !== s.view) { return; }
      if (s.phase === 'answer' && (ev.type === 'answer' || ev.type === 'submit')) {
        if (s.answers[e.id]) { return; }
        s.answers[e.id] = { value: ev.value, ms: ev.ms || 0, at: ev.at };
        TV.sfx('move');
        this.paintStrip();
        if (this.allIn(s.answers)) { s.cd.stop(); this.after(600, function () { self.reveal(); }); }
      } else if (s.phase === 'buzz' && ev.type === 'press') {
        if (!s.failed[e.id]) { this.judge(e); }
      }
    },
    players: function (e, isNew) {
      if (isNew && e && this.s && this.s.phase !== 'scores') { TV.toast(e.name + L(' в игре — со следующего вопроса', ' is in — from the next question')); }
      if (this.s && (this.s.phase === 'answer' || this.s.phase === 'stake' || this.s.phase === 'read' || this.s.phase === 'buzz')) { this.paintStrip(); }
    },
    status: function (s) {
      this.hubChip.hidden = s === 'connected';
      this.hubChip.textContent = s === 'offline' ? L('Хаб не отвечает — ждём…', 'The hub is not answering — waiting…') : L('Связь с хабом потеряна…', 'Lost the connection to the hub…');
    },
    lost: function () { TV.replace('lobby'); },

    /* --------------------------------------------------- the player strip */
    paintStrip: function (gains) {
      var s = this.s, list = this.active(), i, e, c, done = 0, shown = [], hidden = 0;
      var map = s.phase === 'stake' ? s.stakes : s.answers;
      var buzzing = s.phase === 'buzz' || s.phase === 'judge' || (s.kind === 'buzzer' && s.phase === 'read');
      TV.clear(this.strip);
      var label = el('div', 'qz-strip-label', '', this.strip);
      for (i = 0; i < list.length; i++) { if (map[list[i].id] !== undefined) { done++; } }

      if (gains) {
        /* who gained or lost, biggest first */
        var movers = [];
        for (i = 0; i < list.length; i++) { if (gains[list[i].id]) { movers.push(list[i]); } }
        movers.sort(function (x, y) { return gains[y.id] - gains[x.id]; });
        list = movers;
        label.textContent = movers.length ? L('Очки', 'Points') : L('Очков никто не получил', 'Nobody scored');
      } else if (buzzing) { label.textContent = L('Игроки', 'Players'); }
      else if (s.phase === 'read') { label.textContent = L('Читаем', 'Reading'); }
      else { label.textContent = (s.phase === 'stake' ? L('Ставки ', 'Stakes ') : L('Ответы ', 'Answers ')) + done + L(' из ', ' of ') + list.length; }

      if (!gains && list.length > 10) {
        /* a full room: one light per player instead of names that would not fit */
        var dots = el('div', 'qz-dots', null, this.strip);
        for (i = 0; i < list.length; i++) {
          e = list[i];
          c = el('i', (map[e.id] !== undefined ? 'is-in' : '') + (buzzing && s.failed[e.id] ? ' is-out' : '') + (!online(e.id) ? ' is-off' : ''), null, dots);
          if (G.teams && map[e.id] === undefined) { c.style.borderColor = Q.color(Q.TEAMS[e.team % 4].color); }
        }
        return;
      }
      for (i = 0; i < list.length; i++) {
        e = list[i];
        var isDone = map[e.id] !== undefined;
        c = el('div', 'qz-pchip' + (isDone && !gains ? ' is-in' : '') + (!online(e.id) ? ' is-off' : ''), null, this.strip);
        if (G.teams) { c.style.borderColor = Q.color(Q.TEAMS[e.team % 4].color); }
        if (isDone && !gains) { el('i', 'qz-pchip-tick', '✓', c); }
        el('span', '', e.name, c);
        if (buzzing && s.failed[e.id]) { c.classList.add('is-out'); }
        if (gains && gains[e.id]) {
          el('b', gains[e.id] > 0 ? 'is-plus' : 'is-minus', (gains[e.id] > 0 ? '+' : '−') + Math.abs(gains[e.id]), c);
          c.classList.add(gains[e.id] > 0 ? 'is-won' : 'is-lost');
          /* 1.2.0: a streak of right answers shows on the chip */
          if (gains[e.id] > 0 && e.streak >= 2 && STREAKY[s.kind]) { el('em', 'qz-pchip-streak', L('серия ', 'streak ') + e.streak, c); }
          c.style.animationDelay = (shown.length * 60) + 'ms';
        }
        shown.push(c);
      }
      /* names are never squeezed: chips that do not fit are folded into «+N» */
      var more = null;
      while (shown.length > 1 && this.strip.scrollWidth > this.strip.clientWidth + 1) {
        this.strip.removeChild(shown.pop());
        hidden++;
        if (!more) { more = el('div', 'qz-pchip qz-pchip--more', '', this.strip); }
        more.textContent = '+' + hidden;
      }
    },

    /* --------------------------------------------------------- 4. reveal */
    teamGains: function (gains, whole) {
      /* team score = average of its members' points for the question (see NOTES.md);
         whole: buzzer points go to the team as they are */
      if (!G.teams) { return; }
      var list = this.active(), sum = [0, 0, 0, 0], cnt = [0, 0, 0, 0], i, t;
      for (i = 0; i < list.length; i++) {
        t = list[i].team;
        if (t >= G.teams) { continue; }
        cnt[t]++;
        sum[t] += gains[list[i].id] || 0;
      }
      for (t = 0; t < G.teams; t++) {
        if (!cnt[t]) { continue; }
        G.teamScores[t] = Math.max(0, (G.teamScores[t] || 0) + (whole ? sum[t] : Math.round(sum[t] / cnt[t])));
      }
    },
    commit: function () {
      G.idx = this.s.i + 1;
      save();
    },
    showExpl: function (text) {
      if (!text) { return; }
      this.expl.textContent = text;
      /* a long note under a long question (the stakes + the explanation) would run into the points strip */
      this.expl.classList.toggle('is-long', text.length > 95);
      this.expl.classList.remove('is-hidden');
      this.expl.classList.add('tv-anim-fade');
    },
    afterReveal: function (extra) {
      var self = this;
      this.setHints([['OK', L('дальше', 'next')]]);
      this.wait(6500 + (this.s.q.expl ? 2500 : 0) + (extra || 0), function () { self.scores(); }, true);
    },

    reveal: function () {
      var self = this, s = this.s, q = s.q, list = this.active(), i, e, a;
      if (s.phase !== 'answer') { return; }
      if (s.cd) { s.cd.stop(); }
      s.phase = 'reveal';
      this.timer.classList.add('is-hidden');
      this.bar.classList.add('is-hidden');
      if (s.kind === 'number') { this.revealNumber(); return; }

      var anyRight = false, votes = [[], [], [], []];
      for (i = 0; i < list.length; i++) {
        e = list[i]; a = s.answers[e.id];
        var pick = a ? +String(a.value).charAt(1) : -1;
        var ok = pick === q.right;
        if (pick >= 0 && pick < 4) { votes[pick].push(e); }
        var gain = 0;
        if (s.kind === 'stake') {
          var st = this.stakeOf(e);
          gain = ok ? st : -Math.min(st, e.score);
          e.streak = ok ? e.streak + 1 : 0;
        } else if (ok) {
          e.streak++;
          gain = Q.points(a.ms, s.secs, e.streak).total;
          if (s.kind === 'image' && q.fx !== 'none') {
            gain += Math.round((Q.IMG_SPEED - Q.SPEED) * (1 - Math.max(0, Math.min(1, a.ms / (s.secs * 1000)))) / 5) * 5;
          }
        } else { e.streak = 0; }
        if (ok) { e.right++; anyRight = true; }
        e.score = Math.max(0, e.score + gain);
        s.gains[e.id] = gain;
      }
      this.teamGains(s.gains, false);
      this.commit();

      for (i = 0; i < 4; i++) {
        var t = this.tiles[i];
        t.classList.remove('tv-anim-rise');
        t.style.animationDelay = '';
        if (i === q.right) { t.classList.add('is-good', 'tv-anim-pop'); Q.shine(t); } else { t.classList.add('is-dim'); }
        this.paintVotes(t, votes[i]);
      }
      if (s.kind === 'image') { this.fxEnd(); }
      if (s.kind === 'stake') { this.showStakes(); } else { this.showExpl(q.expl); }
      this.paintStrip(s.gains);
      TV.sfx(anyRight ? 'good' : 'bad');

      this.toEach(function (p) {
        var g = s.gains[p.id], ans = s.answers[p.id], right = ans && +String(ans.value).charAt(1) === q.right;
        var text = right ? '+' + g + (p.streak >= 2 && s.kind !== 'stake' ? L(' · серия ', ' · streak ') + p.streak : '')
                         : (g < 0 ? '−' + (-g) + ' · ' : '') + L('Верный ответ: ', 'Right answer: ') + q.opts[q.right];
        patchView(p.id, { reveal: { correct: 'o' + q.right, text: text }, score: scoreText(p) });
        return null;
      });
      this.afterReveal();
    },
    /* 1.2.0: who picked what — a bubble with the initial of every player (team colour in a team game), then the count */
    paintVotes: function (tile, voters) {
      TV.clear(tile.votes);
      if (!voters.length) { return; }
      var row = el('span', 'qz-votes-who', null, tile.votes);
      for (var i = 0; i < voters.length && i < 5; i++) {
        var b = el('i', 'qz-voter', Q.initial(voters[i].name), row);
        b.style.background = G && G.teams ? Q.color(Q.TEAMS[voters[i].team % 4].color) : Q.playerColor(voters[i].id);
        b.style.animationDelay = (120 + i * 70) + 'ms';
      }
      el('b', 'qz-votes-n', String(voters.length), tile.votes);
      var names = [];
      for (i = 0; i < voters.length && i < 3; i++) { names.push(voters[i].name); }
      el('span', 'qz-votes-names', names.join(', ') + (voters.length > 3 ? ' +' + (voters.length - 3) : ''), tile.votes);
    },

    revealNumber: function () {
      var s = this.s, q = s.q, list = this.active(), rows = [], i, e, a;
      for (i = 0; i < list.length; i++) {
        e = list[i]; a = s.answers[e.id];
        if (a && typeof a.value === 'number' && isFinite(a.value)) { rows.push({ e: e, v: a.value, d: Math.abs(a.value - q.answer), at: a.at }); }
      }
      rows.sort(function (x, y) { return x.d - y.d || x.at - y.at; });
      var rank = -1, last = null;
      for (i = 0; i < rows.length; i++) {
        if (rows[i].d !== last) { rank++; last = rows[i].d; }       /* equal distance = equal prize */
        rows[i].gain = (Q.NUMBER_PRIZES[rank] || 0) + (rows[i].d === 0 ? Q.NUMBER_EXACT : 0);
        rows[i].e.score += rows[i].gain;
        if (rows[i].d === 0) { rows[i].e.right++; }
        s.gains[rows[i].e.id] = rows[i].gain;
      }
      this.teamGains(s.gains, false);
      this.commit();

      this.numberBig.textContent = (q.unit === 'г.' || q.unit === 'year' ? String(q.answer) : Q.fmt(q.answer));
      this.numberBig.classList.add('is-shown', 'tv-anim-pop');
      this.numberNote.textContent = q.unit === 'г.' || q.unit === 'year' ? L('год', 'year') : (q.unit || L('правильный ответ', 'the right answer'));
      TV.clear(this.guesses);
      for (i = 0; i < rows.length && i < 5; i++) {
        var r = el('div', 'qz-guess tv-anim-rise' + (rows[i].gain ? ' is-won' : ''), null, this.guesses);
        r.style.animationDelay = (i * 90) + 'ms';
        el('span', 'qz-guess-name', rows[i].e.name, r);
        el('span', 'qz-guess-val', String(rows[i].v), r);
        el('span', 'qz-guess-gain', rows[i].gain ? '+' + rows[i].gain : (rows[i].d === 0 ? '' : L('мимо', 'wrong')), r);
      }
      if (!rows.length) { el('div', 'qz-guess qz-guess--none', L('Никто не ответил', 'Nobody answered'), this.guesses); }
      else if (rows.length > 5) { el('div', 'tv-small tv-dim', L('и ещё ', '+') + (rows.length - 5), this.guesses); }
      this.showExpl(q.expl);
      this.paintStrip(s.gains);
      TV.sfx(rows.length ? 'good' : 'bad');
      this.toEach(function (p) {
        var g = s.gains[p.id] || 0, ans = s.answers[p.id];
        patchView(p.id, { reveal: { correct: q.answer, result: g > 0 ? 'good' : 'bad',
                                      title: g > 0 ? (ans && ans.value === q.answer ? L('Точно в цель!', 'Spot on!') : L('Близко!', 'Close!')) : (ans ? L('Мимо', 'Wrong') : L('Нет ответа', 'No answer')),
                                      text: g > 0 ? '+' + g : L('Очки достались тем, кто ближе', 'Points went to the closest') }, score: scoreText(p) });
        return null;
      });
      this.afterReveal(1000);
    },

    /* ----------------------------------------------------- buzzer round */
    buzz: function (secs) {
      var self = this, s = this.s;
      s.phase = 'buzz';
      this.strip.hidden = s.attempt > 0;          /* the banner takes its place after a wrong answer */
      this.banner.classList.add('is-hidden');
      /* 1.2.0: a fresh buzzer view with the time left on it (before, the phones had no countdown here) */
      s.view = s.id + '-b' + s.attempt + 'on';
      this.toEach(function (e) {
        var out = !!s.failed[e.id];
        return { type: 'buzzer', id: s.view, header: self.header() + L(' · кто быстрее', ' · fastest finger'), score: scoreText(e), title: L('Кто быстрее', 'Fastest finger'),
                 text: out ? L('Ты уже отвечал — теперь шанс у остальных.', 'You have answered — now the others get a chance.')
                           : (s.attempt ? L('Ответ был неверным. Знаешь правильный? Жми!', 'That was wrong. Know the right one? Press!') : L('Знаешь ответ? Жми!', 'Know it? Press!')),
                 locked: out ? true : undefined, lock_text: out ? L('Пропуск', 'Skip') : undefined, timer: out ? undefined : { seconds: secs } };
      });
      this.setHints([]);
      this.paintStrip();
      this.timer.classList.remove('is-hidden');
      this.bar.classList.remove('is-hidden');
      this.countdown(secs, function () { if (s.phase === 'buzz') { self.revealBuzzer(null); } });
    },
    judge: function (e) {
      var self = this, s = this.s, q = s.q, i;
      s.qLeft = s.cd ? s.cd.left() : 10;        /* what is left of the question time for the others */
      s.cd.stop();
      s.phase = 'judge';
      s.who = e.id;
      this.strip.hidden = true;
      this.bar.classList.add('is-hidden');
      /* the one who pressed first has Q.cfg.buzzSecs to answer: a big countdown on the TV and on that phone */
      var secs = Q.cfg.buzzSecs;
      this.numLabel.textContent = L('на ответ', 'to answer');
      this.timer.classList.remove('is-hidden');
      this.timer.classList.add('qz-timer--judge');
      this.num.classList.remove('is-urgent');
      Q.ringReset(this.timer);
      s.jcd = this.cdown(secs, function (left) {
        self.num.textContent = String(left);
        Q.ringSet(self.timer, left, secs);
        if (left <= 5) { self.num.classList.add('is-urgent'); if (left > 0) { TV.sfx('tick'); } }
      }, function () { if (self.s === s && s.phase === 'judge') { TV.toast(L('Время на ответ вышло', 'Answer time is up'), 2000); self.judged(-2); } });
      this.banner.className = 'qz-banner tv-anim-pop';
      TV.clear(this.banner);
      el('b', '', e.name, this.banner);
      el('span', '', L(' отвечает вслух и нажимает ответ на телефоне. Можно и пультом: выберите названный ответ.', ' answers out loud and taps it on the phone. Or use the remote: pick the answer given.'), this.banner);
      this.silent = TV.button(L('Нет ответа', 'No answer'), function () { self.judged(-1); }, 'tv-btn--small qz-silent', { id: 'silent' });
      this.banner.appendChild(this.silent);
      for (i = 0; i < 4; i++) {
        if (s.wrong[i]) { continue; }
        (function (idx, t) {
          t.setAttribute('data-focus', '');
          t.onclick = function () { if (self.s && self.s.phase === 'judge') { self.judged(idx); } };
        })(i, this.tiles[i]);
      }
      this.setHints([['◀ ▶ ▲ ▼', L('выбор', 'move')], ['OK', L('это ответ игрока', 'this is the player\'s answer')], ['1–4', L('то же, что A–D', 'same as A–D')]]);
      TV.sfx('ok');
      if (!TV.dialogOpen()) { for (i = 0; i < 4; i++) { if (!s.wrong[i]) { TV.focus(this.tiles[i], true); break; } } }
      /* 1.1.0: no host needed — the one answering says it out loud and taps it on their own phone (the remote can
         still mark it on the TV), so a game with phones alone never stalls here */
      var left = [];
      for (i = 0; i < 4; i++) { if (!s.wrong[i]) { left.push({ id: 'o' + i, text: Q.LETTERS[i] + ' \u00b7 ' + q.opts[i], color: Q.ANSWER_COLORS[i] }); } }
      s.jview = s.id + '-j' + s.attempt;
      this.toEach(function (p) {
        if (p.id === e.id) { return { type: 'choice', id: s.jview, header: self.header(), score: scoreText(p), title: L('Твой ответ!', 'Your answer!'),
                                      text: L('Назови ответ вслух и нажми его здесь. У тебя ', 'Say your answer out loud and tap it here. You have ') + secs + L(' секунд.', ' seconds.'), options: left, timer: { seconds: secs } }; }
        return { type: 'message', header: self.header(), score: scoreText(p), icon: '…', title: L('Отвечает ', 'Answering: ') + e.name, text: L('Слушаем. Если ошибётся — кнопка включится снова.', 'Listening. If wrong, the button switches on again.') };
      });
    },
    unfocusTiles: function () {
      for (var i = 0; i < this.tiles.length; i++) { this.tiles[i].removeAttribute('data-focus'); this.tiles[i].classList.remove('is-focus'); this.tiles[i].onclick = null; }
      if (this.silent && this.silent.parentNode) { this.silent.parentNode.removeChild(this.silent); }
      this.silent = null;
    },
    judged: function (idx) {
      var self = this, s = this.s, q = s.q, e = G.players[s.who];
      if (s.phase !== 'judge' || !e) { return; }
      if (s.jcd) { s.jcd.stop(); s.jcd = null; }
      this.timer.classList.remove('qz-timer--judge');
      this.numLabel.textContent = L('секунд', 'seconds');
      this.unfocusTiles();
      if (idx === q.right) {
        s.gains[e.id] = (s.gains[e.id] || 0) + Q.BUZZ_WIN;
        e.score += Q.BUZZ_WIN; e.streak++; e.right++;
        this.revealBuzzer(e);
        return;
      }
      var loss = Math.min(Q.BUZZ_FAIL, e.score);
      e.score -= loss; e.streak = 0;
      s.gains[e.id] = (s.gains[e.id] || 0) - loss;
      s.failed[e.id] = 1;
      if (idx >= 0) { s.wrong[idx] = 1; this.tiles[idx].classList.add('is-bad', 'tv-anim-shake'); }
      TV.sfx('bad');
      var list = this.active(), left = 0, opts = 0, i;
      for (i = 0; i < list.length; i++) { if (!s.failed[list[i].id] && online(list[i].id)) { left++; } }
      for (i = 0; i < 4; i++) { if (!s.wrong[i]) { opts++; } }
      if (left && opts >= 2) {
        s.attempt++;
        s.phase = 'pause';
        TV.clear(this.banner);
        el('b', '', e.name, this.banner);
        el('span', '', (idx === -2 ? L(' не успевает ответить: −', ' runs out of time: −') : (idx === -1 ? L(' молчит: −', ' stays silent: −') : L(' ошибается: −', ' is wrong: −'))) + loss + L('. Кнопки снова включены!', '. The buttons are on again!'), this.banner);
        this.buzz(Math.max(5, Math.ceil(s.qLeft || 0)));
        this.banner.classList.remove('is-hidden');
      } else {
        this.revealBuzzer(null);
      }
    },
    revealBuzzer: function (winner) {
      var self = this, s = this.s, q = s.q, i;
      if (s.cd) { s.cd.stop(); }
      if (s.jcd) { s.jcd.stop(); s.jcd = null; }
      this.timer.classList.remove('qz-timer--judge');
      s.phase = 'reveal';
      this.strip.hidden = true;
      this.unfocusTiles();
      this.timer.classList.add('is-hidden');
      this.bar.classList.add('is-hidden');
      this.teamGains(s.gains, true);
      this.commit();
      for (i = 0; i < 4; i++) {
        this.tiles[i].classList.remove('tv-anim-rise', 'tv-anim-shake');
        if (i === q.right) { this.tiles[i].classList.add('is-good', 'tv-anim-pop'); Q.shine(this.tiles[i]); }
        else if (!s.wrong[i]) { this.tiles[i].classList.add('is-dim'); }
      }
      this.banner.className = 'qz-banner tv-anim-pop' + (winner ? ' is-win' : '');
      TV.clear(this.banner);
      if (winner) { el('b', '', winner.name, this.banner); el('span', '', L(' берёт вопрос: +', ' takes the question: +') + Q.BUZZ_WIN, this.banner); }
      else { el('span', '', L('Вопрос остался без хозяина. Верный ответ: ', 'Nobody took the question. The right answer: '), this.banner); el('b', '', q.opts[q.right], this.banner); }
      this.paintStrip(s.gains);
      TV.sfx(winner ? 'good' : 'bad');
      this.toEach(function (p) {
        var g = s.gains[p.id] || 0;
        return { type: 'message', header: self.header(), score: scoreText(p),
                 state: g > 0 ? 'good' : (g < 0 ? 'bad' : 'neutral'),
                 title: g > 0 ? L('Верно! +', 'Right! +') + g : (g < 0 ? L('Мимо: −', 'Wrong: −') + (-g) : (s.failed[p.id] ? L('Мимо', 'Wrong') : (winner ? L('Быстрее был ', 'Faster: ') + winner.name : L('Никто не ответил', 'Nobody answered')))),
                 text: L('Верный ответ: ', 'Right answer: ') + q.opts[q.right] };
      });
      this.afterReveal();
    },

    /* ----------------------------------------------------- 5. scoreboard */
    scores: function () {
      var self = this, s = this.s, rows = standings(), i;
      s.phase = 'scores';
      s.view = null;
      Q.decor('game');
      TV.clear(this.body);
      TV.clear(this.strip);
      this.strip.hidden = true;
      var last = s.i + 1 >= G.plan.length;
      var big = rows.length <= 4;
      var wrap = el('div', 'qz-board' + (big ? ' qz-board--big' : ''), null, this.body);
      el('div', 'tv-eyebrow', last ? L('Перед финалом… нет, это и был финал', 'Before the final… no, that was the final') : L('После вопроса ', 'After question ') + (s.i + 1) + L(' из ', ' of ') + G.plan.length, wrap);
      el('div', 'tv-h1 qz-board-title', G.teams ? L('Счёт команд', 'Team scores') : L('Таблица', 'Scoreboard'), wrap);
      var H = big ? 116 : 86, shown = Math.min(rows.length, 7);
      var box = el('div', 'qz-board-rows', null, wrap);
      box.style.height = (shown * H) + 'px';
      var prev = this.rank || [];
      var gainOf = {};
      if (G.teams) { for (i = 0; i < rows.length; i++) { gainOf[rows[i].id] = rows[i].score - (this.prevScore && this.prevScore[rows[i].id] || 0); } }
      else { gainOf = s.gains; }
      var els = [];
      for (i = 0; i < rows.length; i++) {
        var r = rows[i];
        var was = prev.indexOf(r.id);
        if (was < 0) { was = Math.max(i, prev.length); }
        var row = el('div', 'qz-row' + (r.gone ? ' is-gone' : ''), null, box);
        row.style.transform = 'translateY(' + (was * H) + 'px)';
        var fill = el('i', 'qz-row-bar', null, row);          /* 1.2.0: a bar for the score, grows with it */
        if (r.color) { fill.style.background = r.color; }
        var place = el('span', 'qz-row-place', String(was + 1), row);
        var dot = el('i', 'qz-row-dot', null, row);
        if (r.color) { dot.style.background = r.color; } else { dot.style.display = 'none'; }
        var nm = el('span', 'qz-row-name', r.name, row);
        if (r.note) { el('small', '', r.note, nm); }
        var move = el('span', 'qz-row-move', '', row);
        var g = gainOf[r.id] || 0;
        el('span', 'qz-row-gain' + (g > 0 ? ' is-plus' : (g < 0 ? ' is-minus' : '')), g ? (g > 0 ? '+' : '−') + Math.abs(g) : '', row);
        var sc = el('span', 'qz-row-score', Q.fmt(r.score - g), row);
        els.push({ row: row, place: place, move: move, score: sc, from: r.score - g, to: r.score, was: was, now: i, fill: fill });
      }
      var top = 1;
      for (i = 0; i < els.length; i++) { top = Math.max(top, els[i].to, els[i].from); }
      for (i = 0; i < els.length; i++) { els[i].fill.style.transform = 'scaleX(' + (Math.max(0, els[i].from) / top).toFixed(3) + ')'; }
      /* FLIP: rows start where they were, then slide to the new places while the scores count up */
      TV.after(700, function () {
        var moved = false;
        for (var k = 0; k < els.length; k++) {
          var x = els[k];
          x.row.style.transform = 'translateY(' + (x.now * H) + 'px)';
          x.fill.style.transform = 'scaleX(' + (Math.max(0, x.to) / top).toFixed(3) + ')';
          x.place.textContent = String(x.now + 1);
          if (prev.length && x.now < x.was) { x.move.textContent = '▲'; x.move.className = 'qz-row-move is-up'; moved = true; }
          else if (prev.length && x.now > x.was) { x.move.textContent = '▼'; x.move.className = 'qz-row-move is-down'; }
          if (x.now === 0) { x.row.classList.add('is-lead'); }
        }
        if (moved) { TV.sfx('good'); }
        var step = 0;
        var tick = TV.every(50, function () {
          step++;
          for (var m = 0; m < els.length; m++) {
            els[m].score.textContent = Q.fmt(Math.round(els[m].from + (els[m].to - els[m].from) * Math.min(1, step / 12)));
          }
          if (step >= 12) { tick.stop(); }
        });
      });
      this.rank = [];
      this.prevScore = {};
      for (i = 0; i < rows.length; i++) { this.rank.push(rows[i].id); this.prevScore[rows[i].id] = rows[i].score; }
      if (rows.length > shown) { el('div', 'tv-small tv-dim qz-board-more', L('и ещё ', '+') + (rows.length - shown), wrap); }
      if (G.teams) {
        var solo = entries().slice(0).sort(function (a, b) { return b.score - a.score; });
        if (solo.length && solo[0].score > 0) { el('div', 'tv-text tv-dim qz-board-more', L('Лучший игрок: ', 'Best player: ') + solo[0].name + ' · ' + Q.fmt(solo[0].score), wrap); }
      }

      this.setHints([['OK', last ? L('к награждению', 'to the awards') : L('следующий вопрос', 'next question')]]);
      this.toEach(function (p) {
        var place = G.teams ? placeOf(rows, 'team' + p.team) : placeOf(rows, p.id);
        return { type: 'message', header: self.header(), score: scoreText(p), icon: String(place),
                 state: place === 1 ? 'good' : 'neutral',
                 title: G.teams ? L('Команда ', 'Team ') + teamName(p.team) + ': ' + Q.place(place) : (Q.EN ? 'You are in ' + Q.ordinal(place) + ' place' : 'Ты на ' + place + '-м месте'),
                 text: (G.teams ? L('У команды ', 'Your team has ') + Q.pts(G.teamScores[p.team] || 0) + L(', у тебя ', ', you have ') : L('У тебя ', 'You have ')) + Q.pts(p.score) +
                       (last ? '' : L('\nСледующий вопрос — на экране.', '\\nThe next question is on the TV.')) };
      });
      this.wait(5600, function () { if (last) { self.finish(); } else { self.question(s.i + 1); } }, true);
    },

    /* ------------------------------------------------------------ final */
    finish: function () {
      var rows = standings(), list = entries(), i, best = null;
      if (room && room.vote()) { room.nextVote(null); }
      G.phase = 'final'; G.idx = G.plan.length; save();
      for (i = 0; i < list.length; i++) { if (!best || list[i].score > best.score) { best = list[i]; } }
      var st = TV.store.get('stats', {}) || {};
      st.games = (st.games || 0) + 1;
      st.partyGames = (st.partyGames || 0) + 1;
      if (rows.length) { st.lastWinner = rows[0].name; }
      if (best && best.score > (st.partyBest || 0)) { st.partyBest = best.score; st.partyBestName = best.name; }
      TV.store.set('stats', st);

      for (i = 0; i < list.length; i++) {
        if (list[i].gone) { continue; }
        var place = G.teams ? placeOf(rows, 'team' + list[i].team) : placeOf(rows, list[i].id);
        sendView(list[i].id, { type: 'message', header: L('Итоги', 'Results'), score: scoreText(list[i]), state: place === 1 ? 'good' : 'neutral',
          icon: String(place), title: place === 1 ? (G.teams ? L('Победа команды!', 'Your team wins!') : L('Победа!', 'You win!')) : Q.place(place),
          text: (G.teams ? L('Команда ', 'Team ') + teamName(list[i].team) + ' — ' + Q.pts(G.teamScores[list[i].team] || 0) + '\n' : '') +
                L('Твой счёт: ', 'Your score: ') + Q.pts(list[i].score) + L(', верных ответов: ', ', right answers: ') + list[i].right });
      }
      var total = 0, right = 0;
      for (i = 0; i < list.length; i++) { right += list[i].right; total++; }
      var stats = [[G.plan.length, Q.plural(G.plan.length, L('вопрос', 'question'), L('вопроса', 'questions'), L('вопросов', 'questions'))], [list.length, Q.plural(list.length, L('игрок', 'player'), L('игрока', 'players'), L('игроков', 'players'))]];
      if (best) { stats.push([best.name, G.teams ? L('лучший игрок · ', 'best player · ') + Q.fmt(best.score) : L('больше всех верных: ', 'most right answers: ') + mostRight(list)]); }
      TV.replace('final', {
        room: room, players: list.filter(function (e) { return !e.gone; }).map(function (e) { return e.id; }),
        sub: L('Награждение', 'Awards'), eyebrow: G.teams ? L('Команды-победители', 'Winning teams') : L('Победители', 'Winners'), rows: rows, stats: stats,
        buttons: [
          { label: L('Ещё игра', 'Another game'), primary: true, onPick: function () { TV.replace('lobby'); } },
          { label: L('В меню', 'Menu'), onPick: function () { closeRoom(); TV.home(); } }
        ],
        backHint: L('в лобби', 'to the lobby'),
        onBack: function () { TV.replace('lobby'); }
      });
      function mostRight(l) { var m = 0; for (var j = 0; j < l.length; j++) { m = Math.max(m, l[j].right); } return m; }
    },

    onKey: function (key) {
      var self = this, s = this.s;
      if (key === TV.KEY.BACK) { this.pauseMenu(); return true; }
      if (s && s.phase === 'judge') {
        var d = TV.digit(key);
        if (d >= 1 && d <= 4 && !s.wrong[d - 1]) { this.judged(d - 1); return true; }
        return false;                       /* arrows + OK go to the tiles */
      }
      if (key === TV.KEY.OK) {
        if (this.skip) { TV.sfx('ok'); this.skip(); }
        return true;
      }
      return true;                          /* nothing to focus during the show */
    }
  };

  TV.screen('show', SHOW);
  Q.showDef = SHOW;

  /* test hook + what other files need */
  Q.party = {
    state: function () { return G; },
    room: function () { return room; },
    info: function () { return info; },
    /* a game that can be continued after a TV restart: {fest: bool} or null */
    buildPlan: function () { return buildPlan(); },      /* test hook */
    resumable: function () {
      var saved = TV.store.get('party', null);
      return saved && saved.phase === 'game' && saved.plan && saved.idx < saved.plan.length ? saved : null;
    }
  };
})();
