/* «Гео» — the phone party mode, built on the party hub (party.js).
 * The TV is the host: it shows the clue, the phones show four buttons (`choice` view).
 * State that must survive a restart of the TV app is kept in TV.store under "party". ES5 only. */
(function () {
  'use strict';

  var U = GeoUI, G = U.G;
  var SECONDS = 20;            /* time to answer on the phone */
  var GRACE_MS = 700;          /* the TV waits a little longer than the phones, so a last-moment tap still counts */
  /* how long the reveal and the scoreboard stay comes from the «После ответа» setting (GeoUI.partyPace) */
  var COLORS = ['red', 'blue', 'yellow', 'green'];
  var HEADER = 'Гео';

  function fresh(code) {
    return { code: code || null, phase: 'lobby', qi: 0, qs: null, scores: {}, gameNo: 1,
      cfg: { type: 'mix', region: 'world', diff: 'medium' } };
  }
  function phoneText(q) {
    var c = G.country(q.iso);
    if (q.kind === 'flag') { return 'Чей это флаг? Смотри на экран телевизора'; }
    if (q.kind === 'shape') { return 'Что это за страна? Силуэт — на экране телевизора'; }
    if (q.kind === 'map') { return 'Какая страна отмечена на карте? Смотри на экран телевизора'; }
    if (q.kind === 'cap') { return c.name + ': какая столица?'; }
    return c.capital + ' — столица какой страны?';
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
      var ui = TV.layout(root, { sub: 'Игра с телефонами', hints: [['Назад', 'выйти']] });
      self.ui = ui;
      self.badge = TV.el('div', 'tv-chip hub-badge is-hidden', 'Хаб не отвечает…', ui.right);
      self.codeChip = TV.el('div', 'tv-chip is-hidden', ['Код', TV.el('b', '', '')], ui.right);
      self.body = ui.body;
      self.showWait('Подключаемся к хабу…', '');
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
          if (e && e.code === 'replaced') { TV.toast('Эту комнату открыли на другом экране', 4000); }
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
        title: mid ? 'Завершить игру?' : 'Закрыть комнату?',
        text: mid ? 'Игра прервётся, а комната закроется: телефоны увидят «Игра завершена».' : 'Телефоны отключатся. Чтобы сыграть снова, нужно будет заново ввести код.',
        buttons: [{ label: 'Остаться', primary: true }, { label: mid ? 'Завершить' : 'Закрыть', onPick: function () { self.quit(true); } }]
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
        if (S.code && S.code !== info.code && S.qs) { TV.toast('Комната создана заново — подключитесь по новому коду', 5000); }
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
        self.room.send(p.id, { type: 'message', header: HEADER, title: 'Сейчас будет вопрос', text: 'Смотри на телевизор' });
      } else if (self.view === 'question' && S.phase === 'question' && self.timer) {
        /* late joiner: straight into the current question if there is still time to read it */
        left = Math.floor(self.timer.left());
        if (left >= 5) { self.sendQuestion(p, left); }
        else { self.room.send(p.id, { type: 'message', header: HEADER, title: 'Игра уже идёт', text: 'Со следующего вопроса ты в игре' }); }
      } else if (self.view === 'question') {
        self.room.send(p.id, { type: 'message', header: HEADER, title: 'Игра уже идёт', text: 'Со следующего вопроса ты в игре' });
      } else if (self.view === 'final') {
        self.room.send(p.id, { type: 'lobby', header: HEADER, text: 'Раунд только что закончился. Следующий начнётся на телевизоре.' });
      } else {
        self.room.send(p.id, { type: 'lobby', header: HEADER, text: self.resumeOffer ? 'Игра сейчас продолжится — смотри на телевизор.' : 'Ждём остальных. Игра начнётся на телевизоре.' });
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
      row.appendChild(TV.button('Назад', function () { self.quit(false); }, '', { autofocus: true, id: 'wait-back' }));
      self.hints([['OK', 'выбрать'], ['Назад', 'меню']]);
      TV.focus(row.firstChild, true);
    },
    showOffline: function () {
      var self = this, btn;
      if (self.view === 'offline') { return; }
      U.Hub.state = 'off'; U.Hub.at = Date.now();
      self.showWait('Хаб не отвечает', 'Игре с телефонами нужен хаб в домашней сети (' + Party.url().replace(/^https?:\/\//, '') +
        '). Проверь, что сервер включён, и попробуй ещё раз. Остальные режимы работают без него.');
      self.view = 'offline';
      btn = TV.button('Попробовать ещё раз', function () {
        if (self.room) { self.room.detach(); }
        self.showWait('Подключаемся к хабу…', '');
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
      TV.el('div', 'tv-small', 'Наведи камеру телефона на код', join);
      qr = TV.el('div', 'lobby-qr tv-mt-1', null, join);
      qr.appendChild(Party.qr(room.joinUrl, 380));
      TV.el('div', 'tv-small tv-mt-1', 'или открой ' + room.joinUrl.replace(/^https?:\/\//, '').replace(/\/\?r=.*$/, '') + ' и введи', join);
      TV.el('div', 'lobby-code', room.code, join);

      main = TV.el('div', 'lobby-main', null, lobby);
      self.lobbyEyebrow = TV.el('div', 'tv-eyebrow', '', main);
      TV.el('div', 'lobby-title', self.resumeOffer ? 'Игра восстановлена' : 'Кто играет?', main);
      self.playersBox = TV.el('div', 'lobby-players', null, main);

      if (self.resumeOffer) {
        TV.el('p', 'tv-lead', 'Телевизор перезапускался посреди игры. Счёт сохранён: остановились на вопросе ' +
          Math.min(S.qi + 1, S.qs.length) + ' из ' + S.qs.length + '.', main);
      } else {
        set(main, 'Тема', G.TYPES, G.TYPE_NAME, S.cfg.type, 'ptype', function (v) { S.cfg.type = v; U.settings.partyType = v; U.saveSettings(); self.save(); });
        set(main, 'Регион', G.REGIONS, G.REGION_NAME, S.cfg.region, 'pregion', function (v) { S.cfg.region = v; U.settings.partyRegion = v; U.saveSettings(); self.save(); });
      }
      pair = TV.el('div', 'lobby-pair', null, main);
      if (!self.resumeOffer) {
        set(pair, 'Сложность', G.DIFFS, G.DIFF_NAME, S.cfg.diff, 'pdiff', function (v) { S.cfg.diff = v; U.settings.partyDiff = v; U.saveSettings(); self.save(); });
      }
      /* the same setting as «После ответа» in the settings screen */
      set(pair, 'После ответа', U.AFTER, U.AFTER_SHORT, U.settings.after, 'pafter', function (v) { U.settings.after = v; U.saveSettings(); });
      foot = TV.el('div', 'lobby-foot', null, main);
      if (self.resumeOffer) {
        self.startBtn = TV.button('Продолжить', function () { self.resumeGame(); }, 'tv-btn--primary', { id: 'start' });
        foot.appendChild(self.startBtn);
        foot.appendChild(TV.button('Начать заново', function () { self.resumeOffer = false; S.phase = 'lobby'; S.qs = null; S.qi = 0; S.scores = {}; self.resetScores(); self.save(); self.showLobby(); }, '', { id: 'restart' }));
        foot.lastChild.style.marginLeft = '32px';
      } else {
        self.startBtn = TV.button('Начать игру', function () { self.startGame(); }, 'tv-btn--primary', { id: 'start' });
        foot.appendChild(self.startBtn);
        note = TV.el('div', 'tv-small', 'Десять вопросов, ' + SECONDS + ' секунд на каждый. Чем быстрее верный ответ, тем больше очков.', foot);
      }
      self.hints([['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'отметить или начать'], ['Назад', 'закрыть комнату']]);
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
        self.lobbyEyebrow.textContent = list.length ? 'В комнате: ' + list.length + (on < list.length ? ' · на связи ' + on : '') : 'Комната открыта';
        if (!list.length) { TV.el('p', 'tv-lead', 'Пока никого. Сканируйте код — имена появятся здесь.', box); }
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
        if (n > max) { TV.el('div', 'p-strip-more', '+ ещё ' + (n - max), box); }
        self.countEl.textContent = self.answeredCount() + ' из ' + n;
      }
    },
    answeredCount: function () { var n = 0, k; for (k in this.answers) { if (Object.prototype.hasOwnProperty.call(this.answers, k)) { n++; } } return n; },

    /* ------------------------------------------------------------ game flow */
    startGame: function () {
      var self = this, S = self.S;
      if (!self.online().length) { TV.toast('Нужен хотя бы один игрок с телефоном'); return; }
      S.qs = G.makeRound({ type: S.cfg.type, region: S.cfg.region, diff: S.cfg.diff, count: U.ROUND, rng: Math.random });
      if (!S.qs.length) { TV.toast('Для такого выбора не хватает стран'); return; }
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
      self.eyebrow.textContent = 'Вопрос ' + (S.qi + 1) + ' из ' + S.qs.length;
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
      self.hints([['Телефон', 'ответить'], ['Назад', 'завершить игру']]);
      var hintBox = self.root.querySelector('.tv-hints');
      if (hintBox) { TV.el('div', 'tv-hint', ['Ответили', self.countEl], hintBox); }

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
        type: 'choice', id: self.vid, header: 'Вопрос ' + (S.qi + 1) + ' из ' + S.qs.length, score: U.fmt(sc ? sc.pts : 0),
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
      self.prompt.textContent = counts[q.correct] ? 'Верно ответили: ' + counts[q.correct] : 'Никто не угадал';
      self.num.textContent = '';
      self.bar.classList.add('is-hidden');
      TV.sfx(counts[q.correct] ? 'good' : 'bad');

      list = self.room.players();
      for (i = 0; i < list.length; i++) {
        id = list[i].id;
        if (!self.asked[id]) { continue; }
        sc = S.scores[id];
        text = self.deltas[id] ? '+' + self.deltas[id] + ' ' + U.plural(self.deltas[id], 'очко', 'очка', 'очков') : 'Правильный ответ: ' + q.options[q.correct];
        self.room.update(id, { reveal: { correct: right, text: text }, score: U.fmt(sc ? sc.pts : 0) });
      }
      self.hints([['OK', 'счёт'], ['Назад', 'завершить игру']]);
      self.revealAt = Date.now();
      pace = U.partyPace();
      if (pace.reveal) { self.nextT = TV.after(pace.reveal, function () { self.showBoard(); }); }
      else { TV.el('span', 'q-prompt-next', 'OK — счёт', self.prompt); }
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
      if (self.nextT) { self.nextT.stop(); self.nextT = null; }
      rank = self.ranking();
      self.side.className = 'board' + (rank.length > 6 ? ' board--dense' : '');
      TV.clear(self.side);
      self.prompt.textContent = 'Счёт после вопроса ' + (S.qi + 1);
      max = rank.length > 6 ? 9 : 6;
      for (i = 0; i < rank.length && i < max; i++) {
        d = self.deltas[rank[i].id];
        row = TV.el('div', 'board-row tv-anim-rise' + (i === 0 ? ' is-top' : '') + (rank[i].online ? '' : ' is-away'), [
          TV.el('div', 'board-rank', String(i + 1)), TV.el('div', 'board-name', rank[i].name),
          self.asked[rank[i].id] ? TV.el('div', 'board-delta' + (d ? '' : ' is-zero'), d ? '+' + d : (self.answers[rank[i].id] ? '✕' : '—')) : null,
          TV.el('div', 'board-pts', U.fmt(rank[i].pts))
        ], self.side);
      }
      if (rank.length > max) { TV.el('div', 'tv-small tv-dim', 'и ещё ' + (rank.length - max), self.side); }
      foot = TV.el('div', 'board-foot', null, self.side.parentNode);
      self.boardFoot = foot;
      btn = TV.button('', function () { go(false); }, 'tv-btn--primary', { id: 'next' });
      foot.appendChild(btn);
      function label() {
        var left = Math.max(1, Math.ceil((deadline - Date.now()) / 1000));
        if (left === shown) { return; }
        shown = left;
        btn.textContent = (last ? 'Итоги' : 'Дальше') + (total ? ' · ' + left : '');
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
      self.hints([['OK', last ? 'итоги' : 'следующий вопрос'], ['Назад', 'завершить игру']]);
      if (total) { self.boardT = TV.every(200, function () { if (Date.now() >= deadline) { go(true); } else { label(); } }); }
    },

    showFinal: function () {
      var self = this, S = self.S, rank = self.ranking(), pod, row, order, i, r, rest, place, buttons, k;
      S.phase = 'final';
      self.save();
      self.view = 'final';
      self.codeChip.classList.remove('is-hidden');
      TV.clear(self.body);
      pod = TV.el('div', 'podium', null, self.body);
      TV.el('div', 'tv-eyebrow', 'Итоги · ' + G.TYPE_NAME[S.cfg.type] + ' · ' + G.DIFF_NAME[S.cfg.diff], pod);
      TV.el('div', 'tv-h1 tv-mt-1', rank.length ? (rank.length > 1 && rank[0].pts === rank[1].pts ? 'Ничья на вершине!' : 'Победа: ' + rank[0].name) : 'Игра окончена', pod);
      row = TV.el('div', 'podium-row tv-mt-2 tv-stagger', null, pod);
      order = [1, 0, 2];
      for (i = 0; i < order.length; i++) {
        r = rank[order[i]];
        if (!r) { continue; }
        TV.el('div', 'pod pod--' + (order[i] + 1) + ' tv-anim-rise', [
          TV.el('div', 'pod-name', r.name), TV.el('div', 'pod-pts', U.pts(r.pts) + ' · ' + r.right + ' из ' + S.qs.length),
          TV.el('div', 'pod-block', String(order[i] + 1))
        ], row);
      }
      rest = TV.el('div', 'podium-rest', null, pod);
      for (i = 3; i < rank.length && i < 8; i++) { TV.el('b', '', (i + 1) + '.', rest); rest.appendChild(document.createTextNode(rank[i].name + ' — ' + U.fmt(rank[i].pts))); }
      if (rank.length > 8) { rest.appendChild(document.createTextNode('  и ещё ' + (rank.length - 8))); }
      buttons = TV.el('div', 'tv-row tv-row--center podium-buttons', null, pod);
      buttons.appendChild(TV.button('Ещё раунд', function () {
        S.phase = 'lobby'; S.qs = null; S.qi = 0; self.resetScores(); self.save();
        self.room.send('all', { type: 'lobby', header: HEADER, text: 'Новый раунд скоро начнётся на телевизоре.' });
        self.showLobby();
      }, 'tv-btn--primary', { id: 'again' }));
      buttons.appendChild(TV.button('Закончить', function () { self.quit(true); }, '', { id: 'finish' }));
      TV.focus(buttons.firstChild, true);
      self.hints([['◀ ▶', 'выбор'], ['OK', 'открыть'], ['Назад', 'закрыть комнату']]);
      TV.sfx('win');
      for (i = 0; i < rank.length; i++) {
        place = i + 1;
        for (k = 0; k < i; k++) { if (rank[k].pts === rank[i].pts) { place = k + 1; break; } }
        self.room.send(rank[i].id, {
          type: 'message', header: 'Итоги', state: place === 1 ? 'good' : 'neutral', icon: String(place),
          title: place === 1 ? 'Победа!' : place + '-е место', text: U.pts(rank[i].pts) + '\nВерных ответов: ' + rank[i].right + ' из ' + S.qs.length
        });
      }
    }
  });
})();
