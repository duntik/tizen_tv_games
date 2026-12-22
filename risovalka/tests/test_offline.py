#!/usr/bin/env python3
"""«Рисовалка» without a hub: everything that does not need phones works, phone modes explain themselves.

    python3 tests/test_offline.py

Covers: home with the «нужны телефоны» line, the need-hub dialog from both mode tiles, «Как играть», settings
(sound, hub check, New Year mode cycle, snow, stats reset dialog), focus walks on every screen, Back everywhere incl.
the exit dialog, no text under 28 px, nothing outside the stage, no network requests except the hub probes,
no console errors.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import *
from playwright.sync_api import sync_playwright


def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        ctx_reqs = []
        tv = open_tv(browser, hub=DEAD_HUB, tolerate_hub=True)
        tv.on("request", lambda r: ctx_reqs.append(r.url))
        check(wait(lambda: "не отвечает" in tv.inner_text(".hub-chip"), 8), "home: the hub chip says it is not answering")
        check(wait(lambda: tv.query_selector(".home-warn.is-on")), "home: a line explains that phones are needed")
        shot(tv, "30-home-no-hub")
        explore(tv, "home (no hub)")
        check(not small_text(tv), "home: no text under 28 px")
        ok(tv, "mode-classic")
        check(tv.evaluate("TV.dialogOpen()") and "Нужны телефоны" in tv.inner_text(".tv-dialog"), "«Угадай рисунок» without the hub: a dialog explains why")
        shot(tv, "31-need-hub")
        check(not small_text(tv), "need-hub dialog: no text under 28 px")
        tv.keyboard.press("Escape")
        check(not tv.evaluate("TV.dialogOpen()") and screen(tv) == "home", "Back closes the dialog")
        ok(tv, "mode-chain")
        check(tv.evaluate("TV.dialogOpen()"), "«Испорченный телефон» too")
        dialog_pick(tv, "Проверить ещё раз")
        check(wait(lambda: tv.query_selector(".tv-toast") and "не отвечает" in tv.inner_text(".tv-toast"), 6), "«Проверить ещё раз» checks the hub again")

        ok(tv, "how")
        check(wait(lambda: screen(tv) == "how"), "«Как играть» opens")
        shot(tv, "32-how")
        explore(tv, "how")
        check(not small_text(tv), "how: no text under 28 px")
        check(not overflow(tv), "how: nothing outside the stage")
        tv.keyboard.press("Enter")
        check(wait(lambda: screen(tv) == "home"), "«Понятно» returns home")

        ok(tv, "prefs")
        check(wait(lambda: screen(tv) == "prefs"), "settings open")
        shot(tv, "33-prefs")
        explore(tv, "prefs")
        check(not small_text(tv), "prefs: no text under 28 px")
        ok(tv, "sound")
        check("выключен" in tv.inner_text("[data-id=sound]"), "sound can be switched off")
        ok(tv, "sound")
        ok(tv, "nymode")
        check("всегда" in tv.inner_text("[data-id=nymode]"), "New Year mode: авто → всегда")
        ok(tv, "nymode")
        check("выключен" in tv.inner_text("[data-id=nymode]"), "…→ выключен")
        ok(tv, "nymode")
        check("авто" in tv.inner_text("[data-id=nymode]"), "…→ авто")
        ok(tv, "snow")
        check("выключен" in tv.inner_text("[data-id=snow]"), "snow can be switched off")
        ok(tv, "snow")
        ok(tv, "reset")
        check(tv.evaluate("TV.dialogOpen()"), "resetting statistics asks first")
        tv.keyboard.press("Escape")
        tv.keyboard.press("Escape")
        check(wait(lambda: screen(tv) == "home"), "Back from settings goes home")
        tv.keyboard.press("Escape")
        check(tv.evaluate("TV.dialogOpen()") and "Выйти" in tv.inner_text(".tv-dialog"), "Back on home asks to exit")
        shot(tv, "34-exit")
        tv.keyboard.press("Escape")
        check(not tv.evaluate("TV.dialogOpen()"), "…and Back again stays")
        other = [u for u in ctx_reqs if not u.startswith("file://") and not u.startswith(DEAD_HUB)]
        check(not other, "no requests except hub probes: %s" % other[:3])
        check(not errors, "no console errors: %s" % errors[:3])
        browser.close()
    print("\n%d checks passed" % len(passed))


if __name__ == "__main__":
    main()
