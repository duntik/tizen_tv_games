#!/usr/bin/env python3
"""«Крестики-нолики Ultimate» without a hub, keyboard only: the home screen, how to play (every section), settings (the
graphics level), the game rules (every row changes, explains itself and is remembered), the hub address keypad, the
language (remembered); then games with no hub at all: the lobby offers the remote and the computer, an ultimate game
on the remote against the computer (the cursor keeps to the allowed cells, OK places, the computer answers, undo at
once, the pause menu, a TV restart resumes), a classic 3 × 3 game to its end (the final screen, the winning line,
the evening's score, a rematch with the other side first); focus reachability everywhere, nothing outside the stage,
no text under 28px.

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
        check(wait(lambda: re.search(T("недоступен", "No hub"), hubchip(page)), 6), "the home screen says the hub is unavailable", hubchip(page))

        def layout(name):
            shot(page, name)
            o, t = overflow(page), small_text(page)
            check(not o and not t, "layout %s: nothing outside the stage, no text under 28px" % name, (o[:3], t[:3]))

        layout("u01-home")
        explore(page, "home")
        check(fid(page) == "play", "Play has the focus first")
        check(re.search(T("пульт", "remote"), page.evaluate("() => TV.current().root.querySelector('[data-id=play] .tv-tile-sub').textContent")), "without the hub the Play tile offers the remote and the computer")
        # how to play: every section
        goto_id(page, "howto"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "howto"), "How to play")
        n = page.evaluate("() => TV.current().root.querySelectorAll('.ut-howto-list .ut-opt').length")
        texts = []
        for i in range(n):
            texts.append(page.evaluate("() => TV.current().root.querySelector('.ut-howto-page').textContent"))
            if i == 1:
                check(page.evaluate("() => TV.current().root.querySelectorAll('.ut-howto-page .ut-exsmall.is-lit').length") == 1, "the section on where to play shows the rule on a small board")
                layout("u02-howto-send")
            page.keyboard.press("ArrowDown"); page.wait_for_timeout(60)
        check(n == 7 and len(set(texts)) == n and all(len(t) > 120 for t in texts), "how to play: 7 sections, each with its own text", n)
        allt = " ".join(texts)
        check(re.search(T("отправляет соперника", "sends the other player"), allt) and re.search(T("любое открытое поле", "any open board"), allt) and re.search(T("вничью", "draw"), allt) and re.search(T("Отменить", "Undo"), allt),
              "the rules cover the sent-to rule, the free move, draws and undo")
        explore(page, "howto")
        page.keyboard.press("Escape")
        check(wait(lambda: screen(page) == "home"), "Back returns home")
        # settings
        goto_id(page, "settings"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "settings"), "Settings")
        layout("u03-settings")
        explore(page, "settings")
        gfx_checks(page, "ultimate", lambda: screen(page) == "settings")
        goto_id(page, "sound")
        before = page.evaluate("() => TV.sound()")
        page.keyboard.press("Enter"); page.wait_for_timeout(100)
        check(page.evaluate("() => TV.sound()") != before, "Sound switches")
        page.keyboard.press("Enter")
        goto_id(page, "addr"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "hubaddr"), "hub address keypad")
        cur_val = page.evaluate("() => TV.current().root.querySelector('.ut-addr-display').textContent")
        for _ in range(len(cur_val) + 2):
            goto_id(page, "k⌫"); page.keyboard.press("Enter")
        for ch in "10.0.0.5:8787":
            if ch.isdigit():
                page.keyboard.press(ch)
            else:
                goto_id(page, "k" + ch); page.keyboard.press("Enter")
        check(page.evaluate("() => TV.current().root.querySelector('.ut-addr-display').textContent") == "10.0.0.5:8787", "digits from the remote and the keypad")
        layout("u04-hubaddr")
        goto_id(page, "def"); page.keyboard.press("Enter")
        goto_id(page, "save"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "settings"), "Save returns to settings")
        check(page.evaluate("() => localStorage.getItem('tv.ultimate.hub') === JSON.stringify('http://' + Ut.defaultHub())"), "«Default» and «Save»: the build's default hub address is stored")
        # game rules: every row changes and is remembered
        goto_id(page, "game"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "options"), "Game rules from the settings")
        layout("u05-options")
        before = page.evaluate("() => JSON.stringify(Ut.cfg)")
        ids = page.evaluate("() => Array.from(TV.current().root.querySelectorAll('.ut-opt')).map(e => e.getAttribute('data-id'))")
        check(ids == ["mode", "hints", "open", "timer"], "4 rows: the game, the hint, won boards playable, the timer", ids)
        cfg0 = page.evaluate("() => Ut.cfg")
        check(cfg0["mode"] == "ultimate" and cfg0["hints"] is True and cfg0["open"] is False and cfg0["timer"] == 0, "defaults: ultimate, the hint on, won boards closed, no timer", cfg0)
        changed = []
        for i in ids:
            goto_id(page, i)
            a = page.evaluate("(i) => TV.current().root.querySelector('[data-id=' + i + '] .tv-btn-note').textContent", i)
            page.keyboard.press("Enter"); page.wait_for_timeout(80)
            bn = page.evaluate("(i) => TV.current().root.querySelector('[data-id=' + i + '] .tv-btn-note').textContent", i)
            side = page.evaluate("() => TV.current().root.querySelector('.ut-settings-side .ut-side-text').textContent")
            if a != bn and len(side) > 40:
                changed.append(i)
            if i == "mode":
                names = [bn]
                for _ in range(4):
                    page.keyboard.press("Enter"); page.wait_for_timeout(60)
                    names.append(page.evaluate("() => TV.current().root.querySelector('[data-id=mode] .tv-btn-note').textContent"))
                check(names == T(["Классика 3×3", "Бесконечные 3×3", "Ultimate бесконечные", "Ultimate 9×9", "Классика 3×3"], ["Classic 3×3", "Infinite 3×3", "Ultimate infinite", "Ultimate 9×9", "Classic 3×3"]), "the game: classic, infinite 3×3, ultimate infinite, ultimate", names)
        check(len(changed) == len(ids), "OK changes every row, and each has an explanation", sorted(set(ids) - set(changed)))
        cfg = page.evaluate("() => Ut.cfg")
        check(cfg["mode"] == "classic" and cfg["hints"] is False and cfg["open"] is True and cfg["timer"] == 15, "the values change: classic, no hint, won boards playable, 15 s", cfg)
        check(re.search(T("не действует", "not used"), page.evaluate("() => TV.current().root.querySelector('[data-id=open] .tv-btn-note').textContent")), "the option for won boards says it is not used in classic")
        for _ in range(3):
            goto_id(page, "timer"); page.keyboard.press("Enter")
        check(page.evaluate("() => Ut.cfg.timer") == 0, "the timer cycles 15 -> 30 -> 60 -> off")
        for i in ("mode", "mode", "mode", "hints", "open"):
            goto_id(page, i); page.keyboard.press("Enter")
        stored = page.evaluate("() => JSON.parse(localStorage.getItem('tv.ultimate.cfg'))")
        check(stored and stored["mode"] == "ultimate" and stored["hints"] is True and stored["open"] is False, "the game rules are stored", stored)
        explore(page, "options")
        for _ in range(4):
            if screen(page) == "home":
                break
            page.keyboard.press("Escape"); page.wait_for_timeout(350)
        check(screen(page) == "home", "Back, Back: home again")

        # ------------------------------------------------------------ no hub: remote against the computer
        ok = goto_id(page, "play")
        page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "lobby"), "Play without the hub opens the lobby", (ok, screen(page), fid(page)))
        page.wait_for_timeout(500)
        seats = page.evaluate("() => [Ut.cfg.X, Ut.cfg.O]")
        check(seats == ["remote", "medium"], "no hub: X on the remote, O the computer (medium)", seats)
        check(page.evaluate("() => !TV.current().root.querySelector('.ut-nohub').hidden && TV.current().root.querySelector('.ut-qr').hidden"), "the lobby explains that phones need the hub, no QR")
        layout("u06-lobby-nohub")
        explore(page, "lobby (no hub)")
        # OK on the O side cycles it: medium -> hard -> (no phone without the hub) remote -> easy -> medium -> hard
        goto_id(page, "seat-O")
        kinds = []
        for _ in range(5):
            page.keyboard.press("Enter"); page.wait_for_timeout(80)
            kinds.append(page.evaluate("() => Ut.cfg.O"))
        check(kinds == ["hard", "remote", "easy", "medium", "hard"], "OK on a side cycles it (phone skipped without the hub)", kinds)
        page.evaluate("() => { Ut.AI_BUDGET = 150; }")
        goto_id(page, "start"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "game"), "Start -> the game")
        st = lambda: page.evaluate("() => { const G = Ut.party.state(); return G && G.E ? {turn: G.E.turn, n: G.E.moves.length, k: G.step && G.step.k, next: G.E.next, winner: G.E.winner, phase: G.phase} : null; }")
        check(page.evaluate("() => document.querySelector('.ut-banner').classList.contains('is-on')"), "the start banner names who moves first")
        check(wait(lambda: st()["k"] == "turn", 4), "then the first turn")
        page.wait_for_timeout(250)
        check(fid(page) == "board" and page.evaluate("() => !!document.querySelector('.ut-cursor.is-on')"), "the remote's turn: the focus is on the board, the cursor shows")
        layout("u07-game-remote")
        # arrows move the cursor to allowed cells only; OK places; the computer answers
        moves, cur_ok = 0, []
        for k in range(7):
            s = st()
            if s["winner"]:
                break
            if not wait(lambda: st()["turn"] == "X" and st()["k"] == "turn", 8):
                break
            before_n = st()["n"]
            for key in (["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"][k % 4],) * (1 + k % 3):
                page.keyboard.press(key); page.wait_for_timeout(50)
            if fid(page) != "board":
                page.keyboard.press("ArrowLeft")          # off the edge to the buttons: Left comes back to the board
            curpos = page.evaluate("() => TV.current().root.querySelector('.ut-c.is-cur') ? +TV.current().root.querySelector('.ut-c.is-cur').getAttribute('data-i') : -1")
            legal = page.evaluate("() => Ttt.legal(Ut.party.state().E).map(g => Ttt.rc(g))")
            if curpos not in legal:
                check(False, "the cursor is always on an allowed cell", (curpos, legal[:5]))
            else:
                cur_ok.append(curpos)
            page.keyboard.press("Enter")
            if wait(lambda: st()["n"] == before_n + 1, 3):
                moves += 1
            if k == 1:
                check(wait(lambda: page.evaluate("() => !!Ut.party.thinking()") or st()["turn"] == "X", 3), "the computer thinks after the remote's move")
                check(wait(lambda: page.evaluate("() => document.querySelector('.ut-plate.is-think') !== null") or st()["turn"] == "X", 3), "the computer's plate says it is thinking")
            wait(lambda: st()["turn"] == "X" or st()["winner"], 8)
        check(moves >= 6, "the remote places marks with arrows and OK, the computer answers each move (%d moves)" % moves)
        check(len(cur_ok) >= 6, "the cursor is always on an allowed cell")
        e = page.evaluate("() => Ut.party.state().E")
        check(e["moves"] == page.evaluate("() => Ttt.replay('ultimate', {}, 'X', Ut.party.state().E.moves).moves"), "every move made was legal (the game replays)")
        check(page.evaluate("() => TV.current().root.querySelectorAll('.ut-c > i[class*=ut-a]').length") == len(e["moves"]) and page.evaluate("() => !!document.querySelector('.ut-ring.is-on')"),
              "the board shows every mark and rings the last move")
        check(page.evaluate("() => TV.current().root.querySelectorAll('.ut-sb.is-allowed').length") >= 1, "the allowed board is lit")
        layout("u08-game-later")
        # undo against the computer: at once, back to the remote's move
        n0 = st()["n"]
        for _ in range(10):
            if fid(page) != "board":
                break
            page.keyboard.press("ArrowRight"); page.wait_for_timeout(40)
        check(fid(page) != "board" and goto_id(page, "undo"), "off the right edge of the board: the buttons, «Undo move» among them", fid(page))
        page.keyboard.press("Enter")
        check(wait(lambda: st()["n"] == n0 - 2 and st()["turn"] == "X", 3), "undo against the computer: the last two moves are taken back at once", (n0, st()))
        check(wait(lambda: fid(page) == "board", 3), "... and the focus is back on the board")
        # the pause menu, then a TV restart resumes the game
        page.keyboard.press("Escape")
        check(wait(lambda: page.evaluate("() => TV.dialogOpen()")) and page.evaluate("() => Ut.party.state().paused"), "Back: the pause menu, paused")
        page.keyboard.press("Escape")
        check(wait(lambda: not page.evaluate("() => Ut.party.state().paused")), "Back again: the game goes on")
        saved = st()
        page.goto(url)
        wait(lambda: page.evaluate("() => TV.current() && TV.current().name") == "home")
        page.wait_for_timeout(600)
        check(re.search(T("Продолжить", "Continue"), page.evaluate("() => TV.current().root.querySelector('[data-id=play] .tv-tile-sub').textContent")), "after a restart the home screen offers to continue")
        page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "game", 5) and st()["n"] == saved["n"], "the game resumes with the same moves", (st(), saved))
        page.evaluate("() => Ut.party.backToLobby()")
        page.keyboard.press("Escape"); page.wait_for_timeout(200)

        # ------------------------------------------------------------ classic 3 × 3, remote against the hard computer
        page.evaluate("() => { TV.home(); Ut.cfg.mode = 'classic'; Ut.cfg.O = 'hard'; Ut.saveCfg(); TV.go('lobby'); }")
        check(wait(lambda: screen(page) == "lobby"), "the lobby again")
        page.wait_for_timeout(300)
        goto_id(page, "start"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "game") and page.evaluate("() => Ut.party.state().E.mode") == "classic", "a classic 3 × 3 game")
        page.wait_for_timeout(1700)
        check(page.evaluate("() => TV.current().root.querySelectorAll('.ut-board.is-classic .ut-c').length") == 9, "classic: one board of 9 cells")
        layout("u09-classic")
        for k in range(6):
            if not wait(lambda: (st()["turn"] == "X" and st()["k"] == "turn") or st()["phase"] != "game" or st()["winner"], 8):
                break
            if st()["winner"] or st()["phase"] != "game":
                break
            # the LG Magic Remote's pointer: a click on a cell places there (here always the first free cell, which
            # loses to the hard computer)
            first = page.evaluate("() => Ttt.legal(Ut.party.state().E)[0]")
            page.click("#view-dummy, .ut-board.is-classic .ut-c[data-i='%d']" % first); page.wait_for_timeout(200)
        check(wait(lambda: st()["winner"] == "O", 10), "classic: the pointer places marks; the hard computer wins", st())
        check(wait(lambda: page.evaluate("() => !!document.querySelector('.ut-wline.is-on')"), 2), "the winning line is drawn")
        shot(page, "u10-classic-line", 1000)
        check(wait(lambda: screen(page) == "final", 6), "the final screen")
        layout("u11-final")
        explore(page, "final")
        g = page.evaluate("() => Ut.party.state()")
        check(sum(g["score"].values()) + g["draws"] == 1, "the evening's score counts the game", (g["score"], g["draws"]))
        goto_id(page, "again"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "game") and page.evaluate("() => Ut.party.state().E.first") == "O", "«Rematch»: the other side (the computer) moves first")
        check(wait(lambda: st()["n"] == 1, 6), "... and the computer opens")
        page.evaluate("() => Ut.party.backToLobby()")
        st2 = page.evaluate("() => TV.store.get('stats', {})")
        check(st2.get("games") == 1 and st2.get("moves", 0) >= 5, "the statistics count games and moves", st2)
        # ------------------------------------------------------------ infinite 3 × 3, the pointer against the computer
        page.evaluate("() => { TV.home(); Ut.cfg.mode = 'infinite'; Ut.cfg.X = 'remote'; Ut.cfg.O = 'medium'; Ut.saveCfg(); Ut.AI_BUDGET = 150; TV.go('lobby'); }")
        check(wait(lambda: screen(page) == "lobby"), "the lobby: infinite 3 × 3, the remote against the medium computer")
        page.wait_for_timeout(300)
        goto_id(page, "start"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "game") and page.evaluate("() => { const E = Ut.party.state().E; return E.inf && E.mode === 'classic'; }"), "an infinite 3 × 3 game")
        page.wait_for_timeout(1700)
        most, faded, gone_seen = 0, False, False
        for k in range(40):
            if not wait(lambda: (st()["turn"] == "X" and st()["k"] == "turn") or st()["winner"] or st()["phase"] != "game", 10):
                break
            if st()["winner"] or st()["phase"] != "game":
                break
            cells = page.evaluate("() => Ut.party.state().E.cells")
            most = max(most, cells.count("X"), cells.count("O"))
            vn = page.evaluate("() => Ttt.vanishNext(Ut.party.state().E)")
            if vn and not faded:
                faded = True
                check(page.evaluate("(g) => TV.current().root.querySelector('.ut-c[data-i=\"' + g + '\"]').classList.contains('is-fade')", vn[0]) and
                      page.evaluate("() => TV.current().root.querySelectorAll('.ut-c.is-fade').length") == 1, "X has 3 marks: its oldest is faded and framed before the move")
                check(re.search(T("исчезнет", "vanishes"), page.evaluate("() => TV.current().root.querySelector('.ut-status-text').textContent")), "the TV says the blinking mark vanishes with this move")
                layout("u12-infinite-before")
            first = page.evaluate("(k) => Ttt.pick(Ut.party.state().E, 'hard', {seed: 'ui' + k, iters: 600})", k)   # a strong player on the pointer
            page.click(".ut-board.is-classic .ut-c[data-i='" + str(first) + "']"); page.wait_for_timeout(150)
            if vn and not gone_seen:
                gone_seen = True
                check(page.evaluate("(g) => Ut.party.state().E.cells.charAt(g)", vn[0]) == "." and page.evaluate("(g) => TV.current().root.querySelector('.ut-c[data-i=\"' + g + '\"] > i').classList.contains('is-gone')", vn[0]),
                      "the 4th mark: the oldest is taken off, and fades out on the TV")
                shot(page, "u12-infinite-vanish", 150)
        check(faded and gone_seen and most <= 3, "never more than 3 marks of a side on the board (at most " + str(most) + ")")
        check(wait(lambda: st()["winner"] is not None, 12), "the infinite game ends", st())
        end = page.evaluate("() => Ut.party.state().E.end || ''")
        check(wait(lambda: screen(page) == "final", 6), "the final screen (" + str(st()["winner"]) + (" · " + end if end else "") + ")")
        if end:
            why = page.evaluate("() => Ut.party.endWhy()")
            check(len(why) > 5 and why in page.evaluate("() => TV.current().root.textContent"), "the final screen says why it ended", why)
        layout("u13-infinite-final")
        # ultimate infinite, two people on the remote: a set game up to a position where marks vanish in two boards
        page.evaluate("() => { Ut.party.backToLobby(); TV.home(); Ut.cfg.mode = 'uinfinite'; Ut.cfg.X = 'remote'; Ut.cfg.O = 'remote'; Ut.saveCfg(); TV.go('lobby'); }")
        page.wait_for_timeout(400)
        goto_id(page, "start"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "game") and page.evaluate("() => { const E = Ut.party.state().E; return E.inf && E.mode === 'ultimate'; }"), "an ultimate infinite game on one remote")
        page.wait_for_timeout(1700)
        moves = [49,42,56,25,65,21,31,40,38,20,22,36,3,27,6,58,44,73,9,5,53,72,0,74,24,57,30,28,10,11,19,13,41,47,23,45,32,46,16,67,70,71,15,62,17]
        ok = page.evaluate("(m) => m.every(g => Ut.party.remoteMove(g))", moves)
        page.wait_for_timeout(500)
        e = page.evaluate("() => Ut.party.state().E")
        per = max(max(len(q) for q in e["q"][m]) for m in ("X", "O"))
        check(ok and not e["winner"] and per <= 3, str(len(moves)) + " moves played; at most 3 marks of a side in any small board")
        vn = page.evaluate("() => Ttt.vanishNext(Ut.party.state().E)")
        check(len(vn) == 2 and page.evaluate("() => TV.current().root.querySelectorAll('.ut-c.is-fade').length") == 2, "a free move: the mark that would vanish is framed in each board where the mover has 3", vn)
        layout("u14-uinfinite")
        page.evaluate("() => Ut.party.backToLobby()")
        # language: switch and remember
        page.evaluate("() => TV.home()")
        page.wait_for_timeout(300)
        goto_id(page, "tv-lang"); page.keyboard.press("Enter")
        page.wait_for_timeout(1200)
        wait(lambda: page.evaluate("() => TV.current() && TV.current().name") == "home")
        other = "ru" if LANG == "en" else "en"
        check(page.evaluate("() => TV.lang") == other, "the language button switches to " + other)
        page.goto(("file://%s?hub=http://127.0.0.1:9") % SRC)
        wait(lambda: page.evaluate("() => TV.current() && TV.current().name") == "home")
        check(page.evaluate("() => TV.lang") == other, "the language choice is remembered")
        check(page.evaluate("() => Ut.cfg.mode") == "uinfinite", "the game rules survive a restart")
        bad = page.evaluate("""() => new Promise(done => {
          const list = [['logo', UtArt.logo()], ['grid', UtArt.grid(9)], ['grid3', UtArt.grid(3)], ['small', UtArt.small()], ['ring', UtArt.ring()], ['bigX', UtArt.bigX()], ['bigO', UtArt.bigO()]];
          for (let k = 0; k < 3; k++) { list.push(['x' + k, UtArt.x(k)]); list.push(['o' + k, UtArt.o(k)]); }
          const bad = [], P = new DOMParser(); let left = list.length;
          list.forEach(([n, svg]) => {
            if (P.parseFromString(svg, 'image/svg+xml').querySelector('parsererror')) bad.push(n + ' (xml)');
            const im = new Image(); im.onload = () => { if (!im.naturalWidth) bad.push(n + ' (empty)'); if (!--left) done(bad); };
            im.onerror = () => { bad.push(n + ' (no image)'); if (!--left) done(bad); }; im.src = UtArt.uri(svg);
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
