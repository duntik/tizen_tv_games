#!/usr/bin/env python3
"""«Ассоциации-синхрон» / Think Alike menus without a hub, keyboard only: the home screen, how to play (every section),
settings, the game rules (every row changes, explains itself and is remembered; the rounds row becomes the pair goal),
the categories (on/off, at least one, the quick buttons, the prompt count), the hub address keypad, the language
switch (remembered), the «hub unavailable» dialog, focus reachability everywhere, nothing outside the stage, no text
under 28px.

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
        check(re.search(T("сервер", "server"), page.evaluate("() => TV.current().root.querySelector('[data-id=play] .tv-tile-sub').textContent")), "the Play tile says the game server is needed")
        check(re.search(r"3[0-9]{2}", page.evaluate("() => TV.current().root.querySelector('.sy-home-stats').textContent")), "the home screen counts the prompts (300+)")
        page.keyboard.press("Enter")
        check(wait(lambda: page.evaluate("() => TV.dialogOpen()"), 5), "OK on Play without the hub: a dialog explains why")
        layout("u02-nohub")
        page.keyboard.press("Escape")
        page.wait_for_timeout(200)
        # how to play: every section
        goto_id(page, "howto"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "howto"), "How to play")
        n = page.evaluate("() => TV.current().root.querySelectorAll('.sy-howto-list .sy-opt').length")
        texts = []
        for i in range(n):
            texts.append(page.evaluate("() => TV.current().root.querySelector('.sy-howto-page').textContent"))
            if i == 0:
                check(page.evaluate("() => TV.current().root.querySelectorAll('.sy-howto-ex .sy-mini-card').length") == 3, "the first section shows an example with cards")
                layout("u03-howto")
            if i == 2:
                layout("u04-howto-same")
            page.keyboard.press("ArrowDown"); page.wait_for_timeout(60)
        check(n == 5 and len(set(texts)) == n and all(len(t) > 200 for t in texts), "how to play: 5 sections, each with its own text", n)
        allt = " ".join(texts)
        check(re.search(T("Пара", "Pair"), allt) and re.search(T("Цепочка", "Chain"), allt) and re.search(T("С подсказкой", "Meet in the middle"), allt) and re.search(T("опечатк", "typo"), allt, re.I),
              "the rules cover the four modes and typos")
        explore(page, "howto")
        page.keyboard.press("Escape")
        check(wait(lambda: screen(page) == "home"), "Back returns home")
        # settings
        goto_id(page, "settings"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "settings"), "Settings")
        layout("u05-settings")
        explore(page, "settings")
        goto_id(page, "sound")
        before = page.evaluate("() => TV.sound()")
        page.keyboard.press("Enter"); page.wait_for_timeout(100)
        check(page.evaluate("() => TV.sound()") != before, "Sound switches")
        page.keyboard.press("Enter")
        goto_id(page, "addr"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "hubaddr"), "hub address keypad")
        cur_val = page.evaluate("() => TV.current().root.querySelector('.sy-addr-display').textContent")
        for _ in range(len(cur_val) + 2):
            goto_id(page, "k⌫"); page.keyboard.press("Enter")
        for ch in "10.0.0.5:8787":
            if ch.isdigit():
                page.keyboard.press(ch)
            else:
                goto_id(page, "k" + ch); page.keyboard.press("Enter")
        check(page.evaluate("() => TV.current().root.querySelector('.sy-addr-display').textContent") == "10.0.0.5:8787", "digits from the remote and the keypad")
        layout("u06-hubaddr")
        goto_id(page, "save"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "settings"), "Save returns to settings")
        check(page.evaluate("() => localStorage.getItem('tv.sync.hub')") == '"http://10.0.0.5:8787"', "the hub address is stored")
        # game rules: every row changes and is remembered
        goto_id(page, "game"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "options"), "Game rules from the settings")
        layout("u07-options")
        before = page.evaluate("() => JSON.stringify(Sy.cfg)")
        ids = page.evaluate("() => Array.from(TV.current().root.querySelectorAll('.sy-opt')).map(e => e.getAttribute('data-id'))")
        check(ids == ["mode", "rounds", "timer", "level", "cats", "typos", "synonyms", "remote"], "8 rows: mode, rounds, timer, level, categories, typos, synonyms, remote", ids)
        changed = []
        for i in ids:
            if i == "cats":
                continue
            goto_id(page, i)
            a = page.evaluate("(i) => TV.current().root.querySelector('[data-id=' + i + '] .tv-btn-note').textContent", i)
            page.keyboard.press("Enter"); page.wait_for_timeout(80)
            bn = page.evaluate("(i) => TV.current().root.querySelector('[data-id=' + i + '] .tv-btn-note').textContent", i)
            side = page.evaluate("() => TV.current().root.querySelector('.sy-settings-side .sy-side-text').textContent")
            if a != bn and len(side) > 60:
                changed.append(i)
        check(len(changed) == len(ids) - 1, "OK changes every row, and each has an explanation", sorted(set(ids) - set(changed) - {"cats"}))
        cfg = page.evaluate("() => Sy.cfg")
        check(cfg["mode"] == "pair" and cfg["goal"] == 2 and cfg["timer"] == 45 and cfg["level"] == 1 and cfg["typos"] is False and cfg["synonyms"] is False and cfg["remote"] is True,
              "the values cycle: pair, the goal 7/14, 45 s, easy, typos and synonyms off, remote on", cfg)
        check(re.search(T("Цель пары", "Pair goal"), page.evaluate("() => TV.current().root.querySelector('[data-id=rounds]').textContent")), "in the pair mode the rounds row is the pair goal")
        for _ in range(3):
            goto_id(page, "mode"); page.keyboard.press("Enter")
        check(page.evaluate("() => Sy.cfg.mode") == "sync", "the mode cycles sync -> pair -> chain -> hint -> sync")
        check(re.search(T("Раундов", "Rounds"), page.evaluate("() => TV.current().root.querySelector('[data-id=rounds]').textContent")), "... and the row is «Rounds» again")
        for _ in range(5):
            goto_id(page, "timer"); page.keyboard.press("Enter")
        check(page.evaluate("() => Sy.cfg.timer") == 30, "the timer cycles 45 -> 60 -> 90 -> none -> 20 -> 30", page.evaluate("() => Sy.cfg.timer"))
        stored = page.evaluate("() => localStorage.getItem('tv.sync.cfg')")
        check(stored and stored != before, "the game rules are stored")
        explore(page, "options")
        # categories
        goto_id(page, "cats"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "cats"), "Categories from the game rules")
        layout("u08-cats")
        tiles = page.evaluate("() => TV.current().root.querySelectorAll('.sy-cat').length")
        check(tiles >= 14 and page.evaluate("() => TV.current().root.querySelectorAll('.sy-cat.is-on').length") == tiles, "%d categories, all on" % tiles)
        total = page.evaluate("() => Sync.count(LANG, null, Sy.cfg.level)")
        goto_id(page, "cat-food"); page.keyboard.press("Enter"); page.wait_for_timeout(80)
        check(page.evaluate("() => Sy.cfg.cats && Sy.cfg.cats.indexOf('food') < 0 && Sy.cfg.cats.length === Sync.CATS[LANG].length - 1"), "OK switches a category off")
        check(page.evaluate("() => Sy.prompts()") < total and re.search(str(page.evaluate("() => Sy.prompts()")), page.evaluate("() => TV.current().root.querySelector('.sy-cats-count').textContent")), "the prompt count follows")
        page.keyboard.press("Enter"); page.wait_for_timeout(80)
        check(page.evaluate("() => Sy.cfg.cats") is None, "... and on again (all on = no list)")
        goto_id(page, "onlyny"); page.keyboard.press("Enter"); page.wait_for_timeout(80)
        check(page.evaluate("() => Sy.cfg.cats") == ["newyear"], "«Only New Year»")
        goto_id(page, "cat-newyear"); page.keyboard.press("Enter"); page.wait_for_timeout(80)
        check(page.evaluate("() => Sy.cfg.cats") == ["newyear"], "the last category can't be switched off")
        goto_id(page, "noholiday"); page.keyboard.press("Enter"); page.wait_for_timeout(80)
        check(page.evaluate("() => Sy.cfg.cats.indexOf('newyear') < 0 && Sy.cfg.cats.length === Sync.CATS[LANG].length - 1"), "«No holiday set»")
        explore(page, "cats")
        page.keyboard.press("Escape")
        wait(lambda: screen(page) == "options")
        check(re.search(T(" из ", " of "), page.evaluate("() => TV.current().root.querySelector('[data-id=cats] .tv-btn-note').textContent")), "the rules show how many categories are on")
        page.keyboard.press("Escape")
        wait(lambda: screen(page) == "settings")
        page.keyboard.press("Escape")
        wait(lambda: screen(page) == "home")
        # language: switch and remember
        goto_id(page, "tv-lang"); page.keyboard.press("Enter")
        page.wait_for_timeout(1200)
        wait(lambda: page.evaluate("() => TV.current() && TV.current().name") == "home")
        other = "ru" if LANG == "en" else "en"
        check(page.evaluate("() => TV.lang") == other, "the language button switches to " + other)
        page.goto(("file://%s?hub=http://127.0.0.1:9") % SRC)
        wait(lambda: page.evaluate("() => TV.current() && TV.current().name") == "home")
        check(page.evaluate("() => TV.lang") == other, "the language choice is remembered")
        check(page.evaluate("() => Sy.cfg.timer") == 30 and page.evaluate("() => Sy.cfg.remote") is True, "the game rules survive a restart")
        check(page.evaluate("() => Sy.cfg.cats && Sy.cfg.cats.indexOf('newyear') < 0 && Sy.cfg.cats.length === Sync.CATS[LANG].length - 1"), "the categories survive a language switch (the same ids in both languages)")
        b.close()
    for name, text in errors:
        print("  console error [%s]: %s" % (name, text))
    check(not [e for e in errors if "ERR_UNSAFE_PORT" not in e[1] and "net::" not in e[1]], "no console errors")
    sys.exit(summary())


if __name__ == "__main__":
    main()
