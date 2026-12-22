#!/usr/bin/env python3
"""The WebSocket shim (cloud/client/party-ws.js) in Chromium, against the cloud hub in
`wrangler dev`: transport choice, the XHR tunnel, untouched XHRs, timeouts, a socket
dropping with requests in flight, and the fallback to SSE when WebSockets are blocked.

    python3 cloud/tests/test_shim.py
"""
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from devhub import DevHub                                    # noqa: E402
from playwright.sync_api import sync_playwright              # noqa: E402

PORT = 8858
LAN_PORT = 8859
LAN = "http://127.0.0.1:%d" % LAN_PORT
FAMILY = os.path.dirname(os.path.dirname(HERE))
HUB = "http://127.0.0.1:%d" % PORT
PAGE = "file://" + os.path.join(HERE, "shim-page.html")
results = []


def check(cond, label, extra=""):
    results.append((bool(cond), label))
    print(("  ok    " if cond else "  FAIL  ") + label + ((" -- " + str(extra)[:300]) if (extra != "" and not cond) else ""), flush=True)
    return bool(cond)


def wait(fn, timeout=8.0):
    end = time.time() + timeout
    while time.time() < end:
        try:
            v = fn()
            if v:
                return v
        except Exception:
            pass
        time.sleep(0.05)
    try:
        return fn()
    except Exception:
        return None


def api(method, path, body=None):
    req = urllib.request.Request(HUB + path, data=json.dumps(body).encode() if body is not None else None, method=method)
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            return r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode() or "{}")


def open_page(browser, transport, route=None):
    page = browser.new_context().new_page()
    reqs = []
    page.on("request", lambda r: reqs.append((r.method, r.url)))
    if route:
        page.route_web_socket(re.compile(".*"), route)
    page.goto(PAGE + "?hub=" + HUB + ("&t=" + transport if transport else ""))
    page.evaluate("start()")
    return page, reqs


def main():
    hub = DevHub(PORT, tempfile.mkdtemp(prefix="cloud-shim-")).start()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            run(browser)
            browser.close()
    finally:
        hub.stop()
    bad = [l for ok, l in results if not ok]
    print("\n%d checks, %d failed" % (len(results), len(bad)))
    for l in bad:
        print("   FAILED: " + l)
    sys.exit(1 if bad else 0)


