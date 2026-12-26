/* «Кто я?» — TV screens, remote control and phones (party hub). Rules: engine.js (Who); cards: cards.js (WHOAMI_CARDS).
   Secrecy rule: a player's card is put into the TV DOM only when that player already knows it (guessed, gave up,
   end of round, quick-round review); on a phone it is shown only after the «подними ко лбу» countdown and only for
   the show time, then replaced by a view without it. */
(function () {
  'use strict';

  TV.init({ id: 'whoami', title: TV.L('Кто я?', 'Who am I?') });

  var K = TV.KEY;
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
  function rng() { return Math.random(); }
  function focusable(node, id, autofocus) {
    node.setAttribute('data-focus', '');
    if (id) { node.setAttribute('data-id', id); }
    if (autofocus) { node.setAttribute('data-autofocus', ''); }
    return node;
  }
  function pts(n) { return n + ' ' + Who.plural(n, TV.L('очко', 'point'), TV.L('очка', 'points'), TV.L('очков', 'points')); }
  function quoteCard(c) { return c ? TV.L('«', '“') + c.t + TV.L('»', '”') + (c.s ? ' (' + c.s + ')' : '') : ''; }

  /* ------------------------------------------------------------------ data */
  /* "1st", "2nd" … in English, "1-е" in Russian */
  function ord(n) {
    if (TV.lang !== 'en') { return n + '-е'; }
    var a = n % 100, b = n % 10;
    return n + (a > 10 && a < 14 ? 'th' : (b === 1 ? 'st' : (b === 2 ? 'nd' : (b === 3 ? 'rd' : 'th'))));
  }
  /* English: own cards (WHOAMI_CARDS.en — not a translation), same set ids */
  var EN = TV.lang === 'en';
  var SETS = (EN && WHOAMI_CARDS.en ? WHOAMI_CARDS.en.sets : WHOAMI_CARDS.sets).slice();
  var packSource = 'bundled';
  function mergePack(data, source) {
    packSource = source;
    if (source === 'bundled' || !data || !(data.sets instanceof Array)) { return; }
    /* English: a set of the pack in English is either in data.en.sets (same shape) or a Russian set whose cards
       carry English labels (t_en, h_en; set title_en, about_en — the Wikidata set) */
    var list = data.sets;
    if (EN) {
      list = data.en && data.en.sets instanceof Array ? data.en.sets.slice() : [];
      for (var j = 0; j < data.sets.length; j++) {
        var r = data.sets[j], en = [];
        if (!r || typeof r.title_en !== 'string' || !(r.cards instanceof Array)) { continue; }
        for (var q = 0; q < r.cards.length; q++) {
          var rc = r.cards[q];
          if (rc && typeof rc.t_en === 'string' && rc.t_en) { en.push(rc.h_en ? { t: rc.t_en, h: rc.h_en } : { t: rc.t_en }); }
        }
        list.push({ id: r.id, title: r.title_en, about: r.about_en, cards: en });
      }
    }
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (!s || typeof s.id !== 'string' || typeof s.title !== 'string' || !(s.cards instanceof Array) || s.cards.length < 20) { continue; }
      if (Who.findSet(SETS, s.id)) { continue; }               /* bundled sets win */
      var cards = [];
      for (var k = 0; k < s.cards.length; k++) {
        var c = s.cards[k];
        if (c && typeof c.t === 'string' && c.t && c.t.length <= 40) { cards.push(c); }
      }
      if (cards.length >= 20) { SETS.push({ id: s.id, title: s.title, about: s.about || TV.L('Ты — ', 'You are: ') + s.title.toLowerCase(), kind: 'pack', cards: cards }); }
    }
  }

  /* ----------------------------------------------------------------- prefs */
  function loadPrefs() {
    var p = TV.store.get('prefs', null) || {};
    return { cfg: Who.cfgWith(p.cfg), festive: !!p.festive, setsNY: p.setsNY instanceof Array && p.setsNY.length ? p.setsNY : ['newyear'] };
  }
  var prefs = loadPrefs();
  function savePrefs() { TV.store.set('prefs', prefs); }

  /* ---------------------------------------------------------- New Year mode */
  var NY_MODES = { auto: TV.L('авто', 'auto'), on: TV.L('всегда', 'always'), off: TV.L('выключен', 'off') };
  var NY_NEXT = { auto: 'on', on: 'off', off: 'auto' };
  function nyMode() { var m = TV.store.get('nymode', 'auto'); return NY_MODES[m] ? m : 'auto'; }
  function today() {
    /* test hook: window.WHO_TODAY = 'YYYY-MM-DD' pretends the TV clock shows that day */
    var f = window.WHO_TODAY, m = typeof f === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(f) : null;
    return m ? new Date(+m[1], +m[2] - 1, +m[3], 12, 0, 0) : new Date();
  }
  function nyVisible() { var m = nyMode(); return m === 'on' || (m === 'auto' && Who.inSeason(today())); }
  function snowOn() { return TV.store.get('snow', true) !== false; }
  function lobbyFestive() { return prefs.festive && nyVisible(); }
  /* the sets offered: the seasonal one only while the New Year mode is visible */
  function visibleSets() {
    var out = [];
    for (var i = 0; i < SETS.length; i++) { if (SETS[i].kind !== 'season' || nyVisible()) { out.push(SETS[i]); } }
    return out;
  }
  function setsKey() { return lobbyFestive() ? 'setsNY' : null; }
  function chosenSets() {
    var list = lobbyFestive() ? prefs.setsNY : prefs.cfg.sets, out = [], vis = visibleSets();
    for (var i = 0; i < list.length; i++) { if (Who.findSet(vis, list[i])) { out.push(list[i]); } }
    if (!out.length) { out = lobbyFestive() ? ['newyear'] : ['cartoons', 'movies', 'animals']; }
    return out;
  }
  function setChosen(list) { if (lobbyFestive()) { prefs.setsNY = list; } else { prefs.cfg.sets = list; } savePrefs(); }

  var lookLayer = null, lookKey = null;
  function festiveScreen(name) {
    if (name === 'lobby' || name === 'rules' || name === 'sets') { return G ? !!G.cfg.festive : lobbyFestive(); }
    if (name === 'game' || name === 'result') { return !!(G && G.cfg.festive); }
    return false;
  }
  function look(name) {
    var on = festiveScreen(name), snow = on && snowOn(), key = on + ':' + snow;
    var stageEl = document.querySelector('.tv-stage');
    if (!stageEl || key === lookKey) { return; }
    lookKey = key;
    stageEl.classList.toggle('is-ny', on);
    if (lookLayer) { lookLayer.parentNode.removeChild(lookLayer); lookLayer = null; }
    if (!on) { return; }
    lookLayer = el('div', 'ny-layer');
    lookLayer.setAttribute('aria-hidden', 'true');
    lookLayer.innerHTML = ART.garland + (snow ? snowHtml(32, 'ny-flake') : '');
    stageEl.insertBefore(lookLayer, stageEl.firstChild);
  }
  function snowHtml(n, cls, small) {
    var out = '', r = TV.rng(20261225);
    for (var i = 0; i < n; i++) {
      var size = small ? 4 + Math.floor(r() * 3) * 2 : 6 + Math.floor(r() * 4) * 3;
      out += '<i class="' + cls + ' ' + cls + '--' + (i % 3) + '" style="left:' + ((i + r()) / n * 100).toFixed(2) + '%;width:' + size +
        'px;height:' + size + 'px;opacity:' + ((small ? 0.3 : 0.35) + r() * 0.45).toFixed(2) + ';animation-duration:' +
        (11 + r() * 10).toFixed(1) + 's;animation-delay:' + (-r() * 21).toFixed(1) + 's"></i>';
    }
    return out;
  }

  /* ----------------------------------------------------------------- stats */
  function loadStats() {
    var s = TV.store.get('stats', null) || {};
    return { rounds: s.rounds || 0, guessed: s.guessed || 0, best: s.best || null };
  }
  var stats = loadStats();
  function saveStats() { TV.store.set('stats', stats); }

  /* ------------------------------------------------------------------- art */
  var ART = {};
  ART.hero = '<svg viewBox="0 0 360 330" xmlns="http://www.w3.org/2000/svg">' +
    '<ellipse cx="180" cy="318" rx="120" ry="10" fill="#000" opacity=".35"/>' +
    '<path d="M70 330 Q70 250 180 250 Q290 250 290 330Z" fill="#2c2a3d"/>' +
    '<circle cx="180" cy="180" r="92" fill="#f4c7a1"/>' +
    '<path d="M92 160 Q100 82 180 80 Q262 82 268 160 Q250 120 180 118 Q110 120 92 160Z" fill="#3b2b25"/>' +
    '<circle cx="148" cy="196" r="9" fill="#1b1420"/><circle cx="212" cy="196" r="9" fill="#1b1420"/>' +
    '<path d="M156 238 Q180 252 204 238" fill="none" stroke="#1b1420" stroke-width="7" stroke-linecap="round"/>' +
    '<g transform="rotate(-6 180 92)"><rect x="118" y="16" width="124" height="150" rx="20" fill="#14121c"/>' +
    '<rect x="128" y="28" width="104" height="126" rx="12" fill="var(--note, #e8ff5a)"/>' +
    '<text x="180" y="122" text-anchor="middle" font-family="Arial, sans-serif" font-weight="900" font-size="96" fill="#14121c">?</text></g>' +
    '<g fill="var(--note, #e8ff5a)"><path d="M300 70 l8 18 18 8 -18 8 -8 18 -8 -18 -18 -8 18 -8z"/><path d="M48 110 l6 13 13 6 -13 6 -6 13 -6 -13 -13 -6 13 -6z" opacity=".7"/></g></svg>';
  ART.raise = '<svg viewBox="0 0 260 260" xmlns="http://www.w3.org/2000/svg">' +
    '<path d="M50 260 Q50 200 130 200 Q210 200 210 260Z" fill="#2c2a3d"/>' +
    '<circle cx="130" cy="140" r="64" fill="#f4c7a1"/><circle cx="108" cy="150" r="7" fill="#1b1420"/><circle cx="152" cy="150" r="7" fill="#1b1420"/>' +
    '<path d="M112 180 Q130 192 148 180" fill="none" stroke="#1b1420" stroke-width="6" stroke-linecap="round"/>' +
    '<rect x="86" y="18" width="88" height="104" rx="14" fill="#14121c"/><rect x="94" y="27" width="72" height="86" rx="9" fill="var(--note, #e8ff5a)"/>' +
    '<rect x="106" y="62" width="48" height="12" rx="6" fill="#14121c"/>' +
    '<path d="M214 120 V40 M196 60 L214 40 L232 60" fill="none" stroke="var(--note, #e8ff5a)" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  ART.flake = (function () {
    var arms = '';
    for (var a = 0; a < 6; a++) {
      arms += '<g transform="rotate(' + (a * 60) + ' 36 36)"><path d="M36 36 V6 M36 15 L28 8 M36 15 L44 8 M36 25 L29 19 M36 25 L43 19"/></g>';
    }
    return '<svg viewBox="0 0 72 72" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round">' +
      arms + '<circle cx="36" cy="36" r="5" fill="currentColor" stroke="none"/></svg>';
  })();
  ART.garland = (function () {
    var colors = ['#ff4f5e', '#ffd36b', '#2fcf7a', '#4c93ff'], wire = 'M0 8', bulbs = '', n = 0;
    for (var x = 0; x < 1920; x += 240) {
      wire += ' Q' + (x + 120) + ' 46 ' + (x + 240) + ' 8';
      for (var k = 1; k <= 3; k++) {
        var t = k / 4, bx = x + 240 * t, by = 8 * (1 - t) * (1 - t) + 2 * (1 - t) * t * 46 + t * t * 8;
        bulbs += '<g transform="translate(' + bx.toFixed(1) + ' ' + by.toFixed(1) + ')"><rect x="-5" y="-2" width="10" height="9" rx="2" fill="#3a3646"/>' +
          '<ellipse cx="0" cy="17" rx="9" ry="12" fill="' + colors[n % colors.length] + '"/></g>';
        n++;
      }
    }
    return '<svg class="ny-garland" viewBox="0 0 1920 66" xmlns="http://www.w3.org/2000/svg"><path d="' + wire +
      '" fill="none" stroke="#2c5a3a" stroke-width="4"/>' + bulbs + '</svg>';
  })();
  ART.modes = {
    classic: '<svg viewBox="0 0 72 72" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round">' +
      '<path d="M58 36 A22 22 0 1 1 46 16"/><path d="M44 6 L48 17 L37 21"/><circle cx="36" cy="36" r="6" fill="currentColor" stroke="none"/></svg>',
    free: '<svg viewBox="0 0 72 72" xmlns="http://www.w3.org/2000/svg" fill="currentColor"><circle cx="18" cy="24" r="9"/><circle cx="54" cy="24" r="9"/>' +
      '<circle cx="36" cy="16" r="9"/><path d="M4 60 Q6 40 18 40 Q30 40 32 60Z M40 60 Q42 40 54 40 Q66 40 68 60Z M22 52 Q24 32 36 32 Q48 32 50 52Z"/></svg>',
    quick: '<svg viewBox="0 0 72 72" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">' +
      '<circle cx="36" cy="40" r="25"/><path d="M36 40 L36 26 M30 6 H42"/><path d="M36 40 L46 48"/></svg>'
  };
  function art(cls, svg, parent) { var d = el('div', cls, null, parent); d.innerHTML = svg; return d; }
  function inlineFlake(parent) { var d = el('span', 'ny-inline', null, parent); d.innerHTML = ART.flake; return d; }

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
    hub.room = Party.host({ game: 'whoami', title: TV.L('Кто я?', 'Who am I?') }, {
      onReady: function (info) {
        hub.joinUrl = info.joinUrl;
        var saved = TV.store.get('game', null), was = hub.code;
        if (saved && saved.code !== info.code) { TV.store.remove('game'); }
        hub.code = info.code;
        if (G && inGame && was && was !== info.code) {
          /* the hub lost the room: the players got new ids, the running game cannot continue */
          leaveGame();
          var c = TV.current();
          if (c && (c.name === 'game' || c.name === 'result')) { TV.home(); TV.go('lobby'); }
          TV.toast(TV.L('Комната пересоздана — войдите заново по новому коду', 'The room was recreated — join again with the new code'));
        }
        sent = {};
        changed();
      },
      onJoin: function (p) { joined(p); },
      onRejoin: function (p) { joined(p); },
      onLeave: function (p) {
        if (p.gone) { dropPlayer(p.id, false); }
        changed();
      },
      onPlayers: function () { sent = {}; changed(); },
      onEvent: onPhoneEvent,
      onStatus: function (s) { hub.link = s; notify(); },
      onError: function () { /* onStatus tells the screens */ }
    });
  }

  function roomPlayers() {
    var out = [], list = hub.room ? hub.room.players() : [];
    for (var i = 0; i < list.length; i++) { if (!list[i].gone) { out.push(list[i]); } }
    return out;
  }
  function online(pid) { var p = hub.room && hub.room.player(pid); return !!(p && p.online !== false && !p.gone); }
  function nameOf(pid) {
    if (G && G.P[pid]) { return G.P[pid].name; }
    var p = hub.room && hub.room.player(pid);
    return p ? p.name : '?';
  }
  function colorOf(pid) {
    if (G && G.P[pid]) { return G.P[pid].color; }
    var list = roomPlayers();
    for (var i = 0; i < list.length; i++) { if (list[i].id === pid) { return Who.COLORS[i % Who.COLORS.length]; } }
    return '#888';
  }
  function hubLabel() {
    if (hub.state === 'checking') { return TV.L('Ищем хаб…', 'Looking for the hub…'); }
    if (!phonesUsable()) { return TV.L('Хаб не отвечает', 'The hub is not answering'); }
    var n = 0, list = roomPlayers();
    for (var i = 0; i < list.length; i++) { if (list[i].online !== false) { n++; } }
    return n ? TV.L('Телефонов: ', 'Phones: ') + n : TV.L('Хаб на связи', 'Hub connected');
  }

  /* ================================================================== game */
  var G = null;           /* Who state of the running game (persisted) */
  var inGame = false;     /* the game screen is the one players are in */
  var live = { shows: {}, notes: {}, deal: null, flash: null, ans: null, lastAns: 0 };
  var dirty = false;

  function save() {
    if (G && inGame) { TV.store.set('game', { code: hub.code, G: G }); }
  }
  function savedGame() {
    var s = TV.store.get('game', null);
    return s && s.G && s.G.v === 1 && s.G.seq && s.G.seq.length ? s : null;
  }

  /* something changed: store, phones, screen */
  function changed() {
    save();
    syncPhones();
    dirty = true;
    flushPaint();
  }
  function flushPaint() {
    if (!dirty || TV.dialogOpen()) { return; }
    dirty = false;
    var d = currentDef();
    if (d && d.onState) { d.onState(); }
  }

  function joined(p) {
    if (G && inGame && !G.P[p.id] && G.phase !== 'over') {
      Who.addPlayer(G, p);
      if (G.phase === 'play' && G.cfg.mode !== 'quick') {
        Who.giveCard(G, p.id, SETS, rng);
        G.dealt++;
        startShow([p.id], 2);
        TV.toast(p.name + TV.L(' в игре — сейчас покажем карточку', ' is in — their card is coming up'));
      } else if (G.phase === 'deal') {
        Who.giveCard(G, p.id, SETS, rng);
        G.dealt++;
        if (live.deal) { startShow([p.id], 2); }
      } else {
        TV.toast(p.name + TV.L(' в игре', ' is in'));
      }
    } else if (G && G.P[p.id] && G.P[p.id].name !== p.name) {
      G.P[p.id].name = p.name;
    }
    changed();
  }

  function dropPlayer(pid, kick) {
    if (kick && hub.room) { hub.room.kick(pid); }
    delete live.shows[pid]; delete live.notes[pid];
    if (G && G.P[pid] && !G.P[pid].gone) {
      var wasTurn = Who.removePlayer(G, pid);
      if (wasTurn && G.phase === 'play' && G.cfg.mode === 'classic') { Who.nextTurn(G, now(), online); }
      if (G.quick && G.quick.turn && G.quick.turn.pid === pid && G.quick.phase === 'turn') { Who.quickEnd(G); }
      if (inGame && G.phase === 'play' && Who.roundDone(G, now())) { endRound(); return; }
    }
    changed();
  }

  /* ---------------------------------------------- show the card on a forehead */
  /* stages: «raise» (lead seconds, arrow), «count» 3-2-1, «card» for showSec, then back to the normal view */
  function startShow(pids, lead, onDone, sec) {
    var t = now();
    for (var i = 0; i < pids.length; i++) {
      if (!G || !G.P[pids[i]]) { continue; }
      live.shows[pids[i]] = { t0: t, lead: lead === undefined ? 1 : lead, sec: sec === undefined ? G.cfg.showSec : sec, onDone: onDone || null };
    }
    tick();
  }
  function showStage(s, t) {
    var e = (t - s.t0) / 1000;
    if (e < s.lead) { return { st: 'raise', n: 0 }; }
    if (e < s.lead + 3) { return { st: 'count', n: 3 - Math.floor(e - s.lead) }; }
    if (e < s.lead + 3 + s.sec) { return { st: 'card', n: Math.ceil(s.lead + 3 + s.sec - e) }; }
    return null;
  }

  /* ------------------------------------------------------------ the clock */
  var lastTickKey = '';
  function tick() {
    var t = now(), key = '', pid, phones = false;
    for (pid in live.shows) {
      var s = live.shows[pid], st = showStage(s, t);
      if (!st) {
        delete live.shows[pid];
        if (s.onDone) { s.onDone(pid); }
        phones = true;
        continue;
      }
      key += pid + st.st + (st.st === 'count' ? st.n : '') + ';';
    }
    for (pid in live.notes) { if (live.notes[pid].until <= t) { delete live.notes[pid]; phones = true; } }
    if (live.flash && live.flash.until <= t) { live.flash = null; dirty = true; }
    if (live.ans && live.ans.until <= t) { live.ans = null; dirty = true; }
    if (live.deal) { dealTick(t); }
    if (G && inGame) {
      if (G.phase === 'play') {
        if (G.cfg.mode === 'classic' && G.turnEnds && t >= G.turnEnds && !G.verify) {
          var who = G.turn;
          Who.nextTurn(G, t, online);
          if (who !== G.turn) { TV.toast(TV.L('Время хода вышло — ходит ', 'Time\'s up — next turn: ') + nameOf(G.turn)); TV.sfx('tick'); }
          changed();
        }
        if (G.verify && t - G.verify.at > 25000) {
          var r = Who.decide(G, voters(), true);
          if (G.verify.yes.length + G.verify.no.length > 0 && r !== null) { finishClaim(G.verify.pid, r); }
        }
        if (Who.roundDone(G, t) && !live.flash) { endRound(); return; }
      }
      if (G.phase === 'quick' && G.quick && G.quick.phase === 'turn' && t >= G.quick.turn.endsAt) {
        Who.quickEnd(G); TV.sfx('win'); changed();
      }
    }
    if (key !== lastTickKey) { lastTickKey = key; phones = true; dirty = true; }
    if (phones) { syncPhones(); }
    if (dirty) { flushPaint(); }
    var d = currentDef();
    if (d && d.onTick) { d.onTick(t); }
  }
  setInterval(tick, 100);

  /* ------------------------------------------------------------- the deal */
  /* the round opens with everybody raising the phone at once: raise (5 s) → 3-2-1 → cards → «опустите» → play */
  var DEAL_LEAD = 5;
  function startDeal() {
    live.deal = { t0: now(), down: 0 };
    startShow(G.seq.slice(), DEAL_LEAD);
    changed();
  }
  function dealStage(t) {
    var d = live.deal;
    if (!d) { return null; }
    if (d.down) { return { st: 'down', n: Math.ceil((d.down - t) / 1000) }; }
    var e = (t - d.t0) / 1000;
    if (e < DEAL_LEAD) { return { st: 'raise', n: Math.ceil(DEAL_LEAD - e) }; }
    if (e < DEAL_LEAD + 3) { return { st: 'count', n: 3 - Math.floor(e - DEAL_LEAD) }; }
    return { st: 'show', n: Math.max(0, Math.ceil(DEAL_LEAD + 3 + G.cfg.showSec - e)) };
  }
  function dealTick(t) {
    var d = live.deal;
    if (!G || G.phase !== 'deal') { live.deal = null; return; }
    if (!d.down) {
      var any = false;
      for (var pid in live.shows) { if (live.shows.hasOwnProperty(pid)) { any = true; } }
      if (!any && (t - d.t0) / 1000 >= DEAL_LEAD + 3 + G.cfg.showSec) { d.down = t + 2500; dirty = true; }
    } else if (t >= d.down) {
      live.deal = null;
      Who.startPlay(G, t, online);
      G.startedAt = t;
      TV.sfx('good');
      changed();
    }
  }
  /* OK during the «raise» step: everybody is ready, count down now */
  function dealSkip() {
    var d = live.deal, t = now();
    if (!d || d.down) { return; }
    var e = (t - d.t0) / 1000;
    if (e < DEAL_LEAD - 0.2) {
      var shift = (DEAL_LEAD - e) * 1000;
      d.t0 -= shift;
      for (var pid in live.shows) { if (live.shows.hasOwnProperty(pid)) { live.shows[pid].t0 -= shift; } }
      tick();
    }
  }

  /* ------------------------------------------------------- game actions */
  function voters() {
    var out = [];
    if (!G) { return out; }
    for (var i = 0; i < G.seq.length; i++) {
      var id = G.seq[i];
      if (online(id) && (!G.verify || id !== G.verify.pid)) { out.push(id); }
    }
    return out;
  }

  function startClaim(pid) {
    if (!G || !Who.claim(G, pid, now())) { return; }
    delete live.shows[pid];
    TV.sfx('tick');
    changed();
  }

  function finishClaim(pid, right) {
    if (!G) { return; }
    var p = G.P[pid];
    if (!p || p.done) { G.verify = null; changed(); return; }
    var card = p.card, res = Who.resolve(G, pid, right, SETS, rng, now(), online);
    live.flash = { pid: pid, right: !!right, card: card, pts: res.pts, until: now() + (right ? 4200 : 2600) };
    if (right) {
      stats.guessed++; saveStats();
      TV.sfx('win');
      live.notes[pid] = { until: now() + 4000, view: { type: 'message', state: 'good', icon: '✓', title: TV.L('Верно! Ты — ', 'Correct! You are ') + card.t,
        text: (res.pts ? '+' + pts(res.pts) : TV.L('Подсказки съели все очки', 'The hints ate all the points')) + (res.again ? TV.L('\nСейчас будет новая карточка — приготовься поднять телефон', '\nA new card is coming — get ready to raise your phone') : TV.L('\nТеперь помогай другим — отвечай на их вопросы', '\nNow help the others — answer their questions')) } };
      if (res.again) {
        setTimeout(function () { if (G && G.P[pid] && !G.P[pid].done && G.phase === 'play') { startShow([pid], 2); } }, 4000);
      }
    } else {
      TV.sfx('bad');
      live.notes[pid] = { until: now() + 2600, view: { type: 'message', state: 'bad', title: TV.L('Не угадано', 'Not quite'), text: G.cfg.mode === 'classic' ? TV.L('Ход переходит дальше. Спрашивай ещё!', 'The turn moves on. Keep asking!') : TV.L('Спрашивай дальше!', 'Keep asking!') } };
    }
    changed();
  }

  function doGiveUp(pid) {
    if (!G) { return; }
    var p = G.P[pid], card = p && p.card;
    if (!Who.giveUp(G, pid, now(), online)) { return; }
    delete live.shows[pid];
    live.flash = { pid: pid, right: false, gave: true, card: card, pts: 0, until: now() + 3500 };
    live.notes[pid] = { until: now() + 3500, view: { type: 'message', state: 'bad', title: TV.L('Ты — ', 'You are: ') + card.t, text: TV.L('Ничего, в следующем раунде повезёт!', 'Never mind — better luck next round!') } };
    TV.sfx('bad');
    changed();
  }

  function doHint(pid) {
    if (!G) { return; }
    var list = Who.hint(G, pid);
    if (!list) { return; }
    TV.toast(nameOf(pid) + TV.L(' берёт подсказку (−1 очко)', ' takes a hint (−1 point)'));
    live.notes[pid] = { until: now() + 6000, view: { type: 'message', icon: '?', title: TV.L('Подсказка ', 'Hint ') + list.length + TV.L(' из ', ' of ') + Who.MAX_HINTS,
      text: list[list.length - 1] } };
    changed();
  }

  function doAnswer(yes, by) {
    if (!G || G.phase !== 'play' || G.cfg.mode !== 'classic' || !G.turn || G.verify) { return; }
    var t = now();
    if (t - live.lastAns < 1500) { return; }          /* several phones answering the same question count once */
    live.lastAns = t;
    var was = G.turn, r = Who.answer(G, yes, t, online);
    live.ans = { yes: yes, until: t + 1600, who: was };
    TV.sfx(yes ? 'good' : 'bad');
    if (r === 'pass') { TV.toast(TV.L('«Нет» — ходит ', '“No” — next turn: ') + nameOf(G.turn)); }
    changed();
  }

  function passTurn(to) {
    if (!G || G.cfg.mode !== 'classic' || G.phase !== 'play' || G.verify) { return; }
    if (to && G.P[to] && !G.P[to].done) { G.turn = to; G.turnQ = 0; G.turnEnds = G.cfg.turnSec ? now() + G.cfg.turnSec * 1000 : 0; }
    else { Who.nextTurn(G, now(), online); }
    changed();
  }

  function showAgain(pids) {
    var list = [];
    for (var i = 0; i < pids.length; i++) {
      var p = G && G.P[pids[i]];
      if (p && p.card && !p.done && !live.shows[pids[i]]) { list.push(pids[i]); }
    }
    if (!list.length) { return 0; }
    startShow(list, 1.2);
    TV.toast(list.length === 1 ? nameOf(list[0]) + TV.L(', подними телефон ко лбу!', ', raise your phone to your forehead!') : TV.L('Все поднимают телефоны ко лбу!', 'Everyone, raise your phones to your foreheads!'));
    changed();
    return list.length;
  }

  function endRound() {
    if (!G || G.phase === 'over') { return; }
    for (var pid in live.shows) { if (live.shows.hasOwnProperty(pid)) { delete live.shows[pid]; } }
    live.notes = {}; live.deal = null; live.flash = null;
    Who.finishRound(G);
    stats.rounds++;
    if (G.cfg.mode === 'quick') {
      var rows = Who.standings(G);
      if (rows.length && (!stats.best || rows[0].pts > stats.best.n)) { stats.best = { n: rows[0].pts, name: rows[0].name }; }
    }
    saveStats();
    changed();
    var c = TV.current();
    if (c && c.name === 'game') { TV.replace('result'); }
  }

  function startGame(again) {
    var list = roomPlayers();
    if (again && G) {
      Who.nextRound(G);
      for (var i = 0; i < list.length; i++) { Who.addPlayer(G, list[i]); }
    } else {
      var cfg = Who.copy(prefs.cfg);
      cfg.festive = lobbyFestive();
      cfg.sets = chosenSets();
      G = Who.newGame(cfg, list, SETS, rng);
    }
    live = { shows: {}, notes: {}, deal: null, flash: null, ans: null, lastAns: 0 };
    inGame = true;
    if (G.cfg.mode === 'quick') { Who.setupQuick(G, rng, G.cfg.festive); Who.quickSettle(G); }
    else { Who.deal(G, SETS, rng, now()); }
    save();
    if (again) { TV.replace('game'); } else { TV.go('game'); }
    if (G.cfg.mode !== 'quick') { startDeal(); } else { changed(); }
  }

  function leaveGame() {
    inGame = false;
    G = null;
    live = { shows: {}, notes: {}, deal: null, flash: null, ans: null, lastAns: 0 };
    TV.store.remove('game');
    changed();
  }

  /* quick round */
  function quickGo() {
    if (!G || !G.quick || G.quick.phase !== 'ready') { return; }
    var who = Who.quickGuesser(G, G.quick.n);
    if (!who) { return; }
    G.quick.phase = 'count';
    startShow([who.pid], 1.5, function () {
      if (!G || !G.quick || G.quick.phase !== 'count') { return; }
      Who.quickStart(G, SETS, rng, now());
      TV.sfx('good');
      changed();
    }, 0);
    changed();
  }
  function quickMark(ok) {
    if (!G || !G.quick || G.quick.phase !== 'turn') { return; }
    Who.quickMark(G, ok, SETS, rng);
    live.ans = { yes: ok, until: now() + 900 };
    TV.sfx(ok ? 'good' : 'move');
    changed();
  }
  /* 1.0.1: the TV's buttons on the phones too — a majority of the phones presses them (party.js voteButtons) */
  function phoneVote(buttons, key, parent) {
    if (!phonesUsable() || !hub.room.players().length) { return null; }
    var nv = hub.room.voteButtons(buttons, { key: key });
    if (nv && parent) { el('div', 'who-vote', [nv.badge()], parent); }
    return nv;
  }
  function quickNext() {
    if (hub.room && hub.room.vote()) { hub.room.nextVote(null); }
    if (!G || !G.quick || G.quick.phase !== 'review') { return; }
    if (!Who.quickCommit(G)) { endRound(); return; }
    changed();
  }

  /* =============================================================== phones */
  var NONCE = Math.floor(Math.random() * 1e9).toString(36);
  var sent = {};    /* pid -> {json, id, answered} */
  var vseq = 0;

  function header() {
    var h = (G && G.cfg.festive) || (!G && lobbyFestive()) ? TV.L('❄ Кто я?', '❄ Who am I?') : TV.L('Кто я?', 'Who am I?');
    if (G && inGame) { h += G.cfg.mode === 'quick' ? TV.L(' · Быстрый раунд', ' · Quick round') : TV.L(' · Раунд ', ' · Round ') + G.round; }
    return h;
  }
  function scoreOf(pid) {
    if (!G || !G.P[pid] || !inGame) { return undefined; }
    var p = G.P[pid];
    return pts(p.total + (G.phase === 'over' ? 0 : p.pts));
  }

  function hintsText(p) {
    if (!p.hints) { return ''; }
    return TV.L(' Подсказки: ', ' Hints: ') + Who.hintsOf(p).join(' · ');
  }

  function cardView(pid, card, extra) {
    var v = { type: 'card', warn: TV.L('Сам не подглядывай!', 'Don\'t peek!'), hint: nameOf(pid) + TV.L(' — это', ' is'), word: card.t };
    if (card.s) { v.sub = card.s; }
    for (var k in extra) { if (extra.hasOwnProperty(k)) { v[k] = extra[k]; } }
    return v;
  }

  function raiseView(st, quick) {
    var v = { type: 'message', title: quick ? TV.L('Подними телефон ко лбу!', 'Raise your phone to your forehead!') : TV.L('Подними телефон ко лбу', 'Raise your phone to your forehead'),
      text: quick ? TV.L('Экраном от себя. Друзья объясняют — ты угадываешь.', 'Screen facing out. Your friends explain — you guess.') : TV.L('Экраном от себя — карточку увидят все, кроме тебя. Не подглядывай!', 'Screen facing out — everyone sees the card except you. Don\'t peek!') };
    v.icon = st.st === 'count' ? String(st.n) : '↑';
    v._k = st.st + st.n;
    return v;
  }

  function viewFor(pid) {
    var t = now();
    var s = live.shows[pid];
    if (s && G && G.P[pid]) {
      var st = showStage(s, t);
      if (st && st.st !== 'card') { return raiseView(st, G.phase === 'quick'); }
      if (st && G.P[pid].card) {
        return cardView(pid, G.P[pid].card, { timer: { seconds: s.sec }, _k: 'show' + s.t0 });
      }
    }
    var note = live.notes[pid];
    if (note && note.until > t) { return note.view; }
    if (!G || !inGame) {
      return { type: 'lobby', text: TV.L('Смотри на экран телевизора. Когда все подключатся, ведущий начнёт игру.', 'Watch the TV. When everyone has joined, the host starts the game.') };
    }
    var p = G.P[pid];
    if (!p) { return { type: 'lobby', title: TV.L('Ты в игре со следующего раунда', 'You play from the next round'), text: TV.L('Пока смотри и помогай отвечать на вопросы.', 'Meanwhile watch and help answer the questions.') }; }
    if (G.phase === 'deal') {
      return { type: 'message', icon: '↑', title: TV.L('Сейчас раздадим карточки', 'Cards are coming'), text: TV.L('Приготовься поднять телефон ко лбу экраном от себя.', 'Get ready to raise your phone to your forehead, screen facing out.') };
    }
    if (G.phase === 'over') { return overView(pid); }
    if (G.phase === 'quick') { return quickView(pid); }
    return playView(pid);
  }

  function playView(pid) {
    var p = G.P[pid], V = G.verify, mode = G.cfg.mode, opts = [];
    if (V) {
      var c = G.P[V.pid];
      if (V.pid === pid) {
        return { type: 'message', icon: '?', title: TV.L('Говори вслух, кто ты!', 'Say out loud who you are!'), text: TV.L('Остальные проверяют на своих телефонах.', 'The others check on their phones.') };
      }
      if (c && c.card) {
        return { type: 'choice', title: c.name + TV.L(' называет ответ', ' names the answer'), text: TV.L('На карточке — ', 'The card says ') + quoteCard(c.card) + TV.L('. Угадано?', '. Did they get it?'),
          options: [{ id: 'vote-yes', text: TV.L('Да, угадано', 'Yes, got it'), color: 'green' }, { id: 'vote-no', text: TV.L('Нет, мимо', 'No, wrong'), color: 'red' }] };
      }
    }
    var hintOk = G.cfg.hints && p.hints < Who.MAX_HINTS;
    var gotLine = G.cfg.endless && p.got.length ? TV.L('Угадано карточек: ', 'Cards guessed: ') + p.got.length + '. ' : '';
    if (p.done) {
      var head = p.done === 'gave' ? TV.L('Ты был(а): ', 'You were: ') + p.card.t : TV.L('Угадано: ', 'Guessed: ') + p.card.t;
      if (mode === 'classic' && G.turn) {
        return { type: 'choice', title: head, text: TV.L('Ходит ', 'Turn: ') + nameOf(G.turn) + TV.L(' — отвечай вслух. Можно жать тут: телевизор посчитает вопрос.', ' — answer out loud. You can also tap here: the TV counts the question.'),
          options: [{ id: 'yes', text: TV.L('Да', 'Yes'), color: 'green' }, { id: 'no', text: TV.L('Нет', 'No'), color: 'red' }, { id: 'remind', text: TV.L('Напомнить, кто ' + nameOf(G.turn), 'Remind me who ' + nameOf(G.turn) + ' is'), color: 'blue' }] };
      }
      return { type: 'message', state: p.done === 'gave' ? 'neutral' : 'good', title: head,
        text: (p.place ? ord(p.place) + TV.L(' место · ', ' place · ') : '') + pts(p.pts) + TV.L('\nПомогай остальным — отвечай на их вопросы.', '\nHelp the others — answer their questions.') };
    }
    if (mode === 'classic') {
      if (G.turn === pid) {
        opts.push({ id: 'know', text: TV.L('Я знаю, кто я!', 'I know who I am!'), color: 'green' });
        opts.push({ id: 'pass', text: TV.L('Передать ход', 'Pass the turn'), color: 'gray' });
        if (hintOk) { opts.push({ id: 'hint', text: TV.L('Подсказка (−1 очко)', 'Hint (−1 point)'), color: 'yellow' }); }
        opts.push({ id: 'again', text: TV.L('Покажите меня ещё раз', 'Show me to them again'), color: 'blue' });
        if (G.cfg.giveUp) { opts.push({ id: 'giveup', text: TV.L('Сдаюсь', 'I give up'), color: 'red' }); }
        return { type: 'choice', title: TV.L('Твой ход · вопросов: ', 'Your turn · questions: ') + G.turnQ, text: TV.L('Спрашивай про себя: «Я человек?», «Я живу в лесу?»…', 'Ask about yourself: “Am I a person?”, “Do I live in a forest?”…') + hintsText(p), options: opts };
      }
      opts.push({ id: 'yes', text: TV.L('Да', 'Yes'), color: 'green' });
      opts.push({ id: 'no', text: TV.L('Нет', 'No'), color: 'red' });
      if (G.turn) { opts.push({ id: 'remind', text: TV.L('Напомнить, кто ' + nameOf(G.turn), 'Remind me who ' + nameOf(G.turn) + ' is'), color: 'blue' }); }
      opts.push({ id: 'again', text: TV.L('Покажите меня ещё раз', 'Show me to them again'), color: 'gray' });
      return { type: 'choice', title: G.turn ? TV.L('Ходит ', 'Turn: ') + nameOf(G.turn) : TV.L('Жди своего хода', 'Wait for your turn'),
        text: TV.L('Отвечай вслух: да или нет. Можно жать тут — телевизор посчитает вопрос.', 'Answer out loud: yes or no. You can also tap here — the TV counts the question.') + hintsText(p), options: opts };
    }
    opts.push({ id: 'know', text: TV.L('Я знаю, кто я!', 'I know who I am!'), color: 'green' });
    if (hintOk) { opts.push({ id: 'hint', text: TV.L('Подсказка (−1 очко)', 'Hint (−1 point)'), color: 'yellow' }); }
    opts.push({ id: 'again', text: TV.L('Покажите меня ещё раз', 'Show me to them again'), color: 'blue' });
    if (G.cfg.giveUp) { opts.push({ id: 'giveup', text: TV.L('Сдаюсь', 'I give up'), color: 'red' }); }
    return { type: 'choice', title: TV.L('Спрашивай!', 'Ask away!'), text: gotLine + TV.L('Задавай вопросы про себя кому угодно. Догадался — жми «Я знаю!» и говори вслух.', 'Ask anyone questions about yourself. Got it? Tap “I know!” and say it out loud.') + hintsText(p), options: opts };
  }

  function quickView(pid) {
    var Q = G.quick, p = G.P[pid];
    if (Q.phase === 'ready' || Q.phase === 'count') {
      var who = Who.quickGuesser(G, Q.n);
      if (who && who.pid === pid) {
        if (Q.phase === 'count') { return { type: 'message', icon: '↑', title: TV.L('Подними телефон ко лбу!', 'Raise your phone to your forehead!'), text: TV.L('Экраном от себя.', 'Screen facing out.') }; }
        return { type: 'choice', title: TV.L('Ты угадываешь!', 'You\'re guessing!'), text: TV.L('Нажми «Готов» и подними телефон ко лбу экраном от себя. Друзья объясняют слова — ты угадываешь. ', 'Tap “Ready” and raise your phone to your forehead, screen facing out. Your friends explain the words — you guess. ') +
          G.cfg.quickSec + TV.L(' секунд!', ' seconds!'), options: [{ id: 'ready', text: TV.L('Готов, поехали!', 'Ready, let\'s go!'), color: 'green' }] };
      }
      return { type: 'message', icon: '★', title: who ? TV.L('Угадывает ', 'Guessing: ') + nameOf(who.pid) : TV.L('Готовимся', 'Getting ready'),
        text: who && G.cfg.teams && p.team !== who.team ? TV.L('Ходит команда «', 'Team “') + Q.teams[who.team].name + TV.L('». Следи, чтобы объясняли честно.', '” is playing. Make sure they explain fairly.') :
          TV.L('Объясняй слова, но не называй их! Слово будет на твоём телефоне.', 'Explain the words, but don\'t say them! The word will be on your phone.') };
    }
    if (Q.phase === 'turn') {
      var T = Q.turn, left = Math.max(1, Math.ceil((T.endsAt - now()) / 1000));
      var mine = T.pid === pid, mate = !G.cfg.teams || p.team === T.team;
      if (!T.card) { return { type: 'message', title: TV.L('Карточки кончились', 'Out of cards'), text: TV.L('Ждём конца хода.', 'Waiting for the end of the turn.') }; }
      if (mine || mate) {
        var acts = [{ id: 'ok', text: TV.L('✓ Угадано', '✓ Got it'), color: 'green' }, { id: 'skip', text: TV.L('Пропуск', 'Skip'), color: 'gray' }];
        var v = mine ? cardView(pid, T.card, { actions: acts, hint: TV.L('Угадывает ', 'Guessing: ') + nameOf(pid), warn: TV.L('Экраном к друзьям!', 'Screen to your friends!') }) :
          { type: 'card', warn: TV.L('Объясняй, не называя слово', 'Explain without saying the word'), hint: TV.L('Угадывает ', 'Guessing: ') + nameOf(T.pid), word: T.card.t, actions: acts };
        if (!mine && T.card.s) { v.sub = T.card.s; }
        v.timer = { seconds: left };
        v._id = 'q' + NONCE + '-' + Q.n + '-' + T.k;
        return v;
      }
      return { type: 'message', icon: '★', title: TV.L('Угадывает ', 'Guessing: ') + nameOf(T.pid), text: TV.L('Ходит команда «', 'Team “') + Q.teams[T.team].name + TV.L('». Следи за честностью!', '” is playing. Keep it fair!') };
    }
    if (Q.phase === 'review') {
      var R = Q.turn;
      return { type: 'message', icon: '✓', title: TV.L('Время вышло!', 'Time is up!'), text: nameOf(R.pid) + TV.L(': угадано ', ': guessed ') + Who.quickScore(R) + TV.L('\nСмотри на телевизор.', '\nWatch the TV.') };
    }
    return { type: 'lobby' };
  }

  function overView(pid) {
    var rows = Who.standings(G), me = null;
    for (var i = 0; i < rows.length; i++) { if (rows[i].id === pid) { me = rows[i]; } }
    if (!me) { return { type: 'lobby', title: TV.L('Раунд окончен', 'Round over'), text: TV.L('Смотри результаты на телевизоре.', 'The results are on the TV.') }; }
    var line = G.cfg.mode === 'quick' ? TV.L('Угадано слов: ', 'Words guessed: ') + me.pts : (me.card ? TV.L('Ты был(а): ', 'You were: ') + me.card.t : '');
    return { type: 'message', state: me.rank === 1 ? 'good' : 'neutral', icon: me.rank === 1 ? '★' : String(me.rank),
      title: me.rank === 1 ? TV.L('Первое место!', 'First place!') : ord(me.rank) + TV.L(' место', ' place'), text: line + '\n' + pts(me.pts) + TV.L(' за раунд · всего ', ' this round · total ') + me.total };
  }

  function push(pid) {
    if (!hub.room) { return; }
    var v = viewFor(pid);
    v.header = header();
    var sc = scoreOf(pid);
    if (sc !== undefined) { v.score = sc; }
    var fixed = v._id; delete v._id;
    var json = JSON.stringify(v), prev = sent[pid];
    if (prev && prev.json === json && !prev.answered && (!fixed || prev.id === fixed)) { return; }
    delete v._k;
    var id = fixed || ('v' + NONCE + '-' + (++vseq));
    if (fixed && prev && prev.id === fixed) { return; }
    v.id = id;
    sent[pid] = { json: json, id: id, answered: false };
    hub.room.send(pid, v);
  }

  function syncPhones() {
    if (!hub.room) { return; }
    var list = roomPlayers();
    for (var i = 0; i < list.length; i++) { push(list[i].id); }
  }

  function onPhoneEvent(player, ev) {
    var pid = player.id, s = sent[pid];
    if (!s || ev.view_id !== s.id) { return; }        /* an old screen */
    s.answered = true;
    var val = ev.value;
    if (!G || !inGame) { syncPhones(); return; }
    if (G.phase === 'quick') {
      var Q = G.quick;
      if (val === 'ready' && Q.phase === 'ready') { var w = Who.quickGuesser(G, Q.n); if (w && w.pid === pid) { quickGo(); } }
      else if ((val === 'ok' || val === 'skip') && Q.phase === 'turn') { quickMark(val === 'ok'); }
      syncPhones();
      return;
    }
    if (G.phase !== 'play') { syncPhones(); return; }
    if (val === 'vote-yes' || val === 'vote-no') {
      var r = Who.vote(G, pid, val === 'vote-yes', voters());
      if (r !== null && G.verify) { finishClaim(G.verify.pid, r); }
      else { changed(); }
      return;
    }
    if (val === 'know') { startClaim(pid); }
    else if (val === 'pass') { if (G.turn === pid) { passTurn(); } }
    else if (val === 'hint') { doHint(pid); }
    else if (val === 'again') { if (!showAgain([pid])) { syncPhones(); } }
    else if (val === 'giveup') { if (G.cfg.giveUp) { doGiveUp(pid); } }
    else if (val === 'yes' || val === 'no') { if (G.turn !== pid) { doAnswer(val === 'yes', pid); } }
    else if (val === 'remind') { if (G.turn && G.turn !== pid && !showAgain([G.turn])) { syncPhones(); } }
    syncPhones();
    dirty = true; flushPaint();
  }

  /* ================================================================ UI bits */
  function noteEl(pid, cls, parent) {
    var n = el('div', 'note ' + (cls || ''), null, parent);
    n.style.setProperty('--c', colorOf(pid));
    el('span', 'note-letter', (nameOf(pid).charAt(0) || '?').toUpperCase(), n);
    return n;
  }
  function hubChip() { var c = el('div', 'tv-chip hub-chip', hubLabel()); c.setAttribute('data-hubchip', ''); return c; }
  function paintHubChips(root) {
    var list = root.querySelectorAll('[data-hubchip]');
    for (var i = 0; i < list.length; i++) { list[i].textContent = hubLabel(); list[i].classList.toggle('is-off', !phonesUsable()); }
  }
  function fmtTime(sec) { sec = Math.max(0, Math.ceil(sec)); var m = Math.floor(sec / 60), s = sec % 60; return m + ':' + (s < 10 ? '0' : '') + s; }

  /* =================================================================== home */
  screen('home', {
    render: function (root) {
      var self = this;
      self.root = root;
      var right = el('div', 'tv-row');
      right.appendChild(TV.langButton('tv-btn--small home-lang'));   /* Language: English / Язык: Русский — saved, reloads */
      right.appendChild(hubChip());
      var ui = TV.layout(root, { right: right, hints: [['◀ ▶ ▲ ▼', TV.L('выбор', 'select')], ['OK', TV.L('открыть', 'open')], [TV.L('Назад', 'Back'), TV.L('выход', 'exit')]] });
      var home = el('div', 'home', null, ui.body);
      var left = el('div', 'home-left', null, home);
      art('home-art', ART.hero, left);
      var h = el('h1', 'home-title', null, left);
      h.appendChild(document.createTextNode(TV.L('Кто ', 'Who ')));
      el('b', '', TV.L('я?', 'am I?'), h);
      el('p', 'tv-lead home-lead', TV.L('Карточка — на телефоне у тебя на лбу. Все видят, кто ты, кроме тебя. Спрашивай и угадывай!', 'Your card is on the phone on your forehead. Everyone can see who you are — except you. Ask and guess!'), left);
      var links = el('div', 'home-links', null, left);
      links.appendChild(TV.button(TV.L('Как играть', 'How to play'), function () { TV.go('how'); }, '', { id: 'how' }));
      links.appendChild(TV.button(TV.L('Настройки', 'Settings'), function () { TV.go('prefs'); }, '', { id: 'prefs' }));

      var saved = savedGame(), ny = nyVisible();
      self.ny = ny;
      var col = el('div', 'home-right' + (ny ? ' has-ny' : '') + (saved ? ' has-resume' : ''), null, home);
      self.warn = el('div', 'home-warn', null, col);
      if (saved) {
        var res = el('div', 'resume', [el('div', 'resume-title', TV.L('Продолжить игру', 'Continue the game')), el('div', 'resume-sub', resumeLine(saved.G))], col);
        focusable(res, 'resume', true);
        res.addEventListener('click', function () { resume(); });
      }
      if (ny) { col.appendChild(nyTile(!saved && prefs.festive)); }
      for (var i = 0; i < Who.MODE_ORDER.length; i++) {
        var m = Who.MODE_ORDER[i];
        col.appendChild(modeTile(m, !saved && !(ny && prefs.festive) && m === prefs.cfg.mode, ny));
      }
      self.paint();
    },
    paint: function () {
      paintHubChips(this.root);
      TV.clear(this.warn);
      this.warn.className = 'home-warn' + (hub.state === 'off' || (hub.state !== 'checking' && !phonesUsable()) ? ' is-on' : '');
      if (this.warn.className.indexOf('is-on') >= 0) {
        el('b', '', TV.L('Нужны телефоны.', 'Phones needed.'), this.warn);
        this.warn.appendChild(document.createTextNode(TV.L(' Хаб ', ' The hub ') + (window.Party ? Party.url().replace(/^https?:\/\//, '') : '') + TV.L(' не отвечает — игра откроется, когда он появится.', ' is not answering — the game opens when it is back.')));
      }
    },
    onShow: function () { if (nyVisible() !== this.ny) { TV.refresh(); return; } this.paint(); },
    onHub: function () { this.paint(); }
  });

  function resumeLine(g) {
    var names = [];
    for (var i = 0; i < g.seq.length && i < 4; i++) { names.push(g.P[g.seq[i]].name); }
    return Who.MODES[g.cfg.mode].title + ' · ' + names.join(', ') + (g.seq.length > 4 ? TV.L(' и ещё ', ' and ') + (g.seq.length - 4) : '');
  }

  function needHub(then) {
    if (phonesUsable()) { then(); return; }
    TV.dialog({ title: TV.L('Нужны телефоны', 'Phones needed'), text: TV.L('В «Кто я?» карточка показывается на телефоне у лба. Хаб ', 'In Who am I? the card is shown on the phone at your forehead. The hub ') +
      (window.Party ? Party.url().replace(/^https?:\/\//, '') : '') + TV.L(' не отвечает — проверьте, что он запущен и телевизор в той же сети.', ' is not answering — check that it is running and the TV is on the same network.'),
      buttons: [{ label: TV.L('Проверить ещё раз', 'Check again'), primary: true, onPick: function () {
        hubCheck(function (ok) { if (ok) { TV.toast(TV.L('Хаб на связи', 'Hub connected')); } else { TV.toast(TV.L('Хаб не отвечает', 'The hub is not answering')); } });
      } }, { label: TV.L('Закрыть', 'Close') }] });
  }

  function openLobby(mode, festive) {
    needHub(function () {
      var go = function () {
        prefs.festive = !!festive;
        if (mode) { prefs.cfg.mode = mode; }
        if (festive) { prefs.setsNY = ['newyear']; }
        savePrefs();
        leaveGame();
        TV.go('lobby');
      };
      if (savedGame()) {
        TV.dialog({ title: TV.L('Начать заново?', 'Start over?'), text: TV.L('Незаконченная игра будет закрыта.', 'The unfinished game will be closed.'),
          buttons: [{ label: TV.L('Отмена', 'Cancel'), primary: true }, { label: TV.L('Новая игра', 'New game'), onPick: go }] });
      } else { go(); }
    });
  }

  function resume() {
    var s = savedGame();
    if (!s) { TV.refresh(); return; }
    needHub(function () {
      if (hub.code && s.code !== hub.code) {
        TV.store.remove('game');
        TV.dialog({ title: TV.L('Комната закрылась', 'The room closed'), text: TV.L('Хаб создал новую комнату — игрокам нужно войти заново. Начните новую игру.', 'The hub created a new room — players need to join again. Start a new game.'), buttons: [{ label: TV.L('Понятно', 'Got it'), primary: true, onPick: function () { TV.refresh(); } }] });
        return;
      }
      G = s.G; inGame = true;
      live = { shows: {}, notes: {}, deal: null, flash: null, ans: null, lastAns: 0 };
      prefs.festive = !!G.cfg.festive;
      if (G.phase === 'quick' && G.quick && (G.quick.phase === 'turn')) { Who.quickEnd(G); }
      if (G.phase === 'quick' && G.quick && G.quick.phase === 'count') { G.quick.phase = 'ready'; }
      if (G.verify) { G.verify.at = now(); }
      var list = roomPlayers();
      for (var i = 0; i < list.length; i++) { if (!G.P[list[i].id]) { joined(list[i]); } }
      TV.go('lobby');
      if (G.phase === 'over') { TV.go('result'); }
      else {
        TV.go('game');
        if (G.phase === 'deal') { startDeal(); }
      }
      sent = {};
      changed();
    });
  }

  function modeTile(m, autofocus, short) {
    var d = Who.MODES[m];
    var t = el('div', 'mode-tile', [art('mode-mark', ART.modes[m]), el('div', 'mode-text', [el('div', 'mode-title', d.title), el('div', 'mode-sub', short ? SHORT[m] : d.sub)])]);
    focusable(t, 'mode-' + m, autofocus);
    t.addEventListener('click', function () { openLobby(m, false); });
    return t;
  }
  var SHORT = { classic: TV.L('По очереди: «да» — спрашивай ещё, «нет» — ход дальше', 'Take turns: “yes” — ask again, “no” — the turn moves on'), free: TV.L('Без очереди — кто первым угадает', 'No turns — who guesses first?'), quick: TV.L('60 секунд: друзья объясняют, ты угадываешь', '60 seconds: your friends explain, you guess') };

  function nyTile(autofocus) {
    var t = el('div', 'mode-tile mode-tile--ny');
    var snow = el('div', 'ny-tile-snow', null, t);
    snow.innerHTML = snowHtml(14, 'ny-tflake', true);
    var mark = el('div', 'mode-mark mode-mark--ny', null, t);
    mark.innerHTML = ART.flake;
    el('div', 'mode-text', [el('div', 'mode-title', TV.L('Новогодний «Кто я?»', 'Christmas Who am I?')), el('div', 'mode-sub', TV.L('Праздничные персонажи — сюрприз', 'Festive characters — a surprise'))], t);
    focusable(t, 'mode-ny', autofocus);
    t.addEventListener('click', function () { openLobby(null, true); });
    return t;
  }

  /* ================================================================ how-to */
  screen('how', {
    render: function (root) {
      var ui = TV.layout(root, { sub: TV.L('Как играть', 'How to play'), hints: [['OK', TV.L('понятно', 'got it')], [TV.L('Назад', 'Back'), TV.L('меню', 'menu')]] });
      var wrap = el('div', 'how', null, ui.body);
      var steps = [
        ['1', TV.L('Подключите телефоны', 'Connect your phones'), TV.L('Наведите камеру на QR-код на телевизоре и впишите имя. Играют от 2 до 12 человек.', 'Point the camera at the QR code on the TV and type your name. 2 to 12 players.')],
        ['2', TV.L('Телефон — ко лбу', 'Phone to your forehead'), TV.L('По команде телевизора поднимите телефоны экраном от себя: карточку видят все, кроме вас. Через несколько секунд она спрячется.', 'When the TV says so, raise your phones with the screen facing out: everyone sees your card except you. After a few seconds it hides.')],
        ['3', TV.L('Спрашивайте', 'Ask questions'), TV.L('Задавайте вопросы, на которые отвечают «да» или «нет»: «Я человек?», «Я из мультика?». Остальные отвечают вслух.', 'Ask yes-or-no questions: “Am I a person?”, “Am I from a cartoon?”. The others answer out loud.')],
        ['4', TV.L('Угадали — жмите «Я знаю!»', 'Got it? Tap “I know!”'), TV.L('Скажите ответ вслух — остальные подтвердят на телефонах. Кто угадал раньше, получает больше очков.', 'Say the answer out loud — the others confirm on their phones. The sooner you guess, the more points you get.')]
      ];
      for (var i = 0; i < steps.length; i++) {
        el('div', 'how-step', [el('div', 'how-num', steps[i][0]), el('div', 'how-title', steps[i][1]), el('p', 'how-text', steps[i][2])], wrap);
      }
      var more = el('div', 'how-more', null, ui.body);
      el('p', 'how-note', null, more).innerHTML = TV.L('<b>Забыли, кто есть кто?</b> Выберите игрока на телевизоре → «Показать ещё раз», или игрок сам жмёт «Покажите меня ещё раз». ', '<b>Forgot who is who?</b> Pick the player on the TV → “Show again”, or the player taps “Show me to them again”. ') +
        TV.L('<b>Режимы:</b> «По кругу» — классика, «Все сразу» — без очереди, «Быстрый раунд» — один угадывает слова за 60 секунд, команда объясняет.', '<b>Modes:</b> “Round the circle” — the classic, “Free for all” — no turns, “Quick round” — one player guesses words for 60 seconds while the team explains.');
      more.appendChild(TV.button(TV.L('Понятно', 'Got it'), function () { TV.back(); }, 'tv-btn--primary', { autofocus: true, id: 'ok' }));
    }
  });

  /* ============================================================== settings */
  screen('prefs', {
    render: function (root) {
      var self = this;
      self.root = root;
      var ui = TV.layout(root, { sub: TV.L('Настройки', 'Settings'), hints: [['◀ ▶ ▲ ▼', TV.L('выбор', 'select')], ['OK', TV.L('изменить', 'change')], [TV.L('Назад', 'Back'), TV.L('меню', 'menu')]] });
      var box = el('div', 'prefs', null, ui.body);
      var list = el('div', 'prefs-list', null, box);
      function row(label, note, id, fn, autofocus) {
        var b = el('div', 'tv-btn tv-btn--wide tv-btn--left', [label, el('span', 'tv-btn-note', note)], list);
        focusable(b, id, autofocus);
        b.addEventListener('click', function () { fn(b); });
        return b;
      }
      row(TV.L('Звук', 'Sound'), TV.sound() ? TV.L('включён', 'on') : TV.L('выключен', 'off'), 'sound', function (b) {
        var on = TV.sound(!TV.sound());
        b.querySelector('.tv-btn-note').textContent = on ? TV.L('включён', 'on') : TV.L('выключен', 'off');
        if (on) { TV.sfx('good'); }
      }, true);
      list.appendChild(TV.langButton('tv-btn--wide tv-btn--left'));
      self.hubBtn = row(TV.L('Телефоны', 'Phones'), '', 'hub', function () { hubCheck(function (ok) { TV.toast(ok ? TV.L('Хаб на связи', 'Hub connected') : TV.L('Хаб не отвечает', 'The hub is not answering')); }); });
      row(TV.L('Новогодний режим', 'Festive mode'), NY_MODES[nyMode()], 'nymode', function (b) {
        var m = NY_NEXT[nyMode()];
        TV.store.set('nymode', m);
        b.querySelector('.tv-btn-note').textContent = NY_MODES[m];
        TV.toast(m === 'auto' ? TV.L('Сам появится с 1 декабря по 15 января', 'Appears by itself from 1 December to 15 January') : (m === 'on' ? TV.L('Новогодний «Кто я?» — на главном экране', 'Christmas Who am I? is on the home screen') : TV.L('Новогодний режим спрятан', 'Festive mode is hidden')));
      });
      row(TV.L('Снег', 'Snow'), snowOn() ? TV.L('идёт', 'falling') : TV.L('выключен', 'off'), 'snow', function (b) {
        var on = !snowOn();
        TV.store.set('snow', on);
        b.querySelector('.tv-btn-note').textContent = on ? TV.L('идёт', 'falling') : TV.L('выключен', 'off');
      });
      row(TV.L('Статистика', 'Statistics'), TV.L('сбросить', 'reset'), 'reset', function () {
        TV.dialog({ title: TV.L('Сбросить статистику?', 'Reset the statistics?'), text: TV.L('Счётчики раундов и рекорд быстрого раунда обнулятся.', 'Round counters and the quick round record will be reset.'),
          buttons: [{ label: TV.L('Отмена', 'Cancel'), primary: true }, { label: TV.L('Сбросить', 'Reset'), onPick: function () { TV.store.remove('stats'); stats = loadStats(); TV.refresh(); } }] });
      });
      var side = el('div', 'prefs-side', null, box);
      el('div', 'tv-eyebrow', TV.L('Статистика', 'Statistics'), side);
      var st = el('div', 'tv-stats', null, side);
      function stat(v, l) { el('div', 'tv-stat', [el('div', 'tv-stat-value', v), el('div', 'tv-stat-label', l)], st); }
      stat(String(stats.rounds), Who.plural(stats.rounds, TV.L('раунд', 'round'), TV.L('раунда', 'rounds'), TV.L('раундов', 'rounds')));
      stat(String(stats.guessed), TV.L('угадано', 'guessed'));
      stat(stats.best ? String(stats.best.n) : '—', TV.L('рекорд быстрого', 'quick round record') + (stats.best ? ' · ' + stats.best.name : ''));
      self.info = el('div', 'prefs-info', null, side);
      self.paint();
    },
    paint: function () {
      this.hubBtn.querySelector('.tv-btn-note').textContent = hub.state === 'checking' ? TV.L('проверяем…', 'checking…') : (phonesUsable() ? TV.L('хаб на связи · проверить', 'hub connected · check') : TV.L('хаб не отвечает · проверить', 'hub not answering · check'));
      TV.clear(this.info);
      var total = 0, vis = visibleSets();
      for (var i = 0; i < vis.length; i++) { total += vis[i].cards.length; }
      el('div', '', TV.L('Карточек: ', 'Cards: ') + total + TV.L(' в ', ' in ') + vis.length + TV.L(' наборах', ' sets') + (packSource !== 'bundled' ? TV.L(' (часть — с хаба)', ' (some from the hub)') : '') + '.', this.info);
      el('div', '', TV.L('Новогодний режим «авто»: с 1 декабря по 15 января.', 'Festive mode “auto”: from 1 December to 15 January.'), this.info);
      el('div', 'nowrap', TV.L('Хаб: ', 'Hub: ') + (window.Party ? Party.url().replace(/^https?:\/\//, '') : '—') + (hub.code ? TV.L(' · комната ', ' · room ') + hub.code : ''), this.info);
    },
    onHub: function () { this.paint(); }
  });

  /* ================================================================= lobby */
  var SHOW_OPTS = [5, 10, 15, 20];
  function cycle(list, v) { var i = list.indexOf(v); return list[(i + 1) % list.length]; }
  var OPTIONS = {
    showSec: { label: TV.L('Показ карточки', 'Card shown for'), list: [5, 10, 15, 20], fmt: function (v) { return v + TV.L(' секунд', ' seconds'); } },
    turnSec: { label: TV.L('Время хода', 'Turn time'), list: [0, 30, 60, 90, 120], fmt: function (v) { return v ? v + TV.L(' секунд', ' seconds') : TV.L('без таймера', 'no timer'); } },
    passOnNo: { label: TV.L('«Нет» — ход дальше', '“No” passes the turn'), list: [true, false], fmt: function (v) { return v ? TV.L('да', 'yes') : TV.L('нет, спрашивай дальше', 'no, keep asking'); } },
    roundMin: { label: TV.L('Время раунда', 'Round time'), list: [0, 3, 5, 10, 15], fmt: function (v) { return v ? v + TV.L(' минут', ' minutes') : TV.L('пока все не угадают', 'until everyone guesses'); } },
    endless: { label: TV.L('Угадал — и дальше', 'Guessed — and then'), list: [false, true], fmt: function (v) { return v ? TV.L('новая карточка', 'a new card') : TV.L('выбывает', 'out of the round'); } },
    hints: { label: TV.L('Подсказки', 'Hints'), list: [true, false], fmt: function (v) { return v ? TV.L('можно, −1 очко', 'allowed, −1 point') : TV.L('выключены', 'off'); } },
    giveUp: { label: TV.L('Можно сдаться', 'Giving up allowed'), list: [false, true], fmt: function (v) { return v ? TV.L('да', 'yes') : TV.L('нет', 'no'); } },
    quickSec: { label: TV.L('Время хода', 'Turn time'), list: [45, 60, 90], fmt: function (v) { return v + TV.L(' секунд', ' seconds'); } },
    laps: { label: TV.L('Кругов', 'Laps'), list: [1, 2, 3], fmt: function (v) { return v === 1 ? TV.L('каждый угадывает 1 раз', 'everyone guesses once') : TV.L('каждый угадывает ', 'everyone guesses ') + v + TV.L(' раза', ' times'); } },
    teams: { label: TV.L('Команды', 'Teams'), list: [0, 2, 3], fmt: function (v) { return v ? v + TV.L(' команды', ' teams') : TV.L('каждый сам за себя', 'every player for themselves'); } }
  };
  var MAIN_OPT = { classic: 'turnSec', free: 'roundMin', quick: 'teams' };
  var RULE_OPTS = { classic: ['turnSec', 'passOnNo', 'showSec', 'hints', 'giveUp'], free: ['roundMin', 'endless', 'showSec', 'hints', 'giveUp'], quick: ['quickSec', 'laps', 'teams'] };

  function optRow(key, parent, id) {
    var o = OPTIONS[key];
    var b = el('div', 'tv-btn tv-btn--wide tv-btn--left set-btn', [el('span', 'set-label', o.label), el('span', 'tv-btn-note', o.fmt(prefs.cfg[key]))], parent);
    focusable(b, id || ('opt-' + key));
    b.addEventListener('click', function () {
      prefs.cfg[key] = cycle(o.list, prefs.cfg[key]);
      savePrefs();
      b.querySelector('.tv-btn-note').textContent = o.fmt(prefs.cfg[key]);
    });
    return b;
  }
  function setsLine() {
    var ids = chosenSets(), names = [], n = Who.poolOf(SETS, ids).length;
    for (var i = 0; i < ids.length; i++) { var s = Who.findSet(SETS, ids[i]); if (s) { names.push(s.title); } }
    return (names.length > 2 ? names.length + ' ' + Who.plural(names.length, TV.L('набор', 'set'), TV.L('набора', 'sets'), TV.L('наборов', 'sets')) : names.join(', ')) + ' · ' + n;
  }

  screen('lobby', {
    render: function (root) {
      var self = this;
      self.root = root;
      if (G && !inGame) { G = null; }
      var fest = lobbyFestive();
      var right = el('div', 'tv-row');
      right.appendChild(hubChip());
      var ui = TV.layout(root, { sub: fest ? TV.L('Новогодняя игра', 'Christmas game') : TV.L('Сбор игроков', 'Players joining'), right: right,
        hints: [['◀ ▶ ▲ ▼', TV.L('выбор', 'select')], ['OK', TV.L('изменить', 'change')], [TV.L('OK на игроке', 'OK on a player'), TV.L('удалить', 'remove')], [TV.L('Назад', 'Back'), TV.L('закрыть', 'close')]] });
      if (fest) { inlineFlake(ui.title); }
      var wrap = el('div', 'lobby', null, ui.body);
      var qrBox = el('div', 'qr-card', null, wrap);
      self.qr = el('div', 'qr-img', null, qrBox);
      el('div', 'qr-label', TV.L('Код комнаты', 'Room code'), qrBox);
      self.code = el('div', 'qr-code', '', qrBox);
      self.url = el('div', 'qr-url', '', qrBox);
      var main = el('div', 'lobby-main', null, wrap);
      var head = el('div', 'lobby-head', null, main);
      self.count = el('h2', 'lobby-count', '', head);
      self.need = el('div', 'lobby-need', '', head);
      self.grid = el('div', 'lobby-players', null, main);
      self.tip = el('div', 'lobby-tip', null, main);
      el('b', '', TV.L('Совет: ', 'Tip: '), self.tip);
      self.tip.appendChild(document.createTextNode(TV.L('отключите на телефонах автоблокировку экрана — телефон будет у лба, а не в руке.', 'turn off auto-lock on the phones — the phone will be on your forehead, not in your hand.')));
      var sets = el('div', 'lobby-settings', null, main);
      var colA = el('div', 'lobby-col', null, sets), colB = el('div', 'lobby-col', null, sets);
      var mb = el('div', 'tv-btn tv-btn--wide tv-btn--left set-btn', [el('span', 'set-label', TV.L('Режим', 'Mode')), el('span', 'tv-btn-note', Who.MODES[prefs.cfg.mode].title)], colA);
      focusable(mb, 'opt-mode');
      mb.addEventListener('click', function () {
        prefs.cfg.mode = cycle(Who.MODE_ORDER, prefs.cfg.mode); savePrefs(); TV.refresh();
      });
      var sb = el('div', 'tv-btn tv-btn--wide tv-btn--left set-btn', [el('span', 'set-label', TV.L('Карточки', 'Cards')), el('span', 'tv-btn-note', setsLine())], colA);
      focusable(sb, 'opt-sets');
      sb.addEventListener('click', function () { TV.go('sets'); });
      var rb = el('div', 'tv-btn tv-btn--wide tv-btn--left set-btn', [el('span', 'set-label', TV.L('Правила', 'Rules')), el('span', 'tv-btn-note', TV.L('все настройки', 'all settings'))], colA);
      focusable(rb, 'opt-rules');
      rb.addEventListener('click', function () { TV.go('rules'); });
      if (prefs.cfg.mode !== 'quick') { optRow('showSec', colB); } else { optRow('quickSec', colB); }
      optRow(MAIN_OPT[prefs.cfg.mode], colB, 'opt-main');
      self.start = TV.button(TV.L('Начать игру', 'Start the game'), function () { self.go(); }, 'tv-btn--primary tv-btn--wide start-btn', { id: 'start', autofocus: true });
      colB.appendChild(self.start);
      self.paint();
    },
    go: function () {
      var n = roomPlayers().length;
      if (!phonesUsable()) { needHub(function () {}); return; }
      if (n < 2) { TV.toast(TV.L('Нужно хотя бы 2 игрока', 'At least 2 players are needed')); TV.sfx('bad'); return; }
      if (prefs.cfg.mode !== 'quick' && Who.poolOf(SETS, chosenSets()).length < n * 2) { TV.toast(TV.L('Мало карточек — добавьте наборы', 'Not enough cards — add more sets')); return; }
      startGame(false);
    },
    paint: function () {
      var self = this;
      paintHubChips(self.root);
      if (hub.joinUrl && self.qrFor !== hub.joinUrl) {
        TV.clear(self.qr);
        self.qr.appendChild(Party.qr(hub.joinUrl, 360, { margin: 2 }));
        self.qrFor = hub.joinUrl;
      }
      self.code.textContent = hub.code || '····';
      self.url.textContent = hub.joinUrl ? TV.L('или открой ', 'or open ') + Party.url().replace(/^https?:\/\//, '') : TV.L('Подключаемся к хабу…', 'Connecting to the hub…');
      var list = roomPlayers();
      self.count.textContent = TV.L('Игроки · ', 'Players · ') + list.length;
      self.need.textContent = list.length < 2 ? TV.L('Нужно хотя бы двое — сканируйте QR-код', 'At least two are needed — scan the QR code') : (list.length > 12 ? TV.L('Больше 12 — будет шумно, но можно', 'More than 12 — it\'ll be loud, but fine') : TV.L('Можно начинать, когда все в сборе', 'Start when everyone\'s here'));
      var keep = TV.focused(), keepId = keep && self.grid.contains(keep) ? keep.getAttribute('data-id') : null;
      TV.clear(self.grid);
      self.grid.classList.toggle('is-many', list.length > 8);
      if (!list.length) { el('div', 'lobby-empty', TV.L('Здесь появятся игроки', 'Players will appear here'), self.grid); }
      self.tip.style.display = list.length > 8 ? 'none' : '';
      for (var i = 0; i < list.length; i++) { self.grid.appendChild(lobbyPlayer(list[i])); }
      self.start.classList.toggle('is-dim', list.length < 2);
      if (keepId && !TV.dialogOpen()) {
        if (!TV.focus('[data-id="' + keepId + '"]', true)) { TV.focus('[data-id="start"]', true); }
      }
    },
    onShow: function () { if (G && !inGame) { G = null; } this.paint(); },
    onHub: function () { this.paint(); },
    onState: function () { this.paint(); },
    onKey: function (key) {
      if (key === K.BACK && roomPlayers().length) {
        TV.dialog({ title: TV.L('Выйти в меню?', 'Back to the menu?'), text: TV.L('Телефоны останутся подключены — комната будет ждать.', 'The phones stay connected — the room will wait.'),
          buttons: [{ label: TV.L('Остаться', 'Stay'), primary: true }, { label: TV.L('В меню', 'Menu'), onPick: function () { TV.back(); } }] });
        return true;
      }
      return false;
    }
  });

  function lobbyPlayer(p) {
    var tile = el('div', 'pl' + (p.online === false ? ' is-off' : ''));
    tile.style.setProperty('--c', colorOf(p.id));
    el('span', 'pl-dot', null, tile);
    el('span', 'pl-name', p.name, tile);
    focusable(tile, 'pl-' + p.id);
    tile.addEventListener('click', function () {
      TV.dialog({ title: p.name, text: p.online === false ? TV.L('Телефон сейчас не на связи.', 'The phone is offline right now.') : TV.L('Игрок подключён.', 'The player is connected.'),
        buttons: [{ label: TV.L('Оставить', 'Keep'), primary: true }, { label: TV.L('Удалить из игры', 'Remove from the game'), onPick: function () { dropPlayer(p.id, true); TV.toast(p.name + TV.L(' удалён(а)', ' removed')); } }] });
    });
    return tile;
  }

  /* rules: every option of the chosen mode */
  screen('rules', {
    render: function (root) {
      var m = prefs.cfg.mode;
      var ui = TV.layout(root, { sub: TV.L('Правила · ', 'Rules · ') + Who.MODES[m].title, hints: [['▲ ▼', TV.L('выбор', 'select')], ['OK', TV.L('изменить', 'change')], [TV.L('Назад', 'Back'), TV.L('готово', 'done')]] });
      var box = el('div', 'rules', null, ui.body);
      var list = el('div', 'rules-list', null, box);
      var keys = RULE_OPTS[m];
      for (var i = 0; i < keys.length; i++) { var b = optRow(keys[i], list); if (!i) { b.setAttribute('data-autofocus', ''); } }
      list.appendChild(TV.button(TV.L('Готово', 'Done'), function () { TV.back(); }, 'tv-btn--primary tv-btn--wide', { id: 'done' }));
      var side = el('div', 'rules-side', null, box);
      el('div', 'tv-eyebrow', Who.MODES[m].title, side);
      el('p', 'tv-lead', Who.MODES[m].sub, side);
      el('p', 'rules-note', m === 'quick' ? TV.L('Слово видят на лбу угадывающего и на телефонах тех, кто объясняет. ✓ и «Пропуск» жмут на любом из этих телефонов или пультом: OK — угадано, ▶ — пропуск.', 'The word is on the guesser’s forehead and on the explainers’ phones. ✓ and “Skip” can be tapped on any of these phones or on the remote: OK — got it, ▶ — skip.') :
        TV.L('Очки: первый угадавший получает столько очков, сколько игроков в раунде, следующий — на одно меньше. Каждая подсказка — минус очко.', 'Points: the first to guess gets as many points as there are players in the round, the next one point less. Every hint costs a point.'), side);
    },
    onShow: function () { }
  });

  /* card sets */
  screen('sets', {
    render: function (root) {
      var ui = TV.layout(root, { sub: TV.L('Карточки', 'Cards'), hints: [['◀ ▶ ▲ ▼', TV.L('выбор', 'select')], ['OK', TV.L('вкл / выкл', 'on / off')], [TV.L('Назад', 'Back'), TV.L('готово', 'done')]] });
      var grid = el('div', 'sets-grid', null, ui.body);
      var vis = visibleSets(), chosen = chosenSets();
      var self = this;
      var foot = el('div', 'sets-foot', null);
      self.total = el('div', 'sets-total', '', foot);
      for (var i = 0; i < vis.length; i++) {
        (function (s) {
          var on = chosen.indexOf(s.id) >= 0;
          var ex = [];
          for (var k = 0; k < s.cards.length && ex.length < 4; k += Math.max(1, Math.floor(s.cards.length / 4))) { ex.push(s.cards[k].t); }
          var t = el('div', 'set-tile' + (on ? ' is-on' : '') + (s.kind === 'season' ? ' set-tile--ny' : ''), [
            el('div', 'set-check', '✓'),
            el('div', 'set-title', s.title),
            /* the festive set never shows examples (the owner wants a surprise) */
            el('div', 'set-sub', s.cards.length + ' · ' + (s.kind === 'season' ? TV.L('праздничные персонажи — сюрприз', 'festive characters — a surprise') : ex.join(', ')))
          ], grid);
          focusable(t, 'set-' + s.id, i === 0);
          t.addEventListener('click', function () {
            var list = chosenSets().slice(), j = list.indexOf(s.id);
            if (j >= 0) {
              if (list.length === 1) { TV.toast(TV.L('Нужен хотя бы один набор', 'At least one set is needed')); return; }
              list.splice(j, 1);
            } else { list.push(s.id); }
            setChosen(list);
            t.classList.toggle('is-on', j < 0);
            self.paint();
          });
        })(vis[i]);
      }
      foot.appendChild(TV.button(TV.L('Готово', 'Done'), function () { TV.back(); }, 'tv-btn--primary', { id: 'done' }));
      ui.body.appendChild(foot);
      self.paint();
    },
    paint: function () {
      var n = Who.poolOf(SETS, chosenSets()).length;
      this.total.textContent = TV.L('Выбрано карточек: ', 'Cards selected: ') + n;
    }
  });

  /* ================================================================== game */
  screen('game', {
    render: function (root) {
      var self = this;
      self.root = root;
      if (!G) { return; }
      var mode = G.cfg.mode;
      var key = (G.phase === 'quick' ? 'q-' + G.quick.phase : G.phase) + (G.verify ? '-v' : '') + (live.flash ? '-f' : '');
      self.sig = boardSig();
      var right = el('div', 'tv-row');
      self.chip = el('div', 'tv-chip', '', right);
      self.clock = el('div', 'tv-chip tv-chip--accent clock-chip', '', right);
      var hints;
      if (G.phase === 'deal') { hints = [['OK', TV.L('все готовы', 'everyone ready')], [TV.L('Назад', 'Back'), TV.L('пауза', 'pause')]]; }
      else if (G.phase === 'quick') {
        hints = G.quick.phase === 'turn' ? [['OK', TV.L('угадано', 'guessed'), 'green'], ['▶', TV.L('пропуск', 'skip')], [TV.L('Назад', 'Back'), TV.L('пауза', 'pause')]] :
          [['◀ ▶ ▲ ▼', TV.L('выбор', 'select')], ['OK', G.quick.phase === 'review' ? TV.L('исправить', 'correct') : TV.L('выбрать', 'choose')], [TV.L('Назад', 'Back'), TV.L('пауза', 'pause')]];
      } else if (G.verify) {
        hints = [['B', TV.L('угадано', 'guessed'), 'green'], ['A', TV.L('мимо', 'wrong'), 'red'], ['OK', TV.L('выбрать', 'choose')], [TV.L('Назад', 'Back'), TV.L('пауза', 'pause')]];
      } else {
        hints = [[TV.L('OK на игроке', 'OK on a player'), TV.L('меню', 'menu')], ['C', TV.L('показать всех', 'show everyone'), 'yellow']];
        if (mode === 'classic') { hints.push(['B', TV.L('да', 'yes'), 'green'], ['A', TV.L('нет', 'no'), 'red'], ['D', TV.L('ход дальше', 'next turn'), 'blue']); }
        hints.push([TV.L('Назад', 'Back'), TV.L('пауза', 'pause')]);
      }
      var ui = TV.layout(root, { sub: (mode === 'quick' ? TV.L('Быстрый раунд', 'Quick round') : TV.L('Раунд ', 'Round ') + G.round + ' · ' + Who.MODES[mode].title), right: right, hints: hints });
      if (G.cfg.festive) { inlineFlake(ui.title); }
      self.anim = key !== self.lastKey;
      self.lastKey = key;
      var body = el('div', 'board' + (self.anim ? ' is-new' : ''), null, ui.body);
      if (G.phase === 'deal') { self.drawDeal(body); }
      else if (G.phase === 'quick') { self.drawQuick(body); }
      else if (G.phase === 'play') { self.drawPlay(body); }
      self.onTick(now());
    },

    /* ---- the deal: one big instruction */
    drawDeal: function (body) {
      var self = this, st = dealStage(now()) || { st: 'raise', n: DEAL_LEAD };
      var box = el('div', 'deal deal--' + st.st, null, body);
      art('deal-art', ART.raise, box);
      var txt = el('div', 'deal-text', null, box);
      var big = { raise: TV.L('Поднимите телефоны ко лбу', 'Raise your phones to your foreheads'), count: TV.L('Поднимите телефоны ко лбу', 'Raise your phones to your foreheads'), show: TV.L('Смотрите друг на друга!', 'Look at each other!'), down: TV.L('Опустите телефоны', 'Phones down') };
      var small = { raise: TV.L('Экраном от себя — карточку увидят все, кроме вас. Не подглядывайте!', 'Screen facing out — everyone sees your card except you. Don\'t peek!'),
        count: TV.L('Сейчас на телефонах появятся карточки', 'The cards are about to appear on the phones'), show: TV.L('Запоминайте, кто есть кто: карточки скоро спрячутся', 'Remember who is who: the cards will hide soon'),
        down: TV.L('Карточки спрятаны. Начинаем — ', 'Cards hidden. Here we go — ') + (G.cfg.mode === 'classic' ? TV.L('по кругу', 'round the circle') : TV.L('все спрашивают сразу', 'everyone asks at once')) + '!' };
      el('div', 'deal-step', st.st === 'show' ? TV.L('Шаг 2 из 3', 'Step 2 of 3') : st.st === 'down' ? TV.L('Шаг 3 из 3', 'Step 3 of 3') : TV.L('Шаг 1 из 3', 'Step 1 of 3'), txt);
      el('h1', 'deal-big', big[st.st], txt);
      el('p', 'deal-small', small[st.st], txt);
      self.dealNum = el('div', 'deal-num tv-num', '', box);
      var strip = el('div', 'deal-players', null, body);
      for (var i = 0; i < G.seq.length; i++) {
        var pid = G.seq[i], w = el('div', 'mini', null, strip);
        noteEl(pid, 'note--s', w);
        el('span', 'mini-name', nameOf(pid), w);
        if (!online(pid)) { w.classList.add('is-off'); }
      }
      if (st.st === 'raise') {
        var go = TV.button(TV.L('Все готовы — отсчёт', 'Everyone ready — countdown'), function () { dealSkip(); }, 'tv-btn--primary', { id: 'deal-go', autofocus: true });
        el('div', 'deal-btns', [go], body);
      }
      self.dealKey = st.st;
    },

    /* ---- classic / free: the stage panel + players */
    drawPlay: function (body) {
      var self = this, mode = G.cfg.mode, V = G.verify, F = live.flash;
      var top = el('div', 'stage', null, body);
      if (F && G.P[F.pid]) { self.drawFlash(top, F); }
      else if (V && G.P[V.pid]) { self.drawVerify(top, V); }
      else if (mode === 'classic') { self.drawTurn(top); }
      else { self.drawFree(top); }
      var n = G.seq.length, grid = el('div', 'players ' + (n <= 4 ? 'is-big' : n <= 6 ? 'is-mid' : 'is-small'), null, body);
      for (var i = 0; i < G.seq.length; i++) { grid.appendChild(self.playerTile(G.seq[i])); }
      var row = el('div', 'board-btns', null, body);
      row.appendChild(TV.button(TV.L('Показать всех ещё раз', 'Show everyone again'), function () { if (!showAgain(Who.thinking(G))) { TV.toast(TV.L('Некого показывать', 'Nobody to show')); } }, 'tv-btn--small', { id: 'again-all' }));
      row.appendChild(TV.button(TV.L('Закончить раунд', 'End the round'), function () { askEnd(); }, 'tv-btn--small', { id: 'end' }));
    },

    drawTurn: function (top) {
      var self = this, pid = G.turn;
      if (!pid) { el('div', 'stage-wait', TV.L('Ждём игроков…', 'Waiting for players…'), top); return; }
      var a = el('div', 'stage-ava', null, top);
      noteEl(pid, 'note--xl', a);
      var t = el('div', 'stage-text', null, top);
      el('div', 'stage-kicker', TV.L('Сейчас спрашивает', 'Now asking'), t);
      el('div', 'stage-name', nameOf(pid), t);
      var q = el('div', 'stage-sub', null, t);
      q.appendChild(document.createTextNode(TV.L('Вопросов: ', 'Questions: ')));
      el('b', '', String(G.turnQ), q);
      q.appendChild(document.createTextNode(G.cfg.passOnNo ? TV.L(' · «да» — ещё вопрос, «нет» — ход дальше', ' · “yes” — another question, “no” — next turn') : TV.L(' · отвечайте «да» или «нет»', ' · answer “yes” or “no”')));
      var side = el('div', 'stage-side', null, top);
      self.turnNum = el('div', 'tv-num tv-num--m stage-timer', '', side);
      if (live.ans) {
        el('div', 'ans-flash ' + (live.ans.yes ? 'is-yes' : 'is-no'), live.ans.yes ? TV.L('ДА', 'YES') : TV.L('НЕТ', 'NO'), top);
      }
      var btns = el('div', 'stage-btns', null, side);
      btns.appendChild(TV.button(TV.L('Да', 'Yes'), function () { doAnswer(true); }, 'tv-btn--small btn-yes', { id: 'ans-yes' }));
      btns.appendChild(TV.button(TV.L('Нет', 'No'), function () { doAnswer(false); }, 'tv-btn--small btn-no', { id: 'ans-no' }));
    },

    drawFree: function (top) {
      var self = this;
      var t = el('div', 'stage-text stage-text--wide', null, top);
      el('div', 'stage-kicker', TV.L('Все спрашивают сразу', 'Everyone asks at once'), t);
      el('div', 'stage-name stage-name--m', G.cfg.endless ? TV.L('Угадывай — и бери новую!', 'Guess it — and take a new one!') : TV.L('Кто первым угадает?', 'Who will guess first?'), t);
      el('div', 'stage-sub', TV.L('Догадался — жми на телефоне «Я знаю!» и говори ответ вслух', 'Got it? Tap “I know!” on your phone and say the answer out loud'), t);
      var side = el('div', 'stage-side', null, top);
      self.turnNum = el('div', 'tv-num tv-num--m stage-timer', '', side);
      el('div', 'stage-side-label', G.endsAt ? TV.L('до конца раунда', 'until the end of the round') : TV.L('идёт раунд', 'round in progress'), side);
    },

    drawVerify: function (top, V) {
      var self = this, n = voters().length;
      var a = el('div', 'stage-ava', null, top);
      noteEl(V.pid, 'note--xl note--ask', a);
      var t = el('div', 'stage-text', null, top);
      el('div', 'stage-kicker', TV.L('Проверка', 'Check'), t);
      el('div', 'stage-name', nameOf(V.pid) + TV.L(' знает ответ!', ' knows the answer!'), t);
      el('div', 'stage-sub', TV.L('Говори вслух, кто ты. Остальные голосуют на телефонах.', 'Say out loud who you are. The others vote on their phones.'), t);
      var votes = el('div', 'votes', null, t);
      el('span', 'vote vote--yes', '✓ ' + V.yes.length, votes);
      el('span', 'vote vote--no', '✕ ' + V.no.length, votes);
      el('span', 'vote-of', TV.L('из ', 'of ') + n, votes);
      var side = el('div', 'stage-side stage-side--btns', null, top);
      side.appendChild(TV.button(TV.L('Угадано!', 'Got it!'), function () { finishClaim(V.pid, true); }, 'btn-yes', { id: 'v-yes', autofocus: true }));
      side.appendChild(TV.button(TV.L('Мимо', 'Wrong'), function () { finishClaim(V.pid, false); }, 'btn-no', { id: 'v-no' }));
    },

    /* the reveal: the player already knows, so the TV may show the card now */
    drawFlash: function (top, F) {
      var t = el('div', 'stage-text', null, top);
      var a = el('div', 'stage-ava', null, top);
      top.insertBefore(a, t);
      noteEl(F.pid, 'note--xl', a);
      if (F.right || F.gave) {
        el('div', 'stage-kicker', F.gave ? TV.L('Сдаётся', 'Gives up') : TV.L('Угадано!', 'Got it!'), t);
        el('div', 'stage-name', nameOf(F.pid) + TV.L(' — это', ' is'), t);
        el('div', 'stage-sub', F.right ? (F.pts ? '+' + pts(F.pts) : TV.L('подсказки съели все очки', 'the hints ate all the points')) : TV.L('без очков', 'no points'), t);
        var c = el('div', 'reveal-card' + (F.right ? '' : ' is-gave'), null, top);
        el('div', 'reveal-word', F.card.t, c);
        if (F.card.s) { el('div', 'reveal-sub', F.card.s, c); }
      } else {
        el('div', 'stage-kicker stage-kicker--bad', TV.L('Мимо!', 'Wrong!'), t);
        el('div', 'stage-name', nameOf(F.pid) + TV.L(' не угадал(а)', ' got it wrong'), t);
        el('div', 'stage-sub', G.cfg.mode === 'classic' ? TV.L('Ход переходит дальше', 'The turn moves on') : TV.L('Спрашивай дальше', 'Keep asking'), t);
      }
    },

    playerTile: function (pid) {
      var p = G.P[pid], tile = el('div', 'pt');
      var cls = '';
      if (p.done === 'guessed') { cls = ' is-done'; }
      else if (p.done === 'gave') { cls = ' is-gave'; }
      if (G.turn === pid && !G.verify) { cls += ' is-turn'; }
      if (G.verify && G.verify.pid === pid) { cls += ' is-ask'; }
      if (!online(pid)) { cls += ' is-off'; }
      if (live.shows[pid]) { cls += ' is-show'; }
      tile.className = 'pt' + cls;
      tile.style.setProperty('--c', p.color);
      var head = el('div', 'pt-head', null, tile);
      noteEl(pid, 'note--s', head);
      el('div', 'pt-name', p.name, head);
      var status;
      if (!online(pid)) { status = TV.L('нет связи', 'offline'); }
      else if (live.shows[pid]) { status = TV.L('карточка на лбу', 'card on forehead'); }
      else if (G.verify && G.verify.pid === pid) { status = TV.L('называет ответ', 'naming the answer'); }
      else if (p.done === 'guessed') { status = ord(p.place) + TV.L(' место', ' place'); }
      else if (p.done === 'gave') { status = TV.L('сдался(-ась)', 'gave up'); }
      else if (G.turn === pid) { status = TV.L('спрашивает', 'asking'); }
      else { status = TV.L('думает…', 'thinking…'); }
      el('div', 'pt-status', status, tile);
      /* the card is on the TV only once its owner knows it */
      if (p.done && p.card) { el('div', 'pt-card', p.card.t, tile); }
      else {
        var meta = [];
        if (G.cfg.endless && p.got.length) { meta.push(TV.L('угадано ', 'guessed ') + p.got.length); }
        if (G.cfg.mode === 'classic') { meta.push(TV.L('вопросов ', 'questions ') + p.q); }
        if (p.hints) { meta.push(TV.L('подсказок ', 'hints ') + p.hints); }
        el('div', 'pt-meta', meta.join(' · ') || ' ', tile);
      }
      el('div', 'pt-pts', String(p.total + p.pts), tile);
      focusable(tile, 'pt-' + pid);
      tile.addEventListener('click', function () { playerMenu(pid); });
      return tile;
    },

    /* ---- quick round */
    drawQuick: function (body) {
      var self = this, Q = G.quick, who = Who.quickGuesser(G, Q.n);
      if (Q.phase === 'ready' || Q.phase === 'count') {
        var top = el('div', 'stage stage--quick', null, body);
        if (!who) { el('div', 'stage-wait', TV.L('Ждём игроков…', 'Waiting for players…'), top); return; }
        var a = el('div', 'stage-ava', null, top);
        noteEl(who.pid, 'note--xl', a);
        var t = el('div', 'stage-text', null, top);
        el('div', 'stage-kicker', TV.L('Ход ', 'Turn ') + (Q.n + 1) + TV.L(' из ', ' of ') + Who.quickTotal(G) + (G.cfg.teams ? TV.L(' · команда «', ' · team “') + Q.teams[who.team].name + TV.L('»', '”') : ''), t);
        el('div', 'stage-name', TV.L('Угадывает ', 'Guessing: ') + nameOf(who.pid), t);
        el('div', 'stage-sub', Q.phase === 'count' ? TV.L('Поднимай телефон ко лбу!', 'Raise the phone to your forehead!') : (G.cfg.teams ? TV.L('Объясняет своя команда. ', 'Your team explains. ') : TV.L('Объясняют все остальные. ', 'Everyone else explains. ')) + TV.L('Однокоренные слова и жесты-подсказки по буквам — нельзя.', 'No words from the same root and no spelling it out.'), t);
        var side = el('div', 'stage-side stage-side--btns', null, top);
        self.qNum = el('div', 'tv-num tv-num--m stage-timer', Q.phase === 'count' ? '' : String(G.cfg.quickSec), side);
        if (Q.phase === 'ready') { side.appendChild(TV.button(TV.L('Старт', 'Start'), function () { quickGo(); }, 'tv-btn--primary', { id: 'q-go', autofocus: true })); }
        self.drawQuickScores(body, who);
      } else if (Q.phase === 'turn') {
        var T = Q.turn, box = el('div', 'qturn', null, body);
        var l = el('div', 'qturn-left', null, box);
        noteEl(T.pid, 'note--xl', l);
        el('div', 'qturn-name', nameOf(T.pid), l);
        el('div', 'qturn-sub', G.cfg.teams ? TV.L('команда «', 'team “') + Q.teams[T.team].name + TV.L('»', '”') : TV.L('угадывает', 'guesses'), l);
        var mid = el('div', 'qturn-mid', null, box);
        self.qNum = el('div', 'tv-num qturn-timer', '', mid);
        var bar = el('div', 'tv-progress tv-progress--thick qturn-bar', null, mid);
        self.qBar = el('div', 'tv-progress-bar', null, bar);
        var r = el('div', 'qturn-right', null, box);
        var ok = 0, skip = 0;
        for (var i = 0; i < T.words.length; i++) { if (T.words[i].ok) { ok++; } else { skip++; } }
        el('div', 'qturn-ok', '✓ ' + ok, r);
        el('div', 'qturn-skip', TV.L('пропущено ', 'skipped ') + skip, r);
        if (live.ans) { el('div', 'ans-flash ans-flash--q ' + (live.ans.yes ? 'is-yes' : 'is-no'), live.ans.yes ? '✓' : '→', box); }
        el('p', 'qturn-note', TV.L('Слово видно на телефоне у лба и на телефонах тех, кто объясняет. Пульт: OK — угадано, ▶ — пропуск.', 'The word is on the forehead phone and on the explainers’ phones. Remote: OK — got it, ▶ — skip.'), body);
      } else if (Q.phase === 'review') {
        self.drawReview(body);
      }
    },

    drawQuickScores: function (body, who) {
      var Q = G.quick, wrap = el('div', 'qscores', null, body);
      if (G.cfg.teams) {
        for (var i = 0; i < Q.teams.length; i++) {
          var tm = el('div', 'qteam' + (who && who.team === i ? ' is-turn' : ''), null, wrap);
          el('div', 'qteam-head', [el('span', 'qteam-name', Q.teams[i].name), el('span', 'qteam-score', String(Q.teams[i].score))], tm);
          var mem = el('div', 'qteam-members', null, tm);
          for (var k = 0; k < Q.teams[i].ids.length; k++) { mem.appendChild(this.quickChip(Q.teams[i].ids[k], who)); }
        }
      } else {
        var row = el('div', 'qteam qteam--solo', null, wrap);
        var mem2 = el('div', 'qteam-members', null, row);
        for (var j = 0; j < G.seq.length; j++) { mem2.appendChild(this.quickChip(G.seq[j], who)); }
      }
    },
    quickChip: function (pid, who) {
      var p = G.P[pid], c = el('div', 'qchip' + (who && who.pid === pid ? ' is-turn' : '') + (online(pid) ? '' : ' is-off'));
      noteEl(pid, 'note--s', c);
      el('span', 'qchip-name', p.name, c);
      el('b', 'qchip-pts', String(p.pts), c);
      focusable(c, 'qp-' + pid);
      c.addEventListener('click', function () { playerMenu(pid); });
      return c;
    },

    drawReview: function (body) {
      var Q = G.quick, T = Q.turn;
      var head = el('div', 'review-head', null, body);
      noteEl(T.pid, 'note--m', head);
      el('div', 'review-title', [nameOf(T.pid) + ': ', el('b', '', String(Who.quickScore(T))), ' ' + Who.plural(Who.quickScore(T), TV.L('слово', 'word'), TV.L('слова', 'words'), TV.L('слов', 'words'))], head);
      el('div', 'review-hint', TV.L('OK на слове — исправить', 'OK on a word — correct it'), head);
      var list = el('div', 'review-list tv-scroll', null, body);
      if (!T.words.length) { el('div', 'review-empty', TV.L('Ни одного слова — бывает!', 'Not a single word — it happens!'), list); }
      for (var i = 0; i < T.words.length; i++) {
        (function (w, idx) {
          var item = el('div', 'rv' + (w.ok ? ' is-ok' : ' is-skip'), [el('span', 'rv-mark', w.ok ? '✓' : '✕'), el('span', 'rv-word', w.t)], list);
          focusable(item, 'rv-' + idx);
          item.addEventListener('click', function () { Who.quickToggle(G, idx); changed(); });
        })(T.words[i], i);
      }
      if (T.left) { el('div', 'rv rv--left', [el('span', 'rv-mark', '…'), el('span', 'rv-word', T.left.t + TV.L(' — не успели', ' — out of time'))], list); }
      var last = Q.n + 1 >= Who.quickTotal(G);
      var btn = TV.button(last ? TV.L('Итоги', 'Results') : TV.L('Дальше', 'Next'), function () { quickNext(); }, 'tv-btn--primary', { id: 'q-next', autofocus: true });
      var foot = el('div', 'review-foot', [btn], body);
      phoneVote([btn], 'qr' + Q.n, foot);
    },

    onState: function () {
      if (!G) { return; }
      if (G.phase === 'over') { TV.replace('result'); return; }
      if (boardSig() === this.sig) { return; }          /* nothing visible changed: keep the DOM (and the focus) */
      var before = this.lastKey;
      TV.refresh();
      if (this.lastKey !== before) {
        var af = this.root.querySelector('[data-autofocus]');
        if (af && !TV.dialogOpen()) { TV.focus(af, true); }
      }
    },
    onTick: function (t) {
      if (!G || !this.root) { return; }
      var c = TV.current();
      if (!c || c.name !== 'game') { return; }
      if (this.chip) {
        if (G.phase === 'quick') { this.chip.textContent = G.cfg.teams ? Who.teamStandings(G).map(function (r) { return r.name + ' ' + r.score; }).join(' · ') : TV.L('Ход ', 'Turn ') + (G.quick.n + 1) + TV.L(' из ', ' of ') + Who.quickTotal(G); }
        else { this.chip.textContent = G.cfg.endless ? TV.L('Угадано: ', 'Guessed: ') + G.guessed : TV.L('Угадали ', 'Guessed ') + (G.dealt - Who.thinking(G).length) + TV.L(' из ', ' of ') + G.seq.length; }
      }
      var clock = '';
      if (G.phase === 'play' && G.endsAt) { clock = fmtTime((G.endsAt - t) / 1000); }
      if (this.clock) { this.clock.textContent = clock; this.clock.style.display = clock ? '' : 'none'; }
      if (G.phase === 'deal' && this.dealNum) {
        var st = dealStage(t);
        if (st) {
          if (st.st !== this.dealKey) { TV.refresh(); return; }
          this.dealNum.textContent = st.st === 'down' ? '' : String(st.n);
          this.dealNum.classList.toggle('is-urgent', st.st === 'count');
        }
      }
      if (G.phase === 'play' && this.turnNum) {
        if (G.cfg.mode === 'classic') {
          var left = G.turnEnds ? (G.turnEnds - t) / 1000 : -1;
          this.turnNum.textContent = left >= 0 ? String(Math.ceil(left)) : '∞';
          this.turnNum.classList.toggle('is-urgent', left >= 0 && left <= 10);
        } else {
          this.turnNum.textContent = G.endsAt ? fmtTime((G.endsAt - t) / 1000) : fmtTime((t - (G.startedAt || t)) / 1000);
        }
      }
      if (G.phase === 'quick' && G.quick.phase === 'turn' && this.qNum) {
        var ql = Math.max(0, (G.quick.turn.endsAt - t) / 1000);
        this.qNum.textContent = String(Math.ceil(ql));
        this.qNum.classList.toggle('is-urgent', ql <= 10);
        if (this.qBar) { this.qBar.style.setProperty('--p', (ql / G.cfg.quickSec).toFixed(3)); this.qBar.classList.toggle('is-urgent', ql <= 10); }
      }
      if (G.phase === 'quick' && G.quick.phase === 'count' && this.qNum) {
        var s = live.shows[Who.quickGuesser(G, G.quick.n).pid];
        var stq = s && showStage(s, t);
        this.qNum.textContent = stq && stq.st === 'count' ? String(stq.n) : '↑';
      }
    },
    onKey: function (key) {
      if (!G) { return false; }
      if (key === K.BACK) { pauseMenu(); return true; }
      if (G.phase === 'deal') {
        if (key === K.OK) { dealSkip(); return true; }
        return false;
      }
      if (G.phase === 'quick') {
        if (G.quick.phase === 'turn') {
          if (key === K.OK || key === K.GREEN) { quickMark(true); return true; }
          if (key === K.RIGHT || key === K.RED) { quickMark(false); return true; }
          return key === K.LEFT || key === K.UP || key === K.DOWN;
        }
        return false;
      }
      if (G.phase !== 'play') { return false; }
      if (G.verify) {
        if (key === K.GREEN) { finishClaim(G.verify.pid, true); return true; }
        if (key === K.RED) { finishClaim(G.verify.pid, false); return true; }
        return false;
      }
      if (key === K.YELLOW) { if (!showAgain(Who.thinking(G))) { TV.toast(TV.L('Некого показывать', 'Nobody to show')); } return true; }
      if (G.cfg.mode === 'classic') {
        if (key === K.GREEN) { doAnswer(true); return true; }
        if (key === K.RED) { doAnswer(false); return true; }
        if (key === K.BLUE) { passTurn(); return true; }
      }
      return false;
    }
  });

  /* everything the game screen draws; the screen is redrawn only when this changes */
  function boardSig() {
    if (!G) { return ''; }
    var ds = dealStage(now()), Q = G.quick, o = [G.phase, G.round, G.turn, G.turnQ, G.guessed, G.cfg.mode,
      G.verify ? [G.verify.pid, G.verify.yes.length, G.verify.no.length] : 0, live.flash ? live.flash.pid + live.flash.until : 0,
      live.ans && ((G.phase === 'play' && !G.verify) || (Q && Q.phase === 'turn')) ? live.ans.until : 0, ds ? ds.st : 0];
    if (Q) {
      o.push(Q.phase, Q.n, Q.turn ? Q.turn.words.map(function (w) { return w.ok ? 1 : 0; }).join('') : '');
      for (var t = 0; t < Q.teams.length; t++) { o.push(Q.teams[t].score, Q.teams[t].ids.join()); }
    }
    for (var i = 0; i < G.seq.length; i++) {
      var p = G.P[G.seq[i]];
      o.push([p.name, p.done, p.place, p.pts, p.total, p.hints, p.q, p.got.length, p.team, online(p.id), !!live.shows[p.id]]);
    }
    return JSON.stringify(o);
  }

  function askEnd() {
    TV.dialog({ title: TV.L('Закончить раунд?', 'End the round?'), text: TV.L('Все карточки откроются, очки будут подсчитаны.', 'All cards will be revealed and the points counted.'),
      buttons: [{ label: TV.L('Играть дальше', 'Keep playing'), primary: true }, { label: TV.L('Закончить', 'End it'), onPick: function () { endRound(); } }] });
  }

  function pauseMenu() {
    TV.dialog({ title: TV.L('Пауза', 'Pause'), text: TV.L('Телефоны остаются в игре.', 'The phones stay in the game.'), column: true,
      buttons: [{ label: TV.L('Продолжить', 'Continue'), primary: true },
        { label: TV.L('Закончить раунд', 'End the round'), onPick: function () { endRound(); } },
        { label: TV.L('Выйти в лобби', 'Back to the lobby'), onPick: function () {
          TV.dialog({ title: TV.L('Выйти из игры?', 'Leave the game?'), text: TV.L('Счёт этой игры пропадёт.', 'The score of this game will be lost.'), buttons: [{ label: TV.L('Отмена', 'Cancel'), primary: true }, { label: TV.L('Выйти', 'Leave'), onPick: function () { leaveGame(); TV.back(); } }] });
        } }] });
  }

  function playerMenu(pid) {
    if (!G || !G.P[pid]) { return; }
    var p = G.P[pid], b = [], name = p.name;
    if (G.phase === 'quick') {
      if (G.cfg.teams && G.quick.phase === 'ready') { b.push({ label: TV.L('В другую команду', 'Move to the other team'), primary: true, onPick: function () { Who.switchTeam(G, pid); changed(); } }); }
      b.push({ label: TV.L('Удалить из игры', 'Remove from the game'), onPick: function () { confirmKick(pid); } });
      b.push({ label: TV.L('Отмена', 'Cancel'), primary: !b.length || !G.cfg.teams });
      TV.dialog({ title: name, text: online(pid) ? '' : TV.L('Телефон не на связи.', 'The phone is offline.'), buttons: b, column: true });
      return;
    }
    if (G.verify && G.verify.pid === pid) {
      b.push({ label: TV.L('Угадано!', 'Got it!'), primary: true, onPick: function () { finishClaim(pid, true); } });
      b.push({ label: TV.L('Мимо', 'Wrong'), onPick: function () { finishClaim(pid, false); } });
    } else if (!p.done && G.phase === 'play') {
      b.push({ label: TV.L('Показать ещё раз', 'Show again'), primary: true, onPick: function () { showAgain([pid]); } });
      if (!G.verify) { b.push({ label: TV.L('Угадано! (без проверки)', 'Got it! (no vote)'), onPick: function () { finishClaim(pid, true); } }); }
      if (G.cfg.mode === 'classic' && G.turn !== pid && !G.verify) { b.push({ label: TV.L('Отдать ход', 'Give the turn'), onPick: function () { passTurn(pid); } }); }
      if (G.cfg.mode === 'classic' && G.turn === pid && !G.verify) { b.push({ label: TV.L('Пропустить ход', 'Skip the turn'), onPick: function () { passTurn(); } }); }
      if (G.cfg.hints && p.hints < Who.MAX_HINTS) { b.push({ label: TV.L('Дать подсказку (−1 очко)', 'Give a hint (−1 point)'), onPick: function () { doHint(pid); } }); }
      b.push({ label: TV.L('Сдаётся', 'Gives up'), onPick: function () { doGiveUp(pid); } });
    }
    b.push({ label: TV.L('Удалить из игры', 'Remove from the game'), onPick: function () { confirmKick(pid); } });
    b.push({ label: TV.L('Отмена', 'Cancel'), primary: !b.length });
    TV.dialog({ title: name, text: online(pid) ? '' : TV.L('Телефон не на связи.', 'The phone is offline.'), buttons: b, column: true });
  }

  function confirmKick(pid) {
    var name = nameOf(pid);
    TV.dialog({ title: TV.L('Удалить ', 'Remove ') + name + '?', text: TV.L('Телефон вернётся на экран входа.', 'The phone goes back to the join screen.'),
      buttons: [{ label: TV.L('Отмена', 'Cancel'), primary: true }, { label: TV.L('Удалить', 'Remove'), onPick: function () { dropPlayer(pid, true); TV.toast(name + TV.L(' удалён(а)', ' removed')); } }] });
  }

  /* ================================================================ result */
  screen('result', {
    render: function (root) {
      var self = this;
      self.root = root;
      if (!G) { return; }
      var quick = G.cfg.mode === 'quick';
      var ui = TV.layout(root, { sub: quick ? TV.L('Быстрый раунд · итоги', 'Quick round · results') : TV.L('Раунд ', 'Round ') + G.round + TV.L(' · итоги', ' · results'),
        hints: [['◀ ▶ ▲ ▼', TV.L('выбор', 'select')], ['OK', TV.L('выбрать', 'choose')], [TV.L('Назад', 'Back'), TV.L('в лобби', 'to the lobby')]] });
      if (G.cfg.festive) { inlineFlake(ui.title); }
      var wrap = el('div', 'result', null, ui.body);
      var rows = Who.standings(G);
      var podium = el('div', 'podium' + (quick && G.cfg.teams ? ' podium--teams' : ''), null, wrap);
      if (quick && G.cfg.teams) {
        var ts = Who.teamStandings(G);
        el('div', 'podium-title', ts.length > 1 && ts[0].score === ts[1].score ? TV.L('Ничья!', 'It\'s a draw!') : TV.L('Побеждает команда «', 'Team “') + ts[0].name + TV.L('»', '” wins'), podium);
        var tr = el('div', 'podium-teams', null, podium);
        for (var t = 0; t < ts.length; t++) {
          el('div', 'pteam' + (t === 0 ? ' is-win' : ''), [el('div', 'pteam-score', String(ts[t].score)), el('div', 'pteam-name', ts[t].name)], tr);
        }
      } else {
        var order = [1, 0, 2];
        if (!rows.length || !rows[0].pts) { el('div', 'podium-title', TV.L('В этот раз без победителя — никто не угадал', 'No winner this time — nobody guessed'), podium); }
        var steps = el('div', 'podium-steps', null, podium);
        for (var k = 0; k < order.length; k++) {
          var r = rows[order[k]];
          if (!r || !r.pts) { continue; }
          var st = el('div', 'pstep pstep--' + (order[k] + 1), null, steps);
          noteEl(r.id, 'note--l', st);
          el('div', 'pstep-name', r.name, st);
          el('div', 'pstep-pts', pts(r.pts), st);
          el('div', 'pstep-base', String(r.rank), st);
        }
      }
      var side = el('div', 'result-side', null, wrap);
      el('div', 'tv-eyebrow', quick ? TV.L('Кто сколько угадал', 'Who guessed how many') : TV.L('Кто кем был', 'Who was who'), side);
      var grid = rows.length > 6;
      var list = el('div', 'reveal-list' + (grid ? ' is-grid' : ''), null, side);
      for (var i = 0; i < rows.length; i++) {
        var row = el('div', 'rl', null, list);
        noteEl(rows[i].id, 'note--s', row);
        var cardText, cls = 'rl-card';
        if (quick) {
          cardText = G.cfg.teams && G.quick && G.quick.teams[rows[i].team] ? TV.L('команда «', 'team “') + G.quick.teams[rows[i].team].name + TV.L('»', '”') : Who.plural(rows[i].pts, TV.L('слово', 'word'), TV.L('слова', 'words'), TV.L('слов', 'words')) + TV.L(' угадано', ' guessed');
        } else {
          cardText = (rows[i].done === 'guessed' ? '✓ ' : rows[i].done === 'gave' ? '✕ ' : '') + (rows[i].card ? rows[i].card.t : '—');
          cls += rows[i].done === 'guessed' ? ' is-ok' : rows[i].done === 'gave' ? ' is-gave' : '';
        }
        if (grid) {
          el('div', 'rl-text', [el('div', 'rl-name', rows[i].name), el('div', cls, cardText)], row);
        } else {
          el('span', 'rl-name', rows[i].name, row);
          el('span', cls, cardText, row);
        }
        el('b', 'rl-pts', (rows[i].pts ? '+' + rows[i].pts : '0') + (G.round > 1 ? ' · ' + rows[i].total : ''), row);
      }
      var btns = el('div', 'result-btns', null, side);
      btns.appendChild(TV.button(TV.L('Ещё раунд', 'One more round'), function () { startGame(true); }, 'tv-btn--primary', { id: 'again', autofocus: true }));
      btns.appendChild(TV.button(TV.L('Настройки', 'Settings'), function () { leaveGame(); TV.back(); }, '', { id: 'lobby' }));
      btns.appendChild(TV.button(TV.L('Меню', 'Menu'), function () { leaveGame(); TV.home(); TV.refresh(); }, '', { id: 'menu' }));
      /* 1.0.1: «Ещё раунд» / «Меню» on the phones too (settings stay on the remote) */
      phoneVote([btns.children[0], btns.children[2]], 'res' + NONCE + ':' + G.round, side);
    },
    onKey: function (key) {
      if (key === K.BACK) { leaveGame(); TV.back(); return true; }
      return false;
    }
  });

  /* ================================================================= start */
  /* test hook: lets the Playwright tests read the game without touching the DOM */
  window.WhoApp = {
    state: function () { return G; },
    live: function () { return live; },
    hub: function () { return { state: hub.state, code: hub.code, joinUrl: hub.joinUrl, link: hub.link, usable: phonesUsable() }; },
    sets: function () { return SETS; },
    prefs: function () { return prefs; },
    sent: function () { return sent; },
    newYear: function () { return { mode: nyMode(), visible: nyVisible(), snow: snowOn(), festive: lobbyFestive(), today: today().toDateString() }; },
    packSource: function () { return packSource; },
    setShowLead: function (n) { DEAL_LEAD = n; }
  };

  TV.go('home');
  hubCheck();
  if (window.Party && Party.pack) { Party.pack('whoami_cards', WHOAMI_CARDS, mergePack, { version: 1 }); }
})();
