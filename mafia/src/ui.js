/* «Мафия» — app state, settings, the night/day city scene behind every screen, sounds, and the menu screens:
   home, how to play, roles, settings, hub address, party options, custom roles. The game itself is in play.js. */
var Mf = (function () {
  'use strict';
  var M = Mafia;
  var el = TV.el;
  var A = {};
  A.GAME = 'mafia';

  /* -------------------------------------------------------------- settings */
  A.NIGHTS = [45, 60, 90, 120];
  A.SPEECHES = [30, 45, 60, 90];
  A.VOTES = [20, 30, 45];
  A.LASTS = [20, 30, 60];
  A.DEFAULTS = {
    preset: 'classic', custom: { maf: 1, don: 1, com: 1, doc: 1, beauty: 0, maniac: 0, guard: 0, journ: 0, kami: 0 },
    theme: 'city', intro: true, night: 60, speech: 60, vote: 30, nominate: 'nom', tie: 'revote', last: 'all', lastSecs: 30,
    reveal: true, comShoot: false, unanimous: false, fest: 'auto', snow: true
  };
  A.cfg = null;
  A.loadCfg = function () {
    var c = TV.store.get('cfg', null) || {}, k;
    A.cfg = {};
    for (k in A.DEFAULTS) {
      if (A.DEFAULTS.hasOwnProperty(k)) { A.cfg[k] = c.hasOwnProperty(k) ? c[k] : A.DEFAULTS[k]; }
    }
    var C = A.cfg;
    if (M.PRESETS.indexOf(C.preset) < 0) { C.preset = 'classic'; }
    if (!C.custom || typeof C.custom !== 'object') { C.custom = JSON.parse(JSON.stringify(A.DEFAULTS.custom)); }
    if (C.theme !== 'kids') { C.theme = 'city'; }
    if (A.NIGHTS.indexOf(C.night) < 0) { C.night = 60; }
    if (A.SPEECHES.indexOf(C.speech) < 0) { C.speech = 60; }
    if (A.VOTES.indexOf(C.vote) < 0) { C.vote = 30; }
    if (A.LASTS.indexOf(C.lastSecs) < 0) { C.lastSecs = 30; }
    if (['nom', 'free'].indexOf(C.nominate) < 0) { C.nominate = 'nom'; }
    if (['revote', 'none', 'all'].indexOf(C.tie) < 0) { C.tie = 'revote'; }
    if (['all', 'day', 'off'].indexOf(C.last) < 0) { C.last = 'all'; }
    if (['auto', 'on', 'off'].indexOf(C.fest) < 0) { C.fest = 'auto'; }
  };
  A.saveCfg = function () { TV.store.set('cfg', A.cfg); };
  A.cycle = function (list, v) { var i = list.indexOf(v); return list[(i + 1) % list.length]; };

  /* ---------------------------------------------------------------- season
     test hook: window.MAFIA_TODAY = '2026-12-24' */
  A.today = function () {
    var t = window.MAFIA_TODAY;
    if (t) { var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(t); if (m) { return new Date(+m[1], +m[2] - 1, +m[3], 12); } }
    return new Date();
  };
  A.festVisible = function () {
    var f = A.cfg ? A.cfg.fest : 'auto';
    return f === 'on' || (f !== 'off' && M.inSeason(A.today()));
  };
  A.mode = 'normal';           /* 'normal' | 'fest' — which tile started the game */
  A.themeId = function () { return A.mode === 'fest' ? 'fest' : A.cfg.theme; };
  A.T = function (id) { return M.theme(id || A.themeId()); };

  /* ------------------------------------------------------------------ hub */
  A.hub = { ok: null };
  A.hubHost = function () { return String(Party.url()).replace(/^https?:\/\//, ''); };
  A.checkHub = function (cb) { Party.available(function (ok) { A.hub.ok = !!ok; if (cb) { cb(A.hub.ok); } }); };

  /* ---------------------------------------------------------------- sounds
     Small synthesised cues on top of the kit blips; silent when the kit sound is off. */
  var actx = null;
  A.cue = function (name) {
    if (!TV.sound()) { return; }
    var C = {
      night: [['sine', 392, 0, 0.5], ['sine', 330, 0.35, 0.6], ['sine', 262, 0.75, 1.1]],
      morning: [['triangle', 523, 0, 0.25], ['triangle', 659, 0.18, 0.25], ['triangle', 784, 0.36, 0.5]],
      death: [['sine', 147, 0, 0.9], ['sine', 110, 0.2, 1.0]],
      calm: [['triangle', 659, 0, 0.3], ['triangle', 880, 0.22, 0.45]],
      gavel: [['square', 196, 0, 0.08], ['square', 196, 0.16, 0.08], ['square', 147, 0.32, 0.25]]
    }[name];
    if (!C) { TV.sfx(name); return; }
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { return; }
      actx = actx || new AC();
      if (actx.state === 'suspended' && actx.resume) { actx.resume(); }
      var now = actx.currentTime + 0.01;
      for (var i = 0; i < C.length; i++) {
        var o = actx.createOscillator(), g = actx.createGain(), t0 = now + C[i][2], t1 = t0 + C[i][3];
        o.type = C[i][0];
        o.frequency.setValueAtTime(C[i][1], t0);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.06, t0 + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, t1);
        o.connect(g); g.connect(actx.destination);
        o.start(t0); o.stop(t1 + 0.05);
      }
    } catch (e) { /* sound must never break the game */ }
  };

  /* ---------------------------------------------------------------- scene
     One layer behind every screen (first child of the stage): the sky (night and day layers cross-fade by opacity),
     stars, the moon and the sun (moved by transform), the skyline — one SVG with a handful of paths, so the DOM stays
     small. Kids: a forest with cottages. Festive: snow on the roofs, a garland and CSS snowflakes. */
  var scene = null;
  function rects(list) {
    var d = [], i;
    for (i = 0; i < list.length; i++) { var r = list[i]; d.push('M' + r[0] + ' ' + r[1] + 'h' + r[2] + 'v' + r[3] + 'h-' + r[2] + 'z'); }
    return d.join('');
  }
  function city(r, snow) {
    var b = [], lit = [], dark = [], caps = [], x = -20, H = 420;
    while (x < 1940) {
      var w = 70 + Math.round(r() * 120), h = 110 + Math.round(r() * 250);
      if (r() < 0.12) { h += 90; }
      b.push([x, H - h, w, h]);
      if (r() < 0.25) { b.push([x + Math.round(w * 0.3), H - h - 34, Math.round(w * 0.3), 34]); }
      if (snow) { caps.push([x, H - h - 7, w, 9]); }
      for (var wy = H - h + 22; wy < H - 26; wy += 30) {
        for (var wx = x + 12; wx < x + w - 18; wx += 24) {
          var q = r();
          if (q < 0.27) { lit.push([wx, wy, 11, 15]); } else if (q < 0.75) { dark.push([wx, wy, 11, 15]); }
        }
      }
      x += w + Math.round(r() * 10) - 2;
    }
    return '<svg class="mf-skyline" viewBox="0 0 1920 420" preserveAspectRatio="none" aria-hidden="true">' +
      '<path class="mf-bld" d="' + rects(b) + '"/>' +
      '<path class="mf-win-dark" d="' + rects(dark) + '"/>' +
      '<path class="mf-win-lit" d="' + rects(lit) + '"/>' +
      (snow ? '<path class="mf-snowcap" d="' + rects(caps) + '"/>' : '') + '</svg>';
  }
  function forest(r) {
    var trees = [], houses = [], lit = [], x = -40, H = 420;
    while (x < 1960) {
      var w = 60 + Math.round(r() * 70), h = 140 + Math.round(r() * 190);
      trees.push('M' + x + ' ' + H + 'L' + (x + w / 2) + ' ' + (H - h) + 'L' + (x + w) + ' ' + H + 'z');
      x += Math.round(w * 0.55);
    }
    var hx = [260, 760, 1250, 1650];
    for (var i = 0; i < hx.length; i++) {
      var X = hx[i] + Math.round(r() * 80), W = 150 + Math.round(r() * 40), Y = H - 110;
      houses.push('M' + X + ' ' + H + 'V' + Y + 'L' + (X + W / 2) + ' ' + (Y - 70) + 'L' + (X + W) + ' ' + Y + 'V' + H + 'z');
      lit.push([X + 30, Y + 30, 26, 26]);
      lit.push([X + W - 56, Y + 30, 26, 26]);
    }
    return '<svg class="mf-skyline mf-forest" viewBox="0 0 1920 420" preserveAspectRatio="none" aria-hidden="true">' +
      '<path class="mf-bld mf-trees-far" d="' + trees.join('') + '" transform="translate(30 -40)"/>' +
      '<path class="mf-bld" d="' + trees.join('') + houses.join('') + '"/>' +
      '<path class="mf-win-lit" d="' + rects(lit) + '"/></svg>';
  }
  function buildScene(kind) {
    var stage = document.querySelector('.tv-stage');
    if (!scene) {
      scene = el('div', 'mf-scene');
      scene.setAttribute('aria-hidden', 'true');
      stage.insertBefore(scene, stage.firstChild);
    }
    if (scene.kind === kind) { return; }
    scene.kind = kind;
    TV.clear(scene);
    el('div', 'mf-sky mf-sky--day', null, scene);
    var night = el('div', 'mf-sky mf-sky--night', null, scene);
    var r = TV.rng('mafia-stars');
    for (var i = 0; i < 46; i++) {
      var s = el('i', 'mf-star' + (i % 5 === 0 ? ' mf-star--big' : ''), null, night);
      s.style.left = Math.round(r() * 1900) + 'px';
      s.style.top = Math.round(r() * 560) + 'px';
      s.style.opacity = String(Math.round((0.25 + r() * 0.6) * 100) / 100);
    }
    el('div', 'mf-sun', null, scene);
    el('div', 'mf-moon', null, scene);
    var sky = el('div', 'mf-city', null, scene);
    sky.innerHTML = kind === 'kids' ? forest(TV.rng('mafia-forest')) : city(TV.rng('mafia-city'), kind === 'fest');
    el('div', 'mf-ground', null, scene);
    if (kind === 'fest') {
      var garland = el('div', 'mf-garland', null, scene);
      for (var g = 0; g < 34; g++) { el('i', 'mf-g' + (g % 3), null, garland); }
      var snow = el('div', 'mf-snow', null, scene);
      var q = TV.rng('mafia-snow');
      for (var f = 0; f < 42; f++) {
        var fl = el('i', 'mf-flake mf-flake--' + (f % 3), null, snow);
        var size = 6 + Math.round(q() * 12), dur = 10 + q() * 10;
        fl.style.left = Math.round(q() * 1890) + 'px';
        fl.style.width = size + 'px';
        fl.style.height = size + 'px';
        fl.style.opacity = String(Math.round((0.3 + q() * 0.5) * 100) / 100);
        fl.style.animationDuration = dur.toFixed(1) + 's';
        fl.style.animationDelay = (-q() * dur).toFixed(1) + 's';
      }
      scene.snowEl = snow;
    }
  }
  /* where: 'menu' (festive whenever the season is on) or 'game' (festive only in the festive game);
     time: 'night' | 'day' | 'dusk' */
  A.scene = function (where, time, hero) {
    var fest = A.festVisible() && (where === 'menu' || A.mode === 'fest');
    var kind = fest ? 'fest' : (where === 'game' && A.cfg.theme === 'kids' && A.mode !== 'fest' ? 'kids' : 'city');
    buildScene(kind);
    var b = document.body.classList;
    b.toggle('mf-fest', kind === 'fest');
    b.toggle('mf-kids', kind === 'kids');
    b.toggle('mf-day', time === 'day');
    b.toggle('mf-dusk', time === 'dusk');
    b.toggle('mf-hero', !!hero);
    if (scene.snowEl) { scene.snowEl.hidden = A.cfg.snow === false; }
  };
  A.sceneState = function () {
    return { kind: scene ? scene.kind : null, day: document.body.classList.contains('mf-day'),
             fest: document.body.classList.contains('mf-fest'), kids: document.body.classList.contains('mf-kids'),
             flakes: scene ? scene.querySelectorAll('.mf-flake').length : 0,
             snow: !!(scene && scene.snowEl && !scene.snowEl.hidden) };
  };

  /* ---------------------------------------------------------------- widgets */
  A.optionRow = function (label, onPick, id) {
    var b = el('div', 'tv-btn tv-btn--wide tv-btn--left mf-opt');
    b.setAttribute('data-focus', '');
    if (id) { b.setAttribute('data-id', id); }
    el('span', 'mf-opt-label', label, b);
    b.note = el('span', 'tv-btn-note', '', b);
    b.addEventListener('click', function () { onPick(b); });
    return b;
  };
  A.disable = function (node, off) {
    node.classList.toggle('is-disabled', !!off);
    if (off) { node.setAttribute('data-disabled', ''); } else { node.removeAttribute('data-disabled'); }
  };
  A.wordmark = function (parent, small) {
    var w = el('div', 'mf-wordmark' + (small ? ' mf-wordmark--small' : ''), null, parent);
    var moon = el('div', 'mf-wm-moon', null, w);
    moon.innerHTML = '<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M64 8a44 44 0 1 0 28 72A36 36 0 0 1 64 8z" fill="currentColor"/></svg>';
    el('div', 'mf-wm-text', 'МАФИЯ', w);
    return w;
  };
  function tile(mark, title, sub, id, extra) {
    var t = el('div', 'tv-tile mf-tile ' + (extra || ''), [
      el('div', 'tv-tile-mark', mark),
      el('div', 'mf-tile-text', [el('div', 'tv-tile-title', title), el('div', 'tv-tile-sub', sub)])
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
      root.classList.add('mf-home-screen');
      var ui = TV.layout(root, { hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'открыть'], ['Назад', 'выход']] });
      this.chipHub = el('div', 'tv-chip mf-hubchip', 'Хаб: проверяем…', ui.right);
      var home = el('div', 'mf-home', null, ui.body);
      var left = el('div', 'mf-home-left', null, home);
      this.eyebrow = el('div', 'tv-eyebrow mf-eyebrow', '', left);
      A.wordmark(left);
      this.lead = el('p', 'tv-lead mf-home-lead', 'Город засыпает. Просыпается мафия. Телевизор ведёт игру, роли — на телефонах.', left);
      this.stats = el('div', 'tv-chips mf-home-stats', null, left);
      var menu = el('div', 'mf-home-menu tv-stagger', null, home);
      this.tPlay = tile('▶', 'Играть', '', 'play', 'mf-tile--main tv-anim-rise');
      menu.appendChild(this.tPlay);
      this.tFest = tile('\u2744', 'Новогодняя мафия', 'Праздничные роли — сюрприз', 'fest', 'mf-tile--fest tv-anim-rise');
      menu.appendChild(this.tFest);
      var row = el('div', 'mf-home-row', null, menu);
      row.appendChild(tile('?', 'Как играть', 'Правила и роли', 'howto', 'tv-tile--row mf-tile--small tv-anim-rise'));
      row.appendChild(tile('≡', 'Настройки', 'Звук, хаб, праздник', 'settings', 'tv-tile--row mf-tile--small tv-anim-rise'));
      this.tPlay.setAttribute('data-autofocus', '');
      this.paint();
    },
    onShow: function () {
      var self = this;
      A.mode = 'normal';
      A.scene('menu', 'night', true);
      this.paint();
      A.checkHub(function () { if (TV.current().name === 'home') { self.paint(); } });
    },
    paint: function () {
      var fest = A.festVisible(), saved = A.party.resumable(), st = TV.store.get('stats', {}) || {}, hub = A.hub;
      this.chipHub.className = 'tv-chip mf-hubchip' + (hub.ok ? ' is-ok' : (hub.ok === false ? ' is-down' : ''));
      this.chipHub.textContent = hub.ok ? 'Хаб на связи' : (hub.ok === false ? 'Хаб недоступен' : 'Хаб: проверяем…');
      this.tFest.hidden = !fest;
      if (!fest && TV.focused() === this.tFest) { TV.focus(this.tPlay, true); }
      var now = A.today();
      this.eyebrow.textContent = fest ? (M.inSeason(now) && now.getMonth() === 0 ? 'С Новым годом · 5–16 игроков' : 'С наступающим · 5–16 игроков')
                                      : 'Ночной город · 5–16 игроков';
      this.tPlay.classList.toggle('is-unavail', hub.ok === false);
      if (hub.ok === false) {
        this.tPlay.sub.textContent = 'Недоступно: домашний сервер игр не отвечает. OK — проверить ещё раз';
      } else if (saved) {
        this.tPlay.sub.textContent = 'Продолжить партию: ' + A.phaseName(saved) + ' · код ' + saved.code;
      } else {
        this.tPlay.sub.textContent = hub.ok === null ? 'Ищем домашний сервер игр…' : 'Нужны телефоны: на каждом — своя роль';
      }
      TV.clear(this.stats);
      if (st.games) {
        el('div', 'tv-chip', ['Партий', el('b', '', String(st.games))], this.stats);
        el('div', 'tv-chip', ['Город', el('b', '', String(st.town || 0))], this.stats);
        el('div', 'tv-chip', ['Мафия', el('b', '', String(st.mafia || 0))], this.stats);
        if (st.maniac) { el('div', 'tv-chip', ['Маньяк', el('b', '', String(st.maniac))], this.stats); }
      } else {
        el('div', 'tv-chip', ['Ролей', el('b', '', '10')], this.stats);
        el('div', 'tv-chip', ['Игроков', el('b', '', '5–16')], this.stats);
      }
    },
    openLobby: function (fest) {
      var saved = A.party.resumable();
      A.mode = (saved ? saved.fest : fest) ? 'fest' : 'normal';
      TV.go('lobby');
    },
    tryPlay: function (fest) {
      var self = this;
      if (A.hub.ok) { this.openLobby(fest); return; }
      TV.toast('Проверяем хаб…', 1200);
      A.checkHub(function (ok) {
        if (TV.current().name !== 'home') { return; }
        self.paint();
        if (ok) { self.openLobby(fest); return; }
        TV.dialog({
          title: 'Хаб не отвечает',
          text: 'В «Мафию» играют с телефонами: у каждого своя тайная роль и ночной ход. Для этого нужен домашний сервер игр по адресу ' +
                A.hubHost() + '. Проверь, что он включён и телевизор в той же сети Wi-Fi.',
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
    { n: '☾', title: 'Ночь', lines: ['Телевизор объявляет ночь. У каждого на телефоне ночной ход — даже у мирных, чтобы никто не догадался.', 'Мафия выбирает жертву, Комиссар проверяет, Доктор спасает.'] },
    { n: '☀', title: 'Утро', lines: ['Телевизор рассказывает, кто покинул игру — или что ночь прошла спокойно. Выбывший говорит последнее слово.'] },
    { n: '◉', title: 'День', lines: ['Все по очереди говорят — у каждого своя минута. С телефона можно выставить подозреваемого на голосование.'] },
    { n: '✓', title: 'Голосование', lines: ['Голосуют на телефонах. Больше всех голосов — игрок покидает игру. Ничья — оправдания и переголосование.'] }
  ];
  TV.screen('howto', {
    render: function (root) {
      var ui = TV.layout(root, { sub: 'Как играть', hints: [['◀ ▶', 'выбор'], ['OK', 'открыть'], ['Назад', 'меню']] });
      var grid = el('div', 'mf-howto tv-stagger', null, ui.body);
      for (var i = 0; i < HOWTO.length; i++) {
        var c = el('div', 'mf-howto-card tv-anim-rise', null, grid);
        var head = el('div', 'mf-howto-head', null, c);
        el('div', 'mf-howto-n', HOWTO[i].n, head);
        el('div', 'tv-h2', HOWTO[i].title, head);
        for (var j = 0; j < HOWTO[i].lines.length; j++) { el('p', 'mf-howto-line', HOWTO[i].lines[j], c); }
      }
      var bottom = el('div', 'mf-howto-bottom', null, ui.body);
      el('p', 'mf-howto-goal', 'Город побеждает, когда мафии не осталось. Мафия — когда её столько же, сколько остальных.', bottom);
      var row = el('div', 'tv-row', null, bottom);
      row.appendChild(TV.button('Понятно', function () { TV.back(); }, 'tv-btn--primary', { autofocus: true, id: 'ok' }));
      row.appendChild(TV.button('Все роли', function () { TV.go('roleinfo'); }, '', { id: 'roles' }));
    },
    onShow: function () { A.scene('menu', 'dusk'); }
  });

  TV.screen('roleinfo', {
    render: function (root) {
      var T = A.T(A.festVisible() && A.mode === 'fest' ? 'fest' : A.cfg.theme);
      var ui = TV.layout(root, { sub: 'Роли · ' + T.label, hints: [['▲ ▼ ◀ ▶', 'листать'], ['Назад', 'назад']] });
      var box = el('div', 'mf-roleinfo tv-scroll', null, ui.body);
      for (var i = 0; i < M.ROLES.length; i++) {
        var r = M.ROLES[i], team = M.TEAM[r];
        var c = el('div', 'mf-rolecard mf-team--' + team, null, box);
        c.setAttribute('data-focus', '');
        c.setAttribute('data-id', 'r-' + r);
        var top = el('div', 'mf-rolecard-top', null, c);
        el('div', 'mf-rolecard-name', T.roles[r].name, top);
        el('div', 'mf-rolecard-team', team === 'solo' ? 'одиночка' : 'команда: ' + T.teams[team], top);
        el('p', 'mf-rolecard-desc', T.roles[r].desc, c);
      }
      box.firstChild.setAttribute('data-autofocus', '');
    },
    onShow: function () { A.scene('menu', 'night'); }
  });

  /* --------------------------------------------------------------- settings */
  TV.screen('settings', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { sub: 'Настройки', hints: [['▲ ▼', 'выбор'], ['OK', 'изменить'], ['Назад', 'меню']] });
      var wrap = el('div', 'mf-settings', null, ui.body);
      var list = el('div', 'mf-settings-list', null, wrap);
      var side = el('div', 'mf-panel mf-settings-side', null, wrap);
      this.rows = {
        sound: A.optionRow('Звук', function () { TV.sound(!TV.sound()); self.paint(); }, 'sound'),
        fest: A.optionRow('Новогодний режим', function () {
          A.cfg.fest = A.cfg.fest === 'auto' ? 'on' : (A.cfg.fest === 'on' ? 'off' : 'auto');
          A.saveCfg(); A.scene('menu', 'night'); self.paint();
        }, 'fest'),
        snow: A.optionRow('Снег', function () { A.cfg.snow = A.cfg.snow === false; A.saveCfg(); A.scene('menu', 'night'); self.paint(); }, 'snow'),
        hub: A.optionRow('Хаб', function () {
          self.rows.hub.note.textContent = 'проверяем…';
          A.checkHub(function () { if (TV.current().name === 'settings') { self.paint(); } });
        }, 'hub'),
        addr: A.optionRow('Адрес хаба', function () { TV.go('hubaddr'); }, 'addr'),
        stats: A.optionRow('Сбросить статистику', function () {
          TV.dialog({ title: 'Сбросить статистику?', text: 'Счёт побед города, мафии и маньяка обнулится.',
                      buttons: [{ label: 'Нет', primary: true }, { label: 'Сбросить', onPick: function () { TV.store.remove('stats'); self.paint(); TV.toast('Статистика сброшена'); } }] });
        }, 'stats')
      };
      this.rows.sound.setAttribute('data-autofocus', '');
      for (var k in this.rows) { if (this.rows.hasOwnProperty(k)) { list.appendChild(this.rows[k]); } }
      el('div', 'tv-eyebrow', 'Счёт побед', side);
      this.statEl = el('p', 'mf-side-text', '', side);
      el('div', 'tv-eyebrow tv-mt-2', 'Телефоны', side);
      el('p', 'mf-side-text', 'Игроки открывают на телефоне адрес хаба или сканируют QR-код в комнате ожидания.', side);
      this.paint();
    },
    onShow: function () { A.scene('menu', 'night'); this.paint(); },
    paint: function () {
      var r = this.rows, st = TV.store.get('stats', {}) || {};
      r.sound.note.textContent = TV.sound() ? 'включён' : 'выключен';
      r.fest.note.textContent = A.cfg.fest === 'on' ? 'всегда' : (A.cfg.fest === 'off' ? 'выключен' : 'авто: 1 дек – 15 янв');
      r.snow.note.textContent = A.cfg.snow === false ? 'выключен' : 'идёт';
      A.disable(r.snow, !A.festVisible());
      if (!A.festVisible()) { r.snow.note.textContent = 'только в праздник'; }
      r.hub.note.textContent = A.hub.ok ? 'на связи' : (A.hub.ok === false ? 'не отвечает' : 'не проверен');
      r.addr.note.textContent = A.hubHost();
      r.stats.note.textContent = st.games ? st.games + ' ' + M.plural(st.games, 'партия', 'партии', 'партий') : 'пусто';
      this.statEl.textContent = st.games ? 'Партий: ' + st.games + '. Город победил ' + (st.town || 0) + ', мафия — ' + (st.mafia || 0) +
        (st.maniac ? ', маньяк — ' + st.maniac : '') + (st.draw ? ', ничьих — ' + st.draw : '') + '.' : 'Пока не сыграно ни одной партии.';
    }
  });

  /* ------------------------------------------------------------ hub address */
  var DEFAULT_HUB = '192.168.55.78:8787';
  TV.screen('hubaddr', {
    render: function (root) {
      var self = this;
      this.value = A.hubHost();
      var ui = TV.layout(root, { sub: 'Адрес хаба', hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'нажать'], ['0–9', 'цифры'], ['Назад', 'отмена']] });
      var wrap = el('div', 'mf-addr', null, ui.body);
      var left = el('div', 'mf-addr-left', null, wrap);
      el('div', 'tv-eyebrow', 'Адрес домашнего сервера игр', left);
      this.display = el('div', 'mf-addr-display', '', left);
      el('p', 'tv-text tv-dim tv-mt-2', 'IP-адрес и порт сервера в домашней сети, например ' + DEFAULT_HUB + '. Этот же адрес открывают телефоны.', left);
      var row = el('div', 'tv-row tv-mt-3', null, left);
      row.appendChild(TV.button('Сохранить', function () { self.save(); }, 'tv-btn--primary', { id: 'save' }));
      row.appendChild(TV.button('По умолчанию', function () { self.value = DEFAULT_HUB; self.paint(); }, '', { id: 'def' }));
      var pad = el('div', 'mf-addr-pad', null, wrap);
      var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', ':', '⌫'];
      for (var i = 0; i < keys.length; i++) { pad.appendChild(key(keys[i])); }
      function key(ch) {
        var k = el('div', 'tv-key' + (ch === '⌫' ? ' tv-key--wide' : ''), ch);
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
      A.hub.ok = null;
      TV.toast('Адрес сохранён');
      TV.back();
      A.checkHub(function () { var c = TV.current(); if (c && (c.name === 'settings' || c.name === 'home')) { TV.refresh(); } });
    },
    onShow: function () { A.scene('menu', 'night'); },
    onKey: function (key) { var d = TV.digit(key); if (d >= 0) { this.type(String(d)); return true; } return false; }
  });

  /* ------------------------------------------------------- party options */
  A.presetLabel = function (p) { return { classic: 'Классика', sport: 'Спортивная', custom: 'Свои роли' }[p]; };
  A.countsFor = function (n) { return M.preset(A.cfg.preset, Math.max(M.MIN, Math.min(M.MAX, n)), A.cfg.custom); };
  A.optsSummary = function () {
    var C = A.cfg;
    return [A.presetLabel(C.preset), A.mode === 'fest' ? null : (C.theme === 'kids' ? 'детская' : null),
            'ночь ' + C.night + ' с', 'речь ' + C.speech + ' с', C.nominate === 'nom' ? 'по выставленным' : 'голосуют за любого',
            C.intro ? 'ночь знакомства' : null].filter(function (x) { return !!x; }).join(' · ');
  };
  var EXPLAIN = {
    preset: ['Набор ролей', 'Классика — роли растут с числом игроков: с 8 — Красотка, с 11 — Маньяк, с 12 — Телохранитель, с 14 — Журналист, с 15 — Камикадзе. Спортивная — только мирные, мафия, Дон и Комиссар. Свои роли — собираешь сам.'],
    custom: ['Свои роли', 'Сколько каких ролей. Мирные жители добавляются сами — до числа игроков.'],
    theme: ['Тема', 'Город — классика. Деревня — детская версия: вместо мафии волки, никого не убивают — уводят в лес или усыпляют.'],
    intro: ['Первая ночь', 'Ночь знакомства: мафия узнаёт друг друга, а выстрелов нет. Комиссар и Дон уже проверяют — к первому дню у них есть что сказать.'],
    night: ['Время ночи', 'Сколько секунд на ночные ходы. Кто не успел — пропускает ход. Если все сходили раньше, утро наступит раньше.'],
    speech: ['Речь', 'Сколько секунд у каждого днём. Говорят по кругу, каждый день начинает следующий по порядку.'],
    nominate: ['Голосование', 'По выставленным — как в спортивной мафии: днём с телефона выставляют подозреваемых, голосуют только за них. За любого — проще: голосуют сразу за любого живого игрока.'],
    vote: ['Время голосования', 'Сколько секунд на голос. Кто не успел — воздержался.'],
    tie: ['Ничья', 'Переголосование — у каждого 30 секунд на оправдание, потом голосуют снова; если опять поровну — «выгнать всех?». Или сразу никого. Или сразу всех.'],
    last: ['Последнее слово', 'Кто покинул игру, может сказать последнее слово: и после ночи, и после голосования — или только после голосования.'],
    lastSecs: ['Длина последнего слова', 'Сколько секунд на последнее слово.'],
    reveal: ['Роли выбывших', 'Показывать ли роль того, кто покинул игру. Не показывать — сложнее и азартнее.'],
    comShoot: ['Комиссар', 'Может ли Комиссар после проверки ещё и выстрелить. Попадёт в мирного — тот тоже выбывает.'],
    unanimous: ['Выстрел мафии', 'Большинство: решает большинство, при равенстве — Дон. Единогласно: если мафия не договорилась — промах.']
  };
  TV.screen('options', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { sub: 'Настройки партии', hints: [['▲ ▼', 'выбор'], ['OK', 'изменить'], ['Назад', 'к игрокам']] });
      var wrap = el('div', 'mf-settings', null, ui.body);
      var list = el('div', 'mf-settings-list mf-options tv-scroll', null, wrap);
      this.side = el('div', 'mf-panel mf-settings-side', null, wrap);
      var C = A.cfg;
      function set(fn) { return function () { fn(); A.saveCfg(); self.paint(); }; }
      this.rows = {
        preset: A.optionRow('Набор ролей', set(function () { C.preset = A.cycle(M.PRESETS, C.preset); }), 'preset'),
        custom: A.optionRow('Свои роли', function () { TV.go('roles'); }, 'custom'),
        theme: A.optionRow('Тема', set(function () { C.theme = C.theme === 'kids' ? 'city' : 'kids'; }), 'theme'),
        intro: A.optionRow('Первая ночь', set(function () { C.intro = !C.intro; }), 'intro'),
        night: A.optionRow('Время ночи', set(function () { C.night = A.cycle(A.NIGHTS, C.night); }), 'night'),
        speech: A.optionRow('Речь', set(function () { C.speech = A.cycle(A.SPEECHES, C.speech); }), 'speech'),
        nominate: A.optionRow('Голосование', set(function () { C.nominate = C.nominate === 'nom' ? 'free' : 'nom'; }), 'nominate'),
        vote: A.optionRow('Время голосования', set(function () { C.vote = A.cycle(A.VOTES, C.vote); }), 'vote'),
        tie: A.optionRow('Ничья', set(function () { C.tie = A.cycle(['revote', 'none', 'all'], C.tie); }), 'tie'),
        last: A.optionRow('Последнее слово', set(function () { C.last = A.cycle(['all', 'day', 'off'], C.last); }), 'last'),
        lastSecs: A.optionRow('Длина последнего слова', set(function () { C.lastSecs = A.cycle(A.LASTS, C.lastSecs); }), 'lastSecs'),
        reveal: A.optionRow('Роли выбывших', set(function () { C.reveal = !C.reveal; }), 'reveal'),
        comShoot: A.optionRow('Комиссар', set(function () { C.comShoot = !C.comShoot; }), 'comShoot'),
        unanimous: A.optionRow('Выстрел мафии', set(function () { C.unanimous = !C.unanimous; }), 'unanimous')
      };
      this.rows.preset.setAttribute('data-autofocus', '');
      for (var k in this.rows) { if (this.rows.hasOwnProperty(k)) { list.appendChild(this.rows[k]); } }
      this.sideTitle = el('div', 'tv-eyebrow', '', this.side);
      this.sideText = el('p', 'mf-side-text', '', this.side);
      this.sideComp = el('p', 'mf-side-comp', '', this.side);
      list.addEventListener('tv:focus', function (e) { self.explain(e.target.getAttribute('data-id')); });
      this.paint();
    },
    onShow: function () { A.scene('game', 'dusk'); this.paint(); var f = TV.focused(); this.explain(f && f.getAttribute('data-id')); },
    paint: function () {
      var r = this.rows, C = A.cfg, T = A.T(), ingame = A.party.inGame();
      A.scene('game', 'dusk');
      r.preset.note.textContent = A.presetLabel(C.preset);
      r.custom.note.textContent = C.preset === 'custom' ? 'настроить' : 'только для набора «Свои роли»';
      A.disable(r.custom, C.preset !== 'custom');
      r.theme.note.textContent = A.mode === 'fest' ? 'новогодняя' : (C.theme === 'kids' ? 'Деревня · детская' : 'Город · классика');
      A.disable(r.theme, A.mode === 'fest');
      r.intro.note.textContent = C.intro ? 'знакомство, без выстрелов' : 'сразу охота';
      r.night.note.textContent = C.night + ' секунд';
      r.speech.note.textContent = C.speech + ' секунд';
      r.nominate.note.textContent = C.nominate === 'nom' ? 'по выставленным' : 'за любого';
      r.vote.note.textContent = C.vote + ' секунд';
      r.tie.note.textContent = { revote: 'переголосование', none: 'никто не уходит', all: 'уходят все' }[C.tie];
      r.last.note.textContent = { all: 'ночью и днём', day: 'только после голосования', off: 'нет' }[C.last];
      r.lastSecs.note.textContent = C.lastSecs + ' секунд';
      A.disable(r.lastSecs, C.last === 'off');
      r.reveal.note.textContent = C.reveal ? 'показывать' : 'скрывать до конца';
      r.comShoot.note.textContent = C.comShoot ? 'проверяет и стреляет' : 'только проверяет';
      r.unanimous.note.textContent = C.unanimous ? 'единогласно' : 'большинством';
      for (var k in r) { if (r.hasOwnProperty(k) && k !== 'custom' && k !== 'theme' && k !== 'lastSecs') { A.disable(r[k], ingame); } }
      if (ingame) { A.disable(r.custom, true); A.disable(r.theme, true); }
      var n = Math.max(M.MIN, A.party.count() || M.MIN), counts = A.countsFor(n);
      var err = M.checkCounts(counts, n);
      this.sideComp.textContent = 'Для ' + n + ' ' + M.plural(n, 'игрока', 'игроков', 'игроков') + ': ' + M.composition(counts, T) + (err ? '. ' + err : '');
      this.sideComp.classList.toggle('is-wrong', !!err);
    },
    explain: function (id) {
      var t = EXPLAIN[id] || EXPLAIN.preset;
      this.sideTitle.textContent = t[0];
      this.sideText.textContent = t[1];
    }
  });

  /* ------------------------------------------------------- custom roles */
  TV.screen('roles', {
    render: function (root) {
      var self = this, T = A.T();
      var ui = TV.layout(root, { sub: 'Свои роли', hints: [['▲ ▼', 'роль'], ['◀ ▶', 'меньше / больше'], ['OK', '+1'], ['Назад', 'готово']] });
      var wrap = el('div', 'mf-settings', null, ui.body);
      var list = el('div', 'mf-settings-list mf-roles-list mf-options tv-scroll', null, wrap);
      this.side = el('div', 'mf-panel mf-settings-side', null, wrap);
      this.rows = {};
      var roles = M.ROLES.filter(function (r) { return r !== 'civ'; });
      for (var i = 0; i < roles.length; i++) {
        (function (r) {
          var row = A.optionRow(T.roles[r].name, function () { self.bump(r, 1, true); }, 'c-' + r);
          row.classList.add('mf-team-row--' + M.TEAM[r]);
          row.setAttribute('data-silent', '');
          row.role = r;
          self.rows[r] = row;
          list.appendChild(row);
        })(roles[i]);
      }
      this.rows.maf.setAttribute('data-autofocus', '');
      this.sideTitle = el('div', 'tv-eyebrow', '', this.side);
      this.sideText = el('p', 'mf-side-text', '', this.side);
      this.sideComp = el('p', 'mf-side-comp', '', this.side);
      list.addEventListener('tv:focus', function (e) { self.explain(e.target.role); });
      this.paint();
    },
    onShow: function () { A.scene('game', 'dusk'); this.paint(); var f = TV.focused(); this.explain(f && f.role); },
    max: function (r) { return M.UNIQUE[r] ? 1 : M.MAX_MAF; },
    bump: function (r, d, wrap) {
      var c = A.cfg.custom, v = (c[r] | 0) + d;
      if (v > this.max(r)) { if (!wrap) { TV.sfx('bad'); return; } v = 0; }
      if (v < 0) { TV.sfx('bad'); return; }
      c[r] = v;
      TV.sfx('move');
      A.saveCfg();
      this.paint();
    },
    onKey: function (key) {
      var f = TV.focused();
      if (!f || !f.role) { return false; }
      if (key === TV.KEY.LEFT) { this.bump(f.role, -1); return true; }
      if (key === TV.KEY.RIGHT) { this.bump(f.role, 1); return true; }
      return false;
    },
    paint: function () {
      var c = A.cfg.custom, T = A.T(), k;
      for (k in this.rows) { if (this.rows.hasOwnProperty(k)) { this.rows[k].note.textContent = '◀  ' + (c[k] | 0) + '  ▶'; this.rows[k].classList.toggle('is-zero', !(c[k] | 0)); } }
      var n = Math.max(M.MIN, A.party.count() || 8), counts = M.preset('custom', n, c), err = M.checkCounts(counts, n);
      this.sideComp.textContent = 'Для ' + n + ' ' + M.plural(n, 'игрока', 'игроков', 'игроков') + ': ' + M.composition(counts, T) + (err ? '. ' + err : '');
      this.sideComp.classList.toggle('is-wrong', !!err);
    },
    explain: function (r) {
      var T = A.T();
      if (!r) { return; }
      this.sideTitle.textContent = T.roles[r].name + (M.TEAM[r] === 'mafia' ? ' · ' + T.teams.mafia : (M.TEAM[r] === 'solo' ? ' · одиночка' : ''));
      this.sideText.textContent = T.roles[r].desc;
    }
  });

  return A;
})();