def run(browser):
    print("\n[1] auto on an http:// hub = the LAN case: the shim stays out of the way")
    page, reqs = open_page(browser, None)
    check(wait(lambda: "connected" in page.evaluate("H.status")), "Party.host connects")
    check(page.evaluate("__partyWs.transport()") == "auto" and page.evaluate("__partyWs.sockets()") == 0,
          "transport auto + http:// -> native EventSource, no WebSocket")
    check(any("/host/stream" in u for m, u in reqs), "the stream is a normal HTTP request (SSE)")
    page.context.close()

    print("\n[2] ws: stream and host sends over one WebSocket")
    page, reqs = open_page(browser, "ws")
    check(wait(lambda: "connected" in page.evaluate("H.status")), "Party.host connects over the WebSocket")
    check(page.evaluate("__partyWs.sockets()") == 1, "one tunnel socket open")
    code = page.evaluate("H.room.code")
    st, me = api("POST", "/api/rooms/%s/join" % code, {"name": "Аня"})
    # a phone stream (SSE from Python) so that the host sees a join
    stream = urllib.request.urlopen("%s/api/rooms/%s/stream?id=%s&key=%s" % (HUB, code, me["id"], me["key"]), timeout=10)
    check(wait(lambda: page.evaluate("H.joins.length") == 1), "host sees the player join")
    before = len([1 for m, u in reqs if m == "POST"])
    page.evaluate("""H.sent = null; H.room.send('all', {type: 'choice', id: 'q', options: ['a', 'b']}, function (e, r) { H.sent = [e, r]; })""")
    sent = wait(lambda: page.evaluate("H.sent"))
    check(sent and sent[0] is None and sent[1]["delivered"] == [me["id"]], "room.send() result comes back through the socket", sent)
    check(len([1 for m, u in reqs if m == "POST"]) == before, "room.send() made no HTTP request")
    st, j = api("POST", "/api/rooms/%s/event" % code, {"id": me["id"], "key": me["key"], "view_id": "q", "type": "answer", "value": 1})
    check(wait(lambda: page.evaluate("H.events.length") == 1), "the event reaches the host over the socket")

    print("\n[3] other XMLHttpRequests are untouched")
    r = page.evaluate("xhr('GET', %s)" % json.dumps(HUB + "/api/rooms/" + code))
    check(r["status"] == 200 and json.loads(r["text"])["room"]["code"] == code and r["isXhr"], "GET through the real XHR", r)
    check(any(m == "GET" and u.endswith("/api/rooms/" + code) for m, u in reqs), "... and it is a real HTTP request")
    r = page.evaluate("xhr('POST', %s, {game: 'x'})" % json.dumps(HUB + "/api/rooms"))
    check(r["status"] == 200 and json.loads(r["text"])["ok"], "POST /api/rooms (not a room action) goes over HTTP", r)
    r = page.evaluate("xhr('GET', %s)" % json.dumps(HUB + "/packs/nope.json"))
    check(r["status"] == 404 and "load" in r["events"], "a 404 elsewhere behaves like a normal XHR", r)
    tok = page.evaluate("JSON.parse(localStorage.getItem('party:host:shimtest')).token")
    n_http = len(reqs)
    r = page.evaluate("xhr('POST', %s, {token: %s, to: 'all', patch: {locked: true}})" % (json.dumps(HUB + "/api/rooms/" + code + "/send"), json.dumps(tok)))
    check(r["status"] == 200 and r["events"] == ["rsc4", "load", "loadend"] and r["readyState"] == 4 and r["isXhr"],
          "a tunnelled XHR: readyState 4, status 200, onreadystatechange + load + loadend, still an XMLHttpRequest", r)
    check(len(reqs) == n_http, "... and no HTTP request was made")
    r = page.evaluate("xhr('POST', %s, {token: 'bad', to: 'all', patch: {}})" % json.dumps(HUB + "/api/rooms/" + code + "/send"))
    check(r["status"] == 403 and json.loads(r["text"])["error"] == "forbidden", "hub errors come back as the HTTP status", r)
    r = page.evaluate("xhr('POST', %s, 'not json')" % json.dumps(HUB + "/api/rooms/" + code + "/kick"))
    check(r["status"] in (400, 403), "a body the tunnel cannot parse falls back to plain HTTP", r)
    stream.close()
    page.context.close()

    print("\n[4] requests in flight when the socket dies; a tunnel that does not answer")
    drop = {"rpc": False, "close": False}

    def route(ws):
        server = ws.connect_to_server()

        def up(msg):
            if drop["close"] and '"rpc"' in str(msg):
                ws.close()
                return
            if drop["rpc"] and '"rpc"' in str(msg):
                return
            server.send(msg)
        ws.on_message(up)
        server.on_message(lambda m: ws.send(m))
    page, reqs = open_page(browser, "ws", route)
    check(wait(lambda: "connected" in page.evaluate("H.status")), "connected through a test proxy")
    code = page.evaluate("H.room.code")
    tok = page.evaluate("JSON.parse(localStorage.getItem('party:host:shimtest')).token")
    url = json.dumps(HUB + "/api/rooms/" + code + "/send")
    drop["rpc"] = True
    t0 = time.time()
    r = page.evaluate("xhr('POST', %s, {token: %s, to: 'all', patch: {}}, 700)" % (url, json.dumps(tok)))
    check(r["status"] == 0 and "timeout" in r["events"] and "loadend" in r["events"] and time.time() - t0 < 3,
          "no answer within xhr.timeout -> status 0 + timeout event (the caller retries)", r)
    drop["rpc"], drop["close"] = False, True
    r = page.evaluate("xhr('POST', %s, {token: %s, to: 'all', patch: {}}, 5000)" % (url, json.dumps(tok)))
    check(r["status"] == 0 and "error" in r["events"], "socket closed with a request in flight -> status 0 + error", r)
    drop["close"] = False
    check(wait(lambda: page.evaluate("H.status[H.status.length-1]") == "connected" and page.evaluate("__partyWs.sockets()") == 1, 12),
          "party.js reconnects by itself over a new WebSocket", page.evaluate("H.status"))
    page.evaluate("H.sent = null; H.room.update('all', {locked: null}, function (e, r) { H.sent = [e, r]; })")
    check(wait(lambda: page.evaluate("H.sent") and page.evaluate("H.sent[0]") is None), "and sends work again")
    page.context.close()

    print("\n[5] a hub without WebSockets (the LAN hub) with transport forced to ws: fall back to SSE")
    lan = subprocess.Popen([sys.executable, os.path.join(FAMILY, "party", "server.py"), "--host", "127.0.0.1",
                            "--port", str(LAN_PORT), "--no-state", "--no-packs"],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        wait(lambda: urllib.request.urlopen(LAN + "/health", timeout=0.5).read())
        page = browser.new_context().new_page()
        page.goto(PAGE + "?hub=" + LAN + "&t=ws")
        page.evaluate("start()")
        check(wait(lambda: "connected" in page.evaluate("H.status"), 30), "Party.host still connects", page.evaluate("H.status"))
        check(page.evaluate("__partyWs.sockets()") == 0, "after 3 refused WebSockets it uses SSE (no tunnel socket)")
        page.evaluate("H.sent = null; H.room.send('all', {type: 'lobby'}, function (e, r) { H.sent = [e, r]; })")
        check(wait(lambda: page.evaluate("H.sent") and page.evaluate("H.sent[0]") is None), "sends go over plain HTTP")
        page.context.close()
    finally:
        lan.terminate()
        lan.wait(5)

if __name__ == "__main__":
    main()
