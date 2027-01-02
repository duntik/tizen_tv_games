/* HTTP side of the LG Party Hub (the JS service on the TV). Serves:
 *   /api/...            the Party Hub API (hub.js)            /health
 *   /                   the phone page (res/phone)             /party.js
 *   /packs/<name>.json  a pack built on the TV (packs.js, e.g. kadr_films), else shipped in res/packs, else from the
 *                       upstream hub (the cloud, if set), else 404 not_built;  GET /packs  the index (status of the
 *                       packs built here, as on the home hub);  POST /packs/<name>/rebuild  queue a build
 *   /perf               POST: a frame-time record of the TV page (kit/gfx.js); GET: the last 40 (?game=tir), kept in
 *                       <data dir>/perf.json so they survive the service's restarts
 *   /story/<id>         the page of a kept story (res/phone/story.html); /api/stories/<id> its JSON, POST
 *                       /api/rooms/CODE/story keeps one (hub 1.5.0)
 *   /awake              GET: keeping the TV awake (the 10-minute window, tvpower requests/answers, the media keep-alive)
 *   /lab, /lab/echo     the LG Lab phone page and a bare echo for round-trip timing
 *   /lab/log            GET: the service's log + what the app posted; POST: the app adds lines
 *   /lab/state          GET: the app's last reported state (JSON)      /lab/key?k=Down  press a key in the app
 * Plain ES5, Node core modules only (see hub.js for the Node versions). */
'use strict';
var http = require('http');
var https = require('https');
var fs = require('fs');
var path = require('path');
var url = require('url');
var Hub = require('./hub');
var ApiError = Hub.ApiError;

var MAX_BODY = 64 * 1024, MAX_SEND_BODY = 160 * 1024, MAX_LOG_BODY = 256 * 1024;
var PING_EVERY_MS = 10000;
var PERF_MAX = 40, PERF_BODY = 16 * 1024;
var GONE_DELAY_MS = 800;
var MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.gif': 'image/gif', '.ico': 'image/x-icon', '.json': 'application/json; charset=utf-8', '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json'
};
var CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Last-Event-ID, Cache-Control, If-None-Match',
  'Access-Control-Expose-Headers': 'ETag, X-Pack-Built-At',
  'Access-Control-Allow-Private-Network': 'true',
  'Access-Control-Max-Age': '86400'
};

function extend(a, b) { if (b) { for (var k in b) { if (Object.prototype.hasOwnProperty.call(b, k)) { a[k] = b[k]; } } } return a; }
function cleanIp(ip) { ip = String(ip || ''); return ip.indexOf('::ffff:') === 0 ? ip.substring(7) : ip; }
function isLocal(ip) { return ip === '127.0.0.1' || ip === '::1' || ip === 'localhost'; }

/* opts: {hub, resDir, log(s), logText() -> string, upstream (base URL for packs), packs (packs.js runner or null),
 *        hooks: {seen(ip, path), state(), key(k), appLog(text), awake()}} */
function Server(opts) {
  this.hub = opts.hub;
  this.resDir = opts.resDir;
  this.logf = opts.log || function () {};
  this.logText = opts.logText || function () { return ''; };
  this.upstream = opts.upstream || null;
  this.packs = opts.packs || null;
  this.hooks = opts.hooks || {};
  this.version = opts.version || '';
  this.streams = [];
  this.server = null;
  this.port = 0;
  this.host = null;
  this.upCache = {};
  this.upDownUntil = 0;
  this.requests = 0;
  this.perfPath = opts.perfPath || null;
  this.perf = [];
  this.perfDirty = false;
  if (this.perfPath) {
    try { var pj = JSON.parse(fs.readFileSync(this.perfPath, 'utf8')); if (pj && pj.records instanceof Array) { this.perf = pj.records.slice(-PERF_MAX); } }
    catch (e) { /* none yet */ }
  }
  var self = this;
  this.janitor = setInterval(function () { self.tick(); }, 1000);
  this.ticks = 0;
}

