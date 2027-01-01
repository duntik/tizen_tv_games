/* «Морской бой» / Battleship — app state, settings, the harbour at dusk behind every screen, ships and boards drawn
   with CSS, sound cues and the menu screens: home, how to play, settings, hub address, game rules. The game with
   phones is in play.js. */
var Bs = (function () {
  'use strict';
  var S = Sea, el = TV.el, A = {};
  A.GAME = 'battleship';
  S.setLang(LANG);

  /* -------------------------------------------------------------- settings */
  A.TIMERS = [0, 20, 30, 45, 60];
  A.DEFAULTS = { gap: true, again: true, auto: true, timer: 0 };
  A.cfg = null;
  A.loadCfg = function () {
    var c = TV.store.get('cfg', null) || {}, k;
    A.cfg = {};
    for (k in A.DEFAULTS) { if (A.DEFAULTS.hasOwnProperty(k)) { A.cfg[k] = c.hasOwnProperty(k) ? c[k] : A.DEFAULTS[k]; } }
    var C = A.cfg;
    if (A.TIMERS.indexOf(+C.timer) < 0) { C.timer = 0; }
    C.timer = +C.timer;
    C.gap = !!C.gap; C.again = !!C.again; C.auto = !!C.auto;
  };
  A.saveCfg = function () { TV.store.set('cfg', A.cfg); };
  A.cycle = function (list, v) { var i = list.indexOf(v); return list[(i + 1) % list.length]; };
  A.title = function () { return L('Морской бой', 'Battleship'); };

  A.ROWS = ['gap', 'again', 'auto', 'timer'];
  A.rowLabel = function (k) {
    return { gap: L('Корабли не касаются', 'Ships may not touch'), again: L('Попал — стреляй ещё', 'Hit — fire again'),
             auto: L('Обводить потопленные', 'Mark water around sunk ships'), timer: L('Время на выстрел', 'Time per shot') }[k];
  };
  A.rowValue = function (k) {
    var C = A.cfg, on = L('вкл', 'on'), off = L('выкл', 'off');
    if (k === 'timer') { return C.timer ? C.timer + L(' с', ' s') : L('без таймера', 'no timer'); }
    if (k === 'auto' && !C.gap) { return (C.auto ? on : off) + L(' · не действует', ' · not used'); }
    return C[k] ? on : off;
  };
  A.rowNext = function (k) {
    var C = A.cfg;
    if (k === 'timer') { C.timer = A.cycle(A.TIMERS, C.timer); } else { C[k] = !C[k]; }
    A.saveCfg();
  };
  A.rowHelp = function (k) {
    return {
      gap: L('Классика: корабли стоят так, что между ними всегда есть хотя бы одна клетка воды — даже по диагонали. Если выключить, корабли можно ставить вплотную.', 'The classic rule: there is always at least one cell of water between two ships, diagonals included. Switch it off and ships may stand side by side.'),
      again: L('Попал или потопил — стреляешь ещё раз. Промахнулся — ход переходит к сопернику. Если выключить, стреляют строго по очереди.', 'A hit or a sinking lets you fire again; a miss passes the turn. Switch it off and the players fire strictly in turns.'),
      auto: L('Когда корабль потоплен, клетки вокруг него сразу отмечаются: там кораблей быть не может, стрелять туда не нужно. Работает, когда корабли не касаются.', 'When a ship sinks, the cells around it are marked at once: no ship can be there, so nobody needs to fire at them. Works when ships may not touch.'),
      timer: L('Сколько секунд на выстрел. Кто не успел — за него стреляет телевизор: рядом с раненым кораблём, если он есть, иначе наугад. Без таймера игра ждёт.', 'How many seconds a shot may take. If time runs out, the TV fires for the player: next to a wounded ship if there is one, anywhere otherwise. With no timer the game waits.')
    }[k];
  };
  /* short labels for the host's phone */
  A.rowShort = function (k) {
    var C = A.cfg, on = L('вкл', 'on'), off = L('выкл', 'off');
    return {
      gap: L('Не касаются: ', 'No touching: ') + (C.gap ? on : off), again: L('Попал — ещё: ', 'Hit — again: ') + (C.again ? on : off),
      auto: L('Обводка: ', 'Mark around: ') + (C.auto && C.gap ? on : off), timer: L('Таймер: ', 'Timer: ') + (C.timer ? C.timer + L(' с', ' s') : L('нет', 'off'))
    }[k];
  };
  A.optsSummary = function () {
    var C = A.cfg, on = [];
    on.push(C.gap ? L('корабли не касаются', 'ships may not touch') : L('корабли могут касаться', 'ships may touch'));
    if (C.again) { on.push(L('попал — стреляй ещё', 'hit — fire again')); }
    if (C.auto && C.gap) { on.push(L('обводка потопленных', 'marks around sunk ships')); }
    return on.join(' · ') + ' · ' + (C.timer ? L('выстрел ', 'shot ') + C.timer + L(' с', ' s') : L('без таймера', 'no timer'));
  };

  /* ---------------------------------------------------------------- ships */
  /* the pictures of art.js as classes of one style sheet (built once): bs-a-s1…s4 the ships from above, bs-a-w1…w4
     their wrecks, bs-a-side the battleship from the side, bs-a-rose a compass rose, bs-a-splash a miss; the light on
     the water (two tiles in one layer) */
  var artCss = false;
  A.art = function () {
    if (artCss) { return; }
    artCss = true;
    var r = [], k;
    function rule(cls, svg) { r.push('.' + cls + '{background-image:url("' + Art.uri(svg) + '")}'); }
    for (k = 1; k <= 4; k++) { rule('bs-a-s' + k, Art.ship(k)); rule('bs-a-w' + k, Art.ship(k, 'wreck')); }
    rule('bs-a-side', Art.side());
    rule('bs-a-far', Art.side().replace(/url\(#[a-z]\)|#[0-9a-f]{6}/g, '#0e1620'));
    r.push('.bs-water-l{background-image:url("' + Art.uri(Art.caustic(0)) + '"),url("' + Art.uri(Art.caustic(1)) + '")}'); rule('bs-a-rose', Art.compass()); rule('bs-a-splash', Art.splash());
    var st = document.createElement('style');
    st.textContent = r.join('\n');
    document.head.appendChild(st);
  };
  /* the battleship from the side, with smoke from its funnels and a bow wave (menus, lobby, final) */
  A.ship = function (parent, cls) {
    A.art();
    var s = el('div', 'bs-ship' + (cls ? ' ' + cls : ''), null, parent);
    el('div', 'bs-ship-wake', null, s);
    el('div', 'bs-ship-img bs-a-side', null, s);
    for (var i = 0; i < 3; i++) { el('i', 'bs-puff bs-puff--' + i, null, s); }
    return s;
  };
  /* a ship from above, n cells long, as a small picture (the fleet legend and the counters of ships left) */
  A.bar = function (n, cls, parent) {
    A.art();
    var b = el('div', 'bs-bar' + (cls ? ' ' + cls : ''), null, parent);
    b.style.setProperty('--n', n);
    el('i', 'bs-a-' + (cls && cls.indexOf('is-sunk') >= 0 ? 'w' : 's') + n, null, b);
    return b;
  };
  /* the fleet legend: 1×4, 2×3, 3×2, 4×1 */
  A.legend = function (parent) {
    var box = el('div', 'bs-legend', null, parent);
    [[4, 1], [3, 2], [2, 3], [1, 4]].forEach(function (x) {
      var row = el('div', 'bs-legend-row', null, box);
      for (var k = 0; k < x[1]; k++) { A.bar(x[0], '', row); }
      el('span', 'bs-legend-n', x[1] + ' × ' + S.shipName(x[0]), row);
    });
    return box;
  };

  /* ---------------------------------------------------------------- sounds
     Synthesised cues; silent when the kit sound is off: the shell's whistle, a splash, an explosion, a sinking, the
     sonar ping for a new turn, a horn for the start, a fanfare for the winner. */
  var actx = null, noiseBuf = null;
  function ctx() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { return null; }
    actx = actx || new AC();
    if (actx.state === 'suspended' && actx.resume) { actx.resume(); }
    return actx;
  }
  function tone(spec) {
    try {
      var c = ctx();
      if (!c) { return; }
      var now = c.currentTime + 0.01;
      for (var i = 0; i < spec.length; i++) {
        var s = spec[i], o = c.createOscillator(), g = c.createGain(), t0 = now + s[2], t1 = t0 + s[3];
        o.type = s[0];
        o.frequency.setValueAtTime(s[1], t0);
        if (s[5]) { o.frequency.exponentialRampToValueAtTime(s[5], t1); }
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(s[4] || 0.06, t0 + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t1);
        o.connect(g); g.connect(c.destination);
        o.start(t0); o.stop(t1 + 0.05);
      }
    } catch (e) { /* sound must never break the game */ }
  }
  /* filtered noise: [filter type, frequency, start, duration, gain, frequency at the end] */
  function noise(spec) {
    try {
      var c = ctx();
      if (!c) { return; }
      if (!noiseBuf) {
        noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
        var d = noiseBuf.getChannelData(0), r = TV.rng('sea-noise');
        for (var k = 0; k < d.length; k++) { d[k] = r() * 2 - 1; }
      }
      var now = c.currentTime + 0.01;
      for (var i = 0; i < spec.length; i++) {
        var s = spec[i], src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t0 = now + s[2], t1 = t0 + s[3];
        src.buffer = noiseBuf;
        f.type = s[0]; f.frequency.setValueAtTime(s[1], t0);
        if (s[5]) { f.frequency.exponentialRampToValueAtTime(s[5], t1); }
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(s[4] || 0.2, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t1);
        src.connect(f); f.connect(g); g.connect(c.destination);
        src.start(t0, Math.random()); src.stop(t1 + 0.05);
      }
    } catch (e) { /* ignore */ }
  }
  A.cue = function (name) {
    if (!TV.sound()) { return; }
    var T = {
      whistle: [['sine', 1500, 0, 0.85, 0.035, 520]],
      ping: [['sine', 1320, 0, 0.5, 0.05], ['sine', 1320, 0.5, 0.6, 0.015]],
      ready: [['triangle', 523, 0, 0.12, 0.05], ['triangle', 784, 0.1, 0.22, 0.05]],
      unready: [['triangle', 523, 0, 0.12, 0.04], ['triangle', 392, 0.1, 0.2, 0.04]],
      horn: [['sawtooth', 147, 0, 0.9, 0.045], ['sawtooth', 220, 0, 0.9, 0.03], ['sawtooth', 147, 1.0, 0.6, 0.04]],
      win: [['triangle', 523, 0, 0.25], ['triangle', 659, 0.18, 0.25], ['triangle', 784, 0.36, 0.25], ['triangle', 1047, 0.54, 0.9]],
      tick: [['square', 1200, 0, 0.04, 0.03]]
    };
    var N = {
      splash: [['bandpass', 1800, 0, 0.5, 0.35, 700], ['lowpass', 900, 0.05, 0.6, 0.2, 300]],
      boom: [['lowpass', 900, 0, 0.9, 0.9, 80], ['bandpass', 2400, 0, 0.25, 0.25, 800]],
      sink: [['lowpass', 700, 0, 1.2, 0.9, 60], ['bandpass', 500, 0.5, 1.4, 0.25, 150]]
    };
    if (N[name]) {
      noise(N[name]);
      if (name === 'boom') { tone([['sine', 110, 0, 0.5, 0.18, 40]]); }
      if (name === 'sink') { tone([['sine', 90, 0, 0.9, 0.2, 30], ['sine', 330, 0.6, 0.3, 0.03, 160], ['sine', 300, 0.95, 0.3, 0.03, 140], ['sine', 260, 1.3, 0.3, 0.03, 120]]); }
      return;
    }
    if (T[name]) { tone(T[name]); return; }
    TV.sfx(name);
  };

  /* ---------------------------------------------------------------- scene
     One layer behind every screen: a harbour at dusk — a warm glow over the horizon, a navy sky, slow waves. Below
     «high» (gfx.js) nothing in it moves: it is painted once and never again. */
  var scene = null;
  A.look = function (opts) {
    var stage = document.querySelector('.tv-stage');
    if (!scene) {
      scene = el('div', 'bs-scene');
      scene.setAttribute('aria-hidden', 'true');
      el('div', 'bs-sky', null, scene);
      el('div', 'bs-sun', null, scene);
      el('div', 'bs-sea', null, scene);
      A.art();
      el('div', 'bs-far bs-far--1 bs-a-far', null, scene);
      el('div', 'bs-far bs-far--2 bs-a-far', null, scene);
      var lh = el('div', 'bs-light', null, scene);
      el('div', 'bs-light-beam', null, lh);
      el('div', 'bs-light-tower', null, lh);
      el('div', 'bs-wave bs-wave--1', null, scene);
      el('div', 'bs-wave bs-wave--2', null, scene);
      el('div', 'bs-vignette', null, scene);
      stage.insertBefore(scene, stage.firstChild);
    }
    var b = document.body.classList;
    b.add('look-battleship');
    b.toggle('bs-hero', !!(opts && opts.hero));
    if (!(opts && opts.play)) { Gfx.scene('menus'); }
  };

  /* the Graphics row (kit gfx.js): the mode, and in auto the level it is at now */
  A.gfxLabel = function () {
    var n = { high: L('высокая', 'high'), low: L('низкая', 'low'), min: L('минимум', 'minimum') };
    return Gfx.mode() === 'auto' ? L('авто · ', 'auto · ') + n[Gfx.level()] : n[Gfx.mode()];
  };

  /* ---------------------------------------------------------------- widgets */
  A.optionRow = function (label, onPick, id) {
    var b = el('div', 'tv-btn tv-btn--wide tv-btn--left bs-opt');
    b.setAttribute('data-focus', '');
    if (id) { b.setAttribute('data-id', id); }
    el('span', 'bs-opt-label', label, b);
    b.note = el('span', 'tv-btn-note', '', b);
    b.addEventListener('click', function () { onPick(b); });
    return b;
  };
  A.disable = function (node, off) {
    node.classList.toggle('is-disabled', !!off);
    if (off) { node.setAttribute('data-disabled', ''); } else { node.removeAttribute('data-disabled'); }
  };
  A.wordmark = function (parent, small) {
    var w = el('div', 'bs-wordmark' + (small ? ' is-small' : ''), null, parent);
    var art = el('div', 'bs-wm-art', null, w);
    A.ship(art, 'bs-wm-ship');
    el('div', 'bs-wm-splash', null, art);
    var tx = el('div', 'bs-wm-text', null, w);
    el('div', 'bs-wm-l1', L('МОРСКОЙ', 'BATTLE'), tx);
    el('div', 'bs-wm-l2', L('БОЙ', 'SHIP'), tx);
    return w;
  };

  /* ------------------------------------------------------------------ hub */
  A.hub = { ok: null };
  A.hubHost = function () { return String(Party.url()).replace(/^https?:\/\//, ''); };
  A.checkHub = function (cb) { Party.available(function (ok) { A.hub.ok = !!ok; if (cb) { cb(A.hub.ok); } }); };

  /* ------------------------------------------------------------------ rules */
  A.sections = function () {
    return [
      { id: 'idea', t: L('Суть', 'The idea'), p: [
        L('Морской бой — игра для двоих. У каждого своё поле 10 на 10 и флот, который видит только он — на своём телефоне.', 'Battleship is a game for two. Each player has a 10 by 10 sea and a fleet that only they can see — on their own phone.'),
        L('По очереди стреляйте по клеткам поля соперника. Кто первым потопит все корабли противника, тот победил.', 'Take turns firing at the cells of the other player\'s sea. Whoever sinks the whole enemy fleet first wins.'),
        L('Телевизор показывает оба поля так, как их видит противник: промахи, попадания и потопленные корабли — но не сами корабли.', 'The TV shows both seas the way the enemy sees them: misses, hits and sunk ships — never the ships themselves.')] },
      { id: 'fleet', t: L('Флот', 'The fleet'), p: [
        L('У каждого десять кораблей: один четырёхпалубный, два трёхпалубных, три двухпалубных и четыре однопалубных. Корабли — прямые линии, по горизонтали или вертикали.', 'Each player has ten ships: one 4-decker, two 3-deckers, three 2-deckers and four 1-deckers. Ships are straight lines, across or down.'),
        L('Корабли не касаются друг друга — даже углами (это можно выключить в правилах партии).', 'Ships may not touch each other — not even at a corner (the game rules can switch this off).'),
        L('На телефоне: выбери корабль внизу и нажми на клетку — он встанет туда. Нажми на корабль ещё раз, чтобы повернуть, или перетащи пальцем. «Случайно» расставит всё сам. Потом — «Готов!».', 'On the phone: pick a ship below the sea and tap a cell — it goes there. Tap a ship again to turn it, or drag it with a finger. “Random” places everything for you. Then press “Ready!”.')] },
      { id: 'shots', t: L('Выстрелы', 'Shots'), p: [
        L('В свой ход нажми на клетку поля соперника и ещё раз — или «Огонь!». Телевизор покажет полёт снаряда.', 'On your turn tap a cell of the enemy sea, then tap it again — or press “Fire!”. The TV shows the shell flying.'),
        L('«Мимо» — всплеск, ход переходит к сопернику. «Ранил» — попадание, корабль горит. «Убил» — корабль потоплен целиком.', '“Miss” — a splash, and the turn passes. “Hit” — the ship is on fire. “Sunk” — the whole ship goes down.'),
        L('Попал — стреляй ещё раз. Вокруг потопленного корабля клетки отмечаются сами: там кораблей быть не может.', 'A hit lets you fire again. Around a sunk ship the cells are marked for you: no ship can be there.')] },
      { id: 'coords', t: L('Поле', 'The sea'), p: [
        L('Столбцы — буквы от А до К (без Й), строки — цифры от 1 до 10. Клетка «Д5» — пятая буква, пятая строка.', 'Columns are letters A to J, rows are numbers 1 to 10. The cell “E5” is the fifth letter, the fifth row.'),
        L('На телефоне в свой ход — большое поле соперника и твой флот в уголке. Пока стреляет соперник — твой флот крупно и его последний выстрел.', 'On your turn the phone shows the enemy sea, big, and your own fleet in the corner. While the other player fires, your fleet is big, with their last shot marked.')] },
      { id: 'phones', t: L('Телефоны', 'Phones'), p: [
        L('Оба игрока заходят с телефона по QR-коду. Остальные могут смотреть как зрители и отправлять реакции на экран.', 'Both players join from a phone by the QR code. Anyone else can watch as a spectator and send reactions to the screen.'),
        L('Ведущий (кнопка на телефоне в комнате ожидания) меняет правила партии и начинает игру со своего телефона. Он тоже играет.', 'The host (a button on the phone in the lobby) changes the game rules and starts the game from their phone. The host plays too.'),
        L('После партии — «Реванш» с телефона или пульта: те же игроки, новая расстановка. Счёт за вечер сохраняется.', 'After a game: “Rematch” from a phone or the remote — the same players, new fleets. The evening\'s score is kept.')] },
      { id: 'remote', t: L('Пульт', 'The remote'), p: [
        L('Пульт тоже всё может: начать игру, правила партии, «Расставить за всех» для тех, кто не успел, «Дальше» — пропустить анимацию.', 'The remote can do it all too: start the game, the game rules, “Place for everyone” for players who aren\'t ready, “Next” to skip an animation.'),
        L('«Назад» во время боя — пауза и меню: правила, исключить игрока, закончить партию.', '“Back” during the battle pauses and opens the menu: the rules, remove a player, end the game.')] }
    ];
  };

  /* ------------------------------------------------------------------ home */
  TV.screen('home', {
    render: function (root) {
      root.classList.add('bs-home-screen');
      var ui = TV.layout(root, { title: A.title(), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('открыть', 'open')], [L('Назад', 'Back'), L('выход', 'exit')]] });
      ui.right.appendChild(langButton('tv-btn--small bs-lang'));
      this.chipHub = el('div', 'tv-chip bs-hubchip', L('Хаб: проверяем…', 'Hub: checking…'), ui.right);
      var home = el('div', 'bs-home', null, ui.body);
      var left = el('div', 'bs-home-left', null, home);
      el('div', 'tv-eyebrow', L('Флот против флота · 2 игрока', 'Fleet against fleet · 2 players'), left);
      A.wordmark(left);
      el('p', 'tv-lead bs-home-lead', L('Расставьте корабли на своих телефонах — тайно. Стреляйте по клеткам поля соперника и смотрите на экране, как снаряд уходит в воду или в борт.',
        'Place your ships on your phones — in secret. Fire at the cells of the enemy sea and watch the shell hit the water or the hull on the big screen.'), left);
      this.stats = el('div', 'tv-chips bs-home-stats', null, left);
      var menu = el('div', 'bs-home-menu tv-stagger', null, home);
      var play = el('div', 'tv-tile bs-play tv-anim-rise', null, menu);
      play.setAttribute('data-focus', ''); play.setAttribute('data-id', 'play'); play.setAttribute('data-action', 'play'); play.setAttribute('data-autofocus', '');
      var art = el('div', 'bs-play-art', null, play);
      el('div', 'bs-play-target', null, art);
      var tx = el('div', 'bs-play-text', null, play);
      el('div', 'tv-tile-title', L('Играть', 'Play'), tx);
      this.playSub = el('div', 'tv-tile-sub', '', tx);
      var row = el('div', 'bs-home-row', null, menu);
      row.appendChild(this.small('?', L('Как играть', 'How to play'), L('Флот, выстрелы, поле', 'Fleet, shots, the sea'), 'howto'));
      row.appendChild(this.small('≡', L('Настройки', 'Settings'), L('Звук, хаб, статистика', 'Sound, hub, stats'), 'settings'));
      this.play = play;
      this.paint();
    },
    small: function (mark, title, sub, id) {
      var t = el('div', 'tv-tile tv-tile--row bs-small tv-anim-rise', [el('div', 'tv-tile-mark', mark), el('div', 'bs-small-text', [el('div', 'tv-tile-title', title), el('div', 'tv-tile-sub', sub)])]);
      t.setAttribute('data-focus', ''); t.setAttribute('data-id', id); t.setAttribute('data-action', id);
      return t;
    },
    onShow: function () {
      var self = this;
      this.paint();
      A.checkHub(function () { if (TV.current().name === 'home') { self.paint(); } });
    },
    paint: function () {
      var hub = A.hub, saved = A.party.resumable(), st = TV.store.get('stats', {}) || {};
      A.look({ hero: true });
      this.chipHub.className = 'tv-chip bs-hubchip' + (hub.ok ? ' is-ok' : (hub.ok === false ? ' is-down' : ''));
      this.chipHub.textContent = hub.ok ? L('Хаб на связи', 'Hub online') : (hub.ok === false ? L('Хаб недоступен', 'Hub unavailable') : L('Хаб: проверяем…', 'Hub: checking…'));
      this.play.classList.toggle('is-unavail', hub.ok === false);
      if (hub.ok === false) { this.playSub.textContent = L('Нужен сервер игр — он не отвечает. OK — проверить ещё раз', 'Needs the game server — it isn\'t responding. OK — check again'); }
      else if (saved) { this.playSub.textContent = L('Продолжить бой · код ', 'Continue the battle · code ') + saved.code; }
      else { this.playSub.textContent = L('Флот — на телефонах, бой — на экране', 'Fleets on your phones, the battle on the screen'); }
      TV.clear(this.stats);
      if (st.games) {
        el('div', 'tv-chip', [L('Партий', 'Games'), el('b', '', String(st.games))], this.stats);
        el('div', 'tv-chip', [L('Выстрелов', 'Shots'), el('b', '', String(st.shots || 0))], this.stats);
        el('div', 'tv-chip', [L('Потоплено', 'Sunk'), el('b', '', String(st.sunk || 0))], this.stats);
      } else {
        el('div', 'tv-chip', [L('Игроков', 'Players'), el('b', '', '2')], this.stats);
        el('div', 'tv-chip', [L('Кораблей', 'Ships'), el('b', '', L('по 10', '10 each'))], this.stats);
        el('div', 'tv-chip', [L('Телефоны', 'Phones'), el('b', '', L('нужны', 'needed'))], this.stats);
      }
    },
    tryPlay: function () {
      var self = this;
      if (A.hub.ok) { TV.go('lobby'); return; }
      TV.toast(L('Проверяем хаб…', 'Checking the hub…'), 1200);
      A.checkHub(function (ok) {
        if (TV.current().name !== 'home') { return; }
        self.paint();
        if (ok) { TV.go('lobby'); return; }
        TV.dialog({
          title: L('Хаб не отвечает', 'The hub isn\'t responding'),
          text: L('В морской бой играют с телефонами: флот у каждого свой и тайный. Для этого нужен сервер игр по адресу ', 'Battleship is played with phones: each fleet is its owner\'s secret. That needs the game server at ') + A.hubHost() +
                L('. Проверь, что он включён и телевизор в той же сети Wi-Fi.', '. Check it\'s switched on and the TV is on the same Wi-Fi.'),
          buttons: [
            { label: L('Проверить снова', 'Check again'), primary: true, onPick: function () { self.tryPlay(); } },
            { label: L('Адрес хаба', 'Hub address'), onPick: function () { TV.go('hubaddr'); } },
            { label: L('Закрыть', 'Close') }
          ]
        });
      });
    },
    actions: {
      play: function () { this.tryPlay(); },
      howto: function () { TV.go('howto'); },
      settings: function () { TV.go('settings'); }
    }
  });

  /* ------------------------------------------------------------ how to play */
  TV.screen('howto', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { title: A.title(), sub: L('Как играть', 'How to play'), hints: [['▲ ▼', L('раздел', 'section')], [L('Назад', 'Back'), L('назад', 'back')]] });
      var wrap = el('div', 'bs-howto', null, ui.body);
      var list = el('div', 'bs-howto-list', null, wrap);
      this.page = el('div', 'bs-panel bs-howto-page tv-scroll', null, wrap);
      this.secs = A.sections();
      for (var i = 0; i < this.secs.length; i++) {
        var b = A.optionRow(this.secs[i].t, function () {}, 'sec-' + this.secs[i].id);
        b.setAttribute('data-silent', '');
        list.appendChild(b);
      }
      list.firstChild.setAttribute('data-autofocus', '');
      list.addEventListener('tv:focus', function (e) { self.show((e.target.getAttribute('data-id') || '').replace('sec-', '')); });
      this.show(this.secs[0].id);
    },
    show: function (id) {
      var s = this.secs.filter(function (x) { return x.id === id; })[0];
      if (!s) { return; }
      TV.clear(this.page);
      el('div', 'tv-h2 bs-howto-title', s.t, this.page);
      for (var i = 0; i < s.p.length; i++) { el('p', 'bs-howto-p', s.p[i], this.page); }
      if (id === 'fleet') { A.legend(el('div', 'bs-howto-ex', null, this.page)); }
      if (id === 'shots') {
        var ex = el('div', 'bs-howto-ex bs-howto-marks', null, this.page);
        [['o', L('Мимо', 'Miss')], ['x', L('Ранил', 'Hit')], ['#', L('Убил', 'Sunk')], ['*', L('Отмечено', 'Marked')]].forEach(function (m) {
          var it = el('div', 'bs-howto-mark', null, ex);
          var c = el('div', 'bs-cell bs-cell--demo ' + A.cellClass(m[0]), null, it);
          A.art();
          el('i', m[0] === 'o' ? 'bs-a-splash' : '', null, c);
          if (m[0] === 'x') { el('b', '', null, c); }
          if (m[0] === '#') { el('b', 'bs-demo-wreck bs-a-w1', null, c); }
          el('span', '', m[1], it);
        });
      }
      this.page.scrollTop = 0;
    },
    onShow: function () { A.look(); }
  });
  A.cellClass = function (ch) { return { '.': 'is-w', o: 'is-o', '*': 'is-a', x: 'is-x', '#': 'is-k', S: 'is-s' }[ch] || 'is-w'; };

  /* --------------------------------------------------------------- settings */
  TV.screen('settings', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { title: A.title(), sub: L('Настройки', 'Settings'), hints: [['▲ ▼', L('выбор', 'select')], ['OK', L('изменить', 'change')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var wrap = el('div', 'bs-settings', null, ui.body);
      var list = el('div', 'bs-settings-list', null, wrap);
      var side = el('div', 'bs-panel bs-settings-side', null, wrap);
      this.rows = {
        lang: A.optionRow('Language / Язык', function () { setLang(LANG === 'en' ? 'ru' : 'en'); }, 'lang-row'),
        sound: A.optionRow(L('Звук', 'Sound'), function () { TV.sound(!TV.sound()); self.paint(); }, 'sound'),
        gfx: A.optionRow(L('Графика', 'Graphics'), function () { Gfx.setMode(A.cycle(Gfx.MODES, Gfx.mode())); self.paint(); }, 'gfx'),
        game: A.optionRow(L('Правила партии', 'Game rules'), function () { TV.go('options'); }, 'game'),
        hub: A.optionRow(L('Хаб', 'Hub'), function () { self.rows.hub.note.textContent = L('проверяем…', 'checking…'); A.checkHub(function () { if (TV.current().name === 'settings') { self.paint(); } }); }, 'hub'),
        addr: A.optionRow(L('Адрес хаба', 'Hub address'), function () { TV.go('hubaddr'); }, 'addr'),
        stats: A.optionRow(L('Сбросить статистику', 'Reset statistics'), function () {
          TV.dialog({ title: L('Сбросить статистику?', 'Reset statistics?'), text: L('Счёт партий и выстрелов обнулится.', 'The counts of games and shots will be set to zero.'),
                      buttons: [{ label: L('Нет', 'No'), primary: true }, { label: L('Сбросить', 'Reset'), onPick: function () { TV.store.remove('stats'); self.paint(); TV.toast(L('Статистика сброшена', 'Statistics reset')); } }] });
        }, 'stats')
      };
      this.rows.lang.setAttribute('data-autofocus', '');
      for (var k in this.rows) { if (this.rows.hasOwnProperty(k)) { list.appendChild(this.rows[k]); } }
      el('div', 'tv-eyebrow', L('Счёт', 'Statistics'), side);
      this.statEl = el('p', 'bs-side-text', '', side);
      el('p', 'bs-side-note', L('Графика «авто» сама становится проще, если кадры идут медленно. Счётчик кадров — 0 0 0 на пульте.',
                                'Auto graphics gets simpler by itself when frames come slowly. Frame counter: 0 0 0 on the remote.'), side);
      el('div', 'tv-eyebrow tv-mt-2', L('Телефоны', 'Phones'), side);
      el('p', 'bs-side-text', L('Игроки сканируют QR-код в комнате ожидания или открывают адрес хаба и вводят код.', 'Players scan the QR code in the lobby, or open the hub address and type the code.'), side);
      this.paint();
    },
    onShow: function () { A.look(); this.paint(); },
    paint: function () {
      var r = this.rows, st = TV.store.get('stats', {}) || {};
      r.lang.note.textContent = LANG === 'en' ? 'English' : 'Русский';
      r.sound.note.textContent = TV.sound() ? L('включён', 'on') : L('выключен', 'off');
      r.gfx.note.textContent = A.gfxLabel();
      r.game.note.textContent = A.cfg.timer ? A.cfg.timer + L(' с', ' s') : (A.cfg.gap ? L('классика', 'classic') : L('свои', 'custom'));
      r.hub.note.textContent = A.hub.ok ? L('на связи', 'online') : (A.hub.ok === false ? L('не отвечает', 'not responding') : L('не проверен', 'not checked'));
      r.addr.note.textContent = A.hubHost();
      r.stats.note.textContent = st.games ? String(st.games) : L('пусто', 'empty');
      this.statEl.textContent = L('Партий: ', 'Games: ') + (st.games || 0) + L(' · выстрелов: ', ' · shots: ') + (st.shots || 0) +
        L(' · попаданий: ', ' · hits: ') + (st.hits || 0) + L(' · потоплено кораблей: ', ' · ships sunk: ') + (st.sunk || 0) + '.';
    }
  });

  /* ------------------------------------------------------------ hub address */
  var DEFAULT_HUB = '192.168.55.78:8787';
  TV.screen('hubaddr', {
    render: function (root) {
      var self = this;
      this.value = A.hubHost();
      var ui = TV.layout(root, { title: A.title(), sub: L('Адрес хаба', 'Hub address'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], ['0–9', L('цифры', 'digits')], [L('Назад', 'Back'), L('отмена', 'cancel')]] });
      var wrap = el('div', 'bs-addr', null, ui.body);
      var left = el('div', 'bs-addr-left', null, wrap);
      el('div', 'tv-eyebrow', L('Адрес сервера игр', 'Game server address'), left);
      this.display = el('div', 'bs-addr-display', '', left);
      el('p', 'tv-text tv-dim tv-mt-2', L('IP-адрес и порт сервера в домашней сети, например ', 'The server\'s IP address and port on your home network, e.g. ') + DEFAULT_HUB + L('. Этот же адрес открывают телефоны.', '. Phones open the same address.'), left);
      var row = el('div', 'tv-row tv-mt-3', null, left);
      row.appendChild(TV.button(L('Сохранить', 'Save'), function () { self.save(); }, 'tv-btn--primary', { id: 'save' }));
      row.appendChild(TV.button(L('По умолчанию', 'Default'), function () { self.value = DEFAULT_HUB; self.paint(); }, '', { id: 'def' }));
      var pad = el('div', 'bs-addr-pad', null, wrap);
      var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', ':', '⌫'];
      function key(ch) {
        var k = el('div', 'tv-key' + (ch === '⌫' ? ' tv-key--wide' : ''), ch);
        k.setAttribute('data-focus', '');
        k.setAttribute('data-id', 'k' + ch);
        if (ch === '1') { k.setAttribute('data-autofocus', ''); }
        k.addEventListener('click', function () { self.type(ch); });
        return k;
      }
      for (var i = 0; i < keys.length; i++) { pad.appendChild(key(keys[i])); }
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
      if (!this.valid()) { TV.sfx('bad'); TV.toast(L('Нужен адрес вида 192.168.1.10:8787', 'Use an address like 192.168.1.10:8787')); return; }
      var url = 'http://' + this.value;
      TV.store.set('hub', url);
      Party.configure({ url: url, remember: true });
      A.hub.ok = null;
      TV.toast(L('Адрес сохранён', 'Address saved'));
      TV.back();
      A.checkHub(function () { var c = TV.current(); if (c && (c.name === 'settings' || c.name === 'home')) { TV.refresh(); } });
    },
    onShow: function () { A.look(); },
    onKey: function (key) { var d = TV.digit(key); if (d >= 0) { this.type(String(d)); return true; } return false; }
  });

  /* ------------------------------------------------------- game settings */
  TV.screen('options', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { title: A.title(), sub: L('Правила партии', 'Game rules'), hints: [['▲ ▼', L('выбор', 'select')], ['OK', L('изменить', 'change')], [L('Назад', 'Back'), L('назад', 'back')]] });
      var wrap = el('div', 'bs-settings', null, ui.body);
      var list = el('div', 'bs-settings-list', null, wrap);
      this.side = el('div', 'bs-panel bs-settings-side', null, wrap);
      this.rows = {};
      A.ROWS.forEach(function (k) {
        var row = A.optionRow(A.rowLabel(k), function () { if (A.party.inGame()) { TV.sfx('bad'); TV.toast(L('Правила меняются между партиями', 'The rules change between games')); return; } A.rowNext(k); self.paint(); self.explain(k); A.party.repaint(); }, k);
        self.rows[k] = row;
        list.appendChild(row);
      });
      this.rows.gap.setAttribute('data-autofocus', '');
      this.sideTitle = el('div', 'tv-eyebrow', '', this.side);
      this.sideText = el('p', 'bs-side-text', '', this.side);
      this.note = el('p', 'bs-side-note', '', this.side);
      A.legend(el('div', 'bs-options-legend', null, this.side));
      list.addEventListener('tv:focus', function (e) { self.explain(e.target.getAttribute('data-id')); });
      this.paint();
    },
    onShow: function () { A.look(); this.paint(); var f = TV.focused(); this.explain(f && f.getAttribute('data-id')); },
    paint: function () {
      for (var k in this.rows) { if (this.rows.hasOwnProperty(k)) { this.rows[k].note.textContent = A.rowValue(k); this.rows[k].classList.toggle('is-locked', A.party.inGame()); } }
      this.note.textContent = A.party.inGame() ? L('Идёт партия: новые правила — со следующей.', 'A game is on: new rules apply from the next one.') : '';
    },
    explain: function (k) {
      if (!k || !this.rows[k]) { k = 'gap'; }
      this.sideTitle.textContent = A.rowLabel(k);
      this.sideText.textContent = A.rowHelp(k);
    }
  });

  return A;
})();
