/* «5 букв» / Five Letters — the duel (1.2.0): 2–6 players take turns on one board, like the TV show Lingo.
   The first letter is shown; whoever finds the word scores (6 points on the first try … 1 on the sixth); the starting
   player moves round by round. Players type on their phones (party hub, a `text` view for the player whose turn it
   is, a `message` with the board for the others) or pass the remote — both work at the same time. The game screen
   of game.js plays the board; this file keeps the players, the turns, the score and the phones. ES5. */
(function () {
  'use strict';
  var FL = window.FLX, L = TV.L, EN = FL.EN, el = TV.el;
  var MIN = 2, MAX = 6;
  var SESSION = Math.random().toString(36).slice(2, 7);      /* view ids never repeat across TV restarts */
  var D = null;                                              /* the duel; saved in the store as K('duel') */
  var room = null, hub = { ok: null, status: '', code: null, url: null };
  var phones = {}, order = [];                               /* the phone players of the room, in join order */
  var sent = {}, screen = null, refusals = 0, advance = null;

  function cfg() {
    var c = TV.store.get(FL.K('duel-cfg'), null) || {};
    /* remote: -1 = as many as needed for two players (0 once two phones have joined), else 0..6 extra players */
    return { remote: typeof c.remote === 'number' && c.remote >= -1 && c.remote <= MAX ? c.remote : -1,
             rounds: [3, 5, 7].indexOf(c.rounds) >= 0 ? c.rounds : 5 };
  }
  function saveCfg(c) { TV.store.set(FL.K('duel-cfg'), c); }
  function save() { if (D) { TV.store.set(FL.K('duel'), D); } else { TV.store.remove(FL.K('duel')); } }
  function load() {
    var d = TV.store.get(FL.K('duel'), null);
    if (!d || typeof d !== 'object' || !(d.players instanceof Array) || d.players.length < MIN || !d.cur || !FL.hasLen(d.len)) { return null; }
    if (!(d.cur.guesses instanceof Array) || typeof d.cur.answer !== 'string' || FL.norm(d.cur.answer).length !== d.len) { return null; }
    if (!(d.scores instanceof Array) || d.scores.length !== d.players.length) { return null; }
    d.cur.hints = [];
    return d;
  }
  D = load();
  /* ?hub=http://host:port points the phones at another hub (tests, a hub on the home server) */
  (function () {
    var m = /[?&]hub=([^&#]+)/.exec(window.location.search || '');
    if (m && typeof Party !== 'undefined') { Party.configure({ url: decodeURIComponent(m[1]) }); }
  })();

  /* ------------------------------------------------------------------ players */
  function phoneList() { var out = [], i; for (i = 0; i < order.length; i++) { if (phones[order[i]] && !phones[order[i]].gone) { out.push(phones[order[i]]); } } return out; }
  function lineup() {
    var c = cfg(), list = phoneList(), out = [], i;
    for (i = 0; i < list.length && out.length < MAX; i++) { out.push({ id: list[i].id, name: list[i].name, phone: true }); }
    var need = Math.max(c.remote, MIN - out.length, 0);
    for (i = 0; i < need && out.length < MAX; i++) { out.push({ id: null, name: L('Игрок ', 'Player ') + (out.length + 1), phone: false }); }
    return out;
  }
  function cur() { return D ? D.players[D.turn] : null; }
  function nameOf(i) { return D && D.players[i] ? D.players[i].name : '?'; }

  /* ------------------------------------------------------------------ rounds */
  function newRound() { return { answer: FL.freeWord(D.len), guesses: [], by: [], status: 'playing', hints: [] }; }
  function start() {
    var list = lineup();
    if (list.length < MIN) { TV.sfx('bad'); TV.toast(L('Нужно хотя бы 2 игрока', 'You need at least 2 players')); return false; }
    var c = cfg();
    D = { players: list, scores: list.map(function () { return 0; }), rounds: c.rounds, round: 1, starter: 0, turn: 0,
          len: FL.settings.len, phase: 'play', hist: [] };
    D.cur = newRound();
    refusals = 0;
    save();
    return true;
  }
  function points(tries) { return Math.max(1, FL.ROWS - tries + 1); }
  function nextRound() {
    if (advance) { advance.stop(); advance = null; }
    if (!D) { return; }
    D.hist.push({ answer: D.cur.answer, winner: D.cur.status === 'won' ? D.cur.winner : -1, tries: D.cur.guesses.length });
    if (D.round >= D.rounds) { D.phase = 'end'; save(); push(); TV.replace('duel-end'); return; }
    D.round++;
    D.starter = (D.starter + 1) % D.players.length;
    D.turn = D.starter;
    D.cur = newRound();
    refusals = 0;
    save();
    TV.replace('game', { mode: 'duel' });
  }

  /* ------------------------------------------------------------------ phones */
  function boardText() {
    var g = D.cur, out = [], i, m, j, line;
    for (i = 0; i < g.guesses.length; i++) {
      m = FL.evaluate(g.guesses[i], FL.norm(g.answer));
      line = '';
      for (j = 0; j < m.length; j++) { line += m[j] === 'c' ? '🟩' : (m[j] === 'p' ? '🟨' : '⬛'); }
      out.push(line + '  ' + g.guesses[i].toUpperCase() + ' · ' + nameOf(g.by[i]));
    }
    return out.join('\n');
  }
  function scoreLine() {
    var out = [];
    for (var i = 0; i < D.players.length; i++) { out.push(D.players[i].name + ' ' + D.scores[i]); }
    return out.join(' · ');
  }
  function first() { return FL.norm(D.cur.answer).charAt(0).toUpperCase(); }
  function header() { return L('Раунд ', 'Round ') + D.round + L(' из ', ' of ') + D.rounds; }
  function viewFor(i) {
    var p = D.players[i], score = String(D.scores[i]);
    if (D.phase === 'end') {
      var rank = 1;
      for (var k = 0; k < D.scores.length; k++) { if (D.scores[k] > D.scores[i]) { rank++; } }
      return { type: 'message', header: FL.MODE_INFO.duel.title, state: rank === 1 ? 'good' : 'neutral', icon: rank === 1 ? '🏆' : String(rank),
               title: rank === 1 ? L('Победа!', 'You win!') : L('Место: ', 'Place: ') + rank, text: scoreLine(), score: score };
    }
    if (screen && screen.between) {
      var g = D.cur, won = g.status === 'won';
      return { type: 'message', header: header(), state: won && g.winner === i ? 'good' : 'neutral',
               title: won ? (g.winner === i ? L('Ты угадал! +', 'You got it! +') + g.pts : nameOf(g.winner) + L(' угадывает', ' got it')) : L('Никто не угадал', 'Nobody got it'),
               text: L('Слово: ', 'The word: ') + g.answer.toUpperCase() + '\n' + scoreLine(), score: score };
    }
    var board = boardText();
    if (i === D.turn) {
      var last = D.cur.guesses.length ? D.cur.guesses[D.cur.guesses.length - 1] : '';
      return { type: 'text', id: 'fl' + SESSION + '-' + D.round + '-' + D.cur.guesses.length + '-' + refusals, header: header(), score: score,
               title: refusals ? hub.refused || L('Попробуй другое слово', 'Try another word') : L('Твой ход', 'Your turn'),
               text: FL.lenAdj(D.len).charAt(0).toUpperCase() + FL.lenAdj(D.len).slice(1) + L(' на «', ', starts with “') + first() + L('»', '”') +
                     (last ? L(' · прошлое: ', ' · last: ') + last.toUpperCase() : ''),
               max: D.len + 4, placeholder: L('слово', 'word'), button: L('Проверить', 'Check') };
    }
    return { type: 'message', header: header(), score: score, title: L('Ходит ', 'Turn: ') + nameOf(D.turn),
             text: (board ? board + '\n\n' : L('Первая буква: ', 'First letter: ') + first() + '\n\n') + L('Смотри на телевизор', 'Watch the TV') };
  }
  function push() {
    if (!room) { return; }
    for (var i = 0; i < (D ? D.players.length : 0); i++) {
      var p = D.players[i];
      if (!p.phone || !p.id || !phones[p.id]) { continue; }
      var v = viewFor(i), s = JSON.stringify(v);
      if (sent[p.id] === s) { continue; }
      sent[p.id] = s;
      room.send(p.id, v);
    }
    /* phones that joined but do not play (the duel started without them): a lobby */
    var list = phoneList();
    for (var j = 0; j < list.length; j++) {
      var seat = -1;
      for (var k = 0; D && k < D.players.length; k++) { if (D.players[k].id === list[j].id) { seat = k; } }
      if (seat >= 0) { continue; }
      var lv = { type: 'lobby', text: D && D.phase === 'play' ? L('Дуэль уже идёт — ты в следующей', 'A duel is on — you are in the next one') : L('Ждём, когда телевизор начнёт дуэль', 'Waiting for the TV to start the duel') };
      var ls = JSON.stringify(lv);
      if (sent[list[j].id] !== ls) { sent[list[j].id] = ls; room.send(list[j].id, lv); }
    }
  }
  function onPhoneWord(pid, value) {
    if (!D || D.phase !== 'play' || !screen || screen.between) { return; }
    var p = cur();
    if (!p || p.id !== pid) { return; }
    if (screen.reveal) { screen.flush(); }
    var w = FL.norm(String(value || '')).replace(/[\s\-.,!?«»"“”']/g, '');
    var alpha = FL.LANG === 'ru' ? /^[а-я]+$/ : /^[a-z]+$/;
    if (!alpha.test(w)) { refused(L('Нужны русские буквы', 'English letters only')); screen.setMsg(hub.refused, 'bad'); return; }
    screen.external(w);
  }
  function refused(problem) {
    hub.refused = problem;
    refusals++;
    push();
  }

  /* -------------------------------------------------------------------- room */
  function openRoom() {
    if (room || typeof Party === 'undefined') { return; }
    if (Party.configure) { Party.configure({ lang: FL.LANG }); }
    hub.status = 'connecting';
    room = Party.host({ game: 'five-letters', lang: FL.LANG, title: L('5 букв · дуэль', 'Five Letters · duel') }, {
      onReady: function (i) { hub.code = i.code; hub.url = i.joinUrl; hub.ok = true; sent = {}; changed(); },
      onJoin: function (p) { if (!phones[p.id]) { order.push(p.id); TV.sfx('ok'); } phones[p.id] = { id: p.id, name: p.name, gone: false }; relink(p); changed(); },
      onRejoin: function (p) { if (phones[p.id]) { phones[p.id].gone = false; } sent[p.id] = null; changed(); },
      onLeave: function (p) { if (phones[p.id] && p.gone) { phones[p.id].gone = true; } changed(); },
      onPlayers: function (list) {
        for (var i = 0; i < list.length; i++) { if (!phones[list[i].id]) { order.push(list[i].id); } phones[list[i].id] = { id: list[i].id, name: list[i].name, gone: false }; relink(list[i]); }
        sent = {};
        changed();
      },
      onEvent: function (p, ev) { if (ev && ev.type === 'submit') { onPhoneWord(p.id, ev.value); } },
      onStatus: function (s) { hub.status = s; changed(); },
      onError: function (err) {
        if (err && err.code === 'room_lost') { phones = {}; order = []; sent = {}; TV.toast(L('Комната пропала на хабе — телефонам нужно войти заново', 'The room disappeared from the hub — phones need to join again'), 4000); }
        changed();
      }
    });
  }
  /* a player who came back (TV restart): the seat keeps its phone by id */
  function relink(p) {
    if (!D) { return; }
    for (var i = 0; i < D.players.length; i++) { if (D.players[i].id === p.id) { D.players[i].name = p.name; } }
  }
  function closeRoom() {
    if (room) { try { room.close(); } catch (e) { /* ignore */ } }
    room = null; phones = {}; order = []; sent = {}; hub = { ok: null, status: '', code: null, url: null };
  }
  var listeners = [];
  function changed() { push(); for (var i = 0; i < listeners.length; i++) { listeners[i](); } if (screen) { paintScores(screen); } }

  /* ------------------------------------------------ hooks for the game screen */
  function paintScores(s) {
    if (!s || !s.scoreBox || !D) { return; }
    TV.clear(s.scoreBox);
    for (var i = 0; i < D.players.length; i++) {
      var p = D.players[i];
      el('div', 'fl-duel-chip' + (i === D.turn && !s.between ? ' is-turn' : '') + (s.between && D.cur.winner === i && D.cur.status === 'won' ? ' is-win' : ''), [
        el('span', 'fl-duel-name', p.name), el('b', '', String(D.scores[i]))
      ], s.scoreBox);
    }
  }
  FL.duel = {
    state: function () { return D; },
    round: function () { return D && D.phase === 'play' ? D.cur : null; },
    resumable: function () { return D && D.phase === 'play' ? D : null; },
    title: function () { return FL.MODE_INFO.duel.title + ' · ' + FL.lenText(D.len); },
    attach: function (s) { screen = s; if (room === null && D && D.players.some(function (p) { return p.phone; })) { openRoom(); } paintScores(s); push(); },
    detach: function (s) { if (screen === s) { screen = null; } if (advance) { advance.stop(); advance = null; } },
    eyebrow: function () {
      if (screen && screen.between) { return header() + L(' · раунд окончен', ' · round over'); }
      return header() + ' · ' + L('ходит ', 'turn: ') + nameOf(D.turn) + ' · ' + L('на «', 'starts with “') + first() + L('»', '”');
    },
    idle: function () {
      var p = cur();
      return p.phone ? p.name + L(': слово с телефона или с пульта', ': type on your phone or with the remote') : p.name + L(', твой ход', ', your turn');
    },
    markFirst: function (s) {
      var ch = FL.norm(D.cur.answer).charAt(0);
      if (s.keyByLetter[ch]) { s.keyByLetter[ch].el.classList.add('is-hinted'); }
    },
    canPlay: function () { return !!(D && D.phase === 'play'); },
    refused: function (problem) { refused(problem); },
    played: function (word, won, done) {
      var g = D.cur;
      g.by.push(D.turn);
      if (won) { g.winner = D.turn; g.pts = points(g.guesses.length); D.scores[D.turn] += g.pts; }
      if (!done) { D.turn = (D.turn + 1) % D.players.length; }
      refusals = 0; hub.refused = '';
      save();
    },
    afterReveal: function (s, r, won, done) {
      s.refreshRow();
      paintScores(s);
      if (!done) { s.idleMsg(); push(); return; }
      var g = D.cur;
      if (won) {
        TV.sfx('win');
        for (var c = 0; c < s.len; c++) { s.tiles[r][c].className = 'fl-tile s-c fl-jump'; s.tiles[r][c].style.animationDelay = (c * 60) + 'ms'; }
        s.setMsg(nameOf(g.winner) + L(' угадывает! +', ' got it! +') + g.pts, 'good', true);
      } else {
        TV.sfx('bad');
        s.setMsg(L('Никто не угадал: ', 'Nobody got it: ') + FL.quote(g.answer.toUpperCase()), 'bad', true);
      }
      push();
      advance = TV.after(won ? 4000 : 5000, function () { advance = null; nextRound(); });
    },
    skip: function () { nextRound(); },
    leave: function (s) {
      TV.dialog({
        title: L('Выйти из дуэли?', 'Leave the duel?'),
        text: L('Можно вернуться к ней позже из «Режимов» или закончить сейчас и посмотреть счёт.', 'You can come back to it later from More modes, or end it now and see the score.'),
        buttons: [
          { label: L('Играть дальше', 'Keep playing'), primary: true },
          { label: L('Закончить', 'End the duel'), onPick: function () { D.phase = 'end'; save(); push(); TV.replace('duel-end'); } },
          { label: L('В меню', 'Menu'), onPick: function () { TV.back(); } }
        ]
      });
    }
  };

  /* ================================================================ setup */
  TV.screen('duel', {
    onShow: function () {
      var self = this;
      FL.festiveLook(false);
      if (D && D.phase === 'play') { TV.after(0, function () { TV.replace('game', { mode: 'duel' }); }); return; }
      openRoom();
      if (typeof Party !== 'undefined' && hub.ok === null) { Party.available(function (ok) { if (!ok && hub.ok === null) { hub.ok = false; } self.paint(); }); }
      listeners = [function () { self.paint(); }];
      self.paint();
      TV.every(1000, function () { self.paint(); });
    },
    onHide: function () { listeners = []; },
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, {
        sub: FL.MODE_INFO.duel.title,
        hints: [['▲ ▼', L('выбор', 'choose')], ['OK', L('изменить / начать', 'change / start')], [L('Назад', 'Back'), L('меню', 'menu')]]
      });
      self.chip = el('div', 'tv-chip fl-hubchip', '', ui.right);
      var wrap = el('div', 'fl-duel', null, ui.body);
      var join = el('div', 'fl-duel-join', null, wrap);
      el('div', 'tv-eyebrow', L('Заходите с телефонов', 'Join from your phones'), join);
      self.qr = el('div', 'fl-qr', null, join);
      self.code = el('div', 'fl-code', '', join);
      self.url = el('div', 'fl-url', '', join);
      var right = el('div', 'fl-duel-right', null, wrap);
      self.head = el('div', 'tv-h2', '', right);
      self.list = el('div', 'fl-duel-list', null, right);
      var btns = el('div', 'fl-duel-btns', null, right);
      btns.setAttribute('data-wrap', 'y');
      self.bStart = TV.button(L('Начать', 'Start'), function () { if (start()) { TV.replace('game', { mode: 'duel' }); } }, 'tv-btn--primary tv-btn--wide', { id: 'start', autofocus: true });
      btns.appendChild(self.bStart);
      function opt(id, label, fn) {
        var b = el('div', 'tv-btn tv-btn--wide tv-btn--left', [label, el('span', 'tv-btn-note', '')], btns);
        b.setAttribute('data-focus', '');
        b.setAttribute('data-id', id);
        b.addEventListener('click', function () { fn(); self.paint(); });
        return b;
      }
      self.bRemote = opt('remote', L('Игроки с пультом', 'Players on the remote'), function () {
        var c = cfg(); c.remote = c.remote >= 4 ? -1 : c.remote + 1; saveCfg(c);
      });
      self.bRounds = opt('rounds', L('Раундов', 'Rounds'), function () { var c = cfg(); c.rounds = { 3: 5, 5: 7, 7: 3 }[c.rounds]; saveCfg(c); });
      self.bLen = opt('dlen', L('Длина слова', 'Word length'), function () {
        var ls = FL.LENGTHS.filter(FL.hasLen), i = ls.indexOf(FL.settings.len);
        FL.settings.len = ls[(i + 1) % ls.length]; FL.saveSettings();
      });
      self.rules = el('ul', 'fl-duel-rules', null, right);
      for (var i = 0; i < FL.MODE_INFO.duel.rules.length; i++) { el('li', '', FL.MODE_INFO.duel.rules[i], self.rules); }
    },
    paint: function () {
      var c = cfg(), list = lineup(), phonesN = phoneList().length;
      var on = hub.ok && hub.status !== 'offline' && hub.status !== 'reconnecting';
      this.chip.className = 'tv-chip fl-hubchip' + (on ? ' is-ok' : (hub.ok === false || hub.status === 'offline' ? ' is-down' : ''));
      this.chip.textContent = on ? L('Телефоны: можно', 'Phones: ready') : (hub.ok === false || hub.status === 'offline' ? L('Телефоны: нет хаба', 'Phones: no hub') : L('Телефоны: проверяем…', 'Phones: checking…'));
      if (hub.code && hub.url && this.qr.shown !== hub.url && typeof Party !== 'undefined') { TV.clear(this.qr); this.qr.appendChild(Party.qr(hub.url, 300)); this.qr.shown = hub.url; }
      if (hub.code) { this.qr.classList.remove('is-none'); } else { this.qr.classList.add('is-none'); }
      if (!hub.code) { TV.clear(this.qr); this.qr.shown = null; el('div', 'fl-qr-none', hub.ok === false ? L('Хаб не найден — играйте с пультом', 'No hub found — play with the remote') : '…', this.qr); }
      this.code.textContent = hub.code || '';
      this.url.textContent = hub.url ? hub.url.replace(/^https?:\/\//, '').replace(/\/\?r=.*$/, '') + L('  ·  код ', '  ·  code ') + hub.code : '';
      this.head.textContent = list.length + ' ' + FL.plural(list.length, L('игрок', 'player'), L('игрока', 'players'), L('игроков', 'players'));
      TV.clear(this.list);
      for (var i = 0; i < list.length; i++) {
        el('div', 'fl-duel-chip' + (list[i].phone ? ' is-phone' : ''), [el('span', 'fl-duel-name', (i + 1) + '. ' + list[i].name), el('b', '', list[i].phone ? L('телефон', 'phone') : L('пульт', 'remote'))], this.list);
      }
      if (phonesN > MAX) { el('div', 'fl-duel-more', L('Играют первые шесть телефонов', 'The first six phones play'), this.list); }
      var nr = Math.max(c.remote, MIN - Math.min(phonesN, MAX), 0);
      this.bRemote.querySelector('.tv-btn-note').textContent = c.remote < 0 ? L('Авто: ', 'Auto: ') + nr : String(nr);
      this.bRounds.querySelector('.tv-btn-note').textContent = String(c.rounds);
      this.bLen.querySelector('.tv-btn-note').textContent = FL.lenText(FL.settings.len);
    },
    onKey: function (key) {
      if (key === TV.KEY.BACK) { closeRoom(); TV.back(); return true; }
      return false;
    }
  });

  /* ================================================================ final */
  TV.screen('duel-end', {
    onShow: function () { FL.festiveLook(false); push(); },
    render: function (root) {
      var ui = TV.layout(root, {
        sub: FL.MODE_INFO.duel.title,
        hints: [['◀ ▶', L('выбор', 'choose')], ['OK', L('открыть', 'open')], [L('Назад', 'Back'), L('меню', 'menu')]]
      });
      if (!D) { TV.after(0, function () { TV.home(); }); return; }
      var wrap = el('div', 'fl-duel-end', null, ui.body);
      var main = el('div', 'fl-result-main tv-anim-rise', null, wrap);
      var idx = D.players.map(function (p, i) { return i; }).sort(function (a, b) { return D.scores[b] - D.scores[a] || a - b; });
      var top = D.scores[idx[0]], winners = idx.filter(function (i) { return D.scores[i] === top; });
      el('div', 'tv-eyebrow', L('Дуэль окончена', 'The duel is over'), main);
      el('h1', 'tv-h1 tv-mt-1', winners.length > 1 ? L('Ничья!', 'A draw!') : nameOf(winners[0]) + L(' побеждает!', ' wins!'), main);
      var board = el('div', 'fl-duel-board tv-mt-2', null, main);
      for (var k = 0; k < idx.length; k++) {
        var i = idx[k];
        el('div', 'fl-duel-row' + (D.scores[i] === top ? ' is-win' : ''), [el('span', 'fl-duel-place', String(k + 1)), el('span', 'fl-duel-name', D.players[i].name),
          el('b', '', D.scores[i] + ' ' + FL.pointsWord(D.scores[i]))], board);
      }
      var btns = el('div', 'tv-row tv-mt-3', null, main);
      btns.appendChild(TV.button(L('Ещё дуэль', 'Another duel'), function () {
        var players = D.players;
        D = null; save();
        TV.replace('duel');
      }, 'tv-btn--primary', { autofocus: true, id: 'again' }));
      btns.appendChild(TV.button(L('В меню', 'Menu'), function () { closeRoom(); D = null; save(); TV.home(); }, '', { id: 'menu' }));
      var side = el('div', 'fl-result-side tv-anim-rise', null, wrap);
      el('div', 'tv-eyebrow', L('Слова', 'The words'), side);
      var list = el('div', 'fl-swords tv-mt-2', null, side);
      for (var h = 0; h < D.hist.length; h++) {
        var x = D.hist[h];
        el('div', 'fl-sword' + (x.winner >= 0 ? ' is-ok' : ''), [el('b', '', String(h + 1)), ' ' + x.answer.toUpperCase() + ' · ' +
          (x.winner >= 0 ? nameOf(x.winner) + L(', попытка ', ', try ') + x.tries : L('никто', 'nobody'))], list);
      }
    },
    onKey: function (key) {
      if (key === TV.KEY.BACK) { closeRoom(); D = null; save(); TV.home(); return true; }
      return false;
    }
  });

  window.FiveLettersDuel = { state: function () { return D; }, lineup: lineup, room: function () { return room; }, hub: function () { return hub; } };
})();
