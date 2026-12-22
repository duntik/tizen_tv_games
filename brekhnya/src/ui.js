/* «Брехня» — shared screens: home, how to play, settings, hub address, rubrics; festive decor; small UI helpers. */
(function () {
  'use strict';
  var B = Brek;
  var el = TV.el;

  /* ------------------------------------------------------------------ hub */
  B.hub = { ok: null };
  B.hubHost = function () { return String(Party.url()).replace(/^https?:\/\//, ''); };
  B.checkHub = function (cb) {
    Party.available(function (ok) { B.hub.ok = !!ok; if (cb) { cb(B.hub.ok); } });
  };

  /* a full-width settings row: label left, value right */
  B.optionRow = function (label, onPick, id) {
    var b = el('div', 'tv-btn tv-btn--wide tv-btn--left bn-opt');
    b.setAttribute('data-focus', '');
    if (id) { b.setAttribute('data-id', id); }
    el('span', 'bn-opt-label', label, b);
    b.note = el('span', 'tv-btn-note', '', b);
    b.addEventListener('click', function () { onPick(b); });
    return b;
  };
  B.disable = function (node, off) {
    node.classList.toggle('is-disabled', !!off);
    if (off) { node.setAttribute('data-disabled', ''); } else { node.removeAttribute('data-disabled'); }
  };
  B.stamp = function (text, cls, parent) { return el('div', 'bn-stamp ' + (cls || ''), text, parent); };
  /* the question as a headline: the blank is a black bar */
  B.headline = function (q, parent, cls, fill) {
    var h = el('div', 'bn-headline ' + (cls || ''), null, parent);
    var p = B.parts(q);
    h.appendChild(document.createTextNode(p[0]));
    el('span', 'bn-blank' + (fill ? ' is-filled' : ''), fill || '\u00a0', h);
    h.appendChild(document.createTextNode(p[1]));
    return h;
  };
  var MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  B.dateLine = function (short) { var d = B.today(); return d.getDate() + ' ' + MONTHS[d.getMonth()] + (short ? '' : ' ' + d.getFullYear()); };
  B.issueNo = function () { return TV.dayNumber(B.today()) + 1; };

  /* -------------------------------------------------------- festive decor
     One layer behind every screen: a garland along the top and a few dozen snowflakes moved by CSS transforms only.
     B.decor('menu') = festive whenever the season mode is visible; B.decor('game') = only in a festive game. */
  var decorEl = null, snowEl = null;
  function decorLayer() {
    if (decorEl) { return decorEl; }
    var stage = document.querySelector('.tv-stage');
    decorEl = el('div', 'bn-decor');
    decorEl.setAttribute('aria-hidden', 'true');
    var garland = el('div', 'bn-garland', null, decorEl);
    for (var g = 0; g < 32; g++) { el('i', 'bn-g' + (g % 3), null, garland); }
    snowEl = el('div', 'bn-snow', null, decorEl);
    var r = TV.rng('brek-snow');
    for (var i = 0; i < 40; i++) {
      var f = el('i', 'bn-flake bn-flake--' + (i % 3), null, snowEl);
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
  B.mode = 'normal';
  B.decor = function (kind) {
    var fest = B.festVisible() && (kind === 'menu' || B.mode === 'fest');
    var snow = fest && B.cfg.snow !== false;
    document.body.classList.toggle('bn-fest', fest);
    if (!fest && !decorEl) { return; }
    decorLayer();
    decorEl.hidden = !fest;
    snowEl.hidden = !snow;
  };
  B.decorState = function () {
    return { fest: document.body.classList.contains('bn-fest'), snow: !!(decorEl && !decorEl.hidden && !snowEl.hidden),
             flakes: decorEl ? decorEl.querySelectorAll('.bn-flake').length : 0 };
  };

  function tile(mark, title, sub, id, extra) {
    var t = el('div', 'tv-tile bn-tile ' + (extra || ''), [
      el('div', 'tv-tile-mark', mark),
      el('div', 'bn-tile-text', [el('div', 'tv-tile-title', title), el('div', 'tv-tile-sub', sub)])
    ]);
    t.setAttribute('data-focus', '');
    t.setAttribute('data-id', id);
    t.setAttribute('data-action', id);
    t.sub = t.querySelector('.tv-tile-sub');
    t.ttl = t.querySelector('.tv-tile-title');
    return t;
  }
  B.tile = tile;

  /* the masthead of the newspaper: used on the home screen */
  B.masthead = function (parent) {
    var wrap = el('div', 'bn-mast-wrap', null, parent);
    var m = el('div', 'bn-paper bn-mast', null, wrap);
    var strip = el('div', 'bn-mast-strip', null, m);
    var left = el('span', '', '', strip);
    var right = el('span', '', '', strip);
    el('div', 'bn-mast-name', 'БРЕХНЯ', m);
    el('div', 'bn-mast-rule', null, m);
    var lead = el('div', 'bn-mast-lead', 'Всё, что здесь написано, — чистая правда. Кроме того, что враньё.', m);
    var burst = el('div', 'bn-burst', null, wrap);
    var bt = el('div', 'bn-burst-text', null, burst);
    el('b', '', '100%', bt);
    el('span', '', 'правда*', bt);
    el('div', 'bn-mast-foot', '* не вся', m);
    return {
      paint: function () {
        var fest = B.festVisible();
        left.textContent = fest ? 'Праздничный выпуск' : 'Ежедневная жёлтая газета';
        right.textContent = '№ ' + B.issueNo() + ' · ' + B.dateLine(true);
        lead.textContent = fest ? 'Новогодние сенсации, о которых молчат даже снеговики.' :
          'Всё, что здесь написано, — чистая правда. Кроме того, что враньё.';
      }
    };
  };

  /* ------------------------------------------------------------------ home */
  TV.screen('home', {
    render: function (root) {
      root.classList.add('bn-home-screen');
      var ui = TV.layout(root, { hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'открыть'], ['Назад', 'выход']] });
      this.chipHub = el('div', 'tv-chip bn-hubchip', 'Хаб: проверяем…', ui.right);
      var home = el('div', 'bn-home', null, ui.body);
      var left = el('div', 'bn-home-left', null, home);
      this.mast = B.masthead(left);
      this.stats = el('div', 'tv-chips bn-home-stats', null, left);

      var menu = el('div', 'bn-home-menu tv-stagger', null, home);
      this.tPlay = tile('▶', 'Играть с телефонами', '', 'play', 'bn-tile--main tv-anim-rise');
      menu.appendChild(this.tPlay);
      this.fest = el('div', 'bn-festcard tv-anim-rise', null, menu);
      var fh = el('div', 'bn-festcard-head', null, this.fest);
      el('div', 'bn-festcard-mark', '\u2744', fh);
      var ft = el('div', 'bn-festcard-text', null, fh);
      el('div', 'bn-festcard-title', 'Новогодний выпуск', ft);
      this.festSub = el('div', 'bn-festcard-sub', '', ft);
      var fb = el('div', 'bn-festcard-btns', null, this.fest);
      this.bFestPhones = TV.button('С телефонами', null, 'bn-festbtn', { id: 'fest' });
      this.bFestPhones.setAttribute('data-action', 'fest');
      fb.appendChild(this.bFestPhones);
      var bp = TV.button('Газета с пультом', null, 'bn-festbtn', { id: 'festpaper' });
      bp.setAttribute('data-action', 'festpaper');
      fb.appendChild(bp);
      this.tPaper = tile('№', 'Газета дня', '', 'paper', 'tv-tile--row bn-tile--paper tv-anim-rise');
      menu.appendChild(this.tPaper);
      var row = el('div', 'bn-home-row', null, menu);
      row.appendChild(tile('?', 'Как играть', '', 'howto', 'tv-tile--row bn-tile--small tv-anim-rise'));
      row.appendChild(tile('≡', 'Настройки', '', 'settings', 'tv-tile--row bn-tile--small tv-anim-rise'));
      this.tPlay.setAttribute('data-autofocus', '');
      this.paint();
    },
    onShow: function () {
      var self = this;
      B.mode = 'normal';
      B.decor('menu');
      this.paint();
      B.checkHub(function () { if (TV.current().name === 'home') { self.paint(); } });
    },
    paint: function () {
      var fest = B.festVisible(), saved = B.party.resumable(), st = TV.store.get('stats', {}) || {}, hub = B.hub;
      this.mast.paint();
      this.chipHub.className = 'tv-chip bn-hubchip' + (hub.ok ? ' is-ok' : (hub.ok === false ? ' is-down' : ''));
      this.chipHub.textContent = hub.ok ? 'Хаб на связи' : (hub.ok === false ? 'Хаб недоступен' : 'Хаб: проверяем…');
      this.fest.hidden = !fest;
      document.querySelector('.tv-stage').classList.toggle('bn-has-fest', fest);
      var f = TV.focused();
      if (!fest && f && this.fest.contains(f)) { TV.focus(this.tPlay, true); }
      var nf = B.itemsOf([B.FEST_CAT]).length;
      this.festSub.textContent = nf + ' праздничных ' + B.plural(nf, 'вопрос', 'вопроса', 'вопросов') + ' — сюрприз';
      this.tPlay.classList.toggle('is-unavail', hub.ok === false);
      this.bFestPhones.classList.toggle('is-unavail', hub.ok === false);
      if (hub.ok === false) {
        this.tPlay.sub.textContent = 'Недоступно: домашний сервер игр не отвечает. OK — проверить ещё раз';
      } else if (saved) {
        this.tPlay.ttl.textContent = 'Продолжить игру';
        this.tPlay.sub.textContent = 'Вопрос ' + Math.max(1, saved.qi + 1) + ' из ' + saved.plan.length + ' · код комнаты ' + saved.code;
      } else {
        this.tPlay.ttl.textContent = 'Играть с телефонами';
        this.tPlay.sub.textContent = hub.ok === null ? 'Ищем домашний сервер игр…' : 'От 3 до 8 игроков. Каждый врёт со своего телефона';
      }
      if (!saved) { this.tPlay.ttl.textContent = 'Играть с телефонами'; }
      var today = B.paper.todayResult();
      this.tPaper.sub.textContent = today ? 'Сегодня: ' + today.score + ' из ' + today.total + '. Завтра — новый выпуск' : 'Один пульт: найди правду среди брехни';
      TV.clear(this.stats);
      var n = B.normalCats().length ? B.itemsOf(B.activeCats()).length : 0;
      el('div', 'tv-chip', ['Фактов в редакции', el('b', '', String(B.data.items.length))], this.stats);
      if (st.games) { el('div', 'tv-chip', ['Сыграно игр', el('b', '', String(st.games))], this.stats); }
      var ps = TV.store.get('paperStreak', null);
      if (ps && ps.n > 1) { el('div', 'tv-chip', ['Газета дня подряд', el('b', '', String(ps.n))], this.stats); }
      return n;
    },
    openLobby: function (fest) {
      var saved = B.party.resumable();
      B.mode = (saved ? saved.fest : fest) ? 'fest' : 'normal';
      TV.go('lobby');
    },
    tryPlay: function (fest) {
      var self = this;
      if (B.hub.ok) { this.openLobby(fest); return; }
      TV.toast('Проверяем хаб…', 1200);
      B.checkHub(function (ok) {
        if (TV.current().name !== 'home') { return; }
        self.paint();
        if (ok) { self.openLobby(fest); return; }
        TV.dialog({
          title: 'Хаб не отвечает',
          text: 'В «Брехню» играют с телефонами: каждый пишет свою ложь у себя. Для этого нужен домашний сервер игр по адресу ' +
                B.hubHost() + '. Проверь, что он включён и телевизор в той же сети Wi-Fi. А пока можно почитать «Газету дня» с пультом.',
          buttons: [
            { label: 'Проверить снова', primary: true, onPick: function () { self.tryPlay(fest); } },
            { label: 'Газета дня', onPick: function () { B.paper.open('daily'); } },
            { label: 'Адрес хаба', onPick: function () { TV.go('hubaddr'); } },
            { label: 'Закрыть' }
          ]
        });
      });
    },
    actions: {
      play: function () { this.tryPlay(false); },
      fest: function () { this.tryPlay(true); },
      festpaper: function () { B.paper.open('fest'); },
      paper: function () { B.paper.open('daily'); },
      howto: function () { TV.go('howto'); },
      settings: function () { TV.go('settings'); }
    }
  });

  /* ------------------------------------------------------------ how to play */
  var HOWTO = [
    { n: '1', title: 'Сенсация', text: 'На экране — странный, но правдивый факт с пропуском.', ex: true },
    { n: '2', title: 'Соври', text: 'Каждый пишет на телефоне правдоподобную ложь. Случайно написал правду — телефон попросит другое.' },
    { n: '3', title: 'Найди правду', text: 'Все ответы перемешаны. Выбери настоящий — свой выбрать нельзя. Можно лайкнуть самую смешную брехню.' },
    { n: '4', title: 'Очки', text: '1000 — за правду, 500 — за каждого, кто купился на твою ложь, 100 — за лайк. Во втором раунде ×2, в финале ×3.' }
  ];
  TV.screen('howto', {
    render: function (root) {
      var ui = TV.layout(root, { sub: 'Как играть', hints: [['OK', 'понятно'], ['Назад', 'меню']] });
      var grid = el('div', 'bn-howto tv-stagger', null, ui.body);
      for (var i = 0; i < HOWTO.length; i++) {
        var c = el('div', 'bn-paper bn-howto-card tv-anim-rise', null, grid);
        var head = el('div', 'bn-howto-head', null, c);
        el('div', 'bn-howto-n', HOWTO[i].n, head);
        el('div', 'bn-howto-title', HOWTO[i].title, head);
        el('p', 'bn-howto-text', HOWTO[i].text, c);
        if (HOWTO[i].ex) { B.headline('В Японии есть кафе, где гладят ____.', c, 'bn-howto-ex'); }
      }
      var bottom = el('div', 'bn-howto-bottom', null, ui.body);
      el('p', 'bn-howto-note', 'Нужны телефоны (3–8 игроков) и домашний сервер игр. Без них — «Газета дня»: правду среди брехни ищешь с пультом.', bottom);
      bottom.appendChild(TV.button('Понятно', function () { TV.back(); }, 'tv-btn--primary', { autofocus: true }));
    },
    onShow: function () { B.decor('menu'); }
  });

  /* --------------------------------------------------------------- settings */
  TV.screen('settings', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { sub: 'Настройки', hints: [['▲ ▼', 'выбор'], ['OK', 'изменить'], ['Назад', 'меню']] });
      var wrap = el('div', 'bn-settings', null, ui.body);
      var list = el('div', 'bn-settings-list', null, wrap);
      var side = el('div', 'bn-paper bn-settings-side', null, wrap);
      this.rows = {
        sound: B.optionRow('Звук', function () { TV.sound(!TV.sound()); self.paint(); }, 'sound'),
        fest: B.optionRow('Новогодний режим', function () {
          B.cfg.fest = B.cfg.fest === 'auto' ? 'on' : (B.cfg.fest === 'on' ? 'off' : 'auto');
          B.saveCfg(); B.decor('menu'); self.paint();
        }, 'fest'),
        snow: B.optionRow('Снег', function () { B.cfg.snow = B.cfg.snow === false; B.saveCfg(); B.decor('menu'); self.paint(); }, 'snow'),
        hub: B.optionRow('Хаб', function () {
          self.rows.hub.note.textContent = 'проверяем…';
          B.checkHub(function () { if (TV.current().name === 'settings') { self.paint(); } });
        }, 'hub'),
        addr: B.optionRow('Адрес хаба', function () { TV.go('hubaddr'); }, 'addr'),
        recent: B.optionRow('Забыть сыгранные вопросы', function () {
          TV.store.remove('recent'); TV.toast('Готово: все вопросы снова свежие'); self.paint();
        }, 'recent')
      };
      this.rows.sound.setAttribute('data-autofocus', '');
      for (var k in this.rows) { if (this.rows.hasOwnProperty(k)) { list.appendChild(this.rows[k]); } }
      el('div', 'bn-side-kicker', 'Редакция', side);
      this.bigEl = el('div', 'bn-side-big', '', side);
      this.dataEl = el('p', 'bn-side-text', '', side);
      el('div', 'bn-side-kicker tv-mt-2', 'Архив', side);
      this.statEl = el('p', 'bn-side-text', '', side);
      this.paint();
    },
    onShow: function () { B.decor('menu'); this.paint(); },
    paint: function () {
      var r = this.rows, st = TV.store.get('stats', {}) || {};
      r.sound.note.textContent = TV.sound() ? 'включён' : 'выключен';
      r.fest.note.textContent = B.cfg.fest === 'on' ? 'всегда' : (B.cfg.fest === 'off' ? 'выключен' : 'авто: 1 дек – 15 янв');
      r.snow.note.textContent = B.cfg.snow === false ? 'выключен' : 'идёт';
      B.disable(r.snow, !B.festVisible());
      if (!B.festVisible()) { r.snow.note.textContent = 'только в праздник'; }
      r.hub.note.textContent = B.hub.ok ? 'на связи' : (B.hub.ok === false ? 'не отвечает' : 'не проверен');
      r.addr.note.textContent = B.hubHost();
      var recent = TV.store.get('recent', []) || [];
      r.recent.note.textContent = recent.length ? 'сыграно ' + recent.length : 'пусто';
      var n = B.data.items.length;
      this.bigEl.textContent = n + ' ' + B.plural(n, 'факт', 'факта', 'фактов');
      this.dataEl.textContent = (B.source === 'hub' ? 'Свежий набор с хаба.' : (B.source === 'cache' ? 'Набор с хаба из памяти телевизора.' : 'Встроенный набор игры.')) +
        ' Свои вопросы можно добавить в brekhnya_facts.json на домашнем сервере.';
      this.statEl.textContent = st.games ? 'Игр: ' + st.games + '.' + (st.best ? ' Рекорд: ' + st.best.name + ' — ' + B.fmt(st.best.score) + '.' : '') +
        (st.lastWinner ? ' Последний главный брехун: ' + st.lastWinner + '.' : '') : 'Пока не сыграно ни одной игры с телефонами.';
    }
  });

  /* ------------------------------------------------------------ hub address */
  var DEFAULT_HUB = '192.168.55.78:8787';
  TV.screen('hubaddr', {
    render: function (root) {
      var self = this;
      this.value = B.hubHost();
      var ui = TV.layout(root, { sub: 'Адрес хаба', hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'нажать'], ['0–9', 'цифры с пульта'], ['Назад', 'отмена']] });
      var wrap = el('div', 'bn-addr', null, ui.body);
      var left = el('div', 'bn-addr-left', null, wrap);
      el('div', 'bn-side-kicker', 'Адрес домашнего сервера игр', left);
      this.display = el('div', 'bn-addr-display', '', left);
      el('p', 'tv-text tv-dim tv-mt-2', 'IP-адрес и порт сервера в домашней сети, например ' + DEFAULT_HUB + '. Этот же адрес открывают телефоны.', left);
      var row = el('div', 'tv-row tv-mt-3', null, left);
      row.appendChild(TV.button('Сохранить', function () { self.save(); }, 'tv-btn--primary', { id: 'save' }));
      row.appendChild(TV.button('По умолчанию', function () { self.value = DEFAULT_HUB; self.paint(); }, '', { id: 'def' }));
      var pad = el('div', 'bn-addr-pad', null, wrap);
      var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', ':', '⌫'];
      for (var i = 0; i < keys.length; i++) { pad.appendChild(key(keys[i])); }
      function key(ch) {
        var k = el('div', 'tv-key' + (ch === '⌫' ? ' tv-key--wide bn-key-del' : ''), ch);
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
    paint: function () { this.display.textContent = this.value || ' '; this.display.classList.toggle('is-invalid', !this.valid()); },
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
      B.hub.ok = null;
      TV.toast('Адрес сохранён');
      TV.back();
      B.checkHub(function () { var c = TV.current(); if (c && c.name === 'settings') { TV.refresh(); } });
    },
    onShow: function () { B.decor('menu'); },
    onKey: function (key) { var d = TV.digit(key); if (d >= 0) { this.type(String(d)); return true; } return false; }
  });

  /* ---------------------------------------------------------------- rubrics */
  TV.screen('cats', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { sub: 'Рубрики', hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'отметить'], ['Назад', 'готово']] });
      el('p', 'tv-lead', 'Из отмеченных рубрик игроки будут выбирать тему вопроса.', ui.body);
      var grid = el('div', 'bn-cats tv-mt-2', null, ui.body);
      this.tiles = {};
      var cats = B.normalCats(), i;
      for (i = 0; i < cats.length; i++) { add(cats[i]); }
      function add(c) {
        var n = B.itemsOf([c.id]).length;
        var t = el('div', 'bn-cat', null, grid);
        t.setAttribute('data-focus', '');
        t.setAttribute('data-id', 'c-' + c.id);
        t.box = el('div', 'bn-cat-box', '', t);
        var tx = el('div', 'bn-cat-text', null, t);
        el('div', 'bn-cat-name', c.name, tx);
        el('div', 'bn-cat-n', n + ' ' + B.plural(n, 'факт', 'факта', 'фактов'), tx);
        t.addEventListener('click', function () { self.toggle(c.id); });
        self.tiles[c.id] = t;
      }
      grid.firstChild.setAttribute('data-autofocus', '');
      this.count = el('p', 'tv-text tv-dim tv-mt-2', '', ui.body);
      this.paint();
    },
    onShow: function () { B.decor('game'); },
    toggle: function (id) {
      var list = B.activeCats().slice(), i = list.indexOf(id);
      if (i >= 0) {
        if (list.length <= 3) { TV.sfx('bad'); TV.toast('Нужно хотя бы три рубрики — из них выбирают тему'); return; }
        list.splice(i, 1);
      } else { list.push(id); }
      B.setActiveCats(list);
      this.paint();
    },
    paint: function () {
      var list = B.activeCats(), id;
      for (id in this.tiles) {
        if (!this.tiles.hasOwnProperty(id)) { continue; }
        var on = list.indexOf(id) >= 0;
        this.tiles[id].classList.toggle('is-on', on);
        this.tiles[id].box.textContent = on ? '✓' : '';
      }
      var n = B.itemsOf(list).length;
      this.count.textContent = 'В игре ' + list.length + ' ' + B.plural(list.length, 'рубрика', 'рубрики', 'рубрик') + ' и ' + n + ' ' + B.plural(n, 'факт', 'факта', 'фактов') + '.';
    }
  });
})();
