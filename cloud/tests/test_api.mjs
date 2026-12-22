// Protocol + hardening tests of the cloud hub, run against `wrangler dev` (local workerd).
//   node cloud/tests/test_api.mjs        (cloud/build.py must have run; run_all.sh does it)
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORKER = path.join(HERE, "..", "worker");
const WRANGLER = path.join(WORKER, "node_modules", ".bin", "wrangler");
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "cloud-api-"));
const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function check(cond, label, extra) {
  results.push([!!cond, label]);
  console.log((cond ? "  ok    " : "  FAIL  ") + label + (!cond && extra !== undefined ? " -- " + JSON.stringify(extra).slice(0, 400) : ""));
  return !!cond;
}

// ------------------------------------------------------------------ hub process

class Hub {
  constructor(port, persist, vars) {
    this.port = port; this.persist = persist; this.vars = vars || {};
    this.url = "http://127.0.0.1:" + port;
  }
  async start() {
    let busy = false;                    // a leftover hub on this port would answer instead
    try { busy = (await fetch(this.url + "/health")).ok; } catch (e) {}
    if (busy) throw new Error("port " + this.port + " is already in use (a leftover wrangler dev?)");
    const args = ["dev", "--ip", "127.0.0.1", "--port", String(this.port), "--inspector-port", String(this.port + 1000),
      "--persist-to", this.persist, "--show-interactive-dev-session=false", "--log-level", "warn"];
    for (const [k, v] of Object.entries(this.vars)) args.push("--var", k + ":" + v);
    const log = fs.openSync(this.persist + ".log", "a");
    this.proc = spawn(WRANGLER, args, { cwd: WORKER, stdio: ["ignore", log, log], detached: true,
      env: Object.assign({}, process.env, { WRANGLER_SEND_METRICS: "false", CI: "1", NO_COLOR: "1" }) });
    for (let i = 0; i < 240; i++) {
      try { const r = await fetch(this.url + "/health"); if (r.ok) return this; } catch (e) { /* not yet */ }
      await sleep(250);
    }
    throw new Error("wrangler dev did not start; see " + this.persist + ".log");
  }
  async stop() {
    if (!this.proc) return;
    try { process.kill(-this.proc.pid, "SIGTERM"); } catch (e) {}
    for (let i = 0; i < 40 && this.proc.exitCode === null; i++) await sleep(100);
    try { process.kill(-this.proc.pid, "SIGKILL"); } catch (e) {}
    this.proc = null;
    await sleep(300);
  }
}

let HUB = null;

async function api(method, p, body, headers) {
  const init = { method, headers: Object.assign({}, headers || {}) };
  if (body !== undefined) init.body = typeof body === "string" ? body : JSON.stringify(body);
  const r = await fetch(HUB.url + p, init);
  const text = await r.text();
  let j = null;
  try { j = JSON.parse(text); } catch (e) {}
  return { st: r.status, j, headers: r.headers, text };
}

// A stream client over WebSocket (as the shim does it) or SSE.
class Stream {
  constructor(p, kind) {
    this.msgs = []; this._closed = false; this.code = null; this.kind = kind || "ws"; this.rpcs = {}; this.seq = 0;
    this.waiters = [];
    if (this.kind === "ws") {
      this.ws = new WebSocket(HUB.url.replace("http", "ws") + p);
      this.opened = new Promise((res) => {
        this.ws.onopen = () => res(true);
        this.ws.onclose = (e) => { this.closed = true; this.code = e.code; res(false); this.poke(); };
        // Node's WebSocket fires only "error" (no "close") when the handshake is refused
        this.ws.onerror = () => { if (this.ws.readyState !== 1) { this.closed = true; res(false); this.poke(); } };
      });
      this.ws.onmessage = (m) => {
        if (m.data === "pong") { this.pongs = (this.pongs || 0) + 1; return; }
        const msg = JSON.parse(m.data);
        if (msg.t === "rpc") { const cb = this.rpcs[msg.rpc]; if (cb) { delete this.rpcs[msg.rpc]; cb(msg); } return; }
        this.msgs.push(msg); this.poke();
      };
    } else {
      this.ctrl = new AbortController();
      this.ids = [];
      this.opened = fetch(HUB.url + p, { signal: this.ctrl.signal }).then(async (r) => {
        this.status = r.status;
        if (r.status !== 200) { this.closed = true; return false; }
        (async () => {
          const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = "";
          try {
            for (;;) {
              const { value, done } = await reader.read();
              if (done) break;
              buf += dec.decode(value, { stream: true });
              let i;
              while ((i = buf.indexOf("\n\n")) >= 0) {
                const block = buf.slice(0, i); buf = buf.slice(i + 2);
                let data = null;
                for (const line of block.split("\n")) {
                  if (line.startsWith("data: ")) data = line.slice(6);
                  if (line.startsWith("id: ")) this.ids.push(+line.slice(4));
                }
                if (data) { this.msgs.push(JSON.parse(data)); this.poke(); }
              }
            }
          } catch (e) {}
          this.closed = true; this.poke();
        })();
        return true;
      }).catch(() => { this.closed = true; return false; });
    }
  }
  // a socket the server closed may hang in CLOSING under `wrangler dev`'s proxy: count that as closed
  get closed() { return this._closed || (!!this.ws && this.ws.readyState >= 2); }
  set closed(v) { this._closed = v; }
  poke() { const w = this.waiters; this.waiters = []; w.forEach((f) => f()); }
  async waitFor(pred, ms) {
    const end = Date.now() + (ms || 5000);
    for (;;) {
      const hit = this.msgs.find(pred);
      if (hit) return hit;
      if (Date.now() > end) return null;
      await new Promise((r) => { this.waiters.push(r); setTimeout(r, 100); });
    }
  }
  of(t) { return this.msgs.filter((m) => m.t === t); }
  rpc(a, b, ms) {
    const id = ++this.seq;
    return new Promise((res) => {
      this.rpcs[id] = (m) => res({ st: m.st, j: m.b });
      try { this.ws.send(JSON.stringify({ rpc: id, a, b })); } catch (e) { res({ st: 0, j: null }); }
      setTimeout(() => { if (this.rpcs[id]) { delete this.rpcs[id]; res({ st: 0, j: null }); } }, ms || 5000);
    });
  }
  close() { if (this.ws) this.ws.close(); else this.ctrl.abort(); }
}

