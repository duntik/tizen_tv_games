// Shared constants and helpers of the cloud Party Hub.
// The limits mirror party/server.py (VERSION 1.2.0) unless a comment says otherwise.

export const VERSION = "1.2.0-cloud.3";   // speaks party/server.py 1.2.0, plus the "aim" events of hub 1.4.0 (cloud.2)
                                          // and the stories of hub 1.5.0 (cloud.3)

// Room codes: same alphabet as the LAN hub. No 0/O/1/I, and every letter has
// an identical-looking Cyrillic twin, so a code typed on a Russian keyboard works.
export const CODE_ALPHABET = "ACEHKMPTX2345679";
export const CODE_LEN = 4;
const CYR_FOLD = { "А": "A", "С": "C", "Е": "E", "Н": "H", "К": "K", "М": "M", "Р": "P", "Т": "T", "Х": "X" };
const CODE_RE = new RegExp("^[" + CODE_ALPHABET + "]{" + CODE_LEN + "}$");

export const L = {
  MAX_BODY: 64 * 1024,         // bytes, a POST body (or a WebSocket rpc) ...
  MAX_SEND_BODY: 160 * 1024,   // ... except send, where a view may carry a drawing; also the WebSocket message cap
  MAX_VIEW: 16 * 1024,         // bytes, one serialized view (without its "drawing")
  MAX_VALUE: 2 * 1024,         // bytes, one event value
  MAX_NAME: 16,
  MAX_TITLE: 40,
  EVENT_LOG: 200,              // events kept per room for host replay (LAN hub: 500, in memory only)
  EVENT_LOG_BYTES: 256 * 1024, // ... and at most this many bytes of them
  TIMER_GRACE_MS: 1000,
  // drawing ("draw" view)
  MAX_DRAW_VALUE: 16 * 1024,   // bytes, one batch of drawing ops
  MAX_SKETCH_POINTS: 12000,
  DEFAULT_SKETCH_POINTS: 6000,
  MAX_SKETCH_STROKES: 2000,
  MAX_DRAWING: 96 * 1024,      // bytes, a finished drawing attached to a view
  DRAW_GRACE_MS: 3000,
  // aiming ("aim" view, LAN hub 1.4.0): positions are relayed, never stored
  MAX_AIM_VALUE: 256,          // bytes, one crosshair position
  // streams
  PING_EVERY_MS: 10000,        // SSE: a ping message after 10 s of silence (same as the LAN hub)
  SSE_TICK_MS: 2000,           // SSE: a 3-byte comment every 2 s, so a vanished client is noticed quickly
  WS_DEAD_MS: 30000,           // WS: no "ping" from the client for this long = connection is dead
  // persistence (rows written are the scarce resource of the free plan)
  FLUSH_MS: 2000,              // state changes are written at most every 2 s
  SKETCH_FLUSH_MS: 5000,       // drawing-only changes every 5 s
  ACTIVE_SAVE_MS: 5 * 60000,   // "last activity" alone is written at most every 5 min
  // rate limits (token buckets: rate per second, burst)
  ROOM_RATE: 150, ROOM_BURST: 400,       // all requests + WebSocket messages of one room
  SOCKET_RATE: 25, SOCKET_BURST: 60,     // messages of one WebSocket (drawing sends ~7/s)
  JOIN_RATE: 1, JOIN_BURST: 40,          // new players per room (per second, burst)
};

export const EVENT_TYPES = ["answer", "press", "submit", "action", "draw", "aim"];

// Stories (hub 1.5.0): a finished piece of work the TV keeps for the phones. Each story is its own Durable Object
// named "story:<id>" (so it outlives the room), deleted by its alarm after STORY_TTL_MS.
export const STORY = {
  MAX: 24 * 1024,              // bytes, one serialized story
  ROOM_MAX: 30,                // stories one room may create
  TTL_MS: 90 * 24 * 3600 * 1000,
  ALPHABET: "abcdefghkmnpqrstuvwxyz23456789",
  ID_RE: /^[a-z0-9]{4,16}$/,
};
export function storyId() {
  const b = new Uint8Array(6);
  crypto.getRandomValues(b);
  let s = "";
  for (let i = 0; i < 6; i++) s += STORY.ALPHABET[b[i] % STORY.ALPHABET.length];
  return s;
}

export function foldCode(raw) {
  let s = String(raw == null ? "" : raw).trim().toUpperCase();
  let out = "";
  for (const ch of s) out += CYR_FOLD[ch] || ch;
  return out;
}

export function validCode(code) {
  return CODE_RE.test(code);
}

export function randomCode() {
  const b = new Uint8Array(CODE_LEN);
  crypto.getRandomValues(b);
  let s = "";
  for (let i = 0; i < CODE_LEN; i++) s += CODE_ALPHABET[b[i] % CODE_ALPHABET.length];
  return s;
}

export function hex(n) {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

// like Python's secrets.token_urlsafe(n): n random bytes, base64url without padding
export function tokenUrlsafe(n) {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  let s = btoa(String.fromCharCode(...b));
  return s.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// constant-time comparison of two strings
export function same(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const ea = new TextEncoder().encode(a), eb = new TextEncoder().encode(b);
  if (ea.length !== eb.length) return false;     // lengths of tokens are public anyway
  let diff = 0;
  for (let i = 0; i < ea.length; i++) diff |= ea[i] ^ eb[i];
  return diff === 0;
}

// One line of printable text, trimmed to `limit` characters (Python: clean_text).
export function cleanText(raw, limit) {
  if (typeof raw !== "string") return "";
  const s = raw.replace(/[\p{C}\p{Z}]/gu, " ").split(/\s+/).filter(Boolean).join(" ");
  return Array.from(s).slice(0, limit).join("").trim();
}

export function byteLen(value) {
  return new TextEncoder().encode(typeof value === "string" ? value : JSON.stringify(value === undefined ? null : value)).length;
}

export class ApiError extends Error {
  constructor(status, code, message, extra) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra || null;
  }
}

// CORS: the TV app runs from file:// (or the TV's app origin) and talks to the
// hub cross-origin; the phone page is same-origin. No credentials are used.
export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Last-Event-ID, Cache-Control, If-None-Match",
  "Access-Control-Expose-Headers": "ETag",
  "Access-Control-Max-Age": "86400",
};

export function json(status, obj, extra) {
  const headers = Object.assign({}, CORS, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  }, extra || {});
  return new Response(JSON.stringify(obj), { status, headers });
}

export function fail(status, code, message, extra) {
  const body = { ok: false, error: code, message };
  if (extra) Object.assign(body, extra);
  return json(status, body, status === 429 || status === 503 ? { "Retry-After": "2" } : null);
}

// Token bucket. `state` is a plain object kept by the caller.
export function take(state, now, rate, burst, cost) {
  cost = cost || 1;
  if (state.t === undefined) { state.t = now; state.tokens = burst; }
  state.tokens = Math.min(burst, state.tokens + ((now - state.t) / 1000) * rate);
  state.t = now;
  if (state.tokens < cost) return false;
  state.tokens -= cost;
  return true;
}
