#!/usr/bin/env python3
"""Timers and the pause (1.2.0 regression test): a local hub (port 8944; QUIZ_HUB=cs / lg for the C# hub of the
.tpk shell or the LG service hub), the TV page from file:// driven with the keyboard, two emulated phones.

Bugs this pins down (all seen in 1.1.0):
  1. the pause menu did not stop the question clock: the answer time ran out behind the dialog, the answers were
     revealed and scored while the game was «paused» (and the «Кто быстрее» answer time gave a −50 penalty);
  2. the phones kept counting down during the pause, then locked with «Время вышло» and the hub refused the answers;
  3. a pause during the reading time swallowed it: after the dialog the answers opened at once;
  4. «По подсказкам»: the next clues opened during the pause; «Буквы»: letters opened during the pause;
  5. the speed bonus counted the time of the pause;
  6. «Кто быстрее»: the phones showed no countdown for the buzzer, and the buzzer time was a fixed 15 s;
  7. one remote: a reveal that ended while «Прервать игру?» was open never went on by itself, and the speed bonus
     counted the pause.
Also: time running out with no answer scores 0 and breaks the streak; a phone reload keeps its timer; the TV sent to
the background pauses the game.

    python3 tests/test_timer.py
"""
import json, os, sys, tempfile, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

TMP = tempfile.mkdtemp(prefix="quiz-timer-")
NAMES = ["Аня", "Борис"]
KINDS = ["choice", "choice", "choice", "buzzer", "clues", "letters", "choice", "stake"]


def main():
    hub = start_hub(TMP)
    try:
        with sync_playwright() as pw:
            run(pw)
            hotseat(pw)
    finally:
        stop_hub(hub)
    bad = [e for e in errors if "/packs/quiz_" not in e[1]]       # no hub packs are built for this test
    for name, text in bad:
        print("  console error [%s]: %s" % (name, text))
    check(not bad, "no console errors on the TV or the phones")
    sys.exit(summary())