const hostPath = (code, token, extra) => `/api/rooms/${code}/host/stream?token=${encodeURIComponent(token)}${extra || ""}`;
const playerPath = (code, p) => `/api/rooms/${code}/stream?id=${p.id}&key=${encodeURIComponent(p.key)}`;

async function newRoom(title) {
  const r = await api("POST", "/api/rooms", { game: "test", title: title || "Тест" });
  return r.j;
}

async function joinN(code, n, prefix) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const r = await api("POST", `/api/rooms/${code}/join`, { name: (prefix || "Игрок ") + (i + 1) });
    out.push(r.j);
  }
  return out;
}

async function until(fn, ms) {
  const end = Date.now() + (ms || 5000);
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return v; await sleep(50); }
}

// ------------------------------------------------------------------------ tests

async function basics() {
  console.log("\n[1] basics, room codes, CORS");
  let r = await api("GET", "/health");
  check(r.st === 200 && r.j.ok && r.j.name === "party-hub", "GET /health answers like the LAN hub (party.js Party.available)", r.j);
  check(r.headers.get("access-control-allow-origin") === "*", "health has CORS for the TV app (file://)");
  const room = await newRoom("Квиз");
  check(room && room.ok && /^[ACEHKMPTX2345679]{4}$/.test(room.code), "room created with a 4-character code from the unambiguous alphabet: " + (room && room.code));
  check(room.token && room.token.length >= 24, "host secret (token) of 24+ characters is returned only to the creator");
  r = await api("GET", "/api/rooms/" + room.code);
  check(r.st === 200 && r.j.room.title === "Квиз" && r.j.players === 0 && !("token" in r.j.room), "GET room: title, player count, no secret");
  const cyr = room.code.replace(/[ACEHKMPTX]/g, (c) => ({ A: "а", C: "с", E: "е", H: "н", K: "к", M: "м", P: "р", T: "т", X: "х" })[c]);
  r = await api("GET", "/api/rooms/" + encodeURIComponent(cyr));
  check(r.st === 200, "Cyrillic look-alike code folds to the Latin one (" + cyr + ")");
  r = await api("GET", "/api/rooms/ZZZZ");
  check(r.st === 404 && r.j.error === "no_room", "unknown code -> 404 no_room");
  r = await api("GET", "/api/rooms/7777");
  check(r.st === 404 && r.j.error === "no_room", "valid-looking but unused code -> 404 no_room");
  const opt = await fetch(HUB.url + "/api/rooms", { method: "OPTIONS", headers: { Origin: "null", "Access-Control-Request-Method": "POST" } });
  check(opt.status === 204 && opt.headers.get("access-control-allow-origin") === "*", "OPTIONS preflight answered");
  r = await api("GET", "/api/rooms");
  check(r.st === 404, "there is no list of rooms (GET /api/rooms -> 404)");
  r = await api("POST", "/api/rooms", "not json");
  check(r.st === 400 && r.j.error === "bad_json", "bad JSON -> 400");
  const page = await fetch(HUB.url + "/?r=" + room.code);
  const html = await page.text();
  check(page.status === 200 && html.includes("/party-ws.js") && html.includes('data-transport="ws"'), "phone page served as a static asset, with the WebSocket shim");
  check(page.headers.get("referrer-policy") === "no-referrer", "phone page: Referrer-Policy no-referrer (the code is in the URL)");
  const lib = await fetch(HUB.url + "/party.js");
  check(lib.status === 200 && (await lib.text()).includes("window.Party") && lib.headers.get("access-control-allow-origin") === "*", "GET /party.js like the LAN hub");
  return room;
}

