#!/usr/bin/env python3
"""«Морской бой» menus without a hub, keyboard only: the home screen, how to play (every section), settings, the game
rules (every row changes, explains itself and is remembered), the hub address keypad, the language switch
(remembered), the «hub unavailable» dialog, focus reachability everywhere, nothing outside the stage, no text under
28px.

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
        n = page.evaluate("() => TV.current().root.querySelectorAll('.bs-howto-list .bs-opt').length")
        texts = []
        for i in range(n):
            texts.append(page.evaluate("() => TV.current().root.querySelector('.bs-howto-page').textContent"))
            if i == 1:
                check(page.evaluate("() => TV.current().root.querySelectorAll('.bs-howto-page .bs-legend-row').length") == 4, "the fleet section shows the fleet: 1×4, 2×3, 3×2, 4×1")
                layout("u03-howto-fleet")
            if i == 2:
                check(page.evaluate("() => TV.current().root.querySelectorAll('.bs-howto-page .bs-howto-mark').length") == 4, "the shots section shows miss, hit, sunk and marked cells")
                layout("u04-howto-shots")
            page.keyboard.press("ArrowDown"); page.wait_for_timeout(60)
        check(n == 6 and len(set(texts)) == n and all(len(t) > 120 for t in texts), "how to play: 6 sections, each with its own text", n)
        allt = " ".join(texts)
        check(re.search(T("четырёхпалубный", "4-decker"), allt) and re.search(T("Мимо", "Miss"), allt) and re.search(T("Ранил", "Hit"), allt) and re.search(T("Убил", "Sunk"), allt) and re.search(T("касаются", "touch"), allt),
              "the rules cover the fleet, miss / hit / sunk and the no-touching rule")
        explore(page, "howto")
        page.keyboard.press("Escape")
        check(wait(lambda: screen(page) == "home"), "Back returns home")
        # settings
        goto_id(page, "settings"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "settings"), "Settings")
        layout("u05-settings")
        explore(page, "settings")
        gfx_checks(page, "battleship", lambda: screen(page) == "settings")
        goto_id(page, "sound")
        before = page.evaluate("() => TV.sound()")
        page.keyboard.press("Enter"); page.wait_for_timeout(100)
        check(page.evaluate("() => TV.sound()") != before, "Sound switches")
        page.keyboard.press("Enter")
        goto_id(page, "addr"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "hubaddr"), "hub address keypad")
        cur_val = page.evaluate("() => TV.current().root.querySelector('.bs-addr-display').textContent")
        for _ in range(len(cur_val) + 2):
            goto_id(page, "k⌫"); page.keyboard.press("Enter")
        for ch in "10.0.0.5:8787":
            if ch.isdigit():
                page.keyboard.press(ch)
            else:
                goto_id(page, "k" + ch); page.keyboard.press("Enter")
        check(page.evaluate("() => TV.current().root.querySelector('.bs-addr-display').textContent") == "10.0.0.5:8787", "digits from the remote and the keypad")
        layout("u06-hubaddr")
        goto_id(page, "save"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "settings"), "Save returns to settings")
        check(page.evaluate("() => localStorage.getItem('tv.battleship.hub')") == '"http://10.0.0.5:8787"', "the hub address is stored")
        # game rules: every row changes and is remembered
        goto_id(page, "game"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "options"), "Game rules from the settings")
        layout("u07-options")
        before = page.evaluate("() => JSON.stringify(Bs.cfg)")
        ids = page.evaluate("() => Array.from(TV.current().root.querySelectorAll('.bs-opt')).map(e => e.getAttribute('data-id'))")
        check(ids == ["gap", "again", "auto", "timer"], "4 rows: no touching, hit — fire again, marks around sunk ships, timer", ids)
        changed = []
        for i in ids:
            goto_id(page, i)
            a = page.evaluate("(i) => TV.current().root.querySelector('[data-id=' + i + '] .tv-btn-note').textContent", i)
            page.keyboard.press("Enter"); page.wait_for_timeout(80)
            bn = page.evaluate("(i) => TV.current().root.querySelector('[data-id=' + i + '] .tv-btn-note').textContent", i)
            side = page.evaluate("() => TV.current().root.querySelector('.bs-settings-side .bs-side-text').textContent")
            if a != bn and len(side) > 40:
                changed.append(i)
        check(len(changed) == len(ids), "OK changes every row, and each has an explanation", sorted(set(ids) - set(changed)))
        cfg = page.evaluate("() => Bs.cfg")
        check(cfg["gap"] is False and cfg["again"] is False and cfg["auto"] is False and cfg["timer"] == 20, "the values change: all off, 20 s", cfg)
        check(re.search(T("не действует", "not used"), page.evaluate("() => TV.current().root.querySelector('[data-id=auto] .tv-btn-note').textContent")), "the marks option says it is not used when ships may touch")
        for _ in range(4):
            goto_id(page, "timer"); page.keyboard.press("Enter")
        check(page.evaluate("() => Bs.cfg.timer") == 0, "the timer cycles 20 -> 30 -> 45 -> 60 -> off")
        stored = page.evaluate("() => localStorage.getItem('tv.battleship.cfg')")
        check(stored and stored != before, "the game rules are stored")
        explore(page, "options")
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
        check(page.evaluate("() => Bs.cfg.gap") is False, "the game rules survive a restart")
        check(page.evaluate("() => Sea.letters().join('')") == ("ABCDEFGHIJ" if other == "en" else "АБВГДЕЖЗИК"), "the column letters follow the language")
        bad = page.evaluate("""() => new Promise(done => {
          const list = [['sheet', Art.sheet()], ['side', Art.side()], ['compass', Art.compass()], ['caustic', Art.caustic(0)], ['fire', Art.fire()], ['splash', Art.splash()], ['smoke', Art.smoke()]];
          for (let k = 1; k <= 4; k++) { list.push(['ship' + k, Art.ship(k)]); list.push(['wreck' + k, Art.ship(k, 'wreck')]); }
          const bad = [], P = new DOMParser(); let left = list.length;
          list.forEach(([n, svg]) => {
            if (P.parseFromString(svg, 'image/svg+xml').querySelector('parsererror')) bad.push(n + ' (xml)');
            const im = new Image(); im.onload = () => { if (!im.naturalWidth) bad.push(n + ' (empty)'); if (!--left) done(bad); };
            im.onerror = () => { bad.push(n + ' (no image)'); if (!--left) done(bad); }; im.src = Art.uri(svg);
          });
        })""")
        check(not bad, "every picture of art.js parses as SVG and loads as an image from its data: URI", bad)
        b.close()
    for name, text in errors:
        print("  console error [%s]: %s" % (name, text))
    check(not [e for e in errors if "ERR_UNSAFE_PORT" not in e[1] and "net::" not in e[1]], "no console errors")
    sys.exit(summary())


if __name__ == "__main__":
    main()
