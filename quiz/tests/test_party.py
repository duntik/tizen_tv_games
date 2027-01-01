#!/usr/bin/env python3
"""Phone mode end to end: a local hub (port 8944, localhost only), the TV page from file:// driven
ONLY with the keyboard, and emulated phones (iPhone viewport, touch).

    python3 tests/test_party.py
"""
import json, os, subprocess, sys, tempfile, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

TMP = tempfile.mkdtemp(prefix="quiz-hub-")
NAMES = ["Аня", "Борис", "Виктория"]


def main():
    make_pack(TMP)
    hub = start_hub(TMP)
    try:
        with sync_playwright() as pw:
            run(pw, hub)
    finally:
        stop_hub(HUBP[0])
    bad = [e for e in errors if HUBKIND == "py" or "/packs/quiz_" not in e[1]]
    for name, text in bad:
        print("  console error [%s]: %s" % (name, text))
    check(not bad, "no console errors on the TV or the phones")
    sys.exit(summary())


HUBP = [None]


def run(pw, hub):
    HUBP[0] = hub
    browser = pw.chromium.launch()
    iphone = pw.devices["iPhone 13"]
    tv_ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    tv = tv_ctx.new_page(); watch(tv, "tv")
    phones = []
    for n in NAMES + ["Гость"]:
        p = browser.new_context(**iphone).new_page(); watch(p, "phone:" + n); phones.append(p)
    A, B, C, D = phones

    def tvshot(name):
        shot(tv, name)
        o, t = overflow(tv), small_text(tv)
        check(not o and not t, "layout %s: nothing outside the stage, no text under 28px" % name, (o[:3], t[:3]))
        clip = tv.evaluate("""() => { const bad = []; const root = TV.current().root; const strip = root.querySelector('.qz-strip');
          let limit = root.querySelector('.tv-hints').getBoundingClientRect().top;
          if (strip && !strip.hidden && strip.children.length) limit = strip.getBoundingClientRect().top;
          root.querySelectorAll('.tv-body *').forEach(el => { if (el.offsetParent === null || (el.closest('.tv-scroll') && !el.classList.contains('tv-scroll')) || el.closest('.is-hidden') || el.classList.contains('is-hidden')) return; const r = el.getBoundingClientRect(); if (r.height && r.bottom > limit + 1) bad.push(el.className + ' bottom ' + Math.round(r.bottom) + ' > ' + Math.round(limit)); });
          return bad; }""")
        check(not clip, "layout %s: content does not run into the key hints" % name, clip)

    def phase():
        return tv.evaluate("Quiz.party._show && Quiz.party._show.s ? Quiz.party._show.s.phase : null")

    def rnd():
        return tv.evaluate("(function(){var s=Quiz.party._show.s;return {i:s.i,kind:s.kind,right:s.q.right,answer:s.q.answer,min:s.q.min,max:s.q.max,phase:s.phase,text:s.q.text,opts:s.q.opts}})()")

    def G():
        return tv.evaluate("Quiz.party.state()")

    def score(name):
        g = G()
        for p in g["players"].values():
            if p["name"] == name:
                return p["score"]
        return None

    def wait_phase(*names, timeout=12):
        return wait(lambda: phase() in names, timeout)

    def join(ph, code, name):
        ph.goto("%s/?r=%s" % (HUB, code))
        ph.fill("#name", name)
        ph.tap("#go")

    def tap_option(ph, idx):
        wait(lambda: ph.locator(".opts .btn:not(:disabled)").count() >= 2)
        ph.locator(".opts .btn").nth(idx).tap()

    def type_number(ph, value):
        wait(lambda: ph.locator(".pad .btn").count() == 12)
        for ch in str(value):
            ph.locator(".pad .btn", has_text=ch).first.tap()
        ph.locator(".pad .btn.go").tap()

    def to_answer_phase():
        """intro -> read -> answer with OK presses (the host may always skip ahead)."""
        check(wait_phase("intro"), "question intro is shown")
        press(tv, "Enter"); 
        if phase() == "stake":
            return
        check(wait_phase("read"), "question text is shown before the answers")
        press(tv, "Enter")

    # ------------------------------------------------------------------ lobby
    print("\n[1] home -> lobby, players join")
    tv.goto("file://" + SRC + "?hub=" + HUB + LANGQ)
    check(wait(lambda: L("на связи", "connected") in hubchip(tv)), "home: hub detected")
    if HUBKIND == "py":          # the C# and LG hubs of these tests serve no packs (see common.start_hub)
        check(wait(lambda: tv.evaluate("Quiz.info.source") == "hub" and tv.evaluate("Quiz.info.pack") > 50), "question pack loaded from the hub", tv.evaluate("Quiz.info"))
    check(wait(lambda: fid(tv) == "phones"), "home: focus moves to the phone mode when the hub is there")
    tvshot("10-home-hub")
    press(tv, "Enter")
    check(wait(lambda: screen(tv) == "lobby"), "OK opens the lobby")
    code = wait(lambda: (lambda t: t if len(t) == 4 and "·" not in t else None)(tv.inner_text(".qz-code").strip()))
    check(code, "room created, code %s" % code)
    check("127.0.0.1:%d" % PORT in tv.inner_text(".qz-url"), "the join address is spelled out")
    tvshot("11-lobby-empty")
    tv.locator(".qz-qr").screenshot(path=os.path.join(TMP, "qr.png"))
    dec = subprocess.run(["node", os.path.join(os.path.dirname(__file__), "decode-qr.js"), os.path.join(TMP, "qr.png")], capture_output=True, text=True)
    check(dec.stdout.strip() == "%s/?r=%s&l=%s" % (HUB, code, LANG), "the QR code decodes to the join URL", dec.stdout + dec.stderr)
    check(tv.evaluate("document.querySelector('.qz-qr').getBoundingClientRect().width") >= 360, "QR is at least 360 px wide")
    check(tv.evaluate("TV.focused().hasAttribute('data-disabled')") is False and fid(tv) != "start", "empty lobby: «Начать» is not available")

    for ph, n in zip(phones[:3], NAMES):
        join(ph, code, n)
    check(wait(lambda: tv.locator(".qz-player").count() == 3), "three players appear on the TV with their names")
    check([t.strip() for t in tv.locator(".qz-player-name").all_inner_texts()] == NAMES, "names shown in join order")
    check(wait(lambda: fid(tv) == "start"), "focus jumps to «Начать игру» when the first player joins")
    check(wait(lambda: all(p.locator(".lobby").count() == 1 for p in phones[:3])), "phones show the lobby view")
    tvshot("12-lobby-players"); shot(A, "p01-lobby")
    explore(tv, "lobby")
    check(not small_text(tv), "lobby: no text under 28px", small_text(tv))
    check(not overflow(tv), "lobby: nothing outside the stage", overflow(tv))

    # a guest joins and the host removes them with the remote
    join(D, code, "Гость")
    check(wait(lambda: tv.locator(".qz-player").count() == 4), "fourth player joins")
    gid = tv.evaluate("(function(){var g=Quiz.party.state();for(var k in g.players){if(g.players[k].name==='Гость')return k}})()")
    check(goto_id(tv, "p-" + gid), "host can focus a player chip")
    press(tv, "Enter"); tv.wait_for_timeout(300)
    tvshot("13-lobby-player-menu")
    check(tv.evaluate("TV.dialogOpen()"), "OK on a player opens the player menu")
    press(tv, "ArrowLeft"); press(tv, "Enter")
    check(wait(lambda: tv.locator(".qz-player").count() == 3), "«Удалить из игры» removes the player")
    check(wait(lambda: not D.locator("#join").is_hidden()), "the removed phone is back on the join screen")

    # options: short game, 15 seconds
    check(goto_id(tv, "len"), "focus the length option"); press(tv, "Enter", 2)
    check(L("8 вопросов", "8 questions") in tv.inner_text('[data-id="len"]'), "length cycles to 8 questions")
    check(goto_id(tv, "secs"), "focus the time option"); press(tv, "Enter", 2)
    check(L("15 секунд", "15 seconds") in tv.inner_text('[data-id="secs"]'), "time cycles to 15 seconds")
    check(goto_id(tv, "rounds"), "focus the rounds option"); press(tv, "Enter")
    check(L("классика", "classic") in tv.inner_text('[data-id="rounds"]'), "rounds: «классика» (the 0.2 plan) for this test")
    check(goto_id(tv, "cats"), "focus the categories option"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "cats"), "categories screen opens")
    explore(tv, "cats")
    tvshot("14-cats")
    press(tv, "Escape"); wait(lambda: screen(tv) == "lobby")
    check(tv.locator(".qz-player").count() == 3, "lobby is intact after visiting the categories")

    # ------------------------------------------------------------------ game 1
    print("\n[2] a full 8-question game: choice, number, buzzer, stake")
    check(goto_id(tv, "start"), "focus «Начать игру»"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "show"), "the show starts")
    plan = [x["kind"] for x in G()["plan"]]
    check(plan == ["choice", "choice", "number", "choice", "choice", "buzzer", "choice", "stake"], "plan of an 8-question game", plan)
    from_pack = [x["q"]["id"] for x in G()["plan"] if ":" in x["q"]["id"]]
    if HUBKIND == "py":
        check(0 < len(from_pack) <= 4, "the game mixes in hub questions, hand-written ones stay the majority (%d of 8 from the hub)" % len(from_pack))
    seen_ids = [x["q"]["id"] for x in G()["plan"]]
    expect = {n: 0 for n in NAMES}

    for qi, kind in enumerate(plan):
        check(wait(lambda: phase() == "intro" and rnd()["i"] == qi, 15), "Q%d (%s): intro" % (qi + 1, kind))
        if qi in (0, 2, 5, 7):
            tvshot("2%d-intro-%s" % (qi, kind)); shot(A, "p2%d-intro-%s" % (qi, kind))
        r = rnd()
        if kind == "stake":
            press(tv, "Enter")
            check(wait_phase("stake"), "stake: phones are asked for a stake")
            wait(lambda: A.locator(".opts .btn").count() == 3)
            shot(A, "p27-stake")
            stake_before = {n: score(n) for n in NAMES}
            tap_option(A, 0)                                            # «Ва-банк»
            def own(ph, v):
                tap_option(ph, ph.locator(".opts .btn").count() - 1)   # «Своя ставка…»
                wait(lambda: ph.locator(".pad .btn").count() == 12)
                for ch in str(v): ph.locator(".pad .btn", has_text=ch).first.tap()
                ph.locator(".pad .btn.go").tap()
            own(B, 150)
            tv.wait_for_timeout(500); tvshot("27-stake")
            check(L("ставки 2 из 4", "stakes 2 of 4") in tv.inner_text(".qz-strip-label").lower(), "stake: TV shows who has staked (2 of 4)", tv.inner_text(".qz-strip-label"))
            own(C, 50); own(D, 50)
            check(wait_phase("read"), "stake: all in -> the question appears")
            press(tv, "Enter")
        else:
            press(tv, "Enter")
            check(wait_phase("read"), "Q%d: question text first" % (qi + 1))
            if qi == 0:
                tvshot("20-read")
            press(tv, "Enter")

        if kind in ("choice", "stake"):
            check(wait_phase("answer"), "Q%d: answers are open" % (qi + 1))
            right = r["right"]; wrong = (right + 1) % 4
            wait(lambda: all(p.locator(".opts .btn:not(:disabled)").count() == 4 for p in phones[:3]))
            before = {n: score(n) for n in NAMES}
            if qi == 0:
                shot(A, "p20-choice"); tvshot("20-answer-open")
                check(not small_text(tv), "question: no text under 28px", small_text(tv))
                check(not overflow(tv), "question: nothing outside the stage", overflow(tv))
            if qi == 1:
                # a phone reloads in the middle of the round and still answers as the same player
                B.reload()
                check(wait(lambda: B.locator(".opts .btn:not(:disabled)").count() == 4), "reloaded phone gets the question back")
            if qi == 3:
                # late joiner in the middle of a question
                join(D, code, "Гость")
                check(wait(lambda: L("Игра уже идёт", "A game is on") in D.inner_text("#view")), "late joiner waits for the next question")
                shot(D, "p23-late-joiner")
            tap_option(A, right); tv.wait_for_timeout(250)
            if qi == 0:
                tv.wait_for_timeout(300); tvshot("20-answer-one-in"); shot(A, "p20-choice-answered")
                check(tv.evaluate("Quiz.party._show.bar.getBoundingClientRect().height") >= 10, "the countdown bar is visible")
                check(L("ответы 1 из 3", "answers 1 of 3") in tv.inner_text(".qz-strip-label").lower(), "TV counts answers without revealing them", tv.inner_text(".qz-strip-label"))
                check(tv.locator(".qz-pchip.is-in").count() == 1, "one player chip is marked as answered")
                check(tv.locator(".qz-ans.is-good").count() == 0, "nothing is revealed while answers come in")
            tap_option(B, right); tv.wait_for_timeout(150)
            if qi == 6:
                pass                                   # C does not answer: the timer has to end the round
            else:
                tap_option(C, wrong)
            if qi >= 4 and len(G()["players"]) == 4:
                tap_option(D, right)
            check(wait_phase("reveal", timeout=22), "Q%d: reveal (%s)" % (qi + 1, "time up" if qi == 6 else "everyone in"))
            tv.wait_for_timeout(300)
            a, b, c = score("Аня") - before["Аня"], score("Борис") - before["Борис"], score("Виктория") - before["Виктория"]
            if kind == "choice":
                check(100 <= b <= a <= 200, "Q%d: correct answers score 100..200, the faster one not less (%d, %d)" % (qi + 1, a, b))
                check(c == 0, "Q%d: wrong / no answer scores 0" % (qi + 1), c)
            else:
                check(a == max(300, stake_before["Аня"]) and b == 150, "stake: ва-банк and a typed stake are won (%d, %d)" % (a, b))
                check(c == -min(50, stake_before["Виктория"]), "stake: a wrong answer burns the stake (%d)" % c)
            check(tv.locator(".qz-ans.is-good").count() == 1 and tv.locator(".qz-ans.is-dim").count() == 3, "TV marks the right answer")
            check(tv.inner_text(".qz-ans.is-good .qz-votes-n").strip() in ("2", "3"), "TV shows how the answers were distributed")
            check(wait(lambda: anyof(A.inner_text(".result"), "Верно", "Correct", "Right")), "phone of a correct player says «Верно!»")
            if qi != 6:
                check(wait(lambda: anyof(C.inner_text(".result"), "Неверно", "Wrong")), "phone of a wrong player says «Неверно»")
            else:
                check(wait(lambda: anyof(C.inner_text(".result"), "Нет ответа", "No answer") or anyof(C.inner_text("#view"), "Время", "Time")), "phone without an answer says so", C.inner_text("#view"))
            if qi in (0, 7):
                tvshot("2%d-reveal" % qi); shot(A, "p2%d-reveal-good" % qi); shot(C, "p2%d-reveal-bad" % qi)

        elif kind == "number":
            check(wait_phase("answer"), "number round: phones get a keypad")
            ans = r["answer"]
            before = {n: score(n) for n in NAMES}
            wait(lambda: A.locator(".pad .btn").count() == 12)
            shot(A, "p22-number"); tvshot("22-number-open")
            lo, hi = r.get("min", 0), r.get("max", 999999)
            gb = ans + 3 if ans + 3 <= hi else ans - 3
            gc = ans + 40 if ans + 40 <= min(hi, 2000) else (ans - 40 if ans - 40 >= lo else (hi if hi - ans > ans - lo else lo))
            type_number(A, ans); type_number(B, gb); type_number(C, gc)
            check(wait_phase("reveal"), "number round: reveal when all are in")
            tv.wait_for_timeout(600)
            a, b, c = [score(n) - before[n] for n in NAMES]
            check((a, b, c) == (200, 100, 50), "number round: exact 150+50, second 100, third 50", (a, b, c))
            check(tv.locator(".qz-guess").count() == 3, "number round: TV lists the guesses")
            check(wait(lambda: A.locator(".result.good").count() == 1), "number round: phone shows the result")
            tvshot("22-number-reveal"); shot(A, "p22-number-reveal")

        elif kind == "buzzer":
            check(wait_phase("buzz"), "buzzer round: buttons are live")
            before = {n: score(n) for n in NAMES}
            wait(lambda: all(p.locator(".buzz:not(:disabled)").count() == 1 for p in phones[:3]))
            shot(A, "p25-buzzer"); tvshot("25-buzz-open")
            B.locator(".buzz").tap()
            check(wait_phase("judge"), "buzzer round: first press stops the clock")
            check("Борис" in tv.inner_text(".qz-banner"), "buzzer round: TV names who answers")
            check(wait(lambda: L("твой ответ", "your answer") in B.inner_text("#view").lower()), "buzzer round: the phone of the fastest player says so")
            tv.wait_for_timeout(300)
            tvshot("25-judge"); shot(B, "p25-your-turn")
            explore(tv, "buzzer judge")
            wrong = (r["right"] + 2) % 4
            check(goto_id(tv, "a%d" % wrong), "the remote can focus the answer the player named")
            # 1.1.0: no host needed — the player taps the answer they say on their own phone
            check(wait(lambda: B.locator("#view .opts .btn:not([disabled])").count() == 4), "buzzer round: the answering phone shows the four answers")
            B.locator("#view .opts .btn").nth(wrong).tap()
            check(wait_phase("buzz"), "buzzer round: a wrong answer tapped on the phone reopens the buttons for the others")
            check(score("Борис") - before["Борис"] == -50, "buzzer round: wrong answer costs 50", score("Борис") - before["Борис"])
            check(wait(lambda: B.locator(".buzz:disabled").count() == 1 and A.locator(".buzz:not(:disabled)").count() == 1), "buzzer round: the one who failed is locked out")
            tv.wait_for_timeout(300); tvshot("25-buzz-again"); shot(B, "p25-locked-out")
            A.locator(".buzz").tap()
            check(wait_phase("judge"), "buzzer round: second player buzzes")
            check(wait(lambda: A.locator("#view .opts .btn").count() == 3), "buzzer round: the answer already given is not offered again")
            press(tv, str(r["right"] + 1))
            check(wait_phase("reveal"), "buzzer round: digit key picks the answer")
            check(score("Аня") - before["Аня"] == 150, "buzzer round: correct answer wins 150")
            tv.wait_for_timeout(400); tvshot("25-buzz-reveal"); shot(A, "p25-won")

        # scoreboard
        press(tv, "Enter")
        check(wait_phase("scores"), "Q%d: scoreboard" % (qi + 1))
        if qi in (0, 2, 5):
            tv.wait_for_timeout(1700); tvshot("2%d-scores" % qi); shot(A, "p2%d-place" % qi)
            check(not overflow(tv), "scoreboard: nothing outside the stage", overflow(tv))
        if qi == 0:
            check(L("1-м месте", "1st place") in A.inner_text("#view"), "phone shows the player's place", A.inner_text("#view"))
        if qi == 3:
            check(len(G()["players"]) == 4, "late joiner is in the game from the next question")
        press(tv, "Enter")

    check(wait(lambda: screen(tv) == "final"), "after the last question: the final screen")
    tv.wait_for_timeout(3600)
    tvshot("28-final-podium")
    check(tv.inner_text(".qz-pod--1 .qz-pod-name").strip() == "Аня", "podium: the winner is on top")
    check(tv.locator(".qz-pod:not(.is-hidden)").count() == 3, "podium: three places revealed")
    check(wait(lambda: L("Победа", "You win") in A.inner_text("#view")), "winner's phone says «Победа!»")
    shot(A, "p28-final-winner"); shot(C, "p28-final-other")
    explore(tv, "final")
    check(not overflow(tv), "final: nothing outside the stage", overflow(tv))
    stats = tv.evaluate("TV.store.get('stats')")
    check(stats.get("games") == 1 and stats.get("lastWinner") == "Аня", "statistics saved", stats)
    seen = tv.evaluate("TV.store.get('seen')")
    check(set(seen_ids) <= set(seen), "asked questions are remembered as seen")

    # ---------------------------------------------------------------- game 2: resume + teams
    # 1.1.0: the final screen's buttons are on the phones too
    labels = lambda ph: ph.evaluate("() => Array.from(document.querySelectorAll('#view .nextbox .btn')).map(b => b.childNodes[0].textContent)")
    want = [L("Ещё игра", "Another game"), L("В меню", "Menu")]
    check(wait(lambda: labels(A) == want and labels(C) == want), "final: phones show «Ещё игра» / «В меню»", labels(A))
    check(wait(lambda: L("нужно 2", "2 needed") in tv.inner_text(".qz-final-vote")), "final: the vote line on the TV")
    shot(A, "p29-final-choices")

    print("\n[3] «Ещё игра», teams, TV reload in the middle, finish from the pause menu")
    A.locator("#view .nextbox .btn").nth(0).tap(); B.locator("#view .nextbox .btn").nth(0).tap()
    check(wait(lambda: screen(tv) == "lobby"), "«Ещё игра» on 2 of 4 phones returns to the lobby with the same room")
    check(tv.inner_text(".qz-code").strip() == code, "same room code")
    check(wait(lambda: tv.locator(".qz-player").count() == 4), "players are still there")
    check(all(p["score"] == 0 for p in G()["players"].values()), "scores are reset for the new game")
    check(goto_id(tv, "mode"), "focus the mode option"); press(tv, "Enter")
    check(L("2 команды", "2 teams") in tv.inner_text('[data-id="mode"]'), "mode cycles to two teams")
    check(wait(lambda: all(p.locator(".opts .btn").count() == 2 for p in phones)), "phones get the team picker")
    shot(A, "p30-team-picker")
    teams0 = {p["name"]: p["team"] for p in G()["players"].values()}
    check(sorted(teams0.values()) == [0, 0, 1, 1], "players are spread over the teams", teams0)
    # Аня switches team on her phone
    A.locator(".opts .btn").nth(1 - teams0["Аня"]).tap()
    check(wait(lambda: {p["name"]: p["team"] for p in G()["players"].values()}["Аня"] == 1 - teams0["Аня"]), "a player can pick a team on the phone")
    A.locator(".opts .btn").nth(teams0["Аня"]).tap()
    check(wait(lambda: {p["name"]: p["team"] for p in G()["players"].values()}["Аня"] == teams0["Аня"]), "…and switch back (repeatable view)")
    # the host moves a player with the remote
    aid = [k for k, p in G()["players"].items() if p["name"] == "Виктория"][0]
    check(goto_id(tv, "p-" + aid), "focus Виктория"); press(tv, "Enter"); tv.wait_for_timeout(250)
    tvshot("30-lobby-team-menu")
    press(tv, "ArrowLeft", 2); press(tv, "Enter")
    check(wait(lambda: G()["players"][aid]["team"] == 1 - teams0["Виктория"]), "the host can move a player to another team")
    tv.wait_for_timeout(300); tvshot("30-lobby-teams")
    explore(tv, "lobby with teams")
    check(goto_id(tv, "start"), "focus start"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "show"), "team game starts")
    teams = {p["name"]: p["team"] for p in G()["players"].values()}
    ids2 = [x["q"]["id"] for x in G()["plan"]]
    check(not (set(ids2) & set(seen_ids)), "second game uses questions the group has not seen")

    # question 1: Аня and Гость right, others wrong
    check(wait_phase("intro"), "team game Q1 intro"); r = rnd(); press(tv, "Enter"); wait_phase("read"); press(tv, "Enter"); wait_phase("answer")
    wait(lambda: all(p.locator(".opts .btn:not(:disabled)").count() == 4 for p in phones))
    tap_option(A, r["right"]); tap_option(D, r["right"]); tap_option(B, (r["right"] + 1) % 4); tap_option(C, (r["right"] + 1) % 4)
    check(wait_phase("reveal"), "team game Q1 reveal")
    g = G()
    by = {p["name"]: p for p in g["players"].values()}
    for t in (0, 1):
        members = [p for p in g["players"].values() if p["team"] == t]
        want = round(sum(p["score"] for p in members) / len(members) + 1e-9) if members else 0
        check(abs(g["teamScores"][t] - want) <= 1, "team %d score is the average of its members (%s vs %s)" % (t, g["teamScores"][t], want))
    # 1.1.0: pace «по кнопке OK» — or «Дальше» on most of the phones
    tv.evaluate("Quiz.cfg.pace = 'manual'")
    tv.wait_for_timeout(300)
    check(phase() == "reveal", "reveal waits")
    press(tv, "Enter"); check(wait_phase("scores"), "team scoreboard (remote OK)")
    check(wait(lambda: all(p.locator("#view .nextbox .btn").count() == 1 for p in phones)), "manual pace: every phone has «Дальше»")
    check(wait(lambda: L("Дальше с телефонов: 0 из 2", "Next from phones: 0 of 2") in tv.inner_text(".tv-screen:not([hidden]) .tv-hints")), "the TV hints show «… 0 из 2»")
    tv.wait_for_timeout(1700); tvshot("31-team-scores"); shot(A, "p31-team-place")
    check(L("Команда", "Team") in A.inner_text("#view"), "phone shows the team's place")
    A.locator("#view .nextbox .btn").tap(); C.locator("#view .nextbox .btn").tap()
    check(wait(lambda: phase() == "intro" and rnd()["i"] == 1), "2 of 4 phones: question 2 starts")
    check(wait(lambda: A.locator("#view .nextbox").count() == 0), "no «Дальше» on the intro")
    tv.evaluate("Quiz.cfg.pace = 'auto'")

    # TV restarts here
    saved = G()
    reload_keep(tv)
    check(wait(lambda: L("Продолжить игру", "Continue the game") in tv.inner_text('[data-id="phones"]')), "after a TV restart the home screen offers to continue", tv.inner_text('[data-id="phones"]'))
    tvshot("32-home-resume")
    wait(lambda: fid(tv) == "phones"); goto_id(tv, "phones"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "lobby" and tv.inner_text(".qz-code").strip() == code), "TV restart: same room is resumed")
    check(wait(lambda: tv.locator(".qz-player").count() == 4), "TV restart: players are back")
    check(wait(lambda: L("Продолжить · вопрос 2", "Continue · question 2") in tv.inner_text('[data-id="start"]')), "TV restart: lobby offers to continue from question 2", tv.inner_text('[data-id="start"]'))
    tv.wait_for_timeout(400); tvshot("32-lobby-resumed")
    g2 = G()
    check({p["name"]: p["score"] for p in g2["players"].values()} == {p["name"]: p["score"] for p in saved["players"].values()}, "TV restart: scores survived")
    check(g2["teamScores"] == saved["teamScores"], "TV restart: team scores survived")
    explore(tv, "lobby resumed")
    check(goto_id(tv, "start"), "focus continue"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "show" and phase() == "intro" and rnd()["i"] == 1), "the game continues with question 2")
    r = rnd(); press(tv, "Enter"); wait_phase("read"); press(tv, "Enter"); wait_phase("answer")
    check(wait(lambda: all(p.locator(".opts .btn:not(:disabled)").count() == 4 for p in phones)), "phones get question 2 after the restart")
    # pause menu: Back never traps
    press(tv, "Escape"); tv.wait_for_timeout(250)
    check(tv.evaluate("TV.dialogOpen()"), "Back during the show opens the pause menu")
    tvshot("33-pause")
    explore(tv, "pause menu")
    press(tv, "Escape"); check(not tv.evaluate("TV.dialogOpen()"), "Back closes the pause menu")
    for p in phones: tap_option(p, r["right"])
    check(wait_phase("reveal"), "Q2 reveal after the pause")
    press(tv, "Escape"); tv.wait_for_timeout(200); press(tv, "ArrowDown"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "final"), "pause menu: «Закончить и показать итоги»")
    tv.wait_for_timeout(2400); tvshot("34-final-teams")
    check(tv.locator(".qz-pod").count() == 2, "team final: two teams on the podium")
    check(wait(lambda: L("Команда", "Team") in B.inner_text("#view")), "team final: phones show the team result")

    # a player leaves for good; menu closes the room
    press(tv, "Escape")
    check(wait(lambda: screen(tv) == "lobby"), "Back on the final screen goes to the lobby")
    C.locator("#menu").tap(); C.wait_for_timeout(200)
    C.locator("#quit").tap()
    check(wait(lambda: tv.locator(".qz-player").count() == 3), "a player who leaves disappears from the lobby")
    press(tv, "Escape"); tv.wait_for_timeout(250)
    check(tv.evaluate("TV.dialogOpen()"), "Back in the lobby asks before closing the room")
    tvshot("35-close-room")
    press(tv, "ArrowRight"); press(tv, "Enter")
    check(wait(lambda: screen(tv) == "home"), "closing the room returns to the home screen")
    check(wait(lambda: not A.locator("#join").is_hidden()), "phones are told the game has ended")
    check(tv.evaluate("TV.store.get('party', null)") is None, "no stale room is kept after closing")

    # ---------------------------------------------------------------- hub goes away and comes back
    print("\n[4] hub restart while a room is open")
    goto_id(tv, "phones"); press(tv, "Enter")
    code2 = wait(lambda: (lambda t: t if len(t) == 4 and "·" not in t else None)(tv.inner_text(".qz-code").strip()))
    check(code2 and code2 != code, "a new room gets a new code")
    join(A, code2, "Аня")
    check(wait(lambda: tv.locator(".qz-player").count() == 1), "player in the new room")
    tv.wait_for_timeout(2500)          # every hub writes its state file about once a second: let it save the join
    stop_hub(HUBP[0])
    check(wait(lambda: L("на связи", "connected") not in hubchip(tv), 20), "TV shows that the hub is gone", hubchip(tv))
    tv.wait_for_timeout(300); tvshot("36-lobby-hub-down")
    HUBP[0] = start_hub(TMP)
    check(wait(lambda: L("на связи", "connected") in hubchip(tv), 30), "TV reconnects when the hub is back", hubchip(tv))
    check(tv.inner_text(".qz-code").strip() == code2, "same room after the hub restart")
    check(wait(lambda: tv.locator(".qz-player:not(.is-off)").count() == 1, 15), "the player is back online after the hub restart")
    browser.close()


if __name__ == "__main__":
    main()
