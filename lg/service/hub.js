/* Party Hub relay for LG webOS TVs: rooms, host, players, views, events, drawings.
 * A port of shell/src/Hub.cs (itself a port of party/server.py), with the same HTTP API, so party.js
 * and the phone page work unchanged. Runs inside the JS service of every LG package.
 * Plain ES5 and Node core modules only: webOS TV runs Node 8.12 (webOS 5/6), 12 (22/23), 16 (24/25),
 * 20 (26) — and 0.12 on webOS 3/4, which this file also supports (no Buffer.from, no timingSafeEqual).
 * Content packs are not built here (see server.js). */
'use strict';
var crypto = require('crypto');
var fs = require('fs');

var VERSION = '1.5.0';
var DEFAULT_LANG = 'ru';
var CODE_ALPHABET = 'ACEHKMPTX2345679';
var CODE_LEN = 4, MAX_ROOMS = 50, MAX_PLAYERS = 30, MAX_NAME = 16, MAX_TITLE = 40, EVENT_LOG = 500;
var MAX_VIEW = 16 * 1024, MAX_VALUE = 2 * 1024, MAX_DRAW_VALUE = 16 * 1024, MAX_DRAWING = 96 * 1024;
var MAX_SKETCH_POINTS = 12000, DEFAULT_SKETCH_POINTS = 6000, MAX_SKETCH_STROKES = 2000;
var TIMER_GRACE_MS = 1000, DRAW_GRACE_MS = 3000;
var ROOM_TTL_MS = 2 * 3600 * 1000;
var EVENT_TYPES = { answer: 1, press: 1, submit: 1, action: 1, draw: 1, aim: 1 };
var MAX_AIM_VALUE = 256;   /* bytes, one crosshair position of an "aim" view (1.4.0) */
/* stories (1.5.0): a finished piece of work the TV keeps for the phones (see party/server.py) */
var MAX_STORY = 24 * 1024, MAX_STORIES = 100, MAX_ROOM_STORIES = 30, STORY_TTL_MS = 90 * 24 * 3600 * 1000;
var STORY_ALPHABET = 'abcdefghkmnpqrstuvwxyz23456789', STORY_ID_RE = /^[a-z0-9]{4,16}$/;
var CYR_FOLD = { '\u0410': 'A', '\u0421': 'C', '\u0415': 'E', '\u041d': 'H', '\u041a': 'K', '\u041c': 'M', '\u0420': 'P', '\u0422': 'T', '\u0425': 'X' };
var PTS_RE = /^(?:[0-9A-F][0-9A-Za-z_-][0-9A-F][0-9A-Za-z_-])*$/;
var COLOR_RE = /^#[0-9a-fA-F]{6}$/;

/* ------------------------------------------------------------------ helpers */
function ApiError(status, code, message) {
  this.status = status; this.code = code; this.message = message;
}
ApiError.prototype = Object.create(Error.prototype);
ApiError.prototype.constructor = ApiError;

function nowMs() { return Date.now(); }
function hex(n) { return crypto.randomBytes(n).toString('hex'); }
function tokenUrl(n) {
  return crypto.randomBytes(n).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}
function randInt(n) { return crypto.randomBytes(1)[0] % n; }   /* 256 % 16 == 0: unbiased for the code alphabet */
function clone(o) { return o === undefined || o === null ? null : JSON.parse(JSON.stringify(o)); }
function jsonBytes(v) { return byteLength(JSON.stringify(v === undefined ? null : v)); }
function byteLength(s) { return Buffer.byteLength(s, 'utf8'); }
function isObj(v) { return v !== null && typeof v === 'object' && !(v instanceof Array); }
function str(v) { return typeof v === 'string' ? v : null; }
function isInt(v) { return typeof v === 'number' && isFinite(v) && Math.floor(v) === v; }
function isNum(v) { return typeof v === 'number' && isFinite(v); }
/* Python's truthiness (the reference hub): empty containers are false */
function truthy(v) {
  if (v === undefined || v === null || v === false) { return false; }
  if (v === true) { return true; }
  if (typeof v === 'number') { return v !== 0; }
  if (typeof v === 'string') { return v.length > 0; }
  if (v instanceof Array) { return v.length > 0; }
  if (typeof v === 'object') { return Object.keys(v).length > 0; }
  return true;
}
function toBuf(s) { return typeof Buffer.from === 'function' && Buffer.from !== Uint8Array.from ? Buffer.from(s, 'utf8') : new Buffer(s, 'utf8'); }
function same(a, b) {   /* constant time for strings of equal length (tokens have a fixed length) */
  if (typeof a !== 'string' || typeof b !== 'string') { return false; }
  var x = toBuf(a), y = toBuf(b);
  if (x.length !== y.length) { return false; }
  var diff = 0;
  for (var i = 0; i < x.length; i++) { diff |= x[i] ^ y[i]; }
  return diff === 0;
}
function cleanLang(v, def) {
  v = String(v === undefined || v === null ? '' : v).replace(/^\s+|\s+$/g, '').toLowerCase();
  return v === 'en' || v === 'ru' ? v : def;
}
function foldCode(raw) {
  var s = String(raw === undefined || raw === null ? '' : raw).replace(/^\s+|\s+$/g, '').toUpperCase(), out = '';
  for (var i = 0; i < s.length; i++) { var ch = s.charAt(i); out += CYR_FOLD[ch] || ch; }
  return out;
}
/* control characters -> spaces, runs of whitespace -> one space, at most `limit` characters */
function cleanText(raw, limit) {
  if (typeof raw !== 'string') { return ''; }
  var s = raw.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').split(/\s+/).filter(function (x) { return x.length > 0; }).join(' ');
  if (s.length > limit) { s = s.substring(0, limit); }
  return s.replace(/^\s+|\s+$/g, '');
}
function cutCid(c) { return c.length > 40 ? c.substring(0, 40) : c; }

