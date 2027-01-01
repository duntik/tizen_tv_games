/* «Кадр» — TV screens, remote, phones (party hub), frames from TMDB (via the hub pack «kadr_films»).
   Secrecy rule: before the reveal the TV DOM holds the four options in random order and nothing that tells which
   one is right (no classes, data attributes or alt text); the right index lives only in JS (G.R.correct). */
(function () {
  'use strict';

  var EN = TV.lang === 'en';
  function L(ru, en) { return EN ? en : ru; }
  Kadr.setLang(TV.lang);
  var GAME_TITLE = L('Кадр', 'Frame');
  var VERSION = '1.1.0';
  TV.init({ id: 'kadr', title: GAME_TITLE });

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
  function plural(n, a, b, c, e1, e2) { return Kadr.plural(n, a, b, c, e1, e2); }
  function pts(n) { return n + ' ' + plural(n, 'очко', 'очка', 'очков', 'point', 'points'); }
  function films(n) { return n + ' ' + plural(n, 'фильм', 'фильма', 'фильмов', 'film', 'films'); }
  function of(a, b) { return a + L(' из ', ' of ') + b; }
  function q(t) { return EN ? '\u201c' + t + '\u201d' : '«' + t + '»'; }
  function hubHost() { return window.Party ? Party.url().replace(/^https?:\/\//, '') : '—'; }
  var NONCE = Math.floor(Math.random() * 1e6).toString(36);

  /* ================================================================== data */
  var PACK_NAME = 'kadr_films';
  var EMPTY_PACK = { version: 1, source: 'none', img_base: '', items: [] };
  var BUNDLED = Kadr.cleanItems(EN ? KADR_BUNDLED_EN : KADR_BUNDLED);
  var ITEMS = [];            /* pack items (TMDB), with frames */
  var PLOT = BUNDLED.slice(); /* items with a plot line: bundled + pack copies of the curated films */
  var BY_ID = {};
  var pack = { source: 'none', count: 0, frames: 0, base: '', built: '' };
  var packHub = { state: 'unknown', status: '', error: '', count: 0, at: 0, progress: null, onTv: false };   /* what GET /packs says */
  /* an LG TV builds the pack itself (its own hub service, lg/service/packs.js); the key is baked into a private build */
  var ON_LG = !!window.LG_INFO;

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
        packHub.progress = entry.progress && typeof entry.progress === 'object' ? entry.progress : null;
        packHub.onTv = entry.built_on === 'tv';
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
  /* build progress the TV's own hub reports ({step, done, total}) */
  function progressText(p) {
    if (!p || !(p.total > 0)) { return ''; }
    var what = p.step === 'frames' ? L('кадры', 'frames') : p.step === 'search' ? L('любимые фильмы', 'favourite films') : L('списки фильмов', 'film lists');
    return what + ' ' + of(Math.min(p.done, p.total), p.total);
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
  var DEFAULT_CATS = EN ? ['hollywood', 'cartoons', 'british', 'kids'] : ['soviet', 'cartoons', 'hollywood', 'kids'];
  /* the chosen categories are kept per language (the two languages have different category lists) */
  var CATS_KEY = EN ? 'cats_en' : 'cats', CATSNY_KEY = EN ? 'catsNY_en' : 'catsNY';
  var DAILY_KEY = EN ? 'daily_en' : 'daily';
  function loadPrefs() {
    var p = TV.store.get('prefs', null) || {}, cats = p[CATS_KEY], catsNY = p[CATSNY_KEY];
    return {
      mode: Kadr.MODES[p.mode] ? p.mode : 'frame',
      cats: cats instanceof Array && cats.length ? cats : DEFAULT_CATS.slice(),
      catsNY: catsNY instanceof Array && catsNY.length ? catsNY : ['newyear'],
      level: Kadr.LEVELS[p.level] ? p.level : 'normal',
      rounds: [5, 10, 15, 20].indexOf(p.rounds) >= 0 ? p.rounds : 10,
      answer: p.answer === 'type' ? 'type' : 'choice',
      festive: !!p.festive
    };
  }
  var prefs = loadPrefs();
  function savePrefs() {
    var p = TV.store.get('prefs', null) || {};
    p.mode = prefs.mode; p.level = prefs.level; p.rounds = prefs.rounds; p.answer = prefs.answer; p.festive = prefs.festive;
    p[CATS_KEY] = prefs.cats; p[CATSNY_KEY] = prefs.catsNY;
    TV.store.set('prefs', p);
  }

  /* ---------------------------------------------------------- New Year */
  var NY_MODES = EN ? { auto: 'auto', on: 'always', off: 'off' } : { auto: 'авто', on: 'всегда', off: 'выключен' };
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
    el('div', 'marquee-kicker', L('кинозал на диване', 'cinema on your sofa'), sign);
    el('div', 'marquee-word', L('КАДР', 'FRAME'), sign);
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
    hub.room = Party.host({ game: 'kadr', title: GAME_TITLE, lang: TV.lang }, {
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
          TV.toast(L('Комната пересоздана — войдите заново по новому коду', 'The room was recreated — join again with the new code'));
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
    /* 1.1.0: the host (party.js hostRole) — only for Hardcore: plays too, and accepts or rejects typed titles */
    hub.role = hub.room.hostRole({ host: TV.store.get('host', null),
      about: L('В «Хардкоре» ведущий тоже играет, а после каждого кадра на своём телефоне засчитывает или нет написанные названия. Без ведущего это делают пультом.', 'In Hardcore the host plays too, and after each frame accepts or rejects the typed titles on their phone. Without a host, use the remote.'),
      none: L('Ведущего нет — спорное решает пульт', 'No host — the remote settles disputes'),
      onChange: function (id) {
        TV.store.set('host', id || null);
        if (G && inGame && G.hostId && G.hostId !== id) { G.hostId = id && G.P[id] && !G.P[id].gone ? id : null; }
        changed();
      } });
    syncRole();
  }
  /* the phones show the host box in the lobby, and only when titles are typed */
  function hardcore() { return prefs.mode !== 'year' && prefs.answer === 'type'; }
  function syncRole() {
    if (!hub.role) { return; }
    var c = TV.current(), want = !inGame && c && c.name === 'lobby' && hardcore();
    if (want) { hub.role.open(); } else { hub.role.close(); }
  }
  function hostOn() { return !!(G && G.hostId && G.P[G.hostId] && !G.P[G.hostId].gone && isOnline(G.hostId)); }
  function roomPlayers() {
    var out = [], list = hub.room ? hub.room.players() : [];
    for (var i = 0; i < list.length; i++) { if (!list[i].gone) { out.push(list[i]); } }
    return out;
  }
  function onlineCount() { var n = 0, l = roomPlayers(); for (var i = 0; i < l.length; i++) { if (l[i].online !== false) { n++; } } return n; }
  function isOnline(pid) { var p = hub.room && hub.room.player(pid); return !!(p && p.online !== false && !p.gone); }
  var COLORS = ['#ff6b5e', '#4c9bff', '#ffc83d', '#3ddc84', '#b47bff', '#ff9f43', '#2ad4c4', '#ff6fb5'];
  function hubLabel() {
    if (hub.state === 'checking') { return L('Ищем хаб…', 'Looking for the hub…'); }
    if (!phonesUsable()) { return L('Без телефонов', 'No phones'); }
    var n = onlineCount();
    return n ? L('Телефонов: ', 'Phones: ') + n : L('Хаб на связи', 'Hub connected');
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
  function changed() { save(); syncVote(); syncPhones(); paint(); }
  /* 1.1.0: during the reveal every phone has «Next»; a majority of the players moves on (party.js nextVote) */
  function syncVote() {
    if (!hub.room) { return; }
    if (G && inGame && !G.cfg.solo && G.phase === 'reveal' && G.R && !hostOn()) {
      hub.room.nextVote({ key: 'r' + NONCE + '-' + G.n + '-' + G.R.tries, players: players(), onPass: function () { nextRound(); } });
    } else if (hub.room.vote()) { hub.room.nextVote(null); }
  }
  function paint() {
    if (TV.dialogOpen()) { dirty = true; return; }       /* never redraw (and move focus) under a dialog */
    dirty = false;
    var d = currentDef();
    if (d && d.onState) { d.onState(); }
  }

  function joined(p) {
    if (G && inGame && !G.cfg.solo && G.phase !== 'over') {
      if (!G.P[p.id]) { addPlayer(p); TV.toast(p.name + L(' в игре', ' has joined')); }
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
    if (cfg.solo) { G.P.tv = { name: L('Вы', 'You'), color: COLORS[0], score: 0, right: 0 }; G.order.push('tv'); }
    else { var list = roomPlayers(); for (var k = 0; k < list.length; k++) { addPlayer(list[k]); } }
    if (!cfg.daily) { rememberSeen(seq); }
    inGame = true;
  }
  function startGame(cfg) {
    newGame(cfg);
    if (hub.role) {
      var h = hub.role.id();
      if (cfg.answer === 'type' && !cfg.solo && h && G.P[h]) { G.hostId = h; }
      hub.role.close();
    }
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
    /* frame / tiles: the first picture holds still for a moment, so everyone can read the question first;
       the clock and the points start after it */
    G.R.t0 = now() + leadMs();
    G.R.dur = durMs();
    live.step = -1; live.open = -1; live.shownSec = -1;
    changed();
    tick();
  }
  var LEAD_MS = 3000;
  function leadMs() { return G && (G.cfg.mode === 'frame' || G.cfg.mode === 'tiles') ? LEAD_MS : 0; }
  function leadLeft() { return G && G.R && G.R.t0 ? Math.max(0, G.R.t0 - (live.paused || now())) : 0; }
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
      var d = TV.store.get(DAILY_KEY, null);
      if (!d || d.day !== G.cfg.day) {
        TV.store.set(DAILY_KEY, { day: G.cfg.day, score: me.score, right: me.right, of: G.seq.length });
        var st = TV.store.get('streak', null) || { last: -10, n: 0 };
        /* one streak for both languages: the day of the other language's daily counts once */
        if (st.last !== G.cfg.day) { st.n = st.last === G.cfg.day - 1 ? st.n + 1 : 1; st.last = G.cfg.day; }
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
  function header() { return G ? L('Кадр ', 'Frame ') + of(G.n + 1, G.seq.length) : GAME_TITLE; }
  function viewFor(pid) {
    if (!G || G.cfg.solo || !G.P[pid] || G.P[pid].gone) {
      if (G && inGame && !G.cfg.solo && G.phase !== 'over') { return { type: 'lobby', title: L('Игра уже идёт', 'A game is on'), text: L('Подожди — тебя добавят со следующего кадра.', 'Hang on — you will join from the next frame.') }; }
      return { type: 'lobby', text: L('Смотри на экран телевизора — скоро начнём', 'Watch the TV — we start soon') };
    }
    if (G.phase === 'over') { return overView(pid); }
    var R = G.R, item = R && itemOf(R.id), mode = G.cfg.mode;
    if (G.phase === 'load' || G.phase === 'stuck') {
      return { type: 'message', icon: '●', title: L('Заряжаем плёнку…', 'Loading the reel…'), text: L('Смотри на экран телевизора.', 'Watch the TV.') };
    }
    if (G.phase === 'reveal' && item && pid === G.hostId && G.cfg.answer === 'type' && hostOn()) { return hostReveal(pid, item); }
    if ((G.phase === 'q' || G.phase === 'reveal') && item) {
      var v, id = 'q' + NONCE + '-' + G.n + '-' + R.tries;
      if (mode === 'year') {
        v = { type: 'number', text: L('В каком году вышел «' + item.t + '»?', 'What year did ' + q(item.t) + ' come out?'), min: 1900, max: 2030, unit: L('г.', ''), placeholder: L('Год', 'Year'), button: L('Ответить', 'Answer') };
      } else if (G.cfg.answer === 'type') {
        v = EN ? { type: 'text', title: 'Hardcore', text: (mode === 'plot' ? 'Know it from the plot?' : 'Which ' + (item.k === 'tv' ? 'show or film' : 'film') + ' is it?') + ' Type the title', max: 60, placeholder: 'Title', button: 'Send' }
          : { type: 'text', title: 'Хардкор', text: (mode === 'plot' ? 'Узнали по описанию? ' : 'Что это за ' + (item.k === 'tv' ? 'сериал или фильм?' : 'фильм?')) + ' Напишите название', max: 60, placeholder: 'Название', button: 'Отправить' };
      } else {
        var opts = [];
        for (var i = 0; i < R.opts.length; i++) { var it = itemOf(R.opts[i]); opts.push({ id: String(i), text: (i + 1) + '. ' + (it ? it.t : '?'), color: OPT_COLORS[i] }); }
        v = { type: 'choice', text: mode === 'plot' ? L('Какой фильм описан на экране?', 'Which film is described on the TV?') : L('Что за фильм на экране?', 'Which film is on the TV?'), options: opts };
      }
      v._id = id;
      if (G.phase === 'reveal') { v.reveal = revealFor(pid, item); v.locked = true; }
      return v;
    }
    return { type: 'lobby', text: L('Смотри на экран телевизора', 'Watch the TV') };
  }
  /* the host's phone after a Hardcore frame: their own result, every other typed title (tap = accept / reject,
     at once) and «Next» (at once, no vote). A new view id per change: each tap is a fresh screen. */
  function hostReveal(pid, item) {
    var R = G.R, r = R.res && R.res[pid], a = R.ans[pid], list = players(), opts = [], last = G.n + 1 >= G.seq.length;
    for (var i = 0; i < list.length && opts.length < 7; i++) {
      var x = list[i], ax = R.ans[x], rx = R.res && R.res[x];
      if (x === pid || !ax || !ax.typed) { continue; }
      opts.push({ id: x, text: (rx && rx.ok ? '✓ ' : '✗ ') + G.P[x].name + ': ' + ax.v, color: rx && rx.ok ? 'green' : 'gray' });
    }
    opts.push({ id: '_next', text: last ? L('Итоги ▶', 'Results ▶') : L('Дальше ▶', 'Next ▶'), color: 'blue' });
    var mine = !a ? L('Ты не ответил(а)', 'You did not answer') : (r && r.ok ? L('Ты угадал(а): +', 'You got it: +') + r.pts : L('Ты не угадал(а)', 'You missed it'));
    return { type: 'choice', title: L('Ведущий · это «' + item.t + '»', 'Host · it was ' + q(item.t)), _host: true,
      text: mine + '. ' + (opts.length > 1 ? L('Нажми на ответ, чтобы засчитать или нет.', 'Tap an answer to accept or reject it.') : L('Больше никто не писал.', 'Nobody else typed a title.')), options: opts };
  }
  function revealFor(pid, item) {
    var r = G.R.res && G.R.res[pid], a = G.R.ans[pid], total = G.P[pid].score;
    var tail = L('Всего: ', 'Total: ') + pts(total);
    if (G.cfg.mode === 'year') {
      return { correct: item.y, result: r && r.ok ? 'good' : (r && r.pts ? 'neutral' : 'bad'), title: a ? (r.ok ? L('Точно!', 'Spot on!') : L('Мимо на ', 'Off by ') + r.d + ' ' + plural(r.d, 'год', 'года', 'лет', 'year', 'years')) : L('Нет ответа', 'No answer'),
        text: (r ? '+' + r.pts + (r.best ? L(' (ближе всех)', ' (closest)') : '') + ' · ' : '') + tail };
    }
    if (G.cfg.answer === 'type') {
      return { result: r && r.ok ? 'good' : 'bad', title: !a ? L('Нет ответа', 'No answer') : (r.ok ? L('Верно!', 'Correct!') : L('Мимо', 'Wrong')), text: L('Это «' + item.t + '». ', 'It was ' + q(item.t) + '. ') + (r && r.ok ? '+' + r.pts + ' · ' : '') + tail };
    }
    return { correct: String(G.R.correct), text: (r && r.ok ? '+' + r.pts + ' · ' : '') + tail };
  }
  function overView(pid) {
    var rows = standings(), me = null;
    for (var i = 0; i < rows.length; i++) { if (rows[i].id === pid) { me = rows[i]; } }
    if (!me) { return { type: 'lobby', title: L('Игра окончена', 'Game over'), text: L('Смотри результаты на телевизоре.', 'See the results on the TV.') }; }
    return { type: 'message', state: me.rank === 1 ? 'good' : 'neutral', icon: me.rank === 1 ? '★' : String(me.rank),
      title: me.rank === 1 ? L('Первое место!', 'First place!') : (EN ? ordinal(me.rank) + ' place' : me.rank + '-е место'), text: pts(me.score) + L(' · угадано ', ' · guessed ') + of(me.right, G.seq.length) };
  }
  var lastOver = null;
  function push(pid) {
    if (!hub.room) { return; }
    var v = G ? viewFor(pid) : ((lastOver && lastOver[pid]) || { type: 'lobby', text: L('Смотри на экран телевизора', 'Watch the TV') });
    v.header = G ? header() : GAME_TITLE;
    if (G && G.P[pid] && !G.cfg.solo) { v.score = G.P[pid].score; }
    var fixed = v._id; delete v._id;
    if (v._host) { delete v._host; fixed = null; }
    var json = JSON.stringify(v), prev = sent[pid];
    if (prev && prev.json === json) { return; }
    var id = fixed || ('v' + NONCE + '-' + (++vseq));
    var lead = prev && prev.id === id ? prev.lead || 0 : 0;
    if (fixed && (!prev || prev.id !== fixed) && G && G.phase === 'q') {
      var left = Math.max(3, Math.ceil((G.R.dur - elapsed() + leadLeft()) / 1000));
      v.timer = { seconds: left };
      lead = leadLeft();          /* the hub counts `ms` from this send: the still picture is not answer time */
    }
    v.id = id;
    sent[pid] = { json: json, id: id, lead: lead };
    hub.room.send(pid, v);
  }
  function syncPhones() {
    if (!hub.room) { return; }
    var list = roomPlayers();
    for (var i = 0; i < list.length; i++) { push(list[i].id); }
  }
  function onPhoneEvent(player, ev) {
    var pid = player.id, s = sent[pid];
    if (s && ev.view_id === s.id && G && G.phase === 'reveal' && pid === G.hostId) {
      if (ev.value === '_next') { nextRound(); } else if (ev.value !== pid && G.P[ev.value]) { toggleTyped(ev.value); }
      return;
    }
    if (!s || ev.view_id !== s.id || !G || G.phase !== 'q') { return; }
    ev = { value: ev.value, ms: Math.max(0, (ev.ms || 0) - (s.lead || 0)) };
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
      list[i].textContent = framesReady() ? L('Кадры: ', 'Frames: ') + pack.count : L('Кадры не подключены', 'No frames yet');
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
      var ui = TV.layout(root, { right: right, hints: [['◀ ▶ ▲ ▼', L('выбор', 'move')], ['OK', L('открыть', 'open')], [L('Назад', 'Back'), L('выход', 'exit')]] });
      var home = el('div', 'home', null, ui.body);
      var left = el('div', 'home-left', null, home);
      marquee(left);
      el('p', 'tv-lead home-lead', L('Узнайте фильм по одному кадру. Играйте пультом или с телефонов — хоть всей семьёй.', 'Name the film from a single frame. Play with the remote or with phones — the whole family at once.'), left);
      var links = el('div', 'home-links', null, left);
      links.appendChild(TV.button(L('Как играть', 'How to play'), function () { TV.go('how'); }, 'tv-btn--small', { id: 'how' }));
      links.appendChild(TV.button(L('Настройки', 'Settings'), function () { TV.go('prefs'); }, 'tv-btn--small', { id: 'prefs' }));
      links.appendChild(TV.button(L('Об игре', 'About'), function () { TV.go('about'); }, 'tv-btn--small', { id: 'about' }));
      links.appendChild(TV.langButton('tv-btn--small'));

      var saved = savedGame(), ny = nyVisible();
      self.ny = ny; self.frames = framesReady();
      self.fresh = !self.refreshing;
      var col = el('div', 'home-right', null, home);
      if (saved) {
        var res = el('div', 'resume', [el('div', 'resume-title', L('Продолжить игру', 'Continue the game')), el('div', 'resume-sub', resumeLine(saved.G))], col);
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
        var b = el('div', 'warn-btn', [el('b', '', L('Кадров пока нет. ', 'No frames yet. ')), document.createTextNode(L('Нужен бесплатный ключ TMDB на домашнем сервере — как подключить ▶', 'The home server needs a free TMDB key — how to connect ▶'))], w);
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
    if (g.cfg.daily) { return L('Кадр дня · ', 'Daily frame · ') + of(g.n + 1, g.seq.length); }
    if (g.cfg.solo) { return m + L(' · кадр ', ' · frame ') + of(g.n + 1, g.seq.length) + ' · ' + pts(g.P.tv.score); }
    var names = [];
    for (var i = 0; i < g.order.length && i < 3; i++) { names.push(g.P[g.order[i]].name); }
    return m + ' · ' + names.join(', ') + (g.order.length > 3 ? L(' и ещё ', ' and ') + (g.order.length - 3) + L('', ' more') : '');
  }
  function modeTile(m, autofocus) {
    var d = Kadr.MODES[m], locked = d.img && !framesReady();
    var t = el('div', 'mode-tile' + (locked ? ' is-locked' : ''), [art('mode-mark', ART.modes[m]),
      el('div', 'mode-text', [el('div', 'mode-title', d.title), el('div', 'mode-sub', locked ? L('Нужны кадры — подключите TMDB', 'Needs frames — connect TMDB') : SHORT[m])])]);
    focusable(t, 'mode-' + m, autofocus);
    t.addEventListener('click', function () {
      if (locked) { TV.go('setup'); return; }
      openLobby(m, false);
    });
    return t;
  }
  var SHORT = EN ? { frame: 'The frame sharpens from pixels', tiles: 'The frame opens bit by bit', year: 'Name the year — closest wins', plot: 'The story in one line · offline' }
    : { frame: 'Кадр проявляется из пикселей', tiles: 'Кадр открывается по кусочку', year: 'Назовите год — ближе всех выигрывает', plot: 'Сюжет в двух словах · без интернета' };
  function dailyTile() {
    var d = TV.store.get(DAILY_KEY, null), done = d && d.day === dayNo();
    var sub = done ? L('Сегодня: ', 'Today: ') + of(d.right, d.of) + ' · ' + pts(d.score) : (framesReady() ? L('5 кадров', '5 frames') : L('5 фильмов', '5 films')) + L(' — одни и те же весь день', ' — the same all day');
    var st = TV.store.get('streak', null);
    if (!done && st && st.last === dayNo() - 1 && st.n > 1) { sub = EN ? st.n + '-day streak — keep it going!' : 'Серия ' + st.n + ' ' + plural(st.n, 'день', 'дня', 'дней') + ' — не прерывайте!'; }
    var t = el('div', 'mode-tile mode-tile--daily' + (done ? ' is-done' : ''), [art('mode-mark', ART.modes.daily),
      el('div', 'mode-text', [el('div', 'mode-title', dailyName()), el('div', 'mode-sub', sub)])]);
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
    el('div', 'mode-text', [el('div', 'mode-title', L('Новогоднее кино', 'Christmas films')), el('div', 'mode-sub', L('Праздничная подборка — сюрприз', 'A festive selection — a surprise'))], t);
    focusable(t, 'mode-ny', autofocus);
    t.addEventListener('click', function () { openLobby(null, true); });
    return t;
  }
  function confirmNew(go) {
    if (savedGame()) {
      TV.dialog({ title: L('Начать заново?', 'Start again?'), text: L('Незаконченная игра будет закрыта.', 'The unfinished game will be closed.'),
        buttons: [{ label: L('Отмена', 'Cancel'), primary: true }, { label: L('Новая игра', 'New game'), onPick: function () { leaveGame(); go(); } }] });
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
    var d = TV.store.get(DAILY_KEY, null), day = dayNo();
    var go = function () {
      confirmNew(function () {
        var cats = [];
        for (var i = 0; i < Kadr.CATS.length; i++) { if (!Kadr.CATS[i].season) { cats.push(Kadr.CATS[i].id); } }
        var cfg = { mode: framesReady() ? 'frame' : 'plot', cats: cats, level: 'normal', rounds: 5, answer: 'choice', festive: false, solo: true, daily: true, day: day };
        if (poolFor(cfg).list.length < 5) { TV.toast(L('Мало фильмов для игры дня', 'Not enough films for the daily game')); return; }
        startGame(cfg);
      });
    };
    if (d && d.day === day) {
      TV.dialog({ title: L('Сегодня уже сыграно', 'Already played today'), text: L('Ваш результат: ', 'Your result: ') + of(d.right, d.of) + ', ' + pts(d.score) + L('. Можно пройти ещё раз — для удовольствия, без записи.', '. You can play again just for fun — it will not be recorded.'),
        buttons: [{ label: L('Сыграть ещё', 'Play again'), primary: true, onPick: go }, { label: L('Назад', 'Back') }] });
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
      TV.dialog({ title: L('Нужен хаб', 'The hub is needed'), text: L('Игра шла с телефонами, а хаб ' + hubHost() + ' сейчас не отвечает.', 'This game was played with phones, and the hub ' + hubHost() + ' is not answering right now.'),
        buttons: [{ label: L('Проверить ещё раз', 'Check again'), primary: true, onPick: function () { hubCheck(function (ok) { TV.toast(ok ? L('Хаб на связи', 'Hub connected') : L('Хаб не отвечает', 'The hub is not answering')); }); } }, { label: L('Закрыть', 'Close') }] });
      return;
    }
    if (hub.code && s.code !== hub.code) {
      TV.store.remove('game');
      TV.dialog({ title: L('Комната закрылась', 'The room has closed'), text: L('Хаб создал новую комнату — игрокам нужно войти заново. Начните новую игру.', 'The hub opened a new room — players need to join again. Start a new game.'), buttons: [{ label: L('Понятно', 'OK'), primary: true, onPick: function () { TV.refresh(); } }] });
      return;
    }
    go();
  }

  /* ================================================================ how */
  screen('how', {
    render: function (root) {
      var ui = TV.layout(root, { sub: L('Как играть', 'How to play'), hints: [['OK', L('понятно', 'got it')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var wrap = el('div', 'how', null, ui.body);
      var steps = EN ? [
        ['1', 'Watch the frame', 'It starts as big pixels and gets sharper every few seconds. Or it opens one square at a time.'],
        ['2', 'Know it? Answer', 'With the remote: arrows and OK or the keys 1–4. With phones: everyone taps their own choice.'],
        ['3', 'The sooner, the more', 'An answer in the first second is worth 1000 points, in the last one 250. A wrong answer is zero.'],
        ['4', 'Hardcore and the year', 'In Hardcore you type the title on your phone. In Release year the closest guess wins.']
      ] : [
        ['1', 'Смотрите на кадр', 'Он начинается крупными пикселями и с каждой секундой проясняется. Или открывается по квадратику.'],
        ['2', 'Узнали — отвечайте', 'Пультом: стрелки и OK или кнопки 1–4. С телефонов: каждый жмёт свой вариант.'],
        ['3', 'Чем раньше, тем больше', 'Ответ в первую секунду — 1000 очков, в последнюю — 250. Ошибка — ноль.'],
        ['4', 'Хардкор и год', 'В «Хардкоре» название пишут на телефоне. В «Годе выпуска» побеждает самый близкий ответ.']
      ];
      for (var i = 0; i < steps.length; i++) {
        el('div', 'how-step', [el('div', 'how-num', steps[i][0]), el('div', 'how-title', steps[i][1]), el('p', 'how-text', steps[i][2])], wrap);
      }
      var more = el('div', 'how-more', null, ui.body);
      el('p', 'how-note', L('Телефоны подключаются по QR-коду в зале ожидания. Без телефонов играет тот, у кого пульт. «По описанию» работает и без интернета.', 'Phones join with the QR code in the lobby. Without phones, whoever holds the remote plays. From the plot works offline too.'), more);
      more.appendChild(TV.button(L('Понятно', 'Got it'), function () { TV.back(); }, 'tv-btn--primary', { autofocus: true, id: 'ok' }));
    }
  });

  /* ============================================================== prefs */
  screen('prefs', {
    render: function (root) {
      var self = this;
      self.root = root;
      var ui = TV.layout(root, { sub: L('Настройки', 'Settings'), hints: [['▲ ▼', L('выбор', 'move')], ['OK', L('изменить', 'change')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var box = el('div', 'prefs', null, ui.body);
      var list = el('div', 'prefs-list', null, box);
      function row(label, note, id, fn, autofocus) {
        var b = el('div', 'tv-btn tv-btn--wide tv-btn--left', [label, el('span', 'tv-btn-note', note)], list);
        focusable(b, id, autofocus);
        b.addEventListener('click', function () { fn(b); });
        return b;
      }
      function note(b, t) { b.querySelector('.tv-btn-note').textContent = t; }
      var ON = L('включён', 'on'), OFF = L('выключен', 'off');
      row(L('Звук', 'Sound'), TV.sound() ? ON : OFF, 'sound', function (b) {
        var on = TV.sound(!TV.sound()); note(b, on ? ON : OFF); if (on) { TV.sfx('good'); }
      }, true);
      var HI = L('высокое', 'high'), LO = L('экономное', 'economy');
      row(L('Качество кадров', 'Frame quality'), TV.store.get('hq', true) ? HI : LO, 'hq', function (b) {
        var on = !TV.store.get('hq', true); TV.store.set('hq', on); note(b, on ? HI : LO);
        TV.toast(on ? L('Кадры 1280 точек — чётче', 'Frames 1280 pixels wide — sharper') : L('Кадры 780 точек — быстрее грузятся', 'Frames 780 pixels wide — load faster'));
      });
      row(L('Новогодний режим', 'Christmas mode'), NY_MODES[nyMode()], 'nymode', function (b) {
        var m = NY_NEXT[nyMode()]; TV.store.set('nymode', m); note(b, NY_MODES[m]);
        TV.toast(m === 'auto' ? L('Сам появится с 1 декабря по 15 января', 'Appears by itself from 1 December to 15 January') : (m === 'on' ? L('Новогодний кинозал — на главном экране', 'The Christmas cinema is on the home screen') : L('Новогодний режим спрятан', 'Christmas mode is hidden')));
      });
      var SNOW = L('идёт', 'falling');
      row(L('Снег', 'Snow'), snowOn() ? SNOW : OFF, 'snow', function (b) { var on = !snowOn(); TV.store.set('snow', on); note(b, on ? SNOW : OFF); });
      self.hubBtn = row(L('Хаб и кадры', 'Hub and frames'), '', 'setup', function () { TV.go('setup'); });
      var lang = row(L('Язык', 'Language'), EN ? 'English' : 'Русский', 'lang', function () { TV.setLang(EN ? 'ru' : 'en'); });
      lang.setAttribute('data-lang', '');
      row(L('Статистика', 'Statistics'), L('сбросить', 'reset'), 'reset', function () {
        TV.dialog({ title: L('Сбросить статистику?', 'Reset the statistics?'), text: L('Рекорды, счётчики и история «Кадра дня» обнулятся.', 'Records, counters and the daily history will be cleared.'),
          buttons: [{ label: L('Отмена', 'Cancel'), primary: true }, { label: L('Сбросить', 'Reset'), onPick: function () {
            TV.store.remove('stats'); TV.store.remove('best'); TV.store.remove('daily'); TV.store.remove('daily_en'); TV.store.remove('streak'); TV.store.remove('seen');
            stats = loadStats(); TV.refresh();
          } }] });
      });
      var side = el('div', 'prefs-side', null, box);
      el('div', 'tv-eyebrow', L('Статистика', 'Statistics'), side);
      var st = el('div', 'tv-stats', null, side);
      function stat(v, l) { el('div', 'tv-stat', [el('div', 'tv-stat-value', v), el('div', 'tv-stat-label', l)], st); }
      stat(String(stats.games), plural(stats.games, 'игра', 'игры', 'игр', 'game', 'games'));
      stat(String(stats.right), L('угадано', 'guessed'));
      var b = best('frame');
      stat(b ? String(b.score) : '—', L('рекорд кадра', 'frame record'));
      self.info = el('div', 'prefs-info', null, side);
      self.paint();
    },
    paint: function () {
      this.hubBtn.querySelector('.tv-btn-note').textContent = framesReady() ? L('кадров: ', 'frames: ') + pack.count : L('кадры не подключены', 'no frames yet');
      TV.clear(this.info);
      el('div', '', L('Фильмов без интернета: ', 'Films offline: ') + BUNDLED.length + '.', this.info);
      el('div', '', L('Новогодний режим «авто»: с 1 декабря по 15 января.', 'Christmas mode “auto”: 1 December – 15 January.'), this.info);
      el('div', 'nowrap', L('Хаб: ', 'Hub: ') + hubHost() + (hub.code ? L(' · комната ', ' · room ') + hub.code : ''), this.info);
    },
    onHub: function () { this.paint(); },
    onData: function () { this.paint(); }
  });

  /* ============================================================== about */
  screen('about', {
    render: function (root) {
      var ui = TV.layout(root, { sub: L('Об игре', 'About'), hints: [['OK', L('закрыть', 'close')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var box = el('div', 'about', null, ui.body);
      var card = el('div', 'about-card', null, box);
      var logo = document.createElement('img');
      logo.className = 'tmdb-logo';
      logo.alt = 'TMDB';
      logo.src = 'img/tmdb.svg';
      card.appendChild(logo);
      el('p', 'about-notice', 'This product uses the TMDB API but is not endorsed or certified by TMDB.', card);
      el('p', 'about-text', L('Кадры, названия и годы выпуска — из The Movie Database (TMDB). Игра не связана с TMDB и не одобрена им. Кадры принадлежат их правообладателям и показываются прямо с сервера TMDB, в игре их нет.',
        'Frames, titles and release years come from The Movie Database (TMDB). The game is not affiliated with or endorsed by TMDB. The frames belong to their rights holders and are shown straight from TMDB\u2019s servers; none are stored in the game.'), card);
      var side = el('div', 'about-side', null, box);
      el('div', 'tv-eyebrow', GAME_TITLE + L(' · версия ', ' · version ') + VERSION, side);
      el('p', 'about-text', L('Описания сюжетов для режима «По описанию» написаны для этой игры. Ключ TMDB хранится только на домашнем сервере.', 'The plot lines of From the plot were written for this game. The TMDB key is kept on the home server only.'), side);
      var src = (EN ? { hub: 'from the hub', cache: 'from the TV\u2019s memory', none: 'not loaded' } : { hub: 'с хаба', cache: 'из памяти телевизора', none: 'не загружены' })[pack.source] || pack.source;
      el('p', 'about-text about-dim', L('Кадры: ', 'Frames: ') + (framesReady() ? films(pack.count) + ', ' + src + (pack.built ? L(', собраны ', ', built ') + pack.built.split('-').reverse().join('.') : '') : L('не подключены', 'not connected')) + '.', side);
      side.appendChild(TV.button(L('Закрыть', 'Close'), function () { TV.back(); }, 'tv-btn--primary', { autofocus: true, id: 'close' }));
    }
  });

  /* ============================================================== setup */
  screen('setup', {
    render: function (root) {
      var self = this;
      self.root = root;
      var ui = TV.layout(root, { sub: L('Как подключить кадры', 'How to connect frames'), hints: [['▲ ▼', L('выбор', 'move')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var box = el('div', 'setup', null, ui.body);
      var steps = el('div', 'setup-steps', null, box);
      var S = EN ? [
        ['Sign up at themoviedb.org', 'It is free. Only an e-mail address is needed.'],
        ['Get an API key', 'Profile → Settings → API → Create, type Developer, for personal non-commercial use. Copy the API Key.'],
        [ON_LG ? 'Build the game for LG with your key' : 'Put the key on the home server', null],
        ['Press Check', ON_LG ? 'The TV collects films and frames while the game is open. The first time takes about 15 minutes.' : 'The hub collects films and frames. The first time takes about 15 minutes, then it refreshes daily by itself.']
      ] : [
        ['Зарегистрируйтесь на themoviedb.org', 'Это бесплатно. Нужна только почта.'],
        ['Получите ключ API', 'Профиль → Настройки → API → «Создать», тип «Developer», для личного некоммерческого использования. Скопируйте «Ключ API».'],
        [ON_LG ? 'Соберите игру для LG со своим ключом' : 'Положите ключ на домашний сервер', null],
        ['Нажмите «Проверить»', ON_LG ? 'Телевизор соберёт фильмы и кадры, пока игра открыта. В первый раз — около 15 минут.' : 'Хаб соберёт фильмы и кадры. В первый раз — около 15 минут, потом раз в сутки сам.']
      ];
      for (var i = 0; i < S.length; i++) {
        var s = el('div', 'setup-step', [el('div', 'setup-num', String(i + 1)), el('div', 'setup-title', S[i][0])], steps);
        if (S[i][1]) { el('p', 'setup-text', S[i][1], s); }
        else {
          el('p', 'setup-text', ON_LG ? L('Файл kadr_config.json, затем на компьютере lg/tools/build_kadr_private.sh kadr_config.json и установите этот .ipk:', 'A kadr_config.json file, then on the computer lg/tools/build_kadr_private.sh kadr_config.json and install that .ipk:')
            : L('В папку packs хаба, рядом с kadr_films.py, — файл kadr_config.json:', 'Into the hub\u2019s packs folder, next to kadr_films.py, as kadr_config.json:'), s);
          el('div', 'setup-code', L('{"api_key": "ваш ключ"}', '{"api_key": "your key"}'), s);
        }
      }
      var side = el('div', 'setup-side', null, box);
      el('div', 'tv-eyebrow', L('Сейчас', 'Now'), side);
      self.status = el('div', 'setup-status', null, side);
      self.poll = null;
      self.check = TV.button(L('Проверить', 'Check'), function () { self.recheck(true); }, 'tv-btn--primary tv-btn--wide', { autofocus: true, id: 'check' });
      side.appendChild(self.check);
      side.appendChild(TV.button(L('Назад', 'Back'), function () { TV.back(); }, 'tv-btn--wide', { id: 'back' }));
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
              if (queued) { TV.toast(L('Хаб собирает кадры — это займёт несколько минут', 'The hub is collecting frames — this takes a few minutes')); packHub.state = 'building'; }
              self.busy = false; self.paint();
              self.watch();
            });
            return;
          }
          loadPack(function () {
            self.busy = false; self.paint();
            if (rebuild && framesReady()) { TV.toast(L('Кадры на месте: ', 'Frames ready: ') + films(pack.count)); }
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
          loadPack(function () { self.paint(); if (framesReady()) { TV.toast(L('Кадры на месте: ', 'Frames ready: ') + films(pack.count)); } });
        });
      });
    },
    paint: function () {
      var s = this.status;
      TV.clear(s);
      var hubLine = hub.state === 'on' ? L('на связи · ', 'connected · ') + hubHost() : (hub.state === 'checking' ? L('ищем…', 'looking…') : L('не отвечает · ', 'not answering · ') + hubHost());
      line(s, L('Хаб', 'Hub'), hubLine, hub.state === 'on');
      var st = packHub.state, txt, good = false;
      if (framesReady() && (st === 'ok' || st === 'unknown' || st === 'nohub')) { txt = films(pack.count) + (pack.source === 'cache' ? L(' (из памяти)', ' (from memory)') : ''); good = true; }
      else if (st === 'nohub') { txt = L('нужен хаб', 'the hub is needed'); }
      else if (st === 'absent') { txt = L('на хабе нет kadr_films.py — скопируйте его в packs/', 'kadr_films.py is not on the hub — copy it into packs/'); }
      else if (st === 'nokey') { txt = packHub.onTv ? L('нет ключа TMDB в этой сборке для LG', 'no TMDB key in this LG build') : L('нет ключа TMDB на сервере', 'no TMDB key on the server'); }
      else if (st === 'badkey') { txt = L('TMDB не принял ключ — проверьте его', 'TMDB refused the key — check it'); }
      else if (st === 'building') { txt = L('собираются… ', 'being collected… ') + (progressText(packHub.progress) || L('загляните через несколько минут', 'look again in a few minutes')); }
      else if (st === 'error') { txt = L('сборка не удалась: ', 'the build failed: ') + packHub.error.slice(0, 70); }
      else if (st === 'ok') { txt = films(packHub.count) + L(' на хабе', ' on the hub'); good = true; }
      else { txt = L('проверяем…', 'checking…'); }
      line(s, L('Кадры', 'Frames'), txt, good);
      if (this.busy) { el('div', 'setup-busy', L('Проверяем…', 'Checking…'), s); }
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
    return names.length > 2 ? names.length + ' ' + plural(names.length, 'категория', 'категории', 'категорий', 'category', 'categories') : names.join(', ');
  }
  screen('lobby', {
    render: function (root) {
      var self = this;
      self.root = root;
      var fest = lobbyFestive();
      var right = el('div', 'tv-row');
      right.appendChild(hubChip());
      var ui = TV.layout(root, { sub: fest ? L('Новогодний кинозал', 'Christmas cinema') : L('Зал ожидания', 'Lobby'), right: right,
        hints: [['◀ ▶ ▲ ▼', L('выбор', 'move')], ['OK', L('изменить', 'change')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      if (fest) { var f = el('span', 'ny-inline', null, ui.title); f.innerHTML = ART.flake; }
      self.qrFor = null;
      self.fresh = !self.refreshing;
      var wrap = el('div', 'lobby', null, ui.body);
      var qrBox = el('div', 'qr-card', null, wrap);
      self.qr = el('div', 'qr-img', null, qrBox);
      self.qrLabel = el('div', 'qr-label', L('Код комнаты', 'Room code'), qrBox);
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
      setRow(colA, 'opt-mode', L('Режим', 'Mode'), Kadr.MODES[prefs.mode].title, function () {
        var m = prefs.mode;
        do { m = cycle(Kadr.MODE_ORDER, m); } while (Kadr.MODES[m].img && !framesReady() && m !== prefs.mode);
        prefs.mode = m; savePrefs(); TV.refresh();
      });
      setRow(colA, 'opt-cats', L('Кино', 'Films'), catsLine(), function () { TV.go('cats'); });
      setRow(colA, 'opt-level', L('Сложность', 'Difficulty'), Kadr.LEVELS[prefs.level], function (b) { prefs.level = cycle(Kadr.LEVEL_ORDER, prefs.level); savePrefs(); val(b, Kadr.LEVELS[prefs.level]); });
      setRow(colB, 'opt-rounds', L('Кадров', 'Frames'), String(prefs.rounds), function (b) { prefs.rounds = cycle([5, 10, 15, 20], prefs.rounds); savePrefs(); val(b, String(prefs.rounds)); });
      self.ansBtn = setRow(colB, 'opt-answer', L('Ответы', 'Answers'), '', function (b) {
        if (prefs.mode === 'year') { TV.toast(L('В «Годе выпуска» год вводят числом', 'In Release year the answer is a number')); return; }
        if (!roomPlayers().length) { TV.toast(L('Писать названия можно только с телефонов', 'Titles can only be typed on phones')); }
        prefs.answer = prefs.answer === 'type' ? 'choice' : 'type'; savePrefs(); TV.refresh();
      });
      if (hardcore() && hub.role) {
        self.hostBtn = setRow(colA, 'opt-host', L('Ведущий', 'Host'), '', function () {
          if (hub.role) { hub.role.dialog({ noneLabel: L('Без ведущего (решает пульт)', 'No host (the remote decides)') }); }
        });
        self.hostLine = el('div', 'lobby-host', [hub.role.badge()]);
        main.insertBefore(self.hostLine, self.grid);
      } else { self.hostBtn = null; self.hostLine = null; }
      self.start = TV.button(L('Начать', 'Start'), function () { self.go(); }, 'tv-btn--primary tv-btn--wide start-btn', { id: 'start', autofocus: true });
      colB.appendChild(self.start);
      self.paint();
    },
    go: function () {
      var n = roomPlayers().length, solo = !n || !phonesUsable();
      var cfg = cfgFromPrefs(solo), why = canStart(cfg);
      if (why === 'frames') { TV.go('setup'); return; }
      if (why === 'few') { TV.toast(L('Мало фильмов в этих категориях — добавьте ещё', 'Too few films in these categories — add more')); TV.sfx('bad'); return; }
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
      self.qrLabel.textContent = on ? L('Код комнаты', 'Room code') : L('Телефоны', 'Phones');
      self.code.textContent = on ? (hub.code || '····') : L('нет хаба', 'no hub');
      self.url.textContent = on ? (hub.joinUrl ? L('или открой ', 'or open ') + hubHost() : L('Подключаемся…', 'Connecting…')) : L('Играем пультом', 'Remote only');
      self.count.textContent = list.length ? L('Игроки · ', 'Players · ') + list.length : L('Играем пультом', 'Playing with the remote');
      self.need.textContent = list.length ? L('Каждый отвечает со своего телефона', 'Everyone answers on their own phone') : (on ? L('Сканируйте QR-код, чтобы играть с телефонов', 'Scan the QR code to play with phones') : L('Хаб ' + hubHost() + ' не отвечает — телефоны недоступны', 'The hub ' + hubHost() + ' is not answering — no phones'));
      var keep = TV.focused(), keepId = keep && self.grid.contains(keep) ? keep.getAttribute('data-id') : null;
      TV.clear(self.grid);
      if (!list.length) { el('div', 'lobby-empty', on ? L('Здесь появятся игроки', 'Players will appear here') : L('Ответы — стрелками и OK или кнопками 1–4', 'Answer with the arrows and OK or the keys 1–4'), self.grid); }
      for (var i = 0; i < list.length; i++) { self.grid.appendChild(lobbyPlayer(list[i], i)); }
      var typed = prefs.mode !== 'year' && prefs.answer === 'type' && list.length;
      self.ansBtn.querySelector('.tv-btn-note').textContent = prefs.mode === 'year' ? L('год числом', 'a number') : (typed ? L('хардкор: пишем название', 'hardcore: type the title') : (prefs.answer === 'type' ? L('хардкор (с телефонов)', 'hardcore (phones)') : L('4 варианта', '4 options')));
      syncRole();
      if (self.hostBtn) {
        var hp = hub.role && hub.role.id() && hub.room.player(hub.role.id());
        self.hostBtn.querySelector('.tv-btn-note').textContent = hp ? hp.name : L('нет', 'none');
      }
      self.start.textContent = list.length && on ? L('Начать · ', 'Start · ') + list.length + ' ' + plural(list.length, 'телефон', 'телефона', 'телефонов', 'phone', 'phones') : L('Начать · пультом', 'Start · remote');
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
    var star = hardcore() && hub.role && hub.role.id() === p.id;
    var tile = el('div', 'pl' + (p.online === false ? ' is-off' : '') + (star ? ' is-host' : ''));
    tile.style.setProperty('--c', COLORS[i % COLORS.length]);
    el('span', 'pl-dot', null, tile);
    el('span', 'pl-name', (star ? '★ ' : '') + p.name, tile);
    focusable(tile, 'pl-' + p.id);
    tile.addEventListener('click', function () {
      TV.dialog({ title: p.name, text: p.online === false ? L('Телефон сейчас не на связи.', 'This phone is offline right now.') : L('Игрок подключён.', 'This player is connected.'),
        buttons: [{ label: L('Оставить', 'Keep'), primary: true }, { label: L('Удалить из игры', 'Remove from the game'), onPick: function () { dropPlayer(p.id, true); TV.toast(p.name + L(' удалён(а)', ' removed')); } }] });
    });
    return tile;
  }

  screen('cats', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { sub: L('Какое кино', 'Which films'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'move')], ['OK', L('вкл / выкл', 'on / off')], [L('Назад', 'Back'), L('готово', 'done')]] });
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
            if (j >= 0) { if (list.length === 1) { TV.toast(L('Нужна хотя бы одна категория', 'At least one category is needed')); return; } list.splice(j, 1); }
            else { list.push(c.id); }
            setCats(list);
            t.classList.toggle('is-on', j < 0);
            self.paint();
          });
        })(vis[i]);
      }
      foot.appendChild(TV.button(L('Готово', 'Done'), function () { TV.back(); }, 'tv-btn--primary', { id: 'done' }));
      ui.body.appendChild(foot);
      self.paint();
    },
    paint: function () {
      var cfg = cfgFromPrefs(true), n = poolFor(cfg).list.length;
      this.total.textContent = Kadr.MODES[prefs.mode].title + ': ' + films(n) + L(' при сложности «' + Kadr.LEVELS[prefs.level] + '»', ' at ' + Kadr.LEVELS[prefs.level] + ' difficulty');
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
      var cat = G.cfg.daily ? dailyName() : Kadr.MODES[G.cfg.mode].title;
      if (!this.subEl) {
        this.subEl = el('span', 'tv-title-sub', '', ui.title);
        if (G.cfg.festive) { var f = el('span', 'ny-inline', null, ui.title); f.innerHTML = ART.flake; }
      }
      var txt = cat + ' · ' + of(G.n + 1, G.seq.length);
      if (this.subEl.textContent !== txt) { this.subEl.textContent = txt; }
      var right = ui.header.querySelector('.game-right');
      TV.clear(right);
      if (G.cfg.solo) { el('div', 'tv-chip tv-chip--accent', [document.createTextNode(L('Счёт ', 'Score ')), el('b', '', String(G.P.tv.score))], right); }
      else { el('div', 'tv-chip', [document.createTextNode(L('Код ', 'Code ')), el('b', '', hub.code || '····')], right); }
    },
    hints: function () {
      var h, mode = G.cfg.mode;
      if (G.phase === 'q' && G.cfg.solo) {
        h = mode === 'year' ? [['◀ ▶', L('±1 год', '±1 year')], ['▲ ▼', L('±10 лет', '±10 years')], ['0–9', L('ввести', 'type')], ['OK', L('ответить', 'answer')], [L('Назад', 'Back'), L('пауза', 'pause')]]
          : [['▲ ▼', L('выбор', 'move')], ['1–4', L('сразу', 'pick')], ['OK', L('ответить', 'answer')], [L('Назад', 'Back'), L('пауза', 'pause')]];
      } else if (G.phase === 'q') {
        h = [['OK', L('открыть ответ', 'show the answer')], [L('Назад', 'Back'), L('меню игры', 'game menu')]];
      } else if (G.phase === 'reveal') {
        h = G.cfg.answer === 'type' && !G.cfg.solo ? [['▲ ▼', L('выбор', 'move')], [L('OK на ответе', 'OK on an answer'), L('засчитать / нет', 'accept / reject')], ['OK', L('дальше', 'next')], [L('Назад', 'Back'), L('меню игры', 'game menu')]] : [['OK', L('дальше', 'next')], [L('Назад', 'Back'), L('меню игры', 'game menu')]];
      } else if (G.phase === 'stuck') {
        h = [['▲ ▼', L('выбор', 'move')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('меню игры', 'game menu')]];
      } else {
        h = [[L('Назад', 'Back'), L('меню игры', 'game menu')]];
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
        el('div', 'film-card-title', L('Плёнка не крутится', 'The reel is stuck'), st);
        el('p', 'film-card-text', L('Кадры не загружаются с TMDB. Проверьте интернет на телевизоре.', 'Frames are not loading from TMDB. Check the TV\u2019s internet connection.'), st);
        return;
      }
      if (G.phase === 'load' || !item) {
        var ld = el('div', 'film-load', null, win);
        art('film-reel film-reel--spin', ART.reel, ld);
        el('div', 'film-load-text', L('Заряжаем плёнку…', 'Loading the reel…'), ld);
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
        if (mode === 'plot' && G.phase === 'q') { el('div', 'film-card-kicker', L('Сюжет', 'The plot'), card); el('p', 'film-card-plot', item.d, card); }
        else if (mode === 'year') { el('div', 'film-card-kicker', item.k === 'tv' ? L('Сериал', 'TV series') : L('Фильм', 'Film'), card); el('div', 'film-card-title', q(item.t), card); if (item.d) { el('p', 'film-card-text', item.d, card); } }
        else { el('div', 'film-card-kicker', L('Это был', 'It was'), card); el('div', 'film-card-title', q(item.t), card); el('div', 'film-card-year', String(item.y), card); }
        self.cardOnly = true;
      } else { self.cardOnly = false; }
      if (G.phase === 'reveal') {
        win.classList.add('is-open');
        if (path || !self.cardOnly) {
          self.cap = el('div', 'film-cap', [el('div', 'film-cap-title', item.t), el('div', 'film-cap-sub', item.y + (item.o && item.o !== item.t ? ' · ' + item.o : '') + (item.k === 'tv' ? L(' · сериал', ' · TV series') : ''))], win);
        }
      }
    },
    drawSide: function (item) {
      var self = this, side = self.side, mode = G.cfg.mode, R = G.R;
      var keep = TV.focused(), keepId = keep && side.contains(keep) ? keep.getAttribute('data-id') : null;
      TV.clear(side);
      side.className = 'play-side play-side--' + G.phase + (G.cfg.solo ? '' : ' play-side--phones');
      if (G.phase === 'stuck') {
        el('h2', 'side-q', L('Кадры не грузятся', 'Frames will not load'), side);
        el('p', 'side-note', L('Можно сыграть «По описанию» — он работает без интернета.', 'You can play From the plot — it works offline.'), side);
        side.appendChild(TV.button(L('Играть по описанию', 'Play From the plot'), function () { var c = G.cfg; c.mode = 'plot'; leaveGame(); TV.back(); startGame(c); }, 'tv-btn--primary tv-btn--wide', { id: 'toplot', autofocus: true }));
        side.appendChild(TV.button(L('В меню', 'Menu'), function () { leaveGame(); TV.home(); }, 'tv-btn--wide', { id: 'menu' }));
        TV.focus('[data-id="toplot"]', true);
        return;
      }
      if (G.phase === 'load' || !item) { el('div', 'side-wait', L('Кадр ', 'Frame ') + of(G.n + 1, G.seq.length), side); return; }
      var top = el('div', 'side-top', null, side);
      self.clock = el('div', 'side-clock', '', top);
      self.worth = el('div', 'side-worth', '', top);
      if (mode === 'year') {
        el('div', 'side-kicker', EN ? 'What year did this ' + (item.k === 'tv' ? 'series' : 'film') + ' come out?' : 'В каком году вышел ' + (item.k === 'tv' ? 'сериал' : 'фильм') + '?', side);
        el('h2', 'side-title' + (item.t.length > 34 ? ' is-long' : ''), item.t, side);
        if (G.phase === 'q' && G.cfg.solo) {
          if (!self.year || self.yearFor !== G.n) { self.year = 1990; self.yearFor = G.n; self.typed = ''; }
          var pick = el('div', 'ypick', [el('span', 'ypick-arrow', '◀'), el('span', 'ypick-num', String(self.year)), el('span', 'ypick-arrow', '▶')], side);
          focusable(pick, 'ypick', true);
          pick.addEventListener('click', function () { answer('tv', self.year, elapsed()); });
          self.yearNum = pick.querySelector('.ypick-num');
          el('p', 'side-note', L('OK — ответить', 'OK — answer'), side);
        }
        if (G.phase === 'reveal') { self.revealYear(item); }
      } else if (G.cfg.answer === 'type' && !G.cfg.solo) {
        if (G.phase === 'q') {
          el('div', 'side-kicker', L('Хардкор', 'Hardcore'), side);
          el('h2', 'side-q', L('Пишите название на телефонах', 'Type the title on your phones'), side);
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
        el('div', 'side-ans-label', L('Ответили ', 'Answered ') + of(countAns(), players().length), head);
        head.appendChild(TV.button(L('Открыть ответ', 'Show answer'), function () { endQuestion(); }, 'tv-btn--small reveal-now', { id: 'open', autofocus: true }));
        var row = el('div', 'side-ans-row', null, box);
        var list = players();
        for (var j = 0; j < list.length; j++) {
          var P = G.P[list[j]], chip = el('span', 'who' + (R.ans[list[j]] ? ' is-in' : '') + (isOnline(list[j]) ? '' : ' is-off'), P.name, row);
          chip.style.setProperty('--c', P.color);
        }
      }
      if (G.phase === 'reveal') {
        var last = G.n + 1 >= G.seq.length;
        side.appendChild(TV.button(last ? L('Итоги', 'Results') : L('Дальше', 'Next'), function () { nextRound(); }, 'tv-btn--primary tv-btn--wide next-btn', { id: 'next', autofocus: true }));
        var nv = hub.room && hub.room.vote();
        if (nv) { el('div', 'next-vote', [nv.badge()], side); }
      }
      if (keepId && TV.focus('[data-id="' + keepId + '"]', true)) { return; }
      var auto = side.querySelector('[data-autofocus]');
      if (auto) { TV.focus(auto, true); }
    },
    revealList: function (item) {
      var R = G.R;
      if (G.cfg.solo) {
        var r = R.res.tv, a = R.ans.tv;
        el('div', 'verdict ' + (r && r.ok ? 'verdict--good' : 'verdict--bad'), !a ? L('Время вышло', 'Time is up') : (r.ok ? L('Верно! +', 'Correct! +') + r.pts : L('Мимо', 'Wrong')), this.side);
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
      el('div', 'side-kicker', hostOn() ? L('Ответы · проверяет ', 'Answers · checked by ') + G.P[G.hostId].name : L('Ответы', 'Answers'), this.side);
      var rows = el('div', 'res-rows res-rows--typed', null, this.side);
      for (var i = 0; i < list.length && i < MAX_ROWS + 1; i++) {
        var x = list[i], a = R.ans[x.id];
        var row = el('div', 'res-row' + (x.ok ? ' is-ok' : ''), [el('span', 'res-name', x.name), el('span', 'res-said', a ? q(a.v) : L('нет ответа', 'no answer')), el('span', 'res-pts', x.ok ? '+' + x.pts : '0')], rows);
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
        el('div', 'verdict ' + (r && r.ok ? 'verdict--good' : (r && r.pts ? 'verdict--mid' : 'verdict--bad')), !a ? L('Время вышло', 'Time is up') : (r.ok ? L('Точно! +', 'Spot on! +') + r.pts : L('Ваш ответ ', 'Your answer ') + a.v + ' · +' + r.pts), this.side);
        if (a && !r.ok) { el('p', 'side-note', L('Ошибка — ', 'Off by ') + r.d + ' ' + plural(r.d, 'год', 'года', 'лет', 'year', 'years') + (r.pts ? '' : L('. Очки дают, если ошибка меньше 10 лет', '. Points need an error under 10 years')), this.side); }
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
        var w = mode === 'year' ? L('точно — 1000', 'exact — 1000') : L('сейчас ', 'now ') + Kadr.speedPoints(e, G.R.dur);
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
        var n = leadLeft() > 0 ? -1 : Kadr.tilesOpen(e, G.R.dur);      /* the still picture: every cover closed */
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
        TV.dialog({ title: L('Закончить игру?', 'End the game?'), text: L('Счёт этой игры не сохранится.', 'The score of this game will not be saved.'), onClose: unpause,
          buttons: [{ label: L('Нет, играть', 'No, keep playing'), primary: true, onPick: unpause }, { label: L('Закончить', 'End'), onPick: function () { live.paused = 0; leaveGame(); TV.home(); } }] });
      }
      TV.dialog({ title: solo ? L('Пауза', 'Paused') : L('Меню игры', 'Game menu'), text: solo ? L('Время остановлено.', 'The clock is stopped.') : L('Телефоны остаются в игре, время на них идёт.', 'Phones stay in the game and their clock keeps running.'), onClose: unpause,
        buttons: [{ label: L('Продолжить', 'Continue'), primary: true, onPick: unpause }, { label: L('Закончить игру', 'End the game'), onPick: ask }] });
    }
  });

  var MAX_ROWS = 5;
  function moreRows(parent, n, max) {
    max = max || MAX_ROWS;
    if (n > max) { el('div', 'res-more', L('и ещё ' + (n - max) + ' — итоги в конце', 'and ' + (n - max) + ' more — full results at the end'), parent); }
  }
  function dailyName() { return framesReady() ? L('Кадр дня', 'Daily frame') : L('Фильм дня', 'Daily film'); }
  function ordinal(n) { var s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'); return n + s; }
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
      var ui = TV.layout(root, { sub: L('Итоги', 'Results'), hints: [['◀ ▶', L('выбор', 'move')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      if (!G) { TV.home(); return; }
      var box = el('div', 'result', null, ui.body);
      var left = el('div', 'result-main', null, box);
      var R = G.result || {};
      if (G.cfg.solo) {
        var me = G.P.tv, n = G.seq.length;
        el('div', 'tv-eyebrow', G.cfg.daily ? dailyName() : Kadr.MODES[G.cfg.mode].title, left);
        el('div', 'result-score', [document.createTextNode(String(me.score)), el('small', '', plural(me.score, 'очко', 'очка', 'очков', 'point', 'points'))], left);
        el('div', 'result-note', L('Угадано ', 'Guessed ') + of(me.right, n) + (R.record ? L(' · новый рекорд!', ' · a new record!') : ''), left);
        var st = el('div', 'tv-stats result-stats', null, left);
        var b = G.cfg.daily ? null : best(G.cfg.mode + (G.cfg.festive ? '-ny' : ''));
        var streak = TV.store.get('streak', null);
        stat(st, String(Math.round(me.right / n * 100)) + '%', L('угадано', 'guessed'));
        if (G.cfg.daily) { stat(st, streak ? String(streak.n) : '1', L('дней подряд', 'days in a row')); }
        else { stat(st, b ? String(b.score) : '—', L('рекорд', 'record')); }
        stat(st, String(stats.games), L('игр всего', 'games played'));
      } else {
        var rows = standings();
        el('div', 'tv-eyebrow', L('Победитель', 'Winner'), left);
        el('div', 'result-winner', rows.length ? rows[0].name : '—', left);
        el('div', 'result-note', rows.length ? pts(rows[0].score) + L(' · угадано ', ' · guessed ') + of(rows[0].right, G.seq.length) : '', left);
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
      btns.appendChild(TV.button(cfg.daily ? L('В меню', 'Menu') : L('Ещё раз', 'Play again'), function () {
        if (cfg.daily) { G = null; TV.home(); return; }
        var c = JSON.parse(JSON.stringify(cfg));
        c.solo = !roomPlayers().length || !phonesUsable();
        if (c.solo) { c.answer = 'choice'; }
        G = null;
        TV.back();
        startGame(c);
      }, 'tv-btn--primary', { id: 'again', autofocus: true }));
      if (!cfg.daily) { btns.appendChild(TV.button(L('В меню', 'Menu'), function () { G = null; TV.home(); }, '', { id: 'menu' })); }
      /* 1.1.0: the same choices on the phones; the first to get a majority wins */
      if (!cfg.solo && hub.room) {
        var nv = hub.room.voteButtons(btns.children, { key: 'result' + NONCE + (++vseq), players: players() });
        if (nv) { el('div', 'next-vote next-vote--result', [nv.badge()], right); }
      }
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
  window.KADR = { lang: TV.lang, state: function () { return G; }, pack: function () { return pack; }, packHub: function () { return packHub; },
    live: function () { return live; }, items: function () { return ITEMS; }, plot: function () { return PLOT; },
    hub: function () { return { code: hub.code, joinUrl: hub.joinUrl, link: hub.link }; } };
})();