Server.prototype.tick = function () {
  this.ticks++;
  var now = Date.now();
  try {
    if (this.ticks % 30 === 0) { this.hub.expire(); }
    this.hub.saveIfDirty();
    if (this.perfDirty && this.perfPath && this.ticks % 5 === 0) {
      this.perfDirty = false;
      fs.writeFile(this.perfPath, JSON.stringify({ records: this.perf }), function () {});
    }
  } catch (e) { this.logf('janitor: ' + e.message); }
  for (var i = 0; i < this.streams.length; i++) {
    var s = this.streams[i];
    if (!s.dead && now - s.lastWrite >= PING_EVERY_MS) { s.raw(': keep-alive\ndata: {"t":"ping","now":' + now + '}\n\n'); }
  }
};

/* Listen on host:<first free port of [port, port+tries)>. cb(err, port). */
Server.prototype.listen = function (port, tries, host, cb) {
  var self = this, attempt = 0, lastErr = null;
  host = host || '0.0.0.0';
  function next() {
    if (attempt >= tries) { cb(lastErr || new Error('no port')); return; }
    var p = port + attempt++;
    var srv = http.createServer(function (req, res) { self.handle(req, res); });
    srv.timeout = 0;                       /* SSE streams stay open (Node 8 closed sockets after 120 s) */
    if ('keepAliveTimeout' in srv) { srv.keepAliveTimeout = 15000; }
    srv.once('error', function (e) { lastErr = e; self.logf('listen ' + host + ':' + p + ': ' + e.code + ' ' + e.message); next(); });
    srv.listen(p, host, function () {
      srv.removeAllListeners('error');
      srv.on('error', function (e) { self.logf('server error: ' + e.message); });
      self.server = srv; self.port = p; self.host = host;
      cb(null, p);
    });
  }
  next();
};

Server.prototype.close = function (cb) {
  var srv = this.server;
  this.server = null;
  this.streams.forEach(function (s) { s.kill(); });
  this.streams = [];
  if (srv) { srv.close(function () { if (cb) { cb(); } }); } else if (cb) { cb(); }
};

/* ------------------------------------------------------------------ responses */
function write(res, status, type, body, extra) {
  var h = extend({}, CORS);
  if (type) { h['Content-Type'] = type; }
  extend(h, extra);
  var buf = typeof body === 'string' ? body : body || '';
  h['Content-Length'] = typeof buf === 'string' ? Buffer.byteLength(buf, 'utf8') : buf.length;
  h.Server = 'PartyHub-LG/' + Hub.VERSION;
  res.writeHead(status, h);
  res.end(buf);
}
function reply(res, status, obj) {
  write(res, status, 'application/json; charset=utf-8', JSON.stringify(obj), { 'Cache-Control': 'no-store' });
}
function fail(res, status, code, message) {
  try { reply(res, status, { ok: false, error: code, message: message }); } catch (e) { /* closed */ }
}

Server.prototype.handle = function (req, res) {
  var self = this, ip = cleanIp(req.socket && req.socket.remoteAddress);
  this.requests++;
  var u = url.parse(req.url, true), p;
  try { p = decodeURIComponent(u.pathname || '/'); } catch (e) { p = u.pathname || '/'; }
  if (this.hooks.seen) { try { this.hooks.seen(ip, p, req); } catch (e1) { /* ignore */ } }
  var method = String(req.method || 'GET').toUpperCase();
  if (method === 'OPTIONS') { write(res, 204, null, '', null); return; }
  if (method === 'POST') {
    var limit = /\/send$/.test(p) ? MAX_SEND_BODY : /^\/lab\//.test(p) || /^\/shell\//.test(p) ? MAX_LOG_BODY : MAX_BODY;
    var len = parseInt(req.headers['content-length'] || '0', 10);
    if (len > limit) { fail(res, 413, 'too_large', 'Слишком большое сообщение'); req.resume(); return; }
    var chunks = [], got = 0, over = false;
    req.on('data', function (c) {
      got += c.length;
      if (got > limit) { over = true; return; }
      chunks.push(c);
    });
    req.on('end', function () {
      if (over) { fail(res, 413, 'too_large', 'Слишком большое сообщение'); return; }
      self.route(req, res, method, p, u.query || {}, Buffer.concat(chunks).toString('utf8'), ip);
    });
    req.on('error', function () { /* client went away */ });
    return;
  }
  this.route(req, res, method, p, u.query || {}, '', ip);
};

