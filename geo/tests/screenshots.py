#!/usr/bin/env python3
"""Screenshots for the README and the catalog card:  python3 tests/screenshots.py

Writes docs/screenshots/01-home-en.png … 05-map-en.png (1920x1080; the phone 1080x1920) and docs/preview.png
(1280x720). Runs a local Party Hub on 127.0.0.1:8951 (temporary state, no content packs) so the phone tile is
available and three emulated phones can join; the hub is stopped at the end. Questions on the TV are put in
place with evaluate() so the pictures show chosen countries; everything else is the real game.
"""
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "screenshots"
PORT = 8951
HUB = "http://127.0.0.1:%d" % PORT
URL = (ROOT / "src" / "index.html").as_uri() + "?hub=" + HUB
DATE = "2026-06-15T18:00:00"
PHONE = dict(viewport={"width": 360, "height": 640}, device_scale_factor=3, is_mobile=True, has_touch=True)
PLAYERS = ["Anna", "Ben", "Chloe"]


def wait(fn, timeout=10.0):
    end = time.time() + timeout
    while time.time() < end:
        try:
            if fn():
                return True
        except Exception:
            pass
        time.sleep(0.1)
    raise RuntimeError("timed out")


def hub_up():
    with urllib.request.urlopen(HUB + "/health", timeout=2) as r:
        return r.status == 200


def tv_page(browser, lang):
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    page = ctx.new_page()
    page.clock.install(time=DATE)
    page.goto(URL + ("&lang=ru" if lang == "ru" else ""))
    page.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
    page.wait_for_function("() => GeoUI.Hub.state === 'ok'")
    page.wait_for_timeout(900)
    return ctx, page


def stage(page, kind, iso, diff):
    """A free-play question about this country, with its picture loaded."""
    page.evaluate("""([kind, iso, diff]) => { const g = GeoUI.screens.game, s = g.st; if (s.nextT) { s.nextT.stop(); s.nextT = null; }
        s.locked = false; s.qs[s.i] = GeoCore.makeQuestion(kind, iso, diff, TV.rng('docs-' + iso)); g.ask(); }""", [kind, iso, diff])
    page.wait_for_function("() => GeoUI.screens.game.canAnswer()", timeout=8000)
    page.keyboard.press("ArrowRight")
    page.wait_for_timeout(1200)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    tmp = tempfile.mkdtemp(prefix="geo-docs-")
    hub = subprocess.Popen([sys.executable, str(ROOT.parent / "party" / "server.py"), "--host", "127.0.0.1", "--port", str(PORT),
                            "--state", tmp + "/state.json", "--no-packs"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        wait(hub_up)
        with sync_playwright() as p:
            browser = p.chromium.launch()

            ctx, tv = tv_page(browser, "en")
            tv.screenshot(path=str(OUT / "01-home-en.png"))

            tv.evaluate("() => TV.go('game', {mode: 'free', type: 'mix', region: 'world', diff: 'medium'})")
            stage(tv, "flag", "CA", "medium")
            tv.screenshot(path=str(OUT / "02-play-en.png"))
            stage(tv, "map", "GR", "medium")
            tv.screenshot(path=str(OUT / "05-map-en.png"))
            tv.evaluate("() => { const s = GeoUI.screens.game.st; if (s.nextT) { s.nextT.stop(); } s.done = true; TV.home(); }")
            ctx.close()

            # a party: three phones join, the first question reaches them
            ctx, tv = tv_page(browser, "en")
            tv.evaluate("() => TV.go('party')")
            tv.wait_for_function("() => GeoUI.screens.party.view === 'lobby' && GeoUI.screens.party.room && GeoUI.screens.party.room.code")
            code = tv.evaluate("() => GeoUI.screens.party.room.code")
            phones = []
            for name in PLAYERS:
                pc = browser.new_context(**PHONE)
                ph = pc.new_page()
                ph.goto("%s/?r=%s" % (HUB, code))
                wait(lambda: ph.input_value("#code") == code)
                ph.fill("#name", name)
                ph.tap("#go")
                phones.append(ph)
            wait(lambda: tv.locator(".lobby-players .pchip").count() == 3)
            tv.evaluate("() => { const t = TV.current().root.querySelector('[data-id=\"start\"]'); TV.focus(t); }")
            tv.keyboard.press("Enter")
            wait(lambda: all(ph.locator(".opts .btn:not(:disabled)").count() == 4 for ph in phones), 15)
            phones[1].locator(".opts .btn").nth(1).tap()
            phones[0].wait_for_timeout(700)
            phones[0].screenshot(path=str(OUT / "03-phone-en.png"))
            tv.evaluate("() => { const P = GeoUI.screens.party; if (P.room) { P.room.close(); } }")
            ctx.close()

            ctx, tv = tv_page(browser, "ru")
            tv.screenshot(path=str(OUT / "04-home-ru.png"))
            ctx.close()
            browser.close()
    finally:
        hub.terminate()
        hub.wait(timeout=10)
        shutil.rmtree(tmp, ignore_errors=True)

    Image.open(OUT / "01-home-en.png").resize((1280, 720), Image.LANCZOS).save(ROOT / "docs" / "preview.png", optimize=True)
    for f in sorted(OUT.glob("*.png")) + [ROOT / "docs" / "preview.png"]:
        print("%-28s %dx%d" % (f.relative_to(ROOT), *Image.open(f).size))


if __name__ == "__main__":
    main()