/* One open SSE stream. The HTTP layer gives the sink (write one message) and the end (close the response). */
function Conn() { this.closed = false; this.queue = []; this.sink = null; this.end = null; }
Conn.prototype.put = function (m) {
  if (this.closed) { return; }
  if (this.sink) { this.sink(m); } else { this.queue.push(m); }
};
Conn.prototype.attach = function (sink, end) {
  this.sink = sink; this.end = end;
  var q = this.queue; this.queue = [];
  for (var i = 0; i < q.length; i++) { sink(q[i]); }
  if (this.closed && end) { end(); }
};
Conn.prototype.close = function (last) {
  if (this.closed) { return; }
  if (last) { this.put(last); }
  this.closed = true;
  if (this.end) { this.end(); }
};

function Player(id, key, name) {
  this.id = id; this.key = key; this.name = name;
  this.view = null; this.done = null; this.sketch = null; this.seen = false; this.conn = null; this.cids = [];
}
Player.prototype.online = function () { return this.conn !== null; };
Player.prototype.pub = function () {
  return { id: this.id, name: this.name, online: this.online(), view_id: this.view ? str(this.view.id) : null, done: clone(this.done) };
};
Player.prototype.hasCid = function (c) { return this.cids.indexOf(cutCid(c)) >= 0; };
Player.prototype.addCid = function (c) { this.cids.push(cutCid(c)); while (this.cids.length > 30) { this.cids.shift(); } };

function Room(code, token, game, title, lang) {
  this.code = code; this.token = token; this.game = game; this.title = title; this.lang = lang || DEFAULT_LANG;
  this.active = nowMs(); this.players = []; this.host = null; this.seq = 0; this.log = [];
}
Room.prototype.touch = function () { this.active = nowMs(); };
Room.prototype.find = function (id) {
  if (id === null || id === undefined) { return null; }
  for (var i = 0; i < this.players.length; i++) { if (this.players[i].id === id) { return this.players[i]; } }
  return null;
};
Room.prototype.info = function () { return { code: this.code, game: this.game, title: this.title, lang: this.lang }; };
Room.prototype.setLang = function (v) {
  v = cleanLang(v, null);
  if (v === null || v === this.lang) { return false; }
  this.lang = v; return true;
};
Room.prototype.toHost = function (m) { if (this.host) { this.host.put(m); } };
Room.prototype.roster = function () {
  var a = [];
  for (var i = 0; i < this.players.length; i++) { if (this.players[i].seen) { a.push(this.players[i].pub()); } }
  return a;
};

/* ------------------------------------------------------------------ the hub */
/* opts: {statePath, log(s), onHuman(why), onGame(why)} */
function Hub(opts) {
  opts = opts || {};
  this.rooms = {};
  this.boot = hex(4);
  this.started = nowMs();
  this.statePath = opts.statePath || null;
  this.logf = opts.log || function () {};
  this.onHuman = opts.onHuman || function () {};
  this.onGame = opts.onGame || function () {};
  this.dirtyN = 0; this.savedN = 0; this.saving = false;
  this.stories = {};
  this.storiesPath = opts.statePath ? String(opts.statePath).replace(/(\.json)?$/, '.stories.json') : null;
  this.storiesN = 0; this.storiesSavedN = 0; this.storiesSaving = false;
}
Hub.VERSION = VERSION;
Hub.ApiError = ApiError;
Hub.Conn = Conn;
Hub.foldCode = foldCode;

