// «Тир» / Shooting Gallery — the rules without a browser: seeded schedules, target paths, hit tests, scoring and
// combos, penalties, golden targets, reaction times, standings, the crosshair's interpolation on the TV.
//   node tests/test_engine.js
var T = require('../src/engine.js');
var n = 0, bad = 0;
function ok(cond, label, extra) {
  n++;
  if (cond) { console.log('  ok    ' + label); } else { bad++; console.log('  FAIL  ' + label + (extra !== undefined ? ' -- ' + JSON.stringify(extra) : '')); }
}
function near(a, b, e) { return Math.abs(a - b) <= (e || 1e-6); }

/* ---------------------------------------------------------------- schedules */
T.SCENES.forEach(function (sc) {
  [1, 2, 4].forEach(function (np) {
    var a = T.schedule(sc, 'seed-1', 45000, np), b = T.schedule(sc, 'seed-1', 45000, np), c = T.schedule(sc, 'seed-2', 45000, np);
    ok(JSON.stringify(a) === JSON.stringify(b), sc + ' × ' + np + ': the same seed gives the same round (' + a.length + ' targets)');
    ok(JSON.stringify(a) !== JSON.stringify(c), sc + ' × ' + np + ': another seed gives another round');
    var SC = T.SCENE[sc], kinds = {};
    a.forEach(function (t) { kinds[t.kind] = (kinds[t.kind] || 0) + 1; });
    ok(kinds[SC.gold] >= 1 && kinds[SC.pen] >= 2, sc + ' × ' + np + ': at least one golden and two penalty targets', kinds);
    ok(Object.keys(kinds).every(function (k) { return k === SC.normal || k === SC.gold || k === SC.pen; }), sc + ' × ' + np + ': only this scene\'s kinds', kinds);
    ok(a.every(function (t, i) { return t.id === i + 1 && t.t1 > t.t0 && t.t0 >= 700 && t.t0 < 45000 - 1600 && (i === 0 || t.t0 >= a[i - 1].t0); }), sc + ' × ' + np + ': ids in order, every target appears in time and lives');
    ok(a.every(function (t) { var K = T.KIND[t.kind]; return (t.p === 'fly' && t.v > 0) || (t.p === 'arc' && t.vy > 0) || (t.p === 'shelf' && t.sh >= 0 && t.sh < 3 && t.k >= 0 && t.k < T.SLOTS) || (t.p === 'rail' && t.row >= 0 && t.row < 3); }), sc + ' × ' + np + ': every target has a path');
  });
});
var a1 = T.schedule('ducks', 's', 45000, 1), a4 = T.schedule('ducks', 's', 45000, 4);
ok(a4.length > a1.length * 1.6, 'more players, more targets (ducks: ' + a1.length + ' for 1, ' + a4.length + ' for 4)');
var early = a1.filter(function (t) { return t.t0 < 15000; }).length, late = a1.filter(function (t) { return t.t0 >= 28000; }).length;
ok(late > early, 'the round gets busier towards the end (' + early + ' in the first 15 s, ' + late + ' from 28 s)');
var d60 = T.schedule('tin', 's', 60000, 2);
ok(d60[d60.length - 1].t0 > 45000, 'a 60 s round keeps spawning after 45 s');

