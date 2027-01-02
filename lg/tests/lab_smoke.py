#!/usr/bin/env python3
"""Smoke test of LG Lab in desktop Chromium: the app page (file://) with a PalmServiceBridge shim that talks to the
service run on this computer (--dev), plus one emulated phone on the A page. Run: python3 lg/tests/lab_smoke.py"""
import os, subprocess, sys, time, json, urllib.request
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "build", "lg", "com.duntik.lg.lab")
NODE = os.environ.get("LG_NODE", "node")
subprocess.check_call([sys.executable, os.path.join(ROOT, "lg", "build.py"), "lab", "--no-package"], stdout=subprocess.DEVNULL)
svc = subprocess.Popen([NODE, os.path.join(OUT, "service", "main.js"), "--port", "8890", "--res", os.path.join(OUT, "service", "res"), "--dev",
                        "--state", "/tmp/lglab-test-state.json"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
fails = []
def check(c, label, extra=""):
    print(("  PASS  " if c else "  FAIL  ") + label + ("" if c else " -- " + str(extra)[:600]))
    if not c: fails.append(label)
try:
    for _ in range(100):
        try: urllib.request.urlopen("http://127.0.0.1:8890/health", timeout=0.5); break
        except Exception: time.sleep(0.05)
    with sync_playwright() as p:
        b = p.chromium.launch()
        tv = b.new_page(viewport={"width": 1920, "height": 1080})
        errors = []
        tv.on("pageerror", lambda e: errors.append(str(e)))
        tv.add_init_script("window.LG_LAUNCH = {ssmin: 0.1};")       # screensaver tests of 6 s
        tv.add_init_script(path=os.path.join(ROOT, "lg", "tests", "shim.js"))
        tv.goto("file://" + os.path.join(OUT, "app", "index.html"))
        time.sleep(6)
        res = tv.evaluate("(function(){var o={};for(var k in LAB.tests){o[k]=[LAB.tests[k].res,LAB.tests[k].info]}return o})()")
        for k, v in res.items(): print("   %-7s %-5s %s" % (k, v[0], v[1][:150]))
        for k in ("bridge", "device", "svc", "port", "loop", "lan", "roomA", "alive", "self", "store"):
            check(res[k][0] in ("OK", "WARN"), "test %s ok" % k, res[k])
        check(res["ss"][0] == "WAIT" and "app: registered, asked 1" in res["ss"][1], "row 17 (tvpower) registered and waits for a test", res["ss"])
        check(res["ssSvc"][0] == "WAIT" and "media off" in res["ssSvc"][1], "row 18 (media) waits for a test", res["ssSvc"])
        check(res["phoneA"][0] == "WAIT", "phoneA waits for a phone")
        url = tv.evaluate("document.querySelector('#qrA .url').textContent")
        check("/lab?r=" in url and tv.evaluate("!!document.querySelector('#qrA svg')"), "QR A shown", url)
        ph = b.new_page(viewport={"width": 390, "height": 800})
        ph.goto(url.replace(url.split("/lab")[0], "http://127.0.0.1:8890"))
        ok = False
        for _ in range(80):
            time.sleep(0.5)
            r = tv.evaluate("LAB.tests.phoneA.res")
            if r == "OK" and "phone→TV→phone" in tv.evaluate("LAB.tests.phoneA.info"): ok = True; break
        check(ok, "phone round trips measured", tv.evaluate("LAB.tests.phoneA.info"))
        print("   phoneA:", tv.evaluate("LAB.tests.phoneA.info"))
        tv.keyboard.press("ArrowDown")
        # the screensaver tests (6 s each here): control, A (tvpower veto), B (media keep-alive), A interrupted by a key
        def acks(): return tv.evaluate("window.__ssAcks.map(function (a) { return a.ack; })")
        tv.evaluate("LAB.key('Green')")
        time.sleep(0.5)
        check(tv.evaluate("LAB.S.ssMode") == "off" and tv.evaluate("!!LAB.summary().ssTest"), "Green starts the control test", tv.evaluate("LAB.S.ssMode"))
        tv.evaluate("__ssFire()"); time.sleep(0.4)
        check(acks()[-1] is True, "control: the TV's request is answered yes", acks())
        tv.evaluate("window.dispatchEvent(new Event('blur'))")
        time.sleep(6.5)
        t = tv.evaluate("LAB.S.ssTests[LAB.S.ssTests.length - 1]")
        check(t["kind"] == "C" and t["res"] == "OK" and "came after" in t["line"], "control: a screensaver sign gives the TV's timeout", t)
        check("control" in tv.evaluate("LAB.tests.ss.info") and tv.evaluate("LAB.S.ssMode") == "window", "control verdict on row 17, mode back to window")
        urllib.request.urlopen("http://127.0.0.1:8890/lab/key?k=TestA").read()
        time.sleep(0.8)
        check(tv.evaluate("LAB.S.ssMode") == "always" and "RUN" in tv.evaluate("document.getElementById('sstest').className + ' ' + LAB.tests.ss.res"),
              "TestA from the computer starts test A (countdown box)", tv.evaluate("LAB.tests.ss.res"))
        tv.evaluate("__ssFire()"); time.sleep(0.4)
        check(acks()[-1] is False, "test A: the request is answered no (ack false)", acks())
        time.sleep(6.2)
        check(tv.evaluate("LAB.tests.ss.res") == "OK" and "no screensaver" in tv.evaluate("LAB.tests.ss.info") and "asked 1" in tv.evaluate("LAB.tests.ss.info"),
              "test A: verdict OK after the countdown", tv.evaluate("LAB.tests.ss.info"))
        check("done ok" in tv.evaluate("document.getElementById('sstest').className"), "the verdict box is green")
        tv.evaluate("LAB.key('TestB')")
        time.sleep(3.5)
        m = tv.evaluate("LAB.media.status()")
        v = tv.evaluate("(function(){var v=document.querySelector('video[data-lg-awake]');return v&&{w:v.getBoundingClientRect().width,muted:v.muted,op:getComputedStyle(v).opacity,paused:v.paused}})()")
        check(m["on"] and m["playing"] and m["clip"] in ("lg-awake.mp4", "lg-awake.webm") and v and v["w"] >= 1900 and v["muted"] and float(v["op"]) < 0.05,
              "test B: the invisible full-screen clip plays (H.264 or the WebM fallback)", [m, v])
        tv.evaluate("__ssFire()"); time.sleep(0.4)
        check(acks()[-1] is True, "test B: tvpower answers yes (only the clip keeps it awake)", acks())
        time.sleep(3.5)
        check(tv.evaluate("LAB.tests.ssSvc.res") == "OK" and "fps" in tv.evaluate("LAB.tests.ssSvc.info"), "test B: verdict OK", tv.evaluate("LAB.tests.ssSvc.info"))
        check(not tv.evaluate("LAB.media.status().on") and not tv.evaluate("!!document.querySelector('video[data-lg-awake]')"), "test B over: the clip is gone")
        tv.evaluate("LAB.key('TestA')"); time.sleep(0.5)
        tv.keyboard.press("ArrowUp"); time.sleep(0.5)
        check(tv.evaluate("LAB.tests.ss.res") == "WARN" and "interrupted" in tv.evaluate("LAB.tests.ss.info"), "a remote key ends a test (interrupted)", tv.evaluate("LAB.tests.ss.info"))
        check(tv.evaluate("LAB.tests.ssSvc.res") == "OK", "row 18 keeps the verdict of test B")
        urllib.request.urlopen("http://127.0.0.1:8890/lab/key?k=Min7").read(); time.sleep(0.5)
        check(tv.evaluate("LAB.cfg.ssmin") == 7 and any("tests: 7 min" in l for l in tv.evaluate("LAB.log")), "Min7 from the computer sets the test length", tv.evaluate("LAB.cfg"))
        log = urllib.request.urlopen("http://127.0.0.1:8890/lab/log").read().decode()
        check("app: " in log and "[svc] OK" in log, "the app log reaches GET /lab/log", log[-300:])
        st = json.loads(urllib.request.urlopen("http://127.0.0.1:8890/lab/state").read().decode())
        check(st.get("app", {}).get("tests", {}).get("svc", {}).get("res") == "OK", "GET /lab/state has the app summary")
        urllib.request.urlopen("http://127.0.0.1:8890/lab/key?k=Down").read()
        time.sleep(0.5)
        check(any(k["code"] == 40 for k in tv.evaluate("LAB.S.keys")), "/lab/key presses a key in the app")
        tv.screenshot(path=os.path.join(ROOT, "build", "lg", "shot-lab.png"))
        check(not errors, "no page errors", errors)
        b.close()
finally:
    svc.terminate()
print("%d failed" % len(fails))
sys.exit(1 if fails else 0)
