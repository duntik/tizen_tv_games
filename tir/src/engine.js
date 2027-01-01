/* «Тир» / Shooting Gallery — the rules, with no DOM (global Tir; also a CommonJS module for the Node tests).

   The field is 1000 × 563 units (16:9, the phone's aim coordinates too). A game is a few rounds of 45–60 s, one scene
   each: ducks flying over the reeds, clay pigeons thrown in arcs, bottles popping up on saloon shelves, tin targets
   on the rails of a fairground booth. Every target of a round comes from a seeded schedule (Tir.schedule), so the
   same seed gives the same round and a TV restart mid-round rebuilds it exactly; a target's position is a function
   of the round time (Tir.pos), so a shot can be judged a little in the past (Tir.LAG: the phone -> hub -> TV trip).

   Scoring: a target's points × the combo multiplier (×2 from the 3rd hit in a row, ×3 from the 6th, ×4 from the
   9th, ×5 from the 12th); golden targets are worth five times a normal one; a penalty target (the dove, the pigeon,
   the cat, the lady) costs points and breaks the combo; a shot that hits nothing breaks the combo too.
   Stats per player: shots, hits, misses, penalties, golden, best combo, reaction (from the moment the target was
   on screen to the hit), per-round scores. Everything lives in E (plain JSON) and survives a restart. */
