// One Durable Object per room (named by its 4-character code).
//
// It speaks exactly the HTTP protocol of party/server.py (see party/README.md §5),
// and in addition accepts a WebSocket on the two stream URLs:
//   GET /api/rooms/CODE/host/stream?token=…[&since=N&boot=B]   (Upgrade: websocket)
//   GET /api/rooms/CODE/stream?id=…&key=…                     (Upgrade: websocket)
// Down the socket go the same JSON messages the SSE stream carries ("data:" lines).
// Up the socket a client may send
//   "ping"                                   -> "pong" (auto-response: does not wake the object)
//   {"rpc": n, "a": "event"|"send"|"kick", "b": {...the POST body...}}
//                                            -> {"t":"rpc","rpc":n,"st":<http status>,"b":{...}}
// so that answers and drawing strokes cost 1/20 of a request each (see NOTES.md).
//
// WebSockets use the Hibernation API: between messages the object can be evicted
// from memory and is not billed. All state therefore lives in SQLite storage
// (KV API) and is reloaded by the constructor.

import { DurableObject } from "cloudflare:workers";
import {
  ApiError, CORS, EVENT_TYPES, L, STORY, VERSION, byteLen, cleanText, fail, hex, json, same, storyId, take, tokenUrlsafe,
} from "./common.js";
import { applyDraw, drawingSizeOk, sketchLimit, sketchOf } from "./draw.js";

const enc = new TextEncoder();
const SSE_HEADERS = Object.assign({}, CORS, {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  "X-Accel-Buffering": "no",
});
const RPC_ACTIONS = { event: true, send: true, kick: true };

function num(v, dflt) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n > 0 ? n : dflt;
}

