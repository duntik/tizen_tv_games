/* Test shim: a PalmServiceBridge that sends calls to the app's own service (run with --dev) over HTTP,
   and answers the platform services with canned replies. Loaded by the Playwright tests before the page. */
(function () {
  var DEV = window.LG_DEV_HUB || 'http://127.0.0.1:8890';
  window.PalmSystem = { identifier: window.LG_APP_ID || 'com.duntik.lg.lab', launchParams: JSON.stringify(window.LG_LAUNCH || {}),
    deviceInfo: JSON.stringify({ modelName: 'TEST', platformVersion: '11.2.0', platformVersionMajor: 11 }), platformBack: function () { window.__back = (window.__back || 0) + 1; },
    activate: function () { window.__activated++; } };
  window.__luna = [];
  window.__ssSubs = []; window.__ssAcks = []; window.__activated = 0;
  window.__ssFire = function (ts) { var t = ts || Date.now(); window.__ssSubs.forEach(function (f) { f({ returnValue: true, timestamp: t }); }); return t; };
  function B() { this.onservicecallback = null; this.es = null; }
  B.prototype.call = function (uri, json) {
    var self = this, m = /^luna:\/\/([^\/]+)\/(.+)$/.exec(uri), p = JSON.parse(json || '{}');
    window.__luna.push(uri);
    function cb(o) { setTimeout(function () { if (self.onservicecallback) { self.onservicecallback(JSON.stringify(o)); } }, 5); }
    if (/\.hub$/.test(m[1])) {
      if (p.subscribe && m[2] === 'heartbeat') { this.es = new EventSource(DEV + '/luna/heartbeat'); this.es.onmessage = function (e) { if (self.onservicecallback) { self.onservicecallback(e.data); } }; return; }
      fetch(DEV + '/luna/' + m[2], { method: 'POST', body: json }).then(function (r) { return r.text(); }).then(function (t) { if (self.onservicecallback) { self.onservicecallback(t); } });
      return;
    }
    if (/connectionmanager/.test(uri)) { cb({ returnValue: true, wired: { state: 'connected', ipAddress: '127.0.0.1' } }); return; }
    if (/config\/getConfigs/.test(uri)) { cb({ returnValue: true, configs: { 'tv.model.modelname': 'TEST65', 'tv.nyx.platformVersion': '11.2.0' } }); return; }
    /* tvpower: registered clients get one request after 300 ms; window.__ssFire(ts) sends another to all of them;
       every answer goes to window.__ssAcks [{clientName, ack, timestamp}] (and the last ack to window.__ssAck) */
    if (/registerScreenSaverRequest/.test(uri)) {
      window.__ssSubs.push(cb);
      cb({ returnValue: true, subscribed: true });
      if (!window.LG_SS_NO_AUTO) { setTimeout(function () { cb({ returnValue: true, timestamp: 12345 }); }, 300); }
      return;
    }
    if (/responseScreenSaverRequest/.test(uri)) { window.__ssAck = p.ack; window.__ssAcks.push({ clientName: p.clientName, ack: p.ack, timestamp: p.timestamp }); cb({ returnValue: true }); return; }
    if (/getPowerState/.test(uri)) { cb({ returnValue: true, state: 'Active' }); return; }
    if (/getForegroundAppInfo/.test(uri)) { cb({ returnValue: true, appId: window.__front || window.PalmSystem.identifier }); return; }
    cb({ returnValue: false, errorText: 'shim: unknown ' + uri });
  };
  B.prototype.cancel = function () { if (this.es) { this.es.close(); } };
  window.PalmServiceBridge = B;
})();
