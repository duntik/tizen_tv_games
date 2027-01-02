/* The JS service of every LG package: a Party Hub on the TV (hub.js + server.js), started by the app over
 * the Luna bus. Service id = <app id>.hub (webOS: a service name must begin with the app id).
 *
 * Luna methods (luna://<service id>/<method>):
 *   start {port, tries, upstream}  start the HTTP hub on 0.0.0.0:<first free port> (idempotent) -> status
 *   info                           Node/process/network facts, without starting anything
 *   heartbeat (subscribe: true)    status every 5 s + {key} pressed from /lab/key + {seen} phones; keeps the service alive
 *   keepAlive {on}                 hold / release an ActivityManager activity (the service outlives the app while held)
 *   screensaver {on, block}        the TV's screensaver requests (tvpower), answered from the service: "no" while
 *                                  the keep-awake window is on and the app page is open and visible (block 'always': always "no", LG Lab)
 *   awake {human, visible, page}   from the app page: a remote key (extends the window), its visibility, its keep-awake status
 *   selftest {cloud}               bind tests (0.0.0.0, 127.0.0.1, port 80, ephemeral), outbound HTTP, writable dirs
 *   log                            the recent log lines            applog {lines} / state {state}  from the app
 *   stop                           close the HTTP hub
 *
 * HTTP GET /awake: the keep-awake window, the tvpower counters (service and page) and the page's media keep-alive.
 * Without webos-service (a computer, tests):  node main.js --port 8890 --res DIR [--state FILE] [--data DIR] [--dev]
 * [--builders kadr_films] [--fetch-interval S] [--fetch-retries N] [--rebuild-interval S]
 * (positional "PORT RESDIR [STATE]" works too).
 * Packs built on the TV: lg-service.json "builders" (e.g. ["kadr_films"], set by lg/build.py per game) names the
 * builders in packs/ that packs.js runs; their cache is in <data dir>/packs. --dev adds POST /luna/<method> and GET /luna/heartbeat (SSE)
 * on the same port, so the app can be tested in a desktop browser with a PalmServiceBridge shim.
 * Plain ES5, Node core modules only: webOS TV 3/4 run Node 0.12, 5/6 Node 8.12, 22/23 Node 12, 24/25 Node 16. */
'use strict';
var fs = require('fs');
var os = require('os');
var path = require('path');
var http = require('http');
var https = require('https');
var net = require('net');
var Hub = require('./hub');
var Server = require('./server');
var PacksLib = null;
try { PacksLib = require('./packs'); } catch (e0) { PacksLib = null; }
var Awake = null;
try { Awake = require('./lgawake'); } catch (e1) { try { Awake = require('../common/lgawake'); } catch (e1b) { Awake = null; } }

var HERE = __dirname;
var CFG = {};
try { CFG = JSON.parse(fs.readFileSync(path.join(HERE, 'lg-service.json'), 'utf8')); } catch (e) { CFG = {}; }
var PKG = {};
try { PKG = JSON.parse(fs.readFileSync(path.join(HERE, 'package.json'), 'utf8')); } catch (e2) { PKG = {}; }
var SERVICE_ID = CFG.service || PKG.name || 'com.duntik.lg.dev.hub';
var APP_ID = CFG.app || SERVICE_ID.replace(/\.hub$/, '');
var STARTED = Date.now();
var HUMAN_WINDOW_MS = 10 * 60 * 1000;

/* ------------------------------------------------------------------ log */
var LOG = [], MAX_LOG = 3000;
function stamp() {
  var d = new Date();
  function two(n) { return (n < 10 ? '0' : '') + n; }
  var ms = d.getMilliseconds();
  return two(d.getHours()) + ':' + two(d.getMinutes()) + ':' + two(d.getSeconds()) + '.' + (ms < 10 ? '00' : ms < 100 ? '0' : '') + ms;
}
function log(s) {
  var line = stamp() + ' ' + s;
  LOG.push(line);
  if (LOG.length > MAX_LOG) { LOG.shift(); }
  try { console.log('[lg-hub] ' + s); } catch (e) { /* ignore */ }
}
function logText() { return LOG.join('\n') + '\n'; }

