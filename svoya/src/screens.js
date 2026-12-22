/* «Своя игра» — menus: home, how to play, settings, lobby (phones), setup (remote only), rules, question sets, result. */
(function (A) {
  'use strict';
  var S = Svoya, el = A.el;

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
    var where = g.phase === 'final' ? 'финал' : (g.rounds[g.round] ? g.rounds[g.round].name.toLowerCase() : '');
    return where + ' · ' + n + ' ' + S.plural(n, 'игрок', 'игрока', 'игроков') + (g.cfg.mode === 'remote' ? ' · без телефонов' : '');
  }

  A.screen('home', {
    render: function (root) {
      var self = this;
      root.classList.add('sv-home');
      var ui = TV.layout(root, { right: A.hubChip(), hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'открыть'], ['Назад', 'выход']] });
      var wrap = el('div', 'sv-home-wrap', null, ui.body);
      var hero = el('div', 'sv-hero', null, wrap);
      A.art('sv-hero-art', A.ART.board, hero);
      el('h1', 'sv-hero-title', [el('span', null, 'Своя '), el('span', 'sv-gold', 'игра')], hero);
      el('p', 'sv-hero-lead', 'Табло, темы и цены, кнопки на телефонах. Кто первый нажал — тот и отвечает!', hero);
      var links = el('div', 'tv-row sv-home-links', null, hero);
      links.appendChild(btn('Как играть', function () { TV.go('how'); }, '', 'how'));
      links.appendChild(btn('Настройки', function () { TV.go('prefs'); }, '', 'prefs'));

      var col = el('div', 'sv-home-tiles', null, wrap);
      var saved = A.savedGame();
      this.ny = A.nyVisible();
      if (saved) {
        col.appendChild(modeTile('resume', A.ART.board, 'Продолжить игру', resumeLine(saved), function () { resume(saved); }, true, 'sv-tile--resume'));
      }
      if (this.ny) {
        var ny = modeTile('ny', A.ART.flake, 'Новогодняя игра', 'Праздничные темы и финал — сюрприз!', function () { openGame('phones', true); }, !saved, 'sv-tile--ny');
        var snow = el('div', 'ny-tile-snow', null, ny);
        snow.innerHTML = A.snowHtml(14, 'ny-tflake', true);
        col.appendChild(ny);
      }
      col.appendChild(modeTile('phones', A.ART.buzzer, 'С телефонами', 'Телефон — твоя кнопка. Можно назначить ведущего с ответами на телефоне', function () { openGame('phones', false); }, !saved && !this.ny));
      col.appendChild(modeTile('remote', A.ART.remote, 'Без телефонов', 'Ведущий с пультом, команды поднимают руку', function () { openGame('remote', false); }, false));
      this.warn = el('div', 'sv-home-warn', null, col);
      self.paint();
    },
    paint: function () {
      var c = TV.current();
      if (c && c.name === 'home') { A.paintHubChips(c.root); }
      if (!this.warn) { return; }
      this.warn.textContent = A.hub.state === 'off' || (A.hub.state === 'on' && !A.phonesUsable() && A.hub.link === 'offline') ?
        'Хаб ' + A.hubHost() + ' не отвечает — без телефонов играть можно, с телефонами — когда хаб появится.' : '';
    },
    onShow: function () { if (A.nyVisible() !== this.ny || (!!A.savedGame()) !== !!TV.current().root.querySelector('[data-id="resume"]')) { TV.refresh(); return; } this.paint(); },
    onHub: function () { this.paint(); }
  });

  function needHub(then) {
    if (A.phonesUsable()) { then(); return; }
    TV.dialog({
      title: 'Нужны телефоны', text: 'Хаб ' + A.hubHost() + ' не отвечает — проверьте, что он запущен и телевизор в той же сети. Без телефонов можно играть с ведущим и пультом.',
      buttons: [
        { label: 'Проверить ещё раз', primary: true, onPick: function () { A.hubCheck(function (ok) { TV.toast(ok ? 'Хаб на связи' : 'Хаб не отвечает'); if (ok) { setTimeout(function () { if (A.phonesUsable()) { then(); } }, 600); } }); } },
        { label: 'Без телефонов', onPick: function () { openGame('remote', A.festiveSetup); } },
        { label: 'Закрыть' }
      ]
    });
  }
  function openGame(mode, festive) {
    var go = function () {
      A.festiveSetup = !!festive;
      if (mode === 'phones') { needHub(function () { TV.go('lobby'); }); } else { TV.go('setup'); }
    };
    if (A.savedGame()) {
      TV.dialog({ title: 'Начать новую игру?', text: 'Сохранённая игра будет удалена.',
        buttons: [{ label: 'Отмена', primary: true }, { label: 'Новая игра', onPick: function () { TV.store.remove('game'); go(); } }] });
      return;
    }
    go();
  }
  function resume(saved) {
    if (saved.mode === 'phones') {
      needHub(function () {
        if (saved.code !== A.hub.code) {
          TV.store.remove('game');
          TV.dialog({ title: 'Комната закрылась', text: 'Хаб создал новую комнату — игрокам нужно войти заново. Начните новую игру.', buttons: [{ label: 'Понятно', primary: true, onPick: function () { TV.refresh(); } }] });
          return;
        }
        A.resumeGame(saved);
      });
    } else { A.resumeGame(saved); }
  }

  /* ===================================================================== how */
  A.screen('how', {
    render: function (root) {
      var ok = btn('Понятно', function () { TV.back(); }, 'tv-btn--primary tv-btn--small', 'ok', true);
      var ui = TV.layout(root, { sub: 'Как играть', right: ok, hints: [['OK', 'понятно'], ['Назад', 'назад']] });
      var grid = el('div', 'sv-how tv-stagger', null, ui.body);
      function card(n, title, text) {
        var c = el('div', 'sv-how-card', null, grid);
        el('div', 'sv-how-num', String(n), c);
        el('div', 'sv-how-title', title, c);
        el('div', 'sv-how-text', text, c);
      }
      card(1, 'Табло', 'Шесть тем, в каждой пять вопросов от 100 до 500. Кто ответил верно — выбирает следующий вопрос.');
      card(2, 'Кнопка', 'Ведущий читает вопрос. После сигнала жми кнопку на телефоне. Нажал раньше — пауза 1 секунда.');
      card(3, 'Ответ', 'Первый нажавший отвечает вслух. Верно — плюс цена вопроса, неверно — минус. Счёт может уйти в минус!');
      card(4, 'Сюрпризы', '«Кот в мешке» — вопрос отдаёшь другому. «Аукцион» — торгуйтесь, кто ответит. Во втором раунде цены вдвое выше.');
      card(5, 'Финал', 'Играют все с плюсом. Убираете темы, ставите от 1 до всего счёта и пишете ответ на телефоне.');
      card(6, 'Ведущий', 'Судит пультом: B — верно, A — неверно, C — показать ответ. Или с телефона: ответы видит только он.');
    }
  });

  /* =================================================================== prefs */
  A.screen('prefs', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { sub: 'Настройки', hints: [['▲ ▼', 'выбор'], ['OK', 'изменить'], ['Назад', 'назад']] });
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
      row('Звук', TV.sound() ? 'включён' : 'выключен', 'sound', function (b) { TV.sound(!TV.sound()); b.querySelector('.tv-btn-note').textContent = TV.sound() ? 'включён' : 'выключен'; }, true);
      row('Телефоны', 'проверить хаб', 'hub', function () { A.hubCheck(function (ok) { TV.toast(ok ? 'Хаб на связи' : 'Хаб не отвечает'); self.paint(); }); });
      row('Новогодний режим', A.NY_MODES[A.nyMode()], 'nymode', function (b) { TV.store.set('nymode', A.NY_NEXT[A.nyMode()]); b.querySelector('.tv-btn-note').textContent = A.NY_MODES[A.nyMode()]; });
      row('Снег', A.snowOn() ? 'идёт' : 'выключен', 'snow', function (b) { TV.store.set('snow', !A.snowOn()); b.querySelector('.tv-btn-note').textContent = A.snowOn() ? 'идёт' : 'выключен'; });
      row('Сыгранные темы', 'забыть', 'used', function () { TV.store.remove('used'); TV.toast('Все темы снова свежие'); });
      row('Статистика', 'сбросить', 'reset', function () {
        TV.dialog({ title: 'Сбросить статистику?', buttons: [{ label: 'Отмена', primary: true }, { label: 'Сбросить', onPick: function () { A.resetStats(); TV.refresh(); } }] });
      });
      var side = el('div', 'tv-col sv-prefs-side', null, wrap);
      var st = el('div', 'tv-stats', null, side);
      function stat(v, l) { el('div', 'tv-stat', [el('div', 'tv-stat-value', v), el('div', 'tv-stat-label', l)], st); }
      stat(String(A.stats.games), 'игр сыграно');
      stat(String(A.stats.right), 'верных ответов');
      if (A.stats.best) { el('div', 'tv-text sv-record', 'Рекорд: ' + A.stats.best.name + ' — ' + S.fmt(A.stats.best.score) + (A.stats.best.day ? ' (' + A.stats.best.day + ')' : ''), side); }
      this.info = el('div', 'tv-small sv-prefs-info', null, side);
      this.paint();
    },
    paint: function () {
      if (!this.info) { return; }
      TV.clear(this.info);
      el('div', 'nowrap', 'Хаб: ' + (A.hubHost() || '—') + (A.hub.code ? ' · комната ' + A.hub.code : '') + ' — ' + A.hubLabel().toLowerCase(), this.info);
      var lines = [];
      var nyc = 0;
      for (var q = 0; q < A.sets.bundled.themes.length; q++) { if (A.sets.bundled.themes[q].ny) { nyc++; } }
      lines.push('Наши темы: ' + (A.sets.bundled.themes.length - nyc) + ' + ' + nyc + ' новогодних');
      for (var i = 0; i < A.PACKS.length; i++) {
        var s = A.sets[A.PACKS[i].key];
        lines.push(A.PACKS[i].title + ': ' + (s ? (A.PACKS[i].key === 'siq' ? s.packages.length + ' ' + S.plural(s.packages.length, 'пакет', 'пакета', 'пакетов') : s.themes.length + ' тем') + (A.setSource[A.PACKS[i].key] === 'cache' ? ' (из памяти)' : '') : 'нет'));
      }
      for (var j = 0; j < lines.length; j++) { el('div', null, lines[j], this.info); }
    },
    onHub: function () { this.paint(); },
    onData: function () { this.paint(); }
  });

  /* ========================================================= option rows */
  var OPTS = {
    length: { label: 'Длина игры', list: ['short', 'normal', 'long'], fmt: function (v) { return v === 'short' ? '1 раунд · 5 тем' : v === 'normal' ? '2 раунда · 6 тем' : '3 раунда · 6 тем'; } },
    specials: { label: 'Кот в мешке и аукцион', list: [true, false], fmt: function (v) { return v ? 'есть' : 'нет'; } },
    final: { label: 'Финал', list: [true, false], fmt: function (v) { return v ? 'есть' : 'нет'; } },
    buzzSec: { label: 'Время, чтобы нажать', list: [5, 7, 10, 15], fmt: function (v) { return v + ' секунд'; } },
    answerSec: { label: 'Время на ответ', list: [10, 20, 30], fmt: function (v) { return v + ' секунд'; } },
    early: { label: 'Нажал раньше сигнала', list: ['penalty', 'block'], fmt: function (v) { return v === 'penalty' ? 'пауза 1 секунда' : 'кнопка закрыта'; } },
    signal: { label: 'Сигнал «можно жать»', list: ['auto', 'host'], fmt: function (v) { return v === 'auto' ? 'сам, после чтения' : 'ведущий, кнопкой OK'; } },
    pickPhone: { label: 'Выбор вопроса', list: [true, false], fmt: function (v) { return v ? 'с телефона или пультом' : 'только пультом'; } }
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
  function sourcesText() { return A.isFestive() ? 'Новогодние + ' + A.sourcesLine().toLowerCase() : A.sourcesLine(); }
  function sourcesRow(parent) {
    var b = btn('', function () { TV.go('sources'); }, 'tv-btn--wide tv-btn--left sv-opt', 'sources');
    b.textContent = 'Вопросы';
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
    if (host) { el('span', 'sv-pchip-role', 'ведущий', t); }
    t.addEventListener('click', function () {
      TV.dialog({ title: p.name, text: host ? 'Это ведущий: на его телефоне ответы и кнопки «Верно / Неверно». Он не играет.' : 'Ведущий видит ответы на своём телефоне и судит. Сам он не играет.',
        buttons: [{ label: host ? 'Сделать игроком' : 'Сделать ведущим', primary: true, onPick: function () { A.setLobbyHost(host ? null : p.id); } },
          { label: 'Удалить из игры', onPick: function () { A.dropPlayer(p.id, true); TV.toast(p.name + ' удалён(а)'); } },
          { label: 'Отмена' }] });
    });
    return t;
  }
  A.screen('lobby', {
    render: function (root) {
      var self = this;
      root.classList.add('sv-lobby');
      var ui = TV.layout(root, { sub: A.isFestive() ? 'Новогодняя игра' : 'Сбор игроков', right: A.hubChip(),
        hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'изменить'], ['OK на игроке', 'ведущий / удалить'], ['Назад', 'выход']] });
      if (A.isFestive()) { A.inlineFlake(ui.title); }
      var wrap = el('div', 'sv-lobby-wrap', null, ui.body);
      var qr = el('div', 'sv-qr', null, wrap);
      this.qr = el('div', 'sv-qr-img', null, qr);
      el('div', 'tv-eyebrow', 'Код комнаты', qr);
      this.code = el('div', 'sv-qr-code', '', qr);
      this.url = el('div', 'sv-qr-url', '', qr);
      var right = el('div', 'sv-lobby-right', null, wrap);
      var head = el('div', 'sv-lobby-head', null, right);
      this.count = el('h2', 'tv-h2', '', head);
      el('span', 'tv-lead sv-lobby-sub', 'от 2 до 8 игроков — или команд, по телефону на команду', head);
      this.list = el('div', 'tv-chips sv-plist', null, right);
      this.tip = el('div', 'sv-tip', null, right);
      var opts = el('div', 'sv-opts', null, right);
      var c1 = el('div', 'tv-col sv-opt-col', null, opts), c2 = el('div', 'tv-col sv-opt-col', null, opts);
      optRow('length', c1);
      sourcesRow(c1);
      var rb = btn('', function () { TV.go('rules', { mode: 'phones' }); }, 'tv-btn--wide tv-btn--left sv-opt', 'rules');
      rb.textContent = 'Правила';
      el('span', 'tv-btn-note', 'время, кнопки, финал', rb);
      c2.appendChild(rb);
      this.start = btn('Начать игру', function () { self.go(); }, 'tv-btn--primary tv-btn--wide sv-start', 'start', true);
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
      this.url.textContent = A.hub.joinUrl ? 'или открой ' + A.hubHost() : 'Подключаемся к хабу…';
      var list = A.roomPlayers(), focusedId = TV.focused() ? TV.focused().getAttribute('data-id') : null, i, np = 0, sig = A.lobbyHost + ';';
      for (i = 0; i < list.length; i++) { sig += list[i].id + ':' + list[i].name + ';'; if (list[i].id !== A.lobbyHost) { np++; } }
      if (sig !== this.sig) {
        /* rebuilt only when somebody joins/leaves/renames or the host changes: focus and tags survive presence blips */
        this.sig = sig;
        TV.clear(this.list);
        for (i = 0; i < list.length; i++) { this.list.appendChild(lobbyPlayer(list[i], i)); }
        if (!list.length) { el('div', 'tv-lead sv-empty', 'Наведите камеру телефона на QR-код или откройте адрес и введите код.', this.list); }
      }
      for (i = 0; i < list.length; i++) {
        var chip = this.list.querySelector('[data-id="pl-' + list[i].id + '"]');
        if (chip) { chip.classList.toggle('is-offline', list[i].online === false); }
      }
      this.count.textContent = 'Игроки · ' + np;
      var host = A.lobbyHost && A.hub.room && A.hub.room.player(A.lobbyHost);
      TV.clear(this.tip);
      el('b', null, host ? 'Ведущий: ' + host.name + '. ' : 'Ведущий по желанию: ', this.tip);
      this.tip.appendChild(document.createTextNode(host ? 'на его телефоне ответы и кнопки «Верно / Неверно».' : 'нажмите OK на игроке — его телефон покажет ответы, судить можно и пультом.'));
      if (np > S.MAX_PLAYERS) { el('span', 'tv-bad', ' Игроков больше ' + S.MAX_PLAYERS + ' — удалите лишних.', this.tip); }
      this.start.classList.toggle('is-dim', np < S.MIN_PLAYERS);
      var f = TV.focused();
      if (focusedId && (!f || !document.body.contains(f))) { if (!TV.focus('[data-id="' + focusedId + '"]', true)) { TV.focus('[data-id="start"]', true); } }
    },
    onShow: function (root) { if (A.G && !A.inGame) { A.G = null; } A.look('lobby'); this.sig = null; paintOptions(root); this.paint(); },
    onHub: function () { this.paint(); },
    onState: function () { this.paint(); },
    onData: function () { TV.refresh(); }
  });

  /* ===================================================== setup (no phones) */
  A.screen('setup', {
    render: function (root) {
      var ui = TV.layout(root, { sub: A.isFestive() ? 'Новогодняя игра без телефонов' : 'Игра без телефонов', hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'изменить'], ['Назад', 'назад']] });
      if (A.isFestive()) { A.inlineFlake(ui.title); }
      var wrap = el('div', 'sv-setup', null, ui.body);
      var left = el('div', 'sv-setup-left', null, wrap);
      el('h2', 'tv-h2', 'Команды', left);
      el('p', 'tv-lead', 'Ведущий читает вопросы и держит пульт. Знаешь ответ — поднимай руку, ведущий отмечает, кто первый.', left);
      var teams = el('div', 'sv-teams', null, left);
      for (var i = 0; i < A.prefs.teams; i++) {
        var t = el('div', 'sv-team', null, teams);
        t.style.setProperty('--c', S.COLORS[i]);
        el('span', 'sv-team-num', String(i + 1), t);
        el('span', 'sv-team-name', S.TEAM_NAMES[i], t);
      }
      var row = el('div', 'tv-row sv-team-btns', null, left);
      row.appendChild(btn('− команда', function () { if (A.prefs.teams > 2) { A.prefs.teams--; A.savePrefs(); TV.refresh(); } }, 'tv-btn--small' + (A.prefs.teams <= 2 ? ' is-dim' : ''), 'tminus'));
      row.appendChild(btn('+ команда', function () { if (A.prefs.teams < 8) { A.prefs.teams++; A.savePrefs(); TV.refresh(); } }, 'tv-btn--small' + (A.prefs.teams >= 8 ? ' is-dim' : ''), 'tplus'));
      var col = el('div', 'tv-col sv-setup-right', null, wrap);
      optRow('length', col);
      sourcesRow(col);
      var rb = btn('', function () { TV.go('rules', { mode: 'remote' }); }, 'tv-btn--wide tv-btn--left sv-opt', 'rules');
      rb.textContent = 'Правила';
      el('span', 'tv-btn-note', 'финал, сюрпризы', rb);
      col.appendChild(rb);
      col.appendChild(btn('Начать игру', function () { A.startGame('remote'); }, 'tv-btn--primary tv-btn--wide sv-start', 'start', true));
    },
    onShow: function (root) { if (A.G && !A.inGame) { A.G = null; } paintOptions(root); }
  });

  /* =================================================================== rules */
  A.screen('rules', {
    render: function (root, params) {
      var ui = TV.layout(root, { sub: 'Правила', hints: [['▲ ▼', 'выбор'], ['OK', 'изменить'], ['Назад', 'готово']] });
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
      c1.appendChild(btn('Готово', function () { TV.back(); }, 'tv-btn--primary tv-btn--wide', 'done'));
    }
  });

  /* ================================================================= sources */
  A.screen('sources', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { sub: 'Вопросы', hints: [['▲ ▼', 'выбор'], ['OK', 'включить / выключить'], ['Назад', 'готово']] });
      var fest = A.isFestive();
      el('p', 'tv-lead sv-src-lead', fest ? 'В новогодней игре сначала идут праздничные темы, а наборы ниже их дополняют.' : 'Отметьте, откуда брать темы. Пакет SIGame играется целиком, как его задумал автор.', ui.body);
      var list = el('div', 'tv-col sv-src tv-scroll', null, ui.body);
      function tile(id, title, sub, on, avail, fn, auto) {
        var t = el('div', 'tv-tile tv-tile--row sv-src-tile' + (on ? ' is-on' : '') + (avail ? '' : ' is-na'), null, list);
        A.focusable(t, id, auto);
        el('div', 'sv-check', on ? '✓' : '', t);
        var c = el('div', 'sv-tile-col', null, t);
        el('div', 'tv-tile-title', title, c);
        el('div', 'tv-tile-sub', sub, c);
        t.addEventListener('click', function () { if (!avail) { TV.toast('Этого набора нет на хабе'); return; } fn(); A.savePrefs(); TV.refresh(); });
        return t;
      }
      var pr = A.prefs, pkgOn = !!A.findPackage(pr.pkg) && !fest;
      function toggle(key) {
        pr.pkg = '';
        var i = pr.sources.indexOf(key);
        if (i >= 0) { if (pr.sources.length > 1) { pr.sources.splice(i, 1); } else { TV.toast('Нужен хотя бы один набор'); } }
        else { pr.sources.push(key); }
      }
      var b = A.sets.bundled;
      var nb = 0;
      for (var q = 0; q < b.themes.length; q++) { if (!b.themes[q].ny || fest) { nb++; } }
      tile('src-bundled', 'Наши темы', nb + ' тем · кино, мультики, наука, география, слова и ещё много всего', !pkgOn && pr.sources.indexOf('bundled') >= 0, true, function () { toggle('bundled'); }, true);
      var keys = ['wikidata', 'chgk'];
      for (var i = 0; i < keys.length; i++) {
        (function (key) {
          var P = null, s = A.sets[key];
          for (var j = 0; j < A.PACKS.length; j++) { if (A.PACKS[j].key === key) { P = A.PACKS[j]; } }
          tile('src-' + key, P.title, s ? s.themes.length + ' тем · ' + P.about : 'Нет на хабе. ' + P.about, !pkgOn && !!s && pr.sources.indexOf(key) >= 0, !!s, function () { toggle(key); });
        })(keys[i]);
      }
      var siq = A.sets.siq;
      if (siq && siq.packages.length && !fest) {
        el('div', 'tv-eyebrow sv-src-eyebrow', 'Пакеты SIGame с домашнего сервера', list);
        for (var k = 0; k < siq.packages.length && k < 30; k++) {
          (function (p) {
            var nt = 0;
            for (var r = 0; r < p.rounds.length; r++) { nt += p.rounds[r].themes.length; }
            tile('pkg-' + k, p.title, p.rounds.length + ' ' + S.plural(p.rounds.length, 'раунд', 'раунда', 'раундов') + ' · ' + nt + ' тем' + (p.finals.length ? ' · финал' : '') +
              (p.author ? ' · ' + p.author : '') + (p.skipped ? ' · без ' + p.skipped + ' вопр. с картинками/звуком' : ''), pr.pkg === p.id, true,
              function () { pr.pkg = pr.pkg === p.id ? '' : p.id; });
          })(siq.packages[k]);
        }
      } else if (!fest) {
        el('div', 'tv-small sv-src-note', 'Пакеты SIGame (.siq) появятся здесь, если положить их в папку на домашнем сервере — см. NOTES.md.', list);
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
      var ui = TV.layout(root, { sub: 'Итоги', hints: [['◀ ▶', 'выбор'], ['OK', 'выбрать'], ['Назад', 'в меню']] });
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
      el('div', 'tv-eyebrow', g.cfg.festive ? 'С Новым годом!' : 'Победитель', side);
      el('h1', 'sv-res-title', st.length ? g.P[st[0]].name : '—', side);
      if (g.record) { el('div', 'sv-res-record', 'Новый рекорд!', side); }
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
      el('div', 'tv-stat', [el('div', 'tv-stat-value', String(tot)), el('div', 'tv-stat-label', S.plural(tot, 'верный ответ', 'верных ответа', 'верных ответов'))], stats);
      el('div', 'tv-stat', [el('div', 'tv-stat-value', String(wr)), el('div', 'tv-stat-label', S.plural(wr, 'ошибка', 'ошибки', 'ошибок'))], stats);
      el('div', 'tv-stat', [el('div', 'tv-stat-value', A.stats.best ? S.fmt(A.stats.best.score) : '—'), el('div', 'tv-stat-label', 'рекорд')], stats);
      var row = el('div', 'tv-row sv-res-btns', null, side);
      var mode = g.cfg.mode, fest = g.cfg.festive;
      row.appendChild(btn('Ещё игру', function () {
        A.inGame = false; A.G = null; A.festiveSetup = fest;
        A.syncPhones();
        TV.home(); TV.go(mode === 'phones' ? 'lobby' : 'setup');
      }, 'tv-btn--primary', 'again', true));
      row.appendChild(btn('В меню', function () { A.inGame = false; A.G = null; A.syncPhones(); TV.home(); }, '', 'menu'));
    },
    onKey: function (key) {
      if (key === TV.KEY.BACK) { A.inGame = false; A.G = null; A.syncPhones(); TV.home(); return true; }
      return false;
    }
  });
})(SV);
