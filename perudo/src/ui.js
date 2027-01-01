/* «Перудо» / Perudo — app state, settings, the tavern scene behind every screen, dice drawn with CSS, sound cues and
   the menu screens: home, how to play, settings, hub address, game settings. The game with phones is in play.js. */
var Pr = (function () {
  'use strict';
  var P = Perudo, el = TV.el, A = {};
  A.GAME = 'perudo';
  P.setLang(LANG);

  /* -------------------------------------------------------------- settings */
  A.TIMERS = [0, 30, 45, 60, 90];
  A.DEFAULTS = { dice: 5, wild: true, palifico: true, calza: true, timer: 0 };
  A.cfg = null;
  A.loadCfg = function () {
    var c = TV.store.get('cfg', null) || {}, k;
    A.cfg = {};
    for (k in A.DEFAULTS) { if (A.DEFAULTS.hasOwnProperty(k)) { A.cfg[k] = c.hasOwnProperty(k) ? c[k] : A.DEFAULTS[k]; } }
    var C = A.cfg;
    if (P.DICE.indexOf(+C.dice) < 0) { C.dice = 5; }
    C.dice = +C.dice;
    if (A.TIMERS.indexOf(+C.timer) < 0) { C.timer = 0; }
    C.timer = +C.timer;
    C.wild = !!C.wild; C.palifico = !!C.palifico; C.calza = !!C.calza;
  };
  A.saveCfg = function () { TV.store.set('cfg', A.cfg); };
  A.cycle = function (list, v) { var i = list.indexOf(v); return list[(i + 1) % list.length]; };
  A.title = function () { return L('Перудо', 'Perudo'); };

  A.ROWS = ['dice', 'wild', 'palifico', 'calza', 'timer'];
  A.rowLabel = function (k) {
    return { dice: L('Костей у каждого', 'Dice each'), wild: L('Единицы — джокеры', 'Ones are wild'), palifico: L('Палифико', 'Palifico'),
             calza: L('«Точно!» (кальса)', '“Spot on!” (calza)'), timer: L('Время на ход', 'Time per turn') }[k];
  };
  A.rowValue = function (k) {
    var C = A.cfg, on = L('вкл', 'on'), off = L('выкл', 'off');
    if (k === 'dice') { return String(C.dice); }
    if (k === 'timer') { return C.timer ? C.timer + L(' с', ' s') : L('без таймера', 'no timer'); }
    return C[k] ? on : off;
  };
  A.rowNext = function (k) {
    var C = A.cfg;
    if (k === 'dice') { C.dice = A.cycle(P.DICE, C.dice); }
    else if (k === 'timer') { C.timer = A.cycle(A.TIMERS, C.timer); }
    else { C[k] = !C[k]; }
    A.saveCfg();
  };
  A.rowHelp = function (k) {
    return {
      dice: L('Сколько костей у каждого в начале. 5 — классика; 3 — быстрая партия, 6 — долгая.', 'How many dice everyone starts with. 5 is the classic; 3 makes a quick game, 6 a long one.'),
      wild: L('Единицы считаются за любую грань, на которую ставят. Ставка на единицы — вдвое меньше (с округлением вверх), с единиц обратно — вдвое больше плюс одна. Первая ставка раунда — не на единицы.', 'Ones count for whatever face is bid. A bid on ones needs half the count (rounded up); back from ones, twice the count plus one. The first bid of a round can\'t be on ones.'),
      palifico: L('Когда у игрока впервые остаётся одна кость, следующий раунд — палифико: он начинает, единицы не джокеры, а грань первой ставки менять нельзя — только повышать количество.', 'The first time a player is down to one die, the next round is palifico: they start, ones are not wild, and the face of the opening bid can\'t change — only the count goes up.'),
      calza: L('Вместо «Не верю!» можно сказать «Точно!»: ставка ровно верна. Угадал — вернёшь кость (не больше, чем было в начале), нет — теряешь свою.', 'Instead of “I doubt it!” you can say “Spot on!”: the bid is exactly right. Right — you get a die back (never more than at the start); wrong — you lose one.'),
      timer: L('Сколько секунд на ход. Кто не успел — за него ставится самая маленькая возможная ставка. Без таймера игра ждёт.', 'How many seconds a turn lasts. If time runs out, the smallest possible raise is made for the player. With no timer the game waits.')
    }[k];
  };
  /* short labels for the host's phone (two columns of buttons) */
  A.rowShort = function (k) {
    var C = A.cfg, on = L('вкл', 'on'), off = L('выкл', 'off');
    return {
      dice: L('Кости: ', 'Dice: ') + C.dice, wild: L('Джокеры: ', 'Ones wild: ') + (C.wild ? on : off), palifico: L('Палифико: ', 'Palifico: ') + (C.palifico ? on : off),
      calza: L('«Точно!»: ', 'Spot on: ') + (C.calza ? on : off), timer: L('Таймер: ', 'Timer: ') + (C.timer ? C.timer + L(' с', ' s') : L('нет', 'off'))
    }[k];
  };
  A.optsSummary = function () {
    var C = A.cfg, on = [];
    if (C.wild) { on.push(L('единицы — джокеры', 'ones wild')); }
    if (C.palifico) { on.push(L('палифико', 'palifico')); }
    if (C.calza) { on.push(L('«Точно!»', '“Spot on!”')); }
    return C.dice + ' ' + P.diceWord(C.dice) + L(' у каждого', ' each') + (on.length ? ' · ' + on.join(', ') : '') + ' · ' +
      (C.timer ? L('ход ', 'turn ') + C.timer + L(' с', ' s') : L('без таймера', 'no timer'));
  };

  /* ---------------------------------------------------------------- dice
     Ivory dice with engraved pips on a 3×3 grid (no fonts); the one is the «paco», a red star. A die is 1em square
     with its edge (the side you see below the top face) drawn by a box-shadow, so a rule only sets its font-size.
     v 1..6, or 0 for a hidden die (its back). */
  var PIPS = { 1: [5], 2: [3, 7], 3: [3, 5, 7], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
  function starPoints(cx, cy, R, r) {
    var p = [], k, a;
    for (k = 0; k < 10; k++) { a = Math.PI / 5 * k - Math.PI / 2; p.push((cx + (k % 2 ? r : R) * Math.cos(a)).toFixed(1) + ',' + (cy + (k % 2 ? r : R) * Math.sin(a)).toFixed(1)); }
    return p.join(' ');
  }
  var STAR = starPoints(50, 53, 50, 21);
  A.starSVG = function (cls) { return '<svg class="' + (cls || 'pr-star') + '" viewBox="0 0 100 100" aria-hidden="true"><polygon points="' + STAR + '"/></svg>'; };
  A.die = function (v, cls, parent) {
    var d = el('div', 'pr-die' + (v ? ' pr-die--' + v : ' is-back') + (cls ? ' ' + cls : ''), null, parent);
    if (v) {
      var g = el('div', 'pr-pips', null, d);
      for (var i = 1; i <= 9; i++) {
        var c = el('i', PIPS[v].indexOf(i) >= 0 ? 'is-pip' : '', null, g);
        if (v === 1 && i === 5) { c.className = 'is-star'; c.innerHTML = A.starSVG(); }
      }
    }
    return d;
  };
  /* "4 × [die]" */
  A.bidNode = function (q, f, cls, parent) {
    var b = el('div', 'pr-bid' + (cls ? ' ' + cls : ''), null, parent);
    el('span', 'pr-bid-q', String(q), b);
    el('span', 'pr-bid-x', '×', b);
    A.die(f, '', b);
    return b;
  };
  /* the bid in the middle of the table: the count on a brass plaque beside a little pile of dice of its face */
  A.stack = function (q, f, cls, parent) {
    var b = el('div', 'pr-stack' + (cls ? ' ' + cls : ''), null, parent), n = Math.min(q, 3), i;
    var plate = el('div', 'pr-stack-q', null, b);
    el('span', 'pr-stack-n', String(q), plate);
    el('span', 'pr-stack-x', '×', plate);
    var pile = el('div', 'pr-pile pr-pile--' + n, null, b);
    el('i', 'pr-pile-shadow', null, pile);
    for (i = n - 1; i >= 0; i--) { A.die(f, 'pr-pile-d pr-pile-d' + i, pile); }
    return b;
  };
  /* the cup: tooled leather with stitched bands and a brass rim, as inline SVG. Every cup has its own gradient ids:
     a gradient defined inside a hidden screen would not paint the others. `bare`: no shadow drawn under it (the
     seats have their own shadow, which stays on the table when the cup lifts). */
  var cupN = 0, CUP_STAR = starPoints(60, 64, 12, 5);
  function cupSVG(bare) {
    var n = ++cupN, c = 'prCup' + n, r = 'prRim' + n, h = 'prSh' + n;
    return '<svg viewBox="0 0 120 140" aria-hidden="true"><defs>' +
      '<linearGradient id="' + c + '" x1="0" x2="1"><stop offset="0" stop-color="#2a1207"/><stop offset=".2" stop-color="#6a3315"/>' +
      '<stop offset=".4" stop-color="#a45c2b"/><stop offset=".6" stop-color="#7a3d19"/><stop offset="1" stop-color="#220e05"/></linearGradient>' +
      '<linearGradient id="' + r + '" x1="0" x2="1"><stop offset="0" stop-color="#5e3d0e"/><stop offset=".3" stop-color="#d9a842"/>' +
      '<stop offset=".48" stop-color="#fff0b4"/><stop offset=".66" stop-color="#c8922f"/><stop offset="1" stop-color="#4e320b"/></linearGradient>' +
      (bare ? '' : '<radialGradient id="' + h + '"><stop offset="0" stop-color="#000" stop-opacity=".6"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>') +
      '</defs>' +
      (bare ? '' : '<ellipse cx="60" cy="128" rx="62" ry="12" fill="url(#' + h + ')"/>') +
      '<path d="M26 16h68l15 100H11z" fill="url(#' + c + ')"/>' +
      '<path d="M37 18h10l-5 96H27z" fill="#ffe2b8" opacity=".09"/>' +
      '<path d="M22 44h76M17 82h86" stroke="#1a0a03" stroke-width="5" opacity=".5"/>' +
      '<path d="M23 39h74M22 49h76M18 77h84M17 87h86" stroke="#e7b072" stroke-width="1.6" stroke-dasharray="4 4" opacity=".5"/>' +
      '<polygon points="' + CUP_STAR + '" fill="none" stroke="#2a1206" stroke-width="2.4" stroke-linejoin="round" opacity=".55"/>' +
      '<rect x="6" y="111" width="108" height="17" rx="5" fill="url(#' + r + ')"/>' +
      '<path d="M9 115h102" stroke="#fff5c4" stroke-width="1.6" opacity=".55"/>' +
      '<circle cx="20" cy="121" r="2.3" fill="#4a2f0a"/><circle cx="60" cy="121" r="2.3" fill="#4a2f0a"/><circle cx="100" cy="121" r="2.3" fill="#4a2f0a"/>' +
      '<rect x="22" y="8" width="76" height="12" rx="5" fill="url(#' + r + ')"/></svg>';
  }
  A.cup = function (parent, cls, bare) { var c = el('div', 'pr-cup' + (cls ? ' ' + cls : ''), null, parent); c.innerHTML = cupSVG(bare); return c; };
  /* a candle in a brass dish: the flame sways (transform) and its light flickers (opacity) */
  A.candle = function (parent, cls) {
    var c = el('div', 'pr-candle' + (cls ? ' ' + cls : ''), null, parent);
    c.setAttribute('aria-hidden', 'true');
    el('div', 'pr-candle-halo', null, c);
    el('div', 'pr-candle-dish', null, c);
    el('div', 'pr-candle-wax', null, c);
    var f = el('div', 'pr-candle-flame', null, c);
    el('i', '', null, f);
    return c;
  };

  /* ---------------------------------------------------------------- sounds
     Synthesised cues; silent when the kit sound is off. Dice knocks are short bursts of filtered noise with a woody
     click, a cup on the table is a low thud. Everything goes through one bus, so A.hush() can cut what is already
     scheduled (the «Next» that skips a reveal). */
  var actx = null, bus = null, noiseBuf = null;
  function audio() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { return null; }
      actx = actx || new AC();
      if (actx.state === 'suspended' && actx.resume) { actx.resume(); }
      if (!bus) { bus = actx.createGain(); bus.connect(actx.destination); }
      return actx;
    } catch (e) { return null; }
  }
  A.hush = function () {
    try { if (bus) { bus.gain.setValueAtTime(0, actx.currentTime); bus.disconnect(); } } catch (e) { /* ignore */ }
    bus = null;
  };
  function osc(type, f0, t0, dur, vol, f1) {
    var o = actx.createOscillator(), g = actx.createGain(), t1 = t0 + dur;
    o.type = type;
    o.frequency.setValueAtTime(f0, t0);
    if (f1) { o.frequency.exponentialRampToValueAtTime(f1, t1); }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol || 0.06, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t1);
    o.connect(g); g.connect(bus);
    o.start(t0); o.stop(t1 + 0.05);
  }
  function noise(t0, dur, freq, q, vol, type, f1) {
    if (!noiseBuf) {
      var len = Math.floor(actx.sampleRate * 0.6), d, i;
      noiseBuf = actx.createBuffer(1, len, actx.sampleRate);
      d = noiseBuf.getChannelData(0);
      for (i = 0; i < len; i++) { d[i] = Math.random() * 2 - 1; }
    }
    var s = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain();
    s.buffer = noiseBuf;
    f.type = type || 'bandpass';
    f.frequency.setValueAtTime(freq, t0);
    if (f1) { f.frequency.exponentialRampToValueAtTime(f1, t0 + dur); }
    f.Q.setValueAtTime(q, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    s.connect(f); f.connect(g); g.connect(bus);
    s.start(t0, Math.random() * 0.5); s.stop(t0 + dur + 0.03);
  }
  function knock(t, r, vol) {      /* one die against leather or wood */
    noise(t, 0.016 + r() * 0.03, 1800 + r() * 3600, 4 + r() * 7, vol);
    osc('triangle', 1300 + r() * 2200, t, 0.018 + r() * 0.02, vol * 0.3);
  }
  function thud(t, r, vol) {       /* a cup slammed on the table, the dice settling inside */
    osc('sine', 130, t, 0.24, (vol || 1) * 0.16, 48);
    noise(t, 0.1, 320, 0.9, (vol || 1) * 0.22, 'lowpass');
    knock(t + 0.02 + r() * 0.02, r, 0.05); knock(t + 0.05 + r() * 0.03, r, 0.035);
  }
  function tone(spec, at) {
    for (var i = 0; i < spec.length; i++) { var s = spec[i]; osc(s[0], s[1], at + s[2], s[3], s[4] || 0.06, s[5]); }
  }
  var TONES = {
    lift: [['triangle', 330, 0, 0.12, 0.03, 520]],
    bid: [['triangle', 587, 0, 0.09, 0.05], ['triangle', 784, 0.07, 0.14, 0.05]],
    call: [['sawtooth', 220, 0, 0.16, 0.05], ['sawtooth', 165, 0.14, 0.3, 0.05]],
    tick: [['square', 1320, 0, 0.04, 0.03], ['triangle', 660, 0, 0.06, 0.03]],
    joker: [['triangle', 1568, 0, 0.08, 0.04], ['triangle', 2093, 0.05, 0.12, 0.035], ['triangle', 2637, 0.1, 0.14, 0.025]],
    right: [['triangle', 523, 0, 0.2], ['triangle', 659, 0.12, 0.2], ['triangle', 784, 0.24, 0.45]],
    wrong: [['sawtooth', 196, 0, 0.3, 0.05], ['sawtooth', 147, 0.22, 0.5, 0.05]],
    lose: [['sine', 392, 0, 0.12, 0.06, 196], ['sine', 180, 0.12, 0.3, 0.05, 90]],
    gain: [['triangle', 660, 0, 0.12], ['triangle', 990, 0.1, 0.22]],
    win: [['triangle', 523, 0, 0.25], ['triangle', 659, 0.18, 0.25], ['triangle', 784, 0.36, 0.25], ['triangle', 1047, 0.54, 0.8]],
    turn: [['sine', 880, 0, 0.12, 0.04]]
  };
  /* A.cue(name, opt): a sound now. roll {n, shake, stagger} — the cups rattle, then slam down one after another;
     reveal {cups: [dice per cup], stagger, tumble, spread} — each cup lifts and its dice clatter out, then slide into
     a row; stamp — a rubber stamp on the table; shatter — a die breaks; sparkle — a die comes back. */
  A.cue = function (name, opt) {
    if (!TV.sound()) { return; }
    if (!TONES[name] && ['roll', 'reveal', 'stamp', 'shatter', 'sparkle', 'rattle'].indexOf(name) < 0) { TV.sfx(name); return; }
    try {
      if (!audio()) { return; }
      var o = opt || {}, t0 = actx.currentTime + 0.02 + (o.at || 0), r = TV.rng(name + Date.now()), i, k, t;
      if (name === 'rattle' || name === 'roll') {
        var n = o.n || 1, shake = (o.shake || 1400) / 1000, stag = (o.stagger || 0) / 1000;
        for (t = 0.08; t < shake + stag * (n - 1); t += 0.105) {            /* knocks bunched at each swing of the cups */
          var m = 1 + Math.floor(r() * (2 + Math.min(n, 4)));
          for (k = 0; k < m; k++) { knock(t0 + t + r() * 0.07, r, 0.035 + r() * 0.05); }
        }
        for (i = 0; i < n; i++) { thud(t0 + shake + stag * i + 0.2, r, 1 - i * 0.06); }
      } else if (name === 'reveal') {
        var cups = o.cups || [], st = (o.stagger || 0) / 1000, tu = (o.tumble || 0) / 1000;
        for (i = 0; i < cups.length; i++) {
          noise(t0 + st * i, 0.3, 700, 1.4, 0.05, 'bandpass', 2600);              /* the cup swishes up */
          for (k = 0; k < cups[i]; k++) {                                           /* its dice tumble out */
            t = t0 + st * i + tu + k * 0.045;
            knock(t + 0.05, r, 0.07); knock(t + 0.22 + r() * 0.05, r, 0.05); knock(t + 0.38 + r() * 0.05, r, 0.03);
          }
        }
        if (o.spread) { noise(t0 + o.spread / 1000, 0.28, 900, 0.8, 0.03, 'lowpass'); }
      } else if (name === 'stamp') {
        thud(t0, r, 0.9);
        noise(t0, 0.05, 2400, 1, 0.05);
      } else if (name === 'shatter') {
        noise(t0, 0.22, 3200, 0.7, 0.09, 'highpass');
        for (k = 0; k < 7; k++) { osc('triangle', 2400 + r() * 2600, t0 + 0.02 + k * 0.03 + r() * 0.02, 0.05 + r() * 0.05, 0.025); }
        osc('sine', 260, t0, 0.18, 0.06, 90);
      } else if (name === 'sparkle') {
        for (k = 0; k < 6; k++) { osc('triangle', [1319, 1568, 1976, 2349, 2637, 3136][k], t0 + k * 0.06, 0.16, 0.03); }
      } else {
        tone(TONES[name], t0);
      }
    } catch (e) { /* sound must never break the game */ }
  };

  /* ---------------------------------------------------------------- scene
     One layer behind every screen: a wall of wooden planks (an SVG drawn once from a fixed seed: grain, knots,
     gaps), two lantern glows that flicker (opacity only), a warm light from above, a dark vignette. */
  function woodWall() {
    var r = TV.rng('perudo-planks'), out = [], x, i, k, pw = 160, TONE = ['#3b2212', '#341e10', '#2f1b0d', '#3f2514', '#38200f', '#2b180b'];
    out.push('<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080">');
    for (x = 0; x < 1920; x += pw) {
      out.push('<rect x="' + x + '" y="0" width="' + pw + '" height="1080" fill="' + TONE[Math.floor(r() * TONE.length)] + '"/>');
      for (i = 0; i < 10; i++) {
        var gx = x + 10 + r() * (pw - 20), a = 4 + r() * 10, y0 = -20, d = 'M' + gx.toFixed(0) + ' ' + y0;
        for (k = 0; k < 4; k++) { d += ' q' + (k % 2 ? -a : a).toFixed(0) + ' 140 0 280'; }
        out.push('<path d="' + d + '" fill="none" stroke="' + (r() < 0.5 ? '#1a0c05' : '#5a3418') + '" stroke-width="' + (1 + r() * 2.2).toFixed(1) + '" opacity="' + (0.18 + r() * 0.3).toFixed(2) + '"/>');
      }
      if (r() < 0.5) {
        var kx = x + 40 + r() * (pw - 80), ky = 120 + r() * 840;
        out.push('<ellipse cx="' + kx.toFixed(0) + '" cy="' + ky.toFixed(0) + '" rx="9" ry="20" fill="#160a04" opacity=".55"/>' +
                 '<ellipse cx="' + kx.toFixed(0) + '" cy="' + ky.toFixed(0) + '" rx="17" ry="38" fill="none" stroke="#160a04" stroke-width="2" opacity=".3"/>');
      }
      out.push('<rect x="' + (x + pw - 5) + '" y="0" width="5" height="1080" fill="#0b0502" opacity=".85"/>' +
               '<rect x="' + x + '" y="0" width="2" height="1080" fill="#ffd9a0" opacity=".06"/>');
    }
    out.push('</svg>');
    return 'url("data:image/svg+xml,' + encodeURIComponent(out.join('')) + '")';
  }
  var scene = null;
  A.look = function (opts) {
    var stage = document.querySelector('.tv-stage');
    if (!scene) {
      scene = el('div', 'pr-scene');
      scene.setAttribute('aria-hidden', 'true');
      var wall = el('div', 'pr-wall', null, scene);
      try { wall.style.backgroundImage = 'linear-gradient(180deg, rgba(255, 170, 80, .07) 0%, rgba(0, 0, 0, .22) 55%, rgba(0, 0, 0, .55) 100%), ' + woodWall(); } catch (e) { /* the gradient fallback in the CSS stays */ }
      el('div', 'pr-warm', null, scene);
      el('div', 'pr-lamp pr-lamp--l', null, scene);
      el('div', 'pr-lamp pr-lamp--r', null, scene);
      el('div', 'pr-rope', null, scene);
      el('div', 'pr-vignette', null, scene);
      stage.insertBefore(scene, stage.firstChild);
    }
    var b = document.body.classList;
    b.add('look-perudo');
    b.toggle('pr-hero', !!(opts && opts.hero));
  };

  /* ---------------------------------------------------------------- widgets */
  A.optionRow = function (label, onPick, id) {
    var b = el('div', 'tv-btn tv-btn--wide tv-btn--left pr-opt');
    b.setAttribute('data-focus', '');
    if (id) { b.setAttribute('data-id', id); }
    el('span', 'pr-opt-label', label, b);
    b.note = el('span', 'tv-btn-note', '', b);
    b.addEventListener('click', function () { onPick(b); });
    return b;
  };
  A.disable = function (node, off) {
    node.classList.toggle('is-disabled', !!off);
    if (off) { node.setAttribute('data-disabled', ''); } else { node.removeAttribute('data-disabled'); }
  };
  A.wordmark = function (parent, small) {
    var w = el('div', 'pr-wordmark' + (small ? ' is-small' : ''), null, parent);
    var art = el('div', 'pr-wm-art', null, w);
    A.cup(art, 'pr-wm-cup');
    var dice = el('div', 'pr-wm-dice', null, art);
    A.die(5, 'pr-wm-d1', dice); A.die(1, 'pr-wm-d2', dice); A.die(3, 'pr-wm-d3', dice);
    el('div', 'pr-wm-text', L('ПЕРУДО', 'PERUDO'), w);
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
        L('Перудо — старинная игра в кости из Южной Америки, её любят моряки и пираты. Это игра на блеф: у каждого под стаканом кости, и никто не видит чужих.', 'Perudo is an old South American dice game, a favourite of sailors and pirates. It\'s a bluffing game: everyone has dice under a cup, and nobody sees anyone else\'s.'),
        L('У каждого по 5 костей (в настройках 3–6). Кости бросает телевизор, а видит их только хозяин — на своём телефоне.', 'Everyone has 5 dice (3–6 in the settings). The TV rolls them, and only their owner sees them — on their own phone.'),
        L('Кто теряет все кости, выбывает. Последний, у кого остались кости, побеждает.', 'Lose all your dice and you\'re out. The last player with dice left wins.')] },
      { id: 'turn', t: L('Ход', 'A turn'), p: [
        L('Игроки по очереди делают ставки о ВСЕХ костях на столе: «на столе не меньше четырёх пятёрок».', 'Players take turns to bid about ALL the dice on the table: “there are at least four fives”.'),
        L('Каждая ставка выше прошлой: больше костей любой грани — или столько же, но грань выше. После «4 пятёрок» можно «4 шестёрки» или «5 двоек».', 'Each bid must be higher than the last: more dice of any face, or the same number of a higher face. After “4 fives” you may say “4 sixes” or “5 twos”.'),
        L('На телефоне: листай грани (или жми на цифры сверху), меняй количество кнопками «−1» и «+1» и нажми «Ставлю». Телефон не даст сделать неправильную ставку.', 'On the phone: swipe to a face (or tap the numbers at the top), change the count with “−1” and “+1”, and press “Bid”. The phone won\'t let you make an illegal bid.')] },
      { id: 'ones', t: L('Единицы', 'Ones'), p: [
        L('Единицы — джокеры: они считаются за любую грань, на которую поставили. Две пятёрки и одна единица — это три пятёрки.', 'Ones are wild: they count as whatever face was bid. Two fives and a one make three fives.'),
        L('Можно ставить и на сами единицы — их вдвое меньше: после «6 пятёрок» хватит «3 единиц» (половина, с округлением вверх).', 'You can bid on ones too — there are half as many: after “6 fives”, “3 ones” is enough (half, rounded up).'),
        L('С единиц обратно — вдвое больше плюс одна: после «3 единиц» нужно «7 пятёрок». Первая ставка раунда — не на единицы.', 'Back from ones it\'s twice as many plus one: after “3 ones” you need “7 fives”. The first bid of a round can\'t be on ones.')] },
      { id: 'dudo', t: L('«Не верю!» и «Точно!»', '“I doubt it!” and “Spot on!”'), p: [
        L('Вместо ставки можно сказать «Не верю!» (дудо). Все стаканы поднимаются, телевизор считает кости.', 'Instead of bidding you can say “I doubt it!” (dudo). All the cups come up and the TV counts the dice.'),
        L('Если костей меньше, чем в ставке, кость теряет тот, кто ставил. Если столько или больше — тот, кто не поверил.', 'If there are fewer dice than bid, the bidder loses a die. If there are as many or more, the doubter does.'),
        L('«Точно!» (кальса): ставка ровно верна. Угадал — вернёшь одну кость, нет — потеряешь свою.', '“Spot on!” (calza): the bid is exactly right. Right — you get a die back; wrong — you lose one.'),
        L('Следующий раунд начинает тот, кто потерял кость.', 'Whoever lost a die starts the next round.')] },
      { id: 'pali', t: L('Палифико', 'Palifico'), p: [
        L('Когда у игрока впервые остаётся одна кость, следующий раунд — особый: палифико.', 'The first time a player is down to one die, the next round is special: palifico.'),
        L('Он начинает и может поставить на любую грань, даже на единицы. Единицы в этом раунде не джокеры.', 'They start and may bid on any face, even ones. Ones are not wild in this round.'),
        L('Грань первой ставки менять нельзя — все повышают только количество.', 'The face of the opening bid can\'t change — everyone only raises the count.')] },
      { id: 'phones', t: L('Телефоны', 'Phones'), p: [
        L('Каждый игрок заходит с телефона по QR-коду. От 2 до 6 игроков; остальные могут смотреть как зрители и отправлять реакции на экран.', 'Every player joins from a phone by the QR code. 2 to 6 players; anyone else can watch as a spectator and send reactions to the screen.'),
        L('Ведущий (кнопка на телефоне в комнате ожидания) меняет настройки и начинает игру со своего телефона, а после вскрытия жмёт «Дальше». Он тоже играет.', 'The host (a button on the phone in the lobby) changes the settings and starts the game from their phone, and presses “Next” after a reveal. The host plays too.'),
        L('Без ведущего «Дальше» решает большинство телефонов или пульт.', 'Without a host, “Next” is decided by a majority of the phones or by the remote.')] }
    ];
  };

  /* ------------------------------------------------------------------ home */
  TV.screen('home', {
    render: function (root) {
      root.classList.add('pr-home-screen');
      var ui = TV.layout(root, { title: A.title(), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('открыть', 'open')], [L('Назад', 'Back'), L('выход', 'exit')]] });
      ui.right.appendChild(langButton('tv-btn--small pr-lang'));
      this.chipHub = el('div', 'tv-chip pr-hubchip', L('Хаб: проверяем…', 'Hub: checking…'), ui.right);
      var home = el('div', 'pr-home', null, ui.body);
      var left = el('div', 'pr-home-left', null, home);
      el('div', 'tv-eyebrow', L('Кости и блеф · 2–6 игроков', 'Dice and bluff · 2–6 players'), left);
      A.wordmark(left);
      el('p', 'tv-lead pr-home-lead', L('У каждого под стаканом кости — видит их только он, на своём телефоне. Ставьте, сколько костей на столе, блефуйте и ловите других на вранье: «Не верю!»',
        'Everyone has dice under a cup — only they see them, on their own phone. Bid how many dice are on the table, bluff, and catch the others lying: “I doubt it!”'), left);
      this.stats = el('div', 'tv-chips pr-home-stats', null, left);
      var menu = el('div', 'pr-home-menu tv-stagger', null, home);
      var play = el('div', 'tv-tile pr-play tv-anim-rise', null, menu);
      play.setAttribute('data-focus', ''); play.setAttribute('data-id', 'play'); play.setAttribute('data-action', 'play'); play.setAttribute('data-autofocus', '');
      var art = el('div', 'pr-play-art', null, play);
      A.cup(art); A.die(6, 'pr-play-d', art);
      var tx = el('div', 'pr-play-text', null, play);
      el('div', 'tv-tile-title', L('Играть', 'Play'), tx);
      this.playSub = el('div', 'tv-tile-sub', '', tx);
      var row = el('div', 'pr-home-row', null, menu);
      row.appendChild(this.small('?', L('Как играть', 'How to play'), L('Ставки, единицы, палифико', 'Bids, ones, palifico'), 'howto'));
      row.appendChild(this.small('≡', L('Настройки', 'Settings'), L('Звук, хаб, статистика', 'Sound, hub, stats'), 'settings'));
      this.play = play;
      this.paint();
    },
    small: function (mark, title, sub, id) {
      var t = el('div', 'tv-tile tv-tile--row pr-small tv-anim-rise', [el('div', 'tv-tile-mark', mark), el('div', 'pr-small-text', [el('div', 'tv-tile-title', title), el('div', 'tv-tile-sub', sub)])]);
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
      this.chipHub.className = 'tv-chip pr-hubchip' + (hub.ok ? ' is-ok' : (hub.ok === false ? ' is-down' : ''));
      this.chipHub.textContent = hub.ok ? L('Хаб на связи', 'Hub online') : (hub.ok === false ? L('Хаб недоступен', 'Hub unavailable') : L('Хаб: проверяем…', 'Hub: checking…'));
      this.play.classList.toggle('is-unavail', hub.ok === false);
      if (hub.ok === false) { this.playSub.textContent = L('Нужен сервер игр — он не отвечает. OK — проверить ещё раз', 'Needs the game server — it isn\'t responding. OK — check again'); }
      else if (saved) { this.playSub.textContent = L('Продолжить партию · код ', 'Continue the game · code ') + saved.code; }
      else { this.playSub.textContent = L('Кости — на телефонах, стол — на экране', 'Dice on your phones, the table on the screen'); }
      TV.clear(this.stats);
      if (st.games) {
        el('div', 'tv-chip', [L('Партий', 'Games'), el('b', '', String(st.games))], this.stats);
        el('div', 'tv-chip', [L('Раундов', 'Rounds'), el('b', '', String(st.rounds || 0))], this.stats);
        el('div', 'tv-chip', [L('«Не верю!»', '“I doubt it!”'), el('b', '', String(st.dudo || 0))], this.stats);
      } else {
        el('div', 'tv-chip', [L('Игроков', 'Players'), el('b', '', '2–6')], this.stats);
        el('div', 'tv-chip', [L('Костей', 'Dice'), el('b', '', L('по 5', '5 each'))], this.stats);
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
          text: L('В Перудо играют с телефонами: кости у каждого свои и тайные. Для этого нужен сервер игр по адресу ', 'Perudo is played with phones: everyone\'s dice are their own secret. That needs the game server at ') + A.hubHost() +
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
      var wrap = el('div', 'pr-howto', null, ui.body);
      var list = el('div', 'pr-howto-list', null, wrap);
      this.page = el('div', 'pr-panel pr-howto-page tv-scroll', null, wrap);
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
      el('div', 'tv-h2 pr-howto-title', s.t, this.page);
      for (var i = 0; i < s.p.length; i++) { el('p', 'pr-howto-p', s.p[i], this.page); }
      if (id === 'ones') {
        var ex = el('div', 'pr-howto-ex', null, this.page);
        A.bidNode(6, 5, 'is-small', ex); el('span', 'pr-howto-arrow', '→', ex); A.bidNode(3, 1, 'is-small', ex);
        el('span', 'pr-howto-arrow', '→', ex); A.bidNode(7, 5, 'is-small', ex);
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
      var wrap = el('div', 'pr-settings', null, ui.body);
      var list = el('div', 'pr-settings-list', null, wrap);
      var side = el('div', 'pr-panel pr-settings-side', null, wrap);
      this.rows = {
        lang: A.optionRow('Language / Язык', function () { setLang(LANG === 'en' ? 'ru' : 'en'); }, 'lang-row'),
        sound: A.optionRow(L('Звук', 'Sound'), function () { TV.sound(!TV.sound()); self.paint(); }, 'sound'),
        game: A.optionRow(L('Правила партии', 'Game rules'), function () { TV.go('options'); }, 'game'),
        hub: A.optionRow(L('Хаб', 'Hub'), function () { self.rows.hub.note.textContent = L('проверяем…', 'checking…'); A.checkHub(function () { if (TV.current().name === 'settings') { self.paint(); } }); }, 'hub'),
        addr: A.optionRow(L('Адрес хаба', 'Hub address'), function () { TV.go('hubaddr'); }, 'addr'),
        stats: A.optionRow(L('Сбросить статистику', 'Reset statistics'), function () {
          TV.dialog({ title: L('Сбросить статистику?', 'Reset statistics?'), text: L('Счёт партий и раундов обнулится.', 'The counts of games and rounds will be set to zero.'),
                      buttons: [{ label: L('Нет', 'No'), primary: true }, { label: L('Сбросить', 'Reset'), onPick: function () { TV.store.remove('stats'); self.paint(); TV.toast(L('Статистика сброшена', 'Statistics reset')); } }] });
        }, 'stats')
      };
      this.rows.lang.setAttribute('data-autofocus', '');
      for (var k in this.rows) { if (this.rows.hasOwnProperty(k)) { list.appendChild(this.rows[k]); } }
      el('div', 'tv-eyebrow', L('Счёт', 'Statistics'), side);
      this.statEl = el('p', 'pr-side-text', '', side);
      el('div', 'tv-eyebrow tv-mt-2', L('Телефоны', 'Phones'), side);
      el('p', 'pr-side-text', L('Игроки сканируют QR-код в комнате ожидания или открывают адрес хаба и вводят код.', 'Players scan the QR code in the lobby, or open the hub address and type the code.'), side);
      this.paint();
    },
    onShow: function () { A.look(); this.paint(); },
    paint: function () {
      var r = this.rows, st = TV.store.get('stats', {}) || {};
      r.lang.note.textContent = LANG === 'en' ? 'English' : 'Русский';
      r.sound.note.textContent = TV.sound() ? L('включён', 'on') : L('выключен', 'off');
      r.game.note.textContent = A.cfg.dice + ' ' + P.diceWord(A.cfg.dice);
      r.hub.note.textContent = A.hub.ok ? L('на связи', 'online') : (A.hub.ok === false ? L('не отвечает', 'not responding') : L('не проверен', 'not checked'));
      r.addr.note.textContent = A.hubHost();
      r.stats.note.textContent = st.games ? String(st.games) : L('пусто', 'empty');
      this.statEl.textContent = L('Партий: ', 'Games: ') + (st.games || 0) + L(' · раундов: ', ' · rounds: ') + (st.rounds || 0) +
        L(' · «Не верю!»: ', ' · “I doubt it!”: ') + (st.dudo || 0) + L(' · «Точно!»: ', ' · “Spot on!”: ') + (st.calza || 0) + '.';
    }
  });

  /* ------------------------------------------------------------ hub address */
  var DEFAULT_HUB = '192.168.55.78:8787';
  TV.screen('hubaddr', {
    render: function (root) {
      var self = this;
      this.value = A.hubHost();
      var ui = TV.layout(root, { title: A.title(), sub: L('Адрес хаба', 'Hub address'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], ['0–9', L('цифры', 'digits')], [L('Назад', 'Back'), L('отмена', 'cancel')]] });
      var wrap = el('div', 'pr-addr', null, ui.body);
      var left = el('div', 'pr-addr-left', null, wrap);
      el('div', 'tv-eyebrow', L('Адрес сервера игр', 'Game server address'), left);
      this.display = el('div', 'pr-addr-display', '', left);
      el('p', 'tv-text tv-dim tv-mt-2', L('IP-адрес и порт сервера в домашней сети, например ', 'The server\'s IP address and port on your home network, e.g. ') + DEFAULT_HUB + L('. Этот же адрес открывают телефоны.', '. Phones open the same address.'), left);
      var row = el('div', 'tv-row tv-mt-3', null, left);
      row.appendChild(TV.button(L('Сохранить', 'Save'), function () { self.save(); }, 'tv-btn--primary', { id: 'save' }));
      row.appendChild(TV.button(L('По умолчанию', 'Default'), function () { self.value = DEFAULT_HUB; self.paint(); }, '', { id: 'def' }));
      var pad = el('div', 'pr-addr-pad', null, wrap);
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
      var wrap = el('div', 'pr-settings', null, ui.body);
      var list = el('div', 'pr-settings-list', null, wrap);
      this.side = el('div', 'pr-panel pr-settings-side', null, wrap);
      this.rows = {};
      A.ROWS.forEach(function (k) {
        var row = A.optionRow(A.rowLabel(k), function () { if (A.party.inGame()) { TV.sfx('bad'); TV.toast(L('Правила меняются между партиями', 'The rules change between games')); return; } A.rowNext(k); self.paint(); self.explain(k); A.party.repaint(); }, k);
        self.rows[k] = row;
        list.appendChild(row);
      });
      this.rows.dice.setAttribute('data-autofocus', '');
      this.sideTitle = el('div', 'tv-eyebrow', '', this.side);
      this.sideText = el('p', 'pr-side-text', '', this.side);
      this.note = el('p', 'pr-side-note', '', this.side);
      list.addEventListener('tv:focus', function (e) { self.explain(e.target.getAttribute('data-id')); });
      this.paint();
    },
    onShow: function () { A.look(); this.paint(); var f = TV.focused(); this.explain(f && f.getAttribute('data-id')); },
    paint: function () {
      for (var k in this.rows) { if (this.rows.hasOwnProperty(k)) { this.rows[k].note.textContent = A.rowValue(k); this.rows[k].classList.toggle('is-locked', A.party.inGame()); } }
      this.note.textContent = A.party.inGame() ? L('Идёт партия: новые правила — со следующей.', 'A game is on: new rules apply from the next one.') : '';
    },
    explain: function (k) {
      if (!k || !this.rows[k]) { k = 'dice'; }
      this.sideTitle.textContent = A.rowLabel(k);
      this.sideText.textContent = A.rowHelp(k);
    }
  });

  return A;
})();
