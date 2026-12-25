/* «Шпион» — shared screens: home, how to play, settings, hub address, sets, game options; festive decor. */
(function () {
  'use strict';
  var S = Spy;
  var el = TV.el;

  /* ------------------------------------------------------------------ hub */
  S.hub = { ok: null };
  S.hubHost = function () { return String(Party.url()).replace(/^https?:\/\//, ''); };
  S.checkHub = function (cb) {
    Party.available(function (ok) { S.hub.ok = !!ok; if (cb) { cb(S.hub.ok); } });
  };

  /* a full-width settings row: label left, value right */
  S.optionRow = function (label, onPick, id) {
    var b = el('div', 'tv-btn tv-btn--wide tv-btn--left sp-opt');
    b.setAttribute('data-focus', '');
    if (id) { b.setAttribute('data-id', id); }
    el('span', 'sp-opt-label', label, b);
    b.note = el('span', 'tv-btn-note', '', b);
    b.addEventListener('click', function () { onPick(b); });
    return b;
  };
  S.disable = function (node, off) {
    node.classList.toggle('is-disabled', !!off);
    if (off) { node.setAttribute('data-disabled', ''); } else { node.removeAttribute('data-disabled'); }
  };
  S.stamp = function (text, cls, parent) { return el('div', 'sp-stamp ' + (cls || ''), text, parent); };

  /* -------------------------------------------------------- festive decor
     One layer behind every screen (first child of the stage): a few dozen snowflakes moved by CSS transforms
     (no canvas, no blur) and a garland along the top. S.decor(kind): 'menu' = festive whenever the season mode is
     visible; 'game' = festive only in a festive game. */
  var decorEl = null, snowEl = null;
  function decorLayer() {
    if (decorEl) { return decorEl; }
    var stage = document.querySelector('.tv-stage');
    decorEl = el('div', 'sp-decor');
    decorEl.setAttribute('aria-hidden', 'true');
    var garland = el('div', 'sp-garland', null, decorEl);
    for (var g = 0; g < 30; g++) { el('i', 'sp-g' + (g % 3), null, garland); }
    snowEl = el('div', 'sp-snow', null, decorEl);
    var r = TV.rng('spy-snow');
    for (var i = 0; i < 40; i++) {
      var f = el('i', 'sp-flake sp-flake--' + (i % 3), null, snowEl);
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
  S.decor = function (kind) {
    var fest = S.festVisible() && (kind === 'menu' || S.mode === 'fest');
    var snow = fest && S.cfg.snow !== false;
    document.body.classList.toggle('sp-fest', fest);
    if (!fest && !decorEl) { return; }
    decorLayer();
    decorEl.hidden = !fest;
    snowEl.hidden = !snow;
  };
  S.decorState = function () {
    return { fest: document.body.classList.contains('sp-fest'), snow: !!(decorEl && !decorEl.hidden && !snowEl.hidden),
             flakes: decorEl ? decorEl.querySelectorAll('.sp-flake').length : 0 };
  };

  /* the spy silhouette (hat + glasses), inline SVG so it scales without images */
  S.silhouette = function (parent, cls) {
    var box = el('div', 'sp-sil ' + (cls || ''), null, parent);
    box.innerHTML = '<svg viewBox="0 0 200 200" aria-hidden="true">' +
      '<path d="M40 92 Q100 70 160 92 L150 98 Q100 84 50 98 Z" fill="currentColor"/>' +
      '<path d="M62 90 L70 44 Q100 30 130 44 L138 90 Z" fill="currentColor"/>' +
      '<rect x="66" y="78" width="68" height="9" fill="var(--sil-band, #ff4a3d)"/>' +
      '<path d="M58 104 Q100 98 142 104 L140 132 Q120 170 100 172 Q80 170 60 132 Z" fill="currentColor" opacity=".55"/>' +
      '<rect x="62" y="110" width="32" height="18" rx="8" fill="currentColor"/><rect x="106" y="110" width="32" height="18" rx="8" fill="currentColor"/>' +
      '<rect x="92" y="115" width="16" height="5" fill="currentColor"/>' +
      '<path d="M44 200 Q48 172 100 168 Q152 172 156 200 Z" fill="currentColor"/>' +
      '</svg>';
    return box;
  };

  function tile(mark, title, sub, id, extra) {
    var t = el('div', 'tv-tile sp-tile ' + (extra || ''), [
      el('div', 'tv-tile-mark', mark),
      el('div', 'sp-tile-text', [el('div', 'tv-tile-title', title), el('div', 'tv-tile-sub', sub)])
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
      root.classList.add('sp-home-screen');
      var ui = TV.layout(root, { hints: [['◀ ▶ ▲ ▼', TV.L('выбор', 'select')], ['OK', TV.L('открыть', 'open')], [TV.L('Назад', 'Back'), TV.L('выход', 'exit')]] });
      this.chipHub = el('div', 'tv-chip sp-hubchip', TV.L('Хаб: проверяем…', 'Hub: checking…'), ui.right);
      var home = el('div', 'sp-home', null, ui.body);

      var left = el('div', 'sp-home-left', null, home);
      this.eyebrow = el('div', 'sp-file', TV.L('Дело № 2612 · совершенно секретно', 'Case No. 2612 · top secret'), left);
      var mark = el('div', 'sp-wordmark', null, left);
      S.silhouette(mark, 'sp-wordmark-sil');
      el('div', 'sp-wordmark-text', TV.L('ШПИОН', 'SPY'), mark);
      this.stampEl = S.stamp(TV.L('Секретно', 'Classified'), 'sp-wordmark-stamp', mark);
      this.lead = el('p', 'tv-lead sp-home-lead', TV.L('Все знают, где вы находитесь. Кроме одного. Найдите его раньше, чем он поймёт, где он.', 'Everyone knows where you are. Except one. Find them before they work out where they are.'), left);
      this.stats = el('div', 'tv-chips sp-home-stats', null, left);
      var lang = TV.langButton('tv-btn--small sp-langbtn');
      el('div', 'sp-home-lang', [lang], left);

      var menu = el('div', 'sp-home-menu tv-stagger', null, home);
      this.tPlay = tile('▶', TV.L('Играть', 'Play'), '', 'play', 'sp-tile--main tv-anim-rise');
      menu.appendChild(this.tPlay);
      this.tFest = tile('\u2744', TV.L('Новогодний шпион', 'Christmas Spy'), TV.L('16 праздничных мест — сюрприз', '16 festive places — a surprise'), 'fest', 'sp-tile--fest tv-anim-rise');
      menu.appendChild(this.tFest);
      var row = el('div', 'sp-home-row', null, menu);
      row.appendChild(tile('?', TV.L('Как играть', 'How to play'), TV.L('Правила за минуту', 'The rules in a minute'), 'howto', 'tv-tile--row sp-tile--small tv-anim-rise'));
      row.appendChild(tile('≡', TV.L('Настройки', 'Settings'), TV.L('Звук, хаб, праздник', 'Sound, hub, language'), 'settings', 'tv-tile--row sp-tile--small tv-anim-rise'));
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
      var fest = S.festVisible(), saved = S.party.resumable(), st = TV.store.get('stats', {}) || {};
      var hub = S.hub;
      this.chipHub.className = 'tv-chip sp-hubchip' + (hub.ok ? ' is-ok' : (hub.ok === false ? ' is-down' : ''));
      this.chipHub.textContent = hub.ok ? TV.L('Хаб на связи', 'Hub connected') : (hub.ok === false ? TV.L('Хаб недоступен', 'Hub unavailable') : TV.L('Хаб: проверяем…', 'Hub: checking…'));
      this.tFest.hidden = !fest;
      if (!fest && TV.focused() === this.tFest) { TV.focus(this.tPlay, true); }
      var n = 0, i;
      for (i = 0; i < S.data.locations.length; i++) { if (S.data.locations[i].set === S.FEST_SET) { n++; } }
      this.tFest.sub.textContent = n + TV.L(' праздничных мест — сюрприз', ' festive places — a surprise');
      var now = S.today();
      this.eyebrow.textContent = fest ? (S.inSeason(now) ? (now.getMonth() === 11 ? TV.L('Дело № 3112 · с наступающим!', 'Case No. 2512 · Merry Christmas!') : TV.L('Дело № 0101 · с Новым годом!', 'Case No. 0101 · Happy New Year!')) : TV.L('Дело № 3112 · новогоднее', 'Case No. 2512 · festive'))
                                      : TV.L('Дело № 2612 · совершенно секретно', 'Case No. 2612 · top secret');
      this.stampEl.textContent = fest ? TV.L('Праздник', 'Festive') : TV.L('Секретно', 'Classified');
      this.tPlay.classList.toggle('is-unavail', hub.ok === false);
      if (hub.ok === false) {
        this.tPlay.sub.textContent = TV.L('Недоступно: домашний сервер игр не отвечает. OK — проверить ещё раз', 'Unavailable: the home game server is not answering. OK — check again');
      } else if (saved) {
        this.tPlay.sub.textContent = TV.L('Продолжить: ', 'Continue: ') + (saved.phase === 'round' || saved.phase === 'reveal' ? TV.L('раунд ', 'round ') + saved.roundNo : TV.L('после раунда ', 'after round ') + saved.roundNo) +
          TV.L(' из ', ' of ') + saved.rounds + TV.L(' · код ', ' · code ') + saved.code;
      } else {
        this.tPlay.sub.textContent = hub.ok === null ? TV.L('Ищем домашний сервер игр…', 'Looking for the home game server…') : TV.L('Роли — на телефонах. От 3 до 12 игроков', 'Roles on your phones. 3 to 12 players');
      }
      TV.clear(this.stats);
      el('div', 'tv-chip', [TV.L('Локаций', 'Places'), el('b', '', String(S.data.locations.length))], this.stats);
      if (st.rounds) {
        el('div', 'tv-chip', [TV.L('Шпионы', 'Spies'), el('b', '', String(st.spyWins || 0))], this.stats);
        el('div', 'tv-chip', [TV.L('Мирные', 'Locals'), el('b', '', String(st.civWins || 0))], this.stats);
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
          text: TV.L('В «Шпиона» играют с телефонами: каждый видит свою роль у себя. Для этого нужен домашний сервер игр по адресу ', 'Spy is played with phones: everyone sees their own role. That needs the home game server at ') +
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
    { n: '1', title: TV.L('Роли', 'Roles'), lines: [TV.L('Все, кроме шпиона, видят на телефоне одну локацию и свою роль в ней.', 'Everyone except the spy sees the same place on their phone, and their role there.'), TV.L('Шпион видит только «Ты шпион».', 'The spy only sees “You are the spy”.')] },
    { n: '2', title: TV.L('Вопросы', 'Questions'), lines: [TV.L('Первый спрашивает любого. Ответивший спрашивает следующего — но не того, кто спросил его.', 'The first player asks anyone. Whoever answers asks the next question — but not back to the one who asked them.')],
      ask: true },
    { n: '3', title: TV.L('Обвинение', 'Accusation'), lines: [TV.L('Раз за раунд любой может обвинить игрока с телефона. Все «за» — раунд окончен.', 'Once per round anyone can accuse a player from their phone. If everyone agrees, the round is over.'), TV.L('Время вышло — общее голосование.', 'Time is up — everyone votes.')] },
    { n: '4', title: TV.L('Шпион', 'The spy'), lines: [TV.L('В любой момент может нажать «Я шпион» и назвать локацию. Угадал — победа шпиона.', 'Can press “I am the spy” at any time and name the place. A right guess wins.')] }
  ];
  TV.screen('howto', {
    render: function (root) {
      var ui = TV.layout(root, { sub: TV.L('Как играть', 'How to play'), hints: [['OK', TV.L('понятно', 'got it')], [TV.L('Назад', 'Back'), TV.L('меню', 'menu')]] });
      var grid = el('div', 'sp-howto tv-stagger', null, ui.body);
      for (var i = 0; i < HOWTO.length; i++) {
        var c = el('div', 'sp-howto-card tv-anim-rise', null, grid);
        var head = el('div', 'sp-howto-head', null, c);
        el('div', 'sp-howto-n', HOWTO[i].n, head);
        el('div', 'tv-h2', HOWTO[i].title, head);
        for (var j = 0; j < HOWTO[i].lines.length; j++) { el('p', 'sp-howto-line', HOWTO[i].lines[j], c); }
        if (HOWTO[i].ask) { el('p', 'sp-howto-ask', TV.L('«Часто здесь бываешь?» · «Тут нужна особая одежда?» · «Тебе платят — или платишь ты?»', '“Do you come here often?” · “Do you need special clothes here?” · “Do you get paid — or do you pay?”'), c); }
      }
      var bottom = el('div', 'sp-howto-bottom', null, ui.body);
      el('p', 'sp-howto-score', TV.L('Очки: шпиону — 2, если не пойман, и 4, если угадал место или осудили невиновного. Мирным за пойманного шпиона — по 1, автору обвинения — 2.', 'Points: the spy gets 2 if not caught, and 4 for guessing the place or if an innocent player is convicted. Catching the spy: 1 point each, 2 for the accuser.'), bottom);
      bottom.appendChild(TV.button(TV.L('Понятно', 'Got it'), function () { TV.back(); }, 'tv-btn--primary', { autofocus: true }));
    },
    onShow: function () { S.decor('menu'); }
  });

  /* --------------------------------------------------------------- settings */
  TV.screen('settings', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { sub: TV.L('Настройки', 'Settings'), hints: [['◀ ▶ ▲ ▼', TV.L('выбор', 'select')], ['OK', TV.L('изменить', 'change')], [TV.L('Назад', 'Back'), TV.L('меню', 'menu')]] });
      var wrap = el('div', 'sp-settings', null, ui.body);
      var list = el('div', 'sp-settings-list', null, wrap);
      var sideCol = el('div', 'sp-settings-side', null, wrap);
      var side = el('div', 'sp-dossier', null, sideCol);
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
        recent: S.optionRow(TV.L('Забыть сыгранные локации', 'Forget played places'), function () {
          TV.store.remove('recent'); TV.toast(TV.L('Готово: все локации снова новые', 'Done: all places are new again')); self.paint();
        }, 'recent')
      };
      this.rows.sound.setAttribute('data-autofocus', '');
      var k;
      for (k in this.rows) { if (this.rows.hasOwnProperty(k)) { list.appendChild(this.rows[k]); } }
      /* the kit's language switch (English / Русский) under the dossier; OK saves the choice and reloads */
      var lb = TV.langButton('tv-btn--wide sp-langrow');
      sideCol.appendChild(lb);
      el('div', 'sp-file', TV.L('Картотека', 'Files'), side);
      this.bigEl = el('div', 'sp-side-big', '', side);
      this.dataEl = el('p', 'sp-side-text', '', side);
      el('div', 'sp-file tv-mt-2', TV.L('Счёт побед', 'Wins'), side);
      this.statEl = el('p', 'sp-side-text', '', side);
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
      this.bigEl.textContent = S.data.locations.length + ' ' + S.plural(S.data.locations.length, TV.L('локация', 'place'), TV.L('локации', 'places'), TV.L('локаций', 'places'));
      this.dataEl.textContent = (S.source === 'hub' ? TV.L('Набор с хаба (spy_locations).', 'Places from the hub (spy_locations).') : (S.source === 'cache' ? TV.L('Набор с хаба из памяти телевизора.', 'Places from the hub, kept in the TV\'s memory.') : TV.L('Встроенный набор игры.', 'Built-in places.'))) +
        TV.L(' Своих мест можно добавить в файл spy_locations.json на домашнем сервере.', ' You can add your own places to spy_locations.json on the home server.');
      this.statEl.textContent = st.rounds ? TV.L('Раундов: ', 'Rounds: ') + st.rounds + TV.L('. Шпионы победили ', '. Spies won ') + (st.spyWins || 0) + TV.L(', мирные — ', ', locals ') + (st.civWins || 0) + '.' +
        (st.lastWinner ? TV.L(' Последняя игра: ', ' Last game: ') + st.lastWinner + '.' : '') : TV.L('Пока не сыграно ни одного раунда.', 'No rounds played yet.');
    }
  });

  /* ------------------------------------------------------------ hub address */
  var DEFAULT_HUB = '192.168.55.78:8787';
  TV.screen('hubaddr', {
    render: function (root) {
      var self = this;
      this.value = S.hubHost();
      var ui = TV.layout(root, { sub: TV.L('Адрес хаба', 'Hub address'), hints: [['◀ ▶ ▲ ▼', TV.L('выбор', 'select')], ['OK', TV.L('нажать', 'press')], ['0–9', TV.L('цифры с пульта', 'digits on the remote')], [TV.L('Назад', 'Back'), TV.L('отмена', 'cancel')]] });
      var wrap = el('div', 'sp-addr', null, ui.body);
      var left = el('div', 'sp-addr-left', null, wrap);
      el('div', 'sp-file', TV.L('Адрес домашнего сервера игр', 'Home game server address'), left);
      this.display = el('div', 'sp-addr-display', '', left);
      el('p', 'tv-text tv-dim tv-mt-2', TV.L('IP-адрес и порт сервера в домашней сети, например ', 'The IP address and port of the server on your home network, for example ') + DEFAULT_HUB + TV.L('. Этот же адрес открывают телефоны.', '. Phones open the same address.'), left);
      var row = el('div', 'tv-row tv-mt-3', null, left);
      row.appendChild(TV.button(TV.L('Сохранить', 'Save'), function () { self.save(); }, 'tv-btn--primary', { id: 'save' }));
      row.appendChild(TV.button(TV.L('По умолчанию', 'Default'), function () { self.value = DEFAULT_HUB; self.paint(); }, '', { id: 'def' }));
      var pad = el('div', 'sp-addr-pad', null, wrap);
      var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', ':', '⌫'];
      for (var i = 0; i < keys.length; i++) { pad.appendChild(key(keys[i])); }
      function key(ch) {
        var k = el('div', 'tv-key' + (ch === '⌫' ? ' tv-key--wide sp-key-del' : ''), ch);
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
    paint: function () { this.display.textContent = this.value || ' '; this.display.classList.toggle('is-bad', !this.valid()); },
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

  /* -------------------------------------------------------------------- sets */
  TV.screen('sets', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { sub: S.mode === 'fest' ? TV.L('Новогодний шпион · наборы', 'Christmas Spy · sets') : TV.L('Наборы локаций', 'Place sets'), hints: [['◀ ▶ ▲ ▼', TV.L('выбор', 'select')], ['OK', TV.L('отметить', 'tick')], [TV.L('Назад', 'Back'), TV.L('готово', 'done')]] });
      el('p', 'tv-lead', TV.L('Отметь наборы — из них соберётся поле раунда.', 'Tick the sets — the round board is drawn from them.'), ui.body);
      var grid = el('div', 'sp-sets tv-mt-2', null, ui.body);
      this.tiles = {};
      var sets = S.offeredSets(), i;
      for (i = 0; i < sets.length; i++) { add(sets[i]); }
      function add(set) {
        var n = S.locsOf([set.id]).length;
        var t = el('div', 'sp-set' + (set.season ? ' sp-set--fest' : ''), null, grid);
        t.setAttribute('data-focus', '');
        t.setAttribute('data-id', 's-' + set.id);
        var top = el('div', 'sp-set-top', null, t);
        t.box = el('div', 'sp-set-box', '', top);
        el('div', 'sp-set-name', set.name, top);
        var tx = el('div', 'sp-set-text', null, t);
        el('div', 'sp-set-sub', set.sub, tx);
        el('div', 'sp-set-n', n + ' ' + S.plural(n, TV.L('место', 'place'), TV.L('места', 'places'), TV.L('мест', 'places')), t);
        t.addEventListener('click', function () { self.toggle(set.id); });
        self.tiles[set.id] = t;
      }
      grid.firstChild.setAttribute('data-autofocus', '');
      this.count = el('p', 'tv-text tv-dim tv-mt-2', '', ui.body);
      this.paint();
    },
    onShow: function () { S.decor('game'); },
    toggle: function (id) {
      var list = S.activeSets().slice(), i = list.indexOf(id);
      if (i >= 0) {
        if (list.length === 1) { TV.sfx('bad'); TV.toast(TV.L('Нужен хотя бы один набор', 'At least one set is needed')); return; }
        list.splice(i, 1);
      } else { list.push(id); }
      S.setActiveSets(list);
      this.paint();
    },
    paint: function () {
      var list = S.activeSets(), id;
      for (id in this.tiles) {
        if (!this.tiles.hasOwnProperty(id)) { continue; }
        var on = list.indexOf(id) >= 0;
        this.tiles[id].classList.toggle('is-on', on);
        this.tiles[id].box.textContent = on ? '✓' : '';
      }
      var n = S.locsOf(list).length;
      this.count.textContent = TV.L('В игре ', 'In play: ') + n + ' ' + S.plural(n, TV.L('локация', 'place'), TV.L('локации', 'places'), TV.L('локаций', 'places')) +
        (n < S.cfg.field ? TV.L(' — меньше, чем мест на поле (', ' — fewer than the board size (') + S.cfg.field + TV.L('): на поле будут все.', '), so all of them will be on the board.') : TV.L('. На поле раунда — ', '. The round board shows ') + S.cfg.field + TV.L(' из них.', ' of them.'));
    }
  });

  /* ---------------------------------------------------------- game options */
  S.setsLabel = function () {
    var list = S.activeSets(), names = [], i;
    for (i = 0; i < list.length; i++) { names.push(S.set(list[i]).name); }
    return names.join(', ');
  };
  S.optsSummary = function () {
    return [S.cfg.mins + TV.L(' мин', ' min'), S.cfg.spies === 2 ? TV.L('2 шпиона от 7 игроков', '2 spies with 7+ players') : TV.L('1 шпион', '1 spy'), S.cfg.roles ? TV.L('с ролями', 'with roles') : TV.L('без ролей', 'no roles'),
            S.cfg.hint ? TV.L('подсказка шпиону', 'spy hint') : null, S.cfg.rounds + ' ' + S.plural(S.cfg.rounds, TV.L('раунд', 'round'), TV.L('раунда', 'rounds'), TV.L('раундов', 'rounds'))]
      .filter(function (x) { return !!x; }).join(' · ');
  };
  TV.screen('options', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { sub: TV.L('Настройки игры', 'Game settings'), hints: [['▲ ▼', TV.L('выбор', 'select')], ['OK', TV.L('изменить', 'change')], [TV.L('Назад', 'Back'), TV.L('к игрокам', 'to players')]] });
      var wrap = el('div', 'sp-settings', null, ui.body);
      var list = el('div', 'sp-settings-list sp-options tv-scroll', null, wrap);
      this.side = el('div', 'sp-dossier sp-settings-side', null, wrap);
      var C = S.cfg;
      this.rows = {
        sets: S.optionRow(TV.L('Наборы локаций', 'Place sets'), function () { TV.go('sets'); }, 'sets'),
        mins: S.optionRow(TV.L('Время раунда', 'Round time'), function () { C.mins = S.cycle(S.TIMES, C.mins); S.saveCfg(); self.paint(); }, 'mins'),
        spies: S.optionRow(TV.L('Шпионов', 'Spies'), function () { C.spies = C.spies === 2 ? 1 : 2; S.saveCfg(); self.paint(); }, 'spies'),
        roles: S.optionRow(TV.L('Роли', 'Roles'), function () { C.roles = !C.roles; S.saveCfg(); self.paint(); }, 'roles'),
        hint: S.optionRow(TV.L('Подсказка шпиону', 'Spy hint'), function () { C.hint = !C.hint; S.saveCfg(); self.paint(); }, 'hint'),
        field: S.optionRow(TV.L('Локаций на поле', 'Places on the board'), function () { C.field = S.cycle(S.FIELDS, C.field); S.saveCfg(); self.paint(); }, 'field'),
        rounds: S.optionRow(TV.L('Раундов в игре', 'Rounds per game'), function () { C.rounds = S.cycle(S.ROUNDS, C.rounds); S.saveCfg(); self.paint(); }, 'rounds')
      };
      this.rows.sets.setAttribute('data-autofocus', '');
      for (var k in this.rows) { if (this.rows.hasOwnProperty(k)) { list.appendChild(this.rows[k]); } }
      this.sideTitle = el('div', 'sp-file', '', this.side);
      this.sideText = el('p', 'sp-side-text', '', this.side);
      var self2 = this;
      list.addEventListener('tv:focus', function (e) { self2.explain(e.target.getAttribute('data-id')); });
      this.paint();
    },
    onShow: function () { S.decor('game'); this.paint(); var f = TV.focused(); this.explain(f && f.getAttribute('data-id')); },
    paint: function () {
      var r = this.rows, C = S.cfg, ingame = S.party.inGame();
      r.sets.note.textContent = S.setsLabel();
      r.mins.note.textContent = C.mins + TV.L(' минут', ' minutes');
      r.spies.note.textContent = C.spies === 2 ? TV.L('два, если игроков 7+', 'two, with 7+ players') : TV.L('один', 'one');
      r.roles.note.textContent = C.roles ? TV.L('показывать', 'show') : TV.L('только локация', 'place only');
      r.hint.note.textContent = C.hint ? TV.L('категория места', 'place category') : TV.L('нет', 'off');
      r.field.note.textContent = C.field + ' ' + S.plural(C.field, TV.L('место', 'place'), TV.L('места', 'places'), TV.L('мест', 'places'));
      r.rounds.note.textContent = ingame ? S.party.state().rounds + TV.L(' · идёт игра', ' · game in progress') : String(C.rounds);
      S.disable(r.rounds, ingame);
    },
    explain: function (id) {
      var T = {
        sets: [TV.L('Наборы', 'Sets'), TV.L('Классика, необычные места, детский набор, «Наш быт» и праздничный. Можно смешивать.', 'Classic, unusual places, a kids set, everyday life and a festive set. Mix them as you like.')],
        mins: [TV.L('Время раунда', 'Round time'), TV.L('Сколько минут на вопросы. Когда время выйдет, все голосуют, кто шпион. Новичкам — побольше.', 'How many minutes for questions. When time is up, everyone votes on who the spy is. Give beginners more.')],
        spies: [TV.L('Шпионы', 'Spies'), TV.L('Два шпиона — для компании от 7 человек. Они не знают друг друга. Если поймали одного — второй получает очки как мирный.', 'Two spies are for groups of 7 or more. They don\'t know each other. If one is caught, the other scores like a local.')],
        roles: [TV.L('Роли', 'Roles'), TV.L('С ролями каждый ещё и «кто-то» на локации: кассир, клоун, кот в переноске. Без ролей — только место, так проще детям.', 'With roles, everyone is also “someone” at the place: a cashier, a clown, a cat in a carrier. Without roles there is only the place — easier for children.')],
        hint: [TV.L('Подсказка шпиону', 'Spy hint'), TV.L('Шпион видит категорию места: «Транспорт», «Учреждения», «Праздники»… Ему легче, мирным — интереснее.', 'The spy sees the category of the place: “Travel”, “Public places”, “Celebrations”… Easier for the spy, more fun for the locals.')],
        field: [TV.L('Поле', 'Board'), TV.L('Сколько мест показано на экране как возможные. Меньше мест — шпиону проще угадать.', 'How many possible places are shown on the screen. Fewer places make the spy’s guess easier.')],
        rounds: [TV.L('Раунды', 'Rounds'), TV.L('После последнего раунда — итоги и пьедестал. Можно доиграть ещё раунд.', 'After the last round: results and the podium. You can always play one more round.')]
      };
      var t = T[id] || T.sets;
      this.sideTitle.textContent = t[0];
      this.sideText.textContent = t[1];
    }
  });
})();
