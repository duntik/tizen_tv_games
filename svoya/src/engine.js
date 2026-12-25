/* «Своя игра» — rules and state, no DOM. Global `Svoya`; also loads in Node (module.exports) for tests.

   Data shape, version 1 (bundled data.js, hub packs svoya_wikidata / svoya_chgk / svoya_siq — all the same):
   { version: 1, source: 'bundled'|'wikidata'|'chgk'|'siq', title: 'Наши темы',
     themes:  [ { id, title, cat, ny?: true, src?: 'attribution line',
                  qs: [ { q: 'question', a: 'answer', alt?: ['accepted', …], c?: 'comment',
                          p?: price (packages only), kind?: 'cat'|'auction'|'norisk', ct?: 'cat theme' } ] } ],
     finals:  [ { id, title, cat, ny?: true, src?, pkg?: packageId, q: { q, a, alt?, c? } } ],
     packages?: [ { id, title, author?, src?, skipped?: n,
                    rounds: [ { name, themes: [themeId, …] } ], finals: [finalId, …] } ] }
   Questions of a theme go from easy to hard. Mixed games use the first 5 (or 5 spread over a longer theme). */
(function (root) {
  'use strict';

  var S = {};
  S.VERSION = 1;
  S.COLORS = ['#ff5a5f', '#3fa2ff', '#3ccf7a', '#ffc93c', '#b57bff', '#ff9a3c', '#2fd4c9', '#ff7fbf'];
  S.COLOR_NAMES = ['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'teal', 'pink'];
  /* language of the texts the engine makes (team and round names, auction buttons): Svoya.setLang(TV.lang) */
  S.LANG = 'ru';
  S.L = function (ru, en) { return S.LANG === 'en' ? en : ru; };
  var TEAMS = { ru: ['Красные', 'Синие', 'Зелёные', 'Жёлтые', 'Фиолетовые', 'Оранжевые', 'Бирюзовые', 'Розовые'],
    en: ['Red', 'Blue', 'Green', 'Yellow', 'Purple', 'Orange', 'Teal', 'Pink'] };
  var ROUNDS = { ru: ['Первый раунд', 'Второй раунд', 'Третий раунд'], en: ['Round one', 'Round two', 'Round three'] };
  S.TEAM_NAMES = TEAMS.ru.slice();
  S.MIN_PLAYERS = 2;
  S.MAX_PLAYERS = 8;

  /* ------------------------------------------------------------ helpers */
  function shuffle(a, rng) {
    var out = a.slice(), i, j, t;
    for (i = out.length - 1; i > 0; i--) { j = Math.floor(rng() * (i + 1)); t = out[i]; out[i] = out[j]; out[j] = t; }
    return out;
  }
  function copyQ(q) {
    var o = { q: q.q, a: q.a };
    if (q.alt && q.alt.length) { o.alt = q.alt.slice(); }
    if (q.c) { o.c = q.c; }
    if (q.kind) { o.kind = q.kind; }
    if (q.ct) { o.ct = q.ct; }
    if (q.p) { o.p = q.p; }
    return o;
  }
  S.plural = function (n, one, few, many) {
    if (S.LANG === 'en') { return Math.abs(n) === 1 ? one : many; }
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) { return many; }
    if (b > 1 && b < 5) { return few; }
    if (b === 1) { return one; }
    return many;
  };
  S.fmt = function (n) {
    var s = String(Math.abs(n)), out = '';
    while (s.length > 3) { out = (S.LANG === 'en' ? ',' : '\u2009') + s.slice(-3) + out; s = s.slice(0, -3); }
    return (n < 0 ? '−' : '') + s + out;
  };

  /* New Year season: 1 December … 15 January */
  S.inSeason = function (d) {
    var m = d.getMonth(), day = d.getDate();
    return m === 11 || (m === 0 && day <= 15);
  };

  /* ------------------------------------------------------- data checks */
  function okText(s, max) { return typeof s === 'string' && s.replace(/\s/g, '').length > 0 && s.length <= max; }
  function cleanQ(q) {
    if (!q || !okText(q.q, 600) || !okText(q.a, 120)) { return null; }
    var o = copyQ(q);
    if (o.alt) {
      var alt = [];
      for (var i = 0; i < o.alt.length; i++) { if (okText(o.alt[i], 120)) { alt.push(o.alt[i]); } }
      if (alt.length) { o.alt = alt; } else { delete o.alt; }
    }
    if (o.c && !okText(o.c, 600)) { delete o.c; }
    if (o.kind && o.kind !== 'cat' && o.kind !== 'auction' && o.kind !== 'norisk') { delete o.kind; }
    if (o.p !== undefined && !(typeof o.p === 'number' && o.p > 0 && o.p < 1e7)) { delete o.p; }
    return o;
  }
  /* Takes any data set (bundled or from the hub), returns a clean copy with `key` on every theme/final;
     junk entries are dropped silently. Returns null when the data is unusable. */
  S.normalize = function (data, key) {
    if (!data || data.version !== S.VERSION || !(data.themes instanceof Array)) { return null; }
    var out = { key: key, source: data.source || key, title: data.title || key, themes: [], finals: [], packages: [], byId: {} };
    var i, j;
    for (i = 0; i < data.themes.length; i++) {
      var t = data.themes[i];
      if (!t || typeof t.id !== 'string' || !okText(t.title, 80) || !(t.qs instanceof Array)) { continue; }
      var qs = [];
      for (j = 0; j < t.qs.length && qs.length < 10; j++) { var q = cleanQ(t.qs[j]); if (q) { qs.push(q); } }
      if (!qs.length) { continue; }
      var th = { id: key + ':' + t.id, title: t.title, cat: t.cat || 'misc', qs: qs, src: t.src || '' };
      if (t.ny) { th.ny = true; }
      if (typeof t.grp === 'string') { th.grp = key + ':' + t.grp; }
      out.themes.push(th);
      out.byId[t.id] = th;
    }
    var fl = data.finals instanceof Array ? data.finals : [];
    var fById = {};
    for (i = 0; i < fl.length; i++) {
      var f = fl[i], fq = f && cleanQ(f.q);
      if (!fq || typeof f.id !== 'string' || !okText(f.title, 80)) { continue; }
      var fo = { id: key + ':' + f.id, title: f.title, cat: f.cat || 'misc', q: fq, src: f.src || '' };
      if (f.ny) { fo.ny = true; }
      if (f.pkg) { fo.pkg = f.pkg; }
      out.finals.push(fo);
      fById[f.id] = fo;
    }
    var pk = data.packages instanceof Array ? data.packages : [];
    for (i = 0; i < pk.length; i++) {
      var p = pk[i];
      if (!p || typeof p.id !== 'string' || !okText(p.title, 120) || !(p.rounds instanceof Array)) { continue; }
      var rounds = [];
      for (j = 0; j < p.rounds.length; j++) {
        var r = p.rounds[j], ths = [];
        if (!r || !(r.themes instanceof Array)) { continue; }
        for (var k = 0; k < r.themes.length; k++) { if (out.byId[r.themes[k]]) { ths.push(out.byId[r.themes[k]]); } }
        if (ths.length) { rounds.push({ name: r.name || (S.L('Раунд ', 'Round ') + (rounds.length + 1)), themes: ths }); }
      }
      var finals = [];
      var pf = p.finals instanceof Array ? p.finals : [];
      for (j = 0; j < pf.length; j++) { if (fById[pf[j]]) { finals.push(fById[pf[j]]); } }
      if (rounds.length) {
        out.packages.push({ id: key + ':' + p.id, title: p.title, author: p.author || '', src: p.src || '',
          skipped: p.skipped || 0, rounds: rounds, finals: finals });
      }
    }
    return (out.themes.length || out.packages.length) ? out : null;
  };

  /* five questions of a theme for the board: the first five, or five spread over a longer list */
  S.pickFive = function (qs, n) {
    n = n || 5;
    if (qs.length <= n) { return qs.slice(); }
    var out = [];
    for (var i = 0; i < n; i++) { out.push(qs[Math.round(i * (qs.length - 1) / (n - 1))]); }
    return out;
  };

  /* --------------------------------------------------------- game setup */
  S.LENGTHS = {
    short: { rounds: 1, themes: 5 },
    normal: { rounds: 2, themes: 6 },
    long: { rounds: 3, themes: 6 }
  };
  S.ROUND_NAMES = ROUNDS.ru.slice();
  S.setLang = function (l) {
    S.LANG = l === 'en' ? 'en' : 'ru';
    S.TEAM_NAMES = TEAMS[S.LANG].slice();
    S.ROUND_NAMES = ROUNDS[S.LANG].slice();
    return S.LANG;
  };

  S.defaultCfg = function () {
    return { length: 'normal', final: true, specials: true, buzzSec: 10, answerSec: 20, signal: 'auto', early: 'penalty',
      pickPhone: true, festive: false, mode: 'phones' };
  };
  S.cfgWith = function (c) {
    var d = S.defaultCfg(), k;
    if (c) { for (k in d) { if (d.hasOwnProperty(k) && c[k] !== undefined && typeof c[k] === typeof d[k]) { d[k] = c[k]; } } }
    if (!S.LENGTHS[d.length]) { d.length = 'normal'; }
    if (d.mode !== 'phones' && d.mode !== 'remote') { d.mode = 'phones'; }
    if (d.early !== 'penalty' && d.early !== 'block') { d.early = 'penalty'; }
    if (d.signal !== 'auto' && d.signal !== 'host') { d.signal = 'auto'; }
    return d;
  };

  function cellOf(q, price) {
    var c = copyQ(q);
    c.price = price;
    c.done = false;
    return c;
  }

  /* Build the boards of a mixed game.
     pools: normalized data sets; opts: {festive, used: {themeId: 1}, rng}. Returns {rounds, finals, ids} or an error string. */
  S.buildMixed = function (pools, cfg, opts) {
    var rng = opts.rng, used = opts.used || {}, festive = !!cfg.festive;
    var L = S.LENGTHS[cfg.length], need = L.rounds * L.themes;
    var reg = [], ny = [], finals = [], nyFinals = [], i, j;
    for (i = 0; i < pools.length; i++) {
      for (j = 0; j < pools[i].themes.length; j++) {
        var t = pools[i].themes[j];
        if (t.qs.length < 5) { continue; }
        (t.ny ? ny : reg).push(t);
      }
      for (j = 0; j < pools[i].finals.length; j++) {
        var f = pools[i].finals[j];
        if (f.pkg) { continue; }
        (f.ny ? nyFinals : finals).push(f);
      }
    }
    /* fresh themes first (not played on this TV yet), then the rest */
    /* fresh themes first, and at most one theme of a kind (pack templates share a «grp») before the rest */
    function order(list) {
      var fresh = [], old = [], k;
      for (k = 0; k < list.length; k++) { (used[list[k].id] ? old : fresh).push(list[k]); }
      var all = shuffle(fresh, rng).concat(shuffle(old, rng)), first = [], later = [], seen = {};
      for (k = 0; k < all.length; k++) {
        var g = all[k].grp;
        if (g && seen[g]) { later.push(all[k]); } else { if (g) { seen[g] = 1; } first.push(all[k]); }
      }
      return first.concat(later);
    }
    var chosen;
    if (festive) {
      chosen = order(ny).concat(order(reg));
    } else {
      chosen = order(reg);
    }
    if (chosen.length < need + (cfg.specials ? L.rounds : 0)) {
      if (chosen.length < need) { return S.L('Мало тем: нужно ' + need + ', есть ' + chosen.length, 'Not enough themes: ' + need + ' needed, ' + chosen.length + ' available'); }
    }
    var boardThemes = chosen.slice(0, need);
    var spare = chosen.slice(need);
    /* a festive game: New Year themes first in every round (spread evenly), board order shuffled */
    var rounds = [];
    for (var r = 0; r < L.rounds; r++) {
      var ths = [];
      for (j = 0; j < L.themes; j++) {
        var src = festive ? boardThemes[j * L.rounds + r] : boardThemes[r * L.themes + j];
        ths.push(src);
      }
      ths = shuffle(ths, rng);
      var mult = r + 1, rows = [];
      for (j = 0; j < ths.length; j++) {
        var five = S.pickFive(ths[j].qs, 5), cells = [];
        for (var k = 0; k < 5; k++) { cells.push(cellOf(five[k], (k + 1) * 100 * mult)); }
        rows.push({ id: ths[j].id, title: ths[j].title, cat: ths[j].cat, src: ths[j].src || '', ny: !!ths[j].ny, cells: cells });
      }
      rounds.push({ name: S.ROUND_NAMES[r] || (S.L('Раунд ', 'Round ') + (r + 1)), rows: rows });
    }
    /* specials: per round one «Кот в мешке» (a question from a spare theme) and one auction */
    if (cfg.specials) {
      var spareQ = spare.slice();
      for (r = 0; r < rounds.length; r++) {
        var R = rounds[r], spots = [];
        for (j = 0; j < R.rows.length; j++) { for (k = 1; k < 5; k++) { spots.push([j, k]); } }
        spots = shuffle(spots, rng);
        var catSpot = spots[0], aucSpot = null;
        for (k = 1; k < spots.length; k++) { if (spots[k][0] !== catSpot[0]) { aucSpot = spots[k]; break; } }
        var donor = spareQ.length ? spareQ.shift() : null;
        if (donor) {
          var dq = S.pickFive(donor.qs, 5)[Math.min(4, catSpot[1])];
          var cell = cellOf(dq, R.rows[catSpot[0]].cells[catSpot[1]].price);
          cell.kind = 'cat';
          cell.ct = donor.title;
          cell.ctId = donor.id;
          R.rows[catSpot[0]].cells[catSpot[1]] = cell;
        }
        if (aucSpot) { R.rows[aucSpot[0]].cells[aucSpot[1]].kind = 'auction'; }
      }
    }
    var fl = festive ? order(nyFinals).concat(order(finals)) : order(finals);
    var ids = [];
    for (i = 0; i < boardThemes.length; i++) { ids.push(boardThemes[i].id); }
    return { rounds: rounds, finals: fl.slice(0, 5), ids: ids };
  };

  /* A SIGame package as written: its rounds, themes, prices and question types. */
  S.buildPackage = function (pkg) {
    var rounds = [];
    for (var r = 0; r < pkg.rounds.length; r++) {
      var R = pkg.rounds[r], rows = [];
      for (var j = 0; j < R.themes.length && rows.length < 8; j++) {
        var t = R.themes[j], cells = [];
        for (var k = 0; k < t.qs.length && cells.length < 7; k++) {
          var price = t.qs[k].p || (k + 1) * 100 * (r + 1);
          var c = cellOf(t.qs[k], price);
          cells.push(c);
        }
        if (cells.length) { rows.push({ id: t.id, title: t.title, cat: t.cat, src: t.src || pkg.src || '', cells: cells }); }
      }
      if (rows.length) { rounds.push({ name: R.name, rows: rows }); }
    }
    return { rounds: rounds, finals: pkg.finals.slice(0, 7), ids: [] };
  };

  /* --------------------------------------------------------- the game */
  S.newGame = function (cfg, players, built, rng) {
    var G = { v: 1, cfg: cfg, P: {}, order: [], hostId: null, rounds: built.rounds, finals: built.finals,
      round: 0, picker: null, phase: 'board', cur: null, fin: null, seq: 0, started: 0, title: built.title || '' };
    for (var i = 0; i < players.length; i++) { S.addPlayer(G, players[i]); }
    var act = S.active(G);
    G.picker = act.length ? act[Math.floor(rng() * act.length)] : null;
    return G;
  };
  S.addPlayer = function (G, p) {
    if (G.P[p.id]) { G.P[p.id].gone = false; G.P[p.id].name = p.name; return G.P[p.id]; }
    var n = G.order.length;
    G.P[p.id] = { id: p.id, name: p.name, score: 0, color: S.COLORS[n % S.COLORS.length], cname: S.COLOR_NAMES[n % S.COLOR_NAMES.length],
      right: 0, wrong: 0, gone: false };
    G.order.push(p.id);
    return G.P[p.id];
  };
  S.removePlayer = function (G, pid) {
    var p = G.P[pid];
    if (!p) { return; }
    p.gone = true;
    if (G.picker === pid) { G.picker = S.lowest(G); }
  };
  /* ids of players still in the game (host excluded), in join order */
  S.active = function (G) {
    var out = [];
    for (var i = 0; i < G.order.length; i++) { var p = G.P[G.order[i]]; if (p && !p.gone && G.order[i] !== G.hostId) { out.push(G.order[i]); } }
    return out;
  };
  S.lowest = function (G) {
    var a = S.active(G), best = null;
    for (var i = 0; i < a.length; i++) { if (best === null || G.P[a[i]].score < G.P[best].score) { best = a[i]; } }
    return best;
  };
  S.standings = function (G) {
    var a = S.active(G).slice();
    a.sort(function (x, y) { return G.P[y].score - G.P[x].score || G.order.indexOf(x) - G.order.indexOf(y); });
    return a;
  };
  S.setHost = function (G, pid) {
    G.hostId = pid || null;
    if (G.picker === pid) { G.picker = S.active(G)[0] || null; }
  };

  S.board = function (G) { return G.rounds[G.round]; };
  S.cellsLeft = function (G) {
    var R = S.board(G), n = 0;
    if (!R) { return 0; }
    for (var i = 0; i < R.rows.length; i++) { for (var j = 0; j < R.rows[i].cells.length; j++) { if (!R.rows[i].cells[j].done) { n++; } } }
    return n;
  };
  S.cell = function (G, r, c) {
    var R = S.board(G);
    return R && R.rows[r] && R.rows[r].cells[c] || null;
  };

  /* open a cell. Stage: 'intro' for specials (cat: pick a receiver; auction: bidding), else 'read' */
  S.pick = function (G, r, c) {
    var cell = S.cell(G, r, c);
    if (!cell || cell.done || G.phase !== 'board') { return false; }
    G.seq++;
    G.cur = { r: r, c: c, kind: cell.kind || 'plain', price: cell.price, stage: 'read', ans: null, tried: {}, shown: false,
      to: null, auc: null, seq: G.seq, by: G.picker, peek: false };
    if (cell.kind === 'cat') { G.cur.stage = 'cat'; }
    else if (cell.kind === 'auction') { G.cur.stage = 'auction'; G.cur.auc = S.auctionStart(G, cell.price); }
    else if (cell.kind === 'norisk') { G.cur.stage = 'read'; G.cur.ans = null; }
    G.phase = 'q';
    return true;
  };
  S.curCell = function (G) { return G.cur ? S.cell(G, G.cur.r, G.cur.c) : null; };
  S.curTheme = function (G) {
    var cell = S.curCell(G);
    if (!cell) { return ''; }
    return cell.ct || S.board(G).rows[G.cur.r].title;
  };
  /* only one player may answer: cat, auction, no-risk */
  S.solo = function (G) { return !!(G.cur && (G.cur.kind === 'cat' || G.cur.kind === 'auction' || G.cur.kind === 'norisk')); };

  /* who may buzz now (online filter given by the caller) */
  S.canBuzz = function (G, pid) {
    var C = G.cur;
    if (!C || G.phase !== 'q' || C.stage !== 'open' || S.solo(G)) { return false; }
    var p = G.P[pid];
    return !!(p && !p.gone && pid !== G.hostId && !C.tried[pid]);
  };
  S.eligible = function (G, isOnline) {
    var out = [], a = S.active(G);
    if (!G.cur) { return out; }
    for (var i = 0; i < a.length; i++) { if (!G.cur.tried[a[i]] && (!isOnline || isOnline(a[i]))) { out.push(a[i]); } }
    return out;
  };
  S.open = function (G) { if (G.cur && G.cur.stage === 'read' && !S.solo(G)) { G.cur.stage = 'open'; return true; } return false; };
  /* first press of an open question wins */
  S.buzz = function (G, pid) {
    if (!S.canBuzz(G, pid)) { return false; }
    G.cur.stage = 'answer';
    G.cur.ans = pid;
    return true;
  };
  /* remote mode / solo questions: the answerer is set directly */
  S.setAnswerer = function (G, pid) {
    var C = G.cur;
    if (!C || G.phase !== 'q' || !G.P[pid] || C.tried[pid]) { return false; }
    C.stage = 'answer';
    C.ans = pid;
    return true;
  };
  S.stake = function (G) {
    var C = G.cur;
    if (!C) { return 0; }
    if (C.kind === 'auction' && C.auc && C.auc.bid) { return C.auc.bid; }
    return C.price;
  };
  /* verdict on the current answerer. Returns 'next' (others may buzz again) or 'done' */
  S.judge = function (G, right) {
    var C = G.cur;
    if (!C || C.stage !== 'answer' || !C.ans) { return null; }
    var p = G.P[C.ans], v = S.stake(G);
    if (C.kind === 'norisk') {
      if (right) { p.score += v * 2; p.right++; } else { p.wrong++; }
    } else if (right) { p.score += v; p.right++; }
    else { p.score -= v; p.wrong++; }
    C.tried[C.ans] = right ? 'good' : 'bad';
    C.last = { pid: C.ans, right: !!right, delta: right ? (C.kind === 'norisk' ? v * 2 : v) : (C.kind === 'norisk' ? 0 : -v) };
    if (right) {
      G.picker = C.ans;
      C.ans = null;
      C.stage = 'shown';
      C.shown = true;
      return 'done';
    }
    C.ans = null;
    if (S.solo(G) || C.peek || !S.eligible(G).length) { C.stage = 'shown'; C.shown = true; return 'done'; }
    C.stage = 'open';
    return 'next';
  };
  /* nobody answers / host closes the question */
  S.reveal = function (G) {
    if (!G.cur) { return; }
    G.cur.stage = 'shown';
    G.cur.shown = true;
    G.cur.ans = null;
  };
  /* back to the board; returns true when the round is over */
  S.closeQuestion = function (G) {
    var cell = S.curCell(G);
    if (cell) { cell.done = true; cell.by = G.cur.last && G.cur.last.right ? G.cur.last.pid : null; }
    G.cur = null;
    G.phase = 'board';
    if (!G.P[G.picker] || G.P[G.picker].gone) { G.picker = S.lowest(G); }
    return S.cellsLeft(G) === 0;
  };

  /* ----------------------------------------------------------- cat */
  S.catTargets = function (G) {
    var out = [], a = S.active(G);
    for (var i = 0; i < a.length; i++) { if (a[i] !== G.cur.by) { out.push(a[i]); } }
    if (!out.length && G.cur.by) { out.push(G.cur.by); }
    return out;
  };
  S.giveCat = function (G, pid) {
    var C = G.cur;
    if (!C || C.kind !== 'cat' || C.stage !== 'cat' || !G.P[pid] || G.P[pid].gone || pid === G.hostId) { return false; }
    if (S.catTargets(G).indexOf(pid) < 0) { return false; }
    C.to = pid;
    C.stage = 'answer';
    C.ans = pid;
    return true;
  };

  /* ------------------------------------------------------- auction
     Bidding: the picker first (nominal or more), then the others in order of rising score; each may raise
     (by 100 steps of the round), go all-in, or pass. A player whose score is not above the bid can only pass —
     or go all-in when their score is above it. After an all-in, others can only pass or go all-in with a bigger score.
     Ends when one bidder is left; the remote can also stop it («Продано»). */
  S.auctionStart = function (G, nominal) {
    var a = S.active(G), others = [], i;
    for (i = 0; i < a.length; i++) { if (a[i] !== G.picker) { others.push(a[i]); } }
    others.sort(function (x, y) { return G.P[x].score - G.P[y].score; });
    var order = G.picker ? [G.picker].concat(others) : others;
    return { nominal: nominal, bid: 0, leader: null, allin: false, order: order, passed: {}, turn: 0, first: true, log: [] };
  };
  S.auctionTurn = function (G) {
    var A = G.cur && G.cur.auc;
    if (!A) { return null; }
    return A.order[A.turn] || null;
  };
  /* options for the player whose turn it is: [{id, text, value}] */
  S.auctionOptions = function (G) {
    var A = G.cur.auc, pid = S.auctionTurn(G);
    if (!pid) { return []; }
    var sc = G.P[pid].score, out = [], step = 100 * (G.round + 1);
    if (A.first) {
      out.push({ id: 'nom', text: S.L('Номинал ', 'Face value ') + S.fmt(A.nominal), value: A.nominal });
      var v = A.nominal + step;
      if (v < sc) { out.push({ id: 'b' + v, text: S.L('Ставлю ', 'Bid ') + S.fmt(v), value: v }); }
      v = A.nominal + step * 2;
      if (v < sc) { out.push({ id: 'b' + v, text: S.L('Ставлю ', 'Bid ') + S.fmt(v), value: v }); }
      if (sc > A.nominal) { out.push({ id: 'allin', text: S.L('Ва-банк ', 'All in ') + S.fmt(sc), value: sc }); }
      return out;
    }
    out.push({ id: 'pass', text: S.L('Пас', 'Pass'), value: 0 });
    if (A.allin) {
      if (sc > A.bid) { out.push({ id: 'allin', text: S.L('Ва-банк ', 'All in ') + S.fmt(sc), value: sc }); }
      return out;
    }
    var muls = [1, 2, 5];
    for (var i = 0; i < muls.length; i++) {
      var b = A.bid + step * muls[i];
      if (b < sc) { out.push({ id: 'b' + b, text: S.L('Ставлю ', 'Bid ') + S.fmt(b), value: b }); }
    }
    if (sc > A.bid) { out.push({ id: 'allin', text: S.L('Ва-банк ', 'All in ') + S.fmt(sc), value: sc }); }
    return out;
  };
  /* act: option id from auctionOptions. Returns true when the bidding is over. */
  S.auctionAct = function (G, pid, id) {
    var C = G.cur, A = C && C.auc;
    if (!A || C.stage !== 'auction' || S.auctionTurn(G) !== pid) { return false; }
    var opts = S.auctionOptions(G), opt = null;
    for (var i = 0; i < opts.length; i++) { if (opts[i].id === id) { opt = opts[i]; } }
    if (!opt) { return false; }
    if (opt.id === 'pass') { A.passed[pid] = true; A.log.push({ pid: pid, pass: true }); }
    else {
      A.bid = opt.value; A.leader = pid;
      if (opt.id === 'allin') { A.allin = true; }
      A.log.push({ pid: pid, bid: opt.value, allin: opt.id === 'allin' });
    }
    A.first = false;
    return S.auctionAdvance(G);
  };
  S.auctionAdvance = function (G) {
    var A = G.cur.auc, n = A.order.length, from = A.turn;
    for (var k = 1; k <= n * 2; k++) {
      var idx = (from + k) % n, pid = A.order[idx];
      if (pid === A.leader) {
        /* everybody else had a chance since the leader's bid: is anyone left? */
        if (S.auctionAlive(G).length <= 1) { return S.auctionEnd(G); }
        continue;
      }
      if (A.passed[pid] || !G.P[pid] || G.P[pid].gone) { continue; }
      A.turn = idx;
      if (S.auctionAlive(G).length <= 1 && A.leader) { return S.auctionEnd(G); }
      if (S.auctionOptions(G).length <= 1) { A.passed[pid] = true; A.log.push({ pid: pid, pass: true, auto: true }); continue; }
      return false;
    }
    return S.auctionEnd(G);
  };
  S.auctionAlive = function (G) {
    var A = G.cur.auc, out = [];
    for (var i = 0; i < A.order.length; i++) { var p = A.order[i]; if (!A.passed[p] && G.P[p] && !G.P[p].gone) { out.push(p); } }
    return out;
  };
  /* host stops the bidding (or it ended): the leader answers; with no bid the picker plays for the nominal */
  S.auctionEnd = function (G) {
    var C = G.cur, A = C.auc;
    if (!A.leader) { A.leader = G.cur.by || S.active(G)[0]; A.bid = A.nominal; }
    C.stage = 'answer';
    C.ans = A.leader;
    return true;
  };
  /* remote mode: the host sets winner and stake directly */
  S.auctionSet = function (G, pid, bid) {
    var C = G.cur;
    if (!C || C.kind !== 'auction' || !G.P[pid]) { return false; }
    C.auc.leader = pid; C.auc.bid = Math.max(1, bid | 0);
    C.stage = 'answer'; C.ans = pid;
    return true;
  };

  /* ------------------------------------------------------- rounds */
  S.roundOver = function (G) { return G.phase === 'board' && S.cellsLeft(G) === 0; };
  S.endRound = function (G) {
    var R = S.board(G);
    if (R) { for (var i = 0; i < R.rows.length; i++) { for (var j = 0; j < R.rows[i].cells.length; j++) { R.rows[i].cells[j].done = true; } } }
    G.cur = null;
    G.phase = 'break';
  };
  S.hasNextRound = function (G) { return G.round + 1 < G.rounds.length; };
  S.nextRound = function (G) {
    G.round++;
    G.phase = 'board';
    G.cur = null;
    G.picker = S.lowest(G);
  };

  /* ------------------------------------------------------- final
     Finalists: players with a positive score. Themes are removed one by one (lowest score first), then
     everyone stakes 1..score, writes the answer, the host judges each. */
  S.finalists = function (G) {
    var a = S.active(G), out = [];
    for (var i = 0; i < a.length; i++) { if (G.P[a[i]].score > 0) { out.push(a[i]); } }
    out.sort(function (x, y) { return G.P[x].score - G.P[y].score || G.order.indexOf(x) - G.order.indexOf(y); });
    return out;
  };
  S.startFinal = function (G) {
    var who = S.finalists(G);
    G.cur = null;
    if (!G.finals.length || !who.length) { G.phase = 'over'; G.fin = null; return false; }
    var th = [];
    for (var i = 0; i < G.finals.length; i++) { th.push(i); }
    G.fin = { who: who, left: th, removed: [], turn: 0, stage: th.length > 1 ? 'remove' : 'stake', stakes: {}, answers: {},
      verdict: {}, pick: th.length === 1 ? th[0] : null, judged: 0, order: who.slice() };
    G.phase = 'final';
    return true;
  };
  S.finalTurn = function (G) {
    var F = G.fin;
    return F && F.stage === 'remove' ? F.who[F.turn % F.who.length] : null;
  };
  S.finalRemove = function (G, idx, pid) {
    var F = G.fin;
    if (!F || F.stage !== 'remove' || F.left.indexOf(idx) < 0) { return false; }
    if (pid && S.finalTurn(G) !== pid) { return false; }
    F.left.splice(F.left.indexOf(idx), 1);
    F.removed.push({ i: idx, by: S.finalTurn(G) });
    F.turn++;
    if (F.left.length === 1) { F.pick = F.left[0]; F.stage = 'stake'; }
    return true;
  };
  S.finalTheme = function (G) { return G.fin && G.fin.pick !== null ? G.finals[G.fin.pick] : null; };
  S.setStake = function (G, pid, v) {
    var F = G.fin;
    if (!F || F.stage !== 'stake' || F.who.indexOf(pid) < 0) { return false; }
    var max = Math.max(1, G.P[pid].score);
    v = Math.round(Number(v));
    if (!(v >= 1)) { v = 1; }
    if (v > max) { v = max; }
    F.stakes[pid] = v;
    return true;
  };
  S.stakesDone = function (G, isOnline) {
    var F = G.fin;
    for (var i = 0; i < F.who.length; i++) {
      var p = F.who[i];
      if (F.stakes[p] === undefined && (!isOnline || isOnline(p))) { return false; }
    }
    return true;
  };
  S.finalAsk = function (G) {
    var F = G.fin;
    for (var i = 0; i < F.who.length; i++) { if (F.stakes[F.who[i]] === undefined) { F.stakes[F.who[i]] = 1; } }
    F.stage = 'answer';
  };
  S.setAnswer = function (G, pid, text) {
    var F = G.fin;
    if (!F || F.stage !== 'answer' || F.who.indexOf(pid) < 0) { return false; }
    F.answers[pid] = String(text || '').slice(0, 80);
    return true;
  };
  S.answersDone = function (G, isOnline) {
    var F = G.fin;
    for (var i = 0; i < F.who.length; i++) {
      var p = F.who[i];
      if (F.answers[p] === undefined && (!isOnline || isOnline(p))) { return false; }
    }
    return true;
  };
  S.finalJudgeStart = function (G) { G.fin.stage = 'judge'; G.fin.judged = 0; };
  S.finalJudgeWho = function (G) { var F = G.fin; return F && F.stage === 'judge' ? F.order[F.judged] || null : null; };
  S.finalJudge = function (G, right) {
    var F = G.fin, pid = S.finalJudgeWho(G);
    if (!pid) { return false; }
    var st = F.stakes[pid] || 1;
    F.verdict[pid] = right ? 'good' : 'bad';
    G.P[pid].score += right ? st : -st;
    if (right) { G.P[pid].right++; } else { G.P[pid].wrong++; }
    F.judged++;
    if (F.judged >= F.order.length) { F.stage = 'done'; }
    return true;
  };
  S.finish = function (G) { G.phase = 'over'; G.cur = null; };

  /* ---------------------------------------------- answer matching (final) */
  S.norm = function (s) {
    s = String(s || '').toLowerCase().replace(/ё/g, 'е');
    s = s.replace(/[«»"'“”„`’.,!?:;()\[\]\/\\]/g, ' ').replace(/[-–—]/g, ' ');
    s = s.replace(/\s+/g, ' ').replace(/^ | $/g, '');
    s = s.replace(/^(the|a|an) /, '');       /* English articles: «The Louvre» = «Louvre» */
    return s;
  };
  function lev(a, b) {
    if (a === b) { return 0; }
    var m = a.length, n = b.length, prev = [], cur, i, j;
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
  S.lev = lev;
  /* 'yes' — matches an accepted answer (typos allowed), 'close' — contains it / shares a long word, 'no' */
  S.match = function (typed, q) {
    var t = S.norm(typed);
    if (!t) { return 'no'; }
    var list = [q.a].concat(q.alt || []), best = 'no';
    for (var i = 0; i < list.length; i++) {
      var a = S.norm(list[i]);
      if (!a) { continue; }
      var tol = a.length <= 4 ? 0 : a.length <= 8 ? 1 : 2;
      if (t === a || lev(t, a) <= tol) { return 'yes'; }
      var tw = ' ' + t + ' ', aw = ' ' + a + ' ';
      if (a.length >= 3 && tw.indexOf(aw) >= 0) { best = 'close'; continue; }
      var words = a.split(' ');
      for (var k = 0; k < words.length; k++) {
        if (words[k].length >= 5) {
          var tws = t.split(' ');
          for (var m = 0; m < tws.length; m++) { if (lev(tws[m], words[k]) <= 1) { best = 'close'; } }
        }
      }
    }
    return best;
  };

  /* reading time before the buzzers open automatically (ms) */
  S.readMs = function (text) {
    var n = String(text || '').length;
    return Math.max(3000, Math.min(14000, 1500 + n * 65));
  };

  if (typeof module !== 'undefined' && module.exports) { module.exports = S; }
  root.Svoya = S;
})(typeof window !== 'undefined' ? window : this);
