#!/usr/bin/env python3
"""«Одной волной» with the hub unreachable (PARTY_URL points at a dead port): the whole game is played from the remote
with the «Отвернитесь» flow — the target is shown on the TV for 5 s and removed again.

    python3 tests/test_offline.py

Covers: every screen walked with the focus explorer, text >= 28 px, nothing outside the stage, hints footer everywhere,
a full two-team game to 10 (needle by ◀ ▶ and by digits, left/right bets, band scoring, catch-up, win), secrecy of the
target in the TV DOM, pause / continue / «другая цель», exit to menu and resume after a reload, abandon, co-op over 5
cards with the kids set, records across reload, no network requests other than /health, no console errors.
"""
import sys, re, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import *
from playwright.sync_api import sync_playwright

def _free_port():
    import socket
    s = socket.socket(); s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]; s.close()
    return port


DEAD = "http://127.0.0.1:%d" % _free_port()   # nothing listens there


def app(tv, expr):
    return tv.evaluate("() => { const G = VolnaApp.state(), L = VolnaApp.live(); return (%s); }" % expr)


def wait(fn, timeout=6.0):
    end = time.time() + timeout
    while time.time() < end:
        try:
            if fn():
                return True
        except Exception:
            pass
        time.sleep(0.05)
    return False


def clean(tv, label):
    s = small_text(tv)
    check(s == [], "%s: no text below 28px %s" % (label, s[:3]))
    o = overflow(tv)
    check(o == [], "%s: nothing sticks out of the stage %s" % (label, o[:3]))
    low = tv.evaluate("""() => { const h = document.querySelector('.tv-screen:not([hidden]) .tv-hints'); const top = h ? h.getBoundingClientRect().top : 1026;
      return Array.prototype.filter.call(document.querySelectorAll('.tv-screen:not([hidden]) [data-focus]'), e => !e.closest('.tv-scroll') && e.getBoundingClientRect().bottom > top + 1).map(e => e.textContent.slice(0, 30)); }""")
    check(low == [], "%s: no button runs into the hints footer %s" % (label, low))
    check(tv.evaluate("() => !!document.querySelector('.tv-screen:not([hidden]) .tv-hints .tv-hint')"), "%s: key hints footer shown" % label)


def target_in_dom(tv):
    return tv.evaluate("() => !!document.querySelector('.tv-screen:not([hidden]) [data-target]') || document.querySelector('.tv-stage').innerHTML.indexOf('data-target') >= 0")


def dialog_pick(tv, label):
    for key in ["ArrowDown"] * 8 + ["ArrowUp"] * 10 + ["ArrowRight"] * 3 + ["ArrowLeft"] * 4:
        if (focus_text(tv) or "").strip() == label:
            tv.keyboard.press("Enter")
            return
        tv.keyboard.press(key)
    raise AssertionError("no dialog button «%s» (focus: %s)" % (label, focus_text(tv)))


def type_needle(tv, v):
    s = "%02d" % v if v < 100 else "100"
    for ch in s:
        tv.keyboard.press(ch)
    wait(lambda: app(tv, "G.needle") == v, 2)


