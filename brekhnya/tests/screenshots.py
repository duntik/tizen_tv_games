#!/usr/bin/env python3
"""Screenshots for the README and the catalog card:  python3 tests/screenshots.py

Writes docs/screenshots/01-home-en.png … 06-paper-en.png (TV 1920x1080, the phone 1080x1920) and docs/preview.png
(1280x720). Runs a local Party Hub on 127.0.0.1:8978 (temporary state; the game uses its bundled questions) and
four emulated phones with English names; the hub is stopped at the end. One real question is played up to the
vote; it is the octopus question from the English set, put in place the same way tests/test_party.py does it.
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
PORT = 8978
HUB = "http://127.0.0.1:%d" % PORT
URL = (ROOT / "src" / "index.html").as_uri() + "?hub=" + HUB
PHONE = dict(viewport={"width": 360, "height": 640}, device_scale_factor=3, is_mobile=True, has_touch=True)
PLAYERS = ["Anna", "Ben", "Chloe", "Dan"]
LIES = {"Anna": "five", "Ben": "Seven!", "Chloe": "one big one", "Dan": "nine, all tiny"}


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


def tv_page(browser, lang, today="2026-07-10"):
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    ctx.add_init_script("window.BREK_TODAY = %r;" % today)
    page = ctx.new_page()
    page.goto(URL + ("&lang=ru" if lang == "ru" else ""))
    page.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
    page.wait_for_function("() => /is-ok/.test(TV.current().root.querySelector('.bn-hubchip').className)", timeout=10000)
    page.wait_for_timeout(1200)
    return ctx, page


def phone_kind(ph):
    return ph.evaluate("""() => { const v = document.querySelector('#view'); if (!v) return null;
      if (v.querySelector('form input.input:not([disabled])')) return 'text';
      if (v.querySelector('.opts .btn:not([disabled])')) return 'choice';
      return 'other'; }""")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    tmp = tempfile.mkdtemp(prefix="brek-docs-")
    hub = subprocess.Popen([sys.executable, str(ROOT.parent / "party" / "server.py"), "--host", "127.0.0.1", "--port", str(PORT),
                            "--state", tmp + "/state.json", "--packs-dir", tmp + "/packs", "--data-dir", tmp + "/data", "--no-build"],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        wait(hub_up)
        with sync_playwright() as p:
            browser = p.chromium.launch()

            ctx, tv = tv_page(browser, "en")
            tv.screenshot(path=str(OUT / "01-home-en.png"))

            # four players, one question up to the vote
            tv.keyboard.press("Enter")
            wait(lambda: tv.evaluate("() => TV.current().name === 'lobby' && !!(Brek.party.state() || {}).code"))
            code = tv.evaluate("() => Brek.party.state().code")
            phones = {}
            for name in PLAYERS:
                pc = browser.new_context(**PHONE)
                ph = pc.new_page()
                ph.goto("%s/?r=%s" % (HUB, code))
                wait(lambda: ph.input_value("#code") == code)
                ph.fill("#name", name)
                ph.tap("#go")
                phones[name] = ph
            wait(lambda: len(tv.evaluate("() => Brek.party.state().players")) == len(PLAYERS))
            tv.evaluate("() => TV.focus(TV.current().root.querySelector('[data-id=\"start\"]'))")
            tv.keyboard.press("Enter")
            wait(lambda: tv.evaluate("() => Brek.party.state().phase") == "pick")
            g = tv.evaluate("() => Brek.party.state()")
            chooser = phones[g["players"][g["Q"]["chooser"]]["name"]]
            wait(lambda: phone_kind(chooser) == "choice")
            chooser.locator("#view .opts .btn").first.tap()
            wait(lambda: tv.evaluate("() => Brek.party.state().phase") == "write")
            tv.evaluate("""() => { const g = Brek.party.state(); const it = Brek.data.items.filter(x => x.q.indexOf('An octopus has ____ hearts') >= 0)[0];
              g.Q.item = it.id; g.Q.cat = it.cat; Object.keys(g.players).forEach(id => Brek.party.sendPhase(id)); Brek.party.repaint(); }""")
            wait(lambda: all(phone_kind(ph) == "text" for ph in phones.values()))
            for name in PLAYERS[:-1]:
                ph = phones[name]
                ph.fill("#view form input.input", LIES[name])
                ph.tap("#view form .btn.primary")
                ph.wait_for_timeout(300)
            last = phones[PLAYERS[-1]]
            last.fill("#view form input.input", LIES[PLAYERS[-1]])
            last.wait_for_timeout(700)
            last.screenshot(path=str(OUT / "03-phone-en.png"))
            last.tap("#view form .btn.primary")
            wait(lambda: tv.evaluate("() => Brek.party.state().phase") == "vote")
            phones["Anna"].locator("#view .opts .btn").first.tap()
            tv.wait_for_timeout(2000)
            tv.screenshot(path=str(OUT / "02-play-en.png"))
            tv.evaluate("() => Brek.party.closeRoom()")
            ctx.close()
            for ph in phones.values():
                ph.context.close()

            # the one-remote mode
            ctx, tv = tv_page(browser, "en")
            tv.evaluate("() => TV.focus(TV.current().root.querySelector('[data-id=\"paper\"]'))")
            tv.keyboard.press("Enter")
            wait(lambda: tv.evaluate("() => TV.current().name") != "home")
            tv.wait_for_timeout(1500)
            tv.screenshot(path=str(OUT / "06-paper-en.png"))
            ctx.close()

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

    Image.open(OUT / "01-home-en.png").resize((1280, 720), Image.LANCZOS).save(ROOT / "docs" / "preview.png", optimize=True)
    for f in sorted(OUT.glob("*.png")) + [ROOT / "docs" / "preview.png"]:
        print("%-30s %dx%d" % (f.relative_to(ROOT), *Image.open(f).size))


if __name__ == "__main__":
    main()
