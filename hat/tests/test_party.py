#!/usr/bin/env python3
"""«Шляпа» with phones: a local party hub on port 8931, the TV page from file:// and three emulated phones.

    python3 tests/test_party.py

A complete classic game (three rounds) is played through the phones, with a phone reload mid-turn, a late joiner,
a pause, a correction on the review screen, a TV reload (resume), a player leaving, and the hub dying mid-game.
The TV is driven with keyboard events only; phones with touch taps.
"""
import sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import *
from playwright.sync_api import sync_playwright

IPHONE = dict(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
              user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")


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
    return tv.evaluate("() => { const S = HatApp.state(), L = HatApp.live(); return (%s); }" % expr)


def join(ctx, url, name):
    p = ctx.new_page()
    p.goto(url)
    p.fill("#name", name)
    p.tap("#go")
    return p


def pshot(p, name):
    p.wait_for_timeout(300)
    p.screenshot(path=str(SHOTS / (name + ".png")))


def word_on(p):
    return p.locator(".cardbox .word").inner_text().strip() if p.locator(".cardbox .word").count() else None


def act(p, idx, tv):
    """Tap action idx (0 угадано, 1 пропуск, 2 ошибка) and wait until the TV has processed it."""
    n = app(tv, "L.turn ? L.turn.words.length : -1")
    p.locator(".actions .btn").nth(idx).tap()
    assert wait(lambda: app(tv, "L.phase !== 'turn' || L.turn.words.length") != n or app(tv, "L.phase") != "turn"), "tap was not processed"
    wait(lambda: app(tv, "L.phase") != "turn" or (word_on(p) or "").lower() == app(tv, "L.turn.cur"), 5)


def has(p, text):
    """Phone text, case-insensitive (the phone page upper-cases titles with CSS)."""
    return text.lower() in p.inner_text("#app").lower()


def tv_text(tv):
    return tv.evaluate("() => document.querySelector('.tv-stage').innerText.toLowerCase()")


def main():
    SHOTS.mkdir(exist_ok=True)
    subprocess.check_call([sys.executable, str(KIT / "build.py"), "--dev", str(ROOT)], stdout=subprocess.DEVNULL)
    hub = start_hub()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()
            tv_ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
            tv_ctx.add_init_script("window.PARTY_URL = '%s'; window.HAT_TODAY = '%s';" % (HUB, OFF_SEASON))
            tv = tv_ctx.new_page()
            attach(tv, tolerate_hub=True)
            requests = []
            tv.on("request", lambda r: requests.append(r.url))
            tv.goto(URL)
            tv.evaluate("() => localStorage.clear()")
            tv.reload()

            print("hub detected, lobby")
            check(wait(lambda: tv.evaluate("() => HatApp.hub().usable")), "TV finds the hub and opens a room")
            check("Телефоны: можно подключать" in tv.inner_text("[data-hubchip]"), "home chip says phones can join")
            ok(tv, "v-hat")
            check(screen(tv) == "setup", "setup opens")
            ok(tv, "sec-30"); ok(tv, "len-20"); ok(tv, "set-easy")
            ok(tv, "next")
            check(screen(tv) == "lobby", "lobby opens")
            code = tv.evaluate("() => HatApp.hub().code")
            join_url = tv.evaluate("() => HatApp.hub().joinUrl")
            check(len(code) == 4 and tv.inner_text(".join-code") == code, "room code is shown (%s)" % code)
            check(tv.locator(".join-qr svg").count() == 1, "QR code is drawn")
            box = tv.locator(".join-qr").bounding_box()
            check(box["width"] >= 360, "QR is %dpx wide" % box["width"])
            shot(tv, "20-lobby-empty")
            explore(tv, "lobby (hub on)")

            ctxs = [browser.new_context(**IPHONE) for _ in range(3)]
            A = join(ctxs[0], join_url, "Аня")
            B = join(ctxs[1], join_url, "Боря")
            check(wait(lambda: A.locator(".opts .btn").count() == 2 and B.locator(".opts .btn").count() == 2), "phones get the team choice")
            check("Выбирают команду: Аня, Боря" in tv.inner_text(".lobby-wait"), "TV lists players still choosing")
            pshot(A, "30-phone-team-choice")
            A.locator(".opts .btn").nth(0).tap()
            B.locator(".opts .btn").nth(1).tap()
            check(wait(lambda: tv.locator(".lteam").nth(0).locator(".lplayer").count() == 1 and tv.locator(".lteam").nth(1).locator(".lplayer").count() == 1),
                  "TV shows each phone under its team")
            check(wait(lambda: has(A, "Ты в команде «Коты»")), "phone confirms the team and offers to switch")
            pshot(A, "31-phone-team-picked")
            # switch and switch back
            A.locator(".opts .btn").nth(1).tap()
            check(wait(lambda: tv.locator(".lteam").nth(1).locator(".lplayer").count() == 2), "a player can switch team in the lobby")
            wait(lambda: has(A, "Ёжики") and A.locator(".opts .btn:not(:disabled)").count() == 2)
            A.locator(".opts .btn").nth(0).tap()
            check(wait(lambda: tv.locator(".lteam").nth(0).locator(".lplayer").count() == 1), "and switch back")
            shot(tv, "21-lobby-teams")

            print("round 1")
            ok(tv, "start")
            check(screen(tv) == "play" and app(tv, "L.phase") == "intro", "game starts with the round intro")
            check(wait(lambda: has(A, "Объясни словами")), "phones show the round rule")
            tv.keyboard.press("Enter")
            check(app(tv, "L.phase") == "ready" and app(tv, "L.mode") == "phone" and app(tv, "L.explainer.name") == "Аня", "ready: Аня explains on her phone")
            check(wait(lambda: A.locator(".buzz").count() == 1 and has(B, "Объясняет Аня")), "explainer gets «Старт», the other phone is told who explains")
            shot(tv, "22-ready-phone"); pshot(A, "32-phone-start"); pshot(B, "33-phone-other-ready")
            explore(tv, "ready (phone)")
            A.locator(".buzz").tap()
            check(wait(lambda: app(tv, "L.phase") == "turn"), "tapping «Старт» on the phone starts the turn on the TV")
            check(wait(lambda: word_on(A) is not None), "explainer sees a card")
            w1 = word_on(A)
            check(w1.lower() == app(tv, "L.turn.cur"), "card shows the current word (%s)" % w1)
            check(A.locator(".actions .btn").count() == 3, "card has Угадано / Пропуск / Ошибка")
            check(B.locator(".cardbox").count() == 0 and w1.lower() not in B.inner_text("#app").lower(), "the other phone does not get the word")
            check(w1.lower() not in tv_text(tv), "the TV does not show the secret word")
            shot(tv, "23-turn-phone-start"); pshot(A, "34-phone-card"); pshot(B, "35-phone-other-turn")

            act(A, 0, tv); act(A, 0, tv)
            check(tv.inner_text(".turn-count-num") == "2", "TV counts guessed words live")
            check(w1 in tv.inner_text(".trail"), "a guessed word appears on the TV")
            skipped = word_on(A)
            act(A, 1, tv)
            check(skipped.lower() not in tv_text(tv), "a skipped word stays secret on the TV")
            bad = word_on(A)
            act(A, 2, tv)
            check(tv.locator(".trail-item.is-err").count() == 1, "an error is marked on the TV")
            shot(tv, "24-turn-phone-trail")

            print("phone reload mid-turn")
            cur_word = word_on(A)
            A.reload()
            check(wait(lambda: word_on(A) == cur_word), "after a reload the explainer is back on the same card")
            act(A, 0, tv)
            check(app(tv, "L.turn.words.length") == 5 and tv.inner_text(".turn-count-num") == "3", "and can go on (3 guessed)")

            print("late joiner")
            C = join(ctxs[2], join_url, "Вика")
            check(wait(lambda: C.locator(".opts .btn").count() == 2), "a late joiner gets the team choice mid-turn")
            C.locator(".opts .btn").nth(0).tap()
            check(wait(lambda: has(C, "Угадывай")), "and then the live view of the running turn")
            check(tv.evaluate("() => HatApp.roster().players.length") == 3, "roster has 3 players")

            print("pause")
            before = word_on(A)
            tv.keyboard.press("Escape")
            check(tv.evaluate("() => TV.dialogOpen()") and app(tv, "L.paused") is True, "Back pauses the turn")
            left1 = app(tv, "L.timer.left()")
            check(wait(lambda: has(A, "Пауза")), "explainer's phone shows the pause")
            shot(tv, "25-pause-dialog")
            explore(tv, "pause dialog")
            tv.wait_for_timeout(1200)
            check(abs(app(tv, "L.timer.left()") - left1) < 0.05, "timer is frozen while paused")
            tv.keyboard.press("Enter")       # Продолжить
            check(app(tv, "L.paused") is False and not tv.evaluate("() => TV.dialogOpen()"), "resume")
            check(wait(lambda: word_on(A) == before), "the same word comes back on the phone")
            act(A, 0, tv)

            print("time runs out")
            check(wait(lambda: tv.locator(".turn.is-urgent").count() == 1, 30), "last 10 seconds: urgent state")
            shot(tv, "26-turn-phone-urgent", 100)
            last = app(tv, "L.turn.cur")
            check(wait(lambda: app(tv, "L.phase") == "review", 14), "time up -> review screen")
            tw = app(tv, "L.turn.words")
            check(tw[-1]["w"] == last and tw[-1]["res"] == "late", "the word in play when time ran out is marked «не в счёт»")
            check([w["res"] for w in tw] == ["ok", "ok", "skip", "err", "ok", "ok", "late"], "turn log is exact")
            check(tv.inner_text(".review-delta") == "+3", "4 guessed, 1 error with penalty = +3")
            check(wait(lambda: has(A, "Ход окончен") and A.locator(".cardbox").count() == 0), "phones leave the card")
            shot(tv, "27-review")
            explore(tv, "review")
            check(focus_id(tv) == "commit", "review focuses «Записать счёт»")
            # host fixes a mistake: the skipped word was in fact guessed
            goto_id(tv, "w-2"); tv.keyboard.press("Enter"); tv.keyboard.press("Enter"); tv.keyboard.press("Enter")
            check(app(tv, "L.turn.words[2].res") == "ok" and tv.inner_text(".review-delta") == "+4", "OK on a row cycles its result; the sum follows")
            goto_id(tv, "w-6"); tv.keyboard.press("Enter")
            check(app(tv, "L.turn.words[6].res") == "ok" and tv.inner_text(".review-delta") == "+5", "the last word can be granted too")
            tv.keyboard.press("Enter"); tv.keyboard.press("Enter"); tv.keyboard.press("Enter")
            check(app(tv, "L.turn.words[6].res") == "late" and tv.inner_text(".review-delta") == "+4", "and taken back")
            shot(tv, "28-review-edited")
            ok(tv, "commit")
            check(app(tv, "S.scores") == [4, 0] and app(tv, "S.hat.length") == 14, "scores committed; hat: 20 - 5 guessed - 1 error = 14")
            check(last in app(tv, "S.hat") and bad.lower() not in app(tv, "S.hat") and skipped.lower() not in app(tv, "S.hat"), "late word is back in the hat, error word is out, fixed word is out")
            check(app(tv, "L.phase") == "ready" and app(tv, "L.explainer.name") == "Боря", "next turn: the other team, Боря explains")
            check(wait(lambda: B.locator(".buzz").count() == 1), "Боря gets «Старт»")

            print("TV reload = resume")
            tv.reload()
            check(wait(lambda: tv.evaluate("() => HatApp.hub().usable")), "after a TV reload the hub link is back")
            check(tv.evaluate("() => HatApp.hub().code") == code, "same room code (host resume)")
            check(focus_id(tv) == "resume", "home offers «Продолжить игру»")
            shot(tv, "29-home-resume")
            explore(tv, "home (resume)")
            tv.keyboard.press("Enter")
            check(screen(tv) == "play" and app(tv, "S.scores") == [4, 0] and app(tv, "L.phase") == "ready", "game resumed with its score")
            check(wait(lambda: app(tv, "L.explainer && L.explainer.name") == "Боря"), "phones are still attached: Боря explains")
            check(wait(lambda: B.locator(".buzz").count() == 1), "Боря still has «Старт»")

            print("empty the hat")
            tv.keyboard.press("Enter")      # the host may also start the turn with the remote
            check(app(tv, "L.phase") == "turn", "OK on the remote starts a phone turn too")
            seen = []
            while app(tv, "L.phase") == "turn":
                wait(lambda: word_on(B) is not None, 3)
                if app(tv, "L.phase") != "turn":
                    break
                seen.append(word_on(B))
                act(B, 0, tv)
            check(len(seen) == 14 and len(set(seen)) == 14, "Боря went through the 14 remaining words, none twice")
            check(app(tv, "L.phase") == "review" and "Шляпа пуста" in tv.inner_text(".tv-toast"), "hat empty ends the turn early")
            ok(tv, "commit")
            check(app(tv, "S.round") == 1 and app(tv, "L.phase") == "intro" and app(tv, "S.hat.length") == 20, "round 2 starts with all 20 words back")
            check(sorted(app(tv, "S.hat")) == sorted(app(tv, "S.all")), "same words as in round 1")
            shot(tv, "40-intro-round2")
            # 1.1.0: «Поехали!» is on the phones too; a majority starts the round
            lab = lambda p: p.evaluate("() => Array.from(document.querySelectorAll('#view .nextbox .btn')).map(b => b.childNodes[0].textContent)")
            check(wait(lambda: lab(A) == ["Поехали!"] and lab(C) == ["Поехали!"]), "intro: «Поехали!» on the phones")
            check(wait(lambda: "С телефонов: 0 из " in tv.inner_text(".intro")), "intro: the vote line on the TV")
            pshot(A, "35b-phone-intro-next")
            for p in (A, B, C):
                if app(tv, "L.phase") != "intro":
                    break
                p.locator("#view .nextbox .btn").tap(); time.sleep(0.5)
            check(wait(lambda: app(tv, "L.phase") == "ready"), "most phones pressed «Поехали!» -> the turn screen")

            print("round 2: rotation inside the team")
            check(app(tv, "S.teamIdx") == 0 and app(tv, "L.explainer.name") == "Вика", "team «Коты» again: now Вика explains (Аня was last)")
            check(tv.locator("[data-id=other]").count() == 1, "«Другой игрок» is offered when the team has two phones")
            ok(tv, "other")
            check(app(tv, "L.explainer.name") == "Аня", "«Другой игрок» passes the turn to Аня")
            check(wait(lambda: A.locator(".buzz").count() == 1 and C.locator(".buzz").count() == 0), "and the «Старт» button moves to her phone")
            ok(tv, "other")
            check(app(tv, "L.explainer.name") == "Вика", "and back to Вика")
            wait(lambda: C.locator(".buzz").count() == 1)
            C.locator(".buzz").tap()
            wait(lambda: app(tv, "L.phase") == "turn")
            check(has(C, "Покажи без слов"), "card hint follows the round (%s)" % C.inner_text(".cardbox .hint, #view").split("\n")[0])
            pshot(C, "36-phone-card-round2")
            n = 0
            while app(tv, "L.phase") == "turn":
                wait(lambda: word_on(C) is not None, 3)
                if app(tv, "L.phase") != "turn":
                    break
                act(C, 0, tv); n += 1
            check(n == 20, "Вика shows all 20 words")
            check(wait(lambda: lab(A) == ["Записать счёт"]), "review: «Записать счёт» on the phones")
            for p in (A, B, C):
                if app(tv, "L.phase") != "review":
                    break
                p.locator("#view .nextbox .btn").tap(); time.sleep(0.5)
            check(app(tv, "S.scores") == [24, 14] and app(tv, "S.round") == 2, "round 2 scored; round 3 next")
            tv.keyboard.press("Enter")

            print("round 3 and the end")
            check(app(tv, "L.explainer.name") == "Боря", "round 3: Боря")
            B.locator(".buzz").tap()
            wait(lambda: app(tv, "L.phase") == "turn")
            for _ in range(19):
                wait(lambda: word_on(B) is not None, 3)
                act(B, 0, tv)
            wait(lambda: word_on(B) is not None, 3)
            act(B, 1, tv)     # skip the last one: only a skipped word is left -> the turn ends
            check(app(tv, "L.phase") == "review", "when only skipped words are left the turn ends")
            ok(tv, "commit")
            check(app(tv, "S.round") == 2 and app(tv, "S.hat.length") == 1 and app(tv, "L.explainer.name") == "Аня", "one word left in the hat; Аня's turn (rotation after Вика)")
            A.locator(".buzz").tap()
            wait(lambda: word_on(A) is not None, 3)
            act(A, 0, tv)
            ok(tv, "commit")
            check(screen(tv) == "result", "game over -> result screen")
            check(app(tv, "S.scores") == [25, 33], "final score 25 : 33")
            check("Ёжики" in tv.inner_text(".final-title"), "winner is named")
            check(wait(lambda: has(B, "Победа") and has(A, "2-е место") and has(C, "2-е место")), "phones show the final places")
            shot(tv, "41-result-hat", 1000); pshot(B, "37-phone-win"); pshot(A, "38-phone-second")
            explore(tv, "result")
            st = tv.evaluate("() => TV.store.get('stats')")
            check(st["games"] == 1 and st["guessed"] == 59 and st["best"]["ok"] == 20 and st["best"]["who"] == "Вика", "statistics and the turn record are stored (%s)" % st)
            check(tv.evaluate("() => TV.store.get('game', null)") is None, "finished game is no longer offered for resume")
            rec = tv.evaluate("() => TV.store.get('recent', [])")
            check(len(rec) == 20 and sorted(rec) == sorted(app(tv, "S.all")), "the 20 words are remembered as recently seen")

            print("again: a player leaves, then the hub dies")
            ok(tv, "again")
            check(screen(tv) == "play" and app(tv, "S.turnNo") == 0 and app(tv, "S.scores") == [0, 0], "«Ещё раз» starts a fresh game with the same teams")
            check(not set(app(tv, "S.all")) & set(rec), "new hat avoids the words of the previous game")
            tv.keyboard.press("Enter")
            first = app(tv, "L.explainer.name")
            check(first in ("Аня", "Вика"), "team «Коты» explains first (%s)" % first)
            other = "Вика" if first == "Аня" else "Аня"
            ctxs[0 if first == "Аня" else 2].close()
            check(wait(lambda: app(tv, "L.explainer && L.explainer.name") == other, 6), "explainer's phone disappears -> the turn passes to %s" % other)
            stop_hub(hub)
            check(wait(lambda: app(tv, "L.mode") == "tv", 20), "hub dies -> the ready screen falls back to the word on the TV")
            check("Отвернитесь" in tv.inner_text(".turnaway"), "«Отвернитесь!» is shown")
            shot(tv, "42-ready-hub-lost")
            tv.keyboard.press("Enter")
            check(app(tv, "L.phase") == "turn" and tv.locator(".wordcard-word").count() == 1, "the game goes on with the remote")
            tv.keyboard.press("Enter")
            check(app(tv, "L.turn.words.length") == 1, "OK = угадано without the hub")

            bad_req = [u for u in requests if not (u.startswith("file://") or u.startswith(HUB))]
            check(bad_req == [], "TV talked only to the hub (%d requests)" % len(requests))
            check(errors == [], "no console errors on the TV: %s" % errors[:3])
            browser.close()
    finally:
        stop_hub(hub)
    print("\n%d checks passed" % len(passed))


if __name__ == "__main__":
    main()