process.on('uncaughtException', function (e) { log('UNCAUGHT ' + (e && e.stack || e)); });

/* ------------------------------------------------------------------ args */
var ARGS = process.argv.slice(2), OPT = {}, POS = [];
for (var ai = 0; ai < ARGS.length; ai++) {
  var a = ARGS[ai];
  if (a === '--dev') { OPT.dev = true; }
  else if (a.indexOf('--') === 0 && ai + 1 < ARGS.length) { OPT[a.substring(2)] = ARGS[++ai]; }
  else { POS.push(a); }
}
/* positional "PORT RESDIR [STATE]" only when the first one is a port number: webOS's run-js-service
   passes its own arguments (the service folder etc.), which must not switch the service to standalone */
if (POS.length > 0 && /^\d+$/.test(POS[0])) {
  if (!OPT.port) { OPT.port = POS[0]; }
  if (POS.length > 1 && !OPT.res) { OPT.res = POS[1]; }
  if (POS.length > 2 && !OPT.state) { OPT.state = POS[2]; }
}

var WebOSService = null;
try { WebOSService = require('webos-service'); } catch (e3) { WebOSService = null; }
var ON_TV = !!WebOSService && !OPT.port;
var RES_DIR = OPT.res ? path.resolve(OPT.res) : path.join(HERE, 'res');

/* ------------------------------------------------------------------ network facts */
function lanIps() {
  var out = [], ifs = {};
  try { ifs = os.networkInterfaces(); } catch (e) { return out; }
  Object.keys(ifs).forEach(function (name) {
    (ifs[name] || []).forEach(function (a) {
      var fam = String(a.family);
      if ((fam === 'IPv4' || fam === '4') && !a.internal && a.address.indexOf('169.254.') !== 0) {
        out.push({ name: name, address: a.address, netmask: a.netmask });
      }
    });
  });
  /* wired and Wi-Fi first, then the rest */
  out.sort(function (x, y) {
    function rank(n) { return /^(eth|en)/.test(n) ? 0 : /^(wlan|wl|ra|mlan)/.test(n) ? 1 : /^(docker|veth|br-|virbr|tun|tap|lo)/.test(n) ? 3 : 2; }
    return rank(x.name) - rank(y.name);
  });
  return out;
}
function bestIp() { var l = lanIps(); return l.length ? l[0].address : null; }

/* the first writable directory for the hub's state */
function findDataDir() {
  var cands = [];
  if (OPT.data) { cands.push(OPT.data); }
  if (process.env.HOME) { cands.push(path.join(process.env.HOME, '.' + SERVICE_ID)); }
  cands.push(path.join('/media/internal', SERVICE_ID), path.join(HERE, 'data'), path.join(os.tmpdir ? os.tmpdir() : '/tmp', SERVICE_ID));
  var tried = [];
  for (var i = 0; i < cands.length; i++) {
    var d = cands[i];
    try {
      try { fs.mkdirSync(d); } catch (e) { if (e.code !== 'EEXIST') { throw e; } }
      var t = path.join(d, '.w');
      fs.writeFileSync(t, String(Date.now()));
      fs.unlinkSync(t);
      tried.push(d + ': ok');
      return { dir: d, tried: tried };
    } catch (e2) { tried.push(d + ': ' + (e2.code || e2.message)); }
  }
  return { dir: null, tried: tried };
}

/* ------------------------------------------------------------------ the hub */
var lastHuman = 0, lastGame = 0, humans = 0;
/* the keep-awake window (lgawake.js, as shell/src/Awake.cs): phones here, remote keys from the app page */
var AW = Awake ? new Awake.Window({ log: log }) : null;
var awakePage = { visible: null, report: null, at: 0, keys: 0 };
if (AW) { setInterval(function () { AW.tick(); }, 1000); }
var DATA = findDataDir();
var statePath = OPT.state ? path.resolve(OPT.state) : DATA.dir ? path.join(DATA.dir, 'party-state.json') : null;
var hub = new Hub({
  statePath: statePath, log: log,
  onHuman: function (why) { lastHuman = Date.now(); humans++; if (AW) { AW.human(why); } push({ human: why }); },
  onGame: function (why) { lastGame = Date.now(); if (AW) { AW.game(why); } }
});
hub.load();

