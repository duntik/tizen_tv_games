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

  /* ---------------------------------------------------------------- dice */
  var PIPS = { 1: [5], 2: [3, 7], 3: [3, 5, 7], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
  /* a die as nine grid cells (pips on some): v 1..6, or 0 for a hidden die (its back) */
  A.die = function (v, cls, parent) {
    var d = el('div', 'pr-die' + (v ? ' pr-die--' + v : ' is-back') + (cls ? ' ' + cls : ''), null, parent);
    if (v) { var g = el('div', 'pr-pips', null, d); for (var i = 1; i <= 9; i++) { el('i', PIPS[v].indexOf(i) >= 0 ? 'is-pip' : '', null, g); } }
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
  /* the cup: leather with a brass rim, as inline SVG */
  /* every cup has its own gradient ids: a gradient defined inside a hidden screen would not paint the others */
  var cupN = 0;
  function cupSVG() {
    var n = ++cupN, c = 'prCup' + n, r = 'prRim' + n;
    return '<svg viewBox="0 0 120 130" aria-hidden="true"><defs>' +
      '<linearGradient id="' + c + '" x1="0" x2="1"><stop offset="0" stop-color="#3f1f0e"/><stop offset=".45" stop-color="#8a4a24"/><stop offset="1" stop-color="#2f170a"/></linearGradient>' +
      '<linearGradient id="' + r + '" x1="0" x2="1"><stop offset="0" stop-color="#7a5418"/><stop offset=".5" stop-color="#f0c35a"/><stop offset="1" stop-color="#6a4512"/></linearGradient></defs>' +
      '<path d="M22 14h76l14 104H8z" fill="url(#' + c + ')"/>' +
      '<path d="M18 40h84M14 78h92" stroke="#2a1408" stroke-width="3" stroke-dasharray="6 5" fill="none" opacity=".7"/>' +
      '<rect x="4" y="112" width="112" height="14" rx="4" fill="url(#' + r + ')"/>' +
      '<rect x="18" y="8" width="84" height="10" rx="4" fill="url(#' + r + ')"/></svg>';
  }
  A.cup = function (parent, cls) { var c = el('div', 'pr-cup' + (cls ? ' ' + cls : ''), null, parent); c.innerHTML = cupSVG(); return c; };

  /* ---------------------------------------------------------------- sounds
     Synthesised cues; silent when the kit sound is off: rattling dice, a cup on wood, a count tick, a verdict. */
  var actx = null;
  function tone(spec) {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { return; }
      actx = actx || new AC();
      if (actx.state === 'suspended' && actx.resume) { actx.resume(); }
      var now = actx.currentTime + 0.01;
      for (var i = 0; i < spec.length; i++) {
        var s = spec[i], o = actx.createOscillator(), g = actx.createGain(), t0 = now + s[2], t1 = t0 + s[3];
        o.type = s[0];
        o.frequency.setValueAtTime(s[1], t0);
        if (s[5]) { o.frequency.linearRampToValueAtTime(s[5], t1); }
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(s[4] || 0.06, t0 + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t1);
        o.connect(g); g.connect(actx.destination);
        o.start(t0); o.stop(t1 + 0.05);
      }
    } catch (e) { /* sound must never break the game */ }
  }
  function rattle() {
    var out = [], r = TV.rng('rattle' + Math.floor(Date.now() / 1000));
    for (var i = 0; i < 16; i++) { out.push(['square', 900 + r() * 1600, i * 0.09 + r() * 0.04, 0.025, 0.028]); }
    return out;
  }
  A.cue = function (name) {
    if (!TV.sound()) { return; }
    var C = {
      rattle: rattle(),
      thud: [['sine', 140, 0, 0.18, 0.09, 70], ['triangle', 90, 0.02, 0.2, 0.05]],
      lift: [['triangle', 330, 0, 0.12, 0.04, 520]],
      bid: [['triangle', 587, 0, 0.09, 0.05], ['triangle', 784, 0.07, 0.14, 0.05]],
      call: [['sawtooth', 220, 0, 0.16, 0.05], ['sawtooth', 165, 0.14, 0.3, 0.05]],
      tick: [['square', 1320, 0, 0.04, 0.035]],
      joker: [['triangle', 1568, 0, 0.08, 0.04], ['triangle', 2093, 0.05, 0.1, 0.03]],
      right: [['triangle', 523, 0, 0.2], ['triangle', 659, 0.12, 0.2], ['triangle', 784, 0.24, 0.45]],
      wrong: [['sawtooth', 196, 0, 0.3, 0.05], ['sawtooth', 147, 0.22, 0.5, 0.05]],
      lose: [['sine', 392, 0, 0.12, 0.06, 196], ['sine', 180, 0.12, 0.3, 0.05, 90]],
      gain: [['triangle', 660, 0, 0.12], ['triangle', 990, 0.1, 0.22]],
      win: [['triangle', 523, 0, 0.25], ['triangle', 659, 0.18, 0.25], ['triangle', 784, 0.36, 0.25], ['triangle', 1047, 0.54, 0.8]],
      turn: [['sine', 880, 0, 0.12, 0.04]]
    };
    var spec = C[name];
    if (!spec) { TV.sfx(name); return; }
    tone(spec);
  };

  /* ---------------------------------------------------------------- scene
     One layer behind every screen: a wooden tavern wall, two lanterns that flicker softly, a dark vignette. */
  var scene = null;
  A.look = function (opts) {
    var stage = document.querySelector('.tv-stage');
    if (!scene) {
      scene = el('div', 'pr-scene');
      scene.setAttribute('aria-hidden', 'true');
      el('div', 'pr-wall', null, scene);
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
