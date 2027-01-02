/* «Насколько ты меня знаешь» / How Well Do You Know Me — the rules, with no DOM (global Knowme; also a CommonJS module
   for the Node tests).

   Every round asks a question about a player («Любимое блюдо?», «Чего ты боишься больше всего?»). The answers are
   typed on the phones (or picked from the question's options) and compared after normalisation: case, ё/е,
   punctuation, simple Russian and English endings, Latin look-alike letters inside Cyrillic words, little words
   («на», «the») left out, a small edit distance for typos and a short list of synonyms. Two answers are «exact»
   (they count at once), «near» (they share a word or look alike: the owner of the answer may accept it on the phone,
   «засчитать?») or different.

   A game: E = newGame(ids, opts, seed) -> for each round: nextRound(E) -> answers -> judge(E, ans, acc) -> apply(E, r)
   -> … until E.over. Everything the TV keeps between rounds lives in E (plain JSON) and holds no answers: only who
   guessed whom, and how well (the answers of a round live in the TV's memory only and are passed to judge()).

   Modes:
   - crowd («Компания», 2–8): a rotating hero answers about themselves, the others guess the hero's answer. A right
           guess (exact or accepted by the hero) gives the guesser 2 points. A game is 1–3 laps (everyone is the hero
           once per lap).
   - pair  («Пара», exactly 2): both answer the same question about themselves AND guess the other's answer. A right
           guess gives 1 point; «совместимость» is right guesses / guesses; the same answer about themselves is
           «вкусы совпали» (no points, a heart).
   - who   («Кто это сказал?», 3–8): everyone answers about themselves; the answers are shown without names and
           everyone guesses who wrote which (not their own): 2 points a right guess.
   - scale («Шкала», 2–8): a rotating hero puts themselves on a 1–10 scale («Насколько ты любишь ужастики?»), the
           others guess the number: 3 points for the exact number, 2 for one off, 1 for two off. */
