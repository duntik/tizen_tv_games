/* HubProbe — TV screen. ES5. Starts the Node.js service, then checks every way of talking to it
 * and shows each result with its error code and an explanation (explain.js). */
(function () {
  "use strict";
  var MODE = window.PROBE_MODE || "own";          // "own": the service is in this package; "client": someone else's
  var TARGET = window.PROBE_TARGET || "";         // service id when MODE == "client"
  var VERSION = window.PROBE_VERSION || "?";
  var PORTS = [8787, 18787];
  var HAS_TIZEN = typeof tizen !== "undefined" && !!tizen.application;

  var $ = function (id) { return document.getElementById(id); };
  function clock() { var d = new Date(); return [d.getHours(), d.getMinutes(), d.getSeconds()].map(function (n) { return n < 10 ? "0" + n : n; }).join(":"); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]; }); }
  function errOf(e) { return { code: (e && (e.name || e.code)) || "ERR", message: (e && e.message) || String(e) }; }

  var uiResults = [];
  var svcResults = [];
  var lifecycle = [];
  var portMsgs = 0;
  var base = null;               // "http://127.0.0.1:8787" once found
  var status = null;
  var lastStartedAt = null;
  var aliveOk = null;
  var appId = "browser", pkgId = "HubProbe01", serviceId = TARGET;

  // ---------------------------------------------------------------- results on screen
  function setUi(id, title, ok, detail, err) {
    var r = { id: id, title: title, ok: ok, detail: detail || "" };
    if (err) { r.code = err.code; r.message = err.message || ""; }
    var found = false;
    for (var i = 0; i < uiResults.length; i++) if (uiResults[i].id === id) { uiResults[i] = r; found = true; }
    if (!found) uiResults.push(r);
    renderChecks();
    scheduleUiReport();
  }
  function setSvc(r) {
    var found = false;
    for (var i = 0; i < svcResults.length; i++) if (svcResults[i].id === r.id) { svcResults[i] = r; found = true; }
    if (!found) svcResults.push(r);
    renderChecks();
  }
  function rowHtml(r) {
    var cls = r.ok === true ? "ok" : (r.ok === false ? "fail" : (r.ok === "wait" ? "wait" : "info"));
    var icon = r.ok === true ? "✅" : (r.ok === false ? "❌" : (r.ok === "wait" ? "⏳" : "ℹ️"));
    var h = '<div class="row ' + cls + '"><span class="s">' + icon + " " + esc(r.title) + "</span>";
    if (r.detail) h += ' <span class="d">— ' + esc(r.detail) + "</span>";
    if (r.code) h += '<div class="why">Код ' + esc(r.code) + (r.message ? " (" + esc(String(r.message).slice(0, 120)) + ")" : "") + ": " + esc(probeExplain(r.code)) + "</div>";
    return h + "</div>";
  }
  function renderChecks() {
    var h = "";
    for (var i = 0; i < uiResults.length; i++) h += rowHtml(uiResults[i]);
    $("uiChecks").innerHTML = h;
    if (svcResults.length) {
      h = "";
      for (var j = 0; j < svcResults.length; j++) h += rowHtml(svcResults[j]);
      $("svcChecks").innerHTML = h;
    }
  }

  // ---------------------------------------------------------------- HTTP helper
  function req(method, url, body, timeout, cb) {
    var x = new XMLHttpRequest(), t0 = Date.now(), done = false;
    var fin = function (err, st, text) { if (done) return; done = true; cb(err, st, text, Date.now() - t0); };
    try {
      x.open(method, url, true);
      x.timeout = timeout;
      x.onload = function () { fin(x.status >= 400 ? { code: "HTTP" + x.status, message: "" } : (x.status === 0 ? { code: "XHR0", message: "" } : null), x.status, x.responseText); };
      x.onerror = function () { fin({ code: "XHR0", message: "" }, 0, ""); };
      x.ontimeout = function () { fin({ code: "TIMEOUT", message: timeout + " мс" }, 0, ""); };
      if (body !== null) x.setRequestHeader("Content-Type", "application/json");
      x.send(body);
    } catch (e) { fin(errOf(e), 0, ""); }
  }

  // ---------------------------------------------------------------- steps
  var steps = [];
  function next() { var s = steps.shift(); if (s) setTimeout(s, 30); }

  steps.push(function platform() {
    if (!HAS_TIZEN) {
      setUi("platform", "Телевизор (Tizen)", false, "открыто в браузере: " + navigator.userAgent.slice(0, 60), { code: "NO_TIZEN" });
      $("meta").textContent = "v" + VERSION + " · браузер";
      return next();
    }
    var info = [];
    try {
      var app = tizen.application.getCurrentApplication();
      appId = app.appInfo.id; pkgId = app.appInfo.packageId;
    } catch (e) { info.push("appInfo: " + e.message); }
    if (MODE === "own") serviceId = pkgId + ".service";
    var ver = "?", model = "?";
    try { ver = tizen.systeminfo.getCapability("http://tizen.org/feature/platform.version"); } catch (e) {}
    try { model = tizen.systeminfo.getCapability("http://tizen.org/system/model_name"); } catch (e) {}
    $("meta").textContent = "v" + VERSION + " · " + appId + " · " + (MODE === "own" ? "служба в этом пакете" : "чужая служба " + TARGET) + " · Tizen " + ver;
    setUi("platform", "Телевизор", true, "Tizen " + ver + ", модель " + model + ", приложение " + appId);
    next();
  });

  steps.push(function registered() {
    if (!HAS_TIZEN) return next();
    try {
      var ai = tizen.application.getAppInfo(serviceId);
      setUi("registered", "Служба установлена в телевизор", true, serviceId + " («" + ai.name + "»)");
    } catch (e) {
      setUi("registered", "Служба установлена в телевизор", false, serviceId, errOf(e));
    }
    next();
  });

  steps.push(function running() {
    if (!HAS_TIZEN) return next();
    tizen.application.getAppsContext(function (list) {
      var found = false;
      for (var i = 0; i < list.length; i++) if (list[i].appId === serviceId) found = true;
      setUi("running", "Служба уже работала до запуска экрана", null, found ? "да (её запускали раньше)" : "нет, запускаем сейчас");
      next();
    }, function (e) {
      setUi("running", "Служба уже работала до запуска экрана", null, "не удалось узнать", errOf(e));
      next();
    });
  });

  steps.push(function localPort() {
    if (!HAS_TIZEN) return next();
    try {
      var lp = tizen.messageport.requestLocalMessagePort("HUBPROBE_UI");
      lp.addMessagePortListener(onPortMessage);
      setUi("port_in", "Канал «служба → экран» открыт", true, "message port HUBPROBE_UI");
    } catch (e) {
      setUi("port_in", "Канал «служба → экран» открыт", false, "", errOf(e));
    }
    next();
  });

  // launch: (1) launchAppControl with the service operation — what TizenBrew does; (2) application.launch
  steps.push(function launch() {
    if (!HAS_TIZEN) { setUi("launch1", "Запуск службы", null, "в браузере пропускаем: ищем службу на 127.0.0.1"); return findService(8000, function () { next(); }); }
    setUi("launch1", "Запуск службы (способ 1: appcontrol service)", "wait");
    try {
      tizen.application.launchAppControl(
        new tizen.ApplicationControl("http://tizen.org/appcontrol/operation/service"), serviceId,
        function () {
          setUi("launch1", "Запуск службы (способ 1: appcontrol service)", true, "телевизор принял запрос");
          findService(12000, afterLaunch1);
        },
        function (e) {
          setUi("launch1", "Запуск службы (способ 1: appcontrol service)", false, "", errOf(e));
          afterLaunch1(false);
        });
    } catch (e) {
      setUi("launch1", "Запуск службы (способ 1: appcontrol service)", false, "исключение", errOf(e));
      afterLaunch1(false);
    }
    function afterLaunch1(found) {
      if (found) return next();
      setUi("launch2", "Запуск службы (способ 2: application.launch)", "wait");
      try {
        tizen.application.launch(serviceId, function () {
          setUi("launch2", "Запуск службы (способ 2: application.launch)", true, "телевизор принял запрос");
          findService(12000, function () { next(); });
        }, function (e) {
          setUi("launch2", "Запуск службы (способ 2: application.launch)", false, "", errOf(e));
          findService(4000, function () { next(); });
        });
      } catch (e) {
        setUi("launch2", "Запуск службы (способ 2: application.launch)", false, "исключение", errOf(e));
        next();
      }
    }
  });

  // poll 127.0.0.1 on both ports until the service answers
  function findService(maxMs, cb) {
    var t0 = Date.now(), lastErr = null;
    setUi("loopback", "Экран → служба по HTTP (127.0.0.1)", "wait", "ищем…");
    (function tryPorts(i) {
      if (i >= PORTS.length) {
        if (Date.now() - t0 > maxMs) {
          setUi("loopback", "Экран → служба по HTTP (127.0.0.1)", false, "порты " + PORTS.join(", ") + ", ждали " + Math.round(maxMs / 1000) + " с", lastErr);
          return cb(false);
        }
        return setTimeout(function () { tryPorts(0); }, 600);
      }
      var b = "http://127.0.0.1:" + PORTS[i];
      req("GET", b + "/ping", null, 1500, function (err, st, text, t) {
        if (!err) {
          base = b;
          setUi("loopback", "Экран → служба по HTTP (127.0.0.1)", true, "порт " + PORTS[i] + ", ответ за " + t + " мс, через " + Math.round((Date.now() - t0) / 1000) + " с после запуска");
          return cb(true);
        }
        lastErr = err;
        tryPorts(i + 1);
      });
    })(0);
  }

  steps.push(function firstStatus() {
    if (!base) return next();
    pollStatus(function () { next(); });
  });

  steps.push(function lanSelf() {
    if (!status || !status.lanIps || !status.lanIps.length) {
      setUi("lan_self", "Экран → служба через адрес в сети", null, "нет адреса — пропускаем");
      return next();
    }
    var port = 8787;
    for (var i = 0; i < (status.listeners || []).length; i++) if (status.listeners[i].host !== "127.0.0.1") { port = status.listeners[i].port; break; }
    var u = "http://" + status.lanIps[0] + ":" + port + "/ping";
    req("GET", u, null, 4000, function (err, st, text, t) {
      setUi("lan_self", "Экран → служба через адрес в сети", !err, (err ? u : u.replace("/ping", "") + " за " + t + " мс"), err);
      next();
    });
  });

  steps.push(function sse() {
    if (!base) return next();
    if (!window.EventSource) { setUi("sse", "Поток событий SSE (экран)", false, "", { code: "NO_EVENTSOURCE" }); return next(); }
    var got = 0, t0 = Date.now(), done = false, es;
    var fin = function (ok, detail, err) { if (done) return; done = true; try { es.close(); } catch (e) {} setUi("sse", "Поток событий SSE (экран)", ok, detail, err); next(); };
    try {
      es = new EventSource(base + "/events");
      es.addEventListener("tick", function () { got++; if (got >= 3) fin(true, "3 тика за " + (Date.now() - t0) + " мс"); });
      es.onerror = function () { if (got === 0) fin(false, "", { code: "SSE_FAIL" }); };
      setTimeout(function () { fin(false, "за 8 с тиков: " + got, { code: got ? "TIMEOUT" : "SSE_FAIL" }); }, 8000);
    } catch (e) { fin(false, "", errOf(e)); }
  });

  steps.push(function ws() {
    if (!base) return next();
    if (!window.WebSocket) { setUi("ws", "WebSocket (экран, не обязателен)", null, "", { code: "NO_WEBSOCKET" }); return next(); }
    var done = false, t0 = Date.now(), sock;
    var fin = function (ok, detail, err) { if (done) return; done = true; try { sock.close(); } catch (e) {} setUi("ws", "WebSocket (экран, не обязателен)", ok, detail, err); next(); };
    try {
      sock = new WebSocket(base.replace("http", "ws") + "/ws");
      sock.onopen = function () { sock.send("tv"); };
      sock.onmessage = function (e) { if (String(e.data).indexOf("echo") >= 0) fin(true, "эхо за " + (Date.now() - t0) + " мс"); };
      sock.onerror = function () { fin(null, "", { code: "WS_FAIL" }); };
      setTimeout(function () { fin(null, "нет ответа за 5 с", { code: "WS_FAIL" }); }, 5000);
    } catch (e) { fin(null, "", errOf(e)); }
  });

  steps.push(function portCheck() {
    if (!HAS_TIZEN) return next();
    // give the service a moment to talk back over the message port
    setTimeout(function () {
      setUi("port_msgs", "Сообщения от службы по message port", portMsgs > 0 ? true : (base ? null : false),
            "получено " + portMsgs + (portMsgs ? "" : (base ? " (не страшно: HTTP работает)" : "")));
      try {
        var rp = tizen.messageport.requestRemoteMessagePort(serviceId, "HUBPROBE_SVC");
        rp.sendMessage([{ key: "cmd", value: "ping" }]);
        setUi("port_out", "Канал «экран → служба»", true, "команда ping отправлена");
      } catch (e) {
        setUi("port_out", "Канал «экран → служба»", base ? null : false, "", errOf(e));
      }
      next();
    }, 1500);
  });

  steps.push(function done() {
    setUi("done", "Проверки экрана закончены", null, base ? "дальше — телефон по QR-коду справа" : "служба не отвечает по HTTP — пришлите фото экрана");
    setInterval(function () { if (base) pollStatus(); }, 2000);
    if (!base) setInterval(function () { findService(3000, function (ok) { if (ok) pollStatus(); }); }, 15000);
    next();
  });

  // ---------------------------------------------------------------- live data from the service
  function onPortMessage(data) {
    portMsgs++;
    for (var i = 0; i < data.length; i++) {
      if (data[i].key !== "json") continue;
      var m = null;
      try { m = JSON.parse(data[i].value); } catch (e) { continue; }
      if (m.type === "result" && m.result) setSvc(m.result);
      if (m.status && m.status.phoneUrl) showQr(m.status.phoneUrl);
      if (m.type === "phone") pollStatus();
    }
  }

  function pollStatus(cb) {
    req("GET", base + "/status", null, 4000, function (err, st, text) {
      if (err) {
        if (aliveOk !== false) lifecycle.push(clock() + " служба перестала отвечать (" + err.code + ")");
        aliveOk = false;
        renderAlive(false, err);
        if (cb) cb();
        return;
      }
      try { status = JSON.parse(text); } catch (e) { if (cb) cb(); return; }
      if (aliveOk === false) lifecycle.push(clock() + " служба снова отвечает");
      aliveOk = true;
      if (lastStartedAt && status.startedAt !== lastStartedAt) lifecycle.push(clock() + " служба перезапустилась");
      lastStartedAt = status.startedAt;
      for (var i = 0; i < (status.tests || []).length; i++) setSvc(status.tests[i]);
      if (status.phoneUrl) showQr(status.phoneUrl);
      renderPhones();
      renderAlive(true);
      if (cb) cb();
    });
  }

  var qrShown = null;
  function showQr(url) {
    if (qrShown === url) return;
    qrShown = url;
    try {
      var code = qrcode(0, "M");
      code.addData(url, "Byte");
      code.make();
      $("qr").innerHTML = code.createSvgTag(8, 2);
    } catch (e) {
      $("qr").innerHTML = '<div class="fail">QR не нарисовался: ' + esc(e.message) + "</div>";
    }
    $("url").textContent = url;
  }

  function renderPhones() {
    var h = "", any = false;
    var ph = status.phones || {};
    for (var k in ph) {
      if (!ph.hasOwnProperty(k)) continue;
      any = true;
      var p = ph[k];
      h += '<div><span class="ok">📱 ' + esc(p.ip) + "</span> — " + esc(p.summary || "") + " (" + esc(p.at) + ")";
      var rs = p.results || [];
      for (var i = 0; i < rs.length; i++) {
        if (rs[i].ok === false) h += '<div class="fail">❌ ' + esc(rs[i].title) + " [" + esc(rs[i].code || "") + "]</div>";
      }
      if (p.timeline && p.timeline.length) h += "<div>" + esc(p.timeline.slice(-3).join("; ")) + "</div>";
      h += "</div>";
    }
    if (any) $("phones").innerHTML = h;
  }

  function renderAlive(ok, err) {
    var h = "";
    if (ok && status) {
      h += '<div class="ok">● Отвечает. Работает ' + status.uptimeS + " с, тиков " + status.ticks + "</div>";
      h += "<div>Самая длинная пауза таймера: " + status.maxGapMs + " мс" + (status.gaps.length ? ", заморозок: " + status.gaps.length : ", заморозок не было") + "</div>";
      for (var i = Math.max(0, status.gaps.length - 3); i < status.gaps.length; i++) {
        h += '<div class="fail">❄ ' + esc(status.gaps[i].at) + " стояла " + Math.round(status.gaps[i].gapMs / 1000) + " с</div>";
      }
      h += "<div>SSE-подключений: " + status.sseClients + ", запросов всего: " + status.requests + "</div>";
    } else {
      h += '<div class="fail">● Не отвечает' + (err ? " (" + esc(err.code) + ")" : "") + "</div>";
    }
    if (lifecycle.length) h += "<div>" + esc(lifecycle.slice(-4).join("; ")) + "</div>";
    $("alive").innerHTML = h;
  }

  // ---------------------------------------------------------------- report the screen's results to the service
  var reportTimer = null;
  function scheduleUiReport() {
    if (reportTimer || !base) return;
    reportTimer = setTimeout(function () {
      reportTimer = null;
      req("POST", base + "/ui-report", JSON.stringify({ appId: appId, mode: MODE, ua: navigator.userAgent, results: uiResults, lifecycle: lifecycle }), 4000, function () {});
    }, 800);
  }
  setInterval(scheduleUiReport, 10000);

  document.addEventListener("visibilitychange", function () {
    lifecycle.push(clock() + (document.hidden ? " экран свёрнут" : " экран снова виден"));
    if (!document.hidden && base) pollStatus(scheduleUiReport);
  });

  // ---------------------------------------------------------------- remote control
  var btns = Array.prototype.slice.call(document.querySelectorAll(".btn"));
  var focus = 0;
  function paintFocus() { for (var i = 0; i < btns.length; i++) btns[i].className = "btn" + (i === focus ? " focus" : ""); }
  paintFocus();
  var reportOpen = false;

  function act(name) {
    if (name === "report") openReport();
    if (name === "rerun") location.reload();
    if (name === "exit") exitApp();
    if (name === "stop") {
      if (base) req("POST", base + "/stop", "{}", 3000, function () {});
      try { tizen.messageport.requestRemoteMessagePort(serviceId, "HUBPROBE_SVC").sendMessage([{ key: "cmd", value: "stop" }]); } catch (e) {}
      lifecycle.push(clock() + " попросили службу остановиться");
      setTimeout(function () { pollStatus(); }, 2500);
    }
  }
  function openReport() {
    reportOpen = true;
    $("reportView").hidden = false;
    $("reportText").textContent = "Загружаю…";
    if (!base) {
      $("reportText").textContent = "Служба не отвечает по HTTP, поэтому полного отчёта нет. Сфотографируйте главный экран.\n\n" +
        uiResults.map(function (r) { return (r.ok === true ? "[OK] " : r.ok === false ? "[FAIL] " : "[info] ") + r.title + " " + (r.detail || "") + (r.code ? " код " + r.code + " " + (r.message || "") : ""); }).join("\n");
      return;
    }
    req("GET", base + "/report.txt", null, 6000, function (err, st, text) {
      $("reportText").textContent = err ? "Не получилось: " + err.code + " — " + probeExplain(err.code) : text;
      $("reportView").scrollTop = 0;
    });
  }
  function exitApp() {
    try { tizen.application.getCurrentApplication().exit(); } catch (e) { window.close(); }
  }

  if (HAS_TIZEN && tizen.tvinputdevice) {
    try { tizen.tvinputdevice.registerKeyBatch(["ColorF0Red", "ColorF1Green"]); } catch (e) {}
  }
  document.addEventListener("keydown", function (e) {
    var k = e.keyCode;
    if (k === 10009 || k === 8 || k === 27) {               // Back
      e.preventDefault();
      if (reportOpen) { reportOpen = false; $("reportView").hidden = true; } else exitApp();
      return;
    }
    if (k === 38 || k === 40) {                               // Up / Down
      var box = reportOpen ? $("reportView") : $("checksBox");
      box.scrollTop += (k === 40 ? 1 : -1) * (reportOpen ? 400 : 200);
      e.preventDefault();
      return;
    }
    if (reportOpen) return;
    if (k === 37) { focus = Math.max(0, focus - 1); paintFocus(); }
    if (k === 39) { focus = Math.min(btns.length - 1, focus + 1); paintFocus(); }
    if (k === 13) act(btns[focus].getAttribute("data-act"));
    if (k === 403) act("stop");
    if (k === 404) act("report");
  });

  renderChecks();
  next();
})();