async function relay20() {
  console.log("\n[2] 1 host + 20 phones over WebSocket; answers over the socket and over HTTP");
  const room = await newRoom("Двадцать");
  const host = new Stream(hostPath(room.code, room.token));
  check(await host.opened, "host stream opened as a WebSocket");
  const hello = await host.waitFor((m) => m.t === "hello");
  check(hello && hello.seq === 0 && hello.players.length === 0 && hello.boot, "host hello: seq, empty roster, boot");
  const players = await joinN(room.code, 20, "Телефон ");
  check(players.every((p) => p && p.ok && p.id && p.key), "20 players joined (id + secret key each)");
  const phones = players.map((p) => new Stream(playerPath(room.code, p)));
  const opened = await Promise.all(phones.map((s) => s.opened));
  check(opened.every(Boolean), "20 phone WebSockets open");
  check(await until(() => host.of("join").length === 20), "host got 20 join messages", host.of("join").length);
  let r = await api("GET", "/api/rooms/" + room.code);
  check(r.j.players === 20 && r.j.host_online === true, "room info: 20 players, host online", r.j);
  const s = await host.rpc("send", { token: room.token, to: "all", view: { type: "choice", id: "q1", text: "?", options: ["А", "Б", "В", "Г"], timer: { seconds: 30 } } });
  check(s.st === 200 && s.j.delivered.length === 20, "host send over its socket (rpc) -> delivered to 20", s);
  check(await until(() => phones.every((p) => p.of("view").some((m) => m.view.id === "q1"))), "every phone received the view");
  const t0 = Date.now();
  const answers = await Promise.all(phones.map((ph, i) => {
    const body = { id: players[i].id, key: players[i].key, view_id: "q1", type: "answer", value: i % 4, cid: "c" + i };
    return i % 2 ? ph.rpc("event", body) : api("POST", `/api/rooms/${room.code}/event`, body);
  }));
  check(answers.every((a) => a.st === 200 && a.j.ok && a.j.done), "20 answers accepted (10 over WebSocket rpc, 10 over HTTP) in " + (Date.now() - t0) + " ms", answers.map((a) => a.st));
  check(await until(() => host.of("event").length === 20), "host received all 20 events", host.of("event").length);
  const evs = host.of("event");
  const seqs = evs.map((m) => m.seq), ats = evs.map((m) => m.event.at);
  check(seqs.join() === Array.from({ length: 20 }, (_, i) => i + 1).join(), "events numbered 1..20 in order, no loss, no duplicates");
  check(ats.every((a, i) => i === 0 || a >= ats[i - 1]) && new Set(evs.map((m) => m.event.player)).size === 20, "hub timestamps `at` monotonic, one event per player");
  r = await phones[1].rpc("event", { id: players[1].id, key: players[1].key, view_id: "q1", type: "answer", value: 3 });
  check(r.st === 200 && r.j.duplicate === true, "a second answer to the same view is a duplicate (not relayed)");
  r = await phones[1].rpc("event", { id: players[1].id, key: players[1].key, view_id: "q1", type: "answer", value: 3, cid: "c1" });
  check(r.st === 200 && r.j.duplicate === true, "a retry with the same cid is a duplicate");
  r = await api("POST", `/api/rooms/${room.code}/event`, { id: players[0].id, key: players[0].key, view_id: "old", type: "answer", value: 1 });
  check(r.st === 409 && r.j.error === "stale", "answer to an old view -> 409 stale");
  await sleep(300);
  check(host.of("event").length === 20, "nothing extra reached the host");
  // reveal by patch keeps the answer state
  await host.rpc("send", { token: room.token, to: "all", patch: { reveal: { correct: 0 } } });
  check(await until(() => phones[0].of("view").some((m) => m.view.reveal && m.done)), "patch (reveal) delivered with the player's answer state");
  // full room
  const more = await joinN(room.code, 4, "Ещё ");
  r = await api("POST", `/api/rooms/${room.code}/join`, { name: "Лишний" });
  check(more.every((p) => p.ok) && r.st === 409 && r.j.error === "full", "max players per room (24): the 25th is refused", r.j);
  r = await api("POST", `/api/rooms/${room.code}/join`, { name: "Телефон 1" });
  check(r.st === 409, "full room refuses even a returning name");
  phones.forEach((p) => p.close());
  check(await until(() => host.of("leave").length === 20, 8000), "host got 20 leave messages when the sockets closed", host.of("leave").length);
  host.close();
  return { room, players };
}

