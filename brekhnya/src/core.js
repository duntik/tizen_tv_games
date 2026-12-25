/* «Брехня» — shared state and pure game logic (no DOM): data, settings, season, text normalising and the
   "is this the truth?" matcher, building the answer list, scoring. tests/test_engine.js checks it in Node. */
var Brek = (function () {
  'use strict';
  var B = {};
  /* language: LANG / L(ru, en) come from lang.js on the TV; in Node the tests may set global.LANG */
  var EN = typeof LANG !== 'undefined' && LANG === 'en';
  var L = typeof window !== 'undefined' && typeof window.L === 'function' ? window.L : function (ru, en) { return EN && en !== undefined ? en : ru; };
  B.GAME = 'brekhnya';
  B.PACK = 'brekhnya_facts';
  B.MIN_PLAYERS = 3;
  B.MAX_PLAYERS = 8;
  B.MAX_LIE = 30;                       /* characters a lie may have on the phone */
  B.POINTS = { truth: 1000, fool: 500, like: 100 };
  B.FEST_CAT = 'newyear';

  /* ------------------------------------------------------------------ data */
  B.data = null;
  B.source = 'bundled';
  /* The pack holds both languages: items (Russian) and items_en (English); rubrics carry name/short and
     name_en/short_en. B.data is the view in the TV's language: {version, cats, items}. */
  B.langItems = function (d) { return EN ? d.items_en : d.items; };
  B.setData = function (d, source) {
    var cats = [], i, c;
    for (i = 0; i < d.cats.length; i++) {
      c = d.cats[i];
      cats.push({ id: c.id, season: !!c.season, name: EN && c.name_en ? c.name_en : c.name, short: EN && c.short_en ? c.short_en : c.short });
    }
    B.raw = d;
    B.data = { version: d.version, cats: cats, items: B.langItems(d) };
    B.source = source || 'bundled';
    B.byId = {};
    B.catName = {};
    for (i = 0; i < B.data.items.length; i++) { B.byId[B.data.items[i].id] = B.data.items[i]; }
    for (i = 0; i < cats.length; i++) { B.catName[cats[i].id] = cats[i].name; }
  };
  /* usable in this language? (an older hub pack without items_en is refused in English → the bundled set) */
  B.okData = function (d) {
    if (!d || d.version !== 1 || !(d.cats instanceof Array)) { return false; }
    var items = B.langItems(d);
    if (!(items instanceof Array) || items.length < 40) { return false; }
    for (var i = 0; i < items.length; i++) {
      var q = items[i];
      if (!q || !q.id || !q.cat || typeof q.q !== 'string' || q.q.indexOf('____') < 0 || !q.a || !(q.alt instanceof Array) ||
          !(q.lies instanceof Array) || q.lies.length < 3) { return false; }
    }
    return true;
  };
  B.itemsOf = function (cats) {
    var out = [];
    for (var i = 0; i < B.data.items.length; i++) { if (cats.indexOf(B.data.items[i].cat) >= 0) { out.push(B.data.items[i]); } }
    return out;
  };
  B.normalCats = function () {
    var out = [];
    for (var i = 0; i < B.data.cats.length; i++) { if (!B.data.cats[i].season) { out.push(B.data.cats[i]); } }
    return out;
  };

  /* -------------------------------------------------------------- settings */
  B.LENGTHS = ['short', 'normal', 'long'];
  B.LENGTH_PLAN = { short: [2, 2], normal: [3, 3], long: [4, 4] };   /* questions in round 1, round 2; + the final */
  B.WRITE_TIMES = [45, 60, 90];
  B.VOTE_SECS = 35;
  B.PICK_SECS = 15;
  B.DEFAULTS = { length: 'normal', write: 60, cats: null, fest: 'auto', snow: true };
  B.cfg = null;
  B.loadCfg = function () {
    var c = TV.store.get('cfg', null) || {}, k;
    B.cfg = {};
    for (k in B.DEFAULTS) { if (B.DEFAULTS.hasOwnProperty(k)) { B.cfg[k] = c.hasOwnProperty(k) ? c[k] : B.DEFAULTS[k]; } }
    if (B.LENGTHS.indexOf(B.cfg.length) < 0) { B.cfg.length = 'normal'; }
    if (B.WRITE_TIMES.indexOf(B.cfg.write) < 0) { B.cfg.write = 60; }
    if (['auto', 'on', 'off'].indexOf(B.cfg.fest) < 0) { B.cfg.fest = 'auto'; }
  };
  B.saveCfg = function () { TV.store.set('cfg', B.cfg); };
  B.cycle = function (list, value) { var i = list.indexOf(value); return list[(i + 1) % list.length]; };
  /* the rubrics chosen for a normal game (all of them by default) */
  B.activeCats = function () {
    var all = B.normalCats(), ids = [], i, out = [];
    for (i = 0; i < all.length; i++) { ids.push(all[i].id); }
    if (!(B.cfg.cats instanceof Array)) { return ids; }
    for (i = 0; i < B.cfg.cats.length; i++) { if (ids.indexOf(B.cfg.cats[i]) >= 0) { out.push(B.cfg.cats[i]); } }
    return out.length ? out : ids;
  };
  B.setActiveCats = function (list) { B.cfg.cats = list; B.saveCfg(); };

  /* ---------------------------------------------------------------- season */
  /* test hook: window.BREK_TODAY = '2026-12-24' */
  B.today = function () {
    var t = typeof window !== 'undefined' ? window.BREK_TODAY : null;
    if (t) { var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(t); if (m) { return new Date(+m[1], +m[2] - 1, +m[3], 12); } }
    return new Date();
  };
  B.inSeason = function (d) {
    d = d || B.today();
    var m = d.getMonth(), day = d.getDate();
    return (m === 11 && day >= 1) || (m === 0 && day <= 15);
  };
  B.festVisible = function () {
    var f = B.cfg ? B.cfg.fest : 'auto';
    return f === 'on' || (f !== 'off' && B.inSeason());
  };

  /* --------------------------------------------------------------- helpers */
  B.lang = EN ? 'en' : 'ru';
  B.plural = function (n, one, few, many) {
    if (B.lang === 'en') { return Math.abs(n) === 1 ? one : many; }
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) { return many; }
    if (b > 1 && b < 5) { return few; }
    if (b === 1) { return one; }
    return many;
  };
  B.pts = function (n) { return n + ' ' + B.plural(n, L('очко', 'point'), L('очка', 'points'), L('очков', 'points')); };
  /* 1 -> «1-е место» / "1st place" */
  B.place = function (n) {
    if (B.lang !== 'en') { return n + '-е место'; }
    var t = n % 100, u = n % 10, suf = (t > 10 && t < 14) ? 'th' : u === 1 ? 'st' : u === 2 ? 'nd' : u === 3 ? 'rd' : 'th';
    return n + suf + ' place';
  };
  B.fmt = function (n) {           /* 12500 -> "12 500" (narrow no-break space) */
    var s = String(Math.abs(n)), out = '';
    while (s.length > 3) { out = '\u202f' + s.slice(-3) + out; s = s.slice(0, -3); }
    return (n < 0 ? '−' : '') + s + out;
  };

  /* -------------------------------------------------------------- matching
     norm(): lower case, ё -> е, anything that is not a letter or a digit -> space, collapsed. */
  B.norm = function (s) {
    s = String(s || '').toLowerCase().replace(/ё/g, 'е');
    s = s.replace(/[éèêë]/g, 'e').replace(/[áàâä]/g, 'a').replace(/[óòôö]/g, 'o').replace(/[úùûü]/g, 'u').replace(/[íìîï]/g, 'i');
    s = s.replace(/[^0-9a-zа-я]+/g, ' ');
    /* English: articles and the "s" of "dog's" carry no meaning ("a cube" = "cube", "the Moon" = "moon") */
    if (EN) { s = (' ' + s + ' ').replace(/ (the|a|an|s)(?= )/g, ' ').replace(/ (the|a|an|s)(?= )/g, ' '); }
    return s.replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
  };
  /* a very small Russian stemmer: cuts one common ending off words long enough to keep a stem of 3+ letters */
  var ENDINGS = ['иями', 'ями', 'ами', 'ого', 'его', 'ому', 'ему', 'ыми', 'ими', 'ией', 'иям', 'иях', 'ых', 'их', 'ые', 'ым', 'им', 'ой', 'ей', 'ий', 'ый', 'ая', 'яя', 'ое', 'ее',
                 'ую', 'юю', 'ов', 'ев', 'ах', 'ях', 'ом', 'ем', 'ам', 'ям', 'ия', 'ие', 'ию', 'ии', 'ы', 'и', 'а', 'я', 'о', 'е', 'у', 'ю', 'ь', 'й'];
  /* a tiny English stemmer: plural -s/-es/-ies, -ing, -ed ("cubes" = "cube", "flies" = "fly", "jumping" = "jump") */
  function stemEn(w) {
    if (w.length < 4) { return w; }
    if (/ies$/.test(w) && w.length > 4) { return w.slice(0, -3) + 'y'; }
    if (/(ss|sh|ch|x|z)es$/.test(w)) { return w.slice(0, -2); }
    if (/ing$/.test(w) && w.length >= 6) { return w.slice(0, -3); }
    if (/ed$/.test(w) && w.length >= 5) { return w.slice(0, -2); }
    if (/s$/.test(w) && !/(ss|us|is)$/.test(w)) { return w.slice(0, -1); }
    return w;
  }
  B.stem = function (w) {
    if (/^[a-z]+$/.test(w)) { return stemEn(w); }
    if (w.length < 4 || /^[0-9]+$/.test(w)) { return w; }
    for (var i = 0; i < ENDINGS.length; i++) {
      var e = ENDINGS[i];
      if (w.length - e.length >= 3 && w.slice(-e.length) === e) { return w.slice(0, -e.length); }
    }
    return w;
  };
  B.stems = function (s) {
    var words = B.norm(s).split(' '), out = [];
    for (var i = 0; i < words.length; i++) { if (words[i]) { out.push(B.stem(words[i])); } }
    return out;
  };
  B.lev = function (a, b) {
    if (a === b) { return 0; }
    var m = a.length, n = b.length, i, j, prev = [], cur;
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
  };
  function tolerance(len) { return len >= 8 ? 2 : (len >= 5 ? 1 : 0); }
  function digits(s) { return (s.match(/[0-9]+/g) || []).join(' '); }
  /* "these two strings say the same thing": equal after normalising, or word by word the same stem / one typo
     away ("пингвинов" = "пингвины", "каалы" = "коалы"), but "враки от Димы" is not "враки от Вики" */
  B.same = function (a, b) {
    var na = B.norm(a), nb = B.norm(b), i;
    if (!na || !nb) { return false; }
    if (na === nb) { return true; }
    if (digits(na) !== digits(nb)) { return false; }            /* "25 декабря" is not "31 декабря" */
    var wa = na.split(' '), wb = nb.split(' ');
    if (wa.length === wb.length) {
      var all = true;
      for (i = 0; i < wa.length; i++) {
        var x = wa[i], y = wb[i];
        if (x === y || (x.length >= 4 && B.stem(x) === B.stem(y) && B.stem(x).length >= 3)) { continue; }
        /* a typo, but never in the first letter ("million" is not "billion", "northern" is not "southern") */
        if (x.charAt(0) === y.charAt(0) && B.lev(x, y) <= tolerance(Math.min(x.length, y.length))) { continue; }
        all = false; break;
      }
      if (all) { return true; }
    }
    var ja = wa.join(''), jb = wb.join('');                       /* "морская капуста" = "морскаякапуста" */
    return ja.length >= 6 && B.lev(ja, jb) <= (wa.length === wb.length ? 0 : 1);
  };
  /* is a typed lie actually the truth (or close enough to give it away)? */
  B.isTruth = function (text, item) {
    var n = B.norm(text), variants = [item.a].concat(item.alt || []), i, j;
    if (!n) { return false; }
    var mine = B.stems(n);
    for (i = 0; i < variants.length; i++) {
      var v = B.norm(variants[i]);
      if (!v) { continue; }
      if (B.same(n, v)) { return true; }
      /* every meaningful stem of the variant appears in the lie, and the lie is not much longer
         ("живые коалы" for "коалы", "20 лет" for "20") */
      var vs = B.stems(v), all = true, meaningful = 0;
      for (j = 0; j < vs.length; j++) {
        if (vs[j].length >= 3 || /^[0-9]+$/.test(vs[j]) || NEG.indexOf(vs[j]) >= 0) {
          meaningful++;
          if (mine.indexOf(vs[j]) < 0 && !near(vs[j], mine)) { all = false; break; }
        }
      }
      if (all && meaningful > 0 && mine.length <= vs.length + 2) { return true; }
    }
    return false;
  };
  var NEG = ['не', 'ни', 'без', 'no', 'not'];
  function near(stem, list) {
    if (stem.length < 5) { return false; }
    for (var k = 0; k < list.length; k++) { if (list[k].length >= 5 && list[k].charAt(0) === stem.charAt(0) && B.lev(stem, list[k]) <= 1) { return true; } }
    return false;
  }
  /* how a lie or the truth is printed on the TV and the phones: one style for all, so the truth does not stand out */
  B.display = function (s) {
    s = String(s || '').replace(/[«»"“”„'`]/g, '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
    s = s.replace(/[.!?,;:…]+$/g, '').replace(/^\s+|\s+$/g, '');
    return s.toUpperCase();
  };
  /* is a typed lie usable at all? returns null if fine, else the reason */
  B.badLie = function (text) {
    var n = B.norm(text);
    if (!n) { return 'empty'; }
    if (n.replace(/ /g, '').length < 2 && !/^[0-9]$/.test(n)) { return 'short'; }
    return null;
  };

  /* ------------------------------------------------------- the answer list
     opts: {item, lies: {pid: text}, slots: [pid, …] (players who did not write: the house lies in for them),
            minLies, rng}
     -> [{oid, text, by: pid|null, house: bool, truth: bool, slot: pid|null}] shuffled.
     The truth carries truth:true only in the TV's memory; what is sent or drawn is just {oid, text}. */
  B.newOid = function (rng, taken) {
    var abc = 'abcdefghjkmnpqrstuvwxyz23456789', s;
    do {
      s = '';
      for (var i = 0; i < 4; i++) { s += abc.charAt(Math.floor(rng() * abc.length)); }
    } while (taken[s]);
    taken[s] = 1;
    return s;
  };
  B.buildOptions = function (o) {
    var rng = o.rng || Math.random, item = o.item, list = [], taken = {}, used = [item.a], pid, i;
    for (pid in o.lies) {
      if (!o.lies.hasOwnProperty(pid)) { continue; }
      list.push({ text: B.display(o.lies[pid]), by: pid, house: false, truth: false, slot: null });
      used.push(o.lies[pid]);
    }
    /* the house lies not already said by somebody */
    var free = [];
    var house = TV.shuffle(item.lies, rng);
    for (i = 0; i < house.length; i++) {
      var clash = false;
      for (var k = 0; k < used.length; k++) { if (B.same(house[i], used[k])) { clash = true; break; } }
      if (!clash && !B.isTruth(house[i], item)) { free.push(house[i]); }
    }
    var slots = o.slots || [];
    for (i = 0; i < slots.length && free.length; i++) {
      list.push({ text: B.display(free.shift()), by: null, house: true, truth: false, slot: slots[i] });
    }
    while (list.length < (o.minLies || 0) && free.length) {
      list.push({ text: B.display(free.shift()), by: null, house: true, truth: false, slot: null });
    }
    list.push({ text: B.display(item.a), by: null, house: false, truth: true, slot: null });
    list = TV.shuffle(list, rng);
    for (i = 0; i < list.length; i++) { list[i].oid = B.newOid(rng, taken); }
    return list;
  };
  /* which options a player may pick: everything except their own lie (or the house lie standing in for them) */
  B.optionsFor = function (options, pid) {
    var out = [];
    for (var i = 0; i < options.length; i++) {
      if (options[i].by === pid || options[i].slot === pid) { continue; }
      out.push(options[i]);
    }
    return out;
  };
  B.optByOid = function (options, oid) {
    for (var i = 0; i < options.length; i++) { if (options[i].oid === oid) { return options[i]; } }
    return null;
  };

  /* -------------------------------------------------------------- scoring
     -> {gains: {pid: n}, found: [pid], fooled: {author: [victims]}, pickers: {oid: [pid]}, likes: {oid: n},
         parts: {pid: {truth, fool, like}}} */
  B.score = function (options, votes, likes, mult, roster) {
    var res = { gains: {}, found: [], fooled: {}, pickers: {}, likes: {}, parts: {} }, i, pid, o;
    for (i = 0; i < roster.length; i++) { res.gains[roster[i]] = 0; res.parts[roster[i]] = { truth: 0, fool: 0, like: 0 }; }
    for (i = 0; i < options.length; i++) { res.pickers[options[i].oid] = []; res.likes[options[i].oid] = 0; }
    function add(p, kind, n) {
      if (!res.parts[p]) { res.parts[p] = { truth: 0, fool: 0, like: 0 }; res.gains[p] = 0; }
      res.parts[p][kind] += n;
      res.gains[p] += n;
    }
    for (pid in votes) {
      if (!votes.hasOwnProperty(pid)) { continue; }
      o = B.optByOid(options, votes[pid]);
      if (!o || o.by === pid || o.slot === pid) { continue; }                 /* own lie: never counts */
      res.pickers[o.oid].push(pid);
      if (o.truth) { res.found.push(pid); add(pid, 'truth', B.POINTS.truth * mult); }
      else if (o.by) {
        (res.fooled[o.by] = res.fooled[o.by] || []).push(pid);
        add(o.by, 'fool', B.POINTS.fool * mult);
      }
    }
    for (pid in likes) {
      if (!likes.hasOwnProperty(pid)) { continue; }
      o = B.optByOid(options, likes[pid]);
      if (!o || o.by === pid || o.slot === pid) { continue; }
      res.likes[o.oid]++;
      if (o.by) { add(o.by, 'like', B.POINTS.like); }
    }
    return res;
  };

  /* the order in which the TV opens the answers: lies that fooled someone (fewest victims first), the truth last */
  B.revealOrder = function (options, pickers, rng) {
    var lies = [], truth = null, i;
    for (i = 0; i < options.length; i++) {
      if (options[i].truth) { truth = options[i]; }
      else if (pickers[options[i].oid] && pickers[options[i].oid].length) { lies.push(options[i]); }
    }
    lies = TV.shuffle(lies, rng);
    lies.sort(function (a, b) { return pickers[a.oid].length - pickers[b.oid].length; });
    lies.push(truth);
    return lies;
  };

  /* the game plan: [{round: 1|2|3, mult}] */
  B.plan = function (length) {
    var p = B.LENGTH_PLAN[length] || B.LENGTH_PLAN.normal, out = [], i;
    for (i = 0; i < p[0]; i++) { out.push({ round: 1, mult: 1 }); }
    for (i = 0; i < p[1]; i++) { out.push({ round: 2, mult: 2 }); }
    out.push({ round: 3, mult: 3 });
    return out;
  };
  /* a question from these rubrics, preferring ones not played lately and not this game */
  B.pickQuestion = function (cats, avoid, rng) {
    var pool = B.itemsOf(cats), fresh = [], i;
    for (i = 0; i < pool.length; i++) { if (avoid.indexOf(pool[i].id) < 0) { fresh.push(pool[i]); } }
    if (!fresh.length) { fresh = pool; }
    return fresh.length ? TV.pick(fresh, rng || Math.random) : null;
  };
  /* up to n rubrics to offer, among those that still have questions */
  B.offerCats = function (cats, n, rng) {
    var ok = [];
    for (var i = 0; i < cats.length; i++) { if (B.itemsOf([cats[i]]).length) { ok.push(cats[i]); } }
    return TV.shuffle(ok, rng || Math.random).slice(0, n);
  };
  /* question text split around the blank */
  B.parts = function (q) {
    var i = q.indexOf('____');
    return i < 0 ? [q, ''] : [q.slice(0, i), q.slice(i + 4)];
  };
  B.phoneQ = function (q) { return q.replace('____', '…'); };

  return B;
})();
if (typeof module !== 'undefined') { module.exports = Brek; }
