#!/usr/bin/env python3
"""«Тир» menus without a hub, keyboard only: the home screen, how to play (every section, the targets and the combo
steps), settings, the game rules (every row changes, explains itself and is remembered), the hub address keypad and
«Default», the language switch (remembered), the «hub unavailable» dialog, focus reachability everywhere, nothing
outside the stage, no text under 28px, every scene's backdrop and every target picture draws.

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
        check(page.evaluate("() => TV.current().root.querySelector('.tr-wm-l1').textContent") == T("ТИР", "SHOOTING"), "the wordmark")
        page.keyboard.press("Enter")
        check(wait(lambda: page.evaluate("() => TV.dialogOpen()"), 5), "OK on Play without the hub: a dialog explains why")
        check(re.search(T("телефон", "phone"), page.evaluate("() => document.querySelector('.tv-dialog').textContent")), "the dialog says phones are the guns")
        layout("u02-nohub")
        page.keyboard.press("Escape")
        page.wait_for_timeout(200)
        # how to play: every section
        goto_id(page, "howto"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "howto"), "How to play")
        n = page.evaluate("() => TV.current().root.querySelectorAll('.tr-howto-list .tr-opt').length")
        texts = []
        for i in range(n):
            texts.append(page.evaluate("() => TV.current().root.querySelector('.tr-howto-page').textContent"))
            sec = page.evaluate("() => TV.focused().getAttribute('data-id')")
            if sec == "sec-targets":
                pics = page.evaluate("() => Array.from(TV.current().root.querySelectorAll('.tr-howto-t')).map(e => [e.className, e.querySelector('svg') ? e.querySelector('svg').getBoundingClientRect().width : 0])")
                check(len(pics) == 9 and all(w > 20 for c, w in pics), "the targets section shows 9 targets, each drawn", pics)
                check(len([c for c, w in pics if "is-pen" in c]) == 3 and len([c for c, w in pics if "is-gold" in c]) == 2, "3 of them forbidden (red), 2 golden")
                layout("u03-howto-targets")
            if sec == "sec-score":
                steps = page.evaluate("() => Array.from(TV.current().root.querySelectorAll('.tr-combo-step b')).map(e => e.textContent)")
                check(steps == ["×1", "×2", "×3", "×4", "×5"], "the scoring section shows the combo steps ×1…×5", steps)
                layout("u04-howto-score")
            page.keyboard.press("ArrowDown"); page.wait_for_timeout(60)
        check(n == 6 and len(set(texts)) == n and all(len(t) > 150 for t in texts), "how to play: 6 sections, each with its own text", n)
        allt = " ".join(texts)
        check(re.search(T("гироскоп", "gyro"), allt, re.I) and re.search("https", allt) and re.search(T("тачпад", "touchpad"), allt, re.I) and re.search(T("серия", "streak"), allt, re.I),
              "the rules cover the gyro (https only), the touchpad and streaks")
        explore(page, "howto")
        page.keyboard.press("Escape")
        check(wait(lambda: screen(page) == "home"), "Back returns home")
        # settings
        goto_id(page, "settings"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "settings"), "Settings")
        layout("u05-settings")
        explore(page, "settings")
        gfx_checks(page, "tir", lambda: screen(page) == "settings")
        goto_id(page, "sound")
        before = page.evaluate("() => TV.sound()")
        page.keyboard.press("Enter"); page.wait_for_timeout(100)
        check(page.evaluate("() => TV.sound()") != before, "Sound switches")
        page.keyboard.press("Enter")
        goto_id(page, "addr"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "hubaddr"), "hub address keypad")
        cur_val = page.evaluate("() => TV.current().root.querySelector('.tr-addr-display').textContent")
        for _ in range(len(cur_val) + 2):
            goto_id(page, "k⌫"); page.keyboard.press("Enter")
        for ch in "10.0.0.5:8787":
            if ch.isdigit():
                page.keyboard.press(ch)
            else:
                goto_id(page, "k" + ch); page.keyboard.press("Enter")
        check(page.evaluate("() => TV.current().root.querySelector('.tr-addr-display').textContent") == "10.0.0.5:8787", "digits from the remote and the keypad")
        check("192.168.1.10:8787" in page.evaluate("() => TV.current().root.textContent"), "the example address is a generic one")
        layout("u06-hubaddr")
        goto_id(page, "save"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "settings"), "Save returns to settings")
        check(page.evaluate("() => localStorage.getItem('tv.tir.hub')") == '"http://10.0.0.5:8787"', "the hub address is stored")
        # game rules: every row changes and is remembered
        goto_id(page, "game"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "options"), "Game rules from the settings")
        layout("u07-options")
        before = page.evaluate("() => JSON.stringify(Tr.cfg)")
        ids = page.evaluate("() => Array.from(TV.current().root.querySelectorAll('.tr-opt')).map(e => e.getAttribute('data-id'))")
        check(ids == ["rounds", "secs", "reload", "remote", "pad"], "5 rows: rounds, round length, ammo, a remote player, aiming on the phones", ids)
        changed = []
        for i in ids:
            goto_id(page, i)
            a = page.evaluate("(i) => TV.current().root.querySelector('[data-id=' + i + '] .tv-btn-note').textContent", i)
            page.keyboard.press("Enter"); page.wait_for_timeout(80)
            bn = page.evaluate("(i) => TV.current().root.querySelector('[data-id=' + i + '] .tv-btn-note').textContent", i)
            side = page.evaluate("() => TV.current().root.querySelector('.tr-settings-side .tr-side-text').textContent")
            if a != bn and len(side) > 40:
                changed.append(i)
        check(len(changed) == len(ids), "OK changes every row, and each has an explanation", sorted(set(ids) - set(changed)))
        cfg = page.evaluate("() => Tr.cfg")
        check(cfg["rounds"] == 6 and cfg["secs"] == 60 and cfg["reload"] is False and cfg["remote"] is True and cfg["pad"] is True, "the values change: 6 rounds, 60 s, no reloading, a remote player, touchpad only", cfg)
        for _ in range(3):
            goto_id(page, "rounds"); page.keyboard.press("Enter")
        check(page.evaluate("() => Tr.cfg.rounds") == 4, "the rounds cycle 2 -> 3 -> 4 -> 6 -> 2")
        stored = page.evaluate("() => localStorage.getItem('tv.tir.cfg')")
        check(stored and stored != before, "the game rules are stored")
        explore(page, "options")
        page.keyboard.press("Escape")
        wait(lambda: screen(page) == "settings")
        # «Default» forgets the saved hub address
        goto_id(page, "addr"); page.keyboard.press("Enter")
        wait(lambda: screen(page) == "hubaddr")
        goto_id(page, "def"); page.keyboard.press("Enter")
        page.wait_for_timeout(1500)
        wait(lambda: page.evaluate("() => TV.current() && TV.current().name") == "home")
        check(page.evaluate("() => localStorage.getItem('tv.tir.hub')") is None and page.evaluate("() => localStorage.getItem('PARTY_URL')") is None, "«Default» forgets the saved address and starts again")
        # every backdrop and target picture draws
        r = page.evaluate("""() => { const out = {}; ['fair', 'ducks', 'clay', 'bottles', 'tin'].forEach(s => { Tr.look({scene: s, play: s !== 'fair'});
            const b = document.querySelector('.tr-back--' + s); out[s] = b && getComputedStyle(b).display !== 'none' ? b.querySelectorAll('*').length : -1; });
            Tr.look({hero: true});
            const kinds = Object.keys(Tir.KIND), pics = kinds.filter(k => /<svg/.test(Art.target(k, {id: 3})) && Art.target(k, {id: 3}).length > 200);
            return {backs: out, kinds: kinds.length, pics: pics.length}; }""")
        check(all(v >= 0 for v in r["backs"].values()) and r["backs"]["bottles"] >= 3 and r["backs"]["tin"] >= 3, "the five backdrops: the fair, the marsh, the prairie, the saloon, the tin booth", r["backs"])
        check(r["kinds"] == 12 and r["pics"] == 12, "all 12 kinds of target have a picture", r)
        # language: switch and remember
        goto_id(page, "tv-lang"); page.keyboard.press("Enter")
        page.wait_for_timeout(1200)
        wait(lambda: page.evaluate("() => TV.current() && TV.current().name") == "home")
        other = "ru" if LANG == "en" else "en"
        check(page.evaluate("() => TV.lang") == other, "the language button switches to " + other)
        page.goto(("file://%s?hub=http://127.0.0.1:9") % SRC)
        wait(lambda: page.evaluate("() => TV.current() && TV.current().name") == "home")
        check(page.evaluate("() => TV.lang") == other, "the language choice is remembered")
        check(page.evaluate("() => Tr.cfg.secs") == 60, "the game rules survive a restart")
        check(page.evaluate("() => Tir.sceneName('ducks')") == ("Duck hunt" if other == "en" else "Утиная охота"), "the scene names follow the language")
        b.close()
    for name, text in errors:
        print("  console error [%s]: %s" % (name, text))
    check(not [e for e in errors if "ERR_UNSAFE_PORT" not in e[1] and "net::" not in e[1]], "no console errors")
    sys.exit(summary())


if __name__ == "__main__":
    main()
