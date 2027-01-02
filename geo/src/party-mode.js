/* «Гео» — the phone party mode, built on the party hub (party.js).
 * The TV is the host: it shows the clue, the phones show four buttons (`choice` view).
 * State that must survive a restart of the TV app is kept in TV.store under "party". ES5 only. */
(function () {
  'use strict';

  var U = GeoUI, G = U.G, L = TV.L, M = GeoModes, P = GeoPlaces;
  var SECONDS = 20;            /* time to answer on the phone */
  /* 1.2.0: the time of the other modes on the phones */
  var MODE_SECONDS = { quiz: 20, hilo: 15, clues: 30, nb: 30, pin: 30 };
  var CLUE_MS = 5000;
  var TEAM_COLORS = ['#5fb0ff', '#ffd166'];
  var TEAM_NAME = TV.lang === 'en' ? ['Blue team', 'Gold team'] : ['Синие', 'Золотые'];
  var PIN_COLORS = ['#e5484d', '#3b82f6', '#1fa85c', '#f6b90b', '#8b5cf6', '#f97316', '#ec4899', '#12a594', '#e2e8f0', '#a3e635'];
  /* the short rules in the lobby */
  var PARTY_RULES = TV.lang === 'en' ? {
    quiz: 'Ten questions, four answers on every phone. The faster the right answer, the more points.',
    pin: 'Ten places: each phone shows a map — pinch to zoom, tap to put the pin, then «Here». The closer, the more points (up to 1000).',
    hilo: 'Ten pairs of countries: which has more people or more land? Tap one of the two.',
    clues: 'A clue every 5 seconds on the TV. Answer on the phone when you are sure: the fewer clues, the more points.',
    nb: 'A country is shown: tap every neighbour among the names on your phone, then «Done». +100 for each right one, −50 for a wrong one.',
    blitz: 'One minute, everyone on their own: the next question comes as soon as you answer. Questions are on the phones.'
  } : {
    quiz: 'Десять вопросов, на каждом телефоне четыре ответа. Чем быстрее верный ответ, тем больше очков.',
    pin: 'Десять мест: на телефоне карта — раздвинь пальцами, коснись, где поставить булавку, и «Здесь». Чем ближе, тем больше очков (до 1000).',
    hilo: 'Десять пар стран: где больше жителей или площадь? Нажми одну из двух.',
    clues: 'Каждые 5 секунд на телевизоре новая подсказка. Отвечай на телефоне, как только уверен: чем меньше подсказок, тем больше очков.',
    nb: 'Показана страна: отметь на телефоне всех её соседей и нажми «Готово». +100 за верного соседа, −50 за ошибку.',
    blitz: 'Одна минута, каждый сам за себя: следующий вопрос приходит сразу после ответа. Вопросы — на телефонах.'
  };
  var GRACE_MS = 700;          /* the TV waits a little longer than the phones, so a last-moment tap still counts */
  /* how long the reveal and the scoreboard stay comes from the «После ответа» setting (GeoUI.partyPace) */
  var COLORS = ['red', 'blue', 'yellow', 'green'];
  var HEADER = L('Гео', 'Geo');

  function ordinal(n) {
    var a = n % 100, b = n % 10;
    return n + (a >= 11 && a <= 13 ? 'th' : (b === 1 ? 'st' : (b === 2 ? 'nd' : (b === 3 ? 'rd' : 'th'))));
  }
  function fresh(code) {
    return { code: code || null, phase: 'lobby', qi: 0, qs: null, scores: {}, gameNo: 1, teams: {},
      cfg: { mode: 'quiz', type: 'mix', region: 'world', diff: 'medium', teams: 0 } };
  }
  function cfgFromSettings() {
    var st = U.settings, mode = M.MODES.indexOf(st.partyMode) >= 0 ? st.partyMode : 'quiz', types = st.partyTypes || {};
    var type = M.typesOf(mode).indexOf(types[mode]) >= 0 ? types[mode] : (mode === 'quiz' && st.partyType ? st.partyType : M.typesOf(mode)[0]);
    var region = M.regionsOf(mode).indexOf(st.partyRegion) >= 0 ? st.partyRegion : 'world';
    if (!M.typeOk(mode, type, region)) { type = M.typesOf(mode)[0]; }
    return { mode: mode, type: type, region: region, diff: st.partyDiff || 'medium', teams: st.partyTeams ? 2 : 0 };
  }
  function phoneText(q) {
    var c = q.iso ? G.country(q.iso) : null;
    if (q.kind === 'hilo') { return M.prompt(q); }
    if (q.kind === 'clues') { return L('Подсказки — на экране телевизора. Отвечай, как только догадаешься', 'The clues are on the TV. Answer as soon as you know'); }
    if (q.kind === 'nb') { return M.subjectText(q) + L(': отметь всех соседей и нажми «Готово»', ': tap every neighbour, then «Done»'); }
    if (['city', 'sight', 'nature', 'river', 'curr', 'cur', 'lang', 'acap', 'acapr', 'acity', 'asight'].indexOf(q.kind) >= 0) { return M.subjectText(q) + ' — ' + M.prompt(q).toLowerCase(); }
    if (['terr', 'ashape', 'amap'].indexOf(q.kind) >= 0) { return M.prompt(q) + L(' Смотри на экран телевизора', ' Look at the TV'); }
    if (q.kind === 'flag') { return L('Чей это флаг? Смотри на экран телевизора', 'Whose flag is it? Look at the TV'); }
    if (q.kind === 'shape') { return L('Что это за страна? Силуэт — на экране телевизора', 'Which country is it? The outline is on the TV'); }
    if (q.kind === 'map') { return L('Какая страна отмечена на карте? Смотри на экран телевизора', 'Which country is marked on the map? Look at the TV'); }
    if (q.kind === 'cap') { return L(c.name + ': какая столица?', c.name + ': what is the capital?'); }
    return L(c.capital + ' — столица какой страны?', c.capital + ' is the capital of…?');
  }

  U.reg('party', {
    /* ------------------------------------------------------------ life cycle */
    render: function (root) {
      var self = this, saved = TV.store.get('party', null);
      U.applyPending();
      self.alive = true;
      self.root = root;
      self.S = saved && saved.code ? saved : fresh(null);
      if (!self.S.cfg) { self.S.cfg = fresh().cfg; }
      if (!self.S.cfg.mode) { self.S.cfg.mode = 'quiz'; }
      if (!self.S.teams) { self.S.teams = {}; }
      if (!self.S.scores) { self.S.scores = {}; }
      self.room = null; self.ready = false; self.view = ''; self.answers = {}; self.asked = {}; self.vid = null;
      self.qStartAt = 0; self.timer = null; self.resumeOffer = false; self.nextT = null; self.clue = null;
      self.started = false; self.startedAt = 0; self.liveImgs = 0; self.revealAt = 0; self.boardAt = 0;
      var ui = TV.layout(root, { sub: L('Игра с телефонами', 'Playing with phones'), hints: [[L('Назад', 'Back'), L('выйти', 'leave')]] });
      self.ui = ui;
      self.badge = TV.el('div', 'tv-chip hub-badge is-hidden', L('Хаб не отвечает…', 'The hub does not answer…'), ui.right);
      self.codeChip = TV.el('div', 'tv-chip is-hidden', [L('Код', 'Code'), TV.el('b', '', '')], ui.right);
      self.body = ui.body;
      self.showWait(L('Подключаемся к хабу…', 'Connecting to the hub…'), '');
      self.connect();
    },
    onHide: function () { /* the room stays; timers are stopped by the kit */ },

    save: function () { TV.store.set('party', this.S); },
    hints: function (list) { TV.hints(list, this.root); },

    connect: function () {
      var self = this;
      self.ready = false;
      self.room = Party.host({ game: 'geo', title: HEADER }, {
        onReady: function (info) { if (self.alive) { self.onReady(info); } },
        onJoin: function (p) { if (self.alive) { self.onJoin(p); } },
        onLeave: function () { if (self.alive) { self.paintPlayers(); self.checkAll(); } },
        onRejoin: function () { if (self.alive) { self.paintPlayers(); } },
        onPlayers: function () { if (self.alive) { self.paintPlayers(); } },
        onEvent: function (p, ev) { if (self.alive) { self.onEvent(p, ev); } },
        onStatus: function (s) {
          if (!self.alive) { return; }
          self.badge.className = 'tv-chip hub-badge' + (s === 'connected' || !self.ready ? ' is-hidden' : '');
          if (!self.ready && s === 'offline') { self.showOffline(); }
        },
        onError: function (e) {
          if (!self.alive) { return; }
          if (e && e.code === 'unreachable' && !self.ready) { self.showOffline(); }
          if (e && e.code === 'replaced') { TV.toast(L('Эту комнату открыли на другом экране', 'This room was opened on another screen'), 4000); }
        }
      });
    },

    quit: function (close) {
      var self = this;
      self.alive = false;
      if (self.room) {
        if (close && self.ready) { self.room.close(); } else { self.room.detach(); }
      }
      if (close) { TV.store.remove('party'); try { window.localStorage.removeItem('party:host:geo'); } catch (e) {} }
      TV.back();
    },
    askQuit: function () {
      var self = this, mid = self.S.phase === 'question' || self.S.phase === 'reveal' || self.S.phase === 'blitz';
      if (!self.ready) { self.quit(false); return; }
      TV.dialog({
        title: mid ? L('Завершить игру?', 'End the game?') : L('Закрыть комнату?', 'Close the room?'),
        text: mid ? L('Игра прервётся, а комната закроется: телефоны увидят «Игра завершена».', 'The game stops and the room closes: the phones will see “Game over”.') :
          L('Телефоны отключатся. Чтобы сыграть снова, нужно будет заново ввести код.', 'The phones will be disconnected. To play again, they will need to enter a new code.'),
        buttons: [{ label: L('Остаться', 'Stay'), primary: true }, { label: mid ? L('Завершить', 'End') : L('Закрыть', 'Close'), onPick: function () { self.quit(true); } }]
      });
    },

    onKey: function (key) {
      var self = this;
      if (key === TV.KEY.BACK) { self.askQuit(); return true; }
      if (self.view === 'lobby') { self.lobbyMoved = true; }
      if (self.view === 'blitz') { return true; }
      if (self.view === 'question') {
        /* nothing to choose on the TV while the phones answer; OK after the reveal shows the scores at once */
        if (key === TV.KEY.OK && self.S.phase === 'reveal' && !self.boardShown) { self.showBoard(); }
        return true;
      }
      return false;
    },

    /* ------------------------------------------------------------ hub callbacks */
    onReady: function (info) {
      var self = this, S = self.S, mid;
      self.ready = true;
      self.badge.className = 'tv-chip hub-badge is-hidden';
      mid = info.resumed && S.code === info.code && S.qs && (S.phase === 'question' || S.phase === 'reveal');
      if (S.phase === 'blitz') { S.phase = 'lobby'; }
      if (!info.resumed || S.code !== info.code) {
        if (S.code && S.code !== info.code && S.qs) { TV.toast(L('Комната создана заново — подключитесь по новому коду', 'A new room was created — join with the new code'), 5000); }
        S = self.S = fresh(info.code);
        S.cfg = cfgFromSettings();
      }
      self.resumeOffer = !!mid;
      if (!mid) { S.phase = 'lobby'; S.qs = null; S.qi = 0; }
      self.save();
      self.codeChip.querySelector('b').textContent = info.code;
      self.showLobby();
    },

    onJoin: function (p) {
      var self = this, S = self.S, left;
      if (!S.scores[p.id]) { S.scores[p.id] = { name: p.name, pts: 0, right: 0 }; }
      S.scores[p.id].name = p.name;
      if (S.cfg.teams && S.teams[p.id] === undefined) { S.teams[p.id] = self.smallerTeam(); }
      self.save();
      if (S.cfg.mode === 'blitz' && self.view === 'blitz') {
        if (self.blitzLeft() >= 5) { self.blitzSend(p.id, ''); } else { self.room.send(p.id, { type: 'message', header: HEADER, title: L('Игра уже идёт', 'The game is on'), text: L('Блиц почти закончился — до следующего раунда!', 'The blitz is nearly over — see you next round!') }); }
        TV.sfx('ok'); self.paintPlayers(); return;
      }
      if (self.view === 'question' && S.phase === 'question' && !self.started) {
        /* the picture is still loading on the TV: the question goes to everybody in a moment */
        self.room.send(p.id, { type: 'message', header: HEADER, title: L('Сейчас будет вопрос', 'A question is coming'), text: L('Смотри на телевизор', 'Look at the TV') });
      } else if (self.view === 'question' && S.phase === 'question' && self.timer) {
        /* late joiner: straight into the current question if there is still time to read it */
        left = Math.floor(self.timer.left());
        if (left >= 5) { self.sendQuestion(p, left); }
        else { self.room.send(p.id, { type: 'message', header: HEADER, title: L('Игра уже идёт', 'The game is on'), text: L('Со следующего вопроса ты в игре', 'You are in from the next question') }); }
      } else if (self.view === 'question') {
        self.room.send(p.id, { type: 'message', header: HEADER, title: L('Игра уже идёт', 'The game is on'), text: L('Со следующего вопроса ты в игре', 'You are in from the next question') });
      } else if (self.view === 'final') {
        self.room.send(p.id, { type: 'lobby', header: HEADER, text: L('Раунд только что закончился. Следующий начнётся на телевизоре.', 'The round has just ended. The next one starts on the TV.') });
      } else {
        self.room.send(p.id, { type: 'lobby', header: HEADER, text: self.resumeOffer ? L('Игра сейчас продолжится — смотри на телевизор.', 'The game is about to continue — look at the TV.') : L('Ждём остальных. Игра начнётся на телевизоре.', 'Waiting for the others. The game starts on the TV.') });
      }
      TV.sfx('ok');
      self.paintPlayers();
    },

    onEvent: function (p, ev) {
      var self = this, mode = self.S.cfg.mode, v;
      if (mode === 'blitz') { self.blitzEvent(p, ev); return; }
      if (self.S.phase !== 'question' || !self.vid || ev.view_id !== self.vid || ev.type !== 'answer') { return; }
      if (mode === 'nb') { self.nbEvent(p, ev); return; }
      if (self.answers[p.id]) { return; }
      v = String(ev.value);
      if (mode === 'pin' && !/^pin:-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(v)) { return; }
      self.answers[p.id] = { value: v, at: ev.at, ms: ev.ms, shown: self.clue && self.clue.cluesShown ? self.clue.cluesShown : 0 };
      TV.sfx('move');
      self.paintPlayers();
      self.checkAll();
    },
    /* Neighbours: every tap toggles a name; «Done» hands in (the phone's view is repeatable) */
    nbEvent: function (p, ev) {
      var self = this, q = self.S.qs[self.S.qi], a = self.answers[p.id], v = String(ev.value), k, list;
      if (a) { return; }                                             /* already handed in */
      list = self.picks[p.id] = self.picks[p.id] || [];
      if (v === 'done') {
        self.answers[p.id] = { value: 'done', picked: list.slice(), at: ev.at };
        self.room.update(p.id, { options: self.nbOptions(q, list, true), locked: true, lock_text: L('Принято! Ждём остальных', 'Handed in! Waiting for the others') });
        TV.sfx('move'); self.paintPlayers(); self.checkAll();
        return;
      }
      k = Number(v.slice(1));
      if (!(k >= 0 && k < q.options.length)) { return; }
      if (list.indexOf(k) >= 0) { list.splice(list.indexOf(k), 1); } else { list.push(k); }
      self.room.update(p.id, { options: self.nbOptions(q, list, false) });
    },
    /* after the reveal: the neighbours green, the names marked by mistake red */
    nbResult: function (q, picked) {
      var out = [], i, r;
      for (i = 0; i < q.options.length; i++) {
        r = q.right.indexOf(i) >= 0;
        out.push({ id: 'o' + i, text: (picked.indexOf(i) >= 0 ? '✓ ' : '') + q.options[i], color: r ? 'green' : (picked.indexOf(i) >= 0 ? 'red' : 'gray') });
      }
      return out;
    },
    nbOptions: function (q, picked, done) {
      var out = [], i;
      for (i = 0; i < q.options.length; i++) {
        out.push({ id: 'o' + i, text: (picked.indexOf(i) >= 0 ? '✓ ' : '') + q.options[i], color: picked.indexOf(i) >= 0 ? 'green' : 'gray' });
      }
      if (!done) { out.push({ id: 'done', text: L('Готово', 'Done') + (picked.length ? ' (' + picked.length + ')' : ''), color: 'blue' }); }
      return out;
    },
    /* teams (1.2.0): 0 = everyone for themselves, 2 = two teams, the score of a team is the average of its players */
    smallerTeam: function () {
      var n = [0, 0], k;
      for (k in this.S.teams) { if (Object.prototype.hasOwnProperty.call(this.S.teams, k)) { n[this.S.teams[k]]++; } }
      return n[1] < n[0] ? 1 : 0;
    },
    assignTeams: function () {
      var S = this.S, list = this.room.players(), i;
      S.teams = {};
      if (!S.cfg.teams) { return; }
      for (i = 0; i < list.length; i++) { S.teams[list[i].id] = i % 2; }
    },
    teamScores: function () {
      var S = this.S, r = this.ranking(), sum = [0, 0], n = [0, 0], i, t;
      for (i = 0; i < r.length; i++) { t = S.teams[r[i].id]; if (t === 0 || t === 1) { sum[t] += r[i].pts; n[t]++; } }
      return [{ t: 0, pts: n[0] ? Math.round(sum[0] / n[0]) : 0, n: n[0] }, { t: 1, pts: n[1] ? Math.round(sum[1] / n[1]) : 0, n: n[1] }];
    },
    teamHeader: function (id) {
      var t = this.S.cfg.teams ? this.S.teams[id] : undefined;
      return t === 0 || t === 1 ? HEADER + ' · ' + TEAM_NAME[t] : HEADER;
    },
    teamChips: function (parent) {
      var ts = this.teamScores(), box = TV.el('div', 'board-team', null, parent), i;
      for (i = 0; i < 2; i++) {
        var c = TV.el('div', 'team-chip', TEAM_NAME[i] + ' · ' + U.fmt(ts[i].pts), box);
        c.style.background = TEAM_COLORS[i];
      }
      return box;
    },

    online: function () {
      var list = this.room ? this.room.players() : [], out = [], i;
      for (i = 0; i < list.length; i++) { if (list[i].online) { out.push(list[i]); } }
      return out;
    },
    checkAll: function () {
      var self = this, on, i, n = 0;
      if (self.S.phase !== 'question' || self.view !== 'question') { return; }
      on = self.online();
      for (i = 0; i < on.length; i++) { if (self.asked[on[i].id]) { n++; if (!self.answers[on[i].id]) { return; } } }
      if (n > 0) { TV.after(500, function () { self.reveal(); }); }
    },

    /* ------------------------------------------------------------ waiting / offline */
    showWait: function (title, text) {
      var self = this, w;
      self.view = 'wait';
      TV.clear(self.body);
      w = TV.el('div', 'wait', null, self.body);
      TV.el('div', 'tv-h1', title, w);
      if (text) { TV.el('p', 'tv-lead', text, w); }
      var row = TV.el('div', 'tv-row tv-row--center tv-mt-3', null, w);
      self.waitRow = row;
      row.appendChild(TV.button(L('Назад', 'Back'), function () { self.quit(false); }, '', { autofocus: true, id: 'wait-back' }));
      self.hints([['OK', L('выбрать', 'select')], [L('Назад', 'Back'), L('меню', 'menu')]]);
      TV.focus(row.firstChild, true);
    },
    showOffline: function () {
      var self = this, btn;
      if (self.view === 'offline') { return; }
      U.Hub.state = 'off'; U.Hub.at = Date.now();
      self.showWait(L('Хаб не отвечает', 'The hub does not answer'), L('Игре с телефонами нужен хаб в домашней сети (', 'Playing with phones needs the hub on the home network (') + Party.url().replace(/^https?:\/\//, '') +
        L('). Проверь, что сервер включён, и попробуй ещё раз. Остальные режимы работают без него.', '). Check that the server is on and try again. All other modes work without it.'));
      self.view = 'offline';
      btn = TV.button(L('Попробовать ещё раз', 'Try again'), function () {
        if (self.room) { self.room.detach(); }
        self.showWait(L('Подключаемся к хабу…', 'Connecting to the hub…'), '');
        self.connect();
      }, 'tv-btn--primary', { id: 'wait-retry' });
      self.waitRow.insertBefore(btn, self.waitRow.firstChild);
      TV.focus(btn, true);
    },

    /* ------------------------------------------------------------ lobby */
    showLobby: function () {
      var self = this, S = self.S, room = self.room, lobby, join, main, qr, foot, note, pair;
      self.view = 'lobby';
      self.codeChip.classList.add('is-hidden');
      TV.clear(self.body);
      lobby = TV.el('div', 'lobby', null, self.body);
      join = TV.el('div', 'lobby-join', null, lobby);
      TV.el('div', 'tv-small', L('Наведи камеру телефона на код', 'Point your phone camera at the code'), join);
      qr = TV.el('div', 'lobby-qr tv-mt-1', null, join);
      qr.appendChild(Party.qr(room.joinUrl, 380));
      TV.el('div', 'tv-small tv-mt-1', L('или открой ', 'or open ') + room.joinUrl.replace(/^https?:\/\//, '').replace(/\/\?r=.*$/, '') + L(' и введи', ' and enter'), join);
      TV.el('div', 'lobby-code', room.code, join);

      main = TV.el('div', 'lobby-main', null, lobby);
      self.lobbyEyebrow = TV.el('div', 'tv-eyebrow', '', main);
      TV.el('div', 'lobby-title', self.resumeOffer ? L('Игра восстановлена', 'Game restored') : L('Кто играет?', 'Who is playing?'), main);
      self.playersBox = TV.el('div', 'lobby-players', null, main);

      if (self.resumeOffer) {
        TV.el('p', 'tv-lead', L('Телевизор перезапускался посреди игры. Счёт сохранён: остановились на вопросе ', 'The TV restarted in the middle of the game. The scores are kept: we stopped at question ') +
          U.outOf(Math.min(S.qi + 1, S.qs.length), S.qs.length) + '.', main);
      } else {
        set(main, L('Режим', 'Mode'), M.MODES, M.MODE_NAME, S.cfg.mode, 'pmode', function (v) {
          S.cfg.mode = v; U.settings.partyMode = v;
          if (M.typesOf(v).indexOf(S.cfg.type) < 0 || !M.typeOk(v, S.cfg.type, S.cfg.region)) { S.cfg.type = (U.settings.partyTypes || {})[v] || M.typesOf(v)[0]; }
          if (M.regionsOf(v).indexOf(S.cfg.region) < 0) { S.cfg.region = 'world'; }
          if (!M.typeOk(v, S.cfg.type, S.cfg.region)) { S.cfg.type = M.typesOf(v)[0]; }
          U.saveSettings(); self.save(); self.showLobby(); TV.focus('[data-id="pmode-' + v + '"]', true);
        });
        if (M.typesOf(S.cfg.mode).length > 1) {
          var types = M.typesOf(S.cfg.mode).filter(function (t) { return M.typeOk(S.cfg.mode, t, S.cfg.region); }), names = {};
          types.forEach(function (t) { names[t] = M.typeName(S.cfg.mode, t); });
          set(main, L('Тема', 'Topic'), types, names, S.cfg.type, 'ptype', function (v) {
            S.cfg.type = v; if (!U.settings.partyTypes) { U.settings.partyTypes = {}; } U.settings.partyTypes[S.cfg.mode] = v;
            if (S.cfg.mode === 'quiz') { U.settings.partyType = v; }
            U.saveSettings(); self.save();
          });
        }
        set(main, L('Регион', 'Region'), M.regionsOf(S.cfg.mode), G.REGION_NAME, S.cfg.region, 'pregion', function (v) {
          S.cfg.region = v; U.settings.partyRegion = v; U.saveSettings();
          if (!M.typeOk(S.cfg.mode, S.cfg.type, v)) { S.cfg.type = M.typesOf(S.cfg.mode)[0]; self.save(); self.showLobby(); TV.focus('[data-id="pregion-' + v + '"]', true); return; }
          self.save();
        });
      }
      pair = TV.el('div', 'lobby-pair', null, main);
      if (!self.resumeOffer) {
        set(pair, L('Сложность', 'Difficulty'), G.DIFFS, G.DIFF_NAME, S.cfg.diff, 'pdiff', function (v) { S.cfg.diff = v; U.settings.partyDiff = v; U.saveSettings(); self.save(); });
      }
      /* the same setting as «После ответа» in the settings screen */
      set(pair, L('После ответа', 'After an answer'), U.AFTER, U.AFTER_SHORT, U.settings.after, 'pafter', function (v) { U.settings.after = v; U.saveSettings(); });
      if (!self.resumeOffer) {
        set(pair, L('Команды', 'Teams'), ['0', '2'], { 0: L('нет', 'off'), 2: L('две', 'two') }, String(S.cfg.teams || 0), 'pteams', function (v) {
          S.cfg.teams = Number(v); U.settings.partyTeams = !!S.cfg.teams; U.saveSettings(); self.save(); self.paintPlayers();
        });
      }
      foot = TV.el('div', 'lobby-foot', null, main);
      if (self.resumeOffer) {
        self.startBtn = TV.button(L('Продолжить', 'Continue'), function () { self.resumeGame(); }, 'tv-btn--primary', { id: 'start' });
        foot.appendChild(self.startBtn);
        foot.appendChild(TV.button(L('Начать заново', 'Start over'), function () { self.resumeOffer = false; S.phase = 'lobby'; S.qs = null; S.qi = 0; S.scores = {}; self.resetScores(); self.save(); self.showLobby(); }, '', { id: 'restart' }));
        foot.lastChild.style.marginLeft = '32px';
      } else {
        self.startBtn = TV.button(L('Начать игру', 'Start the game'), function () { self.startGame(); }, 'tv-btn--primary', { id: 'start' });
        foot.appendChild(self.startBtn);
        note = TV.el('div', 'tv-small', S.cfg.mode === 'quiz' ? L('Десять вопросов, ' + SECONDS + ' секунд на каждый. Чем быстрее верный ответ, тем больше очков.',
          'Ten questions, ' + SECONDS + ' seconds each. The faster the right answer, the more points.') : PARTY_RULES[S.cfg.mode], foot);
      }
      self.hints([['◀ ▶ ▲ ▼', L('выбор', 'choose')], ['OK', L('отметить или начать', 'select or start')], [L('Назад', 'Back'), L('закрыть комнату', 'close the room')]]);
      self.lobbyHadStart = false; self.lobbyMoved = false;
      self.paintPlayers();

      function set(parent, label, values, names, cur, id, fn) {
        var row = U.chipRow(parent, label, values, names, cur, id, fn);
        row.className = 'lobby-set';
        row.firstChild.className = 'tv-eyebrow';
      }
    },
    /* keep a sensible focus in the lobby while the start button turns on and off */
    lobbyFocus: function () {
      var self = this, f = TV.focused(), ok = f && self.body.contains(f) && !f.hasAttribute('data-disabled');
      if (TV.dialogOpen()) { return; }
      if (ok && f !== self.startBtn && self.lobbyHadStart === false && !self.startBtn.hasAttribute('data-disabled') && !self.lobbyMoved) {
        ok = false;                       /* nobody touched the remote yet: jump to the start button when it wakes up */
      }
      self.lobbyHadStart = !self.startBtn.hasAttribute('data-disabled');
      if (ok) { return; }
      if (!TV.focus(self.startBtn, true) && !TV.focus('[data-id="ptype-' + self.S.cfg.type + '"]', true)) { TV.focus('[data-id="restart"]', true); }
    },
    resetScores: function () {
      var S = this.S, list = this.room.players(), i;
      S.scores = {};
      for (i = 0; i < list.length; i++) { S.scores[list[i].id] = { name: list[i].name, pts: 0, right: 0 }; }
    },

    paintPlayers: function () {
      var self = this, list, i, p, n, chip, box, max, on;
      if (!self.room || !self.ready) { return; }
      list = self.room.players();
      on = self.online().length;
      if (self.view === 'lobby') {
        box = self.playersBox;
        TV.clear(box);
        self.lobbyEyebrow.textContent = list.length ? L('В комнате: ', 'In the room: ') + list.length + (on < list.length ? L(' · на связи ', ' · online ') + on : '') : L('Комната открыта', 'The room is open');
        if (!list.length) { TV.el('p', 'tv-lead', L('Пока никого. Сканируйте код — имена появятся здесь.', 'Nobody yet. Scan the code — names will appear here.'), box); }
        for (i = 0; i < list.length; i++) {
          chip = TV.el('div', 'pchip' + (list[i].online ? '' : ' is-away'), [TV.el('i'), list[i].name], box);
          if (self.S.cfg.teams) { chip.style.boxShadow = 'inset 0 0 0 4px ' + TEAM_COLORS[i % 2]; }
        }
        if (self.startBtn) {
          if (on > 0) { self.startBtn.classList.remove('is-disabled'); self.startBtn.removeAttribute('data-disabled'); }
          else { self.startBtn.classList.add('is-disabled'); self.startBtn.setAttribute('data-disabled', ''); self.startBtn.classList.remove('is-focus'); }
          self.lobbyFocus();
        }
      } else if (self.view === 'question' && self.strip) {
        box = self.strip; TV.clear(box);
        max = 5; n = 0;
        for (i = 0; i < list.length; i++) {
          p = list[i];
          if (!self.asked[p.id] && !p.online) { continue; }
          n++;
          if (n > max) { continue; }
          chip = TV.el('div', 'pchip' + (p.online ? '' : ' is-away') + (self.answers[p.id] ? ' is-done' : ''), [TV.el('i'), p.name], box);
        }
        if (n > max) { TV.el('div', 'p-strip-more', L('+ ещё ', '+ ') + (n - max) + L('', ' more'), box); }
        self.countEl.textContent = U.outOf(self.answeredCount(), n);
      }
    },
    answeredCount: function () { var n = 0, k; for (k in this.answers) { if (Object.prototype.hasOwnProperty.call(this.answers, k)) { n++; } } return n; },

    /* ------------------------------------------------------------ game flow */
    startGame: function () {
      var self = this, S = self.S, c = S.cfg;
      if (!self.online().length) { TV.toast(L('Нужен хотя бы один игрок с телефоном', 'At least one player with a phone is needed')); return; }
      if (!M.typeOk(c.mode, c.type, c.region)) { c.type = M.typesOf(c.mode)[0]; }
      S.qs = M.round({ mode: c.mode, type: c.type, region: c.region, diff: c.diff, count: c.mode === 'blitz' ? 80 : U.ROUND, rng: Math.random,
        hist: U.histName(c.mode, c.region), textOnly: true });
      if (!S.qs.length) { TV.toast(L('Для такого выбора не хватает вопросов', 'Not enough questions for this choice')); return; }
      S.qi = 0; S.gameNo = (S.gameNo || 0) + 1;
      self.resetScores();
      self.assignTeams();
      if (c.mode === 'blitz') { self.startBlitz(); return; }
      self.ask();
    },
    resumeGame: function () {
      var self = this, S = self.S;
      self.resumeOffer = false;
      if (S.cfg.mode === 'blitz') { self.showFinal(); return; }
      if (S.phase === 'reveal') { S.qi++; }
      if (S.qi >= S.qs.length) { self.showFinal(); } else { self.ask(); }
    },

    buildQuestion: function () {
      var self = this, q, left, right, top, mode = self.S.cfg.mode;
      self.view = 'question';
      TV.clear(self.body);
      q = TV.el('div', 'q q--' + mode, null, self.body);
      left = TV.el('div', 'q-left', null, q);
      if (mode === 'pin') {
        self.clue = null;
        self.pinMap = TV.el('div', 'p-map', null, left);
        self.map = new U.MapView(G.ADM_REGIONS[self.S.cfg.region] || null);
        self.pinMap.appendChild(self.map.svg);
        self.map.box(P.WINDOWS[self.S.cfg.region] || P.WINDOWS.world);
      } else {
        self.clue = new U.Clue(left, true);
      }
      self.strip = TV.el('div', 'p-strip', null, left);
      right = TV.el('div', 'q-right', null, q);
      top = TV.el('div', 'q-top', null, right);
      self.eyebrow = TV.el('div', 'tv-eyebrow', '', top);
      self.num = TV.el('div', 'tv-num', '', top);
      self.prompt = TV.el('div', 'q-prompt', '', right);
      self.bar = TV.el('div', 'tv-progress q-bar', [TV.el('div', 'tv-progress-bar')], right);
      self.side = TV.el('div', mode === 'pin' ? 'p-pins' : 'popts', null, right);
      self.codeChip.classList.remove('is-hidden');
    },
    seconds: function () { return MODE_SECONDS[this.S.cfg.mode] || SECONDS; },

    ask: function () {
      var self = this, S = self.S, q = S.qs[S.qi], i, o, pc, vid, n, mode = S.cfg.mode;
      S.phase = 'question';
      self.save();
      self.buildQuestion();
      self.boardShown = false; self.started = false;
      self.answers = {}; self.asked = {}; self.qStartAt = 0; self.picks = {};
      self.askedAt = Date.now();
      vid = self.vid = 'g' + S.gameNo + 'q' + S.qi + 'x' + (Date.now() % 100000);
      self.eyebrow.textContent = L('Вопрос ', 'Question ') + U.outOf(S.qi + 1, S.qs.length);
      Gfx.scene(mode === 'pin' ? 'pin' : 'question');
      self.optEls = [];
      if (mode === 'pin') {
        self.prompt.textContent = '';
        TV.el('div', 'tv-eyebrow', M.pinWhat(q), self.prompt);
        var nm = M.subjectText(q);
        TV.el('div', 'p-place' + (nm.length > 18 ? ' is-long' : ''), nm, self.prompt);
        TV.el('div', 'tv-small tv-dim', L('Где это? Поставь булавку на телефоне', 'Where is it? Drop the pin on your phone'), self.side);
      } else {
        self.prompt.textContent = q.kind === 'nb' ? M.prompt(q) : U.promptFor(q);
        if (q.kind === 'nb') { self.showNbSubject(q); } else { self.clue.show(q, S.qi + 1, S.qs.length); }
        n = q.options.length;
        self.side.className = 'popts popts--' + n;
        for (i = 0; i < n; i++) {
          pc = Party.colors[COLORS[i % 4]] || Party.colors.gray;
          if (n > 4) { pc = PIN_COLORS[i % PIN_COLORS.length]; }
          o = TV.el('div', 'popt' + (q.options[i].length > 19 ? ' is-long' : ''), [TV.el('div', 'popt-mark'), TV.el('div', 'popt-text', q.options[i])], self.side);
          o.style.setProperty('--pc', q.kind === 'nb' ? Party.colors.gray : pc);
          self.optEls.push(o);
        }
      }
      self.countEl = TV.el('span', 'hint-count', '');
      self.hints([[L('Телефон', 'Phone'), L('ответить', 'answer')], [L('Назад', 'Back'), L('завершить игру', 'end the game')]]);
      var hintBox = self.root.querySelector('.tv-hints');
      if (hintBox) { TV.el('div', 'tv-hint', [L('Ответили', 'Answered'), self.countEl], hintBox); }

      self.bar.classList.add('is-reset'); self.bar.style.setProperty('--p', '1'); void self.bar.offsetWidth; self.bar.classList.remove('is-reset');
      self.num.classList.remove('is-urgent'); self.bar.classList.remove('is-urgent');
      self.num.textContent = String(self.seconds());
      if (self.timer) { self.timer.stop(); self.timer = null; }
      if (self.clueT) { self.clueT.stop(); self.clueT = null; }
      GeoHistory.mark(U.histName(mode, S.cfg.region), q.hk);
      self.paintPlayers();
      /* phones get the question (and both clocks start) only when the picture is on the TV */
      U.whenPainted(self.clue ? self.clue.body : self.pinMap, function () {
        if (self.alive && self.vid === vid && self.S.phase === 'question' && self.view === 'question') { self.startQuestion(); }
      });
    },
    showNbSubject: function (q) {
      var c = this.clue, b = c.body, st = q.adm ? P.SETS[q.adm] : null, shape = st ? st.shapes[q.id] : GEO.shapes[q.id];
      c.q = q;
      TV.clear(b);
      c.answer.className = 'clue-answer is-snap'; TV.clear(c.answer);
      c.tag.textContent = M.label(q);
      c.no.textContent = '№ ' + (this.S.qi + 1 < 10 ? '0' : '') + (this.S.qi + 1) + ' / ' + this.S.qs.length;
      if (shape) { b.appendChild(U.shapeSvg(q.id, 'clue-shape nb-shape', shape)); }
      TV.el('div', 'nb-name', M.subjectText(q), b);
      if (!st) { b.appendChild(U.flagImg(q.id, 'clue-word-flag nb-flag')); }
    },

    startQuestion: function () {
      var self = this, list, i, imgs, n = 0, sec = self.seconds();
      if (self.started) { return; }
      self.started = true; self.startedAt = Date.now();
      imgs = (self.clue ? self.clue.body : self.pinMap).getElementsByTagName('img');
      for (i = 0; i < imgs.length; i++) { if (!imgs[i].complete) { n++; } }
      self.liveImgs = n;
      list = self.room.players();
      for (i = 0; i < list.length; i++) { self.sendQuestion(list[i], sec); }
      if (self.S.cfg.mode === 'clues') { self.clueT = TV.every(CLUE_MS, function () { if (self.S.phase === 'question') { self.clue.nextClue(); } }); }
      self.timer = TV.countdown(sec, function (left) {
        self.num.textContent = String(left);
        self.bar.style.setProperty('--p', String(Math.max(0, (left - 1) / sec)));
        if (left <= 5) { self.num.classList.add('is-urgent'); self.bar.classList.add('is-urgent'); if (left > 0) { TV.sfx('tick'); } }
      }, function () { TV.after(GRACE_MS, function () { self.reveal(); }); });
      self.paintPlayers();
    },

    sendQuestion: function (p, seconds) {
      var self = this, S = self.S, q = S.qs[S.qi], opts = [], i, sc = S.scores[p.id], mode = S.cfg.mode, view, w, st;
      self.asked[p.id] = true;
      if (mode === 'pin') {
        st = G.ADM_REGIONS[S.cfg.region] || null;
        w = P.WINDOWS[S.cfg.region] || P.WINDOWS.world;
        view = { type: 'map', id: self.vid, header: L('Вопрос ', 'Question ') + U.outOf(S.qi + 1, S.qs.length), score: U.fmt(sc ? sc.pts : 0),
          title: M.pinWhat(q), text: M.subjectText(q), map: { window: w, set: st, lang: TV.lang }, button: L('Здесь', 'Here'), timer: { seconds: seconds } };
      } else if (mode === 'nb') {
        view = { type: 'choice', id: self.vid, header: L('Вопрос ', 'Question ') + U.outOf(S.qi + 1, S.qs.length), score: U.fmt(sc ? sc.pts : 0),
          title: M.label(q), text: phoneText(q), options: self.nbOptions(q, [], false), repeat: true, timer: { seconds: seconds } };
      } else {
        for (i = 0; i < q.options.length; i++) { opts.push({ id: 'o' + i, text: q.options[i], color: q.options.length > 4 ? ['red', 'blue', 'yellow', 'green', 'purple', 'orange'][i] : COLORS[i] }); }
        view = { type: 'choice', id: self.vid, header: L('Вопрос ', 'Question ') + U.outOf(S.qi + 1, S.qs.length), score: U.fmt(sc ? sc.pts : 0),
          title: M.label(q), text: phoneText(q), options: opts, timer: { seconds: seconds } };
      }
      if (S.cfg.teams) { view.header = self.teamHeader(p.id) + ' · ' + view.header; }
      self.room.send(p.id, view, function (err, res) {
        if (!err && res && res.at && !self.qStartAt && seconds === self.seconds()) { self.qStartAt = res.at; }
      });
    },

    reveal: function () {
      var self = this, S = self.S, q, counts = [0, 0, 0, 0, 0, 0, 0, 0], id, a, ok, idx, elapsed, gained, list, i, sc, right = 'o', text, pace, sec = self.seconds(), mode = S.cfg.mode, r;
      if (S.phase !== 'question' || self.view !== 'question') { return; }
      q = S.qs[S.qi];
      S.phase = 'reveal';
      if (self.timer) { self.timer.stop(); self.timer = null; }
      if (self.clueT) { self.clueT.stop(); self.clueT = null; }
      right = 'o' + q.correct;
      self.deltas = {}; self.notes = {};
      if (mode === 'nb') {
        /* the names handed in, or what was marked when the time ran out */
        for (id in self.picks) { if (Object.prototype.hasOwnProperty.call(self.picks, id) && !self.answers[id] && self.picks[id].length) { self.answers[id] = { value: 'done', picked: self.picks[id].slice() }; } }
      }
      for (id in self.answers) {
        if (!Object.prototype.hasOwnProperty.call(self.answers, id)) { continue; }
        a = self.answers[id];
        sc = S.scores[id] || (S.scores[id] = { name: '?', pts: 0, right: 0 });
        if (mode === 'pin') {
          var xy = a.value.slice(4).split(','), ll = P.unproject(Number(xy[0]), Number(xy[1])), d = P.dist(ll[1], ll[0], q.lat, q.lon);
          gained = P.pinPoints(d, S.cfg.region); ok = gained >= 500;
          a.km = d; a.xy = [Number(xy[0]), Number(xy[1])];
          self.notes[id] = P.km(d);
        } else if (mode === 'nb') {
          r = M.nbPoints(q, a.picked || []);
          gained = r.pts; ok = r.perfect;
          for (i = 0; i < (a.picked || []).length; i++) { counts[a.picked[i]]++; }
          self.notes[id] = L('верно ', 'right ') + r.good + L(' из ', ' of ') + q.right.length + (r.bad ? L(', ошибок ', ', mistakes ') + r.bad : '');
        } else {
          idx = Number(a.value.slice(1));
          if (idx >= 0 && idx < 8) { counts[idx]++; }
          ok = a.value === right;
          elapsed = self.qStartAt && a.at ? a.at - self.qStartAt : (a.ms || 0);
          if (mode === 'clues') { gained = M.cluePoints(ok, Math.max(1, a.shown || 1), S.cfg.diff); }
          else { gained = ok ? 100 + Math.round(100 * Math.max(0, Math.min(1, 1 - elapsed / (sec * 1000)))) : 0; }
        }
        sc.pts += gained; if (ok) { sc.right++; }
        self.deltas[id] = gained;
      }
      self.save();
      if (mode === 'pin') { self.revealPin(q); }
      else if (mode === 'nb') { self.revealNb(q, counts); }
      else {
        for (i = 0; i < self.optEls.length; i++) {
          self.optEls[i].classList.add(i === q.correct ? 'is-good' : 'is-dim');
          TV.el('div', 'popt-n', String(counts[i]), self.optEls[i]);
        }
        self.clue.reveal(null);
        self.prompt.textContent = counts[q.correct] ? L('Верно ответили: ', 'Right answers: ') + counts[q.correct] : L('Никто не угадал', 'Nobody got it');
      }
      self.num.textContent = '';
      self.bar.classList.add('is-hidden');
      TV.sfx(self.anyPoints() ? 'good' : 'bad');

      list = self.room.players();
      for (i = 0; i < list.length; i++) {
        id = list[i].id;
        if (!self.asked[id]) { continue; }
        sc = S.scores[id];
        text = self.deltas[id] ? '+' + self.deltas[id] + ' ' + U.plural(self.deltas[id], 'очко', 'очка', 'очков', 'point', 'points') : '';
        if (mode === 'pin') {
          text = (self.answers[id] ? L('Мимо на ', 'Off by ') + self.notes[id] + (text ? ' · ' + text : '') : L('Булавки нет', 'No pin')) + '. ' + M.subjectText(q) + ' — ' + M.pinAnswer(q);
          var tp = P.project(q.lon, q.lat);
          self.room.update(id, { reveal: { text: text, target: [Math.round(tp[0] * 10) / 10, Math.round(tp[1] * 10) / 10], result: self.deltas[id] >= 500 ? 'good' : (self.answers[id] ? 'neutral' : 'bad') }, score: U.fmt(sc ? sc.pts : 0) });
          continue;
        }
        if (mode === 'nb') {
          var mine = (self.answers[id] && self.answers[id].picked) || [], res = !self.answers[id] ? 'bad' : (self.deltas[id] && M.nbPoints(q, mine).perfect ? 'good' : (self.deltas[id] ? 'neutral' : 'bad'));
          text = (self.notes[id] ? self.notes[id] : L('Ничего не отмечено', 'Nothing marked')) + (text ? ' · ' + text : '') + '. ' + L('Соседи: ', 'Neighbours: ') + q.right.map(function (k) { return q.options[k]; }).join(', ');
          self.room.update(id, { reveal: { result: res, text: text }, options: self.nbResult(q, mine), score: U.fmt(sc ? sc.pts : 0) });
          continue;
        }
        if (!text) { text = L('Правильный ответ: ', 'The right answer: ') + q.options[q.correct]; }
        self.room.update(id, { reveal: { correct: right, text: text }, score: U.fmt(sc ? sc.pts : 0) });
      }
      self.hints([['OK', L('счёт', 'scores')], [L('Назад', 'Back'), L('завершить игру', 'end the game')]]);
      self.revealAt = Date.now();
      pace = U.partyPace();
      if (pace.reveal) { self.nextT = TV.after(pace.reveal + (mode === 'pin' || mode === 'nb' ? 1500 : 0), function () { self.showBoard(); }); }
      else {
        TV.el('span', 'q-prompt-next', L('OK — счёт', 'OK — scores'), self.prompt);
        /* 1.1.0: «по кнопке OK» — or «Дальше» on most of the phones */
        var nv = self.room.nextVote({ key: self.vid + ':r', players: self.askedIds(), onPass: function () { if (self.S.phase === 'reveal' && !self.boardShown) { self.showBoard(); } } });
        if (nv) { TV.el('span', 'q-vote', [nv.badge()], self.prompt); }
      }
    },
    askedIds: function () {
      var out = [], id;
      for (id in this.asked) { if (Object.prototype.hasOwnProperty.call(this.asked, id)) { out.push(id); } }
      return out;
    },
    anyPoints: function () { var k; for (k in this.deltas) { if (Object.prototype.hasOwnProperty.call(this.deltas, k) && this.deltas[k] > 0) { return true; } } return false; },
    /* Where is it: every player's pin on the TV map, the right place in gold, a list of distances */
    revealPin: function (q) {
      var self = this, g = self.map.pins, ns = U.SVGNS, tp = P.project(q.lon, q.lat), w = self.map.vb, u = (w[2] - w[0]) / 1000, list = self.ranking(), i, a, el, rows = [], c;
      while (g.firstChild) { g.removeChild(g.firstChild); }
      for (i = 0; i < list.length; i++) {
        a = self.answers[list[i].id];
        if (!a || !a.xy) { continue; }
        c = PIN_COLORS[i % PIN_COLORS.length];
        el = document.createElementNS(ns, 'line'); el.setAttribute('class', 'pin-line'); el.setAttribute('x1', a.xy[0]); el.setAttribute('y1', a.xy[1]); el.setAttribute('x2', tp[0]); el.setAttribute('y2', tp[1]); g.appendChild(el);
        el = document.createElementNS(ns, 'circle'); el.setAttribute('class', 'pin-other'); el.setAttribute('cx', a.xy[0]); el.setAttribute('cy', a.xy[1]); el.setAttribute('r', 7 * u); el.setAttribute('fill', c); g.appendChild(el);
        el = document.createElementNS(ns, 'text'); el.setAttribute('class', 'pin-label'); el.setAttribute('x', a.xy[0] + 9 * u); el.setAttribute('y', a.xy[1] - 6 * u); el.style.fontSize = (15 * u) + 'px';
        el.textContent = list[i].name; g.appendChild(el);
        rows.push({ id: list[i].id, name: list[i].name, c: c, km: a.km, pts: self.deltas[list[i].id] || 0 });
      }
      el = document.createElementNS(ns, 'circle'); el.setAttribute('class', 'pin-target'); el.setAttribute('cx', tp[0]); el.setAttribute('cy', tp[1]); el.setAttribute('r', 9 * u); g.appendChild(el);
      el = document.createElementNS(ns, 'circle'); el.setAttribute('class', 'pin-target2'); el.setAttribute('cx', tp[0]); el.setAttribute('cy', tp[1]); el.setAttribute('r', 20 * u); g.appendChild(el);
      rows.sort(function (x, y) { return x.km - y.km; });
      TV.clear(self.side);
      TV.el('div', 'tv-eyebrow', M.subjectText(q) + ' — ' + M.pinAnswer(q), self.side);
      for (i = 0; i < rows.length && i < 8; i++) {
        var row = TV.el('div', 'p-pin-row', [TV.el('i'), TV.el('span', '', rows[i].name), TV.el('small', '', P.km(rows[i].km)), TV.el('b', '', '+' + rows[i].pts)], self.side);
        row.style.setProperty('--pc', rows[i].c);
      }
      if (!rows.length) { TV.el('p', 'tv-lead', L('Никто не поставил булавку', 'Nobody dropped a pin'), self.side); }
      self.prompt.firstChild.textContent = rows.length ? L('Ближе всех: ', 'Closest: ') + rows[0].name : L('Вот где это', 'Here it is');
    },
    /* Neighbours: the map with the country and its neighbours, how many marked each name */
    revealNb: function (q, counts) {
      var self = this, c = self.clue, st = q.adm ? P.SETS[q.adm] : null, map, i, right = [], wrong = [];
      for (i = 0; i < self.optEls.length; i++) {
        var isR = q.right.indexOf(i) >= 0;
        self.optEls[i].classList.add(isR ? 'is-good' : 'is-dim');
        TV.el('div', 'popt-n', String(counts[i]), self.optEls[i]);
        (isR ? right : wrong).push(q.ids[i]);
      }
      TV.clear(c.body);
      map = c.mapFor(st ? st.key : null);
      c.body.appendChild(map.svg);
      map.show(q.id, c.el.clientWidth, c.el.clientHeight);
      map.paint(right, 'is-good');
      if (!st) { map.box(U.nbBox(q.id)); }
      self.prompt.textContent = L('Соседи: ', 'Neighbours: ') + q.right.map(function (k2) { return q.options[k2]; }).join(', ');
    },

    /* ------------------------------------------------------------ Blitz: everyone on their own stream of questions */
    startBlitz: function () {
      var self = this, S = self.S, list = self.room.players(), i;
      S.phase = 'blitz'; self.save();
      self.view = 'blitz';
      self.bq = {};                  /* player id -> {i, vid, streak} */
      self.blitzEnd = Date.now() + M.BLITZ_SECONDS * 1000;
      Gfx.scene('blitz');
      TV.clear(self.body);
      var q = TV.el('div', 'q q--blitz', null, self.body), left = TV.el('div', 'q-left', null, q), right = TV.el('div', 'q-right', null, q);
      var c = TV.el('div', 'clue', null, left), b = TV.el('div', 'clue-body', null, c);
      TV.el('div', 'clue-word-eyebrow', M.MODE_NAME.blitz + ' · ' + M.typeName('blitz', S.cfg.type) + ' · ' + G.REGION_NAME[S.cfg.region], b);
      self.bigNum = TV.el('div', 'clue-word', String(M.BLITZ_SECONDS), b);
      TV.el('div', 'clue-word-sub', L('Вопросы — на телефонах. Отвечайте быстрее!', 'The questions are on the phones. Be quick!'), b);
      var top = TV.el('div', 'q-top', null, right);
      TV.el('div', 'tv-eyebrow', L('Счёт', 'Scores'), top);
      self.num = TV.el('div', 'tv-num', '', top);
      self.side = TV.el('div', 'board blitz-board', null, right);
      self.codeChip.classList.remove('is-hidden');
      self.hints([[L('Телефон', 'Phone'), L('ответить', 'answer')], [L('Назад', 'Back'), L('завершить игру', 'end the game')]]);
      for (i = 0; i < list.length; i++) { self.blitzSend(list[i].id, ''); }
      self.paintBlitz();
      self.timer = TV.countdown(M.BLITZ_SECONDS, function (left2) {
        self.bigNum.textContent = String(left2);
        if (left2 <= 5 && left2 > 0) { TV.sfx('tick'); }
      }, function () { TV.after(GRACE_MS, function () { self.endBlitz(); }); });
      self.blitzT = TV.every(1000, function () { self.paintBlitz(); });
    },
    blitzLeft: function () { return Math.max(0, (this.blitzEnd - Date.now()) / 1000); },
    blitzSend: function (pid, note) {
      var self = this, S = self.S, b = self.bq[pid] || (self.bq[pid] = { i: 0, streak: 0, n: 0 }), q = S.qs[b.i % S.qs.length], opts = [], k, sc = S.scores[pid], left = Math.floor(self.blitzLeft());
      if (left < 1) { return; }
      b.vid = 'b' + S.gameNo + ':' + pid + ':' + b.i;
      for (k = 0; k < q.options.length; k++) { opts.push({ id: 'o' + k, text: q.options[k], color: COLORS[k] }); }
      self.room.send(pid, { type: 'choice', id: b.vid, header: self.teamHeader(pid) + ' · ' + M.MODE_NAME.blitz, score: U.fmt(sc ? sc.pts : 0),
        title: note || M.label(q), text: M.subjectText(q) + ' — ' + M.prompt(q).toLowerCase(), options: opts, timer: { seconds: left } });
    },
    blitzEvent: function (p, ev) {
      var self = this, S = self.S, b = self.bq && self.bq[p.id], q, ok, gained, sc, note;
      if (S.phase !== 'blitz' || !b || ev.view_id !== b.vid || ev.type !== 'answer' || self.blitzLeft() <= 0) { return; }
      q = S.qs[b.i % S.qs.length];
      ok = String(ev.value) === 'o' + q.correct;
      b.streak = ok ? b.streak + 1 : 0;
      gained = M.blitzPoints(ok, b.streak);
      sc = S.scores[p.id] || (S.scores[p.id] = { name: p.name, pts: 0, right: 0 });
      sc.pts += gained; if (ok) { sc.right++; }
      b.n++; b.i++;
      note = ok ? L('Верно! +', 'Right! +') + gained : L('Было: ', 'It was: ') + q.options[q.correct];
      self.blitzSend(p.id, note);
      self.paintBlitz();
    },
    paintBlitz: function () {
      var self = this, rank = self.ranking(), i, d;
      if (self.view !== 'blitz') { return; }
      self.num.textContent = String(Math.ceil(self.blitzLeft()));
      TV.clear(self.side);
      if (self.S.cfg.teams) { self.teamChips(self.side); }
      for (i = 0; i < rank.length && i < 8; i++) {
        d = self.bq[rank[i].id];
        TV.el('div', 'board-row' + (i === 0 ? ' is-top' : '') + (rank[i].online ? '' : ' is-away'), [
          TV.el('div', 'board-rank', String(i + 1)), TV.el('div', 'board-name', rank[i].name),
          TV.el('div', 'board-delta', rank[i].right + '/' + (d ? d.n : 0)), TV.el('div', 'board-pts', U.fmt(rank[i].pts))
        ], self.side);
      }
    },
    endBlitz: function () {
      var self = this;
      if (self.S.phase !== 'blitz') { return; }
      if (self.blitzT) { self.blitzT.stop(); self.blitzT = null; }
      self.showFinal();
    },

    ranking: function () {
      var S = this.S, list = this.room.players(), out = [], i, sc;
      for (i = 0; i < list.length; i++) {
        sc = S.scores[list[i].id] || { pts: 0, right: 0 };
        out.push({ id: list[i].id, name: list[i].name, online: list[i].online, pts: sc.pts, right: sc.right });
      }
      out.sort(function (a, b) { return b.pts - a.pts || b.right - a.right || (a.name < b.name ? -1 : 1); });
      return out;
    },

    showBoard: function () {
      var self = this, S = self.S, rank, i, row, max, board, foot, last = S.qi >= S.qs.length - 1, btn, d,
        total = U.partyPace().board, deadline = Date.now() + total, shown = -1;
      if (self.boardShown || S.phase !== 'reveal') { return; }
      self.boardShown = true;
      if (self.room.vote()) { self.room.nextVote(null); }
      if (self.nextT) { self.nextT.stop(); self.nextT = null; }
      rank = self.ranking();
      self.side.className = 'board' + (rank.length > 6 ? ' board--dense' : '');
      TV.clear(self.side);
      self.prompt.textContent = L('Счёт после вопроса ', 'Scores after question ') + (S.qi + 1);
      if (S.cfg.teams) { self.teamChips(self.side); }
      max = rank.length > 6 ? (S.cfg.teams ? 8 : 9) : 6;
      for (i = 0; i < rank.length && i < max; i++) {
        d = self.deltas[rank[i].id];
        row = TV.el('div', 'board-row tv-anim-rise' + (i === 0 ? ' is-top' : '') + (rank[i].online ? '' : ' is-away'), [
          TV.el('div', 'board-rank', String(i + 1)), TV.el('div', 'board-name', rank[i].name),
          self.asked[rank[i].id] ? TV.el('div', 'board-delta' + (d ? '' : ' is-zero'), d ? '+' + d : (self.answers[rank[i].id] ? '✕' : '—')) : null,
          TV.el('div', 'board-pts', U.fmt(rank[i].pts))
        ], self.side);
      }
      if (rank.length > max) { TV.el('div', 'tv-small tv-dim', L('и ещё ', 'and ') + (rank.length - max) + L('', ' more'), self.side); }
      foot = TV.el('div', 'board-foot', null, self.side.parentNode);
      self.boardFoot = foot;
      btn = TV.button('', function () { go(false); }, 'tv-btn--primary', { id: 'next' });
      foot.appendChild(btn);
      function label() {
        var left = Math.max(1, Math.ceil((deadline - Date.now()) / 1000));
        if (left === shown) { return; }
        shown = left;
        btn.textContent = (last ? L('Итоги', 'Results') : L('Дальше', 'Next')) + (total ? ' · ' + left : '');
      }
      function go(auto) {
        if (self.S.phase !== 'reveal' || self.view !== 'board') { return; }
        if (!auto && Date.now() - self.boardAt < U.SKIP_GUARD_MS) { return; }     /* the OK that opened the board, bouncing */
        if (self.boardT) { self.boardT.stop(); self.boardT = null; }
        self.S.qi++; self.save();
        if (self.S.qi >= self.S.qs.length) { self.showFinal(); } else { self.ask(); }
      }
      label();
      self.view = 'board';
      self.boardAt = Date.now();
      TV.focus(btn, true);
      self.hints([['OK', last ? L('итоги', 'results') : L('следующий вопрос', 'next question')], [L('Назад', 'Back'), L('завершить игру', 'end the game')]]);
      if (total) { self.boardT = TV.every(200, function () { if (Date.now() >= deadline) { go(true); } else { label(); } }); }
      else {
        /* 1.1.0: the same button on the phones */
        var nv = self.room.voteButtons([btn], { key: self.vid + ':b', players: self.askedIds() });
        if (nv) { TV.el('div', 'board-vote', [nv.badge()], foot); }
      }
    },

    showFinal: function () {
      var self = this, S = self.S, rank = self.ranking(), pod, row, order, i, r, rest, place, buttons, k;
      S.phase = 'final';
      self.save();
      self.view = 'final';
      self.codeChip.classList.remove('is-hidden');
      TV.clear(self.body);
      pod = TV.el('div', 'podium', null, self.body);
      var blitz = S.cfg.mode === 'blitz', total = blitz ? 0 : S.qs.length, ts = S.cfg.teams ? self.teamScores() : null, head;
      TV.el('div', 'tv-eyebrow', L('Итоги · ', 'Results · ') + M.MODE_NAME[S.cfg.mode] + (M.typesOf(S.cfg.mode).length > 1 ? ' · ' + M.typeName(S.cfg.mode, S.cfg.type) : '') + ' · ' + G.DIFF_NAME[S.cfg.diff], pod);
      head = rank.length ? (rank.length > 1 && rank[0].pts === rank[1].pts ? L('Ничья на вершине!', 'A tie at the top!') : L('Победа: ', 'Winner: ') + rank[0].name) : L('Игра окончена', 'Game over');
      if (ts && ts[0].n && ts[1].n) { head = ts[0].pts === ts[1].pts ? L('Команды сыграли вничью!', 'The teams are level!') : L('Победили ', 'The winners: ') + TEAM_NAME[ts[0].pts > ts[1].pts ? 0 : 1] + ' · ' + U.fmt(Math.max(ts[0].pts, ts[1].pts)) + L(' : ', ' to ') + U.fmt(Math.min(ts[0].pts, ts[1].pts)); }
      TV.el('div', 'tv-h1 tv-mt-1', head, pod);
      row = TV.el('div', 'podium-row tv-mt-2 tv-stagger', null, pod);
      order = [1, 0, 2];
      for (i = 0; i < order.length; i++) {
        r = rank[order[i]];
        if (!r) { continue; }
        TV.el('div', 'pod pod--' + (order[i] + 1) + ' tv-anim-rise', [
          TV.el('div', 'pod-name', r.name), TV.el('div', 'pod-pts', U.pts(r.pts) + ' · ' + (total ? U.outOf(r.right, total) : r.right + L(' верно', ' right'))),
          TV.el('div', 'pod-block', String(order[i] + 1))
        ], row);
      }
      rest = TV.el('div', 'podium-rest', null, pod);
      for (i = 3; i < rank.length && i < 8; i++) { TV.el('b', '', (i + 1) + '.', rest); rest.appendChild(document.createTextNode(rank[i].name + ' — ' + U.fmt(rank[i].pts))); }
      if (rank.length > 8) { rest.appendChild(document.createTextNode(L('  и ещё ', '  and ') + (rank.length - 8) + L('', ' more'))); }
      buttons = TV.el('div', 'tv-row tv-row--center podium-buttons', null, pod);
      buttons.appendChild(TV.button(L('Ещё раунд', 'Another round'), function () {
        S.phase = 'lobby'; S.qs = null; S.qi = 0; self.resetScores(); self.save();
        self.room.send('all', { type: 'lobby', header: HEADER, text: L('Новый раунд скоро начнётся на телевизоре.', 'A new round starts on the TV soon.') });
        self.showLobby();
      }, 'tv-btn--primary', { id: 'again' }));
      buttons.appendChild(TV.button(L('Закончить', 'Finish'), function () { self.quit(true); }, '', { id: 'finish' }));
      TV.focus(buttons.firstChild, true);
      /* 1.1.0: «Ещё раунд» / «Закончить» on the phones too; the first to get a majority wins */
      var nv = self.room.voteButtons([buttons.children[0], buttons.children[1]], { key: 'final:' + S.gameNo + ':' + Date.now() });
      if (nv) { buttons.appendChild(TV.el('div', 'final-vote', [nv.badge()])); }
      self.hints([['◀ ▶', L('выбор', 'choose')], ['OK', L('открыть', 'open')], [L('Назад', 'Back'), L('закрыть комнату', 'close the room')]]);
      TV.sfx('win');
      for (i = 0; i < rank.length; i++) {
        place = i + 1;
        for (k = 0; k < i; k++) { if (rank[k].pts === rank[i].pts) { place = k + 1; break; } }
        self.room.send(rank[i].id, {
          type: 'message', header: L('Итоги', 'Results'), state: place === 1 ? 'good' : 'neutral', icon: String(place),
          title: place === 1 ? L('Победа!', 'You won!') : L(place + '-е место', ordinal(place) + ' place'),
          text: U.pts(rank[i].pts) + L('\nВерных ответов: ', '\nRight answers: ') + (total ? U.outOf(rank[i].right, total) : String(rank[i].right)) +
            (ts && S.teams[rank[i].id] !== undefined ? '\n' + TEAM_NAME[S.teams[rank[i].id]] + ': ' + U.fmt(ts[S.teams[rank[i].id]].pts) : '')
        });
      }
    }
  });
})();