def run(pw):
    browser = pw.chromium.launch()
    iphone = pw.devices["iPhone 13"]
    tv = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1).new_page(); watch(tv, "tv")
    phones = []
    for n in NAMES:
        p = browser.new_context(**iphone).new_page(); watch(p, "phone:" + n); phones.append(p)
    A, B = phones

    def S():
        return tv.evaluate("(function(){var d=Quiz.party._show, s=d&&d.s; if(!s) return null; return {i:s.i,kind:s.kind,phase:s.phase,right:s.q.right,"
                           "left:s.cd?s.cd.left():null,paused:!!d.paused,shownClues:s.shownClues,shown:s.shown,answer:s.q.answer}})()")

    def phase():
        s = S(); return s and s["phase"]

    def wait_phase(*names, timeout=20):
        return wait(lambda: phase() in names, timeout)

    def player(name):
        for p in tv.evaluate("Quiz.party.state()")["players"].values():
            if p["name"] == name:
                return p

    def phone_timer(ph):
        t = ph.evaluate("(function(){var b=document.getElementById('timer'); return b && !b.hidden ? b.querySelector('.sec').textContent : null})()")
        return int(t) if t not in (None, "") else None

    def phone_locked(ph):
        return ph.locator(".opts .btn:not(:disabled)").count() == 0

    def tap(ph, idx):
        wait(lambda: ph.locator(".opts .btn:not(:disabled)").count() >= 2, 10)
        ph.locator(".opts .btn").nth(idx).tap()

    def open_pause():
        press(tv, "Escape")
        return wait(lambda: tv.evaluate("TV.dialogOpen()"), 3)

    def close_pause():
        press(tv, "Enter")           # «Продолжить» is focused
        return wait(lambda: not tv.evaluate("TV.dialogOpen()"), 3)

    print("\n[1] lobby, two phones, a fixed plan; 15 seconds to answer")
    tv.goto("file://" + SRC + "?hub=" + HUB + LANGQ)
    check(wait(lambda: L("на связи", "connected") in hubchip(tv), 15), "home: hub detected")
    wait(lambda: fid(tv) == "phones"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "lobby"), "lobby")
    code = wait(lambda: (lambda t: t if len(t) == 4 and "·" not in t else None)(tv.inner_text(".qz-code").strip()))
    for ph, n in zip(phones, NAMES):
        ph.goto("%s/?r=%s" % (HUB, code)); ph.fill("#name", n); ph.tap("#go")
    check(wait(lambda: tv.locator(".qz-player").count() == 2), "two players in the lobby")
    tv.evaluate("Quiz.cfg.secs = 15; Quiz.cfg.buzzSecs = 10; Quiz.cfg.pace = 'auto'; Quiz.testKinds = %s" % json.dumps(KINDS))
    check(goto_id(tv, "start"), "focus start"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "show"), "the show starts")

    # ---------------------------------------------------------------- Q1: time runs out, one answer
    print("\n[2] Q1: the clock runs to zero; A answers right, B does not answer")
    check(wait_phase("intro"), "Q1 intro"); press(tv, "Enter")
    check(wait_phase("read"), "Q1 reading"); press(tv, "Enter")
    check(wait_phase("answer"), "Q1 answers open")
    t0 = time.time()
    check(wait(lambda: phone_timer(A) is not None and phone_timer(A) >= 13, 5), "phone shows the countdown (%s)" % phone_timer(A))
    tv.wait_for_timeout(2200)
    n1 = tv.inner_text(".qz-timer .tv-num").strip()
    check(n1.isdigit() and 11 <= int(n1) <= 13, "TV counts down (%s after ~2 s)" % n1)
    tap(A, S()["right"])
    check(wait_phase("reveal", timeout=20), "time up: the answer is revealed by itself")
    took = time.time() - t0
    check(14 <= took <= 19.5, "…after the 15 s of the question (%.1f s)" % took)
    check(player("Борис")["score"] == 0 and player("Борис")["streak"] == 0, "no answer: 0 points, no streak")
    check(player("Аня")["score"] >= 100, "right answer scored (%s)" % player("Аня")["score"])
    wait(lambda: B.locator(".result").count() > 0, 5)
    check(B.locator(".result").count() > 0, "the silent phone sees the result")
    press(tv, "Enter"); check(wait_phase("scores"), "scoreboard"); press(tv, "Enter")

    # ---------------------------------------------------------------- Q2: pause during the answers
    print("\n[3] Q2: pause while the answers are open")
    check(wait_phase("intro"), "Q2 intro"); press(tv, "Enter")
    check(wait_phase("read"), "Q2 reading"); press(tv, "Enter")
    check(wait_phase("answer"), "Q2 answers open")
    tv.wait_for_timeout(3000)
    check(open_pause(), "Back opens the pause")
    left0 = S()["left"]
    check(S()["paused"], "the show is paused")
    check(wait(lambda: phone_locked(A) and phone_locked(B), 5), "the phones are locked during the pause")
    check(wait(lambda: phone_timer(A) is None, 5), "the phones' countdown is off during the pause")
    check(L("Пауза", "Paused") in A.inner_text("body"), "phone says «Пауза»")
    tv.wait_for_timeout(16500)              # longer than the whole answer time
    check(phase() == "answer", "16 s later: still the same question (%s)" % phase())
    left1 = S()["left"]
    check(abs(left1 - left0) < 0.3, "TV clock frozen (%.1f -> %.1f)" % (left0, left1))
    tv.screenshot(path=os.path.join(SHOTS, shot_name("t01-pause") + ".png"))
    A.screenshot(path=os.path.join(SHOTS, shot_name("pt01-pause") + ".png"))
    check(close_pause(), "«Продолжить» closes the pause")
    check(wait(lambda: not phone_locked(A), 5), "phones unlocked after the pause")
    pt = wait(lambda: phone_timer(A), 5)
    check(pt is not None and abs(pt - left0) <= 2, "phone countdown goes on from where it was (%s, TV %.1f)" % (pt, left0))
    tv.wait_for_timeout(1500)
    before = player("Аня")["score"]
    tap(A, S()["right"])
    check(wait(lambda: A.locator(".opts .btn.picked, .opts .btn.is-picked, .status.ok").count() > 0 or "accepted" in A.inner_text("body").lower() or "принят" in A.inner_text("body").lower(), 5),
          "an answer after the pause is accepted (not «time is up»)", A.inner_text("body")[:200])
    check(L("Время вышло", "Time") not in A.inner_text("#view") if A.locator("#view").count() else True, "no «Время вышло» on the phone")
    tap(B, (S()["right"] + 1) % 4)
    check(wait_phase("reveal", timeout=8), "both answered: revealed")
    gain = player("Аня")["score"] - before
    # answered ~4.5 s of question time after the opening: speed bonus ~ 50 * (1 - 4.5/15) = 35 (the pause is not counted)
    check(gain >= 125, "speed bonus does not count the pause (gain %d)" % gain)
    press(tv, "Enter"); check(wait_phase("scores"), "scoreboard"); press(tv, "Enter")

    # ---------------------------------------------------------------- Q3: pause during the reading time
    print("\n[4] Q3: pause while the question is being read")
    check(wait_phase("intro"), "Q3 intro"); press(tv, "Enter")
    check(wait_phase("read"), "Q3 reading")
    check(open_pause(), "pause during the reading")
    tv.wait_for_timeout(9000)
    check(phase() == "read", "still reading during the pause (%s)" % phase())
    check(close_pause(), "resume")
    tv.wait_for_timeout(600)
    check(phase() == "read", "the rest of the reading time is kept after the pause (%s)" % phase())
    check(wait_phase("answer", timeout=15), "then the answers open by themselves")
    tv.wait_for_timeout(500)
    tap(A, S()["right"]); tap(B, S()["right"])
    check(wait_phase("reveal", timeout=8), "Q3 revealed")
    press(tv, "Enter"); check(wait_phase("scores"), "scoreboard"); press(tv, "Enter")

    # ---------------------------------------------------------------- Q4: fastest finger
    print("\n[5] Q4 «Кто быстрее»: a countdown on the buzzer, pause in the answer time")
    check(wait_phase("intro"), "Q4 intro"); press(tv, "Enter")
    check(wait_phase("read"), "Q4 reading"); press(tv, "Enter")
    check(wait_phase("buzz"), "buzzers on")
    pt = wait(lambda: phone_timer(A), 5)
    check(pt is not None and 13 <= pt <= 15, "the buzzer shows the question time (%s of 15)" % pt)
    check(abs(S()["left"] - 15) < 1.5, "buzzer time = the «time to answer» setting (%.1f)" % S()["left"])
    wait(lambda: A.locator("button.buzz:not(.is-locked)").count() > 0, 5)
    A.locator("button.buzz").tap()
    check(wait_phase("judge"), "A pressed first: A answers")
    tv.wait_for_timeout(1500)
    check(open_pause(), "pause while A is answering")
    tv.wait_for_timeout(11500)             # longer than the 10 s answer time
    check(phase() == "judge", "A's answer time does not run out during the pause (%s)" % phase())
    check(player("Аня")["score"] == tv.evaluate("(function(){var d=Quiz.party._show;return d.s.gains&&d.s.gains[%s]||0})()" % json.dumps([k for k, v in tv.evaluate("Quiz.party.state()")["players"].items() if v["name"] == "Аня"][0])) + player("Аня")["score"], "no penalty during the pause")
    sa = player("Аня")["score"]
    check(close_pause(), "resume")
    tap(A, S()["right"] if S()["right"] < 4 else 0)
    check(wait_phase("reveal", timeout=8), "A tapped the right answer: revealed")
    check(player("Аня")["score"] == sa + 150, "+150 for the buzzer (%d -> %d)" % (sa, player("Аня")["score"]))
    press(tv, "Enter"); check(wait_phase("scores"), "scoreboard"); press(tv, "Enter")

    # ---------------------------------------------------------------- Q5: clues
    print("\n[6] Q5 «По подсказкам»: no new clue during the pause")
    check(wait_phase("intro"), "Q5 intro"); press(tv, "Enter")
    check(wait_phase("answer"), "clue 1 shown")
    tv.wait_for_timeout(4000)
    check(open_pause(), "pause")
    tv.wait_for_timeout(8000)
    check(S()["shownClues"] == 1, "still one clue after 8 s of pause (%s)" % S()["shownClues"])
    check(close_pause(), "resume")
    check(wait(lambda: S()["shownClues"] == 2, 9), "clue 2 comes after the rest of its time")
    tap(A, S()["right"]); tap(B, S()["right"])
    check(wait_phase("reveal", timeout=8), "Q5 revealed")
    press(tv, "Enter"); check(wait_phase("scores"), "scoreboard"); press(tv, "Enter")

    # ---------------------------------------------------------------- Q6: letters, phone reload
    print("\n[7] Q6 «Буквы»: no letters open during the pause; a phone reload keeps its timer")
    check(wait_phase("intro"), "Q6 intro"); press(tv, "Enter")
    check(wait_phase("read"), "Q6 reading"); press(tv, "Enter")
    check(wait_phase("answer"), "letters: typing open")
    tv.wait_for_timeout(2500)
    before_reload = phone_timer(B)
    B.reload()
    pt = wait(lambda: phone_timer(B), 8)
    check(pt is not None and before_reload is not None and pt <= before_reload, "reloaded phone keeps counting down (%s -> %s)" % (before_reload, pt))
    check(open_pause(), "pause")
    shown = S()["shown"]
    tv.wait_for_timeout(9000)
    check(S()["shown"] == shown, "no letters opened during the pause (%s -> %s)" % (shown, S()["shown"]))
    check(close_pause(), "resume")
    for ph in phones:
        wait(lambda: ph.locator("#view input.input").count() > 0 and ph.locator("#view input.input").is_enabled(), 5)
        ph.fill("#view input.input", S()["answer"]); ph.locator("#view form .btn.primary").tap()
    check(wait_phase("reveal", timeout=10), "Q6 revealed")
    press(tv, "Enter"); check(wait_phase("scores"), "scoreboard"); press(tv, "Enter")

    # ---------------------------------------------------------------- Q7: the TV goes to the background
    print("\n[8] Q7: the TV app hidden (Home) pauses the game")
    check(wait_phase("intro"), "Q7 intro"); press(tv, "Enter")
    check(wait_phase("read"), "Q7 reading"); press(tv, "Enter")
    check(wait_phase("answer"), "Q7 answers open")
    tv.evaluate("""() => { Object.defineProperty(document, 'hidden', {configurable: true, get: () => true});
                           document.dispatchEvent(new Event('visibilitychange')); }""")
    check(wait(lambda: S()["paused"] and tv.evaluate("TV.dialogOpen()"), 3), "hidden TV: the pause menu is open and the clock stopped")
    tv.evaluate("() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); }")
    check(close_pause(), "resume")
    tap(A, S()["right"]); tap(B, S()["right"])
    check(wait_phase("reveal", timeout=8), "Q7 revealed")
    press(tv, "Enter"); check(wait_phase("scores"), "scoreboard"); press(tv, "Enter")

    # ---------------------------------------------------------------- Q8: stake, pause while staking
    print("\n[9] Q8 «Ставка»: pause while staking")
    check(wait_phase("intro"), "Q8 intro"); press(tv, "Enter")
    check(wait_phase("stake"), "staking")
    tv.wait_for_timeout(1500)
    check(open_pause(), "pause")
    tv.wait_for_timeout(21000)
    check(phase() == "stake", "the stake time does not run out during the pause (%s)" % phase())
    check(close_pause(), "resume")
    tap(A, 0); tap(B, 0)
    check(wait_phase("read", "answer", timeout=10), "stakes in: the question")
    browser.close()