Hub.prototype.dirty = function () { this.dirtyN++; };
Hub.prototype.roomCount = function () { return Object.keys(this.rooms).length; };
Hub.prototype.playerCount = function () {
  var n = 0, self = this;
  Object.keys(this.rooms).forEach(function (c) { n += self.rooms[c].players.length; });
  return n;
};

Hub.prototype.newCode = function () {
  for (var i = 0; i < 10000; i++) {
    var s = '';
    for (var k = 0; k < CODE_LEN; k++) { s += CODE_ALPHABET.charAt(randInt(CODE_ALPHABET.length)); }
    if (!this.rooms[s]) { return s; }
  }
  return null;
};

Hub.prototype.dropRoom = function (r, reason) {
  this.dirty();
  if (this.rooms[r.code] === r) { delete this.rooms[r.code]; }
  for (var i = 0; i < r.players.length; i++) {
    var p = r.players[i];
    if (p.conn) { p.conn.close({ t: 'closed', reason: reason }); p.conn = null; }
  }
  if (r.host) { r.host.close({ t: 'closed', reason: reason }); r.host = null; }
};

Hub.prototype.snapshot = function () {
  var self = this, rooms = [];
  Object.keys(this.rooms).forEach(function (c) {
    var r = self.rooms[c], players = [];
    r.players.forEach(function (p) {
      players.push({ id: p.id, key: p.key, name: p.name, view: clone(p.view), done: clone(p.done), seen: p.seen, sketch: clone(p.sketch) });
    });
    rooms.push({ code: r.code, token: r.token, game: r.game, title: r.title, lang: r.lang,
                 active: Math.floor(r.active / 1000), players: players });
  });
  return { version: 1, rooms: rooms };
};

/* Write the state file if anything changed (async, one write at a time). */
Hub.prototype.saveIfDirty = function () {
  var self = this;
  if (!this.statePath || this.saving || this.dirtyN === this.savedN) { return; }
  var d = this.dirtyN, text = JSON.stringify(this.snapshot()), tmp = this.statePath + '.tmp';
  this.saving = true;
  fs.writeFile(tmp, text, function (err) {
    if (err) { self.saving = false; self.logf('state save: ' + err.message); return; }
    fs.rename(tmp, self.statePath, function (err2) {
      self.saving = false;
      if (err2) { self.logf('state save: ' + err2.message); return; }
      self.savedN = d;
    });
  });
};

Hub.prototype.load = function () {
  this.loadStories();
  if (!this.statePath) { return; }
  var text;
  try { text = fs.readFileSync(this.statePath, 'utf8'); } catch (e) { return; }
  try {
    var snap = JSON.parse(text), cutoff = Math.floor((nowMs() - ROOM_TTL_MS) / 1000), self = this;
    ((snap && snap.rooms) || []).forEach(function (rd) {
      if (!isObj(rd) || !isInt(rd.active) || rd.active < cutoff || !str(rd.code) || !str(rd.token)) { return; }
      var r = new Room(rd.code, rd.token, str(rd.game) || '', str(rd.title) || '', cleanLang(rd.lang, DEFAULT_LANG));
      r.active = rd.active * 1000;
      (rd.players || []).forEach(function (pd) {
        if (!isObj(pd)) { return; }
        var p = new Player(str(pd.id), str(pd.key), str(pd.name) || '');
        p.view = isObj(pd.view) ? clone(pd.view) : null;
        p.done = isObj(pd.done) ? clone(pd.done) : null;
        p.seen = truthy(pd.seen);
        p.sketch = isObj(pd.sketch) ? clone(pd.sketch) : null;
        r.players.push(p);
      });
      self.rooms[r.code] = r;
    });
    this.logf('rooms restored: ' + this.roomCount());
  } catch (e2) { this.logf('state load: ' + e2.message); }
};

