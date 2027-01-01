/* gfx.js — graphics quality for weak TV browsers (kit 1.5): a quality level, a frame-time monitor that steps it
   down when frames are slow, a hidden fps overlay and a small telemetry record posted to the game's own hub.
   Copied into a game's src/ (like party.js); load it after tvkit.js and party.js, before the game's own scripts.

   Levels (body class gfx-high / gfx-low / gfx-min, html[data-gfx]):
     high — every picture and effect, decorative motion in the background
     low  — the same pictures, no endless decorative motion (a still background), fewer particles, the canvas of a
            game drawn at a lower resolution
     min  — the fewest moving things: short effects only, fewest particles, the lowest canvas resolution
   Mode (TV.store 'gfx'): 'auto' (default) | 'high' | 'low' | 'min'. Auto starts at 'low' on a TV (webOS / Tizen) and
   at 'high' in a desktop browser, then steps down (never up) when the frames measured in a game scene are slow:
   two windows of ~1.5 s in a row of the same scene with fewer than 38 fps or a 90th percentile over 45 ms (a scene
   seen in short bursts, like a shot in Battleship, counts its bursts: a window of 1 s or more is judged when the
   scene changes).

   Gfx.init({game, version})            once, after TV.init
   Gfx.level() -> 'high'|'low'|'min'    Gfx.q() -> 2|1|0     Gfx.at('low') -> level >= low
   Gfx.mode() / Gfx.setMode(m)          Gfx.onChange(fn(level))
   Gfx.scene(name)                      the scene being measured ('home', 'battle', 'ducks'…); null stops measuring
   Gfx.frame(t)                         feed frames from the game's own requestAnimationFrame loop (no second loop)
   Gfx.watch(ms)                        measure with Gfx's own loop for ms (a game without a loop: during an effect)
   Gfx.overlay(on?)                     the fps overlay; also three presses of 0 (or Blue) within 2 s, or ?perf=1
   Gfx.report()                         the telemetry record (what is posted to POST <hub>/perf every ~45 s)
   Nothing personal is sent: the game, its version, the platform and user agent, the window size, the quality mode
   and level, and per scene the number of frames, fps and frame-time percentiles. */
