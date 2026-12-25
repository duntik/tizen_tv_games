/* HubProbe service: a Tizen web service (Node.js on the TV) that checks whether the TV can host
 * the party hub. ES5 only (older TVs ship Node 4). build.py pastes explain.js and the phone page
 * above this file. Everything it finds goes to /status (JSON), /report.txt (text for the phone),
 * the TV screen (message port + HTTP) and a log file if any folder is writable. */
"use strict";

var PROBE_VERSION = "{{VERSION}}";
var MAIN_PORT = 8787;
var T0 = Date.now();

function mkBuf(x, enc) { return Buffer.alloc ? Buffer.from(x, enc) : new Buffer(x, enc); }

function safeRequire(name) {
  try { return require(name); } catch (e) { return null; }
}
var http = safeRequire("http");
var https = safeRequire("https");
var os = safeRequire("os");
var fs = safeRequire("fs");
var path = safeRequire("path");
var crypto = safeRequire("crypto");
var dgram = safeRequire("dgram");
var urlmod = safeRequire("url");

var state = {
  probe: PROBE_VERSION,
  startedAt: new Date().toISOString(),
  pid: (typeof process !== "undefined" && process.pid) || null,
  starts: 0,
  requestsFromApps: [],
  env: {},
  tests: [],
  listeners: [],
  lanIps: [],
  phoneUrl: null,
  ticks: 0,
  maxGapMs: 0,
  gaps: [],
  sseClients: 0,
  wsClients: 0,
  requests: 0,
  remoteAddrs: {},
  phones: {},
  ui: {},
  logFile: null,
  log: []
};

function ms() { return Date.now() - T0; }
function clock() { var d = new Date(); return pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds()); }
function pad(n) { return n < 10 ? "0" + n : "" + n; }

var logStream = null;
function log(kind, msg) {
  var e = { t: ms(), at: clock(), kind: kind, msg: msg };
  state.log.push(e);
  if (state.log.length > 400) state.log.shift();
  try { if (logStream) logStream.write(e.at + " [" + kind + "] " + msg + "\n"); } catch (x) {}
  broadcast("log", e);
  portSend({ type: "log", entry: e });
}

function errInfo(e) {
  if (!e) return { code: "ERR", message: "?" };
  var code = e.code || e.name || "ERR";
  if (typeof code === "number") code = e.name || ("E" + code);
  return { code: String(code), message: String(e.message || e), syscall: e.syscall || null, errno: e.errno || null };
}

// One result line. ok: true / false / null (= info, not a pass/fail).
function result(id, title, ok, detail, err) {
  var r = { id: id, title: title, ok: ok, detail: detail || "", t: ms() };
  if (err) { r.code = err.code; r.message = err.message; r.explain = probeExplain(err.code); }
  for (var i = 0; i < state.tests.length; i++) {
    if (state.tests[i].id === id) { state.tests[i] = r; pushResult(r); return r; }
  }
  state.tests.push(r);
  pushResult(r);
  return r;
}
function pushResult(r) {
  if (r.ok === false) bootNote("ОШИБКА " + r.title + ": " + (r.code || "") + " " + (r.message || "") + " " + (r.detail || ""));
  log(r.ok === true ? "ok" : (r.ok === false ? "fail" : "info"),
      r.title + (r.detail ? " — " + r.detail : "") + (r.code ? " [" + r.code + "] " + (r.message || "") : ""));
  broadcast("result", r);
  portSend({ type: "result", result: r });
}

// ------------------------------------------------------------------ Tizen message port to the UI
var uiAppId = null;
var remotePort = null;
function hasTizen() { return typeof tizen !== "undefined" && tizen && tizen.application; }
function portSend(obj) {
  if (!remotePort) return;
  try { remotePort.sendMessage([{ key: "json", value: JSON.stringify(obj) }]); }
  catch (e) { remotePort = null; }
}
function connectPort(appId) {
  if (!hasTizen() || !appId) return;
  try {
    remotePort = tizen.messageport.requestRemoteMessagePort(appId, "HUBPROBE_UI");
    result("svc_port_out", "Служба → экран (message port)", true, "к " + appId);
    portSend({ type: "hello", status: shortStatus() });
  } catch (e) {
    result("svc_port_out", "Служба → экран (message port)", false, "к " + appId, errInfo(e));
  }
}
function listenPort() {
  if (!hasTizen()) return;
  try {
    var lp = tizen.messageport.requestLocalMessagePort("HUBPROBE_SVC");
    lp.addMessagePortListener(function (data) {
      for (var i = 0; i < data.length; i++) {
        if (data[i].key === "cmd") {
          log("info", "Команда по message port: " + data[i].value);
          if (data[i].value === "stop") stopService();
          if (data[i].value === "ping") portSend({ type: "pong", status: shortStatus() });
        }
      }
    });
    result("svc_port_in", "Экран → служба (message port)", true, "порт HUBPROBE_SVC открыт");
  } catch (e) {
    result("svc_port_in", "Экран → служба (message port)", false, "", errInfo(e));
  }
}

