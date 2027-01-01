/* Content packs built on the TV: a port of the pack runner of the home hub (party/server.py, "Part 2. Content packs")
 * for the LG service. A builder is a module in packs/<name>.js with NAME, TTL_HOURS, DESCRIPTION, MAX_PROBLEMS,
 * build(ctx, cb(err, data)) and validate(data) -> [problems], the same contract as packs/*.py on the home hub.
 * The runner builds what is missing or expired (one at a time, in the background), keeps the last good copy in
 * <data dir>/packs/<name>.json (+ .meta.json), and answers what the hub answers: the GET /packs index (status
 * ok | building | missing | error | stale | expired, last_error, count, ...), the pack JSON, POST .../rebuild.
 *
 * Polite HTTP for builders (Fetcher): a User-Agent, 60 s timeout, one request per second to a host, retries with
 * backoff on 429 / 5xx / network errors honouring Retry-After, gzip. Error texts name the host, never the URL (it can
 * carry an API key).
 *
 * CLI (tests, like `server.py --build-pack`):
 *   node packs.js --build NAME [--out FILE] [--data DIR] [--fetch-interval S] [--fetch-retries N] [--previous FILE]
 * Plain ES5, Node core modules only. */
'use strict';
var fs = require('fs');
var path = require('path');
var http = require('http');
var https = require('https');
var zlib = require('zlib');
var crypto = require('crypto');
var url = require('url');

var MAX_PACK_BYTES = 20 * 1024 * 1024;
var PACK_BUILD_BUDGET_S = 15 * 60;
var NAME_RE = /^[a-z0-9_]{1,40}$/;

function PackError(msg) { this.name = 'PackError'; this.message = msg; }
PackError.prototype = Object.create(Error.prototype);
PackError.prototype.constructor = PackError;

function toBuffer(s) { return Buffer.from && Buffer.from !== Uint8Array.from ? Buffer.from(s, 'utf8') : new Buffer(s, 'utf8'); }
function now() { return Date.now() / 1000; }
function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

function writeAtomic(file, data) {
  var tmp = file + '.tmp' + process.pid;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}

/* application/x-www-form-urlencoded like Python's urllib.parse.urlencode (spaces as '+') */
function qs(params) {
  var out = [];
  for (var k in params) {
    if (own(params, k) && params[k] !== null && params[k] !== undefined) {
      out.push(encodeURIComponent(k).replace(/%20/g, '+') + '=' + encodeURIComponent(String(params[k])).replace(/%20/g, '+'));
    }
  }
  return out.join('&');
}

/* ------------------------------------------------------------------ Fetcher */
function Fetcher(opts) {
  opts = opts || {};
  this.userAgent = opts.userAgent || 'PartyHub-LG (TV game content packs)';
  this.interval = opts.interval !== undefined ? Number(opts.interval) : 1.0;
  this.timeout = opts.timeout !== undefined ? Number(opts.timeout) : 60.0;
  this.retries = Math.max(1, opts.retries !== undefined ? parseInt(opts.retries, 10) : 4);
  this.backoff = opts.backoff !== undefined ? Number(opts.backoff) : 2.0;
  this.maxWait = opts.maxWait !== undefined ? Number(opts.maxWait) : 120.0;
  this.next = {};
}

Fetcher.prototype.waitTurn = function (host, cb) {
  var t = now(), at = Math.max(t, this.next[host] || 0);
  this.next[host] = at + this.interval;
  if (at > t) { setTimeout(cb, Math.ceil((at - t) * 1000)); } else { cb(); }
};

function retryAfter(headers) {
  var raw = headers && headers['retry-after'];
  if (!raw) { return null; }
  if (/^\s*\d+(\.\d+)?\s*$/.test(raw)) { return Math.max(0, parseFloat(raw)); }
  var when = Date.parse(raw);
  return isNaN(when) ? null : Math.max(0, when / 1000 - now());
}

