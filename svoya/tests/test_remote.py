#!/usr/bin/env python3
"""«Своя игра» without phones and without a hub (the hub URL points at a closed port).
TV driven with the keyboard only (colour keys via TV.press).

    python3 tests/test_remote.py

Covers: home with the hub missing, «С телефонами» → «Нужны телефоны» → «Без телефонов», setup (teams), rules,
a short game: «Кто отвечает?» with digits, wrong → another team, peek at the answer, cat in the bag, auction from the
TV, pause → menu → TV reload → resume, score correction, final with stakes typed on the TV, result, statistics,
«Как играть», settings, exit dialog, focus walks, small text, no console errors, network: only /health and the
three pack requests.
"""
import sys, os, re, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

DEAD = "http://127.0.0.1:9"


def color(tv, k):
    tv.evaluate("() => TV.press(TV.KEY.%s)" % k.upper())
    tv.wait_for_timeout(150)


def stage(tv):
    return app(tv, "G ? G.phase + ':' + (G.cur ? G.cur.stage : (G.fin ? G.fin.stage : '')) : 'none'")


def walk(tv, label, focus=True):
    if focus:
        explore(tv, label)
    st = small_text(tv)
    check(not st, label + ": no text under 28 px", st[:5])
    ov = overflow(tv)
    check(not ov, label + ": nothing outside the stage", ov[:5])


def score(tv, i):
    return app(tv, "G.P['t%d'].score" % i)


def cells(tv, kind=None):
    return app(tv, """(() => { const R = G.rounds[G.round], out = [];
      R.rows.forEach((w, r) => w.cells.forEach((c, i) => { if (!c.done && ((%s && c.kind === %s) || (!%s && !c.kind))) out.push([r, i]); }));
      return out; })()""" % (json.dumps(kind), json.dumps(kind), json.dumps(kind)))


