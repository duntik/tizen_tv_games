// Party Hub on Cloudflare Workers (free plan).
//
// Static assets (free, unlimited, never reach this code): the phone page "/",
// party.js, party-ws.js and the prebuilt content packs "/packs/<name>.json".
// This Worker handles only what is left:
//   GET  /health                      hub status (party.js Party.available)
//   GET  /packs                       index of the prebuilt packs
//   GET  /packs/<name>.json           only when that pack is NOT among the assets -> 404 JSON
//   POST /packs/<name>/rebuild        not available in the cloud (packs are built by GitHub Actions)
//   POST /api/rooms                   create a room (picks a free code)
//   *    /api/rooms/CODE[/...]        forwarded to the room's Durable Object (…/story keeps a story, hub 1.5.0)
//   GET  /api/stories/ID              a kept story, from the Durable Object "story:ID"
//   GET  /story/ID                    the page that shows it (the asset story.html)
// See room.js for the protocol and NOTES.md for the free-plan budget.

import {
  CODE_LEN, CORS, L, STORY, VERSION, fail, foldCode, hex, json, randomCode, take, validCode,
} from "./common.js";

export { PartyRoom } from "./room.js";

let STARTED = 0;      // set on the first request (no clock or randomness in global scope)
let BOOT = "";

// ---------------------------------------------------------------------------
// Per-IP limits. These buckets live in the memory of one Worker isolate, so they
// are approximate (another isolate or data centre has its own) — a cheap first
// line against floods and room-code guessing. A whole party behind one home
// router shares one IP, so the general limit is generous. The authoritative
// per-room limits are in the Durable Object.
const ipBuckets = new Map();
function ipAllow(ip, kind, rate, burst) {
  if (!ip) return true;
  const key = kind + ":" + ip;
  let b = ipBuckets.get(key);
  if (!b) {
    if (ipBuckets.size > 5000) ipBuckets.clear();
    b = {};
    ipBuckets.set(key, b);
  }
  return take(b, Date.now(), rate, burst);
}

// true when the bucket still has a token (does not take one)
function ipPeek(ip, kind, rate, burst) {
  const b = ipBuckets.get(kind + ":" + ip);
  if (!ip || !b || b.t === undefined) return true;
  return Math.min(burst, b.tokens + ((Date.now() - b.t) / 1000) * rate) >= 1;
}

const IP_LIMITS = {
  api: [150, 600],              // any /api request: 150/s, burst 600
  create: [1 / 60, 15],         // new rooms: 15 at once, then 1 per minute
  miss: [0.5, 30],              // lookups of codes that do not exist: 30, then 1 per 2 s
};

// wrangler.jsonc "vars" may override a burst: IP_API_BURST, IP_CREATE_BURST, IP_MISS_BURST
function limit(env, kind) {
  const v = parseInt(env["IP_" + kind.toUpperCase() + "_BURST"] || "", 10);
  return Number.isFinite(v) && v > 0 ? [IP_LIMITS[kind][0], v] : IP_LIMITS[kind];
}

// ---------------------------------------------------------------------------

let packsCache = { at: 0, index: null };

async function packIndex(env, request) {
  if (packsCache.index && Date.now() - packsCache.at < 60000) return packsCache.index;
  let index = null;
  try {
    const r = await env.ASSETS.fetch(new URL("/packs/index.json", request.url));
    if (r.ok) index = await r.json();
  } catch (e) { /* no packs deployed */ }
  if (!index || !Array.isArray(index.packs)) index = { packs: [] };
  packsCache = { at: Date.now(), index };
  return index;
}

function stubFor(env, code) {
  return env.ROOMS.get(env.ROOMS.idFromName(code));
}

async function createRoom(request, env, ip) {
  const [cRate, cBurst] = limit(env, "create");
  if (!ipAllow(ip, "create", cRate, cBurst)) {
    return fail(429, "too_many", "Слишком много новых комнат с этого адреса — подожди минуту");
  }
  if (env.RL_CREATE) {           // optional Workers Rate Limiting binding (see wrangler.jsonc)
    try {
      const { success } = await env.RL_CREATE.limit({ key: ip || "?" });
      if (!success) return fail(429, "too_many", "Слишком много новых комнат с этого адреса — подожди минуту");
    } catch (e) { /* binding not available: ignore */ }
  }
  const len = parseInt(request.headers.get("Content-Length") || "0", 10);
  if (len > L.MAX_BODY) return fail(413, "too_large", "Слишком большое сообщение");
  const text = await request.text();
  if (text.length > L.MAX_BODY) return fail(413, "too_large", "Слишком большое сообщение");
  let data = {};
  if (text) {
    try { data = JSON.parse(text); } catch (e) { return fail(400, "bad_json", "Некорректный JSON"); }
    if (!data || typeof data !== "object" || Array.isArray(data)) return fail(400, "bad_json", "Ожидался JSON-объект");
  }
  // pick a free code: a code in use answers 409 and we try another
  for (let i = 0; i < 8; i++) {
    const code = randomCode();
    const r = await stubFor(env, code).fetch("https://room/__init", {
      method: "POST",
      body: JSON.stringify({ code, game: data.game, title: data.title }),
    });
    if (r.status !== 409) return r;
  }
  return fail(503, "busy", "Слишком много комнат");
}