/* bottles never share a place; the cat takes two; tin targets on one rail never overlap */
function noShelfClash(list) {
  for (var i = 0; i < list.length; i++) {
    for (var j = i + 1; j < list.length; j++) {
      var x = list[i], y = list[j];
      if (x.sh !== y.sh) { continue; }
      var xs = x.kind === 'cat' ? [x.k, x.k + 1] : [x.k], ys = y.kind === 'cat' ? [y.k, y.k + 1] : [y.k];
      var share = xs.some(function (k) { return ys.indexOf(k) >= 0; });
      if (share && x.t0 < y.t1 && y.t0 < x.t1) { return [x, y]; }
    }
  }
  return null;
}
var clash = null;
['a', 'b', 'c', 'd', 'e'].forEach(function (s) { clash = clash || noShelfClash(T.schedule('bottles', s, 60000, 4)); });
ok(!clash, 'bottles: no two targets on one place at the same time (the cat takes two places)', clash);
var railClash = null;
['a', 'b', 'c'].forEach(function (s) {
  var L = T.schedule('tin', s, 60000, 4);
  [0, 1, 2].forEach(function (row) {
    var r = L.filter(function (t) { return t.row === row; });
    for (var i = 1; i < r.length; i++) {
      for (var tm = r[i].t0; tm < Math.min(r[i].t1, r[i - 1].t1); tm += 50) {
        var p = T.pos(r[i], tm), q = T.pos(r[i - 1], tm);
        if (p && q && Math.abs(p.x - q.x) < T.KIND[r[i].kind].w) { railClash = railClash || [s, row, r[i - 1].id, r[i].id, tm]; }
      }
    }
  });
});
ok(!railClash, 'tin: targets on one rail never overlap', railClash);

/* ---------------------------------------------------------------- paths */
var duck = { kind: 'duck', p: 'fly', s: 1, v: 200, y0: 200, a: 0, f: 0.5, ph: 0, c: 0, t0: 1000, t1: 1000 + 1000 * 1160 / 200 };
ok(T.pos(duck, 999) === null && T.pos(duck, duck.t1 + 1) === null, 'a target is nowhere before it appears and after it is gone');
ok(near(T.pos(duck, 1000).x, -80) && near(T.pos(duck, 2000).x, 120) && near(T.pos(duck, 2000).y, 200), 'a duck flies right at its speed (200 u/s)');
var back = JSON.parse(JSON.stringify(duck)); back.s = -1;
ok(near(T.pos(back, 2000).x, T.W + 80 - 200) && T.pos(back, 2000).flip === true, 'a duck from the right flies left, turned');
var clay = { kind: 'clay', p: 'arc', s: 1, vx: 300, vy: 640, g: 640, x0: 0, spin: 400, t0: 0, t1: 2120 };
var top = T.pos(clay, 1000);
ok(near(top.y, 620 - 640 + 320) && T.pos(clay, 500).y > top.y && T.pos(clay, 1500).y > top.y, 'a clay rises and falls: the top of the arc at vy/g');
var bot = { kind: 'bottle', p: 'shelf', sh: 1, k: 3, t0: 0, t1: 2000 };
ok(T.pos(bot, 0).sc === 0 && T.pos(bot, 1000).sc === 1 && near(T.pos(bot, 1000).x, T.slotX(3)) && near(T.pos(bot, 1000).y, T.SHELVES[1] - 46), 'a bottle pops up on its shelf and stands still');
ok(T.pos(bot, 1950).sc < 0.5, 'and hides again at the end');
var tin = { kind: 'tin', p: 'rail', row: 1, v: 200, t0: 0, t1: 6000 };
ok(near(T.pos(tin, 1000).x, T.W + 90 - 200) && T.pos(tin, 1000).y === T.RAILS[1].y, 'a tin target rides its rail (rail 2 goes left)');

