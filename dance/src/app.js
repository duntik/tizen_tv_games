/* «Танцуем» — our own TV screens (kit): start, how to play, settings, log, open room, failure.
   The dance itself happens on justdancenow.com in a child window (launcher.js + the injected layer). */
(function () {
  var el = TV.el;
  var STORE = {
    ios: 'https://apps.apple.com/app/id833517462',
    android: 'https://play.google.com/store/apps/details?id=com.ubisoft.dance.JustDance'
  };
  var DEF = { ua: 'auto', awake: true, hint: true, cookies: 'necessary', mode: 'auto', keepLog: false, fest: 'auto', snow: true, splashMax: 20000 };
  var cfg = {};

  TV.init({ id: 'dance', title: 'Танцуем' });

  function loadCfg() {
    var s = TV.store.get('cfg', {}) || {};
    for (var k in DEF) { if (DEF.hasOwnProperty(k)) { cfg[k] = s.hasOwnProperty(k) ? s[k] : DEF[k]; } }
  }
  function saveCfg() { TV.store.set('cfg', cfg); }
  loadCfg();
  Launcher.lines = (cfg.keepLog && TV.store.get('log', [])) || [];

  /* ---------------- festive mode (1 Dec – 15 Jan by the TV clock) ---------------- */
  function inSeason(d) { var m = d.getMonth(), day = d.getDate(); return m === 11 || (m === 0 && day <= 15); }
  function festOn() { return cfg.fest === 'on' || (cfg.fest === 'auto' && inSeason(new Date())); }
  var snowEl = null;
  function decor() {
    var on = festOn();
    document.body.className = document.body.className.replace(/\s*dn-fest/g, '') + (on ? ' dn-fest' : '');
    var stage = document.querySelector('.tv-stage');
    if (on && cfg.snow && !snowEl && stage) {
      snowEl = el('div', 'dn-snow');
      var r = TV.rng('dance-snow');
      for (var i = 0; i < 36; i++) {
        var f = el('i', 'dn-flake dn-flake--' + (i % 3), null, snowEl);
        f.style.left = Math.round(r() * 1900) + 'px';
        f.style.animationDelay = (-r() * 14).toFixed(2) + 's';
        f.style.animationDuration = (9 + r() * 8).toFixed(2) + 's';
      }
      stage.insertBefore(snowEl, stage.firstChild);
    }
    if (snowEl) { snowEl.hidden = !(on && cfg.snow); }
  }

  /* ---------------- helpers ---------------- */
  function qrImg(url, cls) {
    var img = el('img', cls);
    try {
      var q = qrcode(0, 'M');
      q.addData(url);
      q.make();
      img.src = q.createDataURL(8, 2);
    } catch (e) { img.alt = url; }
    return img;
  }
  function eq(parent, n) {
    var b = el('div', 'dn-eq', null, parent);
    for (var i = 0; i < (n || 7); i++) { el('i', null, null, b); }
    return b;
  }
  function hintsMain() { return [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'нажать'], ['Назад', 'выход']]; }

  /* ---------------- start screen ---------------- */
  TV.screen('home', {
    render: function (root) {
      var ui = TV.layout(root, { right: el('div', 'dn-via', 'работает через justdancenow.com'), hints: hintsMain(), bodyClass: 'dn-home' });
      var cols = el('div', 'dn-cols', null, ui.body);
      var left = el('div', 'dn-left', null, cols);
      this.eyebrow = el('div', 'tv-eyebrow', '', left);
      var tl = el('div', 'dn-titlerow', null, left);
      el('h1', 'dn-title', 'Танцуем', tl);
      eq(tl, 5);
      el('div', 'dn-bar', null, left);
      el('div', 'tv-lead dn-lead', 'Just Dance Now на большом экране. Телефон в руке — контроллер, танцуют все, кто в комнате.', left);
      var acts = el('div', 'dn-actions', null, left);
      acts.appendChild(TV.button('Открыть комнату', function () { TV.go('room'); }, 'tv-btn--primary tv-btn--big dn-open', { autofocus: true, id: 'open' }));
      var row = el('div', 'tv-row dn-actions-row', null, acts);
      row.appendChild(TV.button('Как играть', function () { TV.go('howto'); }, '', { id: 'howto' }));
      row.appendChild(TV.button('Настройки', function () { TV.go('settings'); }, '', { id: 'settings' }));

      var steps = el('div', 'dn-steps', null, cols);
      function step(n, title, text, cls) {
        var s = el('div', 'dn-step' + (cls ? ' ' + cls : ''), null, steps);
        el('div', 'dn-step-n', String(n), s);
        var t = el('div', 'dn-step-body', null, s);
        el('div', 'dn-step-title', title, t);
        el('div', 'dn-step-text', text, t);
        return s;
      }
      var s1 = step(1, 'Поставь приложение', 'Just Dance Now на каждый телефон:', 'dn-step--apps');
      var qrs = el('div', 'dn-qrs', null, s1);
      [['App Store', STORE.ios], ['Google Play', STORE.android]].forEach(function (x) {
        var q = el('div', 'dn-qr', null, qrs);
        q.appendChild(qrImg(x[1], 'dn-qr-img'));
        el('div', 'dn-qr-label', x[0], q);
      });
      step(2, 'Открой комнату', 'На экране появятся номер комнаты и код.');
      step(3, 'Подключись', 'В приложении: Join → код или номер комнаты.');
      el('div', 'dn-legal', 'Песни, подписка VIP и реклама — от Ubisoft. «Танцуем» — неофициальная оболочка сайта для личного использования.', ui.body);
    },
    onShow: function () {
      decor();
      var now = new Date();
      this.eyebrow.textContent = festOn() ? (now.getMonth() === 0 ? 'С Новым годом! Танцуют все' : 'С наступающим! Танцуют все') : 'Вечеринка у телевизора';
    }
  });

  /* ---------------- how to play ---------------- */
  TV.screen('howto', {
    render: function (root) {
      var ui = TV.layout(root, { sub: 'Как играть', hints: [['OK', 'понятно'], ['Назад', 'назад']] });
      var g = el('div', 'dn-how', null, ui.body);
      [
        ['Приложение', 'Каждому игроку — Just Dance Now на телефон (iPhone с iOS 12+, Android 7+).'],
        ['Комната', '«Открыть комнату» на этом экране. Номер и код появятся в левом верхнем углу.'],
        ['Подключение', 'На телефоне: Join → сканируй код или введи номер комнаты. Игроков сколько угодно.'],
        ['Танец', 'Песню выбирают на телефоне. Телефон в правой руке, повторяй за танцором как в зеркале.']
      ].forEach(function (x, i) {
        var c = el('div', 'dn-how-card', null, g);
        el('div', 'dn-how-n', String(i + 1), c);
        el('div', 'dn-how-title', x[0], c);
        el('div', 'dn-how-text', x[1], c);
      });
      var keys = el('div', 'dn-keys', null, ui.body);
      el('div', 'dn-keys-title', 'Пульт в комнате', keys);
      var kl = el('div', 'dn-keys-list', null, keys);
      [['Назад', 'меню', ''], ['', 'новая комната', 'red'], ['', 'подсказка', 'green'], ['', 'курсор', 'yellow'], ['', 'как подключиться', 'blue'], ['◀ ▶ ▲ ▼ OK', 'кнопки сайта', '']]
        .forEach(function (k) {
          var h = el('span', 'tv-hint', null, kl);
          el('span', 'tv-kbd' + (k[2] ? ' tv-kbd--' + k[2] : ''), k[0], h);
          el('span', null, k[1], h);
        });
      var row = el('div', 'tv-row dn-how-bottom', null, ui.body);
      el('div', 'tv-small tv-dim dn-how-note', 'Нужен интернет от 1 Мбит/с. Часть песен бесплатна, остальные — по подписке VIP от Ubisoft (оформляется в приложении).', row);
      row.appendChild(TV.button('Понятно', function () { TV.back(); }, 'tv-btn--primary', { autofocus: true }));
    }
  });

  /* ---------------- settings ---------------- */
  var LABELS = {
    ua: { auto: 'как компьютер (авто)', desktop: 'как компьютер (Chrome 131)', tv: 'как телевизор' },
    cookies: { necessary: 'только необходимые', off: 'не трогать' },
    mode: { auto: 'авто', write: 'с заставкой', direct: 'обычный переход' },
    fest: { auto: 'авто: 1 дек – 15 янв', on: 'всегда', off: 'выключен' }
  };
  var ORDER = { ua: ['auto', 'desktop', 'tv'], cookies: ['necessary', 'off'], mode: ['auto', 'write', 'direct'], fest: ['auto', 'on', 'off'] };
  function cycle(k) { var o = ORDER[k], i = o.indexOf(cfg[k]); cfg[k] = o[(i + 1) % o.length]; }
  TV.screen('settings', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { sub: 'Настройки', hints: [['▲ ▼', 'выбор'], ['OK', 'изменить'], ['Назад', 'готово']] });
      var list = el('div', 'tv-scroll dn-settings', null, ui.body);
      var col = el('div', 'tv-col', null, list);
      this.rows = {};
      function row(key, label, fn, autofocus) {
        var b = TV.button(label, function () { fn(); saveCfg(); self.paint(); }, 'tv-btn--wide tv-btn--left', { id: key, autofocus: autofocus });
        b.note = el('span', 'tv-btn-note', '', b);
        col.appendChild(b);
        self.rows[key] = b;
      }
      row('ua', 'Сайт видит', function () { cycle('ua'); }, true);
      row('awake', 'Не гасить экран в комнате', function () { cfg.awake = !cfg.awake; });
      row('hint', 'Подсказка «как подключиться»', function () { cfg.hint = !cfg.hint; });
      row('cookies', 'Плашка cookie', function () { cycle('cookies'); });
      row('mode', 'Способ открытия', function () { cycle('mode'); });
      row('fest', 'Новогодний режим', function () { cycle('fest'); decor(); });
      row('snow', 'Снег', function () { cfg.snow = !cfg.snow; decor(); });
      row('keepLog', 'Журнал отладки', function () { cfg.keepLog = !cfg.keepLog; if (!cfg.keepLog) { TV.store.remove('log'); } });
      var lb = TV.button('Показать журнал', function () { TV.go('log'); }, 'tv-btn--wide tv-btn--left', { id: 'showlog' });
      col.appendChild(lb);
      this.explain = el('div', 'tv-small tv-dim dn-set-note', '', ui.body);
      this.paint();
      root.addEventListener('tv:focus', function () { self.paint(); });
    },
    paint: function () {
      var r = this.rows, on = function (v) { return v ? 'включено' : 'выключено'; };
      r.ua.note.textContent = LABELS.ua[cfg.ua];
      r.awake.note.textContent = on(cfg.awake);
      r.hint.note.textContent = on(cfg.hint);
      r.cookies.note.textContent = LABELS.cookies[cfg.cookies];
      r.mode.note.textContent = LABELS.mode[cfg.mode];
      r.fest.note.textContent = LABELS.fest[cfg.fest];
      r.snow.note.textContent = festOn() ? (cfg.snow ? 'идёт' : 'выключен') : 'только в праздник';
      r.keepLog.note.textContent = on(cfg.keepLog) + (typeof DANCE_DEBUG === 'string' && DANCE_DEBUG ? ' · сборка шлёт журнал' : '');
      var f = TV.focused(), id = f && f.getAttribute('data-id');
      var X = {
        ua: 'Если сайт пишет, что браузер не поддерживается, — оставь «как компьютер». «Как телевизор» — для проверки.',
        awake: 'Во время танца пульт никто не трогает — без этого телевизор может включить заставку.',
        hint: 'Плашка внизу экрана комнаты; скрывается сама, зелёная кнопка показывает её снова.',
        cookies: '«Только необходимые» — отказываемся от лишних cookie, если сайт спросит. Согласие на все не нажимаем.',
        mode: 'Если комната не открывается — попробуй «обычный переход».',
        keepLog: 'Записывает, что происходит на сайте, — пригодится, если что-то не работает.',
        fest: 'Снег и праздничные цвета на главном экране.',
        snow: 'Лёгкий снег за кнопками.'
      };
      this.explain.textContent = X[id] || 'Журнал последних событий: загрузка сайта, ошибки, нажатия.';
    }
  });

  /* ---------------- log ---------------- */
  TV.screen('log', {
    render: function (root) {
      var ui = TV.layout(root, { sub: 'Журнал', hints: [['▲ ▼', 'листать'], ['OK', 'нажать'], ['Назад', 'назад']] });
      var box = el('div', 'tv-scroll dn-log', null, ui.body);
      var lines = Launcher.lines.slice(-120);
      if (!lines.length) { el('div', 'dn-log-line tv-dim', 'Пока пусто. Включи «Журнал отладки» и открой комнату.', box); }
      for (var i = lines.length - 1; i >= 0; i--) {
        el('div', 'dn-log-line', lines[i], box);
      }
      var row = el('div', 'tv-row tv-mt-2', null, ui.body);
      row.appendChild(TV.button('Назад', function () { TV.back(); }, 'tv-btn--primary', { autofocus: true }));
      row.appendChild(TV.button('Очистить', function () { Launcher.lines = []; TV.store.remove('log'); TV.refresh(); }));
      /* the log list scrolls with ▲ ▼ even though its lines are not focusable */
      this.box = box;
    },
    onKey: function (key) {
      if (key === TV.KEY.UP || key === TV.KEY.DOWN) {
        var b = this.box;
        if ((key === TV.KEY.UP && b.scrollTop > 0) || (key === TV.KEY.DOWN && b.scrollTop + b.clientHeight < b.scrollHeight)) {
          b.scrollTop += key === TV.KEY.UP ? -200 : 200;
          return true;
        }
      }
      return false;
    }
  });

  /* ---------------- room (the child window is on top; this is what shows if it is not) ---------------- */
  TV.screen('room', {
    render: function (root) {
      var ui = TV.layout(root, { sub: 'Комната', hints: [['OK', 'нажать'], ['Назад', 'закрыть комнату']], bodyClass: 'tv-body--middle' });
      var box = el('div', 'dn-roomwait', null, ui.body);
      eq(box, 5);
      this.title = el('div', 'tv-h1', 'Открываем комнату…', box);
      this.text = el('div', 'tv-lead', 'Сайт justdancenow.com загружается.', box);
      var row = el('div', 'tv-row tv-row--center tv-mt-3', null, box);
      row.appendChild(TV.button('Вернуться в комнату', function () { if (!Launcher.focusRoom()) { start(); } }, 'tv-btn--primary', { autofocus: true, id: 'back2room' }));
      row.appendChild(TV.button('Закрыть комнату', function () { Launcher.stop(); TV.home(); }, '', { id: 'close' }));
      var self = this;
      function start() {
        Launcher.open({
          ua: cfg.ua, hint: cfg.hint, cookies: cfg.cookies, mode: cfg.mode, awake: cfg.awake, keepLog: cfg.keepLog, splashMax: cfg.splashMax,
          onReady: function (code) {
            self.title.textContent = code ? 'Комната ' + code : 'Комната открыта';
            self.text.textContent = 'Она на экране поверх этого меню. Если ты видишь этот текст — нажми «Вернуться в комнату».';
          },
          onFail: function (kind, detail) { TV.replace('fail', { kind: kind, detail: detail }); },
          onMenu: function () { TV.home(); },
          onClosed: function () { TV.home(); },
          onExit: function () { TV.exit(); }
        });
      }
      this.start = start;
      start();
    },
    onKey: function (key) {
      if (key === TV.KEY.BACK) { Launcher.stop(); TV.home(); return true; }
      return false;
    },
    onHide: function () { Launcher.stop(); }
  });

  /* ---------------- failure ---------------- */
  TV.screen('fail', {
    render: function (root, p) {
      var ui = TV.layout(root, { sub: 'Комната', hints: [['◀ ▶', 'выбор'], ['OK', 'нажать'], ['Назад', 'в меню']], bodyClass: 'tv-body--middle' });
      var box = el('div', 'dn-fail', null, ui.body);
      el('div', 'tv-eyebrow dn-bad', 'Не открылось', box);
      var T = {
        network: ['Нет связи с justdancenow.com', 'Проверь интернет на телевизоре и попробуй ещё раз.'],
        timeout: ['Сайт не ответил за 20 секунд', 'Возможно, медленный интернет. Попробуй ещё раз.'],
        http: ['Сайт ответил ошибкой', 'Похоже, у сайта временные проблемы. Попробуй чуть позже.'],
        window: ['Телевизор не дал открыть окно', 'Перезапусти приложение. Если не поможет — в настройках выбери «обычный переход».']
      }[p.kind] || ['Что-то пошло не так', 'Попробуй ещё раз.'];
      el('div', 'tv-h1', T[0], box);
      el('div', 'tv-lead', T[1] + (p.detail ? ' (' + p.detail + ')' : ''), box);
      var row = el('div', 'tv-row tv-row--center tv-mt-3', null, box);
      row.appendChild(TV.button('Повторить', function () { TV.replace('room'); }, 'tv-btn--primary', { autofocus: true, id: 'retry' }));
      row.appendChild(TV.button('В меню', function () { TV.home(); }, '', { id: 'menu' }));
    }
  });

  TV.go('home');
})();