function stopService() {
  log("info", "Служба останавливается по команде");
  setTimeout(function () {
    try { if (hasTizen()) tizen.application.getCurrentApplication().exit(); } catch (e) {}
    try { process.exit(0); } catch (e) {}
  }, 300);
}

// ------------------------------------------------------------------ HTTP server
var sseClients = [];
var wsClients = [];

function broadcast(event, obj) {
  if (!sseClients.length && !wsClients.length) return;
  var s = JSON.stringify(obj);
  for (var i = sseClients.length - 1; i >= 0; i--) {
    try { sseClients[i].write("event: " + event + "\ndata: " + s + "\n\n"); } catch (e) { sseClients.splice(i, 1); }
  }
  if (event === "tick") {
    for (var j = wsClients.length - 1; j >= 0; j--) {
      try { wsSend(wsClients[j], JSON.stringify({ event: event, data: obj })); } catch (e) { wsClients.splice(j, 1); }
    }
  }
}

function cors(res, code, type) {
  res.writeHead(code, {
    "Content-Type": type || "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Cache-Control": "no-store"
  });
}
function sendJson(res, obj) { cors(res, 200); res.end(JSON.stringify(obj)); }

function readBody(req, cb) {
  var chunks = [], size = 0;
  req.on("data", function (c) { size += c.length; if (size < 4 * 1024 * 1024) chunks.push(c); });
  req.on("end", function () { cb(Buffer.concat(chunks).toString("utf8"), size); });
  req.on("error", function () { cb("", size); });
}

function shortStatus() {
  return { probe: PROBE_VERSION, node: process.version, ticks: state.ticks, maxGapMs: state.maxGapMs,
           gaps: state.gaps.length, lanIps: state.lanIps, phoneUrl: state.phoneUrl, listeners: state.listeners };
}

function handler(req, res) {
  state.requests++;
  var ip = (req.socket && req.socket.remoteAddress) || "?";
  ip = String(ip).replace(/^::ffff:/, "");
  if (!state.remoteAddrs[ip]) {
    state.remoteAddrs[ip] = 0;
    log("info", "Первый запрос с адреса " + ip + " (" + req.method + " " + req.url + ")");
  }
  state.remoteAddrs[ip]++;
  var u = urlmod ? urlmod.parse(req.url, true) : { pathname: req.url, query: {} };
  var p = u.pathname;

  if (req.method === "OPTIONS") { cors(res, 204); return res.end(); }
  if (p === "/" || p === "/index.html") { cors(res, 200, "text/html; charset=utf-8"); return res.end(PHONE_HTML); }
  if (p === "/explain.js") { cors(res, 200, "application/javascript; charset=utf-8"); return res.end(EXPLAIN_SRC); }
  if (p === "/ping") { cors(res, 200, "text/plain; charset=utf-8"); return res.end("pong " + state.ticks); }
  if (p === "/status") return sendJson(res, statusJson());
  if (p === "/report.txt") { cors(res, 200, "text/plain; charset=utf-8"); return res.end(reportText()); }
  if (p === "/events") return openSse(req, res);
  if (p === "/stop" && req.method === "POST") { sendJson(res, { ok: true }); return stopService(); }
  if (p === "/echo" && req.method === "POST") {
    return readBody(req, function (body, size) { sendJson(res, { ok: true, bytes: size, head: body.slice(0, 40) }); });
  }
  if ((p === "/phone-report" || p === "/ui-report") && req.method === "POST") {
    return readBody(req, function (body) {
      var data = null;
      try { data = JSON.parse(body); } catch (e) { data = { raw: body.slice(0, 2000) }; }
      if (p === "/phone-report") {
        var key = (data && data.id) || ip;
        var first = !state.phones[key];
        data.ip = ip; data.at = clock();
        state.phones[key] = data;
        if (first) log("ok", "Отчёт с телефона " + ip + ": " + ((data && data.summary) || ""));
        broadcast("phone", data);
        portSend({ type: "phone", phone: data });
      } else {
        state.ui = data || {};
        state.ui.at = clock();
      }
      sendJson(res, { ok: true });
    });
  }
  cors(res, 404, "text/plain; charset=utf-8");
  res.end("not found");
}

