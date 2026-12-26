/* «Своя игра» — shared state of the TV app: data sets, prefs, stats, New Year look, party hub, phone sync.
   Three files share the global SV: app.js (this), play.js (game screen + controller + phone views), screens.js. */
var SV = (function () {
  'use strict';
  var A = {};

  var EN = TV.lang === 'en';
  A.EN = EN;
  A.L = function (ru, en) { return EN ? en : ru; };
  var L = A.L;
  A.q = function (t) { return EN ? '\u201c' + t + '\u201d' : '\u00ab' + t + '\u00bb'; };
  A.ordinal = function (n) { var t = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'); return n + t; };
  Svoya.setLang(TV.lang);
  A.TITLE = L('Своя игра', 'Quiz Board');
  TV.init({ id: 'svoya', title: A.TITLE });

  A.el = function (tag, cls, content, parent) { return TV.el(tag, cls, content, parent); };
  A.now = function () { return Date.now(); };
  A.NONCE = Math.random().toString(36).slice(2, 7);
  A.DEFS = {};
  /* screens get the festive look applied before render/onShow */
  A.screen = function (name, def) {
    A.DEFS[name] = def;
    var render = def.render, onShow = def.onShow;
    def.render = function (root, params) { A.look(name); return render.call(this, root, params); };
    def.onShow = function (root, params) { A.look(name); if (onShow) { return onShow.call(this, root, params); } };
    TV.screen(name, def);
  };
  A.currentDef = function () { var c = TV.current(); return c ? A.DEFS[c.name] : null; };
  A.focusable = function (node, id, autofocus) {
    node.setAttribute('data-focus', '');
    if (id) { node.setAttribute('data-id', id); }
    if (autofocus) { node.setAttribute('data-autofocus', ''); }
    return node;
  };
  A.pts = function (n) { return Svoya.fmt(n); };

  /* ================================================================ data sets */
  /* key -> normalized set (Svoya.normalize). 'bundled' always exists. */
  A.sets = {};
  A.setSource = {};
  A.sets.bundled = Svoya.normalize(EN ? window.SVOYA_DATA_EN : window.SVOYA_DATA, 'bundled');
  A.setSource.bundled = 'bundled';
  /* English: the ЧГК database is Russian only — the source is not offered; Wikidata has English themes in the same
     pack (themes_en / finals_en); SIGame packages are offered only when they are in English (no Cyrillic). */
  A.PACKS = EN ? [
    { key: 'wikidata', pack: 'svoya_wikidata', title: 'Encyclopedia', about: 'Themes from Wikidata, built on the home server' },
    { key: 'siq', pack: 'svoya_siq', title: 'SIGame packages', about: 'Your own English .siq packages from the home server' }
  ] : [
    { key: 'wikidata', pack: 'svoya_wikidata', title: 'Энциклопедия', about: 'Темы из Wikidata, собранные на домашнем сервере' },
    { key: 'chgk', pack: 'svoya_chgk', title: 'База ЧГК: «Своя игра»', about: 'Темы турниров из базы вопросов db.chgk.info' },
    { key: 'siq', pack: 'svoya_siq', title: 'Пакеты SIGame', about: 'Ваши пакеты .siq с домашнего сервера' }
  ];
  var CYR = /[\u0400-\u04FF]/;
  function hasCyr(s) { return CYR.test(String(s || '')); }
  /* the language view of a pack: English Wikidata themes; English-only SIGame packages */
  A.forLang = function (data, key) {
    if (!data || !EN) { return data; }
    if (key === 'wikidata') {
      return { version: data.version, source: data.source, title: data.title_en || 'Encyclopedia',
        themes: data.themes_en instanceof Array ? data.themes_en : [], finals: data.finals_en instanceof Array ? data.finals_en : [] };
    }
    if (key === 'siq') {
      var themes = [], finals = [], pk = [], i, keep = {};
      var list = data.themes instanceof Array ? data.themes : [];
      for (i = 0; i < list.length; i++) {
        var t = list[i], txt = t ? t.title : '';
        var qs = t && t.qs instanceof Array ? t.qs : [];
        for (var k = 0; k < qs.length; k++) { txt += ' ' + (qs[k] && qs[k].q) + ' ' + (qs[k] && qs[k].a); }
        if (t && !hasCyr(txt)) { themes.push(t); keep[t.id] = 1; }
      }
      var fl = data.finals instanceof Array ? data.finals : [];
      for (i = 0; i < fl.length; i++) { if (fl[i] && fl[i].q && !hasCyr(fl[i].title + ' ' + fl[i].q.q + ' ' + fl[i].q.a)) { finals.push(fl[i]); keep[fl[i].id] = 1; } }
      var pl = data.packages instanceof Array ? data.packages : [];
      for (i = 0; i < pl.length; i++) {
        var p = pl[i], all = true;
        if (!p || hasCyr(p.title) || !(p.rounds instanceof Array)) { continue; }
        for (var r = 0; r < p.rounds.length && all; r++) { var ids = p.rounds[r].themes || []; for (var j = 0; j < ids.length; j++) { if (!keep[ids[j]]) { all = false; } } }
        if (all) { pk.push(p); }
      }
      return { version: data.version, source: data.source, title: data.title, themes: themes, finals: finals, packages: pk };
    }
    return data;
  };
  A.packsLoaded = 0;
  A.loadPacks = function () {
    if (!window.Party) { return; }
    for (var i = 0; i < A.PACKS.length; i++) {
      (function (P) {
        Party.pack(P.pack, null, function (data, source) {
          A.packsLoaded++;
          var set = data ? Svoya.normalize(A.forLang(data, P.key), P.key) : null;
          if (set) { set.title = P.title; A.sets[P.key] = set; A.setSource[P.key] = source; }
          var d = A.currentDef();
          if (d && d.onData) { d.onData(); }
        }, { version: Svoya.VERSION });
      })(A.PACKS[i]);
    }
  };

  /* ==================================================================== prefs */
  /* question sources are chosen per language (the English game has no ЧГК) */
  var SRC_KEY = EN ? 'sources_en' : 'sources';
  function loadPrefs() {
    var p = TV.store.get('prefs', null) || {};
    var src = p[SRC_KEY] instanceof Array && p[SRC_KEY].length ? p[SRC_KEY] : ['bundled'];
    return { cfg: Svoya.cfgWith(p.cfg), sources: src, pkg: typeof p.pkg === 'string' ? p.pkg : '', teams: p.teams >= 2 && p.teams <= 8 ? p.teams : 3 };
  }
  A.prefs = loadPrefs();
  A.savePrefs = function () {
    var p = TV.store.get('prefs', null) || {};
    p.cfg = A.prefs.cfg; p.pkg = A.prefs.pkg; p.teams = A.prefs.teams; p[SRC_KEY] = A.prefs.sources;
    TV.store.set('prefs', p);
  };

  /* the sets chosen for the next game that are actually available */
  A.chosenSets = function () {
    var out = [];
    for (var i = 0; i < A.prefs.sources.length; i++) { var s = A.sets[A.prefs.sources[i]]; if (s && s.themes.length) { out.push(s); } }
    if (!out.length) { out.push(A.sets.bundled); }
    return out;
  };
  A.findPackage = function (id) {
    var s = A.sets.siq;
    if (!s || !id) { return null; }
    for (var i = 0; i < s.packages.length; i++) { if (s.packages[i].id === id) { return s.packages[i]; } }
    return null;
  };
  A.sourcesLine = function () {
    var pkg = A.findPackage(A.prefs.pkg);
    if (pkg) { return L('Пакет «' + pkg.title + '»', 'Package \u201c' + pkg.title + '\u201d'); }
    var list = A.chosenSets(), names = [];
    for (var i = 0; i < list.length; i++) { names.push(list[i].key === 'bundled' ? L('наши темы', 'our themes') : list[i].key === 'wikidata' ? L('энциклопедия', 'encyclopedia') : list[i].key === 'chgk' ? 'база ЧГК' : 'SIGame'); }
    var s = names.join(' + ');
    return s.charAt(0).toUpperCase() + s.slice(1);
  };

  /* used themes: fresh ones are preferred in the next games */
  A.markUsed = function (ids) {
    var u = TV.store.get('used', null) || {}, n = 0, k;
    for (k in u) { if (u.hasOwnProperty(k)) { n++; } }
    if (n > 500) { u = {}; }
    for (var i = 0; i < ids.length; i++) { u[ids[i]] = 1; }
    TV.store.set('used', u);
  };
  A.used = function () { return TV.store.get('used', null) || {}; };

  /* ==================================================================== stats */
  function loadStats() {
    var s = TV.store.get('stats', null) || {};
    return { games: s.games || 0, right: s.right || 0, best: s.best || null };
  }
  A.stats = loadStats();
  A.saveStats = function () { TV.store.set('stats', A.stats); };
  A.resetStats = function () { TV.store.remove('stats'); A.stats = loadStats(); };

  /* ========================================================== New Year mode */
  A.NY_MODES = EN ? { auto: 'auto', on: 'always', off: 'off' } : { auto: 'авто', on: 'всегда', off: 'выключен' };
  A.NY_NEXT = { auto: 'on', on: 'off', off: 'auto' };
  A.nyMode = function () { var m = TV.store.get('nymode', 'auto'); return A.NY_MODES[m] ? m : 'auto'; };
  A.today = function () {
    /* test hook: window.SVOYA_TODAY = 'YYYY-MM-DD' pretends the TV clock shows that day */
    var f = window.SVOYA_TODAY, m = typeof f === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(f) : null;
    return m ? new Date(+m[1], +m[2] - 1, +m[3], 12, 0, 0) : new Date();
  };
  A.nyVisible = function () { var m = A.nyMode(); return m === 'on' || (m === 'auto' && Svoya.inSeason(A.today())); };
  A.snowOn = function () { return TV.store.get('snow', true) !== false; };
  A.festiveSetup = false;           /* the lobby/setup was opened from the New Year tile */
  A.isFestive = function () { return A.G ? !!A.G.cfg.festive : (A.festiveSetup && A.nyVisible()); };

  var lookLayer = null, lookKey = null;
  var FESTIVE_SCREENS = { lobby: 1, setup: 1, sources: 1, game: 1, result: 1, scores: 1 };
  A.look = function (name) {
    var on = !!FESTIVE_SCREENS[name] && A.isFestive(), snow = on && A.snowOn(), key = on + ':' + snow;
    var stageEl = document.querySelector('.tv-stage');
    if (!stageEl || key === lookKey) { return; }
    lookKey = key;
    stageEl.classList.toggle('is-ny', on);
    if (lookLayer) { lookLayer.parentNode.removeChild(lookLayer); lookLayer = null; }
    if (!on) { return; }
    lookLayer = A.el('div', 'ny-layer');
    lookLayer.setAttribute('aria-hidden', 'true');
    lookLayer.innerHTML = A.ART.lights + (snow ? A.snowHtml(30, 'ny-flake') : '');
    stageEl.insertBefore(lookLayer, stageEl.firstChild);
  };
  A.snowHtml = function (n, cls, small) {
    var out = '', r = TV.rng(20261231);
    for (var i = 0; i < n; i++) {
      var size = small ? 4 + Math.floor(r() * 3) * 2 : 6 + Math.floor(r() * 4) * 3;
      out += '<i class="' + cls + ' ' + cls + '--' + (i % 3) + '" style="left:' + ((i + r()) / n * 100).toFixed(2) + '%;width:' + size +
        'px;height:' + size + 'px;opacity:' + ((small ? 0.3 : 0.35) + r() * 0.45).toFixed(2) + ';animation-duration:' +
        (11 + r() * 10).toFixed(1) + 's;animation-delay:' + (-r() * 21).toFixed(1) + 's"></i>';
    }
    return out;
  };

  /* ====================================================================== art */
  A.ART = {};
  A.ART.flake = '<svg viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg"><g stroke="currentColor" stroke-width="3.2" stroke-linecap="round" fill="none">' +
    '<path d="M20 3v34M5.3 11.5l29.4 17M5.3 28.5l29.4-17"/><path d="M15 6l5 4 5-4M15 34l5-4 5 4M4.5 17l6.3-1 -2.3-6M35.5 23l-6.3 1 2.3 6M4.5 23l6.3 1-2.3 6M35.5 17l-6.3-1 2.3-6"/></g></svg>';
  /* a string of bulbs along the top edge of the stage */
  A.ART.lights = (function () {
    var s = '<svg class="ny-lights" viewBox="0 0 1920 70" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">' +
      '<path d="M0 14 Q120 46 240 14 T480 14 T720 14 T960 14 T1200 14 T1440 14 T1680 14 T1920 14" stroke="#1d3d24" stroke-width="4" fill="none"/>';
    var cols = ['#ff4f5e', '#ffcf4a', '#3ccf7a', '#5fb3ff'];
    for (var i = 0; i < 16; i++) {
      var x = 60 + i * 120, y = 30 + (i % 2 ? -4 : 6);
      s += '<circle cx="' + x + '" cy="' + (y + 12) + '" r="10" fill="' + cols[i % 4] + '"/><rect x="' + (x - 5) + '" y="' + (y - 2) + '" width="10" height="8" rx="2" fill="#2b2b2b"/>';
    }
    return s + '</svg>';
  })();
  /* hero mark: a tiny board with one gold price */
  A.ART.board = (function () {
    var s = '<svg viewBox="0 0 420 300" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="svc" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#2a55ff"/><stop offset="1" stop-color="#0d2a9e"/></linearGradient></defs>';
    var prices = ['100', '200', '300', '400', '500'];
    for (var r = 0; r < 4; r++) {
      s += '<rect x="6" y="' + (8 + r * 72) + '" width="110" height="62" rx="10" fill="#0b1d6e" stroke="#3c63ff" stroke-width="2"/>';
      s += '<rect x="22" y="' + (30 + r * 72) + '" width="' + (52 + (r * 17) % 30) + '" height="9" rx="4" fill="#8fa6ff" opacity=".7"/>';
      for (var c = 0; c < 4; c++) {
        var x = 126 + c * 72, y = 8 + r * 72, gone = (r * 4 + c) % 5 === 2;
        s += '<rect x="' + x + '" y="' + y + '" width="64" height="62" rx="10" fill="' + (gone ? '#0a1650' : 'url(#svc)') + '" stroke="#3c63ff" stroke-width="2"/>';
        if (!gone) { s += '<text x="' + (x + 32) + '" y="' + (y + 43) + '" text-anchor="middle" font-family="Arial, sans-serif" font-weight="900" font-size="34" textLength="56" lengthAdjust="spacingAndGlyphs" fill="#ffcc33">' + prices[c] + '</text>'; }
      }
    }
    return s + '</svg>';
  })();
  A.ART.buzzer = '<svg viewBox="0 0 80 80" xmlns="http://www.w3.org/2000/svg"><ellipse cx="40" cy="58" rx="30" ry="10" fill="#7d0b1c"/><path d="M10 50v8h60v-8z" fill="#7d0b1c"/>' +
    '<ellipse cx="40" cy="48" rx="30" ry="12" fill="#e5283c"/><ellipse cx="34" cy="44" rx="10" ry="4" fill="#ff8a95" opacity=".7"/>' +
    '<path d="M24 22l6 8M40 16v10M56 22l-6 8" stroke="#ffcc33" stroke-width="5" stroke-linecap="round"/></svg>';
  A.ART.remote = '<svg viewBox="0 0 80 80" xmlns="http://www.w3.org/2000/svg"><rect x="24" y="6" width="32" height="68" rx="14" fill="#1b2a7a" stroke="#ffcc33" stroke-width="3"/>' +
    '<circle cx="40" cy="28" r="9" fill="none" stroke="#ffcc33" stroke-width="3"/><circle cx="40" cy="28" r="3" fill="#ffcc33"/>' +
    '<circle cx="32" cy="50" r="3.5" fill="#ff5a5f"/><circle cx="40" cy="50" r="3.5" fill="#3ccf7a"/><circle cx="48" cy="50" r="3.5" fill="#ffc93c"/><rect x="31" y="60" width="18" height="5" rx="2.5" fill="#8fa6ff"/></svg>';
  A.ART.cat = '<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg"><path d="M22 112 Q14 60 30 42 L60 30 L90 42 Q106 60 98 112Z" fill="#c8913f"/>' +
    '<path d="M30 42 Q60 58 90 42" stroke="#8a5a1d" stroke-width="5" fill="none"/><path d="M52 36 Q60 26 68 36" stroke="#8a5a1d" stroke-width="5" fill="none"/>' +
    '<path d="M40 28 L44 6 L56 22Z M80 28 L76 6 L64 22Z" fill="#3b3b4f"/><path d="M38 30 Q60 10 82 30 L78 40 Q60 30 42 40Z" fill="#3b3b4f"/>' +
    '<circle cx="51" cy="31" r="4" fill="#ffcc33"/><circle cx="69" cy="31" r="4" fill="#ffcc33"/></svg>';
  A.ART.gavel = '<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg"><rect x="18" y="92" width="84" height="14" rx="5" fill="#8a5a1d"/>' +
    '<g transform="rotate(-35 60 50)"><rect x="34" y="28" width="52" height="26" rx="8" fill="#c8913f"/><rect x="56" y="54" width="9" height="52" rx="4" fill="#8a5a1d"/></g>' +
    '<path d="M86 22l10-8M94 36l12-2" stroke="#ffcc33" stroke-width="5" stroke-linecap="round"/></svg>';
  A.art = function (cls, svg, parent) { var d = A.el('div', cls, null, parent); d.innerHTML = svg; return d; };
  A.inlineFlake = function (parent) { var d = A.el('span', 'ny-inline', null, parent); d.innerHTML = A.ART.flake; return d; };

  /* ====================================================================== hub */
  A.hub = { state: 'checking', room: null, code: '', joinUrl: '', link: '' };
  A.phonesUsable = function () { return !!(A.hub.room && A.hub.code && A.hub.link !== 'offline'); };
  A.notify = function () { var d = A.currentDef(); if (d && d.onHub) { d.onHub(); } };
  A.hubCheck = function (done) {
    var hub = A.hub;
    if (!window.Party) { hub.state = 'off'; A.notify(); if (done) { done(false); } return; }
    if (hub.state !== 'on') { hub.state = 'checking'; A.notify(); }
    Party.available(function (ok) {
      if (ok) { hub.state = 'on'; if (!hub.room) { A.openRoom(); } }
      else if (!hub.room) { hub.state = 'off'; }
      A.notify();
      if (done) { done(ok); }
    });
  };
  A.sent = {};
  A.openRoom = function () {
    var hub = A.hub;
    hub.room = Party.host({ game: 'svoya', title: A.TITLE }, {
      onReady: function (info) {
        hub.joinUrl = info.joinUrl;
        var saved = TV.store.get('game', null), was = hub.code;
        if (saved && saved.mode === 'phones' && saved.code !== info.code) { TV.store.remove('game'); }
        hub.code = info.code;
        if (A.G && A.inGame && A.G.cfg.mode === 'phones' && was && was !== info.code) {
          /* the hub lost the room: the players got new ids, the running game cannot continue */
          A.leaveGame();
          TV.home();
          TV.toast(L('Комната пересоздана — войдите заново по новому коду', 'The room was recreated — join again with the new code'));
        }
        A.sent = {};
        A.changed();
      },
      onJoin: function (p) { A.joined(p); },
      onRejoin: function (p) { A.joined(p); },
      onLeave: function (p) { if (p.gone) { A.dropPlayer(p.id, false); } A.changed(); },
      onPlayers: function () { A.sent = {}; A.changed(); },
      onEvent: function (p, ev) { A.onPhoneEvent(p, ev); },
      onStatus: function (s) { hub.link = s; A.notify(); },
      onError: function () { /* onStatus tells the screens */ }
    });
    A.makeRole(hub.room);
    var c = TV.current();
    if (c && c.name === 'lobby') { A.roleOpen(true); }
  };
  A.roomPlayers = function () {
    var out = [], list = A.hub.room ? A.hub.room.players() : [];
    for (var i = 0; i < list.length; i++) { if (!list[i].gone) { out.push(list[i]); } }
    return out;
  };
  A.online = function (pid) {
    if (!A.G || A.G.cfg.mode !== 'phones') { return true; }
    var p = A.hub.room && A.hub.room.player(pid);
    return !!(p && p.online !== false && !p.gone);
  };
  A.hubLabel = function () {
    if (A.hub.state === 'checking') { return L('Ищем хаб…', 'Looking for the hub…'); }
    if (!A.phonesUsable()) { return L('Хаб не отвечает', 'Hub not answering'); }
    var n = 0, list = A.roomPlayers();
    for (var i = 0; i < list.length; i++) { if (list[i].online !== false) { n++; } }
    return n ? L('Телефонов: ', 'Phones: ') + n : L('Хаб на связи', 'Hub connected');
  };
  A.hubChip = function () { var c = A.el('div', 'tv-chip hub-chip', A.hubLabel()); c.setAttribute('data-hubchip', ''); return c; };
  A.paintHubChips = function (root) {
    var list = root.querySelectorAll('[data-hubchip]');
    for (var i = 0; i < list.length; i++) { list[i].textContent = A.hubLabel(); list[i].classList.toggle('is-off', !A.phonesUsable()); }
  };
  A.hubHost = function () { return window.Party ? Party.url().replace(/^https?:\/\//, '') : ''; };

  /* lobby host (the phone that judges): kept outside G while in the lobby. 1.0.1: party.js hostRole — picked on the
     TV (OK on a player, the Host button) or on the phones (Become the host / ask / hand over); A.lobbyHost mirrors it */
  A.lobbyHost = TV.store.get('lobbyHost', null);
  A.role = null;
  A.hostAbout = function () { return L('Ведущий читает вопросы, видит ответы на своём телефоне и судит: «Верно» / «Неверно». Сам он не играет. Без ведущего судят пультом.', 'The host reads the questions, sees the answers on their phone and judges: Right / Wrong. The host does not play. Without a host, judge with the remote.'); };
  A.makeRole = function (room) {
    A.role = room.hostRole({ host: A.lobbyHost, about: A.hostAbout(), none: L('Ведущего нет — судим пультом', 'No host — judge with the remote'),
      onChange: function (id) {
        A.lobbyHost = id || null;
        TV.store.set('lobbyHost', A.lobbyHost);
        A.changed();
      } });
  };
  A.setLobbyHost = function (pid) { if (A.role) { A.role.set(pid || null); } else { A.lobbyHost = pid || null; TV.store.set('lobbyHost', A.lobbyHost); A.changed(); } };
  /* the phones show the host box only in the lobby */
  A.roleOpen = function (on) { if (A.role) { if (on) { A.role.open(); } else { A.role.close(); } } };

  /* =========================================================== game shell */
  A.G = null;          /* Svoya state of the running game (persisted) */
  A.inGame = false;
  A.save = function () {
    if (A.G && A.inGame) {
      if (A.G.phase === 'over') { TV.store.remove('game'); }
      else { TV.store.set('game', { mode: A.G.cfg.mode, code: A.hub.code, G: A.G }); }
    }
  };
  A.savedGame = function () {
    var s = TV.store.get('game', null);
    return s && s.G && s.G.v === 1 && s.G.rounds && s.G.rounds.length && s.G.phase !== 'over' ? s : null;
  };
  var dirty = false;
  A.changed = function () {
    A.save();
    if (A.syncVote) { A.syncVote(); }
    A.syncPhones();
    dirty = true;
    A.flushPaint();
  };
  A.flushPaint = function () {
    if (!dirty || TV.dialogOpen()) { return; }
    dirty = false;
    var d = A.currentDef();
    if (d && d.onState) { d.onState(); }
  };

  /* ============================================================ phone sync */
  var vseq = 0;
  A.push = function (pid) {
    var room = A.hub.room;
    if (!room) { return; }
    var v = A.viewFor(pid);
    if (!v) { return; }
    var key = v._key || ('k' + (++vseq));
    delete v._key;
    var id = 'v' + A.NONCE + '-' + key, prev = A.sent[pid];
    /* the same screen keeps the timer it was first sent with (the hub keeps it anyway): no re-send churn,
       so a phone is not re-rendered while somebody is typing */
    if (prev && prev.id === id && prev.timer && v.timer) { v.timer = prev.timer; }
    var json = JSON.stringify(v);
    if (prev && prev.id === id && prev.json === json) { return; }
    v.id = id;
    A.sent[pid] = { id: id, json: json, key: key, timer: v.timer || null };
    room.send(pid, v);
  };
  A.syncPhones = function () {
    if (!A.hub.room) { return; }
    var list = A.roomPlayers();
    for (var i = 0; i < list.length; i++) { A.push(list[i].id); }
  };
  /* the event belongs to the view this player has now (else it is an old screen) */
  A.eventKey = function (pid, ev) {
    var s = A.sent[pid];
    return s && ev.view_id === s.id ? s.key : null;
  };

  return A;
})();