/* ------------------------------------------------------------------ stories (1.5.0) */
Hub.prototype.loadStories = function () {
  if (!this.storiesPath) { return; }
  var text, self = this;
  try { text = fs.readFileSync(this.storiesPath, 'utf8'); } catch (e) { return; }
  try {
    var data = JSON.parse(text), cutoff = nowMs() - STORY_TTL_MS;
    ((data && data.stories) || []).forEach(function (st) {
      if (isObj(st) && STORY_ID_RE.test(str(st.id)) && isObj(st.story) && isInt(st.at) && st.at >= cutoff) { self.stories[st.id] = st; }
    });
  } catch (e2) { this.logf('stories load: ' + e2.message); }
};
Hub.prototype.saveStories = function () {
  var self = this;
  if (!this.storiesPath || this.storiesSaving || this.storiesN === this.storiesSavedN) { return; }
  var d = this.storiesN, list = [], tmp = this.storiesPath + '.tmp';
  Object.keys(this.stories).forEach(function (k) { list.push(self.stories[k]); });
  list.sort(function (a, b) { return a.at - b.at; });
  this.storiesSaving = true;
  fs.writeFile(tmp, JSON.stringify({ version: 1, stories: list }), function (err) {
    if (err) { self.storiesSaving = false; self.logf('stories save: ' + err.message); return; }
    fs.rename(tmp, self.storiesPath, function (err2) {
      self.storiesSaving = false;
      if (err2) { self.logf('stories save: ' + err2.message); return; }
      self.storiesSavedN = d;
      if (self.storiesN !== d) { self.saveStories(); }
    });
  });
};
Hub.prototype.storyPost = function (code, data) {
  var story = data.story, self = this;
  if (!isObj(story) || !Object.keys(story).length) { throw new ApiError(400, 'bad_story', 'Нужна история (JSON-объект)'); }
  if (jsonBytes(story) > MAX_STORY) { throw new ApiError(413, 'too_large', 'Слишком длинная история'); }
  var r = this.getRoom(code); needHost(r, str(data.token)); r.touch();
  var cutoff = nowMs() - STORY_TTL_MS, mine = 0, sid = str(data.id);
  Object.keys(this.stories).forEach(function (k) { if (self.stories[k].at < cutoff) { delete self.stories[k]; } });
  var old = sid && Object.prototype.hasOwnProperty.call(this.stories, sid) ? this.stories[sid] : null;
  if (old && old.room === r.code && old.token === r.token) {
    old.story = clone(story); old.at = nowMs();
  } else {
    Object.keys(this.stories).forEach(function (k) { if (self.stories[k].room === r.code && self.stories[k].token === r.token) { mine++; } });
    if (mine >= MAX_ROOM_STORIES) { throw new ApiError(429, 'too_many', 'Слишком много историй из одной комнаты'); }
    var keys = Object.keys(this.stories);
    while (keys.length >= MAX_STORIES) {
      var oldest = keys[0];
      keys.forEach(function (k) { if (self.stories[k].at < self.stories[oldest].at) { oldest = k; } });
      delete this.stories[oldest];
      keys = Object.keys(this.stories);
    }
    for (var i = 0; i < 100; i++) {
      sid = '';
      for (var j = 0; j < 6; j++) { sid += STORY_ALPHABET.charAt(crypto.randomBytes(1)[0] % STORY_ALPHABET.length); }
      if (!Object.prototype.hasOwnProperty.call(this.stories, sid)) { break; }
    }
    this.stories[sid] = { id: sid, room: r.code, token: r.token, at: nowMs(), story: clone(story) };
  }
  this.storiesN++;
  this.saveStories();
  return { ok: true, id: sid, path: '/story/' + sid };
};
Hub.prototype.storyGet = function (sid) {
  var st = STORY_ID_RE.test(str(sid) || '') && Object.prototype.hasOwnProperty.call(this.stories, sid) ? this.stories[sid] : null;
  if (!st || st.at < nowMs() - STORY_TTL_MS) { throw new ApiError(404, 'no_story', 'Такой истории нет (или её срок вышел)'); }
  return { ok: true, id: st.id, at: st.at, story: clone(st.story) };
};

Hub.prototype.expire = function () {
  var cutoff = nowMs() - ROOM_TTL_MS, self = this;
  Object.keys(this.rooms).forEach(function (c) { var r = self.rooms[c]; if (r.active < cutoff) { self.dropRoom(r, 'expired'); } });
};

Hub.prototype.getRoom = function (code) {
  var r = this.rooms[foldCode(code)];
  if (!r) { throw new ApiError(404, 'no_room', 'Комната не найдена'); }
  return r;
};
function needHost(r, token) { if (!same(r.token, token)) { throw new ApiError(403, 'forbidden', 'Неверный ключ ведущего'); } }
function needPlayer(r, pid, key) {
  var p = r.find(str(pid));
  if (!p) { throw new ApiError(410, 'gone', 'Игрока нет в комнате'); }
  if (!same(p.key, str(key))) { throw new ApiError(403, 'forbidden', 'Неверный ключ игрока'); }
  return p;
}
function q(query, k) { return query && Object.prototype.hasOwnProperty.call(query, k) ? query[k] : null; }

