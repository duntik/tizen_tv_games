/* «Ассоциации-синхрон» / Think Alike — the rules, with no DOM (global Sync; also a CommonJS module for the Node tests).

   Each round the TV shows a prompt («Что бывает красным?», «Кошка и …») and every player secretly types one word on
   their phone. The answers are compared after normalisation (case, ё/е, punctuation, simple Russian and English
   endings, Latin look-alike letters inside Cyrillic words), with typo tolerance (a small edit distance), an optional
   synonyms list and the merges the players voted for. Equal answers form groups; groups of two or more score.

   A game: E = newGame(ids, opts, seed) -> for each round: prompt(E, bank) -> answers -> judge(E, answers) ->
   apply(E, res) -> … until over(E). Everything the TV needs to remember lives in E (plain JSON), so the game survives
   a TV restart; the random generator keeps its state in E.rs.

   Modes:
   - sync  («Синхрон»): the most popular answer (a group of 2+, larger than every other) gives its players 3 points;
           a tie for the top gives 2 each; any other group of 2+ gives 1. Everyone the same: +2 each («Полный синхрон»).
           Three scoring rounds in a row and more: +1 (a streak).
   - pair  («Пара», 2 players, co-op): the pair needs opts.goal[0] matches within opts.goal[1] rounds; «совместимость»
           is matches / rounds played.
   - chain («Цепочка»): scored as sync; the next prompt is built from the word of the round's top group. A round with
           no match breaks the chain and the next prompt comes from the deck again.
   - hint  («С подсказкой»): a round has up to S.TRIES tries. A try succeeds when the biggest group has at least
           max(2, ceil(n/2)) players; they get 4/3/2/1 points by the try. After a miss the TV shows how close the
           answers were and the next try asks for a word between the last answers (the cue narrows). */
