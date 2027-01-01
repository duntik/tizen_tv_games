#!/usr/bin/env python3
"""«Одно слово» / One Word menus without a hub, keyboard only: the home screen, how to play (every section), settings,
the game rules (every row changes, explains itself and is remembered; rows that a mode does not use are locked), the
genres (on/off, at least one, the quick buttons, the count of openings), the evening's stories (empty, and a kept one
with its book), the hub address keypad, the language switch (remembered), the «hub unavailable» dialog, focus
reachability everywhere, nothing outside the stage, no text under 28px.

    python3 tests/test_ui.py          (TEST_LANG=ru for Russian)
"""
import json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

KEPT = {"key": "k1", "title": T("Пингвин в архиве", "The penguin in the archive"), "genre": "detective", "genreName": T("Детектив", "Detective"), "lang": LANG,
        "mode": "classic", "at": 1798761600000, "words": 7, "url": "http://10.0.0.5:8821/story/abcdef", "id": "abcdef",
        "authors": [{"name": T("Аня", "Anna"), "color": "#ff6b8b"}, {"name": T("Боря", "Ben"), "color": "#4fc3ff"}],
        "paras": [[[T("Сторож уверял, что ночью в архив заходил", "The night watchman insisted that someone had entered the archive at"), -1],
                   [T(" пингвин", " midnight"), 0], [",", 0], [T(" который", " who"), 1], [T(" улетел", " flew"), 0], ["!", 0]],
                  [[T("Утром", "Morning"), 1], [T(" всё", " came"), 0], [".", 0]]]}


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

        page.wait_for_timeout(1800)
        layout("u01-home")
        explore(page, "home")
        check(fid(page) == "play", "Play has the focus first")
        check(re.search(T("сервер", "server"), page.evaluate("() => TV.current().root.querySelector('[data-id=play] .tv-tile-sub').textContent")), "the Play tile says the game server is needed")
        check(re.search(r"2[0-9]{2}", page.evaluate("() => TV.current().root.querySelector('.ow-home-stats').textContent")), "the home screen counts the openings (200+)")
        check(page.evaluate("() => TV.current().root.querySelectorAll('.ow-home-demo .ow-demo-w').length") == 5, "a sample story types itself on the home screen")
        page.keyboard.press("Enter")
        check(wait(lambda: page.evaluate("() => TV.dialogOpen()"), 5), "OK on Play without the hub: a dialog explains why")
        layout("u02-nohub")
        page.keyboard.press("Escape")
        page.wait_for_timeout(200)
        # how to play: every section
        goto_id(page, "howto"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "howto"), "How to play")
        n = page.evaluate("() => TV.current().root.querySelectorAll('.ow-howto-list .ow-opt').length")
        texts = []
        for i in range(n):
            texts.append(page.evaluate("() => TV.current().root.querySelector('.ow-howto-page').textContent"))
            if i == 0:
                check(page.evaluate("() => TV.current().root.querySelectorAll('.ow-howto-ex .ow-ex-w').length") == 5, "the first section shows an example line")
                layout("u03-howto")
            if i == 1:
                layout("u04-howto-modes")
            page.keyboard.press("ArrowDown"); page.wait_for_timeout(60)
        check(n == 5 and len(set(texts)) == n and all(len(t) > 200 for t in texts), "how to play: 5 sections, each with its own text", n)
        allt = " ".join(texts)
        check(all(re.search(x, allt) for x in T(["Классика", "Тайные слова", "Чепуха", "Рифма", "Ключевое слово", "QR"], ["Classic", "Secret words", "Consequences", "Rhymes", "Keyword", "QR"])),
              "the rules cover the four modes, the keyword and keeping the story")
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
        cur_val = page.evaluate("() => TV.current().root.querySelector('.ow-addr-display').textContent")
        for _ in range(len(cur_val) + 2):
            goto_id(page, "k⌫"); page.keyboard.press("Enter")
        for ch in "10.0.0.5:8787":
            if ch.isdigit():
                page.keyboard.press(ch)
            else:
                goto_id(page, "k" + ch); page.keyboard.press("Enter")
        check(page.evaluate("() => TV.current().root.querySelector('.ow-addr-display').textContent") == "10.0.0.5:8787", "digits from the remote and the keypad")
        layout("u06-hubaddr")
        goto_id(page, "save"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "settings"), "Save returns to settings")
        check(page.evaluate("() => localStorage.getItem('tv.oneword.hub')") == '"http://10.0.0.5:8787"', "the hub address is stored")
        # game rules: every row changes and is remembered
        goto_id(page, "game"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "options"), "Game rules from the settings")
        layout("u07-options")
        before = page.evaluate("() => JSON.stringify(Ow.cfg)")
        ids = page.evaluate("() => Array.from(TV.current().root.querySelectorAll('.ow-opt')).map(e => e.getAttribute('data-id'))")
        check(ids == ["mode", "per", "laps", "timer", "onTimeout", "genres", "starter", "keyword", "family", "voice", "remote"], "11 rows", ids)
        changed = []
        for i in ids:
            if i == "genres":
                continue
            goto_id(page, i)
            a = page.evaluate("(i) => TV.current().root.querySelector('[data-id=' + i + '] .tv-btn-note').textContent", i)
            page.keyboard.press("Enter"); page.wait_for_timeout(80)
            bn = page.evaluate("(i) => TV.current().root.querySelector('[data-id=' + i + '] .tv-btn-note').textContent", i)
            side = page.evaluate("() => TV.current().root.querySelector('.ow-settings-side .ow-side-text').textContent")
            if a != bn and len(side) > 60:
                changed.append(i)
        check(sorted(changed) == sorted(set(ids) - {"genres", "keyword"}), "OK changes every row (the keyword is the mode's own in «Secret words»), each explains itself", sorted(set(ids) - set(changed)))
        cfg = page.evaluate("() => Ow.cfg")
        check(cfg["mode"] == "secret" and cfg["per"] == 2 and cfg["laps"] == 6 and cfg["timer"] == 20 and cfg["onTimeout"] == "dots" and cfg["starter"] is False and cfg["keyword"] is False
              and cfg["family"] is False and cfg["voice"] is False and cfg["remote"] is True,
              "the values cycle: secret words, 2 words, 6 turns, 20 s (+5 for the second word), «…», a blank page, family / voice off, remote on", cfg)
        check(page.evaluate("() => TV.current().root.querySelector('[data-id=keyword]').classList.contains('is-locked')"), "the keyword row is locked in «Secret words»")
        check(re.search(r"25", page.evaluate("() => TV.current().root.querySelector('[data-id=timer] .tv-btn-note').textContent")), "20 s for one word = 25 s for two", page.evaluate("() => TV.current().root.querySelector('[data-id=timer] .tv-btn-note').textContent"))
        goto_id(page, "mode"); page.keyboard.press("Enter")
        check(page.evaluate("() => Ow.cfg.mode") == "nonsense" and page.evaluate("() => TV.current().root.querySelector('[data-id=per]').classList.contains('is-locked')"), "«Consequences»: the turn is a sentence, the row is locked")
        check(re.search(r"60", page.evaluate("() => TV.current().root.querySelector('[data-id=timer] .tv-btn-note').textContent")), "… and three times the time (60 s)")
        goto_id(page, "per"); page.keyboard.press("Enter")
        check(page.evaluate("() => Ow.cfg.per") == 2, "a locked row does not change")
        for _ in range(2):
            goto_id(page, "mode"); page.keyboard.press("Enter")
        check(page.evaluate("() => Ow.cfg.mode") == "classic", "the mode cycles classic -> secret -> consequences -> rhymes -> classic")
        for _ in range(6):
            goto_id(page, "timer"); page.keyboard.press("Enter")
        check(page.evaluate("() => Ow.cfg.timer") == 15, "the timer cycles 20 -> 30 -> 45 -> 60 -> none -> 10 -> 15", page.evaluate("() => Ow.cfg.timer"))
        stored = page.evaluate("() => localStorage.getItem('tv.oneword.cfg')")
        check(stored and stored != before, "the game rules are stored")
        explore(page, "options")
        # genres
        goto_id(page, "genres"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "genres"), "Genres from the game rules")
        layout("u08-genres")
        tiles = page.evaluate("() => TV.current().root.querySelectorAll('.ow-genre').length")
        check(tiles == 8 and page.evaluate("() => TV.current().root.querySelectorAll('.ow-genre.is-on').length") == tiles, "8 genres, all on")
        total = page.evaluate("() => OneWord.count(LANG, null)")
        goto_id(page, "g-fairy"); page.keyboard.press("Enter"); page.wait_for_timeout(80)
        check(page.evaluate("() => Ow.cfg.genres && Ow.cfg.genres.indexOf('fairy') < 0 && Ow.cfg.genres.length === 7"), "OK switches a genre off")
        check(str(total - 30) in page.evaluate("() => TV.current().root.querySelector('.ow-genres-count').textContent"), "the count of openings follows")
        page.keyboard.press("Enter"); page.wait_for_timeout(80)
        check(page.evaluate("() => Ow.cfg.genres") is None, "... and on again (all on = no list)")
        goto_id(page, "kids"); page.keyboard.press("Enter"); page.wait_for_timeout(80)
        kids = page.evaluate("() => Ow.cfg.genres")
        check(kids and "horror" not in kids and "kids" in kids and "fairy" in kids, "«Kids only»", kids)
        goto_id(page, "onlyny"); page.keyboard.press("Enter"); page.wait_for_timeout(80)
        check(page.evaluate("() => Ow.cfg.genres") == ["newyear"], "«Only Christmas»")
        goto_id(page, "g-newyear"); page.keyboard.press("Enter"); page.wait_for_timeout(80)
        check(page.evaluate("() => Ow.cfg.genres") == ["newyear"], "the last genre can't be switched off")
        goto_id(page, "g-horror"); page.keyboard.press("Enter"); page.wait_for_timeout(80)
        check(page.evaluate("() => Ow.cfg.genres") == ["newyear", "horror"] or page.evaluate("() => Ow.cfg.genres") == ["horror", "newyear"], "another genre on", page.evaluate("() => Ow.cfg.genres"))
        explore(page, "genres")
        page.keyboard.press("Escape")
        wait(lambda: screen(page) == "options")
        check(re.search(T(" из ", " of "), page.evaluate("() => TV.current().root.querySelector('[data-id=genres] .tv-btn-note').textContent")), "the rules show how many genres are on")
        page.keyboard.press("Escape")
        wait(lambda: screen(page) == "settings")
        page.keyboard.press("Escape")
        wait(lambda: screen(page) == "home")
        # the evening's stories
        goto_id(page, "stories"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "stories") and re.search(T("ни одной", "No stories"), page.evaluate("() => TV.current().root.textContent")), "«Stories»: none yet")
        layout("u09-stories-empty")
        page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "home"), "«Back» from the empty shelf")
        page.evaluate("(st) => { TV.store.set('stories', [st]); }", KEPT)
        goto_id(page, "stories"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "stories") and page.evaluate("() => TV.current().root.querySelectorAll('.ow-spine').length") == 1, "a kept story is on the shelf")
        check(KEPT["title"] in page.evaluate("() => TV.current().root.textContent"), "… with its title")
        layout("u10-stories")
        page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "story"), "OK opens it")
        txt = page.evaluate("() => TV.current().root.querySelector('.ow-book--view').textContent")
        check(T("пингвин", "midnight") in txt and page.evaluate("() => TV.current().root.querySelectorAll('.ow-book--view .ow-para').length") == 2, "the book: the text in two paragraphs", txt)
        check(page.evaluate("() => TV.current().root.querySelector('.ow-qr--side svg') !== null") and "10.0.0.5:8821/story/abcdef" in page.evaluate("() => TV.current().root.textContent"), "its QR code and link")
        col = page.evaluate("() => getComputedStyle(TV.current().root.querySelectorAll('.ow-book--view .ow-w')[1]).borderBottomColor")
        check(col == "rgb(255, 107, 139)", "words underlined in their authors' colours", col)
        layout("u11-story")
        page.keyboard.press("Escape"); wait(lambda: screen(page) == "stories")
        page.keyboard.press("Escape"); wait(lambda: screen(page) == "home")
        # language: switch and remember
        goto_id(page, "tv-lang"); page.keyboard.press("Enter")
        page.wait_for_timeout(1200)
        wait(lambda: page.evaluate("() => TV.current() && TV.current().name") == "home")
        other = "ru" if LANG == "en" else "en"
        check(page.evaluate("() => TV.lang") == other, "the language button switches to " + other)
        page.goto(("file://%s?hub=http://127.0.0.1:9") % SRC)
        wait(lambda: page.evaluate("() => TV.current() && TV.current().name") == "home")
        check(page.evaluate("() => TV.lang") == other, "the language choice is remembered")
        check(page.evaluate("() => Ow.cfg.timer") == 15 and page.evaluate("() => Ow.cfg.remote") is True, "the game rules survive a restart")
        g = page.evaluate("() => Ow.cfg.genres")
        check(g and sorted(g) == ["horror", "newyear"], "the genres survive a language switch (the same ids in both languages)", g)
        b.close()
    for name, text in errors:
        print("  console error [%s]: %s" % (name, text))
    check(not [e for e in errors if "ERR_UNSAFE_PORT" not in e[1] and "net::" not in e[1]], "no console errors")
    sys.exit(summary())


if __name__ == "__main__":
    main()
