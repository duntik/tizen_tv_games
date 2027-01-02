/* LG Lab — a test app for LG webOS TVs (not a game). It finds out how phones can reach a game on an LG TV:
 *   A  a Party Hub inside the app's own JS service (Node on the TV), phones on the home Wi-Fi
 *   B  the cloud Party Hub (cloud/worker), TV and phones meet over the internet
 *   C  a WebRTC data channel (checked here as a loopback inside the TV: is it there, does it open, how fast)
 * and the platform facts the port needs (webOS / Chromium / Node versions, keeping the service alive,
 * keeping the screensaver away — rows 17-18, tvpower veto and media keep-alive, each a timed idle test —, remote keys
 * and the Magic Remote pointer).
 * Everything is shown on screen and logged; the log can be read from a computer at http://<TV>:<port>/lab/log,
 * through a cloud room (lg/lab/tools/cloud_log.py), or sent to a beacon (dance/tools/beacon_server.py).
 * Launch parameters (stored for later starts):  ares-launch -d tv com.duntik.lg.lab -p '{"cloud":"https://…","log":"http://<mac>:8765"}'
 * Plain ES5 (Chromium 38+). */
(function () {
  'use strict';
  var INFO = window.LAB_INFO || {};
  var VERSION = INFO.version || 'dev';
  var APP = INFO.app || (window.LG && LG.appId()) || 'com.duntik.lg.lab';
  var SVC = INFO.service || APP + '.hub';
  var PORT = INFO.port || 8890;
  var T0 = Date.now();

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) { e.className = cls; } if (text !== undefined) { e.textContent = text; } return e; }
  function now() { return Date.now(); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function hms(t) { var d = new Date(t); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()); }
  function js(o) { try { return JSON.stringify(o); } catch (e) { return String(o); } }
  function median(a) { if (!a.length) { return null; } var b = a.slice(0).sort(function (x, y) { return x - y; }); return b[Math.floor((b.length - 1) / 2)]; }
  function pct(a, p) { if (!a.length) { return null; } var b = a.slice(0).sort(function (x, y) { return x - y; }); return b[Math.min(b.length - 1, Math.floor(b.length * p))]; }
  function stats(a) { return a.length ? 'n=' + a.length + ' min ' + Math.min.apply(null, a) + ' med ' + median(a) + ' p90 ' + pct(a, 0.9) + ' max ' + Math.max.apply(null, a) + ' ms' : 'no samples'; }

  /* ------------------------------------------------------------------ fit the 1920x1080 stage */
  function fit() {
    var s = Math.min(window.innerWidth / 1920, window.innerHeight / 1080) || 1;
    $('stage').style.transform = 'scale(' + s + ')';
  }
  window.addEventListener('resize', fit);

  /* ------------------------------------------------------------------ log */
  var LOG = [], logSeq = 0, sentA = 0, beaconSeq = 0;
  function log(s) {
    var line = hms(now()) + '.' + String(1000 + now() % 1000).substring(1) + ' ' + s;
    LOG.push(line); logSeq++;
    if (LOG.length > 4000) { LOG.shift(); sentA = Math.max(0, sentA - 1); }
    if (window.console) { window.console.log('[lab] ' + s); }
    beacon(line);
    renderTail();
  }
  function renderTail() {
    var t = $('logtail');
    if (t) { t.textContent = LOG.slice(-26).join('\n'); }
    if (!$('full').className) { $('full').firstChild.textContent = LOG.slice(-70).join('\n'); }
  }
  window.addEventListener('error', function (e) { log('JS error: ' + (e && e.message) + ' @ ' + (e && e.filename) + ':' + (e && e.lineno)); });

  /* ------------------------------------------------------------------ config (launch params, stored) */
  var cfg = {};
  try { cfg = JSON.parse(window.localStorage.getItem('lglab.cfg') || '{}') || {}; } catch (e) { cfg = {}; }
  var lp = window.LG ? LG.launchParams() : {};
  ['cloud', 'log', 'transport', 'ssmin'].forEach(function (k) {
    if (lp[k] !== undefined) { cfg[k] = lp[k] === '' ? null : lp[k]; }
  });
  if (cfg.cloud) { cfg.cloud = String(cfg.cloud).replace(/\/+$/, ''); }
  try { window.localStorage.setItem('lglab.cfg', js(cfg)); } catch (e2) { /* ignore */ }

  function beacon(line) {
    if (!cfg.log) { return; }
    try { var img = new Image(); img.src = String(cfg.log).replace(/\/+$/, '') + '/l?n=' + (++beaconSeq) + '&m=' + encodeURIComponent(line); } catch (e) { /* ignore */ }
  }

  /* ------------------------------------------------------------------ HTTP */
  function xhr(method, url, body, timeout, cb) {
    var x = new XMLHttpRequest(), t0 = now(), done = false;
    function fin(err, status, text) {
      if (done) { return; } done = true;
      var data = text;
      try { data = JSON.parse(text); } catch (e) { /* text */ }
      cb(err, status, data, now() - t0);
    }
    try {
      x.open(method, url, true);
      x.timeout = timeout || 6000;
      x.onload = function () { fin(null, x.status, x.responseText); };
      x.onerror = function () { fin('network error', 0, null); };
      x.ontimeout = function () { fin('timeout', 0, null); };
      if (body !== null && body !== undefined) { x.setRequestHeader('Content-Type', 'text/plain'); x.send(typeof body === 'string' ? body : js(body)); }
      else { x.send(); }
    } catch (e) { fin('xhr: ' + e, 0, null); }
  }
  /* n sequential GETs, cb(samples, errors) */
  function timedGets(url, n, cb) {
    var samples = [], errors = [];
    (function one(i) {
      if (i >= n) { cb(samples, errors); return; }
      xhr('GET', url + (url.indexOf('?') >= 0 ? '&' : '?') + '_=' + now() + i, null, 5000, function (err, st, d, ms) {
        if (err || st !== 200) { errors.push(err || ('HTTP ' + st)); } else { samples.push(ms); }
        one(i + 1);
      });
    })(0);
  }

  /* ------------------------------------------------------------------ tests table */
  var TESTS = [], BY = {}, sel = 0;
  function T(id, label, run) { var t = { id: id, label: label, run: run, res: '…', info: '' }; TESTS.push(t); BY[id] = t; return t; }
  function set(id, res, info) {
    var t = BY[id];
    if (!t) { return; }
    t.res = res; t.info = info === undefined ? t.info : String(info);
    log('[' + id + '] ' + res + (info !== undefined ? ' ' + info : ''));
    renderRow(t);
    reportState();
  }
  function renderTable() {
    var tb = $('tests').firstChild;
    tb.innerHTML = '';
    TESTS.forEach(function (t, i) {
      var tr = el('tr');
      tr.appendChild(el('td', 'n', String(i + 1)));
      tr.appendChild(el('td', 'lbl', t.label));
      tr.appendChild(el('td', 'res'));
      tr.appendChild(el('td', 'info'));
      tr.addEventListener('click', function () { sel = i; renderSel(); runOne(t); });
      tr.addEventListener('mousemove', function () { if (sel !== i) { sel = i; renderSel(); } });
      t.tr = tr;
      tb.appendChild(tr);
      renderRow(t);
    });
    renderSel();
  }
  function renderRow(t) {
    if (!t.tr) { return; }
    var cls = { OK: 'ok', FAIL: 'fail', RUN: 'run', WAIT: 'wait', SKIP: 'skip', WARN: 'warn' }[t.res] || '';
    var r = t.tr.childNodes[2];
    r.textContent = t.res; r.className = 'res ' + cls;
    t.tr.childNodes[3].textContent = t.info;
  }
  function renderSel() { TESTS.forEach(function (t, i) { if (t.tr) { t.tr.className = i === sel ? 'sel' : ''; } }); }
  function runOne(t) { if (t.run) { set(t.id, 'RUN', ''); try { t.run(); } catch (e) { set(t.id, 'FAIL', 'exception ' + e); } } }

  /* ------------------------------------------------------------------ state shared with the service and the cloud */
  var S = { device: null, svc: null, pid: null, restarts: 0, hubA: null, ip: null, keys: [], pointer: { moves: 0, clicks: 0, cursor: null },
            hidden: [], phones: {}, ssMode: 'window', ssTests: [], ssControl: null, rtc: null };
  var stateTimer = null;
  function summary() {
    var tests = {};
    TESTS.forEach(function (t) { tests[t.id] = { label: t.label, res: t.res, info: t.info }; });
    return { lab: VERSION, app: APP, at: now(), uptime: now() - T0, device: S.device, service: S.svc, restarts: S.restarts,
             hubA: S.hubA, cloud: cfg.cloud || null, tests: tests, phones: S.phones, keys: S.keys.slice(-10), pointer: S.pointer,
             hidden: S.hidden, screensaver: window.LG ? LG.screensaver.status() : null, ssMode: S.ssMode, ssTests: S.ssTests,
             ssTest: SST ? { kind: SST.kind, leftMs: SST.dur - (now() - SST.t0), sign: SST.sign, asks: SST.asks } : null,
             media: media ? media.status() : null, power: powerState, foreground: frontApp, rafGapMax: rafGapMax };
  }
  function reportState() {
    if (stateTimer) { return; }
    stateTimer = window.setTimeout(function () {
      stateTimer = null;
      if (S.svc) { LG.call('luna://' + SVC + '/state', { state: summary() }, function () {}); }
    }, 500);
  }
  /* new log lines to the service (GET http://<TV>:<port>/lab/log shows them), every 2 s */
  window.setInterval(function () {
    if (!S.hubA || sentA >= LOG.length) { return; }
    var lines = LOG.slice(sentA), upTo = LOG.length;
    xhr('POST', 'http://127.0.0.1:' + S.port + '/lab/log', lines.join('\n'), 4000, function (err, st) { if (!err && st === 200) { sentA = Math.max(sentA, upTo); } });
  }, 2000);

  /* ------------------------------------------------------------------ device and service */
  T('bridge', 'Luna bridge', function () {
    if (!window.LG) { set('bridge', 'FAIL', 'lgbridge.js missing'); return; }
    var sys = LG.system();
    set('bridge', LG.hasBridge() ? 'OK' : 'FAIL', (LG.bridgeName() || 'no PalmServiceBridge / WebOSServiceBridge') +
        ' · system: ' + (window.webOSSystem ? 'webOSSystem' : window.PalmSystem ? 'PalmSystem' : 'none') + ' · app id ' + (LG.appId() || '?') +
        ' · launch params ' + js(lp));
  });
  T('device', 'TV / webOS / Chromium', function () {
    LG.deviceInfo(function (d) {
      S.device = d;
      var c = d.configs || {};
      var line1 = (c['tv.model.modelname'] || d.modelName || '?') + ' · ' + LG.webosName(d) + ' · firmware ' + (c['tv.nyx.firmwareVersion'] || d.firmwareVersion || '?') +
                  ' · ' + (c['tv.hw.displayType'] || '') + ' ' + (c['tv.hw.panelResolution'] || '') + ' · Chromium ' + (d.chromium || '?');
      $('tv').textContent = line1 + '\nscreen ' + d.screen + ' · window ' + d.window + '\n' + d.ua;
      set('device', d.chromium ? 'OK' : 'WARN', line1);
      log('deviceInfo ' + js(d).substring(0, 1500));
    });
  });
  T('svc', 'Service start (Node)', function () { startService(true); });
  T('port', 'Hub listens on a LAN port', null);
  T('ip', 'LAN IP (service / connection manager)', function () { checkIp(); });
  T('loop', 'App → hub over 127.0.0.1', function () { appToHub('loop', '127.0.0.1'); });
  T('lan', 'App → hub over the LAN IP', function () { appToHub('lan', S.ip); });
  T('roomA', 'Room + host stream on the TV hub', function () { openRoomA(); });
  T('phoneA', 'A: phone → TV hub (scan QR A)', null);
  T('alive', 'Service stays alive (heartbeat)', function () { resubscribe('manual'); });
  T('keep', 'Keep-alive without the app (Yellow)', function () { keepAliveTest(); });
  T('self', 'Service self-test (binds, outbound)', function () { selfTest(); });
  T('cloud', 'B: cloud hub reachable from the TV', function () { cloudHealth(); });
  T('roomB', 'B: room + host stream on the cloud', function () { openRoomB(); });
  T('phoneB', 'B: phone → cloud hub (scan QR B)', null);
  T('rtc', 'C: WebRTC data channel (loopback)', function () { rtcTest(); });
  T('ss', 'Screensaver A: tvpower veto', function () { ssTest('A'); });
  T('ssSvc', 'Screensaver B: media keep-alive', function () { ssTest('B'); });
  T('store', 'localStorage', function () { storeTest(); });
  T('keys', 'Remote keys / Magic Remote pointer', null);

  function startService(manual) {
    var t0 = now();
    set('svc', 'RUN', 'luna://' + SVC + '/start …');
    LG.call('luna://' + SVC + '/start', { port: PORT, tries: 10, upstream: cfg.cloud || null }, function (r) {
      var ms = now() - t0;
      if (!r.returnValue) {
        set('svc', 'FAIL', (r.errorText || 'error') + ' (' + ms + ' ms) — is the service in the package? errorCode ' + r.errorCode);
        set('port', 'SKIP', 'no service'); ['loop', 'lan', 'roomA', 'phoneA', 'alive', 'self', 'ssSvc', 'keep'].forEach(function (id) { set(id, 'SKIP', 'no service'); });
        if (r.listening === false || r.port === null) { set('port', 'FAIL', r.errorText || ''); }
        return;
      }
      S.svc = r; S.pid = r.pid; S.port = r.port; S.ip = r.ip;
      S.hubA = r.ip ? 'http://' + r.ip + ':' + r.port : null;
      set('svc', 'OK', 'Node ' + r.node + ' · pid ' + r.pid + ' uid ' + r.uid + ' · answer in ' + ms + ' ms' + (r.already ? ' (was running ' + Math.round(r.uptime / 1000) + ' s)' : '') +
          ' · data dir ' + (r.dataDir || 'none') + ' · ' + r.arch + ' · rss ' + Math.round((r.mem || 0) / 1048576) + ' MB');
      set('port', r.listening ? 'OK' : 'FAIL', r.listening ? r.host + ':' + r.port + ' (LAN reachability: see A: phone)' : (r.startError || 'not listening'));
      if (!manual) { subscribe(); }
      checkIp();
      appToHub('loop', '127.0.0.1');
      window.setTimeout(function () { appToHub('lan', S.ip); }, 600);
      window.setTimeout(openRoomA, 1200);
      window.setTimeout(selfTest, 2500);
      window.setTimeout(ssService, 6000);
    });
  }

  function checkIp() {
    LG.call('luna://com.webos.service.connectionmanager/getStatus', {}, function (r) {
      var cm = null;
      if (r.returnValue) {
        var w = r.wired || {}, f = r.wifi || {};
        cm = (w.state === 'connected' && w.ipAddress) ? 'wired ' + w.ipAddress : (f.state === 'connected' && f.ipAddress) ? 'wifi ' + f.ipAddress + (f.ssid ? '' : '') : 'none';
      }
      var ips = S.svc && S.svc.ips ? S.svc.ips.map(function (a) { return a.name + ' ' + a.address; }).join(', ') : '?';
      var same = cm && S.ip && cm.indexOf(S.ip) >= 0;
      set('ip', S.ip ? (same || !cm ? 'OK' : 'WARN') : 'FAIL', 'service: ' + ips + ' · connectionmanager: ' + (cm || (r.errorText || 'n/a')) + (cm && !same ? ' (differs!)' : ''));
      log('connectionmanager ' + js(r).substring(0, 600));
    });
  }

  function appToHub(id, host) {
    if (!S.svc || !host) { set(id, 'SKIP', 'no service / no IP'); return; }
    set(id, 'RUN', 'GET http://' + host + ':' + S.port + '/health ×10');
    timedGets('http://' + host + ':' + S.port + '/health', 10, function (samples, errors) {
      set(id, samples.length ? (errors.length ? 'WARN' : 'OK') : 'FAIL', stats(samples) + (errors.length ? ' · errors: ' + errors.slice(0, 3).join(', ') : ''));
    });
  }

  /* ------------------------------------------------------------------ heartbeat: is the service alive? */
  var hb = null, hbLast = 0, hbCount = 0;
  function subscribe() {
    if (hb) { hb.cancel(); }
    hbCount = 0;
    var t0 = now();
    hb = LG.subscribe('luna://' + SVC + '/heartbeat', {}, function (m) {
      hbLast = now();
      if (!m.returnValue) {
        log('heartbeat error: ' + js(m));
        set('alive', 'FAIL', 'subscription ended: ' + (m.errorText || '?') + ' — restarting the service');
        hb = null;
        window.setTimeout(function () { resubscribe('error'); }, 1500);
        return;
      }
      hbCount++;
      if (m.pid && S.pid && m.pid !== S.pid) { S.restarts++; log('service pid changed ' + S.pid + ' -> ' + m.pid); S.pid = m.pid; }
      if (m.status && m.status.pid && S.pid && m.status.pid !== S.pid) { S.restarts++; S.pid = m.status.pid; }
      if (m.key) { log('key from the computer: ' + m.key); remoteKey(m.key); }
      if (m.seen) { onSeen(m.seen); }
      if (m.human) { /* a phone action */ }
      if (m.screensaver) { sstEvent('ask', 'the TV asked the service, answer ack ' + m.screensaver.ack); ssShow(); }
      if (m.status) {
        S.brief = m.status;
        var up = Math.round(m.status.uptime / 1000);
        set('alive', S.restarts ? 'WARN' : 'OK', 'pid ' + m.status.pid + ' up ' + up + ' s · messages ' + hbCount + ' · restarts seen ' + S.restarts +
            ' · rooms ' + m.status.rooms + ' players ' + m.status.players + ' · requests ' + m.status.requests +
            (m.status.lastHumanAgo !== null ? ' · last phone action ' + Math.round(m.status.lastHumanAgo / 1000) + ' s ago' : ''));
      }
      if (hbCount === 1) { log('heartbeat first message after ' + (now() - t0) + ' ms: ' + js(m).substring(0, 300)); }
    });
  }
  function resubscribe(why) {
    log('resubscribe (' + why + ')');
    LG.call('luna://' + SVC + '/start', { port: PORT, tries: 10, upstream: cfg.cloud || null }, function (r) {
      if (r.returnValue) {
        if (S.pid && r.pid !== S.pid) { S.restarts++; log('service restarted: pid ' + S.pid + ' -> ' + r.pid + ', port ' + r.port); }
        S.pid = r.pid; S.svc = r; S.port = r.port;
        if (r.ip && r.ip !== S.ip) { S.ip = r.ip; S.hubA = 'http://' + r.ip + ':' + r.port; }
      }
      subscribe();
    });
  }
  /* a subscription that stops talking: the service is gone */
  window.setInterval(function () {
    if (hb && hbLast && now() - hbLast > 16000) { log('heartbeat silent for 16 s'); set('alive', 'FAIL', 'no heartbeat for 16 s'); hbLast = now(); resubscribe('silent'); }
  }, 4000);

  /* Yellow: without the subscription, is the service killed (≈5 s idle in webos-service)? And with a keepAlive activity? */
  var keepRunning = false;
  function keepAliveTest() {
    if (!S.svc || keepRunning) { return; }
    keepRunning = true;
    var p0 = S.pid, out = [];
    set('keep', 'RUN', '1/2: no subscription for 15 s …');
    if (hb) { hb.cancel(); hb = null; }
    window.setTimeout(function () {
      LG.call('luna://' + SVC + '/info', {}, function (r1) {
        out.push('without: ' + (r1.pid === p0 ? 'still alive (pid ' + p0 + ')' : 'restarted (pid ' + p0 + ' -> ' + r1.pid + ', up ' + Math.round((r1.uptime || 0) / 1000) + ' s)'));
        var p1 = r1.pid;
        LG.call('luna://' + SVC + '/keepAlive', { on: true }, function (k) {
          out.push('keepAlive: ' + (k.returnValue ? 'ok' : k.errorText));
          set('keep', 'RUN', out.join(' · ') + ' · 2/2: keepAlive on, no subscription for 15 s …');
          window.setTimeout(function () {
            LG.call('luna://' + SVC + '/info', {}, function (r2) {
              out.push('with keepAlive: ' + (r2.pid === p1 ? 'alive (pid ' + p1 + ')' : 'restarted (pid ' + p1 + ' -> ' + r2.pid + ')'));
              LG.call('luna://' + SVC + '/keepAlive', { on: false }, function () {
                keepRunning = false;
                var stillWith = r2.pid === p1, killedWithout = r1.pid !== p0;
                set('keep', stillWith ? 'OK' : 'WARN', out.join(' · ') + (killedWithout ? '' : ' (the service was not killed even without: no idle exit)'));
                resubscribe('after keep-alive test');
                if (r1.pid !== p0 || r2.pid !== p1) { window.setTimeout(openRoomA, 1500); }
              });
            });
          }, 15000);
        });
      });
    }, 15000);
  }

  function selfTest() {
    if (!S.svc) { set('self', 'SKIP', 'no service'); return; }
    set('self', 'RUN', 'binds and fetches …');
    LG.call('luna://' + SVC + '/selftest', { port: PORT + 9, cloud: cfg.cloud || null }, function (r) {
      if (!r.returnValue) { set('self', 'FAIL', r.errorText); return; }
      var b = (r.binds || []).map(function (x) { return x.host + ':' + x.port + ' ' + (x.ok ? 'ok' + (x.got && x.port === 0 ? '(' + x.got + ')' : '') : x.error); }).join(', ');
      var f = (r.fetch || []).map(function (x) { return x.url.replace(/^https?:\/\//, '').replace(/\/health$/, '') + ' ' + (x.ok ? x.ms + ' ms' : x.error || x.status); }).join(', ');
      var dirs = r.data && r.data.tried ? r.data.tried.join('; ') : '';
      set('self', 'OK', 'binds: ' + b + ' · fetch from Node: ' + (f || '–') + ' · dirs: ' + dirs);
    });
  }

  /* ------------------------------------------------------------------ mini host client (the Party Hub protocol) */
  function Host(base, label, transport) {
    this.base = base; this.label = label; this.transport = transport || 'sse';
    this.code = null; this.token = null; this.es = null; this.players = {}; this.onReady = null; this.helloMs = null;
  }
  Host.prototype.open = function (cb) {
    var self = this, t0 = now();
    xhr('POST', this.base + '/api/rooms', { game: 'lglab-' + this.label, title: 'LG Lab ' + this.label, lang: 'en' }, 8000, function (err, st, d, ms) {
      if (err || st !== 200 || !d || !d.ok) { cb('create: ' + (err || st + ' ' + js(d)).substring(0, 160)); return; }
      self.code = d.code; self.token = d.token; self.createMs = ms;
      window.PARTY_TRANSPORT = self.transport;
      var es;
      try { es = new EventSource(self.base + '/api/rooms/' + d.code + '/host/stream?token=' + encodeURIComponent(d.token)); }
      catch (e) { cb('EventSource: ' + e); return; }
      self.es = es;
      var first = true;
      es.onmessage = function (e) {
        var m; try { m = JSON.parse(e.data); } catch (x) { return; }
        if (first && m.t === 'hello') { first = false; self.helloMs = now() - t0; cb(null); }
        self.onMsg(m);
      };
      es.onerror = function () { if (first) { first = false; cb('host stream error'); } else { log(self.label + ': host stream error (retrying)'); } };
    });
  };
  Host.prototype.post = function (path, body, cb) { body.token = this.token; xhr('POST', this.base + '/api/rooms/' + this.code + path, body, 6000, cb || function () {}); };
  Host.prototype.send = function (to, view, cb) { this.post('/send', { to: to, view: view }, cb); };
  Host.prototype.update = function (to, patch, cb) { this.post('/send', { to: to, patch: patch }, cb); };
  Host.prototype.close = function () { if (this.es) { this.es.close(); this.es = null; } if (this.code) { this.post('/close', {}); } };
  Host.prototype.onMsg = function (m) {
    var self = this;
    if (m.t === 'hello') { (m.players || []).forEach(function (p) { self.player(p); }); return; }
    if (m.t === 'join' || m.t === 'rejoin') { this.player(m.player, true); return; }
    if (m.t === 'leave') { var p = this.players[m.player.id]; if (p) { p.online = false; p.gone = !!m.gone; renderPhones(); } return; }
    if (m.t === 'event') { this.event(m.event); return; }
  };
  Host.prototype.player = function (pp, fresh) {
    var p = this.players[pp.id];
    if (!p) { p = this.players[pp.id] = { id: pp.id, name: pp.name, via: this.label, tv: [], ph: [], echo: [], sent: {}, n: 0 }; }
    p.online = true;
    S.phones[this.label + ':' + p.id] = p;
    log(this.label + ': ' + (fresh ? 'join ' : 'player ') + p.name + ' (' + p.id + ')');
    if (p.name.toLowerCase() === 'log') { p.isLog = true; this.send(p.id, { type: 'message', id: 'log0', title: 'LG Lab log', text: 'log follows' }); return; }
    this.send(p.id, { type: 'lab', id: 'lab', repeat: true, via: this.label, title: 'LG Lab · ' + this.label, text: 'Use the LG Lab phone page (QR on the TV)' });
    var t = BY['phone' + this.label];
    if (t && t.res !== 'OK') { set(t.id, 'WAIT', p.name + ' joined, measuring …'); }
    if (fresh || !p.pinging) { this.tvPings(p); }
    renderPhones();
  };
  /* TV -> phone -> TV: 20 pings, 600 ms apart */
  Host.prototype.tvPings = function (p) {
    var self = this, i = 0;
    p.pinging = true;
    window.setTimeout(function next() {
      if (!p.online || i >= 20) { p.pinging = false; self.result(p); return; }
      var n = ++p.n; p.sent[n] = now();
      self.update(p.id, { ping: { n: n, t: p.sent[n] } });
      i++;
      window.setTimeout(next, 600);
    }, 1200);
  };
  Host.prototype.event = function (ev) {
    var p = this.players[ev.player], v = ev.value;
    if (!p || !v || typeof v !== 'object') { return; }
    if (v.lab === 'pong' && p.sent[v.n]) { p.tv.push(now() - p.sent[v.n]); delete p.sent[v.n]; renderPhones(); }
    else if (v.lab === 'ping') { this.update(p.id, { pong: { n: v.n, t: v.t } }); }
    else if (v.lab === 'hello') { p.ua = v.ua; p.page = v.page; log(this.label + ': phone ' + p.name + ' ' + v.ua); }
    else if (v.lab === 'report') {
      p.report = v;
      if (v.ph) { p.ph = v.ph; } if (v.echo) { p.echo = v.echo; }
      log(this.label + ': phone report ' + p.name + ' ' + js(v).substring(0, 400));
      this.result(p);
    }
    renderPhones();
  };
  Host.prototype.result = function (p) {
    var t = BY['phone' + this.label];
    if (!t || !p.tv.length) { return; }
    set(t.id, 'OK', p.name + ': TV→phone→TV ' + stats(p.tv) + (p.ph.length ? ' · phone→TV→phone ' + stats(p.ph) : '') +
        (p.echo.length ? ' · bare HTTP echo ' + stats(p.echo) : '') + (p.ua ? ' · ' + p.ua.substring(0, 60) : ''));
  };
  /* the log as a view for a player named "log" (lg/lab/tools/cloud_log.py), every 5 s while it changes */
  var logViews = 0;
  window.setInterval(function () {
    [hostA, hostB].forEach(function (h) {
      if (!h || !h.code) { return; }
      Object.keys(h.players).forEach(function (id) {
        var p = h.players[id];
        if (!p.isLog || !p.online || p.logSeq === logSeq) { return; }
        p.logSeq = logSeq;
        var text = '', i = LOG.length - 1;
        while (i >= 0 && text.length + LOG[i].length < 12000) { text = LOG[i] + '\n' + text; i--; }
        h.send(p.id, { type: 'message', id: 'log' + (++logViews), title: 'LG Lab log', text: text, state_json: js(summary()).substring(0, 3000) });
      });
    });
  }, 5000);

  function renderPhones() {
    var lines = [];
    Object.keys(S.phones).forEach(function (k) {
      var p = S.phones[k];
      if (p.isLog) { lines.push(p.via + ' log reader ' + (p.online ? 'online' : 'offline')); return; }
      lines.push(p.via + ' ' + p.name + (p.online ? '' : ' (offline)') + ': TV→ph→TV med ' + (median(p.tv) === null ? '–' : median(p.tv)) + ' ms (' + p.tv.length + ')' +
                 (p.ph.length ? ' · ph→TV→ph med ' + median(p.ph) + ' ms' : '') + (p.echo.length ? ' · echo med ' + median(p.echo) + ' ms' : ''));
    });
    $('phones').textContent = lines.join('\n') || 'No phones yet: scan a QR code.';
  }

  function showQr(box, url) {
    var b = $(box);
    b.childNodes[1].innerHTML = '';
    b.childNodes[2].textContent = url || '';
    if (url && window.Party && Party.qr) { try { b.childNodes[1].appendChild(Party.qr(url, 220)); } catch (e) { log('qr: ' + e); } }
  }

  var hostA = null, hostB = null;
  function openRoomA() {
    if (!S.hubA) { set('roomA', 'SKIP', 'no TV hub address'); return; }
    if (hostA) { hostA.close(); }
    hostA = new Host(S.hubA, 'A', 'sse');
    set('roomA', 'RUN', S.hubA);
    hostA.open(function (err) {
      if (err) { set('roomA', 'FAIL', err); return; }
      set('roomA', 'OK', 'room ' + hostA.code + ' · create ' + hostA.createMs + ' ms · stream hello ' + hostA.helloMs + ' ms (SSE from the app to ' + S.hubA + ')');
      var url = S.hubA + '/lab?r=' + hostA.code;
      showQr('qrA', url);
      if (BY.phoneA.res === '…' || BY.phoneA.res === 'SKIP') { set('phoneA', 'WAIT', 'scan QR A with a phone on the same Wi-Fi: ' + url); }
    });
  }
  function onSeen(s) {
    var t = BY.phoneA;
    if (t.res === 'WAIT' || t.res === '…') { set('phoneA', 'WAIT', 'a device reached the TV hub: ' + s.ip + ' ' + s.path + ' (' + String(s.ua || '').substring(0, 50) + ')'); }
  }

  function cloudHealth() {
    if (!cfg.cloud) {
      set('cloud', 'SKIP', 'no cloud hub set: ares-launch -d tv ' + APP + ' -p \'{"cloud":"https://party-hub.NAME.workers.dev"}\'');
      set('roomB', 'SKIP', 'no cloud hub'); set('phoneB', 'SKIP', 'no cloud hub'); showQr('qrB', '');
      return;
    }
    set('cloud', 'RUN', 'GET ' + cfg.cloud + '/health ×10');
    timedGets(cfg.cloud + '/health', 10, function (samples, errors) {
      set('cloud', samples.length ? (errors.length ? 'WARN' : 'OK') : 'FAIL', cfg.cloud + ' · ' + stats(samples) + (errors.length ? ' · errors: ' + errors.slice(0, 3).join(', ') : ''));
      if (samples.length) { openRoomB(); }
    });
  }
  function openRoomB() {
    if (!cfg.cloud) { return; }
    if (hostB) { hostB.close(); }
    hostB = new Host(cfg.cloud, 'B', cfg.transport || 'sse');
    set('roomB', 'RUN', cfg.cloud);
    hostB.open(function (err) {
      if (err) { set('roomB', 'FAIL', err); return; }
      set('roomB', 'OK', 'room ' + hostB.code + ' · create ' + hostB.createMs + ' ms · stream hello ' + hostB.helloMs + ' ms (' + hostB.transport + ')');
      var url = cfg.cloud + '/lab.html?r=' + hostB.code;
      showQr('qrB', url);
      set('phoneB', 'WAIT', 'scan QR B (any network): ' + url);
    });
  }

  /* ------------------------------------------------------------------ C: WebRTC loopback */
  function rtcTest() {
    var PC = window.RTCPeerConnection || window.webkitRTCPeerConnection;
    if (!PC) { set('rtc', 'FAIL', 'no RTCPeerConnection in this engine'); return; }
    var types = {}, mdns = 0, rtts = [], done = false, t0 = now(), pc1, pc2, dc;
    function fin(res, info) {
      if (done) { return; } done = true;
      try { pc1.close(); pc2.close(); } catch (e) { /* ignore */ }
      set('rtc', res, info + ' · candidates ' + js(types) + (mdns ? ' (' + mdns + ' mDNS)' : ''));
    }
    try {
      var conf = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
      pc1 = new PC(conf); pc2 = new PC(conf);
      pc1.onicecandidate = function (e) {
        if (!e.candidate) { return; }
        var m = / typ (\w+)/.exec(e.candidate.candidate || ''); var ty = m ? m[1] : '?';
        types[ty] = (types[ty] || 0) + 1;
        if (/\.local /.test(e.candidate.candidate)) { mdns++; }
        pc2.addIceCandidate(e.candidate);
      };
      pc2.onicecandidate = function (e) { if (e.candidate) { pc1.addIceCandidate(e.candidate); } };
      pc2.ondatachannel = function (e) { var ch = e.channel; ch.onmessage = function (m) { ch.send(m.data); }; };
      dc = pc1.createDataChannel('lab');
      dc.onopen = function () {
        var openMs = now() - t0, n = 0, sentAt = 0;
        dc.onmessage = function () {
          rtts.push(now() - sentAt);
          if (++n < 20) { sentAt = now(); dc.send('p' + n); } else { fin('OK', 'data channel open in ' + openMs + ' ms · loopback ' + stats(rtts)); }
        };
        sentAt = now(); dc.send('p0');
      };
      pc1.createOffer().then(function (o) { return pc1.setLocalDescription(o); })
        .then(function () { return pc2.setRemoteDescription(pc1.localDescription); })
        .then(function () { return pc2.createAnswer(); })
        .then(function (a) { return pc2.setLocalDescription(a); })
        .then(function () { return pc1.setRemoteDescription(pc2.localDescription); })
        ['catch'](function (e) { fin('FAIL', 'negotiation: ' + e); });
    } catch (e) { fin('FAIL', 'exception: ' + e); return; }
    set('rtc', 'RUN', 'negotiating …');
    window.setTimeout(function () { fin('FAIL', 'no open data channel in 12 s (ICE ' + (pc1 && pc1.iceConnectionState) + ')'); }, 12000);
  }

  /* ------------------------------------------------------------------ screensaver
   * Rows 17-18 test the two ways of keeping the TV awake, one at a time, with the TV left alone for a few minutes
   * (LG Lab has no screenSaverProperties, so the TV's own short timeout applies; the games have type 2 = 30 min):
   *   A (row 17, OK)  tvpower veto: the app and the service answer every request of the TV with ack: false
   *   B (row 18, OK)  media keep-alive: tvpower answers ack: true, an invisible muted clip plays full screen
   *   control (Green) nothing keeps it awake: shows when the TV's screensaver comes by itself (its timeout)
   * The verdict comes from what the app sees (focus lost, page hidden or paused, the TV's requests, the foreground
   * app, the power state) and from the owner's eyes. A real remote key ends a test (it restarts the TV's timer);
   * keys from a computer (/lab/key?k=TestA|TestB|TestC|TestBtiny|TestEnd) do not. Duration: {"ssmin": N} or
   * /lab/key?k=Min10 (stored), default 5 min.
   * Outside a test (mode 'window'): the app and the service say "no" while a person acted in the last 10 minutes. */
  var SS_TEST_MIN = Math.max(0.1, Math.min(60, parseFloat(cfg.ssmin) || 5));
  var lastKeyAt = 0, fromComputer = false;
  var media = window.LGAwake ? new LGAwake.Media({ document: document, log: log }) : null;
  var SST = null, sstLast = null, sstBy = {};
  S.ssMode = 'window';
  function humanRecent() {
    var b = S.brief || {};
    return (lastKeyAt && now() - lastKeyAt < 600000) || !!b.humanWindow;
  }
  function ssDecide() { return S.ssMode === 'always' ? true : S.ssMode === 'window' ? humanRecent() : false; }
  function ssApp() {
    LG.screensaver.stop();
    LG.screensaver.start({ clientName: APP, decide: ssDecide, log: function (s) { log('screensaver (app): ' + s); }, onRequest: function (ack) { sstEvent('ask', 'the TV asked the app, answer ack ' + ack); ssShow(); } });
    window.setTimeout(ssShow, 2000);
  }
  function ssService() {
    if (!S.svc) { return; }
    LG.call('luna://' + SVC + '/screensaver', { on: true, block: S.ssMode === 'off' ? false : S.ssMode === 'always' ? 'always' : true }, function (r) {
      S.ssSvcReg = r.returnValue ? 'registered ' + js(r.first || {}).substring(0, 80) : 'failed: ' + (r.errorText || js(r));
      log('screensaver (service) registration: ' + S.ssSvcReg);
      ssShow();
    });
  }
  function mmss(ms) { var s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ':' + pad2(s % 60); }
  function ssRegInfo() {
    var st = LG.screensaver.status(), b = S.brief && S.brief.ss;
    return 'app: ' + (st.error ? 'error ' + st.error : st.first ? 'registered' : st.on ? 'no answer yet' : 'off') + ', asked ' + st.requests +
           (st.requests ? ' (no ' + st.blocked + ', yes ' + st.allowed + ')' : '') +
           ' · service: ' + (b ? (b.error ? 'error ' + b.error : b.on ? 'registered' : 'off') + ', asked ' + b.requests + (b.requests ? ' (no ' + b.blocked + ', yes ' + b.allowed + ')' : '') : (S.ssSvcReg || 'no service'));
  }
  function mediaInfo() {
    if (!media) { return 'lgawake.js missing'; }
    var m = media.status();
    return (m.on ? (m.playing ? 'playing' : 'not playing') + ' t=' + m.t + ' s (' + m.size + ')' : 'off') + ' · errors ' + m.errors + (m.lastError ? ' (' + m.lastError + ')' : '') + ' · stalls ' + m.stalls;
  }
  function ssShow() {
    var a = SST && SST.kind === 'A' ? SST : sstBy.A || null, b = SST && SST.kind === 'B' ? SST : sstBy.B || null;
    function head(t) { return t ? (t.line || 'running, ' + mmss(t.dur - (now() - t.t0)) + ' left') + ' · ' : 'OK = ' + SS_TEST_MIN + '-min test, leave the remote · '; }
    var ia = head(a) + ssRegInfo() + (S.ssControl ? ' · ' + S.ssControl : ' · Green = control test');
    var ib = head(b) + 'media ' + mediaInfo();
    if (BY.ss.res !== (a ? a.res : 'WAIT') || BY.ss.info !== ia) { set('ss', a ? a.res : 'WAIT', ia); }
    if (BY.ssSvc.res !== (b ? b.res : 'WAIT') || BY.ssSvc.info !== ib) { set('ssSvc', b ? b.res : 'WAIT', ib); }
  }

  /* the signs of a screensaver over the app, during a test */
  function sstEvent(kind, what) {
    if (!SST) { return; }
    var at = now() - SST.t0;
    SST.events.push({ at: at, kind: kind, what: what });
    log('sstest ' + SST.kind + ' +' + mmss(at) + ' ' + kind + ': ' + what);
    if (kind === 'sign' && !SST.sign) { SST.sign = { at: at, what: what }; }
    if (kind === 'ask') { SST.asks++; }
    sstRender();
  }
  document.addEventListener('visibilitychange', function () {
    log('visibility: ' + (document.hidden ? 'hidden' : 'visible'));
    if (document.hidden) { S.hidden.push(hms(now())); sstEvent('sign', 'the app went to the background (page hidden)'); }
    else { sstEvent('info', 'the page is visible again'); }
  });
  window.addEventListener('blur', function () { log('window blur'); sstEvent('sign', 'the app lost the focus (something came over it)'); });
  window.addEventListener('focus', function () { log('window focus'); sstEvent('info', 'the app has the focus again'); });
  /* frames: a covered app may stop drawing; also the frame rate with the clip playing */
  var rafLast = 0, rafN = 0, rafGapMax = 0;
  function raf() {
    var t = now();
    if (rafLast && t - rafLast > 2500) { sstEvent('sign', 'the page did not draw for ' + Math.round((t - rafLast) / 1000) + ' s'); }
    if (rafLast) { rafGapMax = Math.max(rafGapMax, t - rafLast); }
    rafLast = t; rafN++;
    window.requestAnimationFrame(raf);
  }
  if (window.requestAnimationFrame) { window.requestAnimationFrame(raf); }
  /* the TV's power state and the foreground app, logged always (diagnostics), signs during a test */
  var powerState = null, frontApp = null;
  function watchTv() {
    LG.subscribe('luna://com.webos.service.tvpower/power/getPowerState', {}, function (r) {
      log('power state: ' + js(r).substring(0, 200));
      if (!r.returnValue) { powerState = 'error ' + (r.errorText || ''); return; }
      var s = r.state + (r.processing ? ' / ' + r.processing : '') + (r.powerOnReason ? '' : '');
      if (powerState !== null && s !== powerState) { sstEvent(/^Active$/.test(String(r.state)) && !r.processing ? 'info' : 'sign', 'power state ' + s); }
      powerState = s;
    });
    LG.subscribe('luna://com.webos.applicationManager/getForegroundAppInfo', {}, function (r) {
      log('foreground app: ' + js(r).substring(0, 200));
      if (!r.returnValue) { frontApp = 'unknown (' + (r.errorText || 'error') + ')'; return; }
      var id = r.appId || '';
      if (frontApp !== null && id !== frontApp) { sstEvent(id === APP ? 'info' : 'sign', 'foreground app ' + (id || '(none)')); }
      frontApp = id;
    });
  }
  /* WebAudio while the clip plays: does the game sound keep working? */
  var actx = null;
  function beep() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { return 'no WebAudio'; }
      if (!actx) { actx = new AC(); actx.onstatechange = function () { log('audio context ' + actx.state); if (actx.state !== 'running') { sstEvent('info', 'WebAudio ' + actx.state); } }; }
      if (actx.resume) { actx.resume(); }
      var o = actx.createOscillator(), g = actx.createGain();
      o.frequency.value = 880; g.gain.value = 0.08;
      o.connect(g); g.connect(actx.destination);
      o.start(); o.stop(actx.currentTime + 0.15);
      return actx.state;
    } catch (e) { return 'WebAudio error ' + e; }
  }

  function setMode(mode) {
    S.ssMode = mode;
    ssService();
  }
  function ssTest(kind, size) {
    if (SST) { ssTestEnd('replaced by a new test'); }
    var names = { A: 'A · tvpower veto', B: 'B · media keep-alive', C: 'control · nothing keeps it awake' };
    SST = { kind: kind, name: names[kind], t0: now(), dur: SS_TEST_MIN * 60000, events: [], sign: null, asks: 0, res: 'RUN', line: '', frames0: rafN, size: size || 'full' };
    log('sstest start ' + SST.name + ' for ' + SS_TEST_MIN + ' min (leave the remote alone)');
    if (media) { media.stop('test'); }
    if (kind === 'A') { setMode('always'); }
    else { setMode('off'); }
    if (kind === 'B' && media) {
      media.size = SST.size;
      media.start('test B');
      window.setTimeout(function () { if (SST && SST.kind === 'B') { SST.audio = beep(); sstEvent('info', 'beep (WebAudio ' + SST.audio + ') with the clip ' + mediaInfo()); } }, 2500);
    }
    sstRender();
  }
  function ssTestEnd(why) {
    var t = SST;
    if (!t) { return; }
    SST = null;
    var ran = now() - t.t0, asked = t.asks ? ' · the TV asked ' + t.asks + '×' : ' · the TV did not ask';
    var full = ran >= t.dur - 1000;
    if (t.kind === 'C') {
      if (t.sign) { t.res = 'OK'; t.line = 'control: the TV\'s screensaver came after ' + mmss(t.sign.at) + ' (' + t.sign.what + ')' + asked; }
      else if (full) { t.res = 'WARN'; t.line = 'control: no sign of a screensaver in ' + mmss(ran) + asked + ' — did you see one? If not, the TV\'s timeout is longer: {"ssmin": 15}'; }
      else { t.res = 'WARN'; t.line = 'control interrupted after ' + mmss(ran) + ' (' + why + ')' + asked; }
    } else if (t.sign) {
      t.res = 'FAIL'; t.line = t.name + ': screensaver after ' + mmss(t.sign.at) + ' (' + t.sign.what + ')' + asked;
    } else if (full) {
      t.res = 'OK'; t.line = t.name + ': no screensaver in ' + mmss(ran) + asked + (t.kind === 'A' && !t.asks ? ' (no request: run the control test)' : '') + ' — if you saw none either, it works';
    } else {
      t.res = 'WARN'; t.line = t.name + ': interrupted after ' + mmss(ran) + ' (' + why + ')' + (t.sign ? '' : ', no sign until then') + asked;
    }
    if (t.kind === 'B') {
      var fps = ran > 0 ? Math.round((rafN - t.frames0) / (ran / 1000)) : 0;
      t.line += ' · clip ' + mediaInfo() + ' · ' + fps + ' fps' + (t.audio ? ' · WebAudio ' + (actx ? actx.state : t.audio) : '');
      if (media) { media.stop('test over'); }
    }
    log('sstest end: ' + t.res + ' ' + t.line + ' · events ' + js(t.events).substring(0, 1500));
    S.ssTests = S.ssTests || [];
    S.ssTests.push({ kind: t.kind, res: t.res, line: t.line, ranMs: ran, asks: t.asks, sign: t.sign, events: t.events.slice(0, 30), at: t.t0 });
    sstLast = t; sstBy[t.kind] = t;
    setMode('window');
    if (t.kind === 'C') { S.ssControl = t.line; }
    sstRender();
    ssShow();
  }
  function sstRender() {
    var box = $('sstest');
    if (!box) { return; }
    var t = SST || sstLast;
    if (!t) { box.className = 'hidden'; return; }
    box.className = SST ? 'running' : 'done ' + t.res.toLowerCase();
    var head = SST ? t.name : t.res + ' · ' + t.name;
    var big = SST ? mmss(t.dur - (now() - t.t0)) : t.res === 'OK' ? 'OK' : t.res === 'FAIL' ? 'FAIL' : '?';
    var tail = SST ? 'leave the remote alone · ' + (t.kind === 'C' ? 'the TV\'s screensaver should come' : 'the screensaver must not come') +
      (t.sign ? ' · seen: ' + mmss(t.sign.at) + ' ' + t.sign.what : '') + (t.asks ? ' · the TV asked ' + t.asks + '×' : '') : t.line;
    box.firstChild.textContent = head;
    box.childNodes[1].textContent = big;
    box.childNodes[2].textContent = tail;
  }
  window.setInterval(function () {
    if (SST) {
      if (now() - SST.t0 >= SST.dur) { ssTestEnd('time'); } else { sstRender(); }
      if (media && SST && SST.kind === 'B') { media.check(); }
    }
  }, 1000);
  window.setInterval(function () { if (!SST) { ssShow(); } }, 15000);
  /* keys: a real remote key ends a running test (it restarts the TV's own timer) and is used up by it */
  function ssKey(code) {
    if (!SST || fromComputer) { return false; }
    ssTestEnd('a remote key was pressed (' + code + ')');
    return true;
  }

  /* ------------------------------------------------------------------ storage */
  function storeTest() {
    try {
      var k = 'lglab.t', v = String(now());
      window.localStorage.setItem(k, v);
      var back = window.localStorage.getItem(k);
      var starts = parseInt(window.localStorage.getItem('lglab.starts') || '0', 10);
      set('store', back === v ? 'OK' : 'FAIL', 'write/read ' + (back === v ? 'ok' : 'mismatch') + ' · app starts kept: ' + starts + ' · origin ' + window.location.protocol + '//' + window.location.host);
    } catch (e) { set('store', 'FAIL', String(e)); }
  }
  try { window.localStorage.setItem('lglab.starts', String(parseInt(window.localStorage.getItem('lglab.starts') || '0', 10) + 1)); } catch (e3) { /* ignore */ }

  /* ------------------------------------------------------------------ keys and pointer */
  var KEYS = { Left: 37, Up: 38, Right: 39, Down: 40, Enter: 13, OK: 13, Back: 461, Red: 403, Green: 404, Yellow: 405, Blue: 406 };
  var NAMES = { 37: 'Left', 38: 'Up', 39: 'Right', 40: 'Down', 13: 'OK', 461: 'Back', 8: 'Backspace', 27: 'Esc', 403: 'Red', 404: 'Green', 405: 'Yellow', 406: 'Blue',
                415: 'Play', 19: 'Pause', 413: 'Stop', 412: 'Rew', 417: 'FF', 1536: 'cursor on (1.x)', 1537: 'cursor off (1.x)' };
  var lastBack = 0;
  function inputLine() {
    var k = S.keys[S.keys.length - 1];
    $('input').textContent = 'last key: ' + (k ? k.code + ' ' + (NAMES[k.code] || '') + ' ' + Math.round((now() - k.at) / 1000) + ' s ago' : '–') +
      ' · keys ' + S.keys.length + ' · pointer moves ' + S.pointer.moves + ', clicks ' + S.pointer.clicks + ', cursor ' + (S.pointer.cursor === null ? '?' : S.pointer.cursor ? 'visible' : 'hidden') +
      ' · ' + hms(now());
  }
  window.setInterval(inputLine, 1000);
  function keyRow() {
    var codes = {};
    S.keys.forEach(function (k) { codes[k.code] = 1; });
    set('keys', 'OK', 'seen: ' + Object.keys(codes).map(function (c) { return c + (NAMES[c] ? ' ' + NAMES[c] : ''); }).join(', ') +
        ' · pointer moves ' + S.pointer.moves + ' clicks ' + S.pointer.clicks);
  }
  function handleKey(code) {
    lastKeyAt = now();
    S.keys.push({ code: code, at: now() });
    if (S.keys.length > 200) { S.keys.shift(); }
    if (ssKey(code)) { return; }
    if (!$('full').className && code !== 406) { $('full').className = 'hidden'; return; }
    switch (code) {
      case 38: sel = (sel + TESTS.length - 1) % TESTS.length; renderSel(); break;
      case 40: sel = (sel + 1) % TESTS.length; renderSel(); break;
      case 13: runOne(TESTS[sel]); break;
      case 403: runAll(); break;
      case 404: ssTest('C'); break;
      case 405: keepAliveTest(); break;
      case 406: $('full').className = $('full').className ? '' : 'hidden'; renderTail(); break;
      case 461: case 27: case 8:
        if (now() - lastBack < 2000) { exitApp(); } else { lastBack = now(); log('Back: press again to exit'); }
        break;
    }
    keyRow();
  }
  document.addEventListener('keydown', function (e) {
    var code = e.keyCode || e.which || 0;
    log('keydown ' + code + (NAMES[code] ? ' ' + NAMES[code] : '') + (e.key ? ' key=' + e.key : ''));
    if (code === 1536 || code === 1537) { S.pointer.cursor = code === 1536; return; }
    handleKey(code);
    if (code === 461 || code === 8 || (code >= 37 && code <= 40)) { e.preventDefault(); }
  }, false);
  function remoteKey(name) {
    var tests = { TestA: 'A', TestB: 'B', TestC: 'C', TestBtiny: 'B' };
    if (tests[name]) { log('key (computer) ' + name); ssTest(tests[name], name === 'TestBtiny' ? 'tiny' : 'full'); return; }
    if (name === 'TestEnd') { ssTestEnd('ended from the computer'); return; }
    var mm = /^Min(\d+(?:\.\d+)?)$/.exec(name);
    if (mm) {
      SS_TEST_MIN = Math.max(0.1, Math.min(60, parseFloat(mm[1])));
      cfg.ssmin = SS_TEST_MIN;
      try { window.localStorage.setItem('lglab.cfg', js(cfg)); } catch (e) { /* ignore */ }
      log('screensaver tests: ' + SS_TEST_MIN + ' min (stored)'); ssShow(); return;
    }
    var code = KEYS[name] || parseInt(name, 10);
    if (code) { log('key (computer) ' + name); fromComputer = true; try { handleKey(code); } finally { fromComputer = false; } }
  }
  document.addEventListener('mousemove', function () { S.pointer.moves++; }, false);
  document.addEventListener('click', function (e) { S.pointer.clicks++; log('click at ' + e.clientX + ',' + e.clientY + ' on ' + (e.target && e.target.tagName)); keyRow(); }, false);
  document.addEventListener('cursorStateChange', function (e) {
    S.pointer.cursor = !!(e.detail && e.detail.visibility);
    log('cursorStateChange visibility=' + S.pointer.cursor);
  }, false);
  document.addEventListener('webOSRelaunch', function (e) { log('webOSRelaunch ' + js(e.detail)); }, false);

  function exitApp() {
    log('exit');
    try { window.close(); } catch (e) { /* ignore */ }
    window.setTimeout(function () { var sys = LG.system(); if (sys && sys.platformBack) { sys.platformBack(); } }, 400);
  }

  /* ------------------------------------------------------------------ boot */
  function runAll() {
    log('— run all —');
    BY.bridge.run(); BY.device.run(); storeTest();
    startService(false);
    cloudHealth();
    window.setTimeout(rtcTest, 3000);
    ssApp();
  }
  watchTv();
  function boot() {
    fit();
    $('ver').textContent = VERSION + ' · ' + APP;
    renderTable();
    renderPhones();
    inputLine();
    log('LG Lab ' + VERSION + ' start · ' + window.location.href + ' · cfg ' + js(cfg));
    if (!cfg.cloud) { showQr('qrB', ''); }
    showQr('qrA', '');
    set('keys', 'WAIT', 'press keys on the remote (colour keys, Back, OK), move the Magic Remote pointer, click a row');
    runAll();
    try { if (LG.system() && LG.system().stageReady) { LG.system().stageReady(); } } catch (e) { /* ignore */ }
  }
  window.LAB = { S: S, cfg: cfg, tests: BY, log: LOG, summary: summary, key: remoteKey, ssTest: ssTest, ssTestEnd: ssTestEnd, media: media };
  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', boot); } else { boot(); }
})();