function bodyJson(text) {
  if (!text) { return {}; }
  var v;
  try { v = JSON.parse(text); } catch (e) { throw new ApiError(400, 'bad_json', 'Некорректный JSON'); }
  if (v === null || typeof v !== 'object' || v instanceof Array) { throw new ApiError(400, 'bad_json', 'Ожидался JSON-объект'); }
  return v;
}

Server.prototype.route = function (req, res, method, p, query, body, ip) {
  try { this.route2(req, res, method, p, query, body, ip); }
  catch (e) {
    if (e instanceof ApiError) { fail(res, e.status, e.code, e.message); return; }
    this.logf('http ' + ip + ' ' + method + ' ' + p + ': ' + (e && e.stack || e));
    fail(res, 500, 'internal', 'Ошибка сервера');
  }
};

Server.prototype.route2 = function (req, res, method, p, query, body, ip) {
  var hub = this.hub, parts = p.split('/').filter(function (x) { return x.length > 0; }), self = this;
  if (method === 'GET') {
    if (parts[0] === 'api') {
      if (parts.length === 3 && parts[1] === 'rooms') { reply(res, 200, hub.roomInfo(parts[2])); return; }
      if (parts.length === 4 && parts[1] === 'rooms' && parts[3] === 'host') { reply(res, 200, hub.hostCheck(parts[2], query)); return; }
      if (parts.length === 5 && parts[1] === 'rooms' && parts[3] === 'host' && parts[4] === 'stream') {
        var hc = new Hub.Conn();
        var room = hub.hostStream(parts[2], query, hc);
        this.pump(req, res, hc, function () { hub.hostGone(room, hc); });
        return;
      }
      if (parts.length === 4 && parts[1] === 'rooms' && parts[3] === 'stream') {
        var pc = new Hub.Conn();
        var rp = hub.playerStream(parts[2], query, pc);
        this.pump(req, res, pc, function () { hub.playerGone(rp.room, rp.player, pc); });
        return;
      }
      if (parts.length === 4 && parts[1] === 'rooms' && parts[3] === 'sketch') { reply(res, 200, hub.sketchGet(parts[2], query)); return; }
      if (parts.length === 3 && parts[1] === 'stories') { reply(res, 200, hub.storyGet(parts[2])); return; }
      throw new ApiError(404, 'not_found', 'Нет такого адреса');
    }
    if (p === '/health') { reply(res, 200, hub.health({ packs: this.packNames(), service: this.version })); return; }
    if (p === '/awake') { reply(res, 200, this.hooks.awake ? this.hooks.awake() : { ok: false, error: 'no keep-awake here' }); return; }
    if (p === '/perf') {
      var g = query.game ? String(query.game) : null;
      reply(res, 200, { ok: true, records: this.perf.filter(function (r) { return !g || r.game === g; }) });
      return;
    }
    if (parts.length === 2 && parts[0] === 'packs') { this.pack(req, res, parts[1]); return; }
    if (parts.length === 1 && parts[0] === 'packs') { reply(res, 200, this.packIndex()); return; }
    if (p === '/lab' || p === '/lab/') { this.file(res, path.join(this.resDir, 'lab', 'phone.html')); return; }
    if (p === '/lab/echo') { reply(res, 200, { ok: true, t: query.t || null, now: Date.now(), ip: ip }); return; }
    if (p === '/lab/log' || p === '/shell/log') {
      write(res, 200, 'text/plain; charset=utf-8', this.logText(), { 'Cache-Control': 'no-store' });
      return;
    }
    if (p === '/lab/state') {
      reply(res, 200, this.hooks.state ? this.hooks.state() : { ok: false });
      return;
    }
    if (p === '/lab/key') {
      var k = String(query.k || '');
      var okKey = this.hooks.key ? this.hooks.key(k) : false;
      reply(res, 200, { ok: !!okKey, key: k });
      return;
    }
    if (p === '/' || p === '/index.html') { this.file(res, path.join(this.resDir, 'phone', 'index.html')); return; }
    if (parts[0] === 'story' && parts.length <= 2) { this.file(res, path.join(this.resDir, 'phone', 'story.html')); return; }
    if (p === '/party.js') { this.file(res, path.join(this.resDir, 'party.js')); return; }
    if (parts[0] === 'lab') { this.staticFile(res, path.join(this.resDir, 'lab'), parts.slice(1).join('/')); return; }
    this.staticFile(res, path.join(this.resDir, 'phone'), parts.filter(function (x) { return x !== 'phone'; }).join('/'));
    return;
  }
  if (method === 'POST') {
    if (p === '/lab/log' || p === '/shell/log') {
      if (this.hooks.appLog) { this.hooks.appLog(body, ip); }
      reply(res, 200, { ok: true });
      return;
    }
    var data = bodyJson(body);
    if (p === '/perf') { reply(res, 200, { ok: true, n: this.addPerf(data, body) }); return; }
    if (parts.length === 2 && parts[0] === 'api' && parts[1] === 'rooms') { reply(res, 200, hub.createRoom(data)); return; }
    if (parts.length === 4 && parts[0] === 'api' && parts[1] === 'rooms') {
      var r = null;
      switch (parts[3]) {
        case 'join': r = hub.join(parts[2], data); break;
        case 'event': r = hub.event(parts[2], data); break;
        case 'leave': r = hub.leave(parts[2], data); break;
        case 'send': r = hub.send(parts[2], data); break;
        case 'kick': r = hub.kick(parts[2], data); break;
        case 'close': r = hub.closeRoom(parts[2], data); break;
        case 'story': r = hub.storyPost(parts[2], data); break;
      }
      if (r) { reply(res, 200, r); return; }
    }
    if (parts.length === 3 && parts[0] === 'packs' && parts[2] === 'rebuild') {
      if (this.packs && this.packs.has(parts[1])) {
        var rb = this.packs.requestRebuild(parts[1]);
        if (rb[0] === 429) { write(res, 429, 'application/json; charset=utf-8', JSON.stringify(rb[1]), { 'Cache-Control': 'no-store', 'Retry-After': String(rb[1].retry_after) }); }
        else { reply(res, rb[0], rb[1]); }
        return;
      }
      reply(res, 200, { ok: true, queued: false, message: 'На телевизоре этот набор не собирается' });
      return;
    }
  }
  throw new ApiError(404, 'not_found', 'Нет такого адреса');
};

