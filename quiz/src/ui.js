/* «Квиз» — shared screens: home, how to play, settings, hub address, categories, final. */
(function () {
  'use strict';
  var Q = Quiz, L = Quiz.L;
  var el = TV.el;

  Q.color = function (name) { return (window.Party && Party.colors[name]) || '#8b5cf6'; };

  /* hub state shared by the screens */
  Q.hub = { ok: null, checking: false };
  Q.hubHost = function () { return String(Party.url()).replace(/^https?:\/\//, ''); };
  Q.checkHub = function (cb) {
    Q.hub.checking = true;
    Party.available(function (ok) {
      Q.hub.ok = !!ok;
      Q.hub.checking = false;
      if (cb) { cb(Q.hub.ok); }
    });
  };

  /* a full-width settings row: label on the left, current value on the right */
  Q.optionRow = function (label, value, onPick, id) {
    var b = el('div', 'tv-btn tv-btn--wide tv-btn--left qz-opt');
    b.setAttribute('data-focus', '');
    if (id) { b.setAttribute('data-id', id); }
    el('span', 'qz-opt-label', label, b);
    b.note = el('span', 'tv-btn-note', value, b);
    b.addEventListener('click', function () { onPick(b); });
    return b;
  };

  function tile(mark, title, sub, id, extra) {
    var t = el('div', 'tv-tile ' + (extra || ''), [
      el('div', 'tv-tile-mark', mark),
      el('div', 'tv-tile-title', title),
      el('div', 'tv-tile-sub', sub)
    ]);
    t.setAttribute('data-focus', '');
    t.setAttribute('data-id', id);
    t.setAttribute('data-action', id);
    t.sub = t.lastChild;
    return t;
  }

  /* ------------------------------------------------------- festive decor
     One layer for the whole app, first child of the stage, so it is always BEHIND the screens: snow (a few dozen
     dots moved by CSS transform animations — no canvas, no blur) and a garland along the top edge.
     Q.decor(kind): kind = 'menu' (home and its sub-screens: festive whenever the mode is visible),
     'game' (festive only in the festive mode), 'question' (festive colours but no snow over a question). */
  var decorEl = null, snowEl = null;
  function decorLayer() {
    if (decorEl) { return decorEl; }
    var stage = document.querySelector('.tv-stage');
    decorEl = el('div', 'qz-decor');
    decorEl.setAttribute('aria-hidden', 'true');
    var garland = el('div', 'qz-garland', null, decorEl);
    for (var g = 0; g < 34; g++) { el('i', 'qz-g' + (g % 3) + (g % 2 ? ' is-b' : ''), null, garland); }
    snowEl = el('div', 'qz-snow', null, decorEl);
    var r = TV.rng('quiz-snow');
    for (var i = 0; i < 42; i++) {
      var f = el('i', 'qz-flake qz-flake--' + (i % 3), null, snowEl);
      var size = 6 + Math.round(r() * 12);
      f.style.left = Math.round(r() * 1880) + 'px';
      f.style.width = size + 'px';
      f.style.height = size + 'px';
      f.style.opacity = String(Math.round((0.35 + r() * 0.55) * 100) / 100);
      var dur = 9 + r() * 10;
      f.style.animationDuration = dur.toFixed(1) + 's';
      f.style.animationDelay = (-r() * dur).toFixed(1) + 's';      /* already snowing when it appears */
    }
    stage.insertBefore(decorEl, stage.firstChild);
    return decorEl;
  }
  Q.decor = function (kind) {
    var fest = Q.festVisible() && (kind === 'menu' || Q.mode === 'fest');
    var snow = fest && Q.cfg.snow !== false && kind !== 'question';
    document.body.classList.toggle('qz-fest', fest);
    if (!fest && !decorEl) { return; }
    decorLayer();
    decorEl.hidden = !fest;
    snowEl.hidden = !snow;
  };
  Q.decorState = function () {          /* for tests */
    return { fest: document.body.classList.contains('qz-fest'), snow: !!(decorEl && !decorEl.hidden && !snowEl.hidden) };
  };

  function bulbs(parent, n) {
    var row = el('div', 'qz-bulbs', null, parent);
    for (var i = 0; i < n; i++) { el('i', i % 2 ? 'is-b' : '', null, row); }
    return row;
  }
  Q.bulbs = bulbs;

  /* ------------------------------------------------------------------ home */
  TV.screen('home', {
    render: function (root) {
      var self = this;
      root.classList.add('qz-home-screen');
      el('div', 'qz-beam qz-beam--l', null, root);
      el('div', 'qz-beam qz-beam--r', null, root);
      var ui = TV.layout(root, { hints: [['◀ ▶ ▲ ▼', L('выбор', 'move')], ['OK', L('открыть', 'open')], [L('Назад', 'Back'), L('выход', 'exit')]] });
      this.chipHub = el('div', 'tv-chip', L('Хаб: проверяем…', 'Hub: checking…'), ui.right);
      var lang = TV.langButton('tv-btn--small qz-lang');
      ui.right.appendChild(lang);

      var home = el('div', 'qz-home', null, ui.body);
      var intro = el('div', 'qz-home-intro', null, home);
      this.eyebrow = el('div', 'tv-eyebrow', L('Викторина для компании', 'A party quiz'), intro);
      var mark = el('div', 'qz-wordmark', null, intro);
      bulbs(mark, 14);
      el('div', 'qz-wordmark-text', L('КВИЗ', 'QUIZ'), mark);
      bulbs(mark, 14);
      this.lead = el('p', 'tv-lead qz-home-lead', L('Телевизор — сцена, телефоны — кнопки. Вопросы, раунды на скорость и ставки в финале.', 'The TV is the stage, phones are the buttons. Questions, speed rounds and stakes in the final.'), intro);
      this.stats = el('div', 'tv-chips qz-home-stats', null, intro);

      /* seasonal: «Новогодний квиз» (1 December – 15 January, or as set in the settings) */
      var fest = this.fest = el('div', 'qz-fest-panel', null, intro);
      var fhead = el('div', 'qz-fest-head', null, fest);
      el('div', 'qz-fest-mark', '\u2744', fhead);
      var ftext = el('div', 'qz-fest-text', null, fhead);
      el('div', 'qz-fest-title', L('Новогодний квиз', 'Christmas quiz'), ftext);
      el('div', 'qz-fest-sub', L('Праздничные вопросы попроще — сюрприз', 'Easier festive questions — a surprise'), ftext);
      var frow = el('div', 'qz-fest-row', null, fest);
      this.fPhones = TV.button(L('С телефонами', 'With phones'), function () { self.festGo(true); }, 'qz-fest-btn', { id: 'fest-phones' });
      this.fHot = TV.button(L('С одним пультом', 'One remote'), function () { self.festGo(false); }, 'qz-fest-btn', { id: 'fest-hot' });
      frow.appendChild(this.fPhones); frow.appendChild(this.fHot);

      var menu = el('div', 'qz-home-menu tv-stagger', null, home);
      this.tPhones = tile('▶', L('Игра с телефонами', 'Game with phones'), L('Каждый отвечает со своего телефона', 'Everyone answers on their own phone'), 'phones', 'qz-tile-main tv-anim-rise');
      menu.appendChild(this.tPhones);
      var row = el('div', 'qz-home-row', null, menu);
      this.tHot = tile('1–4', L('С одним пультом', 'One remote'), L('По очереди, без телефонов', 'Take turns, no phones'), 'hotseat', 'tv-anim-rise');
      row.appendChild(this.tHot);
      this.tDaily = tile('№', L('Вопросы дня', 'Daily ten'), '', 'daily', 'tv-anim-rise');
      row.appendChild(this.tDaily);
      var row2 = el('div', 'qz-home-row qz-home-row--small', null, menu);
      row2.appendChild(tile('?', L('Как играть', 'How to play'), L('Правила за минуту', 'The rules in a minute'), 'howto', 'tv-tile--row qz-tile-small tv-anim-rise'));
      row2.appendChild(tile('≡', L('Настройки', 'Settings'), L('Звук, хаб, вопросы', 'Sound, hub, questions'), 'settings', 'tv-tile--row qz-tile-small tv-anim-rise'));
      this.tHot.setAttribute('data-autofocus', '');
      this.paint();
    },

    onShow: function () {
      var self = this;
      Q.setMode('normal');
      Q.syncCats();
      Q.decor('menu');
      this.paint();
      Q.checkHub(function () {
        if (TV.current().name !== 'home') { return; }
        self.paint();
        /* first time the hub is seen: put the focus on the main mode */
        if (Q.hub.ok && !self.movedOnce && TV.focused() === self.tHot && !TV.dialogOpen()) {
          self.movedOnce = true;
          TV.focus(self.tPhones, true);
        }
      });
    },

    paint: function () {
      var saved = TV.store.get('party', null);
      var day = TV.dayNumber();
      var daily = TV.store.get(Q.DAILY_KEY, null);
      var st = TV.store.get('stats', {}) || {};
      var hub = Q.hub;

      this.chipHub.className = 'tv-chip qz-hubchip' + (hub.ok ? ' is-ok' : (hub.ok === false ? ' is-down' : ''));
      this.chipHub.textContent = hub.ok ? L('Хаб на связи', 'Hub connected') : (hub.ok === false ? L('Хаб недоступен', 'Hub unavailable') : L('Хаб: проверяем…', 'Hub: checking…'));

      var resume = saved && saved.phase === 'game' && saved.plan && saved.idx < saved.plan.length;
      var fest = Q.festVisible();
      this.fest.hidden = !fest;
      if (fest) { this.fPhones.removeAttribute('hidden'); this.fHot.removeAttribute('hidden'); }
      else { this.fPhones.setAttribute('hidden', ''); this.fHot.setAttribute('hidden', ''); }
      this.lead.hidden = fest;
      this.stats.hidden = fest;
      var now = new Date();
      this.eyebrow.textContent = !fest ? L('Викторина для компании', 'A party quiz')
        : (Q.inSeason(now) ? (now.getMonth() === 11 ? L('С наступающим Новым годом!', 'Merry Christmas!') : L('С Новым годом!', 'Happy New Year!')) : L('Новогодний режим', 'Christmas mode'));
      this.fPhones.classList.toggle('is-unavail', hub.ok === false);
      if (hub.ok === false) {
        this.tPhones.classList.add('is-unavail');
        this.tPhones.sub.textContent = L('Недоступно: домашний сервер игр не отвечает. Нажми OK — проверим ещё раз.', 'Unavailable: the home game server is not answering. Press OK to check again.');
      } else {
        this.tPhones.classList.remove('is-unavail');
        this.tPhones.sub.textContent = hub.ok === null ? L('Ищем домашний сервер игр…', 'Looking for the home game server…')
          : (resume ? L('Продолжить игру: вопрос ', 'Continue the game: question ') + (saved.idx + 1) + L(' из ', ' of ') + saved.plan.length + L(' · код ', ' · code ') + saved.code
                    : L('Каждый отвечает со своего телефона. До 30 игроков, можно командами.', 'Everyone answers on their own phone. Up to 30 players, teams too.'));
      }
      this.tDaily.sub.textContent = daily && daily.day === day
        ? L('Выпуск ', 'Edition ') + (day + 1) + L(' сыгран: ', ' played: ') + Q.pts(daily.score)
        : L('Выпуск ', 'Edition ') + (day + 1) + L(' · 10 вопросов, одних на всех', ' · 10 questions, the same for everyone');

      TV.clear(this.stats);
      /* two chips fit on one line under the lead text */
      if (st.lastWinner) { el('div', 'tv-chip', [L('Прошлый победитель', 'Last winner'), el('b', '', st.lastWinner)], this.stats); }
      else if (st.games) { el('div', 'tv-chip', [L('Сыграно игр', 'Games played'), el('b', '', String(st.games))], this.stats); }
      if (st.dailyBest) { el('div', 'tv-chip', [L('Рекорд дня', 'Daily record'), el('b', '', Q.fmt(st.dailyBest))], this.stats); }
      else if (st.lastWinner && st.games) { el('div', 'tv-chip', [L('Сыграно игр', 'Games played'), el('b', '', String(st.games))], this.stats); }
      if (!st.games && !st.dailyBest) { el('div', 'tv-chip', [L('Вопросов в игре', 'Questions in the game'), el('b', '', String(Q.poolSize()))], this.stats); }
    },

    /* phones: the room (a game left unfinished keeps the mode it was started in) */
    openLobby: function (fest) {
      var saved = Q.party.resumable();
      Q.setMode((saved ? saved.fest : fest) ? 'fest' : 'normal');
      TV.go('lobby');
    },
    festGo: function (phones) {
      if (!phones) { Q.setMode('fest'); TV.go('hsetup'); return; }
      this.phonesOrExplain(true);
    },
    phonesOrExplain: function (fest) {
      var self = this;
      if (Q.hub.ok) { this.openLobby(fest); return; }
      TV.toast(L('Проверяем хаб…', 'Checking the hub…'), 1200);
      Q.checkHub(function (ok) {
        if (TV.current().name !== 'home') { return; }
        self.paint();
        if (ok) { self.openLobby(fest); return; }
        TV.dialog({
          title: L('Хаб не отвечает', 'The hub is not answering'),
          text: L('Для игры с телефонами нужен домашний сервер игр по адресу ', 'A game with phones needs the home game server at ') + Q.hubHost() +
                L('. Проверь, что он включён и телевизор в той же сети. Пока можно играть с одним пультом.', '. Check that it is on and the TV is on the same network. Meanwhile you can play with one remote.'),
          buttons: [
            { label: L('С одним пультом', 'One remote'), primary: true, onPick: function () { Q.setMode(fest ? 'fest' : 'normal'); TV.go('hsetup'); } },
            { label: L('Адрес хаба', 'Hub address'), onPick: function () { TV.go('hubaddr'); } },
            { label: L('Закрыть', 'Close') }
          ]
        });
      });
    },

    actions: {
      phones: function () { this.phonesOrExplain(false); },
      hotseat: function () { TV.go('hsetup'); },
      daily: function () {
        var daily = TV.store.get(Q.DAILY_KEY, null);
        if (daily && daily.day === TV.dayNumber()) {
          TV.dialog({
            title: L('Выпуск уже сыгран', 'Already played today'),
            text: L('Сегодня у тебя ', 'Today you have ') + Q.pts(daily.score) + ' (' + daily.right + L(' из 10). Можно сыграть ещё раз для тренировки — в рекорд пойдёт первая попытка.', ' of 10). You can play again for practice — only the first try counts.'),
            buttons: [{ label: L('Сыграть ещё раз', 'Play again'), primary: true, onPick: function () { TV.go('hgame', { daily: true }); } }, { label: L('Назад', 'Back') }]
          });
          return;
        }
        TV.go('hgame', { daily: true });
      },
      howto: function () { TV.go('howto'); },
      settings: function () { TV.go('settings'); }
    }
  });

  /* ------------------------------------------------------------ how to play */
  var HOWTO = [
    { title: L('Подключись', 'Join in'), mark: '1', art: 'code',
      lines: [L('Наведи камеру телефона на QR-код и введи имя.', 'Point a phone camera at the QR code and type your name.'), L('Телефон и телевизор — в одной сети Wi-Fi.', 'The phone and the TV must be on the same Wi-Fi.')] },
    { title: L('Отвечай', 'Answer'), mark: '2', art: 'abcd',
      lines: [L('Вопрос — на экране, кнопки ответов — на телефоне.', 'The question is on the TV, the answer buttons on your phone.'), L('Верно: 100 очков, до 50 за скорость и до 50 за серию.', 'Right: 100 points, up to 50 for speed and up to 50 for a streak.')] },
    { title: L('Особые раунды', 'Special rounds'), mark: '3', art: 'stakes',
      lines: [L('Картинки, «Правда или ложь», «Дуэль», «Буквы» и ещё шесть раундов.', 'Pictures, True or false, Duel, Letters and six more rounds.'), L('«Ставка» — в финале ставь сколько хочешь, хоть ва-банк.', 'Stake — in the final, bet as much as you like, even everything.')] },
    { title: L('Без телефонов', 'Without phones'), mark: '4', art: 'keys',
      lines: [L('«С одним пультом» — до четырёх команд по очереди.', 'One remote — up to four teams taking turns.'), L('«Вопросы дня» — десять вопросов, одних на всех.', 'Daily ten — ten questions, the same for everyone.')] }
  ];
  function howtoArt(kind, parent) {
    var box = el('div', 'qz-art', null, parent), i;
    if (kind === 'code') {
      el('span', 'qz-art-code', 'K7P2', box);
    } else if (kind === 'abcd') {
      for (i = 0; i < 4; i++) { el('span', 'qz-art-sq', Q.LETTERS[i], box).style.background = Q.color(Q.ANSWER_COLORS[i]); }
    } else if (kind === 'stakes') {
      var st = ['0', '½', L('всё', 'all')];
      for (i = 0; i < 3; i++) { el('span', 'qz-art-stake', st[i], box); }
    } else {
      var keys = ['◀ ▶', 'OK', '1–4'];
      for (i = 0; i < keys.length; i++) { el('span', 'tv-kbd', keys[i], box); }
    }
  }
  TV.screen('howto', {
    render: function (root) {
      var ui = TV.layout(root, { sub: L('Как играть', 'How to play'), hints: [['OK', L('понятно', 'got it')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var grid = el('div', 'qz-howto tv-stagger', null, ui.body);
      for (var i = 0; i < HOWTO.length; i++) {
        var c = el('div', 'tv-card qz-howto-card tv-anim-rise', null, grid);
        var head = el('div', 'qz-howto-head', null, c);
        el('div', 'qz-howto-mark', HOWTO[i].mark, head);
        el('div', 'tv-h2', HOWTO[i].title, head);
        howtoArt(HOWTO[i].art, head);
        for (var j = 0; j < HOWTO[i].lines.length; j++) { el('p', 'qz-howto-line', HOWTO[i].lines[j], c); }
      }
      var row = el('div', 'tv-row tv-row--center qz-howto-ok', null, ui.body);
      if (Q.festVisible()) {
        el('p', 'qz-howto-fest', '\u2744 ' + (Q.inSeason() ? L('До 15 января', 'Until 15 January') : L('Сейчас', 'Right now')) + L(' есть «Новогодний квиз» с праздничными вопросами попроще.', ' there is a Christmas quiz with easier festive questions.'), row);
      }
      row.appendChild(TV.button(L('Понятно', 'Got it'), function () { TV.back(); }, 'tv-btn--primary', { autofocus: true }));
    },
    onShow: function () { Q.decor('menu'); }
  });

  /* --------------------------------------------------------------- settings */
  TV.screen('settings', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { sub: L('Настройки', 'Settings'), hints: [['▲ ▼', L('выбор', 'move')], ['OK', L('изменить', 'change')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var wrap = el('div', 'qz-settings', null, ui.body);
      var list = el('div', 'qz-settings-list tv-scroll', null, wrap);
      var side = el('div', 'tv-card qz-settings-side', null, wrap);

      var rSound = Q.optionRow(L('Звук', 'Sound'), '', function () { TV.sound(!TV.sound()); self.paint(); }, 'sound');
      rSound.setAttribute('data-autofocus', '');
      var rLang = Q.optionRow(L('Язык', 'Language'), Q.EN ? 'English' : 'Русский', function () { TV.setLang(Q.EN ? 'ru' : 'en'); }, 'lang');
      var rPace = Q.optionRow(L('Переход между вопросами', 'Next question'), '', function () {
        Q.cfg.pace = Q.cfg.pace === 'auto' ? 'manual' : 'auto'; Q.saveCfg(); self.paint();
      }, 'pace');
      var rSpec = Q.optionRow(L('Раунды в игре с телефонами', 'Rounds in a phone game'), '', function () {
        Q.cfg.rounds = Q.cycle(Q.ROUND_SETS, Q.cfg.rounds, 'id'); Q.saveCfg(); self.paint();
      }, 'specials');
      var rBuzz = Q.optionRow(L('Ответ в «Кто быстрее»', 'Answer time in Fastest finger'), '', function () {
        Q.cfg.buzzSecs = Q.cycle(Q.BUZZ_SECS, Q.cfg.buzzSecs); Q.saveCfg(); self.paint();
      }, 'buzz');
      var rImg = Q.optionRow(L('Фото с хаба', 'Photos from the hub'), '', function () {
        Q.cfg.imgq = Q.cfg.imgq === 'eco' ? 'hi' : 'eco'; Q.saveCfg(); self.paint();
      }, 'imgq');
      var rHub = Q.optionRow(L('Хаб', 'Hub'), '', function () {
        self.rows.hub.note.textContent = L('проверяем…', 'checking…');
        Q.checkHub(function () { if (TV.current().name === 'settings') { self.paint(); } });
      }, 'hub');
      var rAddr = Q.optionRow(L('Адрес хаба', 'Hub address'), '', function () { TV.go('hubaddr'); }, 'addr');
      var rFest = Q.optionRow(L('Новогодний режим', 'Christmas mode'), '', function () {
        Q.cfg.fest = Q.cfg.fest === 'auto' ? 'on' : (Q.cfg.fest === 'on' ? 'off' : 'auto');
        Q.saveCfg(); Q.syncCats(); Q.decor('menu'); self.paint();
      }, 'fest');
      var rSnow = Q.optionRow(L('Снег на экране', 'Snow on screen'), '', function () {
        Q.cfg.snow = Q.cfg.snow === false; Q.saveCfg(); Q.decor('menu'); self.paint();
      }, 'snow');
      var rSeen = Q.optionRow(L('Забыть показанные вопросы', 'Forget the questions shown'), '', function () {
        TV.dialog({
          title: L('Забыть показанные вопросы?', 'Forget the questions shown?'),
          text: L('Игра помнит, какие вопросы уже были, и не повторяет их, пока не закончатся новые. После сброса вопросы могут повториться.', 'The game remembers which questions were asked and does not repeat them until new ones run out. After a reset questions may repeat.'),
          buttons: [{ label: L('Отмена', 'Cancel'), primary: true }, { label: L('Забыть', 'Forget'), onPick: function () { Q.resetSeen(); self.paint(); TV.toast(L('Готово: все вопросы снова новые', 'Done: all questions are new again')); } }]
        });
      }, 'seen');
      this.rows = { sound: rSound, pace: rPace, specials: rSpec, buzz: rBuzz, imgq: rImg, fest: rFest, snow: rSnow, hub: rHub, addr: rAddr, seen: rSeen };
      list.appendChild(rSound); list.appendChild(rLang); list.appendChild(rPace); list.appendChild(rSpec); list.appendChild(rBuzz); list.appendChild(rImg);
      list.appendChild(rFest); list.appendChild(rSnow);
      list.appendChild(rHub); list.appendChild(rAddr); list.appendChild(rSeen);

      el('div', 'tv-eyebrow', L('Вопросы', 'Questions'), side);
      this.dataBig = el('div', 'qz-settings-big', '', side);
      this.dataText = el('p', 'tv-text tv-dim', '', side);
      el('div', 'tv-eyebrow tv-mt-2', L('Хаб', 'Hub'), side);
      this.hubText = el('p', 'tv-text tv-dim', '', side);
      this.paint();
    },
    onShow: function () { Q.decor('menu'); this.paint(); },
    paint: function () {
      var r = this.rows;
      r.sound.note.textContent = TV.sound() ? L('включён', 'on') : L('выключен', 'off');
      r.fest.note.textContent = Q.cfg.fest === 'on' ? L('всегда', 'always') : (Q.cfg.fest === 'off' ? L('выключен', 'off') : L('авто: 1 дек – 15 янв', 'auto: 1 Dec – 15 Jan'));
      r.snow.note.textContent = Q.cfg.snow === false ? L('выключен', 'off') : L('идёт', 'falling');
      if (Q.festVisible()) { r.snow.removeAttribute('data-disabled'); r.snow.classList.remove('is-disabled'); }
      else { r.snow.setAttribute('data-disabled', ''); r.snow.classList.add('is-disabled'); r.snow.note.textContent = L('только в новогоднем режиме', 'only in Christmas mode'); }
      r.pace.note.textContent = Q.cfg.pace === 'auto' ? L('сам, по таймеру', 'automatic, on a timer') : L('по кнопке OK', 'with the OK button');
      r.specials.note.textContent = Q.byId(Q.ROUND_SETS, Q.cfg.rounds).name;
      r.buzz.note.textContent = Q.cfg.buzzSecs + L(' секунд', ' seconds');
      r.imgq.note.textContent = Q.cfg.imgq === 'eco' ? L('экономное качество', 'economy quality') : L('высокое качество', 'high quality');
      r.hub.note.textContent = Q.hub.ok ? L('на связи', 'connected') : (Q.hub.ok === false ? L('не отвечает', 'not answering') : L('не проверен', 'not checked'));
      r.addr.note.textContent = Q.hubHost();
      var total = Q.poolSize('all');
      r.seen.note.textContent = L('показано ', 'shown ') + Math.min(Q.seenCount(), total) + L(' из ', ' of ') + total;
      this.dataBig.textContent = Q.fmt(total);
      var src = Q.info.source === 'hub' ? L('Свежий набор с хаба: ', 'Fresh set from the hub: ') + Q.fmt(Q.info.pack) + ' ' + Q.plural(Q.info.pack, L('вопрос', 'question'), L('вопроса', 'questions'), L('вопросов', 'questions')) + L(' из Wikidata.', ' from Wikidata.')
        : (Q.info.source === 'cache' ? L('Набор с хаба из памяти телевизора: ', 'Hub set from the TV memory: ') + Q.fmt(Q.info.pack) + L(' из Wikidata.', ' from Wikidata.')
        : L('Набор с хаба не загружен — играем встроенными.', 'No hub set loaded — playing the built-in questions.'));
      var festN = 0;
      for (var i = 0; i < Q.pool.choice.length; i++) { if (Q.pool.choice[i].category === Q.FEST.id) { festN++; } }
      for (i = 0; i < Q.pool.number.length; i++) { if (Q.pool.number[i].category === Q.FEST.id) { festN++; } }
      this.dataText.textContent = L('Встроенных авторских: ', 'Built-in questions: ') + (Q.festVisible() ? Q.info.own : Q.info.own - festN) +
        L(', для особых раундов: ', ', for special rounds: ') + Q.info.extra + L(', с картинками: ', ', with pictures: ') + Q.info.images + '. ' + src +
        (Q.info.photos ? L(' Фото с хаба: ', ' Photos from the hub: ') + Q.fmt(Q.info.photos) + '.' : '') +
        (Q.festVisible() ? L(' Новогодних: ', ' Christmas: ') + festN + '.' : '');
      this.hubText.textContent = L('Домашний сервер игр: телефоны подключаются к нему по Wi-Fi. Без него работают режимы «С одним пультом» и «Вопросы дня».', 'The home game server: phones connect to it over Wi-Fi. Without it, One remote and Daily ten still work.');
    }
  });

  /* ------------------------------------------------------------ hub address */
  var DEFAULT_HUB = '192.168.55.78:8787';
  TV.screen('hubaddr', {
    render: function (root) {
      var self = this;
      this.value = Q.hubHost();
      var ui = TV.layout(root, { sub: L('Адрес хаба', 'Hub address'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'move')], ['OK', L('нажать', 'press')], ['0–9', L('цифры с пульта', 'digits on the remote')], [L('Назад', 'Back'), L('отмена', 'cancel')]] });
      var wrap = el('div', 'qz-addr', null, ui.body);
      var left = el('div', 'qz-addr-left', null, wrap);
      el('div', 'tv-eyebrow', L('Адрес домашнего сервера игр', 'Address of the home game server'), left);
      this.display = el('div', 'qz-addr-display', '', left);
      el('p', 'tv-text tv-dim tv-mt-2', L('IP-адрес и порт сервера в домашней сети, например ', 'The server\'s IP address and port on the home network, for example ') + DEFAULT_HUB + L('. Этот же адрес открывают телефоны.', '. Phones open the same address.'), left);
      var row = el('div', 'tv-row tv-mt-3', null, left);
      row.appendChild(TV.button(L('Сохранить', 'Save'), function () { self.save(); }, 'tv-btn--primary', { id: 'save' }));
      row.appendChild(TV.button(L('По умолчанию', 'Default'), function () { self.value = DEFAULT_HUB; self.paint(); }, '', { id: 'def' }));

      var pad = el('div', 'qz-addr-pad', null, wrap);
      var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', ':'];
      for (var i = 0; i < keys.length; i++) { pad.appendChild(key(keys[i])); }
      var del = key('⌫');
      del.classList.add('tv-key--wide');
      del.classList.add('qz-key-del');
      pad.appendChild(del);
      function key(ch) {
        var k = el('div', 'tv-key', ch);
        k.setAttribute('data-focus', '');
        k.setAttribute('data-id', 'k' + ch);
        if (ch === '1') { k.setAttribute('data-autofocus', ''); }
        k.addEventListener('click', function () { self.type(ch); });
        return k;
      }
      this.paint();
    },
    type: function (ch) {
      if (ch === '⌫') { this.value = this.value.slice(0, -1); }
      else if (this.value.length < 21) { this.value += ch; }
      this.paint();
    },
    paint: function () {
      this.display.textContent = this.value || ' ';
      this.display.classList.toggle('is-bad', !this.valid());
    },
    valid: function () {
      var m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(:(\d{2,5}))?$/.exec(this.value);
      if (!m) { return false; }
      for (var i = 1; i <= 4; i++) { if (+m[i] > 255) { return false; } }
      return !m[6] || +m[6] <= 65535;
    },
    save: function () {
      if (!this.valid()) { TV.sfx('bad'); TV.toast(L('Нужен адрес вида 192.168.1.10:8787', 'An address like 192.168.1.10:8787 is needed')); return; }
      var url = 'http://' + this.value;
      TV.store.set('hub', url);
      Party.configure({ url: url, remember: true });
      Q.hub.ok = null;
      TV.toast(L('Адрес сохранён', 'Address saved'));
      TV.back();
      Q.checkHub(function () { if (TV.current().name === 'settings') { TV.refresh(); } });
    },
    onShow: function () { Q.decor('menu'); },
    onKey: function (key) {
      var d = TV.digit(key);
      if (d >= 0) { this.type(String(d)); return true; }
      return false;
    }
  });

  /* ------------------------------------------------------------- categories */
  TV.screen('cats', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { sub: L('Категории', 'Categories'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'move')], ['OK', L('отметить', 'tick')], [L('Назад', 'Back'), L('готово', 'done')]] });
      el('p', 'tv-lead', L('Отметь темы для игры. Если ничего не отмечено — играют все.', 'Tick the topics for the game. If nothing is ticked, all of them play.'), ui.body);
      var grid = el('div', 'tv-grid tv-grid--4 qz-cats tv-mt-2', null, ui.body);
      grid.setAttribute('data-wrap', '');
      this.tiles = {};
      function add(id, mark, name) {
        var t = el('div', 'tv-tile tv-tile--row qz-cat', [el('div', 'tv-tile-mark', mark), el('div', 'tv-tile-title', name)]);
        t.setAttribute('data-focus', '');
        t.setAttribute('data-id', 'c-' + id);
        t.addEventListener('click', function () { self.toggle(id); });
        t.mark = t.firstChild; t.markText = mark;
        grid.appendChild(t);
        self.tiles[id] = t;
      }
      add('all', '★', L('Все темы', 'All topics'));
      for (var i = 0; i < Q.CATS.length; i++) { add(Q.CATS[i].id, Q.CATS[i].mark, Q.CATS[i].long || Q.CATS[i].name); }
      if (this.tiles[Q.FEST.id]) { this.tiles[Q.FEST.id].classList.add('qz-cat--fest'); grid.classList.add('qz-cats--more'); }
      this.tiles.all.setAttribute('data-autofocus', '');
      this.count = el('p', 'tv-text tv-dim tv-mt-2', '', ui.body);
      this.paint();
    },
    onShow: function () { Q.decor('game'); },
    toggle: function (id) {
      var cats = Q.cfg.cats, i;
      if (id === 'all') { cats.length = 0; }
      else {
        i = cats.indexOf(id);
        if (i >= 0) { cats.splice(i, 1); } else { cats.push(id); }
        if (cats.length === Q.CATS.length) { cats.length = 0; }
      }
      Q.saveCfg();
      this.paint();
    },
    paint: function () {
      var cats = Q.cfg.cats, id, on, n = 0, i;
      for (id in this.tiles) {
        if (!this.tiles.hasOwnProperty(id)) { continue; }
        on = id === 'all' ? cats.length === 0 : cats.indexOf(id) >= 0;
        this.tiles[id].classList.toggle('is-on', on);
        this.tiles[id].mark.textContent = on ? '✓' : this.tiles[id].markText;
      }
      for (i = 0; i < Q.pool.choice.length; i++) {
        if (!Q.usable(Q.pool.choice[i])) { continue; }
        if (!cats.length || cats.indexOf(Q.pool.choice[i].category) >= 0) { n++; }
      }
      this.count.textContent = L('Вопросов по выбранным темам: ', 'Questions on the chosen topics: ') + Q.fmt(n) + (n < 30 ? L('. Маловато — игра добавит вопросы из других тем, если этих не хватит.', '. A bit few — the game will add questions from other topics if needed.') : '');
    }
  });

  /* ------------------------------------------------------------------ final
     params: { eyebrow, rows: [{name, score, color, note}], stats: [[value, label]], verdict,
               buttons: [{label, primary, onPick}], solo: {score, of} } */
  TV.screen('final', {
    render: function (root, params) {
      var self = this;
      root.classList.add('qz-final-screen');
      el('div', 'qz-beam qz-beam--l', null, root);
      el('div', 'qz-beam qz-beam--r', null, root);
      var ui = TV.layout(root, { sub: params.sub || L('Итоги', 'Results'), hints: [['◀ ▶', L('выбор', 'move')], ['OK', L('открыть', 'open')], [L('Назад', 'Back'), params.backHint || L('меню', 'menu')]] });
      var rows = params.rows || [];
      var wrap = el('div', 'qz-final', null, ui.body);

      if (rows.length <= 1) {
        var res = el('div', 'tv-result tv-anim-rise', null, wrap);
        el('div', 'tv-eyebrow', params.eyebrow || L('Игра окончена', 'Game over'), res);
        var sc = el('div', 'tv-result-score', Q.fmt(rows.length ? rows[0].score : 0), res);
        el('small', '', ' ' + Q.plural(rows.length ? rows[0].score : 0, L('очко', 'point'), L('очка', 'points'), L('очков', 'points')), sc);
        if (params.verdict) { el('div', 'tv-result-note', params.verdict, res); }
        TV.after(300, function () { TV.sfx((params.good === false) ? 'bad' : 'win'); });
      } else {
        el('div', 'tv-eyebrow qz-final-eyebrow', params.eyebrow || L('Итоги игры', 'Game results'), wrap);
        var main = el('div', 'qz-final-main', null, wrap);
        var podium = el('div', 'qz-podium', null, main);
        var order = rows.length >= 3 ? [1, 0, 2] : [1, 0];
        var cols = [];
        for (var k = 0; k < order.length; k++) {
          var r = rows[order[k]];
          var col = el('div', 'qz-pod qz-pod--' + (order[k] + 1) + ' is-hidden', null, podium);
          el('div', 'qz-pod-name' + (r.name.length > (order[k] === 0 ? 11 : 12) ? ' is-long' : ''), r.name, col);
          el('div', 'qz-pod-score', Q.fmt(r.score), col);
          if (r.note) { el('div', 'qz-pod-note', r.note, col); }
          var block = el('div', 'qz-pod-block', null, col);
          if (r.color) { block.style.borderTopColor = r.color; }
          el('div', 'qz-pod-place', String(order[k] + 1), block);
          cols[order[k]] = col;
        }
        if (rows.length > 3) {
          var rest = el('div', 'qz-final-rest is-hidden', null, main);
          for (var i = 3; i < rows.length && i < 9; i++) {
            var line = el('div', 'qz-rest-row', null, rest);
            el('span', 'qz-rest-place', String(i + 1), line);
            el('span', 'qz-rest-name', rows[i].name, line);
            el('span', 'qz-rest-score', Q.fmt(rows[i].score), line);
          }
          if (rows.length > 9) { el('div', 'tv-small tv-dim qz-rest-more', L('и ещё ', '+') + (rows.length - 9), rest); }
          this.rest = rest;
        }
        /* the podium moment: third, second, then the winner */
        var step = function (idx, ms, sfx) {
          if (!cols[idx]) { return; }
          TV.after(ms, function () {
            cols[idx].classList.remove('is-hidden');
            cols[idx].classList.add('tv-anim-rise');
            TV.sfx(sfx);
          });
        };
        step(2, 500, 'ok');
        step(1, rows.length >= 3 ? 1500 : 500, 'ok');
        TV.after(rows.length >= 3 ? 2800 : 1700, function () {
          cols[0].classList.remove('is-hidden');
          cols[0].classList.add('tv-anim-pop');
          TV.sfx('win');
          self.confetti(root);
          if (self.rest) { self.rest.classList.remove('is-hidden'); self.rest.classList.add('tv-anim-fade'); }
        });
      }

      if (params.stats && params.stats.length) {
        var stats = el('div', 'tv-stats qz-final-stats', null, wrap);
        for (var s = 0; s < params.stats.length; s++) {
          stats.appendChild(el('div', 'tv-stat', [el('div', 'tv-stat-value', String(params.stats[s][0])), el('div', 'tv-stat-label', params.stats[s][1])]));
        }
      }
      var btns = el('div', 'tv-row tv-row--center qz-final-buttons', null, wrap);
      var list = params.buttons || [{ label: L('В меню', 'Menu'), primary: true, onPick: function () { TV.back(); } }];
      for (var b = 0; b < list.length; b++) {
        btns.appendChild(TV.button(list[b].label, list[b].onPick, list[b].primary ? 'tv-btn--primary' : '', { autofocus: !!list[b].primary, id: 'fb' + b }));
      }
      /* 1.1.0: a game with phones — the same buttons on the phones, the first to get a majority wins */
      if (params.room && params.room.voteButtons) {
        var nv = params.room.voteButtons(btns.children, { key: 'final' + Date.now(), players: params.players });
        if (nv) { btns.appendChild(el('div', 'qz-final-vote', [nv.badge()])); }
      }
      this.onBack = params.onBack || function () { TV.home(); };
    },
    onShow: function () { Q.decor('game'); },
    confetti: function (root) {
      var box = el('div', 'qz-confetti', null, root);
      var colors = ['#a67cff', '#ffd15c', '#3b82f6', '#e5484d', '#1fa85c', '#f5f3ee'];
      var r = TV.rng(7);
      for (var i = 0; i < 44; i++) {
        var p = el('i', '', null, box);
        p.style.left = Math.round(r() * 1900) + 'px';
        p.style.background = colors[i % colors.length];
        p.style.animationDelay = Math.round(r() * 900) + 'ms';
        p.style.animationDuration = (2200 + Math.round(r() * 1600)) + 'ms';
        p.style.width = (10 + Math.round(r() * 12)) + 'px';
      }
      TV.after(4600, function () { if (box.parentNode) { box.parentNode.removeChild(box); } });
    },
    onKey: function (key) {
      if (key === TV.KEY.BACK && this.onBack) { this.onBack(); return true; }
      return false;
    }
  });
})();
