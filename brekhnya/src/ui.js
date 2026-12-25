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
  var MONTHS = [L('января', 'January'), L('февраля', 'February'), L('марта', 'March'), L('апреля', 'April'), L('мая', 'May'), L('июня', 'June'), L('июля', 'July'), L('августа', 'August'), L('сентября', 'September'), L('октября', 'October'), L('ноября', 'November'), L('декабря', 'December')];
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
    el('div', 'bn-mast-name', L('БРЕХНЯ', 'BALONEY'), m);
    el('div', 'bn-mast-rule', null, m);
    var lead = el('div', 'bn-mast-lead', L('Всё, что здесь написано, — чистая правда. Кроме того, что враньё.', 'Everything printed here is the honest truth. Except the lies.'), m);
    var burst = el('div', 'bn-burst', null, wrap);
    var bt = el('div', 'bn-burst-text', null, burst);
    el('b', '', '100%', bt);
    el('span', '', L('правда*', 'true*'), bt);
    el('div', 'bn-mast-foot', L('* не вся', '* not all of it'), m);
    return {
      paint: function () {
        var fest = B.festVisible();
        left.textContent = fest ? L('Праздничный выпуск', 'Festive issue') : L('Ежедневная жёлтая газета', 'The daily tabloid');
        right.textContent = L('№ ', 'No. ') + B.issueNo() + ' · ' + B.dateLine(true);
        lead.textContent = fest ? L('Новогодние сенсации, о которых молчат даже снеговики.', 'Christmas scoops even the snowmen keep quiet about.') :
          L('Всё, что здесь написано, — чистая правда. Кроме того, что враньё.', 'Everything printed here is the honest truth. Except the lies.');
      }
    };
  };

  /* ------------------------------------------------------------------ home */
  TV.screen('home', {
    render: function (root) {
      root.classList.add('bn-home-screen');
      var ui = TV.layout(root, { hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('открыть', 'open')], [L('Назад', 'Back'), L('выход', 'exit')]] });
      ui.right.appendChild(langButton('tv-btn--small bn-lang'));
      this.chipHub = el('div', 'tv-chip bn-hubchip', L('Хаб: проверяем…', 'Hub: checking…'), ui.right);
      var home = el('div', 'bn-home', null, ui.body);
      var left = el('div', 'bn-home-left', null, home);
      this.mast = B.masthead(left);
      this.stats = el('div', 'tv-chips bn-home-stats', null, left);

      var menu = el('div', 'bn-home-menu tv-stagger', null, home);
      this.tPlay = tile('▶', L('Играть с телефонами', 'Play with phones'), '', 'play', 'bn-tile--main tv-anim-rise');
      menu.appendChild(this.tPlay);
      this.fest = el('div', 'bn-festcard tv-anim-rise', null, menu);
      var fh = el('div', 'bn-festcard-head', null, this.fest);
      el('div', 'bn-festcard-mark', '\u2744', fh);
      var ft = el('div', 'bn-festcard-text', null, fh);
      el('div', 'bn-festcard-title', L('Новогодний выпуск', 'Christmas issue'), ft);
      this.festSub = el('div', 'bn-festcard-sub', '', ft);
      var fb = el('div', 'bn-festcard-btns', null, this.fest);
      this.bFestPhones = TV.button(L('С телефонами', 'With phones'), null, 'bn-festbtn', { id: 'fest' });
      this.bFestPhones.setAttribute('data-action', 'fest');
      fb.appendChild(this.bFestPhones);
      var bp = TV.button(L('Газета с пультом', 'Remote only'), null, 'bn-festbtn', { id: 'festpaper' });
      bp.setAttribute('data-action', 'festpaper');
      fb.appendChild(bp);
      this.tPaper = tile('№', L('Газета дня', 'Daily Paper'), '', 'paper', 'tv-tile--row bn-tile--paper tv-anim-rise');
      menu.appendChild(this.tPaper);
      var row = el('div', 'bn-home-row', null, menu);
      row.appendChild(tile('?', L('Как играть', 'Rules'), '', 'howto', 'tv-tile--row bn-tile--small tv-anim-rise'));
      row.appendChild(tile('≡', L('Настройки', 'Settings'), '', 'settings', 'tv-tile--row bn-tile--small tv-anim-rise'));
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
      this.chipHub.textContent = hub.ok ? L('Хаб на связи', 'Hub online') : (hub.ok === false ? L('Хаб недоступен', 'Hub unavailable') : L('Хаб: проверяем…', 'Hub: checking…'));
      this.fest.hidden = !fest;
      document.querySelector('.tv-stage').classList.toggle('bn-has-fest', fest);
      var f = TV.focused();
      if (!fest && f && this.fest.contains(f)) { TV.focus(this.tPlay, true); }
      var nf = B.itemsOf([B.FEST_CAT]).length;
      this.festSub.textContent = nf + L(' праздничных ', ' festive ') + B.plural(nf, L('вопрос', 'question'), L('вопроса', 'questions'), L('вопросов', 'questions')) + L(' — сюрприз', ' — a surprise');
      this.tPlay.classList.toggle('is-unavail', hub.ok === false);
      this.bFestPhones.classList.toggle('is-unavail', hub.ok === false);
      if (hub.ok === false) {
        this.tPlay.sub.textContent = L('Недоступно: домашний сервер игр не отвечает. OK — проверить ещё раз', 'Unavailable: the home game server isn\'t responding. OK — check again');
      } else if (saved) {
        this.tPlay.ttl.textContent = L('Продолжить игру', 'Continue game');
        this.tPlay.sub.textContent = L('Вопрос ', 'Question ') + Math.max(1, saved.qi + 1) + L(' из ', ' of ') + saved.plan.length + L(' · код комнаты ', ' · room code ') + saved.code;
      } else {
        this.tPlay.ttl.textContent = L('Играть с телефонами', 'Play with phones');
        this.tPlay.sub.textContent = hub.ok === null ? L('Ищем домашний сервер игр…', 'Looking for the home game server…') : L('От 3 до 8 игроков. Каждый врёт со своего телефона', '3 to 8 players. Everyone fibs from their own phone');
      }
      if (!saved) { this.tPlay.ttl.textContent = L('Играть с телефонами', 'Play with phones'); }
      var today = B.paper.todayResult();
      this.tPaper.sub.textContent = today ? L('Сегодня: ', 'Today: ') + today.score + L(' из ', ' of ') + today.total + L('. Завтра — новый выпуск', '. New issue tomorrow') : L('Один пульт: найди правду среди брехни', 'One remote: find the truth among the baloney');
      TV.clear(this.stats);
      var n = B.normalCats().length ? B.itemsOf(B.activeCats()).length : 0;
      el('div', 'tv-chip', [L('Фактов в редакции', 'Facts in the newsroom'), el('b', '', String(B.data.items.length))], this.stats);
      if (st.games) { el('div', 'tv-chip', [L('Сыграно игр', 'Games played'), el('b', '', String(st.games))], this.stats); }
      var ps = TV.store.get('paperStreak', null);
      if (ps && ps.n > 1) { el('div', 'tv-chip', [L('Газета дня подряд', 'Daily Paper streak'), el('b', '', String(ps.n))], this.stats); }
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
      TV.toast(L('Проверяем хаб…', 'Checking the hub…'), 1200);
      B.checkHub(function (ok) {
        if (TV.current().name !== 'home') { return; }
        self.paint();
        if (ok) { self.openLobby(fest); return; }
        TV.dialog({
          title: L('Хаб не отвечает', 'The hub isn\'t responding'),
          text: L('В «Брехню» играют с телефонами: каждый пишет свою ложь у себя. Для этого нужен домашний сервер игр по адресу ', 'Baloney is played with phones: everyone writes their own lie on their own phone. That needs the home game server at ') +
                B.hubHost() + L('. Проверь, что он включён и телевизор в той же сети Wi-Fi. А пока можно почитать «Газету дня» с пультом.', '. Check it\'s switched on and the TV is on the same Wi-Fi. Meanwhile you can read the Daily Paper with the remote.'),
          buttons: [
            { label: L('Проверить снова', 'Check again'), primary: true, onPick: function () { self.tryPlay(fest); } },
            { label: L('Газета дня', 'Daily Paper'), onPick: function () { B.paper.open('daily'); } },
            { label: L('Адрес хаба', 'Hub address'), onPick: function () { TV.go('hubaddr'); } },
            { label: L('Закрыть', 'Close') }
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
    { n: '1', title: L('Сенсация', 'Scoop'), text: L('На экране — странный, но правдивый факт с пропуском.', 'The screen shows a strange but true fact with a blank.'), ex: true },
    { n: '2', title: L('Соври', 'Fib'), text: L('Каждый пишет на телефоне правдоподобную ложь. Случайно написал правду — телефон попросит другое.', 'Everyone writes a believable lie on their phone. Typed the truth by accident? The phone asks for something else.') },
    { n: '3', title: L('Найди правду', 'Find the truth'), text: L('Все ответы перемешаны. Выбери настоящий — свой выбрать нельзя. Можно лайкнуть самую смешную брехню.', 'All the answers are shuffled. Pick the real one — you can\'t pick your own. You can like the funniest fib.') },
    { n: '4', title: L('Очки', 'Points'), text: L('1000 — за правду, 500 — за каждого, кто купился на твою ложь, 100 — за лайк. Во втором раунде ×2, в финале ×3.', '1000 for the truth, 500 for everyone who fell for your lie, 100 for a like. Round 2 is ×2, the final ×3.') }
  ];
  TV.screen('howto', {
    render: function (root) {
      var ui = TV.layout(root, { sub: L('Как играть', 'How to play'), hints: [['OK', L('понятно', 'got it')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var grid = el('div', 'bn-howto tv-stagger', null, ui.body);
      for (var i = 0; i < HOWTO.length; i++) {
        var c = el('div', 'bn-paper bn-howto-card tv-anim-rise', null, grid);
        var head = el('div', 'bn-howto-head', null, c);
        el('div', 'bn-howto-n', HOWTO[i].n, head);
        el('div', 'bn-howto-title', HOWTO[i].title, head);
        el('p', 'bn-howto-text', HOWTO[i].text, c);
        if (HOWTO[i].ex) { B.headline(L('В Японии есть кафе, где гладят ____.', 'In Japan there are cafés where you can stroke ____.'), c, 'bn-howto-ex'); }
      }
      var bottom = el('div', 'bn-howto-bottom', null, ui.body);
      el('p', 'bn-howto-note', L('Нужны телефоны (3–8 игроков) и домашний сервер игр. Без них — «Газета дня»: правду среди брехни ищешь с пультом.', 'You need phones (3–8 players) and the home game server. Without them, play the Daily Paper: find the truth among the baloney with the remote.'), bottom);
      bottom.appendChild(TV.button(L('Понятно', 'Got it'), function () { TV.back(); }, 'tv-btn--primary', { autofocus: true }));
    },
    onShow: function () { B.decor('menu'); }
  });

  /* --------------------------------------------------------------- settings */
  TV.screen('settings', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { sub: L('Настройки', 'Settings'), hints: [['▲ ▼', L('выбор', 'select')], ['OK', L('изменить', 'change')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var wrap = el('div', 'bn-settings', null, ui.body);
      var list = el('div', 'bn-settings-list', null, wrap);
      var side = el('div', 'bn-paper bn-settings-side', null, wrap);
      this.rows = {
        lang: B.optionRow('Language / Язык', function () { setLang(LANG === 'en' ? 'ru' : 'en'); }, 'lang-row'),
        sound: B.optionRow(L('Звук', 'Sound'), function () { TV.sound(!TV.sound()); self.paint(); }, 'sound'),
        fest: B.optionRow(L('Новогодний режим', 'Christmas mode'), function () {
          B.cfg.fest = B.cfg.fest === 'auto' ? 'on' : (B.cfg.fest === 'on' ? 'off' : 'auto');
          B.saveCfg(); B.decor('menu'); self.paint();
        }, 'fest'),
        snow: B.optionRow(L('Снег', 'Snow'), function () { B.cfg.snow = B.cfg.snow === false; B.saveCfg(); B.decor('menu'); self.paint(); }, 'snow'),
        hub: B.optionRow(L('Хаб', 'Hub'), function () {
          self.rows.hub.note.textContent = L('проверяем…', 'checking…');
          B.checkHub(function () { if (TV.current().name === 'settings') { self.paint(); } });
        }, 'hub'),
        addr: B.optionRow(L('Адрес хаба', 'Hub address'), function () { TV.go('hubaddr'); }, 'addr'),
        recent: B.optionRow(L('Забыть сыгранные вопросы', 'Forget played questions'), function () {
          TV.store.remove('recent'); TV.toast(L('Готово: все вопросы снова свежие', 'Done: all questions are fresh again')); self.paint();
        }, 'recent')
      };
      this.rows.lang.setAttribute('data-autofocus', '');
      for (var k in this.rows) { if (this.rows.hasOwnProperty(k)) { list.appendChild(this.rows[k]); } }
      el('div', 'bn-side-kicker', L('Редакция', 'Newsroom'), side);
      this.bigEl = el('div', 'bn-side-big', '', side);
      this.dataEl = el('p', 'bn-side-text', '', side);
      el('div', 'bn-side-kicker tv-mt-2', L('Архив', 'Archive'), side);
      this.statEl = el('p', 'bn-side-text', '', side);
      this.paint();
    },
    onShow: function () { B.decor('menu'); this.paint(); },
    paint: function () {
      var r = this.rows, st = TV.store.get('stats', {}) || {};
      r.lang.note.textContent = LANG === 'en' ? 'English' : 'Русский';
      r.sound.note.textContent = TV.sound() ? L('включён', 'on') : L('выключен', 'off');
      r.fest.note.textContent = B.cfg.fest === 'on' ? L('всегда', 'always on') : (B.cfg.fest === 'off' ? L('выключен', 'off') : L('авто: 1 дек – 15 янв', 'auto: 1 Dec – 15 Jan'));
      r.snow.note.textContent = B.cfg.snow === false ? L('выключен', 'off') : L('идёт', 'falling');
      B.disable(r.snow, !B.festVisible());
      if (!B.festVisible()) { r.snow.note.textContent = L('только в праздник', 'festive only'); }
      r.hub.note.textContent = B.hub.ok ? L('на связи', 'online') : (B.hub.ok === false ? L('не отвечает', 'not responding') : L('не проверен', 'not checked'));
      r.addr.note.textContent = B.hubHost();
      var recent = TV.store.get('recent', []) || [];
      r.recent.note.textContent = recent.length ? L('сыграно ', 'played ') + recent.length : L('пусто', 'empty');
      var n = B.data.items.length;
      this.bigEl.textContent = n + ' ' + B.plural(n, L('факт', 'fact'), L('факта', 'facts'), L('фактов', 'facts'));
      this.dataEl.textContent = (B.source === 'hub' ? L('Свежий набор с хаба.', 'A fresh set from the hub.') : (B.source === 'cache' ? L('Набор с хаба из памяти телевизора.', 'The hub\'s set from the TV\'s memory.') : L('Встроенный набор игры.', 'The game\'s built-in set.'))) +
        L(' Свои вопросы можно добавить в brekhnya_facts.json на домашнем сервере.', ' You can add your own questions to brekhnya_facts.json on the home server.');
      this.statEl.textContent = st.games ? L('Игр: ', 'Games: ') + st.games + '.' + (st.best ? L(' Рекорд: ', ' Record: ') + st.best.name + ' — ' + B.fmt(st.best.score) + '.' : '') +
        (st.lastWinner ? L(' Последний главный брехун: ', ' Last Chief Fibber: ') + st.lastWinner + '.' : '') : L('Пока не сыграно ни одной игры с телефонами.', 'No games with phones played yet.');
    }
  });

  /* ------------------------------------------------------------ hub address */
  var DEFAULT_HUB = '192.168.55.78:8787';
  TV.screen('hubaddr', {
    render: function (root) {
      var self = this;
      this.value = B.hubHost();
      var ui = TV.layout(root, { sub: L('Адрес хаба', 'Hub address'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], ['0–9', L('цифры с пульта', 'remote digits')], [L('Назад', 'Back'), L('отмена', 'cancel')]] });
      var wrap = el('div', 'bn-addr', null, ui.body);
      var left = el('div', 'bn-addr-left', null, wrap);
      el('div', 'bn-side-kicker', L('Адрес домашнего сервера игр', 'Home game server address'), left);
      this.display = el('div', 'bn-addr-display', '', left);
      el('p', 'tv-text tv-dim tv-mt-2', L('IP-адрес и порт сервера в домашней сети, например ', 'The server\'s IP address and port on your home network, e.g. ') + DEFAULT_HUB + L('. Этот же адрес открывают телефоны.', '. Phones open the same address.'), left);
      var row = el('div', 'tv-row tv-mt-3', null, left);
      row.appendChild(TV.button(L('Сохранить', 'Save'), function () { self.save(); }, 'tv-btn--primary', { id: 'save' }));
      row.appendChild(TV.button(L('По умолчанию', 'Default'), function () { self.value = DEFAULT_HUB; self.paint(); }, '', { id: 'def' }));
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
      if (!this.valid()) { TV.sfx('bad'); TV.toast(L('Нужен адрес вида 192.168.1.10:8787', 'Use an address like 192.168.1.10:8787')); return; }
      var url = 'http://' + this.value;
      TV.store.set('hub', url);
      Party.configure({ url: url, remember: true });
      B.hub.ok = null;
      TV.toast(L('Адрес сохранён', 'Address saved'));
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
      var ui = TV.layout(root, { sub: L('Рубрики', 'Topics'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('отметить', 'tick')], [L('Назад', 'Back'), L('готово', 'done')]] });
      el('p', 'tv-lead', L('Из отмеченных рубрик игроки будут выбирать тему вопроса.', 'Players choose each question\'s topic from the ticked ones.'), ui.body);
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
        el('div', 'bn-cat-n', n + ' ' + B.plural(n, L('факт', 'fact'), L('факта', 'facts'), L('фактов', 'facts')), tx);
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
        if (list.length <= 3) { TV.sfx('bad'); TV.toast(L('Нужно хотя бы три рубрики — из них выбирают тему', 'Keep at least three topics — players choose from them')); return; }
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
      this.count.textContent = L('В игре ', 'In play: ') + list.length + ' ' + B.plural(list.length, L('рубрика', 'topic'), L('рубрики', 'topics'), L('рубрик', 'topics')) + L(' и ', ' and ') + n + ' ' + B.plural(n, L('факт', 'fact'), L('факта', 'facts'), L('фактов', 'facts')) + '.';
    }
  });
})();
