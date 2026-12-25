#!/usr/bin/env python3
"""Screenshots for the README and the catalog card: docs/screenshots/*.png (1920x1080, phone 1080x1920) and
docs/preview.png (1280x720). Not a test: it drives the real game like the tests do and saves what it sees.

    python3 tests/docs_shots.py

Uses its own ports (hub 8946, fake TMDB 8947) so it can run next to the test suite. The "Guess the film" mode
needs real film frames from TMDB, which the repository must not carry (copyright), so the play and phone shots
use "From the plot" with the bundled films; the home screen shows the frame counter of a pack built from the fake
TMDB in tests/fake_tmdb.py (only numbers are visible, no titles).
"""
import os, sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import common as C
C.PORT, C.TMDB_PORT = 8946, 8947
C.HUB, C.TMDB = "http://127.0.0.1:8946", "http://127.0.0.1:8947"
from common import attach, ok, start_hub, stop_hub, start_tmdb, wait_pack, tv_page, ROOT
from playwright.sync_api import sync_playwright
from PIL import Image

OUT = ROOT / "docs" / "screenshots"
INDEX = (ROOT / "src" / "index.html").as_uri()
PHONE = dict(viewport={"width": 360, "height": 640}, device_scale_factor=3, is_mobile=True, has_touch=True,
             user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
NAMES = ["Emma", "Oliver", "Grace"]


def st(tv, expr):
    return tv.evaluate("() => { const G = KADR.state(), L = KADR.live(); return (%s); }" % expr)


def until(fn, timeout=20):
    end = time.time() + timeout
    while time.time() < end:
        try:
            if fn():
                return True
        except Exception:
            pass
        time.sleep(0.1)
    raise AssertionError("timed out")


def save(page, name, pause=900):
    page.wait_for_timeout(pause)
    page.screenshot(path=str(OUT / name))
    print("  saved", OUT / name)


def home(browser, name, day, lang=""):
    ctx, tv = tv_page(browser, day=day)
    attach(tv, tolerate_hub=True)
    tv.goto(INDEX + lang)
    until(lambda: tv.evaluate("() => KADR.pack().frames > 100"))
    save(tv, name, 1500)
    ctx.close()


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    tmdb = start_tmdb()
    hub = start_hub()
    try:
        wait_pack()
        with sync_playwright() as pw:
            b = pw.chromium.launch()
            home(b, "01-home-en.png", "2026-07-01")
            home(b, "04-home-ru.png", "2026-07-01", "?lang=ru")
            home(b, "05-festive-en.png", "2026-12-20")
            b.close()
    finally:
        stop_hub(hub)
        stop_hub(tmdb)

    hub = start_hub(build=False, key=None)          # bundled films only: real titles, no frames
    try:
        with sync_playwright() as pw:
            b = pw.chromium.launch()
            ctx, tv = tv_page(b, day="2026-07-01")
            attach(tv, tolerate_hub=True)
            tv.goto(INDEX)
            until(lambda: "connected" in tv.evaluate("() => document.body.innerText").lower(), 15)
            ok(tv, "mode-plot"); tv.wait_for_timeout(600)
            until(lambda: tv.evaluate("() => KADR.hub().code"))
            code = tv.evaluate("() => KADR.hub().code")
            phones = []
            for n in NAMES:
                p = b.new_context(**PHONE).new_page()
                p.goto(C.HUB + "/?r=" + code + "&l=en")
                p.fill("#name", n)
                p.tap("#go")
                phones.append(p)
            until(lambda: tv.evaluate("() => document.querySelectorAll('.lobby-players .pl').length") == 3)
            ok(tv, "start")
            until(lambda: st(tv, "G && G.phase === 'q'"))
            A, B, _ = phones
            until(lambda: A.locator(".opts .btn:not([disabled])").count() == 4)
            c = st(tv, "G.R.correct")
            save(A, "03-phone-en.png", 600)
            A.locator(".opts .btn").nth(c).tap()
            time.sleep(0.5)
            B.locator(".opts .btn").nth((c + 2) % 4).tap()
            until(lambda: st(tv, "Object.keys(G.R.ans).length === 2"))
            save(tv, "02-play-en.png", 1200)
            b.close()
    finally:
        stop_hub(hub)

    img = Image.open(OUT / "01-home-en.png").convert("RGB").resize((1280, 720), Image.LANCZOS)
    img.save(ROOT / "docs" / "preview.png", optimize=True)
    print("  saved", ROOT / "docs" / "preview.png")


if __name__ == "__main__":
    main()
