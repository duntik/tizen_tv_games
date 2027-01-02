#!/usr/bin/env python3
"""«Быки и коровы» / Bulls and Cows without a hub, keyboard only: the home screen, how to play (every section, the
example with its lamps), settings (the graphics level), the game rules (the rows that apply to the mode and the kind
of code, each changes, explains itself and is remembered), the hub address keypad, the code of the day (three cards,
one played on the remote to the end: remembered, the histogram); practice straight from the home screen (refusals on
the keypad with the reason: too short, a repeat; a guess by arrows + OK, by the number keys, by the Magic Remote
pointer; cracked: the final screen); the lobby without a hub (phone seats become the remote and the computer); a duel
of the remote against the hard computer: the code set on the TV's keypad («look away»), the computer's guesses legal,
the hint count, the pause menu, a TV restart resumes, the fair ending and every code opened at the end, a rematch;
words (a word not in the list is refused with the reason), colour pegs (the number keys pick colours), two players on
one remote, four players (the boards in a grid), the timer (a skipped turn); focus reachability, nothing outside the
stage, no text under 28px.

    python3 tests/test_ui.py          (TEST_LANG=ru for Russian)
"""
import os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

ST = """() => { const G = Bc.party.state(); if (!G || !G.E) return {}; const E = G.E; return { k: G.step && G.step.k, turn: E.turn, over: E.over, phase: G.phase, ephase: E.phase,
  rows: E.sides.map(s => s.rows.length), winner: E.winner, end: E.end, mode: E.mode, codes: E.locks.map(l => l.code) }; }"""
KEY = "() => (TV.current().root.querySelector('.bc-pick-err') || {}).textContent || ''"


