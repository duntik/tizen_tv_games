/*
 * party-ws.js — WebSocket transport for the Party Hub in the cloud.
 *
 * A drop-in shim: include it (before or after party.js — order does not matter)
 * and nothing else changes. It replaces two browser objects, narrowly:
 *
 *  1. EventSource for the two hub stream URLs (/api/rooms/CODE/host/stream and
 *     /api/rooms/CODE/stream) becomes a WebSocket to the same URL. The hub sends
 *     the same JSON messages over it. Every other EventSource is untouched.
 *  2. XMLHttpRequest POSTs to /api/rooms/CODE/event|send|kick are sent through
 *     that open WebSocket instead of a new HTTP request, when one is open for the
 *     same hub and room. Everything else (and everything when no socket is open)
 *     goes over normal HTTP, untouched.
 *
 * Why: on the Cloudflare free plan a WebSocket message costs 1/20 of a request
 * and lets the room "hibernate" between messages; an SSE stream keeps the room
 * awake (billed) and every answer or drawing stroke is a full request. See
 * cloud/NOTES.md.
 *
 * When: transport = window.PARTY_TRANSPORT || localStorage.PARTY_TRANSPORT ||
 * data-transport="…" on this <script> tag || 'auto'.
 *   'ws'   — always WebSocket;  'sse' — never (the shim does nothing);
 *   'auto' — WebSocket for https:// hubs (the cloud), SSE for http:// (the LAN hub,
 *            which has no WebSocket endpoint).
 * If WebSockets to a hub fail 3 times in a row without ever working (a proxy
 * blocking them), the page falls back to SSE for that hub; the cloud hub speaks both.
 *
 * Plain ES5, no dependencies. Licence: same as the rest of the project.
 */