async function secrets() {
  console.log("\n[3] host secret and player keys");
  const room = await newRoom();
  const [a, b] = await joinN(room.code, 2);
  const tries = [
    ["POST", "send", { token: "nope", to: "all", view: { type: "message", title: "x" } }],
    ["POST", "send", { to: "all", view: { type: "message", title: "x" } }],
    ["POST", "kick", { token: a.key, player: b.id }],
    ["POST", "close", { token: room.token.slice(0, -1) + "x" }],
  ];
  for (const [m, act, body] of tries) {
    const r = await api(m, `/api/rooms/${room.code}/${act}`, body);
    check(r.st === 403 && r.j.error === "forbidden", `${act} without the right host token -> 403`, r);
  }
  let r = await api("GET", `/api/rooms/${room.code}/host?token=bad`);
  check(r.st === 403, "host check with a bad token -> 403");
  r = await api("GET", `/api/rooms/${room.code}/sketch?token=bad&player=${a.id}`);
  check(r.st === 403, "sketch with a bad token -> 403");
  const evil = new Stream(hostPath(room.code, "bad"));
  check((await evil.opened) === false, "host WebSocket with a bad token is refused (nobody can take over the TV)");
  const evilSse = new Stream(hostPath(room.code, "bad"), "sse");
  await evilSse.opened;
  check(evilSse.status === 403, "host SSE with a bad token -> 403");
  r = await api("POST", `/api/rooms/${room.code}/event`, { id: b.id, key: a.key, view_id: "x", type: "answer", value: 1 });
  check(r.st === 403, "event for another player's id with my key -> 403");
  const ph = new Stream(playerPath(room.code, a));
  await ph.opened;
  r = await ph.rpc("send", { token: "nope", to: "all", view: { type: "message" } });
  check(r.st === 403, "a phone cannot act as host through its socket (rpc send without token -> 403)");
  r = await ph.rpc("close", { token: room.token });
  check(r.st === 404, "only event/send/kick go through the socket (close -> 404)");
  const badPlayer = new Stream(playerPath(room.code, { id: a.id, key: "x" }));
  check((await badPlayer.opened) === false, "player WebSocket with a wrong key is refused");
  r = await api("POST", `/api/rooms/${room.code}/join`, { id: a.id, key: "wrong", rejoin: true });
  check(r.st === 410, "rejoin with a wrong key -> 410 (no takeover of a player)");
  r = await api("POST", `/api/rooms/${room.code}/join`, { name: "Игрок 1" });
  check(r.j.name === "Игрок 1 2", "duplicate name gets a suffix", r.j.name);
  r = await api("POST", `/api/rooms/${room.code}/join`, { name: "  \u0007 " });
  check(r.st === 400 && r.j.error === "bad_name", "empty / control-character name -> 400");
  r = await api("POST", `/api/rooms/${room.code}/join`, { name: "Оченьдлинноеимяигрока" });
  check(r.j.name.length === 16, "names are cut to 16 characters");
  ph.close();
}

async function sizes() {
  console.log("\n[4] message size limits");
  const room = await newRoom();
  const [a] = await joinN(room.code, 1);
  let r = await api("POST", `/api/rooms/${room.code}/send`, { token: room.token, to: "all", view: { type: "message", text: "я".repeat(20000) } });
  check(r.st === 413, "view over 16 KB -> 413");
  await api("POST", `/api/rooms/${room.code}/send`, { token: room.token, to: "all", view: { type: "text", id: "t" } });
  r = await api("POST", `/api/rooms/${room.code}/event`, { id: a.id, key: a.key, view_id: "t", type: "submit", value: "x".repeat(5000) });
  check(r.st === 413, "event value over 2 KB -> 413");
  r = await api("POST", `/api/rooms/${room.code}/send`, { token: room.token, to: "all", view: { type: "message", drawing: { strokes: "x".repeat(90000) } } });
  check(r.st === 200, "a view may carry a finished drawing up to 96 KB");
  r = await api("POST", `/api/rooms/${room.code}/send`, { token: room.token, to: "all", view: { type: "message", drawing: { strokes: "x".repeat(100000) } } });
  check(r.st === 413, "drawing over 96 KB -> 413");
  r = await api("POST", `/api/rooms/${room.code}/event`, "x".repeat(70000));
  check(r.st === 413, "POST body over 64 KB (not send) -> 413");
  r = await api("POST", `/api/rooms/${room.code}/send`, "x".repeat(170000));
  check(r.st === 413, "send body over 160 KB -> 413");
  r = await api("POST", "/api/rooms", "x".repeat(200000));
  check(r.st === 413, "room creation body over 160 KB -> 413");
  const ph = new Stream(playerPath(room.code, a));
  await ph.opened;
  ph.ws.send("{" + " ".repeat(170 * 1024) + "}");
  await until(() => ph.closed, 3000);
  check(ph.closed && ph.code === 1009, "WebSocket message over 160 KB closes the socket (1009)", ph.code);
}