def hotseat(pw):
    print("\n[10] one remote: pause during the reveal goes on by itself; the pause is not in the speed bonus")
    browser = pw.chromium.launch()
    tv = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1).new_page(); watch(tv, "tv-hotseat")
    tv.goto("file://" + SRC + "?hub=http://127.0.0.1:8949" + LANGQ)
    wait(lambda: screen(tv) == "home", 10)
    tv.evaluate("TV.go('hgame', {players: 1, per: 4})")
    check(wait(lambda: tv.evaluate("TV.current().name") == "hgame"), "hot-seat game")
    if tv.evaluate("!!document.querySelector('[data-id=ready]')"):
        press(tv, "Enter")
    check(wait(lambda: tv.locator(".qz-ans").count() == 4, 5), "question on screen")
    tv.wait_for_timeout(1000)
    press(tv, "Escape"); check(wait(lambda: tv.evaluate("TV.dialogOpen()"), 3), "«Прервать игру?» pauses")
    tv.wait_for_timeout(6000)
    press(tv, "Enter"); wait(lambda: not tv.evaluate("TV.dialogOpen()"), 3)
    idx = tv.evaluate("(function(){ var d = Quiz._hot && Quiz._hot.st; return d ? d.qs[d.i].right : -1 })()")
    check(idx >= 0, "test hook gives the right answer")
    tv.keyboard.press(str(idx + 1))
    check(wait(lambda: "+" in tv.inner_text(".qz-expl"), 3), "answered right")
    gain = int(tv.inner_text(".qz-expl").split("+")[1].split()[0].strip(".·"))
    check(gain >= 140, "speed bonus counts ~1 s, not the 6 s of the pause (gain %d)" % gain)
    press(tv, "Escape"); check(wait(lambda: tv.evaluate("TV.dialogOpen()"), 3), "pause during the reveal")
    tv.wait_for_timeout(8000)
    press(tv, "Enter"); wait(lambda: not tv.evaluate("TV.dialogOpen()"), 3)
    check(wait(lambda: tv.evaluate("Quiz._hot.st.i") == 1, 6), "after the pause the reveal goes on to the next question by itself")
    browser.close()


if __name__ == "__main__":
    main()
