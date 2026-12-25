/* Bridge between a kit game and the C# shell it runs in (loaded first by /game/index.html).
   ES5. The shell replaces __INFO__ with {hub, port, lanIp, hubVersion, app, version}. */
(function () {
  'use strict';
  var INFO = __INFO__;
  window.TV_SHELL = INFO;
  /* Party Hub = this TV. Phones get http://<TV address>:<port>/ in the QR code. */
  window.PARTY_URL = INFO.hub;

  function post(msg) {
    try {
      if (window.shell && typeof window.shell.postMessage === 'function') { window.shell.postMessage(String(msg)); return; }
    } catch (e) { /* fall back to HTTP */ }
    try {
      var x = new XMLHttpRequest();
      x.__shell = true;
      x.open('POST', '/shell/log', true);
      x.send(String(msg));
    } catch (e2) { /* ignore */ }
  }
  INFO.post = post;

  /* What tvkit.js expects from a Samsung web app, provided by the shell. */
  if (!window.tizen) {
    window.tizen = {
      __shell: true,
      application: {
        getCurrentApplication: function () {
          return {
            exit: function () { post('exit'); },
            hide: function () { post('hide'); },
            appInfo: { id: INFO.app || 'tvshell', packageId: INFO.app || 'tvshell', version: INFO.version || '' }
          };
        }
      },
      tvinputdevice: {
        registerKey: function () {}, unregisterKey: function () {},
        registerKeyBatch: function (a, ok) { if (ok) { ok(); } }, getSupportedKeys: function () { return []; }
      },
      power: {
        request: function () { post('awake:on'); },
        release: function () { post('awake:off'); }
      }
    };
  }
  if (!window.webapis) {
    window.webapis = {
      __shell: true,
      appcommon: {
        AppCommonScreenSaverState: { SCREEN_SAVER_OFF: 0, SCREEN_SAVER_ON: 1 },
        setScreenSaver: function (state, ok) { post(state === 0 ? 'awake:on' : 'awake:off'); if (ok) { ok(); } }
      }
    };
  }

  /* Remote keys. The page normally gets them itself; the shell also forwards every key it sees by
     name. A forwarded key is replayed into the page only if the page did not get it on its own. */
  var CODES = {
    Left: 37, Up: 38, Right: 39, Down: 40, Return: 13, KP_Enter: 13, Select: 13,
    XF86Back: 10009, Escape: 10009, BackSpace: 10009, XF86Exit: 10182,
    XF86Red: 403, XF86Green: 404, XF86Yellow: 405, XF86Blue: 406,
    XF86AudioPlay: 415, XF86AudioPause: 19, XF86PlayBack: 10252, XF86AudioStop: 413,
    XF86AudioRewind: 412, XF86AudioForward: 417
  };
  for (var d = 0; d <= 9; d++) { CODES[String(d)] = 48 + d; }
  var seen = [];
  function same(code, k) { return k === code || (code === 10009 && (k === 27 || k === 8 || k === 461)); }
  document.addEventListener('keydown', function (e) {
    if (e.__shell) { return; }
    seen.push({ k: e.keyCode || e.which || 0, t: Date.now() });
    if (seen.length > 20) { seen.shift(); }
  }, true);
  function got(code, since) {
    for (var i = seen.length - 1; i >= 0; i--) {
      if (seen[i].t >= since && same(code, seen[i].k)) { return true; }
    }
    return false;
  }
  function fire(type, code) {
    var ev;
    try { ev = new KeyboardEvent(type, { bubbles: true, cancelable: true }); }
    catch (e) { ev = document.createEvent('Event'); ev.initEvent(type, true, true); }
    try {
      Object.defineProperty(ev, 'keyCode', { get: function () { return code; } });
      Object.defineProperty(ev, 'which', { get: function () { return code; } });
    } catch (e2) { /* ignore */ }
    ev.__shell = true;
    (document.activeElement || document.body || document).dispatchEvent(ev);
  }
  window.__shellKey = function (name) {
    var code = CODES[name];
    if (!code) { return; }
    var at = Date.now() - 400;
    window.setTimeout(function () {
      if (got(code, at)) { return; }
      fire('keydown', code);
      fire('keyup', code);
    }, 120);
  };

  /* The shell tells the page when it is hidden (Home) or back. */
  window.__shellVisible = function (on) {
    try { document.dispatchEvent(new Event(on ? 'tvshell:resume' : 'tvshell:pause')); } catch (e) { /* ignore */ }
  };

  /* Launch. The shell keeps its launch screen (the same picture as the TV's own splash: the game's icon
     on the game's background colour) over the page until the page says 'ready', then fades it out —
     so the player never sees a blank/white WebView, the page being built or the hub status changing.
     tvkit.js fires `tvkit:ready` when its first screen has settled (kit 1.4, see "First paint").
     While booting, the page's first requests (the hub check, the room, packs) hold the ready: the home
     screen is shown with the hub already found, not redrawn a moment later. */
  var booting = true, pending = 0, readySent = false;
  function hold(ms) {
    if (!booting) { return function () {}; }
    pending++;
    var done = false;
    function release() { if (!done) { done = true; window.setTimeout(function () { pending--; }, 0); } }
    window.setTimeout(release, ms);
    return release;
  }
  window.TV_BOOT_BUSY = function () { return booting && pending > 0; };
  try {
    var XP = window.XMLHttpRequest && window.XMLHttpRequest.prototype, xsend = XP && XP.send;
    if (xsend) {
      XP.send = function () {
        if (booting && !this.__shell) {
          var release = hold(1500);
          try { this.addEventListener('loadend', release); } catch (e) { release(); }
        }
        return xsend.apply(this, arguments);
      };
    }
  } catch (e) { /* ignore */ }
  try {
    var ES = window.EventSource;
    if (ES) {
      var Wrapped = function (url, opts) {
        var es = opts === undefined ? new ES(url) : new ES(url, opts);
        if (booting) {
          var release = hold(1500);
          es.addEventListener('message', release);
          es.addEventListener('error', release);
        }
        return es;
      };
      Wrapped.prototype = ES.prototype;
      Wrapped.CONNECTING = 0; Wrapped.OPEN = 1; Wrapped.CLOSED = 2;
      window.EventSource = Wrapped;
    }
  } catch (e) { /* ignore */ }

  function ready(why) {
    if (readySent) { return; }
    readySent = true;
    booting = false;
    post('ready:' + why);
  }
  INFO.ready = ready;
  document.addEventListener('tvkit:ready', function () { ready('kit'); });
  window.addEventListener('load', function () {
    /* not a kit page, or a kit page that never shows a screen: the shell has its own timeout too */
    window.setTimeout(function () { if (!window.TV || !window.TV.onReady) { ready('page'); } }, 50);
    window.setTimeout(function () { ready('timeout'); }, 4000);
  });
  /* a reload (TV.setLang) or leaving the page: the shell covers the change with the game's colour */
  window.addEventListener('pagehide', function () { post('leaving'); });

  window.addEventListener('error', function (e) {
    post('JS error: ' + (e && e.message) + ' @ ' + (e && e.filename) + ':' + (e && e.lineno));
  });
})();