def main():
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        ctx = b.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
        page = ctx.new_page()
        watch(page, "tv")
        url = ("file://%s?" + LANGQ + "hub=http://127.0.0.1:9") % SRC
        page.goto(url)
        wait(lambda: page.evaluate("() => TV.current() && TV.current().name") == "home")
        check(wait(lambda: re.search(T("недоступен", "No hub"), hubchip(page)), 6), "the home screen says the hub is unavailable", hubchip(page))
        st = lambda: page.evaluate(ST)

        def layout(name):
            shot(page, name)
            o, t = overflow(page), small_text(page)
            check(not o and not t, "layout %s: nothing outside the stage, no text under 28px" % name, (o[:3], t[:3]))

        def toast():
            return page.evaluate("() => (document.querySelector('.tv-toast') || {}).textContent || ''")

        def type_code(code, how="keys"):
            """type a code on the TV keypad: by arrows + OK (keys), by the number keys (digits)"""
            for ch in code:
                if how == "digits":
                    page.keyboard.press("Digit" + ch)
                else:
                    goto_id(page, "key-" + ch); page.keyboard.press("Enter")
                page.wait_for_timeout(40)

        def send():
            goto_id(page, "key-go"); page.keyboard.press("Enter"); page.wait_for_timeout(120)

        def slots():
            return page.evaluate("() => Array.from(TV.current().root.querySelectorAll('.bc-pick-slots .bc-sym')).map(s => s.textContent).join('')")

        layout("u01-home")
        explore(page, "home")
        check(fid(page) == "play", "Play has the focus first")
        check(re.search(T("БЫКИ", "BULLS"), page.evaluate("() => TV.current().root.querySelector('.bc-wordmark').textContent").upper()), "the wordmark")
        # how to play
        goto_id(page, "howto"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "howto"), "How to play")
        n = page.evaluate("() => TV.current().root.querySelectorAll('.bc-howto-list .bc-opt').length")
        texts = []
        for i in range(n):
            texts.append(page.evaluate("() => TV.current().root.querySelector('.bc-howto-page').textContent"))
            if i == 1:
                ex = page.evaluate("() => [TV.current().root.querySelectorAll('.bc-howto-ex .bc-sym.is-bull').length, TV.current().root.querySelectorAll('.bc-howto-ex .bc-sym.is-cow').length, TV.current().root.querySelectorAll('.bc-howto-ex .bc-led.is-bull').length, TV.current().root.querySelectorAll('.bc-howto-ex .bc-led.is-cow').length]")
                check(ex == [1, 2, 1, 2], "the bulls-and-cows section shows code 1234, guess 1325: one bull, two cows, lamps lit", ex)
                layout("u02-howto")
            page.keyboard.press("ArrowDown"); page.wait_for_timeout(60)
        check(n == 6 and len(set(texts)) == n and all(len(t) > 120 for t in texts), "how to play: 6 sections, each with its own text", n)
        allt = " ".join(texts)
        check(re.search(T("Бык", "bull"), allt) and re.search(T("Гонка", "Race"), allt) and re.search(T("ничья", "draw"), allt) and re.search(T("Блокнот", "notepad"), allt), "the rules cover bulls, the race, the fair draw and the notepad")
        explore(page, "howto")
        page.keyboard.press("Escape")
        check(wait(lambda: screen(page) == "home"), "Back returns home")
        # settings
        goto_id(page, "settings"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "settings"), "Settings")
        layout("u03-settings")
        explore(page, "settings")
        gfx_checks(page, "bulls", lambda: screen(page) == "settings")
        goto_id(page, "sound")
        before = page.evaluate("() => TV.sound()")
        page.keyboard.press("Enter"); page.wait_for_timeout(100)
        check(page.evaluate("() => TV.sound()") != before, "Sound switches")
        page.keyboard.press("Enter")
        goto_id(page, "addr"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "hubaddr"), "hub address keypad")
        cur_val = page.evaluate("() => TV.current().root.querySelector('.bc-addr-display').textContent")
        for _ in range(len(cur_val) + 2):
            goto_id(page, "k⌫"); page.keyboard.press("Enter")
        for ch in "10.0.0.5:8787":
            if ch.isdigit():
                page.keyboard.press(ch)
            else:
                goto_id(page, "k" + ch); page.keyboard.press("Enter")
        check(page.evaluate("() => TV.current().root.querySelector('.bc-addr-display').textContent") == "10.0.0.5:8787", "digits from the remote and the keypad")
        layout("u04-hubaddr")
        goto_id(page, "def"); page.keyboard.press("Enter")
        goto_id(page, "save"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "settings"), "Save returns to settings")
        # game rules
        goto_id(page, "game"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "options"), "Game rules from the settings")
        layout("u05-options")
        vis = lambda: page.evaluate("() => Array.from(TV.current().root.querySelectorAll('.bc-opt')).filter(e => !e.hidden).map(e => e.getAttribute('data-id'))")
        ids = vis()
        check(ids == ["mode", "kind", "len", "rep", "np", "timer", "max", "fair", "hints"], "a duel of digits: 9 rows (mode, code, length, repeats, players, timer, guesses, first to crack, hint)", ids)
        cfg0 = page.evaluate("() => Bc.cfg")
        check(cfg0["mode"] == "duel" and cfg0["kind"] == "digits" and cfg0["len"]["digits"] == 4 and not cfg0["rep"]["digits"] and cfg0["np"] == 2 and cfg0["timer"] == 0 and cfg0["max"] == 0 and cfg0["fair"] == "equal" and cfg0["hints"],
              "defaults: a duel, 4 unique digits, two players, no timer, no limit, the fair ending, hints on", cfg0)
        changed = []
        for i in ids:
            if i == "mode":
                continue
            goto_id(page, i)
            a = page.evaluate("(i) => TV.current().root.querySelector('[data-id=' + i + '] .tv-btn-note').textContent", i)
            page.keyboard.press("Enter"); page.wait_for_timeout(80)
            bn = page.evaluate("(i) => TV.current().root.querySelector('[data-id=' + i + '] .tv-btn-note').textContent", i)
            side = page.evaluate("() => TV.current().root.querySelector('.bc-settings-side .bc-side-text').textContent")
            if a != bn and len(side) > 40:
                changed.append(i)
        check(len(changed) == len(ids) - 1, "OK changes every row, and each has an explanation", sorted(set(ids) - set(changed) - {"mode"}))
        cfg = page.evaluate("() => Bc.cfg")
        check(cfg["kind"] == "words" and cfg["len"]["words"] == 6 and not cfg["rep"]["words"] and cfg["np"] == 3 and cfg["timer"] == 30 and cfg["max"] == 10 and cfg["fair"] == "first" and not cfg["hints"], "the values change (the code became words: their length and letters changed)", cfg)
        check("dict" in vis() and "ncol" not in vis(), "words: the row of the word language appears")
        page.evaluate("() => { Bc.cfg.kind = 'colors'; Bc.cfg.mode = 'ai'; Bc.saveCfg(); TV.refresh(); }")
        page.wait_for_timeout(100)
        v2 = vis()
        check("ncol" in v2 and "level" in v2 and "role" in v2 and "np" not in v2, "against the computer with colours: colours, the computer's level and role; no players row", v2)
        page.evaluate("() => { localStorage.removeItem('tv.bulls.cfg'); Bc.loadCfg(); Bc.fixSeats(); TV.refresh(); }")
        stored = page.evaluate("() => { Bc.saveCfg(); return JSON.parse(localStorage.getItem('tv.bulls.cfg')); }")
        check(stored and stored["mode"] == "duel" and stored["kind"] == "digits", "back to the defaults, stored", stored)
        explore(page, "options")
        for _ in range(4):
            if screen(page) == "home":
                break
            page.keyboard.press("Escape"); page.wait_for_timeout(350)
        check(screen(page) == "home", "Back, Back: home again")

        # ------------------------------------------------------------ practice: straight from home
        goto_id(page, "solo"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "game" and st().get("mode") == "solo"), "Practice: straight into a game against the computer's code")
        check(wait(lambda: fid(page) and fid(page).startswith("key-"), 4), "the focus is on the keypad")
        code = st()["codes"][0]
        check(page.evaluate("() => Array.from(TV.current().root.querySelectorAll('.bc-tumblers .bc-sym')).every(t => t.textContent === '?')") and code not in page.evaluate("() => TV.current().root.textContent"),
              "the computer's code is not on the screen: locked tumblers")
        type_code("12")
        send()
        check(re.search(T("Нужно", "It takes"), page.evaluate(KEY)) and st()["rows"] == [0], "too short: refused on the keypad with the reason", page.evaluate(KEY))
        type_code("1", "digits")
        check(re.search(T("повторяться", "repeat"), page.evaluate(KEY)) and slots() == "12", "a repeated digit: refused with the reason", (page.evaluate(KEY), slots()))
        goto_id(page, "key-del"); page.keyboard.press("Enter")
        check(slots() == "1", "⌫ deletes the last digit")
        layout("u06-practice")
        explore(page, "practice")
        g1 = [c for c in "0123456789" if c not in code][:4]
        g1 = "".join(g1) if len(g1) == 4 else "5678"
        goto_id(page, "key-del"); page.keyboard.press("Enter")
        type_code(g1[:2]); type_code(g1[2:], "digits"); send()
        check(wait(lambda: st()["rows"] == [1]), "a guess by arrows + OK and the number keys (%s)" % g1)
        r0 = page.evaluate("() => Bc.party.state().E.sides[0].rows[0]")
        check(r0["b"] == 0 and r0["c"] == 0 and page.evaluate("() => TV.current().root.querySelectorAll('.bc-rows .bc-row').length") == 1, "the TV counts it: 0 bulls, 0 cows (none of its digits are in the code)", r0)
        # the Magic Remote pointer clicks keys
        g2 = [c for c in "0123456789" if c not in g1][:4]
        for ch in "".join(g2):
            bx = page.locator("[data-id='key-%s']" % ch).bounding_box()
            page.mouse.move(bx["x"] + bx["width"] / 2, bx["y"] + bx["height"] / 2); page.wait_for_timeout(40)
            page.mouse.click(bx["x"] + bx["width"] / 2, bx["y"] + bx["height"] / 2)
        check(slots() == "".join(g2), "the Magic Remote pointer: a click on a key types it", slots())
        page.keyboard.press("ArrowDown"); page.wait_for_timeout(50)
        send()
        check(wait(lambda: st()["rows"] == [2]), "the second guess")
        check(wait(lambda: page.evaluate("() => /" + T("Подходит кодов", "Codes that still fit") + ": \\d+/.test(TV.current().root.querySelector('.bc-status-text').textContent)"), 4), "the hint: how many codes still fit")
        type_code(code, "digits"); send()
        check(wait(lambda: st().get("over")), "the code typed: cracked")
        check(wait(lambda: page.evaluate("() => Array.from(TV.current().root.querySelectorAll('.bc-tumblers .bc-sym')).map(t => t.textContent).join('')") == code or screen(page) == "final", 3), "the tumblers open and show the code")
        check(wait(lambda: screen(page) == "final", 8), "the final screen")
        layout("u07-practice-final")
        check(re.search(T("Вскрыто за 3", "Cracked in 3"), page.evaluate("() => TV.current().root.querySelector('.bc-winner-name').textContent")), "«Cracked in 3 guesses»", page.evaluate("() => TV.current().root.querySelector('.bc-winner-name').textContent"))
        s1 = page.evaluate("() => TV.store.get('stats', {})")
        check(s1.get("solo") == 1 and s1.get("soloSum") == 3, "practice statistics: one game, 3 guesses", s1)
        goto_id(page, "again"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "game" and st().get("mode") == "solo" and st()["rows"] == [0]), "«Again»: a new practice code")
        page.keyboard.press("Escape")
        check(wait(lambda: page.evaluate("() => TV.dialogOpen() && Bc.party.state().paused")), "Back: the pause menu, the game paused")
        layout("u08-pause")
        page.keyboard.press("ArrowDown"); page.keyboard.press("ArrowDown"); page.keyboard.press("ArrowDown")
        page.evaluate("() => { const b = Array.from(document.querySelectorAll('.tv-dialog-layer .tv-btn')).find(x => /" + T("Выйти в меню", "To the menu") + "/.test(x.textContent)); b.click(); }")
        check(wait(lambda: screen(page) == "home"), "«To the menu»")

        # ------------------------------------------------------------ the code of the day on the remote
        goto_id(page, "daily"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "daily"), "the code of the day")
        check(page.evaluate("() => TV.current().root.querySelectorAll('.bc-dcard').length") == 3, "three cards: digits, words, colours")
        layout("u09-daily")
        explore(page, "daily")
        goto_id(page, "daily-digits"); page.keyboard.press("Enter")
        check(wait(lambda: page.evaluate("() => TV.dialogOpen()")), "a card: on the remote or with phones")
        page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "game" and st().get("mode") == "daily"), "the code of the day on the remote")
        dcode = st()["codes"][0]
        check(dcode == page.evaluate("() => Bulls.daily(Bulls.dateKey(), 'digits').code"), "the code is today's code")
        for g in [c for c in ["1234", "5678", "9012", "3456"] if c != dcode][:2]:
            type_code(g, "digits"); send(); page.wait_for_timeout(150)
        type_code(dcode, "digits"); send()
        check(wait(lambda: screen(page) == "final", 10), "cracked in three: the final screen")
        d = page.evaluate("() => Bc.dailyStore()")
        today = page.evaluate("() => Bulls.dateKey()")
        check(d["days"][today]["digits"]["n"] == 3 and d["days"][today]["digits"]["ok"] and d["kinds"]["digits"]["won"] == 1 and d["kinds"]["digits"]["streak"] == 1, "remembered: today, 3 guesses, a streak of 1", d)
        layout("u10-daily-final")
        page.evaluate("() => Bc.party.backToLobby()")
        page.evaluate("() => { TV.home(); TV.go('daily'); }")
        wait(lambda: screen(page) == "daily")
        check(re.search("3", page.evaluate("() => TV.current().root.querySelector('[data-id=daily-digits] .bc-dcard-res').textContent")) and page.evaluate("() => !!TV.current().root.querySelector('[data-id=daily-digits] .bc-hbar.is-today')"), "the card says today's result, the histogram marks it")
        page.evaluate("() => TV.home()")

        # ------------------------------------------------------------ no hub: the lobby
        goto_id(page, "play"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "lobby"), "Play without the hub opens the lobby")
        page.wait_for_timeout(500)
        seats = page.evaluate("() => Bc.cfg.seats.slice(0, 2)")
        check(seats == ["remote", "medium"], "no hub: player 1 on the remote, player 2 the computer (medium)", seats)
        check(page.evaluate("() => !TV.current().root.querySelector('.bc-nohub').hidden && TV.current().root.querySelector('.bc-qr').hidden"), "the lobby explains that phones need the hub, no QR")
        layout("u11-lobby-nohub")
        explore(page, "lobby (no hub)")
        goto_id(page, "seat-1")
        kinds = []
        for _ in range(5):
            page.keyboard.press("Enter"); page.wait_for_timeout(80)
            kinds.append(page.evaluate("() => Bc.cfg.seats[1]"))
        check(kinds == ["hard", "remote", "easy", "medium", "hard"], "OK on a seat cycles it (no phone without the hub)", kinds)
        goto_id(page, "mode"); page.keyboard.press("Enter"); page.wait_for_timeout(100)
        check(page.evaluate("() => Bc.cfg.mode") == "race", "«Mode» cycles: a race")
        page.keyboard.press("Enter"); page.wait_for_timeout(100)
        check(page.evaluate("() => Bc.cfg.mode") == "ai" and page.evaluate("() => Bc.cfg.seats[1]") == page.evaluate("() => Bc.cfg.level"), "… against the computer (seat 2 is its level)")
        page.evaluate("() => { Bc.cfg.level = 'hard'; Bc.cfg.seats[0] = 'remote'; Bc.fixSeats(); Bc.saveCfg(); Bc.party.changed(); }")
        layout("u12-lobby-ai")
        # ------------------------------------------------------------ the remote against the hard computer
        goto_id(page, "start"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "game" and st().get("ephase") == "set"), "Start: the codes are set first")
        check(re.search(T("отвернитесь", "look away"), page.evaluate("() => TV.current().root.querySelector('.bc-pick-title').textContent")), "the keypad for the remote player's secret: «everyone else, look away»")
        check(st()["codes"][1] and not st()["codes"][0], "the computer's code is set at once")
        layout("u13-set")
        goto_id(page, "key-rand"); page.keyboard.press("Enter")
        mine = slots()
        check(len(mine) == 4 and len(set(mine)) == 4, "«Random»: four different digits on the keypad", mine)
        goto_id(page, "key-go"); page.keyboard.press("Enter")
        check(wait(lambda: st().get("ephase") == "play" and st()["codes"][0] == mine), "«Set»: the secret is kept (%s)" % mine)
        check(mine not in page.evaluate("() => TV.current().root.textContent"), "… and not shown on the TV")
        check(page.evaluate("() => !!TV.current().root.querySelector('.bc-banner.is-on')"), "the start banner")
        layout("u14-start")
        check(wait(lambda: st().get("k") == "turn", 4), "after the banner: the remote guesses first")
        cc = st()["codes"][1]
        rounds = 0
        for g in ["0123", "4567", "8901", "2345", "6789"]:
            if st().get("over"):
                break
            wait(lambda: page.evaluate("() => Bc.party.canGuess(0)") or st().get("over"), 12)
            if st().get("over"):
                break
            if g == cc:
                continue
            type_code(g, "digits"); send(); rounds += 1
            check(wait(lambda: st()["rows"][1] >= rounds or st().get("over"), 12), "the computer answers guess %d" % rounds)
        E = page.evaluate("() => Bc.party.state().E")
        cg = [r["g"] for r in E["sides"][1]["rows"] if not r.get("skip")]
        ok_ai = all(page.evaluate("(g) => Bulls.valid(Bc.party.state().E.spec, g).ok", g) for g in cg) and len(set(cg)) == len(cg)
        check(ok_ai and cg, "the computer's guesses are valid and never repeated", cg)
        check(page.evaluate("() => TV.current().root.querySelectorAll('.bc-safe').length") == 2 and page.evaluate("() => TV.current().root.querySelectorAll('.bc-led.is-bull, .bc-led.is-cow').length") > 0, "two safes, rows with lit lamps")
        layout("u15-duel")
        before = st()
        page.reload()
        wait(lambda: page.evaluate("() => TV.current() && TV.current().name") == "home")
        check(re.search(T("Продолжить", "Continue"), page.evaluate("() => TV.current().root.querySelector('[data-id=play] .tv-tile-sub').textContent")), "after a TV restart the Play tile offers to continue")
        page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "game") and st()["rows"] == before["rows"] and st()["codes"] == before["codes"], "the game goes on where it was")
        if not st().get("over"):
            wait(lambda: page.evaluate("() => Bc.party.canGuess(0)") or st().get("over"), 12)
        if not st().get("over"):
            type_code(cc, "digits"); send()
            check(wait(lambda: st().get("over") or page.evaluate("() => Bc.party.state().E.sides[0].cr > 0"), 5), "the remote cracks the computer's code")
            if not st().get("over"):
                check(re.search(T("Последний ход", "The last turn"), page.evaluate("() => TV.current().root.querySelector('.bc-status-text').textContent")), "the fair rule: the computer gets its last turn")
        check(wait(lambda: screen(page) == "final", 16), "the final screen")
        fin = page.evaluate("() => Array.from(TV.current().root.querySelectorAll('.bc-safe .bc-tumblers')).map(t => Array.from(t.querySelectorAll('.bc-sym')).map(s => s.textContent).join(''))")
        check(sorted(fin) == sorted([mine, cc]), "every code is opened at the end, with every row of guesses", (fin, mine, cc))
        layout("u16-final")
        explore(page, "final")
        g = page.evaluate("() => Bc.party.state()")
        check(sum(g["score"].values()) + g["draws"] == 1 and g["hist"], "the evening's score counts the game", (g["score"], g["draws"]))
        goto_id(page, "again"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "game") and page.evaluate("() => Bc.party.state().E.first") == 1, "«Rematch»: the computer guesses first")
        page.evaluate("() => Bc.party.backToLobby()")

        # ------------------------------------------------------------ words on the remote (practice)
        page.evaluate("() => { TV.home(); Bc.cfg.kind = 'words'; Bc.cfg.dict = LANG; Bc.cfg.len.words = 5; Bc.saveCfg(); }")
        page.evaluate("() => Bc.party.quick('solo')")
        check(wait(lambda: screen(page) == "game" and st().get("mode") == "solo"), "practice with words")
        check(page.evaluate("() => TV.current().root.querySelectorAll('.bc-kb .bc-key').length") == (32 if LANG == "ru" else 26) + 2, "the letter keyboard (and ⌫, Send)")
        type_code("абвгд" if LANG == "ru" else "xqzvw")
        send()
        check(re.search(T("нет в словаре", "isn.t in the word list"), page.evaluate(KEY)) and st()["rows"] == [0], "a word not in the list: refused with the reason", page.evaluate(KEY))
        for _ in range(5):
            goto_id(page, "key-del"); page.keyboard.press("Enter")
        w = page.evaluate("() => Bulls.randomCode(Bc.party.state().E.spec)")
        type_code(w); send()
        check(wait(lambda: st()["rows"] == [1]), "a word of the list is a guess (%s)" % w)
        layout("u17-words")
        page.evaluate("() => { Bc.party.backToLobby(); TV.home(); }")
        # ------------------------------------------------------------ colour pegs
        page.evaluate("() => { Bc.cfg.kind = 'colors'; Bc.saveCfg(); }")
        page.evaluate("() => Bc.party.quick('solo')")
        check(wait(lambda: screen(page) == "game" and page.evaluate("() => Bc.party.state().E.spec.kind") == "colors"), "practice with colour pegs")
        check(page.evaluate("() => TV.current().root.querySelectorAll('.bc-kb .bc-sym.is-peg').length") == 6 and page.evaluate("() => new Set(Array.from(TV.current().root.querySelectorAll('.bc-kb .bc-peg-m')).map(x => x.textContent)).size") == 6,
              "six pegs, each with its own shape")
        for dgt in "1123":
            page.keyboard.press("Digit" + dgt); page.wait_for_timeout(40)
        check(page.evaluate("() => Array.from(TV.current().root.querySelectorAll('.bc-pick-slots .bc-sym.is-peg')).length") == 4, "the number keys 1–6 pick colours (repeats allowed)")
        send()
        check(wait(lambda: st()["rows"] == [1]), "a guess of pegs")
        layout("u18-colors")
        page.evaluate("() => { Bc.party.backToLobby(); TV.home(); Bc.cfg.kind = 'digits'; Bc.saveCfg(); }")
        # ------------------------------------------------------------ two players on one remote, a timer
        page.evaluate("() => { Bc.cfg.mode = 'duel'; Bc.cfg.np = 2; Bc.cfg.timer = 30; Bc.cfg.seats = ['remote', 'remote', 'phone', 'phone']; Bc.saveCfg(); TV.go('lobby'); }")
        wait(lambda: screen(page) == "lobby"); page.wait_for_timeout(400)
        page.evaluate("() => { Bc.cfg.seats = ['remote', 'remote', 'phone', 'phone']; Bc.saveCfg(); Bc.party.changed(); }")
        goto_id(page, "start"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "game" and st().get("ephase") == "set"), "two players on the remote")
        t1 = page.evaluate("() => TV.current().root.querySelector('.bc-pick-title').textContent")
        type_code("1234", "digits"); send()
        t2 = page.evaluate("() => TV.current().root.querySelector('.bc-pick-title').textContent")
        check(t1 != t2 and re.search(T("отвернитесь", "look away"), t2) and slots() == "", "one sets, then the other (the keypad empty again)", (t1, t2))
        type_code("5678", "digits"); send()
        check(wait(lambda: st().get("ephase") == "play" and st()["codes"] == ["1234", "5678"]), "both codes set")
        wait(lambda: st().get("k") == "turn", 4)
        check(page.evaluate("() => !TV.current().root.querySelector('.bc-timer').hidden"), "the timer runs (30 s)")
        page.evaluate("() => { const G = Bc.party.state(); G.endsAt = Date.now() + 300; }")
        check(wait(lambda: st()["rows"] == [1, 0], 3) and page.evaluate("() => !!Bc.party.state().E.sides[0].rows[0].skip"), "time is up: the turn is skipped, the other player's turn")
        layout("u19-hotseat")
        page.evaluate("() => { Bc.party.backToLobby(); TV.home(); }")
        # ------------------------------------------------------------ four players: the boards in a grid
        page.evaluate("() => { Bc.cfg.np = 4; Bc.cfg.timer = 0; Bc.cfg.seats = ['remote', 'easy', 'medium', 'hard']; Bc.saveCfg(); TV.go('lobby'); }")
        wait(lambda: screen(page) == "lobby"); page.wait_for_timeout(300)
        page.evaluate("() => { Bc.cfg.seats = ['remote', 'easy', 'medium', 'hard']; Bc.saveCfg(); Bc.party.changed(); }")
        goto_id(page, "start"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "game" and st().get("ephase") == "set"), "four players (one on the remote, three computers)")
        type_code("9876", "digits"); send()
        for k in range(3):
            wait(lambda: page.evaluate("() => Bc.party.canGuess(0)") or st().get("over"), 15)
            if st().get("over"):
                break
            type_code(["0123", "4567", "8901"][k], "digits"); send()
        wait(lambda: sum(st()["rows"]) >= 10 or st().get("over"), 20)
        check(page.evaluate("() => TV.current().root.querySelectorAll('.bc-col--boards.is-grid .bc-safe').length") == 4 and sum(st()["rows"]) >= 8, "four safes in a grid, the computers guess in turn", st()["rows"])
        layout("u20-four")
        page.evaluate("() => { Bc.party.backToLobby(); Bc.cfg.np = 2; Bc.cfg.seats = ['remote', 'medium', 'phone', 'phone']; Bc.saveCfg(); TV.home(); }")
        b.close()
    for name, text in errors:
        print("  console error [%s]: %s" % (name, text))
    check(not errors, "no console errors")
    sys.exit(summary())


if __name__ == "__main__":
    main()
