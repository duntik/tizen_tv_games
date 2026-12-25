#!/usr/bin/env python3
"""Kit 1.4 "first paint": TV.onReady / tvkit:ready, TV_BOOT_BUSY, no entrance animation on the first screen,
the stage scaled before TV.init, entrance animations finished under the TV shell.

    python3 tests/test_ready.py
"""
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

KIT = Path(__file__).resolve().parent.parent
DEMO = (KIT / "demo" / "src" / "index.html").as_uri() + "?lang=ru"
passed, failed = [], []


def check(cond, name):
    (passed if cond else failed).append(name)
    print(("  ok  " if cond else "  FAIL  ") + name)


TRACE = """
window.__t = {};
document.addEventListener('tvkit:ready', function () {
  window.__t.ready = performance.now();
  window.__t.cls = document.documentElement.className;
});
"""

PAGE = """<!DOCTYPE html><html><head><meta charset="utf-8"><link rel="stylesheet" href="%(kit)s/tvkit.css">
<style>.late { animation: tv-pop-in 600ms both; } .loop { animation: tv-pulse 900ms infinite; }</style></head>
<body><div class="tv-stage"></div><script src="%(kit)s/tvkit.js"></script>
<script>
window.__early = document.querySelector('.tv-stage').style.transform;
%(script)s
</script></body></html>"""


def page_with(tmp, name, script):
    f = Path(tmp) / name
    f.write_text(PAGE % {"kit": KIT.as_uri(), "script": script}, encoding="utf-8")
    return f.as_uri()


def main():
    with sync_playwright() as p, tempfile.TemporaryDirectory() as tmp:
        b = p.chromium.launch()
        errors = []

        # 1. the demo: ready fires once, after the first screen, with html.tv-ready
        pg = b.new_page(viewport={"width": 1920, "height": 1080})
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.add_init_script(TRACE)
        pg.goto(DEMO)
        pg.wait_for_function("window.__t && window.__t.ready", timeout=5000)
        t = pg.evaluate("window.__t")
        check("tv-ready" in t["cls"], "demo: <html> has tv-ready when tvkit:ready fires")
        check(pg.evaluate("TV.isReady()"), "demo: TV.isReady()")
        check(pg.evaluate("document.querySelector('.tv-screen').classList.contains('tv-screen--first')"), "demo: first screen is .tv-screen--first")
        check(pg.evaluate("getComputedStyle(document.querySelector('.tv-screen--first')).animationName") == "none",
              "demo: first screen has no entrance animation")
        late = pg.evaluate("new Promise(function (r) { var t0 = performance.now(); TV.onReady(function () { r(performance.now() - t0); }); })")
        check(late < 100, "demo: TV.onReady after the ready is called at once (%.0f ms)" % late)
        pg.keyboard.press("Enter")
        pg.wait_for_timeout(100)
        names = pg.evaluate("[].map.call(document.querySelectorAll('.tv-screen'), function (s) { return getComputedStyle(s).animationName; })")
        check(len(names) >= 2 and names[-1] == "tv-screen-in", "demo: later screens keep the entrance animation (%s)" % names)
        pg.close()

        # 2. settling: a screen redrawn twice within the quiet window holds the ready until it is quiet
        url = page_with(tmp, "settle.html", """
          TV.init({id: 'ready-test'});
          var n = 0;
          TV.screen('home', {render: function (root) { root.appendChild(TV.el('div', 'tv-btn', 'v' + n)).setAttribute('data-focus', ''); }});
          TV.go('home');
          window.__first = performance.now();
          /* two redraws, each within the 200 ms quiet window of the one before */
          setTimeout(function () { n = 1; TV.refresh(); }, 120);
          setTimeout(function () { n = 2; TV.refresh(); window.__redraw = performance.now(); }, 270);
        """)
        pg = b.new_page(viewport={"width": 1920, "height": 1080})
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.add_init_script(TRACE)
        pg.goto(url)
        pg.wait_for_function("window.__t && window.__t.ready", timeout=5000)
        r = pg.evaluate("[window.__t.ready, window.__first, window.__redraw, document.querySelector('.tv-stage').textContent]")
        check(r[0] > r[2] + 150, "settle: ready %.0f ms after the redraw (needs a quiet stage)" % (r[0] - r[2]))
        check(r[3] == "v2", "settle: at the ready the stage shows the redrawn screen")
        pg.close()

        # 3. TV_BOOT_BUSY holds the ready, but never longer than ~2 s after the first screen
        for busy_ms, lo, hi in ((700, 650, 1300), (60000, 1900, 2800)):
            url = page_with(tmp, "busy%d.html" % busy_ms, """
              var until = performance.now() + %d;
              window.TV_BOOT_BUSY = function () { return performance.now() < until; };
              TV.init({id: 'ready-test'});
              TV.screen('home', {render: function (root) { root.appendChild(TV.el('div', 'tv-btn', 'x')).setAttribute('data-focus', ''); }});
              TV.go('home');
              window.__first = performance.now();
            """ % busy_ms)
            pg = b.new_page(viewport={"width": 1920, "height": 1080})
            pg.on("pageerror", lambda e: errors.append(str(e)))
            pg.add_init_script(TRACE)
            pg.goto(url)
            pg.wait_for_function("window.__t && window.__t.ready", timeout=6000)
            d = pg.evaluate("window.__t.ready - window.__first")
            check(lo <= d <= hi, "busy %d ms: ready %.0f ms after the first screen (expected %d..%d)" % (busy_ms, d, lo, hi))
            pg.close()

        # 4. the stage is scaled as soon as tvkit.js runs (before TV.init), at 1280x720
        url = page_with(tmp, "early.html", "")
        pg = b.new_page(viewport={"width": 1280, "height": 720})
        pg.goto(url)
        early = pg.evaluate("window.__early")
        check("scale(0.666" in early, "stage scaled before TV.init at 1280x720 (%s)" % early)
        pg.close()

        # 5. under the shell (window.TV_SHELL) short entrance animations are finished at the ready, loops are left
        url = page_with(tmp, "shell.html", """
          TV.init({id: 'ready-test'});
          TV.screen('home', {render: function (root) {
            root.appendChild(TV.el('div', 'tv-btn late', 'late')).setAttribute('data-focus', '');
            root.appendChild(TV.el('div', 'loop', 'loop'));
          }});
          TV.go('home');
        """)
        for shell in (True, False):
            pg = b.new_page(viewport={"width": 1920, "height": 1080})
            pg.on("pageerror", lambda e: errors.append(str(e)))
            pg.add_init_script(TRACE + ("window.TV_SHELL = {hub: 'x'};" if shell else ""))
            pg.goto(url)
            pg.wait_for_function("window.__t && window.__t.ready", timeout=5000)
            st = pg.evaluate("""(function () {
              var a = document.querySelector('.late').getAnimations()[0], l = document.querySelector('.loop').getAnimations()[0];
              return [a ? a.playState : 'none', l ? l.playState : 'none'];
            })()""")
            if shell:
                check(st[0] in ("finished", "none"), "shell: the 600 ms entrance animation is finished at the ready (%s)" % st[0])
                check(st[1] == "running", "shell: an infinite animation keeps running (%s)" % st[1])
            else:
                check(st[0] == "running", "browser: the entrance animation plays out (%s)" % st[0])
            pg.close()

        check(not errors, "no page errors %s" % errors[:3])
        b.close()
    print("\n%d checks, %d failed" % (len(passed) + len(failed), len(failed)))
    for f in failed:
        print("  FAILED: " + f)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
