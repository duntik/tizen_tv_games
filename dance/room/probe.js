/* Watchers. The WebSocket / media / audio hooks are always installed (they also drive the network screen and
   the «нажми OK, чтобы включить звук» gate); detailed reports go to the log only in debug builds/settings. */
(function () {
  var P = T.probe = { ws: [], wsOpen: 0, wsOpened: 0, wsClosed: 0, rtc: 0, errors: 0, blockedPlay: [], audio: [], mse: [] };

  /* ---- WebSocket ---- */
  var RawWS = window.WebSocket;
  if (RawWS) {
    var WS = function (url, protocols) {
      var s = protocols === undefined ? new RawWS(url) : new RawWS(url, protocols);
      var rec = { url: String(url), state: 'connecting', t: Date.now() };
      P.ws.push(rec);
      if (P.ws.length > 30) { P.ws.shift(); }
      T.log('ws new ' + U.short(url, 140));
      s.addEventListener('open', function () { rec.state = 'open'; P.wsOpen++; P.wsOpened++; T.log('ws open ' + U.short(url, 100)); });
      s.addEventListener('close', function (ev) {
        if (rec.state === 'open') { P.wsOpen--; }
        rec.state = 'closed'; P.wsClosed++;
        T.log('ws close code=' + ev.code + ' clean=' + ev.wasClean + ' ' + U.short(url, 80));
        if (T.net) { T.net.wsClosed(); }
      });
      s.addEventListener('error', function () { T.log('ws error ' + U.short(url, 100)); });
      return s;
    };
    WS.prototype = RawWS.prototype;
    WS.CONNECTING = 0; WS.OPEN = 1; WS.CLOSING = 2; WS.CLOSED = 3;
    window.WebSocket = WS;
  }

  /* ---- WebRTC (only counted: tells us whether the site uses it) ---- */
  ['RTCPeerConnection', 'webkitRTCPeerConnection'].forEach(function (n) {
    var Raw = window[n];
    if (!Raw) { return; }
    var W = function (a, b) { P.rtc++; T.log('rtc ' + n + ' created'); return new Raw(a, b); };
    W.prototype = Raw.prototype;
    try { W.generateCertificate = Raw.generateCertificate; } catch (x) {}
    window[n] = W;
  });

  /* ---- media: autoplay refusals ---- */
  var HM = window.HTMLMediaElement && HTMLMediaElement.prototype;
  if (HM && HM.play) {
    var rawPlay = HM.play;
    HM.play = function () {
      var el = this, r = rawPlay.apply(this, arguments);
      if (r && r.then) {
        r.then(null, function (err) {
          var name = err && err.name;
          T.log('media play() rejected: ' + name + ' ' + U.short(el.currentSrc || el.src || '', 80));
          if (name === 'NotAllowedError') { if (P.blockedPlay.indexOf(el) < 0) { P.blockedPlay.push(el); } if (T.ui) { T.ui.soundGate(); } }
        });
      }
      return r;
    };
  }
  /* ---- WebAudio: contexts created suspended need a user gesture ---- */
  ['AudioContext', 'webkitAudioContext'].forEach(function (n) {
    var Raw = window[n];
    if (!Raw) { return; }
    var W = function (o) {
      var c = o === undefined ? new Raw() : new Raw(o);
      P.audio.push(c);
      T.log(n + ' created state=' + c.state);
      setTimeout(function () { if (c.state === 'suspended' && T.ui) { T.log('audio context still suspended'); T.ui.soundGate(); } }, 1500);
      return c;
    };
    W.prototype = Raw.prototype;
    window[n] = W;
  });
  /* resume everything after a key press (a remote key is a user activation) */
  P.unlock = function () {
    var n = 0;
    P.audio.forEach(function (c) { try { if (c.state === 'suspended') { c.resume(); n++; } } catch (x) {} });
    P.blockedPlay.forEach(function (el) { try { var r = el.play(); if (r && r.then) { r.then(null, function () {}); } n++; } catch (x) {} });
    P.blockedPlay = [];
    T.log('sound unlock: ' + n);
  };
  P.locked = function () {
    for (var i = 0; i < P.audio.length; i++) { if (P.audio[i].state === 'suspended') { return true; } }
    return P.blockedPlay.length > 0;
  };

  /* ---- Media Source: which codecs the site asks for ---- */
  if (window.MediaSource) {
    try {
      var rawSupp = MediaSource.isTypeSupported;
      MediaSource.isTypeSupported = function (t) { var r = rawSupp.call(MediaSource, t); if (P.mse.length < 20) { P.mse.push(t + '=' + r); T.log('mse isTypeSupported ' + t + ' -> ' + r); } return r; };
      var rawAdd = MediaSource.prototype.addSourceBuffer;
      MediaSource.prototype.addSourceBuffer = function (t) { T.log('mse addSourceBuffer ' + t); return rawAdd.apply(this, arguments); };
    } catch (x) {}
  }

  /* ---- errors ---- */
  window.addEventListener('error', function (ev) {
    P.errors++;
    if (ev.target && ev.target !== window && ev.target.tagName) {
      T.log('resource error ' + ev.target.tagName + ' ' + U.short(ev.target.src || ev.target.href || '', 120));
    } else {
      T.log('js error ' + U.short(ev.message, 160) + ' @' + U.short(ev.filename || '', 80) + ':' + ev.lineno);
    }
  }, true);
  window.addEventListener('unhandledrejection', function (ev) {
    P.errors++;
    var r = ev.reason;
    T.log('unhandled rejection ' + U.short(r && (r.stack || r.message) || r, 160));
  });
  if (T.cfg.debug && window.console && console.error) {
    var rawErr = console.error;
    console.error = function () {
      try { T.log('console.error ' + U.short([].slice.call(arguments).join(' '), 200)); } catch (x) {}
      return rawErr.apply(console, arguments);
    };
  }
  /* failed XHR / fetch (status >= 400 or network error) */
  if (T.cfg.debug) {
    var XO = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (m, u) {
      var x = this, url = String(u);
      x.addEventListener('loadend', function () { if (!x.status || x.status >= 400) { T.log('xhr ' + m + ' ' + U.short(url, 120) + ' -> ' + x.status); } });
      return XO.apply(this, arguments);
    };
    if (window.fetch) {
      var rawFetch = window.fetch;
      window.fetch = function (input) {
        var url = String(input && input.url || input);
        return rawFetch.apply(window, arguments).then(function (r) {
          if (r && r.status >= 400) { T.log('fetch ' + U.short(url, 120) + ' -> ' + r.status); }
          return r;
        }, function (e) { T.log('fetch ' + U.short(url, 120) + ' failed ' + e); throw e; });
      };
    }
  }

  /* ---- DOM report (debug) ---- */
  function desc(e) {
    var s = e.tagName.toLowerCase();
    if (e.id) { s += '#' + e.id; }
    if (typeof e.className === 'string' && e.className) { s += '.' + e.className.split(/\s+/).slice(0, 2).join('.'); }
    return s;
  }
  function rs(r) { return Math.round(r.left) + ',' + Math.round(r.top) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height); }
  P.report = function (tag) {
    if (!T.cfg.debug) { return; }
    try {
      var d = document;
      T.log('== report ' + tag + ' url=' + location.href + ' title=' + U.short(d.title, 60) + ' ready=' + d.readyState +
        ' nodes=' + d.getElementsByTagName('*').length + ' w=' + innerWidth + 'x' + innerHeight + ' dpr=' + devicePixelRatio);
      T.log('ua mode=' + T.ua.mode + ' applied=' + T.ua.applied + ' reads=' + T.ua.reads + ' seen=' + U.short(navigator.userAgent, 150));
      T.log('ua real=' + U.short(T.ua.real, 170));
      T.log('body text: ' + U.short(U.txt(d.body), 300));
      var c = d.querySelectorAll('canvas'), i, r;
      for (i = 0; i < c.length && i < 6; i++) { r = c[i].getBoundingClientRect(); T.log('canvas ' + desc(c[i]) + ' ' + rs(r) + ' buf=' + c[i].width + 'x' + c[i].height); }
      var v = d.querySelectorAll('video,audio');
      for (i = 0; i < v.length && i < 6; i++) {
        var m = v[i];
        T.log(m.tagName.toLowerCase() + ' ' + desc(m) + ' src=' + U.short(m.currentSrc || m.src || '-', 90) + ' rs=' + m.readyState + ' ns=' +
          m.networkState + ' paused=' + m.paused + ' muted=' + m.muted + ' t=' + (m.currentTime || 0).toFixed(1) + ' err=' + (m.error ? m.error.code : '-'));
      }
      var f = d.querySelectorAll('iframe');
      for (i = 0; i < f.length && i < 6; i++) { T.log('iframe ' + U.short(f[i].src || '-', 120) + ' ' + rs(f[i].getBoundingClientRect())); }
      var cl = T.nav ? T.nav.candidates() : [];
      T.log('clickables ' + cl.length + (T.nav && T.nav.scopeName ? ' scope=' + T.nav.scopeName() : ''));
      for (i = 0; i < cl.length && i < 40; i++) { T.log('  ' + desc(cl[i].e) + ' "' + U.short(U.txt(cl[i].e), 40) + '" ' + rs(cl[i].r)); }
      var room = T.site ? T.site.room() : null;
      T.log('room code=' + (room && room.code || '-') + ' qr=' + (room && room.qr ? desc(room.qr) + ' ' + rs(room.qr.getBoundingClientRect()) : '-'));
      T.log('ws total=' + P.ws.length + ' open=' + P.wsOpen + ' closed=' + P.wsClosed + ' rtc=' + P.rtc + ' errors=' + P.errors +
        ' imeBlocked=' + T.guard.blocked + ' offsite=' + T.guard.offsite + ' sound=' + (P.locked() ? 'locked' : 'ok'));
      for (i = 0; i < P.ws.length; i++) { T.log('  ws ' + P.ws[i].state + ' ' + U.short(P.ws[i].url, 120)); }
      if (T.site) { T.log('cookie: ' + T.site.cookieState + ' nags hidden: ' + T.site.nagsHidden); }
    } catch (x) { T.log('report failed ' + x); }
  };
  T.onStart(function () {
    if (!T.cfg.debug) { return; }
    [3000, 10000, 30000].forEach(function (ms) { setTimeout(function () { P.report(ms / 1000 + 's'); }, ms); });
    setInterval(function () { P.report('periodic'); }, 120000);
  });
})();
