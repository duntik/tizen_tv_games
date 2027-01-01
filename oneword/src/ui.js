/* «Одно слово» / One Word — app state, game rules, sounds, reading aloud, the scene behind every screen, the wordmark,
   genre icons and the menu screens: home, how to play, settings, hub address, game rules, genres, the evening's
   stories. The game with phones is in play.js. */
var Ow = (function () {
  'use strict';
  var S = OneWord, el = TV.el, A = {};
  A.GAME = 'oneword';

  /* -------------------------------------------------------------- settings */
  A.TIMERS = [10, 15, 20, 30, 45, 60, 0];
  A.DEFAULTS = { mode: 'classic', per: 1, laps: 5, timer: 15, onTimeout: 'filler', genres: null, starter: true, keyword: false, family: true,
                 remote: false, voice: true };
  A.cfg = null;
  A.loadCfg = function () {
    var c = TV.store.get('cfg', null) || {}, k;
    A.cfg = {};
    for (k in A.DEFAULTS) { if (A.DEFAULTS.hasOwnProperty(k)) { A.cfg[k] = c.hasOwnProperty(k) ? c[k] : A.DEFAULTS[k]; } }
    var C = A.cfg;
    if (S.MODES.indexOf(C.mode) < 0) { C.mode = 'classic'; }
    if (S.PER.indexOf(+C.per) < 0) { C.per = 1; }
    C.per = +C.per;
    if (S.LAPS.indexOf(+C.laps) < 0) { C.laps = 5; }
    C.laps = +C.laps;
    if (A.TIMERS.indexOf(+C.timer) < 0) { C.timer = 15; }
    C.timer = +C.timer;
    if (C.onTimeout !== 'dots') { C.onTimeout = 'filler'; }
    C.starter = C.starter !== false; C.keyword = !!C.keyword; C.family = C.family !== false; C.remote = !!C.remote; C.voice = C.voice !== false;
    if (C.genres && !(C.genres instanceof Array)) { C.genres = null; }
    if (C.genres) { C.genres = C.genres.filter(function (id) { return !!S.GENRES[LANG][id]; }); if (!C.genres.length || C.genres.length === S.GORDER[LANG].length) { C.genres = null; } }
  };
  A.saveCfg = function () { TV.store.set('cfg', A.cfg); };
  A.cycle = function (list, v) { var i = list.indexOf(v); return list[(i + 1) % list.length]; };
  A.title = function () { return L('Одно слово', 'One Word'); };

  A.modeName = function (m) { return { classic: L('Классика', 'Classic'), secret: L('Тайные слова', 'Secret words'), nonsense: L('Чепуха', 'Consequences'), rhyme: L('Рифма', 'Rhymes') }[m] || m; };
  A.modeHelp = function (m) {
    return {
      classic: L('Пишем историю по очереди — кто по слову, кто по два-три или по предложению. Без очков: просто весело. В конце телевизор читает историю вслух, а вы выбираете название и лучшее слово.',
                 'Write a story in turns — a word each, two or three, or a sentence. No points: just fun. At the end the TV reads the story aloud and you pick its title and the best word.'),
      secret: L('У каждого на телефоне два тайных слова — впиши их в историю так, чтобы никто не заметил (+1 за каждое). В конце все угадывают, чьё слово чьё: +1 за верную догадку, +1 автору, если его раскусили не больше половины.',
                'Everyone gets two secret words on their phone — slip them into the story so nobody notices (+1 each). At the end everyone guesses whose word was whose: +1 for a right guess, +1 to the author if at most half of you found them.'),
      nonsense: L('Каждый пишет целое предложение, но видит только последнее слово предыдущего. Лист «сложен» до конца — а потом телевизор разворачивает его и читает вслух. Смешно гарантированно.',
                  'Each player writes a whole sentence but sees only the last word of the one before. The sheet stays folded to the end — then the TV unfolds it and reads it aloud. Laughs guaranteed.'),
      rhyme: L('Пишем стихотворение по строке. Строки идут парами: вторая строка пары должна рифмоваться с первой — телевизор проверяет окончания и даёт +1 за рифму.',
               'Write a poem a line at a time. Lines come in pairs: the second line of a pair should rhyme with the first — the TV checks the endings and gives +1 for a rhyme.')
    }[m];
  };
  A.perName = function (p) { return p === 1 ? L('одно слово', 'one word') : (p === 0 ? L('одно предложение', 'one sentence') : L('до ' + p + ' слов', 'up to ' + p + ' words')); };
  A.turnRule = function (o) {
    if (o.mode === 'nonsense') { return L('одно предложение', 'one sentence'); }
    if (o.mode === 'rhyme') { return L('одна строка', 'one line'); }
    return A.perName(o.per);
  };
  /* the time of one turn: the timer for one word, +5 s a word more, three times as much for a sentence or a line */
  A.turnSec = function (o) {
    if (!o.timer) { return 0; }
    var per = o.mode === 'nonsense' || o.mode === 'rhyme' ? 0 : o.per;
    return per ? o.timer + 5 * (per - 1) : o.timer * 3;
  };
  A.genresText = function () {
    var C = A.cfg, all = S.GORDER[LANG];
    if (!C.genres) { return L('все', 'all') + ' (' + all.length + ')'; }
    return C.genres.length + L(' из ', ' of ') + all.length;
  };
  A.genreName = function (id, lang) { var g = S.GENRES[lang || LANG][id]; return g ? g.name : ''; };

  A.ROWS = ['mode', 'per', 'laps', 'timer', 'onTimeout', 'genres', 'starter', 'keyword', 'family', 'voice', 'remote'];
  A.HOST_ROWS = ['mode', 'per', 'laps', 'timer', 'keyword', 'family'];
  A.rowOff = function (k) { var m = A.cfg.mode; return (k === 'per' && (m === 'nonsense' || m === 'rhyme')) || (k === 'keyword' && m === 'secret'); };
  A.rowLabel = function (k) {
    return { mode: L('Режим', 'Mode'), per: L('За один ход', 'Each turn'), laps: L('Ходов у каждого', 'Turns each'), timer: L('Время на ход', 'Time per turn'),
             onTimeout: L('Если время вышло', 'When time runs out'), genres: L('Жанры', 'Genres'), starter: L('Начало истории', 'Opening line'),
             keyword: L('Ключевое слово', 'Keyword twist'), family: L('Семейный режим', 'Family mode'), voice: L('Читать вслух', 'Read aloud'),
             remote: L('Игрок с пульта', 'A player on the remote') }[k];
  };
  A.rowValue = function (k) {
    var C = A.cfg, on = L('вкл', 'on'), off = L('выкл', 'off');
    if (k === 'mode') { return A.modeName(C.mode); }
    if (k === 'per') { return A.rowOff('per') ? A.turnRule(C) : A.perName(C.per); }
    if (k === 'laps') { return String(C.laps); }
    if (k === 'timer') { return C.timer ? A.turnSec(C) + L(' с', ' s') : L('без таймера', 'no timer'); }
    if (k === 'onTimeout') { return C.onTimeout === 'dots' ? L('ставим «…»', 'add «…»') : L('случайное слово', 'a random word'); }
    if (k === 'genres') { return A.genresText(); }
    if (k === 'starter') { return C.starter ? L('из жанра', 'from the genre') : L('с чистого листа', 'a blank page'); }
    if (k === 'keyword') { return C.mode === 'secret' ? L('в режиме есть свои', 'the mode has its own') : (C.keyword ? on : off); }
    return C[k] ? on : off;
  };
  A.rowNext = function (k) {
    var C = A.cfg;
    if (A.rowOff(k)) { return; }
    if (k === 'mode') { C.mode = A.cycle(S.MODES, C.mode); }
    else if (k === 'per') { C.per = A.cycle(S.PER, C.per); }
    else if (k === 'laps') { C.laps = A.cycle(S.LAPS, C.laps); }
    else if (k === 'timer') { C.timer = A.cycle(A.TIMERS, C.timer); }
    else if (k === 'onTimeout') { C.onTimeout = C.onTimeout === 'dots' ? 'filler' : 'dots'; }
    else if (k === 'genres') { return; }
    else { C[k] = !C[k]; }
    A.saveCfg();
  };
  A.rowHelp = function (k) {
    var C = A.cfg;
    return {
      mode: A.modeName(C.mode) + '. ' + A.modeHelp(C.mode),
      per: A.rowOff('per') ? L('В режимах «Чепуха» и «Рифма» ход — всегда целое предложение или строка.', 'In “Consequences” and “Rhymes” a turn is always a whole sentence or a line.')
                           : L('Сколько слов можно добавить за ход: одно (классика жанра), до двух, до трёх — или целое предложение. Знаки препинания и абзац — кнопками на телефоне, они не считаются.', 'How many words a turn may add: one (the classic), up to two, up to three — or a whole sentence. Punctuation and a new paragraph are buttons on the phone and don\'t count.'),
      laps: L('Сколько ходов сделает каждый игрок. С пятью игроками и пятью ходами история выйдет в 25 слов плюс начало. Ведущий или пульт могут закончить раньше.', 'How many turns each player gets. Five players with five turns make a story of 25 words plus the opening. The host or the remote can end it earlier.'),
      timer: L('Сколько секунд на ход: на одно слово — как выбрано, +5 с за каждое следующее, на предложение или строку — втрое больше. Без таймера игра ждёт (а игрока без связи пропускает через 15 с).', 'Seconds for a turn: for one word as chosen, +5 s for each extra word, three times as long for a sentence or a line. With no timer the game waits (and skips a player who is offline after 15 s).'),
      onTimeout: L('Не успел — за тебя допишут: случайное слово («вдруг», «потом», «почему-то»…) или многоточие. В «Чепухе» и «Рифме» — всегда многоточие.', 'Too slow — the TV writes for you: a random word (“suddenly”, “then”, “somehow”…) or an ellipsis. In “Consequences” and “Rhymes”, always an ellipsis.'),
      genres: L('Сказка, детектив, хоррор-лайт, фантастика, новогодняя сказка, романтика, абсурд и «для детей» — у каждого свои начала и тайные слова. Жанр партии выбирается случайно из включённых. OK — открыть список.', 'Fairy tale, detective, spooky, science fiction, a Christmas tale, romance, absurd and “for kids” — each with its own openings and secret words. A game\'s genre is drawn from the ones that are on. OK opens the list.'),
      starter: L('История начинается с готовой первой фразы жанра («Жил-был в одном королевстве…») — или с чистого листа, тогда первое слово за первым игроком.', 'The story starts with a ready opening from the genre (“Once upon a time, in a kingdom far away…”) — or from a blank page, and then the first word is the first player\'s.'),
      keyword: C.mode === 'secret' ? L('В режиме «Тайные слова» у каждого уже есть два своих тайных слова.', 'In “Secret words” everyone already has two secret words of their own.')
                                   : L('Каждому на телефон приходит тайное слово («пингвин») — впиши его в историю до конца (+1). В конце остальные решают, естественно ли оно прозвучало (ещё +2).', 'Everyone gets a secret word on their phone (“penguin”) — work it into the story before the end (+1). At the end the others decide whether it came in naturally (+2 more).'),
      family: L('Грубые слова не принимаются: телефон попросит написать другое. Включено по умолчанию — играть можно с детьми.', 'Rude words are turned down: the phone asks for another one. On by default — fine to play with kids.'),
      voice: L('В конце телевизор читает историю вслух (если у него есть голос для языка игры), а слова подсвечиваются, как в караоке. Без голоса — только подсветка.', 'At the end the TV reads the story aloud (if it has a voice for the game\'s language) while the words light up like karaoke. Without a voice — just the highlighting.'),
      remote: L('Ещё один игрок без телефона: пишет слово на экранной клавиатуре телевизора стрелками пульта. Тайных слов ему не достаётся — их видели бы все.', 'One more player without a phone: types their word on the TV\'s on-screen keyboard with the remote\'s arrows. They get no secret words — everyone would see them.')
    }[k];
  };
  /* short labels for the host's phone */
  A.rowShort = function (k) {
    var C = A.cfg, on = L('вкл', 'on'), off = L('выкл', 'off');
    return {
      mode: L('Режим: ', 'Mode: ') + A.modeName(C.mode),
      per: L('Ход: ', 'Turn: ') + (A.rowOff('per') ? A.turnRule(C) : A.perName(C.per)),
      laps: L('Ходов у каждого: ', 'Turns each: ') + C.laps,
      timer: L('Время: ', 'Time: ') + (C.timer ? A.turnSec(C) + L(' с', ' s') : L('нет', 'off')),
      keyword: L('Ключевое слово: ', 'Keyword: ') + (C.mode === 'secret' ? '—' : (C.keyword ? on : off)),
      family: L('Семейный режим: ', 'Family mode: ') + (C.family ? on : off)
    }[k];
  };
  A.optsSummary = function () {
    var C = A.cfg;
    return A.modeName(C.mode) + ' · ' + A.turnRule(C) + ' · ' + C.laps + ' ' + S.plural(C.laps, L('ход', 'turn'), L('хода', 'turns'), L('ходов', 'turns')) + L(' у каждого', ' each') + ' · ' +
      (C.timer ? A.turnSec(C) + L(' с на ход', ' s a turn') : L('без таймера', 'no timer')) + (C.keyword && C.mode !== 'secret' ? ' · ' + L('ключевое слово', 'keyword') : '');
  };

  /* player colours: stable per seat (index into this list) */
  A.COLORS = ['#ff6b8b', '#4fc3ff', '#ffc94d', '#7ee081', '#b68cff', '#ff9f43', '#3ee0c8', '#f78fd6'];
  A.color = function (i) { return A.COLORS[((i % A.COLORS.length) + A.COLORS.length) % A.COLORS.length]; };

  /* ---------------------------------------------------------------- sounds
     Synthesised cues; silent when the kit sound is off: typewriter keys, the carriage bell at a new paragraph, a word
     arriving, a turn for you, the timer ticking, a secret word found, a rhyme, votes, the end fanfare. */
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
        g.gain.linearRampToValueAtTime(s[4] || 0.06, t0 + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, t1);
        o.connect(g); g.connect(actx.destination);
        o.start(t0); o.stop(t1 + 0.05);
      }
    } catch (e) { /* sound must never break the game */ }
  }
  var lastKey = 0;
  A.cue = function (name) {
    if (!TV.sound()) { return; }
    var C = {
      key: [['square', 1900 + Math.random() * 500, 0, 0.018, 0.018], ['triangle', 240, 0, 0.03, 0.02]],
      bell: [['sine', 2093, 0, 0.6, 0.05], ['sine', 3136, 0.01, 0.4, 0.02]],
      word: [['triangle', 660, 0, 0.08, 0.04], ['triangle', 990, 0.06, 0.12, 0.035]],
      turn: [['sine', 784, 0, 0.12, 0.04], ['sine', 1175, 0.1, 0.2, 0.04]],
      tick: [['square', 1320, 0, 0.035, 0.03]],
      last: [['square', 1760, 0, 0.05, 0.035]],
      secret: [['triangle', 880, 0, 0.1, 0.05], ['triangle', 1320, 0.08, 0.1, 0.05], ['triangle', 1760, 0.16, 0.25, 0.05]],
      rhyme: [['sine', 1047, 0, 0.12, 0.05], ['sine', 1319, 0.12, 0.12, 0.05], ['sine', 1568, 0.24, 0.3, 0.05]],
      vote: [['sine', 988, 0, 0.08, 0.035], ['sine', 1319, 0.05, 0.1, 0.03]],
      reveal: [['triangle', 523, 0, 0.14], ['triangle', 784, 0.1, 0.3]],
      intro: [['sine', 392, 0, 0.16, 0.04], ['sine', 587, 0.12, 0.3, 0.04]],
      bad: [['sine', 330, 0, 0.18, 0.05, 250]],
      win: [['triangle', 523, 0, 0.25], ['triangle', 659, 0.18, 0.25], ['triangle', 784, 0.36, 0.25], ['triangle', 1047, 0.54, 0.8]]
    };
    if (name === 'key') { var t = Date.now(); if (t - lastKey < 35) { return; } lastKey = t; }
    var sp = C[name];
    if (!sp) { TV.sfx(name); return; }
    tone(sp);
  };

  /* ------------------------------------------------------------ reading aloud
     speechSynthesis with a voice of the story's language, sentence by sentence (long utterances stop early in some
     engines); the words light up by the engine's word boundaries, else by an estimate from their length. With no
     voice (or «Read aloud» off) the same karaoke runs on a timer. A.read(chunks, lang, onWord, onDone) -> {stop()} */
  A.voiceFor = function (lang) {
    var ss = window.speechSynthesis;
    if (!ss || !window.SpeechSynthesisUtterance || typeof ss.getVoices !== 'function') { return null; }
    var list = [];
    try { list = ss.getVoices() || []; } catch (e) { list = []; }
    var mine = list.filter(function (v) { return String(v.lang || '').toLowerCase().indexOf(lang) === 0; });
    if (!mine.length) { return null; }
    var local = mine.filter(function (v) { return v.localService; });
    return (local.length ? local : mine)[0];
  };
  if (window.speechSynthesis && window.speechSynthesis.getVoices) { try { window.speechSynthesis.getVoices(); } catch (e) { /* warm up the list */ } }
  function wordMs(w) { return 300 + 48 * Math.min(14, String(w).length); }
  A.read = function (chunks, lang, onWord, onDone, opts) {
    opts = opts || {};
    var stopped = false, timers = [], voice = opts.voice === false ? null : A.voiceFor(lang), ss = window.speechSynthesis, ci = 0;
    var ctl = { mode: voice ? 'voice' : 'karaoke', stop: function () { stopped = true; clear(); if (voice) { try { ss.cancel(); } catch (e) { /* ignore */ } } } };
    function clear() { for (var i = 0; i < timers.length; i++) { clearTimeout(timers[i]); } timers = []; }
    function later(ms, fn) { timers.push(setTimeout(function () { if (!stopped) { fn(); } }, ms)); }
    function done() { if (!stopped) { stopped = true; clear(); if (onDone) { onDone(); } } }
    /* one chunk by the timer: each word in turn, then a pause */
    function karaoke(c, next, from) {
      var t = 0;
      for (var i = from || 0; i < c.words.length; i++) { (function (w) { later(t, function () { onWord(w.i); }); })(c.words[i]); t += wordMs(c.words[i].t); }
      later(t + (c.pause || 350), next);
    }
    function nextChunk() {
      if (stopped) { return; }
      if (ci >= chunks.length) { done(); return; }
      var c = chunks[ci++];
      if (!c.words.length) { later(c.pause || 200, nextChunk); return; }
      if (!voice) { karaoke(c, nextChunk); return; }
      var u, bounds = false, started = false, at = 0, fell = false;
      try {
        u = new window.SpeechSynthesisUtterance(c.text);
        u.voice = voice; u.lang = voice.lang || lang; u.rate = opts.rate || 0.95;
      } catch (e) { voice = null; ctl.mode = 'karaoke'; karaoke(c, nextChunk); return; }
      u.onstart = function () {
        started = true;
        /* the estimate runs until the first boundary event shows the engine sends them */
        var t = 0;
        c.words.forEach(function (w, k) { later(t, function () { if (!bounds && !fell && k >= at) { at = k; onWord(w.i); } }); t += wordMs(w.t) * 0.92; });
      };
      u.onboundary = function (ev) {
        if (!ev || (ev.name && ev.name !== 'word')) { return; }
        bounds = true;
        var ch = ev.charIndex || 0, k = 0;
        for (var j = 0; j < c.words.length; j++) { if (c.words[j].at <= ch) { k = j; } }
        at = k; onWord(c.words[k].i);
      };
      u.onend = function () { if (!fell) { fell = true; later(c.pause || 250, nextChunk); } };
      u.onerror = function () { if (!fell) { fell = true; if (!started) { voice = null; ctl.mode = 'karaoke'; karaoke(c, nextChunk); } else { later(150, nextChunk); } } };
      /* speech that never starts (blocked, no audio): the karaoke goes on by itself */
      later(2500, function () { if (!started && !fell) { fell = true; try { ss.cancel(); } catch (e) { /* ignore */ } voice = null; ctl.mode = 'karaoke'; karaoke(c, nextChunk); } });
      try { ss.speak(u); } catch (e2) { fell = true; voice = null; ctl.mode = 'karaoke'; karaoke(c, nextChunk); }
    }
    if (voice) { try { ss.cancel(); } catch (e) { /* ignore */ } }
    later(opts.delay || 600, nextChunk);
    return ctl;
  };
  /* the story cut into sentences to read: [{text, words: [{i: token index, t, at: char offset}], pause}] */
  A.chunks = function (tokens) {
    var out = [], cur = null;
    function flush(pause) { if (cur && (cur.words.length || cur.text)) { cur.pause = pause; out.push(cur); } cur = null; }
    for (var i = 0; i < tokens.length; i++) {
      var t = tokens[i];
      if (t.k === 'n' || t.k === 'l') { flush(t.k === 'n' ? 700 : 350); continue; }
      if (!cur) { cur = { text: '', words: [] }; }
      var sp = cur.text ? S.space(tokens[i - 1], t) : '';
      cur.text += sp;
      if (t.k === 'w') { cur.words.push({ i: i, t: t.t, at: cur.text.length }); }
      cur.text += t.t;
      if (t.k === 'p' && /[.!?…]/.test(t.t) && !(tokens[i + 1] && tokens[i + 1].k === 'p' && /[.!?…»”]/.test(tokens[i + 1].t))) { flush(420); }
    }
    flush(300);
    return out;
  };

  /* ---------------------------------------------------------------- scene
     One layer behind every screen: a writer's desk at night — dark wood, the warm pool of a desk lamp, a few paper
     sheets, a vignette. All static except the lamp's slow breathing (opacity only). */
  var scene = null;
  A.look = function (opts) {
    var stage = document.querySelector('.tv-stage');
    if (!scene) {
      scene = el('div', 'ow-scene');
      scene.setAttribute('aria-hidden', 'true');
      el('div', 'ow-desk', null, scene);
      el('div', 'ow-lamp', null, scene);
      el('div', 'ow-sheet ow-sheet--a', null, scene);
      el('div', 'ow-sheet ow-sheet--b', null, scene);
      el('div', 'ow-vignette', null, scene);
      stage.insertBefore(scene, stage.firstChild);
    }
    var b = document.body.classList;
    b.add('look-oneword');
    b.toggle('ow-hero', !!(opts && opts.hero));
    b.toggle('ow-calm', !!(opts && opts.calm));
  };

  /* ---------------------------------------------------------------- widgets */
  A.optionRow = function (label, onPick, id) {
    var b = el('div', 'tv-btn tv-btn--wide tv-btn--left ow-opt');
    b.setAttribute('data-focus', '');
    if (id) { b.setAttribute('data-id', id); }
    b.labelEl = el('span', 'ow-opt-label', label, b);
    b.note = el('span', 'tv-btn-note', '', b);
    b.addEventListener('click', function () { onPick(b); });
    return b;
  };
  A.disable = function (node, off) {
    node.classList.toggle('is-disabled', !!off);
    if (off) { node.setAttribute('data-disabled', ''); } else { node.removeAttribute('data-disabled'); }
  };
  /* genre icons: small line drawings (inline SVG, no fonts) */
  var ICONS = {
    castle: '<path d="M8 44V20h6v6h6v-6h8v6h6v-6h6v24z"/><path d="M22 44v-9a4 4 0 0 1 8 0v9"/><path d="M26 6v10M26 6l7 3-7 3"/>',
    glass: '<circle cx="21" cy="21" r="11"/><path d="M29 29l13 13"/><path d="M15 18a7 7 0 0 1 6-5"/>',
    ghost: '<path d="M12 44V22a14 14 0 0 1 28 0v22l-5-4-4 4-5-4-5 4-4-4z"/><circle cx="21" cy="23" r="2.5"/><circle cx="31" cy="23" r="2.5"/>',
    rocket: '<path d="M26 4c8 6 10 16 6 28H20C16 20 18 10 26 4z"/><circle cx="26" cy="17" r="4"/><path d="M20 32l-6 8 8-2M32 32l6 8-8-2M24 38l2 8 2-8"/>',
    tree: '<path d="M26 4l10 12h-6l9 11h-7l9 11H11l9-11h-7l9-11h-6z"/><path d="M26 38v8"/>',
    heart: '<path d="M26 44S7 32 7 19a9 9 0 0 1 19-4 9 9 0 0 1 19 4c0 13-19 25-19 25z"/>',
    spiral: '<path d="M26 26a3 3 0 1 1 3 3 7 7 0 1 1-7-7 11 11 0 1 1 11 11 15 15 0 1 1-15-15"/>',
    bear: '<circle cx="14" cy="14" r="6"/><circle cx="38" cy="14" r="6"/><circle cx="26" cy="28" r="15"/><circle cx="21" cy="25" r="1.8"/><circle cx="31" cy="25" r="1.8"/><path d="M22 33c2 2 6 2 8 0"/>',
    book: '<path d="M6 10c7-3 14-3 20 2 6-5 13-5 20-2v32c-7-3-14-3-20 2-6-5-13-5-20-2z"/><path d="M26 12v32"/>'
  };
  A.icon = function (name, cls, parent) {
    var d = el('span', 'ow-icon' + (cls ? ' ' + cls : ''), null, parent);
    d.innerHTML = '<svg viewBox="0 0 52 52" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">' + (ICONS[name] || ICONS.book) + '</g></svg>';
    return d;
  };
  /* the wordmark: «Одно» small, «СЛОВО» in a typewriter serif with each letter underlined in a player's colour */
  A.wordmark = function (parent, small) {
    var w = el('div', 'ow-wordmark' + (small ? ' is-small' : ''), null, parent);
    el('div', 'ow-wm-top', L('одно', 'one'), w);
    var main = el('div', 'ow-wm-main', null, w), txt = L('СЛОВО', 'WORD');
    for (var i = 0; i < txt.length; i++) { var s = el('span', 'ow-wm-l', txt.charAt(i), main); s.style.borderBottomColor = A.COLORS[i % A.COLORS.length]; }
    el('span', 'ow-caret ow-wm-caret', '', main);
    return w;
  };

  /* ------------------------------------------------------------------ hub */
  A.hub = { ok: null };
  A.hubHost = function () { return String(Party.url()).replace(/^https?:\/\//, ''); };
  A.checkHub = function (cb) { Party.available(function (ok) { A.hub.ok = !!ok; if (cb) { cb(A.hub.ok); } }); };

  /* ------------------------------------------------------------ the evening's stories
     Kept on the TV (the last 20, across games and rooms): {id, url, title, genre, mode, at, words, authors, paras}. */
  A.stories = function () { var l = TV.store.get('stories', []) || []; return l instanceof Array ? l : []; };
  A.keepStory = function (st) {
    var l = A.stories().filter(function (x) { return !(x.key && x.key === st.key); });
    l.unshift(st);
    if (l.length > 20) { l.length = 20; }
    TV.store.set('stories', l);
  };
  A.updateStory = function (key, patch) {
    var l = A.stories(), k;
    for (var i = 0; i < l.length; i++) { if (l[i].key === key) { for (k in patch) { if (patch.hasOwnProperty(k)) { l[i][k] = patch[k]; } } } }
    TV.store.set('stories', l);
  };

  /* ------------------------------------------------------------------ rules */
  A.sections = function () {
    return [
      { id: 'idea', t: L('Суть', 'The idea'), p: [
        L('Вы пишете одну историю на всех — по очереди, по одному слову. Телевизор показывает её большими буквами, как на печатной машинке, и под каждым словом — цвет его автора.', 'You write one story together — in turns, one word at a time. The TV shows it in big letters, like a typewriter, with each word underlined in its author\'s colour.'),
        L('Начало даёт жанр: «Жил-был в одном королевстве старый король, и было у него…» — а дальше вы. Сказка, детектив, хоррор-лайт, фантастика, новогодняя сказка, романтика, абсурд, для детей.', 'The genre gives the opening: “Once upon a time, in a kingdom far away, there lived a king who had…” — and the rest is yours. Fairy tale, detective, spooky, science fiction, a Christmas tale, romance, absurd, for kids.'),
        L('В конце телевизор читает историю вслух, вы выбираете название и лучшее слово, а историю можно унести с собой — QR-код открывает её на телефоне.', 'At the end the TV reads the story aloud, you choose its title and the best word, and you can take the story home — a QR code opens it on your phone.')] },
      { id: 'modes', t: L('Режимы', 'Modes'), p: [
        L('«Классика»: ', '“Classic”: ') + A.modeHelp('classic'),
        L('«Тайные слова»: ', '“Secret words”: ') + A.modeHelp('secret'),
        L('«Чепуха»: ', '“Consequences”: ') + A.modeHelp('nonsense'),
        L('«Рифма»: ', '“Rhymes”: ') + A.modeHelp('rhyme'),
        L('«Ключевое слово» (в правилах): ', '“Keyword twist” (in the rules): ') + A.rowHelp('keyword')] },
      { id: 'phones', t: L('Телефоны', 'Phones'), p: [
        L('От 2 до 8 игроков, каждый со своего телефона по QR-коду. Остальные могут смотреть как зрители и отправлять реакции на экран.', '2 to 8 players, each on their own phone by the QR code. Anyone else can watch as a spectator and send reactions to the screen.'),
        L('В твой ход на телефоне — последние слова истории, большое поле, кнопки знаков . , ! ? — и «Абзац», и «Готово». Не в свой ход — реакции и твои тайные слова.', 'On your turn the phone shows the last words of the story, a big field, buttons for . , ! ? — and “New paragraph”, and “Done”. When it isn\'t your turn — reactions and your secret words.'),
        L('Не успел за время хода — телевизор допишет случайное слово или «…». В семейном режиме грубые слова не принимаются.', 'Too slow — the TV adds a random word or “…”. In the family mode rude words are turned down.'),
        L('Ведущий (кнопка на телефоне в комнате ожидания) меняет правила с телефона, начинает игру и может объявить последний ход. Он тоже пишет.', 'The host (a button on the phone in the lobby) changes the rules from their phone, starts the game and can call the last turn. The host writes too.')] },
      { id: 'end', t: L('Финал', 'The end'), p: [
        L('Телевизор читает историю вслух голосом (если он есть для языка игры) и подсвечивает слова, как в караоке.', 'The TV reads the story aloud (if it has a voice for the game\'s language) and lights up the words like karaoke.'),
        L('Потом — угадываем тайные слова (в своём режиме), голосуем, естественно ли прозвучало ключевое слово, придумываем название и выбираем лучшее слово.', 'Then — guess the secret words (in that mode), vote whether each keyword came in naturally, write a title and pick the best word.'),
        L('Готовая история хранится на хабе: QR-код на экране и кнопка на телефонах открывают её страницу — её можно сохранить или переслать. Истории вечера — в меню «Истории».', 'The finished story is kept on the hub: the QR code on the screen and a button on the phones open its page — save it or send it on. The evening\'s stories are under “Stories”.')] },
      { id: 'remote', t: L('Пульт', 'The remote'), p: [
        L('Пультом: «Начать», правила, жанры и ведущий — в комнате ожидания; во время игры «Пропустить ход», «+15 с» и «Последний ход»; в финале «Дальше» и «Читать ещё раз».', 'With the remote: “Start”, the rules, the genres and the host in the lobby; during the game “Skip the turn”, “+15 s” and “Last turn”; at the end “Next” and “Read again”.'),
        L('Назад — пауза и меню (правила, исключить игрока, закончить историю). Play/Pause ставит паузу: таймер стоит, телефоны ждут.', 'Back pauses and opens the menu (rules, remove a player, end the story). Play/Pause pauses: the timer stops, the phones wait.'),
        L('Игрок без телефона может писать с пульта (в правилах партии): экранная клавиатура со знаками и «Абзацем».', 'A player without a phone can write on the remote (in the game rules): an on-screen keyboard with punctuation and “New paragraph”.')] }
    ];
  };

  /* ------------------------------------------------------------------ home */
  TV.screen('home', {
    render: function (root) {
      root.classList.add('ow-home-screen');
      var ui = TV.layout(root, { title: A.title(), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('открыть', 'open')], [L('Назад', 'Back'), L('выход', 'exit')]] });
      ui.right.appendChild(langButton('tv-btn--small ow-lang'));
      this.chipHub = el('div', 'tv-chip ow-hubchip', L('Хаб: проверяем…', 'Hub: checking…'), ui.right);
      var home = el('div', 'ow-home', null, ui.body);
      var left = el('div', 'ow-home-left', null, home);
      el('div', 'tv-eyebrow', L('История на всех · 2–8 игроков', 'A story together · 2–8 players'), left);
      A.wordmark(left);
      var demo = el('div', 'ow-home-demo', null, left);
      var line = [[L('Жил-был', 'Once there was'), -1], [L('пингвин,', 'a penguin'), 0], [L('который', 'who'), 1], [L('боялся', 'feared'), 2], [L('батутов', 'trampolines'), 3]];
      line.forEach(function (p, i) { var s = el('span', 'ow-demo-w' + (p[1] < 0 ? ' is-start' : ''), p[0], demo); if (p[1] >= 0) { s.style.borderBottomColor = A.color(p[1]); } s.style.animationDelay = (0.25 + i * 0.32) + 's'; });
      el('span', 'ow-caret', '', demo);
      el('p', 'tv-lead ow-home-lead', L('Каждый по очереди добавляет одно слово с телефона — и история растёт прямо на экране. В конце телевизор читает её вслух.',
        'Each of you adds one word in turn from your phone — and the story grows right on the screen. At the end the TV reads it aloud.'), left);
      this.stats = el('div', 'tv-chips ow-home-stats', null, left);
      var menu = el('div', 'ow-home-menu tv-stagger', null, home);
      var play = el('div', 'tv-tile ow-play tv-anim-rise', null, menu);
      play.setAttribute('data-focus', ''); play.setAttribute('data-id', 'play'); play.setAttribute('data-action', 'play'); play.setAttribute('data-autofocus', '');
      A.icon('book', 'ow-play-icon', play);
      var tx = el('div', 'ow-play-text', null, play);
      el('div', 'tv-tile-title', L('Играть', 'Play'), tx);
      this.playSub = el('div', 'tv-tile-sub', '', tx);
      var row = el('div', 'ow-home-row', null, menu);
      row.appendChild(this.small(L('Как играть', 'How to play'), L('Режимы и финал', 'Modes and the end'), 'howto'));
      row.appendChild(this.small(L('Истории', 'Stories'), L('Что написали', 'What you wrote'), 'stories'));
      row.appendChild(this.small(L('Настройки', 'Settings'), L('Правила, жанры', 'Rules, genres'), 'settings'));
      this.play = play;
      this.paint();
    },
    small: function (title, sub, id) {
      var t = el('div', 'tv-tile tv-tile--row ow-small tv-anim-rise', [el('div', 'ow-small-text', [el('div', 'tv-tile-title', title), el('div', 'tv-tile-sub', sub)])]);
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
      this.chipHub.className = 'tv-chip ow-hubchip' + (hub.ok ? ' is-ok' : (hub.ok === false ? ' is-down' : ''));
      this.chipHub.textContent = hub.ok ? L('Хаб на связи', 'Hub online') : (hub.ok === false ? L('Хаб недоступен', 'Hub unavailable') : L('Хаб: проверяем…', 'Hub: checking…'));
      this.play.classList.toggle('is-unavail', hub.ok === false);
      if (hub.ok === false) { this.playSub.textContent = L('Нужен сервер игр — он не отвечает. OK — проверить ещё раз', 'Needs the game server — it isn\'t responding. OK — check again'); }
      else if (saved) { this.playSub.textContent = L('Продолжить историю · код ', 'Continue the story · code ') + saved.code; }
      else { this.playSub.textContent = L('История — на экране, слово — на телефоне', 'The story on the screen, your word on your phone'); }
      TV.clear(this.stats);
      if (st.games) {
        el('div', 'tv-chip', [L('Историй', 'Stories'), el('b', '', String(st.games))], this.stats);
        el('div', 'tv-chip', [L('Слов', 'Words'), el('b', '', String(st.words || 0))], this.stats);
        el('div', 'tv-chip', [L('Тайных слов', 'Secret words'), el('b', '', String(st.secrets || 0))], this.stats);
      } else {
        el('div', 'tv-chip', [L('Игроков', 'Players'), el('b', '', '2–8')], this.stats);
        el('div', 'tv-chip', [L('Жанров', 'Genres'), el('b', '', String(S.GORDER[LANG].length))], this.stats);
        el('div', 'tv-chip', [L('Начал историй', 'Openings'), el('b', '', String(S.count(LANG)))], this.stats);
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
          text: L('В «Одно слово» играют с телефонами: каждый пишет своё слово. Для этого нужен сервер игр по адресу ', 'One Word is played with phones: everyone writes their word there. That needs the game server at ') + A.hubHost() +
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
      stories: function () { TV.go('stories'); },
      settings: function () { TV.go('settings'); }
    }
  });

  /* ------------------------------------------------------------ how to play */
  TV.screen('howto', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { title: A.title(), sub: L('Как играть', 'How to play'), hints: [['▲ ▼', L('раздел', 'section')], [L('Назад', 'Back'), L('назад', 'back')]] });
      var wrap = el('div', 'ow-howto', null, ui.body);
      var list = el('div', 'ow-howto-list', null, wrap);
      this.page = el('div', 'ow-panel ow-howto-page tv-scroll', null, wrap);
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
      el('div', 'tv-h2 ow-howto-title', s.t, this.page);
      if (id === 'idea') {
        var ex = el('div', 'ow-howto-ex', null, this.page);
        [[L('Жил-был', 'Once upon a time'), -1], [L('робот,', 'a robot'), 0], [L('который', 'who'), 1], [L('пёк', 'baked'), 2], [L('блины', 'pancakes'), 0]].forEach(function (p) {
          var s2 = el('span', 'ow-ex-w' + (p[1] < 0 ? ' is-start' : ''), p[0], ex);
          if (p[1] >= 0) { s2.style.borderBottomColor = A.color(p[1]); }
        });
      }
      for (var j = 0; j < s.p.length; j++) { el('p', 'ow-howto-p', s.p[j], this.page); }
      this.page.scrollTop = 0;
    },
    onShow: function () { A.look(); }
  });

  /* --------------------------------------------------------------- settings */
  TV.screen('settings', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { title: A.title(), sub: L('Настройки', 'Settings'), hints: [['▲ ▼', L('выбор', 'select')], ['OK', L('изменить', 'change')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var wrap = el('div', 'ow-settings', null, ui.body);
      var list = el('div', 'ow-settings-list', null, wrap);
      var side = el('div', 'ow-panel ow-settings-side', null, wrap);
      this.rows = {
        lang: A.optionRow('Language / Язык', function () { setLang(LANG === 'en' ? 'ru' : 'en'); }, 'lang-row'),
        sound: A.optionRow(L('Звук', 'Sound'), function () { TV.sound(!TV.sound()); self.paint(); }, 'sound'),
        game: A.optionRow(L('Правила партии', 'Game rules'), function () { TV.go('options'); }, 'game'),
        genres: A.optionRow(L('Жанры', 'Genres'), function () { TV.go('genres'); }, 'genres'),
        hub: A.optionRow(L('Хаб', 'Hub'), function () { self.rows.hub.note.textContent = L('проверяем…', 'checking…'); A.checkHub(function () { if (TV.current().name === 'settings') { self.paint(); } }); }, 'hub'),
        addr: A.optionRow(L('Адрес хаба', 'Hub address'), function () { TV.go('hubaddr'); }, 'addr'),
        stats: A.optionRow(L('Сбросить статистику', 'Reset statistics'), function () {
          TV.dialog({ title: L('Сбросить статистику и истории?', 'Reset statistics and stories?'), text: L('Счёт историй и слов обнулится, список историй на телевизоре очистится (на хабе они останутся до срока).', 'The counts will be set to zero and the list of stories on the TV cleared (the hub keeps them until they expire).'),
                      buttons: [{ label: L('Нет', 'No'), primary: true }, { label: L('Сбросить', 'Reset'), onPick: function () { TV.store.remove('stats'); TV.store.remove('stories'); self.paint(); TV.toast(L('Статистика сброшена', 'Statistics reset')); } }] });
        }, 'stats')
      };
      this.rows.lang.setAttribute('data-autofocus', '');
      for (var k in this.rows) { if (this.rows.hasOwnProperty(k)) { list.appendChild(this.rows[k]); } }
      el('div', 'tv-eyebrow', L('Счёт', 'Statistics'), side);
      this.statEl = el('p', 'ow-side-text', '', side);
      el('div', 'tv-eyebrow tv-mt-2', L('Телефоны', 'Phones'), side);
      el('p', 'ow-side-text', L('Игроки сканируют QR-код в комнате ожидания или открывают адрес хаба и вводят код.', 'Players scan the QR code in the lobby, or open the hub address and type the code.'), side);
      this.paint();
    },
    onShow: function () { A.look(); this.paint(); },
    paint: function () {
      var r = this.rows, st = TV.store.get('stats', {}) || {};
      r.lang.note.textContent = LANG === 'en' ? 'English' : 'Русский';
      r.sound.note.textContent = TV.sound() ? L('включён', 'on') : L('выключен', 'off');
      r.game.note.textContent = A.modeName(A.cfg.mode);
      r.genres.note.textContent = A.genresText();
      r.hub.note.textContent = A.hub.ok ? L('на связи', 'online') : (A.hub.ok === false ? L('не отвечает', 'not responding') : L('не проверен', 'not checked'));
      r.addr.note.textContent = A.hubHost();
      r.stats.note.textContent = st.games ? String(st.games) : L('пусто', 'empty');
      this.statEl.textContent = L('Историй: ', 'Stories: ') + (st.games || 0) + L(' · слов: ', ' · words: ') + (st.words || 0) + L(' · тайных слов: ', ' · secret words: ') + (st.secrets || 0) +
        L(' · рифм: ', ' · rhymes: ') + (st.rhymes || 0) + '.';
    }
  });

  /* ------------------------------------------------------------ hub address */
  var EXAMPLE_HUB = '192.168.1.10:8787';
  TV.screen('hubaddr', {
    render: function (root) {
      var self = this;
      this.value = A.hubHost();
      var ui = TV.layout(root, { title: A.title(), sub: L('Адрес хаба', 'Hub address'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], ['0–9', L('цифры', 'digits')], [L('Назад', 'Back'), L('отмена', 'cancel')]] });
      var wrap = el('div', 'ow-addr', null, ui.body);
      var left = el('div', 'ow-addr-left', null, wrap);
      el('div', 'tv-eyebrow', L('Адрес сервера игр', 'Game server address'), left);
      this.display = el('div', 'ow-addr-display', '', left);
      el('p', 'tv-text tv-dim tv-mt-2', L('IP-адрес и порт сервера в домашней сети, например ', 'The server\'s IP address and port on your home network, e.g. ') + EXAMPLE_HUB + L('. Этот же адрес открывают телефоны.', '. Phones open the same address.'), left);
      var row = el('div', 'tv-row tv-mt-3', null, left);
      row.appendChild(TV.button(L('Сохранить', 'Save'), function () { self.save(); }, 'tv-btn--primary', { id: 'save' }));
      row.appendChild(TV.button(L('Стереть', 'Clear'), function () { self.value = ''; self.paint(); }, '', { id: 'clear' }));
      var pad = el('div', 'ow-addr-pad', null, wrap);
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
      var wrap = el('div', 'ow-settings', null, ui.body);
      var list = el('div', 'ow-settings-list ow-settings-list--tight tv-scroll', null, wrap);
      this.side = el('div', 'ow-panel ow-settings-side', null, wrap);
      this.rows = {};
      A.ROWS.forEach(function (k) {
        var row = A.optionRow(A.rowLabel(k), function () {
          if (A.party.inGame()) { TV.sfx('bad'); TV.toast(L('Правила меняются между историями', 'The rules change between stories')); return; }
          if (k === 'genres') { TV.go('genres'); return; }
          if (A.rowOff(k)) { TV.sfx('bad'); self.explain(k); return; }
          A.rowNext(k); self.paint(); self.explain(k); A.party.repaint();
        }, k);
        self.rows[k] = row;
        list.appendChild(row);
      });
      this.rows.mode.setAttribute('data-autofocus', '');
      this.sideTitle = el('div', 'tv-eyebrow', '', this.side);
      this.sideText = el('p', 'ow-side-text', '', this.side);
      this.note = el('p', 'ow-side-note', '', this.side);
      list.addEventListener('tv:focus', function (e) { self.explain(e.target.getAttribute('data-id')); });
      this.paint();
    },
    onShow: function () { A.look(); this.paint(); var f = TV.focused(); this.explain(f && f.getAttribute('data-id')); },
    paint: function () {
      for (var k in this.rows) {
        if (this.rows.hasOwnProperty(k)) {
          this.rows[k].labelEl.textContent = A.rowLabel(k);
          this.rows[k].note.textContent = A.rowValue(k);
          this.rows[k].classList.toggle('is-locked', A.party.inGame() || A.rowOff(k));
        }
      }
      this.note.textContent = A.party.inGame() ? L('Идёт история: новые правила — со следующей.', 'A story is on: new rules apply from the next one.') : '';
    },
    explain: function (k) {
      if (!k || !this.rows[k]) { k = 'mode'; }
      this.sideTitle.textContent = A.rowLabel(k);
      this.sideText.textContent = A.rowHelp(k);
    }
  });

  /* ------------------------------------------------------- genres */
  TV.screen('genres', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { title: A.title(), sub: L('Жанры', 'Genres'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('вкл / выкл', 'on / off')], [L('Назад', 'Back'), L('готово', 'done')]] });
      var wrap = el('div', 'ow-genres', null, ui.body);
      this.grid = el('div', 'ow-genres-grid', null, wrap);
      var side = el('div', 'ow-genres-side', null, wrap);
      this.count = el('div', 'ow-genres-count', '', side);
      el('p', 'ow-side-text', L('Жанр истории выбирается случайно из включённых. У каждого жанра свой файл в src/genres: начала историй и тайные слова — их легко дополнить (формат в README).', 'A story\'s genre is drawn from the ones that are on. Each genre has its own file in src/genres: openings and secret words — easy to extend (the format is in the README).'), side);
      var row = el('div', 'ow-genres-btns', null, side);
      row.appendChild(TV.button(L('Все', 'All'), function () { A.cfg.genres = null; self.save(); }, 'tv-btn--small', { id: 'all' }));
      row.appendChild(TV.button(L('Только детские', 'Kids only'), function () { A.cfg.genres = S.GORDER[LANG].filter(function (g) { return S.GENRES[LANG][g].kids; }); self.save(); }, 'tv-btn--small', { id: 'kids' }));
      row.appendChild(TV.button(L('Только новогодняя', 'Only Christmas'), function () { A.cfg.genres = ['newyear']; self.save(); }, 'tv-btn--small', { id: 'onlyny' }));
      this.tiles = {};
      S.GORDER[LANG].forEach(function (id, i) {
        var g = S.GENRES[LANG][id], t = el('div', 'ow-genre', null, self.grid);
        t.setAttribute('data-focus', ''); t.setAttribute('data-id', 'g-' + id);
        t.style.setProperty('--gc', g.color);
        if (!i) { t.setAttribute('data-autofocus', ''); }
        A.icon(g.icon, 'ow-genre-icon', t);
        var tx = el('span', 'ow-genre-text', null, t);
        el('span', 'ow-genre-name', g.name, tx);
        t.countEl = el('span', 'ow-genre-n', '', tx);
        el('span', 'ow-genre-box', '', t);
        t.addEventListener('click', function () { self.toggle(id); });
        self.tiles[id] = t;
      });
      this.paint();
    },
    toggle: function (id) {
      if (A.party.inGame()) { TV.sfx('bad'); TV.toast(L('Жанры меняются между историями', 'Genres change between stories')); return; }
      var all = S.GORDER[LANG], on = A.cfg.genres ? A.cfg.genres.slice() : all.slice(), i = on.indexOf(id);
      if (i >= 0) {
        if (on.length === 1) { TV.sfx('bad'); TV.toast(L('Нужен хотя бы один жанр', 'Keep at least one genre')); return; }
        on.splice(i, 1);
      } else { on.push(id); }
      on = all.filter(function (c) { return on.indexOf(c) >= 0; });
      A.cfg.genres = on.length === all.length ? null : on;
      this.save();
    },
    save: function () { A.saveCfg(); this.paint(); A.party.repaint(); },
    paint: function () {
      var on = A.cfg.genres, self = this;
      S.GORDER[LANG].forEach(function (id) {
        var t = self.tiles[id], g = S.GENRES[LANG][id], yes = !on || on.indexOf(id) >= 0;
        t.classList.toggle('is-on', yes);
        t.countEl.textContent = g.starters.length + L(' начал · ', ' openings · ') + g.words.length + L(' слов', ' words') + (g.kids ? L(' · детям', ' · kids') : '');
      });
      this.count.textContent = L('Начал историй: ', 'Openings: ') + S.count(LANG, A.cfg.genres);
    },
    onShow: function () { A.look(); this.paint(); }
  });

  /* ------------------------------------------------------- the evening's stories */
  TV.screen('stories', {
    render: function (root) {
      var self = this, list = A.stories();
      var ui = TV.layout(root, { title: A.title(), sub: L('Истории', 'Stories'), hints: [['▲ ▼', L('выбор', 'select')], ['OK', L('открыть', 'open')], [L('Назад', 'Back'), L('назад', 'back')]] });
      var wrap = el('div', 'ow-shelf', null, ui.body);
      if (!list.length) {
        var e = el('div', 'ow-shelf-empty', null, wrap);
        A.icon('book', 'ow-shelf-icon', e);
        el('div', 'tv-h2', L('Пока ни одной истории', 'No stories yet'), e);
        el('p', 'tv-lead', L('Сыграйте партию — готовая история появится здесь, а её QR-код откроет её на телефоне.', 'Play a game — the finished story appears here, and its QR code opens it on a phone.'), e);
        e.appendChild(TV.button(L('Назад', 'Back'), function () { TV.back(); }, 'tv-btn--primary', { id: 'back', autofocus: true }));
        return;
      }
      var grid = el('div', 'ow-shelf-grid tv-scroll', null, wrap);
      list.forEach(function (st, i) {
        var c = el('div', 'ow-spine', null, grid);
        c.setAttribute('data-focus', ''); c.setAttribute('data-id', 'st-' + i);
        if (!i) { c.setAttribute('data-autofocus', ''); }
        var g = S.GENRES[st.lang || LANG] && S.GENRES[st.lang || LANG][st.genre];
        c.style.setProperty('--gc', (g && g.color) || '#c8a46a');
        A.icon(g ? g.icon : 'book', 'ow-spine-icon', c);
        var tx = el('div', 'ow-spine-text', null, c);
        el('div', 'ow-spine-title', st.title || L('Без названия', 'Untitled'), tx);
        var d = new Date(st.at || 0);
        el('div', 'ow-spine-sub', (st.genreName || '') + ' · ' + (st.words || 0) + ' ' + S.plural(st.words || 0, L('слово', 'word'), L('слова', 'words'), L('слов', 'words')) + ' · ' +
          (isNaN(d.getTime()) ? '' : ('0' + d.getDate()).slice(-2) + '.' + ('0' + (d.getMonth() + 1)).slice(-2) + ' ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2)), tx);
        el('div', 'ow-spine-qr' + (st.url ? ' is-on' : ''), st.url ? 'QR' : '', c);
        c.addEventListener('click', function () { TV.go('story', { i: i }); });
      });
      void self;
    },
    onShow: function () { A.look(); }
  });
  TV.screen('story', {
    render: function (root, params) {
      var st = A.stories()[(params && params.i) || 0];
      var ui = TV.layout(root, { title: A.title(), sub: L('История', 'Story'), hints: [['▲ ▼', L('листать', 'scroll')], [L('Назад', 'Back'), L('назад', 'back')]] });
      if (!st) { TV.after(10, function () { TV.back(); }); return; }
      var wrap = el('div', 'ow-storyview', null, ui.body);
      var book = el('div', 'ow-book ow-book--view tv-scroll', null, wrap);
      book.setAttribute('data-focus', ''); book.setAttribute('data-id', 'book'); book.setAttribute('data-autofocus', '');
      A.renderPieces(book, st, 38);
      var side = el('div', 'ow-panel ow-storyview-side', null, wrap);
      el('div', 'tv-eyebrow', st.genreName || '', side);
      el('div', 'ow-storyview-title', st.title || L('Без названия', 'Untitled'), side);
      var au = el('div', 'ow-authors', null, side);
      (st.authors || []).forEach(function (a) { var s = el('span', 'ow-author', null, au); var dot = el('b', '', '', s); dot.style.background = a.color; s.appendChild(document.createTextNode(a.name)); });
      if (st.url) {
        var q = el('div', 'ow-qr ow-qr--side', null, side);
        q.appendChild(Party.qr(st.url, 260));
        el('div', 'ow-url', st.url.replace(/^https?:\/\//, ''), side);
      } else {
        el('p', 'ow-side-text', L('Эта история не сохранилась на хабе — ссылки нет.', 'This story wasn\'t kept on the hub — there is no link.'), side);
      }
    },
    onShow: function () { A.look(); },
    onKey: function (key) {
      var b = TV.current().root.querySelector('.ow-book--view');
      if (!b) { return false; }
      if (key === TV.KEY.DOWN) { b.scrollTop += 220; return true; }
      if (key === TV.KEY.UP) { b.scrollTop -= 220; return true; }
      return false;
    }
  });
  /* a kept story (format «story 1») as book text: paragraphs of pieces, each underlined in its author's colour */
  A.renderPieces = function (box, st, size) {
    var text = el('div', 'ow-text ow-text--static', null, box);
    if (size) { text.style.fontSize = size + 'px'; }
    (st.paras || []).forEach(function (pp) {
      var p = el('p', 'ow-para', null, text);
      pp.forEach(function (piece) {
        var s = String(piece[0]), lead = (/^\s+/.exec(s) || [''])[0], a = piece[1];
        if (lead) { p.appendChild(document.createTextNode(lead)); s = s.slice(lead.length); }
        var parts = s.split('\n');
        parts.forEach(function (part, k) {
          if (k) { el('br', '', null, p); }
          if (!part) { return; }
          var sp = el('span', a < 0 ? 'ow-w is-start' : 'ow-w', part, p), au = st.authors && st.authors[a];
          if (au) { sp.style.borderBottomColor = au.color; }
        });
      });
    });
    return text;
  };

  return A;
})();
