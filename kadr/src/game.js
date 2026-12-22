/* «Кадр» — TV screens, remote, phones (party hub), frames from TMDB (via the hub pack «kadr_films»).
   Secrecy rule: before the reveal the TV DOM holds the four options in random order and nothing that tells which
   one is right (no classes, data attributes or alt text); the right index lives only in JS (G.R.correct). */
(function () {
  'use strict';

  TV.init({ id: 'kadr', title: 'Кадр' });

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
  function focusable(node, id, autofocus) {
    node.setAttribute('data-focus', '');
    if (id) { node.setAttribute('data-id', id); }
    if (autofocus) { node.setAttribute('data-autofocus', ''); }
    return node;
  }
  function plural(n, a, b, c) { return Kadr.plural(n, a, b, c); }
  function pts(n) { return n + ' ' + plural(n, 'очко', 'очка', 'очков'); }
  function films(n) { return n + ' ' + plural(n, 'фильм', 'фильма', 'фильмов'); }
  function hubHost() { return window.Party ? Party.url().replace(/^https?:\/\//, '') : '—'; }
  var NONCE = Math.floor(Math.random() * 1e6).toString(36);

  /* ================================================================== data */
  var PACK_NAME = 'kadr_films';
  var EMPTY_PACK = { version: 1, source: 'none', img_base: '', items: [] };
  var BUNDLED = Kadr.cleanItems(KADR_BUNDLED);
  var ITEMS = [];            /* pack items (TMDB), with frames */
  var PLOT = BUNDLED.slice(); /* items with a plot line: bundled + pack copies of the curated films */
  var BY_ID = {};
  var pack = { source: 'none', count: 0, frames: 0, base: '', built: '' };
  var packHub = { state: 'unknown', status: '', error: '', count: 0, at: 0 };   /* what GET /packs says */

  function indexItems() {
    BY_ID = {};
    var i;
    for (i = 0; i < BUNDLED.length; i++) { BY_ID[BUNDLED[i].id] = BUNDLED[i]; }
    for (i = 0; i < ITEMS.length; i++) { BY_ID[ITEMS[i].id] = ITEMS[i]; }
    /* a curated film that the pack found on TMDB replaces its bundled twin in «По описанию» (it has frames) */
    var key = {}, out = [];
    for (i = 0; i < ITEMS.length; i++) { if (ITEMS[i].d) { key[Kadr.norm(ITEMS[i].t) + ':' + ITEMS[i].y] = ITEMS[i]; } }
    for (i = 0; i < BUNDLED.length; i++) {
      var twin = key[Kadr.norm(BUNDLED[i].t) + ':' + BUNDLED[i].y];
      out.push(twin || BUNDLED[i]);
      if (twin) { delete key[Kadr.norm(BUNDLED[i].t) + ':' + BUNDLED[i].y]; }
    }
    for (var k in key) { if (key.hasOwnProperty(k)) { out.push(key[k]); } }
    PLOT = out;
  }
  function usePack(data, source) {
    var items = data && data.version === 1 ? Kadr.cleanItems(data) : [];
    var base = data && typeof data.img_base === 'string' && /^https?:\/\//.test(data.img_base) ? data.img_base : '';
    if (!items.length || !base) { ITEMS = []; pack = { source: source === 'bundled' ? 'none' : source, count: 0, frames: 0, base: '', built: '' }; indexItems(); return; }
    var n = 0;
    for (var i = 0; i < items.length; i++) { if (items[i].img.length) { n++; } }
    ITEMS = items;
    pack = { source: source, count: items.length, frames: n, base: base.replace(/\/?$/, '/'), built: data.built || '' };
    indexItems();
  }
  indexItems();
  function framesReady() { return pack.frames >= 12; }
  function imgUrl(path) { return pack.base + (TV.store.get('hq', true) ? 'w1280' : 'w780') + path; }

  function loadPack(done) {
    if (!window.Party) { usePack(EMPTY_PACK, 'bundled'); if (done) { done(); } return; }
    Party.pack(PACK_NAME, EMPTY_PACK, function (data, source) {
      usePack(data, source);
      changedData();
      if (done) { done(); }
    }, { version: 1, timeout: 4000 });
  }
  function changedData() { var d = currentDef(); if (d && d.onData) { d.onData(); } }

  /* GET /packs on the hub: is the pack installed, built, failing (no key)? */
  function xhr(method, url, body, cb) {
    var x;
    try { x = new XMLHttpRequest(); } catch (e) { cb(null); return; }
    var fired = false;
    function fin(v) { if (!fired) { fired = true; cb(v); } }
    x.onreadystatechange = function () {
      if (x.readyState !== 4) { return; }
      var data = null;
      try { data = JSON.parse(x.responseText); } catch (e2) { data = null; }
      fin(x.status ? { status: x.status, data: data } : null);
    };
    x.timeout = 4000;
    x.ontimeout = function () { fin(null); };
    try {
      x.open(method, url, true);
      if (body !== null) { x.setRequestHeader('Content-Type', 'text/plain'); }
      x.send(body);
    } catch (e3) { fin(null); }
  }
  function checkPackHub(done) {
    if (!window.Party || hub.state !== 'on') { packHub.state = 'nohub'; changedData(); if (done) { done(); } return; }
    xhr('GET', Party.url() + '/packs', null, function (r) {
      var entry = null, list = r && r.data && r.data.packs;
      if (list instanceof Array) { for (var i = 0; i < list.length; i++) { if (list[i] && list[i].name === PACK_NAME) { entry = list[i]; } } }
      if (!r) { packHub.state = 'nohub'; }
      else if (!entry) { packHub.state = 'absent'; }
      else {
        var err = String(entry.last_error || '');
        packHub.status = entry.status || '';
        packHub.count = entry.count || 0;
        packHub.error = err;
        if (entry.status === 'ok' || entry.status === 'expired' || entry.status === 'stale') { packHub.state = 'ok'; }
        else if (entry.status === 'building' || r.data.building === PACK_NAME || (r.data.queued instanceof Array && r.data.queued.indexOf(PACK_NAME) >= 0)) { packHub.state = 'building'; }
        else if (/NO_TMDB_KEY/.test(err)) { packHub.state = 'nokey'; }
        else if (/BAD_TMDB_KEY/.test(err)) { packHub.state = 'badkey'; }
        else if (err) { packHub.state = 'error'; }
        else { packHub.state = 'building'; }
      }
      packHub.at = now();
      changedData();
      if (done) { done(); }
    });
  }
  function rebuildPack(cb) {
    if (!window.Party) { cb(false); return; }
    xhr('POST', Party.url() + '/packs/' + PACK_NAME + '/rebuild', '{}', function (r) { cb(!!(r && (r.status === 202 || r.status === 429))); });
  }

  /* ----------------------------------------------------------- images */
  var IMG = {}, IMG_ORDER = [];
  function loadImg(url, cb, ms) {
    var e = IMG[url];
    if (e) { if (e.st === 'loading') { e.cbs.push(cb); } else { cb(e.st === 'ok' ? e.img : null); } return; }
    e = IMG[url] = { img: new Image(), st: 'loading', cbs: [cb] };
    IMG_ORDER.push(url);
    while (IMG_ORDER.length > 10) { var old = IMG_ORDER.shift(); if (IMG[old] && IMG[old].st !== 'loading') { delete IMG[old]; } }
    var fired = false;
    function fin(ok) {
      if (fired) { return; }
      fired = true;
      e.st = ok ? 'ok' : 'err';
      var list = e.cbs; e.cbs = [];
      if (!ok) { delete IMG[url]; }
      for (var i = 0; i < list.length; i++) { list[i](ok ? e.img : null); }
    }
    e.img.onload = function () { fin(true); };
    e.img.onerror = function () { fin(false); };
    setTimeout(function () { fin(false); }, ms || 9000);
    e.img.setAttribute('referrerpolicy', 'no-referrer');
    e.img.src = url;
  }
  /* a soft 160x90 copy of the frame: each pixel step is drawn from it (one tiny drawImage every 3 s) */
  function softCopy(img) {
    var c = document.createElement('canvas');
    c.width = 160; c.height = 90;
    var x = c.getContext('2d');
    x.imageSmoothingEnabled = true;
    try { x.imageSmoothingQuality = 'high'; } catch (e) { /* older engines */ }
    x.drawImage(img, 0, 0, 160, 90);
    return c;
  }
  function drawPixels(canvas, src, cols) {
    var rows = Math.max(2, Math.round(cols * 9 / 16));
    canvas.width = cols; canvas.height = rows;
    var x = canvas.getContext('2d');
    x.imageSmoothingEnabled = true;
    try { x.imageSmoothingQuality = 'high'; } catch (e) { /* older engines */ }
    x.drawImage(src, 0, 0, cols, rows);
  }

  /* ================================================================= prefs */
  var DEFAULT_CATS = ['soviet', 'cartoons', 'hollywood', 'kids'];
  function loadPrefs() {
    var p = TV.store.get('prefs', null) || {};
    return {
      mode: Kadr.MODES[p.mode] ? p.mode : 'frame',
      cats: p.cats instanceof Array && p.cats.length ? p.cats : DEFAULT_CATS.slice(),
      catsNY: p.catsNY instanceof Array && p.catsNY.length ? p.catsNY : ['newyear'],
      level: Kadr.LEVELS[p.level] ? p.level : 'normal',
      rounds: [5, 10, 15, 20].indexOf(p.rounds) >= 0 ? p.rounds : 10,
      answer: p.answer === 'type' ? 'type' : 'choice',
      festive: !!p.festive
    };
  }
  var prefs = loadPrefs();
  function savePrefs() { TV.store.set('prefs', prefs); }

  /* ---------------------------------------------------------- New Year */
  var NY_MODES = { auto: 'авто', on: 'всегда', off: 'выключен' };
  var NY_NEXT = { auto: 'on', on: 'off', off: 'auto' };
  function nyMode() { var m = TV.store.get('nymode', 'auto'); return NY_MODES[m] ? m : 'auto'; }
  function today() {
    /* test hook: window.KADR_TODAY = 'YYYY-MM-DD' pretends the TV clock shows that day */
    var f = window.KADR_TODAY, m = typeof f === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(f) : null;
    return m ? new Date(+m[1], +m[2] - 1, +m[3], 12, 0, 0) : new Date();
  }
  function dayNo() { return TV.dayNumber(today()); }
  function nyVisible() { var m = nyMode(); return m === 'on' || (m === 'auto' && Kadr.inSeason(today())); }
  function snowOn() { return TV.store.get('snow', true) !== false; }
  function lobbyFestive() { return prefs.festive && nyVisible(); }
  function visibleCats() {
    var out = [];
    for (var i = 0; i < Kadr.CATS.length; i++) { if (!Kadr.CATS[i].season || nyVisible()) { out.push(Kadr.CATS[i]); } }
    return out;
  }
  function chosenCats() {
    var list = lobbyFestive() ? prefs.catsNY : prefs.cats, out = [];
    for (var i = 0; i < list.length; i++) { var c = Kadr.catById(list[i]); if (c && (!c.season || nyVisible())) { out.push(c.id); } }
    if (!out.length) { out = lobbyFestive() ? ['newyear'] : DEFAULT_CATS.slice(); }
    return out;
  }
  function setCats(list) { if (lobbyFestive()) { prefs.catsNY = list; } else { prefs.cats = list; } savePrefs(); }

  var lookLayer = null, lookKey = null;
  function festiveScreen(name) {
    if (name === 'lobby' || name === 'cats') { return G && inGame ? !!G.cfg.festive : lobbyFestive(); }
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
    lookLayer.innerHTML = ART.garland + (snow ? snowHtml(30, 'ny-flake') : '');
    var bg = stageEl.querySelector('.kadr-bg');
    stageEl.insertBefore(lookLayer, bg ? bg.nextSibling : stageEl.firstChild);
  }
  function snowHtml(n, cls, small) {
    var out = '', r = TV.rng(20261231);
    for (var i = 0; i < n; i++) {
      var size = small ? 4 + Math.floor(r() * 3) * 2 : 6 + Math.floor(r() * 4) * 3;
      out += '<i class="' + cls + ' ' + cls + '--' + (i % 3) + '" style="left:' + ((i + r()) / n * 100).toFixed(2) + '%;width:' + size +
        'px;height:' + size + 'px;opacity:' + ((small ? 0.3 : 0.35) + r() * 0.45).toFixed(2) + ';animation-duration:' +
        (11 + r() * 10).toFixed(1) + 's;animation-delay:' + (-r() * 21).toFixed(1) + 's"></i>';
    }
    return out;
  }

  /* ---------------------------------------------------------- records */
  function loadStats() { var s = TV.store.get('stats', null) || {}; return { games: s.games || 0, right: s.right || 0, asked: s.asked || 0 }; }
  var stats = loadStats();
  function best(mode) { var b = TV.store.get('best', null) || {}; return b[mode] || null; }
  function setBest(mode, v) { var b = TV.store.get('best', null) || {}; b[mode] = v; TV.store.set('best', b); }
  function rememberSeen(ids) {
    var s = TV.store.get('seen', []);
    if (!(s instanceof Array)) { s = []; }
    s = s.concat(ids);
    if (s.length > 400) { s = s.slice(s.length - 400); }
    TV.store.set('seen', s);
  }

  /* ================================================================== art */
  var ART = {};
  ART.reel = '<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg"><circle cx="60" cy="60" r="56" fill="currentColor"/>' +
    '<g fill="#0c0a10"><circle cx="60" cy="27" r="14"/><circle cx="60" cy="93" r="14"/><circle cx="27" cy="60" r="14"/><circle cx="93" cy="60" r="14"/><circle cx="60" cy="60" r="7"/></g></svg>';
  ART.modes = {
    frame: '<svg viewBox="0 0 72 72" xmlns="http://www.w3.org/2000/svg" fill="currentColor"><rect x="6" y="14" width="12" height="12" rx="2"/><rect x="22" y="14" width="12" height="12" rx="2" opacity=".55"/>' +
      '<rect x="38" y="14" width="12" height="12" rx="2"/><rect x="54" y="14" width="12" height="12" rx="2" opacity=".35"/><rect x="6" y="30" width="12" height="12" rx="2" opacity=".35"/>' +
      '<rect x="22" y="30" width="28" height="28" rx="3"/><rect x="54" y="30" width="12" height="12" rx="2" opacity=".55"/><rect x="6" y="46" width="12" height="12" rx="2" opacity=".7"/><rect x="54" y="46" width="12" height="12" rx="2"/></svg>',
    tiles: '<svg viewBox="0 0 72 72" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="5"><rect x="8" y="14" width="56" height="44" rx="4"/>' +
      '<path d="M8 36 H64 M27 14 V58 M45 14 V58"/><rect x="29" y="16" width="14" height="18" fill="currentColor" stroke="none"/><rect x="47" y="38" width="15" height="18" fill="currentColor" stroke="none"/></svg>',
    year: '<svg viewBox="0 0 72 72" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="5" stroke-linejoin="round"><rect x="10" y="14" width="52" height="48" rx="6"/>' +
      '<path d="M10 28 H62 M24 8 V20 M48 8 V20"/><path d="M26 40 h8 v14 M42 40 h8 l-6 14" stroke-linecap="round"/></svg>',
    plot: '<svg viewBox="0 0 72 72" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"><rect x="8" y="10" width="56" height="52" rx="5"/>' +
      '<rect x="14" y="16" width="44" height="40" rx="2" stroke-width="2"/><path d="M22 28 H50 M22 37 H50 M22 46 H40"/></svg>',
    daily: '<svg viewBox="0 0 72 72" xmlns="http://www.w3.org/2000/svg" fill="currentColor"><circle cx="36" cy="36" r="14"/>' +
      '<g stroke="currentColor" stroke-width="5" stroke-linecap="round"><path d="M36 6 V14 M36 58 V66 M6 36 H14 M58 36 H66 M15 15 L20 20 M52 52 L57 57 M57 15 L52 20 M20 52 L15 57"/></g></svg>'
  };
  ART.flake = (function () {
    var arms = '';
    for (var a = 0; a < 6; a++) { arms += '<g transform="rotate(' + (a * 60) + ' 36 36)"><path d="M36 36 V6 M36 15 L28 8 M36 15 L44 8 M36 25 L29 19 M36 25 L43 19"/></g>'; }
    return '<svg viewBox="0 0 72 72" xmlns="http://www.w3.org/2000/svg" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round">' + arms +
      '<circle cx="36" cy="36" r="5" fill="currentColor" stroke="none"/></svg>';
  })();
  ART.garland = (function () {
    var colors = ['#ff4f5e', '#ffd36b', '#2fcf7a', '#ffd36b'], wire = 'M0 8', bulbs = '', n = 0;
    for (var x = 0; x < 1920; x += 240) {
      wire += ' Q' + (x + 120) + ' 46 ' + (x + 240) + ' 8';
      for (var k = 1; k <= 3; k++) {
        var t = k / 4, bx = x + 240 * t, by = 8 * (1 - t) * (1 - t) + 2 * (1 - t) * t * 46 + t * t * 8;
        bulbs += '<g transform="translate(' + bx.toFixed(1) + ' ' + by.toFixed(1) + ')"><rect x="-5" y="-2" width="10" height="9" rx="2" fill="#3a3646"/>' +
          '<ellipse cx="0" cy="17" rx="9" ry="12" fill="' + colors[n % colors.length] + '"/></g>';
        n++;
      }
    }
    return '<svg class="ny-garland" viewBox="0 0 1920 66" xmlns="http://www.w3.org/2000/svg"><path d="' + wire + '" fill="none" stroke="#2c5a3a" stroke-width="4"/>' + bulbs + '</svg>';
  })();
  function art(cls, svg, parent) { var d = el('div', cls, null, parent); d.innerHTML = svg; return d; }
  /* marquee: the game title in a sign with light bulbs around (bulbs are static dots; a few blink with opacity) */
  function marquee(parent) {
    var m = el('div', 'marquee', null, parent);
    var bulbs = el('div', 'marquee-bulbs', null, m), html = '';
    var W = 620, H = 250, step = 44, x, y, i = 0;
    for (x = 22; x < W; x += step) { html += bulb(x, 0, i++); html += bulb(x, H, i++); }
    for (y = step; y < H - 10; y += step) { html += bulb(0, y, i++); html += bulb(W, y, i++); }
    bulbs.innerHTML = html;
    var sign = el('div', 'marquee-sign', null, m);
    el('div', 'marquee-kicker', 'кинозал на диване', sign);
    el('div', 'marquee-word', 'КАДР', sign);
    return m;
  }
  function bulb(x, y, i) { return '<i class="bulb' + (i % 5 === 0 ? ' bulb--blink' : '') + '" style="left:' + x + 'px;top:' + y + 'px"></i>'; }

  /* ================================================================== hub */
  var hub = { state: 'checking', room: null, code: '', joinUrl: '', link: '' };
  function phonesUsable() { return !!(hub.room && hub.code && hub.link !== 'offline'); }
  function notifyHub() { var d = currentDef(); if (d && d.onHub) { d.onHub(); } }
  function hubCheck(done) {
    if (!window.Party) { hub.state = 'off'; notifyHub(); if (done) { done(false); } return; }
    if (hub.state !== 'on') { hub.state = 'checking'; notifyHub(); }
    Party.available(function (ok) {
      if (ok) { hub.state = 'on'; if (!hub.room) { openRoom(); } }
      else if (!hub.room) { hub.state = 'off'; }
      notifyHub();
      if (done) { done(ok); }
    });
  }
  function openRoom() {
    hub.room = Party.host({ game: 'kadr', title: 'Кадр' }, {
      onReady: function (info) {
        var was = hub.code;
        hub.joinUrl = info.joinUrl;
        hub.code = info.code;
        var saved = TV.store.get('game', null);
        if (saved && !saved.G.cfg.solo && saved.code !== info.code) { TV.store.remove('game'); }
        if (G && inGame && !G.cfg.solo && was && was !== info.code) {
          leaveGame();
          var c = TV.current();
          if (c && (c.name === 'game' || c.name === 'result')) { TV.home(); }
          TV.toast('Комната пересоздана — войдите заново по новому коду');
        }
        sent = {};
        changed();
      },
      onJoin: function (p) { joined(p); },
      onRejoin: function (p) { delete offSince[p.id]; joined(p); },
      onLeave: function (p) {
        offSince[p.id] = now();
        if (p.gone) { dropPlayer(p.id, false); }
        changed();
      },
      onPlayers: function () { sent = {}; changed(); },
      onEvent: onPhoneEvent,
      onStatus: function (s) { hub.link = s; notifyHub(); },
      onError: function () { /* onStatus tells the screens */ }
    });
  }
  function roomPlayers() {
    var out = [], list = hub.room ? hub.room.players() : [];
    for (var i = 0; i < list.length; i++) { if (!list[i].gone) { out.push(list[i]); } }
    return out;
  }
  function onlineCount() { var n = 0, l = roomPlayers(); for (var i = 0; i < l.length; i++) { if (l[i].online !== false) { n++; } } return n; }
  function isOnline(pid) { var p = hub.room && hub.room.player(pid); return !!(p && p.online !== false && !p.gone); }
  var COLORS = ['#ff6b5e', '#4c9bff', '#ffc83d', '#3ddc84', '#b47bff', '#ff9f43', '#2ad4c4', '#ff6fb5'];
  function hubLabel() {
    if (hub.state === 'checking') { return 'Ищем хаб…'; }
    if (!phonesUsable()) { return 'Без телефонов'; }
    var n = onlineCount();
    return n ? 'Телефонов: ' + n : 'Хаб на связи';
  }

  /* ================================================================= game */
  var G = null, inGame = false, sent = {}, offSince = {}, vseq = 0;
  var live = { img: null, soft: null, step: -1, open: -1, shownSec: -1, load: null, paused: 0, fails: 0 };

  function save() { if (G && inGame) { TV.store.set('game', { code: hub.code, G: G }); } }
  function savedGame() {
    var s = TV.store.get('game', null);
    return s && s.G && s.G.v === 1 && s.G.seq && s.G.seq.length && s.G.phase !== 'over' ? s : null;
  }
  function leaveGame() { G = null; inGame = false; TV.store.remove('game'); syncPhones(); }
  var dirty = false;
  function changed() { save(); syncPhones(); paint(); }
  function paint() {
    if (TV.dialogOpen()) { dirty = true; return; }       /* never redraw (and move focus) under a dialog */
    dirty = false;
    var d = currentDef();
    if (d && d.onState) { d.onState(); }
  }

  function joined(p) {
    if (G && inGame && !G.cfg.solo && G.phase !== 'over') {
      if (!G.P[p.id]) { addPlayer(p); TV.toast(p.name + ' в игре'); }
      else if (G.P[p.id].name !== p.name) { G.P[p.id].name = p.name; }
    }
    changed();
  }
  function addPlayer(p) {
    G.P[p.id] = { name: p.name, color: COLORS[G.order.length % COLORS.length], score: 0, right: 0 };
    G.order.push(p.id);
  }
  function dropPlayer(pid, kick) {
    if (kick && hub.room) { hub.room.kick(pid); }
    if (G && G.P[pid]) { G.P[pid].gone = true; }
    changed();
  }
  function players() { var out = []; if (!G) { return out; } for (var i = 0; i < G.order.length; i++) { if (!G.P[G.order[i]].gone) { out.push(G.order[i]); } } return out; }
  function standings() {
    var list = players().slice();
    list.sort(function (a, b) { return G.P[b].score - G.P[a].score || G.order.indexOf(a) - G.order.indexOf(b); });
    var out = [], rank = 0, last = null;
    for (var i = 0; i < list.length; i++) {
      var p = G.P[list[i]];
      if (last === null || p.score !== last) { rank = i + 1; last = p.score; }
      out.push({ id: list[i], name: p.name, color: p.color, score: p.score, right: p.right, rank: rank });
    }
    return out;
  }

  /* ---------------------------------------------------------- start */
  function poolFor(cfg) {
    var mode = cfg.mode, src;
    if (mode === 'plot') { src = PLOT; }
    else if (mode === 'year') { src = framesReady() ? ITEMS.filter(function (i) { return i.img.length; }) : PLOT; }
    else { src = ITEMS; }
    return { src: src, list: Kadr.pool(src, cfg.cats, mode === 'year' && !framesReady() ? 'plot' : mode, cfg.level, Math.max(8, cfg.rounds + 4)) };
  }
  function canStart(cfg) {
    if (Kadr.MODES[cfg.mode].img && !framesReady()) { return 'frames'; }
    var p = poolFor(cfg).list;
    if (p.length < 4) { return 'few'; }
    return '';
  }
  function newGame(cfg) {
    var r = cfg.daily ? TV.rng('kadr-daily-' + cfg.day) : Math.random;
    var P = poolFor(cfg);
    var seen = cfg.daily ? [] : TV.store.get('seen', []);
    var picked = Kadr.pickRounds(P.list, cfg.rounds + 6, r, seen);   /* a few spares for frames that will not load */
    var seq = [], spare = [];
    for (var i = 0; i < picked.length; i++) { (seq.length < cfg.rounds ? seq : spare).push(picked[i].id); }
    var fr = [];
    for (var f = 0; f < seq.length; f++) { var it = BY_ID[seq[f]]; fr.push(it && it.img.length ? Math.floor(r() * it.img.length) : 0); }
    G = { v: 1, cfg: cfg, seq: seq, spare: spare, fr: fr, n: 0, phase: 'load', P: {}, order: [], R: null, startedAt: now() };
    lastOver = null;
    if (cfg.solo) { G.P.tv = { name: 'Вы', color: COLORS[0], score: 0, right: 0 }; G.order.push('tv'); }
    else { var list = roomPlayers(); for (var k = 0; k < list.length; k++) { addPlayer(list[k]); } }
    if (!cfg.daily) { rememberSeen(seq); }
    inGame = true;
  }
  function startGame(cfg) {
    newGame(cfg);
    sent = {};
    TV.go('game');
    startRound();
  }
  function cfgFromPrefs(solo) {
    return { mode: prefs.mode, cats: chosenCats(), level: prefs.level, rounds: prefs.rounds,
      answer: solo || prefs.mode === 'year' ? 'choice' : prefs.answer, festive: lobbyFestive(), solo: solo, daily: false };
  }

  /* ------------------------------------------------------------ rounds */
  function roundRng() { return G.cfg.daily ? TV.rng('kadr-daily-' + G.cfg.day + '-' + G.n + '-' + (G.R ? G.R.tries : 0)) : Math.random; }
  function itemOf(id) { return BY_ID[id] || null; }
  function startRound(keepItem) {
    var mode = G.cfg.mode, id = G.seq[G.n], item = itemOf(id);
    var tries = keepItem && G.R ? G.R.tries : 0;
    G.R = { n: G.n, id: id, tries: tries, frame: 0, correct: -1, opts: [], ans: {}, res: null, t0: 0, dur: 0 };
    if (!item) { return replaceItem(); }
    var r = roundRng();
    if (mode !== 'year') {
      var P = poolFor(G.cfg);
      var o = Kadr.options(item, P.list, P.src.concat(PLOT), r, G.cfg.cats);
      if (o.ids.length < 4) { o = Kadr.options(item, P.list, ITEMS.concat(PLOT), r, G.cfg.cats); }
      G.R.opts = o.ids; G.R.correct = o.correct;
    }
    if (item.img && item.img.length) { G.R.frame = (G.fr[G.n] || 0) % item.img.length; }
    G.phase = 'load';
    live = { img: null, soft: null, step: -1, open: -1, shownSec: -1, load: null, paused: 0, fails: live.fails || 0 };
    changed();
    var needImg = Kadr.MODES[mode].img || (mode === 'year' && item.img && item.img.length);
    if (needImg) { loadFrame(item, 0); }
    else { beginSoon(); }
  }
  function beginSoon() {
    var c = TV.current();
    if (c && c.name === 'game') { TV.after(900, function () { if (G && G.phase === 'load') { beginQuestion(); } }); }
    else { beginQuestion(); }
  }
  function loadFrame(item, attempt) {
    var n = item.img.length, idx = (G.R.frame + attempt) % n, rid = G.R.n + ':' + G.R.tries;
    var t = now();
    live.load = rid;
    loadImg(imgUrl(item.img[idx]), function (img) {
      if (!G || !G.R || live.load !== rid || G.phase !== 'load') { return; }
      if (img) {
        G.R.frame = idx;
        live.img = img;
        try { live.soft = softCopy(img); } catch (e) { live.soft = null; }
        live.fails = 0;
        var wait = Math.max(0, 700 - (now() - t));
        if (wait) { setTimeout(function () { if (G && G.phase === 'load' && live.load === rid) { beginQuestion(); } }, wait); }
        else { beginQuestion(); }
      } else if (attempt + 1 < Math.min(n, 3)) {
        loadFrame(item, attempt + 1);
      } else {
        live.fails++;
        replaceItem();
      }
    }, 9000);
  }
  /* the frame did not load: take a spare film; after three films in a row give up */
  function replaceItem() {
    if (live.fails >= 3 || !G.spare.length) {
      G.phase = 'stuck';
      changed();
      return;
    }
    G.seq[G.n] = G.spare.shift();
    var it = BY_ID[G.seq[G.n]];
    G.fr[G.n] = it && it.img.length ? Math.floor(roundRng()() * it.img.length) : 0;
    G.R.tries++;
    startRound(true);
  }
  function durMs() { return (G.cfg.answer === 'type' ? Kadr.TYPE_SEC : Kadr.MODES[G.cfg.mode].sec) * 1000; }
  function beginQuestion() {
    if (!G || G.phase !== 'load') { return; }
    G.phase = 'q';
    G.R.t0 = now();
    G.R.dur = durMs();
    live.step = -1; live.open = -1; live.shownSec = -1;
    changed();
    tick();
  }
  function elapsed() {
    if (!G || !G.R || !G.R.t0) { return 0; }
    var t = live.paused || now();
    return Math.max(0, t - G.R.t0);
  }
  function answer(pid, value, ms, typed) {
    if (!G || G.phase !== 'q' || !G.P[pid] || G.R.ans[pid]) { return; }
    G.R.ans[pid] = { v: value, ms: Math.max(0, Math.min(G.R.dur, ms)), typed: !!typed };
    if (G.cfg.solo) { endQuestion(); return; }
    TV.sfx('tick');
    changed();
    checkAllIn();
  }
  function checkAllIn() {
    var list = players(), waiting = false, t = now();
    if (!list.length) { return; }
    for (var i = 0; i < list.length; i++) {
      var pid = list[i];
      if (G.R.ans[pid]) { continue; }
      if (isOnline(pid)) { return; }                               /* somebody online is still thinking */
      if (offSince[pid] && t - offSince[pid] < 10000) { waiting = true; }  /* a phone that just blinked off */
    }
    if (!waiting) { endQuestion(); }
  }
  function endQuestion() {
    if (!G || G.phase !== 'q') { return; }
    var item = itemOf(G.R.id);
    G.R.res = Kadr.settle(G.cfg.mode, G.R, G.R.ans, item, G.R.dur);
    var list = players(), anyRight = false;
    for (var i = 0; i < list.length; i++) {
      var r = G.R.res[list[i]];
      if (r) { G.P[list[i]].score += r.pts; if (r.ok) { G.P[list[i]].right++; anyRight = true; } }
    }
    G.phase = 'reveal';
    TV.sfx(anyRight ? 'good' : 'bad');
    changed();
    preloadNext();
  }
  function preloadNext() {
    var id = G.seq[G.n + 1], it = id && itemOf(id);
    if (it && it.img && it.img.length && (Kadr.MODES[G.cfg.mode].img || G.cfg.mode === 'year')) {
      loadImg(imgUrl(it.img[(G.fr[G.n + 1] || 0) % it.img.length]), function () {}, 15000);
    }
  }
  /* host override in «Хардкор»: OK on a player's typed answer flips it */
  function toggleTyped(pid) {
    if (!G || G.phase !== 'reveal' || !G.R.res || !G.R.res[pid] || !G.R.ans[pid] || !G.R.ans[pid].typed) { return; }
    var r = G.R.res[pid], P = G.P[pid];
    P.score -= r.pts; if (r.ok) { P.right--; }
    r.ok = !r.ok;
    G.R.ans[pid].ok = r.ok;
    r.pts = r.ok ? Kadr.speedPoints(G.R.ans[pid].ms, G.R.dur) : 0;
    P.score += r.pts; if (r.ok) { P.right++; }
    changed();
  }
  function nextRound() {
    if (!G || G.phase !== 'reveal') { return; }
    if (G.n + 1 >= G.seq.length) { finishGame(); return; }
    G.n++;
    startRound();
  }
  function finishGame() {
    G.phase = 'over';
    var me = G.cfg.solo ? G.P.tv : null;
    stats.games++;
    var list = players();
    for (var i = 0; i < list.length; i++) { stats.right += G.P[list[i]].right; }
    stats.asked += G.seq.length * Math.max(1, list.length);
    TV.store.set('stats', stats);
    G.result = { record: false, day: dayNo() };
    if (me && G.cfg.daily) {
      var d = TV.store.get('daily', null);
      if (!d || d.day !== G.cfg.day) {
        TV.store.set('daily', { day: G.cfg.day, score: me.score, right: me.right, of: G.seq.length });
        var st = TV.store.get('streak', null) || { last: -10, n: 0 };
        st.n = st.last === G.cfg.day - 1 ? st.n + 1 : 1; st.last = G.cfg.day;
        TV.store.set('streak', st);
        G.result.first = true;
      }
    } else if (me) {
      var key = G.cfg.mode + (G.cfg.festive ? '-ny' : ''), b = best(key);
      if (!b || me.score > b.score) { setBest(key, { score: me.score, right: me.right, of: G.seq.length }); G.result.record = !!b || me.score > 0; }
      G.result.prev = b;
    }
    TV.sfx('win');
    inGame = false;
    TV.store.remove('game');
    syncPhones();
    TV.replace('result');
  }

  /* ------------------------------------------------------------- clock */
  function tick() {
    if (dirty && !TV.dialogOpen()) { paint(); }
    if (G && G.phase === 'q' && !live.paused) {
      var e = elapsed();
      if (e >= G.R.dur) { endQuestion(); return; }
      if (!G.cfg.solo) {
        /* phones that went dark long ago do not hold the round */
        var list = players();
        for (var i = 0; i < list.length; i++) { if (!G.R.ans[list[i]] && !isOnline(list[i]) && offSince[list[i]] && now() - offSince[list[i]] >= 10000) { checkAllIn(); break; } }
      }
    }
    var d = currentDef();
    if (d && d.onTick) { d.onTick(); }
  }
  setInterval(tick, 100);

  /* ============================================================== phones */
  var OPT_COLORS = ['red', 'green', 'yellow', 'blue'];
  function header() { return G ? 'Кадр ' + (G.n + 1) + ' из ' + G.seq.length : 'Кадр'; }
  function viewFor(pid) {
    if (!G || G.cfg.solo || !G.P[pid] || G.P[pid].gone) {
      if (G && inGame && !G.cfg.solo && G.phase !== 'over') { return { type: 'lobby', title: 'Игра уже идёт', text: 'Подожди — тебя добавят со следующего кадра.' }; }
      return { type: 'lobby', text: 'Смотри на экран телевизора — скоро начнём' };
    }
    if (G.phase === 'over') { return overView(pid); }
    var R = G.R, item = R && itemOf(R.id), mode = G.cfg.mode;
    if (G.phase === 'load' || G.phase === 'stuck') {
      return { type: 'message', icon: '●', title: 'Заряжаем плёнку…', text: 'Смотри на экран телевизора.' };
    }
    if ((G.phase === 'q' || G.phase === 'reveal') && item) {
      var v, id = 'q' + NONCE + '-' + G.n + '-' + R.tries;
      if (mode === 'year') {
        v = { type: 'number', text: 'В каком году вышел «' + item.t + '»?', min: 1900, max: 2030, unit: 'г.', placeholder: 'Год', button: 'Ответить' };
      } else if (G.cfg.answer === 'type') {
        v = { type: 'text', title: 'Хардкор', text: (mode === 'plot' ? 'Узнали по описанию? ' : 'Что это за ' + (item.k === 'tv' ? 'сериал или фильм?' : 'фильм?')) + ' Напишите название', max: 60, placeholder: 'Название', button: 'Отправить' };
      } else {
        var opts = [];
        for (var i = 0; i < R.opts.length; i++) { var it = itemOf(R.opts[i]); opts.push({ id: String(i), text: (i + 1) + '. ' + (it ? it.t : '?'), color: OPT_COLORS[i] }); }
        v = { type: 'choice', text: mode === 'plot' ? 'Какой фильм описан на экране?' : 'Что за фильм на экране?', options: opts };
      }
      v._id = id;
      if (G.phase === 'reveal') { v.reveal = revealFor(pid, item); v.locked = true; }
      return v;
    }
    return { type: 'lobby', text: 'Смотри на экран телевизора' };
  }
  function revealFor(pid, item) {
    var r = G.R.res && G.R.res[pid], a = G.R.ans[pid], total = G.P[pid].score;
    var tail = 'Всего: ' + pts(total);
    if (G.cfg.mode === 'year') {
      return { correct: item.y, result: r && r.ok ? 'good' : (r && r.pts ? 'neutral' : 'bad'), title: a ? (r.ok ? 'Точно!' : 'Мимо на ' + r.d + ' ' + plural(r.d, 'год', 'года', 'лет')) : 'Нет ответа',
        text: (r ? '+' + r.pts + (r.best ? ' (ближе всех)' : '') + ' · ' : '') + tail };
    }
    if (G.cfg.answer === 'type') {
      return { result: r && r.ok ? 'good' : 'bad', title: !a ? 'Нет ответа' : (r.ok ? 'Верно!' : 'Мимо'), text: 'Это «' + item.t + '». ' + (r && r.ok ? '+' + r.pts + ' · ' : '') + tail };
    }
    return { correct: String(G.R.correct), text: (r && r.ok ? '+' + r.pts + ' · ' : '') + tail };
  }
  function overView(pid) {
    var rows = standings(), me = null;
    for (var i = 0; i < rows.length; i++) { if (rows[i].id === pid) { me = rows[i]; } }
    if (!me) { return { type: 'lobby', title: 'Игра окончена', text: 'Смотри результаты на телевизоре.' }; }
    return { type: 'message', state: me.rank === 1 ? 'good' : 'neutral', icon: me.rank === 1 ? '★' : String(me.rank),
      title: me.rank === 1 ? 'Первое место!' : me.rank + '-е место', text: pts(me.score) + ' · угадано ' + me.right + ' из ' + G.seq.length };
  }
  var lastOver = null;
  function push(pid) {
    if (!hub.room) { return; }
    var v = G ? viewFor(pid) : ((lastOver && lastOver[pid]) || { type: 'lobby', text: 'Смотри на экран телевизора' });
    v.header = G ? header() : 'Кадр';
    if (G && G.P[pid] && !G.cfg.solo) { v.score = G.P[pid].score; }
    var fixed = v._id; delete v._id;
    var json = JSON.stringify(v), prev = sent[pid];
    if (prev && prev.json === json) { return; }
    var id = fixed || ('v' + NONCE + '-' + (++vseq));
    if (fixed && (!prev || prev.id !== fixed) && G && G.phase === 'q') {
      var left = Math.max(3, Math.ceil((G.R.dur - elapsed()) / 1000));
      v.timer = { seconds: left };
    }
    v.id = id;
    sent[pid] = { json: json, id: id };
    hub.room.send(pid, v);
  }
  function syncPhones() {
    if (!hub.room) { return; }
    var list = roomPlayers();
    for (var i = 0; i < list.length; i++) { push(list[i].id); }
  }
  function onPhoneEvent(player, ev) {
    var pid = player.id, s = sent[pid];
    if (!s || ev.view_id !== s.id || !G || G.phase !== 'q') { return; }
    if (G.cfg.mode === 'year') {
      var y = parseInt(ev.value, 10);
      if (!isNaN(y)) { answer(pid, y, ev.ms); }
    } else if (G.cfg.answer === 'type') {
      answer(pid, String(ev.value || '').slice(0, 60), ev.ms, true);
    } else {
      var k = parseInt(ev.value, 10);
      if (k >= 0 && k < 4) { answer(pid, k, ev.ms); }
    }
  }

  /* ================================================================ chips */
  function hubChip() { var c = el('div', 'tv-chip hub-chip', hubLabel()); c.setAttribute('data-hubchip', ''); return c; }
  function paintHubChips(root) {
    var list = root.querySelectorAll('[data-hubchip]');
    for (var i = 0; i < list.length; i++) { list[i].textContent = hubLabel(); list[i].classList.toggle('is-off', !phonesUsable()); }
  }
  function framesChip() { var c = el('div', 'tv-chip frames-chip', ''); c.setAttribute('data-frameschip', ''); return c; }
  function paintFramesChips(root) {
    var list = root.querySelectorAll('[data-frameschip]');
    for (var i = 0; i < list.length; i++) {
      list[i].textContent = framesReady() ? 'Кадры: ' + pack.count : 'Кадры не подключены';
      list[i].classList.toggle('is-off', !framesReady());
    }
  }

  /* ================================================================= home */
  screen('home', {
    render: function (root) {
      var self = this;
      self.root = root;
      var right = el('div', 'tv-row');
      right.appendChild(framesChip());
      right.appendChild(hubChip());
      var ui = TV.layout(root, { right: right, hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'открыть'], ['Назад', 'выход']] });
      var home = el('div', 'home', null, ui.body);
      var left = el('div', 'home-left', null, home);
      marquee(left);
      el('p', 'tv-lead home-lead', 'Узнайте фильм по одному кадру. Играйте пультом или с телефонов — хоть всей семьёй.', left);
      var links = el('div', 'home-links', null, left);
      links.appendChild(TV.button('Как играть', function () { TV.go('how'); }, 'tv-btn--small', { id: 'how' }));
      links.appendChild(TV.button('Настройки', function () { TV.go('prefs'); }, 'tv-btn--small', { id: 'prefs' }));
      links.appendChild(TV.button('Об игре', function () { TV.go('about'); }, 'tv-btn--small', { id: 'about' }));

      var saved = savedGame(), ny = nyVisible();
      self.ny = ny; self.frames = framesReady();
      self.fresh = !self.refreshing;
      var col = el('div', 'home-right', null, home);
      if (saved) {
        var res = el('div', 'resume', [el('div', 'resume-title', 'Продолжить игру'), el('div', 'resume-sub', resumeLine(saved.G))], col);
        focusable(res, 'resume', true);
        res.addEventListener('click', function () { resume(); });
      }
      var grid = el('div', 'mode-grid' + (saved ? ' is-tight' : ''), null, col);
      var auto = saved ? null : (ny && prefs.festive ? 'ny' : prefs.mode);
      for (var i = 0; i < Kadr.MODE_ORDER.length; i++) { grid.appendChild(modeTile(Kadr.MODE_ORDER[i], auto === Kadr.MODE_ORDER[i])); }
      grid.appendChild(dailyTile());
      if (ny) { grid.appendChild(nyTile(auto === 'ny')); }
      self.warn = el('div', 'home-warn', null, col);
      self.paint();
    },
    paint: function () {
      paintHubChips(this.root);
      paintFramesChips(this.root);
      var w = this.warn, f = framesReady();
      TV.clear(w);
      w.className = 'home-warn' + (f ? '' : ' is-on');
      if (!f) {
        var b = el('div', 'warn-btn', [el('b', '', 'Кадров пока нет. '), document.createTextNode('Нужен бесплатный ключ TMDB на домашнем сервере — как подключить ▶')], w);
        focusable(b, 'setup');
        b.addEventListener('click', function () { TV.go('setup'); });
      }
    },
    onShow: function () {
      /* back from a game or a setting: tiles (resume, today's result, New Year) may have changed */
      if (this.fresh) { this.fresh = false; this.paint(); return; }
      this.refreshing = true;
      TV.refresh();
      this.refreshing = false;
    },
    onHub: function () { this.paint(); },
    onData: function () { if (framesReady() !== this.frames) { TV.refresh(); } else { this.paint(); } }
  });

  function resumeLine(g) {
    var m = Kadr.MODES[g.cfg.mode].title;
    if (g.cfg.daily) { return 'Кадр дня · ' + (g.n + 1) + ' из ' + g.seq.length; }
    if (g.cfg.solo) { return m + ' · кадр ' + (g.n + 1) + ' из ' + g.seq.length + ' · ' + pts(g.P.tv.score); }
    var names = [];
    for (var i = 0; i < g.order.length && i < 3; i++) { names.push(g.P[g.order[i]].name); }
    return m + ' · ' + names.join(', ') + (g.order.length > 3 ? ' и ещё ' + (g.order.length - 3) : '');
  }
  function modeTile(m, autofocus) {
    var d = Kadr.MODES[m], locked = d.img && !framesReady();
    var t = el('div', 'mode-tile' + (locked ? ' is-locked' : ''), [art('mode-mark', ART.modes[m]),
      el('div', 'mode-text', [el('div', 'mode-title', d.title), el('div', 'mode-sub', locked ? 'Нужны кадры — подключите TMDB' : SHORT[m])])]);
    focusable(t, 'mode-' + m, autofocus);
    t.addEventListener('click', function () {
      if (locked) { TV.go('setup'); return; }
      openLobby(m, false);
    });
    return t;
  }
  var SHORT = { frame: 'Кадр проявляется из пикселей', tiles: 'Кадр открывается по кусочку', year: 'Назовите год — ближе всех выигрывает', plot: 'Сюжет в двух словах · без интернета' };
  function dailyTile() {
    var d = TV.store.get('daily', null), done = d && d.day === dayNo();
    var sub = done ? 'Сегодня: ' + d.right + ' из ' + d.of + ' · ' + pts(d.score) : (framesReady() ? '5 кадров' : '5 фильмов') + ' — одни и те же весь день';
    var st = TV.store.get('streak', null);
    if (!done && st && st.last === dayNo() - 1 && st.n > 1) { sub = 'Серия ' + st.n + ' ' + plural(st.n, 'день', 'дня', 'дней') + ' — не прерывайте!'; }
    var t = el('div', 'mode-tile mode-tile--daily' + (done ? ' is-done' : ''), [art('mode-mark', ART.modes.daily),
      el('div', 'mode-text', [el('div', 'mode-title', framesReady() ? 'Кадр дня' : 'Фильм дня'), el('div', 'mode-sub', sub)])]);
    focusable(t, 'mode-daily');
    t.addEventListener('click', function () { startDaily(); });
    return t;
  }
  function nyTile(autofocus) {
    var t = el('div', 'mode-tile mode-tile--ny');
    var snow = el('div', 'ny-tile-snow', null, t);
    snow.innerHTML = snowHtml(12, 'ny-tflake', true);
    var mark = el('div', 'mode-mark mode-mark--ny', null, t);
    mark.innerHTML = ART.flake;
    el('div', 'mode-text', [el('div', 'mode-title', 'Новогоднее кино'), el('div', 'mode-sub', 'Праздничная подборка — сюрприз')], t);
    focusable(t, 'mode-ny', autofocus);
    t.addEventListener('click', function () { openLobby(null, true); });
    return t;
  }
  function confirmNew(go) {
    if (savedGame()) {
      TV.dialog({ title: 'Начать заново?', text: 'Незаконченная игра будет закрыта.',
        buttons: [{ label: 'Отмена', primary: true }, { label: 'Новая игра', onPick: function () { leaveGame(); go(); } }] });
    } else { go(); }
  }
  function openLobby(mode, festive) {
    confirmNew(function () {
      prefs.festive = !!festive;
      if (mode) { prefs.mode = mode; }
      if (festive && Kadr.MODES[prefs.mode].img && !framesReady()) { prefs.mode = 'plot'; }
      savePrefs();
      TV.go('lobby');
    });
  }
  function startDaily() {
    var d = TV.store.get('daily', null), day = dayNo();
    var go = function () {
      confirmNew(function () {
        var cats = [];
        for (var i = 0; i < Kadr.CATS.length; i++) { if (!Kadr.CATS[i].season) { cats.push(Kadr.CATS[i].id); } }
        var cfg = { mode: framesReady() ? 'frame' : 'plot', cats: cats, level: 'normal', rounds: 5, answer: 'choice', festive: false, solo: true, daily: true, day: day };
        if (poolFor(cfg).list.length < 5) { TV.toast('Мало фильмов для игры дня'); return; }
        startGame(cfg);
      });
    };
    if (d && d.day === day) {
      TV.dialog({ title: 'Сегодня уже сыграно', text: 'Ваш результат: ' + d.right + ' из ' + d.of + ', ' + pts(d.score) + '. Можно пройти ещё раз — для удовольствия, без записи.',
        buttons: [{ label: 'Сыграть ещё', primary: true, onPick: go }, { label: 'Назад' }] });
      return;
    }
    go();
  }
  function resume() {
    var s = savedGame();
    if (!s) { TV.refresh(); return; }
    var go = function () {
      G = s.G; inGame = true; sent = {};
      if (!G.cfg.solo) {
        var list = roomPlayers();
        for (var i = 0; i < list.length; i++) { if (!G.P[list[i].id]) { addPlayer(list[i]); } }
      }
      TV.go('game');
      if (G.phase === 'reveal') { changed(); preloadNext(); }
      else { startRound(true); }
    };
    if (s.G.cfg.solo) { go(); return; }
    if (!phonesUsable()) {
      TV.dialog({ title: 'Нужен хаб', text: 'Игра шла с телефонами, а хаб ' + hubHost() + ' сейчас не отвечает.',
        buttons: [{ label: 'Проверить ещё раз', primary: true, onPick: function () { hubCheck(function (ok) { TV.toast(ok ? 'Хаб на связи' : 'Хаб не отвечает'); }); } }, { label: 'Закрыть' }] });
      return;
    }
    if (hub.code && s.code !== hub.code) {
      TV.store.remove('game');
      TV.dialog({ title: 'Комната закрылась', text: 'Хаб создал новую комнату — игрокам нужно войти заново. Начните новую игру.', buttons: [{ label: 'Понятно', primary: true, onPick: function () { TV.refresh(); } }] });
      return;
    }
    go();
  }

  /* ================================================================ how */
  screen('how', {
    render: function (root) {
      var ui = TV.layout(root, { sub: 'Как играть', hints: [['OK', 'понятно'], ['Назад', 'меню']] });
      var wrap = el('div', 'how', null, ui.body);
      var steps = [
        ['1', 'Смотрите на кадр', 'Он начинается крупными пикселями и с каждой секундой проясняется. Или открывается по квадратику.'],
        ['2', 'Узнали — отвечайте', 'Пультом: стрелки и OK или кнопки 1–4. С телефонов: каждый жмёт свой вариант.'],
        ['3', 'Чем раньше, тем больше', 'Ответ в первую секунду — 1000 очков, в последнюю — 250. Ошибка — ноль.'],
        ['4', 'Хардкор и год', 'В «Хардкоре» название пишут на телефоне. В «Годе выпуска» побеждает самый близкий ответ.']
      ];
      for (var i = 0; i < steps.length; i++) {
        el('div', 'how-step', [el('div', 'how-num', steps[i][0]), el('div', 'how-title', steps[i][1]), el('p', 'how-text', steps[i][2])], wrap);
      }
      var more = el('div', 'how-more', null, ui.body);
      el('p', 'how-note', 'Телефоны подключаются по QR-коду в зале ожидания. Без телефонов играет тот, у кого пульт. «По описанию» работает и без интернета.', more);
      more.appendChild(TV.button('Понятно', function () { TV.back(); }, 'tv-btn--primary', { autofocus: true, id: 'ok' }));
    }
  });

  /* ============================================================== prefs */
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
      function note(b, t) { b.querySelector('.tv-btn-note').textContent = t; }
      row('Звук', TV.sound() ? 'включён' : 'выключен', 'sound', function (b) {
        var on = TV.sound(!TV.sound()); note(b, on ? 'включён' : 'выключен'); if (on) { TV.sfx('good'); }
      }, true);
      row('Качество кадров', TV.store.get('hq', true) ? 'высокое' : 'экономное', 'hq', function (b) {
        var on = !TV.store.get('hq', true); TV.store.set('hq', on); note(b, on ? 'высокое' : 'экономное');
        TV.toast(on ? 'Кадры 1280 точек — чётче' : 'Кадры 780 точек — быстрее грузятся');
      });
      row('Новогодний режим', NY_MODES[nyMode()], 'nymode', function (b) {
        var m = NY_NEXT[nyMode()]; TV.store.set('nymode', m); note(b, NY_MODES[m]);
        TV.toast(m === 'auto' ? 'Сам появится с 1 декабря по 15 января' : (m === 'on' ? 'Новогодний кинозал — на главном экране' : 'Новогодний режим спрятан'));
      });
      row('Снег', snowOn() ? 'идёт' : 'выключен', 'snow', function (b) { var on = !snowOn(); TV.store.set('snow', on); note(b, on ? 'идёт' : 'выключен'); });
      self.hubBtn = row('Хаб и кадры', '', 'setup', function () { TV.go('setup'); });
      row('Статистика', 'сбросить', 'reset', function () {
        TV.dialog({ title: 'Сбросить статистику?', text: 'Рекорды, счётчики и история «Кадра дня» обнулятся.',
          buttons: [{ label: 'Отмена', primary: true }, { label: 'Сбросить', onPick: function () {
            TV.store.remove('stats'); TV.store.remove('best'); TV.store.remove('daily'); TV.store.remove('streak'); TV.store.remove('seen');
            stats = loadStats(); TV.refresh();
          } }] });
      });
      var side = el('div', 'prefs-side', null, box);
      el('div', 'tv-eyebrow', 'Статистика', side);
      var st = el('div', 'tv-stats', null, side);
      function stat(v, l) { el('div', 'tv-stat', [el('div', 'tv-stat-value', v), el('div', 'tv-stat-label', l)], st); }
      stat(String(stats.games), plural(stats.games, 'игра', 'игры', 'игр'));
      stat(String(stats.right), 'угадано');
      var b = best('frame');
      stat(b ? String(b.score) : '—', 'рекорд кадра');
      self.info = el('div', 'prefs-info', null, side);
      self.paint();
    },
    paint: function () {
      this.hubBtn.querySelector('.tv-btn-note').textContent = framesReady() ? 'кадров: ' + pack.count : 'кадры не подключены';
      TV.clear(this.info);
      el('div', '', 'Фильмов без интернета: ' + BUNDLED.length + '.', this.info);
      el('div', '', 'Новогодний режим «авто»: с 1 декабря по 15 января.', this.info);
      el('div', 'nowrap', 'Хаб: ' + hubHost() + (hub.code ? ' · комната ' + hub.code : ''), this.info);
    },
    onHub: function () { this.paint(); },
    onData: function () { this.paint(); }
  });

  /* ============================================================== about */
  screen('about', {
    render: function (root) {
      var ui = TV.layout(root, { sub: 'Об игре', hints: [['OK', 'закрыть'], ['Назад', 'меню']] });
      var box = el('div', 'about', null, ui.body);
      var card = el('div', 'about-card', null, box);
      var logo = document.createElement('img');
      logo.className = 'tmdb-logo';
      logo.alt = 'TMDB';
      logo.src = 'img/tmdb.svg';
      card.appendChild(logo);
      el('p', 'about-notice', 'This product uses the TMDB API but is not endorsed or certified by TMDB.', card);
      el('p', 'about-text', 'Кадры, названия и годы выпуска — из The Movie Database (TMDB). Игра не связана с TMDB и не одобрена им. Кадры принадлежат их правообладателям и показываются прямо с сервера TMDB, в игре их нет.', card);
      var side = el('div', 'about-side', null, box);
      el('div', 'tv-eyebrow', 'Кадр · версия 0.1.0', side);
      el('p', 'about-text', 'Описания сюжетов для режима «По описанию» написаны для этой игры. Ключ TMDB хранится только на домашнем сервере.', side);
      var src = { hub: 'с хаба', cache: 'из памяти телевизора', none: 'не загружены' }[pack.source] || pack.source;
      el('p', 'about-text about-dim', 'Кадры: ' + (framesReady() ? films(pack.count) + ', ' + src + (pack.built ? ', собраны ' + pack.built.split('-').reverse().join('.') : '') : 'не подключены') + '.', side);
      side.appendChild(TV.button('Закрыть', function () { TV.back(); }, 'tv-btn--primary', { autofocus: true, id: 'close' }));
    }
  });

  /* ============================================================== setup */
  screen('setup', {
    render: function (root) {
      var self = this;
      self.root = root;
      var ui = TV.layout(root, { sub: 'Как подключить кадры', hints: [['▲ ▼', 'выбор'], ['OK', 'нажать'], ['Назад', 'меню']] });
      var box = el('div', 'setup', null, ui.body);
      var steps = el('div', 'setup-steps', null, box);
      var S = [
        ['Зарегистрируйтесь на themoviedb.org', 'Это бесплатно. Нужна только почта.'],
        ['Получите ключ API', 'Профиль → Настройки → API → «Создать», тип «Developer», для личного некоммерческого использования. Скопируйте «Ключ API».'],
        ['Положите ключ на домашний сервер', null],
        ['Нажмите «Проверить»', 'Хаб соберёт фильмы и кадры. В первый раз — около 15 минут, потом раз в сутки сам.']
      ];
      for (var i = 0; i < S.length; i++) {
        var s = el('div', 'setup-step', [el('div', 'setup-num', String(i + 1)), el('div', 'setup-title', S[i][0])], steps);
        if (S[i][1]) { el('p', 'setup-text', S[i][1], s); }
        else {
          el('p', 'setup-text', 'В папку packs хаба, рядом с kadr_films.py, — файл kadr_config.json:', s);
          el('div', 'setup-code', '{"api_key": "ваш ключ"}', s);
        }
      }
      var side = el('div', 'setup-side', null, box);
      el('div', 'tv-eyebrow', 'Сейчас', side);
      self.status = el('div', 'setup-status', null, side);
      self.poll = null;
      self.check = TV.button('Проверить', function () { self.recheck(true); }, 'tv-btn--primary tv-btn--wide', { autofocus: true, id: 'check' });
      side.appendChild(self.check);
      side.appendChild(TV.button('Назад', function () { TV.back(); }, 'tv-btn--wide', { id: 'back' }));
      self.paint();
      self.recheck(false);
    },
    recheck: function (rebuild) {
      var self = this;
      self.busy = true; self.paint();
      hubCheck(function (ok) {
        if (!ok) { packHub.state = 'nohub'; self.busy = false; self.paint(); return; }
        checkPackHub(function () {
          var need = rebuild && packHub.state !== 'absent' && packHub.state !== 'building' && !(packHub.state === 'ok' && framesReady());
          if (need) {
            rebuildPack(function (queued) {
              if (queued) { TV.toast('Хаб собирает кадры — это займёт несколько минут'); packHub.state = 'building'; }
              self.busy = false; self.paint();
              self.watch();
            });
            return;
          }
          loadPack(function () {
            self.busy = false; self.paint();
            if (rebuild && framesReady()) { TV.toast('Кадры на месте: ' + films(pack.count)); }
          });
          if (packHub.state === 'building') { self.watch(); }
        });
      });
    },
    /* while the hub builds: ask every 2 s, then load the pack — the frame modes unlock without a restart */
    watch: function () {
      var self = this;
      if (self.poll) { return; }
      self.poll = TV.every(2000, function () {
        checkPackHub(function () {
          if (packHub.state === 'building') { self.paint(); return; }
          if (self.poll) { self.poll.stop(); self.poll = null; }
          loadPack(function () { self.paint(); if (framesReady()) { TV.toast('Кадры на месте: ' + films(pack.count)); } });
        });
      });
    },
    paint: function () {
      var s = this.status;
      TV.clear(s);
      var hubLine = hub.state === 'on' ? 'на связи · ' + hubHost() : (hub.state === 'checking' ? 'ищем…' : 'не отвечает · ' + hubHost());
      line(s, 'Хаб', hubLine, hub.state === 'on');
      var st = packHub.state, txt, good = false;
      if (framesReady() && (st === 'ok' || st === 'unknown' || st === 'nohub')) { txt = films(pack.count) + (pack.source === 'cache' ? ' (из памяти)' : ''); good = true; }
      else if (st === 'nohub') { txt = 'нужен хаб'; }
      else if (st === 'absent') { txt = 'на хабе нет kadr_films.py — скопируйте его в packs/'; }
      else if (st === 'nokey') { txt = 'нет ключа TMDB на сервере'; }
      else if (st === 'badkey') { txt = 'TMDB не принял ключ — проверьте его'; }
      else if (st === 'building') { txt = 'собираются… загляните через несколько минут'; }
      else if (st === 'error') { txt = 'сборка не удалась: ' + packHub.error.slice(0, 70); }
      else if (st === 'ok') { txt = films(packHub.count) + ' на хабе'; good = true; }
      else { txt = 'проверяем…'; }
      line(s, 'Кадры', txt, good);
      if (this.busy) { el('div', 'setup-busy', 'Проверяем…', s); }
      function line(p, a, b, ok) { el('div', 'setup-line' + (ok ? ' is-ok' : ''), [el('span', 'setup-dot'), el('b', '', a + ': '), document.createTextNode(b)], p); }
    },
    onShow: function () { this.poll = null; this.recheck(false); },
    onHub: function () { this.paint(); },
    onData: function () { this.paint(); }
  });

  /* ============================================================== lobby */
  function cycle(list, v) { var i = list.indexOf(v); return list[(i + 1) % list.length]; }
  function catsLine() {
    var ids = chosenCats(), names = [];
    for (var i = 0; i < ids.length; i++) { names.push(Kadr.catById(ids[i]).title); }
    return names.length > 2 ? names.length + ' ' + plural(names.length, 'категория', 'категории', 'категорий') : names.join(', ');
  }
  screen('lobby', {
    render: function (root) {
      var self = this;
      self.root = root;
      var fest = lobbyFestive();
      var right = el('div', 'tv-row');
      right.appendChild(hubChip());
      var ui = TV.layout(root, { sub: fest ? 'Новогодний кинозал' : 'Зал ожидания', right: right,
        hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'изменить'], ['Назад', 'меню']] });
      if (fest) { var f = el('span', 'ny-inline', null, ui.title); f.innerHTML = ART.flake; }
      self.qrFor = null;
      self.fresh = !self.refreshing;
      var wrap = el('div', 'lobby', null, ui.body);
      var qrBox = el('div', 'qr-card', null, wrap);
      self.qr = el('div', 'qr-img', null, qrBox);
      self.qrLabel = el('div', 'qr-label', 'Код комнаты', qrBox);
      self.code = el('div', 'qr-code', '', qrBox);
      self.url = el('div', 'qr-url', '', qrBox);
      var main = el('div', 'lobby-main', null, wrap);
      var head = el('div', 'lobby-head', null, main);
      self.count = el('h2', 'lobby-count', '', head);
      self.need = el('div', 'lobby-need', '', head);
      self.grid = el('div', 'lobby-players', null, main);
      var sets = el('div', 'lobby-settings', null, main);
      var colA = el('div', 'lobby-col', null, sets), colB = el('div', 'lobby-col', null, sets);
      function setRow(parent, id, label, value, fn) {
        var b = el('div', 'tv-btn tv-btn--wide tv-btn--left set-btn', [el('span', 'set-label', label), el('span', 'tv-btn-note', value)], parent);
        focusable(b, id);
        b.addEventListener('click', function () { fn(b); });
        return b;
      }
      function val(b, t) { b.querySelector('.tv-btn-note').textContent = t; }
      setRow(colA, 'opt-mode', 'Режим', Kadr.MODES[prefs.mode].title, function () {
        var m = prefs.mode;
        do { m = cycle(Kadr.MODE_ORDER, m); } while (Kadr.MODES[m].img && !framesReady() && m !== prefs.mode);
        prefs.mode = m; savePrefs(); TV.refresh();
      });
      setRow(colA, 'opt-cats', 'Кино', catsLine(), function () { TV.go('cats'); });
      setRow(colA, 'opt-level', 'Сложность', Kadr.LEVELS[prefs.level], function (b) { prefs.level = cycle(Kadr.LEVEL_ORDER, prefs.level); savePrefs(); val(b, Kadr.LEVELS[prefs.level]); });
      setRow(colB, 'opt-rounds', 'Кадров', String(prefs.rounds), function (b) { prefs.rounds = cycle([5, 10, 15, 20], prefs.rounds); savePrefs(); val(b, String(prefs.rounds)); });
      self.ansBtn = setRow(colB, 'opt-answer', 'Ответы', '', function (b) {
        if (prefs.mode === 'year') { TV.toast('В «Годе выпуска» год вводят числом'); return; }
        if (!roomPlayers().length) { TV.toast('Писать названия можно только с телефонов'); }
        prefs.answer = prefs.answer === 'type' ? 'choice' : 'type'; savePrefs(); self.paint();
      });
      self.start = TV.button('Начать', function () { self.go(); }, 'tv-btn--primary tv-btn--wide start-btn', { id: 'start', autofocus: true });
      colB.appendChild(self.start);
      self.paint();
    },
    go: function () {
      var n = roomPlayers().length, solo = !n || !phonesUsable();
      var cfg = cfgFromPrefs(solo), why = canStart(cfg);
      if (why === 'frames') { TV.go('setup'); return; }
      if (why === 'few') { TV.toast('Мало фильмов в этих категориях — добавьте ещё'); TV.sfx('bad'); return; }
      startGame(cfg);
    },
    paint: function () {
      var self = this;
      paintHubChips(self.root);
      var on = phonesUsable(), list = roomPlayers();
      self.qr.parentNode.classList.toggle('is-off', !on);
      if (on && hub.joinUrl && self.qrFor !== hub.joinUrl) {
        TV.clear(self.qr);
        self.qr.appendChild(Party.qr(hub.joinUrl, 330, { margin: 2 }));
        self.qrFor = hub.joinUrl;
      }
      if (!on) { TV.clear(self.qr); self.qrFor = null; art('qr-reel', ART.reel, self.qr); }
      self.qrLabel.textContent = on ? 'Код комнаты' : 'Телефоны';
      self.code.textContent = on ? (hub.code || '····') : 'нет хаба';
      self.url.textContent = on ? (hub.joinUrl ? 'или открой ' + hubHost() : 'Подключаемся…') : 'Играем пультом';
      self.count.textContent = list.length ? 'Игроки · ' + list.length : 'Играем пультом';
      self.need.textContent = list.length ? 'Каждый отвечает со своего телефона' : (on ? 'Сканируйте QR-код, чтобы играть с телефонов' : 'Хаб ' + hubHost() + ' не отвечает — телефоны недоступны');
      var keep = TV.focused(), keepId = keep && self.grid.contains(keep) ? keep.getAttribute('data-id') : null;
      TV.clear(self.grid);
      if (!list.length) { el('div', 'lobby-empty', on ? 'Здесь появятся игроки' : 'Ответы — стрелками и OK или кнопками 1–4', self.grid); }
      for (var i = 0; i < list.length; i++) { self.grid.appendChild(lobbyPlayer(list[i], i)); }
      var typed = prefs.mode !== 'year' && prefs.answer === 'type' && list.length;
      self.ansBtn.querySelector('.tv-btn-note').textContent = prefs.mode === 'year' ? 'год числом' : (typed ? 'хардкор: пишем название' : (prefs.answer === 'type' ? 'хардкор (с телефонов)' : '4 варианта'));
      self.start.textContent = list.length && on ? 'Начать · ' + list.length + ' ' + plural(list.length, 'телефон', 'телефона', 'телефонов') : 'Начать · пультом';
      if (keepId && !TV.dialogOpen()) { if (!TV.focus('[data-id="' + keepId + '"]', true)) { TV.focus('[data-id="start"]', true); } }
    },
    onShow: function () {
      if (G && !inGame) { G = null; }
      if (this.fresh) { this.fresh = false; return; }
      this.refreshing = true;
      TV.refresh();
      this.refreshing = false;
    },
    onHub: function () { this.paint(); },
    onState: function () { this.paint(); },
    onData: function () { this.paint(); }
  });
  function lobbyPlayer(p, i) {
    var tile = el('div', 'pl' + (p.online === false ? ' is-off' : ''));
    tile.style.setProperty('--c', COLORS[i % COLORS.length]);
    el('span', 'pl-dot', null, tile);
    el('span', 'pl-name', p.name, tile);
    focusable(tile, 'pl-' + p.id);
    tile.addEventListener('click', function () {
      TV.dialog({ title: p.name, text: p.online === false ? 'Телефон сейчас не на связи.' : 'Игрок подключён.',
        buttons: [{ label: 'Оставить', primary: true }, { label: 'Удалить из игры', onPick: function () { dropPlayer(p.id, true); TV.toast(p.name + ' удалён(а)'); } }] });
    });
    return tile;
  }

  screen('cats', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { sub: 'Какое кино', hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'вкл / выкл'], ['Назад', 'готово']] });
      var grid = el('div', 'cats-grid', null, ui.body);
      var vis = visibleCats(), chosen = chosenCats();
      var foot = el('div', 'cats-foot', null);
      self.total = el('div', 'cats-total', '', foot);
      for (var i = 0; i < vis.length; i++) {
        (function (c) {
          var on = chosen.indexOf(c.id) >= 0;
          var t = el('div', 'cat-tile' + (on ? ' is-on' : '') + (c.season ? ' cat-tile--ny' : ''), [el('div', 'cat-check', '✓'), el('div', 'cat-title', c.title), el('div', 'cat-sub', c.sub)], grid);
          focusable(t, 'cat-' + c.id, i === 0);
          t.addEventListener('click', function () {
            var list = chosenCats().slice(), j = list.indexOf(c.id);
            if (j >= 0) { if (list.length === 1) { TV.toast('Нужна хотя бы одна категория'); return; } list.splice(j, 1); }
            else { list.push(c.id); }
            setCats(list);
            t.classList.toggle('is-on', j < 0);
            self.paint();
          });
        })(vis[i]);
      }
      foot.appendChild(TV.button('Готово', function () { TV.back(); }, 'tv-btn--primary', { id: 'done' }));
      ui.body.appendChild(foot);
      self.paint();
    },
    paint: function () {
      var cfg = cfgFromPrefs(true), n = poolFor(cfg).list.length;
      this.total.textContent = Kadr.MODES[prefs.mode].title + ': ' + films(n) + ' при сложности «' + Kadr.LEVELS[prefs.level] + '»';
    }
  });

  /* =============================================================== game */
  var OPT_KEYS = ['1', '2', '3', '4'];
  screen('game', {
    render: function (root) {
      var self = this;
      self.root = root;
      self.ui = TV.layout(root, { sub: '', right: el('div', 'tv-row game-right'), hints: [] });
      var wrap = el('div', 'play', null, self.ui.body);
      var left = el('div', 'play-left', null, wrap);
      self.film = el('div', 'film', null, left);
      el('div', 'film-perf film-perf--top', null, self.film);
      self.win = el('div', 'film-win', null, self.film);
      el('div', 'film-perf film-perf--bottom', null, self.film);
      self.barBox = el('div', 'qbar', null, left);
      self.bar = el('div', 'qbar-fill', null, self.barBox);
      self.side = el('div', 'play-side', null, wrap);
      self.drawn = '';
      self.subEl = null;
      self.paint();
    },
    /* full repaint of what depends on the phase; the clock and the reveal steps are updated by onTick */
    paint: function () {
      var self = this;
      if (!G) { return; }
      var R = G.R, item = R && itemOf(R.id), mode = G.cfg.mode;
      var key = G.phase + ':' + G.n + ':' + (R ? R.tries : '') + ':' + (G.phase === 'q' ? countAns() : '') + ':' + (G.phase === 'reveal' ? revealKey() : '');
      self.header();
      if (key === self.drawn) { return; }
      var phaseChanged = !self.drawn || self.drawn.split(':').slice(0, 3).join(':') !== key.split(':').slice(0, 3).join(':');
      self.drawn = key;
      if (phaseChanged) { self.drawFilm(item); }
      self.drawSide(item);
      self.hints();
      self.onTick();
    },
    header: function () {
      var ui = this.ui;
      if (!G) { return; }
      var cat = G.cfg.daily ? (framesReady() ? 'Кадр дня' : 'Фильм дня') : Kadr.MODES[G.cfg.mode].title;
      if (!this.subEl) {
        this.subEl = el('span', 'tv-title-sub', '', ui.title);
        if (G.cfg.festive) { var f = el('span', 'ny-inline', null, ui.title); f.innerHTML = ART.flake; }
      }
      var txt = cat + ' · ' + (G.n + 1) + ' из ' + G.seq.length;
      if (this.subEl.textContent !== txt) { this.subEl.textContent = txt; }
      var right = ui.header.querySelector('.game-right');
      TV.clear(right);
      if (G.cfg.solo) { el('div', 'tv-chip tv-chip--accent', [document.createTextNode('Счёт '), el('b', '', String(G.P.tv.score))], right); }
      else { el('div', 'tv-chip', [document.createTextNode('Код '), el('b', '', hub.code || '····')], right); }
    },
    hints: function () {
      var h, mode = G.cfg.mode;
      if (G.phase === 'q' && G.cfg.solo) {
        h = mode === 'year' ? [['◀ ▶', '±1 год'], ['▲ ▼', '±10 лет'], ['0–9', 'ввести'], ['OK', 'ответить'], ['Назад', 'пауза']]
          : [['▲ ▼', 'выбор'], ['1–4', 'сразу'], ['OK', 'ответить'], ['Назад', 'пауза']];
      } else if (G.phase === 'q') {
        h = [['OK', 'открыть ответ'], ['Назад', 'меню игры']];
      } else if (G.phase === 'reveal') {
        h = G.cfg.answer === 'type' && !G.cfg.solo ? [['▲ ▼', 'выбор'], ['OK на ответе', 'засчитать / нет'], ['OK', 'дальше'], ['Назад', 'меню игры']] : [['OK', 'дальше'], ['Назад', 'меню игры']];
      } else if (G.phase === 'stuck') {
        h = [['▲ ▼', 'выбор'], ['OK', 'нажать'], ['Назад', 'меню игры']];
      } else {
        h = [['Назад', 'меню игры']];
      }
      TV.hints(h, this.root);
    },
    drawFilm: function (item) {
      var self = this, win = self.win, mode = G.cfg.mode;
      TV.clear(win);
      win.className = 'film-win';
      self.px = null; self.tiles = null; self.full = null; self.zoom = null; self.cap = null;
      if (G.phase === 'stuck') {
        var st = el('div', 'film-card film-card--stuck', null, win);
        art('film-reel', ART.reel, st);
        el('div', 'film-card-title', 'Плёнка не крутится', st);
        el('p', 'film-card-text', 'Кадры не загружаются с TMDB. Проверьте интернет на телевизоре.', st);
        return;
      }
      if (G.phase === 'load' || !item) {
        var ld = el('div', 'film-load', null, win);
        art('film-reel film-reel--spin', ART.reel, ld);
        el('div', 'film-load-text', 'Заряжаем плёнку…', ld);
        return;
      }
      var hasImg = !!(live.img && item.img && item.img.length);
      var path = hasImg ? item.img[G.R.frame] : null;
      if (G.phase === 'reveal' && !hasImg && item.img && item.img.length && pack.base) {
        /* plot mode or a resumed reveal: the film has frames, show one at the reveal (no waiting for it) */
        path = item.img[G.R.frame % item.img.length];
      }
      self.zoom = el('div', 'film-zoom', null, win);
      if (path) {
        var img = document.createElement('img');
        img.className = 'film-full';
        img.alt = '';
        img.setAttribute('referrerpolicy', 'no-referrer');
        if (live.img && hasImg) { img.src = live.img.src; }
        else { img.onerror = function () { if (img.parentNode) { img.parentNode.removeChild(img); } }; img.src = imgUrl(path); }
        self.zoom.appendChild(img);
        self.full = img;
      }
      if (G.phase === 'q') {
        if (mode === 'frame' && live.img) {
          self.px = document.createElement('canvas');
          self.px.className = 'film-px';
          self.zoom.appendChild(self.px);
          var fx = 30 + Math.floor(Math.random() * 40), fy = 30 + Math.floor(Math.random() * 40);
          self.zoom.style.transformOrigin = fx + '% ' + fy + '%';
          win.classList.add('is-px');
        } else if (mode === 'tiles' && live.img) {
          self.tiles = [];
          var cover = el('div', 'film-tiles', null, self.zoom);
          var order = TV.shuffle(range(Kadr.TILE_COLS * Kadr.TILE_ROWS), G.cfg.daily ? TV.rng('kadr-tiles-' + G.cfg.day + '-' + G.n) : null);
          for (var i = 0; i < order.length; i++) {
            var t = el('i', 'tile tile--' + (i % 3), null, cover);
            self.tiles[order[i]] = t;
          }
        }
      }
      if (!path && (mode === 'plot' || mode === 'year')) {
        var card = el('div', 'film-card', null, win);
        if (mode === 'plot' && G.phase === 'q') { el('div', 'film-card-kicker', 'Сюжет', card); el('p', 'film-card-plot', item.d, card); }
        else if (mode === 'year') { el('div', 'film-card-kicker', item.k === 'tv' ? 'Сериал' : 'Фильм', card); el('div', 'film-card-title', '«' + item.t + '»', card); if (item.d) { el('p', 'film-card-text', item.d, card); } }
        else { el('div', 'film-card-kicker', 'Это был', card); el('div', 'film-card-title', '«' + item.t + '»', card); el('div', 'film-card-year', String(item.y), card); }
        self.cardOnly = true;
      } else { self.cardOnly = false; }
      if (G.phase === 'reveal') {
        win.classList.add('is-open');
        if (path || !self.cardOnly) {
          self.cap = el('div', 'film-cap', [el('div', 'film-cap-title', item.t), el('div', 'film-cap-sub', item.y + (item.o && item.o !== item.t ? ' · ' + item.o : '') + (item.k === 'tv' ? ' · сериал' : ''))], win);
        }
      }
    },
    drawSide: function (item) {
      var self = this, side = self.side, mode = G.cfg.mode, R = G.R;
      var keep = TV.focused(), keepId = keep && side.contains(keep) ? keep.getAttribute('data-id') : null;
      TV.clear(side);
      side.className = 'play-side play-side--' + G.phase + (G.cfg.solo ? '' : ' play-side--phones');
      if (G.phase === 'stuck') {
        el('h2', 'side-q', 'Кадры не грузятся', side);
        el('p', 'side-note', 'Можно сыграть «По описанию» — он работает без интернета.', side);
        side.appendChild(TV.button('Играть по описанию', function () { var c = G.cfg; c.mode = 'plot'; leaveGame(); TV.back(); startGame(c); }, 'tv-btn--primary tv-btn--wide', { id: 'toplot', autofocus: true }));
        side.appendChild(TV.button('В меню', function () { leaveGame(); TV.home(); }, 'tv-btn--wide', { id: 'menu' }));
        TV.focus('[data-id="toplot"]', true);
        return;
      }
      if (G.phase === 'load' || !item) { el('div', 'side-wait', 'Кадр ' + (G.n + 1) + ' из ' + G.seq.length, side); return; }
      var top = el('div', 'side-top', null, side);
      self.clock = el('div', 'side-clock', '', top);
      self.worth = el('div', 'side-worth', '', top);
      if (mode === 'year') {
        el('div', 'side-kicker', 'В каком году вышел ' + (item.k === 'tv' ? 'сериал' : 'фильм') + '?', side);
        el('h2', 'side-title' + (item.t.length > 34 ? ' is-long' : ''), item.t, side);
        if (G.phase === 'q' && G.cfg.solo) {
          if (!self.year || self.yearFor !== G.n) { self.year = 1990; self.yearFor = G.n; self.typed = ''; }
          var pick = el('div', 'ypick', [el('span', 'ypick-arrow', '◀'), el('span', 'ypick-num', String(self.year)), el('span', 'ypick-arrow', '▶')], side);
          focusable(pick, 'ypick', true);
          pick.addEventListener('click', function () { answer('tv', self.year, elapsed()); });
          self.yearNum = pick.querySelector('.ypick-num');
          el('p', 'side-note', 'OK — ответить', side);
        }
        if (G.phase === 'reveal') { self.revealYear(item); }
      } else if (G.cfg.answer === 'type' && !G.cfg.solo) {
        if (G.phase === 'q') {
          el('div', 'side-kicker', 'Хардкор', side);
          el('h2', 'side-q', 'Пишите название на телефонах', side);
        } else { self.revealTyped(item); }
      } else {
        var opts = el('div', 'opts', null, side);
        var solo = G.cfg.solo && G.phase === 'q';
        for (var i = 0; i < R.opts.length; i++) {
          var it = itemOf(R.opts[i]), t = it ? it.t : '?';
          var o = el('div', 'opt opt--' + OPT_COLORS[i] + (t.length > 34 ? ' is-long' : ''), [el('span', 'opt-key', OPT_KEYS[i]), el('span', 'opt-text', t)], opts);
          if (G.phase === 'reveal') {
            if (i === R.correct) { o.classList.add('opt-right'); }
            else if (G.cfg.solo && R.ans.tv && R.ans.tv.v === i) { o.classList.add('opt-wrong'); }
            else { o.classList.add('opt-dim'); }
            var who = pickedBy(i);
            if (who.length) { var w = el('span', 'opt-who', null, o); for (var k = 0; k < who.length; k++) { var d = el('i', 'opt-dot', null, w); d.style.background = G.P[who[k]].color; } }
          }
          if (solo) {
            focusable(o, 'opt-' + i, i === 0);
            (function (n) { o.addEventListener('click', function () { answer('tv', n, elapsed()); }); })(i);
          }
        }
        if (G.phase === 'reveal') { self.revealList(item); }
      }
      if (G.phase === 'q' && !G.cfg.solo) {
        var box = el('div', 'side-ans', null, side);
        var head = el('div', 'side-ans-head', null, box);
        el('div', 'side-ans-label', 'Ответили ' + countAns() + ' из ' + players().length, head);
        head.appendChild(TV.button('Открыть ответ', function () { endQuestion(); }, 'tv-btn--small reveal-now', { id: 'open', autofocus: true }));
        var row = el('div', 'side-ans-row', null, box);
        var list = players();
        for (var j = 0; j < list.length; j++) {
          var P = G.P[list[j]], chip = el('span', 'who' + (R.ans[list[j]] ? ' is-in' : '') + (isOnline(list[j]) ? '' : ' is-off'), P.name, row);
          chip.style.setProperty('--c', P.color);
        }
      }
      if (G.phase === 'reveal') {
        var last = G.n + 1 >= G.seq.length;
        side.appendChild(TV.button(last ? 'Итоги' : 'Дальше', function () { nextRound(); }, 'tv-btn--primary tv-btn--wide next-btn', { id: 'next', autofocus: true }));
      }
      if (keepId && TV.focus('[data-id="' + keepId + '"]', true)) { return; }
      var auto = side.querySelector('[data-autofocus]');
      if (auto) { TV.focus(auto, true); }
    },
    revealList: function (item) {
      var R = G.R;
      if (G.cfg.solo) {
        var r = R.res.tv, a = R.ans.tv;
        el('div', 'verdict ' + (r && r.ok ? 'verdict--good' : 'verdict--bad'), !a ? 'Время вышло' : (r.ok ? 'Верно! +' + r.pts : 'Мимо'), this.side);
        return;
      }
      var rows = el('div', 'res-rows', null, this.side), list = roundRows();
      for (var i = 0; i < list.length && i < MAX_ROWS - 1; i++) {
        var x = list[i];
        var row = el('div', 'res-row' + (x.ok ? ' is-ok' : ''), [el('span', 'res-name', x.name), el('span', 'res-pts', x.ok ? '+' + x.pts : (x.answered ? '0' : '—')), el('span', 'res-total', String(x.total))], rows);
        row.style.setProperty('--c', x.color);
      }
      moreRows(rows, list.length, MAX_ROWS - 1);
    },
    revealTyped: function (item) {
      var R = G.R, list = roundRows();
      el('div', 'side-kicker', 'Ответы', this.side);
      var rows = el('div', 'res-rows res-rows--typed', null, this.side);
      for (var i = 0; i < list.length && i < MAX_ROWS + 1; i++) {
        var x = list[i], a = R.ans[x.id];
        var row = el('div', 'res-row' + (x.ok ? ' is-ok' : ''), [el('span', 'res-name', x.name), el('span', 'res-said', a ? '«' + a.v + '»' : 'нет ответа'), el('span', 'res-pts', x.ok ? '+' + x.pts : '0')], rows);
        row.style.setProperty('--c', x.color);
        if (a) {
          focusable(row, 'typed-' + x.id);
          (function (pid) { row.addEventListener('click', function () { toggleTyped(pid); }); })(x.id);
        }
      }
      moreRows(rows, list.length, MAX_ROWS + 1);
    },
    revealYear: function (item) {
      var R = G.R;
      el('div', 'year-big', String(item.y), this.side);
      if (G.cfg.solo) {
        var a = R.ans.tv, r = R.res.tv;
        el('div', 'verdict ' + (r && r.ok ? 'verdict--good' : (r && r.pts ? 'verdict--mid' : 'verdict--bad')), !a ? 'Время вышло' : (r.ok ? 'Точно! +' + r.pts : 'Ваш ответ ' + a.v + ' · +' + r.pts), this.side);
        if (a && !r.ok) { el('p', 'side-note', 'Ошибка — ' + r.d + ' ' + plural(r.d, 'год', 'года', 'лет') + (r.pts ? '' : '. Очки дают, если ошибка меньше 10 лет'), this.side); }
        return;
      }
      var rows = el('div', 'res-rows', null, this.side), list = roundRows();
      for (var i = 0; i < list.length && i < MAX_ROWS; i++) {
        var x = list[i], an = R.ans[x.id];
        var row = el('div', 'res-row' + (x.ok || x.best ? ' is-ok' : ''), [el('span', 'res-name', x.name), el('span', 'res-said', an ? String(an.v) : '—'), el('span', 'res-pts', '+' + x.pts)], rows);
        row.style.setProperty('--c', x.color);
      }
      moreRows(rows, list.length);
    },
    onTick: function () {
      if (!G || !G.R || G.phase !== 'q') {
        if (this.bar) { this.bar.style.transform = 'scaleX(0)'; this.barBox.classList.remove('is-urgent'); }
        return;
      }
      var e = elapsed(), left = Math.max(0, G.R.dur - e), sec = Math.ceil(left / 1000), mode = G.cfg.mode;
      if (this.clock && this.clock.textContent !== String(sec)) {
        this.clock.textContent = String(sec);
        this.clock.classList.toggle('is-urgent', sec <= 5);
        if (sec <= 3 && sec > 0 && G.cfg.solo) { TV.sfx('tick'); }
      }
      if (this.worth) {
        var w = mode === 'year' ? 'точно — 1000' : 'сейчас ' + Kadr.speedPoints(e, G.R.dur);
        if (this.worth.textContent !== w) { this.worth.textContent = w; }
      }
      this.bar.style.transform = 'scaleX(' + (left / G.R.dur).toFixed(3) + ')';
      this.barBox.classList.toggle('is-urgent', sec <= 5);
      if (this.px && live.soft) {
        var s = Kadr.pixelStep(e, G.R.dur);
        if (s !== live.step) {
          live.step = s;
          drawPixels(this.px, live.soft, Kadr.PIXEL_COLS[s]);
          this.zoom.style.transform = 'scale(' + (1 + 0.32 * (1 - s / (Kadr.PIXEL_COLS.length - 1))).toFixed(3) + ')';
        }
      } else if (this.px && live.img && live.step < 0) {
        live.step = 0;
        drawPixels(this.px, live.img, Kadr.PIXEL_COLS[0]);
      }
      if (this.tiles) {
        var n = Kadr.tilesOpen(e, G.R.dur);
        for (var i = live.open + 1; i <= n; i++) { if (this.tiles[i]) { this.tiles[i].classList.add('is-off'); } }
        live.open = Math.max(live.open, n);
      }
    },
    onState: function () { this.paint(); },
    onHub: function () { if (G) { this.header(); } },
    onKey: function (key) {
      var self = this;
      if (!G) { return false; }
      if (key === K.BACK) { self.menu(); return true; }
      if (G.phase === 'q' && G.cfg.solo) {
        var d = TV.digit(key);
        if (G.cfg.mode === 'year') {
          var f = TV.focused();
          if (!f || f.getAttribute('data-id') !== 'ypick') { return false; }
          if (key === K.LEFT) { self.setYear(self.year - 1); return true; }
          if (key === K.RIGHT) { self.setYear(self.year + 1); return true; }
          if (key === K.UP) { self.setYear(self.year + 10); return true; }
          if (key === K.DOWN) { self.setYear(self.year - 10); return true; }
          if (d >= 0) {
            self.typed = (self.typed.length >= 4 ? '' : self.typed) + d;
            if (self.typed.length === 4) { self.setYear(parseInt(self.typed, 10)); }
            else if (self.yearNum) { self.yearNum.textContent = self.typed + '····'.slice(self.typed.length); }
            return true;
          }
          return false;
        }
        var map = { 403: 0, 404: 1, 405: 2, 406: 3 };
        var k = d >= 1 && d <= 4 ? d - 1 : (map[key] !== undefined ? map[key] : -1);
        if (k >= 0 && k < G.R.opts.length) { answer('tv', k, elapsed()); return true; }
      }
      return false;
    },
    setYear: function (y) {
      this.year = Math.max(1900, Math.min(2030, y));
      this.typed = '';
      if (this.yearNum) { this.yearNum.textContent = String(this.year); }
      TV.sfx('move');
    },
    menu: function () {
      var solo = G.cfg.solo, root = this.root;
      if (solo && G.phase === 'q') { live.paused = now(); root.classList.add('is-paused'); }
      function unpause() {
        if (live.paused && G && G.R && G.R.t0) { G.R.t0 += now() - live.paused; }
        live.paused = 0;
        root.classList.remove('is-paused');
      }
      function ask() {
        TV.dialog({ title: 'Закончить игру?', text: 'Счёт этой игры не сохранится.', onClose: unpause,
          buttons: [{ label: 'Нет, играть', primary: true, onPick: unpause }, { label: 'Закончить', onPick: function () { live.paused = 0; leaveGame(); TV.home(); } }] });
      }
      TV.dialog({ title: solo ? 'Пауза' : 'Меню игры', text: solo ? 'Время остановлено.' : 'Телефоны остаются в игре, время на них идёт.', onClose: unpause,
        buttons: [{ label: 'Продолжить', primary: true, onPick: unpause }, { label: 'Закончить игру', onPick: ask }] });
    }
  });

  var MAX_ROWS = 5;
  function moreRows(parent, n, max) {
    max = max || MAX_ROWS;
    if (n > max) { el('div', 'res-more', 'и ещё ' + (n - max) + ' — итоги в конце', parent); }
  }
  function range(n) { var a = []; for (var i = 0; i < n; i++) { a.push(i); } return a; }
  function countAns() { var n = 0; if (!G || !G.R) { return 0; } for (var k in G.R.ans) { if (G.R.ans.hasOwnProperty(k)) { n++; } } return n; }
  function revealKey() { var s = ''; if (!G.R.res) { return s; } for (var k in G.R.res) { if (G.R.res.hasOwnProperty(k)) { s += k + G.R.res[k].ok; } } return s; }
  function pickedBy(i) {
    var out = [];
    if (!G || G.cfg.solo) { return out; }
    var list = players();
    for (var k = 0; k < list.length; k++) { var a = G.R.ans[list[k]]; if (a && a.v === i) { out.push(list[k]); } }
    return out;
  }
  function roundRows() {
    var list = players(), out = [];
    for (var i = 0; i < list.length; i++) {
      var pid = list[i], r = G.R.res && G.R.res[pid], P = G.P[pid];
      out.push({ id: pid, name: P.name, color: P.color, ok: !!(r && r.ok), best: !!(r && r.best), pts: r ? r.pts : 0, answered: !!G.R.ans[pid], total: P.score });
    }
    out.sort(function (a, b) { return b.pts - a.pts || b.total - a.total; });
    return out;
  }

  /* ============================================================= result */
  screen('result', {
    render: function (root) {
      var ui = TV.layout(root, { sub: 'Итоги', hints: [['◀ ▶', 'выбор'], ['OK', 'нажать'], ['Назад', 'меню']] });
      if (!G) { TV.home(); return; }
      var box = el('div', 'result', null, ui.body);
      var left = el('div', 'result-main', null, box);
      var R = G.result || {};
      if (G.cfg.solo) {
        var me = G.P.tv, n = G.seq.length;
        el('div', 'tv-eyebrow', G.cfg.daily ? (framesReady() ? 'Кадр дня' : 'Фильм дня') : Kadr.MODES[G.cfg.mode].title, left);
        el('div', 'result-score', [document.createTextNode(String(me.score)), el('small', '', plural(me.score, 'очко', 'очка', 'очков'))], left);
        el('div', 'result-note', 'Угадано ' + me.right + ' из ' + n + (R.record ? ' · новый рекорд!' : ''), left);
        var st = el('div', 'tv-stats result-stats', null, left);
        var b = G.cfg.daily ? null : best(G.cfg.mode + (G.cfg.festive ? '-ny' : ''));
        var streak = TV.store.get('streak', null);
        stat(st, String(Math.round(me.right / n * 100)) + '%', 'угадано');
        if (G.cfg.daily) { stat(st, streak ? String(streak.n) : '1', 'дней подряд'); }
        else { stat(st, b ? String(b.score) : '—', 'рекорд'); }
        stat(st, String(stats.games), 'игр всего');
      } else {
        var rows = standings();
        el('div', 'tv-eyebrow', 'Победитель', left);
        el('div', 'result-winner', rows.length ? rows[0].name : '—', left);
        el('div', 'result-note', rows.length ? pts(rows[0].score) + ' · угадано ' + rows[0].right + ' из ' + G.seq.length : '', left);
        var list = el('div', 'standings', null, left);
        for (var i = 0; i < rows.length && i < 8; i++) {
          var r = el('div', 'stand' + (rows[i].rank === 1 ? ' is-top' : ''), [el('span', 'stand-rank', String(rows[i].rank)), el('span', 'stand-name', rows[i].name), el('span', 'stand-score', String(rows[i].score))], list);
          r.style.setProperty('--c', rows[i].color);
        }
      }
      var right = el('div', 'result-side', null, box);
      var strip = el('div', 'result-strip', null, right);
      for (var k = 0; k < G.seq.length && k < 10; k++) {
        var it = itemOf(G.seq[k]);
        if (!it) { continue; }
        el('div', 'strip-item', [el('span', 'strip-n', String(k + 1)), el('span', 'strip-t', it.t), el('span', 'strip-y', String(it.y))], strip);
      }
      var btns = el('div', 'result-btns', null, right);
      var cfg = G.cfg;
      btns.appendChild(TV.button(cfg.daily ? 'В меню' : 'Ещё раз', function () {
        if (cfg.daily) { G = null; TV.home(); return; }
        var c = JSON.parse(JSON.stringify(cfg));
        c.solo = !roomPlayers().length || !phonesUsable();
        if (c.solo) { c.answer = 'choice'; }
        G = null;
        TV.back();
        startGame(c);
      }, 'tv-btn--primary', { id: 'again', autofocus: true }));
      if (!cfg.daily) { btns.appendChild(TV.button('В меню', function () { G = null; TV.home(); }, '', { id: 'menu' })); }
      lastOver = {};
      if (!G.cfg.solo) { var pl = players(); for (var j = 0; j < pl.length; j++) { lastOver[pl[j]] = overView(pl[j]); } }
      function stat(p, v, l) { el('div', 'tv-stat', [el('div', 'tv-stat-value', v), el('div', 'tv-stat-label', l)], p); }
    },
    onKey: function (key) { if (key === K.BACK) { G = null; TV.home(); return true; } return false; }
  });

  /* ============================================================== start */
  var bg = el('div', 'kadr-bg');
  bg.innerHTML = '<i class="curtain curtain--l"></i><i class="curtain curtain--r"></i>';
  var stageEl = document.querySelector('.tv-stage');
  if (stageEl) { stageEl.insertBefore(bg, stageEl.firstChild); }
  TV.go('home');
  hubCheck(function (ok) { if (ok) { checkPackHub(); } });
  loadPack();
  /* test hooks (read-only views of the state) */
  window.KADR = { state: function () { return G; }, pack: function () { return pack; }, packHub: function () { return packHub; },
    live: function () { return live; }, items: function () { return ITEMS; }, plot: function () { return PLOT; },
    hub: function () { return { code: hub.code, joinUrl: hub.joinUrl, link: hub.link }; } };
})();
