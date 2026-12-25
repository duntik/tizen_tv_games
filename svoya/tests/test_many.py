#!/usr/bin/env python3
"""«Своя игра» with 8 players with long names (simulated phones through the hub API: join + open stream + events),
plus one real phone as the host: lobby, board with 8 score plates, a buzz from a simulated phone, the break with 8
standings, a final with 8 finalists (stakes and typed answers sent as events), the result with 8 places.
Checks layout (no text under 28 px, nothing outside the stage) on every screen.
    python3 tests/test_many.py"""
import sys, os, json, threading, tempfile, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from playwright.sync_api import sync_playwright

NAMES = ["Александра", "Константин", "Валентина", "Святослав", "Маргарита", "Ярославна", "Бронислав", "Евгения"]


def post(path, body):
    req = urllib.request.Request(HUB + path, data=json.dumps(body).encode(), headers={"Content-Type": "text/plain"})
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        return {"ok": False, "status": e.code}


def stream(code, pid, key):
    try:
        with urllib.request.urlopen(HUB + "/api/rooms/%s/stream?id=%s&key=%s" % (code, pid, key), timeout=120) as r:
            for _ in r:
                pass
    except Exception:
        pass


def sim(code, name):
    j = post("/api/rooms/%s/join" % code, {"name": name})
    threading.Thread(target=stream, args=(code, j["id"], j["key"]), daemon=True).start()
    return j


def event(tv, code, p, typ, value):
    """the TV's send may still be on its way to the hub: retry a «stale» answer for a moment"""
    res = None
    for _ in range(20):
        vid = tv.evaluate("(id) => SVOYA.sent()[id] && SVOYA.sent()[id].id", p["id"])
        res = post("/api/rooms/%s/event" % code, {"id": p["id"], "key": p["key"], "view_id": vid, "type": typ, "value": value})
        if res.get("ok"):
            return res
        time.sleep(0.1)
    return res


def stage(tv):
    return app(tv, "G ? G.phase + ':' + (G.cur ? G.cur.stage : (G.fin ? G.fin.stage : '')) : 'none'")


def layout(tv, label):
    st = small_text(tv)
    check(not st, label + ": no text under 28 px", st[:5])
    ov = overflow(tv)
    check(not ov, label + ": nothing outside the stage", ov[:5])