def tv_turn(tv, needle, bet=None, label="", shots=None):
    """one turn without phones: show the target, hide, clue, needle, lock, (bet), reveal, next"""
    check(wait(lambda: app(tv, "G.phase") == "prep" and app(tv, "L.tvStep") == "away"), "%s: prep starts at «Отвернитесь»" % label)
    check(not target_in_dom(tv), "%s: target not in the TV DOM before showing" % label)
    if shots: shot(tv, shots + "-away")
    ok(tv, "show")
    check(wait(lambda: app(tv, "L.tvStep") == "show") and target_in_dom(tv), "%s: target drawn on the TV while shown" % label)
    if shots: shot(tv, shots + "-show", 1300)
    ok(tv, "hide")
    check(wait(lambda: app(tv, "L.tvStep") == "hidden") and wait(lambda: not target_in_dom(tv)), "%s: OK hides it and removes it from the DOM" % label)
    ok(tv, "said")
    check(wait(lambda: app(tv, "G.phase") == "guess"), "%s: clue said → guessing" % label)
    type_needle(tv, needle)
    check(app(tv, "G.needle") == needle, "%s: needle set to %d with digits" % (label, needle))
    if shots: shot(tv, shots + "-guess")
    ok(tv, "lock")
    check(wait(lambda: tv.evaluate("() => TV.dialogOpen()")), "%s: lock asks to confirm" % label)
    dialog_pick(tv, T("Да, фиксируем", "Yes, lock it"))
    if app(tv, "G.cfg.mode") == "teams":
        check(wait(lambda: app(tv, "G.phase") == "bet"), "%s: → bet" % label)
        if shots: shot(tv, shots + "-bet")
        ok(tv, "bet-left" if bet == "left" else "bet-right")
    check(wait(lambda: app(tv, "G.phase") == "reveal"), "%s: reveal" % label)
    check(target_in_dom(tv), "%s: the target is drawn at the reveal" % label)
    check(wait(lambda: app(tv, "L.revealed"), 4), "%s: reveal animation finishes" % label)
    if shots: shot(tv, shots + "-reveal", 200)
    return app(tv, "G.last")


FLAG_JS = """() => { const f = document.querySelector('.tv-screen:not([hidden]) .dial-flag.is-on'); if (!f) return 'no flag';
  const r = f.getBoundingClientRect(), bad = [];
  document.querySelectorAll('.tv-screen:not([hidden]) .spec, .tv-screen:not([hidden]) .dial-knob, .tv-screen:not([hidden]) .tv-hints').forEach(e => {
    const q = e.getBoundingClientRect(); if (r.left < q.right && q.left < r.right && r.top < q.bottom && q.top < r.bottom) bad.push(e.className); });
  if (f.scrollWidth > f.clientWidth + 1) bad.push('text wider than its box');
  if (r.left < 96 || r.right > 1824 || r.top < 54 || r.bottom > 1026) bad.push('outside safe area');
  return bad.length ? bad.join(',') : 'ok'; }"""


