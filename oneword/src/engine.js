/* «Одно слово» / One Word — the rules, with no DOM (global OneWord; also a CommonJS module for the Node tests).

   2–8 players write one story together, taking turns: each turn adds one word (or up to 2–3 words, or one sentence,
   by the rules) and punctuation. Everything the TV has to remember lives in E (plain JSON), so a game survives a TV
   restart; the random generator keeps its state in E.rs.

   A game: E = newGame(ids, opts, seed) -> repeat: turnOf(E) -> play(E, pid, raw) | timeout(E) … until E.over -> the
   end phases (votes: guess, natural, title, best word) use tally() and the scoring helpers below.

   Modes:
   - classic  («Классика»): a free story, no score (unless the «keyword» twist is on).
   - secret   («Тайные слова»): each player gets 2 secret words to slip into the story (+1 each, counted when used);
              at the end everyone guesses whose word each one was: +1 for a right guess, +1 to the author when at
              most half of the others found it.
   - nonsense («Чепуха»): a turn is one sentence; the writer sees only the last word of the sentence before. The TV
              keeps the sheet folded and unfolds it at the end.
   - rhyme    («Рифма»): a turn is one line of a poem in couplets (AABB); the second line of a couplet that rhymes
              with the first (by its ending) gives its author +1.
   The opening line of the genre starts a classic, a secret-words story and (its first line) a poem; «Чепуха» starts
   from a blank sheet. The «keyword» twist (any mode but secret): each player gets one secret word; using it is +1, and at the end the
   others vote whether it came in naturally (+2 more).

   Tokens of the story: {t: text, k: 'w' word | 'p' punctuation | 'n' new paragraph | 'l' new line, by: player id
   ('' for the opening line), n: turn number (-1 for the opening), a: true when added by the timer}. */
