/* «Насколько ты меня знаешь» / How Well Do You Know Me — app state, game rules, the cosy scene behind every screen, the
   wordmark, sounds and the menu screens: home, how to play, settings, hub address, game rules, categories. The game
   with phones is in play.js. */
var Km = (function () {
  'use strict';
  var K = Knowme, el = TV.el, A = {};
  A.GAME = 'knowme';
  K.setLang(LANG);

  /* -------------------------------------------------------------- settings */
  A.TIMERS = [30, 45, 60, 90, 0];
  A.DEFAULTS = { mode: 'crowd', laps: 1, rounds: 8, wrounds: 5, timer: 45, depth: 0, adult: false, typos: true, remote: false, cats: null };
  A.cfg = null;
  A.loadCfg = function () {
    var c = TV.store.get('cfg', null) || {}, k;
    A.cfg = {};
    for (k in A.DEFAULTS) { if (A.DEFAULTS.hasOwnProperty(k)) { A.cfg[k] = c.hasOwnProperty(k) ? c[k] : A.DEFAULTS[k]; } }
    var C = A.cfg;
    if (K.MODES.indexOf(C.mode) < 0) { C.mode = 'crowd'; }
    C.laps = K.LAPS.indexOf(+C.laps) >= 0 ? +C.laps : 1;
    C.rounds = K.ROUNDS.indexOf(+C.rounds) >= 0 ? +C.rounds : 8;
    C.wrounds = K.WROUNDS.indexOf(+C.wrounds) >= 0 ? +C.wrounds : 5;
    C.timer = A.TIMERS.indexOf(+C.timer) >= 0 ? +C.timer : 45;
    C.depth = K.DEPTHS.indexOf(+C.depth) >= 0 ? +C.depth : 0;
    C.adult = !!C.adult; C.typos = C.typos !== false; C.remote = !!C.remote;
    if (C.cats && !(C.cats instanceof Array)) { C.cats = null; }
    if (C.cats) { C.cats = C.cats.filter(function (id) { return !!K.BANK[LANG][id]; }); if (!C.cats.length || C.cats.length === K.CATS[LANG].length) { C.cats = null; } }
  };
  A.saveCfg = function () { TV.store.set('cfg', A.cfg); };
  A.cycle = function (list, v) { var i = list.indexOf(v); return list[(i + 1) % list.length]; };
  A.title = function () { return L('Насколько ты меня знаешь', 'How Well Do You Know Me'); };
  A.short = function () { return L('Знаешь меня?', 'Know me?'); };

  A.modeName = function (m) { return { crowd: L('Компания', 'Party'), pair: L('Пара', 'Couple'), who: L('Кто это сказал?', 'Who said it?'), scale: L('Шкала', 'Scale') }[m] || m; };
  A.modeHelp = function (m) {
    return {
      crowd: L('По очереди каждый становится героем раунда. Герой тайно отвечает о себе, остальные угадывают его ответ. Угадал — 2 очка. Близкий ответ («пицца» и «пицца с ананасами») герой может засчитать на своём телефоне.',
               'Everyone takes a turn as the hero of the round. The hero secretly answers about themselves; the others guess the hero\'s answer. A right guess is 2 points. The hero can accept a close answer (“pizza” for “pineapple pizza”) on their phone.'),
      pair: L('Для двоих. Каждый раунд оба отвечают на один вопрос о себе и угадывают ответ другого. Угадал — очко. В конце — «совместимость» в процентах и вердикт.',
              'For two. Every round you both answer the same question about yourselves and guess the other\'s answer. A right guess is a point. At the end: your “compatibility” in per cent and a verdict.'),
      who: L('Все отвечают о себе — анонимно. Телевизор показывает ответы без имён, и каждый угадывает, кто что написал. Угадал автора — 2 очка. От 3 игроков.',
             'Everyone answers about themselves — anonymously. The TV shows the answers without names and everyone guesses who wrote which. Each right author is 2 points. 3 players or more.'),
      scale: L('Герой ставит себя на шкалу от 1 до 10: «Насколько ты любишь ужастики?». Остальные угадывают число: точно — 3 очка, на 1 мимо — 2, на 2 мимо — 1.',
               'The hero puts themselves on a scale from 1 to 10: “How much do you love horror films?”. The others guess the number: exact — 3 points, one off — 2, two off — 1.')
    }[m];
  };
  A.depthName = function (v) { return [L('любые', 'any'), L('лёгкие', 'light'), L('обычные', 'medium'), L('глубокие', 'deep')][v] || ''; };
  A.roundsText = function (C) {
    C = C || A.cfg;
    if (C.mode === 'pair') { return C.rounds + ' ' + K.plural(C.rounds, L('вопрос', 'question'), L('вопроса', 'questions'), L('вопросов', 'questions')); }
    if (C.mode === 'who') { return C.wrounds + ' ' + K.plural(C.wrounds, L('раунд', 'round'), L('раунда', 'rounds'), L('раундов', 'rounds')); }
    return C.laps === 1 ? L('1 круг: каждый — герой один раз', '1 lap: everyone is the hero once') : C.laps + L(' круга: каждый — герой ' + C.laps + ' раза', ' laps: everyone is the hero ' + C.laps + ' times');
  };
  A.catsText = function () {
    var C = A.cfg, all = K.CATS[LANG];
    if (!C.cats) { return L('все', 'all') + ' (' + K.catsOf(LANG, null, C.mode === 'pair').length + ')'; }
    return C.cats.length + L(' из ', ' of ') + all.length;
  };
  A.filter = function (C) { C = C || A.cfg; return { cats: C.cats, depth: C.depth, adult: C.adult, kind: K.kindOf(C.mode), pair: C.mode === 'pair' }; };
  A.questions = function () { return K.count(LANG, A.filter()); };

  A.ROWS = ['mode', 'rounds', 'timer', 'depth', 'adult', 'cats', 'typos', 'remote'];
  A.HOST_ROWS = ['mode', 'rounds', 'timer', 'depth', 'adult'];
  A.rowLabel = function (k) {
    var m = A.cfg.mode;
    return { mode: L('Режим', 'Mode'), rounds: m === 'pair' ? L('Вопросов', 'Questions') : (m === 'who' ? L('Раундов', 'Rounds') : L('Кругов', 'Laps')),
             timer: L('Время на ответ', 'Time to answer'), depth: L('Вопросы', 'Questions'), adult: L('Только для взрослых', 'Grown-ups only'),
             cats: L('Категории', 'Categories'), typos: L('Прощать опечатки', 'Forgive typos'), remote: L('Игрок с пульта', 'A player on the remote') }[k];
  };
  A.rowValue = function (k) {
    var C = A.cfg, on = L('вкл', 'on'), off = L('выкл', 'off');
    if (k === 'mode') { return A.modeName(C.mode); }
    if (k === 'rounds') { return C.mode === 'pair' ? String(C.rounds) : (C.mode === 'who' ? String(C.wrounds) : String(C.laps)); }
    if (k === 'timer') { return C.timer ? C.timer + L(' с', ' s') : L('без таймера', 'no timer'); }
    if (k === 'depth') { return A.depthName(C.depth); }
    if (k === 'cats') { return A.catsText(); }
    if (k === 'adult') { return C.adult ? L('вкл (без пошлости)', 'on (nothing rude)') : off; }
    return C[k] ? on : off;
  };
  A.rowNext = function (k) {
    var C = A.cfg;
    if (k === 'mode') { C.mode = A.cycle(K.MODES, C.mode); }
    else if (k === 'rounds') { if (C.mode === 'pair') { C.rounds = A.cycle(K.ROUNDS, C.rounds); } else if (C.mode === 'who') { C.wrounds = A.cycle(K.WROUNDS, C.wrounds); } else { C.laps = A.cycle(K.LAPS, C.laps); } }
    else if (k === 'timer') { C.timer = A.cycle(A.TIMERS, C.timer); }
    else if (k === 'depth') { C.depth = (C.depth + 1) % K.DEPTHS.length; }
    else if (k === 'cats') { return; }
    else { C[k] = !C[k]; }
    A.saveCfg();
  };
  A.rowHelp = function (k) {
    var C = A.cfg;
    return {
      mode: A.modeName(C.mode) + '. ' + A.modeHelp(C.mode),
      rounds: C.mode === 'pair' ? L('Сколько вопросов в партии. На каждый вы оба отвечаете о себе и угадываете друг друга.', 'How many questions a game has. For each you both answer about yourselves and guess each other.')
            : (C.mode === 'who' ? L('Сколько вопросов в партии. В каждом раунде все отвечают, а потом угадывают авторов.', 'How many questions a game has. Every round everyone answers, then guesses the authors.')
              : L('Круг — каждый игрок один раз герой. С пятью игроками один круг — пять вопросов.', 'A lap: every player is the hero once. With five players one lap is five questions.')),
      timer: L('Сколько секунд на ответ и на угадывание. Без таймера игра ждёт всех (или «Открыть ответы» с пульта).', 'How many seconds there are to answer and to guess. With no timer the game waits for everyone (or “Reveal now” on the remote).'),
      depth: L('Лёгкие — «Кошки или собаки?», обычные — «Что ты возьмёшь на необитаемый остров?», глубокие — «Чем ты гордишься больше всего?». Вопросов сейчас: ', 'Light: “Cats or dogs?”, medium: “What would you take to a desert island?”, deep: “What are you proudest of?”. Questions now: ') + A.questions() + '.',
      adult: L('Добавляет вопросы поглубже — для пар и взрослых компаний: о мечтах, страхах, признаниях. Ничего пошлого. По умолчанию выключено: вопросы подходят для всей семьи.', 'Adds deeper questions for couples and grown-up company: dreams, fears, confessions. Nothing rude. Off by default: the questions suit the whole family.'),
      cats: L('Какие темы брать: для пары, для друзей, для семьи и детей, о детстве, еда, путешествия, мечты, «Если бы…», фильмы и музыка, работа, смешные, новогодние. OK — открыть список.', 'Which topics to use: couples, friends, family and kids, childhood, food, travel, dreams, “What if…”, films and music, work, funny, the New Year set. OK opens the list.'),
      typos: L('«Пицца» = «пиццу» = «Пица»: регистр, окончания и одна-две опечатки не важны. Близкие ответы решает герой — «засчитать?».', '“Pizza” = “pizzas” = “piza”: case, endings and a typo or two don\'t matter. The hero decides on close answers — “accept?”.'),
      remote: L('Ещё один игрок без телефона: пишет ответ на экранной клавиатуре телевизора стрелками пульта (буквы скрыты точками). Лучше, когда остальные не смотрят на экран.', 'One more player without a phone: types the answer on the TV\'s on-screen keyboard with the remote\'s arrows (the letters are hidden as dots). Best when the others look away.')
    }[k];
  };
  /* short labels for the host's phone */
  A.rowShort = function (k) {
    var C = A.cfg, off = L('выкл', 'off');
    return {
      mode: L('Режим: ', 'Mode: ') + A.modeName(C.mode),
      rounds: A.rowLabel('rounds') + ': ' + A.rowValue('rounds'),
      timer: L('Время: ', 'Time: ') + (C.timer ? C.timer + L(' с', ' s') : L('нет', 'off')),
      depth: L('Вопросы: ', 'Questions: ') + A.depthName(C.depth),
      adult: L('Для взрослых: ', 'Grown-ups: ') + (C.adult ? L('вкл', 'on') : off)
    }[k];
  };
  A.optsSummary = function () {
    var C = A.cfg;
    return A.modeName(C.mode) + ' · ' + A.roundsText(C) + ' · ' + (C.timer ? C.timer + L(' с на ответ', ' s to answer') : L('без таймера', 'no timer')) +
      (C.depth ? ' · ' + A.depthName(C.depth) : '') + (C.adult ? ' · ' + L('для взрослых', 'grown-ups') : '');
  };
  A.catName = function (id) { var c = K.BANK[LANG][id]; return c ? c.name : ''; };
  A.catIcon = function (id) { var c = K.BANK[LANG][id]; return c ? c.icon : ''; };

  /* the questions this TV asked before (ids only, never the answers): no repeats across evenings */
  A.SEEN_MAX = 2400;
  A.seen = function () { var s = TV.store.get('seen', null) || {}; return s[LANG] instanceof Array ? s[LANG] : []; };
  A.markSeen = function (ids, reset) {
    var s = TV.store.get('seen', null) || {}, list = s[LANG] instanceof Array ? s[LANG] : [], i;
    if (reset) { var drop = {}; for (i = 0; i < reset.length; i++) { drop[reset[i]] = 1; } list = list.filter(function (x) { return !drop[x]; }); }
    for (i = 0; i < ids.length; i++) { if (list.indexOf(ids[i]) < 0) { list.push(ids[i]); } }
    while (list.length > A.SEEN_MAX) { list.shift(); }
    s[LANG] = list;
    TV.store.set('seen', s);
  };

  /* player colours: stable per seat (index into this list) — warm and soft */
  A.COLORS = ['#ef7b6a', '#5fa8d3', '#f2b544', '#7fbf7a', '#b58ad6', '#f08fb1', '#4fb8a8', '#d9894a'];
  A.color = function (i) { return A.COLORS[((i % A.COLORS.length) + A.COLORS.length) % A.COLORS.length]; };

  /* ---------------------------------------------------------------- sounds
     Synthesised cues; silent when the kit sound is off. */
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
  A.cue = function (name) {
    if (!TV.sound()) { return; }
    var C = {
      flip: [['triangle', 700, 0, 0.05, 0.03, 460], ['sine', 1400, 0.01, 0.04, 0.012]],
      match: [['triangle', 659, 0, 0.16, 0.05], ['triangle', 880, 0.09, 0.2, 0.05], ['sine', 1319, 0.18, 0.32, 0.03]],
      near: [['sine', 587, 0, 0.14, 0.04], ['sine', 698, 0.1, 0.18, 0.035]],
      miss: [['sine', 330, 0, 0.16, 0.04, 262]],
      hero: [['sine', 392, 0, 0.2, 0.045], ['sine', 523, 0.14, 0.2, 0.045], ['sine', 659, 0.28, 0.36, 0.04]],
      tick: [['square', 1320, 0, 0.035, 0.025]],
      last: [['square', 1760, 0, 0.05, 0.03]],
      answer: [['sine', 988, 0, 0.08, 0.03], ['sine', 1319, 0.05, 0.1, 0.025]],
      accept: [['triangle', 523, 0, 0.12, 0.05, 784], ['triangle', 784, 0.1, 0.22, 0.045, 1047]],
      go: [['triangle', 784, 0, 0.1, 0.045], ['triangle', 1175, 0.08, 0.2, 0.045]],
      win: [['triangle', 523, 0, 0.25], ['triangle', 659, 0.18, 0.25], ['triangle', 784, 0.36, 0.25], ['triangle', 1047, 0.54, 0.8]],
      key: [['triangle', 1200, 0, 0.03, 0.02]]
    };
    var sp = C[name];
    if (!sp) { TV.sfx(name); return; }
    tone(sp);
  };

  /* ---------------------------------------------------------------- scene
     One layer behind every screen: a warm evening room — a deep plum-to-amber wall, a garland of warm bulbs along the
     top, soft out-of-focus lights and a wooden table edge at the bottom. The garland twinkles and the lights drift
     only at the «high» graphics level (kit gfx.js); below it everything stands still. */
  var scene = null;
  A.look = function (opts) {
    var stage = document.querySelector('.tv-stage');
    if (!scene) {
      scene = el('div', 'km-scene');
      scene.setAttribute('aria-hidden', 'true');
      el('div', 'km-wall', null, scene);
      var bok = el('div', 'km-bokeh', null, scene);
      for (var i = 0; i < 7; i++) { el('i', 'km-bk km-bk--' + i, null, bok); }
      var gar = el('div', 'km-garland', null, scene);
      el('div', 'km-wire', null, gar);
      for (var j = 0; j < 17; j++) {
        var b = el('i', 'km-bulb km-bulb--' + (j % 4), null, gar);
        b.style.left = (40 + j * 113) + 'px';
        b.style.top = Math.round(30 + 16 * Math.sin(Math.PI * ((j % 6) / 5))) + 'px';
      }
      el('div', 'km-table', null, scene);
      el('div', 'km-vignette', null, scene);
      stage.insertBefore(scene, stage.firstChild);
    }
    var bl = document.body.classList;
    bl.add('look-knowme');
    bl.toggle('km-hero', !!(opts && opts.hero));
    bl.toggle('km-calm', !!(opts && opts.calm));
    if (!(opts && opts.play)) { Gfx.scene('menus'); bl.remove('km-busy'); }
  };
  A.gfxLabel = function () {
    var n = { high: L('высокая', 'high'), low: L('низкая', 'low'), min: L('минимум', 'minimum') };
    return Gfx.mode() === 'auto' ? L('авто · ', 'auto · ') + n[Gfx.level()] : n[Gfx.mode()];
  };

  /* ---------------------------------------------------------------- widgets */
  A.optionRow = function (label, onPick, id) {
    var b = el('div', 'tv-btn tv-btn--wide tv-btn--left km-opt');
    b.setAttribute('data-focus', '');
    if (id) { b.setAttribute('data-id', id); }
    b.labelEl = el('span', 'km-opt-label', label, b);
    b.note = el('span', 'tv-btn-note', '', b);
    b.addEventListener('click', function () { onPick(b); });
    return b;
  };
  A.disable = function (node, off) {
    node.classList.toggle('is-disabled', !!off);
    if (off) { node.setAttribute('data-disabled', ''); } else { node.removeAttribute('data-disabled'); }
  };
  /* a polaroid: a white frame, a «photo» (the player's initial on their colour) and a caption */
  A.polaroid = function (parent, o) {
    var p = el('div', 'km-pola' + (o.cls ? ' ' + o.cls : ''), null, parent);
    var ph = el('div', 'km-pola-photo', null, p);
    ph.style.background = o.color || '#d9b99b';
    el('span', 'km-pola-ini', o.ini || '', ph);
    p.cap = el('div', 'km-pola-cap', o.cap || '', p);
    if (o.rot) { p.style.transform = 'rotate(' + o.rot + 'deg)'; }
    return p;
  };
  /* the logo: two overlapping polaroids and a heart */
  A.logo = function (parent, cls) {
    var v = el('div', 'km-logo' + (cls ? ' ' + cls : ''), null, parent);
    A.polaroid(v, { cls: 'km-logo-a', color: '#ef7b6a', ini: '?', rot: -8 });
    A.polaroid(v, { cls: 'km-logo-b', color: '#5fa8d3', ini: '!', rot: 7 });
    el('div', 'km-heart km-logo-heart', null, v);
    return v;
  };
  A.wordmark = function (parent, small) {
    var w = el('div', 'km-wordmark' + (small ? ' is-small' : ''), null, parent);
    A.logo(w, 'km-wm-logo');
    var t = el('div', 'km-wm-text', null, w);
    el('div', 'km-wm-top', L('Насколько ты', 'How well do you'), t);
    el('div', 'km-wm-main', L('меня знаешь?', 'know me?'), t);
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
        L('Телевизор задаёт вопрос об одном из вас — герое раунда: «Любимое блюдо?», «Чего ты боишься больше всего?», «Что возьмёшь на необитаемый остров?».', 'The TV asks a question about one of you — the hero of the round: “Your favourite food?”, “What are you most afraid of?”, “What would you take to a desert island?”.'),
        L('Герой тайно отвечает на своём телефоне, а остальные пишут, что, по их мнению, ответил герой. Можно написать своё или выбрать из вариантов.', 'The hero answers in secret on their phone, and the others write what they think the hero answered. Type your own answer or pick one of the options.'),
        L('Потом карточки переворачиваются: сначала ответ героя, потом догадки. Совпавшие светятся и рассыпают сердечки. Кто лучше всех знает друзей — тот и победил.', 'Then the cards flip: the hero\'s answer first, then the guesses. The matching ones glow and scatter hearts. Whoever knows their friends best wins.')] },
      { id: 'modes', t: L('Режимы', 'Modes'), p: [
        L('«Компания»: ', '“Party”: ') + A.modeHelp('crowd'),
        L('«Пара»: ', '“Couple”: ') + A.modeHelp('pair'),
        L('«Кто это сказал?»: ', '“Who said it?”: ') + A.modeHelp('who'),
        L('«Шкала»: ', '“Scale”: ') + A.modeHelp('scale')] },
      { id: 'same', t: L('Что засчитывается', 'What counts'), p: [
        L('Регистр, ё/е, кавычки и знаки, окончания и мелкие слова не важны: «на море» = «Море», «пиццу» = «Пицца». Одна-две опечатки прощаются (можно выключить). Встроенные синонимы: «кот» = «кошка», «Дед Мороз» = «Санта».', 'Case, quotes and punctuation, endings and little words don\'t matter: “the sea” = “Sea”, “pizzas” = “Pizza”. A typo or two is forgiven (you can switch it off). Built-in synonyms: “mum” = “mom”, “film” = “movie”.'),
        L('Похожие ответы («пицца» и «пицца с ананасами») помечены «≈»: герой решает на своём телефоне — «засчитать?». Герой может засчитать и любой другой ответ, если считает его верным.', 'Close answers (“pizza” and “pineapple pizza”) are marked “≈”: the hero decides on their phone — “accept?”. The hero may accept any other answer too if they think it\'s right.'),
        L('Вопросы — в тематических наборах. Всё для всей семьи; переключатель «Только для взрослых» добавляет вопросы поглубже для пар — без пошлости. Вопросы не повторяются, пока не закончатся.', 'Questions come in topic sets. Everything suits the whole family; the “Grown-ups only” switch adds deeper questions for couples — nothing rude. Questions don\'t repeat until they run out.')] },
      { id: 'phones', t: L('Телефоны', 'Phones'), p: [
        L('От 2 до 8 игроков, каждый со своего телефона по QR-коду. Вдвоём — режим «Пара». Остальные могут смотреть как зрители и отправлять реакции на экран.', '2 to 8 players, each on their own phone by the QR code. For two: the “Couple” mode. Anyone else can watch as a spectator and send reactions to the screen.'),
        L('Герой видит на телефоне «Ты герой раунда» и отвечает о себе. Остальные видят «Что ответит …?». После вскрытия герой решает, засчитать ли близкие ответы.', 'The hero sees “You\'re the hero of the round” and answers about themselves. The others see “What will … answer?”. After the reveal the hero decides on close answers.'),
        L('Ведущий (кнопка на телефоне в комнате ожидания) меняет правила и начинает игру с телефона, жмёт «Дальше». Он тоже играет. Без ведущего «Дальше» решает большинство.', 'The host (a button on the phone in the lobby) changes the rules and starts the game from their phone and presses “Next”. The host plays too. With no host, “Next” is decided by the majority.'),
        L('Ответы живут только в памяти телевизора и хаба, пока идёт вечер: ничего не сохраняется и никуда не отправляется — только счёт партий без имён и ответов.', 'The answers live only in the memory of the TV and the hub while you play: nothing is kept or sent anywhere — only a count of games, with no names or answers.')] },
      { id: 'remote', t: L('Пульт', 'The remote'), p: [
        L('Пультом: «Начать», правила и ведущий — в комнате ожидания; во время ответа «Открыть ответы» и «+15 с»; после вскрытия «Дальше» и «Засчитать…» (решение за героя, если у него нет телефона).', 'With the remote: “Start”, the rules and the host in the lobby; while answering “Reveal now” and “+15 s”; after the reveal “Next” and “Accept…” (deciding for a hero without a phone).'),
        L('Назад — пауза и меню (правила, исключить игрока, закончить партию). Play/Pause ставит паузу: таймер стоит, телефоны ждут.', 'Back pauses and opens the menu (rules, remove a player, end the game). Play/Pause pauses: the timer stops, the phones wait.'),
        L('Игрок без телефона может играть с пульта (в правилах партии): он пишет ответ на экранной клавиатуре, буквы скрыты точками, или выбирает вариант.', 'A player without a phone can play on the remote (in the game rules): they type on the on-screen keyboard with the letters hidden as dots, or pick an option.')] }
    ];
  };

  /* ------------------------------------------------------------------ home */
  TV.screen('home', {
    render: function (root) {
      root.classList.add('km-home-screen');
      var ui = TV.layout(root, { title: A.title(), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('открыть', 'open')], [L('Назад', 'Back'), L('выход', 'exit')]] });
      ui.right.appendChild(langButton('tv-btn--small km-lang'));
      this.chipHub = el('div', 'tv-chip km-hubchip', L('Хаб: проверяем…', 'Hub: checking…'), ui.right);
      var home = el('div', 'km-home', null, ui.body);
      var left = el('div', 'km-home-left', null, home);
      el('div', 'tv-eyebrow', L('Игра о своих · 2–8 игроков', 'A game about each other · 2–8 players'), left);
      A.wordmark(left);
      el('p', 'tv-lead km-home-lead', L('Телевизор спрашивает об одном из вас, он тайно отвечает на телефоне, а остальные угадывают. Карточки переворачиваются — и становится ясно, кто кого знает лучше всех.',
        'The TV asks about one of you; they answer in secret on their phone and the others guess. The cards flip — and you find out who knows whom best.'), left);
      this.stats = el('div', 'tv-chips km-home-stats', null, left);
      var menu = el('div', 'km-home-menu tv-stagger', null, home);
      var play = el('div', 'tv-tile km-play tv-anim-rise', null, menu);
      play.setAttribute('data-focus', ''); play.setAttribute('data-id', 'play'); play.setAttribute('data-action', 'play'); play.setAttribute('data-autofocus', '');
      var art = el('div', 'km-play-art', null, play);
      A.polaroid(art, { cls: 'km-mini is-a', color: '#ef7b6a', ini: L('А', 'A'), cap: L('Пицца', 'Pizza'), rot: -9 });
      A.polaroid(art, { cls: 'km-mini is-b', color: '#5fa8d3', ini: L('Б', 'B'), cap: L('Пицца!', 'Pizza!'), rot: 8 });
      var tx = el('div', 'km-play-text', null, play);
      el('div', 'tv-tile-title', L('Играть', 'Play'), tx);
      this.playSub = el('div', 'tv-tile-sub', '', tx);
      var row = el('div', 'km-home-row', null, menu);
      row.appendChild(this.small(L('Как играть', 'How to play'), L('Режимы и ответы', 'Modes and answers'), 'howto'));
      row.appendChild(this.small(L('Настройки', 'Settings'), L('Правила, темы, звук', 'Rules, topics, sound'), 'settings'));
      this.play = play;
      this.paint();
    },
    small: function (title, sub, id) {
      var t = el('div', 'tv-tile tv-tile--row km-small tv-anim-rise', [el('div', 'km-small-text', [el('div', 'tv-tile-title', title), el('div', 'tv-tile-sub', sub)])]);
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
      this.chipHub.className = 'tv-chip km-hubchip' + (hub.ok ? ' is-ok' : (hub.ok === false ? ' is-down' : ''));
      this.chipHub.textContent = hub.ok ? L('Хаб на связи', 'Hub online') : (hub.ok === false ? L('Хаб недоступен', 'Hub unavailable') : L('Хаб: проверяем…', 'Hub: checking…'));
      this.play.classList.toggle('is-unavail', hub.ok === false);
      if (hub.ok === false) { this.playSub.textContent = L('Нужен сервер игр — он не отвечает. OK — проверить ещё раз', 'Needs the game server — it isn\'t responding. OK — check again'); }
      else if (saved) { this.playSub.textContent = L('Продолжить вечер · код ', 'Continue the evening · code ') + saved.code; }
      else { this.playSub.textContent = L('Вопрос — на экране, ответ — на телефоне', 'The question on the screen, the answer on your phone'); }
      TV.clear(this.stats);
      if (st.games) {
        el('div', 'tv-chip', [L('Партий', 'Games'), el('b', '', String(st.games))], this.stats);
        el('div', 'tv-chip', [L('Угадано', 'Guessed'), el('b', '', String(st.right || 0))], this.stats);
        if (st.pairBest) { el('div', 'tv-chip', [L('Лучшая совместимость', 'Best compatibility'), el('b', '', st.pairBest + '%')], this.stats); }
        else { el('div', 'tv-chip', [L('Вопросов', 'Questions'), el('b', '', String(K.total(LANG)))], this.stats); }
      } else {
        el('div', 'tv-chip', [L('Игроков', 'Players'), el('b', '', '2–8')], this.stats);
        el('div', 'tv-chip', [L('Вопросов', 'Questions'), el('b', '', String(K.total(LANG)))], this.stats);
        el('div', 'tv-chip', [L('Режимов', 'Modes'), el('b', '', String(K.MODES.length))], this.stats);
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
          text: L('В эту игру играют с телефонами: каждый отвечает тайно. Для этого нужен сервер игр по адресу ', 'This game is played with phones: everyone answers in secret. That needs the game server at ') + A.hubHost() +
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
      var wrap = el('div', 'km-howto', null, ui.body);
      var list = el('div', 'km-howto-list', null, wrap);
      this.page = el('div', 'km-panel km-howto-page tv-scroll', null, wrap);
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
      el('div', 'tv-h2 km-howto-title', s.t, this.page);
      if (id === 'idea') {
        var ex = el('div', 'km-howto-ex', null, this.page);
        A.polaroid(ex, { cls: 'km-mini is-hero', color: '#ef7b6a', ini: L('А', 'A'), cap: L('Пауков', 'Spiders'), rot: -5 });
        A.polaroid(ex, { cls: 'km-mini is-match', color: '#5fa8d3', ini: L('Б', 'B'), cap: L('Пауков', 'Spiders'), rot: 4 });
        A.polaroid(ex, { cls: 'km-mini is-miss', color: '#f2b544', ini: L('В', 'C'), cap: L('Темноты', 'The dark'), rot: -3 });
        el('div', 'km-howto-ex-note', L('«Чего Аня боится?» — Борис угадал: +2', '“What is Anna afraid of?” — Ben got it: +2'), ex);
      }
      for (var j = 0; j < s.p.length; j++) { el('p', 'km-howto-p', s.p[j], this.page); }
      this.page.scrollTop = 0;
    },
    onShow: function () { A.look(); }
  });

  /* --------------------------------------------------------------- settings */
  TV.screen('settings', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { title: A.title(), sub: L('Настройки', 'Settings'), hints: [['▲ ▼', L('выбор', 'select')], ['OK', L('изменить', 'change')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var wrap = el('div', 'km-settings', null, ui.body);
      var list = el('div', 'km-settings-list km-settings-list--tight', null, wrap);
      var side = el('div', 'km-panel km-settings-side', null, wrap);
      this.rows = {
        lang: A.optionRow('Language / Язык', function () { setLang(LANG === 'en' ? 'ru' : 'en'); }, 'lang-row'),
        sound: A.optionRow(L('Звук', 'Sound'), function () { TV.sound(!TV.sound()); self.paint(); }, 'sound'),
        gfx: A.optionRow(L('Графика', 'Graphics'), function () { Gfx.setMode(A.cycle(Gfx.MODES, Gfx.mode())); self.paint(); }, 'gfx'),
        game: A.optionRow(L('Правила партии', 'Game rules'), function () { TV.go('options'); }, 'game'),
        cats: A.optionRow(L('Категории вопросов', 'Question categories'), function () { TV.go('cats'); }, 'cats'),
        hub: A.optionRow(L('Хаб', 'Hub'), function () { self.rows.hub.note.textContent = L('проверяем…', 'checking…'); A.checkHub(function () { if (TV.current().name === 'settings') { self.paint(); } }); }, 'hub'),
        addr: A.optionRow(L('Адрес хаба', 'Hub address'), function () { TV.go('hubaddr'); }, 'addr'),
        seen: A.optionRow(L('Забыть заданные вопросы', 'Forget asked questions'), function () {
          TV.dialog({ title: L('Забыть заданные вопросы?', 'Forget the questions asked?'), text: L('Телевизор помнит, какие вопросы уже были, чтобы не повторяться. После сброса они снова попадут в игру.', 'The TV remembers which questions were asked so it doesn\'t repeat them. After this they can come up again.'),
                      buttons: [{ label: L('Нет', 'No'), primary: true }, { label: L('Забыть', 'Forget'), onPick: function () { TV.store.remove('seen'); self.paint(); TV.toast(L('Вопросы снова новые', 'Every question is new again')); } }] });
        }, 'seen'),
        stats: A.optionRow(L('Сбросить статистику', 'Reset statistics'), function () {
          TV.dialog({ title: L('Сбросить статистику?', 'Reset statistics?'), text: L('Счёт партий и угаданных ответов обнулится.', 'The counts of games and right guesses will be set to zero.'),
                      buttons: [{ label: L('Нет', 'No'), primary: true }, { label: L('Сбросить', 'Reset'), onPick: function () { TV.store.remove('stats'); self.paint(); TV.toast(L('Статистика сброшена', 'Statistics reset')); } }] });
        }, 'stats')
      };
      this.rows.lang.setAttribute('data-autofocus', '');
      for (var k in this.rows) { if (this.rows.hasOwnProperty(k)) { list.appendChild(this.rows[k]); } }
      el('div', 'tv-eyebrow', L('Счёт', 'Statistics'), side);
      this.statEl = el('p', 'km-side-text', '', side);
      el('div', 'tv-eyebrow tv-mt-2', L('Ответы', 'Answers'), side);
      el('p', 'km-side-text', L('Ответы хранятся только в памяти на время вечера. Телевизор помнит лишь номера заданных вопросов и счёт партий — без имён и ответов.', 'Answers are kept only in memory while you play. The TV remembers just which questions were asked and how many games you played — no names, no answers.'), side);
      this.paint();
    },
    onShow: function () { A.look(); this.paint(); },
    paint: function () {
      var r = this.rows, st = TV.store.get('stats', {}) || {};
      r.lang.note.textContent = LANG === 'en' ? 'English' : 'Русский';
      r.sound.note.textContent = TV.sound() ? L('включён', 'on') : L('выключен', 'off');
      r.gfx.note.textContent = A.gfxLabel();
      r.game.note.textContent = A.modeName(A.cfg.mode);
      r.cats.note.textContent = A.catsText();
      r.hub.note.textContent = A.hub.ok ? L('на связи', 'online') : (A.hub.ok === false ? L('не отвечает', 'not responding') : L('не проверен', 'not checked'));
      r.addr.note.textContent = A.hubHost();
      r.seen.note.textContent = String(A.seen().length);
      r.stats.note.textContent = st.games ? String(st.games) : L('пусто', 'empty');
      this.statEl.textContent = L('Партий: ', 'Games: ') + (st.games || 0) + L(' · раундов: ', ' · rounds: ') + (st.rounds || 0) +
        L(' · угадано ответов: ', ' · right guesses: ') + (st.right || 0) + (st.pairBest ? L(' · лучшая совместимость пары: ', ' · best couple compatibility: ') + st.pairBest + '%' : '') + '.';
    }
  });

  /* ------------------------------------------------------------ hub address */
  var EXAMPLE_HUB = '192.168.1.10:8787';
  TV.screen('hubaddr', {
    render: function (root) {
      var self = this;
      this.value = A.hubHost();
      var ui = TV.layout(root, { title: A.title(), sub: L('Адрес хаба', 'Hub address'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], ['0–9', L('цифры', 'digits')], [L('Назад', 'Back'), L('отмена', 'cancel')]] });
      var wrap = el('div', 'km-addr', null, ui.body);
      var left = el('div', 'km-addr-left', null, wrap);
      el('div', 'tv-eyebrow', L('Адрес сервера игр', 'Game server address'), left);
      this.display = el('div', 'km-addr-display', '', left);
      el('p', 'tv-text tv-dim tv-mt-2', L('IP-адрес и порт сервера в домашней сети, например ', 'The server\'s IP address and port on your home network, e.g. ') + EXAMPLE_HUB + L('. Этот же адрес открывают телефоны.', '. Phones open the same address.'), left);
      var row = el('div', 'tv-row tv-mt-3', null, left);
      row.appendChild(TV.button(L('Сохранить', 'Save'), function () { self.save(); }, 'tv-btn--primary', { id: 'save' }));
      row.appendChild(TV.button(L('Стереть', 'Clear'), function () { self.value = ''; self.paint(); }, '', { id: 'clear' }));
      var pad = el('div', 'km-addr-pad', null, wrap);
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
      var wrap = el('div', 'km-settings', null, ui.body);
      var list = el('div', 'km-settings-list km-settings-list--tight', null, wrap);
      this.side = el('div', 'km-panel km-settings-side', null, wrap);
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
      this.sideText = el('p', 'km-side-text', '', this.side);
      this.note = el('p', 'km-side-note', '', this.side);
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
      var ui = TV.layout(root, { title: A.title(), sub: L('Категории вопросов', 'Question categories'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('вкл / выкл', 'on / off')], [L('Назад', 'Back'), L('готово', 'done')]] });
      var wrap = el('div', 'km-cats', null, ui.body);
      this.grid = el('div', 'km-cats-grid', null, wrap);
      var side = el('div', 'km-cats-side', null, wrap);
      this.count = el('div', 'km-cats-count', '', side);
      el('p', 'km-side-text', L('Вопросы каждой темы — в своём файле (src/questions), их легко дополнить: формат в README. «Для пары» без выбора тем берётся только в режиме «Пара».', 'Each topic\'s questions live in their own file (src/questions) and are easy to extend: the format is in the README. With no topics chosen, “For couples” is used only in the “Couple” mode.'), side);
      var row = el('div', 'km-cats-btns', null, side);
      row.appendChild(TV.button(L('Все', 'All'), function () { A.cfg.cats = null; self.save(); }, 'tv-btn--small', { id: 'all' }));
      row.appendChild(TV.button(L('Для семьи', 'Family set'), function () { A.cfg.cats = K.CATS[LANG].filter(function (c) { return ['family', 'childhood', 'food', 'whatif', 'funny', 'movies', 'newyear'].indexOf(c) >= 0; }); self.save(); }, 'tv-btn--small', { id: 'familyset' }));
      row.appendChild(TV.button(L('Только «Новый год»', 'Only “New Year”'), function () { A.cfg.cats = K.CATS[LANG].filter(function (c) { return K.BANK[LANG][c].set === 'ny'; }); self.save(); }, 'tv-btn--small', { id: 'onlyny' }));
      this.tiles = {};
      K.CATS[LANG].forEach(function (id, i) {
        var c = K.BANK[LANG][id], t = el('div', 'km-cat' + (c.set === 'ny' ? ' is-ny' : '') + (c.set === 'couple' ? ' is-couple' : ''), null, self.grid);
        t.setAttribute('data-focus', ''); t.setAttribute('data-id', 'cat-' + id);
        if (!i) { t.setAttribute('data-autofocus', ''); }
        el('span', 'km-cat-box', '', t);
        var tx = el('span', 'km-cat-text', null, t);
        el('span', 'km-cat-name', c.name, tx);
        t.countEl = el('span', 'km-cat-n', '', tx);
        el('span', 'km-cat-icon', c.icon, t);
        t.addEventListener('click', function () { self.toggle(id); });
        self.tiles[id] = t;
      });
      this.paint();
    },
    toggle: function (id) {
      if (A.party.inGame()) { TV.sfx('bad'); TV.toast(L('Темы меняются между партиями', 'Topics change between games')); return; }
      var all = K.CATS[LANG], on = A.cfg.cats ? A.cfg.cats.slice() : K.catsOf(LANG, null, A.cfg.mode === 'pair'), i = on.indexOf(id);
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
      var on = K.catsOf(LANG, A.cfg.cats, A.cfg.mode === 'pair'), self = this, f = A.filter();
      K.CATS[LANG].forEach(function (id) {
        var t = self.tiles[id], yes = on.indexOf(id) >= 0;
        t.classList.toggle('is-on', yes);
        t.countEl.textContent = K.count(LANG, { cats: [id], depth: f.depth, adult: f.adult, kind: f.kind }) + ' ' + L('вопр.', 'qs');
      });
      this.count.textContent = L('Вопросов: ', 'Questions: ') + A.questions() + ' · ' + A.modeName(A.cfg.mode) + (A.cfg.depth ? ' · ' + A.depthName(A.cfg.depth) : '');
    },
    onShow: function () { A.look(); this.paint(); }
  });

  return A;
})();
