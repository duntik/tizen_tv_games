#!/usr/bin/env python3
"""Screenshots for the README and the catalog card:  python3 tests/screenshots.py

Writes docs/screenshots/01-home-en.png … 06-lobby-en.png (TV 1920x1080, the phone 1080x1920) and docs/preview.png
(1280x720). Runs a local Party Hub on 127.0.0.1:8977 (temporary state) and four emulated phones with English names;
the hub is stopped at the end. One real turn is played: the psychic's phone, the needle from a teammate's phone,
the other team's bet, the reveal on the TV.
"""
import re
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
PORT = 8977
HUB = "http://127.0.0.1:%d" % PORT
URL = (ROOT / "src" / "index.html").as_uri()
PHONE = dict(viewport={"width": 360, "height": 640}, device_scale_factor=3, is_mobile=True, has_touch=True)
PLAYERS = ["Anna", "Ben", "Chloe", "Dan"]


def wait(fn, timeout=15.0):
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


def tv_page(browser, lang, today="2026-07-01"):
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    ctx.add_init_script("window.PARTY_URL = %r; window.VOLNA_TODAY = %r;" % (HUB, today))
    page = ctx.new_page()
    page.goto(URL + ("?lang=ru" if lang == "ru" else ""))
    page.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
    page.wait_for_function("() => VolnaApp.hub().usable", timeout=10000)
    page.wait_for_timeout(1200)
    return ctx, page


def app(tv, expr):
    return tv.evaluate("() => { const G = VolnaApp.state(), L = VolnaApp.live(); return (%s); }" % expr)


def tv_ok(tv, data_id):
    tv.evaluate("(id) => TV.focus(TV.current().root.querySelector('[data-id=\"' + id + '\"]'))", data_id)
    tv.keyboard.press("Enter")


def tap(p, selector, text):
    rx = re.compile("^" + re.escape(text))
    loc = p.locator(selector).filter(has_text=rx)
    wait(lambda: loc.count() > 0)
    loc.first.tap()
    p.wait_for_timeout(200)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    tmp = tempfile.mkdtemp(prefix="volna-docs-")
    hub = subprocess.Popen([sys.executable, str(ROOT.parent / "party" / "server.py"), "--host", "127.0.0.1", "--port", str(PORT),
                            "--state", tmp + "/state.json", "--no-build"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        wait(hub_up)
        with sync_playwright() as p:
            browser = p.chromium.launch()

            ctx, tv = tv_page(browser, "en")
            tv.screenshot(path=str(OUT / "01-home-en.png"))

            tv_ok(tv, "mode-teams")
            wait(lambda: tv.evaluate("() => TV.current().name") == "lobby" and tv.evaluate("() => VolnaApp.hub().code"))
            code = tv.evaluate("() => VolnaApp.hub().code")
            phones = {}
            for name in PLAYERS:
                pc = browser.new_context(**PHONE)
                ph = pc.new_page()
                ph.goto("%s/?r=%s" % (HUB, code))
                wait(lambda: ph.input_value("#code") == code)
                ph.fill("#name", name)
                ph.tap("#go")
                phones[name] = ph
            wait(lambda: tv.locator(".lobby .pl").count() == len(PLAYERS))
            tv.evaluate("() => TV.focus(TV.current().root.querySelector('[data-id=\"start\"]'))")
            tv.wait_for_timeout(1500)
            tv.screenshot(path=str(OUT / "06-lobby-en.png"))

            # one turn: psychic, needle, bet, reveal
            tv_ok(tv, "start")
            wait(lambda: app(tv, "G.phase") == "prep")
            names = lambda team: [app(tv, "G.P[%r].name" % i) for i in app(tv, "G.teams[%d].members" % team)]
            psy = phones[app(tv, "G.P[G.psychic].name")]
            mate = phones[[n for n in names(0) if phones[n] is not psy][0]]
            opp = phones[names(1)[0]]
            target = app(tv, "G.target")
            wait(lambda: psy.evaluate("() => { const w = document.querySelector('.cardbox .word'); return w && w.textContent.trim(); }") == str(target))
            psy.wait_for_timeout(700)
            psy.screenshot(path=str(OUT / "03-phone-en.png"))
            tap(psy, ".actions .btn:not([disabled])", "Clue given")
            wait(lambda: app(tv, "G.phase") == "guess")
            aim = target + 4 if target <= 90 else target - 4
            tap(mate, ".opts .btn:not([disabled])", "Enter a number")
            wait(lambda: mate.locator(".pad").count() == 1)
            for d in str(aim):
                mate.locator(".pad .btn").filter(has_text=re.compile("^" + d + "$")).first.tap()
            mate.locator(".pad .btn.go").first.tap()
            wait(lambda: app(tv, "G.needle") == aim)
            tap(mate, ".opts .btn:not([disabled])", "Done")
            tap(mate, ".opts .btn:not([disabled])", "Yes, lock it")
            wait(lambda: app(tv, "G.phase") == "bet")
            tap(opp, ".opts .btn:not([disabled])", "◀ Left" if target < aim else "Right ▶")
            wait(lambda: app(tv, "L.revealed"))
            tv.wait_for_timeout(2500)
            tv.screenshot(path=str(OUT / "02-play-en.png"))
            ctx.close()
            for ph in phones.values():
                ph.context.close()

            ctx, tv = tv_page(browser, "ru")
            tv.screenshot(path=str(OUT / "04-home-ru.png"))
            ctx.close()

            ctx, tv = tv_page(browser, "en", today="2026-12-20")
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