function openSse(req, res) {
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-store",
    "Connection": "keep-alive",
    "Access-Control-Allow-Origin": "*",
    "X-Accel-Buffering": "no"
  });
  res.write("retry: 2000\n");
  res.write(": " + new Array(2049).join(" ") + "\n\n");     // padding: some stacks buffer the first 2 KB
  res.write("event: hello\ndata: " + JSON.stringify(shortStatus()) + "\n\n");
  sseClients.push(res);
  state.sseClients = sseClients.length;
  req.on("close", function () {
    var i = sseClients.indexOf(res);
    if (i >= 0) sseClients.splice(i, 1);
    state.sseClients = sseClients.length;
  });
}

// ---- minimal WebSocket (text frames, echo + ticks) — just to know whether it works
function wsUpgrade(req, socket) {
  try {
    var key = req.headers["sec-websocket-key"];
    if (!key || !crypto) { socket.destroy(); return; }
    var accept = crypto.createHash("sha1").update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
    socket.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n" +
                 "Sec-WebSocket-Accept: " + accept + "\r\n\r\n");
    wsClients.push(socket);
    state.wsClients = wsClients.length;
    var buf = mkBuf([]);
    socket.on("data", function (d) {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 2) {
        var op = buf[0] & 15, masked = (buf[1] & 128) !== 0, len = buf[1] & 127, off = 2;
        if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
        else if (len === 127) { socket.destroy(); return; }
        var need = off + (masked ? 4 : 0) + len;
        if (buf.length < need) return;
        var payload = buf.slice(off + (masked ? 4 : 0), need);
        if (masked) { var m = buf.slice(off, off + 4); for (var i = 0; i < payload.length; i++) payload[i] ^= m[i & 3]; }
        buf = buf.slice(need);
        if (op === 8) { socket.end(); return; }
        if (op === 9) { socket.write(mkBuf([138, 0])); continue; }
        if (op === 1) wsSend(socket, JSON.stringify({ event: "echo", data: payload.toString("utf8") }));
      }
    });
    var drop = function () {
      var i = wsClients.indexOf(socket);
      if (i >= 0) wsClients.splice(i, 1);
      state.wsClients = wsClients.length;
    };
    socket.on("close", drop);
    socket.on("error", drop);
  } catch (e) {
    log("fail", "WebSocket: " + e.message);
    try { socket.destroy(); } catch (x) {}
  }
}
function wsSend(socket, text) {
  var data = mkBuf(text, "utf8");
  var head = data.length < 126 ? mkBuf([129, data.length]) : mkBuf([129, 126, data.length >> 8, data.length & 255]);
  socket.write(Buffer.concat([head, data]));
}

// ---- listening on several hosts/ports
var LISTEN_PLAN = [
  { host: "0.0.0.0", port: MAIN_PORT, keep: true, why: "главный: вся домашняя сеть" },
  { host: "127.0.0.1", port: 18787, keep: true, why: "запасной: только сам телевизор" },
  { host: "0.0.0.0", port: 0, keep: true, why: "любой свободный порт" },
  { host: null, port: 8080, keep: false, why: "без адреса (как по умолчанию)" },
  { host: "::", port: 18789, keep: false, why: "IPv6" },
  { host: "0.0.0.0", port: 80, keep: false, why: "низкий порт 80 (ожидаем отказ)" }
];

