/* «Тир» / Shooting Gallery — app state, settings, the fairground booth behind every screen, sound cues and the menu
   screens: home, how to play, settings, hub address, game rules. The game with phones is in play.js. */
var Tr = (function () {
  'use strict';
  var T = Tir, el = TV.el, A = {};
  A.GAME = 'tir';
  T.setLang(LANG);

  /* -------------------------------------------------------------- settings */
  A.ROUNDS = [2, 3, 4, 6];
  A.SECS = [45, 60];
  A.DEFAULTS = { rounds: 4, secs: 45, reload: true, remote: false, pad: false };
  A.cfg = null;
  A.loadCfg = function () {
    var c = TV.store.get('cfg', null) || {}, k;
    A.cfg = {};
    for (k in A.DEFAULTS) { if (A.DEFAULTS.hasOwnProperty(k)) { A.cfg[k] = c.hasOwnProperty(k) ? c[k] : A.DEFAULTS[k]; } }
    var C = A.cfg;
    if (A.ROUNDS.indexOf(+C.rounds) < 0) { C.rounds = 4; }
    if (A.SECS.indexOf(+C.secs) < 0) { C.secs = 45; }
    C.rounds = +C.rounds; C.secs = +C.secs; C.reload = !!C.reload; C.remote = !!C.remote; C.pad = !!C.pad;
  };
  A.saveCfg = function () { TV.store.set('cfg', A.cfg); };
  A.cycle = function (list, v) { var i = list.indexOf(v); return list[(i + 1) % list.length]; };
  A.title = function () { return L('Тир', 'Shooting Gallery'); };

  A.ROWS = ['rounds', 'secs', 'reload', 'remote', 'pad'];
  A.rowLabel = function (k) {
    return { rounds: L('Раундов', 'Rounds'), secs: L('Длина раунда', 'Round length'), reload: L('Патроны и перезарядка', 'Ammo and reloading'),
             remote: L('Игрок с пульта', 'A player on the remote'), pad: L('Прицел на телефонах', 'Aiming on the phones') }[k];
  };
  A.rowValue = function (k) {
    var C = A.cfg, on = L('вкл', 'on'), off = L('выкл', 'off');
    if (k === 'rounds') { return String(C.rounds); }
    if (k === 'secs') { return C.secs + L(' с', ' s'); }
    if (k === 'reload') { return C.reload ? L('6 патронов', '6 rounds') : L('без перезарядки', 'unlimited'); }
    if (k === 'pad') { return C.pad ? L('только тачпад', 'touchpad only') : L('гироскоп или тачпад', 'gyro or touchpad'); }
    return C[k] ? on : off;
  };
  A.rowNext = function (k) {
    var C = A.cfg;
    if (k === 'rounds') { C.rounds = A.cycle(A.ROUNDS, C.rounds); }
    else if (k === 'secs') { C.secs = A.cycle(A.SECS, C.secs); }
    else { C[k] = !C[k]; }
    A.saveCfg();
  };
  A.rowHelp = function (k) {
    return {
      rounds: L('Каждый раунд — своя сцена: утки над камышами, тарелочки над прерией, бутылки в салуне, жестяные мишени на ярмарке. Больше четырёх — сцены пойдут по второму кругу.', 'Each round is its own scene: ducks over the reeds, clay pigeons over the prairie, bottles in a saloon, tin targets at the fair. More than four and the scenes come round again.'),
      secs: L('Сколько длится один раунд. Чем дальше, тем мишеней больше и они быстрее.', 'How long one round lasts. The further in, the more targets there are and the faster they move.'),
      reload: L('В барабане 6 патронов. Кончились — нажми «Перезарядка», курок или встряхни телефон. Если выключить, стреляй сколько хочешь.', 'Six rounds in the cylinder. When they run out, press «Reload», the trigger, or shake the phone. Switch it off to shoot as much as you like.'),
      remote: L('Ещё один стрелок — с пульта телевизора: на LG прицел ведётся указкой Magic Remote, на Samsung — стрелками, OK — выстрел.', 'One more shooter, on the TV remote: on an LG the Magic Remote pointer aims, on a Samsung the arrows do; OK fires.'),
      pad: L('Обычно телефон сам выбирает гироскоп, если браузер его даёт (только по https), иначе тачпад. Здесь можно оставить у всех только тачпад.', 'Normally a phone picks the gyro when its browser gives one (https only), otherwise the touchpad. Here you can keep everyone on the touchpad.')
    }[k];
  };
  A.rowShort = function (k) {
    var C = A.cfg;
    return { rounds: L('Раундов: ', 'Rounds: ') + C.rounds, secs: L('Раунд: ', 'Round: ') + C.secs + L(' с', ' s'),
             reload: L('Патроны: ', 'Ammo: ') + (C.reload ? '6' : '∞'), remote: L('Пульт: ', 'Remote: ') + (C.remote ? L('вкл', 'on') : L('выкл', 'off')),
             pad: L('Прицел: ', 'Aim: ') + (C.pad ? L('тачпад', 'touchpad') : L('авто', 'auto')) }[k];
  };
  A.optsSummary = function () {
    var C = A.cfg;
    return C.rounds + ' ' + T.plural(C.rounds, L('раунд', 'round'), L('раунда', 'rounds'), L('раундов', 'rounds')) + L(' по ', ' × ') + C.secs + L(' с', ' s') +
      ' · ' + (C.reload ? L('6 патронов', '6 rounds of ammo') : L('без перезарядки', 'no reloading')) + (C.remote ? ' · ' + L('игрок с пульта', 'a remote player') : '');
  };

  /* ---------------------------------------------------------------- sounds
     Synthesised cues; silent when the kit sound is off. */
  var actx = null, noiseBuf = null;
  function ctx() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { return null; }
    actx = actx || new AC();
    if (actx.state === 'suspended' && actx.resume) { actx.resume(); }
    return actx;
  }
  /* tones: [wave, frequency, start, duration, gain, frequency at the end] */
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
        g.gain.linearRampToValueAtTime(s[4] || 0.06, t0 + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t1);
        o.connect(g); g.connect(c.destination);
        o.start(t0); o.stop(t1 + 0.05);
      }
    } catch (e) { /* sound must never break the game */ }
  }
  /* filtered noise: [filter type, frequency, start, duration, gain, frequency at the end, Q] */
  function noise(spec) {
    try {
      var c = ctx();
      if (!c) { return; }
      if (!noiseBuf) {
        noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
        var d = noiseBuf.getChannelData(0), r = TV.rng('tir-noise');
        for (var k = 0; k < d.length; k++) { d[k] = r() * 2 - 1; }
      }
      var now = c.currentTime + 0.01;
      for (var i = 0; i < spec.length; i++) {
        var s = spec[i], src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t0 = now + s[2], t1 = t0 + s[3];
        src.buffer = noiseBuf;
        f.type = s[0]; f.frequency.setValueAtTime(s[1], t0);
        if (s[6]) { f.Q.value = s[6]; }
        if (s[5]) { f.frequency.exponentialRampToValueAtTime(s[5], t1); }
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(s[4] || 0.2, t0 + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, t1);
        src.connect(f); f.connect(g); g.connect(c.destination);
        src.start(t0, Math.random()); src.stop(t1 + 0.05);
      }
    } catch (e) { /* ignore */ }
  }
  var lastShot = 0;
  A.cue = function (name) {
    if (!TV.sound()) { return; }
    var now = Date.now();
    switch (name) {
      case 'shot':                      /* several players may fire at once: not more than one bang per 40 ms */
        if (now - lastShot < 40) { return; }
        lastShot = now;
        noise([['lowpass', 2600, 0, 0.22, 0.55, 300], ['bandpass', 5200, 0, 0.05, 0.25, 1800]]);
        tone([['sine', 140, 0, 0.12, 0.12, 50]]);
        return;
      case 'tink': tone([['triangle', 1760, 0, 0.35, 0.05, 1700], ['sine', 2637, 0, 0.25, 0.03], ['sine', 3520, 0.01, 0.15, 0.015]]); return;
      case 'glass': noise([['highpass', 4000, 0, 0.35, 0.22, 7000]]); tone([['sine', 3136, 0.02, 0.2, 0.02], ['sine', 2349, 0.06, 0.22, 0.02], ['sine', 3951, 0.1, 0.18, 0.015]]); return;
      case 'crack': noise([['bandpass', 1800, 0, 0.18, 0.5, 900, 1.2], ['lowpass', 700, 0.02, 0.25, 0.2, 200]]); return;
      case 'quack': tone([['sawtooth', 420, 0, 0.16, 0.05, 300], ['sawtooth', 380, 0.17, 0.14, 0.04, 260]]); noise([['bandpass', 1100, 0, 0.3, 0.08, 800, 3]]); return;
      case 'gold': tone([['triangle', 1047, 0, 0.18], ['triangle', 1319, 0.08, 0.18], ['triangle', 1568, 0.16, 0.2], ['triangle', 2093, 0.24, 0.5, 0.05]]); return;
      case 'bad': tone([['square', 196, 0, 0.32, 0.05, 150], ['square', 147, 0.18, 0.4, 0.05, 110]]); return;
      case 'meow': tone([['sawtooth', 520, 0, 0.18, 0.03, 880], ['sawtooth', 880, 0.18, 0.3, 0.03, 420]]); return;
      case 'combo': tone([['triangle', 784, 0, 0.1, 0.04], ['triangle', 988, 0.07, 0.1, 0.04], ['triangle', 1175, 0.14, 0.18, 0.05]]); return;
      case 'reload': noise([['bandpass', 3200, 0, 0.04, 0.3, 2000, 4], ['bandpass', 2400, 0.18, 0.05, 0.35, 1500, 4]]); return;
      case 'empty': noise([['bandpass', 4200, 0, 0.03, 0.2, 3000, 5]]); return;
      case 'bell': tone([['sine', 1318, 0, 1.2, 0.07], ['sine', 2636, 0, 0.6, 0.02], ['sine', 988, 0, 1.4, 0.03]]); return;
      case 'whistle': tone([['sine', 2200, 0, 0.18, 0.05], ['sine', 2200, 0.22, 0.5, 0.05, 1900]]); return;
      case 'tick': tone([['square', 1200, 0, 0.04, 0.03]]); return;
      case 'go': tone([['square', 880, 0, 0.35, 0.05]]); return;
      case 'win': tone([['triangle', 523, 0, 0.25], ['triangle', 659, 0.18, 0.25], ['triangle', 784, 0.36, 0.25], ['triangle', 1047, 0.54, 0.9]]); return;
      case 'join': tone([['triangle', 660, 0, 0.1, 0.04], ['triangle', 990, 0.08, 0.16, 0.04]]); return;
    }
    TV.sfx(name);
  };

  /* ---------------------------------------------------------------- the booth
     One layer behind every screen: a fairground booth at night — the striped awning with its bulbs, the wooden
     posts and the counter — with a backdrop that changes with the scene of the round (menu screens: the fair). */
  var booth = null, backs = {}, lit = -1;
  A.SCENES = ['fair', 'ducks', 'clay', 'bottles', 'tin'];
  function backdrop(sc) {
    var b = el('div', 'tr-back tr-back--' + sc);
    if (sc === 'fair') {
      el('div', 'tr-fair-glow', null, b);
      var lights = el('div', 'tr-garland', null, b);
      for (var i = 0; i < 26; i++) { var bl = el('i', '', null, lights); bl.style.left = (i * 4) + '%'; }
      el('div', 'tr-wheel', null, b);
    } else if (sc === 'ducks') {
      el('div', 'tr-sun', null, b);
      var h = el('div', 'tr-hills-l', null, b); h.innerHTML = Art.hills('#3f4a5c', '#2d3747');
      el('div', 'tr-water', null, b);
      var rd = el('div', 'tr-reeds-l', null, b); rd.innerHTML = Art.reeds();
    } else if (sc === 'clay') {
      el('div', 'tr-cloud tr-cloud--1', null, b); el('div', 'tr-cloud tr-cloud--2', null, b);
      var m = el('div', 'tr-mesas-l', null, b); m.innerHTML = Art.mesas();
      var c1 = el('div', 'tr-cactus-l tr-cactus-l--1', null, b); c1.innerHTML = Art.cactus();
      var c2 = el('div', 'tr-cactus-l tr-cactus-l--2', null, b); c2.innerHTML = Art.cactus();
    } else if (sc === 'bottles') {
      el('div', 'tr-planks', null, b);
      el('div', 'tr-lamp tr-lamp--1', null, b); el('div', 'tr-lamp tr-lamp--2', null, b);
      for (var s = 0; s < T.SHELVES.length; s++) {
        var sh = el('div', 'tr-shelf', null, b);
        sh.style.top = (T.SHELVES[s] * A.K) + 'px';
      }
      el('div', 'tr-wanted', [el('b', '', L('РАЗЫСКИВАЕТСЯ', 'WANTED')), el('span', '', '$500')], b);
    } else if (sc === 'tin') {
      el('div', 'tr-curtain', null, b);
      for (var q = 0; q < T.RAILS.length; q++) {
        var r = el('div', 'tr-rail', null, b);
        r.style.top = ((T.RAILS[q].y + 52) * A.K) + 'px';
        el('i', 'tr-rail-move' + (T.RAILS[q].dir < 0 ? ' is-left' : ''), null, r);
      }
    }
    return b;
  }
  A.K = 1920 / T.W;       /* stage pixels per field unit */
  A.look = function (opts) {
    var stage = document.querySelector('.tv-stage');
    opts = opts || {};
    if (!booth) {
      booth = el('div', 'tr-booth');
      booth.setAttribute('aria-hidden', 'true');
      A.backs = el('div', 'tr-backs', null, booth);
      el('div', 'tr-vignette', null, booth);
      var aw = el('div', 'tr-awning', null, booth);
      el('div', 'tr-awning-stripes', null, aw);
      var bulbs = el('div', 'tr-bulbs', null, aw);
      for (var i = 0; i < 24; i++) { el('i', '', null, bulbs); }
      /* the bulbs blink in four groups: one class on the booth changes twice a second (tir 1.0: 50 CSS animations,
         a compositor layer and a style update each per frame) — only at «high»; lower, they just glow */
      setInterval(function () { if (Gfx.at('high') && !document.hidden) { lit = (lit + 1) % 4; booth.setAttribute('data-lit', String(lit)); } else if (lit >= 0) { lit = -1; booth.removeAttribute('data-lit'); } }, 500);
      el('div', 'tr-post tr-post--l', null, booth);
      el('div', 'tr-post tr-post--r', null, booth);
      el('div', 'tr-counter', null, booth);
      stage.insertBefore(booth, stage.firstChild);
    }
    var sc = opts.scene || 'fair';
    if (!backs[sc]) { backs[sc] = backdrop(sc); A.backs.appendChild(backs[sc]); }
    for (var k in backs) { if (backs.hasOwnProperty(k)) { backs[k].classList.toggle('is-on', k === sc); } }
    var b = document.body.classList;
    b.add('look-tir');
    b.toggle('tr-hero', !!opts.hero);
    b.toggle('tr-playing', !!opts.play);
    if (!opts.play) { Gfx.scene('menus'); }
  };

  /* ---------------------------------------------------------------- widgets */
  A.optionRow = function (label, onPick, id) {
    var b = el('div', 'tv-btn tv-btn--wide tv-btn--left tr-opt');
    b.setAttribute('data-focus', '');
    if (id) { b.setAttribute('data-id', id); }
    el('span', 'tr-opt-label', label, b);
    b.note = el('span', 'tv-btn-note', '', b);
    b.addEventListener('click', function () { onPick(b); });
    return b;
  };
  A.disable = function (node, off) {
    node.classList.toggle('is-disabled', !!off);
    if (off) { node.setAttribute('data-disabled', ''); } else { node.removeAttribute('data-disabled'); }
  };
  A.wordmark = function (parent, small) {
    var w = el('div', 'tr-wordmark' + (small ? ' is-small' : ''), null, parent);
    var art = el('div', 'tr-wm-art', null, w);
    var be = el('div', 'tr-wm-target', null, art); be.innerHTML = Art.bullseye();
    var rv = el('div', 'tr-wm-gun', null, art); rv.innerHTML = Art.revolver();
    var tx = el('div', 'tr-wm-text', null, w);
    el('div', 'tr-wm-l1', L('ТИР', 'SHOOTING'), tx);
    el('div', 'tr-wm-l2', L('ЯРМАРОЧНЫЙ', 'GALLERY'), tx);
    return w;
  };
  /* a crosshair node in a player's colour */
  A.crossEl = function (color, parent, cls) {
    var c = el('div', 'tr-cross' + (cls ? ' ' + cls : ''), null, parent);
    c.style.setProperty('--pc', color);
    c.innerHTML = Art.cross();
    return c;
  };

  /* the Graphics row: the mode, and in auto the level it is at now */
  A.gfxLabel = function () {
    var n = { high: L('высокая', 'high'), low: L('низкая', 'low'), min: L('минимум', 'minimum') };
    return Gfx.mode() === 'auto' ? L('авто · ', 'auto · ') + n[Gfx.level()] : n[Gfx.mode()];
  };
  A.GFX_HELP = function () {
    return L('Графика «авто» сама становится проще, если кадры идут медленно. Счётчик кадров — 0 0 0 на пульте.',
             'Auto graphics gets simpler by itself when frames come slowly. Frame counter: 0 0 0 on the remote.');
  };

  /* ------------------------------------------------------------------ hub */
  A.hub = { ok: null };
  A.hubHost = function () { return String(Party.url()).replace(/^https?:\/\//, ''); };
  A.checkHub = function (cb) { Party.available(function (ok) { A.hub.ok = !!ok; if (cb) { cb(A.hub.ok); } }); };

  /* ------------------------------------------------------------------ rules */
  A.sections = function () {
    return [
      { id: 'idea', t: L('Суть', 'The idea'), p: [
        L('Ярмарочный тир на большом экране. У каждого игрока свой прицел своего цвета — телефон в руке вместо ружья.', 'A fairground shooting gallery on the big screen. Every player has a crosshair of their own colour — the phone in your hand is the gun.'),
        L('Играют от одного до четырёх человек, вдвоём — настоящая дуэль. Несколько раундов по 45–60 секунд, у каждого раунда своя сцена.', 'One to four players; two make a proper duel. A few rounds of 45–60 seconds, each with its own scene.'),
        L('Кто набрал больше очков за все раунды, тот и лучший стрелок. Счёт за вечер копится от партии к партии.', 'Whoever scores most over all the rounds is the best shot. The evening\'s score adds up from game to game.')] },
      { id: 'aim', t: L('Прицел', 'Aiming'), p: [
        L('Тачпад работает всегда: води пальцем по телефону, как по тачпаду ноутбука — медленно точно, быстро далеко. Тап по тачпаду или большая кнопка «Огонь!» — выстрел.', 'The touchpad always works: slide a finger on the phone like on a laptop\'s trackpad — slow is precise, fast goes far. A tap on the pad or the big «Fire!» button shoots.'),
        L('Гироскоп: наводи самим телефоном. Сначала направь его в середину экрана и нажми «Готово». Кнопка «Центр» вернёт прицел в середину, если он убежал.', 'The gyro: aim with the phone itself. First point it at the middle of the screen and press «Done». «Centre» brings the crosshair back if it drifts away.'),
        L('Гироскоп браузер даёт только по защищённому адресу (https, облачный хаб). В домашней сети телефон сам выберет тачпад. На iPhone нужно нажать «Включить гироскоп».', 'Browsers give the gyro only on a secure address (https, the cloud hub). On the home network the phone picks the touchpad by itself. On an iPhone press «Turn on the gyro».')] },
      { id: 'targets', t: L('Мишени', 'Targets'), p: [
        L('Утки над камышами, тарелочки над прерией, бутылки на полках салуна, жестяные мишени на рельсах. Чем дальше в раунд, тем их больше и они быстрее.', 'Ducks over the reeds, clay pigeons over the prairie, bottles on the saloon shelves, tin targets on rails. The further into a round, the more of them and the faster.'),
        L('Золотая мишень стоит впятеро больше. А вот белого голубя, живого голубя, кота и картонную даму трогать нельзя — минус очки и конец серии.', 'A golden target is worth five times as much. But leave the white dove, the real pigeon, the cat and the cardboard lady alone — that costs points and ends your streak.')] },
      { id: 'score', t: L('Очки', 'Scoring'), p: [
        L('Попадания подряд — это серия. С третьего попадания подряд очки удваиваются, с шестого ×3, с девятого ×4, с двенадцатого ×5.', 'Hits in a row make a streak. From the third hit in a row the points double, ×3 from the sixth, ×4 from the ninth, ×5 from the twelfth.'),
        L('Промах (выстрел мимо всех мишеней) или запретная мишень обнуляют серию. Считаются точность и время реакции — от появления мишени до попадания.', 'A miss (a shot that hits nothing) or a forbidden target ends the streak. Accuracy and reaction time — from a target appearing to the hit — are counted too.'),
        L('В барабане 6 патронов. Кончились — «Перезарядка», курок ещё раз или встряхнуть телефон (это можно выключить в правилах партии).', 'Six rounds in the cylinder. When they run out: «Reload», the trigger again, or shake the phone (the game rules can switch ammo off).')] },
      { id: 'phones', t: L('Телефоны', 'Phones'), p: [
        L('Заходите с телефонов по QR-коду. Пятый телефон и те, кто пришёл посреди игры, смотрят как зрители и шлют реакции на экран.', 'Join from your phones by the QR code. A fifth phone, and anyone who comes in mid-game, watches as a spectator and sends reactions to the screen.'),
        L('Ведущий (кнопка на телефоне в комнате ожидания) меняет правила партии и начинает игру. Он тоже стреляет.', 'The host (a button on the phone in the lobby) changes the game rules and starts the game. The host shoots too.')] },
      { id: 'remote', t: L('Пульт', 'The remote'), p: [
        L('Пульт ведёт игру: начать, правила партии, «Дальше» между раундами, «Назад» — пауза и меню.', 'The remote runs the game: start, the game rules, «Next» between rounds, «Back» pauses and opens the menu.'),
        L('Можно добавить стрелка с пульта (правила партии): на LG прицел двигает указка Magic Remote, на Samsung — стрелки, OK — выстрел.', 'You can add a shooter on the remote (the game rules): on an LG the Magic Remote pointer moves the crosshair, on a Samsung the arrows do; OK fires.')] }
    ];
  };

  /* ------------------------------------------------------------------ home */
  TV.screen('home', {
    render: function (root) {
      root.classList.add('tr-home-screen');
      var ui = TV.layout(root, { title: A.title(), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('открыть', 'open')], [L('Назад', 'Back'), L('выход', 'exit')]] });
      ui.right.appendChild(langButton('tv-btn--small tr-lang'));
      this.chipHub = el('div', 'tv-chip tr-hubchip', L('Хаб: проверяем…', 'Hub: checking…'), ui.right);
      var home = el('div', 'tr-home', null, ui.body);
      var left = el('div', 'tr-home-left', null, home);
      el('div', 'tv-eyebrow', L('1–4 стрелка · телефон вместо ружья', '1–4 shooters · your phone is the gun'), left);
      A.wordmark(left);
      el('p', 'tv-lead tr-home-lead', L('Утки, тарелочки, бутылки и жестяные мишени. У каждого свой прицел на экране — наводи телефоном или пальцем, жми «Огонь!», копи серии. Вдвоём — дуэль.',
        'Ducks, clay pigeons, bottles and tin targets. Everyone has a crosshair on the screen — aim with your phone or a finger, press «Fire!», build streaks. Two of you make a duel.'), left);
      this.stats = el('div', 'tv-chips tr-home-stats', null, left);
      var menu = el('div', 'tr-home-menu tv-stagger', null, home);
      var play = el('div', 'tv-tile tr-play tv-anim-rise', null, menu);
      play.setAttribute('data-focus', ''); play.setAttribute('data-id', 'play'); play.setAttribute('data-action', 'play'); play.setAttribute('data-autofocus', '');
      var art = el('div', 'tr-play-art', null, play);
      A.crossEl('#ffd23f', art, 'tr-play-cross');
      var tx = el('div', 'tr-play-text', null, play);
      el('div', 'tv-tile-title', L('Играть', 'Play'), tx);
      this.playSub = el('div', 'tv-tile-sub', '', tx);
      var row = el('div', 'tr-home-row', null, menu);
      row.appendChild(this.small('?', L('Как играть', 'How to play'), L('Прицел, мишени, очки', 'Aiming, targets, scoring'), 'howto'));
      row.appendChild(this.small('≡', L('Настройки', 'Settings'), L('Звук, хаб, статистика', 'Sound, hub, stats'), 'settings'));
      this.play = play;
      this.paint();
    },
    small: function (mark, title, sub, id) {
      var t = el('div', 'tv-tile tv-tile--row tr-small tv-anim-rise', [el('div', 'tv-tile-mark', mark), el('div', 'tr-small-text', [el('div', 'tv-tile-title', title), el('div', 'tv-tile-sub', sub)])]);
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
      this.chipHub.className = 'tv-chip tr-hubchip' + (hub.ok ? ' is-ok' : (hub.ok === false ? ' is-down' : ''));
      this.chipHub.textContent = hub.ok ? L('Хаб на связи', 'Hub online') : (hub.ok === false ? L('Хаб недоступен', 'Hub unavailable') : L('Хаб: проверяем…', 'Hub: checking…'));
      this.play.classList.toggle('is-unavail', hub.ok === false);
      if (hub.ok === false) { this.playSub.textContent = L('Нужен сервер игр — он не отвечает. OK — проверить ещё раз', 'Needs the game server — it isn\'t responding. OK — check again'); }
      else if (saved) { this.playSub.textContent = L('Продолжить · код ', 'Continue · code ') + saved.code; }
      else { this.playSub.textContent = L('Прицелы — на телефонах, мишени — на экране', 'Crosshairs on your phones, targets on the screen'); }
      TV.clear(this.stats);
      if (st.games) {
        el('div', 'tv-chip', [L('Партий', 'Games'), el('b', '', String(st.games))], this.stats);
        el('div', 'tv-chip', [L('Выстрелов', 'Shots'), el('b', '', String(st.shots || 0))], this.stats);
        el('div', 'tv-chip', [L('Рекорд', 'Best'), el('b', '', T.fmt(st.best || 0))], this.stats);
      } else {
        el('div', 'tv-chip', [L('Стрелков', 'Shooters'), el('b', '', '1–4')], this.stats);
        el('div', 'tv-chip', [L('Сцен', 'Scenes'), el('b', '', '4')], this.stats);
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
          text: L('В тир играют с телефонами: телефон — это ружьё. Для этого нужен сервер игр по адресу ', 'The shooting gallery is played with phones: each phone is a gun. That needs the game server at ') + A.hubHost() +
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
      var wrap = el('div', 'tr-howto', null, ui.body);
      var list = el('div', 'tr-howto-list', null, wrap);
      this.page = el('div', 'tr-panel tr-howto-page tv-scroll', null, wrap);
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
      el('div', 'tv-h2 tr-howto-title', s.t, this.page);
      for (var i = 0; i < s.p.length; i++) { el('p', 'tr-howto-p', s.p[i], this.page); }
      if (id === 'targets') {
        var ex = el('div', 'tr-howto-ex', null, this.page);
        [['duck', '+100'], ['dgold', '+500'], ['clay', '+150'], ['bottle', '+100'], ['tin', '+80'], ['star', '+400'], ['dove', '−250'], ['cat', '−300'], ['lady', '−300']].forEach(function (k) {
          var it = el('div', 'tr-howto-t' + (T.KIND[k[0]].pen ? ' is-pen' : (T.KIND[k[0]].gold ? ' is-gold' : '')), null, ex);
          var pic = el('div', 'tr-howto-pic tr-k-' + k[0], null, it); pic.innerHTML = Art.target(k[0], { id: 1 });
          el('span', '', k[1], it);
        });
      }
      if (id === 'score') {
        var cm = el('div', 'tr-howto-ex tr-howto-combo', null, this.page);
        [[1, '×1'], [3, '×2'], [6, '×3'], [9, '×4'], [12, '×5']].forEach(function (c) { el('div', 'tr-combo-step', [el('b', '', c[1]), el('span', '', L('с ', 'from ') + c[0])], cm); });
      }
      this.page.scrollTop = 0;
    },
    onShow: function () { A.look(); }
  });

  /* --------------------------------------------------------------- settings */
  TV.screen('settings', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { title: A.title(), sub: L('Настройки', 'Settings'), hints: [['▲ ▼', L('выбор', 'select')], ['OK', L('изменить', 'change')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var wrap = el('div', 'tr-settings', null, ui.body);
      var list = el('div', 'tr-settings-list', null, wrap);
      var side = el('div', 'tr-panel tr-settings-side', null, wrap);
      this.rows = {
        lang: A.optionRow('Language / Язык', function () { setLang(LANG === 'en' ? 'ru' : 'en'); }, 'lang-row'),
        sound: A.optionRow(L('Звук', 'Sound'), function () { TV.sound(!TV.sound()); self.paint(); }, 'sound'),
        gfx: A.optionRow(L('Графика', 'Graphics'), function () { Gfx.setMode(A.cycle(Gfx.MODES, Gfx.mode())); self.paint(); }, 'gfx'),
        game: A.optionRow(L('Правила партии', 'Game rules'), function () { TV.go('options'); }, 'game'),
        hub: A.optionRow(L('Хаб', 'Hub'), function () { self.rows.hub.note.textContent = L('проверяем…', 'checking…'); A.checkHub(function () { if (TV.current().name === 'settings') { self.paint(); } }); }, 'hub'),
        addr: A.optionRow(L('Адрес хаба', 'Hub address'), function () { TV.go('hubaddr'); }, 'addr'),
        stats: A.optionRow(L('Сбросить статистику', 'Reset statistics'), function () {
          TV.dialog({ title: L('Сбросить статистику?', 'Reset statistics?'), text: L('Счёт партий, выстрелов и рекорд обнулятся.', 'The counts of games and shots and the best score will be set to zero.'),
                      buttons: [{ label: L('Нет', 'No'), primary: true }, { label: L('Сбросить', 'Reset'), onPick: function () { TV.store.remove('stats'); self.paint(); TV.toast(L('Статистика сброшена', 'Statistics reset')); } }] });
        }, 'stats')
      };
      this.rows.lang.setAttribute('data-autofocus', '');
      for (var k in this.rows) { if (this.rows.hasOwnProperty(k)) { list.appendChild(this.rows[k]); } }
      el('div', 'tv-eyebrow', L('Счёт', 'Statistics'), side);
      this.statEl = el('p', 'tr-side-text', '', side);
      el('p', 'tr-side-note', A.GFX_HELP(), side);
      el('div', 'tv-eyebrow tv-mt-2', L('Телефоны', 'Phones'), side);
      el('p', 'tr-side-text', L('Игроки сканируют QR-код в комнате ожидания или открывают адрес хаба и вводят код.', 'Players scan the QR code in the lobby, or open the hub address and type the code.'), side);
      this.paint();
    },
    onShow: function () { A.look(); this.paint(); },
    paint: function () {
      var r = this.rows, st = TV.store.get('stats', {}) || {};
      r.lang.note.textContent = LANG === 'en' ? 'English' : 'Русский';
      r.sound.note.textContent = TV.sound() ? L('включён', 'on') : L('выключен', 'off');
      r.gfx.note.textContent = A.gfxLabel();
      r.game.note.textContent = A.cfg.rounds + ' × ' + A.cfg.secs + L(' с', ' s');
      r.hub.note.textContent = A.hub.ok ? L('на связи', 'online') : (A.hub.ok === false ? L('не отвечает', 'not responding') : L('не проверен', 'not checked'));
      r.addr.note.textContent = A.hubHost();
      r.stats.note.textContent = st.games ? String(st.games) : L('пусто', 'empty');
      this.statEl.textContent = L('Партий: ', 'Games: ') + (st.games || 0) + L(' · выстрелов: ', ' · shots: ') + (st.shots || 0) +
        L(' · попаданий: ', ' · hits: ') + (st.hits || 0) + L(' · рекорд: ', ' · best score: ') + T.fmt(st.best || 0) + '.';
    }
  });

  /* ------------------------------------------------------------ hub address */
  var EXAMPLE_HUB = '192.168.1.10:8787';
  TV.screen('hubaddr', {
    render: function (root) {
      var self = this;
      this.value = A.hubHost();
      var ui = TV.layout(root, { title: A.title(), sub: L('Адрес хаба', 'Hub address'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], ['0–9', L('цифры', 'digits')], [L('Назад', 'Back'), L('отмена', 'cancel')]] });
      var wrap = el('div', 'tr-addr', null, ui.body);
      var left = el('div', 'tr-addr-left', null, wrap);
      el('div', 'tv-eyebrow', L('Адрес сервера игр', 'Game server address'), left);
      this.display = el('div', 'tr-addr-display', '', left);
      el('p', 'tv-text tv-dim tv-mt-2', L('IP-адрес и порт сервера в домашней сети, например ', 'The server\'s IP address and port on your home network, e.g. ') + EXAMPLE_HUB + L('. Этот же адрес открывают телефоны.', '. Phones open the same address.'), left);
      var row = el('div', 'tv-row tv-mt-3', null, left);
      row.appendChild(TV.button(L('Сохранить', 'Save'), function () { self.save(); }, 'tv-btn--primary', { id: 'save' }));
      row.appendChild(TV.button(L('По умолчанию', 'Default'), function () { self.reset(); }, '', { id: 'def' }));
      var pad = el('div', 'tr-addr-pad', null, wrap);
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
    /* back to the build's own hub (the TV's shell, or the one baked in): forget the saved address, start again */
    reset: function () {
      TV.store.remove('hub');
      try { window.localStorage.removeItem('PARTY_URL'); } catch (e) { /* ignore */ }
      TV.toast(L('Адрес по умолчанию', 'The default address'));
      TV.after(500, function () { window.location.replace(window.location.href.replace(/([?&])hub=[^&#]*&?/, '$1').replace(/[?&]$/, '')); });
    },
    save: function () {
      if (!this.valid()) { TV.sfx('bad'); TV.toast(L('Нужен адрес вида ', 'Use an address like ') + EXAMPLE_HUB); return; }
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
      var wrap = el('div', 'tr-settings', null, ui.body);
      var list = el('div', 'tr-settings-list', null, wrap);
      this.side = el('div', 'tr-panel tr-settings-side', null, wrap);
      this.rows = {};
      A.ROWS.forEach(function (k) {
        var row = A.optionRow(A.rowLabel(k), function () { if (A.party.inGame()) { TV.sfx('bad'); TV.toast(L('Правила меняются между партиями', 'The rules change between games')); return; } A.rowNext(k); self.paint(); self.explain(k); A.party.repaint(); }, k);
        self.rows[k] = row;
        list.appendChild(row);
      });
      this.rows.rounds.setAttribute('data-autofocus', '');
      this.sideTitle = el('div', 'tv-eyebrow', '', this.side);
      this.sideText = el('p', 'tr-side-text', '', this.side);
      this.note = el('p', 'tr-side-note', '', this.side);
      list.addEventListener('tv:focus', function (e) { self.explain(e.target.getAttribute('data-id')); });
      this.paint();
    },
    onShow: function () { A.look(); this.paint(); var f = TV.focused(); this.explain(f && f.getAttribute('data-id')); },
    paint: function () {
      for (var k in this.rows) { if (this.rows.hasOwnProperty(k)) { this.rows[k].note.textContent = A.rowValue(k); this.rows[k].classList.toggle('is-locked', A.party.inGame()); } }
      this.note.textContent = A.party.inGame() ? L('Идёт партия: новые правила — со следующей.', 'A game is on: new rules apply from the next one.') : '';
    },
    explain: function (k) {
      if (!k || !this.rows[k]) { k = 'rounds'; }
      this.sideTitle.textContent = A.rowLabel(k);
      this.sideText.textContent = A.rowHelp(k);
    }
  });

  return A;
})();
