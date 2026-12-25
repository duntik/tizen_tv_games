#!/usr/bin/env python3
"""Screenshots for the README and the catalog card:  python3 tests/screenshots.py

Writes docs/screenshots/01-home-en.png … 05-festive-en.png (1920x1080; the phone 1080x1920) and docs/preview.png
(1280x720). Runs a local Party Hub on 127.0.0.1:8958 (temporary state, no content packs) so the phone tile is
available and three emulated phones can join; the hub is stopped at the end. The page clock is set to June
(no festive look) for every shot except 05, which is taken on 20 December.
"""
import json
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import JS_FAKE_DATE   # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "screenshots"
PORT = 8958
HUB = "http://127.0.0.1:%d" % PORT
URL = (ROOT / "src" / "index.html").as_uri()
OFF_SEASON, IN_SEASON = "2026-06-15T18:00:00", "2026-12-20T18:00:00"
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


def tv_page(browser, lang, date=OFF_SEASON):
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    page = ctx.new_page()
    page.add_init_script(JS_FAKE_DATE % json.dumps(date))
    page.add_init_script("try { localStorage.setItem('PARTY_URL', %s); } catch (e) {}" % json.dumps(HUB))
    page.goto(URL + ("?lang=ru" if lang == "ru" else ""))
    page.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
    wait(lambda: not page.evaluate("() => document.querySelector('[data-id=party]').classList.contains('is-off')")
         and page.evaluate("() => /Everyone|Каждый/.test(document.querySelector('[data-id=party] .tv-tile-sub').textContent)"), 15)
    page.wait_for_timeout(1200)
    return ctx, page


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    tmp = tempfile.mkdtemp(prefix="hl-docs-")
    hub = subprocess.Popen([sys.executable, str(ROOT.parent / "party" / "server.py"), "--host", "127.0.0.1", "--port", str(PORT),
                            "--state", tmp + "/state.json", "--no-packs"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        wait(hub_up)
        with sync_playwright() as p:
            browser = p.chromium.launch()

            ctx, tv = tv_page(browser, "en")
            tv.screenshot(path=str(OUT / "01-home-en.png"))
            tv.keyboard.press("Enter")                      # Play -> topics
            tv.wait_for_timeout(600)
            tv.keyboard.press("ArrowRight")                 # the first single topic
            tv.keyboard.press("Enter")
            tv.wait_for_function("() => TV.current().name === 'game' && TV.current().root.querySelectorAll('.hl-pick').length === 2")
            tv.wait_for_timeout(1500)
            tv.screenshot(path=str(OUT / "02-play-en.png"))
            ctx.close()

            # a party: three phones join, the first round reaches them
            ctx, tv = tv_page(browser, "en")
            tv.evaluate("() => TV.go('party')")
            wait(lambda: len(tv.evaluate("() => (TV.current().root.querySelector('.hl-code') || {}).textContent || ''")) == 4, 15)
            code = tv.evaluate("() => TV.current().root.querySelector('.hl-code').textContent")
            phones = []
            for name in PLAYERS:
                pc = browser.new_context(**PHONE)
                ph = pc.new_page()
                ph.goto("%s/?r=%s" % (HUB, code))
                ph.fill("#name", name)
                ph.tap("#go")
                phones.append(ph)
            wait(lambda: tv.evaluate("() => TV.current().root.querySelectorAll('.hl-player').length") == 3, 15)
            tv.wait_for_timeout(500)
            tv.evaluate("() => TV.focus('[data-id=\"start\"]')")
            tv.keyboard.press("Enter")
            wait(lambda: all(ph.locator(".opts .btn:not(:disabled)").count() == 2 for ph in phones), 15)
            phones[0].wait_for_timeout(900)
            phones[0].screenshot(path=str(OUT / "03-phone-en.png"))
            ctx.close()

            ctx, tv = tv_page(browser, "ru")
            tv.screenshot(path=str(OUT / "04-home-ru.png"))
            ctx.close()

            ctx, tv = tv_page(browser, "en", IN_SEASON)
            tv.wait_for_timeout(1200)
            tv.screenshot(path=str(OUT / "05-festive-en.png"))
            ctx.close()
            browser.close()
    finally:
        hub.terminate()
        hub.wait(timeout=10)
        shutil.rmtree(tmp, ignore_errors=True)

    Image.open(OUT / "02-play-en.png").resize((1280, 720), Image.LANCZOS).save(ROOT / "docs" / "preview.png", optimize=True)
    for f in sorted(OUT.glob("*.png")) + [ROOT / "docs" / "preview.png"]:
        print("%-30s %dx%d" % (f.relative_to(ROOT), *Image.open(f).size))


if __name__ == "__main__":
    main()
