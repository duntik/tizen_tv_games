#!/usr/bin/env python3
"""Phone mode with the New Year theme, against a real local hub.   python3 tests/test_party_newyear.py

Hub on 127.0.0.1:8802 (8801 is test_party.py's). TV clock shifted to 20 December. Lobby theme cycle offers
«Всё новогоднее» right after «Всё подряд»; a 10-round festive game with two phones; every round comes
from the festive themes; festive look and snow on the TV; out of season the theme is not offered."""
import json
import signal
import subprocess
import tempfile
import test_party as tp
from playwright.sync_api import sync_playwright
from common import *

tp.PORT = 8802
tp.HUB = HUB = "http://127.0.0.1:8802"
errors = []


def newyear_titles():
    js = "var fs=require('fs');eval(fs.readFileSync(%s,'utf8'));console.log(JSON.stringify(HL_NEWYEAR))" % json.dumps(str(ROOT / "src" / "data.js"))
    ny = json.loads(subprocess.run(["node", "-e", js], capture_output=True, text=True, check=True).stdout)
    return ny, {c["title"]: c for c in ny["categories"]}


NY, NY_BY_TITLE = newyear_titles()
tp.BY_TITLE.update(NY_BY_TITLE)          # tv_round() looks the truth up by the eyebrow's theme title


def open_lobby(tv):
    tv.wait_for_function("() => document.querySelector('[data-id=party] .tv-tile-sub').textContent.indexOf('Каждый') === 0", timeout=8000)
    tv.evaluate("() => TV.focus(document.querySelector('[data-id=party]'))")
    key(tv, "Enter", 500)
    check(screen(tv) == "party", "lobby opens")
    check(tp.wait(lambda: len(t(tv, ".hl-code")) == 4), "room code shown")
    return t(tv, ".hl-code")


def main():
    tmp = tempfile.mkdtemp(prefix="hl-party-ny-")
    hub = tp.start_hub(tmp)
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            iphone = pw.devices["iPhone 13"]

            print("== out of season: no festive theme in the lobby")
            ctx, tv = new_page(browser, hub=HUB, errors=errors, newyear=None, date="2027-03-10T12:00:00")
            open_lobby(tv)
            key(tv, "right")
            seen = []
            for _ in range(10):
                key(tv, "Enter", 200)
                seen.append(t(tv, "[data-id=cat] .tv-btn-note"))
            check(NY["title"] not in seen and "Всё подряд" in seen, "March: the theme cycle has no «%s»" % NY["title"], seen)
            key(tv, "Escape", 300); key(tv, "right"); key(tv, "Enter", 400)
            ctx.close()

            print("== in season: «Всё новогоднее» with two phones")
            ctx, tv = new_page(browser, hub=HUB, errors=errors, newyear=None, date="2026-12-20T19:00:00")
            code = open_lobby(tv)
            names = ["Мама", "Адам"]
            pctx = [browser.new_context(**iphone) for _ in names]
            phones = [c.new_page() for c in pctx]
            for p, n in zip(phones, names):
                p.goto("%s/?r=%s" % (HUB, code)); p.fill("#name", n); p.tap("#go")
            check(tp.wait(lambda: tv.evaluate("() => TV.current().root.querySelectorAll('.hl-player').length") == 2), "2 players in the lobby")
            key(tv, "right"); key(tv, "Enter", 300)
            check(NY["title"] in t(tv, "[data-id=cat]"), "one OK on «Тема» gives «%s»" % NY["title"], t(tv, "[data-id=cat]"))
            tidy(tv, "lobby (New Year theme)")
            tv.wait_for_timeout(2600)
            shot(tv, "80-lobby-newyear")
            key(tv, "left"); key(tv, "Enter", 700)
            check(screen(tv) == "pgame", "the festive party game starts")
            check(tv.evaluate("() => TV.current().root.classList.contains('hl-ny') && TV.current().root.querySelectorAll('.hl-snow .hl-flake').length >= 20"), "festive look and snow on the TV")
            cats = []
            for rnd in range(1, 11):
                r = tp.wait_question(tv, phones, rnd)
                check(r["cat"]["id"].startswith("ny_"), "round %d is festive (%s)" % (rnd, r["cat"]["title"]))
                cats.append(r["cat"]["id"])
                text = phones[0].inner_text("#view")
                check(r["a"] in text and r["b"] in text, "round %d: the phone names both items" % rnd)
                if rnd == 1:
                    tidy(tv, "party question (New Year)")
                    shot(tv, "81-party-newyear")
                    phones[0].screenshot(path=str(SHOTS / "82-phone-newyear.png"))
                tp.tap(phones[0], r["right"]); tp.tap(phones[1], 1 - r["right"])
                check(tp.wait(lambda: tp.revealed(tv)), "round %d revealed when both answered" % rnd)
                tv.wait_for_timeout(1100)
                if rnd == 1:
                    tidy(tv, "party reveal (New Year)")
                    shot(tv, "83-party-newyear-reveal")
                key(tv, "Enter", 500)
            check(len(set(cats)) >= 3, "the 10 rounds cover at least 3 festive themes (%s)" % sorted(set(cats)))
            check(tp.wait(lambda: screen(tv) == "pfinal"), "podium after 10 rounds")
            check(tp.wait(lambda: "Победа" in phones[0].inner_text("#view")), "the player who was always right wins on the phone")
            shot(tv, "84-party-newyear-final")
            for c in pctx:
                c.close()
            ctx.close()
            browser.close()
    finally:
        if hub.poll() is None:
            hub.send_signal(signal.SIGTERM)
            try:
                hub.wait(timeout=5)
            except Exception:
                hub.kill()
    check(not errors, "no console errors on the TV page", errors[:3])
    print("\nALL %d CHECKS PASSED" % len(passed))


if __name__ == "__main__":
    main()
