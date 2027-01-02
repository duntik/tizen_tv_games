/* «Гео» — screens for one TV: home, setup, the round, result, how to play, statistics, settings.
 * The phone mode lives in party-mode.js. ES5 only. */
var GeoUI = (function () {
  'use strict';

  var G = GeoCore;
  var ROUND = 10;
  var DAILY_SECONDS = 15;
  var NBSP = '\u00a0';
  var L = TV.L, EN = TV.lang === 'en';

  TV.init({ id: 'geo', title: L('Гео', 'Geo') });
  document.title = L('Гео', 'Geo');
  Gfx.init({ game: 'geo', version: '1.2.0' });
  GeoHistory.use(TV.store);

  /* screen definitions are kept by name: party-mode.js adds one, tests read their state */
  var screens = {};
  function reg(name, def) { screens[name] = def; TV.screen(name, def); }

  /* ---------------------------------------------------------------- small helpers */
  function fmt(n) {
    var s = String(Math.round(n)), out = '';
    while (s.length > 3) { out = NBSP + s.slice(-3) + out; s = s.slice(0, -3); }
    return s + out;
  }
  /* plural(n, 'очко', 'очка', 'очков', 'point', 'points'): the last two are used in English */
  function plural(n, one, few, many, en1, enN) {
    var a = Math.abs(n) % 100, b = a % 10;
    if (EN && en1 !== undefined) { return n === 1 ? en1 : (enN === undefined ? en1 : enN); }
    if (a > 10 && a < 20) { return many; }
    if (b === 1) { return one; }
    if (b >= 2 && b <= 4) { return few; }
    return many;
  }
  function pts(n) { return fmt(n) + ' ' + plural(n, 'очко', 'очка', 'очков', 'point', 'points'); }
  /* «7 из 10» / "7 of 10" */
  function outOf(a, b) { return a + L(' из ', ' of ') + b; }
  function flagSrc(iso) { return 'flags/' + iso.toLowerCase() + '.svg'; }
  function flagImg(iso, cls) {
    var im = document.createElement('img');
    if (cls) { im.className = cls; }
    im.alt = '';
    im.src = flagSrc(iso);
    return im;
  }
  function flagFile(name, cls) {
    var im = document.createElement('img');
    if (cls) { im.className = cls; }
    im.alt = '';
    im.src = 'flags/' + name + '.svg';
    return im;
  }
  function fromHtml(html) { var d = document.createElement('div'); d.innerHTML = html; return d.firstChild; }
  function focusable(el, id) { el.setAttribute('data-focus', ''); if (id) { el.setAttribute('data-id', id); } return el; }

  var settings = TV.store.get('settings', null) || {};
  if ([0, 10, 15, 20].indexOf(settings.timer) < 0) { settings.timer = 15; }
  if (G.TYPES.indexOf(settings.type) < 0) { settings.type = 'mix'; }
  if (G.REGIONS.indexOf(settings.region) < 0) { settings.region = 'world'; }
  if (GeoModes.MODES.indexOf(settings.mode) < 0) { settings.mode = 'quiz'; }
  if (!settings.types || typeof settings.types !== 'object') { settings.types = { quiz: settings.type }; }
  if (G.DIFFS.indexOf(settings.diff) < 0) { settings.diff = 'medium'; }
  function saveSettings() { TV.store.set('settings', settings); }

  /* ---------------------------------------------------------------- pause after an answer
   * «Сразу» (default): a short flash — 0.65 s after a right answer, 1.2 s after a wrong one or a
   * time-out, so the green right answer can actually be read. OK always skips the pause. */
  var AFTER = ['now', 's1', 's3', 'ok'];
  var AFTER_NAME = EN ? { now: 'at once', s1: '1 second', s3: '3 seconds', ok: 'on OK' } :
    { now: 'сразу', s1: '1 секунда', s3: '3 секунды', ok: 'по кнопке OK' };
  var AFTER_SHORT = EN ? { now: 'At once', s1: '1 s', s3: '3 s', ok: 'On OK' } : { now: 'Сразу', s1: '1 с', s3: '3 с', ok: 'По OK' };
  if (AFTER.indexOf(settings.after) < 0) { settings.after = 'now'; }
  var SKIP_GUARD_MS = 250;      /* OK this soon after the answer is the same press bouncing, not «дальше» */
  var ANSWER_GUARD_MS = 400;    /* an answer this soon after a question appeared is a mashed OK, not a choice */
  /* one TV: how long the right/wrong flash stays; 0 = until OK */
  function flashMs(ok) {
    var a = settings.after;
    if (a === 'ok') { return 0; }
    if (a === 's1') { return 1000; }
    if (a === 's3') { return 3000; }
    return ok ? 650 : 1200;
  }
  /* phones: the reveal (who was right) and the scoreboard stay a little longer, so that everybody
   * can find their name; 0 = until OK on the TV */
  function partyPace() {
    var a = settings.after;
    if (a === 'ok') { return { reveal: 0, board: 0 }; }
    if (a === 's1') { return { reveal: 2000, board: 4000 }; }
    if (a === 's3') { return { reveal: 3200, board: 9000 }; }
    return { reveal: 1500, board: 2500 };
  }

  /* cb() once every picture inside `el` has loaded (or failed, or maxMs passed) and a frame with it
   * has been painted: the answer clock must not run while the clue is still blank. */
  function whenPainted(el, cb, maxMs) {
    var imgs = el.getElementsByTagName('img'), waiting = 0, fired = false, cap = null, i;
    function painted() {
      var called = false, fallback = null;
      function go() { if (called) { return; } called = true; if (fallback) { fallback.stop(); } cb(); }
      fallback = TV.after(160, go);                   /* requestAnimationFrame does not run in a hidden page */
      if (window.requestAnimationFrame) { window.requestAnimationFrame(function () { window.requestAnimationFrame(go); }); }
    }
    function ready() { if (fired) { return; } fired = true; if (cap) { cap.stop(); } painted(); }
    function one() { waiting--; if (waiting <= 0) { ready(); } }
    for (i = 0; i < imgs.length; i++) {
      if (!imgs[i].complete) { waiting++; imgs[i].addEventListener('load', one); imgs[i].addEventListener('error', one); }
    }
    if (!waiting) { ready(); return; }
    cap = TV.after(maxMs || 1500, ready);             /* a slow picture never holds the round for long */
  }
  function preloadFlag(iso) { var im = new Image(); im.src = flagSrc(iso); return im; }

  /* ---------------------------------------------------------------- statistics */
  function stats() {
    var s = TV.store.get('stats', null) || {};
    s.games = s.games || 0; s.answers = s.answers || 0; s.correct = s.correct || 0; s.bestStreak = s.bestStreak || 0;
    s.kinds = s.kinds || {};
    return s;
  }
  function records() { return TV.store.get('records', null) || {}; }
  function weak() { return TV.store.get('weak', null) || {}; }
  function daily() { return TV.store.get('daily', null) || { day: -1, streak: 0, best: 0 }; }

  /* Called once when a round ends. Returns what the result screen needs. */
  function commitRound(p) {
    var s = stats(), r = records(), w = weak(), d = daily(), i, res, k, key = p.mode === 'daily' ? 'daily' : recordKey(p.mode === 'free' ? 'quiz' : p.mode, p.type), out = {};
    s.games++;
    for (i = 0; i < p.results.length; i++) {
      res = p.results[i];
      s.answers++; if (res.ok) { s.correct++; }
      k = res.kind === 'capr' ? 'cap' : res.kind;
      if (p.mode && p.mode !== 'free' && p.mode !== 'daily') { k = p.mode; }
      if (!s.kinds[k]) { s.kinds[k] = { a: 0, c: 0 }; }
      s.kinds[k].a++; if (res.ok) { s.kinds[k].c++; }
      if (!res.iso || !G.country(res.iso) || res.adm || p.mode === 'hilo') { continue; }    /* weak spots are countries */
      if (res.ok) { if (w[res.iso]) { w[res.iso]--; if (w[res.iso] <= 0) { delete w[res.iso]; } } }
      else { w[res.iso] = Math.min((w[res.iso] || 0) + 1, 5); }
    }
    if (p.bestStreak > s.bestStreak) { s.bestStreak = p.bestStreak; }
    out.prevRecord = r[key] || 0;
    out.counted = true;
    if (p.mode === 'daily') {
      var today = TV.dayNumber();
      if (d.day === today) {
        out.counted = false;                 /* the daily result is the first attempt of the day */
      } else {
        d.streak = d.day === today - 1 ? (d.streak || 0) + 1 : 1;
        d.day = today; d.score = p.score; d.right = p.right; d.total = p.results.length;
        if (p.score > (d.best || 0)) { d.best = p.score; }
        TV.store.set('daily', d);
      }
    }
    out.isRecord = out.counted && p.score > out.prevRecord && p.score > 0;
    if (out.isRecord) { r[key] = p.score; TV.store.set('records', r); }
    out.record = Math.max(out.prevRecord, out.counted ? p.score : 0);
    out.dailyStreak = d.streak || 0;
    TV.store.set('stats', s);
    TV.store.set('weak', w);
    return out;
  }

  /* ---------------------------------------------------------------- hub state */
  var Hub = {
    state: 'unknown', at: 0, waiting: [],
    check: function (cb, force) {
      var self = this;
      if (!force && self.state !== 'unknown' && Date.now() - self.at < 30000) { if (cb) { cb(self.state === 'ok'); } return; }
      if (cb) { self.waiting.push(cb); }
      if (self.busy) { return; }
      self.busy = true;
      Party.available(function (ok) {
        var list = self.waiting, i;
        self.busy = false; self.waiting = [];
        self.state = ok ? 'ok' : 'off'; self.at = Date.now();
        for (i = 0; i < list.length; i++) { list[i](ok); }
      });
    }
  };

  /* content pack: applied only between rounds, so a round never changes under the player */
  var pendingPack = null;
  function loadPack() {
    Party.pack('countries', GEO_COUNTRIES, function (data, source) {
      pendingPack = { data: data, source: source };
      var cur = TV.current();
      if (!cur || cur.name === 'home') { applyPending(); }
    }, { version: G.PACK_VERSION });
  }
  function applyPending() {
    if (!pendingPack) { return; }
    G.applyPack(pendingPack.data, pendingPack.source);
    pendingPack = null;
  }
  function sourceText() {
    var s = G.source();
    if (s === 'hub') { return L('с хаба, свежие (', 'from the hub, fresh (') + G.packCount() + ')'; }
    if (s === 'cache') { return L('с хаба, сохранённая копия (', 'from the hub, saved copy (') + G.packCount() + ')'; }
    return L('встроенные в игру (193)', 'built into the game (193)');
  }

  /* ---------------------------------------------------------------- pictures */
  var ICONS = {
    mix: '<svg viewBox="0 0 48 48"><rect x="6" y="6" width="15" height="15" rx="3"/><circle cx="34.5" cy="13.5" r="7.5"/><path d="M6 42l7.5-14 7.5 14z"/><rect class="f" x="27" y="27" width="15" height="15" rx="3"/></svg>',
    flag: '<svg viewBox="0 0 48 48"><path d="M10 44V6"/><path class="f" d="M10 8h28l-6 9 6 9H10z"/></svg>',
    shape: '<svg viewBox="0 0 48 48"><path class="f" d="M14 6l14 3 4 8 10 4-3 12-11 3-5 8-10-4-2-12-6-8 7-4z"/></svg>',
    capital: '<svg viewBox="0 0 48 48"><path class="f" d="M24 4c-8.300 0-15 6.500-15 14.600C9 29 24 44 24 44s15-15 15-25.400C39 10.500 32.300 4 24 4z"/><circle cx="24" cy="18.500" r="5.500" style="fill:var(--surface-2);stroke:none"/></svg>',
    daily: '<svg viewBox="0 0 48 48"><rect x="6" y="9" width="36" height="33" rx="5"/><path d="M6 19h36M16 4v9M32 4v9"/><circle class="f" cx="24" cy="30" r="5"/></svg>',
    free: '<svg viewBox="0 0 48 48"><path class="f" d="M14 7l26 17-26 17z"/></svg>',
    phone: '<svg viewBox="0 0 48 48"><rect x="13" y="4" width="22" height="40" rx="5"/><path d="M21 37h6"/></svg>',
    map: '<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="19"/><ellipse cx="24" cy="24" rx="8" ry="19"/><path d="M5 24h38M8 14h32M8 34h32"/></svg>',
    places: '<svg viewBox="0 0 48 48"><path d="M6 42h36M10 42V20l8-6v28M18 42V10l10-4v36M28 42V18l10 4v20"/><rect class="f" x="31" y="26" width="4" height="4"/></svg>',
    money: '<svg viewBox="0 0 48 48"><circle cx="20" cy="26" r="14"/><path class="f" d="M30 8h12v8H30z"/><path d="M15 26h10M20 21v10"/></svg>',
    all: '<svg viewBox="0 0 48 48"><path class="f" d="M24 3C15.200 3 8 9.900 8 18.500 8 29.500 24 45 24 45s16-15.500 16-26.500C40 9.900 32.800 3 24 3z"/></svg>',
    capitals: '<svg viewBox="0 0 48 48"><path d="M8 42h32M12 42V24h24v18M24 24V8"/><path class="f" d="M24 8h12l-4 4 4 4H24z"/></svg>',
    cities: '<svg viewBox="0 0 48 48"><path d="M4 42h40M8 42V22h10v20M18 42V12h12v30M30 42V26h10v16"/></svg>',
    sights: '<svg viewBox="0 0 48 48"><path d="M24 4L14 44M24 4l10 40M17 30h14M15 38h18"/><circle class="f" cx="24" cy="6" r="3"/></svg>',
    nature: '<svg viewBox="0 0 48 48"><path class="f" d="M2 42L17 14l9 16 5-8 15 20z"/></svg>',
    pop: '<svg viewBox="0 0 48 48"><circle cx="17" cy="15" r="7"/><circle class="f" cx="33" cy="17" r="6"/><path d="M4 42c1-10 7-15 13-15s12 5 13 15M28 42c1-8 4-12 8-12s8 4 8 12"/></svg>',
    area: '<svg viewBox="0 0 48 48"><path d="M6 10h36v28H6z"/><path class="f" d="M6 38L20 20l8 10 6-6 8 14z"/></svg>',
    clues: '<svg viewBox="0 0 48 48"><path d="M10 10h28M10 20h28M10 30h18"/><circle class="f" cx="36" cy="36" r="7"/></svg>',
    nb: '<svg viewBox="0 0 48 48"><path class="f" d="M6 8h16v14H6z"/><path d="M22 8h20v14H22zM6 22h20v18H6zM26 22h16v18H26z"/></svg>',
    blitz: '<svg viewBox="0 0 48 48"><path class="f" d="M28 2L10 28h12l-4 18 20-28H26z"/></svg>',
    quiz: '<svg viewBox="0 0 48 48"><rect x="6" y="6" width="36" height="36" rx="8"/><path class="f" d="M19 18a5 5 0 1 1 7 4.600c-1.200.600-2 1.600-2 3V28h-4v-2.400c0-2.600 1.400-4.600 3.500-5.600A1.600 1.600 0 1 0 23 18zM20 31h4v4h-4z"/></svg>',
    hilo: '<svg viewBox="0 0 48 48"><path d="M14 40V18M14 18l-7 7M14 18l7 7"/><path class="f" d="M28 8h12v32H28z"/></svg>'
  };
  var PIN = '<svg class="clue-pin" viewBox="0 0 48 48"><path d="M24 3C15.200 3 8 9.900 8 18.500 8 29.500 24 45 24 45s16-15.500 16-26.500C40 9.900 32.800 3 24 3z"/><circle cx="24" cy="18.500" r="6"/></svg>';
  var COIN = '<svg class="clue-pin clue-coin" viewBox="0 0 48 48"><circle cx="24" cy="24" r="19"/><circle cx="24" cy="24" r="12" style="fill:none;stroke:var(--sea);stroke-width:3"/></svg>';
  var SHAPE_DEFS = '<defs><linearGradient id="geoShapeFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fcbff"/><stop offset="1" stop-color="#3f8fe6"/></linearGradient></defs>';

  function shapeSvg(iso, cls, data) {
    var s = data || GEO.shapes[iso];
    return fromHtml('<svg class="' + (cls || 'clue-shape') + '" xmlns="http://www.w3.org/2000/svg" viewBox="-12 -12 ' + (s[0] + 24) + ' ' + (s[1] + 24) +
      '" preserveAspectRatio="xMidYMid meet">' + SHAPE_DEFS + '<path d="' + s[2] + '"/></svg>');
  }

  var SVGNS = 'http://www.w3.org/2000/svg';
  /* One map element per screen: built once (a couple of hundred paths), then only the
   * viewBox and the highlighted country change. With a set ('ru' / 'us') the regions or states are drawn over the
   * countries, for the Russia / USA questions (1.2.0). */
  function MapView(setKey) {
    var html = '<svg class="clue-map" xmlns="' + SVGNS + '" preserveAspectRatio="xMidYMid meet"><g class="m-land">', i, list, c, st = setKey ? GeoPlaces.SETS[setKey] : null;
    for (i = 0; i < GEO.land.length; i++) {
      html += '<path' + (GEO.land[i][0] && !st ? ' data-c="' + GEO.land[i][0] + '"' : '') + ' d="' + GEO.land[i][1] + '"/>';
    }
    html += '</g>';
    if (st) {
      html += '<g class="m-adm">';
      for (i = 0; i < st.paths.length; i++) { html += '<path' + (st.paths[i][0] ? ' data-c="' + st.paths[i][0] + '"' : '') + ' d="' + st.paths[i][1] + '"/>'; }
      html += '</g>';
    }
    html += '<g class="m-mark"></g><g class="m-pins"></g></svg>';
    this.svg = fromHtml(html);
    this.land = this.svg.querySelector(st ? '.m-adm' : '.m-land');
    this.mark = this.svg.querySelector('.m-mark');
    this.pins = this.svg.querySelector('.m-pins');
    this.set = st;
    this.paths = {};
    list = this.land.childNodes;
    for (i = 0; i < list.length; i++) { c = list[i].getAttribute('data-c'); if (c) { this.paths[c] = list[i]; } }
    this.target = null;
    this.marked = [];
  }
  MapView.prototype.box = function (b) {
    this.svg.setAttribute('viewBox', b[0] + ' ' + b[1] + ' ' + (b[2] - b[0]) + ' ' + (b[3] - b[1]));
    this.vb = b.slice();
  };
  MapView.prototype.clearMarks = function () {
    var i;
    if (this.target) { this.target.removeAttribute('class'); this.target = null; }
    for (i = 0; i < this.marked.length; i++) { this.marked[i].removeAttribute('class'); }
    this.marked = [];
    while (this.mark.firstChild) { this.mark.removeChild(this.mark.firstChild); }
    while (this.pins.firstChild) { this.pins.removeChild(this.pins.firstChild); }
  };
  /* colour some countries / regions: cls per id ('is-good', 'is-bad', 'is-miss', 'is-target') */
  MapView.prototype.paint = function (ids, cls) {
    for (var i = 0; i < ids.length; i++) {
      var p = this.paths[ids[i]];
      if (p) { p.setAttribute('class', cls); this.land.appendChild(p); this.marked.push(p); }
    }
  };
  MapView.prototype.ring = function (c, r) {
    var ring = document.createElementNS(SVGNS, 'circle');
    ring.setAttribute('class', 'm-ring'); ring.setAttribute('cx', c[0]); ring.setAttribute('cy', c[1]); ring.setAttribute('r', r);
    this.mark.appendChild(ring);
    if (Gfx.at('low')) {
      ring = document.createElementNS(SVGNS, 'circle');
      ring.setAttribute('class', 'm-ring2'); ring.setAttribute('cx', c[0]); ring.setAttribute('cy', c[1]); ring.setAttribute('r', r * 1.5);
      this.mark.appendChild(ring);
    }
  };
  MapView.prototype.show = function (iso, pw, ph) {
    var v, b, p, g;
    this.clearMarks();
    if (this.set) { return this.showAdm(iso, pw, ph); }
    v = G.mapView(iso, pw, ph); b = v.box; p = this.paths[iso]; g = GEO.info[iso];
    this.box(b);
    this.target = p || null;
    if (p) { p.setAttribute('class', 'is-target'); this.land.appendChild(p); }   /* on top, so its outline is whole */
    if (v.marker) { this.ring(g.c, v.r); }
    return v;
  };
  /* a region / state of the set, in the set's window; a tiny one (Moscow, Sevastopol, Rhode Island) gets a ring */
  MapView.prototype.showAdm = function (id, pw, ph) {
    var st = this.set, b = st.window, p = this.paths[id], g = st.info[id];
    var unit = Math.max((b[2] - b[0]) / (pw || 1034), (b[3] - b[1]) / (ph || 560)), size = Math.max(g.bb[2] - g.bb[0], g.bb[3] - g.bb[1]) / unit;
    this.box(b);
    this.target = p || null;
    if (p) { p.setAttribute('class', 'is-target'); this.land.appendChild(p); }
    var v = { key: st.key === 'ru' ? 'russia' : 'usa', box: b, marker: size < 18, r: 20 * unit, unit: unit };
    if (v.marker) { this.ring(g.c, v.r); }
    return v;
  };

  function insetSvg(box) {
    return fromHtml('<svg xmlns="' + SVGNS + '" viewBox="0 0 ' + GEO.w + ' ' + GEO.h + '" preserveAspectRatio="none"><path d="' + GEO.world + '"/>' +
      '<rect x="' + box[0] + '" y="' + box[1] + '" width="' + (box[2] - box[0]) + '" height="' + (box[3] - box[1]) + '"/></svg>');
  }

  function wordClass(text) {
    var n = text.length;
    return 'clue-word' + (n <= 9 ? '' : (n <= 14 ? ' s2' : (n <= 22 ? ' s3' : ' s4')));
  }

  /* The big picture on the left. show(q, no, total) draws a question, reveal(ok) names the country. */
  function Clue(parent, party) {
    this.el = TV.el('div', 'clue' + (party ? ' clue--party' : ''), null, parent);
    this.tag = TV.el('div', 'clue-tag', '', this.el);
    this.no = TV.el('div', 'clue-no', '', this.el);
    this.body = TV.el('div', 'clue-body', null, this.el);
    this.answer = TV.el('div', 'clue-answer', null, this.el);
    this.map = null;
    this.q = null;
  }
  Clue.prototype.mapFor = function (setKey) {
    var k = setKey || 'world';
    this.maps = this.maps || {};
    if (!this.maps[k]) { this.maps[k] = new MapView(setKey || null); }
    return this.maps[k];
  };
  function word(b, eyebrow, text, extra) {
    TV.el('div', 'clue-word-eyebrow', eyebrow, b);
    TV.el('div', wordClass(text) + ' tv-anim-rise', text, b);
    if (extra) { TV.el('div', 'clue-word-sub', extra, b); }
  }
  Clue.prototype.show = function (q, no, total) {
    var c = q.iso ? G.country(q.iso) : null, b = this.body, v, x, st, M = GeoModes, P = GeoPlaces;
    this.q = q;
    TV.clear(b);
    this.answer.className = 'clue-answer is-snap';     /* gone at once: in fast play a sliding bar would hang over the next picture */
    TV.clear(this.answer);
    this.el.classList[['flag', 'shape', 'terr', 'ashape', 'hilo', 'clues'].indexOf(q.kind) >= 0 ? 'add' : 'remove']('clue--pad');   /* keep the picture clear of the answer bar */
    this.el.classList[q.kind === 'clues' ? 'add' : 'remove']('clue--list');
    this.tag.textContent = M.label(q);
    this.no.textContent = no ? ('№ ' + (no < 10 ? '0' : '') + no + ' / ' + total) : '';
    st = q.adm ? P.SETS[q.adm] : null;
    switch (q.kind) {
      case 'flag': b.appendChild(flagImg(q.iso, 'clue-flag tv-anim-pop')); break;
      case 'terr': b.appendChild(flagFile(P.territory(q.id).flag, 'clue-flag tv-anim-pop')); break;
      case 'shape': b.appendChild(shapeSvg(q.iso)); break;
      case 'ashape': b.appendChild(shapeSvg(q.id, 'clue-shape', st.shapes[q.id])); break;
      case 'map': case 'amap':
        x = this.mapFor(st ? st.key : null);
        b.appendChild(x.svg);
        v = x.show(q.kind === 'map' ? q.iso : q.id, this.el.clientWidth, this.el.clientHeight);
        TV.el('div', 'clue-region', st ? G.REGION_NAME[v.key] : G.WINDOW_LABEL[v.key], b);
        if (v.key !== 'world') { TV.el('div', 'clue-inset', insetSvg(v.box), b); }
        break;
      case 'cap': case 'cur': case 'lang':
        TV.el('div', 'clue-word-eyebrow', L('Страна', 'Country'), b);
        TV.el('div', wordClass(c.name) + ' tv-anim-rise', c.name, b);
        b.appendChild(flagImg(q.iso, 'clue-word-flag'));
        break;
      case 'capr': word(b, L('Город', 'City'), c.capital); b.appendChild(fromHtml(PIN)); break;
      case 'city': case 'acity': x = P.city(q.id); word(b, L('Город', 'City'), x.name); b.appendChild(fromHtml(PIN)); break;
      case 'sight': word(b, M.label(q), P.sight(q.id).name); b.appendChild(fromHtml(PIN)); break;
      case 'nature': case 'river': x = P.feature(q.id); word(b, M.label(q), x.name, x.h ? fmt(x.h) + L(' м', ' m') : ''); b.appendChild(fromHtml(PIN)); break;
      case 'asight': x = P.get(q.id); word(b, M.label(q), x.name, x.h ? fmt(x.h) + L(' м', ' m') : ''); b.appendChild(fromHtml(PIN)); break;
      case 'curr': word(b, L('Валюта', 'Currency'), P.curName(q.id)); b.appendChild(fromHtml(COIN)); break;
      case 'acap': word(b, st.key === 'us' ? L('Штат', 'State') : L('Регион', 'Region'), st.byId[q.id].title); break;
      case 'acapr': word(b, L('Город', 'City'), st.byId[q.id].cap); b.appendChild(fromHtml(PIN)); break;
      case 'hilo': this.showHilo(q); break;
      case 'clues': this.showClues(q); break;
      default: word(b, '', M.subjectText(q));
    }
  };
  Clue.prototype.showHilo = function (q) {
    var b = this.body, row = TV.el('div', 'hilo tv-anim-rise', null, b), i, card;
    this.hilo = [];
    for (i = 0; i < 2; i++) {
      card = TV.el('div', 'hilo-card', [flagImg(q.ids[i]), TV.el('div', 'hilo-name', G.country(q.ids[i]).name), TV.el('div', 'hilo-val', '?'),
        TV.el('div', 'hilo-key', i ? '▶ 2' : '◀ 1')], row);
      this.hilo.push(card);
      if (!i) { TV.el('div', 'hilo-vs', L('или', 'or'), row); }
    }
  };
  /* Clue by clue: the clues appear one by one (nextClue), the last one is the flag */
  Clue.prototype.showClues = function (q) {
    this.clueList = TV.el('div', 'clues', null, this.body);
    this.cluesShown = 0;
    this.nextClue();
  };
  Clue.prototype.nextClue = function () {
    var q = this.q, c, row;
    if (!q || q.kind !== 'clues' || this.cluesShown >= q.clues.length) { return false; }
    c = q.clues[this.cluesShown++];
    row = TV.el('div', 'clue-row tv-anim-rise', [TV.el('div', 'clue-row-n', String(this.cluesShown)), TV.el('div', 'clue-row-t', c.t)], this.clueList);
    if (c.flag) { row.appendChild(flagImg(c.flag, 'clue-row-flag')); } else { TV.el('div', 'clue-row-v', c.v, row); }
    return true;
  };
  Clue.prototype.allClues = function () { while (this.nextClue()) { /* all of them */ } };
  Clue.prototype.reveal = function (ok) {
    var q = this.q, c = q.iso ? G.country(q.iso) : null, a = this.answer, box, name, sub = '', inset, P = GeoPlaces, st = q.adm ? P.SETS[q.adm] : null, x, f, flag = null, i;
    TV.clear(a);
    name = c ? c.name : '';
    if (c) { flag = flagImg(q.iso); sub = c.capital && !c.unclear ? L('Столица — ', 'Capital: ') + c.capital + ' · ' + G.REGION_NAME[c.region] : G.REGION_NAME[c.region]; }
    switch (q.kind) {
      case 'terr':
        x = P.territory(q.id); flag = flagFile(x.flag); name = x.name;
        sub = x.owner ? L('Принадлежит: ', 'Part of: ') + G.country(x.owner).name : L('Город-государство', 'A city-state');
        break;
      case 'city': x = P.city(q.id); sub = x.name + (x.pop ? ' · ' + P.people(x.pop * 1000) + L(' жителей', ' people') : ''); break;
      case 'river': x = P.feature(q.id); sub = L('Течёт через: ', 'Flows through: ') + x.isos.map(function (i2) { return G.country(i2).name; }).join(', '); break;
      case 'nature': x = P.feature(q.id); if (x.isos.length > 1) { sub = x.isos.map(function (i2) { return G.country(i2).name; }).join(', '); } break;
      case 'cur': f = P.facts(q.iso); sub = L('Валюта — ', 'Currency: ') + P.curName(f.cur[0]); break;
      case 'curr': sub = L('Валюта — ', 'Currency: ') + P.curName(q.id); break;
      case 'lang': f = P.facts(q.iso); sub = (f.lang.length > 1 ? L('Официальные языки: ', 'Official languages: ') : L('Официальный язык — ', 'Official language: ')) + f.lang.slice(0, 3).map(P.langName).join(', '); break;
      case 'hilo':
        name = c.name;
        sub = L('Больше: ', 'Bigger: ') + c.name;
        for (i = 0; i < 2; i++) {
          this.hilo[i].querySelector('.hilo-val').textContent = q.metric === 'pop' ? P.people(q.values[i]) : P.area(q.values[i]);
          this.hilo[i].classList.add(i === q.correct ? 'is-win' : 'is-lose');
        }
        sub = q.metric === 'pop' ? L('Население · Natural Earth', 'Population · Natural Earth') : L('Площадь', 'Area');
        break;
      case 'clues': this.allClues(); break;
      default: break;
    }
    if (st) {
      var it = st.byId[q.kind === 'acity' ? P.city(q.id).adm : (q.kind === 'asight' ? P.get(q.id).adm : q.id)];
      name = it.title; flag = null;
      sub = it.cap ? (st.key === 'us' ? L('Столица — ', 'Capital: ') : L('Центр — ', 'Centre: ')) + it.cap : G.REGION_NAME[st.key === 'us' ? 'usa' : 'russia'];
      if (q.kind === 'acity') { sub = P.city(q.id).name + ' · ' + sub; }
    }
    if (flag) { a.appendChild(flag); }
    box = TV.el('div', '', null, a);
    TV.el('div', 'clue-answer-name', name, box);
    TV.el('div', 'clue-answer-sub', sub, box);
    a.className = 'clue-answer is-on' + (ok === null ? '' : (ok ? ' is-right' : ' is-wrong'));
    inset = this.body.querySelector('.clue-inset');
    if (inset) { inset.className = 'clue-inset is-off'; }
    inset = this.body.querySelector('.clue-region');
    if (inset) { inset.className = 'clue-region is-hidden'; }
  };

  function promptFor(q) { return GeoModes.prompt(q); }

  /* ================================================================ home */
  reg('home', {
    render: function (root) {
      Gfx.scene('home');
      var self = this, d = daily(), today = TV.dayNumber(), played = d.day === today;
      applyPending();
      var ui = TV.layout(root, { hints: [['◀ ▶ ▲ ▼', L('выбор', 'choose')], ['OK', L('открыть', 'open')], [L('Назад', 'Back'), L('выход', 'exit')]] });
      var home = TV.el('div', 'home', null, ui.body);
      TV.el('div', 'home-map', heroMap(), home);
      TV.el('div', 'home-fade', null, home);

      var intro = TV.el('div', 'home-intro', null, home);
      TV.el('div', 'tv-eyebrow', L('Атлас мира · 193 страны · ' + GeoPlaces.cities.length + ' ' + plural(GeoPlaces.cities.length, 'город', 'города', 'городов'), 'World atlas · 193 countries · ' + GeoPlaces.cities.length + ' cities'), intro);
      var h = TV.el('h1', 'tv-hero tv-mt-1', null, intro);
      h.appendChild(document.createTextNode(L('Гео', 'Geo')));
      TV.el('i', '', '.', h);
      TV.el('p', 'tv-lead tv-mt-2', L('Флаги, силуэты, столицы, булавки на карте, соседи и подсказки. Шесть режимов — с пультом или с телефонами.',
        'Flags, outlines, capitals, pins on the map, neighbours and clues. Six modes — with the remote or with phones.'), intro);

      var menu = TV.el('div', 'home-menu', null, home);
      var tiles = TV.el('div', 'home-tiles tv-stagger', null, menu);
      self.dailyTile = tile('daily', L('Игра дня', 'Daily game'), '', 'daily', !played);
      tiles.appendChild(self.dailyTile);
      self.paintDaily();
      tiles.appendChild(tile('free', L('Свободная игра', 'Free play'), L('Выбери режим, тему, регион и сложность', 'Pick a mode, topic, region and level'), 'free', played));
      self.partyTile = tile('phone', L('С телефонами', 'With phones'), L('Ищем хаб…', 'Looking for the hub…'), 'party');
      tiles.appendChild(self.partyTile);

      var side = TV.el('div', 'home-side', null, menu);
      side.appendChild(TV.button(L('Статистика', 'Statistics'), function () { TV.go('stats'); }, 'tv-btn--left', { id: 'stats' }));
      side.appendChild(TV.button(L('Как играть', 'How to play'), function () { TV.go('howto'); }, 'tv-btn--left', { id: 'howto' }));
      side.appendChild(TV.button(L('Настройки', 'Settings'), function () { TV.go('settings'); }, 'tv-btn--left', { id: 'settings' }));
      side.appendChild(langBtn('tv-btn--left'));

      self.paintHub();
      Hub.check(function () { if (TV.current() && TV.current().name === 'home') { self.paintHub(); } });
    },
    paintDaily: function () {
      var d = daily(), today = TV.dayNumber();
      this.dailyTile.querySelector('.tv-tile-sub').textContent = d.day === today ?
        L('Сегодня: ', 'Today: ') + pts(d.score) + ', ' + outOf(d.right, d.total) :
        L('Выпуск ' + (today + 1) + ' · десять вопросов, одинаковых у всех', 'No. ' + (today + 1) + ' · ten questions, the same for everyone');
    },
    onShow: function () {
      var self = this;
      /* coming back from a round: the screen is not rendered again, so refresh what may have changed */
      applyPending();
      if (self.dailyTile) { self.paintDaily(); }
      Hub.check(function () { if (self.partyTile && self.partyTile.parentNode) { self.paintHub(); } });
    },
    paintHub: function () {
      var t = this.partyTile, sub, saved = TV.store.get('party', null);
      if (!t) { return; }
      sub = t.querySelector('.tv-tile-sub');
      if (Hub.state === 'ok') {
        t.classList.remove('is-off');
        sub.textContent = saved && saved.code && saved.phase && saved.phase !== 'lobby' && saved.phase !== 'final' ?
          L('Есть незаконченная игра — можно продолжить', 'An unfinished game is waiting — carry on') : L('Каждый отвечает со своего телефона', 'Everyone answers on their own phone');
      } else if (Hub.state === 'off') {
        t.classList.add('is-off');
        sub.textContent = L('Недоступно: хаб в домашней сети не отвечает', 'Unavailable: the hub on the home network does not answer');
      } else {
        sub.textContent = L('Ищем хаб…', 'Looking for the hub…');
      }
    },
    actions: {
      daily: function () { TV.go('game', { mode: 'daily', type: 'mix', region: 'world', diff: 'medium' }); },
      free: function () { TV.go('setup'); },
      party: function () {
        var self = this;
        if (Hub.state === 'ok') { TV.go('party'); return; }
        TV.toast(L('Проверяем хаб…', 'Checking the hub…'), 1200);
        Hub.check(function (ok) {
          if (!TV.current() || TV.current().name !== 'home') { return; }
          self.paintHub();
          if (ok) { TV.go('party'); return; }
          TV.dialog({
            title: L('Хаб не отвечает', 'The hub does not answer'),
            text: L('Игре с телефонами нужен хаб — небольшой сервер в домашней сети. Сейчас по адресу ', 'Playing with phones needs the hub — a small server on the home network. Nobody answers at ') +
              Party.url().replace(/^https?:\/\//, '') + L(' никто не отвечает. Всё остальное работает и без него.', ' right now. Everything else works without it.'),
            buttons: [{ label: L('Понятно', 'OK'), primary: true }, { label: L('Проверить ещё раз', 'Check again'), onPick: function () { Hub.state = 'unknown'; self.actions.party.call(self); } }]
          });
        }, true);
      }
    }
  });

  /* the kit's language switch (BRIEF3); id "lang" keeps focus stable */
  function langBtn(cls) {
    var b = TV.langButton(cls);
    b.setAttribute('data-id', 'lang');
    return b;
  }

  function tile(mark, title, sub, action, autofocus) {
    var t = TV.el('div', 'tv-tile tv-anim-rise', [
      TV.el('div', 'type-ico', fromHtml(ICONS[mark])), TV.el('div', 'tv-tile-title', title), TV.el('div', 'tv-tile-sub', sub)
    ]);
    focusable(t, action);
    t.setAttribute('data-action', action);
    if (autofocus) { t.setAttribute('data-autofocus', ''); }
    return t;
  }

  /* the world behind the title: one light path, a graticule and a few gold pins */
  function heroMap() {
    var h = '<svg xmlns="' + SVGNS + '" viewBox="0 0 ' + GEO.w + ' ' + GEO.h + '" preserveAspectRatio="xMidYMid slice"><path class="hm-grid" d="', x, y, i, pins, c;
    for (x = 0; x <= GEO.w; x += 125) { h += 'M' + x + ',0V' + GEO.h; }
    for (y = 60; y <= GEO.h; y += 125) { h += 'M0,' + y + 'H' + GEO.w; }
    h += '"/><path class="hm-land" d="' + GEO.world + '"/>';
    pins = ['FR', 'BR', 'JP', 'KE', 'AU', 'CA', 'IN', 'KZ', 'EG', 'MX'];
    for (i = 0; i < pins.length; i++) {
      c = GEO.info[pins[i]].c;
      h += '<circle class="hm-halo" cx="' + c[0] + '" cy="' + c[1] + '" r="17"/><circle class="hm-pin" cx="' + c[0] + '" cy="' + c[1] + '" r="6.500"/>';
    }
    return fromHtml(h + '</svg>');
  }

  /* ================================================================ setup (free play) */
  var M = GeoModes;
  var TYPE_SUB = EN ? { mix: 'A bit of everything', flag: 'Country by its flag', shape: 'Country by its outline', capital: 'Capitals both ways', map: 'Country by its place on the map',
    places: 'Cities, sights, nature', money: 'A country’s currency and language', all: 'Cities, sights, nature', capitals: 'Only capitals', cities: 'Big and famous cities',
    sights: 'Famous places', nature: 'Mountains, lakes, deserts', pop: 'Who has more people', area: 'Who has more land' } :
    { mix: 'Всё понемногу', flag: 'Страна по флагу', shape: 'Страна по очертаниям', capital: 'Столицы в обе стороны', map: 'Страна по месту на карте',
    places: 'Города, места, природа', money: 'Валюта и язык страны', all: 'Города, места, природа', capitals: 'Только столицы', cities: 'Большие и известные города',
    sights: 'Знаменитые места', nature: 'Горы, озёра, пустыни', pop: 'У кого больше жителей', area: 'У кого больше земли' };
  var ADM_SUB = EN ? { mix: 'Regions, centres, the map', shape: 'By the outline', capital: 'Centres both ways', map: 'By the place on the map', places: 'Cities and sights → region',
    all: 'Cities, sights, nature', cities: 'Cities and centres', sights: 'Famous places', nature: 'Mountains, lakes' } :
    { mix: 'Регионы, центры, карта', shape: 'По очертаниям', capital: 'Центры в обе стороны', map: 'По месту на карте', places: 'Города и места → регион',
    all: 'Города, места, природа', cities: 'Города и центры', sights: 'Знаменитые места', nature: 'Горы, озёра' };
  var US_SUB = EN ? { mix: 'States, capitals, the map', shape: 'By the outline', capital: 'State capitals both ways', map: 'By the place on the map', places: 'Cities and sights → state' } :
    { mix: 'Штаты, столицы, карта', shape: 'По очертаниям', capital: 'Столицы штатов', map: 'По месту на карте', places: 'Города и места → штат' };
  var DIFF_TEXT = EN ? {
    easy: 'Easy: the best-known places, wrong answers look nothing alike. Points ×1.',
    medium: 'Medium: more places, wrong answers from the same part of the world. Points ×1.5.',
    hard: 'Hard: everything, neighbours and look-alikes as answers. Points ×2.'
  } : {
    easy: 'Легко: самые известные места, неверные ответы совсем не похожи. Очки ×1.',
    medium: 'Средне: больше мест, неверные ответы из той же части света. Очки ×1,5.',
    hard: 'Сложно: всё подряд, в ответах соседи и похожие. Очки ×2.'
  };
  /* the topic of a mode, remembered per mode */
  function modeType(mode) {
    var t = (settings.types || {})[mode], list = M.typesOf(mode);
    return list.indexOf(t) >= 0 ? t : list[0];
  }
  function modeRegion(mode) {
    return M.regionsOf(mode).indexOf(settings.region) >= 0 ? settings.region : 'world';
  }
  function recordKey(mode, type) { return !mode || mode === 'quiz' ? type : mode + ':' + type; }
  function typeSub(mode, type, region) {
    if (region === 'usa' && US_SUB[type] && mode !== 'pin') { return US_SUB[type]; }
    if (G.ADM_REGIONS[region] && ADM_SUB[type]) { return ADM_SUB[type]; }
    if (mode === 'clues') { return M.MODE_SUB.clues; }
    if (mode === 'nb') { return M.MODE_SUB.nb; }
    return TYPE_SUB[type] || '';
  }
  function typeIcon(mode, type) {
    if (mode === 'clues' || mode === 'nb') { return mode; }
    if (mode === 'hilo' && type === 'mix') { return 'hilo'; }
    return ICONS[type] ? type : 'mix';
  }
  reg('setup', {
    render: function (root) {
      var self = this;
      Gfx.scene('menus');
      if (M.MODES.indexOf(settings.mode) < 0) { settings.mode = 'quiz'; }
      var ui = TV.layout(root, { sub: L('Свободная игра', 'Free play'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'choose')], ['OK', L('играть или отметить', 'play or select')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      self.rec = records();
      var mrow = chipRow(ui.body, L('Режим', 'Mode'), M.MODES, M.MODE_NAME, settings.mode, 'mode', function (v) {
        settings.mode = v; saveSettings(); self.build(); self.paint();
      });
      mrow.className = 'setup-row setup-row--modes';
      self.eyebrow = TV.el('div', 'tv-eyebrow setup-eyebrow', '', ui.body);
      self.types = TV.el('div', 'setup-types', null, ui.body);
      self.types.setAttribute('data-wrap', 'x');
      self.regionBox = TV.el('div', '', null, ui.body);
      self.diffRow = chipRow(ui.body, L('Сложность', 'Difficulty'), G.DIFFS, G.DIFF_NAME, settings.diff, 'diff', function (v) { settings.diff = v; saveSettings(); self.paint(); });
      var foot = TV.el('div', 'setup-foot', null, ui.body);
      self.note = TV.el('div', 'setup-rules', '', foot);
      self.build(true);
      self.paint();
    },
    /* the topic tiles and the regions of the current mode */
    build: function (first) {
      var self = this, mode = settings.mode, list = M.typesOf(mode), i, t, type, cur = modeType(mode), region = modeRegion(mode);
      TV.clear(self.types);
      self.tiles = {};
      self.types.className = 'setup-types setup-types--' + list.length;
      for (i = 0; i < list.length; i++) {
        type = list[i];
        t = TV.el('div', 'tv-tile', [
          TV.el('div', 'type-ico', fromHtml(ICONS[typeIcon(mode, type)])), TV.el('div', 'tv-tile-title', list.length === 1 ? L('Играть', 'Play') : M.typeName(mode, type)), TV.el('div', 'tv-tile-sub', '')
        ], self.types);
        focusable(t, 'type-' + type);
        t.setAttribute('data-action', 'play'); t.setAttribute('data-value', type);
        if (type === cur && first) { t.setAttribute('data-autofocus', ''); }
        self.tiles[type] = t;
      }
      TV.clear(self.regionBox);
      self.regionRow = chipRow(self.regionBox, L('Регион', 'Region'), M.regionsOf(mode), G.REGION_NAME, region, 'region', function (v) { settings.region = v; saveSettings(); self.paint(); });
      self.eyebrow.textContent = list.length > 1 ? L('Тема · OK — начать игру', 'Topic · OK starts the game') : L('OK — начать игру', 'OK starts the game');
    },
    paint: function () {
      var i, type, n, sub, mode = settings.mode, region = modeRegion(mode), list = M.typesOf(mode), ok, key;
      for (i = 0; i < list.length; i++) {
        type = list[i];
        ok = M.typeOk(mode, type, region);
        n = ok ? (mode === 'quiz' ? G.poolSize(type, region) : M.poolCount(mode, type, region, 'hard')) : 0;
        sub = typeSub(mode, type, region);
        key = recordKey(mode, type);
        if (!ok) { sub = G.ADM_REGIONS[region] ? L('Не для этого региона', 'Not for this region') : ''; }
        else if (n < ROUND && mode !== 'blitz') { sub = L('В этом регионе ' + n + ' — раунд короче', 'Only ' + n + ' here — a shorter round'); }
        else if (this.rec[key]) { sub = L('Рекорд: ', 'Record: ') + fmt(this.rec[key]); }
        this.tiles[type].querySelector('.tv-tile-sub').textContent = sub;
        this.tiles[type].classList[ok ? 'remove' : 'add']('is-off');
        if (ok) { this.tiles[type].removeAttribute('data-disabled'); } else { this.tiles[type].setAttribute('data-disabled', ''); }
      }
      TV.clear(this.note);
      TV.el('b', '', M.MODE_NAME[mode] + (/[?!]$/.test(M.MODE_NAME[mode]) ? ' ' : '. '), this.note);
      this.note.appendChild(document.createTextNode(M.RULES[mode] + ' '));
      TV.el('span', 'setup-diff', DIFF_TEXT[settings.diff], this.note);
    },
    actions: {
      play: function (el, type) {
        var mode = settings.mode, region = modeRegion(mode);
        if (!M.typeOk(mode, type, region)) { return; }
        if (!settings.types) { settings.types = {}; }
        settings.types[mode] = type;
        if (mode === 'quiz') { settings.type = type; }
        saveSettings();
        startMode({ mode: mode, type: type, region: region, diff: settings.diff }, false);
      }
    }
  });
  /* opens the screen that plays a mode */
  function startMode(p, replace) {
    var scr = p.mode === 'pin' ? 'pin' : (p.mode === 'nb' ? 'nb' : 'game');
    var params = { mode: p.mode === 'quiz' ? 'free' : p.mode, type: p.type, region: p.region, diff: p.diff };
    if (replace) { TV.replace(scr, params); } else { TV.go(scr, params); }
  }

  /* a labelled row of single-choice chips */
  function chipRow(parent, label, values, names, current, idPrefix, onPick) {
    var row = TV.el('div', 'setup-row', null, parent), chips, i, chip;
    TV.el('div', 'tv-eyebrow', label, row);
    chips = TV.el('div', 'tv-chips', null, row);
    chips.setAttribute('data-wrap', 'x');
    function pick(c) {
      for (var k = 0; k < chips.children.length; k++) { chips.children[k].classList.remove('is-selected'); }
      c.classList.add('is-selected');
      onPick(c.getAttribute('data-value'));
    }
    for (i = 0; i < values.length; i++) {
      chip = TV.el('div', 'tv-chip' + (values[i] === current ? ' is-selected' : ''), names[values[i]], chips);
      focusable(chip, idPrefix + '-' + values[i]);
      chip.setAttribute('data-value', values[i]);
      chip.addEventListener('click', (function (c) { return function () { pick(c); }; })(chip));
    }
    return row;
  }

  /* ================================================================ the round */
  /* the history bucket of a mode in this language and region (no-repeat memory, GeoHistory) */
  function histName(mode, region) { return GeoHistory.name(TV.lang, mode, region); }
  function subTitle(p) {
    if (p.mode === 'daily') { return L('Игра дня № ', 'Daily game No. ') + (TV.dayNumber() + 1); }
    var mode = p.mode === 'free' ? 'quiz' : p.mode, list = M.typesOf(mode), parts = [];
    if (mode !== 'quiz') { parts.push(M.MODE_NAME[mode]); }
    if (list.length > 1) { parts.push(M.typeName(mode, p.type)); }
    if (p.region !== 'world' || parts.length < 2) { parts.push(G.REGION_NAME[p.region]); }
    parts.push(G.DIFF_NAME[p.diff]);
    return parts.join(' · ');
  }
  var CLUE_MS = 5000;                 /* Clue by clue: a new clue every 5 s */
  var BLITZ_FLASH = [380, 950];       /* Blitz: the flash after a right / wrong answer */

  /* ================================================================ the round (quiz, daily game, higher or lower, clue by clue, blitz) */
  reg('game', {
    render: function (root, params) {
      var self = this, isDaily = params.mode === 'daily', st, kind = params.mode, mode = kind === 'free' || isDaily ? 'quiz' : kind;
      applyPending();
      st = self.st = {
        p: params, mode: mode, i: 0, score: 0, right: 0, results: [], streak: 0, bestStreak: 0, locked: false, timer: null, nextT: null,
        seconds: isDaily ? DAILY_SECONDS : (mode === 'clues' ? CLUE_MS * G.DIFF_MULT.easy * 6 / 1000 : (mode === 'blitz' ? 0 : settings.timer)), lockedAt: 0, done: false,
        live: false, shownAt: 0, liveAt: 0, token: 0, startOnResume: false, log: [], hist: isDaily ? null : histName(mode, params.region)
      };
      self.root = root;
      var ropts = {
        mode: mode, type: params.type, region: params.region, diff: params.diff, count: mode === 'blitz' ? 60 : ROUND, daily: isDaily,
        rng: isDaily ? TV.rng('geo-daily-' + TV.dayNumber()) : Math.random, weak: isDaily ? null : weak(), hist: st.hist
      };
      st.ropts = ropts;
      st.qs = M.round(ropts);
      var ui = TV.layout(root, { sub: subTitle(params), hints: self.hintList() });
      self.steps = TV.el('div', 'tv-steps', null, ui.right);
      self.scoreChip = TV.el('div', 'tv-chip tv-chip--accent', [L('Очки', 'Score'), TV.el('b', '', '0')], ui.right);
      if (mode === 'blitz') { self.steps.classList.add('is-hidden'); }

      var q = TV.el('div', 'q q--' + mode, null, ui.body);
      var left = TV.el('div', 'q-left', null, q);
      self.clue = new Clue(left, false);
      var right = TV.el('div', 'q-right', null, q);
      var top = TV.el('div', 'q-top', null, right);
      self.eyebrow = TV.el('div', 'tv-eyebrow', '', top);
      self.num = TV.el('div', 'tv-num', '', top);
      self.prompt = TV.el('div', 'q-prompt', '', right);
      self.bar = TV.el('div', 'tv-progress q-bar', [TV.el('div', 'tv-progress-bar')], right);
      self.opts = TV.el('div', 'q-opts', null, right);
      self.opts.setAttribute('data-wrap', 'y');
      if (!st.seconds && mode !== 'blitz') { self.bar.classList.add('is-hidden'); }
      Gfx.scene(mode === 'blitz' ? 'blitz' : 'question');
      if (!st.qs.length) { TV.after(10, function () { TV.back(); }); return; }
      if (mode === 'blitz') { self.startBlitz(); }
      self.ask();
    },
    hintList: function () {
      var m = this.st ? this.st.mode : 'quiz';
      if (m === 'hilo') { return [['◀ ▶', L('выбор', 'choose')], ['1 / 2', L('ответить', 'answer')], [L('Назад', 'Back'), L('прервать', 'quit')]]; }
      if (m === 'clues') { return [['▲ ▼', L('выбор', 'choose')], ['OK', L('ответить', 'answer')], ['▶', L('ещё подсказка', 'next clue')], [L('Назад', 'Back'), L('прервать', 'quit')]]; }
      return [['▲ ▼', L('выбор', 'choose')], ['OK', L('ответить', 'answer')], ['1–4', L('быстрый ответ', 'quick answer')], [L('Назад', 'Back'), L('прервать', 'quit')]];
    },
    /* Blitz: one clock for the whole round */
    startBlitz: function () {
      var self = this, st = self.st;
      st.blitzLeft = M.BLITZ_SECONDS;
      self.num.textContent = String(M.BLITZ_SECONDS);
      self.bar.style.setProperty('--p', '1');
      st.blitz = TV.countdown(M.BLITZ_SECONDS, function (left) {
        self.num.textContent = String(left);
        self.bar.style.setProperty('--p', String(Math.max(0, (left - 1) / M.BLITZ_SECONDS)));
        if (left <= 10) { self.num.classList.add('is-urgent'); self.bar.classList.add('is-urgent'); if (left > 0 && left <= 5) { TV.sfx('tick'); } }
      }, function () { self.endBlitz(); });
    },
    endBlitz: function () {
      var st = this.st;
      if (st.done) { return; }
      if (st.nextT) { st.nextT.stop(); st.nextT = null; }
      st.locked = true;
      this.complete();
    },

    ask: function () {
      var self = this, st = self.st, q = st.qs[st.i], i, t, token, nq, n;
      st.locked = false; st.live = false; st.startOnResume = false; st.shownAt = Date.now();
      token = st.token = st.token + 1;
      if (st.clueT) { st.clueT.stop(); st.clueT = null; }
      self.eyebrow.textContent = st.mode === 'blitz' ? L('Вопрос ', 'Question ') + (st.i + 1) + ' · ' + L('верно ', 'right ') + st.right : L('Вопрос ', 'Question ') + outOf(st.i + 1, st.qs.length);
      self.prompt.textContent = promptFor(q);
      self.clue.show(q, st.mode === 'blitz' ? 0 : st.i + 1, st.qs.length);
      self.drawSteps();
      TV.clear(self.opts);
      n = q.options.length;
      self.opts.className = 'q-opts q-opts--' + n;
      for (i = 0; i < n; i++) {
        t = TV.el('div', 'tv-tile tv-tile--row' + (q.options[i].length > 19 ? ' is-long' : ''), [
          TV.el('div', 'tv-tile-mark', q.kind === 'hilo' ? (i ? '▶' : '◀') : String(i + 1)), TV.el('div', 'tv-tile-title', q.options[i])
        ], self.opts);
        focusable(t, 'opt-' + i);
        t.setAttribute('data-silent', '');
        t.setAttribute('data-action', 'answer');
        t.setAttribute('data-value', String(i));
      }
      TV.focus(self.opts.firstChild, true);
      TV.hints(self.hintList(), self.root);
      if (st.mode !== 'blitz') { self.num.classList.remove('is-urgent'); self.bar.classList.remove('is-urgent'); }
      if (st.timer) { st.timer.stop(); st.timer = null; }
      if (st.seconds) {
        /* jump the bar back to full without animating; it starts to run with the clock */
        self.bar.classList.add('is-reset');
        self.bar.style.setProperty('--p', '1');
        void self.bar.offsetWidth;
        self.bar.classList.remove('is-reset');
        self.num.textContent = String(st.seconds);
      } else if (st.mode !== 'blitz') {
        self.num.textContent = '';
      }
      /* the flag of this country is shown at the reveal, the next clue may be a flag: fetch them now */
      if (q.iso) { preloadFlag(q.iso); }
      nq = st.qs[st.i + 1];
      if (nq && nq.iso) { preloadFlag(nq.iso); }
      if (st.hist && q.hk) { GeoHistory.mark(st.hist, q.hk); }
      whenPainted(self.clue.body, function () { if (st.token === token) { self.startClock(); } });
    },

    /* the picture is on screen: answers are accepted and the clock runs */
    startClock: function () {
      var self = this, st = self.st, imgs, i, n = 0;
      if (st.live || st.locked || st.done) { return; }
      if (TV.dialogOpen()) { st.startOnResume = true; return; }      /* Back was pressed while the picture loaded */
      st.live = true; st.liveAt = Date.now();
      imgs = self.clue.body.getElementsByTagName('img');
      for (i = 0; i < imgs.length; i++) { if (!imgs[i].complete) { n++; } }
      st.log.push({ i: st.i, shownAt: st.shownAt, liveAt: st.liveAt, pending: n });
      if (st.mode === 'clues') { st.clueT = TV.every(CLUE_MS, function () { if (!st.locked && !TV.dialogOpen()) { self.clue.nextClue(); } }); }
      if (st.seconds) {
        st.timer = TV.countdown(st.seconds, function (left) {
          self.num.textContent = String(left);
          self.bar.style.setProperty('--p', String(Math.max(0, (left - 1) / st.seconds)));
          if (left <= 5) {
            self.num.classList.add('is-urgent'); self.bar.classList.add('is-urgent');
            if (left > 0) { TV.sfx('tick'); }
          }
        }, function () { self.finish(-1); });
      }
    },
    canAnswer: function () {
      var st = this.st;
      return st.live && !st.locked && !st.done && Date.now() - st.shownAt >= ANSWER_GUARD_MS;
    },

    drawSteps: function () {
      var st = this.st, i, cls;
      if (st.mode === 'blitz') { return; }
      TV.clear(this.steps);
      for (i = 0; i < st.qs.length; i++) {
        cls = 'tv-step';
        if (i < st.results.length) { cls += st.results[i].ok ? ' is-good' : ' is-bad'; }
        else if (i === st.i) { cls += ' is-now'; }
        TV.el('div', cls, null, this.steps);
      }
    },

    actions: { answer: function (el, value) { if (this.canAnswer()) { this.finish(Number(value)); } } },

    onKey: function (key) {
      var self = this, st = self.st, d = TV.digit(key), q = st.qs[st.i], n = q ? q.options.length : 4;
      if (key === TV.KEY.BACK) { self.askQuit(); return true; }
      if (st.locked) {
        /* OK during the reveal = «дальше» at once (but not the answering press bouncing) */
        if (key === TV.KEY.OK && Date.now() - st.lockedAt >= SKIP_GUARD_MS && st.mode !== 'blitz') { self.next(); }
        return true;
      }
      if (q && q.kind === 'hilo' && (key === TV.KEY.LEFT || key === TV.KEY.RIGHT)) {
        if (self.canAnswer()) { TV.focus(self.opts.children[key === TV.KEY.LEFT ? 0 : 1], true); self.finish(key === TV.KEY.LEFT ? 0 : 1); }
        return true;
      }
      if (q && q.kind === 'clues' && key === TV.KEY.RIGHT) {
        if (st.live && !st.locked && self.clue.nextClue() && st.clueT) { st.clueT.stop(); st.clueT = TV.every(CLUE_MS, function () { if (!st.locked && !TV.dialogOpen()) { self.clue.nextClue(); } }); }
        return true;
      }
      if ((key === TV.KEY.OK || (d >= 1 && d <= n)) && !self.canAnswer()) {
        return true;                       /* the picture is not up yet, or OK is still being mashed from the last question */
      }
      if (d >= 1 && d <= n && self.opts.children[d - 1]) {
        TV.focus(self.opts.children[d - 1], true);
        self.finish(d - 1);
        return true;
      }
      return false;
    },

    askQuit: function () {
      var self = this, st = self.st, wasReveal = st.locked;
      if (st.done) { return; }
      if (st.timer) { st.timer.pause(); }
      if (st.blitz) { st.blitz.pause(); }
      if (st.nextT) { st.nextT.stop(); st.nextT = null; }
      function resume() {
        if (st.blitz) { st.blitz.resume(); }
        if (wasReveal) { if (flashMs(true) || st.mode === 'blitz') { self.next(); } }         /* «По кнопке OK»: stay on the answer */
        else if (st.timer) { st.timer.resume(); }
        else if (st.startOnResume) { st.startOnResume = false; self.startClock(); }
      }
      TV.dialog({
        title: L('Прервать игру?', 'Quit the game?'),
        text: st.p.mode === 'daily' ? L('Игру дня можно начать заново: результат записывается, только когда доиграешь до конца.', 'You can start the daily game again: the result is saved only when you play to the end.') :
          L('Набранные очки не сохранятся.', 'The points you have scored will not be saved.'),
        buttons: [{ label: L('Играть дальше', 'Keep playing'), primary: true, onPick: resume }, { label: L('Выйти', 'Quit'), onPick: function () { st.done = true; TV.back(); } }],
        onClose: resume
      });
    },

    finish: function (choice) {
      var self = this, st = self.st, q = st.qs[st.i], ok, frac, gained, tiles, i, ms, last, diff = st.p.mode === 'daily' ? 'easy' : st.p.diff;
      if (st.locked || st.done || !st.live) { return; }
      st.locked = true; st.lockedAt = Date.now();
      frac = st.timer ? st.timer.left() / st.seconds : 0.5;
      if (st.timer) { st.timer.stop(); st.timer = null; }
      if (st.clueT) { st.clueT.stop(); st.clueT = null; }
      ok = choice === q.correct;
      if (ok) { st.streak++; } else { st.streak = 0; }
      if (st.mode === 'clues') { gained = M.cluePoints(ok, self.clue.cluesShown, diff); }
      else if (st.mode === 'blitz') { gained = M.blitzPoints(ok, st.streak); }
      else { gained = G.points(ok, frac, diff); }
      tiles = self.opts.children;
      for (i = 0; i < tiles.length; i++) {
        if (i === q.correct) { tiles[i].classList.add('is-good'); }
        else if (i === choice) { tiles[i].classList.add('is-bad'); if (Gfx.at('low')) { tiles[i].classList.add('tv-anim-shake'); } }
        else { tiles[i].classList.add('is-dim'); }
      }
      st.results.push({ iso: q.iso, kind: q.kind, ok: ok, pts: gained, id: q.id || null, adm: q.adm || null, flag: q.kind === 'terr' ? GeoPlaces.territory(q.id).flag : null });
      if (ok) { st.right++; st.score += gained; if (st.streak > st.bestStreak) { st.bestStreak = st.streak; } }
      self.scoreChip.querySelector('b').textContent = fmt(st.score);
      self.drawSteps();
      self.clue.reveal(ok);
      self.prompt.textContent = ok ? L('Верно! +', 'Right! +') + gained : (choice < 0 ? L('Время вышло', 'Time is up') : L('Неверно', 'Wrong'));
      TV.sfx(ok ? 'good' : 'bad');
      if (st.mode === 'blitz') {
        if (st.i >= st.qs.length - 1) { self.moreBlitz(); }
        st.nextT = TV.after(BLITZ_FLASH[ok ? 0 : 1], function () { self.next(); });
        return;
      }
      last = st.i >= st.qs.length - 1;
      ms = flashMs(ok);
      if (st.mode === 'hilo' || st.mode === 'clues') { ms = ms ? Math.max(ms, ok ? 1200 : 1800) : 0; }        /* the numbers / the clues need a moment */
      TV.hints([['OK', last ? L('итоги', 'results') : L('следующий вопрос', 'next question')], [L('Назад', 'Back'), L('прервать', 'quit')]], self.root);
      if (ms) { st.nextT = TV.after(ms, function () { self.next(); }); }
      else { TV.el('span', 'q-prompt-next', last ? L('OK — итоги', 'OK — results') : L('OK — следующий вопрос', 'OK — next question'), self.prompt); }
    },
    /* Blitz: the batch ran out — another one (the history has moved on, so these are new questions) */
    moreBlitz: function () {
      var st = this.st, more = M.round(st.ropts), i;
      if (!more.length) { st.ropts.hist = null; more = M.round(st.ropts); }
      for (i = 0; i < more.length; i++) { st.qs.push(more[i]); }
    },

    next: function () {
      var self = this, st = self.st;
      if (st.done || !st.locked) { return; }
      if (st.nextT) { st.nextT.stop(); st.nextT = null; }
      st.i++;
      if (st.i < st.qs.length) { self.ask(); return; }
      self.complete();
    },
    complete: function () {
      var st = this.st, out, p;
      if (st.done) { return; }
      st.done = true;
      if (st.blitz) { st.blitz.stop(); }
      p = { mode: st.p.mode, type: st.p.type, region: st.p.region, diff: st.p.diff, score: st.score, right: st.right,
        results: st.results, bestStreak: st.bestStreak };
      out = commitRound(p);
      p.out = out;
      TV.replace('result', p);
    }
  });

  /* ================================================================ result */
  function verdict(right, total) {
    var f = total ? right / total : 0;
    if (f === 1) { return L('Безупречно. Можно вести уроки географии.', 'Flawless. You could teach geography.'); }
    if (f >= 0.8) { return L('Отличный результат!', 'Great result!'); }
    if (f >= 0.5) { return L('Неплохо — есть куда расти.', 'Not bad — room to grow.'); }
    if (f > 0) { return L('Атлас ещё пригодится. Попробуем ещё раз?', 'Keep the atlas handy. Another go?'); }
    return L('Бывает. Зато дальше — только лучше.', 'It happens. Only up from here.');
  }
  reg('result', {
    render: function (root, p) {
      var out = p.out, total = p.results.length, isDaily = p.mode === 'daily', i, cell, miss = [], line;
      var ui = TV.layout(root, {
        sub: subTitle(p),
        hints: [['◀ ▶', L('выбор', 'choose')], ['OK', L('открыть', 'open')], [L('Назад', 'Back'), L('меню', 'menu')]]
      });
      Gfx.scene('menus');
      var res = TV.el('div', 'res tv-result', null, ui.body);
      TV.el('div', 'tv-eyebrow', out.isRecord ? L('Новый рекорд!', 'New record!') : (isDaily && !out.counted ? L('Тренировка · результат дня уже записан', 'Practice · today’s result is already saved') : L('Раунд окончен', 'Round over')), res);
      var score = TV.el('div', 'tv-result-score tv-anim-pop', fmt(p.score), res);
      TV.el('small', '', ' ' + plural(p.score, 'очко', 'очка', 'очков', 'point', 'points'), score);
      TV.el('div', 'tv-result-note', verdict(p.right, total), res);

      var strip = TV.el('div', 'res-strip tv-stagger', null, res), from = Math.max(0, p.results.length - 12);
      for (i = from; i < p.results.length; i++) {
        cell = TV.el('div', 'res-cell tv-anim-rise' + (p.results[i].ok ? ' is-ok' : ''), [resPic(p.results[i]), TV.el('b', '', p.results[i].ok ? '✓' : '✕')], strip);
      }
      for (i = 0; i < p.results.length; i++) { if (!p.results[i].ok && resName(p.results[i])) { miss.push(resName(p.results[i])); } }
      line = TV.el('div', 'res-miss', null, res);
      if (miss.length) {
        line.appendChild(document.createTextNode(L('Стоит повторить: ', 'Worth another look: ')));
        TV.el('b', '', miss.slice(0, 6).join(', ') + (miss.length > 6 ? L(' и ещё ', ' and ') + (miss.length - 6) + L('', ' more') : ''), line);
      } else if (total) {
        line.textContent = L('Ни одной ошибки.', 'Not a single mistake.');
      }

      var stats = TV.el('div', 'tv-stats', null, res);
      stats.appendChild(stat(outOf(p.right, total), L('верных ответов', 'right answers')));
      stats.appendChild(stat(String(p.bestStreak), L('лучшая серия', 'best streak')));
      stats.appendChild(stat(fmt(out.record), isDaily ? L('рекорд игры дня', 'daily record') : L('рекорд темы', 'topic record')));
      if (isDaily) { stats.appendChild(stat(String(out.dailyStreak), plural(out.dailyStreak, 'день подряд', 'дня подряд', 'дней подряд', 'day in a row', 'days in a row'))); }

      var row = TV.el('div', 'tv-row tv-row--center tv-mt-2', null, res);
      if (isDaily) {
        row.appendChild(TV.button(L('Свободная игра', 'Free play'), function () { TV.replace('setup'); }, 'tv-btn--primary', { autofocus: true, id: 'again' }));
      } else {
        row.appendChild(TV.button(L('Ещё раз', 'Play again'), function () { startMode({ mode: p.mode === 'free' ? 'quiz' : p.mode, type: p.type, region: p.region, diff: p.diff }, true); }, 'tv-btn--primary', { autofocus: true, id: 'again' }));
      }
      row.appendChild(TV.button(L('В меню', 'Menu'), function () { TV.home(); }, '', { id: 'menu' }));
      TV.sfx(total && p.right / total >= 0.5 ? 'win' : 'bad');
    }
  });
  /* the little picture of one answer in the result strip: the flag, or the region's name */
  function resPic(r) {
    if (r.flag) { return flagFile(r.flag); }
    if (r.iso && G.country(r.iso)) { return flagImg(r.iso); }
    var a = r.adm && r.id ? GeoPlaces.SETS[r.adm] : null, it = a ? a.byId[r.kind === 'acity' ? GeoPlaces.city(r.id).adm : (r.kind === 'asight' ? GeoPlaces.get(r.id).adm : r.id)] : null;
    return TV.el('span', 'res-abbr', it ? it.title.slice(0, 3) : '?');
  }
  function resName(r) {
    if (r.kind === 'pin') { return r.name || ''; }
    if (r.kind === 'terr') { return GeoPlaces.territory(r.id).name; }
    if (r.adm) {
      var a = GeoPlaces.SETS[r.adm], id = r.kind === 'acity' ? GeoPlaces.city(r.id).adm : (r.kind === 'asight' ? GeoPlaces.get(r.id).adm : r.id);
      return a.byId[id] ? a.byId[id].title : '';
    }
    return r.iso && G.country(r.iso) ? G.country(r.iso).name : '';
  }
  function stat(value, label) {
    return TV.el('div', 'tv-stat', [TV.el('div', 'tv-stat-value', value), TV.el('div', 'tv-stat-label', label)]);
  }

  /* ================================================================ how to play */
  reg('howto', {
    render: function (root) {
      var ui = TV.layout(root, { sub: L('Как играть', 'How to play'), hints: [['OK', L('понятно', 'got it')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var how = TV.el('div', 'how how--modes', null, ui.body);
      /* one card per mode, with its own rules (1.2.0) */
      var SHORT = EN ? {
        quiz: 'Flags, outlines, capitals, the map, cities, sights, currencies, languages — four answers each.',
        pin: 'A place is named: move the cross with the arrows and drop the pin. The closer, the more points.',
        hilo: 'Two countries: which has more people or more land? ◀ or ▶.',
        clues: 'A clue every five seconds. The earlier you answer, the more points.',
        nb: 'Mark all the land neighbours of a country among seven names, then «Done».',
        blitz: 'One minute, as many answers as you can. Streaks give a bonus.'
      } : {
        quiz: 'Флаги, силуэты, столицы, карта, города, места, валюты, языки — по четыре ответа.',
        pin: 'Названо место: двигай крестик стрелками и ставь булавку. Чем ближе, тем больше очков.',
        hilo: 'Две страны: где больше жителей или площадь? ◀ или ▶.',
        clues: 'Подсказка каждые пять секунд. Чем раньше ответишь, тем больше очков.',
        nb: 'Отметь среди семи названий всех соседей страны по суше и нажми «Готово».',
        blitz: 'Одна минута, сколько успеешь. За серию верных ответов — бонус.'
      };
      M.MODES.forEach(function (mode) {
        var c = TV.el('div', 'how-card tv-anim-rise', null, how);
        TV.el('div', 'how-ico type-ico', fromHtml(ICONS[mode === 'pin' ? 'all' : mode]), c);
        TV.el('div', 'how-text', [TV.el('b', '', M.MODE_NAME[mode]), TV.el('span', '', SHORT[mode])], c);
      });
      var rules = TV.el('div', 'how-rules', null, ui.body);
      TV.el('div', 'how-rule', { html: L('<b>Четыре ответа.</b> Выбери стрелками и нажми <i>OK</i> — или сразу цифру <i>1–4</i> на пульте.',
        '<b>Four answers.</b> Pick one with the arrows and press <i>OK</i> — or press <i>1–4</i> on the remote.') }, rules);
      TV.el('div', 'how-rule', { html: L('<b>Очки за скорость.</b> Верный ответ — 100 очков и до 50 сверху, если ответить быстро. На «Сложно» всё умножается на два.',
        '<b>Speed scores.</b> A right answer is worth 100 points, plus up to 50 for a quick one. On “Hard” everything counts double.') }, rules);
      TV.el('div', 'how-rule', { html: L('<b>Слабые места и без повторов.</b> Страны, в которых ты ошибаешься, приходят чаще, а остальные вопросы не повторяются, пока не пройдёшь все.',
        '<b>Weak spots, no repeats.</b> Countries you get wrong come back more often; other questions do not repeat until you have seen them all.') }, rules);
      var row = TV.el('div', 'tv-row tv-mt-3', null, ui.body);
      row.appendChild(TV.button(L('Понятно', 'Got it'), function () { TV.back(); }, 'tv-btn--primary', { autofocus: true, id: 'ok' }));
    }
  });

  /* ================================================================ statistics */
  reg('stats', {
    render: function (root) {
      var s = stats(), r = records(), w = weak(), d = daily(), list = [], k, i, c, box, row;
      var ui = TV.layout(root, { sub: L('Статистика', 'Statistics'), hints: [['OK', L('назад', 'back')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var cols = TV.el('div', 'cols', null, ui.body);
      var a = TV.el('div', 'col', null, cols), b = TV.el('div', 'col', null, cols);
      TV.el('div', 'tv-eyebrow', L('Рекорды', 'Records'), a);
      function rec(label, value, note) {
        row = TV.el('div', 'rec-row', [TV.el('span', '', label)], a);
        var v = TV.el('b', '', value, row);
        if (note) { TV.el('small', '', note, v); }
      }
      rec(L('Игра дня', 'Daily game'), d.best ? fmt(d.best) : '—', d.streak && d.day >= TV.dayNumber() - 1 ? d.streak + ' ' + plural(d.streak, 'день подряд', 'дня подряд', 'дней подряд', 'day in a row', 'days in a row') : '');
      /* the best record of every mode (quiz: of every topic) */
      M.MODES.forEach(function (mode) {
        var best = 0, bestType = '', k2;
        for (k2 in r) {
          if (!Object.prototype.hasOwnProperty.call(r, k2) || k2 === 'daily') { continue; }
          var m2 = k2.indexOf(':') > 0 ? k2.split(':')[0] : 'quiz', t2 = k2.indexOf(':') > 0 ? k2.split(':')[1] : k2;
          if (m2 === mode && r[k2] > best) { best = r[k2]; bestType = t2; }
        }
        rec(M.MODE_NAME[mode], best ? fmt(best) : '—', best && M.typesOf(mode).length > 1 ? M.typeName(mode, bestType) : '');
      });
      rec(L('Сыграно раундов', 'Rounds played'), String(s.games));
      rec(L('Верных ответов', 'Right answers'), s.answers ? Math.round(s.correct / s.answers * 100) + '%' : '—', s.answers ? outOf(s.correct, s.answers) : '');
      rec(L('Лучшая серия', 'Best streak'), String(s.bestStreak));

      TV.el('div', 'tv-eyebrow', L('Слабые места', 'Weak spots'), b);
      for (k in w) { if (Object.prototype.hasOwnProperty.call(w, k) && G.country(k)) { list.push([k, w[k]]); } }
      list.sort(function (x, y) { return y[1] - x[1] || (x[0] < y[0] ? -1 : 1); });
      if (!list.length) {
        TV.el('p', 'tv-lead tv-mt-2', s.answers ? L('Сейчас слабых мест нет. Так держать!', 'No weak spots right now. Keep it up!') :
          L('Здесь появятся страны, в которых ты ошибаешься. В свободной игре они будут попадаться чаще, пока не запомнятся.',
            'Countries you get wrong will appear here. Free play will ask about them more often until they stick.'), b);
      } else {
        box = TV.el('div', 'weak-list', null, b);
        for (i = 0; i < list.length && i < 10; i++) {
          c = G.country(list[i][0]);
          TV.el('div', 'weak', [flagImg(list[i][0]), TV.el('div', '', [TV.el('div', 'weak-name', c.name),
            TV.el('div', 'weak-n', list[i][1] + ' ' + plural(list[i][1], 'ошибка', 'ошибки', 'ошибок', 'mistake', 'mistakes'))])], box);
        }
        if (list.length > 10) { TV.el('p', 'tv-small tv-dim tv-mt-1', L('И ещё ' + (list.length - 10) + '. Верный ответ убирает одну ошибку.', 'And ' + (list.length - 10) + ' more. A right answer removes one mistake.'), b); }
      }
      var foot = TV.el('div', 'tv-row tv-mt-2', null, ui.body);
      foot.appendChild(TV.button(L('Назад', 'Back'), function () { TV.back(); }, 'tv-btn--primary', { autofocus: true, id: 'back' }));
    }
  });

  /* ================================================================ settings */
  var TIMER_NAME = EN ? { 0: 'no timer', 10: '10 seconds', 15: '15 seconds', 20: '20 seconds' } : { 0: 'без таймера', 10: '10 секунд', 15: '15 секунд', 20: '20 секунд' };
  reg('settings', {
    render: function (root) {
      var self = this;
      var ui = TV.layout(root, { sub: L('Настройки', 'Settings'), hints: [['▲ ▼', L('выбор', 'choose')], ['OK', L('изменить', 'change')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var cols = TV.el('div', 'cols', null, ui.body);
      var a = TV.el('div', 'col set-list', null, cols), b = TV.el('div', 'col set-info', null, cols);
      a.setAttribute('data-wrap', 'y');
      function row(id, label, note, fn, auto) {
        var btn = TV.el('div', 'tv-btn tv-btn--wide tv-btn--left', [label, TV.el('span', 'tv-btn-note', note)], a);
        focusable(btn, id);
        if (auto) { btn.setAttribute('data-autofocus', ''); }
        btn.addEventListener('click', function () { fn(btn.querySelector('.tv-btn-note')); });
        return btn;
      }
      var ON = L('включён', 'on'), OFF = L('выключен', 'off');
      a.appendChild(langBtn('tv-btn--wide tv-btn--left'));
      row('sound', L('Звук', 'Sound'), TV.sound() ? ON : OFF, function (n) { n.textContent = TV.sound(!TV.sound()) ? ON : OFF; }, true);
      row('timer', L('Время на ответ', 'Time to answer'), TIMER_NAME[settings.timer], function (n) {
        var order = [10, 15, 20, 0];
        settings.timer = order[(order.indexOf(settings.timer) + 1) % order.length]; saveSettings();
        n.textContent = TIMER_NAME[settings.timer];
      });
      row('after', L('После ответа', 'After an answer'), AFTER_NAME[settings.after], function (n) {
        settings.after = AFTER[(AFTER.indexOf(settings.after) + 1) % AFTER.length]; saveSettings();
        n.textContent = AFTER_NAME[settings.after];
      });
      var GFX = EN ? { auto: 'auto', high: 'high', low: 'low', min: 'minimal' } : { auto: 'авто', high: 'высокая', low: 'низкая', min: 'минимальная' };
      function gfxNote() { return Gfx.mode() === 'auto' ? GFX.auto + ' · ' + GFX[Gfx.level()] : GFX[Gfx.mode()]; }
      row('gfx', L('Графика', 'Graphics'), gfxNote(), function (n) {
        Gfx.setMode(Gfx.MODES[(Gfx.MODES.indexOf(Gfx.mode()) + 1) % Gfx.MODES.length]);
        n.textContent = gfxNote();
      });
      self.hubRow = row('hub', L('Хаб для телефонов', 'Hub for phones'), '', function () {
        Hub.state = 'unknown'; self.paint();
        Hub.check(function () { if (TV.current() && TV.current().name === 'settings') { self.paint(); } }, true);
      });
      row('reset', L('Сбросить статистику', 'Reset statistics'), '', function () {
        TV.dialog({
          title: L('Сбросить статистику?', 'Reset statistics?'), text: L('Рекорды, серии, слабые места и память о заданных вопросах будут удалены. Вернуть их нельзя.', 'Records, streaks, weak spots and the memory of the questions already asked will be deleted. This cannot be undone.'),
          buttons: [{ label: L('Оставить', 'Keep'), primary: true }, { label: L('Сбросить', 'Reset'), onPick: function () {
            TV.store.remove('stats'); TV.store.remove('records'); TV.store.remove('weak'); TV.store.remove('daily'); GeoHistory.clear();
            TV.toast(L('Статистика сброшена', 'Statistics reset'));
          } }]
        });
      });
      self.info = b;
      self.paint();
      Hub.check(function () { if (TV.current() && TV.current().name === 'settings') { self.paint(); } });
    },
    paint: function () {
      var b = this.info, hub = (EN ? { ok: 'online', off: 'not answering', unknown: 'checking…' } : { ok: 'на связи', off: 'не отвечает', unknown: 'проверяем…' })[Hub.state];
      this.hubRow.querySelector('.tv-btn-note').textContent = hub;
      TV.clear(b);
      TV.el('div', 'tv-eyebrow', L('Об игре', 'About'), b);
      TV.el('p', 'tv-mt-1', { html: L('<b>Хаб:</b> ', '<b>Hub:</b> ') + Party.url().replace(/^https?:\/\//, '') + ' — ' + hub +
        L('. Нужен только для игры с телефонами и свежих данных.', '. Needed only for phones and fresh data.') }, b);
      TV.el('p', '', { html: L('<b>Данные о странах:</b> ', '<b>Country data:</b> ') + sourceText() + L('. Источник — Wikidata; без хаба игра берёт встроенный набор.', '. Source: Wikidata; without the hub the game uses its built-in set.') }, b);
      TV.el('p', '', { html: L('<b>Таймер</b> в игре дня всегда 15 секунд, чтобы условия были одинаковые.', 'The daily game <b>timer</b> is always 15 seconds, so it is fair for everyone.') }, b);
      TV.el('p', '', { html: L('<b>После ответа</b> игра показывает правильный ответ и идёт дальше. OK на пульте — сразу следующий вопрос.', '<b>After an answer</b> the game shows the right one and moves on. OK on the remote skips to the next question.') }, b);
      TV.el('p', '', { html: L('<b>Без повторов:</b> игра помнит заданные вопросы и не повторяет их, пока не пройдёт все в этом режиме и регионе.', '<b>No repeats:</b> the game remembers the questions it has asked and does not repeat one until it has gone through all of them in this mode and region.') }, b);
      TV.el('p', '', { html: L('<b>Карты:</b> Natural Earth. Границы показаны так, как в этом наборе данных; спорные территории не участвуют в вопросах. <b>Флаги:</b> flag-icons.',
        '<b>Maps:</b> Natural Earth. Borders are drawn as in that data set; disputed areas are never asked about. <b>Flags:</b> flag-icons.') }, b);
    }
  });

  return {
    G: G, ROUND: ROUND, fmt: fmt, plural: plural, pts: pts, flagImg: flagImg, fromHtml: fromHtml, focusable: focusable,
    Clue: Clue, promptFor: promptFor, L: L, EN: EN, outOf: outOf, langBtn: langBtn, chipRow: chipRow, Hub: Hub, settings: settings, saveSettings: saveSettings,
    loadPack: loadPack, applyPending: applyPending, stat: stat, reg: reg, screens: screens,
    AFTER: AFTER, AFTER_NAME: AFTER_NAME, AFTER_SHORT: AFTER_SHORT, flashMs: flashMs, partyPace: partyPace,
    whenPainted: whenPainted, SKIP_GUARD_MS: SKIP_GUARD_MS, ANSWER_GUARD_MS: ANSWER_GUARD_MS, MapView: MapView, commitRound: commitRound,
    histName: histName, subTitle: subTitle, startMode: startMode, flagFile: flagFile, weak: weak, PIN: PIN, SVGNS: SVGNS, shapeSvg: shapeSvg,
    modeType: modeType, modeRegion: modeRegion, recordKey: recordKey, ICONS: ICONS, insetSvg: insetSvg
  };
})();
