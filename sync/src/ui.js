/* «Ассоциации-синхрон» / Think Alike — app state, game rules, the scene behind every screen, the wordmark, sounds and
   the menu screens: home, how to play, settings, hub address, game rules, categories. The game with phones is in
   play.js. */
var Sy = (function () {
  'use strict';
  var S = Sync, el = TV.el, A = {};
  A.GAME = 'sync';
  S.setLang(LANG);

  /* -------------------------------------------------------------- settings */
  A.TIMERS = [20, 30, 45, 60, 90, 0];
  A.DEFAULTS = { mode: 'sync', rounds: 8, goal: 1, timer: 30, level: 0, typos: true, synonyms: true, remote: false, cats: null };
  A.cfg = null;
  A.loadCfg = function () {
    var c = TV.store.get('cfg', null) || {}, k;
    A.cfg = {};
    for (k in A.DEFAULTS) { if (A.DEFAULTS.hasOwnProperty(k)) { A.cfg[k] = c.hasOwnProperty(k) ? c[k] : A.DEFAULTS[k]; } }
    var C = A.cfg;
    if (S.MODES.indexOf(C.mode) < 0) { C.mode = 'sync'; }
    if (S.ROUNDS.indexOf(+C.rounds) < 0) { C.rounds = 8; }
    C.rounds = +C.rounds;
    if (!(+C.goal >= 0 && +C.goal < S.GOALS.length)) { C.goal = 1; }
    C.goal = +C.goal;
    if (A.TIMERS.indexOf(+C.timer) < 0) { C.timer = 30; }
    C.timer = +C.timer;
    if (S.LEVELS.indexOf(+C.level) < 0) { C.level = 0; }
    C.level = +C.level;
    C.typos = !!C.typos; C.synonyms = !!C.synonyms; C.remote = !!C.remote;
    if (C.cats && !(C.cats instanceof Array)) { C.cats = null; }
    if (C.cats) { C.cats = C.cats.filter(function (id) { return !!S.BANK[LANG][id]; }); if (!C.cats.length || C.cats.length === S.CATS[LANG].length) { C.cats = null; } }
  };
  A.saveCfg = function () { TV.store.set('cfg', A.cfg); };
  A.cycle = function (list, v) { var i = list.indexOf(v); return list[(i + 1) % list.length]; };
  A.title = function () { return L('Ассоциации-синхрон', 'Think Alike'); };
  A.short = function () { return L('Синхрон', 'Think Alike'); };

  A.modeName = function (m) { return { sync: L('Синхрон', 'In sync'), pair: L('Пара', 'Pair'), chain: L('Цепочка', 'Chain'), hint: L('С подсказкой', 'Meet in the middle') }[m] || m; };
  A.modeHelp = function (m) {
    return {
      sync: L('Все пишут по слову. Самый популярный ответ — по 3 очка каждому, кто его написал; ничья за первое место — по 2; любая другая пара совпавших — по 1. Все написали одно и то же — «Полный синхрон», ещё +2. Три раунда с очками подряд — +1 за серию.',
              'Everyone writes one word. The most popular answer gives 3 points to each player who wrote it; a tie for the top gives 2 each; any other group of matching answers gives 1. Everyone the same is a “Perfect sync”, +2 more. Three scoring rounds in a row: +1 for the streak.'),
      pair: L('Для двоих, вместе: нужно совпасть нужное число раз за ограниченное число раундов. Телевизор считает вашу «совместимость» — сколько процентов раундов вы написали одно и то же.',
              'For two players, together: match a set number of times within a limited number of rounds. The TV works out your “compatibility” — the share of rounds in which you wrote the same word.'),
      chain: L('Как «Синхрон», но следующий вопрос строится из слова, на котором вы совпали: «Снег» → «Снег и …» → «Зима — первая ассоциация»… Раунд без совпадений рвёт цепочку, и вопрос снова берётся из колоды.',
               'Like “In sync”, but the next prompt is built from the word you matched on: “Snow” → “Snow and …” → “First thing you think of: Winter”… A round with no match breaks the chain and the next prompt comes from the deck again.'),
      hint: L('Не совпали — телевизор показывает, насколько близки были ответы, и вы пробуете снова: теперь нужно слово «между» вашими ответами. До 4 попыток; очки 4/3/2/1 — чем раньше совпали, тем больше. С тремя и больше игроками совпасть должна половина.',
              'No match — the TV shows how close the answers were and you try again: now you need a word “between” your answers. Up to 4 tries; 4/3/2/1 points — the sooner you match, the more. With three players or more, half of you must match.')
    }[m];
  };
  A.levelName = function (v) { return [L('любая', 'any'), L('лёгкая', 'easy'), L('средняя', 'medium'), L('сложная', 'hard')][v] || ''; };
  A.goalText = function (g) { var G = S.GOALS[g] || S.GOALS[1]; return L(G[0] + ' совпадений за ' + G[1] + ' раундов', G[0] + ' matches in ' + G[1] + ' rounds'); };
  A.catsText = function () {
    var C = A.cfg, all = S.CATS[LANG];
    if (!C.cats) { return L('все', 'all') + ' (' + all.length + ')'; }
    return C.cats.length + L(' из ', ' of ') + all.length;
  };
  A.prompts = function () { return S.count(LANG, A.cfg.cats, A.cfg.level); };

  A.ROWS = ['mode', 'rounds', 'timer', 'level', 'cats', 'typos', 'synonyms', 'remote'];
  A.HOST_ROWS = ['mode', 'rounds', 'timer', 'level', 'typos', 'synonyms'];
  A.rowLabel = function (k) {
    return { mode: L('Режим', 'Mode'), rounds: A.cfg.mode === 'pair' ? L('Цель пары', 'Pair goal') : L('Раундов', 'Rounds'), timer: L('Время на ответ', 'Time to answer'),
             level: L('Сложность', 'Difficulty'), cats: L('Категории', 'Categories'), typos: L('Прощать опечатки', 'Forgive typos'), synonyms: L('Синонимы', 'Synonyms'),
             remote: L('Игрок с пульта', 'A player on the remote') }[k];
  };
  A.rowValue = function (k) {
    var C = A.cfg, on = L('вкл', 'on'), off = L('выкл', 'off');
    if (k === 'mode') { return A.modeName(C.mode); }
    if (k === 'rounds') { return C.mode === 'pair' ? A.goalText(C.goal) : String(C.rounds); }
    if (k === 'timer') { return C.timer ? C.timer + L(' с', ' s') : L('без таймера', 'no timer'); }
    if (k === 'level') { return A.levelName(C.level); }
    if (k === 'cats') { return A.catsText(); }
    return C[k] ? on : off;
  };
  A.rowNext = function (k) {
    var C = A.cfg;
    if (k === 'mode') { C.mode = A.cycle(S.MODES, C.mode); }
    else if (k === 'rounds') { if (C.mode === 'pair') { C.goal = (C.goal + 1) % S.GOALS.length; } else { C.rounds = A.cycle(S.ROUNDS, C.rounds); } }
    else if (k === 'timer') { C.timer = A.cycle(A.TIMERS, C.timer); }
    else if (k === 'level') { C.level = (C.level + 1) % S.LEVELS.length; }
    else if (k === 'cats') { return; }
    else { C[k] = !C[k]; }
    A.saveCfg();
  };
  A.rowHelp = function (k) {
    var C = A.cfg;
    return {
      mode: A.modeName(C.mode) + '. ' + A.modeHelp(C.mode),
      rounds: C.mode === 'pair' ? L('Сколько раз нужно совпасть и за сколько раундов. Не успели — проиграли оба, успели раньше — победа досрочно.', 'How many times you need to match, and within how many rounds. Run out of rounds and you both lose; get there early and you win early.')
                                : L('Сколько вопросов в партии. В режиме «С подсказкой» раунд — это один вопрос и до 4 попыток.', 'How many prompts a game has. In “Meet in the middle” a round is one prompt and up to 4 tries.'),
      timer: L('Сколько секунд на ответ. Кто не успел — без ответа в этом раунде. Без таймера игра ждёт всех (или «Открыть ответы» с пульта).', 'How many seconds there are to answer. Whoever is too late has no answer this round. With no timer the game waits for everyone (or “Reveal now” on the remote).'),
      level: L('Лёгкие вопросы почти всегда дают совпадения («Фрукт»), сложные — редко («Звук, который раздражает»). «Любая» — всё вперемешку. Вопросов сейчас: ', 'Easy prompts almost always match (“A fruit”), hard ones rarely do (“An annoying sound”). “Any” mixes everything. Prompts now: ') + A.prompts() + '.',
      cats: L('Какие темы брать: еда, дом, природа, пары «Кошка и …», супергерои и сказки, новогодний набор и другие. OK — открыть список.', 'Which topics to use: food, home, nature, pairs like “Salt and …”, superheroes and tales, the New Year set and more. OK opens the list.'),
      typos: L('«Телифон» = «Телефон»: одна опечатка в слове из 4–7 букв, две — в длинном. Первая буква должна совпадать. Регистр, ё/е и окончания («яблоко» = «яблоки») не важны всегда.', '“Telefone” = “Telephone”: one typo in a word of 4–7 letters, two in a longer one; the first letter must match. Case and endings (“apple” = “apples”) never matter.'),
      synonyms: L('Встроенный список слов, которые считаются одним ответом: «томат» = «помидор», «Дед Мороз» = «Санта». Спорные случаи решают игроки голосованием «Считать одинаковыми?».', 'A built-in list of words that count as one answer: “mum” = “mom”, “film” = “movie”. The players settle other cases with a vote: “Count them as the same?”.'),
      remote: L('Ещё один игрок без телефона: пишет ответ на экранной клавиатуре телевизора стрелками пульта (буквы на экране скрыты точками). Лучше, когда остальные не смотрят на экран.', 'One more player without a phone: types the answer on the TV\'s on-screen keyboard with the remote\'s arrows (the letters are hidden as dots). Best when the others look away.')
    }[k];
  };
  /* short labels for the host's phone */
  A.rowShort = function (k) {
    var C = A.cfg, on = L('вкл', 'on'), off = L('выкл', 'off');
    return {
      mode: L('Режим: ', 'Mode: ') + A.modeName(C.mode),
      rounds: C.mode === 'pair' ? L('Цель: ', 'Goal: ') + S.GOALS[C.goal][0] + '/' + S.GOALS[C.goal][1] : L('Раундов: ', 'Rounds: ') + C.rounds,
      timer: L('Время: ', 'Time: ') + (C.timer ? C.timer + L(' с', ' s') : L('нет', 'off')),
      level: L('Сложность: ', 'Level: ') + A.levelName(C.level),
      typos: L('Опечатки: ', 'Typos: ') + (C.typos ? on : off),
      synonyms: L('Синонимы: ', 'Synonyms: ') + (C.synonyms ? on : off)
    }[k];
  };
  A.optsSummary = function () {
    var C = A.cfg;
    return A.modeName(C.mode) + ' · ' + (C.mode === 'pair' ? A.goalText(C.goal) : C.rounds + ' ' + S.plural(C.rounds, L('раунд', 'round'), L('раунда', 'rounds'), L('раундов', 'rounds'))) + ' · ' +
      (C.timer ? C.timer + L(' с на ответ', ' s to answer') : L('без таймера', 'no timer')) + ' · ' + L('сложность ', 'level ') + A.levelName(C.level);
  };
  A.catName = function (id) { var c = S.BANK[LANG][id]; return id === 'chain' ? L('Цепочка', 'Chain') : (c ? c.name : ''); };

  /* player colours: stable per seat (index into this list) */
  A.COLORS = ['#ff6b8b', '#4fc3ff', '#ffd24d', '#7ee081', '#b68cff', '#ff9f43', '#3ee0c8', '#f78fd6'];
  A.color = function (i) { return A.COLORS[((i % A.COLORS.length) + A.COLORS.length) % A.COLORS.length]; };

  /* ---------------------------------------------------------------- sounds
     Synthesised cues; silent when the kit sound is off: a card flip, a match (a chord that grows with the group),
     a miss, a perfect sync fanfare, a countdown tick, an answer arriving, a merge, the round intro. */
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
        if (s[5]) { o.frequency.exponentialRampToValueAtTime(s[5], t1); }
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(s[4] || 0.06, t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t1);
        o.connect(g); g.connect(actx.destination);
        o.start(t0); o.stop(t1 + 0.05);
      }
    } catch (e) { /* sound must never break the game */ }
  }
  var NOTES = [523, 659, 784, 988, 1175, 1319, 1568, 1760];
  A.cue = function (name, n) {
    if (!TV.sound()) { return; }
    var C = {
      flip: [['triangle', 880, 0, 0.05, 0.035, 520], ['sine', 1760, 0.01, 0.04, 0.015]],
      whoosh: [['sine', 240, 0, 0.32, 0.04, 620], ['triangle', 480, 0.05, 0.28, 0.02, 1200]],
      miss: [['sine', 330, 0, 0.18, 0.05, 250], ['sine', 250, 0.16, 0.34, 0.05, 180]],
      full: [['triangle', 523, 0, 0.18], ['triangle', 659, 0.12, 0.18], ['triangle', 784, 0.24, 0.18], ['triangle', 1047, 0.36, 0.55], ['sine', 1568, 0.5, 0.5, 0.03]],
      tick: [['square', 1320, 0, 0.035, 0.03]],
      last: [['square', 1760, 0, 0.05, 0.035]],
      answer: [['sine', 988, 0, 0.08, 0.035], ['sine', 1319, 0.05, 0.1, 0.03]],
      merge: [['triangle', 440, 0, 0.12, 0.05, 660], ['triangle', 660, 0.1, 0.22, 0.05, 990]],
      intro: [['sine', 392, 0, 0.16, 0.04], ['sine', 587, 0.12, 0.3, 0.04]],
      go: [['triangle', 784, 0, 0.1, 0.05], ['triangle', 1175, 0.08, 0.2, 0.05]],
      win: [['triangle', 523, 0, 0.25], ['triangle', 659, 0.18, 0.25], ['triangle', 784, 0.36, 0.25], ['triangle', 1047, 0.54, 0.8]],
      lose: [['sine', 392, 0, 0.2, 0.05, 262], ['sine', 262, 0.2, 0.5, 0.05, 196]],
      key: [['triangle', 1200, 0, 0.03, 0.02]]
    };
    if (name === 'match') {
      var k = Math.max(2, Math.min(8, n || 2)), spec = [];
      for (var i = 0; i < k && i < 5; i++) { spec.push(['triangle', NOTES[i + Math.max(0, k - 5)], i * 0.07, 0.35 - i * 0.03, 0.045]); }
      tone(spec);
      return;
    }
    var sp = C[name];
    if (!sp) { TV.sfx(name); return; }
    tone(sp);
  };

  /* ---------------------------------------------------------------- scene
     One layer behind every screen: a deep night gradient, two big soft circles (two minds) that drift towards each
     other and apart, a ring of small dots, a vignette. */
  var scene = null;
  A.look = function (opts) {
    var stage = document.querySelector('.tv-stage');
    if (!scene) {
      scene = el('div', 'sy-scene');
      scene.setAttribute('aria-hidden', 'true');
      el('div', 'sy-sky', null, scene);
      el('div', 'sy-mind sy-mind--a', null, scene);
      el('div', 'sy-mind sy-mind--b', null, scene);
      el('div', 'sy-dots', null, scene);
      el('div', 'sy-vignette', null, scene);
      stage.insertBefore(scene, stage.firstChild);
    }
    var b = document.body.classList;
    b.add('look-sync');
    b.toggle('sy-hero', !!(opts && opts.hero));
    b.toggle('sy-calm', !!(opts && opts.calm));
  };

  /* ---------------------------------------------------------------- widgets */
  A.optionRow = function (label, onPick, id) {
    var b = el('div', 'tv-btn tv-btn--wide tv-btn--left sy-opt');
    b.setAttribute('data-focus', '');
    if (id) { b.setAttribute('data-id', id); }
    b.labelEl = el('span', 'sy-opt-label', label, b);
    b.note = el('span', 'tv-btn-note', '', b);
    b.addEventListener('click', function () { onPick(b); });
    return b;
  };
  A.disable = function (node, off) {
    node.classList.toggle('is-disabled', !!off);
    if (off) { node.setAttribute('data-disabled', ''); } else { node.removeAttribute('data-disabled'); }
  };
  /* the logo: two overlapping circles with a spark where they meet, and the name */
  A.venn = function (parent, cls) {
    var v = el('div', 'sy-venn' + (cls ? ' ' + cls : ''), null, parent);
    el('div', 'sy-venn-a', null, v);
    el('div', 'sy-venn-b', null, v);
    el('div', 'sy-venn-spark', null, v);
    return v;
  };
  A.wordmark = function (parent, small) {
    var w = el('div', 'sy-wordmark' + (small ? ' is-small' : ''), null, parent);
    A.venn(w, 'sy-wm-venn');
    var t = el('div', 'sy-wm-text', null, w);
    el('div', 'sy-wm-top', L('Ассоциации', 'Think'), t);
    el('div', 'sy-wm-main', L('СИНХРОН', 'ALIKE'), t);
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
        L('Телевизор показывает вопрос: «Что бывает красным?», «Фрукт», «Кошка и …». Каждый тайно пишет на телефоне одно слово — то, которое, как ему кажется, напишут и остальные.', 'The TV shows a prompt: “Something red”, “A fruit”, “Salt and …”. Everyone secretly types one word on their phone — the one they think the others will write too.'),
        L('Когда все ответили (или вышло время), карточки переворачиваются по одной, а одинаковые ответы слетаются вместе и светятся. Очки — за совпадения.', 'When everyone has answered (or time is up), the cards flip one by one and the matching answers fly together and glow. You score for matching.'),
        L('Думать надо не «как лучше», а «как все»: на «Фрукт» скорее напишут «яблоко», чем «маракуйя».', 'Don\'t think “what\'s best” — think “what will everyone say”: for “A fruit” people write “apple” far more often than “passion fruit”.')] },
      { id: 'modes', t: L('Режимы', 'Modes'), p: [
        L('«Синхрон»: ', '“In sync”: ') + A.modeHelp('sync'),
        L('«Пара»: ', '“Pair”: ') + A.modeHelp('pair'),
        L('«Цепочка»: ', '“Chain”: ') + A.modeHelp('chain'),
        L('«С подсказкой»: ', '“Meet in the middle”: ') + A.modeHelp('hint')] },
      { id: 'same', t: L('Что считается одинаковым', 'What counts as the same'), p: [
        L('Регистр, ё/е, кавычки и знаки, пробелы и дефисы не важны: «Нью-Йорк» = «нью йорк». Простые окончания тоже: «яблоко» = «яблоки», «красный» = «красная».', 'Case, quotes and punctuation, spaces and hyphens don\'t matter: “New-York” = “new york”. Simple endings don\'t either: “apple” = “apples”.'),
        L('Опечатки прощаются (можно выключить): одна в слове из 4–7 букв, две в длинном, если первая буква та же. Встроенный список синонимов: «томат» = «помидор».', 'Typos are forgiven (you can switch it off): one in a word of 4–7 letters, two in a longer one, if the first letter is the same. A built-in list of synonyms: “mum” = “mom”.'),
        L('Спорное — решаете вы: после вскрытия любой игрок может нажать «Моё слово — то же, что…», выбрать чужой ответ, и остальные голосуют «Считать одинаковыми?». Похожие слова («кошка» и «кошечка») телевизор предлагает сам. С ведущим решает ведущий, с пульта — кнопки на экране.', 'The rest is up to you: after the reveal any player can press “My word means the same as…”, pick another answer, and the others vote “Count them as the same?”. The TV suggests look-alikes itself (“cat” and “kitty”). With a host, the host decides; on the remote, the buttons on the screen.')] },
      { id: 'phones', t: L('Телефоны', 'Phones'), p: [
        L('От 2 до 8 игроков, каждый со своего телефона по QR-коду. Вдвоём тоже отлично — попробуйте режим «Пара». Остальные могут смотреть как зрители и отправлять реакции на экран.', '2 to 8 players, each on their own phone by the QR code. Two is great too — try the “Pair” mode. Anyone else can watch as a spectator and send reactions to the screen.'),
        L('На телефоне — вопрос, большое поле для слова и таймер. После ответа видно своё слово, его можно изменить, пока время не вышло.', 'The phone shows the prompt, a big field for the word and the timer. After answering you see your word, and you can change it until time is up.'),
        L('Ведущий (кнопка на телефоне в комнате ожидания) меняет правила и начинает игру с телефона, жмёт «Дальше» и решает спорные совпадения. Он тоже играет. Без ведущего «Дальше» решает большинство.', 'The host (a button on the phone in the lobby) changes the rules and starts the game from their phone, presses “Next” and settles disputed matches. The host plays too. With no host, “Next” is decided by the majority.')] },
      { id: 'remote', t: L('Пульт', 'The remote'), p: [
        L('Пультом: «Начать», правила и ведущий — в комнате ожидания; во время ответа «Открыть ответы» и «+15 с»; после вскрытия «Дальше», «Объединить…» (выбрать два ответа — и они засчитаются как один) и решение спорных совпадений.', 'With the remote: “Start”, the rules and the host in the lobby; while answering “Reveal now” and “+15 s”; after the reveal “Next”, “Merge…” (pick two answers and they count as one) and a decision on disputed matches.'),
        L('Назад — пауза и меню (правила, исключить игрока, закончить партию). Play/Pause ставит паузу: таймер стоит, телефоны ждут.', 'Back pauses and opens the menu (rules, remove a player, end the game). Play/Pause pauses: the timer stops, the phones wait.'),
        L('Игрок без телефона может играть с пульта (в правилах партии): он пишет слово на экранной клавиатуре, буквы скрыты точками.', 'A player without a phone can play on the remote (in the game rules): they type on the on-screen keyboard and the letters are hidden as dots.')] }
    ];
  };

  /* ------------------------------------------------------------------ home */
  TV.screen('home', {
    render: function (root) {
      root.classList.add('sy-home-screen');
      var ui = TV.layout(root, { title: A.title(), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('открыть', 'open')], [L('Назад', 'Back'), L('выход', 'exit')]] });
      ui.right.appendChild(langButton('tv-btn--small sy-lang'));
      this.chipHub = el('div', 'tv-chip sy-hubchip', L('Хаб: проверяем…', 'Hub: checking…'), ui.right);
      var home = el('div', 'sy-home', null, ui.body);
      var left = el('div', 'sy-home-left', null, home);
      el('div', 'tv-eyebrow', L('Думай как все · 2–8 игроков', 'Think like everyone · 2–8 players'), left);
      A.wordmark(left);
      el('p', 'tv-lead sy-home-lead', L('Телевизор задаёт вопрос, каждый тайно пишет на телефоне одно слово. Открываем карточки — и одинаковые ответы слетаются вместе. Кто думает как все, тот и выигрывает.',
        'The TV asks, everyone secretly types one word on their phone. The cards flip — and the matching answers fly together. Whoever thinks like everyone else wins.'), left);
      this.stats = el('div', 'tv-chips sy-home-stats', null, left);
      var menu = el('div', 'sy-home-menu tv-stagger', null, home);
      var play = el('div', 'tv-tile sy-play tv-anim-rise', null, menu);
      play.setAttribute('data-focus', ''); play.setAttribute('data-id', 'play'); play.setAttribute('data-action', 'play'); play.setAttribute('data-autofocus', '');
      var art = el('div', 'sy-play-art', null, play);
      var c1 = el('div', 'sy-mini-card is-a', null, art), c2 = el('div', 'sy-mini-card is-b', null, art);
      el('span', '', L('Снег', 'Snow'), c1); el('span', '', L('Снег', 'Snow'), c2);
      var tx = el('div', 'sy-play-text', null, play);
      el('div', 'tv-tile-title', L('Играть', 'Play'), tx);
      this.playSub = el('div', 'tv-tile-sub', '', tx);
      var row = el('div', 'sy-home-row', null, menu);
      row.appendChild(this.small(L('Как играть', 'How to play'), L('Режимы и совпадения', 'Modes and matching'), 'howto'));
      row.appendChild(this.small(L('Настройки', 'Settings'), L('Правила, темы, звук', 'Rules, topics, sound'), 'settings'));
      this.play = play;
      this.paint();
    },
    small: function (title, sub, id) {
      var t = el('div', 'tv-tile tv-tile--row sy-small tv-anim-rise', [el('div', 'sy-small-text', [el('div', 'tv-tile-title', title), el('div', 'tv-tile-sub', sub)])]);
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
      this.chipHub.className = 'tv-chip sy-hubchip' + (hub.ok ? ' is-ok' : (hub.ok === false ? ' is-down' : ''));
      this.chipHub.textContent = hub.ok ? L('Хаб на связи', 'Hub online') : (hub.ok === false ? L('Хаб недоступен', 'Hub unavailable') : L('Хаб: проверяем…', 'Hub: checking…'));
      this.play.classList.toggle('is-unavail', hub.ok === false);
      if (hub.ok === false) { this.playSub.textContent = L('Нужен сервер игр — он не отвечает. OK — проверить ещё раз', 'Needs the game server — it isn\'t responding. OK — check again'); }
      else if (saved) { this.playSub.textContent = L('Продолжить партию · код ', 'Continue the game · code ') + saved.code; }
      else { this.playSub.textContent = L('Вопрос — на экране, слово — на телефоне', 'The prompt on the screen, your word on your phone'); }
      TV.clear(this.stats);
      if (st.games) {
        el('div', 'tv-chip', [L('Партий', 'Games'), el('b', '', String(st.games))], this.stats);
        el('div', 'tv-chip', [L('Совпадений', 'Matches'), el('b', '', String(st.matches || 0))], this.stats);
        el('div', 'tv-chip', [L('Полный синхрон', 'Perfect sync'), el('b', '', String(st.full || 0))], this.stats);
      } else {
        el('div', 'tv-chip', [L('Игроков', 'Players'), el('b', '', '2–8')], this.stats);
        el('div', 'tv-chip', [L('Вопросов', 'Prompts'), el('b', '', String(S.count(LANG)))], this.stats);
        el('div', 'tv-chip', [L('Режимов', 'Modes'), el('b', '', String(S.MODES.length))], this.stats);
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
          text: L('В «Синхрон» играют с телефонами: каждый пишет своё слово тайно. Для этого нужен сервер игр по адресу ', 'Think Alike is played with phones: everyone types their word in secret. That needs the game server at ') + A.hubHost() +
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
      var wrap = el('div', 'sy-howto', null, ui.body);
      var list = el('div', 'sy-howto-list', null, wrap);
      this.page = el('div', 'sy-panel sy-howto-page tv-scroll', null, wrap);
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
      el('div', 'tv-h2 sy-howto-title', s.t, this.page);
      if (id === 'idea') {
        var ex = el('div', 'sy-howto-ex', null, this.page);
        var words = [L('Яблоко', 'Apple'), L('Яблоко', 'Apple'), L('Груша', 'Pear')];
        for (var i = 0; i < words.length; i++) { var c = el('div', 'sy-mini-card' + (i < 2 ? ' is-match' : ''), null, ex); el('span', '', words[i], c); }
        el('div', 'sy-howto-ex-note', L('«Фрукт»: двое совпали — по 3 очка', '“A fruit”: two matched — 3 points each'), ex);
      }
      for (var j = 0; j < s.p.length; j++) { el('p', 'sy-howto-p', s.p[j], this.page); }
      this.page.scrollTop = 0;
    },
    onShow: function () { A.look(); }
  });

  /* --------------------------------------------------------------- settings */
  TV.screen('settings', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { title: A.title(), sub: L('Настройки', 'Settings'), hints: [['▲ ▼', L('выбор', 'select')], ['OK', L('изменить', 'change')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var wrap = el('div', 'sy-settings', null, ui.body);
      var list = el('div', 'sy-settings-list', null, wrap);
      var side = el('div', 'sy-panel sy-settings-side', null, wrap);
      this.rows = {
        lang: A.optionRow('Language / Язык', function () { setLang(LANG === 'en' ? 'ru' : 'en'); }, 'lang-row'),
        sound: A.optionRow(L('Звук', 'Sound'), function () { TV.sound(!TV.sound()); self.paint(); }, 'sound'),
        game: A.optionRow(L('Правила партии', 'Game rules'), function () { TV.go('options'); }, 'game'),
        cats: A.optionRow(L('Категории вопросов', 'Prompt categories'), function () { TV.go('cats'); }, 'cats'),
        hub: A.optionRow(L('Хаб', 'Hub'), function () { self.rows.hub.note.textContent = L('проверяем…', 'checking…'); A.checkHub(function () { if (TV.current().name === 'settings') { self.paint(); } }); }, 'hub'),
        addr: A.optionRow(L('Адрес хаба', 'Hub address'), function () { TV.go('hubaddr'); }, 'addr'),
        stats: A.optionRow(L('Сбросить статистику', 'Reset statistics'), function () {
          TV.dialog({ title: L('Сбросить статистику?', 'Reset statistics?'), text: L('Счёт партий и совпадений обнулится.', 'The counts of games and matches will be set to zero.'),
                      buttons: [{ label: L('Нет', 'No'), primary: true }, { label: L('Сбросить', 'Reset'), onPick: function () { TV.store.remove('stats'); self.paint(); TV.toast(L('Статистика сброшена', 'Statistics reset')); } }] });
        }, 'stats')
      };
      this.rows.lang.setAttribute('data-autofocus', '');
      for (var k in this.rows) { if (this.rows.hasOwnProperty(k)) { list.appendChild(this.rows[k]); } }
      el('div', 'tv-eyebrow', L('Счёт', 'Statistics'), side);
      this.statEl = el('p', 'sy-side-text', '', side);
      el('div', 'tv-eyebrow tv-mt-2', L('Телефоны', 'Phones'), side);
      el('p', 'sy-side-text', L('Игроки сканируют QR-код в комнате ожидания или открывают адрес хаба и вводят код.', 'Players scan the QR code in the lobby, or open the hub address and type the code.'), side);
      this.paint();
    },
    onShow: function () { A.look(); this.paint(); },
    paint: function () {
      var r = this.rows, st = TV.store.get('stats', {}) || {};
      r.lang.note.textContent = LANG === 'en' ? 'English' : 'Русский';
      r.sound.note.textContent = TV.sound() ? L('включён', 'on') : L('выключен', 'off');
      r.game.note.textContent = A.modeName(A.cfg.mode);
      r.cats.note.textContent = A.catsText();
      r.hub.note.textContent = A.hub.ok ? L('на связи', 'online') : (A.hub.ok === false ? L('не отвечает', 'not responding') : L('не проверен', 'not checked'));
      r.addr.note.textContent = A.hubHost();
      r.stats.note.textContent = st.games ? String(st.games) : L('пусто', 'empty');
      this.statEl.textContent = L('Партий: ', 'Games: ') + (st.games || 0) + L(' · раундов: ', ' · rounds: ') + (st.rounds || 0) +
        L(' · совпадений: ', ' · matches: ') + (st.matches || 0) + L(' · полный синхрон: ', ' · perfect sync: ') + (st.full || 0) + '.';
    }
  });

  /* ------------------------------------------------------------ hub address */
  var EXAMPLE_HUB = '192.168.1.10:8787';
  TV.screen('hubaddr', {
    render: function (root) {
      var self = this;
      this.value = A.hubHost();
      var ui = TV.layout(root, { title: A.title(), sub: L('Адрес хаба', 'Hub address'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], ['0–9', L('цифры', 'digits')], [L('Назад', 'Back'), L('отмена', 'cancel')]] });
      var wrap = el('div', 'sy-addr', null, ui.body);
      var left = el('div', 'sy-addr-left', null, wrap);
      el('div', 'tv-eyebrow', L('Адрес сервера игр', 'Game server address'), left);
      this.display = el('div', 'sy-addr-display', '', left);
      el('p', 'tv-text tv-dim tv-mt-2', L('IP-адрес и порт сервера в домашней сети, например ', 'The server\'s IP address and port on your home network, e.g. ') + EXAMPLE_HUB + L('. Этот же адрес открывают телефоны.', '. Phones open the same address.'), left);
      var row = el('div', 'tv-row tv-mt-3', null, left);
      row.appendChild(TV.button(L('Сохранить', 'Save'), function () { self.save(); }, 'tv-btn--primary', { id: 'save' }));
      row.appendChild(TV.button(L('Стереть', 'Clear'), function () { self.value = ''; self.paint(); }, '', { id: 'clear' }));
      var pad = el('div', 'sy-addr-pad', null, wrap);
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

  /* ------------------------------------------------------- game rules */
  TV.screen('options', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { title: A.title(), sub: L('Правила партии', 'Game rules'), hints: [['▲ ▼', L('выбор', 'select')], ['OK', L('изменить', 'change')], [L('Назад', 'Back'), L('назад', 'back')]] });
      var wrap = el('div', 'sy-settings', null, ui.body);
      var list = el('div', 'sy-settings-list sy-settings-list--tight', null, wrap);
      this.side = el('div', 'sy-panel sy-settings-side', null, wrap);
      this.rows = {};
      A.ROWS.forEach(function (k) {
        var row = A.optionRow(A.rowLabel(k), function () {
          if (A.party.inGame()) { TV.sfx('bad'); TV.toast(L('Правила меняются между партиями', 'The rules change between games')); return; }
          if (k === 'cats') { TV.go('cats'); return; }
          A.rowNext(k); self.paint(); self.explain(k); A.party.repaint();
        }, k);
        self.rows[k] = row;
        list.appendChild(row);
      });
      this.rows.mode.setAttribute('data-autofocus', '');
      this.sideTitle = el('div', 'tv-eyebrow', '', this.side);
      this.sideText = el('p', 'sy-side-text', '', this.side);
      this.note = el('p', 'sy-side-note', '', this.side);
      list.addEventListener('tv:focus', function (e) { self.explain(e.target.getAttribute('data-id')); });
      this.paint();
    },
    onShow: function () { A.look(); this.paint(); var f = TV.focused(); this.explain(f && f.getAttribute('data-id')); },
    paint: function () {
      for (var k in this.rows) {
        if (this.rows.hasOwnProperty(k)) {
          this.rows[k].labelEl.textContent = A.rowLabel(k);
          this.rows[k].note.textContent = A.rowValue(k);
          this.rows[k].classList.toggle('is-locked', A.party.inGame());
        }
      }
      this.note.textContent = A.party.inGame() ? L('Идёт партия: новые правила — со следующей.', 'A game is on: new rules apply from the next one.') : '';
    },
    explain: function (k) {
      if (!k || !this.rows[k]) { k = 'mode'; }
      this.sideTitle.textContent = A.rowLabel(k);
      this.sideText.textContent = A.rowHelp(k);
    }
  });

  /* ------------------------------------------------------- categories */
  TV.screen('cats', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { title: A.title(), sub: L('Категории вопросов', 'Prompt categories'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('вкл / выкл', 'on / off')], [L('Назад', 'Back'), L('готово', 'done')]] });
      var wrap = el('div', 'sy-cats', null, ui.body);
      this.grid = el('div', 'sy-cats-grid', null, wrap);
      var side = el('div', 'sy-cats-side', null, wrap);
      this.count = el('div', 'sy-cats-count', '', side);
      el('p', 'sy-side-text', L('Вопросы каждой темы — в отдельном файле (src/prompts), их легко дополнить: формат в README. Набор «Новый год» — праздничный.', 'Each topic\'s prompts live in their own file (src/prompts) and are easy to extend: the format is in the README. “New Year” is the holiday set.'), side);
      var row = el('div', 'sy-cats-btns', null, side);
      row.appendChild(TV.button(L('Все', 'All'), function () { A.cfg.cats = null; self.save(); }, 'tv-btn--small', { id: 'all' }));
      row.appendChild(TV.button(L('Без праздничных', 'No holiday set'), function () { A.cfg.cats = S.CATS[LANG].filter(function (c) { return S.BANK[LANG][c].set !== 'ny'; }); self.save(); }, 'tv-btn--small', { id: 'noholiday' }));
      row.appendChild(TV.button(L('Только «Новый год»', 'Only “New Year”'), function () { A.cfg.cats = S.CATS[LANG].filter(function (c) { return S.BANK[LANG][c].set === 'ny'; }); self.save(); }, 'tv-btn--small', { id: 'onlyny' }));
      this.tiles = {};
      S.CATS[LANG].forEach(function (id, i) {
        var c = S.BANK[LANG][id], t = el('div', 'sy-cat' + (c.set === 'ny' ? ' is-ny' : ''), null, self.grid);
        t.setAttribute('data-focus', ''); t.setAttribute('data-id', 'cat-' + id);
        if (!i) { t.setAttribute('data-autofocus', ''); }
        el('span', 'sy-cat-box', '', t);
        var tx = el('span', 'sy-cat-text', null, t);
        el('span', 'sy-cat-name', c.name, tx);
        t.countEl = el('span', 'sy-cat-n', '', tx);
        t.addEventListener('click', function () { self.toggle(id); });
        self.tiles[id] = t;
      });
      this.paint();
    },
    toggle: function (id) {
      if (A.party.inGame()) { TV.sfx('bad'); TV.toast(L('Темы меняются между партиями', 'Topics change between games')); return; }
      var all = S.CATS[LANG], on = A.cfg.cats ? A.cfg.cats.slice() : all.slice(), i = on.indexOf(id);
      if (i >= 0) {
        if (on.length === 1) { TV.sfx('bad'); TV.toast(L('Нужна хотя бы одна тема', 'Keep at least one topic')); return; }
        on.splice(i, 1);
      } else { on.push(id); }
      on = all.filter(function (c) { return on.indexOf(c) >= 0; });
      A.cfg.cats = on.length === all.length ? null : on;
      this.save();
    },
    save: function () { A.saveCfg(); this.paint(); A.party.repaint(); },
    paint: function () {
      var on = A.cfg.cats, self = this;
      S.CATS[LANG].forEach(function (id) {
        var t = self.tiles[id], yes = !on || on.indexOf(id) >= 0;
        t.classList.toggle('is-on', yes);
        t.countEl.textContent = S.count(LANG, [id], A.cfg.level) + ' ' + L('вопр.', 'prompts');
      });
      this.count.textContent = L('Вопросов: ', 'Prompts: ') + A.prompts() + (A.cfg.level ? ' · ' + L('сложность ', 'level ') + A.levelName(A.cfg.level) : '');
    },
    onShow: function () { A.look(); this.paint(); }
  });

  return A;
})();