var server = null, serverPort = 0, starting = false, startWaiters = [], startError = null;
var phones = {};          /* ip -> {ip, first, last, n, path} of requests from other devices */
var appState = { ok: false, note: 'the app has not reported yet' };
var upstream = CFG.upstream || OPT.upstream || null;

/* packs built here (kadr_films): the runner lives as long as the service; a build holds a keepAlive activity */
var packs = null, packsHold = false;
function makePacks() {
  var names = CFG.builders instanceof Array ? CFG.builders : OPT.builders ? String(OPT.builders).split(',') : [];
  if (!PacksLib || !names.length) { return null; }
  return new PacksLib.Packs({
    dir: path.join(HERE, 'packs'), names: names, dataDir: DATA.dir, serviceDir: HERE, serviceConfig: CFG, log: log,
    fetcher: { interval: OPT['fetch-interval'], retries: OPT['fetch-retries'] }, rebuildInterval: OPT['rebuild-interval'],
    busy: function (on) {
      if (!theService) { return; }
      if (on && !keepActivity) { packsHold = true; keepAlive(true, function (r) { log('pack build keepAlive: ' + JSON.stringify(r).substring(0, 200)); }); }
      else if (!on && packsHold) { packsHold = false; keepAlive(false, function () { /* released */ }); }
    }
  });
}

function own(ip) {
  if (ip === '127.0.0.1' || ip === '::1') { return true; }
  var l = lanIps();
  for (var i = 0; i < l.length; i++) { if (l[i].address === ip) { return true; } }
  return false;
}