async function draw() {
  console.log("\n[5] draw view: batched strokes over the socket, sketch, submit");
  const room = await newRoom();
  const [a] = await joinN(room.code, 1);
  const host = new Stream(hostPath(room.code, room.token));
  await host.opened;
  let ph = new Stream(playerPath(room.code, a));
  await ph.opened;
  await api("POST", `/api/rooms/${room.code}/send`, { token: room.token, to: a.id, view: { type: "draw", id: "d1", text: "Кот", timer: { seconds: 60 } } });
  await ph.waitFor((m) => m.t === "view" && m.view.id === "d1");
  const pts = (n) => "0A0A".repeat(n);
  // the drawing game sends a batch every ~150 ms
  let r = await ph.rpc("event", { id: a.id, key: a.key, view_id: "d1", type: "draw", value: { ops: [["n", 1, "#ff0000", 6, pts(1000)]] } });
  check(r.st === 200 && r.j.rev === 1, "first stroke batch accepted (rev 1)", r);
  for (let i = 2; i <= 6; i++) {
    r = await ph.rpc("event", { id: a.id, key: a.key, view_id: "d1", type: "draw", value: { ops: [["a", 1, pts(10)], ["n", i, "E", 20, pts(5)]] } });
  }
  check(r.st === 200 && r.j.rev === 6, "6 batches -> rev 6");
  check(await until(() => host.of("draw").length === 6), "host received 6 live draw messages (not logged, not numbered)");
  check(host.of("draw")[0].event.value.ops[0][0] === "n" && host.of("draw")[5].event.value.rev === 6, "draw messages carry the ops and rev");
  r = await ph.rpc("event", { id: a.id, key: a.key, view_id: "d1", type: "draw", value: { ops: [["n", 99, "red", 6, pts(2)]] } });
  check(r.st === 400 && r.j.error === "bad_draw", "invalid op (colour) -> 400 bad_draw, nothing applied");
  r = await ph.rpc("event", { id: a.id, key: a.key, view_id: "d1", type: "draw", value: { ops: [["n", 100, "#000000", 6, "x".repeat(40000)]] } });
  check(r.st === 413, "draw batch over 16 KB -> 413 (hub 1.2.0 limit)");
  r = await ph.rpc("event", { id: a.id, key: a.key, view_id: "d1", type: "draw", value: { ops: [["a", 1, pts(3500)]] } });
  check(r.st === 200 && r.j.rev === 7, "a 14 KB batch is accepted");
  r = await ph.rpc("event", { id: a.id, key: a.key, view_id: "d1", type: "draw", value: { ops: [["n", 101, "#000000", 6, pts(1500)]] } });
  check(r.st === 413 && r.j.message.includes("Холст"), "more points than the view allows -> 413 «Холст заполнен»");
  r = await api("GET", `/api/rooms/${room.code}/sketch?token=${encodeURIComponent(room.token)}&player=${a.id}`);
  check(r.st === 200 && r.j.sketch.strokes.length === 6 && r.j.sketch.rev === 7, "GET sketch returns the stored drawing for a reloaded TV", r.j && r.j.sketch && r.j.sketch.rev);
  ph.close();
  await sleep(200);
  ph = new Stream(playerPath(room.code, a));
  const hello = await ph.waitFor((m) => m.t === "hello");
  check(hello && hello.sketch && hello.sketch.strokes.length === 6, "a reloaded phone gets its drawing back in hello.sketch");
  r = await ph.rpc("event", { id: a.id, key: a.key, view_id: "d1", type: "submit", value: null });
  const sub = await host.waitFor((m) => m.t === "event" && m.event.type === "submit");
  check(r.st === 200 && r.j.done.value.strokes === 6, "submit: the phone gets a summary", r.j);
  check(sub && sub.event.value.strokes.length === 6 && sub.event.value.points > 4000, "submit: the host gets the whole drawing");
  r = await ph.rpc("event", { id: a.id, key: a.key, view_id: "d1", type: "draw", value: { ops: [["x"]] } });
  check(r.st === 409 && r.j.error === "locked", "drawing after submit -> 409 locked");
  r = await api("POST", `/api/rooms/${room.code}/send`, { token: room.token, to: a.id, view: { type: "choice", id: "c", options: ["a", "b"] } });
  r = await ph.rpc("event", { id: a.id, key: a.key, view_id: "c", type: "draw", value: { ops: [["x"]] } });
  check(r.st === 400 && r.j.error === "bad_type", "draw events on a non-draw view -> 400");
  ph.close(); host.close();
}

