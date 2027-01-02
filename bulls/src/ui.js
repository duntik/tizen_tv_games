/* «Быки и коровы» / Bulls and Cows — app state, settings (the game rules), sounds, the scene (a vault room: steel,
   brass and signal lamps) and the menu screens: home, how to play, settings, hub address, game rules, the code of the
   day. The game itself (the players, the room with phones, the boards) is in play.js. */
var Bc = (function () {
  'use strict';
  var B = Bulls, el = TV.el, A = {};
  A.GAME = 'bulls';
  A.VERSION = '1.0.0';
  B.setLang(LANG);

  /* -------------------------------------------------------------- settings */
  A.MODES = ['duel', 'race', 'ai', 'solo', 'daily'];
  A.TIMERS = [0, 30, 60, 90];
  A.MAXES = [0, 10, 12];
  A.NPS = [2, 3, 4];
  A.npList = function (C) { return (C || A.cfg).mode === 'daily' ? [1, 2, 3, 4] : A.NPS; };
  A.LEVELS = ['easy', 'medium', 'hard'];
  A.KINDS = ['phone', 'remote', 'easy', 'medium', 'hard'];
  A.DEFAULTS = { mode: 'duel', kind: 'digits', len: { digits: 4, words: 5, colors: 4 }, rep: { digits: false, words: true, colors: true }, ncol: 6,
                 dict: LANG, timer: 0, max: 0, fair: 'equal', hints: true, np: 2, teams: false, level: 'medium', role: 'both',
                 seats: ['phone', 'phone', 'phone', 'phone'] };
  A.cfg = null;
  A.loadCfg = function () {
    var c = TV.store.get('cfg', null) || {}, k, D = A.DEFAULTS;
    A.cfg = {};
    for (k in D) { if (D.hasOwnProperty(k)) { A.cfg[k] = c.hasOwnProperty(k) ? c[k] : JSON.parse(JSON.stringify(D[k])); } }
    var C = A.cfg;
    if (A.MODES.indexOf(C.mode) < 0) { C.mode = 'duel'; }
    if (B.KINDS.indexOf(C.kind) < 0) { C.kind = 'digits'; }
    if (!C.len || typeof C.len !== 'object') { C.len = JSON.parse(JSON.stringify(D.len)); }
    if (!C.rep || typeof C.rep !== 'object') { C.rep = JSON.parse(JSON.stringify(D.rep)); }
    B.KINDS.forEach(function (k2) {
      if (B.LENS[k2].indexOf(+C.len[k2]) < 0) { C.len[k2] = D.len[k2]; } else { C.len[k2] = +C.len[k2]; }
      C.rep[k2] = C.rep.hasOwnProperty(k2) ? !!C.rep[k2] : D.rep[k2];
    });
    C.ncol = B.NCOLS.indexOf(+C.ncol) >= 0 ? +C.ncol : 6;
    if (C.dict !== 'ru' && C.dict !== 'en') { C.dict = LANG; }
    C.timer = A.TIMERS.indexOf(+C.timer) >= 0 ? +C.timer : 0;
    C.max = A.MAXES.indexOf(+C.max) >= 0 ? +C.max : 0;
    if (C.fair !== 'first') { C.fair = 'equal'; }
    C.hints = !!C.hints; C.teams = !!C.teams;
    C.np = [1, 2, 3, 4].indexOf(+C.np) >= 0 ? +C.np : 2;
    if (A.LEVELS.indexOf(C.level) < 0) { C.level = 'medium'; }
    if (C.role !== 'guess') { C.role = 'both'; }
    var s = C.seats instanceof Array ? C.seats.slice(0, 4) : [];
    while (s.length < 4) { s.push('phone'); }
    C.seats = s.map(function (x) { return A.KINDS.indexOf(x) >= 0 ? x : 'phone'; });
  };
  A.saveCfg = function () { TV.store.set('cfg', A.cfg); };
  A.cycle = function (list, v) { var i = list.indexOf(v); return list[(i + 1) % list.length]; };
  A.title = function () { return L('Быки и коровы', 'Bulls and Cows'); };
  A.isAi = function (k) { return k === 'easy' || k === 'medium' || k === 'hard'; };
  A.spec = function (C) {
    C = C || A.cfg;
    return B.spec({ kind: C.kind, len: C.len[C.kind], rep: C.rep[C.kind], lang: C.dict, ncol: C.ncol });
  };
  A.modeName = function (m) {
    return { duel: L('Дуэль', 'Duel'), race: L('Гонка', 'Race'), ai: L('Против компьютера', 'Against the computer'), solo: L('Тренировка', 'Practice'),
             daily: L('Задание дня', 'Code of the day') }[m] || m;
  };
  A.kindName = function (k) {
    if (k === 'phone') { return L('Телефон', 'Phone'); }
    if (k === 'remote') { return L('Пульт', 'Remote'); }
    return L('Компьютер · ', 'Computer · ') + B.levelName(k);
  };
  /* the seats a mode uses and the kinds each may be */
  A.seatCount = function (C) {
    C = C || A.cfg;
    if (C.mode === 'ai') { return 2; }
    if (C.mode === 'solo') { return 1; }
    if (C.mode === 'daily') { return C.np; }
    return Math.max(2, C.np);
  };
  A.seatKinds = function (i, C) {
    C = C || A.cfg;
    if (C.mode === 'ai') { return i === 0 ? ['phone', 'remote'] : A.LEVELS; }
    if (C.mode === 'solo' || C.mode === 'daily') { return ['phone', 'remote']; }
    return A.KINDS;
  };
  A.fixSeats = function () {
    var C = A.cfg, n = A.seatCount(C), i;
    for (i = 0; i < 4; i++) {
      var ks = A.seatKinds(i, C);
      if (C.mode === 'ai' && i === 1) { C.seats[1] = C.level; continue; }
      if (ks.indexOf(C.seats[i]) < 0) { C.seats[i] = ks[0]; }
    }
    /* at their own pace, one remote only */
    if (C.mode === 'race' || C.mode === 'daily') {
      var seen = false;
      for (i = 0; i < n; i++) { if (C.seats[i] === 'remote') { if (seen) { C.seats[i] = 'phone'; } seen = true; } }
    }
  };
  A.nextKind = function (i, hubOk) {
    var C = A.cfg, ks = A.seatKinds(i, C), k = C.seats[i];
    if (C.mode === 'ai' && i === 1) { C.level = A.cycle(A.LEVELS, C.level); C.seats[1] = C.level; return C.level; }
    for (var t = 0; t < ks.length; t++) {
      k = A.cycle(ks, k);
      if (k === 'phone' && hubOk === false) { continue; }
      if (k === 'remote' && (C.mode === 'race' || C.mode === 'daily')) {
        var other = false;
        for (var j = 0; j < A.seatCount(C); j++) { if (j !== i && C.seats[j] === 'remote') { other = true; } }
        if (other) { continue; }
      }
      break;
    }
    C.seats[i] = k;
    return k;
  };
  /* the players' colours (their boards, their lamps, the plates) */
  A.COLORS = ['#ff7a45', '#3fb5ff', '#f4c542', '#b68cff'];
  A.colorName = function (i) { return [L('оранжевый', 'orange'), L('голубой', 'blue'), L('жёлтый', 'yellow'), L('сиреневый', 'lilac')][i]; };
  A.teamName = function (t) { return t === 0 ? L('Команда A', 'Team A') : L('Команда B', 'Team B'); };

  /* the rows of the game rules (those that apply to the mode and the kind of code) */
  A.ROWS = ['mode', 'kind', 'len', 'rep', 'ncol', 'dict', 'np', 'teams', 'level', 'role', 'timer', 'max', 'fair', 'hints'];
  A.rowsFor = function (C) {
    C = C || A.cfg;
    return A.ROWS.filter(function (k) {
      if (k === 'ncol') { return C.kind === 'colors'; }
      if (k === 'dict') { return C.kind === 'words'; }
      if (C.mode === 'daily' && (k === 'kind' || k === 'len' || k === 'rep' || k === 'ncol' || k === 'dict' || k === 'max')) { return k === 'kind'; }
      if (k === 'np') { return C.mode === 'duel' || C.mode === 'race' || C.mode === 'daily'; }
      if (k === 'teams') { return (C.mode === 'duel' || C.mode === 'race') && C.np === 4; }
      if (k === 'level' || k === 'role') { return C.mode === 'ai'; }
      if (k === 'timer') { return C.mode === 'duel' || (C.mode === 'ai' && C.role === 'both'); }
      if (k === 'fair') { return C.mode === 'duel' || (C.mode === 'ai' && C.role === 'both'); }
      return true;
    });
  };
  A.rowLabel = function (k) {
    return { mode: L('Режим', 'Mode'), kind: L('Код', 'Code'), len: L('Длина', 'Length'), rep: A.cfg.kind === 'words' ? L('Буквы', 'Letters') : L('Повторы', 'Repeats'),
             ncol: L('Цветов', 'Colours'), dict: L('Язык слов', 'Word language'), np: L('Игроков', 'Players'), teams: L('Команды 2 на 2', 'Teams of two'),
             level: L('Компьютер', 'Computer'), role: L('Компьютер', 'The computer'), timer: L('Время на ход', 'Time per guess'), max: L('Попыток', 'Guesses'),
             fair: L('Кто первый отгадал', 'First to crack'), hints: L('Подсказка', 'Hint') }[k];
  };
  A.dictName = function (d) { return d === 'en' ? 'English' : 'Русский'; };
  A.rowValue = function (k) {
    var C = A.cfg, on = L('вкл', 'on'), off = L('выкл', 'off');
    if (k === 'mode') { return A.modeName(C.mode); }
    if (k === 'kind') { return B.kindName(C.kind); }
    if (k === 'len') { return B.unitName(A.spec()); }
    if (k === 'rep') { return C.kind === 'words' ? (C.rep.words ? L('любые', 'any') : L('все разные', 'all different')) : (C.rep[C.kind] ? L('разрешены', 'allowed') : L('нет', 'no')); }
    if (k === 'ncol') { return String(C.ncol); }
    if (k === 'dict') { return A.dictName(C.dict); }
    if (k === 'np') { return String(A.seatCount(C)); }
    if (k === 'teams') { return C.teams ? on : off; }
    if (k === 'level') { return B.levelName(C.level); }
    if (k === 'role') { return C.role === 'guess' ? L('только отгадывает', 'only guesses') : L('загадывает и отгадывает', 'sets and guesses'); }
    if (k === 'timer') { return C.timer ? C.timer + L(' с', ' s') : L('без таймера', 'no timer'); }
    if (k === 'max') { return C.max ? String(C.max) : L('без ограничения', 'no limit'); }
    if (k === 'fair') { return C.fair === 'first' ? L('сразу побеждает', 'wins at once') : L('соперник доходит круг', 'the round is finished'); }
    return C[k] ? on : off;
  };
  A.rowNext = function (k) {
    var C = A.cfg;
    if (k === 'mode') { C.mode = A.cycle(A.MODES, C.mode); if (C.mode === 'daily' && C.kind === 'words') { C.dict = LANG; } }
    else if (k === 'kind') { C.kind = A.cycle(B.KINDS, C.kind); }
    else if (k === 'len') { C.len[C.kind] = A.cycle(B.LENS[C.kind], C.len[C.kind]); }
    else if (k === 'rep') { C.rep[C.kind] = !C.rep[C.kind]; }
    else if (k === 'ncol') { C.ncol = A.cycle(B.NCOLS, C.ncol); }
    else if (k === 'dict') { C.dict = C.dict === 'ru' ? 'en' : 'ru'; }
    else if (k === 'np') { var nl = A.npList(C); C.np = nl.indexOf(C.np) >= 0 ? A.cycle(nl, C.np) : nl[0]; }
    else if (k === 'level') { C.level = A.cycle(A.LEVELS, C.level); }
    else if (k === 'role') { C.role = C.role === 'guess' ? 'both' : 'guess'; }
    else if (k === 'timer') { C.timer = A.cycle(A.TIMERS, C.timer); }
    else if (k === 'max') { C.max = A.cycle(A.MAXES, C.max); }
    else if (k === 'fair') { C.fair = C.fair === 'first' ? 'equal' : 'first'; }
    else if (/^seat[0-3]$/.test(k)) { A.nextKind(+k.charAt(4), A.hub.ok); }
    else { C[k] = !C[k]; }
    A.fixSeats();
    A.saveCfg();
  };
  A.rowHelp = function (k) {
    return {
      mode: L('«Дуэль» — ходите по очереди, каждый отгадывает код соперника. «Гонка» — все отгадывают одновременно, кто за меньше попыток (и быстрее). «Против компьютера» — он загадывает и отгадывает твой код. «Тренировка» — отгадай код компьютера. «Задание дня» — один код на всех на сегодня.',
              '“Duel”: take turns, each cracks the other\'s code. “Race”: everyone guesses at once — fewest guesses (then quickest) wins. “Against the computer”: it sets a code and cracks yours. “Practice”: crack the computer\'s code. “Code of the day”: one code for everyone today.'),
      kind: L('Что загадывают: цифры (классика), слово (существительное из словаря) или цветные фишки, как в «Мастермайнде» — для детей. На фишках есть значки, так что цвета можно не различать.',
              'What is hidden: digits (the classic), a word (a noun from the word list) or coloured pegs as in Mastermind — good for kids. The pegs carry symbols, so nobody has to tell colours apart.'),
      len: L('Сколько символов в коде. 4 цифры — классика, партия минут на десять.', 'How many symbols a code has. Four digits is the classic, a game of about ten minutes.'),
      rep: A.cfg.kind === 'words' ? L('«Все разные» — только слова без повторяющихся букв (и загадывать, и называть). «Любые» — любое слово из словаря.', '“All different”: only words without a repeated letter (to set and to guess). “Any”: any word in the list.')
        : L('Можно ли повторять символ в коде и в попытке. Без повторов проще считать быков и коров.', 'Whether a symbol may appear twice in a code and in a guess. Without repeats bulls and cows are easier to work out.'),
      ncol: L('Из скольких цветов выбирать фишки: 6 — классический «Мастермайнд».', 'How many colours the pegs come in: 6 is classic Mastermind.'),
      dict: L('На каком языке слова. Язык меню — в настройках.', 'The language of the words. The menu language is in the settings.'),
      np: L('Двое — дуэль один на один. Трое-четверо: каждый отгадывает код следующего игрока по кругу. Вчетвером можно играть командами.', 'Two is a one-on-one duel. With three or four, each cracks the code of the next player round the table. Four can play in teams.'),
      teams: L('Двое против двоих: у команды один код, ходят по очереди оба игрока команды.', 'Two against two: a team has one code, and its two players take turns to guess.'),
      level: L('Лёгкий помнит только последние ответы, средний называет коды, которые подходят ко всем ответам, сложный перебирает и выбирает лучший ход (в среднем ~5 попыток на 4 цифры).', 'Easy remembers only the last answers, medium names codes that fit every answer, hard searches for the best guess (about 5 guesses for 4 digits on average).'),
      role: L('«Загадывает и отгадывает» — дуэль с компьютером. «Только отгадывает» — ты загадываешь код и смотришь, как компьютер его вскрывает.', '“Sets and guesses”: a duel with the computer. “Only guesses”: you set a code and watch the computer crack it.'),
      timer: L('Сколько секунд на попытку. Не успел — ход пропущен (он считается). Без таймера игра ждёт.', 'How many seconds a guess may take. If time runs out the turn is skipped (it still counts). With no timer the game waits.'),
      max: L('Сколько попыток у каждого. Никто не отгадал — ничья.', 'How many guesses each player has. If nobody cracks a code, it\'s a draw.'),
      fair: L('«Соперник доходит круг» (честно): если первый игрок отгадал, у остальных есть ход, чтобы попыток было поровну; отгадали за столько же — ничья. «Сразу побеждает» — кто первый отгадал, тот и выиграл.',
              '“The round is finished” (fair): when the first player cracks the code, the others still get their turn so everyone has had as many guesses; the same number — a draw. “Wins at once”: whoever cracks it first wins.'),
      hints: L('На телефоне — сколько кодов ещё подходит ко всем ответам. Для детей и новичков.', 'On the phone: how many codes still fit every answer. For children and beginners.')
    }[k];
  };
  A.rowShort = function (k) { return A.rowLabel(k) + ': ' + A.rowValue(k); };
  A.optsSummary = function () {
    var C = A.cfg, on = [A.modeName(C.mode)];
    if (C.mode === 'daily') { on.push(B.specName(B.dailySpec(C.kind, LANG))); }
    else { on.push(B.specName(A.spec())); }
    if (C.mode === 'ai') { on.push(L('компьютер ', 'computer ') + B.levelName(C.level)); }
    if ((C.mode === 'duel' || C.mode === 'ai') && C.timer) { on.push(L('ход ', 'guess ') + C.timer + L(' с', ' s')); }
    if (C.max && C.mode !== 'daily') { on.push(L('попыток ', 'guesses ') + C.max); }
    if ((C.mode === 'duel' || C.mode === 'race') && C.np === 4 && C.teams) { on.push(L('командами', 'in teams')); }
    if (C.hints) { on.push(L('с подсказкой', 'with hints')); }
    return on.join(' · ');
  };

  /* ---------------------------------------------------------------- sounds
     Synthesised; silent when the kit sound is off: a dial click for a symbol, a relay for a guess, a bright lamp for a
     bull, a soft one for a cow, a buzz for a refusal, the heavy door of a cracked safe, ticks for the last 5 s. */
  var actx = null;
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
        g.gain.linearRampToValueAtTime(s[4] || 0.06, t0 + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t1);
        o.connect(g); g.connect(c.destination);
        o.start(t0); o.stop(t1 + 0.05);
      }
    } catch (e) { /* sound must never break the game */ }
  }
  A.cue = function (name, b, c) {
    if (!TV.sound()) { return; }
    if (name === 'lamps') {
      /* the answer: one bright note per bull, a softer one per cow, one after another (as the lamps light) */
      var run = [], k = 0, i;
      for (i = 0; i < (b || 0); i++) { run.push(['triangle', 880 + i * 40, 0.12 + k * 0.16, 0.18, 0.06]); k++; }
      for (i = 0; i < (c || 0); i++) { run.push(['sine', 523 + i * 30, 0.12 + k * 0.16, 0.2, 0.05]); k++; }
      if (!run.length) { run.push(['square', 180, 0.12, 0.12, 0.04, 140]); }
      tone(run); return;
    }
    var Tn = {
      key: [['square', 1400, 0, 0.018, 0.03], ['triangle', 700, 0.005, 0.03, 0.02]],
      send: [['square', 240, 0, 0.05, 0.05, 160], ['triangle', 520, 0.04, 0.06, 0.03]],
      bad: [['sawtooth', 150, 0, 0.22, 0.05, 110]],
      knock: [['triangle', 660, 0, 0.09, 0.04], ['triangle', 880, 0.08, 0.12, 0.03]],
      lock: [['square', 300, 0, 0.05, 0.04, 200], ['triangle', 600, 0.06, 0.08, 0.03]],
      close: [['sine', 220, 0, 0.5, 0.05, 233], ['sine', 330, 0.05, 0.5, 0.03, 349]],
      crack: [['square', 110, 0, 0.18, 0.06, 70], ['triangle', 523, 0.2, 0.2], ['triangle', 659, 0.34, 0.2], ['triangle', 784, 0.48, 0.5], ['sine', 1047, 0.6, 0.7, 0.03]],
      win: [['triangle', 523, 0, 0.25], ['triangle', 659, 0.16, 0.25], ['triangle', 784, 0.32, 0.25], ['triangle', 1047, 0.48, 0.9], ['sine', 1319, 0.48, 0.9, 0.03]],
      draw: [['triangle', 523, 0, 0.3, 0.05], ['triangle', 494, 0.22, 0.45, 0.05]],
      tick: [['square', 1200, 0, 0.04, 0.03]],
      start: [['triangle', 392, 0, 0.14, 0.05], ['triangle', 523, 0.12, 0.14, 0.05], ['triangle', 659, 0.24, 0.3, 0.05]]
    };
    if (Tn[name]) { tone(Tn[name]); return; }
    TV.sfx(name);
  };

  /* ---------------------------------------------------------------- scene
     One layer behind every screen, painted once: a steel wall with rivets under a lamp; in the menus the big dial of a
     vault door. Nothing in it ever moves. */
  var scene = null;
  function svg(tag, attrs, parent) {
    var n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (var k in attrs) { if (attrs.hasOwnProperty(k)) { n.setAttribute(k, attrs[k]); } }
    if (parent) { parent.appendChild(n); }
    return n;
  }
  A.svg = svg;
  /* the vault dial: a brass ring with 40 ticks and numbers, a dark knob with a grip */
  A.dial = function (size, cls, plain) {
    var s = svg('svg', { 'class': 'bc-dial' + (cls ? ' ' + cls : ''), width: size, height: size, viewBox: '0 0 200 200' });
    var d = svg('defs', {}, s);
    var g1 = svg('radialGradient', { id: 'bcg-ring' + size, cx: '40%', cy: '35%', r: '75%' }, d);
    svg('stop', { offset: '0', 'stop-color': '#f3d48a' }, g1); svg('stop', { offset: '0.55', 'stop-color': '#b98a36' }, g1); svg('stop', { offset: '1', 'stop-color': '#5d4218' }, g1);
    var g2 = svg('radialGradient', { id: 'bcg-knob' + size, cx: '42%', cy: '38%', r: '70%' }, d);
    svg('stop', { offset: '0', 'stop-color': '#5b6673' }, g2); svg('stop', { offset: '1', 'stop-color': '#151a20' }, g2);
    svg('circle', { cx: 100, cy: 100, r: 98, fill: 'url(#bcg-ring' + size + ')' }, s);
    svg('circle', { cx: 100, cy: 100, r: 84, fill: '#1b2027', stroke: '#3a2a10', 'stroke-width': 2 }, s);
    for (var i = 0; i < 40; i++) {
      var a = i * Math.PI / 20, long = i % 5 === 0, r0 = long ? 70 : 76;
      svg('line', { x1: (100 + Math.sin(a) * r0).toFixed(1), y1: (100 - Math.cos(a) * r0).toFixed(1), x2: (100 + Math.sin(a) * 82).toFixed(1), y2: (100 - Math.cos(a) * 82).toFixed(1),
                    stroke: long ? '#e9c877' : '#8f7440', 'stroke-width': long ? 2.4 : 1.2 }, s);
      if (long && !plain) { var t = svg('text', { x: (100 + Math.sin(a) * 60).toFixed(1), y: (100 - Math.cos(a) * 60 + 4).toFixed(1), 'text-anchor': 'middle', 'font-size': 11, fill: '#d9b96a', 'font-family': 'Arial, sans-serif', 'font-weight': 700 }, s); t.textContent = String(i); }
    }
    svg('circle', { cx: 100, cy: 100, r: 44, fill: 'url(#bcg-knob' + size + ')', stroke: '#0c0f13', 'stroke-width': 2 }, s);
    for (var k = 0; k < 12; k++) {
      var b = k * Math.PI / 6;
      svg('rect', { x: 97, y: 58, width: 6, height: 12, rx: 3, fill: '#2b323b', transform: 'rotate(' + (k * 30) + ' 100 100)' }, s);
      if (b < 0) { break; }
    }
    svg('polygon', { points: '100,4 94,16 106,16', fill: '#ff5a3c' }, s);
    return s;
  };
  A.look = function (opts) {
    var stage = document.querySelector('.tv-stage');
    if (!scene) {
      scene = el('div', 'bc-scene');
      scene.setAttribute('aria-hidden', 'true');
      el('div', 'bc-wall', null, scene);
      el('div', 'bc-lamp', null, scene);
      var deco = el('div', 'bc-deco', null, scene);
      el('div', 'bc-door', null, deco);
      deco.appendChild(A.dial(520, 'bc-deco-dial'));
      for (var i = 0; i < 8; i++) { var bolt = el('i', 'bc-bolt', null, deco); bolt.style.transform = 'rotate(' + (i * 45) + 'deg) translateY(-352px)'; }
      stage.insertBefore(scene, stage.firstChild);
    }
    var b = document.body.classList;
    b.add('look-bulls');
    b.toggle('bc-hero', !!(opts && opts.hero));
    b.toggle('bc-play', !!(opts && opts.play));
    if (!(opts && opts.play)) { Gfx.scene('menus'); }
  };
  A.gfxLabel = function () {
    var n = { high: L('высокая', 'high'), low: L('низкая', 'low'), min: L('минимум', 'minimum') };
    return Gfx.mode() === 'auto' ? L('авто · ', 'auto · ') + n[Gfx.level()] : n[Gfx.mode()];
  };

  /* ---------------------------------------------------------------- widgets */
  A.optionRow = function (label, onPick, id) {
    var b = el('div', 'tv-btn tv-btn--wide tv-btn--left bc-opt');
    b.setAttribute('data-focus', '');
    if (id) { b.setAttribute('data-id', id); }
    el('span', 'bc-opt-label', label, b);
    b.note = el('span', 'tv-btn-note', '', b);
    b.addEventListener('click', function () { onPick(b); });
    return b;
  };
  A.disable = function (node, off) {
    node.classList.toggle('is-disabled', !!off);
    if (off) { node.setAttribute('data-disabled', ''); } else { node.removeAttribute('data-disabled'); }
  };
  /* a symbol of a code as a tile: a digit or a letter on a dial plate, a colour as a peg with its shape */
  A.sym = function (spec, ch, cls, parent) {
    var t = el('span', 'bc-sym' + (cls ? ' ' + cls : ''), null, parent);
    A.paintSym(t, spec, ch);
    return t;
  };
  A.paintSym = function (t, spec, ch) {
    var key = spec.kind + ':' + ch;
    if (t.symKey === key) { return; }
    t.symKey = key;
    TV.clear(t);
    t.classList.toggle('is-peg', spec.kind === 'colors' && ch !== '' && ch !== '?');
    t.style.removeProperty('--peg');
    if (spec.kind === 'colors' && ch !== '' && ch !== '?' && ch !== '•') {
      var p = B.PEGS[+ch] || B.PEGS[0];
      t.style.setProperty('--peg', p[0]);
      el('b', 'bc-peg-m', p[1], t);
    } else { el('b', '', ch === '' ? '' : String(ch).toUpperCase(), t); }
  };
  /* the lamps of an answer: a lit lamp per bull, a ring per cow, with the counts */
  A.lamps = function (spec, b, c, parent, cls) {
    var box = el('span', 'bc-lamps' + (cls ? ' ' + cls : ''), null, parent), i;
    var lb = el('span', 'bc-lamp-g bc-lamp-b', null, box);
    el('i', 'bc-lnum', String(b), lb);
    el('i', 'bc-ltag', L('Б', 'B'), lb);
    var lc = el('span', 'bc-lamp-g bc-lamp-c', null, box);
    el('i', 'bc-lnum', String(c), lc);
    el('i', 'bc-ltag', L('К', 'C'), lc);
    var row = el('span', 'bc-leds', null, box);
    row.style.setProperty('--lc', String(Math.ceil(spec.len / 2)));
    for (i = 0; i < spec.len; i++) { el('i', 'bc-led' + (i < b ? ' is-bull' : (i < b + c ? ' is-cow' : '')), null, row).style.transitionDelay = (0.18 + i * 0.16).toFixed(2) + 's'; }
    return box;
  };
  A.wordmark = function (parent) {
    var w = el('div', 'bc-wordmark', null, parent);
    el('span', 'bc-wm-1', L('Быки', 'Bulls'), w);
    var mid = el('span', 'bc-wm-and', null, w);
    el('i', 'bc-wm-lamp is-bull', null, mid); el('span', '', L('и', 'and'), mid); el('i', 'bc-wm-lamp is-cow', null, mid);
    el('span', 'bc-wm-2', L('коровы', 'Cows'), w);
    return w;
  };

  /* ------------------------------------------------------------------ hub */
  A.hub = { ok: null };
  A.hubHost = function () { return String(Party.url()).replace(/^https?:\/\//, ''); };
  A.checkHub = function (cb) { Party.available(function (ok) { A.hub.ok = !!ok; if (cb) { cb(A.hub.ok); } }); };

  /* ---------------------------------------------------------- statistics */
  A.stat = function (key, add) { var s = TV.store.get('stats', {}) || {}; s[key] = (s[key] || 0) + (add === undefined ? 1 : add); TV.store.set('stats', s); };
  /* the code of the day: {days: {date: {kind: {n, t, who, ok}}}, played, won, streak, last, hist: {n: count}} per kind */
  A.dailyStore = function () { var d = TV.store.get('daily', null); return d && d.days ? d : { days: {}, kinds: {} }; };
  A.dailyResult = function (kind, res) {
    var d = A.dailyStore(), day = B.dateKey(), k = d.kinds[kind] || (d.kinds[kind] = { played: 0, won: 0, streak: 0, best: 0, last: '', hist: {} });
    d.days[day] = d.days[day] || {};
    if (d.days[day][kind]) { return false; }          /* the first result of the day counts */
    d.days[day][kind] = res;
    k.played++;
    if (res.ok) {
      k.won++;
      var y = new Date(); y.setDate(y.getDate() - 1);
      k.streak = k.last === B.dateKey(y) ? k.streak + 1 : 1;
      k.last = day;
      k.best = Math.max(k.best || 0, k.streak);
      var hn = Math.min(10, res.n);
      k.hist[hn] = (k.hist[hn] || 0) + 1;
    } else { k.streak = 0; k.last = day; }
    var keys = Object.keys(d.days).sort();
    while (keys.length > 60) { delete d.days[keys.shift()]; }
    TV.store.set('daily', d);
    return true;
  };

  /* ------------------------------------------------------------------ rules */
  A.sections = function () {
    return [
      { id: 'idea', t: L('Суть', 'The idea'), p: [
        L('Каждый загадывает тайный код — например, 4 разные цифры — и вводит его на своём телефоне. Телевизор кода не показывает до конца партии.', 'Everyone sets a secret code — say, four different digits — on their own phone. The TV never shows it before the end.'),
        L('По очереди называйте варианты кода соперника. На каждую попытку телевизор сам отвечает: сколько «быков» и сколько «коров».', 'Take turns naming guesses at the other\'s code. For every guess the TV answers by itself: how many “bulls” and how many “cows”.'),
        L('Кто первым отгадал код соперника — вскрыл сейф и победил.', 'Whoever cracks the other\'s code first has opened the safe and wins.')] },
      { id: 'score', t: L('Быки и коровы', 'Bulls and cows'), p: [
        L('Бык — нужная цифра на своём месте (горит яркая лампа). Корова — цифра из кода, но на другом месте (кольцо).', 'A bull is a right digit in the right place (a bright lamp). A cow is a digit of the code in another place (a ring).'),
        L('Код 1234, попытка 1325: бык — 1 (на месте), коровы — 3 и 2 (не на своих местах). Ответ: 1 бык, 2 коровы. Цифра 5 в коде нет.', 'Code 1234, guess 1325: one bull (the 1 is in place) and two cows (the 3 and the 2 are elsewhere). The 5 isn\'t in the code.'),
        L('Счёт ведёт телевизор — ошибиться или схитрить нельзя.', 'The TV does the counting — nobody can get it wrong or cheat.')] },
      { id: 'kinds', t: L('Цифры, слова, цвета', 'Digits, words, colours'), p: [
        L('Цифры: 3–6, все разные (или с повторами). Слова: существительное из 4–6 букв, и загадка, и попытки — только слова из словаря. Цвета: 4–6 фишек из 6–8 цветов, как в «Мастермайнде»; на каждой фишке свой значок.', 'Digits: 3 to 6, all different (or with repeats). Words: a noun of 4 to 6 letters; the secret and every guess must be in the word list. Colours: 4 to 6 pegs of 6 to 8 colours, as in Mastermind; every peg has its own symbol.'),
        L('С повторами коровы считаются честно: каждый символ попытки — не больше раз, чем он есть в коде.', 'With repeats the cows are fair: each symbol of a guess counts no more often than it is in the code.')] },
      { id: 'modes', t: L('Режимы', 'Modes'), p: [
        L('Дуэль — по очереди (втроём-вчетвером по кругу, вчетвером и командами). Если первый отгадал, второй делает свой ход: отгадал тоже — ничья. Это можно выключить.', 'Duel: take turns (three or four round the table, four also in teams). If the first player cracks it, the second still has a turn: crack it too and it\'s a draw. This can be switched off.'),
        L('Гонка — все отгадывают одновременно, каждый в своём темпе: побеждает меньшее число попыток, при равенстве — кто быстрее.', 'Race: everyone guesses at once at their own pace; the fewest guesses wins, the quicker one on a tie.'),
        L('Против компьютера (три уровня), Тренировка — код компьютера с пульта, Задание дня — один код на всех на сегодня, со статистикой.', 'Against the computer (three levels), Practice — the computer\'s code on the remote, Code of the day — one code for everyone today, with statistics.')] },
      { id: 'phone', t: L('Телефон', 'On the phone'), p: [
        L('Набирай код на большой клавиатуре, нажми «Отправить». Телефон сразу скажет, если длина не та или цифры повторяются.', 'Type the code on the big keypad and press “Send”. The phone tells you at once if the length is wrong or a digit repeats.'),
        L('История — все твои попытки с быками и коровами. Блокнот: нажимай цифры, чтобы отметить — нет в коде, есть в коде, стоит на месте 1, 2… Подсказка показывает, сколько кодов ещё подходит.', 'The history lists your guesses with their bulls and cows. The notepad: tap a digit to mark it — not in the code, in the code, in place 1, 2… The hint shows how many codes still fit.')] },
      { id: 'remote', t: L('Пульт', 'On the remote'), p: [
        L('Стрелками выбирай цифру, букву или цвет и нажимай OK; цифры можно набирать кнопками пульта. «⌫» стирает, «Отправить» — попытка.', 'Pick a digit, letter or colour with the arrows and press OK; digits can be typed on the remote\'s number keys. “⌫” deletes, “Send” makes the guess.'),
        L('Когда игрок на пульте загадывает код, остальные отворачиваются. Указкой Magic Remote можно просто нажимать клавиши. «Назад» во время партии — пауза и меню.', 'When a player on the remote sets a code, the others look away. With the Magic Remote pointer just click the keys. “Back” during a game pauses and opens the menu.')] }
    ];
  };

  /* ------------------------------------------------------------------ home */
  TV.screen('home', {
    render: function (root) {
      root.classList.add('bc-home-screen');
      var ui = TV.layout(root, { title: A.title(), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('открыть', 'open')], [L('Назад', 'Back'), L('выход', 'exit')]] });
      ui.right.appendChild(langButton('tv-btn--small bc-lang'));
      this.chipHub = el('div', 'tv-chip bc-hubchip', L('Хаб: проверяем…', 'Hub: checking…'), ui.right);
      var home = el('div', 'bc-home', null, ui.body);
      var left = el('div', 'bc-home-left', null, home);
      el('div', 'tv-eyebrow', L('Головоломка-дуэль · на двоих', 'A code-breaking duel · for two'), left);
      A.wordmark(left);
      el('p', 'tv-lead bc-home-lead', L('Загадай код и вскрой код соперника. Лампы подскажут: быки — на месте, коровы — не на месте.',
        'Set a code and crack your rival\'s. The lamps tell you: bulls are in place, cows are elsewhere.'), left);
      this.stats = el('div', 'tv-chips bc-home-stats', null, left);
      var menu = el('div', 'bc-home-menu tv-stagger', null, home);
      var play = el('div', 'tv-tile bc-play-tile tv-anim-rise', null, menu);
      play.setAttribute('data-focus', ''); play.setAttribute('data-id', 'play'); play.setAttribute('data-action', 'play'); play.setAttribute('data-autofocus', '');
      var art = el('div', 'bc-play-art', null, play);
      var sp = B.spec({ kind: 'digits', len: 4 });
      ['4', '7', '1', '9'].forEach(function (d) { A.sym(sp, d, '', art); });
      A.lamps(sp, 2, 1, art, 'bc-play-lamps');
      var tx = el('div', 'bc-play-text', null, play);
      el('div', 'tv-tile-title', L('Играть', 'Play'), tx);
      this.playSub = el('div', 'tv-tile-sub', '', tx);
      var row = el('div', 'bc-home-row', null, menu);
      row.appendChild(this.small('☀', L('Задание дня', 'Code of the day'), L('Один код на всех', 'One code for all'), 'daily'));
      row.appendChild(this.small('◎', L('Тренировка', 'Practice'), L('Код компьютера', 'The computer\'s code'), 'solo'));
      var row2 = el('div', 'bc-home-row', null, menu);
      row2.appendChild(this.small('?', L('Как играть', 'How to play'), L('Быки, коровы, режимы', 'Bulls, cows, modes'), 'howto'));
      row2.appendChild(this.small('≡', L('Настройки', 'Settings'), L('Звук, хаб, графика', 'Sound, hub, graphics'), 'settings'));
      this.play = play;
      this.paint();
    },
    small: function (mark, title, sub, id) {
      var t = el('div', 'tv-tile tv-tile--row bc-small tv-anim-rise', [el('div', 'tv-tile-mark', mark), el('div', 'bc-small-text', [el('div', 'tv-tile-title', title), el('div', 'tv-tile-sub', sub)])]);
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
      this.chipHub.className = 'tv-chip bc-hubchip' + (hub.ok ? ' is-ok' : (hub.ok === false ? ' is-down' : ''));
      this.chipHub.textContent = hub.ok ? L('Хаб на связи', 'Hub online') : (hub.ok === false ? L('Хаб недоступен · играем с пульта', 'No hub · remote play') : L('Хаб: проверяем…', 'Hub: checking…'));
      if (saved) { this.playSub.textContent = L('Продолжить партию', 'Continue the game') + (saved.code ? L(' · код ', ' · code ') + saved.code : ''); }
      else if (hub.ok === false) { this.playSub.textContent = L('С пульта или против компьютера (телефонам нужен хаб)', 'On the remote or against the computer (phones need the hub)'); }
      else { this.playSub.textContent = L('Дуэль, гонка или против компьютера', 'A duel, a race or against the computer'); }
      TV.clear(this.stats);
      if (st.games) {
        el('div', 'tv-chip', [L('Партий', 'Games'), el('b', '', String(st.games))], this.stats);
        el('div', 'tv-chip', [L('Вскрыто сейфов', 'Safes cracked'), el('b', '', String(st.cracked || 0))], this.stats);
        if (st.fewest) { el('div', 'tv-chip', [L('Рекорд', 'Record'), el('b', '', B.plural(st.fewest, ['попытка', 'попытки', 'попыток'], ['guess', 'guesses']))], this.stats); }
      } else {
        el('div', 'tv-chip', [L('Игроков', 'Players'), el('b', '', '1–4')], this.stats);
        el('div', 'tv-chip', [L('Код', 'Codes'), el('b', '', L('цифры · слова · цвета', 'digits · words · colours'))], this.stats);
      }
    },
    actions: {
      play: function () { if (A.cfg.mode === 'solo' || A.cfg.mode === 'daily') { A.cfg.mode = 'duel'; A.fixSeats(); A.saveCfg(); } TV.go('lobby'); },
      daily: function () { TV.go('daily'); },
      solo: function () { A.party.quick('solo'); },
      howto: function () { TV.go('howto'); },
      settings: function () { TV.go('settings'); }
    }
  });

  /* ------------------------------------------------------------ how to play */
  TV.screen('howto', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { title: A.title(), sub: L('Как играть', 'How to play'), hints: [['▲ ▼', L('раздел', 'section')], [L('Назад', 'Back'), L('назад', 'back')]] });
      var wrap = el('div', 'bc-howto', null, ui.body);
      var list = el('div', 'bc-howto-list', null, wrap);
      this.page = el('div', 'bc-panel bc-howto-page tv-scroll', null, wrap);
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
      el('div', 'tv-h2 bc-howto-title', s.t, this.page);
      var text = el('div', 'bc-howto-text', null, this.page);
      for (var i = 0; i < s.p.length; i++) { el('p', 'bc-howto-p', s.p[i], text); }
      if (id === 'score') { this.example(el('div', 'bc-howto-ex', null, this.page)); }
      this.page.scrollTop = 0;
    },
    /* code 1234, guess 1325: 1 bull, 2 cows */
    example: function (box) {
      var sp = B.spec({ kind: 'digits', len: 4 }), code = '1234', g = '1325', r = B.score(g, code);
      var a = el('div', 'bc-ex-row', null, box);
      el('span', 'bc-ex-cap', L('Код', 'Code'), a);
      code.split('').forEach(function (d) { A.sym(sp, d, 'is-code', a); });
      var b2 = el('div', 'bc-ex-row', null, box);
      el('span', 'bc-ex-cap', L('Попытка', 'Guess'), b2);
      g.split('').forEach(function (d, i) { A.sym(sp, d, code.charAt(i) === d ? 'is-bull' : (code.indexOf(d) >= 0 ? 'is-cow' : 'is-none'), b2); });
      A.lamps(sp, r[0], r[1], b2, 'is-on');
      el('div', 'bc-excap', L('1 бык (1 на месте), 2 коровы (3 и 2 не на своих местах)', '1 bull (the 1 in place), 2 cows (the 3 and the 2 elsewhere)'), box);
    },
    onShow: function () { A.look(); }
  });

  /* --------------------------------------------------------------- settings */
  TV.screen('settings', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { title: A.title(), sub: L('Настройки', 'Settings'), hints: [['▲ ▼', L('выбор', 'select')], ['OK', L('изменить', 'change')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var wrap = el('div', 'bc-settings', null, ui.body);
      var list = el('div', 'bc-settings-list', null, wrap);
      var side = el('div', 'bc-panel bc-settings-side', null, wrap);
      this.rows = {
        lang: A.optionRow('Language / Язык', function () { setLang(LANG === 'en' ? 'ru' : 'en'); }, 'lang-row'),
        sound: A.optionRow(L('Звук', 'Sound'), function () { TV.sound(!TV.sound()); self.paint(); }, 'sound'),
        gfx: A.optionRow(L('Графика', 'Graphics'), function () { Gfx.setMode(A.cycle(Gfx.MODES, Gfx.mode())); self.paint(); }, 'gfx'),
        game: A.optionRow(L('Правила партии', 'Game rules'), function () { TV.go('options'); }, 'game'),
        hub: A.optionRow(L('Хаб', 'Hub'), function () { self.rows.hub.note.textContent = L('проверяем…', 'checking…'); A.checkHub(function () { if (TV.current().name === 'settings') { self.paint(); } }); }, 'hub'),
        addr: A.optionRow(L('Адрес хаба', 'Hub address'), function () { TV.go('hubaddr'); }, 'addr'),
        stats: A.optionRow(L('Сбросить статистику', 'Reset statistics'), function () {
          TV.dialog({ title: L('Сбросить статистику?', 'Reset statistics?'), text: L('Счёт партий, тренировок и заданий дня обнулится.', 'The counts of games, practice and the codes of the day will be set to zero.'),
                      buttons: [{ label: L('Нет', 'No'), primary: true }, { label: L('Сбросить', 'Reset'), onPick: function () { TV.store.remove('stats'); TV.store.remove('daily'); self.paint(); TV.toast(L('Статистика сброшена', 'Statistics reset')); } }] });
        }, 'stats')
      };
      this.rows.lang.setAttribute('data-autofocus', '');
      for (var k in this.rows) { if (this.rows.hasOwnProperty(k)) { list.appendChild(this.rows[k]); } }
      el('div', 'tv-eyebrow', L('Счёт', 'Statistics'), side);
      this.statEl = el('p', 'bc-side-text', '', side);
      el('p', 'bc-side-note', L('Графика «авто» сама становится проще, если кадры идут медленно. Счётчик кадров — 0 0 0 на пульте.',
                                'Auto graphics gets simpler by itself when frames come slowly. Frame counter: 0 0 0 on the remote.'), side);
      el('div', 'tv-eyebrow tv-mt-2', L('Телефоны', 'Phones'), side);
      el('p', 'bc-side-text', L('Игроки сканируют QR-код в комнате ожидания. Без хаба можно играть с пульта и против компьютера.', 'Players scan the QR code in the lobby. Without the hub you can play on the remote and against the computer.'), side);
      this.paint();
    },
    onShow: function () { A.look(); this.paint(); },
    paint: function () {
      var r = this.rows, st = TV.store.get('stats', {}) || {};
      r.lang.note.textContent = LANG === 'en' ? 'English' : 'Русский';
      r.sound.note.textContent = TV.sound() ? L('включён', 'on') : L('выключен', 'off');
      r.gfx.note.textContent = A.gfxLabel();
      r.game.note.textContent = A.modeName(A.cfg.mode) + ' · ' + B.unitName(A.spec());
      r.hub.note.textContent = A.hub.ok ? L('на связи', 'online') : (A.hub.ok === false ? L('не отвечает', 'not responding') : L('не проверен', 'not checked'));
      r.addr.note.textContent = A.hubHost();
      r.stats.note.textContent = st.games || st.solo ? String((st.games || 0) + (st.solo || 0)) : L('пусто', 'empty');
      this.statEl.textContent = L('Партий: ', 'Games: ') + (st.games || 0) + L(' · вскрыто сейфов: ', ' · safes cracked: ') + (st.cracked || 0) +
        L(' · тренировок: ', ' · practice: ') + (st.solo || 0) + (st.solo ? L(' (в среднем ', ' (on average ') + ((st.soloSum || 0) / st.solo).toFixed(1) + L(' попытки)', ' guesses)') : '') +
        L(' · побед над компьютером: ', ' · wins against the computer: ') + (st.beatAi || 0) + '.';
    }
  });

  /* ------------------------------------------------------------ hub address */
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
      var wrap = el('div', 'bc-addr', null, ui.body);
      var left = el('div', 'bc-addr-left', null, wrap);
      el('div', 'tv-eyebrow', L('Адрес сервера игр', 'Game server address'), left);
      this.display = el('div', 'bc-addr-display', '', left);
      el('p', 'tv-text tv-dim tv-mt-2', L('IP-адрес и порт сервера в домашней сети, например 192.168.1.10:8787. Этот же адрес открывают телефоны.', 'The server\'s IP address and port on your home network, e.g. 192.168.1.10:8787. Phones open the same address.'), left);
      var row = el('div', 'tv-row tv-mt-3', null, left);
      row.appendChild(TV.button(L('Сохранить', 'Save'), function () { self.save(); }, 'tv-btn--primary', { id: 'save' }));
      row.appendChild(TV.button(L('По умолчанию', 'Default'), function () { self.value = DEFAULT_HUB; self.paint(); }, '', { id: 'def' }));
      var pad = el('div', 'bc-addr-pad', null, wrap);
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
      var wrap = el('div', 'bc-settings', null, ui.body);
      this.list = el('div', 'bc-settings-list bc-rules-list tv-scroll', null, wrap);
      this.side = el('div', 'bc-panel bc-settings-side', null, wrap);
      this.rows = {};
      A.ROWS.forEach(function (k) {
        var row = A.optionRow(A.rowLabel(k), function () {
          if (A.party.inGame()) { TV.sfx('bad'); TV.toast(L('Правила меняются между партиями', 'The rules change between games')); return; }
          A.rowNext(k); self.paint(); self.explain(k); A.party.repaint();
        }, k);
        self.rows[k] = row;
        self.list.appendChild(row);
      });
      this.rows.mode.setAttribute('data-autofocus', '');
      this.sideTitle = el('div', 'tv-eyebrow', '', this.side);
      this.sideText = el('p', 'bc-side-text', '', this.side);
      this.note = el('p', 'bc-side-note', '', this.side);
      this.list.addEventListener('tv:focus', function (e) { self.explain(e.target.getAttribute('data-id')); var t = e.target; if (t.scrollIntoView) { try { t.scrollIntoView({ block: 'nearest' }); } catch (x) { /* old engines */ } } });
      this.paint();
    },
    onShow: function () { A.look(); this.paint(); var f = TV.focused(); this.explain(f && f.getAttribute('data-id')); },
    paint: function () {
      var show = A.rowsFor();
      for (var k in this.rows) {
        if (!this.rows.hasOwnProperty(k)) { continue; }
        var r = this.rows[k], on = show.indexOf(k) >= 0;
        r.hidden = !on;
        if (on) { r.querySelector('.bc-opt-label').textContent = A.rowLabel(k); r.note.textContent = A.rowValue(k); }
        r.classList.toggle('is-locked', A.party.inGame());
      }
      this.note.textContent = A.party.inGame() ? L('Идёт партия: новые правила — со следующей.', 'A game is on: new rules apply from the next one.') : '';
      var f = TV.focused();
      if (f && f.hidden) { TV.focus(this.rows.mode, true); }
    },
    explain: function (k) {
      if (!k || !this.rows[k]) { k = 'mode'; }
      this.sideTitle.textContent = A.rowLabel(k);
      this.sideText.textContent = A.rowHelp(k);
    }
  });

  /* ------------------------------------------------------ the code of the day */
  TV.screen('daily', {
    render: function (root) {
      var self = this;
      root.classList.add('bc-daily-screen');
      var ui = TV.layout(root, { title: A.title(), sub: L('Задание дня', 'Code of the day'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('играть', 'play')], [L('Назад', 'Back'), L('назад', 'back')]] });
      el('p', 'tv-lead bc-daily-lead', L('Сегодня у всех один и тот же код — сравнивайте, кто вскроет его за меньше попыток. Засчитывается первая партия дня.',
        'Today everyone has the same code — compare who cracks it in fewer guesses. The first game of the day counts.'), ui.body);
      var row = el('div', 'bc-daily', null, ui.body);
      this.cards = {};
      B.KINDS.forEach(function (k, i) {
        var c = el('div', 'tv-tile bc-dcard', null, row);
        c.setAttribute('data-focus', ''); c.setAttribute('data-id', 'daily-' + k);
        if (!i) { c.setAttribute('data-autofocus', ''); }
        el('div', 'bc-dcard-kind', B.kindName(k), c);
        el('div', 'bc-dcard-spec', B.specName(B.dailySpec(k, LANG)), c);
        var slots = el('div', 'bc-dcard-slots', null, c), sp = B.dailySpec(k, LANG);
        for (var j = 0; j < sp.len; j++) { A.sym(sp, '?', 'is-locked', slots); }
        var P = { el: c, res: el('div', 'bc-dcard-res', '', c), stat: el('div', 'bc-dcard-stat', '', c), hist: el('div', 'bc-dcard-hist', null, c) };
        self.cards[k] = P;
        c.addEventListener('click', function () { self.pick(k); });
      });
      this.paint();
    },
    pick: function (k) {
      TV.dialog({ title: L('Задание дня · ', 'Code of the day · ') + B.kindName(k), text: L('С пульта — одному; с телефонами — кто быстрее вскроет этот код.', 'On the remote — on your own; with phones — who cracks this code fastest.'),
                  buttons: [{ label: L('С пульта', 'On the remote'), primary: true, onPick: function () { A.cfg.kind = k; A.party.quick('daily'); } },
                            { label: L('С телефонами', 'With phones'), onPick: function () { A.cfg.mode = 'daily'; A.cfg.kind = k; A.cfg.seats[0] = 'phone'; A.fixSeats(); A.saveCfg(); TV.go('lobby'); } },
                            { label: L('Отмена', 'Cancel') }] });
    },
    onShow: function () { A.look(); this.paint(); },
    paint: function () {
      var d = A.dailyStore(), today = d.days[B.dateKey()] || {}, self = this;
      B.KINDS.forEach(function (k) {
        var P = self.cards[k], r = today[k], s = d.kinds[k] || { played: 0, won: 0, streak: 0, best: 0, hist: {} };
        P.res.textContent = r ? (r.ok ? L('Сегодня: вскрыт за ', 'Today: cracked in ') + B.plural(r.n, ['попытку', 'попытки', 'попыток'], ['guess', 'guesses']) + (r.who ? ' · ' + r.who : '') : L('Сегодня: не вскрыт', 'Today: not cracked'))
          : L('Сегодня ещё не играли', 'Not played today');
        P.el.classList.toggle('is-done', !!r);
        P.stat.textContent = L('Сыграно ', 'Played ') + s.played + L(' · вскрыто ', ' · cracked ') + s.won + L(' · серия ', ' · streak ') + s.streak + L(' (лучшая ', ' (best ') + (s.best || 0) + ')';
        TV.clear(P.hist);
        var mx = 1, n;
        for (n = 1; n <= 10; n++) { mx = Math.max(mx, s.hist[n] || 0); }
        for (n = 1; n <= 10; n++) {
          var col = el('div', 'bc-hbar', null, P.hist), v = s.hist[n] || 0;
          var bar = el('i', '', null, col); bar.style.height = Math.round(8 + 92 * v / mx) + '%';
          if (r && r.ok && r.n === n) { col.classList.add('is-today'); }
          el('b', '', n === 10 ? '10+' : String(n), col);
        }
      });
    }
  });

  return A;
})();
