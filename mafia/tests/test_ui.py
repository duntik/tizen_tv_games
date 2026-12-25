#!/usr/bin/env python3
"""«Мафия» without a hub: every menu screen by keyboard only (focus walk), the «hub unreachable» path, settings,
party options and the custom-roles editor (◀ ▶), the festive tile by date (and its settings), no network requests
except the hub probe, no console errors, no text under 28 px.

    python3 tests/test_ui.py
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

DEAD_HUB = "http://127.0.0.1:9"     # nothing listens there


def main():
    with sync_playwright() as pw:
        run(pw)
    for name, text in errors:
        print("  console error [%s]: %s" % (name, text))
    check(not errors, "no console errors")
    sys.exit(summary())


def run(pw):
    browser = pw.chromium.launch()

    def open_tv(day):
        ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
        ctx.add_init_script("window.MAFIA_TODAY = '%s';" % day)
        page = ctx.new_page()
        watch(page, "tv")
        reqs = []
        page.on("request", lambda r: reqs.append(r.url))
        page.goto(("file://%s?" + LANGQ + "hub=%s") % (SRC, DEAD_HUB))
        wait(lambda: page.evaluate("() => TV.current() && TV.current().name") == "home")
        return ctx, page, reqs

    def layout(page, name):
        o, t = overflow(page), small_text(page)
        check(not o and not t, "layout %s: nothing outside the stage, no text under 28px" % name, (o[:3], t[:3]))
        sb = scene_bad(page)
        check(not sb, "layout %s: the skyline stays behind and never shows through" % name, sb[:4])

    # ------------------------------------------------------------- summer, no hub
    ctx, tv, reqs = open_tv("2026-06-15")
    check(wait(lambda: T("недоступен", "unavailable") in hubchip(tv), 6), "no hub: the chip says so")
    check(tv.evaluate("() => TV.current().root.querySelector('[data-id=fest]').hidden"), "June: no festive tile")
    sub = tv.evaluate("() => TV.current().root.querySelector('[data-id=play] .tv-tile-sub').textContent")
    check(T("Недоступно", "Unavailable") in sub, "Играть explains why it is unavailable", sub)
    check(not tv.evaluate("() => Mf.sceneState().fest"), "June: the city at night, no snow")
    shot(tv, "01-home")
    layout(tv, "home")
    explore(tv, "home")
    # the scene check itself must catch both kinds of the bug
    tv.evaluate("() => { const t = TV.current().root.querySelector('[data-id=howto]'); t.style.background = 'rgba(8,10,18,.5)'; }")
    tv.wait_for_timeout(500)
    check(any("see-through" in b for b in scene_bad(tv)), "scene check catches a see-through panel over the skyline")
    tv.evaluate("() => { const t = TV.current().root.querySelector('[data-id=howto]'); t.style.background = ''; t.style.opacity = '.5'; }")
    tv.wait_for_timeout(500)
    check(any("opacity" in b for b in scene_bad(tv)), "scene check catches a half-transparent panel")
    tv.evaluate("() => { const t = TV.current().root.querySelector('[data-id=howto]'); t.style.opacity = ''; document.querySelector('.mf-scene').style.zIndex = '50'; }")
    tv.wait_for_timeout(500)
    check(any("under the scene" in b for b in scene_bad(tv)), "scene check catches the skyline painted above the content")
    tv.evaluate("() => { document.querySelector('.mf-scene').style.zIndex = ''; }")
    tv.wait_for_timeout(500)
    check(not scene_bad(tv), "home is clean again")
    tv.keyboard.press("Enter")
    check(wait(lambda: tv.evaluate("() => TV.dialogOpen()"), 5), "Играть without a hub: a dialog explains")
    shot(tv, "80-nohub-dialog")
    tv.keyboard.press("Escape")
    check(wait(lambda: not tv.evaluate("() => TV.dialogOpen()"), 3), "Back closes the dialog")
    # how to play + roles
    goto_id(tv, "howto")
    tv.keyboard.press("Enter")
    check(screen(tv) == "howto", T("Как играть", "How to play"))
    shot(tv, "83-howto")
    layout(tv, "howto")
    explore(tv, "howto")
    goto_id(tv, "roles")
    tv.keyboard.press("Enter")
    check(screen(tv) == "roleinfo", T("Все роли", "All roles"))
    n = tv.evaluate("() => TV.current().root.querySelectorAll('.mf-rolecard').length")
    check(n == 10, "10 roles explained", n)
    shot(tv, "84-roles")
    layout(tv, "roles")
    explore(tv, "roles")
    press(tv, "ArrowDown", 6)
    shot(tv, "85-roles-scrolled")
    tv.keyboard.press("Escape")
    tv.keyboard.press("Escape")
    check(screen(tv) == "home", "Back, Back -> home")
    # settings
    goto_id(tv, "settings")
    tv.keyboard.press("Enter")
    check(screen(tv) == "settings", T("Настройки", "Settings"))
    shot(tv, "86-settings")
    layout(tv, "settings")
    explore(tv, "settings")
    snow_disabled = tv.evaluate("() => TV.current().root.querySelector('[data-id=snow]').hasAttribute('data-disabled')")
    check(snow_disabled, "June: «Снег» is disabled (only in the holidays)")
    goto_id(tv, "fest")
    tv.keyboard.press("Enter")              # auto -> always
    check(tv.evaluate("() => Mf.cfg.fest") == "on", "Новогодний режим: всегда")
    check(tv.evaluate("() => Mf.sceneState().fest"), "festive look switches on at once")
    shot(tv, "87-settings-festive-on")
    tv.keyboard.press("Escape")
    check(tv.evaluate("() => !TV.current().root.querySelector('[data-id=fest]').hidden"), "«всегда»: the festive tile is there in June")
    goto_id(tv, "settings")
    tv.keyboard.press("Enter")
    goto_id(tv, "fest")
    tv.keyboard.press("Enter")              # always -> off
    tv.keyboard.press("Enter")              # off -> auto
    check(tv.evaluate("() => Mf.cfg.fest") == "auto", "back to auto")
    # hub address editor
    goto_id(tv, "addr")
    tv.keyboard.press("Enter")
    check(screen(tv) == "hubaddr", T("Адрес хаба", "Hub address"))
    shot(tv, "88-hubaddr")
    explore(tv, "hubaddr")
    tv.keyboard.press("Escape")
    tv.keyboard.press("Escape")
    check(screen(tv) == "home", "home again")
    # party options + custom roles are reachable from the lobby only with a hub; open them directly here
    tv.evaluate("() => TV.go('options')")
    check(screen(tv) == "options", "party options screen")
    shot(tv, "89-options")
    layout(tv, "options")
    explore(tv, "options")
    goto_id(tv, "preset")
    tv.keyboard.press("Enter")
    check(tv.evaluate("() => Mf.cfg.preset") == "sport", "preset -> Спортивная")
    comp = tv.evaluate("() => TV.current().root.querySelector('.mf-side-comp').textContent")
    check(T("Комиссар", "Detective") in comp and T("Доктор", "Doctor") not in comp, "sport: only red/black + Комиссар", comp)
    tv.keyboard.press("Enter")
    check(tv.evaluate("() => Mf.cfg.preset") == "custom", "preset -> Свои роли")
    goto_id(tv, "custom")
    tv.keyboard.press("Enter")
    check(screen(tv) == "roles", "custom roles editor")
    shot(tv, "90-custom-roles")
    layout(tv, "custom roles")
    before = tv.evaluate("() => Mf.cfg.custom.maf")
    tv.keyboard.press("ArrowRight")
    check(tv.evaluate("() => Mf.cfg.custom.maf") == before + 1, "▶ adds a mafioso")
    tv.keyboard.press("ArrowLeft")
    tv.keyboard.press("ArrowLeft")
    check(tv.evaluate("() => Mf.cfg.custom.maf") == before - 1, "◀ removes one")
    goto_id(tv, "c-maniac")
    tv.keyboard.press("Enter")
    check(tv.evaluate("() => Mf.cfg.custom.maniac") == 1, "OK adds the Маньяк")
    side = tv.evaluate("() => TV.current().root.querySelector('.mf-settings-side').textContent")
    check(T("Маньяк", "Maniac") in side, "the side panel explains the focused role", side[:80])
    shot(tv, "91-custom-roles-edited")
    tv.keyboard.press("Escape")
    check(screen(tv) == "options", "Back -> options")
    goto_id(tv, "theme")
    tv.keyboard.press("Enter")
    check(tv.evaluate("() => Mf.cfg.theme") == "kids", "Тема -> Деревня (детская)")
    check(tv.evaluate("() => Mf.sceneState().kids"), "kids: a forest instead of the city")
    shot(tv, "92-options-kids")
    layout(tv, "options kids")
    tv.keyboard.press("Escape")
    tv.evaluate("() => TV.go('roleinfo')")
    names = tv.evaluate("() => Array.from(TV.current().root.querySelectorAll('.mf-rolecard-name')).map(e => e.textContent)")
    check(T("Волк", "Wolf") in names and T("Сова", "Owl") in names and T("Мафия", "Mafia") not in names, "kids roles: wolves and an owl", names)
    shot(tv, "93-roles-kids")
    layout(tv, "roles kids")
    tv.keyboard.press("Escape")
    # persisted across a reload
    tv.reload()
    wait(lambda: tv.evaluate("() => TV.current() && TV.current().name") == "home")
    check(tv.evaluate("() => Mf.cfg.theme === 'kids' && Mf.cfg.preset === 'custom' && Mf.cfg.custom.maniac === 1"), "options survive a reload")
    # Back at home asks to exit
    tv.keyboard.press("Escape")
    check(wait(lambda: tv.evaluate("() => TV.dialogOpen()"), 3), "Back at home asks to exit")
    tv.keyboard.press("Escape")
    bad = [u for u in reqs if not u.startswith("file://") and "/health" not in u]
    check(not bad, "no network requests except the hub probe", bad[:3])
    ctx.close()

    # ------------------------------------------------------------- December: festive by date
    for day, shown in (("2026-12-01", True), ("2027-01-15", True), ("2027-01-16", False), ("2026-11-30", False)):
        ctx, tv, reqs = open_tv(day)
        vis = tv.evaluate("() => !TV.current().root.querySelector('[data-id=fest]').hidden")
        check(vis == shown, "%s: festive tile %s" % (day, "shown" if shown else "hidden"))
        if day == "2026-12-01":
            st = tv.evaluate("() => Mf.sceneState()")
            check(st["fest"] and st["snow"] and 20 <= st["flakes"] <= 60, "festive menu: garland + a few dozen snowflakes", st)
            covered = tv.evaluate("""() => { const f = TV.focused(), r = f.getBoundingClientRect();
              const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return f.contains(top); }""")
            check(covered, "snow never covers a control")
            shot(tv, "94-home-festive")
            layout(tv, "home festive")
            explore(tv, "home festive")
            goto_id(tv, "settings")
            tv.keyboard.press("Enter")
            goto_id(tv, "snow")
            tv.keyboard.press("Enter")
            check(not tv.evaluate("() => Mf.sceneState().snow"), "Снег: off")
            shot(tv, "95-settings-nosnow")
        ctx.close()
    browser.close()


if __name__ == "__main__":
    main()
