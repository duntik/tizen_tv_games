#!/usr/bin/env python3
"""Keep-awake of the LG game wrapper (lg.js + lgawake.js + the service) in desktop Chromium with the webOS shim
(lg/tests/shim.js): the TV's tvpower requests are simulated and the answers checked.
  - nobody played: ack true; a remote key or a phone action (through the TV's hub): ack false, the clip plays
  - 10 minutes without a human action (the window moved back in time): ack true, the clip stops
  - the app in the background: ack true; a phone action while the TV's screensaver is in front brings the app back
  - GET /awake on the hub: the window, the humans by kind, the page's report; {"awakeMedia": false} turns the clip off
Also runs lg/tests/awake_unit.js (the window and the clip with a fake clock). Needs the built packages:
python3 lg/build.py quiz --no-package (done here). Run: python3 lg/tests/awake_shim.py"""
import json, os, subprocess, sys, time, urllib.request
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
NODE = os.environ.get("LG_NODE", "node")
APP = "com.duntik.lg.quiz"
OUT = os.path.join(ROOT, "build", "lg", APP)
fails = []
def check(c, label, extra=""):
    print(("  PASS  " if c else "  FAIL  ") + label + ("" if c else " -- " + str(extra)[:700]))
    if not c: fails.append(label)

print("== awake_unit.js")
r = subprocess.run([NODE, os.path.join(ROOT, "lg", "tests", "awake_unit.js")], capture_output=True, text=True)
sys.stdout.write("".join(l + "\n" for l in r.stdout.splitlines() if "FAIL" in l))
check(r.returncode == 0, "unit tests of the window and the clip (%s)" % (r.stdout.strip().splitlines() or ["?"])[-1])