async function reload() {
  console.log("\n[6] reconnects: TV reload with replay, phone reload, two tabs, kick, leave, close");
  const room = await newRoom();
  const [a, b] = await joinN(room.code, 2);
  let host = new Stream(hostPath(room.code, room.token));
  const h1 = await host.waitFor((m) => m.t === "hello");
  const pa = new Stream(playerPath(room.code, a)), pb = new Stream(playerPath(room.code, b));
  await Promise.all([pa.opened, pb.opened]);
  await host.waitFor((m) => m.t === "join" && m.player.id === b.id);
  await api("POST", `/api/rooms/${room.code}/send`, { token: room.token, to: "all", view: { type: "buzzer", id: "b1" } });
  await pa.waitFor((m) => m.t === "view");
  await pa.rpc("event", { id: a.id, key: a.key, view_id: "b1", type: "press" });
  const e1 = await host.waitFor((m) => m.t === "event");
  host.close();
  check(await until(() => pa.of("host").some((m) => m.online === false)), "phones are told when the TV goes away");
  // b answers while the TV is away
  let r = await pb.rpc("event", { id: b.id, key: b.key, view_id: "b1", type: "press" });
  check(r.st === 200, "a phone can answer while the TV is away");
  r = await api("GET", `/api/rooms/${room.code}/host?token=${encodeURIComponent(room.token)}`);
  check(r.st === 200 && r.j.players.length === 2 && r.j.boot === h1.boot, "TV reload: host check by stored code + token (room restore)");
  host = new Stream(hostPath(room.code, room.token, `&since=${e1.seq}&boot=${h1.boot}`));
  const h2 = await host.waitFor((m) => m.t === "hello");
  await sleep(300);
  const replay = host.of("event");
  check(h2 && replay.length === 1 && replay[0].event.player === b.id, "TV reconnect with since/boot: exactly the missed event is replayed", replay.length);
  check(await until(() => pa.of("host").some((m) => m.online === true)), "phones are told the TV is back");
  const h3 = new Stream(hostPath(room.code, room.token, `&since=0&boot=other`));
  await h3.waitFor((m) => m.t === "hello");
  await sleep(300);
  check(h3.of("event").length === 2, "unknown boot: everything logged is replayed");
  check(await until(() => host.of("replaced").length === 1 && host.closed), "the older TV connection is told «replaced» and closed");
  host = h3;
  // phone reload: same id, current view and its answer state
  pa.close();
  check(await until(() => host.of("leave").some((m) => m.player.id === a.id)), "phone closed -> host gets leave");
  const pa2 = new Stream(playerPath(room.code, a));
  const hello = await pa2.waitFor((m) => m.t === "hello");
  check(hello && hello.view.id === "b1" && hello.done && hello.done.type === "press", "phone reload: same view and its answer come back in hello");
  check(await until(() => host.of("rejoin").some((m) => m.player.id === a.id)), "host gets rejoin");
  // two tabs
  const tab2 = new Stream(playerPath(room.code, a));
  await tab2.waitFor((m) => m.t === "hello");
  check(await until(() => pa2.of("replaced").length === 1 && pa2.closed), "second tab takes over, the first is told «replaced»");
  // kick
  r = await host.rpc("kick", { token: room.token, player: a.id });
  check(r.st === 200 && (await until(() => tab2.of("kicked").length === 1 && tab2.closed)), "kick: the phone gets «kicked» and is disconnected");
  r = await api("POST", `/api/rooms/${room.code}/join`, { id: a.id, key: a.key, rejoin: true });
  check(r.st === 410, "a kicked player cannot rejoin with the old key");
  // leave
  r = await api("POST", `/api/rooms/${room.code}/leave`, { id: b.id, key: b.key });
  check(r.st === 200 && (await until(() => host.of("leave").some((m) => m.player.id === b.id && m.gone))), "leave: host gets leave with gone:true");
  // close
  const [c] = await joinN(room.code, 1);
  const pc = new Stream(playerPath(room.code, c));
  await pc.waitFor((m) => m.t === "hello");
  r = await api("POST", `/api/rooms/${room.code}/close`, { token: room.token });
  check(r.st === 200 && (await until(() => pc.of("closed").length === 1 && host.of("closed").length === 1)), "close: phones and TV get «closed»");
  r = await api("GET", "/api/rooms/" + room.code);
  check(r.st === 404, "closed room is gone");
}

