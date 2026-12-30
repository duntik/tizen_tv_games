/* «Бункер» / «Полис» — app state, settings, the two looks (scene layers behind every screen), sound cues and the
   menu screens: home (two modes), how to play, settings, hub address, game settings. The game itself is in play.js. */
var Bk = (function () {
  'use strict';
  var B = Bunker, el = TV.el, A = {};
  A.GAME = 'bunker';
  B.setLang(LANG);

  /* -------------------------------------------------------------- settings */
  A.SPEECH = [30, 45, 60];
  A.DISCUSS = [60, 90, 120, 180];
  A.MODES = ['story', 'rescue', 'rebirth'];
  A.THREATS = ['auto', '1', '2', '3', '4'];
  A.DEFAULTS = { mode: 'story', level: 'family', speech: 45, discuss: 90, specials: true, traitor: false, outside: true, goals: true,
                 events: true, skip: false, court: true, threats: 'auto', humanHost: false };
  A.cfg = null;
  A.loadCfg = function () {
    var c = TV.store.get('cfg', null) || {}, k;
    A.cfg = {};
    for (k in A.DEFAULTS) { if (A.DEFAULTS.hasOwnProperty(k)) { A.cfg[k] = c.hasOwnProperty(k) ? c[k] : A.DEFAULTS[k]; } }
    var C = A.cfg;
    if (A.MODES.indexOf(C.mode) < 0) { C.mode = 'story'; }
    if (C.level !== 'adult') { C.level = 'family'; }
    if (A.SPEECH.indexOf(C.speech) < 0) { C.speech = 45; }
    if (A.DISCUSS.indexOf(C.discuss) < 0) { C.discuss = 90; }
    if (A.THREATS.indexOf(String(C.threats)) < 0) { C.threats = 'auto'; }
    C.threats = String(C.threats);
  };
  A.saveCfg = function () { TV.store.set('cfg', A.cfg); };
  A.cycle = function (list, v) { var i = list.indexOf(v); return list[(i + 1) % list.length]; };
  A.world = 'bunker';                          /* the mode chosen on the home screen */
  A.W = function () { return B.world(A.world); };
  A.isPolis = function () { return A.world === 'polis'; };
  A.modes = function () { return A.world === 'office' ? ['story', 'rescue'] : A.MODES; };
  A.WORLDS = ['bunker', 'polis', 'office'];
  A.title = function (w) { w = w || A.world; return w === 'polis' ? L('Полис', 'Polis') : (w === 'office' ? L('Офис', 'Office') : L('Бункер', 'Bunker')); };
  A.skin = function (w) { return { polis: 'tablet', office: 'memo', bunker: 'dossier' }[w || A.world] || 'dossier'; };
  /* the words that differ between the three worlds: A.w(key[, world]) */
  var WORDS = {
    inside: ['в бункере', 'in the bunker', 'в стенах', 'inside the walls', 'в штате', 'on the staff'],
    insideLow: ['в бункере', 'inside', 'в стенах', 'inside', 'в штате', 'kept on'],
    insideCap: ['В бункере', 'In the bunker', 'В стенах', 'Inside the walls', 'В штате', 'On the staff'],
    outsideCap: ['Снаружи', 'Outside', 'За воротами', 'Beyond the gates', 'Уволенные', 'Laid off'],
    outsideLow: ['снаружи', 'outside', 'за воротами', 'beyond the gates', 'уволен', 'laid off'],
    outsideYou: ['Ты снаружи', 'You are outside', 'Ты за воротами', 'You are beyond the gates', 'Тебя уволили', 'You\'ve been laid off'],
    outsideCard: ['Изгнанные — своя команда. В финале решите: штурм или свой лагерь. Пока — голосуй, спорь и делай ставки.', 'The exiles are a team. In the finale you\'ll choose: storm the bunker or build a camp. Until then: vote, argue and place bets.',
                  'Изгнанные — своя команда. В финале решите: штурм ворот или свой лагерь. Пока — голосуй, спорь и делай ставки.', 'The exiles are a team. In the finale you\'ll choose: storm the gates or build a camp. Until then: vote, argue and place bets.',
                  'Уволенные — своя команда. В финале решите: скандал с возвращением или свой стартап. Пока — голосуй, спорь и делай ставки.', 'The laid-off are a team. In the finale you\'ll choose: make a scene and get your jobs back, or start your own company. Until then: vote, argue and place bets.'],
    outsideGroup: ['Группа снаружи решает', 'The outside group decides', 'Изгнанные решают свою судьбу', 'The exiles decide their fate', 'Уволенные решают, что делать', 'The laid-off decide what to do'],
    outsideQ: ['Что делает группа снаружи?', 'What does the outside group do?', 'Что делают изгнанные?', 'What do the exiles do?', 'Что делают уволенные?', 'What do the laid-off do?'],
    storm: ['Штурмовать бункер', 'Storm the bunker', 'Штурмовать ворота', 'Storm the gates', 'Скандал и возвращение', 'Make a scene and come back'],
    camp: ['Строить свой лагерь', 'Build our own camp', 'Строить свой лагерь', 'Build our own camp', 'Открыть свой стартап', 'Start our own company'],
    places: ['Мест в бункере: ', 'Places in the bunker: ', 'Мест в стенах: ', 'Places inside the walls: ', 'Ставок в штате: ', 'Jobs left: '],
    leaving: [' покидает бункер…', ' is leaving the bunker…', ' уходит за ворота…', ' is going beyond the gates…', ' получает уведомление…', ' is getting the letter…'],
    expelledLog: ['Изгнан из бункера: ', 'Expelled from the bunker: ', 'Изгнан за ворота: ', 'Ostracised: ', 'Уволен: ', 'Laid off: '],
    voteTitle: ['Голосование', 'Vote', 'Остракизм', 'Ostracism', 'Сокращение', 'Redundancy vote'],
    voteQ: ['Кто не попадёт в бункер?', 'Who doesn\'t get into the bunker?', 'Чьё имя ты пишешь на черепке?', 'Whose name do you scratch on your shard?', 'Кого сокращаем?', 'Who gets let go?'],
    voteTV: ['Голосуйте на телефонах', 'Vote on your phones', 'Пишите имена на черепках', 'Scratch names on the shards', 'Голосуйте на телефонах', 'Vote on your phones'],
    yourVote: ['Твой голос: ', 'Your vote: ', 'На твоём черепке: ', 'On your shard: ', 'Твой голос: ', 'Your vote: '],
    counted: ['Итоги голосования', 'The result', 'Черепки подсчитаны', 'The shards are counted', 'Итоги голосования', 'The result'],
    discussQ: ['Кто не попадёт в бункер?', 'Who doesn\'t get into the bunker?', 'Кого изгоним за ворота?', 'Who do we send beyond the gates?', 'Кого сократим?', 'Who do we let go?'],
    deal: ['Раздать персонажей', 'Deal characters', 'Раздать граждан', 'Deal citizens', 'Раздать сотрудников', 'Deal employees'],
    char: ['Твой персонаж', 'Your character', 'Твой гражданин', 'Your citizen', 'Твой сотрудник', 'Your employee'],
    seenCards: ['посмотрели своих персонажей', 'have seen their characters', 'посмотрели своих граждан', 'have seen their citizens', 'посмотрели своих сотрудников', 'have seen their employees'],
    cataHead: ['Катастрофа', 'The catastrophe', 'Беда пришла в город', 'Trouble has come to the city', 'Приказ сверху', 'Orders from above'],
    needHead: ['Что нужно, чтобы выжить', 'What it takes to survive', 'Что поможет городу', 'What the city needs', 'Что нужно компании', 'What the company needs'],
    roomKicker: ['Карта бункера', 'Bunker card', 'Карта полиса', 'Polis card', 'Карта компании', 'Company card'],
    roomHas: ['В бункере есть', 'The bunker has', 'В городе есть', 'The city has', 'В компании есть', 'The company has'],
    threatWord: ['Угроза', 'Threat', 'Беда', 'Trouble', 'Проблема', 'Problem'],
    threatPrep: ['Готовьтесь: впереди угроза', 'Prepare: a threat is coming', 'Готовьтесь: идёт беда', 'Prepare: trouble is coming', 'Готовьтесь: на горизонте проблема', 'Prepare: a problem is on the horizon'],
    survivors: ['Выжившие в бункере', 'The survivors in the bunker', 'Граждане в стенах', 'The citizens inside the walls', 'Оставшиеся в штате', 'Those who kept their jobs'],
    bring: ['Каждый приносит в бункер своё', 'Everyone brings something to the bunker', 'Каждый приносит городу своё', 'Everyone brings the city something', 'Каждый приносит компании своё', 'Everyone brings the company something'],
    court: ['Суд выживших', 'The survivors\' court', 'Суд граждан', 'The citizens\' court', 'Аттестация', 'Performance review'],
    chronicle: ['Журнал бункера', 'The bunker log', 'Хроника полиса', 'Chronicle of the polis', 'Квартальный отчёт', 'The quarterly report'],
    sabotage: ['Ночью в бункере что-то случилось…', 'Something happened in the bunker last night…', 'Что-то случилось в городе…', 'Something happened in the city…', 'В офисе что-то пошло не так…', 'Something went wrong in the office…'],
    traitor: ['Предатель', 'The traitor', 'Лазутчик', 'The spy', 'Крот конкурентов', 'The competitors\' mole'],
    traitorYou: ['Ты — предатель', 'You are the traitor', 'Ты — лазутчик врага', 'You are the enemy\'s spy', 'Ты — крот конкурентов', 'You are the competitors\' mole'],
    traitorGoal: ['Ты побеждаешь, если бункер падёт. Не выдай себя.', 'You win if the bunker falls. Don\'t give yourself away.', 'Ты побеждаешь, если город падёт. Не выдай себя.', 'You win if the city falls. Don\'t give yourself away.', 'Ты побеждаешь, если компания развалится. Не выдай себя.', 'You win if the company goes under. Don\'t give yourself away.'],
    dossier: ['Досье изгнанного', 'The exile\'s dossier', 'Остракон · все карты открыты', 'Ostrakon · every card revealed', 'Личное дело уволенного', 'The personnel file'],
    round1: ['Первый раунд: все открывают профессию.', 'Round one: everyone reveals their profession.', 'Первый раунд: все открывают занятие.', 'Round one: everyone reveals their occupation.', 'Первый раунд: все открывают должность.', 'Round one: everyone reveals their job title.'],
    round1now: ['Открывает профессию на телефоне…', 'Revealing their profession on the phone…', 'Открывает занятие на телефоне…', 'Revealing their occupation on the phone…', 'Открывает должность на телефоне…', 'Revealing their job title on the phone…'],
    oneExile: ['В этом раунде — одно изгнание', 'One exile this round', 'В этом раунде — один остракизм', 'One ostracism this round', 'В этом раунде — одно сокращение', 'One redundancy this round'],
    exiles: ['Изгнаний: ', 'Exiles: ', 'Изгнаний: ', 'Exiles: ', 'Сокращений: ', 'Redundancies: '],
    lot: ['Рулетка решает', 'The roulette decides', 'Клеротерий решает', 'The kleroterion decides', 'Решает генератор случайных чисел', 'The random number generator decides'],
    youInside: ['Ты в бункере.', 'You are in the bunker.', 'Ты в стенах.', 'You are inside the walls.', 'Ты остаёшься в штате.', 'You keep your job.'],
    youOutside: ['Ты снаружи.', 'You are outside.', 'Ты за воротами.', 'You are beyond the gates.', 'Тебя сократили.', 'You were let go.'],
    verdict_thrive: ['Бункер выстоял', 'The bunker held out', 'Полис процветает', 'The polis flourishes', 'Компания процветает', 'The company is thriving'],
    verdict_barely: ['Выжили — едва-едва', 'They survived — barely', 'Город выстоял', 'The city stood', 'Компания еле держится', 'The company is hanging on'],
    verdict_fall: ['Бункер пал', 'The bunker fell', 'Город пал', 'The city fell', 'Компания закрылась', 'The company went under']
  };
  A.w = function (key, world) {
    var r = WORDS[key], i = { bunker: 0, polis: 2, office: 4 }[world || A.world] || 0;
    if (!r) { return key; }
    return L(r[i], r[i + 1]);
  };
  A.tips = function (world) {
    var T = {
      bunker: [['Совет: не открывай фобию в первых раундах — её легко использовать против тебя.', 'Tip: don\'t reveal your phobia early — it\'s easy to use against you.'],
               ['Совет: угрозы видны заранее. Открой карту, которая против них помогает.', 'Tip: the threats are known in advance. Reveal a card that helps against them.'],
               ['Совет: «Полезно» и «В бункере» на карте — это то, что засчитают в финале.', 'Tip: “Helps with” and “In the bunker” on a card are what the finale counts.'],
               ['Совет: особые карты играются с телефона — смотри, когда каждую можно сыграть.', 'Tip: special cards are played from the phone — check when each one can be used.'],
               ['Совет: изгнанные тоже голосуют. Не ссорься со всеми сразу.', 'Tip: the exiles vote too. Don\'t fall out with everyone at once.'],
               ['Совет: хорошая речь — это «что я сделаю для бункера», а не «почему они хуже».', 'Tip: a good speech is “what I\'ll do for the bunker”, not “why they\'re worse”.']],
      polis: [['Совет: при аристократии открытая мудрая душа даёт двойной голос.', 'Tip: under aristocracy an open wise soul gives you a double vote.'],
              ['Совет: при олигархии голос весит столько, сколько открытое имущество.', 'Tip: under oligarchy your vote weighs as much as your open property.'],
              ['Совет: испорченные души тянут город к тирании. Иногда душу лучше скрыть.', 'Tip: corrupt souls drag the city towards tyranny. Sometimes it\'s better to keep a soul hidden.'],
              ['Совет: беды видны заранее. Открой занятие или имущество, которые против них помогут.', 'Tip: the troubles are known in advance. Reveal an occupation or property that helps against them.'],
              ['Совет: при тирании заговор — на телефоне. Половина граждан — и тиран свергнут.', 'Tip: under tyranny the plot is on your phone. Half the citizens — and the tyrant falls.']],
      office: [['Совет: «скелет в шкафу» лучше держать закрытым до последнего.', 'Tip: keep your skeleton in the closet shut for as long as you can.'],
               ['Совет: проблемы компании видны заранее. Покажи, чем ты против них полезен.', 'Tip: the company\'s problems are known in advance. Show how you help against them.'],
               ['Совет: уволенные тоже голосуют. Не сжигай мосты.', 'Tip: the laid-off vote too. Don\'t burn your bridges.'],
               ['Совет: особые карты играются с телефона — смотри, когда каждую можно сыграть.', 'Tip: special cards are played from the phone — check when each one can be used.']]
    };
    return (T[world] || T.bunker).map(function (x) { return L(x[0], x[1]); });
  };
  A.modeName = function (m) {
    return { story: L('История выживания', 'Survival story'), rescue: L('Спасение', 'Rescue'), rebirth: L('Возрождение', 'Rebirth') }[m];
  };
  A.modeText = function (m) {
    var polis = A.isPolis();
    return {
      story: polis ? L('Мало попасть в стены: в финале беды ударят по городу, а исход решат карты граждан и их суд.', 'Getting inside the walls isn\'t enough: in the finale the troubles strike, and the citizens\' cards and their court decide the outcome.')
                   : L('Мало попасть внутрь: в финале угрозы ударят по бункеру, а исход решат карты выживших и их суд.', 'Getting in isn\'t enough: in the finale the threats strike the bunker, and the survivors\' cards and their court decide the outcome.'),
      rescue: polis ? L('Главное — остаться в стенах. Кто внутри, тот и победил; хроника — для интереса.', 'All that matters is staying inside the walls. Whoever is inside wins; the chronicle is just for fun.')
                    : L('Главное — попасть внутрь. Кто в бункере, тот и победил; эпилог — для интереса.', 'All that matters is getting in. Whoever is in the bunker wins; the epilogue is just for fun.'),
      rebirth: L('Выжившие должны продолжить род: внутри нужна пара мужчины и женщины, способных иметь детей, и убежище должно выстоять.', 'The survivors must carry on humanity: inside there must be a man and a woman who can have children, and the shelter must hold out.')
    }[m];
  };

  /* ---------------------------------------------------------------- sounds
     Synthesised cues; silent when the kit sound is off. Bunker: siren, clank, geiger, doom. Polis: lyre, gong, horn, shards. */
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
        g.gain.linearRampToValueAtTime(s[4] || 0.06, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t1);
        o.connect(g); g.connect(actx.destination);
        o.start(t0); o.stop(t1 + 0.05);
      }
    } catch (e) { /* sound must never break the game */ }
  }
  A.cue = function (name) {
    if (!TV.sound()) { return; }
    var lyre = [['triangle', 392, 0, 0.9, 0.07], ['triangle', 494, 0.12, 0.9, 0.06], ['triangle', 587, 0.24, 1.0, 0.06], ['triangle', 784, 0.36, 1.2, 0.05]];
    var C = {
      siren: [['sawtooth', 420, 0, 0.9, 0.035, 760], ['sawtooth', 760, 0.9, 0.9, 0.035, 420]],
      clank: [['square', 110, 0, 0.18, 0.05], ['square', 82, 0.12, 0.35, 0.05]],
      flip: [['triangle', 660, 0, 0.08, 0.05], ['triangle', 990, 0.06, 0.12, 0.04]],
      geiger: [['square', 1800, 0, 0.02, 0.03], ['square', 1700, 0.09, 0.02, 0.03], ['square', 1900, 0.14, 0.02, 0.03], ['square', 1750, 0.31, 0.02, 0.03], ['square', 1850, 0.37, 0.02, 0.03]],
      doom: [['sine', 98, 0, 1.4, 0.08], ['sine', 73, 0.3, 1.6, 0.07]],
      gavel: [['square', 196, 0, 0.08], ['square', 196, 0.16, 0.08], ['square', 147, 0.32, 0.25]],
      good: [['triangle', 523, 0, 0.25], ['triangle', 659, 0.15, 0.25], ['triangle', 784, 0.3, 0.5]],
      lyre: lyre,
      gong: [['sine', 130, 0, 2.6, 0.09], ['sine', 196, 0, 1.8, 0.04], ['sine', 262, 0.02, 1.2, 0.025]],
      horn: [['triangle', 220, 0, 0.5, 0.06], ['triangle', 330, 0.45, 0.8, 0.06]],
      shard: [['square', 2200, 0, 0.03, 0.025], ['triangle', 1400, 0.03, 0.08, 0.03]]
    };
    var polis = A.isPolis();
    var map = { round: polis ? 'horn' : 'siren', reveal: polis ? 'lyre' : 'flip', threat: polis ? 'gong' : 'geiger', out: polis ? 'gong' : 'doom', vote: polis ? 'shard' : 'clank', ok: 'good', event: polis ? 'lyre' : 'clank' };
    var spec = C[map[name] || name];
    if (!spec) { TV.sfx(name); return; }
    tone(spec);
  };

  /* ---------------------------------------------------------------- scenes
     One layer behind every screen. Bunker: a concrete wall with a lamp that pulses amber, hazard stripes and slow dust.
     Polis: a night over the city — a temple front, columns at the sides, a meander band and a terracotta moon. */
  var scene = null;
  function bunkerScene(root) {
    el('div', 'bk-wall', null, root);
    el('div', 'bk-lamp', null, root);
    var dust = el('div', 'bk-dust', null, root), r = TV.rng('bunker-dust');
    for (var i = 0; i < 26; i++) {
      var d = el('i', '', null, dust), dur = 14 + r() * 16;
      d.style.left = Math.round(r() * 1900) + 'px';
      d.style.top = Math.round(r() * 1000) + 'px';
      d.style.animationDuration = dur.toFixed(1) + 's';
      d.style.animationDelay = (-r() * dur).toFixed(1) + 's';
      d.style.opacity = String(Math.round((0.15 + r() * 0.35) * 100) / 100);
    }
    el('div', 'bk-stripes bk-stripes--top', null, root);
    el('div', 'bk-stripes bk-stripes--bottom', null, root);
    var door = el('div', 'bk-door', null, root);
    door.innerHTML = '<svg viewBox="0 0 400 400" aria-hidden="true"><circle cx="200" cy="200" r="190" class="bk-door-rim"/><circle cx="200" cy="200" r="150" class="bk-door-face"/>' +
      '<g class="bk-door-wheel"><circle cx="200" cy="200" r="62" fill="none" stroke-width="14"/><path d="M200 120v160M120 200h160M143 143l114 114M257 143L143 257" stroke-width="12"/><circle cx="200" cy="200" r="20"/></g>' +
      '<g class="bk-door-bolts"><circle cx="200" cy="30" r="9"/><circle cx="370" cy="200" r="9"/><circle cx="200" cy="370" r="9"/><circle cx="30" cy="200" r="9"/><circle cx="320" cy="80" r="9"/><circle cx="80" cy="320" r="9"/><circle cx="80" cy="80" r="9"/><circle cx="320" cy="320" r="9"/></g></svg>';
  }
  function column(x, h) {
    var s = '';
    for (var f = 0; f < 5; f++) { s += '<rect x="' + (x + 10 + f * 16) + '" y="70" width="8" height="' + (h - 110) + '" class="pl-flute"/>'; }
    return '<g><rect x="' + (x - 8) + '" y="0" width="116" height="36" class="pl-cap"/><path d="M' + (x - 2) + ' 36h104l-10 34H' + (x + 8) + 'z" class="pl-cap"/>' +
      '<rect x="' + x + '" y="70" width="100" height="' + (h - 110) + '" class="pl-shaft"/>' + s +
      '<rect x="' + (x - 12) + '" y="' + (h - 40) + '" width="124" height="40" class="pl-cap"/></g>';
  }
  function polisScene(root) {
    el('div', 'pl-sky', null, root);
    el('div', 'pl-moon', null, root);
    var stars = el('div', 'pl-stars', null, root), r = TV.rng('polis-stars');
    for (var i = 0; i < 40; i++) {
      var s = el('i', i % 6 === 0 ? 'is-big' : '', null, stars);
      s.style.left = Math.round(r() * 1900) + 'px';
      s.style.top = Math.round(r() * 520) + 'px';
      s.style.opacity = String(Math.round((0.2 + r() * 0.6) * 100) / 100);
    }
    var city = el('div', 'pl-city', null, root);
    /* a temple on a hill, houses below — one SVG */
    var t = '<svg viewBox="0 0 1920 420" preserveAspectRatio="none" aria-hidden="true">' +
      '<path class="pl-hill" d="M0 420V300C300 250 520 190 760 175S1200 170 1400 210 1760 280 1920 300V420z"/>' +
      '<g class="pl-temple"><path d="M820 120L960 62 1100 120z"/><rect x="826" y="120" width="268" height="14"/>';
    for (var c = 0; c < 8; c++) { t += '<rect x="' + (836 + c * 33) + '" y="134" width="16" height="58"/>'; }
    t += '<rect x="816" y="192" width="288" height="12"/></g><path class="pl-houses" d="';
    var x = 0, q = TV.rng('polis-houses');
    while (x < 1920) {
      var w = 40 + Math.round(q() * 70), h = 30 + Math.round(q() * 60), base = 340 + Math.round(q() * 30);
      if (x > 760 && x < 1160) { x += w; continue; }
      t += 'M' + x + ' 420V' + (base - h) + 'h' + w + 'V420z';
      x += w + Math.round(q() * 14);
    }
    t += '"/></svg>';
    city.innerHTML = t;
    var cols = el('div', 'pl-columns', null, root);
    cols.innerHTML = '<svg class="pl-col-l" viewBox="0 0 130 1080" aria-hidden="true">' + column(14, 1080) + '</svg><svg class="pl-col-r" viewBox="0 0 130 1080" aria-hidden="true">' + column(14, 1080) + '</svg>';
    el('div', 'pl-meander pl-meander--top', null, root);
    el('div', 'pl-meander pl-meander--bottom', null, root);
  }
  function officeScene(root) {
    el('div', 'of-floor', null, root);
    var lights = el('div', 'of-lights', null, root);
    for (var i = 0; i < 5; i++) { var l = el('i', i === 3 ? 'is-flicker' : '', null, lights); l.style.left = (120 + i * 380) + 'px'; }
    var d = el('div', 'of-desks', null, root), q = TV.rng('office-desks'), t = '<svg viewBox="0 0 1920 360" preserveAspectRatio="none" aria-hidden="true">', x = 40;
    while (x < 1880) {
      var w = 180 + Math.round(q() * 60);
      t += '<rect class="of-desk" x="' + x + '" y="250" width="' + w + '" height="16"/><rect class="of-desk" x="' + (x + 10) + '" y="266" width="10" height="94"/><rect class="of-desk" x="' + (x + w - 20) + '" y="266" width="10" height="94"/>';
      t += '<rect class="of-desk" x="' + (x + w / 2 - 50) + '" y="160" width="100" height="70" rx="6"/><rect class="of-screen" x="' + (x + w / 2 - 44) + '" y="166" width="88" height="58"/><rect class="of-desk" x="' + (x + w / 2 - 6) + '" y="230" width="12" height="20"/>';
      x += w + 60 + Math.round(q() * 40);
    }
    d.innerHTML = t + '</svg>';
  }
  A.look = function (world, opts) {
    var stage = document.querySelector('.tv-stage');
    if (!scene) {
      scene = el('div', 'bk-scene');
      scene.setAttribute('aria-hidden', 'true');
      stage.insertBefore(scene, stage.firstChild);
    }
    world = world || A.world;
    if (scene.kind !== world) {
      scene.kind = world;
      TV.clear(scene);
      if (world === 'polis') { polisScene(scene); } else if (world === 'office') { officeScene(scene); } else { bunkerScene(scene); }
    }
    var b = document.body.classList;
    b.toggle('look-polis', world === 'polis');
    b.toggle('look-office', world === 'office');
    b.toggle('look-bunker', world !== 'polis' && world !== 'office');
    b.toggle('bk-hero', !!(opts && opts.hero));
    b.toggle('bk-alarm', !!(opts && opts.alarm));
  };
  A.sceneKind = function () { return scene ? scene.kind : null; };

  /* ---------------------------------------------------------------- widgets */
  A.optionRow = function (label, onPick, id) {
    var b = el('div', 'tv-btn tv-btn--wide tv-btn--left bk-opt');
    b.setAttribute('data-focus', '');
    if (id) { b.setAttribute('data-id', id); }
    el('span', 'bk-opt-label', label, b);
    b.note = el('span', 'tv-btn-note', '', b);
    b.addEventListener('click', function () { onPick(b); });
    return b;
  };
  A.disable = function (node, off) {
    node.classList.toggle('is-disabled', !!off);
    if (off) { node.setAttribute('data-disabled', ''); } else { node.removeAttribute('data-disabled'); }
  };
  A.wordmark = function (parent, world, small) {
    var w = el('div', 'bk-wordmark bk-wordmark--' + world + (small ? ' is-small' : ''), null, parent);
    var ic = el('div', 'bk-wm-icon', null, w);
    ic.innerHTML = world === 'office'
      ? '<svg viewBox="0 0 100 100" aria-hidden="true"><rect x="8" y="30" width="84" height="58" rx="8" fill="none" stroke="currentColor" stroke-width="8"/><path d="M34 30V18h32v12" fill="none" stroke="currentColor" stroke-width="8"/><path d="M8 54h84" stroke="currentColor" stroke-width="6"/></svg>'
      : world === 'polis'
      ? '<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 8L92 30H8z" fill="currentColor"/><rect x="10" y="32" width="80" height="6" fill="currentColor"/><rect x="16" y="42" width="10" height="38" fill="currentColor"/><rect x="34" y="42" width="10" height="38" fill="currentColor"/><rect x="56" y="42" width="10" height="38" fill="currentColor"/><rect x="74" y="42" width="10" height="38" fill="currentColor"/><rect x="6" y="84" width="88" height="8" fill="currentColor"/></svg>'
      : '<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="44" fill="none" stroke="currentColor" stroke-width="8"/><circle cx="50" cy="50" r="16" fill="none" stroke="currentColor" stroke-width="7"/><path d="M50 18v64M18 50h64" stroke="currentColor" stroke-width="7"/></svg>';
    el('div', 'bk-wm-text', world === 'polis' ? L('ПОЛИС', 'POLIS') : (world === 'office' ? L('ОФИС', 'OFFICE') : L('БУНКЕР', 'BUNKER')), w);
    return w;
  };
  /* a small SVG icon for each meter */
  var ICONS = {
    food: '<path d="M20 30h60v50a8 8 0 0 1-8 8H28a8 8 0 0 1-8-8z"/><rect x="16" y="18" width="68" height="10" rx="3"/>',
    water: '<path d="M50 10C38 32 24 46 24 62a26 26 0 0 0 52 0c0-16-14-30-26-52z"/>',
    power: '<path d="M58 6L22 56h24l-6 38 38-54H54z"/>',
    air: '<path d="M10 36h56a12 12 0 1 0-12-12M10 54h72a12 12 0 1 1-12 12M10 72h40" fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round"/>',
    med: '<path d="M38 10h24v28h28v24H62v28H38V62H10V38h28z"/>',
    mor: '<circle cx="50" cy="50" r="40" fill="none" stroke="currentColor" stroke-width="9"/><circle cx="36" cy="42" r="6"/><circle cx="64" cy="42" r="6"/><path d="M30 60q20 18 40 0" fill="none" stroke="currentColor" stroke-width="8" stroke-linecap="round"/>',
    def: '<path d="M50 6l38 14v28c0 24-16 38-38 46C28 86 12 72 12 48V20z"/>',
    grain: '<path d="M50 94V30M50 40c-14-4-20-14-20-26 12 2 20 10 20 22M50 40c14-4 20-14 20-26-12 2-20 10-20 22M50 62c-14-4-20-14-20-26 12 2 20 10 20 22M50 62c14-4 20-14 20-26-12 2-20 10-20 22" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round"/>',
    walls: '<path d="M8 90V34h14v12h12V34h14v12h12V34h14v12h12V34h14v56z"/>',
    gold: '<circle cx="50" cy="50" r="40"/><circle cx="50" cy="50" r="26" fill="none" stroke="#000" stroke-opacity=".35" stroke-width="6"/>',
    faith: '<path d="M50 8L90 30H10z"/><rect x="14" y="34" width="72" height="6"/><rect x="20" y="44" width="10" height="34"/><rect x="45" y="44" width="10" height="34"/><rect x="70" y="44" width="10" height="34"/><rect x="10" y="82" width="80" height="8"/>',
    harm: '<path d="M30 88V30q0-20 20-20t20 20v58M30 40h40M30 60h40M42 30v58M58 30v58" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round"/>',
    health: '<path d="M50 88C18 64 8 48 8 32a20 20 0 0 1 42-10 20 20 0 0 1 42 10c0 16-10 32-42 56z"/>',
    budget: '<rect x="8" y="26" width="84" height="52" rx="8"/><circle cx="50" cy="52" r="14" fill="#000" fill-opacity=".35"/>',
    deadline: '<circle cx="50" cy="52" r="38" fill="none" stroke="currentColor" stroke-width="9"/><path d="M50 30v24l14 10" fill="none" stroke="currentColor" stroke-width="8" stroke-linecap="round"/><rect x="40" y="4" width="20" height="10" rx="3"/>',
    coffee: '<path d="M14 34h56v30a20 20 0 0 1-20 20H34a20 20 0 0 1-20-20z"/><path d="M70 42h8a10 10 0 0 1 0 20h-8" fill="none" stroke="currentColor" stroke-width="7"/><path d="M30 10q6 8 0 16M46 10q6 8 0 16" fill="none" stroke="currentColor" stroke-width="5"/>',
    rep: '<path d="M50 8l12 26 28 3-21 19 6 28-25-14-25 14 6-28-21-19 28-3z"/>',
    it: '<rect x="12" y="10" width="76" height="22" rx="4"/><rect x="12" y="39" width="76" height="22" rx="4"/><rect x="12" y="68" width="76" height="22" rx="4"/><circle cx="24" cy="21" r="4" fill="#000" fill-opacity=".4"/><circle cx="24" cy="50" r="4" fill="#000" fill-opacity=".4"/><circle cx="24" cy="79" r="4" fill="#000" fill-opacity=".4"/>'
  };
  A.icon = function (m) { return '<svg viewBox="0 0 100 100" aria-hidden="true" fill="currentColor">' + (ICONS[m] || '') + '</svg>'; };

  /* ------------------------------------------------------------------ hub */
  A.hub = { ok: null };
  A.hubHost = function () { return String(Party.url()).replace(/^https?:\/\//, ''); };
  A.checkHub = function (cb) { Party.available(function (ok) { A.hub.ok = !!ok; if (cb) { cb(A.hub.ok); } }); };

  /* ------------------------------------------------------------------ home */
  function tile(world) {
    var t = el('div', 'tv-tile bk-mode bk-mode--' + world);
    t.setAttribute('data-focus', '');
    t.setAttribute('data-id', world);
    t.setAttribute('data-action', world);
    var art = el('div', 'bk-mode-art', null, t);
    art.innerHTML = world === 'office'
      ? '<svg viewBox="0 0 240 160" aria-hidden="true"><rect x="40" y="30" width="160" height="100" rx="10"/><rect x="52" y="42" width="136" height="76" rx="4" class="bk-mode-dot"/><rect x="104" y="130" width="32" height="14"/><rect x="70" y="144" width="100" height="10" rx="4"/><path d="M70 70h60M70 86h90M70 102h40" stroke-width="8" class="bk-mode-line"/></svg>'
      : world === 'polis'
      ? '<svg viewBox="0 0 240 160" aria-hidden="true"><path d="M120 14L222 58H18z"/><rect x="20" y="62" width="200" height="10"/><rect x="34" y="78" width="18" height="58"/><rect x="74" y="78" width="18" height="58"/><rect x="148" y="78" width="18" height="58"/><rect x="188" y="78" width="18" height="58"/><rect x="10" y="140" width="220" height="12"/><circle cx="120" cy="44" r="8" class="bk-mode-dot"/></svg>'
      : '<svg viewBox="0 0 240 160" aria-hidden="true"><circle cx="120" cy="80" r="66" fill="none" stroke-width="12"/><circle cx="120" cy="80" r="44"/><circle cx="120" cy="80" r="22" fill="none" stroke-width="8" class="bk-mode-wheel"/><path d="M120 48v64M88 80h64" stroke-width="8" class="bk-mode-wheel"/></svg>';
    var tx = el('div', 'bk-mode-text', null, t);
    el('div', 'tv-tile-title', A.title(world), tx);
    t.sub = el('div', 'tv-tile-sub', '', tx);
    return t;
  }
  TV.screen('home', {
    render: function (root) {
      var self = this;
      root.classList.add('bk-home-screen');
      var ui = TV.layout(root, { title: L('Бункер', 'Bunker'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('открыть', 'open')], [L('Назад', 'Back'), L('выход', 'exit')]] });
      ui.right.appendChild(langButton('tv-btn--small bk-lang'));
      this.chipHub = el('div', 'tv-chip bk-hubchip', L('Хаб: проверяем…', 'Hub: checking…'), ui.right);
      var home = el('div', 'bk-home', null, ui.body);
      var left = el('div', 'bk-home-left', null, home);
      this.eyebrow = el('div', 'tv-eyebrow', L('Игра на выживание · 4–16 игроков', 'A survival party game · 4–16 players'), left);
      this.mark = el('div', 'bk-home-mark', null, left);
      this.lead = el('p', 'tv-lead bk-home-lead', '', left);
      this.stats = el('div', 'tv-chips bk-home-stats', null, left);
      var menu = el('div', 'bk-home-menu', null, home);
      var modes = el('div', 'bk-modes tv-stagger', null, menu);
      this.tB = tile('bunker'); this.tP = tile('polis'); this.tO = tile('office');
      this.tB.classList.add('tv-anim-rise'); this.tP.classList.add('tv-anim-rise'); this.tO.classList.add('tv-anim-rise');
      modes.appendChild(this.tB); modes.appendChild(this.tP); modes.appendChild(this.tO);
      var row = el('div', 'bk-home-row', null, menu);
      row.appendChild(this.small('?', L('Как играть', 'How to play'), L('Правила и режимы', 'Rules and modes'), 'howto'));
      row.appendChild(this.small('≡', L('Настройки', 'Settings'), L('Звук, хаб, статистика', 'Sound, hub, stats'), 'settings'));
      ({ polis: this.tP, office: this.tO }[A.world] || this.tB).setAttribute('data-autofocus', '');
      menu.addEventListener('tv:focus', function (e) {
        var id = e.target.getAttribute('data-id');
        if (id === 'bunker' || id === 'polis' || id === 'office') { A.world = id; self.paint(); }
      });
      this.paint();
    },
    small: function (mark, title, sub, id) {
      var t = el('div', 'tv-tile tv-tile--row bk-small', [el('div', 'tv-tile-mark', mark), el('div', 'bk-small-text', [el('div', 'tv-tile-title', title), el('div', 'tv-tile-sub', sub)])]);
      t.setAttribute('data-focus', '');
      t.setAttribute('data-id', id);
      t.setAttribute('data-action', id);
      return t;
    },
    onShow: function () {
      var self = this;
      this.paint();
      A.checkHub(function () { if (TV.current().name === 'home') { self.paint(); } });
    },
    paint: function () {
      var hub = A.hub, saved = A.party.resumable(), st = TV.store.get('stats', {}) || {};
      A.look(A.world, { hero: true });
      TV.clear(this.mark);
      A.wordmark(this.mark, A.world);
      this.lead.textContent = A.world === 'office'
        ? L('Компания сокращает половину штата. У каждого — тайное досье сотрудника. Докажи, что без тебя отдел развалится.', 'The company is cutting half its staff. Everyone has a secret employee file. Prove the department would collapse without you.')
        : A.isPolis()
        ? L('Город может прокормить лишь половину граждан. Остальные уйдут за ворота — решайте, кто, на черепках.', 'The city can feed only half its citizens. The rest go beyond the gates — decide who, on pottery shards.')
        : L('Катастрофа. В бункере мест только для половины. У каждого — тайный персонаж на телефоне. Убедите остальных, что без вас не выжить.', 'Catastrophe. The bunker has room for only half of you. Everyone has a secret character on their phone. Convince the others they can\'t survive without you.');
      this.chipHub.className = 'tv-chip bk-hubchip' + (hub.ok ? ' is-ok' : (hub.ok === false ? ' is-down' : ''));
      this.chipHub.textContent = hub.ok ? L('Хаб на связи', 'Hub online') : (hub.ok === false ? L('Хаб недоступен', 'Hub unavailable') : L('Хаб: проверяем…', 'Hub: checking…'));
      var subs = {
        bunker: L('Классический «Бункер» с угрозами, событиями и предателем', 'Classic Bunker with threats, events and a traitor'),
        polis: L('Древняя Греция: правления Платона, остракизм и тирания', 'Ancient Greece: Plato\'s regimes, ostracism and tyranny'),
        office: L('Сокращения в компании: скелеты в шкафах и аттестация', 'Company layoffs: skeletons in closets and a performance review')
      };
      var self = this;
      [['bunker', this.tB], ['polis', this.tP], ['office', this.tO]].forEach(function (x) {
        var t = x[1];
        t.classList.toggle('is-unavail', hub.ok === false);
        if (hub.ok === false) { t.sub.textContent = L('Нужен домашний сервер игр — он не отвечает. OK — проверить ещё раз', 'Needs the home game server — it isn\'t responding. OK — check again'); }
        else if (saved && saved.world === x[0]) { t.sub.textContent = L('Продолжить партию · код ', 'Continue the game · code ') + saved.code; }
        else { t.sub.textContent = subs[x[0]]; }
      });
      TV.clear(this.stats);
      var s = st[A.world] || {};
      if (s.games) {
        el('div', 'tv-chip', [L('Партий', 'Games'), el('b', '', String(s.games))], this.stats);
        el('div', 'tv-chip', [L('Выстоял', 'Held out'), el('b', '', String(s.alive || 0))], this.stats);
        el('div', 'tv-chip', [L('Пал', 'Fell'), el('b', '', String(s.fall || 0))], this.stats);
      } else {
        el('div', 'tv-chip', [L('Игроков', 'Players'), el('b', '', '4–16')], this.stats);
        el('div', 'tv-chip', [L('Раундов', 'Rounds'), el('b', '', '5')], this.stats);
        el('div', 'tv-chip', [L('Телефоны', 'Phones'), el('b', '', L('нужны', 'needed'))], this.stats);
      }
      void self;
    },
    tryPlay: function (world) {
      var self = this;
      A.world = world;
      if (A.hub.ok) { TV.go('lobby'); return; }
      TV.toast(L('Проверяем хаб…', 'Checking the hub…'), 1200);
      A.checkHub(function (ok) {
        if (TV.current().name !== 'home') { return; }
        self.paint();
        if (ok) { TV.go('lobby'); return; }
        TV.dialog({
          title: L('Хаб не отвечает', 'The hub isn\'t responding'),
          text: L('В эту игру играют с телефонами: у каждого свой тайный персонаж. Для этого нужен сервер игр по адресу ', 'This game is played with phones: everyone has a secret character. That needs the game server at ') + A.hubHost() +
                L('. Проверь, что он включён и телевизор в той же сети Wi-Fi.', '. Check it\'s switched on and the TV is on the same Wi-Fi.'),
          buttons: [
            { label: L('Проверить снова', 'Check again'), primary: true, onPick: function () { self.tryPlay(world); } },
            { label: L('Адрес хаба', 'Hub address'), onPick: function () { TV.go('hubaddr'); } },
            { label: L('Закрыть', 'Close') }
          ]
        });
      });
    },
    actions: {
      bunker: function () { this.tryPlay('bunker'); },
      polis: function () { this.tryPlay('polis'); },
      office: function () { this.tryPlay('office'); },
      howto: function () { TV.go('howto'); },
      settings: function () { TV.go('settings'); }
    }
  });

  /* ------------------------------------------------------------ how to play */
  function sections() {
    var polis = A.isPolis(), W = A.W(), out = [];
    var office = A.world === 'office';
    out.push({ id: 'goal', t: L('Суть', 'The idea'), p: office ? [
      L('Компания объявила сокращения: работу сохранит только половина сотрудников.', 'The company has announced layoffs: only half the staff will keep their jobs.'),
      L('У каждого на телефоне тайное досье: должность со стажем, здоровье, хобби, скелет в шкафу, офисная привычка, ящик стола и два факта. Каждый раунд вы открываете по карте и доказываете, что без вас отдел развалится.', 'Everyone has a secret file on their phone: job title and experience, health, hobby, a skeleton in the closet, an office habit, a desk drawer and two facts. Each round you reveal one card and prove the department would fall apart without you.'),
      L('В финале — «квартальный отчёт»: проблемы компании ударят по тем, кто остался.', 'In the finale comes the quarterly report: the company\'s problems hit those who stayed.')] : polis ? [
      L('Беда пришла в город: внутри стен хватит места лишь половине граждан. Остальных ждёт остракизм — изгнание за городские ворота.', 'Trouble has come to the city: there is room inside the walls for only half the citizens. The rest face ostracism — exile beyond the city gates.'),
      L('У каждого на телефоне тайный гражданин: занятие, биология, здоровье, имущество, душа и два факта. Каждый раунд вы открываете по карте и доказываете, что городу без вас не обойтись.', 'Everyone has a secret citizen on their phone: occupation, biology, health, property, soul and two facts. Each round you reveal one card and argue that the city can\'t do without you.'),
      L('Правление города (одно из пяти по Платону) меняет вес голосов, ничьи и цель партии.', 'The city\'s government (one of Plato\'s five) changes how much votes weigh, how ties are settled and what the game is for.')] : [
      L('Случилась катастрофа. Мест в бункере — ровно половина от числа игроков. Кто не попадёт внутрь, останется снаружи.', 'A catastrophe has struck. The bunker has places for exactly half the players. Whoever doesn\'t get in stays outside.'),
      L('У каждого на телефоне тайный персонаж: профессия, биология, здоровье, хобби, фобия, характер, багаж и два факта. Каждый раунд вы открываете по карте и спорите, кто нужнее.', 'Everyone has a secret character on their phone: profession, biology, health, hobby, phobia, character, luggage and two facts. Each round you reveal one card and argue about who is needed most.'),
      L('Телевизор ведёт игру: раскрывает бункер и угрозы, следит за временем и считает голоса.', 'The TV runs the game: it reveals the bunker and the threats, keeps time and counts the votes.')] });
    out.push({ id: 'round', t: L('Раунд', 'A round'), p: [
      L('1. Телевизор открывает карту ', '1. The TV reveals a ') + (office ? L('компании — она меняет бюджет, сроки, кофе и всё остальное.', 'company card — it changes the budget, deadlines, coffee and the rest.') : (polis ? L('полиса (агора, акрополь, гавань…) — она меняет запасы города.', 'polis card (agora, acropolis, harbour…) — it changes the city\'s supplies.') : L('бункера — комнату или особенность, которая меняет запасы.', 'bunker card — a room or feature that changes the supplies.'))),
      L('2. В первых раундах приходит угроза — к ней можно подготовиться заранее. Между раундами случаются события: иногда телефоны решают, как поступить.', '2. In the early rounds a threat arrives — you can prepare for it. Between rounds there are events: sometimes the phones decide what to do.'),
      L('3. Каждый в игре открывает одну карту на телефоне и говорит, почему он нужен. ', '3. Everyone in the game reveals one card on their phone and says why they are needed. ') + A.w('round1').replace(/^[^:]*: /, function (m) { return m.charAt(0) + m.slice(1).toLowerCase(); }),
      L('4. Если в этом раунде голосование — обсуждение, затем тайное голосование на телефонах. Больше всех голосов — изгнание. Ничья — оправдания и переголосование.', '4. If this round has a vote: a discussion, then a secret vote on the phones. Most votes means exile. A tie means defence speeches and a revote.')] });
    var tbl = [];
    for (var n = 4; n <= 16; n++) { tbl.push(n + L(' игроков · остаются ', ' players · stay ') + Math.floor(n / 2) + ' · ' + B.table(n).join(' – ')); }
    out.push({ id: 'table', t: L('Таблица голосований', 'Vote table'), p: [L('Сколько изгнаний в каждом из пяти раундов, чтобы после пятого осталась ровно половина:', 'How many players leave in each of the five rounds, so that exactly half are left after the fifth:')].concat(tbl).concat([L('Если число мест меняется (особые карты, события), таблица пересчитывается.', 'If the number of places changes (special cards, events), the table is recalculated.')]), table: true });
    out.push({ id: 'modes', t: L('Режимы', 'Modes'), p: A.modes().map(function (m) { return A.modeName(m) + ' — ' + A.modeText(m); }) });
    if (polis) {
      out.push({ id: 'regimes', t: L('Пять правлений', 'Five regimes'), p: W.regimes.map(function (rg) { return L(rg.ru, rg.en) + ' — ' + L(rg.rru, rg.ren) + ' ' + L(rg.gru, rg.gen); }) });
      out.push({ id: 'cycle', t: L('Круг Платона', 'Plato\'s cycle'), p: [
        L('Правления портятся по кругу: аристократия → тимократия → олигархия → демократия → тирания.', 'Governments decay in a cycle: aristocracy → timocracy → oligarchy → democracy → tyranny.'),
        L('Упадок наступает, когда в стенах больше испорченных душ, чем добродетельных, или из-за событий. Царь-философ может вернуть аристократию.', 'Decline comes when there are more corrupt souls than virtuous ones inside the walls, or because of events. A philosopher-king can restore aristocracy.'),
        L('Души тоже меняются: мудрая → честолюбивая → сребролюбивая → вольная → властолюбивая — и обратно, если повезёт.', 'Souls change too: wise → honour-loving → money-loving → free-spirited → power-hungry — and back, with luck.')] });
    }
    out.push({ id: 'addons', t: L('Дополнения', 'Add-ons'), p: [
      L('Особые карты: у каждого две — обмен картами, подглядывание, двойной голос, щит, вето и другие. Играются с телефона в разрешённый момент.', 'Special cards: two each — card swaps, peeking, a double vote, a shield, a veto and more. Played from the phone when the card allows.'),
      polis ? L('Лазутчик: один гражданин тайно работает на врага и побеждает, если город падёт. У него есть одна диверсия.', 'The spy: one citizen secretly works for the enemy and wins if the city falls. They have one act of sabotage.')
            : L('Предатель: один игрок тайно вредит и побеждает, если бункер падёт. У него есть одна диверсия.', 'The traitor: one player secretly works against the group and wins if the bunker falls. They have one act of sabotage.'),
      L('Снаружи: изгнанные — своя команда. В финале они решают: штурмовать или строить лагерь — и тоже могут победить.', 'Outside: the exiles are a team of their own. In the finale they choose to storm the gates or build a camp — and they can win too.'),
      L('Тайные цели: у каждого маленькая личная цель — например, «пусть внутрь попадёт врач».', 'Secret goals: everyone has a small personal goal — for example, “make sure a doctor gets inside”.'),
      L('События: между раундами — дилеммы, в которых решают телефоны (даже изгнанные).', 'Events: between rounds — dilemmas decided on the phones (the exiles vote too).'),
      L('Пропуск голосования: большинство может отложить изгнание (не в последнем раунде).', 'Skipping a vote: a majority can put off an exile (not in the last round).'),
      L('Изгнанные не скучают: голосуют, обсуждают и делают тайные ставки — кто выживет и кто окажется полезнее всех.', 'The exiles don\'t get bored: they vote, argue and place secret bets on who will survive and who will be most useful.')] });
    out.push({ id: 'finale', t: L('Финал', 'The finale'), p: [
      L('Открываются все карты оставшихся. Их полезные свойства меняют запасы.', 'All the survivors\' cards are revealed. Their useful traits change the supplies.'),
      L('Суд выживших: для каждой угрозы все (и изгнанные) ставят каждому выжившему палец вверх или вниз. Счёт по картам и суд вместе решают, справились ли.', 'The survivors\' court: for each threat everyone (the exiles too) gives each survivor a thumbs up or down. The card-based score and the court together decide whether the threat is beaten.'),
      polis ? L('Потом — хроника полиса: через год, пять, десять лет и через поколение.', 'Then the chronicle of the polis: after one, five and ten years, and a generation later.')
            : L('Потом — эпилог: что было через 3, 6, 9 и 12 месяцев.', 'Then the epilogue: what happened after 3, 6, 9 and 12 months.'),
      L('Награды: самый полезный, лучшая речь (голосуют телефоны), интриган, пророк.', 'Badges: most useful, best speech (voted on the phones), schemer, prophet.')] });
    return out;
  }
  TV.screen('howto', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { title: A.title(), sub: L('Как играть', 'How to play'), hints: [['▲ ▼', L('раздел', 'section')], ['OK', L('другой режим', 'next mode')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var wrap = el('div', 'bk-howto', null, ui.body);
      var list = el('div', 'bk-howto-list', null, wrap);
      this.page = el('div', 'bk-panel bk-howto-page tv-scroll', null, wrap);
      this.secs = sections();
      for (var i = 0; i < this.secs.length; i++) {
        var b = A.optionRow(this.secs[i].t, function () {}, 'sec-' + this.secs[i].id);
        b.setAttribute('data-silent', '');
        list.appendChild(b);
      }
      var sw = A.optionRow(L('Режим игры', 'Game mode'), function () { A.world = A.cycle(A.WORLDS, A.world); TV.refresh(); }, 'world');
      sw.note.textContent = A.title();
      list.appendChild(sw);
      list.firstChild.setAttribute('data-autofocus', '');
      list.addEventListener('tv:focus', function (e) { var id = (e.target.getAttribute('data-id') || '').replace('sec-', ''); self.show(id); });
      this.show(this.secs[0].id);
    },
    show: function (id) {
      var s = this.secs.filter(function (x) { return x.id === id; })[0];
      if (!s) { return; }
      TV.clear(this.page);
      el('div', 'tv-h2 bk-howto-title', s.t, this.page);
      for (var i = 0; i < s.p.length; i++) { el('p', s.table && i > 0 && i < s.p.length - 1 ? 'bk-howto-row' : 'bk-howto-p', s.p[i], this.page); }
      this.page.scrollTop = 0;
    },
    onShow: function () { A.look(A.world); }
  });

  /* --------------------------------------------------------------- settings */
  TV.screen('settings', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { title: A.title(), sub: L('Настройки', 'Settings'), hints: [['▲ ▼', L('выбор', 'select')], ['OK', L('изменить', 'change')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var wrap = el('div', 'bk-settings', null, ui.body);
      var list = el('div', 'bk-settings-list', null, wrap);
      var side = el('div', 'bk-panel bk-settings-side', null, wrap);
      this.rows = {
        lang: A.optionRow('Language / Язык', function () { setLang(LANG === 'en' ? 'ru' : 'en'); }, 'lang-row'),
        sound: A.optionRow(L('Звук', 'Sound'), function () { TV.sound(!TV.sound()); self.paint(); }, 'sound'),
        hub: A.optionRow(L('Хаб', 'Hub'), function () { self.rows.hub.note.textContent = L('проверяем…', 'checking…'); A.checkHub(function () { if (TV.current().name === 'settings') { self.paint(); } }); }, 'hub'),
        addr: A.optionRow(L('Адрес хаба', 'Hub address'), function () { TV.go('hubaddr'); }, 'addr'),
        stats: A.optionRow(L('Сбросить статистику', 'Reset statistics'), function () {
          TV.dialog({ title: L('Сбросить статистику?', 'Reset statistics?'), text: L('Счёт партий обоих режимов обнулится.', 'The game counts of both modes will be set to zero.'),
                      buttons: [{ label: L('Нет', 'No'), primary: true }, { label: L('Сбросить', 'Reset'), onPick: function () { TV.store.remove('stats'); self.paint(); TV.toast(L('Статистика сброшена', 'Statistics reset')); } }] });
        }, 'stats')
      };
      this.rows.lang.setAttribute('data-autofocus', '');
      for (var k in this.rows) { if (this.rows.hasOwnProperty(k)) { list.appendChild(this.rows[k]); } }
      el('div', 'tv-eyebrow', L('Счёт партий', 'Games played'), side);
      this.statEl = el('p', 'bk-side-text', '', side);
      el('div', 'tv-eyebrow tv-mt-2', L('Телефоны', 'Phones'), side);
      el('p', 'bk-side-text', L('Игроки сканируют QR-код в комнате ожидания или открывают адрес хаба и вводят код.', 'Players scan the QR code in the lobby, or open the hub address and type the code.'), side);
      this.paint();
    },
    onShow: function () { A.look(A.world); this.paint(); },
    paint: function () {
      var r = this.rows, st = TV.store.get('stats', {}) || {};
      r.lang.note.textContent = LANG === 'en' ? 'English' : 'Русский';
      r.sound.note.textContent = TV.sound() ? L('включён', 'on') : L('выключен', 'off');
      r.hub.note.textContent = A.hub.ok ? L('на связи', 'online') : (A.hub.ok === false ? L('не отвечает', 'not responding') : L('не проверен', 'not checked'));
      r.addr.note.textContent = A.hubHost();
      var b = st.bunker || {}, p = st.polis || {}, o = st.office || {}, all = (b.games || 0) + (p.games || 0) + (o.games || 0);
      r.stats.note.textContent = all ? String(all) : L('пусто', 'empty');
      this.statEl.textContent = L('Бункер: ', 'Bunker: ') + (b.games || 0) + L(' (выстоял ', ' (held out ') + (b.alive || 0) + '). ' + L('Полис: ', 'Polis: ') + (p.games || 0) + L(' (выстоял ', ' (stood ') + (p.alive || 0) + '). ' +
        L('Офис: ', 'Office: ') + (o.games || 0) + L(' (выжил ', ' (survived ') + (o.alive || 0) + ').';
    }
  });

  /* ------------------------------------------------------------ hub address */
  var DEFAULT_HUB = '192.168.55.78:8787';
  TV.screen('hubaddr', {
    render: function (root) {
      var self = this;
      this.value = A.hubHost();
      var ui = TV.layout(root, { title: A.title(), sub: L('Адрес хаба', 'Hub address'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'select')], ['OK', L('нажать', 'press')], ['0–9', L('цифры', 'digits')], [L('Назад', 'Back'), L('отмена', 'cancel')]] });
      var wrap = el('div', 'bk-addr', null, ui.body);
      var left = el('div', 'bk-addr-left', null, wrap);
      el('div', 'tv-eyebrow', L('Адрес домашнего сервера игр', 'Home game server address'), left);
      this.display = el('div', 'bk-addr-display', '', left);
      el('p', 'tv-text tv-dim tv-mt-2', L('IP-адрес и порт сервера в домашней сети, например ', 'The server\'s IP address and port on your home network, e.g. ') + DEFAULT_HUB + L('. Этот же адрес открывают телефоны.', '. Phones open the same address.'), left);
      var row = el('div', 'tv-row tv-mt-3', null, left);
      row.appendChild(TV.button(L('Сохранить', 'Save'), function () { self.save(); }, 'tv-btn--primary', { id: 'save' }));
      row.appendChild(TV.button(L('По умолчанию', 'Default'), function () { self.value = DEFAULT_HUB; self.paint(); }, '', { id: 'def' }));
      var pad = el('div', 'bk-addr-pad', null, wrap);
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
      if (!this.valid()) { TV.sfx('bad'); TV.toast(L('Нужен адрес вида 192.168.1.10:8787', 'Use an address like 192.168.1.10:8787')); return; }
      var url = 'http://' + this.value;
      TV.store.set('hub', url);
      Party.configure({ url: url, remember: true });
      A.hub.ok = null;
      TV.toast(L('Адрес сохранён', 'Address saved'));
      TV.back();
      A.checkHub(function () { var c = TV.current(); if (c && (c.name === 'settings' || c.name === 'home')) { TV.refresh(); } });
    },
    onShow: function () { A.look(A.world); },
    onKey: function (key) { var d = TV.digit(key); if (d >= 0) { this.type(String(d)); return true; } return false; }
  });

  /* ------------------------------------------------------- game settings */
  A.ROWS = ['mode', 'level', 'speech', 'discuss', 'threats', 'specials', 'events', 'traitor', 'outside', 'goals', 'skip', 'court', 'humanHost'];
  A.rows = function () { return A.ROWS; };
  A.rowLabel = function (k) {
    var polis = A.isPolis();
    return {
      mode: L('Режим', 'Mode'), level: L('Уровень', 'Content level'), speech: L('Время речи', 'Speech time'), discuss: L('Обсуждение', 'Discussion'),
      threats: polis ? L('Беды', 'Troubles') : L('Угрозы', 'Threats'), specials: L('Особые карты', 'Special cards'), events: L('События', 'Events'),
      traitor: polis ? L('Лазутчик', 'Spy') : L('Предатель', 'Traitor'), outside: L('Снаружи', 'Outside'), goals: L('Тайные цели', 'Secret goals'),
      skip: L('Пропуск голосования', 'Skipping a vote'), court: A.w('court'), humanHost: L('Ведущий-человек', 'Human host')
    }[k];
  };
  A.rowValue = function (k) {
    var C = A.cfg, on = L('вкл', 'on'), off = L('выкл', 'off');
    switch (k) {
      case 'mode': return A.modeName(A.modes().indexOf(C.mode) < 0 ? 'story' : C.mode);
      case 'level': return C.level === 'adult' ? L('Взрослый 18+', 'Adult 18+') : L('Семейный 12+', 'Family 12+');
      case 'speech': return C.speech + L(' с', ' s');
      case 'discuss': return C.discuss + L(' с', ' s');
      case 'threats': return C.threats === 'auto' ? L('1–4, чаще 2', '1–4, usually 2') : C.threats;
      default: return C[k] ? on : off;
    }
  };
  A.rowNext = function (k) {
    var C = A.cfg;
    switch (k) {
      case 'mode': C.mode = A.cycle(A.modes(), A.modes().indexOf(C.mode) < 0 ? 'story' : C.mode); break;
      case 'level': C.level = C.level === 'adult' ? 'family' : 'adult'; break;
      case 'speech': C.speech = A.cycle(A.SPEECH, C.speech); break;
      case 'discuss': C.discuss = A.cycle(A.DISCUSS, C.discuss); break;
      case 'threats': C.threats = A.cycle(A.THREATS, String(C.threats)); break;
      default: C[k] = !C[k];
    }
    A.saveCfg();
  };
  A.rowHelp = function (k) {
    var polis = A.isPolis();
    return {
      mode: A.modeText(A.cfg.mode),
      level: L('Семейный — без взрослых шуток и фактов. Взрослый 18+ добавляет карты помрачнее и пошутливее.', 'Family keeps out the adult jokes and facts. Adult 18+ adds darker and cheekier cards.'),
      speech: L('Сколько секунд у игрока, чтобы защитить открытую карту.', 'How many seconds a player has to defend the card they revealed.'),
      discuss: L('Общее обсуждение перед голосованием. Телефоны могут начать голосование раньше большинством.', 'The open discussion before a vote. The phones can start the vote early by a majority.'),
      threats: polis ? L('Сколько бед придёт на город — по одной в раунд.', 'How many troubles come to the city — one a round.') : L('Сколько угроз придёт к бункеру — по одной в раунд, к ним можно подготовиться.', 'How many threats come for the bunker — one a round, so you can prepare.'),
      specials: L('Две особые карты у каждого: обмены, подглядывание, двойной голос, щит, вето…', 'Two special cards each: swaps, peeking, a double vote, a shield, a veto…'),
      events: L('События и дилеммы между раундами. За дилемму голосуют все телефоны.', 'Events and dilemmas between rounds. Every phone votes on a dilemma.'),
      traitor: polis ? L('Один гражданин тайно работает на врага (от 5 игроков).', 'One citizen secretly works for the enemy (5 players or more).') : L('Один игрок тайно вредит бункеру (от 5 игроков).', 'One player secretly works against the bunker (5 players or more).'),
      outside: L('Изгнанные — своя команда со своей целью: в финале штурм или свой лагерь.', 'The exiles are a team with their own goal: in the finale they storm the gates or build a camp.'),
      goals: L('У каждого маленькая личная цель — для лишних очков и интриги.', 'Everyone gets a small personal goal — for bonus points and intrigue.'),
      skip: L('Большинство может отложить изгнание этого раунда на потом (кроме последнего раунда).', 'A majority can put off this round\'s exile until later (except in the last round).'),
      court: L('В финале все голосуют, кто из оставшихся полезен против каждой угрозы. Суд вместе со счётом по картам решает исход.', 'In the finale everyone votes on which survivors are useful against each threat. The court and the card score decide together.'),
      humanHost: L('Один человек ведёт игру с телефона и сам не играет: читает события, управляет таймерами, выбирает или придумывает событие и подтверждает итоги. Ведущего выбирают кнопкой «Ведущий» в комнате ожидания. Выключено — всё ведёт телевизор.', 'One person runs the game from their phone and doesn\'t play: reads out the events, controls the timers, picks or makes up an event and confirms the verdicts. Choose the host with the “Host” button in the lobby. Off — the TV runs everything.')
    }[k];
  };
  A.optsSummary = function () {
    var C = A.cfg, on = [];
    if (C.specials) { on.push(L('особые карты', 'special cards')); }
    if (C.events) { on.push(L('события', 'events')); }
    if (C.traitor) { on.push(A.isPolis() ? L('лазутчик', 'spy') : L('предатель', 'traitor')); }
    if (C.outside) { on.push(L('снаружи', 'outside')); }
    if (C.goals) { on.push(L('тайные цели', 'secret goals')); }
    if (C.skip) { on.push(L('пропуск голосования', 'vote skipping')); }
    if (C.court) { on.push(L('суд', 'the court')); }
    if (C.humanHost) { on.push(L('ведущий-человек', 'human host')); }
    return A.rowValue('mode') + ' · ' + A.rowValue('level') + ' · ' + L('речь ', 'speech ') + C.speech + L(' с', ' s') + (on.length ? ' · ' + on.join(', ') : '');
  };
  TV.screen('options', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { title: A.title(), sub: L('Настройки партии', 'Game settings'), hints: [['▲ ▼', L('выбор', 'select')], ['OK', L('изменить', 'change')], [L('Назад', 'Back'), L('к игрокам', 'to players')]] });
      var wrap = el('div', 'bk-settings', null, ui.body);
      var list = el('div', 'bk-settings-list bk-options tv-scroll', null, wrap);
      this.side = el('div', 'bk-panel bk-settings-side', null, wrap);
      this.rows = {};
      A.ROWS.forEach(function (k) {
        var row = A.optionRow(A.rowLabel(k), function () { A.rowNext(k); self.paint(); self.explain(k); A.party.repaint(); }, k);
        self.rows[k] = row;
        list.appendChild(row);
      });
      this.rows.mode.setAttribute('data-autofocus', '');
      this.sideTitle = el('div', 'tv-eyebrow', '', this.side);
      this.sideText = el('p', 'bk-side-text', '', this.side);
      list.addEventListener('tv:focus', function (e) { self.explain(e.target.getAttribute('data-id')); });
      this.paint();
    },
    onShow: function () { A.look(A.world); this.paint(); var f = TV.focused(); this.explain(f && f.getAttribute('data-id')); },
    paint: function () {
      for (var k in this.rows) { if (this.rows.hasOwnProperty(k)) { this.rows[k].note.textContent = A.rowValue(k); A.disable(this.rows[k], A.party.inGame()); } }
    },
    explain: function (k) {
      if (!k || !this.rows[k]) { k = 'mode'; }
      this.sideTitle.textContent = A.rowLabel(k);
      this.sideText.textContent = A.rowHelp(k);
    }
  });

  return A;
})();
