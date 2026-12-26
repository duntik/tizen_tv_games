#!/usr/bin/env python3
"""Phone party mode, end to end, against a real local hub.   python3 tests/test_party.py

Starts party/server.py on 127.0.0.1:8952 (temporary state, no packs), opens the TV page
from file:// (keyboard only) and emulated iPhones with touch, and plays a full 10-round game:
early reveal, auto reveal when everybody answered, timer expiry, phone reload mid-round,
late joiner, a player leaving, TV reload + resume, final podium, play again, abort, close."""
import os, signal, subprocess, sys, tempfile, time, urllib.request
from playwright.sync_api import sync_playwright
from common import *

PORT = 8952
HUB = "http://127.0.0.1:%d" % PORT
# player names typed on the phones, in the language under test
P1, P2, P3, P4 = ("Anna", "Ben", "Vera", "George") if EN else ("Аня", "Борис", "Вера", "Гоша")
PARTY = ROOT.parent / "party"
errors = []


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


def start_hub(tmp):
    p = subprocess.Popen([sys.executable, str(PARTY / "server.py"), "--host", "127.0.0.1", "--port", str(PORT),
                          "--state", os.path.join(tmp, "state.json"), "--no-packs"],
                         stdout=open(os.path.join(tmp, "hub.log"), "w"), stderr=subprocess.STDOUT)
    for _ in range(60):
        try:
            urllib.request.urlopen(HUB + "/health", timeout=0.5).read()
            return p
        except Exception:
            time.sleep(0.1)
    raise RuntimeError("hub did not start")


def tv_round(tv):
    r = tv.evaluate("""() => { const root = TV.current().root;
        return { names: Array.from(root.querySelectorAll('.hl-slot:not(.is-out) .hl-name')).map(e => e.textContent),
                 eyebrow: root.querySelector('.hl-q .tv-eyebrow').textContent, chip: root.querySelector('.tv-header-right .tv-chip').textContent }; }""")
    cat = BY_TITLE[r["eyebrow"].split(" · ")[0]]
    vals = {it["name"]: it["v"] for it in cat["items"]}
    a, b = r["names"][0], r["names"][-1]
    r.update(cat=cat, a=a, b=b, right=0 if vals[b] > vals[a] else 1)       # index of the right button on the phone
    return r


def board(tv):
    return tv.evaluate("""() => Array.from(TV.current().root.querySelectorAll('.hl-row')).map(r => ({
        name: (r.querySelector('.hl-row-name') || {}).textContent, mark: (r.querySelector('.hl-row-mark') || {}).textContent,
        score: Number((r.querySelector('.hl-row-score') || {}).textContent), delta: (r.querySelector('.hl-row-delta') || {}).textContent || '',
        off: r.classList.contains('is-off') }))""")


def phone_ready(p, n=2):
    return p.locator(".opts .btn:not(:disabled)").count() == n


def tap(p, i):
    p.locator(".opts .btn").nth(i).tap()


def revealed(tv):
    return tv.evaluate("() => { const b = TV.current().root.querySelector('[data-id=next]'); return !!b && b.textContent !== %s; }" % json.dumps(T('Показать ответ', 'Show the answer')))


def wait_question(tv, phones, rnd):
    check(wait(lambda: (T("Раунд %d из 10") % rnd) in tv_round(tv)["chip"] and not revealed(tv)), "TV asks round %d" % rnd)
    check(wait(lambda: all(phone_ready(p) for p in phones)), "round %d: every connected phone shows two live buttons" % rnd)
    tv.wait_for_timeout(650)          # let the slide finish so names are final
    return tv_round(tv)


