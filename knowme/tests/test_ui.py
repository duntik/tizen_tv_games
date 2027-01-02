#!/usr/bin/env python3
"""«Насколько ты меня знаешь» / How Well Do You Know Me without a hub, keyboard only: the home screen (no hub: Play asks
to check the hub), how to play (every section), settings (sound, the graphics level, forgetting the asked questions,
the statistics), the hub address keypad, the game rules (every row changes, explains itself and is remembered, the
rounds row follows the mode), the categories (toggles, presets, at least one, the couples' set outside the pair mode,
remembered), the language (remembered); focus reachability everywhere, nothing outside the stage, no text under 28px.

    python3 tests/test_ui.py          (TEST_LANG=ru for Russian)
"""
import os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright


def main():
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        ctx = b.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
        page = ctx.new_page()
        watch(page, "tv")
        url = ("file://%s?" + LANGQ + "hub=http://127.0.0.1:9") % SRC
        page.goto(url)
        wait(lambda: page.evaluate("() => TV.current() && TV.current().name") == "home")
        check(wait(lambda: re.search(T("недоступен", "unavailable"), hubchip(page)), 6), "the home screen says the hub is unavailable", hubchip(page))

        def layout(name):
            shot(page, name)
            o, t = overflow(page), small_text(page)
            check(not o and not t, "layout %s: nothing outside the stage, no text under 28px" % name, (o[:3], t[:3]))

        layout("u01-home")
        explore(page, "home")
        check(fid(page) == "play", "Play has the focus first")
        chips = page.evaluate("() => TV.current().root.querySelector('.km-home-stats').textContent")
        check(re.search(r"4\d\d", chips), "the home screen counts the questions (400+)", chips)
        page.keyboard.press("Enter")
        check(wait(lambda: page.evaluate("() => TV.dialogOpen()"), 5), "Play without the hub: a dialog explains the game server is needed")
        shot(page, "u02-nohub-dialog")
        page.keyboard.press("Escape")
        wait(lambda: not page.evaluate("() => TV.dialogOpen()"))

        # how to play: every section
        goto_id(page, "howto"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "howto"), "How to play")
        n = page.evaluate("() => TV.current().root.querySelectorAll('.km-howto-list .km-opt').length")
        texts = []
        for i in range(n):
            texts.append(page.evaluate("() => TV.current().root.querySelector('.km-howto-page').textContent"))
            if i == 0:
                check(page.evaluate("() => TV.current().root.querySelectorAll('.km-howto-page .km-pola').length") == 3, "the first section shows the idea on three polaroids")
                layout("u03-howto")
            page.keyboard.press("ArrowDown"); page.wait_for_timeout(60)
        check(n == 5 and len(set(texts)) == n and all(len(t) > 150 for t in texts), "how to play: 5 sections, each with its own text", n)
        allt = " ".join(texts)
        check(all(re.search(w, allt) for w in T(["Компания", "Пара", "Кто это сказал", "Шкала", "засчитать", "Только для взрослых", "ничего не сохраняется"],
                                                ["Party", "Couple", "Who said it", "Scale", "accept", "Grown-ups only", "nothing is kept"])),
              "the rules cover the four modes, accepting close answers, the grown-ups switch and privacy")
        explore(page, "howto")
        page.keyboard.press("Escape")
        check(wait(lambda: screen(page) == "home"), "Back returns home")

        # settings
        goto_id(page, "settings"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "settings"), "Settings")
        layout("u04-settings")
        explore(page, "settings")
        gfx_checks(page, "knowme", lambda: screen(page) == "settings")
        goto_id(page, "sound")
        before = page.evaluate("() => TV.sound()")
        page.keyboard.press("Enter"); page.wait_for_timeout(100)
        check(page.evaluate("() => TV.sound()") != before, "Sound switches")
        page.keyboard.press("Enter")
        page.evaluate("() => { Km.markSeen(['food-x', 'food-y']); TV.refresh(); }")
        page.wait_for_timeout(200)
        check(page.evaluate("() => TV.current().root.querySelector('[data-id=seen] .tv-btn-note').textContent") == "2", "«Forget asked questions» shows how many the TV remembers")
        goto_id(page, "seen"); page.keyboard.press("Enter")
        check(wait(lambda: page.evaluate("() => TV.dialogOpen()")), "... and asks first")
        page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")
        page.wait_for_timeout(300)
        check(page.evaluate("() => localStorage.getItem('tv.knowme.seen')") is None and page.evaluate("() => Km.seen().length") == 0, "the asked questions are forgotten")
        goto_id(page, "addr"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "hubaddr"), "hub address keypad")
        cur_val = page.evaluate("() => TV.current().root.querySelector('.km-addr-display').textContent")
        for _ in range(len(cur_val) + 2):
            goto_id(page, "k⌫"); page.keyboard.press("Enter")
        for ch in "10.0.0.5:8787":
            if ch.isdigit():
                page.keyboard.press(ch)
            else:
                goto_id(page, "k" + ch); page.keyboard.press("Enter")
        check(page.evaluate("() => TV.current().root.querySelector('.km-addr-display').textContent") == "10.0.0.5:8787", "digits from the remote and the keypad")
        layout("u05-hubaddr")
        goto_id(page, "save"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "settings"), "Save returns to settings")
        check(page.evaluate("() => localStorage.getItem('tv.knowme.hub')") == '"http://10.0.0.5:8787"', "the hub address is stored")

        # game rules: every row changes and is remembered
        goto_id(page, "game"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "options"), "Game rules from the settings")
        layout("u06-options")
        ids = page.evaluate("() => Array.from(TV.current().root.querySelectorAll('.km-opt')).map(e => e.getAttribute('data-id'))")
        check(ids == ["mode", "rounds", "timer", "depth", "adult", "cats", "typos", "remote"], "8 rows: mode, rounds, time, depth, grown-ups, categories, typos, the remote player", ids)
        cfg0 = page.evaluate("() => Km.cfg")
        check(cfg0["mode"] == "crowd" and cfg0["laps"] == 1 and cfg0["timer"] == 45 and cfg0["depth"] == 0 and cfg0["adult"] is False and cfg0["typos"] is True and cfg0["remote"] is False,
              "defaults: Party, one lap, 45 s, any depth, family-friendly, typos forgiven, no remote player", cfg0)
        changed = []
        for i in ids:
            if i == "cats":
                continue
            goto_id(page, i)
            a = page.evaluate("(i) => TV.current().root.querySelector('[data-id=' + i + '] .tv-btn-note').textContent", i)
            page.keyboard.press("Enter"); page.wait_for_timeout(80)
            bn = page.evaluate("(i) => TV.current().root.querySelector('[data-id=' + i + '] .tv-btn-note').textContent", i)
            side = page.evaluate("() => TV.current().root.querySelector('.km-settings-side .km-side-text').textContent")
            if a != bn and len(side) > 40:
                changed.append(i)
        check(len(changed) == len(ids) - 1, "OK changes every row, and each has an explanation", sorted(set(ids) - set(changed) - {"cats"}))
        cfg = page.evaluate("() => Km.cfg")
        check(cfg["mode"] == "pair" and cfg["rounds"] == 10 and cfg["timer"] == 60 and cfg["depth"] == 1 and cfg["adult"] is True and cfg["typos"] is False and cfg["remote"] is True,
              "the values change: Couple (its rounds), 60 s, light questions, grown-ups, typos counted, the remote player", cfg)
        label = lambda: page.evaluate("() => TV.current().root.querySelector('[data-id=rounds] .km-opt-label').textContent")
        check(label() == T("Вопросов", "Questions"), "in the pair mode the rounds row counts questions", label())
        goto_id(page, "mode"); page.keyboard.press("Enter"); page.wait_for_timeout(80)
        check(page.evaluate("() => Km.cfg.mode") == "who" and label() == T("Раундов", "Rounds"), "«Who said it?» counts rounds")
        page.keyboard.press("Enter"); page.wait_for_timeout(80)
        check(page.evaluate("() => Km.cfg.mode") == "scale" and label() == T("Кругов", "Laps"), "«Scale» counts laps")
        side = page.evaluate("() => TV.current().root.querySelector('.km-settings-side .km-side-text').textContent")
        check(re.search("1.*10", side), "the scale mode explains the 1–10 points", side)
        page.keyboard.press("Enter"); page.wait_for_timeout(80)
        for i in ("adult", "typos", "remote"):
            goto_id(page, i); page.keyboard.press("Enter")
        stored = page.evaluate("() => JSON.parse(localStorage.getItem('tv.knowme.cfg'))")
        check(stored and stored["mode"] == "crowd" and stored["adult"] is False and stored["typos"] is True and stored["remote"] is False, "the game rules are stored", stored)
        explore(page, "options")
        goto_id(page, "cats"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "cats"), "Categories from the game rules")
        layout("u07-cats")
        tiles = page.evaluate("() => Array.from(TV.current().root.querySelectorAll('.km-cat')).map(e => [e.getAttribute('data-id'), e.classList.contains('is-on')])")
        check(len(tiles) == 12 and dict(tiles)["cat-couple"] is False and sum(1 for t in tiles if t[1]) == 11, "12 categories; «For couples» off outside the pair mode", tiles)
        goto_id(page, "cat-food"); page.keyboard.press("Enter"); page.wait_for_timeout(80)
        check(page.evaluate("() => Km.cfg.cats && Km.cfg.cats.indexOf('food') < 0 && Km.cfg.cats.length === 10"), "OK switches a category off", page.evaluate("() => Km.cfg.cats"))
        goto_id(page, "onlyny"); page.keyboard.press("Enter"); page.wait_for_timeout(80)
        check(page.evaluate("() => JSON.stringify(Km.cfg.cats)") == '["newyear"]', "«Only New Year»")
        goto_id(page, "cat-newyear"); page.keyboard.press("Enter"); page.wait_for_timeout(120)
        check(page.evaluate("() => JSON.stringify(Km.cfg.cats)") == '["newyear"]', "the last category can't be switched off")
        cnt = page.evaluate("() => TV.current().root.querySelector('.km-cats-count').textContent")
        want = page.evaluate("() => Knowme.count(LANG, Km.filter())")
        check(re.search(r"\d+", cnt) and int(re.search(r"\d+", cnt).group()) == want and want >= 10, "the count follows the choice (and the depth)", (cnt, want))
        goto_id(page, "familyset"); page.keyboard.press("Enter"); page.wait_for_timeout(80)
        fam = page.evaluate("() => Km.cfg.cats")
        check(fam and "family" in fam and "couple" not in fam, "the family preset", fam)
        explore(page, "cats")
        goto_id(page, "all"); page.keyboard.press("Enter"); page.wait_for_timeout(80)
        check(page.evaluate("() => Km.cfg.cats") is None and page.evaluate("() => JSON.parse(localStorage.getItem('tv.knowme.cfg')).cats") is None, "«All» — and the choice is stored")
        for _ in range(5):
            if screen(page) == "home":
                break
            page.keyboard.press("Escape"); page.wait_for_timeout(350)
        check(screen(page) == "home", "Back, Back: home again")

        # the language: remembered
        goto_id(page, "tv-lang"); page.keyboard.press("Enter")
        other = "ru" if LANG == "en" else "en"
        check(wait(lambda: page.evaluate("() => window.LANG") == other, 6), "the language button switches the language")
        page.goto(url.replace("lang=ru&", ""))
        wait(lambda: page.evaluate("() => TV.current() && TV.current().name") == "home")
        check(page.evaluate("() => window.LANG") == other, "... and it is remembered after a restart")
        check(page.evaluate("() => document.querySelector('.km-wm-main').textContent") == ("меня знаешь?" if other == "ru" else "know me?"), "the wordmark follows the language")
        b.close()
    for name, text in errors:
        print("  console error [%s]: %s" % (name, text))
    check(not errors, "no console errors")
    sys.exit(summary())


if __name__ == "__main__":
    main()
