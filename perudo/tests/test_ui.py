#!/usr/bin/env python3
"""«Перудо» menus without a hub, keyboard only: the home screen, how to play (every section), settings, the game rules
(every row changes, explains itself and is remembered), the hub address keypad, the language switch (remembered), the
«hub unavailable» dialog, focus reachability everywhere, nothing outside the stage, no text under 28px.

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
        page.keyboard.press("Enter")
        check(wait(lambda: page.evaluate("() => TV.dialogOpen()"), 5), "OK on Play without the hub: a dialog explains why")
        layout("u02-nohub")
        page.keyboard.press("Escape")
        page.wait_for_timeout(200)
        # how to play: every section
        goto_id(page, "howto"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "howto"), "How to play")
        n = page.evaluate("() => TV.current().root.querySelectorAll('.pr-howto-list .pr-opt').length")
        texts = []
        for i in range(n):
            texts.append(page.evaluate("() => TV.current().root.querySelector('.pr-howto-page').textContent"))
            if i == 2:
                check(page.evaluate("() => TV.current().root.querySelectorAll('.pr-howto-ex .pr-bid').length") == 3, "the ones section shows an example: 6 fives -> 3 ones -> 7 fives")
                layout("u03-howto-ones")
            page.keyboard.press("ArrowDown"); page.wait_for_timeout(60)
        check(n == 6 and len(set(texts)) == n and all(len(t) > 120 for t in texts), "how to play: 6 sections, each with its own text", n)
        allt = " ".join(texts)
        check(re.search(T("джокер", "wild"), allt) and re.search(T("палифико", "palifico"), allt, re.I) and re.search(T("Не верю", "I doubt it"), allt) and re.search(T("Точно", "Spot on"), allt),
              "the rules cover jokers, palifico, dudo and calza")
        explore(page, "howto")
        page.keyboard.press("Escape")
        check(wait(lambda: screen(page) == "home"), "Back returns home")
        # settings
        goto_id(page, "settings"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "settings"), "Settings")
        layout("u04-settings")
        explore(page, "settings")
        goto_id(page, "sound")
        before = page.evaluate("() => TV.sound()")
        page.keyboard.press("Enter"); page.wait_for_timeout(100)
        check(page.evaluate("() => TV.sound()") != before, "Sound switches")
        page.keyboard.press("Enter")
        goto_id(page, "addr"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "hubaddr"), "hub address keypad")
        cur_val = page.evaluate("() => TV.current().root.querySelector('.pr-addr-display').textContent")
        for _ in range(len(cur_val) + 2):
            goto_id(page, "k⌫"); page.keyboard.press("Enter")
        for ch in "10.0.0.5:8787":
            if ch.isdigit():
                page.keyboard.press(ch)
            else:
                goto_id(page, "k" + ch); page.keyboard.press("Enter")
        check(page.evaluate("() => TV.current().root.querySelector('.pr-addr-display').textContent") == "10.0.0.5:8787", "digits from the remote and the keypad")
        layout("u05-hubaddr")
        goto_id(page, "save"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "settings"), "Save returns to settings")
        check(page.evaluate("() => localStorage.getItem('tv.perudo.hub')") == '"http://10.0.0.5:8787"', "the hub address is stored")
        # game rules: every row changes and is remembered
        goto_id(page, "game"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "options"), "Game rules from the settings")
        layout("u06-options")
        before = page.evaluate("() => JSON.stringify(Pr.cfg)")
        ids = page.evaluate("() => Array.from(TV.current().root.querySelectorAll('.pr-opt')).map(e => e.getAttribute('data-id'))")
        check(ids == ["dice", "wild", "palifico", "calza", "timer"], "5 rows: dice, ones wild, palifico, calza, timer", ids)
        changed = []
        for i in ids:
            goto_id(page, i)
            a = page.evaluate("(i) => TV.current().root.querySelector('[data-id=' + i + '] .tv-btn-note').textContent", i)
            page.keyboard.press("Enter"); page.wait_for_timeout(80)
            bn = page.evaluate("(i) => TV.current().root.querySelector('[data-id=' + i + '] .tv-btn-note').textContent", i)
            side = page.evaluate("() => TV.current().root.querySelector('.pr-settings-side .pr-side-text').textContent")
            if a != bn and len(side) > 40:
                changed.append(i)
        check(len(changed) == len(ids), "OK changes every row, and each has an explanation", sorted(set(ids) - set(changed)))
        cfg = page.evaluate("() => Pr.cfg")
        check(cfg["dice"] == 6 and cfg["wild"] is False and cfg["palifico"] is False and cfg["calza"] is False and cfg["timer"] == 30, "the values cycle: 6 dice, all off, 30 s", cfg)
        for _ in range(4):
            goto_id(page, "timer"); page.keyboard.press("Enter")
        check(page.evaluate("() => Pr.cfg.timer") == 0, "the timer cycles 30 -> 45 -> 60 -> 90 -> off")
        stored = page.evaluate("() => localStorage.getItem('tv.perudo.cfg')")
        check(stored and stored != before, "the game rules are stored")
        explore(page, "options")
        page.keyboard.press("Escape")
        wait(lambda: screen(page) == "settings")
        page.keyboard.press("Escape")
        wait(lambda: screen(page) == "home")
        check(re.search(T("6 ", "6 "), page.evaluate("() => TV.current().root.textContent")) is not None, "home after the settings")
        # language: switch and remember
        goto_id(page, "tv-lang"); page.keyboard.press("Enter")
        page.wait_for_timeout(1200)
        wait(lambda: page.evaluate("() => TV.current() && TV.current().name") == "home")
        other = "ru" if LANG == "en" else "en"
        check(page.evaluate("() => TV.lang") == other, "the language button switches to " + other)
        page.goto(("file://%s?hub=http://127.0.0.1:9") % SRC)
        wait(lambda: page.evaluate("() => TV.current() && TV.current().name") == "home")
        check(page.evaluate("() => TV.lang") == other, "the language choice is remembered")
        check(page.evaluate("() => Pr.cfg.dice") == 6, "the game rules survive a restart")
        b.close()
    for name, text in errors:
        print("  console error [%s]: %s" % (name, text))
    check(not [e for e in errors if "ERR_UNSAFE_PORT" not in e[1] and "net::" not in e[1]], "no console errors")
    sys.exit(summary())


if __name__ == "__main__":
    main()
