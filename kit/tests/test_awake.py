#!/usr/bin/env python3
"""Kit 1.2: keep the screen awake while a kit app is in the foreground.

    python3 kit/tests/test_awake.py

* Samsung shim (window.tizen with power/application/tvinputdevice + window.webapis.appcommon, every call
  recorded): TV.init -> tizen.power.request('SCREEN','SCREEN_NORMAL') + setScreenSaver(SCREEN_SAVER_OFF);
  the page hidden -> release + SCREEN_SAVER_ON; visible again -> request again; TV.exit -> release;
  TV.keepAwake(false/true) at run time; TV.init({keepAwake:false}) -> nothing at all.
* webapis.js missing -> only tizen.power is used; the kit never injects a script itself (build.py adds the tag).
* Plain browser and a webOS user agent: no calls, no errors.
* build.py: the .wgt index.html loads $WEBAPIS/webapis/webapis.js before tvkit.js, config.xml has the power
  privilege; the .ipk appinfo.json has screenSaverProperties.preferredType 2; src/index.html is untouched;
  game.json "keep_awake": false leaves both out.
"""
import io
import json
import shutil
import subprocess
import sys
import tarfile
import tempfile
import zipfile
from pathlib import Path

from playwright.sync_api import sync_playwright

KIT = Path(__file__).resolve().parent.parent
TMP = Path(tempfile.mkdtemp(prefix="kit-awake-"))
passed, failed = [], []


def check(cond, name, extra=None):
    (passed if cond else failed).append(name)
    print(("  ok  " if cond else "  FAIL  ") + name + ("" if cond or extra is None else "  -- %r" % (extra,)))


TIZEN_SHIM = r"""
window.__calls = [];
window.tizen = {
  power: { request: function (r, s) { __calls.push('request ' + r + ' ' + s); },
           release: function (r) { __calls.push('release ' + r); } },
  application: { getCurrentApplication: function () { return { exit: function () { __calls.push('exit'); } }; } },
  tvinputdevice: { registerKey: function () {} }
};
"""
WEBAPIS_SHIM = r"""
window.webapis = { appcommon: {
  AppCommonScreenSaverState: { SCREEN_SAVER_OFF: 0, SCREEN_SAVER_ON: 1 },
  setScreenSaver: function (st, ok) { (window.__calls = window.__calls || []).push('screensaver ' + (st === 0 ? 'off' : 'on')); if (ok) ok(); }
} };
"""
HIDDEN = r"""
window.__setHidden = function (h) {
  Object.defineProperty(document, 'hidden', { configurable: true, get: function () { return h; } });
  document.dispatchEvent(new Event('visibilitychange'));
};
"""


def page_html(opts):
    return ("<!DOCTYPE html><html><head><meta charset='utf-8'><link rel='stylesheet' href='tvkit.css'></head><body>"
            "<div class='tv-stage'></div><script src='tvkit.js'></script><script>"
            "TV.init(%s); TV.screen('home', {render: function (r) { var ui = TV.layout(r, {hints: [['OK','ok']]});"
            " ui.body.appendChild(TV.button('Кнопка', function () {}, '', {autofocus: true})); }}); TV.go('home');"
            "</script></body></html>" % json.dumps(opts))


def make_dir(name, opts, fake_webapis=False):
    d = TMP / name
    d.mkdir()
    for f in ("tvkit.js", "tvkit.css"):
        shutil.copyfile(str(KIT / f), str(d / f))
    (d / "index.html").write_text(page_html(opts), encoding="utf-8")
    if fake_webapis:
        (d / "$WEBAPIS" / "webapis").mkdir(parents=True)
        (d / "$WEBAPIS" / "webapis" / "webapis.js").write_text(WEBAPIS_SHIM, encoding="utf-8")
    return "file://" + str(d / "index.html")


def calls(page):
    return page.evaluate("window.__calls || []")


