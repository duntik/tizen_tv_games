#!/usr/bin/env python3
"""«Бункер» menus without a hub, keyboard only: the home screen with three modes (each with its own look), how to
play for every world, settings, game settings (every row changes and is remembered), the hub address keypad, the
language switch (remembered), the «hub unavailable» dialog, focus reachability everywhere, no text under 28px.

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
        looks = []
        for wid in ("bunker", "polis", "office"):
            goto_id(page, wid)
            page.wait_for_timeout(300)
            looks.append(page.evaluate("() => document.body.className"))
            layout("u02-home-" + wid)
        check("look-bunker" in looks[0] and "look-polis" in looks[1] and "look-office" in looks[2], "each mode tile switches the look", looks)
        check(T("ОФИС", "OFFICE") in page.evaluate("() => TV.current().root.textContent"), "the wordmark follows the focused mode")
        # the hub dialog
        page.keyboard.press("Enter")
        check(wait(lambda: page.evaluate("() => TV.dialogOpen()"), 5), "OK on a mode without the hub: a dialog explains why")
        layout("u03-nohub")
        page.keyboard.press("Escape")
        page.wait_for_timeout(200)
        # how to play: every section of every world
        goto_id(page, "howto"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "howto"), "How to play")
        for wid in ("office", "bunker", "polis"):
            goto_id(page, "sec-goal")
            n = page.evaluate("() => TV.current().root.querySelectorAll('.bk-howto-list .bk-opt').length")
            texts = []
            for i in range(n - 1):
                texts.append(page.evaluate("() => TV.current().root.querySelector('.bk-howto-page').textContent"))
                page.keyboard.press("ArrowDown"); page.wait_for_timeout(60)
            check(len(set(texts)) == n - 1 and all(len(t) > 60 for t in texts), "how to play (%s): %d sections, each with text" % (page.evaluate("() => Bk.world"), n - 1))
            shot(page, "u04-howto-" + page.evaluate("() => Bk.world"))
            goto_id(page, "world"); page.keyboard.press("Enter"); page.wait_for_timeout(250)
        world = page.evaluate("() => Bk.world")
        page.evaluate("() => { Bk.world = 'polis'; TV.refresh(); TV.focus('[data-id=sec-goal]'); }")
        page.wait_for_timeout(200)
        txt = page.evaluate("() => { const l = TV.current().root.querySelectorAll('.bk-howto-list .bk-opt'); return Array.from(l).map(x => x.textContent).join('|'); }")
        check(re.search(T("правлени", "regime"), txt, re.I) and re.search(T("Платон", "Plato"), txt), "Polis how-to has the regimes and Plato's cycle", txt)
        page.evaluate("() => TV.focus('[data-id=sec-table]')")
        page.wait_for_timeout(100)
        rows = page.evaluate("() => TV.current().root.querySelectorAll('.bk-howto-row').length")
        check(rows == 13, "the vote table lists 4 to 16 players", rows)
        layout("u05-howto-table")
        explore(page, "howto")
        page.keyboard.press("Escape")
        check(wait(lambda: screen(page) == "home"), "Back returns home")
        # settings
        goto_id(page, "settings"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "settings"), "Settings")
        layout("u06-settings")
        explore(page, "settings")
        goto_id(page, "addr"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "hubaddr"), "hub address keypad")
        for k in "10.0.0.5:8787":
            page.keyboard.press("Backspace") if False else None
        page.evaluate("() => { TV.current().screen && 0; }")
        cur_val = page.evaluate("() => TV.current().root.querySelector('.bk-addr-display').textContent")
        for _ in range(len(cur_val) + 2):
            goto_id(page, "k⌫"); page.keyboard.press("Enter")
        for ch in "10.0.0.5:8787":
            page.keyboard.press(ch) if ch.isdigit() else (goto_id(page, "k" + ch), page.keyboard.press("Enter"))
        check(page.evaluate("() => TV.current().root.querySelector('.bk-addr-display').textContent") == "10.0.0.5:8787", "digits from the remote and the keypad")
        layout("u07-hubaddr")
        goto_id(page, "save"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "settings"), "Save returns to settings")
        check(page.evaluate("() => localStorage.getItem('tv.bunker.hub')") == '"http://10.0.0.5:8787"', "the hub address is stored")
        page.keyboard.press("Escape")
        wait(lambda: screen(page) == "home")
        # game settings: every row changes and is remembered
        page.evaluate("() => TV.go('options')")
        check(wait(lambda: screen(page) == "options"), "Game settings")
        layout("u08-options")
        before = page.evaluate("() => JSON.stringify(Bk.cfg)")
        ids = page.evaluate("() => Array.from(TV.current().root.querySelectorAll('.bk-opt')).map(e => e.getAttribute('data-id'))")
        check(len(ids) == 13, "13 game settings rows", ids)
        changed = []
        for i in ids:
            goto_id(page, i)
            a = page.evaluate("(i) => TV.current().root.querySelector('[data-id=' + i + '] .tv-btn-note').textContent", i)
            page.keyboard.press("Enter"); page.wait_for_timeout(80)
            bnote = page.evaluate("(i) => TV.current().root.querySelector('[data-id=' + i + '] .tv-btn-note').textContent", i)
            side = page.evaluate("() => TV.current().root.querySelector('.bk-settings-side .bk-side-text').textContent")
            if a != bnote and len(side) > 30:
                changed.append(i)
        check(len(changed) == len(ids), "OK changes every row, and each has an explanation", sorted(set(ids) - set(changed)))
        stored = page.evaluate("() => localStorage.getItem('tv.bunker.cfg')")
        check(stored and stored != before, "the game settings are stored")
        explore(page, "options")
        page.keyboard.press("Escape")
        # language: switch and remember
        wait(lambda: screen(page) == "home")
        goto_id(page, "tv-lang"); page.keyboard.press("Enter")
        page.wait_for_timeout(1200)
        wait(lambda: page.evaluate("() => TV.current() && TV.current().name") == "home")
        other = "ru" if LANG == "en" else "en"
        check(page.evaluate("() => TV.lang") == other, "the language button switches to " + other)
        page.goto(("file://%s?hub=http://127.0.0.1:9") % SRC)
        wait(lambda: page.evaluate("() => TV.current() && TV.current().name") == "home")
        check(page.evaluate("() => TV.lang") == other, "the language choice is remembered")
        b.close()
    for name, text in errors:
        print("  console error [%s]: %s" % (name, text))
    check(not [e for e in errors if "ERR_UNSAFE_PORT" not in e[1] and "net::" not in e[1]], "no console errors")
    sys.exit(summary())


if __name__ == "__main__":
    main()