def main():
    tmp = tempfile.mkdtemp(prefix="hl-party-")
    hub = start_hub(tmp)
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            iphone = pw.devices["iPhone 13"]
            profile = tempfile.mkdtemp(prefix='hl-tv-')
            ctx, tv = tv_app(pw, profile, hub=HUB, errors=errors)

            print("== hub present: mode available")
            check(wait(lambda: T("Каждый отвечает") in t(tv, "[data-id=party] .tv-tile-sub")), "home: phone mode is available when the hub answers")
            check(not tv.evaluate("() => document.querySelector('[data-id=party]').classList.contains('is-off')"), "the tile is not dimmed")
            shot(tv, "30-home-hub-available")
            key(tv, "down"); key(tv, "down"); key(tv, "Enter", 500)
            check(screen(tv) == "party", "OK opens the lobby")
            check(wait(lambda: len(t(tv, ".hl-code")) == 4), "a 4-character room code is shown")
            code = t(tv, ".hl-code")
            check(tv.evaluate("() => { const s = TV.current().root.querySelector('.hl-qr svg'); return !!s && s.getBoundingClientRect().width >= 370; }"), "QR code is drawn at 380 px")
            check(wait(lambda: T("Сервер на связи") in t(tv, ".tv-header-right")), "lobby shows the hub as connected")
            tidy(tv, "lobby (empty)"); explore(tv, "lobby (empty)")
            shot(tv, "31-lobby-empty")
            key(tv, "Enter", 300)
            check(screen(tv) == "party", "start with no players does nothing but explain")

            print("== three phones join")
            names = [P1, P2, P3]
            pctx = [browser.new_context(**iphone) for _ in names]
            phones = [c.new_page() for c in pctx]
            for p, n in zip(phones, names):
                p.goto("%s/?r=%s" % (HUB, code)); p.fill("#name", n); p.tap("#go")
            check(wait(lambda: tv.evaluate("() => TV.current().root.querySelectorAll('.hl-player').length") == 3), "TV lobby shows 3 players")
            check(wait(lambda: all(p.locator(".lobby").count() == 1 for p in phones)), "all phones show the waiting view")
            tidy(tv, "lobby"); explore(tv, "lobby")
            tv.wait_for_timeout(2600)       # let the "connect a phone first" toast go away
            shot(tv, "32-lobby-players"); phones[0].screenshot(path=str(SHOTS / "33-phone-lobby.png"))
            key(tv, "right"); key(tv, "Enter", 300)
            check(T("Население стран") in t(tv, "[data-id=cat]"), "OK on «Тема» cycles the theme", t(tv, "[data-id=cat]"))
            for _ in range(8):
                key(tv, "Enter", 200)
            check(T("Всё подряд") in t(tv, "[data-id=cat]"), "…and wraps back to «Всё подряд»")
            key(tv, "left")
            check(T("Начать игру") in focus_text(tv), "focus on «Начать игру»")
            key(tv, "Enter", 600)
            check(screen(tv) == "pgame", "the game starts")

            print("== round 1: one right, one wrong, one silent; host reveals early")
            r = wait_question(tv, phones, 1)
            tidy(tv, "party question"); explore(tv, "party question")
            text = phones[0].inner_text("#view")
            check(r["a"] in text and r["b"] in text, "phone prompt names both items", text)
            check(r["cat"]["hi"] in phones[0].locator(".opts .btn").nth(0).inner_text() and r["cat"]["lo"] in phones[0].locator(".opts .btn").nth(1).inner_text(), "phone buttons use the theme's words (▲ %s / ▼ %s)" % (r["cat"]["hi"], r["cat"]["lo"]))
            check(not phones[0].locator("#timer").is_hidden(), "phone shows the countdown")
            shot(tv, "34-party-question"); phones[0].screenshot(path=str(SHOTS / "35-phone-question.png"))
            tap(phones[0], r["right"]); tap(phones[1], 1 - r["right"])
            check(wait(lambda: sum(1 for x in board(tv) if x["mark"] == "●") == 2), "TV marks who has answered (2 of 3)")
            check(not revealed(tv), "no reveal while one player is still thinking")
            shot(tv, "36-party-two-answered")
            key(tv, "Enter", 300)
            check(wait(lambda: revealed(tv)), "OK on «Показать ответ» reveals early")
            tv.wait_for_timeout(1200)
            b = {x["name"]: x for x in board(tv)}
            check(100 <= b[P1]["score"] <= 150 and b[P1]["mark"] == "✓" and b[P1]["delta"].startswith("+"), "right answer: 100 + speed bonus (%s)" % b[P1]["score"])
            check(b[P2]["score"] == 0 and b[P2]["mark"] == "✕" and b[P3]["score"] == 0 and b[P3]["mark"] == "–", "wrong answer and no answer score 0")
            check(board(tv)[0]["name"] == P1, "scoreboard is sorted")
            check(wait(lambda: T("Верно", "Correct") in phones[0].inner_text("#view") and "+" in phones[0].inner_text("#view")), "phone of the right player: «Верно» and points")
            check(wait(lambda: T("Неверно") in phones[1].inner_text("#view")), "phone of the wrong player: «Неверно»")
            check(wait(lambda: T("Нет ответа") in phones[2].inner_text("#view")), "silent phone: «Нет ответа»")
            tidy(tv, "party reveal"); shot(tv, "37-party-reveal")
            phones[0].screenshot(path=str(SHOTS / "38-phone-reveal-right.png")); phones[1].screenshot(path=str(SHOTS / "39-phone-reveal-wrong.png"))
            scores = {n: b[n]["score"] for n in names}

            # 1.0.1: «Дальше» on the phones too; 2 of 3 move on
            lab = lambda p: p.evaluate("() => Array.from(document.querySelectorAll('#view .nextbox .btn')).map(b => b.childNodes[0].textContent)")
            check(wait(lambda: all(lab(p) == [T("Дальше", "Next")] for p in phones)), "every phone has «Дальше»")
            check(wait(lambda: T("С телефонов: 0 из 2", "From phones: 0 of 2") in t(tv, ".hl-pg-next")), "TV: «С телефонов: 0 из 2» under the button")
            phones[0].screenshot(path=str(SHOTS / "39b-phone-reveal-next.png"))
            phones[0].locator("#view .nextbox .btn").tap()
            check(wait(lambda: T("С телефонов: 1 из 2", "From phones: 1 of 2") in t(tv, ".hl-pg-next")), "TV: «1 из 2»")
            tidy(tv, "party reveal vote"); shot(tv, "37b-party-reveal-vote")

            print("== round 2: a phone reloads mid-round; reveal happens by itself when all answered")
            phones[1].locator("#view .nextbox .btn").tap()
            r = wait_question(tv, phones, 2)
            tap(phones[0], r["right"])
            phones[1].reload()
            check(wait(lambda: phone_ready(phones[1])), "reloaded phone is the same player and sees the question again")
            check(tv.evaluate("() => TV.current().root.querySelectorAll('.hl-row').length") == 3, "no duplicate player after the reload")
            phones[0].reload()
            check(wait(lambda: phones[0].locator(".opts .btn:disabled").count() == 2), "a phone that already answered stays locked after a reload")
            tap(phones[1], r["right"]); tap(phones[2], r["right"])
            check(wait(lambda: revealed(tv), 4), "all three answered -> TV reveals without any key")
            tv.wait_for_timeout(1200)
            b = {x["name"]: x for x in board(tv)}
            check(all(b[n]["score"] >= scores[n] + 100 for n in names), "all three scored; the reloaded phone's answer counted")
            scores = {n: b[n]["score"] for n in names}

            print("== round 3: a late joiner")
            key(tv, "Enter", 300)
            r = wait_question(tv, phones, 3)
            late_ctx = browser.new_context(**iphone); late = late_ctx.new_page()
            late.goto("%s/?r=%s" % (HUB, code)); late.fill("#name", P4); late.tap("#go")
            check(wait(lambda: phone_ready(late)), "late joiner gets the current question at once")
            check(wait(lambda: len(board(tv)) == 4), "TV scoreboard grows to 4")
            for p in phones + [late]:
                tap(p, r["right"])
            check(wait(lambda: revealed(tv), 4), "reveal after all four answered")
            tv.wait_for_timeout(1200)
            b = {x["name"]: x for x in board(tv)}
            check(100 <= b[P4]["score"] <= 150, "the late joiner scores from the round he joined (%s)" % b[P4]["score"])
            shot(tv, "40-party-four-players")
            phones.append(late); names.append(P4)

            print("== round 4: a player leaves; the rest are not held up")
            key(tv, "Enter", 300)
            r = wait_question(tv, phones, 4)
            pctx[2].close()
            check(wait(lambda: any(x["name"] == P3 and x["off"] for x in board(tv)), 6), "TV dims the player who went offline")
            live = [phones[0], phones[1], phones[3]]
            for p in live:
                tap(p, 1 - r["right"])
            check(wait(lambda: revealed(tv), 4), "reveal once every ONLINE player answered")
            tv.wait_for_timeout(1200)
            check("0/3" in t(tv, ".hl-pg-timer"), "TV sums up: 0 of 3 right", t(tv, ".hl-pg-timer"))
            shot(tv, "41-party-all-wrong-one-offline")

            print("== round 5: nobody answers; the timer ends the round")
            key(tv, "Enter", 300)
            r = wait_question(tv, live, 5)
            t0 = time.time()
            check(wait(lambda: tv.evaluate("() => TV.current().root.querySelector('.tv-num').classList.contains('is-urgent')"), 14), "timer turns urgent in the last seconds")
            shot(tv, "42-party-timer-urgent")
            check(wait(lambda: revealed(tv), 9), "reveal when the 15 s run out (%.0f s)" % (time.time() - t0))
            tv.wait_for_timeout(1100)
            check(T("никто не ответил") in t(tv, ".hl-pg-timer"), "TV says nobody answered")
            check(wait(lambda: T("Время вышло") in live[0].inner_text("body") or T("Нет ответа") in live[0].inner_text("body")), "phones show the time-out")
            before = {x["name"]: x["score"] for x in board(tv)}

            print("== round 6: the TV app restarts mid-question and resumes")
            key(tv, "Enter", 300)
            r = wait_question(tv, live, 6)
            tap(live[0], r["right"])
            ctx.close()                     # the TV app is killed mid-question and started again
            ctx, tv = tv_app(pw, profile, hub=HUB, errors=errors)
            check(wait(lambda: T("незаконченная") in t(tv, "[data-id=party] .tv-tile-sub")), "home offers to continue the unfinished game",
                  [t(tv, "[data-id=party] .tv-tile-sub"), tv.evaluate("() => JSON.stringify(TV.store.get('party', null)).slice(0, 200)"), tv.evaluate("() => Object.keys(localStorage).join(',')")])
            shot(tv, "43-home-unfinished-game")
            key(tv, "down"); key(tv, "down"); key(tv, "Enter", 500)
            check(wait(lambda: t(tv, ".hl-code") == code), "the same room (same code) is resumed")
            check(wait(lambda: T("Продолжить · раунд 6 из 10") in t(tv, "[data-id=start]")), "lobby offers «Продолжить · раунд 6 из 10»")
            check(wait(lambda: tv.evaluate("() => TV.current().root.querySelectorAll('.hl-player').length") == 4), "players are still in the room")
            tidy(tv, "lobby resume"); explore(tv, "lobby resume"); shot(tv, "44-lobby-resume")
            key(tv, "Enter", 600)
            r = wait_question(tv, live, 6)
            now = {x["name"]: x["score"] for x in board(tv)}
            check(now == before, "scores survived the TV restart", [before, now])
            for p in live:
                tap(p, r["right"])
            check(wait(lambda: revealed(tv), 4), "the repeated round 6 completes")
            tv.wait_for_timeout(1100)

            print("== rounds 7-10 and the podium")
            for rnd in range(7, 11):
                key(tv, "Enter", 300)
                r = wait_question(tv, live, rnd)
                tap(live[0], r["right"]); live[0].wait_for_timeout(200)
                tap(live[1], r["right"] if rnd % 2 else 1 - r["right"])
                tap(live[2], 1 - r["right"])
                check(wait(lambda: revealed(tv), 4), "round %d revealed" % rnd)
                tv.wait_for_timeout(1100)
            check(T("Итоги") in t(tv, "[data-id=next]"), "after round 10 the button says «Итоги»")
            final = {x["name"]: x["score"] for x in board(tv)}
            key(tv, "Enter", 600)
            check(screen(tv) == "pfinal", "podium screen")
            pod = tv.evaluate("() => Array.from(TV.current().root.querySelectorAll('.hl-pod')).map(p => [p.className.match(/hl-pod--(\\d)/)[1], p.querySelector('.hl-pod-name').textContent])")
            order = sorted(final, key=lambda n: -final[n])
            check(dict(pod)["1"] == order[0] == P1 and dict(pod)["2"] == order[1] and dict(pod)["3"] == order[2], "podium matches the scores", [pod, final])
            check(order[3] in t(tv, ".hl-rest"), "4th place listed under the podium")
            tidy(tv, "podium"); explore(tv, "podium"); shot(tv, "45-party-podium")
            check(wait(lambda: T("Победа") in live[0].inner_text("#view")), "winner's phone says «Победа!»")
            check(wait(lambda: T("место") in live[2].inner_text("#view")), "other phones show their place")
            live[0].screenshot(path=str(SHOTS / "46-phone-winner.png"))

            print("== play again (voted on the phones), abort, close")
            check(wait(lambda: lab(live[0]) == [T("Сыграть ещё", "Play again"), T("В комнату", "To the room")]), "podium: the two buttons on the phones")
            need = (len(live) + 1) // 2
            for p in live[:need]:
                p.locator("#view .nextbox .btn").nth(0).tap()
            check(wait(lambda: screen(tv) == "pgame"), "«Сыграть ещё» on %d phones starts a new game with the same players" % need)
            r = wait_question(tv, live, 1)
            check(all(x["score"] == 0 for x in board(tv)), "scores are reset")
            key(tv, "Escape", 300)
            check(tv.evaluate("() => TV.dialogOpen()") and T("Прервать") in t(tv, ".tv-dialog-title"), "Back in a party game asks first")
            explore(tv, "party abort dialog"); shot(tv, "47-party-abort-dialog")
            key(tv, "right"); key(tv, "Enter", 500)
            check(screen(tv) == "party", "aborting returns to the lobby")
            check(wait(lambda: all(p.locator(".lobby").count() == 1 for p in live)), "phones go back to the waiting view")
            check(T("Начать игру") in t(tv, "[data-id=start]"), "lobby is ready for a new game")
            key(tv, "Escape", 300)
            check(T("Закрыть комнату") in t(tv, ".tv-dialog-title"), "Back in the lobby asks before closing the room")
            key(tv, "Enter", 300)
            check(screen(tv) == "party", "«Остаться» stays")
            key(tv, "Escape", 300); key(tv, "right"); key(tv, "Enter", 500)
            check(screen(tv) == "home", "closing the room returns home")
            check(wait(lambda: all(not p.locator("#join").is_hidden() for p in live)), "phones are told the game is over")
            check(tv.evaluate("() => TV.store.get('party', null)") is None, "no stale room state is kept")

            print("== hub dies while the lobby is open")
            key(tv, "Enter", 500)
            check(wait(lambda: len(t(tv, ".hl-code")) == 4 and t(tv, ".hl-code") != code), "a new room gets a new code")
            hub.send_signal(signal.SIGTERM); hub.wait(timeout=5)
            check(wait(lambda: T("Нет связи") in t(tv, ".tv-header-right"), 20), "lobby reports the lost hub")
            shot(tv, "48-lobby-hub-lost")
            key(tv, "Escape", 300); key(tv, "right"); key(tv, "Enter", 500)
            check(screen(tv) == "home", "Back still leaves the lobby with the hub down")
            key(tv, "up"); key(tv, "up"); key(tv, "Enter", 400)
            check(screen(tv) == "cats", "solo play is still reachable")

            check(not errors, "no console errors on the TV page", errors[:3])
            ctx.close()
            browser.close()
    finally:
        if hub.poll() is None:
            hub.send_signal(signal.SIGTERM)
            try:
                hub.wait(timeout=5)
            except Exception:
                hub.kill()
    print("\nALL %d CHECKS PASSED" % len(passed))


if __name__ == "__main__":
    main()