/* one GET -> cb(err, {status, headers, body: Buffer}) ; err = network / timeout text */
Fetcher.prototype.once = function (target, headers, cb) {
  var u = url.parse(target), mod = u.protocol === 'https:' ? https : http, done = false, self = this;
  function fin(err, r) { if (!done) { done = true; cb(err, r); } }
  var req;
  try {
    req = mod.request({ protocol: u.protocol, hostname: u.hostname, port: u.port, path: u.path, method: 'GET', headers: headers }, function (res) {
      var chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () {
        var body = Buffer.concat(chunks), enc = String(res.headers['content-encoding'] || '').toLowerCase();
        if (enc === 'gzip' && body.length) {
          zlib.gunzip(body, function (e, plain) {
            if (e) { fin('bad response from ' + u.host + ': ' + e.message); return; }
            fin(null, { status: res.statusCode, headers: res.headers, body: plain });
          });
          return;
        }
        fin(null, { status: res.statusCode, headers: res.headers, body: body });
      });
      res.on('error', function (e) { fin('network error talking to ' + u.host + ': ' + (e.code || e.message)); });
    });
  } catch (e0) { fin('network error talking to ' + u.host + ': ' + e0.message); return; }
  req.on('error', function (e) { fin('network error talking to ' + u.host + ': ' + (e.code || e.message)); });
  req.setTimeout(Math.round(self.timeout * 1000), function () { try { req.abort(); } catch (e) { /* ignore */ } fin('network error talking to ' + u.host + ': timed out'); });
  req.end();
};

/* GET JSON with the rate limit and retries. cb(err: PackError | null, data) */
Fetcher.prototype.fetchJson = function (target, params, headers, deadline, log, cb) {
  var self = this;
  if (params) { var q = qs(params); if (q) { target += (target.indexOf('?') >= 0 ? '&' : '?') + q; } }
  var host = url.parse(target).host;
  var hdrs = { 'User-Agent': this.userAgent, Accept: 'application/json', 'Accept-Encoding': 'gzip' };
  for (var k in headers || {}) { if (own(headers, k)) { hdrs[k] = headers[k]; } }
  var last = 'no attempt made', attempt = 0;
  function tryOnce() {
    attempt++;
    if (deadline && now() > deadline) { cb(new PackError('build time budget exhausted (' + last + ')')); return; }
    self.waitTurn(host, function () {
      self.once(target, hdrs, function (err, r) {
        var wait = null;
        if (err) { last = err; }
        else if (r.status === 200) {
          var data;
          try { data = JSON.parse(r.body.toString('utf8')); } catch (e) { data = undefined; last = 'malformed JSON from ' + host + ': ' + e.message; }
          if (data !== undefined) { cb(null, data); return; }
        } else {
          last = 'HTTP ' + r.status + ' from ' + host;
          if (r.status !== 429 && r.status < 500) {
            var detail = r.body.toString('utf8').substring(0, 300).trim();
            cb(new PackError(last + (detail ? ': ' + detail : '')));
            return;
          }
          wait = retryAfter(r.headers);
        }
        if (attempt >= self.retries) { cb(new PackError(last + ' (gave up after ' + self.retries + ' attempts)')); return; }
        if (wait === null) { wait = self.backoff * Math.pow(2, attempt - 1); }
        wait = Math.min(wait, self.maxWait);
        if (log) { log(last + '; retry ' + attempt + '/' + (self.retries - 1) + ' in ' + wait.toFixed(1) + 's'); }
        setTimeout(tryOnce, Math.round(wait * 1000));
      });
    });
  }
  tryOnce();
};