(function (root) {
  'use strict';
  var S = {};
  S.MIN = 2;
  S.MAX = 8;
  S.MODES = ['sync', 'pair', 'chain', 'hint'];
  S.ROUNDS = [5, 8, 10, 12, 15];
  S.GOALS = [[3, 6], [5, 10], [7, 14]];
  S.TRIES = 4;
  S.LEVELS = [0, 1, 2, 3];          /* 0 any, 1 easy, 2 normal (easy + medium), 3 hard (medium + hard) */
  S.MAXLEN = 40;
  S.DEFAULTS = { mode: 'sync', rounds: 8, goal: 1, level: 0, typos: true, synonyms: true, cats: null };

  /* ------------------------------------------------------------ random */
  function mul(a, b) { return Math.imul ? Math.imul(a, b) : ((((a >>> 16) * b) << 16) + (a & 0xffff) * b) | 0; }
  function hash(s) {
    s = String(s);
    var h = 1779033703 ^ s.length;
    for (var i = 0; i < s.length; i++) { h = mul(h ^ s.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    return h >>> 0;
  }
  /* mulberry32 with its state in E.rs, so the sequence continues after a restart */
  function rnd(E) {
    var t = (E.rs = (E.rs + 0x6D2B79F5) | 0);
    t = mul(t ^ (t >>> 15), t | 1);
    t ^= t + mul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  S.hash = hash;
  function shuffle(E, list) {
    for (var i = list.length - 1; i > 0; i--) { var j = Math.floor(rnd(E) * (i + 1)), t = list[i]; list[i] = list[j]; list[j] = t; }
    return list;
  }

  /* ------------------------------------------------------- normalisation */
  var LAT2CYR = { a: 'а', b: 'в', c: 'с', e: 'е', h: 'н', k: 'к', m: 'м', o: 'о', p: 'р', t: 'т', x: 'х', y: 'у' };
  var CYR = /[а-яё]/;
  var TRIM = /^[\s"'`«»„“”‚‘’.,!?;:()\[\]{}<>*_~+=\/\\|-]+|[\s"'`«»„“”‚‘’.,!?;:()\[\]{}<>*_~+=\/\\|-]+$/g;
  /* what the TV shows: one line, trimmed, inner spaces collapsed, at most MAXLEN characters, a capital first letter
     (an all-caps answer is lowered first: «ЯБЛОКО» -> «Яблоко», «Нью-Йорк» stays) */
  S.clean = function (raw) {
    var s = String(raw === null || raw === undefined ? '' : raw).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ');
    s = s.replace(TRIM, '').slice(0, S.MAXLEN).replace(TRIM, '');
    if (s.length > 1 && s === s.toUpperCase() && s !== s.toLowerCase()) { s = s.toLowerCase(); }
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
  };
  /* lower case, ё -> е, accents off, Latin look-alikes inside Cyrillic words -> Cyrillic, anything but letters and
     digits -> a space; returns the words */
  S.fold = function (s) {
    s = String(s || '').toLowerCase();
    s = s.replace(/ё/g, 'е').replace(/й/g, '\u0001');           /* NFD would split й into и + a breve */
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
  /* a light stemmer: the common endings of Russian nouns and adjectives (case, number), English plurals and a final e */
  var RU_END = ['иями', 'ями', 'ами', 'ого', 'его', 'ому', 'ему', 'ыми', 'ими', 'ией', 'иях', 'иям', 'ях', 'ах', 'ям', 'ам', 'ов', 'ев', 'ей',
                'ий', 'ый', 'ой', 'ая', 'яя', 'ое', 'ее', 'ые', 'ие', 'ую', 'юю', 'ом', 'ем', 'ью', 'ия', 'ие', 'ию', 'ии',
                'ы', 'и', 'а', 'я', 'о', 'е', 'у', 'ю', 'ь', 'й'];
  var EN_STOP = { a: 1, an: 1, the: 1 };
  S.stem = function (w) {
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
  /* the comparable form: stems joined without spaces («Нью-Йорк» = «нью йорк» = «Ньюйорк»); articles dropped */
  S.key = function (raw) {
    var w = S.fold(raw), out = [];
    for (var i = 0; i < w.length; i++) {
      if (EN_STOP[w[i]] && w.length > 1) { continue; }
      out.push(S.stem(w[i]));
    }
    return out.join('');
  };

  /* optimal string alignment distance (Levenshtein + swapping two neighbours), capped: stops early above `max` */
  S.dist = function (a, b, max) {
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
  S.tol = function (len) { return len <= 3 ? 0 : (len <= 7 ? 1 : 2); };
  /* two keys are "the same word with a typo": same first letter, within the tolerance, and no digits involved */
  S.typo = function (a, b) {
    if (!a || !b || a === b) { return a === b && !!a; }
    if (a.charAt(0) !== b.charAt(0) || /[0-9]/.test(a + b)) { return false; }
    var t = S.tol(Math.min(a.length, b.length));
    return t > 0 && S.dist(a, b, t) <= t;
  };
  /* how close two answers are by their letters, 0..100 (100 = the same after normalisation and typos): the shared
     letter pairs (Dice coefficient) with a bonus for the same start; never 100 for different words */
  S.closeness = function (ra, rb) {
    var a = S.key(ra), b = S.key(rb);
    if (!a || !b) { return 0; }
    if (a === b || S.typo(a, b)) { return 100; }
    function grams(s) { var g = {}, n = 0; s = ' ' + s + ' '; for (var i = 0; i < s.length - 1; i++) { var k = s.substr(i, 2); g[k] = (g[k] || 0) + 1; n++; } return { g: g, n: n }; }
    var A = grams(a), B = grams(b), common = 0, k;
    for (k in A.g) { if (A.g.hasOwnProperty(k) && B.g[k]) { common += Math.min(A.g[k], B.g[k]); } }
    var dice = 2 * common / (A.n + B.n), pre = 0;
    while (pre < a.length && pre < b.length && a.charAt(pre) === b.charAt(pre)) { pre++; }
    var v = Math.round(100 * Math.min(0.95, dice * 0.85 + Math.min(pre, 4) * 0.05));
    return Math.max(0, Math.min(95, v));
  };
  S.heat = function (pct) { return pct >= 100 ? 'same' : (pct >= 60 ? 'hot' : (pct >= 35 ? 'warm' : 'cold')); };

  /* ------------------------------------------------------------ synonyms
     Plain lists of words that count as one answer when the «synonyms» rule is on: S.addSynonyms(lang, ['томат
     помидор', 'картошка картофель', …]); one group per string, words separated by spaces, a phrase joined with «_». */
  var SYN = { ru: {}, en: {} };
  S.addSynonyms = function (lang, groups) {
    var map = SYN[lang === 'en' ? 'en' : 'ru'];
    for (var i = 0; i < groups.length; i++) {
      var ws = String(groups[i]).split(/\s+/), head = null;
      for (var j = 0; j < ws.length; j++) {
        var k = S.key(ws[j].replace(/_/g, ' '));
        if (!k) { continue; }
        if (head === null) { head = map[k] || k; }
        map[k] = head;
      }
    }
  };
  S.synonym = function (key, lang) { var m = SYN[lang === 'en' ? 'en' : 'ru']; return m[key] || key; };
  S.synonymCount = function (lang) { var m = SYN[lang === 'en' ? 'en' : 'ru'], n = 0, k; for (k in m) { if (m.hasOwnProperty(k)) { n++; } } return n; };

  /* ------------------------------------------------------------ grouping
     answers: {pid: raw}; order: the pids in seat order (ties go to the earliest seat). opts: {lang, typos, synonyms,
     merges: [[keyA, keyB], …]}. Returns {groups: [{id, key, word, words, members, size, typo}], none: [pids]} with the
     groups sorted by size, then by their earliest member. */
  S.group = function (answers, order, opts) {
    opts = opts || {};
    var items = [], none = [], i, j;
    for (i = 0; i < order.length; i++) {
      var p = order[i], raw = answers && answers[p], key = S.key(raw);
      if (!key) { none.push(p); continue; }
      items.push({ p: p, at: i, word: S.clean(raw), key: key, syn: opts.synonyms ? S.synonym(key, opts.lang) : key });
    }
    var parent = [];
    for (i = 0; i < items.length; i++) { parent[i] = i; }
    function find(x) { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; }
    function join(a, b) { a = find(a); b = find(b); if (a !== b) { if (a < b) { parent[b] = a; } else { parent[a] = b; } } }
    var typoPair = {};
    for (i = 0; i < items.length; i++) {
      for (j = i + 1; j < items.length; j++) {
        var A = items[i], B = items[j];
        if (A.key === B.key || A.syn === B.syn) { join(i, j); }
        else if (opts.typos && S.typo(A.key, B.key)) { join(i, j); typoPair[i] = typoPair[j] = true; }
      }
    }
    var merges = opts.merges || [];
    for (var m = 0; m < merges.length; m++) {
      var ia = -1, ib = -1;
      for (i = 0; i < items.length; i++) {
        if (items[i].key === merges[m][0] && ia < 0) { ia = i; }
        if (items[i].key === merges[m][1] && ib < 0) { ib = i; }
      }
      if (ia >= 0 && ib >= 0) { join(ia, ib); }
    }
    var byRoot = {}, list = [];
    for (i = 0; i < items.length; i++) {
      var r = find(i);
      if (!byRoot[r]) { byRoot[r] = { members: [], its: [], at: items[i].at }; list.push(byRoot[r]); }
      byRoot[r].members.push(items[i].p);
      byRoot[r].its.push(items[i]);
    }
    list.sort(function (a, b) { return b.members.length - a.members.length || a.at - b.at; });
    var out = [];
    for (i = 0; i < list.length; i++) {
      var g = list[i], count = {}, best = null, words = [];
      for (j = 0; j < g.its.length; j++) {
        var w = g.its[j].word, lw = w.toLowerCase();
        if (!count[lw]) { count[lw] = 0; words.push(w); }
        count[lw]++;
        if (best === null || count[lw] > count[best.toLowerCase()]) { best = w; }
      }
      var typo = false;
      for (j = 0; j < g.its.length; j++) { if (typoPair[items.indexOf(g.its[j])]) { typo = true; } }
      out.push({ id: 'g' + i, key: g.its[0].key, word: best, words: words, members: g.members, size: g.members.length, typo: typo && words.length > 1 });
    }
    return { groups: out, none: none };
  };
  /* the group of a player, or null */
  S.groupOf = function (res, pid) {
    for (var i = 0; i < res.groups.length; i++) { if (res.groups[i].members.indexOf(pid) >= 0) { return res.groups[i]; } }
    return null;
  };
  /* pairs of different groups whose words look alike but were not merged (a hint for the players: «одно и то же?») */
  S.lookAlike = function (res) {
    var out = [], G = res.groups;
    for (var i = 0; i < G.length; i++) {
      for (var j = i + 1; j < G.length; j++) {
        var a = G[i].key, b = G[j].key;
        if (a.length >= 4 && b.length >= 4 && (a.indexOf(b) === 0 || b.indexOf(a) === 0 || S.closeness(G[i].word, G[j].word) >= 70)) { out.push([G[i].id, G[j].id]); }
      }
    }
    return out;
  };

  /* ------------------------------------------------------------ prompts
     A bank: {lang: {cat: {id, name, set, list: [{d, t, pair}]}}} filled by the files in prompts/ through
     S.addPrompts(lang, id, name, lines, set). A line is "D text": D = 1 easy, 2 medium, 3 hard; a text that ends with
     «…» or «...» is a pair prompt («Кошка и …»: say the word that completes it). set: 'ny' for the New Year set. */
  S.BANK = { ru: {}, en: {} };
  S.CATS = { ru: [], en: [] };
  S.addPrompts = function (lang, id, name, lines, set) {
    var l = lang === 'en' ? 'en' : 'ru', list = [];
    for (var i = 0; i < lines.length; i++) {
      var m = /^\s*([123])\s+(.+?)\s*$/.exec(lines[i]);
      if (!m) { continue; }
      var t = m[2].replace(/\.\.\.$/, '…');
      list.push({ d: +m[1], t: t, pair: /…$/.test(t) });
    }
    if (!S.BANK[l][id]) { S.CATS[l].push(id); }
    S.BANK[l][id] = { id: id, name: name, set: set || '', list: list };
    return list.length;
  };
  S.count = function (lang, cats, level) {
    var l = lang === 'en' ? 'en' : 'ru', n = 0, ids = cats || S.CATS[l];
    for (var i = 0; i < ids.length; i++) {
      var c = S.BANK[l][ids[i]];
      if (!c) { continue; }
      for (var j = 0; j < c.list.length; j++) { if (levelOk(c.list[j].d, level)) { n++; } }
    }
    return n;
  };
  function levelOk(d, level) { return !level || (level === 1 ? d === 1 : (level === 2 ? d <= 2 : d >= 2)); }
  S.levelOk = levelOk;
  /* the shuffled deck of a game: [[cat, index], …] of the chosen categories and level; falls back to every prompt of
     the language when the choice leaves nothing */
  S.deck = function (E, lang, cats, level) {
    var l = lang === 'en' ? 'en' : 'ru', out = [], ids = cats && cats.length ? cats : S.CATS[l], i, j;
    for (i = 0; i < ids.length; i++) {
      var c = S.BANK[l][ids[i]];
      if (!c) { continue; }
      for (j = 0; j < c.list.length; j++) { if (levelOk(c.list[j].d, level)) { out.push([c.id, j]); } }
    }
    if (!out.length && (cats || level)) { return S.deck(E, l, null, 0); }
    return shuffle(E, out);
  };

  /* ---------------------------------------------------------------- game */
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  S.newGame = function (ids, opts, seed) {
    var o = {}, k, d = S.DEFAULTS;
    opts = opts || {};
    for (k in d) { if (d.hasOwnProperty(k)) { o[k] = opts.hasOwnProperty(k) ? opts[k] : d[k]; } }
    if (S.MODES.indexOf(o.mode) < 0) { o.mode = 'sync'; }
    if (S.ROUNDS.indexOf(+o.rounds) < 0) { o.rounds = 8; }
    o.rounds = +o.rounds;
    if (!(o.goal >= 0 && o.goal < S.GOALS.length)) { o.goal = 1; }
    if (S.LEVELS.indexOf(+o.level) < 0) { o.level = 0; }
    o.level = +o.level;
    o.typos = !!o.typos; o.synonyms = !!o.synonyms;
    o.lang = opts.lang === 'en' ? 'en' : 'ru';
    var E = { opts: o, seats: ids.slice(), rs: hash(seed === undefined ? Date.now() : seed) | 0, round: 0, total: o.mode === 'pair' ? S.GOALS[o.goal][1] : o.rounds,
              scores: {}, streak: {}, best: {}, hits: {}, hist: [], deck: [], dpos: 0, chain: [], chainBest: 0, prompt: null, try: 0, tries: [],
              matches: 0, played: 0, over: false, result: null, last: null };
    for (var i = 0; i < ids.length; i++) { E.scores[ids[i]] = 0; E.streak[ids[i]] = 0; E.best[ids[i]] = 0; E.hits[ids[i]] = 0; }
    E.deck = S.deck(E, o.lang, o.cats, o.level);
    return E;
  };
  S.active = function (E) { return E.seats.slice(); };
  S.remove = function (E, pid) {
    var i = E.seats.indexOf(pid);
    if (i < 0) { return false; }
    E.seats.splice(i, 1);
    if (E.opts.mode === 'pair' && E.seats.length < 2 && !E.over) { E.over = true; E.result = 'left'; }
    if (E.seats.length < 1) { E.over = true; }
    return true;
  };
  function fromDeck(E) {
    if (!E.deck.length) { return { cat: '', t: '?', pair: false, d: 1 }; }
    if (E.dpos >= E.deck.length) { E.deck = shuffle(E, E.deck); E.dpos = 0; }
    var ref = E.deck[E.dpos++], c = S.BANK[E.opts.lang][ref[0]], p = c && c.list[ref[1]];
    if (!p) { return { cat: '', t: '?', pair: false, d: 1 }; }
    return { cat: ref[0], t: p.t, pair: p.pair, d: p.d };
  }
  S.CHAIN_T = {
    ru: [function (w) { return '«' + w + '» — первая ассоциация'; }, function (w) { return w + ' и …'; }],
    en: [function (w) { return 'First thing you think of: “' + w + '”'; }, function (w) { return w + ' and …'; }]
  };
  S.HINT_T = {
    ru: function (ws) { return 'Слово между ' + ws.map(function (w) { return '«' + w + '»'; }).join(ws.length > 2 ? ', ' : ' и ').replace(/, ([^,]*)$/, ' и $1'); },
    en: function (ws) { return 'A word between ' + ws.map(function (w) { return '“' + w + '”'; }).join(ws.length > 2 ? ', ' : ' and ').replace(/, ([^,]*)$/, ' and $1'); }
  };
  /* start the next round (or, in the hint mode after a miss, the next try): sets E.prompt and returns it */
  S.nextRound = function (E) {
    var o = E.opts, l = o.lang;
    if (o.mode === 'hint' && E.last && E.last.kind === 'miss' && E.try < S.TRIES && E.last.round === E.round) {
      E.try++;
      var ws = E.last.cue.slice(0, 3), base = E.prompt.base || E.prompt.t;
      E.prompt = ws.length >= 2 ? { cat: E.prompt.cat, t: S.HINT_T[l](ws), pair: false, d: E.prompt.d, kind: 'hint', base: base, words: ws }
        : { cat: E.prompt.cat, t: base, pair: E.prompt.pair, d: E.prompt.d, kind: 'hint', base: base, words: ws };
      return E.prompt;
    }
    E.round++;
    E.try = 1;
    E.tries = [];
    var p;
    if (o.mode === 'chain' && E.chain.length) {
      var w = E.chain[E.chain.length - 1], f = S.CHAIN_T[l][(E.chain.length + 1) % 2];
      p = { cat: 'chain', t: f(w), pair: /…$/.test(f(w)), d: 2, kind: 'chain', words: [w] };
    } else {
      p = fromDeck(E);
      p.kind = 'base';
    }
    p.base = p.t;
    E.prompt = p;
    return p;
  };
  /* judge the answers of the current round/try: {pid: raw}. Does not change E (apply does). */
  S.judge = function (E, answers, merges) {
    var o = E.opts, seats = E.seats, n = seats.length;
    var res = S.group(answers, seats, { lang: o.lang, typos: o.typos, synonyms: o.synonyms, merges: merges || [] });
    var G = res.groups, pts = {}, scored = {}, i, j, top = null, tie = [], full = false, kind = 'miss';
    for (i = 0; i < seats.length; i++) { pts[seats[i]] = 0; }
    var big = G.length && G[0].size >= 2 ? G[0].size : 0;
    if (big) {
      for (i = 0; i < G.length; i++) { if (G[i].size === big) { tie.push(G[i].id); } }
      if (tie.length === 1) { top = tie[0]; tie = []; }
    }
    if (o.mode === 'hint') {
      var need = Math.max(2, Math.ceil(n / 2));
      if (big >= need && tie.length === 0) {
        kind = 'match';
        var val = Math.max(1, S.TRIES - E.try + 1);
        for (j = 0; j < G[0].members.length; j++) { pts[G[0].members[j]] = val; scored[G[0].members[j]] = true; }
      }
    } else if (o.mode === 'pair') {
      if (big === 2 && G[0].size === 2 && seats.length === 2) { kind = 'match'; pts[seats[0]] = pts[seats[1]] = 1; scored[seats[0]] = scored[seats[1]] = true; }
    } else {
      for (i = 0; i < G.length; i++) {
        var g = G[i];
        if (g.size < 2) { continue; }
        var v = g.id === top ? 3 : (tie.indexOf(g.id) >= 0 ? 2 : 1);
        for (j = 0; j < g.members.length; j++) { pts[g.members[j]] = v; scored[g.members[j]] = true; }
      }
      if (big) { kind = 'match'; }
      full = n >= 2 && G.length === 1 && G[0].size === n;
      if (full) { for (i = 0; i < seats.length; i++) { pts[seats[i]] += 2; } }
    }
    var bonus = {};
    if (o.mode !== 'pair') {
      for (i = 0; i < seats.length; i++) {
        var p = seats[i];
        if (scored[p] && (E.streak[p] || 0) + 1 >= 3) { bonus[p] = 1; pts[p] += 1; }
      }
    }
    var cue = [];
    for (i = 0; i < G.length && cue.length < 3; i++) { cue.push(G[i].word); }
    var close = null;
    if (kind === 'miss' && G.length >= 2) {
      var sum = 0, cnt = 0, bestc = 0;
      for (i = 0; i < G.length; i++) { for (j = i + 1; j < G.length; j++) { var c = S.closeness(G[i].word, G[j].word); sum += c; cnt++; if (c > bestc) { bestc = c; } } }
      close = { avg: cnt ? Math.round(sum / cnt) : 0, best: bestc };
    }
    return { round: E.round, try: E.try, kind: kind, groups: G, none: res.none, top: top, tie: tie, full: full, pts: pts, scored: scored,
             bonus: bonus, cue: cue, close: close, look: S.lookAlike(res), answers: clone(answers || {}), merges: clone(merges || []) };
  };
  /* apply a judged result: scores, streaks, the chain, the pair's progress, the history; sets E.over at the end */
  S.apply = function (E, r) {
    var o = E.opts, seats = E.seats, i, p;
    for (i = 0; i < seats.length; i++) {
      p = seats[i];
      E.scores[p] = (E.scores[p] || 0) + (r.pts[p] || 0);
      if (o.mode === 'hint' && r.kind === 'miss' && E.try < S.TRIES) { continue; }   /* a try in the middle: streaks wait */
      if (r.scored[p]) { E.streak[p] = (E.streak[p] || 0) + 1; E.hits[p] = (E.hits[p] || 0) + 1; } else { E.streak[p] = 0; }
      if (E.streak[p] > (E.best[p] || 0)) { E.best[p] = E.streak[p]; }
    }
    var roundOver = !(o.mode === 'hint' && r.kind === 'miss' && E.try < S.TRIES);
    if (o.mode === 'chain') {
      var g = r.top ? r.groups[0] : (r.kind === 'match' ? r.groups[0] : null);
      if (g) { E.chain.push(g.word); if (E.chain.length > E.chainBest) { E.chainBest = E.chain.length; } }
      else { E.chain = []; }
    }
    if (roundOver) {
      E.played++;
      if (r.kind === 'match') { E.matches++; }
    }
    E.tries.push({ try: r.try, kind: r.kind, cue: r.cue, close: r.close });
    E.last = { round: r.round, try: r.try, kind: r.kind, cue: r.cue, close: r.close, roundOver: roundOver };
    E.hist.push({ round: r.round, try: r.try, prompt: E.prompt ? E.prompt.t : '', kind: r.kind, word: r.groups[0] && r.groups[0].size >= 2 ? r.groups[0].word : '',
                  top: r.top ? r.groups[0].members.slice() : [], full: r.full });
    if (E.hist.length > 60) { E.hist.shift(); }
    if (o.mode === 'pair') {
      var goal = S.GOALS[o.goal];
      if (E.matches >= goal[0]) { E.over = true; E.result = 'won'; }
      else if (goal[0] - E.matches > goal[1] - E.played) { E.over = true; E.result = 'lost'; }
    } else if (roundOver && E.round >= E.total) { E.over = true; E.result = 'done'; }
    return E;
  };
  /* rounds left after this one (the hint mode counts rounds, not tries) */
  S.left = function (E) { return Math.max(0, E.total - E.played); };
  S.compat = function (E) { return E.played ? Math.round(100 * E.matches / E.played) : 0; };
  /* the standings: [{p, score, place}] best first, equal scores share a place */
  S.standings = function (E) {
    var list = E.seats.map(function (p) { return { p: p, score: E.scores[p] || 0, hits: E.hits[p] || 0, best: E.best[p] || 0 }; });
    list.sort(function (a, b) { return b.score - a.score || b.hits - a.hits || E.seats.indexOf(a.p) - E.seats.indexOf(b.p); });
    for (var i = 0; i < list.length; i++) { list[i].place = i && list[i].score === list[i - 1].score ? list[i - 1].place : i + 1; }
    return list;
  };
  S.winners = function (E) { var s = S.standings(E); return s.length && s[0].score > 0 ? s.filter(function (x) { return x.place === 1; }).map(function (x) { return x.p; }) : []; };

  /* ------------------------------------------------------------ merge votes
     A proposal to count two groups as one: {a: keyA, b: keyB, by, yes: {pid: true}, no: {pid: true}, voters: [pids]}.
     It passes with S.mergeNeed(voters) «yes» (the proposer's own yes counts as given and the proposer does not vote),
     fails when that can no longer happen. */
  S.mergeNeed = function (n) { return Math.max(1, Math.ceil(n / 2)); };
  S.mergeState = function (m) {
    var yes = 0, no = 0, i, v = m.voters || [];
    for (i = 0; i < v.length; i++) { if (m.yes && m.yes[v[i]]) { yes++; } else if (m.no && m.no[v[i]]) { no++; } }
    var need = S.mergeNeed(v.length);
    return { yes: yes, no: no, need: need, total: v.length, pass: yes >= need, fail: v.length - no < need };
  };

  /* --------------------------------------------------------------- words */
  S.plural = function (n, one, few, many) {
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) { return many; }
    if (b === 1) { return one; }
    if (b >= 2 && b <= 4) { return few; }
    return many;
  };
  S.lang = 'ru';
  S.setLang = function (l) { S.lang = l === 'en' ? 'en' : 'ru'; };
  S.pts = function (n, lang) { return (lang || S.lang) === 'en' ? (n === 1 ? 'point' : 'points') : S.plural(n, 'очко', 'очка', 'очков'); };

  if (typeof module !== 'undefined' && module.exports) { module.exports = S; }
  root.Sync = S;
})(typeof window !== 'undefined' ? window : this);
