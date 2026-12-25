#!/usr/bin/env python3
"""«Своя игра» / Quiz Board — languages: a fresh TV starts in English; the kit's language button on the home screen and
the «Language» row in Settings switch it; the choice is remembered over restarts; '?lang=ru' overrides; the English
menus have no Cyrillic; the room is created in the TV language and the game's phone views are English; an English
game is played from the English bundled themes.
    python3 tests/test_lang.py      (drives both languages itself; GAME_LANG is ignored)"""
import sys, os, re, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

BASE = "file://" + SRC
CYR = re.compile("[А-Яа-яЁё]")
TMP = tempfile.mkdtemp(prefix="svoya-lang-")


def text(tv):
    return tv.inner_text(".tv-screen:not([hidden])")


def goto_keep(tv, url):
    reload_keep(tv, url)
    tv.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")


def main():
    hub = start_hub(TMP)
    try:
        with sync_playwright() as pw:
            br = pw.chromium.launch()
            ctx = br.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
            tv = ctx.new_page()
            tv.add_init_script(RESTORE_JS)
            watch(tv, "tv")
            tv.add_init_script("window.PARTY_URL = %s; window.SVOYA_TODAY = '2026-07-10';" % json.dumps(HUB))
            tv.goto(BASE)
            tv.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
            check(tv.evaluate("() => TV.lang") == "en" and tv.evaluate("() => localStorage.getItem('tv.lang')") is None, "fresh TV: English")
            check("Quiz" in text(tv) and "With phones" in text(tv) and "Language: English" in text(tv), "home in English with the language button")
            check(wait(lambda: "Hub connected" in tv.inner_text(".hub-chip")), "hub found")
            check(wait(lambda: "&l=en" in (tv.evaluate("() => SV.hub.joinUrl") or "")), "room created in English")
            for sid in ("how", "prefs"):
                go_ok(tv, sid); tv.wait_for_timeout(300)
                check(not CYR.search(text(tv)), "English %s: no Cyrillic %s" % (sid, CYR.findall(text(tv))[:5]))
                tv.keyboard.press("Escape"); tv.wait_for_timeout(300)
            go_ok(tv, "remote"); tv.wait_for_timeout(300)
            check(not CYR.search(text(tv)), "English setup: no Cyrillic")
            for sid in ("rules", "sources"):
                go_ok(tv, sid); tv.wait_for_timeout(300)
                check(not CYR.search(text(tv)), "English %s: no Cyrillic %s" % (sid, CYR.findall(text(tv))[:5]))
                tv.keyboard.press("Escape"); tv.wait_for_timeout(300)
            go_ok(tv, "start"); check(wait(lambda: screen(tv) == "game"), "English remote game starts")
            rows = app(tv, "G.rounds[0].rows.map(w => w.title + ' ' + w.cells.map(c => c.q ? c.q.q : '').join(' '))")
            check(rows and not any(CYR.search(r) for r in rows), "English board: English themes and questions")
            check(app(tv, "Object.values(G.P).map(p => p.name).join()").startswith("Red,Blue"), "English team names")
            check(not CYR.search(text(tv)), "English board screen: no Cyrillic")
            shot(tv, "92-lang-board-en")
            tv.keyboard.press("Escape"); dialog_pick(tv, "Back to the menu"); dialog_pick(tv, "Leave")
            tv.evaluate("() => localStorage.removeItem('tv.svoya.game')")
            go_ok(tv, "phones"); tv.wait_for_timeout(500)
            check(screen(tv) == "lobby" and not CYR.search(text(tv)), "English lobby: no Cyrillic")
            code = tv.evaluate("() => SV.hub.code")
            ph = join(br, code, "Ann")
            check(wait(lambda: "Watch the TV" in ptext(ph)), "phone: the game's lobby view in English")
            ph.context.close()
            tv.keyboard.press("Escape"); tv.wait_for_timeout(400)

            print("== to Russian with the kit button")
            go_ok(tv, "tv-lang"); tv.wait_for_load_state(); tv.wait_for_timeout(1500)
            check(tv.evaluate("() => TV.lang") == "ru" and tv.evaluate("() => localStorage.getItem('tv.lang')") == "ru", "Russian, stored")
            check("Своя" in text(tv) and "С телефонами" in text(tv) and "Язык: Русский" in text(tv), "home in Russian")
            check(wait(lambda: "&l=ru" in (tv.evaluate("() => SV.hub.joinUrl") or "")), "room in Russian")
            goto_keep(tv, BASE)
            check(tv.evaluate("() => TV.lang") == "ru", "after a restart: still Russian")
            go_ok(tv, "prefs"); tv.wait_for_timeout(300)
            check("Язык" in text(tv) and "Русский" in text(tv), "settings: language row")
            shot(tv, "93-lang-prefs-ru")
            go_ok(tv, "lang"); tv.wait_for_load_state(); tv.wait_for_timeout(1500)
            check(tv.evaluate("() => TV.lang") == "en" and tv.evaluate("() => localStorage.getItem('tv.lang')") == "en", "settings row: English, stored")
            goto_keep(tv, BASE)
            check("With phones" in text(tv), "after a restart: English")
            goto_keep(tv, BASE + "?lang=ru")
            check(tv.evaluate("() => TV.lang") == "ru" and tv.evaluate("() => localStorage.getItem('tv.lang')") == "en", "?lang=ru overrides for this page only")
            br.close()
    finally:
        stop_hub(hub)
    bad = [e for e in errors if "ERR_CONNECTION_REFUSED" not in e[1]]
    check(not bad, "no console errors", bad[:5])
    return summary()


if __name__ == "__main__":
    sys.exit(main())
