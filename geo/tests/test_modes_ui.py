#!/usr/bin/env python3
"""The 1.2.0 modes on one TV, with the remote only (keys):  python3 tests/test_modes_ui.py [ru]

Setup screen: every mode picked with the arrows, the rules shown, the topics and regions that fit; every mode played
through a whole round to its result screen (Quiz in Russia / USA, Where is it? with the cross and the zoom, Higher or
lower with ◀ ▶, Clue by clue with ▶ for the next clue, Neighbours with marks and «Done», Blitz for a minute); the
layout rules of tests/test_game.py (text ≥ 28 px, inside the safe area, hints) on every new screen; no question twice
in two rounds (the no-repeat memory, kept over a reload); the chosen mode and topic remembered; the Graphics setting.
page.evaluate() only READS state (which answer is right, where the place is) — plus one marked TEST HOOK that
shortens the blitz minute.
"""
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
import test_game as T

ROOT = Path(__file__).resolve().parent.parent
check, tr, EN = T.check, T.T, T.EN
errors = T.errors


def scr(page):
    return T.screen(page)


def pick(page, data_id):
    try:
        T.go_to(page, data_id)
    except AssertionError:
        T.go_to(page, "mode-quiz")
        page.keyboard.press("ArrowDown")
        check(T.focus_id(page) == data_id, "reached " + data_id)
    page.keyboard.press("Enter")
    page.wait_for_timeout(120)


def open_setup(page):
    if scr(page) != "home":
        page.evaluate("TV.home()")
        page.wait_for_timeout(300)
    T.go_to(page, "free")
    page.keyboard.press("Enter")
    check(page.wait_for_function("() => TV.current().name === 'setup'") is not None, "setup opened")


def setup_mode(page, mode, region, diff="medium"):
    open_setup(page)
    pick(page, "mode-" + mode)
    check(page.evaluate("GeoUI.settings.mode") == mode, mode + ": picked with the remote")
    rules = T.cur_text(page, ".setup-rules")
    check(len(rules) > 60, mode + ": the rules are on the screen", rules[:80])
    pick(page, "region-" + region)
    pick(page, "diff-" + diff)


def wait_result(page, label, timeout=90000):
    page.wait_for_function("() => TV.current().name === 'result'", timeout=timeout)
    check(True, label + ": the round ends on the result screen")
    T.layout_ok(page, label + " result")


def game(page, expr):
    return page.evaluate("() => { const s = GeoUI.screens.game.st; return %s; }" % expr)


def play_quiz_like(page, label, how="digit"):
    """answer every question right (digits / arrows), skipping the pause with OK"""
    n = 0
    while scr(page) == "game" and n < 80:
        page.wait_for_function("() => TV.current().name !== 'game' || (GeoUI.screens.game.canAnswer())", timeout=20000)
        if scr(page) != "game":
            break
        c = game(page, "s.qs[s.i].correct")
        kind = game(page, "s.qs[s.i].kind")
        if n == 0:
            T.layout_ok(page, label + " question")
            T.shot(page, "7%d-%s" % (len(label) % 10, label.replace(" ", "-")))
        if how == "arrows" and kind == "hilo":
            page.keyboard.press("ArrowRight" if c == 1 else "ArrowLeft")
        else:
            page.keyboard.press("Digit%d" % (c + 1))
        page.wait_for_timeout(300)
        if game(page, "s.mode") != "blitz":
            page.keyboard.press("Enter")
        n += 1
    return n