def main():
    os.makedirs(SHOTS, exist_ok=True)
    reqs = []
    with sync_playwright() as pw:
        br = pw.chromium.launch()
        tv = tv_page(br, hub=DEAD)
        tv.on("request", lambda r: reqs.append(r.url) if not r.url.startswith("file:") else None)
        check(wait(lambda: L("не отвечает", "not answering") in tv.inner_text(".hub-chip"), timeout=10), "home: hub missing")
        check(wait(lambda: L("без телефонов играть можно", "you can play without phones") in tv.inner_text(".sv-home-warn")), "home explains it")
        shot(tv, "30-home-no-hub")
        walk(tv, "home without hub")
        go_ok(tv, "phones")
        check(tv.evaluate("() => TV.dialogOpen()") and L("Нужны телефоны", "Phones are needed") in tv.inner_text(".tv-dialog"), "phones mode → «Нужны телефоны»")
        shot(tv, "31-need-hub")
        dialog_pick(tv, L("Без телефонов", "Without phones"))
        check(screen(tv) == "setup", "→ setup without phones")
        go_ok(tv, "tplus")
        check(tv.evaluate("() => JSON.parse(localStorage['tv.svoya.prefs']).teams") == 4, "+ команда → 4 teams")
        go_ok(tv, "length")
        go_ok(tv, "length")
        check(tv.evaluate("() => JSON.parse(localStorage['tv.svoya.prefs']).cfg.length") == "short", "length: short game")
        shot(tv, "32-setup")
        walk(tv, "setup")
        go_ok(tv, "rules")
        walk(tv, "rules (remote)")
        shot(tv, "33-rules-remote")
        tv.keyboard.press("Escape")
        go_ok(tv, "start")
        check(wait(lambda: screen(tv) == "game"), "game starts")
        check(app(tv, "G.rounds.length") == 1 and app(tv, "G.rounds[0].rows.length") == 5, "short game: 1 round × 5 themes")
        check(app(tv, "Object.keys(G.P).join()") == "t1,t2,t3,t4" and app(tv, "G.P.t1.name") == L("Красные", "Red"), "teams by colour")
        shot(tv, "34-board-remote")
        walk(tv, "board (remote)")

        # first question: digits choose the team, wrong → another team
        r, c = cells(tv)[0]
        go_ok(tv, "c-%d-%d" % (r, c))
        check(stage(tv) == "q:read", "read")
        price = app(tv, "G.cur.price")
        shot(tv, "35-read-remote")
        tv.keyboard.press("Enter")
        check(stage(tv) == "q:open", "OK → «Кто отвечает?»")
        shot(tv, "36-who-remote")
        walk(tv, "who answers")
        tv.keyboard.press("2")
        check(stage(tv) == "q:answer" and app(tv, "G.cur.ans") == "t2", "digit 2 → Синие answer")
        shot(tv, "37-answer-remote")
        color(tv, "red")
        check(stage(tv) == "q:open" and score(tv, 2) == -price, "red: wrong, −price, others may try")
        check(not tv.evaluate("() => !!document.querySelector('[data-id=who-t2]')"), "the team that missed is not offered again")
        tv.keyboard.press("3")
        color(tv, "green")
        check(stage(tv) == "q:shown" and score(tv, 3) == price and app(tv, "G.picker") == "t3", "green: right, Зелёные pick next")
        tv.keyboard.press("Enter")

        # peek: the answer is shown → a wrong answer closes the question
        r, c = cells(tv)[0]
        go_ok(tv, "c-%d-%d" % (r, c))
        tv.keyboard.press("Enter")
        tv.keyboard.press("1")
        color(tv, "yellow")
        check(app(tv, "G.cur.peek") and tv.evaluate("() => !!document.querySelector('.sv-peek')"), "yellow: the host peeks at the answer")
        shot(tv, "38-peek")
        color(tv, "red")
        check(stage(tv) == "q:shown", "after a peek a wrong answer closes the question")
        shot(tv, "39-shown-remote")
        tv.keyboard.press("Enter")

        # cat
        cat = cells(tv, "cat")[0]
        go_ok(tv, "c-%d-%d" % tuple(cat))
        check(stage(tv) == "q:cat", "cat")
        by = app(tv, "G.cur.by")
        targets = app(tv, "Object.keys(G.P).filter(k => k !== G.cur.by)")
        go_ok(tv, "cat-" + targets[-1])
        check(stage(tv) == "q:answer" and app(tv, "G.cur.ans") == targets[-1], "cat handed with the remote")
        catp = app(tv, "G.cur.price")
        before = app(tv, "G.P[%s].score" % json.dumps(targets[-1]))
        color(tv, "green")
        check(app(tv, "G.P[%s].score" % json.dumps(targets[-1])) == before + catp, "cat right")
        tv.keyboard.press("Enter")

        # auction from the TV
        auc = cells(tv, "auction")[0]
        go_ok(tv, "c-%d-%d" % tuple(auc))
        check(stage(tv) == "q:auction", "auction")
        tv.keyboard.press("Enter")       # first option = nominal
        n = 0
        while stage(tv) == "q:auction" and n < 6:
            if tv.evaluate("() => !!document.querySelector('[data-id=au-pass]')"):
                go_ok(tv, "au-pass")
            n += 1
        check(stage(tv) == "q:answer", "auction settled from the TV")
        color(tv, "green")
        tv.keyboard.press("Enter")

        # pause → menu → reload → resume
        tv.keyboard.press("Escape")
        dialog_pick(tv, L("Выйти в меню", "Back to the menu"))
        dialog_pick(tv, L("Выйти", "Leave"))
        check(screen(tv) == "home" and tv.evaluate("() => !!document.querySelector('[data-id=resume]')"), "menu: «Продолжить игру»")
        sc = app(tv, "null") or tv.evaluate("() => JSON.parse(localStorage['tv.svoya.game']).G.P.t3.score")
        reload_keep(tv)
        tv.wait_for_function("() => window.TV && TV.current() && TV.current().name === 'home'")
        check(tv.evaluate("() => !!document.querySelector('[data-id=resume]')"), "after a reload too")
        check(L("без телефонов", "no phones") in tv.inner_text("[data-id=resume]"), "resume tile says it is a game without phones")
        shot(tv, "40-home-resume-remote")
        go_ok(tv, "resume")
        check(screen(tv) == "game" and score(tv, 3) == sc, "resumed with the same scores")

        # make two finalists, end the round
        tv.keyboard.press("Escape")
        dialog_pick(tv, L("Поправить счёт", "Fix the score"))
        for _ in range(6):
            go_ok(tv, "p-t1")
        for _ in range(3):
            go_ok(tv, "p-t4")
        tv.keyboard.press("Escape")
        tv.keyboard.press("Escape")
        dialog_pick(tv, L("Закончить раунд", "End the round"))
        dialog_pick(tv, L("Да", "Yes"))
        check(stage(tv) == "break:", "break")
        go_ok(tv, "next")
        check(stage(tv) == "final:remove", "final")
        while stage(tv) == "final:remove":
            tv.keyboard.press("Enter")
            tv.wait_for_timeout(100)
        check(stage(tv) == "final:stake", "themes removed with OK")
        shot(tv, "41-final-stake-remote")
        walk(tv, "stake editor")
        fin = app(tv, "G.fin.who")
        for pid in fin:
            go_ok(tv, "st-plus")
            go_ok(tv, "st-ok")
        check(app(tv, "Object.keys(G.fin.stakes).length") == len(fin), "stakes entered on the TV")
        go_ok(tv, "ask")
        check(stage(tv) == "final:answer", "question")
        shot(tv, "42-final-question-remote")
        go_ok(tv, "judge")
        check(stage(tv) == "final:judge", "judging")
        shot(tv, "43-final-judge-remote")
        sc = {p: app(tv, "G.P[%s].score" % json.dumps(p)) for p in fin}
        st = {p: app(tv, "G.fin.stakes[%s]" % json.dumps(p)) for p in fin}
        order = app(tv, "G.fin.order")
        for i, p in enumerate(order):
            color(tv, "green" if i == 0 else "red")
        check(all(app(tv, "G.P[%s].score" % json.dumps(p)) == sc[p] + (st[p] if i == 0 else -st[p]) for i, p in enumerate(order)), "final verdicts applied")
        go_ok(tv, "end")
        check(screen(tv) == "result", "result")
        shot(tv, "44-result-remote")
        walk(tv, "result (remote)")
        tv.keyboard.press("Escape")
        check(screen(tv) == "home", "Back from the result: home")
        check(not tv.evaluate("() => !!document.querySelector('[data-id=resume]')"), "no resume after the end")

        # how to play, settings, exit
        go_ok(tv, "how")
        shot(tv, "45-how")
        walk(tv, "how")
        tv.keyboard.press("Escape")
        go_ok(tv, "prefs")
        shot(tv, "46-prefs")
        walk(tv, "prefs")
        go_ok(tv, "sound")
        check(tv.evaluate("() => !TV.sound()"), "sound off")
        go_ok(tv, "sound")
        go_ok(tv, "nymode")
        check(tv.evaluate("() => SVOYA.newYear().mode") == "on", "New Year mode: always")
        go_ok(tv, "nymode")
        go_ok(tv, "nymode")
        check(tv.evaluate("() => SVOYA.newYear().mode") == "auto", "…and back to auto")
        check(L("игр сыграно", "games played") in tv.inner_text(".tv-stats") and tv.evaluate("() => JSON.parse(localStorage['tv.svoya.stats']).games") == 1, "statistics: 1 game")
        tv.keyboard.press("Escape")
        tv.keyboard.press("Escape")
        check(tv.evaluate("() => TV.dialogOpen()") and L("Выйти из игры", "Exit the game") in tv.inner_text(".tv-dialog"), "Back at home: exit dialog")
        shot(tv, "47-exit")
        dialog_pick(tv, L("Остаться", "Stay"))
        br.close()
    other = [u for u in reqs if not (u.startswith(DEAD + "/health") or u.startswith(DEAD + "/packs/"))]
    check(not other, "network: only /health and the packs (%d requests)" % len(reqs), other[:5])
    check(not errors, "no console errors", errors[:5])
    return summary()


if __name__ == "__main__":
    sys.exit(main())