/* a frame-time record from a TV page: one per page session (sid), the last PERF_MAX */
Server.prototype.addPerf = function (data, body) {
  if (typeof data.game !== 'string' || !data.game || data.game.length > 40) { throw new ApiError(400, 'bad_perf', 'Нужно поле game'); }
  if (String(body || '').length > PERF_BODY) { throw new ApiError(413, 'too_large', 'Слишком большая запись'); }
  var sid = typeof data.sid === 'string' ? data.sid.slice(0, 20) : '';
  data.sid = sid; data.received = Date.now();
  this.perf = this.perf.filter(function (r) { return !(sid && r.sid === sid && r.game === data.game); });
  this.perf.push(data);
  if (this.perf.length > PERF_MAX) { this.perf = this.perf.slice(-PERF_MAX); }
  this.perfDirty = true;
  return this.perf.length;
};

/* ------------------------------------------------------------------ files */
Server.prototype.staticFile = function (res, root, rel) {
  if (rel === '' || rel.indexOf('..') >= 0 || rel.charAt(0) === '/' || rel.indexOf('\\') >= 0) {
    fail(res, 404, 'not_found', 'Нет такого адреса'); return;
  }
  this.file(res, path.join(root, rel));
};

Server.prototype.file = function (res, full) {
  var type = MIME[path.extname(full).toLowerCase()];
  if (!type) { fail(res, 404, 'not_found', 'Нет такого адреса'); return; }
  fs.readFile(full, function (err, data) {
    if (err) { fail(res, 404, 'not_found', 'Нет такого адреса'); return; }
    write(res, 200, type, data, { 'Cache-Control': 'no-cache' });
  });
};

