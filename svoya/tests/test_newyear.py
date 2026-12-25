#!/usr/bin/env python3
"""New Year mode of «Своя игра»: the tile by the TV date (1 Dec – 15 Jan), «Новогодний режим: авто / всегда / выкл»,
«Снег», the surprise description (no examples), a festive game (all New Year themes, a New Year final first),
the snow layer behind the content, a normal game in season without New Year themes.
    python3 tests/test_newyear.py"""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

DEAD = "http://127.0.0.1:9"
SPOILERS_RU = ["Дед", "Мороз", "Снегур", "ёлк", "Ёлк", "оливье", "Оливье", "мандарин", "Гринч", "Щелкунчик", "куранты", "Куранты", "снеж", "Снеж"]
SPOILERS = L(SPOILERS_RU, ["Santa", "reindeer", "Reindeer", "Grinch", "Rudolph", "Scrooge", "turkey", "Turkey", "mince", "Hogmanay", "snowman", "Snowman"])


def tile_visible(br, day, mode=None):
    tv = tv_page(br, today=day, hub=DEAD)
    if mode:
        tv.evaluate("(m) => localStorage.setItem('tv.svoya.nymode', JSON.stringify(m))", mode)
        reload_keep(tv)
        tv.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
    v = tv.evaluate("() => !!document.querySelector('[data-id=ny]')")
    tv.context.close()
    return v


def main():
    os.makedirs(SHOTS, exist_ok=True)
    with sync_playwright() as pw:
        br = pw.chromium.launch()
        for day, want in [("2026-11-30", False), ("2026-12-01", True), ("2026-12-31", True), ("2027-01-15", True), ("2027-01-16", False), ("2026-07-10", False)]:
            check(tile_visible(br, day) == want, "%s: New Year tile %s" % (day, "shown" if want else "hidden"))
        check(tile_visible(br, "2026-07-10", "on"), "mode «всегда»: tile in July")
        check(not tile_visible(br, "2026-12-24", "off"), "mode «выключен»: no tile at Christmas")

        tv = tv_page(br, today="2026-12-24", hub=DEAD)
        check(fid(tv) == "ny", "in season the New Year tile is first and focused")
        sub = tv.inner_text("[data-id=ny] .tv-tile-sub")
        check(sub == L("Праздничные темы и финал — сюрприз!", "Festive themes and a final — a surprise!") and not any(w in sub for w in SPOILERS), "tile description is a surprise: «%s»" % sub)
        shot(tv, "70-home-newyear")
        explore(tv, "home (New Year)")
        check(not small_text(tv), "home (New Year): no text under 28 px")
        tv.keyboard.press("Enter")
        dialog_pick(tv, L("Без телефонов", "Without phones"))
        check(screen(tv) == "setup" and tv.evaluate("() => SVOYA.newYear().festive"), "festive setup")
        layer = tv.evaluate("""() => { const l = document.querySelector('.ny-layer'); if (!l) return null;
          return { first: l === document.querySelector('.tv-stage').firstElementChild, pe: getComputedStyle(l).pointerEvents,
                   flakes: l.querySelectorAll('.ny-flake').length, lights: !!l.querySelector('.ny-lights'),
                   stage: document.querySelector('.tv-stage').classList.contains('is-ny') }; }""")
        check(layer and layer["first"] and layer["pe"] == "none" and 20 <= layer["flakes"] <= 60 and layer["lights"] and layer["stage"],
              "snow layer: behind the screens, pointer-events none, a few dozen flakes, lights", layer)
        check(L("Новогодние", "Christmas") in tv.inner_text("[data-id=sources]"), "question line: New Year themes first")
        shot(tv, "71-setup-newyear")
        go_ok(tv, "sources")
        txt = tv.inner_text(".tv-screen:not([hidden])")
        check(L("сначала идут праздничные темы", "plays the festive themes first") in txt and not any(w in txt for w in SPOILERS), "sources screen in season: no spoilers")
        tv.keyboard.press("Escape")
        go_ok(tv, "start")
        check(wait(lambda: screen(tv) == "game"), "festive game starts")
        ny_rows = app(tv, "G.rounds.map(r => r.rows.filter(w => w.ny).length)")
        check(ny_rows == [6, 6], "both boards are all New Year themes", ny_rows)
        check(app(tv, "G.cfg.festive && G.finals[0].id.indexOf('%s') === 0" % L('bundled:f_', 'bundled:en_f_') + "") and app(tv, "SVOYA.sets() && true"), "festive config")
        check(app(tv, "!!SVOYA.G().finals.find(f => f.ny)") and app(tv, "G.finals[0].ny === true"), "a New Year final comes first")
        check(tv.evaluate("() => !!document.querySelector('.tv-title .ny-inline')"), "snowflake next to the title")
        shot(tv, "72-board-newyear")
        check(not small_text(tv), "festive board: no text under 28 px")
        r, c = app(tv, "(() => { const R = G.rounds[0]; for (let i = 0; i < R.rows.length; i++) for (let j = 0; j < 5; j++) if (!R.rows[i].cells[j].kind) return [i, j]; })()")
        go_ok(tv, "c-%d-%d" % (r, c))
        shot(tv, "73-question-newyear")
        tv.keyboard.press("Escape")
        dialog_pick(tv, L("Выйти в меню", "Back to the menu"))
        dialog_pick(tv, L("Выйти", "Leave"))
        check(not tv.evaluate("() => document.querySelector('.tv-stage').classList.contains('is-ny')"), "home: no festive look")

        # a normal game in season: no New Year themes, no snow
        tv.evaluate("() => localStorage.removeItem('tv.svoya.game')")
        reload_keep(tv)
        tv.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
        go_ok(tv, "remote")
        check(not tv.evaluate("() => SVOYA.newYear().festive") and not tv.evaluate("() => !!document.querySelector('.ny-layer')"), "normal setup in season: no festive look")
        go_ok(tv, "start")
        check(app(tv, "G.rounds.every(r => r.rows.every(w => !w.ny))"), "normal game in season: no New Year themes")
        tv.keyboard.press("Escape")
        dialog_pick(tv, L("Выйти в меню", "Back to the menu"))
        dialog_pick(tv, L("Выйти", "Leave"))

        # settings: snow off -> no flakes
        go_ok(tv, "prefs")
        go_ok(tv, "snow")
        check(tv.evaluate("() => SVOYA.newYear().snow") is False, "snow off")
        shot(tv, "74-prefs-newyear")
        tv.keyboard.press("Escape")
        tv.evaluate("() => localStorage.removeItem('tv.svoya.game')")
        reload_keep(tv)
        tv.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
        go_ok(tv, "ny")
        dialog_pick(tv, L("Без телефонов", "Without phones"))
        check(tv.evaluate("() => document.querySelector('.tv-stage').classList.contains('is-ny') && document.querySelectorAll('.ny-flake').length === 0"),
              "festive look without snow")
        br.close()
    check(not errors, "no console errors", errors[:5])
    return summary()


if __name__ == "__main__":
    sys.exit(main())