/* ---------------------------------------------------------------- hits and scores */
function game(seats) { var E = T.newGame(seats || ['a', 'b'], { rounds: 4, secs: 45 }, 'g1'); T.startRound(E, 0); return E; }
var E = game();
ok(E.scenes.length === 4 && E.scenes.slice().sort().join() === T.SCENES.slice().sort().join(), 'four rounds: every scene once, in a shuffled order', E.scenes);
var E6 = T.newGame(['a'], { rounds: 6, secs: 45 }, 'g6');
ok(E6.scenes.length === 6 && E6.scenes[4] === E6.scenes[0] && E6.scenes[5] === E6.scenes[1], 'six rounds: the scenes come round again', E6.scenes);
ok(JSON.stringify(T.newGame(['a'], {}, 'x').scenes) === JSON.stringify(T.newGame(['a'], {}, 'x').scenes), 'the order of the scenes is seeded too');
/* a hand-made round: targets we know */
function setTargets(E, list) { list.forEach(function (t, i) { t.id = i + 1; }); E.targets = list; }
function duckAt(x, y, t0, kind) { return { kind: kind || 'duck', p: 'fly', s: 1, v: 100, y0: y, a: 0, f: 0.5, ph: 0, c: 0, t0: t0 - 1000 * (x + 80) / 100, t1: t0 + 20000 }; }
E = game(['a', 'b']);
setTargets(E, [duckAt(300, 200, 5000), duckAt(600, 300, 5000), duckAt(800, 100, 5000, 'dgold'), duckAt(450, 420, 5000, 'dove'),
               duckAt(100, 100, 5000), duckAt(200, 450, 5000), duckAt(900, 450, 5000), duckAt(700, 480, 5000), duckAt(50, 300, 5000),
               duckAt(950, 250, 5000), duckAt(500, 130, 5000), duckAt(380, 300, 5000), duckAt(620, 180, 5000), duckAt(860, 330, 5000)]);
var r = T.shoot(E, 'a', 300, 200, 5000);
ok(r.res === 'hit' && r.pts === 100 && r.mult === 1 && r.streak === 1 && r.tg.id === 1, 'a hit in the middle of a duck: +100', r && r.res);
ok(T.shoot(E, 'b', 300, 200, 5000).res === 'miss', 'the same duck can\'t be hit twice: the second shot is a miss');
ok(E.stat.b.miss === 1 && E.stat.b.streak === 0 && E.stat.b.shots === 1, 'the miss is counted');
r = T.shoot(E, 'a', 600 + 37 + T.ASSIST - 1, 300, 5000);
ok(r.res === 'hit' && r.tg.id === 2, 'the edge of the box plus the assist still hits');
r = T.shoot(E, 'a', 600 + 37 + T.ASSIST + 2, 300, 5000);
ok(r.res === 'miss' && E.stat.a.streak === 0, 'just outside is a miss — and it breaks the streak');
var st = E.stat.a;
ok(st.hits === 2 && st.shots === 3 && T.accuracy(st) === 67, 'accuracy: 2 hits of 3 shots = 67%', st);
/* a streak: ×2 from the third hit, ×3 from the sixth */
var order = [5, 6, 7, 8, 9, 10, 11, 12], want = [1, 1, 2, 2, 2, 3, 3, 3], got = [];
order.forEach(function (id) { var t = E.targets[id - 1], p = T.pos(t, 6000); got.push(T.shoot(E, 'b', p.x, p.y, 6000).mult); });
ok(JSON.stringify(got) === JSON.stringify(want), 'the multiplier: ×1 ×1 ×2 ×2 ×2 ×3 ×3 ×3 for 8 hits in a row', got);
ok(E.stat.b.best === 8 && E.stat.b.score === 100 * (1 + 1 + 2 + 2 + 2 + 3 + 3 + 3), 'best streak 8, the score adds up (1700)', E.stat.b);
ok([0, 1, 2, 3, 5, 6, 8, 9, 11, 12, 30].map(T.mult).join() === '1,1,1,2,2,3,3,4,4,5,5', 'Tir.mult: ×2 from 3, ×3 from 6, ×4 from 9, ×5 from 12 and no more');
/* golden */
var g = E.targets[2], gp = T.pos(g, 6000);
r = T.shoot(E, 'a', gp.x, gp.y, 6000);
ok(r.res === 'gold' && r.pts === 500 && E.stat.a.gold === 1, 'the golden duck: +500 (×5)');
/* penalty: costs points, breaks the streak, never below zero */
var before = E.stat.b.score, dv = T.pos(E.targets[3], 6000);
r = T.shoot(E, 'b', dv.x, dv.y, 6000);
ok(r.res === 'bad' && r.pts === -250 && E.stat.b.score === before - 250 && E.stat.b.streak === 0 && E.stat.b.pen === 1, 'the dove: −250 and the streak is gone', r && r.pts);
var E2 = game(['z']);
setTargets(E2, [duckAt(400, 300, 3000, 'dove')]);
r = T.shoot(E2, 'z', 400, 300, 3000);
ok(r.res === 'bad' && r.pts === 0 && E2.stat.z.score === 0, 'a penalty with no points to lose takes nothing (the score never goes below zero)');
/* the nearest target wins when boxes overlap */
var E3 = game(['q']);
setTargets(E3, [duckAt(500, 300, 3000), duckAt(540, 300, 3000, 'dove')]);
r = T.shoot(E3, 'q', 530, 300, 3000);
ok(r.res === 'bad' && r.tg.id === 2, 'overlapping targets: the one nearer the crosshair is hit (the dove, −250)');
/* a hidden bottle can't be hit; a half-risen one can't either */
var E4 = game(['q']);
setTargets(E4, [{ kind: 'bottle', p: 'shelf', sh: 0, k: 2, t0: 1000, t1: 3000 }]);
var bp = T.pos(E4.targets[0], 2000);
ok(T.shoot(E4, 'q', bp.x, bp.y, 1050).res === 'miss' && T.shoot(E4, 'q', bp.x, bp.y, 2000).res === 'hit', 'a bottle only counts once it is up (not in the first frames of popping up)');
/* the past: the judge looks at where the target was */
var E5 = game(['q']);
setTargets(E5, [duckAt(300, 200, 5000)]);
var then = T.pos(E5.targets[0], 5000);
ok(T.hitAt(E5.targets, then.x, then.y, 5000) && !T.hitAt(E5.targets, then.x, then.y, 6500), 'a moving duck: hit where it was at that moment, not 1.5 s later');
/* reaction time: from the moment the target is on screen */
var E7 = game(['q']);
setTargets(E7, [{ kind: 'duck', p: 'fly', s: 1, v: 200, y0: 200, a: 0, f: 0.5, ph: 0, c: 0, t0: 1000, t1: 9000 }]);
var appear = T.appear(E7.targets[0]), p7 = T.pos(E7.targets[0], appear + 600);
r = T.shoot(E7, 'q', p7.x, p7.y, appear + 600);
ok(r.react === 600 && T.reaction(E7.stat.q) === 600 && E7.stat.q.fast === 600, 'reaction time: 600 ms after the duck came on screen');