Server.prototype.shippedNames = function () {
  try {
    return fs.readdirSync(path.join(this.resDir, 'packs')).filter(function (f) { return /\.json$/.test(f) && f !== 'index.json'; })
      .map(function (f) { return f.substring(0, f.length - 5); }).sort();
  } catch (e) { return []; }
};
/* packs this hub can hand out now: shipped ones + the ones built here */
Server.prototype.packNames = function () {
  var out = this.shippedNames(), pk = this.packs;
  if (pk) { pk.names().forEach(function (n) { if (pk.cache[n] && out.indexOf(n) < 0) { out.push(n); } }); out.sort(); }
  return out;
};
/* GET /packs: the home hub's index shape ({ok, now, building, queued, packs: [{name, status, last_error, count, ...}]}) */
Server.prototype.packIndex = function () {
  var out = { ok: true, now: Math.floor(Date.now() / 1000), building: null, queued: [], packs: [], load_errors: {} };
  var built = {};
  if (this.packs) {
    this.packs.kick();
    var ix = this.packs.index();
    out.building = ix.building; out.queued = ix.queued; out.load_errors = ix.load_errors;
    ix.packs.forEach(function (e) { built[e.name] = true; out.packs.push(e); });
  }
  this.shippedNames().forEach(function (n) {
    if (!built[n]) { out.packs.push({ name: n, status: 'ok', available: true, url: '/packs/' + n + '.json', shipped: true, last_error: null }); }
  });
  out.packs.sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; });
  return out;
};

Server.prototype.pack = function (req, res, file) {
  var self = this;
  if (!/^[A-Za-z0-9_\-]+\.json$/.test(file)) { fail(res, 404, 'not_found', 'Нет такого адреса'); return; }
  var name = file.substring(0, file.length - 5), full = path.join(this.resDir, 'packs', file);
  var pk = this.packs;
  if (pk && pk.has(name)) {
    pk.kick();
    var entry = pk.cache[name];
    if (entry) {
      var meta = pk.meta[name] || {}, hdr = { ETag: entry.etag, 'Cache-Control': 'no-cache', Vary: 'Accept-Encoding',
                                              'X-Pack-Built-At': String(Math.floor(meta.built_at || 0)) };
      var inm = String(req.headers['if-none-match'] || '').split(',').map(function (t) { return t.trim().replace('W/', ''); });
      if (inm.indexOf(entry.etag) >= 0) { write(res, 304, null, '', hdr); return; }
      var body = entry.raw;
      if (entry.gz && /gzip/i.test(String(req.headers['accept-encoding'] || ''))) { body = entry.gz; hdr['Content-Encoding'] = 'gzip'; }
      write(res, 200, MIME['.json'], body, hdr);
      return;
    }
  }
  fs.readFile(full, function (err, data) {
    if (!err) {
      var etag = '"' + Hub.VERSION + '-' + data.length + '"';
      if (String(req.headers['if-none-match'] || '').indexOf(etag) >= 0) { write(res, 304, null, '', { ETag: etag }); return; }
      write(res, 200, MIME['.json'], data, { ETag: etag, 'Cache-Control': 'no-cache' });
      return;
    }
    if (pk && pk.has(name)) {
      var m2 = pk.meta[name] || {}, msg = 'Набор «' + name + '» ещё не собран' + (m2.last_error ? ': ' + m2.last_error : '');
      reply(res, 404, { ok: false, error: 'not_built', message: msg, last_error: m2.last_error || null });
      return;
    }
    self.fromUpstream(name, function (up) {
      if (up) { write(res, 200, MIME['.json'], up, { 'Cache-Control': 'no-cache', 'X-Pack-From': 'upstream' }); return; }
      reply(res, 404, { ok: false, error: 'not_built', message: 'Набор «' + name + '» есть только на сервере' });
    });
  });
};