print("== the game wrapper with the shim")
subprocess.check_call([sys.executable, os.path.join(ROOT, "lg", "build.py"), "quiz", "--no-package"], stdout=subprocess.DEVNULL)
port = json.load(open(os.path.join(OUT, "service", "lg-service.json")))["port"]
BASE = "http://127.0.0.1:%d" % port
svc = subprocess.Popen([NODE, os.path.join(OUT, "service", "main.js"), "--port", str(port), "--res", os.path.join(OUT, "service", "res"),
                        "--dev", "--state", "/tmp/lg-awake-test-state.json"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
def api(method, path, body=None):
    req = urllib.request.Request(BASE + path, method=method, data=None if body is None else json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=5) as resp: return resp.status, json.loads(resp.read().decode() or "{}")
    except urllib.error.HTTPError as e: return e.code, json.loads(e.read().decode() or "{}")
def awake(): return api("GET", "/awake")[1]
def wait(fn, timeout=6.0):
    t = time.time()
    while time.time() - t < timeout:
        v = fn()
        if v: return v
        time.sleep(0.1)
    return fn()
try:
    for _ in range(100):
        try: urllib.request.urlopen(BASE + "/health", timeout=0.5); break
        except Exception: time.sleep(0.05)
    a0 = awake()
    check(a0.get("ok") and a0["window"]["active"] is False and a0["window"]["humans"] == 0 and a0["keeping"] is False,
          "GET /awake before anyone played: window off", a0)
    with sync_playwright() as p:
        b = p.chromium.launch()
        def open_page(launch=None, via="tv"):
            ctx = b.new_context(viewport={"width": 1920, "height": 1080})
            pg = ctx.new_page()
            errs = []
            pg.on("pageerror", lambda e: errs.append(str(e)))
            pg.add_init_script("window.LG_APP_ID=%s; window.LG_DEV_HUB=%s; window.LG_LAUNCH=%s;" % (json.dumps(APP), json.dumps(BASE), json.dumps(launch or {})))
            pg.add_init_script(path=os.path.join(ROOT, "lg", "tests", "shim.js"))
            pg.goto("file://" + os.path.join(OUT, "app", "index.html"))
            pg.wait_for_function("window.LG_AWAKE && window.LG_HUB && window.LG_HUB.via === %s" % json.dumps(via), timeout=10000)
            return pg, errs
        pg, errs = open_page()
        def acks(): return pg.evaluate("window.__ssAcks.map(function (a) { return [a.clientName, a.ack, a.timestamp]; })")
        def fire(): ts = pg.evaluate("__ssFire()"); time.sleep(0.4); return [a for a in acks() if a[2] == ts]
        def st(): return pg.evaluate("LG_AWAKE.status()")
        def video(): return pg.evaluate("!!document.querySelector('video[data-lg-awake]')")
        first = wait(lambda: acks())
        check(first and first[0][0] == APP and first[0][1] is True and first[0][2] == 12345,
              "the page registered as %s; the first request (nobody played) is answered ack true" % APP, first)
        check(any("registerScreenSaverRequest" in u for u in pg.evaluate("window.__luna")), "registerScreenSaverRequest called")
        check(not video() and not st()["keeping"], "no clip while nobody plays", st())
        # a remote key
        pg.keyboard.press("ArrowDown")
        time.sleep(0.4)
        s = st()
        check(s["keeping"] and s["window"]["why"].startswith("remote key"), "a remote key opens the window", s["window"])
        a = fire()
        check(a and a[0][1] is False, "...and the TV's request is answered ack false", a)
        check(wait(video, 3) and wait(lambda: st()["media"]["playing"], 4), "the clip plays inside the window", st()["media"])
        vs = pg.evaluate("(function(){var v=document.querySelector('video[data-lg-awake]');var r=v.getBoundingClientRect();return {w:r.width,h:r.height,muted:v.muted,op:getComputedStyle(v).opacity,z:getComputedStyle(v).zIndex,pe:getComputedStyle(v).pointerEvents}})()")
        check(vs["w"] == 1920 and vs["h"] == 1080 and vs["muted"] and float(vs["op"]) < 0.05 and vs["pe"] == "none", "the clip: full window, muted, invisible, no pointer events", vs)
        aw = wait(lambda: (lambda x: x if x["window"]["active"] and x["window"]["kinds"].get("remote") else None)(awake()), 8)
        check(aw and aw["window"]["kinds"].get("remote") == 1, "the service counted the remote key (GET /awake)", aw and aw["window"])
        # expiry: the last human action 10 min ago
        pg.evaluate("LG_AWAKE.window.lastHuman -= 10 * 60 * 1000 + 1000; LG_AWAKE.tick()")
        s = st()
        check(not s["keeping"] and not s["window"]["active"] and s["window"]["ends"] == 1, "10 min after the last human action: not kept awake", s["window"])
        check(not video() and s["media"]["stops"] == 1, "...the clip stopped", s["media"])
        a = fire()
        check(a and a[0][1] is True, "...and the TV's request is answered ack true", a)
        # a phone: join + an answer through the TV's hub
        st0, room = api("POST", "/api/rooms", {"game": "quiz", "title": "Quiz"})
        st1, pl = api("POST", "/api/rooms/%s/join" % room["code"], {"name": "Аня"})
        st2, ev = api("POST", "/api/rooms/%s/event" % room["code"], {"id": pl["id"], "key": pl["key"], "type": "press", "value": "a", "view_id": "v1", "cid": "c1"})
        api("POST", "/api/rooms/%s/event" % room["code"], {"id": pl["id"], "key": pl["key"], "type": "press", "value": "a", "view_id": "v1", "cid": "c1"})
        check(st1 == 200 and st2 in (200, 409), "a phone joined and pressed (hub %s/%s)" % (st1, st2), [pl, ev])
        s = wait(lambda: (lambda x: x if x["keeping"] else None)(st()), 4) or st()
        check(s["keeping"] and s["window"]["why"].startswith("phone"), "a phone action (pushed by the service) opens the window in the page", s["window"])
        a = fire()
        check(a and a[0][1] is False, "...the TV's request is answered ack false", a)
        aw = awake()
        check(aw["window"]["kinds"].get("phone", 0) >= 2 and aw["window"]["why"] == "phone: press", "the hub counted the new player and the presses", aw["window"])
        check(aw["keeping"] is True and aw["page"]["open"] is True, "GET /awake: the service keeps the TV awake too (its own vote)", aw)
        aw = wait(lambda: (lambda x: x if (x["page"].get("status") or {}).get("tvpower", {}).get("requests", 0) >= 4 else None)(awake()), 20)
        check(aw and aw["page"]["status"]["keeping"] is True and aw["page"]["status"]["tvpower"]["blocked"] >= 2,
              "GET /awake has the page's report (tvpower requests, media)", aw and aw["page"])
        # a game event alone does not extend the window
        api("POST", "/api/rooms/%s/send" % room["code"], {"token": room["token"], "view": {"type": "wait", "text": "…"}})
        # the app in the background
        pg.evaluate("Object.defineProperty(document, 'hidden', {configurable: true, get: function () { return true; }}); document.dispatchEvent(new Event('visibilitychange'))")
        time.sleep(0.3)
        a = fire()
        check(a and a[0][1] is True and not video(), "the app in the background: ack true, no clip", [a, st()["media"]])
        aw = wait(lambda: (lambda x: x if x["page"]["visible"] is False else None)(awake()), 4)
        check(aw and aw["keeping"] is False, "...the service knows it and lets the screensaver come too", aw)
        # a phone action while the TV's screensaver is in front: the app comes back
        pg.evaluate("window.__front = 'com.webos.app.screensaver'")
        api("POST", "/api/rooms/%s/event" % room["code"], {"id": pl["id"], "key": pl["key"], "type": "press", "value": "b", "view_id": "v1", "cid": "c2"})
        check(wait(lambda: pg.evaluate("window.__activated") >= 1, 4), "a phone action while the screensaver is in front: webOSSystem.activate()")
        pg.evaluate("window.__front = 'com.other.app'; window.__activated = 0")
        time.sleep(10.5)
        api("POST", "/api/rooms/%s/event" % room["code"], {"id": pl["id"], "key": pl["key"], "type": "press", "value": "c", "view_id": "v1", "cid": "c3"})
        time.sleep(1.5)
        check(pg.evaluate("window.__activated") == 0 and any("left alone" in l for l in pg.evaluate("LG_LOG")), "...another app in front is left alone")
        pg.evaluate("Object.defineProperty(document, 'hidden', {configurable: true, get: function () { return false; }}); document.dispatchEvent(new Event('visibilitychange'))")
        time.sleep(0.3)
        check(st()["keeping"] and wait(video, 3), "visible again within the window: kept awake, the clip plays again")
        lines = "\n".join(pg.evaluate("LG_LOG"))
        check("window start" in lines and "screensaver: request #" in lines and "ack false (keep awake)" in lines and "media keep-alive on" in lines,
              "the page log has the requests, the answers and the state changes")
        svclog = wait(lambda: (lambda t: t if "ack false (keep awake)" in t else None)(urllib.request.urlopen(BASE + "/lab/log").read().decode()), 8) or ""
        check("app: " in svclog and "ack false (keep awake)" in svclog and "awake: window start" in svclog, "...and they reach the service log (GET /lab/log)", svclog[-600:])
        check(not errs, "no page errors", errs)
        pg.context.close()
        # the cloud hub: phone actions come from the game's Party.host callbacks
        pg, errs = open_page({"hub": "cloud", "cloud": BASE}, "cloud")
        pg.wait_for_function("window.Party && Party.host && Party.host.__lgAwake", timeout=8000)
        r = pg.evaluate("""(function () {
          var seen = [], cb = { onEvent: function (p, ev) { seen.push(ev.type); } };
          var room = Party.host({ game: 'awake-test', title: 'T' }, cb);
          var before = LG_AWAKE.status().window.humans;
          cb.onEvent({ id: 'p1' }, { type: 'answer', value: 1 });
          var s = LG_AWAKE.status();
          try { room && room.close && room.close(); } catch (e) {}
          return { seen: seen, before: before, humans: s.window.humans, why: s.window.why, via: LG_HUB.via };
        })()""")
        check(r["via"] == "cloud" and r["seen"] == ["answer"] and r["humans"] == r["before"] + 1 and r["why"] == "phone: answer",
              "cloud hub: a phone answer through Party.host opens the window (the game still gets it)", r)
        pg.context.close()
        # the setting: no clip
        pg, errs = open_page({"awakeMedia": False})
        pg.keyboard.press("ArrowDown"); time.sleep(1.2)
        s = pg.evaluate("LG_AWAKE.status()")
        check(s["keeping"] and not pg.evaluate("!!document.querySelector('video[data-lg-awake]')") and s["media"].get("off") == "setting",
              '{"awakeMedia": false}: tvpower only, no clip', s["media"])
        ts = pg.evaluate("__ssFire()"); time.sleep(0.4)
        check([a for a in pg.evaluate("window.__ssAcks") if a["timestamp"] == ts][0]["ack"] is False, "...tvpower still answers no")
        check(not errs, "no page errors (setting)", errs)
        pg.context.close()
        b.close()
finally:
    svc.terminate()
print("%d failed" % len(fails))
sys.exit(1 if fails else 0)