/* ------------------------------------------------------------------ API */
Hub.prototype.health = function (extra) {
  var h = { ok: true, name: 'party-hub', version: VERSION, boot: this.boot,
            uptime: Math.floor((nowMs() - this.started) / 1000), rooms: this.roomCount(), players: this.playerCount(),
            packs: [], langs: ['en', 'ru'], now: nowMs(), tv: true, lg: true };
  if (extra) { for (var k in extra) { if (Object.prototype.hasOwnProperty.call(extra, k)) { h[k] = extra[k]; } } }
  return h;
};

Hub.prototype.roomInfo = function (code) {
  var r = this.getRoom(code);
  return { ok: true, room: r.info(), players: r.roster().length, host_online: r.host !== null };
};

Hub.prototype.createRoom = function (data) {
  var game = cleanText(data.game, 32), title = cleanText(data.title, MAX_TITLE), lang = cleanLang(data.lang, DEFAULT_LANG);
  if (title === '') { title = lang === 'en' ? 'Game' : 'Игра'; }
  var self = this;
  if (this.roomCount() >= MAX_ROOMS) {
    var idle = null;
    Object.keys(this.rooms).forEach(function (c) {
      var x = self.rooms[c];
      if (x.host === null && nowMs() - x.active > 10 * 60000 && (!idle || x.active < idle.active)) { idle = x; }
    });
    if (!idle) { throw new ApiError(503, 'busy', 'Слишком много комнат'); }
    this.dropRoom(idle, 'expired');
  }
  var code = this.newCode();
  if (!code) { throw new ApiError(503, 'busy', 'Слишком много комнат'); }
  var r = new Room(code, tokenUrl(18), game, title, lang);
  this.rooms[code] = r;
  this.dirty();
  return { ok: true, code: r.code, token: r.token, room: r.info(), boot: this.boot, now: nowMs() };
};

Hub.prototype.hostCheck = function (code, query) {
  var r = this.getRoom(code); needHost(r, q(query, 'token')); r.touch();
  if (r.setLang(q(query, 'lang'))) { this.dirty(); }
  return { ok: true, room: r.info(), players: r.roster(), boot: this.boot, now: nowMs() };
};

Hub.prototype.sketchGet = function (code, query) {
  var r = this.getRoom(code); needHost(r, q(query, 'token')); r.touch();
  var p = r.find(q(query, 'player') || '');
  if (!p) { throw new ApiError(410, 'gone', 'Игрока нет в комнате'); }
  return { ok: true, player: p.id, sketch: clone(p.sketch), view_id: p.view ? str(p.view.id) : null, done: clone(p.done) };
};

Hub.prototype.join = function (code, data) {
  var r = this.getRoom(code); r.touch();
  var p = r.find(str(data.id)), rejoined;
  if (p && same(p.key, str(data.key))) { rejoined = true; }
  else if (truthy(data.rejoin)) { throw new ApiError(410, 'gone', 'Игрока нет в комнате'); }
  else {
    rejoined = false;
    var name = cleanText(data.name, MAX_NAME);
    if (name === '') { throw new ApiError(400, 'bad_name', 'Введи имя'); }
    if (r.players.length >= MAX_PLAYERS) { throw new ApiError(409, 'full', 'В комнате нет мест'); }
    var taken = {};
    r.players.forEach(function (x) { taken[x.name.toLowerCase()] = 1; });
    var baseName = name, n = 2;
    while (taken[name.toLowerCase()]) {
      var suffix = ' ' + n;
      name = baseName.substring(0, Math.min(baseName.length, MAX_NAME - suffix.length)) + suffix;
      n++;
    }
    p = new Player('p' + hex(4), tokenUrl(18), name);
    r.players.push(p);
    this.dirty();
    this.onHuman('phone: new player');
  }
  return { ok: true, id: p.id, key: p.key, name: p.name, rejoined: rejoined, room: r.info(), now: nowMs() };
};

Hub.prototype.remove = function (r, p, last) {
  var i = r.players.indexOf(p);
  if (i >= 0) { r.players.splice(i, 1); }
  this.dirty();
  if (p.conn) { p.conn.close(last); p.conn = null; }
};

Hub.prototype.leave = function (code, data) {
  var r = this.getRoom(code), p = needPlayer(r, data.id, data.key);
  this.remove(r, p, null);
  if (p.seen) { r.toHost({ t: 'leave', player: p.pub(), gone: true, now: nowMs() }); }
  return { ok: true };
};

Hub.prototype.kick = function (code, data) {
  var r = this.getRoom(code); needHost(r, str(data.token));
  var p = r.find(str(data.player));
  if (!p) { throw new ApiError(410, 'gone', 'Игрока нет в комнате'); }
  this.remove(r, p, { t: 'kicked' });
  return { ok: true };
};

Hub.prototype.closeRoom = function (code, data) {
  var r = this.getRoom(code); needHost(r, str(data.token));
  this.dropRoom(r, 'closed');
  return { ok: true };
};

