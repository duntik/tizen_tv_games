/* «Танцуем» — the loader: opens justdancenow.com in a child window with our layer (DANCE_ROOM_JS) inside.
   Pattern proven on this TV by the Songless wrapper (QE65S99H, Tizen 10):
   - a remote page has no `tizen` object, so the TV-only things (keys registration, keep-awake, exit) stay here,
     in the local page; the child talks to us with postMessage;
   - 'write' mode: we XHR the site's HTML ourselves (the widget's <access origin="*"> allows it), put our layer
     first in <head>, document.write it into the child and replaceState to the real address -> our code runs
     before any site script (needed for the user-agent mode and the IME guard);
   - 'direct' mode: a real navigation, and our layer is added the moment the new document appears (60 ms poll).
     Some sites break under document.write; 'auto' falls back to 'direct' when the layer reports no room.
   Writing into a child that sits on a real site page throws SecurityError, so the child is first sent to
   about:blank (Songless lesson). Do not add <tizen:allow-navigation> to config.xml (black screen). */
var Launcher = (function () {
  var L = {
    URL: 'https://justdancenow.com/',
    app: null, busy: false, mode: 'write', closedByUs: false, readyAt: 0, opts: null,
    lines: [], dn: 0, wn: 0
  };
  var pollT = 0, watchT = 0, xhr = null, stuckT = 0;
  var FEATURES = 'scrollbars=no,resizable=no,status=no,location=no,toolbar=no,menubar=no';

  /* ---------- log: memory ring (shown in Settings -> Журнал) + beacons in a --debug build ---------- */
  L.log = function (s) {
    var line = new Date().toTimeString().slice(0, 8) + ' ' + String(s);
    L.lines.push(line);
    if (L.lines.length > 400) { L.lines.shift(); }
    if (L.opts && L.opts.keepLog) { try { TV.store.set('log', L.lines.slice(-200)); } catch (e) {} }
    var dbg = typeof DANCE_DEBUG === 'string' ? DANCE_DEBUG : '';
    if (dbg.indexOf('http') === 0 && (!L.opts || L.opts.debug !== false)) {
      try { new Image().src = dbg + '/l?n=' + (L.dn++) + '&m=' + encodeURIComponent(String(s).slice(0, 600)); } catch (e) {}
    }
  };
  L.debugOn = function () { return !!((typeof DANCE_DEBUG === 'string' && DANCE_DEBUG) || (L.opts && L.opts.keepLog)); };

  /* ---------- TV services: keep the screen on while the room is open ---------- */
  var awake = false;
  function webapis(cb) {
    if (window.webapis && window.webapis.appcommon) { cb(window.webapis); return; }
    if (!window.tizen || L.wapiTried) { return; }
    L.wapiTried = true;
    var s = document.createElement('script');
    s.src = '$WEBAPIS/webapis/webapis.js';
    s.onload = function () { if (window.webapis) { cb(window.webapis); } };
    s.onerror = function () { L.log('webapis.js not available'); };
    document.head.appendChild(s);
  }
  L.keepAwake = function (on) {
    if (on === awake) { return; }
    awake = on;
    try {
      if (window.tizen && tizen.power) {
        if (on) { tizen.power.request('SCREEN', 'SCREEN_NORMAL'); } else { tizen.power.release('SCREEN'); }
        L.log('power ' + (on ? 'request SCREEN_NORMAL' : 'release'));
      }
    } catch (e) { L.log('power failed ' + e); }
    webapis(function (w) {
      try {
        var st = w.appcommon.AppCommonScreenSaverState;
        w.appcommon.setScreenSaver(on ? st.SCREEN_SAVER_OFF : st.SCREEN_SAVER_ON,
          function () { L.log('screensaver ' + (on ? 'off' : 'on')); }, function (e) { L.log('screensaver failed ' + (e && e.message)); });
      } catch (e) { L.log('screensaver failed ' + e); }
    });
  };

  /* ---------- the child window ---------- */
  function splashHtml() {
    return '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="margin:0;background:#0d0a14;color:#fff;' +
      'font:900 140px Arial,sans-serif;height:100vh;display:flex;align-items:center;justify-content:center;letter-spacing:-4px">' +
      '\u0422\u0430\u043d\u0446\u0443\u0435\u043c</body></html>';
  }
  function newWindow(name) {
    var w = null;
    window.__jdtvAllowOpen = true;
    try { w = window.open('about:blank', name, FEATURES); } catch (e) { w = null; }
    window.__jdtvAllowOpen = false;
    return w;
  }
  function cfgFor() {
    var o = L.opts || {};
    return { ua: o.ua || 'auto', hint: o.hint !== false, cookies: o.cookies || 'necessary', debug: L.debugOn(), splashMax: o.splashMax || 20000 };
  }
  function cfgScript() { return 'window.__jdtvCfg=' + JSON.stringify(cfgFor()) + ';'; }

  /* put our layer first into <head>; drop a <meta> CSP that would block it; add <base> for relative URLs */
  L.inject = function (html, url) {
    html = html.replace(/<meta[^>]+http-equiv=["']?content-security-policy[^>]*>/ig, '');
    var head = '<script>window.__jdtvWritten=true;' + cfgScript() +
      'try{history.replaceState(history.state,"",' + JSON.stringify(url) + ');}catch(e){window.__jdtvRsErr=String(e);}</scr' + 'ipt>' +
      (/<base\s/i.test(html) ? '' : '<base href="' + url.replace(/"/g, '') + '">') +
      '<script>' + DANCE_ROOM_JS + '</scr' + 'ipt>';
    var m = /<head[^>]*>/i.exec(html);
    if (m) { return html.slice(0, m.index + m[0].length) + head + html.slice(m.index + m[0].length); }
    m = /<html[^>]*>/i.exec(html);
    if (m) { return html.slice(0, m.index + m[0].length) + '<head>' + head + '</head>' + html.slice(m.index + m[0].length); }
    return head + html;
  };

  function put(url, html, t, blanked) {
    try {
      var d = L.app.document;
      d.open(); d.write(html); d.close();
      L.busy = false;
      L.log('written ' + url + (blanked ? ' (after blank)' : ''));
      return;
    } catch (e) { if (!blanked) { L.log('write failed ' + e); } }
    if (!blanked) {
      try { L.app.__jdtvPass = true; } catch (e2) {}
      try { L.app.location.replace('about:blank'); } catch (e3) { L.log('blank failed ' + e3); }
    }
    if (Date.now() - t > 3000) { fresh(url, html); return; }
    setTimeout(function () {
      var ok = false;
      try { ok = String(L.app.location.href) === 'about:blank'; } catch (e) {}
      if (ok || Date.now() - t <= 3000) { put(url, html, t, true); } else { fresh(url, html); }
    }, 80);
  }
  /* last resort: a new window under another name; the old one is closed after the write */
  function fresh(url, html) {
    L.log('fresh window for ' + url);
    var old = L.app;
    L.app = newWindow('jdn' + (++L.wn));
    if (!L.app) { L.app = old; L.busy = false; L.fail('window'); return; }
    try { L.app.document.open(); L.app.document.write(html); L.app.document.close(); } catch (e) { L.log('fresh write failed ' + e); }
    L.busy = false;
    setTimeout(function () { try { if (old && old !== L.app) { L.closedByUs = true; old.close(); } } catch (e) {} }, 300);
  }

  function loadWrite(url) {
    L.busy = true;
    var x = xhr = new XMLHttpRequest();
    try { x.open('GET', url, true); } catch (e) { L.busy = false; L.fail('network', String(e)); return; }
    x.timeout = 20000;
    x.onerror = function () { if (x !== xhr) { return; } L.busy = false; L.fail('network'); };
    x.ontimeout = function () { if (x !== xhr) { return; } L.busy = false; L.fail('timeout'); };
    x.onload = function () {
      if (x !== xhr) { return; }
      L.log('xhr ' + x.status + ' ' + (x.responseText || '').length + ' chars' + (x.responseURL ? ' final=' + x.responseURL : ''));
      if (x.status < 200 || x.status >= 400) { L.busy = false; L.fail('http', 'HTTP ' + x.status); return; }
      var finalUrl = x.responseURL && x.responseURL.indexOf('http') === 0 ? x.responseURL : url;
      put(finalUrl, L.inject(x.responseText || '', finalUrl), Date.now(), false);
    };
    x.send();
  }
  function loadDirect(url) {
    L.log('direct ' + url);
    L.busy = false;
    L.directAt = Date.now();
    try { L.app.__jdtvPass = true; L.app.location.href = url; } catch (e) { L.log('direct nav failed ' + e); L.fail('window'); }
  }

  /* direct mode (and a safety net for write mode): add the layer to any site page that appears without it */
  function poll() {
    if (!L.app || L.busy) { return; }
    var closed = false;
    try { closed = L.app.closed; } catch (e) {}
    if (closed) { onClosed(); return; }
    try {
      if (L.app.__jdtv) { return; }
      var d = L.app.document;
      if (d && d.documentElement && String(L.app.location.href).indexOf('http') === 0) {
        var s = d.createElement('script');
        s.textContent = cfgScript() + DANCE_ROOM_JS;
        (d.head || d.documentElement).appendChild(s);
        if (L.app.__jdtv) { L.log('layer added to ' + L.app.location.href); }
      }
    } catch (e) {
      if (!L.denied) { L.denied = true; L.log('cannot reach the child document: ' + e); }
      /* the engine keeps a really navigated cross-origin child out of reach: fall back to write mode */
      if (L.mode === 'direct' && Date.now() - L.directAt > 2500) {
        L.log('direct mode denied -> write mode');
        L.mode = 'write';
        L.denied = false;
        loadWrite(L.lastUrl || L.URL);
      }
    }
  }
  function onClosed() {
    var byUs = L.closedByUs;
    L.log('child closed' + (byUs ? ' (by us)' : ''));
    L.stop();
    if (!byUs && L.opts && L.opts.onClosed) { L.opts.onClosed(); }
  }

  L.open = function (opts) {
    L.opts = opts || L.opts || {};
    L.stop(true);
    L.mode = L.opts.mode === 'direct' ? 'direct' : 'write';
    L.readyAt = 0;
    L.denied = false;
    L.closedByUs = false;
    L.app = newWindow('jdn');
    if (!L.app) { L.fail('window'); return false; }
    try { L.app.document.open(); L.app.document.write(splashHtml()); L.app.document.close(); } catch (e) {}
    try { L.app.focus(); } catch (e) {}
    if (L.opts.awake !== false) { L.keepAwake(true); }
    L.log('open ' + L.URL + ' mode=' + L.mode + ' ua=' + cfgFor().ua);
    clearInterval(pollT);
    pollT = setInterval(poll, 60);
    L.go(L.URL);
    return true;
  };
  L.go = function (url) {
    L.lastUrl = url;
    clearTimeout(stuckT);
    if (L.opts.mode === 'auto' && L.mode === 'write') {
      /* auto: if the written page shows no room in 25 s, try a real navigation once */
      stuckT = setTimeout(function () {
        if (L.app && !L.readyAt) { L.log('auto: no room after write, switching to direct'); L.mode = 'direct'; loadDirect(url); }
      }, 25000);
    }
    if (L.mode === 'direct') { loadDirect(url); } else { loadWrite(url); }
  };
  L.reload = function () { L.readyAt = 0; L.go(L.URL); };
  L.focusRoom = function () { try { if (L.app && !L.app.closed) { L.app.focus(); return true; } } catch (e) {} return false; };
  L.isOpen = function () { try { return !!(L.app && !L.app.closed); } catch (e) { return false; } };
  L.post = function (cmd) { try { L.app.postMessage({ jdtvCmd: cmd }, '*'); } catch (e) {} };

  /* stop: close the child, release the screen */
  L.stop = function (keepOpts) {
    clearInterval(pollT); clearTimeout(stuckT);
    if (xhr) { try { xhr.abort(); } catch (e) {} xhr = null; }
    if (L.app) { L.closedByUs = true; try { if (!L.app.closed) { L.app.close(); } } catch (e) {} }
    L.app = null; L.busy = false;
    L.keepAwake(false);
  };
  L.fail = function (kind, detail) {
    L.log('fail ' + kind + (detail ? ' ' + detail : ''));
    var opts = L.opts;
    L.stop();
    if (opts && opts.onFail) { opts.onFail(kind, detail || ''); }
  };

  /* ---------- messages from the layer ---------- */
  window.addEventListener('message', function (ev) {
    var d = ev.data;
    if (!d || d.jdtv !== 1) { return; }
    var a = d.action;
    if (a === 'log') { L.log('room ' + d.msg); return; }
    L.log('msg ' + a + (d.url ? ' ' + d.url : '') + (d.code ? ' code=' + d.code : ''));
    if (a === 'ready') { L.readyAt = Date.now(); clearTimeout(stuckT); if (L.opts.onReady) { L.opts.onReady(d.code || ''); } }
    else if (a === 'reload') { L.reload(); }
    else if (a === 'nav' && d.url) { L.lastUrl = String(d.url); if (L.mode === 'direct') { loadDirect(L.lastUrl); } else { loadWrite(L.lastUrl); } }
    else if (a === 'menu') { L.stop(); if (L.opts.onMenu) { L.opts.onMenu(); } }
    else if (a === 'exit') { L.stop(); if (L.opts.onExit) { L.opts.onExit(); } }
  });

  return L;
})();
