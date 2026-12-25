/* «Let's Dance» page helper. The C# app injects it into justdancenow.com with EvaluateJavaScript (on the
   first load progress, on load finished and on URL changes); it runs once per document (window.__tvd).
   Kept small and event-driven: nothing runs per frame, the only timer is a light room-number/error-text
   scan every 2.5 s that pauses while a video plays.
   - remote over the site: a focus frame over clickable elements, or a cursor for canvas screens;
     the TV delivers remote keys to the page as real key events (OK then counts as a user gesture);
     keys the C# side forwards are used only when the page did not get them itself;
   - sound: if play() is refused for lack of a user gesture, the video starts muted instead of failing
     and the next key press turns the sound on;
   - diagnostics for the log: play() refusals, media errors, WebSocket open/close, JS errors, the site's
     own error texts ("Oops…"), and a report (codecs, MSE, timing) on request.
   __CFG__ is replaced by the app: {lang, remote, agent, platform, version}. */
(function () {
  'use strict';
  if (window.__tvd) { return 'already'; }
  var CFG = __CFG__;
  var T = window.__tvd = {
    v: CFG.version, cfg: CFG, q: [], errs: [], plays: [], media: [], ws: [], siteErrors: [],
    keys: { native: 0, fwd: 0, fwdUsed: 0 }, room: null, sound: 'unknown', started: Date.now()
  };
  var posts = 0;

  function post(m) {
    m = String(m);
    try {
      if (window.tvd && typeof window.tvd.postMessage === 'function') { window.tvd.postMessage(m); return; }
    } catch (e) { /* fall back to the queue the app polls */ }
    T.q.push(m);
    if (T.q.length > 200) { T.q.shift(); }
  }
  T.drain = function () { var q = T.q; T.q = []; return JSON.stringify(q); };
  function log(s) { if (posts++ < 2000) { post('log:' + s); } }
  function short(s, n) { s = String(s == null ? '' : s); n = n || 120; return s.length > n ? s.slice(0, n) + '…' : s; }
  T.log = log;

  /* ------------------------------------------------------------------ browser identity
     The HTTP header and navigator.userAgent are already set by the app; make the rest agree. */
  try {
    if (CFG.platform) {
      Object.defineProperty(Navigator.prototype, 'platform', { configurable: true, get: function () { return CFG.platform; } });
    }
  } catch (e) { /* ignore */ }

  /* ------------------------------------------------------------------ sound / video
     If the engine's autoplay policy refuses play() (no user gesture yet), the song must not fail:
     a video starts muted (always allowed) and is unmuted by the next remote key; an audio element
     (muted audio is not allowed either) waits — its play() promise stays pending — and starts on the
     next remote key, which is a real user gesture. Either way the app shows "Press OK…". */
  var locked = [], waiting = [], ctxs = [];
  var MP = window.HTMLMediaElement && HTMLMediaElement.prototype;
  var origPlay = MP && MP.play;
  if (MP && MP.play && !MP.play.__tvd) {
    var play = function () {
      var el = this, p;
      try { p = origPlay.apply(el, arguments); }
      catch (e) { rec(el, 'threw ' + e.name); throw e; }
      if (!p || typeof p.then !== 'function') { return p; }
      return p.then(function (v) { rec(el, 'ok'); return v; }, function (err) {
        var name = err && err.name;
        rec(el, 'rejected ' + name + ': ' + short(err && err.message, 80));
        if (name !== 'NotAllowedError') { throw err; }
        T.sound = 'locked';
        post('sound:locked');
        var later = function () {
          return new Promise(function (res, rej) {
            waiting.push({ el: el, res: res, rej: rej, err: err });
            setTimeout(function () {
              for (var i = 0; i < waiting.length; i++) { if (waiting[i].el === el && waiting[i].res === res) { waiting.splice(i, 1); rej(err); log('gave up waiting for a key to play'); return; } }
            }, 120000);
          });
        };
        if (el.tagName === 'VIDEO' && !el.muted) {
          el.muted = true;
          return origPlay.apply(el, []).then(function (v) {
            if (locked.indexOf(el) < 0) { locked.push(el); }
            log('video started muted until a key press');
            return v;
          }, function () { el.muted = false; log('muted start refused too; waiting for a key'); return later(); });
        }
        log(el.tagName + ' waits for a key press to start');
        return later();
      });
    };
    play.__tvd = true;
    MP.play = play;
  }
  function rec(el, what) {
    var r = { t: Date.now() - T.started, tag: el.tagName, src: short(el.currentSrc || el.src, 140), muted: el.muted, rs: el.readyState, what: what };
    T.plays.push(r);
    if (T.plays.length > 30) { T.plays.shift(); }
    if (what !== 'ok') { log('play() ' + what + ' ' + r.tag + ' ' + r.src); }
  }
  ['AudioContext', 'webkitAudioContext'].forEach(function (n) {
    var C = window[n];
    if (!C || C.__tvd) { return; }
    var W = function (o) {
      var c = o === undefined ? new C() : new C(o);
      ctxs.push(c);
      if (c.state === 'suspended') { T.sound = 'locked'; post('sound:locked'); log(n + ' created suspended'); }
      return c;
    };
    W.prototype = C.prototype;
    W.__tvd = true;
    try { Object.setPrototypeOf(W, C); } catch (e) { /* ignore */ }
    window[n] = W;
  });
  /* called from a real key event: the user gesture lets everything start with sound */
  function unlockSound() {
    var did = false, i;
    for (i = 0; i < locked.length; i++) {
      try { locked[i].muted = false; did = true; } catch (e) { /* ignore */ }
    }
    locked = [];
    var w = waiting;
    waiting = [];
    for (i = 0; i < w.length; i++) {
      did = true;
      (function (x) { origPlay.apply(x.el, []).then(function (v) { rec(x.el, 'ok after a key'); x.res(v); }, function (e) { rec(x.el, 'refused after a key ' + e.name); x.rej(e); }); })(w[i]);
    }
    for (i = 0; i < ctxs.length; i++) {
      try { if (ctxs[i].state === 'suspended') { ctxs[i].resume(); did = true; } } catch (e) { /* ignore */ }
    }
    if (did) { T.sound = 'on'; post('sound:on'); log('sound unlocked by a key press'); }
  }

  /* media errors and playing state (error events do not bubble, so listen while capturing) */
  var MEDIA_ERR = { 1: 'ABORTED', 2: 'NETWORK', 3: 'DECODE', 4: 'SRC_NOT_SUPPORTED' };
  document.addEventListener('error', function (e) {
    var el = e.target;
    if (!el || !(el.tagName === 'VIDEO' || el.tagName === 'AUDIO' || el.tagName === 'SOURCE')) { return; }
    var m = el.tagName === 'SOURCE' ? el.parentElement : el;
    var er = m && m.error;
    var r = 'media error ' + el.tagName + ' ' + (er ? (MEDIA_ERR[er.code] || er.code) + ' ' + short(er.message, 100) : '') +
      ' src=' + short(el.currentSrc || el.src, 140) + ' type=' + (el.type || '');
    T.media.push(r);
    if (T.media.length > 20) { T.media.shift(); }
    log(r);
  }, true);
  var playingNow = false;
  function anyPlaying() {
    var v = document.getElementsByTagName('video');
    for (var i = 0; i < v.length; i++) { if (!v[i].paused && !v[i].ended && v[i].readyState > 2) { return true; } }
    return false;
  }
  function playingChanged() {
    var p = anyPlaying();
    if (p !== playingNow) { playingNow = p; post('playing:' + (p ? 1 : 0)); if (p) { hideNav(); } }
  }
  document.addEventListener('playing', playingChanged, true);
  document.addEventListener('pause', playingChanged, true);
  document.addEventListener('ended', playingChanged, true);
  document.addEventListener('waiting', function (e) { if (e.target && e.target.tagName === 'VIDEO') { T.waits = (T.waits || 0) + 1; } }, true);

  /* ------------------------------------------------------------------ network + errors */
  var OW = window.WebSocket;
  if (OW && !OW.__tvd) {
    var NW = function (u, p) {
      var s = p === undefined ? new OW(u) : new OW(u, p);
      var r = { u: short(u, 100), t: Date.now() - T.started };
      T.ws.push(r);
      if (T.ws.length > 20) { T.ws.shift(); }
      s.addEventListener('open', function () { r.open = Date.now() - T.started - r.t; log('ws open ' + r.u + ' after ' + r.open + ' ms'); });
      s.addEventListener('close', function (e) { r.close = e.code; log('ws close ' + r.u + ' code=' + e.code + ' clean=' + e.wasClean + ' ' + short(e.reason, 60)); });
      s.addEventListener('error', function () { r.error = true; log('ws error ' + r.u); });
      return s;
    };
    NW.prototype = OW.prototype;
    NW.CONNECTING = 0; NW.OPEN = 1; NW.CLOSING = 2; NW.CLOSED = 3;
    NW.__tvd = true;
    window.WebSocket = NW;
  }
  // Song loading diagnostics: failed or slow requests, media-type requests, codec questions, MSE errors.
  var MEDIA_RE = /\.(webm|mp4|m4s|m3u8|mpd|ogg|mp3|json|bundle|ckd|jdmap)(\?|$)/i;
  function net(kind, url, status, ms) {
    var u = short(url, 140);
    if (!(status >= 200 && status < 400)) { log('net FAIL ' + kind + ' ' + status + ' ' + ms + 'ms ' + u); }
    else if (MEDIA_RE.test(String(url)) && /song|map|video|media|jdn|bundle|cdn/i.test(String(url))) { log('net ' + kind + ' ' + status + ' ' + ms + 'ms ' + u); }
  }
  if (window.fetch && !window.fetch.__tvd) {
    var OF = window.fetch;
    var NF = function (input, init) {
      var url = typeof input === 'string' ? input : (input && input.url) || String(input), t0 = Date.now();
      return OF.apply(this, arguments).then(function (r) { net('fetch', url, r.status, Date.now() - t0); return r; },
        function (e) { net('fetch', url, 'ERR ' + (e && e.message), Date.now() - t0); throw e; });
    };
    NF.__tvd = true; window.fetch = NF;
  }
  var XO = XMLHttpRequest.prototype.open, XS = XMLHttpRequest.prototype.send;
  if (!XO.__tvd) {
    XMLHttpRequest.prototype.open = function (m, u) { this.__tvdU = u; return XO.apply(this, arguments); };
    XMLHttpRequest.prototype.open.__tvd = true;
    XMLHttpRequest.prototype.send = function () {
      var x = this, t0 = Date.now();
      x.addEventListener('loadend', function () { net('xhr', x.__tvdU, x.status || 'ERR', Date.now() - t0); });
      x.addEventListener('timeout', function () { log('net TIMEOUT xhr ' + short(x.__tvdU, 140)); });
      return XS.apply(this, arguments);
    };
  }
  if (window.MediaSource && !MediaSource.__tvd) {
    var IS = MediaSource.isTypeSupported, seenT = {};
    MediaSource.isTypeSupported = function (t) { var r = IS.call(MediaSource, t); if (!seenT[t]) { seenT[t] = 1; log('mse isTypeSupported ' + t + ' = ' + r); } return r; };
    var AS = MediaSource.prototype.addSourceBuffer;
    MediaSource.prototype.addSourceBuffer = function (t) {
      try { var sb = AS.call(this, t); log('mse addSourceBuffer ' + t);
        sb.addEventListener('error', function () { log('mse sourcebuffer error ' + t); }); return sb; }
      catch (e) { log('mse addSourceBuffer FAIL ' + t + ' ' + e.name + ' ' + e.message); throw e; }
    };
    MediaSource.__tvd = true;
  }
  var CPT = HTMLMediaElement.prototype.canPlayType, seenC = {};
  HTMLMediaElement.prototype.canPlayType = function (t) { var r = CPT.call(this, t); if (!seenC[t]) { seenC[t] = 1; log('canPlayType ' + t + ' = "' + r + '"'); } return r; };
  // Resource load errors (img/script/source/link) do not bubble: catch them on the way down.
  window.addEventListener('error', function (e) {
    var el = e && e.target;
    if (el && el !== window && el.tagName) { log('load FAIL ' + el.tagName + ' ' + short(el.src || el.href || el.currentSrc || '', 140)); }
  }, true);
  ['loadstart', 'loadedmetadata', 'canplay', 'stalled', 'suspend', 'abort', 'emptied'].forEach(function (ev) {
    document.addEventListener(ev, function (e) {
      var m = e.target; if (!m || m.tagName !== 'VIDEO') { return; }
      var s = String(m.currentSrc || m.src || '');
      if (!s || s === location.href) { return; }
      log('video ' + ev + ' ' + short(s, 120) + ' rs=' + m.readyState + ' ns=' + m.networkState);
    }, true);
  });
  function err(s) { T.errs.push(short(s, 300)); if (T.errs.length > 40) { T.errs.shift(); } log('js ' + short(s, 300)); }
  window.addEventListener('error', function (e) {
    if (e && e.message) { err('error: ' + e.message + ' @ ' + short(e.filename, 80) + ':' + e.lineno); }
  });
  window.addEventListener('unhandledrejection', function (e) {
    var r = e && e.reason;
    err('unhandled rejection: ' + (r && (r.name + ' ' + r.message) || r));
  });
  window.addEventListener('online', function () { log('browser: online'); });
  window.addEventListener('offline', function () { log('browser: OFFLINE'); });

  /* keep the screen awake while the site is open (if the engine passes it on to the TV) */
  function wake() {
    if (!navigator.wakeLock || document.visibilityState !== 'visible') { return; }
    navigator.wakeLock.request('screen').then(function () { log('wake lock: ok'); },
      function (e) { log('wake lock: ' + (e && e.name)); });
  }
  wake();
  document.addEventListener('visibilitychange', function () { log('visibility: ' + document.visibilityState); wake(); });

  /* links to other sites cannot be followed on the TV */
  var OWN = /(^|\.)(justdancenow\.com|ubi\.com|ubisoft\.com|ubisoftconnect\.com)$/i;
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest && e.target.closest('a[href]');
    if (!a) { return; }
    var h = a.getAttribute('href') || '';
    if (/^(#|javascript:)/i.test(h)) { return; }
    var u;
    try { u = new URL(a.href, location.href); } catch (x) { return; }
    if (!/^https?:$/.test(u.protocol) || !OWN.test(u.hostname)) {
      e.preventDefault(); e.stopPropagation();
      post('ext:' + u.hostname);
      log('blocked link to ' + short(u.href, 120));
    } else if (a.target === '_blank') {
      /* new windows are not shown by the TV app: open it here instead */
      e.preventDefault();
      location.href = u.href;
    }
  }, true);

  /* ------------------------------------------------------------------ remote over the site */
  var mode = CFG.remote || 'auto';
  var SEL = 'a[href],button,input,textarea,select,summary,[role=button],[role=link],[role=tab],[role=menuitem],' +
    '[role=option],[role=checkbox],[role=switch],[role=radio],[onclick],[tabindex]:not([tabindex="-1"])';
  var ring = null, ptr = null, cur = null, cx = -1, cy = -1, hideTimer = 0, lastMove = 0, speed = 0;
  var cache = null, cacheAt = 0;

  function ours(e) { return e === ring || e === ptr; }
  function vis(e) {
    var r = e.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) { return null; }
    var cs = getComputedStyle(e);
    if (cs.visibility === 'hidden' || cs.pointerEvents === 'none' || parseFloat(cs.opacity) < 0.05) { return null; }
    return r;
  }
  function topmostOk(e, r) {
    /* skip elements covered by something else (e.g. under a modal) */
    var x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) { return true; }
    var t = document.elementFromPoint(x, y);
    return !t || ours(t) || e === t || e.contains(t) || t.contains(e);
  }
  function candidates() {
    var now = Date.now();
    if (cache && now - cacheAt < 150) { return cache; }
    var out = [], els = document.querySelectorAll(SEL), i, e, r;
    for (i = 0; i < els.length && i < 1500; i++) {
      e = els[i];
      if (ours(e) || e.disabled || e.getAttribute('aria-disabled') === 'true' || (e.tagName === 'INPUT' && e.type === 'hidden')) { continue; }
      r = vis(e);
      if (r && topmostOk(e, r)) { out.push({ e: e, r: r }); }
    }
    /* things that only look clickable (cursor: pointer) and are not inside a found element */
    if (out.length < 40) {
      var any = document.querySelectorAll('div,span,li,img,svg,p,h1,h2,h3,label');
      for (i = 0; i < any.length && i < 1200; i++) {
        e = any[i];
        if (getComputedStyle(e).cursor !== 'pointer') { continue; }
        if (e.parentElement && getComputedStyle(e.parentElement).cursor === 'pointer') { continue; }
        var inside = false;
        for (var j = 0; j < out.length; j++) { if (out[j].e.contains(e) || e.contains(out[j].e)) { inside = true; break; } }
        if (inside) { continue; }
        r = vis(e);
        if (r && r.width < innerWidth * 0.9 && topmostOk(e, r)) { out.push({ e: e, r: r }); }
      }
    }
    cache = out; cacheAt = now;
    return out;
  }
  function ensureUi() {
    if (ring) { return; }
    ring = document.createElement('div');
    ring.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;border:5px solid #ff4fa3;border-radius:12px;' +
      'box-shadow:0 0 0 3px rgba(0,0,0,.55),0 0 24px rgba(255,79,163,.8);display:none;transition:all .12s ease-out;box-sizing:border-box';
    ptr = document.createElement('div');
    ptr.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;width:34px;height:34px;margin:-17px 0 0 -17px;' +
      'border-radius:50%;border:5px solid #fff;background:rgba(255,79,163,.85);box-shadow:0 0 0 3px rgba(0,0,0,.6);display:none';
    (document.body || document.documentElement).appendChild(ring);
    (document.body || document.documentElement).appendChild(ptr);
  }
  function hideNav() { if (ring) { ring.style.display = 'none'; } if (ptr) { ptr.style.display = 'none'; } }
  function bumpHide() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hideNav, 9000);
  }
  function drawRing() {
    ensureUi();
    if (!cur || !document.contains(cur)) { ring.style.display = 'none'; return; }
    var r = cur.getBoundingClientRect();
    ring.style.left = (r.left - 8) + 'px'; ring.style.top = (r.top - 8) + 'px';
    ring.style.width = (r.width + 16) + 'px'; ring.style.height = (r.height + 16) + 'px';
    ring.style.display = 'block'; ptr.style.display = 'none';
    bumpHide();
  }
  function drawPtr() {
    ensureUi();
    if (cx < 0) { cx = innerWidth / 2; cy = innerHeight / 2; }
    ptr.style.left = cx + 'px'; ptr.style.top = cy + 'px';
    ptr.style.display = 'block'; ring.style.display = 'none';
    bumpHide();
  }
  function navVisible() { return !!(ring && (ring.style.display === 'block' || ptr.style.display === 'block')); }
  function useCursor() { return mode === 'cursor' || (mode === 'auto' && candidates().length === 0); }

  function center(r) { return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
  function pickNear(px, py) {
    var c = candidates(), best = null, bs = 1e12;
    for (var i = 0; i < c.length; i++) {
      var m = center(c[i].r), s = Math.abs(m.x - px) + Math.abs(m.y - py);
      if (s < bs) { bs = s; best = c[i].e; }
    }
    return best;
  }
  function pickFirst() {
    var c = candidates(), best = null, bs = 1e12;
    for (var i = 0; i < c.length; i++) {
      var s = c[i].r.top * 3 + c[i].r.left;
      if (s < bs) { bs = s; best = c[i].e; }
    }
    return best;
  }
  function move(dir) {
    var c = candidates();
    if (!cur || !document.contains(cur)) { cur = pickFirst(); return !!cur; }
    var a = center(cur.getBoundingClientRect()), best = null, bs = 1e12;
    for (var i = 0; i < c.length; i++) {
      if (c[i].e === cur) { continue; }
      var b = center(c[i].r), dx = b.x - a.x, dy = b.y - a.y, main, side;
      if (dir === 'Left') { main = -dx; side = dy; }
      else if (dir === 'Right') { main = dx; side = dy; }
      else if (dir === 'Up') { main = -dy; side = dx; }
      else { main = dy; side = dx; }
      if (main <= 2) { continue; }
      var s = main + Math.abs(side) * 2.5;
      if (s < bs) { bs = s; best = c[i].e; }
    }
    if (best) {
      cur = best;
      try { cur.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { /* ignore */ }
      try { cur.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, view: window })); } catch (e) { /* ignore */ }
      return true;
    }
    /* nothing further that way: scroll the page a little */
    window.scrollBy(0, dir === 'Down' ? 200 : dir === 'Up' ? -200 : 0);
    return false;
  }
  function fire(el, x, y) {
    var o = { bubbles: true, cancelable: true, view: window, clientX: x, clientY: y, button: 0, buttons: 1, pointerId: 1, pointerType: 'mouse', isPrimary: true };
    try { el.dispatchEvent(new PointerEvent('pointerdown', o)); } catch (e) { /* ignore */ }
    try { el.dispatchEvent(new MouseEvent('mousedown', o)); } catch (e) { /* ignore */ }
    o.buttons = 0;
    try { el.dispatchEvent(new PointerEvent('pointerup', o)); } catch (e) { /* ignore */ }
    try { el.dispatchEvent(new MouseEvent('mouseup', o)); } catch (e) { /* ignore */ }
    /* a dispatched click keeps the coordinates (canvas UIs read them) and still follows links / toggles inputs */
    try { el.dispatchEvent(new MouseEvent('click', o)); } catch (e) { if (typeof el.click === 'function') { el.click(); } }
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) { try { el.focus(); } catch (e) { /* ignore */ } }
    log('click ' + el.tagName + ' "' + short((el.innerText || el.value || el.getAttribute('aria-label') || '').trim(), 40) + '"');
  }
  function activate() {
    if (useCursor()) {
      if (!navVisible()) { drawPtr(); return; }
      ptr.style.display = 'none';
      var t = document.elementFromPoint(cx, cy);
      ptr.style.display = 'block';
      if (t) { fire(t, cx, cy); }
      bumpHide();
      return;
    }
    if (!navVisible() || !cur || !document.contains(cur)) { cur = cur && document.contains(cur) ? cur : pickFirst(); drawRing(); return; }
    var r = cur.getBoundingClientRect();
    fire(cur, r.left + r.width / 2, r.top + r.height / 2);
    cache = null;
    setTimeout(function () { if (cur && !document.contains(cur)) { cur = null; } if (navVisible()) { drawRing(); } }, 350);
  }
  function moveCursor(dir) {
    var now = Date.now();
    speed = now - lastMove < 220 ? Math.min(speed + 1, 8) : 0;
    lastMove = now;
    var step = 28 + speed * 18;
    if (!navVisible()) { drawPtr(); return; }
    if (dir === 'Left') { cx -= step; } else if (dir === 'Right') { cx += step; } else if (dir === 'Up') { cy -= step; } else { cy += step; }
    cx = Math.max(0, Math.min(innerWidth - 1, cx));
    cy = Math.max(0, Math.min(innerHeight - 1, cy));
    drawPtr();
  }
  function inField() {
    var a = document.activeElement;
    return a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !/^(button|submit|checkbox|radio|range)$/i.test(a.type)) || a.isContentEditable);
  }
  /* returns true when the key was used here */
  function handle(k) {
    if (mode === 'site') { return false; }
    if (inField()) {
      if (k === 'Left' || k === 'Right' || k === 'Enter') { return false; }
      try { document.activeElement.blur(); } catch (e) { /* ignore */ }
    }
    if (k === 'Enter') { activate(); return true; }
    if (useCursor()) { moveCursor(k); return true; }
    if (!navVisible()) {
      /* the first arrow only shows the frame: on the last element, or the one nearest the old cursor, or the first */
      if (!cur || !document.contains(cur) || !vis(cur)) { cur = cx >= 0 ? pickNear(cx, cy) : pickFirst(); }
      drawRing();
      return true;
    }
    move(k);
    drawRing();
    return true;
  }
  T.setMode = function (m) { mode = m; cache = null; hideNav(); log('remote mode ' + m); };

  var KEYS = { 37: 'Left', 38: 'Up', 39: 'Right', 40: 'Down', 13: 'Enter' };
  var seen = [];
  function onKey(e) {
    if (!e.isTrusted) { return; }
    T.keys.native++;
    seen.push({ k: e.keyCode, t: Date.now() });
    if (seen.length > 20) { seen.shift(); }
    unlockSound();
    var k = KEYS[e.keyCode];
    if (!k) { return; }
    if (handle(k)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', function (e) {
    if (e.isTrusted && KEYS[e.keyCode] && mode !== 'site' && !inField()) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  /* a key the app saw; used only if the page did not get the same key itself */
  var FWD = { Left: 37, Up: 38, Right: 39, Down: 40, Return: 13, KP_Enter: 13, Select: 13 };
  var toldFwd = false;
  T.fwd = function (name) {
    var code = FWD[name];
    if (!code) { return 'skip'; }
    T.keys.fwd++;
    var at = Date.now() - 400;
    setTimeout(function () {
      for (var i = seen.length - 1; i >= 0; i--) { if (seen[i].t >= at && seen[i].k === code) { return; } }
      T.keys.fwdUsed++;
      if (!toldFwd) { toldFwd = true; post('keys:fwd'); }
      handle(KEYS[code]);
    }, 150);
    return 'ok';
  };

  /* Back (from the app): close what we show, then a site dialog; 'none' lets the app open its menu */
  T.back = function () {
    if (navVisible()) { hideNav(); return 'ui'; }
    var d = document.querySelectorAll('[role=dialog],[role=alertdialog],[aria-modal=true],.modal,.popup,.overlay');
    for (var i = d.length - 1; i >= 0; i--) {
      if (ours(d[i]) || !vis(d[i])) { continue; }
      var b = d[i].querySelectorAll('[aria-label],button,a,[role=button],.close,[class*=close]');
      for (var j = 0; j < b.length; j++) {
        var t = ((b[j].getAttribute('aria-label') || '') + ' ' + (b[j].innerText || '') + ' ' + (typeof b[j].className === 'string' ? b[j].className : '')).trim();
        if (/^(×|✕|✖|x)$|close|закрыть|fermer|cerrar|schlie/i.test(t) && vis(b[j])) {
          var r = b[j].getBoundingClientRect();
          fire(b[j], r.left + r.width / 2, r.top + r.height / 2);
          return 'dialog';
        }
      }
    }
    return 'none';
  };

  /* ------------------------------------------------------------------ room number + site error texts
     The FAQ: the Dance Room number is shown at the top left, with a QR code. Text nodes are cheap to
     walk; styles are read only for the few that look like a number. Skipped while a video plays. */
  var CODE = /^\d[\d ]{2,10}\d$/;
  var OOPS = /(oops|упс|unable to|couldn['’]t|cannot|can['’]t|не удалось|ошибка|error|trouble connecting)/i;
  function scan() {
    if (document.hidden || playingNow || !document.body) { return; }
    var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null), n, best = null, bs = -1e9, c = 0;
    while ((n = w.nextNode()) && c++ < 5000) {
      var raw = n.nodeValue;
      if (!raw) { continue; }
      var s = raw.replace(/\s+/g, ' ').trim();
      if (!s) { continue; }
      var el = n.parentElement;
      if (!el || ours(el) || el.tagName === 'SCRIPT' || el.tagName === 'STYLE') { continue; }
      if (s.length <= 14 && CODE.test(s)) {
        var d = s.replace(/ /g, '');
        if (d.length < 4 || d.length > 8) { continue; }
        var r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1 || r.bottom < 0 || r.top > innerHeight) { continue; }
        var fs = parseFloat(getComputedStyle(el).fontSize) || 0;
        var ctx = ((el.id || '') + ' ' + (typeof el.className === 'string' ? el.className : '') + ' ' +
          (el.parentElement ? (el.parentElement.id || '') + ' ' + (typeof el.parentElement.className === 'string' ? el.parentElement.className : '') : '')).toLowerCase();
        var sc = fs - r.top * 0.01 - r.left * 0.01 + (/room|code|salle|sala|raum/.test(ctx) ? 60 : 0);
        if (sc > bs) { bs = sc; best = d; }
      } else if (s.length >= 5 && s.length <= 200 && OOPS.test(s) && T.siteErrors.indexOf(s) < 0) {
        var rr = el.getBoundingClientRect();
        if (rr.width > 0 && rr.height > 0 && rr.bottom > 0 && rr.top < innerHeight) {
          T.siteErrors.push(s);
          post('siteerr:' + s);
        }
      }
    }
    if (best && best !== T.room) { T.room = best; post('room:' + best); }
  }
  setInterval(scan, 2500);
  setTimeout(scan, 300);

  /* ------------------------------------------------------------------ report for the log */
  T.report = function () {
    var v = document.createElement('video'), canPlay = {}, mse = {}, i;
    var TYPES = ['video/mp4; codecs="avc1.42E01E"', 'video/mp4; codecs="avc1.640028"', 'video/mp4; codecs="avc1.640028, mp4a.40.2"',
      'video/mp4; codecs="hev1.1.6.L93.B0"', 'video/webm; codecs="vp8"', 'video/webm; codecs="vp8, vorbis"', 'video/webm; codecs="vp9"',
      'video/webm; codecs="vp9, opus"', 'video/mp4; codecs="av01.0.05M.08"', 'audio/mp4; codecs="mp4a.40.2"', 'audio/webm; codecs="opus"',
      'audio/ogg; codecs="vorbis"', 'audio/mpeg', 'application/vnd.apple.mpegurl'];
    for (i = 0; i < TYPES.length; i++) {
      canPlay[TYPES[i]] = v.canPlayType(TYPES[i]);
      try { mse[TYPES[i]] = !!(window.MediaSource && MediaSource.isTypeSupported(TYPES[i])); } catch (e) { mse[TYPES[i]] = 'err'; }
    }
    var vids = [], vs = document.querySelectorAll('video,audio');
    for (i = 0; i < vs.length && i < 8; i++) {
      var m = vs[i];
      vids.push({ tag: m.tagName, src: short(m.currentSrc || m.src, 140), paused: m.paused, muted: m.muted, rs: m.readyState, ns: m.networkState,
        t: Math.round(m.currentTime * 10) / 10, dur: m.duration, err: m.error && m.error.code, w: m.videoWidth, h: m.videoHeight,
        dropped: m.getVideoPlaybackQuality ? m.getVideoPlaybackQuality().droppedVideoFrames : null,
        frames: m.getVideoPlaybackQuality ? m.getVideoPlaybackQuality().totalVideoFrames : null });
    }
    var nav = {}, res = [];
    try {
      var n0 = performance.getEntriesByType('navigation')[0];
      if (n0) { nav = { dcl: Math.round(n0.domContentLoadedEventEnd), load: Math.round(n0.loadEventEnd), ttfb: Math.round(n0.responseStart), type: n0.type }; }
      var rs = performance.getEntriesByType('resource');
      nav.resources = rs.length;
      var slow = rs.slice().sort(function (a, b) { return b.duration - a.duration; }).slice(0, 8);
      for (i = 0; i < slow.length; i++) { res.push(Math.round(slow[i].duration) + 'ms ' + short(slow[i].name, 110)); }
    } catch (e) { /* ignore */ }
    var gl = null;
    try {
      var cv = document.createElement('canvas'), g = cv.getContext('webgl') || cv.getContext('experimental-webgl');
      if (g) { var dbg = g.getExtension('WEBGL_debug_renderer_info'); gl = dbg ? g.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'yes'; }
    } catch (e) { gl = 'err'; }
    var o = {
      helper: T.v, url: location.href, title: document.title, ua: navigator.userAgent, platform: navigator.platform,
      lang: navigator.language, langs: navigator.languages, online: navigator.onLine, cookies: navigator.cookieEnabled,
      screen: [screen.width, screen.height, window.devicePixelRatio, innerWidth, innerHeight],
      activation: navigator.userActivation ? { ever: navigator.userActivation.hasBeenActive, now: navigator.userActivation.isActive } : null,
      sound: T.sound, audioContexts: ctxs.map(function (c) { return c.state; }), mode: mode, keys: T.keys,
      room: T.room, playing: playingNow, waits: T.waits || 0, media: vids, plays: T.plays.slice(-15), mediaErrors: T.media.slice(-10),
      ws: T.ws.slice(-10), errors: T.errs.slice(-15), siteErrors: T.siteErrors.slice(-10), timing: nav, slowest: res,
      canPlay: canPlay, mse: mse, eme: typeof navigator.requestMediaKeySystemAccess === 'function', webgl: gl,
      clickables: candidates().length, canvases: document.getElementsByTagName('canvas').length, iframes: document.getElementsByTagName('iframe').length,
      wakeLock: !!navigator.wakeLock, ageMs: Date.now() - T.started
    };
    return JSON.stringify(o);
  };

  log('helper ' + T.v + ' on ' + short(location.href, 100) + ' ua=' + short(navigator.userAgent, 140) + ' mode=' + mode);
  return 'new';
})();
