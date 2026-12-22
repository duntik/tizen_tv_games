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
      var ui = TV.layout(root, { hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'открыть'], ['Назад', 'выход']] });
      this.chipHub = el('div', 'tv-chip cn-hubchip', 'Хаб: проверяем…', ui.right);
      var home = el('div', 'cn-home', null, ui.body);

      var left = el('div', 'cn-home-left', null, home);
      this.eyebrow = el('div', 'tv-eyebrow cn-eyebrow', 'Игра в слова для двух команд', left);
      this.mark = S.wordmark(left, ['КОДОВЫЕ', 'ИМЕНА'], 'cn-mark--home');
      el('p', 'tv-lead cn-home-lead', 'Капитан видит, где свои агенты, и подсказывает одним словом. Команда ищет их на поле — и обходит ловушку.', left);
      this.stats = el('div', 'tv-chips cn-home-stats', null, left);

      var menu = el('div', 'cn-home-menu tv-stagger', null, home);
      this.tPlay = tile('▶', 'Играть', '', 'play', 'cn-tile--main tv-anim-rise');
      menu.appendChild(this.tPlay);
      this.tFest = tile('\u2744', 'Новогодние кодовые имена', 'Праздничные слова — сюрприз', 'fest', 'cn-tile--fest tv-anim-rise');
      menu.appendChild(this.tFest);
      var row = el('div', 'cn-home-row', null, menu);
      row.appendChild(tile('?', 'Как играть', 'Правила за минуту', 'howto', 'tv-tile--row cn-tile--small tv-anim-rise'));
      row.appendChild(tile('≡', 'Настройки', 'Звук, хаб, праздник', 'settings', 'tv-tile--row cn-tile--small tv-anim-rise'));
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
      this.chipHub.textContent = hub.ok ? 'Хаб на связи' : (hub.ok === false ? 'Хаб недоступен' : 'Хаб: проверяем…');
      this.tFest.hidden = !fest;
      if (!fest && TV.focused() === this.tFest) { TV.focus(this.tPlay, true); }
      var now = S.today();
      this.eyebrow.textContent = fest ? (S.inSeason(now) ? (now.getMonth() === 11 ? 'С наступающим! Игра для двух команд' : 'С Новым годом! Игра для двух команд')
                                                        : 'Праздничная игра для двух команд')
                                      : 'Игра в слова для двух команд';
      this.tPlay.classList.toggle('is-unavail', hub.ok === false);
      if (hub.ok === false) {
        this.tPlay.sub.textContent = 'Недоступно: домашний сервер игр не отвечает. OK — проверить ещё раз';
      } else if (saved) {
        this.tPlay.sub.textContent = 'Продолжить: раунд ' + saved.roundNo + ' · счёт ' + saved.wins.r + ':' + saved.wins.b + ' · код ' + saved.code;
      } else {
        this.tPlay.sub.textContent = hub.ok === null ? 'Ищем домашний сервер игр…' : 'Слова «' + S.variantName(S.cfg.set) + '» · от 4 игроков с телефонами';
      }
      TV.clear(this.stats);
      el('div', 'tv-chip', ['Слов', el('b', '', String(S.words('classic').length + S.words('kids').length))], this.stats);
      if (st.rounds) {
        el('div', 'tv-chip', ['Раундов', el('b', '', String(st.rounds))], this.stats);
        el('div', 'tv-chip cn-chip-r', ['Красные', el('b', '', String(st.r || 0))], this.stats);
        el('div', 'tv-chip cn-chip-b', ['Синие', el('b', '', String(st.b || 0))], this.stats);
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
          text: 'В «Кодовые имена» играют с телефонами: капитаны видят ключ у себя. Для этого нужен домашний сервер игр по адресу ' +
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
    { n: '1', title: 'Две команды', lines: ['Красные и синие. В каждой — капитан. Только капитаны видят на телефоне ключ: чьи слова где.'] },
    { n: '2', title: 'Подсказка', lines: ['Капитан пишет одно слово и число: «Море · 2» — значит, к морю относятся два ваших слова.', 'Слова с поля и однокоренные нельзя.'] },
    { n: '3', title: 'Угадывание', lines: ['Команда выбирает слова на телефонах или с пульта. Можно открыть на одно больше числа.', 'Чужое или мирное слово — ход переходит.'] },
    { n: '4', title: 'Победа', lines: ['Первыми нашли всех своих агентов — победа.', 'Открыли чёрную карту — сразу проигрыш.'] }
  ];
  TV.screen('howto', {
    render: function (root) {
      var ui = TV.layout(root, { sub: 'Как играть', hints: [['OK', 'понятно'], ['Назад', 'меню']] });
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
      var L = [['r', 'Красные агенты'], ['b', 'Синие агенты'], ['n', 'Мирные жители'], ['a', 'Чёрная карта']];
      for (var k = 0; k < L.length; k++) { el('div', 'cn-legend-item', [el('i', 'cn-legend-sw cn-sw--' + L[k][0]), L[k][1]], legend); }
      bottom.appendChild(TV.button('Понятно', function () { TV.back(); }, 'tv-btn--primary', { autofocus: true }));
    },
    onShow: function () { S.decor('menu'); }
  });

  /* --------------------------------------------------------------- settings */
  TV.screen('settings', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { sub: 'Настройки', hints: [['▲ ▼', 'выбор'], ['OK', 'изменить'], ['Назад', 'меню']] });
      var wrap = el('div', 'cn-settings', null, ui.body);
      var list = el('div', 'cn-settings-list', null, wrap);
      var side = el('div', 'cn-side cn-settings-side', null, wrap);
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
        recent: S.optionRow('Забыть сыгранные слова', function () {
          TV.store.remove('recent'); TV.toast('Готово: все слова снова новые'); self.paint();
        }, 'recent')
      };
      this.rows.sound.setAttribute('data-autofocus', '');
      var k;
      for (k in this.rows) { if (this.rows.hasOwnProperty(k)) { list.appendChild(this.rows[k]); } }
      el('div', 'tv-eyebrow', 'Словари', side);
      this.bigEl = el('div', 'cn-side-big', '', side);
      this.dataEl = el('p', 'cn-side-text', '', side);
      el('div', 'tv-eyebrow tv-mt-2', 'Победы', side);
      this.statEl = el('p', 'cn-side-text', '', side);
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
      var n1 = S.words('classic').length, n2 = S.words('kids').length;
      this.bigEl.textContent = (n1 + n2) + ' ' + S.plural(n1 + n2, 'слово', 'слова', 'слов');
      this.dataEl.textContent = 'Классика — ' + n1 + ', детский — ' + n2 + (S.festVisible() && S.hasFest() ? ', и праздничный набор-сюрприз' : '') + '. ' +
        (S.source === 'hub' ? 'Словари с хаба (codenames_words).' : (S.source === 'cache' ? 'Словари с хаба из памяти телевизора.' : 'Встроенные словари игры.')) +
        ' Свои слова можно добавить в codenames_words.json на домашнем сервере.';
      this.statEl.textContent = st.rounds ? 'Раундов: ' + st.rounds + '. Красные выиграли ' + (st.r || 0) + ', синие — ' + (st.b || 0) + '.' +
        (st.trap ? ' Чёрная карта сыграла ' + st.trap + ' ' + S.plural(st.trap, 'раз', 'раза', 'раз') + '.' : '') : 'Пока не сыграно ни одного раунда.';
    }
  });

  /* ------------------------------------------------------------ hub address */
  var DEFAULT_HUB = '192.168.55.78:8787';
  TV.screen('hubaddr', {
    render: function (root) {
      var self = this;
      this.value = S.hubHost();
      var ui = TV.layout(root, { sub: 'Адрес хаба', hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'нажать'], ['0–9', 'цифры с пульта'], ['Назад', 'отмена']] });
      var wrap = el('div', 'cn-addr', null, ui.body);
      var left = el('div', 'cn-addr-left', null, wrap);
      el('div', 'tv-eyebrow', 'Адрес домашнего сервера игр', left);
      this.display = el('div', 'cn-addr-display', '', left);
      el('p', 'tv-text tv-dim tv-mt-2', 'IP-адрес и порт сервера в домашней сети, например ' + DEFAULT_HUB + '. Этот же адрес открывают телефоны.', left);
      var row = el('div', 'tv-row tv-mt-3', null, left);
      row.appendChild(TV.button('Сохранить', function () { self.save(); }, 'tv-btn--primary', { id: 'save' }));
      row.appendChild(TV.button('По умолчанию', function () { self.value = DEFAULT_HUB; self.paint(); }, '', { id: 'def' }));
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

  /* ---------------------------------------------------------- game options */
  S.optsSummary = function () {
    var C = S.cfg;
    return [S.mode === 'fest' ? (C.festMix ? 'праздничные + обычные слова' : 'только праздничные слова') : 'слова: ' + S.variantName(C.set).toLowerCase(),
            'матч до ' + C.target + ' ' + S.plural(C.target, 'победы', 'побед', 'побед'),
            C.timer ? 'ход ' + (C.timer >= 120 ? (C.timer / 60) + ' мин' : C.timer + ' с') : 'без таймера',
            C.rotate ? 'капитаны по очереди' : 'капитаны постоянные']
      .join(' · ');
  };
  S.timerText = function (t) { return t ? (t % 60 === 0 ? (t / 60) + ' ' + S.plural(t / 60, 'минута', 'минуты', 'минут') : t + ' секунд') : 'без таймера'; };
  TV.screen('options', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { sub: 'Настройки игры', hints: [['▲ ▼', 'выбор'], ['OK', 'изменить'], ['Назад', 'к командам']] });
      var wrap = el('div', 'cn-settings', null, ui.body);
      var list = el('div', 'cn-settings-list cn-options', null, wrap);
      this.side = el('div', 'cn-side cn-settings-side', null, wrap);
      var C = S.cfg;
      this.rows = {
        set: S.optionRow('Слова', function () {
          if (S.mode === 'fest') { C.festMix = !C.festMix; } else { C.set = C.set === 'kids' ? 'classic' : 'kids'; }
          S.saveCfg(); self.paint();
        }, 'set'),
        target: S.optionRow('Матч', function () { C.target = S.cycle(S.TARGETS, C.target); S.saveCfg(); self.paint(); }, 'target'),
        timer: S.optionRow('Время на угадывание', function () { C.timer = S.cycle(S.TIMERS, C.timer); S.saveCfg(); self.paint(); }, 'timer'),
        confirm: S.optionRow('Выбор слова на телефоне', function () { C.confirm = !C.confirm; S.saveCfg(); self.paint(); }, 'confirm'),
        rotate: S.optionRow('Капитаны', function () { C.rotate = !C.rotate; S.saveCfg(); self.paint(); }, 'rotate')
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
      r.set.note.textContent = S.mode === 'fest' ? (C.festMix ? 'праздничные + обычные' : 'только праздничные') : S.variantName(C.set);
      r.target.note.textContent = ingame ? 'до ' + S.party.state().target + ' · идёт матч' : 'до ' + C.target + ' ' + S.plural(C.target, 'победы', 'побед', 'побед');
      r.timer.note.textContent = S.timerText(C.timer);
      r.confirm.note.textContent = C.confirm ? 'с подтверждением' : 'сразу';
      r.rotate.note.textContent = C.rotate ? 'меняются каждый раунд' : 'постоянные';
      S.disable(r.target, ingame);
    },
    explain: function (id) {
      var T = {
        set: S.mode === 'fest' ? ['Слова', 'Праздничный набор — сюрприз. Вперемешку с обычными словами играть интереснее: подсказки точнее.']
                              : ['Слова', 'Классика — многозначные слова для взрослых: ключ, коса, кран. Детский — простые слова, а чёрная карта зовётся «Ловушка».'],
        target: ['Матч', 'Сколько раундов нужно выиграть команде, чтобы забрать матч. Один раунд — минут десять–пятнадцать.'],
        timer: ['Время на угадывание', 'Сколько времени у команды после подсказки. Время вышло — ход переходит. Капитана не торопим.'],
        confirm: ['Выбор слова', 'С подтверждением телефон переспросит «Открыть?» — меньше случайных нажатий. Пока игрок думает, слово подсвечено на экране.'],
        rotate: ['Капитаны', 'По очереди — в каждом раунде капитаном становится следующий игрок команды. Постоянные — пока не смените в лобби.']
      };
      var t = T[id] || T.set;
      this.sideTitle.textContent = t[0];
      this.sideText.textContent = t[1];
    }
  });
})();