(function (root) {
  'use strict';
  var K = {};
  K.VERSION = '1.0.0';
  K.MIN = 2;
  K.MAX = 8;
  K.MODES = ['crowd', 'pair', 'who', 'scale'];
  K.LAPS = [1, 2, 3];                 /* crowd, scale: how many times everyone is the hero */
  K.ROUNDS = [5, 8, 10, 12];          /* pair */
  K.WROUNDS = [3, 5, 8];              /* who */
  K.DEPTHS = [0, 1, 2, 3];            /* 0 any, 1 light, 2 light + medium, 3 medium + deep */
  K.MAXLEN = 60;
  K.SCALE = [1, 10];
  K.DEFAULTS = { mode: 'crowd', laps: 1, rounds: 8, wrounds: 5, depth: 0, adult: false, typos: true, cats: null, seen: null };
  K.minPlayers = function (mode) { return mode === 'pair' ? 2 : (mode === 'who' ? 3 : K.MIN); };
  K.maxPlayers = function (mode) { return mode === 'pair' ? 2 : K.MAX; };

  /* ------------------------------------------------------------ random */
  function mul(a, b) { return Math.imul ? Math.imul(a, b) : ((((a >>> 16) * b) << 16) + (a & 0xffff) * b) | 0; }
  function hash(s) {
    s = String(s);
    var h = 1779033703 ^ s.length;
    for (var i = 0; i < s.length; i++) { h = mul(h ^ s.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    return h >>> 0;
  }
  K.hash = hash;
  /* mulberry32 with its state in E.rs, so the sequence continues after a restart */
  function rnd(E) {
    var t = (E.rs = (E.rs + 0x6D2B79F5) | 0);
    t = mul(t ^ (t >>> 15), t | 1);
    t ^= t + mul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  K.rnd = rnd;
  function shuffle(E, list) {
    for (var i = list.length - 1; i > 0; i--) { var j = Math.floor(rnd(E) * (i + 1)), t = list[i]; list[i] = list[j]; list[j] = t; }
    return list;
  }
  K.shuffle = shuffle;

  /* ------------------------------------------------------- normalisation */
  var LAT2CYR = { a: 'а', b: 'в', c: 'с', e: 'е', h: 'н', k: 'к', m: 'м', o: 'о', p: 'р', t: 'т', x: 'х', y: 'у' };
  var CYR = /[а-яё]/;
  var TRIM = /^[\s"'`«»„“”‚‘’.,!?;:()\[\]{}<>*_~+=\/\\|-]+|[\s"'`«»„“”‚‘’.,!?;:()\[\]{}<>*_~+=\/\\|-]+$/g;
  /* what the TV shows: one line, trimmed, inner spaces collapsed, at most MAXLEN characters, a capital first letter
     (an all-caps answer is lowered first) */
  K.clean = function (raw) {
    var s = String(raw === null || raw === undefined ? '' : raw).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ');
    s = s.replace(TRIM, '').slice(0, K.MAXLEN).replace(TRIM, '');
    if (s.length > 1 && s === s.toUpperCase() && s !== s.toLowerCase()) { s = s.toLowerCase(); }
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
  };
  /* lower case, ё -> е, accents off, Latin look-alikes inside Cyrillic words -> Cyrillic, anything but letters and
     digits -> a space; returns the words */
  K.fold = function (s) {
    s = String(s || '').toLowerCase();
    s = s.replace(/ё/g, 'е').replace(/й/g, '\u0001');
    if (s.normalize) { try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) { /* old engine */ } }
    s = s.replace(/\u0001/g, 'й');
    s = s.replace(/[^a-z0-9а-яй]+/g, ' ').replace(/^ | $/g, '');
    if (!s) { return []; }
    var w = s.split(' ');
    for (var i = 0; i < w.length; i++) {
      if (CYR.test(w[i]) && /[a-z]/.test(w[i])) { w[i] = w[i].replace(/[a-z]/g, function (c) { return LAT2CYR[c] || c; }); }
    }
    return w;
  };
  var RU_END = ['иями', 'ями', 'ами', 'ого', 'его', 'ому', 'ему', 'ыми', 'ими', 'ией', 'иях', 'иям', 'ях', 'ах', 'ям', 'ам', 'ов', 'ев', 'ей',
                'ий', 'ый', 'ой', 'ая', 'яя', 'ое', 'ее', 'ые', 'ие', 'ую', 'юю', 'ом', 'ем', 'ью', 'ия', 'ию', 'ии',
                'ы', 'и', 'а', 'я', 'о', 'е', 'у', 'ю', 'ь', 'й'];
  K.stem = function (w) {
    if (!w) { return ''; }
    if (CYR.test(w)) {
      if (w.length < 4) { return w; }
      for (var i = 0; i < RU_END.length; i++) {
        var e = RU_END[i];
        if (w.length - e.length >= 3 && w.slice(-e.length) === e) { return w.slice(0, -e.length); }
      }
      return w;
    }
    if (/^[0-9]+$/.test(w) || w.length < 4) { return w; }
    if (/ies$/.test(w) && w.length > 4) { w = w.slice(0, -3) + 'y'; }
    else if (/(ss|x|z|ch|sh)es$/.test(w)) { w = w.slice(0, -2); }
    else if (/[^s]s$/.test(w)) { w = w.slice(0, -1); }
    if (w.length > 4 && /e$/.test(w)) { w = w.slice(0, -1); }
    return w;
  };
  /* little words that do not make an answer different: «на море» = «море», "the sea" = "sea" */
  var STOP = {};
  ('и в во на с со к ко по за из у о об от до а но или же ли бы то мой моя моё мое мои свой своя своё свои ' +
   'это так очень просто наверное вроде типа ну где там тут ' +
   'a an the to of in on at for and or my your his her their our with some just really very maybe probably').split(' ').forEach(function (w) { STOP[w] = 1; });
  K.isStop = function (w) { return !!STOP[w]; };
  /* the content words of an answer, stemmed; all words when every word is a little one */
  K.words = function (raw) {
    var w = K.fold(raw), out = [], all = [];
    for (var i = 0; i < w.length; i++) {
      var s = K.stem(w[i]);
      all.push(s);
      if (!STOP[w[i]]) { out.push(s); }
    }
    return out.length ? out : all;
  };
  /* the comparable form: content stems joined without spaces («Нью-Йорк» = «нью йорк»), synonyms folded */
  K.key = function (raw, lang) {
    var w = K.words(raw);
    if (lang) { for (var i = 0; i < w.length; i++) { w[i] = K.synonym(w[i], lang); } }
    return w.join('');
  };

  /* optimal string alignment distance (Levenshtein + swapping two neighbours), capped: stops early above `max` */
  K.dist = function (a, b, max) {
    if (a === b) { return 0; }
    var n = a.length, m = b.length;
    if (max === undefined) { max = Math.max(n, m); }
    if (Math.abs(n - m) > max) { return max + 1; }
    var d0 = [], d1 = [], d2 = [], i, j;
    for (j = 0; j <= m; j++) { d1[j] = j; }
    for (i = 1; i <= n; i++) {
      d2 = []; d2[0] = i;
      var best = i;
      for (j = 1; j <= m; j++) {
        var c = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
        var v = Math.min(d1[j] + 1, d2[j - 1] + 1, d1[j - 1] + c);
        if (i > 1 && j > 1 && a.charAt(i - 1) === b.charAt(j - 2) && a.charAt(i - 2) === b.charAt(j - 1)) { v = Math.min(v, d0[j - 2] + 1); }
        d2[j] = v;
        if (v < best) { best = v; }
      }
      if (best > max) { return max + 1; }
      d0 = d1; d1 = d2;
    }
    return d1[m];
  };
  /* typos allowed for a key of this length (the shorter of the two): none up to 3 letters, 1 up to 7, then 2 */
  K.tol = function (len) { return len <= 3 ? 0 : (len <= 7 ? 1 : 2); };
  K.typo = function (a, b) {
    if (!a || !b || a === b) { return a === b && !!a; }
    if (a.charAt(0) !== b.charAt(0) || /[0-9]/.test(a + b)) { return false; }
    var t = K.tol(Math.min(a.length, b.length));
    return t > 0 && K.dist(a, b, t) <= t;
  };
  /* how alike two keys are by their letters, 0..100 (Dice coefficient of letter pairs with a bonus for the same start) */
  K.alike = function (a, b) {
    if (!a || !b) { return 0; }
    if (a === b) { return 100; }
    function grams(s) { var g = {}, n = 0; s = ' ' + s + ' '; for (var i = 0; i < s.length - 1; i++) { var k = s.substr(i, 2); g[k] = (g[k] || 0) + 1; n++; } return { g: g, n: n }; }
    var A = grams(a), B = grams(b), common = 0, k;
    for (k in A.g) { if (A.g.hasOwnProperty(k) && B.g[k]) { common += Math.min(A.g[k], B.g[k]); } }
    var dice = 2 * common / (A.n + B.n), pre = 0;
    while (pre < a.length && pre < b.length && a.charAt(pre) === b.charAt(pre)) { pre++; }
    return Math.max(0, Math.min(95, Math.round(100 * Math.min(0.95, dice * 0.85 + Math.min(pre, 4) * 0.05))));
  };

  /* ------------------------------------------------------------ synonyms
     K.addSynonyms(lang, ['кот кошка котик', 'кино фильм', …]): one group per string, words separated by spaces, a
     phrase joined with «_». Used on the stems of the content words. */
  var SYN = { ru: {}, en: {} };
  K.addSynonyms = function (lang, groups) {
    var map = SYN[lang === 'en' ? 'en' : 'ru'];
    for (var i = 0; i < groups.length; i++) {
      var ws = String(groups[i]).split(/\s+/), head = null;
      for (var j = 0; j < ws.length; j++) {
        var k = K.words(ws[j].replace(/_/g, ' ')).join('');
        if (!k) { continue; }
        if (head === null) { head = map[k] || k; }
        map[k] = head;
      }
    }
  };
  K.synonym = function (stem, lang) { var m = SYN[lang === 'en' ? 'en' : 'ru']; return m.hasOwnProperty(stem) ? m[stem] : stem; };
  K.synonymCount = function (lang) { var m = SYN[lang === 'en' ? 'en' : 'ru'], n = 0, k; for (k in m) { if (m.hasOwnProperty(k)) { n++; } } return n; };

  /* ------------------------------------------------------------ matching
     K.match(a, b, {lang, typos}) -> 'exact' | 'near' | 'none' ('none' too when one of them is empty).
     exact: the same comparable form, the same after a typo (typos on), the same number, or the same word list in
            another order («пицца и суши» = «суши, пицца»).
     near:  a content word of 3+ letters in common and at least half of the shorter answer's words shared
            («пицца с ананасами» ~ «пицца»), or the forms look alike (letter pairs, 60 of 100) — the owner decides. */
  K.match = function (ra, rb, opts) {
    opts = opts || {};
    var lang = opts.lang, typos = opts.typos !== false;
    var wa = K.words(ra), wb = K.words(rb);
    if (!wa.length || !wb.length || !wa.join('') || !wb.join('')) { return 'none'; }
    var i, j, ka0 = wa.join(''), kb0 = wb.join('');
    if (K.synonym(ka0, lang) === K.synonym(kb0, lang)) { return 'exact'; }      /* also a phrase: «Дед Мороз» = «Санта» */
    for (i = 0; i < wa.length; i++) { wa[i] = K.synonym(wa[i], lang); }
    for (j = 0; j < wb.length; j++) { wb[j] = K.synonym(wb[j], lang); }
    var ka = wa.join(''), kb = wb.join('');
    if (ka === kb) { return 'exact'; }
    if (/^[0-9]+$/.test(ka) && /^[0-9]+$/.test(kb)) { return +ka === +kb ? 'exact' : 'none'; }
    if (typos && K.typo(ka, kb)) { return 'exact'; }
    if (wa.length > 1 && wa.length === wb.length && wa.slice().sort().join('|') === wb.slice().sort().join('|')) { return 'exact'; }
    /* shared words (a word matches another one with a typo too) */
    var used = {}, shared = 0, long = false;
    for (i = 0; i < wa.length; i++) {
      for (j = 0; j < wb.length; j++) {
        if (used[j]) { continue; }
        if (wa[i] === wb[j] || (typos && K.typo(wa[i], wb[j]))) { used[j] = 1; shared++; if (wa[i].length >= 3) { long = true; } break; }
      }
    }
    if (shared && long && shared / Math.min(wa.length, wb.length) >= 0.5) { return 'near'; }
    if (Math.min(ka.length, kb.length) >= 4 && K.alike(ka, kb) >= 60) { return 'near'; }
    return 'none';
  };

  /* ------------------------------------------------------------ questions
     A bank: {lang: {cat: {id, name, set, list: [q]}}} filled by the files in questions/ through
     K.addQuestions(lang, cat, name, lines, {set}). A line is "D[flags] question [| options]":
       D      1 light, 2 medium, 3 deep
       flags  ~ a 1–10 scale question: «| left end; right end» labels the ends («совсем нет; обожаю»)
              + «только для взрослых» (deeper questions for couples and grown-ups; never explicit)
       | a; b; c   up to 6 options to pick from on the phone (the player may still write their own)
     The question's id is its category and a hash of its text, so it stays the same when lines are added. */
  K.BANK = { ru: {}, en: {} };
  K.CATS = { ru: [], en: [] };
  K.BYID = { ru: {}, en: {} };
  K.parse = function (line) {
    var m = /^\s*([123])([~+]*)\s+(.+?)\s*$/.exec(String(line || ''));
    if (!m) { return null; }
    var parts = m[3].split(/\s+\|\s+/), t = parts[0].replace(/\s+/g, ' '), rest = parts[1] || '';
    var q = { d: +m[1], t: t, scale: null, opts: null, adult: m[2].indexOf('+') >= 0 };
    var list = rest ? rest.split(/\s*;\s*/).filter(function (x) { return !!x; }) : [];
    if (m[2].indexOf('~') >= 0) { q.scale = { lo: list[0] || '1', hi: list[1] || '10' }; }
    else if (list.length >= 2) { q.opts = list.slice(0, 6); }
    return q;
  };
  K.addQuestions = function (lang, cat, name, lines, o) {
    var l = lang === 'en' ? 'en' : 'ru', list = [];
    o = o || {};
    for (var i = 0; i < lines.length; i++) {
      var q = K.parse(lines[i]);
      if (!q) { continue; }
      q.cat = cat;
      q.id = cat + '-' + hash(q.t.toLowerCase()).toString(36);
      if (K.BYID[l][q.id]) { continue; }              /* the same question twice in one category */
      K.BYID[l][q.id] = q;
      list.push(q);
    }
    if (!K.BANK[l][cat]) { K.CATS[l].push(cat); }
    K.BANK[l][cat] = { id: cat, name: name, set: o.set || '', icon: o.icon || '', list: list };
    return list.length;
  };
  function depthOk(d, depth) { return !depth || (depth === 1 ? d === 1 : (depth === 2 ? d <= 2 : d >= 2)); }
  K.depthOk = depthOk;
  /* does a question fit the choice: kind 'scale' (the «Шкала» mode) or 'text' (every other mode) */
  function fits(q, f) { return depthOk(q.d, f.depth) && (f.adult || !q.adult) && (f.kind === 'scale' ? !!q.scale : !q.scale); }
  K.kindOf = function (mode) { return mode === 'scale' ? 'scale' : 'text'; };
  /* the categories of a choice: the chosen ones, or (none chosen) every one — without the couples' set outside the
     «Пара» mode */
  K.catsOf = function (lang, cats, pair) {
    var l = lang === 'en' ? 'en' : 'ru';
    if (cats && cats.length) { return cats.filter(function (c) { return !!K.BANK[l][c]; }); }
    return K.CATS[l].filter(function (c) { return pair || K.BANK[l][c].set !== 'couple'; });
  };
  K.pool = function (lang, f) {
    var l = lang === 'en' ? 'en' : 'ru', out = [], ids = K.catsOf(l, f.cats, f.pair);
    for (var i = 0; i < ids.length; i++) {
      var c = K.BANK[l][ids[i]];
      if (!c) { continue; }
      for (var j = 0; j < c.list.length; j++) { if (fits(c.list[j], f)) { out.push(c.list[j].id); } }
    }
    return out;
  };
  K.count = function (lang, f) { return K.pool(lang, f || {}).length; };
  K.total = function (lang) { var n = 0, l = lang === 'en' ? 'en' : 'ru'; K.CATS[l].forEach(function (c) { n += K.BANK[l][c].list.length; }); return n; };
  K.get = function (lang, id) { return K.BYID[lang === 'en' ? 'en' : 'ru'][id] || null; };

  /* ---------------------------------------------------------------- game */
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function pick(list, v, d) { return list.indexOf(+v) >= 0 ? +v : d; }
  K.newGame = function (ids, opts, seed) {
    var o = {}, k, d = K.DEFAULTS;
    opts = opts || {};
    for (k in d) { if (d.hasOwnProperty(k)) { o[k] = opts.hasOwnProperty(k) ? opts[k] : d[k]; } }
    if (K.MODES.indexOf(o.mode) < 0) { o.mode = 'crowd'; }
    o.laps = pick(K.LAPS, o.laps, 1); o.rounds = pick(K.ROUNDS, o.rounds, 8); o.wrounds = pick(K.WROUNDS, o.wrounds, 5);
    o.depth = pick(K.DEPTHS, o.depth, 0);
    o.adult = !!o.adult; o.typos = o.typos !== false;
    o.lang = opts.lang === 'en' ? 'en' : 'ru';
    var seen = o.seen instanceof Array ? o.seen : [];
    delete o.seen;
    var n = ids.length;
    var E = { v: 1, opts: o, seats: ids.slice(), rs: hash(seed === undefined ? Date.now() : seed) | 0, round: 0, played: 0,
              total: o.mode === 'pair' ? o.rounds : (o.mode === 'who' ? o.wrounds : o.laps * n),
              scores: {}, st: {}, hist: [], deck: [], dpos: 0, q: null, hero: null, cards: null, used: [], over: false, result: null, reset: false };
    for (var i = 0; i < ids.length; i++) { E.scores[ids[i]] = 0; E.st[ids[i]] = K.blankStat(); }
    E.deck = K.deck(E, seen);
    return E;
  };
  K.blankStat = function () { return { gr: 0, gt: 0, hr: 0, ht: 0, ex: 0, know: {}, tries: {} }; };
  /* the shuffled deck of a game: question ids of the chosen categories, depth and kind, without the ones this TV asked
     before (opts.seen). When too few unseen ones are left, every fitting question comes back (E.reset: the TV forgets
     them). Falls back to every question of the kind when the choice leaves nothing. */
  K.deck = function (E, seen) {
    var o = E.opts, f = { cats: o.cats, depth: o.depth, adult: o.adult, kind: K.kindOf(o.mode), pair: o.mode === 'pair' };
    var all = K.pool(o.lang, f);
    if (!all.length) { all = K.pool(o.lang, { kind: f.kind, adult: o.adult, pair: true }); }
    if (!all.length) { all = K.pool(o.lang, { kind: f.kind, adult: true, pair: true }); }
    var skip = {}, i, fresh = [];
    for (i = 0; i < (seen || []).length; i++) { skip[seen[i]] = 1; }
    for (i = 0; i < all.length; i++) { if (!skip[all[i]]) { fresh.push(all[i]); } }
    if (fresh.length < E.total) { E.reset = true; fresh = all.slice(); }
    return shuffle(E, fresh);
  };
  K.active = function (E) { return E.seats.slice(); };
  K.remove = function (E, pid) {
    var i = E.seats.indexOf(pid);
    if (i < 0) { return false; }
    E.seats.splice(i, 1);
    if (E.seats.length < K.minPlayers(E.opts.mode) && !E.over) { E.over = true; E.result = 'left'; }
    if (E.opts.mode !== 'pair' && E.opts.mode !== 'who' && !E.over) {
      /* the rotation: the laps still to play shrink with the seats (rounds already played stay played) */
      E.total = Math.max(E.round, E.opts.laps * E.seats.length);
    }
    return true;
  };
  K.add = function (E, pid) {
    if (E.seats.indexOf(pid) >= 0 || E.seats.length >= K.maxPlayers(E.opts.mode)) { return false; }
    E.seats.push(pid);
    E.scores[pid] = E.scores[pid] || 0;
    E.st[pid] = E.st[pid] || K.blankStat();
    if (E.opts.mode === 'crowd' || E.opts.mode === 'scale') { E.total = Math.max(E.total, E.opts.laps * E.seats.length); }
    return true;
  };
  function fromDeck(E) {
    if (!E.deck.length) { return null; }
    if (E.dpos >= E.deck.length) { E.deck = shuffle(E, E.deck); E.dpos = 0; }
    var id = E.deck[E.dpos++];
    return K.get(E.opts.lang, id) ? id : null;
  }
  /* the hero of a round in crowd / scale: the seats in turn (a seat that left is skipped by the modulo) */
  K.heroFor = function (E, round) { var n = E.seats.length; return n ? E.seats[(round - 1) % n] : null; };
  /* start the next round: E.q (a question id), E.hero; returns the question */
  K.nextRound = function (E) {
    E.round++;
    var tries = 0, id = fromDeck(E);
    /* no question twice in one game while the deck has others */
    while (id && E.used.indexOf(id) >= 0 && tries < E.deck.length) { id = fromDeck(E); tries++; }
    E.q = id;
    if (id) { E.used.push(id); if (E.used.length > 200) { E.used.shift(); } }
    E.hero = E.opts.mode === 'crowd' || E.opts.mode === 'scale' ? K.heroFor(E, E.round) : null;
    E.cards = null;
    return K.question(E);
  };
  K.question = function (E) { return E.q ? K.get(E.opts.lang, E.q) : null; };
  K.other = function (E, pid) { return E.seats[0] === pid ? E.seats[1] : E.seats[0]; };
  /* who: the cards of the answers, shuffled (authors who gave no answer have none) */
  K.makeCards = function (E, me) {
    var list = [];
    for (var i = 0; i < E.seats.length; i++) { var p = E.seats[i]; if (K.words(me && me[p]).join('')) { list.push(p); } }
    E.cards = shuffle(E, list);
    return E.cards;
  };
  K.scalePts = function (d) { d = Math.abs(d); return d === 0 ? 3 : (d === 1 ? 2 : (d === 2 ? 1 : 0)); };
  K.scaleVal = function (v) { var n = Math.round(+v); return n >= K.SCALE[0] && n <= K.SCALE[1] ? n : null; };

  /* judge a round. ans = {me: {pid: raw}, guess: {pid: raw}, pick: {pid: {card index: author}}}, acc = {pid: true}:
     the guesses the owner accepted. Does not change E (apply does). Returns
     {mode, round, q, hero, res: {pid: 'exact'|'near'|'none'|'skip'}, ok: {pid: bool}, pts: {pid: n}, pairs: [[guesser,
      owner, ok]], void, same, cards: [{a, right, wrong}], near: [pids], scale: {hero: n, d: {pid: n}}} */
  K.judge = function (E, ans, acc) {
    var o = E.opts, seats = E.seats, mode = o.mode, i, p;
    ans = ans || {}; acc = acc || {};
    var me = ans.me || {}, guess = ans.guess || {}, picks = ans.pick || {};
    var r = { mode: mode, round: E.round, q: E.q, hero: E.hero, res: {}, ok: {}, pts: {}, pairs: [], near: [], void: false, same: false, cards: null, scale: null };
    for (i = 0; i < seats.length; i++) { r.pts[seats[i]] = 0; }
    var mo = { lang: o.lang, typos: o.typos };
    function one(g, owner, raw, truth) {
      var m = K.words(raw).join('') ? K.match(raw, truth, mo) : 'skip';
      r.res[g] = m;
      var ok = m === 'exact' || (m !== 'skip' && !!acc[g]);
      r.ok[g] = ok;
      if (m === 'near' && !acc[g]) { r.near.push(g); }
      r.pairs.push([g, owner, ok, m !== 'skip']);
      return ok;
    }
    if (mode === 'crowd') {
      var h = E.hero, truth = me[h];
      if (!K.words(truth).join('')) { r.void = true; return r; }
      for (i = 0; i < seats.length; i++) { p = seats[i]; if (p !== h && one(p, h, guess[p], truth)) { r.pts[p] += 2; } }
    } else if (mode === 'pair') {
      var a = seats[0], b = seats[1];
      if (!a || !b) { r.void = true; return r; }
      [[a, b], [b, a]].forEach(function (x) {
        var g = x[0], ow = x[1];
        if (!K.words(me[ow]).join('')) { r.res[g] = 'skip'; r.ok[g] = false; r.pairs.push([g, ow, false, false]); return; }
        if (one(g, ow, guess[g], me[ow])) { r.pts[g] += 1; }
      });
      r.same = !!(K.words(me[a]).join('') && K.words(me[b]).join('') && K.match(me[a], me[b], mo) === 'exact');
    } else if (mode === 'who') {
      var cards = E.cards || [];
      r.cards = [];
      for (var c = 0; c < cards.length; c++) {
        var au = cards[c], right = [], wrong = [];
        for (i = 0; i < seats.length; i++) {
          p = seats[i];
          if (p === au) { continue; }
          var gp = picks[p] && picks[p][c];
          if (gp === undefined || gp === null || gp === '') { continue; }
          if (gp === au) { right.push(p); r.pts[p] += 2; } else { wrong.push(p); }
          r.pairs.push([p, au, gp === au, true]);
        }
        r.cards.push({ a: au, right: right, wrong: wrong });
      }
      for (i = 0; i < seats.length; i++) { p = seats[i]; r.ok[p] = r.pts[p] > 0; }
      if (!cards.length) { r.void = true; }
    } else if (mode === 'scale') {
      var hv = K.scaleVal(me[E.hero]);
      if (hv === null) { r.void = true; return r; }
      r.scale = { hero: hv, d: {} };
      for (i = 0; i < seats.length; i++) {
        p = seats[i];
        if (p === E.hero) { continue; }
        var gv = K.scaleVal(guess[p]);
        if (gv === null) { r.res[p] = 'skip'; r.ok[p] = false; r.pairs.push([p, E.hero, false, false]); continue; }
        var d = gv - hv, pts = K.scalePts(d);
        r.scale.d[p] = d;
        r.res[p] = d === 0 ? 'exact' : (Math.abs(d) <= 2 ? 'near' : 'none');
        r.ok[p] = pts > 0;
        r.pts[p] += pts;
        r.pairs.push([p, E.hero, d === 0, true, pts]);
      }
    }
    return r;
  };
  /* apply a judged result: scores, the stats for the awards, the history (numbers only); sets E.over at the end */
  K.apply = function (E, r) {
    var i, p;
    for (i = 0; i < E.seats.length; i++) { p = E.seats[i]; E.scores[p] = (E.scores[p] || 0) + (r.pts[p] || 0); }
    for (i = 0; i < r.pairs.length; i++) {
      var x = r.pairs[i], g = x[0], ow = x[1], ok = x[2], tried = x[3];
      if (!tried || !E.st[g] || !E.st[ow]) { continue; }
      var sg = E.st[g], so = E.st[ow];
      sg.gt++; so.ht++;
      sg.tries[ow] = (sg.tries[ow] || 0) + 1;
      if (ok) { sg.gr++; so.hr++; sg.know[ow] = (sg.know[ow] || 0) + 1; }
      if (r.mode === 'scale' && ok) { sg.ex++; }
    }
    E.played++;
    var right = 0, tries = 0;
    for (i = 0; i < r.pairs.length; i++) { if (r.pairs[i][3]) { tries++; if (r.pairs[i][2]) { right++; } } }
    E.hist.push({ round: r.round, q: r.q, hero: r.hero, right: right, tries: tries, void: !!r.void, same: !!r.same });
    if (E.hist.length > 60) { E.hist.shift(); }
    if (E.round >= E.total) { E.over = true; E.result = E.result || 'done'; }
    return E;
  };
  K.left = function (E) { return Math.max(0, E.total - E.round); };
  /* the pair's compatibility: right guesses of both / guesses made, 0..100 (with a round in progress: pass r) */
  K.compat = function (E, r) {
    var right = 0, tries = 0, i;
    for (i = 0; i < E.hist.length; i++) { right += E.hist[i].right; tries += E.hist[i].tries; }
    if (r) { for (i = 0; i < r.pairs.length; i++) { if (r.pairs[i][3]) { tries++; if (r.pairs[i][2]) { right++; } } } }
    return tries ? Math.round(100 * right / tries) : 0;
  };
  K.VERDICTS = {
    ru: [[90, 'Читаете мысли', 'Вы знаете друг друга лучше, чем себя. Подозрительно хорошо!'],
         [75, 'Одна команда', 'Почти всё угадали — вам можно доверить сюрприз друг для друга.'],
         [55, 'Тёплая пара', 'Знаете главное, а мелочи ещё будут сюрпризами.'],
         [35, 'Есть что рассказать', 'Отличный повод для долгого разговора за чаем.'],
         [15, 'Полны загадок', 'Каждый день — новое открытие. Это тоже романтично!'],
         [0, 'Незнакомцы в поезде', 'Похоже, вы только познакомились. Самое интересное впереди!']],
    en: [[90, 'Mind readers', 'You know each other better than yourselves. Suspiciously good!'],
         [75, 'One team', 'You guessed nearly everything — you can plan surprises for each other.'],
         [55, 'A cosy pair', 'You know the big things; the little ones are still surprises.'],
         [35, 'Lots to talk about', 'A great reason for a long chat over tea.'],
         [15, 'Full of mysteries', 'Every day is a new discovery. That\'s romantic too!'],
         [0, 'Strangers on a train', 'Looks like you\'ve only just met. The best is yet to come!']]
  };
  K.verdict = function (pct, lang) {
    var list = K.VERDICTS[lang === 'en' ? 'en' : 'ru'];
    for (var i = 0; i < list.length; i++) { if (pct >= list[i][0]) { return { min: list[i][0], title: list[i][1], text: list[i][2] }; } }
    return { min: 0, title: list[list.length - 1][1], text: list[list.length - 1][2] };
  };
  /* the standings: [{p, score, place}] best first, equal scores share a place */
  K.standings = function (E) {
    var list = E.seats.map(function (p) { var s = E.st[p] || K.blankStat(); return { p: p, score: E.scores[p] || 0, gr: s.gr, gt: s.gt, hr: s.hr, ht: s.ht }; });
    list.sort(function (a, b) { return b.score - a.score || b.gr - a.gr || E.seats.indexOf(a.p) - E.seats.indexOf(b.p); });
    for (var i = 0; i < list.length; i++) { list[i].place = i && list[i].score === list[i - 1].score ? list[i - 1].place : i + 1; }
    return list;
  };
  K.winners = function (E) { var s = K.standings(E); return s.length && s[0].score > 0 ? s.filter(function (x) { return x.place === 1; }).map(function (x) { return x.p; }) : []; };
  /* the awards of the final screen, from the stats only:
     knows   «Лучше всех знает …»: the guesser with the most right guesses about one other player (at least 1)
     mystery «Загадка вечера»: the player the others guessed least (share of right guesses, at least 2 guesses)
     open    «Открытая книга»: the player the others guessed best (not the mystery, at least 2 guesses, above 0)
     sniper  «Снайпер» (scale): the most exact numbers
     pair: knows = the one of the two who guessed more */
  K.awards = function (E) {
    var out = [], seats = E.seats, i, j, p, s;
    var best = null;
    for (i = 0; i < seats.length; i++) {
      p = seats[i]; s = E.st[p];
      if (!s) { continue; }
      for (j = 0; j < seats.length; j++) {
        var h = seats[j];
        if (h === p || !s.know[h]) { continue; }
        var v = s.know[h], t = s.tries[h] || v;
        if (!best || v > best.v || (v === best.v && v / t > best.v / best.t)) { best = { id: 'knows', p: p, h: h, v: v, t: t }; }
      }
    }
    if (best) { out.push(best); }
    if (E.opts.mode !== 'pair') {
      var ranked = seats.filter(function (x) { return E.st[x] && E.st[x].ht >= 2; }).map(function (x) { var st = E.st[x]; return { p: x, r: st.hr / st.ht, hr: st.hr, ht: st.ht }; });
      ranked.sort(function (a, b) { return a.r - b.r || b.ht - a.ht || seats.indexOf(a.p) - seats.indexOf(b.p); });
      if (ranked.length) {
        var m = ranked[0];
        out.push({ id: 'mystery', p: m.p, v: m.hr, t: m.ht });
        var top = ranked[ranked.length - 1];
        if (ranked.length > 1 && top.p !== m.p && top.r > m.r && top.hr > 0) { out.push({ id: 'open', p: top.p, v: top.hr, t: top.ht }); }
      }
    }
    if (E.opts.mode === 'scale') {
      var sn = null;
      for (i = 0; i < seats.length; i++) { s = E.st[seats[i]]; if (s && s.ex && (!sn || s.ex > sn.v)) { sn = { id: 'sniper', p: seats[i], v: s.ex }; } }
      if (sn) { out.push(sn); }
    }
    return out;
  };

  /* --------------------------------------------------------------- words */
  K.plural = function (n, one, few, many) {
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) { return many; }
    if (b === 1) { return one; }
    if (b >= 2 && b <= 4) { return few; }
    return many;
  };
  K.lang = 'ru';
  K.setLang = function (l) { K.lang = l === 'en' ? 'en' : 'ru'; };
  K.pts = function (n, lang) { return (lang || K.lang) === 'en' ? (n === 1 ? 'point' : 'points') : K.plural(n, 'очко', 'очка', 'очков'); };
  K.clone = clone;

  if (typeof module !== 'undefined' && module.exports) { module.exports = K; }
  root.Knowme = K;
})(typeof window !== 'undefined' ? window : this);
