#!/usr/bin/env python3
"""«Одной волной» with phones: a real party hub on 127.0.0.1:8972 (temporary state), the TV page from file:// and
4-5 emulated iPhones (touch). The TV is driven with keyboard events only.

    python3 tests/test_party.py

Covers: QR, team choice on phones and on the TV, the target only on the psychic's phone (never in the TV DOM before the
reveal, never on other phones), card swap from the psychic's phone, the needle from teammates' phones (±1, ±10, number
pad) and from the remote, lock with confirmation on the phone, the left/right bet from the other team's phone (first
answer wins), band scoring, reveal views on phones, a phone reload mid-turn, a late joiner, TV reload with host resume,
a game to 10 with a winner on the phones, co-op with phones, the hub dying mid-game (target falls back to the TV),
focus walks, text >= 28 px, no console errors.
"""
import sys, time, re, subprocess, os, tempfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import *
from playwright.sync_api import sync_playwright

IPHONE = dict(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
              user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
TMP = tempfile.mkdtemp(prefix="volna-shots-")
CODE = [None]


def wait(fn, timeout=8.0, step=0.08):
    end = time.time() + timeout
    while time.time() < end:
        try:
            if fn():
                return True
        except Exception:
            pass
        time.sleep(step)
    return False


def app(tv, expr):
    return tv.evaluate("() => { const G = VolnaApp.state(), L = VolnaApp.live(); return (%s); }" % expr)


def join(browser, name):
    ctx = browser.new_context(**IPHONE)
    p = ctx.new_page()
    attach(p, tolerate_hub=True)
    p.goto(HUB + "/?r=" + CODE[0])
    p.fill("#name", name)
    p.tap("#go")
    return p


def pshot(p, name):
    p.wait_for_timeout(300)
    p.screenshot(path=str(SHOTS / (name + ".png")))


def ptext(p):
    try:
        return p.inner_text("#app")
    except Exception:
        return ""


def has(p, text):
    return text.lower() in ptext(p).lower()


def word_on(p):
    return p.evaluate("() => { const w = document.querySelector('.cardbox .word'); return w ? w.textContent.trim() : null; }")


def tap_opt(p, text, timeout=6):
    rx = re.compile("^" + re.escape(text))
    end = time.time() + timeout
    while time.time() < end:
        loc = p.locator(".opts .btn:not([disabled])").filter(has_text=rx)
        try:
            if loc.count():
                loc.first.tap(timeout=1500)
                return
        except Exception:
            pass
        time.sleep(0.1)
    raise AssertionError("no enabled option «%s» on %s" % (text, ptext(p)[:200]))


def tap_action(p, text, timeout=6):
    end = time.time() + timeout
    while time.time() < end:
        loc = p.locator(".actions .btn:not([disabled])").filter(has_text=text)
        try:
            if loc.count():
                loc.first.tap(timeout=1500)
                return
        except Exception:
            pass
        time.sleep(0.1)
    raise AssertionError("action «%s» not available: %s" % (text, ptext(p)[:200]))


def tap_pad(p, digits, button=T("Поставить", "OK")):
    for d in digits:
        p.locator(".pad .btn").filter(has_text=re.compile("^" + d + "$")).first.tap()
    p.locator(".pad .btn.go").first.tap()


def dialog_pick(tv, label):
    for key in ["ArrowDown"] * 8 + ["ArrowUp"] * 10 + ["ArrowRight"] * 3 + ["ArrowLeft"] * 4:
        if (focus_text(tv) or "").strip() == label:
            tv.keyboard.press("Enter")
            return
        tv.keyboard.press(key)
    raise AssertionError("no dialog button «%s» (focus: %s)" % (label, focus_text(tv)))


def clean(tv, label):
    check(small_text(tv) == [], "%s: no text below 28px %s" % (label, small_text(tv)[:3]))
    o = overflow(tv)
    check(o == [], "%s: nothing sticks out of the stage %s" % (label, o[:3]))
    low = tv.evaluate("""() => { const h = document.querySelector('.tv-screen:not([hidden]) .tv-hints'); const top = h ? h.getBoundingClientRect().top : 1026;
      return Array.prototype.filter.call(document.querySelectorAll('.tv-screen:not([hidden]) [data-focus]'), e => !e.closest('.tv-scroll') && e.getBoundingClientRect().bottom > top + 1).map(e => e.textContent.slice(0, 30)); }""")
    check(low == [], "%s: no button runs into the hints footer %s" % (label, low))


def target_in_tv(tv):
    """the hidden target anywhere in the TV DOM: the band drawing, or the psychic's gauge/number text"""
    t = app(tv, "G.target")
    html = tv.evaluate("() => document.querySelector('.tv-stage').innerHTML")
    gauge = tv.evaluate("(t) => Volna.gauge(t)", t)
    return "data-target" in html or gauge in html or (T("Цель — ", "Target — ") + str(t)) in html


def leaks_on(p, tv):
    """the target on a phone that must not have it"""
    t = app(tv, "G.target")
    html = p.content()
    gauge = tv.evaluate("(t) => Volna.gauge(t)", t)
    return gauge in html or T("только для тебя", "for your eyes only") in html or (word_on(p) == str(t))


def pid_of(tv, name):
    return app(tv, "G.order.find(id => G.P[id].name === %r)" % name)


def main():
    hub = start_hub()
    killed = False
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            tvctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
            tvctx.add_init_script("window.PARTY_URL = '%s'; window.VOLNA_TODAY = '%s';" % (HUB, OFF_SEASON))
            tv = tvctx.new_page()
            attach(tv, tolerate_hub=True)
            tv.goto(URL)
            check(wait(lambda: tv.evaluate("() => VolnaApp.hub().usable")), "TV opens a room on the hub")
            check(T("Хаб на связи", "Hub online") in tv.evaluate("() => document.body.innerText"), "home shows the hub is up")

            # ------------------------------------------------------------ lobby
            ok(tv, "mode-teams")
            check(wait(lambda: screen(tv) == "lobby"), "lobby")
            CODE[0] = tv.evaluate("() => VolnaApp.hub().code")
            check(re.match(r"^[A-Z0-9]{4}$", CODE[0] or "") is not None, "room code %s" % CODE[0])
            tv.wait_for_timeout(300)
            tv.locator(".qr-img").screenshot(path=os.path.join(TMP, "qr.png"))
            dec = subprocess.run(["node", str(Path(__file__).parent / "decode-qr.js"), os.path.join(TMP, "qr.png")], capture_output=True, text=True)
            check(dec.stdout.strip() in ("%s/?r=%s" % (HUB, CODE[0]), "%s/?r=%s&l=%s" % (HUB, CODE[0], LANG)), "QR decodes to the join URL (%s)" % dec.stdout.strip())
            check(dec.stdout.strip().endswith("&l=" + LANG), "the join link carries the TV language (l=%s)" % LANG)
            check(tv.evaluate("document.querySelector('.qr-img svg').getBoundingClientRect().width") >= 320, "QR is big")
            shot(tv, "30-lobby-empty")
            A = join(browser, "Аня")
            B = join(browser, "Борис")
            C = join(browser, "Вика")
            D = join(browser, "Гоша")
            check(wait(lambda: tv.locator(".lobby .pl").count() == 4), "four phones in the lobby")
            lt = lambda: tv.evaluate("() => { const p = VolnaApp.prefs().lteams, H = VolnaApp.hub(); return p; }")
            check(wait(lambda: has(A, T("Ты в команде", "You're on team")) and has(D, T("Ты в команде", "You're on team"))), "phones show their team and the team choice")
            pshot(A, "p01-team")
            teams = lambda: [tv.locator(".team--0 .pl").count(), tv.locator(".team--1 .pl").count()]
            check(teams() == [2, 2], "players spread 2:2 (%s)" % teams())
            # D switches team on the phone and back
            dteam = 0 if has(D, T("«Длинная волна»", "“Long Wave”")) else 1
            tap_opt(D, T("Длинная волна", "Long Wave") if dteam == 1 else T("Короткая волна", "Short Wave"))
            check(wait(lambda: teams() == ([3, 1] if dteam == 1 else [1, 3])), "a phone switches its team")
            tap_opt(D, T("Короткая волна", "Short Wave") if dteam == 1 else T("Длинная волна", "Long Wave"))
            check(wait(lambda: teams() == [2, 2]), "… and back")
            # TV: OK on a player → move to the other team
            first = tv.evaluate("() => document.querySelector('.team--0 .pl').getAttribute('data-id')")
            ok(tv, first)
            check(wait(lambda: tv.evaluate("() => TV.dialogOpen()")), "OK on a player opens the player menu")
            shot(tv, "32-player-menu")
            tv.keyboard.press("Enter")
            check(wait(lambda: teams() == [1, 3]), "the TV moves a player to the other team")
            ok(tv, first)
            wait(lambda: tv.evaluate("() => TV.dialogOpen()"))
            tv.keyboard.press("Enter")
            check(wait(lambda: teams() == [2, 2]), "… and back")
            shot(tv, "31-lobby-teams")
            explore(tv, "lobby with phones")
            clean(tv, "lobby with phones")

            # ------------------------------------------------------------ turn 1
            ok(tv, "start")
            check(wait(lambda: screen(tv) == "game" and app(tv, "G.phase") == "prep"), "game starts")
            psy = app(tv, "G.psychic")
            names = {app(tv, "G.P[%r].name" % pid): pid for pid in app(tv, "G.order")}
            phones = {"Аня": A, "Борис": B, "Вика": C, "Гоша": D}
            P = phones[app(tv, "G.P[G.psychic].name")]
            team0 = [app(tv, "G.P[%r].name" % i) for i in app(tv, "G.teams[0].members")]
            team1 = [app(tv, "G.P[%r].name" % i) for i in app(tv, "G.teams[1].members")]
            check(app(tv, "G.P[G.psychic].team") == 0 and app(tv, "G.show") == "phone", "the psychic is from the first team, target on the phone")
            mate = phones[[n for n in team0 if phones[n] is not P][0]]
            opp = [phones[n] for n in team1]
            target = app(tv, "G.target")
            check(wait(lambda: word_on(P) == str(target)), "the psychic's phone shows the target number %d" % target)
            check(has(P, T("Ты экстрасенс", "You're the psychic")) and tv.evaluate("(t) => Volna.gauge(t)", target) in ptext(P), "… with the spectrum, the place in words and the gauge")
            pshot(P, "p02-psychic")
            check(not target_in_tv(tv), "the target is not in the TV DOM")
            for q in [mate] + opp:
                check(wait(lambda: has(q, T("смотрит цель", "looking at the target"))) and not leaks_on(q, tv), "no target on a non-psychic phone")
            pshot(mate, "p03-wait-prep")
            shot(tv, "33-prep-phone")
            explore(tv, "prep (phone)")
            clean(tv, "prep (phone)")
            # swap from the phone
            card = app(tv, "G.card.key")
            tap_action(P, T("Другая карточка", "Another card"))
            check(wait(lambda: app(tv, "G.card.key") != card) and app(tv, "G.target") == target, "the psychic swaps the card from the phone; the target stays")
            check(wait(lambda: app(tv, "G.card.l") in tv.evaluate("() => document.querySelector('.spec--l').textContent")), "the TV shows the new card")
            check(wait(lambda: app(tv, "G.card.l") in ptext(P)), "the phone shows the new card")
            tap_action(P, T("Подсказка сказана", "Clue given"))
            check(wait(lambda: app(tv, "G.phase") == "guess"), "«Подсказка сказана» on the phone → guessing")
            check(wait(lambda: has(mate, T("Стрелка: 50", "Needle: 50"))), "the teammate gets the needle controls")
            check(wait(lambda: has(P, T("Молчи", "Stay quiet"))) and word_on(P) == str(target), "the psychic keeps the target, told to keep quiet")
            check(p_no_actions(P), "… and has no buttons now")
            for q in opp:
                check(wait(lambda: has(q, T("Соперники крутят", "other team is turning"))), "opponents wait")
                check(not leaks_on(q, tv), "no target on an opponent's phone")
            check(not leaks_on(mate, tv) or target == 50, "no target on the teammate's phone")
            pshot(mate, "p04-controls")
            pshot(opp[0], "p05-opp-wait")
            check(not target_in_tv(tv), "still not in the TV DOM while guessing")
            tap_opt(mate, "10 ▶▶")
            check(wait(lambda: app(tv, "G.needle") == 60), "phone +10 → 60")
            tap_opt(mate, "◀ 1")
            check(wait(lambda: app(tv, "G.needle") == 59), "phone −1 → 59")
            check(wait(lambda: has(mate, T("Стрелка: 59", "Needle: 59"))), "the phone shows the needle")
            check(wait(lambda: tv.evaluate("() => document.querySelector('.dial-read').textContent") == "59"), "the TV dial follows")
            tv.keyboard.press("ArrowRight")
            check(wait(lambda: app(tv, "G.needle") == 60 and has(mate, T("Стрелка: 60", "Needle: 60"))), "remote ▶ → 60, phone updated")
            aim = target + 4 if target <= 96 else target - 4
            tap_opt(mate, T("Ввести число", "Enter a number"))
            check(wait(lambda: mate.locator(".pad").count() == 1), "number pad on the phone")
            pshot(mate, "p06-number")
            tap_pad(mate, str(aim))
            check(wait(lambda: app(tv, "G.needle") == aim), "number pad sets the needle to %d" % aim)
            check(wait(lambda: has(mate, T("Стрелка: %d", "Needle: %d") % aim)), "back to the controls")
            shot(tv, "34-guess-phones")
            explore(tv, "guess (phones)")
            clean(tv, "guess (phones)")
            tap_opt(mate, T("Готово", "Done"))
            check(wait(lambda: has(mate, T("Зафиксировать стрелку на %d", "Lock the needle at %d") % aim)), "lock asks to confirm on the phone")
            pshot(mate, "p07-confirm")
            tap_opt(mate, T("Ещё покрутим", "Keep turning"))
            check(wait(lambda: has(mate, T("Ввести число", "Enter a number"))) and app(tv, "G.phase") == "guess", "«Ещё покрутим» returns")
            tap_opt(mate, T("Готово", "Done"))
            wait(lambda: has(mate, T("Да, фиксируем", "Yes, lock it")))
            tap_opt(mate, T("Да, фиксируем", "Yes, lock it"))
            check(wait(lambda: app(tv, "G.phase") == "bet"), "locked → bet")
            for q in opp:
                check(wait(lambda: has(q, T("Левее", "Left"))), "opponents get the bet buttons")
            pshot(opp[0], "p08-bet")
            shot(tv, "35-bet-phones")
            correct = T("◀ Левее", "◀ Left") if target < aim else T("Правее ▶", "Right ▶")
            tap_opt(opp[0], correct)
            check(wait(lambda: app(tv, "G.phase") == "reveal"), "the first bet ends the turn")
            check(app(tv, "G.bet") == ("left" if target < aim else "right"), "bet recorded")
            check(wait(lambda: not has(opp[1], T("Левее", "Left"))), "the other opponent's bet view is replaced")
            check(wait(lambda: has(mate, T("Открываем", "Revealing"))), "phones wait for the TV animation")
            check(wait(lambda: app(tv, "L.revealed"), 4), "reveal")
            check(app(tv, "G.teams[0].score") == 3 and app(tv, "G.teams[1].score") == 1, "3 points + bet 1 point")
            check(wait(lambda: has(mate, T("+3 очка", "+3 points"))) and has(P, T("+3 очка", "+3 points")), "the guessing team's phones: +3")
            check(wait(lambda: has(opp[0], T("Ставка сыграла", "bet was right")) and has(opp[1], T("+1 очко", "+1 point"))), "the opponents' phones: the bet scored +1")
            pshot(mate, "p09-reveal-good")
            pshot(opp[1], "p10-reveal-bet")
            shot(tv, "36-reveal-phones")
            clean(tv, "reveal (phones)")

            # 1.0.1: «Дальше» on the phones too; a majority (2 of 4) moves on
            lab = lambda p: p.evaluate("() => Array.from(document.querySelectorAll('#view .nextbox .btn')).map(b => b.childNodes[0].textContent)")
            four = list(phones.values())
            check(wait(lambda: all(lab(p) == [T("Дальше", "Next")] for p in four)), "every phone has «Дальше»")
            check(wait(lambda: T("С телефонов: 0 из 2", "From phones: 0 of 2") in tv.inner_text(".phase-vote")), "TV: «С телефонов: 0 из 2»")
            pshot(mate, "p10b-reveal-next")
            four[0].locator("#view .nextbox .btn").tap()
            check(wait(lambda: T("С телефонов: 1 из 2", "From phones: 1 of 2") in tv.inner_text(".phase-vote")), "TV: «1 из 2»")
            shot(tv, "36b-reveal-vote")

            # ------------------------------------------------------------ turn 2: reload + late joiner
            four[1].locator("#view .nextbox .btn").tap()
            check(wait(lambda: app(tv, "G.turn") == 1 and app(tv, "G.phase") == "prep"), "turn 2 → the other team")
            P2 = phones[app(tv, "G.P[G.psychic].name")]
            check(P2 in opp, "the psychic is from team 2")
            check(wait(lambda: word_on(P2) == str(app(tv, "G.target"))), "the new psychic sees the new target")
            check(wait(lambda: word_on(P) is None), "the old psychic does not see it")
            mate2 = [q for q in opp if q is not P2][0]
            tap_action(P2, T("Подсказка сказана", "Clue given"))
            wait(lambda: app(tv, "G.phase") == "guess")
            check(wait(lambda: has(mate2, T("Ввести число", "Enter a number"))), "teammate 2 has the controls")
            mate2.reload()
            check(wait(lambda: has(mate2, T("Ввести число", "Enter a number")) and has(mate2, T("Стрелка", "Needle"))), "a phone reload mid-turn comes back to the controls")
            tap_opt(mate2, "◀◀ 10")
            check(wait(lambda: app(tv, "G.needle") == 40), "and it still works (−10 → 40)")
            P2.reload()
            check(wait(lambda: word_on(P2) == str(app(tv, "G.target"))), "the psychic's phone reload keeps the target")
            E = join(browser, "Егор")
            check(wait(lambda: pid_of(tv, "Егор") is not None), "a late joiner is added to the running game")
            check(app(tv, "G.P[G.order.find(id => G.P[id].name === 'Егор')].team") == 0, "… into the smaller team")
            check(wait(lambda: has(E, T("Соперники крутят", "other team is turning"))) and not leaks_on(E, tv), "… sees the waiting view, no target")
            pshot(E, "p11-late")
            # lock from the TV, wrong bet from team 0's phone
            ok(tv, "lock")
            wait(lambda: tv.evaluate("() => TV.dialogOpen()"))
            dialog_pick(tv, T("Да, фиксируем", "Yes, lock it"))
            wait(lambda: app(tv, "G.phase") == "bet")
            check(wait(lambda: has(E, T("Левее", "Left"))), "the late joiner can bet")
            t2, n2 = app(tv, "G.target"), app(tv, "G.needle")
            wrong = T("Правее ▶", "Right ▶") if t2 < n2 else T("◀ Левее", "◀ Left")
            tap_opt(E, wrong)
            wait(lambda: app(tv, "L.revealed"), 5)
            last = app(tv, "G.last")
            check(last["betOk"] is False and app(tv, "G.teams[0].score") == 3, "a wrong bet scores nothing (pts %d)" % last["pts"])
            ok(tv, "next")
            check(wait(lambda: app(tv, "G.phase") == "prep" and app(tv, "G.turn") == 0), "turn 3")

            # ------------------------------------------------------------ TV reload → resume
            code = CODE[0]
            snap = app(tv, "JSON.stringify([G.turnNo, G.target, G.psychic, G.teams[0].score, G.teams[1].score])")
            tv.reload()
            check(wait(lambda: tv.evaluate("() => VolnaApp.hub().code") == code), "TV reload resumes the same room %s" % code)
            check(wait(lambda: tv.locator("[data-id=resume]").count() == 1), "home offers to continue")
            ok(tv, "resume")
            check(wait(lambda: screen(tv) == "game"), "resumed")
            check(app(tv, "JSON.stringify([G.turnNo, G.target, G.psychic, G.teams[0].score, G.teams[1].score])") == snap, "same turn, target, psychic and score")
            P3 = phones.get(app(tv, "G.P[G.psychic].name")) or E
            check(wait(lambda: word_on(P3) == str(app(tv, "G.target"))), "the psychic's phone gets the target again after the TV reload")
            check(not target_in_tv(tv), "the resumed TV has no target in the DOM")

            # ------------------------------------------------------------ play to 10 from the remote
            guard = 0
            while screen(tv) == "game" and guard < 12:
                guard += 1
                wait(lambda: app(tv, "G.phase") == "prep")
                ok(tv, "said")
                wait(lambda: app(tv, "G.phase") == "guess")
                tg = app(tv, "G.target")
                for ch in ("%02d" % tg):
                    tv.keyboard.press(ch)
                wait(lambda: app(tv, "G.needle") == tg, 2)
                ok(tv, "lock")
                wait(lambda: tv.evaluate("() => TV.dialogOpen()"))
                dialog_pick(tv, T("Да, фиксируем", "Yes, lock it"))
                wait(lambda: app(tv, "G.phase") == "bet")
                ok(tv, "bet-left")
                wait(lambda: app(tv, "L.revealed"), 5)
                ok(tv, "next")
                wait(lambda: app(tv, "G.phase") == "prep" or screen(tv) == "result", 4)
            check(screen(tv) == "result", "a team reaches 10 → result")
            w = app(tv, "G.winner")
            winners = [n for n in ["Аня", "Борис", "Вика", "Гоша", "Егор"] if app(tv, "G.P[G.order.find(id => G.P[id].name === %r)].team" % n) == w]
            losers = [n for n in ["Аня", "Борис", "Вика", "Гоша", "Егор"] if n not in winners]
            allp = dict(phones, **{"Егор": E})
            check(wait(lambda: has(allp[winners[0]], T("Победа!", "Victory!"))), "winners' phones: «Победа!»")
            check(wait(lambda: has(allp[losers[0]], T("соперники", "other team"))), "losers' phones: the other team won")
            pshot(allp[winners[0]], "p12-win")
            shot(tv, "37-result-phones")
            clean(tv, "result (phones)")
            check(wait(lambda: lab(allp[winners[0]]) == [T("Ещё партия", "Play again"), T("В меню", "Menu")]), "result: both buttons on the phones")
            check(T("нужно", "needed") in tv.inner_text(".result-vote"), "result: the vote line on the TV")

            # ------------------------------------------------------------ co-op with phones
            ok(tv, "menu")
            wait(lambda: screen(tv) == "home")
            ok(tv, "mode-coop")
            wait(lambda: screen(tv) == "lobby")
            check(wait(lambda: has(A, T("Играем все вместе", "Everyone plays together"))), "co-op lobby view on phones")
            shot(tv, "38-lobby-coop-phones")
            clean(tv, "co-op lobby")
            ok(tv, "start")
            wait(lambda: screen(tv) == "game")
            order = app(tv, "G.order")
            psy1 = app(tv, "G.psychic")
            check(psy1 == order[0], "co-op: the first psychic is the first player")
            PP = allp[app(tv, "G.P[G.psychic].name")]
            check(wait(lambda: word_on(PP) == str(app(tv, "G.target"))), "co-op psychic sees the target")
            tap_action(PP, T("Подсказка сказана", "Clue given"))
            wait(lambda: app(tv, "G.phase") == "guess")
            others = [q for n, q in allp.items() if q is not PP]
            check(all(wait(lambda: has(q, T("Ввести число", "Enter a number"))) for q in others), "co-op: everybody else gets the controls")
            tap_opt(others[0], T("Готово", "Done"))
            wait(lambda: has(others[0], T("Да, фиксируем", "Yes, lock it")))
            tap_opt(others[0], T("Да, фиксируем", "Yes, lock it"))
            check(wait(lambda: app(tv, "G.phase") == "reveal"), "co-op lock → reveal (no bet)")
            wait(lambda: app(tv, "L.revealed"), 4)
            check(wait(lambda: has(others[1], T("Всего:", "Total:"))), "co-op reveal on phones")
            pshot(others[1], "p13-coop-reveal")
            ok(tv, "next")
            check(wait(lambda: app(tv, "G.psychic") == order[1]), "co-op psychics rotate")

            # ------------------------------------------------------------ hub dies mid-game
            stop_hub(hub)
            killed = True
            check(wait(lambda: tv.evaluate("() => VolnaApp.hub().usable") is False, 20), "the TV notices the hub is gone")
            check(wait(lambda: T("не на связи", "offline") in tv.evaluate("() => document.querySelector('.panel').innerText"), 3), "the TV says the psychic's phone is offline")
            ok(tv, "tvshow")
            check(wait(lambda: app(tv, "G.show") == "tv" and app(tv, "L.tvStep") == "away"), "«Цель на телевизоре» switches to the TV flow")
            ok(tv, "show")
            check(wait(lambda: target_in_tv(tv)), "the target is shown on the TV")
            ok(tv, "hide")
            check(wait(lambda: not target_in_tv(tv)), "… and hidden")
            shot(tv, "39-hub-gone")
            check(errors == [], "no console errors %s" % errors[:3])
            browser.close()
    finally:
        if not killed:
            stop_hub(hub)
    print("\n%d checks passed" % len(passed))


def p_no_actions(p):
    return p.locator(".actions .btn").count() == 0


if __name__ == "__main__":
    main()