async function sse() {
  console.log("\n[7] SSE compatibility (TV apps without the shim)");
  const room = await newRoom();
  const [a] = await joinN(room.code, 1);
  const host = new Stream(hostPath(room.code, room.token), "sse");
  const hello = await host.waitFor((m) => m.t === "hello");
  check(hello && hello.room.code === room.code, "host SSE stream: hello");
  const ph = new Stream(playerPath(room.code, a), "sse");
  await ph.waitFor((m) => m.t === "hello");
  check(await host.waitFor((m) => m.t === "join"), "SSE host sees the SSE phone join");
  await api("POST", `/api/rooms/${room.code}/send`, { token: room.token, to: "all", view: { type: "choice", id: "q", options: ["a", "b"] } });
  await ph.waitFor((m) => m.t === "view");
  await api("POST", `/api/rooms/${room.code}/event`, { id: a.id, key: a.key, view_id: "q", type: "answer", value: 1 });
  const ev = await host.waitFor((m) => m.t === "event");
  check(ev && ev.event.value === 1 && host.ids.includes(ev.seq), "event arrives over SSE with an `id:` line (Last-Event-ID)");
  const t0 = Date.now();
  ph.close();
  const left = await host.waitFor((m) => m.t === "leave", 8000);
  check(left, "SSE phone disconnect is noticed (" + (Date.now() - t0) + " ms)");
  const ping = await host.waitFor((m) => m.t === "ping", 13000);
  check(ping && ping.now, "SSE keep-alive ping after 10 s of silence");
  host.close();
}

async function ttl() {
  console.log("\n[8] room TTL with a fake clock (idle 2 h, hard 12 h)");
  const room = await newRoom();
  const [a] = await joinN(room.code, 1);
  const ph = new Stream(playerPath(room.code, a));
  await ph.waitFor((m) => m.t === "hello");
  let st = await api("GET", `/api/rooms/${room.code}/__test/state`);
  check(st.j.alarm && st.j.alarm > Date.now() + 7000e3, "an alarm is set for the idle deadline", st.j);
  await api("POST", `/api/rooms/${room.code}/__test/clock`, { offset_ms: (2 * 3600 - 60) * 1000 });
  let r = await api("GET", `/api/rooms/${room.code}/host?token=${encodeURIComponent(room.token)}`);
  check(r.st === 200, "after 1 h 59 min idle the room is still there (and this request is activity)");
  await api("POST", `/api/rooms/${room.code}/__test/clock`, { offset_ms: (4 * 3600 - 120) * 1000 });
  r = await api("GET", `/api/rooms/${room.code}`);
  check(r.st === 200, "activity moved the idle deadline");
  await api("POST", `/api/rooms/${room.code}/__test/clock`, { offset_ms: (4 * 3600 + 60) * 1000 });
  await api("POST", `/api/rooms/${room.code}/__test/alarm`, {});
  r = await api("GET", `/api/rooms/${room.code}`);
  check(r.st === 404, "2 h without activity -> room expired");
  check(await until(() => ph.of("closed").some((m) => m.reason === "expired")), "phones get «closed: expired»");
  st = await api("GET", `/api/rooms/${room.code}/__test/state`);
  check(st.j.room === false && st.j.players === 0 && st.j.log === 0, "expired room's storage is deleted");
  // hard limit
  const r2 = await newRoom();
  for (const h of [1.5, 3, 4.5, 6, 7.5, 9, 10.5, 11.9]) {
    await api("POST", `/api/rooms/${r2.code}/__test/clock`, { offset_ms: h * 3600e3 });
    r = await api("GET", `/api/rooms/${r2.code}/host?token=${encodeURIComponent(r2.token)}`);
  }
  check(r.st === 200, "a busy room lives on past 2 h");
  await api("POST", `/api/rooms/${r2.code}/__test/clock`, { offset_ms: 12 * 3600e3 + 5000 });
  r = await api("POST", `/api/rooms/${r2.code}/__test/alarm`, {});
  check(r.j && r.j.room === false, "the alarm drops a room 12 h after creation even if it is busy", r.j);
  // a new room can take the code
  r = await api("GET", `/api/rooms/${r2.code}`);
  check(r.st === 404, "hard-expired room is gone");
}

async function packs() {
  console.log("\n[9] content packs");
  let r = await api("GET", "/packs");
  check(r.st === 200 && r.j.ok && Array.isArray(r.j.packs), "GET /packs index");
  const name = (r.j.packs.find((p) => p.available) || {}).name;
  if (!check(!!name, "at least one pack deployed in the test assets")) return;
  const res = await fetch(HUB.url + "/packs/" + name + ".json", { headers: { Origin: "null" } });
  const body = await res.text();
  check(res.status === 200 && JSON.parse(body) && res.headers.get("access-control-allow-origin") === "*", "GET /packs/" + name + ".json served as a static asset with CORS", [res.status, body.slice(0, 200), [...res.headers]]);
  const etag = res.headers.get("etag");
  const res304 = await fetch(HUB.url + "/packs/" + name + ".json", { headers: { "If-None-Match": etag } });
  check(etag && res304.status === 304, "ETag / If-None-Match -> 304", [etag, res304.status]);
  r = await api("GET", "/packs/nope.json");
  check(r.st === 404 && r.j.error === "no_pack" && r.headers.get("access-control-allow-origin") === "*", "unknown pack -> 404 no_pack (JSON, CORS)");
  r = await api("POST", "/packs/" + name + "/rebuild");
  check(r.st === 403 && r.j.error === "cloud_rebuild", "rebuild is refused in the cloud (packs are built in GitHub Actions)");
  r = await api("GET", "/health");
  check(r.j.packs.includes(name), "health lists the deployed packs");
}

