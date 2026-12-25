/* Больше-меньше — pure logic: number formatting, pair selection, data merging.
   No DOM here, so it can be tested on its own. ES5. Global: HL. */
var HL = (function () {
  'use strict';

  var NBSP = '\u00a0';
  var HL = {};
  HL.PACK_VERSION = 1;
  /* the TV language (kit 1.3 TV.lang); fixed for the life of the page. English numbers: 17,098,246 and 146.2 */
  var EN = HL.EN = typeof TV !== 'undefined' && TV.lang === 'en';
  var SEP = EN ? ',' : NBSP;
  HL.FMTS = { people: 1, km2: 1, m: 1, km: 1, year: 1, temp: 1, kg: 1 };

  /* ---------------------------------------------------------------- numbers */
  function group(n) {                       /* 17098246 -> "17 098 246" (NBSP between groups; "17,098,246" in English) */
    var s = String(Math.round(Math.abs(n)));
    var out = '';
    while (s.length > 3) {
      out = SEP + s.slice(-3) + out;
      s = s.slice(0, -3);
    }
    return (n < 0 ? '−' : '') + s + out;
  }
  HL.group = group;

  function fixed(x, d) {                    /* 146.2 -> "146,2" (English: "146.2") */
    return EN ? x.toFixed(d) : x.toFixed(d).replace('.', ',');
  }
  /* unit names */
  var U = EN ? { bn: 'billion people', mn: 'million people', th: 'thousand people', ppl: 'people', mkm2: 'million km²', km2: 'km²', m: 'm', km: 'km',
    bc: 'BC', yr: '', t: 't', kg: 'kg', g: 'g' } :
    { bn: 'млрд человек', mn: 'млн человек', th: 'тыс. человек', ppl: 'человек', mkm2: 'млн км²', km2: 'км²', m: 'м', km: 'км',
    bc: 'до н. э.', yr: 'год', t: 'т', kg: 'кг', g: 'г' };

  function decimalsFor(m, max) {            /* how many decimals the final value really needs */
    var d = max;
    while (d > 0 && Math.abs(m * Math.pow(10, d - 1) - Math.round(m * Math.pow(10, d - 1))) < 1e-6) { d--; }
    return d;
  }

  /* HL.formatter(finalValue, fmt) -> { unit: 'млн человек', at: function (x) -> '146,2' }
     `at` formats any intermediate value on the same scale (for the count-up). */
  HL.formatter = function (v, fmt) {
    var d;
    if (fmt === 'people') {
      if (v >= 1e9) {
        return { unit: U.bn, at: function (x) { return fixed(x / 1e9, 2); } };
      }
      if (v >= 1e6) {
        d = v >= 1e8 ? 0 : decimalsFor(v / 1e6, v >= 1e7 ? 1 : 2);
        return { unit: U.mn, at: function (x) { return fixed(x / 1e6, d); } };
      }
      if (v >= 1e4) {
        return { unit: U.th, at: function (x) { return fixed(x / 1e3, 0); } };
      }
      return { unit: U.ppl, at: function (x) { return group(x); } };
    }
    if (fmt === 'km2') {
      if (v >= 1e6) {
        d = v >= 1e7 ? 1 : 2;
        return { unit: U.mkm2, at: function (x) { return fixed(x / 1e6, d); } };
      }
      return { unit: U.km2, at: function (x) { return group(x); } };
    }
    if (fmt === 'm') { return { unit: U.m, at: function (x) { return group(x); } }; }
    if (fmt === 'km') { return { unit: U.km, at: function (x) { return group(x); } }; }
    if (fmt === 'year') {
      if (v < 0) { return { unit: U.bc, at: function (x) { return String(Math.round(Math.abs(x))); } }; }
      return { unit: U.yr, at: function (x) { return String(Math.round(x)); } };
    }
    if (fmt === 'temp') {                   /* −39 °C, +27 °C, 0 °C (whole degrees) */
      return { unit: '°C', at: function (x) {
        var r = Math.round(x);
        return r === 0 ? '0' : (r > 0 ? '+' : '') + group(r);
      } };
    }
    if (fmt === 'kg') {                     /* 80 т, 1 200 кг, 3,5 кг, 30 г */
      if (v >= 10000) { return { unit: U.t, at: function (x) { return group(x / 1000); } }; }
      if (v >= 1) {
        d = v < 10 ? decimalsFor(v, 1) : 0;
        return { unit: U.kg, at: function (x) { return d ? fixed(x, d) : group(x); } };
      }
      return { unit: U.g, at: function (x) { return group(x * 1000); } };
    }
    return { unit: '', at: function (x) { return group(x); } };
  };

  /* plain text: "146,2 млн человек", "8 849 м", "1968 год" */
  HL.text = function (v, fmt) {
    var f = HL.formatter(v, fmt);
    return f.at(v) + (f.unit ? NBSP + f.unit : '');
  };

  /* ------------------------------------------------------------------- gaps */
  HL.gap = function (cat, a, b) {
    if (cat.gap.mode === 'abs') { return Math.abs(a.v - b.v); }
    var lo = Math.min(a.v, b.v), hi = Math.max(a.v, b.v);
    return lo > 0 ? hi / lo : Infinity;
  };

  HL.fair = function (cat, a, b) {
    var g = HL.gap(cat, a, b);
    return a.id !== b.id && a.name !== b.name && g >= cat.gap.min && g <= cat.gap.max;
  };

  /* 0..1 position of a gap between the category's min (hardest) and max (easiest), on a log scale */
  function gapT(cat, g) {
    var lo = cat.gap.min, hi = cat.gap.max;
    if (!(hi > lo) || lo <= 0) { return 0.5; }
    return Math.log(g / lo) / Math.log(hi / lo);
  }
  var BANDS = [[0.42, 1.001], [0.16, 0.6], [0, 0.26]];     /* easy, medium, hard */

  HL.levelFor = function (streak, rng) {
    if (streak < 3) { return 0; }
    if (streak < 7) { return 1; }
    return rng() < 0.3 ? 1 : 2;
  };

  /* ------------------------------------------------------------------ a run */
  /* HL.run(categories, rng, {mix, seg}) -> { next(level) -> {cat, a, b, fresh} | null, left() }
     Never repeats an item. In a single category the chain goes on until no fair pair is left. */
  HL.run = function (cats, rng, opts) {
    opts = opts || {};
    var seg = opts.seg || 3;
    var used = {};
    var dead = {};
    var cur = null, known = null, segLeft = 0, lastCat = null;

    function isUsed(cat, it) { return !!(used[cat.id] && used[cat.id][it.id]); }
    function mark(cat, it) { (used[cat.id] = used[cat.id] || {})[it.id] = true; }

    function pickNext(cat, a, level) {
      var all = [], band = [], i, it, g, t;
      var bd = BANDS[level] || BANDS[1];
      for (i = 0; i < cat.items.length; i++) {
        it = cat.items[i];
        if (isUsed(cat, it) || !HL.fair(cat, a, it)) { continue; }
        all.push(it);
        g = HL.gap(cat, a, it);
        t = gapT(cat, g);
        if (t >= bd[0] && t <= bd[1]) { band.push(it); }
      }
      var pool = band.length ? band : all;
      if (!pool.length) { return null; }
      /* balance the answer: choose the direction first, then an item */
      var up = [], down = [];
      for (i = 0; i < pool.length; i++) { (pool[i].v > a.v ? up : down).push(pool[i]); }
      var side = !up.length ? down : (!down.length ? up : (rng() < 0.5 ? up : down));
      return side[Math.floor(rng() * side.length)];
    }

    function pickPair(cat, level) {
      var free = [], i;
      for (i = 0; i < cat.items.length; i++) { if (!isUsed(cat, cat.items[i])) { free.push(cat.items[i]); } }
      /* Fisher-Yates with our rng, then the first item that has a fair partner */
      for (i = free.length - 1; i > 0; i--) {
        var j = Math.floor(rng() * (i + 1)), tmp = free[i]; free[i] = free[j]; free[j] = tmp;
      }
      for (i = 0; i < free.length; i++) {
        mark(cat, free[i]);
        var b = pickNext(cat, free[i], level);
        if (b) { return [free[i], b]; }
        used[cat.id][free[i].id] = false;
      }
      return null;
    }

    function chooseCat() {
      var alive = [], i, total = 0;
      for (i = 0; i < cats.length; i++) {
        if (!dead[cats[i].id] && !(opts.mix && cats.length > 1 && cats[i] === lastCat)) { alive.push(cats[i]); }
      }
      if (!alive.length) {
        for (i = 0; i < cats.length; i++) { if (!dead[cats[i].id]) { alive.push(cats[i]); } }
      }
      if (!alive.length) { return null; }
      /* weight by sqrt of size so big categories do not drown the small ones */
      for (i = 0; i < alive.length; i++) { total += Math.sqrt(alive[i].items.length); }
      var r = rng() * total;
      for (i = 0; i < alive.length; i++) {
        r -= Math.sqrt(alive[i].items.length);
        if (r <= 0) { return alive[i]; }
      }
      return alive[alive.length - 1];
    }

    function next(level) {
      var guard = 0;
      while (guard++ < 200) {
        var fresh = false, b = null;
        if (!cur || (opts.mix && segLeft <= 0)) {
          cur = chooseCat();
          if (!cur) { return null; }
          known = null;
          segLeft = seg;
        }
        if (known) { b = pickNext(cur, known, level); }
        if (!b) {
          var pair = pickPair(cur, level);
          if (!pair) {
            dead[cur.id] = true;
            cur = null;
            if (!opts.mix && cats.length === 1) { return null; }
            continue;
          }
          known = pair[0];
          b = pair[1];
          fresh = true;
        }
        mark(cur, b);
        var round = { cat: cur, a: known, b: b, fresh: fresh };
        known = b;
        lastCat = cur;
        segLeft--;
        return round;
      }
      return null;
    }

    return { next: next };
  };

  /* A fixed set of n rounds with a difficulty ramp (daily game, party game). */
  HL.plan = function (cats, rng, n) {
    var run = HL.run(cats, rng, { mix: cats.length > 1, seg: 2 });
    var out = [];
    for (var i = 0; i < n; i++) {
      var level = i < Math.ceil(n * 0.3) ? 0 : (i < Math.ceil(n * 0.7) ? 1 : 2);
      var r = run.next(level);
      if (!r) { break; }
      out.push(r);
    }
    return out;
  };

  /* ------------------------------------------------------------------- data */
  var CYR = /[А-Яа-яЁё]/;
  var LAT = /[A-Za-z]/;
  var TEXT = EN ? LAT : CYR;               /* a name must be written in the TV language */
  var LANG_KEYS = ['title', 'q', 'measure', 'hi', 'lo', 'asof'];

  /* The category as this TV shows it: in English the *_en twins (title_en, q_en, …, items name_en / sub_en)
     become the plain fields, in Russian the plain fields stay; items without a name in the language are
     dropped. A category with no English texts at all is null in English (the game keeps its bundled one). */
  HL.localize = function (c, en) {
    if (!c || typeof c !== 'object') { return c; }
    if (en === undefined) { en = EN; }
    var out = {}, k, i, it, o, name;
    for (k in c) { if (Object.prototype.hasOwnProperty.call(c, k) && !/_en$/.test(k) && k !== 'items') { out[k] = c[k]; } }
    if (en) {
      if (typeof c.title_en !== 'string' || typeof c.q_en !== 'string') { return null; }
      for (i = 0; i < LANG_KEYS.length; i++) {
        k = LANG_KEYS[i];
        out[k] = c[k + '_en'] !== undefined ? c[k + '_en'] : (k === 'asof' ? null : c[k]);
      }
    }
    out.items = [];
    for (i = 0; c.items && i < c.items.length; i++) {
      it = c.items[i];
      if (!it) { continue; }
      name = en ? it.name_en : it.name;
      if (typeof name !== 'string' || !name) { continue; }
      o = { id: it.id, name: name, v: it.v };
      if (en ? it.sub_en : it.sub) { o.sub = en ? it.sub_en : it.sub; }
      if (it.img) { o.img = it.img; }
      if (it.img && typeof it.credit === 'string' && it.credit) { o.credit = it.credit.slice(0, 120); }
      out.items.push(o);
    }
    return out;
  };
  /* a whole data set (HL_BUNDLED / HL_NEWYEAR shape) in this TV's language */
  HL.localizeSet = function (set, en) {
    var out = {}, k, i, c;
    for (k in set) { if (Object.prototype.hasOwnProperty.call(set, k) && !/_en$/.test(k)) { out[k] = set[k]; } }
    if ((en === undefined ? EN : en) && set.title_en) { out.title = set.title_en; }
    out.categories = [];
    for (i = 0; i < set.categories.length; i++) { c = HL.localize(set.categories[i], en); if (c) { out.categories.push(c); } }
    return out;
  };

  /* Is this category usable by the game? Returns '' or the reason. */
  HL.checkCategory = function (c) {
    if (!c || typeof c !== 'object') { return 'not an object'; }
    var need = ['id', 'title', 'q', 'measure', 'hi', 'lo', 'fmt'];
    for (var i = 0; i < need.length; i++) {
      if (typeof c[need[i]] !== 'string' || !c[need[i]]) { return 'no ' + need[i]; }
    }
    if (!HL.FMTS[c.fmt]) { return 'unknown fmt ' + c.fmt; }
    if (!c.gap || (c.gap.mode !== 'ratio' && c.gap.mode !== 'abs') || !(c.gap.min > 0) || !(c.gap.max > c.gap.min)) { return 'bad gap'; }
    if (!c.items || !(c.items.length >= 12)) { return 'too few items'; }
    return '';
  };

  /* Clean one category from the hub: drop broken items and duplicates. */
  HL.cleanCategory = function (c) {
    var items = [], ids = {}, names = {};
    for (var i = 0; i < c.items.length; i++) {
      var it = c.items[i];
      if (!it || typeof it.id !== 'string' || typeof it.name !== 'string' || typeof it.v !== 'number' || !isFinite(it.v)) { continue; }
      if (!TEXT.test(it.name) && !/\d/.test(it.name)) { continue; }
      if (EN && CYR.test(it.name)) { continue; }
      if (c.gap.mode === 'ratio' && !(it.v > 0)) { continue; }
      if (ids[it.id] || names[it.name]) { continue; }
      ids[it.id] = names[it.name] = true;
      items.push(it);
    }
    var out = {};
    for (var k in c) { if (Object.prototype.hasOwnProperty.call(c, k)) { out[k] = c[k]; } }
    out.items = items;
    return out;
  };

  /* Hub categories replace bundled ones with the same id; new ids are appended;
     bundled categories the hub does not have stay. Broken hub categories are ignored. */
  HL.merge = function (bundled, pack) {
    var out = { version: bundled.version, built: bundled.built, source: 'bundled', categories: bundled.categories.slice(), fromHub: 0, rejected: [] };
    if (!pack || pack === bundled || pack.version !== HL.PACK_VERSION || !pack.categories || !pack.categories.length) { return out; }
    out.built = pack.built || bundled.built;
    for (var i = 0; i < pack.categories.length; i++) {
      var c = HL.localize(pack.categories[i]);
      if (c === null) { out.rejected.push(pack.categories[i].id + ': no English texts'); continue; }
      var why = HL.checkCategory(c);
      if (!why) {
        c = HL.cleanCategory(c);
        why = HL.checkCategory(c);
      }
      if (why) { out.rejected.push((c && c.id) + ': ' + why); continue; }
      var at = -1;
      for (var j = 0; j < out.categories.length; j++) { if (out.categories[j].id === c.id) { at = j; } }
      if (at >= 0) { out.categories[at] = c; } else { out.categories.push(c); }
      out.fromHub++;
    }
    return out;
  };

  return HL;
})();
