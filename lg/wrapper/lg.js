/* lg.js — loaded first by every game page in an LG package (like shell/src/shell.js on Samsung). ES5.
 * - The Party Hub: window.PARTY_URL = the hub the loader chose (the TV's own service, else the cloud), so party.js
 *   and the QR code use it. The choice is in localStorage 'lg.hub' (written by loader.js just before this page).
 * - Keeps the app's JS service alive while the game is open (a heartbeat subscription; webos-service exits after
 *   ~5 s without one) and starts it again if it died.
 * - Keeps the screensaver away while people play: the TV asks tvpower before its screensaver starts; the answer is
 *   "no" while somebody used the remote or a phone in the last 10 minutes (as Awake.cs does on Samsung).
 * Needs lgbridge.js before it and window.LG_INFO = {app, service, port, party} (lg-info.js). */
(function (window) {
  'use strict';
  var INFO = window.LG_INFO || {};
  var LGB = window.LG;
  var WINDOW_MS = 10 * 60 * 1000;
  var hub = null;
  try { hub = JSON.parse(window.localStorage.getItem('lg.hub') || 'null'); } catch (e) { hub = null; }
  window.LG_HUB = hub;
  if (hub && hub.url) { window.PARTY_URL = hub.url; }

  var logBuf = [];
  function log(s) {
    var line = new Date().toTimeString().substring(0, 8) + ' ' + s;
    logBuf.push(line);
    if (logBuf.length > 200) { logBuf.shift(); }
    if (window.console) { window.console.log('[lg] ' + s); }
  }
  window.LG_LOG = logBuf;
  log('page ' + (INFO.app || '?') + ' hub ' + (hub ? hub.via + ' ' + hub.url : 'none'));

  var lastHuman = 0, serviceHuman = false;
  document.addEventListener('keydown', function () { lastHuman = Date.now(); }, true);
  document.addEventListener('click', function () { lastHuman = Date.now(); }, true);

  /* ---------------------------------------------------------------- the service (only for TV-hub builds) */
  var sub = null, lastBeat = 0, restarting = false;
  function svc(method) { return 'luna://' + INFO.service + '/' + method; }
  function beat() {
    if (!LGB || !INFO.service || !hub || hub.via !== 'tv') { return; }
    if (sub) { sub.cancel(); }
    sub = LGB.subscribe(svc('heartbeat'), {}, function (m) {
      lastBeat = Date.now();
      if (!m.returnValue) { log('heartbeat error ' + (m.errorText || '')); sub = null; restart(); return; }
      if (m.status) { serviceHuman = !!m.status.humanWindow; }
      if (m.human) { serviceHuman = true; lastHuman = Math.max(lastHuman, Date.now()); }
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
        beat();
      });
    }, 1000);
  }
  window.setInterval(function () { if (sub && Date.now() - lastBeat > 20000) { log('heartbeat silent'); sub.cancel(); sub = null; restart(); } }, 5000);
  beat();

  /* ---------------------------------------------------------------- screensaver */
  if (LGB && LGB.screensaver && INFO.keepAwake !== false) {
    LGB.screensaver.start({
      clientName: INFO.app,
      decide: function () { return !document.hidden && ((lastHuman && Date.now() - lastHuman < WINDOW_MS) || serviceHuman); },
      log: function (s) { log('screensaver: ' + s); }
    });
  }

  /* ---------------------------------------------------------------- page log to the service (http://TV:port/lab/log) */
  var sent = 0;
  window.setInterval(function () {
    if (!hub || hub.via !== 'tv' || sent >= logBuf.length) { return; }
    var lines = logBuf.slice(sent), n = logBuf.length;
    try {
      var x = new XMLHttpRequest();
      x.open('POST', 'http://127.0.0.1:' + hub.port + '/lab/log', true);
      x.onload = function () { sent = n; };
      x.send(lines.join('\n'));
    } catch (e) { /* ignore */ }
  }, 5000);
  window.addEventListener('error', function (e) { log('JS error: ' + (e && e.message) + ' @ ' + (e && e.filename) + ':' + (e && e.lineno)); });
})(window);
