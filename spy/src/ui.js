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
      var ui = TV.layout(root, { hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'открыть'], ['Назад', 'выход']] });
      this.chipHub = el('div', 'tv-chip sp-hubchip', 'Хаб: проверяем…', ui.right);
      var home = el('div', 'sp-home', null, ui.body);

      var left = el('div', 'sp-home-left', null, home);
      this.eyebrow = el('div', 'sp-file', 'Дело № 2612 · совершенно секретно', left);
      var mark = el('div', 'sp-wordmark', null, left);
      S.silhouette(mark, 'sp-wordmark-sil');
      el('div', 'sp-wordmark-text', 'ШПИОН', mark);
      this.stampEl = S.stamp('Секретно', 'sp-wordmark-stamp', mark);
      this.lead = el('p', 'tv-lead sp-home-lead', 'Все знают, где вы находитесь. Кроме одного. Найдите его раньше, чем он поймёт, где он.', left);
      this.stats = el('div', 'tv-chips sp-home-stats', null, left);

      var menu = el('div', 'sp-home-menu tv-stagger', null, home);
      this.tPlay = tile('▶', 'Играть', '', 'play', 'sp-tile--main tv-anim-rise');
      menu.appendChild(this.tPlay);
      this.tFest = tile('\u2744', 'Новогодний шпион', 'Ёлочный базар, каток, кухня 31 декабря и ещё 13 праздничных мест', 'fest', 'sp-tile--fest tv-anim-rise');
      menu.appendChild(this.tFest);
      var row = el('div', 'sp-home-row', null, menu);
      row.appendChild(tile('?', 'Как играть', 'Правила за минуту', 'howto', 'tv-tile--row sp-tile--small tv-anim-rise'));
      row.appendChild(tile('≡', 'Настройки', 'Звук, хаб, праздник', 'settings', 'tv-tile--row sp-tile--small tv-anim-rise'));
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
      this.chipHub.textContent = hub.ok ? 'Хаб на связи' : (hub.ok === false ? 'Хаб недоступен' : 'Хаб: проверяем…');
      this.tFest.hidden = !fest;
      if (!fest && TV.focused() === this.tFest) { TV.focus(this.tPlay, true); }
      var n = 0, i;
      for (i = 0; i < S.data.locations.length; i++) { if (S.data.locations[i].set === S.FEST_SET) { n++; } }
      this.tFest.sub.textContent = 'Ёлочный базар, каток, кухня 31 декабря и ещё ' + (n - 3) + ' праздничных мест';
      var now = S.today();
      this.eyebrow.textContent = fest ? (S.inSeason(now) ? (now.getMonth() === 11 ? 'Дело № 3112 · с наступающим!' : 'Дело № 0101 · с Новым годом!') : 'Дело № 3112 · новогоднее')
                                      : 'Дело № 2612 · совершенно секретно';
      this.stampEl.textContent = fest ? 'Праздник' : 'Секретно';
      this.tPlay.classList.toggle('is-unavail', hub.ok === false);
      if (hub.ok === false) {
        this.tPlay.sub.textContent = 'Недоступно: домашний сервер игр не отвечает. OK — проверить ещё раз';
      } else if (saved) {
        this.tPlay.sub.textContent = 'Продолжить: ' + (saved.phase === 'round' || saved.phase === 'reveal' ? 'раунд ' + saved.roundNo : 'после раунда ' + saved.roundNo) +
          ' из ' + saved.rounds + ' · код ' + saved.code;
      } else {
        this.tPlay.sub.textContent = hub.ok === null ? 'Ищем домашний сервер игр…' : 'Роли — на телефонах. От 3 до 12 игроков';
      }
      TV.clear(this.stats);
      el('div', 'tv-chip', ['Локаций', el('b', '', String(S.data.locations.length))], this.stats);
      if (st.rounds) {
        el('div', 'tv-chip', ['Шпионы', el('b', '', String(st.spyWins || 0))], this.stats);
        el('div', 'tv-chip', ['Мирные', el('b', '', String(st.civWins || 0))], this.stats);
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
      TV.toast('Проверяем хаб…', 1200);
      S.checkHub(function (ok) {
        if (TV.current().name !== 'home') { return; }
        self.paint();
        if (ok) { self.openLobby(fest); return; }
        TV.dialog({
          title: 'Хаб не отвечает',
          text: 'В «Шпиона» играют с телефонами: каждый видит свою роль у себя. Для этого нужен домашний сервер игр по адресу ' +
                S.hubHost() + '. Проверь, что он включён и телевизор в той же сети Wi-Fi.',
          buttons: [
            { label: 'Проверить снова', primary: true, onPick: function () { self.tryPlay(fest); } },
            { label: 'Адрес хаба', onPick: function () { TV.go('hubaddr'); } },
            { label: 'Закрыть' }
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
    { n: '1', title: 'Роли', lines: ['Все, кроме шпиона, видят на телефоне одну локацию и свою роль в ней.', 'Шпион видит только «Ты шпион».'] },
    { n: '2', title: 'Вопросы', lines: ['Первый спрашивает любого. Ответивший спрашивает следующего — но не того, кто спросил его.'],
      ask: true },
    { n: '3', title: 'Обвинение', lines: ['Раз за раунд любой может обвинить игрока с телефона. Все «за» — раунд окончен.', 'Время вышло — общее голосование.'] },
    { n: '4', title: 'Шпион', lines: ['В любой момент может нажать «Я шпион» и назвать локацию. Угадал — победа шпиона.'] }
  ];
  TV.screen('howto', {
    render: function (root) {
      var ui = TV.layout(root, { sub: 'Как играть', hints: [['OK', 'понятно'], ['Назад', 'меню']] });
      var grid = el('div', 'sp-howto tv-stagger', null, ui.body);
      for (var i = 0; i < HOWTO.length; i++) {
        var c = el('div', 'sp-howto-card tv-anim-rise', null, grid);
        var head = el('div', 'sp-howto-head', null, c);
        el('div', 'sp-howto-n', HOWTO[i].n, head);
        el('div', 'tv-h2', HOWTO[i].title, head);
        for (var j = 0; j < HOWTO[i].lines.length; j++) { el('p', 'sp-howto-line', HOWTO[i].lines[j], c); }
        if (HOWTO[i].ask) { el('p', 'sp-howto-ask', '«Часто здесь бываешь?» · «Тут нужна особая одежда?» · «Тебе платят — или платишь ты?»', c); }
      }
      var bottom = el('div', 'sp-howto-bottom', null, ui.body);
      el('p', 'sp-howto-score', 'Очки: шпиону — 2, если не пойман, и 4, если угадал место или осудили невиновного. Мирным за пойманного шпиона — по 1, автору обвинения — 2.', bottom);
      bottom.appendChild(TV.button('Понятно', function () { TV.back(); }, 'tv-btn--primary', { autofocus: true }));
    },
    onShow: function () { S.decor('menu'); }
  });

  /* --------------------------------------------------------------- settings */
  TV.screen('settings', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { sub: 'Настройки', hints: [['▲ ▼', 'выбор'], ['OK', 'изменить'], ['Назад', 'меню']] });
      var wrap = el('div', 'sp-settings', null, ui.body);
      var list = el('div', 'sp-settings-list', null, wrap);
      var side = el('div', 'sp-dossier sp-settings-side', null, wrap);
      this.rows = {
        sound: S.optionRow('Звук', function () { TV.sound(!TV.sound()); self.paint(); }, 'sound'),
        fest: S.optionRow('Новогодний режим', function () {
          S.cfg.fest = S.cfg.fest === 'auto' ? 'on' : (S.cfg.fest === 'on' ? 'off' : 'auto');
          S.saveCfg(); S.decor('menu'); self.paint();
        }, 'fest'),
        snow: S.optionRow('Снег', function () { S.cfg.snow = S.cfg.snow === false; S.saveCfg(); S.decor('menu'); self.paint(); }, 'snow'),
        hub: S.optionRow('Хаб', function () {
          self.rows.hub.note.textContent = 'проверяем…';
          S.checkHub(function () { if (TV.current().name === 'settings') { self.paint(); } });
        }, 'hub'),
        addr: S.optionRow('Адрес хаба', function () { TV.go('hubaddr'); }, 'addr'),
        recent: S.optionRow('Забыть сыгранные локации', function () {
          TV.store.remove('recent'); TV.toast('Готово: все локации снова новые'); self.paint();
        }, 'recent')
      };
      this.rows.sound.setAttribute('data-autofocus', '');
      var k;
      for (k in this.rows) { if (this.rows.hasOwnProperty(k)) { list.appendChild(this.rows[k]); } }
      el('div', 'sp-file', 'Картотека', side);
      this.bigEl = el('div', 'sp-side-big', '', side);
      this.dataEl = el('p', 'sp-side-text', '', side);
      el('div', 'sp-file tv-mt-2', 'Счёт побед', side);
      this.statEl = el('p', 'sp-side-text', '', side);
      this.paint();
    },
    onShow: function () { S.decor('menu'); this.paint(); },
    paint: function () {
      var r = this.rows, st = TV.store.get('stats', {}) || {};
      r.sound.note.textContent = TV.sound() ? 'включён' : 'выключен';
      r.fest.note.textContent = S.cfg.fest === 'on' ? 'всегда' : (S.cfg.fest === 'off' ? 'выключен' : 'авто: 1 дек – 15 янв');
      r.snow.note.textContent = S.cfg.snow === false ? 'выключен' : 'идёт';
      S.disable(r.snow, !S.festVisible());
      if (!S.festVisible()) { r.snow.note.textContent = 'только в праздник'; }
      r.hub.note.textContent = S.hub.ok ? 'на связи' : (S.hub.ok === false ? 'не отвечает' : 'не проверен');
      r.addr.note.textContent = S.hubHost();
      var recent = TV.store.get('recent', []) || [];
      r.recent.note.textContent = recent.length ? 'сыграно ' + recent.length : 'пусто';
      this.bigEl.textContent = S.data.locations.length + ' ' + S.plural(S.data.locations.length, 'локация', 'локации', 'локаций');
      this.dataEl.textContent = (S.source === 'hub' ? 'Набор с хаба (spy_locations).' : (S.source === 'cache' ? 'Набор с хаба из памяти телевизора.' : 'Встроенный набор игры.')) +
        ' Своих мест можно добавить в файл spy_locations.json на домашнем сервере.';
      this.statEl.textContent = st.rounds ? 'Раундов: ' + st.rounds + '. Шпионы победили ' + (st.spyWins || 0) + ', мирные — ' + (st.civWins || 0) + '.' +
        (st.lastWinner ? ' Последняя игра: ' + st.lastWinner + '.' : '') : 'Пока не сыграно ни одного раунда.';
    }
  });

  /* ------------------------------------------------------------ hub address */
  var DEFAULT_HUB = '192.168.55.78:8787';
  TV.screen('hubaddr', {
    render: function (root) {
      var self = this;
      this.value = S.hubHost();
      var ui = TV.layout(root, { sub: 'Адрес хаба', hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'нажать'], ['0–9', 'цифры с пульта'], ['Назад', 'отмена']] });
      var wrap = el('div', 'sp-addr', null, ui.body);
      var left = el('div', 'sp-addr-left', null, wrap);
      el('div', 'sp-file', 'Адрес домашнего сервера игр', left);
      this.display = el('div', 'sp-addr-display', '', left);
      el('p', 'tv-text tv-dim tv-mt-2', 'IP-адрес и порт сервера в домашней сети, например ' + DEFAULT_HUB + '. Этот же адрес открывают телефоны.', left);
      var row = el('div', 'tv-row tv-mt-3', null, left);
      row.appendChild(TV.button('Сохранить', function () { self.save(); }, 'tv-btn--primary', { id: 'save' }));
      row.appendChild(TV.button('По умолчанию', function () { self.value = DEFAULT_HUB; self.paint(); }, '', { id: 'def' }));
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
      if (!this.valid()) { TV.sfx('bad'); TV.toast('Нужен адрес вида 192.168.1.10:8787'); return; }
      var url = 'http://' + this.value;
      TV.store.set('hub', url);
      Party.configure({ url: url, remember: true });
      S.hub.ok = null;
      TV.toast('Адрес сохранён');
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
      var ui = TV.layout(root, { sub: S.mode === 'fest' ? 'Новогодний шпион · наборы' : 'Наборы локаций', hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'отметить'], ['Назад', 'готово']] });
      el('p', 'tv-lead', 'Отметь наборы — из них соберётся поле раунда.', ui.body);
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
        el('div', 'sp-set-n', n + ' ' + S.plural(n, 'место', 'места', 'мест'), t);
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
        if (list.length === 1) { TV.sfx('bad'); TV.toast('Нужен хотя бы один набор'); return; }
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
      this.count.textContent = 'В игре ' + n + ' ' + S.plural(n, 'локация', 'локации', 'локаций') +
        (n < S.cfg.field ? ' — меньше, чем мест на поле (' + S.cfg.field + '): на поле будут все.' : '. На поле раунда — ' + S.cfg.field + ' из них.');
    }
  });

  /* ---------------------------------------------------------- game options */
  S.setsLabel = function () {
    var list = S.activeSets(), names = [], i;
    for (i = 0; i < list.length; i++) { names.push(S.set(list[i]).name); }
    return names.join(', ');
  };
  S.optsSummary = function () {
    return [S.cfg.mins + ' мин', S.cfg.spies === 2 ? '2 шпиона от 7 игроков' : '1 шпион', S.cfg.roles ? 'с ролями' : 'без ролей',
            S.cfg.hint ? 'подсказка шпиону' : null, S.cfg.rounds + ' ' + S.plural(S.cfg.rounds, 'раунд', 'раунда', 'раундов')]
      .filter(function (x) { return !!x; }).join(' · ');
  };
  TV.screen('options', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { sub: 'Настройки игры', hints: [['▲ ▼', 'выбор'], ['OK', 'изменить'], ['Назад', 'к игрокам']] });
      var wrap = el('div', 'sp-settings', null, ui.body);
      var list = el('div', 'sp-settings-list sp-options tv-scroll', null, wrap);
      this.side = el('div', 'sp-dossier sp-settings-side', null, wrap);
      var C = S.cfg;
      this.rows = {
        sets: S.optionRow('Наборы локаций', function () { TV.go('sets'); }, 'sets'),
        mins: S.optionRow('Время раунда', function () { C.mins = S.cycle(S.TIMES, C.mins); S.saveCfg(); self.paint(); }, 'mins'),
        spies: S.optionRow('Шпионов', function () { C.spies = C.spies === 2 ? 1 : 2; S.saveCfg(); self.paint(); }, 'spies'),
        roles: S.optionRow('Роли', function () { C.roles = !C.roles; S.saveCfg(); self.paint(); }, 'roles'),
        hint: S.optionRow('Подсказка шпиону', function () { C.hint = !C.hint; S.saveCfg(); self.paint(); }, 'hint'),
        field: S.optionRow('Локаций на поле', function () { C.field = S.cycle(S.FIELDS, C.field); S.saveCfg(); self.paint(); }, 'field'),
        rounds: S.optionRow('Раундов в игре', function () { C.rounds = S.cycle(S.ROUNDS, C.rounds); S.saveCfg(); self.paint(); }, 'rounds')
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
      r.mins.note.textContent = C.mins + ' минут';
      r.spies.note.textContent = C.spies === 2 ? 'два, если игроков 7+' : 'один';
      r.roles.note.textContent = C.roles ? 'показывать' : 'только локация';
      r.hint.note.textContent = C.hint ? 'категория места' : 'нет';
      r.field.note.textContent = C.field + ' ' + S.plural(C.field, 'место', 'места', 'мест');
      r.rounds.note.textContent = ingame ? S.party.state().rounds + ' · идёт игра' : String(C.rounds);
      S.disable(r.rounds, ingame);
    },
    explain: function (id) {
      var T = {
        sets: ['Наборы', 'Классика, необычные места, детский набор, «Наш быт» и праздничный. Можно смешивать.'],
        mins: ['Время раунда', 'Сколько минут на вопросы. Когда время выйдет, все голосуют, кто шпион. Новичкам — побольше.'],
        spies: ['Шпионы', 'Два шпиона — для компании от 7 человек. Они не знают друг друга. Если поймали одного — второй получает очки как мирный.'],
        roles: ['Роли', 'С ролями каждый ещё и «кто-то» на локации: кассир, клоун, кот в переноске. Без ролей — только место, так проще детям.'],
        hint: ['Подсказка шпиону', 'Шпион видит категорию места: «Транспорт», «Учреждения», «Праздники»… Ему легче, мирным — интереснее.'],
        field: ['Поле', 'Сколько мест показано на экране как возможные. Меньше мест — шпиону проще угадать.'],
        rounds: ['Раунды', 'После последнего раунда — итоги и пьедестал. Можно доиграть ещё раунд.']
      };
      var t = T[id] || T.sets;
      this.sideTitle.textContent = t[0];
      this.sideText.textContent = t[1];
    }
  });
})();
