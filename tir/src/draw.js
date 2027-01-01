/* «Тир» / Shooting Gallery — the field drawn on one canvas (tir 1.1): the targets, their hit animations, the effects
   of the shots and the crosshairs, in one requestAnimationFrame loop (play.js, Scope). A weak TV browser (LG webOS,
   Samsung Tizen) choked on the DOM version: every target an inline SVG layer with a drop-shadow filter, flapping
   wings animated inside it (repainted every frame), every spark and word a DOM node with its own CSS animation.

   - The canvas covers the stage (1920 x 1080 CSS px) but draws at a lower resolution, by the quality level (Gfx):
     high 1280 x 720, low 960 x 540, min 768 x 432 — the browser scales it up, which nobody sees from the sofa.
   - Every picture (art.js SVG) is rasterised once into a sprite canvas at that resolution, its drop shadow baked in;
     the birds get 8 (low: 6, min: 1) frames of their wings, the cat 6 of its tail.
   - The hit animations and the effects are the CSS keyframes of tir 1.0 evaluated in JS (the same offsets, values and
     timing functions); the effects live in a fixed pool, the words are drawn once into pooled canvases.
   - No allocation per frame: positions are written into reused objects (Tir.posInto, Track.into).
   Sprites appear when their image has loaded (all are started when the gallery opens, during the 4 s intro). */