function tryListen(plan, cb) {
  if (!http) return cb(errInfo({ code: "MODULE_MISSING", message: "нет модуля http" }));
  var srv = http.createServer(handler);
  var done = false;
  srv.on("error", function (e) { if (!done) { done = true; cb(errInfo(e)); } });
  var ok = function () {
    if (done) return;
    done = true;
    var a = srv.address();
    if (plan.keep) srv.on("upgrade", wsUpgrade);
    else srv.close();
    cb(null, a);
  };
  try {
    if (plan.host === null) srv.listen(plan.port, ok);
    else srv.listen(plan.port, plan.host, ok);
  } catch (e) { if (!done) { done = true; cb(errInfo(e)); } }
}

function runListenPlan(i, done) {
  if (i >= LISTEN_PLAN.length) return done();
  var plan = LISTEN_PLAN[i];
  var label = "Открыть порт " + (plan.host === null ? "*" : plan.host) + ":" + (plan.port || "любой");
  tryListen(plan, function (err, addr) {
    if (err) {
      var expected = plan.port === 80 || plan.host === "::";
      result("listen_" + i, label, expected ? null : false, plan.why + (expected ? " (провал здесь не страшен)" : ""), err);
    } else {
      if (plan.keep) state.listeners.push({ host: plan.host, port: addr.port });
      result("listen_" + i, label, true, plan.why + " → слушает " + addr.address + ":" + addr.port + (plan.keep ? "" : " (закрыт после проверки)"));
    }
    runListenPlan(i + 1, done);
  });
}

// ------------------------------------------------------------------ other checks
function checkEnv() {
  var env = state.env;
  env.node = process.version;
  var v = process.versions || {};
  env.versions = { v8: v.v8, uv: v.uv, openssl: v.openssl, http_parser: v.http_parser || v.llhttp };
  env.platform = process.platform;
  env.arch = process.arch;
  env.pid = process.pid;
  try { env.uid = process.getuid ? process.getuid() : null; } catch (e) { env.uid = "?"; }
  try { env.cwd = process.cwd(); } catch (e) { env.cwd = "?"; }
  env.dirname = typeof __dirname !== "undefined" ? __dirname : null;
  env.execPath = process.execPath;
  try { env.memoryMB = Math.round(process.memoryUsage().rss / 1048576); } catch (e) {}
  try { env.tmpdir = os.tmpdir(); env.hostname = os.hostname(); env.totalMemMB = Math.round(os.totalmem() / 1048576); env.cpus = os.cpus().length; } catch (e) {}
  env.home = process.env.HOME || null;
  env.tizen = hasTizen();
  if (hasTizen()) {
    try { env.appId = tizen.application.getCurrentApplication().appInfo.id; } catch (e) { env.appId = "? " + e.message; }
    try { env.platformVersion = tizen.systeminfo.getCapability("http://tizen.org/feature/platform.version"); } catch (e) {}
  }
  result("env", "Node.js в службе", true, process.version + ", " + process.platform + "/" + process.arch +
         (env.uid !== null ? ", uid " + env.uid : "") + (env.platformVersion ? ", Tizen " + env.platformVersion : ""));

  var mods = ["http", "https", "net", "os", "fs", "path", "crypto", "dgram", "zlib", "events", "url", "child_process"];
  var missing = [];
  for (var i = 0; i < mods.length; i++) if (!safeRequire(mods[i])) missing.push(mods[i]);
  result("modules", "Модули Node.js", missing.length === 0 ? true : (missing.length === 1 && missing[0] === "child_process" ? true : false),
         missing.length ? "нет: " + missing.join(", ") : "все нужные есть",
         missing.length && !(missing.length === 1 && missing[0] === "child_process") ? { code: "MODULE_MISSING", message: missing.join(", ") } : null);
}

function checkInterfaces() {
  var list = [];
  try {
    var ifs = os.networkInterfaces();
    for (var name in ifs) {
      if (!ifs.hasOwnProperty(name)) continue;
      for (var k = 0; k < ifs[name].length; k++) {
        var a = ifs[name][k];
        var fam = String(a.family);
        list.push(name + " " + a.address + (a.internal ? " (внутр.)" : ""));
        if ((fam === "IPv4" || fam === "4") && !a.internal && a.address.indexOf("169.254.") !== 0) state.lanIps.push(a.address);
      }
    }
    state.env.interfaces = list;
    if (state.lanIps.length) result("lan_ip", "Адрес телевизора в сети", true, state.lanIps.join(", "));
    else result("lan_ip", "Адрес телевизора в сети", false, list.join("; "), { code: "NO_LAN_IP", message: "" });
  } catch (e) {
    result("lan_ip", "Адрес телевизора в сети", false, "", errInfo(e));
  }
}

