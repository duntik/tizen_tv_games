#!/usr/bin/env python3
"""Screenshots for the README and the catalog card:  python3 tests/screenshots.py

Writes docs/screenshots/01-home-en.png … 05-festive-en.png (1920x1080; the phone 1080x1920) and docs/preview.png
(1280x720). Runs a local Party Hub on 127.0.0.1:8958 (temporary state, no content packs) so the phone tile is
available and three emulated phones can join; the hub is stopped at the end. The cards are placed with the
remote (arrows + OK), the right gap is read from the game, as in tests/test_solo.py.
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

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import OFF_SEASON, IN_SEASON, clock_script   # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "screenshots"
PORT = 8958
HUB = "http://127.0.0.1:%d" % PORT
URL = (ROOT / "src" / "index.html").as_uri() + "?hub=" + HUB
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
    ctx.add_init_script(clock_script(date))
    page = ctx.new_page()
    page.goto(URL + ("&lang=ru" if lang == "ru" else ""))
    page.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home' && Timeline.hub.ok === true", timeout=15000)
    page.wait_for_timeout(1200)
    return ctx, page


def place_right(page):
    page.wait_for_function("() => { const s = Timeline.debug(); return s && !s.busy && s.cur; }", timeout=15000)
    st = page.evaluate("""() => { const s = Timeline.debug(); let r = 0; while (r < s.line.length && s.line[r].y < s.cur.y) r++; return [s.gap, r]; }""")
    gap, right = st
    while gap < right:
        page.keyboard.press("ArrowRight"); gap += 1
    while gap > right:
        page.keyboard.press("ArrowLeft"); gap -= 1
    page.keyboard.press("Enter")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    tmp = tempfile.mkdtemp(prefix="timeline-docs-")
    hub = subprocess.Popen([sys.executable, str(ROOT.parent / "party" / "server.py"), "--host", "127.0.0.1", "--port", str(PORT),
                            "--state", tmp + "/state.json", "--no-packs"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        wait(hub_up)
        with sync_playwright() as p:
            browser = p.chromium.launch()

            ctx, tv = tv_page(browser, "en")
            tv.screenshot(path=str(OUT / "01-home-en.png"))
            tv.evaluate("() => TV.go('game', {mode: 'classic', cat: 'all', seed: 20261225})")
            for _ in range(6):
                place_right(tv)
                tv.wait_for_timeout(300)
            tv.wait_for_function("() => { const s = Timeline.debug(); return s && !s.busy && s.cur; }", timeout=15000)
            tv.keyboard.press("ArrowLeft")
            tv.wait_for_timeout(1200)
            tv.screenshot(path=str(OUT / "02-play-en.png"))
            ctx.close()

            # a party: three phones join, the first round reaches them
            ctx, tv = tv_page(browser, "en")
            tv.evaluate("() => TV.go('party')")
            wait(lambda: len(tv.inner_text(".pt-code").strip()) == 4, 15)
            code = tv.inner_text(".pt-code").strip()
            phones = []
            for name in PLAYERS:
                pc = browser.new_context(**PHONE)
                ph = pc.new_page()
                ph.goto("%s/?r=%s" % (HUB, code))
                ph.fill("#name", name)
                ph.tap("#go")
                phones.append(ph)
            wait(lambda: tv.locator(".pt-chip").count() == 3, 15)
            tv.evaluate("() => TV.focus('[data-id=\"main\"]')")
            tv.keyboard.press("Enter")
            wait(lambda: all(ph.locator(".row").count() == 4 for ph in phones), 15)
            phones[0].locator(".row").nth(2).locator(".mv.up").tap()
            phones[0].wait_for_timeout(800)
            phones[0].screenshot(path=str(OUT / "03-phone-en.png"))
            ctx.close()

            ctx, tv = tv_page(browser, "ru")
            tv.screenshot(path=str(OUT / "04-home-ru.png"))
            ctx.close()

            ctx, tv = tv_page(browser, "en", IN_SEASON)
            tv.wait_for_timeout(1500)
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