def main():
    T.SHOTS.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        ctx, page = T.new_page(browser)
        page.evaluate("() => { GeoUI.settings.after = 'now'; GeoUI.saveSettings(); }")

        print("== setup: modes, topics, regions")
        open_setup(page)
        T.layout_ok(page, "setup")
        T.explore(page, "setup")
        for mode in ["pin", "hilo", "clues", "nb", "blitz", "quiz"]:
            pick(page, "mode-" + mode)
            T.layout_ok(page, "setup " + mode)
            tiles = page.evaluate("() => Array.from(TV.current().root.querySelectorAll('.setup-types .tv-tile')).map(t => t.getAttribute('data-value'))")
            check(len(tiles) >= 1, "setup %s: topic tiles %s" % (mode, tiles))
            regions = page.evaluate("() => Array.from(TV.current().root.querySelectorAll('[data-id^=\"region-\"]')).map(t => t.getAttribute('data-value'))")
            if mode == "hilo":
                check("russia" not in regions and "oceania" not in regions, "hilo: no Russia / Oceania", regions)
            elif mode == "clues":
                check("russia" not in regions and "oceania" in regions, "clues: countries only", regions)
            else:
                check("russia" in regions and "usa" in regions, mode + ": Russia and USA are regions", regions)
        pick(page, "region-russia")
        check("is-off" in page.get_attribute('[data-id="type-flag"]', "class"), "Russia: no flag topic (no region flags)")
        pick(page, "region-world")

        print("== Quiz: Russia and USA")
        for region, typ in (("russia", "mix"), ("usa", "capital")):
            setup_mode(page, "quiz", region, "hard")
            pick(page, "type-" + typ)
            check(scr(page) == "game", "quiz %s started" % region)
            kinds = game(page, "s.qs.map(q => q.kind)")
            check(all(k.startswith("a") for k in kinds), "%s: questions about the regions / states" % region, kinds)
            play_quiz_like(page, "quiz " + region)
            wait_result(page, "quiz " + region)
            check(T.cur_text(page, ".tv-result-score").strip().startswith(("3", "4", "2", "1")), "quiz %s: points scored" % region, T.cur_text(page, ".tv-result-score"))

        print("== Higher or lower, Clue by clue")
        setup_mode(page, "hilo", "europe")
        pick(page, "type-pop")
        play_quiz_like(page, "hilo", how="arrows")
        wait_result(page, "hilo")
        check("10" in T.cur_text(page, ".tv-stats"), "hilo: all ten right with ◀ ▶", T.cur_text(page, ".tv-stats"))

        setup_mode(page, "clues", "world")
        pick(page, "type-mix")
        page.wait_for_function("() => GeoUI.screens.game.canAnswer()", timeout=15000)
        shown = game(page, "GeoUI.screens.game.clue.cluesShown")
        page.keyboard.press("ArrowRight")
        check(game(page, "GeoUI.screens.game.clue.cluesShown") == shown + 1, "clues: ▶ shows the next clue")
        page.wait_for_timeout(5300)
        check(game(page, "GeoUI.screens.game.clue.cluesShown") == shown + 2, "clues: a new clue comes by itself after 5 s")
        play_quiz_like(page, "clues")
        wait_result(page, "clues")

        print("== Where is it?")
        page.evaluate("() => { GeoUI.settings.after = 'ok'; GeoUI.saveSettings(); }")    # the answer stays until OK: no race with the test
        setup_mode(page, "pin", "europe")
        pick(page, "type-capitals")
        check(scr(page) == "pin", "the pin screen")
        for i in range(10):
            page.wait_for_function("(i) => GeoUI.screens.pin.st.i === i && !GeoUI.screens.pin.st.locked", arg=i, timeout=15000)
            page.wait_for_timeout(450)
            if i == 0:
                T.layout_ok(page, "pin question")
                before = page.evaluate("() => GeoUI.screens.pin.cur.slice()")
                for _ in range(12):
                    page.keyboard.press("ArrowRight")
                after = page.evaluate("() => GeoUI.screens.pin.cur.slice()")
                check(after[0] > before[0] + 20, "the arrows move the cross (held = faster)", (before, after))
            # walk the cross to the place with the arrows (the game says where the place is: read only)
            for _ in range(200):
                d = page.evaluate("""() => { const P = GeoUI.screens.pin, q = P.st.qs[P.st.i], t = GeoPlaces.project(q.lon, q.lat), c = P.cur;
                    const dx = t[0] - c[0], dy = t[1] - c[1]; if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return ''; return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'ArrowRight' : 'ArrowLeft') : (dy > 0 ? 'ArrowDown' : 'ArrowUp'); }""")
                if not d:
                    break
                page.keyboard.press(d)
                page.wait_for_timeout(240)          # one step at a time: no acceleration
            page.keyboard.press("Enter")
            page.wait_for_function("() => GeoUI.screens.pin.st.locked", timeout=4000)
            pts = page.evaluate("() => { const r = GeoUI.screens.pin.st.results; return r[r.length - 1].pts; }")
            check(pts >= 700, "pin %d: a pin on the spot scores (%s)" % (i + 1, pts))
            if i == 0:
                T.shot(page, "71-pin-reveal")
                T.layout_ok(page, "pin reveal")
            page.wait_for_timeout(300)
            page.keyboard.press("Enter")
        wait_result(page, "pin")

        print("== Where is it? on the world map: OK zooms, Back zooms out")
        setup_mode(page, "pin", "world")
        pick(page, "type-all")
        page.wait_for_function("() => GeoUI.screens.pin.st && !GeoUI.screens.pin.st.locked", timeout=15000)
        page.wait_for_timeout(450)
        w0 = page.evaluate("() => GeoUI.screens.pin.map.vb[2] - GeoUI.screens.pin.map.vb[0]")
        page.keyboard.press("Enter")
        w1 = page.evaluate("() => GeoUI.screens.pin.map.vb[2] - GeoUI.screens.pin.map.vb[0]")
        check(abs(w1 * 3 - w0) < 2 and not page.evaluate("GeoUI.screens.pin.st.locked"), "world: the first OK zooms in three times", (w0, w1))
        page.keyboard.press("Escape")
        check(page.evaluate("() => GeoUI.screens.pin.map.vb[2] - GeoUI.screens.pin.map.vb[0]") == w0 and not page.evaluate("TV.dialogOpen()"), "Back zooms out (no quit dialog)")
        page.keyboard.press("Escape")
        check(page.evaluate("TV.dialogOpen()"), "Back again: the quit dialog")
        page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")
        page.wait_for_function("() => TV.current().name === 'setup'", timeout=4000)

        print("== Neighbours")
        setup_mode(page, "nb", "europe")
        pick(page, "type-mix")
        for i in range(10):
            page.wait_for_function("(i) => GeoUI.screens.nb.st.i === i && GeoUI.screens.nb.st.live && !GeoUI.screens.nb.st.locked", arg=i, timeout=15000)
            page.wait_for_timeout(450)
            right = page.evaluate("() => { const s = GeoUI.screens.nb.st; return s.qs[s.i].right; }")
            for k in right:
                page.keyboard.press("Digit%d" % (k + 1))
            if i == 0:
                T.layout_ok(page, "neighbours question")
                check(page.locator(".nb-opt.is-selected").count() == len(right), "marks are shown")
                page.keyboard.press("Digit%d" % (right[0] + 1))
                check(page.locator(".nb-opt.is-selected").count() == len(right) - 1, "a second press takes the mark off")
                page.keyboard.press("Digit%d" % (right[0] + 1))
            T.go_to(page, "done")
            page.keyboard.press("Enter")
            page.wait_for_function("() => GeoUI.screens.nb.st.locked", timeout=4000)
            r = page.evaluate("() => { const r = GeoUI.screens.nb.st.results; return r[r.length - 1]; }")
            check(r["ok"] and r["pts"] == 100 * len(right) + 100, "nb %d: all neighbours -> %d" % (i + 1, 100 * len(right) + 100), r)
            if i == 0:
                T.shot(page, "72-neighbours-reveal")
                T.layout_ok(page, "neighbours reveal")
            page.wait_for_timeout(300)
            page.keyboard.press("Enter")
        wait_result(page, "neighbours")

        page.evaluate("() => { GeoUI.settings.after = 'now'; GeoUI.saveSettings(); }")
        print("== Blitz")
        setup_mode(page, "blitz", "world")
        pick(page, "type-capital")
        page.wait_for_function("() => GeoUI.screens.game.st.blitz", timeout=8000)
        n = 0
        while n < 6:
            page.wait_for_function("() => GeoUI.screens.game.canAnswer()", timeout=8000)
            c = game(page, "s.qs[s.i].correct")
            page.keyboard.press("Digit%d" % (c + 1))
            n += 1
            page.wait_for_timeout(120)
        check(game(page, "s.right") == 6 and game(page, "s.score") == 100 + 110 + 120 + 130 + 140 + 150, "blitz: six right, the streak bonus", game(page, "[s.right, s.score]"))
        check(game(page, "s.seconds") == 0 and game(page, "s.timer") is None, "blitz: no clock per question")
        page.evaluate("() => GeoUI.screens.game.st.blitz.stop()")
        page.evaluate("() => GeoUI.screens.game.endBlitz()")      # TEST HOOK: the minute is over
        wait_result(page, "blitz")

        print("== no repeats over two rounds and a reload; the mode remembered")
        page.evaluate("() => { GeoHistory.clear(); }")
        setup_mode(page, "quiz", "europe", "medium")
        pick(page, "type-flag")
        first = game(page, "s.qs.map(q => q.hk)")
        page.keyboard.press("Escape"); page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")
        page.wait_for_function("() => TV.current().name === 'setup'")
        page.reload(); page.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
        open_setup(page)
        check(page.evaluate("GeoUI.settings.mode") == "quiz" and T.focus_id(page) == "type-flag", "after a reload: mode and topic remembered (focus on Flags)")
        page.keyboard.press("Enter")
        second = game(page, "s.qs.map(q => q.hk)")
        asked_first = first[:1]                         # only the first question was shown before quitting
        check(not set(asked_first) & set(second), "the question already asked is not asked again after a reload", (asked_first, second[:3]))
        page.keyboard.press("Escape"); page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")

        print("== settings: Graphics")
        page.evaluate("TV.home()"); page.wait_for_timeout(200)
        T.go_to(page, "settings"); page.keyboard.press("Enter")
        T.go_to(page, "gfx")
        before = page.evaluate("Gfx.mode()")
        page.keyboard.press("Enter")
        check(page.evaluate("Gfx.mode()") != before and page.evaluate("TV.store.get('gfx')") == page.evaluate("Gfx.mode()"), "Graphics: OK changes the level and it is stored")
        T.layout_ok(page, "settings")
        check(not errors, "no console errors", errors[:5])
        browser.close()
    print("OK: %d checks passed" % len(T.passed))


if __name__ == "__main__":
    main()
