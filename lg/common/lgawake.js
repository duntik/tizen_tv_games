/* lgawake.js — keeping an LG TV awake while people play, and only then (the LG side of shell/src/Awake.cs). ES5.
 * One file for both sides: window.LGAwake in a page (lg.js, LG Lab), require('./lgawake') in the service (main.js).
 *
 * The rule, as on Samsung: every real human action (a phone answer/button/vote/typing/aim, a new player, a remote
 * key, the Magic Remote) opens or extends a 10-minute window. Inside it the TV is kept awake; 10 minutes after the
 * last human action it is let go, so the TV's screensaver (OLED protection) comes as usual when everybody has left.
 * A game that moves on by itself, open phone streams and reconnects keep nothing awake.
 *
 *   new LGAwake.Window({now, log, windowMs, onChange})
 *     .human(why)          a person did something: the window opens or is extended (counted)
 *     .seen(at, why)       a human action that happened at time `at` elsewhere (the service's phone timestamps in the
 *                          page, the page's remote keys in the service): extends the window to at + 10 min, not counted
 *     .game(why)           the game moved on by itself: never extends the window (logged at most once a minute)
 *     .active()            somebody acted in the last 10 minutes
 *     .tick()              closes the window when it is over (logs "window end"); returns active()
 *     .status()            {active, lastHumanAgo, leftMs, why, humans, kinds, starts, ends, minutes}
 *
 *   new LGAwake.Media({document, src, size, log, now})      page only: the media keep-alive
 *     A muted, silent (no audio track), looping black clip in a <video> over the whole window at opacity 0.01, under
 *     the page: webOS does not start its screensaver while a video plays full screen (LG's screensaver guide; the
 *     YouTube ports keep their <video> at the window size for the same reason). size 'tiny' (16 px) is for LG Lab's
 *     comparison only: a windowed video gets the PIG screensaver. Hardware decoding of a 320x180 clip costs ~nothing.
 *     .start(why) .stop(why) .check() (every few seconds: restarts a stalled clip) .status()
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.LGAwake = factory(); }
})(typeof window !== 'undefined' ? window : this, function () {
  'use strict';
  var WINDOW_MINUTES = 10;
  var WINDOW_MS = WINDOW_MINUTES * 60 * 1000;
  var IGNORED_LOG_MS = 60000;
  var MAX_KINDS = 24;

  function nowMs() { return Date.now(); }
  function noop() {}

  /* ------------------------------------------------------------------ the 10-minute window */
  function Window(o) {
    o = o || {};
    this.now = o.now || nowMs;
    this.log = o.log || noop;
    this.windowMs = o.windowMs || WINDOW_MS;
    this.onChange = o.onChange || noop;
    this.lastHuman = 0;
    this.inWindow = false;
    this.why = null;
    this.humans = 0;
    this.kinds = {};
    this.starts = 0;
    this.ends = 0;
    this.lastIgnoredLog = 0;
  }
  Window.prototype.active = function () {
    return this.lastHuman > 0 && this.now() - this.lastHuman < this.windowMs;
  };
  Window.prototype.extend = function (at, why) {
    if (!(at > this.lastHuman)) { return; }
    this.lastHuman = at;
    this.why = why;
    if (!this.inWindow && this.active()) {
      this.inWindow = true;
      this.starts++;
      this.log('awake: window start (' + why + '): the TV is kept awake until ' + Math.round(this.windowMs / 60000) + ' min after the last action');
      this.onChange(true, why);
    }
  };
  Window.prototype.human = function (why) {
    why = String(why || 'human');
    this.humans++;
    var kind = why.split(/[:\s]/)[0] || why;
    if (this.kinds[kind] !== undefined || Object.keys(this.kinds).length < MAX_KINDS) { this.kinds[kind] = (this.kinds[kind] || 0) + 1; }
    this.extend(this.now(), why);
  };
  Window.prototype.seen = function (at, why) {
    at = Number(at);
    if (!at || at > this.now() + 5000) { return; }     /* nothing, or from the future (a clock step): ignored */
    this.extend(Math.min(at, this.now()), String(why || 'seen'));
  };
  Window.prototype.game = function (why) {
    if (this.active()) { return; }
    var t = this.now();
    if (!this.lastIgnoredLog || t - this.lastIgnoredLog >= IGNORED_LOG_MS) {
      this.lastIgnoredLog = t;
      this.log('awake: game event ignored (' + why + '): no human action in the last ' + Math.round(this.windowMs / 60000) + ' min');
    }
  };
  Window.prototype.tick = function () {
    var on = this.active();
    if (this.inWindow && !on) {
      this.inWindow = false;
      this.ends++;
      this.log('awake: window end: no human action for ' + Math.round(this.windowMs / 60000) + ' min; the TV may start its screensaver as usual');
      this.onChange(false, 'timeout');
    }
    return on;
  };
  Window.prototype.status = function () {
    var t = this.now(), on = this.active();
    return { active: on, minutes: Math.round(this.windowMs / 60000), lastHumanAgo: this.lastHuman ? t - this.lastHuman : null,
             leftMs: on ? this.windowMs - (t - this.lastHuman) : 0, why: this.why, humans: this.humans, kinds: this.kinds,
             starts: this.starts, ends: this.ends };
  };

  /* ------------------------------------------------------------------ the media keep-alive (page only) */
  var STALL_MS = 15000, RETRY_MS = 30000;
  function Media(o) {
    o = o || {};
    this.doc = o.document || (typeof document !== 'undefined' ? document : null);
    /* the clip: H.264 in MP4 (what webOS decodes in hardware), then VP9 in WebM (desktop Chromium, tests) */
    this.src = o.src || ['lg-awake.mp4', 'lg-awake.webm'];
    this.size = o.size === 'tiny' ? 'tiny' : 'full';
    this.log = o.log || noop;
    this.now = o.now || nowMs;
    this.el = null;
    this.on = false;
    this.st = { starts: 0, stops: 0, playing: 0, errors: 0, stalls: 0, refused: 0, lastError: null, playedMs: 0, since: 0 };
    this.lastT = -1; this.lastProgress = 0; this.retryAt = 0;
  }
  Media.prototype.style = function (v) {
    var s = v.style;
    s.position = 'fixed'; s.left = '0'; s.top = '0';
    s.width = this.size === 'tiny' ? '16px' : '100vw';
    s.height = this.size === 'tiny' ? '16px' : '100vh';
    s.opacity = '0.01'; s.pointerEvents = 'none'; s.zIndex = '-2147483647'; s.border = '0'; s.margin = '0'; s.padding = '0';
    s.background = 'transparent';
    try { s.objectFit = 'fill'; } catch (e) { /* old engine */ }
  };
  Media.prototype.make = function () {
    var self = this, d = this.doc, v = d.createElement('video');
    v.muted = true; v.defaultMuted = true; v.loop = true; v.preload = 'auto'; v.controls = false;
    v.setAttribute('muted', ''); v.setAttribute('loop', ''); v.setAttribute('playsinline', ''); v.setAttribute('aria-hidden', 'true');
    v.setAttribute('tabindex', '-1'); v.setAttribute('data-lg-awake', this.size);
    try { v.disableRemotePlayback = true; } catch (e) { /* ignore */ }
    this.style(v);
    v.addEventListener('playing', function () {
      if (self.el !== v) { return; }
      self.st.playing++;
      self.lastProgress = self.now();
      if (self.st.playing === 1 || self.st.playing % 50 === 0) { self.log('awake: media playing (' + self.size + ', ' + (v.videoWidth || '?') + 'x' + (v.videoHeight || '?') + ')'); }
    });
    v.addEventListener('error', function () {
      if (self.el !== v) { return; }
      var code = v.error ? v.error.code : '?';
      self.fail('media error ' + code + (v.error && v.error.message ? ' ' + v.error.message : ''));
    });
    var list = this.src instanceof Array ? this.src : [this.src];
    if (list.length === 1) { v.src = list[0]; }
    else {
      /* with <source> children a failure fires 'error' on the last <source>, not on the <video> */
      for (var i = 0; i < list.length; i++) {
        var so = d.createElement('source');
        so.src = list[i];
        so.type = /\.webm$/.test(list[i]) ? 'video/webm' : 'video/mp4';
        if (i === list.length - 1) { so.addEventListener('error', function () { if (self.el === v) { self.fail('media: no playable clip'); } }); }
        v.appendChild(so);
      }
    }
    (d.body || d.documentElement).appendChild(v);
    return v;
  };
  Media.prototype.play = function () {
    var self = this, v = this.el;
    if (!v) { return; }
    var p;
    try { p = v.play(); } catch (e) { this.fail('play: ' + e); return; }
    if (p && typeof p.then === 'function') {
      p.then(function () { /* 'playing' logs it */ }, function (e) {
        if (self.el !== v) { return; }
        self.st.refused++;
        self.fail('play refused: ' + (e && (e.name || e.message) || e));
      });
    }
  };
  Media.prototype.fail = function (why) {
    this.st.errors++;
    this.st.lastError = why;
    this.log('awake: ' + why + (this.on ? '; retry in ' + Math.round(RETRY_MS / 1000) + ' s' : ''));
    this.drop();
    if (this.on) { this.retryAt = this.now() + RETRY_MS; }
  };
  Media.prototype.drop = function () {
    var v = this.el;
    this.el = null;
    if (!v) { return; }
    try { v.pause(); } catch (e) { /* ignore */ }
    try { v.removeAttribute('src'); while (v.firstChild) { v.removeChild(v.firstChild); } v.load(); } catch (e2) { /* ignore */ }    /* frees the decoder */
    if (v.parentNode) { v.parentNode.removeChild(v); }
  };
  Media.prototype.start = function (why) {
    if (this.on || !this.doc) { return; }
    this.on = true;
    this.st.starts++;
    this.st.since = this.now();
    this.retryAt = 0; this.lastT = -1; this.lastProgress = this.now();
    this.log('awake: media keep-alive on (' + (why || '') + ', ' + this.size + ')');
    try { this.el = this.make(); this.play(); } catch (e) { this.fail('media: ' + e); }
  };
  Media.prototype.stop = function (why) {
    if (!this.on) { return; }
    this.on = false;
    this.st.stops++;
    this.st.playedMs += this.now() - this.st.since;
    this.st.since = 0;
    this.drop();
    this.log('awake: media keep-alive off (' + (why || '') + ')');
  };
  /* every few seconds while on: a retry after an error, a nudge when the clip stands still */
  Media.prototype.check = function () {
    if (!this.on) { return; }
    var t = this.now(), v = this.el;
    if (!v) {
      if (this.retryAt && t >= this.retryAt) { this.retryAt = 0; this.lastProgress = t; this.lastT = -1; try { this.el = this.make(); this.play(); } catch (e) { this.fail('media: ' + e); } }
      return;
    }
    var ct = v.currentTime || 0;
    if (ct !== this.lastT) { this.lastT = ct; this.lastProgress = t; return; }
    if (t - this.lastProgress >= STALL_MS) {
      this.st.stalls++;
      this.lastProgress = t;
      this.log('awake: media stands still (' + (v.paused ? 'paused' : 'no progress') + ', readyState ' + v.readyState + '): play again');
      this.play();
    }
  };
  Media.prototype.status = function () {
    var v = this.el, s = this.st;
    return { on: this.on, size: this.size, playing: !!(v && !v.paused && !v.ended), t: v ? Math.round((v.currentTime || 0) * 10) / 10 : null,
             clip: v && v.currentSrc ? String(v.currentSrc).replace(/^.*\//, '') : null,
             starts: s.starts, stops: s.stops, played: s.playing, errors: s.errors, stalls: s.stalls, refused: s.refused, lastError: s.lastError,
             playedMs: s.playedMs + (s.since ? this.now() - s.since : 0) };
  };

  return { WINDOW_MINUTES: WINDOW_MINUTES, WINDOW_MS: WINDOW_MS, Window: Window, Media: Media };
});