def main():
    os.makedirs(SHOTS, exist_ok=True)
    tmp = tempfile.mkdtemp(prefix="svoya-many-")
    hub = start_hub(tmp)
    try:
        with sync_playwright() as pw:
            br = pw.chromium.launch()
            tv = tv_page(br)
            wait(lambda: L("Хаб на связи", "Hub connected") in tv.inner_text(".hub-chip"))
            go_ok(tv, "phones")
            code = wait(lambda: tv.evaluate("() => SVOYA.hub().code"))
            players = [sim(code, n) for n in NAMES]
            host = join(br, code, "Ведущий Пётр")
            check(wait(lambda: tv.evaluate("() => TV.current().root.querySelectorAll('.sv-pchip').length") == 9, timeout=10), "9 phones in the lobby")
            hid = wait(lambda: tv.evaluate("() => { const c = [...TV.current().root.querySelectorAll('.sv-pchip')].find(e => e.textContent.indexOf('Пётр') >= 0); return c && c.getAttribute('data-id'); }"))
            go_ok(tv, hid)
            dialog_pick(tv, L("Сделать ведущим", "Make the host"))
            tv.wait_for_timeout(300)
            shot(tv, "60-lobby-9")
            layout(tv, "lobby with 9")
            go_ok(tv, "start")
            check(wait(lambda: screen(tv) == "game"), "game with 8 players")
            check(app(tv, "Object.keys(G.P).length") == 8, "8 players, the host does not play")
            shot(tv, "61-board-8")
            layout(tv, "board with 8")
            r, c = app(tv, "(() => { const R = G.rounds[0]; for (let i = 0; i < R.rows.length; i++) for (let j = 0; j < 5; j++) if (!R.rows[i].cells[j].kind) return [i, j]; })()")
            go_ok(tv, "c-%d-%d" % (r, c))
            if stage(tv) == "q:read":
                tv.keyboard.press("Enter")
            check(wait(lambda: stage(tv) == "q:open"), "open")
            wait(lambda: tv.evaluate("(id) => SVOYA.sent()[id] && SVOYA.sent()[id].key.indexOf('op') === 0", players[5]["id"]))
            res = event(tv, code, players[5], "press", None)
            check(res.get("ok"), "simulated press accepted", res)
            check(wait(lambda: stage(tv) == "q:answer" and app(tv, "G.P[G.cur.ans].name") == NAMES[5]), "the simulated player answers")
            shot(tv, "62-answer-8")
            layout(tv, "answer with 8")
            tv.evaluate("() => TV.press(TV.KEY.GREEN)")
            check(wait(lambda: stage(tv) == "q:shown"), "right")
            tv.keyboard.press("Enter")
            # give everybody a plus for the final
            for p in players:
                tv.evaluate("(id) => { SVOYA.G().P[id].score += 300 + Math.floor(Math.random() * 9) * 100; }", p["id"])
            tv.keyboard.press("Escape")
            dialog_pick(tv, L("Закончить раунд", "End the round"))
            dialog_pick(tv, L("Да", "Yes"))
            check(wait(lambda: stage(tv) == "break:"), "break")
            shot(tv, "63-break-8")
            layout(tv, "break with 8")
            go_ok(tv, "next")
            wait(lambda: stage(tv) == "board:")
            tv.keyboard.press("Escape")
            dialog_pick(tv, L("Закончить раунд", "End the round"))
            dialog_pick(tv, L("Да", "Yes"))
            go_ok(tv, "next")
            check(wait(lambda: stage(tv) == "final:remove"), "final")
            check(app(tv, "G.fin.who.length") == 8, "8 finalists")
            while stage(tv) == "final:remove":
                tv.keyboard.press("Enter")
                tv.wait_for_timeout(80)
            check(stage(tv) == "final:stake", "stakes")
            for i, p in enumerate(players[:7]):
                wait(lambda: tv.evaluate("(id) => SVOYA.sent()[id] && SVOYA.sent()[id].key === 'fk'", p["id"]))
                event(tv, code, p, "submit", 100 + i)
            tv.wait_for_timeout(400)
            shot(tv, "64-final-stakes-8")
            layout(tv, "final stakes with 8")
            check(stage(tv) == "final:stake", "waiting for the 8th stake")
            go_ok(tv, "ask")
            check(stage(tv) == "final:answer", "the host can go on without the last stake")
            check(app(tv, "G.fin.stakes[%s]" % json.dumps(players[7]["id"])) == 1, "a missing stake counts as 1")
            right = app(tv, "G.finals[G.fin.pick].q.a")
            for i, p in enumerate(players):
                wait(lambda: tv.evaluate("(id) => SVOYA.sent()[id] && SVOYA.sent()[id].key === 'fa'", p["id"]))
                event(tv, code, p, "submit", right if i % 2 == 0 else "Очень длинный и совершенно неправильный ответ")
            check(wait(lambda: stage(tv) == "final:judge"), "all answers → judging")
            shot(tv, "65-final-judge-long")
            layout(tv, "final judge")
            for i in range(8):
                hint = tv.inner_text(".sv-fcard-hint")
                tv.evaluate("() => TV.press(TV.KEY.%s)" % ("GREEN" if L("Похоже", "Looks like") in hint else "RED"))
                tv.wait_for_timeout(100)
            check(stage(tv) == "final:done", "8 verdicts")
            go_ok(tv, "end")
            check(screen(tv) == "result", "result")
            shot(tv, "66-result-8")
            layout(tv, "result with 8")
            br.close()
    finally:
        stop_hub(hub)
    check(not errors, "no console errors", errors[:5])
    return summary()


if __name__ == "__main__":
    sys.exit(main())