def run_browser():
    url = make_dir("on", {"id": "awake"})
    url_off = make_dir("off", {"id": "awake", "keepAwake": False})
    url_dyn = make_dir("dyn", {"id": "awake"}, fake_webapis=True)
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        errs = []

        def new(init, ua=None):
            ctx = b.new_context(viewport={"width": 1920, "height": 1080}, user_agent=ua) if ua else \
                b.new_context(viewport={"width": 1920, "height": 1080})
            ctx.add_init_script(HIDDEN + init)
            p = ctx.new_page()
            p.on("pageerror", lambda e: errs.append(str(e)))
            return p

        print("[1] Samsung: on by default")
        p = new(TIZEN_SHIM + WEBAPIS_SHIM)
        p.goto(url)
        p.wait_for_timeout(200)
        check(calls(p) == ["request SCREEN SCREEN_NORMAL", "screensaver off"], "TV.init keeps the screen on (power + screensaver off)", calls(p))
        st = p.evaluate("TV.keepAwake()")
        check(st["want"] and st["on"] and st["platform"] == "tizen", "TV.keepAwake() reports the state", st)
        p.evaluate("__calls.length = 0; __setHidden(true)")
        check(calls(p) == ["release SCREEN", "screensaver on"], "app hidden -> released", calls(p))
        p.evaluate("__calls.length = 0; __setHidden(false)")
        check(calls(p) == ["request SCREEN SCREEN_NORMAL", "screensaver off"], "app visible again -> requested again", calls(p))
        p.evaluate("__calls.length = 0; TV.keepAwake(false)")
        check(calls(p) == ["release SCREEN", "screensaver on"], "TV.keepAwake(false) releases at run time", calls(p))
        p.evaluate("__calls.length = 0; TV.keepAwake(false); __setHidden(true); __setHidden(false)")
        check(calls(p) == [], "while switched off, visibility changes do nothing", calls(p))
        p.evaluate("__calls.length = 0; TV.keepAwake(true)")
        check(calls(p) == ["request SCREEN SCREEN_NORMAL", "screensaver off"], "TV.keepAwake(true) requests again", calls(p))
        p.evaluate("__calls.length = 0; TV.exit()")
        check(calls(p)[:2] == ["release SCREEN", "screensaver on"] and "exit" in calls(p), "TV.exit releases before closing", calls(p))
        p.evaluate("__calls.length = 0; __setHidden(true); __setHidden(false)")
        check(calls(p) == [], "after exit nothing is requested again", calls(p))

        print("[2] Samsung: opt-out")
        p = new(TIZEN_SHIM + WEBAPIS_SHIM)
        p.goto(url_off)
        p.wait_for_timeout(200)
        check(calls(p) == [], "TV.init({keepAwake:false}) calls nothing", calls(p))
        p.evaluate("__setHidden(true); __setHidden(false)")
        check(calls(p) == [], "…not even on visibility changes", calls(p))
        check(p.evaluate("TV.keepAwake().want") is False, "state says off")

        print("[3] Samsung without webapis.js in the page")
        p = new(TIZEN_SHIM)
        p.goto(url_dyn)            # a $WEBAPIS/webapis/webapis.js file exists next to this page: it must NOT be fetched
        p.wait_for_timeout(400)
        check(calls(p) == ["request SCREEN SCREEN_NORMAL"] and p.evaluate("TV.keepAwake().webapis") == "missing",
              "webapis missing: power still requested, the kit loads no script by itself", (calls(p), p.evaluate("TV.keepAwake()")))
        p.evaluate("__calls.length = 0; __setHidden(true)")
        check(calls(p) == ["release SCREEN"], "…and released on hide", calls(p))
        print("[4] browser and webOS: nothing to call")
        p = new("")
        p.goto(url)
        check(p.evaluate("TV.platform") == "browser" and p.evaluate("TV.keepAwake().want") is True, "browser: wanted, no platform call")
        p = new("window.PalmSystem = {};", ua="Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 Chrome/108 Safari/537.36 WebAppManager")
        p.goto(url)
        p.evaluate("__setHidden(true); __setHidden(false)")
        check(p.evaluate("TV.platform") == "webos" and p.evaluate("TV.keepAwake().webapis") == "none", "webOS: no webapis loading")
        check(not errs, "no page errors", errs)
        b.close()


