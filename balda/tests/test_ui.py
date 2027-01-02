#!/usr/bin/env python3
"""«Балда» / Balda without a hub, keyboard only: the home screen, how to play (every section, the example board),
settings (the graphics level, the accepted words), the game rules (every row changes, explains itself and is
remembered), the hub address keypad; then games with no hub at all: the lobby turns phone seats into the remote and
the computer, a game on the remote against the computer — arrows to a square, OK, the letter picker, the word marked
with arrows and OK (OK on the last letter takes it back), refused words with the reason (not next to the last letter,
the new letter missed, not in the dictionary → the «ask» dialog), a word played (points, the word list, the line on
the board), the computer answers, a hint, undo at once, a pass, the pause menu, a TV restart resumes; the Magic Remote
pointer clicks squares; a game to its end (the final screen, the evening's score, a rematch with the next player first);
focus reachability everywhere, nothing outside the stage, no text under 28px.

    python3 tests/test_ui.py          (TEST_LANG=ru for Russian)
"""
import os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

ST = "() => { const G = Bd.party.state(); if (!G || !G.E) return {}; const E = G.E; return { k: G.step && G.step.k, turn: E.turn, n: E.moves.length, over: E.over, phase: G.phase, scores: E.scores, cells: E.cells }; }"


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

        check(wait(lambda: page.evaluate("() => Bd.ready(Bd.cfg.dict)"), 10), "the dictionary of the game's language is built at start-up (in slices)")
        layout("u01-home")
        explore(page, "home")
        check(fid(page) == "play", "Play has the focus first")
        check(page.evaluate("() => TV.current().root.querySelector('.bd-wordmark').textContent") == T("БАЛДА", "BALDA"), "the wordmark is five wooden tiles")
        # how to play
        goto_id(page, "howto"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "howto"), "How to play")
        n = page.evaluate("() => TV.current().root.querySelectorAll('.bd-howto-list .bd-opt').length")
        texts = []
        for i in range(n):
            texts.append(page.evaluate("() => TV.current().root.querySelector('.bd-howto-page').textContent"))
            if i == 0:
                ex = page.evaluate("() => Array.from(TV.current().root.querySelectorAll('.bd-exboard .bd-excell.is-path')).sort((a, b) => +a.querySelector('.bd-exn').textContent - +b.querySelector('.bd-exn').textContent).map(c => c.querySelector('.bd-tile').textContent).join('')")
                check(ex == T("СЛОН", "LOT"), "the first section shows a move on a small board (%s)" % ex, ex)
                layout("u02-howto")
            page.keyboard.press("ArrowDown"); page.wait_for_timeout(60)
        check(n == 6 and len(set(texts)) == n and all(len(t) > 120 for t in texts), "how to play: 6 sections, each with its own text", n)
        allt = " ".join(texts)
        check(re.search(T("именительном", "singular"), allt) and re.search(T("Засчитать", "count"), allt) and re.search(T("пропустили", "passed twice"), allt) and re.search(T("по диагонали", "diagonally"), allt),
              "the rules cover the words, the vote, the end and the path")
        explore(page, "howto")
        page.keyboard.press("Escape")
        check(wait(lambda: screen(page) == "home"), "Back returns home")
        # settings
        goto_id(page, "settings"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "settings"), "Settings")
        layout("u03-settings")
        explore(page, "settings")
        gfx_checks(page, "balda", lambda: screen(page) == "settings")
        goto_id(page, "sound")
        before = page.evaluate("() => TV.sound()")
        page.keyboard.press("Enter"); page.wait_for_timeout(100)
        check(page.evaluate("() => TV.sound()") != before, "Sound switches")
        page.keyboard.press("Enter")
        goto_id(page, "custom"); page.keyboard.press("Enter")
        check(wait(lambda: page.evaluate("() => TV.dialogOpen()")), "«Accepted words» opens a dialog (none yet)")
        page.keyboard.press("Enter"); page.wait_for_timeout(150)
        goto_id(page, "addr"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "hubaddr"), "hub address keypad")
        cur_val = page.evaluate("() => TV.current().root.querySelector('.bd-addr-display').textContent")
        for _ in range(len(cur_val) + 2):
            goto_id(page, "k⌫"); page.keyboard.press("Enter")
        for ch in "10.0.0.5:8787":
            if ch.isdigit():
                page.keyboard.press(ch)
            else:
                goto_id(page, "k" + ch); page.keyboard.press("Enter")
        check(page.evaluate("() => TV.current().root.querySelector('.bd-addr-display').textContent") == "10.0.0.5:8787", "digits from the remote and the keypad")
        layout("u04-hubaddr")
        goto_id(page, "def"); page.keyboard.press("Enter")
        goto_id(page, "save"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "settings"), "Save returns to settings")
        # game rules
        goto_id(page, "game"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "options"), "Game rules from the settings")
        layout("u05-options")
        ids = page.evaluate("() => Array.from(TV.current().root.querySelectorAll('.bd-opt')).map(e => e.getAttribute('data-id'))")
        check(ids == ["size", "dict", "np", "timer", "check", "hints", "undo"], "7 rows: board, dictionary, players, timer, unknown words, hint, undo", ids)
        cfg0 = page.evaluate("() => Bd.cfg")
        check(cfg0["size"] == 5 and cfg0["dict"] == LANG and cfg0["np"] == 2 and cfg0["timer"] == 0 and cfg0["check"] == "vote" and cfg0["hints"] and cfg0["undo"],
              "defaults: 5 × 5, the menu's language, two players, no timer, the vote, hints and undo on", cfg0)
        changed = []
        for i in ids:
            goto_id(page, i)
            a = page.evaluate("(i) => TV.current().root.querySelector('[data-id=' + i + '] .tv-btn-note').textContent", i)
            page.keyboard.press("Enter"); page.wait_for_timeout(80)
            bn = page.evaluate("(i) => TV.current().root.querySelector('[data-id=' + i + '] .tv-btn-note').textContent", i)
            side = page.evaluate("() => TV.current().root.querySelector('.bd-settings-side .bd-side-text').textContent")
            if a != bn and len(side) > 40:
                changed.append(i)
        check(len(changed) == len(ids), "OK changes every row, and each has an explanation", sorted(set(ids) - set(changed)))
        cfg = page.evaluate("() => Bd.cfg")
        check(cfg["size"] == 6 and cfg["dict"] != LANG and cfg["np"] == 3 and cfg["timer"] == 60 and cfg["check"] == "dict" and not cfg["hints"] and not cfg["undo"], "the values change", cfg)
        for i in ("size", "size", "dict", "np", "np", "timer", "timer", "timer", "check", "hints", "undo"):
            goto_id(page, i); page.keyboard.press("Enter"); page.wait_for_timeout(40)
        stored = page.evaluate("() => JSON.parse(localStorage.getItem('tv.balda.cfg'))")
        check(stored and stored["size"] == 5 and stored["dict"] == LANG and stored["np"] == 2 and stored["timer"] == 0 and stored["check"] == "vote" and stored["hints"] and stored["undo"], "cycled back and stored", stored)
        explore(page, "options")
        for _ in range(4):
            if screen(page) == "home":
                break
            page.keyboard.press("Escape"); page.wait_for_timeout(350)
        check(screen(page) == "home", "Back, Back: home again")

        # ------------------------------------------------------------ no hub: remote against the computer
        goto_id(page, "play"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "lobby"), "Play without the hub opens the lobby")
        page.wait_for_timeout(500)
        seats = page.evaluate("() => Bd.cfg.seats.slice(0, 2)")
        check(seats == ["remote", "medium"], "no hub: player 1 on the remote, player 2 the computer (medium)", seats)
        check(page.evaluate("() => !TV.current().root.querySelector('.bd-nohub').hidden && TV.current().root.querySelector('.bd-qr').hidden"), "the lobby explains that phones need the hub, no QR")
        layout("u06-lobby-nohub")
        explore(page, "lobby (no hub)")
        goto_id(page, "seat-1")
        kinds = []
        for _ in range(5):
            page.keyboard.press("Enter"); page.wait_for_timeout(80)
            kinds.append(page.evaluate("() => Bd.cfg.seats[1]"))
        check(kinds == ["hard", "remote", "easy", "medium", "hard"], "OK on a seat cycles it (no phone without the hub)", kinds)
        goto_id(page, "seat-1")
        page.keyboard.press("Enter"); page.keyboard.press("Enter"); page.wait_for_timeout(80)   # -> easy
        goto_id(page, "np"); page.keyboard.press("Enter"); page.wait_for_timeout(120)
        check(page.evaluate("() => Bd.cfg.np") == 3 and page.evaluate("() => TV.current().root.querySelectorAll('.bd-seat:not([hidden])').length") == 3, "«Players» adds a third seat")
        layout("u07-lobby-3")
        page.keyboard.press("Enter"); page.keyboard.press("Enter"); page.wait_for_timeout(120)
        check(page.evaluate("() => Bd.cfg.np") == 2, "… and back to two")
        page.evaluate("() => { Bd.cfg.seats[0] = 'remote'; Bd.cfg.seats[1] = 'easy'; Bd.cfg.dict = LANG; Bd.saveCfg(); Bd.party.changed(); }")
        goto_id(page, "start"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "game"), "Start: the game")
        check(page.evaluate("() => !!TV.current().root.querySelector('.bd-banner.is-on .bd-banner-word')"), "the banner shows the starting word as tiles")
        layout("u08-start")
        check(wait(lambda: st().get("k") == "turn", 4), "after the banner: player 1's turn")
        E0 = page.evaluate("() => Bd.party.state().E")
        n5 = E0["n"]
        check(len(E0["start"]) == 5 and E0["cells"][10:15] == E0["start"], "a 5-letter starting word in the middle row")
        check(fid(page) == "board", "the remote's turn: the focus is on the board")
        check(page.evaluate("() => TV.current().root.querySelectorAll('.bd-cell.is-ok').length") == 10, "the 10 squares a letter may go to are lit")
        # a move the test knows is good (from the engine), made with the remote only
        mv = page.evaluate("() => Balda.pick(Bd.party.state().E, 'hard', {seed: 'ui'})")

        def go_cell(c):
            for _ in range(20):
                cur_c = page.evaluate("() => { const b = TV.current().root.querySelector('.bd-cell.is-cur'); return b ? +b.getAttribute('data-i') : -1; }")
                if cur_c == c:
                    return True
                r0, c0, r1, c1 = cur_c // n5, cur_c % n5, c // n5, c % n5
                page.keyboard.press("ArrowDown" if r1 > r0 else "ArrowUp" if r1 < r0 else "ArrowRight" if c1 > c0 else "ArrowLeft")
                page.wait_for_timeout(40)
            return False
        def go_btn(i):
            for _ in range(10):
                if fid(page) != "board":
                    break
                page.keyboard.press("ArrowRight"); page.wait_for_timeout(30)
            return goto_id(page, i)
        # OK on a letter first: refused with a reason
        check(go_cell(12), "arrows move the cursor square by square")
        page.keyboard.press("Enter"); page.wait_for_timeout(150)
        check(not page.evaluate("() => TV.dialogOpen()") and re.search(T("Сначала", "First"), page.evaluate("() => (document.querySelector('.tv-toast') || {}).textContent || ''")), "OK on a letter before the new one: a toast says why")
        check(go_cell(mv["c"]), "the cursor reaches the square for the new letter")
        page.keyboard.press("Enter")
        check(wait(lambda: page.evaluate("() => TV.dialogOpen() && !!document.querySelector('.tv-dialog-layer .bd-kb')")), "OK on a free square: the letter picker")
        check(page.evaluate("() => document.querySelectorAll('.tv-dialog-layer .bd-key').length") == (32 if LANG == "ru" else 26), "the picker has the whole alphabet (%s)" % ("32, ё = е" if LANG == "ru" else "26"))
        layout("u09-picker")
        explore(page, "letter picker")
        goto_id(page, "key-" + mv["l"]); page.keyboard.press("Enter")
        check(wait(lambda: not page.evaluate("() => TV.dialogOpen()")) and page.evaluate("(c) => TV.current().root.querySelector('.bd-cell[data-i=\"' + c + '\"]').classList.contains('is-ghost')", mv["c"]), "the letter is put down (a ghost tile until the word is played)")
        # trace: a jump is refused, the last letter can be taken back
        path = mv["path"]
        go_cell(path[0]); page.keyboard.press("Enter"); page.wait_for_timeout(80)
        far = [i for i in range(n5 * n5) if E0["cells"][i] != "." and not (abs(i - path[0]) in (1, n5)) and i != path[0]]
        if far:
            go_cell(far[0]); page.keyboard.press("Enter"); page.wait_for_timeout(120)
            check(re.search(T("соседней", "neighbouring"), page.evaluate("() => (document.querySelector('.tv-toast') || {}).textContent || ''")), "a letter that isn't next to the last one is refused: the toast says why")
        go_cell(path[0]); page.keyboard.press("Enter"); page.wait_for_timeout(80)
        check(page.evaluate("() => TV.current().root.querySelectorAll('.bd-cell.is-path').length") == 0, "OK on the last letter takes it back")
        for c in path:
            go_cell(c); page.keyboard.press("Enter"); page.wait_for_timeout(60)
        word = page.evaluate("() => TV.current().root.querySelector('.bd-status-word').textContent")
        check(word.startswith(mv["w"].upper()), "the status shows the word as it is traced (%s)" % word, word)
        layout("u10-traced")
        go_btn("done"); page.keyboard.press("Enter")
        check(wait(lambda: st().get("n") == 1), "«Done»: the word is played")
        check(st()["scores"][0] == len(mv["w"]) and page.evaluate("() => TV.current().root.querySelector('.bd-plate .bd-wrow-w').textContent") == mv["w"].upper(), "points = the length, the word in player 1's list")
        check(page.evaluate("() => TV.current().root.querySelector('.bd-trace').classList.contains('is-on') && TV.current().root.querySelector('.bd-wordflash').classList.contains('is-on')"), "the traced word is drawn on the board and shown over it")
        layout("u11-played")
        check(wait(lambda: st().get("n") == 2, 12), "the computer answers")
        # the next remote turn: a word that isn't in the dictionary -> the «ask» dialog; a word that misses the new letter
        check(wait(lambda: fid(page) == "board", 4), "the focus comes back to the board")
        E1 = page.evaluate("() => Bd.party.state().E")
        bad = page.evaluate("""() => { const E = Bd.party.state().E, d = Balda.dict(E.lang), a = d.alpha;
          for (const c of Balda.placeable(E)) for (const nb of Balda.nbrs(E.n, c)) { if (E.cells[nb] === '.') continue;
        for (const nb2 of Balda.nbrs(E.n, nb)) { if (E.cells[nb2] === '.' || nb2 === c) continue;
          for (const l of (LANG === 'en' ? 'eaoi' : 'оеаи')) { const r = Balda.check(E, c, l, [nb2, nb, c]); if (r.why === 'unknown') return {c, l, path: [nb2, nb, c], w: r.word}; } }
            for (const l of a) { const w = E.cells[nb] + l; const r = Balda.check(E, c, l, [nb, c]); if (r.why === 'unknown') return {c, l, path: [nb, c], w: r.word}; } } return null; }""")
        if bad:
            go_cell(bad["c"]); page.keyboard.press("Enter"); wait(lambda: page.evaluate("() => TV.dialogOpen()"))
            goto_id(page, "key-" + bad["l"]); page.keyboard.press("Enter"); page.wait_for_timeout(100)
            go_cell(bad["path"][0]); page.keyboard.press("Enter"); page.wait_for_timeout(60)
            go_btn("done"); page.keyboard.press("Enter")   # the new letter missed
            page.wait_for_timeout(150)
            check(re.search(T("новую букву", "new letter"), page.evaluate("() => (document.querySelector('.tv-toast') || {}).textContent || ''")) and st()["n"] == 2, "a word that misses the new letter is refused, the reason in a toast")
            page.keyboard.press("ArrowLeft"); page.wait_for_timeout(60)
            for c in bad["path"][1:]:
                go_cell(c); page.keyboard.press("Enter"); page.wait_for_timeout(60)
            go_btn("done"); page.keyboard.press("Enter")
            check(wait(lambda: page.evaluate("() => TV.dialogOpen() && /" + T("нет в словаре", "isn.t in the dictionary") + "/.test(document.querySelector('.tv-dialog-title').textContent)")), "a word not in the dictionary: «ask the others?» (%s)" % bad["w"].upper())
            layout("u12-unknown")
            page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")   # «Another word»
            page.wait_for_timeout(200)
            check(not page.evaluate("() => TV.dialogOpen()") and st()["n"] == 2 and page.evaluate("() => TV.current().root.querySelector('[data-id=ask]') !== null"), "«Another word»: still the same turn, an «Ask» button stays")
            go_btn("ask"); page.keyboard.press("Enter")
            check(wait(lambda: page.evaluate("() => !!Bd.party.vote()")), "«Ask»: the vote starts (against the computer the TV's buttons decide)")
            layout("u13-vote")
            go_btn("vyes"); page.keyboard.press("Enter")
            check(wait(lambda: st().get("n") == 3) and page.evaluate("(w) => Bd.customList(LANG).indexOf(w) >= 0", bad["w"]), "«It counts»: the word is played and remembered as an accepted word")
            check(page.evaluate("() => TV.current().root.querySelector('.bd-wrow.is-custom') !== null"), "the accepted word is marked in the list")
            check(wait(lambda: st().get("n") == 4, 12), "the computer answers again")
        # hint, undo, pass
        wait(lambda: fid(page) == "board", 4)
        go_btn("hint"); page.keyboard.press("Enter")
        check(wait(lambda: page.evaluate("() => { const h = Bd.party.hintState(); return h && (h.mv || h.none); }"), 8), "«Hint» finds a word")
        h = page.evaluate("() => Bd.party.hintState().mv")
        if h:
            check(page.evaluate("() => TV.current().root.querySelectorAll('.bd-cell.is-hint').length") == len(h["path"]) and re.search(h["w"].upper(), page.evaluate("() => TV.current().root.querySelector('.bd-status-text').textContent")),
                  "the hint is shown dashed on the board and in words (%s)" % h["w"].upper())
            layout("u14-hint")
        nn = st()["n"]
        go_btn("undo"); page.keyboard.press("Enter")
        check(wait(lambda: st()["n"] == nn - 2 and st()["turn"] == 0), "«Undo move» against the computer: at once, my word and its answer go")
        go_btn("pass"); page.keyboard.press("Enter")
        check(wait(lambda: page.evaluate("() => TV.dialogOpen()")), "«Pass» asks first")
        page.keyboard.press("ArrowRight"); page.keyboard.press("Enter")
        check(wait(lambda: st()["n"] == nn - 1 and page.evaluate("() => Bd.party.state().E.moves.slice(-1)[0].pass === 'pass'")), "the move is passed")
        # the pause menu and a TV restart
        wait(lambda: st()["turn"] == 0 and st()["k"] == "turn", 12)
        page.keyboard.press("Escape")
        check(wait(lambda: page.evaluate("() => TV.dialogOpen() && Bd.party.state().paused")), "Back: the pause menu, the game paused")
        layout("u15-pause")
        page.keyboard.press("Enter")
        check(wait(lambda: not page.evaluate("() => Bd.party.state().paused")), "Continue")
        before = st()
        page.reload()
        wait(lambda: page.evaluate("() => TV.current() && TV.current().name") == "home")
        check(re.search(T("Продолжить", "Continue"), page.evaluate("() => TV.current().root.querySelector('[data-id=play] .tv-tile-sub').textContent")), "after a TV restart the Play tile offers to continue")
        page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "game") and st()["cells"] == before["cells"] and st()["scores"] == before["scores"], "the game goes on where it was")
        # the pointer: a click on a square
        wait(lambda: st()["turn"] == 0 and st()["k"] == "turn", 12)
        c = page.evaluate("() => Balda.placeable(Bd.party.state().E)[0]")
        bx = page.locator(".bd-board .bd-cell[data-i='%d']" % c).bounding_box()
        page.mouse.move(bx["x"] + bx["width"] / 2, bx["y"] + bx["height"] / 2); page.wait_for_timeout(80)
        page.mouse.click(bx["x"] + bx["width"] / 2, bx["y"] + bx["height"] / 2)      # as the pointer does: no scrolling
        check(wait(lambda: page.evaluate("() => TV.dialogOpen() && !!document.querySelector('.tv-dialog-layer .bd-kb')")), "the Magic Remote pointer: a click on a free square opens the picker")
        page.keyboard.press("Escape"); page.wait_for_timeout(150)
        # to the end: passes until the game is over
        for _ in range(12):
            if st().get("over") or screen(page) == "final":
                break
            if wait(lambda: st().get("turn") == 0 and st().get("k") == "turn" or st().get("over"), 12) and not st().get("over"):
                page.evaluate("() => Bd.party.remotePass()")
            page.wait_for_timeout(200)
        page.evaluate("() => { const G = Bd.party.state(); if (G && G.phase === 'game' && !G.E.over) { Balda.quit(G.E, 1); Bd.party.finish(); } }")
        check(wait(lambda: screen(page) == "final", 8), "the game ends: the final screen")
        layout("u16-final")
        explore(page, "final")
        g = page.evaluate("() => Bd.party.state()")
        check(sum(g["score"].values()) + g["draws"] == 1 and g["hist"], "the evening's score counts the game", (g["score"], g["draws"]))
        goto_id(page, "again"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "game") and page.evaluate("() => Bd.party.state().E.first") == 1, "«Rematch»: the next player (the computer) moves first")
        check(wait(lambda: st()["n"] == 1, 12), "… and the computer opens")
        page.evaluate("() => Bd.party.backToLobby()")
        st2 = page.evaluate("() => TV.store.get('stats', {})")
        check(st2.get("games") == 1 and st2.get("words", 0) >= 2 and st2.get("longest"), "the statistics count games, words and the longest word", st2)
        # a game in full swing (for the pictures): the remote against the hard computer, six rounds
        page.evaluate("() => { TV.home(); Bd.cfg.seats[0] = 'remote'; Bd.cfg.seats[1] = 'hard'; Bd.saveCfg(); TV.go('lobby'); }")
        wait(lambda: screen(page) == "lobby"); page.wait_for_timeout(300)
        goto_id(page, "start"); page.keyboard.press("Enter")
        wait(lambda: screen(page) == "game" and st().get("k") == "turn", 6)
        for k in range(6):
            wait(lambda: st().get("turn") == 0 and st().get("k") == "turn" or st().get("over"), 15)
            if st().get("over"):
                break
            mvk = page.evaluate("(k) => Balda.pick(Bd.party.state().E, 'medium', {seed: 'mid' + k})", k)
            if not mvk:
                break
            page.evaluate("(m) => Bd.party.remoteWord(m.c, m.l, m.path)", mvk)
            if k == 5:
                page.wait_for_timeout(700)
                check(page.evaluate("() => { const f = TV.current().root.querySelector('.bd-wordflash'); return f.classList.contains('is-on') && +getComputedStyle(f).opacity > .9; }"), "the word just played is shown over the board")
                shot(page, "u18-midgame", 0)
        check(st().get("n", 0) >= 10, "six rounds against the hard computer", st().get("n"))
        page.evaluate("() => Bd.party.backToLobby()")
        # a 7 × 7 board with four players on the remote (hot seat)
        page.evaluate("() => { TV.home(); Bd.cfg.size = 7; Bd.cfg.np = 4; Bd.cfg.seats = ['remote', 'remote', 'hard', 'remote']; Bd.saveCfg(); TV.go('lobby'); }")
        wait(lambda: screen(page) == "lobby"); page.wait_for_timeout(300)
        goto_id(page, "start"); page.keyboard.press("Enter")
        check(wait(lambda: screen(page) == "game") and page.evaluate("() => Bd.party.state().E.n === 7 && Bd.party.state().E.np === 4"), "7 × 7, four players (three on the remote)")
        page.wait_for_timeout(2000)
        layout("u17-seven")
        check(page.evaluate("() => TV.current().root.querySelectorAll('.bd-plate').length") == 4, "four plates with their words")
        page.evaluate("() => { Bd.party.backToLobby(); Bd.cfg.size = 5; Bd.cfg.np = 2; Bd.cfg.seats = ['remote', 'medium', 'phone', 'phone']; Bd.saveCfg(); }")
        b.close()
    for name, text in errors:
        print("  console error [%s]: %s" % (name, text))
    check(not errors, "no console errors")
    sys.exit(summary())


if __name__ == "__main__":
    main()