/* a pack the app does not carry, from the upstream hub (the cloud), cached in memory; 4 s, then a minute off */
Server.prototype.fromUpstream = function (name, cb) {
  var self = this;
  if (!this.upstream) { cb(null); return; }
  if (this.upCache[name]) { cb(this.upCache[name]); return; }
  if (Date.now() < this.upDownUntil) { cb(null); return; }
  var target = this.upstream.replace(/\/+$/, '') + '/packs/' + encodeURIComponent(name) + '.json';
  var mod = /^https:/.test(target) ? https : http, done = false;
  function finish(v) { if (!done) { done = true; cb(v); } }
  try {
    var rq = mod.get(target, function (r) {
      if (r.statusCode !== 200) { r.resume(); finish(null); return; }
      var chunks = [];
      r.on('data', function (c) { chunks.push(c); });
      r.on('end', function () { var b = Buffer.concat(chunks); self.upCache[name] = b; finish(b); });
      r.on('error', function () { finish(null); });
    });
    rq.on('error', function (e) { self.upDownUntil = Date.now() + 60000; self.logf('upstream ' + name + ': ' + e.message); finish(null); });
    rq.setTimeout(4000, function () { rq.abort(); self.upDownUntil = Date.now() + 60000; finish(null); });
  } catch (e) { finish(null); }
};

/* ------------------------------------------------------------------ SSE */
Server.prototype.pump = function (req, res, conn, gone) {
  var self = this;
  var h = extend({}, CORS);
  extend(h, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no',
              Connection: 'close' });
  /* like the Python and C# hubs: no chunked encoding, the end of the connection ends the stream (a hub that
     is killed or restarted then does not leave the browser with a broken chunked body) */
  res.useChunkedEncodingByDefault = false;
  res.shouldKeepAlive = false;
  res.writeHead(200, h);
  try { req.socket.setNoDelay(true); req.socket.setTimeout(0); } catch (e) { /* ignore */ }
  var pad = ': ';
  for (var i = 0; i < 2048; i++) { pad += ' '; }
  res.write(pad + '\nretry: 2000\n\n');
  var s = { dead: false, lastWrite: Date.now() };
  s.raw = function (text) {
    if (s.dead) { return; }
    try { res.write(text); s.lastWrite = Date.now(); } catch (e) { s.kill(); }
  };
  s.kill = function () {
    if (s.dead) { return; }
    s.dead = true;
    var i2 = self.streams.indexOf(s);
    if (i2 >= 0) { self.streams.splice(i2, 1); }
    try { res.end(); } catch (e2) { /* ignore */ }
    /* report it a moment later, like the Python and C# hubs (they notice a closed socket within ~1 s): a phone
       that reloads its page opens the new stream first, and is not seen leaving and coming back */
    setTimeout(function () { try { gone(); } catch (e) { self.logf('stream gone: ' + e.message); } }, GONE_DELAY_MS);
  };
  this.streams.push(s);
  res.on('close', s.kill);
  req.on('aborted', s.kill);
  if (req.socket) { req.socket.on('close', s.kill); }
  conn.attach(function (m) {
    var line = '';
    if (m.t === 'event' && m.seq !== undefined) { line += 'id: ' + JSON.stringify(m.seq) + '\n'; }
    s.raw(line + 'data: ' + JSON.stringify(m) + '\n\n');
  }, function () {
    /* the hub closed the stream (replaced, kicked, room closed): send what is queued, then end */
    setTimeout(s.kill, 50);
  });
};

module.exports = Server;
