/* «Крестики-нолики Ultimate» / Ultimate Tic-Tac-Toe — app state, settings, the pictures as one style sheet, the desk
   with the notebook behind every screen, sounds and the menu screens: home, how to play, settings, hub address, game
   rules. The game itself (both sides, the room with phones, the board) is in play.js. */
var Ut = (function () {
  'use strict';
  var T = Ttt, el = TV.el, A = {};
  A.GAME = 'ultimate';
  A.VERSION = '1.1.0';
  T.setLang(LANG);

  /* -------------------------------------------------------------- settings */
  A.TIMERS = [0, 15, 30, 60];
  A.KINDS = ['phone', 'remote', 'easy', 'medium', 'hard'];
  /* the games: ultimate 9 × 9, classic 3 × 3, infinite 3 × 3 (at most 3 marks each, the oldest vanishes), ultimate
     with the infinite rule in every small board */
  A.MODES = ['ultimate', 'classic', 'infinite', 'uinfinite'];
  A.modeBase = function (m) { return m === 'classic' || m === 'infinite' ? 'classic' : 'ultimate'; };
  A.modeInf = function (m) { return m === 'infinite' || m === 'uinfinite'; };
  A.DEFAULTS = { mode: 'ultimate', hints: true, open: false, timer: 0, X: 'phone', O: 'phone' };
  A.cfg = null;
  A.loadCfg = function () {
    var c = TV.store.get('cfg', null) || {}, k;
    A.cfg = {};
    for (k in A.DEFAULTS) { if (A.DEFAULTS.hasOwnProperty(k)) { A.cfg[k] = c.hasOwnProperty(k) ? c[k] : A.DEFAULTS[k]; } }
    var C = A.cfg;
    if (A.MODES.indexOf(C.mode) < 0) { C.mode = 'ultimate'; }
    if (A.TIMERS.indexOf(+C.timer) < 0) { C.timer = 0; }
    C.timer = +C.timer; C.hints = !!C.hints; C.open = !!C.open;
    if (A.KINDS.indexOf(C.X) < 0) { C.X = 'phone'; }
    if (A.KINDS.indexOf(C.O) < 0) { C.O = 'phone'; }
  };
  A.saveCfg = function () { TV.store.set('cfg', A.cfg); };
  A.cycle = function (list, v) { var i = list.indexOf(v); return list[(i + 1) % list.length]; };
  A.title = function () { return L('Крестики-нолики Ultimate', 'Ultimate Tic-Tac-Toe'); };
  A.isAi = function (k) { return k === 'easy' || k === 'medium' || k === 'hard'; };
  /* what a side is, in words: «Телефон», «Пульт», «Компьютер · сложный» */
  A.kindName = function (k, short) {
    if (k === 'phone') { return L('Телефон', 'Phone'); }
    if (k === 'remote') { return L('Пульт', 'Remote'); }
    return (short ? L('Комп. · ', 'CPU · ') : L('Компьютер · ', 'Computer · ')) + T.levelName(k);
  };
  /* the next kind for a seat; without the hub there are no phones */
  A.nextKind = function (k, hubOk) {
    var n = A.cycle(A.KINDS, k);
    if (n === 'phone' && hubOk === false) { n = A.cycle(A.KINDS, n); }
    return n;
  };

  A.ROWS = ['mode', 'hints', 'open', 'timer'];
  A.rowLabel = function (k) {
    return { mode: L('Игра', 'Game'), hints: L('Подсказка: куда можно ходить', 'Hint: where you may play'),
             open: L('Сыгранные поля тоже можно выбирать', 'Won boards stay playable'), timer: L('Время на ход', 'Time per move') }[k];
  };
  A.modeName = function (m) {
    return { classic: L('Классика 3×3', 'Classic 3×3'), infinite: L('Бесконечные 3×3', 'Infinite 3×3'), uinfinite: L('Ultimate бесконечные', 'Ultimate infinite') }[m] || L('Ultimate 9×9', 'Ultimate 9×9');
  };
  /* the name of a game in progress (its engine state) */
  A.gameName = function (E) { return A.modeName(E.inf ? (E.mode === 'classic' ? 'infinite' : 'uinfinite') : E.mode); };
  A.rowValue = function (k) {
    var C = A.cfg, on = L('вкл', 'on'), off = L('выкл', 'off');
    if (k === 'mode') { return A.modeName(C.mode); }
    if (k === 'timer') { return C.timer ? C.timer + L(' с', ' s') : L('без таймера', 'no timer'); }
    if (k === 'open' && C.mode !== 'ultimate') { return (C.open ? on : off) + L(' · не действует', ' · not used'); }
    return C[k] ? on : off;
  };
  A.rowNext = function (k) {
    var C = A.cfg;
    if (k === 'timer') { C.timer = A.cycle(A.TIMERS, C.timer); }
    else if (k === 'mode') { C.mode = A.cycle(A.MODES, C.mode); }
    else if (k === 'X' || k === 'O') { C[k] = A.nextKind(C[k], A.hub.ok); }
    else { C[k] = !C[k]; }
    A.saveCfg();
  };
  A.rowHelp = function (k) {
    return {
      mode: L('Ultimate — девять маленьких полей в одном большом: твой ход решает, в каком поле пойдёт соперник. Классика 3×3 — обычные крестики-нолики. Бесконечные 3×3 — у каждого не больше трёх знаков: ставишь четвёртый — твой самый старый исчезает (он мигает заранее). Ultimate бесконечные — то же правило в каждом маленьком поле.',
              'Ultimate: nine small boards inside one big board, and your move decides where the other player goes next. Classic 3×3 is the ordinary game. Infinite 3×3: at most three marks each — place a fourth and your oldest vanishes (it blinks beforehand). Ultimate infinite: the same rule in every small board.'),
      hints: L('Поля, где можно ходить, подсвечены всегда. С подсказкой ещё и свободные клетки отмечены точками, а выбранная клетка показывает, куда после неё пойдёт соперник. Для новичков.',
               'The boards you may play in are always lit. With the hint the free cells there are dotted too, and the cell you pick shows where the other player will be sent. For beginners.'),
      open: L('Только для Ultimate 9×9. Обычно выигранное поле закрыто: если тебя отправили туда, ходи в любое открытое. С этим правилом в выигранное поле можно ходить, пока в нём есть клетки (оно остаётся за тем, кто выиграл), и туда можно отправить. Свободный ход — только когда поле заполнено.',
              'Ultimate 9×9 only. Normally a won board is closed: sent there, you may play in any open board. With this rule a won board stays playable while it has free cells (it stays with whoever won it), and players can be sent there. Only a full board gives a free move.'),
      timer: L('Сколько секунд на ход. Кто не успел — за него ходит телевизор, в случайную клетку. Компьютер таймера не ждёт. Без таймера игра ждёт.', 'How many seconds a move may take. If time runs out, the TV moves for the player, into a random cell. The computer doesn\'t use the timer. With no timer the game waits.')
    }[k];
  };
  /* short labels for the host's phone */
  A.rowShort = function (k) {
    var C = A.cfg, on = L('вкл', 'on'), off = L('выкл', 'off');
    return {
      mode: L('Игра: ', 'Game: ') + A.modeName(C.mode), hints: L('Подсказка: ', 'Hint: ') + (C.hints ? on : off),
      open: L('Сыгранные поля: ', 'Won boards playable: ') + (C.open ? on : off), timer: L('Таймер: ', 'Timer: ') + (C.timer ? C.timer + L(' с', ' s') : L('нет', 'off')),
      X: L('Крестики: ', 'X: ') + A.kindName(C.X, true), O: L('Нолики: ', 'O: ') + A.kindName(C.O, true)
    }[k];
  };
  A.optsSummary = function () {
    var C = A.cfg, on = [A.modeName(C.mode)];
    if (C.hints) { on.push(L('с подсказкой', 'with hints')); }
    if (C.open && C.mode === 'ultimate') { on.push(L('сыгранные поля открыты', 'won boards playable')); }
    on.push(C.timer ? L('ход ', 'move ') + C.timer + L(' с', ' s') : L('без таймера', 'no timer'));
    return on.join(' · ');
  };

  /* ---------------------------------------------------------------- pictures
     ut-ax0…2 crosses, ut-ao0…2 noughts, ut-abx / ut-abo the big marks, ut-aring the last move, ut-agrid / ut-agrid3
     the big board's lines, ut-asmall a small board's lines, ut-alogo the title picture (built once) */
  var artCss = false;
  A.art = function () {
    if (artCss) { return; }
    artCss = true;
    var r = [], k, U = UtArt;
    function rule(cls, s) { r.push('.' + cls + '{background-image:url("' + U.uri(s) + '")}'); }
    for (k = 0; k < 3; k++) { rule('ut-ax' + k, U.x(k)); rule('ut-ao' + k, U.o(k)); }
    rule('ut-abx', U.bigX()); rule('ut-abo', U.bigO()); rule('ut-aring', U.ring());
    rule('ut-agrid', U.grid(9)); rule('ut-agrid3', U.grid(3)); rule('ut-asmall', U.small()); rule('ut-alogo', U.logo());
    var st = document.createElement('style');
    st.textContent = r.join('\n');
    document.head.appendChild(st);
  };
  /* a mark as a small picture (X / O), e.g. on a player's plate */
  A.markEl = function (m, cls, parent) {
    A.art();
    return el('span', 'ut-mk ' + (m === 'X' ? 'ut-ax1' : 'ut-ao1') + (cls ? ' ' + cls : ''), null, parent);
  };

  /* ---------------------------------------------------------------- sounds
     Synthesised cues; silent when the kit sound is off: a pencil scratch for a move, a chime for a won board, a
     chord for the winner, a soft knock for a new turn, a tick for the last 5 s of the timer, a rub-out for undo. */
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
      var t = c.currentTime + 0.01;
      for (var i = 0; i < spec.length; i++) {
        var s = spec[i], o = c.createOscillator(), g = c.createGain(), t0 = t + s[2], t1 = t0 + s[3];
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
  function noise(spec) {
    try {
      var c = ctx();
      if (!c) { return; }
      if (!noiseBuf) {
        noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
        var d = noiseBuf.getChannelData(0), r = TV.rng('ut-noise');
        for (var k = 0; k < d.length; k++) { d[k] = r() * 2 - 1; }
      }
      var t = c.currentTime + 0.01;
      for (var i = 0; i < spec.length; i++) {
        var s = spec[i], src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t0 = t + s[2], t1 = t0 + s[3];
        src.buffer = noiseBuf;
        f.type = s[0]; f.frequency.setValueAtTime(s[1], t0);
        if (s[5]) { f.frequency.exponentialRampToValueAtTime(s[5], t1); }
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(s[4] || 0.2, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t1);
        src.connect(f); f.connect(g); g.connect(c.destination);
        src.start(t0, Math.random() * 0.5); src.stop(t1 + 0.05);
      }
    } catch (e) { /* ignore */ }
  }
  A.cue = function (name) {
    if (!TV.sound()) { return; }
    var Tn = {
      knock: [['triangle', 660, 0, 0.09, 0.04], ['triangle', 880, 0.08, 0.12, 0.03]],
      board: [['sine', 784, 0, 0.3, 0.05], ['sine', 988, 0.09, 0.3, 0.05], ['sine', 1319, 0.18, 0.45, 0.04]],
      win: [['triangle', 523, 0, 0.25], ['triangle', 659, 0.16, 0.25], ['triangle', 784, 0.32, 0.25], ['triangle', 1047, 0.48, 0.9], ['sine', 1319, 0.48, 0.9, 0.03]],
      draw: [['triangle', 523, 0, 0.3, 0.05], ['triangle', 494, 0.22, 0.45, 0.05]],
      tick: [['square', 1200, 0, 0.04, 0.03]],
      start: [['triangle', 392, 0, 0.14, 0.05], ['triangle', 523, 0.12, 0.14, 0.05], ['triangle', 659, 0.24, 0.3, 0.05]]
    };
    var N = { scratch: [['bandpass', 3200, 0, 0.16, 0.22, 1800], ['highpass', 5200, 0.03, 0.1, 0.08]], rub: [['bandpass', 900, 0, 0.35, 0.25, 1500], ['bandpass', 1100, 0.18, 0.3, 0.2, 700]] };
    if (N[name]) { noise(N[name]); return; }
    if (Tn[name]) { tone(Tn[name]); return; }
    TV.sfx(name);
  };

  /* ---------------------------------------------------------------- scene
     One layer behind every screen, painted once: a walnut desk under a warm lamp, and in the menus a notebook page
     with a few marks on it. Nothing in it ever moves (at any graphics level). */
  var scene = null;
  A.look = function (opts) {
    var stage = document.querySelector('.tv-stage');
    if (!scene) {
      scene = el('div', 'ut-scene');
      scene.setAttribute('aria-hidden', 'true');
      el('div', 'ut-desk', null, scene);
      el('div', 'ut-lamp', null, scene);
      var pg = el('div', 'ut-sheet', null, scene);
      el('div', 'ut-sheet-holes', null, pg);
      A.art();
      el('div', 'ut-sheet-logo ut-alogo', null, pg);
      el('div', 'ut-pencil', null, scene);
      stage.insertBefore(scene, stage.firstChild);
    }
    var b = document.body.classList;
    b.add('look-ultimate');
    b.toggle('ut-hero', !!(opts && opts.hero));
    b.toggle('ut-play', !!(opts && opts.play));
    if (!(opts && opts.play)) { Gfx.scene('menus'); }
  };

  /* the Graphics row (kit gfx.js): the mode, and in auto the level it is at now */
  A.gfxLabel = function () {
    var n = { high: L('высокая', 'high'), low: L('низкая', 'low'), min: L('минимум', 'minimum') };
    return Gfx.mode() === 'auto' ? L('авто · ', 'auto · ') + n[Gfx.level()] : n[Gfx.mode()];
  };

  /* ---------------------------------------------------------------- widgets */
  A.optionRow = function (label, onPick, id) {
    var b = el('div', 'tv-btn tv-btn--wide tv-btn--left ut-opt');
    b.setAttribute('data-focus', '');
    if (id) { b.setAttribute('data-id', id); }
    el('span', 'ut-opt-label', label, b);
    b.note = el('span', 'tv-btn-note', '', b);
    b.addEventListener('click', function () { onPick(b); });
    return b;
  };
  A.disable = function (node, off) {
    node.classList.toggle('is-disabled', !!off);
    if (off) { node.setAttribute('data-disabled', ''); } else { node.removeAttribute('data-disabled'); }
  };
  A.wordmark = function (parent) {
    var w = el('div', 'ut-wordmark', null, parent);
    var row = el('div', 'ut-wm-row', null, w);
    A.markEl('X', 'ut-wm-x', row);
    el('div', 'ut-wm-l1', L('Крестики-нолики', 'Tic-Tac-Toe'), row);
    A.markEl('O', 'ut-wm-o', row);
    el('div', 'ut-wm-l2', 'ULTIMATE', w);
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
        L('Большое поле 3 на 3, и в каждой его клетке — маленькое поле 3 на 3. Играют крестики и нолики, по очереди.', 'A big 3 by 3 board, and in each of its squares a small 3 by 3 board. X and O take turns.'),
        L('Выиграл маленькое поле (три в ряд в нём) — оно твоё: на нём появляется большой крестик или нолик.', 'Win a small board (three in a row inside it) and it is yours: a big X or O covers it.'),
        L('Кто первым соберёт три своих маленьких поля в ряд — по горизонтали, вертикали или диагонали, — тот выиграл.', 'Whoever first gets three of their small boards in a row — across, down or diagonally — wins.')] },
      { id: 'send', t: L('Куда ходить', 'Where to play'), p: [
        L('Главное правило: клетка, куда ты пошёл, отправляет соперника в поле на том же месте большого поля. Пошёл в правую верхнюю клетку маленького поля — соперник ходит в правом верхнем поле.', 'The key rule: the cell you play sends the other player to the board in the same place of the big board. Play the top right cell of a small board, and they must play in the top right board.'),
        L('Поле, куда можно ходить, подсвечено жёлтым маркером — на телевизоре и на телефоне.', 'The board you may play in is lit with a yellow highlighter, on the TV and on the phone.'),
        L('Если тебя отправили в поле, которое уже выиграно или заполнено, — ходи в любое открытое поле: подсвечены все.', 'If you are sent to a board that is already won or full, play in any open board: they are all lit.'),
        L('В правилах партии можно разрешить ходить и в выигранные поля, пока в них есть клетки.', 'The game rules can let players use won boards too, while they have free cells.')] },
      { id: 'draw', t: L('Ничья', 'A draw'), p: [
        L('Маленькое поле, заполненное без трёх в ряд, — ничейное: оно ничьё и закрыто.', 'A small board filled with no three in a row is drawn: it belongs to nobody and is closed.'),
        L('Если ходить больше некуда, а три поля в ряд никто не собрал, — партия вничью.', 'If there is nowhere left to play and nobody has three boards in a row, the game is a draw.')] },
      { id: 'infinite', t: L('Бесконечные', 'Infinite'), p: [
        L('У каждого не больше трёх знаков. Ставишь четвёртый — твой самый старый знак исчезает, и в линию он уже не идёт. Тот, что исчезнет с твоим ходом, мигает и бледнеет заранее — на телевизоре и на телефоне.', 'Each side keeps at most three marks. Place a fourth and your oldest mark vanishes, so it no longer counts for a line. The one that goes with your move blinks and fades beforehand, on the TV and on the phone.'),
        L('Поле никогда не заполняется, поэтому ничьей по заполнению нет. Чтобы партия не шла вечно: позиция, повторившаяся трижды, — ничья; после 60 ходов — ничья.', 'The board never fills, so there is no draw by a full board. So that a game never goes on for ever: a position seen for the third time is a draw, and so is move 60.'),
        L('Ultimate бесконечные: то же правило в каждом маленьком поле (по три знака каждого в поле), правило отправки — как в Ultimate. Выигранное поле закрыто. После 200 ходов побеждает тот, у кого больше полей.', 'Ultimate infinite: the same rule in every small board (three marks each per board), and the sending rule of Ultimate. A won board is closed. At move 200 the side with more boards wins.')] },
      { id: 'classic', t: L('Классика 3×3', 'Classic 3×3'), p: [
        L('Обычные крестики-нолики на одном поле — для детей и для разминки. Включается в правилах партии («Игра»), там же — бесконечные.', 'Ordinary tic-tac-toe on one board, for children and a warm-up. Switch it on in the game rules (“Game”), where the infinite games are too.'),
        L('Сложный компьютер в классике не проигрывает никогда: попробуйте добиться ничьей.', 'The hard computer never loses the classic game: try to get a draw.')] },
      { id: 'players', t: L('Игроки', 'Players'), p: [
        L('За крестики и за нолики может играть телефон, пульт или компьютер (лёгкий, средний, сложный). Выбор — в комнате ожидания: нажми OK на стороне.', 'X and O can each be a phone, the remote or the computer (easy, medium, hard). Choose in the lobby: press OK on a side.'),
        L('Двое с телефонами, один с пультом против компьютера или двое за одним пультом — как удобнее. Телефоны заходят по QR-коду; лишние телефоны смотрят и шлют реакции.', 'Two phones, one person on the remote against the computer, or two people sharing the remote — as you like. Phones join by the QR code; extra phones watch and send reactions.'),
        L('Первыми ходят крестики. В реванше первым ходит другой.', 'X moves first. In a rematch the other side moves first.')] },
      { id: 'phone', t: L('Телефон и пульт', 'Phone and remote'), p: [
        L('На телефоне нажми клетку — она выделится, нажми ещё раз или «Поставить». Нажимать можно только в подсвеченных полях.', 'On the phone, tap a cell to pick it, then tap it again or press “Place”. Only cells in the lit boards can be played.'),
        L('Пультом: стрелки двигают рамку по клеткам, OK ставит знак. Вниз с нижнего ряда — к кнопкам.', 'With the remote: the arrows move the frame from cell to cell, OK places the mark. Down from the bottom row goes to the buttons.'),
        L('«Отменить ход» — если соперник согласен (оба нажимают «отменить»). Против компьютера — сразу.', '“Undo” works when the other player agrees (both press undo). Against the computer — at once.'),
        L('«Назад» во время партии — пауза и меню.', '“Back” during a game pauses and opens the menu.')] }
    ];
  };

  /* ------------------------------------------------------------------ home */
  TV.screen('home', {
    render: function (root) {
      root.classList.add('ut-home-screen');
      var ui = TV.layout(root, { title: A.title(), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('открыть', 'open')], [L('Назад', 'Back'), L('выход', 'exit')]] });
      ui.right.appendChild(langButton('tv-btn--small ut-lang'));
      this.chipHub = el('div', 'tv-chip ut-hubchip', L('Хаб: проверяем…', 'Hub: checking…'), ui.right);
      var home = el('div', 'ut-home', null, ui.body);
      var left = el('div', 'ut-home-left', null, home);
      el('div', 'tv-eyebrow', L('Крестики против ноликов · на двоих', 'X against O · for two'), left);
      A.wordmark(left);
      el('p', 'tv-lead ut-home-lead', L('Девять полей в одном. Каждый ход отправляет соперника в другое поле — думай на ход вперёд. Играйте с телефонов, с пульта или против компьютера.',
        'Nine boards in one. Every move sends the other player to another board, so think a move ahead. Play from phones, on the remote or against the computer.'), left);
      this.stats = el('div', 'tv-chips ut-home-stats', null, left);
      var menu = el('div', 'ut-home-menu tv-stagger', null, home);
      var play = el('div', 'tv-tile ut-play-tile tv-anim-rise', null, menu);
      play.setAttribute('data-focus', ''); play.setAttribute('data-id', 'play'); play.setAttribute('data-action', 'play'); play.setAttribute('data-autofocus', '');
      var art = el('div', 'ut-play-art', null, play);
      A.markEl('X', 'ut-play-x', art); A.markEl('O', 'ut-play-o', art);
      var tx = el('div', 'ut-play-text', null, play);
      el('div', 'tv-tile-title', L('Играть', 'Play'), tx);
      this.playSub = el('div', 'tv-tile-sub', '', tx);
      var row = el('div', 'ut-home-row', null, menu);
      row.appendChild(this.small('?', L('Как играть', 'How to play'), L('Правило хода, ничья', 'Where to play, draws'), 'howto'));
      row.appendChild(this.small('≡', L('Настройки', 'Settings'), L('Звук, хаб, графика', 'Sound, hub, graphics'), 'settings'));
      this.play = play;
      this.paint();
    },
    small: function (mark, title, sub, id) {
      var t = el('div', 'tv-tile tv-tile--row ut-small tv-anim-rise', [el('div', 'tv-tile-mark', mark), el('div', 'ut-small-text', [el('div', 'tv-tile-title', title), el('div', 'tv-tile-sub', sub)])]);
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
      this.chipHub.className = 'tv-chip ut-hubchip' + (hub.ok ? ' is-ok' : (hub.ok === false ? ' is-down' : ''));
      this.chipHub.textContent = hub.ok ? L('Хаб на связи', 'Hub online') : (hub.ok === false ? L('Хаб недоступен · играем с пульта', 'No hub · remote play') : L('Хаб: проверяем…', 'Hub: checking…'));
      if (saved) { this.playSub.textContent = L('Продолжить партию', 'Continue the game') + (saved.code ? L(' · код ', ' · code ') + saved.code : ''); }
      else if (hub.ok === false) { this.playSub.textContent = L('С пульта или против компьютера (телефонам нужен хаб)', 'On the remote or against the computer (phones need the hub)'); }
      else { this.playSub.textContent = L('С телефонов, с пульта или против компьютера', 'From phones, the remote or against the computer'); }
      TV.clear(this.stats);
      if (st.games) {
        el('div', 'tv-chip', [L('Партий', 'Games'), el('b', '', String(st.games))], this.stats);
        el('div', 'tv-chip', [L('Ходов', 'Moves'), el('b', '', String(st.moves || 0))], this.stats);
        el('div', 'tv-chip', [L('Полей выиграно', 'Boards won'), el('b', '', String(st.boards || 0))], this.stats);
      } else {
        el('div', 'tv-chip', [L('Игроков', 'Players'), el('b', '', '2')], this.stats);
        el('div', 'tv-chip', [L('Полей', 'Boards'), el('b', '', '9 × 9')], this.stats);
        el('div', 'tv-chip', [L('Компьютер', 'Computer'), el('b', '', L('3 уровня', '3 levels'))], this.stats);
      }
    },
    actions: {
      play: function () { TV.go('lobby'); },
      howto: function () { TV.go('howto'); },
      settings: function () { TV.go('settings'); }
    }
  });

  /* ------------------------------------------------------------ how to play */
  TV.screen('howto', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { title: A.title(), sub: L('Как играть', 'How to play'), hints: [['▲ ▼', L('раздел', 'section')], [L('Назад', 'Back'), L('назад', 'back')]] });
      var wrap = el('div', 'ut-howto', null, ui.body);
      var list = el('div', 'ut-howto-list', null, wrap);
      this.page = el('div', 'ut-panel ut-howto-page tv-scroll', null, wrap);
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
      el('div', 'tv-h2 ut-howto-title', s.t, this.page);
      var text = el('div', 'ut-howto-text', null, this.page);
      for (var i = 0; i < s.p.length; i++) { el('p', 'ut-howto-p', s.p[i], text); }
      if (id === 'send') { this.example(el('div', 'ut-howto-ex', null, this.page)); }
      this.page.scrollTop = 0;
    },
    /* the rule of the move on a small picture: X plays the top right cell of the centre board, O is sent to the top
       right board */
    example: function (box) {
      A.art();
      var b = el('div', 'ut-exboard ut-agrid', null, box);
      for (var k = 0; k < 9; k++) {
        var sb = el('div', 'ut-exsmall ut-asmall' + (k === 2 ? ' is-lit' : ''), null, b);
        if (k === 4) { var c = el('i', 'ut-excell ut-ax0', null, sb); c.style.left = '66.6%'; c.style.top = '0'; el('i', 'ut-exring ut-aring', null, sb).style.cssText = 'left:66.6%;top:0'; }
      }
      el('div', 'ut-excap', L('Крестик в правой верхней клетке → нолик ходит в правом верхнем поле', 'X in the top right cell → O plays in the top right board'), box);
    },
    onShow: function () { A.look(); }
  });

  /* --------------------------------------------------------------- settings */
  TV.screen('settings', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { title: A.title(), sub: L('Настройки', 'Settings'), hints: [['▲ ▼', L('выбор', 'select')], ['OK', L('изменить', 'change')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var wrap = el('div', 'ut-settings', null, ui.body);
      var list = el('div', 'ut-settings-list', null, wrap);
      var side = el('div', 'ut-panel ut-settings-side', null, wrap);
      this.rows = {
        lang: A.optionRow('Language / Язык', function () { setLang(LANG === 'en' ? 'ru' : 'en'); }, 'lang-row'),
        sound: A.optionRow(L('Звук', 'Sound'), function () { TV.sound(!TV.sound()); self.paint(); }, 'sound'),
        gfx: A.optionRow(L('Графика', 'Graphics'), function () { Gfx.setMode(A.cycle(Gfx.MODES, Gfx.mode())); self.paint(); }, 'gfx'),
        game: A.optionRow(L('Правила партии', 'Game rules'), function () { TV.go('options'); }, 'game'),
        hub: A.optionRow(L('Хаб', 'Hub'), function () { self.rows.hub.note.textContent = L('проверяем…', 'checking…'); A.checkHub(function () { if (TV.current().name === 'settings') { self.paint(); } }); }, 'hub'),
        addr: A.optionRow(L('Адрес хаба', 'Hub address'), function () { TV.go('hubaddr'); }, 'addr'),
        stats: A.optionRow(L('Сбросить статистику', 'Reset statistics'), function () {
          TV.dialog({ title: L('Сбросить статистику?', 'Reset statistics?'), text: L('Счёт партий, ходов и полей обнулится.', 'The counts of games, moves and boards will be set to zero.'),
                      buttons: [{ label: L('Нет', 'No'), primary: true }, { label: L('Сбросить', 'Reset'), onPick: function () { TV.store.remove('stats'); self.paint(); TV.toast(L('Статистика сброшена', 'Statistics reset')); } }] });
        }, 'stats')
      };
      this.rows.lang.setAttribute('data-autofocus', '');
      for (var k in this.rows) { if (this.rows.hasOwnProperty(k)) { list.appendChild(this.rows[k]); } }
      el('div', 'tv-eyebrow', L('Счёт', 'Statistics'), side);
      this.statEl = el('p', 'ut-side-text', '', side);
      el('p', 'ut-side-note', L('Графика «авто» сама становится проще, если кадры идут медленно. Счётчик кадров — 0 0 0 на пульте.',
                                'Auto graphics gets simpler by itself when frames come slowly. Frame counter: 0 0 0 on the remote.'), side);
      el('div', 'tv-eyebrow tv-mt-2', L('Телефоны', 'Phones'), side);
      el('p', 'ut-side-text', L('Игроки сканируют QR-код в комнате ожидания. Без хаба можно играть с пульта и против компьютера.', 'Players scan the QR code in the lobby. Without the hub you can play on the remote and against the computer.'), side);
      this.paint();
    },
    onShow: function () { A.look(); this.paint(); },
    paint: function () {
      var r = this.rows, st = TV.store.get('stats', {}) || {};
      r.lang.note.textContent = LANG === 'en' ? 'English' : 'Русский';
      r.sound.note.textContent = TV.sound() ? L('включён', 'on') : L('выключен', 'off');
      r.gfx.note.textContent = A.gfxLabel();
      r.game.note.textContent = A.modeName(A.cfg.mode);
      r.hub.note.textContent = A.hub.ok ? L('на связи', 'online') : (A.hub.ok === false ? L('не отвечает', 'not responding') : L('не проверен', 'not checked'));
      r.addr.note.textContent = A.hubHost();
      r.stats.note.textContent = st.games ? String(st.games) : L('пусто', 'empty');
      this.statEl.textContent = L('Партий: ', 'Games: ') + (st.games || 0) + L(' · ходов: ', ' · moves: ') + (st.moves || 0) +
        L(' · полей выиграно: ', ' · boards won: ') + (st.boards || 0) + L(' · побед над компьютером: ', ' · wins against the computer: ') + (st.beatAi || 0) + '.';
    }
  });

  /* ------------------------------------------------------------ hub address */
  /* «Default»: the hub this build starts with (party.js: the page's PARTY_URL, the build's default hub or its own
     default), i.e. the address without what the player saved */
  var DEFAULT_HUB = (function () {
    var kept = null, d;
    try { kept = window.localStorage.getItem('PARTY_URL'); if (kept) { window.localStorage.removeItem('PARTY_URL'); } } catch (e) { kept = null; }
    d = String(Party.url()).replace(/^https?:\/\//, '');
    try { if (kept) { window.localStorage.setItem('PARTY_URL', kept); } } catch (e2) { /* ignore */ }
    return d;
  })();
  A.defaultHub = function () { return DEFAULT_HUB; };
  TV.screen('hubaddr', {
    render: function (root) {
      var self = this;
      this.value = A.hubHost();
      var ui = TV.layout(root, { title: A.title(), sub: L('Адрес хаба', 'Hub address'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], ['0–9', L('цифры', 'digits')], [L('Назад', 'Back'), L('отмена', 'cancel')]] });
      var wrap = el('div', 'ut-addr', null, ui.body);
      var left = el('div', 'ut-addr-left', null, wrap);
      el('div', 'tv-eyebrow', L('Адрес сервера игр', 'Game server address'), left);
      this.display = el('div', 'ut-addr-display', '', left);
      el('p', 'tv-text tv-dim tv-mt-2', L('IP-адрес и порт сервера в домашней сети, например 192.168.1.10:8787. Этот же адрес открывают телефоны.', 'The server\'s IP address and port on your home network, e.g. 192.168.1.10:8787. Phones open the same address.'), left);
      var row = el('div', 'tv-row tv-mt-3', null, left);
      row.appendChild(TV.button(L('Сохранить', 'Save'), function () { self.save(); }, 'tv-btn--primary', { id: 'save' }));
      row.appendChild(TV.button(L('По умолчанию', 'Default'), function () { self.value = DEFAULT_HUB; self.paint(); }, '', { id: 'def' }));
      var pad = el('div', 'ut-addr-pad', null, wrap);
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
      var wrap = el('div', 'ut-settings', null, ui.body);
      var list = el('div', 'ut-settings-list', null, wrap);
      this.side = el('div', 'ut-panel ut-settings-side', null, wrap);
      this.rows = {};
      A.ROWS.forEach(function (k) {
        var row = A.optionRow(A.rowLabel(k), function () { if (A.party.inGame()) { TV.sfx('bad'); TV.toast(L('Правила меняются между партиями', 'The rules change between games')); return; } A.rowNext(k); self.paint(); self.explain(k); A.party.repaint(); }, k);
        self.rows[k] = row;
        list.appendChild(row);
      });
      this.rows.mode.setAttribute('data-autofocus', '');
      this.sideTitle = el('div', 'tv-eyebrow', '', this.side);
      this.sideText = el('p', 'ut-side-text', '', this.side);
      this.note = el('p', 'ut-side-note', '', this.side);
      list.addEventListener('tv:focus', function (e) { self.explain(e.target.getAttribute('data-id')); });
      this.paint();
    },
    onShow: function () { A.look(); this.paint(); var f = TV.focused(); this.explain(f && f.getAttribute('data-id')); },
    paint: function () {
      for (var k in this.rows) { if (this.rows.hasOwnProperty(k)) { this.rows[k].note.textContent = A.rowValue(k); this.rows[k].classList.toggle('is-locked', A.party.inGame()); } }
      this.note.textContent = A.party.inGame() ? L('Идёт партия: новые правила — со следующей.', 'A game is on: new rules apply from the next one.') : '';
    },
    explain: function (k) {
      if (!k || !this.rows[k]) { k = 'mode'; }
      this.sideTitle.textContent = A.rowLabel(k);
      this.sideText.textContent = A.rowHelp(k);
    }
  });

  return A;
})();