/* ------------------------------------------------------------------ what build(ctx, cb) receives */
function Context(name, fetcher, previous, opts) {
  opts = opts || {};
  this.name = name;
  this.previous = previous;          /* last good data of this pack, or null */
  this.dataDir = opts.dataDir || null;
  this.serviceDir = opts.serviceDir || null;
  this.serviceConfig = opts.serviceConfig || {};
  this.env = opts.env || process.env;
  this.requests = 0;
  this._fetcher = fetcher;
  this._log = opts.log || null;
  this._progress = opts.progress || null;
  this._deadline = now() + (opts.budget || PACK_BUILD_BUDGET_S);
}
Context.prototype.log = function (msg) {
  var line = '[pack ' + this.name + '] ' + msg;
  if (this._log) { this._log(line); }
};
Context.prototype.getJson = function (target, params, headers, cb) {
  this.requests++;
  this._fetcher.fetchJson(target, params, headers, this._deadline, this._log ? this.log.bind(this) : null, cb);
};
/* {step, done, total}: shown by GET /packs while building */
Context.prototype.progress = function (p) { if (this._progress) { this._progress(p); } };
/* a builder's scratch file in the data dir (kept across restarts until a build succeeds) */
Context.prototype.scratchPath = function () { return this.dataDir ? path.join(this.dataDir, this.name + '.scratch.json') : null; };
Context.prototype.loadScratch = function () {
  var p = this.scratchPath();
  if (!p) { return null; }
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return null; }
};
Context.prototype.saveScratch = function (obj) {
  var p = this.scratchPath();
  if (!p) { return; }
  try { writeAtomic(p, JSON.stringify(obj)); } catch (e) { this.log('cannot save scratch: ' + e.message); }
};
Context.prototype.dropScratch = function () {
  var p = this.scratchPath();
  if (p) { try { fs.unlinkSync(p); } catch (e) { /* none */ } }
};

function countItems(data) {
  if (data && data.items instanceof Array) { return data.items.length; }
  if (data instanceof Array) { return data.length; }
  if (data && typeof data === 'object') { return Object.keys(data).length; }
  return null;
}

/* build + validate -> cb(err: PackError, raw, data, problems) */
function runBuild(mod, ctx, cb) {
  var called = false;
  function fin(err, raw, data, problems) { if (!called) { called = true; cb(err, raw, data, problems); } }
  try {
    mod.build(ctx, function (err, data) {
      if (err) { fin(err instanceof PackError ? err : new PackError((err.name || 'Error') + ': ' + (err.message || err))); return; }
      if (data === null || data === undefined) { fin(new PackError('build() returned None')); return; }
      var raw;
      try { raw = toBuffer(JSON.stringify(data)); } catch (e) { fin(new PackError('build() result is not JSON-serialisable: ' + e.message)); return; }
      if (raw.length > MAX_PACK_BYTES) { fin(new PackError('pack is too big: ' + raw.length + ' bytes (limit ' + MAX_PACK_BYTES + ')')); return; }
      var problems = [];
      if (typeof mod.validate === 'function') {
        try { problems = (mod.validate(data) || []).map(String); } catch (e2) { fin(new PackError('validate() crashed: ' + e2.message)); return; }
      }
      var limit = mod.MAX_PROBLEMS || 0;
      if (problems.length > limit) {
        var pe = new PackError('validation failed: ' + problems.length + ' problem(s), allowed ' + limit);
        pe.problems = problems;
        fin(pe, null, null, problems);
        return;
      }
      fin(null, raw, data, problems);
    });
  } catch (e) { fin(new PackError((e.name || 'Error') + ': ' + e.message)); }
}

function loadBuilder(file) {
  var mod;
  try { mod = require(file); } catch (e) { return { err: 'cannot import: ' + (e.name || 'Error') + ': ' + e.message }; }
  if (typeof mod.NAME !== 'string' || !NAME_RE.test(mod.NAME)) { return { err: 'NAME must match ' + NAME_RE }; }
  if (typeof mod.build !== 'function') { return { err: 'build(ctx, cb) is missing' }; }
  var ttl = mod.TTL_HOURS === undefined ? 24 : mod.TTL_HOURS;
  if (typeof ttl !== 'number' || !(ttl > 0)) { return { err: 'TTL_HOURS must be a positive number' }; }
  return { mod: mod };
}

/* ------------------------------------------------------------------ the runner
 * opts: {dir: builders folder, names: [enabled builders], dataDir, serviceDir, serviceConfig, log(s),
 *        fetcher: Fetcher options, rebuildInterval: s between manual rebuilds (60), busy(on): a build started/ended} */