def run_build():
    print("[5] build.py")
    game = TMP / "demo"
    shutil.copytree(str(KIT / "demo"), str(game), ignore=shutil.ignore_patterns("dist"))
    meta = json.loads((game / "game.json").read_text(encoding="utf-8"))
    meta["id"] = "TvKitAwake"            # the demo's own id predates the 10-character rule
    (game / "game.json").write_text(json.dumps(meta), encoding="utf-8")
    src_html_before = (game / "src" / "index.html").read_text(encoding="utf-8")
    r = subprocess.run([sys.executable, str(KIT / "build.py"), "--target", "all", str(game)], capture_output=True, text=True)
    check(r.returncode == 0, "build --target all", r.stdout + r.stderr)
    meta = json.loads((game / "game.json").read_text(encoding="utf-8"))
    wgt = game / "dist" / (meta["id"] + ".wgt")
    with zipfile.ZipFile(str(wgt)) as z:
        html = z.read("index.html").decode("utf-8")
        cfg = z.read("config.xml").decode("utf-8")
    i, j = html.find("$WEBAPIS/webapis/webapis.js"), html.find("tvkit.js")
    check(0 <= i < j, ".wgt index.html loads $WEBAPIS/webapis/webapis.js before tvkit.js")
    check('<tizen:privilege name="http://tizen.org/privilege/power"/>' in cfg, "config.xml has the power privilege")
    check((game / "src" / "index.html").read_text(encoding="utf-8") == src_html_before and "WEBAPIS" not in src_html_before,
          "src/index.html is not touched (desktop tests stay offline)")
    ipk = next((game / "dist").glob("*.ipk"))
    info, ipk_html = appinfo(ipk)
    check(info.get("screenSaverProperties") == {"preferredType": 2}, "appinfo.json: screenSaverProperties.preferredType 2", info)
    check("WEBAPIS" not in ipk_html, ".ipk index.html has no Samsung webapis tag")
    meta["keep_awake"] = False
    (game / "game.json").write_text(json.dumps(meta), encoding="utf-8")
    r = subprocess.run([sys.executable, str(KIT / "build.py"), "--target", "all", str(game)], capture_output=True, text=True)
    with zipfile.ZipFile(str(wgt)) as z:
        html = z.read("index.html").decode("utf-8")
    info, _ = appinfo(ipk)
    check(r.returncode == 0 and "WEBAPIS" not in html and "screenSaverProperties" not in info, 'game.json "keep_awake": false leaves both out')


def appinfo(ipk):
    data = ipk.read_bytes()
    pos = 8
    members = {}
    while pos < len(data):
        name = data[pos:pos + 16].decode().strip().rstrip("/")
        size = int(data[pos + 48:pos + 58].decode().strip())
        members[name] = data[pos + 60:pos + 60 + size]
        pos += 60 + size + (size % 2)
    t = tarfile.open(fileobj=io.BytesIO(members["data.tar.gz"]), mode="r:gz")
    info = html = None
    for m in t.getmembers():
        if m.name.endswith("/appinfo.json"):
            info = json.loads(t.extractfile(m).read().decode("utf-8"))
        if m.name.endswith("/index.html") and "/applications/" in m.name:
            html = t.extractfile(m).read().decode("utf-8")
    return info, html


if __name__ == "__main__":
    run_browser()
    run_build()
    print("\n%d checks, %d failed" % (len(passed) + len(failed), len(failed)))
    for f in failed:
        print("   FAILED: " + f)
    sys.exit(1 if failed else 0)
