/* «Кодовые имена» — pure logic: settings, season, word sets, dealing a board, clue checks, the turn rules, paging.
   No DOM here; tests/test_engine.js runs this file in Node. */
var CN = (function () {
  'use strict';
  var S = {};
  S.GAME = 'codenames';
  S.PACK = 'codenames_words';
  S.FEST_SET = 'newyear';
  S.MIN_TEAM = 2;                /* a captain + at least one guesser */
  S.MAX_PLAYERS = 24;
  S.TARGETS = [1, 2, 3];         /* match to N won rounds */
  S.TIMERS = [0, 60, 90, 120, 180];
  S.TEAMS = ['r', 'b'];
  S.TEAM = {
    r: { name: TV.L('Красные', 'Red'), of: TV.L('красных', 'Red'), to: TV.L('красным', 'Red'), ins: TV.L('красными', 'Red'), short: TV.L('КР', 'RED'), color: 'red' },
    b: { name: TV.L('Синие', 'Blue'), of: TV.L('синих', 'Blue'), to: TV.L('синим', 'Blue'), ins: TV.L('синими', 'Blue'), short: TV.L('СИН', 'BLUE'), color: 'blue' }
  };
  S.other = function (t) { return t === 'r' ? 'b' : 'r'; };

  /* ------------------------------------------------------------- settings */
  S.DEFAULTS = { set: 'classic', target: 2, timer: 0, confirm: true, rotate: true, fest: 'auto', snow: true, festMix: true };
  S.cfg = null;
  S.store = null;               /* {get, set} — TV.store on the TV, a stub in tests */
  S.loadCfg = function () {
    var c = (S.store && S.store.get('cfg', null)) || {}, k;
    S.cfg = {};
    for (k in S.DEFAULTS) { if (S.DEFAULTS.hasOwnProperty(k)) { S.cfg[k] = c.hasOwnProperty(k) ? c[k] : S.DEFAULTS[k]; } }
    if (S.TARGETS.indexOf(S.cfg.target) < 0) { S.cfg.target = 2; }
    if (S.TIMERS.indexOf(S.cfg.timer) < 0) { S.cfg.timer = 0; }
    if (S.cfg.set !== 'kids') { S.cfg.set = 'classic'; }
    if (['auto', 'on', 'off'].indexOf(S.cfg.fest) < 0) { S.cfg.fest = 'auto'; }
  };
  S.saveCfg = function () { if (S.store) { S.store.set('cfg', S.cfg); } };
  S.cycle = function (list, value) { var i = list.indexOf(value); return list[(i + 1) % list.length]; };

  /* ---------------------------------------------------------------- season */
  /* test hook: window.CN_TODAY = '2026-12-24' (the tests also pin the page clock) */
  S.today = function () {
    var t = typeof window !== 'undefined' ? window.CN_TODAY : null;
    if (t) { var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(t); if (m) { return new Date(+m[1], +m[2] - 1, +m[3], 12); } }
    return new Date();
  };
  S.inSeason = function (d) {
    d = d || S.today();
    var m = d.getMonth(), day = d.getDate();
    return (m === 11 && day >= 1) || (m === 0 && day <= 15);
  };
  S.festVisible = function () {
    var f = S.cfg ? S.cfg.fest : 'auto';
    return f === 'on' || (f !== 'off' && S.inSeason());
  };

  /* ------------------------------------------------------------------ data */
  S.data = null;
  S.source = 'bundled';
  S.okData = function (d) {
    if (!d || d.version !== 1 || !(d.sets instanceof Array) || !d.words) { return false; }
    var need = ['classic', 'kids'], i;
    for (i = 0; i < need.length; i++) {
      if (!(d.words[need[i]] instanceof Array) || d.words[need[i]].length < 60) { return false; }
    }
    return true;
  };
  /* the language of the TV (tests in Node have no TV: Russian unless TV.lang says otherwise) */
  S.en = function () { return typeof TV !== 'undefined' && TV.lang === 'en'; };
  /* the word lists of the current language: the pack's "en" part in English (null if it has none) */
  S.forLang = function (d) {
    if (!S.en()) { return d; }
    return d && d.en && d.en.words ? { version: d.version, sets: d.en.sets, words: d.en.words } : null;
  };
  S.setData = function (d, source) { S.data = d; S.source = source; };
  S.set = function (id) {
    for (var i = 0; i < S.data.sets.length; i++) { if (S.data.sets[i].id === id) { return S.data.sets[i]; } }
    return null;
  };
  S.words = function (id) { return (S.data.words[id] || []).slice(); };
  S.hasFest = function () { return S.words(S.FEST_SET).length >= 40; };
  /* the variant of a game: 'classic' | 'kids' | 'fest' */
  S.variantName = function (v) { return v === 'fest' ? TV.L('Новогодние', 'Christmas') : (v === 'kids' ? TV.L('Детский', 'Kids') : TV.L('Классика', 'Classic')); };
  S.trapName = function (v) {
    var s = S.set(v === 'fest' ? S.FEST_SET : v);
    return s && s.trap ? s.trap : (v === 'classic' ? TV.L('Убийца', 'Assassin') : TV.L('Ловушка', 'Trap'));
  };

  /* ---------------------------------------------------------------- helpers */
  S.plural = function (n, one, few, many) {
    if (S.en()) { return Math.abs(n) === 1 ? one : many; }
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) { return many; }
    if (b > 1 && b < 5) { return few; }
    if (b === 1) { return one; }
    return many;
  };
  S.clock = function (ms) {
    var s = Math.max(0, Math.ceil(ms / 1000));
    var m = Math.floor(s / 60), r = s % 60;
    return m + ':' + (r < 10 ? '0' : '') + r;
  };
  S.cap = function (w) { return w ? w.charAt(0).toUpperCase() + w.slice(1) : w; };
  S.rng = function (seed) {
    var a = typeof seed === 'number' ? seed >>> 0 : 0, i;
    if (typeof seed !== 'number') { seed = String(seed); for (i = 0; i < seed.length; i++) { a = (Math.imul(a ^ seed.charCodeAt(i), 2654435761) + i) >>> 0; } }
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  S.shuffle = function (arr, r) {
    var a = arr.slice(), i, j, t;
    r = r || Math.random;
    for (i = a.length - 1; i > 0; i--) { j = Math.floor(r() * (i + 1)); t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  };

  /* ------------------------------------------------------ word comparison
     A deliberately simple Russian "same root" check: lower case, ё -> е, cut one inflection ending, then
     equal stems or one stem starting the other (4+ letters; 3-letter stems only with a typical suffix after them:
     кот -> котёнок, шар -> шарик, but лук -/-> лукавый). It is a helper, not a judge: the captain may override a
     "same root" warning; only a word that IS on the board is refused outright. */
  var ENDINGS = ['ями', 'ами', 'ого', 'его', 'ому', 'ему', 'ыми', 'ими', 'иях', 'ах', 'ях', 'ов', 'ев', 'ей', 'ий', 'ый',
                 'ой', 'ая', 'яя', 'ое', 'ее', 'ые', 'ие', 'ом', 'ем', 'ам', 'ям', 'ую', 'юю', 'а', 'я', 'о', 'е', 'ы', 'и',
                 'ь', 'й', 'у', 'ю'];
  var SUFFIXES = ['ик', 'ок', 'ек', 'ёк', 'чик', 'очк', 'ечк', 'ушк', 'юшк', 'ишк', 'енок', 'онок', 'ят', 'ат', 'ищ', 'ин',
                  'ец', 'иц', 'ничк', 'ник', 'ов', 'ев', 'ск', 'н', 'к'];
  /* English: the same idea with English endings (keys/key, waving/wave, icy/ice) and suffixes (kitten, piglet) */
  var ENDINGS_EN = ['ings', 'ing', 'ers', 'ies', 'ied', 'er', 'es', 'ed', 'ly', 's', 'y', 'e'];
  var SUFFIXES_EN = ['let', 'ling', 'ten', 'ish', 'ful', 'ness', 'er', 'y', 'ie', 'ies', 'man', 'men'];
  S.norm = function (w) { return String(w || '').toLowerCase().replace(/ё/g, 'е').replace(/^\s+|\s+$/g, ''); };
  S.stem = function (w) {
    w = S.norm(w);
    var list = S.en() ? ENDINGS_EN : ENDINGS, min = S.en() ? 2 : 3;
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (w.length - e.length >= min && w.slice(-e.length) === e) { return w.slice(0, -e.length); }
    }
    return w;
  };
  function sameRootOne(a, b) {
    var sa = S.stem(a), sb = S.stem(b);
    if (sa === sb) { return true; }
    var short = sa.length <= sb.length ? sa : sb, long = short === sa ? S.norm(b) : S.norm(a);
    if (long.indexOf(short) !== 0) { return false; }
    if (short.length >= 4) { return true; }
    var rest = S.stem(long).slice(short.length), suf = S.en() ? SUFFIXES_EN : SUFFIXES;
    for (var i = 0; i < suf.length; i++) {
      var s = S.norm(suf[i]);
      if (rest === s || (rest.indexOf(s) === 0 && rest.length - s.length <= 2)) { return true; }
    }
    return false;
  }
  /* card texts may be two words («Дед Мороз»): any pair of parts counts */
  S.sameRoot = function (a, b) {
    var pa = S.norm(a).split(/[\s-]+/), pb = S.norm(b).split(/[\s-]+/), i, j;
    for (i = 0; i < pa.length; i++) {
      for (j = 0; j < pb.length; j++) { if (pa[i] && pb[j] && sameRootOne(pa[i], pb[j])) { return true; } }
    }
    return false;
  };

  /* checkClue('волна 2', ['ключ', ...visible board words]) ->
       {ok: true, word: 'волна', num: 2|null|-1}
       {ok: false, code: 'empty'|'many'|'chars'|'board'|'root', word, match, canOverride} */
  S.checkClue = function (text, board) {
    var t = String(text || '').replace(/\s+/g, ' ').replace(/^ | $/g, ''), num = null, m, i;
    m = /^(.*?)[\s,.:;·]+(\d{1,2}|∞)$/.exec(t);
    if (m) { t = m[1]; num = m[2] === '∞' || m[2] === '0' ? -1 : Math.min(9, parseInt(m[2], 10)); }
    t = t.replace(/[«»"'!?.,:;]+/g, '').replace(/^\s+|\s+$/g, '');
    if (!t) { return { ok: false, code: 'empty', word: '', canOverride: false }; }
    if (/\s/.test(t)) { return { ok: false, code: 'many', word: t, canOverride: false }; }
    if (!/^[A-Za-zА-Яа-яЁё]+(-[A-Za-zА-Яа-яЁё]+)*$/.test(t)) { return { ok: false, code: 'chars', word: t, canOverride: false }; }
    var w = t.toLowerCase(), nw = S.norm(w);
    for (i = 0; i < board.length; i++) {
      if (S.norm(board[i]) === nw) { return { ok: false, code: 'board', word: w, match: board[i], canOverride: false }; }
    }
    for (i = 0; i < board.length; i++) {
      var parts = S.norm(board[i]).split(/[\s-]+/), j;
      for (j = 0; j < parts.length; j++) {
        if (parts.length === 1 && S.stem(parts[j]).length >= (S.en() ? 3 : 4) && S.stem(parts[j]) === S.stem(nw)) {
          return { ok: false, code: 'form', word: w, match: board[i], canOverride: false };
        }
      }
      for (j = 0; j < parts.length; j++) {
        if (parts[j].length >= 4 && nw.indexOf(parts[j]) >= 0 && nw !== parts[j]) {
          return { ok: false, code: 'root', word: w, match: board[i], canOverride: true };
        }
      }
      if (S.sameRoot(w, board[i])) { return { ok: false, code: 'root', word: w, match: board[i], canOverride: true }; }
    }
    return { ok: true, word: w, num: num };
  };
  S.clueError = function (res) {
    switch (res.code) {
      case 'empty': return TV.L('Напиши одно слово', 'Type one word');
      case 'many': return TV.L('Подсказка — одно слово, без пробелов', 'The clue is one word, no spaces');
      case 'chars': return TV.L('Только буквы: одно слово без цифр и знаков', 'Letters only: one word, no digits or symbols');
      case 'board': return TV.L('«', '“') + S.cap(res.match) + TV.L('» лежит на поле — так нельзя', '” is on the board — not allowed');
      case 'form': return TV.L('Это форма слова «', 'That is a form of “') + S.cap(res.match) + TV.L('» с поля', '” on the board');
      case 'root': return TV.L('Похоже на «', 'Looks like “') + S.cap(res.match) + TV.L('» с поля', '” on the board');
      default: return TV.L('Не получилось', 'That did not work');
    }
  };
  S.numText = function (n) { return n === -1 ? '∞' : String(n); };

  /* -------------------------------------------------------------- the deal
     25 words without same-root pairs, preferring words not played recently (the oldest-played first when the
     fresh ones run out). Key: the first team 9, the other 8, 7 neutral, 1 trap. */
  S.pickWords = function (pool, n, recent, r, taken) {
    var seen = {}, fresh = [], old = [], out = taken ? taken.slice() : [], i;
    var age = {};
    for (i = 0; i < (recent || []).length; i++) { if (age[S.norm(recent[i])] === undefined) { age[S.norm(recent[i])] = i; } }
    pool = S.shuffle(pool, r);
    for (i = 0; i < pool.length; i++) {
      var k = S.norm(pool[i]);
      if (seen[k]) { continue; }
      seen[k] = 1;
      if (age[k] === undefined) { fresh.push(pool[i]); } else { old.push(pool[i]); }
    }
    old.sort(function (a, b) { return age[S.norm(b)] - age[S.norm(a)]; });   /* played longest ago first */
    var all = fresh.concat(old), added = 0;
    for (i = 0; i < all.length && added < n; i++) {
      var ok = true, j;
      for (j = 0; j < out.length; j++) { if (S.sameRoot(all[i], out[j])) { ok = false; break; } }
      if (ok) { out.push(all[i]); added++; }
    }
    return out;
  };
  /* opts: {variant, recent: [words], first: 'r'|'b', seed, festMix} -> {words, key, first} */
  S.deal = function (opts) {
    var r = S.rng(opts.seed !== undefined ? opts.seed : Math.floor(Math.random() * 1e9));
    var v = opts.variant, words;
    if (v === 'fest') {
      var fest = S.words(S.FEST_SET);
      words = opts.festMix === false ? S.pickWords(fest, 25, opts.recent, r)
                                     : S.pickWords(S.words('classic'), 9, opts.recent, r, S.pickWords(fest, 16, opts.recent, r));
      if (words.length < 25) { words = S.pickWords(S.words('classic'), 25 - words.length, opts.recent, r, words); }
    } else {
      words = S.pickWords(S.words(v === 'kids' ? 'kids' : 'classic'), 25, opts.recent, r);
    }
    words = S.shuffle(words, r);
    var first = opts.first || (r() < 0.5 ? 'r' : 'b'), second = S.other(first), key = [], i;
    for (i = 0; i < 9; i++) { key.push(first); }
    for (i = 0; i < 8; i++) { key.push(second); }
    for (i = 0; i < 7; i++) { key.push('n'); }
    key.push('a');
    key = S.shuffle(key, r);
    return { words: words, key: key, first: first, variant: v };
  };

  /* ------------------------------------------------------------ the rules */
  S.newRound = function (n, deal, caps, timer) {
    var open = [], i;
    for (i = 0; i < 25; i++) { open.push(false); }
    return { n: n, words: deal.words, key: deal.key, open: open, first: deal.first, turn: deal.first, phase: 'clue',
             clue: null, left: 0, made: 0, turns: [], winner: null, how: null, caps: caps, timer: timer || 0,
             endsAt: 0, pending: null, variant: deal.variant || 'classic' };
  };
  S.remaining = function (R, team) {
    var n = 0;
    for (var i = 0; i < 25; i++) { if (R.key[i] === team && !R.open[i]) { n++; } }
    return n;
  };
  S.visibleWords = function (R) {
    var out = [];
    for (var i = 0; i < 25; i++) { if (!R.open[i]) { out.push(R.words[i]); } }
    return out;
  };
  /* num: 1..9, or -1 = no limit (∞) */
  S.setClue = function (R, word, num, by, spoken, now) {
    R.clue = { word: word, num: num, by: by || null, spoken: !!spoken };
    R.phase = 'guess';
    R.left = num === -1 ? -1 : num + 1;
    R.made = 0;
    R.pending = null;
    R.turns.push({ team: R.turn, word: word, num: num, by: by || null, picks: [] });
    R.endsAt = R.timer ? (now || Date.now()) + R.timer * 1000 : 0;
  };
  S.endTurn = function (R) {
    if (R.phase === 'over') { return; }
    R.turn = S.other(R.turn);
    R.phase = 'clue';
    R.clue = null;
    R.left = 0;
    R.made = 0;
    R.pending = null;
    R.endsAt = 0;
  };
  /* -> null (not allowed) | {idx, color, own, endTurn, winner, how} ; changes R */
  S.pick = function (R, idx, by) {
    if (R.phase !== 'guess' || idx < 0 || idx > 24 || R.open[idx]) { return null; }
    var team = R.turn, color = R.key[idx], res = { idx: idx, color: color, own: color === team, endTurn: false, winner: null, how: null, by: by || null };
    R.open[idx] = true;
    R.made++;
    R.pending = null;
    var t = R.turns[R.turns.length - 1];
    if (t) { t.picks.push(idx); }
    if (color === 'a') {
      res.winner = S.other(team); res.how = 'trap';
    } else if (color !== 'n' && S.remaining(R, color) === 0) {
      res.winner = color; res.how = color === team ? 'all' : 'gift';
    } else if (color === team) {
      if (R.left > 0) { R.left--; }
      if (R.left === 0) { res.endTurn = true; }
    } else {
      res.endTurn = true;
    }
    if (res.winner) { R.winner = res.winner; R.how = res.how; R.phase = 'over'; R.endsAt = 0; }
    else if (res.endTurn) { S.endTurn(R); }
    return res;
  };
  S.howText = function (R) {
    var w = S.TEAM[R.winner], l = S.TEAM[S.other(R.winner)];
    if (R.how === 'trap') { return l.name + TV.L(' открыли карту «', ' opened the “') + S.trapName(R.variant) + TV.L('»', '” card'); }
    if (R.how === 'gift') { return l.name + TV.L(' по ошибке открыли последнего агента ', ' accidentally opened the last agent of ') + w.of; }
    if (R.how === 'all') { return w.name + TV.L(' нашли всех своих агентов', ' found all their agents'); }
    return '';
  };
  /* the turn that found the most own words — "лучшая подсказка" on the result screen */
  S.bestClue = function (R) {
    var best = null, i, j;
    for (i = 0; i < R.turns.length; i++) {
      var t = R.turns[i], own = 0;
      for (j = 0; j < t.picks.length; j++) { if (R.key[t.picks[j]] === t.team) { own++; } }
      if (own >= 2 && (!best || own > best.own)) { best = { team: t.team, word: t.word, num: t.num, by: t.by, own: own }; }
    }
    return best;
  };

  /* ---------------------------------------------------------------- teams */
  S.randomTeams = function (ids, r) {
    var list = S.shuffle(ids, r || Math.random), out = { r: [], b: [] }, i;
    var firstTeam = (r || Math.random)() < 0.5 ? 'r' : 'b';
    for (i = 0; i < list.length; i++) { out[i % 2 === 0 ? firstTeam : S.other(firstTeam)].push(list[i]); }
    return out;
  };

  /* ------------------------------------------------------------- paging
     Phone choice views show at most 8 buttons: the words, «Ещё ▶» when they do not fit on one page, and `extras`
     other buttons (e.g. «Закончить ход»). -> {items, page, pages} */
  S.page = function (items, page, extras) {
    var fit = 8 - extras, per, pages;
    if (items.length <= fit) { return { items: items.slice(), page: 0, pages: 1 }; }
    per = fit - 1;
    pages = Math.ceil(items.length / per);
    page = ((page % pages) + pages) % pages;
    return { items: items.slice(page * per, page * per + per), page: page, pages: pages };
  };

  return S;
})();
if (typeof module !== 'undefined') { module.exports = CN; }