Hub.prototype.event = function (code, data) {
  var etype = str(data.type);
  if (etype === null || !EVENT_TYPES[etype]) { throw new ApiError(400, 'bad_type', 'Неизвестный тип события'); }
  var value = data.value === undefined ? null : data.value;
  var cap = etype === 'draw' ? MAX_DRAW_VALUE : (etype === 'aim' ? MAX_AIM_VALUE : MAX_VALUE);
  if (jsonBytes(value) > cap) { throw new ApiError(413, 'too_large', 'Слишком длинный ответ'); }
  var viewId = str(data.view_id), cid = str(data.cid);
  if (etype === 'aim') { return this.aim(code, data, value, viewId); }
  var at = nowMs();
  var r = this.getRoom(code), p = needPlayer(r, data.id, data.key);
  r.touch();
  /* a person pressed something on a phone (a network retry of the same action does not count again) */
  if (cid === null || !p.hasCid(cid)) { this.onHuman('phone: ' + etype); }
  var v = p.view || {};
  if (!viewId || str(v.id) !== viewId) { throw new ApiError(409, 'stale', 'Этот экран уже сменился'); }
  var drawing = str(v.type) === 'draw';
  if (etype === 'draw' && !drawing) { throw new ApiError(400, 'bad_type', 'Этот экран не для рисования'); }
  if (cid !== null && p.hasCid(cid)) { return { ok: true, at: at, duplicate: true, done: clone(p.done) }; }
  var repeat = truthy(v.repeat);
  if (p.done && etype === 'draw') { throw new ApiError(409, 'locked', 'Рисунок уже сдан'); }
  if (p.done && !repeat) { return { ok: true, at: clone(p.done.at), duplicate: true, done: clone(p.done) }; }
  if (truthy(v.locked)) { throw new ApiError(409, 'locked', 'Сейчас отвечать нельзя'); }
  var sent = isInt(v.sent) && v.sent !== 0 ? v.sent : at;
  if (isObj(v.timer) && isNum(v.timer.seconds)) {
    var grace = drawing ? DRAW_GRACE_MS : TIMER_GRACE_MS;
    if (at > sent + v.timer.seconds * 1000 + grace) { throw new ApiError(409, 'late', 'Время вышло'); }
  }
  if (etype === 'draw') {
    var sk = sketchOf(p, viewId);
    var rev = applyDraw(sk, value, sketchLimit(v));
    if (cid !== null) { p.addCid(cid); }
    this.dirty();
    r.toHost({ t: 'draw', event: { player: p.id, view_id: viewId, type: 'draw', value: { ops: clone(value.ops), rev: rev },
                                   at: at, ms: Math.max(0, at - sent) } });
    return { ok: true, at: at, rev: rev, done: null };
  }
  var doneValue = clone(value), evValue = clone(value);
  if (drawing && etype === 'submit') {
    var sk2 = sketchOf(p, viewId);
    doneValue = { strokes: sk2.strokes.length, points: sk2.points };
    evValue = { strokes: clone(sk2.strokes), points: sk2.points, rev: sk2.rev, aspect: v.aspect !== undefined && v.aspect !== null ? clone(v.aspect) : 1 };
  }
  var ev = { player: p.id, view_id: viewId, type: etype, value: evValue, at: at, ms: Math.max(0, at - sent) };
  if (!repeat) { p.done = { view_id: viewId, type: etype, value: doneValue, at: at }; }
  if (cid !== null) { p.addCid(cid); }
  r.seq++;
  var msg = { t: 'event', seq: r.seq, event: ev };
  r.log.push(msg);
  while (r.log.length > EVENT_LOG) { r.log.shift(); }
  r.toHost(clone(msg));
  this.dirty();
  return { ok: true, at: at, done: clone(p.done) };
};

/* A crosshair position from an "aim" view (1.4.0): checked and relayed to the host at once as {t: 'aim'}; no seq,
   no log, no replay, no "done", nothing saved. Shots are ordinary "action" events. */
function aimNum(v) { return isNum(v) && Math.abs(v) < 100000; }
Hub.prototype.aim = function (code, data, value, viewId) {
  if (!isObj(value) || !aimNum(value.x) || !aimNum(value.y)) { throw new ApiError(400, 'bad_aim', 'Нужны координаты x и y'); }
  var at = nowMs();
  var r = this.getRoom(code), p = needPlayer(r, data.id, data.key);
  r.touch();
  if (!r.aimHumanAt || at - r.aimHumanAt >= 2000) { r.aimHumanAt = at; this.onHuman('phone: aim'); }   /* at most every 2 s */
  var v = p.view || {};
  if (!viewId || str(v.id) !== viewId) { throw new ApiError(409, 'stale', 'Этот экран уже сменился'); }
  if (str(v.type) !== 'aim') { throw new ApiError(400, 'bad_type', 'Этот экран не для прицеливания'); }
  if (truthy(v.locked)) { throw new ApiError(409, 'locked', 'Сейчас отвечать нельзя'); }
  r.toHost({ t: 'aim', event: { player: p.id, view_id: viewId, type: 'aim', value: clone(value), at: at } });
  return { ok: true, at: at };
};

