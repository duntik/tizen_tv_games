/* «Кадр» — rules without DOM (global Kadr; also loads in Node for tests).
   Items share one shape whatever their source (hub pack from TMDB or the bundled set):
   {id, k: 'movie'|'tv', t: 'Русское название', o: 'Original title', alt: [...], y: 1975, v: votes,
    cats: ['soviet', ...], img: ['/path.jpg', ...] (TMDB file paths, may be empty), d: 'описание' (bundled only)} */
(function (root) {
  'use strict';

  var CATS = [
    { id: 'soviet', title: 'Советское кино', sub: 'Комедии и сказки, на которых выросли родители' },
    { id: 'cartoons', title: 'Мультфильмы', sub: 'Наши и зарубежные — от «Союзмультфильма» до Pixar' },
    { id: 'hollywood', title: 'Голливуд', sub: 'Большое кино из США' },
    { id: 'series', title: 'Сериалы', sub: 'Наши и зарубежные сериалы' },
    { id: 'kids', title: 'Детское', sub: 'Фильмы для всей семьи' },
    { id: 'russian', title: 'Российское кино', sub: 'Новые российские фильмы' },
    { id: 'newyear', title: 'Новогоднее кино', sub: 'Праздничное кино — сюрприз', season: true }
  ];

  var MODES = {
    frame: { title: 'Угадай фильм', sub: 'Кадр проявляется из пикселей — кто узнает раньше?', img: true, sec: 20 },
    tiles: { title: 'По кусочкам', sub: 'Кадр открывается квадратик за квадратиком', img: true, sec: 20 },
    year: { title: 'Год выпуска', sub: 'Кадр и название — назови год. Ближе всех — побеждает', img: false, sec: 25 },
    plot: { title: 'По описанию', sub: 'Сюжет в двух словах — узнай фильм', img: false, sec: 20 }
  };
  var MODE_ORDER = ['frame', 'tiles', 'year', 'plot'];
  var LEVELS = { easy: 'лёгкая', normal: 'средняя', hard: 'сложная', all: 'любая' };
  var LEVEL_ORDER = ['easy', 'normal', 'hard', 'all'];
  var TYPE_SEC = 30;

  /* the pixel reveal: columns of the tiny picture at each step, one step every 3 s of a 20 s round (7 steps) */
  var PIXEL_COLS = [6, 10, 16, 24, 36, 56, 90];
  var TILE_COLS = 5, TILE_ROWS = 4;

  function plural(n, one, few, many) {
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) { return many; }
    if (b > 1 && b < 5) { return few; }
    if (b === 1) { return one; }
    return many;
  }
  function inSeason(d) { var m = d.getMonth(); return m === 11 || (m === 0 && d.getDate() <= 15); }
  function catById(id) { for (var i = 0; i < CATS.length; i++) { if (CATS[i].id === id) { return CATS[i]; } } return null; }

  /* ----------------------------------------------------------- titles */
  function norm(s) {
    s = String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/&/g, ' и ');
    s = s.replace(/[«»"'`’“”„!?.,:;()\[\]{}\-–—\/\\#№*]+/g, ' ');
    s = s.replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
    s = s.replace(/^(the|a|an) /, '');
    return s;
  }
  /* «Пираты Карибского моря: Проклятие…» → also «Пираты Карибского моря»; «Ирония судьбы, или С лёгким паром!» → «Ирония судьбы» */
  function shortForms(t) {
    var out = [], m;
    var cuts = [/^(.+?)\s*[:.]\s+\S/, /^(.+?)\s+[—–-]\s+\S/, /^(.+?),\s+или\s+/i, /^(.+?)\s+или\s+/i];
    for (var i = 0; i < cuts.length; i++) {
      m = cuts[i].exec(t);
      if (m && norm(m[1]).length >= 4) { out.push(m[1]); }
    }
    return out;
  }
  function variants(item) {
    var list = [item.t, item.o].concat(item.alt || []), seen = {}, out = [];
    var more = [];
    for (var i = 0; i < list.length; i++) { if (list[i]) { more = more.concat(shortForms(list[i])); } }
    list = list.concat(more);
    for (var k = 0; k < list.length; k++) {
      var n = norm(list[k]);
      if (n && !seen[n]) { seen[n] = true; out.push(n); }
    }
    return out;
  }
  function lev(a, b) {
    if (a === b) { return 0; }
    var m = a.length, n = b.length, prev = [], cur = [], i, j;
    if (!m) { return n; }
    if (!n) { return m; }
    for (j = 0; j <= n; j++) { prev[j] = j; }
    for (i = 1; i <= m; i++) {
      cur = [i];
      for (j = 1; j <= n; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1));
      }
      prev = cur;
    }
    return prev[n];
  }
  function tolerance(len) { return len <= 4 ? 0 : (len <= 8 ? 1 : (len <= 15 ? 2 : 3)); }
  /* typed answer (Хардкор) → true when it is the title or one of its variants, a few typos allowed */
  function matchAnswer(text, item) {
    var a = norm(text);
    if (!a) { return false; }
    var vs = variants(item);
    for (var i = 0; i < vs.length; i++) {
      var v = vs[i];
      if (a === v) { return true; }
      if (lev(a, v) <= tolerance(v.length)) { return true; }
      /* digits typed as words or vice versa are not handled; «звездные войны» vs «звездные войны эпизод iv» is a short form */
    }
    return false;
  }

  /* ------------------------------------------------------------ pools */
  function usable(item, mode) {
    if (!item || !item.t || !item.y) { return false; }
    if (mode === 'frame' || mode === 'tiles') { return !!(item.img && item.img.length); }
    if (mode === 'plot') { return !!item.d; }
    return true;          /* year: any item; frames are a bonus */
  }
  function inCats(item, cats) {
    for (var i = 0; i < item.cats.length; i++) { if (cats.indexOf(item.cats[i]) >= 0) { return true; } }
    return false;
  }
  /* items of the chosen categories for a mode, cut by difficulty (rank by fame = votes inside the pool) */
  function pool(items, cats, mode, level, minSize) {
    var base = [], i;
    for (i = 0; i < items.length; i++) { if (usable(items[i], mode) && inCats(items[i], cats)) { base.push(items[i]); } }
    base.sort(function (a, b) { return (b.v || 0) - (a.v || 0) || (a.id < b.id ? -1 : 1); });
    var n = base.length, from = 0, to = n;
    if (level === 'easy') { to = Math.ceil(n * 0.4); }
    else if (level === 'normal') { to = Math.ceil(n * 0.75); }
    else if (level === 'hard') { from = Math.floor(n * 0.4); }
    var out = base.slice(from, to);
    minSize = minSize || 0;
    /* too few for the game: widen towards the famous end, then to everything */
    if (out.length < minSize) { out = base.slice(0, Math.max(minSize, to)); }
    return out;
  }
  function pickRounds(list, n, rng, seen) {
    var fresh = [], old = [], i;
    seen = seen || [];
    for (i = 0; i < list.length; i++) { (seen.indexOf(list[i].id) >= 0 ? old : fresh).push(list[i]); }
    fresh = shuffle(fresh, rng); old = shuffle(old, rng);
    var all = fresh.concat(old), out = [], used = {};
    for (i = 0; i < all.length && out.length < n; i++) {
      var key = norm(all[i].t);
      if (used[key]) { continue; }
      used[key] = true;
      out.push(all[i]);
    }
    return out;
  }
  function related(a, b) {
    var x = norm(a.t), y = norm(b.t);
    if (x === y) { return true; }
    var n = Math.min(x.length, y.length, 8);
    return n >= 5 && x.slice(0, n) === y.slice(0, n);
  }
  /* 3 wrong options: the game's categories (else the film's own) and a similar era first, never a sequel or
     namesake of the answer */
  function distractors(item, list, all, rng, cats) {
    var tiers = [[], [], [], []], i;
    var src = list.concat(all || []), seen = {};
    for (i = 0; i < src.length; i++) {
      var c = src[i];
      if (!c || seen[c.id] || c.id === item.id || !c.t || related(c, item)) { continue; }
      seen[c.id] = true;
      var sameCat = cats && cats.length ? inCats(c, cats) : (c.cats[0] === item.cats[0] || inCats(c, item.cats));
      var near = Math.abs((c.y || 0) - (item.y || 0)) <= 15;
      tiers[sameCat && near ? 0 : (sameCat ? 1 : (near ? 2 : 3))].push(c);
    }
    var out = [];
    for (var t = 0; t < tiers.length && out.length < 3; t++) {
      var s = shuffle(tiers[t], rng);
      for (i = 0; i < s.length && out.length < 3; i++) {
        var dup = false;
        for (var k = 0; k < out.length; k++) { if (related(out[k], s[i])) { dup = true; } }
        if (!dup) { out.push(s[i]); }
      }
    }
    return out;
  }
  /* the four options of a round in random order; returns {ids, correct} — correct is only ever kept in JS */
  function options(item, list, all, rng, cats) {
    var d = distractors(item, list, all, rng, cats), ids = [item.id];
    for (var i = 0; i < d.length; i++) { ids.push(d[i].id); }
    ids = shuffle(ids, rng);
    return { ids: ids, correct: ids.indexOf(item.id) };
  }

  /* ------------------------------------------------------------ score */
  function speedPoints(ms, durMs) {
    var f = Math.max(0, Math.min(1, (ms || 0) / (durMs || 20000)));
    return Math.round((1000 - 750 * f) / 10) * 10;
  }
  function yearPoints(guess, year) {
    var d = Math.abs((guess | 0) - year);
    if (d === 0) { return 1000; }
    return Math.max(0, 800 - 80 * d);
  }
  /* answers: {pid: {v, ms}} → {pid: {ok, pts, d?}}; mode 'year' adds +200 for the closest (several players only) */
  function settle(mode, round, answers, item, durMs) {
    var out = {}, pid, best = null, count = 0;
    for (pid in answers) {
      if (!answers.hasOwnProperty(pid)) { continue; }
      var a = answers[pid];
      count++;
      if (mode === 'year') {
        var d = Math.abs((a.v | 0) - item.y);
        out[pid] = { ok: d === 0, pts: yearPoints(a.v, item.y), d: d };
        if (best === null || d < best) { best = d; }
      } else if (a.typed) {
        var ok = a.ok !== undefined ? a.ok : matchAnswer(a.v, item);
        out[pid] = { ok: ok, pts: ok ? speedPoints(a.ms, durMs) : 0 };
      } else {
        var right = a.v === round.correct;
        out[pid] = { ok: right, pts: right ? speedPoints(a.ms, durMs) : 0 };
      }
    }
    if (mode === 'year' && count > 1 && best !== null && best <= 10) {
      for (pid in out) { if (out.hasOwnProperty(pid) && out[pid].d === best) { out[pid].pts += 200; out[pid].best = true; } }
    }
    return out;
  }
  function pixelStep(elapsedMs, durMs) {
    var each = (durMs || 20000) * 0.15;       /* 20 s → a step every 3 s: 0, 3, 6 … 18 s */
    return Math.max(0, Math.min(PIXEL_COLS.length - 1, Math.floor((elapsedMs || 0) / each)));
  }
  function tilesOpen(elapsedMs, durMs) {
    var n = TILE_COLS * TILE_ROWS, each = (durMs || 20000) / n;
    return Math.max(0, Math.min(n - 1, Math.floor((elapsedMs || 0) / each)));
  }

  /* ------------------------------------------------------------- misc */
  function shuffle(a, rng) {
    var out = a.slice(), r = rng || Math.random;
    for (var i = out.length - 1; i > 0; i--) {
      var j = Math.floor(r() * (i + 1)), t = out[i];
      out[i] = out[j]; out[j] = t;
    }
    return out;
  }
  function mulberry(seed) {
    var h = 1779033703 ^ String(seed).length;
    var s = String(seed);
    for (var i = 0; i < s.length; i++) { h = Math.imul(h ^ s.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    var a = h >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  /* check a pack (hub or cache) before using it: returns the usable items */
  function cleanItems(data) {
    var out = [], seen = {};
    if (!data || !(data.items instanceof Array)) { return out; }
    for (var i = 0; i < data.items.length; i++) {
      var it = data.items[i];
      if (!it || typeof it.id !== 'string' || typeof it.t !== 'string' || !/[а-яё]/i.test(it.t) || it.t.length > 90) { continue; }
      if (typeof it.y !== 'number' || it.y < 1895 || it.y > 2100 || seen[it.id]) { continue; }
      if (!(it.cats instanceof Array) || !it.cats.length) { continue; }
      var img = [];
      if (it.img instanceof Array) {
        for (var k = 0; k < it.img.length; k++) { if (typeof it.img[k] === 'string' && /^\/[A-Za-z0-9_.-]+\.(jpg|jpeg|png)$/i.test(it.img[k])) { img.push(it.img[k]); } }
      }
      seen[it.id] = true;
      out.push({ id: it.id, k: it.k === 'tv' ? 'tv' : 'movie', t: it.t, o: typeof it.o === 'string' ? it.o : '', alt: it.alt instanceof Array ? it.alt : [],
        y: it.y, v: typeof it.v === 'number' ? it.v : 0, cats: it.cats, img: img, d: typeof it.d === 'string' ? it.d : '' });
    }
    return out;
  }

  var Kadr = {
    CATS: CATS, MODES: MODES, MODE_ORDER: MODE_ORDER, LEVELS: LEVELS, LEVEL_ORDER: LEVEL_ORDER, TYPE_SEC: TYPE_SEC,
    PIXEL_COLS: PIXEL_COLS, TILE_COLS: TILE_COLS, TILE_ROWS: TILE_ROWS,
    plural: plural, inSeason: inSeason, catById: catById, norm: norm, variants: variants, lev: lev, matchAnswer: matchAnswer,
    usable: usable, pool: pool, pickRounds: pickRounds, distractors: distractors, options: options, related: related,
    speedPoints: speedPoints, yearPoints: yearPoints, settle: settle, pixelStep: pixelStep, tilesOpen: tilesOpen,
    shuffle: shuffle, rng: mulberry, cleanItems: cleanItems
  };
  if (typeof module !== 'undefined' && module.exports) { module.exports = Kadr; } else { root.Kadr = Kadr; }
})(this);