async function limits() {
  console.log("\n[10] rate limits");
  const room = await newRoom();
  const [a] = await joinN(room.code, 1);
  await api("POST", `/api/rooms/${room.code}/send`, { token: room.token, to: a.id, view: { type: "card", id: "k", word: "x", actions: ["+1"], repeat: true } });
  const ph = new Stream(playerPath(room.code, a));
  await ph.waitFor((m) => m.t === "hello");
  const flood = await Promise.all(Array.from({ length: 200 }, (_, i) =>
    ph.rpc("event", { id: a.id, key: a.key, view_id: "k", type: "action", value: 0, cid: "f" + i })));
  const ok = flood.filter((x) => x.st === 200).length, slow = flood.filter((x) => x.st === 503 && x.j.error === "slow_down").length;
  check(ok >= 50 && slow > 0 && ok + slow === 200, `one socket flooding 200 messages at once: ${ok} accepted, ${slow} told to slow down (503, retryable)`);
  await sleep(2500);
  const r = await ph.rpc("event", { id: a.id, key: a.key, view_id: "k", type: "action", value: 0, cid: "after" });
  check(r.st === 200, "after a pause the socket works again");
  ph.close();
}

async function ipLimits(port) {
  console.log("\n[11] per-IP limits (separate hub with the default limits)");
  const tmp = path.join(TMP, "ip");
  const prev = HUB;
  HUB = await new Hub(port, tmp, {}).start();
  try {
    let codes = 0, refused = null;
    for (let i = 0; i < 20; i++) {
      const r = await api("POST", "/api/rooms", { game: "x" });
      if (r.st === 200) codes++;
      else if (refused === null) refused = r;
    }
    check(codes === 15 && refused && refused.st === 429, `room creation: 15 per IP at once, then 429 (${codes} created)`, refused && refused.j);
    let miss = 0, blocked = null;
    for (let i = 0; i < 40; i++) {
      const r = await api("GET", "/api/rooms/" + ["2222", "3333", "4444", "5555"][i % 4]);
      if (r.st === 404) miss++;
      else if (r.st === 429 && blocked === null) blocked = i;
    }
    check(miss === 30 && blocked === 30, "guessing room codes: 30 misses, then 429", { miss, blocked });
  } finally {
    await HUB.stop();
    HUB = prev;
  }
}

async function restart(port) {
  console.log("\n[12] state survives a restart of the runtime (deploy / eviction)");
  const room = await newRoom("Переживёт");
  const [a] = await joinN(room.code, 1);
  const ph = new Stream(playerPath(room.code, a));
  await ph.waitFor((m) => m.t === "hello");
  await api("POST", `/api/rooms/${room.code}/send`, { token: room.token, to: "all", view: { type: "choice", id: "keep", options: ["a", "b"] } });
  await ph.waitFor((m) => m.t === "view");
  await api("POST", `/api/rooms/${room.code}/event`, { id: a.id, key: a.key, view_id: "keep", type: "answer", value: 1 });
  await sleep(2600);         // state is written at most every 2 s
  await HUB.stop();
  await HUB.start();
  let r = await api("GET", `/api/rooms/${room.code}/host?token=${encodeURIComponent(room.token)}`);
  check(r.st === 200 && r.j.players.length === 1 && r.j.players[0].done && r.j.players[0].view_id === "keep", "after restart: same room, player, view and answer", r.j);
  const ph2 = new Stream(playerPath(room.code, a));
  const hello = await ph2.waitFor((m) => m.t === "hello");
  check(hello && hello.view.id === "keep" && hello.done.value === 1, "phone reconnects to the same view with its answer");
  const host = new Stream(hostPath(room.code, room.token, "&since=0&boot=" + "zzz"));
  await host.waitFor((m) => m.t === "hello");
  await sleep(300);
  check(host.of("event").length === 1, "the event log survived too");
  ph2.close(); host.close();
}

async function main() {
  const persist = path.join(TMP, "state");
  HUB = await new Hub(8851, persist, { TEST_HOOKS: "1", IP_CREATE_BURST: "100000", IP_MISS_BURST: "100000" }).start();
  try {
    await basics();
    await relay20();
    await secrets();
    await sizes();
    await draw();
    await reload();
    await sse();
    await ttl();
    await packs();
    await limits();
    await restart();
    await ipLimits(8852);
  } catch (e) {
    check(false, "test crashed: " + (e && e.stack));
  } finally {
    await HUB.stop();
  }
  const bad = results.filter((r) => !r[0]);
  console.log(`\n${results.length} checks, ${bad.length} failed`);
  bad.forEach((r) => console.log("   FAILED: " + r[1]));
  process.exit(bad.length ? 1 : 0);
}

main();
