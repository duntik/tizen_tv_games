/* «Своя игра» — menus: home, how to play, settings, lobby (phones), setup (remote only), rules, question sets, result. */
(function (A) {
  'use strict';
  var S = Svoya, el = A.el, L = A.L;

  function btn(label, fn, cls, id, auto) { return TV.button(label, fn, cls || '', { id: id, autofocus: !!auto }); }
  function cycle(list, v) { var i = list.indexOf(v); return list[(i + 1) % list.length]; }

  /* ===================================================================== home */
  function modeTile(id, icon, title, sub, fn, autofocus, cls) {
    var t = el('div', 'tv-tile tv-tile--row sv-tile' + (cls ? ' ' + cls : ''));
    A.focusable(t, id, autofocus);
    A.art('sv-tile-icon', icon, t);
    var col = el('div', 'sv-tile-col', null, t);
    el('div', 'tv-tile-title', title, col);
    el('div', 'tv-tile-sub', sub, col);
    t.addEventListener('click', fn);
    return t;
  }
  function resumeLine(s) {
    var g = s.G, n = 0;
    for (var k in g.P) { if (g.P.hasOwnProperty(k) && !g.P[k].gone && k !== g.hostId) { n++; } }
    var where = g.phase === 'final' ? L('финал', 'final') : (g.rounds[g.round] ? g.rounds[g.round].name.toLowerCase() : '');
    return where + ' · ' + n + ' ' + S.plural(n, L('игрок', 'player'), L('игрока', 'players'), L('игроков', 'players')) + (g.cfg.mode === 'remote' ? L(' · без телефонов', ' · no phones') : '');
  }

  A.screen('home', {
    render: function (root) {
      var self = this;
      root.classList.add('sv-home');
      var ui = TV.layout(root, { right: A.hubChip(), hints: [['◀ ▶ ▲ ▼', L('выбор', 'move')], ['OK', L('открыть', 'open')], [L('Назад', 'Back'), L('выход', 'exit')]] });
      var wrap = el('div', 'sv-home-wrap', null, ui.body);
      var hero = el('div', 'sv-hero', null, wrap);
      A.art('sv-hero-art', A.ART.board, hero);
      el('h1', 'sv-hero-title', [el('span', null, L('Своя ', 'Quiz ')), el('span', 'sv-gold', L('игра', 'Board'))], hero);
      el('p', 'sv-hero-lead', L('Табло, темы и цены, кнопки на телефонах. Кто первый нажал — тот и отвечает!', 'A board of themes and prices, buzzers on your phones. Whoever presses first answers!'), hero);
      var links = el('div', 'tv-row sv-home-links', null, hero);
      links.appendChild(btn(L('Как играть', 'How to play'), function () { TV.go('how'); }, '', 'how'));
      links.appendChild(btn(L('Настройки', 'Settings'), function () { TV.go('prefs'); }, '', 'prefs'));
      links.appendChild(TV.langButton());

      var col = el('div', 'sv-home-tiles', null, wrap);
      var saved = A.savedGame();
      this.ny = A.nyVisible();
      if (saved) {
        col.appendChild(modeTile('resume', A.ART.board, L('Продолжить игру', 'Continue the game'), resumeLine(saved), function () { resume(saved); }, true, 'sv-tile--resume'));
      }
      if (this.ny) {
        var ny = modeTile('ny', A.ART.flake, L('Новогодняя игра', 'Christmas game'), L('Праздничные темы и финал — сюрприз!', 'Festive themes and a final — a surprise!'), function () { openGame('phones', true); }, !saved, 'sv-tile--ny');
        var snow = el('div', 'ny-tile-snow', null, ny);
        snow.innerHTML = A.snowHtml(14, 'ny-tflake', true);
        col.appendChild(ny);
      }
      col.appendChild(modeTile('phones', A.ART.buzzer, L('С телефонами', 'With phones'), L('Телефон — твоя кнопка. Можно назначить ведущего с ответами на телефоне', 'Your phone is your buzzer. A host can see the answers on their phone'), function () { openGame('phones', false); }, !saved && !this.ny));
      col.appendChild(modeTile('remote', A.ART.remote, L('Без телефонов', 'Without phones'), L('Ведущий с пультом, команды поднимают руку', 'A host with the remote, teams raise their hands'), function () { openGame('remote', false); }, false));
      this.warn = el('div', 'sv-home-warn', null, col);
      self.paint();
    },
    paint: function () {
      var c = TV.current();
      if (c && c.name === 'home') { A.paintHubChips(c.root); }
      if (!this.warn) { return; }
      this.warn.textContent = A.hub.state === 'off' || (A.hub.state === 'on' && !A.phonesUsable() && A.hub.link === 'offline') ?
        L('Хаб ', 'The hub ') + A.hubHost() + L(' не отвечает — без телефонов играть можно, с телефонами — когда хаб появится.', ' is not answering — you can play without phones; phones work once the hub is back.') : '';
    },
    onShow: function () { if (A.nyVisible() !== this.ny || (!!A.savedGame()) !== !!TV.current().root.querySelector('[data-id="resume"]')) { TV.refresh(); return; } this.paint(); },
    onHub: function () { this.paint(); }
  });

  function needHub(then) {
    if (A.phonesUsable()) { then(); return; }
    TV.dialog({
      title: L('Нужны телефоны', 'Phones are needed'), text: L('Хаб ', 'The hub ') + A.hubHost() + L(' не отвечает — проверьте, что он запущен и телевизор в той же сети. Без телефонов можно играть с ведущим и пультом.', ' is not answering — check that it is running and the TV is on the same network. Without phones you can play with a host and the remote.'),
      buttons: [
        { label: L('Проверить ещё раз', 'Check again'), primary: true, onPick: function () { A.hubCheck(function (ok) { TV.toast(ok ? L('Хаб на связи', 'Hub connected') : L('Хаб не отвечает', 'The hub is not answering')); if (ok) { setTimeout(function () { if (A.phonesUsable()) { then(); } }, 600); } }); } },
        { label: L('Без телефонов', 'Without phones'), onPick: function () { openGame('remote', A.festiveSetup); } },
        { label: L('Закрыть', 'Close') }
      ]
    });
  }
  function openGame(mode, festive) {
    var go = function () {
      A.festiveSetup = !!festive;
      if (mode === 'phones') { needHub(function () { TV.go('lobby'); }); } else { TV.go('setup'); }
    };
    if (A.savedGame()) {
      TV.dialog({ title: L('Начать новую игру?', 'Start a new game?'), text: L('Сохранённая игра будет удалена.', 'The saved game will be deleted.'),
        buttons: [{ label: L('Отмена', 'Cancel'), primary: true }, { label: L('Новая игра', 'New game'), onPick: function () { TV.store.remove('game'); go(); } }] });
      return;
    }
    go();
  }
  function resume(saved) {
    if (saved.mode === 'phones') {
      needHub(function () {
        if (saved.code !== A.hub.code) {
          TV.store.remove('game');
          TV.dialog({ title: L('Комната закрылась', 'The room has closed'), text: L('Хаб создал новую комнату — игрокам нужно войти заново. Начните новую игру.', 'The hub opened a new room — players need to join again. Start a new game.'), buttons: [{ label: L('Понятно', 'OK'), primary: true, onPick: function () { TV.refresh(); } }] });
          return;
        }
        A.resumeGame(saved);
      });
    } else { A.resumeGame(saved); }
  }

  /* ===================================================================== how */
  A.screen('how', {
    render: function (root) {
      var ok = btn(L('Понятно', 'OK'), function () { TV.back(); }, 'tv-btn--primary tv-btn--small', 'ok', true);
      var ui = TV.layout(root, { sub: L('Как играть', 'How to play'), right: ok, hints: [['OK', L('понятно', 'got it')], [L('Назад', 'Back'), L('назад', 'back')]] });
      var grid = el('div', 'sv-how tv-stagger', null, ui.body);
      function card(n, title, text) {
        var c = el('div', 'sv-how-card', null, grid);
        el('div', 'sv-how-num', String(n), c);
        el('div', 'sv-how-title', title, c);
        el('div', 'sv-how-text', text, c);
      }
      card(1, L('Табло', 'The board'), L('Шесть тем, в каждой пять вопросов от 100 до 500. Кто ответил верно — выбирает следующий вопрос.', 'Six themes, five questions each, from 100 to 500. A right answer lets you pick the next question.'));
      card(2, L('Кнопка', 'The buzzer'), L('Ведущий читает вопрос. После сигнала жми кнопку на телефоне. Нажал раньше — пауза 1 секунда.', 'The host reads the question. After the signal, press the button on your phone. Too early — a 1 second pause.'));
      card(3, L('Ответ', 'The answer'), L('Первый нажавший отвечает вслух. Верно — плюс цена вопроса, неверно — минус. Счёт может уйти в минус!', 'The first to press answers out loud. Right adds the price, wrong takes it away. Scores can go below zero!'));
      card(4, L('Сюрпризы', 'Surprises'), L('«Кот в мешке» — вопрос отдаёшь другому. «Аукцион» — торгуйтесь, кто ответит. Во втором раунде цены вдвое выше.', 'Cat in the bag — you give the question to someone else. Auction — bid for the right to answer. Prices double in round two.'));
      card(5, L('Финал', 'Final'), L('Играют все с плюсом. Убираете темы, ставите от 1 до всего счёта и пишете ответ на телефоне.', 'Everyone above zero plays. Remove themes, stake from 1 up to your score and type the answer on your phone.'));
      card(6, L('Ведущий', 'The host'), L('Судит пультом: B — верно, A — неверно, C — показать ответ. Или с телефона: ответы видит только он.', 'Judges with the remote: B right, A wrong, C show the answer. Or from a phone that alone shows the answers.'));
    }
  });

  /* =================================================================== prefs */
  A.screen('prefs', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { sub: L('Настройки', 'Settings'), hints: [['▲ ▼', L('выбор', 'move')], ['OK', L('изменить', 'change')], [L('Назад', 'Back'), L('назад', 'back')]] });
      var wrap = el('div', 'tv-row tv-row--top sv-prefs', null, ui.body);
      var list = el('div', 'tv-col sv-prefs-list', null, wrap);
      function row(label, note, id, fn, autofocus) {
        var b = btn('', null, 'tv-btn--wide tv-btn--left', id, autofocus);
        b.textContent = label;
        el('span', 'tv-btn-note', note, b);
        b.addEventListener('click', function () { fn(b); });
        list.appendChild(b);
        return b;
      }
      row(L('Звук', 'Sound'), TV.sound() ? L('включён', 'on') : L('выключен', 'off'), 'sound', function (b) { TV.sound(!TV.sound()); b.querySelector('.tv-btn-note').textContent = TV.sound() ? L('включён', 'on') : L('выключен', 'off'); }, true);
      row(L('Телефоны', 'Phones'), L('проверить хаб', 'check the hub'), 'hub', function () { A.hubCheck(function (ok) { TV.toast(ok ? L('Хаб на связи', 'Hub connected') : L('Хаб не отвечает', 'The hub is not answering')); self.paint(); }); });
      row(L('Новогодний режим', 'Christmas mode'), A.NY_MODES[A.nyMode()], 'nymode', function (b) { TV.store.set('nymode', A.NY_NEXT[A.nyMode()]); b.querySelector('.tv-btn-note').textContent = A.NY_MODES[A.nyMode()]; });
      row(L('Снег', 'Snow'), A.snowOn() ? L('идёт', 'falling') : L('выключен', 'off'), 'snow', function (b) { TV.store.set('snow', !A.snowOn()); b.querySelector('.tv-btn-note').textContent = A.snowOn() ? L('идёт', 'falling') : L('выключен', 'off'); });
      row(L('Язык', 'Language'), A.EN ? 'English' : 'Русский', 'lang', function () { TV.setLang(A.EN ? 'ru' : 'en'); });
      row(L('Сыгранные темы', 'Played themes'), L('забыть', 'forget'), 'used', function () { TV.store.remove('used'); TV.toast(L('Все темы снова свежие', 'All themes are fresh again')); });
      row(L('Статистика', 'Statistics'), L('сбросить', 'reset'), 'reset', function () {
        TV.dialog({ title: L('Сбросить статистику?', 'Reset the statistics?'), buttons: [{ label: L('Отмена', 'Cancel'), primary: true }, { label: L('Сбросить', 'Reset'), onPick: function () { A.resetStats(); TV.refresh(); } }] });
      });
      var side = el('div', 'tv-col sv-prefs-side', null, wrap);
      var st = el('div', 'tv-stats', null, side);
      function stat(v, l) { el('div', 'tv-stat', [el('div', 'tv-stat-value', v), el('div', 'tv-stat-label', l)], st); }
      stat(String(A.stats.games), L('игр сыграно', 'games played'));
      stat(String(A.stats.right), L('верных ответов', 'right answers'));
      if (A.stats.best) { el('div', 'tv-text sv-record', L('Рекорд: ', 'Record: ') + A.stats.best.name + ' — ' + S.fmt(A.stats.best.score) + (A.stats.best.day ? ' (' + A.stats.best.day + ')' : ''), side); }
      this.info = el('div', 'tv-small sv-prefs-info', null, side);
      this.paint();
    },
    paint: function () {
      if (!this.info) { return; }
      TV.clear(this.info);
      el('div', 'nowrap', L('Хаб: ', 'Hub: ') + (A.hubHost() || '—') + (A.hub.code ? L(' · комната ', ' · room ') + A.hub.code : '') + ' — ' + A.hubLabel().toLowerCase(), this.info);
      var lines = [];
      var nyc = 0;
      for (var q = 0; q < A.sets.bundled.themes.length; q++) { if (A.sets.bundled.themes[q].ny) { nyc++; } }
      lines.push(L('Наши темы: ', 'Our themes: ') + (A.sets.bundled.themes.length - nyc) + ' + ' + nyc + L(' новогодних', ' Christmas'));
      for (var i = 0; i < A.PACKS.length; i++) {
        var s = A.sets[A.PACKS[i].key];
        lines.push(A.PACKS[i].title + ': ' + (s ? (A.PACKS[i].key === 'siq' ? s.packages.length + ' ' + S.plural(s.packages.length, L('пакет', 'package'), L('пакета', 'packages'), L('пакетов', 'packages')) : s.themes.length + L(' тем', ' themes')) + (A.setSource[A.PACKS[i].key] === 'cache' ? L(' (из памяти)', ' (from memory)') : '') : L('нет', 'none')));
      }
      for (var j = 0; j < lines.length; j++) { el('div', null, lines[j], this.info); }
    },
    onHub: function () { this.paint(); },
    onData: function () { this.paint(); }
  });

  /* ========================================================= option rows */
  var OPTS = {
    length: { label: L('Длина игры', 'Game length'), list: ['short', 'normal', 'long'], fmt: function (v) { return v === 'short' ? L('1 раунд · 5 тем', '1 round · 5 themes') : v === 'normal' ? L('2 раунда · 6 тем', '2 rounds · 6 themes') : L('3 раунда · 6 тем', '3 rounds · 6 themes'); } },
    specials: { label: L('Кот в мешке и аукцион', 'Cat in the bag and auction'), list: [true, false], fmt: function (v) { return v ? L('есть', 'on') : L('нет', 'none'); } },
    final: { label: L('Финал', 'Final'), list: [true, false], fmt: function (v) { return v ? L('есть', 'on') : L('нет', 'none'); } },
    buzzSec: { label: L('Время, чтобы нажать', 'Time to press'), list: [5, 7, 10, 15], fmt: function (v) { return v + L(' секунд', ' seconds'); } },
    answerSec: { label: L('Время на ответ', 'Time to answer'), list: [10, 20, 30], fmt: function (v) { return v + L(' секунд', ' seconds'); } },
    early: { label: L('Нажал раньше сигнала', 'Pressed before the signal'), list: ['penalty', 'block'], fmt: function (v) { return v === 'penalty' ? L('пауза 1 секунда', '1 second pause') : L('кнопка закрыта', 'button closed'); } },
    signal: { label: L('Сигнал «можно жать»', 'The buzzer signal'), list: ['auto', 'host'], fmt: function (v) { return v === 'auto' ? L('сам, после чтения', 'automatic, after reading') : L('ведущий, кнопкой OK', 'the host, with OK'); } },
    pickPhone: { label: L('Выбор вопроса', 'Picking a question'), list: [true, false], fmt: function (v) { return v ? L('с телефона или пультом', 'phone or remote') : L('только пультом', 'remote only'); } }
  };
  function optRow(key, parent, id, autofocus) {
    var o = OPTS[key], b = btn('', null, 'tv-btn--wide tv-btn--left sv-opt', id || key, autofocus);
    b.textContent = o.label;
    var note = el('span', 'tv-btn-note', o.fmt(A.prefs.cfg[key]), b);
    b.addEventListener('click', function () {
      A.prefs.cfg[key] = cycle(o.list, A.prefs.cfg[key]);
      A.savePrefs();
      note.textContent = o.fmt(A.prefs.cfg[key]);
    });
    parent.appendChild(b);
    return b;
  }
  function sourcesText() { return A.isFestive() ? L('Новогодние + ', 'Christmas + ') + A.sourcesLine().toLowerCase() : A.sourcesLine(); }
  function sourcesRow(parent) {
    var b = btn('', function () { TV.go('sources'); }, 'tv-btn--wide tv-btn--left sv-opt', 'sources');
    b.textContent = L('Вопросы', 'Questions');
    el('span', 'tv-btn-note sv-note-clip', sourcesText(), b);
    parent.appendChild(b);
  }
  /* screens are not re-rendered when shown again: refresh the option notes */
  function paintOptions(root) {
    var n = root.querySelector('[data-id="sources"] .tv-btn-note');
    if (n) { n.textContent = sourcesText(); }
    for (var k in OPTS) {
      if (!OPTS.hasOwnProperty(k)) { continue; }
      var m = root.querySelector('[data-id="' + k + '"] .tv-btn-note');
      if (m) { m.textContent = OPTS[k].fmt(A.prefs.cfg[k]); }
    }
  }

  /* =================================================================== lobby */
  function lobbyPlayer(p, idx) {
    var host = p.id === A.lobbyHost, t = el('div', 'tv-chip sv-pchip' + (host ? ' is-host' : '') + (p.online === false ? ' is-offline' : ''));
    A.focusable(t, 'pl-' + p.id);
    t.style.setProperty('--c', host ? '#ffcc33' : S.COLORS[idx % S.COLORS.length]);
    el('span', 'sv-pchip-dot', host ? '★' : '', t);
    el('span', 'sv-pchip-name', p.name, t);
    if (host) { el('span', 'sv-pchip-role', L('ведущий', 'host'), t); }
    t.addEventListener('click', function () {
      TV.dialog({ title: p.name, text: host ? L('Это ведущий: на его телефоне ответы и кнопки «Верно / Неверно». Он не играет.', 'This is the host: their phone shows the answers and Right / Wrong buttons. The host does not play.') : L('Ведущий видит ответы на своём телефоне и судит. Сам он не играет.', 'The host sees the answers on their phone and judges. The host does not play.'),
        buttons: [{ label: host ? L('Сделать игроком', 'Make a player') : L('Сделать ведущим', 'Make the host'), primary: true, onPick: function () { A.setLobbyHost(host ? null : p.id); } },
          { label: L('Удалить из игры', 'Remove from the game'), onPick: function () { A.dropPlayer(p.id, true); TV.toast(p.name + L(' удалён(а)', ' removed')); } },
          { label: L('Отмена', 'Cancel') }] });
    });
    return t;
  }
  A.screen('lobby', {
    render: function (root) {
      var self = this;
      root.classList.add('sv-lobby');
      var ui = TV.layout(root, { sub: A.isFestive() ? L('Новогодняя игра', 'Christmas game') : L('Сбор игроков', 'Lobby'), right: A.hubChip(),
        hints: [['◀ ▶ ▲ ▼', L('выбор', 'move')], ['OK', L('изменить', 'change')], [L('OK на игроке', 'OK on a player'), L('ведущий / удалить', 'host / remove')], [L('Назад', 'Back'), L('выход', 'exit')]] });
      if (A.isFestive()) { A.inlineFlake(ui.title); }
      var wrap = el('div', 'sv-lobby-wrap', null, ui.body);
      var qr = el('div', 'sv-qr', null, wrap);
      this.qr = el('div', 'sv-qr-img', null, qr);
      el('div', 'tv-eyebrow', L('Код комнаты', 'Room code'), qr);
      this.code = el('div', 'sv-qr-code', '', qr);
      this.url = el('div', 'sv-qr-url', '', qr);
      var right = el('div', 'sv-lobby-right', null, wrap);
      var head = el('div', 'sv-lobby-head', null, right);
      this.count = el('h2', 'tv-h2', '', head);
      el('span', 'tv-lead sv-lobby-sub', L('от 2 до 8 игроков — или команд, по телефону на команду', '2 to 8 players — or teams, one phone per team'), head);
      this.list = el('div', 'tv-chips sv-plist', null, right);
      this.tip = el('div', 'sv-tip', null, right);
      var opts = el('div', 'sv-opts', null, right);
      var c1 = el('div', 'tv-col sv-opt-col', null, opts), c2 = el('div', 'tv-col sv-opt-col', null, opts);
      optRow('length', c1);
      sourcesRow(c1);
      /* 1.0.1: who hosts — the remote picks here, the phones have their own buttons */
      this.hostBtn = btn('', function () { if (A.role) { A.role.dialog({ noneLabel: L('Без ведущего (судит пульт)', 'No host (the remote judges)') }); } }, 'tv-btn--wide tv-btn--left sv-opt', 'host');
      this.hostBtn.textContent = L('Ведущий', 'Host');
      this.hostNote = el('span', 'tv-btn-note sv-note-clip', '', this.hostBtn);
      c1.appendChild(this.hostBtn);
      var rb = btn('', function () { TV.go('rules', { mode: 'phones' }); }, 'tv-btn--wide tv-btn--left sv-opt', 'rules');
      rb.textContent = L('Правила', 'Rules');
      el('span', 'tv-btn-note', L('время, кнопки, финал', 'time, buzzers, final'), rb);
      c2.appendChild(rb);
      this.start = btn(L('Начать игру', 'Start the game'), function () { self.go(); }, 'tv-btn--primary tv-btn--wide sv-start', 'start', true);
      c2.appendChild(this.start);
      this.paint();
    },
    go: function () {
      if (!A.phonesUsable()) { needHub(function () {}); return; }
      A.startGame('phones');
    },
    paint: function () {
      var c = TV.current();
      if (!c || c.name !== 'lobby') { return; }
      A.paintHubChips(c.root);
      if (A.hub.joinUrl && this.qrUrl !== A.hub.joinUrl) {
        this.qrUrl = A.hub.joinUrl;
        TV.clear(this.qr);
        this.qr.appendChild(Party.qr(A.hub.joinUrl, 340, { margin: 2 }));
      }
      this.code.textContent = A.hub.code || '····';
      this.url.textContent = A.hub.joinUrl ? L('или открой ', 'or open ') + A.hubHost() : L('Подключаемся к хабу…', 'Connecting to the hub…');
      var list = A.roomPlayers(), focusedId = TV.focused() ? TV.focused().getAttribute('data-id') : null, i, np = 0, sig = A.lobbyHost + ';';
      for (i = 0; i < list.length; i++) { sig += list[i].id + ':' + list[i].name + ';'; if (list[i].id !== A.lobbyHost) { np++; } }
      if (sig !== this.sig) {
        /* rebuilt only when somebody joins/leaves/renames or the host changes: focus and tags survive presence blips */
        this.sig = sig;
        TV.clear(this.list);
        for (i = 0; i < list.length; i++) { this.list.appendChild(lobbyPlayer(list[i], i)); }
        if (!list.length) { el('div', 'tv-lead sv-empty', L('Наведите камеру телефона на QR-код или откройте адрес и введите код.', 'Point a phone camera at the QR code, or open the address and type the code.'), this.list); }
      }
      for (i = 0; i < list.length; i++) {
        var chip = this.list.querySelector('[data-id="pl-' + list[i].id + '"]');
        if (chip) { chip.classList.toggle('is-offline', list[i].online === false); }
      }
      this.count.textContent = L('Игроки · ', 'Players · ') + np;
      var host = A.lobbyHost && A.hub.room && A.hub.room.player(A.lobbyHost);
      this.hostNote.textContent = host ? host.name + (host.online === false ? L(' · нет связи', ' · offline') : '') : L('нет — судит пульт', 'none — the remote judges');
      TV.clear(this.tip);
      /* party.js badge: «★ Ведущий: Аня», a request or an offer from the phones while it is in progress */
      if (A.role) { if (!this.badge) { this.badge = A.role.badge(); this.badge.classList.add('sv-host-badge'); } this.tip.appendChild(this.badge); }
      this.tip.appendChild(document.createTextNode(host ? L(' На его телефоне вопросы с ответами и кнопки «Верно / Неверно».', ' Their phone shows the questions with answers and Right / Wrong buttons.') : L(' Стать ведущим можно с телефона или здесь: OK на игроке.', ' Become the host on a phone, or here: OK on a player.')));
      if (np > S.MAX_PLAYERS) { el('span', 'tv-bad', L(' Игроков больше ', ' More than ') + S.MAX_PLAYERS + L(' — удалите лишних.', ' players — remove the extra ones.'), this.tip); }
      this.start.classList.toggle('is-dim', np < S.MIN_PLAYERS);
      var f = TV.focused();
      if (focusedId && (!f || !document.body.contains(f))) { if (!TV.focus('[data-id="' + focusedId + '"]', true)) { TV.focus('[data-id="start"]', true); } }
    },
    onShow: function (root) { if (A.G && !A.inGame) { A.G = null; } A.look('lobby'); A.roleOpen(true); this.sig = null; paintOptions(root); this.paint(); },
    onHub: function () { this.paint(); },
    onState: function () { this.paint(); },
    onData: function () { TV.refresh(); }
  });

  /* ===================================================== setup (no phones) */
  A.screen('setup', {
    render: function (root) {
      var ui = TV.layout(root, { sub: A.isFestive() ? L('Новогодняя игра без телефонов', 'Christmas game without phones') : L('Игра без телефонов', 'Game without phones'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'move')], ['OK', L('изменить', 'change')], [L('Назад', 'Back'), L('назад', 'back')]] });
      if (A.isFestive()) { A.inlineFlake(ui.title); }
      var wrap = el('div', 'sv-setup', null, ui.body);
      var left = el('div', 'sv-setup-left', null, wrap);
      el('h2', 'tv-h2', L('Команды', 'Teams'), left);
      el('p', 'tv-lead', L('Ведущий читает вопросы и держит пульт. Знаешь ответ — поднимай руку, ведущий отмечает, кто первый.', 'The host reads the questions and holds the remote. Know the answer? Raise your hand — the host marks who was first.'), left);
      var teams = el('div', 'sv-teams', null, left);
      for (var i = 0; i < A.prefs.teams; i++) {
        var t = el('div', 'sv-team', null, teams);
        t.style.setProperty('--c', S.COLORS[i]);
        el('span', 'sv-team-num', String(i + 1), t);
        el('span', 'sv-team-name', S.TEAM_NAMES[i], t);
      }
      var row = el('div', 'tv-row sv-team-btns', null, left);
      row.appendChild(btn(L('− команда', '− team'), function () { if (A.prefs.teams > 2) { A.prefs.teams--; A.savePrefs(); TV.refresh(); } }, 'tv-btn--small' + (A.prefs.teams <= 2 ? ' is-dim' : ''), 'tminus'));
      row.appendChild(btn(L('+ команда', '+ team'), function () { if (A.prefs.teams < 8) { A.prefs.teams++; A.savePrefs(); TV.refresh(); } }, 'tv-btn--small' + (A.prefs.teams >= 8 ? ' is-dim' : ''), 'tplus'));
      var col = el('div', 'tv-col sv-setup-right', null, wrap);
      optRow('length', col);
      sourcesRow(col);
      var rb = btn('', function () { TV.go('rules', { mode: 'remote' }); }, 'tv-btn--wide tv-btn--left sv-opt', 'rules');
      rb.textContent = L('Правила', 'Rules');
      el('span', 'tv-btn-note', L('финал, сюрпризы', 'final, surprises'), rb);
      col.appendChild(rb);
      col.appendChild(btn(L('Начать игру', 'Start the game'), function () { A.startGame('remote'); }, 'tv-btn--primary tv-btn--wide sv-start', 'start', true));
    },
    onShow: function (root) { if (A.G && !A.inGame) { A.G = null; } paintOptions(root); }
  });

  /* =================================================================== rules */
  A.screen('rules', {
    render: function (root, params) {
      var ui = TV.layout(root, { sub: L('Правила', 'Rules'), hints: [['▲ ▼', L('выбор', 'move')], ['OK', L('изменить', 'change')], [L('Назад', 'Back'), L('готово', 'done')]] });
      var wrap = el('div', 'sv-rules', null, ui.body);
      var c1 = el('div', 'tv-col sv-opt-col', null, wrap), c2 = el('div', 'tv-col sv-opt-col', null, wrap);
      optRow('specials', c1, null, true);
      optRow('final', c1);
      optRow('answerSec', c1);
      if (params && params.mode === 'phones') {
        optRow('buzzSec', c2);
        optRow('early', c2);
        optRow('signal', c2);
        optRow('pickPhone', c2);
      }
      c1.appendChild(btn(L('Готово', 'Done'), function () { TV.back(); }, 'tv-btn--primary tv-btn--wide', 'done'));
    }
  });

  /* ================================================================= sources */
  A.screen('sources', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { sub: L('Вопросы', 'Questions'), hints: [['▲ ▼', L('выбор', 'move')], ['OK', L('включить / выключить', 'on / off')], [L('Назад', 'Back'), L('готово', 'done')]] });
      var fest = A.isFestive();
      el('p', 'tv-lead sv-src-lead', fest ? L('В новогодней игре сначала идут праздничные темы, а наборы ниже их дополняют.', 'A Christmas game plays the festive themes first; the sets below add to them.') : L('Отметьте, откуда брать темы. Пакет SIGame играется целиком, как его задумал автор.', 'Choose where the themes come from. A SIGame package is played whole, as its author made it.'), ui.body);
      var list = el('div', 'tv-col sv-src tv-scroll', null, ui.body);
      function tile(id, title, sub, on, avail, fn, auto) {
        var t = el('div', 'tv-tile tv-tile--row sv-src-tile' + (on ? ' is-on' : '') + (avail ? '' : ' is-na'), null, list);
        A.focusable(t, id, auto);
        el('div', 'sv-check', on ? '✓' : '', t);
        var c = el('div', 'sv-tile-col', null, t);
        el('div', 'tv-tile-title', title, c);
        el('div', 'tv-tile-sub', sub, c);
        t.addEventListener('click', function () { if (!avail) { TV.toast(L('Этого набора нет на хабе', 'This set is not on the hub')); return; } fn(); A.savePrefs(); TV.refresh(); });
        return t;
      }
      var pr = A.prefs, pkgOn = !!A.findPackage(pr.pkg) && !fest;
      function toggle(key) {
        pr.pkg = '';
        var i = pr.sources.indexOf(key);
        if (i >= 0) { if (pr.sources.length > 1) { pr.sources.splice(i, 1); } else { TV.toast(L('Нужен хотя бы один набор', 'At least one set is needed')); } }
        else { pr.sources.push(key); }
      }
      var b = A.sets.bundled;
      var nb = 0;
      for (var q = 0; q < b.themes.length; q++) { if (!b.themes[q].ny || fest) { nb++; } }
      tile('src-bundled', L('Наши темы', 'Our themes'), nb + L(' тем · кино, мультики, наука, география, слова и ещё много всего', ' themes · films, cartoons, science, geography, words and much more'), !pkgOn && pr.sources.indexOf('bundled') >= 0, true, function () { toggle('bundled'); }, true);
      var keys = ['wikidata', 'chgk'];
      for (var i = 0; i < keys.length; i++) {
        (function (key) {
          var P = null, s = A.sets[key];
          for (var j = 0; j < A.PACKS.length; j++) { if (A.PACKS[j].key === key) { P = A.PACKS[j]; } }
          if (!P) { return; }               /* the ЧГК base is not offered in English */
          tile('src-' + key, P.title, s ? s.themes.length + L(' тем · ', ' themes · ') + P.about : L('Нет на хабе. ', 'Not on the hub. ') + P.about, !pkgOn && !!s && pr.sources.indexOf(key) >= 0, !!s, function () { toggle(key); });
        })(keys[i]);
      }
      var siq = A.sets.siq;
      if (siq && siq.packages.length && !fest) {
        el('div', 'tv-eyebrow sv-src-eyebrow', L('Пакеты SIGame с домашнего сервера', 'SIGame packages from the home server'), list);
        for (var k = 0; k < siq.packages.length && k < 30; k++) {
          (function (p) {
            var nt = 0;
            for (var r = 0; r < p.rounds.length; r++) { nt += p.rounds[r].themes.length; }
            tile('pkg-' + k, p.title, p.rounds.length + ' ' + S.plural(p.rounds.length, L('раунд', 'round'), L('раунда', 'rounds'), L('раундов', 'rounds')) + ' · ' + nt + L(' тем', ' themes') + (p.finals.length ? L(' · финал', ' · final') : '') +
              (p.author ? ' · ' + p.author : '') + (p.skipped ? L(' · без ', ' · without ') + p.skipped + L(' вопр. с картинками/звуком', ' picture/sound questions') : ''), pr.pkg === p.id, true,
              function () { pr.pkg = pr.pkg === p.id ? '' : p.id; });
          })(siq.packages[k]);
        }
      } else if (!fest) {
        el('div', 'tv-small sv-src-note', L('Пакеты SIGame (.siq) появятся здесь, если положить их в папку на домашнем сервере — см. NOTES.md.', 'SIGame packages (.siq) appear here when you put them into the folder on the home server — see NOTES.md.'), list);
      }
      void self;
    },
    onData: function () { TV.refresh(); }
  });

  /* ================================================================== result */
  A.screen('result', {
    render: function (root) {
      var g = A.G;
      root.classList.add('sv-result');
      var ui = TV.layout(root, { sub: L('Итоги', 'Results'), hints: [['◀ ▶', L('выбор', 'move')], ['OK', L('выбрать', 'choose')], [L('Назад', 'Back'), L('в меню', 'menu')]] });
      if (!g) { return; }
      if (g.cfg.festive) { A.inlineFlake(ui.title); }
      var st = S.standings(g), wrap = el('div', 'sv-res', null, ui.body);
      var pod = el('div', 'sv-podium', null, wrap);
      var order = [1, 0, 2];
      for (var i = 0; i < order.length; i++) {
        var pid = st[order[i]];
        if (!pid) { continue; }
        var p = g.P[pid], col = el('div', 'sv-pod sv-pod--' + (order[i] + 1) + ' tv-anim-rise', null, pod);
        col.style.setProperty('--c', p.color);
        el('div', 'sv-pod-name', p.name, col);
        el('div', 'sv-pod-score' + (p.score < 0 ? ' is-neg' : ''), S.fmt(p.score), col);
        el('div', 'sv-pod-block', String(order[i] + 1), col);
      }
      var side = el('div', 'sv-res-side', null, wrap);
      el('div', 'tv-eyebrow', g.cfg.festive ? L('С Новым годом!', 'Happy holidays!') : L('Победитель', 'Winner'), side);
      el('h1', 'sv-res-title', st.length ? g.P[st[0]].name : '—', side);
      if (g.record) { el('div', 'sv-res-record', L('Новый рекорд!', 'New record!'), side); }
      var rest = el('div', 'sv-res-list', null, side);
      for (var j = 3; j < st.length; j++) {
        var q = g.P[st[j]], r = el('div', 'sv-stand', null, rest);
        r.style.setProperty('--c', q.color);
        el('span', 'sv-stand-place', String(j + 1), r);
        el('span', 'sv-stand-name', q.name, r);
        el('span', 'sv-stand-score' + (q.score < 0 ? ' is-neg' : ''), S.fmt(q.score), r);
      }
      var tot = 0, wr = 0;
      for (var k = 0; k < st.length; k++) { tot += g.P[st[k]].right; wr += g.P[st[k]].wrong; }
      var stats = el('div', 'tv-stats', null, side);
      el('div', 'tv-stat', [el('div', 'tv-stat-value', String(tot)), el('div', 'tv-stat-label', S.plural(tot, L('верный ответ', 'right answer'), L('верных ответа', 'right answers'), L('верных ответов', 'right answers')))], stats);
      el('div', 'tv-stat', [el('div', 'tv-stat-value', String(wr)), el('div', 'tv-stat-label', S.plural(wr, L('ошибка', 'mistake'), L('ошибки', 'mistakes'), L('ошибок', 'mistakes')))], stats);
      el('div', 'tv-stat', [el('div', 'tv-stat-value', A.stats.best ? S.fmt(A.stats.best.score) : '—'), el('div', 'tv-stat-label', L('рекорд', 'record'))], stats);
      var row = el('div', 'tv-row sv-res-btns', null, side);
      var mode = g.cfg.mode, fest = g.cfg.festive;
      row.appendChild(btn(L('Ещё игру', 'Play again'), function () {
        A.inGame = false; A.G = null; A.festiveSetup = fest;
        A.syncPhones();
        TV.home(); TV.go(mode === 'phones' ? 'lobby' : 'setup');
      }, 'tv-btn--primary', 'again', true));
      row.appendChild(btn(L('В меню', 'Menu'), function () { A.inGame = false; A.G = null; A.syncPhones(); TV.home(); }, '', 'menu'));
      /* 1.0.1: a phone game — both choices on the phones too; the first to get a majority wins */
      if (mode === 'phones' && A.hub.room) {
        var nv = A.hub.room.voteButtons([row.children[0], row.children[1]], { key: 'res' + A.NONCE });
        if (nv) { el('div', 'sv-vote', [nv.badge()], side); }
      }
    },
    onKey: function (key) {
      if (key === TV.KEY.BACK) { A.inGame = false; A.G = null; A.syncPhones(); TV.home(); return true; }
      return false;
    }
  });
})(SV);