function checkFs(done) {
  if (!fs || !path) { result("fs", "Запись файлов", false, "", { code: "MODULE_MISSING", message: "fs/path" }); return done(); }
  var cands = [];
  var add = function (label, p) { if (p && cands.every(function (c) { return c.p !== p; })) cands.push({ label: label, p: p }); };
  try { add("tmpdir", os.tmpdir()); } catch (e) {}
  add("HOME", process.env.HOME);
  add("TMPDIR", process.env.TMPDIR);
  try { add("cwd", process.cwd()); } catch (e) {}
  if (typeof __dirname !== "undefined") {
    add("папка службы", __dirname);
    add("data приложения", path.resolve(__dirname, "..", "..", "data"));
    add("shared/data", path.resolve(__dirname, "..", "..", "shared", "data"));
    add("shared/trusted", path.resolve(__dirname, "..", "..", "shared", "trusted"));
  }
  add("/tmp", "/tmp");
  var okDirs = [], bad = [];
  for (var i = 0; i < cands.length; i++) {
    var f = path.join(cands[i].p, "hubprobe-test.txt");
    try {
      fs.writeFileSync(f, "hubprobe " + new Date().toISOString());
      fs.readFileSync(f);
      okDirs.push(cands[i].label + " = " + cands[i].p);
      if (!state.logFile) state.logFile = path.join(cands[i].p, "hubprobe-log.txt");
    } catch (e) {
      bad.push(cands[i].label + ": " + (e.code || e.message));
    }
  }
  state.env.writable = okDirs;
  state.env.notWritable = bad;
  if (okDirs.length) {
    result("fs", "Запись файлов (для сохранения игры)", true, okDirs[0] + (okDirs.length > 1 ? " и ещё " + (okDirs.length - 1) : ""));
    try {
      logStream = fs.createWriteStream(state.logFile, { flags: "a" });
      logStream.write("\n===== HubProbe " + PROBE_VERSION + " start " + new Date().toISOString() + "\n");
    } catch (e) {}
  } else {
    result("fs", "Запись файлов (для сохранения игры)", false, bad.join("; "), { code: "EACCES", message: "никуда нельзя писать" });
  }
  done();
}

function fetchCheck(id, title, mod, url, done) {
  if (!mod) { result(id, title, false, url, { code: "MODULE_MISSING", message: "" }); return done(); }
  var finished = false;
  var t = Date.now();
  var fin = function (ok, detail, err) { if (finished) return; finished = true; result(id, title, ok, detail, err); done(); };
  try {
    var opts = urlmod.parse(url);
    opts.headers = { "User-Agent": "HubProbe/" + PROBE_VERSION };
    var req = mod.get(opts, function (res) {
      res.on("data", function () {});
      res.on("end", function () {});
      fin(res.statusCode < 400, "HTTP " + res.statusCode + " за " + (Date.now() - t) + " мс", res.statusCode < 400 ? null : { code: "HTTP" + res.statusCode, message: "" });
    });
    req.on("error", function (e) { fin(false, url, errInfo(e)); });
    req.setTimeout(9000, function () { req.abort(); fin(false, url, { code: "TIMEOUT", message: "9 с" }); });
  } catch (e) { fin(false, url, errInfo(e)); }
}

function checkInternet(done) {
  fetchCheck("net_http", "Интернет из службы (http)", http, "http://neverssl.com/", function () {
    fetchCheck("net_https", "Интернет из службы (https, Википедия)", https,
               "https://www.wikidata.org/w/api.php?action=query&meta=siteinfo&format=json", function () {
      fetchCheck("net_https2", "Интернет из службы (https, GitHub)", https, "https://api.github.com/", done);
    });
  });
}