async function health(request, env) {
  const index = await packIndex(env, request);
  return json(200, {
    ok: true, name: "party-hub", version: VERSION, boot: BOOT,
    uptime: Math.floor((Date.now() - STARTED) / 1000),
    rooms: null, players: null,          // rooms are separate objects; there is no global list on purpose
    packs: index.packs.filter((p) => p.available).map((p) => p.name).sort(),
    now: Date.now(), cloud: true, transports: ["sse", "ws"],
    limits: { max_players: parseInt(env.MAX_PLAYERS || "24", 10), max_body: L.MAX_BODY },
  });
}

async function packsRoute(request, env, parts) {
  const index = await packIndex(env, request);
  if (parts.length === 1) {
    return json(200, Object.assign({ ok: true, now: Math.floor(Date.now() / 1000), building: null, queued: [] }, index));
  }
  if (parts.length === 3 && parts[2] === "rebuild" && request.method === "POST") {
    return fail(403, "cloud_rebuild",
      "В облаке наборы собираются по расписанию в GitHub Actions — запусти workflow «cloud-packs» вручную");
  }
  if (parts.length === 2 && parts[1].endsWith(".json")) {
    // the asset itself would have been served before this code runs: it does not exist
    const name = parts[1].slice(0, -5);
    const entry = index.packs.find((p) => p.name === name);
    if (entry) {
      let msg = "Набор «" + name + "» ещё не собран";
      if (entry.last_error) msg += ": " + entry.last_error;
      return json(404, { ok: false, error: "not_built", message: msg, last_error: entry.last_error || null });
    }
    return fail(404, "no_pack", "Нет такого набора данных: " + name);
  }
  return fail(404, "not_found", "Нет такого адреса");
}

export default {
  async fetch(request, env) {
    if (!BOOT) { STARTED = Date.now(); BOOT = hex(4); }
    const url = new URL(request.url);
    const parts = url.pathname.split("/").filter(Boolean);
    const ip = request.headers.get("CF-Connecting-IP") || "";

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS });
    }
    if (url.pathname === "/health") return health(request, env);
    if (parts[0] === "story" && parts.length <= 2 && request.method === "GET") {
      // the page of a kept story: the asset story.html (assets may answer it as /story, so follow one redirect)
      let r = await env.ASSETS.fetch(new URL("/story.html", request.url));
      if (r.status >= 300 && r.status < 400 && r.headers.get("Location")) r = await env.ASSETS.fetch(new URL(r.headers.get("Location"), request.url));
      return new Response(r.body, { status: r.status, headers: r.headers });
    }
    if (parts[0] === "api" && parts[1] === "stories" && parts.length === 3 && request.method === "GET") {
      const [aRate, aBurst] = limit(env, "api");
      if (!ipAllow(ip, "api", aRate, aBurst)) return fail(429, "too_many", "Слишком много запросов — подожди немного");
      const sid = String(parts[2] || "").toLowerCase();
      if (!STORY.ID_RE.test(sid)) return fail(404, "no_story", "Такой истории нет (или её срок вышел)");
      return env.ROOMS.get(env.ROOMS.idFromName("story:" + sid)).fetch("https://story/__story/get");
    }
    if (parts[0] === "packs") return packsRoute(request, env, parts);

    if (parts[0] === "api" && parts[1] === "rooms") {
      const [aRate, aBurst] = limit(env, "api");
      if (!ipAllow(ip, "api", aRate, aBurst)) {
        return fail(429, "too_many", "Слишком много запросов — подожди немного");
      }
      if (parts.length === 2) {
        if (request.method !== "POST") return fail(404, "not_found", "Нет такого адреса");
        return createRoom(request, env, ip);
      }
      let code;
      try { code = foldCode(decodeURIComponent(parts[2])); } catch (e) { code = ""; }
      // looking a room up / joining it: someone who keeps guessing codes is slowed down
      // (a real phone needs one or two tries)
      const lookup = parts.length === 3 || (parts.length === 4 && parts[3] === "join");
      const [mRate, mBurst] = limit(env, "miss");
      if (lookup && !ipPeek(ip, "miss", mRate, mBurst)) {
        return fail(429, "too_many", "Слишком много неверных кодов — подожди немного");
      }
      if (!validCode(code) || code.length !== CODE_LEN) {
        if (lookup) ipAllow(ip, "miss", mRate, mBurst);
        return fail(404, "no_room", "Комната не найдена");
      }
      if (parts.includes("__test") && env.TEST_HOOKS !== "1") return fail(404, "not_found", "Нет такого адреса");
      const len = parseInt(request.headers.get("Content-Length") || "0", 10);
      if (len > (parts[3] === "send" ? L.MAX_SEND_BODY : L.MAX_BODY)) return fail(413, "too_large", "Слишком большое сообщение");
      // forward with the folded code in the path
      const fwd = new URL(request.url);
      fwd.pathname = "/" + ["api", "rooms", code].concat(parts.slice(3)).join("/");
      const resp = await stubFor(env, code).fetch(new Request(fwd.toString(), request));
      if (lookup && resp.status === 404) ipAllow(ip, "miss", mRate, mBurst);
      return resp;
    }
    return fail(404, "not_found", "Нет такого адреса");
  },
};
