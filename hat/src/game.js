/* «Шляпа» — screens, remote control and phones. Rules live in engine.js (Hat), words in words.js (HAT_WORDS). */
(function () {
  'use strict';

  TV.init({ id: 'hat', title: 'Шляпа' });

  var K = TV.KEY;
  var DEFS = {};
  /* every screen sets the festive look (snow, red-gold accent) for itself when it is drawn or shown again */
  function screen(name, def) {
    var render = def.render, onShow = def.onShow;
    def.render = function (root, params) { look(name); return render.call(this, root, params); };
    def.onShow = function (root, params) { look(name); if (onShow) { return onShow.call(this, root, params); } };
    DEFS[name] = def;
    TV.screen(name, def);
  }
  function currentDef() { var c = TV.current(); return c ? DEFS[c.name] : null; }
  function el(tag, cls, content, parent) { return TV.el(tag, cls, content, parent); }

  /* ------------------------------------------------------------------ data */
  var SETS = HAT_WORDS.sets.slice();
  var packSource = 'bundled';

  function mergePack(data, source) {
    packSource = source;
    if (source === 'bundled' || !data || !data.sets || !data.sets.length) { return; }
    for (var i = 0; i < data.sets.length; i++) {
      var s = data.sets[i];
      if (!s || typeof s.id !== 'string' || typeof s.title !== 'string' || !s.words || s.words.length < 20) { continue; }
      if (Hat.findSet(SETS, s.id) || s.id === 'mix' || s.id === 'daily') { continue; }      /* bundled sets win */
      SETS.push({ id: s.id, kind: 'pack', title: s.title, note: s.note || 'Набор с хаба', words: s.words });
    }
  }

  /* ----------------------------------------------------------------- store */
  /* festive: the setup was opened from the New Year tile; it then uses variantNY, namesNY and setIdNY instead of
     variant, names and setId, so the ordinary games keep their own choices */
  var DEFAULT_PREFS = { variant: 'hat', nTeams: 2, names: ['Коты', 'Ёжики', 'Пельмени', 'Совы'], turnSec: 60,
    hatSize: 30, laps: 3, target: 30, setId: 'mix', skipPenalty: 0, errPenalty: 1,
    festive: false, namesNY: Hat.NEWYEAR.names.slice(0, 4), setIdNY: Hat.NEWYEAR.setId, variantNY: 'hat' };

  function loadPrefs() {
    var p = TV.store.get('setup', null) || {}, out = {}, k;
    for (k in DEFAULT_PREFS) { out[k] = p[k] === undefined ? DEFAULT_PREFS[k] : p[k]; }
    if (!out.names || out.names.length !== 4) { out.names = DEFAULT_PREFS.names.slice(); }
    if (!out.namesNY || out.namesNY.length !== 4) { out.namesNY = DEFAULT_PREFS.namesNY.slice(); }
    return out;
  }
  var prefs = loadPrefs();
  function savePrefs() { TV.store.set('setup', prefs); }

  /* ---------------------------------------------------------- New Year mode */
  /* «Новогодний режим»: 'auto' (1 Dec - 15 Jan by the TV clock), 'on' (always), 'off'. Snow: on by default. */
  var NY_MODES = { auto: 'авто', on: 'всегда', off: 'выключен' };
  var NY_NEXT = { auto: 'on', on: 'off', off: 'auto' };
  function nyMode() { var m = TV.store.get('nymode', 'auto'); return NY_MODES[m] ? m : 'auto'; }
  function today() {
    /* test hook: window.HAT_TODAY = 'YYYY-MM-DD' pretends the TV clock shows that day */
    var f = window.HAT_TODAY, m = typeof f === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(f) : null;
    return m ? new Date(+m[1], +m[2] - 1, +m[3], 12, 0, 0) : new Date();
  }
  function nyVisible() { var m = nyMode(); return m === 'on' || (m === 'auto' && Hat.inSeason(today())); }
  function snowOn() { return TV.store.get('snow', true) !== false; }
  /* the setup screens are festive when opened from the New Year tile (and the season is still on) */
  function setupFestive() { return !!prefs.festive && nyVisible(); }
  function setKey() { return setupFestive() ? 'setIdNY' : 'setId'; }
  function varKey() { return setupFestive() ? 'variantNY' : 'variant'; }
  function teamNames() { return setupFestive() ? prefs.namesNY : prefs.names; }
  function nameChoices() { return setupFestive() ? Hat.festiveNames() : Hat.TEAM_NAMES; }
  function gameTitle(cfg) { return cfg.festive ? Hat.NEWYEAR.titles[cfg.variant] : Hat.VARIANTS[cfg.variant].title; }
  /* the word sets offered in the setup: the seasonal one only while the mode is visible */
  function visibleSets() {
    var out = [];
    for (var i = 0; i < SETS.length; i++) { if (SETS[i].kind !== 'season' || nyVisible()) { out.push(SETS[i]); } }
    return out;
  }
  function validSetId(id) { return id === 'daily' || id === 'mix' || !!Hat.findSet(visibleSets(), id); }

  /* festive look: a class on the stage (accents) + a layer of snow and a garland behind the screens */
  var lookLayer = null, lookOn = null;
  function festiveScreen(name) {
    if (name === 'setup' || name === 'names') { return setupFestive(); }
    if (name === 'lobby' || name === 'play' || name === 'result') { return !!(S && S.cfg && S.cfg.festive); }
    return false;
  }
  function look(name) {
    var on = festiveScreen(name), snow = on && snowOn(), key = on + ':' + snow;
    var stageEl = document.querySelector('.tv-stage');
    if (!stageEl || key === lookOn) { return; }
    lookOn = key;
    stageEl.classList.toggle('is-ny', on);
    if (lookLayer) { lookLayer.parentNode.removeChild(lookLayer); lookLayer = null; }
    if (!on) { return; }
    lookLayer = el('div', 'ny-layer');
    lookLayer.setAttribute('aria-hidden', 'true');
    lookLayer.innerHTML = ART_GARLAND + (snow ? snowHtml(34, 'ny-flake') : '');
    stageEl.insertBefore(lookLayer, stageEl.firstChild);
  }
  /* n flakes spread over the width; each falls on its own speed and delay (transform only, never measured) */
  function snowHtml(n, cls, small) {
    var out = '', r = { rs: 20251231 };
    for (var i = 0; i < n; i++) {
      var size = small ? 4 + Math.floor(Hat.rnd(r) * 3) * 2 : 6 + Math.floor(Hat.rnd(r) * 4) * 3;
      var left = ((i + Hat.rnd(r)) / n * 100).toFixed(2);
      var dur = (11 + Hat.rnd(r) * 10).toFixed(1);
      var delay = (-Hat.rnd(r) * 21).toFixed(1);
      out += '<i class="' + cls + ' ' + cls + '--' + (i % 3) + '" style="left:' + left + '%;width:' + size + 'px;height:' + size +
        'px;opacity:' + ((small ? 0.25 : 0.35) + Hat.rnd(r) * (small ? 0.3 : 0.45)).toFixed(2) + ';animation-duration:' + dur + 's;animation-delay:' + delay + 's"></i>';
    }
    return out;
  }

  function loadStats() {
    var s = TV.store.get('stats', null) || {};
    return { games: s.games || 0, guessed: s.guessed || 0, turns: s.turns || 0, best: s.best || null, lastWinner: s.lastWinner || '' };
  }
  var stats = loadStats();
  function saveStats() { TV.store.set('stats', stats); }

  var RECENT_MAX = 700;
  function addRecent(words) {
    var list = TV.store.get('recent', []) || [], seen = {}, out = [], i;
    list = list.concat(words);
    for (i = list.length - 1; i >= 0 && out.length < RECENT_MAX; i--) {
      if (!seen['$' + list[i]]) { seen['$' + list[i]] = 1; out.unshift(list[i]); }
    }
    TV.store.set('recent', out);
  }

  /* the running game */
  var S = null;                 /* Hat state */
  var stage = 'idle';           /* idle | lobby | play | over */
  var live = { phase: null };   /* what the play screen is doing right now */

  function saveGame() {
    if (S && !S.over) { TV.store.set('game', S); } else { TV.store.remove('game'); }
  }
  function savedGame() {
    var g = TV.store.get('game', null);
    return g && g.v === 1 && g.cfg && g.cfg.teams && !g.over ? g : null;
  }

  function makeCfg() {
    var teams = [];
    var names = teamNames(), setId = prefs[setKey()];
    for (var i = 0; i < prefs.nTeams; i++) { teams.push({ name: names[i], color: Hat.TEAM_COLORS[i].name }); }
    return { variant: prefs[varKey()], teams: teams, turnSec: prefs.turnSec, hatSize: prefs.hatSize, laps: prefs.laps,
      target: prefs.target, setId: validSetId(setId) ? setId : 'mix',
      skipPenalty: prefs.skipPenalty, errPenalty: prefs.errPenalty, festive: setupFestive() };
  }

  function startNewGame() {
    var cfg = makeCfg();
    var seed = cfg.setId === 'daily' ? 'hat-day-' + TV.dayNumber() + '-' + cfg.variant + '-' + cfg.hatSize : (Date.now() % 2147483647);
    S = Hat.newGame(cfg, SETS, TV.store.get('recent', []), seed);
    S.startedAt = Date.now();
    saveGame();
  }

  function teamColor(i) { return Hat.TEAM_COLORS[i % Hat.TEAM_COLORS.length]; }
  function quoted(i) { return '«' + S.cfg.teams[i].name + '»'; }
  function words(n) { return n + ' ' + Hat.plural(n, 'слово', 'слова', 'слов'); }
  function points(n) { return n + ' ' + Hat.plural(n, 'очко', 'очка', 'очков'); }

  /* ----------------------------------------------------------------- sound */
  var actx = null;
  function beep(freq, dur, gain, type, delay) {
    if (!TV.sound()) { return; }
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { return; }
      if (!actx) { actx = new AC(); }
      if (actx.state === 'suspended' && actx.resume) { actx.resume(); }
      var t0 = actx.currentTime + 0.005 + (delay || 0);
      var osc = actx.createOscillator(), g = actx.createGain();
      osc.type = type || 'square';
      osc.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(gain, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g); g.connect(actx.destination);
      osc.start(t0); osc.stop(t0 + dur + 0.02);
    } catch (e) { /* sound must never break the game */ }
  }
  function sndTick(left) {
    if (left <= 3) { beep(1320, 0.11, 0.07, 'square'); beep(1320, 0.08, 0.05, 'square', 0.16); }
    else { beep(880, 0.06, 0.05, 'square'); }
  }
  function sndTimeUp() { beep(196, 0.45, 0.09, 'sawtooth'); beep(147, 0.7, 0.09, 'sawtooth', 0.2); }
  function sndSkip() { beep(330, 0.09, 0.05, 'triangle'); beep(262, 0.12, 0.05, 'triangle', 0.08); }

  /* ------------------------------------------------------------------- hub */
  var hub = { state: 'checking', room: null, code: '', joinUrl: '', link: '' };
  var roster = TV.store.get('roster', null) || { code: '', players: [] };

  function saveRoster() { TV.store.set('roster', roster); }
  function rosterGet(id) {
    for (var i = 0; i < roster.players.length; i++) { if (roster.players[i].id === id) { return roster.players[i]; } }
    return null;
  }
  function rosterAdd(p) {
    var r = rosterGet(p.id);
    if (!r) { r = { id: p.id, name: p.name, team: null, pickN: 0 }; roster.players.push(r); }
    r.name = p.name;
    saveRoster();
    return r;
  }
  function rosterDrop(id) {
    var out = [];
    for (var i = 0; i < roster.players.length; i++) { if (roster.players[i].id !== id) { out.push(roster.players[i]); } }
    roster.players = out;
    saveRoster();
  }

  function phonesUsable() { return hub.state === 'on' && !!hub.room && !!hub.code && hub.link === 'connected'; }
  function isOnline(id) { var p = hub.room ? hub.room.player(id) : null; return !!p && p.online !== false && !p.gone; }
  function teamIds(t) {
    var out = [];
    for (var i = 0; i < roster.players.length; i++) { if (roster.players[i].team === t) { out.push(roster.players[i].id); } }
    return out;
  }
  function onlineCount(t) {
    var ids = teamIds(t), n = 0;
    for (var i = 0; i < ids.length; i++) { if (isOnline(ids[i])) { n++; } }
    return n;
  }
  /* fair rotation: the next online phone of the team after afterId, in join order */
  function nextExplainer(t, afterId) {
    var ids = teamIds(t);
    if (!ids.length) { return null; }
    var start = afterId ? ids.indexOf(afterId) : -1;
    for (var k = 1; k <= ids.length; k++) {
      var id = ids[(start + k + ids.length) % ids.length];
      if (isOnline(id)) { return { id: id, name: rosterGet(id).name }; }
    }
    return null;
  }

  function notifyHub() {
    var def = currentDef();
    if (def && def.onHub) { def.onHub(); }
  }

  function hubCheck(done) {
    if (!window.Party) { hub.state = 'off'; notifyHub(); if (done) { done(false); } return; }
    if (hub.state !== 'on') { hub.state = 'checking'; notifyHub(); }
    Party.available(function (ok) {
      if (ok) {
        hub.state = 'on';
        if (!hub.room) { openRoom(); }
      } else if (!hub.room) {
        hub.state = 'off';
      }
      notifyHub();
      if (done) { done(ok); }
    });
  }

  function openRoom() {
    hub.room = Party.host({ game: 'hat', title: 'Шляпа' }, {
      onReady: function (info) {
        hub.code = info.code;
        hub.joinUrl = info.joinUrl;
        if (roster.code !== info.code) { roster = { code: info.code, players: [] }; saveRoster(); }
        notifyHub();
      },
      onJoin: function (p) { rosterAdd(p); syncPhones(); notifyHub(); },
      onRejoin: function (p) { rosterAdd(p); syncPhones(); notifyHub(); },
      onLeave: function (p) {
        if (p.gone) { rosterDrop(p.id); }
        notifyHub();
      },
      onPlayers: function () { syncPhones(); notifyHub(); },
      onEvent: onPhoneEvent,
      onStatus: function (s) { hub.link = s; notifyHub(); },
      onError: function () { /* the status callback already tells the screens */ }
    });
  }

  function hubLabel() {
    if (hub.state === 'checking') { return 'Телефоны: ищем хаб…'; }
    if (!phonesUsable()) { return 'Телефоны недоступны'; }
    var n = 0, list = hub.room.players();
    for (var i = 0; i < list.length; i++) { if (list[i].online !== false) { n++; } }
    return n ? 'Телефонов в игре: ' + n : 'Телефоны: можно подключать';
  }

  /* ---- what each phone shows: one pure function of the game state ---- */
  function scoreLine() {
    var rows = Hat.standings(S), out = [];
    for (var i = 0; i < rows.length; i++) { out.push(rows[i].name + ' — ' + rows[i].score); }
    return out.join('\n');
  }
  function cardId() { return 'w:' + live.turn.turnNo + ':' + live.turn.words.length + ':' + live.resumeN; }
  function goId(pid) { return 'go:' + S.turnNo + ':' + pid; }

  function viewFor(p) {
    var r = rosterGet(p.id) || rosterAdd(p);
    if (!S || stage === 'idle') {
      return { type: 'lobby', id: 'idle', header: nyVisible() ? '❄ Шляпа' : 'Шляпа', text: 'Ждём, пока на телевизоре выберут игру' };
    }
    var n = S.cfg.teams.length, i;
    var hasTeam = r.team !== null && r.team !== undefined && r.team < n;
    /* phones may show the snowflake character; the TV draws its decorations as SVG. The phone header is one line that
       ends in «…» when too long, so in the festive mode the team goes first and the long title last. */
    var head = S.cfg.festive
      ? '❄ ' + (hasTeam ? quoted(r.team) + ' · ' : '') + gameTitle(S.cfg)
      : gameTitle(S.cfg) + (hasTeam ? ' · ' + quoted(r.team) : '');

    if (stage === 'over') {
      if (!hasTeam) { return { type: 'message', id: 'over', header: head, title: 'Игра окончена', text: scoreLine() }; }
      var rows = Hat.standings(S), place = 1;
      for (i = 0; i < rows.length; i++) { if (rows[i].team === r.team) { place = rows[i].place; } }
      var solo = Hat.winners(S).length === 1;
      return { type: 'message', id: 'over', header: head, state: place === 1 ? 'good' : 'neutral',
        icon: place === 1 ? '★' : String(place),
        title: place === 1 ? (solo ? 'Победа!' : 'Ничья!') : place + '-е место',
        text: 'Итоговый счёт:\n' + scoreLine() };
    }

    if (!hasTeam || stage === 'lobby') {
      var opts = [];
      for (i = 0; i < n; i++) { opts.push({ id: 't' + i, text: S.cfg.teams[i].name, color: S.cfg.teams[i].color }); }
      return { type: 'choice', id: 'team:' + (r.pickN || 0), header: head,
        title: hasTeam ? 'Ты в команде ' + quoted(r.team) : 'Привет, ' + r.name + '!',
        text: hasTeam ? 'Ждём начала игры. Если нужно, перейди в другую команду:' : 'Выбери свою команду',
        options: opts };
    }

    var mine = S.scores[r.team];
    var info = Hat.roundInfo(S);
    var t = S.teamIdx, same = r.team === t;
    var exp = live.explainer, isExp = !!exp && exp.id === p.id && live.mode === 'phone';

    if (live.phase === 'intro') {
      return { type: 'message', id: 'intro:' + S.round + ':' + S.turnNo, header: head, score: mine,
        title: info.title, text: info.rule + '\n\nСмотри на телевизор — скоро начнём.' };
    }
    if (live.phase === 'ready') {
      if (isExp) {
        return { type: 'buzzer', id: goId(p.id), header: head, score: mine, title: 'Твой ход!',
          text: 'Ты объясняешь своей команде. Задание: ' + info.hint.toLowerCase() + '. Жми, когда все готовы.',
          button: 'Старт' };
      }
      var txt;
      if (live.mode === 'phone') {
        txt = 'Объясняет ' + exp.name + '.\n' + (same ? 'Приготовься угадывать!' : 'Следи, чтобы всё было по правилам.');
      } else {
        txt = 'Слово покажут на телевизоре.\n' + (same ? 'Объясняющий смотрит на экран, остальные отворачиваются!' : 'Следи, чтобы никто не подглядывал.');
      }
      return { type: 'message', id: 'rd:' + S.turnNo + ':' + (isExp || live.mode !== 'phone' ? 'tv' : exp.id), header: head, score: mine,
        title: 'Ход команды ' + quoted(t), text: txt };
    }
    if (live.phase === 'turn') {
      var turn = live.turn;
      var left = live.timer ? Math.max(1, Math.ceil(live.timer.left())) : S.cfg.turnSec;
      if (live.paused) {
        return { type: 'message', id: 'pz:' + turn.turnNo + ':' + live.resumeN, header: head, score: mine, title: 'Пауза', text: 'Ждём, пока на телевизоре продолжат игру' };
      }
      if (isExp && turn.cur) {
        var ok = Hat.tally(S, turn).ok;
        var actions = [{ id: 'ok', text: 'Угадано', color: 'green' }, { id: 'skip', text: 'Пропуск', color: 'gray' }, { id: 'err', text: 'Ошибка', color: 'red' }];
        return { type: 'card', id: cardId(), header: head, score: '✓ ' + ok, hint: info.hint, word: Hat.capital(turn.cur),
          sub: S.cfg.variant === 'hat' ? 'Раунд ' + (S.round + 1) + ' из 3' : '', actions: actions, timer: { seconds: left } };
      }
      return { type: 'message', id: 'tn:' + turn.turnNo + ':' + live.resumeN + ':' + live.mode, header: head, score: mine,
        title: same ? 'Угадывай!' : 'Ход команды ' + quoted(t),
        text: live.mode === 'phone' && exp ? 'Объясняет ' + exp.name + (same ? '' : '.\nСледи за правилами.') : (same ? 'Не смотри на телевизор — там слово!' : 'Слово на телевизоре. Следи за правилами.'),
        timer: { seconds: left } };
    }
    /* review */
    var tl = Hat.tally(S, live.turn);
    return { type: 'message', id: 'rv:' + live.turn.turnNo, header: head, score: mine, title: 'Ход окончен',
      text: 'Команда ' + quoted(live.turn.team) + ': угадано ' + tl.ok + '.\nСчёт проверяют на телевизоре.' };
  }

  function syncPhones() {
    if (!hub.room) { return; }
    var list = hub.room.players();
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (p.gone) { continue; }
      var v = viewFor(p);
      var timer = v.timer;
      delete v.timer;
      var sig = JSON.stringify(v);
      if (sig === p._hatSig) { continue; }
      p._hatSig = sig;
      if (timer) { v.timer = timer; }
      hub.room.send(p.id, v);
    }
  }

  function onPhoneEvent(p, ev) {
    var r = rosterGet(p.id) || rosterAdd(p);
    var vid = String(ev.view_id || '');
    var play = DEFS.play;
    if (vid.indexOf('team:') === 0) {
      var t = parseInt(String(ev.value).replace('t', ''), 10);
      if (S && t >= 0 && t < S.cfg.teams.length) { r.team = t; }
      r.pickN = (r.pickN || 0) + 1;
      saveRoster();
      syncPhones();
      notifyHub();
      return;
    }
    if (stage !== 'play' || !live.explainer || live.explainer.id !== p.id || live.mode !== 'phone') { return; }
    if (vid.indexOf('go:') === 0 && live.phase === 'ready' && vid === goId(p.id)) { play.startTurn(); return; }
    if (vid.indexOf('w:') === 0 && live.phase === 'turn' && !live.paused && live.turn.cur && vid === cardId()) {
      if (ev.value === 'ok' || ev.value === 'skip' || ev.value === 'err') { play.markWord(ev.value); }
    }
  }

  /* -------------------------------------------------------------- pictures */
  var ART_HAT = '<svg viewBox="0 0 400 330" xmlns="http://www.w3.org/2000/svg">' +
    '<g transform="rotate(-14 120 70)"><rect x="70" y="30" width="118" height="58" rx="10" fill="#fff4dc"/><rect x="88" y="52" width="82" height="12" rx="6" fill="#d9c9a3"/></g>' +
    '<g transform="rotate(12 300 60)"><rect x="236" y="22" width="126" height="60" rx="10" fill="#fff4dc"/><rect x="254" y="45" width="68" height="12" rx="6" fill="#d9c9a3"/></g>' +
    '<g transform="rotate(-4 205 20)"><rect x="150" y="96" width="112" height="54" rx="10" fill="#ffe1ec"/><rect x="166" y="117" width="78" height="12" rx="6" fill="#ff9dc0"/></g>' +
    '<ellipse cx="200" cy="286" rx="186" ry="34" fill="#1d1b26"/>' +
    '<path d="M92 282 L106 150 Q200 118 294 150 L308 282 Q200 312 92 282Z" fill="#2a2735"/>' +
    '<path d="M95 262 L99 222 Q200 250 301 222 L305 262 Q200 292 95 262Z" fill="#ff3f86"/>' +
    '<ellipse cx="200" cy="150" rx="94" ry="22" fill="#15131c"/>' +
    '</svg>';
  var ART_EYE = '<svg viewBox="0 0 190 110" xmlns="http://www.w3.org/2000/svg">' +
    '<path d="M10 55 Q95 -15 180 55 Q95 125 10 55Z" fill="none" stroke="#1c1408" stroke-width="11" stroke-linejoin="round"/>' +
    '<circle cx="95" cy="55" r="24" fill="#1c1408"/><path d="M30 104 L160 6" stroke="#ff3f86" stroke-width="13" stroke-linecap="round"/></svg>';
  var ART_PHONE = '<svg viewBox="0 0 130 190" xmlns="http://www.w3.org/2000/svg">' +
    '<rect x="14" y="6" width="102" height="178" rx="18" fill="#23212e" stroke="#4a4660" stroke-width="5"/>' +
    '<rect x="26" y="30" width="78" height="92" rx="10" fill="#fff4dc"/><rect x="38" y="68" width="54" height="12" rx="6" fill="#1c1408"/>' +
    '<rect x="26" y="134" width="36" height="28" rx="8" fill="#2fbf71"/><rect x="68" y="134" width="36" height="28" rx="8" fill="#55506e"/></svg>';
  /* New Year: a snowflake (gold mark) and a garland along the top edge of the stage */
  var ART_FLAKE = (function () {
    var arms = '';
    for (var a = 0; a < 6; a++) {
      arms += '<g transform="rotate(' + (a * 60) + ' 36 36)"><path d="M36 36 V6 M36 15 L28 8 M36 15 L44 8 M36 25 L29 19 M36 25 L43 19"/></g>';
    }
    return '<svg viewBox="0 0 72 72" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round">' +
      arms + '<circle cx="36" cy="36" r="5" fill="currentColor" stroke="none"/></svg>';
  })();
  var ART_GARLAND = (function () {
    var colors = ['#ff4f5e', '#ffd36b', '#2fcf7a', '#4c93ff'], wire = 'M0 8', bulbs = '', n = 0;
    for (var x = 0; x < 1920; x += 240) {
      wire += ' Q' + (x + 120) + ' 46 ' + (x + 240) + ' 8';
      for (var k = 1; k <= 3; k++) {
        var t = k / 4, bx = x + 240 * t, by = 8 * (1 - t) * (1 - t) + 2 * (1 - t) * t * 46 + t * t * 8;
        var c = colors[n % colors.length];
        bulbs += '<g class="ny-bulb" transform="translate(' + bx.toFixed(1) + ' ' + by.toFixed(1) + ')">' +
          '<rect x="-5" y="-2" width="10" height="9" rx="2" fill="#3a3646"/><ellipse cx="0" cy="17" rx="9" ry="12" fill="' + c + '"/></g>';
        n++;
      }
    }
    return '<svg class="ny-garland" viewBox="0 0 1920 66" xmlns="http://www.w3.org/2000/svg">' +
      '<path d="' + wire + '" fill="none" stroke="#2c5a3a" stroke-width="4"/>' + bulbs + '</svg>';
  })();
  function inlineFlake(parent) { var d = el('span', 'ny-inline', null, parent); d.innerHTML = ART_FLAKE; return d; }
  function flakeMark(parent) { var d = el('div', 'variant-mark variant-mark--ny', null, parent); d.innerHTML = ART_FLAKE; return d; }

  var ICONS = {
    hat: '<svg viewBox="0 0 72 72" xmlns="http://www.w3.org/2000/svg"><ellipse cx="36" cy="55" rx="32" ry="8" fill="currentColor"/>' +
      '<path d="M17 53 L20 18 Q36 11 52 18 L55 53 Q36 60 17 53Z" fill="currentColor"/><path d="M18 44 L19 36 Q36 43 53 36 L54 44 Q36 51 18 44Z" fill="#15131c" opacity=".55"/></svg>',
    croc: '<svg viewBox="0 0 72 72" xmlns="http://www.w3.org/2000/svg" fill="currentColor"><rect x="19" y="32" width="36" height="32" rx="12"/>' +
      '<rect x="19" y="14" width="8" height="30" rx="4"/><rect x="28.3" y="7" width="8" height="36" rx="4"/><rect x="37.6" y="9" width="8" height="34" rx="4"/><rect x="47" y="16" width="8" height="28" rx="4"/>' +
      '<rect x="4" y="36" width="24" height="9" rx="4.5" transform="rotate(38 16 40)"/></svg>',
    alias: '<svg viewBox="0 0 72 72" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor"><circle cx="36" cy="36" r="29" stroke-width="7"/>' +
      '<circle cx="36" cy="36" r="15" stroke-width="7"/><circle cx="36" cy="36" r="4" fill="currentColor"/></svg>'
  };
  function variantMark(id, parent) { var d = el('div', 'variant-mark', null, parent); d.innerHTML = ICONS[id]; return d; }

  function art(cls, svg, parent) { var d = el('div', cls, null, parent); d.innerHTML = svg; return d; }

  function focusable(node, id, autofocus) {
    node.setAttribute('data-focus', '');
    if (id) { node.setAttribute('data-id', id); }
    if (autofocus) { node.setAttribute('data-autofocus', ''); }
    return node;
  }

  function hubChip() {
    var c = el('div', 'tv-chip', hubLabel());
    c.setAttribute('data-hubchip', '');
    return c;
  }
  function paintHubChips(root) {
    var list = root.querySelectorAll('[data-hubchip]');
    for (var i = 0; i < list.length; i++) { list[i].textContent = hubLabel(); }
  }

  /* ================================================================== home */
  screen('home', {
    render: function (root) {
      var self = this;
      self.root = root;
      var right = el('div', 'tv-row');
      if (stats.best) { right.appendChild(el('div', 'tv-chip', ['Рекорд хода', el('b', '', words(stats.best.ok))])); }
      right.appendChild(hubChip());
      var ui = TV.layout(root, { right: right, hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'открыть'], ['Назад', 'выход']] });

      var home = el('div', 'home', null, ui.body);
      var left = el('div', 'home-left', null, home);
      art('home-art', ART_HAT, left);
      el('div', 'tv-eyebrow', 'Игра для компании', left);
      var h = el('h1', 'home-title', null, left);
      h.appendChild(document.createTextNode('Шля'));
      el('b', '', 'па', h);
      el('p', 'tv-lead home-lead', 'Объясни слово своей команде, пока тикает таймер. Слово — на телефоне, счёт — на экране.', left);
      var links = el('div', 'home-links', null, left);
      links.appendChild(TV.button('Как играть', function () { TV.go('how'); }, '', { id: 'how' }));
      links.appendChild(TV.button('Настройки', function () { TV.go('prefs'); }, '', { id: 'prefs' }));

      var saved = savedGame(), ny = nyVisible();
      self.nyShown = ny;
      var col = el('div', 'home-right tv-stagger' + (saved ? ' is-tight' : '') + (ny ? ' has-ny' : ''), null, home);
      if (saved) {
        var res = el('div', 'resume tv-anim-rise', ['Продолжить игру', el('span', '', savedLine(saved))], col);
        focusable(res, 'resume', true);
        res.addEventListener('click', function () { self.resume(); });
      }
      if (ny) { col.appendChild(newYearTile(!saved && prefs.festive)); }
      var order = ['hat', 'croc', 'alias'];
      for (var i = 0; i < order.length; i++) {
        col.appendChild(variantTile(order[i], !saved && !(ny && prefs.festive) && order[i] === prefs.variant, ny));
      }
    },

    resume: function () {
      var g = savedGame();
      if (!g) { TV.refresh(); return; }
      S = g;
      if (!S.pending && S.history.length === 0) { stage = 'lobby'; TV.go('lobby'); }
      else { TV.go('play'); }
    },

    onShow: function (root) {
      if (nyVisible() !== this.nyShown) { TV.refresh(); return; }    /* the New Year mode was switched in the settings */
      paintHubChips(root);
    },
    onHub: function () { paintHubChips(this.root); }
  });

  /* back to a freshly painted home screen; a game that can be resumed gets the focus */
  function goHome() {
    TV.home();
    TV.refresh();
    TV.focus('[data-id="resume"]', true);
  }

  function savedLine(g) {
    var parts = [];
    for (var i = 0; i < g.cfg.teams.length; i++) { parts.push(g.cfg.teams[i].name + ' ' + g.scores[i]); }
    return gameTitle(g.cfg) + ' · ' + parts.join(', ');
  }

  /* one-line descriptions for the home screen when the New Year tile takes a fourth of the column */
  var SHORT_SUB = { hat: 'Словами, жестами, одним словом', croc: 'Только жесты и мимика', alias: 'Словами — кто первым наберёт счёт' };

  function startSetup(variant, festive) {
    var go = function () {
      if (variant) { prefs.variant = variant; }
      prefs.festive = festive;
      if (festive) { prefs.setIdNY = Hat.NEWYEAR.setId; }       /* the festive tile always starts with the New Year words */
      savePrefs();
      S = null; stage = 'idle'; TV.store.remove('game'); syncPhones();
      TV.go('setup');
    };
    if (savedGame()) {
      TV.dialog({ title: 'Начать новую игру?', text: 'Незаконченная игра будет удалена.',
        buttons: [{ label: 'Отмена', primary: true }, { label: 'Новая игра', onPick: go }] });
    } else { go(); }
  }

  function variantTile(id, autofocus, short) {
    var v = Hat.VARIANTS[id];
    var t = el('div', 'variant tv-anim-rise', [
      variantMark(id),
      el('div', '', [el('div', 'variant-title', v.title), el('div', 'variant-sub', short ? SHORT_SUB[id] : v.sub)])
    ]);
    focusable(t, 'v-' + id, autofocus);
    t.addEventListener('click', function () { startSetup(id, false); });
    return t;
  }

  /* the seasonal tile: red-and-gold card with its own little snowfall (clipped to the card) */
  function newYearTile(autofocus) {
    var t = el('div', 'variant variant--ny tv-anim-rise');
    var snow = el('div', 'ny-tile-snow', null, t);
    snow.innerHTML = snowHtml(14, 'ny-tflake', true);
    flakeMark(t);
    el('div', '', [el('div', 'variant-title', 'Новогодняя шляпа'), el('div', 'variant-sub', 'Ёлка, мороз, Дед Мороз — праздничные слова')], t);
    focusable(t, 'v-newyear', autofocus);
    t.addEventListener('click', function () { startSetup(null, true); });
    return t;
  }

  /* ================================================================= setup */
  function chipRow(parent, label, sub, idPrefix, options, current, onPick) {
    var row = el('div', 'set-row', null, parent);
    var lab = el('div', 'set-label', label, row);
    if (sub) { el('small', '', sub, lab); }
    var box = el('div', 'set-opts', null, row);
    var chips = el('div', 'tv-chips', null, box);
    chips.setAttribute('data-wrap', 'x');
    fillChips(chips, idPrefix, options, current, onPick);
    return { row: row, box: box, chips: chips };
  }

  function fillChips(chips, idPrefix, options, current, onPick) {
    function make(o) {
      var c = el('div', 'tv-chip' + (o.value === current ? ' is-selected' : ''), o.label, chips);
      focusable(c, idPrefix + '-' + o.value);
      c.addEventListener('click', function () {
        for (var k = 0; k < chips.children.length; k++) { chips.children[k].classList.remove('is-selected'); }
        c.classList.add('is-selected');
        onPick(o.value);
      });
    }
    for (var i = 0; i < options.length; i++) { make(options[i]); }
  }

  function setOptions() {
    var out = [{ value: 'mix', label: 'Микс' }, { value: 'daily', label: 'Слова дня' }], list = visibleSets();
    for (var i = 0; i < list.length; i++) { out.push({ value: list[i].id, label: list[i].title }); }
    return out;
  }
  function setNote(id) {
    if (id === 'daily') { return 'Выпуск №' + (TV.dayNumber() + 1) + ': сегодня у всех одни и те же слова'; }
    if (id === 'mix') { return 'Лёгкие и средние вперемешку · ' + words(Hat.wordsOf(SETS, 'mix').length); }
    var s = Hat.findSet(SETS, id);
    return s ? s.note + ' · ' + words(s.words.length) : '';
  }

  screen('setup', {
    render: function (root) {
      var self = this;
      var vk = varKey(), v = Hat.VARIANTS[prefs[vk]], festive = setupFestive(), sk = setKey();
      if (!validSetId(prefs[sk])) { prefs[sk] = 'mix'; }
      var ui = TV.layout(root, { sub: festive ? 'Новогодняя игра' : 'Новая игра', hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'изменить'], ['Назад', 'меню']] });
      var wrap = el('div', 'setup', null, ui.body);
      var main = el('div', 'setup-main', null, wrap);
      var side = el('div', 'setup-side', null, wrap);

      /* teams */
      chipRow(main, 'Команды', '', 'n', [{ value: 2, label: '2 команды' }, { value: 3, label: '3 команды' }, { value: 4, label: '4 команды' }],
        prefs.nTeams, function (n) { prefs.nTeams = n; savePrefs(); TV.refresh(); });

      var namesRow = el('div', 'set-row', null, main);
      el('div', 'set-label', ['Названия', el('small', '', 'OK — сменить')], namesRow);
      var nb = el('div', 'set-opts', null, namesRow);
      self.nameChips = el('div', 'tv-chips', null, nb);
      self.paintNames();

      chipRow(main, 'Время хода', '', 'sec', Hat.TURN_SECONDS.map(function (s) { return { value: s, label: s + ' секунд' }; }),
        prefs.turnSec, function (s) { prefs.turnSec = s; savePrefs(); });

      chipRow(main, v.lengthLabel, '', 'len', v.lengths.map(function (n) { return { value: n, label: n + v.lengthUnit }; }),
        prefs[v.lengthKey], function (n) { prefs[v.lengthKey] = n; savePrefs(); });

      var wr = chipRow(main, 'Слова', '', 'set', setOptions(), prefs[sk], function (id) {
        prefs[sk] = id; savePrefs(); note.textContent = setNote(id);
      });
      var note = el('div', 'set-note', setNote(prefs[sk]), wr.box);

      var pr = el('div', 'set-row', null, main);
      el('div', 'set-label', 'Штрафы', pr);
      var pb = el('div', 'set-opts', null, pr);
      var g1 = el('div', 'set-group', [el('span', '', 'за пропуск')], pb);
      var c1 = el('div', 'tv-chips', null, g1);
      fillChips(c1, 'skip', [{ value: 0, label: 'нет' }, { value: 1, label: '−1 очко' }], prefs.skipPenalty, function (n) { prefs.skipPenalty = n; savePrefs(); });
      var g2 = el('div', 'set-group', [el('span', '', 'за ошибку')], pb);
      var c2 = el('div', 'tv-chips', null, g2);
      fillChips(c2, 'err', [{ value: 0, label: 'нет' }, { value: 1, label: '−1 очко' }], prefs.errPenalty, function (n) { prefs.errPenalty = n; savePrefs(); });

      /* side card; in the New Year mode it also picks the game (the festive tile does not) */
      var card = el('div', 'side-card' + (festive ? ' side-card--ny' : ''), null, side);
      if (festive) {
        flakeMark(card);
        el('div', 'side-title', Hat.NEWYEAR.titles[prefs[vk]], card);
        var vc = el('div', 'side-variants', null, card);
        var vlist = ['hat', 'croc', 'alias'];
        for (var vi = 0; vi < vlist.length; vi++) {
          (function (id) {
            var c = el('div', 'tv-chip' + (id === prefs[vk] ? ' is-selected' : ''), [variantMark(id), Hat.VARIANTS[id].title], vc);
            focusable(c, 'var-' + id);
            c.addEventListener('click', function () {
              if (prefs[vk] === id) { return; }
              prefs[vk] = id; savePrefs(); TV.refresh();
            });
          })(vlist[vi]);
        }
      } else {
        variantMark(prefs[vk], card);
        el('div', 'side-title', v.title, card);
        el('div', 'side-text', v.sub + '.', card);
      }
      card.appendChild(TV.button('Дальше  ▶', function () {
        startNewGame();
        stage = 'lobby';
        TV.go('lobby');
      }, 'tv-btn--primary', { autofocus: true, id: 'next' }));
    },

    paintNames: function () {
      var box = this.nameChips;
      TV.clear(box);
      var names = teamNames();
      function make(i) {
        var b = el('div', 'team-btn', [el('span', 'swatch'), names[i]], box);
        b.style.setProperty('--c', teamColor(i).hex);
        focusable(b, 'team-' + i);
        b.addEventListener('click', function () { TV.go('names', { team: i }); });
      }
      for (var i = 0; i < prefs.nTeams; i++) { make(i); }
    },

    onShow: function () {
      /* coming back from the name picker: repaint the labels in place */
      var kids = this.nameChips ? this.nameChips.children : [];
      var names = teamNames();
      for (var i = 0; i < kids.length; i++) { kids[i].lastChild.textContent = names[i]; }
    }
  });

  screen('names', {
    render: function (root, params) {
      var t = params.team, c = teamColor(t), names = teamNames(), choices = nameChoices();
      var ui = TV.layout(root, { sub: 'Название команды ' + (t + 1), hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'взять'], ['Назад', 'оставить как есть']] });
      var grid = el('div', 'names', null, ui.body);
      grid.setAttribute('data-wrap', '');
      function make(name) {
        var taken = false;
        for (var k = 0; k < prefs.nTeams; k++) { if (k !== t && names[k] === name) { taken = true; } }
        var cur = names[t] === name;
        var b = TV.button(name, function () {
          /* keep all four stored names distinct, including the unused ones */
          for (var k = 0; k < 4; k++) { if (k !== t && names[k] === name) { names[k] = names[t]; } }
          names[t] = name; savePrefs(); TV.back();
        }, cur ? 'is-current' : (taken ? 'is-disabled' : ''), { autofocus: cur });
        b.style.setProperty('--c', c.hex);
        if (taken) { b.setAttribute('data-disabled', ''); }
        grid.appendChild(b);
      }
      for (var i = 0; i < choices.length; i++) { make(choices[i]); }
    }
  });

  /* ================================================================= lobby */
  screen('lobby', {
    render: function (root) {
      var self = this;
      self.root = root;
      stage = 'lobby';
      var ui = TV.layout(root, { sub: (S.cfg.festive ? gameTitle(S.cfg) + ' · ' : (S.cfg.variant === 'hat' ? '' : Hat.VARIANTS[S.cfg.variant].title + ' · ')) + 'Сбор команд',
        hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'нажать'], ['Назад', 'к настройкам']] });
      var wrap = el('div', 'lobby', null, ui.body);
      self.join = el('div', 'join', null, wrap);
      var main = el('div', 'lobby-main', null, wrap);
      el('div', 'tv-eyebrow', 'Кто с кем играет', main);
      self.teams = el('div', 'lobby-teams', null, main);
      self.wait = el('div', 'lobby-wait', '', main);
      var actions = el('div', 'lobby-actions', null, main);
      actions.appendChild(TV.button('Начать игру', function () { self.start(); }, 'tv-btn--primary tv-btn--big', { autofocus: true, id: 'start' }));
      self.tip = el('div', 'tv-small', '', actions);
      self.joinKey = null;
      self.paint();
      syncPhones();
      if (hub.state !== 'on') { hubCheck(); }
    },

    paint: function () {
      var self = this, i, k;
      /* left card: QR or "phones unavailable" */
      var key = hub.state + '|' + (phonesUsable() ? hub.code : '');
      if (key !== self.joinKey) {
        self.joinKey = key;
        var hadFocus = TV.focused() && self.join.contains(TV.focused());
        TV.clear(self.join);
        if (phonesUsable()) {
          el('h3', '', 'Наведи камеру телефона', self.join);
          var qr = el('div', 'join-qr', null, self.join);
          qr.appendChild(Party.qr(hub.joinUrl, 372, { margin: 2 }));
          el('div', 'join-code', hub.code, self.join);
          el('div', 'join-url', hub.joinUrl.replace(/^https?:\/\//, '').replace(/\/\?r=.*$/, '') + ' → код ' + hub.code, self.join);
        } else if (hub.state === 'checking') {
          el('h3', '', 'Ищем хаб для телефонов…', self.join);
          el('div', 'join-off-mark', '…', self.join);
          el('p', '', 'Это займёт пару секунд.', self.join);
        } else {
          el('h3', '', 'Телефоны недоступны', self.join);
          el('div', 'join-off-mark', '✕', self.join);
          el('p', '', 'Домашний хаб не отвечает. Играйте с пульта: слово появится на телевизоре, а команда отвернётся.', self.join);
          self.join.appendChild(TV.button('Проверить снова', function () { hubCheck(function (ok) { if (!ok) { TV.toast('Хаб по-прежнему не отвечает'); } }); }, '', { id: 'recheck' }));
        }
        if (hadFocus || !TV.focused()) { TV.focus('[data-id="start"]', true); }
      }
      /* teams */
      TV.clear(self.teams);
      var n = S.cfg.teams.length, loose = [];
      for (i = 0; i < n; i++) {
        var c = teamColor(i), ids = teamIds(i);
        var card = el('div', 'lteam', null, self.teams);
        card.style.setProperty('--c', c.hex);
        el('div', 'lteam-name', S.cfg.teams[i].name, card);
        el('div', 'lteam-count', ids.length ? ids.length + ' ' + Hat.plural(ids.length, 'телефон', 'телефона', 'телефонов') : 'без телефонов', card);
        var list = el('div', 'lteam-list', null, card);
        for (k = 0; k < ids.length && k < 7; k++) {
          el('div', 'lplayer' + (isOnline(ids[k]) ? '' : ' is-off'), rosterGet(ids[k]).name, list);
        }
        if (ids.length > 7) { el('div', 'lplayer is-off', 'и ещё ' + (ids.length - 7), list); }
      }
      for (i = 0; i < roster.players.length; i++) {
        var r = roster.players[i];
        if ((r.team === null || r.team === undefined || r.team >= n) && isOnline(r.id)) { loose.push(r.name); }
      }
      self.wait.textContent = loose.length ? 'Выбирают команду: ' + loose.join(', ') : (phonesUsable() ? 'Подключайтесь и выбирайте команду на телефоне.' : '');
      self.tip.textContent = phonesUsable()
        ? 'Команде без телефонов слово покажем на телевизоре. Подключиться можно и посреди игры.'
        : 'Телефоны можно подключить позже — игра подхватит их на ходу.';
    },

    start: function () {
      stage = 'play';
      saveGame();
      TV.replace('play');
    },

    onHub: function () { this.paint(); },
    onShow: function () { stage = 'lobby'; syncPhones(); },

    onKey: function (key) {
      if (key === K.BACK) {              /* back to the settings: this game is dropped */
        S = null; stage = 'idle'; TV.store.remove('game'); syncPhones();
      }
      return false;
    }
  });

  /* ================================================================== play */
  var RES_LABEL = { ok: 'Угадано', skip: 'Пропуск', err: 'Ошибка', late: 'Не в счёт' };
  var RES_NEXT = { ok: 'skip', skip: 'err', err: 'late', late: 'ok' };
  var CLOCK_R = 205, CLOCK_C = 2 * Math.PI * CLOCK_R;

  screen('play', {
    render: function (root) {
      var self = this;
      self.root = root;
      self.strip = el('div', 'score-strip');
      self.ui = TV.layout(root, { sub: ' ', right: self.strip, hints: [] });
      self.sub = self.ui.title.querySelector('.tv-title-sub');
      self.wrap = el('div', 'play', null, self.ui.body);
      stage = 'play';
      live = { phase: null, turn: null, explainer: null, mode: 'tv', forceTv: false, timer: null, paused: false, resumeN: 0 };
      if (S.pending) { live.turn = S.pending; self.showReview(); }
      else if (S.intro) { self.showIntro(); }
      else { self.showReady(); }
    },

    /* header: progress + scores */
    paintHeader: function (team) {
      var self = this;
      self.sub.textContent = (S.cfg.variant === 'hat' ? '' : Hat.VARIANTS[S.cfg.variant].title + ' · ') + Hat.progress(S);
      TV.clear(self.strip);
      self.strip.className = 'score-strip score-strip--' + S.cfg.teams.length;
      for (var i = 0; i < S.cfg.teams.length; i++) {
        var pill = el('div', 'score-pill' + (i === team ? ' is-now' : ''), [el('span', 'swatch'), el('span', 'nm', S.cfg.teams[i].name), el('b', '', String(S.scores[i]))], self.strip);
        pill.style.setProperty('--c', teamColor(i).hex);
      }
      var c = team === null || team === undefined ? null : teamColor(team);
      self.root.style.setProperty('--team', c ? c.hex : '#ff3f86');
      self.root.style.setProperty('--team-ink', c ? c.ink : '#2a0013');
    },

    reset: function (hints) {
      TV.clear(this.wrap);
      this.wrap.className = 'play';
      TV.hints(hints, this.root);
    },

    /* ---- round intro ---- */
    showIntro: function () {
      var self = this, info = Hat.roundInfo(S), i;
      live.phase = 'intro';
      self.paintHeader(null);
      self.reset([['OK', 'дальше'], ['Назад', 'пауза']]);
      var box = el('div', 'intro tv-anim-rise', null, self.wrap);
      if (S.cfg.variant === 'hat') {
        var steps = el('div', 'intro-steps', null, box);
        for (i = 0; i < Hat.ROUNDS.length; i++) {
          el('div', 'intro-step' + (i === S.round ? ' is-now' : (i < S.round ? ' is-done' : '')), (i + 1) + ' · ' + Hat.ROUNDS[i].title, steps);
        }
      } else {
        el('div', 'tv-eyebrow', Hat.VARIANTS[S.cfg.variant].title + ' · ' + Hat.progress(S), box).style.marginBottom = '30px';
      }
      el('h1', 'intro-title', info.title, box);
      var rule = info.rule;
      if (S.cfg.variant === 'hat' && S.round === 0) { rule = 'В шляпе ' + words(S.hat.length) + '. ' + rule; }
      if (S.cfg.variant === 'hat' && S.round > 0) { rule = 'Слова те же, что в прошлом раунде. ' + rule; }
      el('div', 'intro-rule', rule, box);
      box.appendChild(TV.button('Поехали!', function () {
        S.intro = false; saveGame(); self.showReady();
      }, 'tv-btn--primary tv-btn--big', { id: 'go' }));
      TV.focus('[data-id="go"]', true);
      syncPhones();
    },

    /* ---- who explains, and where the word is shown ---- */
    choose: function (keep) {
      var t = S.teamIdx;
      if (live.forceTv || !phonesUsable()) { live.explainer = null; }
      else if (keep && live.explainer && isOnline(live.explainer.id) && rosterGet(live.explainer.id) && rosterGet(live.explainer.id).team === t) { /* stays */ }
      else { live.explainer = nextExplainer(t, S.lastExp[t]); }
      live.mode = live.explainer ? 'phone' : 'tv';
      return live.mode + ':' + (live.explainer ? live.explainer.id : '') + ':' + onlineCount(t);
    },

    showReady: function (keep) {
      var self = this, t = S.teamIdx, info = Hat.roundInfo(S);
      live.phase = 'ready';
      live.turn = null; live.paused = false;
      if (live.timer) { live.timer.stop(); live.timer = null; }
      self.readyKey = self.choose(keep);
      self.paintHeader(t);
      self.reset([['◀ ▶', 'выбор'], ['OK', 'нажать'], ['Назад', 'пауза']]);
      el('div', 'play-band', null, self.wrap);
      var box = el('div', 'ready tv-anim-rise', null, self.wrap);
      var left = el('div', 'ready-left', null, box);
      var name = S.cfg.teams[t].name;
      var kick = el('div', 'ready-kicker', null, left);
      if (S.cfg.festive) { inlineFlake(kick); }
      kick.appendChild(document.createTextNode('Ход команды'));
      el('div', 'ready-team' + (name.length > 9 ? ' is-long' : ''), name, left);
      var who = el('div', 'ready-who', null, left);
      if (live.mode === 'phone') {
        who.appendChild(document.createTextNode('Объясняет '));
        el('b', '', live.explainer.name, who);
      } else {
        who.textContent = 'Выберите, кто объясняет в этот раз';
      }
      el('div', 'ready-style', info.hint + ' · ' + S.cfg.turnSec + ' секунд', left);

      var actions = el('div', 'ready-actions', null, left);
      actions.appendChild(TV.button(live.mode === 'phone' ? 'Начать ход' : 'Готов — показать слово', function () { self.startTurn(); }, 'tv-btn--primary', { id: 'go' }));
      if (live.mode === 'phone' && onlineCount(t) > 1) {
        actions.appendChild(TV.button('Другой игрок', function () {
          live.explainer = nextExplainer(t, live.explainer.id) || live.explainer;
          self.showReady(true);
        }, '', { id: 'other' }));
      }
      if (live.mode === 'phone') {
        actions.appendChild(TV.button('Слово на ТВ', function () { live.forceTv = true; self.showReady(); }, '', { id: 'totv' }));
      } else if (live.forceTv && phonesUsable() && onlineCount(t) > 0) {
        actions.appendChild(TV.button('Слово на телефон', function () { live.forceTv = false; self.showReady(); }, '', { id: 'tophone' }));
      }

      var right = el('div', 'ready-right', null, box);
      if (live.mode === 'phone') {
        var pc = el('div', 'phonecard', null, right);
        art('', ART_PHONE, pc);
        el('div', 'phonecard-title', 'Слово придёт на телефон', pc);
        el('div', 'phonecard-text', live.explainer.name + ' жмёт «Старт» на телефоне — или нажмите OK на пульте.', pc);
      } else {
        var ta = el('div', 'turnaway', null, right);
        art('turnaway-eyes', ART_EYE, ta);
        el('div', 'turnaway-title', 'Отвернитесь!', ta);
        el('div', 'turnaway-text', 'Команда «' + name + '» не смотрит на экран. Слово видят только объясняющий и соперники.', ta);
      }
      TV.focus('[data-id="go"]', true);
      syncPhones();
    },

    /* ---- the turn ---- */
    startTurn: function () {
      var self = this;
      if (live.phase !== 'ready') { return; }
      live.phase = 'turn';
      live.resumeN = 0; live.paused = false;
      live.turn = Hat.beginTurn(S, live.explainer ? { id: live.explainer.id, name: live.explainer.name } : null);
      if (!Hat.draw(S, live.turn, Date.now())) { self.endTurn('empty'); return; }
      self.paintTurn();
      live.timer = TV.countdown(S.cfg.turnSec, function (left) { self.tick(left); }, function () { self.timeUp(); });
      beep(660, 0.09, 0.06, 'triangle'); beep(990, 0.16, 0.06, 'triangle', 0.1);
      syncPhones();
    },

    paintTurn: function () {
      var self = this, turn = live.turn, t = turn.team, tv = live.mode === 'tv';
      self.paintHeader(t);
      self.reset(tv
        ? [['OK', 'угадано', 'green'], ['▶', 'пропуск'], ['◀', 'ошибка', 'red'], ['Назад', 'пауза']]
        : [['Назад', 'пауза · слово на ТВ']]);
      el('div', 'play-band', null, self.wrap);
      el('div', 'urgent-veil', null, self.wrap);
      var box = el('div', 'turn' + (tv ? ' turn--tv' : ''), null, self.wrap);
      self.turnBox = box;

      var clock = el('div', 'clock', null, box);
      clock.innerHTML = '<svg viewBox="0 0 470 470"><circle class="clock-track" cx="235" cy="235" r="' + CLOCK_R + '"/>' +
        '<circle class="clock-arc" cx="235" cy="235" r="' + CLOCK_R + '" stroke-dasharray="' + CLOCK_C.toFixed(1) + '" stroke-dashoffset="0"/></svg>';
      self.arc = clock.querySelector('.clock-arc');
      self.num = el('div', 'clock-num', '', clock);
      el('div', 'clock-label', 'секунд', clock);

      var main = el('div', 'turn-main', null, box);
      var info = Hat.roundInfo(S);
      if (tv) {
        var top = el('div', 'tvturn-top', null, main);
        var tt = el('div', 'turn-team', null, top);
        if (S.cfg.festive) { inlineFlake(tt); }
        el('b', '', S.cfg.teams[t].name, tt);
        tt.appendChild(document.createTextNode(' · ' + info.hint.toLowerCase()));
        var cnt = el('div', 'tvturn-count', null, top);
        self.count = el('b', '', '0', cnt);
        cnt.appendChild(document.createTextNode('угадано'));
        var card = el('div', 'wordcard', null, main);
        self.word = el('div', 'wordcard-word', '', card);
        var lg = el('div', 'legend', null, main);
        self.legend = {
          ok: el('div', 'legend-item legend-item--ok', [el('span', 'legend-key', 'OK'), 'Угадано'], lg),
          skip: el('div', 'legend-item legend-item--skip', [el('span', 'legend-key', '▶'), 'Пропуск'], lg),
          err: el('div', 'legend-item legend-item--err', [el('span', 'legend-key', '◀'), 'Ошибка'], lg)
        };
        self.trail = null;
      } else {
        var tm = el('div', 'turn-team', null, main);
        if (S.cfg.festive) { inlineFlake(tm); }
        tm.appendChild(document.createTextNode('Объясняет '));
        el('b', '', turn.explainer ? turn.explainer.name : S.cfg.teams[t].name, tm);
        tm.appendChild(document.createTextNode(' · ' + S.cfg.teams[t].name));
        var row = el('div', 'turn-count', null, main);
        self.count = el('div', 'turn-count-num', '0', row);
        self.countLabel = el('div', 'turn-count-label', 'угадано', row);
        self.trail = el('div', 'trail', null, main);
        self.trailHint = el('div', 'trail-hint', info.hint + '. Слово — на телефоне, угаданные слова появятся здесь.', main);
        self.word = null; self.legend = null;
      }
      self.paintWord();
      self.paintCount(false);
      if (self.trail) { for (var i = 0; i < turn.words.length; i++) { self.addTrail(turn.words[i]); } }
      if (live.timer) { self.tick(Math.ceil(live.timer.left()), true); }
    },

    paintWord: function () {
      if (!this.word || !live.turn.cur) { return; }
      var w = Hat.capital(live.turn.cur);
      var size = Math.max(64, Math.min(150, Math.floor(1240 / (w.length * 0.6))));
      this.word.style.fontSize = size + 'px';
      this.word.textContent = w;
      this.word.classList.remove('is-pop');
      void this.word.offsetWidth;
      this.word.classList.add('is-pop');
    },

    paintCount: function (bump) {
      var ok = Hat.tally(S, live.turn).ok;
      this.count.textContent = String(ok);
      if (bump && this.count.classList.contains('turn-count-num')) {
        this.count.classList.remove('is-bump'); void this.count.offsetWidth; this.count.classList.add('is-bump');
      }
    },

    addTrail: function (w) {
      if (!this.trail) { return; }
      if (this.trailHint) { this.trailHint.style.display = 'none'; }
      /* a skipped word goes back into play, so its text stays secret */
      var text = w.res === 'ok' ? Hat.capital(w.w) : (w.res === 'err' ? '✕ ' + Hat.capital(w.w) : 'пропуск');
      el('div', 'trail-item tv-anim-pop' + (w.res === 'skip' ? ' is-skip' : (w.res === 'err' ? ' is-err' : '')), text, this.trail);
    },

    tick: function (left, quiet) {
      var self = this;
      if (live.phase !== 'turn') { return; }
      self.num.textContent = String(left);
      self.arc.setAttribute('stroke-dashoffset', (CLOCK_C * (1 - left / S.cfg.turnSec)).toFixed(1));
      var urgent = left <= 10;
      self.turnBox.classList.toggle('is-urgent', urgent);
      self.wrap.classList.toggle('is-urgent', urgent);
      if (urgent && !quiet && left > 0) {
        self.num.classList.remove('is-beat'); void self.num.offsetWidth; self.num.classList.add('is-beat');
        sndTick(left);
      }
    },

    markWord: function (res) {
      var self = this, turn = live.turn;
      if (live.phase !== 'turn' || live.paused || !turn.cur) { return; }
      Hat.mark(turn, res, Date.now());
      var w = turn.words[turn.words.length - 1];
      if (res === 'ok') { TV.sfx('good'); } else if (res === 'skip') { sndSkip(); } else { TV.sfx('bad'); }
      self.paintCount(res === 'ok');
      self.addTrail(w);
      if (self.legend && self.legend[res]) {
        self.legend[res].classList.remove('is-flash'); void self.legend[res].offsetWidth; self.legend[res].classList.add('is-flash');
      }
      if (!Hat.draw(S, turn, Date.now())) { self.endTurn('empty'); return; }
      self.paintWord();
      syncPhones();
    },

    timeUp: function () {
      if (live.phase !== 'turn') { return; }
      if (live.turn.cur) { Hat.mark(live.turn, 'late', Date.now()); }
      sndTimeUp();
      this.endTurn('time');
    },

    endTurn: function (reason) {
      if (live.timer) { live.timer.stop(); live.timer = null; }
      live.paused = false;
      S.pending = live.turn;
      saveGame();
      if (reason === 'empty') { TV.toast(S.cfg.variant === 'hat' ? 'Шляпа пуста!' : 'Слова закончились'); }
      else if (reason === 'time') { TV.toast('Время вышло!'); }
      this.showReview();
    },

    /* ---- after the turn: check the list, then commit ---- */
    showReview: function () {
      var self = this, turn = live.turn, t = turn.team, i;
      live.phase = 'review';
      self.paintHeader(t);
      self.reset([['▲ ▼', 'слово'], ['OK', 'изменить результат / записать'], ['Назад', 'пауза']]);
      el('div', 'play-band', null, self.wrap);
      var box = el('div', 'review tv-anim-rise', null, self.wrap);
      var side = el('div', 'review-side', null, box);
      var name = S.cfg.teams[t].name;
      el('div', 'review-kicker', 'Ход окончен · проверьте список', side);
      el('div', 'review-team' + (name.length > 9 ? ' is-long' : ''), name, side);
      self.delta = el('div', 'review-delta', '', side);
      self.breakdown = el('div', 'review-break', '', side);
      side.appendChild(TV.button('Записать счёт', function () { self.commitTurn(); }, 'tv-btn--primary', { id: 'commit' }));

      var list = el('div', 'review-list tv-scroll', null, box);
      if (!turn.words.length) { el('div', 'review-empty', 'В этот ход не было ни одного слова.', list); }
      function make(w, idx) {
        var row = el('div', 'rw', null, list);
        var word = el('div', 'rw-word', Hat.capital(w.w), row);
        var res = el('div', 'rw-res', '', row);
        var pts = el('div', 'rw-pts', '', row);
        focusable(row, 'w-' + idx);
        row.setAttribute('data-nav-left', '[data-id="commit"]');
        function paint() {
          row.className = 'rw rw--' + w.res + (row.classList.contains('is-focus') ? ' is-focus' : '');
          res.textContent = RES_LABEL[w.res];
          var p = w.res === 'ok' ? 1 : (w.res === 'skip' ? -S.cfg.skipPenalty : (w.res === 'err' ? -S.cfg.errPenalty : 0));
          pts.textContent = p ? Hat.signed(p) : '';
          pts.className = 'rw-pts' + (p < 0 ? ' is-minus' : '');
          word.title = w.w;
        }
        row.addEventListener('click', function () { w.res = RES_NEXT[w.res]; paint(); self.paintReview(); S.pending = turn; saveGame(); });
        paint();
      }
      for (i = 0; i < turn.words.length; i++) { make(turn.words[i], i); }
      self.paintReview();
      TV.focus('[data-id="commit"]', true);
      syncPhones();
    },

    paintReview: function () {
      var t = Hat.tally(S, live.turn), parts = ['угадано ' + t.ok];
      this.delta.textContent = Hat.signed(t.delta);
      if (t.skip) { parts.push('пропусков ' + t.skip + (S.cfg.skipPenalty ? ' (−' + t.skip * S.cfg.skipPenalty + ')' : '')); }
      if (t.err) { parts.push('ошибок ' + t.err + (S.cfg.errPenalty ? ' (−' + t.err * S.cfg.errPenalty + ')' : '')); }
      if (t.late) { parts.push('не в счёт ' + t.late); }
      this.breakdown.textContent = parts.join(' · ');
    },

    commitTurn: function () {
      var self = this, turn = live.turn, shown = [], i;
      if (live.phase !== 'review') { return; }
      for (i = 0; i < turn.words.length; i++) { shown.push(turn.words[i].w); }
      delete S.pending;
      var t = Hat.commit(S, turn);
      if (S.cfg.setId !== 'daily') { addRecent(shown); }
      if (t.ok > 0 && (!stats.best || t.ok > stats.best.ok)) {
        stats.best = { ok: t.ok, team: S.cfg.teams[turn.team].name, who: turn.explainer ? turn.explainer.name : '', day: TV.dayNumber() };
        S.newRecord = true;
        saveStats();
      }
      live.forceTv = false; live.explainer = null; live.turn = null;
      saveGame();
      if (S.over) { self.finish(); }
      else if (S.intro) { self.showIntro(); }
      else { self.showReady(); }
    },

    finish: function () {
      var sum = Hat.summary(S), win = Hat.winners(S);
      S.over = true;
      stats.games++;
      stats.guessed += sum.guessed;
      stats.turns += sum.turns;
      stats.lastWinner = win.length === 1 ? win[0].name : 'ничья';
      saveStats();
      TV.store.remove('game');
      stage = 'over';
      live = { phase: null };
      syncPhones();
      TV.replace('result');
    },

    /* an abandoned turn scores nothing; its words go back, but not to the top of the pile */
    discardTurn: function () {
      var turn = live.turn, seen = [], i;
      if (!turn) { return; }
      for (i = 0; i < turn.words.length; i++) { seen.push(turn.words[i].w); }
      if (turn.cur) { seen.push(turn.cur); }
      if (S.cfg.variant === 'hat') { S.hat = Hat.shuffle(S, S.hat); return; }
      for (i = 0; i < seen.length; i++) {
        var at = S.pool.indexOf(seen[i]);
        if (at < 0) { continue; }
        S.pool.splice(at, 1);
        S.pool.splice(Math.min(S.pool.length, 10 + Math.floor(Hat.rnd(S) * 20)), 0, seen[i]);
      }
    },

    /* ---- pause ---- */
    pause: function () {
      var self = this, inTurn = live.phase === 'turn', buttons;
      if (inTurn) {
        live.paused = true;
        if (live.timer) { live.timer.pause(); }
        syncPhones();
      }
      function resume() {
        if (!inTurn || live.phase !== 'turn') { return; }
        live.paused = false; live.resumeN++;
        if (live.timer) { live.timer.resume(); }
        syncPhones();
      }
      buttons = [{ label: 'Продолжить', primary: true, onPick: resume }];
      if (inTurn && live.mode === 'phone') {
        buttons.push({ label: 'Показать слово на ТВ', onPick: function () {
          live.forceTv = true; live.mode = 'tv';
          self.paintTurn();
          resume();
        } });
      }
      if (inTurn) {
        buttons.push({ label: 'Закончить ход', onPick: function () {
          if (live.turn.cur) { Hat.mark(live.turn, 'late', Date.now()); }
          self.endTurn('host');
        } });
      }
      buttons.push({ label: 'Выйти в меню', onPick: function () {
        if (live.timer) { live.timer.stop(); live.timer = null; }
        if (inTurn) { self.discardTurn(); }
        saveGame();
        stage = 'idle'; live = { phase: null };
        syncPhones();
        TV.toast('Игра сохранена — её можно продолжить');
        goHome();
      } });
      buttons.push({ label: 'Завершить игру', onPick: function () {
        if (live.timer) { live.timer.stop(); live.timer = null; }
        delete S.pending;
        if (!S.history.length) {
          S = null; stage = 'idle'; live = { phase: null };
          TV.store.remove('game'); syncPhones();
          goHome();
          return;
        }
        self.finish();
      } });
      TV.dialog({ title: inTurn ? 'Пауза — таймер остановлен' : 'Пауза', column: true, buttons: buttons, onClose: resume });
    },

    onHub: function () {
      if (live.phase === 'ready' && !TV.dialogOpen()) {
        var before = this.readyKey;
        var keep = { e: live.explainer, m: live.mode };
        var now = this.choose(true);
        if (now !== before) { this.showReady(true); } else { live.explainer = keep.e; live.mode = keep.m; }
      }
    },

    onKey: function (key) {
      if (key === K.BACK) { this.pause(); return true; }
      if (live.phase === 'turn') {
        if (live.mode === 'tv') {
          if (key === K.OK || key === K.GREEN) { this.markWord('ok'); }
          else if (key === K.RIGHT || key === K.YELLOW) { this.markWord('skip'); }
          else if (key === K.LEFT || key === K.RED) { this.markWord('err'); }
        }
        return true;
      }
      return false;
    }
  });

  /* ================================================================ result */
  screen('result', {
    render: function (root) {
      var self = this, i;
      var rows = Hat.standings(S), win = Hat.winners(S), sum = Hat.summary(S);
      var top = Math.max(1, rows[0].score);
      var c = teamColor(win[0].team);
      root.style.setProperty('--team', win.length === 1 ? c.hex : '#ff3f86');
      var ui = TV.layout(root, { sub: S.cfg.variant === 'hat' ? 'Итоги' : Hat.VARIANTS[S.cfg.variant].title + ' · итоги',
        hints: [['◀ ▶', 'выбор'], ['OK', 'нажать'], ['Назад', 'меню']] });
      var box = el('div', 'final' + (rows.length > 3 ? ' is-many' : ''), null, ui.body);
      var topRow = el('div', 'final-top', null, box);
      var left = el('div', 'final-left tv-anim-rise', null, topRow);
      if (S.cfg.festive) {
        var greet = el('div', 'final-ny', null, left);
        inlineFlake(greet);
        greet.appendChild(document.createTextNode(today().getMonth() === 0 ? 'С Новым годом!' : 'С наступающим!'));
      }
      var names = [];
      for (i = 0; i < win.length; i++) { names.push(win[i].name); }
      var title = win.length === 1 ? names[0] : 'Ничья!';
      el('div', 'final-kicker', win.length === 1 ? 'Победа' : 'Победила дружба', left);
      el('h1', 'final-title' + (title.length > 9 ? ' is-long' : ''), title, left);
      var gap = rows.length > 1 ? rows[0].score - rows[1].score : 0;
      el('div', 'final-note', win.length === 1
        ? points(win[0].score) + (gap > 0 ? ' — на ' + gap + ' больше, чем у соперников' : '')
        : names.join(' и ') + ' — по ' + points(win[0].score), left);

      var actions = el('div', 'final-actions', null, left);
      actions.appendChild(TV.button('Ещё раз', function () {
        prefs.festive = !!S.cfg.festive;
        prefs[varKey()] = S.cfg.variant;
        startNewGame();
        stage = 'play';
        TV.replace('play');
      }, 'tv-btn--primary', { autofocus: true, id: 'again' }));
      actions.appendChild(TV.button('В меню', function () { self.leave(); }, '', { id: 'menu' }));

      var right = el('div', 'final-right', null, topRow);
      var st = el('div', 'final-stats', null, box);
      function stat(value, label, record) {
        var s = el('div', 'final-stat' + (record ? ' is-record' : ''), null, st);
        el('div', 'final-stat-value', value, s);
        el('div', 'final-stat-label', label, s);
      }
      if (sum.bestTurn && sum.bestTurn.ok > 0) {
        var isRec = !!S.newRecord && !!stats.best && stats.best.ok === sum.bestTurn.ok;
        var bt = S.cfg.teams[sum.bestTurn.team].name + (sum.bestTurn.explainer && sum.bestTurn.explainer.name ? ', ' + sum.bestTurn.explainer.name : '');
        stat(words(sum.bestTurn.ok), (isRec ? 'новый рекорд хода · ' : 'лучший ход · ') + bt, isRec);
      }
      if (sum.fastest) { stat(Hat.capital(sum.fastest.w), 'быстрее всего · ' + secs(sum.fastest.ms)); }
      if (sum.hardest && sum.hardest.w !== (sum.fastest && sum.fastest.w)) { stat(Hat.capital(sum.hardest.w), 'дольше всего · ' + secs(sum.hardest.ms)); }
      stat(String(sum.guessed), Hat.plural(sum.guessed, 'слово угадано', 'слова угадано', 'слов угадано') + ' · ' + sum.turns + ' ' + Hat.plural(sum.turns, 'ход', 'хода', 'ходов'));


      var fills = [];
      for (i = 0; i < rows.length; i++) {
        var r = rows[i], col = teamColor(r.team);
        var row = el('div', 'bar-row' + (r.place === 1 ? ' is-first' : ''), null, right);
        row.style.setProperty('--c', col.hex);
        el('div', 'bar-place', String(r.place), row);
        var body = el('div', 'bar-body', null, row);
        el('div', 'bar-name', [el('span', '', r.name), el('b', '', String(r.score))], body);
        var track = el('div', 'bar-track', null, body);
        var fill = el('div', 'bar-fill', null, track);
        fills.push([fill, Math.max(0, r.score) / top]);
        if (S.cfg.variant === 'hat') {
          el('div', 'bar-rounds', 'словами ' + S.roundScores[0][r.team] + ' · жестами ' + S.roundScores[1][r.team] + ' · одним словом ' + S.roundScores[2][r.team], body);
        }
      }
      TV.after(120, function () { for (var k = 0; k < fills.length; k++) { fills[k][0].style.setProperty('--p', String(fills[k][1])); } });
      TV.sfx('win');
    },

    leave: function () {
      stage = 'idle';
      syncPhones();
      goHome();
    },

    onKey: function (key) {
      if (key === K.BACK) { this.leave(); return true; }
      return false;
    }
  });

  function secs(ms) {
    return Math.max(1, Math.round(ms / 1000)) + ' с';
  }

  /* =================================================================== how */
  screen('how', {
    render: function (root) {
      var ui = TV.layout(root, { sub: 'Как играть', hints: [['OK', 'понятно'], ['Назад', 'меню']] });
      var box = el('div', 'how', null, ui.body);
      var steps = el('div', 'how-steps tv-stagger', null, box);
      var S3 = [
        ['Разделитесь на команды', 'От двух до четырёх. Команды ходят по очереди, в каждой объясняют по кругу.'],
        ['Один объясняет, свои угадывают', 'Слово видно только на телефоне объясняющего. Угадали — жми «Угадано», и сразу придёт следующее.'],
        ['Время вышло — ход переходит', 'Каждое угаданное слово — очко. Слово, которое не успели, вернётся в шляпу. Счёт можно поправить пультом.']
      ];
      for (var i = 0; i < S3.length; i++) {
        el('div', 'how-step tv-anim-rise', [el('div', 'how-num', String(i + 1)), el('h3', '', S3[i][0]), el('p', '', S3[i][1])], steps);
      }
      var vars = el('div', 'how-vars', null, box);
      el('div', 'how-var', [el('b', '', 'Шляпа'), el('span', '', 'Три раунда с одними словами: объясни словами → покажи жестами → скажи одно слово.')], vars);
      el('div', 'how-var', [el('b', '', 'Крокодил'), el('span', '', 'Только жесты и мимика. Играем заданное число кругов.')], vars);
      el('div', 'how-var', [el('b', '', 'Алиас'), el('span', '', 'Объясняй словами. Побеждает тот, кто первым наберёт нужный счёт.')], vars);
      var foot = el('div', 'how-foot', null, box);
      var p = el('p', '', null, foot);
      p.innerHTML = '<b>Нельзя:</b> однокоренные слова, перевод, «начинается на букву». Нарушил — жми «Ошибка»: слово сгорает и, если включён штраф, минус очко. ' +
        '<b>Пропуск:</b> в «Шляпе» слово возвращается в шляпу, в «Крокодиле» и «Алиасе» — уходит; штраф тоже настраивается. ' +
        '<b>Без телефонов:</b> слово покажем на телевизоре, команда отворачивается, OK — угадано, ▶ — пропуск, ◀ — ошибка.';
      foot.appendChild(TV.button('Понятно', function () { TV.back(); }, 'tv-btn--primary', { autofocus: true, id: 'ok' }));
    }
  });

  /* ============================================================== settings */
  screen('prefs', {
    render: function (root) {
      var self = this;
      self.root = root;
      var ui = TV.layout(root, { sub: 'Настройки', hints: [['▲ ▼', 'выбор'], ['OK', 'изменить'], ['Назад', 'меню']] });
      var box = el('div', 'prefs', null, ui.body);
      var list = el('div', 'prefs-list', null, box);
      var recent = (TV.store.get('recent', []) || []).length;

      function rowBtn(label, note, id, fn, autofocus) {
        var b = el('div', 'tv-btn tv-btn--wide tv-btn--left', [label, el('span', 'tv-btn-note', note)], list);
        focusable(b, id, autofocus);
        b.addEventListener('click', function () { fn(b); });
        return b;
      }
      rowBtn('Звук', TV.sound() ? 'включён' : 'выключен', 'sound', function (b) {
        var on = TV.sound(!TV.sound());
        b.querySelector('.tv-btn-note').textContent = on ? 'включён' : 'выключен';
        if (on) { TV.sfx('good'); }
      }, true);
      self.hubBtn = rowBtn('Телефоны', self.hubNote(), 'hub', function () {
        hubCheck(function (ok) { TV.toast(ok ? 'Хаб на связи' : 'Хаб не отвечает'); });
      });
      rowBtn('Новогодний режим', NY_MODES[nyMode()], 'nymode', function (b) {
        var m = NY_NEXT[nyMode()];
        TV.store.set('nymode', m);
        b.querySelector('.tv-btn-note').textContent = NY_MODES[m];
        TV.toast(m === 'auto' ? 'Сама появится с 1 декабря по 15 января' : (m === 'on' ? 'Новогодняя шляпа — на главном экране' : 'Новогодняя шляпа спрятана'));
      });
      rowBtn('Снег', snowOn() ? 'идёт' : 'выключен', 'snow', function (b) {
        var on = !snowOn();
        TV.store.set('snow', on);
        b.querySelector('.tv-btn-note').textContent = on ? 'идёт' : 'выключен';
      });
      rowBtn('Недавние слова', recent ? 'забыть ' + recent : 'пусто', 'recent', function (b) {
        TV.store.remove('recent');
        b.querySelector('.tv-btn-note').textContent = 'пусто';
        TV.toast('Теперь слова могут повторяться');
      });
      rowBtn('Рекорды и статистика', 'сбросить', 'reset', function () {
        TV.dialog({ title: 'Сбросить рекорды?', text: 'Рекорд хода и счётчики игр обнулятся.',
          buttons: [{ label: 'Отмена', primary: true }, { label: 'Сбросить', onPick: function () {
            TV.store.remove('stats'); stats = loadStats(); TV.refresh();
          } }] });
      });

      var side = el('div', 'prefs-side', null, box);
      el('div', 'tv-eyebrow', 'Статистика', side);
      var st = el('div', 'tv-stats', null, side);
      function stat(v, l) { el('div', 'tv-stat', [el('div', 'tv-stat-value', v), el('div', 'tv-stat-label', l)], st); }
      stat(String(stats.games), Hat.plural(stats.games, 'игра сыграна', 'игры сыграно', 'игр сыграно'));
      stat(String(stats.guessed), Hat.plural(stats.guessed, 'слово угадано', 'слова угадано', 'слов угадано'));
      stat(stats.best ? String(stats.best.ok) : '—', 'рекорд хода' + (stats.best ? ' · ' + stats.best.team : ''));
      var total = 0, seen = {}, vis = visibleSets();
      for (var i = 0; i < vis.length; i++) { for (var k = 0; k < vis[i].words.length; k++) { if (!seen['$' + vis[i].words[k]]) { seen['$' + vis[i].words[k]] = 1; total++; } } }
      self.hubLine = el('div', 'prefs-hub', '', side);
      self.words = 'В игре ' + words(total) + ' в ' + vis.length + ' наборах' + (packSource !== 'bundled' ? ' (часть — с хаба)' : '') + '.';
      self.paint();
    },
    hubNote: function () { return hub.state === 'checking' ? 'проверяем…' : (phonesUsable() ? 'хаб на связи · проверить' : 'хаб не отвечает · проверить'); },
    paint: function () {
      this.hubBtn.querySelector('.tv-btn-note').textContent = this.hubNote();
      TV.clear(this.hubLine);
      el('div', '', this.words, this.hubLine);
      el('div', '', 'Новогодний режим «авто»: с 1 декабря по 15 января.', this.hubLine);
      el('div', 'nowrap', 'Хаб: ' + (window.Party ? Party.url().replace(/^https?:\/\//, '') : '—') + (hub.code ? ' · комната ' + hub.code : ''), this.hubLine);
    },
    onHub: function () { this.paint(); }
  });

  /* ================================================================= start */
  /* test hook: lets the Playwright tests read the game without touching the DOM */
  window.HatApp = {
    state: function () { return S; },
    live: function () { return live; },
    stage: function () { return stage; },
    hub: function () { return { state: hub.state, code: hub.code, joinUrl: hub.joinUrl, link: hub.link, usable: phonesUsable() }; },
    roster: function () { return roster; },
    sets: function () { return SETS; },
    newYear: function () { return { mode: nyMode(), visible: nyVisible(), snow: snowOn(), festive: setupFestive(), today: today().toDateString() }; },
    packSource: function () { return packSource; }
  };

  TV.go('home');
  hubCheck();
  if (window.Party && Party.pack) {
    Party.pack('hat_words', HAT_WORDS, mergePack, { version: 1 });
  }
})();
