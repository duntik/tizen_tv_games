/* «Кодовые имена» — shared screens: home, how to play, settings, hub address, game options; festive decor. */
(function () {
  'use strict';
  var S = CN;
  var el = TV.el;

  /* ------------------------------------------------------------------ hub */
  S.hub = { ok: null };
  S.hubHost = function () { return String(Party.url()).replace(/^https?:\/\//, ''); };
  S.checkHub = function (cb) {
    Party.available(function (ok) { S.hub.ok = !!ok; if (cb) { cb(S.hub.ok); } });
  };

  /* a full-width settings row: label left, value right */
  S.optionRow = function (label, onPick, id) {
    var b = el('div', 'tv-btn tv-btn--wide tv-btn--left cn-opt');
    b.setAttribute('data-focus', '');
    if (id) { b.setAttribute('data-id', id); }
    el('span', 'cn-opt-label', label, b);
    b.note = el('span', 'tv-btn-note', '', b);
    b.addEventListener('click', function () { onPick(b); });
    return b;
  };
  S.disable = function (node, off) {
    node.classList.toggle('is-disabled', !!off);
    if (off) { node.setAttribute('data-disabled', ''); } else { node.removeAttribute('data-disabled'); }
  };

  /* -------------------------------------------------------- festive decor
     One layer behind every screen (first child of the stage): a few dozen snowflakes moved by CSS transforms
     (no canvas, no blur) and a garland along the top. S.decor(kind): 'menu' = festive whenever the season mode is
     visible; 'game' = festive only in a festive game. */
  var decorEl = null, snowEl = null;
  function decorLayer() {
    if (decorEl) { return decorEl; }
    var stage = document.querySelector('.tv-stage');
    decorEl = el('div', 'cn-decor');
    decorEl.setAttribute('aria-hidden', 'true');
    var garland = el('div', 'cn-garland', null, decorEl);
    for (var g = 0; g < 28; g++) { el('i', 'cn-g' + (g % 3), null, garland); }
    snowEl = el('div', 'cn-snow', null, decorEl);
    var r = S.rng('cn-snow');
    for (var i = 0; i < 42; i++) {
      var f = el('i', 'cn-flake cn-flake--' + (i % 3), null, snowEl);
      var size = 6 + Math.round(r() * 12);
      f.style.left = Math.round(r() * 1890) + 'px';
      f.style.width = size + 'px';
      f.style.height = size + 'px';
      f.style.opacity = String(Math.round((0.3 + r() * 0.5) * 100) / 100);
      var dur = 10 + r() * 10;
      f.style.animationDuration = dur.toFixed(1) + 's';
      f.style.animationDelay = (-r() * dur).toFixed(1) + 's';
    }
    stage.insertBefore(decorEl, stage.firstChild);
    return decorEl;
  }
  S.mode = 'normal';           /* 'normal' | 'fest' — which game the lobby is for */
  S.decor = function (kind) {
    var fest = S.festVisible() && (kind === 'menu' || S.mode === 'fest');
    var snow = fest && S.cfg.snow !== false;
    document.body.classList.toggle('cn-fest', fest);
    if (!fest && !decorEl) { return; }
    decorLayer();
    decorEl.hidden = !fest;
    snowEl.hidden = !snow;
  };
  S.decorState = function () {
    return { fest: document.body.classList.contains('cn-fest'), snow: !!(decorEl && !decorEl.hidden && !snowEl.hidden),
             flakes: decorEl ? decorEl.querySelectorAll('.cn-flake').length : 0 };
  };

  /* the wordmark: letters on little cards with team-coloured edges */
  S.wordmark = function (parent, lines, cls) {
    var box = el('div', 'cn-mark ' + (cls || ''), null, parent), n = 0;
    for (var l = 0; l < lines.length; l++) {
      var row = el('div', 'cn-mark-row', null, box);
      for (var i = 0; i < lines[l].length; i++) {
        var ch = lines[l].charAt(i);
        var c = el('span', 'cn-mark-card cn-mark-card--' + ['r', 'b', 'n', 'b', 'r', 'n', 'r', 'b'][n % 8], ch, row);
        c.style.animationDelay = (n * 45) + 'ms';
        n++;
      }
    }
    return box;
  };

  function tile(mark, title, sub, id, extra) {
    var t = el('div', 'tv-tile cn-tile ' + (extra || ''), [
      el('div', 'tv-tile-mark', mark),
      el('div', 'cn-tile-text', [el('div', 'tv-tile-title', title), el('div', 'tv-tile-sub', sub)])
    ]);
    t.setAttribute('data-focus', '');
    t.setAttribute('data-id', id);
    t.setAttribute('data-action', id);
    t.sub = t.querySelector('.tv-tile-sub');
    return t;
  }

  /* ------------------------------------------------------------------ home */
  TV.screen('home', {
    render: function (root) {
      root.classList.add('cn-home-screen');
      var ui = TV.layout(root, { hints: [['◀ ▶ ▲ ▼', TV.L('выбор', 'select')], ['OK', TV.L('открыть', 'open')], [TV.L('Назад', 'Back'), TV.L('выход', 'exit')]] });
      this.chipHub = el('div', 'tv-chip cn-hubchip', TV.L('Хаб: проверяем…', 'Hub: checking…'), ui.right);
      var home = el('div', 'cn-home', null, ui.body);

      var left = el('div', 'cn-home-left', null, home);
      this.eyebrow = el('div', 'tv-eyebrow cn-eyebrow', TV.L('Игра в слова для двух команд', 'A word game for two teams'), left);
      this.mark = S.wordmark(left, [TV.L('КОДОВЫЕ', 'CODE'), TV.L('ИМЕНА', 'NAMES')], 'cn-mark--home');
      el('p', 'tv-lead cn-home-lead', TV.L('Капитан видит, где свои агенты, и подсказывает одним словом. Команда ищет их на поле — и обходит ловушку.', 'The captain sees where the agents are and gives a one-word clue. The team finds them on the board — and avoids the trap.'), left);
      this.stats = el('div', 'tv-chips cn-home-stats', null, left);
      el('div', 'cn-home-lang', [TV.langButton('tv-btn--small')], left);   /* Language: English / Язык: Русский */

      var menu = el('div', 'cn-home-menu tv-stagger', null, home);
      this.tPlay = tile('▶', TV.L('Играть', 'Play'), '', 'play', 'cn-tile--main tv-anim-rise');
      menu.appendChild(this.tPlay);
      this.tFest = tile('\u2744', TV.L('Новогодние кодовые имена', 'Christmas Codenames'), TV.L('Праздничные слова — сюрприз', 'Festive words — a surprise'), 'fest', 'cn-tile--fest tv-anim-rise');
      menu.appendChild(this.tFest);
      var row = el('div', 'cn-home-row', null, menu);
      row.appendChild(tile('?', TV.L('Как играть', 'How to play'), TV.L('Правила за минуту', 'The rules in a minute'), 'howto', 'tv-tile--row cn-tile--small tv-anim-rise'));
      row.appendChild(tile('≡', TV.L('Настройки', 'Settings'), TV.L('Звук, хаб, праздник', 'Sound, hub, language'), 'settings', 'tv-tile--row cn-tile--small tv-anim-rise'));
      this.tPlay.setAttribute('data-autofocus', '');
      this.paint();
    },
    onShow: function () {
      var self = this;
      S.mode = 'normal';
      S.decor('menu');
      this.paint();
      S.checkHub(function () { if (TV.current().name === 'home') { self.paint(); } });
    },
    paint: function () {
      var fest = S.festVisible() && S.hasFest(), saved = S.party.resumable(), st = TV.store.get('stats', {}) || {};
      var hub = S.hub;
      this.chipHub.className = 'tv-chip cn-hubchip' + (hub.ok ? ' is-ok' : (hub.ok === false ? ' is-down' : ''));
      this.chipHub.textContent = hub.ok ? TV.L('Хаб на связи', 'Hub connected') : (hub.ok === false ? TV.L('Хаб недоступен', 'Hub unavailable') : TV.L('Хаб: проверяем…', 'Hub: checking…'));
      this.tFest.hidden = !fest;
      if (!fest && TV.focused() === this.tFest) { TV.focus(this.tPlay, true); }
      var now = S.today();
      this.eyebrow.textContent = fest ? (S.inSeason(now) ? (now.getMonth() === 11 ? TV.L('С наступающим! Игра для двух команд', 'Merry Christmas! A game for two teams') : TV.L('С Новым годом! Игра для двух команд', 'Happy New Year! A game for two teams'))
                                                        : TV.L('Праздничная игра для двух команд', 'A festive game for two teams'))
                                      : TV.L('Игра в слова для двух команд', 'A word game for two teams');
      this.tPlay.classList.toggle('is-unavail', hub.ok === false);
      if (hub.ok === false) {
        this.tPlay.sub.textContent = TV.L('Недоступно: домашний сервер игр не отвечает. OK — проверить ещё раз', 'Unavailable: the home game server is not answering. OK — check again');
      } else if (saved) {
        this.tPlay.sub.textContent = TV.L('Продолжить: раунд ', 'Continue: round ') + saved.roundNo + TV.L(' · счёт ', ' · score ') + saved.wins.r + ':' + saved.wins.b + TV.L(' · код ', ' · code ') + saved.code;
      } else {
        this.tPlay.sub.textContent = hub.ok === null ? TV.L('Ищем домашний сервер игр…', 'Looking for the home game server…') : TV.L('Слова «', 'Words: “') + S.variantName(S.cfg.set) + TV.L('» · от 4 игроков с телефонами', '” · 4+ players with phones');
      }
      TV.clear(this.stats);
      el('div', 'tv-chip', [TV.L('Слов', 'Words'), el('b', '', String(S.words('classic').length + S.words('kids').length))], this.stats);
      if (st.rounds) {
        el('div', 'tv-chip', [TV.L('Раундов', 'Rounds'), el('b', '', String(st.rounds))], this.stats);
        el('div', 'tv-chip cn-chip-r', [TV.L('Красные', 'Red'), el('b', '', String(st.r || 0))], this.stats);
        el('div', 'tv-chip cn-chip-b', [TV.L('Синие', 'Blue'), el('b', '', String(st.b || 0))], this.stats);
      }
    },
    openLobby: function (fest) {
      var saved = S.party.resumable();
      S.mode = (saved ? saved.fest : fest) ? 'fest' : 'normal';
      TV.go('lobby');
    },
    tryPlay: function (fest) {
      var self = this;
      if (S.hub.ok) { this.openLobby(fest); return; }
      TV.toast(TV.L('Проверяем хаб…', 'Checking the hub…'), 1200);
      S.checkHub(function (ok) {
        if (TV.current().name !== 'home') { return; }
        self.paint();
        if (ok) { self.openLobby(fest); return; }
        TV.dialog({
          title: TV.L('Хаб не отвечает', 'The hub is not answering'),
          text: TV.L('В «Кодовые имена» играют с телефонами: капитаны видят ключ у себя. Для этого нужен домашний сервер игр по адресу ', 'Codenames is played with phones: the captains see the key on theirs. That needs the home game server at ') +
                S.hubHost() + TV.L('. Проверь, что он включён и телевизор в той же сети Wi-Fi.', '. Check that it is on and that the TV is on the same Wi-Fi.'),
          buttons: [
            { label: TV.L('Проверить снова', 'Check again'), primary: true, onPick: function () { self.tryPlay(fest); } },
            { label: TV.L('Адрес хаба', 'Hub address'), onPick: function () { TV.go('hubaddr'); } },
            { label: TV.L('Закрыть', 'Close') }
          ]
        });
      });
    },
    actions: {
      play: function () { this.tryPlay(false); },
      fest: function () { this.tryPlay(true); },
      howto: function () { TV.go('howto'); },
      settings: function () { TV.go('settings'); }
    }
  });

  /* ------------------------------------------------------------ how to play */
  var HOWTO = [
    { n: '1', title: TV.L('Две команды', 'Two teams'), lines: [TV.L('Красные и синие. В каждой — капитан. Только капитаны видят на телефоне ключ: чьи слова где.', 'Red and Blue, each with a captain. Only the captains see the key on their phones: whose words are where.')] },
    { n: '2', title: TV.L('Подсказка', 'The clue'), lines: [TV.L('Капитан пишет одно слово и число: «Море · 2» — значит, к морю относятся два ваших слова.', 'The captain types one word and a number: “Ocean · 2” means two of your words go with the ocean.'), TV.L('Слова с поля и однокоренные нельзя.', 'No words from the board or their forms.')] },
    { n: '3', title: TV.L('Угадывание', 'Guessing'), lines: [TV.L('Команда выбирает слова на телефонах или с пульта. Можно открыть на одно больше числа.', 'The team picks words on their phones or with the remote. You may open one more than the number.'), TV.L('Чужое или мирное слово — ход переходит.', 'A rival\'s word or a bystander ends the turn.')] },
    { n: '4', title: TV.L('Победа', 'Winning'), lines: [TV.L('Первыми нашли всех своих агентов — победа.', 'Find all your agents first — you win.'), TV.L('Открыли чёрную карту — сразу проигрыш.', 'Open the black card — you lose at once.')] }
  ];
  TV.screen('howto', {
    render: function (root) {
      var ui = TV.layout(root, { sub: TV.L('Как играть', 'How to play'), hints: [['OK', TV.L('понятно', 'got it')], [TV.L('Назад', 'Back'), TV.L('меню', 'menu')]] });
      var grid = el('div', 'cn-howto tv-stagger', null, ui.body);
      for (var i = 0; i < HOWTO.length; i++) {
        var c = el('div', 'cn-howto-card tv-anim-rise', null, grid);
        var head = el('div', 'cn-howto-head', null, c);
        el('div', 'cn-howto-n', HOWTO[i].n, head);
        el('div', 'tv-h2', HOWTO[i].title, head);
        for (var j = 0; j < HOWTO[i].lines.length; j++) { el('p', 'cn-howto-line', HOWTO[i].lines[j], c); }
      }
      var bottom = el('div', 'cn-howto-bottom', null, ui.body);
      var legend = el('div', 'cn-legend', null, bottom);
      var L = [['r', TV.L('Красные агенты', 'Red agents')], ['b', TV.L('Синие агенты', 'Blue agents')], ['n', TV.L('Мирные жители', 'Bystanders')], ['a', TV.L('Чёрная карта', 'The black card')]];
      for (var k = 0; k < L.length; k++) { el('div', 'cn-legend-item', [el('i', 'cn-legend-sw cn-sw--' + L[k][0]), L[k][1]], legend); }
      bottom.appendChild(TV.button(TV.L('Понятно', 'Got it'), function () { TV.back(); }, 'tv-btn--primary', { autofocus: true }));
    },
    onShow: function () { S.decor('menu'); }
  });

  /* --------------------------------------------------------------- settings */
  TV.screen('settings', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { sub: TV.L('Настройки', 'Settings'), hints: [['◀ ▶ ▲ ▼', TV.L('выбор', 'select')], ['OK', TV.L('изменить', 'change')], [TV.L('Назад', 'Back'), TV.L('меню', 'menu')]] });
      var wrap = el('div', 'cn-settings', null, ui.body);
      var list = el('div', 'cn-settings-list', null, wrap);
      var sideCol = el('div', 'cn-settings-side', null, wrap);
      var side = el('div', 'cn-side', null, sideCol);
      el('div', 'cn-langrow', [TV.langButton('tv-btn--wide')], sideCol);   /* the kit's language switch; OK saves and reloads */
      this.rows = {
        sound: S.optionRow(TV.L('Звук', 'Sound'), function () { TV.sound(!TV.sound()); self.paint(); }, 'sound'),
        fest: S.optionRow(TV.L('Новогодний режим', 'Festive mode'), function () {
          S.cfg.fest = S.cfg.fest === 'auto' ? 'on' : (S.cfg.fest === 'on' ? 'off' : 'auto');
          S.saveCfg(); S.decor('menu'); self.paint();
        }, 'fest'),
        snow: S.optionRow(TV.L('Снег', 'Snow'), function () { S.cfg.snow = S.cfg.snow === false; S.saveCfg(); S.decor('menu'); self.paint(); }, 'snow'),
        hub: S.optionRow(TV.L('Хаб', 'Hub'), function () {
          self.rows.hub.note.textContent = TV.L('проверяем…', 'checking…');
          S.checkHub(function () { if (TV.current().name === 'settings') { self.paint(); } });
        }, 'hub'),
        addr: S.optionRow(TV.L('Адрес хаба', 'Hub address'), function () { TV.go('hubaddr'); }, 'addr'),
        recent: S.optionRow(TV.L('Забыть сыгранные слова', 'Forget played words'), function () {
          TV.store.remove('recent'); TV.toast(TV.L('Готово: все слова снова новые', 'Done: all words are new again')); self.paint();
        }, 'recent')
      };
      this.rows.sound.setAttribute('data-autofocus', '');
      var k;
      for (k in this.rows) { if (this.rows.hasOwnProperty(k)) { list.appendChild(this.rows[k]); } }
      el('div', 'tv-eyebrow', TV.L('Словари', 'Word lists'), side);
      this.bigEl = el('div', 'cn-side-big', '', side);
      this.dataEl = el('p', 'cn-side-text', '', side);
      el('div', 'tv-eyebrow tv-mt-2', TV.L('Победы', 'Wins'), side);
      this.statEl = el('p', 'cn-side-text', '', side);
      this.paint();
    },
    onShow: function () { S.decor('menu'); this.paint(); },
    paint: function () {
      var r = this.rows, st = TV.store.get('stats', {}) || {};
      r.sound.note.textContent = TV.sound() ? TV.L('включён', 'on') : TV.L('выключен', 'off');
      r.fest.note.textContent = S.cfg.fest === 'on' ? TV.L('всегда', 'always') : (S.cfg.fest === 'off' ? TV.L('выключен', 'off') : TV.L('авто: 1 дек – 15 янв', 'auto: 1 Dec – 15 Jan'));
      r.snow.note.textContent = S.cfg.snow === false ? TV.L('выключен', 'off') : TV.L('идёт', 'falling');
      S.disable(r.snow, !S.festVisible());
      if (!S.festVisible()) { r.snow.note.textContent = TV.L('только в праздник', 'festive season only'); }
      r.hub.note.textContent = S.hub.ok ? TV.L('на связи', 'connected') : (S.hub.ok === false ? TV.L('не отвечает', 'not answering') : TV.L('не проверен', 'not checked'));
      r.addr.note.textContent = S.hubHost();
      var recent = TV.store.get('recent', []) || [];
      r.recent.note.textContent = recent.length ? TV.L('сыграно ', 'played ') + recent.length : TV.L('пусто', 'empty');
      var n1 = S.words('classic').length, n2 = S.words('kids').length;
      this.bigEl.textContent = (n1 + n2) + ' ' + S.plural(n1 + n2, TV.L('слово', 'word'), TV.L('слова', 'words'), TV.L('слов', 'words'));
      this.dataEl.textContent = TV.L('Классика — ', 'Classic — ') + n1 + TV.L(', детский — ', ', kids — ') + n2 + (S.festVisible() && S.hasFest() ? TV.L(', и праздничный набор-сюрприз', ', and a festive surprise set') : '') + '. ' +
        (S.source === 'hub' ? TV.L('Словари с хаба (codenames_words).', 'Word lists from the hub (codenames_words).') : (S.source === 'cache' ? TV.L('Словари с хаба из памяти телевизора.', 'Word lists from the hub, kept in the TV\'s memory.') : TV.L('Встроенные словари игры.', 'Built-in word lists.'))) +
        TV.L(' Свои слова можно добавить в codenames_words.json на домашнем сервере.', ' You can add your own words to codenames_words.json on the home server.');
      this.statEl.textContent = st.rounds ? TV.L('Раундов: ', 'Rounds: ') + st.rounds + TV.L('. Красные выиграли ', '. Red won ') + (st.r || 0) + TV.L(', синие — ', ', Blue ') + (st.b || 0) + '.' +
        (st.trap ? TV.L(' Чёрная карта сыграла ', ' The black card ended ') + st.trap + ' ' + S.plural(st.trap, TV.L('раз', 'round'), TV.L('раза', 'rounds'), TV.L('раз', 'round')) + '.' : '') : TV.L('Пока не сыграно ни одного раунда.', 'No rounds played yet.');
    }
  });

  /* ------------------------------------------------------------ hub address */
  var DEFAULT_HUB = '192.168.55.78:8787';
  TV.screen('hubaddr', {
    render: function (root) {
      var self = this;
      this.value = S.hubHost();
      var ui = TV.layout(root, { sub: TV.L('Адрес хаба', 'Hub address'), hints: [['◀ ▶ ▲ ▼', TV.L('выбор', 'select')], ['OK', TV.L('нажать', 'press')], ['0–9', TV.L('цифры с пульта', 'digits on the remote')], [TV.L('Назад', 'Back'), TV.L('отмена', 'cancel')]] });
      var wrap = el('div', 'cn-addr', null, ui.body);
      var left = el('div', 'cn-addr-left', null, wrap);
      el('div', 'tv-eyebrow', TV.L('Адрес домашнего сервера игр', 'Home game server address'), left);
      this.display = el('div', 'cn-addr-display', '', left);
      el('p', 'tv-text tv-dim tv-mt-2', TV.L('IP-адрес и порт сервера в домашней сети, например ', 'The IP address and port of the server on your home network, for example ') + DEFAULT_HUB + TV.L('. Этот же адрес открывают телефоны.', '. Phones open the same address.'), left);
      var row = el('div', 'tv-row tv-mt-3', null, left);
      row.appendChild(TV.button(TV.L('Сохранить', 'Save'), function () { self.save(); }, 'tv-btn--primary', { id: 'save' }));
      row.appendChild(TV.button(TV.L('По умолчанию', 'Default'), function () { self.value = DEFAULT_HUB; self.paint(); }, '', { id: 'def' }));
      var pad = el('div', 'cn-addr-pad', null, wrap);
      var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', ':', '⌫'];
      for (var i = 0; i < keys.length; i++) { pad.appendChild(key(keys[i])); }
      function key(ch) {
        var k = el('div', 'tv-key' + (ch === '⌫' ? ' tv-key--wide cn-key-del' : ''), ch);
        k.setAttribute('data-focus', '');
        k.setAttribute('data-id', 'k' + ch);
        if (ch === '1') { k.setAttribute('data-autofocus', ''); }
        k.addEventListener('click', function () { self.type(ch); });
        return k;
      }
      this.paint();
    },
    type: function (ch) {
      if (ch === '⌫') { this.value = this.value.slice(0, -1); } else if (this.value.length < 21) { this.value += ch; }
      this.paint();
    },
    paint: function () { this.display.textContent = this.value || ' '; this.display.classList.toggle('is-wrong', !this.valid()); },
    valid: function () {
      var m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(:(\d{2,5}))?$/.exec(this.value);
      if (!m) { return false; }
      for (var i = 1; i <= 4; i++) { if (+m[i] > 255) { return false; } }
      return !m[6] || +m[6] <= 65535;
    },
    save: function () {
      if (!this.valid()) { TV.sfx('bad'); TV.toast(TV.L('Нужен адрес вида 192.168.1.10:8787', 'The address should look like 192.168.1.10:8787')); return; }
      var url = 'http://' + this.value;
      TV.store.set('hub', url);
      Party.configure({ url: url, remember: true });
      S.hub.ok = null;
      TV.toast(TV.L('Адрес сохранён', 'Address saved'));
      TV.back();
      S.checkHub(function () { var c = TV.current(); if (c && (c.name === 'settings' || c.name === 'home')) { TV.refresh(); } });
    },
    onShow: function () { S.decor('menu'); },
    onKey: function (key) { var d = TV.digit(key); if (d >= 0) { this.type(String(d)); return true; } return false; }
  });

  /* ---------------------------------------------------------- game options */
  S.optsSummary = function () {
    var C = S.cfg;
    return [S.mode === 'fest' ? (C.festMix ? TV.L('праздничные + обычные слова', 'festive + ordinary words') : TV.L('только праздничные слова', 'festive words only')) : TV.L('слова: ', 'words: ') + S.variantName(C.set).toLowerCase(),
            TV.L('матч до ', 'match to ') + C.target + ' ' + S.plural(C.target, TV.L('победы', 'win'), TV.L('побед', 'wins'), TV.L('побед', 'wins')),
            C.timer ? TV.L('ход ', 'turn ') + (C.timer >= 120 ? (C.timer / 60) + TV.L(' мин', ' min') : C.timer + TV.L(' с', ' s')) : TV.L('без таймера', 'no timer'),
            C.rotate ? TV.L('капитаны по очереди', 'captains take turns') : TV.L('капитаны постоянные', 'fixed captains')]
      .join(' · ');
  };
  S.timerText = function (t) { return t ? (t % 60 === 0 ? (t / 60) + ' ' + S.plural(t / 60, TV.L('минута', 'minute'), TV.L('минуты', 'minutes'), TV.L('минут', 'minutes')) : t + TV.L(' секунд', ' seconds')) : TV.L('без таймера', 'no timer'); };
  TV.screen('options', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { sub: TV.L('Настройки игры', 'Game settings'), hints: [['▲ ▼', TV.L('выбор', 'select')], ['OK', TV.L('изменить', 'change')], [TV.L('Назад', 'Back'), TV.L('к командам', 'to the teams')]] });
      var wrap = el('div', 'cn-settings', null, ui.body);
      var list = el('div', 'cn-settings-list cn-options', null, wrap);
      this.side = el('div', 'cn-side cn-settings-side', null, wrap);
      var C = S.cfg;
      this.rows = {
        set: S.optionRow(TV.L('Слова', 'Words'), function () {
          if (S.mode === 'fest') { C.festMix = !C.festMix; } else { C.set = C.set === 'kids' ? 'classic' : 'kids'; }
          S.saveCfg(); self.paint();
        }, 'set'),
        target: S.optionRow(TV.L('Матч', 'Match'), function () { C.target = S.cycle(S.TARGETS, C.target); S.saveCfg(); self.paint(); }, 'target'),
        timer: S.optionRow(TV.L('Время на угадывание', 'Time to guess'), function () { C.timer = S.cycle(S.TIMERS, C.timer); S.saveCfg(); self.paint(); }, 'timer'),
        confirm: S.optionRow(TV.L('Выбор слова на телефоне', 'Picking a word on the phone'), function () { C.confirm = !C.confirm; S.saveCfg(); self.paint(); }, 'confirm'),
        rotate: S.optionRow(TV.L('Капитаны', 'Captains'), function () { C.rotate = !C.rotate; S.saveCfg(); self.paint(); }, 'rotate')
      };
      this.rows.set.setAttribute('data-autofocus', '');
      for (var k in this.rows) { if (this.rows.hasOwnProperty(k)) { list.appendChild(this.rows[k]); } }
      this.sideTitle = el('div', 'tv-eyebrow', '', this.side);
      this.sideText = el('p', 'cn-side-text', '', this.side);
      list.addEventListener('tv:focus', function (e) { self.explain(e.target.getAttribute('data-id')); });
      this.paint();
    },
    onShow: function () { S.decor('game'); this.paint(); var f = TV.focused(); this.explain(f && f.getAttribute('data-id')); },
    paint: function () {
      var r = this.rows, C = S.cfg, ingame = S.party.inGame();
      r.set.note.textContent = S.mode === 'fest' ? (C.festMix ? TV.L('праздничные + обычные', 'festive + ordinary') : TV.L('только праздничные', 'festive only')) : S.variantName(C.set);
      r.target.note.textContent = ingame ? TV.L('до ', 'to ') + S.party.state().target + TV.L(' · идёт матч', ' · match in progress') : TV.L('до ', 'to ') + C.target + ' ' + S.plural(C.target, TV.L('победы', 'win'), TV.L('побед', 'wins'), TV.L('побед', 'wins'));
      r.timer.note.textContent = S.timerText(C.timer);
      r.confirm.note.textContent = C.confirm ? TV.L('с подтверждением', 'with confirmation') : TV.L('сразу', 'at once');
      r.rotate.note.textContent = C.rotate ? TV.L('меняются каждый раунд', 'change every round') : TV.L('постоянные', 'fixed');
      S.disable(r.target, ingame);
    },
    explain: function (id) {
      var T = {
        set: S.mode === 'fest' ? [TV.L('Слова', 'Words'), TV.L('Праздничный набор — сюрприз. Вперемешку с обычными словами играть интереснее: подсказки точнее.', 'The festive set is a surprise. Mixed with ordinary words it is more fun: the clues are sharper.')]
                              : [TV.L('Слова', 'Words'), TV.L('Классика — многозначные слова для взрослых: ключ, коса, кран. Детский — простые слова, а чёрная карта зовётся «Ловушка».', 'Classic — words with many meanings for grown-ups: bank, bat, spring. Kids — simple words, and the black card is called “Trap”.')],
        target: [TV.L('Матч', 'Match'), TV.L('Сколько раундов нужно выиграть команде, чтобы забрать матч. Один раунд — минут десять–пятнадцать.', 'How many rounds a team must win to take the match. One round takes ten to fifteen minutes.')],
        timer: [TV.L('Время на угадывание', 'Time to guess'), TV.L('Сколько времени у команды после подсказки. Время вышло — ход переходит. Капитана не торопим.', 'How long the team has after the clue. When time is up, the turn passes. The captain is never rushed.')],
        confirm: [TV.L('Выбор слова', 'Picking a word'), TV.L('С подтверждением телефон переспросит «Открыть?» — меньше случайных нажатий. Пока игрок думает, слово подсвечено на экране.', 'With confirmation the phone asks “Open?” — fewer accidental taps. While the player decides, the word is highlighted on the screen.')],
        rotate: [TV.L('Капитаны', 'Captains'), TV.L('По очереди — в каждом раунде капитаном становится следующий игрок команды. Постоянные — пока не смените в лобби.', 'Taking turns — each round the next player of the team becomes captain. Fixed — until you change them in the lobby.')]
      };
      var t = T[id] || T.set;
      this.sideTitle.textContent = t[0];
      this.sideText.textContent = t[1];
    }
  });
})();