export class PartyRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx;
    this.env = env;
    this.maxPlayers = num(env.MAX_PLAYERS, 24);
    this.idleMs = num(env.ROOM_IDLE_SECONDS, 7200) * 1000;
    this.hardMs = num(env.ROOM_HARD_SECONDS, 43200) * 1000;
    this.testHooks = env.TEST_HOOKS === "1";
    this.room = null;            // {code, token, game, title, created, active, seq, boot, j}
    this.players = new Map();    // id -> player (insertion order = join order after sort by j)
    this.log = [];               // [{t:"event", seq, event}]
    this.sse = new Set();        // open SSE responses (in memory; they prevent hibernation)
    this.sseTimer = null;
    this.flushTimer = null;
    this.flushAt = 0;
    this.dirty = { room: false, log: false, players: new Set(), gone: new Set() };
    this.savedActive = 0;
    this.clockOffset = 0;
    this.roomBucket = {};
    this.joinBucket = {};
    this.sockBuckets = new WeakMap();
    // "ping" -> "pong" is answered by the runtime without waking the object
    try {
      ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    } catch (e) { /* older runtime: pings then reach webSocketMessage */ }
    ctx.blockConcurrencyWhile(() => this.load());
  }

  now() {
    return Date.now() + this.clockOffset;
  }

  // ------------------------------------------------------------ persistence

  async load() {
    const got = await this.ctx.storage.get(["room", "log", "test:clock"]);
    this.room = got.get("room") || null;
    this.log = got.get("log") || [];
    if (this.testHooks) this.clockOffset = got.get("test:clock") || 0;
    this.players = new Map();
    if (this.room) {
      const rows = await this.ctx.storage.list({ prefix: "p:" });
      const list = Array.from(rows.values()).sort((a, b) => (a.j || 0) - (b.j || 0));
      for (const p of list) this.players.set(p.id, p);
      this.savedActive = this.room.active;
    }
  }

  markRoom() { this.dirty.room = true; this.schedule(L.FLUSH_MS); }
  markLog() { this.dirty.log = true; this.dirty.room = true; this.schedule(L.FLUSH_MS); }
  markPlayer(p, sketchOnly) {
    this.dirty.players.add(p.id);
    this.schedule(sketchOnly ? L.SKETCH_FLUSH_MS : L.FLUSH_MS);
  }
  markGone(id) {
    this.dirty.players.delete(id);
    this.dirty.gone.add(id);
    this.schedule(L.FLUSH_MS);
  }

  schedule(ms) {
    const at = Date.now() + ms;
    if (this.flushTimer && this.flushAt <= at) return;
    clearTimeout(this.flushTimer);
    this.flushAt = at;
    this.flushTimer = setTimeout(() => { this.flushTimer = null; this.flush(); }, ms);
  }

  // Write what changed. Called by the timer, or at once for things that must not be lost.
  flush() {
    clearTimeout(this.flushTimer);
    this.flushTimer = null;
    if (!this.room) return;
    const d = this.dirty;
    const entries = {};
    let n = 0;
    if (d.room) { entries.room = this.room; this.savedActive = this.room.active; n++; }
    if (d.log) { entries.log = this.log; n++; }
    for (const id of d.players) {
      const p = this.players.get(id);
      if (p) { entries["p:" + id] = p; n++; }
    }
    const gone = Array.from(d.gone).map((id) => "p:" + id);
    this.dirty = { room: false, log: false, players: new Set(), gone: new Set() };
    const keys = Object.keys(entries);
    for (let i = 0; i < keys.length; i += 100) {
      const chunk = {};
      for (const k of keys.slice(i, i + 100)) chunk[k] = entries[k];
      this.ctx.storage.put(chunk);
    }
    if (gone.length) this.ctx.storage.delete(gone);
  }

  touch() {
    const t = this.now();
    this.room.active = t;
    if (t - this.savedActive > L.ACTIVE_SAVE_MS) this.markRoom();
  }

  // ---------------------------------------------------------------- expiry

  deadline() {
    return Math.min(this.room.active + this.idleMs, this.room.created + this.hardMs);
  }

  expired() {
    return !!this.room && this.now() >= this.deadline();
  }

  async alarm() {
    if (!this.room) { await this.ctx.storage.deleteAll(); return; }
    if (this.expired()) return this.dropRoom("expired");
    this.flush();
    await this.ctx.storage.setAlarm(this.deadline() - this.clockOffset + 1000);
  }

  async dropRoom(reason) {
    const msg = { t: "closed", reason };
    for (const p of this.players.values()) for (const c of this.playerConns(p.id)) this.closeConn(c, msg);
    for (const c of this.hostConns()) this.closeConn(c, msg);
    clearTimeout(this.flushTimer);
    this.flushTimer = null;
    this.room = null;
    this.players = new Map();
    this.log = [];
    this.dirty = { room: false, log: false, players: new Set(), gone: new Set() };
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  // ----------------------------------------------------------- connections
  // A connection is either a hibernatable WebSocket (tags "host" / "p:<id>",
  // attachment {role, pid, since, dead}) or an SSE response kept in this.sse.

  wsAlive(ws) {
    const a = ws.deserializeAttachment();
    return !!a && !a.dead && ws.readyState === 1;
  }

  hostConns() {
    const out = this.ctx.getWebSockets("host").filter((ws) => this.wsAlive(ws)).map((ws) => ({ ws }));
    for (const c of this.sse) if (c.role === "host" && !c.dead) out.push({ sse: c });
    return out;
  }

  playerConns(pid) {
    const out = this.ctx.getWebSockets("p:" + pid).filter((ws) => this.wsAlive(ws)).map((ws) => ({ ws }));
    for (const c of this.sse) if (c.role === "player" && c.pid === pid && !c.dead) out.push({ sse: c });
    return out;
  }

  online(pid) { return this.playerConns(pid).length > 0; }
  hostOnline() { return this.hostConns().length > 0; }

  sendConn(c, msg) {
    if (c.ws) {
      try { c.ws.send(JSON.stringify(msg)); } catch (e) { /* closing */ }
    } else {
      let line = "data: " + JSON.stringify(msg) + "\n\n";
      if (msg.t === "event") line = "id: " + msg.seq + "\n" + line;
      this.sseWrite(c.sse, line);
    }
  }

  closeConn(c, last) {
    if (last) this.sendConn(c, last);
    if (c.ws) {
      const a = c.ws.deserializeAttachment() || {};
      a.dead = true;
      try { c.ws.serializeAttachment(a); } catch (e) {}
      try { c.ws.close(1000, last && last.t ? String(last.t) : "bye"); } catch (e) {}
    } else {
      const s = c.sse;
      s.dead = true;
      this.sse.delete(s);
      try { s.writer.close().catch(() => {}); } catch (e) {}
    }
  }

  toHost(msg) { for (const c of this.hostConns()) this.sendConn(c, msg); }
  toPlayer(pid, msg) { for (const c of this.playerConns(pid)) this.sendConn(c, msg); }

  // A connection went away (socket closed, SSE cancelled, or found dead).
  connGone(role, pid) {
    if (!this.room) return;
    if (role === "host") {
      if (!this.hostOnline()) for (const p of this.players.values()) this.toPlayer(p.id, { t: "host", online: false });
    } else {
      const p = this.players.get(pid);
      if (p && !this.online(pid)) this.toHost({ t: "leave", player: this.pub(p), now: this.now() });
    }
  }

  // Phones that lost the network without closing the socket stop sending "ping";
  // the runtime records when it last answered one. Checked on any activity.
  reapDead() {
    const t = Date.now();
    for (const ws of this.ctx.getWebSockets()) {
      const a = ws.deserializeAttachment();
      if (!a || a.dead) continue;
      let last = a.since || 0;
      try {
        const ts = this.ctx.getWebSocketAutoResponseTimestamp(ws);
        if (ts) last = Math.max(last, ts.getTime());
        else continue;        // a client that never pings is left to TCP
      } catch (e) { continue; }
      if (t - last > L.WS_DEAD_MS) {
        this.closeConn({ ws });
        this.connGone(a.role, a.pid);
      }
    }
  }

  // ------------------------------------------------------------------- SSE

  sseOpen(role, pid, first) {
    const ts = new TransformStream();
    const writer = ts.writable.getWriter();
    const conn = { role, pid, writer, last: Date.now(), dead: false };
    this.sse.add(conn);
    writer.closed.catch(() => this.sseGone(conn));
    // 2 KB of padding defeats buffering in old browser engines (as the LAN hub does)
    this.sseWrite(conn, ": " + " ".repeat(2048) + "\nretry: 2000\n\n");
    for (const m of first) this.sendConn({ sse: conn }, m);
    if (!this.sseTimer) this.sseTimer = setInterval(() => this.sseTick(), L.SSE_TICK_MS);
    return new Response(ts.readable, { status: 200, headers: SSE_HEADERS });
  }

  sseWrite(conn, text) {
    if (conn.dead) return;
    conn.last = Date.now();
    conn.writer.write(enc.encode(text)).catch(() => this.sseGone(conn));
  }

  sseGone(conn) {
    if (conn.dead) return;
    conn.dead = true;
    this.sse.delete(conn);
    try { conn.writer.abort().catch(() => {}); } catch (e) {}
    this.connGone(conn.role, conn.pid);
  }

  sseTick() {
    if (!this.sse.size) { clearInterval(this.sseTimer); this.sseTimer = null; return; }
    const t = Date.now();
    for (const c of Array.from(this.sse)) {
      if (t - c.last >= L.PING_EVERY_MS) {
        this.sseWrite(c, ": keep-alive\ndata: " + JSON.stringify({ t: "ping", now: this.now() }) + "\n\n");
      } else {
        const said = c.last;
        this.sseWrite(c, ":\n\n");     // tiny heartbeat: a write to a vanished client fails fast
        c.last = said;                 // ... and does not count as "something was said"
      }
    }
  }

  // ---------------------------------------------------------------- helpers

  info() {
    return { code: this.room.code, game: this.room.game, title: this.room.title };
  }

  pub(p) {
    return {
      id: p.id, name: p.name, online: this.online(p.id),
      view_id: p.view ? p.view.id || null : null, done: p.done || null,
    };
  }

  roster() {
    const out = [];
    for (const p of this.players.values()) if (p.seen) out.push(this.pub(p));
    return out;
  }

  needRoom() {
    if (!this.room) throw new ApiError(404, "no_room", "Комната не найдена");
  }

  needHost(token) {
    if (!same(this.room.token, token)) throw new ApiError(403, "forbidden", "Неверный ключ ведущего");
  }

  needPlayer(pid, key) {
    const p = typeof pid === "string" ? this.players.get(pid) : null;
    if (!p) throw new ApiError(410, "gone", "Игрока нет в комнате");
    if (!same(p.key, key)) throw new ApiError(403, "forbidden", "Неверный ключ игрока");
    return p;
  }

  limitRoom(cost) {
    if (!take(this.roomBucket, Date.now(), L.ROOM_RATE, L.ROOM_BURST, cost || 1)) {
      throw new ApiError(503, "slow_down", "Слишком много запросов — подожди секунду");
    }
  }

  // ------------------------------------------------------------- HTTP entry

  async fetch(request) {
    const url = new URL(request.url);
    const parts = url.pathname.split("/").filter(Boolean);
    const q = Object.fromEntries(url.searchParams);
    try {
      if (this.room && this.expired()) await this.dropRoom("expired");
      if (parts[0] === "__init") return this.init(await this.body(request));
      if (parts[0] === "__story") return await this.storyHere(parts[1], request);
      if (parts[0] !== "api" || parts[1] !== "rooms" || parts.length < 3) {
        throw new ApiError(404, "not_found", "Нет такого адреса");
      }
      const action = parts.slice(3).join("/");
      if (this.testHooks && action.startsWith("__test/")) return this.testHook(action.slice(7), request);
      this.needRoom();
      this.limitRoom();
      this.reapDead();
      if (request.method === "GET") {
        if (action === "") return this.roomInfo();
        if (action === "host") return this.hostCheck(q);
        if (action === "host/stream") return this.hostStream(q, request);
        if (action === "stream") return this.playerStream(q, request);
        if (action === "sketch") return this.sketchGet(q);
      } else if (request.method === "POST") {
        const data = await this.body(request, action === "send" ? L.MAX_SEND_BODY : L.MAX_BODY);
        const fn = {
          join: this.join, event: this.event, leave: this.leave,
          send: this.send, kick: this.kick, close: this.closeRoom, story: this.storyPost,
        }[action];
        if (fn) return json(200, await fn.call(this, data));
      }
      throw new ApiError(404, "not_found", "Нет такого адреса");
    } catch (e) {
      if (e instanceof ApiError) return fail(e.status, e.code, e.message, e.extra);
      throw e;
    }
  }

  async body(request, limit) {
    limit = limit || L.MAX_BODY;
    const len = parseInt(request.headers.get("Content-Length") || "0", 10);
    if (len > limit) throw new ApiError(413, "too_large", "Слишком большое сообщение");
    const text = await request.text();
    if (text.length > limit / 3 && enc.encode(text).length > limit) {
      throw new ApiError(413, "too_large", "Слишком большое сообщение");
    }
    return this.parse(text);
  }

  parse(text) {
    if (!text) return {};
    let data;
    try { data = JSON.parse(text); } catch (e) { throw new ApiError(400, "bad_json", "Некорректный JSON"); }
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new ApiError(400, "bad_json", "Ожидался JSON-объект");
    return data;
  }

  // -------------------------------------------------------------- endpoints

  async init(data) {
    if (this.room) throw new ApiError(409, "taken", "Код занят");
    const t = this.now();
    this.room = {
      code: String(data.code || ""), token: tokenUrlsafe(18),
      game: cleanText(data.game, 32), title: cleanText(data.title, L.MAX_TITLE) || "Игра",
      created: t, active: t, seq: 0, boot: hex(4), j: 0,
    };
    this.players = new Map();
    this.log = [];
    this.savedActive = t;
    await this.ctx.storage.put("room", this.room);
    await this.ctx.storage.setAlarm(this.deadline() - this.clockOffset + 1000);
    return json(200, {
      ok: true, code: this.room.code, token: this.room.token, room: this.info(),
      boot: this.room.boot, now: t,
    });
  }

  roomInfo() {
    return json(200, { ok: true, room: this.info(), players: this.roster().length, host_online: this.hostOnline() });
  }

  hostCheck(q) {
    this.needHost(q.token);
    this.touch();
    return json(200, { ok: true, room: this.info(), players: this.roster(), boot: this.room.boot, now: this.now() });
  }

  sketchGet(q) {
    this.needHost(q.token);
    this.touch();
    const p = this.players.get(q.player || "");
    if (!p) throw new ApiError(410, "gone", "Игрока нет в комнате");
    return json(200, {
      ok: true, player: p.id, sketch: p.sketch || null,
      view_id: p.view ? p.view.id || null : null, done: p.done || null,
    });
  }

  join(data) {
    this.touch();
    const pid = data.id, key = data.key;
    let p = typeof pid === "string" ? this.players.get(pid) : null;
    let rejoined;
    if (p && same(p.key, key)) {
      rejoined = true;
    } else if (data.rejoin) {
      throw new ApiError(410, "gone", "Игрока нет в комнате");
    } else {
      rejoined = false;
      let name = cleanText(data.name, L.MAX_NAME);
      if (!name) throw new ApiError(400, "bad_name", "Введи имя");
      if (this.players.size >= this.maxPlayers) throw new ApiError(409, "full", "В комнате нет мест");
      if (!take(this.joinBucket, Date.now(), L.JOIN_RATE, L.JOIN_BURST)) {
        throw new ApiError(429, "too_many", "Слишком много входов подряд — подожди минуту");
      }
      const taken = new Set(Array.from(this.players.values(), (x) => x.name.toLowerCase()));
      const base = name;
      let n = 2;
      while (taken.has(name.toLowerCase())) {
        const suffix = " " + n;
        name = Array.from(base).slice(0, L.MAX_NAME - suffix.length).join("") + suffix;
        n++;
      }
      this.room.j = (this.room.j || 0) + 1;
      p = {
        id: "p" + hex(4), key: tokenUrlsafe(18), name, view: null, done: null,
        seen: false, cids: [], sketch: null, j: this.room.j,
      };
      this.players.set(p.id, p);
      this.markRoom();
      this.markPlayer(p);
      this.flush();             // a new player's key must not be lost
    }
    return { ok: true, id: p.id, key: p.key, name: p.name, rejoined, room: this.info(), now: this.now() };
  }

  leave(data) {
    const p = this.needPlayer(data.id, data.key);
    this.removePlayer(p, null);
    if (p.seen) this.toHost({ t: "leave", player: Object.assign(this.pub(p), { online: false }), gone: true, now: this.now() });
    return { ok: true };
  }

  removePlayer(p, last) {
    const conns = this.playerConns(p.id);
    this.players.delete(p.id);
    for (const c of conns) this.closeConn(c, last);
    this.markGone(p.id);
    this.flush();
  }

  event(data) {
    const etype = data.type;
    if (!EVENT_TYPES.includes(etype)) throw new ApiError(400, "bad_type", "Неизвестный тип события");
    const value = data.value === undefined ? null : data.value;
    const cap = etype === "draw" ? L.MAX_DRAW_VALUE : etype === "aim" ? L.MAX_AIM_VALUE : L.MAX_VALUE;
    if (byteLen(value) > cap) throw new ApiError(413, "too_large", "Слишком длинный ответ");
    const viewId = data.view_id;
    const cid = data.cid;
    if (etype === "aim") return this.aim(data, value, viewId);
    const at = this.now();
    const p = this.needPlayer(data.id, data.key);
    this.touch();
    const v = p.view || {};
    if (!viewId || v.id !== viewId) throw new ApiError(409, "stale", "Этот экран уже сменился");
    const drawing = v.type === "draw";
    if (etype === "draw" && !drawing) throw new ApiError(400, "bad_type", "Этот экран не для рисования");
    if (typeof cid === "string" && p.cids.includes(cid.slice(0, 40))) {
      return { ok: true, at, duplicate: true, done: p.done || null };
    }
    const repeat = !!v.repeat;
    if (p.done && etype === "draw") throw new ApiError(409, "locked", "Рисунок уже сдан");
    if (p.done && !repeat) return { ok: true, at: p.done.at, duplicate: true, done: p.done };
    if (v.locked) throw new ApiError(409, "locked", "Сейчас отвечать нельзя");
    const sent = v.sent || at;
    const timer = v.timer;
    if (timer && typeof timer === "object" && typeof timer.seconds === "number") {
      const grace = drawing ? L.DRAW_GRACE_MS : L.TIMER_GRACE_MS;
      if (at > sent + timer.seconds * 1000 + grace) throw new ApiError(409, "late", "Время вышло");
    }
    const rememberCid = () => {
      if (typeof cid === "string") {
        p.cids.push(cid.slice(0, 40));
        if (p.cids.length > 30) p.cids.splice(0, p.cids.length - 30);
      }
    };
    if (etype === "draw") {
      // live strokes: applied to the stored drawing and relayed at once; not logged
      const sk = sketchOf(p, viewId);
      const rev = applyDraw(sk, value, sketchLimit(v));
      rememberCid();
      this.toHost({ t: "draw", event: {
        player: p.id, view_id: viewId, type: "draw",
        value: { ops: value.ops, rev }, at, ms: Math.max(0, at - sent),
      } });
      this.markPlayer(p, true);
      return { ok: true, at, rev, done: null };
    }
    let doneValue = value, evValue = value;
    if (drawing && etype === "submit") {
      const sk = sketchOf(p, viewId);
      doneValue = { strokes: sk.strokes.length, points: sk.points };
      evValue = {
        strokes: sk.strokes.map((st) => Object.assign({}, st)), points: sk.points,
        rev: sk.rev, aspect: v.aspect === undefined ? 1 : v.aspect,
      };
    }
    const ev = { player: p.id, view_id: viewId, type: etype, value: evValue, at, ms: Math.max(0, at - sent) };
    if (!repeat) p.done = { view_id: viewId, type: etype, value: doneValue, at };
    rememberCid();
    this.room.seq += 1;
    const msg = { t: "event", seq: this.room.seq, event: ev };
    this.log.push(msg);
    this.trimLog();
    this.toHost(msg);
    this.markLog();
    this.markPlayer(p);
    return { ok: true, at, done: p.done || null };
  }

  // A crosshair position from an "aim" view (LAN hub 1.4.0): checked and relayed to the host at once as
  // {t: "aim"}; no seq, no log, no replay, no "done", nothing written. Shots are ordinary "action" events.
  aim(data, value, viewId) {
    const num = (n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) < 100000;
    if (!value || typeof value !== "object" || Array.isArray(value) || !num(value.x) || !num(value.y)) {
      throw new ApiError(400, "bad_aim", "Нужны координаты x и y");
    }
    const at = this.now();
    const p = this.needPlayer(data.id, data.key);
    this.touch();
    const v = p.view || {};
    if (!viewId || v.id !== viewId) throw new ApiError(409, "stale", "Этот экран уже сменился");
    if (v.type !== "aim") throw new ApiError(400, "bad_type", "Этот экран не для прицеливания");
    if (v.locked) throw new ApiError(409, "locked", "Сейчас отвечать нельзя");
    this.toHost({ t: "aim", event: { player: p.id, view_id: viewId, type: "aim", value, at } });
    return { ok: true, at };
  }

  trimLog() {
    if (this.log.length > L.EVENT_LOG) this.log.splice(0, this.log.length - L.EVENT_LOG);
    let bytes = byteLen(this.log);
    while (this.log.length > 1 && bytes > L.EVENT_LOG_BYTES) {
      bytes -= byteLen(this.log[0]);
      this.log.shift();
    }
  }

  send(data) {
    const view = data.view, patch = data.patch;
    const hasView = view !== undefined && view !== null, hasPatch = patch !== undefined && patch !== null;
    if (hasView === hasPatch) throw new ApiError(400, "bad_view", "Нужно поле view или patch");
    const payload = hasView ? view : patch;
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new ApiError(400, "bad_view", "view должен быть объектом");
    if (!drawingSizeOk(payload)) throw new ApiError(413, "too_large", "Слишком большой экран");
    if (hasView && typeof view.type !== "string") throw new ApiError(400, "bad_view", "У view должно быть поле type");
    const to = data.to === undefined ? "all" : data.to;
    const at = this.now();
    this.needHost(data.token);
    this.touch();
    let targets;
    if (to === "all") targets = Array.from(this.players.values());
    else {
      const ids = Array.isArray(to) ? to : [to];
      targets = ids.filter((i) => typeof i === "string" && this.players.has(i)).map((i) => this.players.get(i));
    }
    let viewId = null;
    if (hasView) {
      viewId = view.id;
      if (typeof viewId !== "string" || !viewId) viewId = "v" + hex(4);
    }
    for (const p of targets) {
      if (hasView) {
        const nv = Object.assign({}, view, { id: viewId, sent: at });
        if (!p.view || p.view.id !== viewId) p.done = null;      // a new screen: may act again
        else nv.sent = p.view.sent || at;                        // same id = update in place
        p.view = nv;
      } else {
        if (!p.view) continue;
        const nv = Object.assign({}, p.view);
        for (const k of Object.keys(patch)) {
          if (k === "id" || k === "sent") continue;
          if (patch[k] === null) delete nv[k];
          else nv[k] = patch[k];
        }
        p.view = nv;
      }
      this.toPlayer(p.id, { t: "view", view: p.view, done: p.done || null, now: at });
      this.markPlayer(p);
    }
    return { ok: true, at, view_id: viewId, delivered: targets.map((p) => p.id) };
  }

  kick(data) {
    this.needHost(data.token);
    const p = typeof data.player === "string" ? this.players.get(data.player) : null;
    if (!p) throw new ApiError(410, "gone", "Игрока нет в комнате");
    this.removePlayer(p, { t: "kicked" });
    return { ok: true };
  }

  // ------------------------------------------------------ stories (1.5.0)
  // In the room's object: POST /api/rooms/CODE/story {token, story, id?} -> {ok, id, path}. The story itself goes to
  // the object "story:<id>", which answers /__story/put and /__story/get and deletes itself with its alarm.

  async storyPost(data) {
    this.needHost(data.token);
    const story = data.story;
    if (!story || typeof story !== "object" || Array.isArray(story) || !Object.keys(story).length) {
      throw new ApiError(400, "bad_story", "Нужна история (JSON-объект)");
    }
    if (byteLen(story) > STORY.MAX) throw new ApiError(413, "too_large", "Слишком длинная история");
    this.touch();
    const mine = this.room.stories || [];
    let id = typeof data.id === "string" && mine.indexOf(data.id) >= 0 ? data.id : null;
    if (!id && mine.length >= STORY.ROOM_MAX) throw new ApiError(429, "too_many", "Слишком много историй из одной комнаты");
    for (let i = 0; i < 8; i++) {
      const sid = id || storyId();
      const stub = this.env.ROOMS.get(this.env.ROOMS.idFromName("story:" + sid));
      const r = await stub.fetch("https://story/__story/put", {
        method: "POST", body: JSON.stringify({ id: sid, story, replace: !!id }),
      });
      if (r.status === 200) {
        if (!id) { mine.push(sid); this.room.stories = mine; await this.ctx.storage.put("room", this.room); }
        return { ok: true, id: sid, path: "/story/" + sid };
      }
      if (id || r.status !== 409) throw new ApiError(503, "busy", "Историю не удалось сохранить");
    }
    throw new ApiError(503, "busy", "Историю не удалось сохранить");
  }

  // In a story's object (no room here).
  async storyHere(what, request) {
    if (this.room) throw new ApiError(404, "not_found", "Нет такого адреса");
    const st = await this.ctx.storage.get("story");
    if (what === "get" && request.method === "GET") {
      if (!st || st.at + STORY.TTL_MS < Date.now()) throw new ApiError(404, "no_story", "Такой истории нет (или её срок вышел)");
      return json(200, { ok: true, id: st.id, at: st.at, story: st.story });
    }
    if (what === "put" && request.method === "POST") {
      const data = this.parse(await request.text());
      if (st && !data.replace) throw new ApiError(409, "taken", "Этот номер занят");
      const rec = { id: String(data.id || (st && st.id) || ""), at: Date.now(), story: data.story };
      await this.ctx.storage.put("story", rec);
      await this.ctx.storage.setAlarm(Date.now() + STORY.TTL_MS);
      return json(200, { ok: true });
    }
    throw new ApiError(404, "not_found", "Нет такого адреса");
  }

  async closeRoom(data) {
    this.needHost(data.token);
    await this.dropRoom("closed");
    return { ok: true };
  }

  // --------------------------------------------------------------- streams

  wantsSocket(request) {
    return (request.headers.get("Upgrade") || "").toLowerCase() === "websocket";
  }

  hostStream(q, request) {
    this.needHost(q.token);
    this.touch();
    // the newest host connection wins
    for (const c of this.hostConns()) this.closeConn(c, { t: "replaced" });
    const first = [{
      t: "hello", room: this.info(), boot: this.room.boot, seq: this.room.seq,
      players: this.roster(), now: this.now(),
    }];
    // replay what the host missed while its stream was down
    const since = parseInt(q.since, 10);
    if (q.since !== undefined && q.since !== "" && Number.isFinite(since)) {
      const fresh = q.boot !== this.room.boot;
      for (const m of this.log) if (fresh || m.seq > since) first.push(m);
    }
    const resp = this.openStream(request, "host", null, first);
    for (const p of this.players.values()) this.toPlayer(p.id, { t: "host", online: true });
    return resp;
  }

  playerStream(q, request) {
    const p = this.needPlayer(q.id, q.key);
    this.touch();
    const wasOnline = this.online(p.id);
    for (const c of this.playerConns(p.id)) this.closeConn(c, { t: "replaced" });   // newest tab wins
    const hello = {
      t: "hello", player: { id: p.id, name: p.name }, room: this.info(), view: p.view || null,
      done: p.done || null, host_online: this.hostOnline(), boot: this.room.boot, now: this.now(),
    };
    if (p.view && p.view.type === "draw" && p.sketch && p.sketch.view_id === p.view.id) hello.sketch = p.sketch;
    const resp = this.openStream(request, "player", p.id, [hello]);
    if (!p.seen) {
      p.seen = true;
      this.markPlayer(p);
      this.toHost({ t: "join", player: this.pub(p), now: this.now() });
    } else if (!wasOnline) {
      this.toHost({ t: "rejoin", player: this.pub(p), now: this.now() });
    }
    return resp;
  }

  openStream(request, role, pid, first) {
    if (!this.wantsSocket(request)) return this.sseOpen(role, pid, first);
    const pair = new WebSocketPair();
    const client = pair[0], server = pair[1];
    this.ctx.acceptWebSocket(server, [role === "host" ? "host" : "p:" + pid]);
    server.serializeAttachment({ role, pid, since: Date.now(), dead: false });
    for (const m of first) server.send(JSON.stringify(m));
    return new Response(null, { status: 101, webSocket: client });
  }

  // ------------------------------------------------------ WebSocket events

  async webSocketMessage(ws, message) {
    const a = ws.deserializeAttachment();
    if (!a || a.dead) return;
    if (message === "ping") { ws.send("pong"); return; }        // only without auto-response
    let bucket = this.sockBuckets.get(ws);
    if (!bucket) { bucket = {}; this.sockBuckets.set(ws, bucket); }
    const size = typeof message === "string" ? message.length : message.byteLength;
    if (size > L.MAX_SEND_BODY) {
      a.dead = true;
      try { ws.serializeAttachment(a); } catch (e) {}
      try { ws.close(1009, "too large"); } catch (e) {}
      this.connGone(a.role, a.pid);
      return;
    }
    let req;
    try {
      req = JSON.parse(typeof message === "string" ? message : new TextDecoder().decode(message));
    } catch (e) { return; }
    if (!req || typeof req !== "object" || req.rpc === undefined) return;
    let st = 200, body;
    try {
      if (this.room && this.expired()) await this.dropRoom("expired");
      this.needRoom();
      if (!take(bucket, Date.now(), L.SOCKET_RATE, L.SOCKET_BURST)) {
        throw new ApiError(503, "slow_down", "Слишком много сообщений — подожди секунду");
      }
      this.limitRoom();
      this.reapDead();
      if (!RPC_ACTIONS[req.a]) throw new ApiError(404, "not_found", "Нет такого действия");
      if (req.a !== "send" && size > L.MAX_BODY) throw new ApiError(413, "too_large", "Слишком большое сообщение");
      const data = req.b && typeof req.b === "object" && !Array.isArray(req.b) ? req.b : null;
      if (!data) throw new ApiError(400, "bad_json", "Ожидался JSON-объект");
      body = await this[req.a](data);
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      st = e.status;
      body = Object.assign({ ok: false, error: e.code, message: e.message }, e.extra || {});
    }
    if (this.wsAlive(ws)) {
      try { ws.send(JSON.stringify({ t: "rpc", rpc: req.rpc, st, b: body })); } catch (e) {}
    }
  }

  async webSocketClose(ws, code, reason, wasClean) {
    this.socketEnded(ws);
  }

  async webSocketError(ws, error) {
    this.socketEnded(ws);
  }

  socketEnded(ws) {
    const a = ws.deserializeAttachment();
    try { ws.close(1000, "bye"); } catch (e) {}
    if (!a || a.dead) return;
    a.dead = true;
    try { ws.serializeAttachment(a); } catch (e) {}
    this.connGone(a.role, a.pid);
  }

  // ----------------------------------------------------- test-only hooks
  // Enabled only with the variable TEST_HOOKS=1 (wrangler dev in cloud/tests).

  async testHook(name, request) {
    if (name === "clock") {
      const data = this.parse(await request.text());
      this.clockOffset = Number(data.offset_ms) || 0;
      await this.ctx.storage.put("test:clock", this.clockOffset);
      return json(200, { ok: true, offset_ms: this.clockOffset, now: this.now() });
    }
    if (name === "alarm") {
      await this.alarm();
      return json(200, { ok: true, room: !!this.room });
    }
    if (name === "state") {
      return json(200, {
        ok: true, room: !!this.room, players: this.players.size, log: this.log.length,
        sse: this.sse.size, ws: this.ctx.getWebSockets().length,
        alarm: await this.ctx.storage.getAlarm(),
        deadline: this.room ? this.deadline() : null, now: this.now(),
      });
    }
    throw new ApiError(404, "not_found", "Нет такого адреса");
  }
}
