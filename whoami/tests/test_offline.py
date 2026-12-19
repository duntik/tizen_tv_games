#!/usr/bin/env python3
"""«Кто я?» with the hub unreachable (PARTY_URL points at a dead port): the game needs phones, so it must say so
clearly and keep every other screen working. Also: focus walks, Back flows, exit dialog, no network except /health
and the pack request, no console errors.

    python3 tests/test_offline.py
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import *
from playwright.sync_api import sync_playwright

DEAD = "http://127.0.0.1:9"


def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
        ctx.add_init_script("window.PARTY_URL = '%s'; window.WHO_TODAY = '%s';" % (DEAD, OFF_SEASON))
        tv = ctx.new_page()
        attach(tv, tolerate_hub=True)
        requests = []
        tv.on("request", lambda r: requests.append(r.url) if not r.url.startswith("file:") and not r.url.startswith("data:") else None)
        tv.goto(URL)
        tv.wait_for_timeout(3500)
        check(screen(tv) == "home", "home screen")
        check(tv.evaluate("() => WhoApp.hub().state") == "off", "hub detected as unreachable")
        txt = tv.evaluate("() => document.querySelector('.tv-stage').innerText")
        check("Нужны телефоны" in txt, "home explains that phones are needed")
        check("Хаб не отвечает" in txt, "hub chip says the hub is not answering")
        shot(tv, "30-home-no-hub")
        explore(tv, "home (no hub)")
        check(small_text(tv) == [] and overflow(tv) == [], "home: no small text, nothing outside")
        ok(tv, "mode-free")
        check(tv.evaluate("() => TV.dialogOpen()") and screen(tv) == "home", "a mode tile opens the «Нужны телефоны» dialog")
        shot(tv, "31-need-hub-dialog")
        check(small_text(tv) == [], "dialog: no small text")
        tv.keyboard.press("Enter")       # «Проверить ещё раз»
        tv.wait_for_timeout(3200)
        check(screen(tv) == "home" and not tv.evaluate("() => TV.dialogOpen()"), "re-check closes the dialog and stays home")
        # how to play
        ok(tv, "how")
        check(screen(tv) == "how", "«Как играть»")
        shot(tv, "32-how")
        explore(tv, "how")
        check(small_text(tv) == [] and overflow(tv) == [], "how: no small text, nothing outside")
        tv.keyboard.press("Enter")
        check(screen(tv) == "home", "«Понятно» returns home")
        # settings
        ok(tv, "prefs")
        check(screen(tv) == "prefs", "settings")
        shot(tv, "33-prefs")
        explore(tv, "prefs")
        check(small_text(tv) == [] and overflow(tv) == [], "prefs: no small text, nothing outside")
        snd = tv.evaluate("() => TV.sound()")
        ok(tv, "sound")
        check(tv.evaluate("() => TV.sound()") != snd, "sound toggles")
        ok(tv, "sound")
        ok(tv, "reset")
        check(tv.evaluate("() => TV.dialogOpen()"), "reset asks first")
        tv.keyboard.press("Escape")
        check(not tv.evaluate("() => TV.dialogOpen()") and screen(tv) == "prefs", "Back closes the dialog")
        tv.keyboard.press("Escape")
        check(screen(tv) == "home", "Back → home")
        tv.keyboard.press("Escape")
        check(tv.evaluate("() => TV.dialogOpen()"), "Back at home asks before exiting")
        shot(tv, "34-exit-dialog")
        tv.keyboard.press("Escape")
        check(not tv.evaluate("() => TV.dialogOpen()"), "Back again stays in the game")
        bad = [u for u in requests if not (u.startswith(DEAD + "/health") or u.startswith(DEAD + "/packs/whoami_cards.json"))]
        check(bad == [], "no network requests besides /health and the pack (%s)" % bad[:3])
        check(len(requests) >= 1, "the hub was asked (%d requests)" % len(requests))
        check(errors == [], "no console errors %s" % errors[:3])
        browser.close()
    print("\n%d checks passed" % len(passed))


if __name__ == "__main__":
    main()
