/* «Шляпа» — game rules without any DOM. Global: Hat.
 * A game is one plain JSON object (the "state"), so it can be saved to TV.store after every turn.
 * ES5 only. Also loadable in Node for tests (module.exports). */
var Hat = (function () {
  'use strict';

  var ROUNDS = [
    { id: 'say', title: 'Объясни словами', hint: 'Объясни словами',
      rule: 'Объясняй как угодно, но без однокоренных слов, переводов и «начинается на букву…».' },
    { id: 'show', title: 'Покажи жестами', hint: 'Покажи без слов',
      rule: 'Ни звука! Только жесты и мимика. Показывать на предметы вокруг нельзя.' },
    { id: 'one', title: 'Одно слово', hint: 'Скажи одно слово',
      rule: 'Можно произнести только одно слово — и никаких жестов. Слова уже знакомы, вспоминайте!' }
  ];

  var VARIANTS = {
    hat: { id: 'hat', title: 'Шляпа', sub: 'Три раунда с одними и теми же словами: словами, жестами, одним словом',
      lengthLabel: 'Слов в шляпе', lengthKey: 'hatSize', lengths: [20, 30, 40, 60], lengthUnit: '' },
    croc: { id: 'croc', title: 'Крокодил', sub: 'Только жесты и мимика, ни единого звука',
      lengthLabel: 'Кругов', lengthKey: 'laps', lengths: [2, 3, 4, 6], lengthUnit: '' },
    alias: { id: 'alias', title: 'Алиас', sub: 'Объясняй словами — кто первым наберёт нужный счёт',
      lengthLabel: 'Играем до', lengthKey: 'target', lengths: [20, 30, 40, 60], lengthUnit: ' очков' }
  };

  var TURN_SECONDS = [30, 45, 60, 90];

  var TEAM_NAMES = [
    'Коты', 'Ёжики', 'Пельмени', 'Совы', 'Огурцы', 'Барсуки', 'Знатоки', 'Бублики',
    'Пингвины', 'Кактусы', 'Ракеты', 'Самовары', 'Мандарины', 'Еноты', 'Валенки', 'Чемпионы',
    'Диванные эксперты', 'Умники', 'Вареники', 'Капибары'
  ];

  /* ---- the New Year season: 1 December - 15 January by the TV clock ---- */
  var NEWYEAR = {
    setId: 'newyear',
    titles: { hat: 'Новогодняя шляпа', croc: 'Новогодний крокодил', alias: 'Новогодний алиас' },
    names: ['Снеговики', 'Олени', 'Эльфы', 'Снегурочки', 'Мандарины', 'Пингвины', 'Снежинки', 'Варежки',
      'Сосульки', 'Пряники', 'Хлопушки', 'Валенки']
  };
  function inSeason(d) {
    var m = d.getMonth(), day = d.getDate();
    return m === 11 || (m === 0 && day <= 15);
  }
  /* the name picker of the festive mode: festive names first, then ordinary ones, 20 in all */
  function festiveNames() {
    var out = NEWYEAR.names.slice(), have = {}, i;
    for (i = 0; i < out.length; i++) { have['$' + out[i]] = 1; }
    for (i = 0; i < TEAM_NAMES.length && out.length < TEAM_NAMES.length; i++) {
      if (!have['$' + TEAM_NAMES[i]]) { out.push(TEAM_NAMES[i]); }
    }
    return out;
  }

  /* names of the phone palette (party hub) + the same hex for the TV */
  var TEAM_COLORS = [
    { name: 'blue', hex: '#4c93ff', ink: '#04142e' },
    { name: 'orange', hex: '#ff8a2a', ink: '#2b1200' },
    { name: 'green', hex: '#2fcf7a', ink: '#00210f' },
    { name: 'purple', hex: '#a586ff', ink: '#140a36' }
  ];

  /* ------------------------------------------------------------ random */
  function imul(a, b) {
    var ah = (a >>> 16) & 0xffff, al = a & 0xffff, bh = (b >>> 16) & 0xffff, bl = b & 0xffff;
    return ((al * bl) + (((ah * bl + al * bh) << 16) >>> 0)) | 0;
  }

  function seedFrom(seed) {
    if (typeof seed === 'number') { return seed | 0; }
    var s = String(seed), h = 2166136261;
    for (var i = 0; i < s.length; i++) { h = imul(h ^ s.charCodeAt(i), 16777619); }
    return h | 0;
  }

  /* mulberry32 whose whole state is one integer kept in the game state (st.rs) */
  function rnd(st) {
    st.rs = (st.rs + 0x6D2B79F5) | 0;
    var t = st.rs;
    t = imul(t ^ (t >>> 15), t | 1);
    t ^= t + imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function shuffle(st, list) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rnd(st) * (i + 1));
      var x = a[i]; a[i] = a[j]; a[j] = x;
    }
    return a;
  }

  /* ------------------------------------------------------------- words */
  function findSet(sets, id) {
    for (var i = 0; i < sets.length; i++) { if (sets[i].id === id) { return sets[i]; } }
    return null;
  }

  function uniq(list) {
    var seen = {}, out = [];
    for (var i = 0; i < list.length; i++) {
      var k = '$' + list[i];
      if (!seen[k]) { seen[k] = 1; out.push(list[i]); }
    }
    return out;
  }

  /* the words a "word source" id stands for */
  function wordsOf(sets, setId) {
    var s = findSet(sets, setId), out = [];
    if (s) { return uniq(s.words); }
    /* 'mix' and 'daily': everyday words of the two lighter levels */
    var e = findSet(sets, 'easy'), m = findSet(sets, 'medium');
    if (e) { out = out.concat(e.words); }
    if (m) { out = out.concat(m.words); }
    return uniq(out);
  }

  function capital(w) { return w ? w.charAt(0).toUpperCase() + w.slice(1) : w; }

  /* ---------------------------------------------------------- new game */
  /* cfg: {variant, teams:[{name, color}], turnSec, hatSize, laps, target, setId, skipPenalty, errPenalty}
     sets: word sets; recent: words seen in recent games (avoided when possible); seed: number|string */
  function newGame(cfg, sets, recent, seed) {
    var st = {
      v: 1,
      cfg: JSON.parse(JSON.stringify(cfg)),
      seed: seed,
      rs: seedFrom(seed),
      round: 0,            /* hat: 0..2 */
      turnNo: 0,
      teamIdx: 0,
      scores: [],
      roundScores: [[], [], []],
      lastExp: [],         /* per team: id of the last explaining phone */
      history: [],
      hat: [], out: [], all: [], pool: [],
      over: false, overtime: false,
      intro: true,         /* show the round intro before the next turn */
      startedAt: 0
    };
    var n = cfg.teams.length, i;
    for (i = 0; i < n; i++) {
      st.scores.push(0);
      st.lastExp.push(null);
      st.roundScores[0].push(0); st.roundScores[1].push(0); st.roundScores[2].push(0);
    }

    var daily = cfg.setId === 'daily';
    var base = wordsOf(sets, cfg.setId);
    var seen = {};
    if (!daily && recent) { for (i = 0; i < recent.length; i++) { seen['$' + recent[i]] = 1; } }
    var fresh = [], stale = [];
    for (i = 0; i < base.length; i++) { (seen['$' + base[i]] ? stale : fresh).push(base[i]); }
    /* words not seen recently first; recently seen ones only when the set runs short */
    var order = shuffle(st, fresh).concat(shuffle(st, stale));

    if (cfg.variant === 'hat') {
      st.all = order.slice(0, cfg.hatSize);
      st.hat = shuffle(st, st.all);
    } else {
      /* an endless game must never run dry: after the chosen set come the level sets, lighter first */
      var have = {};
      for (i = 0; i < order.length; i++) { have['$' + order[i]] = 1; }
      var levels = ['easy', 'medium', 'hard'];
      for (var l = 0; l < levels.length; l++) {
        var s = findSet(sets, levels[l]);
        if (!s) { continue; }
        var extra = [];
        for (i = 0; i < s.words.length; i++) {
          if (!have['$' + s.words[i]]) { have['$' + s.words[i]] = 1; extra.push(s.words[i]); }
        }
        order = order.concat(shuffle(st, extra));
      }
      st.pool = order;
    }
    return st;
  }

  /* ------------------------------------------------------------- turns */
  function source(st) { return st.cfg.variant === 'hat' ? st.hat : st.pool; }

  function beginTurn(st, explainer) {
    return { team: st.teamIdx, round: st.round, turnNo: st.turnNo, explainer: explainer || null, words: [], cur: null, curAt: 0 };
  }

  /* next word for the turn, or null when nothing is left (hat empty / only skipped words remain) */
  function draw(st, turn, now) {
    var src = source(st), used = {}, i;
    for (i = 0; i < turn.words.length; i++) { used['$' + turn.words[i].w] = 1; }
    for (i = 0; i < src.length; i++) {
      if (!used['$' + src[i]]) { turn.cur = src[i]; turn.curAt = now || 0; return src[i]; }
    }
    turn.cur = null;
    return null;
  }

  /* res: 'ok' | 'skip' | 'err' | 'late' (time ran out on this word: it goes back, no points) */
  function mark(turn, res, now) {
    if (!turn.cur) { return false; }
    turn.words.push({ w: turn.cur, res: res, ms: Math.max(0, (now || 0) - turn.curAt) });
    turn.cur = null;
    return true;
  }

  function tally(st, turn) {
    var t = { ok: 0, skip: 0, err: 0, late: 0, delta: 0 };
    for (var i = 0; i < turn.words.length; i++) { t[turn.words[i].res]++; }
    t.delta = t.ok - t.skip * (st.cfg.skipPenalty || 0) - t.err * (st.cfg.errPenalty || 0);
    return t;
  }

  function without(list, w) {
    var out = [];
    for (var i = 0; i < list.length; i++) { if (list[i] !== w) { out.push(list[i]); } }
    return out;
  }

  /* apply a finished (and possibly corrected) turn and move the game on */
  function commit(st, turn) {
    var t = tally(st, turn), n = st.cfg.teams.length, i, w;
    st.scores[turn.team] += t.delta;
    if (st.cfg.variant === 'hat') { st.roundScores[turn.round][turn.team] += t.delta; }
    for (i = 0; i < turn.words.length; i++) {
      w = turn.words[i];
      if (st.cfg.variant === 'hat') {
        if (w.res === 'ok') { st.hat = without(st.hat, w.w); }
        else if (w.res === 'err') { st.hat = without(st.hat, w.w); st.out.push(w.w); }
        /* skip / late: the word stays in the hat */
      } else {
        st.pool = without(st.pool, w.w);
        if (w.res === 'late') {            /* back into the pile, a little further down */
          var at = Math.min(st.pool.length, 8 + Math.floor(rnd(st) * 24));
          st.pool.splice(at, 0, w.w);
        }
      }
    }
    st.history.push({ team: turn.team, round: turn.round, turnNo: turn.turnNo, explainer: turn.explainer,
      words: turn.words, delta: t.delta, ok: t.ok });
    if (turn.explainer && turn.explainer.id) { st.lastExp[turn.team] = turn.explainer.id; }

    st.turnNo++;
    st.teamIdx = (turn.team + 1) % n;
    st.intro = false;

    if (st.cfg.variant === 'hat') {
      if (st.hat.length === 0) {
        st.round++;
        if (st.round >= ROUNDS.length) { st.round = ROUNDS.length - 1; st.over = true; }
        else { st.hat = shuffle(st, st.all); st.out = []; st.intro = true; }
      } else {
        st.hat = shuffle(st, st.hat);
      }
    } else if (st.cfg.variant === 'croc') {
      if (st.turnNo >= st.cfg.laps * n) { st.over = true; }
    } else {
      if (st.teamIdx === 0) {               /* everybody has had the same number of turns */
        var best = -1e9, leaders = 0;
        for (i = 0; i < n; i++) {
          if (st.scores[i] > best) { best = st.scores[i]; leaders = 1; }
          else if (st.scores[i] === best) { leaders++; }
        }
        if (best >= st.cfg.target) {
          if (leaders === 1) { st.over = true; } else { st.overtime = true; }
        }
      }
    }
    if (!st.over && st.cfg.variant !== 'hat' && st.pool.length === 0) { st.over = true; }
    return t;
  }

  /* --------------------------------------------------------- summaries */
  function standings(st) {
    var rows = [], i;
    for (i = 0; i < st.cfg.teams.length; i++) {
      rows.push({ team: i, name: st.cfg.teams[i].name, color: st.cfg.teams[i].color, score: st.scores[i] });
    }
    rows.sort(function (a, b) { return b.score - a.score || a.team - b.team; });
    var place = 0, prev = null;
    for (i = 0; i < rows.length; i++) {
      if (prev === null || rows[i].score !== prev) { place = i + 1; prev = rows[i].score; }
      rows[i].place = place;
    }
    return rows;
  }

  function winners(st) {
    var rows = standings(st), out = [];
    for (var i = 0; i < rows.length; i++) { if (rows[i].place === 1) { out.push(rows[i]); } }
    return out;
  }

  function summary(st) {
    var s = { guessed: 0, shown: 0, bestTurn: null, fastest: null, hardest: null, turns: st.history.length };
    for (var i = 0; i < st.history.length; i++) {
      var h = st.history[i];
      if (!s.bestTurn || h.ok > s.bestTurn.ok) { s.bestTurn = { ok: h.ok, team: h.team, explainer: h.explainer }; }
      for (var k = 0; k < h.words.length; k++) {
        var w = h.words[k];
        s.shown++;
        if (w.res !== 'ok') { continue; }
        s.guessed++;
        if (w.ms > 0 && (!s.fastest || w.ms < s.fastest.ms)) { s.fastest = { w: w.w, ms: w.ms, team: h.team }; }
        if (w.ms > 0 && (!s.hardest || w.ms > s.hardest.ms)) { s.hardest = { w: w.w, ms: w.ms, team: h.team }; }
      }
    }
    return s;
  }

  /* what is left to play, as a short human line */
  function progress(st) {
    var n = st.cfg.teams.length;
    if (st.cfg.variant === 'hat') {
      return 'Раунд ' + (st.round + 1) + ' из 3 · в шляпе ' + st.hat.length + ' ' + plural(st.hat.length, 'слово', 'слова', 'слов');
    }
    if (st.cfg.variant === 'croc') {
      return 'Круг ' + Math.min(st.cfg.laps, Math.floor(st.turnNo / n) + 1) + ' из ' + st.cfg.laps;
    }
    return st.overtime ? 'Ничья — играем ещё круг' : 'До ' + st.cfg.target + ' ' + plural(st.cfg.target, 'очка', 'очков', 'очков');
  }

  /* the explaining style of the coming turn */
  function roundInfo(st) {
    if (st.cfg.variant === 'hat') { return ROUNDS[st.round]; }
    if (st.cfg.variant === 'croc') { return ROUNDS[1]; }
    return ROUNDS[0];
  }

  function plural(n, one, few, many) {
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) { return many; }
    if (b === 1) { return one; }
    if (b >= 2 && b <= 4) { return few; }
    return many;
  }

  function signed(n) { return n > 0 ? '+' + n : (n < 0 ? '−' + Math.abs(n) : '0'); }

  return {
    ROUNDS: ROUNDS, VARIANTS: VARIANTS, TURN_SECONDS: TURN_SECONDS, TEAM_NAMES: TEAM_NAMES, TEAM_COLORS: TEAM_COLORS,
    NEWYEAR: NEWYEAR, inSeason: inSeason, festiveNames: festiveNames,
    newGame: newGame, beginTurn: beginTurn, draw: draw, mark: mark, tally: tally, commit: commit,
    standings: standings, winners: winners, summary: summary, progress: progress, roundInfo: roundInfo,
    wordsOf: wordsOf, findSet: findSet, capital: capital, plural: plural, signed: signed,
    rnd: rnd, shuffle: shuffle, seedFrom: seedFrom
  };
})();

if (typeof module !== 'undefined' && module.exports) { module.exports = Hat; }
