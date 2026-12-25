#!/usr/bin/env python3
"""Screenshots for the README and the catalog card: docs/screenshots/*.png (1920x1080, phone 1080x1920) and
docs/preview.png (1280x720). Not a test: it drives the real game like the tests do and saves what it sees.

    python3 tests/docs_shots.py

Uses its own hub port (8943), so it can run next to the test suite. The hub has no packs built, so the board
is made of the game's own bundled themes.
"""
import json, os, sys, tempfile, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C
C.PORT = 8943
C.HUB = "http://127.0.0.1:8943"
from common import ROOT, SRC, RESTORE_JS, start_hub, stop_hub, wait, screen, go_ok, app, buzz_ready, tap_opt, has
from playwright.sync_api import sync_playwright
from PIL import Image

OUT = os.path.join(ROOT, "docs", "screenshots")
PHONE = dict(viewport={"width": 360, "height": 640}, device_scale_factor=3, is_mobile=True, has_touch=True,
             user_agent=C.IPHONE["user_agent"])
NAMES = ["Emma", "Oliver", "Grace"]


def tv_page(browser, today, lang=""):
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    page = ctx.new_page()
    page.add_init_script(RESTORE_JS)
    page.add_init_script("window.PARTY_URL = %s; window.SVOYA_TODAY = %s;" % (json.dumps(C.HUB), json.dumps(today)))
    page.goto("file://" + SRC + lang)
    page.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
    wait(lambda: "connected" in page.inner_text(".hub-chip").lower() or "на связи" in page.inner_text(".hub-chip").lower(), 15)
    return ctx, page


def save(page, name, pause=900):
    page.wait_for_timeout(pause)
    page.screenshot(path=os.path.join(OUT, name))
    print("  saved", os.path.join(OUT, name))


def main():
    os.makedirs(OUT, exist_ok=True)
    tmp = tempfile.mkdtemp(prefix="svoya-docs-")
    hub = start_hub(tmp)
    try:
        with sync_playwright() as pw:
            b = pw.chromium.launch()
            for name, day, lang in (("01-home-en.png", "2026-07-10", ""), ("04-home-ru.png", "2026-07-10", "?lang=ru"),
                                    ("05-festive-en.png", "2026-12-20", "")):
                ctx, tv = tv_page(b, day, lang)
                save(tv, name, 1500)
                ctx.close()

            ctx, tv = tv_page(b, "2026-07-10")
            go_ok(tv, "phones")
            assert wait(lambda: screen(tv) == "lobby")
            code = wait(lambda: tv.evaluate("() => SVOYA.hub().code"))
            ph = {}
            for n in NAMES:
                p = b.new_context(**PHONE).new_page()
                p.goto("%s/?r=%s&l=en" % (C.HUB, code))
                p.fill("#name", n)
                p.tap("#go")
                ph[n] = p
            assert wait(lambda: tv.evaluate("() => TV.current().root.querySelectorAll('.sv-pchip').length") == 3)
            go_ok(tv, "start")
            assert wait(lambda: screen(tv) == "game")
            picker = app(tv, "G.P[G.picker].name")
            assert wait(lambda: has(ph[picker], "Choose a theme"))
            save(tv, "02-play-en.png", 1200)
            r, c = 1, 2
            tap_opt(ph[picker], app(tv, "G.rounds[0].rows[%d].title" % r))
            assert wait(lambda: has(ph[picker], "Choose a price"))
            tap_opt(ph[picker], str(app(tv, "G.rounds[0].rows[%d].cells[%d].price" % (r, c))))
            assert wait(lambda: app(tv, "G.cur && G.cur.stage") == "read")
            tv.keyboard.press("Enter")                       # the host gives the signal
            other = [n for n in NAMES if n != picker][0]
            assert wait(lambda: buzz_ready(ph[other]))
            save(ph[other], "03-phone-en.png", 400)
            b.close()
    finally:
        stop_hub(hub)

    img = Image.open(os.path.join(OUT, "02-play-en.png")).convert("RGB").resize((1280, 720), Image.LANCZOS)
    img.save(os.path.join(ROOT, "docs", "preview.png"), optimize=True)
    print("  saved", os.path.join(ROOT, "docs", "preview.png"))


if __name__ == "__main__":
    main()