var Gfx = (function () {
  'use strict';
  var G = {};
  var NAMES = ['min', 'low', 'high'];
  var o = { game: '', version: '' };
  var mode = 'auto', lv = 2, start = 2, inited = false, listeners = [];
  var sid = Math.random().toString(36).slice(2, 10);
  var t0 = Date.now(), changes = [];

  function now() { return Date.now(); }
  function platform() { return (window.TV && TV.platform) || 'browser'; }
  function apply() {
    var b = document.body, h = document.documentElement;
    if (b) {
      for (var i = 0; i < NAMES.length; i++) { b.classList.toggle('gfx-' + NAMES[i], i === lv); }
    }
    if (h) { h.setAttribute('data-gfx', NAMES[lv]); }
  }
  function set(n, why) {
    n = Math.max(0, Math.min(2, n));
    if (n === lv) { return; }
    changes.push({ at: Math.round((now() - t0) / 1000), from: NAMES[lv], to: NAMES[n], why: why || '' });
    if (changes.length > 12) { changes.shift(); }
    lv = n;
    apply();
    win.reset(); bad = {}; cool = now() + 3000;
    for (var i = 0; i < listeners.length; i++) { try { listeners[i](NAMES[lv]); } catch (e) { /* ignore */ } }
    paintOverlay();
  }
  function fromMode(m) {
    if (m === 'high') { return 2; }
    if (m === 'low') { return 1; }
    if (m === 'min') { return 0; }
    return start;
  }

  G.init = function (opts) {
    opts = opts || {};
    o.game = opts.game || (window.TV && TV.config && TV.config().id) || '';
    o.version = opts.version || '';
    start = platform() === 'browser' ? 2 : 1;
    var m = window.TV && TV.store ? TV.store.get('gfx', 'auto') : 'auto';
    var q = /[?&]gfx=(auto|high|low|min)/.exec(window.location.search || '');
    if (q) { m = q[1]; }
    mode = /^(auto|high|low|min)$/.test(m) ? m : 'auto';
    lv = fromMode(mode);
    inited = true;
    apply();
    if (/[?&]perf=1/.test(window.location.search || '')) { G.overlay(true); }
    document.addEventListener('keydown', onKey, true);
    setInterval(post, POST_MS);
    return G;
  };
  G.level = function () { return NAMES[lv]; };
  G.q = function () { return lv; };
  G.at = function (name) { return lv >= NAMES.indexOf(name); };
  G.mode = function () { return mode; };
  G.MODES = ['auto', 'high', 'low', 'min'];
  G.setMode = function (m) {
    if (G.MODES.indexOf(m) < 0) { return; }
    mode = m;
    if (window.TV && TV.store) { TV.store.set('gfx', m); }
    set(fromMode(m), 'setting');
    paintOverlay();
  };
  G.onChange = function (fn) { listeners.push(fn); };

  /* ---------------------------------------------------------------- frames
     A window of ~2 s of frame gaps (ms) decides auto; every scene keeps a histogram (1 ms bins up to 250 ms) for
     the overlay and the telemetry. No allocation per frame. */
  var BINS = 251;
  function Hist() { this.h = new Uint16Array(BINS); this.n = 0; this.ms = 0; this.worst = 0; }
  Hist.prototype.add = function (d) { var k = d < BINS - 1 ? Math.round(d) : BINS - 1; if (this.h[k] < 65535) { this.h[k]++; } this.n++; this.ms += d; if (d > this.worst) { this.worst = d; } };
  Hist.prototype.reset = function () { for (var i = 0; i < BINS; i++) { this.h[i] = 0; } this.n = 0; this.ms = 0; this.worst = 0; };
  Hist.prototype.pct = function (p) {
    var want = this.n * p / 100, c = 0;
    for (var i = 0; i < BINS; i++) { c += this.h[i]; if (c >= want && c > 0) { return i; } }
    return 0;
  };
  Hist.prototype.fps = function () { return this.ms > 0 ? this.n * 1000 / this.ms : 0; };
  Hist.prototype.sum = function () {
    return { frames: this.n, secs: Math.round(this.ms / 100) / 10, fps: Math.round(this.fps() * 10) / 10,
             p50: this.pct(50), p90: this.pct(90), p99: this.pct(99), worst: Math.round(this.worst) };
  };
  var win = new Hist(), scenes = {}, sceneName = null, last = 0, fedAt = 0, bad = {}, cool = 0, fresh = 0;
  var SLOW_FPS = 38, SLOW_P90 = 45, WIN_MS = 1500;

  function add(t) {
    if (!sceneName && !overlayOn) { last = 0; return; }
    if (last) {
      var d = t - last;
      if (d > 0 && d < 1000 && now() >= fresh) {     /* a gap of a second or more: the page was hidden or busy building a screen */
        if (sceneName) { (scenes[sceneName] || (scenes[sceneName] = new Hist())).add(d); }
        ov.add(d);
        if (now() >= cool) { win.add(d); if (win.ms >= WIN_MS) { judge(); } }
      }
    }
    last = t;
  }
  function judge() {
    var slow = win.fps() < SLOW_FPS || win.pct(90) > SLOW_P90, k = sceneName || '-';
    var f = Math.round(win.fps());
    win.reset();
    bad[k] = slow ? (bad[k] || 0) + 1 : 0;
    if (mode === 'auto' && bad[k] >= 2 && lv > 0) { set(lv - 1, 'slow ' + f + ' fps in ' + k); }
  }
  G.frame = function (t) { fedAt = now(); add(t); };
  G.scene = function (name) {
    if (name === sceneName) { return; }
    if (win.ms >= 1000) { judge(); }
    sceneName = name || null;
    win.reset(); last = 0;
    fresh = now() + 400;                         /* the first frames of a new scene are the screen being built */
    if (sceneName) { G.watch(4000); }
  };
  G.sceneName = function () { return sceneName; };

  /* Gfx's own loop, only while something is being measured and the game isn't feeding frames */
  var until = 0, running = false;
  var raf = window.requestAnimationFrame || function (f) { return setTimeout(function () { f(now()); }, 16); };
  function loop(t) {
    if (!(now() < until || overlayOn)) { running = false; last = 0; return; }
    raf(loop);
    if (now() - fedAt > 200) { add(t); }
  }
  G.watch = function (ms) {
    until = Math.max(until, now() + (ms || 3000));
    if (!running) { running = true; last = 0; raf(loop); }
  };
  /* a look every 20 s at the current scene (a game without a loop of its own) */
  setInterval(function () { if (sceneName && now() - fedAt > 1000) { G.watch(2500); } }, 20000);

  /* ---------------------------------------------------------------- overlay */
  var overlayOn = false, ovEl = null, ov = new Hist(), ovTimer = null;
  function paintOverlay() {
    if (!ovEl) { return; }
    var s = ov.sum();
    ovEl.textContent = (ov.n ? s.fps.toFixed(0) + ' fps · p50 ' + s.p50 + ' · p90 ' + s.p90 + ' ms' : '— fps') + '  ·  ' +
      NAMES[lv] + (mode === 'auto' ? ' (auto)' : '') + (sceneName ? '  ·  ' + sceneName : '');
    ov.reset();
  }
  G.overlay = function (on) {
    overlayOn = on === undefined ? !overlayOn : !!on;
    if (overlayOn && !ovEl) {
      ovEl = document.createElement('div');
      ovEl.className = 'gfx-overlay';
      ovEl.setAttribute('style', 'position:fixed;left:8px;top:8px;z-index:100000;padding:6px 12px;border-radius:8px;' +
        'background:rgba(0,0,0,.72);color:#9f9;font:700 22px/1.2 monospace;pointer-events:none;white-space:nowrap');
      document.body.appendChild(ovEl);
    }
    if (ovEl) { ovEl.style.display = overlayOn ? '' : 'none'; }
    clearInterval(ovTimer);
    if (overlayOn) { ov.reset(); ovTimer = setInterval(paintOverlay, 1000); paintOverlay(); G.watch(1000); }
    return overlayOn;
  };
  var keys = [];
  function onKey(ev) {
    var c = ev.keyCode || 0;
    if (c === 96) { c = 48; }
    if (c !== 48 && c !== 406) { keys.length = 0; return; }
    var t = now();
    keys.push(t);
    while (keys.length && t - keys[0] > 2000) { keys.shift(); }
    if (keys.length >= 3) { keys.length = 0; G.overlay(); }
  }

  /* ---------------------------------------------------------------- telemetry */
  var POST_MS = 45000, posted = -1, off = false;
  G.report = function () {
    var sc = {}, k, total = 0;
    for (k in scenes) { if (scenes.hasOwnProperty(k) && scenes[k].n) { sc[k] = scenes[k].sum(); total += scenes[k].n; } }
    return { sid: sid, game: o.game, version: o.version, platform: platform(), ua: String(navigator.userAgent || '').slice(0, 240),
             screen: (window.innerWidth || 0) + 'x' + (window.innerHeight || 0) + '@' + (window.devicePixelRatio || 1),
             mode: mode, level: NAMES[lv], start: NAMES[start], changes: changes.slice(0), scenes: sc, frames: total,
             uptime: Math.round((now() - t0) / 1000) };
  };
  function hubUrl() {
    try { return window.Party && Party.url ? String(Party.url()).replace(/\/+$/, '') : ''; } catch (e) { return ''; }
  }
  function post() {
    if (off || !inited) { return; }
    var r = G.report(), base = hubUrl();
    if (!r.frames || r.frames === posted || !/^https?:\/\//.test(base)) { return; }
    posted = r.frames;
    try {
      var x = new XMLHttpRequest();
      x.open('POST', base + '/perf', true);
      x.timeout = 5000;
      x.setRequestHeader('Content-Type', 'text/plain;charset=UTF-8');      /* a CORS simple request, as party.js */
      x.onreadystatechange = function () { if (x.readyState === 4 && (x.status === 404 || x.status === 405)) { off = true; } };
      x.send(JSON.stringify(r));
    } catch (e) { /* ignore */ }
  }
  G.post = post;
  return G;
})();