var hooks = {
  seen: function (ip, p, req) {
    if (!ip || own(ip) || /^\/luna\//.test(p)) { return; }
    var now = Date.now(), ph = phones[ip];
    if (!ph) {
      ph = phones[ip] = { ip: ip, first: now, last: 0, n: 0, path: p, ua: String(req.headers['user-agent'] || '').substring(0, 160) };
      log('first request from ' + ip + ' ' + p + ' (' + ph.ua + ')');
    }
    ph.n++; ph.path = p;
    if (now - ph.last > 5000) { ph.last = now; push({ seen: { ip: ip, path: p, n: ph.n, ua: ph.ua } }); }
  },
  state: function () { return { ok: true, service: status(), app: appState }; },
  key: function (k) { push({ key: k }); log('key from HTTP: ' + k + ' (subscribers: ' + subs.length + ')'); return subs.length > 0; },
  appLog: function (text, ip) { addAppLog(String(text || '').split('\n'), ip); },
  awake: function () { return awakeStatus(); }
};

/* GET /awake: what keeps the TV awake, for a computer (lg-kit collect.command) */
function awakeStatus() {
  var t = Date.now();
  return { ok: true, service: SERVICE_ID, version: CFG.version || PKG.version || '', now: t, uptime: t - STARTED,
           window: AW ? AW.status() : null, keeping: awakeKeeping(), tvpower: ss.status(),
           page: { visible: awakePage.visible, open: subs.length > 0, keysReported: awakePage.keys,
                   reportAgo: awakePage.at ? t - awakePage.at : null, status: awakePage.report },
           phones: Object.keys(phones).length, players: hub.playerCount() };
}
/* the service's own vote: the window is on, the page is open (a heartbeat subscriber) and not in the background */
function awakeKeeping() { return !!AW && AW.tick() && subs.length > 0 && awakePage.visible !== false; }

function addAppLog(lines, ip) {
  (lines || []).forEach(function (l) { l = String(l); if (l.length) { log('app' + (ip && !own(ip) ? '@' + ip : '') + ': ' + l.substring(0, 2000)); } });
}

function status() {
  return {
    service: SERVICE_ID, app: APP_ID, version: CFG.version || PKG.version || '', hub: Hub.VERSION,
    node: process.version, versions: process.versions, arch: process.arch, platform: process.platform,
    pid: process.pid, uid: typeof process.getuid === 'function' ? process.getuid() : null,
    uptime: Date.now() - STARTED, started: STARTED, now: Date.now(),
    port: serverPort || null, host: server ? server.host : null, listening: !!server, startError: startError,
    ip: bestIp(), ips: lanIps(), rooms: hub.roomCount(), players: hub.playerCount(), requests: server ? server.requests : 0,
    lastHumanAgo: lastHuman ? Date.now() - lastHuman : null, humanWindow: !!lastHuman && Date.now() - lastHuman < HUMAN_WINDOW_MS,
    humans: humans, lastGameAgo: lastGame ? Date.now() - lastGame : null, awake: AW ? AW.status() : null,
    phones: Object.keys(phones).map(function (k) { return phones[k]; }),
    dataDir: DATA.dir, statePath: statePath, keepAlive: !!keepActivity, subscribers: subs.length,
    screensaver: ss.status(), upstream: upstream, onTv: ON_TV, mem: process.memoryUsage ? process.memoryUsage().rss : null,
    packs: packs ? packs.index().packs.map(function (e) { return { name: e.name, status: e.status, count: e.count, progress: e.progress, last_error: e.last_error }; }) : []
  };
}

function startHub(params, cb) {
  if (server) { cb(null, true); return; }
  startWaiters.push(cb);
  if (starting) { return; }
  starting = true;
  var port = parseInt(params.port || OPT.port || CFG.port || 8800, 10), tries = parseInt(params.tries || CFG.tries || 10, 10);
  var host = params.host || CFG.host || '0.0.0.0';
  if (params.upstream) { upstream = params.upstream; }
  if (!packs) { try { packs = makePacks(); } catch (e) { log('packs: ' + (e && e.stack || e)); packs = null; } }
  var srv = new Server({ hub: hub, resDir: RES_DIR, log: log, logText: logText, upstream: upstream, hooks: hooks, packs: packs,
                         version: CFG.version || PKG.version || '', perfPath: DATA.dir ? path.join(DATA.dir, 'perf.json') : null });
  srv.listen(port, tries, host, function (err, p) {
    starting = false;
    if (err) { startError = (err.code || '') + ' ' + err.message; log('hub could not listen: ' + startError); srv.close(); }
    else {
      server = srv; serverPort = p; startError = null;
      log('hub ' + Hub.VERSION + ' on ' + host + ':' + p + ', phones: http://' + (bestIp() || '?') + ':' + p + '/  (node ' + process.version + ', pid ' + process.pid + ')');
      if (OPT.dev) { installDev(srv); }
      if (packs) { packs.start(); }
    }
    var w = startWaiters; startWaiters = [];
    w.forEach(function (f) { f(err || null, false); });
  });
}

/* ------------------------------------------------------------------ subscriptions (heartbeat) */
var subs = [];
function push(extra) {
  if (!subs.length) { return; }
  var msg = { returnValue: true, subscribed: true, t: Date.now() };
  for (var k in extra) { if (Object.prototype.hasOwnProperty.call(extra, k)) { msg[k] = extra[k]; } }
  subs.slice(0).forEach(function (m) { try { m.respond(msg); } catch (e) { log('heartbeat respond: ' + e.message); } });
}
setInterval(function () { if (subs.length) { push({ status: brief() }); } }, 5000);
function brief() {
  return { uptime: Date.now() - STARTED, pid: process.pid, port: serverPort || null, listening: !!server, rooms: hub.roomCount(),
           players: hub.playerCount(), lastHumanAgo: lastHuman ? Date.now() - lastHuman : null,
           humanWindow: !!lastHuman && Date.now() - lastHuman < HUMAN_WINDOW_MS, phones: Object.keys(phones).length,
           requests: server ? server.requests : 0, ss: ss.status(), awake: AW ? AW.status() : null };
}

/* ------------------------------------------------------------------ keep-alive activity */
var keepActivity = null, theService = null;
function keepAlive(on, cb) {
  if (!theService || !theService.activityManager) { cb({ returnValue: false, errorText: 'no activityManager (not on a TV)' }); return; }
  if (on) {
    if (keepActivity) { cb({ returnValue: true, already: true }); return; }
    theService.activityManager.create('keepAlive', function (activity) {
      keepActivity = activity;
      log('keepAlive activity: ' + JSON.stringify(activity).substring(0, 300));
      cb({ returnValue: true, activity: activity && activity.activityId });
    });
  } else {
    if (!keepActivity) { cb({ returnValue: true, already: true }); return; }
    var a = keepActivity; keepActivity = null;
    theService.activityManager.complete(a, function () { log('keepAlive completed'); cb({ returnValue: true }); });
  }
}

/* ------------------------------------------------------------------ screensaver (tvpower), service side */
var ss = (function () {
  var st = { on: false, block: true, requests: 0, blocked: 0, allowed: 0, failed: 0, last: null, lastAck: null, error: null, first: null, since: null };
  var sub = null;
  return {
    status: function () {
      return { on: st.on, block: st.block, requests: st.requests, blocked: st.blocked, allowed: st.allowed, failed: st.failed,
               last: st.last, lastAgo: st.last ? Date.now() - st.last : null, lastAck: st.lastAck, error: st.error, first: st.first, since: st.since };
    },
    set: function (on, block, cb) {
      st.block = block !== false;
      if (!theService) { st.error = 'not on a TV'; cb({ returnValue: false, errorText: st.error }); return; }
      if (!on) { if (sub) { try { sub.cancel(); } catch (e) { /* ignore */ } sub = null; } st.on = false; cb({ returnValue: true, on: false }); return; }
      if (sub) { cb({ returnValue: true, on: true, already: true, first: st.first }); return; }
      st.on = true; st.error = null; st.since = Date.now();
      log('screensaver (service): register as ' + SERVICE_ID + ', block ' + st.block);
      sub = theService.subscribe('luna://com.webos.service.tvpower/power/registerScreenSaverRequest', { subscribe: true, clientName: SERVICE_ID });
      var answered = false;
      sub.on('response', function (m) {
        var pl = m.payload || {};
        if (!answered) { answered = true; st.first = JSON.stringify(pl).substring(0, 200); cb({ returnValue: pl.returnValue !== false, first: pl }); }
        log('screensaver (service): ' + JSON.stringify(pl).substring(0, 300));
        if (pl.returnValue === false) { st.error = pl.errorText || ('errorCode ' + pl.errorCode); return; }
        if (pl.timestamp === undefined || pl.timestamp === null) { return; }
        st.requests++; st.last = Date.now();
        var ack = decideAck(st.block), t0 = Date.now(), w = AW ? AW.status() : {};
        st.lastAck = ack;
        if (ack) { st.allowed++; } else { st.blocked++; }
        log('screensaver (service): the TV asks (#' + st.requests + '), answer ack=' + ack + (ack ? ' (let it come)' : ' (keep awake)') +
            ' · window ' + (w.active ? 'on, last human ' + Math.round((w.lastHumanAgo || 0) / 1000) + ' s ago (' + w.why + ')' : 'off') +
            ' · page ' + (subs.length ? (awakePage.visible === false ? 'hidden' : 'open') : 'closed') + (st.block === 'always' ? ' · mode always' : ''));
        theService.call('luna://com.webos.service.tvpower/power/responseScreenSaverRequest',
          { clientName: SERVICE_ID, ack: ack, timestamp: pl.timestamp }, function (r) {
            var rp = r.payload || {};
            if (rp.returnValue === false) { st.failed++; }
            log('screensaver (service): response ack=' + ack + ' -> ' + JSON.stringify(rp).substring(0, 200) + ' in ' + (Date.now() - t0) + ' ms');
          });
        push({ screensaver: { from: 'service', ack: ack, timestamp: pl.timestamp } });
      });
      sub.on('cancel', function (m) { log('screensaver subscription cancelled: ' + JSON.stringify(m && m.payload)); st.on = false; sub = null; });
    }
  };
})();

/* the answer to one tvpower request: block 'always' (LG Lab) -> no; true -> no while people play; false -> yes */
function decideAck(block) {
  if (block === 'always') { return false; }
  if (!block) { return true; }
  return !awakeKeeping();
}

/* ------------------------------------------------------------------ self test */
function tryListen(port, host, cb) {
  var s = net.createServer(), done = false;
  function fin(r) { if (done) { return; } done = true; try { s.close(); } catch (e) { /* ignore */ } cb(r); }
  s.once('error', function (e) { fin({ host: host, port: port, ok: false, error: e.code || e.message }); });
  try {
    s.listen(port, host, function () { var a = s.address(); fin({ host: host, port: port, ok: true, got: a && a.port }); });
  } catch (e) { fin({ host: host, port: port, ok: false, error: e.message }); }
}
function fetchTimed(target, cb) {
  var t0 = Date.now(), mod = /^https:/.test(target) ? https : http, done = false;
  function fin(r) { if (!done) { done = true; r.ms = Date.now() - t0; r.url = target; cb(r); } }
  try {
    var rq = mod.get(target, function (r) {
      var chunks = [];
      r.on('data', function (c) { chunks.push(c); });
      r.on('end', function () { fin({ ok: r.statusCode === 200, status: r.statusCode, body: Buffer.concat(chunks).toString('utf8').substring(0, 300) }); });
    });
    rq.on('error', function (e) { fin({ ok: false, error: e.code || e.message }); });
    rq.setTimeout(6000, function () { rq.abort(); fin({ ok: false, error: 'timeout' }); });
  } catch (e) { fin({ ok: false, error: e.message }); }
}
function selftest(params, cb) {
  var out = { node: process.version, ips: lanIps(), data: DATA, binds: [], fetch: [] };
  var base = parseInt(params.port || 8899, 10);
  var binds = [[base, '0.0.0.0'], [base, '127.0.0.1'], [0, '0.0.0.0'], [80, '0.0.0.0'], [1023, '0.0.0.0']];
  var ip = bestIp();
  if (ip) { binds.push([base, ip]); }
  var urls = [];
  if (serverPort) { urls.push('http://127.0.0.1:' + serverPort + '/health'); if (ip) { urls.push('http://' + ip + ':' + serverPort + '/health'); } }
  if (params.cloud) { urls.push(String(params.cloud).replace(/\/+$/, '') + '/health'); }
  (function nextBind(i) {
    if (i < binds.length) { tryListen(binds[i][0], binds[i][1], function (r) { out.binds.push(r); nextBind(i + 1); }); return; }
    (function nextUrl(j) {
      if (j < urls.length) { fetchTimed(urls[j], function (r) { out.fetch.push(r); nextUrl(j + 1); }); return; }
      log('selftest: ' + JSON.stringify(out).substring(0, 1500));
      cb(out);
    })(0);
  })(0);
}

/* ------------------------------------------------------------------ methods */
var METHODS = {
  start: function (m) {
    var p = m.payload || {};
    startHub(p, function (err, already) {
      var s = status();
      s.returnValue = !err; s.already = !!already;
      if (err) { s.errorText = startError; }
      m.respond(s);
    });
  },
  info: function (m) { var s = status(); s.returnValue = true; s.data = DATA; s.env = Object.keys(process.env).sort(); s.cwd = process.cwd(); s.argv = process.argv; s.execPath = process.execPath; m.respond(s); },
  log: function (m) { var n = parseInt((m.payload || {}).n || 400, 10); m.respond({ returnValue: true, lines: LOG.slice(-n) }); },
  applog: function (m) { addAppLog((m.payload || {}).lines || []); m.respond({ returnValue: true }); },
  state: function (m) { appState = (m.payload || {}).state || appState; m.respond({ returnValue: true }); },
  config: function (m) {
    var p = m.payload || {};
    if (p.upstream !== undefined) { upstream = p.upstream || null; if (server) { server.upstream = upstream; } }
    m.respond({ returnValue: true, upstream: upstream });
  },
  stop: function (m) {
    if (!server) { m.respond({ returnValue: true, already: true }); return; }
    var s = server; server = null; serverPort = 0;
    s.close(function () { log('hub stopped'); });
    m.respond({ returnValue: true });
  },
  keepAlive: function (m) { keepAlive(!!(m.payload || {}).on, function (r) { m.respond(r); }); },
  awake: function (m) {
    var p = m.payload || {};
    if (p.human && AW) { AW.human(String(p.human).substring(0, 60)); awakePage.keys++; }
    if (p.visible === true || p.visible === false) {
      if (awakePage.visible !== p.visible) { log('awake: the app page is ' + (p.visible ? 'visible' : 'in the background')); }
      awakePage.visible = p.visible;
    }
    if (p.page && typeof p.page === 'object') { awakePage.report = p.page; awakePage.at = Date.now(); if (p.page.visible === true || p.page.visible === false) { awakePage.visible = p.page.visible; } }
    m.respond({ returnValue: true, window: AW ? AW.status() : null, keeping: awakeKeeping() });
  },
  screensaver: function (m) { var p = m.payload || {}; ss.set(p.on !== false, p.block === 'always' ? 'always' : p.block !== false, function (r) { m.respond(r); }); },
  selftest: function (m) { selftest(m.payload || {}, function (r) { r.returnValue = true; m.respond(r); }); },
  heartbeat: function (m) {
    if (m.isSubscription) {
      subs.push(m);
      log('heartbeat subscribed (' + subs.length + ')');
    }
    m.respond({ returnValue: true, subscribed: !!m.isSubscription, status: brief(), pid: process.pid, node: process.version });
  }
};
function cancelSub(m) {
  var i = subs.indexOf(m);
  if (i >= 0) { subs.splice(i, 1); }
  /* match by token too: webos-service hands a new Message object to the cancel handler */
  for (var j = subs.length - 1; j >= 0; j--) { if (m && subs[j].uniqueToken && subs[j].uniqueToken === m.uniqueToken) { subs.splice(j, 1); } }
  log('heartbeat cancelled (' + subs.length + ' left)');
}

/* ------------------------------------------------------------------ dev: Luna over HTTP */
function installDev(srv) {
  var orig = srv.route2;
  srv.route2 = function (req, res, method, p, query, body, ip) {
    var mm = /^\/luna\/([A-Za-z]+)$/.exec(p);
    if (!mm || !METHODS[mm[1]]) { return orig.apply(this, arguments); }
    var payload = {};
    try { payload = body ? JSON.parse(body) : {}; } catch (e) { payload = {}; }
    if (method === 'GET' && mm[1] === 'heartbeat') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Access-Control-Allow-Origin': '*' });
      var sm = { payload: query, isSubscription: true, uniqueToken: 'dev' + Math.random(),
                 respond: function (o) { try { res.write('data: ' + JSON.stringify(o) + '\n\n'); } catch (e) { /* closed */ } } };
      res.on('close', function () { cancelSub(sm); });
      METHODS.heartbeat(sm);
      return;
    }
    var answered = false;
    METHODS[mm[1]]({ payload: payload, isSubscription: false, respond: function (o) {
      if (answered) { return; }
      answered = true;
      var text = JSON.stringify(o);
      res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Content-Length': Buffer.byteLength(text) });
      res.end(text);
    } });
  };
  log('dev: Luna methods over HTTP at /luna/<method>');
}

/* ------------------------------------------------------------------ boot */
log('service ' + SERVICE_ID + ' ' + (CFG.version || PKG.version || '') + ' boot: node ' + process.version + ' pid ' + process.pid +
    ' uid ' + (typeof process.getuid === 'function' ? process.getuid() : '?') + ', data ' + (DATA.dir || 'none') + ' [' + DATA.tried.join('; ') + ']' +
    ', res ' + RES_DIR + (ON_TV ? '' : ' (no webos-service: standalone)'));

if (ON_TV) {
  theService = new WebOSService(SERVICE_ID);
  Object.keys(METHODS).forEach(function (name) {
    if (name === 'heartbeat') { theService.register(name, METHODS[name], cancelSub); }
    else { theService.register(name, METHODS[name]); }
  });
} else {
  startHub({ port: OPT.port || 8890, tries: OPT.tries || 1, host: OPT.host || '0.0.0.0' }, function (err) {
    if (err) { process.stderr.write('cannot listen: ' + startError + '\n'); process.exit(1); }
    process.stdout.write('hub on ' + serverPort + '\n');
  });
}

module.exports = { status: status, methods: METHODS };
