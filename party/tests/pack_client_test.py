#!/usr/bin/env python3
"""Party.pack() and Party.available() in a real browser, page opened from file://."""
import json, os, subprocess, sys, tempfile, time, urllib.request
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
PORT = int(os.environ.get("PARTY_TEST_PORT") or 8794); HUB = "http://127.0.0.1:%d" % PORT
TMP = tempfile.mkdtemp(prefix="party-packc-")
results = []
def check(c, label, extra=""):
    results.append((bool(c), label)); print(("  PASS  " if c else "  FAIL  ") + label + ((" -- " + str(extra)) if (extra and not c) else ""), flush=True)
def start():
    p = subprocess.Popen([sys.executable, os.path.join(ROOT, "server.py"), "--port", str(PORT), "--no-state", "--no-build",
                          "--packs-dir", os.path.join(TMP, "packs"), "--data-dir", TMP], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(100):
        try: urllib.request.urlopen(HUB + "/health", timeout=0.5).read(); return p
        except Exception: time.sleep(0.05)
    raise RuntimeError("no hub")
def result(page, timeout=8):
    end = time.time() + timeout
    while time.time() < end:
        r = page.evaluate("window.R")
        if r: return r
        time.sleep(0.05)
json.dump({"version": 1, "items": ["с хаба", "ещё"]}, open(os.path.join(TMP, "demo.json"), "w"), ensure_ascii=False)
hub = start()
try:
    with sync_playwright() as pw:
        b = pw.chromium.launch(); ctx = b.new_context(); page = ctx.new_page()
        errs = []; page.on("pageerror", lambda e: errs.append(str(e)))
        page.goto("file://" + os.path.join(HERE, "pack-page.html") + "?hub=" + HUB)
        ok = page.evaluate("new Promise(function(res){Party.available(function(ok, info){res([ok, info && info.name])})})")
        check(ok == [True, "party-hub"], "Party.available -> true when the hub answers /health", ok)
        page.evaluate("run()"); r = result(page)
        check(r and r["source"] == "hub" and r["first"] == "с хаба" and r["ms"] < 1000, "hub reachable -> cb(data, 'hub') in %s ms" % (r and r["ms"]), r)
        check(page.evaluate("JSON.parse(localStorage.getItem('party:pack:demo')).data.items.length") == 2, "copy stored in localStorage")
        page.evaluate("run({version: 2})"); r = result(page)
        check(r and r["source"] == "bundled", "pack version != expected version -> bundled fallback is used", r)
        # slow hub: answer after 4 s
        page.evaluate("localStorage.clear()")
        def slow(route): time.sleep(4); route.continue_()
        page.route("**/packs/demo.json", slow)
        page.evaluate("run()"); r = result(page)
        check(r and r["source"] == "bundled" and 2400 <= r["ms"] <= 3200, "slow hub, no cache -> bundled after the 2.5 s timeout (%s ms)" % (r and r["ms"]), r)
        end = time.time() + 6
        while time.time() < end and not page.evaluate("localStorage.getItem('party:pack:demo')"): time.sleep(0.1)
        check(page.evaluate("!!localStorage.getItem('party:pack:demo')") and page.evaluate("window.R.source") == "bundled", "late answer refreshed the localStorage cache in the background; cb was not called twice")
        page.unroute("**/packs/demo.json")
        hub.kill(); hub.wait()
        ok = page.evaluate("new Promise(function(res){Party.available(function(ok){res(ok)})})")
        check(ok is False, "Party.available -> false when the hub is down")
        page.evaluate("run()"); r = result(page)
        check(r and r["source"] == "cache" and r["first"] == "с хаба", "hub down -> last copy from localStorage ('cache') in %s ms" % (r and r["ms"]), r)
        page.evaluate("localStorage.clear(); run()"); r = result(page)
        check(r and r["source"] == "bundled" and r["first"] == "встроенное", "hub down, no cache -> bundled data", r)
        # size guard
        big = {"version": 1, "items": ["x" * 1000] * 2500}
        json.dump(big, open(os.path.join(TMP, "demo.json"), "w")); hub = start()
        page.evaluate("run()"); r = result(page)
        check(r and r["source"] == "hub" and r["n"] == 2500 and page.evaluate("localStorage.getItem('party:pack:demo')") is None, "2.5 MB pack: delivered from the hub, not written to localStorage (size guard)", r)
        check(not errs, "no page errors", errs)
        # 1.2.1: window.PARTY_DEFAULT_HUB (baked in by kit/build.py --hub) sits below localStorage.PARTY_URL
        p2 = ctx.new_page()
        p2.add_init_script("window.PARTY_DEFAULT_HUB = 'https://cloud.example.workers.dev/';")
        p2.goto("file://" + os.path.join(HERE, "pack-page.html"))
        p2.evaluate("localStorage.removeItem('PARTY_URL')")
        check(p2.evaluate("Party.url()") == "https://cloud.example.workers.dev", "PARTY_DEFAULT_HUB replaces the LAN default", p2.evaluate("Party.url()"))
        p2.evaluate("localStorage.setItem('PARTY_URL', 'http://10.0.0.5:8787')")
        check(p2.evaluate("Party.url()") == "http://10.0.0.5:8787", "localStorage.PARTY_URL still overrides PARTY_DEFAULT_HUB")
        p2.evaluate("Party.configure({url: 'http://10.0.0.6:8787'})")
        check(p2.evaluate("Party.url()") == "http://10.0.0.6:8787", "Party.configure still overrides everything")
        p2.evaluate("localStorage.removeItem('PARTY_URL')")
        p3 = ctx.new_page(); p3.goto("file://" + os.path.join(HERE, "pack-page.html"))
        check(p3.evaluate("Party.url()") == "http://192.168.55.78:8787", "without PARTY_DEFAULT_HUB the LAN default is unchanged")
        b.close()
finally:
    if hub.poll() is None: hub.kill()
bad = [l for ok, l in results if not ok]
print("\n%d checks, %d failed" % (len(results), len(bad))); sys.exit(1 if bad else 0)
