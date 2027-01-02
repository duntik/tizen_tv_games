/* lg.js — loaded first by every game page in an LG package (like shell/src/shell.js on Samsung). ES5.
 * - The Party Hub: window.PARTY_URL = the hub the loader chose (the TV's own service, else the cloud), so party.js
 *   and the QR code use it. The choice is in localStorage 'lg.hub' (written by loader.js just before this page).
 * - Keeps the app's JS service alive while the game is open (a heartbeat subscription; webos-service exits after
 *   ~5 s without one) and starts it again if it died.
 * - Keeps the TV awake while people play, and only then (as Awake.cs does on Samsung): every human action — a phone
 *   answer/button/vote/typing/aim or a new player (counted by the hub, the service pushes them here), a remote key,
 *   the Magic Remote — opens a 10-minute window (lgawake.js). Inside it:
 *     1. tvpower: the TV asks before its screensaver starts; the answer is "no" (ack: false). Outside the window,
 *        or while the app is in the background, "yes". Registered from this page and from the service.
 *     2. media keep-alive: a muted, silent black clip plays over the whole window at opacity 0.01 under the page
 *        (webOS has no screensaver during full-screen video). Only inside the window; off with the launch parameter
 *        {"awakeMedia": false} (stored; {"awakeMedia": true} or "" undoes it), or "keep_awake_media": false in game.json.
 *     3. best effort: a screen Wake Lock (where the engine has one), and a phone action while the TV's screensaver is
 *        in front brings the game back (webOSSystem.activate(), only when the foreground app is the screensaver).
 *   10 minutes after the last human action all of it stops and the TV's screensaver comes as usual.
 *   Every request, answer and state change goes to the log (the service log, http://TV:port/lab/log) and to
 *   GET http://TV:port/awake.
 * Needs lgbridge.js and lgawake.js before it, and window.LG_INFO = {app, service, port, party, keepAwake, awakeMedia}. */