(function () {
  'use strict';
  if (window.__partyWs) return;
  var NativeES = window.EventSource;
  var NativeXHR = window.XMLHttpRequest;
  var NativeWS = window.WebSocket;
  if (!NativeWS || !NativeXHR) return;

  var STREAM_RE = /^(https?):\/\/([^\/?#]+)\/api\/rooms\/([^\/?#]+)\/(?:host\/)?stream(?:[?#].*)?$/;
  var RPC_RE = /^(https?:\/\/[^\/?#]+)\/api\/rooms\/([^\/?#]+)\/(event|send|kick)(?:[?#].*)?$/;
  var PING_MS = 8000;
  var tagTransport = null;
  try {
    var me = document.currentScript;
    if (me && me.getAttribute) tagTransport = me.getAttribute('data-transport');
  } catch (e) {}

  var sockets = [];          // open tunnels: {origin, code, ws, rpc: {id: cb}}
  var failures = {};         // origin -> WS failures in a row before any success
  var worked = {};           // origin -> a WS has opened at least once
  var rpcSeq = 0;

  function lsGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function now() { return new Date().getTime(); }
  function fold(code) {
    var map = { 'А': 'A', 'С': 'C', 'Е': 'E', 'Н': 'H', 'К': 'K', 'М': 'M', 'Р': 'P', 'Т': 'T', 'Х': 'X' };
    var s = String(code || ''), out = '', i, ch;
    try { s = decodeURIComponent(s); } catch (e) {}
    s = s.toUpperCase();
    for (i = 0; i < s.length; i++) { ch = s.charAt(i); out += map[ch] || ch; }
    return out;
  }
  function absolute(url) {
    var a = document.createElement('a');
    a.href = url;
    return a.href;
  }
  function transport() {
    return String(window.PARTY_TRANSPORT || lsGet('PARTY_TRANSPORT') || tagTransport || 'auto').toLowerCase();
  }
  function wantWs(scheme, origin) {
    var t = transport();
    if (t === 'sse') return false;
    if (!worked[origin] && (failures[origin] || 0) >= 3) return false;   // WebSockets blocked here
    if (t === 'ws') return true;
    return scheme === 'https';
  }
  function findSocket(origin, code) {
    for (var i = sockets.length - 1; i >= 0; i--) {
      var s = sockets[i];
      if (s.origin === origin && s.code === code && s.ws.readyState === 1) return s;
    }
    return null;
  }
  function dropSocket(s) {
    for (var i = sockets.length - 1; i >= 0; i--) if (sockets[i] === s) sockets.splice(i, 1);
    var pending = s.rpc, id;
    s.rpc = {};
    for (id in pending) if (pending.hasOwnProperty(id)) pending[id](0, null);
  }

  /* ------------------------------------------------ EventSource over WS */

  function WsEventSource(url, scheme, origin, code) {
    var self = this, ws, pinger = null, opened = false, ended = false;
    var tunnel = { origin: origin, code: code, ws: null, rpc: {} };
    this.url = url;
    this.withCredentials = false;
    this.readyState = 0;
    this.onopen = null;
    this.onmessage = null;
    this.onerror = null;
    this._listeners = { open: [], message: [], error: [] };

    function fire(type, ev) {
      var fn = self['on' + type], list = self._listeners[type].slice(), i;
      if (typeof fn === 'function') { try { fn.call(self, ev); } catch (e) { setTimeout(function () { throw e; }, 0); } }
      for (i = 0; i < list.length; i++) {
        try { list[i].call(self, ev); } catch (e2) { setTimeout(function () { throw e2; }, 0); }
      }
    }
    function deliver(text) {
      if (ended) return;
      fire('message', { type: 'message', data: text, lastEventId: '', origin: origin, target: self });
    }
    function end() {
      if (ended) return;
      ended = true;
      clearInterval(pinger);
      dropSocket(tunnel);
      self.readyState = 2;
    }

    try {
      ws = new NativeWS(url.replace(/^http/, 'ws'));
    } catch (e) {
      ws = null;
    }
    tunnel.ws = ws;
    this._ws = ws;
    this._end = end;
    if (!ws) {
      setTimeout(function () { end(); fire('error', { type: 'error', target: self }); }, 0);
      return;
    }
    ws.onopen = function () {
      if (ended) return;
      opened = true;
      worked[origin] = true;
      failures[origin] = 0;
      self.readyState = 1;
      sockets.push(tunnel);
      pinger = setInterval(function () {
        try { if (ws.readyState === 1) ws.send('ping'); } catch (e) {}
      }, PING_MS);
      fire('open', { type: 'open', target: self });
    };
    ws.onmessage = function (m) {
      var data = m.data, msg;
      if (typeof data !== 'string') return;
      if (data === 'pong') { deliver('{"t":"ping"}'); return; }      // keeps the clients' watchdogs happy
      if (data.indexOf('"t":"rpc"') > 0 && data.charAt(0) === '{') {
        try { msg = JSON.parse(data); } catch (e) { msg = null; }
        if (msg && msg.t === 'rpc') {
          var cb = tunnel.rpc[msg.rpc];
          if (cb) { delete tunnel.rpc[msg.rpc]; cb(msg.st, msg.b); }
          return;
        }
      }
      deliver(data);
    };
    ws.onclose = function () {
      if (ended) return;
      if (!opened) failures[origin] = (failures[origin] || 0) + 1;
      end();
      fire('error', { type: 'error', target: self });   // like a dropped EventSource; the client reconnects
    };
    ws.onerror = function () {
      // browsers follow with "close"; some engines do not when the handshake is refused
      if (!opened) setTimeout(function () { if (!ended && ws.readyState !== 1) ws.onclose(); }, 0);
    };
  }
  WsEventSource.prototype.close = function () {
    var ws = this._ws;
    this._end();
    try { if (ws) { ws.onclose = null; ws.close(1000, 'bye'); } } catch (e) {}
  };
  WsEventSource.prototype.addEventListener = function (type, fn) {
    if (this._listeners[type] && typeof fn === 'function') this._listeners[type].push(fn);
  };
  WsEventSource.prototype.removeEventListener = function (type, fn) {
    var l = this._listeners[type], i;
    if (!l) return;
    for (i = l.length - 1; i >= 0; i--) if (l[i] === fn) l.splice(i, 1);
  };
  WsEventSource.CONNECTING = 0;
  WsEventSource.OPEN = 1;
  WsEventSource.CLOSED = 2;

  function PartyEventSource(url, opts) {
    var abs = absolute(url), m = STREAM_RE.exec(abs);
    if (m) {
      var origin = m[1] + '://' + m[2];
      if (wantWs(m[1], origin)) return new WsEventSource(abs, m[1], origin, fold(m[3]));
    }
    if (!NativeES) throw new Error('EventSource is not supported');
    return opts === undefined ? new NativeES(url) : new NativeES(url, opts);
  }
  PartyEventSource.CONNECTING = 0;
  PartyEventSource.OPEN = 1;
  PartyEventSource.CLOSED = 2;
  if (NativeES) PartyEventSource.prototype = NativeES.prototype;

  /* -------------------------------------------- XHR POSTs through the WS */

  function defineAll(x, props) {
    for (var k in props) {
      if (props.hasOwnProperty(k)) {
        (function (key, val) {
          try { Object.defineProperty(x, key, { configurable: true, get: function () { return val; } }); } catch (e) {}
        })(k, props[k]);
      }
    }
  }
  function emit(x, type) {
    var ev;
    try { ev = new Event(type); } catch (e) {
      ev = document.createEvent('Event');
      ev.initEvent(type, false, false);
    }
    try { x.dispatchEvent(ev); } catch (e2) {}
  }

  function PartyXHR() {
    var x = new NativeXHR();
    var nOpen = x.open, nSend = x.send, nSet = x.setRequestHeader, nAbort = x.abort;
    var nGet = x.getResponseHeader, nAll = x.getAllResponseHeaders;
    var tun = null;

    x.open = function (method, url) {
      tun = null;
      var m = String(method || '').toUpperCase() === 'POST' ? RPC_RE.exec(absolute(url)) : null;
      if (m) {
        var sock = findSocket(m[1], fold(m[2]));
        if (sock) { tun = { sock: sock, action: m[3], done: false, timer: null }; return; }
      }
      return nOpen.apply(x, arguments);
    };
    x.setRequestHeader = function () {
      if (tun) return;
      return nSet.apply(x, arguments);
    };
    x.getResponseHeader = function (name) {
      if (tun) return String(name).toLowerCase() === 'content-type' ? 'application/json; charset=utf-8' : null;
      return nGet.apply(x, arguments);
    };
    x.getAllResponseHeaders = function () {
      if (tun) return 'content-type: application/json; charset=utf-8\r\n';
      return nAll.apply(x, arguments);
    };
    x.abort = function () {
      if (!tun) return nAbort.apply(x, arguments);
      finish(0, null, 'abort');
    };

    function finish(status, body, kind) {
      var t = tun;
      if (!t || t.done) return;
      t.done = true;
      clearTimeout(t.timer);
      var text = body === null || body === undefined ? '' : JSON.stringify(body);
      defineAll(x, {
        readyState: 4, status: status, statusText: status ? 'OK' : '',
        responseText: text, response: text, responseURL: ''
      });
      setTimeout(function () {
        emit(x, 'readystatechange');
        if (status) emit(x, 'load');
        else emit(x, kind || 'error');
        emit(x, 'loadend');
      }, 0);
    }

    x.send = function (body) {
      if (!tun) return nSend.apply(x, arguments);
      var data = null, id, t = tun;
      try { data = body === null || body === undefined || body === '' ? {} : JSON.parse(String(body)); } catch (e) { data = null; }
      if (!data || typeof data !== 'object' || t.sock.ws.readyState !== 1) {
        // not something the tunnel understands: fall back to plain HTTP (rare)
        tun = null;
        nOpen.call(x, 'POST', t.sock.origin + '/api/rooms/' + t.sock.code + '/' + t.action, true);
        try { nSet.call(x, 'Content-Type', 'text/plain;charset=UTF-8'); } catch (e2) {}
        return nSend.call(x, body);
      }
      rpcSeq += 1;
      id = rpcSeq;
      t.sock.rpc[id] = function (st, b) { finish(st, b); };
      if (x.timeout > 0) {
        t.timer = setTimeout(function () {
          delete t.sock.rpc[id];
          finish(0, null, 'timeout');
        }, x.timeout);
      }
      try {
        t.sock.ws.send(JSON.stringify({ rpc: id, a: t.action, b: data }));
      } catch (e3) {
        delete t.sock.rpc[id];
        finish(0, null, 'error');
      }
    };
    return x;
  }
  PartyXHR.prototype = NativeXHR.prototype;
  PartyXHR.UNSENT = 0;
  PartyXHR.OPENED = 1;
  PartyXHR.HEADERS_RECEIVED = 2;
  PartyXHR.LOADING = 3;
  PartyXHR.DONE = 4;

  window.EventSource = PartyEventSource;
  window.XMLHttpRequest = PartyXHR;
  window.__partyWs = {
    version: '1.0.0',
    transport: transport,
    sockets: function () { return sockets.length; },
    native: { EventSource: NativeES, XMLHttpRequest: NativeXHR }
  };
})();
