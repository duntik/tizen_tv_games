/* «Квиз» — core: settings, question pool, selection without repeats, scoring. No UI here. */
var Quiz = (function () {
  'use strict';

  var Q = {};

  Q.GAME = 'quiz';
  Q.TITLE = 'Квиз';
  Q.PACK = 'quiz_questions';
  Q.PACK_VERSION = 1;

  Q.CATS = [
    { id: 'history', name: 'История', mark: 'Ис' },
    { id: 'geo', name: 'География', mark: 'Ге' },
    { id: 'science', name: 'Наука', mark: 'На' },
    { id: 'film', name: 'Кино и сериалы', mark: 'Ки' },
    { id: 'music', name: 'Музыка', mark: '♪' },
    { id: 'lit', name: 'Литература', mark: 'Ли' },
    { id: 'sport', name: 'Спорт', mark: 'Сп' },
    { id: 'tech', name: 'Техника', mark: 'Те' },
    { id: 'food', name: 'Еда', mark: 'Ед' },
    { id: 'animals', name: 'Животные', mark: 'Жи' },
    { id: 'misc', name: 'Обо всём', mark: '?!' }
  ];
  /* the seasonal category: in Q.CATS (the list players see) only while the festive mode is visible */
  Q.FEST = { id: 'newyear', name: 'Новый год', mark: '\u2744', long: 'Новый год и Рождество' };
  Q.BASE_CATS = Q.CATS.slice(0);
  Q.catName = function (id) {
    if (id === Q.FEST.id) { return Q.FEST.name; }
    for (var i = 0; i < Q.BASE_CATS.length; i++) { if (Q.BASE_CATS[i].id === id) { return Q.BASE_CATS[i].name; } }
    return 'Обо всём';
  };
  function knownCat(id) {
    if (id === Q.FEST.id) { return true; }
    for (var i = 0; i < Q.BASE_CATS.length; i++) { if (Q.BASE_CATS[i].id === id) { return true; } }
    return false;
  }

  Q.LENGTHS = [
    { id: 's', n: 8, name: 'Короткая', note: '8 вопросов · около 6 минут' },
    { id: 'm', n: 12, name: 'Обычная', note: '12 вопросов · около 9 минут' },
    { id: 'l', n: 18, name: 'Длинная', note: '18 вопросов · около 14 минут' }
  ];
  Q.DIFFS = [
    { id: 'any', name: 'любая', levels: [1, 2, 3] },
    { id: 'easy', name: 'полегче', levels: [1, 2] },
    { id: 'hard', name: 'посложнее', levels: [2, 3] }
  ];
  Q.SECS = [15, 20, 30];
  Q.TEAMS = [
    { color: 'red', name: 'Красные' },
    { color: 'blue', name: 'Синие' },
    { color: 'yellow', name: 'Жёлтые' },
    { color: 'green', name: 'Зелёные' }
  ];
  /* colours of the four answers: the same on the TV tiles and on the phone buttons */
  Q.ANSWER_COLORS = ['red', 'blue', 'yellow', 'green'];
  Q.LETTERS = ['A', 'B', 'C', 'D'];

  /* ------------------------------------------------------------ settings */
  var DEFAULTS = { len: 'm', cats: [], diff: 'any', secs: 20, teams: 0, pace: 'auto', specials: true,
                   hsPlayers: 2, hsLen: 6, fest: 'auto', snow: true };
  Q.cfg = {};
  Q.loadCfg = function () {
    var saved = TV.store.get('cfg', {}) || {};
    var k;
    for (k in DEFAULTS) { if (DEFAULTS.hasOwnProperty(k)) { Q.cfg[k] = saved[k] !== undefined ? saved[k] : DEFAULTS[k]; } }
    if (Object.prototype.toString.call(Q.cfg.cats) !== '[object Array]') { Q.cfg.cats = []; }
    if (Q.cfg.fest !== 'on' && Q.cfg.fest !== 'off') { Q.cfg.fest = 'auto'; }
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
  Q.title = function () { return Q.mode === 'fest' ? 'Новогодний квиз' : Q.TITLE; };
  /* questions a game may use: the seasonal ones only while the festive mode is visible */
  Q.usable = function (q) { return q.category !== Q.FEST.id || Q.festVisible(); };
  Q.poolSize = function (type) {
    var n = 0, list = type ? Q.pool[type] : Q.pool.choice.concat(Q.pool.number);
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
    if (!cats || !cats.length || cats.length === Q.CATS.length) { return 'все'; }
    if (cats.length === 1) { return Q.catName(cats[0]); }
    return cats.length + ' из ' + Q.CATS.length;
  };

  /* Russian plural: plural(5, 'вопрос', 'вопроса', 'вопросов') */
  Q.plural = function (n, one, few, many) {
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) { return many; }
    if (b > 1 && b < 5) { return few; }
    if (b === 1) { return one; }
    return many;
  };
  Q.pts = function (n) { return n + ' ' + Q.plural(n, 'очко', 'очка', 'очков'); };
  Q.fmt = function (n) {            /* 12 500 */
    var s = String(Math.abs(Math.round(n))), out = '';
    while (s.length > 3) { out = '\u00a0' + s.slice(-3) + out; s = s.slice(0, -3); }
    return (n < 0 ? '−' : '') + s + out;
  };
  Q.place = function (n) { return n + '-е место'; };

  /* ---------------------------------------------------------------- pool */
  Q.pool = { choice: [], number: [] };
  Q.info = { source: 'bundled', own: 0, pack: 0, hub: null };

  function isStr(s) { return typeof s === 'string' && s.replace(/\s+/g, '').length > 0; }

  /* Never trust data from the network: keep only well-formed questions. */
  function sane(it) {
    var i, j;
    if (!it || !isStr(it.id) || !isStr(it.text) || it.text.length > 240) { return null; }
    var q = { id: it.id, type: it.type === 'number' ? 'number' : 'choice', text: it.text,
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
    return q;
  }

  function addItems(items, own, seenIds) {
    var n = 0, i, q;
    for (i = 0; i < (items || []).length; i++) {
      q = sane(items[i]);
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
    var ids = {};
    Q.pool = { choice: [], number: [] };
    Q.info.own = addItems(QUIZ_BUNDLED.items, true, ids);
    Q.info.pack = 0;
    Q.info.source = 'bundled';
    var done = false;
    function fin() { if (!done) { done = true; if (cb) { cb(); } } }
    try {
      Party.pack(Q.PACK, QUIZ_BUNDLED, function (data, source) {
        if (source !== 'bundled' && data && data.items) {
          Q.info.pack = addItems(data.items, false, ids);
          if (Q.info.pack > 0) { Q.info.source = source; }
        }
        fin();
      }, { version: Q.PACK_VERSION });
    } catch (e) { fin(); }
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
      var genN = Math.min(gen.length, Math.floor(need * 0.4));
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

  /* Raw question -> what a round shows: options shuffled, right = index of the correct one. */
  Q.prepare = function (q, rnd) {
    var p = { id: q.id, type: q.type, text: q.text, cat: q.category, diff: q.difficulty, expl: q.explanation || '' };
    if (q.type === 'number') {
      p.answer = q.answer; p.min = q.min; p.max = q.max; p.unit = q.unit || '';
      return p;
    }
    var idx = TV.shuffle([0, 1, 2, 3], rnd || Math.random), i;
    p.opts = [];
    for (i = 0; i < 4; i++) {
      p.opts.push(q.options[idx[i]]);
      if (idx[i] === q.correct) { p.right = i; }
    }
    return p;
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
  Q.STAKES = [50, 150, 300];

  /* ms = how long the player took, secs = time limit, streak = correct answers in a row INCLUDING this one */
  Q.points = function (ms, secs, streak) {
    var f = 1 - Math.max(0, Math.min(1, ms / (secs * 1000)));
    var speed = Math.round(Q.SPEED * f / 5) * 5;
    var bonus = Math.min(Q.STREAK_MAX, Math.max(0, (streak - 1) * Q.STREAK_STEP));
    return { total: Q.BASE + speed + bonus, speed: speed, streak: bonus };
  };

  /* Plan of a phone game: which kind of round each question is. */
  Q.plan = function (n, specials) {
    var kinds = [], i;
    for (i = 0; i < n; i++) { kinds.push('choice'); }
    if (!specials) { return kinds; }
    var cycle = ['number', 'buzzer'];
    var k = 0;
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