(function (root) {
  'use strict';
  var T = {};
  T.W = 1000;
  T.H = 563;
  T.SCENES = ['ducks', 'clay', 'bottles', 'tin'];
  T.LAG = 80;          /* ms: a shot is judged this long before it arrived (network + the TV's smoothing) */
  T.ASSIST = 8;        /* units added around every target's box: a fair chance for a phone crosshair */
  T.DEFAULTS = { rounds: 4, secs: 45, clip: 6, reloadMs: 900 };
  T.lang = 'en';
  T.setLang = function (l) { T.lang = l === 'ru' ? 'ru' : 'en'; };
  function L(ru, en) { return T.lang === 'en' ? en : ru; }

  /* ------------------------------------------------------------ random */
  function mul(a, b) { return Math.imul ? Math.imul(a, b) : ((((a >>> 16) * b) << 16) + (a & 0xffff) * b) | 0; }
  function hash(s) {
    var h = 1779033703 ^ s.length;
    for (var i = 0; i < s.length; i++) { h = mul(h ^ s.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    return h >>> 0;
  }
  T.hash = hash;
  /* mulberry32: T.rng(seed) -> function () -> [0, 1) */
  T.rng = function (seed) {
    var s = hash(String(seed));
    return function () {
      var t = (s = (s + 0x6D2B79F5) | 0);
      t = mul(t ^ (t >>> 15), t | 1);
      t ^= t + mul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  function between(r, a, b) { return a + (b - a) * r(); }

  /* ------------------------------------------------------------ targets */
  /* w, h: the box (units); pts: points (negative: a penalty); path: how it moves */
  T.KIND = {
    duck:   { scene: 'ducks',   w: 74, h: 56,  pts: 100 },
    dgold:  { scene: 'ducks',   w: 66, h: 50,  pts: 500, gold: true },
    dove:   { scene: 'ducks',   w: 74, h: 56,  pts: -250, pen: true },
    clay:   { scene: 'clay',    w: 54, h: 26,  pts: 150 },
    cgold:  { scene: 'clay',    w: 54, h: 26,  pts: 750, gold: true },
    pigeon: { scene: 'clay',    w: 66, h: 46,  pts: -250, pen: true },
    bottle: { scene: 'bottles', w: 34, h: 92,  pts: 100 },
    bgold:  { scene: 'bottles', w: 34, h: 92,  pts: 500, gold: true },
    cat:    { scene: 'bottles', w: 84, h: 78,  pts: -300, pen: true },
    tin:    { scene: 'tin',     w: 66, h: 66,  pts: 80 },
    star:   { scene: 'tin',     w: 62, h: 62,  pts: 400, gold: true },
    lady:   { scene: 'tin',     w: 66, h: 118, pts: -300, pen: true }
  };
  T.SCENE = {
    ducks:   { normal: 'duck',   gold: 'dgold', pen: 'dove',   rate: 1.05 },
    clay:    { normal: 'clay',   gold: 'cgold', pen: 'pigeon', rate: 1.45 },
    bottles: { normal: 'bottle', gold: 'bgold', pen: 'cat',    rate: 1.55 },
    tin:     { normal: 'tin',    gold: 'star',  pen: 'lady',   rate: 1.35 }
  };
  T.SHELVES = [178, 328, 478];                 /* the top of each saloon shelf (y) */
  T.SLOTS = 11;                                /* bottle places per shelf */
  T.slotX = function (k) { return 110 + k * 78; };
  T.RAILS = [{ y: 140, dir: 1, v: 150 }, { y: 292, dir: -1, v: 195 }, { y: 444, dir: 1, v: 245 }];
  var GOLD = 0.06, PEN = 0.11;

  /* one round's targets, in order of appearance. n: players (more players, more targets) */
  T.schedule = function (scene, seed, durMs, n) {
    var sc = T.SCENE[scene] || T.SCENE.ducks, r = T.rng(seed + ':' + scene), out = [], t = 700, id = 0;
    var rate = sc.rate * (1 + 0.32 * (Math.max(1, Math.min(5, n || 1)) - 1));
    var slotFree = [], railFree = [0, 0, 0], s, k;
    for (s = 0; s < T.SHELVES.length * T.SLOTS; s++) { slotFree.push(0); }
    while (t < durMs - 1600) {
      var prog = t / durMs, u = r(), kind = u < GOLD ? sc.gold : (u < GOLD + PEN ? sc.pen : sc.normal);
      var tg = make(scene, kind, t, prog, r, slotFree, railFree);
      if (tg) { tg.id = ++id; out.push(tg); }
      t += Math.round(1000 / (rate * (1 + 0.65 * prog)) * between(r, 0.55, 1.45));
    }
    /* at least one golden target and two penalty targets in every round: turn normal ones in the middle of the
       round into them (the pigeon flies instead of arcing; the cat needs the next place on the shelf free) */
    function fits(x, kindName) {
      if (kindName !== 'cat') { return true; }
      if (x.k >= T.SLOTS - 1) { return false; }
      var end = x.t0 + 2600 + 350;
      return !out.some(function (o) { return o !== x && o.p === 'shelf' && o.sh === x.sh && (o.k === x.k + 1 || o.k === x.k) && o.t0 < end && o.t1 + 350 > x.t0; });
    }
    function ensure(kindName, want) {
      var have = out.filter(function (x) { return x.kind === kindName; }).length, tries = 0;
      while (have < want && tries++ < 60) {
        var cand = out.filter(function (x) { return x.kind === sc.normal && x.t0 > durMs * 0.2 && x.t0 < durMs * 0.85 && fits(x, kindName); });
        if (!cand.length) { return; }
        var pick = cand[Math.floor(r() * cand.length)];
        if (kindName === 'pigeon') {
          var fresh = make('ducks', 'pigeon', pick.t0, pick.t0 / durMs, r, slotFree, railFree);
          for (var key in pick) { if (pick.hasOwnProperty(key) && key !== 'id') { delete pick[key]; } }
          for (key in fresh) { if (fresh.hasOwnProperty(key)) { pick[key] = fresh[key]; } }
        }
        pick.kind = kindName;
        if (kindName === 'cat') { pick.t1 = pick.t0 + 2600; }
        have++;
      }
    }
    ensure(sc.gold, 1);
    ensure(sc.pen, 2);
    return out;
  };
  function make(scene, kind, t, prog, r, slotFree, railFree) {
    var K = T.KIND[kind], side = r() < 0.5 ? 1 : -1, tg = { kind: kind, t0: t };
    if (scene === 'ducks' || kind === 'pigeon') {
      var v = kind === 'dgold' ? between(r, 330, 400) : (kind === 'pigeon' ? between(r, 170, 230) : between(r, 165, 250) * (1 + 0.45 * prog));
      tg.p = 'fly'; tg.s = side; tg.v = Math.round(v);
      tg.y0 = Math.round(kind === 'pigeon' ? between(r, 70, 200) : between(r, 90, 400));
      tg.a = Math.round(between(r, 8, 36)); tg.f = +between(r, 0.35, 0.9).toFixed(2); tg.ph = +between(r, 0, 6.28).toFixed(2);
      tg.c = kind === 'pigeon' ? 0 : Math.round(between(r, -30, 30));
      tg.t1 = t + Math.round(1000 * (T.W + 160) / tg.v);
      return tg;
    }
    if (scene === 'clay') {
      tg.p = 'arc'; tg.s = side;
      tg.vx = Math.round(between(r, 250, 370) * (kind === 'cgold' ? 1.2 : 1) * (1 + 0.2 * prog));
      tg.vy = Math.round(between(r, 560, 690));
      tg.g = 640; tg.x0 = side > 0 ? Math.round(between(r, -40, 140)) : Math.round(between(r, 860, 1040));
      tg.spin = Math.round(between(r, 300, 720)) * side;
      tg.t1 = t + Math.round(1000 * (2 * tg.vy / tg.g + 0.12));
      return tg;
    }
    if (scene === 'bottles') {
      var free = [], i;
      for (i = 0; i < slotFree.length; i++) { if (slotFree[i] <= t) { free.push(i); } }
      if (kind === 'cat') {            /* the cat needs two places side by side */
        free = free.filter(function (x) { return x % T.SLOTS < T.SLOTS - 1 && slotFree[x + 1] <= t; });
      }
      if (!free.length) { return null; }
      var slot = free[Math.floor(r() * free.length)];
      var life = kind === 'cat' ? 2600 : Math.round(between(r, 1500, 2700) * (1 - 0.35 * prog)) + (kind === 'bgold' ? -300 : 0);
      tg.p = 'shelf'; tg.sh = Math.floor(slot / T.SLOTS); tg.k = slot % T.SLOTS; tg.t1 = t + life;
      slotFree[slot] = tg.t1 + 350;
      if (kind === 'cat') { slotFree[slot + 1] = tg.t1 + 350; }
      return tg;
    }
    /* tin: the rails of the booth; a rail takes a new target only when the last one has moved on */
    var rows = [0, 1, 2].filter(function (q) { return railFree[q] <= t; });
    if (!rows.length) { return null; }
    var q = rows[Math.floor(r() * rows.length)], R = T.RAILS[q], sp = Math.round(R.v * (1 + 0.3 * prog));
    tg.p = 'rail'; tg.row = q; tg.v = sp; tg.t1 = t + Math.round(1000 * (T.W + 180) / sp);
    railFree[q] = t + Math.round(1000 * (K.w + 60) / sp);
    return tg;
  }

  /* where a target is at round time t (ms): {x, y, rot, sc, flip} — null before it appears and after it is gone;
     posInto writes it into o (no allocation: the TV's frame loop) */
  T.posInto = function (tg, t, o) {
    if (t < tg.t0 || t > tg.t1) { return null; }
    var tau = (t - tg.t0) / 1000, x, y;
    if (tg.p === 'fly') {
      x = tg.s > 0 ? -80 + tg.v * tau : T.W + 80 - tg.v * tau;
      y = tg.y0 + tg.a * Math.sin(6.2832 * tg.f * tau + tg.ph) - tg.c * tau;
      o.x = x; o.y = y; o.rot = 0; o.sc = 1; o.flip = tg.s < 0; return o;
    }
    if (tg.p === 'arc') {
      x = tg.x0 + tg.s * tg.vx * tau;
      y = 620 - tg.vy * tau + tg.g * tau * tau / 2;
      o.x = x; o.y = y; o.rot = tg.spin * tau; o.sc = 1; o.flip = false; return o;
    }
    if (tg.p === 'shelf') {
      var K = T.KIND[tg.kind], life = tg.t1 - tg.t0, e = t - tg.t0, up = 180;
      var sc = e < up ? e / up : (life - e < up ? (life - e) / up : 1);
      x = T.slotX(tg.k) + (tg.kind === 'cat' ? 39 : 0);
      y = T.SHELVES[tg.sh] - K.h / 2;
      o.x = x; o.y = y + (1 - sc) * K.h * 0.5; o.rot = 0; o.sc = Math.max(0, Math.min(1, sc)); o.flip = tg.k % 2 === 1; return o;
    }
    var R = T.RAILS[tg.row];
    x = R.dir > 0 ? -90 + tg.v * tau : T.W + 90 - tg.v * tau;
    o.x = x; o.y = R.y; o.rot = 0; o.sc = 1; o.flip = R.dir < 0; return o;
  };
  T.pos = function (tg, t) { return T.posInto(tg, t, {}); };

  /* when the target is first on screen (for the reaction time) */
  T.appear = function (tg) {
    if (tg.p === 'fly') { return tg.t0 + Math.round(1000 * 40 / tg.v); }
    if (tg.p === 'arc') { return tg.t0 + Math.round(1000 * 60 / tg.vy); }
    if (tg.p === 'rail') { return tg.t0 + Math.round(1000 * 60 / tg.v); }
    return tg.t0 + 120;
  };
  /* the target under (x, y) at round time t: the nearest of those whose box (plus the assist) holds the point */
  T.hitAt = function (targets, x, y, t) {
    var best = null, bd = 1e9;
    for (var i = 0; i < targets.length; i++) {
      var tg = targets[i];
      if (tg.hit || t < tg.t0 || t > tg.t1) { continue; }
      var p = T.pos(tg, t), K = T.KIND[tg.kind];
      if (!p || p.sc < 0.5) { continue; }
      var dx = Math.abs(x - p.x), dy = Math.abs(y - p.y), hw = K.w / 2 + T.ASSIST, hh = K.h / 2 + T.ASSIST;
      if (dx > hw || dy > hh) { continue; }
      var d = (dx / hw) * (dx / hw) + (dy / hh) * (dy / hh);
      if (d < bd) { bd = d; best = tg; }
    }
    return best;
  };

  /* ------------------------------------------------------------ the game */
  T.mult = function (streak) { return Math.min(5, 1 + Math.floor(streak / 3)); };
  function blank() { return { score: 0, shots: 0, hits: 0, miss: 0, pen: 0, gold: 0, streak: 0, best: 0, react: 0, reactN: 0, fast: 0 }; }
  T.newGame = function (seats, opts, seed) {
    var o = {}, k;
    for (k in T.DEFAULTS) { if (T.DEFAULTS.hasOwnProperty(k)) { o[k] = opts && opts[k] !== undefined ? opts[k] : T.DEFAULTS[k]; } }
    var r = T.rng(seed + ':order'), scenes = [], base = T.SCENES.slice(0);
    /* the rounds go through the scenes in a shuffled order; more rounds than scenes start the cycle again */
    for (var i = base.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)), x = base[i]; base[i] = base[j]; base[j] = x; }
    for (k = 0; k < o.rounds; k++) { scenes.push(base[k % base.length]); }
    var E = { seats: seats.slice(0), opts: o, seed: String(seed), scenes: scenes, round: -1, targets: [], stat: {}, rs: [] };
    seats.forEach(function (p) { E.stat[p] = blank(); });
    return E;
  };
  T.startRound = function (E, k) {
    E.round = k;
    E.targets = T.schedule(E.scenes[k], E.seed + ':' + k, E.opts.secs * 1000, E.seats.length);
    var rs = {};
    E.seats.forEach(function (p) { rs[p] = { score: 0, shots: 0, hits: 0, pen: 0, gold: 0, best: 0 }; E.stat[p].streak = 0; });
    E.rs[k] = rs;
    return E.targets;
  };
  T.addSeat = function (E, p) { if (E.seats.indexOf(p) < 0) { E.seats.push(p); E.stat[p] = blank(); if (E.rs[E.round]) { E.rs[E.round][p] = { score: 0, shots: 0, hits: 0, pen: 0, gold: 0, best: 0 }; } } };
  /* a shot by pid at (x, y), round time t: {res: 'hit' | 'gold' | 'bad' | 'miss', pts, mult, streak, tg} */
  T.shoot = function (E, pid, x, y, t) {
    var st = E.stat[pid], rs = E.rs[E.round] && E.rs[E.round][pid];
    if (!st || !rs) { return null; }
    st.shots++; rs.shots++;
    var tg = T.hitAt(E.targets, x, y, t);
    if (!tg) { st.miss++; st.streak = 0; return { res: 'miss', pts: 0, mult: 1, streak: 0, tg: null }; }
    var K = T.KIND[tg.kind];
    tg.hit = { by: pid, t: Math.round(t) };
    if (K.pen) {
      st.pen++; rs.pen++; st.streak = 0;
      var lost = Math.min(-K.pts, st.score);           /* the score never goes below zero */
      st.score -= lost; rs.score -= lost;
      return { res: 'bad', pts: -lost, mult: 1, streak: 0, tg: tg };
    }
    st.hits++; rs.hits++; st.streak++;
    if (st.streak > st.best) { st.best = st.streak; }
    if (st.streak > rs.best) { rs.best = st.streak; }
    var m = T.mult(st.streak), pts = K.pts * m;
    st.score += pts; rs.score += pts;
    if (K.gold) { st.gold++; rs.gold++; }
    var react = Math.max(0, Math.round(t - T.appear(tg)));
    st.react += react; st.reactN++;
    if (!st.fast || react < st.fast) { st.fast = react; }
    return { res: K.gold ? 'gold' : 'hit', pts: pts, mult: m, streak: st.streak, tg: tg, react: react };
  };
  T.accuracy = function (st) { return st && st.shots ? Math.round(100 * st.hits / st.shots) : 0; };
  T.reaction = function (st) { return st && st.reactN ? Math.round(st.react / st.reactN) : 0; };
  /* the players by score (ties: more hits, then better accuracy, then fewer penalties), with their place (ties share) */
  T.standings = function (E, round) {
    var list = E.seats.map(function (p) {
      var s = round === undefined ? E.stat[p] : (E.rs[round] && E.rs[round][p]) || {};
      return { id: p, score: s.score || 0, hits: s.hits || 0, acc: T.accuracy(s), pen: s.pen || 0 };
    });
    list.sort(function (a, b) { return b.score - a.score || b.hits - a.hits || b.acc - a.acc || a.pen - b.pen; });
    for (var i = 0; i < list.length; i++) {
      var prev = list[i - 1], c = list[i];
      c.place = prev && prev.score === c.score && prev.hits === c.hits && prev.acc === c.acc && prev.pen === c.pen ? prev.place : i + 1;
    }
    return list;
  };
  T.winners = function (E) {
    var s = T.standings(E);
    return s.length && s[0].score > 0 ? s.filter(function (x) { return x.place === 1; }).map(function (x) { return x.id; }) : [];
  };
  T.remove = function (E, pid) {
    var i = E.seats.indexOf(pid);
    if (i >= 0) { E.seats.splice(i, 1); }
    E.targets.forEach(function (tg) { if (tg.hit && tg.hit.by === pid) { tg.hit.gone = true; } });
  };
  T.left = function (E, t) { return E.targets.filter(function (tg) { return !tg.hit && tg.t1 >= t; }).length; };

  /* ------------------------------------------------------------ the crosshair on the TV */
  /* Positions arrive ~30 a second with network jitter. The TV draws each crosshair `delay` ms in the past,
     interpolating between the two samples around that moment (so it moves evenly), and extrapolates at most
     `ahead` ms past the newest one before it holds still. t: the TV's own arrival clock. */
  function Track(delay, ahead) { this.s = []; this.d = delay === undefined ? 45 : delay; this.ahead = ahead === undefined ? 40 : ahead; }
  Track.prototype.push = function (x, y, t) {
    var s = this.s, last = s[s.length - 1];
    if (last && t <= last.t) { t = last.t + 1; }
    s.push({ x: x, y: y, t: t });
    if (s.length > 10) { s.shift(); }
  };
  Track.prototype.jump = function (x, y, t) { this.s = [{ x: x, y: y, t: t }]; };
  Track.prototype.at = function (now) { return this.into(now, {}); };
  /* the same, written into o (no allocation: the TV's frame loop); null before the first sample */
  Track.prototype.into = function (now, o) {
    var s = this.s, n = s.length;
    if (!n) { return null; }
    var rt = now - this.d;
    if (n === 1 || rt <= s[0].t) { o.x = s[0].x; o.y = s[0].y; return o; }
    for (var i = n - 1; i > 0; i--) {
      if (s[i - 1].t <= rt) {
        var a = s[i - 1], b = s[i];
        if (rt <= b.t) { var k = (rt - a.t) / (b.t - a.t); o.x = a.x + (b.x - a.x) * k; o.y = a.y + (b.y - a.y) * k; return o; }
        /* past the newest sample: keep the last velocity for `ahead` ms (the next sample is probably late), then
           ease back onto the newest sample in as long again — a phone that stopped moving sends nothing more */
        var over = rt - b.t, e = over <= this.ahead ? over : Math.max(0, 2 * this.ahead - over), dt = Math.max(1, b.t - a.t);
        o.x = b.x + (b.x - a.x) / dt * e; o.y = b.y + (b.y - a.y) / dt * e; return o;
      }
    }
    o.x = s[n - 1].x; o.y = s[n - 1].y; return o;
  };
  T.Track = Track;
  /* frame-rate independent exponential follow (for the remote's own crosshair) */
  T.follow = function (p, tx, ty, dtMs, tau) { var a = 1 - Math.exp(-Math.max(0, dtMs) / (tau || 40)); p.x += (tx - p.x) * a; p.y += (ty - p.y) * a; return p; };
  T.clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };

  /* ------------------------------------------------------------ words */
  T.sceneName = function (sc, lang) {
    var en = (lang || T.lang) === 'en';
    return { ducks: en ? 'Duck hunt' : 'Утиная охота', clay: en ? 'Clay pigeons' : 'Тарелочки',
             bottles: en ? 'Saloon' : 'Салун', tin: en ? 'Tin gallery' : 'Жестяной тир' }[sc] || sc;
  };
  T.sceneRule = function (sc) {
    return {
      ducks: L('Стреляй по уткам. Золотая утка — ×5. Белых голубей не трогай!', 'Shoot the ducks. The golden duck is worth ×5. Leave the white doves alone!'),
      clay: L('Тарелочки летят дугой — бей на подлёте. Золотая — ×5. Живых голубей не стрелять!', 'Clays fly in arcs — hit them near the top. The golden one is ×5. Don\'t shoot the real pigeons!'),
      bottles: L('Бутылки выскакивают на полках и прячутся. Золотая — ×5. Кота не обижать!', 'Bottles pop up on the shelves and hide again. The golden one is ×5. Don\'t hurt the cat!'),
      tin: L('Мишени едут по рельсам. Звезда — ×5. Картонную даму не задень!', 'Targets ride the rails. The star is ×5. Don\'t hit the cardboard lady!')
    }[sc] || '';
  };
  T.kindName = function (kind) {
    return { duck: L('утка', 'duck'), dgold: L('золотая утка', 'golden duck'), dove: L('голубь', 'dove'), clay: L('тарелочка', 'clay'),
             cgold: L('золотая тарелочка', 'golden clay'), pigeon: L('голубь', 'pigeon'), bottle: L('бутылка', 'bottle'), bgold: L('золотая бутылка', 'golden bottle'),
             cat: L('кот', 'cat'), tin: L('мишень', 'tin target'), star: L('звезда', 'star'), lady: L('дама', 'lady') }[kind] || kind;
  };
  T.plural = function (n, one, few, many) {
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) { return many; }
    if (b === 1) { return one; }
    if (b >= 2 && b <= 4) { return few; }
    return many;
  };
  T.fmt = function (n) {       /* 12 500 */
    var s = String(Math.round(Math.abs(n))), out = '';
    while (s.length > 3) { out = '\u2009' + s.slice(-3) + out; s = s.slice(0, -3); }
    return (n < 0 ? '−' : '') + s + out;
  };

  if (typeof module !== 'undefined' && module.exports) { module.exports = T; }
  root.Tir = T;
})(typeof window !== 'undefined' ? window : this);
