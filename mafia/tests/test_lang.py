#!/usr/bin/env python3
"""Language switch (EN / RU): English on the first launch, the choice is remembered across reloads and new pages
(a TV app restart), '?lang=ru' forces Russian, the switch works from the home screen (TV.langButton) and from the
settings screen, and the remote alone reaches the switch. No hub needed (PARTY_URL points at a dead port)."""
import os, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
BASE = (ROOT / "src" / "index.html").as_uri()
CFG = {}  # filled by the game's copy below
passed = []


def check(cond, name):
    if not cond:
        raise AssertionError("FAIL: " + name)
    passed.append(name)
    print("  ok  " + name)


def wait(fn, timeout=6.0):
    end = time.time() + timeout
    while time.time() < end:
        try:
            if fn():
                return True
        except Exception:
            pass
        time.sleep(0.05)
    return False


def body(p):
    return p.evaluate("() => document.querySelector('.tv-stage').innerText")


def focused(p):
    return p.evaluate("() => TV.focused() ? TV.focused().textContent.trim() : ''")


def focus_by_keys(p, pred, keys):
    for k in keys:
        if pred(focused(p)):
            return True
        p.keyboard.press(k)
        p.wait_for_timeout(60)
    return pred(focused(p))


def run(cfg):
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
        ctx.add_init_script(cfg.get("init", "window.PARTY_URL = 'http://127.0.0.1:9';"))
        page = ctx.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(BASE)
        wait(lambda: page.evaluate("() => !!(window.TV && TV.current())"))
        page.wait_for_timeout(400)
        check(page.evaluate("() => window.LANG") == "en", "first launch: English")
        check(page.evaluate("() => document.documentElement.lang") == "en", "<html lang=en>")
        check(cfg["home_en"] in body(page), "home screen is in English (%s)" % cfg["home_en"])
        check(not any(ch in body(page) for ch in "абвгдеёжзиклмнопрстуфхцчшщыэюя"), "no Cyrillic on the English home screen")
        # reach the language button with the remote only
        keys = ["ArrowUp"] * 6 + ["ArrowRight"] * 4 + ["ArrowDown"] * 10 + ["ArrowLeft"] * 4 + ["ArrowUp"] * 3 + ["ArrowRight"] * 4
        check(focus_by_keys(page, lambda t: t.startswith("Language"), keys), "the remote reaches the language button on home")
        check(focused(page) == "Language: English", "button says «Language: English»")
        page.keyboard.press("Enter")
        check(wait(lambda: page.evaluate("() => window.LANG") == "ru" and cfg["home_ru"] in body(page)), "OK switches to Russian (%s)" % cfg["home_ru"])
        check("ru" in (page.evaluate("() => localStorage.getItem('tv.lang')") or ""), "choice stored in localStorage['tv.lang']")
        page.reload()
        wait(lambda: page.evaluate("() => !!(window.TV && TV.current())"))
        check(page.evaluate("() => window.LANG") == "ru" and cfg["home_ru"] in body(page), "Russian survives a reload")
        page.close()
        page = ctx.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(BASE)
        wait(lambda: page.evaluate("() => !!(window.TV && TV.current())"))
        check(page.evaluate("() => window.LANG") == "ru", "Russian survives an app restart (new page)")
        check(page.evaluate("() => document.documentElement.lang") == "ru", "<html lang=ru>")
        # settings → language row back to English
        if cfg.get("prefs_id"):
            page.evaluate("(id) => TV.focus('[data-id=\"' + id + '\"]', true)", cfg["prefs_id"])
            page.keyboard.press("Enter")
            check(wait(lambda: page.evaluate("() => TV.current().name") == cfg["prefs_screen"]), "settings open")
            check(focus_by_keys(page, lambda t: "Язык" in t or "Language" in t, ["ArrowUp"] * 12 + ["ArrowDown"] * 14),
                  "the remote reaches the language switch in settings")
            page.keyboard.press("Enter")
            check(wait(lambda: page.evaluate("() => window.LANG") == "en"), "settings switch → English")
            wait(lambda: page.evaluate("() => !!(window.TV && TV.current())"))
            page.reload()
            wait(lambda: page.evaluate("() => !!(window.TV && TV.current())"))
            check(page.evaluate("() => window.LANG") == "en" and cfg["home_en"] in body(page), "English survives a reload")
        page.close()
        # ?lang=ru forces Russian for testing, whatever is stored
        page = ctx.new_page()
        page.goto(BASE + "?lang=ru")
        wait(lambda: page.evaluate("() => !!(window.TV && TV.current())"))
        check(page.evaluate("() => window.LANG") == "ru" and cfg["home_ru"] in body(page), "?lang=ru forces Russian")
        page.close()
        browser.close()
    check(errors == [], "no page errors %s" % errors[:3])
    print("\n%d checks passed" % len(passed))


if __name__ == "__main__":
    run({"home_en": "How to play", "home_ru": "Как играть", "prefs_id": "settings", "prefs_screen": "settings",
         "init": "window.PARTY_URL = 'http://127.0.0.1:9'; window.MAFIA_TODAY = '2026-07-10';"})