Hub.prototype.send = function (code, data) {
  var view = data.view === undefined ? null : data.view, patch = data.patch === undefined ? null : data.patch;
  if ((view === null) === (patch === null)) { throw new ApiError(400, 'bad_view', 'Нужно поле view или patch'); }
  var payload = view !== null ? view : patch;
  if (!isObj(payload)) { throw new ApiError(400, 'bad_view', 'view должен быть объектом'); }
  if (!drawingSizeOk(payload)) { throw new ApiError(413, 'too_large', 'Слишком большой экран'); }
  if (view !== null && str(payload.type) === null) { throw new ApiError(400, 'bad_view', 'У view должно быть поле type'); }
  var to = data.to === undefined ? null : data.to;
  var at = nowMs();
  var r = this.getRoom(code); needHost(r, str(data.token)); r.touch();
  var targets;
  if (to === null || to === 'all') { targets = r.players.slice(0); }
  else {
    var ids = to instanceof Array ? to.map(str) : [str(to)];
    targets = [];
    ids.forEach(function (i) { if (i !== null) { var x = r.find(i); if (x) { targets.push(x); } } });
  }
  var viewId = null, newScreen = false;
  if (view !== null) {
    viewId = str(payload.id);
    if (!viewId) { viewId = 'v' + hex(4); }
  }
  targets.forEach(function (p) {
    var nv;
    if (view !== null) {
      nv = clone(payload);
      nv.id = viewId; nv.sent = at;
      if (!p.view || str(p.view.id) !== viewId) { p.done = null; newScreen = true; }
      else { nv.sent = p.view.sent !== undefined && p.view.sent !== null ? p.view.sent : at; }
      p.view = nv;
    } else {
      if (!p.view) { return; }
      nv = clone(p.view);
      Object.keys(payload).forEach(function (k) {
        if (k === 'id' || k === 'sent') { return; }
        if (payload[k] === null) { delete nv[k]; } else { nv[k] = clone(payload[k]); }
      });
      p.view = nv;
    }
    if (p.conn) { p.conn.put({ t: 'view', view: clone(p.view), done: clone(p.done), now: at }); }
  });
  this.dirty();
  if (newScreen) { this.onGame('new screen on the phones'); }
  return { ok: true, at: at, view_id: viewId, delivered: targets.map(function (p) { return p.id; }) };
};

/* ------------------------------------------------------------------ streams */
Hub.prototype.hostStream = function (code, query, conn) {
  var r = this.getRoom(code); needHost(r, q(query, 'token')); r.touch();
  if (r.setLang(q(query, 'lang'))) { this.dirty(); }
  if (r.host) { r.host.close({ t: 'replaced' }); }
  r.host = conn;
  conn.put({ t: 'hello', room: r.info(), boot: this.boot, seq: r.seq, players: r.roster(), now: nowMs() });
  var since = q(query, 'since');
  if (since !== null && /^-?\d+$/.test(String(since))) {
    var fresh = q(query, 'boot') !== this.boot, n = parseInt(since, 10);
    r.log.forEach(function (m) { if (fresh || m.seq > n) { conn.put(clone(m)); } });
  }
  /* + the room: a TV that came back in another language */
  r.players.forEach(function (p) { if (p.conn) { p.conn.put({ t: 'host', online: true, room: r.info() }); } });
  return r;
};
Hub.prototype.hostGone = function (r, conn) {
  if (r.host !== conn) { return; }
  r.host = null;
  r.players.forEach(function (p) { if (p.conn) { p.conn.put({ t: 'host', online: false }); } });
};