function Packs(opts) {
  this.dir = opts.dir;
  this.dataDir = opts.dataDir ? path.join(opts.dataDir, 'packs') : null;
  this.opts = opts;
  this.logf = opts.log || function () {};
  this.fetcher = new Fetcher(opts.fetcher || {});
  this.rebuildInterval = opts.rebuildInterval !== undefined ? Number(opts.rebuildInterval) : 60;
  this.modules = {};
  this.loadErrors = {};
  this.cache = {};       /* name -> {raw, gz, etag} */
  this.meta = {};        /* name -> persisted metadata */
  this.building = null;
  this.requested = [];
  this.lastRequest = {};
  this.fails = {};
  this.progress = {};
  this.timer = null;
  var self = this;
  (opts.names || []).forEach(function (n) {
    var r = loadBuilder(path.join(self.dir, n + '.js'));
    if (r.err) { self.loadErrors[n + '.js'] = r.err; self.logf('pack builder ' + n + ': ' + r.err); return; }
    self.modules[r.mod.NAME] = r.mod;
  });
  if (this.dataDir) {
    try { fs.mkdirSync(this.dataDir); } catch (e) { if (e.code !== 'EEXIST') { this.logf('cannot create ' + this.dataDir + ': ' + e.message); this.dataDir = null; } }
  }
  this.loadCache();
}

Packs.prototype.names = function () { return Object.keys(this.modules).sort(); };
Packs.prototype.has = function (name) { return own(this.modules, name); };

Packs.prototype.paths = function (name) {
  return [path.join(this.dataDir, name + '.json'), path.join(this.dataDir, name + '.meta.json')];
};

Packs.prototype.remember = function (name, raw) {
  this.cache[name] = { raw: raw, gz: zlib.gzipSync ? zlib.gzipSync(raw, { level: 6 }) : null,
                       etag: '"' + crypto.createHash('sha1').update(raw).digest('hex').substring(0, 20) + '"' };
};

Packs.prototype.loadCache = function () {
  if (!this.dataDir) { return; }
  var self = this;
  this.names().forEach(function (name) {
    var p = self.paths(name), raw;
    try { raw = fs.readFileSync(p[0]); JSON.parse(raw.toString('utf8')); }
    catch (e) { if (e.code !== 'ENOENT') { self.logf('ignoring unreadable cache ' + name + '.json: ' + e.message); } return; }
    self.remember(name, raw);
    var meta = {};
    try { meta = JSON.parse(fs.readFileSync(p[1], 'utf8')); } catch (e2) { meta = {}; }
    if (!meta || typeof meta !== 'object') { meta = {}; }
    if (meta.built_at === undefined) { try { meta.built_at = fs.statSync(p[0]).mtime.getTime() / 1000; } catch (e3) { meta.built_at = 0; } }
    if (meta.bytes === undefined) { meta.bytes = raw.length; }
    self.meta[name] = meta;
  });
};

Packs.prototype.saveMeta = function (name) {
  if (!this.dataDir) { return; }
  try { writeAtomic(this.paths(name)[1], JSON.stringify(this.meta[name] || {}, null, 1)); }
  catch (e) { this.logf('cannot save pack metadata: ' + e.message); }
};

/* TTL in seconds: the builder may shorten it (e.g. frames still waiting after a first, partial build) */
Packs.prototype.ttl = function (name) {
  var m = this.modules[name];
  if (!m) { return null; }
  var h = typeof m.ttlHours === 'function' ? m.ttlHours(this.meta[name] || {}) : m.TTL_HOURS || 24;
  return Number(h) * 3600;
};

Packs.prototype.due = function (name, t) {
  t = t || now();
  var meta = this.meta[name] || {}, fails = this.fails[name] || 0;
  if (fails) {
    /* after a failure wait 5 min, 10, 20 ... up to 6 h before trying again (a manual rebuild skips this) */
    var pause = Math.min(300 * Math.pow(2, fails - 1), 6 * 3600);
    if (t < (meta.last_attempt || 0) + pause) { return false; }
  }
  if (!this.cache[name]) { return true; }
  return t >= (meta.built_at || 0) + this.ttl(name);
};

Packs.prototype.start = function () {
  var self = this;
  if (this.timer || !this.names().length) { return; }
  this.timer = setInterval(function () { self.kick(); }, 60000);
  if (this.timer.unref) { this.timer.unref(); }
  setTimeout(function () { self.kick(); }, 1500);
};
Packs.prototype.stop = function () { if (this.timer) { clearInterval(this.timer); this.timer = null; } };