(function (root) {
  'use strict';
  var S = {};
  S.MIN = 2;
  S.MAX = 8;
  S.MODES = ['classic', 'secret', 'nonsense', 'rhyme'];
  S.PER = [1, 2, 3, 0];                /* words a turn; 0 = one sentence */
  S.LAPS = [3, 4, 5, 6, 8, 10];        /* turns per player */
  S.MAXWORD = 30;                      /* letters in one word */
  S.MAXSENT = 25;                      /* words in a sentence / a line */
  S.SECRETS = 2;                       /* secret words per player in the secret mode */
  S.DEFAULTS = { mode: 'classic', per: 1, laps: 5, genres: null, starter: true, keyword: false, family: true, onTimeout: 'filler', lang: 'ru', noSecret: [] };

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
  S.rnd = rnd;
  function shuffle(E, list) {
    for (var i = list.length - 1; i > 0; i--) { var j = Math.floor(rnd(E) * (i + 1)), t = list[i]; list[i] = list[j]; list[j] = t; }
    return list;
  }
  function pick(E, list) { return list[Math.floor(rnd(E) * list.length)]; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

  /* ---------------------------------------------------------- content
     Genres come from src/genres/*.js: OneWord.addGenre(lang, id, name, {color, kids, starters: [...], words: [...]}).
     A starter is the opening of a story (the first player continues it); words are secret words that suit the
     genre. General secret words: OneWord.addWords(lang, [...]). */
  S.GENRES = { ru: {}, en: {} };
  S.GORDER = { ru: [], en: [] };
  S.WORDS = { ru: [], en: [] };
  function L(l) { return l === 'en' ? 'en' : 'ru'; }
  S.addGenre = function (lang, id, name, def) {
    var l = L(lang), g = S.GENRES[l][id];
    def = def || {};
    if (!g) { g = S.GENRES[l][id] = { id: id, name: name, color: def.color || '#c8a46a', kids: !!def.kids, icon: def.icon || id, starters: [], words: [] }; S.GORDER[l].push(id); }
    if (name) { g.name = name; }
    if (def.color) { g.color = def.color; }
    if (def.kids !== undefined) { g.kids = !!def.kids; }
    if (def.icon) { g.icon = def.icon; }
    var i;
    for (i = 0; def.starters && i < def.starters.length; i++) { var st = String(def.starters[i]).replace(/\s+/g, ' ').replace(/^ | $/g, ''); if (st && g.starters.indexOf(st) < 0) { g.starters.push(st); } }
    for (i = 0; def.words && i < def.words.length; i++) { var w = String(def.words[i]).replace(/^ +| +$/g, ''); if (w && g.words.indexOf(w) < 0) { g.words.push(w); } }
    return g;
  };
  S.addWords = function (lang, list) {
    var l = L(lang);
    for (var i = 0; i < list.length; i++) { var w = String(list[i]).replace(/^ +| +$/g, ''); if (w && S.WORDS[l].indexOf(w) < 0) { S.WORDS[l].push(w); } }
  };
  /* what the timer adds when a player doesn't answer (the «filler» rule) */
  S.FILLERS = {
    ru: ['вдруг', 'и', 'потом', 'но', 'однажды', 'внезапно', 'тут', 'опять', 'совсем', 'очень', 'почему-то', 'тихо', 'наверное', 'снова', 'зачем-то', 'случайно'],
    en: ['suddenly', 'and', 'then', 'but', 'again', 'quietly', 'somehow', 'very', 'maybe', 'still', 'really', 'once', 'anyway', 'almost', 'secretly', 'perhaps']
  };
  /* the genres to use: the enabled ones (null = all), the kids' ones only in the family mode when asked */
  S.genreList = function (lang, ids) {
    var l = L(lang), all = S.GORDER[l];
    if (!ids) { return all.slice(); }
    var out = all.filter(function (id) { return ids.indexOf(id) >= 0; });
    return out.length ? out : all.slice();
  };
  S.count = function (lang, ids) {
    var n = 0, l = L(lang);
    S.genreList(l, ids).forEach(function (id) { n += S.GENRES[l][id].starters.length; });
    return n;
  };

  /* ------------------------------------------------------- words, keys */
  var LAT2CYR = { a: 'а', b: 'в', c: 'с', e: 'е', h: 'н', k: 'к', m: 'м', o: 'о', p: 'р', t: 'т', x: 'х', y: 'у' };
  var CYR = /[а-яё]/;
  /* lower case, ё -> е, accents off, Latin look-alikes inside a Cyrillic word -> Cyrillic, only letters and digits */
  S.fold = function (w) {
    var s = String(w || '').toLowerCase().replace(/ё/g, 'е').replace(/й/g, '\u0001');
    if (s.normalize) { try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) { /* old engine */ } }
    s = s.replace(/\u0001/g, 'й').replace(/[^a-z0-9а-яй]+/g, '');
    if (CYR.test(s) && /[a-z]/.test(s)) { s = s.replace(/[a-z]/g, function (c) { return LAT2CYR[c] || c; }); }
    return s;
  };
  var RU_END = ['иями', 'ями', 'ами', 'ого', 'его', 'ому', 'ему', 'ыми', 'ими', 'ией', 'иях', 'иям', 'ях', 'ах', 'ям', 'ам', 'ов', 'ев', 'ей',
                'ий', 'ый', 'ой', 'ая', 'яя', 'ое', 'ее', 'ые', 'ие', 'ую', 'юю', 'ом', 'ем', 'ью', 'ия', 'ию', 'ии',
                'ы', 'и', 'а', 'я', 'о', 'е', 'у', 'ю', 'ь', 'й'];
  /* a light stemmer: Russian noun/adjective endings, English plurals and -ed/-ing, a final e */
  S.stem = function (w) {
    if (!w) { return ''; }
    if (CYR.test(w)) {
      if (w.length < 4) { return w; }
      for (var i = 0; i < RU_END.length; i++) { var e = RU_END[i]; if (w.length - e.length >= 3 && w.slice(-e.length) === e) { return w.slice(0, -e.length); } }
      return w;
    }
    if (/^[0-9]+$/.test(w) || w.length < 4) { return w; }
    if (/ies$/.test(w) && w.length > 4) { w = w.slice(0, -3) + 'y'; }
    else if (/(ss|x|z|ch|sh)es$/.test(w)) { w = w.slice(0, -2); }
    else if (/[^s]s$/.test(w)) { w = w.slice(0, -1); }
    else if (/ing$/.test(w) && w.length > 5) { w = w.slice(0, -3); }
    else if (/ed$/.test(w) && w.length > 4) { w = w.slice(0, -2); }
    if (w.length > 4 && /e$/.test(w)) { w = w.slice(0, -1); }
    return w;
  };
  S.key = function (w) { return S.stem(S.fold(w)); };
  /* the same word in another form: equal keys, or one key starts the other (4+ letters, at most 3 letters more) —
     «пингвин» = «пингвина» = «пингвинами», «penguin» = «penguins» */
  S.sameWord = function (a, b) {
    var x = S.key(a), y = S.key(b);
    if (!x || !y) { return false; }
    if (x === y) { return true; }
    var s = x.length <= y.length ? x : y, t = s === x ? y : x;
    return s.length >= 4 && t.length - s.length <= 3 && t.indexOf(s) === 0;
  };
  /* a secret word may be a phrase («Дед Мороз»): every word of it, in order, anywhere in the turn */
  S.usesWord = function (words, secret) {
    var parts = String(secret).split(/[\s-]+/).filter(function (x) { return !!S.fold(x); });
    if (!parts.length) { return false; }
    for (var i = 0; i + parts.length <= words.length; i++) {
      var ok = true;
      for (var j = 0; j < parts.length && ok; j++) { ok = S.sameWord(words[i + j], parts[j]); }
      if (ok) { return true; }
    }
    return false;
  };

  /* ------------------------------------------------------- family filter
     Roots of swear words (folded: lower case, ё -> е, Latin look-alikes -> Cyrillic, repeated letters once). The
     family mode turns such a word down; the player types another. Tested against a list of ordinary words that
     look alike («мудрый», «сукно», «оскорблять», «хулиган», «cockroach», «Scunthorpe»…). */
  var RUDE = {
    ru: [/ху[йеяию]/, /пизд/, /^бля(д|т|$)/, /^(за|вы|у|до|по|на|от|раз|разъ|съ|въ|подъ|объ|при|про|пере|недо|из)?[е]б(а|у|л|н|и|е|т|ш|ыр|о|ищ)/, /^муда[кч]|^мудил|^мудо[зх]/,
         /^сук(а|и|у|е|ой|ам|ами|ах|ин|ина|ины|ино)$/, /залуп/, /^шлюх/, /^пид[оа]р/, /^г[ао]ндон/, /^(за|по|на|от|вз)?дроч/, /^манд(а|ы|е|у|ой)$|^мандавош/,
         /^(на|по|за|вы|об|у|рас)?сра(ть|л|ка|ки|ку|н|ч)/, /^говн/, /^дерьм/, /^жоп/, /^херн/, /^хер$/, /^ублюд/, /^шалав/, /^мраз(ь|и|ью)$/, /^трах(ать|ал|нул|аться)/],
    en: [/fuck/, /^shit(s|ty|y|head|hole)?$|bullshit/, /^bitch/, /^cunt/, /^cock(s|sucker)?$/, /^dick(s|head)?$/, /^asshole|^arsehole/, /^(ass|arse)(es)?$/, /^bastard/, /^wank/,
         /^twat/, /^piss/, /^slut/, /^whore/, /^fag(s|got)?$/, /^nigg/, /^retard/, /^boob/, /^tits?$/, /^crap(py)?$/, /^motherf/, /^jerkoff/, /^dildo/, /^porn/]
  };
  S.rude = function (word) {
    var f = S.fold(word);
    if (!f) { return false; }
    var g = f.replace(/(.)\1+/g, '$1'), list = CYR.test(f) ? RUDE.ru : RUDE.en;
    for (var i = 0; i < list.length; i++) { if (list[i].test(f) || list[i].test(g)) { return true; } }
    return false;
  };

  /* ------------------------------------------------------------ parsing
     What a player sent -> tokens. Words: letters (Latin, Cyrillic, accented), digits, inner hyphens and apostrophes.
     Punctuation: . , ! ? … : ; — « » “ ” " ( ). «¶» (the «New paragraph» key) starts a paragraph. Everything else is
     dropped. "..." -> «…», "--", «–» and a lone "-" -> «—». */
  var WORD = /[0-9A-Za-z\u00c0-\u024f\u0400-\u04ff]+(?:['’\-][0-9A-Za-z\u00c0-\u024f\u0400-\u04ff]+)*/;
  var TOKEN = /([0-9A-Za-z\u00c0-\u024f\u0400-\u04ff]+(?:['’\-][0-9A-Za-z\u00c0-\u024f\u0400-\u04ff]+)*)|(¶)|(…|[.,!?:;—«»“”"()])/g;
  S.parse = function (raw) {
    var s = String(raw === null || raw === undefined ? '' : raw).replace(/[\u0000-\u001f\u007f]/g, ' ');
    s = s.replace(/\.{3,}/g, '…').replace(/--+|–|\s-\s|^-\s|\s-$|^-$/g, function (m) { return m.replace(/--+|–|-/, '—'); });
    var out = [], m;
    TOKEN.lastIndex = 0;
    while ((m = TOKEN.exec(s)) !== null) {
      if (m[1]) { out.push({ t: m[1].slice(0, S.MAXWORD + 10), k: 'w' }); }
      else if (m[2]) { if (out.length === 0 || out[out.length - 1].k !== 'n') { out.push({ t: '¶', k: 'n' }); } }
      else if (m[3]) {
        var prev = out[out.length - 1];
        /* no ".." or ",,"; «!!», «?!», «!!!» are fine (at most 3 in a row) */
        if (prev && prev.k === 'p' && prev.t === m[3] && '!?'.indexOf(m[3]) < 0) { continue; }
        if (prev && prev.k === 'p' && /[!?]/.test(prev.t) && /[!?]/.test(m[3])) {
          var run = 1;
          for (var b = out.length - 2; b >= 0 && out[b].k === 'p' && /[!?]/.test(out[b].t); b--) { run++; }
          if (run >= 3) { continue; }
        }
        out.push({ t: m[3], k: 'p' });
      }
    }
    return out;
  };
  S.isWord = function (s) { return WORD.test(String(s || '')); };
  function words(tokens) { return tokens.filter(function (t) { return t.k === 'w'; }); }
  /* how many words a turn may have: 1–3, or a sentence / a line (S.MAXSENT) */
  S.perOf = function (E) { var o = E.opts; return o.mode === 'nonsense' || o.mode === 'rhyme' ? 0 : o.per; };
  S.maxChars = function (E) { var p = S.perOf(E); return p ? 24 + 18 * p : 160; };
  /* check a turn: '' when fine, else 'empty' | 'many' | 'long' | 'rude' | 'short' */
  S.check = function (E, tokens) {
    var ws = words(tokens), per = S.perOf(E), i;
    if (!tokens.length) { return 'empty'; }
    for (i = 0; i < ws.length; i++) { if (ws[i].t.length > S.MAXWORD) { return 'long'; } }
    if (per && ws.length > per) { return 'many'; }
    if (!per && ws.length > S.MAXSENT) { return 'many'; }
    if (!per && ws.length < 2 && (E.opts.mode === 'nonsense' || E.opts.mode === 'rhyme')) { return 'short'; }
    if (E.opts.family) { for (i = 0; i < ws.length; i++) { if (S.rude(ws[i].t)) { return 'rude'; } } }
    return '';
  };

  /* ------------------------------------------------------------ the game */
  S.newGame = function (ids, opts, seed) {
    var o = {}, k;
    for (k in S.DEFAULTS) { if (has(S.DEFAULTS, k)) { o[k] = opts && has(opts, k) ? opts[k] : S.DEFAULTS[k]; } }
    o.lang = L(o.lang);
    if (S.MODES.indexOf(o.mode) < 0) { o.mode = 'classic'; }
    if (S.PER.indexOf(+o.per) < 0) { o.per = 1; }
    o.per = +o.per;
    if (S.LAPS.indexOf(+o.laps) < 0) { o.laps = 5; }
    o.laps = +o.laps;
    if (o.mode === 'secret') { o.keyword = false; }
    o.noSecret = (o.noSecret || []).slice();
    var E = { opts: o, rs: hash(seed === undefined ? Math.random() : seed) | 0, seats: ids.slice(), order: [], turn: 0, pos: 0, total: 0,
              tokens: [], turns: [], secrets: {}, scores: {}, rhymes: [], over: false, result: '', genre: '', starter: '', lines: 0 };
    E.order = shuffle(E, ids.slice());
    E.total = o.laps * ids.length;
    ids.forEach(function (p) { E.scores[p] = 0; });
    /* the genre and its opening line */
    var gl = S.genreList(o.lang, o.genres), gid = pick(E, gl), g = S.GENRES[o.lang][gid];
    E.genre = gid || '';
    if (g && o.starter && g.starters.length && o.mode !== 'rhyme' && o.mode !== 'nonsense') {
      E.starter = pick(E, g.starters);
      append(E, S.parse(E.starter), '', -1, false);      /* the same capitals and «quotes» as the players' turns */
    } else if (g && o.starter && o.mode === 'rhyme' && g.starters.length) {
      /* a poem begins with its first line from the opening of the genre, cut at the first comma or full stop */
      var first = pick(E, g.starters).split(/[,.!?…;:—]/)[0];
      E.starter = first;
      E.tokens = S.parse(first).map(function (t) { t.by = ''; t.n = -1; return t; });
      E.tokens.push({ t: '', k: 'l', by: '', n: -1 });
      E.lines = 1;
    }
    /* secret words */
    var n = o.mode === 'secret' ? S.SECRETS : (o.keyword ? 1 : 0);
    if (n) {
      var pool = (g ? g.words.slice() : []).concat(S.WORDS[o.lang]), used = {};
      pool = shuffle(E, pool.filter(function (w, i) { return pool.indexOf(w) === i && !S.rude(w); }));
      var at = 0;
      ids.forEach(function (p) {
        if (o.noSecret.indexOf(p) >= 0) { return; }
        var mine = [];
        while (mine.length < n && at < pool.length) {
          var w = pool[at++], kk = S.key(w);
          if (used[kk]) { continue; }
          used[kk] = 1;
          mine.push({ w: w, used: -1 });
        }
        E.secrets[p] = mine;
      });
    }
    return E;
  };
  S.turnOf = function (E) { return E.over || !E.order.length ? null : E.order[E.pos % E.order.length]; };
  S.lapOf = function (E) { return E.order.length ? Math.floor(E.turn / E.order.length) + 1 : 1; };
  S.left = function (E) { return Math.max(0, E.total - E.turn); };
  S.isLast = function (E) { return !E.over && E.turn === E.total - 1; };

  var CLOSE = { ru: '»', en: '”' }, OPEN = { ru: '«', en: '“' };
  function lastReal(tokens) { for (var i = tokens.length - 1; i >= 0; i--) { if (tokens[i].k === 'w' || tokens[i].k === 'p') { return tokens[i]; } } return null; }
  function startsSentence(tokens) {
    var last = tokens[tokens.length - 1];
    if (!last || last.k === 'n') { return true; }
    var r = lastReal(tokens);
    if (!r) { return true; }
    if (r.k === 'p' && /[.!?…]/.test(r.t)) { return true; }
    if (r.k === 'p' && (r.t === '»' || r.t === '”' || r.t === '—')) {
      /* «…» after a full stop inside quotes: look one further back */
      var i = tokens.indexOf(r) - 1;
      while (i >= 0 && tokens[i].k === 'p' && (tokens[i].t === '»' || tokens[i].t === '”')) { i--; }
      return i >= 0 && tokens[i].k === 'p' && /[.!?…]/.test(tokens[i].t) && r.t !== '—';
    }
    return false;
  }
  function openQuotes(tokens) { var n = 0; for (var i = 0; i < tokens.length; i++) { if (tokens[i].k === 'p') { if (tokens[i].t === '«' || tokens[i].t === '“') { n++; } else if ((tokens[i].t === '»' || tokens[i].t === '”') && n > 0) { n--; } } } return n; }
  function cap(w) { return w.charAt(0).toUpperCase() + w.slice(1); }
  /* add tokens to the story: capitals at the start of a sentence, straight quotes -> «» / “”, a paragraph never twice */
  function append(E, list, by, n, auto) {
    var l = E.opts.lang, added = [];
    for (var i = 0; i < list.length; i++) {
      var t = { t: list[i].t, k: list[i].k, by: by, n: n };
      if (auto) { t.a = true; }
      if (t.k === 'n') {
        var last = E.tokens[E.tokens.length - 1];
        if (!last || last.k === 'n' || last.k === 'l') { if (last && last.k === 'l') { last.k = 'n'; last.t = '¶'; } continue; }
        t.t = '¶';
      }
      if (t.k === 'p' && t.t === '"') { t.t = openQuotes(E.tokens) > 0 ? CLOSE[l] : OPEN[l]; }
      if (t.k === 'p' && (t.t === '«' || t.t === '“')) { t.t = OPEN[l]; }
      if (t.k === 'p' && (t.t === '»' || t.t === '”')) { t.t = CLOSE[l]; }
      if (t.k === 'w' && startsSentence(E.tokens)) { t.t = cap(t.t); }
      E.tokens.push(t);
      added.push(E.tokens.length - 1);
    }
    return added;
  }
  /* the words of the story so far, as text */
  S.space = function (prev, t) {
    if (!prev || prev.k === 'n' || prev.k === 'l' || t.k === 'n' || t.k === 'l') { return ''; }
    if (t.k === 'p') { return /^[.,!?…:;)»”]$/.test(t.t) ? '' : ' '; }
    if (prev.k === 'p' && /^[«“(]$/.test(prev.t)) { return ''; }
    return ' ';
  };
  /* the story as plain text (paragraphs \n\n, lines \n); from, to: token indexes */
  S.text = function (tokens, from, to) {
    var out = '', i, a = from || 0, b = to === undefined ? tokens.length : to;
    for (i = a; i < b; i++) {
      var t = tokens[i];
      if (t.k === 'n') { out += '\n\n'; continue; }
      if (t.k === 'l') { out += '\n'; continue; }
      out += (i > a ? S.space(tokens[i - 1], t) : '') + t.t;
    }
    return out;
  };
  /* the last few words for a phone: «…и тогда пингвин» (about `n` words; only the last word in the nonsense mode) */
  S.tail = function (E, n) {
    var tk = E.tokens, i, cnt = 0;
    if (!tk.length) { return ''; }
    if (E.opts.mode === 'nonsense') {
      for (i = tk.length - 1; i >= 0; i--) { if (tk[i].k === 'w') { return '… ' + tk[i].t; } }
      return '';
    }
    if (E.opts.mode === 'rhyme') {
      /* the whole line before (to rhyme with), or the one being continued */
      var end = tk.length, start;
      while (end > 0 && (tk[end - 1].k === 'l' || tk[end - 1].k === 'n')) { end--; }
      start = end;
      while (start > 0 && tk[start - 1].k !== 'l' && tk[start - 1].k !== 'n') { start--; }
      return S.text(tk, start, end);
    }
    for (i = tk.length - 1; i >= 0 && cnt < (n || 12); i--) { if (tk[i].k === 'w') { cnt++; } }
    var from = Math.max(0, i + 1), text = S.text(tk, from).replace(/\n+/g, ' ¶ ');
    return (from > 0 ? '… ' : '') + text;
  };

  /* ------------------------------------------------------------ rhymes
     By the ending: from the last vowel (from the one before it when the word ends in a vowel), or the same last three
     letters, or the same last two when the word ends in a vowel. The same word does not rhyme with itself. */
  var VOW = { ru: 'аеиоуыэюяё', en: 'aeiouy' };
  function ending(w, v) {
    var last = -1, prev = -1;
    for (var i = 0; i < w.length; i++) { if (v.indexOf(w.charAt(i)) >= 0) { prev = last; last = i; } }
    if (last < 0) { return w; }
    if (last === w.length - 1 && prev >= 0) { return w.slice(prev); }
    return w.slice(last);
  }
  S.rhymes = function (a, b) {
    var x = S.fold(a), y = S.fold(b);
    if (!x || !y || x === y || S.sameWord(a, b)) { return false; }
    var v = CYR.test(x) ? VOW.ru : VOW.en;
    if (ending(x, v) === ending(y, v)) { return true; }
    if (x.length >= 3 && y.length >= 3 && x.slice(-3) === y.slice(-3)) { return true; }
    return x.length >= 3 && y.length >= 3 && v.indexOf(x.slice(-1)) >= 0 && x.slice(-2) === y.slice(-2);
  };
  function lastWordOfLine(tokens, end) { for (var i = end - 1; i >= 0; i--) { if (tokens[i].k === 'l' || tokens[i].k === 'n') { return -1; } if (tokens[i].k === 'w') { return i; } } return -1; }

  /* ------------------------------------------------------------ a turn
     play(E, pid, raw) -> {ok, err, added: [token indexes], used: [secret words], rhyme: bool, last: bool} */
  S.play = function (E, pid, raw) {
    if (E.over) { return { ok: false, err: 'over' }; }
    if (S.turnOf(E) !== pid) { return { ok: false, err: 'turn' }; }
    var list = S.parse(raw), err = S.check(E, list);
    if (err) { return { ok: false, err: err }; }
    return finishTurn(E, pid, list, false);
  };
  /* the timer ran out: a random filler word (the «filler» rule; «…» in the sentence modes or with the «dots» rule) */
  S.timeout = function (E) {
    var pid = S.turnOf(E);
    if (!pid) { return { ok: false, err: 'over' }; }
    var list = E.opts.onTimeout === 'dots' || !S.perOf(E) ? [{ t: '…', k: 'p' }] : [{ t: pick(E, S.FILLERS[E.opts.lang]), k: 'w' }];
    if (E.opts.mode === 'rhyme' || E.opts.mode === 'nonsense') { list = [{ t: '…', k: 'p' }]; }
    return finishTurn(E, pid, list, true);
  };
  function finishTurn(E, pid, list, auto) {
    var o = E.opts, n = E.turn, res = { ok: true, err: '', added: [], used: [], rhyme: false, last: false, pid: pid, auto: !!auto };
    var sentence = !S.perOf(E);
    if (sentence && (o.mode === 'nonsense' || o.per === 0) && !auto) {
      /* a sentence ends with its own full stop (or ! ? …) */
      var lr = null;
      for (var j = list.length - 1; j >= 0; j--) { if (list[j].k !== 'n') { lr = list[j]; break; } }
      if (lr && !(lr.k === 'p' && /[.!?…»”]/.test(lr.t))) { list.push({ t: '.', k: 'p' }); }
    }
    if (o.mode === 'nonsense' || o.mode === 'rhyme') {
      /* each turn on its own: no paragraph from the player inside a line */
      list = list.filter(function (t) { return t.k !== 'n'; });
    }
    if (o.mode === 'rhyme') {
      /* a line starts with a capital; its tokens, then a line break (every 4 lines: a new stanza) */
      res.added = append(E, list, pid, n, auto);
      if (res.added.length && E.tokens[res.added[0]].k === 'w') { E.tokens[res.added[0]].t = cap(E.tokens[res.added[0]].t); }
      E.lines++;
      var wi = lastWordOfLine(E.tokens, E.tokens.length);
      if (E.lines % 2 === 0 && wi >= 0 && !auto) {
        /* the line before: its last word */
        var k2 = E.tokens.length - 1;
        while (k2 >= 0 && E.tokens[k2] !== E.tokens[wi]) { k2--; }
        var b = k2 - 1;
        while (b >= 0 && E.tokens[b].k !== 'l' && E.tokens[b].k !== 'n') { b--; }
        var wj = b >= 0 ? lastWordOfLine(E.tokens, b) : -1;
        if (wj >= 0 && S.rhymes(E.tokens[wi].t, E.tokens[wj].t)) {
          res.rhyme = true;
          E.tokens[wi].rh = true;
          E.scores[pid] = (E.scores[pid] || 0) + 1;
          E.rhymes.push({ n: n, by: pid, a: E.tokens[wj].t, b: E.tokens[wi].t });
        }
      }
      E.tokens.push({ t: E.lines % 4 === 0 ? '¶' : '', k: E.lines % 4 === 0 ? 'n' : 'l', by: pid, n: n });
    } else {
      res.added = append(E, list, pid, n, auto);
    }
    /* secret words and the keyword: used in this turn? */
    var mine = E.secrets[pid] || [], ws = res.added.map(function (i) { return E.tokens[i]; }).filter(function (t) { return t.k === 'w'; });
    var wtext = ws.map(function (t) { return t.t; });
    for (var i = 0; i < mine.length && !auto; i++) {
      if (mine[i].used >= 0) { continue; }
      if (S.usesWord(wtext, mine[i].w)) {
        mine[i].used = n;
        var hit = null;
        for (var x = 0; x < ws.length && !hit; x++) { if (S.sameWord(ws[x].t, String(mine[i].w).split(/[\s-]+/)[0])) { hit = ws[x]; } }
        if (hit) { hit.sec = 1; mine[i].tok = E.tokens.indexOf(hit); }
        E.scores[pid] = (E.scores[pid] || 0) + 1;
        res.used.push(mine[i].w);
      }
    }
    E.turns.push({ n: n, by: pid, a: !!auto, from: res.added.length ? res.added[0] : E.tokens.length, to: E.tokens.length });
    E.turn++;
    E.pos = (E.pos + 1) % E.order.length;
    if (E.turn >= E.total) { E.over = true; E.result = 'done'; }
    res.last = E.over;
    return res;
  };
  /* the host ends the story early: the next turn is the last one (or it ends at once when asked) */
  S.finishSoon = function (E, now) {
    if (E.over) { return; }
    if (now) { E.over = true; E.result = 'stopped'; return; }
    E.total = Math.min(E.total, E.turn + 1);
  };
  /* a player left: out of the turn order (their words stay in the story) */
  S.remove = function (E, pid) {
    var i = E.order.indexOf(pid), len = E.order.length;
    if (i < 0) { return; }
    var cur = E.pos % len, left = E.total - E.turn, theirs = 0, k;
    for (k = 0; k < left; k++) { if ((cur + k) % len === i) { theirs++; } }
    E.order.splice(i, 1);
    var j = E.seats.indexOf(pid);
    if (j >= 0) { E.seats.splice(j, 1); }
    if (!E.order.length) { E.over = true; E.result = 'left'; return; }
    if (i < cur) { cur--; }
    E.pos = cur % E.order.length;            /* the same player keeps the turn; if it was theirs, the next one */
    E.total = E.turn + Math.max(0, left - theirs);
    if (E.turn >= E.total && !E.over) { E.over = true; E.result = 'done'; }
  };

  /* ------------------------------------------------------------ the end
     Used secret words in the order of the story: [{pid, w, n, tok}] */
  S.usedSecrets = function (E) {
    var out = [];
    Object.keys(E.secrets).forEach(function (p) { E.secrets[p].forEach(function (s) { if (s.used >= 0) { out.push({ pid: p, w: s.w, n: s.used, tok: s.tok === undefined ? -1 : s.tok }); } }); });
    out.sort(function (a, b) { return a.n - b.n; });
    return out;
  };
  /* votes {voter: choice} -> {counts, top: [choices with the most votes], n} */
  S.tally = function (votes) {
    var c = {}, best = 0, top = [], n = 0;
    Object.keys(votes || {}).forEach(function (v) { var x = votes[v]; if (x === null || x === undefined || x === '') { return; } n++; c[x] = (c[x] || 0) + 1; });
    Object.keys(c).forEach(function (x) { if (c[x] > best) { best = c[x]; top = [x]; } else if (c[x] === best) { top.push(x); } });
    return { counts: c, top: top, best: best, n: n };
  };
  /* the guess about one secret word: guesses {voter: pid}. Right guesses +1 each; the author +1 when at most half of
     the voters found them. Returns {right: [voters], sneaky: bool} and adds the points. */
  S.scoreGuess = function (E, item, guesses) {
    var right = [], voters = Object.keys(guesses || {}).filter(function (v) { return v !== item.pid; });
    voters.forEach(function (v) { if (guesses[v] === item.pid) { right.push(v); E.scores[v] = (E.scores[v] || 0) + 1; } });
    var sneaky = right.length <= Math.floor(voters.length / 2);
    if (sneaky) { E.scores[item.pid] = (E.scores[item.pid] || 0) + 1; }
    return { right: right, sneaky: sneaky, voters: voters.length };
  };
  /* was the keyword natural? votes {voter: 'yes'|'no'} from the others: yes from at least half -> +2 */
  S.scoreNatural = function (E, item, votes) {
    var yes = 0, n = 0;
    Object.keys(votes || {}).forEach(function (v) { if (v === item.pid) { return; } n++; if (votes[v] === 'yes') { yes++; } });
    var ok = n > 0 && yes >= Math.ceil(n / 2);
    if (ok) { E.scores[item.pid] = (E.scores[item.pid] || 0) + 2; }
    return { ok: ok, yes: yes, n: n };
  };
  /* candidates for «the best word»: up to `max` words of the players (not the opening, not the timer's), a few of
     each author, longer and rarer words first. [{i: token index, w, by}] */
  var STOP = {};
  ('который которая которое которые которого которой очень однажды потом вдруг тогда когда чтобы только теперь снова совсем всегда никогда почему сказал ' +
   'сказала было были была будет этот эта это этого того тоже также потому если даже еще уже просто где куда здесь там вот себя свой своей ' +
   'which would could should there their about again suddenly then very really after before because while where when what with from that this ' +
   'these those into onto said were have been will just also only even still them they your').split(' ').forEach(function (w) { STOP[w] = 1; });
  S.isStop = function (w) { return !!STOP[S.fold(w)]; };
  S.bestCandidates = function (E, max) {
    var byAuthor = {}, seen = {}, order = [];
    E.tokens.forEach(function (t, i) {
      if (t.k !== 'w' || !t.by || t.a || t.t.length < 3 || STOP[S.fold(t.t)]) { return; }
      var k = S.key(t.t);
      if (seen[k]) { seen[k].n++; return; }
      var c = { i: i, w: t.t, by: t.by, n: 1, k: k };
      seen[k] = c;
      if (!byAuthor[t.by]) { byAuthor[t.by] = []; order.push(t.by); }
      byAuthor[t.by].push(c);
    });
    order.forEach(function (p) { byAuthor[p].sort(function (a, b) { return (b.w.length - b.n * 2) - (a.w.length - a.n * 2) || a.i - b.i; }); });
    var out = [], r = 0, more = true;
    while (out.length < (max || 8) && more) {
      more = false;
      for (var j = 0; j < order.length && out.length < (max || 8); j++) { var l = byAuthor[order[j]]; if (l[r]) { out.push({ i: l[r].i, w: l[r].w, by: l[r].by }); more = true; } }
      r++;
    }
    out.sort(function (a, b) { return a.i - b.i; });
    return out;
  };
  /* a title when nobody wrote one: the most frequent long word of the players (with capitals), else the genre */
  S.autoTitle = function (E) {
    var c = {}, best = null;
    E.tokens.forEach(function (t) {
      if (t.k !== 'w' || t.t.length < 5 || !t.by) { return; }
      var k = S.key(t.t);
      c[k] = c[k] || { n: 0, w: t.t, at: t };
      c[k].n++;
      if (!best || c[k].n > best.n || (c[k].n === best.n && t.t.length > best.w.length)) { best = c[k]; }
    });
    var g = S.GENRES[E.opts.lang][E.genre];
    if (!best) { return g ? g.name : ''; }
    var w = best.w.charAt(0).toUpperCase() + best.w.slice(1).toLowerCase();
    return w;
  };
  S.standings = function (E) {
    var list = E.seats.map(function (p) { return { p: p, score: E.scores[p] || 0, words: 0 }; });
    E.tokens.forEach(function (t) { if (t.k === 'w' && t.by && !t.a) { for (var i = 0; i < list.length; i++) { if (list[i].p === t.by) { list[i].words++; } } } });
    list.sort(function (a, b) { return b.score - a.score || b.words - a.words || E.seats.indexOf(a.p) - E.seats.indexOf(b.p); });
    for (var i = 0; i < list.length; i++) { list[i].place = i && list[i].score === list[i - 1].score ? list[i - 1].place : i + 1; }
    return list;
  };
  S.scored = function (E) { return E.opts.mode === 'secret' || E.opts.mode === 'rhyme' || !!E.opts.keyword; };
  S.winners = function (E) { var s = S.standings(E); return S.scored(E) && s.length && s[0].score > 0 ? s.filter(function (x) { return x.place === 1; }).map(function (x) { return x.p; }) : []; };
  /* paragraphs of pieces [text with its leading space, author index or -1] for the story page (format «story 1») */
  S.pieces = function (E, authorIndex) {
    var paras = [[]], tk = E.tokens;
    for (var i = 0; i < tk.length; i++) {
      var t = tk[i];
      if (t.k === 'n') { if (paras[paras.length - 1].length) { paras.push([]); } continue; }
      if (t.k === 'l') { var cur = paras[paras.length - 1]; if (cur.length) { cur[cur.length - 1][0] += '\n'; } continue; }
      var sp = i > 0 && paras[paras.length - 1].length ? S.space(tk[i - 1], t) : '', a = t.by ? authorIndex(t.by) : -1;
      var last = paras[paras.length - 1][paras[paras.length - 1].length - 1];
      /* merge with the piece before when it is the same author and punctuation (fewer pieces, same look) */
      if (last && last[1] === a && t.k === 'p') { last[0] += sp + t.t; } else { paras[paras.length - 1].push([sp + t.t, a]); }
    }
    if (!paras[paras.length - 1].length) { paras.pop(); }
    return paras;
  };
  S.words = function (E) { var n = 0; E.tokens.forEach(function (t) { if (t.k === 'w') { n++; } }); return n; };

  /* --------------------------------------------------------------- words */
  S.plural = function (n, one, few, many) {
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) { return many; }
    if (b === 1) { return one; }
    if (b >= 2 && b <= 4) { return few; }
    return many;
  };
  S.clone = clone;

  if (typeof module !== 'undefined' && module.exports) { module.exports = S; }
  root.OneWord = S;
})(typeof window !== 'undefined' ? window : this);
