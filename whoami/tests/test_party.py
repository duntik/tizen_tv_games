#!/usr/bin/env python3
"""«Кто я?» with phones: a real party hub on 127.0.0.1:8962 (English run) / 8963 (Russian run) (temporary state), the TV page from file:// and 4-5
emulated iPhones. The TV is driven with keyboard events only; phones with touch taps.

    python3 tests/test_party.py

Covers: QR, lobby, rules and sets screens, the deal (raise → 3-2-1 → card → hidden) with card secrecy on the TV and
on phones, «показать ещё раз» from the TV and from a phone, classic turns (yes/no counting, «нет» passes the turn),
a hint and its cost, a correct guess confirmed by votes, a wrong guess, a late joiner, a phone reload, a TV reload
(resume), kick, end of round, podium, «Ещё раунд», the free-for-all mode with endless cards, the quick round with two
teams (✓ from a teammate's phone, skip from the guesser's phone, OK on the remote, review correction), focus walks
on every screen, no text under 28 px, no console errors.
"""
import sys, time, re, subprocess, os, tempfile
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import *
from playwright.sync_api import sync_playwright

IPHONE = dict(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
              user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
TMP = tempfile.mkdtemp(prefix="whoami-shots-")


def wait(fn, timeout=8.0, step=0.1):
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
    return tv.evaluate("() => { const G = WhoApp.state(), L = WhoApp.live(); return (%s); }" % expr)


def join(browser, name):
    ctx = browser.new_context(**IPHONE)
    p = ctx.new_page()
    attach(p, tolerate_hub=True)
    p.goto(HUB + "/?r=" + CODE[0] + "&l=" + LANG)
    p.fill("#name", name)
    p.tap("#go")
    return p


def pshot(p, name):
    p.wait_for_timeout(250)
    p.screenshot(path=str(SHOTS / (LANG + "-" + name + ".png")))


def ptext(p):
    try:
        return p.inner_text("#app")
    except Exception:
        return ""


def has(p, text):
    return text.lower() in ptext(p).lower()


def word_on(p):
    """the card on the phone right now (read atomically: a locator would auto-wait 30 s if the card vanished meanwhile)"""
    return p.evaluate("() => { const w = document.querySelector('.cardbox .word'); return w ? w.textContent.trim() : null; }")


def contains_word(hay, word):
    return re.search(r"(?<![а-яёa-z])" + re.escape(word.lower()) + r"(?![а-яёa-z])", hay.lower()) is not None


def phone_has_card(p, card):
    """the card text anywhere in the phone's DOM (rendered or not)"""
    return contains_word(p.content(), card)


def tv_text(tv):
    return tv.evaluate("() => document.querySelector('.tv-stage').innerText")


def tv_secret_leaks(tv):
    """cards of players who do not know them yet, found in the TV DOM"""
    cards = app(tv, "G ? G.seq.filter(id => !G.P[id].done && G.P[id].card).map(id => G.P[id].card.t) : []")
    html = tv.evaluate("() => document.querySelector('.tv-stage').innerHTML")
    return [c for c in cards if contains_word(html, c)]


def wait_hidden(tv, p, label, timeout=8):
    ok_ = wait(lambda: word_on(p) is None, timeout)
    if not ok_:
        print("DEBUG", label, "| phone:", ptext(p)[:160].replace("\n", " / "), "| shows:", app(tv, "JSON.stringify(Object.keys(L.shows))"),
              "| sent:", tv.evaluate("() => JSON.stringify(WhoApp.sent())")[:1500], "| errors:", errors[:5])
    check(ok_, label)


def tap_opt(p, text, timeout=6):
    """tap the enabled phone option whose label starts with text (retrying while the phone re-renders)"""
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


def tap_action(p, idx):
    end = time.time() + 5
    while time.time() < end:
        loc = p.locator(".actions .btn:not([disabled])")
        try:
            if loc.count() > idx:
                loc.nth(idx).tap(timeout=1500)
                return
        except Exception:
            pass
        time.sleep(0.1)
    raise AssertionError("action %d not available" % idx)


def badge(p):
    return p.evaluate("() => { const b = document.querySelector('.msg .badge'); return b ? b.textContent.trim() : null; }")


def dialog_pick(tv, label):
    for key in ["ArrowDown"] * 8 + ["ArrowRight"] * 4 + ["ArrowLeft"] * 8:
        if (focus_text(tv) or "").strip() == label:
            tv.keyboard.press("Enter")
            return
        tv.keyboard.press(key)
    raise AssertionError("no dialog button «%s» (focus: %s)" % (label, focus_text(tv)))


def clean(tv, label):
    check(small_text(tv) == [], "%s: no text below 28px %s" % (label, small_text(tv)[:3]))
    o = overflow(tv)
    check(o == [], "%s: nothing sticks out of the stage %s" % (label, o[:3]))


def pid_of(tv, name):
    return app(tv, "G.seq.find(id => G.P[id].name === %r)" % name)


def card_of(tv, name):
    return app(tv, "G.P[G.seq.find(id => G.P[id].name === %r)].card.t" % name)


CODE = [None]


def main():
    hub = start_hub()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            tvctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
            tvctx.add_init_script("window.PARTY_URL = '%s'; window.WHO_TODAY = '%s';" % (HUB, OFF_SEASON))
            tv = tvctx.new_page()
            attach(tv, tolerate_hub=True)
            tv.goto(URL)
            check(wait(lambda: tv.evaluate("() => WhoApp.hub().usable")), "TV opens a room on the hub")
            shot(tv, "01-home")
            explore(tv, "home")
            clean(tv, "home")

            # ------------------------------------------------------------ lobby
            ok(tv, "mode-classic")
            check(wait(lambda: screen(tv) == "lobby"), "«По кругу» opens the lobby")
            CODE[0] = tv.evaluate("() => WhoApp.hub().code")
            check(re.match(r"^[A-Z0-9]{4}$", CODE[0] or "") is not None, "room code shown: %s" % CODE[0])
            tv.wait_for_timeout(300)
            tv.locator(".qr-img").screenshot(path=os.path.join(TMP, "qr.png"))
            dec = subprocess.run(["node", str(Path(__file__).parent / "decode-qr.js"), os.path.join(TMP, "qr.png")], capture_output=True, text=True)
            check(dec.stdout.strip() == "%s/?r=%s&l=%s" % (HUB, CODE[0], LANG), "the QR code decodes to the join URL (%s)" % dec.stdout.strip())
            check(tv.evaluate("document.querySelector('.qr-img').getBoundingClientRect().width") >= 340, "QR is at least 340 px wide")
            shot(tv, "02-lobby-empty")
            # start with one player is refused
            A = join(browser, "Аня")
            check(wait(lambda: tv.locator(".pl").count() == 1), "first phone appears in the lobby")
            pshot(A, "p01-lobby")
            ok(tv, "start")
            check(wait(lambda: T("хотя бы 2", "At least 2") in tv_text(tv)) and screen(tv) == "lobby", "cannot start with one player")
            B = join(browser, "Борис")
            C = join(browser, "Вика")
            D = join(browser, "Гоша")
            check(wait(lambda: tv.locator(".pl").count() == 4), "four players in the lobby")
            check(has(A, T("Смотри на экран", "Watch the TV")), "phone lobby text")
            shot(tv, "03-lobby-players")
            explore(tv, "lobby")
            clean(tv, "lobby")

            # rules: show time 10 → 15 → 20 → 5
            ok(tv, "opt-rules")
            check(wait(lambda: screen(tv) == "rules"), "rules screen opens")
            shot(tv, "04-rules-classic")
            explore(tv, "rules")
            clean(tv, "rules")
            for _ in range(3):
                ok(tv, "opt-showSec")
            check(tv.evaluate("() => WhoApp.prefs().cfg.showSec") == 5, "show time set to 5 s")
            ok(tv, "opt-hints")
            ok(tv, "opt-hints")
            check(tv.evaluate("() => WhoApp.prefs().cfg.hints") is True, "hints stay on after two toggles")
            tv.keyboard.press("Escape")
            check(wait(lambda: screen(tv) == "lobby"), "Back returns to the lobby")
            ok(tv, "opt-sets")
            check(wait(lambda: screen(tv) == "sets"), "sets screen opens")
            check(T("Новогодний", "Christmas") not in tv_text(tv), "out of season the festive set is not offered")
            shot(tv, "05-sets")
            explore(tv, "sets")
            clean(tv, "sets")
            ok(tv, "set-famous")
            check("famous" in tv.evaluate("() => WhoApp.prefs().cfg.sets"), "a set can be added")
            ok(tv, "set-famous")
            check("famous" not in tv.evaluate("() => WhoApp.prefs().cfg.sets"), "and removed again")
            tv.keyboard.press("Escape")
            wait(lambda: screen(tv) == "lobby")

            # ------------------------------------------------------------ the deal
            ok(tv, "start")
            check(wait(lambda: screen(tv) == "game" and app(tv, "G.phase") == "deal"), "start → the deal")
            cards = {n: card_of(tv, n) for n in ["Аня", "Борис", "Вика", "Гоша"]}
            check(len(set(cards.values())) == 4, "every phone gets a different card %s" % cards)
            sets = app(tv, "G.cfg.sets")
            check(all(app(tv, "WhoApp.sets().filter(s => %r.indexOf(s.id) >= 0).some(s => s.cards.some(c => c.t === %r))" % (sets, c)) for c in cards.values()),
                  "cards come from the chosen sets")
            check(wait(lambda: has(A, T("Подними телефон ко лбу", "Raise your phone to your forehead"))), "phone asks to raise the phone first")
            check(not phone_has_card(A, cards["Аня"]), "…and the card is not in its DOM yet")
            check(tv_secret_leaks(tv) == [], "TV DOM has no card during the deal")
            shot(tv, "06-deal-raise")
            pshot(A, "p02-raise")
            explore(tv, "deal")
            check(wait(lambda: badge(A) in ("3", "2"), 8), "3-2-1 countdown on the phone")
            pshot(A, "p03-count")
            shot(tv, "07-deal-count")
            check(wait(lambda: word_on(A) == cards["Аня"], 6), "then the phone shows its own card")
            for p, n in ((B, "Борис"), (C, "Вика"), (D, "Гоша")):
                check(wait(lambda: word_on(p) == cards[n], 3), "%s's phone shows %s's card" % (n, n))
            check(has(A, T("Аня — это", "Аня is")), "card says whose it is")
            check(tv_secret_leaks(tv) == [], "TV DOM has no card during the show")
            shot(tv, "08-deal-show")
            pshot(A, "p04-card")
            t0 = time.time()
            wait_hidden(tv, A, "the card hides after the show time")
            took = time.time() - t0
            check(not phone_has_card(A, cards["Аня"]), "hidden card is gone from the phone DOM")
            check(wait(lambda: all(not phone_has_card(p, cards[n]) for p, n in ((B, "Борис"), (C, "Вика"), (D, "Гоша"))), 2), "all cards are gone from all phones (%s)" % [n for p, n in ((B, "Борис"), (C, "Вика"), (D, "Гоша")) if phone_has_card(p, cards[n])])
            check(wait(lambda: app(tv, "G.phase") == "play", 6), "after «опустите телефоны» the round starts")
            check(app(tv, "G.turn") == pid_of(tv, "Аня"), "classic: the first player asks first")

            # ------------------------------------------------------------ classic turns
            check(wait(lambda: has(A, T("Твой ход", "Your turn"))), "turn player's phone says «Твой ход»")
            check(wait(lambda: has(B, T("Ходит Аня", "Turn: Аня"))), "other phones say who is asking")
            shot(tv, "10-play-classic")
            pshot(A, "p05-my-turn")
            pshot(B, "p06-other-turn")
            explore(tv, "play")
            clean(tv, "play")
            check(tv_secret_leaks(tv) == [], "TV board shows no card")
            tap_opt(B, T("Да", "Yes"))
            check(wait(lambda: app(tv, "G.turnQ") == 1), "a «Да» from a phone counts a question")
            check(app(tv, "G.turn") == pid_of(tv, "Аня"), "«да» keeps the turn")
            check(wait(lambda: has(A, T("вопросов: 1", "questions: 1"))), "turn player phone shows the counter")
            time.sleep(1.6)
            tv.evaluate("() => TV.press(TV.KEY.GREEN)")
            check(wait(lambda: app(tv, "G.turnQ") == 2), "GREEN on the remote = «да»")
            time.sleep(1.6)
            tv.evaluate("() => TV.press(TV.KEY.RED)")
            check(wait(lambda: app(tv, "G.turn") == pid_of(tv, "Борис")), "RED = «нет» → the turn passes to the next player")
            check(app(tv, "G.P[G.seq[0]].q") == 3, "Аня asked 3 questions (the «нет» counts too)")
            shot(tv, "11-turn-passed")

            # hint and its cost
            check(wait(lambda: has(B, T("Твой ход", "Your turn"))), "Борис has the turn")
            tap_opt(B, T("Подсказка", "Hint"))
            check(wait(lambda: has(B, T("Подсказка 1 из 3", "Hint 1 of 3"))), "hint shown on the player's phone")
            cat = app(tv, "G.P[G.seq[1]].card.c")
            check(has(B, cat), "first hint is the category (%s)" % cat)
            check(not phone_has_card(B, cards["Борис"]), "the hint never shows the card itself")
            pshot(B, "p07-hint")
            check(app(tv, "G.P[G.seq[1]].hints") == 1, "hint counted")

            # show again from the TV
            ok(tv, "pt-" + pid_of(tv, "Вика"))
            check(wait(lambda: tv.evaluate("() => TV.dialogOpen()")), "OK on a player opens the player menu")
            shot(tv, "12-player-menu")
            check(not any(contains_word(tv_text(tv), c) for c in cards.values()), "player menu shows no card")
            dialog_pick(tv, T("Показать ещё раз", "Show again"))
            check(wait(lambda: has(C, T("Подними телефон ко лбу", "Raise your phone to your forehead"))), "«Показать ещё раз»: that phone asks to raise first")
            check(not phone_has_card(C, cards["Вика"]), "…card not yet on it")
            check(word_on(A) is None and word_on(D) is None, "other phones stay hidden")
            check(wait(lambda: word_on(C) == cards["Вика"], 6), "then shows the card")
            shot(tv, "13-show-again")
            check(tv_secret_leaks(tv) == [], "TV shows no card while a phone shows it")
            wait_hidden(tv, C, "and hides it again")
            check(not phone_has_card(C, cards["Вика"]), "hidden again (DOM)")

            # show again requested from the phone itself
            check(wait(lambda: has(D, T("Покажите меня ещё раз", "Show me to them again"))), "phone offers «Покажите меня ещё раз»")
            tap_opt(D, T("Покажите меня ещё раз", "Show me to them again"))
            check(wait(lambda: has(D, T("Подними телефон ко лбу", "Raise your phone to your forehead"))), "phone request: raise prompt")
            check(wait(lambda: word_on(D) == cards["Гоша"], 6), "phone request: card shown")
            D.reload()
            check(wait(lambda: word_on(D) == cards["Гоша"], 4), "phone reloaded during the show: same player, card back on the forehead")
            wait_hidden(tv, D, "phone request: hidden after the show time")

            # «напомнить, кто …» from another phone
            tap_opt(A, T("Напомнить, кто Борис", "Remind me who Борис is"))
            check(wait(lambda: word_on(B) == cards["Борис"], 7), "«Напомнить, кто Борис» from Аня's phone shows Борис's card on his phone")
            wait_hidden(tv, B, "and hides it")

            # correct guess with votes
            check(wait(lambda: has(B, T("Я знаю, кто я!", "I know who I am!"))), "turn player can claim")
            tap_opt(B, T("Я знаю, кто я!", "I know who I am!"))
            check(wait(lambda: app(tv, "G.verify && G.verify.pid") == pid_of(tv, "Борис")), "claim opens the check")
            check(wait(lambda: has(B, T("Говори вслух", "Say out loud"))), "claimant is asked to say it aloud")
            check(wait(lambda: has(A, T("Угадано?", "Did they get it?")) and has(A, cards["Борис"])), "voters see the claimant's card to check it")
            check(not phone_has_card(B, cards["Борис"]), "the claimant's own phone still does not have the card")
            check(tv_secret_leaks(tv) == [], "TV does not show the card while checking")
            shot(tv, "14-verify")
            pshot(A, "p08-vote")
            pshot(B, "p09-say-it")
            explore(tv, "verify")
            tap_opt(A, T("Да, угадано", "Yes, got it"))
            tv.wait_for_timeout(300)
            check(app(tv, "G.verify !== null"), "one vote of three does not decide")
            tap_opt(C, T("Да, угадано", "Yes, got it"))
            check(wait(lambda: app(tv, "G.P[G.seq[1]].done") == "guessed"), "majority «да» → guessed")
            check(app(tv, "G.P[G.seq[1]].pts") == 3, "points: 4 players → 4, minus 1 hint = 3 (got %s)" % app(tv, "G.P[G.seq[1]].pts"))
            check(wait(lambda: has(B, T("Верно!", "Correct!")) and has(B, cards["Борис"])), "now the player sees their card")
            check(wait(lambda: contains_word(tv_text(tv), cards["Борис"])), "and the TV reveals it")
            shot(tv, "15-reveal")
            pshot(B, "p10-right")
            check(tv_secret_leaks(tv) == [], "only the guessed card is on the TV")
            check(wait(lambda: app(tv, "G.turn") == pid_of(tv, "Вика")), "turn moves on after the guess")

            # wrong guess
            check(wait(lambda: has(C, T("Я знаю, кто я!", "I know who I am!"))), "Вика's turn")
            tap_opt(C, T("Я знаю, кто я!", "I know who I am!"))
            check(wait(lambda: has(A, T("Угадано?", "Did they get it?"))), "vote asked")
            tap_opt(A, T("Нет, мимо", "No, wrong"))
            tap_opt(D, T("Нет, мимо", "No, wrong"))
            check(wait(lambda: app(tv, "G.verify === null") and app(tv, "G.turn") == pid_of(tv, "Гоша")), "majority «нет» → turn passes")
            check(app(tv, "G.P[G.seq[2]].done") == "", "wrong guess: still guessing")
            check(wait(lambda: has(C, T("Не угадано", "Not quite"))), "phone says it was wrong")
            check(not phone_has_card(C, cards["Вика"]), "wrong guess does not reveal the card")
            shot(tv, "16-wrong")

            # host confirms on the TV during a check (GREEN)
            check(wait(lambda: has(D, T("Я знаю, кто я!", "I know who I am!"))), "Гоша's turn")
            tap_opt(D, T("Я знаю, кто я!", "I know who I am!"))
            check(wait(lambda: app(tv, "G.verify && G.verify.pid") == pid_of(tv, "Гоша")), "claim")
            tv.evaluate("() => TV.press(TV.KEY.GREEN)")
            check(wait(lambda: app(tv, "G.P[G.seq[3]].done") == "guessed"), "GREEN during a check = host says «угадано»")
            check(app(tv, "G.P[G.seq[3]].pts") == 3, "second guesser gets 3")

            # late joiner
            E = join(browser, "Дима")
            check(wait(lambda: app(tv, "G.seq.length") == 5), "late joiner is added to the round")
            ecard = card_of(tv, "Дима")
            check(ecard and ecard not in cards.values(), "late joiner gets a fresh card")
            check(wait(lambda: has(E, T("Подними телефон ко лбу", "Raise your phone to your forehead")), 6), "late joiner is asked to raise the phone")
            check(wait(lambda: word_on(E) == ecard, 7), "late joiner's card is shown")
            wait_hidden(tv, E, "and hidden")

            # phone reload keeps identity and state
            did = pid_of(tv, "Гоша")
            D.reload()
            check(wait(lambda: has(D, T("Угадано", "Guessed")) and has(D, cards["Гоша"])), "reloaded phone is the same player with the same state")
            check(pid_of(tv, "Гоша") == did and app(tv, "G.seq.length") == 5, "no duplicate player after reload")
            A.reload()
            check(wait(lambda: has(A, T("Ходит", "Turn:")) or has(A, T("Твой ход", "Your turn"))), "reloaded guessing phone gets its hidden view")
            check(not phone_has_card(A, cards["Аня"]), "…without the card")

            # TV reload → resume
            turn_before = app(tv, "G.turn")
            tv.reload()
            check(wait(lambda: tv.locator('[data-id="resume"]').count() == 1), "after a TV reload the home offers «Продолжить игру»")
            check(focus_id(tv) == "resume", "…focused")
            shot(tv, "17-home-resume")
            wait(lambda: tv.evaluate("() => WhoApp.hub().usable"))
            tv.keyboard.press("Enter")
            check(wait(lambda: screen(tv) == "game" and app(tv, "G.phase") == "play"), "resumed into the round")
            check(tv.evaluate("() => WhoApp.hub().code") == CODE[0], "same room code after reload")
            check(app(tv, "G.turn") == turn_before and app(tv, "G.seq.length") == 5, "turn and players kept")
            check(app(tv, "G.P[G.seq[1]].pts") == 3, "points kept")
            check(wait(lambda: has(A, T("Ходит", "Turn:")) or has(A, T("Твой ход", "Your turn"))), "phones are back in the round")

            # kick the late joiner
            ok(tv, "pt-" + pid_of(tv, "Дима"))
            dialog_pick(tv, T("Удалить из игры", "Remove from the game"))
            dialog_pick(tv, T("Удалить", "Remove"))
            check(wait(lambda: app(tv, "G.seq.length") == 4), "kick removes the player from the round")
            check(wait(lambda: E.locator("#name").is_visible() or E.locator("#code").is_visible()), "kicked phone returns to the join screen")

            # end the round: host confirms the rest
            ok(tv, "pt-" + pid_of(tv, "Аня"))
            dialog_pick(tv, T("Угадано! (без проверки)", "Got it! (no vote)"))
            check(wait(lambda: app(tv, "G.P[G.seq[0]].done") == "guessed"), "host can confirm a guess without a vote")
            tv.wait_for_timeout(500)
            ok(tv, "pt-" + pid_of(tv, "Вика"))
            dialog_pick(tv, T("Сдаётся", "Gives up"))
            check(wait(lambda: screen(tv) == "result", 9), "everybody done → result screen")
            shot(tv, "18-result")
            explore(tv, "result")
            clean(tv, "result")
            txt = tv_text(tv)
            check(all(contains_word(txt, c) for c in cards.values()), "result reveals every card")
            check(wait(lambda: has(B, T("место", "place"))), "phones show the place")
            pshot(B, "p11-over")
            rows = app(tv, "WhoApp.state() && Who.standings(G).map(r => r.name + ':' + r.pts)")
            check(rows[0].split(":")[1] in ("3",), "standings sorted (%s)" % rows)

            # another round: new cards, same room, totals kept — chosen on the phones (1.0.1)
            tv.evaluate("() => WhoApp.setShowLead(2)")
            lab = lambda p: p.evaluate("() => Array.from(document.querySelectorAll('#view .nextbox .btn')).map(b => b.childNodes[0].textContent)")
            check(wait(lambda: lab(B) == [T("Ещё раунд", "One more round"), T("Меню", "Menu")]), "result: «Ещё раунд» / «Меню» on the phones (no settings)")
            pshot(B, "p11b-over-choices")
            for p in (A, B, C, D):
                if screen(tv) == "game":
                    break
                if len(lab(p)) == 2:
                    p.locator("#view .nextbox .btn").nth(0).tap(); time.sleep(0.5)
            check(wait(lambda: screen(tv) == "game" and app(tv, "G.round") == 2), "«Ещё раунд» → round 2")
            cards2 = {n: card_of(tv, n) for n in ["Аня", "Борис", "Вика", "Гоша"]}
            check(not (set(cards2.values()) & set(cards.values())), "no card repeats in the next round")
            check(app(tv, "G.P[G.seq[1]].total") == 3, "totals carried over")
            check(wait(lambda: app(tv, "G.phase") == "play", 15), "round 2 dealt and started")
            # pause → end round
            tv.keyboard.press("Escape")
            check(wait(lambda: tv.evaluate("() => TV.dialogOpen()")), "Back opens the pause menu")
            shot(tv, "19-pause")
            dialog_pick(tv, T("Закончить раунд", "End the round"))
            check(wait(lambda: screen(tv) == "result"), "pause → end round → result")

            # --------------------------------------------------------- free-for-all, endless
            ok(tv, "lobby")
            check(wait(lambda: screen(tv) == "lobby"), "«Настройки» returns to the lobby")
            ok(tv, "opt-mode")
            check(tv.evaluate("() => WhoApp.prefs().cfg.mode") == "free", "mode → «Все сразу»")
            ok(tv, "opt-rules")
            ok(tv, "opt-endless")
            check(tv.evaluate("() => WhoApp.prefs().cfg.endless") is True, "endless on")
            shot(tv, "20-rules-free")
            tv.keyboard.press("Escape")
            wait(lambda: screen(tv) == "lobby")
            shot(tv, "21-lobby-free")
            ok(tv, "start")
            check(wait(lambda: app(tv, "G.phase") == "play" and G_mode(tv) == "free", 18), "free round starts")
            check(app(tv, "G.turn") is None, "no turns in free mode")
            check(wait(lambda: has(C, T("Спрашивай!", "Ask away!"))), "everybody's phone says «Спрашивай!»")
            pshot(C, "p12-free")
            shot(tv, "22-play-free")
            explore(tv, "play-free")
            first = card_of(tv, "Вика")
            tap_opt(C, T("Я знаю, кто я!", "I know who I am!"))
            check(wait(lambda: app(tv, "G.verify && G.verify.pid") == pid_of(tv, "Вика")), "anyone may claim in free mode")
            for p in (A, B, D):
                if not app(tv, "G.verify"):
                    break               # a majority (2 of 3) may already have decided before the third phone taps
                tap_opt(p, T("Да, угадано", "Yes, got it"))
            check(wait(lambda: app(tv, "G.guessed") == 1), "guessed")
            check(app(tv, "G.P[G.seq[2]].pts") == 3, "endless: 3 points per card")
            second = card_of(tv, "Вика")
            check(second != first and app(tv, "G.P[G.seq[2]].done") == "", "endless: a new card right away")
            check(wait(lambda: word_on(C) == second, 12), "new card is shown on the forehead after the reveal")
            wait_hidden(tv, C, "and hidden")
            check(wait(lambda: has(C, T("Угадано карточек: 1", "Cards guessed: 1"))), "phone counts the cards guessed")
            ok(tv, "end")
            dialog_pick(tv, T("Закончить", "End it"))
            check(wait(lambda: screen(tv) == "result"), "host ends an endless round")
            shot(tv, "23-result-free")

            # --------------------------------------------------------- quick round, 2 teams
            ok(tv, "lobby")
            wait(lambda: screen(tv) == "lobby")
            ok(tv, "opt-mode")
            check(tv.evaluate("() => WhoApp.prefs().cfg.mode") == "quick", "mode → «Быстрый раунд»")
            ok(tv, "opt-main")
            check(tv.evaluate("() => WhoApp.prefs().cfg.teams") == 2, "teams: 2")
            shot(tv, "24-lobby-quick")
            ok(tv, "start")
            check(wait(lambda: screen(tv) == "game" and app(tv, "G.quick && G.quick.phase") == "ready"), "quick round: ready screen")
            check(app(tv, "G.quick.teams.map(t => t.ids.length).join()") == "2,2", "4 players split 2+2")
            shot(tv, "25-quick-ready")
            explore(tv, "quick-ready")
            clean(tv, "quick-ready")
            phones = {"Аня": A, "Борис": B, "Вика": C, "Гоша": D}
            names = {app(tv, "G.P[%r].name" % pid): pid for pid in app(tv, "G.seq")}
            g = app(tv, "WhoApp.state() && Who.quickGuesser(G, G.quick.n)")
            gname = app(tv, "G.P[%r].name" % g["pid"])
            mate = [n for n in phones if n != gname and app(tv, "G.P[%r].team" % names[n]) == g["team"]][0]
            opp = [n for n in phones if app(tv, "G.P[%r].team" % names[n]) != g["team"]][0]
            G_ = phones[gname]
            check(wait(lambda: has(G_, T("Ты угадываешь!", "You're guessing!"))), "guesser's phone offers «Готов»")
            check(wait(lambda: has(phones[opp], T("Ходит команда", "is playing"))), "opponents are told whose turn it is")
            tap_opt(G_, T("Готов, поехали!", "Ready, let's go!"))
            check(wait(lambda: has(G_, T("Подними телефон ко лбу", "Raise your phone to your forehead"))), "guesser: raise prompt with countdown")
            check(wait(lambda: app(tv, "G.quick.phase") == "turn", 8), "turn starts after the countdown")
            w1 = app(tv, "G.quick.turn.card.t")
            check(wait(lambda: word_on(G_) == w1), "the word is on the guesser's forehead")
            check(wait(lambda: word_on(phones[mate]) == w1), "and on the teammate's phone")
            check(word_on(phones[opp]) is None and not phone_has_card(phones[opp], w1), "not on the opponents' phones")
            check(not contains_word(tv_text(tv), w1), "the TV never shows the word during the turn")
            shot(tv, "26-quick-turn")
            pshot(G_, "p13-quick-forehead")
            pshot(phones[mate], "p14-quick-explainer")
            tap_action(phones[mate], 0)
            check(wait(lambda: app(tv, "G.quick.turn.words.length") == 1), "✓ from the teammate's phone")
            w2 = app(tv, "G.quick.turn.card.t")
            check(wait(lambda: word_on(G_) == w2), "next word")
            tap_action(G_, 1)
            check(wait(lambda: app(tv, "G.quick.turn.words.length") == 2), "skip from the guesser's phone")
            tv.keyboard.press("Enter")
            check(wait(lambda: app(tv, "G.quick.turn.words.length") == 3), "OK on the remote = угадано")
            tv.keyboard.press("ArrowRight")
            check(wait(lambda: app(tv, "G.quick.turn.words.length") == 4), "▶ on the remote = пропуск")
            check(app(tv, "G.quick.turn.words.map(w => w.ok ? 1 : 0).join('')") == "1010", "marks recorded in order")
            tv.evaluate("() => { WhoApp.state().quick.turn.endsAt = Date.now() + 300; }")
            check(wait(lambda: app(tv, "G.quick.phase") == "review"), "time up → review")
            check(wait(lambda: has(G_, T("Время вышло", "Time is up"))), "phones say time is up")
            shot(tv, "27-quick-review")
            explore(tv, "review")
            clean(tv, "review")
            ok(tv, "rv-1")
            check(app(tv, "G.quick.turn.words[1].ok") is True, "review: a skipped word can be corrected to ✓")
            label = tv.inner_text('[data-id="q-next"]').strip()
            check(wait(lambda: sum(1 for p in phones.values() if lab(p) == [label]) >= 3), "review: «%s» on the phones" % label)
            for p in phones.values():
                if app(tv, "G.quick.phase") != "review":
                    break
                if lab(p) == [label]:
                    p.locator("#view .nextbox .btn").tap(); time.sleep(0.5)
            check(wait(lambda: app(tv, "G.quick.phase") == "ready" and app(tv, "G.quick.n") == 1), "next turn")
            check(app(tv, "G.quick.teams[%d].score" % g["team"]) == 3, "team scored 3")
            # play the remaining turns quickly from the remote
            for _ in range(3):
                wait(lambda: app(tv, "G.quick.phase") == "ready")
                ok(tv, "q-go")
                check(wait(lambda: app(tv, "G.quick.phase") == "turn", 8), "turn %d starts from the remote" % (app(tv, "G.quick.n") + 1))
                tv.keyboard.press("Enter")
                wait(lambda: app(tv, "G.quick.turn.words.length") == 1)
                tv.evaluate("() => { WhoApp.state().quick.turn.endsAt = Date.now() + 200; }")
                wait(lambda: app(tv, "G.quick.phase") == "review")
                ok(tv, "q-next")
            check(wait(lambda: screen(tv) == "result"), "after every player guessed once → result")
            shot(tv, "28-result-quick")
            clean(tv, "result-quick")
            check(T("Побеждает команда", "wins") in tv_text(tv) or T("Ничья", "draw") in tv_text(tv), "team result shown")
            check(app(tv, "G.quick.teams.map(t => t.score).reduce((a, b) => a + b)") == 6, "team scores add up (3 + 1 + 1 + 1)")

            # back to the lobby; close
            tv.keyboard.press("Escape")
            check(wait(lambda: screen(tv) == "lobby"), "Back from the result → lobby")
            check(wait(lambda: has(A, T("Смотри на экран", "Watch the TV"))), "phones back to the lobby view")
            check(errors == [], "no console errors %s" % errors[:5])
            browser.close()
    finally:
        stop_hub(hub)
    print("\n%d checks passed" % len(passed))


def G_mode(tv):
    return app(tv, "G.cfg.mode")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        print("console errors so far:", errors[:8])
        raise
