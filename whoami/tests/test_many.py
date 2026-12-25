#!/usr/bin/env python3
"""«Кто я?» with 12 players (simulated phones: plain HTTP join + an open SSE stream each) and long names: lobby,
deal, board, verify, reveal, result and the quick round with 3 teams — layout checks (no text under 28 px, nothing
outside the stage, focus walk) and screenshots.

    python3 tests/test_many.py
"""
import sys, json, time, threading, urllib.request
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import *
from playwright.sync_api import sync_playwright

NAMES = ["Анастасия", "Борис", "Владислава", "Гоша", "Дмитрий", "Евгения", "Жора", "Зинаида", "Игорь", "Константин", "Лиза", "Максимилиан"]


def wait(fn, timeout=8.0):
    end = time.time() + timeout
    while time.time() < end:
        try:
            if fn():
                return True
        except Exception:
            pass
        time.sleep(0.1)
    return False


def post(path, body):
    req = urllib.request.Request(HUB + path, data=json.dumps(body).encode(), method="POST")
    with urllib.request.urlopen(req, timeout=5) as r:
        return json.load(r)


class Phone(threading.Thread):
    def __init__(self, code, name):
        threading.Thread.__init__(self, daemon=True)
        j = post("/api/rooms/%s/join" % code, {"name": name})
        self.id, self.key, self.code, self.views = j["id"], j["key"], code, []
        self.start()

    def run(self):
        try:
            r = urllib.request.urlopen(HUB + "/api/rooms/%s/stream?id=%s&key=%s" % (self.code, self.id, self.key), timeout=120)
            for line in r:
                line = line.decode("utf-8").strip()
                if line.startswith("data: "):
                    m = json.loads(line[6:])
                    if m.get("view"):
                        self.views.append(m["view"])
        except Exception:
            pass


def app(tv, expr):
    return tv.evaluate("() => { const G = WhoApp.state(), L = WhoApp.live(); return (%s); }" % expr)


def clean(tv, label):
    check(small_text(tv) == [], "%s: no text under 28px %s" % (label, small_text(tv)[:3]))
    o = overflow(tv)
    check(o == [], "%s: nothing outside the stage %s" % (label, o[:3]))


def main():
    hub = start_hub()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
            ctx.add_init_script("window.PARTY_URL = '%s'; window.WHO_TODAY = '%s';" % (HUB, OFF_SEASON))
            tv = ctx.new_page()
            attach(tv, tolerate_hub=True)
            tv.goto(URL)
            wait(lambda: tv.evaluate("() => WhoApp.hub().usable"))
            ok(tv, "mode-classic")
            wait(lambda: screen(tv) == "lobby")
            code = tv.evaluate("() => WhoApp.hub().code")
            phones = [Phone(code, n) for n in NAMES]
            check(wait(lambda: tv.locator(".pl").count() == 12), "12 players in the lobby")
            tv.wait_for_timeout(300)
            shot(tv, "40-lobby-12")
            clean(tv, "lobby 12")
            explore(tv, "lobby 12")
            tv.evaluate("() => WhoApp.setShowLead(1)")
            ok(tv, "start")
            check(wait(lambda: app(tv, "G && G.phase") == "deal"), "deal for 12")
            check(len(set(app(tv, "G.seq.map(id => G.P[id].card.t)"))) == 12, "12 different cards")
            check(wait(lambda: app(tv, "G.phase") == "play", 25), "play")
            tv.wait_for_timeout(400)
            shot(tv, "41-board-12")
            clean(tv, "board 12")
            explore(tv, "board 12")
            # a long name claims; host decides with GREEN
            for _ in range(2):
                tv.evaluate("() => TV.press(TV.KEY.BLUE)")
                tv.wait_for_timeout(150)
            turn = app(tv, "G.turn")
            check(app(tv, "G.P[G.turn].name") == "Владислава", "BLUE passes the turn (now %s)" % app(tv, "G.P[G.turn].name"))
            # claim through the hub like a phone would
            p = [x for x in phones if x.id == turn][0]
            wait(lambda: p.views and any(o.get("id") == "know" for o in p.views[-1].get("options", [])))
            post("/api/rooms/%s/event" % code, {"id": p.id, "key": p.key, "view_id": p.views[-1]["id"], "type": "answer", "value": "know"})
            check(wait(lambda: app(tv, "G.verify && G.verify.pid") == turn), "claim from a simulated phone")
            tv.wait_for_timeout(300)
            shot(tv, "42-verify-12")
            clean(tv, "verify 12")
            voters = [x for x in phones if x.id != turn][:6]
            for v in voters:
                wait(lambda: v.views and any(o.get("id") == "vote-yes" for o in v.views[-1].get("options", [])))
                post("/api/rooms/%s/event" % code, {"id": v.id, "key": v.key, "view_id": v.views[-1]["id"], "type": "answer", "value": "vote-yes"})
            check(wait(lambda: app(tv, "G.P[%r].done" % turn) == "guessed"), "6 of 11 voters say yes → guessed")
            check(app(tv, "G.P[%r].pts" % turn) == 12, "first of 12 gets 12 points")
            tv.wait_for_timeout(300)
            shot(tv, "43-reveal-12")
            clean(tv, "reveal 12")
            # end and look at the result
            ok(tv, "end")
            tv.keyboard.press("ArrowRight")
            tv.keyboard.press("Enter")
            check(wait(lambda: screen(tv) == "result"), "result with 12")
            tv.wait_for_timeout(300)
            shot(tv, "44-result-12")
            clean(tv, "result 12")
            explore(tv, "result 12")
            # quick round, 3 teams
            ok(tv, "lobby")
            wait(lambda: screen(tv) == "lobby")
            ok(tv, "opt-mode")
            ok(tv, "opt-mode")
            ok(tv, "opt-main")
            ok(tv, "opt-main")
            check(tv.evaluate("() => WhoApp.prefs().cfg.mode") == "quick" and tv.evaluate("() => WhoApp.prefs().cfg.teams") == 3, "quick, 3 teams")
            ok(tv, "start")
            check(wait(lambda: app(tv, "G && G.quick && G.quick.phase") == "ready"), "quick ready")
            check(app(tv, "G.quick.teams.map(t => t.ids.length).join()") == "4,4,4", "12 players → 4+4+4")
            tv.wait_for_timeout(300)
            shot(tv, "45-quick-ready-3teams")
            clean(tv, "quick 3 teams")
            explore(tv, "quick 3 teams")
            first = app(tv, "Who.quickGuesser(G, 0).pid")
            ok(tv, "qp-" + first)
            for _ in range(5):
                if (focus_text(tv) or "") == T("В другую команду", "Move to the other team"):
                    break
                tv.keyboard.press("ArrowUp")
            tv.keyboard.press("Enter")
            check(wait(lambda: app(tv, "G.quick.teams.map(t => t.ids.length).join()") == "3,5,4"), "host moves a player to another team")
            check(errors == [], "no console errors %s" % errors[:3])
            browser.close()
    finally:
        stop_hub(hub)
    print("\n%d checks passed" % len(passed))


if __name__ == "__main__":
    main()
