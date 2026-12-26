/* Больше-меньше — screens. ES5, built on tvkit (TV.*) and the party hub (Party.*). */
(function () {
  'use strict';

  var PACK = 'hl_facts';
  var GAME = 'higher-lower';
  var DAILY_N = 10;
  var PARTY_N = 10;
  var PARTY_SECONDS = 15;
  var NBSP = '\u00a0';
  var L = TV.L, EN = TV.lang === 'en';
  var NAME = L('Больше-меньше', 'Higher or Lower');

  TV.init({ id: GAME, title: NAME });
  document.title = NAME;

  /* ------------------------------------------------------------------ data */
  /* the bundled set in this TV's language (English: the *_en twins, see data-en.js and HL.localize) */
  var BUNDLED = HL.localizeSet(HL_BUNDLED);
  var DATA = HL.merge(BUNDLED, null);
  var packSource = 'bundled';
  var hub = { checked: false, ok: false, checking: false };

  if (window.Party) {
    Party.pack(PACK, HL_BUNDLED, function (data, source) {
      packSource = source;
      if (source !== 'bundled') {
        DATA = HL.merge(BUNDLED, data);
        if (!DATA.fromHub) { packSource = 'bundled'; }
        var cur = TV.current();
        if (cur && (cur.name === 'home' || cur.name === 'cats' || cur.name === 'settings') && !TV.dialogOpen()) { TV.refresh(); }
      }
    }, { version: HL.PACK_VERSION });
  }

  function findCat(id, list) {
    var i;
    if (list) {
      for (i = 0; i < list.length; i++) { if (list[i].id === id) { return list[i]; } }
      return null;
    }
    return findCat(id, DATA.categories) || findCat(id, NY.categories);
  }
  function catIndex(cat) {
    for (var i = 0; i < DATA.categories.length; i++) { if (DATA.categories[i].id === cat.id) { return i; } }
    return 0;
  }
  function countFacts() {
    var n = 0;
    for (var i = 0; i < DATA.categories.length; i++) { n += DATA.categories[i].items.length; }
    return n;
  }

  /* ------------------------------------------------------ New Year mode */
  /* Seasonal themes live in HL_NEWYEAR (data.js), apart from the hub pack and the daily game.
     Setting 'newyear': 'auto' (1 Dec - 15 Jan by the TV clock) | 'on' (always) | 'off'. */
  var NY = window.HL_NEWYEAR ? HL.localizeSet(HL_NEWYEAR) : { categories: [], title: L('Всё новогоднее', 'Festive mix'), season: { from: [12, 1], to: [1, 15] } };
  var NY_KEY = 'newyear';
  var NY_IDS = {};
  for (var nyi = 0; nyi < NY.categories.length; nyi++) { NY_IDS[NY.categories[nyi].id] = true; }
  var NY_HUES = { ny_films: 354, ny_cold: 204, ny_animals: 146, ny_music: 40, ny_history: 336 };
  var NY_MODES = ['auto', 'on', 'off'];
  var NY_MODE_NOTE = EN ? { auto: 'auto', on: 'always', off: 'off' } : { auto: 'авто', on: 'всегда', off: 'выключен' };

  function nyMode() {
    var v = TV.store.get('newyear', 'auto');
    return v === 'on' || v === 'off' ? v : 'auto';
  }
  function nyInSeason(d) {
    d = d || new Date();
    var md = (d.getMonth() + 1) * 100 + d.getDate();
    var from = NY.season.from[0] * 100 + NY.season.from[1], to = NY.season.to[0] * 100 + NY.season.to[1];
    return from <= to ? (md >= from && md <= to) : (md >= from || md <= to);
  }
  function nyOn() {
    var m = nyMode();
    return NY.categories.length > 0 && (m === 'on' || (m === 'auto' && nyInSeason()));
  }
  function isNY(cat) { return !!(cat && NY_IDS[cat.id]); }
  function isNYKey(key) { return key === NY_KEY || !!NY_IDS[key]; }
  function nyCount() {
    var n = 0;
    for (var i = 0; i < NY.categories.length; i++) { n += NY.categories[i].items.length; }
    return n;
  }
  function snowOn() { return TV.store.get('snow', true) !== false; }
  function greeting() {                      /* «С наступающим!» in December, «С Новым годом!» in early January */
    var d = new Date();
    if (EN) {
      if (d.getMonth() === 11 && d.getDate() <= 26) { return 'Merry Christmas!'; }
      if (d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 20)) { return 'Happy New Year!'; }
      return 'Festive mode';
    }
    if (d.getMonth() === 11) { return 'С наступающим!'; }
    if (d.getMonth() === 0 && d.getDate() <= 20) { return 'С Новым годом!'; }
    return 'Новогодний режим';
  }

  /* SVG bits (strings: no fonts or images needed) */
  function flakeSvg(size, color, width) {
    var arms = '', a, r = 44;
    for (a = 0; a < 6; a++) {
      arms += '<g transform="rotate(' + (a * 60) + ' 50 50)">' +
        '<line x1="50" y1="50" x2="50" y2="' + (50 - r) + '"/>' +
        '<polyline points="38,20 50,30 62,20" fill="none"/>' +
        '<polyline points="42,8 50,15 58,8" fill="none"/></g>';
    }
    return '<svg viewBox="0 0 100 100" width="' + size + '" height="' + size + '" stroke="' + color +
      '" stroke-width="' + (width || 6) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + arms + '</svg>';
  }
  var BULBS = ['#ff4d5e', '#ffd34d', '#45d483', '#5cc2ff'];
  function garlandSvg(w) {
    var path = 'M0 4', bulbs = '', x, i = 0, step = 64;
    for (x = 0; x < w; x += step) {
      path += ' Q' + (x + step / 2) + ' 30 ' + (x + step) + ' 4';
      var cx = x + step / 2, cy = 17;
      bulbs += '<rect x="' + (cx - 4) + '" y="' + (cy - 1) + '" width="8" height="7" rx="2" fill="#2b3a2f"/>' +
        '<ellipse cx="' + cx + '" cy="' + (cy + 15) + '" rx="8" ry="11" fill="' + BULBS[i % BULBS.length] + '"/>' +
        '<ellipse cx="' + (cx - 3) + '" cy="' + (cy + 11) + '" rx="2.5" ry="4" fill="#fff" opacity=".55"/>';
      i++;
    }
    return '<svg viewBox="0 0 ' + w + ' 46" width="100%" height="46" preserveAspectRatio="xMinYMin slice" aria-hidden="true">' +
      '<path d="' + path + '" fill="none" stroke="#2b3a2f" stroke-width="3"/>' + bulbs + '</svg>';
  }
  function garland(cls, w) { return TV.el('div', 'hl-garland' + (cls ? ' ' + cls : ''), { html: garlandSvg(w || 960) }); }
  function flake(cls, size, color, width) { return TV.el('div', cls, { html: flakeSvg(size, color, width) }); }

  /* Light CSS snowfall behind the screen content (z-index -1: never over cards or text blocks).
     A few dozen small elements, transform-only animation, no canvas, no filters. */
  function addSnow(root, n) {
    if (!snowOn()) { return null; }
    var layer = TV.el('div', 'hl-snow');
    n = n || 34;
    for (var i = 0; i < n; i++) {
      var big = i % 6 === 0;
      var f = big ? flake('hl-flake hl-flake--star', 30, '#ffffff', 7) : TV.el('i', 'hl-flake');
      var size = big ? 30 : 6 + (i * 7) % 9;
      f.style.left = ((i * 37 + 11) % 100) + '%';
      if (!big) { f.style.width = f.style.height = size + 'px'; }
      f.style.opacity = String(big ? 0.3 : 0.25 + ((i * 13) % 5) / 16);
      f.style.animationName = i % 2 ? 'hl-fall-a' : 'hl-fall-b';
      var dur = 11 + (i * 5) % 9;
      f.style.animationDuration = dur + 's';
      f.style.animationDelay = '-' + ((i * 2.3) % dur).toFixed(1) + 's';
      layer.appendChild(f);
    }
    root.insertBefore(layer, root.firstChild);
    return layer;
  }

  function checkHub(done) {
    if (!window.Party || hub.checking) { return; }
    hub.checking = true;
    Party.available(function (ok) {
      var changed = !hub.checked || hub.ok !== ok;
      hub.checking = false;
      hub.checked = true;
      hub.ok = !!ok;
      if (done) { done(hub.ok, changed); }
    });
  }

  /* ----------------------------------------------------------------- words */
  /* plural(n, 'факт', 'факта', 'фактов', 'fact', 'facts') — the last two are used in English */
  function plural(n, one, few, many, en1, enN) {
    var a = Math.abs(n) % 100, b = a % 10;
    if (EN && en1 !== undefined) { return n === 1 ? en1 : (enN === undefined ? en1 : enN); }
    if (a > 10 && a < 20) { return many; }
    if (b === 1) { return one; }
    if (b >= 2 && b <= 4) { return few; }
    return many;
  }
  function nFacts(n) { return (EN ? HL.group(n) : n) + ' ' + plural(n, 'факт', 'факта', 'фактов', 'fact', 'facts'); }
  function nPlayers(n) { return n + ' ' + plural(n, 'игрок', 'игрока', 'игроков', 'player', 'players'); }
  function nPoints(n) { return plural(n, 'очко', 'очка', 'очков', 'point', 'points'); }
  function outOf(a, b) { return a + L(' из ', ' of ') + b; }
  function ordinal(n) {
    var a = n % 100, b = n % 10;
    return n + (a >= 11 && a <= 13 ? 'th' : (b === 1 ? 'st' : (b === 2 ? 'nd' : (b === 3 ? 'rd' : 'th'))));
  }
  /* the kit's language switch (BRIEF3) */
  function langBtn(cls) {
    var b = TV.langButton(cls);
    b.setAttribute('data-id', 'lang');
    return b;
  }

  /* ------------------------------------------------------------- records */
  function recs() { return TV.store.get('rec', {}) || {}; }
  function recOf(key) { return recs()[key] || 0; }
  function bestOfAll() {
    var r = recs(), best = 0;
    for (var k in r) { if (Object.prototype.hasOwnProperty.call(r, k) && r[k] > best) { best = r[k]; } }
    return best;
  }
  function saveRec(key, score) {
    var r = recs();
    if (score > (r[key] || 0)) { r[key] = score; TV.store.set('rec', r); return true; }
    return false;
  }
  function bumpStats(right, total) {
    var s = TV.store.get('stats', { games: 0, right: 0, total: 0 });
    s.games++; s.right += right; s.total += total;
    TV.store.set('stats', s);
    return s;
  }

  /* ---------------------------------------------------------- card pieces */
  var HUES = [14, 205, 150, 268, 188, 338, 44, 232, 100, 300];

  function setNum(el, str) {                /* thousands groups as spans: no dependence on a thin-space glyph */
    TV.clear(el);
    var parts = String(str).split(NBSP);
    for (var i = 0; i < parts.length; i++) { TV.el('span', 'g', parts[i], el); }
  }

  /* With a subtitle under it, a name may take two lines only at the 40 px size (two lines of 50 px + the
     subtitle do not fit above the buttons), so names from 25 characters drop to is-l. */
  function nameClass(name, sub) {
    var n = name.length;
    if (sub && n > 24 && n <= 60) { return 'hl-name is-l'; }
    return 'hl-name' + (n <= 17 ? '' : (n <= 38 ? ' is-m' : (n <= 60 ? ' is-l' : ' is-xl')));
  }

  function arrow() { return TV.el('span', 'hl-pick-arrow'); }

  /* card(cat, item, mode): mode = 'known' (value shown) | 'ask' (two buttons) | 'wait' (hidden, phones answer) */
  function makeCard(cat, item, mode) {
    var el = TV.el('div', 'hl-card');
    var ny = isNY(cat);
    var hue = ny ? NY_HUES[cat.id] || 354 : HUES[catIndex(cat) % HUES.length];

    var art = TV.el('div', 'hl-art', null, el);
    var plate = TV.el('div', 'hl-art-plate', null, art);
    if (ny) {
      el.classList.add('hl-card--ny');
      plate.style.background = 'linear-gradient(135deg, hsl(' + hue + ',70%,' + (hue === 40 ? 36 : 33) + '%), hsl(' + ((hue + 18) % 360) + ',74%,14%))';
      art.appendChild(flake('hl-art-flake', 210, 'rgba(255,255,255,.22)', 5));
      art.appendChild(garland('', 800));
    } else {
      plate.style.background = 'linear-gradient(135deg, hsl(' + hue + ',62%,36%), hsl(' + ((hue + 28) % 360) + ',68%,17%))';
      var first = item.name.replace(/^[^0-9A-Za-zА-Яа-яЁё]+/, '').charAt(0) || '?';
      TV.el('div', 'hl-art-letter', first, art);
    }
    TV.el('div', 'hl-art-tag', mode === 'known' ? L('Подсказка', 'Clue') : (mode === 'ask' ? L('Угадай', 'Guess') : L('Угадайте', 'Guess')), art);
    if (item.img && /^https:\/\//.test(item.img)) {
      var img = document.createElement('img');
      img.alt = '';
      img.setAttribute('referrerpolicy', 'no-referrer');
      img.onload = function () { img.className = 'is-ready'; art.classList.add('has-img'); };
      img.onerror = function () { if (img.parentNode) { img.parentNode.removeChild(img); } };
      art.insertBefore(img, plate.nextSibling);
      /* author + licence of the Commons photo; shown (by CSS) only once the photo is on screen */
      /* "<author> · <licence>": a long author is cut with an ellipsis, the licence and the source always stay */
      var cr = TV.el('div', 'hl-credit', null, art);
      if (typeof item.credit === 'string' && item.credit) {
        var dot = item.credit.lastIndexOf(' · ');
        TV.el('span', 'hl-credit-who', L('Фото: ', 'Photo: ') + (dot > 0 ? item.credit.slice(0, dot) : item.credit), cr);
        TV.el('span', 'hl-credit-src', (dot > 0 ? '\u00a0·\u00a0' + item.credit.slice(dot + 3) : '') + '\u00a0/ Wikimedia Commons', cr);
      } else {
        TV.el('span', 'hl-credit-src', 'Wikimedia Commons', cr);
      }
      img.src = item.img;
    }

    var info = TV.el('div', 'hl-info', null, el);
    TV.el('div', nameClass(item.name, item.sub), item.name, info);
    if (item.sub) { TV.el('div', 'hl-sub', item.sub, info); }

    var val = TV.el('div', 'hl-val', null, el);
    TV.el('div', 'hl-measure', cat.measure, val);
    var api = { el: el, val: val, item: item, cat: cat };

    function numRow(text) {
      var f = HL.formatter(item.v, cat.fmt);
      var row = TV.el('div', 'hl-numrow', null, val);
      api.num = TV.el('div', 'hl-num', null, row);
      setNum(api.num, text === undefined ? f.at(item.v) : text);
      TV.el('div', 'hl-unit', f.unit, row);
      api.fmt = f;
      return row;
    }

    if (mode === 'known') {
      numRow();
    } else if (mode === 'ask') {
      var picks = TV.el('div', 'hl-picks', null, val);
      api.picks = picks;
      var hi = TV.el('div', 'tv-btn tv-btn--wide hl-pick hl-pick--hi', [arrow(), cat.hi], picks);
      var lo = TV.el('div', 'tv-btn tv-btn--wide hl-pick hl-pick--lo', [arrow(), cat.lo], picks);
      var both = [[hi, 'hi'], [lo, 'lo']];
      for (var i = 0; i < 2; i++) {
        both[i][0].setAttribute('data-focus', '');
        both[i][0].setAttribute('data-silent', '');
        both[i][0].setAttribute('data-action', 'pick');
        both[i][0].setAttribute('data-value', both[i][1]);
        both[i][0].setAttribute('data-id', 'pick-' + both[i][1]);
      }
      api.hi = hi;
      api.lo = lo;
    } else {
      var w = TV.el('div', 'hl-wait', null, val);
      api.wait = w;
      TV.el('div', 'hl-wait-q', '?', w);
      api.waitText = TV.el('div', 'hl-wait-t', L('Отвечайте на телефонах', 'Answer on your phones'), w);
    }

    /* Replace the buttons / the question mark with the value, counting up. ok: true/false/null (no verdict) */
    api.reveal = function (ok, verdictText, done) {
      if (api.picks) { val.removeChild(api.picks); api.picks = null; }
      if (api.wait) { val.removeChild(api.wait); api.wait = null; }
      var f = HL.formatter(item.v, cat.fmt);
      numRow(f.at(startValue(item.v, cat.fmt)));
      var verdict = TV.el('div', 'hl-verdict', '', val);
      var from = startValue(item.v, cat.fmt), t0 = Date.now(), dur = 850, ticker;
      function finish() {
        setNum(api.num, f.at(item.v));
        if (ok !== null) {
          el.classList.add(ok ? 'is-good' : 'is-bad');
          verdict.classList.add(ok ? 'is-good-t' : 'is-bad-t');
        }
        verdict.textContent = verdictText || '';
        if (ok === false) { el.classList.add('tv-anim-shake'); }
        if (done) { done(); }
      }
      ticker = TV.every(34, function () {
        var t = Math.min(1, (Date.now() - t0) / dur);
        var e = 1 - Math.pow(1 - t, 3);
        if (t >= 1) { ticker.stop(); finish(); return; }
        setNum(api.num, f.at(from + (item.v - from) * e));
      });
    };
    return api;
  }

  function startValue(v, fmt) { return fmt === 'year' ? v - 48 : 0; }

  function slot(which, card, anim) {
    var s = TV.el('div', 'hl-slot hl-slot--' + which + (anim ? ' ' + anim : ''));
    s.appendChild(card.el);
    return s;
  }

  /* The two-card arena shared by the solo and the party game. */
  function Arena(parent, askMode) {
    var self = this;
    self.el = TV.el('div', 'hl-arena', null, parent);
    self.askMode = askMode;
    self.a = null; self.b = null; self.sa = null; self.sb = null;
    self.mid = TV.el('div', 'hl-mid', null, self.el);
    self.badge = TV.el('div', 'hl-mid-badge', '?', self.mid);
  }
  Arena.prototype.resetBadge = function () {
    this.badge.className = 'hl-mid-badge';
    this.badge.textContent = '?';
  };
  Arena.prototype.deal = function (r) {
    if (this.sa) { this.el.removeChild(this.sa); }
    if (this.sb) { this.el.removeChild(this.sb); }
    this.a = makeCard(r.cat, r.a, 'known');
    this.b = makeCard(r.cat, r.b, this.askMode);
    this.sa = slot('a', this.a, 'is-deal');
    this.sb = slot('b', this.b, 'is-deal');
    this.el.appendChild(this.sa);
    this.el.appendChild(this.sb);
    this.resetBadge();
  };
  /* old right card moves left, a new one arrives; `done` fires when everything is in place */
  Arena.prototype.slide = function (r, done) {
    var self = this;
    var oldA = self.sa, oldB = self.sb;
    oldA.className = 'hl-slot hl-slot--a is-out';        /* drop is-deal: only one animation class at a time */
    oldB.className = 'hl-slot hl-slot--b is-shift';
    var card = makeCard(r.cat, r.b, self.askMode);
    var sc = slot('b', card, 'is-in');
    self.el.appendChild(sc);
    self.b = card; self.sb = sc;
    self.resetBadge();
    self.badge.classList.add('is-hidden');
    var motion = parseFloat(window.getComputedStyle(document.documentElement).getPropertyValue('--motion'));
    TV.after((isNaN(motion) ? 1 : motion) * 500 + 20, function () {
      if (oldA.parentNode) { self.el.removeChild(oldA); }
      var known = makeCard(r.cat, r.a, 'known');
      var sa = slot('a', known, '');
      self.el.replaceChild(sa, oldB);
      sc.className = 'hl-slot hl-slot--b';
      self.a = known; self.sa = sa;
      self.badge.classList.remove('is-hidden');
      if (done) { done(); }
    });
    return card;
  };
  Arena.prototype.showSign = function (r, ok) {
    this.badge.textContent = r.a.v > r.b.v ? '>' : '<';
    if (ok !== null) { this.badge.classList.add(ok ? 'is-good' : 'is-bad'); }
    this.badge.classList.add('tv-anim-pop');
  };

  /* A screen that is shown again after a deeper one was popped is NOT re-rendered by the kit;
     menus that display records call this from onShow to redraw themselves (focus is kept by data-id). */
  function redrawOnReturn(def) {
    var stale = def.drawn === false;
    def.drawn = false;
    if (stale) { TV.refresh(); def.drawn = false; }
  }

  /* ------------------------------------------------------------------ home */
  TV.screen('home', {
    render: function (root) {
      var best = bestOfAll();
      var ui = TV.layout(root, {
        right: TV.el('div', 'hl-head-right', [langBtn('tv-btn--small'), TV.el('div', 'tv-chip', [L('Лучшая серия', 'Best streak'), TV.el('b', '', String(best))])]),
        hints: [['▲ ▼ ◀ ▶', L('выбор', 'choose')], ['OK', L('открыть', 'open')], [L('Назад', 'Back'), L('выход', 'exit')]]
      });
      var home = TV.el('div', 'hl-home', null, ui.body);

      var intro = TV.el('div', 'hl-home-intro', null, home);
      TV.el('div', 'tv-eyebrow', L('Игра на интуицию и эрудицию', 'A game of hunches and know-how'), intro);
      var logo = TV.el('h1', 'hl-logo', null, intro);
      TV.el('div', 'hl-logo-row hl-logo-hot', [TV.el('span', 'hl-arrow hl-arrow--up'), L('Больше', 'Higher')], logo);
      TV.el('div', 'hl-logo-row hl-logo-cold', [TV.el('span', 'hl-arrow hl-arrow--down'), L('меньше', 'or lower')], logo);
      TV.el('p', 'tv-lead hl-home-lead', L('Две карточки. У левой значение известно — угадай, у правой оно больше или меньше. Одна ошибка — и серия обрывается.',
        'Two cards. You know the value on the left — guess if the right one is higher or lower. One mistake ends the streak.'), intro);

      var menu = TV.el('div', 'hl-home-menu tv-stagger', null, home);
      var daily = TV.store.get('daily', null);
      var today = TV.dayNumber();
      var dailySub = daily && daily.day === today
        ? L('Сегодня сыграно: ', 'Played today: ') + outOf(daily.score, DAILY_N)
        : L('Выпуск № ' + (today + 1) + ' · 10 пар, одинаковых у всех', 'No. ' + (today + 1) + ' · 10 pairs, the same for everyone');

      menu.appendChild(tile('▶', L('Играть', 'Play'), DATA.categories.length + ' ' + plural(DATA.categories.length, 'тема', 'темы', 'тем', 'topic', 'topics') + ' · ' + nFacts(countFacts()), 'play', true));
      if (nyOn()) {
        home.classList.add('is-ny');
        addSnow(root);
        var nt = tile('', L('Новогодняя игра', 'Festive game'), NY.categories.length + L(' зимних ' + plural(NY.categories.length, 'тема', 'темы', 'тем'), ' festive topics') + ' · ' +
          (recOf(NY_KEY) ? L('рекорд ', 'record ') + recOf(NY_KEY) : L('какие — сюрприз', 'which ones is a surprise')), 'newyear');
        nt.classList.add('hl-menu-tile--ny');
        var mk = nt.querySelector('.tv-tile-mark');
        mk.appendChild(flake('hl-mark-flake', 52, 'currentColor', 8));
        nt.insertBefore(garland('hl-garland--tile', 960), nt.firstChild);
        menu.appendChild(nt);
        TV.el('div', 'hl-home-ny', [flake('hl-home-ny-flake', 40, 'currentColor', 8), greeting() + (EN ? (greeting() !== 'Festive mode' ? ' Festive topics are here' : ' is on') : (greeting().indexOf('С ') === 0 ? ' Зимние темы уже здесь' : ' включён'))], intro);
      }
      menu.appendChild(tile(L('№', 'No.'), L('Игра дня', 'Daily game'), dailySub, 'daily'));

      var saved = TV.store.get('party', null);
      var partySub = !window.Party ? L('Недоступно в этой сборке', 'Not available in this build')
        : (!hub.checked ? L('Ищем домашний сервер…', 'Looking for the home server…')
          : (!hub.ok ? L('Недоступно: домашний сервер не отвечает', 'Unavailable: the home server does not answer')
            : (saved && saved.phase && saved.phase !== 'lobby' ? L('Есть незаконченная игра — можно продолжить', 'An unfinished game is waiting — carry on') : L('Каждый отвечает со своего телефона', 'Everyone answers on their own phone'))));
      var pt = tile('QR', L('С телефонами', 'With phones'), partySub, 'party');
      if (!hub.ok) { pt.classList.add('is-off'); }
      pt.setAttribute('data-nav-down', '[data-id="howto"]');   /* two buttons below a wide tile: always go to the left one */
      menu.appendChild(pt);

      var row = TV.el('div', 'hl-menu-row', null, menu);
      row.appendChild(TV.button(L('Как играть', 'How to play'), function () { TV.go('howto'); }, '', { id: 'howto' }));
      row.appendChild(TV.button(L('Настройки', 'Settings'), function () { TV.go('settings'); }, '', { id: 'settings' }));
    },

    onShow: function () {
      redrawOnReturn(this);
      function probe() {
        checkHub(function (ok, changed) {
          var cur = TV.current();
          if (changed && cur && cur.name === 'home' && !TV.dialogOpen()) { TV.refresh(); }
        });
      }
      probe();
      /* one slow answer must not hide the phone mode for the whole evening: keep looking while it is off */
      TV.every(8000, function () { if (!hub.ok && !TV.dialogOpen()) { probe(); } });
    },

    actions: {
      play: function () { TV.go('cats'); },
      newyear: function () { TV.go('game', { mode: 'endless', cat: NY_KEY }); },
      daily: function () { TV.go('game', { mode: 'daily', cat: 'all' }); },
      party: function () {
        if (hub.ok) { TV.go('party'); return; }
        TV.dialog({
          title: L('Нет связи с сервером', 'No connection to the server'),
          text: L('Для игры с телефонами нужен домашний сервер игр (хаб) в той же сети Wi-Fi. Сейчас он не отвечает по адресу ', 'Playing with phones needs the home game server (the hub) on the same Wi-Fi. Right now nothing answers at ') +
            (window.Party ? Party.url() : '—') + L('. Остальные режимы работают без него.', '. All other modes work without it.'),
          wide: true,
          buttons: [
            { label: L('Понятно', 'OK'), primary: true },
            { label: L('Проверить ещё раз', 'Check again'), onPick: function () {
              checkHub(function (ok) {
                TV.toast(ok ? L('Сервер найден', 'Server found') : L('Сервер по-прежнему не отвечает', 'The server still does not answer'));
                var cur = TV.current();
                if (cur && cur.name === 'home') { TV.refresh(); }
              });
            } }
          ]
        });
      }
    }
  });

  function tile(mark, title, sub, action, autofocus) {
    var t = TV.el('div', 'tv-tile tv-tile--row hl-menu-tile tv-anim-rise', [
      TV.el('div', 'tv-tile-mark', mark),
      TV.el('div', 'hl-tile-text', [TV.el('div', 'tv-tile-title', title), TV.el('div', 'tv-tile-sub', sub)])
    ]);
    t.setAttribute('data-focus', '');
    t.setAttribute('data-action', action);
    t.setAttribute('data-id', action);
    if (autofocus) { t.setAttribute('data-autofocus', ''); }
    return t;
  }

  /* ------------------------------------------------------------ categories */
  TV.screen('cats', {
    render: function (root) {
      var ui = TV.layout(root, {
        sub: L('Выбор темы', 'Pick a topic'),
        right: TV.el('div', 'tv-chip', [L('Лучшая серия', 'Best streak'), TV.el('b', '', String(bestOfAll()))]),
        hints: [['▲ ▼ ◀ ▶', L('выбор', 'choose')], ['OK', L('играть', 'play')], [L('Назад', 'Back'), L('меню', 'menu')]]
      });
      var scroll = TV.el('div', 'tv-scroll hl-cats', null, ui.body);
      var grid = TV.el('div', 'tv-grid tv-grid--3', null, scroll);
      grid.appendChild(catTile('all', L('Всё подряд', 'Everything'), L('Темы меняются каждые три хода', 'The topic changes every three turns'), recOf('all'), true));
      for (var i = 0; i < DATA.categories.length; i++) {
        var c = DATA.categories[i];
        grid.appendChild(catTile(c.id, c.title, nFacts(c.items.length), recOf(c.id), false));
      }
      if (nyOn()) {
        grid.appendChild(catTile(NY_KEY, NY.title, L('Новогодние темы вперемешку', 'Festive topics, mixed'), recOf(NY_KEY), false, true));
        for (var j = 0; j < NY.categories.length; j++) {
          var n = NY.categories[j];
          grid.appendChild(catTile(n.id, n.title, nFacts(n.items.length), recOf(n.id), false, true));
        }
      }
    },
    onShow: function () { redrawOnReturn(this); },
    actions: {
      start: function (el, value) { TV.go('game', { mode: 'endless', cat: value }); }
    }
  });

  function catTile(id, title, sub, rec, autofocus, ny) {
    var t = TV.el('div', 'tv-tile hl-cat' + (ny ? ' hl-cat--ny' : ''), [
      TV.el('div', 'tv-tile-title', title),
      TV.el('div', 'tv-tile-sub', sub),
      TV.el('div', 'hl-cat-rec', rec ? [L('Рекорд', 'Record'), TV.el('b', '', String(rec))] : L('Ещё не играли', 'Not played yet'))
    ]);
    t.setAttribute('data-focus', '');
    t.setAttribute('data-action', 'start');
    t.setAttribute('data-value', id);
    t.setAttribute('data-id', 'cat-' + id);
    if (autofocus) { t.setAttribute('data-autofocus', ''); }
    if (ny) {
      t.appendChild(flake('hl-cat-flake', 64, 'currentColor', 7));
      if (NY_HUES[id] !== undefined) { t.style.setProperty('--ny-hue', String(NY_HUES[id])); } else { t.classList.add('hl-cat--mix'); }
    }
    return t;
  }

  /* ----------------------------------------------------------------- howto */
  TV.screen('howto', {
    render: function (root) {
      var ui = TV.layout(root, { sub: L('Как играть', 'How to play'), hints: [['OK', L('понятно', 'got it')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var how = TV.el('div', 'hl-how', null, ui.body);

      var s1 = step(how, '1', L('Сравни две карточки', 'Compare two cards'), L('Слева — подсказка с точным значением. Справа значение скрыто.', 'The left card shows its exact value. The right one is hidden.'));
      s1.appendChild(mini(L('Эльбрус', 'Ben Nevis'), L('5 642 м', '1,345 m'), false));
      s1.appendChild(mini(L('Монблан', 'Mont Blanc'), '?', true));

      var s2 = step(how, '2', L('Выбери ▲ или ▼ и нажми OK', 'Pick ▲ or ▼ and press OK'), L('Вверх — у правой карточки больше, вниз — меньше. Для дат: позже или раньше.', 'Up if the right card is higher, down if lower. For dates: later or earlier.'));
      var keys = TV.el('div', 'hl-how-keys', null, s2);
      TV.el('div', 'hl-how-key hl-how-key--hi', [arrow(), L('Выше', 'Higher')], keys);
      TV.el('div', 'hl-how-key hl-how-key--lo', [arrow(), L('Ниже', 'Lower')], keys);

      var s3 = step(how, '3', L('Держи серию', 'Keep the streak'), L('Каждый верный ответ — плюс один. Чем длиннее серия, тем ближе значения. Ошибка завершает игру.', 'Every right answer adds one. The longer the streak, the closer the values. A mistake ends the game.'));
      TV.el('div', 'hl-how-streak', ['12', TV.el('small', '', L('подряд', 'in a row'))], s3);

      var row = TV.el('div', 'tv-row tv-row--center tv-mt-3', null, ui.body);
      row.appendChild(TV.button(L('Понятно', 'Got it'), function () { TV.back(); }, 'tv-btn--primary', { autofocus: true }));
    }
  });

  function step(parent, no, title, text) {
    var s = TV.el('div', 'tv-card hl-how-step tv-anim-rise', null, parent);
    TV.el('div', 'hl-how-no', L('Шаг ', 'Step ') + no, s);
    var pic = TV.el('div', 'hl-how-pic', null, s);
    TV.el('h3', '', title, s);
    TV.el('p', '', text, s);
    return pic;
  }
  function mini(name, value, hidden) {
    return TV.el('div', 'hl-mini' + (hidden ? ' hl-mini--q' : ''), [TV.el('div', 'hl-mini-name', name), TV.el('div', 'hl-mini-val', value)]);
  }

  /* -------------------------------------------------------------- settings */
  TV.screen('settings', {
    render: function (root) {
      var ui = TV.layout(root, { sub: L('Настройки', 'Settings'), hints: [['▲ ▼', L('выбор', 'choose')], ['OK', L('изменить', 'change')], [L('Назад', 'Back'), L('меню', 'menu')]] });
      var wrap = TV.el('div', 'hl-set', null, ui.body);
      var main = TV.el('div', 'hl-set-main', null, wrap);

      var ON = L('включён', 'on'), OFF = L('выключен', 'off');
      main.appendChild(langBtn('tv-btn--wide'));
      var snd = TV.button([L('Звук', 'Sound'), TV.el('span', 'tv-btn-note', TV.sound() ? ON : OFF)], function (b) {
        var on = TV.sound(!TV.sound());
        b.querySelector('.tv-btn-note').textContent = on ? ON : OFF;
        if (on) { TV.sfx('good'); }
      }, 'tv-btn--wide tv-btn--left', { autofocus: true, id: 'sound' });
      main.appendChild(snd);

      main.appendChild(TV.button([L('Новогодний режим', 'Festive mode'), TV.el('span', 'tv-btn-note', NY_MODE_NOTE[nyMode()])], function (b) {
        var m = NY_MODES[(NY_MODES.indexOf(nyMode()) + 1) % NY_MODES.length];
        TV.store.set('newyear', m);
        b.querySelector('.tv-btn-note').textContent = NY_MODE_NOTE[m];
        TV.toast(m === 'off' ? L('Новогодние темы спрятаны', 'Festive topics hidden') : (nyOn() ? L('Новогодние темы включены', 'Festive topics on') : L('Новогодние темы появятся 1 декабря', 'Festive topics will appear on 1 December')));
        if (side) { paintSide(); }
      }, 'tv-btn--wide tv-btn--left', { id: 'newyear' }));

      main.appendChild(TV.button([L('Снег', 'Snow'), TV.el('span', 'tv-btn-note', snowOn() ? L('идёт', 'falling') : OFF)], function (b) {
        var on = !snowOn();
        TV.store.set('snow', on);
        b.querySelector('.tv-btn-note').textContent = on ? L('идёт', 'falling') : OFF;
      }, 'tv-btn--wide tv-btn--left', { id: 'snow' }));

      main.appendChild(TV.button(L('Проверить сервер игр', 'Check the game server'), function () {
        checkHub(function (ok) {
          TV.toast(ok ? L('Сервер на связи', 'Server online') : L('Сервер не отвечает', 'The server does not answer'));
          var cur = TV.current();
          if (cur && cur.name === 'settings') { TV.refresh(); }
        });
      }, 'tv-btn--wide tv-btn--left', { id: 'hub' }));

      main.appendChild(TV.button(L('Сбросить рекорды', 'Reset records'), function () {
        TV.dialog({
          title: L('Сбросить рекорды?', 'Reset records?'),
          text: L('Серии по всем темам, статистика и результаты игры дня будут удалены с этого телевизора.', 'Streaks in every topic, statistics and daily results will be deleted from this TV.'),
          buttons: [
            { label: L('Оставить', 'Keep'), primary: true },
            { label: L('Сбросить', 'Reset'), onPick: function () {
              TV.store.remove('rec'); TV.store.remove('stats'); TV.store.remove('daily'); TV.store.remove('dailyStat');
              TV.toast(L('Рекорды сброшены', 'Records reset'));
              TV.refresh();
            } }
          ]
        });
      }, 'tv-btn--wide tv-btn--left', { id: 'reset' }));

      var side = TV.el('div', 'tv-card hl-set-side', null, wrap);
      function paintSide() {
        TV.clear(side);
        TV.el('div', 'tv-eyebrow', L('Данные и сервер', 'Data and server'), side);
        var st = TV.store.get('stats', { games: 0, right: 0, total: 0 });
        kv(side, L('Сервер игр', 'Game server'), !window.Party ? L('нет', 'none') : (!hub.checked ? L('проверяем…', 'checking…') : (hub.ok ? L('на связи', 'online') : L('не отвечает', 'not answering'))));
        kv(side, L('Адрес', 'Address'), window.Party ? Party.url().replace(/^https?:\/\//, '') : '—');
        kv(side, L('Факты', 'Facts'), packSource === 'hub' ? L('свежие, с сервера', 'fresh, from the server') : (packSource === 'cache' ? L('из памяти телевизора', 'saved on this TV') : L('встроенный набор', 'built-in set')));
        kv(side, L('Обновлены', 'Updated'), ruDate(DATA.built));
        kv(side, L('Тем и фактов', 'Topics / facts'), DATA.categories.length + ' / ' + countFacts());
        var m = nyMode();
        kv(side, L('Новогодние темы', 'Festive topics'), m === 'off' ? L('спрятаны', 'hidden') : (m === 'on' ? L('показаны всегда', 'always shown') : (nyOn() ? L('показаны до 15 января', 'shown until 15 January') : L('появятся 1 декабря', 'appear on 1 December'))));
        kv(side, L('Сыграно игр', 'Games played'), String(st.games));
        kv(side, L('Верных ответов', 'Right answers'), st.total ? Math.round(st.right / st.total * 100) + '%' : '—');
      }
      paintSide();
    },
    onShow: function () {
      checkHub(function (ok, changed) {
        var cur = TV.current();
        if (changed && cur && cur.name === 'settings' && !TV.dialogOpen()) { TV.refresh(); }
      });
    }
  });

  function ruDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
    return m ? (EN ? m[3] + '/' + m[2] + '/' + m[1] : m[3] + '.' + m[2] + '.' + m[1]) : '—';
  }
  function kv(parent, k, v) {
    return TV.el('div', 'hl-kv', [TV.el('span', '', k), TV.el('span', '', v)], parent);
  }

  /* ------------------------------------------------------------- solo game */
  TV.screen('game', {
    render: function (root, params) {
      var self = this;
      var daily = params.mode === 'daily';
      var s = self.s = {
        daily: daily, catKey: daily ? 'daily' : params.cat, i: 0, streak: 0, results: [],
        locked: true, cur: null, over: false
      };
      if (daily) {
        s.day = TV.dayNumber();
        s.rounds = HL.plan(BUNDLED.categories, TV.rng('hl-daily-' + s.day), DAILY_N);
      } else {
        var mixNY = params.cat === NY_KEY;
        var one = params.cat === 'all' || mixNY ? null : findCat(params.cat);
        var cats = one ? [one] : (mixNY ? NY.categories : DATA.categories);
        s.rng = TV.rng(params.seed !== undefined ? params.seed : (Date.now() % 2147483647));
        s.run = HL.run(cats, s.rng, { mix: cats.length > 1, seg: 3 });
        s.title = one ? one.title : (mixNY ? NY.title : L('Всё подряд', 'Everything'));
        if (isNYKey(params.cat)) {
          s.ny = true;
          root.classList.add('hl-ny');
          addSnow(root);
        }
      }

      var ui = TV.layout(root, {
        sub: daily ? L('Игра дня № ', 'Daily game No. ') + (s.day + 1) : s.title,
        hints: [['▲ ▼', L('выбор', 'choose')], ['OK', L('ответить', 'answer')], [L('Назад', 'Back'), L('закончить', 'stop')]]
      });
      if (daily) {
        self.steps = TV.el('div', 'tv-steps', null, ui.right);
        self.chip = TV.el('div', 'tv-chip tv-chip--accent', [L('Счёт', 'Score'), TV.el('b', '', '0')], ui.right);
      } else {
        TV.el('div', 'tv-chip', [L('Рекорд', 'Record'), TV.el('b', '', String(recOf(s.catKey)))], ui.right);
        self.chip = TV.el('div', 'tv-chip tv-chip--accent hl-streak', [L('Серия', 'Streak'), TV.el('b', '', '0')], ui.right);
      }

      var q = TV.el('div', 'hl-q', null, ui.body);
      var qt = TV.el('div', 'hl-q-text', null, q);
      self.eyebrow = TV.el('div', 'tv-eyebrow', '', qt);
      self.question = TV.el('h2', '', '', qt);
      self.asof = TV.el('div', 'hl-asof', '', q);
      self.arena = new Arena(ui.body, 'ask');

      self.next(true);
    },

    drawHead: function (r) {
      var s = this.s;
      this.eyebrow.textContent = r.cat.title + (s.daily ? L(' · пара ', ' · pair ') + outOf(s.i + 1, s.rounds.length) : '');
      this.question.textContent = r.cat.q;
      this.asof.textContent = r.cat.asof || '';
      if (s.daily) {
        TV.clear(this.steps);
        for (var i = 0; i < s.rounds.length; i++) {
          var cls = 'tv-step';
          if (i < s.results.length) { cls += s.results[i] ? ' is-good' : ' is-bad'; }
          else if (i === s.i) { cls += ' is-now'; }
          TV.el('div', cls, null, this.steps);
        }
      }
    },

    next: function (first) {
      var self = this, s = self.s, r;
      if (s.daily) {
        r = s.i < s.rounds.length ? s.rounds[s.i] : null;
      } else {
        r = s.run.next(HL.levelFor(s.streak, s.rng));
      }
      if (!r) { self.finish(null); return; }
      s.cur = r;
      self.drawHead(r);
      if (first || r.fresh) {
        self.arena.deal(r);
        TV.focus(self.arena.b.hi, true);
        s.locked = false;
      } else {
        var card = self.arena.slide(r, function () { s.locked = false; });
        TV.focus(card.hi, true);
      }
    },

    actions: {
      pick: function (el, value) {
        var self = this, s = self.s, r = s.cur;
        if (s.locked || !r) { return; }
        s.locked = true;
        var ok = (r.b.v > r.a.v) === (value === 'hi');
        s.results.push(ok);              /* the answer counts from this moment, even if the player leaves mid-reveal */
        if (ok) { s.streak++; }
        self.arena.b.reveal(ok, ok ? L('✓ Верно', '✓ Right') : L('✕ Мимо', '✕ Wrong'), function () {
          self.arena.showSign(r, ok);
          TV.sfx(ok ? 'good' : 'bad');
          self.chip.querySelector('b').textContent = String(s.streak);
          if (ok) { self.chip.classList.remove('tv-anim-pop'); void self.chip.offsetWidth; self.chip.classList.add('tv-anim-pop'); }
          if (s.daily) { self.drawHead(r); }
          TV.after(ok ? 1250 : 1900, function () {
            if (s.daily) {
              s.i++;
              if (s.i >= s.rounds.length) { self.finish(null); } else { self.next(false); }
            } else if (ok) {
              s.i++;
              self.next(false);
            } else {
              self.finish(r);
            }
          });
        });
      }
    },

    /* miss = the round that ended an endless run; null = daily finished or the category ran out */
    finish: function (miss, abandoned) {
      var s = this.s;
      if (s.over) { return; }
      s.over = true;
      var out = { mode: s.daily ? 'daily' : 'endless', cat: s.catKey, title: s.title, score: s.streak, abandoned: !!abandoned, ny: !!s.ny };
      if (s.daily) {
        var right = 0;
        for (var i = 0; i < s.results.length; i++) { if (s.results[i]) { right++; } }
        out.score = right;
        out.total = s.rounds.length;
        out.results = s.results;
        var saved = TV.store.get('daily', null);
        out.first = !(saved && saved.day === s.day);
        if (out.first) {
          TV.store.set('daily', { day: s.day, score: right, results: s.results });
          var ds = TV.store.get('dailyStat', { played: 0, best: 0, run: 0, last: -99 });
          ds.run = ds.last === s.day - 1 ? ds.run + 1 : 1;
          ds.last = s.day;
          ds.played++;
          if (right > ds.best) { ds.best = right; }
          TV.store.set('dailyStat', ds);
          bumpStats(right, s.results.length);
        } else {
          out.firstScore = saved.score;
        }
        out.dailyStat = TV.store.get('dailyStat', { played: 0, best: 0, run: 0 });
      } else {
        out.prev = recOf(s.catKey);
        out.record = saveRec(s.catKey, s.streak);
        out.best = recOf(s.catKey);
        out.cleared = !miss && !abandoned;
        if (miss) {
          out.miss = { fmt: miss.cat.fmt, a: miss.a.name, av: miss.a.v, b: miss.b.name, bv: miss.b.v };
        }
        out.stats = bumpStats(s.streak, s.results.length);
      }
      TV.replace('result', out);
    },

    onKey: function (key) {
      var self = this, s = self.s;
      if (key === TV.KEY.BACK) {
        if (s.over) { return true; }
        TV.dialog({
          title: L('Закончить игру?', 'Stop the game?'),
          text: s.daily ? L('Результат игры дня не сохранится — её можно будет начать заново.', 'The daily result will not be saved — you can start it again.')
            : (s.streak > 0 ? L('Серия из ' + s.streak + ' засчитается и игра завершится.', 'Your streak of ' + s.streak + ' counts and the game ends.') : L('Игра завершится.', 'The game ends.')),
          buttons: [
            { label: L('Продолжить', 'Keep playing'), primary: true },
            { label: L('Закончить', 'Stop'), onPick: function () {
              if (s.daily || s.streak === 0) { s.over = true; TV.back(); } else { self.finish(null, true); }
            } }
          ]
        });
        return true;
      }
      if (s.locked) { return true; }       /* swallow keys during the reveal and the slide */
      return false;
    }
  });

  /* ---------------------------------------------------------------- result */
  TV.screen('result', {
    render: function (root, p) {
      var daily = p.mode === 'daily';
      var ui = TV.layout(root, {
        sub: daily ? L('Игра дня · итог', 'Daily game · result') : (p.title || L('Итог', 'Result')),
        bodyClass: 'tv-body--middle',
        hints: [['◀ ▶', L('выбор', 'choose')], ['OK', L('открыть', 'open')], [L('Назад', 'Back'), L('меню', 'menu')]]
      });
      var res = TV.el('div', 'hl-res tv-anim-rise', null, ui.body);
      var stats = TV.el('div', 'tv-stats tv-mt-3', null, ui.body);
      var row = TV.el('div', 'tv-row tv-row--center tv-mt-3', null, ui.body);

      if (daily) {
        TV.el('div', 'tv-eyebrow', p.first ? L('Игра дня пройдена', 'Daily game done') : L('Повторная попытка — в зачёт идёт первая', 'A replay — only the first try counts'), res);
        var sc = TV.el('div', 'tv-result-score', String(p.score), res);
        TV.el('small', '', '/ ' + p.total, sc);
        var steps = TV.el('div', 'tv-steps hl-res-steps', null, res);
        for (var i = 0; i < p.results.length; i++) { TV.el('div', 'tv-step ' + (p.results[i] ? 'is-good' : 'is-bad'), null, steps); }
        TV.el('div', 'tv-result-note', dailyVerdict(p.score, p.total), res);
        stats.appendChild(stat(outOf(String(p.first ? p.score : p.firstScore), p.total), L('в зачёте сегодня', 'counts today')));
        stats.appendChild(stat(outOf(String(p.dailyStat.best), p.total), L('лучший результат', 'best result')));
        stats.appendChild(stat(String(p.dailyStat.run), plural(p.dailyStat.run, 'день подряд', 'дня подряд', 'дней подряд', 'day in a row', 'days in a row')));
        row.appendChild(TV.button(L('Свободная игра', 'Free play'), function () { TV.replace('cats'); }, 'tv-btn--primary', { autofocus: true, id: 'free' }));
        row.appendChild(TV.button(L('В меню', 'Menu'), function () { TV.back(); }, '', { id: 'menu' }));
        TV.sfx(p.score >= 6 ? 'win' : 'bad');
      } else {
        if (p.ny) {
          root.classList.add('hl-ny');
          addSnow(root);
          TV.el('div', 'hl-res-ny', [flake('hl-res-ny-flake', 44, 'currentColor', 8), greeting()], res);
        }
        TV.el('div', 'tv-eyebrow', p.record ? L('Новый рекорд!', 'New record!') : (p.cleared ? L('Тема пройдена целиком', 'Topic cleared!') : (p.abandoned ? L('Игра остановлена', 'Game stopped') : L('Серия оборвалась', 'The streak is over'))), res);
        TV.el('div', 'tv-result-score', String(p.score), res);
        TV.el('div', 'hl-res-label', plural(p.score, 'верный ответ подряд', 'верных ответа подряд', 'верных ответов подряд', 'right answer in a row', 'right answers in a row'), res);
        if (p.miss) {
          TV.el('div', 'hl-res-miss', [
            L('Подвела пара:  ', 'Tripped up by:  '), TV.el('b', '', p.miss.a), ' — ' + HL.text(p.miss.av, p.miss.fmt) + ',  ',
            TV.el('b', '', p.miss.b), ' — ' + HL.text(p.miss.bv, p.miss.fmt)
          ], res);
        } else {
          TV.el('div', 'hl-res-miss', p.cleared ? L('Факты в этой теме закончились. Вот это серия!', 'You ran out of facts in this topic. What a streak!') : endlessVerdict(p.score), res);
        }
        stats.appendChild(stat(String(p.best), L('рекорд темы', 'topic record')));
        stats.appendChild(stat(String(p.stats.games), plural(p.stats.games, 'игра сыграна', 'игры сыграно', 'игр сыграно', 'game played', 'games played')));
        stats.appendChild(stat(p.stats.total ? Math.round(p.stats.right / p.stats.total * 100) + '%' : '—', L('верных ответов', 'right answers')));
        row.appendChild(TV.button(L('Ещё раз', 'Play again'), function () { TV.replace('game', { mode: 'endless', cat: p.cat }); }, 'tv-btn--primary', { autofocus: true, id: 'again' }));
        row.appendChild(TV.button(L('Другая тема', 'Another topic'), function () { TV.back(); }, '', { id: 'other' }));
        row.appendChild(TV.button(L('В меню', 'Menu'), function () { TV.home(); }, '', { id: 'menu' }));
        TV.sfx(p.record || p.cleared ? 'win' : 'bad');
      }
    }
  });

  function stat(value, label) {
    return TV.el('div', 'tv-stat', [TV.el('div', 'tv-stat-value', value), TV.el('div', 'tv-stat-label', label)]);
  }
  function dailyVerdict(score, total) {
    if (score === total) { return L('Без единой ошибки. Снимаем шляпу!', 'Not a single mistake. Hats off!'); }
    if (score >= 8) { return L('Отличный результат!', 'Great result!'); }
    if (score >= 6) { return L('Хорошо. Завтра будет новый выпуск.', 'Good. A new one comes tomorrow.'); }
    if (score >= 4) { return L('Неплохо, но интуиция сегодня подводила.', 'Not bad, but your hunches let you down today.'); }
    return L('Бывает. Завтра повезёт больше.', 'It happens. Better luck tomorrow.');
  }
  function endlessVerdict(score) {
    if (score >= 15) { return L('Впечатляющая серия.', 'An impressive streak.'); }
    if (score >= 7) { return L('Хорошая серия!', 'A good streak!'); }
    if (score >= 1) { return L('Начало положено.', 'A good start.'); }
    return L('Попробуй ещё раз.', 'Have another go.');
  }

  /* =================================================================== party */
  var PT = { room: null, code: '', joinUrl: '', status: '', lost: false, st: null, answers: {}, asked: {}, live: false, endsAt: 0, resumable: false, listener: null };

  function ptNotify(what, arg) { if (PT.listener) { PT.listener(what, arg); } }
  function ptSave() { TV.store.set('party', PT.st); }
  function ptFresh(code) { return { code: code, phase: 'lobby', round: 0, plan: null, scores: {}, names: {}, cat: 'all', qid: null, last: {} }; }
  function ptScore(id) { return PT.st.scores[id] || 0; }
  function ptRanked() {
    var list = PT.room ? PT.room.players().slice() : [];
    var order = {};
    for (var i = 0; i < list.length; i++) { order[list[i].id] = i; }
    list.sort(function (a, b) { return (ptScore(b.id) - ptScore(a.id)) || (order[a.id] - order[b.id]); });
    return list;
  }
  function ptCatTitle() {
    if (PT.st.cat === NY_KEY) { return NY.title; }
    var c = PT.st.cat === 'all' ? null : findCat(PT.st.cat);
    return c ? c.title : L('Всё подряд', 'Everything');
  }
  function ptRound(i) {
    var raw = PT.st.plan && PT.st.plan[i];
    if (!raw) { return null; }
    var cat = findCat(raw.c) || findCat(raw.c, BUNDLED.categories);
    return cat ? { cat: cat, a: raw.a, b: raw.b, fresh: raw.fresh } : null;
  }
  function ptNewPlan() {
    var mixNY = PT.st.cat === NY_KEY;
    var one = PT.st.cat === 'all' || mixNY ? null : findCat(PT.st.cat);
    var plan = HL.plan(one ? [one] : (mixNY ? NY.categories : DATA.categories), TV.rng(Date.now() % 2147483647), PARTY_N);
    var out = [];
    for (var i = 0; i < plan.length; i++) { out.push({ c: plan[i].cat.id, a: plan[i].a, b: plan[i].b, fresh: plan[i].fresh }); }
    PT.st.plan = out;
    PT.st.round = 0;
    PT.st.scores = {};
    PT.st.last = {};
    PT.st.phase = 'question';
    ptSave();
  }

  function ptLobbyView() { return { type: 'lobby', header: NAME, text: L('Смотри на телевизор — скоро начнём', 'Watch the TV — starting soon') }; }

  function ptQuestionView(p, r, seconds) {
    return {
      type: 'choice', id: PT.st.qid,
      header: L('Раунд ', 'Round ') + outOf(PT.st.round + 1, PT.st.plan.length),
      score: ptScore(p.id) + L(' очк.', ' pts'),
      title: r.cat.title,
      text: r.a.name + ': ' + HL.text(r.a.v, r.cat.fmt) + '. ' + r.b.name + ' — ' + r.cat.hi.toLowerCase() + L(' или ', ' or ') + r.cat.lo.toLowerCase() + '?',
      options: [{ id: 'hi', text: '▲ ' + r.cat.hi, color: 'orange' }, { id: 'lo', text: '▼ ' + r.cat.lo, color: 'blue' }],
      timer: { seconds: seconds }
    };
  }

  /* what a phone should see right now (new player, or a player the hub has nothing for) */
  function ptSendCurrent(p) {
    var st = PT.st;
    if (!PT.room || !st) { return; }
    if (st.phase === 'lobby' || !st.plan) { PT.room.send(p.id, ptLobbyView()); return; }
    if (st.phase === 'final') { ptSendFinal(p); return; }
    if (PT.live) {
      if (PT.asked[p.id]) { return; }                     /* a rejoin: the hub still shows their view */
      var left = Math.floor((PT.endsAt - Date.now()) / 1000);
      var r = ptRound(st.round);
      if (left >= 4 && r) {
        PT.asked[p.id] = true;
        PT.room.send(p.id, ptQuestionView(p, r, left));
        return;
      }
    }
    if (PT.asked[p.id]) { return; }
    PT.room.send(p.id, {
      type: 'message', header: NAME, title: L('Ты в игре!', 'You’re in!'), score: ptScore(p.id) + L(' очк.', ' pts'),
      text: PT.resumable ? L('Игра скоро продолжится — смотри на телевизор.', 'The game continues soon — watch the TV.') : L('Раунд уже идёт — подключишься со следующего.', 'A round is on — you join from the next one.')
    });
  }

  function ptSendFinal(p) {
    var list = ptRanked(), place = 0;
    for (var i = 0; i < list.length; i++) { if (list[i].id === p.id) { place = i + 1; } }
    PT.room.send(p.id, {
      type: 'message', header: NAME + L(' · итоги', ' · results'), state: place === 1 ? 'good' : 'neutral',
      icon: String(place || '–'), title: place === 1 ? L('Победа!', 'You won!') : L(place + '-е место', ordinal(place) + ' place'),
      text: ptScore(p.id) + ' ' + nPoints(ptScore(p.id)), score: ptScore(p.id) + L(' очк.', ' pts')
    });
  }

  function ptOpen() {
    if (PT.room) { return; }
    PT.lost = false;
    PT.room = Party.host({ game: GAME, title: NAME }, {
      onReady: function (info) {
        var saved = TV.store.get('party', null);
        var old = PT.code;
        PT.code = info.code;
        PT.joinUrl = info.joinUrl;
        if (PT.st && PT.st.code === info.code) {
          /* the same room after a reconnect: nothing to do */
        } else if (info.resumed && saved && saved.code === info.code) {
          PT.st = saved;
          PT.resumable = !!(saved.plan && saved.phase !== 'lobby');
        } else {
          PT.st = ptFresh(info.code);
          PT.resumable = false;
          PT.live = false;
          ptSave();
          if (old && old !== info.code) { TV.toast(L('Комната создана заново — код изменился', 'A new room was created — the code has changed')); ptNotify('lost'); }
        }
        ptNotify('ready');
      },
      onJoin: function (p) {
        if (!PT.st) { return; }
        PT.st.names[p.id] = p.name;
        ptSave();
        ptSendCurrent(p);
        ptNotify('players');
      },
      onLeave: function (p) { ptNotify('players', p); },
      onRejoin: function (p) { ptNotify('players', p); },
      onPlayers: function () { ptNotify('players'); },
      onEvent: function (p, ev) {
        if (!PT.live || !PT.st || ev.view_id !== PT.st.qid || ev.type !== 'answer' || PT.answers[p.id]) { return; }
        PT.answers[p.id] = { v: ev.value, ms: ev.ms };
        ptNotify('answer', p);
      },
      onStatus: function (s) { PT.status = s; ptNotify('status'); },
      onError: function (e) {
        if (e && e.code === 'replaced') { TV.toast(L('Эта комната открыта на другом экране', 'This room is open on another screen')); }
        ptNotify('status');
      }
    });
  }

  function ptClose() {
    if (PT.room) { try { PT.room.close(); } catch (e) { /* the hub may be gone */ } }
    PT.room = null; PT.st = null; PT.code = ''; PT.joinUrl = ''; PT.live = false; PT.resumable = false;
    TV.store.remove('party');
  }

  /* ----------------------------------------------------------------- lobby */
  TV.screen('party', {
    render: function (root) {
      var self = this;
      ptOpen();
      var st = PT.st;
      var ui = TV.layout(root, {
        sub: L('Игра с телефонами', 'Playing with phones'),
        hints: [['◀ ▶', L('выбор', 'choose')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('закрыть комнату', 'close the room')]]
      });
      self.statusChip = TV.el('div', 'tv-chip', '', ui.right);
      var wrap = TV.el('div', 'hl-lobby', null, ui.body);

      var join = TV.el('div', 'hl-join', null, wrap);
      if (PT.code) {
        var qr = TV.el('div', 'hl-qr', null, join);
        qr.appendChild(Party.qr(PT.joinUrl, 380, { margin: 2 }));
        TV.el('div', 'hl-code-label', L('Код комнаты', 'Room code'), join);
        TV.el('div', 'hl-code', PT.code, join);
        TV.el('div', 'hl-url', [L('или открой ', 'or open '), TV.el('b', '', Party.url().replace(/^https?:\/\//, '')), L(' и введи код', ' and enter the code')], join);
      } else {
        TV.el('div', 'hl-qr hl-qr--off', PT.status === 'offline' ? L('Сервер не отвечает. Пробуем подключиться снова…', 'The server does not answer. Trying again…') : L('Создаём комнату…', 'Creating the room…'), join);
      }

      var main = TV.el('div', 'hl-lobby-main', null, wrap);
      var players = PT.room ? PT.room.players() : [];
      TV.el('div', 'tv-eyebrow', players.length ? L('В комнате: ', 'In the room: ') + nPlayers(players.length) : L('Ждём игроков', 'Waiting for players'), main);
      TV.el('h2', 'tv-h2', PT.resumable ? L('Игра прервалась — можно продолжить', 'The game was interrupted — you can carry on') : L('Наведи камеру телефона на QR-код', 'Point your phone camera at the QR code'), main);
      var box = TV.el('div', 'tv-chips hl-players', null, main);
      if (!players.length) {
        TV.el('p', 'tv-lead', L('Телефоны должны быть в той же сети Wi-Fi, что и телевизор. Приложение не нужно — игра откроется в браузере.', 'Phones must be on the same Wi-Fi as the TV. No app needed — the game opens in the browser.'), box);
      }
      for (var i = 0; i < players.length; i++) {
        TV.el('div', 'hl-player' + (players[i].online ? '' : ' is-off'), [TV.el('i'), players[i].name], box);
      }

      var actions = TV.el('div', 'hl-lobby-actions', null, main);
      var can = !!(st && players.length);
      var start;
      if (PT.resumable && st) {
        start = TV.button(L('Продолжить · раунд ', 'Continue · round ') + outOf(Math.min(st.round + 1, st.plan.length), st.plan.length), function () {
          PT.resumable = false;
          if (st.phase === 'final') { TV.go('pfinal'); return; }
          if (st.phase === 'reveal') { st.round++; }
          if (st.round >= st.plan.length) { st.phase = 'final'; ptSave(); TV.go('pfinal'); return; }
          TV.go('pgame');
        }, 'tv-btn--primary', { autofocus: true, id: 'start' });
        actions.appendChild(start);
        actions.appendChild(TV.button(L('Новая игра', 'New game'), function () {
          PT.resumable = false;
          PT.st.phase = 'lobby'; PT.st.plan = null; PT.st.scores = {};
          ptSave();
          if (PT.room) { PT.room.send('all', ptLobbyView()); }
          TV.refresh();
        }, '', { id: 'fresh' }));
      } else {
        start = TV.button(can ? L('Начать игру', 'Start the game') : L('Нужен хотя бы один игрок', 'At least one player needed'), function () {
          if (!PT.st || !PT.room || !PT.room.players().length) { TV.toast(L('Сначала подключите хотя бы один телефон', 'Connect at least one phone first')); return; }
          ptNewPlan();
          TV.go('pgame');
        }, 'tv-btn--primary' + (can ? '' : ' is-dim'), { autofocus: true, id: 'start' });
        actions.appendChild(start);
        actions.appendChild(TV.button([L('Тема', 'Topic'), TV.el('span', 'tv-btn-note', st ? ptCatTitle() : '—')], function () {
          if (!PT.st) { return; }
          var ids = ['all'];
          if (nyOn()) { ids.push(NY_KEY); }
          for (var k = 0; k < DATA.categories.length; k++) { ids.push(DATA.categories[k].id); }
          var at = ids.indexOf(PT.st.cat);
          PT.st.cat = ids[(at + 1) % ids.length];
          ptSave();
          TV.refresh();
        }, '', { id: 'cat' }));
      }
      self.paintStatus();
    },

    paintStatus: function () {
      if (!this.statusChip) { return; }
      var s = PT.status;
      this.statusChip.textContent = s === 'connected' ? L('Сервер на связи', 'Server online') : (s === 'offline' ? L('Нет связи с сервером', 'No connection to the server') : L('Подключаемся…', 'Connecting…'));
      this.statusChip.className = 'tv-chip' + (s === 'connected' ? ' tv-chip--accent' : '');
    },

    onShow: function () {
      var self = this;
      PT.listener = function (what) {
        var cur = TV.current();
        if (!cur || cur.name !== 'party') { return; }
        if (what === 'status' && PT.code) { self.paintStatus(); return; }
        if (!TV.dialogOpen()) { TV.refresh(); } else { self.dirty = true; }
      };
      if (PT.st && PT.st.phase !== 'lobby' && !PT.resumable && PT.room) {
        /* came back from a game: everybody returns to the waiting room */
        PT.st.phase = 'lobby'; PT.st.plan = null; PT.live = false;
        ptSave();
        PT.room.send('all', ptLobbyView());
      }
      TV.refresh();
    },
    onHide: function () { PT.listener = null; },

    onKey: function (key) {
      var self = this;
      if (key === TV.KEY.BACK) {
        TV.dialog({
          title: L('Закрыть комнату?', 'Close the room?'),
          text: L('Телефоны отключатся, счёт этой игры пропадёт.', 'The phones will be disconnected and the scores of this game lost.'),
          onClose: function () { if (self.dirty) { self.dirty = false; TV.refresh(); } },
          buttons: [
            { label: L('Остаться', 'Stay'), primary: true, onPick: function () { if (self.dirty) { self.dirty = false; TV.refresh(); } } },
            { label: L('Закрыть комнату', 'Close the room'), onPick: function () { ptClose(); TV.back(); } }
          ]
        });
        return true;
      }
      return false;
    }
  });

  /* ------------------------------------------------------------ party game */
  TV.screen('pgame', {
    render: function (root) {
      var self = this;
      var st = PT.st;
      self.timer = null;
      self.revealed = false;
      var ui = TV.layout(root, {
        sub: L('Игра с телефонами', 'Playing with phones'),
        hints: [['OK', L('дальше', 'next')], [L('Назад', 'Back'), L('прервать игру', 'stop the game')]]
      });
      self.roundChip = TV.el('div', 'tv-chip', '', ui.right);
      TV.el('div', 'tv-chip tv-chip--accent', [L('Код', 'Code'), TV.el('b', '', PT.code)], ui.right);

      var pg = TV.el('div', 'hl-pg', null, ui.body);
      var main = TV.el('div', 'hl-pg-main', null, pg);
      var q = TV.el('div', 'hl-q', null, main);
      var qt = TV.el('div', 'hl-q-text', null, q);
      self.eyebrow = TV.el('div', 'tv-eyebrow', '', qt);
      self.question = TV.el('h2', '', '', qt);
      self.arenaWrap = TV.el('div', 'tv-mt-1', null, main);
      if (st && isNYKey(st.cat)) { root.classList.add('hl-ny'); addSnow(root, 26); }
      self.arena = new Arena(self.arenaWrap, 'wait');

      var side = TV.el('div', 'hl-pg-side', null, pg);
      var tm = TV.el('div', 'hl-pg-timer', null, side);
      self.num = TV.el('div', 'tv-num tv-num--m', '', tm);
      self.numLabel = TV.el('div', 'tv-small tv-dim', '', tm);
      self.bar = TV.el('div', 'tv-progress tv-mt-1', [TV.el('div', 'tv-progress-bar')], side);
      self.board = TV.el('div', 'hl-board', null, side);
      var nx = TV.el('div', 'hl-pg-next', null, side);
      self.nextBtn = TV.button(L('Показать ответ', 'Show the answer'), function () { self.onNext(); }, 'tv-btn--primary', { autofocus: true, id: 'next' });
      nx.appendChild(self.nextBtn);

      if (!st || !st.plan || !ptRound(st.round)) { TV.after(0, function () { TV.back(); }); return; }
      self.ask(true);
    },

    onShow: function () {
      var self = this;
      PT.listener = function (what) {
        if (what === 'lost') { PT.live = false; TV.back(); return; }
        if (what === 'answer' || what === 'players') {
          self.drawBoard();
          self.maybeReveal();
        }
      };
    },
    onHide: function () { PT.listener = null; },

    ask: function (first) {
      var self = this, st = PT.st;
      if (PT.room && PT.room.vote()) { PT.room.nextVote(null); }
      var r = ptRound(st.round);
      self.r = r;
      self.revealed = false;
      PT.answers = {};
      PT.asked = {};
      st.qid = 'r' + st.round + '-' + (Date.now() % 100000000).toString(36);
      st.phase = 'question';
      st.last = {};
      ptSave();
      PT.live = true;
      PT.endsAt = Date.now() + PARTY_SECONDS * 1000;

      self.roundChip.textContent = L('Раунд ', 'Round ') + outOf(st.round + 1, st.plan.length);
      self.eyebrow.textContent = r.cat.title + (r.cat.asof ? ' · ' + r.cat.asof : '');
      self.question.textContent = r.cat.q;
      if (first || r.fresh) { self.arena.deal(r); } else { self.arena.slide(r); }

      var players = PT.room.players();
      for (var i = 0; i < players.length; i++) {
        PT.asked[players[i].id] = true;
        PT.room.send(players[i].id, ptQuestionView(players[i], r, PARTY_SECONDS));
      }

      self.nextBtn.textContent = L('Показать ответ', 'Show the answer');
      self.num.classList.remove('is-urgent');
      self.bar.classList.remove('is-urgent', 'is-hidden');
      self.numLabel.textContent = L('секунд на ответ', 'seconds to answer');
      if (self.timer) { self.timer.stop(); }
      self.timer = TV.countdown(PARTY_SECONDS, function (left) {
        self.num.textContent = String(left);
        self.bar.style.setProperty('--p', String(left / PARTY_SECONDS));
        if (left <= 5) {
          self.num.classList.add('is-urgent');
          self.bar.classList.add('is-urgent');
          if (left > 0) { TV.sfx('tick'); }
        }
      }, function () { self.reveal(); });
      self.drawBoard();
    },

    maybeReveal: function () {
      var self = this;
      if (!PT.live || self.pending) { return; }
      var players = PT.room.players(), online = 0, done = 0;
      for (var i = 0; i < players.length; i++) {
        if (PT.answers[players[i].id]) { done++; online++; }
        else if (players[i].online && PT.asked[players[i].id]) { online++; }
      }
      if (online > 0 && done >= online) {
        self.pending = TV.after(450, function () { self.pending = null; self.reveal(); });
      }
    },

    reveal: function () {
      var self = this, st = PT.st, r = self.r;
      if (!PT.live) { return; }
      PT.live = false;
      self.revealed = true;
      if (self.timer) { self.timer.stop(); }
      var right = r.b.v > r.a.v ? 'hi' : 'lo';
      var players = PT.room.players(), nOk = 0, nAns = 0, i, p, a;
      st.last = {};
      for (i = 0; i < players.length; i++) {
        p = players[i];
        a = PT.answers[p.id];
        if (!a) { continue; }
        nAns++;
        var ok = a.v === right;
        var delta = 0;
        if (ok) {
          nOk++;
          var ms = Math.max(0, Math.min(PARTY_SECONDS * 1000, Number(a.ms) || 0));
          delta = 100 + Math.round(50 * (1 - ms / (PARTY_SECONDS * 1000)));
          st.scores[p.id] = ptScore(p.id) + delta;
        }
        st.last[p.id] = { ok: ok, delta: delta };
      }
      st.phase = 'reveal';
      ptSave();
      var rightText = (right === 'hi' ? r.cat.hi : r.cat.lo) + ': ' + HL.text(r.b.v, r.cat.fmt);
      for (i = 0; i < players.length; i++) {
        p = players[i];
        if (!PT.asked[p.id]) { continue; }
        var l = st.last[p.id];
        PT.room.update(p.id, {
          reveal: { correct: right, text: l && l.ok ? '+' + l.delta + ' ' + nPoints(l.delta) : rightText },
          score: ptScore(p.id) + L(' очк.', ' pts')
        });
      }

      self.num.classList.remove('is-urgent');
      self.bar.classList.add('is-hidden');
      self.num.textContent = nAns ? nOk + '/' + nAns : '—';
      self.numLabel.textContent = nAns ? L('ответили верно', 'got it right') : L('никто не ответил', 'nobody answered');
      self.nextBtn.textContent = st.round + 1 >= st.plan.length ? L('Итоги', 'Results') : L('Дальше', 'Next');
      /* 1.1.0: the same button on the phones; a majority moves on */
      var asked = [], aid;
      for (aid in PT.asked) { if (PT.asked.hasOwnProperty(aid)) { asked.push(aid); } }
      var nv = PT.room.nextVote({ key: st.qid + ':next', players: asked, text: self.nextBtn.textContent,
        onPass: function () { if (self.revealed && PT.st && PT.st.phase === 'reveal') { self.onNext(); } } });
      if (nv) { self.nextBtn.parentNode.appendChild(nv.badge()); }
      self.arena.b.reveal(null, (right === 'hi' ? '▲ ' + r.cat.hi : '▼ ' + r.cat.lo), function () {
        self.arena.showSign(r, null);
        TV.sfx(nOk ? 'good' : 'bad');
        self.drawBoard();
      });
      self.drawBoard();
    },

    onNext: function () {
      var self = this, st = PT.st;
      if (PT.live) { self.reveal(); return; }
      if (!self.revealed) { return; }
      st.round++;
      if (st.round >= st.plan.length || !ptRound(st.round)) {
        st.phase = 'final';
        ptSave();
        TV.replace('pfinal');
        return;
      }
      self.ask(false);
    },

    drawBoard: function () {
      var self = this, st = PT.st;
      if (!st || !PT.room) { return; }
      TV.clear(self.board);
      var list = ptRanked();
      var MAX = 6;
      var show = list.length > MAX ? MAX - 1 : list.length;
      for (var i = 0; i < show; i++) {
        var p = list[i], a = PT.answers[p.id], l = st.last[p.id];
        var mark = '', mcls = 'hl-row-mark';
        if (self.revealed) {
          if (l) { mark = l.ok ? '✓' : '✕'; mcls += l.ok ? ' is-ok' : ' is-no'; } else { mark = '–'; }
        } else if (a) { mark = '●'; mcls += ' is-in'; } else { mark = '…'; }
        TV.el('div', 'hl-row' + (p.online ? '' : ' is-off'), [
          TV.el('div', 'hl-row-pos', String(i + 1)),
          TV.el('div', 'hl-row-name', p.name),
          self.revealed && l && l.delta ? TV.el('div', 'hl-row-delta', '+' + l.delta) : null,
          TV.el('div', mcls, mark),
          TV.el('div', 'hl-row-score', String(ptScore(p.id)))
        ], self.board);
      }
      if (list.length > show) {
        var rest = 0, restDone = 0;
        for (var j = show; j < list.length; j++) { rest++; if (PT.answers[list[j].id]) { restDone++; } }
        TV.el('div', 'hl-row', [
          TV.el('div', 'hl-row-name tv-dim', L('и ещё ', 'and ') + nPlayers(rest) + L('', ' more')),
          self.revealed ? null : TV.el('div', 'hl-row-score', restDone + '/' + rest)
        ], self.board);
      }
      if (!list.length) { TV.el('p', 'tv-text tv-dim', L('Игроков нет. Подключитесь по коду ', 'No players. Join with the code ') + PT.code + '.', self.board); }
    },

    onKey: function (key) {
      if (key === TV.KEY.BACK) {
        TV.dialog({
          title: L('Прервать игру?', 'Stop the game?'),
          text: L('Все вернутся в комнату ожидания, счёт этой игры пропадёт. Комната останется открытой.', 'Everyone goes back to the waiting room and the scores of this game are lost. The room stays open.'),
          buttons: [
            { label: L('Продолжить', 'Continue'), primary: true },
            { label: L('Прервать', 'Stop'), onPick: function () { PT.live = false; TV.back(); } }
          ]
        });
        return true;
      }
      return false;
    }
  });

  /* ----------------------------------------------------------- party final */
  TV.screen('pfinal', {
    render: function (root) {
      var ui = TV.layout(root, {
        sub: L('Игра с телефонами · итоги', 'Playing with phones · results'),
        bodyClass: 'tv-body--center',
        hints: [['◀ ▶', L('выбор', 'choose')], ['OK', L('нажать', 'press')], [L('Назад', 'Back'), L('в комнату', 'to the room')]]
      });
      TV.el('div', 'tv-chip tv-chip--accent', [L('Код', 'Code'), TV.el('b', '', PT.code)], ui.right);
      var list = ptRanked();
      var pod = TV.el('div', 'hl-podium tv-anim-rise', null, ui.body);
      var order = [1, 0, 2];
      for (var k = 0; k < order.length; k++) {
        var p = list[order[k]];
        if (!p) { continue; }
        TV.el('div', 'hl-pod hl-pod--' + (order[k] + 1), [
          TV.el('div', 'hl-pod-name', p.name),
          TV.el('div', 'hl-pod-score', HL.group(ptScore(p.id)) + ' ' + nPoints(ptScore(p.id))),
          TV.el('div', 'hl-pod-block', String(order[k] + 1))
        ], pod);
      }
      if (!list.length) { TV.el('p', 'tv-lead', L('Игроки отключились — итогов нет.', 'The players left — no results.'), pod); }
      if (list.length > 3) {
        var rest = [];
        for (var i = 3; i < list.length && i < 12; i++) { rest.push((i + 1) + '. ' + list[i].name + ' — ' + ptScore(list[i].id)); }
        TV.el('div', 'hl-rest', rest.join('   ·   '), ui.body);
      }
      var row = TV.el('div', 'tv-row tv-row--center hl-final-actions', null, ui.body);
      row.appendChild(TV.button(L('Сыграть ещё', 'Play again'), function () {
        if (!PT.room || !PT.room.players().length) { TV.toast(L('Нет подключённых игроков', 'No players connected')); return; }
        ptNewPlan();
        TV.replace('pgame');
      }, 'tv-btn--primary', { autofocus: true, id: 'again' }));
      row.appendChild(TV.button(L('В комнату', 'To the room'), function () { TV.back(); }, '', { id: 'lobby' }));

      if (PT.room) {
        if (PT.room.vote()) { PT.room.nextVote(null); }
        for (var j = 0; j < list.length; j++) { ptSendFinal(list[j]); }
        /* 1.1.0: both choices on the phones too; the first to get a majority wins */
        var nv = PT.room.voteButtons([row.children[0], row.children[1]], { key: 'pfinal' });
        if (nv) { row.appendChild(TV.el('div', 'hl-vote', [nv.badge()])); }
      }
      TV.sfx('win');
    },
    onShow: function () {
      PT.listener = function (what) { if (what === 'lost') { TV.back(); } };
    },
    onHide: function () { PT.listener = null; }
  });

  TV.go('home');
})();