/* build the next requested / due pack, if nothing is building */
Packs.prototype.kick = function () {
  if (this.building) { return; }
  var name = this.requested.length ? this.requested.shift() : null;
  if (!name) {
    var list = this.names();
    for (var i = 0; i < list.length; i++) { if (this.due(list[i])) { name = list[i]; break; } }
  }
  if (name) { this.build(name); }
};

Packs.prototype.build = function (name, cb) {
  var self = this, mod = this.modules[name];
  if (!mod || this.building) { if (cb) { cb(false); } return; }
  this.building = name;
  this.progress[name] = null;
  var previous = null;
  if (this.cache[name]) { try { previous = JSON.parse(this.cache[name].raw.toString('utf8')); } catch (e) { previous = null; } }
  var started = now();
  var ctx = new Context(name, this.fetcher, previous, {
    dataDir: this.dataDir, serviceDir: this.opts.serviceDir, serviceConfig: this.opts.serviceConfig, log: this.logf,
    progress: function (p) { self.progress[name] = p; }
  });
  if (this.opts.busy) { try { this.opts.busy(true, name); } catch (e0) { /* ignore */ } }
  this.logf('pack ' + name + ': building');
  runBuild(mod, ctx, function (err, raw, data, problems) {
    var took = Math.round((now() - started) * 100) / 100, ok = !err;
    var meta = {};
    var old = self.meta[name] || {};
    for (var k in old) { if (own(old, k)) { meta[k] = old[k]; } }
    meta.last_attempt = started;
    meta.last_seconds = took;
    if (ok && self.dataDir) {
      try { writeAtomic(self.paths(name)[0], raw); } catch (e) { ok = false; err = new PackError('cannot write cache: ' + e.message); }
    }
    if (ok) {
      self.remember(name, raw);
      meta.built_at = now(); meta.count = countItems(data); meta.bytes = raw.length; meta.build_seconds = took;
      meta.last_error = null; meta.problems = (problems || []).slice(0, 50);
      if (typeof mod.meta === 'function') { try { var extra = mod.meta(data) || {}; for (var k2 in extra) { if (own(extra, k2)) { meta[k2] = extra[k2]; } } } catch (e4) { /* ignore */ } }
      delete self.fails[name];
      self.logf('pack ' + name + ' built: ' + meta.count + ' items, ' + raw.length + ' bytes, ' + took.toFixed(1) + 's, ' + ctx.requests + ' requests');
    } else {
      meta.last_error = err.message; meta.last_error_at = now(); meta.problems = (err.problems || problems || []).slice(0, 50);
      self.fails[name] = (self.fails[name] || 0) + 1;
      self.logf('pack ' + name + ' FAILED (' + err.message + ')' + (self.cache[name] ? '; keeping the cached copy' : ''));
    }
    self.meta[name] = meta;
    self.building = null;
    self.progress[name] = null;
    self.saveMeta(name);
    if (self.opts.busy) { try { self.opts.busy(false, name); } catch (e5) { /* ignore */ } }
    if (cb) { cb(ok, err, data); }
    setTimeout(function () { self.kick(); }, 0);
  });
};

/* POST /packs/<name>/rebuild -> [status, payload] */
Packs.prototype.requestRebuild = function (name) {
  if (!this.has(name)) {
    return [404, { ok: false, error: 'no_pack', message: 'Нет такого набора данных: нет сборщика ' + name }];
  }
  var t = now(), wait = (this.lastRequest[name] || 0) + this.rebuildInterval - t;
  if (wait > 0) {
    return [429, { ok: false, error: 'too_often', retry_after: Math.floor(wait) + 1, message: 'Слишком часто. Повтори через ' + (Math.floor(wait) + 1) + ' с' }];
  }
  this.lastRequest[name] = t;
  if (this.requested.indexOf(name) < 0 && this.building !== name) { this.requested.push(name); }
  var self = this;
  setTimeout(function () { self.kick(); }, 0);
  return [202, { ok: true, queued: true, name: name }];
};