function checkUdp(done) {
  if (!dgram) { result("udp", "UDP (автопоиск в сети)", null, "", { code: "MODULE_MISSING", message: "dgram" }); return done(); }
  var finished = false;
  var fin = function (ok, detail, err) { if (finished) return; finished = true; result("udp", "UDP (автопоиск в сети)", ok, detail, err); try { sock.close(); } catch (e) {} done(); };
  var sock;
  try {
    sock = dgram.createSocket("udp4");
    sock.on("error", function (e) { fin(null, "не обязательно", errInfo(e)); });
    sock.on("message", function () { fin(true, "приём и отправка широковещательных пакетов работают"); });
    sock.bind(18788, function () {
      try {
        sock.setBroadcast(true);
        sock.send(mkBuf("hubprobe"), 0, 8, 18788, "255.255.255.255", function (e) {
          if (e) fin(null, "порт открыт, отправка не прошла", errInfo(e));
        });
      } catch (e) { fin(null, "порт открыт, широковещание запрещено", errInfo(e)); }
      setTimeout(function () { fin(null, "порт открыт, свой пакет не вернулся (не страшно)"); }, 2500);
    });
  } catch (e) { fin(null, "", errInfo(e)); }
}

// ------------------------------------------------------------------ heartbeat (detects freezing)
var lastBeat = Date.now();
function heartbeat() {
  var n = Date.now(), gap = n - lastBeat;
  lastBeat = n;
  state.ticks++;
  if (gap > state.maxGapMs) state.maxGapMs = gap;
  if (gap > 2500) {
    state.gaps.push({ at: clock(), gapMs: gap });
    log("warn", "Служба стояла " + Math.round(gap / 1000) + " с (таймеры не шли — была заморожена)");
  }
  broadcast("tick", { tick: state.ticks, at: clock(), gapMs: gap, sse: sseClients.length });
}

// ------------------------------------------------------------------ status / report
function statusJson() {
  return {
    probe: PROBE_VERSION, startedAt: state.startedAt, uptimeS: Math.round(ms() / 1000), now: clock(),
    starts: state.starts, requestsFromApps: state.requestsFromApps,
    env: state.env, tests: state.tests, listeners: state.listeners, lanIps: state.lanIps, phoneUrl: state.phoneUrl,
    ticks: state.ticks, maxGapMs: state.maxGapMs, gaps: state.gaps, sseClients: sseClients.length, wsClients: wsClients.length,
    requests: state.requests, remoteAddrs: state.remoteAddrs, phones: state.phones, ui: state.ui, logFile: state.logFile,
    log: state.log.slice(-120)
  };
}

function mark(ok) { return ok === true ? "[OK]  " : (ok === false ? "[FAIL]" : "[info]"); }
function reportText() {
  var L = [];
  L.push("HubProbe " + PROBE_VERSION + " — отчёт " + new Date().toISOString());
  L.push("Служба работает " + Math.round(ms() / 1000) + " с, запусков: " + state.starts + ", тиков: " + state.ticks +
         ", самая длинная пауза таймера: " + state.maxGapMs + " мс");
  L.push("Адрес для телефонов: " + (state.phoneUrl || "нет"));
  L.push("");
  L.push("== Служба (Node.js) ==");
  for (var i = 0; i < state.tests.length; i++) {
    var r = state.tests[i];
    L.push(mark(r.ok) + " " + r.title + (r.detail ? ": " + r.detail : ""));
    if (r.code) L.push("        код " + r.code + (r.message ? " (" + r.message + ")" : "") + " — " + r.explain);
  }
  L.push("");
  L.push("== Экран телевизора ==");
  var ui = state.ui || {};
  if (ui.results && ui.results.length) {
    for (var j = 0; j < ui.results.length; j++) {
      var u = ui.results[j];
      L.push(mark(u.ok) + " " + u.title + (u.detail ? ": " + u.detail : ""));
      if (u.code) L.push("        код " + u.code + (u.message ? " (" + u.message + ")" : "") + " — " + probeExplain(u.code));
    }
    if (ui.lifecycle && ui.lifecycle.length) L.push("  события экрана: " + ui.lifecycle.join("; "));
  } else L.push("(экран ещё не прислал результаты)");
  L.push("");
  L.push("== Телефоны ==");
  var any = false;
  for (var k in state.phones) {
    if (!state.phones.hasOwnProperty(k)) continue;
    any = true;
    var ph = state.phones[k];
    L.push("Телефон " + ph.ip + " (" + (ph.ua || "?") + "), отчёт в " + ph.at);
    var rs = ph.results || [];
    for (var m = 0; m < rs.length; m++) {
      L.push("  " + mark(rs[m].ok) + " " + rs[m].title + (rs[m].detail ? ": " + rs[m].detail : ""));
      if (rs[m].code) L.push("          код " + rs[m].code + " — " + probeExplain(rs[m].code));
    }
    if (ph.timeline && ph.timeline.length) L.push("  связь: " + ph.timeline.join("; "));
  }
  if (!any) L.push("(телефоны ещё не подключались)");
  L.push("");
  L.push("== Паузы службы (заморозка) ==");
  if (!state.gaps.length) L.push("не было");
  for (var g = 0; g < state.gaps.length; g++) L.push(state.gaps[g].at + " — стояла " + Math.round(state.gaps[g].gapMs / 1000) + " с");
  L.push("");
  L.push("== Окружение ==");
  L.push(JSON.stringify(state.env, null, 1));
  L.push("Запросы по адресам: " + JSON.stringify(state.remoteAddrs));
  L.push("Кто запускал службу: " + JSON.stringify(state.requestsFromApps));
  L.push("");
  L.push("== Журнал службы (последние 80) ==");
  var lg = state.log.slice(-80);
  for (var n = 0; n < lg.length; n++) L.push(lg[n].at + " [" + lg[n].kind + "] " + lg[n].msg);
  return L.join("\n");
}