Hub.prototype.playerStream = function (code, query, conn) {
  var r = this.getRoom(code), p = needPlayer(r, q(query, 'id'), q(query, 'key'));
  r.touch();
  var wasOnline = p.conn !== null;
  if (wasOnline) { p.conn.close({ t: 'replaced' }); }
  p.conn = conn;
  var hello = { t: 'hello', player: { id: p.id, name: p.name }, room: r.info(), view: clone(p.view), done: clone(p.done),
                host_online: r.host !== null, boot: this.boot, now: nowMs() };
  if (p.view && str(p.view.type) === 'draw' && p.sketch && str(p.sketch.view_id) === str(p.view.id)) { hello.sketch = clone(p.sketch); }
  conn.put(hello);
  if (!p.seen) { p.seen = true; this.dirty(); r.toHost({ t: 'join', player: p.pub(), now: nowMs() }); }
  else if (!wasOnline) { r.toHost({ t: 'rejoin', player: p.pub(), now: nowMs() }); }
  return { room: r, player: p };
};
Hub.prototype.playerGone = function (r, p, conn) {
  if (p.conn !== conn) { return; }
  p.conn = null;
  if (r.players.indexOf(p) >= 0 && this.rooms[r.code] === r) { r.toHost({ t: 'leave', player: p.pub(), now: nowMs() }); }
};

/* ------------------------------------------------------------------ drawings */
function sketchOf(p, viewId) {
  if (!p.sketch || str(p.sketch.view_id) !== viewId) { p.sketch = { view_id: viewId, strokes: [], rev: 0, points: 0 }; }
  return p.sketch;
}
function sketchLimit(view) {
  var n = isInt(view.max_points) && view.max_points !== 0 ? view.max_points : DEFAULT_SKETCH_POINTS;
  return Math.max(100, Math.min(MAX_SKETCH_POINTS, n));
}
function goodId(v) { return isInt(v) && v >= 0 && v < 10000000; }
function goodPts(v) { return typeof v === 'string' && v.length % 4 === 0 && PTS_RE.test(v); }

function applyDraw(sk, value, limit) {
  var bad = new ApiError(400, 'bad_draw', 'Неверные данные рисунка');
  var ops = isObj(value) && value.ops instanceof Array ? value.ops : null;
  if (!ops || ops.length === 0 || ops.length > 400) { throw bad; }
  var strokes = sk.strokes, ids = {}, i, op, kind;
  strokes.forEach(function (st) { ids[st.id] = String(st.p || '').length / 4; });
  var points = isInt(sk.points) ? sk.points : 0, count = strokes.length;
  for (i = 0; i < ops.length; i++) {
    op = ops[i] instanceof Array ? ops[i] : null;
    kind = op && op.length > 0 ? str(op[0]) : null;
    if (kind === 'n' && op.length === 5) {
      if (!goodId(op[1]) || Object.prototype.hasOwnProperty.call(ids, op[1]) || !goodPts(op[4])) { throw bad; }
      var c = str(op[2]);
      if (!(c === 'E' || (c !== null && COLOR_RE.test(c)))) { throw bad; }
      if (!isInt(op[3]) || op[3] < 1 || op[3] > 250) { throw bad; }
      ids[op[1]] = op[4].length / 4; points += op[4].length / 4; count++;
    } else if (kind === 'a' && op.length === 3) {
      if (!goodId(op[1]) || !Object.prototype.hasOwnProperty.call(ids, op[1]) || !goodPts(op[2])) { throw bad; }
      points += op[2].length / 4;
    } else if (kind === 'u' && op.length === 2) {
      if (!goodId(op[1])) { throw bad; }
      if (Object.prototype.hasOwnProperty.call(ids, op[1])) { points -= ids[op[1]]; delete ids[op[1]]; count--; }
    } else if (kind === 'x' && op.length === 1) { ids = {}; points = 0; count = 0; }
    else { throw bad; }
    if (points > limit || count > MAX_SKETCH_STROKES) { throw new ApiError(413, 'too_large', 'Холст заполнен'); }
  }
  for (i = 0; i < ops.length; i++) {
    op = ops[i]; kind = op[0];
    var j;
    if (kind === 'n') { strokes.push({ id: op[1], c: op[2], w: op[3], p: op[4] }); }
    else if (kind === 'a') {
      for (j = strokes.length - 1; j >= 0; j--) { if (strokes[j].id === op[1]) { strokes[j].p = String(strokes[j].p) + op[2]; break; } }
    } else if (kind === 'u') {
      for (j = strokes.length - 1; j >= 0; j--) { if (strokes[j].id === op[1]) { strokes.splice(j, 1); } }
    } else { strokes.length = 0; }
  }
  sk.points = points;
  sk.rev = (isInt(sk.rev) ? sk.rev : 0) + 1;
  return sk.rev;
}

function drawingSizeOk(payload) {
  var rest = {};
  Object.keys(payload).forEach(function (k) { if (k !== 'drawing') { rest[k] = payload[k]; } });
  if (jsonBytes(rest) > MAX_VIEW) { return false; }
  var d = payload.drawing;
  return d === undefined || d === null || jsonBytes(d) <= MAX_DRAWING;
}

module.exports = Hub;
