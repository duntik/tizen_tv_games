/* Key routing, network watch, start-up. Runs last in the bundle. */
(function () {
  var UI = T.ui, NAV = T.nav;

  /* ---------- remote ---------- */
  function onKey(ev) {
    var k = ev.keyCode;
    if (k === K.EXIT) { U.stop(ev); T.exit(); return; }
    /* a text field the user opened on purpose: keys belong to it and to the TV keyboard, Back closes it */
    if (T.guard.editing && document.activeElement === T.guard.editing) {
      if (k === K.BACK || k === K.ESC || k === K.LGBACK || k === K.IME_CANCEL || k === K.IME_DONE) { if (k !== K.IME_DONE) { U.stop(ev); } T.guard.endField(); }
      return;
    }
    if (UI.splashOn()) {
      /* while loading: Back opens the menu (so a stuck load never traps), everything else waits */
      U.stop(ev);
      if (K.isBack(k)) { UI.hideSplash('back during load'); UI.menu(); }
      return;
    }
    if (UI.panel) { U.stop(ev); UI.key(k); return; }
    if (K.isBack(k) || k === K.BKSP) { U.stop(ev); UI.menu(); return; }
    if (k === K.RED) { U.stop(ev); UI.confirmReload(); return; }
    if (k === K.GREEN) { U.stop(ev); UI.hint(); return; }
    if (k === K.YELLOW) { U.stop(ev); NAV.setMode(NAV.mode === 'cursor' ? 'focus' : 'cursor', 'yellow');
      UI.toast(NAV.mode === 'cursor' ? 'Курсор: стрелки — двигать, OK — нажать' : 'Рамка: стрелки — по кнопкам сайта'); return; }
    if (k === K.BLUE) { U.stop(ev); UI.help(); return; }
    if (K.isArrow(k) || k === K.OK) {
      U.stop(ev);
      if (UI.hintOn() && T.cfg.debug) { T.log('key with hint on'); }
      NAV.shown = true;
      NAV.key(k);
      return;
    }
    /* digits, media keys and the rest go to the site as they are */
  }
  /* keyup / keypress of the keys we own never reach the site */
  function eat(ev) {
    var k = ev.keyCode;
    if (T.guard.editing && document.activeElement === T.guard.editing) { return; }
    if (K.isArrow(k) || k === K.OK || K.isBack(k) || k === K.BKSP || (k >= 403 && k <= 406)) { U.stop(ev); }
  }

  /* ---------- network ---------- */
  var net = T.net = { state: 'ok' };
  function setNet(s) {
    if (net.state === s) { return; }
    var was = net.state;
    net.state = s;
    T.log('network ' + s);
    if (s === 'offline') { UI.hideSplash('offline'); UI.net('offline'); }
    else if (was === 'offline') { UI.net('back'); }
  }
  net.wsClosed = function () {
    /* the last open socket went down while the browser says offline: that is a network loss */
    if (T.probe.wsOpen <= 0 && navigator.onLine === false) { setNet('offline'); }
  };
  window.addEventListener('offline', function () { setNet('offline'); });
  window.addEventListener('online', function () { setNet('online'); });

  /* ---------- the loader may talk to us ---------- */
  window.addEventListener('message', function (ev) {
    var d = ev.data;
    if (!d || d.jdtvCmd === undefined) { return; }
    if (d.jdtvCmd === 'report') { T.probe.report('requested'); }
    else if (d.jdtvCmd === 'menu') { if (!UI.panel) { UI.menu(); } }
  });

  /* ---------- watch the page: splash, cookie banner, nags ---------- */
  var cookieTries = 0;
  function tick() {
    var now = Date.now() - T.t0;
    if (UI.splashOn()) {
      if (T.site.ready()) { T.site.dismissCookies(); UI.hideSplash('room on screen'); T.post({ action: 'ready', code: T.site.lastRoom.code || '' }); }
      else if (document.readyState === 'complete' && now > (T.cfg.splashMax || 20000)) {
        UI.hideSplash('timeout, no room found');
        T.post({ action: 'ready', code: '' });
      }
    } else if (UI.soundPending && !UI.panel) { UI.soundGate(); }
    if (cookieTries < 12 && now > 1200 * (cookieTries + 1)) { cookieTries++; T.site.dismissCookies(); }
    if (!UI.splashOn()) { T.site.hideNags(); }
  }

  function start() {
    T.log('layer start ' + location.href + ' written=' + T.written + ' opener=' + T.hasParent() + ' ua=' + T.ua.mode + '/' + T.ua.applied);
    for (var i = 0; i < T.starts.length; i++) { try { T.starts[i](); } catch (x) { T.log('start failed ' + x); } }
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', eat, true);
    window.addEventListener('keypress', eat, true);
    setInterval(tick, 300);
    if (navigator.onLine === false) { setNet('offline'); }
  }
  /* in <head> (the loader's write mode) <html> already exists: start right away so the splash covers the page.
     Injected even earlier (CDP addScriptToEvaluateOnNewDocument, a console paste on about:blank) there is no
     <html> yet: start the moment it appears. */
  if (document.documentElement) { start(); }
  else if (window.MutationObserver) {
    var mo = new MutationObserver(function () { if (document.documentElement) { mo.disconnect(); start(); } });
    mo.observe(document, { childList: true });
  } else { document.addEventListener('DOMContentLoaded', start); }
})();
