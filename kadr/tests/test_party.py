#!/usr/bin/env python3
"""«Кадр» with phones: real hub on 127.0.0.1:8940 (temporary state, pack built from the fake TMDB on 8941), the TV page
from file:// driven by keyboard only, 3-4 emulated iPhones (touch).

    python3 tests/test_party.py

Covers: QR decodes to the join URL, lobby with players, «Угадай фильм» on phones (same options as the TV, no answer in
the phone DOM, speed ranking, early end when everybody answered, phone reveal), a phone reload mid-round, «Открыть
ответ» from the remote, a late joiner, the 10 s grace for a phone that just went dark, a TV reload mid-game (same
room, scores kept), final standings on TV and phones, «Хардкор» (typed answers with a typo, host override from the remote and from the host phone, choosing the host in the lobby), «Год
выпуска» with the number pad (closest bonus), focus walks, text size, no console errors.
"""
import sys, time, re, os, subprocess, tempfile, json
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import *
from test_solo import st, wait_for, tv_text, look_ok, secrecy, dialog_pick, end_game
from playwright.sync_api import sync_playwright

IPHONE = dict(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
              user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1")
TMP = tempfile.mkdtemp(prefix="kadr-shots-")
CODE = [None]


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


def join(browser, name):
    ctx = browser.new_context(**IPHONE)
    p = ctx.new_page()
    attach(p, tolerate_hub=True)
    p.goto(HUB + "/?r=" + CODE[0])
    p.fill("#name", name)
    p.tap("#go")
    p.ctx = ctx
    return p


def ptext(p):
    try:
        return p.inner_text("#app")
    except Exception:
        return ""


def pshot(p, name):
    p.wait_for_timeout(300)
    p.screenshot(path=str(SHOTS / (shot_name(name) + ".png")))


def phone_opts(p):
    return p.evaluate("() => Array.from(document.querySelectorAll('.opts .btn')).map(b => b.textContent.trim())")


def tap_opt(p, idx, timeout=6):
    end = time.time() + timeout
    while time.time() < end:
        loc = p.locator(".opts .btn:not([disabled])")
        try:
            if loc.count() == 4:
                loc.nth(idx).tap(timeout=1500)
                return
        except Exception:
            pass
        time.sleep(0.1)
    raise AssertionError("no options on the phone: " + ptext(p)[:200])


def type_answer(p, text):
    p.wait_for_selector("form.stack input.input:not([disabled])", timeout=6000)
    p.fill("form.stack input.input", text)
    p.tap("form.stack .btn.primary")


def pad(p, number):
    p.wait_for_selector(".pad .btn", timeout=6000)
    for d in str(number):
        p.locator(".pad .btn").filter(has_text=re.compile("^%s$" % d)).first.tap()
    p.locator(".pad .btn.go").tap()


def pid_of(tv, name):
    return st(tv, "G.order.filter(id => G.P[id].name === %s)[0]" % json.dumps(name))


def main():
    tmdb = start_tmdb()
    hub = start_hub()
    wait_pack()
    try:
        with sync_playwright() as pw:
            b = pw.chromium.launch()
            ctx, tv = tv_page(b, day="2026-07-01")
            attach(tv)
            tv.goto(URL)
            wait_for(tv, "KADR.pack().frames > 100 && KADR.hub().code")

            print("== lobby, QR, players")
            ok(tv, "mode-frame"); tv.wait_for_timeout(500)
            CODE[0] = tv.evaluate("() => KADR.hub().code")
            check(re.match(r"^[A-Z0-9]{4}$", CODE[0] or "") is not None, "room code: %s" % CODE[0])
            tv.locator(".qr-img").screenshot(path=os.path.join(TMP, "qr.png"))
            dec = subprocess.run(["node", str(Path(__file__).parent / "decode-qr.js"), os.path.join(TMP, "qr.png")], capture_output=True, text=True)
            check(dec.stdout.strip() == "%s/?r=%s&l=%s" % (HUB, CODE[0], LANG), "QR decodes to the join URL (%s)" % dec.stdout.strip())
            check(tv.evaluate("() => document.querySelector('.qr-img').getBoundingClientRect().width") >= 330, "QR at least 330 px")
            A = join(b, "Аня"); B = join(b, "Борис"); C = join(b, "Вика")
            check(wait(lambda: tv.evaluate("() => document.querySelectorAll('.lobby-players .pl').length") == 3), "three players in the lobby")
            check(wait(lambda: L("Начать · 3 телефона", "Start · 3 phones") in tv_text(tv)), "start button: «Начать · 3 телефона»")
            pshot(A, "p01-phone-lobby")
            shot(tv, "30-lobby-players"); look_ok(tv, "lobby players"); explore(tv, "lobby players")
            while json.loads(tv.evaluate("() => localStorage.getItem('tv.kadr.prefs')"))["rounds"] != 5:
                ok(tv, "opt-rounds")
            ok(tv, "start")
            wait_for(tv, "G && G.phase === 'q'")
            check(st(tv, "!G.cfg.solo && G.order.length === 3"), "phone game with 3 players")

            print("== frame 1: the still picture first (1.0.1), then everybody answers")
            check(wait(lambda: len(phone_opts(A)) == 4), "phone A: four options")
            lead = st(tv, "G.R.t0 - Date.now()")
            check(1000 < lead <= 3000, "frame mode: the first picture holds still for 3 s (%d ms left)" % lead)
            left_tv = st(tv, "(G.R.t0 + G.R.dur - Date.now()) / 1000")
            left_ph = int(A.inner_text("#timer .sec"))
            check(abs(left_ph - left_tv) <= 1.2 and left_ph >= 21, "phone timer = TV time incl. the still picture (%d vs %.1f s)" % (left_ph, left_tv))
            check(st(tv, "L.step") == 0, "during the still picture: the first, coarsest step")
            check(tv.evaluate("() => document.querySelector('.side-clock').textContent.trim()") == "20", "the TV clock has not started (20)")
            tv.wait_for_timeout(int(max(0, st(tv, "G.R.t0 - Date.now()"))) + 150)
            tv_opts = tv.evaluate("() => Array.from(document.querySelectorAll('.opt-text')).map(e => e.textContent)")
            check([o.split(". ", 1)[1] for o in phone_opts(A)] == tv_opts, "phone options = TV options, same order")
            check(tv.evaluate("() => document.querySelectorAll('.opt[data-focus]').length") == 0, "TV options are display-only in a phone game")
            secrecy(tv, "party q1")
            classes = A.evaluate("() => Array.from(document.querySelectorAll('.opts .btn')).map(b => b.className.replace(/c-\\w+/, ''))")
            check(len(set(classes)) == 1 and not re.search(r"correct|right|good", A.evaluate("() => document.querySelector('.opts').outerHTML")), "phone DOM: the four buttons look alike, nothing marks the right one %s" % classes)
            pshot(A, "p02-phone-choice")
            c = st(tv, "G.R.correct")
            tap_opt(A, c)
            time.sleep(0.4)
            tap_opt(B, (c + 1) % 4)
            check(wait(lambda: L("ответили 2 из 3", "answered 2 of 3") in tv_text(tv).lower()), "TV: «Ответили 2 из 3»")
            shot(tv, "31-party-q-answers"); look_ok(tv, "party q"); explore(tv, "party q")
            time.sleep(1.2)
            tap_opt(C, c)
            wait_for(tv, "G.phase === 'reveal'", 5)
            check(st(tv, "Date.now() - G.R.t0") < 15000, "everybody answered: revealed early")
            pa, pb, pc = (st(tv, "G.P[%s].score" % json.dumps(pid_of(tv, n))) for n in ("Аня", "Борис", "Вика"))
            check(pa > pc > 0 and pb == 0, "speed ranking: Аня %d > Вика %d > Борис %d" % (pa, pc, pb))
            check(wait(lambda: anyof(ptext(A), "Верно", "Correct", "Right") and "+%d" % pa in ptext(A)), "phone A: «Верно» with its points")
            check(wait(lambda: anyof(ptext(B), "Неверно", "Wrong", "Incorrect")), "phone B: «Неверно»")
            check(tv.evaluate("() => document.querySelectorAll('.res-row').length") == 3, "TV reveal: a row per player")
            check(tv.evaluate("() => document.querySelectorAll('.opt-right .opt-dot').length") == 2, "TV reveal: dots show who picked the right one")
            shot(tv, "32-party-reveal"); look_ok(tv, "party reveal")
            pshot(A, "p03-phone-right"); pshot(B, "p04-phone-wrong")

            print("== «Next» from the phones (1.0.1)")
            nexts = lambda: [p.locator(".nextbox .btn").count() for p in (A, B, C)]
            check(wait(lambda: nexts() == [1, 1, 1]), "reveal: every phone has «Next»")
            check(wait(lambda: L("Дальше с телефонов: 0 из 2", "Next from phones: 0 of 2") in tv_text(tv)), "TV: «Next from phones: 0 of 2»")
            pshot(A, "p03b-phone-next")
            A.locator(".nextbox .btn").tap()
            check(wait(lambda: L("Дальше с телефонов: 1 из 2", "Next from phones: 1 of 2") in tv_text(tv)), "TV: «… 1 of 2» after one press")
            shot(tv, "32b-party-reveal-vote")
            time.sleep(0.4)
            check(st(tv, "G.n === 0 && G.phase === 'reveal'"), "one of three is not enough")
            C.locator(".nextbox .btn").tap()
            check(wait(lambda: st(tv, "G.n === 1 && G.phase === 'q'")), "two of three pressed «Next»: frame 2 started")
            check(wait(lambda: [p.locator(".nextbox").count() for p in (A, B, C)] == [0, 0, 0]), "the new question has no «Next»")

            print("== frame 2: a phone reload, «Открыть ответ»")
            check(wait(lambda: len(phone_opts(B)) == 4), "phone B: new options")
            B.reload()
            check(wait(lambda: len(phone_opts(B)) == 4, 10), "phone B after a reload: the same question back")
            c = st(tv, "G.R.correct")
            tap_opt(B, c)
            check(wait(lambda: st(tv, "Object.keys(G.R.ans).length === 1")), "B's answer after the reload counts")
            check(focus_id(tv) == "open", "TV: «Открыть ответ» focused")
            tv.keyboard.press("Enter"); wait_for(tv, "G.phase === 'reveal'", 4)
            check(wait(lambda: anyof(ptext(A), "Нет ответа", "No answer")), "phone A without an answer: «Нет ответа»")

            print("== frame 3: a late joiner")
            tv.keyboard.press("Enter"); wait_for(tv, "G.n === 2 && G.phase === 'q'")
            D = join(b, "Дима")
            check(wait(lambda: len(phone_opts(D)) == 4, 10), "late joiner D gets the current question")
            check(wait(lambda: st(tv, "G.order.length === 4")), "D is in the game")
            c = st(tv, "G.R.correct")
            for p in (A, B, C, D):
                tap_opt(p, c)
            wait_for(tv, "G.phase === 'reveal'", 5)
            check(st(tv, "G.P[%s].score" % json.dumps(pid_of(tv, "Дима"))) > 0, "late joiner scores")
            pshot(D, "p05-late-joiner-right")

            print("== frame 4: a phone that just went dark gets 10 s")
            tv.keyboard.press("Enter"); wait_for(tv, "G.n === 3 && G.phase === 'q'")
            C.ctx.close()
            t_off = time.time()
            c = st(tv, "G.R.correct")
            for p in (A, B, D):
                tap_opt(p, c)
            time.sleep(2.5)
            check(st(tv, "G.phase") == "q", "C just went offline: the round waits")
            wait_for(tv, "G.phase === 'reveal'", 15)
            waited = time.time() - t_off
            check(8 <= waited <= 13.5, "revealed after the 10 s grace (%.1f s)" % waited)

            print("== TV reload mid-game")
            tv.keyboard.press("Enter"); wait_for(tv, "G.n === 4 && G.phase === 'q'")
            scores = st(tv, "JSON.stringify(G.order.map(id => G.P[id].score))")
            check(tv.evaluate("() => KADR.hub().code") == CODE[0], "still the same room before the reload")
            reload_keep(tv)
            wait_for(tv, "KADR.pack().frames > 100 && KADR.hub().code")
            tv.wait_for_timeout(400)
            check(tv.evaluate("() => KADR.hub().code") == CODE[0], "same room after the TV reload (%s → %s)" % (CODE[0], tv.evaluate("() => KADR.hub().code")))
            check(focus_id(tv) == "resume", "home offers «Продолжить игру»")
            ok(tv, "resume"); wait_for(tv, "G && G.phase === 'q'")
            check(st(tv, "G.n") == 4 and st(tv, "JSON.stringify(G.order.map(id => G.P[id].score))") == scores, "resumed at frame 5, scores kept")
            check(wait(lambda: len(phone_opts(A)) == 4, 10), "phones get the question again")
            c = st(tv, "G.R.correct")
            for p in (A, B, D):
                tap_opt(p, c)
            wait_for(tv, "G.phase === 'reveal'", 15)
            tv.keyboard.press("Enter"); tv.wait_for_timeout(700)
            check(screen(tv) == "result" and L("победитель", "winner") in tv_text(tv).lower(), "result: winner")
            shot(tv, "33-party-result"); look_ok(tv, "party result"); explore(tv, "party result")
            check(wait(lambda: anyof(ptext(A), *L(["место", "Первое"], ["place"]))), "phones: final place")
            pshot(A, "p06-phone-final")

            print("== result: «Ещё раз» / «В меню» on the phones (1.0.1)")
            want = [L("Ещё раз", "Play again"), L("В меню", "Menu")]
            labels = lambda p: p.evaluate("() => Array.from(document.querySelectorAll('#view .nextbox .btn')).map(b => b.childNodes[0].textContent)")
            check(wait(lambda: labels(A) == want and labels(D) == want), "phones: the result screen buttons")
            check(wait(lambda: L("нужно 2", "2 needed") in tv_text(tv)), "TV: the vote line by the buttons")
            pshot(A, "p06b-phone-final-choices")
            A.locator("#view .nextbox .btn").nth(0).tap(); D.locator("#view .nextbox .btn").nth(0).tap()

            print("== «Хардкор»: typed answers")
            wait_for(tv, "G && G.phase === 'q'")
            end_game(tv)
            ok(tv, "mode-frame"); tv.wait_for_timeout(400)
            ok(tv, "opt-answer"); tv.wait_for_timeout(200)
            check(L("хардкор", "hardcore") in tv.evaluate("() => document.querySelector('[data-id=\"opt-answer\"]').innerText"), "lobby: answers = хардкор")
            print("== «Хардкор»: the host (1.0.1)")
            hb = lambda p: p.inner_text("#view .hostbox") if p.locator("#view .hostbox").count() else ""
            check(wait(lambda: L("Ведущего пока нет", "No host yet") in hb(A)), "Hardcore lobby: the phones show the host box")
            check(L("ведущий", "host") in tv.evaluate("() => document.querySelector('[data-id=\"opt-host\"]').innerText").lower(), "TV: a Host row in the lobby")
            D.locator("#view .hostbox .btn").filter(has_text=L("Стать ведущим", "Become the host")).tap()
            check(wait(lambda: L("Ведущий: Дима", "Host: Дима") in tv_text(tv)), "TV: «★ Host: Дима»")
            check(wait(lambda: "Дима" in hb(A)), "the phones: Дима hosts")
            shot(tv, "34a-hardcore-lobby-host"); look_ok(tv, "hardcore lobby with a host")
            pshot(D, "p07a-host-lobby")
            ok(tv, "start"); wait_for(tv, "G && G.phase === 'q'")
            check(st(tv, "G.cfg.answer === 'type' && G.R.dur === 30000"), "typed rounds last 30 s")
            check(tv.evaluate("() => document.querySelectorAll('.opt').length") == 0 and L("Пишите название", "Type the title") in tv_text(tv), "TV shows no options in Хардкор")
            title = st(tv, "KADR.items().filter(i => i.id === G.R.id)[0].t")
            typo = title[:-1] + ("а" if title[-1] != "а" else "о") if len(title) > 5 else title
            A.wait_for_selector("form.stack input.input", timeout=6000)
            pshot(A, "p07-phone-type")
            type_answer(A, typo.lower())
            type_answer(B, L("Совсем другой фильм", "A completely different film"))
            type_answer(D, title)
            wait_for(tv, "G.phase === 'reveal'", 8)
            pa = pid_of(tv, "Аня"); pb = pid_of(tv, "Борис")
            check(st(tv, "G.R.res[%s].ok && !G.R.res[%s].ok" % (json.dumps(pa), json.dumps(pb))), "typo accepted («%s»), other film rejected" % typo)
            shot(tv, "34-hardcore-reveal"); look_ok(tv, "hardcore reveal"); explore(tv, "hardcore reveal")
            ok(tv, "typed-" + pb); tv.wait_for_timeout(300)
            check(st(tv, "G.R.res[%s].ok && G.R.res[%s].pts > 0" % (json.dumps(pb), json.dumps(pb))), "host override: OK on Борис's answer counts it")
            check(wait(lambda: anyof(ptext(B), "Верно", "Correct")), "B's phone updates to «Верно»")
            ok(tv, "typed-" + pb); tv.wait_for_timeout(300)
            check(st(tv, "!G.R.res[%s].ok && G.P[%s].score === 0" % (json.dumps(pb), json.dumps(pb))), "and back")
            check(wait(lambda: L("ведущий · это", "host · it was") in ptext(D).lower()), "host phone: the title and the typed answers")
            pshot(D, "p08b-host-check")
            check(A.locator("#view .nextbox").count() == 0, "players have no «Next» while the host is online")
            bb = lambda: D.locator(".opts .btn").filter(has_text="Борис")
            check(wait(lambda: bb().count() == 1 and bb().inner_text().startswith("✗")), "host phone: ✗ Борис")
            check(D.locator(".opts .btn").filter(has_text="Дима").count() == 0, "the host's own title is not on the list")
            bb().tap()
            check(wait(lambda: st(tv, "G.R.res[%s].ok" % json.dumps(pb))), "host tap: Борис's title counts")
            check(wait(lambda: anyof(ptext(B), "Верно", "Correct")), "Борис's phone: «Верно»")
            check(wait(lambda: bb().count() == 1 and bb().inner_text().startswith("✓")), "host phone: ✓ Борис")
            D.locator(".opts .btn").filter(has_text=L("Дальше", "Next")).tap()
            check(wait(lambda: st(tv, "G.n === 1")), "host: «Next» moves on at once")
            pshot(A, "p08-phone-type-right")
            end_game(tv)

            print("== «Год выпуска» with the number pad")
            ok(tv, "mode-year"); tv.wait_for_timeout(400)
            ok(tv, "start"); wait_for(tv, "G && G.phase === 'q'")
            y = st(tv, "KADR.items().filter(i => i.id === G.R.id)[0].y")
            check(wait(lambda: A.locator(".pad .btn").count() == 12), "phone: number pad")
            pshot(A, "p09-phone-year")
            pad(A, y); pad(B, y + 3); pad(D, y - 30)
            wait_for(tv, "G.phase === 'reveal'", 8)
            sa, sb, sd = (st(tv, "G.R.res[%s].pts" % json.dumps(pid_of(tv, n))) for n in ("Аня", "Борис", "Дима"))
            check(sa == 1200 and sb == 560 and sd == 0, "year points: exact + closest bonus 1200, ±3 → 560, ±30 → 0 (%d %d %d)" % (sa, sb, sd))
            check(wait(lambda: anyof(ptext(B), "Правильный ответ: %d" % y, "Correct answer: %d" % y, "Right answer: %d" % y, "Answer: %d" % y)), "phone shows the right year")
            shot(tv, "35-year-party-reveal"); look_ok(tv, "year party")
            pshot(B, "p10-phone-year-reveal")
            end_game(tv)
            b.close()
        check(not errors, "no console errors: %s" % errors[:5])
    finally:
        stop_hub(hub)
        stop_hub(tmdb)
    print("\n%d checks passed" % len(passed))


if __name__ == "__main__":
    main()
