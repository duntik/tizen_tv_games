#!/usr/bin/env python3
"""New Year mode of «Рисовалка»: by the TV clock (1 Dec – 15 Jan), the «авто / всегда / выключен» setting, snow.

    python3 tests/test_newyear.py

Covers: the festive tile on 20 December (and not on 1 July), its description without examples, the forced «всегда» in
July and «выключен» in December, the festive look (accent, garland, light snow, only a few dozen flakes, behind the
content, no pointer events), snow off, a festive «Угадай рисунок» dealing only New Year words, a festive
«Испорченный телефон» with random festive phrases, ending a game from the pause dialog, no text under 28 px,
focus walks, no console errors.
"""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import *
from playwright.sync_api import sync_playwright

WORDS = None


def load_words(tv):
    return tv.evaluate("RISO_WORDS")


def shown(e):
    return e.split("|")[0]


def main():
    hub = start_hub()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            # ------------------------------------------------------------ July: nothing festive
            tv = open_tv(browser, day=OFF_SEASON)
            wait(lambda: tv.evaluate("RisoApp.hub().code"))
            check(not tv.query_selector("[data-id=mode-ny]"), "1 July: no New Year tile")
            tv.context.close()
            tv = open_tv(browser, day=OFF_SEASON, store={"tv.risovalka.nymode": json.dumps("on")})
            if not wait(lambda: tv.query_selector("[data-id=mode-ny]"), 15):
                tv.screenshot(path="/tmp/ny-fail.png")
                print("DEBUG", tv.evaluate("JSON.stringify([localStorage.getItem('tv.risovalka.nymode'), RisoApp.newYear(), TV.current().name])"))
            check(tv.query_selector("[data-id=mode-ny]"), "«всегда»: the tile shows in July too")
            shot(tv, "77-home-july-forced")
            tv.context.close()

            # ------------------------------------------------------------ 20 December
            tv = open_tv(browser, day=IN_SEASON)
            words = load_words(tv)
            check(wait(lambda: tv.evaluate("RisoApp.hub().code")), "hub found")
            check(tv.query_selector("[data-id=mode-ny]") is not None, "20 December: the New Year tile is on the home screen")
            sub = tv.inner_text("[data-id=mode-ny] .mode-sub")
            check(sub == "Праздничные слова и фразы — сюрприз", "its description gives no examples: «%s»" % sub)
            ny_all = [shown(w).lower() for w in words["ny"] + words["nyPhrases"]]
            check(not any(w in tv.inner_text(".home").lower() for w in ny_all if len(w) > 3), "no festive word appears on the home screen")
            check(not tv.evaluate("document.querySelector('.tv-stage').classList.contains('is-ny')"), "the home screen itself keeps the usual look")
            shot(tv, "70-home-newyear")
            explore(tv, "home (New Year)")
            ok(tv, "mode-ny")
            check(wait(lambda: screen(tv) == "lobby"), "the tile opens the lobby")
            check(tv.evaluate("document.querySelector('.tv-stage').classList.contains('is-ny')"), "the lobby is festive")
            flakes = tv.evaluate("document.querySelectorAll('.ny-layer .ny-flake').length")
            check(10 <= flakes <= 40, "light snow: %d flakes" % flakes)
            layer = tv.evaluate("(() => { const l = document.querySelector('.ny-layer'); return [getComputedStyle(l).pointerEvents, l === l.parentNode.firstElementChild]; })()")
            check(layer == ["none", True], "snow sits behind the screens and ignores the pointer")
            anim = tv.evaluate("getComputedStyle(document.querySelector('.ny-flake')).animationName")
            check(anim.startswith("ny-fall"), "flakes fall with a transform animation")
            check("праздничные" in tv.inner_text("[data-id=set]"), "words: festive")
            code = tv.evaluate("RisoApp.hub().code")
            phones = [Phone(browser, code, n) for n in ["Аня", "Борис", "Вика"]]
            check(wait(lambda: len(tv.query_selector_all(".pchip")) == 3), "three phones")
            shot(tv, "71-lobby-newyear")
            check(not small_text(tv), "festive lobby: no text under 28 px")
            ok(tv, "start")
            check(wait(lambda: screen(tv) == "play"), "festive game starts")
            ny = set(shown(w) for w in words["ny"])
            art = None
            check(wait(lambda: tv.evaluate("RisoApp.state().turn.phase") == "choose"), "choose phase")
            for p in phones:
                if wait(lambda: p.page.query_selector(".opts .btn"), 2):
                    art = p
            choices = [b.inner_text() for b in art.page.query_selector_all(".opts .btn")]
            check(len(choices) == 3 and all(c in ny for c in choices), "the artist chooses among New Year words: %s" % choices)
            art.tap_option(0)
            check(wait(lambda: art.canvas()), "canvas")
            art.circle(.5, .35, .15); art.circle(.5, .65, .22)
            check(wait(lambda: tv.evaluate("document.querySelectorAll('.sheet--big path').length") == 2), "strokes on the festive sheet")
            others = [p for p in phones if p is not art]
            others[0].guess("снег")
            word = tv.evaluate("RisoApp.state().turn.word")
            others[1].guess(shown(word))
            wait(lambda: "угадывает" in tv.inner_text(".feed"))
            shot(tv, "72-play-newyear")
            art.shot("p70-draw-newyear")
            check(not small_text(tv), "festive play: no text under 28 px")
            tv.keyboard.press("Escape")
            check(tv.evaluate("TV.dialogOpen()") and "Пауза" in tv.inner_text(".tv-dialog"), "Back during the game: pause dialog")
            shot(tv, "73-pause")
            dialog_pick(tv, "Закончить и подвести итоги")
            check(wait(lambda: screen(tv) == "result"), "«Закончить и подвести итоги» shows the results")
            shot(tv, "74-result-newyear")
            check(tv.evaluate("document.querySelector('.tv-stage').classList.contains('is-ny')"), "results keep the festive look")

            # ------------------------------------------------------------ festive chain with random phrases
            ok(tv, "again")
            check(wait(lambda: screen(tv) == "lobby"), "back in the festive lobby")
            ok(tv, "mode")
            check("Испорченный" in tv.inner_text("[data-id=mode]"), "switch to «Испорченный телефон»")
            if "свои" in tv.inner_text("[data-id=set]"):
                ok(tv, "set")
            check("праздничные фразы" in tv.inner_text("[data-id=set]"), "start: festive phrases")
            ok(tv, "start")
            check(wait(lambda: screen(tv) == "chain"), "festive chain starts")
            nyp = set(shown(w) for w in words["nyPhrases"])
            check(wait(lambda: all(p.canvas() for p in phones), 8), "with random phrases everybody draws right away")
            tasks = [p.page.inner_text(".dhead .dword") for p in phones]
            check(all(t in nyp for t in tasks) and len(set(tasks)) == 3, "each gets a different festive phrase")
            shot(tv, "75-chain-newyear")
            phones[0].shot("p71-chain-newyear")
            tv.keyboard.press("Escape")
            dialog_pick(tv, "Закончить игру")
            check(wait(lambda: screen(tv) == "home"), "the chain game can be ended from the pause dialog")

            # ------------------------------------------------------------ snow off, mode off
            ok(tv, "prefs")
            wait(lambda: screen(tv) == "prefs")
            ok(tv, "snow")
            shot(tv, "76-prefs-newyear")
            tv.keyboard.press("Escape")
            ok(tv, "mode-ny")
            check(wait(lambda: screen(tv) == "lobby"), "festive lobby again")
            check(tv.evaluate("document.querySelectorAll('.ny-flake').length") == 0 and tv.query_selector(".ny-garland"), "snow off: garland stays, no flakes")
            tv.keyboard.press("Escape")
            tv.context.close()
            tv = open_tv(browser, day=IN_SEASON, store={"tv.risovalka.nymode": json.dumps("off")})
            check(wait(lambda: screen(tv) == "home" and tv.query_selector("[data-id=mode-classic]"), 15), "home")
            check(not tv.query_selector("[data-id=mode-ny]"), "«выключен»: no tile even in December")
            check(not errors, "no console errors: %s" % errors[:3])
            browser.close()
    finally:
        stop_hub(hub)
    print("\n%d checks passed" % len(passed))


if __name__ == "__main__":
    main()
