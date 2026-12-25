#!/usr/bin/env python3
"""Screenshots for the README and the catalog card:  python3 tests/screenshots.py

Writes docs/screenshots/01-home-en.png … 06-lobby-en.png (TV 1920x1080, the phone 1080x1920) and docs/preview.png
(1280x720). Runs a local Party Hub on 127.0.0.1:8976 (temporary state) and eight emulated phones with English names;
the hub is stopped at the end. Everything on the pictures is the real game driven like a player would.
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
PORT = 8976
HUB = "http://127.0.0.1:%d" % PORT
URL = (ROOT / "src" / "index.html").as_uri() + "?hub=" + HUB
PHONE = dict(viewport={"width": 360, "height": 640}, device_scale_factor=3, is_mobile=True, has_touch=True)
PLAYERS = ["Anna", "Ben", "Chloe", "Dan", "Ellie", "Finn", "Grace", "Harry"]
CFG = {"preset": "classic", "theme": "city", "intro": True, "night": 120, "speech": 60, "vote": 45, "nominate": "nom",
       "tie": "revote", "last": "all", "lastSecs": 60, "reveal": True, "comShoot": False, "unanimous": False,
       "fest": "auto", "snow": True}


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


def tv_page(browser, lang, today="2026-06-15"):
    ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    ctx.add_init_script("window.MAFIA_TODAY = %r;" % today)
    ctx.add_init_script("localStorage.setItem('tv.mafia.cfg', %r);" % __import__("json").dumps(CFG))
    page = ctx.new_page()
    page.goto(URL + ("&lang=ru" if lang == "ru" else ""))
    page.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
    page.wait_for_function("() => /is-ok/.test(TV.current().root.querySelector('.mf-hubchip').className)", timeout=10000)
    page.wait_for_timeout(1200)
    return ctx, page


def buttons(ph):
    return ph.evaluate("() => Array.from(document.querySelectorAll('#view .opts .btn, #view .actions .btn')).filter(b => !b.disabled).map(b => b.textContent)")


def tap(ph, pattern):
    rx = re.compile(pattern)
    wait(lambda: any(rx.search(b) for b in buttons(ph)))
    ph.locator("#view .opts .btn:not(:disabled), #view .actions .btn:not(:disabled)").filter(has_text=rx).first.tap()
    ph.wait_for_timeout(150)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    tmp = tempfile.mkdtemp(prefix="mafia-docs-")
    hub = subprocess.Popen([sys.executable, str(ROOT.parent / "party" / "server.py"), "--host", "127.0.0.1", "--port", str(PORT),
                            "--state", tmp + "/state.json", "--packs-dir", tmp + "/packs", "--data-dir", tmp + "/data", "--no-build"],
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        wait(hub_up)
        with sync_playwright() as p:
            browser = p.chromium.launch()

            ctx, tv = tv_page(browser, "en")
            tv.screenshot(path=str(OUT / "01-home-en.png"))

            # a game of eight: lobby with the QR code, the deal, the first night
            tv.keyboard.press("Enter")
            wait(lambda: tv.evaluate("() => TV.current().name === 'lobby' && !!(Mf.party.state() || {}).code"))
            code = tv.evaluate("() => Mf.party.state().code")
            phones = {}
            for name in PLAYERS:
                pc = browser.new_context(**PHONE)
                ph = pc.new_page()
                ph.goto("%s/?r=%s" % (HUB, code))
                wait(lambda: ph.input_value("#code") == code)
                ph.fill("#name", name)
                ph.tap("#go")
                phones[name] = ph
            wait(lambda: len(tv.evaluate("() => Mf.party.state().order")) == len(PLAYERS))
            tv.evaluate("() => TV.focus(TV.current().root.querySelector('[data-id=\"start\"]'))")
            tv.wait_for_timeout(1500)
            tv.screenshot(path=str(OUT / "06-lobby-en.png"))

            tv.evaluate("() => TV.focus(TV.current().root.querySelector('[data-id=\"start\"]'))")
            tv.keyboard.press("Enter")
            wait(lambda: tv.evaluate("() => Mf.party.state().phase") == "deal")
            g = tv.evaluate("() => Mf.party.state()")
            by_role = {}
            for pid, role in g["roles"].items():
                by_role.setdefault(role, []).append(g["players"][pid]["name"])
            det = phones[by_role["com"][0]]
            wait(lambda: det.locator("#view .word").count() == 1)
            det.wait_for_timeout(700)
            det.screenshot(path=str(OUT / "03-phone-en.png"))
            for ph in phones.values():
                tap(ph, "^Got it")
            wait(lambda: tv.evaluate("() => Mf.party.state().phase") == "night")
            # three players make both night moves, so the counter on the TV moves
            for name in PLAYERS[:3]:
                for _ in range(2):
                    tap(phones[name], "^(Skip the move|Nobody)")
            tv.wait_for_timeout(2500)
            tv.screenshot(path=str(OUT / "02-play-en.png"))
            tv.evaluate("() => Mf.party.close()")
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

    Image.open(OUT / "01-home-en.png").resize((1280, 720), Image.LANCZOS).save(ROOT / "docs" / "preview.png", optimize=True)
    for f in sorted(OUT.glob("*.png")) + [ROOT / "docs" / "preview.png"]:
        print("%-30s %dx%d" % (f.relative_to(ROOT), *Image.open(f).size))


if __name__ == "__main__":
    main()