/* ---------------------------------------------------------------- rounds, standings */
var R = T.newGame(['a', 'b', 'c'], { rounds: 2, secs: 45 }, 'rr');
T.startRound(R, 0);
R.stat.a.score = 500; R.rs[0].a.score = 500; R.stat.b.score = 800; R.rs[0].b.score = 800; R.stat.c.score = 500; R.rs[0].c.score = 500;
R.stat.a.hits = 5; R.stat.c.hits = 5;
var sd = T.standings(R);
ok(sd.map(function (x) { return x.id + x.place; }).join() === 'b1,a2,c2', 'standings: by score, a full tie shares the place', sd);
R.stat.c.hits = 6;
ok(T.standings(R).map(function (x) { return x.id; }).join() === 'b,c,a', 'ties broken by hits');
ok(T.winners(R).join() === 'b', 'the winner');
T.startRound(R, 1);
ok(R.round === 1 && R.rs[1].a.score === 0 && R.stat.a.score === 500 && R.targets.length > 10, 'round 2: its own targets and round scores, the total stays');
ok(T.standings(R, 1).every(function (x) { return x.score === 0; }), 'the round\'s standings start at zero');
var Z = T.newGame(['a', 'b'], {}, 'zz'); T.startRound(Z, 0);
ok(T.winners(Z).length === 0, 'nobody scored: no winner');
T.addSeat(Z, 'c');
ok(Z.seats.length === 3 && Z.stat.c.score === 0 && Z.rs[0].c, 'a seat can be added (the remote player)');
T.remove(Z, 'a');
ok(Z.seats.join() === 'b,c', 'a player who leaves loses the seat');
ok(JSON.parse(JSON.stringify(Z)).targets.length === Z.targets.length, 'the game is plain JSON (it survives a TV restart)');

