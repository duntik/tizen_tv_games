/* «Рисовалка» — TV side: screens, remote control, phones through the party hub.
   Rules and word logic: engine.js (Riso). Words: words.js (RISO_WORDS). Drawings arrive from the phones'
   "draw" view (hub 1.2.0) as batches of stroke ops and are drawn into an SVG — no canvas loop on the TV.
   Secrecy: the word of the artist is put into the TV DOM only after the turn is over. */
(function () {
  'use strict';

  TV.init({ id: 'risovalka', title: 'Рисовалка' });

  var R = window.Riso, WORDS = window.RISO_WORDS;
  var DEFS = {};
  function screen(name, def) {
    var render = def.render, onShow = def.onShow;
    def.render = function (root, params) { look(name); return render.call(this, root, params); };
    def.onShow = function (root, params) { look(name); if (onShow) { return onShow.call(this, root, params); } };
    DEFS[name] = def;
    TV.screen(name, def);
  }
  function currentDef() { var c = TV.current(); return c ? DEFS[c.name] : null; }
  function el(tag, cls, content, parent) { return TV.el(tag, cls, content, parent); }
  function now() { return Date.now(); }
  function focusable(node, id, autofocus) {
    node.setAttribute('data-focus', '');
    if (id) { node.setAttribute('data-id', id); }
    if (autofocus) { node.setAttribute('data-autofocus', ''); }
    return node;
  }
  function art(cls, svg, parent) { var d = el('div', cls, null, parent); d.innerHTML = svg; return d; }
  function pts(n) { return n + ' ' + R.plural(n, 'очко', 'очка', 'очков'); }
  function quote(s) { return '«' + s + '»'; }
  function rid() { return Math.random().toString(36).slice(2, 7); }

  var PAPER = '#fffaf0';
  var COLORS = ['#ff5a5a', '#4ea1ff', '#3ccf7a', '#ffd23f', '#b47cff', '#ff9f40', '#ff7ac0', '#2fd3c5', '#c08a5b', '#b6e34b', '#7fd8ff', '#ff9a9a'];
  var GUESS_TIMES = [60, 80, 100, 120];
  var CHAIN_DRAW = [60, 90, 120];
  var CHAIN_TEXT = [30, 45, 60];
  /* durations in seconds; tests shorten them with window.RISO_TEST = {draw, choose, reveal, chainDraw, chainText} */
  var TEST = window.RISO_TEST || {};
  function secs(name, v) { return TEST[name] || v; }
  function chooseSec() { return secs('choose', 15); }
  function revealSec() { return secs('reveal', 8); }
  function drawSec() { return secs('draw', G.cfg.drawTime); }
  var GRACE_MS = 10000;          /* a phone that blinked offline still counts for this long */

  /* ================================================================ prefs */
  var MODES = {
    classic: { title: 'Угадай рисунок', sub: 'Один рисует на телефоне, остальные угадывают. Кто быстрее — тому больше очков', min: 2 },
    chain: { title: 'Испорченный телефон', sub: 'Фраза → рисунок → догадка → рисунок… В конце смотрим, что получилось', min: 3 }
  };
  function loadPrefs() {
    var p = TV.store.get('prefs', null) || {};
    return {
      mode: MODES[p.mode] ? p.mode : 'classic',
      set: R.SETS[p.set] && p.set !== 'ny' ? p.set : 'base',
      drawTime: GUESS_TIMES.indexOf(p.drawTime) >= 0 ? p.drawTime : 80,
      rounds: p.rounds >= 1 && p.rounds <= 3 ? p.rounds : 1,
      start: p.start === 'random' ? 'random' : 'own',
      chainDraw: CHAIN_DRAW.indexOf(p.chainDraw) >= 0 ? p.chainDraw : 90,
      chainText: CHAIN_TEXT.indexOf(p.chainText) >= 0 ? p.chainText : 45,
      festive: !!p.festive
    };
  }
  var prefs = loadPrefs();
  function savePrefs() { TV.store.set('prefs', prefs); }

  /* ============================================================ New Year */
  var NY_MODES = { auto: 'авто', on: 'всегда', off: 'выключен' };
  var NY_NEXT = { auto: 'on', on: 'off', off: 'auto' };
  function nyMode() { var m = TV.store.get('nymode', 'auto'); return NY_MODES[m] ? m : 'auto'; }
  function today() { return new Date(); }
  function nyVisible() { var m = nyMode(); return m === 'on' || (m === 'auto' && R.inSeason(today())); }
  function snowOn() { return TV.store.get('snow', true) !== false; }
  function lobbyFestive() { return prefs.festive && nyVisible(); }
  function festiveNow(name) {
    if (name === 'home' || name === 'how' || name === 'prefs') { return false; }
    return G ? !!G.festive : lobbyFestive();
  }
  var lookLayer = null, lookKey = null;
  function look(name) {
    var on = festiveNow(name), snow = on && snowOn(), key = on + ':' + snow;
    var stage = document.querySelector('.tv-stage');
    if (!stage || key === lookKey) { return; }
    lookKey = key;
    if (on) { stage.classList.add('is-ny'); } else { stage.classList.remove('is-ny'); }
    if (lookLayer) { lookLayer.parentNode.removeChild(lookLayer); lookLayer = null; }
    if (!on) { return; }
    lookLayer = el('div', 'ny-layer');
    lookLayer.setAttribute('aria-hidden', 'true');
    lookLayer.innerHTML = ART.garland + (snow ? snowHtml(30, 'ny-flake') : '');
    stage.insertBefore(lookLayer, stage.firstChild);
  }
  function snowHtml(n, cls, small) {
    var out = '', r = TV.rng(20261231);
    for (var i = 0; i < n; i++) {
      var size = small ? 4 + Math.floor(r() * 3) * 2 : 6 + Math.floor(r() * 4) * 3;
      out += '<i class="' + cls + ' ' + cls + '--' + (i % 3) + '" style="left:' + ((i + r()) / n * 100).toFixed(2) + '%;width:' + size +
        'px;height:' + size + 'px;opacity:' + ((small ? 0.35 : 0.3) + r() * 0.45).toFixed(2) + ';animation-duration:' +
        (12 + r() * 10).toFixed(1) + 's;animation-delay:' + (-r() * 22).toFixed(1) + 's"></i>';
    }
    return out;
  }

  /* ================================================================= stats */
  function loadStats() {
    var s = TV.store.get('stats', null) || {};
    return { games: s.games || 0, drawings: s.drawings || 0, guessed: s.guessed || 0, best: s.best || null };
  }
  var stats = loadStats();
  function saveStats() { TV.store.set('stats', stats); }

  /* =================================================================== art */
  /* doodles in marker strokes: round caps, a few colours, nothing filled flat */
  var ART = {};
  function mk(d, c, w) { return '<path d="' + d + '" fill="none" stroke="' + c + '" stroke-width="' + (w || 9) + '" stroke-linecap="round" stroke-linejoin="round"/>'; }
  ART.hero = '<svg viewBox="0 0 640 420" xmlns="http://www.w3.org/2000/svg">' +
    mk('M60 330 L60 210 L150 140 L240 210 L240 330 Z', '#2b2622', 10) +
    mk('M110 330 L110 270 L150 270 L150 330', '#e5484d', 9) +
    mk('M180 230 L215 230 L215 262 L180 262 Z', '#3b82f6', 8) +
    mk('M195 140 L195 108 L218 108 L218 160', '#2b2622', 8) +
    mk('M200 92 Q215 70 205 52 Q196 34 214 18', '#9aa0a6', 6) +
    mk('M500 110 m-46 0 a46 46 0 1 0 92 0 a46 46 0 1 0 -92 0', '#f5a524', 10) +
    mk('M500 40 L500 18 M560 62 L578 46 M570 112 L596 112 M440 62 L424 46 M430 112 L404 112 M545 160 L560 178 M455 160 L440 178', '#f5a524', 8) +
    mk('M300 330 Q330 300 360 330 Q390 360 420 330 Q450 300 480 330 Q510 360 540 330 Q565 305 590 330', '#1fa85c', 9) +
    mk('M390 250 Q400 210 430 214 Q446 190 470 204 Q500 196 506 222 Q530 230 520 252 Q500 268 470 258 Q440 272 420 258 Q392 266 390 250 Z', '#4ea1ff', 7) +
    mk('M330 330 L330 280 M330 290 Q310 270 300 282 M330 300 Q350 282 360 292', '#1fa85c', 7) +
    mk('M40 370 Q200 352 330 372 Q470 392 610 366', '#e5484d', 8) + '</svg>';
  ART.classic = '<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">' +
    mk('M18 22 L102 22 L102 78 L58 78 L36 98 L38 78 L18 78 Z', '#2b2622', 7) +
    mk('M48 40 Q50 30 60 30 Q72 30 72 41 Q72 50 61 53 L61 60', '#e5484d', 8) + mk('M61 70 L61 71', '#e5484d', 9) + '</svg>';
  ART.chain = '<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">' +
    mk('M12 30 L46 30 L46 58 L12 58 Z', '#2b2622', 6) + mk('M20 50 L28 40 L36 50', '#3b82f6', 5) +
    mk('M74 30 L108 30 L108 58 L74 58 Z', '#2b2622', 6) + mk('M82 41 L100 41 M82 49 L95 49', '#2b2622', 4) +
    mk('M50 44 L68 44 M62 38 L68 44 L62 50', '#e5484d', 5) +
    mk('M40 72 L80 72 L80 100 L40 100 Z', '#2b2622', 6) + mk('M50 92 Q60 78 70 92', '#1fa85c', 5) +
    mk('M90 62 Q96 80 84 86 M84 86 L92 88 M84 86 L86 78', '#e5484d', 5) + '</svg>';
  ART.ny = '<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">' +
    mk('M60 14 L60 104 M30 104 L90 104', '#2b2622', 6) +
    mk('M60 18 L36 50 L50 50 L28 78 L46 78 L22 102 L98 102 L74 78 L92 78 L70 50 L84 50 Z', '#1fa85c', 7) +
    mk('M45 62 L46 63 M72 70 L73 71 M56 86 L57 87 M64 40 L65 41', '#e5484d', 9) +
    mk('M60 6 L63 13 L70 13 L64 18 L66 25 L60 21 L54 25 L56 18 L50 13 L57 13 Z', '#f5a524', 4) + '</svg>';
  ART.pencil = '<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">' +
    mk('M14 50 L18 38 L44 12 L52 20 L26 46 Z', '#2b2622', 5) + mk('M40 16 L48 24', '#2b2622', 5) + mk('M14 50 L22 48', '#e5484d', 5) + '</svg>';
  ART.check = '<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">' + mk('M14 34 L27 46 L50 18', 'currentColor', 9) + '</svg>';
  ART.garland = '<svg class="ny-garland" viewBox="0 0 1920 70" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">' +
    '<path d="M0 10 Q160 52 320 14 Q480 52 640 14 Q800 52 960 14 Q1120 52 1280 14 Q1440 52 1600 14 Q1760 52 1920 10" fill="none" stroke="#2f5d3a" stroke-width="4"/>' +
    (function () {
      var out = '', c = ['#ff4f5e', '#ffd34a', '#3ccf7a', '#7fd8ff'], i;
      for (i = 0; i < 24; i++) {
        var x = 40 + i * 80, t = ((x % 320) / 320), y = 14 + 38 * 4 * t * (1 - t) * 0.92;
        out += '<circle cx="' + x + '" cy="' + (y + 12).toFixed(1) + '" r="9" fill="' + c[i % 4] + '"/>';
      }
      return out;
    })() + '</svg>';

  /* ========================================================== ink → SVG */
  /* A sheet keeps one <path> per stroke and appends segments as batches arrive. */
  var NS = 'http://www.w3.org/2000/svg';
  function Sheet(parent, cls) {
    this.box = el('div', 'sheet ' + (cls || ''), null, parent);
    this.svg = document.createElementNS(NS, 'svg');
    this.svg.setAttribute('viewBox', '0 0 1000 1000');
    this.svg.setAttribute('class', 'sheet-ink');
    this.box.appendChild(this.svg);
    this.paths = {};
    this.count = 0;
  }
  Sheet.prototype.clear = function () {
    while (this.svg.firstChild) { this.svg.removeChild(this.svg.firstChild); }
    this.paths = {}; this.count = 0;
  };
  Sheet.prototype.add = function (st) {
    var p = document.createElementNS(NS, 'path');
    p.setAttribute('d', Party.ink.path(st.p));
    p.setAttribute('fill', 'none');
    p.setAttribute('stroke', st.c === 'E' ? PAPER : st.c);
    p.setAttribute('stroke-width', String(st.w));
    p.setAttribute('stroke-linecap', 'round');
    p.setAttribute('stroke-linejoin', 'round');
    this.svg.appendChild(p);
    this.paths[st.id] = { el: p, n: Math.floor(st.p.length / 4) };
    this.count++;
  };
  Sheet.prototype.set = function (strokes) {
    this.clear();
    for (var i = 0; i < (strokes || []).length; i++) { this.add(strokes[i]); }
  };
  /* incremental: only the new points of a stroke become new "L" segments */
  Sheet.prototype.ops = function (ops) {
    for (var i = 0; i < ops.length; i++) {
      var op = ops[i], rec;
      if (op[0] === 'n') { this.add({ id: op[1], c: op[2], w: op[3], p: op[4] || '' }); }
      else if (op[0] === 'a' && (rec = this.paths[op[1]])) {
        var nums = Party.ink.decode(op[2]), d = '';
        for (var j = 0; j + 1 < nums.length; j += 2) { d += 'L' + nums[j] + ' ' + nums[j + 1]; }
        rec.el.setAttribute('d', rec.el.getAttribute('d') + d);
        rec.n += nums.length / 2;
      } else if (op[0] === 'u' && (rec = this.paths[op[1]])) {
        rec.el.parentNode.removeChild(rec.el); delete this.paths[op[1]]; this.count--;
      } else if (op[0] === 'x') { this.clear(); }
    }
  };
  function miniSheet(strokes, parent, cls) { var s = new Sheet(parent, cls || 'sheet--mini'); s.set(strokes); return s; }

  /* =================================================================== hub */
  var hub = { state: 'checking', room: null, code: '', joinUrl: '', link: '' };
  function phonesUsable() { return !!(hub.room && hub.code && hub.link !== 'offline'); }
  function notify() { var d = currentDef(); if (d && d.onHub) { d.onHub(); } }

  function hubCheck(done) {
    if (!window.Party) { hub.state = 'off'; notify(); if (done) { done(false); } return; }
    if (hub.state !== 'on') { hub.state = 'checking'; notify(); }
    Party.available(function (ok) {
      if (ok) { hub.state = 'on'; if (!hub.room) { openRoom(); } }
      else if (!hub.room) { hub.state = 'off'; }
      notify();
      if (done) { done(ok); }
    });
  }

  function openRoom() {
    hub.room = Party.host({ game: 'risovalka', title: 'Рисовалка' }, {
      onReady: function (info) {
        var was = hub.code;
        hub.joinUrl = info.joinUrl;
        hub.code = info.code;
        var saved = TV.store.get('game', null);
        if (saved && saved.code !== info.code) { TV.store.remove('game'); TV.store.remove('ink'); }
        if (G && was && was !== info.code) {
          /* the hub lost the room: players got new ids, the game cannot go on */
          dropGame();
          TV.home();
          TV.toast('Комната пересоздана — войдите заново по новому коду');
        }
        sent = {};
        changed();
      },
      onJoin: function (p) { joined(p); },
      onRejoin: function (p) { joined(p); },
      onLeave: function (p) { left(p); },
      onPlayers: function () { sent = {}; changed(); },
      onEvent: onPhoneEvent,
      onDraw: onDraw,
      onStatus: function (s) { hub.link = s; notify(); },
      onError: function () { /* onStatus tells the screens */ }
    });
  }

  function roomPlayers() {
    var out = [], list = hub.room ? hub.room.players() : [];
    for (var i = 0; i < list.length; i++) { if (!list[i].gone) { out.push(list[i]); } }
    return out;
  }
  function onlineSince(pid) {
    var p = hub.room && hub.room.player(pid);
    if (!p || p.gone) { return false; }
    if (p.online !== false) { return true; }
    return now() - (live.off[pid] || 0) < GRACE_MS;   /* blinked offline a moment ago: still waited for */
  }
  function isOnline(pid) { var p = hub.room && hub.room.player(pid); return !!(p && !p.gone && p.online !== false); }
  function nameOf(pid) {
    if (G && G.P[pid]) { return G.P[pid].name; }
    var p = hub.room && hub.room.player(pid);
    return p ? p.name : '?';
  }
  function colorOf(pid) {
    if (G && G.P[pid]) { return G.P[pid].color; }
    var list = roomPlayers();
    for (var i = 0; i < list.length; i++) { if (list[i].id === pid) { return COLORS[i % COLORS.length]; } }
    return '#999';
  }
  function hubLabel() {
    if (hub.state === 'checking') { return 'Ищем хаб…'; }
    if (!phonesUsable()) { return 'Хаб не отвечает'; }
    var n = 0, list = roomPlayers();
    for (var i = 0; i < list.length; i++) { if (list[i].online !== false) { n++; } }
    return n ? 'Телефонов: ' + n : 'Хаб на связи';
  }
  function hubChip() { var c = el('div', 'tv-chip hub-chip', hubLabel()); c.setAttribute('data-hubchip', ''); return c; }
  function paintHubChips(root) {
    var list = root.querySelectorAll('[data-hubchip]');
    for (var i = 0; i < list.length; i++) {
      list[i].textContent = hubLabel();
      list[i].className = 'tv-chip hub-chip' + (phonesUsable() ? '' : ' is-off');
    }
  }

  /* ================================================================== game */
  var G = null;              /* the running game (persisted in TV.store 'game') */
  var INK = {};              /* finished drawings by key (persisted in TV.store 'ink') */
  var live = { strokes: {}, rev: {}, vid: {}, stale: {}, active: {}, off: {}, buf: {}, sheet: null, cache: {} };
  var sent = {};             /* pid -> JSON of the last view sent */

  function resetLive() {
    live = { strokes: {}, rev: {}, vid: {}, stale: {}, active: {}, off: live.off || {}, buf: {}, sheet: null, cache: {} };
  }
  function save() { if (G) { TV.store.set('game', { code: hub.code, G: G }); } }
  function saveInk() { if (!TV.store.set('ink', INK)) { /* storage full: keep only this session's copy */ } }
  function savedGame() {
    var s = TV.store.get('game', null);
    return s && s.G && s.G.v === 1 && s.code && s.G.phase !== 'over' ? s : null;
  }
  function dropGame() {
    G = null; INK = {}; resetLive();
    TV.store.remove('game'); TV.store.remove('ink');
    sent = {};
  }
  function vid(part) { return G.nonce + '-' + part; }

  function joined(p) {
    delete live.off[p.id];
    if (G && !G.P[p.id] && G.phase === 'classic') {
      /* a late joiner plays from the next guess on */
      G.P[p.id] = { name: p.name, color: COLORS[G.seq.length % COLORS.length], score: 0 };
      G.seq.push(p.id);
      save();
    } else if (G && G.P[p.id]) { G.P[p.id].name = p.name; }
    changed();
  }
  function left(p) {
    live.off[p.id] = now();
    if (p.gone && G && G.P[p.id]) {
      G.P[p.id].gone = true;
      if (G.phase === 'classic') {
        var i = G.seq.indexOf(p.id);
        if (i >= 0) { G.seq.splice(i, 1); }
        if (G.turn && G.turn.artist === p.id && G.turn.phase !== 'reveal') { endTurn('gone'); }
      }
      save();
    }
    changed();
  }

  /* everything visible follows the state: views on phones and the current screen */
  var changeQueued = false;
  function changed() {
    if (changeQueued) { return; }
    changeQueued = true;
    setTimeout(function () {
      changeQueued = false;
      sync();
      var d = currentDef();
      if (d && d.paint) { d.paint(); }
      else if (d && d.onHub) { d.onHub(); }
    }, 0);
  }

  /* ------------------------------------------------------------ phone views */
  function header(extra) { return extra || 'Рисовалка'; }
  function scoreOf(pid) { return G && G.mode === 'classic' && G.P[pid] ? pts(G.P[pid].score) : undefined; }

  function viewFor(pid) {
    if (!G) {
      return { type: 'lobby', id: 'lobby', header: header(), title: 'Ты в игре!', text: 'Смотри на телевизор — скоро начнём рисовать' };
    }
    if (!G.P[pid]) {
      return { type: 'message', id: vid('wait'), header: header(), title: 'Партия уже идёт', text: 'Ты сыграешь в следующей — смотри на телевизор' };
    }
    if (G.phase === 'classic') { return classicView(pid); }
    if (G.phase === 'chain') { return chainView(pid); }
    if (G.phase === 'album') {
      return { type: 'message', id: vid('album'), header: header('Альбом'), icon: '★', title: 'Смотрим альбом!', text: 'Все цепочки — на экране телевизора' };
    }
    var place = placeOf(pid);
    return { type: 'message', id: vid('over'), header: header(), state: place === 1 ? 'good' : 'neutral', icon: place ? String(place) : '★',
      title: G.mode === 'classic' ? (place === 1 ? 'Первое место!' : place + '-е место') : 'Игра окончена', score: scoreOf(pid),
      text: G.mode === 'classic' ? pts(G.P[pid].score) : 'Спасибо за рисунки!' };
  }
  function placeOf(pid) {
    var list = ranking(), i;
    for (i = 0; i < list.length; i++) { if (list[i].id === pid) { return list[i].place; } }
    return 0;
  }

  function sync() {
    if (!hub.room || !hub.code) { return; }
    /* after a TV restart the phones keep their screens until «Продолжить игру» or a new game */
    if (!G && savedGame()) { return; }
    var list = roomPlayers();
    for (var i = 0; i < list.length; i++) {
      var pid = list[i].id, v = viewFor(pid);
      if (!v) { continue; }
      var s = v._key || JSON.stringify(v);
      delete v._key;
      if (sent[pid] === s) { continue; }
      sent[pid] = s;
      hub.room.send(pid, v);
    }
  }

  /* ============================================================ classic */
  function newNonce() { return 'r' + rid() + (now() % 100000).toString(36); }
  function wordList() { return R.pool(WORDS, G.set); }

  function startGame() {
    var list = roomPlayers(), i;
    G = {
      v: 1, nonce: newNonce(), mode: prefs.mode, festive: lobbyFestive(),
      set: lobbyFestive() ? 'ny' : prefs.set,
      cfg: { drawTime: prefs.drawTime, rounds: prefs.rounds, start: prefs.start, chainDraw: prefs.chainDraw, chainText: prefs.chainText },
      P: {}, seq: [], used: {}, gallery: [], phase: '', started: now()
    };
    for (i = 0; i < list.length; i++) {
      G.P[list[i].id] = { name: list[i].name, color: COLORS[i % COLORS.length], score: 0 };
      G.seq.push(list[i].id);
    }
    INK = {}; resetLive(); sent = {};
    stats.games++; saveStats();
    if (G.mode === 'classic') {
      G.phase = 'classic';
      G.turnNo = 0;
      G.turnsTotal = G.seq.length * G.cfg.rounds;
      startTurn();
      TV.go('play');
    } else {
      startChain();
      TV.go('chain');
    }
  }

  function startTurn() {
    var n = G.seq.length, artist = null, i, rng = TV.rng(G.nonce + ':' + G.turnNo);
    for (i = 0; i < n; i++) {
      var cand = G.seq[(G.turnNo + i) % n];
      if (isOnline(cand) || i === n - 1) { artist = cand; break; }
    }
    G.turn = {
      no: G.turnNo, artist: artist, phase: 'choose', choices: R.deal(wordList(), G.used, rng, 3),
      word: null, t0: now(), ends: now() + chooseSec() * 1000, open: [], guessed: {}, feed: [], artistPts: 0, tsec: {}, order: []
    };
    live.strokes[artist] = []; delete live.rev[artist]; live.stale[artist] = false;
    save();
    changed();
  }

  function chooseWord(idx) {
    var t = G.turn;
    if (!t || t.phase !== 'choose') { return; }
    t.word = t.choices[Math.max(0, Math.min(t.choices.length - 1, idx || 0))];
    G.used[R.norm(R.shown(t.word))] = true;
    t.phase = 'draw';
    t.t0 = now();
    t.ends = now() + drawSec() * 1000;
    t.order = R.hintOrder(t.word, TV.rng(G.nonce + ':h' + t.no));
    live.strokes[t.artist] = []; delete live.rev[t.artist];
    if (live.sheet) { live.sheet.clear(); }
    save();
    changed();
  }

  function guessers() {
    var out = [];
    for (var i = 0; i < G.seq.length; i++) { if (G.seq[i] !== G.turn.artist) { out.push(G.seq[i]); } }
    return out;
  }
  function waitingGuessers() {
    var g = guessers(), out = [];
    for (var i = 0; i < g.length; i++) { if (!G.turn.guessed[g[i]] && onlineSince(g[i])) { out.push(g[i]); } }
    return out;
  }

  function onGuess(pid, text, ms) {
    var t = G.turn;
    if (!t || t.phase !== 'draw' || pid === t.artist || t.guessed[pid] || !G.P[pid]) { return; }
    var verdict = R.judge(text, t.word);
    if (verdict === 'right') {
      var frac = Math.min(1, (now() - t.t0) / (drawSec() * 1000)), first = true, k;
      for (k in t.guessed) { if (t.guessed.hasOwnProperty(k)) { first = false; } }
      var p = R.guessPoints(frac, first);
      t.guessed[pid] = { pts: p, at: now() - t.t0, first: first };
      G.P[pid].score += p;
      t.feed.push({ pid: pid, kind: 'right', pts: p });
      stats.guessed++; saveStats();
      TV.sfx('good');
      if (!waitingGuessers().length) {
        /* everybody got it: a short beat so the TV shows the last name, then the reveal */
        t.ends = Math.min(t.ends, now() + 1500);
      }
    } else {
      t.feed.push({ pid: pid, kind: verdict, text: String(text).slice(0, 40) });
    }
    if (t.feed.length > 40) { t.feed.splice(0, t.feed.length - 40); }
    save();
    changed();
  }

  function revealHint() {
    var t = G && G.turn;
    if (!t || t.phase !== 'draw') { return false; }
    var n = R.letterCount(t.word);
    if (t.open.length >= Math.max(1, Math.floor(n / 2))) { return false; }
    t.open.push(t.order[t.open.length]);
    t.extraHints = (t.extraHints || 0) + 1;
    save(); changed();
    return true;
  }

  function endTurn(why) {
    var t = G && G.turn;
    if (!t || t.phase === 'reveal') { return; }
    if (t.phase === 'choose' && why === 'time') { chooseWord(0); return; }
    var g = 0, k;
    for (k in t.guessed) { if (t.guessed.hasOwnProperty(k)) { g++; } }
    if (t.word) {
      t.artistPts = R.artistPoints(g, guessers().length);
      if (G.P[t.artist]) { G.P[t.artist].score += t.artistPts; }
      keepDrawing(t.artist, 't' + t.no, function (key) {
        G.gallery.push({ key: key, word: R.shown(t.word), artist: t.artist, n: g });
        stats.drawings++; saveStats();
        save(); changed();
      });
    }
    t.phase = 'reveal';
    t.why = why;
    t.ends = now() + revealSec() * 1000;
    TV.sfx(g ? 'win' : 'bad');
    save();
    changed();
  }

  /* the finished drawing of a player: the live copy if it is complete, else the hub's */
  function keepDrawing(pid, key, done, viewId) {
    var strokes = live.strokes[pid] || [];
    var finish = function (list) {
      INK[key] = list || [];
      saveInk();
      if (done) { done(key); }
    };
    if (!live.stale[pid] && !live.buf[pid] && (!viewId || live.vid[pid] === viewId)) { finish(strokes.slice(0)); return; }
    fetchSketch(pid, viewId, function (list) { finish(list || strokes.slice(0)); });
  }
  function fetchSketch(pid, viewId, cb) {
    if (!hub.room) { cb(null); return; }
    hub.room.sketch(pid, function (err, res) {
      if (err || !res || !res.sketch) { cb(null); return; }
      if (viewId && res.sketch.view_id !== viewId) { cb(null); return; }
      cb(res.sketch.strokes);
    });
  }

  function nextTurn() {
    if (!G || !G.turn || G.turn.phase !== 'reveal') { return; }
    G.turnNo++;
    if (G.turnNo >= G.turnsTotal || G.seq.length < 2) { finishGame(); return; }
    startTurn();
  }

  function finishGame() {
    G.phase = 'over';
    var r = ranking();
    if (G.mode === 'classic' && r.length && r[0].score > 0 && (!stats.best || r[0].score > stats.best.score)) {
      stats.best = { score: r[0].score, name: r[0].name };
      saveStats();
    }
    TV.store.remove('game');
    changed();
    TV.replace('result');
  }

  function ranking() {
    var list = [], k;
    if (!G) { return list; }
    for (k in G.P) { if (G.P.hasOwnProperty(k)) { list.push({ id: k, name: G.P[k].name, color: G.P[k].color, score: G.P[k].score, gone: G.P[k].gone }); } }
    list.sort(function (a, b) { return b.score - a.score || (a.name < b.name ? -1 : 1); });
    var place = 0, last = null;
    for (var i = 0; i < list.length; i++) { if (list[i].score !== last) { place = i + 1; last = list[i].score; } list[i].place = place; }
    return list;
  }

  function classicView(pid) {
    var t = G.turn, hd = header('Ход ' + (t.no + 1) + ' из ' + G.turnsTotal), sc = scoreOf(pid);
    var artist = nameOf(t.artist);
    if (t.phase === 'choose') {
      if (pid === t.artist) {
        var opts = [];
        for (var i = 0; i < t.choices.length; i++) { opts.push({ id: i, text: R.shown(t.choices[i]) }); }
        return { type: 'choice', id: vid('c' + t.no + '-pick'), header: hd, score: sc, title: 'Твой ход!', text: 'Выбери, что будешь рисовать',
          options: opts, colors: 'auto', timer: { seconds: chooseSec() } };
      }
      return { type: 'message', id: vid('c' + t.no + '-wait'), header: hd, score: sc, icon: '✎', title: artist + ' выбирает слово', text: 'Приготовься угадывать!' };
    }
    if (t.phase === 'draw') {
      if (pid === t.artist) {
        return { type: 'draw', id: vid('c' + t.no + '-draw'), header: hd, score: sc, title: 'Нарисуй', word: R.shown(t.word),
          text: 'Без букв и цифр — только рисунок', paper: PAPER, timer: { seconds: drawSec() }, button: false, max_points: 6000 };
      }
      var got = t.guessed[pid];
      if (got) {
        return { type: 'message', id: vid('c' + t.no + '-ok'), header: hd, score: sc, state: 'good', title: 'Угадано! +' + got.pts,
          text: 'Это ' + quote(R.shown(t.word)) + '. Не подсказывай остальным!' };
      }
      if (!t.tsec[pid]) { t.tsec[pid] = Math.max(5, Math.round((t.ends - now()) / 1000)); }
      return { type: 'text', id: vid('c' + t.no + '-guess'), header: hd, score: sc, title: 'Угадай', text: 'Что рисует ' + artist + '?',
        placeholder: 'Твой вариант', max: 40, repeat: true, clear: true, button: 'Отправить', timer: { seconds: t.tsec[pid] } };
    }
    /* reveal */
    var mine = t.guessed[pid], word = t.word ? R.shown(t.word) : '';
    var text = pid === t.artist ? (t.artistPts ? 'Тебе +' + t.artistPts + ' за угаданный рисунок' : 'Никто не угадал — в следующий раз получится!') :
      (mine ? 'Угадано: +' + mine.pts : 'В этот раз не вышло');
    return { type: 'message', id: vid('c' + t.no + '-rev'), header: hd, score: sc, state: mine || (pid === t.artist && t.artistPts) ? 'good' : 'neutral',
      icon: '★', title: word ? 'Это было: ' + word : 'Ход пропущен', text: text };
  }

  /* ============================================================== chain */
  function startChain() {
    var order = G.seq.slice(0);
    var plan = R.chainPlan(order.length, G.cfg.start === 'random');
    var rng = TV.rng(G.nonce + ':chain'), items = [], c;
    var phrases = R.deal(R.pool(WORDS, G.set, true), {}, rng, order.length);
    for (c = 0; c < order.length; c++) {
      items.push(plan.random ? [{ by: null, kind: 'text', text: R.shown(phrases[c % phrases.length]), given: true }] : []);
    }
    G.phase = 'chain';
    G.ch = { plan: plan, order: order, items: items, step: plan.first, ends: 0, done: {}, collecting: false };
    startStep();
  }

  function stepSeconds(step) { return R.kindAt(step) === 'draw' ? secs('chainDraw', G.cfg.chainDraw) : secs('chainText', G.cfg.chainText); }
  function startStep() {
    var ch = G.ch;
    ch.done = {}; ch.collecting = false; ch.answers = {};
    ch.t0 = now();
    ch.ends = now() + stepSeconds(ch.step) * 1000;
    live.strokes = {}; live.rev = {}; live.stale = {}; live.active = {}; live.cache = {}; live.buf = {};
    save();
    changed();
  }

  function chainItemFor(pos) {
    var ch = G.ch, c = R.chainOf(ch.plan, pos, ch.step), list = ch.items[c];
    return { chain: c, prev: list.length ? list[list.length - 1] : null };
  }

  function chainView(pid) {
    var ch = G.ch, pos = ch.order.indexOf(pid), s = ch.step, kind = R.kindAt(s);
    var hd = header('Шаг ' + (s - ch.plan.first + 1) + ' из ' + ch.plan.len);
    if (pos < 0) { return { type: 'message', id: vid('watch'), header: hd, title: 'Партия уже идёт', text: 'Ты сыграешь в следующей' }; }
    if (ch.done[pid] || ch.collecting) {
      return { type: 'message', id: vid('s' + s + '-ok'), header: hd, state: 'good', title: ch.done[pid] ? 'Принято!' : 'Время вышло',
        text: 'Ждём остальных — смотри на телевизор' };
    }
    var cached = live.cache[pid];
    if (cached && cached.step === s) { return cached.view(); }
    var it = chainItemFor(pos), v;
    var id = vid('s' + s + '-' + (kind === 'draw' ? 'd' : 't'));
    if (s === 0) {
      v = { type: 'text', id: id, header: hd, title: 'Придумай фразу', text: 'Её нарисует следующий игрок. Чем смешнее, тем лучше!',
        placeholder: 'Например: кот в шляпе', max: 60, button: 'Готово', timer: { seconds: stepSeconds(0) } };
    } else if (kind === 'draw') {
      var phrase = it.prev && it.prev.text ? it.prev.text : '';
      v = { type: 'draw', id: id, header: hd, title: 'Нарисуй', word: phrase || 'Что угодно — фраза потерялась',
        paper: PAPER, timer: { seconds: stepSeconds(1) }, max_points: 4000, button: 'Готово' };
    } else {
      var strokes = it.prev && it.prev.key ? (INK[it.prev.key] || []) : [];
      v = { type: 'text', id: id, header: hd, title: 'Что здесь нарисовано?', text: strokes.length ? 'Опиши рисунок одной фразой' : 'Рисунок пустой — придумай свою фразу',
        drawing: { strokes: strokes, paper: PAPER }, placeholder: 'Что это?', max: 60, button: 'Готово', timer: { seconds: stepSeconds(0) } };
    }
    /* views with a drawing are big: build the JSON once per step */
    var json = JSON.stringify(v);
    live.cache[pid] = { step: s, view: function () { var copy = JSON.parse(json); copy._key = json; return copy; } };
    v._key = json;
    return v;
  }

  function chainExpected() {
    var out = [];
    for (var i = 0; i < G.ch.order.length; i++) {
      var pid = G.ch.order[i];
      if (!G.ch.done[pid] && onlineSince(pid) && !(G.P[pid] && G.P[pid].gone)) { out.push(pid); }
    }
    return out;
  }

  function chainAnswer(pid, ev) {
    var ch = G.ch;
    if (!ch || ch.collecting || ch.done[pid]) { return; }
    var pos = ch.order.indexOf(pid), kind = R.kindAt(ch.step);
    if (pos < 0 || ev.view_id !== vid('s' + ch.step + '-' + (kind === 'draw' ? 'd' : 't')) || ev.type !== 'submit') { return; }
    if (kind === 'draw') {
      var strokes = ev.value && ev.value.strokes instanceof Array ? ev.value.strokes : [];
      ch.answers[pid] = { strokes: strokes };
      live.strokes[pid] = strokes.slice(0); live.stale[pid] = false; live.vid[pid] = ev.view_id;
    } else {
      ch.answers[pid] = { text: String(ev.value || '').slice(0, 60) };
    }
    ch.done[pid] = true;
    TV.sfx('tick');
    if (!chainExpected().length) { ch.ends = Math.min(ch.ends, now() + 600); }
    save();
    changed();
  }

  function endStep() {
    var ch = G.ch;
    if (!ch || ch.collecting) { return; }
    ch.collecting = true;
    changed();
    var kind = R.kindAt(ch.step), waits = 0, finished = false, i;
    var viewId = vid('s' + ch.step + '-' + (kind === 'draw' ? 'd' : 't'));
    var finish = function () {
      if (finished) { return; }
      finished = true;
      for (var pos = 0; pos < ch.order.length; pos++) {
        var pid = ch.order[pos], c = R.chainOf(ch.plan, pos, ch.step), a = ch.answers[pid], item;
        if (kind === 'draw') {
          var key = 's' + ch.step + 'c' + c;
          INK[key] = a && a.strokes ? a.strokes : (live.strokes[pid] || []);
          item = { by: pid, kind: 'draw', key: key, late: !a || !!a.late };
          if (INK[key].length) { stats.drawings++; }
        } else {
          item = { by: pid, kind: 'text', text: a ? a.text : '', late: !a };
        }
        ch.items[c].push(item);
      }
      saveInk(); saveStats();
      if (ch.step >= ch.plan.last) {
        G.phase = 'album';
        G.album = { chain: 0, item: 0 };
        save(); changed();
        TV.replace('album');
        return;
      }
      ch.step++;
      startStep();
    };
    if (kind === 'draw') {
      /* drawings not handed in: the hub has what was drawn so far */
      for (i = 0; i < ch.order.length; i++) {
        (function (pid) {
          if (ch.answers[pid]) { return; }
          if (!live.stale[pid] && !live.buf[pid] && live.vid[pid] === viewId) { ch.answers[pid] = { strokes: (live.strokes[pid] || []).slice(0), late: true }; return; }
          waits++;
          fetchSketch(pid, viewId, function (list) {
            if (list && !ch.answers[pid]) { ch.answers[pid] = { strokes: list, late: true }; }
            if (--waits === 0) { finish(); }
          });
        })(ch.order[i]);
      }
    }
    if (!waits) { finish(); } else { setTimeout(finish, 4000); }
  }

  /* =========================================================== phone input */
  function onPhoneEvent(p, ev) {
    if (!G) { return; }
    if (G.phase === 'classic' && G.turn) {
      var t = G.turn;
      if (t.phase === 'choose' && p.id === t.artist && ev.view_id === vid('c' + t.no + '-pick')) { chooseWord(+ev.value); }
      else if (t.phase === 'draw' && ev.view_id === vid('c' + t.no + '-guess') && ev.type === 'submit') { onGuess(p.id, ev.value, ev.ms); }
    } else if (G.phase === 'chain') {
      chainAnswer(p.id, ev);
    }
  }

  /* live strokes: applied in order of `rev`; a gap (TV reload, lost stream) -> the whole drawing from the hub,
     while batches arriving meanwhile wait in a buffer */
  function artistSheet(pid, viewId) {
    return G && G.phase === 'classic' && G.turn && G.turn.artist === pid && G.turn.phase === 'draw' &&
      viewId === vid('c' + G.turn.no + '-draw') && live.sheet ? live.sheet : null;
  }
  function applyDraw(pid, ev) {
    if (!live.strokes[pid]) { live.strokes[pid] = []; }
    Party.ink.apply(live.strokes[pid], ev.value.ops);
    live.rev[pid] = ev.value.rev;
    var sh = artistSheet(pid, ev.view_id);
    if (sh) { sh.ops(ev.value.ops); }
  }
  function resyncDraw(pid, viewId, ev) {
    if (!hub.room) { live.stale[pid] = true; return; }
    live.buf[pid] = ev ? [ev] : [];
    hub.room.sketch(pid, function (err, res) {
      var buf = live.buf[pid] || [], i;
      live.buf[pid] = null;
      if (err || !res || !res.sketch || res.sketch.view_id !== viewId || live.vid[pid] !== viewId) { live.stale[pid] = true; return; }
      live.strokes[pid] = res.sketch.strokes.slice(0);
      live.rev[pid] = res.sketch.rev;
      live.stale[pid] = false;
      var sh = artistSheet(pid, viewId);
      if (sh) { sh.set(live.strokes[pid]); }
      for (i = 0; i < buf.length; i++) {
        var e = buf[i];
        if (e.view_id !== viewId || e.value.rev <= live.rev[pid]) { continue; }
        if (e.value.rev === live.rev[pid] + 1) { applyDraw(pid, e); } else { live.stale[pid] = true; }
      }
    });
  }
  function onDraw(p, ev) {
    if (!G) { return; }
    var pid = p.id, ops = ev.value && ev.value.ops, rev = ev.value && ev.value.rev;
    if (!(ops instanceof Array) || typeof rev !== 'number') { return; }
    live.active[pid] = now();
    if (live.vid[pid] !== ev.view_id) {
      live.vid[pid] = ev.view_id; live.strokes[pid] = []; delete live.rev[pid]; live.stale[pid] = false; live.buf[pid] = null;
    }
    if (live.buf[pid]) { live.buf[pid].push(ev); return; }
    var have = live.rev[pid];
    if (have !== undefined && rev <= have) { return; }
    if (have === undefined ? rev !== 1 : rev !== have + 1) { resyncDraw(pid, ev.view_id, ev); return; }
    applyDraw(pid, ev);
  }

  /* ================================================================ ticking */
  function tick() {
    if (!G) { return; }
    if (G.phase === 'classic' && G.turn) {
      var t = G.turn;
      if (t.phase === 'draw') {
        var frac = (now() - t.t0) / (drawSec() * 1000), due = R.hintsDue(t.word, frac) + (t.extraHints || 0);
        if (t.open.length < due && t.open.length < t.order.length) { t.open.push(t.order[t.open.length]); save(); changed(); }
        if (!waitingGuessers().length && guessers().length && now() < t.ends - 1500) { t.ends = now() + 1500; }
      }
      if (now() >= t.ends) {
        if (t.phase === 'reveal') { nextTurn(); } else { endTurn('time'); }
      }
    } else if (G.phase === 'chain' && G.ch && !G.ch.collecting) {
      var ch = G.ch, grace = R.kindAt(ch.step) === 'draw' ? 3500 : 1500;
      if (now() >= ch.ends + (chainExpected().length ? grace : 0)) { endStep(); }
    }
  }

  /* ============================================================== screens */

  /* ---------------------------------------------------------------- home */
  screen('home', {
    render: function (root) {
      var self = this;
      self.root = root;
      var right = el('div', 'tv-row');
      right.appendChild(hubChip());
      var ui = TV.layout(root, { right: right, hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'открыть'], ['Назад', 'выход']] });
      var home = el('div', 'home', null, ui.body);
      var left = el('div', 'home-left', null, home);
      var page = el('div', 'paper home-page', null, left);
      art('home-art', ART.hero, page);
      var h = el('h1', 'home-title', 'Рисовалка', left);
      art('home-pencil', ART.pencil, h);
      el('p', 'tv-lead home-lead', 'Рисуешь на телефоне — все угадывают на телевизоре', left);
      var links = el('div', 'home-links', null, left);
      links.appendChild(TV.button('Как играть', function () { TV.go('how'); }, '', { id: 'how' }));
      links.appendChild(TV.button('Настройки', function () { TV.go('prefs'); }, '', { id: 'prefs' }));

      var saved = savedGame(), ny = nyVisible();
      self.ny = ny;
      var col = el('div', 'home-right' + (ny ? ' has-ny' : '') + (saved ? ' has-resume' : ''), null, home);
      self.warn = el('div', 'home-warn', null, col);
      if (saved) {
        var res = el('div', 'resume', [el('div', 'resume-title', 'Продолжить игру'), el('div', 'resume-sub', resumeLine(saved.G))], col);
        focusable(res, 'resume', true);
        res.addEventListener('click', function () { resume(); });
      }
      if (ny) { col.appendChild(nyTile(!saved && prefs.festive)); }
      col.appendChild(modeTile('classic', !saved && !(ny && prefs.festive) && prefs.mode === 'classic'));
      col.appendChild(modeTile('chain', !saved && !(ny && prefs.festive) && prefs.mode === 'chain'));
      self.paint();
    },
    paint: function () {
      paintHubChips(this.root);
      TV.clear(this.warn);
      var on = hub.state === 'off' || (hub.state !== 'checking' && !phonesUsable());
      this.warn.className = 'home-warn' + (on ? ' is-on' : '');
      if (on) {
        el('b', '', 'Нужны телефоны. ', this.warn);
        this.warn.appendChild(document.createTextNode('Хаб ' + Party.url().replace(/^https?:\/\//, '') + ' не отвечает — проверьте, что он запущен.'));
      }
    },
    onShow: function () { if (nyVisible() !== this.ny || !!savedGame() !== !!this.root.querySelector('.resume')) { TV.refresh(); return; } this.paint(); },
    onHub: function () { this.paint(); }
  });

  function resumeLine(g) {
    var names = [], i;
    for (i = 0; i < g.seq.length && i < 4; i++) { names.push(g.P[g.seq[i]].name); }
    return MODES[g.mode].title + ' · ' + names.join(', ') + (g.seq.length > 4 ? ' и ещё ' + (g.seq.length - 4) : '');
  }
  function modeTile(m, autofocus) {
    var d = MODES[m];
    var t = el('div', 'mode-tile', [art('mode-mark', m === 'classic' ? ART.classic : ART.chain), el('div', 'mode-text', [el('div', 'mode-title', d.title), el('div', 'mode-sub', d.sub)])]);
    focusable(t, 'mode-' + m, autofocus);
    t.addEventListener('click', function () { openLobby(m, false); });
    return t;
  }
  function nyTile(autofocus) {
    var t = el('div', 'mode-tile mode-tile--ny');
    var snow = el('div', 'ny-tile-snow', null, t);
    snow.innerHTML = snowHtml(14, 'ny-tflake', true);
    art('mode-mark mode-mark--ny', ART.ny, t);
    el('div', 'mode-text', [el('div', 'mode-title', 'Новогодняя рисовалка'), el('div', 'mode-sub', 'Праздничные слова и фразы — сюрприз')], t);
    focusable(t, 'mode-ny', autofocus);
    t.addEventListener('click', function () { openLobby(null, true); });
    return t;
  }

  function needHub(then, tries) {
    if (phonesUsable()) { then(); return; }
    tries = tries || 0;
    if (tries < 12 && window.Party && (hub.state === 'checking' || (hub.room && !hub.code) || hub.link === 'reconnecting')) {
      /* still connecting (e.g. right after the TV app started): wait a moment instead of complaining */
      if (tries === 0) { TV.toast('Подключаемся к хабу…'); }
      setTimeout(function () { needHub(then, tries + 1); }, 400);
      return;
    }
    TV.dialog({ title: 'Нужны телефоны', text: 'Рисуют и угадывают на телефонах. Хаб ' + Party.url().replace(/^https?:\/\//, '') +
      ' не отвечает — проверьте, что он запущен и телевизор в той же сети.',
      buttons: [{ label: 'Проверить ещё раз', primary: true, onPick: function () { hubCheck(function (ok) { TV.toast(ok ? 'Хаб на связи' : 'Хаб не отвечает'); }); } },
        { label: 'Закрыть' }] });
  }

  function openLobby(mode, festive) {
    needHub(function () {
      var go = function () {
        prefs.festive = !!festive;
        if (mode) { prefs.mode = mode; }
        savePrefs();
        dropGame();
        changed();
        TV.go('lobby');
      };
      if (savedGame()) {
        TV.dialog({ title: 'Начать заново?', text: 'Незаконченная игра будет закрыта.',
          buttons: [{ label: 'Отмена', primary: true }, { label: 'Новая игра', onPick: go }] });
      } else { go(); }
    });
  }

  function resume() {
    var s = savedGame();
    if (!s) { TV.refresh(); return; }
    needHub(function () {
      if (hub.code && s.code !== hub.code) {
        dropGame();
        TV.dialog({ title: 'Комната закрылась', text: 'Хаб создал новую комнату — игрокам нужно войти заново. Начните новую игру.',
          buttons: [{ label: 'Понятно', primary: true, onPick: function () { TV.refresh(); } }] });
        return;
      }
      G = s.G; INK = TV.store.get('ink', null) || {}; resetLive(); sent = {};
      prefs.festive = !!G.festive;
      var list = roomPlayers(), i;
      for (i = 0; i < list.length; i++) { if (!G.P[list[i].id]) { joined(list[i]); } }
      if (G.phase === 'classic') {
        var t = G.turn;
        if (t && t.phase === 'draw') {
          /* pick up the drawing in progress from the hub */
          live.vid[t.artist] = vid('c' + t.no + '-draw');
          resyncDraw(t.artist, live.vid[t.artist], null);
        }
        TV.go('play');
      } else if (G.phase === 'chain') {
        if (G.ch.collecting) { G.ch.collecting = false; }
        TV.go('chain');
      } else if (G.phase === 'album') { TV.go('album'); }
      changed();
    });
  }

  /* ----------------------------------------------------------------- how */
  screen('how', {
    render: function (root) {
      var ui = TV.layout(root, { sub: 'Как играть', hints: [['OK', 'понятно'], ['Назад', 'меню']] });
      var wrap = el('div', 'how', null, ui.body);
      var steps = [
        ['1', 'Подключите телефоны', 'Наведите камеру на QR-код и впишите имя. Играют от 2 до 12 человек.'],
        ['2', 'Угадай рисунок', 'Художник рисует слово пальцем на телефоне — рисунок сразу виден на телевизоре. Остальные пишут догадки.'],
        ['3', 'Очки за скорость', 'Кто раньше угадал, тому больше очков. Художнику — за каждого угадавшего. Со временем открываются буквы.'],
        ['4', 'Испорченный телефон', 'Фразу рисуют, рисунок подписывают, подпись снова рисуют… В конце смотрим, что вышло.']
      ];
      for (var i = 0; i < steps.length; i++) {
        el('div', 'paper how-step', [el('div', 'how-num', steps[i][0]), el('div', 'how-title', steps[i][1]), el('p', 'how-text', steps[i][2])], wrap);
      }
      var more = el('div', 'how-more', null, ui.body);
      el('p', 'how-note', 'Писать слово буквами на рисунке нельзя — только рисовать! Опечатки в догадках прощаются, буква «ё» не важна.', more);
      more.appendChild(TV.button('Понятно', function () { TV.back(); }, 'tv-btn--primary', { autofocus: true, id: 'ok' }));
    }
  });

  /* --------------------------------------------------------------- prefs */
  screen('prefs', {
    render: function (root) {
      var self = this;
      self.root = root;
      var ui = TV.layout(root, { sub: 'Настройки', hints: [['▲ ▼', 'выбор'], ['OK', 'изменить'], ['Назад', 'меню']] });
      var box = el('div', 'prefs', null, ui.body);
      var list = el('div', 'prefs-list', null, box);
      function row(label, note, id, fn, autofocus) {
        var b = el('div', 'tv-btn tv-btn--wide tv-btn--left', [label, el('span', 'tv-btn-note', note)], list);
        focusable(b, id, autofocus);
        b.addEventListener('click', function () { fn(b); });
        return b;
      }
      row('Звук', TV.sound() ? 'включён' : 'выключен', 'sound', function (b) {
        var on = TV.sound(!TV.sound());
        b.querySelector('.tv-btn-note').textContent = on ? 'включён' : 'выключен';
        if (on) { TV.sfx('good'); }
      }, true);
      self.hubBtn = row('Телефоны', '', 'hub', function () { hubCheck(function (ok) { TV.toast(ok ? 'Хаб на связи' : 'Хаб не отвечает'); }); });
      row('Новогодний режим', NY_MODES[nyMode()], 'nymode', function (b) {
        var m = NY_NEXT[nyMode()];
        TV.store.set('nymode', m);
        b.querySelector('.tv-btn-note').textContent = NY_MODES[m];
        TV.toast(m === 'auto' ? 'Сам появится с 1 декабря по 15 января' : (m === 'on' ? 'Новогодняя рисовалка — на главном экране' : 'Новогодний режим спрятан'));
      });
      row('Снег', snowOn() ? 'идёт' : 'выключен', 'snow', function (b) {
        var on = !snowOn();
        TV.store.set('snow', on);
        b.querySelector('.tv-btn-note').textContent = on ? 'идёт' : 'выключен';
      });
      row('Статистика', 'сбросить', 'reset', function () {
        TV.dialog({ title: 'Сбросить статистику?', text: 'Счётчики игр, рисунков и рекорд обнулятся.',
          buttons: [{ label: 'Отмена', primary: true }, { label: 'Сбросить', onPick: function () { TV.store.remove('stats'); stats = loadStats(); TV.refresh(); } }] });
      });
      var side = el('div', 'prefs-side', null, box);
      el('div', 'tv-eyebrow', 'Статистика', side);
      var st = el('div', 'tv-stats', null, side);
      function stat(v, l) { el('div', 'tv-stat', [el('div', 'tv-stat-value', v), el('div', 'tv-stat-label', l)], st); }
      stat(String(stats.games), R.plural(stats.games, 'игра', 'игры', 'игр'));
      stat(String(stats.drawings), R.plural(stats.drawings, 'рисунок', 'рисунка', 'рисунков'));
      stat(stats.best ? String(stats.best.score) : '—', 'рекорд' + (stats.best ? ' · ' + stats.best.name : ''));
      self.info = el('div', 'prefs-info', null, side);
      self.paint();
    },
    paint: function () {
      this.hubBtn.querySelector('.tv-btn-note').textContent = hub.state === 'checking' ? 'проверяем…' : (phonesUsable() ? 'хаб на связи · проверить' : 'хаб не отвечает · проверить');
      TV.clear(this.info);
      el('div', '', 'Слов: ' + (WORDS.base.length + WORDS.kids.length) + ' обычных и детских, ' + (WORDS.phrases.length + WORDS.kidsPhrases.length) + ' фраз для «Испорченного телефона».', this.info);
      el('div', '', 'Новогодний режим «авто»: с 1 декабря по 15 января.', this.info);
      el('div', 'nowrap', 'Хаб: ' + Party.url().replace(/^https?:\/\//, '') + (hub.code ? ' · комната ' + hub.code : ''), this.info);
    },
    onHub: function () { this.paint(); }
  });

  /* --------------------------------------------------------------- lobby */
  var SET_ORDER = ['base', 'kids', 'mix'];
  screen('lobby', {
    render: function (root) {
      var self = this;
      self.root = root;
      var right = el('div', 'tv-row');
      right.appendChild(hubChip());
      var ui = TV.layout(root, { sub: 'Сбор игроков', right: right,
        hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'изменить'], ['OK на игроке', 'убрать'], ['Назад', 'выйти']] });
      var wrap = el('div', 'lobby', null, ui.body);
      var join = el('div', 'join-card', null, wrap);
      self.qr = el('div', 'join-qr', null, join);
      el('div', 'join-label', 'Код комнаты', join);
      self.code = el('div', 'join-code', '····', join);
      self.url = el('div', 'join-url', '', join);
      var main = el('div', 'lobby-main', null, wrap);
      var top = el('div', 'lobby-top', null, main);
      self.count = el('div', 'lobby-count', 'Игроки', top);
      self.need = el('div', 'lobby-need', '', top);
      self.players = el('div', 'lobby-players', null, main);
      var grid = el('div', 'lobby-opts', null, main);
      self.opts = {};
      function opt(id, label) {
        var b = el('div', 'tv-btn tv-btn--wide tv-btn--left opt', [label, el('span', 'tv-btn-note', '')], grid);
        focusable(b, id);
        b.addEventListener('click', function () { self.change(id); });
        self.opts[id] = b;
        return b;
      }
      opt('mode', 'Режим');
      opt('set', 'Слова');
      opt('time', 'Время на рисунок');
      opt('more', 'Кругов');
      self.start = el('div', 'tv-btn tv-btn--primary start-btn', 'Начать игру', grid);
      focusable(self.start, 'start', true);
      self.start.addEventListener('click', function () { self.go(); });
      self.lastQr = '';
      self.paint();
    },
    change: function (id) {
      var festive = lobbyFestive();
      if (id === 'mode') { prefs.mode = prefs.mode === 'classic' ? 'chain' : 'classic'; }
      else if (id === 'set') {
        if (prefs.mode === 'chain') { prefs.start = prefs.start === 'own' ? 'random' : 'own'; }
        else if (festive) { TV.toast('В новогодней игре — праздничные слова'); return; }
        else { prefs.set = SET_ORDER[(SET_ORDER.indexOf(prefs.set) + 1) % SET_ORDER.length]; }
      } else if (id === 'time') {
        if (prefs.mode === 'chain') { prefs.chainDraw = CHAIN_DRAW[(CHAIN_DRAW.indexOf(prefs.chainDraw) + 1) % CHAIN_DRAW.length]; }
        else { prefs.drawTime = GUESS_TIMES[(GUESS_TIMES.indexOf(prefs.drawTime) + 1) % GUESS_TIMES.length]; }
      } else if (id === 'more') {
        if (prefs.mode === 'chain') { prefs.chainText = CHAIN_TEXT[(CHAIN_TEXT.indexOf(prefs.chainText) + 1) % CHAIN_TEXT.length]; }
        else { prefs.rounds = prefs.rounds % 3 + 1; }
      }
      savePrefs();
      this.paint();
    },
    go: function () {
      var n = roomPlayers().length, min = MODES[prefs.mode].min;
      if (!phonesUsable()) { needHub(function () {}); return; }
      if (n < min) { TV.toast('Нужно хотя бы ' + min + ' ' + R.plural(min, 'игрок', 'игрока', 'игроков')); TV.sfx('bad'); return; }
      startGame();
    },
    paint: function () {
      var self = this, festive = lobbyFestive(), chain = prefs.mode === 'chain';
      paintHubChips(self.root);
      if (hub.joinUrl && self.lastQr !== hub.joinUrl) {
        self.lastQr = hub.joinUrl;
        TV.clear(self.qr);
        self.qr.appendChild(Party.qr(hub.joinUrl, 330));
      }
      self.code.textContent = hub.code || '····';
      self.url.textContent = hub.joinUrl ? 'или открой ' + hub.joinUrl.replace(/^https?:\/\//, '').replace(/\/\?r=.*$/, '') : 'Подключаемся к хабу…';
      var list = roomPlayers();
      self.count.textContent = 'Игроки · ' + list.length;
      var min = MODES[prefs.mode].min;
      self.need.textContent = list.length < min ? 'Нужно хотя бы ' + min + ' — подключайтесь!' : (chain ? 'Чем больше игроков, тем длиннее цепочки' : 'Можно начинать, когда все в сборе');
      /* player chips: rebuild only when the list changes, keep focus */
      var sig = JSON.stringify(list.map ? list.map(function (p) { return p.id + p.name + p.online; }) : []);
      if (sig !== self.sig) {
        self.sig = sig;
        var focusedId = TV.focused() ? TV.focused().getAttribute('data-id') : null;
        TV.clear(self.players);
        if (!list.length) { el('div', 'lobby-empty', 'Пока никого. Сканируйте QR-код камерой телефона', self.players); }
        for (var i = 0; i < list.length; i++) {
          (function (p, idx) {
            var chip = el('div', 'pchip' + (p.online === false ? ' is-off' : ''), [el('span', 'pchip-dot'), el('span', 'pchip-name', p.name)], self.players);
            chip.firstChild.style.background = COLORS[idx % COLORS.length];
            focusable(chip, 'p-' + p.id);
            chip.addEventListener('click', function () {
              TV.dialog({ title: 'Убрать ' + p.name + '?', text: 'Телефон вернётся на экран входа.',
                buttons: [{ label: 'Оставить', primary: true }, { label: 'Убрать', onPick: function () { hub.room.kick(p.id); } }] });
            });
          })(list[i], i);
        }
        if (focusedId && focusedId.indexOf('p-') === 0 && !TV.focus('[data-id="' + focusedId + '"]', true)) { TV.focus(self.start, true); }
      }
      function note(id, label, value) {
        var b = self.opts[id];
        b.firstChild.textContent = label;
        b.querySelector('.tv-btn-note').textContent = value;
      }
      note('mode', 'Режим', MODES[prefs.mode].title);
      if (chain) {
        note('set', 'Начало', prefs.start === 'own' ? 'свои фразы' : (festive ? 'праздничные фразы' : 'случайные фразы'));
        note('time', 'Время на рисунок', prefs.chainDraw + ' с');
        note('more', 'Время на подпись', prefs.chainText + ' с');
      } else {
        note('set', 'Слова', festive ? 'праздничные' : R.SETS[prefs.set].title.toLowerCase());
        note('time', 'Время на рисунок', prefs.drawTime + ' с');
        note('more', 'Кругов', String(prefs.rounds));
      }
      if (list.length < min) { self.start.classList.add('is-dim'); } else { self.start.classList.remove('is-dim'); }
    },
    onHub: function () { this.paint(); },
    onShow: function () { this.paint(); }
  });

  /* ------------------------------------------------------------ game: back */
  function askLeave() {
    var classic = G && G.phase === 'classic';
    var buttons = [{ label: 'Продолжить', primary: true }];
    if (classic && G.turn && G.turn.phase !== 'reveal') { buttons.push({ label: 'Пропустить ход', onPick: function () { endTurn('skip'); } }); }
    buttons.push({ label: classic ? 'Закончить и подвести итоги' : 'Закончить игру', onPick: function () {
      if (classic) { finishGame(); } else { dropGame(); changed(); TV.home(); }
    } });
    TV.dialog({ title: 'Пауза', text: 'Телефоны продолжают игру, пока открыто это окно.', buttons: buttons });
  }

  /* ---------------------------------------------------------------- play */
  screen('play', {
    render: function (root) {
      var self = this;
      self.root = root;
      var right = el('div', 'tv-row');
      self.turnChip = el('div', 'tv-chip', '', right);
      right.appendChild(hubChip());
      var ui = TV.layout(root, { sub: 'Угадай рисунок', right: right,
        hints: [['◀ ▶', 'выбор'], ['OK', 'нажать'], ['Назад', 'пауза']] });
      var wrap = el('div', 'play', null, ui.body);
      var left = el('div', 'play-left', null, wrap);
      var book = el('div', 'book', null, left);
      el('div', 'book-rings', null, book);
      live.sheet = new Sheet(book, 'sheet--big');
      self.overlay = el('div', 'sheet-overlay', null, live.sheet.box);
      var side = el('div', 'play-side', null, wrap);
      self.who = el('div', 'artist', null, side);
      self.timer = el('div', 'clock', null, side);
      self.mask = el('div', 'mask', null, side);
      self.feed = el('div', 'feed', null, side);
      self.board = el('div', 'board', null, side);
      var ctl = el('div', 'play-ctl', null, side);
      self.hintBtn = TV.button('Подсказка', function () { if (!revealHint()) { TV.toast('Подсказок хватит'); } }, 'tv-btn--small', { id: 'hint', autofocus: true });
      self.skipBtn = TV.button('Пропустить ход', function () {
        if (G.turn.phase === 'reveal') { nextTurn(); return; }
        TV.dialog({ title: 'Пропустить ход?', text: 'За этот рисунок никто не получит очков.',
          buttons: [{ label: 'Рисовать дальше', primary: true }, { label: 'Пропустить', onPick: function () { endTurn('skip'); } }] });
      }, 'tv-btn--small', { id: 'skip' });
      ctl.appendChild(self.hintBtn); ctl.appendChild(self.skipBtn);
      var t = G && G.turn;
      if (t && live.strokes[t.artist] && t.phase !== 'choose') { live.sheet.set(live.strokes[t.artist]); }
      self.shownTurn = t ? t.no + ':' + t.phase : '';
      self.paint();
    },
    onKey: function (key) {
      if (key === TV.KEY.BACK) { askLeave(); return true; }
      if (key === TV.KEY.OK && G && G.turn && G.turn.phase === 'reveal' && TV.focused() === this.skipBtn) { nextTurn(); return true; }
      return false;
    },
    onShow: function () { var self = this; TV.every(250, function () { tick(); self.clock(); }); this.paint(); },
    clock: function () {
      var t = G && G.turn;
      if (!t || !this.timer) { return; }
      var left = Math.max(0, Math.ceil((t.ends - now()) / 1000));
      var total = t.phase === 'choose' ? chooseSec() : t.phase === 'draw' ? drawSec() : revealSec();
      if (this.timerNum) {
        this.timerNum.textContent = String(left);
        this.timerBar.style.setProperty('--p', String(Math.max(0, Math.min(1, (t.ends - now()) / (total * 1000)))));
        this.timer.className = 'clock' + (t.phase === 'draw' && left <= 10 ? ' is-urgent' : '') + (t.phase === 'reveal' ? ' is-reveal' : '');
      }
    },
    paint: function () {
      var self = this, t = G && G.turn;
      if (!t || !self.root) { return; }
      paintHubChips(self.root);
      self.turnChip.innerHTML = '';
      self.turnChip.appendChild(document.createTextNode('Ход '));
      el('b', '', (t.no + 1) + ' / ' + G.turnsTotal, self.turnChip);
      var key = t.no + ':' + t.phase;
      if (key !== self.shownTurn) {
        if (t.phase === 'choose' || (t.phase === 'draw' && self.shownTurn.split(':')[1] === 'choose')) { live.sheet.clear(); }
        if (t.phase === 'draw' && live.strokes[t.artist]) { live.sheet.set(live.strokes[t.artist]); }
        if (t.phase === 'reveal' && G.gallery.length && G.gallery[G.gallery.length - 1].key === 't' + t.no) { live.sheet.set(INK['t' + t.no]); }
        self.shownTurn = key;
        self.focusFor = t.phase;
      }
      /* artist */
      TV.clear(self.who);
      var dot = el('span', 'artist-dot', null, self.who);
      dot.style.background = colorOf(t.artist);
      el('span', 'artist-label', t.phase === 'reveal' ? 'Рисовал(а)' : 'Рисует', self.who);
      el('span', 'artist-name', nameOf(t.artist), self.who);
      if (!isOnline(t.artist)) { el('span', 'artist-off', 'не на связи', self.who); }
      /* timer */
      TV.clear(self.timer);
      self.timerNum = el('div', 'clock-num', '', self.timer);
      var tr = el('div', 'tv-progress tv-progress--thick clock-bar', null, self.timer);
      self.timerBar = el('div', 'tv-progress-bar', null, tr);
      self.clock();
      /* overlay on the sheet */
      TV.clear(self.overlay);
      self.overlay.className = 'sheet-overlay';
      if (t.phase === 'choose') {
        self.overlay.className += ' is-on';
        art('overlay-art', ART.pencil, self.overlay);
        el('div', 'overlay-title', nameOf(t.artist) + ' выбирает слово…', self.overlay);
        el('div', 'overlay-sub', 'Смотрите на этот лист — рисунок появится здесь', self.overlay);
      } else if (t.phase === 'reveal') {
        self.overlay.className += ' is-on is-reveal';
        el('div', 'overlay-sub', t.word ? 'Это было' : 'Ход пропущен', self.overlay);
        if (t.word) { el('div', 'overlay-word', R.shown(t.word), self.overlay); }
      }
      /* letters */
      TV.clear(self.mask);
      if (t.phase === 'draw' || t.phase === 'reveal') {
        var cells = R.mask(t.word || '', t.phase === 'reveal' ? null : t.open), len = cells.length;
        if (t.word) {
          self.mask.className = 'mask' + (len > 14 ? ' mask--s' : '') + (len > 20 ? ' mask--xs' : '');
          for (var i = 0; i < cells.length; i++) {
            var c = cells[i];
            if (c.gap) { el('span', 'mask-gap', null, self.mask); continue; }
            el('span', 'mask-cell' + (c.open || t.phase === 'reveal' ? ' is-open' : ''), c.open || t.phase === 'reveal' ? c.ch : '', self.mask);
          }
          var n = R.letterCount(t.word);
          el('span', 'mask-n', n + ' ' + R.plural(n, 'буква', 'буквы', 'букв'), self.mask);
        }
      }
      /* feed */
      TV.clear(self.feed);
      var feed = t.feed.slice(-6);
      if (!feed.length) {
        el('div', 'feed-empty', t.phase === 'choose' ? 'Догадки появятся здесь' : (t.phase === 'draw' ? 'Пишите догадки на телефонах!' : ''), self.feed);
      }
      for (var f = 0; f < feed.length; f++) {
        var e = feed[f], line = el('div', 'feed-line feed-line--' + e.kind, null, self.feed);
        var nm = el('b', '', nameOf(e.pid), line);
        nm.style.color = colorOf(e.pid);
        if (e.kind === 'right') { el('span', '', ' угадывает! +' + e.pts, line); }
        else if (e.kind === 'close') { el('span', '', ' — почти!', line); }
        else { el('span', 'feed-text', ' ' + e.text, line); }
      }
      /* scoreboard */
      TV.clear(self.board);
      var rank = ranking();
      for (var r = 0; r < rank.length; r++) {
        var p = rank[r];
        if (p.gone) { continue; }
        var got = t.guessed[p.id], cls = 'score' + (p.id === t.artist ? ' is-artist' : '') + (got ? ' is-got' : '') + (isOnline(p.id) ? '' : ' is-off');
        var row = el('div', cls, null, self.board);
        el('span', 'score-dot', null, row).style.background = p.color;
        el('span', 'score-name', p.name, row);
        if (p.id === t.artist) { art('score-mark', ART.pencil, row); }
        else if (got) { art('score-mark score-mark--ok', ART.check, row); }
        el('span', 'score-pts', String(p.score), row);
      }
      if (t.phase === 'draw') { self.hintBtn.classList.remove('is-disabled'); } else { self.hintBtn.classList.add('is-disabled'); }
      if (t.phase === 'draw') { self.hintBtn.removeAttribute('data-disabled'); } else { self.hintBtn.setAttribute('data-disabled', ''); }
      self.skipBtn.firstChild.textContent = t.phase === 'reveal' ? 'Дальше' : 'Пропустить ход';
      if (self.focusFor && !TV.dialogOpen()) {
        /* a new phase: OK on the remote must never skip a drawing by accident */
        TV.focus(self.focusFor === 'draw' ? self.hintBtn : self.skipBtn, true);
        self.focusFor = null;
      }
      if (TV.focused() === self.hintBtn && t.phase !== 'draw') { TV.focus(self.skipBtn, true); }
      if (!TV.focused()) { TV.focus(t.phase === 'draw' ? self.hintBtn : self.skipBtn, true); }
    }
  });

  /* --------------------------------------------------------------- chain */
  var STEP_TEXT = {
    write: ['Придумываем фразы', 'Каждый пишет на телефоне фразу — её нарисует следующий игрок'],
    draw: ['Рисуем!', 'Каждый рисует фразу, которая ему досталась. Никому не показывайте!'],
    text: ['Подписываем рисунки', 'Что нарисовал сосед? Опишите одной фразой']
  };
  screen('chain', {
    render: function (root) {
      var self = this;
      self.root = root;
      var right = el('div', 'tv-row');
      self.stepChip = el('div', 'tv-chip', '', right);
      right.appendChild(hubChip());
      var ui = TV.layout(root, { sub: 'Испорченный телефон', right: right, hints: [['OK', 'не ждать опоздавших'], ['Назад', 'пауза']] });
      var wrap = el('div', 'chain', null, ui.body);
      var head = el('div', 'paper chain-head', null, wrap);
      self.icon = art('chain-icon', ART.pencil, head);
      var txt = el('div', 'chain-txt', null, head);
      self.title = el('div', 'chain-title', '', txt);
      self.sub = el('div', 'chain-sub', '', txt);
      self.clockBox = el('div', 'chain-clock', null, head);
      self.num = el('div', 'clock-num', '', self.clockBox);
      var tr = el('div', 'tv-progress tv-progress--thick clock-bar', null, self.clockBox);
      self.bar = el('div', 'tv-progress-bar', null, tr);
      self.grid = el('div', 'chain-grid', null, wrap);
      self.steps = el('div', 'tv-steps chain-steps', null, wrap);
      var ctl = el('div', 'chain-ctl', null, wrap);
      self.skip = TV.button('Не ждать опоздавших', function () {
        if (G && G.ch && !G.ch.collecting) { endStep(); }
      }, 'tv-btn--small', { id: 'skip', autofocus: true });
      ctl.appendChild(self.skip);
      self.cards = {};
      self.paint();
    },
    onShow: function () { var self = this; TV.every(250, function () { tick(); self.clock(); }); this.paint(); },
    onKey: function (key) { if (key === TV.KEY.BACK) { askLeave(); return true; } return false; },
    clock: function () {
      var ch = G && G.ch;
      if (!ch || !this.num) { return; }
      var left = Math.max(0, Math.ceil((ch.ends - now()) / 1000));
      this.num.textContent = ch.collecting ? '…' : String(left);
      this.bar.style.setProperty('--p', String(Math.max(0, Math.min(1, (ch.ends - now()) / (stepSeconds(ch.step) * 1000)))));
      this.clockBox.className = 'chain-clock' + (left <= 10 && !ch.collecting ? ' is-urgent' : '');
      /* pencils wiggle while their owner draws */
      for (var pid in this.cards) {
        if (this.cards.hasOwnProperty(pid)) {
          var busy = now() - (live.active[pid] || 0) < 1500;
          var c = this.cards[pid];
          if (c.busy !== busy) { c.busy = busy; c.el.className = c.base + (busy ? ' is-busy' : ''); }
        }
      }
    },
    pulse: function () { /* clock() repaints the pencils 4 times a second */ },
    paint: function () {
      var self = this, ch = G && G.ch;
      if (!ch || !self.root || G.phase !== 'chain') { return; }
      paintHubChips(self.root);
      var s = ch.step, kind = s === 0 ? 'write' : R.kindAt(s);
      self.stepChip.innerHTML = '';
      self.stepChip.appendChild(document.createTextNode('Шаг '));
      el('b', '', (s - ch.plan.first + 1) + ' / ' + ch.plan.len, self.stepChip);
      self.title.textContent = ch.collecting ? 'Собираем…' : STEP_TEXT[kind][0];
      self.sub.textContent = STEP_TEXT[kind][1];
      self.icon.innerHTML = kind === 'draw' ? ART.pencil : ART.chain;
      TV.clear(self.grid);
      self.cards = {};
      for (var i = 0; i < ch.order.length; i++) {
        var pid = ch.order[i], done = ch.done[pid], off = !isOnline(pid);
        var base = 'pcard' + (done ? ' is-done' : '') + (off && !done ? ' is-off' : '');
        var card = el('div', base, null, self.grid);
        el('div', 'pcard-dot', null, card).style.background = colorOf(pid);
        el('div', 'pcard-name', nameOf(pid), card);
        var st = el('div', 'pcard-state', null, card);
        if (done) { art('pcard-mark', ART.check, st); el('span', '', 'готово', st); }
        else if (off) { el('span', '', 'не на связи', st); }
        else { art('pcard-mark pcard-pen', ART.pencil, st); el('span', '', kind === 'draw' ? 'рисует…' : 'пишет…', st); }
        self.cards[pid] = { el: card, base: base, busy: false };
      }
      TV.clear(self.steps);
      for (var k = ch.plan.first; k <= ch.plan.last; k++) {
        el('span', 'tv-step' + (k < s ? ' is-done' : (k === s ? ' is-now' : '')), null, self.steps);
      }
      self.clock();
    }
  });

  /* --------------------------------------------------------------- album */
  function albumItems(c) {
    return G && G.ch ? G.ch.items[c] || [] : [];
  }
  screen('album', {
    render: function (root) {
      var self = this;
      self.root = root;
      var right = el('div', 'tv-row');
      self.chip = el('div', 'tv-chip', '', right);
      var ui = TV.layout(root, { sub: 'Альбом', right: right, hints: [['◀ ▶', 'листать'], ['OK', 'дальше'], ['Назад', 'выход']] });
      var wrap = el('div', 'album', null, ui.body);
      self.head = el('div', 'album-head', null, wrap);
      self.stage = el('div', 'album-stage', null, wrap);
      var foot = el('div', 'album-foot', null, wrap);
      self.dots = el('div', 'tv-steps album-dots', null, foot);
      var nav = el('div', 'album-nav', null, foot);
      /* ◀ ▶ page through the album; OK = «Дальше» (the only focusable) */
      el('div', 'album-key', [el('span', 'tv-kbd', '◀'), el('span', '', 'назад')], nav);
      self.next = TV.button('Дальше ▶', function () { self.step(1); }, 'tv-btn--primary tv-btn--small', { id: 'next', autofocus: true });
      nav.appendChild(self.next);
      self.paint();
    },
    onKey: function (key) {
      if (key === TV.KEY.LEFT) { this.step(-1); return true; }
      if (key === TV.KEY.RIGHT) { this.step(1); return true; }
      if (key === TV.KEY.BACK) {
        TV.dialog({ title: 'Закрыть альбом?', text: 'Рисунки этой игры пропадут.', buttons: [{ label: 'Смотреть дальше', primary: true },
          { label: 'В меню', onPick: function () { finishChain(true); } }] });
        return true;
      }
      return false;
    },
    step: function (d) {
      var a = G.album, list = albumItems(a.chain);
      if (d > 0) {
        if (a.item < list.length - 1) { a.item++; TV.sfx('move'); }
        else if (a.chain < G.ch.items.length - 1) { a.chain++; a.item = 0; TV.sfx('ok'); }
        else { finishChain(false); return; }
      } else {
        if (a.item > 0) { a.item--; }
        else if (a.chain > 0) { a.chain--; a.item = albumItems(a.chain).length - 1; }
        else { TV.sfx('bad'); return; }
      }
      save();
      this.paint();
    },
    paint: function () {
      var self = this;
      if (!G || !G.album || !self.root) { return; }
      var a = G.album, list = albumItems(a.chain), owner = G.ch.order[a.chain], cur = list[a.item];
      self.chip.innerHTML = '';
      self.chip.appendChild(document.createTextNode('Цепочка '));
      el('b', '', (a.chain + 1) + ' / ' + G.ch.items.length, self.chip);
      TV.clear(self.head);
      var dot = el('span', 'artist-dot', null, self.head);
      dot.style.background = colorOf(owner);
      el('span', 'album-owner', nameOf(owner), self.head);
      el('span', 'album-n', 'цепочка №' + (a.chain + 1), self.head);
      TV.clear(self.stage);
      var last = a.item === list.length - 1;
      if (a.item > 0) { self.card(list[a.item - 1], a.item - 1, 'is-prev'); el('div', 'album-arrow', '→', self.stage); }
      self.card(cur, a.item, 'is-cur');
      if (last && list.length > 2 && list[0].kind === 'text') {
        var fin = list[list.length - 1].kind === 'text' ? list[list.length - 1] : list[list.length - 2];
        var sum = el('div', 'album-sum', null, self.root.querySelector('.album-head'));
        el('span', '', 'Было ', sum);
        el('b', '', quote(list[0].text || '…'), sum);
        el('span', '', ' — стало ', sum);
        el('b', '', quote(fin.text || '…'), sum);
      }
      TV.clear(self.dots);
      for (var i = 0; i < list.length; i++) { el('span', 'tv-step' + (i < a.item ? ' is-done' : (i === a.item ? ' is-now' : '')), null, self.dots); }
      var end = last && a.chain === G.ch.items.length - 1;
      self.next.firstChild.textContent = end ? 'Итоги ▶' : (last ? 'Следующая ▶' : 'Дальше ▶');
    },
    card: function (it, idx, cls) {
      var box = el('div', 'acard ' + cls, null, this.stage);
      var cap = el('div', 'acard-cap', null, box);
      if (it.given) { el('span', '', 'Задание', cap); }
      else {
        var nm = el('b', '', nameOf(it.by), cap);
        nm.style.color = colorOf(it.by);
        el('span', '', it.kind === 'draw' ? ' рисует:' : (idx === 0 ? ' придумывает:' : ' думает, что это:'), cap);
      }
      if (it.kind === 'draw') {
        var strokes = INK[it.key] || [];
        var sh = miniSheet(strokes, box, cls === 'is-cur' ? 'sheet--album' : 'sheet--prev');
        if (!strokes.length) { el('div', 'acard-empty', it.late ? 'Не успел(а) нарисовать' : 'Пустой лист', sh.box); }
      } else {
        el('div', 'paper acard-text' + ((it.text || '').length > 34 ? ' is-long' : ''), it.text ? quote(it.text) : (it.late ? 'Не успел(а) написать' : '…'), box);
      }
    }
  });

  function finishChain(toMenu) {
    G.phase = 'over';
    TV.store.remove('game');
    changed();
    if (toMenu) { dropGame(); changed(); TV.home(); return; }
    TV.replace('result');
  }

  /* -------------------------------------------------------------- result */
  screen('result', {
    render: function (root) {
      var self = this;
      self.root = root;
      var ui = TV.layout(root, { sub: 'Итоги', hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'открыть'], ['Назад', 'меню']] });
      var wrap = el('div', 'result', null, ui.body);
      if (!G) { return; }
      if (G.mode === 'classic') { self.classic(wrap); } else { self.chain(wrap); }
      var row = el('div', 'result-btns', null, wrap);
      row.appendChild(TV.button('Ещё раз', function () { var f = G && G.festive; dropGame(); prefs.festive = !!f; changed(); TV.home(); TV.go('lobby'); }, 'tv-btn--primary', { id: 'again', autofocus: true }));
      if (G.mode === 'chain') { row.appendChild(TV.button('Смотреть альбом', function () { G.phase = 'album'; G.album = { chain: 0, item: 0 }; changed(); TV.replace('album'); }, '', { id: 'replay' })); }
      row.appendChild(TV.button('В меню', function () { dropGame(); changed(); TV.home(); }, '', { id: 'menu' }));
    },
    onKey: function (key) { if (key === TV.KEY.BACK) { dropGame(); changed(); TV.home(); return true; } return false; },
    classic: function (wrap) {
      var rank = ranking(), top = el('div', 'result-top', null, wrap);
      var pod = el('div', 'podium', null, top);
      for (var i = 0; i < Math.min(rank.length, 5); i++) {
        var p = rank[i], line = el('div', 'podium-row' + (p.place === 1 ? ' is-win' : ''), null, pod);
        el('span', 'podium-place', String(p.place), line);
        el('span', 'podium-dot', null, line).style.background = p.color;
        el('span', 'podium-name', p.name, line);
        el('span', 'podium-pts', pts(p.score), line);
      }
      if (rank.length > 5) { el('div', 'podium-more', 'и ещё ' + (rank.length - 5), pod); }
      var gal = el('div', 'gallery', null, top);
      var items = G.gallery.slice(-6);
      for (var g = 0; g < items.length; g++) {
        var cell = el('div', 'gal-cell', null, gal);
        var gs = miniSheet(INK[items[g].key] || [], cell, 'sheet--gal');
        if (!(INK[items[g].key] || []).length) { el('div', 'acard-empty', 'Пустой лист', gs.box); }
        el('div', 'gal-word', items[g].word, cell);
        el('div', 'gal-by', nameOf(items[g].artist), cell);
      }
      if (!items.length) { el('div', 'gal-empty', 'Рисунков не было', gal); }
    },
    chain: function (wrap) {
      var box = el('div', 'chains', null, wrap), n = G.ch.items.length;
      for (var c = 0; c < Math.min(n, 8); c++) {
        var list = G.ch.items[c], first = list[0], fin = null;
        for (var k = list.length - 1; k >= 0; k--) { if (list[k].kind === 'text') { fin = list[k]; break; } }
        var row = el('div', 'paper chain-row', null, box);
        var own = el('span', 'chain-row-owner', null, row);
        el('i', '', null, own).style.background = colorOf(G.ch.order[c]);
        el('span', '', nameOf(G.ch.order[c]), own);
        el('span', 'chain-row-text', quote((first && first.text) || '…'), row);
        el('span', 'chain-row-arrow', '→', row);
        el('span', 'chain-row-text is-end', quote((fin && fin !== first && fin.text) || '…'), row);
      }
      if (n > 8) { el('div', 'podium-more', 'и ещё ' + (n - 8) + ' ' + R.plural(n - 8, 'цепочка', 'цепочки', 'цепочек'), box); }
    }
  });

  /* ================================================================ boot */
  window.RisoApp = {
    state: function () { return G; }, live: function () { return live; }, ink: function () { return INK; },
    hub: function () { return hub; }, sent: function () { return sent; }, tick: tick,
    newYear: function () { return { mode: nyMode(), visible: nyVisible(), snow: snowOn(), festive: lobbyFestive() }; }
  };
  TV.go('home');
  hubCheck();
  setInterval(function () { if (!hub.room && hub.state !== 'checking') { hubCheck(); } }, 15000);
})();
