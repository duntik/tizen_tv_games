#!/usr/bin/env python3
"""«Квиз» / Quiz — languages: a fresh TV starts in English; the kit's language button (home header) and the «Language»
row in Settings switch it; the choice survives a restart; '?lang=ru' overrides; English menus have no Cyrillic; the
room is created in English and the game's phone views are English; a hot-seat game asks English questions.
    python3 tests/test_lang.py        (drives both languages itself; GAME_LANG is ignored)"""
import sys, os, re, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

BASE = "file://" + SRC + "?hub=" + HUB
CYR = re.compile("[А-Яа-яЁё]")
FAKE_DATE = """(() => { const fixed = new Date('2026-07-01T12:00:00').getTime(); const D = Date;
  class F extends D { constructor(...a) { super(...(a.length ? a : [fixed + (D.now() - start)])); } static now() { return fixed + (D.now() - start); } }
  const start = D.now(); window.Date = F; })();"""


def text(tv):
    return tv.inner_text(".tv-screen:not([hidden])")


def main():
    tmp = tempfile.mkdtemp(prefix="quiz-lang-")
    hub = start_hub(tmp)
    try:
        with sync_playwright() as pw:
            br = pw.chromium.launch()
            ctx = br.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
            ctx.add_init_script(FAKE_DATE)
            tv = ctx.new_page(); watch(tv, "tv")
            tv.goto(BASE); wait(lambda: screen(tv) == "home")
            check(tv.evaluate("() => TV.lang") == "en" and tv.evaluate("() => localStorage.getItem('tv.lang')") is None, "fresh TV: English, nothing stored")
            check(wait(lambda: "connected" in hubchip(tv).lower()), "hub found", hubchip(tv))
            check("QUIZ" in text(tv) and "Game with phones" in text(tv) and "Language: English" in text(tv), "home in English with the language button")
            check(not CYR.search(text(tv)), "English home: no Cyrillic %s" % CYR.findall(text(tv))[:5])
            for sid in ("howto", "settings"):
                goto_id(tv, sid); press(tv, "Enter"); tv.wait_for_timeout(400)
                check(not CYR.search(text(tv)), "English %s: no Cyrillic %s" % (sid, CYR.findall(text(tv))[:5]))
                press(tv, "Escape"); tv.wait_for_timeout(300)
            goto_id(tv, "hotseat"); press(tv, "Enter"); tv.wait_for_timeout(400)
            check(not CYR.search(text(tv)), "English hot-seat setup: no Cyrillic")
            goto_id(tv, "start"); press(tv, "Enter"); wait(lambda: screen(tv) == "hgame")
            press(tv, "Enter"); tv.wait_for_timeout(600)
            t = text(tv)
            check(not CYR.search(t) and "?" in t, "English hot-seat question: no Cyrillic", t[:200])
            shot(tv, "95-lang-question-en")
            press(tv, "Escape"); tv.wait_for_timeout(300)
            for _ in range(8):
                f = tv.evaluate("() => TV.focused() && TV.focused().textContent") or ""
                if "Back to the menu" in f:
                    break
                press(tv, "ArrowRight" if _ % 2 == 0 else "ArrowDown")
            press(tv, "Enter"); wait(lambda: screen(tv) == "home")
            goto_id(tv, "phones"); press(tv, "Enter"); wait(lambda: screen(tv) == "lobby")
            code = wait(lambda: tv.evaluate("() => (document.querySelector('.qz-code') || {}).textContent"))
            check(not CYR.search(text(tv)), "English lobby: no Cyrillic %s" % CYR.findall(text(tv))[:5])
            ph = br.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True).new_page(); watch(ph, "phone")
            ph.goto("%s/?r=%s" % (HUB, code)); ph.fill("#name", "Ann"); ph.tap("#go")
            check(wait(lambda: "Watch the TV" in ph.inner_text("#app"), 15), "phone: the game's lobby view in English", ph.inner_text("#app")[:200])
            check(not CYR.search(ph.inner_text("#app")), "phone: no Cyrillic")
            ph.context.close()
            press(tv, "Escape"); tv.wait_for_timeout(300)
            if tv.evaluate("() => TV.dialogOpen()"):
                for _ in range(6):
                    f = tv.evaluate("() => TV.focused() && TV.focused().textContent") or ""
                    if "Close" in f:
                        break
                    press(tv, "ArrowRight")
                press(tv, "Enter")
            wait(lambda: screen(tv) == "home")

            print("== to Russian with the kit button")
            goto_id(tv, "tv-lang"); press(tv, "Enter"); tv.wait_for_load_state(); tv.wait_for_timeout(1500)
            check(tv.evaluate("() => TV.lang") == "ru" and tv.evaluate("() => localStorage.getItem('tv.lang')") == "ru", "Russian, stored")
            check("КВИЗ" in text(tv) and "Язык: Русский" in text(tv), "home in Russian")
            reload_keep(tv, BASE); wait(lambda: screen(tv) == "home")
            check(tv.evaluate("() => TV.lang") == "ru", "after a restart: still Russian")
            goto_id(tv, "settings"); press(tv, "Enter"); tv.wait_for_timeout(300)
            check("Язык" in text(tv) and "Русский" in text(tv), "settings: the language row")
            shot(tv, "96-lang-settings-ru")
            goto_id(tv, "lang"); press(tv, "Enter"); tv.wait_for_load_state(); tv.wait_for_timeout(1500)
            check(tv.evaluate("() => TV.lang") == "en" and tv.evaluate("() => localStorage.getItem('tv.lang')") == "en", "settings row: English, stored")
            reload_keep(tv, BASE); wait(lambda: screen(tv) == "home")
            check("Game with phones" in text(tv), "after a restart: English")
            reload_keep(tv, BASE + "&lang=ru"); wait(lambda: screen(tv) == "home")
            check(tv.evaluate("() => TV.lang") == "ru" and tv.evaluate("() => localStorage.getItem('tv.lang')") == "en", "?lang=ru overrides for this page only")
            br.close()
    finally:
        stop_hub(hub)
    bad = [e for e in errors if "ERR_CONNECTION_REFUSED" not in e[1] and "/packs/" not in e[1]]   # no packs built in this test
    check(not bad, "no console errors", bad[:5])
    return summary()


if __name__ == "__main__":
    sys.exit(main())