// ------------------------------------------------------------------ lifecycle
var started = false;
function start() {
  if (started) return;
  started = true;
  state.starts++;
  if (typeof process !== "undefined" && process.on) {
    process.on("uncaughtException", function (e) {
      result("crash_" + ms(), "Непойманная ошибка в службе", false, String(e && e.stack || e).slice(0, 300), errInfo(e));
    });
  }
  log("info", "Служба запущена, Node " + process.version);
  bootNote("start(): проверки пошли");
  listenPort();
  checkEnv();
  checkInterfaces();
  setInterval(heartbeat, 1000);
  runListenPlan(0, function () {
    var lan = null;
    for (var i = 0; i < state.listeners.length; i++) {
      if (state.listeners[i].host !== "127.0.0.1") { lan = state.listeners[i]; break; }
    }
    if (lan && state.lanIps.length) {
      state.phoneUrl = "http://" + state.lanIps[0] + ":" + lan.port + "/";
      result("phone_url", "Адрес для телефонов", true, state.phoneUrl);
    } else {
      result("phone_url", "Адрес для телефонов", false, "", { code: lan ? "NO_LAN_IP" : "NO_LAN_LISTENER", message: "" });
    }
    bootNote("порты: " + JSON.stringify(state.listeners) + ", адрес для телефонов " + state.phoneUrl);
    portSend({ type: "ready", status: shortStatus() });
    checkFs(function () {
      checkUdp(function () {
        checkInternet(function () {
          log("info", "Проверки службы закончены");
          portSend({ type: "done", status: shortStatus() });
          broadcast("done", shortStatus());
        });
      });
    });
  });
}

function noteRequest() {
  if (!hasTizen()) return;
  try {
    var rac = tizen.application.getCurrentApplication().getRequestedAppControl();
    var caller = rac && rac.callerAppId;
    state.requestsFromApps.push({ at: clock(), caller: caller || "?" });
    log("info", "Запрос на запуск службы от " + (caller || "?"));
    if (caller && caller !== uiAppId) { uiAppId = caller; connectPort(caller); }
    else if (caller) portSend({ type: "hello", status: shortStatus() });
  } catch (e) {
    log("warn", "getRequestedAppControl: " + e.message);
  }
}

module.exports.onStart = function () {
  bootNote("onStart вызван");
  try { start(); bootNote("start() прошёл"); } catch (e) { bootNote("start() упал: " + (e && e.stack || e)); }
};
module.exports.onRequest = function () {
  bootNote("onRequest вызван");
  try { start(); noteRequest(); } catch (e) { bootNote("onRequest упал: " + (e && e.stack || e)); }
};
module.exports.onExit = function () {
  bootNote("onExit: система закрывает службу");
  log("info", "Система завершает службу (onExit)");
  try { if (logStream) logStream.end(); } catch (e) {}
};

// Outside the TV (tests on a computer): `node service.js` starts right away.
if (typeof require !== "undefined" && require.main === module) start();
