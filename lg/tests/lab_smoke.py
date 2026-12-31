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
        tv.add_init_script(path=os.path.join(ROOT, "lg", "tests", "shim.js"))
        tv.goto("file://" + os.path.join(OUT, "app", "index.html"))
        time.sleep(6)
        res = tv.evaluate("(function(){var o={};for(var k in LAB.tests){o[k]=[LAB.tests[k].res,LAB.tests[k].info]}return o})()")
        for k, v in res.items(): print("   %-7s %-5s %s" % (k, v[0], v[1][:150]))
        for k in ("bridge", "device", "svc", "port", "loop", "lan", "roomA", "alive", "self", "store", "ss"):
            check(res[k][0] in ("OK", "WARN"), "test %s ok" % k, res[k])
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
        tv.evaluate("LAB.key('Green')")
        check(tv.evaluate("LAB.S.ssMode") == "window", "Green switches the screensaver mode")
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
