/* «Квиз» — core: settings, question pool, selection without repeats, scoring. No UI here. */
var Quiz = (function () {
  'use strict';

  var Q = {};
  /* language (kit 1.3: TV.lang, English by default) */
  var EN = TV.lang === 'en';
  function L(ru, en) { return EN ? en : ru; }
  Q.EN = EN;
  Q.L = L;
  Q.DAILY_KEY = EN ? 'daily_en' : 'daily';      /* the daily ten differ by language */

  Q.GAME = 'quiz';
  Q.TITLE = L('Квиз', 'Quiz');
  Q.PACK = 'quiz_questions';
  Q.PACK_VERSION = 1;
  Q.IMG_PACK = 'quiz_images';
  Q.IMG_PACK_VERSION = 1;
  /* photos of the hub pack are Wikimedia Commons files, loaded by URL at run time */
  Q.IMG_BASE = 'https://commons.wikimedia.org/wiki/Special:FilePath/';

  /* the built-in categories (tools/questions_*.py); «order» places them among the categories of questions/*.txt */
  Q.CATS = [
    { id: 'history', name: L('История', 'History'), mark: L('Ис', 'Hi'), color: 'orange', order: 10 },
    { id: 'geo', name: L('География', 'Geography'), mark: L('Ге', 'Ge'), color: 'teal', order: 12 },
    { id: 'science', name: L('Наука', 'Science'), mark: L('На', 'Sc'), color: 'blue', order: 16 },
    { id: 'animals', name: L('Животные', 'Animals'), mark: L('Жи', 'An'), color: 'green', order: 20 },
    { id: 'film', name: L('Кино и сериалы', 'Film & TV'), mark: L('Ки', 'Fi'), color: 'red', order: 30 },
    { id: 'music', name: L('Музыка', 'Music'), mark: '\u266a', color: 'pink', order: 36 },
    { id: 'lit', name: L('Литература', 'Books'), mark: L('Ли', 'Bo'), color: 'yellow', order: 38 },
    { id: 'sport', name: L('Спорт', 'Sport'), mark: L('Сп', 'Sp'), color: 'green', order: 50 },
    { id: 'tech', name: L('Техника', 'Tech'), mark: L('Те', 'Te'), long: L('Техника и технологии', 'Technology'), color: 'blue', order: 56 },
    { id: 'food', name: L('Еда', 'Food'), mark: L('Ед', 'Fo'), color: 'orange', order: 60 },
    { id: 'misc', name: L('Обо всём', 'Anything goes'), mark: '?!', color: 'purple', order: 90 }
  ];
  /* 1.2.0: the categories of the category files (src/cats.js, made from questions/*.txt): a new file is a new
     category, no code to change. A category with no questions in this language is not listed. */
  (function () {
    var list = typeof QUIZ_CATS !== 'undefined' && QUIZ_CATS ? QUIZ_CATS : [], i, c, have = {};
    for (i = 0; i < Q.CATS.length; i++) { have[Q.CATS[i].id] = 1; }
    for (i = 0; i < list.length; i++) {
      c = list[i];
      if (!c || have[c.id] || c.id === 'newyear' || !(EN ? c.n_en : c.n_ru)) { continue; }
      have[c.id] = 1;
      Q.CATS.push({ id: c.id, name: L(c.ru, c.en), mark: L(c.mark_ru, c.mark_en), color: c.color || 'purple', order: c.order || 50, extra: true });
    }
    Q.CATS.sort(function (a, b) { return a.order - b.order || (a.id < b.id ? -1 : 1); });
  })();
  /* the seasonal category: in Q.CATS (the list players see) only while the festive mode is visible */
  Q.FEST = { id: 'newyear', name: L('Новый год', 'Christmas'), mark: '\u2744', long: L('Новый год и Рождество', 'Christmas & New Year'), color: 'red', order: 99 };
  Q.BASE_CATS = Q.CATS.slice(0);
  Q.cat = function (id) {
    if (id === Q.FEST.id) { return Q.FEST; }
    for (var i = 0; i < Q.BASE_CATS.length; i++) { if (Q.BASE_CATS[i].id === id) { return Q.BASE_CATS[i]; } }
    return null;
  };
  Q.catName = function (id) {
    if (id === Q.FEST.id) { return Q.FEST.name; }
    for (var i = 0; i < Q.BASE_CATS.length; i++) { if (Q.BASE_CATS[i].id === id) { return Q.BASE_CATS[i].name; } }
    return L('Обо всём', 'Anything goes');
  };
  function knownCat(id) {
    if (id === Q.FEST.id) { return true; }
    for (var i = 0; i < Q.BASE_CATS.length; i++) { if (Q.BASE_CATS[i].id === id) { return true; } }
    return false;
  }

  Q.LENGTHS = [
    { id: 's', n: 8, name: L('Короткая', 'Short'), note: L('8 вопросов · около 6 минут', '8 questions · about 6 minutes') },
    { id: 'm', n: 12, name: L('Обычная', 'Normal'), note: L('12 вопросов · около 9 минут', '12 questions · about 9 minutes') },
    { id: 'l', n: 18, name: L('Длинная', 'Long'), note: L('18 вопросов · около 14 минут', '18 questions · about 14 minutes') }
  ];
  Q.DIFFS = [
    { id: 'any', name: L('любая', 'any'), levels: [1, 2, 3] },
    { id: 'easy', name: L('полегче', 'easier'), levels: [1, 2] },
    { id: 'hard', name: L('посложнее', 'harder'), levels: [2, 3] }
  ];
  Q.SECS = [15, 20, 30];
  Q.BUZZ_SECS = [10, 20, 30];          /* «Кто быстрее»: time for the one who pressed first */
  /* round mixes of a phone game: classic = choice + «Ближе всех» / «Кто быстрее» + «Ставка» (0.2);
     mix = every round type; off = plain questions only */
  Q.ROUND_SETS = [
    { id: 'mix', name: L('микс раундов', 'mixed rounds') },
    { id: 'classic', name: L('классика', 'classic') },
    { id: 'off', name: L('только вопросы', 'questions only') }
  ];
  Q.TEAMS = [
    { color: 'red', name: L('Красные', 'Red') },
    { color: 'blue', name: L('Синие', 'Blue') },
    { color: 'yellow', name: L('Жёлтые', 'Yellow') },
    { color: 'green', name: L('Зелёные', 'Green') }
  ];
  /* colours of the four answers: the same on the TV tiles and on the phone buttons */
  Q.ANSWER_COLORS = ['red', 'blue', 'yellow', 'green'];
  Q.LETTERS = ['A', 'B', 'C', 'D'];

  /* ------------------------------------------------------------ settings */
  var DEFAULTS = { len: 'm', cats: [], diff: 'any', secs: 20, teams: 0, pace: 'auto', rounds: 'mix', buzzSecs: 20,
                   imgq: 'hi', hsPlayers: 2, hsLen: 6, fest: 'auto', snow: true };
  Q.cfg = {};
  Q.loadCfg = function () {
    var saved = TV.store.get('cfg', {}) || {};
    var k;
    for (k in DEFAULTS) { if (DEFAULTS.hasOwnProperty(k)) { Q.cfg[k] = saved[k] !== undefined ? saved[k] : DEFAULTS[k]; } }
    if (Object.prototype.toString.call(Q.cfg.cats) !== '[object Array]') { Q.cfg.cats = []; }
    if (Q.cfg.fest !== 'on' && Q.cfg.fest !== 'off') { Q.cfg.fest = 'auto'; }
    /* 0.2 stored «Особые раунды» as a boolean */
    if (saved.rounds === undefined && saved.specials !== undefined) { Q.cfg.rounds = saved.specials === false ? 'off' : 'classic'; }
    if (Q.cfg.rounds !== 'classic' && Q.cfg.rounds !== 'off') { Q.cfg.rounds = 'mix'; }
    if (Q.BUZZ_SECS.indexOf(Q.cfg.buzzSecs) < 0) { Q.cfg.buzzSecs = 20; }
    if (Q.cfg.imgq !== 'eco') { Q.cfg.imgq = 'hi'; }
    delete Q.cfg.specials;
    Q.mode = 'normal';
    Q.syncCats();
  };
  /* in the festive mode cats/diff/len are a temporary preset; what is stored is always the normal profile */
  var PROFILE = ['cats', 'diff', 'len'];
  var normal = null;
  Q.saveCfg = function () {
    var out = {}, k, i;
    for (k in Q.cfg) { if (Q.cfg.hasOwnProperty(k)) { out[k] = Q.cfg[k]; } }
    if (Q.mode === 'fest' && normal) { for (i = 0; i < PROFILE.length; i++) { out[PROFILE[i]] = normal[PROFILE[i]]; } }
    TV.store.set('cfg', out);
  };

  /* ------------------------------------------------------- festive mode
     Visible (home tile + category) from 1 December to 15 January by the TV clock, or always / never
     (settings: cfg.fest = 'auto' | 'on' | 'off'). */
  Q.mode = 'normal';
  Q.inSeason = function (d) {
    d = d || new Date();
    var m = d.getMonth(), day = d.getDate();
    return m === 11 || (m === 0 && day <= 15);
  };
  Q.festVisible = function () {
    if (Q.cfg.fest === 'on') { return true; }
    if (Q.cfg.fest === 'off') { return false; }
    return Q.inSeason();
  };
  /* Q.CATS = what the categories screen lists; drops the seasonal category from a stored choice when hidden */
  Q.syncCats = function () {
    var vis = Q.festVisible(), i;
    Q.CATS = vis ? Q.BASE_CATS.concat([Q.FEST]) : Q.BASE_CATS.slice(0);
    if (!vis && Q.mode === 'fest') { Q.setMode('normal'); }
    if (!vis && Q.cfg.cats) {
      i = Q.cfg.cats.indexOf(Q.FEST.id);
      if (i >= 0) { Q.cfg.cats.splice(i, 1); Q.saveCfg(); }
    }
  };
  Q.setMode = function (m) {
    var i, k;
    if (m === 'fest' && !Q.festVisible()) { m = 'normal'; }
    if (m === Q.mode) { return; }
    if (m === 'fest') {
      normal = {};
      for (i = 0; i < PROFILE.length; i++) { k = PROFILE[i]; normal[k] = k === 'cats' ? Q.cfg.cats.slice(0) : Q.cfg[k]; }
      Q.cfg.cats = [Q.FEST.id];
      Q.cfg.diff = 'easy';
      Q.cfg.len = 'm';
    } else if (normal) {
      for (i = 0; i < PROFILE.length; i++) { Q.cfg[PROFILE[i]] = normal[PROFILE[i]]; }
      normal = null;
    }
    Q.mode = m;
  };
  Q.title = function () { return Q.mode === 'fest' ? L('Новогодний квиз', 'Christmas quiz') : Q.TITLE; };
  /* questions a game may use: the seasonal ones only while the festive mode is visible */
  Q.usable = function (q) { return q.category !== Q.FEST.id || Q.festVisible(); };
  Q.poolSize = function (type) {
    var n = 0, list = type ? Q.pool[type] : Q.pool.choice.concat(Q.pool.number);
    if (type === 'all') { list = []; for (var t in Q.pool) { if (Q.pool.hasOwnProperty(t)) { list = list.concat(Q.pool[t]); } } }
    for (var i = 0; i < list.length; i++) { if (Q.usable(list[i])) { n++; } }
    return n;
  };
  Q.byId = function (list, id) {
    for (var i = 0; i < list.length; i++) { if (list[i].id === id) { return list[i]; } }
    return list[0];
  };
  Q.cycle = function (list, current, key) {
    var i, at = 0;
    for (i = 0; i < list.length; i++) { if ((key ? list[i][key] : list[i]) === current) { at = i; } }
    var next = list[(at + 1) % list.length];
    return key ? next[key] : next;
  };
  Q.catsLabel = function (cats) {
    if (!cats || !cats.length || cats.length === Q.CATS.length) { return L('все', 'all'); }
    if (cats.length === 1) { return Q.catName(cats[0]); }
    return cats.length + L(' из ', ' of ') + Q.CATS.length;
  };

  /* Russian plural: plural(5, 'вопрос', 'вопроса', 'вопросов') */
  Q.plural = function (n, one, few, many) {
    if (EN) { return Math.abs(n) === 1 ? one : many; }
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) { return many; }
    if (b > 1 && b < 5) { return few; }
    if (b === 1) { return one; }
    return many;
  };
  Q.pts = function (n) { return n + ' ' + Q.plural(n, L('очко', 'point'), L('очка', 'points'), L('очков', 'points')); };
  Q.fmt = function (n) {            /* 12 500 */
    var s = String(Math.abs(Math.round(n))), out = '';
    while (s.length > 3) { out = (EN ? ',' : '\u00a0') + s.slice(-3) + out; s = s.slice(0, -3); }
    return (n < 0 ? '−' : '') + s + out;
  };
  Q.ordinal = function (n) { var t = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'); return n + t; };
  Q.place = function (n) { return EN ? Q.ordinal(n) + ' place' : n + '-е место'; };

  /* ---------------------------------------------------------------- pool */
  Q.TYPES = ['choice', 'number', 'image', 'tf', 'order', 'odd', 'clues', 'multi', 'letters'];
  function emptyPool() { var p = {}; for (var i = 0; i < Q.TYPES.length; i++) { p[Q.TYPES[i]] = []; } return p; }
  Q.pool = emptyPool();
  Q.info = { source: 'bundled', own: 0, pack: 0, hub: null, images: 0, photos: 0, photoSource: 'none', extra: 0 };

  function isStr(s) { return typeof s === 'string' && s.replace(/\s+/g, '').length > 0; }

  function strList(a, n, max) {
    var i, j;
    if (Object.prototype.toString.call(a) !== '[object Array]' || a.length !== n) { return false; }
    for (i = 0; i < n; i++) {
      if (!isStr(a[i]) || a[i].length > max) { return false; }
      for (j = 0; j < i; j++) { if (a[i].toLowerCase() === a[j].toLowerCase()) { return false; } }
    }
    return true;
  }
  function isIdx(c, n) { return typeof c === 'number' && c >= 0 && c < n && Math.floor(c) === c; }
  /* a picture: flag (local SVG file), svg (inline markup), photo (a Wikimedia Commons file of the hub pack) */
  function saneImage(im) {
    if (!im || typeof im !== 'object') { return null; }
    var w = typeof im.w === 'number' && im.w > 0 ? im.w : 4, h = typeof im.h === 'number' && im.h > 0 ? im.h : 3;
    if (im.kind === 'flag' && isStr(im.src) && /^img\/[a-z0-9\/._-]+$/.test(im.src)) { return { kind: 'flag', src: im.src, w: w, h: h }; }
    if (im.kind === 'svg' && isStr(im.svg) && im.svg.indexOf('<svg') === 0 && !/<script|on[a-z]+=|javascript:|href=/i.test(im.svg)) {
      return { kind: 'svg', svg: im.svg, w: w, h: h };
    }
    if (im.kind === 'photo' && isStr(im.file) && im.file.length <= 240 && !/[\/?#]/.test(im.file) && isStr(im.licence) && im.licence.length <= 40) {
      return { kind: 'photo', file: im.file, w: w, h: h, licence: im.licence,
               author: isStr(im.author) ? String(im.author).slice(0, 80) : '' };
    }
    return null;
  }
  /* the new round types (QUIZ_EXTRA): id, text, category, difficulty + their own fields */
  function saneExtra(type, it) {
    if (!it || !isStr(it.id) || !isStr(it.text) || it.text.length > 200) { return null; }
    var q = { id: it.id, type: type, text: it.text, category: knownCat(it.category) ? it.category : 'misc',
              difficulty: it.difficulty === 1 || it.difficulty === 3 ? it.difficulty : 2 };
    if (isStr(it.explanation) && it.explanation.length <= 200) { q.explanation = it.explanation; }
    var i;
    if (type === 'tf') {
      if (typeof it.truth !== 'boolean') { return null; }
      q.truth = it.truth;
    } else if (type === 'order') {
      if (!strList(it.items, 4, 48) || Object.prototype.toString.call(it.values) !== '[object Array]' || it.values.length !== 4) { return null; }
      q.items = it.items.slice(0); q.values = [];
      for (i = 0; i < 4; i++) { q.values.push(isStr(it.values[i]) ? String(it.values[i]).slice(0, 30) : ''); }
    } else if (type === 'odd') {
      if (!strList(it.options, 4, 60) || !isIdx(it.correct, 4)) { return null; }
      q.options = it.options.slice(0); q.correct = it.correct;
    } else if (type === 'clues') {
      if (!strList(it.options, 4, 60) || !isIdx(it.correct, 4) || !strList(it.clues, 3, 100)) { return null; }
      q.options = it.options.slice(0); q.correct = it.correct; q.clues = it.clues.slice(0);
    } else if (type === 'multi') {
      if (!strList(it.options, 6, 40) || Object.prototype.toString.call(it.correct) !== '[object Array]' ||
          it.correct.length < 2 || it.correct.length > 4) { return null; }
      for (i = 0; i < it.correct.length; i++) { if (!isIdx(it.correct[i], 6) || it.correct.indexOf(it.correct[i]) !== i) { return null; } }
      q.options = it.options.slice(0); q.correct = it.correct.slice(0);
    } else if (type === 'letters') {
      if (!isStr(it.answer) || !/^[A-Za-zА-Яа-яЁё]{2,14}$/.test(it.answer)) { return null; }
      q.answer = it.answer; q.alts = [];
      if (Object.prototype.toString.call(it.alts) === '[object Array]') {
        for (i = 0; i < it.alts.length && i < 6; i++) { if (isStr(it.alts[i]) && it.alts[i].length <= 40) { q.alts.push(it.alts[i]); } }
      }
    } else { return null; }
    return q;
  }

  /* Never trust data from the network: keep only well-formed questions. */
  function sane(it) {
    var i, j;
    if (!it || !isStr(it.id) || !isStr(it.text) || it.text.length > 240) { return null; }
    var q = { id: it.id, type: it.type === 'number' ? 'number' : (it.type === 'image' ? 'image' : 'choice'), text: it.text,
              category: knownCat(it.category) ? it.category : 'misc',
              difficulty: it.difficulty === 1 || it.difficulty === 3 ? it.difficulty : 2 };
    if (isStr(it.explanation) && it.explanation.length <= 200) { q.explanation = it.explanation; }
    if (q.type === 'number') {
      if (typeof it.answer !== 'number' || !isFinite(it.answer) || it.answer < 0 || Math.floor(it.answer) !== it.answer) { return null; }
      q.answer = it.answer;
      q.min = typeof it.min === 'number' ? it.min : 0;
      q.max = typeof it.max === 'number' ? it.max : 999999;
      if (q.answer < q.min || q.answer > q.max) { return null; }
      q.unit = isStr(it.unit) ? it.unit : '';
      return q;
    }
    if (Object.prototype.toString.call(it.options) !== '[object Array]' || it.options.length !== 4) { return null; }
    if (typeof it.correct !== 'number' || it.correct < 0 || it.correct > 3 || Math.floor(it.correct) !== it.correct) { return null; }
    for (i = 0; i < 4; i++) {
      if (!isStr(it.options[i]) || it.options[i].length > 60) { return null; }
      for (j = 0; j < i; j++) { if (it.options[i].toLowerCase() === it.options[j].toLowerCase()) { return null; } }
    }
    q.options = it.options.slice(0);
    q.correct = it.correct;
    if (q.type === 'image') {
      q.image = saneImage(it.image);
      if (!q.image) { return null; }
      q.fx = [];
      var fx = Object.prototype.toString.call(it.fx) === '[object Array]' ? it.fx : ['zoom', 'pixel', 'none'];
      for (i = 0; i < fx.length; i++) { if (fx[i] === 'zoom' || fx[i] === 'pixel' || fx[i] === 'none') { q.fx.push(fx[i]); } }
      if (!q.fx.length) { q.fx = ['none']; }
      q.dark = !!it.dark;
    }
    return q;
  }
  Q.sane = sane;
  Q.saneExtra = saneExtra;

  /* English: bundled English files are plain English items ('plain'); items of the hub packs and the bundled pictures
     carry their English text in «en» ({text, options, explanation, unit}) — without it an item is not used in English. */
  function loc(it, plain) {
    if (!EN || plain || !it) { return it; }
    var e = it.en;
    if (!e || typeof e !== 'object' || !isStr(e.text)) { return null; }
    var o = {}, k;
    for (k in it) { if (it.hasOwnProperty(k) && k !== 'en') { o[k] = it[k]; } }
    for (k in e) { if (e.hasOwnProperty(k)) { o[k] = e[k]; } }
    if (!isStr(e.explanation)) { delete o.explanation; }
    return o;
  }
  Q.loc = loc;
  function addItems(items, own, seenIds, type, plain) {
    var n = 0, i, q, it;
    for (i = 0; i < (items || []).length; i++) {
      it = loc(items[i], plain);
      if (!it) { continue; }
      q = type ? saneExtra(type, it) : sane(it);
      if (!q || seenIds[q.id]) { continue; }
      seenIds[q.id] = 1;
      q.own = own;
      Q.pool[q.type].push(q);
      n++;
    }
    return n;
  }

  /* cb() once. Bundled questions are always in the pool; the hub pack (fresh or cached) is added. */
  Q.loadData = function (cb) {
    var ids = {}, t, k;
    Q.pool = emptyPool();
    var own = EN && typeof QUIZ_BUNDLED_EN !== 'undefined' ? QUIZ_BUNDLED_EN : QUIZ_BUNDLED;
    var extra = EN ? (typeof QUIZ_EXTRA_EN !== 'undefined' ? QUIZ_EXTRA_EN : null) : (typeof QUIZ_EXTRA !== 'undefined' ? QUIZ_EXTRA : null);
    Q.info.own = addItems(own.items, true, ids, null, true);
    Q.info.images = typeof QUIZ_IMAGES !== 'undefined' ? addItems(QUIZ_IMAGES.items, true, ids) : 0;
    Q.info.extra = 0;
    if (extra) {
      for (k = 0; k < Q.TYPES.length; k++) {
        t = Q.TYPES[k];
        if (extra[t]) { Q.info.extra += addItems(extra[t], true, ids, t, true); }
      }
    }
    Q.info.pack = 0; Q.info.photos = 0;
    Q.info.source = 'bundled'; Q.info.photoSource = 'none';
    var left = 2;
    function fin() { left--; if (left === 0 && cb) { cb(); } }
    try {
      Party.pack(Q.PACK, QUIZ_BUNDLED, function (data, source) {
        /* English: the pack's English questions (items_en, plain English items) */
        var list = data ? (EN ? data.items_en : data.items) : null;
        if (source !== 'bundled' && list) {
          Q.info.pack = addItems(list, false, ids, null, EN);
          if (Q.info.pack > 0) { Q.info.source = source; }
        }
        fin();
      }, { version: Q.PACK_VERSION });
    } catch (e) { fin(); }
    try {
      /* the picture pack: photos from Wikimedia Commons (licence + author per file); bundled pictures are in already */
      Party.pack(Q.IMG_PACK, { version: Q.IMG_PACK_VERSION, items: [] }, function (data, source) {
        var plist = data ? (EN ? data.items_en : data.items) : null;
        if (source !== 'bundled' && plist) {
          Q.info.photos = addItems(plist, false, ids, null, EN);
          if (Q.info.photos > 0) { Q.info.photoSource = source; }
        }
        fin();
      }, { version: Q.IMG_PACK_VERSION });
    } catch (e2) { fin(); }
  };

  /* --- seen questions: exhaust the pool before repeating ------------------ */
  var seen = null;
  function seenMap() {
    if (!seen) {
      seen = {};
      var list = TV.store.get('seen', []) || [];
      for (var i = 0; i < list.length; i++) { seen[list[i]] = 1; }
    }
    return seen;
  }
  function saveSeen() {
    var list = [], k;
    for (k in seen) { if (seen.hasOwnProperty(k)) { list.push(k); } }
    TV.store.set('seen', list);
  }
  Q.markSeen = function (id) { seenMap()[id] = 1; saveSeen(); };
  Q.seenCount = function () { var n = 0, k, m = seenMap(); for (k in m) { if (m.hasOwnProperty(k)) { n++; } } return n; };
  Q.resetSeen = function () { seen = {}; saveSeen(); };

  function inList(list, v) { for (var i = 0; i < list.length; i++) { if (list[i] === v) { return true; } } return false; }

  /* Spread categories: round-robin over shuffled category buckets. */
  function interleave(items, rnd) {
    var buckets = {}, names = [], i, out = [];
    for (i = 0; i < items.length; i++) {
      if (!buckets[items[i].category]) { buckets[items[i].category] = []; names.push(items[i].category); }
      buckets[items[i].category].push(items[i]);
    }
    names = TV.shuffle(names, rnd);
    var left = true;
    while (left) {
      left = false;
      for (i = 0; i < names.length; i++) {
        if (buckets[names[i]].length) { out.push(buckets[names[i]].shift()); left = true; }
      }
    }
    return out;
  }

  /* Q.pick('choice', 12, {cats: [...], diff: 'any', rnd: fn, bundledOnly: bool, exclude: {id:1}, track: bool,
                          noFest: bool — never the seasonal category («Вопросы дня»)})
     -> up to n raw questions. Unseen ones first; when a filter is exhausted its seen marks are cleared.
     If the filter is too narrow it is widened (difficulty first, then categories) rather than repeating. */
  Q.pick = function (type, n, o) {
    o = o || {};
    var rnd = o.rnd || Math.random;
    var track = o.track !== false;
    var all = Q.pool[type] || [];
    var levels = Q.byId(Q.DIFFS, o.diff || 'any').levels;
    var cats = o.cats && o.cats.length ? o.cats : null;
    var exclude = o.exclude || {};
    var m = seenMap();
    var chosen = [], taken = {};
    var fest = Q.festVisible();

    function candidates(useCats, useDiff) {
      var out = [], i, q;
      for (i = 0; i < all.length; i++) {
        q = all[i];
        if (taken[q.id] || exclude[q.id]) { continue; }
        if (o.bundledOnly && !q.own) { continue; }
        if (q.category === Q.FEST.id && (o.noFest || !fest)) { continue; }
        if (useCats && cats && !inList(cats, q.category)) { continue; }
        if (useDiff && !inList(levels, q.difficulty)) { continue; }
        out.push(q);
      }
      return out;
    }
    function take(list) {
      for (var i = 0; i < list.length && chosen.length < n; i++) { chosen.push(list[i]); taken[list[i].id] = 1; }
    }
    function stage(useCats, useDiff) {
      if (chosen.length >= n) { return; }
      var c = candidates(useCats, useDiff), fresh = [], old = [], i;
      for (i = 0; i < c.length; i++) { (track && m[c[i].id] ? old : fresh).push(c[i]); }
      /* hand-written questions lead; generated ones fill at most ~40% while both are available */
      var own = [], gen = [];
      fresh = TV.shuffle(fresh, rnd);
      for (i = 0; i < fresh.length; i++) { (fresh[i].own ? own : gen).push(fresh[i]); }
      var need = n - chosen.length;
      var genN = Math.min(gen.length, Math.floor(need * (o.genShare || 0.4)));
      var ownN = Math.min(own.length, need - genN);
      genN = Math.min(gen.length, need - ownN);
      take(interleave(own.slice(0, ownN).concat(gen.slice(0, genN)), rnd));
      if (chosen.length < n && old.length) {
        /* everything fresh in this filter is used up: forget these and start the circle again */
        if (track) { for (i = 0; i < old.length; i++) { delete m[old[i].id]; } saveSeen(); }
        take(interleave(TV.shuffle(old, rnd), rnd));
      }
    }
    stage(true, true);
    stage(true, false);
    stage(false, false);
    return chosen;
  };

  /* Raw question -> what a round shows: options shuffled, right = index of the correct one.
     Every prepared question is plain JSON (it is stored in TV.store with the game). */
  Q.prepare = function (q, rnd) {
    rnd = rnd || Math.random;
    var p = { id: q.id, type: q.type, text: q.text, cat: q.category, diff: q.difficulty, expl: q.explanation || '' };
    var i, idx;
    if (q.type === 'number') {
      p.answer = q.answer; p.min = q.min; p.max = q.max; p.unit = q.unit || '';
      return p;
    }
    if (q.type === 'tf') { p.truth = q.truth; return p; }
    if (q.type === 'letters') { p.answer = q.answer; p.alts = q.alts.slice(0); return p; }
    if (q.type === 'order') {
      /* items get ids a..d in the RIGHT order; shown shuffled (never already in the right order) */
      p.items = []; p.order = ['a', 'b', 'c', 'd'];
      for (i = 0; i < 4; i++) { p.items.push({ id: p.order[i], text: q.items[i], value: q.values[i] }); }
      do { p.shown = TV.shuffle([0, 1, 2, 3], rnd); } while (p.shown.join('') === '0123');
      return p;
    }
    if (q.type === 'multi') {
      idx = TV.shuffle([0, 1, 2, 3, 4, 5], rnd);
      p.opts = []; p.right = [];
      for (i = 0; i < 6; i++) { p.opts.push(q.options[idx[i]]); if (q.correct.indexOf(idx[i]) >= 0) { p.right.push(i); } }
      return p;
    }
    idx = TV.shuffle([0, 1, 2, 3], rnd);
    p.opts = [];
    for (i = 0; i < 4; i++) {
      p.opts.push(q.options[idx[i]]);
      if (idx[i] === q.correct) { p.right = i; }
    }
    if (q.type === 'clues') { p.clues = q.clues.slice(0); }
    if (q.type === 'image') {
      p.image = q.image;
      p.fx = q.fx[Math.floor(rnd() * q.fx.length)] || 'none';
      p.dark = !!q.dark;
      /* the zoom effect starts on a detail: a point around the middle of the picture */
      p.fxAt = [Math.round(30 + rnd() * 40), Math.round(30 + rnd() * 40)];
    }
    return p;
  };

  /* URL of a picture (flags: a file in the package; photos: Wikimedia Commons thumbnail of the chosen width) */
  Q.imgUrl = function (im) {
    if (!im) { return ''; }
    if (im.kind === 'flag') { return im.src; }
    if (im.kind === 'photo') { return Q.IMG_BASE + encodeURIComponent(im.file).replace(/%20/g, '_') + '?width=' + (Q.cfg.imgq === 'eco' ? 640 : 1280); }
    return '';
  };
  /* «Фото: автор, лицензия, Wikimedia Commons» — shown on every photo question and its reveal */
  Q.credit = function (im) {
    if (!im || im.kind !== 'photo') { return ''; }
    return L('Фото: ', 'Photo: ') + (im.author ? im.author + ', ' : '') + im.licence + ', Wikimedia Commons';
  };

  /* --------------------------------------------------------------- scoring */
  Q.BASE = 100;           /* a correct answer */
  Q.SPEED = 50;           /* up to this much more for speed */
  Q.STREAK_STEP = 10;     /* per correct answer in a row beyond the first… */
  Q.STREAK_MAX = 50;      /* …up to this */
  Q.BUZZ_WIN = 150;
  Q.BUZZ_FAIL = 50;
  Q.NUMBER_PRIZES = [150, 100, 50];
  Q.NUMBER_EXACT = 50;
  Q.STAKE_FLOOR = 300;    /* a player with fewer points may still stake up to this (comeback rule) */
  Q.STAKE_DEFAULT = 50;   /* no stake in time = 50 (or less if the cap is smaller) */
  Q.TF_BASE = 50; Q.TF_SPEED = 30; Q.TF_COUNT = 3; Q.TF_SECS = 8;
  Q.ORDER_EACH = 40; Q.ORDER_ALL = 40;
  Q.CLUE_PRIZES = [150, 100, 60]; Q.CLUE_SECS = 9;
  Q.MULTI_RIGHT = 40; Q.MULTI_WRONG = 30; Q.MULTI_ALL = 60;
  Q.DUEL_WIN = 200; Q.DUEL_SECOND = 50; Q.DUEL_BET = 50;
  Q.LETTERS_MAX = 200; Q.LETTERS_MIN = 50; Q.LETTERS_TRIES = 5;
  Q.IMG_SPEED = 100;      /* pictures with a reveal effect: an early answer is worth more */

  /* ms = how long the player took, secs = time limit, streak = correct answers in a row INCLUDING this one */
  Q.points = function (ms, secs, streak) {
    var f = 1 - Math.max(0, Math.min(1, ms / (secs * 1000)));
    var speed = Math.round(Q.SPEED * f / 5) * 5;
    var bonus = Math.min(Q.STREAK_MAX, Math.max(0, (streak - 1) * Q.STREAK_STEP));
    return { total: Q.BASE + speed + bonus, speed: speed, streak: bonus };
  };

  /* the most a player may stake in «Ставка»: everything they have, but at least STAKE_FLOOR */
  Q.stakeCap = function (score) { return Math.max(Q.STAKE_FLOOR, Math.max(0, Math.floor(score || 0))); };
  Q.tfPoints = function (ms, secs) {
    var f = 1 - Math.max(0, Math.min(1, ms / (secs * 1000)));
    return Q.TF_BASE + Math.round(Q.TF_SPEED * f / 5) * 5;
  };
  /* submitted: ids in the player's order; right: ids in the right order -> {hits, points} */
  Q.orderPoints = function (submitted, right) {
    var hits = 0, i;
    if (Object.prototype.toString.call(submitted) !== '[object Array]') { return { hits: 0, points: 0 }; }
    for (i = 0; i < right.length; i++) { if (submitted[i] === right[i]) { hits++; } }
    return { hits: hits, points: hits * Q.ORDER_EACH + (hits === right.length ? Q.ORDER_ALL : 0) };
  };
  /* clue stage from the time of the answer: 0 = only the first clue was on screen */
  Q.clueStage = function (ms) { return Math.max(0, Math.min(2, Math.floor((ms || 0) / (Q.CLUE_SECS * 1000)))); };
  Q.multiPoints = function (sel, right) {
    var good = 0, bad = 0, i;
    for (i = 0; i < sel.length; i++) { if (right.indexOf(sel[i]) >= 0) { good++; } else { bad++; } }
    var pts = Math.max(0, good * Q.MULTI_RIGHT - bad * Q.MULTI_WRONG);
    if (good === right.length && bad === 0) { pts += Q.MULTI_ALL; }
    return { good: good, bad: bad, points: pts, exact: good === right.length && bad === 0 };
  };
  /* «Буквы»: how many letters may be opened during the round, and the prize after shown of them */
  Q.letterSteps = function (answer) { var n = answer.length; return Math.max(1, Math.min(n - 2, Math.floor(n * 0.6))); };
  Q.letterPoints = function (shown, steps) {
    return Math.max(Q.LETTERS_MIN, Math.round((Q.LETTERS_MAX - (Q.LETTERS_MAX - Q.LETTERS_MIN) * shown / Math.max(1, steps)) / 10) * 10);
  };
  /* fuzzy match of a typed answer: case, ё/е, spaces, hyphens and quotes do not matter; one typo is forgiven
     in words of 5+ letters, two in words of 9+ */
  Q.norm = function (s) { return String(s || '').toLowerCase().replace(/ё/g, L('е', 'e')).replace(/[^a-zа-я0-9]/g, ''); };
  function lev(a, b) {
    var i, j, prev = [], cur;
    for (j = 0; j <= b.length; j++) { prev.push(j); }
    for (i = 1; i <= a.length; i++) {
      cur = [i];
      for (j = 1; j <= b.length; j++) {
        cur.push(Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1)));
      }
      prev = cur;
    }
    return prev[b.length];
  }
  Q.lev = lev;
  Q.fuzzy = function (guess, answer, alts) {
    var g = Q.norm(guess), list = [answer].concat(alts || []), i, a, tol;
    if (!g) { return false; }
    for (i = 0; i < list.length; i++) {
      a = Q.norm(list[i]);
      if (!a) { continue; }
      if (g === a) { return true; }
      tol = a.length >= 9 ? 2 : (a.length >= 5 ? 1 : 0);
      if (tol && Math.abs(g.length - a.length) <= tol && lev(g, a) <= tol) { return true; }
    }
    return false;
  };

  /* the special round types of the mix and what each needs */
  Q.MIX_KINDS = ['image', 'tf', 'number', 'order', 'buzzer', 'clues', 'odd', 'multi', 'duel', 'letters'];
  /* Plan of a phone game: which kind of round each question is.
     rounds: 'classic' (0.2: every third from the 3rd alternates «Ближе всех» / «Кто быстрее», the last is «Ставка»),
             'mix' (two of every three questions after the first are special rounds of all kinds, the last is «Ставка»),
             'off' (plain questions). avail(kind) -> false drops a kind (no content, too few players). */
  Q.plan = function (n, rounds, rnd, avail) {
    var kinds = [], i, k;
    if (rounds === true) { rounds = 'classic'; } else if (rounds === false) { rounds = 'off'; }
    for (i = 0; i < n; i++) { kinds.push('choice'); }
    if (rounds === 'off') { return kinds; }
    if (rounds === 'mix') {
      var deck = [], pool = [];
      for (k = 0; k < Q.MIX_KINDS.length; k++) { if (!avail || avail(Q.MIX_KINDS[k])) { pool.push(Q.MIX_KINDS[k]); } }
      for (i = 1; i < n - 1; i++) {
        if (i % 3 === 0 || !pool.length) { continue; }
        if (!deck.length) {
          deck = TV.shuffle(pool, rnd || Math.random);
          /* never the same kind twice in a row across two shuffles */
          if (i > 1 && deck[0] === kinds[i - 1] && deck.length > 1) { deck.push(deck.shift()); }
        }
        kinds[i] = deck.shift();
      }
      kinds[n - 1] = 'stake';
      return kinds;
    }
    var cycle = ['number', 'buzzer'];
    k = 0;
    for (i = 2; i < n - 2; i += 3) { kinds[i] = cycle[k % 2]; k++; }
    kinds[n - 1] = 'stake';
    return kinds;
  };

  /* how long to leave a question on screen before the answers appear, ms */
  Q.readTime = function (text) { return Math.max(2600, Math.min(7000, 1400 + text.length * 38)); };

  /* font size for a question, so that long ones fit */
  Q.qSize = function (text) {
    var n = text.length;
    if (n <= 45) { return 80; }
    if (n <= 75) { return 68; }
    if (n <= 110) { return 58; }
    if (n <= 160) { return 50; }
    return 44;
  };

  return Q;
})();