Packs.prototype.entry = function (name) {
  var t = now(), m = this.modules[name], meta = this.meta[name] || {}, cached = !!this.cache[name];
  var ttl = this.ttl(name), built = cached ? meta.built_at : null, status;
  if (this.building === name) { status = 'building'; }
  else if (!cached) { status = meta.last_error ? 'error' : 'missing'; }
  else if (meta.last_error) { status = 'stale'; }
  else if (built !== null && built !== undefined && t >= built + ttl) { status = 'expired'; }
  else { status = 'ok'; }
  return {
    name: name, description: m.DESCRIPTION || '', status: status, available: cached, url: '/packs/' + name + '.json',
    ttl_hours: ttl ? Math.round(ttl / 36) / 100 : null, built_at: built ? Math.floor(built) : null,
    age_hours: built ? Math.round((t - built) / 36) / 100 : null, next_build_at: built && ttl ? Math.floor(built + ttl) : null,
    count: cached ? meta.count : null, bytes: cached ? meta.bytes : null, build_seconds: cached ? meta.build_seconds : null,
    last_attempt: meta.last_attempt ? Math.floor(meta.last_attempt) : null, last_error: meta.last_error || null,
    problems: meta.problems || [], etag: cached ? this.cache[name].etag : null,
    progress: this.building === name ? this.progress[name] || null : null, built_on: 'tv'
  };
};

Packs.prototype.index = function () {
  var self = this;
  return { building: this.building, queued: this.requested.slice(0), packs: this.names().map(function (n) { return self.entry(n); }),
           load_errors: this.loadErrors };
};

/* ------------------------------------------------------------------ CLI */
function cli(argv) {
  var opt = {};
  for (var i = 0; i < argv.length; i++) { if (argv[i].indexOf('--') === 0 && i + 1 < argv.length) { opt[argv[i].substring(2)] = argv[++i]; } }
  var name = opt.build;
  if (!name) { process.stderr.write('usage: node packs.js --build NAME [--out FILE] [--data DIR] [--previous FILE] [--fetch-interval S] [--fetch-retries N]\n'); return process.exit(2); }
  var dir = opt.dir ? path.resolve(opt.dir) : path.join(__dirname, 'packs');
  var r = loadBuilder(path.join(dir, name + '.js'));
  if (r.err) { process.stdout.write('No pack ' + name + ': ' + r.err + '\n'); return process.exit(2); }
  var svcCfg = {};
  try { svcCfg = JSON.parse(fs.readFileSync(path.join(__dirname, 'lg-service.json'), 'utf8')); } catch (e) { svcCfg = {}; }
  var previous = null;
  if (opt.previous) { try { previous = JSON.parse(fs.readFileSync(opt.previous, 'utf8')); } catch (e1) { previous = null; } }
  var fetcher = new Fetcher({ interval: opt['fetch-interval'], retries: opt['fetch-retries'] });
  var say = function (s) { process.stdout.write('  ' + s + '\n'); };
  var ctx = new Context(name, fetcher, previous, { dataDir: opt.data ? path.resolve(opt.data) : null, serviceDir: __dirname,
                                                   serviceConfig: svcCfg, log: say });
  var t0 = now();
  process.stdout.write('Building pack ' + name + ' (TTL ' + (r.mod.TTL_HOURS || 24) + ' h) ...\n');
  runBuild(r.mod, ctx, function (err, raw, data, problems) {
    if (err) {
      process.stdout.write('FAILED: ' + err.message + '\n');
      (err.problems || []).slice(0, 30).forEach(function (p) { process.stdout.write('  - ' + p + '\n'); });
      return process.exit(1);
    }
    process.stdout.write('OK: ' + countItems(data) + ' items, ' + raw.length + ' bytes, ' + (now() - t0).toFixed(1) + 's, ' + ctx.requests + ' requests\n');
    process.stdout.write(problems.length ? problems.length + ' validation problem(s):\n' + problems.slice(0, 30).map(function (p) { return '  - ' + p; }).join('\n') + '\n' : 'validation: no problems\n');
    if (opt.out) { fs.writeFileSync(opt.out, raw); process.stdout.write('written to ' + opt.out + '\n'); }
    ctx.dropScratch();
    return process.exit(0);
  });
}

module.exports = { Packs: Packs, Fetcher: Fetcher, Context: Context, PackError: PackError, runBuild: runBuild };

if (require.main === module) { cli(process.argv.slice(2)); }
