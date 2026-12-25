/* Хронология — лента времени. Ядро, данные и одиночные режимы.
   Режим с телефонами — в party-mode.js. ES5, без зависимостей кроме tvkit.js и party.js. */
(function () {
  'use strict';

  var K = TV.KEY;
  var PACK = 'timeline_events';
  var PACK_VERSION = 2;       /* 2: строгий отбор (без «пактов» и нишевых битв), зал «Спорт» заменён на «Русские реалити» */
  var LIVES = 3;
  var DAILY_N = 10;
  var THIS_YEAR = new Date().getFullYear();

  /* геометрия ленты (px сцены 1920) */
  var CX = 960, CARD_W = 372, CARD_GAP = 24, SLOT_W = 190;
  var MAP_W = 1728;

  TV.init({ id: 'timeline', title: 'Хронология' });

  /* ================================================================ данные */
  var CATS = [];              /* [{id, name}] — залы, кроме «Всё вместе» */
  var CAT_NAME = { all: 'Всё вместе' };
  var BASE = [];              /* проверенный встроенный набор */
  var POOL = [];              /* встроенный + с хаба */
  var SRC = { source: 'bundled', bundled: 0, extra: 0, loaded: false };
  var HUB = { ok: null, checking: false };
  var HOME = null;            /* определение главного экрана (он живёт всё время работы приложения) */
  var NY = [];                /* «Новогодний зал» — сезонный набор, отдельно от POOL (не попадает во «Всё вместе» и в игру дня) */
  var NY_ID = 'newyear';
  var NY_DATA = window.TIMELINE_NEWYEAR || { category: { id: NY_ID, name: 'Новогодний зал' }, themes: {}, items: [], decks: [] };
  var NY_DECKS = NY_DATA.decks;
  var NY_N = 10;              /* карт в новогодней игре (плюс стартовая) */

  function norm(s) { return String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/g, ' ').replace(/^\s+|\s+$/g, ''); }

  /* Защита от мусора: карта не должна выдавать год и обязана помещаться на этикетку. */
  function clean(it, catOk) {
    if (!it || typeof it !== 'object') { return null; }
    var t = typeof it.t === 'string' ? it.t.replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '') : '';
    var d = typeof it.d === 'string' ? it.d.replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '') : '';
    var y = it.y;
    if (t.length < 3 || t.length > 80 || d.length > 70) { return null; }
    if (typeof y !== 'number' || y !== Math.floor(y) || y === 0 || y < -4000 || y > THIS_YEAR) { return null; }
    if (!catOk[it.c]) { return null; }
    var both = t + ' ' + d;
    if (/\d{4}/.test(both)) { return null; }
    if (new RegExp('(^|[^0-9])' + Math.abs(y) + '([^0-9]|$)').test(both)) { return null; }
    if (!/[А-Яа-яЁё]/.test(both)) { return null; }
    var out = { id: String(it.id || ('x-' + norm(t))), t: t, y: y, c: it.c };
    if (d) { out.d = d; }
    return out;
  }

  function setBase(data) {
    var ok = {}, i, it;
    CATS = [];
    for (i = 0; i < data.categories.length; i++) {
      CATS.push({ id: data.categories[i].id, name: data.categories[i].name });
      CAT_NAME[data.categories[i].id] = data.categories[i].name;
      ok[data.categories[i].id] = true;
    }
    BASE = [];
    for (i = 0; i < data.items.length; i++) {
      it = clean(data.items[i], ok);
      if (it) { BASE.push(it); }
    }
    POOL = BASE.slice();
    SRC.bundled = BASE.length;
  }

  /* Залы, где карта с хаба того же года, что и встроенная, — почти всегда то же событие другими
     словами («Запуск: Вояджер-1» и «Запущены „Вояджеры“…»): такие карты с хаба не берём. В кино
     встроенные карты — это просто названия, там дубль ловится по тексту, а фильмов одного года много. */
  var SAME_YEAR_IS_SAME = { russia: true, world: true, science: true, music: true, space: true, reality: true };

  function mergePack(data, source) {
    if (!data || data.version !== PACK_VERSION || !data.items || !data.items.length) { return; }
    var ok = {}, seenId = {}, seenText = {}, seenYear = {}, i, it, extra = 0, key;
    for (i = 0; i < CATS.length; i++) { ok[CATS[i].id] = true; }
    var pool = BASE.slice();
    for (i = 0; i < BASE.length; i++) {
      seenId[BASE[i].id] = true; seenText[norm(BASE[i].t + ' ' + (BASE[i].d || ''))] = true; seenText[norm(BASE[i].t)] = true;
      seenYear[BASE[i].c + ':' + BASE[i].y] = true;
    }
    for (i = 0; i < data.items.length; i++) {
      it = clean(data.items[i], ok);
      if (!it) { continue; }
      key = norm(it.t + ' ' + (it.d || ''));
      if (seenId[it.id] || seenText[key] || seenText[norm(it.t)]) { continue; }
      if (SAME_YEAR_IS_SAME[it.c] && seenYear[it.c + ':' + it.y]) { continue; }
      seenId[it.id] = true; seenText[key] = true;
      pool.push(it);
      extra++;
    }
    POOL = pool;
    SRC.source = extra ? source : 'bundled';
    SRC.extra = extra;
  }

  function setNewYear() {
    var ok = {}, i, it;
    ok[NY_ID] = true;
    CAT_NAME[NY_ID] = NY_DATA.category.name;
    NY = [];
    for (i = 0; i < NY_DATA.items.length; i++) {
      it = clean(NY_DATA.items[i], ok);
      if (it) {
        if (NY_DATA.items[i].k) { it.k = NY_DATA.items[i].k; }
        NY.push(it);
      }
    }
  }

  /* Зал мог исчезнуть из набора (0.3.0: «Спорт» заменён на «Русские реалити»): его рекорд, последний
     выбранный зал и зал сохранённой комнаты тихо забываем, чтобы они нигде не всплывали. */
  function forgetGoneHalls() {
    var ok = { all: true }, r = TV.store.get('rec', {}), k, changed = false, p;
    ok[NY_ID] = true;
    for (k = 0; k < CATS.length; k++) { ok[CATS[k].id] = true; }
    for (k in r) { if (r.hasOwnProperty(k) && !ok[k]) { delete r[k]; changed = true; } }
    if (changed) { TV.store.set('rec', r); }
    if (!ok[TV.store.get('lastCat', 'all')]) { TV.store.set('lastCat', 'all'); }
    p = TV.store.get('partyPrefs', null);
    if (p && p.cat && !ok[p.cat]) { p.cat = 'all'; TV.store.set('partyPrefs', p); }
    p = TV.store.get('party', null);
    if (p && p.cat && !ok[p.cat]) { p.cat = 'all'; TV.store.set('party', p); }
  }

  function loadData() {
    setBase(TIMELINE_BUNDLED);
    setNewYear();
    forgetGoneHalls();
    SRC.loaded = false;
    Party.pack(PACK, TIMELINE_BUNDLED, function (data, source) {
      SRC.loaded = true;
      if (source !== 'bundled') { mergePack(data, source); }
      repaintIf('settings');
      repaintIf('halls');
      var c = TV.current();
      if (HOME && c && c.name === 'home') { HOME.paintDyn(); }
    }, { version: PACK_VERSION });
  }

  function checkHub(cb) {
    HUB.checking = true;
    Party.available(function (ok) {
      HUB.ok = !!ok;
      HUB.checking = false;
      if (cb) { cb(HUB.ok); }
    });
  }

  function repaintIf(name) {
    var c = TV.current();
    if (c && c.name === name && !TV.dialogOpen()) { TV.refresh(); }
  }

  function pool(cat, baseOnly) {
    var src = baseOnly ? BASE : POOL, out = [], i;
    if (cat === NY_ID) { return NY.slice(); }
    if (cat === 'all') { return src.slice(); }
    for (i = 0; i < src.length; i++) { if (src[i].c === cat) { out.push(src[i]); } }
    return out;
  }

  /* В одной игре не бывает двух событий одного года: иначе место карты неоднозначно. */
  function uniqueYears(list, limit, usedYears) {
    var seen = usedYears || {}, out = [], i;
    for (i = 0; i < list.length && (!limit || out.length < limit); i++) {
      if (seen[list[i].y]) { continue; }
      seen[list[i].y] = true;
      out.push(list[i]);
    }
    return out;
  }

  /* ================================================================ мелочи */
  function plural(n, one, few, many) {
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) { return many; }
    if (b === 1) { return one; }
    if (b >= 2 && b <= 4) { return few; }
    return many;
  }
  function nEvents(n) { return n + ' ' + plural(n, 'событие', 'события', 'событий'); }
  function nCards(n) { return n + ' ' + plural(n, 'карта', 'карты', 'карт'); }
  function nPoints(n) { return n + ' ' + plural(n, 'очко', 'очка', 'очков'); }

  function yearText(y) { return y < 0 ? (-y) + ' до н. э.' : String(y); }
  /* <span class="yr">490<span class="yr-e">до н. э.</span></span> */
  function yearNode(y, cls) {
    var el = TV.el('span', 'yr' + (cls ? ' ' + cls : ''), String(Math.abs(y)));
    if (y < 0) { TV.el('span', 'yr-e', 'до н. э.', el); }
    return el;
  }

  function cardNode(item, cls) {
    var el = TV.el('div', cls || 'tl-card');
    TV.el('div', 'tl-card-year', yearNode(item.y), el);
    TV.el('div', 'tl-card-text' + (item.t.length > 46 ? ' is-long' : ''), item.t, el);
    /* вторая строка — только если вместе с текстом точно влезет в карточку на ленте (в руке она видна всегда) */
    if (item.d && (item.t.length <= 24 || (item.t.length <= 34 && item.d.length <= 16))) { TV.el('div', 'tl-card-sub', item.d, el); }
    return el;
  }

  /* Мини-карта всей ленты: отметка на каждую карту, годы там, где они помещаются,
     рамка — то, что сейчас видно крупно, ромб — место вставки. */
  function drawMap(box, line, gap, opts) {
    opts = opts || {};
    TV.clear(box);
    var n = line.length, i;
    TV.el('div', 'tl-map-rail', null, box);
    if (!n) { return null; }
    var pad = gap === null ? 110 : 236, edge = gap === null ? 0 : 180;
    var step = n > 1 ? Math.min(190, (MAP_W - 2 * pad) / (n - (gap === null ? 1 : 0))) : 0;
    var span = gap === null ? (n - 1) * step : n * step;
    var x0 = (MAP_W - span) / 2 + (gap === null ? 0 : step / 2);
    function tx(k) { return x0 + k * step; }
    if (n === 1 && gap !== null) { step = 190; x0 = MAP_W / 2; }

    if (gap !== null && n > 4) {
      var a = Math.max(0, gap - 2), b = Math.min(n - 1, gap + 1);
      var win = TV.el('div', 'tl-map-win', null, box);
      win.style.left = (tx(a) - Math.min(step / 2, 40)) + 'px';
      win.style.width = (tx(b) - tx(a) + 2 * Math.min(step / 2, 40)) + 'px';
    }
    /* подписи: сначала соседи места вставки, потом края, потом остальные — без наложений */
    var order = [], taken = [], near = {};
    if (gap !== null) {
      if (gap - 1 >= 0) { order.push(gap - 1); near[gap - 1] = true; }
      if (gap < n) { order.push(gap); near[gap] = true; }
    }
    order.push(0); order.push(n - 1);
    for (i = 0; i < n; i++) { order.push(i); }
    var labelled = {}, anchor = {}, mx = gap === null ? 0 : tx(gap) - step / 2;
    for (i = 0; i < order.length; i++) {
      var k = order[i];
      if (labelled[k] !== undefined) { continue; }
      var w = String(Math.abs(line[k].y)).length * (near[k] ? 20 : 16.5) + (line[k].y < 0 ? 126 : 0) + 20;
      var l = tx(k) - w / 2, r = tx(k) + w / 2, clash = false, j;
      if (near[k] && step < w + 16) {
        /* тесно: подписи двух соседей расходятся в стороны от места вставки и потому никогда не сталкиваются */
        if (k < gap) { r = mx - 12; l = r - w; anchor[k] = 'l'; } else { l = mx + 12; r = l + w; anchor[k] = 'r'; }
      }
      if (l < edge || r > MAP_W - edge) { clash = !near[k]; }
      for (j = 0; j < taken.length && !clash; j++) { if (l < taken[j][1] && r > taken[j][0]) { clash = true; } }
      if (clash && !near[k]) { labelled[k] = false; continue; }
      labelled[k] = true;
      taken.push([l, r]);
    }
    for (i = 0; i < n; i++) {
      var tick = TV.el('div', 'tl-map-tick' + (near[i] ? ' is-near' : '') + (line[i].miss ? ' is-miss' : '') + (step < 44 ? ' is-small' : ''), null, box);
      tick.style.left = tx(i) + 'px';
      if (labelled[i]) {
        var lab = TV.el('div', 'tl-map-year' + (near[i] ? ' is-near' : '') + (anchor[i] ? ' is-anchor-' + anchor[i] : ''), yearNode(line[i].y), box);
        lab.style.left = (anchor[i] === 'l' ? mx - 12 : anchor[i] === 'r' ? mx + 12 : tx(i)) + 'px';
      }
    }
    var mark = null;
    if (gap !== null) {
      mark = TV.el('div', 'tl-map-mark', null, box);
      mark.style.transform = 'translateX(' + (tx(gap) - step / 2) + 'px)';
    }
    return mark;
  }

  /* ================================================================ новогодний режим */
  /* Режим: 'auto' — с 1 декабря по 15 января по часам телевизора, 'on' — всегда, 'off' — выключен. */
  function nyMode() { var m = TV.store.get('festive', 'auto'); return m === 'on' || m === 'off' ? m : 'auto'; }
  function inSeason(d) {
    d = d || new Date();
    var m = d.getMonth(), day = d.getDate();
    return m === 11 || (m === 0 && day <= 15);
  }
  function festive() { var m = nyMode(); return NY.length > 0 && (m === 'on' || (m === 'auto' && inSeason())); }
  function snowOn() { return TV.store.get('snow', true) !== false; }
  function nyDecks() { return TV.store.get('nyDecks', {}); }
  function nyDone() {
    var r = nyDecks(), n = 0, k;
    for (k in r) { if (r.hasOwnProperty(k) && r[k] && r[k].plays) { n++; } }
    return n;
  }
  function nyById(id) { for (var i = 0; i < NY.length; i++) { if (NY[i].id === id) { return NY[i]; } } return null; }
  function themeName(it) { return (it.k && NY_DATA.themes[it.k]) || CAT_NAME[it.c] || 'Событие'; }

  var SVGNS = 'http://www.w3.org/2000/svg';
  function svg(tag, attrs, parent) {
    var el = document.createElementNS(SVGNS, tag), k;
    for (k in attrs) { if (attrs.hasOwnProperty(k)) { el.setAttribute(k, attrs[k]); } }
    if (parent) { parent.appendChild(el); }
    return el;
  }
  /* снежинка: шесть лучей с веточками */
  function flakeSvg(size, cls) {
    var s = svg('svg', { 'class': 'ny-flake' + (cls ? ' ' + cls : ''), width: size, height: size, viewBox: '-12 -12 24 24', 'aria-hidden': 'true' });
    var g = svg('g', { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round' }, s);
    for (var a = 0; a < 6; a++) {
      var arm = svg('g', { transform: 'rotate(' + (a * 60) + ')' }, g);
      svg('path', { d: 'M0 0V-10.5M0 -6.2L-2.8 -8.6M0 -6.2L2.8 -8.6M0 -3L-2 -4.6M0 -3L2 -4.6' }, arm);
    }
    return s;
  }
  /* гирлянда: провод провисает фестонами, на нём лампочки четырёх цветов (несколько мерцают — только opacity) */
  var BULBS = ['#ff4f58', '#ffcf4a', '#3fd07a', '#5ab4ff'];
  function garland(w, cls) {
    var h = 46, n = Math.max(2, Math.round(w / 140)), step = w / n, sag = 20, y0 = 6, i, k, t, x, y, c = 0;
    var s = svg('svg', { 'class': 'ny-garland' + (cls ? ' ' + cls : ''), width: w, height: h, viewBox: '0 0 ' + w + ' ' + h, 'aria-hidden': 'true' });
    var d = 'M0 ' + y0;
    for (i = 0; i < n; i++) { d += ' Q' + (i * step + step / 2) + ' ' + (y0 + 2 * sag) + ' ' + ((i + 1) * step) + ' ' + y0; }
    svg('path', { d: d, fill: 'none', stroke: '#2f4a3c', 'stroke-width': '3' }, s);
    for (i = 0; i < n; i++) {
      for (k = 1; k <= 3; k++) {
        t = k / 4;
        x = i * step + t * step;
        y = (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * (y0 + 2 * sag) + t * t * y0;
        var b = svg('g', { transform: 'translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ')', 'class': c % 3 === 1 ? 'ny-bulb is-blink' : 'ny-bulb' }, s);
        if (c % 3 === 1) { b.style.animationDelay = (-(c * 0.37) % 2.4).toFixed(2) + 's'; }
        svg('rect', { x: '-3', y: '-1', width: '6', height: '5', rx: '1', fill: '#6f7f76' }, b);
        svg('ellipse', { cx: '0', cy: '10', rx: '5.5', ry: '7.5', fill: BULBS[c % BULBS.length] }, b);
        c++;
      }
    }
    return s;
  }

  /* Снег — слой под экранами: несколько десятков точек, каждая со своей transform-анимацией.
     Он лежит под всеми карточками и надписями и не ловит нажатий. */
  var SNOW = null;
  function snowLayer() {
    if (SNOW) { return SNOW; }
    var stage = TV.stage(), rng = TV.rng('timeline-snow'), i, f, size, big;
    SNOW = document.createElement('div');
    SNOW.className = 'tl-snow';
    SNOW.setAttribute('aria-hidden', 'true');
    for (i = 0; i < 34; i++) {
      big = i % 6 === 0;
      size = big ? 22 + Math.floor(rng() * 12) : 5 + Math.floor(rng() * 8);
      if (big) {
        f = document.createElement('div');
        f.className = 'tl-flake tl-flake--svg';
        f.appendChild(flakeSvg(size));
      } else {
        f = document.createElement('i');
        f.className = 'tl-flake';
        f.style.width = size + 'px';
        f.style.height = size + 'px';
      }
      f.className += ' tl-flake--' + (i % 3);
      f.style.left = Math.round(rng() * 1900) + 'px';
      var dur = (big ? 20 : 12) + rng() * 12;
      f.style.animationDuration = dur.toFixed(1) + 's';
      f.style.animationDelay = (-rng() * dur).toFixed(1) + 's';
      f.style.opacity = (big ? 0.32 : 0.35 + rng() * 0.35).toFixed(2);
      SNOW.appendChild(f);
    }
    stage.insertBefore(SNOW, stage.firstChild);
    return SNOW;
  }
  /* kind: 'ny' — праздничные цвета и снег, 'season' — только снег (сезонные экраны), null — обычный вид */
  function look(kind) {
    var stage = TV.stage();
    if (!stage) { return; }
    var snow = kind && festiveSnowAllowed(kind) && snowOn();
    if (kind === 'ny') { stage.classList.add('tl-ny'); } else { stage.classList.remove('tl-ny'); }
    if (snow) { snowLayer(); stage.classList.add('tl-snowing'); } else { stage.classList.remove('tl-snowing'); }
  }
  function festiveSnowAllowed(kind) { return kind === 'ny' || festive(); }
  function gameLook(p) { return p && (p.cat === NY_ID || p.mode === 'deck') ? 'ny' : null; }

  /* ================================================================ записи */
  function recs() { return TV.store.get('rec', {}); }
  function stats() { return TV.store.get('stats', { games: 0, placed: 0, streak: 0 }); }
  function dailyRec() {
    var d = TV.store.get('daily', null);
    return d && d.day === TV.dayNumber() ? d : null;
  }
  function dailyStats() { return TV.store.get('dailyStats', { played: 0, best: 0, streak: 0, last: -9 }); }

  /* ================================================================ главный экран */
  TV.screen('home', {
    render: function (root) {
      HOME = this;
      this.bestB = TV.el('b', '', '—');
      var ui = TV.layout(root, {
        right: TV.el('div', 'tv-chip', ['Лучшая лента', this.bestB]),
        hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'открыть'], ['Назад', 'выход']]
      });
      var home = TV.el('div', 'home', null, ui.body);
      var intro = TV.el('div', 'home-intro', null, home);
      this.eyebrow = TV.el('div', 'tv-eyebrow', '', intro);
      TV.el('h1', 'tl-hero', 'Хронология', intro);
      this.lead = TV.el('p', 'home-lead', '', intro);
      var rail = this.rail = TV.el('div', 'home-rail', null, intro);
      var ticks = [[90, 988], [280, 1492], [470, null], [660, 1961]];
      for (var i = 0; i < ticks.length; i++) {
        var t = TV.el('div', 'home-tick' + (ticks[i][1] === null ? ' home-tick--q' : ''), null, rail);
        t.style.left = ticks[i][0] + 'px';
        TV.el('span', 'yr', ticks[i][1] === null ? '?' : String(ticks[i][1]), t);
      }
      /* новогодняя панель: видна в сезон (или если режим включён «всегда») */
      var ny = this.nyBox = TV.el('div', 'ny-panel', null, intro);
      ny.appendChild(garland(800));
      var row = TV.el('div', 'ny-row', null, ny);
      var t1 = nyTile('Новогодняя хронология', '', 'nyplay', 'ny-tile--green');
      t1.setAttribute('data-autofocus', '');
      this.nyPlaySub = t1.querySelector('.tv-tile-sub');
      row.appendChild(t1);
      var t2 = nyTile('Новогодние игры', '', 'nydecks', 'ny-tile--red');
      this.nyDecksSub = t2.querySelector('.tv-tile-sub');
      t2.setAttribute('data-nav-right', '[data-id="party"]');   /* вправо — в ряд «С телефонами», а не вниз на «Настройки» */
      row.appendChild(t2);

      var menu = TV.el('div', 'home-menu', null, home);
      var grid = TV.el('div', 'tv-grid tv-stagger', null, menu);
      grid.appendChild(tile('I', 'Играть', 'Три жизни. Сколько карт поставишь?', 'play', true));
      this.dailyTile = tile('№', 'Игра дня', '', 'daily');
      grid.appendChild(this.dailyTile);
      var pt = tile('QR', 'С телефонами', partySub(), 'party');
      this.partyTile = pt;
      if (HUB.ok === false) { pt.classList.add('is-off'); }
      grid.appendChild(pt);
      grid.appendChild(tile('?', 'Как играть', 'Правила за полминуты', 'how'));
      var more = TV.el('div', 'home-more', null, menu);
      var sb = TV.button('Настройки', null, '', { id: 'settings' });
      sb.setAttribute('data-action', 'settings');
      more.appendChild(sb);
      this.paintDyn();
    },
    paintParty: function () {
      var c = TV.current(), t = this.partyTile;
      if (!c || c.name !== 'home' || !t) { return; }
      t.querySelector('.tv-tile-sub').textContent = partySub();
      if (HUB.ok === false) { t.classList.add('is-off'); } else { t.classList.remove('is-off'); }
    },
    /* экран остаётся в стеке и не перерисовывается: всё, что меняется, обновляем при показе */
    paintDyn: function () {
      var best = 0, r = recs(), k, d = dailyRec();
      for (k in r) { if (r.hasOwnProperty(k) && r[k] > best) { best = r[k]; } }
      this.bestB.textContent = best ? nCards(best) : '—';
      var on = festive();
      this.eyebrow.textContent = on ? 'Новогодний зал открыт · ' + nEvents(NY.length) : 'Музей одной ленты · ' + nEvents(POOL.length);
      this.lead.textContent = on ? 'Что было раньше — «Карнавальная ночь» или «Один дома»? Кино, песни, сказки и зимние рекорды — на одной ленте.'
        : 'Что было раньше — полёт Гагарина или первый «Оскар»? Ставь события на ленту времени в правильном порядке.';
      if (on) { this.nyBox.removeAttribute('hidden'); this.rail.setAttribute('hidden', ''); } else { this.nyBox.setAttribute('hidden', ''); this.rail.removeAttribute('hidden'); }
      var nr = recs()[NY_ID];
      this.nyPlaySub.textContent = nr ? 'Рекорд: ' + nCards(nr) : 'Классика · три жизни';
      var done = nyDone();
      this.nyDecksSub.textContent = done ? 'Пройдено ' + done + ' из ' + NY_DECKS.length : NY_DECKS.length + ' партий по ' + NY_N + ' карт';
      this.dailyTile.querySelector('.tv-tile-sub').textContent = d ? 'Сегодня: ' + d.score + ' из ' + DAILY_N : 'Выпуск ' + (TV.dayNumber() + 1) + ' · 10 карт, одинаковых у всех';
    },
    onShow: function () {
      var self = this;
      self.paintDyn();
      look(festive() ? 'season' : null);
      var f = TV.focused();
      if (!f || !f.getClientRects().length) { TV.focus('[data-id="' + (festive() ? 'nyplay' : 'play') + '"]', true); }
      self.paintParty();
      checkHub(function () { self.paintParty(); });
    },
    actions: {
      play: function () { TV.go('halls'); },
      nyplay: function () { TV.go('game', { mode: 'classic', cat: NY_ID, seed: Math.floor(Math.random() * 1e9) }); },
      nydecks: function () { TV.go('nydecks'); },
      daily: function () {
        var d = dailyRec();
        if (!d) { startDaily(); return; }
        TV.dialog({
          title: 'Игра дня уже сыграна',
          text: 'Сегодняшний результат — ' + d.score + ' из ' + DAILY_N + '. Можно пройти ещё раз, но в зачёт пойдёт первая попытка. Новый выпуск — завтра.',
          buttons: [{ label: 'Понятно', primary: true }, { label: 'Пройти ещё раз', onPick: startDaily }]
        });
      },
      party: function () {
        var self = this;
        if (HUB.ok) { TV.go('party'); return; }
        TV.toast('Проверяем связь с хабом…', 1200);
        checkHub(function (ok) {
          var c = TV.current();
          if (!c || c.name !== 'home') { return; }
          self.paintParty();
          if (ok) { TV.go('party'); return; }
          TV.dialog({
            title: 'Хаб не отвечает',
            text: 'Для игры с телефонами нужен домашний сервер «Party Hub» в той же сети Wi-Fi. Сейчас по адресу ' + Party.url().replace(/^https?:\/\//, '') + ' никто не отвечает. Остальные режимы работают без него.',
            buttons: [{ label: 'Понятно', primary: true }]
          });
        });
      },
      how: function () { TV.go('how'); },
      settings: function () { TV.go('settings'); }
    }
  });

  function partySub() {
    if (HUB.ok === false) { return 'Недоступно: хаб в домашней сети не отвечает'; }
    var p = TV.store.get('party', null);
    if (p && p.code && p.phase && p.phase !== 'lobby' && p.round) { return 'Продолжить игру · раунд ' + p.round + ' из ' + p.rounds; }
    return HUB.ok ? 'Вся компания расставляет события на своих телефонах' : 'Вся компания играет со своих телефонов';
  }

  function tile(mark, title, sub, action, autofocus) {
    var t = TV.el('div', 'tv-tile tv-anim-rise', [
      TV.el('div', 'tv-tile-mark', mark),
      TV.el('div', 'tv-tile-title', title),
      TV.el('div', 'tv-tile-sub', sub)
    ]);
    t.setAttribute('data-focus', '');
    t.setAttribute('data-action', action);
    t.setAttribute('data-id', action);
    if (autofocus) { t.setAttribute('data-autofocus', ''); }
    return t;
  }

  function nyTile(title, sub, action, cls) {
    var t = TV.el('div', 'tv-tile ny-tile ' + cls, [
      TV.el('div', 'tv-tile-title', title),
      TV.el('div', 'tv-tile-sub', sub)
    ]);
    t.insertBefore(flakeSvg(100, 'ny-tile-flake'), t.firstChild);
    t.setAttribute('data-focus', '');
    t.setAttribute('data-action', action);
    t.setAttribute('data-id', action);
    return t;
  }

  function startDaily() { TV.go('game', { mode: 'daily', cat: 'all', seed: 'timeline-day-' + TV.dayNumber() }); }

  /* ================================================================ залы */
  var ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  TV.screen('halls', {
    render: function (root) {
      var ui = TV.layout(root, { sub: 'Выбор зала', hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'играть'], ['Назад', 'меню']] });
      var head = TV.el('div', 'halls-head', null, ui.body);
      TV.el('div', 'tv-eyebrow', 'Классическая игра · три права на ошибку', head);
      TV.el('h1', 'tv-h1 tv-mt-1', 'В каком зале играем?', head);
      var ny = festive();
      var grid = TV.el('div', 'halls-grid tv-stagger' + (ny ? ' halls-grid--ny' : ''), null, ui.body);
      grid.setAttribute('data-wrap', 'x');
      var list = [{ id: 'all', name: 'Всё вместе' }].concat(CATS), last = TV.store.get('lastCat', 'all');
      if (ny) {
        /* сезонный зал — высокая плитка в первой колонке */
        var h = TV.el('div', 'tv-tile tv-anim-rise hall-ny', [
          TV.el('div', 'tv-tile-mark', 'Сезонный зал'),
          TV.el('div', 'tv-tile-title', CAT_NAME[NY_ID]),
          TV.el('div', 'tv-tile-sub', nEvents(NY.length) + ': кино, песни, сказки, зима'),
          TV.el('div', 'hall-rec', '')
        ], grid);
        h.insertBefore(flakeSvg(190, 'hall-ny-flake'), h.firstChild);
        h.insertBefore(garland(360, 'hall-ny-garland'), h.firstChild);
        h.setAttribute('data-focus', '');
        h.setAttribute('data-action', 'pick');
        h.setAttribute('data-value', NY_ID);
        h.setAttribute('data-id', 'hall-' + NY_ID);
        if (last === NY_ID) { h.setAttribute('data-autofocus', ''); }
      }
      for (var i = 0; i < list.length; i++) {
        var n = uniqueYears(pool(list[i].id)).length;
        var t = TV.el('div', 'tv-tile tv-anim-rise', [
          TV.el('div', 'tv-tile-mark', i === 0 ? 'Все залы' : 'Зал ' + ROMAN[i - 1]),
          TV.el('div', 'tv-tile-title', list[i].name),
          TV.el('div', 'tv-tile-sub', nEvents(pool(list[i].id).length)),
          TV.el('div', 'hall-rec', '')
        ], grid);
        t.setAttribute('data-focus', '');
        t.setAttribute('data-action', 'pick');
        t.setAttribute('data-value', list[i].id);
        t.setAttribute('data-id', 'hall-' + list[i].id);
        if (list[i].id === last || (i === 0 && last === NY_ID && !ny)) { t.setAttribute('data-autofocus', ''); }
        if (n < 8) { t.setAttribute('data-disabled', ''); t.classList.add('is-disabled'); }
      }
      this.grid = grid;
    },
    onShow: function () {
      look(festive() ? 'season' : null);
      var r = recs(), tiles = this.grid.children, i, id;
      for (i = 0; i < tiles.length; i++) {
        id = tiles[i].getAttribute('data-value');
        tiles[i].querySelector('.hall-rec').textContent = r[id] ? 'Рекорд: ' + nCards(r[id]) : 'Рекорда пока нет';
      }
    },
    actions: {
      pick: function (el, cat) {
        TV.store.set('lastCat', cat);
        TV.go('game', { mode: 'classic', cat: cat, seed: Math.floor(Math.random() * 1e9) });
      }
    }
  });

  /* ================================================================ как играть */
  TV.screen('how', {
    render: function (root) {
      var ui = TV.layout(root, { sub: 'Как играть', hints: [['OK', 'понятно'], ['Назад', 'меню']] });
      var how = TV.el('div', 'how tv-stagger', null, ui.body);
      var s, art;

      s = TV.el('div', 'how-step tv-anim-rise', null, how);
      TV.el('div', 'how-num', 'I', s);
      art = TV.el('div', 'how-art', null, s);
      plate(art, 80, '988'); plate(art, 245, '1703'); plate(art, 410, '1961');
      TV.el('div', 'how-title', 'На ленте — события по порядку', s);
      TV.el('div', 'how-text', 'Слева раньше, справа позже. У каждой карты на ленте виден год.', s);

      s = TV.el('div', 'how-step tv-anim-rise', null, how);
      TV.el('div', 'how-num', 'II', s);
      art = TV.el('div', 'how-art', null, s);
      plate(art, 80, '1703'); plate(art, 410, '1961');
      plate(art, 245, '?', 'how-plate--new');
      TV.el('div', 'how-arrow', '◀', art).style.left = '128px';
      TV.el('div', 'how-arrow', '▶', art).style.left = '326px';
      TV.el('div', 'how-title', 'Найди место новой карте', s);
      TV.el('div', 'how-text', 'У новой карты года нет. Стрелками ◀ ▶ выбери, между какими событиями она была, и нажми OK.', s);

      s = TV.el('div', 'how-step tv-anim-rise', null, how);
      TV.el('div', 'how-num', 'III', s);
      art = TV.el('div', 'how-art', null, s);
      plate(art, 80, '1703'); plate(art, 245, '1812', 'how-plate--bad'); plate(art, 410, '1961');
      var lives = TV.el('div', 'how-lives', null, art);
      TV.el('div', 'tl-life', null, lives); TV.el('div', 'tl-life', null, lives); TV.el('div', 'tl-life is-lost', null, lives);
      TV.el('div', 'how-title', 'Ошибка стоит жизни', s);
      TV.el('div', 'how-text', 'Карта открывает год и встаёт на своё место. Жизней три. Чем длиннее лента, тем теснее промежутки.', s);

      var foot = TV.el('div', 'how-foot', null, ui.body);
      TV.el('div', 'tv-text', '«Игра дня» — 10 карт, одинаковых у всех, без жизней: считаем точные попадания. «С телефонами» — вся компания расставляет одни и те же события, каждый на своём экране.', foot);
      foot.appendChild(TV.button('Понятно', function () { TV.back(); }, 'tv-btn--primary', { autofocus: true }));
    },
    onShow: function () { look(null); }
  });
  function plate(art, x, text, cls) {
    var p = TV.el('div', 'how-plate yr' + (cls ? ' ' + cls : ''), text, art);
    p.style.left = x + 'px';
    return p;
  }

  /* ================================================================ настройки */
  TV.screen('settings', {
    render: function (root) {
      var ui = TV.layout(root, { sub: 'Настройки', hints: [['▲ ▼', 'выбор'], ['OK', 'изменить'], ['Назад', 'меню']] });
      var box = TV.el('div', 'set', null, ui.body);
      var b;

      b = row('Звук', TV.sound() ? 'Включён' : 'Выключен', 'sound', true);
      box.appendChild(b);

      var m = nyMode();
      b = row('Новогодний режим', m === 'on' ? 'Всегда' : m === 'off' ? 'Выключен' : 'Авто: 1 декабря — 15 января', 'festive');
      box.appendChild(b);
      b = row('Снег на праздничных экранах', snowOn() ? 'Идёт' : 'Выключен', 'snow');
      box.appendChild(b);

      var dot = TV.el('span', 'tl-dot' + (HUB.ok === true ? ' is-on' : HUB.ok === false ? ' is-off' : ''));
      b = row([dot, 'Хаб для телефонов'], HUB.ok === null ? 'Проверяем…' : HUB.ok ? 'На связи' : 'Не отвечает', 'hub');
      box.appendChild(b);

      var note = SRC.extra ? 'Встроенных: ' + SRC.bundled + ' · ' + (SRC.source === 'hub' ? 'с хаба' : 'из кэша хаба') + ': +' + SRC.extra
        : 'Встроенный набор: ' + nEvents(SRC.bundled);
      b = row('События', note, 'data');
      box.appendChild(b);

      b = row('Сбросить рекорды', '', 'reset');
      box.appendChild(b);

      TV.el('div', 'set-note', 'Адрес хаба: ' + Party.url().replace(/^https?:\/\//, '') + '. Хаб раздаёт телефонам страницу пульта и подгружает свежие события из Викиданных. Без него игра работает на встроенном наборе.', box);
    },
    onShow: function () {
      look(festive() ? 'season' : null);
      if (HUB.ok === null && !HUB.checking) { checkHub(function () { repaintIf('settings'); }); }
    },
    actions: {
      sound: function () { TV.sound(!TV.sound()); TV.refresh(); },
      festive: function () {
        var m = nyMode();
        TV.store.set('festive', m === 'auto' ? 'on' : m === 'on' ? 'off' : 'auto');
        TV.refresh();
        look(festive() ? 'season' : null);
      },
      snow: function () {
        TV.store.set('snow', !snowOn());
        TV.refresh();
        look(festive() ? 'season' : null);
      },
      hub: function () {
        HUB.ok = null;
        checkHub(function (ok) { repaintIf('settings'); TV.toast(ok ? 'Хаб на связи' : 'Хаб не отвечает'); });
        TV.refresh();
      },
      data: function () {
        TV.toast('Обновляем события…', 1200);
        loadData();
      },
      reset: function () {
        TV.dialog({
          title: 'Сбросить рекорды?',
          text: 'Рекорды залов, статистика, результат игры дня и новогодних игр будут удалены.',
          buttons: [{ label: 'Оставить', primary: true }, { label: 'Сбросить', onPick: function () {
            TV.store.remove('rec'); TV.store.remove('stats'); TV.store.remove('daily'); TV.store.remove('dailyStats'); TV.store.remove('nyDecks');
            TV.toast('Рекорды сброшены');
          } }]
        });
      }
    }
  });
  function row(label, note, action, autofocus) {
    var b = TV.el('div', 'tv-btn tv-btn--wide tv-btn--left', label);
    if (note) { TV.el('span', 'tv-btn-note', note, b); }
    b.setAttribute('data-focus', '');
    b.setAttribute('data-action', action);
    b.setAttribute('data-id', action);
    if (autofocus) { b.setAttribute('data-autofocus', ''); }
    return b;
  }

  /* ================================================================ игра */
  function buildDeck(params) {
    var rng = TV.rng(params.seed), list;
    if (params.mode === 'daily') {
      /* игра дня собирается только из встроенного набора: она обязана быть одинаковой у всех */
      list = uniqueYears(TV.shuffle(pool('all', true), rng), DAILY_N + 1);
    } else if (params.mode === 'deck') {
      /* новогодняя игра — заранее составленный набор в заранее заданном порядке */
      var ids = (NY_DECKS[params.deck] || NY_DECKS[0]).ids, i, it, raw = [];
      for (i = 0; i < ids.length; i++) { it = nyById(ids[i]); if (it) { raw.push(it); } }
      list = uniqueYears(raw, NY_N + 1);
    } else {
      list = uniqueYears(TV.shuffle(pool(params.cat), rng));
    }
    return list;
  }

  function gameSub(s) {
    if (s.mode === 'daily') { return 'Игра дня № ' + (TV.dayNumber() + 1); }
    if (s.mode === 'deck') { return 'Новогодняя игра ' + (s.nyDeck + 1); }
    return CAT_NAME[s.cat];
  }

  function insertIndex(line, y) {
    var i = 0;
    while (i < line.length && line[i].y < y) { i++; }
    return i;
  }

  TV.screen('game', {
    render: function (root, params) {
      var self = this;
      var deck = buildDeck(params);
      var first = deck.shift();
      var s = self.s = {
        mode: params.mode, cat: params.mode === 'deck' ? NY_ID : params.cat, seed: params.seed, nyDeck: params.deck || 0,
        deck: deck, line: [{ id: first.id, t: first.t, d: first.d, y: first.y, c: first.c }],
        cur: null, gap: 1, lives: LIVES, score: 0, streak: 0, bestStreak: 0, turn: 0,
        marks: [], busy: true, over: false,
        total: params.mode === 'classic' ? deck.length : DAILY_N
      };
      self.cards = {};
      window.Timeline.game = self;

      var ui = self.ui = TV.layout(root, {
        sub: gameSub(s),
        hints: [['◀ ▶', 'место на ленте'], ['OK', 'поставить карту'], ['Назад', 'закончить']]
      });
      if (s.mode !== 'classic') {
        self.steps = TV.el('div', 'tv-steps', null, ui.right);
      } else {
        self.lives = TV.el('div', 'tl-lives', null, ui.right);
      }
      self.scoreChip = TV.el('div', 'tv-chip tv-chip--accent', [s.mode !== 'classic' ? 'Верно' : 'На ленте', TV.el('b', '', '0')], ui.right);

      var top = TV.el('div', 'tl-top', null, ui.body);
      var left = TV.el('div', 'tl-side', null, top);
      TV.el('div', 'tv-eyebrow', 'Карта', left);
      self.turnNum = TV.el('div', 'tl-side-num', '', left);
      self.curBox = TV.el('div', '', null, top);
      self.curBox.style.width = '940px';
      self.curBox.style.flex = 'none';
      var right = TV.el('div', 'tl-side tl-side--r', null, top);
      TV.el('div', 'tv-eyebrow', s.mode !== 'classic' ? 'Осталось' : 'В колоде', right);
      self.deckNum = TV.el('div', 'tl-side-num', '', right);

      self.ask = TV.el('div', 'tl-ask', '', ui.body);

      var strip = self.strip = TV.el('div', 'tl-strip', null, ui.body);
      self.slot = TV.el('div', 'tl-slot', [TV.el('div', 'tl-slot-mark', '?'), TV.el('div', 'tl-slot-cap', 'сюда')], strip);
      self.slot.setAttribute('data-focus', '');
      self.slot.setAttribute('data-autofocus', '');
      self.slot.setAttribute('data-silent', '');
      self.slot.addEventListener('click', function () { self.place(); });
      TV.el('div', 'tl-fade tl-fade--l', null, strip);
      TV.el('div', 'tl-fade tl-fade--r', null, strip);
      self.moreL = TV.el('div', 'tl-more tl-more--l', '◀', strip);
      self.moreR = TV.el('div', 'tl-more tl-more--r', '▶', strip);

      self.map = TV.el('div', 'tl-map', null, ui.body);

      self.layout(true);
      self.paintHud();
      self.next();
    },

    /* --- раскладка ленты: место вставки всегда в центре экрана, лента едет под ним --- */
    layout: function (instant) {
      var s = this.s, i, it, el, x, dist;
      for (i = 0; i < s.line.length; i++) {
        it = s.line[i];
        el = this.cards[it.id];
        if (!el) {
          el = this.cards[it.id] = cardNode(it);
          if (it.miss) { el.classList.add('is-miss'); }
          if (!instant) { el.classList.add('is-new'); }
          this.strip.insertBefore(el, this.slot);
        }
        if (s.gapOpen === false) {
          /* лента без просвета (конец игры): просто центрируем вокруг gap */
          x = CX + (i - s.gap) * (CARD_W + CARD_GAP) - CARD_W / 2;
        } else if (i < s.gap) {
          x = CX - SLOT_W / 2 - CARD_W - (s.gap - 1 - i) * (CARD_W + CARD_GAP);
        } else {
          x = CX + SLOT_W / 2 + (i - s.gap) * (CARD_W + CARD_GAP);
        }
        el.style.transform = 'translateX(' + Math.round(x) + 'px)';
        dist = i < s.gap ? s.gap - 1 - i : i - s.gap;
        if (dist === 0 || s.gapOpen === false) { el.classList.add('is-near'); } else { el.classList.remove('is-near'); }
        if (dist > 5) { el.classList.add('is-far'); } else { el.classList.remove('is-far'); }
        if (dist > 1) { el.classList.add('is-out'); } else { el.classList.remove('is-out'); }
      }
      this.moreL.style.visibility = s.gap > 2 ? 'visible' : 'hidden';
      this.moreR.style.visibility = s.line.length - s.gap > 2 ? 'visible' : 'hidden';
      this.mapMark = drawMap(this.map, s.line, s.gapOpen === false ? null : s.gap);
      if (s.line.length > 1 || s.gapOpen === false) {
        TV.el('div', 'tl-map-cap tl-map-cap--l', '◀ раньше', this.map);
        TV.el('div', 'tl-map-cap tl-map-cap--r', 'позже ▶', this.map);
      }
      this.paintAsk();
    },

    paintAsk: function (text, cls) {
      var s = this.s, a = this.ask;
      TV.clear(a);
      a.className = 'tl-ask' + (cls ? ' tl-ask--' + cls : '');
      if (text) { a.appendChild(document.createTextNode(text)); }
      var l = s.line[s.gap - 1], r = s.line[s.gap];
      if (s.gapOpen === false) { return; }
      if (text) { a.appendChild(document.createTextNode(' ')); }
      if (l && r) {
        a.appendChild(document.createTextNode(text ? 'между' : 'Между'));
        a.appendChild(yearNode(l.y)); a.appendChild(document.createTextNode('и')); a.appendChild(yearNode(r.y));
      } else if (r) {
        a.appendChild(document.createTextNode(text ? 'раньше, чем' : 'Раньше, чем')); a.appendChild(yearNode(r.y));
      } else if (l) {
        a.appendChild(document.createTextNode(text ? 'позже, чем' : 'Позже, чем')); a.appendChild(yearNode(l.y));
      }
      if (!text) { TV.el('span', 'tl-ask-q', '?', a); }
    },

    paintHud: function () {
      var s = this.s, i;
      if (this.lives) {
        TV.clear(this.lives);
        for (i = 0; i < LIVES; i++) { TV.el('div', 'tl-life' + (i < s.lives ? '' : ' is-lost'), null, this.lives); }
      }
      if (this.steps) {
        TV.clear(this.steps);
        for (i = 0; i < DAILY_N; i++) {
          TV.el('div', 'tv-step' + (i < s.marks.length ? (s.marks[i] ? ' is-good' : ' is-bad') : i === s.marks.length ? ' is-now' : ''), null, this.steps);
        }
      }
      this.scoreChip.querySelector('b').textContent = String(s.score);
      TV.clear(this.turnNum);
      this.turnNum.appendChild(document.createTextNode(String(Math.max(1, s.turn))));
      if (s.mode !== 'classic') { TV.el('small', '', 'из ' + DAILY_N, this.turnNum); }
      var leftN = s.mode !== 'classic' ? DAILY_N - s.turn : s.deck.length;
      this.deckNum.textContent = String(Math.max(0, leftN));
    },

    /* --- следующая карта --- */
    next: function () {
      var s = this.s, self = this;
      if (s.over) { return; }
      var limit = s.mode !== 'classic' ? DAILY_N : 1e9;
      if (!s.deck.length || s.turn >= limit || (s.mode === 'classic' && s.lives <= 0)) { self.finish(); return; }
      s.cur = s.deck.shift();
      s.turn++;
      s.gapOpen = true;
      TV.clear(self.curBox);
      var it = s.cur;
      var cur = self.cur = TV.el('div', 'tl-cur is-in', null, self.curBox);
      var main = TV.el('div', 'tl-cur-main', null, cur);
      fillHand(main, it);
      self.curYear = TV.el('div', 'tl-cur-year', [TV.el('span', 'yr', '?')], cur);
      self.slot.classList.remove('is-hidden');
      self.paintHud();
      self.layout();
      s.busy = false;
    },

    move: function (dir) {
      var s = this.s, g = s.gap + dir, slot = this.slot;
      if (s.busy) { return; }
      if (g < 0 || g > s.line.length) {
        var c = dir < 0 ? 'is-bump-l' : 'is-bump-r';
        slot.classList.remove('is-bump-l'); slot.classList.remove('is-bump-r');
        void slot.offsetWidth;
        slot.classList.add(c);
        return;
      }
      s.gap = g;
      TV.sfx('move');
      this.layout();
    },

    /* --- поставить карту --- */
    place: function () {
      var self = this, s = self.s;
      if (s.busy || !s.cur) { return; }
      s.busy = true;
      var it = s.cur;
      var right = insertIndex(s.line, it.y);
      var ok = right === s.gap;
      var cur = self.cur;
      cur.classList.remove('is-in');
      cur.classList.add('is-flip');
      TV.sfx('ok');
      TV.after(260, function () {
        TV.clear(self.curYear);
        self.curYear.appendChild(yearNode(it.y, it.y < 0 ? 'is-bc' : 'is-year'));
        TV.el('div', 'tl-cur-verdict', ok ? '✓ верно' : '✕ мимо', self.curYear);
        cur.classList.add(ok ? 'tl-cur--good' : 'tl-cur--bad');
        TV.sfx(ok ? 'good' : 'bad');
        s.marks.push(ok);
        if (ok) {
          s.score++; s.streak++;
          if (s.streak > s.bestStreak) { s.bestStreak = s.streak; }
          self.paintAsk('Точно!', 'good');
        } else {
          s.streak = 0;
          if (s.mode === 'classic') { s.lives--; }
          self.paintAsk('Не здесь.', 'bad');
          self.strip.classList.remove('tv-anim-shake'); void self.strip.offsetWidth; self.strip.classList.add('tv-anim-shake');
        }
        self.paintHud();
      });
      var t = ok ? 1150 : 1500;
      if (!ok) {
        /* лента едет к правильному месту */
        TV.after(t, function () {
          s.gap = right;
          self.layout();
          self.paintAsk('Правильное место —', 'bad');
        });
        t += 900;
      }
      TV.after(t, function () {
        /* карта улетает в просвет */
        var a = cur.getBoundingClientRect(), b = self.slot.getBoundingClientRect();
        var k = a.width ? 940 / a.width : 1;            /* сцена может быть уменьшена под окно */
        var dy = ((b.top + b.height / 2) - (a.top + a.height / 2)) * k;
        cur.classList.remove('is-flip');
        cur.classList.add('is-fly');
        void cur.offsetWidth;
        cur.style.transform = 'translateY(' + Math.round(dy) + 'px) scale(.4)';
        cur.style.opacity = '0';
        self.slot.classList.add('is-hidden');
      });
      TV.after(t + 330, function () {
        var placed = { id: it.id, t: it.t, d: it.d, y: it.y, c: it.c, miss: !ok };
        s.line.splice(right, 0, placed);
        s.cur = null;
        /* просвет закрывается, новая карта — в центре экрана */
        s.gapOpen = false;
        s.gap = right;
        self.layout();
      });
      TV.after(t + 330 + (ok ? 650 : 1000), function () {
        /* курсор остаётся рядом с новой картой — со стороны середины ленты */
        s.gap = right < s.line.length / 2 ? right + 1 : right;
        self.next();
      });
    },

    finish: function () {
      var self = this, s = self.s;
      if (s.over) { return; }
      s.over = true; s.busy = true; s.gapOpen = false;
      self.slot.classList.add('is-hidden');
      TV.clear(self.curBox);
      s.gap = Math.max(0, Math.min(s.line.length - 1, s.gap));
      self.layout();
      var out = saveResult(s);
      self.paintAsk(s.mode === 'daily' ? 'Игра дня пройдена' : s.mode === 'deck' ? 'Новогодняя игра пройдена' : s.lives <= 0 ? 'Жизни закончились' : 'Колода закончилась', s.mode === 'classic' && s.lives <= 0 ? 'bad' : 'good');
      TV.sfx(out.record || (s.mode !== 'classic' && s.score >= 8) ? 'win' : 'back');
      TV.after(1500, function () { TV.replace('result', out); });
    },

    onShow: function (root, params) { look(gameLook(params)); },

    onKey: function (key) {
      var self = this, s = self.s;
      if (key === K.LEFT) { self.move(-1); return true; }
      if (key === K.RIGHT) { self.move(1); return true; }
      if (key === K.UP || key === K.DOWN) { return true; }
      if (key === K.BACK) {
        if (s.over) { return true; }
        TV.dialog({
          title: 'Закончить игру?',
          text: s.mode === 'daily' ? 'Игра дня не будет засчитана — её можно начать заново.' : s.mode === 'deck' ? 'Результат этой игры не сохранится — её можно начать заново.' : 'Эта лента пропадёт, результат не сохранится.',
          buttons: [{ label: 'Играть дальше', primary: true }, { label: 'Закончить', onPick: function () { TV.back(); } }]
        });
        return true;
      }
      return false;
    }
  });

  /* Текст карты в руке: самый крупный кегль, при котором всё помещается (длинные слова переносятся по-разному). */
  var HAND_SIZES = [60, 50, 44, 40, 36, 32];
  function fillHand(main, it) {
    TV.el('div', 'tl-cur-kicker', themeName(it), main);
    var text = TV.el('div', 'tl-cur-text', it.t, main);
    if (it.d) { TV.el('div', 'tl-cur-sub', it.d, main); }
    for (var i = (it.t.length < 20 && !it.d ? 0 : 1); i < HAND_SIZES.length; i++) {
      text.style.fontSize = HAND_SIZES[i] + 'px';
      var h = 0, k;
      for (k = 0; k < main.children.length; k++) { h += main.children[k].offsetHeight; }
      if (!main.clientHeight || h + 16 * (main.children.length - 1) <= main.clientHeight - 40) { break; }
    }
  }

  function saveResult(s) {
    var st = stats(), out = {
      mode: s.mode, cat: s.cat, score: s.score, total: s.total, turns: s.turn, streak: s.bestStreak,
      lives: s.lives, marks: s.marks.slice(), record: false, prev: 0, first: true,
      line: [], deckDone: s.deck.length === 0 && (s.mode !== 'classic' || s.lives > 0)
    };
    for (var i = 0; i < s.line.length; i++) { out.line.push({ y: s.line[i].y, miss: !!s.line[i].miss }); }
    st.games++; st.placed += s.score;
    if (s.bestStreak > st.streak) { st.streak = s.bestStreak; }
    TV.store.set('stats', st);
    if (s.mode === 'classic') {
      var r = recs();
      out.prev = r[s.cat] || 0;
      if (s.score > out.prev) { r[s.cat] = s.score; out.record = true; TV.store.set('rec', r); }
    } else if (s.mode === 'deck') {
      var all = nyDecks(), key = String(s.nyDeck), dr = all[key] || { best: 0, plays: 0 };
      out.deck = s.nyDeck;
      out.first = !dr.plays;
      out.prev = dr.best;
      out.record = !dr.plays || s.score > dr.best;
      dr.best = Math.max(dr.best, s.score);
      dr.plays++;
      all[key] = dr;
      TV.store.set('nyDecks', all);
      out.deckBest = dr.best;
      out.nyDone = nyDone();
    } else {
      var d = dailyRec(), ds = dailyStats(), day = TV.dayNumber();
      if (d) {
        out.first = false; out.prev = d.score;
      } else {
        TV.store.set('daily', { day: day, score: s.score, marks: s.marks.slice() });
        ds.played++;
        ds.streak = ds.last === day - 1 ? ds.streak + 1 : 1;
        ds.last = day;
        if (s.score > ds.best) { ds.best = s.score; }
        TV.store.set('dailyStats', ds);
      }
      out.dayStreak = ds.streak; out.dayBest = ds.best; out.dayPlayed = ds.played;
    }
    out.best = s.mode === 'classic' ? Math.max(out.prev, s.score) : 0;
    return out;
  }

  /* ================================================================ итог */
  TV.screen('result', {
    onShow: function (root, p) { look(gameLook(p)); },
    render: function (root, p) {
      if (p.mode === 'deck') { renderDeckResult(root, p); return; }
      var daily = p.mode === 'daily';
      var ui = TV.layout(root, {
        sub: daily ? 'Игра дня № ' + (TV.dayNumber() + 1) : CAT_NAME[p.cat],
        hints: [['◀ ▶', 'выбор'], ['OK', 'открыть'], ['Назад', 'меню']]
      });
      var res = TV.el('div', 'res', null, ui.body);
      var main = TV.el('div', 'res-main', null, res);
      var title, note;
      if (daily) {
        title = p.score === DAILY_N ? 'Безупречно!' : p.score >= 8 ? 'Отличный глазомер' : p.score >= 5 ? 'Неплохо' : 'История — дама капризная';
        note = p.first ? 'Новый выпуск появится завтра.' : 'Повторная попытка. В зачёте остаётся ' + p.prev + ' из ' + DAILY_N + '.';
      } else {
        title = p.deckDone ? 'Колода пройдена!' : p.record && p.score > 0 ? 'Новый рекорд зала!' : p.score >= 10 ? 'Солидная лента' : p.score >= 4 ? 'Лента собрана' : 'Музей закрылся рано';
        note = p.record && p.prev ? 'Прошлый рекорд — ' + nCards(p.prev) + '.' : p.record ? 'Первый рекорд в этом зале.' : 'До рекорда зала не хватило: ' + nCards(p.prev - p.score + 1) + '.';
        if (p.score === 0) { note = 'Ни одной карты на своём месте. Бывает — попробуй ещё.'; }
      }
      TV.el('div', 'tv-eyebrow', daily ? 'Точных попаданий' : 'Карт поставлено верно', main);
      var sc = TV.el('div', 'res-score', String(p.score), main);
      if (daily) { TV.el('small', '', 'из ' + DAILY_N, sc); }
      TV.el('h1', 'res-title', title, main);
      TV.el('div', 'res-note', note, main);

      var side = TV.el('div', 'res-side', null, res);
      var stt = TV.el('div', 'res-stats', null, side);
      if (daily) {
        stat(stt, p.dayStreak, plural(p.dayStreak, 'день подряд', 'дня подряд', 'дней подряд'));
        stat(stt, p.dayBest, 'лучший результат');
        stat(stt, p.streak, 'лучшая серия');
        var marks = TV.el('div', 'res-marks', null, side);
        for (var i = 0; i < p.marks.length; i++) { TV.el('div', 'res-mark ' + (p.marks[i] ? 'is-ok' : 'is-no'), p.marks[i] ? '✓' : '✕', marks); }
      } else {
        stat(stt, p.best, 'рекорд зала');
        stat(stt, p.streak, 'лучшая серия');
        stat(stt, LIVES - Math.max(0, p.lives), plural(LIVES - Math.max(0, p.lives), 'ошибка', 'ошибки', 'ошибок'));
      }
      var btns = TV.el('div', 'res-buttons', null, side);
      if (daily) {
        btns.appendChild(TV.button('Классическая игра', function () { TV.replace('halls'); }, 'tv-btn--primary', { autofocus: true, id: 'a' }));
        btns.appendChild(TV.button('В меню', function () { TV.home(); }, '', { id: 'b' }));
      } else {
        btns.appendChild(TV.button('Ещё раз', function () { TV.replace('game', { mode: 'classic', cat: p.cat, seed: Math.floor(Math.random() * 1e9) }); }, 'tv-btn--primary', { autofocus: true, id: 'a' }));
        btns.appendChild(TV.button('Другой зал', function () { TV.replace('halls'); }, '', { id: 'b' }));
        btns.appendChild(TV.button('В меню', function () { TV.home(); }, '', { id: 'c' }));
      }

      var rib = TV.el('div', 'res-ribbon', null, ui.body);
      var from = p.line[0], to = p.line[p.line.length - 1];
      TV.el('div', 'res-ribbon-cap', 'Твоя лента: ' + nEvents(p.line.length) + ' · от ' + yearText(from.y) + ' до ' + yearText(to.y), rib);
      drawMap(TV.el('div', 'tl-map', null, rib), p.line, null);
    }
  });
  /* итог новогодней игры: 10 карт, лучший результат по каждой игре и отметка «пройдена» */
  function renderDeckResult(root, p) {
    var n = p.deck, deck = NY_DECKS[n] || NY_DECKS[0], last = n >= NY_DECKS.length - 1;
    var ui = TV.layout(root, {
      sub: 'Новогодняя игра ' + (n + 1),
      hints: [['◀ ▶', 'выбор'], ['OK', 'открыть'], ['Назад', 'все игры']]
    });
    var res = TV.el('div', 'res', null, ui.body);
    var main = TV.el('div', 'res-main', null, res);
    var title = p.score === NY_N ? 'Безупречно! С праздником!' : p.score >= 8 ? 'Праздничный глазомер' : p.score >= 5 ? 'Хороший улов' : 'Ёлки-палки!';
    var note = p.first ? 'Первая попытка в игре «' + deck.title + '».'
      : p.score > p.prev ? 'Новый лучший результат: было ' + p.prev + ' из ' + NY_N + '.'
      : 'Лучший результат в этой игре — ' + p.deckBest + ' из ' + NY_N + '.';
    TV.el('div', 'tv-eyebrow', 'Точных попаданий', main);
    var sc = TV.el('div', 'res-score', String(p.score), main);
    TV.el('small', '', 'из ' + NY_N, sc);
    TV.el('h1', 'res-title', title, main);
    TV.el('div', 'res-note', note, main);

    var side = TV.el('div', 'res-side', null, res);
    var stt = TV.el('div', 'res-stats', null, side);
    stat(stt, p.deckBest, 'лучший в этой игре');
    stat(stt, p.nyDone + ' / ' + NY_DECKS.length, 'игр пройдено');
    stat(stt, p.streak, 'лучшая серия');
    var marks = TV.el('div', 'res-marks', null, side);
    for (var i = 0; i < p.marks.length; i++) { TV.el('div', 'res-mark ' + (p.marks[i] ? 'is-ok' : 'is-no'), p.marks[i] ? '✓' : '✕', marks); }
    var btns = TV.el('div', 'res-buttons', null, side);
    if (!last) {
      btns.appendChild(TV.button('Игра ' + (n + 2), function () { TV.replace('game', { mode: 'deck', deck: n + 1 }); }, 'tv-btn--primary', { autofocus: true, id: 'a' }));
      btns.appendChild(TV.button('Ещё раз', function () { TV.replace('game', { mode: 'deck', deck: n }); }, '', { id: 'b' }));
    } else {
      btns.appendChild(TV.button('Ещё раз', function () { TV.replace('game', { mode: 'deck', deck: n }); }, 'tv-btn--primary', { autofocus: true, id: 'b' }));
    }
    btns.appendChild(TV.button('Все игры', function () { TV.back(); }, '', { id: 'c' }));

    var rib = TV.el('div', 'res-ribbon', null, ui.body);
    var from = p.line[0], to = p.line[p.line.length - 1];
    TV.el('div', 'res-ribbon-cap', 'Твоя лента: ' + nEvents(p.line.length) + ' · от ' + yearText(from.y) + ' до ' + yearText(to.y), rib);
    drawMap(TV.el('div', 'tl-map', null, rib), p.line, null);
  }

  /* ================================================================ новогодние игры: выбор из 10 */
  var DECK_MARK = { kino: 'Кино', mult: 'Мульт', film: 'Кино', song: 'Песни', book: 'Книги', art: 'Стихи', trad: 'Традиции', sport: 'Спорт', mix: 'Микс' };
  TV.screen('nydecks', {
    render: function (root) {
      this.chipB = TV.el('b', '', '0');
      var ui = TV.layout(root, {
        sub: 'Новогодние игры',
        right: TV.el('div', 'tv-chip', ['Пройдено', this.chipB]),
        hints: [['◀ ▶ ▲ ▼', 'выбор'], ['OK', 'играть'], ['Назад', 'меню']]
      });
      var head = TV.el('div', 'halls-head ny-head', null, ui.body);
      head.appendChild(garland(1728, 'ny-head-garland'));
      TV.el('div', 'tv-eyebrow', NY_N + ' карт в каждой игре · без жизней · одинаковые у всех', head);
      TV.el('h1', 'tv-h1 tv-mt-1', 'Какую игру открываем?', head);
      var grid = this.grid = TV.el('div', 'ny-decks tv-stagger', null, ui.body);
      grid.setAttribute('data-wrap', 'x');
      for (var i = 0; i < NY_DECKS.length; i++) {
        var t = TV.el('div', 'tv-tile tv-anim-rise ny-deck', [
          TV.el('div', 'tv-tile-mark', 'Игра ' + (i + 1)),
          TV.el('div', 'tv-tile-title', NY_DECKS[i].title),
          TV.el('div', 'ny-deck-state', '')
        ], grid);
        t.setAttribute('data-focus', '');
        t.setAttribute('data-action', 'pick');
        t.setAttribute('data-value', String(i));
        t.setAttribute('data-id', 'deck-' + (i + 1));
      }
      /* фокус — на первой ещё не сыгранной игре */
      var r = nyDecks(), first = 0;
      for (i = 0; i < NY_DECKS.length; i++) { if (!(r[i] && r[i].plays)) { first = i; break; } }
      grid.children[first].setAttribute('data-autofocus', '');
    },
    onShow: function () {
      look('ny');
      var r = nyDecks(), tiles = this.grid.children, i, d, st;
      for (i = 0; i < tiles.length; i++) {
        d = r[i];
        st = tiles[i].querySelector('.ny-deck-state');
        TV.clear(st);
        tiles[i].classList.remove('is-done'); tiles[i].classList.remove('is-perfect');
        if (d && d.plays) {
          tiles[i].classList.add('is-done');
          if (d.best === NY_N) { tiles[i].classList.add('is-perfect'); }
          TV.el('span', 'ny-deck-check', d.best === NY_N ? '★' : '✓', st);
          TV.el('span', '', d.best + ' из ' + NY_N + ' верно', st);
        } else {
          TV.el('span', 'ny-deck-new', 'Ещё не сыграна', st);
        }
      }
      this.chipB.textContent = nyDone() + ' из ' + NY_DECKS.length;
    },
    actions: {
      pick: function (el, v) { TV.go('game', { mode: 'deck', deck: parseInt(v, 10) || 0 }); }
    }
  });

  function stat(box, value, label) {
    var s = TV.el('div', 'tv-stat', null, box);
    TV.el('div', 'tv-stat-value', String(value), s);
    TV.el('div', 'tv-stat-label', label, s);
  }

  /* ================================================================ общее для party-mode.js и тестов */
  window.Timeline = {
    pool: pool, uniqueYears: uniqueYears, festive: festive, inSeason: inSeason, nyDecks: function () { return NY_DECKS; },
    nyById: nyById, nyCount: function () { return NY.length; }, yearNode: yearNode, yearText: yearText, catName: function (id) { return CAT_NAME[id] || id; },
    fillHand: fillHand, cardNode: cardNode,
    cats: function () { return [{ id: 'all', name: 'Всё вместе' }].concat(CATS, festive() ? [{ id: NY_ID, name: CAT_NAME[NY_ID] }] : []); },
    look: look,
    plural: plural, nPoints: nPoints, hub: HUB, src: SRC, checkHub: checkHub,
    byId: function (id) { for (var i = 0; i < POOL.length; i++) { if (POOL[i].id === id) { return POOL[i]; } } return nyById(id); },
    /* для тестов: состояние текущей партии */
    debug: function () {
      var c = TV.current();
      return c && c.name === 'game' && window.Timeline.game ? window.Timeline.game.s : null;
    }
  };

  loadData();
  window.Timeline.start = function () { TV.go('home'); };
})();