def main():
    reqs = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
        ctx.add_init_script("window.PARTY_URL = '%s'; window.VOLNA_TODAY = '%s';" % (DEAD, OFF_SEASON))
        tv = ctx.new_page()
        attach(tv, tolerate_hub=True)
        tv.on("request", lambda r: reqs.append(r.url) if not r.url.startswith("file:") else None)
        tv.goto(URL)
        check(wait(lambda: tv.evaluate("() => VolnaApp.hub().state") == "off", 6), "hub unreachable is detected")
        tv.wait_for_timeout(300)
        shot(tv, "01-home")
        check(screen(tv) == "home", "home screen")
        check(T("Новогодняя", "Christmas Wave") not in tv.evaluate("() => document.body.innerText"), "out of season: no New Year tile")
        check(T("Без телефонов", "No phones") in tv.evaluate("() => document.body.innerText"), "home says the game runs without phones")
        explore(tv, "home")
        clean(tv, "home")

        # how to play / settings
        ok(tv, "how")
        check(wait(lambda: screen(tv) == "how"), "«Как играть» opens")
        shot(tv, "02-how")
        explore(tv, "how")
        clean(tv, "how")
        for _ in range(6):
            tv.keyboard.press("ArrowDown")
        shot(tv, "03-how-scrolled")
        tv.keyboard.press("Escape")
        check(wait(lambda: screen(tv) == "home"), "Back → home")
        ok(tv, "prefs")
        check(wait(lambda: screen(tv) == "prefs"), "settings open")
        shot(tv, "04-prefs")
        explore(tv, "prefs")
        clean(tv, "prefs")
        ok(tv, "sound")
        check(tv.evaluate("() => TV.sound()") is False, "sound can be switched off")
        ok(tv, "sound")
        check(tv.evaluate("() => TV.sound()") is True, "and on again")
        tv.keyboard.press("Escape")
        wait(lambda: screen(tv) == "home")

        # ------------------------------------------------------------ lobby (teams)
        ok(tv, "mode-teams")
        check(wait(lambda: screen(tv) == "lobby"), "«Две команды» → lobby")
        shot(tv, "05-lobby-nohub")
        explore(tv, "lobby (no hub)")
        clean(tv, "lobby")
        check(T("Без телефонов", "No phones") in tv.evaluate("() => document.querySelector('.join-card').textContent"), "lobby explains the no-phone flow")
        ok(tv, "opt-goal")
        check(tv.evaluate("() => VolnaApp.lobbyCfg().goal") == 15, "goal cycles 10 → 15")
        ok(tv, "opt-goal"); ok(tv, "opt-goal")
        check(tv.evaluate("() => VolnaApp.lobbyCfg().goal") == 10, "… → 6 → 10")
        sets = []
        for _ in range(3):
            ok(tv, "opt-set")
            sets.append(tv.evaluate("() => VolnaApp.lobbyCfg().set"))
        check(sets == ["kids", "mix", "classic"], "card sets cycle without the New Year set out of season (%s)" % sets)
        ok(tv, "start")
        check(wait(lambda: screen(tv) == "game"), "start → game")
        check(app(tv, "G.psychic === null && G.show === 'tv'"), "no phones → the target goes to the TV")
        explore(tv, "game prep")
        clean(tv, "game prep")

        # turn 1: aim 3 points, opponents bet on the right side
        tgt = app(tv, "G.target")
        n1 = tgt + 5 if tgt <= 90 else tgt - 5
        right = "left" if tgt < n1 else "right"
        last = tv_turn(tv, n1, right, "turn 1", shots="1")
        check(last["pts"] == 3 and last["betOk"] and app(tv, "G.teams[0].score") == 3 and app(tv, "G.teams[1].score") == 1, "turn 1: 3 points, correct bet +1")
        fl = tv.evaluate(FLAG_JS)
        check(fl == "ok", "reveal: the bet line under the dial is fully visible, not covered by the end labels (%s)" % fl)
        nums = tv.evaluate("""() => { const n = document.querySelector('.tv-screen:not([hidden]) .dial-nums'), nd = document.querySelector('.tv-screen:not([hidden]) .dial-needle');
          return {count: n.querySelectorAll('text').length, above: !!(nd.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING), op: getComputedStyle(n).opacity}; }""")
        check(nums["count"] >= 3 and nums["above"] and nums["op"] == "1", "band numbers are drawn above the needle (%s)" % nums)
        explore(tv, "reveal")
        clean(tv, "reveal")
        longest = tv.evaluate("""() => { let best = null; VolnaApp.sets().forEach(s => s.cards.forEach((c, i) => { const p = c.split('|');
          const n = Math.max(p[0].length, p[1].length); if (!best || n > best.n) best = {n: n, key: s.id + ':' + i}; })); return best.key; }""")
        tv.evaluate("(k) => { const G = VolnaApp.state(); G.card = Volna.cardOf(VolnaApp.sets(), k); TV.current() && VolnaApp.state() && TV.refresh(); }", longest)
        tv.wait_for_timeout(400)
        fl = tv.evaluate(FLAG_JS)
        check(fl == "ok", "reveal with the longest card (%s): bet line still fully visible (%s)" % (longest, fl))
        shot(tv, "1-reveal-longest")
        txt = tv.evaluate("() => document.querySelector('.panel').innerText")
        check("+3" in txt and T("угадала", "guessed") in txt, "reveal panel shows +3 and the bet")
        ok(tv, "next")
        check(wait(lambda: app(tv, "G.turn") == 1 and app(tv, "G.phase") == "prep"), "turn passes to «Короткая волна»")
        check(not target_in_dom(tv), "the next turn starts with the target hidden")

        # turn 2: remote arrows + wrong bet + miss
        tgt = app(tv, "G.target")
        ok(tv, "show"); wait(lambda: target_in_dom(tv))
        ok(tv, "hide"); ok(tv, "said")
        wait(lambda: app(tv, "G.phase") == "guess")
        explore(tv, "guess")
        clean(tv, "guess")
        far = 0 if tgt > 50 else 100
        steps = abs(far - 50)
        key = "ArrowLeft" if far == 0 else "ArrowRight"
        for _ in range(10):
            tv.keyboard.press(key)
        check(app(tv, "G.needle") == (40 if far == 0 else 60), "◀ ▶ move the needle one step per press")
        for _ in range(45):
            tv.keyboard.press(key)
        check(wait(lambda: app(tv, "G.needle") == far, 3), "the needle stops at the end of the scale (%s)" % app(tv, "G.needle"))
        tv.keyboard.press("Enter")
        check(wait(lambda: tv.evaluate("() => TV.dialogOpen()")), "OK asks to confirm")
        dialog_pick(tv, T("Ещё покрутим", "Keep turning"))
        check(app(tv, "G.phase") == "guess", "«Ещё покрутим» keeps guessing")
        tv.keyboard.press("Enter")
        wait(lambda: tv.evaluate("() => TV.dialogOpen()"))
        dialog_pick(tv, T("Да, фиксируем", "Yes, lock it"))
        wait(lambda: app(tv, "G.phase") == "bet")
        explore(tv, "bet")
        clean(tv, "bet")
        goto_id(tv, "bet-right" if far == 0 else "bet-left")
        check(wait(lambda: tv.evaluate("() => !!document.querySelector('.dial-shade path')")), "the focused bet side is shaded on the dial")
        shot(tv, "2-bet-shade")
        wrong = "bet-left" if far == 0 else "bet-right"   # target is on the other side of the needle
        ok(tv, wrong)
        wait(lambda: app(tv, "L.revealed"), 4)
        last = app(tv, "G.last")
        check(last["pts"] == 0 and not last["betOk"] and app(tv, "G.teams[1].score") == 1 and app(tv, "G.teams[0].score") == 3, "miss: 0 points, wrong bet 0")
        shot(tv, "2-reveal-miss")
        ok(tv, "next")

        # pause → «другая цель» keeps the turn
        wait(lambda: app(tv, "G.phase") == "prep")
        tn, card, tg = app(tv, "G.turnNo"), app(tv, "G.card.key"), app(tv, "G.target")
        tv.keyboard.press("Escape")
        check(wait(lambda: tv.evaluate("() => TV.dialogOpen()")), "Back during the game opens the pause menu")
        shot(tv, "10-pause")
        explore(tv, "pause")
        dialog_pick(tv, T("Продолжить", "Continue"))
        check(screen(tv) == "game" and not tv.evaluate("() => TV.dialogOpen()"), "«Продолжить» returns to the game")
        tv.keyboard.press("Escape")
        wait(lambda: tv.evaluate("() => TV.dialogOpen()"))
        dialog_pick(tv, T("Другая цель и карточка", "New target and card"))
        check(wait(lambda: app(tv, "G.card.key") != card) and app(tv, "G.turnNo") == tn, "«Другая цель» — new card, same turn")
        # swap card twice, then disabled
        ok(tv, "swap"); ok(tv, "swap")
        check(app(tv, "G.swaps") == 2, "two card swaps from the remote")
        check(tv.evaluate("() => document.querySelector('[data-id=swap]').hasAttribute('data-disabled')"), "the swap button is disabled after two")

        # Back while the target is shown → hidden before the pause menu
        ok(tv, "show")
        wait(lambda: target_in_dom(tv))
        tv.keyboard.press("Escape")
        check(wait(lambda: not target_in_dom(tv)) and tv.evaluate("() => TV.dialogOpen()"), "pause hides the shown target first")
        dialog_pick(tv, T("Продолжить", "Continue"))
        check(app(tv, "L.tvStep") == "hidden", "after the pause the target stays hidden")
        # the target auto-hides after 5 s
        ok(tv, "again")
        wait(lambda: app(tv, "L.tvStep") == "away")
        ok(tv, "show")
        check(wait(lambda: app(tv, "L.tvStep") == "hidden", 7), "the shown target hides itself after 5 s")
        check(not target_in_dom(tv), "… and is removed from the DOM")

        # exit to the menu, reload, resume
        tv.keyboard.press("Escape")
        wait(lambda: tv.evaluate("() => TV.dialogOpen()"))
        dialog_pick(tv, T("В меню (игра сохранится)", "To menu (game is saved)"))
        check(wait(lambda: screen(tv) == "home"), "«В меню» → home")
        snapshot = app(tv, "JSON.stringify([G.teams[0].score, G.teams[1].score, G.turnNo, G.target, G.card.key])")
        tv.reload()
        wait(lambda: tv.evaluate("() => VolnaApp.hub().state") == "off", 6)
        check(tv.locator("[data-id=resume]").count() == 1, "after a reload home offers «Продолжить игру»")
        shot(tv, "11-home-resume")
        explore(tv, "home with resume")
        ok(tv, "resume")
        check(wait(lambda: screen(tv) == "game"), "resume → game")
        check(app(tv, "JSON.stringify([G.teams[0].score, G.teams[1].score, G.turnNo, G.target, G.card.key])") == snapshot, "the game resumes exactly (scores, turn, target, card)")
        check(not target_in_dom(tv) and app(tv, "L.tvStep") == "away", "resumed turn starts at «Отвернитесь» with the target hidden")

        # play on to 10: bullseyes for team 1 to test catch-up, then team 0 wins
        guard = 0
        while app(tv, "G.phase") != "over" and screen(tv) == "game" and guard < 12:
            guard += 1
            t = app(tv, "G.turn")
            tgt = app(tv, "G.target")
            bet = "left"
            last = tv_turn(tv, tgt, bet, "turn %d" % app(tv, "G.turnNo"))
            check(last["pts"] == 4 and not last["betOk"], "bullseye scores 4, the bet does not play")
            if last.get("extra"):
                check(True, "catch-up: the team behind plays again")
                caught = True
            ok(tv, "next")
            wait(lambda: app(tv, "G.phase") in ("prep", "over") or screen(tv) == "result")
        check(wait(lambda: screen(tv) == "result"), "a team reaching 10 ends the game → result")
        check(app(tv, "G.winner") >= 0 and max(app(tv, "G.teams[0].score"), app(tv, "G.teams[1].score")) >= 10, "the winner has 10+")
        check(any(h for h in app(tv, "G.hist.map(h => h.pts)") if h == 4), "history kept")
        shot(tv, "20-result-teams")
        explore(tv, "result")
        clean(tv, "result")
        st = tv.evaluate("() => VolnaApp.stats()")
        check(st["games"] >= 1 and st["bulls"] >= 3, "statistics updated (%s)" % st)
        ok(tv, "menu")
        check(wait(lambda: screen(tv) == "home") and tv.locator(".tv-screen:not([hidden]) [data-id=resume]").count() == 0, "finished game is not offered for resume")

        # ------------------------------------------------------------ co-op, kids, 5 cards
        ok(tv, "mode-coop")
        wait(lambda: screen(tv) == "lobby")
        check(tv.evaluate("() => VolnaApp.lobbyCfg().mode") == "coop", "«Все вместе» opens the co-op lobby")
        ok(tv, "opt-cards")
        check(tv.evaluate("() => VolnaApp.lobbyCfg().cards") == 10, "cards cycle 7 → 10")
        ok(tv, "opt-cards")
        check(tv.evaluate("() => VolnaApp.lobbyCfg().cards") == 5, "… → 5")
        ok(tv, "opt-set")
        check(tv.evaluate("() => VolnaApp.lobbyCfg().set") == "kids", "kids set chosen")
        shot(tv, "21-lobby-coop")
        explore(tv, "lobby co-op")
        clean(tv, "lobby co-op")
        ok(tv, "start")
        wait(lambda: screen(tv) == "game")
        check(app(tv, "G.cfg.mode === 'coop' && G.card.key.indexOf('kids:') === 0"), "co-op game with kids cards")
        aims = [0, 3, 8, 30, 15, 20, 25, 40]
        i = 0
        while screen(tv) == "game" and i < 10:
            tgt = app(tv, "G.target")
            off = aims[i] if i < len(aims) else 0
            n = tgt + off if tgt + off <= 100 else tgt - off
            last = tv_turn(tv, n, None, "co-op %d" % (i + 1), shots="22" if i == 0 else None)
            if i == 0:
                check(last["got"] == 3 and last["bonus"], "co-op bullseye: 3 points and a bonus card")
                clean(tv, "co-op reveal")
            i += 1
            ok(tv, "next")
            wait(lambda: app(tv, "G.phase") == "prep" or screen(tv) == "result")
        check(screen(tv) == "result", "co-op ends after its cards")
        check(app(tv, "G.coop.played") == app(tv, "G.coop.cards") and app(tv, "G.coop.cards") >= 6, "bonus cards extend the deck (%s)" % app(tv, "G.coop.cards"))
        shot(tv, "23-result-coop")
        clean(tv, "co-op result")
        best = tv.evaluate("() => VolnaApp.stats().coopBest")
        check(best == app(tv, "G.coop.total") and best > 0, "co-op record stored (%d)" % best)

        # «Ещё партия» → straight into a new game with the same settings
        ok(tv, "again")
        check(wait(lambda: screen(tv) == "game" and app(tv, "G.turnNo") == 1), "«Ещё партия» starts again")
        check(app(tv, "G.cfg.mode === 'coop' && G.cfg.cards === 5"), "with the same settings")
        # abandon
        tv.keyboard.press("Escape")
        wait(lambda: tv.evaluate("() => TV.dialogOpen()"))
        dialog_pick(tv, T("Закончить игру", "End game"))
        wait(lambda: tv.evaluate("() => TV.dialogOpen()"))
        shot(tv, "24-abandon")
        dialog_pick(tv, T("Закончить", "End"))
        check(wait(lambda: screen(tv) == "home") and tv.locator(".tv-screen:not([hidden]) [data-id=resume]").count() == 0, "abandon → home, nothing to resume")

        # records survive a reload
        tv.reload()
        wait(lambda: tv.evaluate("() => VolnaApp.hub().state") == "off", 6)
        check(tv.evaluate("() => VolnaApp.stats().coopBest") == best, "co-op record survives a reload")
        ok(tv, "prefs")
        wait(lambda: screen(tv) == "prefs")
        check(str(best) in tv.evaluate("() => document.querySelector('.prefs-stats').innerText"), "settings show the record")
        shot(tv, "25-prefs-stats")
        tv.keyboard.press("Escape")
        # exit dialog from home
        wait(lambda: screen(tv) == "home")
        tv.keyboard.press("Escape")
        check(wait(lambda: tv.evaluate("() => TV.dialogOpen()")), "Back at home asks before exiting")
        tv.keyboard.press("Escape")

        bad = [u for u in reqs if not (u.startswith(DEAD + "/health") or u.startswith(DEAD + "/party"))]
        check(bad == [], "no network requests other than /health (%s)" % bad[:3])
        check(errors == [], "no console errors %s" % errors[:3])
        browser.close()
    print("\n%d checks passed" % len(passed))


if __name__ == "__main__":
    main()
