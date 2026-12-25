#!/usr/bin/env python3
"""«Кадр» / Frame — languages: a fresh TV starts in English; the kit's language button on the home screen and the
«Language» row in Settings switch it, the choice is remembered (localStorage 'tv.lang') across restarts, '?lang=ru'
overrides it; every screen of the English game is free of Cyrillic (and the Russian one is Russian); the room is
created in the TV's language and the phone's views (game texts) follow it; the English game uses the English films.

    python3 tests/test_lang.py        (GAME_LANG is ignored: this test drives both languages itself)
"""
import json, re, sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import *
from playwright.sync_api import sync_playwright

BASE = (ROOT / "src" / "index.html").as_uri()
CYR = re.compile("[А-Яа-яЁё]")


def text(tv):
    return tv.evaluate("() => document.querySelector('.tv-stage .tv-screen:not([hidden])').innerText")


def wait_js(tv, expr, timeout=12):
    end = time.time() + timeout
    while time.time() < end:
        try:
            if tv.evaluate("() => (%s)" % expr):
                return True
        except Exception:
            pass
        time.sleep(0.1)
    raise AssertionError("timeout: " + expr)


def main():
    tmdb = start_tmdb()
    hub = start_hub()
    wait_pack()
    try:
        with sync_playwright() as p:
            b = p.chromium.launch()
            ctx, tv = tv_page(b)
            attach(tv)
            tv.goto(BASE); wait_js(tv, "KADR.pack().frames > 100 && KADR.hub().code")
            check(tv.evaluate("() => TV.lang") == "en" and tv.evaluate("() => localStorage.getItem('tv.lang')") is None, "fresh TV: English, nothing stored yet")
            check(tv.evaluate("() => document.documentElement.lang") == "en", "<html lang=en>")
            check("FRAME" in text(tv) and "Guess the film" in text(tv), "home in English")
            check("&l=en" in tv.evaluate("() => KADR.hub().joinUrl"), "room created in English (join link &l=en)")
            # every screen reachable from home without a game: no Cyrillic in English
            for sid, name in (("how", "how"), ("prefs", "prefs"), ("about", "about")):
                ok(tv, sid); tv.wait_for_timeout(500)
                t = text(tv)
                check(not CYR.search(t), "English %s: no Cyrillic (%s)" % (name, CYR.findall(t)[:5]))
                if sid == "prefs":
                    ok(tv, "setup"); tv.wait_for_timeout(1200)
                    t = text(tv)
                    check(not CYR.search(t), "English setup: no Cyrillic")
                    tv.keyboard.press("Escape"); tv.wait_for_timeout(300)
                tv.keyboard.press("Escape"); tv.wait_for_timeout(400)
            ok(tv, "mode-frame"); tv.wait_for_timeout(500)
            t = text(tv)
            check(not CYR.search(t), "English lobby: no Cyrillic")
            ok(tv, "opt-cats"); tv.wait_for_timeout(400)
            cats = tv.evaluate("() => Array.from(document.querySelectorAll('.cat-title')).map(e => e.textContent)")
            check("British" in cats and not any(CYR.search(c) for c in cats) and "Soviet films" not in cats, "English categories: %s" % cats)
            tv.keyboard.press("Escape"); tv.wait_for_timeout(300)
            # a phone joins: the game's views come in English
            ph = b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True).new_page()
            ph.goto(HUB + "/?r=" + tv.evaluate("() => KADR.hub().code")); ph.fill("#name", "Ann"); ph.tap("#go")
            wait_js(tv, "KADR.hub().code && document.querySelector('.pl')")
            ok(tv, "start"); wait_js(tv, "KADR.state() && KADR.state().phase === 'q'", 20)
            ph.wait_for_timeout(1200)
            pt = ph.inner_text("#app")
            check("Which film is on the TV?" in pt, "phone question text in English")
            titles = tv.evaluate("() => { const G = KADR.state(); return G.R.opts.map(id => KADR.items().filter(i => i.id === id)[0].t); }")
            check(all(not CYR.search(t) for t in titles) and all(t in pt for t in titles), "options in English on TV and phone: %s" % titles)
            tv.keyboard.press("Escape"); tv.wait_for_timeout(300)
            for _ in range(2):
                for k in range(8):
                    f = tv.evaluate("() => TV.focused() && TV.focused().textContent") or ""
                    if "End" in f:
                        break
                    tv.keyboard.press("ArrowRight" if k % 2 == 0 else "ArrowDown")
                tv.keyboard.press("Enter"); tv.wait_for_timeout(300)
            ph.context.close()
            check(tv.evaluate("() => TV.current().name") == "home", "game ended, back home")

            print("== switch to Russian with the kit button on home")
            ok(tv, "tv-lang")
            tv.wait_for_load_state(); tv.wait_for_timeout(1500)
            check(tv.evaluate("() => TV.lang") == "ru" and tv.evaluate("() => localStorage.getItem('tv.lang')") == "ru", "home button: Russian, stored")
            check("КАДР" in text(tv) and "Угадай фильм" in text(tv) and "Язык: Русский" in text(tv), "home in Russian")
            shot(tv, "90-lang-ru-home")
            wait_js(tv, "KADR.hub().code")
            check("&l=ru" in tv.evaluate("() => KADR.hub().joinUrl"), "room in Russian after the switch")
            ok(tv, "mode-frame"); tv.wait_for_timeout(300); ok(tv, "opt-cats"); tv.wait_for_timeout(300)
            cats = tv.evaluate("() => Array.from(document.querySelectorAll('.cat-title')).map(e => e.textContent)")
            check("Советское кино" in cats and "Британское кино" not in cats, "Russian categories: %s" % cats)
            tv.keyboard.press("Escape"); tv.keyboard.press("Escape"); tv.wait_for_timeout(400)
            print("== restart: the choice is remembered")
            goto_keep(tv, BASE); tv.wait_for_timeout(1500)
            check(tv.evaluate("() => TV.lang") == "ru" and "Угадай фильм" in text(tv), "after a restart: still Russian")
            print("== back to English from Settings")
            ok(tv, "prefs"); tv.wait_for_timeout(300)
            check("Язык" in text(tv) and "Русский" in text(tv), "settings show the language row")
            shot(tv, "91-lang-ru-prefs")
            ok(tv, "lang"); tv.wait_for_load_state(); tv.wait_for_timeout(1500)
            check(tv.evaluate("() => TV.lang") == "en" and tv.evaluate("() => localStorage.getItem('tv.lang')") == "en", "settings row: English, stored")
            goto_keep(tv, BASE); tv.wait_for_timeout(1200)
            check("Guess the film" in text(tv), "after a restart: English")
            goto_keep(tv, BASE + "?lang=ru"); tv.wait_for_timeout(1200)
            check(tv.evaluate("() => TV.lang") == "ru" and tv.evaluate("() => localStorage.getItem('tv.lang')") == "en", "?lang=ru overrides for this page only")
            ok(tv, "tv-lang"); tv.wait_for_load_state(); tv.wait_for_timeout(1200)
            check(tv.evaluate("() => TV.lang") == "en" and "lang=en" in tv.url, "button with ?lang= in the address rewrites it")
            b.close()
        check(not errors, "no console errors: %s" % errors[:5])
    finally:
        stop_hub(hub)
        stop_hub(tmdb)
    print("\n%d checks passed" % len(passed))


if __name__ == "__main__":
    main()