/* ---------------------------------------------------------------- the crosshair on the TV */
var tr = new T.Track(45, 40);
ok(tr.at(0) === null, 'no position yet: nothing to draw');
tr.push(100, 100, 1000);
ok(tr.at(1100).x === 100, 'one sample: it is drawn there');
tr.push(130, 100, 1033); tr.push(160, 100, 1066); tr.push(190, 100, 1100);
ok(near(tr.at(1066 + 45).x, 160) && near(tr.at(1050 + 45).x, 130 + 30 * 17 / 33, 0.01), 'drawn 45 ms in the past, interpolated between the samples');
ok(near(tr.at(1100 + 45 + 20).x, 190 + 30 / 34 * 20, 0.01), 'a little past the newest sample: it keeps moving the same way');
ok(near(tr.at(1100 + 45 + 60).x, 190 + 30 / 34 * 20, 0.01) && tr.at(1100 + 45 + 80).x === 190 && tr.at(1100 + 45 + 500).x === 190, 'after 40 ms it eases back and settles on the newest sample (the phone stopped)');
/* 30 positions a second along a line, with ±10 ms of network jitter, drawn at 60 frames a second */
var tj = new T.Track(45, 40), rnd = T.rng('jitter'), dev = 0, prev = -1, mono = true, t, arr = [];
for (var i = 0; i < 60; i++) { var ts = 1000 + i * 33.3; arr.push({ x: ts * 0.3, at: ts + (rnd() * 20 - 10) + 15 }); }
arr.sort(function (p1, p2) { return p1.at - p2.at; });
var ai = 0;
for (t = 1000; t < 2900; t += 16.7) {            /* frames, with the samples that have arrived by then */
  while (ai < arr.length && arr[ai].at <= t) { tj.push(arr[ai].x, 200, arr[ai].at); ai++; }
  if (t < 1200) { continue; }
  var q = tj.at(t), ideal = (t - 45 - 15) * 0.3;
  if (q.x < prev - 1e-9) { mono = false; }
  prev = q.x; dev = Math.max(dev, Math.abs(q.x - ideal));
}
ok(mono, 'a jittery 30/s stream is drawn moving forward smoothly (never back)');
ok(dev < 6, 'and stays within ' + dev.toFixed(1) + ' units (< 6) of the true line');
var f1 = { x: 0, y: 0 }, f2 = { x: 0, y: 0 };
for (i = 0; i < 10; i++) { T.follow(f1, 100, 0, 10, 40); }
T.follow(f2, 100, 0, 100, 40);
ok(near(f1.x, f2.x, 1e-9) && f1.x > 90, 'the remote\'s follow does not depend on the frame rate (10 × 10 ms = 100 ms)');
tr.push(50, 50, 900);
ok(tr.s[tr.s.length - 1].t > 1100, 'a late sample with an old time is kept in order');
tr.jump(400, 300, 5000);
ok(tr.at(5010).x === 400, 'jump: the crosshair is put there at once');

/* ---------------------------------------------------------------- words */
T.setLang('en');
ok(T.sceneName('ducks') === 'Duck hunt' && T.kindName('lady') === 'lady' && /dove/.test(T.sceneRule('ducks')), 'English names and rules');
T.setLang('ru');
ok(T.sceneName('tin') === 'Жестяной тир' && T.kindName('cat') === 'кот' && /кот/i.test(T.sceneRule('bottles')), 'Russian names and rules');
ok(T.fmt(12500) === '12\u2009500' && T.fmt(-250) === '−250' && T.fmt(80) === '80', 'numbers: 12 500, −250');
ok(T.plural(1, 'раунд', 'раунда', 'раундов') === 'раунд' && T.plural(3, 'раунд', 'раунда', 'раундов') === 'раунда' && T.plural(11, 'раунд', 'раунда', 'раундов') === 'раундов', 'Russian plurals');

console.log('\n' + n + ' checks, ' + bad + ' failed');
process.exit(bad ? 1 : 0);