var Draw = (function () {
  'use strict';
  var D = {}, T = Tir, K = 1920 / T.W, SW = 1920, SH = 1080;
  var RES = [[768, 432], [960, 540], [1280, 720]];
  D.RES = RES;
  var SERIF = '"Rockwell", "Roboto Slab", "Palatino Linotype", Palatino, Georgia, "Times New Roman", serif';
  var SANS = null;
  function sans() {
    if (!SANS) { try { SANS = window.getComputedStyle(document.body).fontFamily || 'sans-serif'; } catch (e) { SANS = 'sans-serif'; } }
    return SANS;
  }
  function now() { return Date.now(); }
  var meas = null;
  function measurer() { return meas || (meas = document.createElement('canvas').getContext('2d')); }

  /* ------------------------------------------------------------ timing functions (CSS) */
  function bezier(x1, y1, x2, y2) {
    var N = 96, xs = new Float32Array(N + 1), ys = new Float32Array(N + 1), i;
    for (i = 0; i <= N; i++) {
      var t = i / N, u = 1 - t;
      xs[i] = 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t;
      ys[i] = 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t;
    }
    return function (x) {
      if (x <= 0) { return 0; }
      if (x >= 1) { return 1; }
      var lo = 0, hi = N;
      while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (xs[mid] < x) { lo = mid; } else { hi = mid; } }
      var k = (x - xs[lo]) / ((xs[hi] - xs[lo]) || 1);
      return ys[lo] + (ys[hi] - ys[lo]) * k;
    };
  }
  var EASE = {
    linear: function (x) { return x; },
    ease: bezier(0.25, 0.1, 0.25, 1), easeIn: bezier(0.42, 0, 1, 1), easeOut: bezier(0, 0, 0.58, 1), easeInOut: bezier(0.42, 0, 0.58, 1),
    fall: bezier(0.5, 0, 1, 1), shard: bezier(0.2, 0.6, 0.5, 1)
  };
  D.EASE = EASE;

  /* ------------------------------------------------------------ keyframes
     An animation: {dur (ms), ease, ox, oy (the transform origin, from the box centre, in box sizes: 0, 0.5 = 50% 100%),
     tf: [[offset, tx, ty, rot (deg), sx, sy, skewX (deg)], …], op: [[offset, opacity], …]}. The timing function works
     per keyframe interval, as in CSS; the first and last keyframes default to none / 1 like an unset property. */
  var ID = [0, 0, 0, 1, 1, 0];
  var ANIM = {
    fall:   { dur: 900, ease: EASE.fall, ox: 0, oy: 0, tf: [[0, 0, 0, 0, 1, 1, 0], [0.15, 0, -14, -14, 1, 1, 0], [1, 0, 620, 210, 1, 1, 0]] },
    burst:  { dur: 220, ease: EASE.easeOut, ox: 0, oy: 0, tf: [[0, 0, 0, 0, 1, 1, 0], [1, 0, 0, 0, 1.7, 1.7, 0]], op: [[0, 1], [1, 0]] },
    smash:  { dur: 220, ease: EASE.easeOut, ox: 0, oy: 0, tf: [[0, 0, 0, 0, 1, 1, 0], [1, 0, 30, 0, 1.3, 0.2, 0]], op: [[0, 1], [1, 0]] },
    knock:  { dur: 900, ease: EASE.easeOut, ox: 0, oy: 0.5, tf: [[0, 0, 0, 0, 1, 1, 0], [0.25, 0, 0, 0, 1, 0.08, 8], [0.8, 0, 0, 0, 1, 0.08, 0], [1, 0, 0, 0, 1, 0.08, 0]], op: [[0, 1], [0.25, 1], [0.8, 1], [1, 0]] },
    flee:   { dur: 900, ease: EASE.easeIn, ox: 0, oy: 0, tf: [[0, 0, 0, 0, 1, 1, 0], [1, 120, -520, 0, 0.6, 0.6, 0]], op: [[0, 1], [1, 0]] },
    jump:   { dur: 900, ease: EASE.easeOut, ox: 0, oy: 0, tf: [[0, 0, 0, 0, 1, 1, 0], [0.3, 0, -150, -16, 1, 1, 0], [1, 200, 80, 30, 1, 1, 0]], op: [[0, 1], [1, 0]] },
    wobble: { dur: 900, ease: EASE.easeOut, ox: 0, oy: 0.5, tf: [[0, 0, 0, 0, 1, 1, 0], [0.2, 0, 0, -14, 1, 1, 0], [0.45, 0, 0, 10, 1, 1, 0], [0.7, 0, 0, -5, 1, 1, 0], [1, 0, 0, 0, 1, 1, 0]], op: [[0, 1], [0.7, 1], [1, 0]] },
    /* effects */
    muzzle: { dur: 350, ease: EASE.easeOut, tf: [[0, 0, 0, 0, 0.3, 0.3, 0], [1, 0, 0, 0, 1.5, 1.5, 0]], op: [[0, 1], [1, 0]] },
    spark:  { dur: 500, ease: EASE.easeOut, tf: [[0, 0, 0, 0, 0.3, 0.3, 0], [1, 0, 0, 0, 1.5, 1.5, 0]], op: [[0, 1], [1, 0]] },
    hole:   { dur: 2600, ease: EASE.linear, op: [[0, 1], [0.7, 1], [1, 0]] },
    puff:   { dur: 700, ease: EASE.easeOut, tf: [[0, 0, 0, 0, 0.3, 0.3, 0], [1, 0, -32, 0, 1.6, 1.6, 0]], op: [[0, 1], [1, 0]] },
    pop:    { dur: 1100, ease: EASE.easeOut, tf: [[0, 0, 0, 0, 0.4, 0.4, 0], [0.14, 0, 0, 0, 1.15, 1.15, 0], [1, 0, -70, 0, 1, 1, 0]], op: [[0, 0], [0.14, 1], [0.7, 1], [1, 0]] },
    banner: { dur: 1300, ease: EASE.easeOut, tf: [[0, 0, 0, 0, 0.4, 0.4, 0], [0.14, 0, 0, 0, 1.15, 1.15, 0], [1, 0, -70, 0, 1, 1, 0]], op: [[0, 0], [0.14, 1], [0.7, 1], [1, 0]] },
    combo:  { dur: 1400, ease: EASE.easeOut, tf: [[0, 0, 0, 0, 0.3, 0.3, 0], [0.18, 0, 0, 3, 1.2, 1.2, 0], [0.75, 0, 0, 0, 1, 1, 0], [1, 0, -40, 0, 1, 1, 0]], op: [[0, 0], [0.18, 1], [0.75, 1], [1, 0]] },
    gold:   { dur: 1000, ease: EASE.easeOut, tf: [[0, 0, 0, 0, 0.2, 0.2, 0], [1, 0, 0, 90, 1.6, 1.6, 0]], op: [[0, 1], [1, 0]] },
    shard:  { dur: 900, ease: EASE.shard, op: [[0, 1], [1, 0]] },
    feather: { dur: 1100, ease: EASE.easeOut, op: [[0, 1], [1, 0]] }
  };
  ANIM.combo.tf[0][3] = -8;
  D.ANIM = ANIM;
  /* the state of an animation at p (0..1) into m = [tx, ty, rot, sx, sy, skew, opacity] */
  function evalAnim(a, p, m) {
    var i, L = a.tf, e;
    if (L) {
      for (i = 1; i < L.length && L[i][0] < p; i++) { /* find the interval */ }
      if (i >= L.length) { i = L.length - 1; }
      var A = L[i - 1], B = L[i], span = B[0] - A[0];
      e = a.ease(span > 0 ? Math.max(0, Math.min(1, (p - A[0]) / span)) : 1);
      for (var k = 0; k < 6; k++) { m[k] = A[k + 1] + (B[k + 1] - A[k + 1]) * e; }
    } else { for (var j = 0; j < 6; j++) { m[j] = ID[j]; } }
    var O = a.op;
    if (O) {
      for (i = 1; i < O.length && O[i][0] < p; i++) { /* find the interval */ }
      if (i >= O.length) { i = O.length - 1; }
      var a0 = O[i - 1], b0 = O[i], sp = b0[0] - a0[0];
      e = a.ease(sp > 0 ? Math.max(0, Math.min(1, (p - a0[0]) / sp)) : 1);
      m[6] = a0[1] + (b0[1] - a0[1]) * e;
    } else { m[6] = 1; }
    return m;
  }
  D.evalAnim = evalAnim;
  var M = [0, 0, 0, 1, 1, 0, 1], RAD = Math.PI / 180;
  function applyM(ctx, m, ox, oy) {
    if (ox || oy) { ctx.translate(ox, oy); }
    if (m[0] || m[1]) { ctx.translate(m[0], m[1]); }
    if (m[2]) { ctx.rotate(m[2] * RAD); }
    if (m[3] !== 1 || m[4] !== 1) { ctx.scale(m[3] || 0.0001, m[4] || 0.0001); }
    if (m[5]) { ctx.transform(1, 0, Math.tan(m[5] * RAD), 1, 0, 0); }
    if (ox || oy) { ctx.translate(-ox, -oy); }
  }

  /* ------------------------------------------------------------ sprites */
  var sprites = {}, scale = RES[1][0] / SW, loading = 0;
  function uri(svg) {
    if (svg.indexOf('xmlns=') < 0) { svg = svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '); }
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  /* key, the SVG, the box (stage px), shadow: [colour, blur, dy] — drawn "meet" into the box as an <img> would */
  function sprite(key, svg, w, h, shadow) {
    var s = sprites[key];
    if (s) { return s; }
    var pad = shadow ? Math.ceil(shadow[1] * 1.6 + Math.abs(shadow[2])) : 2;
    s = sprites[key] = { c: null, w: w, h: h, pad: pad, cw: w + 2 * pad, ch: h + 2 * pad };
    var vb = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg), vw = vb ? +vb[1] : w, vh = vb ? +vb[2] : h;
    var img = new Image(), sc = scale;
    loading++;
    img.onload = function () {
      loading--;
      if (sprites[key] !== s) { return; }
      var c = document.createElement('canvas');
      c.width = Math.max(1, Math.ceil(s.cw * sc)); c.height = Math.max(1, Math.ceil(s.ch * sc));
      var x = c.getContext('2d'), f = Math.min(w / vw, h / vh), dw = vw * f, dh = vh * f;
      if (shadow) { x.shadowColor = shadow[0]; x.shadowBlur = shadow[1] * sc; x.shadowOffsetY = shadow[2] * sc; }
      try { x.drawImage(img, (pad + (w - dw) / 2) * sc, (pad + (h - dh) / 2) * sc, dw * sc, dh * sc); } catch (e) { /* ignore */ }
      s.c = c;
    };
    img.onerror = function () { loading--; };
    img.src = uri(svg);
    return s;
  }
  function canvasSprite(key, w, h, paint) {
    var s = sprites[key];
    if (s) { return s; }
    s = sprites[key] = { c: null, w: w, h: h, pad: 0, cw: w, ch: h };
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w * scale)); c.height = Math.max(1, Math.ceil(h * scale));
    var x = c.getContext('2d');
    x.scale(scale, scale);
    paint(x, w, h);
    s.c = c;
    return s;
  }
  D.loading = function () { return loading; };
  /* draw a sprite centred on the current origin */
  function blit(ctx, s) { if (s && s.c) { ctx.drawImage(s.c, -s.cw / 2, -s.ch / 2, s.cw, s.ch); } }

  /* the wings / the tail: the SVG with those groups turned to a frame of their CSS animation (tir 1.0) */
  function birdFrame(svg, p, pBack) {
    function tf(q) {
      var e = EASE.easeInOut(q), rot = -10 + 42 * e, sy = 1 - 1.7 * e;
      return 'translate(48 46) rotate(' + rot.toFixed(2) + ') scale(1 ' + sy.toFixed(3) + ') translate(-48 -46)';
    }
    return svg.replace('<g class="tr-wing tr-wing--back">', '<g transform="' + tf(pBack) + '">').replace('<g class="tr-wing">', '<g transform="' + tf(p) + '">');
  }
  function restFrame(svg) { return svg.replace('<g class="tr-wing tr-wing--back">', '<g>').replace('<g class="tr-wing">', '<g>'); }
  function tailFrame(svg, p) {
    var rot = -8 + 18 * EASE.easeInOut(p);
    return svg.replace('class="tr-tail"', 'transform="rotate(' + rot.toFixed(2) + ' 86 86)"');
  }
  function tri(u) { u = u - Math.floor(u); return u < 0.5 ? u * 2 : 2 - u * 2; }
  var BIRDS = { duck: 1, dgold: 1, dove: 1, pigeon: 1 };
  function frames() { var q = Gfx.q(); return q >= 2 ? 8 : (q === 1 ? 6 : 1); }
  function shadowOf(kind) { return T.KIND[kind].gold ? ['rgba(255, 220, 90, .9)', 12, 0] : ['rgba(0, 0, 0, .35)', 8, 8]; }
  /* the sprite of a target kind (v: the bottle's colour), frame f of nf */
  function targetSprite(kind, v, f, nf, dead) {
    var Kd = T.KIND[kind], w = Kd.w * K, h = Kd.h * K, key = kind + ':' + v + ':' + (dead ? 'x' : f + '/' + nf);
    if (sprites[key]) { return sprites[key]; }
    var svg = Art.target(kind, { id: v });
    if (BIRDS[kind]) { svg = dead || nf === 1 ? restFrame(svg) : birdFrame(svg, tri(f / nf), tri(f / nf + 0.125)); }
    else if (kind === 'cat' && nf > 1) { svg = tailFrame(svg, tri(f / nf)); }
    return sprite(key, svg, w, h, shadowOf(kind));
  }
  /* every sprite of a scene's kinds, started early so they're ready when the round begins */
  var lastScene = null;
  D.preload = function (scene) {
    var SC = T.SCENE[scene], nf = frames();
    lastScene = scene;
    if (!SC) { return; }
    [SC.normal, SC.gold, SC.pen].forEach(function (kind) {
      var vs = kind === 'bottle' ? [0, 1, 2] : [0];
      vs.forEach(function (v) {
        var n = BIRDS[kind] ? nf : (kind === 'cat' ? (nf > 1 ? 6 : 1) : 1);
        for (var f = 0; f < n; f++) { targetSprite(kind, v, f, n, false); }
        if (BIRDS[kind]) { targetSprite(kind, v, 0, 1, true); }
      });
    });
  };

  /* ------------------------------------------------------------ the canvas */
  function Field(parent, cls) {
    this.c = document.createElement('canvas');
    this.c.className = cls || 'tr-canvas';
    this.c.style.width = SW + 'px'; this.c.style.height = SH + 'px';
    parent.appendChild(this.c);
    this.ctx = this.c.getContext('2d');
    this.fit();
  }
  Field.prototype.fit = function () {
    var r = RES[Gfx.q()];
    if (this.c.width !== r[0]) {
      this.c.width = r[0]; this.c.height = r[1];
      if (r[0] / SW !== scale) { scale = r[0] / SW; sprites = {}; texts.length = 0; if (lastScene) { D.preload(lastScene); } }
    }
    this.s = r[0] / SW;
  };
  Field.prototype.clear = function () {
    var x = this.ctx;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.globalAlpha = 1;
    x.clearRect(0, 0, this.c.width, this.c.height);
    x.setTransform(this.s, 0, 0, this.s, 0, 0);
  };
  D.Field = Field;

  /* a target at p ({x, y, rot, sc, flip}, field units); dying: the time since it was hit (ms) or -1 */
  var DEATH = { clay: 'burst', cgold: 'burst', bottle: 'smash', bgold: 'smash', tin: 'knock', star: 'knock', dove: 'flee', pigeon: 'flee', cat: 'jump', lady: 'wobble' };
  D.deathAnim = function (kind) { return ANIM[DEATH[kind] || 'fall']; };
  Field.prototype.target = function (tg, p, dying, t) {
    var x = this.ctx, kind = tg.kind, nf = 1, f = 0, v = kind === 'bottle' ? tg.id % 3 : 0;
    if (BIRDS[kind] && dying < 0) { nf = frames(); f = Math.floor(((t + tg.id * 113) % 640) / 640 * nf); }
    else if (kind === 'cat' && dying < 0) { nf = frames() > 1 ? 6 : 1; f = Math.floor(((t + tg.id * 97) % 2400) / 2400 * nf); }
    var s = targetSprite(kind, v, f, nf, dying >= 0 && BIRDS[kind]);
    if (!s.c) { return; }
    x.save();
    x.translate(p.x * K, p.y * K);
    if (p.rot) { x.rotate(p.rot * RAD); }
    if (p.sc !== 1 && dying < 0) { x.scale(p.sc || 0.0001, p.sc || 0.0001); }
    if (p.flip) { x.scale(-1, 1); }
    if (dying >= 0) {
      var a = D.deathAnim(kind), m = evalAnim(a, Math.min(1, dying / a.dur), M);
      applyM(x, m, a.ox * s.w, a.oy * s.h);
      x.globalAlpha = Math.max(0, Math.min(1, m[6]));
    }
    blit(x, s);
    x.restore();
  };

  /* the moving stripes of the tin gallery's rails (tir 1.0: a CSS layer per rail) */
  Field.prototype.rails = function (t) {
    var x = this.ctx, q;
    x.fillStyle = 'rgba(60, 40, 10, .7)';
    for (q = 0; q < T.RAILS.length; q++) {
      var R = T.RAILS[q], top = (R.y + 52) * K + 8, off = ((t % 6000) / 6000) * 1920;
      var sh = R.dir > 0 ? off % 60 : 60 - off % 60;
      for (var xx = sh - 60; xx < SW; xx += 60) { x.fillRect(xx, top, 14, 10); }
    }
  };

  /* a crosshair: the picture in the player's colour and their name under it; alpha 0.45 when idle */
  function crossSprite(color) {
    return sprite('cross:' + color, Art.cross().split('var(--pc)').join(color), 110, 110, ['rgba(0, 0, 0, .6)', 6, 0]);
  }
  function tagSprite(name, color) {
    var key = 'tag:' + color + ':' + name;
    if (sprites[key]) { return sprites[key]; }
    var font = '800 28px ' + sans(), m = measurer();
    m.font = font;
    var tw = Math.ceil(m.measureText(name).width), w = tw + 28, h = 38, pad = 12;
    return canvasSprite(key, w + 2 * pad, h + 2 * pad, function (x) {
      x.shadowColor = 'rgba(0, 0, 0, .35)'; x.shadowBlur = 10 * scale; x.shadowOffsetY = 4 * scale;
      x.fillStyle = color;
      roundRect(x, pad, pad, w, h, h / 2); x.fill();
      x.shadowColor = 'rgba(0, 0, 0, 0)';
      x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillStyle = 'rgba(0, 0, 0, .35)'; x.fillText(name, pad + w / 2, pad + h / 2 + 3);
      x.fillStyle = '#fff'; x.fillText(name, pad + w / 2, pad + h / 2 + 1);
    });
  }
  function roundRect(x, l, t, w, h, r) {
    x.beginPath();
    x.moveTo(l + r, t); x.lineTo(l + w - r, t); x.arc(l + w - r, t + r, r, -Math.PI / 2, 0); x.lineTo(l + w, t + h - r);
    x.arc(l + w - r, t + h - r, r, 0, Math.PI / 2); x.lineTo(l + r, t + h); x.arc(l + r, t + h - r, r, Math.PI / 2, Math.PI);
    x.lineTo(l, t + r); x.arc(l + r, t + r, r, Math.PI, Math.PI * 1.5); x.closePath();
  }
  Field.prototype.cross = function (p, color, name, alpha) {
    var x = this.ctx, s = crossSprite(color), tg = tagSprite(name, color), px = p.x * K, py = p.y * K;
    x.globalAlpha = alpha;
    if (s.c) { x.drawImage(s.c, px - s.cw / 2, py - s.ch / 2, s.cw, s.ch); }
    if (tg.c) { x.drawImage(tg.c, px - tg.cw / 2, py + 50 - 12, tg.cw, tg.ch); }
    x.globalAlpha = 1;
  };
  D.warm = function (color, name) { crossSprite(color); if (name) { tagSprite(name, color); } };

  /* ------------------------------------------------------------ effects
     A fixed pool; put() takes a free slot (or the oldest one). Kinds as in tir 1.0 (the class names of its DOM nodes). */
  var POOL = 72, pool = [], texts = [];
  for (var pi = 0; pi < POOL; pi++) { pool.push({ on: false, kind: '', x: 0, y: 0, t0: 0, a: null, s: null, dx: 0, dy: 0, r: 0, ox: 0, oy: 0 }); }
  var SHARD = [[-130, -110, -220], [120, -140, 260], [-60, 150, 180], [90, 120, -160], [10, -170, 90], [-150, 40, 300], [160, 30, -300]];
  function slot() {
    var best = pool[0];
    for (var i = 0; i < POOL; i++) { if (!pool[i].on) { return pool[i]; } if (pool[i].t0 < best.t0) { best = pool[i]; } }
    return best;
  }
  function radial(color0, stops) {
    return function (x, w, h) {
      var g = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      for (var i = 0; i < stops.length; i++) { g.addColorStop(stops[i][0], stops[i][1]); }
      x.fillStyle = g; x.beginPath(); x.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2); x.fill();
    };
  }
  function fxSprite(kind, color, gold) {
    var key = 'fx:' + kind + ':' + (color || '') + (gold ? ':g' : '');
    if (sprites[key]) { return sprites[key]; }
    if (kind === 'muzzle') {
      return canvasSprite(key, 112, 112, function (x) {
        radial(null, [[0, 'rgba(255, 250, 220, .95)'], [0.45, 'rgba(255, 200, 90, .5)'], [1, 'rgba(255, 160, 60, 0)']])(x, 112, 112);
        x.strokeStyle = color; x.lineWidth = 6; x.beginPath(); x.arc(56, 56, 53, 0, Math.PI * 2); x.stroke();
      });
    }
    if (kind === 'hole') { return canvasSprite(key, 18, 18, radial(null, [[0, '#0a0604'], [0.45, '#0a0604'], [0.55, 'rgba(60, 30, 10, .8)'], [0.72, 'rgba(0, 0, 0, 0)'], [1, 'rgba(0, 0, 0, 0)']])); }
    if (kind === 'puff') { return canvasSprite(key, 80, 80, radial(null, [[0, 'rgba(230, 210, 180, .7)'], [1, 'rgba(230, 210, 180, 0)']])); }
    if (kind === 'spark') { return canvasSprite(key, 140, 140, radial(null, [[0, 'rgba(255, 255, 255, .95)'], [0.3, 'rgba(255, 230, 150, .6)'], [1, 'rgba(255, 200, 90, 0)']])); }
    if (kind === 'gold') {
      return canvasSprite(key, 220, 220, function (x) {
        x.fillStyle = 'rgba(255, 220, 90, .9)';
        for (var a = 0; a < 360; a += 30) {
          x.beginPath(); x.moveTo(110, 110); x.arc(110, 110, 110, (a - 90) * RAD, (a - 82) * RAD); x.closePath(); x.fill();
        }
      });
    }
    if (kind === 'shard') {
      return canvasSprite(key, 14, 32, function (x) { x.fillStyle = gold ? 'rgba(255, 215, 90, .9)' : 'rgba(120, 200, 140, .85)'; roundRect(x, 0, 0, 14, 32, 4); x.fill(); });
    }
    if (kind === 'chip') {
      return canvasSprite(key, 28, 16, function (x) { x.fillStyle = gold ? '#f6c431' : '#e06a22'; x.beginPath(); x.ellipse ? x.ellipse(14, 8, 14, 8, 0.3, 0, Math.PI * 2) : x.arc(14, 8, 8, 0, Math.PI * 2); x.fill(); });
    }
    if (kind === 'feather') {
      return canvasSprite(key, 12, 32, function (x) { x.fillStyle = '#a27c52'; x.beginPath(); x.ellipse ? x.ellipse(6, 16, 6, 16, 0, 0, Math.PI * 2) : x.arc(6, 16, 6, 0, Math.PI * 2); x.fill(); });
    }
    return null;
  }
  /* a word drawn once into a canvas of its own (pooled): size, colour, the shadows of tir 1.0's text-shadow */
  function textSprite(text, style, pc) {
    var st = { pop: [56, '#fff', [[0, 8, 14, 'rgba(0, 0, 0, .6)'], [0, 4, 0, pc], [0, 0, 0, pc]], SERIF, 0, null],
               gold: [72, '#ffd23f', [[0, 8, 14, 'rgba(0, 0, 0, .6)'], [0, 4, 0, pc], [0, 0, 0, pc]], SERIF, 0, null],
               bad: [56, '#ff6b5e', [[0, 8, 14, 'rgba(0, 0, 0, .6)'], [0, 4, 0, '#5a0a06']], SERIF, 0, null],
               combo: [60, '#ffd23f', [[0, 10, 18, 'rgba(0, 0, 0, .6)'], [0, 5, 0, '#7a2a14']], SERIF, 0.04, null],
               banner: [44, '#fff', [], null, 0, '#b8281c'] }[style];
    var size = st[0], font = '900 ' + size + 'px ' + (st[3] || sans());
    var m = measurer();
    m.font = font;
    var tw = Math.ceil(m.measureText(text).width + st[4] * size * text.length);
    var w = Math.min(560, st[5] ? 440 : tw + 60), h = Math.ceil(size * 1.2) + (st[5] ? 8 : 40);
    /* a pool of canvases of one size (560 x 140 stage px), made once and never resized: a new or resized canvas
       costs the TV a new GPU surface */
    var c = null, TW = 560, TH = 140;
    if (texts.length >= 24) { c = texts.shift(); } else { c = document.createElement('canvas'); c.width = Math.ceil(TW * scale); c.height = Math.ceil(TH * scale); }
    texts.push(c);
    var x = c.getContext('2d');
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, c.width, c.height);
    x.save();
    x.setTransform(scale, 0, 0, scale, 0, 0);
    x.translate((TW - w) / 2, (TH - h) / 2);
    if (st[5]) { x.fillStyle = st[5]; roundRect(x, 0, 0, w, h, 14); x.fill(); }
    x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle';
    var cx = w / 2, cy = st[5] ? h / 2 : 20 + size * 0.6;
    if (st[4] && 'letterSpacing' in x) { x.letterSpacing = (st[4] * size) + 'px'; }
    for (var i = 0; i < st[2].length; i++) {
      var sh = st[2][i];
      x.fillStyle = sh[3];
      if (sh[2]) {            /* a blurred shadow: the canvas shadow of the text (the text itself ends up under the rest) */
        x.shadowColor = sh[3]; x.shadowBlur = sh[2] * scale; x.shadowOffsetX = sh[0] * scale; x.shadowOffsetY = sh[1] * scale;
        x.fillText(text, cx, cy);
        x.shadowColor = 'rgba(0, 0, 0, 0)'; x.shadowBlur = 0; x.shadowOffsetX = 0; x.shadowOffsetY = 0;
      } else { x.fillText(text, cx + sh[0], cy + sh[1]); }
    }
    x.fillStyle = st[1];
    x.fillText(text, cx, cy);
    x.restore();
    return { c: c, w: TW, h: TH, pad: 0, cw: TW, ch: TH, dy: st[5] ? -30 + h / 2 : 0.6 * size - 40 };
  }
  /* put an effect: kind (muzzle, hole, puff, spark, gold, shard, chip, feather, pop, banner, combo), at (x, y) stage
     px; i: the particle's index (its direction); o: {color, gold, text, style} */
  D.put = function (kind, x, y, i, o) {
    o = o || {};
    var e = slot(), a = ANIM[kind === 'chip' ? 'shard' : kind];
    e.on = true; e.kind = kind; e.x = x; e.y = y; e.t0 = now(); e.a = a; e.dx = 0; e.dy = 0; e.r = 0; e.oy = 0;
    if (kind === 'pop' || kind === 'banner' || kind === 'combo') {
      e.s = textSprite(o.text || '', kind === 'pop' ? (o.style || 'pop') : kind, o.color || '#fff');
      e.oy = e.s.dy;
    } else { e.s = fxSprite(kind, o.color, o.gold); }
    if (kind === 'shard' || kind === 'chip' || kind === 'feather') {
      var d = SHARD[i % SHARD.length];
      e.dx = d[0]; e.dy = d[1] + (kind === 'feather' ? 180 : 0); e.r = d[2];
    }
    return e;
  };
  D.count = function (kind) { var n = 0, t = now(); for (var i = 0; i < POOL; i++) { if (pool[i].on && (!kind || pool[i].kind === kind) && t - pool[i].t0 < pool[i].a.dur) { n++; } } return n; };
  D.clearFx = function () { for (var i = 0; i < POOL; i++) { pool[i].on = false; } };
  D.live = function () { for (var i = 0; i < POOL; i++) { if (pool[i].on) { return true; } } return false; };
  Field.prototype.fx = function (t) {
    var x = this.ctx;
    for (var i = 0; i < POOL; i++) {
      var e = pool[i];
      if (!e.on) { continue; }
      var age = t - e.t0;
      if (age >= e.a.dur || age < 0) { e.on = false; continue; }
      var p = age / e.a.dur, m = evalAnim(e.a, p, M), s = e.s;
      if (!s || !s.c) { continue; }
      x.save();
      x.translate(e.x, e.y);
      if (e.dx || e.dy || e.r) {
        var q = e.a.ease(p);
        x.translate(e.dx * q, e.dy * q);
        x.rotate(e.r * q * RAD);
      }
      if (e.oy) { x.translate(0, e.oy); }
      applyM(x, m, 0, 0);
      x.globalAlpha = Math.max(0, Math.min(1, m[6]));
      blit(x, s);
      x.restore();
    }
  };
  return D;
})();
