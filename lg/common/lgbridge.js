/* lgbridge.js — the few webOS platform calls the LG packages need, without webOSTV.js. Plain ES5, global `LG`.
 *   LG.hasBridge()                 a Luna bus bridge exists (PalmServiceBridge / WebOSServiceBridge)
 *   LG.call(uri, params, cb)       one Luna call; cb(reply) with reply.returnValue false on errors -> {cancel()}
 *   LG.subscribe(uri, params, cb)  the same with subscribe: true; cb on every message -> {cancel()}
 *   LG.system()                    window.webOSSystem || window.PalmSystem (or null)
 *   LG.deviceInfo(cb)              {modelName, platformVersion, ..., configs: {...}, ua, chromium} (deviceInfo + config service)
 *   LG.launchParams()              the app's launch parameters (ares-launch -p '{...}'), {} when none
 *   LG.appId()                     this app's id
 *   LG.screensaver                 keep the TV's screensaver away while people play (tvpower, see below)
 * The bridge is the one webOSTV.js 1.2 uses (new PalmServiceBridge(); .onservicecallback; .call(uri, json); .cancel()). */
(function (window) {
  'use strict';
  if (window.LG && window.LG.__bridge) { return; }
  var LG = window.LG = window.LG || {};
  LG.__bridge = true;
  var live = {};      /* open calls, so the bridge objects are not garbage-collected before they answer */
  var seq = 0;

  function Bridge() { return window.WebOSServiceBridge || window.PalmServiceBridge || null; }
  LG.hasBridge = function () { return !!Bridge(); };
  LG.bridgeName = function () { return window.PalmServiceBridge ? 'PalmServiceBridge' : window.WebOSServiceBridge ? 'WebOSServiceBridge' : null; };
  LG.system = function () { return window.webOSSystem || window.PalmSystem || null; };

  function request(uri, params, cb, subscribe) {
    var id = ++seq, B = Bridge(), handle = { cancelled: false, id: id };
    params = params || {};
    if (subscribe) { params.subscribe = true; }
    handle.cancel = function () {
      if (handle.cancelled) { return; }
      handle.cancelled = true;
      var b = live[id];
      delete live[id];
      if (b) { try { b.cancel(); } catch (e) { /* ignore */ } }
    };
    if (!B) {
      window.setTimeout(function () { if (!handle.cancelled) { cb({ returnValue: false, errorCode: -1, errorText: 'no Luna bridge (not a webOS app)' }); } }, 0);
      return handle;
    }
    var bridge;
    try { bridge = new B(); } catch (e) {
      window.setTimeout(function () { cb({ returnValue: false, errorCode: -1, errorText: 'bridge: ' + e }); }, 0);
      return handle;
    }
    live[id] = bridge;
    bridge.onservicecallback = function (text) {
      if (handle.cancelled) { return; }
      var r;
      try { r = JSON.parse(text); } catch (e) { r = { returnValue: false, errorCode: -1, errorText: String(text) }; }
      if (r.errorCode || r.returnValue === false) { r.returnValue = false; } else { r.returnValue = true; }
      if (!subscribe) { delete live[id]; handle.cancelled = true; }
      try { cb(r); } catch (e2) { if (window.console) { window.console.error('LG.call callback: ' + e2); } }
    };
    try { bridge.call(uri, JSON.stringify(params)); }
    catch (e3) {
      delete live[id];
      window.setTimeout(function () { cb({ returnValue: false, errorCode: -1, errorText: 'call: ' + e3 }); }, 0);
    }
    return handle;
  }
  LG.call = function (uri, params, cb) { return request(uri, params, cb || function () {}, false); };
  LG.subscribe = function (uri, params, cb) { return request(uri, params, cb || function () {}, true); };

  function parseJson(s) { if (!s) { return null; } if (typeof s === 'object') { return s; } try { return JSON.parse(s); } catch (e) { return null; } }
  LG.launchParams = function () {
    var sys = LG.system();
    var p = sys ? parseJson(sys.launchParams) : null;
    return p && typeof p === 'object' ? p : {};
  };
  LG.appId = function () {
    var sys = LG.system();
    var id = sys && (sys.identifier || sys.appId);
    if (id) { return String(id).split(' ')[0]; }
    return window.LG_APP_ID || null;
  };

  /* {modelName, platformVersion, platformVersionMajor..., screenWidth, configs: {tv.nyx.platformVersion, ...}, ua, chromium} */
  LG.deviceInfo = function (cb) {
    var info = {}, sys = LG.system(), d = sys ? parseJson(sys.deviceInfo) : null, k;
    if (d) { for (k in d) { if (Object.prototype.hasOwnProperty.call(d, k)) { info[k] = d[k]; } } }
    try { info.ua = String(window.navigator.userAgent || ''); } catch (e) { info.ua = ''; }
    var m = /Chrome\/(\d+[\d.]*)/.exec(info.ua);
    info.chromium = m ? m[1] : null;
    info.screen = window.screen ? window.screen.width + 'x' + window.screen.height : '';
    info.window = window.innerWidth + 'x' + window.innerHeight + ' @' + (window.devicePixelRatio || 1);
    var done = false;
    function finish() { if (!done) { done = true; cb(info); } }
    LG.call('luna://com.webos.service.config/getConfigs', { configNames: [
      'tv.model.modelname', 'tv.nyx.platformVersion', 'tv.nyx.firmwareVersion', 'tv.hw.displayType',
      'tv.hw.panelResolution', 'tv.hw.ddrSize', 'tv.model.TVBrandName'] }, function (r) {
      info.configs = r.configs || null;
      if (!r.returnValue) { info.configsError = r.errorText; }
      finish();
    });
    window.setTimeout(finish, 2500);
  };

  /* The webOS version from the platform version: 4.x->webOS 4, 5->5, 6->6, 7->22, 8->23, 9->24, 10->25, 11->26 */
  LG.webosName = function (info) {
    var v = (info && info.configs && info.configs['tv.nyx.platformVersion']) || (info && info.platformVersion) || '';
    var major = parseInt(String(v).split('.')[0], 10);
    if (!major) { return v ? 'webOS ' + v : 'unknown'; }
    var names = { 7: '22', 8: '23', 9: '24', 10: '25', 11: '26' };
    return 'webOS ' + (names[major] ? names[major] + ' (' + v + ')' : v);
  };

  /* ------------------------------------------------------------------ screensaver
   * The TV asks every registered client before it starts its screensaver; an answer {ack: false} keeps it away.
   * The same calls as Kodi's webOS port (xbmc/windowing/wayland/OSScreenSaverWebOS.cpp):
   *   luna://com.webos.service.tvpower/power/registerScreenSaverRequest {subscribe: true, clientName}
   *   -> a message with `timestamp` when the screensaver is about to start
   *   luna://com.webos.service.tvpower/power/responseScreenSaverRequest {clientName, ack, timestamp}
   * (SDL-webOS, RetroArch and the YouTube ports do the same; tvpower waits ~3 s for the answers, then goes on). The
   * TV asks only when its own timeout is over: a few minutes on OLED, 30 min with screenSaverProperties type 2.
   * opts.decide() -> true to block this time (e.g. "somebody played in the last 10 minutes"). */
  LG.screensaver = (function () {
    var st = { on: false, sub: null, requests: 0, blocked: 0, allowed: 0, failed: 0, last: null, error: null, first: null, since: null, name: null, log: [] };
    var opts = {};
    function note(s) { st.log.push(new Date().toTimeString().substring(0, 8) + ' ' + s); if (st.log.length > 30) { st.log.shift(); } if (opts.log) { opts.log(s); } }
    return {
      start: function (o) {
        opts = o || {};
        if (st.sub) { return; }
        st.on = true; st.error = null; st.first = null; st.since = Date.now();
        var name = st.name = opts.clientName || LG.appId() || 'lg-app';
        note('register as ' + name);
        st.sub = LG.subscribe('luna://com.webos.service.tvpower/power/registerScreenSaverRequest', { clientName: name }, function (r) {
          if (!st.first) { st.first = JSON.stringify(r).substring(0, 200); note('register: ' + st.first); }
          if (!r.returnValue) { st.error = r.errorText || ('errorCode ' + r.errorCode); note('error: ' + st.error); return; }
          if (r.timestamp === undefined || r.timestamp === null) { return; }
          st.requests++; st.last = Date.now();
          var block = true;
          try { block = opts.decide ? !!opts.decide(r) : true; } catch (e) { block = true; }
          if (block) { st.blocked++; } else { st.allowed++; }
          var t0 = Date.now();
          LG.call('luna://com.webos.service.tvpower/power/responseScreenSaverRequest',
            { clientName: name, ack: !block, timestamp: r.timestamp }, function (r2) {
              if (!r2.returnValue) { st.failed++; }
              note('request #' + st.requests + ' ' + JSON.stringify(r).substring(0, 120) + ' -> ack ' + !block + (block ? ' (keep awake)' : ' (let it come)') +
                   ': ' + (r2.returnValue ? 'ok' : 'error ' + (r2.errorText || r2.errorCode)) + ' in ' + (Date.now() - t0) + ' ms');
              if (opts.onRequest) { opts.onRequest(!block, r, r2); }
            });
        });
      },
      stop: function () { if (st.sub) { st.sub.cancel(); st.sub = null; note('unregistered'); } st.on = false; },
      status: function () {
        return { on: st.on, name: st.name, first: st.first, requests: st.requests, blocked: st.blocked, allowed: st.allowed, failed: st.failed,
                 last: st.last, since: st.since, error: st.error, log: st.log.slice(0) };
      }
    };
  })();
})(window);