(function (window) {
  'use strict';
  var INFO = window.LG_INFO || {};
  var LGB = window.LG;
  var A = window.LGAwake;
  var document = window.document;
  var hub = null;
  try { hub = JSON.parse(window.localStorage.getItem('lg.hub') || 'null'); } catch (e) { hub = null; }
  window.LG_HUB = hub;
  if (hub && hub.url) { window.PARTY_URL = hub.url; }
  var viaTv = !!(hub && hub.via === 'tv' && LGB && INFO.service);

  var logBuf = [], sent = 0;
  function log(s) {
    var line = new Date().toTimeString().substring(0, 8) + ' ' + s;
    logBuf.push(line);
    if (logBuf.length > 400) { logBuf.shift(); sent = Math.max(0, sent - 1); }
    if (window.console) { window.console.log('[lg] ' + s); }
  }
  window.LG_LOG = logBuf;
  log('page ' + (INFO.app || '?') + ' ' + (INFO.version || '') + ' hub ' + (hub ? hub.via + ' ' + hub.url : 'none'));

  /* ---------------------------------------------------------------- the service (only for TV-hub builds) */
  var sub = null, lastBeat = 0, restarting = false, beats = 0;
  function svc(method) { return 'luna://' + INFO.service + '/' + method; }
  function beat() {
    if (!viaTv) { return; }
    if (sub) { sub.cancel(); }
    sub = LGB.subscribe(svc('heartbeat'), {}, function (m) {
      lastBeat = Date.now();
      if (!m.returnValue) { log('heartbeat error ' + (m.errorText || '')); sub = null; restart(); return; }
      if (beats++ === 0) { onService(); }
      var st = m.status;
      if (st && st.lastHumanAgo !== null && st.lastHumanAgo !== undefined) { awakeSeen(Date.now() - st.lastHumanAgo, 'phone (hub)'); }
      if (m.human) { awakeSeen(Date.now(), String(m.human)); phoneAction(); }
    });
    lastBeat = Date.now();
  }
  function restart() {
    if (restarting) { return; }
    restarting = true;
    window.setTimeout(function () {
      LGB.call(svc('start'), { port: hub.port || INFO.port, tries: 10 }, function (r) {
        restarting = false;
        log('service restart: ' + (r.returnValue ? 'port ' + r.port + ' pid ' + r.pid : r.errorText));
        if (r.returnValue && r.port && r.ip && 'http://' + r.ip + ':' + r.port !== hub.url) {
          /* a new address (the port was taken, the IP changed): reload so party.js and the QR use it */
          hub.url = 'http://' + r.ip + ':' + r.port; hub.port = r.port;
          try { window.localStorage.setItem('lg.hub', JSON.stringify(hub)); } catch (e) { /* ignore */ }
          window.location.reload();
          return;
        }
        beats = 0;
        beat();
      });
    }, 1000);
  }
  window.setInterval(function () { if (sub && Date.now() - lastBeat > 20000) { log('heartbeat silent'); sub.cancel(); sub = null; restart(); } }, 5000);

  /* ---------------------------------------------------------------- keep awake: settings */
  var enabled = INFO.keepAwake !== false && !!A;
  var mediaOn = INFO.awakeMedia !== false;
  var lp = LGB && LGB.launchParams ? LGB.launchParams() : {};
  try {
    if (lp.awakeMedia !== undefined) {
      if (lp.awakeMedia === null || lp.awakeMedia === '') { window.localStorage.removeItem('lg.awakeMedia'); }
      else { window.localStorage.setItem('lg.awakeMedia', lp.awakeMedia === false || lp.awakeMedia === 'false' || lp.awakeMedia === 0 ? '0' : '1'); }
    }
    var stored = window.localStorage.getItem('lg.awakeMedia');
    if (stored === '0') { mediaOn = false; } else if (stored === '1') { mediaOn = true; }
  } catch (e2) { /* ignore */ }

  var W = A ? new A.Window({ log: log, onChange: function () { changed(); } }) : null;
  var M = A && enabled && mediaOn ? new A.Media({ document: document, log: log }) : null;
  var keeping = false, lastKeyReport = 0, lastFront = 0, wake = { state: 'none', lock: null, requests: 0, error: null };
  function awakeSeen(at, why) { if (W) { W.seen(at, why); } }
  function human(why) { if (W) { W.human(why); changed(); } }
  function keepOn() { return enabled && !!W && W.tick() && !document.hidden; }

  /* ---------------------------------------------------------------- human actions */
  /* remote keys and the Magic Remote (trusted events only: a script's synthetic key is not a person) */
  function trusted(e) { return !e || e.isTrusted !== false; }
  var lastPointer = 0;
  function remote(why) {
    human(why);
    if (viaTv && Date.now() - lastKeyReport > 5000) { lastKeyReport = Date.now(); report({ human: why }); }
  }
  document.addEventListener('keydown', function (e) {
    if (!trusted(e)) { return; }
    var code = e.keyCode || e.which || 0;
    if (code === 1536 || code === 1537) { return; }          /* cursor shown/hidden: not a key */
    remote('remote key ' + code);
  }, true);
  function pointer(e) {
    if (!trusted(e) || Date.now() - lastPointer < 3000) { return; }
    lastPointer = Date.now();
    remote('remote pointer');
  }
  document.addEventListener('click', pointer, true);
  document.addEventListener('mousemove', pointer, true);
  document.addEventListener('wheel', pointer, true);

  /* phones on the cloud hub (the TV's own hub counts them itself): from the game's Party.host callbacks */
  function hookParty() {
    var P = window.Party;
    if (viaTv || !P || typeof P.host !== 'function' || P.host.__lgAwake) { return; }
    var orig = P.host, lastAim = 0;
    var wrapped = function (opts, cb) {
      if (cb && typeof cb === 'object') {
        ['onEvent', 'onDraw', 'onAim', 'onJoin'].forEach(function (name) {
          var f = cb[name];
          if (typeof f !== 'function') { return; }
          cb[name] = function (p, ev) {
            if (name === 'onJoin') { human('phone: new player'); }
            else if (name !== 'onAim' && !(ev && ev.type === 'aim')) { human('phone: ' + (ev && ev.type || name)); phoneAction(); }
            else if (Date.now() - lastAim >= 2000) { lastAim = Date.now(); human('phone: aim'); }
            return f.apply(this, arguments);
          };
        });
      }
      return orig.apply(this, arguments);
    };
    wrapped.__lgAwake = true;
    P.host = wrapped;
  }
  document.addEventListener('DOMContentLoaded', hookParty);
  window.setTimeout(hookParty, 0);

  /* ---------------------------------------------------------------- layer 1: tvpower, from this page */
  if (enabled && LGB && LGB.screensaver) {
    LGB.screensaver.start({
      clientName: INFO.app,
      decide: function () {
        var on = keepOn(), s = W ? W.status() : {};
        log('screensaver: the TV asks to start it; ' + (on ? 'keep awake: last human action ' + Math.round((s.lastHumanAgo || 0) / 1000) + ' s ago (' + s.why + ')'
          : 'let it come: ' + (document.hidden ? 'the app is in the background' : s.lastHumanAgo === null ? 'nobody played yet' : 'no human action for ' + Math.round((s.lastHumanAgo || 0) / 60000) + ' min')));
        changed();
        window.setTimeout(function () { report(null, true); }, 600);   /* GET /awake shows the answer soon */
        return on;
      },
      log: function (s) { log('screensaver: ' + s); }
    });
  }
  /* ... and from the service (a second voter: "no" only while this page is open and visible and the window is on) */
  function onService() {
    report({ visible: !document.hidden });
    if (!enabled) { return; }
    LGB.call(svc('screensaver'), { on: true, block: true }, function (r) {
      log('screensaver: service registration ' + (r.returnValue ? 'ok' : 'failed: ' + (r.errorText || '')) + ' ' + JSON.stringify(r.first || {}).substring(0, 160));
    });
  }

  /* ---------------------------------------------------------------- layer 3a: a screen Wake Lock, where there is one
     (LG: not an official API for webOS TV; on webOS 22 the request never answers) */
  function wakeLock(on) {
    var nav = window.navigator;
    if (!nav || !nav.wakeLock || typeof nav.wakeLock.request !== 'function') { wake.state = 'none'; return; }
    if (on) {
      if (wake.lock || wake.state === 'pending') { return; }
      wake.state = 'pending'; wake.requests++;
      var t0 = Date.now();
      window.setTimeout(function () { if (wake.state === 'pending') { log('awake: wake lock: no answer in 5 s'); } }, 5000);
      try {
        nav.wakeLock.request('screen').then(function (l) {
          wake.lock = l; wake.state = 'held';
          log('awake: wake lock held (' + (Date.now() - t0) + ' ms)');
          try { l.addEventListener('release', function () { if (wake.lock === l) { wake.lock = null; wake.state = 'released'; } }); } catch (e) { /* ignore */ }
          if (!keeping) { wakeLock(false); }
        }, function (e) { wake.state = 'refused'; wake.error = String(e && (e.name || e.message) || e); log('awake: wake lock refused: ' + wake.error); });
      } catch (e3) { wake.state = 'refused'; wake.error = String(e3); }
    } else if (wake.lock) {
      var l2 = wake.lock; wake.lock = null; wake.state = 'released';
      try { l2.release(); } catch (e4) { /* ignore */ }
    }
  }

  /* ---------------------------------------------------------------- layer 3b: a phone action while the TV's own
     screensaver is in front brings the game back (only then: another app in front is left alone) */
  function phoneAction() {
    if (!enabled || !LGB || !(document.hidden || (document.hasFocus && !document.hasFocus()))) { return; }
    if (Date.now() - lastFront < 10000) { return; }
    lastFront = Date.now();
    LGB.call('luna://com.webos.applicationManager/getForegroundAppInfo', {}, function (r) {
      var id = r && (r.appId || (r.foregroundAppInfo && r.foregroundAppInfo[0] && r.foregroundAppInfo[0].appId)) || '';
      var sys = LGB.system();
      if (!r.returnValue) { log('awake: phone action, the app is not in front; foreground app unknown (' + (r.errorText || '') + ')'); return; }
      if (/screensaver/i.test(id) && sys && typeof sys.activate === 'function') {
        log('awake: phone action while the screensaver (' + id + ') is in front: bring the game back');
        try { sys.activate(); } catch (e) { log('awake: activate: ' + e); }
      } else {
        log('awake: phone action, the app is not in front (' + (id || '?') + '): left alone');
      }
    });
  }

  /* ---------------------------------------------------------------- the state, every second */
  var changeTimer = null, ticks = 0;
  function changed() {
    if (changeTimer) { return; }
    changeTimer = window.setTimeout(function () { changeTimer = null; tick(); }, 50);
  }
  function tick() {
    if (!W) { return; }
    var on = keepOn();
    if (on !== keeping) {
      keeping = on;
      var s = W.status();
      log('awake: ' + (on ? 'keeping the TV awake (' + s.why + ')' : 'not keeping the TV awake (' + (document.hidden ? 'app in the background' : 'no human action for ' + s.minutes + ' min') + ')'));
      wakeLock(on);
      report(null, true);
    }
    if (M) {   /* layer 2: the media keep-alive follows the state */
      if (on && !M.on) { M.start(W.why); } else if (!on && M.on) { M.stop(document.hidden ? 'app in the background' : 'window over'); }
      if (++ticks % 5 === 0) { M.check(); }
    }
  }
  window.setInterval(tick, 1000);
  document.addEventListener('visibilitychange', function () {
    log('visibility: ' + (document.hidden ? 'hidden' : 'visible'));
    if (viaTv) { report({ visible: !document.hidden }, true); }
    tick();
  });
  window.addEventListener('blur', function () { log('window blur'); });
  window.addEventListener('focus', function () { log('window focus'); });

  function status() {
    return { enabled: enabled, keeping: keeping, visible: !document.hidden, window: W ? W.status() : null,
             tvpower: LGB && LGB.screensaver ? LGB.screensaver.status() : null,
             media: M ? M.status() : { on: false, off: enabled && A ? 'setting' : 'keep-awake off' },
             wakeLock: { state: wake.state, requests: wake.requests, error: wake.error }, at: Date.now() };
  }
  /* to the service: remote keys (it counts them into its own window), visibility, and this status for GET /awake */
  var lastReport = 0;
  function report(extra, force) {
    if (!viaTv) { return; }
    if (!extra && !force && Date.now() - lastReport < 14000) { return; }
    lastReport = Date.now();
    var p = { page: status() };
    if (extra) { for (var k in extra) { if (Object.prototype.hasOwnProperty.call(extra, k)) { p[k] = extra[k]; } } }
    if (p.page.tvpower) { p.page.tvpower.log = p.page.tvpower.log.slice(-8); }
    LGB.call(svc('awake'), p, function () { /* ignore */ });
  }
  window.setInterval(function () { report(null, false); }, 15000);
  window.LG_AWAKE = { status: status, window: W, media: M, human: human, tick: tick };
  if (enabled) { log('awake: on (tvpower' + (M ? ' + media keep-alive' : ', media keep-alive off') + '), ' + A.WINDOW_MINUTES + ' min after the last human action'); }
  else { log('awake: off' + (A ? ' (keep_awake false)' : ' (lgawake.js missing)')); }

  beat();

  /* ---------------------------------------------------------------- page log to the service (http://TV:port/lab/log) */
  window.setInterval(function () {
    if (!viaTv || sent >= logBuf.length) { return; }
    var lines = logBuf.slice(sent), n = logBuf.length;
    try {
      var x = new XMLHttpRequest();
      x.open('POST', 'http://127.0.0.1:' + hub.port + '/lab/log', true);
      x.onload = function () { sent = Math.max(sent, n); };
      x.send(lines.join('\n'));
    } catch (e) { /* ignore */ }
  }, 5000);
  window.addEventListener('error', function (e) { log('JS error: ' + (e && e.message) + ' @ ' + (e && e.filename) + ':' + (e && e.lineno)); });
})(window);
