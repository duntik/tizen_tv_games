/* «Гео» — the phone party mode, built on the party hub (party.js).
 * The TV is the host: it shows the clue, the phones show four buttons (`choice` view).
 * State that must survive a restart of the TV app is kept in TV.store under "party". ES5 only. */
(function () {
  'use strict';

  var U = GeoUI, G = U.G, L = TV.L;
  var SECONDS = 20;            /* time to answer on the phone */
  var GRACE_MS = 700;          /* the TV waits a little longer than the phones, so a last-moment tap still counts */
  /* how long the reveal and the scoreboard stay comes from the «После ответа» setting (GeoUI.partyPace) */
  var COLORS = ['red', 'blue', 'yellow', 'green'];
  var HEADER = L('Гео', 'Geo');

  function ordinal(n) {
    var a = n % 100, b = n % 10;
    return n + (a >= 11 && a <= 13 ? 'th' : (b === 1 ? 'st' : (b === 2 ? 'nd' : (b === 3 ? 'rd' : 'th'))));
  }
  function fresh(code) {
    return { code: code || null, phase: 'lobby', qi: 0, qs: null, scores: {}, gameNo: 1,
      cfg: { type: 'mix', region: 'world', diff: 'medium' } };
  }
  function phoneText(q) {
    var c = G.country(q.iso);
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
      var self = this, mid = self.S.phase === 'question' || self.S.phase === 'reveal';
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
      if (!info.resumed || S.code !== info.code) {
        if (S.code && S.code !== info.code && S.qs) { TV.toast(L('Комната создана заново — подключитесь по новому коду', 'A new room was created — join with the new code'), 5000); }
        S = self.S = fresh(info.code);
        S.cfg = { type: U.settings.partyType || 'mix', region: U.settings.partyRegion || 'world', diff: U.settings.partyDiff || 'medium' };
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
      self.save();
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
      var self = this;
      if (self.S.phase !== 'question' || !self.vid || ev.view_id !== self.vid || ev.type !== 'answer') { return; }
      if (self.answers[p.id]) { return; }
      self.answers[p.id] = { value: String(ev.value), at: ev.at, ms: ev.ms };
      TV.sfx('move');
      self.paintPlayers();
      self.checkAll();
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
        set(main, L('Тема', 'Topic'), G.TYPES, G.TYPE_NAME, S.cfg.type, 'ptype', function (v) { S.cfg.type = v; U.settings.partyType = v; U.saveSettings(); self.save(); });
        set(main, L('Регион', 'Region'), G.REGIONS, G.REGION_NAME, S.cfg.region, 'pregion', function (v) { S.cfg.region = v; U.settings.partyRegion = v; U.saveSettings(); self.save(); });
      }
      pair = TV.el('div', 'lobby-pair', null, main);
      if (!self.resumeOffer) {
        set(pair, L('Сложность', 'Difficulty'), G.DIFFS, G.DIFF_NAME, S.cfg.diff, 'pdiff', function (v) { S.cfg.diff = v; U.settings.partyDiff = v; U.saveSettings(); self.save(); });
      }
      /* the same setting as «После ответа» in the settings screen */
      set(pair, L('После ответа', 'After an answer'), U.AFTER, U.AFTER_SHORT, U.settings.after, 'pafter', function (v) { U.settings.after = v; U.saveSettings(); });
      foot = TV.el('div', 'lobby-foot', null, main);
      if (self.resumeOffer) {
        self.startBtn = TV.button(L('Продолжить', 'Continue'), function () { self.resumeGame(); }, 'tv-btn--primary', { id: 'start' });
        foot.appendChild(self.startBtn);
        foot.appendChild(TV.button(L('Начать заново', 'Start over'), function () { self.resumeOffer = false; S.phase = 'lobby'; S.qs = null; S.qi = 0; S.scores = {}; self.resetScores(); self.save(); self.showLobby(); }, '', { id: 'restart' }));
        foot.lastChild.style.marginLeft = '32px';
      } else {
        self.startBtn = TV.button(L('Начать игру', 'Start the game'), function () { self.startGame(); }, 'tv-btn--primary', { id: 'start' });
        foot.appendChild(self.startBtn);
        note = TV.el('div', 'tv-small', L('Десять вопросов, ' + SECONDS + ' секунд на каждый. Чем быстрее верный ответ, тем больше очков.',
          'Ten questions, ' + SECONDS + ' seconds each. The faster the right answer, the more points.'), foot);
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
      var self = this, S = self.S;
      if (!self.online().length) { TV.toast(L('Нужен хотя бы один игрок с телефоном', 'At least one player with a phone is needed')); return; }
      S.qs = G.makeRound({ type: S.cfg.type, region: S.cfg.region, diff: S.cfg.diff, count: U.ROUND, rng: Math.random });
      if (!S.qs.length) { TV.toast(L('Для такого выбора не хватает стран', 'Not enough countries for this choice')); return; }
      S.qi = 0; S.gameNo = (S.gameNo || 0) + 1;
      self.resetScores();
      self.ask();
    },
    resumeGame: function () {
      var self = this, S = self.S;
      self.resumeOffer = false;
      if (S.phase === 'reveal') { S.qi++; }
      if (S.qi >= S.qs.length) { self.showFinal(); } else { self.ask(); }
    },

    buildQuestion: function () {
      var self = this, q, left, right, top;
      self.view = 'question';
      TV.clear(self.body);
      q = TV.el('div', 'q', null, self.body);
      left = TV.el('div', 'q-left', null, q);
      self.clue = new U.Clue(left, true);
      self.strip = TV.el('div', 'p-strip', null, left);
      right = TV.el('div', 'q-right', null, q);
      top = TV.el('div', 'q-top', null, right);
      self.eyebrow = TV.el('div', 'tv-eyebrow', '', top);
      self.num = TV.el('div', 'tv-num', '', top);
      self.prompt = TV.el('div', 'q-prompt', '', right);
      self.bar = TV.el('div', 'tv-progress q-bar', [TV.el('div', 'tv-progress-bar')], right);
      self.side = TV.el('div', 'popts', null, right);
      self.codeChip.classList.remove('is-hidden');
    },

    ask: function () {
      var self = this, S = self.S, q = S.qs[S.qi], i, o, pc, vid;
      S.phase = 'question';
      self.save();
      self.buildQuestion();
      self.boardShown = false; self.started = false;
      self.answers = {}; self.asked = {}; self.qStartAt = 0;
      self.askedAt = Date.now();
      vid = self.vid = 'g' + S.gameNo + 'q' + S.qi + 'x' + (Date.now() % 100000);
      self.eyebrow.textContent = L('Вопрос ', 'Question ') + U.outOf(S.qi + 1, S.qs.length);
      self.prompt.textContent = U.promptFor(q);
      self.clue.show(q, S.qi + 1, S.qs.length);
      self.optEls = [];
      for (i = 0; i < q.options.length; i++) {
        pc = Party.colors[COLORS[i]];
        o = TV.el('div', 'popt' + (q.options[i].length > 19 ? ' is-long' : ''), [TV.el('div', 'popt-mark'), TV.el('div', 'popt-text', q.options[i])], self.side);
        o.style.setProperty('--pc', pc);
        self.optEls.push(o);
      }
      self.countEl = TV.el('span', 'hint-count', '');
      self.hints([[L('Телефон', 'Phone'), L('ответить', 'answer')], [L('Назад', 'Back'), L('завершить игру', 'end the game')]]);
      var hintBox = self.root.querySelector('.tv-hints');
      if (hintBox) { TV.el('div', 'tv-hint', [L('Ответили', 'Answered'), self.countEl], hintBox); }

      self.bar.classList.add('is-reset'); self.bar.style.setProperty('--p', '1'); void self.bar.offsetWidth; self.bar.classList.remove('is-reset');
      self.num.classList.remove('is-urgent'); self.bar.classList.remove('is-urgent');
      self.num.textContent = String(SECONDS);
      if (self.timer) { self.timer.stop(); self.timer = null; }
      self.paintPlayers();
      /* phones get the question (and both clocks start) only when the picture is on the TV */
      U.whenPainted(self.clue.body, function () {
        if (self.alive && self.vid === vid && self.S.phase === 'question' && self.view === 'question') { self.startQuestion(); }
      });
    },

    startQuestion: function () {
      var self = this, list, i, imgs, n = 0;
      if (self.started) { return; }
      self.started = true; self.startedAt = Date.now();
      imgs = self.clue.body.getElementsByTagName('img');
      for (i = 0; i < imgs.length; i++) { if (!imgs[i].complete) { n++; } }
      self.liveImgs = n;
      list = self.room.players();
      for (i = 0; i < list.length; i++) { self.sendQuestion(list[i], SECONDS); }
      self.timer = TV.countdown(SECONDS, function (left) {
        self.num.textContent = String(left);
        self.bar.style.setProperty('--p', String(Math.max(0, (left - 1) / SECONDS)));
        if (left <= 5) { self.num.classList.add('is-urgent'); self.bar.classList.add('is-urgent'); if (left > 0) { TV.sfx('tick'); } }
      }, function () { TV.after(GRACE_MS, function () { self.reveal(); }); });
      self.paintPlayers();
    },

    sendQuestion: function (p, seconds) {
      var self = this, S = self.S, q = S.qs[S.qi], opts = [], i, sc = S.scores[p.id];
      for (i = 0; i < q.options.length; i++) { opts.push({ id: 'o' + i, text: q.options[i], color: COLORS[i] }); }
      self.asked[p.id] = true;
      self.room.send(p.id, {
        type: 'choice', id: self.vid, header: L('Вопрос ', 'Question ') + U.outOf(S.qi + 1, S.qs.length), score: U.fmt(sc ? sc.pts : 0),
        title: G.KIND_LABEL[q.kind], text: phoneText(q), options: opts, timer: { seconds: seconds }
      }, function (err, res) {
        if (!err && res && res.at && !self.qStartAt && seconds === SECONDS) { self.qStartAt = res.at; }
      });
    },

    reveal: function () {
      var self = this, S = self.S, q, counts = [0, 0, 0, 0], id, a, ok, idx, elapsed, gained, list, i, sc, right = 'o', text, pace;
      if (S.phase !== 'question' || self.view !== 'question') { return; }
      q = S.qs[S.qi];
      S.phase = 'reveal';
      if (self.timer) { self.timer.stop(); self.timer = null; }
      right = 'o' + q.correct;
      self.deltas = {};
      for (id in self.answers) {
        if (!Object.prototype.hasOwnProperty.call(self.answers, id)) { continue; }
        a = self.answers[id];
        idx = Number(a.value.slice(1));
        if (idx >= 0 && idx < 4) { counts[idx]++; }
        ok = a.value === right;
        elapsed = self.qStartAt && a.at ? a.at - self.qStartAt : (a.ms || 0);
        gained = ok ? 100 + Math.round(100 * Math.max(0, Math.min(1, 1 - elapsed / (SECONDS * 1000)))) : 0;
        sc = S.scores[id] || (S.scores[id] = { name: '?', pts: 0, right: 0 });
        sc.pts += gained; if (ok) { sc.right++; }
        self.deltas[id] = gained;
      }
      self.save();
      for (i = 0; i < self.optEls.length; i++) {
        self.optEls[i].classList.add(i === q.correct ? 'is-good' : 'is-dim');
        TV.el('div', 'popt-n', String(counts[i]), self.optEls[i]);
      }
      self.clue.reveal(null);
      self.prompt.textContent = counts[q.correct] ? L('Верно ответили: ', 'Right answers: ') + counts[q.correct] : L('Никто не угадал', 'Nobody got it');
      self.num.textContent = '';
      self.bar.classList.add('is-hidden');
      TV.sfx(counts[q.correct] ? 'good' : 'bad');

      list = self.room.players();
      for (i = 0; i < list.length; i++) {
        id = list[i].id;
        if (!self.asked[id]) { continue; }
        sc = S.scores[id];
        text = self.deltas[id] ? '+' + self.deltas[id] + ' ' + U.plural(self.deltas[id], 'очко', 'очка', 'очков', 'point', 'points') : L('Правильный ответ: ', 'The right answer: ') + q.options[q.correct];
        self.room.update(id, { reveal: { correct: right, text: text }, score: U.fmt(sc ? sc.pts : 0) });
      }
      self.hints([['OK', L('счёт', 'scores')], [L('Назад', 'Back'), L('завершить игру', 'end the game')]]);
      self.revealAt = Date.now();
      pace = U.partyPace();
      if (pace.reveal) { self.nextT = TV.after(pace.reveal, function () { self.showBoard(); }); }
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
      max = rank.length > 6 ? 9 : 6;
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
      TV.el('div', 'tv-eyebrow', L('Итоги · ', 'Results · ') + G.TYPE_NAME[S.cfg.type] + ' · ' + G.DIFF_NAME[S.cfg.diff], pod);
      TV.el('div', 'tv-h1 tv-mt-1', rank.length ? (rank.length > 1 && rank[0].pts === rank[1].pts ? L('Ничья на вершине!', 'A tie at the top!') : L('Победа: ', 'Winner: ') + rank[0].name) : L('Игра окончена', 'Game over'), pod);
      row = TV.el('div', 'podium-row tv-mt-2 tv-stagger', null, pod);
      order = [1, 0, 2];
      for (i = 0; i < order.length; i++) {
        r = rank[order[i]];
        if (!r) { continue; }
        TV.el('div', 'pod pod--' + (order[i] + 1) + ' tv-anim-rise', [
          TV.el('div', 'pod-name', r.name), TV.el('div', 'pod-pts', U.pts(r.pts) + ' · ' + U.outOf(r.right, S.qs.length)),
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
          text: U.pts(rank[i].pts) + L('\nВерных ответов: ', '\nRight answers: ') + U.outOf(rank[i].right, S.qs.length)
        });
      }
    }
  });
})();
