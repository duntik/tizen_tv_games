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
  function fromHtml(html) { var d = document.createElement('div'); d.innerHTML = html; return d.firstChild; }
  function focusable(el, id) { el.setAttribute('data-focus', ''); if (id) { el.setAttribute('data-id', id); } return el; }

  var settings = TV.store.get('settings', null) || {};
  if ([0, 10, 15, 20].indexOf(settings.timer) < 0) { settings.timer = 15; }
  if (G.TYPES.indexOf(settings.type) < 0) { settings.type = 'mix'; }
  if (G.REGIONS.indexOf(settings.region) < 0) { settings.region = 'world'; }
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
    var s = stats(), r = records(), w = weak(), d = daily(), i, res, k, key = p.mode === 'daily' ? 'daily' : p.type, out = {};
    s.games++;
    for (i = 0; i < p.results.length; i++) {
      res = p.results[i];
      s.answers++; if (res.ok) { s.correct++; }
      k = res.kind === 'capr' ? 'cap' : res.kind;
      if (!s.kinds[k]) { s.kinds[k] = { a: 0, c: 0 }; }
      s.kinds[k].a++; if (res.ok) { s.kinds[k].c++; }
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
    map: '<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="19"/><ellipse cx="24" cy="24" rx="8" ry="19"/><path d="M5 24h38M8 14h32M8 34h32"/></svg>'
  };
  var PIN = '<svg class="clue-pin" viewBox="0 0 48 48"><path d="M24 3C15.200 3 8 9.900 8 18.500 8 29.500 24 45 24 45s16-15.500 16-26.500C40 9.900 32.800 3 24 3z"/><circle cx="24" cy="18.500" r="6"/></svg>';
  var SHAPE_DEFS = '<defs><linearGradient id="geoShapeFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fcbff"/><stop offset="1" stop-color="#3f8fe6"/></linearGradient></defs>';

  function shapeSvg(iso, cls) {
    var s = GEO.shapes[iso];
    return fromHtml('<svg class="' + (cls || 'clue-shape') + '" xmlns="http://www.w3.org/2000/svg" viewBox="-12 -12 ' + (s[0] + 24) + ' ' + (s[1] + 24) +
      '" preserveAspectRatio="xMidYMid meet">' + SHAPE_DEFS + '<path d="' + s[2] + '"/></svg>');
  }

  var SVGNS = 'http://www.w3.org/2000/svg';
  /* One map element per screen: built once (a couple of hundred paths), then only the
   * viewBox and the highlighted country change. */
  function MapView() {
    var html = '<svg class="clue-map" xmlns="' + SVGNS + '" preserveAspectRatio="xMidYMid meet"><g class="m-land">', i, list, c;
    for (i = 0; i < GEO.land.length; i++) {
      html += '<path' + (GEO.land[i][0] ? ' data-c="' + GEO.land[i][0] + '"' : '') + ' d="' + GEO.land[i][1] + '"/>';
    }
    html += '</g><g class="m-mark"></g></svg>';
    this.svg = fromHtml(html);
    this.land = this.svg.firstChild;
    this.mark = this.svg.lastChild;
    this.paths = {};
    list = this.land.childNodes;
    for (i = 0; i < list.length; i++) { c = list[i].getAttribute('data-c'); if (c) { this.paths[c] = list[i]; } }
    this.target = null;
  }
  MapView.prototype.show = function (iso, pw, ph) {
    var v = G.mapView(iso, pw, ph), b = v.box, p = this.paths[iso], g = GEO.info[iso], ring;
    this.svg.setAttribute('viewBox', b[0] + ' ' + b[1] + ' ' + (b[2] - b[0]) + ' ' + (b[3] - b[1]));
    if (this.target) { this.target.removeAttribute('class'); }
    this.target = p || null;
    if (p) { p.setAttribute('class', 'is-target'); this.land.appendChild(p); }   /* on top, so its outline is whole */
    while (this.mark.firstChild) { this.mark.removeChild(this.mark.firstChild); }
    if (v.marker) {
      ring = document.createElementNS(SVGNS, 'circle');
      ring.setAttribute('class', 'm-ring'); ring.setAttribute('cx', g.c[0]); ring.setAttribute('cy', g.c[1]); ring.setAttribute('r', v.r);
      this.mark.appendChild(ring);
      ring = document.createElementNS(SVGNS, 'circle');
      ring.setAttribute('class', 'm-ring2'); ring.setAttribute('cx', g.c[0]); ring.setAttribute('cy', g.c[1]); ring.setAttribute('r', v.r * 1.5);
      this.mark.appendChild(ring);
    }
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
  Clue.prototype.show = function (q, no, total) {
    var c = G.country(q.iso), b = this.body, v, word;
    this.q = q;
    TV.clear(b);
    this.answer.className = 'clue-answer is-snap';     /* gone at once: in fast play a sliding bar would hang over the next picture */
    TV.clear(this.answer);
    this.el.classList[q.kind === 'flag' || q.kind === 'shape' ? 'add' : 'remove']('clue--pad');   /* keep the picture clear of the answer bar */
    this.tag.textContent = G.KIND_LABEL[q.kind];
    this.no.textContent = no ? ('№ ' + (no < 10 ? '0' : '') + no + ' / ' + total) : '';
    if (q.kind === 'flag') {
      b.appendChild(flagImg(q.iso, 'clue-flag tv-anim-pop'));
    } else if (q.kind === 'shape') {
      b.appendChild(shapeSvg(q.iso));
    } else if (q.kind === 'map') {
      if (!this.map) { this.map = new MapView(); }
      b.appendChild(this.map.svg);
      v = this.map.show(q.iso, this.el.clientWidth, this.el.clientHeight);
      TV.el('div', 'clue-region', G.WINDOW_LABEL[v.key], b);
      if (v.key !== 'world') { TV.el('div', 'clue-inset', insetSvg(v.box), b); }
    } else if (q.kind === 'cap') {
      TV.el('div', 'clue-word-eyebrow', L('Страна', 'Country'), b);
      TV.el('div', wordClass(c.name) + ' tv-anim-rise', c.name, b);
      b.appendChild(flagImg(q.iso, 'clue-word-flag'));
    } else {
      word = c.capital;
      TV.el('div', 'clue-word-eyebrow', L('Город', 'City'), b);
      TV.el('div', wordClass(word) + ' tv-anim-rise', word, b);
      b.appendChild(fromHtml(PIN));
    }
  };
  Clue.prototype.reveal = function (ok) {
    var q = this.q, c = G.country(q.iso), a = this.answer, box, sub, inset;
    TV.clear(a);
    a.appendChild(flagImg(q.iso));
    box = TV.el('div', '', null, a);
    TV.el('div', 'clue-answer-name', c.name, box);
    sub = c.capital && !c.unclear ? L('Столица — ', 'Capital: ') + c.capital : G.REGION_NAME[c.region];
    TV.el('div', 'clue-answer-sub', sub + ' · ' + G.REGION_NAME[c.region], box);
    if (!c.capital || c.unclear) { box.lastChild.textContent = G.REGION_NAME[c.region]; }
    a.className = 'clue-answer is-on' + (ok === null ? '' : (ok ? ' is-right' : ' is-wrong'));
    inset = this.body.querySelector('.clue-inset');
    if (inset) { inset.className = 'clue-inset is-off'; }
    inset = this.body.querySelector('.clue-region');
    if (inset) { inset.className = 'clue-region is-hidden'; }
  };

  function promptFor(q) { return G.KIND_PROMPT[q.kind]; }

  /* ================================================================ home */
  reg('home', {
    render: function (root) {
      var self = this, d = daily(), today = TV.dayNumber(), played = d.day === today;
      applyPending();
      var ui = TV.layout(root, { hints: [['◀ ▶ ▲ ▼', L('выбор', 'choose')], ['OK', L('открыть', 'open')], [L('Назад', 'Back'), L('выход', 'exit')]] });
      var home = TV.el('div', 'home', null, ui.body);
      TV.el('div', 'home-map', heroMap(), home);
      TV.el('div', 'home-fade', null, home);

      var intro = TV.el('div', 'home-intro', null, home);
      TV.el('div', 'tv-eyebrow', L('Атлас мира · 193 страны', 'World atlas · 193 countries'), intro);
      var h = TV.el('h1', 'tv-hero tv-mt-1', null, intro);
      h.appendChild(document.createTextNode(L('Гео', 'Geo')));
      TV.el('i', '', '.', h);
      TV.el('p', 'tv-lead tv-mt-2', L('Флаги, силуэты, столицы и карта мира. Узнай страну раньше, чем закончится время.',
        'Flags, outlines, capitals and the world map. Name the country before the time runs out.'), intro);

      var menu = TV.el('div', 'home-menu', null, home);
      var tiles = TV.el('div', 'home-tiles tv-stagger', null, menu);
      self.dailyTile = tile('daily', L('Игра дня', 'Daily game'), '', 'daily', !played);
      tiles.appendChild(self.dailyTile);
      self.paintDaily();
      tiles.appendChild(tile('free', L('Свободная игра', 'Free play'), L('Выбери тему, регион и сложность', 'Pick a topic, region and level'), 'free', played));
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
  var TYPE_SUB = EN ? { mix: 'A bit of everything', flag: 'Country by its flag', shape: 'Country by its outline', capital: 'Capitals both ways', map: 'Country by its place on the map' } :
    { mix: 'Всё понемногу', flag: 'Страна по флагу', shape: 'Страна по очертаниям', capital: 'Столицы в обе стороны', map: 'Страна по месту на карте' };
  var DIFF_TEXT = EN ? {
    easy: 'Easy: the best-known countries, wrong answers look nothing alike. Points ×1.',
    medium: 'Medium: more countries, wrong answers from the same part of the world. Points ×1.5.',
    hard: 'Hard: all 193 countries, neighbours and look-alike flags as answers. Points ×2.'
  } : {
    easy: 'Легко: самые известные страны, неверные ответы совсем не похожи. Очки ×1.',
    medium: 'Средне: больше стран, неверные ответы из той же части света. Очки ×1,5.',
    hard: 'Сложно: все 193 страны, в ответах соседи и похожие флаги. Очки ×2.'
  };
  reg('setup', {
    render: function (root) {
      var self = this, r = records(), i, t, type;
      var ui = TV.layout(root, { sub: L('Свободная игра', 'Free play'), hints: [['◀ ▶ ▲ ▼', L('выбор', 'choose')], ['OK', L('играть или отметить', 'play or select')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      TV.el('div', 'tv-eyebrow', L('Тема · OK — начать игру', 'Topic · OK starts the game'), ui.body);
      var types = TV.el('div', 'setup-types', null, ui.body);
      types.setAttribute('data-wrap', 'x');
      self.tiles = {};
      for (i = 0; i < G.TYPES.length; i++) {
        type = G.TYPES[i];
        t = TV.el('div', 'tv-tile', [
          TV.el('div', 'type-ico', fromHtml(ICONS[type])), TV.el('div', 'tv-tile-title', G.TYPE_NAME[type]), TV.el('div', 'tv-tile-sub', '')
        ], types);
        focusable(t, 'type-' + type);
        t.setAttribute('data-action', 'play'); t.setAttribute('data-value', type);
        if (type === settings.type) { t.setAttribute('data-autofocus', ''); }
        self.tiles[type] = t;
      }
      self.rec = r;
      self.regionRow = chipRow(ui.body, L('Регион', 'Region'), G.REGIONS, G.REGION_NAME, settings.region, 'region', function (v) { settings.region = v; saveSettings(); self.paint(); });
      self.diffRow = chipRow(ui.body, L('Сложность', 'Difficulty'), G.DIFFS, G.DIFF_NAME, settings.diff, 'diff', function (v) { settings.diff = v; saveSettings(); self.paint(); });
      var foot = TV.el('div', 'setup-foot', null, ui.body);
      self.note = TV.el('div', 'tv-lead', '', foot);
      foot.firstChild.style.marginLeft = '0';
      self.paint();
    },
    paint: function () {
      var i, type, n, sub;
      for (i = 0; i < G.TYPES.length; i++) {
        type = G.TYPES[i];
        n = G.poolSize(type, settings.region);
        sub = TYPE_SUB[type];
        if (n < ROUND) { sub = L('В этом регионе ' + n + ' ' + plural(n, 'страна', 'страны', 'стран') + ' — раунд короче', 'Only ' + n + ' countries here — a shorter round'); }
        else if (this.rec[type]) { sub = L('Рекорд: ', 'Record: ') + fmt(this.rec[type]); }
        this.tiles[type].querySelector('.tv-tile-sub').textContent = sub;
      }
      this.note.textContent = DIFF_TEXT[settings.diff];
    },
    actions: {
      play: function (el, type) {
        settings.type = type; saveSettings();
        TV.go('game', { mode: 'free', type: type, region: settings.region, diff: settings.diff });
      }
    }
  });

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
  reg('game', {
    render: function (root, params) {
      var self = this, isDaily = params.mode === 'daily', st;
      applyPending();
      st = self.st = {
        p: params, i: 0, score: 0, right: 0, results: [], streak: 0, bestStreak: 0, locked: false, timer: null, nextT: null,
        seconds: isDaily ? DAILY_SECONDS : settings.timer, lockedAt: 0, done: false,
        live: false, shownAt: 0, liveAt: 0, token: 0, startOnResume: false, log: []
      };
      self.root = root;
      st.qs = G.makeRound({
        type: params.type, region: params.region, diff: params.diff, count: ROUND, daily: isDaily,
        rng: isDaily ? TV.rng('geo-daily-' + TV.dayNumber()) : Math.random, weak: isDaily ? null : weak()
      });
      var ui = TV.layout(root, {
        sub: isDaily ? L('Игра дня № ', 'Daily game No. ') + (TV.dayNumber() + 1) : G.TYPE_NAME[params.type] + ' · ' + G.REGION_NAME[params.region] + ' · ' + G.DIFF_NAME[params.diff],
        hints: [['▲ ▼', L('выбор', 'choose')], ['OK', L('ответить', 'answer')], ['1–4', L('быстрый ответ', 'quick answer')], [L('Назад', 'Back'), L('прервать', 'quit')]]
      });
      self.steps = TV.el('div', 'tv-steps', null, ui.right);
      self.scoreChip = TV.el('div', 'tv-chip tv-chip--accent', [L('Очки', 'Score'), TV.el('b', '', '0')], ui.right);

      var q = TV.el('div', 'q', null, ui.body);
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
      if (!st.seconds) { self.bar.classList.add('is-hidden'); }
      if (!st.qs.length) { TV.after(10, function () { TV.back(); }); return; }
      self.ask();
    },

    ask: function () {
      var self = this, st = self.st, q = st.qs[st.i], i, t, token, nq;
      st.locked = false; st.live = false; st.startOnResume = false; st.shownAt = Date.now();
      token = st.token = st.token + 1;
      self.eyebrow.textContent = L('Вопрос ', 'Question ') + outOf(st.i + 1, st.qs.length);
      self.prompt.textContent = promptFor(q);
      self.clue.show(q, st.i + 1, st.qs.length);
      self.drawSteps();
      TV.clear(self.opts);
      for (i = 0; i < q.options.length; i++) {
        t = TV.el('div', 'tv-tile tv-tile--row' + (q.options[i].length > 19 ? ' is-long' : ''), [
          TV.el('div', 'tv-tile-mark', String(i + 1)), TV.el('div', 'tv-tile-title', q.options[i])
        ], self.opts);
        focusable(t, 'opt-' + i);
        t.setAttribute('data-silent', '');
        t.setAttribute('data-action', 'answer');
        t.setAttribute('data-value', String(i));
      }
      TV.focus(self.opts.firstChild, true);
      TV.hints([['▲ ▼', L('выбор', 'choose')], ['OK', L('ответить', 'answer')], ['1–4', L('быстрый ответ', 'quick answer')], [L('Назад', 'Back'), L('прервать', 'quit')]], self.root);
      self.num.classList.remove('is-urgent');
      self.bar.classList.remove('is-urgent');
      if (st.timer) { st.timer.stop(); st.timer = null; }
      if (st.seconds) {
        /* jump the bar back to full without animating; it starts to run with the clock */
        self.bar.classList.add('is-reset');
        self.bar.style.setProperty('--p', '1');
        void self.bar.offsetWidth;
        self.bar.classList.remove('is-reset');
        self.num.textContent = String(st.seconds);
      } else {
        self.num.textContent = '';
      }
      /* the flag of this country is shown at the reveal, the next clue may be a flag: fetch them now */
      preloadFlag(q.iso);
      nq = st.qs[st.i + 1];
      if (nq) { preloadFlag(nq.iso); }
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
      var self = this, st = self.st, d = TV.digit(key);
      if (key === TV.KEY.BACK) { self.askQuit(); return true; }
      if (st.locked) {
        /* OK during the reveal = «дальше» at once (but not the answering press bouncing) */
        if (key === TV.KEY.OK && Date.now() - st.lockedAt >= SKIP_GUARD_MS) { self.next(); }
        return true;
      }
      if ((key === TV.KEY.OK || (d >= 1 && d <= 4)) && !self.canAnswer()) {
        return true;                       /* the picture is not up yet, or OK is still being mashed from the last question */
      }
      if (d >= 1 && d <= 4 && self.opts.children[d - 1]) {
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
      if (st.nextT) { st.nextT.stop(); st.nextT = null; }
      function resume() {
        if (wasReveal) { if (flashMs(true)) { self.next(); } }         /* «По кнопке OK»: stay on the answer */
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
      var self = this, st = self.st, q = st.qs[st.i], ok, frac, gained, tiles, i, ms, last;
      if (st.locked || st.done || !st.live) { return; }
      st.locked = true; st.lockedAt = Date.now();
      frac = st.timer ? st.timer.left() / st.seconds : 0.5;
      if (st.timer) { st.timer.stop(); st.timer = null; }
      ok = choice === q.correct;
      gained = G.points(ok, frac, st.p.mode === 'daily' ? 'easy' : st.p.diff);
      tiles = self.opts.children;
      for (i = 0; i < tiles.length; i++) {
        if (i === q.correct) { tiles[i].classList.add('is-good'); }
        else if (i === choice) { tiles[i].classList.add('is-bad'); tiles[i].classList.add('tv-anim-shake'); }
        else { tiles[i].classList.add('is-dim'); }
      }
      st.results.push({ iso: q.iso, kind: q.kind, ok: ok, pts: gained });
      if (ok) { st.right++; st.score += gained; st.streak++; if (st.streak > st.bestStreak) { st.bestStreak = st.streak; } }
      else { st.streak = 0; }
      self.scoreChip.querySelector('b').textContent = fmt(st.score);
      self.drawSteps();
      self.clue.reveal(ok);
      self.prompt.textContent = ok ? L('Верно! +', 'Right! +') + gained : (choice < 0 ? L('Время вышло', 'Time is up') : L('Неверно', 'Wrong'));
      TV.sfx(ok ? 'good' : 'bad');
      last = st.i >= st.qs.length - 1;
      ms = flashMs(ok);
      TV.hints([['OK', last ? L('итоги', 'results') : L('следующий вопрос', 'next question')], [L('Назад', 'Back'), L('прервать', 'quit')]], self.root);
      if (ms) { st.nextT = TV.after(ms, function () { self.next(); }); }
      else { TV.el('span', 'q-prompt-next', last ? L('OK — итоги', 'OK — results') : L('OK — следующий вопрос', 'OK — next question'), self.prompt); }
    },

    next: function () {
      var self = this, st = self.st, out, p;
      if (st.done || !st.locked) { return; }
      if (st.nextT) { st.nextT.stop(); st.nextT = null; }
      st.i++;
      if (st.i < st.qs.length) { self.ask(); return; }
      st.done = true;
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
        sub: isDaily ? L('Игра дня № ', 'Daily game No. ') + (TV.dayNumber() + 1) : G.TYPE_NAME[p.type] + ' · ' + G.REGION_NAME[p.region] + ' · ' + G.DIFF_NAME[p.diff],
        hints: [['◀ ▶', L('выбор', 'choose')], ['OK', L('открыть', 'open')], [L('Назад', 'Back'), L('меню', 'menu')]]
      });
      var res = TV.el('div', 'res tv-result', null, ui.body);
      TV.el('div', 'tv-eyebrow', out.isRecord ? L('Новый рекорд!', 'New record!') : (isDaily && !out.counted ? L('Тренировка · результат дня уже записан', 'Practice · today’s result is already saved') : L('Раунд окончен', 'Round over')), res);
      var score = TV.el('div', 'tv-result-score tv-anim-pop', fmt(p.score), res);
      TV.el('small', '', ' ' + plural(p.score, 'очко', 'очка', 'очков', 'point', 'points'), score);
      TV.el('div', 'tv-result-note', verdict(p.right, total), res);

      var strip = TV.el('div', 'res-strip tv-stagger', null, res);
      for (i = 0; i < p.results.length; i++) {
        cell = TV.el('div', 'res-cell tv-anim-rise' + (p.results[i].ok ? ' is-ok' : ''), [flagImg(p.results[i].iso), TV.el('b', '', p.results[i].ok ? '✓' : '✕')], strip);
        if (!p.results[i].ok) { miss.push(G.country(p.results[i].iso).name); }
      }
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
        row.appendChild(TV.button(L('Ещё раз', 'Play again'), function () { TV.replace('game', { mode: 'free', type: p.type, region: p.region, diff: p.diff }); }, 'tv-btn--primary', { autofocus: true, id: 'again' }));
      }
      row.appendChild(TV.button(L('В меню', 'Menu'), function () { TV.home(); }, '', { id: 'menu' }));
      TV.sfx(total && p.right / total >= 0.5 ? 'win' : 'bad');
    }
  });
  function stat(value, label) {
    return TV.el('div', 'tv-stat', [TV.el('div', 'tv-stat-value', value), TV.el('div', 'tv-stat-label', label)]);
  }

  /* ================================================================ how to play */
  reg('howto', {
    render: function (root) {
      var ui = TV.layout(root, { sub: L('Как играть', 'How to play'), hints: [['OK', L('понятно', 'got it')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var how = TV.el('div', 'how', null, ui.body), m, pic;
      function card(picNode, title, text) {
        var c = TV.el('div', 'how-card tv-anim-rise', null, how);
        TV.el('div', 'how-pic', picNode, c);
        TV.el('div', 'how-text', [TV.el('b', '', title), TV.el('span', '', text)], c);
      }
      card(flagImg('JP'), L('Флаг', 'Flag'), L('Чей флаг на экране?', 'Whose flag is on the screen?'));
      card(shapeSvg('IT', 'how-shape'), L('Силуэт', 'Outline'), L('Узнай страну по очертаниям.', 'Know the country by its shape.'));
      m = new MapView(); m.show('AU', 400, 250); m.svg.setAttribute('class', 'clue-map how-map');
      pic = TV.el('div', '', m.svg); pic.style.cssText = 'position:relative;width:100%;height:100%';
      card(pic, L('Карта', 'Map'), L('Какая страна отмечена золотом?', 'Which country is marked in gold?'));
      card(TV.el('div', 'clue-word', L('Париж', 'Paris')), L('Столица', 'Capital'), L('Чья столица — или какая столица у страны.', 'Whose capital is it — or what is the country’s capital.'));
      var rules = TV.el('div', 'how-rules', null, ui.body);
      TV.el('div', 'how-rule', { html: L('<b>Четыре ответа.</b> Выбери стрелками и нажми <i>OK</i> — или сразу цифру <i>1–4</i> на пульте.',
        '<b>Four answers.</b> Pick one with the arrows and press <i>OK</i> — or press <i>1–4</i> on the remote.') }, rules);
      TV.el('div', 'how-rule', { html: L('<b>Очки за скорость.</b> Верный ответ — 100 очков и до 50 сверху, если ответить быстро. На «Сложно» всё умножается на два.',
        '<b>Speed scores.</b> A right answer is worth 100 points, plus up to 50 for a quick one. On “Hard” everything counts double.') }, rules);
      TV.el('div', 'how-rule', { html: L('<b>Слабые места.</b> Страны, в которых ты ошибаешься, игра запоминает и в свободной игре спрашивает чаще.',
        '<b>Weak spots.</b> The game remembers the countries you get wrong and asks about them more often in free play.') }, rules);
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
      for (i = 0; i < G.TYPES.length; i++) { rec(G.TYPE_NAME[G.TYPES[i]], r[G.TYPES[i]] ? fmt(r[G.TYPES[i]]) : '—'); }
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
      self.hubRow = row('hub', L('Хаб для телефонов', 'Hub for phones'), '', function () {
        Hub.state = 'unknown'; self.paint();
        Hub.check(function () { if (TV.current() && TV.current().name === 'settings') { self.paint(); } }, true);
      });
      row('reset', L('Сбросить статистику', 'Reset statistics'), '', function () {
        TV.dialog({
          title: L('Сбросить статистику?', 'Reset statistics?'), text: L('Рекорды, серии и слабые места будут удалены. Вернуть их нельзя.', 'Records, streaks and weak spots will be deleted. This cannot be undone.'),
          buttons: [{ label: L('Оставить', 'Keep'), primary: true }, { label: L('Сбросить', 'Reset'), onPick: function () {
            TV.store.remove('stats'); TV.store.remove('records'); TV.store.remove('weak'); TV.store.remove('daily');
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
      TV.el('p', '', { html: L('<b>Карты:</b> Natural Earth. Границы показаны так, как в этом наборе данных; спорные территории не участвуют в вопросах. <b>Флаги:</b> flag-icons.',
        '<b>Maps:</b> Natural Earth. Borders are drawn as in that data set; disputed areas are never asked about. <b>Flags:</b> flag-icons.') }, b);
    }
  });

  return {
    G: G, ROUND: ROUND, fmt: fmt, plural: plural, pts: pts, flagImg: flagImg, fromHtml: fromHtml, focusable: focusable,
    Clue: Clue, promptFor: promptFor, L: L, EN: EN, outOf: outOf, langBtn: langBtn, chipRow: chipRow, Hub: Hub, settings: settings, saveSettings: saveSettings,
    loadPack: loadPack, applyPending: applyPending, stat: stat, reg: reg, screens: screens,
    AFTER: AFTER, AFTER_NAME: AFTER_NAME, AFTER_SHORT: AFTER_SHORT, flashMs: flashMs, partyPace: partyPace,
    whenPainted: whenPainted, SKIP_GUARD_MS: SKIP_GUARD_MS
  };
})();
